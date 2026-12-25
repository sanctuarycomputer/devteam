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
import { cliRead } from './lib/cli-source.mjs';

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

test('a wait a look ends starts no messages child for its report: the signals are scored from the last snapshot, and the owner line it said wakes no later wait as a signal (kit-600 final-2 F1)', async (t) => {
  const X = fixture('mw-look-report');
  t.after(() => X.F.done());
  const fold = path.join(fs.mkdtempSync(path.join(X.F.base, 'fold-')), 'fold.jsonl');
  // a minute's cycle: only a look ends it; the owner's line moves the log key past the startup snapshot's
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000', DEVTEAM_TEST_FOLD_TRACE: fold });
  try {
    await untilLine(w, (l) => l.cycle === 0, 'the startup snapshot');
    const id = X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail: 'the owner, for a look', severity: 1, valence: 0 }, 0);
    const { code, out } = await w.done;
    assert.equal(code, 0);
    assert.ok(out.startsWith(`something needs you:\n  1 new line(s) from the owner: ${id} `), out);
    const kids = new Set(cliRead(fs.readFileSync, fs, fold, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => l.cmd === 'messages').map((l) => l.pid));
    assert.equal(kids.size, 1, `only the startup snapshot's messages child, none for the report: ${kids.size}`);
    assert.match(out, /^signals since the last tick: /m, `the report still says the signals:\n${out}`);
    assert.doesNotMatch(out, /signals couldn't be read/, out);
  } finally { w.kill(); }
  // the owner's note is a signal the look's report never scored: the next wait, to its tick, doesn't wake
  // on it, and its report marks it as woken, so a later wait (wait-since moved) doesn't either
  const w2 = startWait(X, {}, 0.1);
  try {
    const { code, out } = await w2.done;
    assert.equal(code, 0);
    assert.doesNotMatch(out, /a signal needs you/, `the line the look said woke the next wait as a signal:\n${out}`);
    const marks = JSON.parse(cliRead(fs.readFileSync, fs, path.join(X.F.old, 'docs/devteam/run/wait-signals.json'), 'utf8'));
    assert.ok(Object.keys(marks.keys).includes('note:web'), `its report marks the signal: ${JSON.stringify(marks)}`);
    assert.match(out, /^ {4}\d\.\d\d {2}"note:web" {2}owed an answer by /m, `its report still shows the signal, never drops it:\n${out}`);
  } finally { w2.kill(); }
});

// The guards on a signal whose items a report said (ruling m-20261216-035829246-supervisor): n owner
// notes on one subject said under the wait's since (run/wait-since and run/wait-said, as a look's report
// writes them), and unsaid more on it written before that since, so no line is new to the wait; a wait
// of 0.1 min then wakes on the signal or waits out its tick.
const saidCase = async (name, n, unsaid) => {
  const X = fixture(name);
  try {
    const ids = [];
    for (let i = 0; i < n + unsaid; i++) ids.push(X.F.hand('owner', { type: 'observation', subject: 'said', kind: 'note', detail: `note ${i}`, severity: 1, valence: 0 }, 120000 - i));
    const since = Date.now() - 1000;
    write(path.join(X.F.old, 'docs/devteam/run/wait-since'), `${since}\n`);
    write(path.join(X.F.old, 'docs/devteam/run/wait-said'), `${JSON.stringify({ since, ids: ids.slice(0, n) })}\n`);
    const { code, out } = await startWait(X, {}, 0.1).done;
    assert.equal(code, 0);
    return out;
  } finally { X.F.done(); }
};
const SIGNAL_WOKE = /^a signal needs you /m;

test('a signal whose 50 items a report said wakes no wait, and shows at its report (the most a key carries ids for)', async () => {
  const out = await saidCase('mw-said-all', 50, 0);
  assert.doesNotMatch(out, SIGNAL_WOKE, out);
  assert.match(out, /^ {4}\d\.\d\d {2}"note:said" {2}owed an answer by /m, `the report shows it:\n${out}`);
});

test('a signal with one item no report said still wakes the wait', async () => {
  const out = await saidCase('mw-said-part', 2, 1);
  assert.match(out, SIGNAL_WOKE, out);
  assert.match(out, /"note:said"/, out);
});

test('a signal of 51 items, every one said, wakes the wait: past the cap the child gives no ids, and the wait fails open', async () => {
  const out = await saidCase('mw-said-cap', 51, 0);
  assert.match(out, SIGNAL_WOKE, out);
  assert.match(out, /"note:said"/, out);
});

// The fail-open checks behind the guards (final-3 and final-3b): each case here wakes the wait, or says
// why it can't score, where the check undone would hold a key back or fail quietly.
const said = (X, ids) => {
  const since = Date.now() - 1000;
  write(path.join(X.F.old, 'docs/devteam/run/wait-since'), `${since}\n`);
  write(path.join(X.F.old, 'docs/devteam/run/wait-said'), `${JSON.stringify({ since, ids })}\n`);
};
// the time a hand-written line's id carries (o-YYYYMMDD-HHMMSSmmm-…)
const atOf = (id) => { const m = /^o-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)(\d{3})-/.exec(id); return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.${m[7]}Z`; };

test('a key whose kept item is a line its ids don\'t hold (a source_key written as a number) still wakes, every line said: the ids fail open', async (t) => {
  const X = fixture('mw-said-mixed');
  t.after(() => X.F.done());
  // the number's line first: the day's slot for the owner keeps it, and salienceOf keys it "7" as it keys
  // the string's line, which is the only one signalKeyOf files under "7"
  const a = X.F.hand('owner', { type: 'observation', subject: 'mixed', kind: 'note', source_key: 7, detail: 'as a number', severity: 1, valence: 0 }, 120000);
  const b = X.F.hand('owner', { type: 'observation', subject: 'mixed', kind: 'note', source_key: '7', detail: 'as a string', severity: 1, valence: 0 }, 119000);
  said(X, [a, b]);
  const { code, out } = await startWait(X, {}, 0.1).done;
  assert.equal(code, 0);
  assert.match(out, SIGNAL_WOKE, out);
  assert.match(out, /"7"/, out);
});

test('a key already in the marks whose lines a report said is decided as before: risen past its mark, it wakes the wait', async (t) => {
  const X = fixture('mw-said-marked');
  t.after(() => X.F.done());
  // marked when it stood at S 0.1, two hours' lines since, every one said: risen by RISEN (0.2) or more, the
  // old rule wakes on it, where a key new to the marks would be held back as said
  const old = X.F.hand('owner', { type: 'observation', subject: 'marked', kind: 'note', detail: 'the first', severity: 1, valence: 0 }, 2 * 3600000);
  const neu = X.F.hand('owner', { type: 'observation', subject: 'marked', kind: 'note', detail: 'a newer one', severity: 1, valence: 0 }, 120000);
  const ago = Date.now() - 90 * 60000;
  write(path.join(X.F.old, 'docs/devteam/run/wait-signals.json'), `${JSON.stringify({ keys: { 'note:marked': { at: ago, s: 0.1, since: atOf(old), from: ago, newest: Date.parse(atOf(old)) } }, woke: [], deferred: [] })}\n`);
  said(X, [old, neu]);
  // the two-hour-old line raises high findings (salient-unanswered, owner-unread): acked, as the fixture
  // acks its own, so the report is the signal's
  for (const x of JSON.parse(X.F.sup(['metrics', '--json'])).findings.filter((y) => y.severity === 'high')) X.F.sup(['ack', x.kind, x.subject, '--reason', 'test']);
  const { code, out } = await startWait(X, {}, 0.1).done;
  assert.equal(code, 0);
  assert.match(out, SIGNAL_WOKE, out);
  assert.match(out, /"note:marked"/, out);
});

test('a wait a look ends before any snapshot read the signals says why its report has none', async (t) => {
  const X = fixture('mw-look-unread');
  t.after(() => X.F.done());
  // every messages child fails, so no snapshot scores the signals; a minute's cycle, so a look ends it
  const w = startWait(X, { DEVTEAM_TEST_WAIT_CYCLE_MS: '60000', DEVTEAM_TEST_WAIT_FAIL_MESSAGES: '99' });
  try {
    await untilLine(w, (l) => l.cycle === 0, 'the startup snapshot');
    const id = X.F.hand('owner', { type: 'observation', subject: 'web', kind: 'note', detail: 'the owner, for a look', severity: 1, valence: 0 }, 0);
    const { code, out } = await w.done;
    assert.equal(code, 0);
    assert.ok(out.startsWith(`something needs you:\n  1 new line(s) from the owner: ${id} `), out);
    assert.match(out, /^the signals couldn't be read, or their wake marks kept \("no snapshot has read them yet; the next wait does"\): signals --json$/m, out);
  } finally { w.kill(); }
});
