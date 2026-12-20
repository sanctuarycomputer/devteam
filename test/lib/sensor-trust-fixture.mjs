// Fixtures for the sensor-trust tests (kit-1305): a local server whose answer a mode file picks, a
// project on main with these settings and the CLI to poll it, and the check hash a production mark
// pins, computed from the spec's rule rather than read from the kit. Each test file makes its own temp
// folder and servers (scratch()), and removes them after.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { bareProject } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

let tmp = null;
const servers = [];
// this file's temp folder and servers, gone after its tests
export function scratch(prefix) {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  after(() => { for (const s of servers) s.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });
}

export const STALL = 3000; // the injected stall, ms
export const BAR = 2500; // salience.degraded_lag_ms in these fixtures: under the stall's least lateness (STALL - 200), far over a punctual round's
export const SALIENCE = { degraded_lag_ms: BAR };

// A port nothing listens on, for a refused connection or a down proxy. Not a port freed from port 0: the next
// server asking for port 0 (another test's, in this process or not) may get it and answer 404 (final-3's
// proof run). Ports 2 to 5 are under the ephemeral range, so no server here can take one, and off fetch's
// bad-port list (port 1 is on it); the first one refused is used.
const refused = (port) => new Promise((resolve) => {
  const c = net.connect(port, '127.0.0.1');
  c.once('connect', () => { c.destroy(); resolve(false); });
  c.once('error', (e) => resolve(e.code === 'ECONNREFUSED'));
});
export const closedPort = async () => {
  for (const port of [2, 3, 4, 5]) if (await refused(port)) return port;
  throw new Error('something listens on each of 127.0.0.1 ports 2 to 5; these tests need one closed');
};

// A server whose answer its mode file picks: ok (200 "ok"), slow (200 "ok" after 300 ms), fail (502), err500 (500), err503 (503), err504 (504), notfound (404), hang (never
// answers), hang-once (the first request after set() hangs, the rest answer ok). Only its own random
// path counts; anything else is a 404 (a neighbour's stray request is not the sensor's).
export async function server(name) {
  const own = `/up-${crypto.randomBytes(8).toString('hex')}`;
  const mode = path.join(tmp, `${name}-mode`);
  const hung = `${mode}.hung`;
  fs.writeFileSync(mode, 'ok');
  const file = path.join(tmp, `${name}-server.mjs`);
  const up = `${file}.up`;
  fs.writeFileSync(file, `import http from 'node:http'; import fs from 'node:fs';
const s = http.createServer((req, res) => {
  if (req.url !== ${JSON.stringify(own)}) { res.writeHead(404); return res.end(); }
  const m = fs.readFileSync(${JSON.stringify(mode)}, 'utf8').trim();
  if (m === 'fail') { res.writeHead(502); return res.end('bad gateway'); }
  if (m === 'notfound') { res.writeHead(404); return res.end('no'); }
  if (m === 'err500') { res.writeHead(500); return res.end('server error'); }
  if (m === 'err503') { res.writeHead(503); return res.end('unavailable'); }
  if (m === 'err504') { res.writeHead(504); return res.end('gateway timeout'); }
  if (m === 'hang') return;
  if (m === 'slow') { setTimeout(() => { res.writeHead(200); res.end('ok'); }, 300); return; }
  if (m === 'late502') { setTimeout(() => { res.writeHead(502); res.end('bad gateway'); }, 1500); return; }
  if (m === 'hang-once' && !fs.existsSync(${JSON.stringify(hung)})) { fs.writeFileSync(${JSON.stringify(hung)}, ''); return; }
  res.writeHead(200); res.end('ok'); });
s.listen(0, '127.0.0.1', () => { fs.writeFileSync(${JSON.stringify(`${up}.tmp`)}, String(s.address().port)); fs.renameSync(${JSON.stringify(`${up}.tmp`)}, ${JSON.stringify(up)}); });`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(up), 'the test server is listening');
  const port = Number(cliRead(fs.readFileSync, fs, up, 'utf8'));
  return { port, url: `http://127.0.0.1:${port}${own}`, set: (m) => { fs.rmSync(hung, { force: true }); fs.writeFileSync(mode, m); } };
}

// A forward proxy, in its own process: CONNECT tunnels to the asked host and port (Node's fetch tunnels
// through a proxy), and a plain request is relayed. Its own answer is never a 5xx unless the target's is.
export async function proxy(name) {
  const file = path.join(tmp, `${name}-proxy.mjs`);
  const up = `${file}.up`;
  fs.writeFileSync(file, `import http from 'node:http'; import net from 'node:net'; import fs from 'node:fs';
const s = http.createServer((req, res) => {
  let u; try { u = new URL(req.url); } catch { res.writeHead(400); return res.end(); }
  const f = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  f.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(f); });
s.on('connect', (req, sock, head) => {
  const i = req.url.lastIndexOf(':');
  const t = net.connect(Number(req.url.slice(i + 1)), req.url.slice(0, i), () => { sock.write('HTTP/1.1 200 Connection Established\\r\\n\\r\\n'); t.write(head); t.pipe(sock); sock.pipe(t); });
  t.on('error', () => sock.destroy()); sock.on('error', () => t.destroy()); });
s.listen(0, '127.0.0.1', () => { fs.writeFileSync(${JSON.stringify(`${up}.tmp`)}, String(s.address().port)); fs.renameSync(${JSON.stringify(`${up}.tmp`)}, ${JSON.stringify(up)}); });`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(up), 'the test proxy is listening');
  return { url: `http://127.0.0.1:${Number(cliRead(fs.readFileSync, fs, up, 'utf8'))}` };
}

// The check hash a mark pins, computed here from the spec's rule, not read from the kit: sha256 of the
// sensor's settings entry over sensor_defaults, kind resolved, every_minutes left out, a probe's blob sha
// added as probe_blob, as JSON with keys sorted at every depth.
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v));
const blobSha = (text) => { const b = Buffer.from(text); return crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex'); };
export function checkOf(settings, name, probeText) {
  const { every_minutes: _, ...e } = { ...(settings.sensor_defaults ?? {}), ...settings.sensors[name] };
  e.kind = e.kind ?? 'http';
  if (e.kind !== 'http') e.probe_blob = probeText == null ? null : blobSha(probeText);
  return `sha256:${crypto.createHash('sha256').update(stable(e)).digest('hex')}`;
}

// A project on main (pushed to its origin, so main is origin/main) with these settings; set() rewrites
// them and lands the change the same way, and files are project files to commit with them.
export function fixture(name, settings, files = {}) {
  const base = path.join(tmp, name);
  fs.mkdirSync(base);
  const root = bareProject(base, 'app');
  const origin = path.join(base, 'origin.git');
  const g = (args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin]);
  const f = path.join(root, 'docs/devteam/project/settings.md');
  const original = cliRead(fs.readFileSync, fs, f, 'utf8');
  const block = original.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const kit = JSON.parse(block[1]);
  const set = (s, more = {}) => {
    fs.writeFileSync(f, original.replace(block[1], () => JSON.stringify({ ...kit, ...s }, null, 2)));
    for (const [rel, text] of Object.entries(more)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); }
    g(['add', '-A']);
    g(['commit', '-qm', 'settings', '--allow-empty']);
    g(['push', '-q', 'origin', 'HEAD:main']);
    g(['fetch', '-q', 'origin']);
  };
  set(settings, files);
  // no DEVTEAM_* of the runner's, and no proxy of its: a test that wants one names it
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => (!k.startsWith('DEVTEAM_') || /^DEVTEAM_(CGROUP|MEMINFO)$/.test(k)) && !/^(https?_proxy|all_proxy|no_proxy|node_use_env_proxy|node_options)$/i.test(k)));
  env.HOME = path.join(base, 'home');
  fs.mkdirSync(env.HOME);
  env.DEVTEAM_HUB_PORT = '4993';
  env.DEVTEAM_BOX = 'off';
  env.DEVTEAM_ROLE = 'supervisor';
  env.DEVTEAM_TEST = '1';
  // the CLI, without blocking this process, so a file's tests run at once (a spawnSync would hold them in line)
  const dt = (args, more = {}) => new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    c.stdout.on('data', (b) => { stdout += b; });
    c.stderr.on('data', (b) => { stderr += b; });
    const kill = setTimeout(() => c.kill('SIGKILL'), 240000);
    c.on('close', (status) => { clearTimeout(kill); resolve({ status, stdout, stderr }); });
  });
  // one poll: --name n (or every sensor), with the stall on the try it names
  const poll = async (n, { stall = 0, on = 1 } = {}) => {
    const r = await dt(['sensor', 'poll', ...(n ? ['--name', n] : []), '--json'], stall ? { DEVTEAM_TEST_SENSOR_STALL_MS: String(stall), DEVTEAM_TEST_SENSOR_STALL_TRY: String(on) } : {});
    assert.equal(r.status, 0, `sensor poll ${n ?? ''}: ${r.stderr}`);
    return JSON.parse(r.stdout);
  };
  const dir = (n) => path.join(root, 'docs/devteam/run/sensors', n);
  const samples = (n) => cliRead(fs.readFileSync, fs, path.join(dir(n), 'samples.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const state = (n) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir(n), 'state.json'), 'utf8'));
  const logDir = path.join(root, 'docs/devteam/run/log');
  const lines = (n) => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((x) => x.endsWith('.jsonl')).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(logDir, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'observation' && (n == null ? String(o.subject ?? '').startsWith('sensor:') : o.subject === `sensor:${n}`));
  const kinds = (n, kind) => lines(n).filter((o) => o.kind === kind);
  const status = async () => { const r = await dt(['sensor', 'status', '--json']); assert.equal(r.status, 0, `sensor status: ${r.stderr}`); return Object.fromEntries(JSON.parse(r.stdout).map((x) => [x.name, x])); };
  return { root, dt, poll, dir, samples, state, lines, kinds, status, set };
}
