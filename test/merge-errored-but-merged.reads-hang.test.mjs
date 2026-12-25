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
// This part: the reads before and in the gates hang, G1 to G3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture, json } from './lib/kit.mjs';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';

const { SUP, GH_BOUND, WITHIN, timed, tipOf, landedOn, mergeActs, readyOnGithub, recordsOnGithub } = await setup();

// kit-793: merge's gh reads before and in its gates are bounded too, and the bounds are pinned.
const logCount = (F) => json(F.okIn(F.old, ['log', '--json'])).length;

test('G1 code, forge github: the PR read merge starts with never answers; merge kills it at its bound and refuses in words, nothing logged', { timeout: 300000 }, () => {
  const F = multiFixture('kit793-pr-read-hangs');
  const id = 'console-01-a';
  try {
    const { gh } = readyOnGithub(F, id);
    gh.hangsOn(`pr view ticket/${id}`);
    const before = logCount(F);
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after the hung PR read returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, new RegExp(`no open PR from ticket/${id} in console \\(gh pr view failed or did not answer;`));
    assert.equal(gh.prMerges().length, 0, 'no gh pr merge');
    assert.equal(logCount(F), before, 'nothing logged: no gate, no act');
  } finally { F.done(); }
});

test('G2 code, forge github: the covered_by read of the PR\'s checks never answers; merge kills it at its bound, the gate covers nothing and runs here (it fails), refused, no act', { timeout: 300000 }, () => {
  const F = multiFixture('kit793-covered-read-hangs');
  const id = 'console-01-a';
  try {
    const { gh } = readyOnGithub(F, id, { statusCheckRollup: [{ name: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS' }] }, { test: { cmd: 'exit 1', covered_by: 'ci' } });
    gh.hangsOn('--json headRefOid,statusCheckRollup');
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge went on inside the bound, not after the hung covered_by read returned (${r.ms} ms)`);
    assert.match(r.out, /gate test runs here: could not read the PR's checks again/);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out, /fail: gate test failed at /);
    assert.equal(gh.prMerges().length, 0, 'no gh pr merge');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('G3 records in home, home forge github: pinRecords\' two reads of home\'s records PR never answer; merge kills each at its bound and refuses in words, nothing lands, nothing logged', { timeout: 300000 }, () => {
  const F = recordsFixture('kit793-records-reads-hang');
  const id = 'console-01-a';
  try {
    const { r0, gh } = recordsOnGithub(F, id);
    gh.hangsOn('pr list --head', `pr view ticket/${id}`);
    const trunk = tipOf(F, F.console, 'trunk');
    const before = logCount(F);
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, ...GH_BOUND }));
    assert.ok(r.ms < WITHIN, `merge refused inside the bound, not after a hung records read returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.out, new RegExp(`fail: no open home PR from ticket/${id} \\(its records\\)`));
    assert.equal(gh.calls().filter((c) => c.startsWith('pr list ') || c.startsWith(`pr view ticket/${id}`)).length, 2, 'both reads were made, each killed at its bound');
    assert.equal(gh.prMerges().length, 0, 'no gh pr merge');
    assert.equal(landedOn(F, F.old, r0.head, 'main'), false, 'the records did not land');
    assert.equal(tipOf(F, F.console, 'trunk'), trunk, 'the code did not land');
    assert.equal(logCount(F), before, 'nothing logged: no gate, no act');
  } finally { F.done(); }
});
