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
// This part: the bounds merge gives gh, K1 to K3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { multiFixture } from './lib/kit.mjs';
import { setup } from './lib/kit-1204-merge-errored-but-merged.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { SUP, REFUSED, WITHIN, timed, mergeActs, readyOnGithub } = await setup();

// The source of the three functions that call gh in a merge, each up to the next top-level function.
const KIT = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs/devteam/scripts/devteam.mjs'), 'utf8');
const body = (name) => { const at = KIT.indexOf(`\nfunction ${name}(`); assert.ok(at >= 0, `function ${name} found`); const end = KIT.indexOf('\nfunction ', at + 1); return KIT.slice(at, end < 0 ? undefined : end); };
const MERGE_FNS = ['pinRecords', 'landRecords', 'cmdMerge'];
const KNOB = /const ghMs = process\.env\.DEVTEAM_TEST \? Math\.trunc\(Number\(process\.env\.DEVTEAM_GH_TIMEOUT_MS\)\) : NaN;/g;

test('K1 code, forge github: without DEVTEAM_TEST, DEVTEAM_GH_TIMEOUT_MS is ignored and a hung state read waits its real 15 s, then merge refuses', { timeout: 300000 }, () => {
  const F = multiFixture('kit793-knob-needs-test');
  const id = 'console-01-a';
  try {
    const { gh } = readyOnGithub(F, id);
    gh.hangsAfter();
    const r = timed(() => F.runIn(F.old, ['merge', id], SUP, { ...gh.env, DEVTEAM_GH_TIMEOUT_MS: '5000' }));
    assert.ok(r.ms >= 15000, `the knob counts only under DEVTEAM_TEST: the state read waited its 15 s default (${r.ms} ms)`);
    assert.ok(r.ms < WITHIN, `and was killed at it, not after the hung read returned (${r.ms} ms)`);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, REFUSED);
    assert.equal(gh.stateReads().length, 1, 'one read, killed, then refused');
    assert.deepEqual(mergeActs(F, id), [], 'no merge act');
  } finally { F.done(); }
});

test('K2 the bounds merge gives gh are pinned: 60 s for gh pr merge, 15 s for a read, and DEVTEAM_GH_TIMEOUT_MS read only under DEVTEAM_TEST, in each function that calls gh', () => {
  for (const name of MERGE_FNS) {
    const b = body(name);
    assert.equal((b.match(KNOB) ?? []).length, 1, `${name}: the knob is read once, only under DEVTEAM_TEST`);
    assert.equal((b.match(/process\.env\.DEVTEAM_GH_TIMEOUT_MS/g) ?? []).length, 1, `${name}: no other read of DEVTEAM_GH_TIMEOUT_MS`);
    assert.equal((b.match(/const ghSet = Number\.isSafeInteger\(ghMs\) && ghMs > 0;/g) ?? []).length, 1, `${name}: only a positive whole number of ms counts`);
    assert.equal((b.match(/const ghRead = \{ timeout: ghSet \? ghMs : 15000, killSignal: 'SIGKILL' \};/g) ?? []).length, 1, `${name}: a read's default is 15 s`);
    const merges = (b.match(/const ghMerge = \{ timeout: ghSet \? ghMs : 60000, killSignal: 'SIGKILL' \};/g) ?? []).length;
    assert.equal(merges, name === 'pinRecords' ? 0 : 1, `${name}: gh pr merge's default is 60 s`);
    // and no other declaration (an inner function's own ghRead would shadow these: spec-1 F2)
    assert.equal((b.match(/\b(const|let|var)\s+ghRead\b/g) ?? []).length, 1, `${name}: ghRead is declared once`);
    assert.equal((b.match(/\b(const|let|var)\s+ghMerge\b/g) ?? []).length, merges, `${name}: ghMerge is declared at most once`);
  }
});

test('K3 every gh call in pinRecords, landRecords and cmdMerge carries its bound', () => {
  for (const name of MERGE_FNS) {
    // every .gh( call, whatever its first argument (a list, a variable, a ternary): kit-793 final-1 F2
    const calls = body(name).split('\n').filter((l) => /\.gh\(/.test(l));
    assert.ok(calls.length > 0, `${name} calls gh`);
    // as many bounds as calls on each line, so one bounded call can't cover an unbounded one beside it (spec-1 F2)
    for (const l of calls) assert.equal((l.match(/, (ghRead|ghMerge)\)/g) ?? []).length, (l.match(/\.gh\(/g) ?? []).length, `${name}: unbounded gh call: ${l.trim().slice(0, 120)}`);
  }
});
