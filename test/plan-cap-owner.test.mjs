import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { planCapFixture } from './lib/plan-cap-fixture.mjs';

// quality.md §3, end to end, beside plan-cap-ruling.test.mjs: an Owner row bars a plan's landing in
// any latest design or graph record, whatever its verdict or pass (EA F1); the owner's way on says
// where the owner's question stands (DZ X-3); a hand ruling must have seen the record (EA F2);
// --rule writes its ruling only once every other check passes (DZ X-4); a row GitHub renders with no
// leading pipe is read (DZ X-1).

test('an Owner row bars the landing at any verdict and pass; the ruling is written last and must have seen its record', () => {
  const { F, wt, commit, rec, reviews, gate, refused, tick, decide, cardsMove, body, FORGE, runMove, planned } = planCapFixture('capowner');
  try {
    const decisions = () => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).length;

    // EA F1: a pass-1 APPROVE with an Owner row is CHANGES: check-pr, merge and --rule refuse it
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-1.md'), rec(planned, 'APPROVE', [['GO1', 'Owner']]));
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/design-1.md'), rec(planned, 'APPROVE', []));
    commit('pass 1 approves, with an Owner row');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const way = gate(null);
    refused(way, /feature cards: the graph review graph-1\.md has an Owner row \(GO1\), a matter only the owner settles: an Owner row means CHANGES, whatever its Verdict line says \(quality\.md §3\)\. The way on: ask the owner, devteam\.mjs ask --question "plan-cards: project\/reviews\/cards\/graph-1\.md has a matter only the owner settles \(GO1\)\. How should the plan go\?" --goal g-/, 'an APPROVE with an Owner row');
    assert.match(F.fails(['merge', '--plan', 'cards', ...FORGE], F.SUP), /graph-1\.md has an Owner row \(GO1\)/, 'merge --plan refuses it');
    const before = decisions();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: graph-1\.md has an Owner row \(GO1\)/, '--rule refuses it');
    assert.equal(decisions(), before, 'no decision written');
    // the planner's P2 offers the owner's ask; run as offered, the refusal says the question is open
    const msg = F.ok(wt, ['send', 'supervisor', 'cards: graph-1 has an Owner row', '--kind', 'blocked'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'cards' }).split('\n')[0].trim();
    const askMove = cardsMove();
    assert.match(askMove.command, /^ask --question "plan-cards: project\/reviews\/cards\/graph-1\.md has a matter only the owner settles \(GO1\)\. How should the plan go\?" --goal g-\S+ --links '[^']*' --stake 2 --urgency 2 --recommendation "…"$/, JSON.stringify(askMove));
    runMove(askMove, 'keep cards first');
    const qid = JSON.parse(F.sup(['log', '--type', 'question', '--json'])).find((x) => /graph-1\.md has a matter only the owner settles/.test(x.question ?? ''))?.id;
    assert.match(qid ?? '', /^q-/);
    const open = gate(null).said;
    assert.match(open, new RegExp(`The owner's question ${qid} is open: the way on is their answer`), open);
    assert.doesNotMatch(open, /devteam\.mjs ask/, 'asked: no second ask');
    // DZ X-3: answered, the refusal says the answer is in and the honest next step, no ask
    F.owner(['answer', qid, 'yes, cards first']);
    const answered = gate(null).said;
    assert.match(answered, new RegExp(`The owner's answer is in \\(${qid}\\): the way on is to send the planner that answer if it hasn't it yet \\(send plan-cards "…" --kind ruling\\), have the plan revised to it, run a further review pass`), answered);
    assert.doesNotMatch(answered, /devteam\.mjs ask|ask the owner/, 'answered: no ask');
    F.sup(['send', 'plan-cards', `the owner answered ${qid}: cards first`, '--kind', 'ruling', '--re', msg]);
    F.g(['reset', '-q', '--hard', planned], wt);

    // EA F1: a pass-2 CHANGES with an Owner row in the design record: the refusal gives its ask
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important'], ['DO1', 'Owner']]);
    commit('pass 2, an Owner row');
    const p2 = gate(null);
    refused(p2, /feature cards: the latest design review is not APPROVE; design-2\.md has an Owner row \(DO1\), a matter only the owner settles: an Owner row means CHANGES[^]*devteam\.mjs ask --question "plan-cards: project\/reviews\/self-serve-billing\/design-2\.md has a matter only the owner settles \(DO1\)/, 'a pass-2 CHANGES with an Owner row');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EA F2: a hand ruling naming a commit that holds at the head but predates the record
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    const reviewed = commit('passes 1-3 at CHANGES');
    refused(gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${planned.slice(0, 12)}`)), /(graph|design)-3\.md is not in the commit d-\S+ names: a ruling covers only the records it saw/, 'a ruling naming a commit before the record');
    assert.equal(gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${reviewed.slice(0, 12)}`)).status, 0, 'the same ruling at the commit with the records');

    // DZ X-4: --rule refused by another check (the PR's title) writes no decision; a dry run neither
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const n0 = decisions();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', '--no-gates', '--title', 'cards, untitled', '--body-file', body], F.SUP), /PR title must start with "plan-cards: "/);
    assert.equal(decisions(), n0, 'a refused merge writes no ruling');
    const dry = F.sup(['merge', '--plan', 'cards', '--rule', '--dry-run', ...FORGE]);
    assert.match(dry, /dry run: --rule would write decide --class approve-feature-plan --scope plan-cards -- "plan-cards at the pass-3 cap: design-3\.md DC1; graph-3\.md GC1 fixed at [0-9a-f]{40}; no further pass \(merge --plan --rule\)" now that every check passes/, dry);
    assert.equal(decisions(), n0, 'a dry run writes no ruling');

    // DZ X-1: a row with no leading pipe under the findings table is read: its Critical blocks
    tick();
    const g3 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md');
    write(g3, fs.readFileSync(g3, 'utf8').replace('| defect: a gap | |\n', '| defect: a gap | |\nGC2 | Critical | planning.md D4 | tickets | data loss |\n'));
    commit('a Critical row with no leading pipe');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    refused(gate(null), /graph-3\.md has a Critical row \(GC2\); a Critical goes to the supervisor as blocked/, 'a pipe-less Critical row');
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /graph-3\.md has a Critical row \(GC2\)/);
    assert.equal(decisions(), n0, 'no decision written');
  } finally { F.done(); }
});
