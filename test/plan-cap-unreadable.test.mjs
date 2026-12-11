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
    F.sup(['send', 'plan-cards', 'noted', '--kind', 'ruling', '--re', msg]);
  } finally { F.done(); }
});
