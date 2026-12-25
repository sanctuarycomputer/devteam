// The kit drafts a due retro itself (retroAutoDraft; supervisor.md §10): wait starts `retro --auto`
// detached at most once a tick, which writes retroDraft() on chore-retro-<date> in its chore
// worktree, commits it, logs a chore-start act and pushes only that branch, where origin has none.
// Never a second draft while one is in hand, nothing while Upkeep is held, and main never moves.
// Each test is a monoFixture driven through the kit's commands as real processes (TMUX unset).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DAY, setup } from './lib/kit-1202-retro-auto-draft.mjs';
import { line, until } from './lib/kit.mjs';

test('R1: a due retro with no draft gets one on chore-retro-<date>, pushed, after one wait; main is unchanged', async () => {
  const T = setup('due');
  try {
    T.lastRetro(8 * DAY);
    assert.equal(T.dt(['retro', '--due']).status, 0, 'the retro is due');
    const before = T.mainState();
    const refsBefore = T.originRefs();
    T.waitOnce();
    await until(() => T.originRefs().includes(`refs/heads/${T.branch}`) && /drafted and pushed/.test(T.draftLog()), `${T.branch} on origin (draft.log: ${T.draftLog()})`);
    // only the chore branch went to origin, and main did not move anywhere
    assert.deepEqual(T.originRefs(), [...refsBefore, `refs/heads/${T.branch}`].sort());
    assert.deepEqual(T.mainState(), before);
    // the draft: one commit on origin's main, holding only the retro file, the kit's draft in it
    const tip = T.originTip(T.branch);
    assert.equal(T.g(['rev-parse', `${tip}^`], T.org), before.origin, 'the draft sits on main');
    assert.deepEqual(T.g(['diff', '--name-only', `${tip}^`, tip], T.org).split('\n'), [`docs/devteam/project/retros/${T.date}.md`]);
    const text = T.g(['show', `${tip}:docs/devteam/project/retros/${T.date}.md`], T.org);
    assert.match(text, new RegExp(`^# Retro ${T.date}`));
    assert.match(text, /## Why/);
    // a normal chore: its worktree is there for the supervisor, and its start is recorded
    assert.ok(fs.existsSync(path.join(T.wt, 'docs/devteam/project/retros', `${T.date}.md`)), 'the worktree holds the draft');
    const a = T.acts();
    assert.equal(a.length, 1, JSON.stringify(a));
    assert.equal(a[0].refs[0], T.branch);
    // and the next run leaves it alone
    const out = T.dt(['retro', '--auto']);
    assert.equal(out.status, 0, out.err);
    assert.match(out.out, /no draft: a retro is in hand/);
  } finally { T.done(); }
});

test('R2: never written twice: not by a second wait in the tick, not by retro --auto, not once the worktree has gone', async () => {
  const T = setup('twice');
  try {
    T.lastRetro(8 * DAY);
    T.waitOnce();
    await until(() => /drafted and pushed/.test(T.draftLog()), `the first draft (draft.log: ${T.draftLog()})`);
    const tip = T.originTip(T.branch);
    // a second wait in the same tick starts nothing
    fs.rmSync(path.join(T.old, 'docs/devteam/run/retro-draft/draft.log'), { force: true });
    T.waitOnce();
    await new Promise((res) => setTimeout(res, 1500));
    assert.equal(T.draftLog(), '', 'no second start within the tick');
    // a direct run finds the draft in hand
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`no draft: a retro is in hand \\(${T.branch} was started`));
    // with the worktree and the local branch gone, the recorded start still holds it
    T.g(['worktree', 'remove', '--force', T.wt], T.old);
    T.g(['branch', '-D', T.branch], T.old);
    assert.match(T.dt(['retro', '--auto']).out, /no draft: a retro is in hand/);
    assert.equal(T.originTip(T.branch), tip, 'origin\'s draft untouched');
    assert.equal(T.acts().length, 1);
    assert.ok(!fs.existsSync(T.wt), 'no worktree made again');
  } finally { T.done(); }
});

test('R3: nothing is written while Upkeep is held; once it runs again, the draft is', async () => {
  const T = setup('held');
  try {
    T.lastRetro(8 * DAY);
    const before = T.mainState();
    const refsBefore = T.originRefs();
    for (const mode of ['park', 'drain']) {
      T.hold(mode);
      const r = T.dt(['retro', '--auto']);
      assert.equal(r.status, 0, r.err);
      assert.match(r.out, new RegExp(`no draft: Upkeep is ${mode === 'park' ? 'parked' : 'draining'}`));
      // --force is not taken: holding Upkeep stops the kit's draft whatever the flags
      assert.match(T.dt(['retro', '--auto', '--force']).out, /no draft: Upkeep is/);
    }
    fs.rmSync(path.join(T.old, 'docs/devteam/run/retro-draft'), { recursive: true, force: true });
    T.waitOnce('0.05');
    await until(() => /no draft: Upkeep is/.test(T.draftLog()), `wait's draft ran and refused (draft.log: ${T.draftLog()})`);
    assert.deepEqual(T.originRefs(), refsBefore);
    assert.ok(!fs.existsSync(T.wt), 'no worktree');
    assert.equal(T.acts().length, 0);
    assert.deepEqual(T.mainState(), before);
    T.hold('run');
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`drafted and pushed ${T.branch}`));
  } finally { T.done(); }
});

test('R4: no retro due, or one started by hand: no draft', async () => {
  const T = setup('notdue');
  try {
    T.lastRetro(2 * DAY);
    assert.match(T.dt(['retro', '--auto']).out, /no draft: no retro is due/);
    // and a wait starts no retro child at all while none is due: a quiet cycle starts only metrics
    T.waitOnce();
    await new Promise((res) => setTimeout(res, 1500));
    assert.ok(fs.existsSync(path.join(T.old, 'docs/devteam/run/retro-draft/started-at')), 'the tick is stamped');
    assert.equal(T.draftLog(), '', `no retro --auto ran (draft.log: ${T.draftLog()})`);
    // due, but the supervisor drafted it already with retro (a worktree, no record)
    const fresh = setup('byhand');
    try {
      fresh.lastRetro(8 * DAY);
      assert.equal(fresh.dt(['retro']).status, 0);
      assert.match(fresh.dt(['retro', '--auto']).out, new RegExp(`no draft: a retro is in hand \\(\\.worktrees/${fresh.branch} is there`));
      assert.ok(!fresh.originRefs().includes(`refs/heads/${fresh.branch}`), 'nothing pushed');
    } finally { fresh.done(); }
  } finally { T.done(); }
});

// kit-1598: the draft's 'Since the last retro' lines are since the last retro. A first pass rejected
// before it (by its record's Date line) is left out, and only goals in ready status are owed a reading.
const iso = (agoMs) => new Date(Date.now() - agoMs).toISOString();
// the retro draft's '- **<head>:** ' line, as retro --print writes it
const draftLine = (T, head) => {
  const r = T.dt(['retro', '--print']);
  assert.equal(r.status, 0, r.err);
  return r.out.split('\n').find((l) => l.startsWith(`- **${head}:** `)) ?? assert.fail(`the draft has its ${head} line:\n${r.out}`);
};

test('R5: Rejected at first review lists first passes dated after the last retro, not one before it or undated; with no retro yet, all', () => {
  const T = setup('since');
  try {
    // a ticket whose first spec review said CHANGES, dated agoMs ago (null: no Date line)
    const rejected = (id, agoMs) => {
      T.appendLine({ op: 'new', type: 'ticket', id, at: iso((agoMs ?? 0) + 12 * DAY), by: 'supervisor', title: id, feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'normal', serves: [], notes: 'a ticket', depends_on: [], touches: ['api/app.rb'], done_when: ['it works'] });
      const dir = path.join(T.old, 'docs/devteam/project/tickets', id, 'reviews');
      fs.mkdirSync(dir, { recursive: true });
      const date = agoMs === null ? '' : `- Date: ${iso(agoMs).slice(0, 16)}Z\n`;
      fs.writeFileSync(path.join(dir, 'spec-1.md'), `# Spec review 1: ${id}\n\n- Reviewer: a subagent\n${date}\n| # | Severity | Finding | Disposition |\n|---|---|---|---|\n| F1 | Important | defect: it breaks | |\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`);
    };
    fs.mkdirSync(path.join(T.old, 'docs/devteam/run/log'), { recursive: true });
    rejected('kit-901-before', 10 * DAY);
    rejected('kit-902-after', DAY);
    rejected('kit-903-undated', null);
    // no retro yet: every first pass, dated or not
    const all = draftLine(T, 'Rejected at first review');
    assert.ok(all.includes('kit-903-undated spec'), `with no retro yet, an undated rejection is listed: ${all}`);
    for (const id of ['kit-901-before', 'kit-902-after']) assert.ok(all.includes(`${id} spec`), `with no retro yet, a dated rejection is listed (${id}): ${all}`);
    T.lastRetro(8 * DAY);
    const rej = draftLine(T, 'Rejected at first review');
    assert.ok(rej.includes('kit-902-after spec'), `a rejection dated after the last retro is listed: ${rej}`);
    assert.ok(!rej.includes('kit-901-before'), `a rejection dated before the last retro is left out: ${rej}`);
    assert.ok(!rej.includes('kit-903-undated'), `an undated rejection is left out once there is a retro: ${rej}`);
  } finally { T.done(); }
});

test('R6: Goal readings due lists goals in ready status, not a draft one or one with no status', () => {
  const T = setup('ready');
  try {
    T.lastRetro(8 * DAY);
    // a goal as its writer would log it: only the owner makes one past draft; status undefined is
    // none at all, as the Upkeep goal's line has
    const goal = (id, status, by) => { const at = iso(2 * DAY); fs.appendFileSync(path.join(T.old, 'docs/devteam/run/log', `${by}-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'goal', id, at, by, ...(by === 'owner' ? { channel: 'cli' } : {}), title: `goal ${status ?? 'unset'}`, ...(status ? { status } : {}) })); };
    goal('g-20261201-000000001-supervisor', 'draft', 'supervisor');
    goal('g-20261201-000000002-owner', 'ready', 'owner');
    goal('g-20261201-000000003-supervisor', undefined, 'supervisor');
    const due = draftLine(T, 'Goal readings due');
    assert.ok(due.includes('g-20261201-000000002-owner (goal ready)'), `a ready goal is owed a reading: ${due}`);
    assert.ok(!due.includes('g-20261201-000000001-supervisor'), `a draft goal is owed no reading: ${due}`);
    assert.ok(!due.includes('g-20261201-000000003-supervisor'), `a goal with no status is owed no reading: ${due}`);
  } finally { T.done(); }
});
