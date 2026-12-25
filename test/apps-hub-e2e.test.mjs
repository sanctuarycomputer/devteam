// kit-1012 (done-when 2): the hub app, end to end, in the tree. Two scratch projects, their dashboards and the laptop
// hub those start (a scratch HOME, ports of the test block, never 4320), then a gateway in front of that same hub
// with DEVTEAM_HUB_APP naming the tree's built hub app. On each, one Chrome tab opens the hub: it is the app (its
// /_next/ scripts, under the hub route's hashed policy), its tabs (Overview, each project, Settings) work, and a
// project's tab frames that project's dashboard. Nothing goes wrong on the way: no error, unhandled rejection,
// console.error or CSP violation, in the hub's document or the harness's own record.
// Runs in the tree only (node test/split/apps-try.mjs test/apps-hub-e2e.test.mjs); elsewhere it skips, saying why.
// In a tree with CI set, no Chrome fails it instead (before Node 22, no WebSocket: it skips).
// Ports: PORTS the hub (lib/kit.mjs sets DEVTEAM_HUB_PORT to it, which the gateway reads at import), PORTS + 1 and + 2
// the two dashboards (the instance block from PORTS + 1), the gateway on a free port outside both; never 4320 or 4321.
// Teardown: each stop bounded at 15 s, last started first, so one that hangs can't hold the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, freePort, startDashboard } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'docs', 'devteam');
const HUB_APP = path.join(KIT, 'apps', 'hub');
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(HUB_APP, 'csp-hashes.json'));
const nodeMajor = Number(process.versions.node.split('.')[0]);
// The Chrome driver (test/lib/chrome.mjs) talks to Chrome over Node's global WebSocket, which came in Node 22: before
// it the browser cases skip, saying so, even in the tree with CI set (the release check runs Node 18 and 20 there).
const noSocket = typeof WebSocket !== 'function' || nodeMajor < 22 ? `Node ${process.versions.node} has no global WebSocket, which the Chrome driver needs (Node 22 or later)` : null;
const cantDrive = !noSocket && !canDrive ? 'no Chrome here' : null;
const SKIP = !inTree ? 'not in the tree: its CLI (docs/devteam/scripts/cli.mjs) and gateway serve the built hub app (node test/split/apps-try.mjs test/apps-hub-e2e.test.mjs)'
  : noSocket ? noSocket
  : cantDrive && !process.env.CI ? cantDrive
  : false;

const HUB = PORTS;
const P = PORTS + 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bounded = (f, ms = 15000) => Promise.race([Promise.resolve().then(f), sleep(ms)]);

// H7's stand-in for ttyd's page: xterm's fit sends a size only once a character cell has been measured, and on
// each window resize (which Chrome delivers in a frame's rendering steps: none for a display:none frame)
const TTYD_STANDIN = `<!doctype html><html><body style="margin:0"><span id="cell" style="font: 14px monospace">W</span><script>
window.__sent = [];
const fit = () => { const w = document.getElementById('cell').getBoundingClientRect(); if (!(w.width > 0 && w.height > 0)) return; const s = Math.max(2, Math.floor(innerWidth / w.width)) + 'x' + Math.max(1, Math.floor(innerHeight / w.height)); if (window.__sent[window.__sent.length - 1] !== s) window.__sent.push(s); };
addEventListener('resize', fit);
fit();
</script></body></html>`;

// what went wrong in a document, from before its first script: errors, unhandled rejections, console.error and
// CSP violations; installed in every document the tab loads, frames included, each keeping its own list
const WATCH = `(() => {
  const w = window.__w = { errors: [], rejections: [], consoleErrors: [], cspv: [] };
  addEventListener('error', (e) => w.errors.push(String(e.message).slice(0, 300)));
  addEventListener('unhandledrejection', (e) => w.rejections.push(String(e.reason && e.reason.stack ? e.reason.stack.split('\\n')[0] : e.reason).slice(0, 300)));
  const ce = console.error;
  console.error = function (...a) { w.consoleErrors.push(a.map(String).join(' ').slice(0, 300)); return ce.apply(this, a); };
  const WS = window.WebSocket;
  w.ws = [];
  if (WS) window.WebSocket = class extends WS { constructor(...a) { super(...a); const r = { url: String(a[0]), open: false }; w.ws.push(r); this.addEventListener('open', () => { r.open = true; }); } };
  document.addEventListener('securitypolicyviolation', (e) => w.cspv.push(e.effectiveDirective + ' ' + (e.blockedURI || 'inline')));
})();`;

// polls a page expression until truthy; an evaluate mid-navigation is "not yet"
async function until(p, what, expr, ms = 30000, inOrigin = null) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { last = inOrigin ? await p.evIn(inOrigin, expr) : await p.ev(expr); if (last) return last; } catch (e) { last = String(e.message ?? e).slice(0, 200); }
    if (Date.now() > end) assert.fail(`timed out: ${what} (last: ${JSON.stringify(last)})`);
    await sleep(200);
  }
}
async function untilNode(f, what, ms = 60000) {
  const end = Date.now() + ms;
  for (;;) { try { if (await f()) return; } catch {} if (Date.now() > end) assert.fail(`timed out: ${what}`); await sleep(250); }
}

// the hub route's policy, as the app's build and the design give it: script-src 'self' plus the / route's hashes,
// no 'unsafe-inline' among the scripts
function hubPolicy(csp, where) {
  const hashes = JSON.parse(cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'csp-hashes.json'), 'utf8')).pages['/'];
  assert.ok(Array.isArray(hashes) && hashes.length > 0, `${where}: csp-hashes.json names the / route's inline scripts`);
  const scriptSrc = (csp ?? '').split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src '));
  assert.ok(scriptSrc, `${where}: the hub route sends a script-src (${csp})`);
  const got = scriptSrc.split(/\s+/).slice(1);
  assert.ok(got.includes("'self'") && !got.includes("'unsafe-inline'"), `${where}: script-src 'self', no 'unsafe-inline' (${scriptSrc})`);
  for (const h of hashes) assert.ok(got.includes(`'${h}'`), `${where}: script-src names ${h}`);
}

// the hub's page in a tab: the app, its tabs, a project's frame, and nothing wrong; origin(name) is a project's
// dashboard origin as this hub frames it
async function walk(p, where, { origin }) {
  await until(p, `${where}: the hub drawn`, `document.querySelectorAll('.ov-card').length === 2 && document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Overview'`, 60000);
  // H1 the app: its own scripts from /_next/, and the page the build exported
  assert.ok(await p.ev(`document.querySelectorAll('script[src^="/_next/"]').length > 0`), `${where}: the export's scripts`);
  assert.ok(await p.ev(`!!window.__w`), `${where}: the watch is installed`);
  // H5 the hub's live line: its /presence socket opens (8a46834b's hub half, presConnect at boot)
  await until(p, `${where}: the hub's /presence socket open`, `(window.__w?.ws ?? []).some((x) => new URL(x.url).pathname === '/presence' && x.open)`, 30000);
  // H2 the tabs: one per project beside the Overview; Settings by its link; back to the Overview
  const tabs = await p.ev(`JSON.stringify([...document.querySelectorAll('nav#tabs [role=tab]')].map((x) => x.textContent))`);
  for (const n of ['Overview', 'alpha', 'beta']) assert.ok(JSON.parse(tabs).some((t) => t.startsWith(n)), `${where}: a tab for ${n} (${tabs})`);
  await p.ev(`document.querySelector('#ov-body > .ov-head a.set').click()`);
  await until(p, `${where}: Settings shown`, `!document.getElementById('settings-view').hidden && location.hash === '#settings' && document.querySelector('#hub-settings .sec') !== null`);
  await p.ev(`[...document.querySelectorAll('nav#tabs [role=tab]')].find((x) => x.textContent === 'Overview').click()`);
  await until(p, `${where}: the Overview again`, `!document.getElementById('overview').hidden && location.hash === '#overview'`);
  // H3 a project's frame: its tab shows its dashboard, which runs
  await p.ev(`[...document.querySelectorAll('nav#tabs [role=tab]')].find((x) => x.textContent.startsWith('alpha')).click()`);
  await until(p, `${where}: alpha's frame shown`, `document.querySelectorAll('iframe:not([hidden])').length === 1 && document.getElementById('overview').hidden`);
  const src = await p.ev(`document.querySelector('iframe:not([hidden])').src`);
  assert.equal(new URL(src).origin, origin('alpha'), `${where}: the frame is alpha's dashboard`);
  await until(p, `${where}: alpha's dashboard running in the frame`, `document.readyState === 'complete' && typeof loadFleet === 'function' && document.querySelector('script[src^="/_next/"]') !== null`, 60000, origin('alpha'));
  await sleep(500);
  // H4 nothing went wrong: the hub's document and alpha's
  for (const [doc, o] of [['the hub', null], ["alpha's dashboard", origin('alpha')]]) {
    const w = JSON.parse(await (o ? p.evIn(o, 'JSON.stringify(window.__w ?? null)') : p.ev('JSON.stringify(window.__w ?? null)')));
    assert.ok(w, `${where}, ${doc}: the watch ran`);
    for (const k of ['errors', 'rejections', 'consoleErrors', 'cspv']) assert.deepEqual(w[k], [], `${where}, ${doc}: no ${k}`);
  }
  // the harness's own record (test/lib/chrome.mjs): every violation it saw, taken here so this assertion names it
  assert.deepEqual(p.cspTaken.map((v) => `${v.directive} ${v.blocked}`), [], `${where}: the harness saw no CSP violation`);
  // H6 (kit-1012 T3b) a shown frame renders as it always has: filling the pane, live to the pointer and the keyboard
  const shown = await frameAt(p, 'iframe:not([hidden])');
  assert.deepEqual(shown, { inert: false, display: 'block', position: 'absolute', opacity: '1', pe: 'auto', rect: shown.main, main: shown.main, focused: true, hit: true, axIgnored: false }, `${where}: alpha's shown frame fills the pane, takes the pointer and the keyboard's focus, and is in the accessibility tree`);
  // a hidden one stays rendered, so its dashboard keeps running, but takes no focus or clicks and is out of the
  // accessibility tree
  await p.ev(`[...document.querySelectorAll('nav#tabs [role=tab]')].find((x) => x.textContent === 'Overview').click()`);
  await until(p, `${where}: the Overview over alpha's frame`, `!document.getElementById('overview').hidden && document.querySelectorAll('iframe[hidden]').length === 1`);
  const hid = await frameAt(p, 'iframe[hidden]');
  assert.deepEqual({ inert: hid.inert, focused: hid.focused, hit: hid.hit, pe: hid.pe, opacity: hid.opacity, axIgnored: hid.axIgnored }, { inert: true, focused: false, hit: false, pe: 'none', opacity: '0', axIgnored: true }, `${where}: alpha's hidden frame is inert, takes no focus or click, and is out of the accessibility tree`);
  assert.notEqual(hid.display, 'none', `${where}: alpha's hidden frame stays rendered (a dashboard boots on an animation frame)`);
  assert.ok(await p.evIn(origin('alpha'), `typeof loadFleet === 'function'`), `${where}: alpha's dashboard still runs, hidden`);
}

// H6 (kit-1012 T3b): the frame's place on the page and in the accessibility tree. ax is Chrome's own reading of the
// node (Accessibility.getPartialAXTree): an inert or hidden node is ignored there.
async function frameAt(p, sel) {
  const look = JSON.parse(await p.ev(`(() => { const f = document.querySelector(${JSON.stringify(sel)}); const m = document.getElementById('frames').getBoundingClientRect(); const r = f.getBoundingClientRect(); const c = getComputedStyle(f); f.focus(); return JSON.stringify({ inert: f.inert, display: c.display, position: c.position, opacity: c.opacity, pe: c.pointerEvents, rect: [r.left, r.top, r.width, r.height].map(Math.round), main: [m.left, m.top, m.width, m.height].map(Math.round), focused: document.activeElement === f, hit: document.elementFromPoint(Math.round(r.left), Math.round(r.top)) === f }); })()`));
  const { result } = await p.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(sel)})` });
  const ax = await p.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
  look.axIgnored = ax.nodes[0]?.ignored === true;
  return look;
}

async function tab(chrome) {
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Network.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  // H4: the harness fails a test on a violation it didn't take; this takes each, so H4's assertion fails instead
  p.cspTaken = [];
  p.spare((v) => { p.cspTaken.push(v); return true; });
  return p;
}

test('the hub app end to end: the laptop hub and the gateway each serve it; tabs, Settings and a project frame, nothing wrong', { skip: SKIP, timeout: 240000 }, async (t) => {
  if (cantDrive) assert.fail(`in the tree with CI set, and ${cantDrive}`);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-e2e-'));
  const stops = [];
  t.after(async () => { for (const s of stops.reverse()) { try { await bounded(s); } catch {} } fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(P), DEVTEAM_HUB_RETRY_MS: '500', CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_HUB_RETRY_MS'].includes(k)) delete env[k];
  const A = bareProject(base, 'alpha');
  const B = bareProject(base, 'beta');
  for (const r of [A, B]) execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: r });
  const a = startDashboard(A, env);
  stops.push(() => a.stop());
  await untilNode(() => a.out().includes(`127.0.0.1:${P}`), "alpha's dashboard");
  const b = startDashboard(B, env);
  stops.push(() => b.stop());
  await untilNode(async () => { const l = (await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances; return l.length === 2 && l.every((x) => x.pulse); }, 'the hub listing both projects');
  // the ports (E5): the hub on PORTS, the dashboards on PORTS + 1 and + 2, all in the test block, never the owner's
  const listed = (await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances;
  const ports = Object.fromEntries(listed.map((x) => [x.name, Number(x.port)]));
  assert.deepEqual([HUB, ports.alpha, ports.beta], [PORTS, PORTS + 1, PORTS + 2], 'the hub on PORTS, alpha on PORTS + 1, beta on PORTS + 2');
  for (const n of [HUB, ports.alpha, ports.beta]) assert.ok(n >= PORTS && n <= PORTS + 99 && n !== 4320 && n !== 4321, `port ${n}: in [PORTS, PORTS + 99] (${PORTS}), never 4320 or 4321`);

  const chrome = await openChrome();
  stops.push(() => chrome.close());

  // ---- the laptop hub ----
  const res = await fetch(`http://127.0.0.1:${HUB}/`);
  assert.equal(res.status, 200, 'the laptop hub answers /');
  const html = await res.text();
  assert.equal(html, cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'index.html'), 'utf8'), "the laptop hub's / is the build's index.html");
  hubPolicy(res.headers.get('content-security-policy'), 'the laptop hub');
  const p = await tab(chrome);
  stops.push(() => p.close());
  await p.send('Page.navigate', { url: `http://127.0.0.1:${HUB}/` });
  await walk(p, 'the laptop hub', { origin: (n) => `http://127.0.0.1:${n === 'alpha' ? P : P + 1}` });

  // ---- the gateway, in front of the same hub, its hub app from DEVTEAM_HUB_APP ----
  process.env.DEVTEAM_HUB_APP = HUB_APP;
  const G = await import('../cloud/gateway.mjs');
  const dir = path.join(base, 'gateway');
  fs.mkdirSync(dir, { mode: 0o700 });
  const TOK = crypto.randomBytes(32);
  const u = (x) => Buffer.from(x).toString('base64url');
  const now = Date.now();
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ passkeys: [{ id: 'k1', name: 'k', rp: 'box.localhost', createdAt: new Date(now).toISOString() }], sessions: [{ hash: u(crypto.createHash('sha256').update(TOK).digest()), method: 'k1', at: now, expires: now + 3600e3 }], pushSubs: [] }), { mode: 0o600 });
  const ttyd = path.join(dir, 'ttyd.html');
  // H7: a stand-in for ttyd's page that does what its fit does: on load and on each resize, when a character cell
  // has a width, the columns and rows it would send to the shared tmux window (kept in __sent, each change once)
  fs.writeFileSync(ttyd, TTYD_STANDIN);
  const port = await freePort();
  assert.ok(port !== 4320 && (port < HUB || port > P + 24), 'the gateway is outside the hub and the instance block');
  const g = G.createGateway({ publicUrl: `http://box.localhost:${port}`, dir, ttydPort: await freePort(), ttydPage: ttyd, log: () => {} });
  await new Promise((ok) => g.server.listen(port, '127.0.0.1', ok));
  stops.push(() => new Promise((ok) => { g.server.closeAllConnections?.(); g.server.close(ok); }));
  await g.pollPush().catch(() => {});
  assert.equal(G.gatewayHubPage({}).dir, HUB_APP, "the gateway's hub app is DEVTEAM_HUB_APP's");
  const hubAt = `http://box.localhost:${port}`;
  const instAt = (n) => `http://${n}.box.localhost:${port}`;
  const q = await tab(chrome);
  stops.push(() => q.close());
  const termAt = `http://term.box.localhost:${port}`;
  for (const at of [hubAt, instAt('alpha'), instAt('beta'), termAt]) await q.send('Network.setCookie', { name: 'devteam_session', value: u(TOK), url: `${at}/` });
  const viaNode = await new Promise((ok, no) => {
    const r = http.get({ host: '127.0.0.1', port, path: '/', headers: { host: `box.localhost:${port}`, cookie: `devteam_session=${u(TOK)}` } }, (s) => { let b2 = ''; s.on('data', (c) => { b2 += c; }); s.on('end', () => ok({ status: s.statusCode, csp: s.headers['content-security-policy'], body: b2 })); });
    r.on('error', no);
  });
  assert.equal(viaNode.status, 200, 'the gateway answers / signed in');
  assert.equal(viaNode.body, cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'index.html'), 'utf8'), "the gateway's / is the build's index.html");
  hubPolicy(viaNode.csp, 'the gateway');
  await q.send('Page.navigate', { url: `${hubAt}/` });
  await walk(q, 'the gateway', { origin: instAt });
  // H7 (kit-1012, d-20261201-201759723): hiding the Terminal tab never changes the size it gave the tmux window
  await q.ev(`[...document.querySelectorAll('nav#tabs [role=tab]')].find((x) => x.textContent.startsWith('Terminal')).click()`);
  await until(q, 'the gateway: the terminal shown', `document.querySelectorAll('iframe[data-term]:not([hidden])').length === 1`);
  await untilNode(async () => (await q.evIn(termAt, 'JSON.stringify(window.__sent ?? [])').then(JSON.parse)).length > 0, "the gateway: the terminal's size sent");
  const sentShown = JSON.parse(await q.evIn(termAt, 'JSON.stringify(window.__sent)'));
  await q.ev(`[...document.querySelectorAll('nav#tabs [role=tab]')].find((x) => x.textContent === 'Overview').click()`);
  await until(q, 'the gateway: the terminal hidden', `!document.getElementById('overview').hidden && document.querySelector('iframe[data-term]')?.hidden === true`);
  // the frames a resize would come in: the hub's next few animation frames, then the terminal's own record
  await q.ev('new Promise((r) => { let n = 0; const f = () => (++n < 10 ? requestAnimationFrame(f) : r(true)); requestAnimationFrame(f); })');
  await sleep(500);
  assert.deepEqual(JSON.parse(await q.evIn(termAt, 'JSON.stringify(window.__sent)')), sentShown, 'the gateway: hiding the Terminal tab sends the tmux window no new size');
});
