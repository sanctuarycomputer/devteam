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
// This part: gh pr merge errored on the records PR, R1 to R4 and R8.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';

const { SUP, tipOf, landedOn, mergeActs, recordsActs, recordsOnGithub } = await setup();

test('R1 records in home, home forge github: the records PR\'s gh pr merge merges it, then exits non-zero; merge reads it MERGED at the pinned records, writes their act and lands the code', () => {
  const F = recordsFixture('kit782-records-merged');
  const id = 'console-01-a';
  try {
    const homeOrigin = F.g(['config', '--get', 'remote.origin.url'], F.old);
    const { r0, pr, gh } = recordsOnGithub(F, id);
    gh.merges(homeOrigin, 'main', `ticket/${id}`);
    gh.answersAfter({ ...pr, state: 'MERGED' });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(landedOn(F, F.old, r0.head, 'main'), true, 'GitHub merged the records (the stand-in did)');
    assert.equal(r.status, 0, `merge exits 0 when GitHub merged the records PR: ${r.err}`);
    assert.match(r.out, new RegExp(`gh pr merge of home's records PR #9 exited non-zero, but GitHub has #9 merged at ${r0.head.slice(0, 12)}: landed`));
    assert.match(r.out, new RegExp(`landed the records of ${id} at ${r0.head.slice(0, 12)} in home`));
    assert.match(r.out, new RegExp(`merged ticket/${id} at ${r0.code.slice(0, 12)} in console`));
    assert.equal(gh.prMerges().length, 1, 'one gh pr merge');
    assert.equal(gh.stateReads().length, 1, 'one state read: MERGED on the first');
    const ra = recordsActs(F, id);
    assert.equal(ra.length, 1, 'the records act');
    assert.ok(ra[0].what.startsWith(`merged home's ticket/${id} at ${r0.head}: the records of ${id}`), ra[0].what);
    assert.equal(mergeActs(F, id).length, 1, 'the code act');
    assert.equal(landedOn(F, F.console, r0.code, 'trunk'), true, 'the code landed');
  } finally { F.done(); }
});

test('R2 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and GitHub has it open: refused as today, nothing lands', () => {
  const F = recordsFixture('kit782-records-open');
  const id = 'console-01-a';
  try {
    const { r0, gh } = recordsOnGithub(F, id);
    const trunk = tipOf(F, F.console, 'trunk');
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused \\(did its head move\\?\\)\\); nothing landed: verify from the start`));
    assert.equal(gh.stateReads().length, 3, 'read while OPEN, three times at most, then refused');
    assert.equal(landedOn(F, F.old, r0.head, 'main'), false);
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});

test('R3 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and GitHub has it merged at another head: refused, nothing lands', () => {
  const F = recordsFixture('kit782-records-other-head');
  const id = 'console-01-a';
  try {
    const { pr, gh } = recordsOnGithub(F, id);
    const trunk = tipOf(F, F.console, 'trunk');
    gh.answersAfter({ ...pr, state: 'MERGED', headRefOid: 'e'.repeat(40) });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused`));
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});

test('R4 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and the state read fails too: refused, nothing lands', () => {
  const F = recordsFixture('kit782-records-no-read');
  const id = 'console-01-a';
  try {
    const { gh } = recordsOnGithub(F, id);
    const trunk = tipOf(F, F.console, 'trunk');
    gh.failsAfter();
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused`));
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});

test('R8 records in home, home forge github: the records PR\'s gh pr merge exits non-zero and GitHub has it CLOSED at the pinned records: refused, nothing lands', () => {
  const F = recordsFixture('kit787-records-closed');
  const id = 'console-01-a';
  try {
    const { r0, pr, gh } = recordsOnGithub(F, id);
    const trunk = tipOf(F, F.console, 'trunk');
    gh.answersAfter({ ...pr, state: 'CLOSED' });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(pr.headRefOid, r0.head, 'CLOSED at the very records the checks pinned');
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`the records of ${id} did not land in home \\(gh pr merge of home's records PR #9 refused`));
    assert.equal(gh.stateReads().length, 1, 'CLOSED is an answer: one read');
    assert.deepEqual(recordsActs(F, id), [], 'no records act');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
  } finally { F.done(); }
});
