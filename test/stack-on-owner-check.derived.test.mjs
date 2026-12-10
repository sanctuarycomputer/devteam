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
import { lander } from './lib/done-elsewhere.mjs';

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
    assert.match(prompt(F), /Once your final review approves, push, run phase blocked --note "waits for b-01-base to merge", and offer review capacity\./);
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

test('a stack no record names: check-pr fails closed; the supervisor\'s depends_on edit records it first, and it stays', () => {
  const S = fleet('stack-derived');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    // cut by hand from the base's head: no act names the stack, and a read derives none
    const head = S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.ok(!acts(F).some((a) => a.stacked_on), 'no stack record');
    assert.equal(S.statusRow(T).stacked_on, undefined, 'status reads the record alone');
    // the forge's check (check-pr) fails closed on it
    const body = path.join(F.base, 'pr-body.md');
    write(body, 'x\n');
    F.g(['fetch', '-q', 'origin'], F.old);
    const ct = F.run(F.old, ['check-pr', '--head-ref', `ticket/${T}`, '--sha', head, '--title', `${T}: x`, '--body-file', body]);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), new RegExp(`${head.slice(0, 12)} holds commits of b-01-base that main lacks, but no stack on b-01-base is on record`));
    // the probe: re-pointed at C by the supervisor; the stack on B is recorded before the edit, and stays
    finished(S, C, { 'lib/c/z.js': 'z\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    const rec = acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T);
    assert.equal(rec.length, 1);
    assert.match(rec[0].what, /a stacked start found from its branch$/);
    assert.equal(rec[0].stack_base, b.head);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B, 'a fact on record, whatever depends_on says');
    assert.match(JSON.parse(F.sup(['ready', '--json'])).waiting.find((x) => x.id === T)?.why ?? '', /still stacked on b-01-base/);
    // declined: its merge refuses B's content however the branch is rebuilt
    S.pick(b.q, 'Still broken');
    const w = S.wts[T];
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    write(path.join(w, 'web/s/y.js'), 'y\n');
    write(path.join(w, 'web/s/copy.js'), 'base work\n');
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'a squash that copies the base'], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B, 'a rebuilt branch ends nothing');
    const r = S.said(S.merge(T, '--dry-run'));
    assert.match(r, /it would land what b-01-base, a base it was stacked on, changed and main never got/);
    // a start is refused by the hold (re-pointed while on B), and records nothing twice
    F.g(['checkout', '-q', '--detach'], w);
    const wr = F.run(F.old, ['worker', T], failingTmux(S));
    assert.match(S.said(wr), /s-02-stacked is still stacked on b-01-base, which hasn't landed .*nothing was started/);
    assert.equal(acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T).length, 1);
  } finally { F.done(); }
});

test('a stack no record names, its base closed done elsewhere: recorded at the close, and still refused after merging main', () => {
  const S = fleet('stack-derived-elsewhere');
  const { F } = S;
  const land = lander(F);
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.phase(B, 'awaiting-word', 'done');
    F.sup(['ticket', 'done-elsewhere', B, '--commit', land('built elsewhere', 'web/a/z.js'), '--reason', 'a chore built it']);
    assert.ok(acts(F).some((a) => a.stacked_on === B && a.refs?.[0] === T), 'recorded before the close');
    // T merges main: B counts as landed, and its branch still never landed
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w); F.g(['merge', '-q', '--no-edit', 'origin/main'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    assert.equal(S.statusRow(T).stacked_on?.state, 'done-elsewhere');
    assert.deepEqual(S.findings(T), ['stacked-base-landed']);
    S.approve(T);
    S.finalReview(T, 'APPROVE', 2);
    const r = S.merge(T);
    assert.notEqual(r.status, 0, 'never lands the base\'s own branch');
    assert.match(S.said(r), /it would land what b-01-base, a base it was stacked on, changed and main never got/);
    assert.equal(S.onMain('web/a/x.js'), null, 'the base\'s own line is not on main');
  } finally { F.done(); }
});

test('passed means the owner passed the base at its head: declined, reworked and re-awaited is not, and nothing says merge it until they pass it', () => {
  const S = fleet('stack-reworked');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.pick(b.q, 'Still broken');
    assert.equal(S.statusRow(T).stacked_on.state, 'declined');
    // reworked to a new head, re-reviewed, at awaiting-word again with no new ask
    S.phase(B, 'awaiting-word', 'build');
    S.commit(B, 'web/a/x.js', 'base work, fixed\n');
    const fixed = S.finalReview(B, 'APPROVE', 2);
    S.phase(B, 'build', 'awaiting-word');
    assert.equal(S.statusRow(T).stacked_on.state, 'reworked');
    assert.equal(pill(F), 'stacked on b-01-base, base reworked: owner not asked yet');
    assert.deepEqual(S.findings(T), [], 'no moved flag before the owner passes that head');
    const text = () => [F.sup(['status']), F.sup(['metrics']), JSON.stringify(JSON.parse(F.sup(['moves', '--json'])).moves.filter((m) => m.subject === `ticket:${T}`))].join('\n');
    assert.doesNotMatch(text(), /merge ticket\/b-01-base/);
    // asked again: awaiting, and still no "merge its head" (the owner said no on this stack)
    const q2 = S.ask(B);
    assert.equal(S.statusRow(T).stacked_on.state, 'awaiting');
    assert.deepEqual(S.findings(T), []);
    assert.doesNotMatch(text(), /merge ticket\/b-01-base/);
    // the owner passes that head: passed, and now it moved, with that head named
    S.pass(q2);
    assert.equal(S.statusRow(T).stacked_on.state, 'passed');
    assert.equal(pill(F), 'stacked on b-01-base, base passed, waiting to merge');
    assert.deepEqual(S.findings(T), ['stacked-base-moved']);
    assert.match(text(), new RegExp(`merge ticket/b-01-base at ${fixed.slice(0, 8)} into ticket/s-02-stacked`));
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

test('a stack found only from the branch is recorded when its base is superseded, and ends on unstack', () => {
  const S = fleet('stack-derived-unstack');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    assert.equal(acts(F).find((a) => a.stacked_on === B && a.refs?.[0] === T)?.stack_base, b.head, 'recorded before the supersede');
    assert.equal(S.statusRow(T).stacked_on?.state, 'superseded');
    F.sup(['unstack', T]);
    assert.equal(S.statusRow(T).stacked_on, undefined, 'ended, though its branch still holds the base');
    // its merge still owes the fresh review and refuses the base's content
    const r = S.said(S.merge(T, '--dry-run'));
    assert.match(r, /its stack on b-01-base ends without b-01-base merging/);
    assert.match(r, /it would land what b-01-base, a base it was stacked on, changed and main never got/);
  } finally { F.done(); }
});

test('a stack no record names is recorded by merge, and by worker <id>', () => {
  for (const how of ['merge', 'worker']) {
    const S = fleet(`stack-record-${how}`);
    const { F } = S;
    try {
      const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
      S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
      if (how === 'merge') assert.match(S.said(S.merge(T, '--dry-run')), /it was stacked on b-01-base|depends on b-01-base/);
      else { F.g(['checkout', '-q', '--detach'], S.wts[T]); F.run(F.old, ['worker', T], failingTmux(S)); assert.match(prompt(F), /Stacked: this ticket's branch starts from ticket\/b-01-base/); }
      const rec = acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T);
      assert.equal(rec.length, 1, `${how} records it`);
      assert.equal(rec[0].stack_base, b.head);
      assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    } finally { F.done(); }
  }
});
