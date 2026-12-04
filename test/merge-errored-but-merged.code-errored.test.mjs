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
// This part: gh pr merge errored on the code PR, C1 to C6 and C9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { multiFixture, json } from './lib/kit.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';

const { SUP, REFUSED, tipOf, landedOn, mergeActs, readyOnGithub } = await setup();

test('C1 code, forge github: gh pr merge merges the PR on GitHub, then exits non-zero; merge reads it MERGED at the head and writes the merge act', () => {
  const F = multiFixture('kit782-code-merged');
  const id = 'console-01-a';
  try {
    const { sha, pr, gh } = readyOnGithub(F, id);
    gh.merges(F.consoleOrigin, 'trunk', `ticket/${id}`);
    gh.answersAfter({ ...pr, state: 'MERGED' });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(landedOn(F, F.console, sha, 'trunk'), true, 'GitHub merged the head (the stand-in did)');
    assert.equal(r.status, 0, `merge exits 0 when GitHub merged the PR: ${r.err}`);
    assert.match(r.out, new RegExp(`merged ticket/${id} at ${sha.slice(0, 12)} in console`));
    assert.match(r.out, new RegExp(`gh pr merge of #7 exited non-zero, but GitHub has #7 merged at ${sha.slice(0, 12)}: landed`));
    assert.equal(gh.prMerges().length, 1, 'one gh pr merge, never a second');
    assert.ok(gh.calls().some((c) => /^pr view 7 --json .*state/.test(c) && /headRefOid/.test(c)), 'it asked GitHub for #7\'s state and head after the error');
    assert.equal(gh.stateReads().length, 1, 'one state read: MERGED on the first');
    assert.equal(fs.realpathSync(gh.stateReads()[0]), fs.realpathSync(F.console), 'the state read asks console\'s repo (run in its checkout), as gh pr merge did');
    const a = mergeActs(F, id);
    assert.equal(a.length, 1, 'one merge act');
    assert.ok(a[0].what.startsWith(`merged ticket/${id} at ${sha}`), a[0].what);
    assert.equal(a[0].repo, 'console');
  } finally { F.done(); }
});

test('C2 code, forge github: gh pr merge exits non-zero and GitHub still has the PR open: refused as today, no act', () => {
  const F = multiFixture('kit782-code-open');
  const id = 'console-01-a';
  try {
    const { sha, gh } = readyOnGithub(F, id);
    const trunk = tipOf(F, F.console, 'trunk');
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(gh.stateReads().length, 3, 'read while OPEN, three times at most, then refused');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'nothing landed');
    assert.equal(landedOn(F, F.console, sha, 'trunk'), false);
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C3 code, forge github: gh pr merge exits non-zero and GitHub has the PR merged at another head: refused, no act', () => {
  const F = multiFixture('kit782-code-other-head');
  const id = 'console-01-a';
  try {
    const { pr, gh } = readyOnGithub(F, id);
    gh.answersAfter({ ...pr, state: 'MERGED', headRefOid: 'f'.repeat(40) });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C4 code, forge github: gh pr merge exits non-zero and the state read fails too: refused, no act', () => {
  const F = multiFixture('kit782-code-no-read');
  const id = 'console-01-a';
  try {
    const { gh } = readyOnGithub(F, id);
    gh.failsAfter();
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C5 code, forge github: the PR was already merged (squashed on GitHub by someone else) before merge ran; gh pr merge exits non-zero: refused, never adopted, no act', () => {
  const F = multiFixture('kit782-code-merged-before');
  const id = 'console-01-a';
  try {
    const { pr, gh } = readyOnGithub(F, id, { state: 'MERGED' });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(pr.state, 'MERGED');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('C6 code, forge github: gh pr merge exits non-zero and GitHub still says OPEN twice, then MERGED at the head: merge reads again and writes the act', () => {
  const F = multiFixture('kit782-code-lag');
  const id = 'console-01-a';
  try {
    const { sha, pr, gh } = readyOnGithub(F, id);
    gh.merges(F.consoleOrigin, 'trunk', `ticket/${id}`);
    gh.answersAfter({ ...pr, state: 'MERGED' }, 2);
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(r.status, 0, `merge exits 0 once GitHub says MERGED on the third read: ${r.err}`);
    assert.match(r.out, new RegExp(`gh pr merge of #7 exited non-zero, but GitHub has #7 merged at ${sha.slice(0, 12)}: landed`));
    assert.equal(gh.stateReads().length, 3, 'three reads');
    const t = gh.readTimes();
    for (let i = 1; i < t.length; i++) assert.ok(t[i] - t[i - 1] >= 1500, `reads ${i} and ${i + 1} are ${t[i] - t[i - 1]} ms apart, not ~2s`);
    assert.equal(mergeActs(F, id).length, 1, 'one merge act');
  } finally { F.done(); }
});

test('C9 code, forge github: gh pr merge exits non-zero and GitHub has the PR CLOSED at the gated head: refused, never adopted, no act', () => {
  const F = multiFixture('kit787-code-closed');
  const id = 'console-01-a';
  try {
    const { sha, pr, gh } = readyOnGithub(F, id);
    gh.answersAfter({ ...pr, state: 'CLOSED' });
    const r = F.runIn(F.old, ['merge', id], SUP, gh.env);
    assert.equal(pr.headRefOid, sha, 'CLOSED at the very head the checks judged');
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(gh.stateReads().length, 1, 'CLOSED is an answer: one read');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});
