// dashboard-data-at-once (kit-1211): a failed build marks the data stale and a good one clears it (test 4 part 2); a build stopped past its limit (test 5, last)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './lib/kit.mjs';
import { PROBE, sleep, until, data, generated, from, alive, keptHead } from './lib/kit-1211-data-at-once.mjs';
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
const kept = path.join(F.old, 'docs/devteam/run/cache/dashboard-data.last');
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
async function start(extra = {}) {
  // never two at once, even after a test that failed with one running: after() stops only the last
  await running?.stop();
  const { dash, port } = await dashboardOnFreePort(F.old, { ...env, ...extra });
  const stop = dash.stop;
  dash.stop = async () => { await stop(); const at = Date.now(); for (const b of builds()) if (b.end === null) gone.set(b.pid, at); };
  running = dash;
  return `http://127.0.0.1:${port}`;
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

test('on a quiet log (part 2 of 3: a build that fails marks the served data stale, and one that succeeds clears it)', { timeout: 240000 }, async () => {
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
  const { took } = keptHead(cliRead(fs.readFileSync, fs, kept, 'utf8'));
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
