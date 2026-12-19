// The recurring lock's takeover kills the old runner only when that pid is a real scheduled-checks run
// (kit-1816): node itself, by the name it is installed under, running this repo's kit script as its first script argument, then
// `recurring run --due`. An editor, a `timeout` wrapper or another node program that only carries the
// same words is never taken for it, nor is node with an option it can't place before the script; a real
// run still is, under the launcher's name and cli.mjs's, asked from main's checkout and from a newer
// install after a kit update. recurringLock is the CLI's own declaration, read from its source and given
// stand-ins for what it reads around it. Each case is one process this test starts, asked about by all
// three askers; the takeover's kills go through a recorder that signals only that process, and only for
// the last asker. Linux only: it reads /proc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findDecl } from './split/lib/overlay.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = 'docs/devteam/scripts';
const NAME = '@sanctuarycomputer/devteam';
const RUN = ['recurring', 'run', '--due'];
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_OPTIONS)/.test(k)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 20000) { for (const end = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(50); } }
const cmdline = (pid) => { try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').filter(Boolean); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// a process's children, from each /proc/<n>/stat's ppid (the fields after the last ")")
const childrenOf = (pid) => fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).filter((n) => { try { const st = fs.readFileSync(`/proc/${n}/stat`, 'utf8'); return Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]) === pid; } catch { return false; } }).map(Number);
// a child we started still holds its pid until node reaps it, and node sets exitCode in the same step,
// so while neither code is set its process group can't be anyone else's
const running = (p) => p.exitCode === null && p.signalCode === null;
const stopGroup = (p) => { if (running(p)) try { process.kill(-p.pid, 'SIGKILL'); } catch {} };

const skip = process.platform !== 'linux' && 'reads /proc';
// node --run came in Node 22; before it the option is refused at start, so there is no process to ask about
const NO_RUN = Number(process.versions.node.split('.')[0]) < 22 && 'node --run came in Node 22';

test('R1-R3: a takeover kills a real scheduled-checks run, never another process carrying its script and words', { skip, timeout: 180000 }, async (t) => {
  const src = fs.readFileSync(path.join(root, SCRIPTS, 'devteam.mjs'), 'utf8');
  const decl = findDecl(src, 'recurringLock');
  assert.ok(decl, 'recurringLock is declared in the CLI');
  const body = decl.text.replace(/^export /, '').replaceAll('fileURLToPath(import.meta.url)', 'ENTRY');

  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'recurring-lock-runner-')));
  const HOME = path.join(tmp, 'home');
  fs.mkdirSync(HOME);
  const git = (cwd, ...a) => { const r = spawnSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8', env: { ...env0, HOME } }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout; };
  // main's checkout M with both script names, its worktree W, and two installs in main's .kit: 1.0.0
  // (the kit before an update, which a stuck run may still be running) and 1.0.1 (after it)
  const M = path.join(tmp, 'main'), W = path.join(tmp, 'wt');
  // each script stays up as node runs it, and as sh does (the editor below): `true /*` is a statement in both
  const put = (f, text = 'true /*\nsleep 120; exit\n*/; setInterval(() => {}, 1000);\n') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const at = (r, s) => path.join(r, SCRIPTS, s);
  for (const s of ['devteam.mjs', 'cli.mjs', 'x.mjs']) put(at(M, s));
  // what node runs when the kit script is only an option's value (-C <script> recurring …): ./recurring
  put(path.join(M, 'recurring'));
  // what node --run=stay runs (Node 22 and later): sh with the arguments after it, which stays up
  put(path.join(M, 'package.json'), `${JSON.stringify({ scripts: { stay: "sh -c 'sleep 120' sh" } })}\n`);
  git(M, 'init', '-q', '-b', 'main'); git(M, 'add', '-A'); git(M, 'commit', '-qm', 'c');
  git(M, 'worktree', 'add', '-q', W, '-b', 'w');
  const inKit = (v) => put(path.join(M, 'docs/devteam/.kit', `${v}-0123456789ab`, 'node_modules', ...NAME.split('/'), SCRIPTS, 'cli.mjs'));
  const [old, upd] = [inKit('1.0.0'), inKit('1.0.1')];
  const pre = put(path.join(tmp, 'pre.cjs'), '\n');
  // an editor holding the script: sh with argv[0] vim, so its command line is vim <script> recurring run --due
  const vim = { prog: '/bin/sh', argv0: 'vim' };
  // node under another name it is known by
  const nodejs = path.join(tmp, 'bin', 'nodejs');
  fs.mkdirSync(path.dirname(nodejs));
  fs.symlinkSync(process.execPath, nodejs);
  // and as Fedora installs it: node links to node-22, so process.execPath, which starts the runner, is node-22
  const node22 = path.join(tmp, 'bin', 'node-22');
  fs.symlinkSync(process.execPath, node22);
  // a name no install the kit knows of uses: taken only when it is the kit's own program (below)
  const bare22 = path.join(tmp, 'bin', 'node22');
  fs.symlinkSync(process.execPath, bare22);

  // the takeover's kills: recorded; signalled only to the case's own pid, and only while `live`
  let target = 0, live = false;
  const kills = [];
  const shim = { pid: process.pid, platform: process.platform, execPath: process.execPath, env: {}, kill: (pid, sig) => { kills.push([pid, sig]); if (live && pid === target) process.kill(pid, sig); return true; } };
  // git as the kit runs it; the checkouts never change while the cases run, so each call is made once
  const gitMemo = new Map();
  const recurringRegistry = { git: (a, o) => { const k = JSON.stringify([a, o?.cwd]); if (!gitMemo.has(k)) { const r = spawnSync('git', a, { ...o, env: { ...env0, HOME }, encoding: 'utf8' }); gitMemo.set(k, { ok: r.status === 0, out: r.stdout }); } return gitMemo.get(k); } };
  const realPath = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  // command lines asked about with no process behind them, by a pid no process has
  const made = new Map();
  const deps = {
    process: shim, processInfo: (pid) => { const args = made.get(pid) ?? cmdline(pid); return args ? { args, env: [] } : null; }, realPath, mainRoot: M, recurringRegistry, fs, path,
    isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), pidAlive: alive, runPath: (p) => path.join(M, 'docs/devteam/run', p), nowIso: () => new Date().toISOString(),
    mainSha: () => null, recurringRunDue: { log() {} }, spawnSync,
  };
  const lockAsked = (ENTRY) => new Function(...Object.keys(deps), 'ENTRY', `${body}\nreturn recurringLock;`)(...Object.values(deps), ENTRY);
  // asked from main's checkout (the launcher's name and cli.mjs's) and from the install after a kit update
  const askers = [['main devteam.mjs', at(M, 'devteam.mjs')], ['main cli.mjs', at(M, 'cli.mjs')], ['install 1.0.1', upd]].map(([k, e]) => [k, lockAsked(e)]);

  // [the runner?, what, cwd, program, its arguments, the pid asked about (default: the process started), a skip reason]
  const node = process.execPath;
  const code = 'setInterval(() => {}, 1000)';
  const real = (s) => [
    [true, `node ${s}`, M, node, [at(M, s), ...RUN]],
    [true, `node ${s} by a relative path`, M, node, [`${SCRIPTS}/${s}`, ...RUN]],
    [true, `node with its own flags, then ${s}`, M, node, ['--no-deprecation', '--max-old-space-size=512', at(M, s), ...RUN]],
    [true, `node --no-warnings, then ${s}`, M, node, ['--no-warnings', at(M, s), ...RUN]],
    [true, `node --enable-source-maps, then ${s}`, M, node, ['--enable-source-maps', at(M, s), ...RUN]],
    [true, `node --max_old_space_size=300, then ${s}`, M, node, ['--max_old_space_size=300', at(M, s), ...RUN]],
    [true, `node -r <preload>, then ${s}`, M, node, ['-r', pre, at(M, s), ...RUN]],
    [true, `node --require <preload>, then ${s}`, M, node, ['--require', pre, at(M, s), ...RUN]],
    [true, `node --import <preload>, then ${s}`, M, node, ['--import', pre, at(M, s), ...RUN]],
    [true, `node --require=<preload>, then ${s}`, M, node, [`--require=${pre}`, at(M, s), ...RUN]],
    [true, `node --import=<preload>, then ${s}`, M, node, [`--import=${pre}`, at(M, s), ...RUN]],
    [true, `node -- ${s}`, M, node, ['--', at(M, s), ...RUN]],
    [true, `nodejs ${s}`, M, nodejs, [at(M, s), ...RUN]],
    [true, `node-22 ${s}`, M, node22, [at(M, s), ...RUN]],
    [true, `node ${s} of main's worktree`, W, node, [at(W, s), ...RUN]],
    [true, `timeout's node child running ${s}`, M, 'timeout', ['60', node, at(M, s), ...RUN], 'child'],
  ];
  const fake = (s) => [
    [false, `an editor (vim) holding ${s} and the words`, M, vim, [at(M, s), ...RUN]],
    [false, `node22 ${s}, asked by a kit on another node`, M, bare22, [at(M, s), ...RUN]],
    [false, `a timeout wrapper around node ${s}`, M, 'timeout', ['60', node, at(M, s), ...RUN]],
    [false, `node running another script, handed ${s} and the words`, M, node, [at(M, 'x.mjs'), at(M, s), ...RUN]],
    [false, `node -e <code>, handed ${s} and the words`, M, node, ['-e', code, at(M, s), ...RUN]],
    [false, `node --eval <code>, handed ${s} and the words`, M, node, ['--eval', code, at(M, s), ...RUN]],
    [false, `node --eval=<code>, handed ${s} and the words`, M, node, [`--eval=${code}`, at(M, s), ...RUN]],
    [false, `node -p <code>, handed ${s} and the words`, M, node, ['-p', code, at(M, s), ...RUN]],
    [false, `node -pe <code>, handed ${s} and the words`, M, node, ['-pe', code, at(M, s), ...RUN]],
    [false, `node --print=<code>, handed ${s} and the words`, M, node, [`--print=${code}`, at(M, s), ...RUN]],
    [false, `node - (a script on stdin), handed ${s} and the words`, M, node, ['-', at(M, s), ...RUN]],
    [false, `node -C ${s} (its value), running ./recurring`, M, node, ['-C', at(M, s), ...RUN]],
    [false, `node --conditions ${s} (its value), running ./recurring`, M, node, ['--conditions', at(M, s), ...RUN]],
    [false, `node --run=stay, handed ${s} and the words (a package script)`, M, node, ['--run=stay', at(M, s), ...RUN], null, NO_RUN],
    [false, `node ${s} running another command, the words after it`, M, node, [at(M, s), 'dashboard', ...RUN]],
    [false, `node ${s} running a draft`, M, node, [at(M, s), ...RUN, '--draft', 'x']],
  ];
  const cases = [
    ...['devteam.mjs', 'cli.mjs'].flatMap((s) => [...real(s), ...fake(s)]),
    [true, "node running main's install from before the kit update", M, node, [old, ...RUN]],
    [false, "a timeout wrapper around node running main's install from before the kit update", M, 'timeout', ['60', node, old, ...RUN]],
  ];
  // [the runner?, what, the asker's process.execPath, the command line before the script]: asked about with
  // no process behind them. Off Linux processInfo splits ps's line on spaces, so a node whose path has one
  // (fnm's on macOS) comes in pieces
  const spaced = '/Users/x/Library/Application Support/fnm/node-versions/v22.23.4/installation/bin/node';
  const odd = '/opt/node/bin/node-v22.23.4-linux-x64';
  const lines = [
    [true, 'the node the kit runs on, its path split at a space', spaced, spaced.split(' ')],
    [true, 'the node the kit runs on, under a name of its own', odd, [odd]],
    [true, 'the node the kit runs on, a space in its path and a name of its own, whole as Linux gives it', '/opt/my tools/node22', ['/opt/my tools/node22']],
    [true, 'node22, the node the kit runs on', '/usr/bin/node22', ['/usr/bin/node22']],
    [false, 'a timeout wrapper around a node whose path has a space', spaced, ['timeout', '60', ...spaced.split(' ')]],
    [false, "another program, named as the first word of node's path, running another script", spaced, [spaced.split(' ')[0], 'x.mjs']],
    [false, 'node --no-print (it evaluates the next argument and exits at once)', node, [node, '--no-print']],
    [false, 'node -- --no-deprecation (-- ends the options, so node runs a file of that name)', node, [node, '--', '--no-deprecation']],
    [false, 'nodemon', node, ['/usr/bin/nodemon']],
    [false, 'node-gyp', node, ['/usr/bin/node-gyp']],
    [false, 'ts-node', node, ['/usr/bin/ts-node']],
  ];
  const kids = [];
  try {
    for (const [want, what, execPath, before] of lines) {
      await t.test(`${what}, by its command line: ${want ? 'the runner' : 'not the runner'}`, () => {
        shim.execPath = execPath;
        try {
          for (const s of ['devteam.mjs', 'cli.mjs']) {
            made.set(-1, [...before, at(M, s), ...RUN]);
            assert.deepEqual(askers.map(([k, lock]) => [k, lock.isRunner(-1)]), askers.map(([k]) => [k, want]), `${what}, then ${s} and the words: ${want ? 'the runner' : 'not the runner'}`);
          }
        } finally { shim.execPath = process.execPath; }
      });
    }
    for (const [want, what, cwd, prog, args, ask, skipped] of cases) {
      await t.test(what, { skip: skipped ?? false }, async () => {
        // its own process group, so the whole of it is stopped after (timeout's child too)
        const p = spawn(prog.prog ?? prog, args, { cwd, detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH, HOME }, ...(prog.argv0 ? { argv0: prog.argv0 } : {}) });
        kids.push(p);
        // a program that can't be started emits error and never exit
        let refused = null;
        const gone = new Promise((r) => { p.on('exit', r); p.on('error', (e) => { refused ??= e; r(); }); });
        // a wait on this process that ends at once, with the reason, when it could not be started (EAGAIN on a full box)
        const wait = (f, say) => until(() => { if (refused) throw new Error(`${what}: could not start: ${refused.message}`, { cause: refused }); return f(); }, `${what}: ${say}`);
        const ends = (a, tail) => a.length > tail.length && a.slice(-tail.length).join('\0') === tail.join('\0');
        try {
          await wait(() => ends(cmdline(p.pid) ?? [], args), 'up');
          let pid = p.pid;
          // the child's whole command line: between its fork and its exec it is still timeout's
          if (ask === 'child') pid = await wait(() => childrenOf(p.pid).find((c) => (cmdline(c) ?? []).join('\0') === args.slice(1).join('\0')), 'the child up');
          // each asker: what isRunner says, and whether a takeover of a stale lock naming this pid kills it
          // (signalled for real only by the last); one assertion over all three
          const got = {}, wanted = {};
          target = pid;
          askers.forEach(([k, lock], n) => {
            const runner = lock.isRunner(pid);
            kills.length = 0;
            live = n === askers.length - 1;
            lock.cleanup({ pid, start: '2026-01-01T00:00:00.000Z', budget_s: 60, checks: [], current: null }, {});
            live = false;
            got[k] = { runner, killed: kills.some(([x, sig]) => x === pid && sig === 'SIGKILL') };
            wanted[k] = { runner: want, killed: want };
          });
          assert.deepEqual(got, wanted, `${what}: ${want ? 'the runner, and the takeover kills it' : 'not the runner, and the takeover leaves it running'}`);
          // killed: the process (and a timeout wrapper above it) ends; else it is still up
          if (want) await until(() => !running(p), `${what}: stopped`);
          else assert.ok(running(p) && alive(pid), `${what}: still running after the takeover`);
        } finally {
          target = 0;
          stopGroup(p);
          await gone;
        }
      });
    }
  } finally {
    for (const p of kids) stopGroup(p);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
