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
import crypto from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { bareProject } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-http-retry-'));
const servers = [];
after(() => { for (const s of servers) s.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

// a server whose answer the mode file picks: ok, fail (500), hang (never answers) or hang-once (the
// first request hangs, the rest answer ok); each request is a line in the hits file.
// Only the sensor's requests count: they ask the server's own path, a random one (url), and anything
// else that reaches its port is answered 404 at once and kept apart (foreign). In CI other test files
// run beside this one on the same runner, and a process of theirs can reach this port (a stale URL, or
// a port it was handed as free); its requests read as the sensor's tries (kit-1436: 7 !== 2). The
// server takes its port itself (listen on 0), so no other process is handed it between a check and
// the listen.
async function server(name) {
  const own = `/up-${crypto.randomBytes(8).toString('hex')}`;
  const mode = path.join(tmp, `${name}-mode`);
  const hits = path.join(tmp, `${name}-hits`);
  const foreign = path.join(tmp, `${name}-foreign`);
  fs.writeFileSync(mode, 'ok');
  fs.writeFileSync(hits, '');
  fs.writeFileSync(foreign, '');
  const file = path.join(tmp, `${name}-server.mjs`);
  const up = `${file}.up`;
  fs.writeFileSync(file, `import http from 'node:http'; import fs from 'node:fs';
let n = 0;
const s = http.createServer((req, res) => {
  if (req.url !== ${JSON.stringify(own)}) { fs.appendFileSync(${JSON.stringify(foreign)}, Date.now() + ' ' + req.method + ' ' + req.url + ' ' + JSON.stringify(req.headers['user-agent'] ?? '') + '\\n'); res.writeHead(404); return res.end(); }
  n++; fs.appendFileSync(${JSON.stringify(hits)}, Date.now() + ' ' + req.url + '\\n');
  const m = fs.readFileSync(${JSON.stringify(mode)}, 'utf8').trim();
  if (m === 'fail') { res.writeHead(500); return res.end('boom'); }
  if (m === 'hang' || (m === 'hang-once' && n === 1)) return;
  res.writeHead(200); res.end('ok'); });
s.listen(0, '127.0.0.1', () => { fs.writeFileSync(${JSON.stringify(`${up}.tmp`)}, String(s.address().port)); fs.renameSync(${JSON.stringify(`${up}.tmp`)}, ${JSON.stringify(up)}); });`);
  const s = spawn(process.execPath, [file], { stdio: 'ignore' });
  servers.push(s);
  for (let i = 0; i < 200 && !fs.existsSync(up); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(fs.existsSync(up), 'the test server is listening');
  const port = Number(cliRead(fs.readFileSync, fs, up, 'utf8'));
  const at = () => cliRead(fs.readFileSync, fs, hits, 'utf8').split('\n').filter(Boolean).map((l) => Number(l.split(' ')[0]));
  // hang-once counts from the server's start: set() starts a new one only for the hits, so a test that
  // needs hang-once again restarts the count by asking a server of its own
  return { port, url: `http://127.0.0.1:${port}${own}`, set: (m) => { fs.writeFileSync(mode, m); fs.writeFileSync(hits, ''); }, hits: () => at().length, at, foreign: () => cliRead(fs.readFileSync, fs, foreign, 'utf8') };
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
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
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
  const samples = (s) => (cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/run/sensors', s, 'samples.jsonl'), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { root, dt, samples };
}

test('no answer in time: tried once more after a pause; an answer then is up, a second timeout is a failed check; the retry is recorded', async () => {
  const S = await server('t');
  const F = fixture('timeouts', { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } });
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
  // the second try comes after the first's timeout (1 s from the client's start, so a little less from
  // the server's arrival) and the 2 s pause: at least the pause apart; with no pause, about 1 s
  const [a, b] = S.at();
  assert.ok(b - a >= 2000, `the pause: the second try ${b - a} ms after the first, at least the 2 s pause`);
  assert.ok(b - a < 10000, `and not much more (${b - a} ms)`);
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
  const F = fixture('failures', { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 }, gone: { kind: 'http', url: `http://127.0.0.1:${closed}/up`, timeout_s: 1, down_after: 1 } });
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

test('httpTimedOut: the abort timer and undici\'s connect timeout are timeouts; nothing else is', () => {
  const SRC = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const line = SRC.split('\n').find((l) => l.startsWith('const httpTimedOut = '));
  assert.ok(line, 'devteam.mjs declares httpTimedOut on one line');
  const f = vm.runInContext(`${line}\nhttpTimedOut`, vm.createContext({}));
  assert.equal(f(Object.assign(new Error('x'), { name: 'TimeoutError' })), true, 'AbortSignal.timeout\'s TimeoutError');
  assert.equal(f(Object.assign(new TypeError('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })), true, 'undici\'s connect timeout');
  for (const code of ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'CERT_HAS_EXPIRED', 'UND_ERR_SOCKET']) assert.equal(f(Object.assign(new TypeError('fetch failed'), { cause: { code } })), false, `${code} is a real failure`);
  assert.equal(f(Object.assign(new Error('x'), { name: 'AbortError' })), false, 'an abort that is not the timer');
  assert.equal(f(null), false, 'nothing');
});

test('sensorPollWorstS and the poll limit: a URL check counts both tries, so a long timeout_s still fits', () => {
  const SRC = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8');
  const lines = ['const HTTP_RETRY_PAUSE_MS = ', 'const sensorPollWorstS = ', 'const sensorPollBudgetMs = '].map((p) => SRC.split('\n').find((l) => l.startsWith(p)));
  assert.ok(lines.every(Boolean), 'devteam.mjs declares each on one line');
  const { worst, budget } = vm.runInContext(`${lines.join('\n')}\n({ worst: sensorPollWorstS, budget: sensorPollBudgetMs })`, vm.createContext({}));
  assert.equal(worst({ kind: 'http', timeout_s: 31 }), 64, 'two tries of 31 s and the 2 s pause');
  assert.equal(worst({ kind: 'probe', probe_timeout_s: 45 }), 45, 'a probe: its own timeout');
  // at 59 s and up one try's limit (timeout_s + 60) no longer covers two: the doubling is what keeps the poll alive
  for (const t of [59, 60, 90]) {
    const b = budget([{ kind: 'http', timeout_s: t }]);
    assert.ok(b >= (2 * t + 2) * 1000 + 60000, `timeout_s ${t}: ${b} ms covers both tries and the minute`);
    assert.ok(b > (t + 60) * 1000, `timeout_s ${t}: more than one try's limit`);
  }
  assert.equal(budget([{ kind: 'probe', probe_timeout_s: 60 }, { kind: 'http', timeout_s: 10 }]), 120000, 'the slowest, not the sum: they run in parallel');
  assert.equal(budget([{ kind: 'stream' }]), 60000, 'no probe or URL check: the minute alone');
  for (const t of [1.2, 1.3, 33.1, 33.4]) assert.ok(Number.isInteger(budget([{ kind: 'http', timeout_s: t }])), `timeout_s ${t}: whole ms, as spawnSync needs`);
});

test('sensor test says when its answer came on a second try', async () => {
  const S = await server('st');
  const F = fixture('sensor-test', { web: { kind: 'http', url: S.url, timeout_s: 1 } });
  S.set('hang-once');
  const t = F.dt(['sensor', 'test', 'web']);
  assert.equal(t.status, 0, `sensor test: ${t.stderr}`);
  assert.match(t.stdout, /web: ok \(HTTP 200, [^)]*\), on a second try \(the first: no answer in 1s\)/, 'the line names the second try and the first one\'s timeout');
});

test('wait\'s poll limit counts a URL check\'s two tries: a hung check with timeout_s 31 still reports its outage', async () => {
  // 2 x 31 s + 2 s = 64 s, past the old limit (the slowest probe's timeout, 60 s by default, + 60 s
  // with probes; with URL checks alone, 60 s), which killed the poll: no sample, no alert
  const S = await server('w');
  const F = fixture('wait-budget', { web: { kind: 'http', url: S.url, timeout_s: 31, down_after: 1 } });
  S.set('hang');
  // a neighbour, as in CI (kit-1436): another process asks this port three times, started just before
  // wait, so before or while it polls. The server answers it at once and its requests are not the
  // sensor's tries. No clock: wait's own poll (64 s) is the neighbour's time for three local requests;
  // the neighbour is ended once wait returns (never waited on, so a server that stopped answering
  // other paths fails below by name, not as a file that hangs), then what the server heard is read.
  const paths = ['/', '/up', '/instances.json'];
  const neighbour = spawn(process.execPath, ['--input-type=module', '-e', `for (const p of ${JSON.stringify(paths)}) await fetch('http://127.0.0.1:${S.port}' + p).catch(() => {});`], { stdio: 'ignore' });
  servers.push(neighbour);
  const r = F.dt(['wait', '--minutes', '3']);
  assert.doesNotMatch(r.stderr, /sensor poll took over/, 'the poll was not killed');
  neighbour.kill('SIGKILL');
  const heard = S.foreign();
  for (const p of paths) assert.match(heard, new RegExp(` GET ${p.replace('.', '\\.')} `), `the neighbour's ${p} reached the server and was kept apart (${heard})`);
  assert.equal(S.hits(), 2, `both tries were made, and only they count (${r.stdout}${r.stderr}; not counted: ${heard})`);
  assert.match(`${r.stdout}`, /web is down: no answer in 31s/, `wait reports the outage (${r.stdout.slice(0, 600)}${r.stderr.slice(0, 600)})`);
  assert.equal(F.samples('web').length, 1, 'its sample was saved');
});
