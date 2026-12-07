// Final review C of PR #877, F1: at the plan stage the kit read no spec record and no spec draft, so a
// spec rewritten after its approval (web-311), or a new spec-2.md that is CHANGES with an undisposed
// Critical (web-312), rode through on a standing approve-plan. The plan stage now reads the spec it
// builds on again: the spec committed at the head is the draft approve-spec approved, and the spec's
// records at the head are read as the spec stage reads them.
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
    const cases = [
      ['web-310-control', null, null],
      ['web-311-spec-rewritten', rewrite, /web-311-spec-rewritten's spec\.md at [0-9a-f]{12} is not the draft a-\S+ approved/],
      ['web-312-spec-dissent', dissent, /the spec it builds on: spec-2\.md is no named APPROVE/],
    ];
    const wts = new Map();
    for (const [id] of cases) {
      S.add(id);
      const wt = S.branch(id);
      wts.set(id, wt);
      S.reviewed(id, wt, 'spec');
      S.ask(id);
    }
    assert.deepEqual(S.sweep().approved.map((a) => a.ticket).sort(), cases.map(([id]) => id).sort(), 'each spec is standing-approved first');
    const sent = new Map();
    for (const [id, after] of cases) {
      const wt = wts.get(id);
      after?.(id, wt);
      S.reviewed(id, wt, 'plan');
      sent.set(id, S.send(id, `${id}: plan reviewed, please approve`));
    }
    const r = S.sweep();
    assert.deepEqual(outcomes(S, cases.map(([id, , why]) => [id, why]), sent, r, 'approve-plan'), []);
  } finally { S.F.done(); }
});
