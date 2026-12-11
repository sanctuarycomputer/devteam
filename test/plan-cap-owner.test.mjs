import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { planCapFixture, steps } from './lib/plan-cap-fixture.mjs';

// quality.md §3, end to end, beside plan-cap-ruling.test.mjs: an Owner row bars a plan's landing in
// any design or graph record of its tracks, whatever its verdict or pass, until the owner answers the
// question built for it (EA F1, ED2, EE F5); every path builds that question alike, from the plan's
// own log (EE F1); an APPROVE over a Critical row is CHANGES; a hand ruling must have seen the record
// (EA F2); --rule writes its ruling only once every other check passes (DZ X-4); a row GitHub renders
// with no leading pipe is read (DZ X-1).

const ASK = /devteam\.mjs (ask --question "[^"]*" --goal \S+ --links '[^']*' --stake 2 --urgency 2)/g;

test('Owner rows bar the landing until answered, one ask on every path; the ruling is written last', () => {
  const { F, PL, wt, commit, rec, reviews, gate, refused, tick, decide, cardsMove, body, FORGE, runMove, planned } = planCapFixture('capowner');
  try {
    const decisions = () => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).length;
    const qOf = (re) => JSON.parse(F.sup(['log', '--type', 'question', '--json'])).find((x) => re.test(x.question ?? ''))?.id;
    const g = (n, verdict, rows, at = planned) => write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(at, verdict, rows));
    const d = (n, verdict, rows, at = planned) => write(path.join(wt, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(at, verdict, rows));
    const push = () => F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);

    // EA F1: a pass-1 APPROVE with an Owner row is CHANGES: check-pr, merge and --rule refuse it
    g(1, 'APPROVE', [['GO1', 'Owner']]);
    d(1, 'APPROVE', []);
    commit('pass 1 approves, with an Owner row');
    push();
    refused(gate(null), /feature cards: the graph review graph-1\.md has an Owner row \(GO1\), a matter only the owner settles: an Owner row means CHANGES, whatever its Verdict line says \(quality\.md §3\)\. The way on: ask the owner, devteam\.mjs ask --question "plan-cards: GO1 in project\/reviews\/cards\/graph-1\.md is yours to settle: which way\?" --goal g-/, 'an APPROVE with an Owner row');
    assert.match(F.fails(['merge', '--plan', 'cards', ...FORGE], F.SUP), /graph-1\.md has an Owner row \(GO1\)/, 'merge --plan refuses it');
    const before = decisions();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: graph-1\.md has an Owner row \(GO1\)/, '--rule refuses it');
    assert.equal(decisions(), before, 'no decision written');
    // EE F3: the planner's own validate speaks to the planner: hand it to the supervisor
    const pv = F.run(wt, ['validate'], PL);
    assert.match(pv.out + pv.err, /warning: feature cards: the graph review graph-1\.md has an Owner row \(GO1\)[^\n]*The way on: hand it to the supervisor, devteam\.mjs send supervisor "…" --kind blocked \(naming graph-1\.md and GO1\); it asks the owner/, pv.out);
    assert.doesNotMatch(pv.out, /devteam\.mjs ask --question/, 'no ask in the planner\'s words');
    // the planner's P2 offers the owner's ask; run as offered, the refusal says the question is open
    const msg = F.ok(wt, ['send', 'supervisor', 'cards: graph-1 has an Owner row', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const askMove = cardsMove();
    assert.match(askMove.command, /^ask --question "plan-cards: GO1 in project\/reviews\/cards\/graph-1\.md is yours to settle: which way\?" --goal g-\S+ --links '[^']*' --stake 2 --urgency 2 --recommendation "…"$/, JSON.stringify(askMove));
    runMove(askMove, 'keep cards first');
    const q1 = qOf(/GO1 in project\/reviews\/cards\/graph-1\.md is yours to settle/);
    assert.match(q1 ?? '', /^q-/);
    const open = gate(null);
    refused(open, new RegExp(`The owner's question ${q1} is open: the way on is their answer`), 'asked, not answered');
    assert.doesNotMatch(open.said, /devteam\.mjs ask/, 'asked: no second ask');
    // answered: the row is settled, and every path lets the plan land on its APPROVE
    F.owner(['answer', q1, 'yes, cards first']);
    assert.equal(gate(null).status, 0, 'answered: check-pr passes');
    assert.doesNotMatch(gate(null).said, /Owner row/);
    // EE F5: a later pass carrying the answered row forward doesn't bar again
    g(2, 'APPROVE', [['GO1', 'Owner']]);
    commit('pass 2 carries GO1 forward');
    assert.equal(gate(null).status, 0, 'a carried-forward answered row');
    F.sup(['send', 'plan-cards', `the owner answered ${q1}: cards first`, '--kind', 'ruling', '--re', msg]);
    F.g(['reset', '-q', '--hard', planned], wt);

    // ED2: a later pass that drops an unanswered Owner row doesn't settle it
    g(1, 'CHANGES', [['GO2', 'Owner']]);
    g(2, 'APPROVE', []);
    d(1, 'APPROVE', []);
    commit('pass 2 drops GO2');
    refused(gate(null), /feature cards: the graph review graph-1\.md has an Owner row \(GO2\)/, 'a dropped Owner row');
    // an APPROVE over a Critical row is CHANGES too
    F.g(['reset', '-q', '--hard', planned], wt);
    g(1, 'APPROVE', [['GC1', 'Critical']]);
    d(1, 'APPROVE', []);
    commit('an APPROVE over a Critical');
    refused(gate(null), /feature cards: the graph review graph-1\.md says APPROVE over a Critical row \(GC1\): a Critical means CHANGES, whatever the Verdict line says/, 'APPROVE over a Critical');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EA F1: a pass-2 CHANGES with an Owner row in the design record: the refusal gives its ask
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important'], ['DO1', 'Owner']]);
    commit('pass 2, an Owner row');
    refused(gate(null), /feature cards: the latest design review is not APPROVE; design-2\.md has an Owner row \(DO1\), a matter only the owner settles: an Owner row means CHANGES[^]*devteam\.mjs ask --question "plan-cards: DO1 in project\/reviews\/self-serve-billing\/design-2\.md is yours to settle: which way\?"/, 'a pass-2 CHANGES with an Owner row');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EE F1: at the cap, --rule's refusal, check-pr's and the planner's move give the same ask for a
    // graph and a design Owner row (the plan's feature read from its own log: --goal, the design's
    // folder); each answer is honoured by every path, and the ruling then lands
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(3, planned, [['GC1', 'Important'], ['GO3', 'Owner']], [['DC1', 'Important'], ['DO3', 'Owner']]);
    const capped = commit('pass 3, Owner rows in both');
    push();
    const ruleAsks = [...F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP).matchAll(ASK)].map((m) => m[1]);
    assert.equal(ruleAsks.length, 2, 'one ask per record');
    assert.match(ruleAsks[0], /GO3 in project\/reviews\/cards\/graph-3\.md is yours to settle[^]*--goal g-\S+ --links '\[\{"title":"graph-3\.md","ref":"plan\/cards","path":"docs\/devteam\/project\/reviews\/cards\/graph-3\.md"\}\]'/);
    assert.match(ruleAsks[1], /DO3 in project\/reviews\/self-serve-billing\/design-3\.md is yours to settle[^]*--goal g-\S+ --links '\[\{"title":"design-3\.md","ref":"plan\/cards","path":"docs\/devteam\/project\/reviews\/self-serve-billing\/design-3\.md"\}\]'/);
    const gateAsks = [...gate(null).said.matchAll(ASK)].map((m) => m[1]);
    for (const a of gateAsks) assert.ok(ruleAsks.includes(a), `check-pr's ask is --rule's: ${a}`);
    const capMsg = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 has Owner rows', '--kind', 'blocked'], PL).split('\n')[0].trim();
    for (const [i, re] of [[0, /GO3/], [1, /DO3/]]) {
      const m = cardsMove();
      assert.equal(m.command, `${ruleAsks[i]} --recommendation "…"`, `P2 is --rule's ask for ${re}`);
      runMove(m, 'go on');
      const q = qOf(new RegExp(`^plan-cards: ${re.source} in `));
      assert.equal(JSON.parse(F.sup(['log', '--type', 'question', '--json'])).find((x) => x.id === q)?.question, steps(m.command, '')[0][2]);
      F.owner(['answer', q, 'yes']);
    }
    // both answered: no path asks again; P2 is the ruling, and --rule writes it and lands the plan
    assert.doesNotMatch(gate(null).said, /Owner row|devteam\.mjs ask/, 'check-pr: settled');
    const p2 = cardsMove();
    assert.equal(p2.command, `merge --plan cards --rule, then send plan-cards "…" --kind ruling --re ${capMsg}`, JSON.stringify(p2));
    const n0 = decisions();

    // EA F2: a hand ruling naming a commit that holds at the head but predates the records
    tick();
    refused(gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${planned.slice(0, 12)}`)), /(graph|design)-3\.md is not in the commit d-\S+ names: a ruling covers only the records it saw/, 'a ruling naming a commit before the record');
    assert.equal(gate(decide(`cards: graph-3.md GC1 and design-3.md DC1 fixed at ${capped.slice(0, 12)}`)).status, 0, 'the same ruling at the commit with the records');

    // DZ X-4: --rule refused by another check (the PR's title) writes no decision; a dry run neither
    const n1 = decisions();
    assert.ok(n1 === n0 + 2);
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', '--no-gates', '--title', 'cards, untitled', '--body-file', body], F.SUP), /PR title must start with "plan-cards: "/);
    assert.equal(decisions(), n1, 'a refused merge writes no ruling');
    const dry = F.sup(['merge', '--plan', 'cards', '--rule', '--dry-run', ...FORGE]);
    assert.match(dry, /dry run: --rule would write decide --class approve-feature-plan --scope plan-cards -- "plan-cards at the pass-3 cap: design-3\.md DC1; graph-3\.md GC1 fixed at [0-9a-f]{40}; no further pass \(merge --plan --rule\)" now that every check passes/, dry);
    assert.equal(decisions(), n1, 'a dry run writes no ruling');

    // DZ X-1: a row with no leading pipe under the findings table is read: its Critical blocks
    tick();
    const g3 = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md');
    write(g3, fs.readFileSync(g3, 'utf8').replace('| defect: a gap | |\n', '| defect: a gap | |\nGC2 | Critical | planning.md D4 | tickets | data loss |\n'));
    commit('a Critical row with no leading pipe');
    push();
    refused(gate(null), /graph-3\.md has a Critical row \(GC2\); a Critical goes to the supervisor as blocked/, 'a pipe-less Critical row');
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /graph-3\.md has a Critical row \(GC2\)/);
    assert.equal(decisions(), n1, 'no decision written');
    // the Owner answers honoured by --rule too: back at the cap, it writes the ruling and lands
    F.g(['reset', '-q', '--hard', capped], wt);
    push();
    F.sup(['merge', '--plan', 'cards', '--rule', ...FORGE]);
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan').pop();
    assert.match(act?.ruling ?? '', /^d-/, 'landed under the ruling --rule wrote');
  } finally { F.done(); }
});
