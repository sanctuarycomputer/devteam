// kit-1020 (APPS-S3, spec §3): the canvas and the browser view as routes of the dashboard app, end to end, in the
// tree. Two clients edit one canvas at /view/canvas/<slug> through the canvas fake and see each other's edits and
// cursors; the tree's browserViewServer serves the browser route under its hashed policy and its socket opens in
// Chrome. Nowhere an exception, an error, an unhandled rejection, a console.error or a CSP violation.
// Runs in the tree only (node test/split/apps-try.mjs test/apps-canvas-browser-e2e.test.mjs); elsewhere it skips,
// saying why. In a tree with CI set, no Chrome fails it instead (before Node 22, no WebSocket: it skips).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { bareProject } from './lib/kit.mjs';
import { SLUG, after, at, cursorAt, nodeBox, ofKind, pointOn, screenOf, serve, twoPages, within } from './lib/canvas-cursors-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'docs', 'devteam');
// the tree: its CLI serves the built apps (as test/apps-dashboard-e2e.test.mjs reads it)
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const nodeMajor = Number(process.versions.node.split('.')[0]);
// The Chrome driver (test/lib/chrome.mjs) talks to Chrome over Node's global WebSocket, which came in Node 22: before
// it the browser cases skip, saying so, even in the tree with CI set (the release check runs Node 18 and 20 there).
const noSocket = typeof WebSocket !== 'function' || nodeMajor < 22 ? `Node ${process.versions.node} has no global WebSocket, which the Chrome driver needs (Node 22 or later)` : null;
const cantDrive = !noSocket && !canDrive ? 'no Chrome here' : null;
const SKIP = !inTree ? 'not in the tree: its CLI (docs/devteam/scripts/cli.mjs) serves the built apps (node test/split/apps-try.mjs test/apps-canvas-browser-e2e.test.mjs)'
  : noSocket ? noSocket
  : cantDrive && !process.env.CI ? cantDrive
  : false;
// W1 is the server's alone and runs on any Node: before Node 22 only W's Chrome cases, W2 and W3, skip
const SKIP_W = SKIP === noSocket ? false : SKIP;

// What went wrong in a page, from before its first script: errors, unhandled rejections, console.error and CSP
// violations, kept on window.__w (read by nothingWrong). The top document only.
const WATCH = `(() => {
  if (window.top !== window || location.protocol !== 'http:') return;
  const w = window.__w = { errors: [], rejections: [], consoleErrors: [], cspv: [] };
  const keep = (list, s) => w[list].push(String(s).slice(0, 400));
  addEventListener('error', (e) => keep('errors', e.message || (e.target && e.target.outerHTML ? 'load failed: ' + e.target.outerHTML.slice(0, 200) : 'error')), true);
  addEventListener('unhandledrejection', (e) => keep('rejections', e.reason && e.reason.stack ? e.reason.stack.split('\\n')[0] : e.reason));
  const ce = console.error;
  console.error = function (...a) { keep('consoleErrors', a.map(String).join(' ')); return ce.apply(this, a); };
  document.addEventListener('securitypolicyviolation', (e) => keep('cspv', e.effectiveDirective + ' ' + (e.blockedURI || 'inline')), true);
})();`;
async function nothingWrong(ev, what) {
  const w = await ev('window.__w ?? null');
  assert.ok(w, `${what}: the watch is installed`);
  assert.deepEqual(w.errors, [], `${what}: no error`);
  assert.deepEqual(w.rejections, [], `${what}: no unhandled rejection`);
  assert.deepEqual(w.consoleErrors, [], `${what}: no console.error`);
  assert.deepEqual(w.cspv, [], `${what}: no CSP violation`);
}

// A rect drawn with the Rectangle tool on page px (x, y), 40 screen px square: its add's node id, once acked.
async function drawRect(ctx, p, x, y, what) {
  const n0 = p.rec.order();
  await p.click('#tools button[data-tool="rect"]');
  await p.drag(await screenOf(p, x, y), 40, 40);
  const add = () => ofKind(after(p.rec.sent, n0), 'edit').find((f) => f.m.ops.some((o) => o.op === 'add'));
  await within(ctx, async () => !!add(), `${what}: the add sent`);
  const e = add();
  await within(ctx, async () => ofKind(p.rec.got, 'ops').some((f) => f.n > e.n && f.m.ack && f.m.ack.client === e.m.client && f.m.ack.seq === e.m.seq), `${what}: the add acked`);
  return e.m.ops.find((o) => o.op === 'add').node.id;
}
// The canvas route under the policy apps@1 gives a dashboard route (the design's "The policy"), as apps-compat's
// policyFor writes it: policyFor's own text, cut from test/apps-compat.test.mjs and run on its own (kit-1115), for
// '/view/canvas/' and the route's hashes from the build's csp-hashes.json. So a change to policyFor reaches this test.
// The canvas has no production route, so the fake's page is served under it here.
const CANVAS_HASHES = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'), 'utf8')).pages['/view/canvas/'];
const COMPAT_TEST = path.join(ROOT, 'test', 'apps-compat.test.mjs');
function compatPolicyFor() {
  const text = /\nconst policyFor = (\(route, hashes, app\) => \[\n[\s\S]*?\n\]\.join\('; '\));\n/.exec(cliRead(fs.readFileSync, fs, COMPAT_TEST, 'utf8'))?.[1];
  assert.ok(text, "test/apps-compat.test.mjs has const policyFor = (route, hashes, app) => [ … ].join('; ');");
  return new Function(`return ${text};`)();
}
const canvasPolicy = (hashes) => compatPolicyFor()('/view/canvas/', hashes, 'dashboard');
// a directive's sources, by name
const sourcesOf = (csp, name) => (csp.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0] === name) ?? []).slice(1);
function underPolicy(policy) {
  return (req, res) => {
    if (req.method === 'GET' && req.url.split('?')[0].startsWith('/view/canvas/')) {
      const head = res.writeHead.bind(res);
      res.writeHead = (code, h = {}) => head(code, { ...h, 'Content-Security-Policy': policy });
    }
    serve(req, res);
  };
}
const shows = (p, id) => p.ev(`!!document.querySelector('#surface [data-id=${JSON.stringify(id)}]')`);

test('N: two clients edit one canvas at /view/canvas/<slug> and see each other\'s edits and cursors', { skip: SKIP, timeout: 180000 }, async (t) => {
  const hashes = CANVAS_HASHES();
  assert.ok(Array.isArray(hashes) && hashes.length > 0, "the build's csp-hashes.json has the canvas route's hashes");
  const policy = canvasPolicy(hashes);
  const ctx = await twoPages(t, { serve: underPolicy(policy) });
  const { A, B } = ctx;
  // twoPages' windows aren't the harness's tabs (its CSP watch is newPage's): watch them ourselves, from a reload
  for (const p of [A, B]) {
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
    await p.load(`/view/canvas/${SLUG}`);
    await within(ctx, async () => (await p.ev("document.body.dataset.live ?? null")) === 'on', 'data-live on after the reload');
  }
  await t.test('N1 each page is the app\'s canvas route', async () => {
    for (const [p, who] of [[A, 'A'], [B, 'B']]) {
      assert.equal(await p.ev('location.pathname'), `/view/canvas/${SLUG}`, `${who}'s path`);
      assert.equal(await p.ev(`!!document.querySelector('script[src^="/_next/"]')`), true, `${who}: the export's scripts`);
      const r = await fetch(`${p.origin}/view/canvas/${SLUG}`);
      const csp = r.headers.get('content-security-policy');
      // read again from apps-compat, not the value handed to the server: the header is policyFor's for the route
      assert.equal(csp, canvasPolicy(CANVAS_HASHES()), `${who}: the route is served under apps-compat's policyFor for /view/canvas/`);
      // and, on the design's own terms (whatever policyFor says), nothing unsafe in script-src: the page booting
      // under it (N2, N3) shows its hashes are there
      assert.deepEqual(sourcesOf(csp, 'script-src').filter((s) => s.startsWith("'unsafe-")), [], `${who}: script-src has nothing unsafe: ${csp}`);
    }
  });
  await t.test('N2 an edit on either reaches the other', async () => {
    const a = await drawRect(ctx, A, 120, 60, "A's rect");
    await within(ctx, async () => shows(B, a), `A's rect ${a} on B`);
    const b = await drawRect(ctx, B, 460, 60, "B's rect");
    await within(ctx, async () => shows(A, b), `B's rect ${b} on A`);
  });
  await t.test('N3 each sees the other\'s cursor', async () => {
    const a1 = await pointOn(A, 'n-foot', 0.5, 0.5);
    await A.move(a1.pt.x, a1.pt.y);
    await cursorAt(ctx, B, 'ana', 'n-foot', async () => at(await nodeBox(B, 'n-foot'), a1.fx, a1.fy), "Ana's cursor on B");
    const b1 = await pointOn(B, 'n-side', 0.5, 0.5);
    await B.move(b1.pt.x, b1.pt.y);
    await cursorAt(ctx, A, 'ben', 'n-side', async () => at(await nodeBox(A, 'n-side'), b1.fx, b1.fy), "Ben's cursor on A");
  });
  await t.test('N4 nothing went wrong on either page', async () => {
    for (const [p, who] of [[A, 'A'], [B, 'B']]) {
      assert.deepEqual(p.rec.exceptions.map((e) => e.exception?.description ?? e.text), [], `${who}: no exception`);
      await nothingWrong(p.ev, who);
    }
  });
});

// The tree's browserViewServer in a child, run from a bare project with a ready ctx; it prints its port.
const VIEW_CHILD = `const lib = process.argv[2];
const st = await import(lib + '/state.mjs');
await st.init();
const { browserViewServer } = await import(lib + '/browser-view.mjs');
const s = browserViewServer({ ready: true, ownerDialogs: new Map(), folded: [], held: null, pending: false, foldAt: 0, closing: false, viewer: null });
s.listen(0, '127.0.0.1', () => console.log('ready ' + s.address().port));
process.on('SIGTERM', () => process.exit(0));
`;
const get = (port, p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p }, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: b })); }).on('error', reject);
});
const until = async (f, what, ms = 20000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};

test('W: browserViewServer serves the browser route under its policy, and its socket', { skip: SKIP_W, timeout: 120000 }, async (t) => {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kit1020-view-'));
  later(() => fs.rmSync(base, { recursive: true, force: true }));
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX'));
  env.HOME = home;
  const proj = bareProject(base, 'view');
  const f = path.join(base, 'view-child.mjs');
  fs.writeFileSync(f, VIEW_CHILD);
  const child = spawn(process.execPath, [f, path.join(proj, 'docs', 'devteam', 'scripts', 'lib')], { cwd: proj, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const kill = () => { try { child.kill('SIGKILL'); } catch {} };
  process.on('exit', kill);
  later(() => { kill(); process.off('exit', kill); });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const port = Number((await until(async () => /ready (\d+)/.exec(out), `the view started (${out.slice(-300)})`))[1]);
  assert.ok(port !== 4320 && port !== 4321);

  await t.test('W1 / is the build\'s browser page under the hashed policy', async () => {
    const r = await get(port, '/');
    assert.equal(r.status, 200, r.body.slice(0, 200));
    assert.match(r.body, /<script[^>]+src="\/_next\//, 'the export\'s scripts');
    const csp = r.headers['content-security-policy'];
    assert.match(csp, /(^|; )script-src 'self'( 'sha256-[A-Za-z0-9+/]{43}=')+;/, csp);
    assert.match(csp, /(^|; )style-src 'self';/, csp);
    assert.equal(csp.includes("'unsafe-inline'"), false, `no 'unsafe-inline': ${csp}`);
  });
  let p = null;
  if (!noSocket) {
    const chrome = await openChrome();
    later(() => chrome.close());
    p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  }
  await t.test('W2 the page\'s socket opens: Live, Sign out enabled', { skip: noSocket ?? false }, async () => {
    await until(async () => (await p.ev("document.getElementById('chip')?.textContent ?? null")) === 'Live', 'the chip says Live');
    assert.equal(await p.ev("document.getElementById('signout').disabled"), false, 'Sign out enabled');
  });
  await t.test('W3 nothing went wrong on the page', { skip: noSocket ?? false }, async () => {
    await nothingWrong(p.ev, 'the browser view');
  });
});
