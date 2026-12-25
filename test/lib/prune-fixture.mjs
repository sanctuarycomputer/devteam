// machine prune's tests' processes: each started here, signalled only by its exact pid. A fake program is
// node under another name (argv0 and comm), never sleep: where coreutils is one binary for every tool
// (Ubuntu 26.04's), sleep run under another name exits at once.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, write } from './kit.mjs';
import { runNode } from './cli.mjs';
import { cliRead } from './cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const linux = process.platform === 'linux' && fs.existsSync('/proc/self/stat') && typeof process.getuid === 'function';
export const key = (dir) => dir.replace(/[^a-zA-Z0-9]/g, '-');
// p and everything under it, last touched days ago (an entry that vanishes meanwhile, like a lock git
// drops, is skipped)
export const age = (p, days) => { const t = new Date(Date.now() - days * 86400000); const walk = (q) => { let st; try { st = fs.lstatSync(q); } catch (e) { if (e.code === 'ENOENT') return; throw e; } if (st.isDirectory()) for (const n of fs.readdirSync(q)) walk(path.join(q, n)); try { fs.lutimesSync(q, t, t); } catch (e) { if (e.code !== 'ENOENT') throw e; } }; walk(p); };
export const of = (r, cls) => r.findings.filter((f) => f.class === cls);
export const where = (r, cls) => of(r, cls).map((f) => f.where).sort();

// a session's folder name; a yarn one-run folder's, by n
export const sid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
export const yarn = (n) => `yarn--${1765000000000 + n}-0.${n}`;

export const IDLE = ['-e', 'setInterval(() => {}, 1000)'];
// an idle node under any argv0, for a shell's exec -a
export const IDLE_SH = `-e 'setInterval(() => {}, 1000)'`;
export const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const stat = (pid) => { try { const t = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); const r = t.slice(t.lastIndexOf(')') + 2).split(' '); return { state: r[0], ppid: Number(r[1]) }; } catch { return null; } };
export const alive = (pid) => { const st = stat(pid); if (st) return st.state !== 'Z'; if (process.platform === 'linux') return false; try { process.kill(pid, 0); return true; } catch { return false; } };
export const waitGone = (pid) => { for (let i = 0; i < 200 && alive(pid); i++) pause(50); return !alive(pid); };
const pids = () => { try { return fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number); } catch { return []; } };
export const childOf = (ppid) => pids().find((p) => stat(p)?.ppid === ppid);
export const waitChild = (ppid) => { let kid; for (let i = 0; i < 400 && !kid; i++) { kid = childOf(ppid); if (!kid) pause(25); } return kid; };
// cmd, its shell gone at once (re-parented), working in cwd, its output to out: its pid. Only a simple
// command goes to the background, so $! is the command's own pid, not a subshell's.
export function detached(cwd, cmd, args = [], { out = '/dev/null', env } = {}) {
  fs.mkdirSync(cwd, { recursive: true });
  const pid = Number(execFileSync('sh', ['-c', 'o=$1; shift; "$@" >"$o" 2>/dev/null </dev/null & echo $!', 'sh', out, cmd, ...args], { cwd, encoding: 'utf8', ...(env ? { env } : {}) }).trim());
  // exec'd, not still the shell's copy of itself
  for (let i = 0; i < 400; i++) { let a = ''; try { a = cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8'); } catch { break; } if (!a.includes('shift; "$@"')) break; pause(10); }
  return pid;
}
// cmd as the child of a shell that stays: [the shell's pid, cmd's]
export function parented(cwd, cmd, args = [], opts = {}) {
  const sh = detached(cwd, 'sh', ['-c', '"$@"; true', 'sh', cmd, ...args], opts);
  return [sh, waitChild(sh)];
}
// Ends every process this test started: the pids it names, what they started, and any other working in
// base (the fixture's own folder), each by its exact pid.
export function endAll(base, spawned) {
  const all = new Set(spawned.filter((p) => Number.isInteger(p) && p > 1));
  const ours = [base, (() => { try { return fs.realpathSync(base); } catch { return base; } })()];
  for (const p of pids()) {
    if (p === process.pid || p === process.ppid) continue;
    try { const cwd = fs.readlinkSync(`/proc/${p}/cwd`); if (ours.some((b) => cwd === b || cwd.startsWith(`${b}/`))) all.add(p); } catch {}
  }
  for (let more = true; more;) { more = false; for (const p of pids()) { const pp = stat(p)?.ppid; if (pp && all.has(pp) && !all.has(p)) { all.add(p); more = true; } } }
  all.delete(process.pid);
  for (const p of all) { try { process.kill(p, 'SIGKILL'); } catch {} }
}
// A fleet's fixture as the only project of a machine of its own: home, temp and hub port. The survey sees,
// and the kit signals, only the processes started here (DEVTEAM_PRUNE_SCAN_PIDS, _SIGNAL_PIDS).
export function pruneFixture(name) {
  const F = fleetFixture(`prune-${name}`, { home: true });
  const { old, g, base, home } = F;
  const port = String(47200 + Math.floor(Math.random() * 600));
  const tmp = path.join(base, 'tmp');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  // a tmux folder of its own that no server listens in: tmux answers "no server", never the box's
  fs.mkdirSync(path.join(base, 'dt-tmux-none'), { recursive: true, mode: 0o700 });
  const spawned = [];
  const env = (extra = {}) => ({ ...F.env({}), HOME: home, TMPDIR: tmp, TMUX_TMPDIR: path.join(base, 'dt-tmux-none'), PATH: `${bin}:${process.env.PATH}`, DEVTEAM_HUB_PORT: port, DEVTEAM_TEST: '1', DEVTEAM_PRUNE_MIN_AGE_S: '0', DEVTEAM_PRUNE_GRACE_MS: '400', DEVTEAM_PRUNE_SAMPLE_MS: '0', DEVTEAM_PRUNE_SIGNAL_PIDS: spawned.join(','), DEVTEAM_PRUNE_SCAN_PIDS: spawned.join(','), DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: undefined, DEVTEAM_PREVIEWS: undefined, ...extra });
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const run = (args, extra = {}, cwd = old) => { const e = env(extra); for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]; const r = runNode(DT, args, { cwd, env: e }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
  const prune = (args = [], extra = {}) => { const r = run(['machine', 'prune', '--json', ...args], extra, base); assert.equal(r.status, 0, `machine prune ${args.join(' ')}: ${r.err || r.out}`); return json(r.out); };
  const ok = (cwd, args, role = {}) => { const r = run(args, role, cwd); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  // the project is recorded on this machine, as its dashboard records it
  write(path.join(home, '.devteam', `repos-${port}`, 'a.json'), JSON.stringify({ root: fs.realpathSync(old), at: new Date().toISOString() }));
  const commit = (wt, file, msg) => { write(path.join(wt, file), `${msg}\n`); g(['add', '-A'], wt); g(['commit', '-qm', msg], wt); };
  const ticket = (n, { merge = true, done = true } = {}) => {
    const id = `ch-${n}-t`;
    ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the prune check passes in CI'] })], SUP);
    const wt = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], old);
    const W = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id };
    ok(wt, ['phase', 'build'], W);
    commit(wt, `ch/${id}.txt`, `${id}: work`);
    g(['push', '-q', 'origin', `ticket/${id}`], wt);
    if (merge) { g(['merge', '-q', '--no-ff', '-m', `Merge ticket/${id}`, `ticket/${id}`], old); g(['push', '-q', 'origin', 'main'], old); }
    if (done) ok(wt, ['phase', 'done'], W);
    return { id, wt };
  };
  const scratch = (dir) => path.join(tmp, `claude-${process.getuid()}`, key(dir));
  const start = (cwd, cmd, args, opts) => { const pid = detached(cwd, cmd, args, opts); spawned.push(pid); return pid; };
  // a process of ours, re-parented to pid 1 (its shell exits at once), working in cwd: its pid
  const orphan = (cwd, prog = process.execPath, opts = {}) => start(cwd, prog, IDLE, opts);
  // one whose parent (a shell, itself detached) stays alive: [shell pid, its child's pid]
  const withParent = (cwd, prog, opts = {}) => { const [sh, kid] = parented(cwd, prog, opts.args ?? IDLE, opts); spawned.push(sh, kid); assert.ok(kid, 'the shell started its child'); return [sh, kid]; };
  // a claude: node's own file under that name (a link to the file, so /proc/<pid>/exe says claude too)
  const claude = path.join(base, 'fake', 'claude');
  fs.mkdirSync(path.dirname(claude), { recursive: true });
  try { fs.linkSync(fs.realpathSync(process.execPath), claude); } catch { fs.copyFileSync(process.execPath, claude); fs.chmodSync(claude, 0o755); }
  // one of a root's settings, committed and on main
  const setting = (root, k, v) => {
    const f = path.join(root, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, f, 'utf8');
    const now = was.replace('"gates": {}', `"gates": {}, ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    assert.notEqual(now, was, 'the settings have a gates key');
    fs.writeFileSync(f, now); g(['commit', '-qam', `set ${k}`], root); g(['push', '-q', 'origin', 'HEAD:main'], root);
  };
  // a process the kit's test run `run` (a dtr-XXXXXX folder in temp) started and left: in its folder, or in cwd
  const leak = (run, { cwd = path.join(run, 'work'), args = IDLE, prog = process.execPath, gone = true, ...opts } = {}) => { const pid = start(cwd, prog, args, { env: { ...process.env, TMPDIR: run, DEVTEAM_TEST_SHARED_TMP: tmp }, ...opts }); if (gone) fs.rmSync(run, { recursive: true, force: true }); return pid; };
  const quarantine = path.join(fs.realpathSync(home), '.devteam', 'prune-quarantine');
  const manifest = () => { try { return cliRead(fs.readFileSync, fs, path.join(quarantine, 'manifest.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch { return []; } };
  const script = (file, body) => { write(file, `#!/bin/sh\n${body}\n`); fs.chmodSync(file, 0o755); return file; };
  const done = () => { endAll(base, spawned); F.done(); };
  const stateFile = path.join(home, '.devteam', `prune-${port}.json`), logFile = path.join(home, '.devteam', `prune-${port}.log`);
  return { ...F, port, tmp, bin, env, run, prune, ok, ticket, scratch, start, orphan, parented: withParent, claude, setting, script, leak, quarantine, manifest, spawned, commit, done, stateFile, logFile };
}
// a transcript as Claude Code writes one: [{ user: words } | { usage, id }] lines
export function transcript(file, lines) {
  write(file, lines.map((l) => JSON.stringify(l.user !== undefined
    ? { type: 'user', timestamp: l.at ?? new Date().toISOString(), message: { role: 'user', content: l.user } }
    : l.tool ? { type: 'user', timestamp: new Date().toISOString(), message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } }
      : { type: 'assistant', timestamp: new Date().toISOString(), message: { id: l.id, usage: l.usage } })).join('\n') + '\n');
}
