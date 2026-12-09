// kit-1079: the terminal's hub messages are taken before the frame's load, as index.html's listener takes them.
// The hub posts hub-base, then hub-visible, on its frame's load event (hub.html:1051, 1356, 1490). The app's
// terminal boots in an effect, after hydration, which can follow that load; so src/views/terminal/early.ts, a use
// of src/instrumentation-client.ts (APPS.md, apps-src@3), keeps a framed page's hub-base and hub-visible events
// from before hydration, and bootTerminal() runs them through its own listener once it has added it.
//   S1  the source: the Uses line and the import; early.ts imports nothing and starts no request, timer or socket;
//       boot.ts takes the kept events once and runs them through the listener it adds.
//   C1  on a built dashboard in Chrome, framed by a hub of another origin that posts only from the frame's load:
//       the hub's origin taken and hubHidden as posted, every run of EARLY_BOOT_RUNS (default 5), the token asked
//       once; a later hub-visible still taken (the live listener); a bad hub-base posted at load still refused
//       (the guards decide); at most 64 kept, the oldest dropped; framed /#design-system makes no request; a
//       framed /view/ page asks nothing of /api/term/; only hub-base and hub-visible are kept (64 other messages
//       between the hub's two push nothing out).
// The build is the tree's (docs/devteam/apps/dashboard), else apps/dashboard/out/, else EARLY_BOOT_OUT; with none
// C1 skips, saying why, and in a tree with CI set it fails rather than skip when it can't drive Chrome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DASH = path.join(ROOT, 'apps', 'dashboard');
const KIT = path.join(ROOT, 'docs', 'devteam');
const read = (...p) => cliRead(fs.readFileSync, fs, path.join(...p), 'utf8');
// code without its comments, for the source checks (no string in these files holds // or /*)
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('S1 the source: early.ts is a use of instrumentation-client that only keeps hub messages, and bootTerminal takes them once', () => {
  const md = read(DASH, 'APPS.md');
  const at = md.indexOf('\n## `apps-src@3`\n');
  assert.ok(at >= 0, 'APPS.md has its apps-src@3 section');
  const sec = md.slice(at, md.indexOf('\n## ', at + 1));
  assert.match(sec, /^- `\.\/views\/terminal\/early` \(kit-1079-terminal-early-boot\): .+$/m, 'apps-src@3 Uses names ./views/terminal/early, by kit-1079');
  assert.match(read(DASH, 'src', 'instrumentation-client.ts'), /^import '\.\/views\/terminal\/early';$/m, 'instrumentation-client.ts imports it');
  const early = code(read(DASH, 'src', 'views', 'terminal', 'early.ts'));
  assert.doesNotMatch(early, /^\s*import\b|\bimport\s*\(|\brequire\s*\(/m, 'early.ts imports nothing');
  for (const [what, re] of [['fetch', /\bfetch\b/], ['XMLHttpRequest', /XMLHttpRequest/], ['WebSocket', /WebSocket/], ['EventSource', /EventSource/], ['beacon', /sendBeacon/], ['worker', /\bWorker\b/], ['timer', /\bset(?:Timeout|Interval)\b|requestAnimationFrame|queueMicrotask/], ['post', /postMessage/], ['element', /\bdocument\b|\bImage\b/]]) assert.doesNotMatch(early, re, `early.ts starts no ${what}`);
  const adds = [...early.matchAll(/addEventListener\(([^,]*),/g)].map((m) => m[1].trim());
  assert.deepEqual(adds, ["'message'"], 'early.ts adds one listener, for message');
  assert.match(early, /^if \(typeof window !== 'undefined'\) window\.addEventListener\('message', keep\);$/m, 'added at its top level only where a window exists');
  assert.match(early, /^const MAX = 64;/m, 'it keeps at most 64');
  assert.match(early, /^  if \(!kept \|\| window\.parent === window \|\| ev\.source !== window\.parent\) return;$/m, 'it keeps nothing once taken, on a top-level page, or from anyone but the parent');
  assert.match(early, /^  if \(!m \|\| typeof m !== 'object' \|\| \(m\.devteam !== 'hub-base' && m\.devteam !== 'hub-visible'\)\) return;$/m, 'and only a devteam hub-base or hub-visible object');
  // one caller each: bootTerminal() from client.tsx's effect, takeEarly() from bootTerminal()
  const callers = (name) => {
    const out = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.tsx?$/.test(e.name)) { const n = (code(cliRead(fs.readFileSync, fs, f, 'utf8')).match(new RegExp(`(?<!function )\\b${name}\\(`, 'g')) ?? []).length; if (n) out.push(`${path.relative(DASH, f).split(path.sep).join('/')}:${n}`); } } };
    walk(path.join(DASH, 'src'));
    return out;
  };
  assert.deepEqual(callers('bootTerminal'), ['src/views/terminal/client.tsx:1'], 'bootTerminal() is called once, in client.tsx');
  assert.deepEqual(callers('takeEarly'), ['src/views/terminal/boot.ts:1'], 'takeEarly() is called once, in boot.ts');
  const boot = code(read(DASH, 'src', 'views', 'terminal', 'boot.ts'));
  assert.equal(boot.match(/takeEarly\(\)/g)?.length, 1, 'bootTerminal() takes the kept events once');
  assert.match(boot, /window\.addEventListener\('message', onHub\);\n\s*for \(const ev of early\) try \{ onHub\(ev\); \} catch \(e\) \{ reportError\(e\); \}/, 'and runs each through the listener it has just added, its guards and all');
  const client = code(read(DASH, 'src', 'views', 'terminal', 'client.tsx'));
  assert.match(client, /useEffect\(\(\) => \{\s*if \(booted\) return;\s*booted = true;\s*bootTerminal\(\);/, 'bootTerminal() still runs once, from the effect');
});

// kit-1215: what S1 doesn't pin, each harmless to lose today and invisible to C1 (kit-1079's finals: final-1 F1,
// final-2 1 and 2): takeEarly() stops keeping and removes the keeper's listener before it returns, so no dead
// listener stays on every page (the `!kept` guard alone would leave it inert); and bootTerminal() takes the kept
// events before its `if (!viewer())`, so a viewer page stops keeping too.
test('S2 the source: takeEarly() removes the keeper\'s listener, and bootTerminal() takes the kept events before its viewer gate', () => {
  const early = code(read(DASH, 'src', 'views', 'terminal', 'early.ts'));
  const take = early.match(/^export function takeEarly\(\): MessageEvent\[\] \{\n([\s\S]*?)^\}$/m);
  assert.ok(take, 'early.ts has its takeEarly()');
  assert.match(take[1], /^  kept = null;$/m, 'takeEarly() stops keeping');
  assert.match(take[1], /\n  if \(typeof window !== 'undefined'\) window\.removeEventListener\('message', keep\);\n  return k;\n$/, 'takeEarly() removes the keeper\'s message listener, before it returns');
  const boot = code(read(DASH, 'src', 'views', 'terminal', 'boot.ts'));
  assert.match(boot, /^export function bootTerminal\(\) \{\n  const early = takeEarly\(\);\n  if \(!viewer\(\)\) \{$/m, 'bootTerminal() takes the kept events first, outside if (!viewer()), so a viewer page stops keeping too');
});

// ---- on a built dashboard, in Chrome ----

const inTree = fs.existsSync(path.join(KIT, 'scripts', 'cli.mjs')) && fs.existsSync(path.join(KIT, 'apps', 'dashboard', 'csp-hashes.json'));
const OUT = (process.env.EARLY_BOOT_OUT ? [path.resolve(process.env.EARLY_BOOT_OUT)] : [path.join(KIT, 'apps', 'dashboard'), path.join(DASH, 'out')]).find((d) => fs.existsSync(path.join(d, 'index.html')));
const RUNS = Number(process.env.EARLY_BOOT_RUNS) || 5;
const nodeMajor = Number(process.versions.node.split('.')[0]);
const cantDrive = !canDrive ? 'no Chrome here, or a Node without WebSocket' : nodeMajor < 22 ? `Node ${process.versions.node}: the Chrome tests need Node 22 or later` : null;
const SKIP = !OUT ? 'no dashboard build: run npm run build in apps/dashboard, or node test/split/apps-try.mjs test/apps-terminal-early-boot.test.mjs'
  : cantDrive && !(process.env.CI && inTree) ? cantDrive
  : false;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const DATA = () => ({
  project: 'term-proj', kit: '1.2.3', generated_at: new Date().toISOString(), viewer: null,
  ooda: { log: { lines: 5, errors: 0, ignored: 0, unknown: 0 }, goals: [], knowledge: [], answered: [], reasons: [], retro: { all: [] }, roadmap: { goals: [], features: {}, unassigned: [] } },
  progress: { now: new Date().toISOString(), tickets: [], features: [], stories: {} },
  tickets: [], planners: [], critical_path: [], questions: [], library: { artifacts: [] },
});

test('C1 framed by a hub that posts only on the frame\'s load, the built dashboard takes the hub\'s messages as index.html does', { skip: SKIP, timeout: 60000 + RUNS * 20000 }, async (t) => {
  if (cantDrive) assert.fail(`in the tree with CI set, and ${cantDrive}`);
  const later = cleanup(t);
  const log = [];
  let port = 0;
  // the hub's page: a frame of the dashboard (at ?at=, default /), and on its load event alone the posts ?k= names
  const hubPage = (u, hubOrigin) => {
    const to = `http://127.0.0.1:${port}`;
    const base = `${hubOrigin}/#proj/`;
    const k = u.searchParams.get('k') ?? 'hidden';
    const msgs = k === 'hidden' ? [{ devteam: 'hub-base', base }, { devteam: 'hub-visible', visible: false }]
      : k === 'bad' ? [{ devteam: 'hub-base', base: 'javascript:alert(1)' }, { devteam: 'hub-visible', visible: false }]
      : k === 'cap64' ? [{ devteam: 'hub-base', base }, ...Array(63).fill({ devteam: 'hub-visible', visible: false })]
      : k === 'cap65' ? [{ devteam: 'hub-base', base }, ...Array(64).fill({ devteam: 'hub-visible', visible: false })]
      : k === 'filter' ? [{ devteam: 'hub-base', base }, ...Array.from({ length: 64 }, (_, i) => [{ devteam: 'hub-other', visible: false }, 'hub-visible', {}, null][i % 4]), { devteam: 'hub-visible', visible: false }]
      : [];
    return `<!doctype html><iframe id="f" style="width:1200px;height:800px;border:0"></iframe><script>const f = document.getElementById('f'); window.loads = 0; f.addEventListener('load', () => { window.loads++; for (const m of ${JSON.stringify(msgs)}) f.contentWindow.postMessage(m, ${JSON.stringify(to)}); window.postedAt = performance.timeOrigin + performance.now(); }); f.src = ${JSON.stringify(`${to}${u.searchParams.get('at') ?? '/'}`)};</script>`;
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    if (p === '/__hub') { res.writeHead(200, { 'content-type': 'text/html' }); return void res.end(hubPage(u, `http://127.0.0.1:${req.socket.localPort}`)); }
    // each request with the page that asked it: every frame's address carries ?case=<its case>, and Chrome sends a
    // same-origin request's Referer whole (the hash aside), so a tab left from an earlier case is never counted
    if (p.startsWith('/api/')) log.push({ method: req.method, path: p, by: new URL(req.headers.referer ?? 'http://x/').searchParams.get('case') });
    if (p === '/api/data') { res.writeHead(200, { 'content-type': 'application/json', 'x-devteam-page': 'v1' }); return void res.end(JSON.stringify(DATA())); }
    if (p.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); return void res.end('{}'); }
    const rel = p === '/' || /^\/view\/(artifact|preview)\//.test(p) ? 'index.html' : p.endsWith('/') ? `${p.slice(1)}index.html` : p.slice(1);
    const file = path.join(OUT, decodeURIComponent(rel));
    if (!file.startsWith(OUT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return void res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(cliRead(fs.readFileSync, fs, file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => server.close(r)));
  port = server.address().port;
  // the hub's origin: the same server on a second port (another origin, the same site, so evIn reaches the frame)
  const hubServer = http.createServer((req, res) => server.emit('request', req, res));
  await new Promise((r) => hubServer.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => hubServer.close(r)));
  const T = `http://127.0.0.1:${port}`, H = `http://127.0.0.1:${hubServer.address().port}`;
  const chrome = await openChrome();
  later(() => chrome.close());
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (f, what, ms = 20000) => { const end = Date.now() + ms; let last; for (;;) { try { const v = await f(); if (v) return v; } catch (e) { last = e; } if (Date.now() > end) throw new Error(`timed out: ${what}${last ? `; ${last.message}` : ''}`); await sleep(100); } };
  // a hub page with case k, the frame at `at`; resolves once the frame's load has run the hub's posts
  const hub = async (k, at = '/') => {
    const p = await chrome.newPage();
    later(() => p.close());
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    await p.send('Page.navigate', { url: `${H}/__hub?k=${k}&at=${encodeURIComponent(at)}` });
    await until(() => p.ev('window.loads === 1'), `${k}: the frame's load, and the hub's posts`);
    return p;
  };
  const booted = (p, what) => until(() => p.evIn(T, 'typeof TERM === "object" && TERM.asked > 0'), `${what}: TERM in the framed page, booted`);
  const state = async (p) => JSON.parse(await p.evIn(T, 'JSON.stringify({ o: TERM.hubOrigin, h: TERM.hubHidden, asked: TERM.asked })'));
  // whether the frame's boot may have come before the hub's posts were delivered: its token request (the boot's
  // first request, right after it takes the kept events) started, on the shared clock, before the hub finished
  // posting plus a margin for delivery. Then some or all of the posts reached the live listener, not the keeper, so
  // a case about the keeper's bound or filter isn't exercised, and says so.
  const DELIVERY_MS = 200;
  const bootFirst = async (p) => {
    const postedAt = await p.ev('window.postedAt');
    const tokenAt = await p.evIn(T, `(() => { const k = performance.getEntriesByType('resource').find((e) => e.name.includes('/api/term/token')); return k ? performance.timeOrigin + k.startTime : null; })()`);
    assert.ok(typeof postedAt === 'number' && typeof tokenAt === 'number', `the hub's post time and the frame's token time are read (${postedAt}, ${tokenAt})`);
    return tokenAt < postedAt + DELIVERY_MS;
  };
  const asked = (c) => log.filter((e) => e.by === c).map((e) => `${e.method} ${e.path}`);

  await t.test(`(1) the hub's hub-base and hub-visible false, posted on the frame's load alone, are taken: ${RUNS} of ${RUNS} runs, the token asked once each`, async () => {
    const red = [];
    for (let i = 1; i <= RUNS; i++) {
      const p = await hub('hidden', `/?case=r${i}`);
      await booted(p, `run ${i}`);
      await sleep(1500);
      const s = await state(p);
      if (s.o !== H || s.h !== true) red.push(`run ${i}: hubOrigin ${JSON.stringify(s.o)}, hubHidden ${s.h}`);
      assert.equal(asked(`r${i}`).filter((x) => x === 'GET /api/term/token').length, 1, `run ${i}: GET /api/term/token once on load`);
    }
    assert.deepEqual(red, [], `want hubOrigin ${JSON.stringify(H)}, hubHidden true on every run`);
  });

  await t.test('(2) after the kept ones, a later hub-visible true from the hub is taken by the live listener', async () => {
    const p = await hub('hidden');
    await booted(p, 'later');
    await sleep(1500);
    await p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-visible', visible: true }, ${JSON.stringify(T)}); true`);
    await sleep(500);
    const s = await state(p);
    assert.deepEqual([s.o, s.h], [H, false], 'the hub origin kept, hubHidden false after hub-visible true');
  });

  await t.test('(3) a javascript: hub-base posted at load is refused, and the hub-visible after it ignored: the guards decide', async () => {
    const p = await hub('bad');
    await booted(p, 'bad');
    await sleep(1500);
    const s = await state(p);
    assert.deepEqual([s.o, s.h], [null, false], 'no origin taken, hubHidden false');
  });

  await t.test('(4) at most 64 kept, the oldest dropped: hub-base and 63 hub-visible taken; hub-base and 64, the hub-base gone', async () => {
    const a = await hub('cap64');
    await booted(a, 'cap64');
    await sleep(1500);
    const s = await state(a);
    assert.deepEqual([s.o, s.h], [H, true], '64 kept: the hub origin and hubHidden true');
    const b = await hub('cap65');
    await booted(b, 'cap65');
    await sleep(1500);
    const s2 = await state(b);
    if (await bootFirst(b)) {
      t.diagnostic('(4) 65 posted: the boot may have come before they were delivered, so the bound was not exercised');
      assert.ok([`${H},true`, 'null,false'].includes(`${s2.o},${s2.h}`), `65 posted around the boot: hubOrigin ${s2.o}, hubHidden ${s2.h}`);
    } else assert.deepEqual([s2.o, s2.h], [null, false], '65 posted: the hub-base dropped, so no hub-visible taken');
  });

  await t.test('(5) framed /#design-system, with the hub\'s posts at load, makes no request of /api/', async () => {
    const p = await hub('hidden', '/?case=ds#design-system');
    await until(() => p.evIn(T, 'document.readyState === "complete" && !!document.querySelector(\'[data-view="design-system"]\')'), 'the framed page loaded, the design-system view drawn');
    await sleep(3000);
    assert.deepEqual(asked('ds'), [], 'no /api/ request');
  });

  await t.test('(6) a framed /view/ page asks nothing of /api/term/', async () => {
    const p = await hub('hidden', '/view/artifact/x?case=view');
    await until(() => p.evIn(T, 'document.readyState === "complete"'), 'the framed /view/ page loaded');
    await sleep(3000);
    assert.deepEqual(asked('view').filter((x) => x.includes(' /api/term/')), [], 'no /api/term/ request');
  });

  await t.test('(7) only hub-base and hub-visible are kept: 64 other messages between the hub\'s two push neither out', async () => {
    const p = await hub('filter');
    await booted(p, 'filter');
    await sleep(1500);
    const s = await state(p);
    if (await bootFirst(p)) t.diagnostic('(7) the boot may have come before the posts were delivered: the keeper\'s filter was not exercised');
    assert.deepEqual([s.o, s.h], [H, true], 'the hub origin taken and hubHidden true');
  });
});
