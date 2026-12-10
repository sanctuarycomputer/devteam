// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check), from the
// finals at 43c48444: a declined base head only this clone's reflog still knows, a stackable ticket's
// next move and status, and a declined base that deletes a binary file main has. Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fleet } from './lib/stack-fleet.mjs';
import { write } from './lib/kit.mjs';
import fs from 'node:fs';

const B = 'b-01-base';
const T = 's-02-stacked';
const R8 = 'r-08-replace';
test('a declined base head seen only in the reflog never lands through the stacked ticket', () => {
  const S = fleet('stack-reflog');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'base one\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // the base pushes on (no phase line), the stacked ticket takes it in
    const c2 = S.commit(B, 'web/a/extra.js', 'declined extra line\n');
    const w = S.wts[T];
    F.g(['merge', '-q', '--no-edit', c2], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    // the base goes back to its first head; the reflog alone remembers c2
    const wb = S.wts[B];
    F.g(['reset', '-q', '--hard', base], wb); F.g(['push', '-q', '-f', 'origin', `ticket/${B}`], wb);
    S.F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/r/**'], done_when: ['its test passes in CI'] })]);
    S.F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    S.F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
    S.branch(R8, 'origin/main', { 'web/r/r.js': 'r\n' });
    S.approve(R8);
    F.sup(['merge', R8, '--no-gates']);
    S.unstack(T, no);
    // the stacked ticket rebases its own work and the base's first head away, keeping c2's file
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['rebase', '-q', '--onto', 'origin/main', base], w);
    F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, `refused: ${S.said(r)}`);
    assert.match(S.said(r), /web\/a\/extra\.js/);
    assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'unstacked, flagged while it still carries the declined base');
  } finally { F.done(); }
});

test('a stackable ticket\'s next move is a start, its status building once started', () => {
  const S = fleet('stack-moves');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.ask(B);
    assert.equal(S.row(T)?.mode, 'stacked');
    const mv = JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === `ticket:${T}` || m.subject === T);
    assert.ok(['start-worker', 'waits-for-slot'].includes(mv?.move), JSON.stringify(mv));
    S.madeStacked(T, B, base);
    const wt = `${F.base}/wt-manual-${T}`;
    F.g(['worktree', 'add', '-q', '-b', `ticket/${T}`, wt, base], F.old);
    for (const f of ['spec.md', 'plan.md']) write(`${wt}/docs/devteam/project/tickets/${T}/${f}`, '# x\n\n## TL;DR\n\n- x\n');
    F.g(['add', '-A'], wt); F.g(['commit', '-q', '-m', 'start'], wt); F.g(['push', '-q', 'origin', `ticket/${T}`], wt);
    S.approve(T);
    S.phase(T, null, 'starting'); S.phase(T, 'starting', 'build');
    const st = S.statusRow(T);
    assert.equal(st.stage, 'building');
    assert.equal(st.stacked_on?.ticket, B);
  } finally { F.done(); }
});

test('a declined base that deletes a binary file main has never deletes it through the stacked ticket', () => {
  const S = fleet('stack-bindel');
  const { F } = S;
  try {
    const bytes = Buffer.from([0, 1, 2, 3, 255, 0, 10, 0, 7]);
    fs.mkdirSync(`${F.old}/web/a`, { recursive: true });
    fs.writeFileSync(`${F.old}/web/a/logo.bin`, bytes);
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'logo'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    S.branch(B, 'origin/main', { 'web/a/x.js': 'base work\n' });
    const wb = S.wts[B];
    F.g(['rm', '-q', 'web/a/logo.bin'], wb); F.g(['commit', '-qm', 'drop the logo'], wb);
    const del = F.g(['rev-parse', 'HEAD'], wb);
    const base = S.finalReview(B, 'APPROVE', 2);
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    S.F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/r/**'], done_when: ['its test passes in CI'] })]);
    S.F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    S.F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
    S.branch(R8, 'origin/main', { 'web/r/r.js': 'r\n' });
    S.approve(R8);
    F.sup(['merge', R8, '--no-gates']);
    S.unstack(T, no);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const start = F.g(['rev-parse', 'HEAD'], w);
    const mine = F.g(['rev-list', '--reverse', '--no-merges', `${base}..${start}`], w).split('\n').filter(Boolean);
    // its own commits on main, plus the base's deletion cherry-picked
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    for (const c of [del, ...mine]) F.g(['cherry-pick', '--allow-empty', '-X', 'theirs', c], w);
    F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, 'refused: it would delete what the declined base deleted');
    assert.match(S.said(r), /web\/a\/logo\.bin \(deleted\)/, 'the merge error names the binary path');
  } finally { F.done(); }
});
