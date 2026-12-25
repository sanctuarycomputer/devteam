// probeHello always settles (kit-1390). The hub asks every port of its block /api/hello, and every
// reader of /instances.json shares that one scan, so an answer that never settled held the list until
// the hub restarted. Each bad answer is put on a scanned port of a real standalone hub, a good instance
// beside it; then probeHello alone, cut from the source, with its deadline fired by hand.
// Ports: hubs +2..+4; their scan block +50..+74 (a bad and a good answer each, +50..+55).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PORTS, kit } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-probehello-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Every wait here goes through this: it fails by name once ms have passed.
const within = (ms, p, what) => {
  let timer;
  return Promise.race([p, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`no ${what} after ${ms} ms`)), ms); })]).finally(() => clearTimeout(timer));
};

const GOOD = { devteam: 1, root: '/good/instance', name: 'good' };
const good = (q, s) => s.end(JSON.stringify(GOOD));
const drip = (q, s) => { s.write('{'); const i = setInterval(() => s.write(' '), 50); s.on('close', () => clearInterval(i)); };
const BAD = {
  'over 64 KB': (q, s) => s.end('x'.repeat(200000)),
  'cut off midway': (q, s) => { s.writeHead(200, { 'content-length': '100' }); s.write('{'); setTimeout(() => s.socket?.destroy(), 50); },
  'still dripping': drip,
};

// A stand-in on a port (0: any free one): { port, asked() }, gone with the test.
async function serve(t, answer, port = 0) {
  let n = 0;
  const srv = http.createServer((q, s) => { n++; answer(q, s); });
  await within(10000, new Promise((r, no) => { srv.once('error', no); srv.listen(port, '127.0.0.1', r); }), `listen on ${port}`);
  t.after(() => { srv.close(); srv.closeAllConnections(); });
  return { port: srv.address().port, asked: () => n };
}

function instances(port) {
  let r;
  const answer = new Promise((resolve, reject) => {
    r = http.get({ host: '127.0.0.1', port, path: '/instances.json', agent: false, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
      res.on('error', reject);
    });
    r.on('error', reject);
  });
  return within(15000, answer, 'answer from /instances.json').finally(() => r.destroy());
}

// Ends the hub's group if this process dies first (as test/box-memory-recorder.test.mjs's startHub).
const HUB_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
// The kit as the box image has it: a copy in no repo.
const imageKit = path.join(scratch, 'kit');
fs.cpSync(kit, imageKit, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
async function startHub(t, port, base) {
  for (const p of [port, base, base + 24]) assert.ok(p >= 20000 && p < 32700, `${p} is in the tests' own ports, never the machine's 4320-4345`);
  const home = path.join(scratch, `home-${port}`);
  fs.mkdirSync(home);
  const nowhere = path.join(scratch, 'no-such-machine');
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_PORT_BASE: String(base), DEVTEAM_BOX_HEALTH: 'off', DEVTEAM_PROC: nowhere, DEVTEAM_CGROUP: nowhere, DEVTEAM_MEMINFO: nowhere };
  const p = spawn(process.execPath, [path.join(imageKit, 'scripts', 'devteam.mjs'), 'hub'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  const gone = new Promise((r) => p.once('exit', r));
  t.after(async () => {
    try { process.kill(-p.pid, 'SIGKILL'); } catch {}
    await within(10000, gone, 'exit of the hub');
    w.kill('SIGKILL');
  });
  let out = '';
  const up = new Promise((resolve, reject) => {
    for (const s of [p.stdout, p.stderr]) s.on('data', (b) => { out += b; if (out.includes(`hub on http://127.0.0.1:${port}`)) resolve(); });
    p.once('error', reject);
    p.once('exit', (c) => reject(new Error(`the hub exited ${c}: ${out}`)));
  });
  await within(60000, up, `"hub on" from the hub on ${port}`);
}

Object.entries(BAD).forEach(([name, answer], i) => {
  test(`the hub's list answers, with the good instance, beside an answer ${name}`, async (t) => {
    const port = PORTS + 2 + i, base = PORTS + 50;
    const bad = await serve(t, answer, base + 2 * i);
    const { port: goodPort } = await serve(t, good, base + 2 * i + 1);
    await startHub(t, port, base);
    // a loaded machine can miss the good instance's 300 ms in one scan, so later scans count too; but
    // every ask must be answered
    const end = Date.now() + 40000;
    for (;;) {
      const r = await instances(port);
      assert.equal(r.status, 200);
      const list = JSON.parse(r.body).instances;
      assert.ok(!list.some((x) => x.port === bad.port), 'the bad answer is no instance');
      if (bad.asked() && list.some((x) => x.port === goodPort && x.root === GOOD.root)) break;
      assert.ok(Date.now() < end, `the good instance is listed (asked the bad one ${bad.asked()} times): ${r.body}`);
      await sleep(500);
    }
  });
});

// probeHello alone, its 60 s idle timeout out of the way: what it settled with, each time it did, and
// its deadline, which only fire() ends.
function probe(port) {
  const at = src.indexOf('function probeHello(');
  const end = src.indexOf('\n}\n', at);
  assert.ok(at >= 0 && end > at, 'probeHello is in devteam.mjs');
  const settled = [];
  const timers = [];
  let heard, closed;
  const answering = new Promise((r) => { heard = r; });
  const over = new Promise((r) => { closed = r; });
  const get = (o, cb) => http.get({ ...o, agent: false }, (res) => { res.once('data', heard); cb(res); }).once('close', closed);
  class Counted extends Promise {
    constructor(run) { super((resolve, reject) => run((v) => { settled.push(v); resolve(v); }, reject)); }
    static get [Symbol.species]() { return Promise; }
  }
  const set = (f, ms) => { const x = { f, ms, cleared: false }; timers.push(x); return x; };
  const clear = (x) => { if (x) x.cleared = true; };
  const probeHello = new Function('http', 'Promise', 'setTimeout', 'clearTimeout', `${src.slice(at, end + 2)}\nreturn probeHello;`)({ get }, Counted, set, clear);
  const answer = probeHello(port, 60000);
  return { answer, answering, over, settled, timers, fire: () => timers.forEach((x) => { if (!x.cleared) x.f(); }) };
}
// the answer, once the request has closed and whatever it still had to say is said
async function outcome(x) {
  const v = await within(10000, x.answer, 'answer from probeHello');
  await within(10000, x.over, 'close of its request');
  await sleep(20);
  return v;
}

for (const name of ['over 64 KB', 'cut off midway']) {
  test(`probeHello resolves null, once, for an answer ${name}`, async (t) => {
    const x = probe((await serve(t, BAD[name])).port);
    assert.equal(await outcome(x), null);
    assert.deepEqual(x.settled, [null], 'settled once');
    assert.ok(x.timers.every((d) => d.cleared), 'its deadline is cleared');
  });
}

test('probeHello resolves null, once, for an answer still dripping at its deadline, and hangs up', async (t) => {
  const x = probe((await serve(t, drip)).port);
  await within(10000, x.answering, 'first byte of the answer');
  assert.deepEqual(x.settled, [], 'not before the deadline');
  assert.equal(x.timers.length, 1, 'one deadline');
  x.fire();
  assert.equal(await outcome(x), null);
  assert.deepEqual(x.settled, [null], 'settled once');
});

test('probeHello still resolves a good answer, once, whole or in pieces, and leaves no deadline behind', async (t) => {
  const text = JSON.stringify(GOOD);
  const pieces = (q, s) => { s.write(text.slice(0, 9)); setTimeout(() => s.end(text.slice(9)), 100); };
  // 64 KB exactly is not past it
  const full = (q, s) => s.end(text.padEnd(65536));
  for (const answer of [good, pieces, full]) {
    const x = probe((await serve(t, answer)).port);
    assert.deepEqual(await outcome(x), GOOD);
    assert.deepEqual(x.settled, [GOOD], 'settled once');
    assert.deepEqual(x.timers.map((d) => [d.ms, d.cleared]), [[180000, true]], 'a deadline of three times the idle timeout, cleared');
  }
  for (const answer of [(q, s) => s.end('{}'), (q, s) => s.end('no json'), (q, s) => { s.statusCode = 500; s.end(text); }]) {
    assert.equal(await outcome(probe((await serve(t, answer)).port)), null, 'what is no dashboard is still null');
  }
});
