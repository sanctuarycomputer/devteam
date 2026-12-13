// The job registry (kit-162; design recurring-checks-and-chores-under-upkeep, C3 and "Registering",
// as the owner's "Separate file now" changed it): the jobs live in a file of their own,
// docs/devteam/project/recurring.json, and a change to it lands only as an answered recurring-edit
// question showed it, entry by entry. What lands is known only when the branch contains main's tip,
// or when no recurring.json changed on either side since a single merge base; every other PR is told
// to merge main in. Also: ask --class recurring-edit --change, the 100-runs-a-day cap, ticket and plan
// branches, Upkeep's holds, recurring list, show and apply, supervisor.md, and settings.md holding no
// jobs. Each test is a fixture repo with a bare origin and forge "git", run through the kit's commands;
// the histories of A15 are also landed with plain git, to show what the refusal keeps out. The A15
// landing tests are in test/recurring-registry.landing.test.mjs, the A5 answer tests in
// test/recurring-registry.answer.test.mjs, and what they share is in
// test/fixtures/recurring-registry/shared.mjs (final-14 F2).
// Run with TMUX unset: no fixture here starts or stops a tmux server.
// kit-1209: split from test/recurring-registry.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { SUP, PROJ, JOBS, NOTES, ZZ, check, chore, jobsText, putJobs, setup, refused, passes } from './fixtures/recurring-registry/shared.mjs';
import { NOT_REGULAR, NOT_DIR, NOT_JSON } from './lib/kit-1209-recurring-registry.mjs';

const IN_SETTINGS = /settings\.md has "recurring": the jobs live in docs\/devteam\/project\/recurring\.json/;
const MAIN_BROKEN = /main's recurring\.json doesn't read/;

test('A11: a jobs file that is not a plain JSON object file is refused by validate, check-pr and merge, with its read message', () => {
  const T = setup('reads');
  try {
    T.syncMain();
    const real = `${PROJ}/jobs-real.json`;
    const dup = `{\n  "zz": ${JSON.stringify(check({ every: '1h', run: 'gh run list --limit 9' }))},\n  "zz": ${JSON.stringify(ZZ)}\n}\n`;
    // each kind: how a checkout holds it, and how a commit holds it (gitlink: an entry the index names)
    const KINDS = [
      ['symlink', NOT_REGULAR, (wt) => { write(path.join(wt, real), jobsText({ zz: ZZ })); fs.symlinkSync('jobs-real.json', path.join(wt, JOBS)); }],
      ['exec', NOT_REGULAR, (wt) => { write(path.join(wt, JOBS), jobsText({ zz: ZZ })); fs.chmodSync(path.join(wt, JOBS), 0o755); }],
      ['directory', NOT_REGULAR, (wt) => write(path.join(wt, JOBS, 'keep'), jobsText({ zz: ZZ }))],
      ['gitlink', NOT_REGULAR, (wt) => { fs.mkdirSync(path.join(wt, JOBS), { recursive: true }); T.g(['init', '-q'], path.join(wt, JOBS)); }],
      ['duplicate', /recurring\.json: "zz" appears twice in one object/, (wt) => write(path.join(wt, JOBS), dup)],
      ['nonjson', NOT_JSON, (wt) => write(path.join(wt, JOBS), '{ "zz": \n')],
    ];
    const clean = () => { fs.rmSync(path.join(T.old, JOBS), { recursive: true, force: true }); fs.rmSync(path.join(T.old, real), { force: true }); };
    for (const [kind, re, make] of KINDS) {
      // validate, on this checkout
      make(T.old);
      try { refused(T.run(['validate']), re); } finally { clean(); }
      // check-pr and merge, on a chore whose head holds it
      const slug = `read-${kind}`;
      if (kind === 'gitlink') T.choreBranch(slug, (wt) => T.g(['update-index', '--add', '--cacheinfo', `160000,${T.g(['rev-parse', 'HEAD'], wt)},${JOBS}`], wt), { add: false });
      else T.choreBranch(slug, make);
      if (kind === 'gitlink') assert.match(T.g(['ls-tree', `origin/chore-${slug}`, '--', JOBS]), /^160000 commit /, 'a gitlink at the jobs file');
      refused(T.checkPr(`chore-${slug}`), re);
      refused(T.dry(slug), re);
    }
    // docs/devteam/project itself a symlink: at the head, and in this checkout
    T.choreBranch('projlink', (wt) => { fs.renameSync(path.join(wt, PROJ), path.join(wt, 'docs/devteam/proj-real')); fs.symlinkSync('proj-real', path.join(wt, PROJ)); });
    assert.match(T.g(['ls-tree', 'origin/chore-projlink', '--', PROJ]), /^120000 /, 'the project dir is a symlink at the head');
    refused(T.checkPr('chore-projlink'), NOT_DIR);
    refused(T.dry('projlink'), NOT_DIR);
    fs.renameSync(path.join(T.old, PROJ), path.join(T.old, 'docs/devteam/proj-real'));
    fs.symlinkSync('proj-real', path.join(T.old, PROJ));
    try { refused(T.run(['validate']), NOT_DIR); } finally { fs.unlinkSync(path.join(T.old, PROJ)); fs.renameSync(path.join(T.old, 'docs/devteam/proj-real'), path.join(T.old, PROJ)); }
  } finally { T.done(); }
});

test('A11: a "recurring" key in settings.md is refused by validate and check-pr: the jobs live in recurring.json', () => {
  const T = setup('in-settings');
  try {
    T.edit((j) => { j.recurring = { 'ci-main': check() }; });
    try { refused(T.run(['validate']), IN_SETTINGS); } finally { T.g(['checkout', '-q', '--', `${PROJ}/settings.md`]); }
    T.choreBranch('in-settings', (wt) => T.edit((j) => { j.recurring = { 'ci-main': check() }; }, wt));
    refused(T.checkPr('chore-in-settings'), IN_SETTINGS);
  } finally { T.done(); }
});

test("A11: a jobs file broken by hand on main never blocks an unrelated PR, and never lets a job land without an answer", () => {
  const T = setup('broken-main');
  try {
    T.onMain(() => ({ aa: check() }));
    const BROKEN = '{\n  "aa": {\n';
    const breakMain = () => T.onMainDo((cwd) => fs.writeFileSync(path.join(cwd, JOBS), BROKEN), 'main: the jobs file broken by hand');
    const mainText = () => T.g(['show', `origin/main:${JOBS}`]);
    breakMain();
    // behind and untouched: lands, and check-pr says main's file doesn't read
    T.choreBranch('notes', (wt) => write(path.join(wt, NOTES), 'n\n'));
    T.onMainFile('README.md', 'main moves\n');
    const c = T.checkPr('chore-notes');
    passes(c);
    assert.match(c.text, MAIN_BROKEN);
    passes(T.merge('notes'));
    // up to date, the head's file byte for byte main's broken one: lands with no answer (plan-7 P5)
    T.choreBranch('notes2', (wt) => write(path.join(wt, `${PROJ}/notes2.md`), 'n\n'));
    passes(T.merge('notes2'));
    assert.equal(`${mainText()}\n`, BROKEN, 'main\'s file is as broken as it was');
    // a PR deleting the broken file lands {}, with no answer
    T.jobsChore('delete', () => null);
    passes(T.merge('delete'));
    assert.equal(T.has('origin/main', JOBS), false, 'the broken file is gone');
    // broken again; the fix is an up-to-date chore whose file reads, every job in it an addition
    breakMain();
    T.jobsChore('fix', () => ({ aa: check(), bb: chore() }));
    refused(T.dry('fix'), /recurring-edit/);
    const q = T.yes({ recurring: { aa: check(), bb: chore() } });
    passes(T.merge('fix', ['--approved', q]));
    assert.deepEqual(T.mainJobs(), { aa: check(), bb: chore() });
  } finally { T.done(); }
});

test('A11: a main jobs file nested thousands deep is a read problem, never a crash: an unrelated chore lands with the warning, and a deep head file is refused (final-10b F1)', () => {
  const T = setup('deep');
  try {
    const deep = `{"aa": ${'['.repeat(20000)}${']'.repeat(20000)}}\n`;
    const crash = /RangeError|Maximum call stack/;
    T.choreBranch('deephead', (wt) => write(path.join(wt, JOBS), deep));
    const h = T.dry('deephead');
    assert.doesNotMatch(h.text, crash);
    refused(h, /recurring\.json at [0-9a-f]{12}: nested deeper than 64 levels; no job needs that/);
    T.onMainFile(JOBS, deep, 'main: deep');
    T.choreBranch('notes', (wt) => write(path.join(wt, NOTES), 'x\n'));
    const c = T.checkPr('chore-notes');
    assert.doesNotMatch(c.text, crash);
    passes(c);
    assert.match(c.text, MAIN_BROKEN);
    passes(T.merge('notes'));
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['show', `origin/main:${NOTES}`]), 'x', 'the unrelated chore landed');
    const l = T.run(['recurring', 'list']);
    assert.doesNotMatch(l.text, crash);
    assert.match(l.text, /nested deeper than 64 levels/);
    T.syncMain();
    const v = T.run(['validate']);
    assert.doesNotMatch(v.text, crash);
    refused(v, /recurring\.json in this checkout: nested deeper than 64 levels/);
  } finally { T.done(); }
});

test('A11: a jobs file over the kit\'s size bound is a read problem with its entry, never a git failure: on main an unrelated chore lands with the warning, and a big head file is refused (final-11b F2)', () => {
  const T = setup('big');
  try {
    // the bound cut to 4 KiB (DEVTEAM_RECURRING_MAX_BYTES, for tests), so the file stays small
    const SMALL = { DEVTEAM_RECURRING_MAX_BYTES: '4096' };
    const big = `{"aa":"${'x'.repeat(8000)}"}\n`;
    const BIG = /recurring\.json at [0-9a-f]{12}: 8010 bytes, over the kit's bound of 4096; no jobs file needs that/;
    T.choreBranch('bighead', (wt) => write(path.join(wt, JOBS), big));
    refused(T.merge('bighead', ['--dry-run'], SMALL), BIG);
    T.onMainFile(JOBS, big, 'main: big');
    T.choreBranch('notes', (wt) => write(path.join(wt, NOTES), 'x\n'));
    const c = T.run(['check-pr', '--head-ref', 'chore-notes', '--sha', T.headOf('chore-notes'), '--title', 'chore-notes: jobs'], { ...SUP, ...SMALL });
    passes(c);
    assert.match(c.text, MAIN_BROKEN);
    assert.match(c.text, BIG);
    const m = T.merge('notes', [], SMALL);
    passes(m);
    T.g(['fetch', '-q', 'origin']);
    assert.equal(T.g(['show', `origin/main:${NOTES}`]), 'x', 'the unrelated chore landed');
    assert.match(T.run(['recurring', 'list'], { ...SUP, ...SMALL }).text, BIG);
  } finally { T.done(); }
});

test('A11: on a main over the cap by a hand edit, a stop is asked, answered and lands; an addition there is still refused at landing (final-10b F4)', () => {
  const T = setup('overcap');
  try {
    T.onMain(() => Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`hourly-${i}`, check({ every: '1h', run: `echo ${i}` })])));
    const q = T.asked({ recurring: { 'hourly-0': null } });
    T.answer(q);
    T.jobsChore('stop', (j) => { delete j['hourly-0']; });
    passes(T.checkPr('chore-stop'));
    passes(T.merge('stop', ['--approved', q]));
    assert.equal(Object.hasOwn(T.mainJobs(), 'hourly-0'), false, 'the stop landed');
    T.jobsChore('more', (j) => { j['hourly-9'] = check({ every: '1h', run: 'echo 9' }); });
    refused(T.checkPr('chore-more'), /at landing: recurring\.json: 144 runs a day, over the cap of 100/);
  } finally { T.done(); }
});

test('A9: the cap sums exactly: 27 checks every 7h, 4 weekly chores and a 28th 7h check are 100 runs a day, accepted by ask and validate; one run more is refused (final-10b F5)', () => {
  const T = setup('exact');
  try {
    const jobs = {};
    for (let i = 0; i < 4; i++) jobs[`weekly-${i}`] = chore({ title: `w${i}` });
    for (let i = 0; i < 27; i++) jobs[`seven-${i}`] = check({ every: '7h', run: `echo ${i}` });
    T.onMain(() => jobs);
    const seven = check({ every: '7h', run: 'echo 27' });
    passes(T.ask({ recurring: { 'seven-27': seven } }));
    // with the 28th open, one more run (a weekly chore) is 101
    refused(T.ask({ recurring: { 'weekly-4': chore({ title: 'w4' }) } }), /could take the jobs to 101 runs a day, over the cap of 100/);
    T.syncMain();
    putJobs(T.old, (j) => { j['seven-27'] = seven; });
    assert.doesNotMatch(T.run(['validate']).text, /over the cap/, 'exactly 100 passes validate');
    putJobs(T.old, (j) => { j['weekly-4'] = chore({ title: 'w4' }); });
    assert.match(T.run(['validate']).text, /recurring\.json: 101 runs a day, over the cap of 100/);
    T.g(['checkout', '--', '.']);
  } finally { T.done(); }
});
