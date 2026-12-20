// kit-1202: what recurring-checks's test files share; each importer is its own process and gets its own copy.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { monoFixture, until, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const PROJ = 'docs/devteam/project';
const JOBS = `${PROJ}/recurring.json`;
const RUN = 'docs/devteam/run';
const LOCK = `${RUN}/recurring/.lock`;
const T_OUT = 120000;

const check = (extra = {}) => ({ kind: 'check', title: 'A check', what: 'runs on a schedule', every: '1d', run: 'true', ...extra });
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const groupAlive = (pgid) => { try { process.kill(-pgid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// A fixture: main holds these jobs (and any extra files), committed and pushed by plain git.
function setup(name, jobs, { files = {}, settings } = {}) {
  const F = monoFixture(`rc-${name}`);
  const { old } = F;
  const g = (args, cwd = old) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }).trim();
  for (const [f, text] of Object.entries(files)) write(path.join(old, f), text);
  if (settings) F.edit(settings);
  write(path.join(old, JOBS), `${JSON.stringify(jobs, null, 2)}\n`);
  g(['add', '-A']);
  // dated three days back, so the schedule starts then and the run lines a test dates after it count
  const back = new Date(Date.now() - 3 * 86400000).toISOString();
  execFileSync('git', ['commit', '-qm', 'main: jobs'], { cwd: old, stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, env: { ...process.env, GIT_COMMITTER_DATE: back, GIT_AUTHOR_DATE: back } });
  g(['push', '-q', 'origin', 'main']);
  g(['fetch', '-q', 'origin']);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (extra = {}) => { const e = { ...F.env(SUP), ...extra }; delete e.DEVTEAM_TICKET; return e; };
  const dt = (args, extra = {}, cwd = old) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd, env: env(extra), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim(), text: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }; };
  // a runner as a real process: { child, done: Promise<{ code, out, err }> }
  const runner = (args = ['recurring', 'run', '--due'], extra = {}) => {
    const child = spawn(process.execPath, [DT, ...args], { cwd: old, env: env(extra), stdio: ['ignore', 'pipe', 'pipe'], timeout: T_OUT });
    let out = '', err = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { err += b; });
    return { child, done: new Promise((r) => child.on('close', (code) => r({ code, out, err }))) };
  };
  const logDir = path.join(old, RUN, 'log');
  const allLines = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const runs = (name) => allLines().filter((l) => l.type === 'observation' && l.kind === 'recurring-run' && (!name || l.subject === `recurring:${name}`)).sort((a, b) => a.at.localeCompare(b.at));
  // a run line written by hand, as `by` would have written it, at a time of the test's choosing
  let n = 0;
  const addRun = (name, { slot, at, status = 'pass', by = 'supervisor', detector = 'recurring', seconds = 0 }) => {
    const file = by === 'supervisor' ? `supervisor-${at.slice(0, 7)}.jsonl` : `${by}.jsonl`;
    const t = new Date(Date.parse(at) + (n++ % 1000)).toISOString();
    const l = { v: 1, id: `o-${stamp(t)}-${by}`, type: 'observation', op: 'new', at: t, by, source: 'recurring', kind: 'recurring-run', subject: `recurring:${name}`, ...(detector ? { detector } : {}), detail: `${name}: ${status}`, severity: 0, valence: 0, source_key: `recurring:${name}:${slot}:hand${n}`, run: { status, slot, seconds } };
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, file), `${JSON.stringify(l)}\n`);
  };
  const due = () => { const r = dt(['recurring', 'due', '--json']); assert.equal(r.status, 0, r.text); return JSON.parse(r.out); };
  const dueOf = (name) => due().checks.find((c) => c.name === name);
  const lockFile = path.join(old, LOCK);
  const readLock = () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, lockFile, 'utf8')); } catch { return null; } };
  const putLock = (o) => { fs.mkdirSync(path.dirname(lockFile), { recursive: true }); fs.writeFileSync(lockFile, `${JSON.stringify(o)}\n`); };
  const mainSha = () => g(['rev-parse', 'origin/main']);
  const wtDir = path.join(old, '.worktrees');
  const checkouts = () => (fs.existsSync(wtDir) ? fs.readdirSync(wtDir) : []).filter((x) => x.startsWith('tmp-recurring-'));
  // processes the test started that are still to be killed, and groups
  const kids = [];
  const sleeper = ({ detached = false } = {}) => { const c = spawn('sleep', ['120'], { detached, stdio: 'ignore', timeout: T_OUT }); c.unref(); kids.push(c.pid); return c.pid; };
  const deadPid = () => { const r = spawnSync('true'); return r.pid; };
  const done = () => {
    const l = readLock();
    for (const p of [...kids, l?.pid].filter(Boolean)) { try { process.kill(p, 'SIGKILL'); } catch {} try { process.kill(-p, 'SIGKILL'); } catch {} }
    if (l?.current?.pgid) try { process.kill(-l.current.pgid, 'SIGKILL'); } catch {}
    F.done();
  };
  return { ...F, g, DT, env, dt, runner, allLines, runs, addRun, due, dueOf, lockFile, readLock, putLock, mainSha, wtDir, checkouts, kids, sleeper, deadPid, done };
}
// the run's own status and slot, from its line
const status = (l) => l.run?.status;

// ===== A15, A16: the schedule (C1), as a pure function =====

// ===== A17, A16 end to end: one run, its checkout and its line =====

// ===== A18: the fail rules =====

// ===== A14: the time limit kills the group and the runner goes on =====

// ===== A10: a checkout that can't be made =====

// ===== A12: scrubbing =====

// ===== A13, A9: which lines count =====

// ===== A2, A3: wait =====

// a real wait with its trace and 200 ms cycles; high findings acked first so it keeps cycling
function startWait(T) {
  for (const f of JSON.parse(T.dt(['metrics', '--json']).out).findings.filter((x) => x.severity === 'high')) T.dt(['ack', f.kind, f.subject, '--reason', 'test']);
  const trace = path.join(fs.mkdtempSync(path.join(T.base, 'trace-')), 'trace.jsonl');
  const child = spawn(process.execPath, [T.DT, 'wait', '--minutes', '2'], { cwd: T.old, env: T.env({ DEVTEAM_TEST_WAIT_TRACE: trace, DEVTEAM_TEST_WAIT_CYCLE_MS: '200' }), stdio: ['ignore', 'pipe', 'pipe'], timeout: T_OUT });
  let out = '';
  child.stdout.on('data', (b) => { out += b; });
  child.stderr.on('data', (b) => { out += b; });
  const lines = () => { try { return cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const starts = () => lines().filter((l) => l.children.some((c) => c.join(' ') === 'recurring run --due'));
  const closed = new Promise((r) => child.on('close', r));
  // wait gone, then every process still working in the fixture (the runner it started, and the kit
  // children it detached), so its removal never races a write (final-1 F2)
  const stop = async () => {
    try { child.kill('SIGKILL'); } catch {}
    await closed;
    await until(() => inside(T.base).length === 0, `nothing left running in the fixture (${inside(T.base).join(', ')})`);
  };
  return { child, lines, starts, out: () => out, stop };
}
// pids whose working directory is under dir (Linux; elsewhere none are seen)
function inside(dir) {
  if (process.platform !== 'linux') return [];
  const out = [];
  for (const n of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    try { const cwd = fs.readlinkSync(`/proc/${n}/cwd`); if (cwd === dir || cwd.startsWith(`${dir}/`)) out.push(Number(n)); } catch {}
  }
  return out;
}

// ===== A4, A5, A11: the lock =====

// ===== A6, A7, A8: what a takeover cleans up =====

// ===== A19: --draft =====

// ===== A20: the log alone, holds, and fleet status =====

// ===== A21: supervisor.md =====

// ===== the spec-1 additions =====

export { alive, check, groupAlive, iso, JOBS, RUN, setup, startWait, status, SUP };
