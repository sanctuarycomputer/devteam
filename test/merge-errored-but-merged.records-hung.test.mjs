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
// This part: the records PR read again or hung, R5 to R7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';

const { SUP, GH_BOUND, WITHIN, timed, tipOf, landedOn, mergeActs, recordsActs, recordsOnGithub } = await setup();

test('R5 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and GitHub says OPEN twice, then MERGED at the pinned records: their act, then the code lands', () => {
  const F = recordsFixture('kit782-records-lag');
  const id = 'console-01-a';
  try {
    const homeOrigin = F.g(['config', '--get', 'remote.origin.url'], F.old);
    const { r0, pr, gh } = recordsOnGithub(F, id);
    gh.merges(homeOrigin, 'main', `ticket/${id}`);
    gh.answersAfter({ ...pr, state: 'MERGED' }, 2);
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(r.status, 0, `merge exits 0 once GitHub says MERGED on the third read: ${r.err}`);
    assert.match(r.out, new RegExp(`gh pr merge of home's records PR #9 exited non-zero, but GitHub has #9 merged at ${r0.head.slice(0, 12)}: landed`));
    assert.equal(gh.stateReads().length, 3, 'three reads');
    const t = gh.readTimes();
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 1500, `reads ${i} and ${i + 1} are ${t[i] - t[i - 1]} ms apart, not ~2s`);
    assert.equal(recordsActs(F, id).length, 1, 'the records act');
    assert.equal(mergeActs(F, id).length, 1, 'the code act');
  } finally { F.done(); }
});

test('R6 records in home, home forge github: the records PR\'s gh pr merge never answers; merge kills it at its bound, reads the state (still OPEN) and refuses as today, nothing lands', { timeout: 300000 }, () => {
  const F = recordsFixture('kit787-records-merge-hangs');
  const id = 'console-01-a';
  try {
    const { r0, gh } = recordsOnGithub(F, id);
    gh.hangsMerge();
    const trunk = tipOf(F, F.console, 'trunk');
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after the hung gh pr merge returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused \\(did its head move\\?\\)\\); nothing landed: verify from the start`));
    assert.equal(gh.prMerges().length, 1, 'one gh pr merge');
    assert.equal(gh.stateReads().length, 3, 'a killed gh pr merge reads as not merged: the state is read, three times while OPEN');
    assert.equal(landedOn(F, F.old, r0.head, 'main'), false);
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});

test('R7 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and the state read never answers; merge kills it at its bound and refuses, nothing lands', { timeout: 300000 }, () => {
  const F = recordsFixture('kit787-records-read-hangs');
  const id = 'console-01-a';
  try {
    const { r0, gh } = recordsOnGithub(F, id);
    gh.hangsAfter();
    const trunk = tipOf(F, F.console, 'trunk');
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after the hung state read returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused`));
    assert.equal(gh.stateReads().length, 1, 'a killed read is no answer: one read, then refused');
    assert.equal(landedOn(F, F.old, r0.head, 'main'), false, 'the records did not land');
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});
