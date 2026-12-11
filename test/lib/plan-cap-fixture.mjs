// The fixture plan-cap-ruling.test.mjs and plan-cap-corrected.test.mjs share: a fleet with one
// approved goal, and a planner's plan/cards branch (feature cards on the design self-serve-billing,
// one ticket) committed once, with the helpers both files drive it with.
import assert from 'node:assert/strict';
import path from 'node:path';
import { threadsFixture, write } from './kit.mjs';
import { moveErrors, wrapperErrors } from './next-move-check.mjs';

// a move's command as argv lists, one per ", then " step, with "…" given as fill
export function steps(command, fill) {
  return command.split(', then ').map((step) => {
    const argv = [];
    for (const m of step.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g)) argv.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
    return argv.map((a) => (a === '…' ? fill : a));
  });
}

export function planCapFixture(name) {
  const F = threadsFixture(name);
  try { return planCards(F); } catch (e) { F.done(); throw e; }
}
function planCards(F) {
  const { goal } = F.approval();
  F.owner(['goal', 'decide', goal, 'approve']);
  const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'cards' };
  const wt = path.join(F.base, 'plan-cards');
  F.g(['worktree', 'add', '-q', '-b', 'plan/cards', wt, 'origin/main'], F.old);
  const commit = (msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
  // a review record: its findings table from rows [id, severity, finding], prose before it (extra)
  const rec = (sha, verdict, rows, extra = '') => `- Reviewer: reviewer-b\n\n${extra}| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n${rows.map(([id, sev, finding = 'defect: a gap']) => `| ${id} | ${sev} | planning.md D4 | tickets | ${finding} | |`).join('\n')}\n\nVerdict: ${verdict} ${sha}\n`;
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
  // moves --json, held to next-move@1
  const moves = () => { const j = JSON.parse(F.sup(['moves', '--json'])); assert.deepEqual(wrapperErrors('moves', j), []); for (const m of j.moves) assert.deepEqual(moveErrors(m), [], `${m.subject} ${m.move}`); return j.moves; };
  const cardsMove = () => moves().find((m) => m.subject === 'planner:cards');
  const body = path.join(F.base, 'pr-cards.md');
  write(body, '# plan-cards: cards\n\nCards.\n\n## One-way doors\n\nNone.\n');
  // the fixture's forge is git: a merge names the PR's title and body, and runs no gates
  const FORGE = ['--no-gates', '--title', 'plan-cards: cards', '--body-file', body];
  // a move's command run as offered, by the supervisor (merge with the fixture's forge flags)
  const runMove = (m, fill) => { for (const argv of steps(m.command, fill)) F.sup(argv[0] === 'merge' ? [...argv, ...FORGE] : argv); };

  write(path.join(wt, 'docs/devteam/project/designs/self-serve-billing.md'), '# Design: billing\n\n## TL;DR\n\n- cards first\n\n## Goals\n\nadmins pay alone\n');
  F.ok(wt, ['feature', 'add', 'cards', '--json', JSON.stringify({ title: 'Cards', goals: [goal], preconditions: [`${goal}#1`], design: 'project/designs/self-serve-billing.md', stories: [{ id: 'CARD-S1', text: 'admin adds a card', release: 'v0.2.0' }] })], PL);
  F.ok(wt, ['ticket', 'add', 'card-01-capture', '--json', JSON.stringify({ title: 'card capture', feature: 'cards', component: 'card', kind: 'build', size: 'S', risk: 'normal', serves: ['CARD-S1'], depends_on: [], touches: ['cards/**'], done_when: ['card test passes in CI'] })], PL);
  const planned = commit('plan cards');
  return { F, goal, PL, wt, commit, rec, reviews, gate, refused, tick, decide, moves, cardsMove, body, FORGE, runMove, planned };
}
