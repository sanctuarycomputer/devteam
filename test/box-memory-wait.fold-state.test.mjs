// kit-600: what a supervisor's wait reads from its messages child (messages --open --to supervisor
// --json --with-wait-state), so it folds no log itself: the same open messages as messages --json, the
// due state retro --due and recurring due give, and the run without the flag as before; the heartbeat
// carries the fleet's hold the child gave and folds nothing; and writeHostClaim's other caller still
// works the hold out. One fixture (20,000 lines and more, box-memory-wait.fold's) is built once and the
// tests run on it in order: F2 only reads, F3 and F4 park the fleet for a move (F4 needs F3's claim).
// A failing part of the child: box-memory-wait.fold-signals; a signal falling due: box-memory-wait.fold-overdue.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MESSAGES, startWait, untilLine } from './lib/wait-trace.mjs';
import { HERE, folds, foldFixture } from './fixtures/box-memory-wait-fold/build.mjs';

const PLAIN = MESSAGES.filter((a) => a !== '--with-wait-state');

let X;
before(() => { X = foldFixture('mw-fold-state'); });
after(() => X?.F.done());
const claim = () => {
  const raw = execFileSync('git', ['cat-file', 'commit', 'refs/devteam/host'], { cwd: X.F.org, encoding: 'utf8' });
  return JSON.parse(raw.slice(raw.indexOf('\n\n') + 2));
};

test('F2: the state child prints the open messages messages --json prints, the retro and recurring due state their commands give, and the plain run prints what main prints', () => {
  const plain = X.kit(PLAIN);
  assert.equal(plain.status, 0, plain.err);
  assert.equal(plain.out, fs.readFileSync(path.join(HERE, 'expected-messages.json'), 'utf8'), 'messages --open --to supervisor --json, byte for byte as at main');
  assert.equal(X.kit(PLAIN.slice(0, -1)).out, fs.readFileSync(path.join(HERE, 'expected-messages.txt'), 'utf8'), 'and its text, byte for byte as at main');
  const r = X.kit(MESSAGES);
  assert.equal(r.status, 0, r.err);
  const s = JSON.parse(r.out);
  assert.deepEqual(s.messages, JSON.parse(plain.out), 'the same open messages');
  const retro = X.kit(['retro', '--due']);
  assert.equal(retro.status, 0, 'a retro is due');
  assert.equal(s.retro_due.due, true, 'the retro is due by the child too');
  assert.equal(`due: ${s.retro_due.reasons.join('; ')}\n`, retro.out, 'the reasons retro --due gives');
  const checks = JSON.parse(X.kit(['recurring', 'due', '--json']).out).checks;
  assert.equal(checks.length, 1);
  assert.deepEqual(s.recurring_due, { next: checks[0].next, problem: null }, 'the earliest next time recurring due gives');
  assert.equal(s.fleet, null, 'a running fleet holds no claim mark');
  // the flag only as the wait runs it
  for (const args of [PLAIN.filter((a) => a !== '--open'), PLAIN.filter((a) => a !== '--json'), ['messages', '--open', '--to', 'mw-01-pane', '--json']]) {
    const bad = X.kit([...args, '--with-wait-state']);
    assert.equal(bad.status, 1, args.join(' '));
    assert.match(bad.err, /messages --with-wait-state needs --open --to supervisor --json/);
  }
  const worker = X.kit(MESSAGES, { DEVTEAM_ROLE: 'worker' });
  assert.notEqual(worker.status, 0, 'refused to a worker');
  assert.match(worker.err, /supervisor/, worker.err);
  assert.equal(worker.out, '', 'and it prints no state');
  // the fold trace sees a thread fold too, so a wait's would show
  const ft = path.join(X.F.base, 'folds-f2.jsonl');
  assert.equal(X.kit(['thread', 'list', '--waiting'], { DEVTEAM_TEST_FOLD_TRACE: ft }).status, 0);
  assert.deepEqual(folds(ft).map((f) => [f.cmd, f.fold]), [['thread', 'thread']], 'one thread fold, traced');
});

test('F3: a fleet parked for a move keeps its claim\'s mark through the wait\'s heartbeat, which rewrites the claim and folds nothing', async () => {
  X.F.sup(['fleet', 'park', '--move', '--reason', 'moving the fold fixture']);
  const was = claim();
  assert.equal(was.fleet, 'park', 'the move is on the claim');
  // the heartbeat is due at the wait's start (its last check over HOST_REFRESH_MS ago), and the claim's
  // own heartbeat too, so the claim is written again, with the fleet the wait passes
  const hf = path.join(X.F.old, 'docs/devteam/run/host-claim.json');
  const old = new Date(Date.now() - 11 * 60000);
  fs.writeFileSync(hf, JSON.stringify({ ...JSON.parse(fs.readFileSync(hf, 'utf8')), checked: old.getTime(), at: old.toISOString() }));
  const ft = path.join(X.F.base, 'folds-f3.jsonl');
  const w = startWait(X, { DEVTEAM_TEST_FOLD_TRACE: ft });
  try {
    await untilLine(w, (l) => l.cycle >= 1, 'two snapshots');
    // first, so it is this check that fails while the heartbeat folds
    assert.deepEqual(folds(ft).filter((f) => f.pid === w.child.pid), [], 'no fold in the wait');
    assert.ok(JSON.parse(fs.readFileSync(hf, 'utf8')).checked > Date.now() - 5 * 60000, 'the heartbeat ran');
    const now = claim();
    assert.ok(now.at > was.at, `the claim was written again (${was.at} -> ${now.at})`);
    assert.equal(now.fleet, 'park', 'the claim still says the fleet moves');
  } finally { w.kill(); }
});

test('F4: writeHostClaim\'s other caller, fleet host --take, still works the fleet out: a parked move stays on the claim', () => {
  assert.equal(claim().fleet, 'park', 'F3 left the fleet parked for a move');
  const said = X.F.owner(['fleet', 'host', '--take']);
  assert.match(said, /now supervises this repo/);
  assert.equal(claim().fleet, 'park', 'the claim --take wrote says the fleet moves');
});
