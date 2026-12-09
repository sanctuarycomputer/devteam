// Claude Code keeps each session's scratch at <tmp>/claude-<uid>/<the session's folder, dashed>/, outside
// the worktree. Removing a worktree (worker --remove, the tick's tidy) takes that one folder with it,
// unless a process is still in the worktree's path; prune-scratch removes what earlier removals left.
// Nothing outside claude-<uid> is touched, nor a folder of a worktree still there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
// Claude Code's own rule: every character not a letter or digit becomes - (/data/x/.worktrees/a-1 → -data-x--worktrees-a-1)
const key = (p) => p.replace(/[^a-zA-Z0-9]/g, '-');

function scratchFleet(name) {
  const F = fleetFixture(name);
  const { old, g } = F;
  // the harness is Claude Code (the fixture's is "true"); nothing here starts it
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"agent_command": "true", "resume_command": "true"', '"agent_command": "claude --x", "resume_command": "claude --continue"'));
  g(['commit', '-qam', 'claude harness'], old);
  g(['push', '-q', 'origin', 'main'], old); // the owner's settings are read as origin's main has them
  const tmp = path.join(F.base, 'tmp');
  const root = path.join(tmp, `claude-${process.getuid()}`);
  fs.mkdirSync(root, { recursive: true });
  const env = { ...SUP, TMPDIR: tmp };
  const wtRoot = path.join(fs.realpathSync(old), '.worktrees');
  // a session's scratch for this folder, with a file in it
  const scratch = (dir) => { const d = path.join(root, key(dir)); write(path.join(d, 'sess/scratchpad/big.bin'), 'x'); return d; };
  const ticket = (id) => F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the scratch check passes in CI'] })], SUP);
  const worktree = (id) => { const wt = path.join(wtRoot, id); g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], old); return wt; };
  return { ...F, tmp, root, sup: env, wtRoot, scratch, ticket, worktree };
}

test('worker --remove takes its worktree\'s scratch, and leaves a live sibling\'s and anything outside claude-<uid>', () => {
  const F = scratchFleet('scratch-remove');
  try {
    F.ticket('ch-10-t'); F.ticket('ch-11-t');
    const wt = F.worktree('ch-10-t');
    const sib = F.worktree('ch-11-t');
    const mine = F.scratch(wt);
    const sibling = F.scratch(sib);
    // the same name outside claude-<uid>, and another uid's claude-<n>: never ours
    const outside = path.join(F.tmp, key(wt));
    const otherUid = path.join(F.tmp, `claude-${process.getuid() + 1}`, key(wt));
    for (const d of [outside, otherUid]) write(path.join(d, 'keep.txt'), 'not ours\n');
    const said = F.ok(F.old, ['worker', 'ch-10-t', '--remove', '--force'], F.sup);
    assert.ok(!fs.existsSync(wt), 'the worktree is removed');
    assert.ok(!fs.existsSync(mine), `its scratch goes: ${said}`);
    assert.match(said, /its session scratch removed/);
    assert.ok(fs.existsSync(path.join(sibling, 'sess/scratchpad/big.bin')), 'a live sibling worktree\'s scratch stays');
    for (const d of [outside, otherUid]) assert.ok(fs.existsSync(path.join(d, 'keep.txt')), `${d} untouched`);
  } finally { F.done(); }
});

test('a process still in a removed worktree keeps its scratch, for prune-scratch once it is gone', async () => {
  const F = scratchFleet('scratch-busy');
  let sleeper = null;
  try {
    F.ticket('ch-20-t');
    const wt = F.worktree('ch-20-t');
    const mine = F.scratch(wt);
    sleeper = spawn('sleep', ['300'], { cwd: wt, stdio: 'ignore' });
    F.ok(F.old, ['worker', 'ch-20-t', '--remove', '--force'], F.sup);
    assert.ok(!fs.existsSync(wt), 'the worktree is removed');
    assert.ok(fs.existsSync(mine), 'a process is still in its path (deleted): its scratch stays');
    assert.doesNotMatch(F.ok(F.old, ['prune-scratch'], F.sup), /^removed \//m, 'nor does the sweep take it while that process lives');
    assert.ok(fs.existsSync(mine));
    sleeper.kill('SIGKILL');
    await new Promise((r) => (sleeper.exitCode !== null || sleeper.signalCode ? r() : sleeper.once('exit', r)));
    assert.match(F.ok(F.old, ['prune-scratch'], F.sup), new RegExp(`^removed ${mine.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
    assert.ok(!fs.existsSync(mine), 'gone once the process is');
  } finally { if (sleeper && sleeper.exitCode === null) sleeper.kill('SIGKILL'); F.done(); }
});

test('prune-scratch --dry-run lists the scratch of removed worktrees; without it, only those go', () => {
  const F = scratchFleet('scratch-sweep');
  try {
    const realOld = fs.realpathSync(F.old);
    F.ticket('ch-100-t');
    const live = F.worktree('ch-100-t');
    const dead = {
      gone: F.scratch(path.join(F.wtRoot, 'ch-1000-t')), // kit-100 alive doesn't keep kit-1000
      'gone sub': F.scratch(path.join(F.wtRoot, 'plan-f9', 'sub')),
    };
    const kept = {
      live: F.scratch(live),
      'live sub': F.scratch(path.join(live, 'ch')), // a session started in a folder inside a live worktree
      'main checkout': F.scratch(realOld),
      'another repo': F.scratch(path.join(`${realOld}-other`, '.worktrees', 'ch-1000-t')),
    };
    // a link named as a dead worktree's: neither it nor what it points at is followed
    const target = path.join(F.base, 'target');
    write(path.join(target, 'keep.txt'), 'not scratch\n');
    const link = path.join(F.root, key(path.join(F.wtRoot, 'linked-1')));
    fs.symlinkSync(target, link);
    // outside claude-<uid>, a dead worktree's name
    const outside = path.join(F.tmp, key(path.join(F.wtRoot, 'ch-1000-t')));
    write(path.join(outside, 'keep.txt'), 'not ours\n');

    const dry = F.ok(F.old, ['prune-scratch', '--dry-run'], F.sup);
    assert.deepEqual(dry.split('\n').filter((l) => l.startsWith('would remove ')).sort(), Object.values(dead).map((d) => `would remove ${d}`).sort(), dry);
    assert.match(dry, /--dry-run: 2 scratch folder\(s\) of removed worktrees, nothing removed/);
    for (const d of [...Object.values(dead), ...Object.values(kept)]) assert.ok(fs.existsSync(d), `${d} stays on a dry run`);

    const said = F.ok(F.old, ['prune-scratch'], F.sup);
    assert.match(said, /removed 2 scratch folder\(s\) of removed worktrees/);
    for (const [k, d] of Object.entries(dead)) assert.ok(!fs.existsSync(d), `${k} removed`);
    for (const [k, d] of Object.entries(kept)) assert.ok(fs.existsSync(path.join(d, 'sess/scratchpad/big.bin')), `${k} kept`);
    assert.ok(fs.lstatSync(link).isSymbolicLink() && fs.existsSync(path.join(target, 'keep.txt')), 'the link and its target stay');
    assert.ok(fs.existsSync(path.join(outside, 'keep.txt')), 'outside claude-<uid> untouched');
    assert.match(F.ok(F.old, ['prune-scratch'], F.sup), /^no scratch of removed worktrees under /m);
    // a worker can't run it
    assert.notEqual(F.run(F.old, ['prune-scratch'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-100-t', TMPDIR: F.tmp }).status, 0);
  } finally { F.done(); }
});

test('the tick\'s tidy takes a finished worktree\'s scratch with it', () => {
  const F = scratchFleet('scratch-tidy');
  const { old, g } = F;
  try {
    const wt = F.ok(old, ['chore', 'start', 'c10'], SUP).split('\n').pop();
    write(path.join(wt, 'notes/c10.md'), 'notes\n');
    g(['add', '-A'], wt); g(['commit', '-qm', 'chore-c10: notes'], wt);
    g(['push', '-q', 'origin', 'chore-c10'], wt);
    g(['merge', '-q', '--no-ff', '-m', 'Merge chore-c10', 'chore-c10'], old);
    g(['push', '-q', 'origin', 'main'], old);
    F.ticket('ch-30-t');
    const sib = F.worktree('ch-30-t');
    const mine = F.scratch(fs.realpathSync(wt));
    const sibling = F.scratch(sib);
    fs.rmSync(path.join(old, 'docs/devteam/run/worktree-tidy.json'), { force: true });
    assert.match(F.ok(old, ['observe-metrics'], { ...F.sup, DEVTEAM_WORKTREE_QUIET_MS: '0' }), /^tidied 1 finished worktree\(s\): chore-c10$/m);
    assert.ok(!fs.existsSync(mine), 'its scratch went with it');
    assert.ok(fs.existsSync(sibling), 'a live worktree\'s stays');
  } finally { F.done(); }
});
