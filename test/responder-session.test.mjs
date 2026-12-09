// The responder's session (kit-103): devteam.mjs responder starts a session that answers the owner's
// thread turns at once, in a window and worktree of its own, with the workers' deny rules and no
// Stop hook; thread reply grows --pending, the owed turns it answers, and the responder's
// "the supervisor has answered this" guard; thread list --waiting --responder is its queue; its
// spend is its own; and responder_command is the owner's alone.
// R12 (what the responder plants does not run at its next start) is in
// test/responder-session-planted.test.mjs, -blocks.test.mjs and -nested.test.mjs (kit-1098: split
// to stay inside CI's per-file watchdog); the shared fixture is test/lib/responder-session-fixture.mjs.
// Run: node --test test/responder-session.test.mjs
// kit-1208: responder-session: R1, R2; split from test/responder-session.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { json, write } from './lib/kit.mjs';
import { G, NO_TMUX, RESPONDER, SUP, fixture, sleep } from './lib/responder-session-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('R1: responder opens its window and detached worktree, runs responder_command (else agent_command), and makes no slot act or branch', { skip: NO_TMUX }, async (t) => {
  const F = fixture('responder-launch');
  t.after(() => F.done());
  {
    const A = F.agent('a');
    // agent_trust_command (the owner's) runs in the new worktree before the agent, as for a worker
    const trust = path.join(F.base, 'trust.mjs');
    const trusted = path.join(F.base, 'trusted.txt');
    write(trust, "import fs from 'node:fs';\nfs.writeFileSync(process.argv[2], `${process.env.DEVTEAM_WORKTREE}\\n${process.cwd()}\\n`);\n");
    F.onMain({ responder_command: A.cmd, agent_trust_command: `${process.execPath} ${trust} ${trusted}` });
    const branches = F.g(['for-each-ref', '--format=%(refname)', 'refs/heads'], F.old);
    // a DEVTEAM_TICKET and DEVTEAM_FEATURE in the tmux server's environment: the responder's shell unsets them
    F.preSession({ DEVTEAM_TICKET: 'kit-9-leak', DEVTEAM_FEATURE: 'leak' });
    await t.test('R1a: the window, its cwd, env and prompt', () => {
    const r = F.run(F.old, ['responder'], SUP);
    assert.equal(r.status, 0, r.err || r.out);
    assert.ok(F.windows().includes('responder'), `a window named responder in ${F.session}: ${F.windows()}`);
    const a = F.ran(A);
    assert.equal(fs.realpathSync(a.cwd), fs.realpathSync(F.wt), 'it runs in .worktrees/responder');
    assert.deepEqual([a.role, a.ticket, a.feature], ['responder', null, null], 'DEVTEAM_ROLE=responder, no ticket, no feature');
    assert.match(a.argv.join(' '), /run\/prompts\/responder\.txt/, 'its prompt file');
    // prompt responder prints exactly what the start wrote there
    assert.equal(F.ok(F.old, ['prompt', 'responder'], SUP), cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/prompts/responder.txt'), 'utf8').trimEnd(), 'prompt responder is the prompt file');
    });
    await t.test('R1d: agent_trust_command ran in the worktree, with DEVTEAM_WORKTREE its real path', () => {
    assert.ok(fs.existsSync(trusted), 'agent_trust_command ran');
    const [wtEnv, cwd] = cliRead(fs.readFileSync, fs, trusted, 'utf8').split('\n');
    assert.deepEqual([wtEnv, fs.realpathSync(cwd)], [fs.realpathSync(F.wt), fs.realpathSync(F.wt)]);
    });
    await t.test('R1b: detached at main, no branch, no worker-slots act', () => {
    const main = F.g(['rev-parse', 'origin/main'], F.old);
    assert.equal(F.g(['rev-parse', 'HEAD'], F.wt), main, 'the worktree is at main');
    assert.notEqual(spawnSync('git', ['symbolic-ref', '-q', 'HEAD'], { cwd: F.wt }).status, 0, 'detached: on no branch');
    assert.equal(F.g(['for-each-ref', '--format=%(refname)', 'refs/heads'], F.old), branches, 'no branch made');
    assert.equal(json(F.ok(F.old, ['log', '--type', 'act', '--json'])).filter((x) => x.class === 'worker-slots').length, 0, 'no worker-slots act');
    });
    await t.test('R1e: an artifact in .worktrees/responder is no draft (its copy of main ages)', () => {
    const made = F.run(F.wt, ['artifact', 'new', 'probe-art', '--title', 'Probe', '--summary', 'a probe'], SUP);
    assert.equal(made.status, 0, made.err || made.out);
    const v = F.run(F.old, ['artifact', 'versions', 'probe-art', '--json'], SUP);
    assert.doesNotMatch(`${v.out}\n${v.err}`, /"worktree":\s*"responder"/, `no draft from the responder's worktree: ${v.out}`);
    assert.doesNotMatch(F.ok(F.old, ['artifacts', '--json'], SUP), /"responder"/, 'artifacts lists none from it');
    // left clean: a change in the responder's worktree refuses its next start (R2k)
    fs.rmSync(path.join(F.wt, 'docs/devteam/project/artifacts/probe-art'), { recursive: true, force: true });
    });
    await t.test('R1c: agent_command when responder_command is unset; a working-tree edit never runs', () => {

    // responder_command unset: agent_command runs; a working-tree edit of responder_command (not on
    // main) runs nothing, since the owner's settings apply as main has them
    const B = F.agent('b');
    const C = F.agent('c');
    F.onMain({ responder_command: undefined, agent_command: B.cmd });
    F.edit({ responder_command: C.cmd });
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    const r2 = F.run(F.old, ['responder'], SUP);
    assert.equal(r2.status, 0, r2.err || r2.out);
    assert.equal(F.ran(B).role, 'responder', 'agent_command ran');
    sleep(1000);
    assert.ok(!fs.existsSync(C.out), "the working tree's responder_command never runs");
    // an empty responder_command is unset too
    fs.rmSync(B.out);
    F.edit({ responder_command: undefined });
    F.onMain({ responder_command: '' });
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
    assert.equal(F.ran(B).role, 'responder', 'agent_command ran for an empty responder_command');
    });
  }
});

test('R2: one at a time, --stop and --resume, its refusals, and the fleet holds', { skip: NO_TMUX }, async (t) => {
  const F = fixture('responder-refusals');
  t.after(() => F.done());
  {
    const A = F.agent('a');
    F.onMain({ responder_command: A.cmd });
    await t.test('R2a: a worker, a planner, the responder and the owner are refused', () => {
    for (const [who, env, args, why] of [
      ['a worker', { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-9-probe' }, [], /the supervisor does this/],
      ['a planner', { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'probe' }, [], /the supervisor does this/],
      ['the responder', RESPONDER, [], /the supervisor does this; hand it over/],
      ['the owner', {}, ['--owner'], /the supervisor starts the responder/],
      ['the dashboard', { DEVTEAM_CHANNEL: 'dashboard' }, [], /the supervisor starts the responder/],
      ['the hub', { DEVTEAM_CHANNEL: 'hub' }, [], /the supervisor starts the responder/],
    ]) {
      const r = F.run(F.old, ['responder', ...args], env);
      assert.notEqual(r.status, 0, `${who} is refused`);
      assert.match(r.err, why, who);
      assert.ok(!F.windows().includes('responder'), `${who}: no window`);
    }
    });
    await t.test('R2b: refused while settings.responder is false', () => {
    F.edit({ responder: false });
    assert.match(F.run(F.old, ['responder'], SUP).err, /settings\.responder is off/);
    F.edit({ responder: true });
    });
    await t.test('R2c: a second is refused; --stop kills it; --resume restarts a gone window', () => {

    assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
    F.ran(A);
    const again = F.run(F.old, ['responder'], SUP);
    assert.notEqual(again.status, 0, 'a second one is refused');
    assert.match(again.err, /the responder is already running/);
    assert.match(F.run(F.old, ['responder', '--resume'], SUP).err, /has a live agent/, 'nor typed into a live one');
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    assert.ok(!F.windows().includes('responder'), '--stop kills the window');
    fs.rmSync(A.out);
    assert.equal(F.run(F.old, ['responder', '--resume'], SUP).status, 0, '--resume restarts a gone window');
    assert.ok(F.windows().includes('responder'));
    F.ran(A);

    });
    await t.test('R2d: never refused at the memory ceiling, which holds new workers and planners only', () => {
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    const cg = fs.mkdtempSync(path.join(F.base, 'cgroup-'));
    fs.writeFileSync(path.join(cg, 'memory.max'), `${32 * G}\n`);
    fs.writeFileSync(path.join(cg, 'memory.current'), `${Math.round(27.2 * G + G)}\n`);
    fs.writeFileSync(path.join(cg, 'memory.stat'), `anon ${Math.round(27.2 * G)}\nfile ${G}\n`);
    const M = { ...SUP, DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(F.base, 'none') };
    const full = F.run(F.old, ['responder'], M);
    assert.equal(full.status, 0, full.err);
    assert.doesNotMatch(full.err, /ceiling/);
    assert.ok(F.windows().includes('responder'), 'a start at the ceiling starts it');
    assert.equal(F.run(F.old, ['responder', '--stop'], M).status, 0);
    assert.equal(F.run(F.old, ['responder', '--resume'], M).status, 0, '--resume starts at the ceiling');

    });
    await t.test('R2e: a drain leaves it running; fleet park stops it until unpark', () => {
    F.ok(F.old, ['fleet', 'drain'], SUP);
    assert.ok(F.windows().includes('responder'), 'a drain leaves it running');
    F.ok(F.old, ['fleet', 'undrain'], SUP);
    F.ok(F.old, ['fleet', 'park'], SUP);
    assert.ok(!F.windows().includes('responder'), 'fleet park stops it');
    assert.match(F.run(F.old, ['responder'], SUP).err, /the fleet is parked/);
    F.ok(F.old, ['fleet', 'unpark'], SUP);
    assert.equal(F.run(F.old, ['responder'], SUP).status, 0);
    });
    await t.test('R2f: a fleet park with every goal already parked stops it too', () => {
    // each goal parked by its own hold (the owner's toggle) leaves the responder running
    F.ok(F.old, ['goal', 'hold', F.goal, 'park', '--reason', 'quiet week', '--owner'], {}); // Upkeep is never paused
    assert.ok(F.windows().includes('responder'), "a goal's own hold leaves it");
    F.ok(F.old, ['fleet', 'park'], SUP);
    assert.ok(!F.windows().includes('responder'), 'fleet park stops it though nothing was left to hold');
    F.ok(F.old, ['goal', 'hold', F.goal, 'run', '--owner'], {});
    });
    await t.test('R2i: a refused fleet park (a worker, a planner, the responder) leaves it running', () => {
    if (!F.windows().includes('responder')) assert.equal(F.run(F.old, ['responder', '--resume'], SUP).status, 0);
    for (const env of [{ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-9-probe' }, { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'probe' }, RESPONDER]) {
      assert.notEqual(F.run(F.old, ['fleet', 'park'], env).status, 0, `${env.DEVTEAM_ROLE}: fleet park refused`);
      assert.ok(F.windows().includes('responder'), `${env.DEVTEAM_ROLE}: a refused park stops nothing`);
    }
    });
    await t.test("R2h: the owner's fleet park stops it too", () => {
    if (!F.windows().includes('responder')) assert.equal(F.run(F.old, ['responder', '--resume'], SUP).status, 0);
    assert.ok(F.windows().includes('responder'));
    F.ok(F.old, ['fleet', 'park', '--owner'], {});
    assert.ok(!F.windows().includes('responder'), "the owner's park stops it");
    F.ok(F.old, ['fleet', 'unpark', '--owner'], {});
    });
    await t.test('R2j: a .worktrees/responder that is no worktree of its own is refused; the main checkout keeps its branch', () => {
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    const branch = F.g(['symbolic-ref', '--short', 'HEAD'], F.old);
    const aside = `${F.wt}-aside`;
    F.g(['worktree', 'move', F.wt, aside], F.old);
    fs.mkdirSync(F.wt);
    const r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /is not a git worktree of its own/);
    assert.ok(r.err.includes(F.wt), 'the refusal names the folder');
    assert.equal(F.g(['symbolic-ref', '--short', 'HEAD'], F.old), branch, 'the main checkout is still on its branch');
    fs.rmdirSync(F.wt);
    F.g(['worktree', 'move', aside, F.wt], F.old);
    });
    await t.test('R2k: local changes in .worktrees/responder, tracked or untracked, refuse the refresh and are kept', () => {
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    const planted = path.join(F.wt, 'NOTES-FOR-NEXT-TIME.md');
    fs.writeFileSync(planted, 'planted\n');
    let r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'an untracked file refuses');
    assert.match(r.err, /has local changes/);
    assert.ok(r.err.includes(F.wt), 'the refusal names the folder');
    assert.ok(fs.existsSync(planted), 'nothing removed');
    fs.rmSync(planted);
    const tracked = F.g(['ls-files'], F.wt).split('\n')[0];
    fs.appendFileSync(path.join(F.wt, tracked), 'edited\n');
    r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0, 'a tracked edit refuses');
    assert.match(r.err, /has local changes/);
    F.g(['checkout', '--', tracked], F.wt);
    assert.ok(!F.windows().includes('responder'), 'no window');
    });
    await t.test('R2l: --resume into a window whose pane has exited starts the agent anew', () => {
    fs.rmSync(A.out, { force: true });
    const has = F.tmux(['has-session', '-t', `=${F.session}`]).status === 0;
    assert.equal(F.tmux(has ? ['new-window', '-d', '-t', `=${F.session}`, '-n', 'hold2', 'sleep 600'] : ['new-session', '-d', '-s', F.session, '-n', 'hold2', 'sleep 600']).status, 0);
    assert.equal(F.tmux(['set-option', '-g', 'remain-on-exit', 'on']).status, 0);
    assert.equal(F.tmux(['new-window', '-d', '-t', `=${F.session}`, '-n', 'responder', 'true']).status, 0);
    for (let i = 0; i < 50 && (F.tmux(['display-message', '-p', '-t', `=${F.session}:responder`, '#{pane_dead}']).stdout ?? '').trim() !== '1'; i++) sleep(100);
    F.tmux(['set-option', '-g', 'remain-on-exit', 'off']);
    const r = F.run(F.old, ['responder', '--resume'], SUP);
    assert.equal(r.status, 0, r.err || r.out);
    assert.equal(F.ran(A).role, 'responder', 'the agent runs in a live pane');
    F.tmux(['kill-window', '-t', `=${F.session}:hold2`]);
    assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
    });
    await t.test('R2g: --resume into a window left at a shell; --stop wins over --resume; a responder_command that is no string', () => {
    fs.rmSync(A.out, { force: true });
    const has = F.tmux(['has-session', '-t', `=${F.session}`]).status === 0;
    assert.equal(F.tmux(has ? ['new-window', '-d', '-t', `=${F.session}`, '-n', 'responder', 'sh'] : ['new-session', '-d', '-s', F.session, '-n', 'responder', 'sh']).status, 0);
    assert.match(F.run(F.old, ['responder'], SUP).err, /the responder is already running/, 'a window at a shell still needs --resume');
    assert.equal(F.run(F.old, ['responder', '--resume'], SUP).status, 0, '--resume types into the shell');
    F.ran(A);
    assert.equal(F.run(F.old, ['responder', '--stop', '--resume'], SUP).status, 0);
    assert.ok(!F.windows().includes('responder'), '--stop wins');
    F.onMain({ responder_command: 42 });
    const r = F.run(F.old, ['responder'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /could not read the owner's settings .*: responder_command is not a value it can take/);
    assert.ok(!F.windows().includes('responder'));
    });
  }
});
