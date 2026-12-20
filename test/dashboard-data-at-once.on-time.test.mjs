// dashboard-data-at-once (kit-1211): a moving log whose builds keep up (test 3 part 1, on a halved clock), and a late build on a quiet log that is on time (test 4 part 1); and kit-1847's three tests, a read while an owner action's answer is held back
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './lib/kit.mjs';
import { PROBE, sleep, until, data, from, generated } from './lib/kit-1211-data-at-once.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('data-at-once');
const files = { probe: path.join(F.base, 'probe.mjs'), builds: path.join(F.base, 'builds.txt'), sleep: path.join(F.base, 'sleep.txt'), fail: path.join(F.base, 'fail') };
write(files.probe, PROBE);
write(files.builds, '');
write(files.sleep, '2000');
const env = F.env({
  DEVTEAM_HUB_PORT: String(PORTS), DEVTEAM_PORT_BASE: String(PORTS + 1),
  CLAUDE_CONFIG_DIR: path.join(F.base, 'claude'), CODEX_HOME: path.join(F.base, 'codex'),
  // stale after 5 s, so the restart below sees a kept build marked stale without a long wait
  DEVTEAM_DATA_WAIT_MS: '5000',
  // a build over 1 s is a slow project's (the kit's 5 s); builds here sleep 2 s or more
  DEVTEAM_DATA_QUICK_MS: '1000',
  // a finished build served again for 1 s (the kit's 20 s): the idle poll below outlives it
  DEVTEAM_DATA_REUSE_MS: '1000',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(files.probe).href}`].filter(Boolean).join(' '),
  ZA_BUILDS: files.builds, ZA_SLEEP: files.sleep, ZA_FAIL: files.fail,
});
for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'TMUX', 'TMUX_PANE']) delete env[k];
const logDir = path.join(F.old, 'docs/devteam/run/log');
let running = null;
after(async () => { await running?.stop(); F.done(); });

const setSleep = (ms) => fs.writeFileSync(files.sleep, String(ms));
// A build killed with its dashboard never says it ended (SIGKILL: no exit hook runs). Once stop() has
// ended the dashboard's group, each build with no end is one of those: it ended then, at the stop.
// Left with no end, it held allEnded() false for good, and a later test's wait on it ran out at 60 s
// (CI: "its own warm build", "its build to end").
const gone = new Map(); // pid -> when its dashboard's stop ended it
function builds() {
  // paired by pid
  const lines = cliRead(fs.readFileSync, fs, files.builds, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
  const ends = new Map(lines.filter(([e]) => e === 'end').map(([, pid, t]) => [pid, Number(t)]));
  return lines.filter(([e]) => e === 'start').map(([, pid, t]) => ({ pid, start: Number(t), end: ends.get(pid) ?? gone.get(pid) ?? null }));
}
const allEnded = () => builds().every((b) => b.end !== null);
async function start(extra = {}) {
  // never two at once, even after a test that failed with one running: after() stops only the last
  await running?.stop();
  const { dash, port } = await dashboardOnFreePort(F.old, { ...env, ...extra });
  const stop = dash.stop;
  dash.stop = async () => { await stop(); const at = Date.now(); for (const b of builds()) if (b.end === null) gone.set(b.pid, at); };
  running = dash;
  return `http://127.0.0.1:${port}`;
}
// a log line: the dashboard's watch makes any kept build out of date
let n = 0;
function append() {
  const at = new Date().toISOString();
  fs.mkdirSync(logDir, { recursive: true });
  n += 1;
  fs.appendFileSync(path.join(logDir, `za-w-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `h-${at.replace(/\D/g, '').slice(0, 17)}${n}-za-w`, type: 'phase', op: 'new', at, by: 'za-w', to: 'done' })}\n`);
}
// A build says it ended (its child's exit) a moment before its output reaches the dashboard, and on a
// loaded runner that moment ran past fixed waits of 500 ms and more (CI: "STALE - - -", a first
// read from the copy kept before it). A read that must have the last build ended waits for that.
// Until one of the builds from n0 on has ended, no read is one: the wait runs out by name.
const lastEnded = (n0) => builds().slice(n0).filter((b) => b.end !== null).at(-1);
async function readLastEnded(url, n0, what, ms = 30000) {
  let r = null;
  await until(async () => { r = await data(url); const b = lastEnded(n0); return b !== undefined && from(r, b); }, what, ms);
  return r;
}

test('a moving log with builds slower than DATA_WAIT_MS (part 1 of 2: no stale note while builds keep up)', { timeout: 300000 }, async (t) => {
  // builds of 4 s, over the 3 s wait: the served build is always older than the wait, never overdue
  setSleep(4000);
  const n0 = builds().length;
  // kit-1211: a shorter clock for this part (wait 3 s, reuse 0.5 s, 4 s builds, reads every 1 s for 16 s; spec "data-at-once's test 3", its fallback)
  const url = await start({ DEVTEAM_DATA_WAIT_MS: '3000', DEVTEAM_DATA_REUSE_MS: '500' });
  await until(() => builds().length > n0 && allEnded(), 'its own warm build');
  // the warm build has said it ended, but its output reaches the dashboard a moment later: until
  // then a read answers at once from the copy the last test kept, rightly marked stale (out of date,
  // and ended long ago), or with none kept, waits for a new 4 s one. A fixed 500 ms was short on a
  // loaded runner (CI: "answered at once (6758 ms)"), and a read answered at once was the kept copy's
  // (CI: "STALE - - -"), so the reads below start once one is answered at once with the warm build's
  // data. Bounded at 30 s (one missed read waits a 4 s build, the next is at once), so the worst
  // case, 60 + 30 + 16 s, stays well under the 300 s timeout
  await until(async () => { const r = await data(url); return r.took < 1500 && from(r, builds()[n0]); }, 'a read answered at once from the warm build', 30000);
  const appends = setInterval(append, 1000);
  try {
    const seen = [];
    const end = Date.now() + 16000;
    while (Date.now() < end) {
      const r = await data(url);
      assert.equal(r.status, 200);
      assert.ok(r.took < 1500, `answered at once (${r.took} ms)`);
      seen.push(r.stale ? 'STALE' : '-');
      await sleep(1000);
    }
    // its own builds: the warm one and at least one a read started once the last had ended its own length ago (kit-602)
    assert.ok(builds().length - n0 >= 2, `builds kept coming (${builds().length})`);
    assert.ok(!seen.includes('STALE'), `no read marked stale while builds keep up (${seen.join(' ')})`);
    t.diagnostic(`largest rise of a build's length over the one before: ${builds().slice(n0).filter((b) => b.end !== null).map((b) => b.end - b.start).reduce((m, l, k, a) => (k === 0 ? m : Math.max(m, l - a[k - 1])), 0)} ms (a read is marked stale once the running build is the last one's length plus the 3000 ms wait old)`);
  } finally {
    clearInterval(appends);
    setSleep(0);
    await running.stop();
    running = null;
  }
});

test('on a quiet log (part 1 of 3: a late build that is on time is not stale)', { timeout: 240000 }, async () => {
  setSleep(2000);
  const n0 = builds().length;
  const url = await start();
  // its own builds only: the last test's hanging build was killed with its dashboard and never said it ended
  await until(() => builds().length > n0 && builds().slice(n0).every((b) => b.end !== null), 'its own warm build');
  // its output reaches the dashboard a moment after it says it ended; until then a read has the copy
  // test 3 kept, rightly stale (out of date, ended long ago). A fixed 1.5 s raced that (as test 3's
  // 500 ms did before kit-1245): read until one has the warm build's data
  const own = await readLastEnded(url, n0, 'a read with its own warm build');
  assert.equal(own.stale, null, 'a good build, nothing logged: not stale');
  // a build that starts late (no read for a while, here 2 s builds and 9 s quiet) and a log line
  // landing while it runs: the data is out of date, but its successor is on time, so not stale
  await until(() => builds().slice(n0).every((b) => b.end !== null), 'no build of its own running');
  await sleep(9000);
  const late = await data(url); // starts the late build
  assert.equal(late.stale, null, 'the read that starts a late build: not stale');
  await sleep(300);
  append();
  for (let i = 0; i < 4; i++) {
    const r = await data(url);
    assert.equal(r.stale, null, `a log line during a late build that is on time: read ${i + 1} not stale`);
    await sleep(400);
  }
  await until(() => builds().slice(n0).every((b) => b.end !== null), 'the late build and its successor to end');
});
// kit-1847: an owner action's answer held back. The action's child (any devteam.mjs child the
// dashboard starts with DEVTEAM_REPLY_FD) waits, while the hold file is there, just before it gives
// the dashboard its answer: at its reply on that pipe, or at its exit for one that fails before
// replying. It says so in the held file, with the time, once its work (its log lines) is done.
const HOLD = `
if (process.env.DEVTEAM_REPLY_FD && process.env.ZA_HOLD) {
  const replyFd = Number(process.env.DEVTEAM_REPLY_FD);
  let held = false;
  const hold = () => {
    if (held || !fs.existsSync(process.env.ZA_HOLD)) return;
    held = true;
    fs.appendFileSync(process.env.ZA_HELD, 'held ' + process.pid + ' ' + Date.now() + '\\n');
    const end = Date.now() + 60000;
    while (fs.existsSync(process.env.ZA_HOLD) && Date.now() < end) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  };
  const writeSync = fs.writeSync;
  fs.writeSync = function (fd, ...rest) { if (fd === replyFd) hold(); return writeSync.call(this, fd, ...rest); };
  process.on('exit', hold);
}
`;
fs.appendFileSync(files.probe, HOLD);
const hold = path.join(F.base, 'hold');
const heldFile = path.join(F.base, 'held.txt');
env.ZA_HOLD = hold;
env.ZA_HELD = heldFile;
const helds = () => { try { return cliRead(fs.readFileSync, fs, heldFile, 'utf8').split('\n').filter(Boolean).map((l) => Number(l.split(' ')[2])); } catch { return []; } };
const owner = (url, name, body) => fetch(`${url}/api/${name}`, { method: 'POST', headers: { origin: url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.text() }));
const logText = () => { try { return fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).map((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8')).join(''); } catch { return ''; } };

test('kit-1847: a read after an owner action changed the log, before its answer, waits for a build that holds the action', { timeout: 180000 }, async () => {
  setSleep(2000);
  fs.rmSync(hold, { force: true });
  const n0 = builds().length;
  // the kit's 20 s wait: a read that waits for the answer and then a build has time for both
  const url = await start({ DEVTEAM_DATA_WAIT_MS: '20000' });
  await until(() => builds().length > n0 && allEnded(), 'its own warm build');
  const warm = await readLastEnded(url, n0, 'a read with its own warm build');
  // a slow project's read: at once, from the last good build
  const quick = await data(url);
  assert.ok(quick.took < 1000, `a slow project's read is answered at once (${quick.took} ms)`);
  // the action runs and writes its thread to the log; its answer is held
  fs.writeFileSync(hold, '');
  const h0 = helds().length;
  const title = `za-1847 held ${Date.now()}`;
  const posted = owner(url, 'thread-new', { title, text: 'kit-1847: the answer is held' });
  await until(() => helds().length > h0, 'the action, its work done, held before its answer', 60000);
  const heldAt = helds().at(-1);
  assert.ok(logText().includes(title), 'the action has written its thread to the log');
  // a read now, after the log moved and before the answer
  const reading = data(url);
  await sleep(1500);
  fs.rmSync(hold);
  const r = await reading;
  const p = await posted;
  assert.equal(p.status, 200, `the action succeeded (${p.body})`);
  const b = builds().slice(n0).find((x) => x.start >= heldAt);
  assert.ok(b && from(r, b) && generated(r) !== generated(warm), `the read has a build that started after the action changed the log (took ${r.took} ms, ${b ? 'a build started after it' : 'no build started after it'})`);
  assert.equal(r.stale, null, 'not marked stale');
  await until(allEnded, 'its builds to end');
  // a page that reloads or navigates while an action runs: its POST is aborted after the action has
  // written its thread, and the reloaded page's first read still waits for a build that holds it
  const before = await readLastEnded(url, n0, 'a read with the last build');
  assert.ok((await data(url)).took < 1000, 'a read is answered at once again before the second action');
  fs.writeFileSync(hold, '');
  const h1 = helds().length;
  const left = new AbortController();
  const title2 = `za-1847 left ${Date.now()}`;
  const abandoned = fetch(`${url}/api/thread-new`, { method: 'POST', signal: left.signal, headers: { origin: url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify({ title: title2, text: 'kit-1847: the page left' }) }).then(() => 'answered', () => 'aborted');
  await until(() => helds().length > h1, 'the second action, its work done, held before its answer', 60000);
  const heldAt2 = helds().at(-1);
  assert.ok(logText().includes(title2), 'the second action has written its thread to the log');
  left.abort();
  assert.equal(await abandoned, 'aborted', 'the page left before the answer');
  await sleep(300);
  const reloading = data(url);
  await sleep(1500);
  fs.rmSync(hold);
  const r2 = await reloading;
  const b2 = builds().slice(n0).find((x) => x.start >= heldAt2);
  assert.ok(b2 && from(r2, b2) && generated(r2) !== generated(before), `after the page left mid-action, a read has a build that started after the action changed the log (took ${r2.took} ms, ${b2 ? 'a build started after it' : 'no build started after it'})`);
  await until(allEnded, 'its builds to end');
  await running.stop();
  running = null;
});

test('kit-1847: an action refused, failing or cut off costs reads no more than before, and one answered late holds a read DATA_WAIT_MS in all', { timeout: 180000 }, async () => {
  setSleep(2000);
  fs.rmSync(hold, { force: true });
  const n0 = builds().length;
  // a finished build served again for 10 minutes: on a quiet log no read starts a build of its own
  const url = await start({ DEVTEAM_DATA_REUSE_MS: '600000' });
  await until(() => builds().length > n0 && allEnded(), 'its own warm build');
  await readLastEnded(url, n0, 'a read with its own warm build');
  const reads = async (what) => { for (let i = 0; i < 3; i++) { const r = await data(url); assert.equal(r.status, 200, what); await sleep(300); } await until(allEnded, `${what}: its builds to end`); };
  let was = builds().length;
  await reads('idle');
  assert.equal(builds().length - was, 0, 'idle reads start no build');
  // refused: a body no action takes
  was = builds().length;
  const refused = await owner(url, 'thread-new', {});
  assert.equal(refused.status, 400, `refused (${refused.body})`);
  await reads('after a refusal');
  assert.ok(builds().length - was <= 1, `a refused action forces at most one build (${builds().length - was})`);
  // failing: a turn for a thread that isn't there, its answer held; a read while it runs is answered
  // at once, and it forces at most one build
  was = builds().length;
  fs.writeFileSync(hold, '');
  const h0 = helds().length;
  const failing = owner(url, 'thread-say', { id: 't-20261216-000000000-za', text: 'kit-1847: no such thread' });
  await until(() => helds().length > h0, 'the failing action held before its answer', 60000);
  const during = await data(url);
  fs.rmSync(hold);
  const failed = await failing;
  assert.ok(failed.status >= 400, `it failed (${failed.status} ${failed.body})`);
  await reads('after a failure');
  assert.ok(builds().length - was <= 1, `a failing action forces at most one build (${builds().length - was})`);
  // checked after the count, so a read that waited and started a build shows as the build it cost
  assert.ok(during.took < 1000, `a read while a failing action runs is answered at once (${during.took} ms)`);
  // a page's failure report: no build at all
  was = builds().length;
  const report = await owner(url, 'action-failure', { action: 'thread-say', message: 'kit-1847' });
  assert.equal(report.status, 200, `the report is kept (${report.body})`);
  await reads('after a report');
  assert.equal(builds().length - was, 0, 'a page\'s failure report forces no build');
  // cut off: a body over four times its cap is cut off with no answer written; the action is gone
  // with it, so a read after the log moves is answered at once
  const cut = await fetch(`${url}/api/thread-new`, { method: 'POST', headers: { origin: url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: 'x'.repeat(200000) }).then((r) => r.status, () => 'cut off');
  assert.equal(cut, 'cut off', 'the body was cut off');
  await sleep(300);
  append();
  const afterCut = await data(url);
  assert.ok(afterCut.took < 1000, `a read after a cut-off action, the log moved, is answered at once (${afterCut.took} ms)`);
  // answered late: an action that writes its thread and holds its answer 3.5 s of the 5 s wait, and
  // builds of 4 s: a read in its window waits DATA_WAIT_MS in all, the answer and the build it then
  // asks for together, and has the last build, marked stale
  await until(allEnded, 'no build running before the late action');
  setSleep(4000);
  fs.writeFileSync(hold, '');
  const h1 = helds().length;
  const late = owner(url, 'thread-new', { title: `za-1847 late ${Date.now()}`, text: 'kit-1847: answered late' });
  await until(() => helds().length > h1, 'the late action held before its answer', 60000);
  const reading = data(url);
  await sleep(3500);
  fs.rmSync(hold);
  const held = await reading;
  assert.equal((await late).status, 200, 'the late action succeeded');
  const wait = Number(env.DEVTEAM_DATA_WAIT_MS);
  assert.ok(held.took >= wait - 50 && held.took < wait + 2500, `a read while an action is answered late waits DATA_WAIT_MS in all, not more (${held.took} ms)`);
  assert.equal(held.stale, 'true', 'and has the last build, marked stale');
  await until(allEnded, 'the late action\'s builds to end');
  await running.stop();
  running = null;
});

test('kit-1847: a quick project\'s read is not held by a running owner action', { timeout: 180000 }, async () => {
  // a quick project: every build is under DATA_QUICK_MS (10 minutes here), so no read is answered at
  // once from the last build; one after the log moves waits for a build that shows it, as it always did
  setSleep(0);
  fs.rmSync(hold, { force: true });
  const n0 = builds().length;
  const url = await start({ DEVTEAM_DATA_QUICK_MS: '600000', DEVTEAM_DATA_WAIT_MS: '20000' });
  await until(() => builds().length > n0 && allEnded(), 'its own warm build');
  await readLastEnded(url, n0, 'a read with its own warm build');
  fs.writeFileSync(hold, '');
  const h0 = helds().length;
  const posted = owner(url, 'thread-new', { title: `za-1847 quick ${Date.now()}`, text: 'kit-1847: a quick project' });
  await until(() => helds().length > h0, 'the action, its work done, held before its answer', 60000);
  const heldAt = helds().at(-1);
  // the hold is let go after 12 s at most: a read held by the action is answered only after that
  const reading = data(url).then((r) => ({ ...r, whileHeld: fs.existsSync(hold) }));
  const r = await Promise.race([reading, sleep(12000).then(() => null)]);
  fs.rmSync(hold, { force: true });
  const got = r ?? (await reading);
  assert.equal((await posted).status, 200, 'the action succeeded');
  assert.ok(r !== null && got.whileHeld, `a quick project's read is answered while the action still runs (took ${got.took} ms)`);
  const b = builds().slice(n0).find((x) => x.start >= heldAt);
  assert.ok(b && from(got, b), 'with a build that started after the action changed the log');
  await until(allEnded, 'its builds to end');
  await running.stop();
  running = null;
});
