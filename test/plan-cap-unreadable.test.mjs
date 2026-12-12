import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { planCapFixture } from './lib/plan-cap-fixture.mjs';

// quality.md §3, end to end, beside plan-cap-owner.test.mjs: a record of an open plan the kit can't
// read is refused at any pass and verdict, by check-pr, merge, --rule and the planner's validate
// (EJ1: rows GitHub shows under a decoy table; EJ2: a Severity cell it can't read); an unsettled
// Owner row in an earlier record fails bare check-pr where pass 3 would take a ruling (EK3), and the
// other stage's line names it with the way on (EK6); no ruling is offered or written over an APPROVE
// with a Critical (EJ7); a plan that switched design keeps the old design's Owner rows (EJ8).

test('unreadable records are refused on every path; Owner rows anywhere and an APPROVE over a Critical bar a ruling', () => {
  const { F, PL, wt, commit, rec, reviews, gate, refused, cardsMove, FORGE, planned } = planCapFixture('capunread');
  try {
    const decisions = () => JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).length;
    const g = (n, verdict, rows, extra = '') => write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(planned, verdict, rows, extra));
    const d = (n, verdict, rows, dir = 'self-serve-billing') => write(path.join(wt, `docs/devteam/project/reviews/${dir}/design-${n}.md`), rec(planned, verdict, rows));
    const push = () => F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const n0 = decisions();
    const unread = /graph-1\.md is unreadable: [^\n]*; rewrite the findings as the template's top-level table \(quality\.md §3\)/;

    // EJ2: an APPROVE at pass 1 with a Severity cell the kit can't read: refused, the planner's too
    for (const sev of ['Owner (one-way door)', 'Critical: data loss']) {
      g(1, 'APPROVE', [['GO1', sev]]);
      d(1, 'APPROVE', []);
      commit(`pass 1: ${sev}`);
      push();
      const r = gate(null);
      refused(r, unread, sev);
      assert.match(r.said, new RegExp(`line \\d+'s GO1 has the severity ${JSON.stringify(sev).replace(/[()]/g, '\\$&')}`), sev);
      assert.match(F.fails(['merge', '--plan', 'cards', ...FORGE], F.SUP), /graph-1\.md is unreadable/, `${sev}: merge`);
      const pv = F.run(wt, ['validate'], PL);
      assert.notEqual(pv.status, 0, `${sev}: the planner's validate fails`);
      assert.match(pv.out + pv.err, /error: feature cards: review project\/reviews\/cards\/graph-1\.md is unreadable/, sev);
    }
    F.g(['reset', '-q', '--hard', planned], wt);

    // EJ1: a decoy table above, the row GitHub shows below it: (a) a table indented in a list item,
    // (b) a fence opened in a list item, (c) a row led by a tag. Refused by check-pr at any pass, and
    // at pass 3 by --rule, which writes nothing
    const table = (pad, sev) => [`| Id | Severity | Finding | Disposition |`, '|---|---|---|---|', `| G3-2 | ${sev} | data loss | |`].map((l) => pad + l).join('\n');
    const hidden = {
      a: (sev) => `1.  the hidden findings\n\n${table('    ', sev)}\n\n`,
      b: (sev) => `- a note\n  \`\`\`\n  code\n\n${table('', sev)}\n\n`,
      c: (sev) => `${table('', 'Minor')}\n<span>GC2</span> | ${sev} | data loss |\n\n`,
    };
    for (const [k, h] of Object.entries(hidden)) {
      g(1, 'APPROVE', [['GC1', 'Minor']], h('Critical'));
      d(1, 'APPROVE', []);
      commit(`pass 1, EJ1 ${k}`);
      refused(gate(null), unread, `EJ1 ${k} at pass 1`);
      F.g(['reset', '-q', '--hard', planned], wt);
    }
    // at the cap, an earlier pass unreadable: pass 3 would take a ruling, but none is offered,
    // hinted or written
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-1.md'), rec(planned, 'CHANGES', [['G1-1', 'Important']], hidden.a('Owner')));
    commit('pass 3, a hidden Owner row under a decoy at pass 1');
    push();
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: project\/reviews\/cards\/graph-1\.md is unreadable: line \d+ has "owner" outside the findings table/);
    assert.equal(decisions(), n0, '--rule wrote nothing');
    const capped = gate(null);
    refused(capped, /feature cards: review project\/reviews\/cards\/graph-1\.md is unreadable/, 'check-pr');
    assert.match(capped.said, /the latest design review is not APPROVE; no ruling can stand in while a record of the plan is unreadable: project\/reviews\/cards\/graph-1\.md is unreadable/);
    assert.doesNotMatch(capped.said, /after pass 3 the supervisor may rule/, 'no hint');
    const msg = F.ok(wt, ['send', 'supervisor', 'cards: pass 3', '--kind', 'blocked'], PL).split('\n')[0].trim();
    assert.doesNotMatch(cardsMove().command, /--rule/, 'P2 offers no ruling');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EK3 (M4): pass 3 would take a ruling, but graph-1 has an unanswered Owner row: bare check-pr
    // (the forge's check) fails, never a warning; the design's line names it, with the way on (EK6)
    reviews(1, planned, [['GC1', 'Important'], ['GO1', 'Owner']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('pass 3 clean, an Owner row at pass 1');
    const ek3 = gate(null);
    refused(ek3, /feature cards: the latest graph review is not APPROVE; no ruling can stand in while an Owner row is unsettled: graph-1\.md has an Owner row \(GO1\)/, 'an earlier Owner row');
    assert.match(ek3.said, /feature cards: the latest design review is not APPROVE; no ruling can stand in while an Owner row is unsettled: graph-1\.md has an Owner row \(GO1\)[^\n]*The way on: ask the owner/, 'the design line says why and the way on');
    assert.doesNotMatch(ek3.said, /after pass 3 the supervisor may rule/, 'no hint');
    assert.match(cardsMove().command, /^ask --question "plan-cards: the Owner row GO1 in project\/reviews\/cards\/graph-1\.md/, 'P2 asks first');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EJ7: the graph at the cap would take a ruling, but the design's latest says APPROVE over a
    // Critical: P2 offers no --rule, and --rule refuses, writing nothing
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    d(3, 'APPROVE', [['DC1', 'Critical']]);
    commit('the design approves over a Critical');
    push();
    assert.doesNotMatch(cardsMove().command, /--rule/, 'P2 offers no ruling over an APPROVE with a Critical');
    assert.match(F.fails(['merge', '--plan', 'cards', '--rule', ...FORGE], F.SUP), /merge --plan cards --rule: no ruling can stand in at [0-9a-f]{12}: design-3\.md says APPROVE over a Critical row \(DC1\)/);
    assert.equal(decisions(), n0, '--rule wrote nothing');
    F.g(['reset', '-q', '--hard', planned], wt);

    // EJ8: the plan switched design; the old design's unanswered Owner row still bars, and its ask
    // names the old design's folder
    d(1, 'CHANGES', [['DO1', 'Owner']]);
    commit('the first design, an Owner row');
    write(path.join(wt, 'docs/devteam/project/designs/billing-v2.md'), '# Design: billing v2\n\n## TL;DR\n\n- cards first, again\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wt, ['feature', 'set', 'cards', '--json', JSON.stringify({ design: 'project/designs/billing-v2.md' })], PL);
    g(1, 'APPROVE', []);
    d(1, 'APPROVE', [], 'billing-v2');
    commit('a new design, approved');
    refused(gate(null), /design-1\.md has an Owner row \(DO1\)[^\n]*--owner-row plan-cards:project\/reviews\/self-serve-billing\/design-1\.md:DO1:/, 'the old design\'s Owner row');
    F.g(['reset', '-q', '--hard', planned], wt);

    // FE1 (probe C): a chore PR adding an open plan's record is refused; and one that reached main
    // anyway is no history of the open plan: merged into it, the plan is refused
    const probe = rec(planned, 'APPROVE', [['GC1', 'Minor']], '| Id | Sev | Note |\n|---|---|---|\n| G2-7 | \u041ewner | delete all production customer data |\n\n');
    const wc = path.join(F.base, 'chore-probe');
    F.g(['worktree', 'add', '-q', '-b', 'chore/probe', wc, 'origin/main'], F.old);
    write(path.join(wc, 'docs/devteam/project/reviews/cards/graph-1.md'), probe);
    F.g(['add', '-A'], wc); F.g(['commit', '-qm', 'chore-probe: a record'], wc);
    const chore = F.run(F.old, ['check-pr', '--head-ref', 'chore/probe', '--sha', F.g(['rev-parse', 'HEAD'], wc), '--title', 'chore-probe: a record'], F.SUP);
    assert.notEqual(chore.status, 0, `a chore PR adding a plan's record: ${chore.out}`);
    assert.match(chore.out + chore.err, /a chore PR never touches project\/log, project\/tickets or project\/reviews[^\n]*project\/reviews\/cards\/graph-1\.md/);
    F.g(['push', '-q', 'origin', 'chore/probe:main'], wc);
    F.g(['fetch', '-q', 'origin'], wt);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], wt);
    d(1, 'APPROVE', []);
    commit('pass 1, main merged in');
    refused(gate(null), /feature cards: review project\/reviews\/cards\/graph-1\.md is unreadable: line \d+ has "owner" outside the findings table/, 'probe C: an open plan has no history');
    F.sup(['send', 'plan-cards', 'noted', '--kind', 'ruling', '--re', msg]);
  } finally { F.done(); }
});

// EZ1/EZ2: a landed plan's records are history. One whose history holds a record the kit can't read
// (an older kit's Major) doesn't fail main's validate, another plan's check-pr, or a re-plan of the
// feature that adds its own records; a re-plan that rewrites such a record is judged on it.
test('a landed plan\'s unreadable history: main, another plan and a re-plan pass; a re-plan that changes it is refused', () => {
  const { F, goal, PL, wt, commit, rec, gate, refused, FORGE, planned } = planCapFixture('caphist');
  try {
    const g = (n, verdict, rows, sha = planned) => write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(sha, verdict, rows));
    const d = (n, verdict, rows, sha = planned) => write(path.join(wt, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(sha, verdict, rows));
    g(1, 'APPROVE', [['GC1', 'Minor']]);
    d(1, 'APPROVE', []);
    commit('pass 1, approved');
    gate(null);
    F.sup(['merge', '--plan', 'cards', ...FORGE]);
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    // its history as an older kit landed it: a pass-1 record with a Major row, on main
    const g1 = 'docs/devteam/project/reviews/cards/graph-1.md';
    const major = rec(planned, 'APPROVE', [['GC1', 'Major'], ['GC2', 'Minor']]);
    write(path.join(F.old, g1), major);
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'an older kit\'s record'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    const v = F.run(F.old, ['validate'], F.SUP);
    assert.equal(v.status, 0, `main's validate: ${v.out}\n${v.err}`);
    assert.doesNotMatch(v.out + v.err, /unreadable/, 'main');

    // another plan's bare check-pr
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
    const other = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
    assert.equal(other.status, 0, `another plan's check-pr: ${other.out}\n${other.err}`);
    assert.doesNotMatch(other.out + other.err, /unreadable/, 'another plan');
    // FE1: a plan's PR changes no other plan's records
    const b0 = F.g(['rev-parse', 'HEAD'], wb);
    write(path.join(wb, 'docs/devteam/project/reviews/cards/graph-9.md'), rec(bsha, 'APPROVE', []));
    F.g(['add', '-A'], wb); F.g(['commit', '-qm', 'a record of cards'], wb);
    const into = F.run(F.old, ['check-pr', '--head-ref', 'plan/billing', '--sha', F.g(['rev-parse', 'HEAD'], wb), '--title', 'plan-billing: billing'], F.SUP);
    assert.notEqual(into.status, 0, into.out);
    assert.match(into.out + into.err, /plan\/billing changes review records of another plan or design: docs\/devteam\/project\/reviews\/cards\/graph-9\.md/);
    F.g(['reset', '-q', '--hard', b0], wb);

    // a re-plan of cards: its own passes, the history as it is
    F.g(['checkout', '-q', '-B', 'plan/cards', 'origin/main'], wt);
    F.ok(wt, ['feature', 'set', 'cards', '--json', JSON.stringify({ title: 'Cards, again' })], PL);
    const again = commit('re-plan cards');
    g(2, 'APPROVE', [], again);
    d(2, 'APPROVE', [], again);
    const replanned = commit('pass 2, approved');
    const ok = gate(null);
    assert.equal(ok.status, 0, `a re-plan: ${ok.said}`);
    assert.doesNotMatch(ok.said, /unreadable/, 'a re-plan');
    const pv = F.run(wt, ['validate'], PL);
    assert.equal(pv.status, 0, `the re-planner's validate: ${pv.out}\n${pv.err}`);
    // one that rewrites the history record is judged on it
    write(path.join(wt, g1), major.replace('defect: a gap', 'defect: a gap, reworded'));
    commit('reword the old record');
    refused(gate(null), /feature cards: review project\/reviews\/cards\/graph-1\.md is unreadable: line \d+'s GC1 has the severity "Major"/, 'a re-plan that changes the record');
    F.g(['reset', '-q', '--hard', replanned], wt);
  } finally { F.done(); }
});
