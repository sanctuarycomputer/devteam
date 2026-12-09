// /api/data answered at once on a slow project (cmdDashboard: its last build ran over DATA_QUICK_MS,
// 1 s here): a read with a last good build has it straight away while a newer build runs for the
// next read, marked stale only when it is out of date and a newer build is overdue; an idle
// dashboard is never marked stale; a read after an owner action waits for a build that shows it;
// and the last good build is kept on disk under the kit's print, so a dashboard restarted on the
// same kit answers its first read before its first build ends. A quick project's reads wait for a
// current build as before (kit-595 and kit-633's tests, test/dashboard-data and presence-changed). Both pages (docs/devteam/dashboard and apps/dashboard)
// read /api/data, so both have it.
// Ports: +0 hub, +1..25 (one dashboard at a time)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './lib/kit.mjs';

// each dashboard-data child records its start and end, and sleeps for what the sleep file says
const PROBE = `import fs from 'node:fs';
if (process.argv.slice(2).includes('dashboard-data') && process.env.ZA_BUILDS) {
  let ms = 0;
  try { ms = Number(fs.readFileSync(process.env.ZA_SLEEP, 'utf8')) || 0; } catch {}
  fs.appendFileSync(process.env.ZA_BUILDS, 'start ' + process.pid + ' ' + Date.now() + '\\n');
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  process.on('exit', () => fs.appendFileSync(process.env.ZA_BUILDS, 'end ' + process.pid + ' ' + Date.now() + '\\n'));
  // a build that fails, while the fail file says so
  if (fs.existsSync(process.env.ZA_FAIL)) process.exit(3);
}
`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 60000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(20);
  }
}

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
const kept = path.join(F.old, 'docs/devteam/run/cache/dashboard-data.last');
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
  const lines = fs.readFileSync(files.builds, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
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
async function data(url) {
  const t = Date.now();
  const r = await fetch(`${url}/api/data`);
  const body = await r.text();
  return { status: r.status, body, stale: r.headers.get('x-devteam-stale'), page: r.headers.get('x-devteam-page'), took: Date.now() - t, at: Date.now() };
}
// a log line: the dashboard's watch makes any kept build out of date
let n = 0;
function append() {
  const at = new Date().toISOString();
  fs.mkdirSync(logDir, { recursive: true });
  n += 1;
  fs.appendFileSync(path.join(logDir, `za-w-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `h-${at.replace(/\D/g, '').slice(0, 17)}${n}-za-w`, type: 'phase', op: 'new', at, by: 'za-w', to: 'done' })}\n`);
}
const generated = (r) => JSON.parse(r.body).generated_at;
// whether a read has build b's data or a later build's: generated_at is stamped in the build's child,
// after its start line, so only b or a build after it says a time at or past b's start
const from = (r, b) => Date.parse(generated(r)) >= b.start;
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
// whether a build's process still runs: one its limit stops is SIGKILLed and never says it ended
const alive = (pid) => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// the kept copy's header: `<kit print> <asOf, its build's start> <took>`, then the body
const keptHead = (t) => { const [kit, asOf, took] = t.slice(0, t.indexOf('\n')).split(' '); return { kit, asOf: Number(asOf), took: Number(took) }; };

test('a read has the last good build at once while a newer one runs; after an owner action it waits for one', { timeout: 240000 }, async () => {
  const url = await start();
  // the warm start's build, ended and written to disk
  await until(() => builds().length >= 1 && allEnded() && fs.existsSync(kept), 'the warm build and its kept copy');
  const first = await data(url);
  assert.equal(first.status, 200);
  assert.equal(first.stale, null, 'a young build is not marked stale');
  assert.ok(first.page, 'says its page version');

  // idle: nothing changes, builds come and go as reads outlive the reuse window, and no read is
  // marked stale (the page's "Newer data is taking a while" note never shows on a healthy dashboard)
  for (let i = 0; i < 8; i++) {
    const r = await data(url);
    assert.equal(r.stale, null, `idle read ${i + 1} is not marked stale`);
    await sleep(700);
  }
  // builds from here take 4 s, so the build the next read may start is still running when the log moves
  setSleep(4000);
  await until(allEnded, 'the idle builds to end');
  const base = await readLastEnded(url, 0, 'a read with the last idle build');

  // the log moves and builds take 4 s: the read still answers at once, with the build it had
  await sleep(1100); // past generated_at's second, so a newer build says a newer time
  append();
  const was = builds().length;
  const quick = await data(url);
  assert.equal(quick.status, 200);
  assert.ok(quick.took < 1500, `answered at once, not after the 4 s build (${quick.took} ms)`);
  assert.equal(quick.body, base.body, 'with the last good build');
  await until(() => builds().length > was, 'the read started a newer build');
  // the child has said it ended a moment before its output reaches the dashboard: read until it has
  let next = null;
  await until(async () => { next = await data(url); return generated(next) > generated(base); }, 'a read with the newer build', 20000);
  assert.ok(next.took < 1500, `answered at once (${next.took} ms)`);

  // an owner action: the next read waits for a build that started after it
  setSleep(2000);
  await sleep(3500);
  const pr = await fetch(`${url}/api/owner-setting`, { method: 'POST', headers: { origin: url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify({ key: 'za', value: 1 }) });
  await pr.text();
  const posted = Date.now();
  const before = builds().length;
  const after1 = await data(url);
  const b = builds()[before];
  assert.ok(b, 'the read after the action started a build');
  assert.ok(b.start >= posted - 50, 'after the action was answered');
  // The read waits for that build, up to DATA_WAIT_MS (5 s here). Its 2 s sleep and its node start
  // took 3.7 to 4.7 s on a loaded box, and on a loaded runner it ran past the wait (CI: this read
  // marked stale), which is the wait doing its job: the read then has the build from before the
  // action after the whole wait, marked stale, and a read once the build has ended has it. Either
  // way the read waited, and the action shows in a build that started after it.
  if (after1.stale === null) {
    assert.ok(b.end !== null && after1.at >= b.end, `answered by it (${after1.took} ms)`);
    assert.ok(from(after1, b), 'with its data');
  } else {
    assert.equal(after1.stale, 'true');
    assert.ok(after1.took >= Number(env.DEVTEAM_DATA_WAIT_MS) - 50, `marked stale only after the whole wait (${after1.took} ms)`);
    assert.ok(!from(after1, b), 'with a build from before the action');
    // and only because the build's output had not reached the dashboard when the wait ran out. The
    // dashboard keeps each good build's output on disk as it takes it: a kept copy with b's data,
    // written before the wait ran out (no sooner than DATA_WAIT_MS after the read was sent), means the
    // build was in time and its read should have had it (kit-1245 final-1 F4). Read at once after the
    // answer; a copy written after it is no evidence either way
    const waitEnd = after1.at - after1.took + Number(env.DEVTEAM_DATA_WAIT_MS);
    const keptNow = fs.readFileSync(kept, 'utf8');
    const landed = from({ body: keptNow.slice(keptNow.indexOf('\n') + 1) }, b) ? fs.statSync(kept).mtimeMs : null;
    assert.ok(landed === null || landed > waitEnd - 200, `its build's output reached the dashboard after the wait ran out (it was kept ${landed === null ? '-' : Math.round(waitEnd - landed)} ms before)`);
    await until(() => builds()[before].end !== null, 'the build after the action to end');
    const shown = await readLastEnded(url, before, 'a read with the build after the action');
    assert.ok(from(shown, b), 'once it has ended, a read has its data');
    assert.equal(shown.stale, null, 'not marked stale');
  }
  // the wait above never passes on no build: with none ended since, it runs out by name
  await assert.rejects(readLastEnded(url, builds().length, 'no build has ended', 300), /timed out after 300 ms: no build has ended/);
  await running.stop();
  running = null;
});

test('a dashboard that has just started answers from the kept build, marked stale; a copy from another kit or cut short is never read', { timeout: 240000 }, async () => {
  assert.ok(fs.existsSync(kept), 'the first test left a kept build');
  const keptBody = fs.readFileSync(kept, 'utf8');
  // A restarted dashboard marks the kept copy stale once it is out of date and ended a build's length
  // plus DATA_WAIT_MS ago: past asOf + took (its end) + took + DATA_WAIT_MS, by the copy's own header.
  // A fixed 9 s was short when its build took over 4 s on a loaded box (kit-1245 final-1 F1)
  const { asOf, took } = keptHead(keptBody);
  assert.ok(asOf > 0 && took > Number(env.DEVTEAM_DATA_QUICK_MS), `a slow project's kept build (asOf ${asOf}, took ${took})`);
  const due = asOf + 2 * took + Number(env.DEVTEAM_DATA_WAIT_MS);
  await until(() => Date.now() > due, `past the kept build's end plus a build and DATA_WAIT_MS (${due - Date.now()} ms to go)`);
  // the warm build takes 8 s: the first read must not wait for it
  setSleep(8000);
  let url = await start();
  const r = await data(url);
  assert.equal(r.status, 200);
  assert.ok(r.took < 4000, `the first read after a start answered from the kept build (${r.took} ms)`);
  assert.equal(r.body, keptBody.slice(keptBody.indexOf('\n') + 1), 'the kept body, as it was');
  assert.equal(r.stale, 'true', 'marked stale: out of date, and ended longer ago than a build plus DATA_WAIT_MS');
  await until(allEnded, 'the warm build to end');
  await running.stop();
  running = null;

  // a kept build under another kit's print is not read, nor one cut short: the first read waits for a build
  const head = keptBody.slice(0, keptBody.indexOf('\n'));
  const body = keptBody.slice(keptBody.indexOf('\n') + 1);
  for (const bad of [`0000000000000000${head.slice(16)}\n${body}`, `${head}\n${body.slice(0, body.length >> 1)}`]) {
    fs.writeFileSync(kept, bad);
    setSleep(3000);
    url = await start();
    const w = await data(url);
    assert.equal(w.status, 200);
    assert.ok(w.took >= 1500, `waited for its own build (${w.took} ms)`);
    assert.equal(w.stale, null);
    JSON.parse(w.body);
    await until(allEnded, 'its build to end');
    await running.stop();
    running = null;
  }
  // a copy a dashboard that is gone was writing is cleared as one starts
  const litter = `${kept}.999999.1.tmp`;
  fs.writeFileSync(litter, 'half');
  setSleep(2000);
  url = await start();
  assert.ok(!fs.existsSync(litter), 'a dead writer\'s temp copy is gone');
  await until(allEnded, 'the warm build to end');
});

test('a moving log with builds slower than DATA_WAIT_MS shows no stale note while builds keep up, and one once a build hangs', { timeout: 300000 }, async () => {
  // builds of 7 s, over the 5 s wait: the served build is always older than the wait, never overdue
  setSleep(7000);
  const n0 = builds().length;
  const url = await start();
  await until(() => builds().length > n0 && allEnded(), 'its own warm build');
  // the warm build has said it ended, but its output reaches the dashboard a moment later: until
  // then a read answers at once from the copy the last test kept, rightly marked stale (out of date,
  // and ended long ago), or with none kept, waits for a new 7 s one. A fixed 500 ms was short on a
  // loaded runner (CI: "answered at once (6758 ms)"), and a read answered at once was the kept copy's
  // (CI: "STALE - - -"), so the reads below start once one is answered at once with the warm build's
  // data. Bounded at 30 s (one missed read waits a 7 s build, the next is at once), so the worst
  // case, 60 + 30 + 40 + 60 s, stays well under the 300 s timeout
  await until(async () => { const r = await data(url); return r.took < 1500 && from(r, builds()[n0]); }, 'a read answered at once from the warm build', 30000);
  const appends = setInterval(append, 1000);
  try {
    const seen = [];
    const end = Date.now() + 40000;
    while (Date.now() < end) {
      const r = await data(url);
      assert.equal(r.status, 200);
      assert.ok(r.took < 1500, `answered at once (${r.took} ms)`);
      seen.push(r.stale ? 'STALE' : '-');
      await sleep(2000);
    }
    assert.ok(builds().length >= 4, `builds kept coming (${builds().length})`);
    assert.ok(!seen.includes('STALE'), `no read marked stale while builds keep up (${seen.join(' ')})`);
    // a build that hangs: the reads go on (each starts or shares a build, as a page's poll does), and
    // once the hanging one has run a build's length plus the wait past the last one's end, they say so
    setSleep(120000);
    const hangFrom = Date.now();
    let stale = null;
    await until(async () => { const r = await data(url); if (r.stale) stale = r; else await sleep(1000); return !!stale; }, 'a read marked stale once a build is overdue', 60000);
    assert.equal(stale.status, 200);
    assert.ok(builds().at(-1).end === null && builds().at(-1).start >= hangFrom - 50, 'while the hanging build, started after the hang was set, runs');
  } finally {
    clearInterval(appends);
    setSleep(0);
    await running.stop();
    running = null;
  }
});

test('on a quiet log, a build that fails marks the served data stale, and one that succeeds clears it', { timeout: 240000 }, async () => {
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
  await sleep(1500);
  fs.writeFileSync(files.fail, '');
  let stale = null;
  try {
    await until(async () => { const r = await data(url); if (r.stale) stale = r; else await sleep(500); return !!stale; }, 'a read marked stale after a failed build', 60000);
    assert.equal(stale.status, 200, 'still served, from the last good build');
    // retries that fail too: every read stays marked, through each retry's start (no flicker)
    for (let i = 0; i < 8; i++) {
      const r = await data(url);
      assert.equal(r.stale, 'true', `failing retries: read ${i + 1} stays marked stale`);
      await sleep(1000);
    }
  } finally { fs.rmSync(files.fail, { force: true }); }
  // only a good build clears it: the first unmarked read has a newer build than the marked ones
  let clear = null;
  await until(async () => { const r = await data(url); if (r.stale) await sleep(500); else clear = r; return !!clear; }, 'a read not marked stale once a build succeeds again', 60000);
  assert.ok(generated(clear) > generated(stale), `cleared by a good build (${generated(stale)} -> ${generated(clear)})`);

  // a build that hangs while the log stays quiet: marked once it has run a build's length plus the wait
  setSleep(60000);
  await sleep(1500); // past the reuse window: the next read starts the hanging build
  const hangFrom = Date.now();
  let hung = null;
  await until(async () => { const r = await data(url); if (r.stale) hung = r; else await sleep(500); return !!hung; }, 'a read marked stale while a build hangs on a quiet log', 30000);
  assert.ok(builds().at(-1).end === null && builds().at(-1).start >= hangFrom - 50, 'while the hanging build runs');
  setSleep(0);
  await running.stop();
  running = null;
});


// A build's limit follows the project (S33): 3 times the last good build, never under the floor (5
// minutes; 1 s here), and a build stopped by it doubles the next one's, so a project slower than the
// floor with no good build known still gets one through. Last: the builds it stops never say they ended.
test('a build is stopped past its limit; the next gets twice as long; a slow good build sets the limit', { timeout: 240000 }, async () => {
  await running?.stop();
  running = null;
  fs.rmSync(kept, { force: true });
  const FLOOR = 1000;
  const LIMIT = { DEVTEAM_DATA_LIMIT_MIN_MS: String(FLOOR) };
  // No good build known. The first builds hold (60 s) until a limit stops them: at the 1 s floor, then
  // at twice it. Each read waits on its build and, with no data yet, has the stop's error. Only once a
  // stop names the doubled 2 s does the sleep drop to 1 s, for the build the next read asks for (none
  // starts unasked), so the test waits on the stops themselves. Each later build stopped doubles the
  // limit again until one is through: a fixed 2 s sleep against a 4 s third limit raced node's start
  // on a loaded runner (46438814069), and a 1 s one did too on one core at load 50.
  setSleep(60000);
  const n0 = builds().length;
  let url = await start(LIMIT);
  const stops = [];
  let good = null;
  await until(async () => {
    const r = await data(url);
    if (r.status === 200) { good = r; return true; }
    assert.equal(r.status, 500, `no data yet: ${r.body.slice(0, 200)}`);
    const said = JSON.parse(r.body).error;
    const m = /took over (\d+) s and was stopped/.exec(said);
    assert.ok(m, `only a stop by the limit: ${said}`);
    stops.push(Number(m[1]));
    if (stops.at(-1) >= 2) setSleep(FLOOR);
    return false;
  }, 'a good build at last', 90000);
  // the floor's stop may come before the first read; from there each limit is twice the last
  assert.ok(stops.includes(2) && stops[0] <= 2 && stops.every((s, i) => i === 0 || s === 2 * stops[i - 1]), `stopped at the floor, then each at twice the last, before one is through: ${stops.join(', ')} s`);
  // the stopped builds never said they ended (one stopped before its probe ran has no line); the good one did
  const mine = builds().slice(n0);
  assert.ok(mine.length >= 2 && mine.slice(0, -1).every((b) => b.end === null) && mine.at(-1).end !== null, `stopped, then through: ${JSON.stringify(mine)}`);
  // its copy is written after the read is answered: stopped before then, a dashboard keeps nothing
  await until(() => fs.existsSync(kept), 'the good build kept');
  await running.stop();
  running = null;
  const { took } = keptHead(fs.readFileSync(kept, 'utf8'));
  assert.ok(took > FLOOR, `the good build ran past the floor (${took} ms)`);
  // A good build of took ms (over the floor) is known, kept: the next limit is 3 times it. The warm
  // build holds until that limit stops it, and the wait ends on the stop itself, its process gone
  // (SIGKILLed, it never says it ended: CI 47602767770 waited 30 s for an end line, and a build that
  // had to finish under 3 × took raced node's start). From its start line, which is after its spawn,
  // it lived past took itself, so its limit was over the kept build's time, not the floor (took is
  // over the floor) nor the kept time alone
  setSleep(60000);
  const n1 = builds().length;
  url = await start(LIMIT);
  let gone = null;
  await until(() => { const b = builds()[n1]; if (b && !alive(b.pid)) gone = Date.now(); return gone !== null; }, 'the warm build stopped by its limit', 30000);
  const w = builds()[n1];
  assert.equal(w.end, null, `stopped, not ended: ${JSON.stringify(w)}`);
  assert.ok(gone - w.start > took, `stopped past the kept build's ${took} ms, by 3 × it (${gone - w.start} ms after its start)`);
  assert.equal(builds().length, n1 + 1, 'one build');
});
