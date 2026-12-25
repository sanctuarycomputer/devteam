// Whether the processes under a pane's agent are at work (paneWorkCpu), read from /proc/<pid>/stat a
// second apart. The kernel floors a process's utime, stime, cutime and cstime to a tick each on its own,
// so under a millisecond of an idle child's CPU can move two of them at once: that is no work (kit-1463).
// The real functions over a fixture /proc. The clock and the one-second wait are stand-ins: the wait
// writes the second read's counters, so nothing here depends on real time. No tmux, no real process.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitDecls, textFns } from './lib/kit-code.mjs';

const kit = fileURLToPath(new URL('../docs/devteam', import.meta.url));
// looked up once; each run of the kit below starts them afresh
const PARTS = kitDecls(kit, [/^BG_/, 'procReads', 'readProcTable', 'procTreeTicks', 'procReadsNow', 'paneWorkCpu']);
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cpu-read-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));

const AGENT = 100;
let boxes = 0;
// a box whose pane 100 is the agent; a process is { pid: [utime, stime, cutime, cstime, start] }, a child of
// the agent unless ppid names another, started at tick 5000 + pid unless start says; with fewer than four
// counters its row ends there
function box() {
  const dir = path.join(base, String(++boxes));
  const proc = path.join(dir, 'proc');
  const file = path.join(dir, 'run', 'bg-work', 'w.json');
  let now = 1e12;
  let late = 0;
  const waits = [];
  const write = (procs, ppid = {}) => {
    fs.rmSync(proc, { recursive: true, force: true });
    for (const [pid, f] of Object.entries({ [AGENT]: [900, 90, 0, 0], ...procs })) {
      fs.mkdirSync(path.join(proc, pid), { recursive: true });
      const parent = Number(pid) === AGENT ? 1 : ppid[pid] ?? AGENT;
      const rest = f.length < 4 ? '' : ` 20 0 11 0 ${f[4] ?? 5000 + Number(pid)} 1000 100`;
      fs.writeFileSync(path.join(proc, pid, 'stat'), `${pid} (node (x) y) S ${parent} 1 1 0 -1 4194560 10 0 0 0 ${f.slice(0, 4).join(' ')}${rest}\n`);
    }
  };
  // one run of the kit: its first read sees `first`; a second later its second read sees `second`
  const read = (first, second = null, ppid = {}) => {
    write(first, ppid);
    const { paneWorkCpu } = textFns(PARTS, ['paneWorkCpu'], {
      fs, path, process: { env: { DEVTEAM_PROC: proc }, pid: 1 }, runDir: path.join(dir, 'run'),
      SHELLS: new Set(['sh', 'bash']), stdioServer: () => false, tmuxTarget: (w) => w, resolvePane: (t) => ({ target: t }), sh: () => String(AGENT),
      Date: { now: () => now }, Int32Array, SharedArrayBuffer,
      Atomics: { wait: (a, i, v, ms) => { waits.push(ms); now += ms + late; write(second, ppid); } },
    }, [/^(?!paneWorkCpu$)/]);
    return paneWorkCpu('w');
  };
  return { read, waits, file, pass: (ms) => { now += ms; }, lateBy: (ms) => { late = ms; }, saved: () => JSON.parse(fs.readFileSync(file, 'utf8')) };
}
// one cold read: two /proc reads a second apart
function cold(first, second, ppid) {
  const b = box();
  const busy = b.read(first, second, ppid);
  assert.deepEqual(b.waits, [1000], 'read twice, a second apart');
  return busy;
}

test('an idle child whose counters round up in the same second is not at work', () => {
  assert.equal(cold({ 101: [1, 0, 0, 0] }, { 101: [2, 1, 0, 0] }), false, 'utime and stime, a tick each');
  assert.equal(cold({ 101: [1, 0, 3, 1] }, { 101: [2, 1, 4, 2] }), false, 'all four, a tick each (it reaped a short command)');
  assert.equal(cold({ 101: [1, 0, 0, 0], 102: [7, 2, 0, 0] }, { 101: [2, 1, 0, 0], 102: [8, 3, 0, 0] }), false, 'two idle children at once');
  assert.equal(cold({ 101: [1, 0, 0, 0], 102: [7, 2, 0, 0] }, { 101: [2, 0, 0, 0], 102: [8, 3, 0, 0] }, { 102: 101 }), false, 'an idle child and its own idle child');
});

test('a busy worker reads as at work on the same one-second read', () => {
  assert.equal(cold({ 101: [50, 5, 0, 0] }, { 101: [130, 25, 0, 0] }), true, 'a child burning CPU');
  assert.equal(cold({ 101: [50, 5, 0, 0] }, { 101: [52, 5, 0, 0] }), true, 'two ticks of utime: over a tick used for sure');
  assert.equal(cold({ 101: [50, 5, 0, 0] }, { 101: [50, 7, 0, 0] }), true, 'two ticks of stime');
  assert.equal(cold({ 101: [1, 0, 40, 5] }, { 101: [1, 0, 42, 5] }), true, 'a runner whose reaped children did the work');
  assert.equal(cold({ 101: [1, 0, 40, 5] }, { 101: [1, 0, 40, 7] }), true, 'a runner whose reaped children worked in the kernel');
  assert.equal(cold({ 101: [1, 0, 0, 0] }, { 101: [1, 0, 0, 0], 102: [1, 1, 0, 0] }, { 102: 101 }), true, 'a process started since: all its ticks are its own');
  assert.equal(cold({ 101: [900, 90, 0, 0] }, { 101: [1, 1, 0, 0, 9000] }), true, 'a process started since on a pid used again');
  assert.equal(cold({ 101: [1, 1, 0, 0], 102: [1, 1, 0, 0], 103: [1, 1, 0, 0] }, { 101: [2, 2, 0, 0], 102: [2, 2, 0, 0], 103: [2, 1, 0, 0] }), true, 'five ticks over several light processes');
});

test('under two ticks in all is no work, as before', () => {
  assert.equal(cold({ 101: [1, 0, 0, 0] }, { 101: [2, 0, 0, 0] }), false, 'one tick');
  assert.equal(cold({ 101: [1, 0, 0, 0] }, { 101: [1, 0, 0, 0], 102: [1, 0, 0, 0] }), false, 'one tick of a new process');
  assert.equal(cold({ 101: [900, 90, 0, 0] }, { 101: [900, 90, 0, 0] }), false, 'none');
  assert.equal(cold({ 101: [1, 0, 0, 0] }, { 101: [90] }), false, 'a row cut short: nothing claimed');
});

test('a second read that comes late, on a loaded machine, still needs a tick a second', () => {
  for (const [ticks, busy] of [[4, false], [5, true]]) {
    const b = box();
    b.lateBy(4000);
    assert.equal(b.read({ 101: [1, 0, 0, 0] }, { 101: [1 + ticks, 0, 0, 0] }), busy, `${ticks} ticks in five seconds`);
  }
});

test('the next read, against the saved one: its bar is a tick a second, never under five', () => {
  const b = box();
  assert.equal(b.read({ 101: [1, 0, 0, 0] }, { 101: [2, 1, 0, 0] }), false, 'the cold read');
  assert.deepEqual([b.saved().busy, b.saved().cpu], [false, { '101:5101': 3 }], 'saved as before: the sum by pid and start');
  b.pass(6000);
  assert.equal(b.read({ 101: [6, 2, 0, 0] }), false, 'five ticks in six seconds');
  b.pass(6000);
  assert.equal(b.read({ 101: [11, 3, 0, 0] }), true, 'six ticks in six seconds');
  assert.equal(b.waits.length, 1, 'no second read after the cold one');
});

test('a saved read under five seconds before this one: two rounded ticks are no work, five are', () => {
  for (const [ticks, busy] of [[2, false], [4, false], [5, true]]) {
    const b = box();
    b.read({ 101: [1, 0, 0, 0] }, { 101: [1, 0, 0, 0] });
    // an older kit's file with no answer of its own
    const { busy: _, ...old } = b.saved();
    fs.writeFileSync(b.file, JSON.stringify(old));
    b.pass(1000);
    assert.equal(b.read({ 101: [1 + ticks, 0, 0, 0] }), busy, `${ticks} ticks in a second`);
  }
});
