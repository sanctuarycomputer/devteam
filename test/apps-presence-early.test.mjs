// kit-1764 (final-1 F1): who else is here, in a dashboard the hub frames. The hub posts hub-base and hub-visible on
// its frame's load event (apps/hub/src/views/hub-shell/panes.ts), which can come before the app's chunks run, so before the presence client
// listens. src/views/terminal/early.ts keeps those messages (kit-1079), and bootTerminal() runs each through the
// presence client's own listener too, as index.html's client hears them: its guards decide. Without it the page says
// `visible: false` to everyone until the hub's tab is chosen again, and its socket is parked after 60 s.
//   S1  the source: bootTerminal() gives every kept message, in order, to presence.hubWord, and that is the
//       listener the client adds, not a second one.
//   C1  on a built dashboard in Chrome, framed by a hub of another origin that posts only from the frame's load, on
//       the contract's fake relay: (1) the last `here` says visible true, every run of PRESENCE_EARLY_RUNS (default
//       5), over one socket; (2) true then false posted at load: false, and a later hub-visible true is still heard;
//       (3) a javascript: hub-base at load is refused, so the hub-visible true after it changes nothing.
// The frame's setup is test/apps-terminal-early-boot.test.mjs's C1 (kit-1079, kit-1806). The build is the tree's
// (docs/devteam/apps/dashboard), else apps/dashboard/out/; with neither, C1 skips, saying why, and in a tree with CI
// set it fails rather than skip when there is no Chrome (before Node 22, no WebSocket: it skips).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { startPresenceFake } from './lib/presence-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const KIT = path.join(ROOT, 'docs', 'devteam');
// code without its comments, for the source checks (no string in these lines holds // or /*)
const code = (...p) => cliRead(fs.readFileSync, fs, path.join(DASH, 'src', ...p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test("S1 the source: bootTerminal() runs each kept message through the presence client's own listener, in order", () => {
  const boot = code('views', 'terminal', 'boot.ts');
  assert.match(boot, /^\s*for \(const ev of early\) try \{ presence\.hubWord\(ev\); \} catch \(e\) \{ reportError\(e\); \}$/m, 'each kept message, oldest first');
  assert.equal(boot.match(/presence\.hubWord/g)?.length, 1, 'once');
  const client = code('shared', 'presence', 'index.ts');
  assert.match(client, /^    window\.addEventListener\('message', S\.hubWord = \(ev\) => \{$/m, 'the listener the client adds is the one it keeps');
  assert.match(client, /^    hubWord: \(ev\) => S\.hubWord\?\.\(ev\),$/m, 'and the one it gives');
  assert.equal(client.match(/window\.addEventListener\('message'/g)?.length, 1, 'one window message listener, no second set of guards');
});

// ---- on a built dashboard, in Chrome ----

const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const OUT = [path.join(KIT, 'apps', 'dashboard'), path.join(DASH, 'out')].find((d) => fs.existsSync(path.join(d, 'index.html')));
const RUNS = Number(process.env.PRESENCE_EARLY_RUNS) || 5;
const nodeMajor = Number(process.versions.node.split('.')[0]);
// The Chrome driver (test/lib/chrome.mjs) talks to Chrome over Node's global WebSocket, which came in Node 22: before
// it the browser cases skip, saying so, even in the tree with CI set (the release check runs Node 18 and 20 there).
const noSocket = typeof WebSocket !== 'function' || nodeMajor < 22 ? `Node ${process.versions.node} has no global WebSocket, which the Chrome driver needs (Node 22 or later)` : null;
const cantDrive = !noSocket && !canDrive ? 'no Chrome here' : null;
const SKIP = !OUT ? 'no dashboard build: run npm run build in apps/dashboard, or node test/split/apps-try.mjs test/apps-presence-early.test.mjs'
  : noSocket ? noSocket
  : cantDrive && !(process.env.CI && inTree) ? cantDrive
  : false;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const DATA = () => ({
  project: 'term-proj', kit: '1.2.3', generated_at: new Date().toISOString(), viewer: null,
  ooda: { log: { lines: 5, errors: 0, ignored: 0, unknown: 0 }, goals: [], knowledge: [], answered: [], reasons: [], retro: { all: [] }, roadmap: { goals: [], features: {}, unassigned: [] } },
  progress: { now: new Date().toISOString(), tickets: [], features: [], stories: {} },
  tickets: [], planners: [], critical_path: [], questions: [], library: { artifacts: [] },
});

test('C1 framed by a hub that posts only on the frame\'s load, the built dashboard tells the others it is shown, as index.html does', { skip: SKIP, timeout: 60000 + RUNS * 20000 }, async (t) => {
  if (cantDrive) assert.fail(`in the tree with CI set, and ${cantDrive}`);
  const later = cleanup(t);
  // the dashboard: the built files, its data, and the /presence socket on the contract's fake relay
  const relay = await startPresenceFake({ serve: (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/api/data') { res.writeHead(200, { 'content-type': 'application/json', 'x-devteam-page': 'v1' }); return void res.end(JSON.stringify(DATA())); }
    if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); return void res.end('{}'); }
    const file = path.join(OUT, decodeURIComponent(p === '/' ? 'index.html' : p.endsWith('/') ? `${p.slice(1)}index.html` : p.slice(1)));
    if (!file.startsWith(OUT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return void res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(cliRead(fs.readFileSync, fs, file));
  } });
  later(() => relay.close());
  const T = relay.url;
  // the hub's page, on another origin: a frame of the dashboard, and on its load event alone the posts ?k= names
  const CASES = {
    shown: (base) => [{ devteam: 'hub-base', base }, { devteam: 'hub-visible', visible: true }],
    hidden: (base) => [{ devteam: 'hub-base', base }, { devteam: 'hub-visible', visible: true }, { devteam: 'hub-visible', visible: false }],
    bad: () => [{ devteam: 'hub-base', base: 'javascript:alert(1)' }, { devteam: 'hub-visible', visible: true }],
  };
  const hubServer = http.createServer((req, res) => {
    const msgs = CASES[new URL(req.url, 'http://x').searchParams.get('k')]?.(`http://127.0.0.1:${req.socket.localPort}/#proj/`) ?? [];
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!doctype html><iframe id="f" style="width:1200px;height:800px;border:0"></iframe><script>const f = document.getElementById('f'); window.loads = 0; f.addEventListener('load', () => { window.loads++; for (const m of ${JSON.stringify(msgs)}) f.contentWindow.postMessage(m, ${JSON.stringify(T)}); }); f.src = ${JSON.stringify(`${T}/`)};</script>`);
  });
  await new Promise((r) => hubServer.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => hubServer.close(r)));
  const H = `http://127.0.0.1:${hubServer.address().port}`;
  const chrome = await openChrome();
  later(() => chrome.close());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, what, ms = 20000) => { const end = Date.now() + ms; let last; for (;;) { try { const v = await f(); if (v) return v; } catch (e) { last = e; } if (Date.now() > end) throw new Error(`timed out: ${what}${last ? `; ${last.message}` : ''}`); await sleep(100); } };
  // what the framed page says on /presence: each socket it opens, and each `here` it sends
  const SPY = `(() => { const W = window.WebSocket; window.__opened = 0; window.__heres = [];
    window.WebSocket = class extends W { constructor(u, ...a) { super(u, ...a); if (new URL(u, location.href).pathname === '/presence') window.__opened++; }
      send(d) { try { const m = JSON.parse(d); if (m.t === 'here') window.__heres.push(m.visible); } catch {} super.send(d); } }; })()`;
  // a hub page with case k; resolves 1.5 s after the frame's load, the hub's posts and the page's first here
  const hub = async (k) => {
    const p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY });
    await p.send('Page.navigate', { url: `${H}/?k=${k}` });
    await until(() => p.ev('window.loads === 1'), `${k}: the frame's load, and the hub's posts`);
    await until(() => p.evIn(T, 'window.__heres.length > 0'), `${k}: a here from the framed page`);
    await sleep(1500);
    return p;
  };
  const said = async (p) => JSON.parse(await p.evIn(T, 'JSON.stringify({ heres: window.__heres, opened: window.__opened })'));

  await t.test(`(1) the hub's word that the frame is shown, posted on its load alone, reaches presence: ${RUNS} of ${RUNS} runs say visible true, over one socket`, async () => {
    const red = [];
    for (let i = 1; i <= RUNS; i++) {
      const p = await hub('shown');
      const s = await said(p);
      if (s.heres.at(-1) !== true || s.opened !== 1) red.push(`run ${i}: here visible ${JSON.stringify(s.heres)}, ${s.opened} socket(s)`);
      await p.close();
    }
    assert.deepEqual(red, [], 'want the last here to say visible true, and one socket, on every run');
  });

  await t.test('(2) shown then hidden, posted at load, are heard in that order; a later hub-visible true is heard too', async () => {
    const p = await hub('hidden');
    assert.equal((await said(p)).heres.at(-1), false, 'the last word at load was hidden');
    await p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-visible', visible: true }, ${JSON.stringify(T)}); true`);
    await until(async () => (await said(p)).heres.at(-1) === true, 'a here that says visible true after the later word');
  });

  await t.test('(3) a javascript: hub-base posted at load is refused, and the hub-visible true after it ignored: the guards decide', async () => {
    const p = await hub('bad');
    assert.deepEqual((await said(p)).heres.filter((v) => v), [], 'no here says visible true');
  });
});
