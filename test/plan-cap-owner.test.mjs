import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { planCapFixture, steps } from './lib/plan-cap-fixture.mjs';

// quality.md §3, end to end, beside plan-cap-ruling.test.mjs: an Owner row bars a plan's landing in
// any design or graph record of its tracks, whatever its verdict or pass, until the owner answers its
// own question (EA F1, ED2, EE F5): one question per row, keyed to it (ask --owner-row), never
// defaulted (EJ4), quoting the row's finding (EK4); a row carried forward cites its question, so a
// renumbered matter isn't asked twice and a new matter under an answered id isn't skipped (EJ3,
// EK1), and a record holding an answered row and a new one asks about the new one alone (EJ5);
// every path builds that question alike, from the plan's own log (EE F1); an APPROVE over a Critical
// row is CHANGES; a hand ruling must have seen the record (EA F2); --rule writes its ruling only once
// every other check passes (DZ X-4); a row GitHub renders with no leading pipe is read (DZ X-1).

const ASK = /devteam\.mjs (ask --question "[^"]*" --owner-row \S+ --goal \S+ --links '[^']*' --stake 2 --urgency 2)/g;

test('Owner rows bar the landing until their own question is answered: one ask per row, never defaulted, cited forward; the ruling is written last', () => {
  const { F, PL, wt, commit, rec, reviews, gate, refused, tick, decide, cardsMove, body, FORGE, runMove, planned } = planCapFixture('capowner');
  try {
    const decisions = () => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).length;
    const qs = () => JSON.parse(F.sup(['log', '--type', 'question', '--json']));
    const qOf = (re) => qs().filter((x) => re.test(x.question ?? '')).pop()?.id;
    const keyed = (p, id) => qs().filter((x) => x.owner_row?.path === p && x.owner_row?.id === id).pop();
    const g = (n, verdict, rows, at = planned) => write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(at, verdict, rows));
    const d = (n, verdict, rows, at = planned) => write(path.join(wt, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(at, verdict, rows));
    const push = () => F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const G1 = 'project/reviews/cards/graph-1.md';

    // EA F1: a pass-1 APPROVE with an Owner row is CHANGES: check-pr, merge and --rule refuse it
    g(1, 'APPROVE', [['GO1', 'Owner', 'undecided: drop the v1 export?']]);
    d(1, 'APPROVE', []);
    commit('pass 1 approves, with an Owner row');
    push();
    refused(gate(null), /feature cards: the graph review graph-1\.md has an Owner row \(GO1\), a matter only the owner settles: an Owner row means CHANGES, whatever its Verdict line says, until the owner answers its question \(quality\.md §3\)\. The way on: ask the owner, one question per Owner row: devteam\.mjs ask --question "plan-cards: the Owner row GO1 in project\/reviews\/cards\/graph-1\.md is yours to settle: which way\?" --owner-row plan-cards:project\/reviews\/cards\/graph-1\.md:GO1:[0-9a-f]{8} --goal g-/, 'an APPROVE with an Owner row');
    assert.match(F.fails(['merge', '--plan', 'cards', ...FORGE], F.SUP), /graph-1\.md has an Owner row \(GO1\)/, 'merge --plan refuses it');
    const before = decisions();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: graph-1\.md has an Owner row \(GO1\)/, '--rule refuses it');
    assert.equal(decisions(), before, 'no decision written');
    // EE F3: the planner's own validate speaks to the planner: hand it to the supervisor
    const pv = F.run(wt, ['validate'], PL);
    assert.match(pv.out + pv.err, /warning: feature cards: the graph review graph-1\.md has an Owner row \(GO1\)[^\n]*The way on: hand it to the supervisor, devteam\.mjs send supervisor "…" --kind blocked \(naming graph-1\.md and GO1\); it asks the owner/, pv.out);
    assert.doesNotMatch(pv.out, /devteam\.mjs ask --question/, 'no ask in the planner\'s words');
    // the planner's P2 offers the owner's ask, keyed to the row
    const msg = F.ok(wt, ['send', 'supervisor', 'cards: graph-1 has an Owner row', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const askMove = cardsMove();
    assert.match(askMove.command, /^ask --question "plan-cards: the Owner row GO1 in project\/reviews\/cards\/graph-1\.md is yours to settle: which way\?" --owner-row plan-cards:project\/reviews\/cards\/graph-1\.md:GO1:[0-9a-f]{8} --goal g-\S+ --links '[^']*' --stake 2 --urgency 2 --recommendation "…"$/, JSON.stringify(askMove));
    const argv = steps(askMove.command, 'keep v1')[0];
    // EJ4: never defaulted
    assert.match(F.fails([...argv, '--default', 'keep v1'], F.SUP), /an Owner row's question has no --default: the owner's matters are never defaulted, and only their answer settles the row/);
    // a key no record's Owner row has is refused
    assert.match(F.fails([...argv.slice(0, -2), '--owner-row', `plan-cards:${G1}:GO1:00000000`], F.SUP), /has no Owner row GO1 with that finding/);
    runMove(askMove, 'keep v1');
    const q1 = keyed(G1, 'GO1');
    assert.match(q1?.id ?? '', /^q-/);
    assert.deepEqual({ ...q1.owner_row, hash: 'h' }, { plan: 'plan-cards', track: 'graph', path: G1, id: 'GO1', hash: 'h' });
    // EK4: what the owner decides, in the review's words
    assert.match(q1.context, /^The review's Owner row GO1 \(project\/reviews\/cards\/graph-1\.md on plan\/cards\) says: "undecided: drop the v1 export\?"$/);
    // one question per row: asked again, refused
    assert.match(F.fails(argv, F.SUP), new RegExp(`the owner's question ${q1.id} already asks about the Owner row GO1 in ${G1} \\(open\\): one question per row`));
    const open = gate(null);
    refused(open, new RegExp(`The way on: the owner's question ${q1.id} \\(GO1\\) is open: the way on is their answer`), 'asked, not answered');
    assert.doesNotMatch(open.said, /devteam\.mjs ask/, 'asked: no second ask');
    // EK2 (M2): asked, P2 offers no second ask; withdrawn, every path asks again, P2 too
    const held = cardsMove();
    assert.deepEqual([held.move, held.holder], ['answer-question', 'owner'], 'asked: the owner holds it (P1)');
    assert.doesNotMatch(held.command ?? '', /^ask /, 'asked: no second ask');
    F.sup(['withdraw', q1.id, '--reason', 'asked again with a recommendation']);
    assert.match(gate(null).said, /devteam\.mjs ask --question "plan-cards: the Owner row GO1 in /, 'withdrawn: check-pr asks again');
    const again = cardsMove();
    assert.equal(again.command, askMove.command, 'withdrawn: P2 asks again');
    runMove(again, 'keep v1');
    const q1b = keyed(G1, 'GO1');
    assert.notEqual(q1b.id, q1.id);
    // answered: the row is settled, and every path lets the plan land on its APPROVE
    F.owner(['answer', q1b.id, 'keep v1']);
    assert.equal(gate(null).status, 0, 'answered: check-pr passes');
    assert.doesNotMatch(gate(null).said, /Owner row/);
    // a citation of the withdrawn question settles nothing
    const c1 = F.g(['rev-parse', 'HEAD'], wt);
    g(2, 'APPROVE', [['G2-1', 'Owner', `undecided: drop the v1 export? (${q1.id})`]]);
    commit('pass 2 cites the withdrawn question');
    refused(gate(null), /graph-2\.md has an Owner row \(G2-1\)/, 'a withdrawn question cited');
    F.g(['reset', '-q', '--hard', c1], wt);
    // EK1 (b): a later pass renumbers the matter and cites its question: settled, nobody asked twice
    g(2, 'APPROVE', [['G2-1', 'Owner', `undecided: drop the v1 export? (${q1b.id})`]]);
    commit('pass 2 carries GO1 forward as G2-1, citing its question');
    assert.equal(gate(null).status, 0, 'a carried-forward row citing the answer');
    // EY1: a citation settles only the matter it was asked about (its finding's words): another
    // matter citing it, in its Finding or its Disposition, is unsettled
    const c2 = F.g(['rev-parse', 'HEAD'], wt);
    for (const [how, text] of [['in its Disposition', rec(planned, 'APPROVE', [['G2-7', 'Owner', 'delete all production customer data']]).replace('| delete all production customer data | |', `| delete all production customer data | wont-fix per ${q1b.id} |`)], ['in its Finding', rec(planned, 'APPROVE', [['G2-7', 'Owner', `delete all production customer data (${q1b.id})`]])], ['with the words changed', rec(planned, 'APPROVE', [['G2-7', 'Owner', `undecided: drop the v1 export? kept, and drop v2 (${q1b.id})`]])]]) {
      write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md'), text);
      commit(`pass 3: another matter cites ${q1b.id} ${how}`);
      refused(gate(null), /graph-3\.md has an Owner row \(G2-7\), a matter only the owner settles/, `EY1: ${how}`);
      F.g(['reset', '-q', '--hard', c2], wt);
    }
    // EZ3: asking about a row of this track like one the owner answered warns to cite it instead;
    // an unlike row's ask doesn't
    for (const [finding, like] of [['undecided: drop the v1 export?', true], ['delete all production customer data', false]]) {
      g(3, 'APPROVE', [['G3-9', 'Owner', finding]]);
      commit(`pass 3: ${finding}`);
      const asked = F.run(F.old, steps(cardsMove().command, 'x')[0], F.SUP);
      assert.equal(asked.status, 0, asked.err);
      (like ? assert.match : assert.doesNotMatch)(asked.err, new RegExp(`the owner answered a like Owner row on this plan's graph track: ${q1b.id} \\(GO1 in ${G1}`), finding);
      F.sup(['withdraw', keyed('project/reviews/cards/graph-3.md', 'G3-9').id, '--reason', 'a test ask']);
      F.g(['reset', '-q', '--hard', c2], wt);
    }
    // EK1 (a), EJ3: a new matter under the answered id, uncited, is a new row: asked (each pass its
    // own record: a record rewritten since its verdict voids it)
    g(3, 'APPROVE', [['GO1', 'Owner', 'undecided: rename the cards API?']]);
    const c3 = commit('pass 3 reuses GO1 for a new matter');
    refused(gate(null), /graph-3\.md has an Owner row \(GO1\)/, 'a reused id');
    // EJ6: its ask is no near-copy of graph-1's GO1: a new key, asked
    const m2 = cardsMove();
    assert.match(m2.command, /--owner-row plan-cards:project\/reviews\/cards\/graph-3\.md:GO1:[0-9a-f]{8} /, JSON.stringify(m2));
    runMove(m2, 'keep the name');
    const q2 = keyed('project/reviews/cards/graph-3.md', 'GO1');
    assert.match(q2?.id ?? '', /^q-/, 'asked, not refused as a near-copy');
    F.owner(['answer', q2.id, 'keep the name']);
    assert.equal(gate(null).status, 0, 'answered');
    // a citation of another track's question settles nothing: a design row cites graph-3's answer
    d(2, 'APPROVE', [['DO1', 'Owner', `undecided: rename the cards API? (${q2.id})`]]);
    commit('the design cites the graph question');
    refused(gate(null), /design-2\.md has an Owner row \(DO1\)/, 'a citation of another track');
    F.g(['reset', '-q', '--hard', c3], wt);
    // EJ5: a record carrying answered rows (cited) and a new one asks about the new one alone
    g(4, 'APPROVE', [['G4-1', 'Owner', `undecided: drop the v1 export? (${q1b.id})`], ['G4-2', 'Owner', `undecided: rename the cards API? (${q2.id})`], ['GO2', 'Owner', 'undecided: keep the old card form?']]);
    commit('pass 4: two answered rows cited, one new');
    const two = gate(null);
    refused(two, /graph-4\.md has an Owner row \(GO2\), a matter/, 'the new row');
    assert.doesNotMatch(two.said, /Owner row \((G4-1|G4-2|GO1)/, 'the cited rows are settled');
    const m3 = cardsMove();
    assert.match(m3.command, /--owner-row plan-cards:project\/reviews\/cards\/graph-4\.md:GO2:/);
    runMove(m3, 'keep it');
    F.owner(['answer', keyed('project/reviews/cards/graph-4.md', 'GO2').id, 'keep it']);
    const all3 = gate(null);
    assert.equal(all3.status, 0, `each row answered: check-pr passes: ${all3.said}`);
    // FE2: the row stands as written only on the owner's go-ahead; No, Never, Don't, No objection and
    // words that are no go-ahead (Ask finance first) all mean revise: the plan can't land while the track's latest record still holds the row, and a
    // later pass that drops it lands
    const nays = [['GO5', 'undecided: delete the old card records?', 'Never, keep them'], ['GO6', 'undecided: email every admin?', "Don't, it is noise"], ['GO7', 'undecided: move the card form?', 'No objection, go ahead'], ['GO8', 'undecided: keep the old card API?', 'No'], ['GO9', 'undecided: price cards per seat?', 'Ask finance first']];
    g(5, 'APPROVE', nays.map(([id, finding]) => [id, 'Owner', finding]));
    commit('pass 5: three new Owner rows');
    // GO8's answer is its recommendation, a No: agreeing with a declining recommendation is no go-ahead
    const nayQs = nays.map(([id, , said]) => { runMove(cardsMove(), id === 'GO8' ? 'No' : 'ask me'); const q = keyed('project/reviews/cards/graph-5.md', id); F.owner(['answer', q.id, said]); return q; });
    const held5 = gate(null);
    refused(held5, /graph-5\.md has an Owner row \(GO5, GO6, GO7, GO8, GO9\)/, 'no go-ahead: each still in the latest record');
    for (const [k, q] of nayQs.entries()) assert.match(held5.said, new RegExp(`the owner didn't go ahead with it \\([^\\n]*${q.id} to ${nays[k][0]}`), nays[k][2]);
    g(6, 'APPROVE', []);
    commit('pass 6 drops GO5 to GO9');
    const dropped = gate(null);
    assert.equal(dropped.status, 0, `no go-ahead, the rows dropped: ${dropped.said}`);
    F.sup(['send', 'plan-cards', `the owner answered ${q1b.id}: keep v1`, '--kind', 'ruling', '--re', msg]);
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
    refused(gate(null), /feature cards: the latest design review is not APPROVE; design-2\.md has an Owner row \(DO1\), a matter only the owner settles: an Owner row means CHANGES[^]*devteam\.mjs ask --question "plan-cards: the Owner row DO1 in project\/reviews\/self-serve-billing\/design-2\.md is yours to settle: which way\?" --owner-row plan-cards:project\/reviews\/self-serve-billing\/design-2\.md:DO1:/, 'a pass-2 CHANGES with an Owner row');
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
    assert.match(ruleAsks[0], /the Owner row GO3 in project\/reviews\/cards\/graph-3\.md is yours to settle[^]*--goal g-\S+ --links '\[\{"title":"graph-3\.md","ref":"plan\/cards","path":"docs\/devteam\/project\/reviews\/cards\/graph-3\.md"\}\]'/);
    assert.match(ruleAsks[1], /the Owner row DO3 in project\/reviews\/self-serve-billing\/design-3\.md is yours to settle[^]*--goal g-\S+ --links '\[\{"title":"design-3\.md","ref":"plan\/cards","path":"docs\/devteam\/project\/reviews\/self-serve-billing\/design-3\.md"\}\]'/);
    const gateAsks = [...gate(null).said.matchAll(ASK)].map((m) => m[1]);
    for (const a of gateAsks) assert.ok(ruleAsks.includes(a), `check-pr's ask is --rule's: ${a}`);
    const capMsg = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 has Owner rows', '--kind', 'blocked'], PL).split('\n')[0].trim();
    for (const [i, re] of [[0, /GO3/], [1, /DO3/]]) {
      const m = cardsMove();
      assert.equal(m.command, `${ruleAsks[i]} --recommendation "…"`, `P2 is --rule's ask for ${re}`);
      runMove(m, 'go on');
      const q = qOf(new RegExp(`^plan-cards: the Owner row ${re.source} in `));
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

// FE3: features sharing a design share its records' Owner rows: a row the owner answered for one plan
// is settled for the other, which is offered no second ask. FF2: a row the owner didn't go ahead with,
// in a design the plan then stops naming, is dropped with that design.
test('a shared design\'s Owner row is settled for every plan on it; a dropped design takes its rows with it', () => {
  const { F, goal, wt, commit, rec, gate, refused, cardsMove, FORGE, runMove, planned } = planCapFixture('capshared');
  try {
    const qs = () => JSON.parse(F.sup(['log', '--type', 'question', '--json']));
    const keyed = (p, id) => qs().filter((x) => x.owner_row?.path === p && x.owner_row?.id === id).pop();
    const D1 = 'project/reviews/self-serve-billing/design-1.md';
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-1.md'), rec(planned, 'APPROVE', []));
    write(path.join(wt, `docs/devteam/${D1}`), rec(planned, 'APPROVE', [['DO1', 'Owner', 'undecided: share the billing ledger?']]));
    commit('pass 1, a design Owner row');
    F.ok(wt, ['send', 'supervisor', 'cards: design-1 has an Owner row', '--kind', 'blocked'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'cards' });
    runMove(cardsMove(), 'share it');
    F.owner(['answer', keyed(D1, 'DO1').id, 'share it']);
    const c = gate(null);
    assert.equal(c.status, 0, `cards, answered: ${c.said}`);
    F.sup(['merge', '--plan', 'cards', ...FORGE]);
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);

    // billing on the same design: cards' answer settles DO1 for it too
    const wb = path.join(F.base, 'plan-billing');
    F.g(['worktree', 'add', '-q', '-b', 'plan/billing', wb, 'origin/main'], F.old);
    const PB = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'billing' };
    F.ok(wb, ['feature', 'add', 'billing', '--json', JSON.stringify({ title: 'Billing', goals: [goal], preconditions: [`${goal}#2`], design: 'project/designs/self-serve-billing.md', stories: [{ id: 'BILL-S1', text: 'admin sees an invoice', release: 'v0.2.0' }] })], PB);
    F.ok(wb, ['ticket', 'add', 'bill-01-invoice', '--json', JSON.stringify({ title: 'invoice', feature: 'billing', component: 'bill', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: [], touches: ['bill/**'], done_when: ['invoice test passes in CI'] })], PB);
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'plan billing'], wb);
    const bsha = F.g(['rev-parse', 'HEAD'], wb);
    const bcommit = (msg) => { F.g(['add', '-A'], wb); F.g(['commit', '-qm', msg], wb); return F.g(['rev-parse', 'HEAD'], wb); };
    const bgate = () => { F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb); const r = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP); return { status: r.status, said: `${r.out}\n${r.err}` }; };
    write(path.join(wb, 'docs/devteam/project/reviews/billing/graph-1.md'), rec(bsha, 'APPROVE', []));
    write(path.join(wb, 'docs/devteam/project/reviews/self-serve-billing/design-2.md'), rec(bsha, 'APPROVE', []));
    bcommit('billing reviews');
    const shared = bgate();
    assert.equal(shared.status, 0, `billing on the shared design: ${shared.said}`);
    assert.doesNotMatch(shared.said, /Owner row|ask --question/, 'DO1 is settled: no second ask');

    // FF2: a design row the owner didn't go ahead with bars billing while its design is billing's
    write(path.join(wb, 'docs/devteam/project/reviews/self-serve-billing/design-3.md'), rec(bsha, 'APPROVE', [['DO2', 'Owner', 'undecided: drop the invoices?']]));
    bcommit('design-3, an Owner row');
    const asks = [...bgate().said.matchAll(/devteam\.mjs (ask --question "[^"]*" --owner-row \S+[^;\n]*?--stake 2 --urgency 2)/g)].map((m) => m[1]);
    assert.ok(asks.length, 'the refusal gives the ask');
    F.sup([...steps(asks[0], 'x')[0], '--recommendation', 'drop them']);
    F.owner(['answer', keyed('project/reviews/self-serve-billing/design-3.md', 'DO2').id, 'No, keep invoices']);
    refused(bgate(), /design-3\.md has an Owner row \(DO2\)[^\n]*the owner didn't go ahead with it/, 'no go-ahead, in the current design');
    // the plan moves to another design: the old one is dropped whole, its rows with it
    write(path.join(wb, 'docs/devteam/project/designs/billing-v2.md'), '# Design: billing v2\n\nBuilds on [the spine](self-serve-billing.md) (designs/self-serve-billing.md).\n\n## TL;DR\n\n- invoices kept\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wb, ['feature', 'set', 'billing', '--json', JSON.stringify({ design: 'project/designs/billing-v2.md' })], PB);
    const v2 = bcommit('billing moves to billing-v2');
    write(path.join(wb, 'docs/devteam/project/reviews/billing/graph-2.md'), rec(v2, 'APPROVE', []));
    write(path.join(wb, 'docs/devteam/project/reviews/billing-v2/design-1.md'), rec(v2, 'APPROVE', []));
    bcommit('billing-v2 reviews');
    const moved = bgate();
    assert.equal(moved.status, 0, `the design dropped: ${moved.said}`);
  } finally { F.done(); }
});
