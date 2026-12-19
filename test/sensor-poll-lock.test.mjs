// A sensor's poll lock is aged against the whole poll (kit-1655). A URL check holds its sensor's poll.lock
// until the slowest check of its poll ends (pollHttp waits for every check before it judges), so a quick
// sensor polled beside one that hangs holds its lock for the hanging one's worst case. A live lock is
// stale only once it is older than the whole poll's budget (sensorPollBudgetMs over every sensor), so a
// manual poll meanwhile skips the quick sensor and one outage writes one down line and one alert; a lock
// whose poll is gone is still stale at once, and a live one past that budget is stale too. No real-clock
// window is asserted: the lock is aged by its mtime, and the hanging check is let go by the test.
// An empty lock is one whose poll has made it and not yet written its pid (kit-1867): it is read as a
// live poll's, so a second poll starting in that gap skips the sensor, and it goes stale at the same age.
// A poll that makes or takes the lock and cannot write its pid removes it before its error goes on, so
// its own empty lock never makes the next poll skip (a preload makes that write fail, as a full disk).
import { describe, test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { scratch, server, fixture } from './lib/sensor-trust-fixture.mjs';

scratch('dt-sensor-poll-lock-');

// A server in this process that holds every request it gets until release() drops their sockets: the
// hanging check ends at once then, with a failure that is no timeout, so it is not tried again.
async function holder() {
  const socks = new Set();
  let got = 0;
  const s = http.createServer((req) => { got++; socks.add(req.socket); });
  s.on('connection', (c) => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  after(() => { for (const c of socks) c.destroy(); s.close(); });
  return { url: `http://127.0.0.1:${s.address().port}/up`, got: () => got, release: () => { for (const c of socks) c.destroy(); } };
}

const until = async (what, ok, ms = 60000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};

// quick answers at once (worst case 2 x 5 + 2 = 12 s, its own stale age 120 s); slowpoke may take
// 2 x 60 + 2 = 122 s, so the whole poll's budget is 182 s
const sensors = (quick, slow) => ({
  quick: { kind: 'http', url: quick, timeout_s: 5, down_after: 1 },
  slowpoke: { kind: 'http', url: slow, timeout_s: 60, down_after: 5 },
});
const age = (file, s) => { const t = new Date(Date.now() - s * 1000); fs.utimesSync(file, t, t); };

describe('sensor-poll-lock', () => {
  test('a manual poll while a quick sensor waits on a hanging one writes no second down and no second alert', async () => {
    const Q = await server('quick');
    const H = await holder();
    Q.set('fail');
    const F = fixture('held', { sensors: sensors(Q.url, H.url) });
    const lock = path.join(F.dir('quick'), 'poll.lock');
    const first = F.dt(['sensor', 'poll', '--json']);
    // the first poll has sampled quick and holds its lock, waiting on slowpoke's check
    await until('the first poll to sample quick while slowpoke hangs', () => H.got() > 0 && fs.existsSync(lock) && fs.existsSync(path.join(F.dir('quick'), 'samples.jsonl')));
    // 150 s: past quick's own worst case and its 120 s floor, inside the whole poll's 182 s
    age(lock, 150);
    const second = await F.dt(['sensor', 'poll', '--name', 'quick', '--json']);
    assert.equal(second.status, 0, `the manual poll: ${second.stderr}`);
    H.release();
    const a = await first;
    assert.equal(a.status, 0, `the first poll: ${a.stderr}`);
    const alerts = [...JSON.parse(a.stdout).alerts, ...JSON.parse(second.stdout).alerts].filter((x) => x.startsWith('quick is down'));
    assert.deepEqual({ downs: F.kinds('quick', 'down').length, alerts: alerts.length }, { downs: 1, alerts: 1 }, `one outage, one down line and one alert (manual poll: ${second.stdout.trim()})`);
  });

  test('a lock whose poll is gone is stale at once', async () => {
    const Q = await server('gone');
    const H = await holder();
    Q.set('fail');
    const F = fixture('gone', { sensors: sensors(Q.url, H.url) });
    // a pid that has exited: the poll that wrote the lock was killed
    const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
    fs.mkdirSync(F.dir('quick'), { recursive: true });
    fs.writeFileSync(path.join(F.dir('quick'), 'poll.lock'), `${dead}\n`);
    const r = await F.poll('quick');
    assert.deepEqual({ alerts: r.alerts.length, downs: F.kinds('quick', 'down').length }, { alerts: 1, downs: 1 }, `a fresh lock of a gone poll is taken at once (${JSON.stringify(r)})`);
  });

  test('a live lock older than the whole poll\'s budget is stale', async () => {
    const Q = await server('old');
    const H = await holder();
    Q.set('fail');
    const F = fixture('old', { sensors: sensors(Q.url, H.url) });
    // a live pid (this test's own), its lock past the 182 s budget: the poll holding it is stuck
    const lock = path.join(F.dir('quick'), 'poll.lock');
    fs.mkdirSync(F.dir('quick'), { recursive: true });
    fs.writeFileSync(lock, `${process.pid}\n`);
    age(lock, 200);
    const r = await F.poll('quick');
    assert.deepEqual({ alerts: r.alerts.length, downs: F.kinds('quick', 'down').length }, { alerts: 1, downs: 1 }, `a live lock past the budget is taken (${JSON.stringify(r)})`);
  });

  // a lock (by default a live one, this test's own pid) at an age, polled by hand: the text output names the
  // skip and any alert
  const skipped = async (name, quickOnly, slowTimeout, ageS, text = `${process.pid}\n`) => {
    const Q = await server(name);
    const H = await holder();
    Q.set('fail');
    const all = sensors(Q.url, H.url);
    const F = fixture(name, { sensors: quickOnly ? { quick: all.quick } : { ...all, slowpoke: { ...all.slowpoke, timeout_s: slowTimeout } } });
    const lock = path.join(F.dir('quick'), 'poll.lock');
    fs.mkdirSync(F.dir('quick'), { recursive: true });
    fs.writeFileSync(lock, text);
    age(lock, ageS);
    const r = await F.dt(['sensor', 'poll', '--name', 'quick']);
    assert.equal(r.status, 0, `sensor poll: ${r.stderr}`);
    return { skipped: /^quick: skipped \(another poll of it is running\)$/m.test(r.stdout), downs: F.kinds('quick', 'down').length, alerts: (r.stdout.match(/^ALERT quick is down/gm) ?? []).length, out: r.stdout.trim() };
  };

  test('a live lock is held at least 2 minutes, though the whole poll\'s budget is shorter', async () => {
    // quick alone: its budget is 12 + 60 = 72 s, the floor 120 s
    const r = await skipped('floor', true, null, 100);
    assert.deepEqual({ skipped: r.skipped, downs: r.downs }, { skipped: true, downs: 0 }, `a 100 s live lock is skipped (${r.out})`);
  });

  test('the whole poll\'s budget comes from the configured sensors', async () => {
    // slowpoke at timeout_s 120: 2 x 120 + 2 + 60 = 302 s
    const r = await skipped('wider', false, 120, 250);
    assert.deepEqual({ skipped: r.skipped, downs: r.downs }, { skipped: true, downs: 0 }, `a 250 s live lock is skipped under a 302 s budget (${r.out})`);
  });

  test('a poll that finds the lock made and its pid not yet written skips the sensor', async () => {
    // the first poll's wx has made the lock and not yet written its pid: the lock is empty and just made
    const r = await skipped('empty', false, 60, 0, '');
    assert.deepEqual({ skipped: r.skipped, downs: r.downs, alerts: r.alerts }, { skipped: true, downs: 0, alerts: 0 }, `an empty, just-made lock is held (${r.out})`);
  });

  test('an empty lock left by a poll killed before it wrote its pid goes stale', async () => {
    // past the 182 s budget, as a live lock would be
    const r = await skipped('emptyold', false, 60, 200, '');
    assert.deepEqual({ skipped: r.skipped, downs: r.downs, alerts: r.alerts }, { skipped: false, downs: 1, alerts: 1 }, `an empty lock past the budget is taken (${r.out})`);
  });

  // a preload for the CLI: every write of poll.lock opens it as asked (wx makes it or fails EEXIST, w truncates
  // it) and then fails with ENOSPC, as on a full disk. writeFileSync itself is replaced: node 22 and 24 write a
  // string without fs.openSync and fs.writeSync
  const NOSPACE = `import fs from 'node:fs';
const whole = fs.writeFileSync;
fs.writeFileSync = function (p, data, o) {
  if (!String(p).endsWith('poll.lock')) return whole.apply(this, arguments);
  fs.closeSync(fs.openSync(p, (o && o.flag) || 'w'));
  const e = new Error('ENOSPC: no space left on device, write'); e.code = 'ENOSPC'; throw e;
};
`;
  // a poll of quick whose pid write fails, then a plain one: the first errors, and the second is not skipped
  const failedWrite = async (name, lockText) => {
    const Q = await server(name);
    const H = await holder();
    Q.set('fail');
    const F = fixture(name, { sensors: sensors(Q.url, H.url) });
    const lock = path.join(F.dir('quick'), 'poll.lock');
    if (lockText != null) { fs.mkdirSync(F.dir('quick'), { recursive: true }); fs.writeFileSync(lock, lockText); }
    const pre = path.join(F.root, '..', 'nospace.mjs');
    fs.writeFileSync(pre, NOSPACE);
    const first = await F.dt(['sensor', 'poll', '--name', 'quick'], { NODE_OPTIONS: `--import ${pathToFileURL(pre).href}` });
    const second = await F.dt(['sensor', 'poll', '--name', 'quick']);
    assert.equal(second.status, 0, `the second poll: ${second.stderr}`);
    return {
      first: { failed: first.status !== 0 && /ENOSPC/.test(first.stderr), skipped: /skipped/.test(first.stdout) },
      second: { skipped: /^quick: skipped/m.test(second.stdout), downs: F.kinds('quick', 'down').length, alerts: (second.stdout.match(/^ALERT quick is down/gm) ?? []).length },
      out: `first: ${first.status} ${first.stdout.trim()} ${first.stderr.trim().split('\n')[0]}; second: ${second.stdout.trim()}`,
    };
  };
  const wanted = { first: { failed: true, skipped: false }, second: { skipped: false, downs: 1, alerts: 1 } };

  test('a poll that makes the lock and cannot write its pid removes it, so the next poll is not skipped', async () => {
    const r = await failedWrite('nospace', null);
    assert.deepEqual({ first: r.first, second: r.second }, wanted, r.out);
  });

  test('a poll that takes a dead poll\'s lock and cannot write its pid removes it, so the next poll is not skipped', async () => {
    // an exited pid's lock: the first poll truncates it to write its own, and that write fails
    const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
    const r = await failedWrite('nospacetake', `${dead}\n`);
    assert.deepEqual({ first: r.first, second: r.second }, wanted, r.out);
  });
});
