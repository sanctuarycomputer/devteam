// The kit drafts a due retro itself (retroAutoDraft; supervisor.md §10): wait starts `retro --auto`
// detached at most once a tick, which writes retroDraft() on chore-retro-<date> in its chore
// worktree, commits it, logs a chore-start act and pushes only that branch, where origin has none.
// Never a second draft while one is in hand, nothing while Upkeep is held, and main never moves.
// Each test is a monoFixture driven through the kit's commands as real processes (TMUX unset).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { monoFixture, line, until } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const T_OUT = 120000;
const DAY = 864e5;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

function setup(name) {
  const F = monoFixture(`rad-${name}`);
  const { old, g } = F;
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (role = SUP) => { const e = { ...F.env(role) }; delete e.DEVTEAM_TICKET; delete e.DEVTEAM_SUPERVISOR; if (!role.DEVTEAM_ROLE) delete e.DEVTEAM_ROLE; return e; };
  const dt = (args, role = SUP) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(role), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }; };
  const logDir = path.join(old, 'docs/devteam/run/log');
  // the last retro, closed by the supervisor agoMs ago: 8 days makes one due by the 7-day rule
  const lastRetro = (agoMs) => {
    const d = new Date(Date.now() - agoMs);
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', id: `o-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a week' }));
  };
  const date = new Date().toISOString().slice(0, 10);
  const branch = `chore-retro-${date}`;
  const wt = path.join(old, '.worktrees', branch);
  const originRefs = () => g(['ls-remote', '--heads', F.org], old).split('\n').filter(Boolean).map((l) => l.split('\t')[1]).sort();
  const originTip = (ref) => g(['rev-parse', ref], F.org);
  const acts = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'chore-start');
  // main as it stands, here and on origin, and the main checkout's own tree
  const mainState = () => ({ local: g(['rev-parse', 'main'], old), origin: originTip('main'), head: g(['rev-parse', 'HEAD'], old), branch: g(['rev-parse', '--abbrev-ref', 'HEAD'], old), retros: fs.existsSync(path.join(old, 'docs/devteam/project/retros', `${date}.md`)) });
  const draftLog = () => { try { return fs.readFileSync(path.join(old, 'docs/devteam/run/retro-draft/draft.log'), 'utf8'); } catch { return ''; } };
  // Upkeep's hold, set as the owner: only a fleet move holds it (it is never paused, the owner's
  // 2026-11-30 ruling), so park and drain are a move of that kind, and run ends the move
  const hold = (mode) => {
    const steps = mode === 'run' ? [['fleet', 'resume']] : [['fleet', 'resume'], ['fleet', mode, '--move', '--reason', 'a test']];
    for (const s of steps) { const r = dt([...s, '--owner'], {}); assert.equal(r.status, 0, `${s.join(' ')}: ${r.err}`); }
  };
  // one wait: it returns at once on the fixture's open findings, as a busy fleet's does, having
  // started the draft in the background first
  const waitOnce = () => { const r = dt(['wait', '--minutes', '1']); assert.ok([0, 1].includes(r.status), `wait: ${r.err}`); return r; };
  // a retro --auto held just before it writes, until release(): a slow draft, as a real fleet's is
  const heldDraft = () => {
    const gate = path.join(old, 'docs/devteam/run', `pause-${Math.random().toString(36).slice(2)}`);
    const child = spawn(process.execPath, [DT, 'retro', '--auto'], { cwd: old, env: { ...env(), DEVTEAM_TEST_RETRO_DRAFT_PAUSE: gate }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stdout.on('data', (b) => { said += b; });
    child.stderr.on('data', (b) => { said += b; });
    const done = new Promise((res) => child.on('close', () => res(said.trim())));
    return { pid: child.pid, ready: () => until(() => fs.existsSync(`${gate}.ready`), 'the draft held'), release: () => { fs.writeFileSync(gate, ''); return done; } };
  };
  const lockDir = path.join(old, 'docs/devteam/run/retro-draft/draft.lock');
  const appendLine = (o) => { const at = o.at; fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line(o)); };
  return { ...F, DT, dt, heldDraft, lockDir, appendLine, lastRetro, date, branch, wt, originRefs, originTip, acts, mainState, draftLog, hold, waitOnce };
}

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
    T.waitOnce();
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

test('R5: a retro drafted by hand and merged, not yet closed, past midnight: still in hand, by its file on main and by its merge', () => {
  const T = setup('merged');
  try {
    T.lastRetro(8 * DAY);
    // retro, chore pr and merge --chore on an earlier day, the worktree tidied since, no retro close
    const y = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    const rel = `docs/devteam/project/retros/${y}.md`;
    fs.mkdirSync(path.dirname(path.join(T.old, rel)), { recursive: true });
    fs.writeFileSync(path.join(T.old, rel), `# Retro ${y}\n`);
    T.g(['add', '--', rel], T.old);
    T.g(['commit', '--quiet', '-m', `chore-retro-${y}: retro`, '--', rel], T.old);
    T.g(['push', '--quiet', 'origin', 'main'], T.old);
    assert.equal(T.dt(['retro', '--due']).status, 0, 'still due: no retro close');
    const refsBefore = T.originRefs();
    const r = T.dt(['retro', '--auto']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, new RegExp(`no draft: a retro is in hand \\(retros/${y}\\.md is on main\\)`));
    // its merge-chore act holds it too, whatever main reads
    const at = new Date().toISOString();
    fs.appendFileSync(path.join(T.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ id: `a-${stamp(new Date())}-supervisor`, op: 'new', at, by: 'supervisor', type: 'act', class: 'merge-chore', what: `merged chore-retro-${y} at ${T.g(['rev-parse', 'main'], T.old)}`, refs: [`chore-retro-${y}`], reversible: false }));
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`no draft: a retro is in hand \\(chore-retro-${y} was merged`));
    assert.deepEqual(T.originRefs(), refsBefore, 'nothing pushed');
    assert.ok(!fs.existsSync(T.wt), 'no worktree');
    assert.equal(T.acts().length, 0);
  } finally { T.done(); }
});

test('R6: a draft that died part-way (its worktree and branch made, no retro file) holds nothing: the next draft writes it there', () => {
  const T = setup('died');
  try {
    T.lastRetro(8 * DAY);
    T.g(['worktree', 'add', '--quiet', '-B', T.branch, T.wt, 'main'], T.old);
    const r = T.dt(['retro', '--auto']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, new RegExp(`drafted and pushed ${T.branch}`));
    assert.ok(fs.existsSync(path.join(T.wt, 'docs/devteam/project/retros', `${T.date}.md`)), 'the draft is in that worktree');
    assert.equal(T.acts().length, 1);
  } finally { T.done(); }
});

test('R7: a draft longer than any age is not taken over while it lives; one that lost its lock writes nothing and leaves the lock alone', async () => {
  const T = setup('lock');
  try {
    T.lastRetro(8 * DAY);
    const A = T.heldDraft();
    await A.ready();
    // its lock 20 minutes old, as a real draft's gets: a second run still finds it held
    const old = new Date(Date.now() - 20 * 60000);
    fs.utimesSync(T.lockDir, old, old);
    const owner = fs.readFileSync(path.join(T.lockDir, 'owner'), 'utf8');
    assert.match(owner, new RegExp(`^${A.pid}:`));
    assert.equal(T.dt(['retro', '--auto']).out, 'no draft: another draft is running');
    assert.equal(fs.readFileSync(path.join(T.lockDir, 'owner'), 'utf8'), owner, 'the lock still the first draft\'s');
    // another take of the lock meanwhile (its owner died and a new draft took it): the first one,
    // woken, writes and commits nothing and leaves that lock where it is
    fs.writeFileSync(path.join(T.lockDir, 'owner'), `${process.pid}:another\n`);
    assert.equal(await A.release(), 'no draft: another draft took the lock over');
    assert.ok(!fs.existsSync(path.join(T.wt, 'docs/devteam/project/retros', `${T.date}.md`)), 'no file written');
    assert.equal(T.acts().length, 0);
    assert.ok(!T.originRefs().includes(`refs/heads/${T.branch}`), 'nothing pushed');
    assert.equal(fs.readFileSync(path.join(T.lockDir, 'owner'), 'utf8'), `${process.pid}:another\n`, 'the other take\'s lock kept');
    // a lock whose owner is dead is taken over, and the draft written
    const dead = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }).stdout.trim();
    fs.writeFileSync(path.join(T.lockDir, 'owner'), `${dead}:gone\n`);
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`drafted and pushed ${T.branch}`));
    assert.equal(T.acts().length, 1);
    assert.ok(!fs.existsSync(T.lockDir), 'released');
  } finally { T.done(); }
});

test('R8: a hand retro written while the kit drafts is never overwritten', async () => {
  const T = setup('hand');
  try {
    T.lastRetro(8 * DAY);
    const A = T.heldDraft();
    await A.ready();
    const r = T.dt(['retro']);
    assert.equal(r.status, 0, r.err);
    const file = path.join(T.wt, 'docs/devteam/project/retros', `${T.date}.md`);
    fs.appendFileSync(file, '\nThe supervisor\'s Why.\n');
    const mine = fs.readFileSync(file, 'utf8');
    assert.match(await A.release(), /no draft: a retro is in hand \(.*was written meanwhile\)/);
    assert.equal(fs.readFileSync(file, 'utf8'), mine, 'the hand retro as the supervisor left it');
    assert.equal(T.acts().length, 0);
    assert.ok(!T.originRefs().includes(`refs/heads/${T.branch}`), 'nothing pushed');
  } finally { T.done(); }
});

test('R9: the closed retro merged after its close holds nothing: the next due retro is drafted', () => {
  const T = setup('closefirst');
  try {
    // closed 8 days ago from its worktree, its chore merged a minute later
    T.lastRetro(8 * DAY);
    const at = new Date(Date.now() - 8 * DAY + 60000);
    const D = new Date(Date.now() - 8 * DAY).toISOString().slice(0, 10);
    T.appendLine({ id: `a-${stamp(at)}-supervisor`, op: 'new', at: at.toISOString(), by: 'supervisor', type: 'act', class: 'merge-chore', what: `merged chore-retro-${D} at ${T.g(['rev-parse', 'main'], T.old)}`, refs: [`chore-retro-${D}`], reversible: false });
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`drafted and pushed ${T.branch}`));
  } finally { T.done(); }
});

test('R10: a plain retro pushed on an earlier day holds it; a draft that failed is said by wait', () => {
  const T = setup('earlier');
  try {
    T.lastRetro(8 * DAY);
    const y = new Date(Date.now() - DAY).toISOString().slice(0, 10);
    const rel = `docs/devteam/project/retros/${y}.md`;
    T.g(['checkout', '--quiet', '-b', `chore-retro-${y}`], T.old);
    fs.mkdirSync(path.dirname(path.join(T.old, rel)), { recursive: true });
    fs.writeFileSync(path.join(T.old, rel), `# Retro ${y}\n`);
    T.g(['add', '--', rel], T.old);
    T.g(['commit', '--quiet', '-m', 'retro', '--', rel], T.old);
    T.g(['push', '--quiet', 'origin', `chore-retro-${y}`], T.old);
    T.g(['checkout', '--quiet', 'main'], T.old);
    T.g(['branch', '-D', `chore-retro-${y}`], T.old);
    fs.rmSync(path.join(T.old, 'docs/devteam/project/retros', `${y}.md`), { force: true });
    assert.match(T.dt(['retro', '--auto']).out, new RegExp(`no draft: a retro is in hand \\(chore-retro-${y} is there`));
    // the last draft died: the next wait says so
    fs.mkdirSync(path.join(T.old, 'docs/devteam/run/retro-draft'), { recursive: true });
    fs.writeFileSync(path.join(T.old, 'docs/devteam/run/retro-draft/draft.log'), 'devteam: git commit failed: no space\n');
    assert.match(T.waitOnce().err, /the kit's retro draft failed: git commit failed: no space/);
  } finally { T.done(); }
});
