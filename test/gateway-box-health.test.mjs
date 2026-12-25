// The box's gateway passes /box-health.json through to the hub (kit-845): behind the sign-in, as
// /memory.json is, View people included, with after checked before the hub is asked, the hub's body
// capped at 1 MB, its own 502 when the hub isn't answering, and the hub's 404 (box health off, or a
// kit without it) as 404. The first tests run the real standalone hub (a copy of the kit in no repo,
// as the box image has it) over a fake box; the rest put a stand-in on the hub's port to see exactly
// what the gateway asks of it.
// Run: node --test
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ecKeys } from './lib/jwk.mjs';
import { PORTS, freePort, kit } from './lib/kit.mjs';
import { checks } from './fixtures/box-health/contract/check.mjs';
import { CGROUP_BYTES, fakeBox } from './fixtures/box-health/sampler/fake-box.mjs';
import { cliRead } from './lib/cli-source.mjs';

// --- every wait is bounded, and a stall names its step (kit-1389) -----------------------------------
// Run 47994877133 (Node 18) hit this file's 300 s watchdog with no test finished and nothing said: some
// wait never settled. Every wait on a server, a socket, a child or a timer goes through these (as in
// test/gateway-grant.test.mjs), so a stall fails its test and says which step it was. A step takes
// milliseconds and a hub about a second to start; the limits are far past that on a loaded runner, and
// one failed wait ends inside the watchdog. B10 to B12 show each limit fires; B13 that no wait goes
// around them.
const STEP_MS = 20e3;
const WAIT_MS = 60e3;
// The stall is also written to stderr as it fires, so a later error can't hide which step stopped first.
function bounded(step, promise, ms = STEP_MS, say = (line) => process.stderr.write(`${line}\n`)) {
  let timer;
  const stall = new Promise((resolve, reject) => { timer = setTimeout(() => { const line = `stalled: ${step} did not settle in ${ms / 1000} s`; say(line); reject(new Error(line)); }, ms); }); // bounded: its own timer
  return Promise.race([promise, stall]).finally(() => clearTimeout(timer));
}
// listen, its error (EADDRINUSE) a rejection: thrown uncaught, Node 18 skips the test's after hooks, and
// the hub it started then holds this file's process open for good
const listenOn = (server, port, step) => bounded(step, new Promise((resolve, reject) => { // bounded: this line
  const failed = (e) => reject(new Error(`${step}: ${e.message}`));
  server.once('error', failed);
  server.listen(port, '127.0.0.1', () => { server.off('error', failed); resolve(); }); // bounded: listenOn
}));
// One request: its answer whole, or a failure naming it (never answered, or cut off before its end). A
// socket's error comes as it is, its code with it. A request left waiting is destroyed.
function send(options, step, { body, ms, say } = {}) {
  let r;
  const answer = new Promise((resolve, reject) => { // bounded: send's return
    r = http.request(options, (res) => { // bounded: send's return
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      res.on('close', () => { if (!res.complete) reject(new Error(`cut off: ${step}`)); });
    });
    r.on('error', reject);
    r.end(body);
  });
  return bounded(step, answer, ms, say).catch((e) => { r?.destroy(); throw e; });
}
// f, tried every 100 ms until it gives something: one limit for the whole wait, and no try after it
async function waitFor(what, f, ms = WAIT_MS, say) {
  let over = false;
  const tries = async () => { while (!over) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 100)); } }; // bounded: waitFor's limit
  try { return await bounded(what, tries(), ms, say); } finally { over = true; }
}
// A test's closes, in one after hook: each runs whatever the others did (a hook that fails stops the
// hooks after it), then the first error fails the test.
const closes = new WeakMap();
function cleanup(t, step, close, ms, say) {
  if (!closes.has(t)) {
    closes.set(t, []);
    t.after(async () => {
      const errors = [];
      for (const c of closes.get(t)) { try { await bounded(c.step, c.close(), c.ms, c.say); } catch (e) { errors.push(e); } }
      if (errors.length) throw errors[0];
    });
  }
  closes.get(t).push({ step, close, ms, say });
}

// The hub on this file's block (+2), its scan block (+50..+74) with nothing on it: set before the
// gateway is imported, since it reads DEVTEAM_HUB_PORT once, as it loads.
const HUB = PORTS + 2;
const BASE = PORTS + 50;
process.env.DEVTEAM_HUB_PORT = String(HUB);
process.env.DEVTEAM_PORT_BASE = String(BASE);
const G = await bounded('the import of cloud/gateway.mjs', import('../cloud/gateway.mjs'));
const { boxHealthProblem } = checks();
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-gwbh-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

const CAP = 1024 * 1024;
const DOWN = '{"error":"the hub isn\'t answering"}';
const recentAt = () => new Date(Date.now() - 60000).toISOString();

// --- a software authenticator (as test/gateway.test.mjs has it: a claim needs one) --------------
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
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');
function authenticator() {
  const { jwk } = ecKeys();
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  return {
    create(opts, origin) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: u(id), clientDataJSON: u(cd), attestationObject: u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
  };
}

// --- a gateway on a localhost URL (test/gateway-memory-route.test.mjs's gateway()) ---------------
const BOX_VARS = ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS'];
for (const k of BOX_VARS) delete process.env[k];
async function gateway(t, name, extra = {}) {
  const port = await bounded(`${name}: a port for the gateway`, freePort());
  const publicUrl = `http://box.localhost:${port}`;
  const dir = path.join(scratch, name);
  const ttydPage = path.join(scratch, `${name}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'the gateway\'s copy of ttyd');
  const logs = [];
  const uploadsDir = path.join(scratch, `${name}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const g = G.createGateway({ publicUrl, dir, ttydPort: await bounded(`${name}: a port for ttyd`, freePort()), ttydPage, uploadsDir, log: (m) => logs.push(m), ...extra });
  await listenOn(g.server, port, `${name}: the gateway's listen`);
  cleanup(t, `${name}: the gateway's close`, () => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); })); // bounded: cleanup
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  let jar = '';
  let flowJar = ''; // a passkey ceremony's flow cookie, sent beside the session
  const req = async (method, route, { body, headers = {}, cookie = jar } = {}) => {
    const sent = [cookie, route.startsWith('/auth/') ? flowJar : ''].filter(Boolean).join('; ');
    const h = { host: new URL(publicUrl).host, ...(method !== 'GET' ? { origin: publicUrl, 'content-type': 'application/json' } : {}), ...(sent ? { cookie: sent } : {}), ...headers };
    const a = await send({ host: '127.0.0.1', port, method, path: route, headers: h }, `${name}: ${method} ${route}`, { body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = a.headers['set-cookie']?.find((c) => c.startsWith('devteam_session='));
    if (sc) jar = sc.split(';')[0];
    for (const c of a.headers['set-cookie'] ?? []) { const m = /^(?:__Host-)?devteam_flow=([^;]*)/.exec(c); if (m) flowJar = /;\s*Max-Age=0\b/i.test(c) ? '' : c.split(';')[0]; }
    let j = null;
    try { j = JSON.parse(a.body); } catch {}
    return { ...a, json: j };
  };
  const claim = async (a) => {
    const o = await req('POST', '/auth/claim/options', { body: { token } });
    assert.equal(o.status, 200, o.body);
    const v = await req('POST', '/auth/claim/verify', { body: { token, ...a.create(o.json, publicUrl) } });
    assert.equal(v.status, 200, v.body);
  };
  // A View person and a session of theirs, written as the gateway writes them (people@1), as
  // test/gateway-terminal.test.mjs does: the cookie that session reads.
  const viewSession = () => {
    const file = path.join(dir, 'state.json');
    const s = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
    const pid = `p-${'v'.repeat(12)}`;
    const tok = crypto.randomBytes(32);
    const next = { ...s, people: [...(s.people ?? []), { id: pid, name: 'Ana', role: 'member', level: 'view', methods: [], pushSubs: [], added_at: new Date().toISOString(), last_seen: null, notices: [], rev: 1 }], peopleSessions: [...(s.peopleSessions ?? []), { hash: u(sha(tok)), person: pid, method: null, at: Date.now(), expires: Date.now() + 3600e3 }] };
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
    return `devteam_session=${u(tok)}`;
  };
  return { port, publicUrl, logs, req, claim, viewSession, jar: () => jar };
}
const signedIn = async (t, name, extra) => { const gw = await gateway(t, name, extra); await gw.claim(authenticator()); assert.ok(gw.jar(), 'a session cookie'); return gw; };

// --- the real standalone hub, over a fake box -----------------------------------------------------
// The kit as the box image has it: a copy in no repo (test/gateway-memory-route.test.mjs's startHub).
const imageKit = path.join(scratch, 'kit');
fs.cpSync(kit, imageKit, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
const SCRIPT = path.join(imageKit, 'scripts', 'devteam.mjs');
const NOWHERE = path.join(scratch, 'no-such-machine');
const HUB_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
// A GET straight to a port on loopback, as nothing but the hub's own machine could send it.
async function get(port, route) {
  const { status, body } = await send({ host: '127.0.0.1', port, path: route, headers: { host: `127.0.0.1:${port}` } }, `the hub: GET ${route}`);
  let json = null;
  try { json = JSON.parse(body); } catch {}
  return { status, body, json };
}
// The fake box's files (its cgroup and /proc), and box health on, 50 times as fast (a tick every
// 100 ms); health: 'off' runs the hub without it.
let boxes = 0;
async function startHub(t, { health = 'on' } = {}) {
  const home = path.join(scratch, `home-${crypto.randomBytes(4).toString('hex')}`);
  fs.mkdirSync(home, { recursive: true });
  const b = fakeBox(path.join(scratch, `box-${++boxes}`));
  const e = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(BASE), DEVTEAM_PROC: b.proc, DEVTEAM_CGROUP: b.cgroup, DEVTEAM_MEMINFO: path.join(b.proc, 'meminfo'), DEVTEAM_MEMORY_RECORD: 'off', DEVTEAM_BOX_HEALTH: health, DEVTEAM_BOX_HEALTH_FAST: '50' };
  if (health !== 'on') { e.DEVTEAM_PROC = NOWHERE; e.DEVTEAM_CGROUP = NOWHERE; e.DEVTEAM_MEMINFO = NOWHERE; delete e.DEVTEAM_BOX_HEALTH_FAST; }
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_HOME', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) delete e[k];
  const p = spawn(process.execPath, [SCRIPT, 'hub'], { cwd: home, env: e, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  let out = '';
  p.stdout.on('data', (c) => { out += c; });
  p.stderr.on('data', (c) => { out += c; });
  const stop = () => { try { w.kill('SIGKILL'); } catch {} return p.exitCode !== null || p.signalCode !== null ? Promise.resolve() : bounded('the hub\'s exit', new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } })); };
  cleanup(t, 'the hub\'s stop', stop);
  // its own hub's line first, not any answer on the port: a hub from another session's tests can hold
  // this port (each session's port locks are in its own temp dir), and its 200 would pass for ours
  const up = (what, f) => waitFor(what, f).catch((e) => { throw new Error(`${e.message} (the hub said: ${out || 'nothing'})`); });
  await up(`this test's own hub on ${HUB}`, () => p.exitCode !== null || out.includes(`hub on http://127.0.0.1:${HUB}`));
  assert.equal(p.exitCode, null, `the hub runs (${out})`);
  await up(`the hub on ${HUB}`, async () => { try { return (await get(HUB, '/instances.json')).status === 200; } catch { return p.exitCode !== null; } });
  assert.equal(p.exitCode, null, `the hub runs (${out})`);
  return { stop, out: () => out };
}
const sampled = (n) => waitFor(`${n} samples on the hub`, async () => (await get(HUB, '/box-health.json')).json?.samples?.length >= n);
// only a refused connection: a hub that stalls, or cuts its answer off, is still there
const gone = (port = HUB, ms, say) => waitFor('the hub gone', async () => { try { await get(port, '/instances.json'); return false; } catch (e) { return e.code === 'ECONNREFUSED'; } }, ms, say);
// A stand-in on the hub's port: answer(req, res) answers; seen lists the /box-health paths it was asked.
async function standIn(t, answer) {
  const seen = [];
  const srv = http.createServer((req, res) => { if (req.url.startsWith('/box-health')) seen.push(req.url); return answer(req, res); });
  await waitFor('the hub port, for a stand-in', () => listenOn(srv, HUB, 'the stand-in\'s listen').then(() => true, () => false));
  cleanup(t, 'the stand-in\'s close', () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); })); // bounded: cleanup
  return { seen };
}
// The real hub's box health, as the gateway passed it: box-health@1, read off this fake box.
const real = (r, what) => {
  assert.equal(r.status, 200, `${what}: ${r.body.slice(0, 300)}`);
  assert.equal(r.headers['content-type'], 'application/json', what);
  assert.equal(r.headers['x-content-type-options'], 'nosniff', what);
  assert.equal(r.headers['cache-control'], 'no-store', what);
  assert.equal(boxHealthProblem(r.body), null, what);
  assert.equal(r.json.now.memory.used, CGROUP_BYTES.inUse, `${what}: the fake box's memory, as the hub read it`);
};

test('B1: the real hub behind the real gateway: /box-health.json and ?after= pass through a signed-in session, View people included', async (t) => {
  await startHub(t);
  const gw = await signedIn(t, 'real');
  await sampled(4);
  // B1a: the whole answer, as the hub gives it
  const all = await gw.req('GET', '/box-health.json');
  real(all, 'the owner');
  assert.ok(all.json.samples.length >= 4, 'the samples');
  // B1b: after reaches the hub: only the samples newer than it, in either spelling of the time
  const mid = all.json.samples[1].at;
  for (const q of [`?after=${encodeURIComponent(mid)}`, `?after=${mid}`]) {
    const newer = await gw.req('GET', `/box-health.json${q}`);
    real(newer, q);
    assert.ok(newer.json.samples.length >= 2, `${q}: the samples after ${mid}`);
    assert.ok(newer.json.samples.every((s) => s.at > mid), `${q}: only samples after ${mid}`);
    assert.equal(newer.json.samples[0].at, all.json.samples[2].at, `${q}: from the one after ${mid}`);
  }
  // B1c: a View person sees it as the owner does
  const view = gw.viewSession();
  assert.equal((await gw.req('GET', '/box.json', { cookie: view })).json?.level, 'view', 'the session is a View person\'s');
  real(await gw.req('GET', '/box-health.json', { cookie: view }), 'a View person');
  const seen = await gw.req('GET', `/box-health.json?after=${encodeURIComponent(mid)}`, { cookie: view });
  real(seen, 'a View person, after');
  assert.ok(seen.json.samples.every((s) => s.at > mid), 'a View person, only samples after');
});

test('B2: without a session, or from another site\'s page, /box-health.json is refused exactly as /memory.json is, and the hub is never asked', async (t) => {
  const s = await standIn(t, (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"v":1}'); });
  const gw = await signedIn(t, 'anon');
  const same = (a, b, what) => {
    assert.equal(a.status, b.status, what);
    assert.equal(a.body, b.body, what);
    assert.equal(a.headers['content-type'], b.headers['content-type'], what);
    assert.equal(a.headers.location, b.headers.location, what);
  };
  const at = encodeURIComponent(recentAt());
  for (const cookie of ['', 'devteam_session=not-a-session', `${gw.jar()}x`]) {
    const mem = await gw.req('GET', '/memory.json', { cookie });
    assert.equal(mem.status, 401, `a claimed box without a session (${cookie || 'no cookie'})`);
    for (const q of ['', `?after=${at}`, '?after=nonsense', '?since=6h']) same(await gw.req('GET', `/box-health.json${q}`, { cookie }), mem, `/box-health.json${q} with ${cookie || 'no cookie'}`);
  }
  // a page navigated to without a session is sent to sign in, and back to what it asked for
  const nav = { 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none' };
  const memNav = await gw.req('GET', '/memory.json', { cookie: '', headers: nav });
  const bhNav = await gw.req('GET', '/box-health.json', { cookie: '', headers: nav });
  assert.equal(memNav.status, 302);
  assert.equal(bhNav.status, 302);
  assert.equal(bhNav.headers.location, memNav.headers.location.replace(encodeURIComponent('/memory.json'), encodeURIComponent('/box-health.json')));
  // signed in, but asked by another site's page: refused before the hub, as /memory.json is
  for (const site of ['cross-site', 'same-site']) {
    const headers = { 'sec-fetch-site': site, 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' };
    const mem = await gw.req('GET', '/memory.json', { headers });
    assert.equal(mem.status, 403, `${site}: /memory.json`);
    for (const q of ['', `?after=${at}`]) same(await gw.req('GET', `/box-health.json${q}`, { headers }), mem, `/box-health.json${q} from a ${site} page, signed in`);
  }
  // an unclaimed box answers no one
  const bare = await gateway(t, 'unclaimed');
  const umem = await bare.req('GET', '/memory.json');
  assert.equal(umem.status, 403);
  same(await bare.req('GET', '/box-health.json'), umem, 'an unclaimed box');
  assert.deepEqual(s.seen, [], 'none reached the hub');
});

test('B3: any parameter but after and reclaim=1, or an after that isn\'t an ISO time, is 400 before the hub is asked; a good one passes as given', async (t) => {
  const s = await standIn(t, (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"v":1,"samples":[]}'); });
  const gw = await signedIn(t, 'guards');
  const recent = new Date(Date.now() - 30 * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const bad = ['since=1h', 'reclaim', 'reclaim=0', 'reclaim=1&reclaim=1', 'reclaim=1&after=x', 'reclaim=1&x=1', 'since=24h', 'thin=0', 'foo=1', '__proto__=1', 'AFTER=x', 'After=x', 'a%66ter=x',
    'after=yesterday', 'after=', 'after', 'after=2026-02-30T00:00:00Z', 'after=2026-11-20T25:00:00Z', 'after=2026-11-20T23:59:60Z', `after=${Date.now()}`,
    `after=${encodeURIComponent(recent.replace('Z', '.5Z'))}`, `after=${encodeURIComponent(recent.replace('Z', '.0000Z'))}`, `after=${encodeURIComponent(recent.replace('Z', ''))}`, `after=${encodeURIComponent(recent.replace('Z', '+00:00'))}`, `after=${encodeURIComponent(` ${recent}`)}`,
    `after=${encodeURIComponent(recent)}&after=${encodeURIComponent(recent)}`, `after=${encodeURIComponent(recent)}&since=6h`, `after=${encodeURIComponent(recent)}&thin=0`, `after=${encodeURIComponent(recent)}&x=`];
  for (const q of bad) {
    const r = await gw.req('GET', `/box-health.json?${q}`);
    assert.equal(r.status, 400, q);
    assert.equal(r.headers['content-type'], 'application/json', q);
    assert.equal(typeof r.json?.error, 'string', q);
  }
  assert.deepEqual(s.seen, [], 'none of them reached the hub');
  const ms = recent.replace('Z', '.250Z');
  const good = [['', '/box-health.json'], ['?reclaim=1', '/box-health.json?reclaim=1'], [`?after=${recent}&reclaim=1`, `/box-health.json?reclaim=1&after=${encodeURIComponent(recent)}`], ['?', '/box-health.json'], [`?after=${encodeURIComponent(recent)}`, `/box-health.json?after=${encodeURIComponent(recent)}`], [`?after=${recent}`, `/box-health.json?after=${encodeURIComponent(recent)}`], [`?after=${encodeURIComponent(ms)}`, `/box-health.json?after=${encodeURIComponent(ms)}`]];
  for (const [q, want] of good) {
    const was = s.seen.length;
    const r = await gw.req('GET', `/box-health.json${q}`);
    assert.equal(r.status, 200, q);
    assert.equal(r.body, '{"v":1,"samples":[]}', q);
    assert.deepEqual(s.seen.slice(was), [want], `${q}: the hub is asked ${want}`);
  }
});

test('B4: the cap is 1 MB exactly: past it is 502 with a log line, never cut; only the hub\'s JSON goes back', async (t) => {
  let answer = null;
  const s = await standIn(t, (req, res) => answer(req, res));
  const gw = await signedIn(t, 'cap', { hubDeadlineMs: 1500 });
  const sized = (n) => { const head = '{"v":1,"samples":[],"pad":"'; return `${head}${'x'.repeat(n - head.length - 2)}"}`; };
  // exactly 1 MB passes, byte for byte; one byte more is refused, sent at once or in pieces
  answer = (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(sized(CAP)); };
  const at = await gw.req('GET', '/box-health.json');
  assert.equal(at.status, 200);
  assert.equal(at.body, sized(CAP));
  for (const pieces of [false, true]) {
    answer = (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); const b = sized(CAP + 1); if (!pieces) return res.end(b); res.write(b.slice(0, 1000)); setTimeout(() => res.end(b.slice(1000)), 50); };
    const before = gw.logs.length;
    const r = await gw.req('GET', '/box-health.json');
    assert.equal(r.status, 502, `over the cap (${pieces ? 'in pieces' : 'at once'})`);
    assert.equal(r.headers['content-type'], 'application/json');
    assert.match(r.json?.error ?? '', /1 MB/);
    assert.ok(r.body.length < 1000, 'its own short answer, not the start of the hub\'s');
    assert.ok(gw.logs.slice(before).some((l) => /box-health\.json/.test(l) && /1 MB/.test(l)), `a log line (${gw.logs.slice(before).join(' | ')})`);
  }
  // whatever else holds the port: a page, a reset, a 200 that isn't an object, a hang
  const notHealth = [
    (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<script>evil()</script>'); },
    (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('[1,2,3]'); },
    (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('null'); },
    (req, res) => { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":"who are you"}'); },
    (req, res) => { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('the readings are for the hub\'s own page'); },
    (req, res) => { res.writeHead(400, { 'content-type': 'application/json' }); res.end('{"nope":1}'); },
    (req, res) => { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":{"detail":"x"}}'); },
    (req, res) => { res.writeHead(302, { location: 'http://evil.example/' }); res.end(); },
    (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"v":1,"samples":['); res.socket.destroy(); },
    (req, res) => { res.socket.destroy(); },
    (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"v":1,'); },
    () => {},
  ];
  for (const [i, f] of notHealth.entries()) {
    answer = f;
    const r = await gw.req('GET', '/box-health.json');
    assert.equal(r.status, 502, `answer ${i}`);
    assert.equal(r.body, DOWN, `answer ${i}`);
  }
  // the hub's JSON refusals go back as refusals: 400 and 500 with their one line of error
  answer = (req, res) => { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"box health unavailable","extra":"x"}'); };
  const five = await gw.req('GET', '/box-health.json');
  assert.equal(five.status, 500);
  assert.deepEqual(five.json, { error: 'box health unavailable' });
  answer = (req, res) => { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'y'.repeat(2000) })); };
  const four = await gw.req('GET', '/box-health.json');
  assert.equal(four.status, 400);
  assert.equal(four.json.error.length, 600, 'one line, at most 600 characters');
  // the gateway asks as the hub's own page does: on its port, the same origin, nothing of the owner's
  let headers = null;
  answer = (req, res) => { headers = req.headers; res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"v":1}'); };
  await gw.req('GET', '/box-health.json', { headers: { 'sec-fetch-site': 'same-origin', 'x-forwarded-for': '203.0.113.9' } });
  assert.equal(headers.host, `127.0.0.1:${HUB}`);
  assert.equal(headers['sec-fetch-site'], 'same-origin');
  assert.equal(headers.cookie, undefined, 'never the owner\'s cookie');
  assert.equal(headers['x-forwarded-for'], undefined, 'nothing else of the owner\'s request');
  assert.ok(s.seen.length > 0);
});

test('B5: a hub that is down or restarting is 502; once it is back, its answer passes again', async (t) => {
  const hub = await startHub(t);
  const gw = await signedIn(t, 'down');
  await sampled(1);
  real(await gw.req('GET', '/box-health.json'), 'up first');
  await hub.stop();
  await gone();
  for (const q of ['', `?after=${encodeURIComponent(recentAt())}`]) {
    const r = await gw.req('GET', `/box-health.json${q}`);
    assert.equal(r.status, 502, `down: ${q}`);
    assert.equal(r.headers['content-type'], 'application/json', q);
    assert.equal(r.body, DOWN, q);
  }
  // restarting: a new hub on the same port, once it has sampled
  await startHub(t);
  await sampled(1);
  real(await gw.req('GET', '/box-health.json'), 'back');
});

test('B6: the hub\'s own 404 (box health off, or a kit without it) comes through as 404', async (t) => {
  await startHub(t, { health: 'off' });
  const gw = await signedIn(t, 'off');
  const direct = await get(HUB, '/box-health.json');
  assert.equal(direct.status, 404, 'the hub has no route with box health off');
  for (const q of ['', `?after=${encodeURIComponent(recentAt())}`]) {
    const r = await gw.req('GET', `/box-health.json${q}`);
    assert.equal(r.status, 404, `off: ${q}`);
    assert.equal(r.headers['content-type'], 'application/json', q);
    assert.equal(typeof r.json?.error, 'string', q);
    assert.notEqual(r.body, DOWN, `${q}: not the hub-down answer`);
  }
  // and the hub's other routes still answer through the gateway as they did
  assert.equal((await gw.req('GET', '/memory.json')).status, 200, '/memory.json');
});

test('B7: /box-health.jsonx, /box-health.json/x and the like stay 404, and no other method passes', async (t) => {
  const s = await standIn(t, (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"v":1,"samples":[]}'); });
  const gw = await signedIn(t, 'paths');
  for (const p of ['/box-health.jsonx', '/box-health.json/x', '/box-health.json/', '/box-health.jsonl', '/Box-health.json', '/box-health.JSON', '/box-health', '/box-health.json.gz', '/x/box-health.json', '/box-health.json%2F', '/box-health%2Ejson', '/operator/box-health.json', '/box_health.json']) {
    assert.equal((await gw.req('GET', p)).status, 404, p);
    assert.equal((await gw.req('GET', `${p}?after=${encodeURIComponent(recentAt())}`)).status, 404, `${p}?after=`);
  }
  for (const m of ['HEAD', 'POST', 'PUT', 'DELETE']) assert.equal((await gw.req(m, '/box-health.json', m === 'POST' || m === 'PUT' ? { body: {} } : {})).status, 404, m);
  assert.deepEqual(s.seen, [], 'none reached the hub');
});

// --- B8, B9: a sign-in's token never reaches /box-health.json (kit-1380) ---------------------------
// /box-health.json isn't one of hub-grant@1's bearer routes (§7, the gateway's BEARER_ROUTES), so a
// token, with hub:read or without, gets the 403 every route no scope opens gets, and the hub is never
// asked. The tokens are planted fakes: a grant row for the owner, written into the gateway's state as
// its token endpoint writes one, under the box's people stamp, with one access token holding hub:read
// and one holding threads:write alone. Each test first shows its token is live (/memory.json), so the
// refusal it pins is the route's, not a dead token's 401.
async function planted(t, name) {
  const hub = await standIn(t, (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"v":1,"samples":[]}'); });
  const gw = await signedIn(t, name);
  const file = path.join(scratch, name, 'state.json');
  const st = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const owner = st.people.find((p) => p.role === 'owner')?.id;
  assert.ok(owner && st.peopleStamp, 'a claimed box: its owner and its people stamp');
  const root = `${gw.publicUrl}/`;
  const at = Date.now();
  const fake = () => u(crypto.randomBytes(32));
  const tokens = { 'hub:read': fake(), 'threads:write': fake() };
  const access = Object.entries(tokens).map(([scope, v]) => ({ hash: u(sha(v)), resource: root, scopes: [scope], expires: at + 3600e3 }));
  const grant = { id: `g-${u(crypto.randomBytes(12))}`, person: owner, client_id: 'devteam', client_name: 'devteam', label: 'a planted sign-in', scopes: Object.keys(tokens), resources: [root], stamp: st.peopleStamp, refresh_hash: u(sha(fake())), refresh_expires: at + 3600e3, refresh_spent: [], access, created_at: at, last_used: null, ended: null };
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...st, grants: [...(st.grants ?? []), grant] }, null, 2), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
  // a bearer request: the token alone, no session cookie (a request is one or the other)
  const bearer = (v, route) => gw.req('GET', route, { cookie: '', headers: { authorization: `Bearer ${v}` } });
  return { hub, tokens, bearer };
}
// The refusal of a route no scope opens, as /box-health.jsonx (a route that isn't one) gets it, at
// /box-health.json with after and without; the hub never asked.
async function refusedAsUnlisted({ hub, bearer }, v, name) {
  const none = await bearer(v, '/box-health.jsonx');
  for (const q of ['', `?after=${encodeURIComponent(recentAt())}`]) {
    const r = await bearer(v, `/box-health.json${q}`);
    const what = `the ${name} token at /box-health.json${q}`;
    assert.equal(r.status, 403, what);
    assert.equal(r.headers['www-authenticate'], 'Bearer error="insufficient_scope"', `${what}: no scope named, as for a route no scope opens`);
    assert.equal(r.body, 'a sign-in can\'t reach this', what);
    assert.deepEqual([r.status, r.headers['www-authenticate'], r.body], [none.status, none.headers['www-authenticate'], none.body], `${what}: as an unlisted route`);
  }
  assert.deepEqual(hub.seen, [], 'none reached the hub\'s /box-health.json');
}

test('B8: a token holding hub:read is refused on /box-health.json as on every route no scope opens, and the hub is never asked', async (t) => {
  const p = await planted(t, 'bearer-read');
  assert.equal((await p.bearer(p.tokens['hub:read'], '/memory.json')).status, 200, 'the hub:read token is live: it opens /memory.json');
  await refusedAsUnlisted(p, p.tokens['hub:read'], 'hub:read');
});

test('B9: a token without hub:read is refused on /box-health.json as on every route no scope opens, not for want of hub:read', async (t) => {
  const p = await planted(t, 'bearer-write');
  const live = await p.bearer(p.tokens['threads:write'], '/memory.json');
  assert.equal(live.status, 403, 'the threads:write token at /memory.json');
  assert.equal(live.headers['www-authenticate'], 'Bearer error="insufficient_scope", scope="hub:read"', 'the token is live: refused there for want of hub:read, not as unknown');
  await refusedAsUnlisted(p, p.tokens['threads:write'], 'threads:write');
});

// --- B10 to B13: no wait here can hang the file in silence (kit-1389) --------------------------------
// A meant failure is awaited through within(), which says when nothing came, so a limit that has gone
// fails its assertion instead of hanging; a meant stall's line goes nowhere, so a passing run says none.
function within(p, ms = 5e3) {
  let timer;
  const none = new Promise((resolve) => { timer = setTimeout(() => resolve(`nothing in ${ms / 1000} s`), ms); }); // bounded: its own timer
  return Promise.race([p.then(() => 'it settled', (e) => e.message), none]).finally(() => clearTimeout(timer));
}
const quiet = () => {};
// A server that holds /never, and drops the socket partway through any other answer; open: its sockets.
async function rude(t, tag) {
  const open = new Set();
  const s = http.createServer((req, res) => { if (req.url === '/never') return; res.writeHead(200, { 'content-length': '100' }); res.write('part', () => req.socket.destroy()); });
  s.on('connection', (c) => { open.add(c); c.on('close', () => open.delete(c)); });
  await listenOn(s, 0, `${tag}: listen`);
  cleanup(t, `${tag}: close`, () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); })); // bounded: cleanup
  return { open, port: s.address().port };
}

test('B10: a request that is never answered, or is cut off midway, fails naming it', async (t) => {
  const { open, port } = await rude(t, 'B10');
  const ask = (p, opts) => within(send({ host: '127.0.0.1', port, path: p }, `GET ${p}`, opts));
  assert.equal(await ask('/never', { ms: 200, say: quiet }), 'stalled: GET /never did not settle in 0.2 s');
  assert.equal(await within(waitFor('its socket closed', () => open.size === 0, 4000, quiet)), 'it settled', 'the request left waiting is destroyed');
  assert.equal(await ask('/half'), 'cut off: GET /half');
});

test('B11: a wait whose condition never comes true ends at its limit, and stops trying', async (t) => {
  let tries = 0;
  assert.equal(await within(waitFor('a thing', () => { tries++; return false; }, 300, quiet)), 'stalled: a thing did not settle in 0.3 s');
  const was = tries;
  await new Promise((r) => setTimeout(r, 500)); // bounded: its own timer
  assert.equal(tries, was, 'no try after the limit');
  assert.equal(await within(waitFor('a thing', () => new Promise(() => {}), 300, quiet)), 'stalled: a thing did not settle in 0.3 s', 'a try that never settles'); // bounded: waitFor's limit
  // a hub that cuts its answers off is still there: only a refused connection is a hub gone
  const { port } = await rude(t, 'B11');
  assert.equal(await within(gone(port, 300, quiet)), 'stalled: the hub gone did not settle in 0.3 s');
});

test('B12: a taken port is the test\'s own failure, and one failed close doesn\'t stop the next', async (t) => {
  const { port } = await rude(t, 'B12');
  assert.match(await within(listenOn(http.createServer(), port, 'second: listen')), /^second: listen: listen EADDRINUSE/);
  const hooks = [];
  const fake = { after: (f) => hooks.push(f) };
  const ran = [];
  cleanup(fake, 'one', () => { ran.push('one'); throw new Error('one failed'); }, 100, quiet);
  cleanup(fake, 'two', () => { ran.push('two'); return new Promise(() => {}); }, 100, quiet); // bounded: cleanup
  cleanup(fake, 'three', () => { ran.push('three'); }, 100, quiet);
  assert.equal(hooks.length, 1, 'one hook a test');
  assert.equal(await within(hooks[0]()), 'one failed', 'the first error fails the test');
  assert.deepEqual(ran, ['one', 'two', 'three'], 'every close ran');
});

// Every wait on a server, a socket, a child or a timer in this file is made by one of these: a line
// holding one is bounded on that line, or says where its bound is (`// bounded: …`).
test('B13: every wait in this file is bounded on its line', () => {
  const kinds = ['new ' + 'Promise(', 'free' + 'Port(', '.lis' + 'ten(', '.clo' + 'se(', 'http' + '.request(', 'http' + '.get(', 'un' + 'til(', 'imp' + 'ort('];
  const lines = cliRead(fs.readFileSync, fs, fileURLToPath(import.meta.url), 'utf8').split('\n');
  const loose = [];
  for (const [i, l] of lines.entries()) for (const what of kinds) if (l.includes(what) && !/^\s*(\/\/|import )/.test(l) && !/\bbounded\(|\/\/ bounded: /.test(l)) loose.push(`line ${i + 1} waits unbounded (${what}): ${l.trim().slice(0, 100)}`);
  assert.deepEqual(loose, []);
});
