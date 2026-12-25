// dashboard-data-at-once (kit-1211): a build that hangs, on a moving log (test 3 part 2) and on a quiet one (test 4 part 3)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './lib/kit.mjs';
import { PROBE, sleep, until, data, from } from './lib/kit-1211-data-at-once.mjs';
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

test('a moving log with builds slower than DATA_WAIT_MS (part 2 of 2: one once a build hangs)', { timeout: 300000 }, async () => {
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

test('on a quiet log (part 3 of 3: a build that hangs is marked stale)', { timeout: 240000 }, async () => {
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
