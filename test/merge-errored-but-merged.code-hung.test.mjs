// merge records its act when GitHub merged a PR although gh pr merge errored (kit-782): after a
// gh pr merge that exits non-zero, merge reads the PR's state from GitHub; MERGED at the gated
// head, for a PR open when merge began, is a landing (the act is written, records land as for a
// clean merge), read again while GitHub still says OPEN (three reads, ~2s apart); anything else is
// refused as before. Each test is a fixture with bare origins and a gh first on PATH whose pr merge
// can really merge into the bare origin (as GitHub would) and then exit 1. Every gh call after the
// gates has a timeout (kit-787): a gh pr merge or a state read that never answers is killed at its
// bound and read as failed, so merge refuses as before instead of waiting on it; and a PR GitHub
// reports CLOSED at the gated head is refused, never adopted. So do merge's gh reads before and in
// its gates (kit-793): the PR read, the records' two reads in pinRecords and the covered_by read are
// killed at 15 s, and DEVTEAM_GH_TIMEOUT_MS sets the bounds only while DEVTEAM_TEST is set. Run with
// TMUX unset: no fixture here starts or stops a tmux server.
// This part: gh pr merge or its state read hung on the code PR, C7, C8 and C10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';

const { SUP, REFUSED, GH_BOUND, WITHIN, timed, tipOf, landedOn, mergeActs, readyOnGithub } = await setup();

test('C7 code, forge github: gh pr merge never answers; merge kills it at its bound, reads the state (still OPEN) and refuses as today, no act', { timeout: 300000 }, () => {
  const F = multiFixture('kit787-code-merge-hangs');
  const id = 'console-01-a';
  try {
    const { sha, gh } = readyOnGithub(F, id);
    gh.hangsMerge();
    const trunk = tipOf(F, F.console, 'trunk');
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after the hung gh pr merge returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(gh.prMerges().length, 1, 'one gh pr merge, never a second');
    assert.equal(gh.stateReads().length, 3, 'a killed gh pr merge reads as not merged: the state is read, three times while OPEN');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'nothing landed');
    assert.equal(landedOn(F, F.console, sha, 'trunk'), false);
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C8 code, forge github: gh pr merge exits non-zero and the state read never answers; merge kills it at its bound and refuses as today, no act', { timeout: 300000 }, () => {
  const F = multiFixture('kit787-code-read-hangs');
  const id = 'console-01-a';
  try {
    const { gh } = readyOnGithub(F, id);
    gh.hangsAfter();
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after the hung state read returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(gh.stateReads().length, 1, 'a killed read is no answer: one read, then refused');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C10 code, forge github: gh pr merge merges on GitHub, then never answers; merge kills it at its bound, reads MERGED at the head and writes the act', { timeout: 300000 }, () => {
  const F = multiFixture('kit787-code-killed-merged');
  const id = 'console-01-a';
  try {
    const { sha, pr, gh } = readyOnGithub(F, id);
    gh.merges(F.consoleOrigin, 'trunk', `ticket/${id}`);
    gh.hangsMerge();
    gh.answersAfter({ ...pr, state: 'MERGED' });
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.equal(landedOn(F, F.console, sha, 'trunk'), true, 'GitHub merged the head (the stand-in did)');
    assert.equal(r.status, 0, `a killed gh pr merge reads its state like any error, and MERGED at the head is adopted: ${r.err}`);
    assert.ok(r.ms < WITHIN, `adopted inside the bound (${r.ms} ms)`);
    assert.match(r.out, new RegExp(`gh pr merge of #7 exited non-zero, but GitHub has #7 merged at ${sha.slice(0, 12)}: landed`));
    assert.equal(gh.stateReads().length, 1, 'one state read: MERGED on the first');
    assert.equal(mergeActs(F, id).length, 1, 'one merge act');
  } finally { F.done(); }
});
