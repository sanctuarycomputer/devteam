import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { planCapFixture, steps } from './lib/plan-cap-fixture.mjs';

// quality.md §3, Passes, end to end: a design or graph review still at CHANGES after pass 3 goes to the
// supervisor. Its approve-feature-plan ruling (merge --plan --rule writes it; --ruling takes one made
// by hand) lands the plan only on a real pass 3 or later whose findings table has no Critical and no
// Owner row, naming every Important finding, at a commit that holds at the head; a landed plan stays
// valid on main by the act that merged it. Every move the kit offers here is run as offered, for its
// role, and moves --json is held to next-move@1. The table reader and router alone, case by case, are
// in plan-cap-table.test.mjs; a corrected ruling's moves and floor in plan-cap-corrected.test.mjs.

test('merge --plan at the pass cap: the findings table routes the plan, and the kit writes the ruling', () => {
  const { F, goal, PL, wt, commit, rec, reviews, gate, refused, tick, decide, cardsMove, body, FORGE, runMove, planned } = planCapFixture('capruling');
  try {
    const at = planned.slice(0, 12);

    // a first review saved as pass 3 is no pass 3: its track's passes 1 and 2 are missing
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('a lone pass 3');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1 and DC1 fixed at ${at}`)), /graph-3\.md is no pass 3: graph passes 1, 2 of its track have no record/, 'a lone pass 3');
    F.g(['reset', '-q', '--hard', planned], wt);
    // pass 2 at CHANGES: the cap is not reached
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('reviews 1-2');
    refused(gate(decide(`cards: GC1 and DC1 fixed at ${at}`)), /d-\S+ can't stand in for graph-2\.md: a ruling counts only on a CHANGES at pass 3 or later/, 'a ruling at pass 2');

    // pass 3 at CHANGES with Important and Minor findings, then the fixes
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important'], ['GC4', 'Minor']], [['DC1', 'Important']]);
    commit('reviews 3');
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1-GC3, DC1 fixed"}'], PL);
    const capped = commit('revision 4');
    const at4 = capped.slice(0, 12);
    // a forge's bare check-pr: where only a ruling is wanting it warns and passes; validate --strict refuses
    const bare = gate(null);
    assert.equal(bare.status, 0, `a bare check at the cap passes: ${bare.said}`);
    assert.match(bare.said, /warn: feature cards: the latest graph review is not APPROVE \(after pass 3 the supervisor may rule: merge --plan cards --rule, quality\.md §3\); merge --plan needs the supervisor's ruling \(--rule\)/);
    assert.match(F.run(wt, ['validate', '--strict', '--plan', 'cards'], F.SUP).out, /error: feature cards: the latest graph review is not APPROVE \(after pass 3/);
    // a ruling made by hand (--ruling): it names every Important (GC1-GC3 a run) and a commit that holds
    const ruling = decide(`cards at the pass-3 cap: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${at4}; no fourth pass`);
    const ok = gate(ruling);
    assert.equal(ok.status, 0, `the ruling at the cap: ${ok.said}`);
    refused(gate(decide(`cards: graph-3.md: GC1-GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name design-3\.md, the record it would rule on/, 'a ruling that names no design record');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1, GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name graph-3\.md's GC2/, 'a ruling that skips an Important');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at}`)), /d-\S+ names no commit that holds at the head/, 'a ruling at the commit before the fixes');
    // a Disposition filled in after the ruling leaves the record the ruling saw
    tick();
    const g3w = path.join(wt, 'docs/devteam/project/reviews/cards/graph-3.md');
    write(g3w, fs.readFileSync(g3w, 'utf8').replace('| defect: a gap | |', '| defect: a gap | fixed |'));
    commit('dispose GC1 after the ruling');
    assert.equal(gate(ruling).status, 0, 'a disposition filled in after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);
    // a pass written after the ruling is outside it, even reusing its ids
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(capped, 'CHANGES', [['GC1', 'Important']]));
    commit('a pass 4 after the ruling');
    refused(gate(ruling), /d-\S+ doesn't name graph-4\.md, the record it would rule on/, 'a pass 4 after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);

    // the routes, from the findings table alone. A Critical row: blocked, the supervisor's, no ask
    reviews(3, planned, [['GC1', 'Important'], ['GC2', '**Critical**']], [['DC1', 'Important']]);
    commit('a Critical at pass 3');
    const crit = gate(ruling).said;
    assert.match(crit, /graph-3\.md has a Critical row \(GC2\); a Critical goes to the supervisor as blocked \(quality\.md §3\), never to a ruling: the way on is to have it fixed, then another pass/, crit);
    assert.doesNotMatch(crit, /devteam\.mjs ask/, 'no ask for a Critical');
    assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, 'no hint past a Critical');
    // merge --rule writes nothing where a record bars a ruling
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const decisions = () => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).length;
    const before = decisions();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: graph-3\.md has a Critical row \(GC2\)/);
    assert.equal(decisions(), before, 'no decision written');
    F.g(['reset', '-q', '--hard', capped], wt);
    // a Severity cell the kit can't read: the record is unreadable, refused outright (EJ2); the way
    // on is to rewrite it as the template's table, and a ruling lands on the pass after that
    tick();
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Critіcal']], [['DC1', 'Important']]);
    commit('a look-alike severity at pass 3');
    refused(gate(ruling), /graph-3\.md is unreadable: line 6's GC2 has the severity "Critіcal", which is none of Critical, Important, Minor, Suggestion or Owner; rewrite the findings as the template's top-level table \(quality\.md §3\)/, 'a look-alike Critical');
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Critical']], [['DC1', 'Important']]);
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(planned, 'CHANGES', [['GC1', 'Important'], ['GC2', 'Important']]));
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1, GC2 fixed after pass 4"}'], PL);
    const pass4At = commit('pass 3 rewritten in the format, pass 4, then the fixes').slice(0, 12);
    const p4 = gate(decide(`cards: graph-4.md GC1, GC2 and design-3.md DC1 fixed at ${pass4At}`));
    assert.equal(p4.status, 0, `a ruling on pass 4 after pass 3 is rewritten: ${p4.said}`);
    F.g(['reset', '-q', '--hard', capped], wt);

    // an Owner row: the owner's matter. The refusal gives the ask; the planner's P2 offers that same
    // ask (DU F1, DT R-4); run as offered, the owner holds it; answered, P2 relays the answer
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Owner']], [['DC1', 'Important']]);
    commit('an owner\'s matter at pass 3');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const way = gate(ruling).said;
    const asked = /devteam\.mjs (ask --question "[^"]*" --owner-row \S+ --goal \S+ --links '[^']*' --stake 2 --urgency 2) \(add --recommendation with what you would do/.exec(way);
    assert.ok(asked, way);
    assert.match(asked[1], /^ask --question "plan-cards: the Owner row GC2 in project\/reviews\/cards\/graph-3\.md is yours to settle: which way\?" --owner-row plan-cards:project\/reviews\/cards\/graph-3\.md:GC2:[0-9a-f]{8} --goal g-\S+ --links '\[\{"title":"graph-3\.md","ref":"plan\/cards","path":"docs\/devteam\/project\/reviews\/cards\/graph-3\.md"\}\]'/);
    assert.doesNotMatch(gate(null).said, /after pass 3 the supervisor may rule/, 'no hint past an Owner row');
    const early = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 has an Owner row', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const askMove = cardsMove();
    assert.deepEqual([askMove.move, askMove.holder], ['answer-planner', 'supervisor']);
    assert.equal(askMove.command, `${asked[1]} --recommendation "…"`, 'P2 is the refusal\'s ask, exactly');
    runMove(askMove, 'keep cards first');
    const qid = JSON.parse(F.sup(['log', '--type', 'question', '--json'])).find((x) => x.question === steps(askMove.command, '')[0][2])?.id;
    assert.match(qid ?? '', /^q-/, 'the ask, run as offered, asked');
    assert.deepEqual([cardsMove()?.move, cardsMove()?.holder], ['answer-question', 'owner'], 'asked: the owner holds it');
    F.owner(['answer', qid, 'yes, cards first']);
    const relay = cardsMove();
    // answered: never asked again; the row is settled (ED2, EE F5), so P2 is the ruling or the relay
    assert.deepEqual([relay.move, relay.holder, relay.command], ['answer-planner', 'supervisor', `merge --plan cards --rule, then send plan-cards "…" --kind ruling --re ${early}`], 'answered: never ask again');
    // here the supervisor relays the answer for a revision instead of ruling: the send, as offered
    F.sup(steps(relay.command, `the owner answered ${qid}: cards first; revise the plan to it and review again`)[1]);
    assert.notEqual(cardsMove()?.move, 'answer-planner', 'relayed: the message is closed');
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', `{"notes":"cards first, as the owner answered (${qid})"}`], PL);
    const revised = commit('revised to the owner\'s answer');
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(revised, 'APPROVE', []));
    write(path.join(wt, 'docs/devteam/project/reviews/self-serve-billing/design-4.md'), rec(revised, 'APPROVE', []));
    commit('pass 4 approves');
    assert.equal(gate(null).status, 0, 'the owner\'s way on lands on pass 4\'s APPROVE');
    F.g(['reset', '-q', '--hard', capped], wt);

    // the hint case: the planner's message waits on the ruling; P2 is merge --plan --rule, then the send
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const capMsg = F.ok(wt, ['send', 'supervisor', 'cards: pass 3 says CHANGES, no Critical, no Owner row', '--kind', 'blocked'], PL).split('\n')[0].trim();
    const capMove = cardsMove();
    assert.equal(capMove.command, `merge --plan cards --rule, then send plan-cards "…" --kind ruling --re ${capMsg}`, JSON.stringify(capMove));
    assert.match(capMove.words, /past pass 3, a ruling can land the plan/);
    // --rule goes with --plan alone, and never beside --ruling or --decision
    assert.match(F.fails(['merge', 'card-01-capture', '--rule'], F.SUP), /--rule goes with merge --plan <feature>/);
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', '--ruling', ruling, ...FORGE], F.SUP), /--rule writes the ruling this merge carries out: give it without --ruling or --decision/);
    assert.match(F.fails(['merge', 'card-01-capture', '--ruling', ruling], F.SUP), /--ruling <d-…> goes with merge --plan <feature>/);
    assert.match(F.fails(['merge', '--plan', 'cards', ...FORGE], F.SUP), /the latest (graph|design) review is not APPROVE/, 'merge --plan with no ruling refuses');
    const preMerge = F.g(['rev-parse', 'origin/main'], F.old);
    // the merge, run as P2 offers it: the kit writes the ruling, lands the plan, and records it
    F.sup(['merge', '--plan', 'cards', '--rule', ...FORGE]);
    const planAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan').pop();
    const written = JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).find((x) => x.id === planAct.ruling);
    assert.equal(written?.class, 'approve-feature-plan');
    assert.equal(written.scope, 'plan-cards');
    assert.equal(written.what, `plan-cards at the pass-3 cap: design-3.md DC1; graph-3.md GC1, GC2, GC3 fixed at ${capped}; no further pass (merge --plan --rule)`, 'it names each open record, its Important ids and the head');
    assert.equal(planAct.decision, planAct.ruling, 'the act cites it');
    assert.match(planAct.what, new RegExp(`; under ruling ${planAct.ruling}`));
    const rule = planAct.ruling;
    // DU F5: the plan landed, its planner's message is still owed a reply: the move stays until sent
    const owed = cardsMove();
    assert.deepEqual([owed?.move, owed?.holder, owed?.command], ['answer-planner', 'supervisor', `send plan-cards "…" --kind ruling --re ${capMsg}`], JSON.stringify(owed));
    runMove(owed, `landed under ruling ${rule}`);
    assert.equal(cardsMove(), undefined, 'sent: no move left for it');
    // main's validate reads the ruling from the act
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    const NOT = /the latest (graph|design) review is not APPROVE/;
    const landedOk = (when) => { const r = F.run(F.old, ['validate'], F.SUP); assert.equal(r.status, 0, `${when}: ${r.out}\n${r.err}`); assert.doesNotMatch(r.out, NOT, when); };
    landedOk('landed under the ruling');
    // a squash landing (its records committed after the ruling) still stands on the act's ruling
    tick();
    F.g(['reset', '-q', '--hard', preMerge], F.old);
    F.g(['merge', '-q', '--squash', 'plan/cards'], F.old);
    F.g(['commit', '-qm', 'plan-cards: cards (squashed)'], F.old);
    F.g(['push', '-q', '-f', 'origin', 'main'], F.old);
    landedOk('a squash landing');

    // another plan's bare check while the log lacks cards' act (a CI runner reads only the landed log):
    // it changes no file of cards', so cards only warns there; one that changes cards' records fails
    const wb = path.join(F.base, 'plan-billing');
    F.g(['worktree', 'add', '-q', '-b', 'plan/billing', wb, 'origin/main'], F.old);
    const PB = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'billing' };
    write(path.join(wb, 'docs/devteam/project/designs/billing.md'), '# Design: billing\n\nBuilds on [the spine](self-serve-billing.md) (designs/self-serve-billing.md).\n\n## TL;DR\n\n- invoices\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wb, ['feature', 'add', 'billing', '--json', JSON.stringify({ title: 'Billing', goals: [goal], preconditions: [`${goal}#2`], design: 'project/designs/billing.md', stories: [{ id: 'BILL-S1', text: 'admin sees an invoice', release: 'v0.2.0' }] })], PB);
    F.ok(wb, ['ticket', 'add', 'bill-01-invoice', '--json', JSON.stringify({ title: 'invoice', feature: 'billing', component: 'bill', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: [], touches: ['bill/**'], done_when: ['invoice test passes in CI'] })], PB);
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'plan billing'], wb);
    const bsha = F.g(['rev-parse', 'HEAD'], wb);
    write(path.join(wb, 'docs/devteam/project/reviews/billing/graph-1.md'), rec(bsha, 'APPROVE', []));
    write(path.join(wb, 'docs/devteam/project/reviews/billing/design-1.md'), rec(bsha, 'APPROVE', []));
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'billing reviews'], wb);
    F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
    {
      const snap = F.snapLog();
      const actOf = new RegExp(`"ruling"\\s*:\\s*"${rule}"`);
      for (const f of fs.readdirSync(F.logDir)) { const lf = path.join(F.logDir, f); fs.writeFileSync(lf, fs.readFileSync(lf, 'utf8').split('\n').filter((l) => !(actOf.test(l) && /"type"\s*:\s*"act"/.test(l))).join('\n')); }
      const lag = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
      const b0 = F.g(['rev-parse', 'HEAD'], wb);
      const cg3 = path.join(wb, 'docs/devteam/project/reviews/cards/graph-3.md');
      write(cg3, `${fs.readFileSync(cg3, 'utf8')}\n`);
      F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'touch cards\' record'], wb);
      F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
      const touched = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
      F.g(['reset', '-q', '--hard', b0], wb);
      F.g(['push', '-q', '-f', 'origin', 'plan/billing'], wb);
      F.restoreLog(snap);
      assert.equal(lag.status, 0, `another plan's bare check while the log lags: ${lag.out}\n${lag.err}`);
      assert.match(lag.out, /warn: feature cards: the latest graph review is not APPROVE/, lag.out);
      assert.notEqual(touched.status, 0, `a PR that changes another plan's records is judged on its cap: ${touched.out}`);
    }
    // a ruling given where every latest review says APPROVE is not used, so nothing records it
    const bruling = tick() && F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-billing', '--', `billing: graph-1.md fixed at ${bsha.slice(0, 12)}`]).split('\n')[0].trim();
    const bbody = path.join(F.base, 'pr-billing.md');
    write(bbody, '# plan-billing: billing\n\nBilling.\n\n## One-way doors\n\nNone.\n');
    F.sup(['merge', '--plan', 'billing', '--no-gates', '--ruling', bruling, '--title', 'plan-billing: billing', '--body-file', bbody]);
    const billAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan' && x.refs[0] === 'billing').pop();
    assert.equal(billAct.ruling, undefined, 'an unused ruling is not recorded');
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
  } finally { F.done(); }
});
