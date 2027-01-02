// Each session's record holds the process its agent runs in, never a launcher's, for sessionBounds
// (kit-2279): agentHook (responder.mjs) puts a session-start hook in an agent's start, the hook runs
// agent-here, and agentRecord (sessions.mjs) keeps and reads the record. Stand-in agents behind a
// launcher that stays, started by the kit's own commands in real terminals. That the real Claude Code
// and Codex run such a hook themselves, so its $PPID is the agent, was recorded for the ticket.
// Run: node --test test/agent-pid-from-launch.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, fixture, OFF, STUB_SHELL } from './lib/recovery-fixture.mjs';
import * as sessions from '../docs/devteam/scripts/lib/sessions.mjs';
import { HARNESSES } from '../docs/devteam/scripts/lib/harness.mjs';
import { sessionBounds } from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const agentRecord = { live: (run, procs = table()) => { assert.ok(sessions.agentRecord, 'lib/sessions.mjs has no agentRecord'); return sessions.agentRecord.live(run, procs); } };

const linux = process.platform === 'linux';
const canRun = linux && hasTmux;
const BIN = path.dirname(STUB_SHELL);
const SEEN = path.join(BIN, 'seen.jsonl');
const seen = () => (fs.existsSync(SEEN) ? fs.readFileSync(SEEN, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const statOf = (pid) => { try { const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); const f = t.slice(t.lastIndexOf(')') + 2).split(' '); return { ppid: Number(f[1]), start: f[19] }; } catch { return null; } };
// a number, as the hub's table has it
const startOf = (pid) => Number(statOf(pid)?.start) || null;
const gone = (pid) => until(() => startOf(pid) === null || /^\d+ \(.*\) Z/s.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')), `${pid} to end`);
const started = [];
// nothing of this file's outlives it: what it started is ended, and a stand-in it didn't know of fails it
const standIns = () => fs.readdirSync('/proc').filter((p) => { try { return /^\d+$/.test(p) && fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0')[1] === AGENT; } catch { return false; } }).map(Number);
after(async () => {
  if (!linux) return;
  for (const { pid, start } of started) if (startOf(pid) === start) try { process.kill(pid, 'SIGKILL'); } catch {}
  for (let n = 0; n < 50 && standIns().length; n++) await new Promise((r) => setTimeout(r, 100));
  const left = standIns();
  for (const p of left) try { process.kill(p, 'SIGKILL'); } catch {}
  assert.deepEqual(left, [], 'no stand-in outlives the test');
});

// The stand-in: says who it is, runs the session-start hook it was given through a shell of its own
// with CLAUDE_PID as Claude Code sets it, and lives on. SIGUSR1: it starts a job. SIGUSR2: it starts
// itself again under itself. SIGALRM: a script of its own starts an agent, as claude -p in a loop would,
// or, with the file exact there, by the session's own whole command.
const AGENT = path.join(BIN, 'agent.cjs');
write(AGENT, `const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const args = process.argv.slice(3), which = process.argv[2];
const say = (o) => fs.appendFileSync(${JSON.stringify(SEEN)}, JSON.stringify({ which, pid: process.pid, ppid: process.ppid, cwd: process.cwd(), ...o }) + '\\n');
const hookOf = () => {
  if (which === 'claude') { const i = args.indexOf('--settings'); return i < 0 ? null : JSON.parse(fs.readFileSync(args[i + 1], 'utf8')).hooks.SessionStart?.[0].hooks[0].command; }
  const c = args.find((a) => a.startsWith('hooks.SessionStart='));
  const command = c && JSON.parse(/command=("(?:[^"\\\\]|\\\\.)*")/.exec(c)[1]);
  return command ? { command, hash: 'sha256:' + crypto.createHash('sha256').update(command).digest('hex') } : null;
};
if (args[0] === 'app-server') {
  // Codex's: it answers while its input is open, and ends with it. codex-loud's answer comes in two parts,
  // cut inside a letter; the second is from a process of its own, which no signal to it reaches and which goes on
  // talking for a while.
  // codex-hung says nothing and stays with its input closed, half a minute at most.
  if (which === 'codex-hung') return void setTimeout(() => {}, 30000);
  if (which === 'codex-loud') {
    const h = hookOf(), a = Buffer.from(JSON.stringify({ id: 2, result: { data: [{ hooks: [{ key: 'k:é', source: 'sessionFlags', command: h.command, currentHash: h.hash }] }] } }) + '\\n'), cut = a.indexOf('é') + 1;
    fs.writeSync(1, a.subarray(0, cut));
    return void cp.spawn(process.execPath, ['-e', 'process.stdout.on("error",()=>process.exit());process.stdout.write(Buffer.from(process.argv[1],"hex"));let n=0;const i=setInterval(()=>{console.log(JSON.stringify({method:"x/y"}));if(++n===100)clearInterval(i)},10)', a.subarray(cut).toString('hex')], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] });
  }
  let b = '';
  process.stdin.on('end', () => process.exit(0));
  process.stdin.on('data', (d) => { b += d; if (b.includes('hooks/list')) { b = ''; const h = hookOf(); setTimeout(() => console.log(JSON.stringify({ id: 2, result: { data: [{ hooks: h ? [{ key: 'k:0', source: 'sessionFlags', command: h.command, currentHash: h.hash }] : [] }] } })), 50); } });
} else {
  let hook = hookOf();
  // a hook it isn't told to trust is not run
  if (which === 'codex' && hook) hook = args.includes('hooks.state={"k:0"={trusted_hash="' + hook.hash + '"}}') ? hook.command : null;
  const env = { ...process.env, ...(which === 'claude' ? { CLAUDE_PID: String(process.pid) } : {}) };
  // its report is lost, or still to come
  const lost = process.env.STANDIN_CHILD && fs.existsSync(path.join(${JSON.stringify(BIN)}, 'lose'));
  const done = () => say({ hook: !!hook, child: !!process.env.STANDIN_CHILD });
  if (hook && !lost) cp.spawn('/bin/sh', ['-c', hook], { env, stdio: ['pipe', 'pipe', 'pipe'] }).on('close', done); else done();
  process.on('SIGUSR1', () => { const j = cp.spawn('/bin/sleep', ['600']); say({ job: j.pid }); });
  process.on('SIGUSR2', () => cp.spawn(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, STANDIN_CHILD: '1' } }));
  process.on('SIGALRM', () => cp.spawn('/bin/sh', ['-c', process.execPath + ' ' + process.argv[1] + ' claude' + (fs.existsSync(${JSON.stringify(path.join(BIN, 'exact'))}) ? args.map((a) => " '" + a.replaceAll("'", "'\\\\''") + "'").join('') : '') + '; :'], { stdio: 'inherit', env: { ...process.env, STANDIN_CHILD: '1' } }));
  setInterval(() => {}, 1000);
}
`);
// the launcher each agent is started by, which stays: a shim that starts the real one as its child
for (const name of ['claude', 'codex']) { write(path.join(BIN, name), `#!/bin/sh\n${process.execPath} ${AGENT} ${name} "$@"\nexit $?\n`); fs.chmodSync(path.join(BIN, name), 0o755); }

const runOf = (F) => path.join(F.root, 'docs/devteam/run');
const files = (F) => { try { return fs.readdirSync(path.join(runOf(F), 'agent/pids')).sort(); } catch { return []; } };
// what f starts: the agent it brings up, once its hook has ended
async function agentOf(f, what) {
  const n = seen().length;
  const said = f();
  await until(() => seen().slice(n).some((s) => 'hook' in s), `${what}: ${said ?? ''}`);
  const a = seen().slice(n).find((s) => 'hook' in s);
  const me = { ...a, start: startOf(a.pid) };
  started.push(me);
  return me;
}
const signal = async (a, sig, key) => { const n = seen().length; process.kill(a.pid, sig); await until(() => seen().slice(n).some((s) => key in s), `${key} after ${sig}`); const s = seen().slice(n).find((x) => key in x); const pid = key === 'job' ? s.job : s.pid; started.push({ pid, start: startOf(pid) }); return { ...s, pid, start: startOf(pid) }; };
const resume = (F, id) => () => { const r = F.run(['worker', id, '--resume'], OFF); return r.stdout + r.stderr; };
// the machine's processes, as the hub would read them
function table() {
  return fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).flatMap((p) => {
    const s = statOf(p);
    if (!s) return [];
    let words = null, env = null;
    try { words = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0').filter(Boolean); env = sessionBounds.env(fs.readFileSync(`/proc/${p}/environ`, 'utf8')); } catch {}
    return [{ pid: Number(p), ppid: s.ppid, start: Number(s.start), words, env, cwd: null, memory: 1 }];
  });
}
// one look: who is what, from one table; before: the look before it
function bounds(F, before) {
  const procs = table(), agents = agentRecord.live(runOf(F), procs);
  const owners = sessionBounds.owner(procs, { roots: [{ root: fs.realpathSync(F.root), name: path.basename(F.root) }], agents, before: before?.owners });
  const sessions = [...sessionBounds.sessions(procs, owners).values()];
  // whose: the session a process is in, and whether it is that session's agent; known: a session's agents
  return { owners, agents, whose: (pid) => { const e = owners.get(pid); return [e?.name, !!e?.agent]; }, session: (name) => sessions.find((s) => s.name === name), known: (name) => sessions.find((s) => s.name === name)?.agents.slice().sort() };
}
const sorted = (...list) => list.sort();
const isAgent = (F, name, a) => assert.deepEqual(agentRecord.live(runOf(F)).filter((r) => r.name === name), [{ name, pid: a.pid, start: a.start }]);

test('an agent the kit has no hook for: no record, and sessionBounds knows no agent for its session', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apown', { resume: `${process.execPath} ${AGENT} own` });
  try {
    F.worker('demo-05-a');
    const a = await agentOf(resume(F, 'demo-05-a'), 'the owner\'s own agent');
    const job = await signal(a, 'SIGUSR1', 'job');
    assert.deepEqual(agentRecord.live(runOf(F)), []);
    const B = bounds(F);
    assert.deepEqual(B.known('demo-05-a'), []);
    for (const p of [a.pid, job.pid]) assert.deepEqual(B.whose(p), ['demo-05-a', false]);
    assert.ok(B.session('demo-05-a').processes >= 2, 'it is counted all the same');
  } finally { F.done(); }
});

test('agent-here records nothing for a process it can\'t show to be the agent', { skip: linux ? false : 'no /proc' }, () => {
  const F = fixture('aprefuse');
  const other = spawn('sleep', ['60']);
  try {
    // setsid: this test may have a terminal of its own
    const here = (args, extra) => spawnSync('setsid', ['-w', process.execPath, '-e', `const r = require('child_process').spawnSync('/bin/sh', ['-c', '"$@"; exit $?', 'sh', process.execPath, ...${JSON.stringify([path.join(F.root, 'docs/devteam/scripts/devteam.mjs'), 'agent-here', ...args])}.map((a) => a.replace('SELF', process.pid).replace('ABOVE', process.ppid))], { encoding: 'utf8' }); process.stderr.write(r.stderr); process.exitCode = r.status;`], { cwd: F.root, env: F.env(extra), encoding: 'utf8' });
    for (const [args, extra, why] of [
      [['x-1', '--pid', ''], {}, /not a process id/],
      [['x-1', '--pid', '1'], {}, /not a process id/],
      [['x-1', '--pid', '4194999'], {}, /its start time could not be read/],
      [['x-1', '--pid', String(other.pid)], {}, /it did not start this command/],
      [['x-1', '--pid', 'ABOVE'], {}, /it did not start this command/],
      [['x-1', '--pid', 'SELF'], { CLAUDE_PID: String(other.pid) }, /Claude Code names another process/],
      [['x-1', '--pid', 'SELF'], { CLAUDE_PID: '' }, /it has no terminal/],
    ]) {
      const r = here(args, extra);
      assert.equal(r.status, 1, args.join(' '));
      assert.match(r.stderr, why);
      assert.deepEqual(files(F), []);
    }
  } finally { other.kill('SIGKILL'); F.done(); }
});

test('a record whose process has ended, or whose id is another process\'s by now, gives nothing', { skip: linux ? false : 'no /proc' }, () => {
  const run = fs.mkdtempSync(path.join(BIN, 'run-'));
  assert.deepEqual(agentRecord.live(run), [], 'no folder');
  const start = startOf(process.pid);
  for (const f of [`reused.${process.pid}.${Number(start) - 1}`, `ended.4194999.${start}`, `half.${process.pid}`, `x y.${process.pid}.${start}`, 'junk']) write(path.join(run, 'agent/pids', f), '');
  assert.deepEqual(agentRecord.live(run), []);
  write(path.join(run, 'agent/pids', `mine.${process.pid}.${start}`), '');
  assert.deepEqual(agentRecord.live(run), [{ name: 'mine', pid: process.pid, start }]);
});

test('agent-here records nothing under a wrong session name, and one file however often a session reports', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apname');
  try {
    F.ensureSession();
    const said = path.join(F.base, 'said'), go = path.join(F.base, 'name.sh');
    const here = (n) => `'${process.execPath}' '${path.join(F.root, 'docs/devteam/scripts/devteam.mjs')}' agent-here '${n}' --pid "$p" >/dev/null 2>&1; echo "exit $?" >> '${said}'`;
    // each from a shell of its own, as a hook is; the last from a shell further down, of which it is no parent
    const hook = path.join(F.base, 'hook.sh');
    write(hook, ['p=$PPID', ...['', 'x y', 'x.y', '../x', 'x-1', 'x-1'].map(here), `export p; sh -c '${here('x-2').replaceAll("'", "'\\''")}'`].join('\n'));
    write(go, [`sh ${hook}`, `echo "end $$" >> '${said}'`, 'sleep 60'].join('\n'));
    execFileSync('tmux', ['new-window', '-d', '-t', `=${F.session}:`, '-n', 'name', '-c', F.root, `exec env -u CLAUDE_PID DEVTEAM_HOME='${fs.realpathSync(F.root)}' sh ${go}`]);
    const text = () => (fs.existsSync(said) ? fs.readFileSync(said, 'utf8') : '');
    await until(() => /^end \d+$/m.test(text()), 'every name tried');
    const pid = Number(/^end (\d+)$/m.exec(text())[1]);
    assert.deepEqual(text().match(/^exit \d+$/gm), ['exit 1', 'exit 1', 'exit 1', 'exit 1', 'exit 0', 'exit 0', 'exit 1']);
    assert.deepEqual(files(F), [`x-1.${pid}.${startOf(pid)}`]);
  } finally { F.done(); }
});

test('a worker on Claude Code: the agent\'s own process, not the launcher\'s; given again after a restart', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apworker', { resume: CLAUDE_RESUME });
  try {
    F.worker('demo-01-a');
    const a = await agentOf(resume(F, 'demo-01-a'), 'the worker');
    assert.ok(a.hook, 'its start has the hook');
    isAgent(F, 'demo-01-a', a);
    const fleet = F.run(['fleet', 'status', '--json', '--no-fetch'], OFF);
    assert.deepEqual(JSON.parse(fleet.stdout).blockers.filter((b) => b.includes('files in run/')), [], 'its record is a file the kit knows');
    const job = await signal(a, 'SIGUSR1', 'job');
    const B = bounds(F);
    assert.deepEqual(B.known('demo-01-a'), [a.pid], 'the agent, and neither its launcher nor what it starts');
    for (const [p, agent] of [[a.pid, true], [a.ppid, false], [job.pid, false]]) assert.deepEqual(B.whose(p), ['demo-01-a', agent]);
    // it ends, and is resumed in the same window
    process.kill(a.pid, 'SIGTERM');
    await gone(a.pid);
    assert.deepEqual(agentRecord.live(runOf(F)), [], 'an agent that has ended is given no more');
    const b = await agentOf(resume(F, 'demo-01-a'), 'the resumed worker');
    assert.notEqual(b.pid, a.pid);
    isAgent(F, 'demo-01-a', b);
    assert.deepEqual(files(F), [`demo-01-a.${b.pid}.${b.start}`], 'and its file is tidied');
  } finally { F.done(); }
});

test('an agent that starts itself again under itself is given both times', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apagain', { resume: CLAUDE_RESUME });
  try {
    F.worker('demo-02-a');
    const a = await agentOf(resume(F, 'demo-02-a'), 'the worker');
    const b = await signal(a, 'SIGUSR2', 'hook');
    assert.ok(b.child);
    const got = agentRecord.live(runOf(F));
    assert.deepEqual(got.map((r) => r.pid).sort(), [a.pid, b.pid].sort());
    assert.deepEqual(bounds(F).known('demo-02-a'), sorted(a.pid, b.pid));
  } finally { F.done(); }
});

test('the same with its report lost or still to come: it is given all the same, and what it starts is not', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('aplost', { resume: CLAUDE_RESUME });
  try {
    F.worker('demo-06-a');
    const a = await agentOf(resume(F, 'demo-06-a'), 'the worker');
    const one = bounds(F);
    assert.deepEqual(one.agents.map((r) => r.pid), [a.pid]);
    write(path.join(BIN, 'lose'), '');
    const b = await signal(a, 'SIGUSR2', 'hook');
    const job = await signal(b, 'SIGUSR1', 'job');
    assert.deepEqual(files(F), [`demo-06-a.${a.pid}.${a.start}`], 'only the first is recorded');
    // the look before it knew the first alone
    const two = bounds(F, one);
    assert.deepEqual(two.agents, [{ name: 'demo-06-a', pid: a.pid, start: a.start }, { name: 'demo-06-a', pid: b.pid, start: b.start }]);
    assert.deepEqual(two.known('demo-06-a'), sorted(a.pid, b.pid));
    assert.deepEqual(two.whose(job.pid), ['demo-06-a', false]);
  } finally { fs.rmSync(path.join(BIN, 'lose'), { force: true }); F.done(); }
});

test('an agent that a job starts is never given; one started by the session\'s exact command is', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apnested', { resume: CLAUDE_RESUME });
  try {
    F.worker('demo-07-a');
    const a = await agentOf(resume(F, 'demo-07-a'), 'the worker');
    const one = bounds(F);
    const c = await signal(a, 'SIGALRM', 'hook');
    assert.equal(c.hook, false, 'it has no hook of the kit\'s');
    const two = bounds(F, one);
    assert.deepEqual(two.agents, [{ name: 'demo-07-a', pid: a.pid, start: a.start }]);
    assert.deepEqual(two.known('demo-07-a'), [a.pid]);
    for (const p of [c.ppid, c.pid]) assert.deepEqual(two.whose(p), ['demo-07-a', false], 'the script and its agent');
    // it can't be told from an agent that started itself again: given; what it starts is not
    write(path.join(BIN, 'exact'), '');
    const d = await signal(a, 'SIGALRM', 'hook');
    assert.equal(d.hook, true);
    const job = await signal(d, 'SIGUSR1', 'job');
    const three = bounds(F, two);
    assert.deepEqual(three.agents.map((r) => r.pid).sort(), [a.pid, d.pid].sort());
    assert.deepEqual(three.known('demo-07-a'), sorted(a.pid, d.pid));
    for (const p of [c.ppid, c.pid, job.pid]) assert.deepEqual(three.whose(p), ['demo-07-a', false]);
  } finally { fs.rmSync(path.join(BIN, 'exact'), { force: true }); F.done(); }
});

test('a supervisor started in a plain terminal: its own process', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apsup', { resume: CLAUDE_RESUME });
  try {
    F.ensureSession();
    // a terminal that isn't tmux's, as far as the kit can tell
    const dt = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    const env = F.env({ ...OFF, DEVTEAM_ROLE: '', DEVTEAM_MACHINE_EPOCH: 'boot2', SHELL: '/bin/sh', PATH: `${BIN}:${process.env.PATH}` });
    const go = path.join(F.base, 'terminal.cjs');
    write(go, `const env = ${JSON.stringify(env)}; for (const k of ['TMUX', 'TMUX_PANE']) delete env[k]; require('child_process').spawnSync(process.execPath, [${JSON.stringify(dt)}, 'recover', '--force', '--here', '--fresh'], { cwd: ${JSON.stringify(F.root)}, env, stdio: 'inherit' });`);
    const sf = path.join(F.root, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"project":', '"agent_command": "claude",\n  "project":'));
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'agent'], { cwd: F.root });
    const a = await agentOf(() => { execFileSync('tmux', ['new-window', '-d', '-t', `=${F.session}:`, '-n', 'terminal', `${process.execPath} ${go}`]); }, 'the supervisor');
    isAgent(F, 'supervisor', a);
  } finally { F.done(); }
});

test('the hook says nothing and never fails, where nothing can be recorded and where the kit is gone', { skip: linux ? false : 'no /proc' }, () => {
  const F = fixture('apsilent');
  try {
    const policy = F.run(['supervisor-policy'], OFF).stdout.trim().split('\n').at(-1);
    const { command } = JSON.parse(fs.readFileSync(policy, 'utf8')).hooks.SessionStart[0].hooks[0];
    const dt = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    assert.ok(command.includes(dt), 'it runs the main checkout\'s kit');
    const kit = (f, t) => { write(path.join(F.base, f), t); return command.replace(dt, path.join(F.base, f)); };
    for (const [c, what] of [[command, 'no terminal'], [command.replace(dt, path.join(F.base, 'none.mjs')), 'no kit'], [kit('older.mjs', "console.log('unknown command'); console.error('unknown command'); process.exit(1);"), 'a kit without the command'], [kit('broken.mjs', 'const = ;'), 'a kit that is broken']]) {
      const r = spawnSync('setsid', ['-w', '/bin/sh', '-c', c], { cwd: F.root, env: F.env(), encoding: 'utf8' });
      assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', ''], what);
    }
    assert.deepEqual(files(F), []);
  } finally { F.done(); }
});

// a start as kit-2106 types it: the table's arguments, in a pane, through the launcher. A test run from inside
// Claude Code has its CLAUDE_PID, and so the pane; the kit's own launches take it off
const inPane = (F, name, args) => () => { F.ensureSession(); const go = path.join(F.base, `${name}.sh`); write(go, [path.join(BIN, 'codex'), ...args].map((w) => `'${w.replaceAll("'", "'\\''")}'`).join(' ')); execFileSync('tmux', ['new-window', '-d', '-t', `=${F.session}:`, '-n', name, '-c', F.root, `env -u CLAUDE_PID DEVTEAM_HOME='${fs.realpathSync(F.root)}' DEVTEAM_ROLE=worker DEVTEAM_TICKET=${name} sh ${go}`]); };
// asked in a kit that has started, as a launch asks it
const hookAsk = (F, bin) => {
  const at = (f) => JSON.stringify(path.join(F.root, 'docs/devteam/scripts', f));
  return ['--input-type=module', '-e', `process.argv[1] = ${at('cli.mjs')}; await (await import(${at('lib/state.mjs')})).init(); const { agentHook } = { ...await import(${at('lib/responder.mjs')}) }; console.log('\\nHOOK ' + JSON.stringify(!agentHook ? 'no agentHook' : agentHook.codex('demo-03-a', ${JSON.stringify(bin)}, ${JSON.stringify(F.root)})));`];
};
const codexHook = (F, bin) => {
  const r = spawnSync(process.execPath, hookAsk(F, bin), { cwd: F.root, env: F.env(), encoding: 'utf8' });
  const got = JSON.parse(/^HOOK (.*)$/m.exec(r.stdout)?.[1] ?? assert.fail(r.stderr));
  assert.notEqual(got, 'no agentHook', 'lib/responder.mjs has no agentHook');
  return got;
};
test('a session on Codex: the agent\'s own process, by a hook trusted by its hash, at a start and a resume', { skip: canRun ? false : 'no tmux or no /proc' }, async () => {
  const F = fixture('apcodex');
  try {
    const agentHook = codexHook(F, path.join(BIN, 'codex'));
    assert.ok(agentHook?.hash && agentHook.key, 'Codex gave the hook\'s hash');
    const a = await agentOf(inPane(F, 'demo-03-a', HARNESSES.codex.start('go', { agentHook })), 'codex');
    isAgent(F, 'demo-03-a', a);
    process.kill(a.pid, 'SIGTERM');
    await gone(a.pid);
    const b = await agentOf(inPane(F, 'demo-03-a', HARNESSES.codex.resume('0a1b', 'go', { agentHook })), 'codex resumed');
    isAgent(F, 'demo-03-a', b);
    // trust is for that very command: under another's hash it isn't run
    const c = await agentOf(inPane(F, 'demo-04-a', HARNESSES.codex.start('go', { agentHook: { ...agentHook, hash: 'sha256:0' } })), 'codex untrusted');
    assert.equal(c.hook, false);
  } finally { F.done(); }
});

test('Codex that gives no hash gets no hook, and its session no record', { skip: linux ? false : 'no /proc' }, () => {
  const F = fixture('apnohash');
  try {
    const mute = path.join(F.base, 'mute');
    write(mute, '#!/bin/sh\nexit 0\n');
    fs.chmodSync(mute, 0o755);
    assert.equal(codexHook(F, mute), null);
    assert.equal(codexHook(F, path.join(F.base, 'none')), null);
    assert.ok(!HARNESSES.codex.start('go', { agentHook: null }).some((a) => a.startsWith('hooks.')), 'no hook, so nothing for it to ask about');
    for (const agentHook of [{ command: 'x' }, { command: 'x', key: 'k' }, { command: 'x', hash: 'h' }, { key: 'k', hash: 'h' }]) assert.ok(!HARNESSES.codex.start('go', { agentHook }).some((a) => a.startsWith('hooks.')), `nor one with only ${Object.keys(agentHook)}`);
  } finally { F.done(); }
});

// a Codex of another kind, behind the launcher
const codexLike = (F, which) => { const f = path.join(F.base, which); write(f, `#!/bin/sh\n${process.execPath} ${AGENT} ${which} "$@"\nexit $?\n`); fs.chmodSync(f, 0o755); return f; };
test('Codex that answers in two parts and goes on talking: its hook is read once, and whole', { skip: linux ? false : 'no /proc' }, () => {
  const F = fixture('aploud');
  try {
    const got = codexHook(F, codexLike(F, 'codex-loud'));
    assert.ok(got?.hash, 'what follows the answer does not lose the hook');
    assert.equal(got.key, 'k:é');
  } finally { F.done(); }
});
// those of the silent one and its launcher that run
const hung = (bin) => fs.readdirSync('/proc').filter((p) => { try { const w = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').split('\0'); return /^\d+$/.test(p) && (w[1] === bin || (w[1] === AGENT && w[2] === 'codex-hung')); } catch { return false; } });
const noneHung = async (bin, why) => { for (let n = 0; n < 50 && hung(bin).length; n++) await new Promise((r) => setTimeout(r, 100)); assert.deepEqual(hung(bin), [], why); };
test('Codex that stays and says nothing: no hook, in time, and it is ended with its launcher', { skip: linux ? false : 'no /proc' }, async () => {
  const F = fixture('aphung');
  try {
    const bin = codexLike(F, 'codex-hung'), t0 = Date.now();
    assert.equal(codexHook(F, bin), null);
    assert.ok(Date.now() - t0 < 25000, 'it was not waited for');
    await noneHung(bin, 'neither outlives the call');
  } finally { F.done(); }
});

test('Codex asked by a kit that is stopped meanwhile is ended with it, its launcher too', { skip: linux ? false : 'no /proc' }, async () => {
  const F = fixture('apstop');
  try {
    const bin = codexLike(F, 'codex-hung');
    // as a Ctrl-C, a closed terminal and a stop reach it: the kit's whole group at once
    const kits = ['SIGINT', 'SIGHUP', 'SIGTERM'].map((signal) => [signal, spawn(process.execPath, hookAsk(F, bin), { cwd: F.root, env: F.env(), stdio: 'ignore', detached: true })]);
    await until(() => hung(bin).length === 2 * kits.length, 'each to ask its Codex');
    for (const [signal, kit] of kits) process.kill(-kit.pid, signal);
    await noneHung(bin, 'none outlives the kit that asked');
  } finally { F.done(); }
});

test('a restart whose report is lost is known by its command line: Codex\'s hook, or the policy file, for its own session alone', { skip: linux ? false : 'no /proc' }, () => {
  const F = fixture('apwords');
  try {
    const agentHook = codexHook(F, path.join(BIN, 'codex'));
    const codex = ['/x/codex', ...HARNESSES.codex.start('go', { agentHook })];
    const file = (n) => `/p/docs/devteam/run/agent/${n}-claude.json`;
    const run = fs.mkdtempSync(path.join(BIN, 'run-'));
    write(path.join(run, 'agent/pids/demo-03-a.10.100'), '');
    // who is given beside the recorded one, when it starts a process with these words
    const given = (words, ppid = 11) => agentRecord.live(run, [{ pid: 9, ppid: 1, start: 99, words: ['/bin/sh'] }, { pid: 10, ppid: 9, start: 100, words: ['/x/first'] }, { pid: 11, ppid: 10, start: 101, words: ['/bin/sh'] }, { pid: 12, ppid, start: 102, words }]).map((r) => r.pid);
    for (const words of [codex, ['claude', '--settings', file('demo-03-a'), 'go'], ['claude', `--settings=${file('demo-03-a')}`, 'go']]) assert.deepEqual(given(words), [10, 12], words[1]);
    for (const words of [['/x/codex', 'exec', 'go'], codex.map((w) => w.replace("agent-here 'demo-03-a'", "agent-here 'demo-03-b'")), ['claude', '--settings', file('demo-03-b')], ['cat', file('demo-03-a')], ['claude', '-p', 'go'], ['/bin/sh', '-c', agentHook.command], null]) assert.deepEqual(given(words), [10], String(words?.[1]));
    // the same words not under the recorded one: started beside it, or another project's session of that name
    const theirs = file('demo-03-a').replace('/p/', '/q/');
    for (const words of [codex, ['claude', '--settings', file('demo-03-a'), 'go'], ['claude', `--settings=${file('demo-03-a')}`, 'go'], ['claude', '--settings', theirs]]) for (const ppid of [1, 9]) assert.deepEqual(given(words, ppid), [10], `${words[1]} under ${ppid}`);
  } finally { F.done(); }
});
