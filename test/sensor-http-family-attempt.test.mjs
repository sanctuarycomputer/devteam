// A URL check of a host with several addresses (happy eyeballs, autoSelectFamily). Node gives each address
// 250 ms before it tries the next. With a reachable address first and one the box can't reach after it
// (often IPv6; Node 26's undici names it a connect timeout), a prober starved for a moment gave the first up at 250 ms, the second failed, and an up site
// read 'connection timed out' in about a second, far inside timeout_s. Such a try is now tried again, and
// the second try gives each address longer. The first try keeps Node's default, so a host whose first
// address is dead still answers fast. No network: a preload answers the lookup of a made-up name with
// addresses here, and can hold the thread once the connect is out, as a loaded box does.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { bareProject } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-http-family-'));
const servers = [];
const held = [];
after(() => { for (const c of held) c.destroy(); for (const s of servers) s.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });

const HOST = 'dual-family.sensor.invalid';
// Node 18 has happy eyeballs off (autoSelectFamily): one address at a time, no per-address timer to test
const noHappyEyeballs = !net.getDefaultAutoSelectFamily?.() && 'happy eyeballs (autoSelectFamily) is off in this Node';

// a server on 127.0.0.1 that answers its own random path 200 (anything else 404); it takes its port itself
async function server(name) {
  const own = `/up-${crypto.randomBytes(8).toString('hex')}`;
  const file = path.join(tmp, `${name}-server.mjs`);
  const up = `${file}.up`;
  fs.writeFileSync(file, `import http from 'node:http'; import fs from 'node:fs';
const s = http.createServer((req, res) => { if (req.url !== ${JSON.stringify(own)}) { res.writeHead(404); return res.end(); } res.writeHead(200); res.end('ok'); });
s.listen(0, '127.0.0.1', () => { fs.writeFileSync(${JSON.stringify(`${up}.tmp`)}, String(s.address().port)); fs.renameSync(${JSON.stringify(`${up}.tmp`)}, ${JSON.stringify(up)}); });`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(up), 'the test server is listening');
  return { port: Number(cliRead(fs.readFileSync, fs, up, 'utf8')), path: own };
}

// the preload: HOST resolves to these addresses, in order; with stallMs the thread is held once the connect
// is out. Each connect to HOST appends the per-address time it starts with (net's default, read as the
// connect starts) to the attempts file, after a first line with the process's own default.
function preload(name, addresses, stallMs) {
  const file = path.join(tmp, `${name}-lookup.mjs`);
  const attempts = path.join(tmp, `${name}-attempts`);
  fs.writeFileSync(file, `import dns from 'node:dns'; import net from 'node:net'; import fs from 'node:fs';
fs.appendFileSync(${JSON.stringify(attempts)}, 'default ' + net.getDefaultAutoSelectFamilyAttemptTimeout() + '\\n');
const connect = net.connect;
net.connect = function (...a) {
  if (a[0]?.host === ${JSON.stringify(HOST)}) fs.appendFileSync(${JSON.stringify(attempts)}, 'connect ' + net.getDefaultAutoSelectFamilyAttemptTimeout() + '\\n');
  return connect.apply(this, a);
};
const orig = dns.lookup;
dns.lookup = function (host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  if (host !== ${JSON.stringify(HOST)}) return orig.call(this, host, opts, cb);
  const all = ${JSON.stringify(addresses)};
  process.nextTick(() => {
    if (opts?.all) cb(null, all); else cb(null, all[0].address, all[0].family);
    if (${stallMs} > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${stallMs});
  });
};
`);
  const read = () => {
    const lines = cliRead(fs.readFileSync, fs, attempts, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
    return { def: Number(lines.find((l) => l[0] === 'default')?.[1]), connects: lines.filter((l) => l[0] === 'connect').map((l) => Number(l[1])) };
  };
  return { file, read };
}

// a dead address on this box: a listener on 127.0.0.2 at port, stopped, its accept queue full, so a
// connect to it gets no answer (Linux routes all of 127/8 to loopback)
async function deadAddress(port) {
  const file = path.join(tmp, 'dead.cjs');
  fs.writeFileSync(file, `require('node:net').createServer(() => {}).listen({ port: ${port}, host: '127.0.0.2', backlog: 1 }, () => process.stdout.write('up'));`);
  const c = spawn(process.execPath, [file], { stdio: ['ignore', 'pipe', 'ignore'] });
  servers.push(c);
  await new Promise((r, j) => { c.stdout.once('data', r); c.once('exit', () => j(new Error('the dead listener did not start'))); });
  process.kill(c.pid, 'SIGSTOP');
  for (let i = 0; i < 20; i++) {
    const connected = await new Promise((r) => { const s = net.connect({ host: '127.0.0.2', port, autoSelectFamily: false }); held.push(s); s.on('error', () => {}); const t = setTimeout(() => r(false), 500); s.once('connect', () => { clearTimeout(t); r(true); }); });
    if (!connected) return;
  }
  assert.fail('the dead listener\'s queue never filled');
}

function fixture(name, sensors, nodeOptions) {
  const base = path.join(tmp, name);
  fs.mkdirSync(base);
  const root = bareProject(base, 'app');
  const origin = path.join(base, 'origin.git');
  const g = (args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin]);
  const f = path.join(root, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  j.sensors = sensors;
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  g(['add', '-A']);
  g(['commit', '-qm', 'init']);
  g(['push', '-q', 'origin', 'main']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') || /^DEVTEAM_(TEST_.*|CGROUP|MEMINFO)$/.test(k)));
  // no proxy: the check must go to the made-up host's addresses itself
  for (const k of ['http_proxy', 'HTTP_PROXY', 'https_proxy', 'HTTPS_PROXY', 'NODE_USE_ENV_PROXY']) delete env[k];
  env.HOME = path.join(base, 'home');
  fs.mkdirSync(env.HOME);
  env.DEVTEAM_HUB_PORT = '4992';
  env.DEVTEAM_BOX = 'off';
  env.DEVTEAM_ROLE = 'supervisor';
  const dt = (args) => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, NODE_OPTIONS: `${env.NODE_OPTIONS ?? ''} --import ${pathToUrl(nodeOptions)}`.trim() }, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const samples = (s) => cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/run/sensors', s, 'samples.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { dt, samples };
}
const pathToUrl = (p) => new URL(`file://${p}`).href;

test('a reachable address first and one of the other family that fails at once, on a starved prober: tried again with longer per address, up', { skip: noHappyEyeballs }, async () => {
  const S = await server('starved');
  // ::1 at the server's port fails at once on any machine: nothing listens there (refused), or there is no IPv6 loopback
  const P = preload('starved', [{ address: '127.0.0.1', family: 4 }, { address: '::1', family: 6 }], 600);
  const F = fixture('starved', { web: { kind: 'http', url: `http://${HOST}:${S.port}${S.path}`, timeout_s: 10, down_after: 1 } }, P.file);
  const r = F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(r.status, 0, `poll: ${r.stderr}`);
  const s = F.samples('web').at(-1);
  assert.equal(s.ok, true, `up: the second try gave the first address time to connect (${JSON.stringify(s)})`);
  assert.equal(s.status, 200, 'the server\'s answer');
  assert.equal(s.retried?.error, 'connection timed out', 'the first try, at Node\'s default, is recorded as retried');
  assert.ok(s.retried.ms < 5000, `and it failed well inside timeout_s (${s.retried.ms} ms)`);
  assert.equal(s.familyTimedOut, undefined, 'no internal flag in the sample');
  assert.deepEqual(JSON.parse(r.stdout).alerts, [], 'no outage');
  // the per-address time each try started with: Node's own on the first, the raised one (2.5 s, under half
  // of timeout_s) on the retry alone
  const a = P.read();
  assert.deepEqual(a.connects, [a.def, 2500], `the first try at Node's default (${a.def} ms), the retry at 2500 ms`);
});

test('a dead first address and a live second: the first try keeps Node\'s default, fast and not retried', { skip: noHappyEyeballs || (process.platform !== 'linux' && 'needs 127.0.0.2 on loopback') }, async () => {
  const S = await server('dead');
  await deadAddress(S.port);
  const P = preload('dead', [{ address: '127.0.0.2', family: 4 }, { address: '127.0.0.1', family: 4 }], 0);
  const F = fixture('dead', { web: { kind: 'http', url: `http://${HOST}:${S.port}${S.path}`, timeout_s: 10, down_after: 1 } }, P.file);
  const r = F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(r.status, 0, `poll: ${r.stderr}`);
  const s = F.samples('web').at(-1);
  assert.equal(s.ok, true, `up (${JSON.stringify(s)})`);
  assert.equal(s.retried, undefined, 'answered on the first try');
  assert.ok(s.ms < 2000, `the dead address was left after Node's default, not a longer wait (${s.ms} ms)`);
  const a = P.read();
  assert.deepEqual(a.connects, [a.def], `one try, at Node's default (${a.def} ms)`);
});
