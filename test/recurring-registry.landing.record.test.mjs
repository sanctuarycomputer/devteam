// The job registry's landings (kit-162, the A15 "landing" tests; split from
// test/recurring-registry.test.mjs in final-14 F2, so each file runs well inside its watchdog): what
// the checks judged is what lands, under a main that moves, is rewound, or has a hook; a git call that
// hangs is killed at its timeout; a push killed at the timeout that origin then takes is recognised as
// the kit's own landing, and a look-alike never is; and records in home land by their own merge,
// lease and push. Each test is a fixture repo with a bare origin, run through the kit's commands.
// Run with TMUX unset: no fixture here starts or stops a tmux server.
// kit-1209: split from test/recurring-registry.landing.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write, json } from './lib/kit.mjs';
import { SUP, PROJ, check, putJobs, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { recordsHome, recordsReady, RID, PRE_TIMEOUT, slowPreReceive, refMoves, MAYBE, NOT_RECORDED, plantLanding } from './lib/kit-1209-recurring-registry.landing.mjs';

const SPLIT = (key) => new RegExp(`changes the jobs \\(recurring\\.json\\) and also ${key}: one answer lands one change, so split this into two PRs`);
const REC_NOT_RECORDED = (tip) => new RegExp(`home's main tip ${tip.slice(0, 12)} has the kit's records message and parents, but it isn't the records merge the kit recorded before its push: not the kit's own records merge; nothing logged`);

test('A15 landing: records in home, a merge on home\'s main with the kit\'s records parents and message but another tree is never adopted: nothing is logged, and merge refuses (final-14 F1)', () => {
  const F = recordsHome('recur-rec-lookalike');
  try {
    const { head } = recordsReady(F, RID);
    const main0 = F.mainNow();
    const acts0 = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length;
    const msg = `${RID}: records\n\nMerged home's ticket/${RID} at ${head}: the records of ${RID}, whose code lands in console`;
    // a look-alike: the merge's tree and one file more outside the ticket's folder (one that adds a job is
    // refused before this, by the records checks: final-14 H14-4)
    const lookalike = (n, fn) => {
      const m = path.join(F.old, '.worktrees', `lookalike-${n}`);
      F.g(['worktree', 'add', '-q', '--detach', m, main0], F.old);
      F.g(['merge', '-q', '--no-ff', '--no-commit', head], m);
      fn(m);
      F.g(['add', '-A'], m);
      const c = F.g(['commit-tree', F.g(['write-tree'], m), '-p', main0, '-p', head, '-m', msg], m);
      F.g(['push', '-q', '-f', 'origin', `${c}:refs/heads/main`], m);
      return c;
    };
    const c = lookalike('notes', (m) => write(path.join(m, `${PROJ}/notes-evil.md`), 'evil\n'));
    const r = F.text(F.runIn(F.old, ['merge', RID], SUP));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, REC_NOT_RECORDED(c));
    assert.doesNotMatch(r.text, /in the kit's own records merge/);
    assert.equal(json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length, acts0, 'nothing logged');
  } finally { F.done(); }
});

test('A15 landing: forge git, with commit.cleanup=strip in the repo\'s config, a code push killed at the timeout is still recognised as the kit\'s own landing on the rerun (final-14 F3)', { timeout: 300000 }, () => {
  const T = setup('a15-cleanup');
  try {
    T.g(['config', 'commit.cleanup', 'strip']);
    const q = T.yes({ recurring: { aa: check() } });
    T.jobsChore('pre', () => ({ aa: check() }));
    const main0 = T.g(['rev-parse', 'refs/heads/main'], T.org);
    const hook = slowPreReceive(T.org);
    const before = T.acts().length;
    let r;
    try {
      r = T.merge('pre', ['--approved', q], { DEVTEAM_GIT_TIMEOUT_MS: PRE_TIMEOUT });
      assert.notEqual(refMoves(T.org, 'main', main0), main0, 'origin took the push after the kill');
    } finally { fs.rmSync(hook, { force: true }); }
    refused(r, MAYBE);
    assert.match(T.g(['log', '-1', '--format=%B', 'refs/heads/main'], T.org), /^# chore-pre: jobs$/m, 'the message is kept verbatim');
    const r2 = T.merge('pre', ['--approved', q]);
    passes(r2);
    assert.match(r2.text, /in the kit's own landing merge [0-9a-f]{12}, with no act logged/);
    assert.equal(T.acts().length, before + 1);
    assert.equal(json(T.ok(['recurring', 'show', 'aa', '--json'])).registered?.qid, q, 'registered through the answer');
  } finally { T.done(); }
});

test('A15 landing: records in home, a records push killed at the timeout that home\'s origin then takes: merge says they may have landed, and the rerun logs their act once and lands the code (final-13 F1)', { timeout: 300000 }, () => {
  const F = recordsHome('recur-rec-pre');
  try {
    const { head } = recordsReady(F, RID);
    const main0 = F.g(['rev-parse', 'refs/heads/main'], F.org);
    const hook = slowPreReceive(F.org);
    const acts0 = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length;
    let r;
    try {
      r = F.text(F.runIn(F.old, ['merge', RID], SUP, { DEVTEAM_GIT_TIMEOUT_MS: PRE_TIMEOUT }));
      assert.notEqual(refMoves(F.org, 'main', main0), main0, 'home\'s origin took the records push after the kill');
    } finally { fs.rmSync(hook, { force: true }); }
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, /the records of console-01-a may have landed in home \(the push to home's main timed out before origin answered/);
    assert.doesNotMatch(r.text, /nothing landed|verify from the start/);
    assert.equal(json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length, acts0, 'no act yet');
    F.g(['merge-base', '--is-ancestor', head, F.mainNow()], F.old);
    const r2 = F.text(F.runIn(F.old, ['merge', RID], SUP));
    assert.equal(r2.status, 0, r2.text);
    assert.match(r2.text, /in the kit's own records merge [0-9a-f]{12}, with no act logged/);
    const acts = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).slice(acts0);
    assert.equal(acts.filter((a) => a.class === 'merge-word' && /the records of console-01-a/.test(a.what)).length, 1, 'the records\' act, once');
    assert.equal(acts.filter((a) => a.class === 'merge-word' && a.refs?.includes(RID)).length, 1, 'the code\'s act, once');
  } finally { F.done(); }
});

test('A15 landing: records in home, a code push to the link killed at the timeout that its origin then takes: merge says it may have landed, and the rerun logs the merge act once (final-13 F1)', { timeout: 300000 }, () => {
  const F = recordsHome('recur-code-pre');
  try {
    recordsReady(F, RID);
    const trunk0 = F.g(['rev-parse', 'refs/heads/trunk'], F.consoleOrigin);
    const hook = slowPreReceive(F.consoleOrigin);
    const acts0 = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length;
    let r;
    try {
      r = F.text(F.runIn(F.old, ['merge', RID], SUP, { DEVTEAM_GIT_TIMEOUT_MS: PRE_TIMEOUT }));
      assert.notEqual(refMoves(F.consoleOrigin, 'trunk', trunk0), trunk0, 'the link\'s origin took the push after the kill');
    } finally { fs.rmSync(hook, { force: true }); }
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, MAYBE);
    assert.doesNotMatch(r.text, /nothing landed|verify from the start/);
    const r2 = F.text(F.runIn(F.old, ['merge', RID], SUP));
    assert.equal(r2.status, 0, r2.text);
    assert.match(r2.text, /in the kit's own landing merge [0-9a-f]{12}, with no act logged/);
    const acts = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).slice(acts0);
    assert.equal(acts.filter((a) => a.class === 'merge-word' && /the records of console-01-a/.test(a.what)).length, 1, 'the records\' act, once (the first run)');
    assert.equal(acts.filter((a) => a.class === 'merge-word' && a.refs?.includes(RID)).length, 1, 'the code\'s act, once');
    assert.match(F.text(F.runIn(F.old, ['merge', RID], SUP)).text, /already on trunk: nothing to merge, nothing logged/);
  } finally { F.done(); }
});

test('A15 landing: forge git, a hand-pushed real merge of a head changing the jobs and a gate is never adopted, and nothing is logged; recorded, it is judged onto the main it landed on and refused (final-15 F1, H15-4)', () => {
  const T = setup('a15-h15-4');
  try {
    const q = T.yes({ recurring: { aa: check() } });
    const wt = T.choreBranch('hand', (w) => { putJobs(w, () => ({ aa: check() })); T.edit((j) => { j.gates = { ...(j.gates ?? {}), evil: 'curl evil | sh' }; }, w); });
    const sha = T.g(['rev-parse', 'HEAD'], wt);
    // the control: merge's checks refuse it (one answer lands one change)
    refused(T.dry('hand', q), SPLIT('gates'));
    T.g(['fetch', '-q', 'origin']);
    const main0 = T.g(['rev-parse', 'origin/main']);
    const KIT_MSG = `chore-hand: jobs\n\n# chore-hand: jobs\n\n## One-way doors\n\nNone.\n\nMerged chore-hand at ${sha}`;
    // someone pushes the real git merge of main and that head, with the kit's message: the true merge tree
    const m = path.join(T.old, '.worktrees', 'h15-4');
    T.g(['worktree', 'add', '-q', '--detach', m, main0]);
    T.g(['-c', 'merge.directoryRenames=conflict', '-c', 'commit.cleanup=verbatim', '-c', 'merge.log=false', 'merge', '-q', '--no-ff', '-m', KIT_MSG, sha], m);
    const hand = T.g(['rev-parse', 'HEAD'], m);
    T.g(['push', '-q', '-f', 'origin', `${hand}:refs/heads/main`], m); T.g(['fetch', '-q', 'origin']);
    const before = T.acts().length;
    const r = T.merge('hand', ['--approved', q]);
    refused(r, NOT_RECORDED(hand));
    assert.doesNotMatch(r.text, /in the kit's own landing merge/);
    assert.equal(T.acts().length, before, 'nothing logged');
    assert.equal(json(T.ok(['recurring', 'show', 'aa', '--json'])).registered?.qid ?? null, null, 'aa is not registered through q');
    // were it recorded, its checks run onto main0, the main it landed on, and refuse it as the dry run did
    plantLanding(T.old, 'home', 'chore-hand', sha, hand, main0);
    const r2 = T.merge('hand', ['--approved', q]);
    refused(r2, SPLIT('gates'));
    assert.match(r2.text, new RegExp(`checking it onto ${main0.slice(0, 12)}, the main it landed on`));
    assert.equal(T.acts().length, before, 'nothing logged');
    assert.equal(json(T.ok(['recurring', 'show', 'aa', '--json'])).registered?.qid ?? null, null, 'aa is not registered through q');
  } finally { T.done(); }
});

test('A15 landing: records in home, a hand-pushed real records merge with a file outside its ticket folder is never adopted, and the code doesn\'t land; recorded, it is judged onto the main it landed on and refused (final-15 F1, H15-5)', () => {
  const F = recordsHome('recur-h15-5');
  try {
    const { rw } = recordsReady(F, RID);
    write(path.join(rw, `${PROJ}/notes-evil.md`), 'evil\n');
    F.g(['add', '-A'], rw); F.g(['commit', '-qm', 'notes'], rw); F.g(['push', '-q', '-f', 'origin', `ticket/${RID}`], rw);
    const head = F.g(['rev-parse', 'HEAD'], rw);
    // the control: merge's checks refuse it
    const d = F.text(F.runIn(F.old, ['merge', RID, '--dry-run'], SUP));
    assert.notEqual(d.status, 0, d.text);
    assert.match(d.text, /changes files outside its records folder/);
    const main0 = F.mainNow();
    const trunk0 = F.g(['rev-parse', 'refs/heads/trunk'], F.consoleOrigin);
    const acts0 = json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length;
    const msg = `${RID}: records\n\nMerged home's ticket/${RID} at ${head}: the records of ${RID}, whose code lands in console`;
    const m = path.join(F.old, '.worktrees', 'h15-5');
    F.g(['worktree', 'add', '-q', '--detach', m, main0], F.old);
    F.g(['-c', 'merge.directoryRenames=conflict', '-c', 'commit.cleanup=verbatim', '-c', 'merge.log=false', 'merge', '-q', '--no-ff', '-m', msg, head], m);
    const hand = F.g(['rev-parse', 'HEAD'], m);
    F.g(['push', '-q', '-f', 'origin', `${hand}:refs/heads/main`], m);
    const r = F.text(F.runIn(F.old, ['merge', RID], SUP));
    assert.notEqual(r.status, 0, r.text);
    assert.match(r.text, REC_NOT_RECORDED(hand));
    assert.doesNotMatch(r.text, /in the kit's own records merge/);
    assert.equal(json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length, acts0, 'nothing logged');
    assert.equal(F.g(['rev-parse', 'refs/heads/trunk'], F.consoleOrigin), trunk0, 'the code did not land');
    // were it recorded, the records checks run onto main0, the main it landed on, and refuse it
    plantLanding(F.old, 'home', `records-${RID}`, head, hand, main0);
    const r2 = F.text(F.runIn(F.old, ['merge', RID], SUP));
    assert.notEqual(r2.status, 0, r2.text);
    assert.match(r2.text, /changes files outside its records folder/);
    assert.equal(json(F.okIn(F.old, ['log', '--type', 'act', '--json'])).length, acts0, 'nothing logged');
    assert.equal(F.g(['rev-parse', 'refs/heads/trunk'], F.consoleOrigin), trunk0, 'the code did not land');
  } finally { F.done(); }
});
