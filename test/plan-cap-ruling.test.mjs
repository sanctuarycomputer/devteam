import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { threadsFixture, write } from './lib/kit.mjs';

// quality.md §3, Passes: a design or graph review still at CHANGES after pass 3 goes to the
// supervisor. Its approve-feature-plan ruling lands the plan (merge --plan --ruling) only on a
// CHANGES at pass 3 or later with no Critical, naming every Important finding, at a commit that
// holds at the head; a landed plan stays valid on main by the act that merged it.
test('merge --plan --ruling: the supervisor\'s ruling after pass 3 stands in for an APPROVE, and only then', () => {
  const F = threadsFixture('capruling');
  try {
    const { goal } = F.approval();
    F.owner(['goal', 'decide', goal, 'approve']);
    const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'cards' };
    const wt = path.join(F.base, 'plan-cards');
    F.g(['worktree', 'add', '-q', '-b', 'plan/cards', wt, 'origin/main'], F.old);
    const commit = (msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
    const rec = (sha, verdict, rows) => `- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${rows.map(([id, sev]) => `| ${id} | ${sev} | planning.md D4 | tickets | defect: a gap | |`).join('\n')}\n\nVerdict: ${verdict} ${sha}\n`;
    const reviews = (n, sha, graphRows, designRows) => {
      write(path.join(wt, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(sha, 'CHANGES', graphRows));
      write(path.join(wt, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(sha, 'CHANGES', designRows));
    };
    const gate = (ruling) => {
      F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
      const r = F.run(F.old, ['check-pr', '--head-ref', 'plan/cards', '--sha', F.g(['rev-parse', 'HEAD'], wt), '--title', 'plan-cards: cards', ...(ruling ? ['--ruling', ruling] : [])], F.SUP);
      return { status: r.status, said: `${r.out}\n${r.err}` };
    };
    const refused = (g, re, when) => { assert.notEqual(g.status, 0, `${when}: ${g.said}`); assert.match(g.said, re, when); };
    // a commit time is in whole seconds: a ruling made a second after the records it saw
    const tick = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
    const decide = (what, cls = 'approve-feature-plan') => tick() && F.sup(['decide', '--class', cls, '--scope', 'plan-cards', '--', what]).split('\n')[0].trim();

    write(path.join(wt, 'docs/devteam/project/designs/self-serve-billing.md'), '# Design: billing\n\n## TL;DR\n\n- cards first\n\n## Goals\n\nadmins pay alone\n');
    F.ok(wt, ['feature', 'add', 'cards', '--json', JSON.stringify({ title: 'Cards', goals: [goal], preconditions: [`${goal}#1`], design: 'project/designs/self-serve-billing.md', stories: [{ id: 'CARD-S1', text: 'admin adds a card', release: 'v0.2.0' }] })], PL);
    F.ok(wt, ['ticket', 'add', 'card-01-capture', '--json', JSON.stringify({ title: 'card capture', feature: 'cards', component: 'card', kind: 'build', size: 'S', risk: 'normal', serves: ['CARD-S1'], depends_on: [], touches: ['cards/**'], done_when: ['card test passes in CI'] })], PL);
    const planned = commit('plan cards');
    const at = planned.slice(0, 12);

    // a first review saved as pass 3 is no pass 3: its track's passes 1 and 2 are missing
    reviews(3, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('a lone pass 3');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1 and DC1 fixed at ${at}`)), /graph-3\.md is no pass 3: graph passes 1, 2 of its track are missing/, 'a lone pass 3');
    F.g(['reset', '-q', '--hard', planned], wt);

    // pass 2 at CHANGES: the cap is not reached, so no ruling stands in
    reviews(1, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    reviews(2, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('reviews 1-2');
    refused(gate(decide(`cards: GC1 and DC1 fixed at ${at}`)), /the latest graph review is not APPROVE; d-\S+ can't stand in for graph-2\.md: a ruling counts only on a CHANGES at pass 3 or later/, 'a ruling at pass 2');

    // pass 3 at CHANGES with Important findings only
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important'], ['GC4', 'Minor']], [['DC1', 'Important']]);
    commit('reviews 3');
    // the planner fixes what pass 3 found: the reviews' own commit no longer holds, the ruling's does
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1-GC3, DC1 fixed"}'], PL);
    const fixed = commit('revision 4');
    const capped = fixed;
    const at4 = fixed.slice(0, 12);
    refused(gate(null), /feature cards: the latest graph review is not APPROVE\n/, 'no ruling');
    // a ruling naming every Important finding (GC1-GC3 a run), at a commit that holds at the head
    const ruling = decide(`cards at the pass-3 cap: graph-3.md GC1-GC3 and design-3.md DC1 fixed at ${at4}; no fourth pass`);
    const ok = gate(ruling);
    assert.equal(ok.status, 0, `the ruling at the cap: ${ok.said}`);
    assert.doesNotMatch(ok.said, /not APPROVE/);
    refused(gate(decide(`cards: graph-3.md: GC1-GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name design-3\.md, the record it would rule on/, 'a ruling that names no design record');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1, GC3 and DC1 fixed at ${at4}`)), /d-\S+ doesn't name graph-3\.md's GC2/, 'a ruling that skips a finding');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`, 'replan-within-feature')), /d-\S+ is not the supervisor's approve-feature-plan decision/, 'a ruling of another class');
    refused(gate(F.sup(['decide', '--class', 'approve-feature-plan', '--scope', 'plan-billing', '--', `graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`]).split('\n')[0].trim()), /d-\S+ is not about plan-cards/, 'a ruling on another plan');
    refused(gate(decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at}`)), /d-\S+ names no commit that holds at the head/, 'a ruling at the commit before the fixes');
    const undone = decide(`cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed at ${at4}`);
    F.owner(['correct', undone, '--reason', 'pass 3 found a real gap']);
    refused(gate(undone), /d-\S+ was corrected/, 'a corrected ruling');
    refused(gate(decide('cards: graph-3.md, design-3.md: GC1-GC3 and DC1 fixed')), /d-\S+ names no commit that holds at the head/, 'a ruling that names no commit');

    // records written after the ruling are outside it, even reusing its ids: a pass 4 ...
    write(path.join(wt, 'docs/devteam/project/reviews/cards/graph-4.md'), rec(fixed, 'CHANGES', [['GC1', 'Important']]));
    commit('a pass 4 after the ruling');
    refused(gate(ruling), /d-\S+ doesn't name graph-4\.md, the record it would rule on/, 'a pass 4 after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);
    // ... and a pass 3 rewritten after it
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important']], [['DC1', 'Important']]);
    commit('pass 3 rewritten after the ruling');
    refused(gate(ruling), /graph-3\.md was committed after d-\S+: a ruling covers only records it saw/, 'a pass 3 rewritten after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);

    // a Critical in pass 3 stops the plan, whatever the ruling says
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Critical']], [['DC1', 'Important']]);
    commit('a Critical at pass 3');
    refused(gate(ruling), /graph-3\.md has a Critical finding \(GC2\), which stops the plan: no ruling lands it/, 'a Critical at pass 3');
    F.g(['reset', '-q', '--hard', capped], wt);
    // the same in the design track
    reviews(3, planned, [['GC1', 'Important'], ['GC2', 'Important'], ['GC3', 'Important']], [['DC1', 'Critical']]);
    commit('a Critical at design pass 3');
    refused(gate(ruling), /design-3\.md has a Critical finding \(DC1\)/, 'a design Critical at pass 3');
    F.g(['reset', '-q', '--hard', capped], wt);

    // the plan changed after the commit the ruling names: it no longer holds
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"size":"M"}'], PL);
    commit('after the ruling');
    refused(gate(ruling), /d-\S+ names no commit that holds at the head/, 'a plan changed after the ruling');
    F.g(['reset', '-q', '--hard', capped], wt);

    // merge takes --ruling only with --plan
    assert.match(F.fails(['merge', 'card-01-capture', '--ruling', ruling], F.SUP), /--ruling <d-…> goes with merge --plan <feature>/);

    // it lands under the ruling: merge --plan --ruling records it on the act, and main's validate reads it there
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    const body = path.join(F.base, 'pr-cards.md');
    write(body, '# plan-cards: cards\n\nCards.\n\n## One-way doors\n\nNone.\n');
    const NOT = /the latest (graph|design) review is not APPROVE/;
    refused((() => { const r = F.run(F.old, ['merge', '--plan', 'cards', '--no-gates', '--title', 'plan-cards: cards', '--body-file', body], F.SUP); return { status: r.status, said: `${r.out}\n${r.err}` }; })(), NOT, 'merge --plan with no ruling');
    F.sup(['merge', '--plan', 'cards', '--no-gates', '--ruling', ruling, '--title', 'plan-cards: cards', '--body-file', body]);
    const planAct = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan').pop();
    assert.equal(planAct.ruling, ruling, 'the act names the ruling');
    assert.equal(planAct.decision, ruling, 'and cites it as its decision');
    assert.match(planAct.what, new RegExp(`; under ruling ${ruling}`), 'and says so');
    // main's checkout as merge left origin's main: the landed plan in its tree
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    const v = F.run(F.old, ['validate'], F.SUP);
    assert.match(v.out, /1 feature\(s\)/, `main's validate reads the landed plan: ${v.out}`);
    assert.doesNotMatch(`${v.out}\n${v.err}`, NOT, `landed under the ruling: ${v.out}`);

    // the owner corrects the ruling after it landed: main's validate only warns (an error would refuse
    // every later plan merge), metrics raises plan-ruling-corrected and the supervisor holds the re-review
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'a ruling that stands raises nothing');
    F.owner(['correct', ruling, '--reason', 'that plan needed its fourth pass']);
    const vc = F.run(F.old, ['validate'], F.SUP);
    assert.equal(vc.status, 0, `a corrected landed ruling refuses nothing: ${vc.out}\n${vc.err}`);
    assert.match(vc.out, /warning: feature cards: the latest graph review is not APPROVE; d-\S+ was corrected/, vc.out);
    assert.match(F.sup(['metrics', '--json']), /"kind":\s*"plan-ruling-corrected"[^}]*"severity":\s*"high"|"severity":\s*"high"[^}]*"kind":\s*"plan-ruling-corrected"/, 'the high finding');
    assert.match(F.sup(['moves', '--holder', 'supervisor']), /Re-review plan-cards: the owner corrected the ruling it landed under/, 'the move');
    // a later merge of that plan is the latest act: the old ruling carries nothing over to it
    tick();
    F.hand('supervisor', { type: 'act', id: `a-${new Date().toISOString().slice(0, 23).replace(/[-:T.]/g, '').replace(/^(\d{8})/, '$1-')}-supervisor`, class: 'approve-feature-plan', what: 'merged plan/cards again', refs: ['cards'], reversible: false }, 0);
    const vl = F.run(F.old, ['validate'], F.SUP);
    assert.notEqual(vl.status, 0, 'a re-plan merged with no ruling stands on its own reviews');
    assert.match(vl.out, /error: feature cards: the latest graph review is not APPROVE\n/, vl.out);
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'the finding clears');
  } finally { F.done(); }
});
