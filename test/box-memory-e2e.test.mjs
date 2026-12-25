// The box's memory end to end on a fixture box (kit-598, box-memory BOXMEM-S1 and S3): a standalone
// hub, run from a copy of the kit in no repo as the box image's, over a fake /proc with four agent
// sessions in two projects (test/fixtures/box-memory-e2e/box.mjs), records a reading on its first
// tick and serves it at /memory.json; the hub's own Overview, in headless Chrome, shows that reading's
// memory line and opens and closes "What holds it"; and the quiet helpers start only their named
// children: a wait cycle on an unchanged log key starts only metrics (its trace,
// DEVTEAM_TEST_WAIT_TRACE), and a dashboard with no page open starts, in a minute, no node child but
// hello and accounts-tick (the spawn-counting seam, test/fixtures/box-memory-e2e/spawn-probe.mjs).
// And machine memory --per-ticket over readings a second hub's recorder wrote on a busier box gives
// the working set per session (E2, kit-592).
// Ports: the hub +2 and its scan +50..+74; the busy box's hub +3 (its base +50 too); the many-projects
// hub +4 (kit-756; its base +50 too, and its gateway on a free port); the dashboard's image hub +80
// (nothing listens there) and base +81 (it runs pinned to a free port, so it scans none).
//
// Ported to the apps (kit-1009): "the page" is now apps/hub. E3's table rows come from the
// apps/hub/lib-dist/lib/hub-overview-memory.js module (src/lib/hub-overview-memory.ts) in place of slicing
// hub.html's box-memory block; the hub E3 opens serves the built hub in the tree. Every case is as before.
import { test as nodeTest, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ecKeys } from './lib/jwk.mjs';
import { PORTS, kit, testDir, until, line, threadsFixture, fleetFixture, dashboardOnFreePort, freePort } from './lib/kit.mjs';
import { canDrive, openChrome, cleanup } from './lib/chrome.mjs';
import { ROOTS, MAX, WORKING_SET, SESSIONS, PROJECT_SESSIONS, BUSY_SESSIONS, writeBox } from './fixtures/box-memory-e2e/box.mjs';

// with no hub build at all (no lib-dist/ marker), every case skips locally; under CI the file fails
const UNBUILT = fs.existsSync(path.join(testDir, '..', 'apps', 'hub', 'lib-dist', 'package.json')) ? false : 'build apps/hub first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };

const GB = 2 ** 30;
// The file's own after hooks, registered here at the top (one registered inside a test would be that
// test's, and stop the hub when it ends), run in the order registered: the hub stops, then its
// scratch folder goes.
let stopHub = () => {};
after(() => stopHub());
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-box-e2e-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const BOX = writeBox(path.join(scratch, 'proc'));
const NOWHERE = path.join(scratch, 'no-such-file');
// The kit as the box image has it: a copy in no repo.
const imageKit = path.join(scratch, 'kit');
fs.cpSync(kit, imageKit, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });

function get(port, route) {
  return new Promise((resolve, reject) => {
    const r = http.get({ host: '127.0.0.1', port, path: route, headers: { host: `127.0.0.1:${port}` }, timeout: 20000 }, (res) => {
      let b = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, body: b, json: j }); });
    });
    r.on('timeout', () => r.destroy(new Error(`${route} timed out`)));
    r.on('error', reject);
  });
}

// The fixture box's hub, started once for the file: { home, port, file, out }. Its registry names
// the two fixture roots; a watcher holding a pipe from this process ends the hub's group if this
// process dies first (as test/box-memory-recorder.test.mjs's startHub).
const HUB_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
let hub = null;
async function boxHub() {
  if (hub) return hub;
  const home = path.join(scratch, 'home');
  const port = PORTS + 2;
  const reg = path.join(home, '.devteam', `repos-${port}`);
  fs.mkdirSync(reg, { recursive: true });
  Object.values(ROOTS).forEach((root, i) => fs.writeFileSync(path.join(reg, `r${i}.json`), JSON.stringify({ root, at: new Date().toISOString() })));
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(PORTS + 50), DEVTEAM_PROC: BOX.proc, DEVTEAM_CGROUP: BOX.cgroup, DEVTEAM_MEMINFO: NOWHERE, DEVTEAM_MEMORY_COUNTS_CACHE: '1', DEVTEAM_MEMORY_EVERY_MS: '3600000' };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_HOME', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) delete env[k]; env.DEVTEAM_MEMORY_RECORD = 'on';
  const startedAt = Date.now();
  const p = spawn(process.execPath, [path.join(imageKit, 'scripts', 'devteam.mjs'), 'hub'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  stopHub = () => { try { w.kill('SIGKILL'); } catch {} if (p.exitCode === null && p.signalCode === null) return new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }); };
  await until(async () => { try { return (await get(port, '/instances.json')).status === 200; } catch { return p.exitCode !== null; } }, `the hub on ${port}`);
  assert.equal(p.exitCode, null, `the hub runs (${out})`);
  hub = { startedAt, home, port, file: path.join(home, '.devteam', `machine-${port}`, 'memory.jsonl'), out: () => out };
  return hub;
}
const linesOf = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
// the reading the hub's first tick wrote (the tick a hub forces at its start)
async function firstReading() {
  const h = await boxHub();
  await until(() => linesOf(h.file).length >= 1, `a reading in ${h.file}`);
  return { h, text: linesOf(h.file)[0], r: JSON.parse(linesOf(h.file)[0]) };
}

test('E1: the fixture box\'s hub records a reading on its first tick, and GET /memory.json returns it', async () => {
  const { h, text, r } = await firstReading();
  // the tick the hub forces at its start: its timer's first is an hour away (DEVTEAM_MEMORY_EVERY_MS)
  assert.ok(Date.parse(r.at) - h.startedAt < 60000, `the reading at ${r.at}, within a minute of the hub's start (${new Date(h.startedAt).toISOString()})`);
  assert.equal(r.working_set, WORKING_SET, 'memory.current less inactive_file');
  assert.equal(r.max, MAX);
  assert.equal(r.source, 'cgroup');
  assert.equal(r.sessions, SESSIONS, 'four sessions');
  assert.deepEqual(Object.keys(r.projects).sort(), ['alpha', 'beta'], 'two projects, named by their folders');
  for (const [name, n] of Object.entries(PROJECT_SESSIONS)) assert.equal(r.projects[name].sessions, n, `${name}'s sessions`);
  assert.deepEqual(Object.keys(r.kinds), ['agent', 'browser', 'devteam', 'other']);
  assert.equal(r.kinds.agent.n, 5, 'five agents, one of them no session (in alpha\'s root)');
  for (const route of ['/memory.json', '/memory.json?since=24h']) {
    const got = await get(h.port, route);
    assert.equal(got.status, 200, `${route}: ${got.body}`);
    assert.equal(got.json.v, 1);
    assert.deepEqual(got.json.readings.slice(0, 1), [JSON.parse(text)], `${route} returns the reading`);
  }
});

// E2 (kit-592, moved from kit-598): a second hub, on +3, over the busy box (six sessions, the same
// working set), its recorder ticking every 100 ms, writes readings until 60 of them have six sessions;
// then machine memory --per-ticket over the file it wrote prints the working set per session.
test('E2: machine memory --per-ticket over readings the recorder wrote prints the working set per session', async () => {
  const dir = path.join(scratch, 'busy');
  const box = writeBox(path.join(dir, 'proc'), { busy: true });
  const home = path.join(dir, 'home');
  const port = PORTS + 3;
  const reg = path.join(home, '.devteam', `repos-${port}`);
  fs.mkdirSync(reg, { recursive: true });
  Object.values(ROOTS).forEach((root, i) => fs.writeFileSync(path.join(reg, `r${i}.json`), JSON.stringify({ root, at: new Date().toISOString() })));
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(PORTS + 50), DEVTEAM_PROC: box.proc, DEVTEAM_CGROUP: box.cgroup, DEVTEAM_MEMINFO: NOWHERE, DEVTEAM_MEMORY_COUNTS_CACHE: '1', DEVTEAM_MEMORY_EVERY_MS: '100' };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_HOME', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) delete env[k]; env.DEVTEAM_MEMORY_RECORD = 'on';
  const p = spawn(process.execPath, [path.join(imageKit, 'scripts', 'devteam.mjs'), 'hub'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  const stop = () => { try { w.kill('SIGKILL'); } catch {} if (p.exitCode === null && p.signalCode === null) return new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }); };
  const file = path.join(home, '.devteam', `machine-${port}`, 'memory.jsonl');
  const busy = () => linesOf(file).filter((l) => { try { return JSON.parse(l).sessions === BUSY_SESSIONS; } catch { return false; } }).length;
  try {
    // at most 60 s: 60 readings at 100 ms take a few seconds
    const deadline = Date.now() + 60000;
    while (busy() < 60 && p.exitCode === null && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    assert.ok(busy() >= 60, `60 readings with ${BUSY_SESSIONS} sessions in ${file} (${busy()}; the hub: ${out})`);
  } finally { await stop(); }
  const cli = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port) };
  for (const k of Object.keys(cli)) if (k.startsWith('DEVTEAM_') && k !== 'DEVTEAM_HUB_PORT') delete cli[k];
  delete cli.TMUX;
  delete cli.TMUX_PANE;
  const r = spawnSync(process.execPath, [path.join(imageKit, 'scripts', 'devteam.mjs'), 'machine', 'memory', '--per-ticket'], { cwd: home, env: cli, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const last = r.stdout.trim().split('\n').at(-1);
  assert.equal(last, (WORKING_SET / BUSY_SESSIONS / 2 ** 30).toFixed(2));
  assert.equal(last, '1.67');
});

// The page's own rules (the hub's box-memory module, apps/hub/lib-dist/lib/hub-overview-memory.js; kit-1009's
// port of hub.html's box-memory block), for the tables' rows
async function memoryView(readings, now) {
  const m = await import(pathToFileURL(path.join(testDir, '..', 'apps', 'hub', 'lib-dist', 'lib', 'hub-overview-memory.js')).href);
  return JSON.parse(JSON.stringify(m.memoryView(readings, now)));
}
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };

test('E3: the hub\'s Overview in headless Chrome shows the reading\'s memory line, and What holds it opens the two tables and closes again', CHROME, async (t) => {
  const { h, r } = await firstReading();
  // cleanup's steps run last added first: the page closes, then Chrome
  const defer = cleanup(t);
  const chrome = await openChrome();
  defer(() => chrome.close());
  const p = await chrome.newPage();
  defer(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errs = []; addEventListener("error", (e) => __errs.push(String(e.message))); addEventListener("unhandledrejection", (e) => __errs.push(String(e.reason)));' });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${h.port}/#overview` });
  const wait = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  await wait('the memory line', `!!document.querySelector('#ov-body > .mem .mem-words')`);
  // the words, from the reading's numbers: 10.0 of 32 GB, 10 GB over 4 sessions
  const words = `Memory ${(r.working_set / GB).toFixed(1)} of ${r.max / GB} GB · ${(r.working_set / GB / r.sessions).toFixed(2)} GB a session · ${r.sessions} sessions`;
  assert.equal(words, 'Memory 10.0 of 32 GB · 2.50 GB a session · 4 sessions');
  assert.ok((await p.ev(`document.querySelector('.mem-words').textContent`)).startsWith(words), await p.ev(`document.querySelector('.mem-words').textContent`));
  // What holds it: closed, then open with its two tables, then closed by its button
  assert.equal(await p.ev(`document.querySelector('.mem-open').textContent`), 'What holds it');
  assert.equal(await p.ev(`document.getElementById('mem-holds').hidden`), true);
  await p.click('.mem-open');
  await wait('open', `document.getElementById('mem-holds')?.hidden === false`);
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#mem-holds caption')].map((c) => c.textContent)`), ['By kind', 'By project']);
  const served = (await get(h.port, '/memory.json?since=24h')).json.readings;
  const v = await memoryView(served, Date.now());
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#mem-holds table')[0].querySelectorAll('tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])`), v.kinds.map((k) => [k.name, `${k.gb} GB`]));
  const projects = await p.ev(`[...document.querySelectorAll('#mem-holds table')[1].querySelectorAll('tr')].map((r) => [r.cells[0].textContent, r.cells[1].textContent])`);
  assert.deepEqual(projects.map(([n]) => n), ['alpha · 2 sessions', 'beta · 2 sessions'], 'both projects with their sessions, largest first');
  assert.deepEqual(projects, v.projects.map((k) => [k.name, `${k.gb} GB`]));
  assert.equal(projects[0][1], `${(r.projects.alpha.rss / GB).toFixed(1)} GB`, "alpha's row is the reading's rss");
  await p.click('.mem-open');
  await wait('closed', `document.getElementById('mem-holds').hidden === true`);
  assert.equal(await p.ev(`document.querySelector('.mem-open').textContent`), 'What holds it');
  assert.deepEqual(await p.ev('window.__errs'), [], 'no page error');
});

// ===== a box with many projects (kit-756) =====

// The Overview's day through the box's gateway on a box with 60 projects: the real standalone hub
// over a fixture memory.jsonl, one whole reading a minute for 24 hours and 30 minutes (each about
// 7.5 KB, so the last 6 hours alone are over 2 MB), behind a real createGateway signed in with a
// software passkey (test/gateway-memory-route.test.mjs's, the parts used here). The gateway reads the
// hub's port once, as it loads: it is imported here with the many-projects hub's port, +4.
const MANY = 60;
const MIN = 60000, HOUR = 3600000;
const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const kindsOf = (n, rss) => ({ n, rss });
const MANY_KINDS = { agent: kindsOf(35, 13997387776), browser: kindsOf(8, 1031442432), devteam: kindsOf(18, 2801037312), node: kindsOf(26, 2129453056), other: kindsOf(156, 1877200896) };
const MANY_DEVTEAM = { wait: kindsOf(5, 1113833472), sensor: kindsOf(1, 85176320), hub: kindsOf(1, 116973568), dashboard: kindsOf(6, 537415680), merge: kindsOf(1, 147361792), metrics: kindsOf(1, 230944768), fleet: kindsOf(1, 247758848), hello: kindsOf(2, 321572864) };
// each project its own rss (project-00 the smallest), so the By project table has one order
const MANY_PROJECTS = Object.fromEntries(Array.from({ length: MANY }, (_, i) => [`project-${String(i).padStart(2, '0')}`, { rss: 200e6 + i * 10e6, sessions: 1 + (i % 4), devteam: { dashboard: 110850048, wait: 336891904, fleet: 247758848 } }]));
function manyDay(now) {
  const out = [];
  let i = 0;
  for (let at = Math.ceil((now - 24 * HOUR - 30 * MIN) / MIN) * MIN; at <= now - MIN; at += MIN, i++) {
    out.push({ v: 1, at: iso(at), working_set: 20e9 + ((i * 7919) % 1000) * 1e6, max: 51539607552, ceiling: 0.8, source: 'cgroup', sessions: 29, kinds: MANY_KINDS, devteam: MANY_DEVTEAM, projects: MANY_PROJECTS });
  }
  return out;
}
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : n < 65536 ? Buffer.from([(mt << 5) | 25, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b; })());
  if (v === false || v === true || v === null) return Buffer.from([v === false ? 0xf4 : v === true ? 0xf5 : 0xf6]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
const b64u = (b) => Buffer.from(b).toString('base64url');
// a passkey for the claim: { create(options, origin) } as a browser's navigator.credentials.create
function passkey() {
  const { jwk } = ecKeys();
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  return {
    create(o, origin) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: o.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([crypto.createHash('sha256').update(o.rp.id).digest(), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: b64u(id), clientDataJSON: b64u(cd), attestationObject: b64u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
  };
}
// a gateway on a localhost URL, claimed by a passkey: { req(route) } a signed-in GET
async function claimedGateway(t, G) {
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const dir = fs.mkdtempSync(path.join(scratch, 'gw-'));
  const ttydPage = path.join(dir, 'ttyd.html');
  fs.writeFileSync(ttydPage, 'the gateway\'s copy of ttyd');
  const uploadsDir = path.join(dir, 'uploads');
  fs.mkdirSync(uploadsDir, { mode: 0o750 });
  const logs = [];
  const g = G.createGateway({ publicUrl, dir: path.join(dir, 'state'), ttydPort: await freePort(), ttydPage, uploadsDir, env: {}, log: (m) => logs.push(m) });
  await new Promise((r) => g.server.listen(port, '127.0.0.1', r));
  t.after(() => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); }));
  let jar = '', flow = '';
  const req = (method, route, body) => new Promise((resolve, reject) => {
    const cookie = [jar, route.startsWith('/auth/') ? flow : ''].filter(Boolean).join('; ');
    const h = { host: new URL(publicUrl).host, ...(method !== 'GET' ? { origin: publicUrl, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) };
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h, timeout: 60000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const b = Buffer.concat(chunks);
        for (const c of res.headers['set-cookie'] ?? []) {
          if (c.startsWith('devteam_session=')) jar = c.split(';')[0];
          const m = /^(?:__Host-)?devteam_flow=([^;]*)/.exec(c);
          if (m) flow = /;\s*Max-Age=0\b/i.test(c) ? '' : c.split(';')[0];
        }
        let j = null;
        try { j = JSON.parse(b.toString('utf8')); } catch {}
        resolve({ status: res.statusCode, bytes: b.length, body: b.toString('utf8'), json: j });
      });
    });
    r.on('timeout', () => r.destroy(new Error(`${route} timed out`)));
    r.on('error', reject);
    r.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  assert.ok(token, `a claim link in the gateway's log (${logs.join(' | ')})`);
  const key = passkey();
  const o = await req('POST', '/auth/claim/options', { token });
  assert.equal(o.status, 200, o.body);
  const v = await req('POST', '/auth/claim/verify', { token, ...key.create(o.json, publicUrl) });
  assert.equal(v.status, 200, v.body);
  assert.ok(jar, 'a session cookie');
  return { req: (route) => req('GET', route), logs };
}
// The many-projects hub, on +4 (its scan +50..+74, nothing there), its recorder off: it serves the file.
async function manyHub(t, text) {
  const home = fs.mkdtempSync(path.join(scratch, 'many-'));
  const port = PORTS + 4;
  const f = path.join(home, '.devteam', `machine-${port}`, 'memory.jsonl');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(PORTS + 50), DEVTEAM_PROC: NOWHERE, DEVTEAM_CGROUP: NOWHERE, DEVTEAM_MEMINFO: NOWHERE, DEVTEAM_MEMORY_RECORD: 'off' };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_HOME', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) delete env[k];
  const p = spawn(process.execPath, [path.join(imageKit, 'scripts', 'devteam.mjs'), 'hub'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  t.after(() => { try { w.kill('SIGKILL'); } catch {} if (p.exitCode === null && p.signalCode === null) return new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }); });
  await until(async () => { try { return (await get(port, '/instances.json')).status === 200; } catch { return p.exitCode !== null; } }, `the many-projects hub on ${port}`);
  assert.equal(p.exitCode, null, `the hub runs (${out})`);
  return { port };
}
// The answer's readings against the fixture's, asked between from and to (ms): every reading 6 hours
// old or less at the hub's now is there; each older one is the largest working set of its 5-minute
// bucket, one a bucket and every bucket there, so the line has no gap.
function sixHoursWhole(readings, day, to) {
  const got = new Set(readings.map((r) => r.at));
  const recent = day.filter((r) => Date.parse(r.at) > to - 6 * HOUR + MIN);
  const missing = recent.filter((r) => !got.has(r.at)).map((r) => r.at);
  assert.deepEqual(missing, [], `every reading of the last 6 hours is kept (${recent.length} of them)`);
  return recent.length;
}
function olderThinned(readings, day, from) {
  const older = readings.filter((r) => Date.parse(r.at) < from - 6 * HOUR - MIN);
  const buckets = new Map();
  for (const r of older) { const b = Math.floor(Date.parse(r.at) / (5 * MIN)); buckets.set(b, (buckets.get(b) ?? 0) + 1); }
  assert.deepEqual([...buckets].filter(([, n]) => n > 1), [], 'older than 6 hours, one reading a 5-minute bucket');
  const want = new Set(day.filter((r) => Date.parse(r.at) >= from - 24 * HOUR + 5 * MIN && Date.parse(r.at) < from - 6 * HOUR - 10 * MIN).map((r) => Math.floor(Date.parse(r.at) / (5 * MIN))));
  assert.deepEqual([...want].filter((b) => !buckets.has(b)), [], 'and every 5-minute bucket of the day has its reading');
  return older.length;
}

test('memory day many projects: a box with 60 projects answers /memory.json?since=24h through the gateway under its cap, 6 hours whole and older readings thinned, and the Overview\'s numbers hold', { timeout: 180000 }, async (t) => {
  const now = Date.now();
  const day = manyDay(now);
  const text = day.map((r) => `${JSON.stringify(r)}\n`).join('');
  assert.ok(Buffer.byteLength(text) / day.length > 7000, `a reading is over 7 KB (${Math.round(Buffer.byteLength(text) / day.length)} B)`);
  const h = await manyHub(t, text);
  const was = process.env.DEVTEAM_HUB_PORT;
  process.env.DEVTEAM_HUB_PORT = String(h.port);
  let G;
  try { G = await import('../cloud/gateway.mjs'); } finally { process.env.DEVTEAM_HUB_PORT = was; }
  const gw = await claimedGateway(t, G);
  // the hub's own answer: the last 6 hours whole, older readings thinned
  let from = Date.now();
  const direct = await get(h.port, '/memory.json?since=24h');
  let to = Date.now();
  assert.equal(direct.status, 200, direct.body.slice(0, 300));
  const recent = sixHoursWhole(direct.json.readings, day, to);
  // the fixture's minutes from 6 hours (less a minute) before the answer to its newest reading: 358
  // less each minute the setup took since the fixture was made, so a slow start counts fewer
  const want = Math.floor(Date.parse(day.at(-1).at) / MIN) - Math.floor((to - 6 * HOUR + MIN) / MIN);
  assert.equal(recent, want, `every fixture minute of the 6 hours is checked (${recent} of ${want})`);
  assert.ok(recent >= 300, `and they are most of 6 hours (${recent}; the setup took ${Math.round((to - now) / 1000)} s)`);
  const older = olderThinned(direct.json.readings, day, from);
  assert.ok(older <= 18 * 12 + 2, `the 18 hours before are one a 5 minutes (${older}), not one a minute`);
  // through the gateway: the whole day, over the old 2 MB cap and under the gateway's, as the hub gave it
  from = Date.now();
  const r = await gw.req('/memory.json?since=24h');
  to = Date.now();
  assert.equal(r.status, 200, `the day through the gateway: ${r.body.slice(0, 300)}`);
  assert.ok(r.bytes > 2 * 1024 * 1024, `the day is over 2 MB (${r.bytes} bytes)`);
  assert.ok(r.bytes <= 8 * 1024 * 1024, `and under the gateway's 8 MB cap (${r.bytes} bytes)`);
  assert.equal(r.json.v, 1);
  sixHoursWhole(r.json.readings, day, to);
  olderThinned(r.json.readings, day, from);
  // the Overview's memory line and What holds it, by the page's own rules, over what the gateway gave
  const last = day.at(-1);
  const v = await memoryView(r.json.readings, Date.now());
  assert.equal(v.line, `Memory ${(last.working_set / GB).toFixed(1)} of 48 GB · ${(last.working_set / GB / 29).toFixed(2)} GB a session · 29 sessions`, 'the memory line is the newest reading\'s');
  assert.equal(v.tail, null, 'no restart drawn: the thinned day has no gap');
  assert.deepEqual(v.spark.gaps, [], 'the day\'s line has no gap');
  assert.deepEqual(v.kinds.map((k) => k.name), ['Agents', 'devteam\'s own processes', 'Supervisors waiting', 'Project dashboards', 'Dashboard status checks', 'Other devteam commands', 'Other node', 'Other', 'Browsers']);
  assert.equal(v.kinds[0].gb, (MANY_KINDS.agent.rss / GB).toFixed(1), 'Agents\' row');
  assert.equal(v.projects.length, MANY, 'every project has its row');
  assert.deepEqual(v.projects[0], { name: 'project-59 · 4 sessions', gb: ((200e6 + 59 * 10e6) / GB).toFixed(1), share: Math.round(((200e6 + 59 * 10e6) / Object.values(MANY_PROJECTS).reduce((a, p) => a + p.rss, 0)) * 100), title: '', sub: false }, 'the largest project first');
  assert.equal(v.projects.at(-1).name, 'project-00 · 1 session', 'the smallest last');
  const alone = await memoryView([last], Date.now());
  assert.deepEqual([v.kinds, v.projects], [alone.kinds, alone.projects], 'both tables are the newest reading\'s, row for row');
});

// ===== the quiet helpers =====

// A wait's project: one active ticket (a worker in build, written now), no high finding open (as
// test/box-memory-wait.test.mjs's fixture).
const TICKET = 'e2e-01-quiet';
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
function waitProject(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'e2ewait', '--json', JSON.stringify({ title: 'E2E wait', goals: [F.goal], stories: [{ id: 'EW-S1', text: 'wait stays light', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', TICKET, '--json', JSON.stringify({ title: TICKET, feature: 'e2ewait', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['EW-S1'], depends_on: [], touches: [`src/${TICKET}/**`], done_when: ['its test passes in CI'] })]);
  const d = new Date();
  fs.mkdirSync(F.logDir, { recursive: true });
  fs.appendFileSync(path.join(F.logDir, `${TICKET}.jsonl`), line({ id: `h-${stamp(d)}-${TICKET}`, type: 'phase', op: 'new', at: d.toISOString(), by: TICKET, from: 'starting', to: 'build' }));
  const highs = () => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.severity === 'high');
  for (const f of highs()) F.sup(['ack', f.kind, f.subject, '--reason', 'test']);
  assert.deepEqual(highs().map((f) => `${f.kind} ${f.subject}`), [], 'no high finding open at the start');
  return F;
}

test('E4a: on an unchanged log key a wait cycle starts only its metrics child', async (t) => {
  const F = waitProject('e2e-wait');
  const trace = path.join(fs.mkdtempSync(path.join(F.base, 'trace-')), 'trace.jsonl');
  const env = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }), DEVTEAM_TEST_WAIT_TRACE: trace, DEVTEAM_TEST_WAIT_CYCLE_MS: '200' };
  delete env.DEVTEAM_TICKET;
  const child = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '1'], { cwd: F.old, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (b) => { out += b; });
  child.stderr.on('data', (b) => { out += b; });
  // one step, in order (a test's after hooks run in the order registered): the wait killed and gone,
  // then its project removed, so nothing still writes into the folder being removed
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) await new Promise((r) => { child.once('close', r); try { child.kill('SIGKILL'); } catch { r(); } });
    F.done();
  });
  const lines = () => { try { return fs.readFileSync(trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  await until(() => lines().length >= 4 || child.exitCode !== null, 'four snapshots');
  assert.equal(child.exitCode, null, `wait still waiting (${out})`);
  const L = lines();
  assert.equal(L[0].log_reads, 0, 'the first snapshot folds nothing in the wait: its messages child reads the log (kit-600)');
  assert.equal(L[0].children.filter((c) => c[0] === 'messages' && c.includes('--with-wait-state')).length, 1, `and that child is started once: ${JSON.stringify(L[0].children)}`);
  for (const l of L.slice(1, 4)) {
    assert.equal(l.key, L[0].key, `cycle ${l.cycle}: the key unchanged`);
    assert.deepEqual(l.children, [['metrics', '--json']], `cycle ${l.cycle} starts only metrics`);
    assert.equal(l.log_reads, 0, `cycle ${l.cycle} folds no log`);
  }
});

// A dashboard on the fixture box (its image hub stands for the box's: the dashboard starts none),
// under the seam
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function poll(fn, what, ms = 60000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(10);
  }
}
const readJsonl = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };

test('E4b: in a minute with no page open a dashboard starts no node child but hello (at most twice) and accounts-tick (once)', { timeout: 300000 }, async (t) => {
  const F = fleetFixture('e2e-dash');
  const dir = path.join(F.base, 'probe');
  fs.mkdirSync(dir);
  const probe = pathToFileURL(path.join(testDir, 'fixtures', 'box-memory-e2e', 'spawn-probe.mjs')).href;
  const env = F.env({
    DEVTEAM_HUB_PORT: String(PORTS + 80), DEVTEAM_PORT_BASE: String(PORTS + 81), DEVTEAM_IMAGE_HUB: String(PORTS + 80),
    DEVTEAM_DATA_WAIT_MS: '600000',
    NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${probe}`].filter(Boolean).join(' '),
    ZK_DIR: dir,
  });
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'DEVTEAM_DATA_REUSE_MS', 'DEVTEAM_ACCOUNTS_MS', 'DEVTEAM_PREVIEW_TICK_MS', 'DEVTEAM_KIT_WATCH_MS', 'TMUX', 'TMUX_PANE']) delete env[k];
  const { dash } = await dashboardOnFreePort(F.old, env);
  t.after(async () => { await dash.stop(); F.done(); });
  const ack = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'ack'), 'utf8')); } catch { return null; } };
  // the fake clock moved to ms, then settled: every child it started has ended, on three acks in a row
  const settle = (ms) => {
    fs.writeFileSync(path.join(dir, 'clock'), String(ms));
    let quiet = 0, last = 0;
    return poll(() => {
      const a = ack();
      if (!a || a.n === last) return false;
      last = a.n;
      quiet = a.fake === ms && a.live === 0 ? quiet + 1 : 0;
      return quiet >= 3 ? a : false;
    }, `the dashboard at fake ${ms} ms with no child running (last ack ${JSON.stringify(ack())}; ${dash.out().slice(-400)})`, 120000);
  };
  await settle(0);
  for (let ms = 1000; ms <= 120000; ms += 1000) await settle(ms);
  const node = readJsonl(path.join(dir, 'kids')).filter((k) => k.ev === 'start' && k.node).map((k) => ({ at: k.at, name: k.cmd.split(' ')[0] }));
  const minute = node.filter((k) => k.at > 60000 && k.at <= 120000).map((k) => k.name);
  assert.deepEqual(minute.filter((n) => n !== 'hello' && n !== 'accounts-tick'), [], `no node child but hello and accounts-tick (${minute.join(', ')})`);
  const hellos = minute.filter((n) => n === 'hello').length;
  assert.ok(hellos >= 1 && hellos <= 2, `hello at most twice, and at least once (${hellos})`);
  assert.equal(minute.filter((n) => n === 'accounts-tick').length, 1, 'accounts-tick once');
  assert.deepEqual(readJsonl(path.join(dir, 'errors')), [], 'no timer threw');
});
