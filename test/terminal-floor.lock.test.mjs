import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './lib/kit.mjs';
import { keysBody, keysTo, pause, termFixture, tokenOf } from './lib/terminal-server-fixture.mjs';
import { HELD_FLOOR, SCREEN, holdLock, lockFile, plain, send, sendAsync, setReadable, sup } from './lib/kit-1205-terminal-floor.mjs';
import { cliRead } from './lib/cli-source.mjs';

process.env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';

const deadPid = () => spawnSync('true').pid;
test('terminal A7b: a kit write waits for a key post, and a key post for a kit write', async () => {
  const T = termFixture('floor-a7b-lock');
  after(() => T.done());
  const s = sup(T, SCREEN.typing);
  setReadable(T, s.pane);
  // the dashboard's sends take 1.5 s, holding the lock that long
  write(path.join(T.F.base, 'tmux-delay.json'), JSON.stringify({ 'send-keys': 1500 }));
  const { port } = await T.dashboard();
  const tok = await tokenOf(T, port);
  const posted = keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 1, { data: '61' }));
  await pause(500);
  const t0 = Date.now();
  const r = await sendAsync(T, 'kit line');
  const p = await posted;
  assert.equal(p.status, 200, p.text);
  assert.equal(plain(await s.quiet()), 'a', 'the kit line never went in beside the owner\'s key');
  assert.ok(Date.now() - t0 >= 700, `the kit write waited for the key post (${Date.now() - t0} ms)`);
  assert.match(`${r.err}\n${r.out}`, HELD_FLOOR, 'and then found the owner\'s floor');
  // a key post waits 2 s for a lock a kit writer holds, then 503, nothing typed, its seq still free
  fs.rmSync(path.join(T.F.base, 'tmux-delay.json'));
  const f = holdLock(T, s.pane, process.pid);
  const t1 = Date.now();
  const busy = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 2, { data: '62' }));
  assert.equal(busy.status, 503, busy.text);
  assert.ok(Date.now() - t1 >= 1900, `it waited the 2 s (${Date.now() - t1} ms)`);
  assert.equal(plain(await s.quiet()), 'a', 'nothing typed');
  fs.rmSync(f);
  const again = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 2, { data: '62' }));
  assert.equal(again.status, 200, again.text);
  assert.equal(again.json.taken, true, 'the refused seq was free');
  assert.equal(plain(await s.quiet()), 'ab');
});

test("terminal A7b: nested writers on one chain don't deadlock (typeInto, flushHeld, typeNow)", async () => {
  const T = termFixture('floor-a7b-nested');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  s.holdByHand('held before', 1000);
  const t0 = Date.now();
  const r = send(T, 'after it');
  assert.equal(r.status, 0, r.err);
  await until(() => s.bytes().includes('after it'), 'both lines');
  assert.ok(Date.now() - t0 < 5000, `no wait on its own lock (${Date.now() - t0} ms)`);
  assert.equal(plain(await s.quiet()), 'held before\rafter it\r');
});

test('terminal A7b: a dead holder is taken over at once, a stale one at 60 s, a live one never', async () => {
  const T = termFixture('floor-a7b-takeover');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  // a live holder, fresh: the kit writer holds its line after 10 s, nothing typed, the lock left alone
  const f = holdLock(T, s.pane, process.pid);
  const t0 = Date.now();
  const r = send(T, 'behind a live holder');
  assert.equal(r.status, 0, r.err);
  assert.equal(plain(await s.quiet()), '', 'nothing typed past a live holder');
  assert.ok(Date.now() - t0 >= 9500, `it waited the 10 s (${Date.now() - t0} ms)`);
  assert.match(`${r.err}\n${r.out}`, /recorded and held: [^\n]*another writer/);
  assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8')).pid, process.pid, 'the holder\'s lock is still its own');
  s.clearHeld();
  // a dead holder: taken at once
  holdLock(T, s.pane, deadPid());
  let t = Date.now();
  assert.equal(send(T, 'past a dead holder').status, 0);
  await until(() => s.bytes().includes('past a dead holder'), 'typed');
  assert.ok(Date.now() - t < 3000, `at once (${Date.now() - t} ms)`);
  // a live holder whose stamp is 61 s old: taken at once
  holdLock(T, s.pane, process.pid, 61000);
  t = Date.now();
  assert.equal(send(T, 'past a stale holder').status, 0);
  await until(() => s.bytes().includes('past a stale holder'), 'typed');
  assert.ok(Date.now() - t < 3000, `at once (${Date.now() - t} ms)`);
  assert.ok(!fs.existsSync(f), 'each writer removes its own lock when it is done');
});

// A tmux in front of the fixture's: the owner's-floor read (a display naming @devteam-owner-floor)
// waits the ms in FLOOR_READ_DELAY_MS, inside the writer's hold and before its first stamp.
const FLOOR_READ_SLOW = `#!${process.execPath}
const { spawnSync } = require('child_process');
const args = process.argv.slice(2);
const ms = Number(process.env.FLOOR_READ_DELAY_MS || 0);
if (ms && args.includes('display') && args.some((a) => a.includes('@devteam-owner-floor'))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const r = spawnSync(process.env.FLOOR_NEXT_TMUX, args, { stdio: 'inherit' });
process.exit(r.status ?? 1);
`;
test('terminal A7b: a holder whose lock was taken over lets go of nothing: the new holder keeps its lock', async () => {
  const T = termFixture('floor-a7b-release-own');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const slowDir = path.join(T.F.base, 'slow-floor-read');
  write(path.join(slowDir, 'tmux'), FLOOR_READ_SLOW);
  fs.chmodSync(path.join(slowDir, 'tmux'), 0o755);
  const slow = (ms) => ({ PATH: `${slowDir}${path.delimiter}${T.env.PATH}`, FLOOR_NEXT_TMUX: T.wrapper, FLOOR_READ_DELAY_MS: String(ms) });
  const f = lockFile(T, s.pane);
  const pidOf = () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8')).pid; } catch { return null; } };
  // the old holder: it takes the lock, then reads the floor for 6 s, stamping nothing meanwhile
  let oldDone = false;
  const old = sendAsync(T, 'the old holder', slow(6000)).then((r) => { oldDone = true; return r; });
  const oldPid = await until(pidOf, 'the old holder\'s lock');
  // its stamp gone stale while it holds
  const stale = new Date(Date.now() - 61000);
  fs.utimesSync(f, stale, stale);
  // the new holder takes it over, and holds it through its own 10 s floor read
  const next = sendAsync(T, 'the new holder', slow(10000));
  const newPid = await until(() => { const p = pidOf(); return p && p !== oldPid ? p : null; }, 'the takeover');
  assert.ok(!oldDone && !s.bytes().includes('the old holder'), 'taken over while the old holder still held it, before it typed');
  const o = await old;
  assert.equal(o.status, 0, o.err);
  assert.ok(s.bytes().includes('the old holder'), 'the old holder wrote its line');
  assert.equal(pidOf(), newPid, 'the old holder let go of nothing: the new holder\'s lock is still there');
  const n = await next;
  assert.equal(n.status, 0, n.err);
  assert.ok(!fs.existsSync(f), 'and the new holder removed its own lock when it was done');
});
