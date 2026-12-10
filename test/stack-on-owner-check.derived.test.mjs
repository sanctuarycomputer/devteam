// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed my check yet), from the
// finals at 24b5ede4: the stack is recorded when its branch is cut, before tmux, so a failed launch's
// retry is still stacked; with no record at all, a branch that holds an unmerged dependency's commits
// is stacked on it all the same (fail closed); status and the Board say where the base stands, and
// "awaiting your check" only while it does; a base sent back is never "moved" and never merged in; a
// stack unstacked for a superseded base opens again if the base comes back. Run with TMUX unset: the
// tmux here is a fake that fails, so no session ever starts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { fleet } from './lib/stack-fleet.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const C = 'c-03-other';
const R8 = 'r-08-replace';

function finished(S, id, files) {
  const head = S.branch(id, 'origin/main', files);
  S.phase(id, null, 'starting'); S.phase(id, 'starting', 'build'); S.phase(id, 'build', 'awaiting-word');
  S.approve(id);
  return { head, q: S.ask(id) };
}
// a tmux that fails every call: the launch stops after the branch is cut
function failingTmux(S) {
  const dir = path.join(S.F.base, 'fake-bin');
  write(path.join(dir, 'tmux'), '#!/bin/sh\n[ "$1" = "-V" ] && { echo "tmux 3.4"; exit 0; }\necho "no server" >&2\nexit 1\n');
  fs.chmodSync(path.join(dir, 'tmux'), 0o755);
  return { ...S.SUP, PATH: `${dir}:${process.env.PATH}` };
}
const acts = (F) => JSON.parse(F.sup(['log', '--type', 'act', '--json']));
const prompt = (F) => fs.readFileSync(path.join(F.old, `docs/devteam/run/prompts/${T}.txt`), 'utf8');
const pill = (F) => JSON.parse(F.sup(['dashboard-data'])).progress.tickets.find((t) => t.id === T)?.stacked_on?.pill ?? null;

test('a launch that fails after the branch is cut keeps the stack: its retry is still stacked', () => {
  const S = fleet('stack-failed-launch');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    const env = failingTmux(S);
    const first = F.run(F.old, ['worker', T], env);
    assert.notEqual(first.status, 0, 'the fake tmux fails the launch');
    const cut = acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T);
    assert.equal(cut.length, 1, S.said(first));
    assert.match(cut[0].what, new RegExp(`^cut ticket/${T} from ticket/${B} at ${b.head.slice(0, 8)}, a stacked start`));
    assert.equal(cut[0].stack_base, b.head);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B, 'stacked, with no launch act');
    // the first prompt never says to merge in a base's head that was sent back or declined
    assert.match(prompt(F), /Merge none of b-01-base's later commits in while it is sent back or declined: if the supervisor says it moved and is finished again, merge that head into your branch; once it has merged, merge main/);
    // the retry, in the worktree the failed launch left: still stacked, and its prompt says so
    const again = F.run(F.old, ['worker', T], env);
    assert.notEqual(again.status, 0);
    assert.doesNotMatch(S.said(again), /not stacked on its unmerged dependency/);
    assert.match(prompt(F), new RegExp(`Stacked: this ticket's branch starts from ticket/${B}`));
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    // that worktree gone too (its branch kept): a start again is still stacked, from its branch
    F.g(['worktree', 'remove', '--force', path.join(F.old, '.worktrees', T)], F.old);
    const third = F.run(F.old, ['worker', T], env);
    assert.match(S.said(third), new RegExp(`${T} restarts from ticket/${T}, still stacked on ticket/${B}`));
    assert.equal(F.g(['rev-parse', `ticket/${T}`], F.old), b.head, 'never from main');
    // and with its branch gone as well: cut again from the commit it was stacked on
    F.g(['worktree', 'remove', '--force', path.join(F.old, '.worktrees', T)], F.old);
    F.g(['branch', '-D', `ticket/${T}`], F.old);
    const fourth = F.run(F.old, ['worker', T], env);
    assert.match(S.said(fourth), new RegExp(`${T} has no branch past main, so it is cut again from ticket/${B} at ${b.head.slice(0, 8)}, where it was stacked, still stacked on ticket/${B}`));
    assert.equal(F.g(['rev-parse', `ticket/${T}`], F.old), b.head, 'cut from the base again, never from main');
  } finally { F.done(); }
});

test('with no record, a branch holding an unmerged dependency\'s commits is stacked on it all the same', () => {
  const S = fleet('stack-derived');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    // cut by hand from the base's head: no act names the stack
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.ok(!acts(F).some((a) => a.stacked_on), 'no stack record');
    const st = S.statusRow(T).stacked_on;
    assert.equal(st?.ticket, B, 'derived from its branch');
    assert.equal(st.state, 'awaiting');
    assert.equal(S.row(T)?.mode ?? 'stacked', 'stacked', 'never a build or plan-ahead row');
    // declined: the content rule refuses B's lines however the branch is rebuilt
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    const w = S.wts[T];
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    write(path.join(w, 'web/s/y.js'), 'y\n');
    write(path.join(w, 'web/s/copy.js'), 'base work\n');
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'a squash that copies the base'], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    // the branch no longer holds B's commits: no stack is derived, and nothing was recorded, so the copy
    // is the fresh review's to catch; with the branch on B's commits again, every rule is back
    assert.equal(S.statusRow(T).stacked_on, undefined);
    F.g(['merge', '-q', '--no-edit', b.head], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    assert.equal(S.statusRow(T).stacked_on.state, 'declined');
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /it was stacked on b-01-base: stacked-base-rejected/);
    assert.match(S.said(r), /it would land what b-01-base, a base it was stacked on, changed and main never got/);
    // a start records it and its prompt says it is stacked
    F.g(['checkout', '-q', '--detach'], w);
    const env = failingTmux(S);
    const started = F.run(F.old, ['worker', T], env);
    assert.match(S.said(started), new RegExp(`still stacked on ticket/${B}`));
    assert.ok(acts(F).some((a) => a.stacked_on === B && /a stacked start found from its branch/.test(a.what)), 'recorded at its start');
    assert.match(prompt(F), /Stacked: this ticket's branch started from ticket\/b-01-base/);
    // the hold: re-pointed at C while on B, it isn't ready and doesn't merge
    finished(S, C, { 'lib/c/z.js': 'z\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    assert.match(JSON.parse(F.sup(['ready', '--json'])).waiting.find((x) => x.id === T)?.why ?? '', /still stacked on b-01-base/);
  } finally { F.done(); }
});

test('the Board says where the base stands: awaiting your check only while it does; a base sent back is never moved', () => {
  const S = fleet('stack-states');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.equal(pill(F), 'stacked on b-01-base, awaiting your check');
    assert.match(F.sup(['status']), /\[stacked on b-01-base, awaiting the owner's check\]/);
    // a base commit pushed before its re-review: sent back, never "moved", and nothing says merge it in
    S.commit(B, 'web/a/x.js', 'base work, reworked\n');
    assert.deepEqual(S.findings(T), ['stacked-base-rejected']);
    assert.equal(pill(F), 'stacked on b-01-base, base sent back');
    const st = F.sup(['status']);
    assert.match(st, /\[stacked on b-01-base, base sent back: stacked-base-rejected\]/);
    for (const text of [st, F.sup(['metrics']), S.said(S.merge(T, '--dry-run'))]) assert.doesNotMatch(text, /merge ticket\/b-01-base/);
    // re-reviewed at its new head: finished again, so now it moved, and its step names that head
    const again = S.finalReview(B, 'APPROVE', 2);
    assert.deepEqual(S.findings(T), ['stacked-base-moved']);
    const found = JSON.stringify(JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.subject === T));
    assert.match(found, new RegExp(`finished again at ${again.slice(0, 8)}.*merge ticket/b-01-base at ${again.slice(0, 8)} into ticket/s-02-stacked`));
    assert.equal(pill(F), 'stacked on b-01-base, awaiting your check');
    // declined
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    assert.equal(pill(F), 'stacked on b-01-base, base declined: unstack needed');
    assert.doesNotMatch(F.sup(['status']), /merge ticket\/b-01-base/);
    // superseded, before unstack: not "ended" yet
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    assert.equal(pill(F), 'stacked on b-01-base, base superseded: unstack needed');
    const sup = F.sup(['status', '--json']);
    assert.doesNotMatch(sup, /ended without/);
    assert.match(S.said(S.merge(T, '--dry-run')), /its stack on b-01-base ends without b-01-base merging/);
  } finally { F.done(); }
});

test('passed, then merged: the pill follows, and once its branch holds the merge the stack is gone from status', () => {
  const S = fleet('stack-states-merged');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.pass(b.q);
    assert.equal(pill(F), 'stacked on b-01-base, base passed, waiting to merge');
    F.sup(['merge', B, '--no-gates']);
    assert.equal(pill(F), 'stacked on b-01-base, base merged');
    assert.deepEqual(S.findings(T), ['stacked-base-landed']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w); F.g(['merge', '-q', '--no-edit', 'origin/main'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    assert.equal(S.statusRow(T).stacked_on, undefined, 'the stack ended: status no longer marks it');
    assert.equal(pill(F), null);
    assert.doesNotMatch(F.sup(['status']), /stacked on b-01-base/);
  } finally { F.done(); }
});

test('unstacked for a superseded base, with no answer: the reason is recorded, and the stack opens again if the base comes back', () => {
  const S = fleet('stack-unstack-back');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    F.sup(['unstack', T]);
    const act = acts(F).filter((a) => a.unstacked_from === B).pop();
    assert.equal(act.unstack_reason, 'superseded');
    assert.equal(act.approved_by, undefined);
    assert.equal(S.statusRow(T).stacked_on, undefined);
    // the base active again: the stack is open again, and so is its hold (unstack dropped it from depends_on)
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: null })]);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    assert.match(JSON.parse(F.sup(['ready', '--json'])).waiting.find((x) => x.id === T)?.why ?? '', /still stacked on b-01-base/);
  } finally { F.done(); }
});

test('a stack found only from the branch ends on unstack too', () => {
  const S = fleet('stack-derived-unstack');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    F.sup(['unstack', T]);
    const act = acts(F).filter((a) => a.unstacked_from === B).pop();
    assert.equal(act.stack_base, b.head, 'the derived base, recorded');
    assert.equal(S.statusRow(T).stacked_on, undefined, 'ended, though its branch still holds the base');
    // its merge still owes the fresh review and refuses the base's content
    const r = S.said(S.merge(T, '--dry-run'));
    assert.match(r, /its stack on b-01-base ends without b-01-base merging/);
    assert.match(r, /it would land what b-01-base, a base it was stacked on, changed and main never got/);
  } finally { F.done(); }
});
