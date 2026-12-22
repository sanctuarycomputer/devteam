// kit-1007 (spec §7): the dashboard app, end to end, in the tree. One scratch project, its dashboard and one Chrome
// tab walk every page, redirect and peek kind, the threads panel and a viewer path, check the page globals the
// tests read (spec §1), and find no error, no unhandled rejection, no console.error and no CSP violation.
// Runs in the tree only (node test/split/apps-try.mjs test/apps-dashboard-e2e.test.mjs); elsewhere it skips,
// saying why. In a tree with CI set, no Chrome fails it instead (before Node 22, no WebSocket: it skips).
// Ports: +2 hub, +3 instance base (the dashboard is pinned with --port, so it scans nothing)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { PORTS, dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { landArtifact, VIEWER_MOCK } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KIT = path.join(ROOT, 'docs', 'devteam');
// the tree: its CLI serves the built apps (as test/apps-design-system.test.mjs reads it)
const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const nodeMajor = Number(process.versions.node.split('.')[0]);
// The Chrome driver (test/lib/chrome.mjs) talks to Chrome over Node's global WebSocket, which came in Node 22: before
// it the browser cases skip, saying so, even in the tree with CI set (the release check runs Node 18 and 20 there).
const noSocket = typeof WebSocket !== 'function' || nodeMajor < 22 ? `Node ${process.versions.node} has no global WebSocket, which the Chrome driver needs (Node 22 or later)` : null;
const cantDrive = !noSocket && !canDrive ? 'no Chrome here' : null;
const SKIP = !inTree ? 'not in the tree: its CLI (docs/devteam/scripts/cli.mjs) serves the built dashboard app (node test/split/apps-try.mjs test/apps-dashboard-e2e.test.mjs)'
  : noSocket ? noSocket
  : cantDrive && !process.env.CI ? cantDrive
  : false;

// index.html's router table (its shell-routes block, which apps/dashboard/src/lib/shell-routes.ts moved): the app's
// SHELL_ROUTES must be this, and every entry is walked from here, so a page, redirect or peek kind the app dropped fails
const PAGES = ['overview', 'goals', 'progress', 'board', 'library', 'trust', 'efficiency', 'awareness', 'governance', 'sensors', 'jobs', 'retros', 'loop', 'settings'];
const REDIRECTS = {
  monitoring: 'sensors', health: 'sensors/fleet',
  'loop/observe': 'loop',
  inbox: 'overview?th=inbox', questions: 'overview?th=inbox',
};
const PEEKS = ['ticket', 'goal', 'feature', 'story', 'release', 'wave', 'milestone', 'act', 'decision', 'retro', 'lesson', 'problem', 'thread', 'planner', 'q', 'file', 'sensor', 'observation', 'signal', 'learning', 'lib', 'class', 'recurring', 'builtin', 'chore', 'artifact', 'preview'];
// E4's kinds: the two viewers open as documents of their own (E6)
const PEEK_KINDS = PEEKS.filter((k) => k !== 'artifact' && k !== 'preview');
// index.html opens every one of them on an id that isn't there, as a not-found peek (the old page's own run,
// kit-1007 records probe/e4-old-page.json): a kind with no record in the project gets no-such-<kind>
// G1: spec §1's names and kit-1100's GOALS_HTML (PR #882), each with the typeof index.html's page gives it drawn
// on #overview (the old page's own run, kit-1007 records probe/g1-old-page.json; the same after every peek kind)
const G1 = {
  DATA: 'object', VIEW_WRITES: 'string', PUBLIC: 'object', PAGE_NOW: 'string', SHELL_ROUTES: 'object', $: 'function',
  threadsTabs: 'object', FLEET: 'object', goalStepData: 'function', GOV: 'object', PRESSED: 'number', SAVING: 'number',
  LAST_HEAD: 'string', loading: 'object', ROUTED: 'boolean', RAW: 'object', HELD: 'object', PRESSES: 'object', TAB: 'string',
  picks: 'object', KIND_ICON: 'object', choicesOf: 'function', tPins: 'function', INBOX_AT: 'object', GOALS_HTML: 'string',
};

// What went wrong in the tab, from before each document's first script: errors, unhandled rejections, console.error
// and CSP violations. The top document of the dashboard's origin only, and kept in the tab's sessionStorage, so
// every document the tab loads (a fresh visit, the viewer's own) adds to one record that E7 reads at the end.
// It writes that record as soon as it installs, so a missing record means no watch ran (E7 fails on it).
// sockets and presSent are the document's own: each WebSocket it opened, and each message it sent on a /presence one.
const WATCH_KEY = '__e2e_watch';
const WATCH = `(() => {
  if (window.top !== window || location.protocol !== 'http:') return;
  let kept = null;
  try { kept = JSON.parse(sessionStorage.getItem(${JSON.stringify(WATCH_KEY)}) || 'null'); } catch {}
  const w = window.__w = { errors: [], rejections: [], consoleErrors: [], cspv: [], ...(kept || {}), sockets: [], presSent: [] };
  const where = () => location.pathname + location.hash;
  const save = () => { try { sessionStorage.setItem(${JSON.stringify(WATCH_KEY)}, JSON.stringify({ errors: w.errors, rejections: w.rejections, consoleErrors: w.consoleErrors, cspv: w.cspv })); } catch {} };
  const keep = (list, s) => { w[list].push(String(s).slice(0, 400) + ' at ' + where()); save(); };
  save();
  addEventListener('error', (e) => keep('errors', e.message));
  addEventListener('unhandledrejection', (e) => keep('rejections', e.reason && e.reason.stack ? e.reason.stack.split('\\n')[0] : e.reason));
  const ce = console.error;
  console.error = function (...a) { keep('consoleErrors', a.map(String).join(' ')); return ce.apply(this, a); };
  document.addEventListener('securitypolicyviolation', (e) => keep('cspv', e.violatedDirective + ' ' + (e.blockedURI || 'inline')));
  const WS = window.WebSocket;
  window.WebSocket = function (...a) { w.sockets.push({ url: String(a[0]), at: performance.now() }); return new WS(...a); };
  window.WebSocket.prototype = WS.prototype;
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  const send = WS.prototype.send;
  WS.prototype.send = function (d) { if (String(this.url).endsWith('/presence')) w.presSent.push(String(d).slice(0, 400)); return send.call(this, d); };
})();`;

// Polls a page expression until it is truthy (an evaluate that lands mid-navigation is "not yet"), or fails saying
// what it waited for and what it last saw. It stops at once when signal() (the running subtest's) aborts, so a
// subtest that timed out leaves the shared tab to the next one.
const NAV_GONE = /navigated or closed|Cannot find context|context was destroyed|Execution context/i;
const soonOn = (p, signal) => async (expr, what, ms = 15000) => {
  const end = Date.now() + ms;
  const sig = signal();
  let last;
  for (;;) {
    if (sig?.aborted) assert.fail(`stopped (the case ended): ${what}`);
    try { last = await p.ev(expr); if (last) return last; } catch (e) { if (!NAV_GONE.test(e.message)) last = e.message; }
    if (Date.now() > end) assert.fail(`timed out: ${what}${last === undefined || last === false ? '' : ` (last: ${JSON.stringify(last)})`}`);
    await new Promise((r) => { const tm = setTimeout(r, 100); sig?.addEventListener('abort', () => { clearTimeout(tm); r(); }, { once: true }); });
  }
};

// The file's one fixture, for every case (T4's and T5's): a threads project (threadsFixture) with a goal, a ticket, a
// question, a review question whose page (committed on main) loads the dashboard's devteam-ui.js and, once ready,
// draws devteam.markdown('**b**') into #md, an image (dot.png, on main) and an artifact landed on main (VIEWER_MOCK); its dashboard on a scratch
// HOME, a hub port of PORTS + 2 (never 4320) and every other DEVTEAM_* unset; and one Chrome tab with the watch.
// Gives { p, port, origin, root, url(hash), load(hash), drawn(), errors() }, and ids, soon(expr, what, ms), during(signal)
// (soon's polls stop when it aborts) and inFrame(match, expr): expr in a frame whose URL match(url) accepts, through an
// isolated world on it.
async function e2eFixture(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-e2e-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  // the kit's commands the fixture runs (F.sup, F.g, landArtifact) see the scratch HOME and ports too, and the env
  // cleaned as the dashboard's is below (threadsFixture's env is process.env's)
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  Object.assign(process.env, { HOME: home, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3) });
  for (const k of Object.keys(process.env)) if ((k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) || k === 'TMUX' || k === 'TMUX_PANE') delete process.env[k];
  const F = threadsFixture('e2e');
  // F.done() would kill the fixture's tmux server: its folders are removed instead (it starts none here)
  const tmuxDir = F.env({}).TMUX_TMPDIR;
  later(() => { fs.rmSync(F.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); fs.rmSync(tmuxDir, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(F.old, 'review'));
  fs.writeFileSync(path.join(F.old, 'review/page.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title><script src="devteam-ui.js"></script></head>\n<body>\n<p>Look.</p><div id="md"></div>\n<script>devteam.ready(() => devteam.markdown(\'**b**\').then((h) => { document.getElementById(\'md\').innerHTML = h; }));</script>\n</body></html>\n');
  // an image the dashboard serves (/api/file?path=dot.png, from main), for K1's and K2's image: a 1x1 PNG
  fs.writeFileSync(path.join(F.old, 'dot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
  F.g(['add', '-A', 'review', 'dot.png'], F.old);
  F.g(['commit', '-qm', 'a review page and an image'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const rate = ['--stake', '1', '--urgency', '1'];
  const ids = { goal: F.goal, ticket: 'ch-01-small', artifact: 'e2e-mock' };
  F.sup(['ticket', 'add', ids.ticket, '--json', JSON.stringify({ title: 'small', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['small/**'], done_when: ['the small check passes'], notes: 'turns on small' })]);
  ids.q = F.sup(['ask', '--question', 'Which way?', '--goal', F.goal, '--choices', '[{"label":"Left"},{"label":"Right"}]', ...rate]);
  ids.review = F.sup(['ask', '--kind', 'review', '--question', 'Does it look right?', '--ref', 'main', '--page', 'review/page.html', ...rate]);
  // as test/dashboard.viewer.test.mjs lands its mock: the tree id, and the slug its viewer route takes
  ids.artifactTree = landArtifact(F, ids.artifact, VIEWER_MOCK);
  const env = { ...F.env({}), HOME: home, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3) };
  // DEVTEAM_BOX stays (lib/kit.mjs sets it off), as test/dashboard-pages.test.mjs keeps it
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const { dash, port } = await dashboardOnFreePort(F.old, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  let signal = null;
  const during = (s) => { signal = s; };
  const soon = soonOn(p, () => signal);
  const origin = `http://127.0.0.1:${port}`;
  const url = (hash = '') => `${origin}/${hash}`;
  // the page loaded and drawn: no DATA asked for here, which E1 checks itself
  const drawn = () => soon("location.protocol === 'http:' && document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')", 'the dashboard drawn', 30000);
  // a fresh visit: a new document
  const load = async (hash = '') => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: url(hash) });
    await drawn();
  };
  // the watch's record, as the tab's current document reads it: { href, origin, kept (null when there is no record), unread? }
  const errors = async () => p.ev(`(() => { const at = { href: location.href, origin: location.origin }; try { return { ...at, kept: JSON.parse(sessionStorage.getItem(${JSON.stringify(WATCH_KEY)}) || 'null') }; } catch (e) { return { ...at, kept: null, unread: String(e) }; } })()`);
  // A browser-level DevTools connection, opened at the first need: a sandboxed frame runs in a process of its own (an
  // iframe target), out of reach of the page's own connection (as test/project-hosts-e2e.test.mjs reaches one).
  let browser = null;
  const devtools = async () => {
    if (browser) return browser;
    const profile = path.dirname(chrome.tmp);
    const [dport, wsPath] = cliRead(fs.readFileSync, fs, path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${dport}${wsPath}`);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('no browser DevTools socket')); });
    later(() => ws.close());
    let seq = 0;
    const waits = new Map();
    ws.onmessage = (m) => { const o = JSON.parse(m.data); const w = o.id && waits.get(o.id); if (!w) return; waits.delete(o.id); if (o.error) w.no(new Error(`${w.method}: ${o.error.message}`)); else w.ok(o.result); };
    const call = (method, params = {}, sessionId) => new Promise((ok, no) => {
      const id = ++seq;
      const timer = setTimeout(() => { waits.delete(id); no(new Error(`${method}: no answer in 30 s`)); }, 30000);
      timer.unref();
      waits.set(id, { method, ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
    browser = { call };
    return browser;
  };
  const evalResult = (expression, r) => { if (r.exceptionDetails) throw new Error(`${expression}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`); return r.result.value; };
  // expr in the frame whose URL match(url) accepts: an isolated world on it from the page's connection, or, for a
  // frame in a process of its own, its iframe target's; undefined while there is no such frame
  const inFrame = async (match, expression) => {
    const { frameTree } = await p.send('Page.getFrameTree');
    const frames = [];
    const walk = (n) => { frames.push(n.frame); for (const c of n.childFrames ?? []) walk(c); };
    walk(frameTree);
    const f = frames.find((x) => match(x.url));
    if (f) {
      const { executionContextId } = await p.send('Page.createIsolatedWorld', { frameId: f.id, worldName: 'e2e' });
      return evalResult(expression, await p.send('Runtime.evaluate', { expression, contextId: executionContextId, returnByValue: true, awaitPromise: true }));
    }
    const { call } = await devtools();
    const { targetInfos } = await call('Target.getTargets');
    const target = targetInfos.find((x) => x.type === 'iframe' && match(x.url));
    if (!target) return undefined;
    const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
    try { return evalResult(expression, await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)); } finally { await call('Target.detachFromTarget', { sessionId }).catch(() => {}); }
  };
  return { p, port, origin, root: F.old, ids, url, load, drawn, errors, soon, during, inFrame };
}

// a section shown: the pages index.html shows, as test/dashboard-pages.test.mjs reads them
const SHOWN = "[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page)";
const SEEN = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e || e.hidden) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0; })()`;
const PANEL_OPEN = "document.body.classList.contains('threads-open')";
// open and slid in (a click on its close while it moves lands beside the button), as test/dashboard-inbox-panel.test.mjs waits
const PANEL_AT_REST = `(${PANEL_OPEN} && getComputedStyle(document.getElementById('threads')).transform === 'none')`;
const PANEL_SAYS = "({ hash: location.hash, open: document.body.classList.contains('threads-open'), transform: getComputedStyle(document.getElementById('threads')).transform, at: (() => { const r = document.getElementById('th-close')?.getBoundingClientRect(); return r ? [r.left, r.top, r.width, r.height].map(Math.round).join(' ') : 'no #th-close'; })() })";
const ON_INBOX = `${PANEL_OPEN} && document.querySelector('#th-tabs [role="tab"][data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;
const DRAWER_OPEN = (kind) => `typeof DRAWER === 'object' && DRAWER !== null && DRAWER.kind === ${JSON.stringify(kind)} && document.querySelector('#drawer')?.hidden === false`;

// kit-1565: the app's table against index.html's, whole, entry by entry and in order. The tree has no index.html: there,
// this file's own copies stand for it, and where index.html is, they are held to it too.
test("the app's SHELL_ROUTES is index.html's", () => {
  const table = (file) => {
    const src = cliRead(fs.readFileSync, fs, path.join(ROOT, file), 'utf8');
    const a = src.indexOf('/* shell-routes start */'), b = src.indexOf('/* shell-routes end */');
    assert.ok(a >= 0 && b > a, `${file} holds the shell-routes block`);
    // the app's two declarations without their `export ` and types
    const js = src.slice(a, b).replace(/^export /gm, '').replace(/^(const SHELL_ROUTES_PAGES): string\[\] =/m, '$1 =').replace(/^(const SHELL_ROUTES): \{.*\} = \{$/m, '$1 = {');
    const r = vm.runInNewContext(`${js}\n;SHELL_ROUTES`);
    return JSON.parse(JSON.stringify({ ...r, links: Object.entries(r.links), files: r.files.map(([re, home]) => [String(re), home]), redirects: Object.entries(r.redirects) }));
  };
  const app = table('apps/dashboard/src/lib/shell-routes.ts');
  assert.deepEqual({ pages: app.pages, peeks: app.peeks, redirects: app.redirects }, { pages: PAGES, peeks: PEEKS, redirects: Object.entries(REDIRECTS) }, "the app's table is this file's copies");
  if (!fs.existsSync(path.join(KIT, 'dashboard', 'index.html'))) return;
  const page = table('docs/devteam/dashboard/index.html');
  assert.deepEqual(app, page, "the app's table is index.html's");
});

test('the dashboard app end to end, in the tree', { skip: SKIP, timeout: 280000 }, async (t) => {
  if (cantDrive) assert.fail(`in the tree with CI set, and ${cantDrive}`);
  const X = await e2eFixture(t);
  const { p, ids, load, soon, inFrame } = X;
  const sub = (name, fn) => t.test(name, { timeout: 90000 }, (st) => { X.during(st.signal); return fn(st); });

  await sub('E1 / serves the app, and the data is drawn', async () => {
    await load('');
    assert.equal(await p.ev("!!document.querySelector('script[src*=\"/_next/\"]')"), true, "/ loads the app's /_next/ scripts");
    await soon("typeof DATA === 'object' && DATA !== null", 'DATA drawn', 15000).catch(() => {});
    assert.equal(await p.ev("typeof DATA === 'object' && DATA !== null ? 'drawn' : typeof DATA"), 'drawn', 'typeof DATA is object, and not null');
  });

  await sub("G1 the globals: each name resolves with index.html's typeof", async () => {
    await p.ev("location.hash = '#overview'");
    await soon(`JSON.stringify(${SHOWN}) === '["overview"]'`, 'Overview');
    const seen = await p.ev(`({ ${Object.keys(G1).map((n) => `${JSON.stringify(n)}: typeof ${n}`).join(', ')} })`);
    assert.deepEqual(seen, G1);
  });

  await sub('E2 every page shows its section alone', async () => {
    const wrong = [];
    for (const id of PAGES) {
      await p.ev(`location.hash = ${JSON.stringify(`#${id}`)}`);
      try { await soon(`JSON.stringify(${SHOWN}) === ${JSON.stringify(JSON.stringify([id]))}`, `page ${id} alone`, 10000); } catch { wrong.push(`#${id}: shown ${JSON.stringify(await p.ev(SHOWN))}`); }
    }
    assert.deepEqual(wrong, [], 'every page alone');
    assert.deepEqual(await p.ev('SHELL_ROUTES.pages'), PAGES, "the app's pages are index.html's");
  });

  await sub('E3 every redirect ends at its target', async () => {
    const wrong = [];
    for (const [from, to] of Object.entries(REDIRECTS)) {
      await p.ev("location.hash = '#board'");
      await soon("location.hash.startsWith('#board')", '#board');
      await p.ev(`location.hash = ${JSON.stringify(`#${from}`)}`);
      try { await soon(`location.hash === ${JSON.stringify(`#${to}`)}`, `#${from} to #${to}`, 10000); } catch { wrong.push(`#${from}: ${await p.ev('location.hash')}, not #${to}`); }
    }
    // the inbox redirects leave the panel open: closed again for what follows, before any assertion
    if (await p.ev(PANEL_OPEN)) {
      await soon(PANEL_AT_REST, 'the panel at rest');
      await p.click('#th-close');
      await soon(`!${PANEL_OPEN}`, 'the panel closed').catch(async (e) => assert.fail(`${e.message}: ${JSON.stringify(await p.ev(PANEL_SAYS))}`));
    }
    assert.deepEqual(wrong, [], 'every redirect at its target');
    assert.deepEqual(await p.ev('SHELL_ROUTES.redirects'), REDIRECTS, "the app's redirects are index.html's");
  });

  await sub('E4 every peek kind opens the drawer on its kind', async () => {
    const id = { ticket: ids.ticket, goal: ids.goal, q: ids.q };
    const wrong = [];
    for (const kind of PEEK_KINDS) {
      await p.ev("location.hash = '#overview'");
      await soon("document.querySelector('#drawer')?.hidden === true", 'the drawer closed');
      const head = kind === 'file' ? '#file?path=README.md' : `#${kind}/${encodeURIComponent(id[kind] ?? `no-such-${kind}`)}`;
      await p.ev(`location.hash = ${JSON.stringify(head)}`);
      try { await soon(DRAWER_OPEN(kind), `${head}: the drawer on ${kind}`, 10000); } catch { wrong.push(`${head}: ${JSON.stringify(await p.ev("({ kind: typeof DRAWER === 'object' && DRAWER ? DRAWER.kind : typeof DRAWER, hidden: document.querySelector('#drawer')?.hidden ?? 'no #drawer' })"))}`); }
    }
    await p.ev("location.hash = '#overview'");
    assert.deepEqual(wrong, [], 'every peek kind opened');
    assert.deepEqual(await p.ev('SHELL_ROUTES.peeks'), PEEKS, "the app's peek kinds are index.html's");
  });

  await sub('E5 #overview?th=inbox opens the threads panel on Inbox, and its close shuts it', async () => {
    await p.ev("location.hash = '#overview'");
    await soon(`JSON.stringify(${SHOWN}) === '["overview"]' && !${PANEL_OPEN}`, 'Overview, the panel shut').catch(async (e) => assert.fail(`${e.message}: ${JSON.stringify(await p.ev(PANEL_SAYS))}`));
    await p.ev("location.hash = '#overview?th=inbox'");
    await soon(`${ON_INBOX} && ${SEEN('#th-pane')} && ${PANEL_AT_REST}`, 'the panel open on Inbox, at rest');
    await p.click('#th-close');
    await soon(`!${PANEL_OPEN} && !location.hash.includes('th=')`, 'the panel shut by its close').catch(async (e) => assert.fail(`${e.message}: ${JSON.stringify(await p.ev(PANEL_SAYS))}`));
  });

  // dashboard-shell@11 (kit-1565): a page's tab is a path segment, in what the page writes and in what it reads
  await sub("E8a pressing Loop's Orient tab writes #loop/orient", async () => {
    await load('#loop');
    await soon(`JSON.stringify(${SHOWN}) === '["loop"]' && ${SEEN('#loop-tabs [data-tab="orient"]')}`, 'Loop, its tabs drawn');
    // every address the press writes, in order: the router rewrites an old one in place, so the last alone hides it
    await p.ev("window.__heads = []; addEventListener('hashchange', (e) => __heads.push(new URL(e.newURL).hash)); void 0");
    await p.click('#loop-tabs [data-tab="orient"]');
    await soon("location.hash === '#loop/orient' && document.querySelector('#loop-tabs [data-tab=\"orient\"]').getAttribute('aria-selected') === 'true'", 'Orient chosen, at #loop/orient');
    // the tab is drawn at the press, before its hashchange comes (pageTabGo, as index.html): wait for that, then for any later one
    await soon('__heads.length > 0', "the press's hashchange");
    await p.ev('new Promise((r) => setTimeout(r, 300))');
    assert.deepEqual(await p.ev('JSON.stringify(__heads)').then(JSON.parse), ['#loop/orient'], 'the one address the press wrote');
  });

  await sub('E8b #progress?pt=changelog opens the Changelog, rewritten to #progress/changelog', async () => {
    await load('#progress?pt=changelog');
    await soon(`location.hash === '#progress/changelog' && JSON.stringify(${SHOWN}) === '["progress"]' && document.querySelector('#pg-tabs [data-tab="changelog"]')?.getAttribute('aria-selected') === 'true'`, 'the Changelog, at #progress/changelog');
  });

  await sub("E8c Trust's link to the lessons it counted is #loop/orient?kind=lesson", async () => {
    await load('#trust');
    await soon(`JSON.stringify(${SHOWN}) === '["trust"]' && !!document.querySelector('#trust .score-w a')`, "Trust, its score's links");
    assert.equal(await p.ev("[...document.querySelectorAll('#trust .score-w a')].find((a) => a.textContent === 'the lessons it counted')?.getAttribute('href')"), '#loop/orient?kind=lesson', "Trust's link to the lessons");
  });

  await sub('E6 /view/artifact/<slug> opens the viewer on the landed artifact', async (st) => {
    await p.send('Page.navigate', { url: X.url(`view/artifact/${ids.artifact}`) });
    await soon(`location.pathname === ${JSON.stringify(`/view/artifact/${ids.artifact}`)} && document.readyState === 'complete' && ${SEEN('#av-frame')}`, 'the viewer, its frame shown');
    assert.equal(await p.ev("document.getElementById('av-frame').getAttribute('src')"), `/artifact/main/${ids.artifact}/`);
    const art = `/artifact/main/${ids.artifact}/`;
    const end = Date.now() + 15000;
    let text, why = null;
    while ((text = await inFrame((u) => u.includes(art), "document.getElementById('art')?.textContent ?? null").catch((e) => { why = e.message; return undefined; })) !== 'the mock' && Date.now() < end && !st.signal.aborted) await new Promise((r) => setTimeout(r, 200));
    assert.equal(text, 'the mock', `the mock's #art, read in the viewer's frame${why ? ` (${why})` : ''}`);
  });

  // T5's cases, before E7, so E7 covers them too

  await sub("G2b Back onto an entry the page stamped doesn't reload, and a Back across the viewer's document loads it again", async () => {
    await load('#overview');
    await p.ev('window.__mark = 1');
    await p.ev("location.hash = '#board'");
    await soon(`JSON.stringify(${SHOWN}) === '["board"]'`, 'Board');
    await p.ev(`location.hash = ${JSON.stringify(`#ticket/${ids.ticket}`)}`);
    await soon(DRAWER_OPEN('ticket'), 'the ticket peek over Board');
    // the entry the Back starts from is the page's (no __NA): where Next's router would reload (spec-1 F1)
    const on = await p.ev('history.state');
    assert.ok(on && !('__NA' in on), `the peek's entry is the page's, not Next's: ${JSON.stringify(on)}`);
    assert.deepEqual(on, { page: '#board', depth: 1, openedHere: true }, "the peek's entry is stamped over Board");
    await p.ev('history.back()');
    await soon("location.hash === '#board' && document.readyState === 'complete' && document.querySelector('#drawer')?.hidden === true", 'Back at #board, the peek closed').catch(() => {});
    const after = await p.ev("({ hash: location.hash, type: performance.getEntriesByType('navigation')[0]?.type, mark: window.__mark ?? null, state: history.state })");
    assert.equal(after.hash, '#board', `Back lands on #board: ${JSON.stringify(after)}`);
    assert.equal(after.type, 'navigate', `Back reloaded nothing (the document's navigation is still the first one): ${JSON.stringify(after)}`);
    assert.equal(after.mark, 1, `the document's own mark is still there: ${JSON.stringify(after)}`);
    // the whole stamp the page gives Board's entry (shared/shell/shell.ts stampFor: a page head, not the visit's first
    // route), no key left out: no framework-private key (Next's __NA, __PRIVATE_NEXTJS_INTERNALS_TREE) may be there
    assert.deepEqual(after.state, { page: '#board', depth: 0, openedHere: true }, `history.state is Board's stamp, the page's whole: ${JSON.stringify(after)}`);

    // across documents (review focus 4): the viewer is a document of its own, and a Back from the dashboard to it
    // is a traversal the gate must leave alone, so the viewer's document loads again
    const viewer = `/view/artifact/${ids.artifact}`;
    await p.send('Page.navigate', { url: X.url(viewer.slice(1)) });
    await soon(`location.pathname === ${JSON.stringify(viewer)} && document.readyState === 'complete' && ${SEEN('#av-frame')}`, 'the viewer, its frame shown');
    await p.send('Page.navigate', { url: X.url('#board') });
    await X.drawn();
    await soon(`JSON.stringify(${SHOWN}) === '["board"]'`, 'Board, a document of its own');
    await p.ev('history.back()');
    await soon(`location.pathname === ${JSON.stringify(viewer)} && document.readyState === 'complete' && ${SEEN('#av-frame')}`, "Back: the viewer's document again, its frame shown");
    assert.equal(await p.ev("performance.getEntriesByType('navigation')[0]?.type"), 'back_forward', "the viewer's document was loaded by the Back");
  });

  // the image up, opened as an image chip opens it (a button[data-file-open] clicked), and its close's centre
  const IMAGE_UP = `(async () => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.fileOpen = '/api/file?path=dot.png'; b.dataset.fileName = 'dot.png'; document.body.appendChild(b);
    b.click(); b.remove();
    await new Promise((r) => setTimeout(r, 300));
    const c = document.getElementById('av-close'); const r = c && c.getBoundingClientRect();
    return { upload: !!(typeof AV !== 'undefined' && AV && AV.upload), at: r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null };
  })()`;
  const UPLOAD = "!!(typeof AV !== 'undefined' && AV && AV.upload)";
  const APP_UP = "typeof tlClose === 'function' && typeof TL === 'object' && !!TL && typeof DATA === 'object' && !!DATA";
  // the page's reads all landed: render()'s later(tlRefresh) has answered and no read of the threads (TL.seq, begun;
  // TL.have, landed) or of /api/data (loading) is in flight. Each one's tlDraw runs tlCard, which hides a card with no
  // thread or draft behind it (views/thread/thread.ts), as K1's is: APP_UP alone is true while the first read is out
  const READS_IN = "TL.have > 0 && TL.seq === TL.have && !loading";

  await sub('K1 Escape over an image and a floating card closes the image and keeps the card', async () => {
    await load('#overview');
    await soon(APP_UP, 'the threads layer and the data');
    // the card below is shown by hand: a threads read landing in the case's 300 ms would hide it (the flake in 54c3a1d1)
    await soon(READS_IN, "the page's reads landed, none in flight");
    // kit-1004's tp-chrome.mjs ESCAPE, as probe/kit1007-esc.mjs runs it on the app: the card shown with the focus in it,
    // the image opened over it, then a cancelable Escape at the focus
    const r = await p.ev(`(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const card = document.getElementById('tl-card');
      // a read begun since (the failure message's reads.seq past from) would have redrawn the card
      const seq0 = TL.seq;
      card.hidden = false;
      const f = document.createElement('button'); f.type = 'button'; f.textContent = 'in the card'; card.appendChild(f); f.focus();
      const b = document.createElement('button'); b.type = 'button'; b.dataset.fileOpen = '/api/file?path=dot.png'; b.dataset.fileName = 'dot.png'; document.body.appendChild(b);
      b.click(); await wait(300);
      f.focus();
      const before = { upload: ${UPLOAD}, focusInTl: !!document.activeElement.closest('#tl'), cardHidden: card.hidden, reads: { seq: TL.seq, have: TL.have, from: seq0 } };
      const ok = document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await wait(300);
      const after = { defaultPrevented: !ok, upload: ${UPLOAD}, cardHidden: card.hidden };
      b.remove();
      return { before, after };
    })()`);
    assert.ok(r.before.upload, `the image is up before the Escape: ${JSON.stringify(r)}`);
    assert.ok(r.before.focusInTl && !r.before.cardHidden, `the floating card is shown with the focus in it before the Escape: ${JSON.stringify(r)}`);
    assert.deepEqual(r.after, { defaultPrevented: true, upload: false, cardHidden: false }, "attachments' listener took the Escape (defaultPrevented), the image closed (AV.upload unset) and the floating card stayed open");
  });

  await sub("K2 a click with the pin shown over the image's close closes the image and starts no thread", async (st) => {
    await load('#overview');
    await soon(APP_UP, 'the threads layer and the data');
    const threads = await p.ev('TL.threads.length');
    const up = await p.ev(IMAGE_UP);
    assert.ok(up.upload && up.at, `the image is up, its close in a box: ${JSON.stringify(up)}`);
    const { x, y } = up.at;
    // Shift held, then the pointer moved there (views/threads-panel/boot.ts's pointermove). Over the image's close the
    // page names nothing (tlHitAt: the viewer is outside main's sections and has no [data-subject]), so tlShow hides
    // the pin there, as index.html's does (probe/k2-old-page.json: pin hidden, TL.hit null): asserted first, so that
    // showing it by hand cannot hide a difference between the app and the page (ruling m-20261130-190614613); it is
    // then shown as kit-1004's tp-chrome.mjs pin shows it (tlCursor at the point, TL.hit null): the cursor unhidden,
    // with nothing to start a thread on (#tl-cursor is pointer-events: none)
    const mouse = (type, extra = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, modifiers: 8, ...extra });
    await p.hold('Shift', true);
    try {
      await mouse('mouseMoved', { x: x - 3, y: y - 3 });
      await mouse('mouseMoved');
      // a bounded settle: the pointermove's tlShow has run by then
      await new Promise((r) => setTimeout(r, 300));
      const moved = await p.ev(`({ pin: !document.getElementById('tl-cursor').hidden, hit: TL.hit === undefined ? 'undefined' : TL.hit, under: document.elementsFromPoint(${x}, ${y}).slice(0, 3).map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')), hitAt: tlHitAt(${x}, ${y}) ?? null })`);
      st.diagnostic(`after the Shift move: ${JSON.stringify(moved)}`);
      assert.deepEqual({ pin: moved.pin, hit: moved.hit }, { pin: false, hit: null }, `Shift held and the pointer over the image's close, the pointer alone shows no pin (#tl-cursor hidden) and TL.hit is null, the same as index.html: ${JSON.stringify(moved)}`);
      // the pin shown, as tp-chrome.mjs pin shows it: the case's act, not a check (task-5 F2)
      await p.ev("(() => { document.getElementById('tl-cursor').hidden = false; TL.hit = null; })()");
      await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 });
      await soon(`!${UPLOAD}`, 'the image closed by the click', 5000).catch(() => {});
    } finally { await p.hold('Shift', false); }
    const after = await p.ev(`({ upload: ${UPLOAD}, card: !document.getElementById('tl-card').hidden, threads: TL.threads.length })`);
    assert.deepEqual(after, { upload: false, card: false, threads }, "the click on the image's close closed the image, and started no thread (#tl-card hidden, TL.threads unchanged)");
  });

  await sub("M1 the review's markdown is drawn through marked and DOMPurify: a <strong> for **b**", async (st) => {
    await load(`#review/${ids.review}`);
    await soon("!document.querySelector('#review-view').hidden && !!document.querySelector('#rv-frame-wrap iframe')", 'the review, its frame');
    const page = `/review/${encodeURIComponent(ids.review)}/`;
    // the review page's own #md, read in its frame's context (an isolated world on it, or its own target)
    const MD = "(() => { const m = document.getElementById('md'); return m && m.innerHTML ? { strong: m.querySelector('strong')?.textContent ?? null, text: m.textContent } : null; })()";
    const end = Date.now() + 15000;
    let md, why = null;
    while (!(md = await inFrame((u) => u.includes(page), MD).catch((e) => { why = e.message; return undefined; })) && Date.now() < end && !st.signal.aborted) await new Promise((r) => setTimeout(r, 200));
    assert.ok(md, `the review page drew its markdown into #md${why ? ` (${why})` : ''}`);
    assert.notEqual(md.text.trim(), '**b**', `#md is the markdown drawn, not its escaped text: ${JSON.stringify(md)}`);
    assert.equal(md.strong, 'b', `#md strong holds b: ${JSON.stringify(md)}`);
  });

  await sub("P1 presence: the page opens its /presence socket within 5 s of load, and says here with visible:false on it when the tab goes hidden", async () => {
    await load('#overview');
    const want = `ws://127.0.0.1:${X.port}/presence`;
    await soon(`window.__w.sockets.some((s) => s.url === ${JSON.stringify(want)})`, `a WebSocket to ${want}`, 5000).catch(() => {});
    const w = await p.ev('({ sockets: window.__w.sockets })');
    const s = w.sockets.find((x) => x.url === want);
    assert.ok(s, `a WebSocket opened to ${want}: ${JSON.stringify(w.sockets)}`);
    assert.ok(s.at <= 5000, `the presence socket opened within 5 s of load (at ${Math.round(s.at)} ms)`);
    // behavioural (ruling m-20261130-191219126): once a here with visible:true has gone out on the socket, the tab
    // made hidden (document.visibilityState 'hidden', a visibilitychange dispatched on document) sends a here with
    // visible:false. Other views listen for visibilitychange on document too, so only what presence sends tells
    const HERES = "window.__w.presSent.map((d) => { try { return JSON.parse(d); } catch { return null; } }).filter((m) => m && m.t === 'here')";
    await soon(`${HERES}.some((m) => m.visible === true)`, "a here with visible:true on the presence socket (the server's welcome had come)", 10000);
    const from = await p.ev('window.__w.presSent.length');
    let gone;
    try {
      await p.ev("(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); })()");
      await soon(`${HERES.replace('window.__w.presSent', `window.__w.presSent.slice(${from})`)}.some((m) => m.visible === false)`, 'a here with visible:false', 5000).catch(() => {});
      gone = await p.ev(`({ sent: window.__w.presSent.slice(${from}), state: document.visibilityState })`);
    } finally {
      // visible again (the document's own getters back), before the hidden timer parks the socket: later cases and E7 see the tab as it was
      await p.ev("(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return document.visibilityState; })()");
    }
    const heres = gone.sent.map((d) => { try { return JSON.parse(d); } catch { return null; } }).filter((m) => m && m.t === 'here');
    assert.ok(heres.some((m) => m.visible === false), `the tab made hidden, the page said here with visible:false on /presence: ${JSON.stringify(gone)}`);
    assert.equal(await p.ev('document.visibilityState'), 'visible', 'the tab visible again after the case');
  });

  await sub('E7 nothing went wrong: no error, rejection, console.error or CSP violation in any case', async () => {
    const r = await X.errors();
    assert.equal(r.origin, X.origin, `E7 read ${r.href}, not a document of the dashboard's origin ${X.origin}`);
    assert.ok(r.kept && !r.unread, `no watch record (${WATCH_KEY}) in ${r.href}: the watch never ran${r.unread ? ` (${r.unread})` : ''}`);
    const w = { errors: r.kept.errors, rejections: r.kept.rejections, consoleErrors: r.kept.consoleErrors, cspv: r.kept.cspv };
    assert.deepEqual(w, { errors: [], rejections: [], consoleErrors: [], cspv: [] }, `${r.href}: ${JSON.stringify(w, null, 1)}`);
  });
});
