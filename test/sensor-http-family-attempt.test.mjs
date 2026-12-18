// A URL check of a host with addresses of two families gives each address time to connect, not Node's
// 250 ms happy-eyeballs attempt (autoSelectFamily). With a reachable address first and one the box can't
// reach after it (often IPv6), a prober starved for a moment gave the first up at 250 ms, the second
// failed, and an up site read 'connection timed out' in about a second, far inside timeout_s; the retry
// of a timeout failed the same way. No network: a preload answers the lookup of a made-up name with
// 127.0.0.1 (a server here) then an IPv6 documentation address, and holds the thread 600 ms once the
// connect is out, as a loaded box does.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { bareProject } from './lib/kit.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-http-family-'));
const servers = [];
after(() => { for (const s of servers) s.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });

const HOST = 'dual-family.sensor.invalid';

// a server on 127.0.0.1 that answers its own random path 200 (anything else 404); it takes its port itself
async function server() {
  const own = `/up-${crypto.randomBytes(8).toString('hex')}`;
  const file = path.join(tmp, 'server.mjs');
  const up = `${file}.up`;
  fs.writeFileSync(file, `import http from 'node:http'; import fs from 'node:fs';
const s = http.createServer((req, res) => { if (req.url !== ${JSON.stringify(own)}) { res.writeHead(404); return res.end(); } res.writeHead(200); res.end('ok'); });
s.listen(0, '127.0.0.1', () => { fs.writeFileSync(${JSON.stringify(`${up}.tmp`)}, String(s.address().port)); fs.renameSync(${JSON.stringify(`${up}.tmp`)}, ${JSON.stringify(up)}); });`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(up), 'the test server is listening');
  return { port: Number(fs.readFileSync(up, 'utf8')), path: own };
}

// the preload: HOST resolves to 127.0.0.1 then 2001:db8::1, and the thread is held once the connect is out
function preload(stallMs) {
  const file = path.join(tmp, `lookup-${stallMs}.mjs`);
  fs.writeFileSync(file, `import dns from 'node:dns';
const orig = dns.lookup;
dns.lookup = function (host, opts, cb) {
  if (typeof opts === 'function') { cb = opts; opts = {}; }
  if (host !== ${JSON.stringify(HOST)}) return orig.call(this, host, opts, cb);
  const all = [{ address: '127.0.0.1', family: 4 }, { address: '2001:db8::1', family: 6 }];
  process.nextTick(() => {
    if (opts?.all) cb(null, all); else cb(null, all[0].address, all[0].family);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ${stallMs});
  });
};
`);
  return file;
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
  const txt = fs.readFileSync(f, 'utf8');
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
  const samples = (s) => fs.readFileSync(path.join(root, 'docs/devteam/run/sensors', s, 'samples.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { dt, samples };
}
const pathToUrl = (p) => new URL(`file://${p}`).href;

test('a host with a reachable address and an unreachable one of the other family reads up on a starved prober', async () => {
  const S = await server();
  const F = fixture('dual', { web: { kind: 'http', url: `http://${HOST}:${S.port}${S.path}`, timeout_s: 10, down_after: 1 } }, preload(600));
  const r = F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(r.status, 0, `poll: ${r.stderr}`);
  const s = F.samples('web').at(-1);
  assert.equal(s.ok, true, `up: the first address was given time to connect (${JSON.stringify(s)})`);
  assert.equal(s.status, 200, 'the server\'s answer');
  assert.equal(s.retried, undefined, 'answered on the first try');
  assert.deepEqual(JSON.parse(r.stdout).alerts, [], 'no outage');
});
