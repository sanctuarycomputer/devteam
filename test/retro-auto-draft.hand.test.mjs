// The kit's retro draft: a draft that lives, dies or is held, and a retro written or merged by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DAY, setup, stamp } from './lib/kit-1202-retro-auto-draft.mjs';
import { line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
    const owner = cliRead(fs.readFileSync, fs, path.join(T.lockDir, 'owner'), 'utf8');
    assert.match(owner, new RegExp(`^${A.pid}:`));
    assert.equal(T.dt(['retro', '--auto']).out, 'no draft: another draft is running');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(T.lockDir, 'owner'), 'utf8'), owner, 'the lock still the first draft\'s');
    // another take of the lock meanwhile (its owner died and a new draft took it): the first one,
    // woken, writes and commits nothing and leaves that lock where it is
    fs.writeFileSync(path.join(T.lockDir, 'owner'), `${process.pid}:another\n`);
    assert.equal(await A.release(), 'no draft: another draft took the lock over');
    assert.ok(!fs.existsSync(path.join(T.wt, 'docs/devteam/project/retros', `${T.date}.md`)), 'no file written');
    assert.equal(T.acts().length, 0);
    assert.ok(!T.originRefs().includes(`refs/heads/${T.branch}`), 'nothing pushed');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(T.lockDir, 'owner'), 'utf8'), `${process.pid}:another\n`, 'the other take\'s lock kept');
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
    const mine = cliRead(fs.readFileSync, fs, file, 'utf8');
    assert.match(await A.release(), /no draft: a retro is in hand \(.*was written meanwhile\)/);
    assert.equal(cliRead(fs.readFileSync, fs, file, 'utf8'), mine, 'the hand retro as the supervisor left it');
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
