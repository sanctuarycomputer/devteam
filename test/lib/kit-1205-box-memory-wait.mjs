import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until } from './kit.mjs';
import { QUIET, startWait, untilLine } from './wait-trace.mjs';

// The helpers test/box-memory-wait.test.mjs and its split files share, moved verbatim from test/box-memory-wait.test.mjs
// (kit-1205).

// N: the cycle of the first snapshot started after t; a wait that ended before one started ended by N
export async function afterChange(w, t) {
  await until(() => w.lines().some((l) => l.at > t) || w.child.exitCode !== null, 'a snapshot after the change');
  return w.lines().find((l) => l.at > t)?.cycle ?? Infinity;
}

// what wait printed once it returned; a wait still running three cycles past N fails here, not at
// the file's watchdog
export async function returned(w, N) {
  await until(() => w.child.exitCode !== null || w.lines().some((l) => l.cycle > N + 3), 'wait to return');
  assert.ok(w.child.exitCode !== null, `wait still running 3 cycles after cycle ${N}: ${JSON.stringify(w.lines().at(-1))}`);
  return w.done;
}

// Runs change() while the wait is held in its poll: past its last look, before its next snapshot's key
// (kit-1870). pipe is a fifo the caller made, named to the wait as DEVTEAM_TEST_WAIT_ALERTS (with
// DEVTEAM_TEST): the wait's poll opens it and blocks until a writer comes, so an open for writing
// works only once the wait is there. c: the last cycle traced by then, -1 before the first.
export async function heldInPoll(w, pipe, change) {
  let fd = null;
  await until(() => {
    try { fd = fs.openSync(pipe, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK); } catch (e) { if (e.code !== 'ENXIO') throw e; }
    return fd !== null || w.child.exitCode !== null;
  }, 'the wait held in its poll');
  assert.notEqual(fd, null, `the wait ended before its poll: ${w.out()}${w.err()}`);
  try {
    const c = w.lines().at(-1)?.cycle ?? -1;
    const r = change();
    fs.writeSync(fd, '[]'); // no alert: the wait goes on to its snapshot
    return { c, r };
  } finally { fs.closeSync(fd); }
}

// the next wait, whose children work: at its first snapshot it names a line, or it never will
export const nextWaitOut = async (X) => {
  const w = startWait(X);
  try {
    await untilLine(w, (l) => l.cycle >= 2 || w.child.exitCode !== null, 'the next wait');
    return w.child.exitCode !== null ? (await w.done).out : w.out();
  } finally { w.kill(); }
};
// a fifo for heldInPoll, and the env that names it to a wait
export const pipeIn = (X) => {
  const pipe = path.join(fs.mkdtempSync(path.join(X.F.base, 'pipe-')), 'alerts');
  return { pipe, make: () => execFileSync('mkfifo', [pipe]), env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_WAIT_ALERTS: pipe } };
};
// the line of a report that names the owner's new lines (the signals digest may name a thread too)
export const ownerLine = (out) => out.split('\n').find((l) => l.includes(' new line(s) from the owner: ')) ?? '';

export const isQuiet = (l) => JSON.stringify(l.children) === JSON.stringify(QUIET) && l.log_reads === 0;

export const count = (l, args) => l.children.filter((c) => JSON.stringify(c) === JSON.stringify(args)).length;

export const git = (X, args) => execFileSync('git', args, { cwd: X.F.old, encoding: 'utf8' }).trim();

// Each check: cycle 0 and a quiet line, the change at t, then the first line whose key differs from
// cycle 0's, which must come by line N (the snapshot running at t may already catch it). t is
// taken once change() has returned: moving main is two git commands, and a snapshot that starts
// while they run may read the old sha.
export async function keyChange(X, w, change) {
  await untilLine(w, (l) => l.cycle >= 1, 'a quiet line');
  change();
  const t = Date.now(); // the change is done: a snapshot started after this must see it
  const N = await afterChange(w, t);
  const k0 = w.lines()[0].key;
  const hit = await untilLine(w, (l) => l.key !== k0, 'a line with a new key');
  assert.ok(hit.cycle <= N, `the key changed on cycle ${hit.cycle}, after the first snapshot started after the change (${N})`);
  return hit;
}
