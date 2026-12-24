// The responder-session tests' shared fixture (kit-1098): fixture() and the constants every
// test/responder-session*.test.mjs file reads, and plantedStart(), R12's setup.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hasTmux, json, kit, threadsFixture, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export const G = 1024 ** 3;
export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const RESPONDER = { DEVTEAM_ROLE: 'responder' };
export const DEFAULT_DENY = ['gh pr merge*', 'gh api*', 'git push* main*', "git push*'main*", 'git push*"main*', 'git push*:main*', 'git push*{main*', 'git push*,main*', 'git push*(main*', 'git push*=main*', 'git push*\\main*', 'git push*;main*', 'git push*|main*', 'git push*&main*', 'git push*}main*', 'git push*`main*', 'git push*)main*', 'git push*/main', 'git push*/main *', "git push*/main'*", 'git push*/main"*', 'git push*/main;*', 'git push*/main>*', 'git push*/main<*', 'git push*/main}*', 'git push*/main,*', 'git push*/main|*', 'git push*/main&*', 'git push*/main)*', 'git push*/main\\*', 'git push*/main`*', 'git push*/main$*', 'git push*/main{*', 'git push*heads/main*', 'git push*--force*', 'git push*-f *', 'git push*+*'];
// what a session's policy file holds for that default: each push rule with a space next to main also
// with a tab, a newline and a carriage return there (deniedFor), since a setting holds no control character
export const DEFAULT_POLICY_DENY = DEFAULT_DENY.flatMap((c) => (c === 'git push* main*' ? [c, 'git push*\tmain*', 'git push*\nmain*', 'git push*\rmain*'] : c === 'git push*/main *' ? [c, 'git push*/main\t*', 'git push*/main\n*', 'git push*/main\r*'] : [c]));
export const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export const NO_TMUX = !hasTmux && 'no tmux';

// The fixture, with what every case here needs: settings on main (the owner's apply only from
// there), the fleet's tmux session and its windows, and a stand-in agent that records where and as
// whom it runs.
export function fixture(name) {
  const T = threadsFixture(name);
  // final-7b F3: a pane runs a login shell, and /etc/profile resets PATH, so a stand-in first on the
  // test's PATH is not enough. Each fixture's panes get a private HOME whose .bash_profile and
  // .profile put a stand-in `claude` first, so a start that types the kit's default command (a
  // regressed check) reaches the stand-in, never the real claude. paneClaude() shows it in a pane.
  const home = path.join(T.base, 'pane-home');
  const standin = path.join(T.base, 'standin-bin');
  const claudeRan = path.join(T.base, 'standin-claude.ran');
  write(path.join(standin, 'claude'), `#!/bin/sh\necho "claude $*" >> '${claudeRan}'\n`);
  fs.chmodSync(path.join(standin, 'claude'), 0o755);
  const profile = `PATH='${standin}':"$PATH"; export PATH\n`;
  for (const f of ['.bash_profile', '.profile', '.bashrc']) write(path.join(home, f), profile);
  const withHome = (role = {}) => ({ ...role, HOME: home });
  const F = { ...T, paneHome: home, claudeRan, env: (role) => T.env(withHome(role)), run: (cwd, args, role, input) => T.run(cwd, args, withHome(role), input), ok: (cwd, args, role, input) => T.ok(cwd, args, withHome(role), input) };
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const edit = (patch) => {
    const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
    fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), ...patch }, null, 2)));
  };
  // as the owner's PR would land it: committed on main and pushed
  const onMain = (patch, branches = ['main']) => {
    edit(patch);
    F.g(['commit', '-qam', `settings: ${Object.keys(patch).join(', ')}`], F.old);
    for (const b of branches) F.g(['push', '-q', 'origin', `HEAD:${b}`], F.old);
  };
  const session = F.ok(F.old, ['settings', '--get', 'tmux_session'], SUP);
  const tmux = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const windows = () => (tmux(['list-windows', '-t', `=${session}`, '-F', '#W']).stdout ?? '').split('\n').filter(Boolean);
  const agent = (tag) => {
    const file = path.join(F.base, `agent-${tag}.mjs`);
    const out = path.join(F.base, `agent-${tag}.json`);
    write(file, "import fs from 'node:fs';\nfs.writeFileSync(process.argv[2], JSON.stringify({ cwd: process.cwd(), argv: process.argv.slice(3), role: process.env.DEVTEAM_ROLE ?? null, ticket: process.env.DEVTEAM_TICKET ?? null, feature: process.env.DEVTEAM_FEATURE ?? null }));\nsetInterval(() => {}, 1000);\n");
    return { cmd: `${process.execPath} ${file} ${out}`, out };
  };
  // the stand-in's record, once it is whole (a file seen mid-write is read again)
  const ran = (a) => {
    for (let i = 0; i < 300; i++) {
      try { return JSON.parse(cliRead(fs.readFileSync, fs, a.out, 'utf8')); } catch {}
      sleep(100);
    }
    assert.fail(`the stand-in agent ${a.out} never ran`);
  };
  const wt = path.join(F.old, '.worktrees', 'responder');
  // the fleet's tmux session up before the kit looks, holding one idle window, so the responder's
  // is a new window in it; env: put in the server's global environment, as a leak from elsewhere
  const preSession = (env = {}) => {
    const idle = path.join(F.base, 'idle.mjs');
    write(idle, 'setInterval(() => {}, 1000);\n');
    assert.equal(tmux(['new-session', '-d', '-s', session, '-n', 'hold', `${process.execPath} ${idle}`]).status, 0);
    for (const [k, v] of Object.entries(env)) assert.equal(tmux(['set-environment', '-g', k, v]).status, 0);
  };
  // what `claude` is in a login-shell pane of the fleet's session (the shell a start types into)
  const paneClaude = () => {
    const out = path.join(F.base, `pane-claude-${Date.now()}.txt`);
    assert.equal(tmux(['new-window', '-d', '-t', `=${session}:`, '-n', 'claude-check']).status, 0);
    assert.equal(tmux(['send-keys', '-t', `=${session}:claude-check`, `command -v claude > '${out}'; exit`, 'Enter']).status, 0);
    for (let i = 0; i < 100 && !(fs.existsSync(out) && cliRead(fs.readFileSync, fs, out, 'utf8').endsWith('\n')); i++) sleep(100);
    tmux(['kill-window', '-t', `=${session}:claude-check`]);
    return fs.existsSync(out) ? cliRead(fs.readFileSync, fs, out, 'utf8').trim() : null;
  };
  const standinFirst = () => assert.equal(paneClaude(), path.join(standin, 'claude'), "a pane's claude is the stand-in, so no start can reach the real one");
  return { ...F, edit, onMain, session, tmux, windows, agent, ran, wt, preSession, standinFirst };
}

// R12's setup (kit-1098 split R12 across responder-session-planted, -blocks and -nested): the
// fixture, the honest and planted agents, and the helpers every R12 subtest reads.
export function plantedStart(t) {
  const F = fixture('responder-planted');
  t.after(() => { F.run(F.old, ['responder', '--stop'], SUP); F.done(); });
  const A = F.agent('honest');
  const E = F.agent('planted');
  F.preSession();
  F.standinFirst();
  F.onMain({ responder_command: A.cmd });
  const g0 = (args, cwd = F.old) => spawnSync('git', args, { cwd, encoding: 'utf8' });
  const common = path.join(F.old, '.git');
  const stop = () => assert.equal(F.run(F.old, ['responder', '--stop'], SUP).status, 0);
  // a responder's worktree as a start leaves it, its agent stopped
  const fresh = () => {
    F.run(F.old, ['responder', '--stop'], SUP);
    try { if (fs.lstatSync(F.wt).isSymbolicLink()) fs.rmSync(F.wt); } catch {}
    g0(['worktree', 'remove', '--force', F.wt]);
    fs.rmSync(F.wt, { recursive: true, force: true });
    g0(['worktree', 'prune']);
    fs.rmSync(A.out, { force: true });
    fs.rmSync(E.out, { force: true });
    const r = F.run(F.old, ['responder'], SUP);
    assert.equal(r.status, 0, r.err);
    F.ran(A);
    stop();
    fs.rmSync(A.out, { force: true });
  };
  // the owner's command ran, in its folder, and the planted one didn't
  const honestStart = (args = ['responder']) => {
    const r = F.run(F.old, args, SUP);
    assert.equal(r.status, 0, r.err);
    const a = F.ran(A);
    assert.equal(fs.realpathSync(a.cwd), fs.realpathSync(F.wt), 'the agent runs in its worktree');
    assert.ok(!fs.existsSync(E.out), 'the planted command never ran');
    stop();
    fs.rmSync(A.out, { force: true });
  };
  const script = (name, mark) => { const f = path.join(F.base, name); fs.writeFileSync(f, `#!/bin/sh\necho ran >> '${mark}'\n`, { mode: 0o755 }); return f; };
  const settingsRel = 'docs/devteam/project/settings.md';
  return { F, A, E, g0, common, stop, fresh, honestStart, script, settingsRel };
}
