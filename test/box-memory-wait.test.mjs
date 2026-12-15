// A supervisor's wait skips its log read and its messages child while the log key holds (kit-594):
// a quiet cycle starts only metrics and folds nothing; a log append, a new log file or main moving
// changes the key and reads once; findings from panes and time still wake it on the next cycle; and
// its memory holds over many cycles. Each check drives a real wait and reads its trace
// (DEVTEAM_TEST_WAIT_TRACE: one JSON line per snapshot), with short cycles (DEVTEAM_TEST_WAIT_CYCLE_MS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line, write } from './lib/kit.mjs';
import { TICKET, QUIET, MESSAGES, fixture, phaseLine, startWait, untilLine } from './lib/wait-trace.mjs';
import { count, git, isQuiet, keyChange } from './lib/kit-1205-box-memory-wait.mjs';

test('quiet cycles start only the metrics child and fold no log; the key holds while nothing changes', async (t) => {
  const X = fixture('mw-quiet');
  t.after(() => X.F.done());
  const w = startWait(X);
  try {
    await untilLine(w, (l) => l.cycle >= 3, 'four snapshots');
    const L = w.lines();
    assert.equal(L[0].log_reads, 0, 'the first snapshot folds nothing in the wait: its messages child reads the log (kit-600)');
    assert.equal(count(L[0], MESSAGES), 1, 'and starts messages once');
    assert.equal(count(L[0], ['metrics', '--json']), 1);
    for (const l of L.slice(1, 4)) {
      assert.deepEqual(l.children, QUIET, `cycle ${l.cycle} starts only metrics`);
      assert.equal(l.log_reads, 0, `cycle ${l.cycle} folds nothing`);
    }
    assert.equal(L[1].key, L[2].key, 'equal with nothing changed');
    assert.equal(L[0].key, L[1].key);
    assert.equal(L[1].key.split('\n')[0], `main ${git(X, ['rev-parse', 'origin/main'])}`, "the key starts with main's sha");
    assert.ok(w.child.exitCode === null, 'still waiting');
  } finally { w.kill(); }
});

test('an append to run/log changes the key, folds nothing in the wait and starts messages once', async (t) => {
  const X = fixture('mw-append');
  t.after(() => X.F.done());
  const w = startWait(X);
  try {
    const hit = await keyChange(X, w, () => phaseLine(X.F, 'build', 'build', { note: 'ping' }));
    assert.equal(hit.log_reads, 0, 'no fold in the wait (kit-600)');
    assert.equal(count(hit, MESSAGES), 1, 'one messages child');
    assert.equal(count(hit, ['metrics', '--json']), 1, 'one metrics child');
    assert.equal(hit.children.length, 2);
    const entry = (k) => k.split('\n').find((l) => l.startsWith(`run/${TICKET}.jsonl `));
    assert.ok(entry(hit.key) && entry(hit.key) !== entry(w.lines()[0].key), 'the appended file\'s entry is what changed');
    assert.equal(hit.key.split('\n')[0], w.lines()[0].key.split('\n')[0], 'main did not move');
    const next = await untilLine(w, (l) => l.cycle === hit.cycle + 1, 'the cycle after');
    assert.ok(isQuiet(next), `the cycle after is quiet: ${JSON.stringify(next)}`);
  } finally { w.kill(); }
});

test('a new file under project/log changes the key', async (t) => {
  const X = fixture('mw-newfile');
  t.after(() => X.F.done());
  const dir = path.join(X.F.old, 'docs/devteam/project/log');
  const file = path.join(dir, 'supervisor-2026-01.jsonl');
  const w = startWait(X);
  try {
    const hit = await keyChange(X, w, () => {
      fs.mkdirSync(dir, { recursive: true });
      write(file, line({ id: 'o-20260115-120000000-supervisor', type: 'observation', op: 'new', at: '2026-01-15T12:00:00.000Z', by: 'supervisor', subject: 'web', kind: 'note', detail: 'a line in a new log file', severity: 1, valence: 0 }));
    });
    assert.match(hit.key, /^project\/supervisor-2026-01\.jsonl \d+ /m, 'the new file is in the key');
    assert.equal(hit.log_reads, 0);
    assert.equal(count(hit, MESSAGES), 1, 'its messages child reads the new file');
  } finally { w.kill(); }
  X.F.ok(X.F.old, ['log-check']);
});
