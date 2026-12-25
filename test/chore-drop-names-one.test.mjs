// A chore drop ends only the chore it drops (kit-1399): chore drop writes the chore in refs, and
// a drop whose refs name a chore counts for that chore alone, whatever others its words name. A
// drop an older kit wrote, naming no chore in refs, still counts for the chore its words name.
// With it, from kit-177's final-1b: chore ask refuses when the PR the tick saw is gone, its refusal
// with chore_idle_open at 0 says idle questions are off, and drop --approved's words no longer say a
// drop's words end every chore they name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { D, chores } from './fixtures/chore-idle/lib.mjs';

test('kit-1399: a drop names one chore', async (t) => {
  const C = chores('k1399-drop');
  C.set({ chore_idle_open: 50 });
  const has = (slug) => C.moves().some((m) => m.subject === `chore:${slug}`);

  await t.test('N1: chore drop a --reason "replaced by chore-b" ends a and leaves b standing', () => {
    C.branch('a', 5);
    C.branch('b', 5);
    C.tick();
    assert.ok(has('a') && has('b'), 'both chores are open before the drop');
    C.ok(['chore', 'drop', 'a', '--reason', 'replaced by chore-b']);
    assert.deepEqual(C.drops().at(-1).refs, ['chore-a']);
    C.tick();
    assert.equal(has('a'), false, 'the dropped chore ends');
    assert.equal(has('b'), true, 'chore-b, named only in the reason, still stands');
    C.ok(['chore', 'pr', 'b', '--title', 'B']); // and chore pr does not call it dropped
  });

  await t.test('N2: an older kit\'s drop, its chore only in its words (refs naming a ticket), still ends it', () => {
    C.branch('old', 5);
    C.tick();
    assert.ok(has('old'), 'open before the drop');
    C.hand({ type: 'decision', class: 'chore-drop', what: 'Drop chore-old (no PR): its worktree is removed.', rationale: 'no PR', refs: ['kit-203-door-answer-picks-a-choice'], reversible: true, authority: 'constitution' }, D / 24);
    C.tick();
    assert.equal(has('old'), false, 'the drop its words name ends it');
  });

  await t.test('N3: a drop with no refs at all counts by its words too', () => {
    C.branch('bare', 5);
    C.tick();
    assert.ok(has('bare'), 'open before the drop');
    C.hand({ type: 'decision', class: 'chore-drop', what: 'dropped chore-bare: stale', rationale: 'stale', reversible: true, authority: 'constitution' }, D / 24);
    C.tick();
    assert.equal(has('bare'), false, 'a refs-less drop names its chore by its words');
  });

  await t.test('N4: chore ask refuses when the tick saw an open PR and none is open now', () => {
    C.branch('gone', 5);
    const f = C.pr('gone', 5);
    C.tick();
    fs.rmSync(f); // closed or merged since the tick
    C.no(['chore', 'ask', 'gone'], /its PR was closed or merged since the last tick \(run observe-metrics, then look again\)/);
    C.tick();
    const Q = C.ok(['chore', 'ask', 'gone']); // the next tick reads it with no PR, and the question says so
    assert.match(C.q(Q).context, /- PR: no PR yet\./);
    C.withdraw();
  });

  await t.test('N5: with chore_idle_open at 0, chore ask says idle questions are off', () => {
    C.set({ chore_idle_open: 0 });
    C.branch('off', 5);
    C.tick();
    C.no(['chore', 'ask', 'off'], /idle questions are off \(chore_idle_open is 0\)/);
    C.set({ chore_idle_open: 50 });
  });

  await t.test('N6: chore drop --approved refuses a reason naming another chore, saying the answer approves this chore alone', () => {
    C.branch('appr', 5);
    const Q = C.idleQ('chore-appr', 2 * D);
    C.answer(Q, 'Drop it', D);
    const r = C.run(['chore', 'drop', 'appr', '--approved', Q, '--reason', 'became chore-other']);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /--reason names chore-other, and the owner's answer approves dropping chore-appr alone; say it another way/);
    assert.doesNotMatch(r.err, /end every chore/, 'no longer claims a drop ends every chore its words name');
  });
});
