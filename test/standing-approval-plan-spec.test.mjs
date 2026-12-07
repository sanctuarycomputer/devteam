// Final review C of PR #877, F1: at the plan stage the kit read no spec record and no spec draft, so a
// spec rewritten after its approval (web-311), or a new spec-2.md that is CHANGES with an undisposed
// Critical (web-312), rode through on a standing approve-plan. The plan stage now reads the spec it
// builds on again: the spec committed at the head is the draft approve-spec approved, and the spec's
// records at the head are read as the spec stage reads them.
// Final reviews G F3 and H F2: a spec approval that was corrected (here the supervisor's own, by
// correct --retro) no longer carries a standing approve-plan (web-313). Final review G F2: a commit
// that lands on the branch while the sweep reads (the test hook DEVTEAM_TEST_STANDING_COMMIT) leaves
// the request, a new record by the head re-check (web-314) and a changed spec by the spec re-check
// (web-315), each by its own reason.
// Final reviews I F1 and J F1: a spec approval made the decide-then-act way, whose decision was
// corrected (correct refuses the act), is no ground for a standing plan approval (web-316), nor is an
// approve-spec decision corrected before any act was logged (web-317). Final review I F2: lines added
// under the spec's ## Rulings after its approval change the spec, so they leave the request (web-401).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { setup, outcomes, TDIR, finding, recordText, SPEC } from './lib/standing-fixture.mjs';

test("at the plan stage the spec it builds on is read again: rewritten since its approval, or a new spec record that dissents, is the supervisor's", () => {
  const S = setup('standing-plan-spec');
  try {
    const at = (wt) => S.F.g(['rev-parse', 'HEAD'], wt);
    // C's probes: after the spec's standing approval, the spec rewritten with no review or self-check
    // (web-311), or a new spec-2.md that is CHANGES with an undisposed Critical (web-312)
    const rewrite = (id, wt) => { write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- the import now deletes every existing user row first\n')); S.commit(wt, `${id}: spec rewritten`); };
    const dissent = (id, wt) => { write(path.join(TDIR(wt, id), 'reviews/spec-2.md'), recordText({ title: '# Spec review, pass 2', reviewer: 'reviewer-c', body: finding('Critical', ''), verdict: 'CHANGES', at: at(wt) })); S.commit(wt, `${id}: spec review 2`); };
    // I's web-401: after the spec's standing approval, the worker adds a "ruling" of its own
    const rulings = (id, wt) => { write(path.join(TDIR(wt, id), 'spec.md'), `${SPEC(id)}\n## Rulings\n\n- the import now deletes every existing user row first\n`); S.commit(wt, `${id}: spec rulings`); };
    const cases = [
      ['web-310-control', null, null],
      ['web-311-spec-rewritten', rewrite, /web-311-spec-rewritten's spec\.md at [0-9a-f]{12} is not the draft a-\S+ approved/],
      ['web-312-spec-dissent', dissent, /the spec it builds on: spec-2\.md is no named APPROVE/],
      ['web-313-spec-approval-corrected', null, /its approve-spec a-\S+ was corrected: its approvals are yours/],
      ['web-314-record-mid-sweep', null, /ticket\/web-314-record-mid-sweep moved while the kit read its records/],
      ['web-315-spec-mid-sweep', null, /web-315-spec-mid-sweep's spec\.md changed while the kit read its records/],
      ['web-316-decision-corrected', null, /its approve-spec a-\S+ carried out d-\S+, which was corrected: its approvals are yours/],
      ['web-401-rulings-added', rulings, /web-401-rulings-added's spec\.md at [0-9a-f]{12} is not the draft a-\S+ approved \(changed since, ## Rulings included\)/],
    ];
    // the supervisor approves web-313's spec itself, then corrects that approval; web-316's by a
    // decision and its act, then corrects the decision; web-317's decision is corrected before any act
    const own = 'web-313-spec-approval-corrected';
    const byDecision = 'web-316-decision-corrected';
    const mine = new Set([own, byDecision]);
    // web-317 asks for its spec only after its approve-spec decision is corrected, with no act logged
    const decisionOnly = 'web-317-decision-only-corrected';
    S.add(decisionOnly);
    S.reviewed(decisionOnly, S.branch(decisionOnly), 'spec');
    const wts = new Map();
    for (const [id] of cases) {
      S.add(id);
      const wt = S.branch(id);
      wts.set(id, wt);
      S.reviewed(id, wt, 'spec');
      if (!mine.has(id)) S.ask(id);
    }
    assert.deepEqual(S.sweep().approved.map((a) => a.ticket).sort(), cases.map(([id]) => id).filter((id) => !mine.has(id)).sort(), 'each spec but the supervisor\'s own is standing-approved first');
    S.F.sup(['act', '--class', 'approve-spec', '--refs', own, '--', 'read the whole spec']);
    const [ownAct] = S.acts(own, 'approve-spec');
    S.F.sup(['correct', ownAct.id, '--reason', 'the spec misses the backfill', '--retro']);
    const decisionOf = (id) => JSON.parse(S.F.sup(['log', '--type', 'decision', '--json'])).find((d) => d.class === 'approve-spec' && (d.refs ?? []).includes(id));
    for (const id of [byDecision, decisionOnly]) S.F.sup(['decide', '--class', 'approve-spec', '--refs', id, '--', 'approve the spec: read it whole']);
    S.F.sup(['act', '--decision', decisionOf(byDecision).id, '--', 'approved the spec']);
    assert.equal(S.acts(byDecision, 'approve-spec').length, 1, 'the decision is carried out');
    for (const id of [byDecision, decisionOnly]) S.F.sup(['correct', decisionOf(id).id, '--reason', 'the spec misses the backfill', '--retro']);
    const sent = new Map();
    for (const [id, after] of cases) {
      const wt = wts.get(id);
      after?.(id, wt);
      S.reviewed(id, wt, 'plan');
      sent.set(id, S.send(id, `${id}: plan reviewed, please approve`));
    }
    // a commit lands mid-sweep: a new plan record on web-314's branch, a changed spec on web-315's
    sent.set(decisionOnly, S.send(decisionOnly, `${decisionOnly}: reviewed, please approve`));
    const r = S.sweep({ DEVTEAM_TEST: '1', DEVTEAM_TEST_STANDING_COMMIT: 'web-314-record-mid-sweep:reviews/plan-2.md,web-315-spec-mid-sweep:spec.md' });
    const wrong = [...outcomes(S, cases.map(([id, , why]) => [id, why]), sent, r, 'approve-plan'), ...outcomes(S, [[decisionOnly, /the approve-spec decision d-\S+ naming it was corrected: its approvals are yours/]], sent, r, 'approve-spec')];
    // the standing act names the commit its records were read at, the branch's head then (final review H)
    const [plan] = S.acts('web-310-control', 'approve-plan');
    const head = S.F.g(['rev-parse', 'HEAD'], wts.get('web-310-control'));
    if (plan && plan.records_at !== head) wrong.push(`web-310-control: records_at ${plan.records_at}, not the head ${head}`);
    assert.deepEqual(wrong, []);
  } finally { S.F.done(); }
});
