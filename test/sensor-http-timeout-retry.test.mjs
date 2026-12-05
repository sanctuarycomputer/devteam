// A URL check that gets no answer in timeout_s is tried once more after a short pause before it counts
// as a failed check (daily review 2026-12-05: on a box at load 60-130, one 10 s timeout read as down
// gave two fleets 80-89% up while a third fleet's sites read 99.6-100% from the same box). The sample
// records the retry (retried: { error, ms }), so metrics can tell a confirmed timeout, and an answer
// on the second try, from a first-try answer. A real failure (an HTTP error, a refused connection) is
// a failed check at once, tried once.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { bareProject } from './lib/kit.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-http-retry-'));
const servers = [];
after(() => { for (const s of servers) s.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

// a server whose answer the mode file picks: ok, fail (500), hang (never answers) or hang-once (the
// first request hangs, the rest answer ok); each request is a line in the hits file
async function server(name) {
  const port = await freePort();
  const mode = path.join(tmp, `${name}-mode`);
  const hits = path.join(tmp, `${name}-hits`);
  fs.writeFileSync(mode, 'ok');
  fs.writeFileSync(hits, '');
  const file = path.join(tmp, `${name}-server.mjs`);
  fs.writeFileSync(file, `import http from 'node:http'; import fs from 'node:fs';
let n = 0;
http.createServer((req, res) => { n++; fs.appendFileSync(${JSON.stringify(hits)}, req.url + '\\n');
  const m = fs.readFileSync(${JSON.stringify(mode)}, 'utf8').trim();
  if (m === 'fail') { res.writeHead(500); return res.end('boom'); }
  if (m === 'hang' || (m === 'hang-once' && n === 1)) return;
  res.writeHead(200); res.end('ok'); }).listen(${port}, '127.0.0.1', () => fs.writeFileSync(${JSON.stringify(`${file}.up`)}, 'up'));`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(`${file}.up`); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(`${file}.up`), 'the test server is listening');
  return { port, set: (m) => { fs.writeFileSync(mode, m); fs.writeFileSync(hits, ''); }, hits: () => fs.readFileSync(hits, 'utf8').split('\n').filter(Boolean).length };
}

function fixture(name, sensors) {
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
  env.HOME = path.join(base, 'home');
  fs.mkdirSync(env.HOME);
  env.DEVTEAM_HUB_PORT = '4992';
  env.DEVTEAM_BOX = 'off';
  env.DEVTEAM_ROLE = 'supervisor';
  const dt = (args) => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env, encoding: 'utf8', timeout: 300000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
  };
  const samples = (s) => (fs.readFileSync(path.join(root, 'docs/devteam/run/sensors', s, 'samples.jsonl'), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { root, dt, samples };
}

test('no answer in time: tried once more after a pause; an answer then is up, a second timeout is a failed check; the retry is recorded', async () => {
  const S = await server('t');
  const F = fixture('timeouts', { web: { kind: 'http', url: `http://127.0.0.1:${S.port}/up`, timeout_s: 1, down_after: 1 } });
  // the first try hangs, the second answers: up, and the sample says it was retried
  S.set('hang-once');
  let r = F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(r.status, 0, `poll: ${r.stderr}`);
  assert.equal(S.hits(), 2, 'asked twice: the timeout was retried');
  let s = F.samples('web').at(-1);
  assert.equal(s.ok, true, `the second try answered: up (${JSON.stringify(s)})`);
  assert.equal(s.status, 200, 'its status is the second try\'s');
  assert.equal(s.retried?.error, 'no answer in 1s', 'the sample records the first try\'s timeout');
  assert.ok(Number.isInteger(s.retried?.ms) && s.retried.ms >= 900, 'and how long the first try waited');
  assert.deepEqual(JSON.parse(r.stdout).alerts, [], 'no outage');
  // both tries hang: a failed check, recorded as retried
  S.set('hang');
  r = F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(S.hits(), 2, 'asked twice');
  s = F.samples('web').at(-1);
  assert.equal(s.ok, false, 'no answer twice: a failed check');
  assert.equal(s.error, 'no answer in 1s', 'named as the timeout');
  assert.equal(s.retried?.error, 'no answer in 1s', 'recorded as retried');
  assert.match(JSON.parse(r.stdout).alerts[0] ?? '', /web is down: no answer in 1s/, 'down_after 1: down');
});

test('a real failure is a failed check at once: an HTTP error and a refused connection are tried once', async () => {
  const S = await server('f');
  const closed = await freePort();
  const F = fixture('failures', { web: { kind: 'http', url: `http://127.0.0.1:${S.port}/up`, timeout_s: 1, down_after: 1 }, gone: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, timeout_s: 1, down_after: 1 } });
  S.set('fail');
  const t0 = Date.now();
  F.dt(['sensor', 'poll', '--name', 'web', '--json']);
  assert.equal(S.hits(), 1, 'an HTTP 500 is asked once');
  const s = F.samples('web').at(-1);
  assert.equal(s.ok, false, 'a failed check');
  assert.equal(s.error, 'HTTP 500', 'named by its status');
  assert.equal(s.retried, undefined, 'not retried');
  F.dt(['sensor', 'poll', '--name', 'gone', '--json']);
  const g = F.samples('gone').at(-1);
  assert.equal(g.error, 'connection refused', 'a refused connection');
  assert.equal(g.retried, undefined, 'not retried');
  // a sensor test with an answer on the first try is a plain ok
  S.set('ok');
  const t = F.dt(['sensor', 'test', 'web']);
  assert.match(t.stdout, /web: ok \(HTTP 200/, `sensor test: ${t.stderr}`);
  assert.equal(S.hits(), 1, 'asked once');
  assert.ok(Date.now() - t0 < 120000, 'no pause on real failures');
});
