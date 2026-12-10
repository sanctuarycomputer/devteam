// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check) whose base
// never lands its own branch: closed done elsewhere, the stacked ticket is flagged, with the step that
// clears it (its own commits alone on main), until the content rule passes; the re-reviews a stack
// asks for are no churn, and a blocked stacked worker with a flag is no ask. Also: unstack takes only
// the owner's no given since the stack began, and paths git quotes are read by their names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { fleet } from './lib/stack-fleet.mjs';
import { lander } from './lib/done-elsewhere.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const kinds = (F, id) => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.subject === id);

test('a base closed done elsewhere: flagged until its own commits stand alone on main, never told to wait, then it lands', () => {
  const S = fleet('stack-elsewhere');
  const { F } = S;
  const land = lander(F);
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'the base built it this way\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.ask(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.phase(T, null, 'starting'); S.phase(T, 'starting', 'build');
    S.approve(T);
    // the owner closes the base: a chore built it another way
    S.phase(B, 'awaiting-word', 'done');
    F.sup(['ticket', 'done-elsewhere', B, '--commit', land('built elsewhere', 'web/a/z.js'), '--reason', 'a chore built it']);
    const first = S.statusRow(T).stacked_on;
    assert.deepEqual(first.flags, ['stacked-base-landed']);
    const f1 = kinds(F, T).find((f) => f.kind === 'stacked-base-landed');
    assert.match(f1.suggestion, /put s-02-stacked's own commits alone on main: cherry-pick only them onto origin\/main/);
    // merging main takes in the commit, not the base's own content: still flagged
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w); F.g(['merge', '-q', '--no-edit', 'origin/main'], w); F.g(['push', '-q', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2);
    S.finalReview(T, 'APPROVE', 3);
    const f2 = kinds(F, T).find((f) => f.kind === 'stacked-base-landed');
    assert.match(f2?.detail ?? '', /was closed done elsewhere at [0-9a-f]{12}, and ticket\/s-02-stacked still carries content of b-01-base that main never got/);
    // the re-reviews the stack asked for, each after an approval, are no churn
    assert.equal(kinds(F, T).filter((f) => f.kind === 'review-churn').length, 0, 'three approved passes of a stacked ticket: owed, not churn');
    const m = S.merge(T, '--dry-run');
    assert.notEqual(m.status, 0);
    assert.match(S.said(m), /it would land what b-01-base, a base it was stacked on, changed and main never got \(.*\): a rebase, squash or move copies those lines, so take them out of its branch \(put s-02-stacked's own commits alone on main/);
    assert.doesNotMatch(S.said(m), /or wait for b-01-base/, 'a closed base never lands: nothing to wait for');
    // blocked, with the flag giving its step: no ask of the owner
    S.phase(T, 'build', 'blocked');
    assert.deepEqual(kinds(F, T).filter((f) => ['blocked', 'blocked-without-question'].includes(f.kind)), [], 'the flag speaks for it');
    // its own commits alone on main: clear, and it lands
    const was = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', was, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w);
    F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 4);
    assert.deepEqual(S.statusRow(T).stacked_on.flags, []);
    // closed done elsewhere, its own branch never merged: a fresh full review is owed, as after unstack
    const owed = S.merge(T, '--dry-run');
    assert.notEqual(owed.status, 0);
    assert.match(S.said(owed), /its stack on b-01-base ended without b-01-base merging.*"- Stack check: b-01-base"/);
    S.finalReview(T, 'APPROVE', 5, B);
    const ok = S.merge(T);
    assert.equal(ok.status, 0, S.said(ok));
    assert.equal(S.onMain('web/a/x.js'), null, 'none of the base on main');
  } finally { F.done(); }
});

test('unstack takes only the owner\'s no, and only one given since the stack began and since the base last asked at a new head', () => {
  const S = fleet('stack-unstack-when');
  const { F } = S;
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    const before = S.ask(B);
    S.words(before, 'It still drops the audio when the phone locks');
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    const refused = (q, re) => { const r = F.run(F.old, ['unstack', T, '--answer', q], S.SUP); assert.notEqual(r.status, 0, q); assert.match(S.said(r), re); };
    refused(before, /before s-02-stacked was stacked on b-01-base/);
    const passed = S.ask(B);
    S.pass(passed);
    refused(passed, /is the owner's pass of b-01-base's own check: it keeps the base/);
    const old = S.ask(B);
    S.words(old, 'Still broken, please start over');
    // the base changed and asked for the word again at its new head: that no was about the old one
    S.commit(B, 'web/a/x.js', 'x, fixed\n');
    S.phase(B, 'awaiting-word', 'build'); S.phase(B, 'build', 'awaiting-word');
    refused(old, /before b-01-base last asked for the word at a new head .*: that answer is about an older b-01-base/);
    const no = S.ask(B);
    S.words(no, 'Still broken at the new head too');
    S.unstack(T, no);
    assert.equal(S.statusRow(T).stacked_on, undefined);
    // unstacked while its base still works on: its own commits alone on main still owe a fresh full review
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const had = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', had, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w);
    F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 2);
    assert.match(S.said(S.merge(T, '--dry-run')), /its stack on b-01-base ended without b-01-base merging/);
    S.finalReview(T, 'APPROVE', 3, B);
    assert.doesNotMatch(S.said(S.merge(T, '--dry-run')), /its stack on b-01-base ended/, 'the fresh review, naming its base, clears it');
  } finally { F.done(); }
});

test('a declined base\'s change to a file whose name git quotes, or holds a space, is read by its name', () => {
  const S = fleet('stack-quoted');
  const { F } = S;
  try {
    const Q = 'web/a/q"x.js';
    const SP = 'web/a/sp ace.js';
    write(path.join(F.old, Q), 'keep this line\n');
    write(path.join(F.old, SP), 'keep that line\n');
    F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'two files'], F.old); F.g(['push', '-q', 'origin', 'HEAD:main'], F.old); F.g(['fetch', '-q', 'origin'], F.old);
    // the base empties both; a stacked ticket that copies the same cuts by hand carries them
    const base = S.branch(B, 'origin/main', { [Q]: '', [SP]: '' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, 'origin/main', { [Q]: '', [SP]: '', 'web/s/y.js': 'y\n' });
    S.approve(T);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /web\/a\/q"x\.js: -"keep this line"/);
    assert.match(S.said(r), /web\/a\/sp ace\.js: -"keep that line"/);
  } finally { F.done(); }
});
