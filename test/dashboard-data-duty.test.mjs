// A slow project's background builds run at most half the time (kit-602): a page reading /api/data
// every 200 ms on a moving log gets a newer build started only when none runs and the last one, good
// or failed, ended at least its own length ago, so at most 4 builds of 3 s start in 20 s; and the
// read after an owner action starts its build as before (as soon as the build running ends and 3 s
// have passed since the last start, DATA_EVERY_MS), with no such gap, and has data built after the
// action. Times are the builds' own, recorded by the probe test/dashboard-data-at-once.test.mjs uses.
// Ports: +0 hub, +1..25 (one dashboard at a time)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './lib/kit.mjs';
import { PROBE, sleep, until, data, from } from './lib/kit-1211-data-at-once.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('data-duty');
const files = { probe: path.join(F.base, 'probe.mjs'), builds: path.join(F.base, 'builds.txt'), sleep: path.join(F.base, 'sleep.txt'), fail: path.join(F.base, 'fail') };
write(files.probe, PROBE);
write(files.builds, '');
write(files.sleep, '3000');
const env = F.env({
  DEVTEAM_HUB_PORT: String(PORTS), DEVTEAM_PORT_BASE: String(PORTS + 1),
  CLAUDE_CONFIG_DIR: path.join(F.base, 'claude'), CODEX_HOME: path.join(F.base, 'codex'),
  // a build over 1 s is a slow project's (the kit's 5 s); builds here sleep 3 s or more
  DEVTEAM_DATA_QUICK_MS: '1000',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(files.probe).href}`].filter(Boolean).join(' '),
  ZA_BUILDS: files.builds, ZA_SLEEP: files.sleep, ZA_FAIL: files.fail,
});
for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'TMUX', 'TMUX_PANE']) delete env[k];
const logDir = path.join(F.old, 'docs/devteam/run/log');
const DATA_EVERY_MS = 3000; // cmdDashboard's spacing of build starts
const WINDOW_MS = 20000;
let running = null;
after(async () => { await running?.stop(); F.done(); });

const setSleep = (ms) => fs.writeFileSync(files.sleep, String(ms));
// each build's start and end as its child recorded them, paired by pid, in start order
function builds() {
  const lines = cliRead(fs.readFileSync, fs, files.builds, 'utf8').split('\n').filter(Boolean).map((l) => l.split(' '));
  const ends = new Map(lines.filter(([e]) => e === 'end').map(([, pid, t]) => [pid, Number(t)]));
  return lines.filter(([e]) => e === 'start').map(([, pid, t]) => ({ pid, start: Number(t), end: ends.get(pid) ?? null }));
}
const allEnded = () => builds().every((b) => b.end !== null);
// a log line: the dashboard's watch makes the kept build out of date, so every read wants a newer one
let n = 0;
function append() {
  const at = new Date().toISOString();
  fs.mkdirSync(logDir, { recursive: true });
  n += 1;
  fs.appendFileSync(path.join(logDir, `za-d-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `h-${at.replace(/\D/g, '').slice(0, 17)}${n}-za-d`, type: 'phase', op: 'new', at, by: 'za-d', to: 'done' })}\n`);
}
let url = null;
// one dashboard for the file, its warm build ended and a read answered at once with it
async function dashboard() {
  if (running) return url;
  const { dash, port } = await dashboardOnFreePort(F.old, env);
  running = dash;
  url = `http://127.0.0.1:${port}`;
  await until(() => builds().length >= 1 && allEnded(), 'the warm build');
  await until(async () => { const r = await data(url); return r.status === 200 && r.took < 1500 && from(r, builds()[0]); }, 'a read answered at once from the warm build', 30000);
  return url;
}
// A page's poll: a read every 200 ms for 20 s, the log moving every 500 ms. Returns the builds that
// started in the window, with the one before them (the gap is measured from it), once all have ended.
async function poll(check = () => {}) {
  const before = builds().length;
  const appends = setInterval(append, 500);
  const from0 = Date.now();
  try {
    while (Date.now() < from0 + WINDOW_MS) { check(await data(url)); await sleep(200); }
  } finally { clearInterval(appends); }
  await until(allEnded, 'the builds started in the window to end', 30000);
  const all = builds();
  const inWindow = all.filter((b) => b.start >= from0 && b.start <= from0 + WINDOW_MS);
  return { all: all.slice(Math.max(0, before - 1)), inWindow };
}
// no build starts while another runs, nor less than the last one's length after it ended
function spaced(list, what) {
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1], list[i]];
    assert.ok(b.start >= a.end, `${what}: build ${i + 1} started while build ${i} ran (${JSON.stringify(list)})`);
    assert.ok(b.start - a.end >= a.end - a.start, `${what}: build ${i + 1} started ${b.start - a.end} ms after build ${i} ended, under its ${a.end - a.start} ms length (${JSON.stringify(list)})`);
  }
}

test('a page polling a slow project every 200 ms gets a build only once the last one ended its own length ago', { timeout: 120000 }, async () => {
  setSleep(3000);
  await dashboard();
  const { all, inWindow } = await poll((r) => assert.equal(r.status, 200));
  spaced(all, 'good builds');
  assert.ok(inWindow.length >= 2, `builds kept coming (${inWindow.length} in ${WINDOW_MS} ms)`);
  assert.ok(inWindow.length <= 4, `at most 4 builds of 3 s started in ${WINDOW_MS} ms (${inWindow.length}: ${JSON.stringify(inWindow)})`);
});

test('the same while every build fails', { timeout: 120000 }, async () => {
  setSleep(3000);
  await dashboard();
  fs.writeFileSync(files.fail, '');
  try {
    // a failed build has ended: reads are marked stale from then until a good one
    await until(async () => { const r = await data(url); if (!r.stale) await sleep(200); return r.stale === 'true'; }, 'a read marked stale after a failed build', 60000);
    // every build from here fails: the next one starts with the fail file present
    await until(allEnded, 'the failed build to end', 30000);
    const { all, inWindow } = await poll((r) => assert.equal(r.stale, 'true', 'every build in the window fails'));
    spaced(all, 'failed builds');
    assert.ok(inWindow.length >= 2, `builds kept coming (${inWindow.length} in ${WINDOW_MS} ms)`);
    assert.ok(inWindow.length <= 4, `at most 4 builds of 3 s started in ${WINDOW_MS} ms (${inWindow.length}: ${JSON.stringify(inWindow)})`);
  } finally { fs.rmSync(files.fail, { force: true }); }
});

test('the read after an owner action starts its build with no gap and has data built after the action', { timeout: 120000 }, async () => {
  // builds of 6 s: a gap of a build's length would start the action's build 6 s after the last one
  // ended, well past DATA_EVERY_MS (3 s)
  setSleep(6000);
  await dashboard();
  // a good build again (the last test's failed), then the poll until the next build ends
  await until(async () => { const r = await data(url); if (r.stale) await sleep(200); return r.stale === null; }, 'a read not marked stale once a build succeeds again', 60000);
  const appends = setInterval(append, 500);
  let posted;
  let gap;
  try {
    const n0 = builds().length;
    await until(async () => { await data(url); await sleep(200); return builds().length > n0 && allEnded(); }, 'a newer build to end', 60000);
    const last = builds().at(-1);
    const pr = await fetch(`${url}/api/owner-setting`, { method: 'POST', headers: { origin: url, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify({ key: 'za', value: 1 }) });
    await pr.text();
    posted = Date.now();
    // the action lands inside the gap a background build would wait: a test of no gap, not of none due
    gap = { end: last.end, length: last.end - last.start };
    // and leaves more than DATA_EVERY_MS of it, so a build started within DATA_EVERY_MS is one no gap held back
    assert.ok(posted + DATA_EVERY_MS < gap.end + gap.length, `the action came over DATA_EVERY_MS before the gap after the last build ends (${posted - gap.end} ms after its end, length ${gap.length} ms)`);
  } finally { clearInterval(appends); }
  const read = await data(url);
  // the first build to start after the action (a page reads on, as its poll does, until one has)
  const first = () => builds().find((x) => x.start >= posted - 50);
  await until(async () => { if (first()) return true; await data(url); await sleep(200); return !!first(); }, 'a build started after the action', 30000);
  const b = first();
  // the build running at the action: none (the last one had ended), so the bound is the action itself
  const running = builds().find((x) => x.start < posted && (x.end === null || x.end > posted));
  const bound = Math.max(posted, running?.end ?? posted) + DATA_EVERY_MS;
  assert.ok(b.start <= bound, `its build started ${b.start - posted} ms after the action, within DATA_EVERY_MS of it or of the build running then (gap would be ${gap.end + gap.length - posted} ms)`);
  assert.equal(read.stale, null, `answered by that build, not marked stale (${read.took} ms)`);
  assert.ok(from(read, b), 'with data built after the action');
  await until(allEnded, 'its build to end', 30000);
});
