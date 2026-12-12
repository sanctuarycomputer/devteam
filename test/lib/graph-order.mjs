// What the graph-order tests share (the order of ready tickets is worked out on each read, never
// stored): a fixture project with two goals, tickets in a feature per goal, workers made to run by
// hand-written phase lines and a worktree, and runs whose clock is moved forward (never slept).
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { threadsFixture } from './kit.mjs';

export const H = 3600000;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// goals: { key: priority }, null for a goal with none; the first is threadsFixture's own goal, set to its priority
export function orderProject(name, goals = { hi: 1, lo: 5 }) {
  const F = threadsFixture(`go-${name}`);
  fixtures.push(F);
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  const G = {};
  const keys = Object.keys(goals);
  for (const [i, k] of keys.entries()) {
    G[k] = i === 0 ? F.goal : F.sup(['goal', 'add', '--title', `Goal ${k}`, '--outcome', 'it ships', '--measure', 'share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', ...(goals[k] == null ? [] : ['--priority', String(goals[k])]), '--from', F.goal]).split('\n')[0].trim();
    if (i === 0) F.sup(['goal', 'set', G[k], '--priority', String(goals[k])]);
    F.sup(['feature', 'add', `f-${k}`, '--json', JSON.stringify({ title: `Feature ${k}`, goals: [G[k]], stories: [{ id: `${k.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]);
  }
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  // the machine's memory as a cgroup well under its ceiling, so memory-full never stands in for idle-capacity
  const cg = path.join(F.base, 'cgroup');
  fs.mkdirSync(cg, { recursive: true });
  fs.writeFileSync(path.join(cg, 'memory.max'), `${64 * 1024 ** 3}\n`);
  fs.writeFileSync(path.join(cg, 'memory.current'), `${1024 ** 3}\n`);
  fs.writeFileSync(path.join(cg, 'memory.stat'), '');
  // a run whose Date.now is hours ahead (each its own process, so nothing else moves)
  const raw = (args, { hours = 0, role = F.SUP } = {}) => {
    const e = { ...F.env(role), DEVTEAM_CGROUP: cg, ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
    const r = spawnSync(process.execPath, [DT, ...args], { cwd: F.old, env: e, encoding: 'utf8' });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  const session = () => {
    const file = path.join(F.old, 'docs/devteam/run/tmux-session');
    if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `dt-go-${name}\n`); }
    return `dt-go-${name}`;
  };
  const P = {
    F, G, raw, session,
    sup: F.sup,
    ticket: (id, goal, touches, o = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'], ...o })]),
    // the same, written hours from now (its first line, so when it became free, is then)
    ticketAt: (hours, id, goal, touches) => { const r = raw(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'] })], { hours }); assert.equal(r.status, 0, r.err); },
    // a planner's command (plan-f-<goal>)
    planner: (goal, args, hours = 0) => raw(args, { hours, role: { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: `f-${goal}` } }),
    // a phase line of a ticket's worker, agoMs ago
    phase: (id, from, to, ago = 1000) => F.hand(id, { id: `h-${stamp(new Date(Date.now() - ago))}-${id}`, type: 'phase', from, to }, ago, `${id}.jsonl`),
    // a worker's window in the fleet's own tmux session (the fixture's private server; the session's
    // name saved where the kit reads it), so the kit reads the worker as live; and its closing
    window: (id) => {
      const s = session();
      const tmux = (args) => spawnSync('tmux', args, { env: F.env(F.SUP), encoding: 'utf8' });
      // started in its worktree, as the kit starts one, so the kit reads the window as its own
      const wt = path.join(F.old, '.worktrees', id);
      const cwd = fs.existsSync(wt) ? ['-c', wt] : [];
      const r = tmux(['has-session', '-t', `=${s}`]).status === 0 ? tmux(['new-window', '-d', '-t', `=${s}:`, '-n', id, ...cwd, 'sleep 3600']) : tmux(['new-session', '-d', '-s', s, '-n', id, ...cwd, 'sleep 3600']);
      assert.equal(r.status, 0, r.stderr);
    },
    close: (id) => { const r = spawnSync('tmux', ['kill-window', '-t', `=${session()}:${id}`], { env: F.env(F.SUP), encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); },
    // the supervisor's act for a worker's launch, agoMs ago (what lastLaunches reads: after a restart, a
    // worker launched before the fleet's tmux session was made comes back by itself, restartPending)
    launched: (id, ago = 90000) => F.hand('supervisor', { id: `a-${stamp(new Date(Date.now() - ago))}-supervisor`, type: 'act', decision: 'a test', class: 'worker-slots', what: `made worker ${id} in .worktrees/${id} (a test)`, refs: [id] }, ago),
    // a running worker: its phase lines, its worktree and its window (live: window: false for one whose
    // window is gone)
    run: (id, phase = 'build', hours = 0, { window = true } = {}) => {
      P.phase(id, null, 'starting', 60000 - hours * H);
      P.phase(id, 'starting', phase, 30000 - hours * H);
      F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, path.join(F.old, '.worktrees', id), 'origin/main'], F.old);
      if (window) P.window(id);
    },
    // a ticket's merge, hours from now: a commit on origin's main named for it ('<id>: ...'), dated then
    land: (id, hours = 0) => {
      const when = new Date(Date.now() + hours * H).toISOString();
      const git = (args, env = {}) => { const r = spawnSync('git', args, { cwd: F.old, env: { ...process.env, ...env }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
      git(['fetch', '-q', 'origin']);
      const sha = git(['commit-tree', 'origin/main^{tree}', '-p', 'origin/main', '-m', `${id}: landed`], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' });
      git(['push', '-q', 'origin', `${sha}:refs/heads/main`]);
      git(['fetch', '-q', 'origin']);
    },
    ready: (hours = 0) => { const r = raw(['ready', '--json'], { hours }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); },
    row: (id, hours = 0) => P.ready(hours).ready.find((x) => x.id === id),
    move: (id, hours = 0) => { const r = raw(['moves', '--json'], { hours }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out).moves.find((m) => m.subject === `ticket:${id}`); },
    metrics: (hours = 0) => { const r = raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); },
    // a committed settings change on main, as the owner's settings file holds it
    settings: (extra) => {
      const sf = path.join(F.old, 'docs/devteam/project/settings.md');
      const text = fs.readFileSync(sf, 'utf8');
      const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
      fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), ...extra }, null, 2)));
      F.g(['commit', '-qm', 'settings', '--', 'docs/devteam/project/settings.md'], F.old);
      F.g(['push', '-q', 'origin', 'main'], F.old);
    },
    // the live log's bytes, to show a command wrote nothing
    logBytes: () => { const d = path.join(F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).sort().map((f) => `${f}\n${fs.readFileSync(path.join(d, f), 'utf8')}`).join('\n'); },
    lines: () => { const d = path.join(F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))); },
  };
  return P;
}
// What auto-start would start from a ready --json read (its own decision code, the auto-start region of
// devteam.mjs under node:vm, as auto-start.rules runs it), with the read's caps, memory and load under
// them, and every ticket ready long enough: so it reads the same rows ready does.
const kitSrc = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const AS = vm.runInContext(`${kitSrc.slice(kitSrc.indexOf('/* auto-start start */'), kitSrc.indexOf('/* auto-start end */'))}\n;({ autoStartDecide, autoStartRefusal })`, vm.createContext({}));
export function autoStart(r, now = Date.now()) {
  const G = 1024 ** 3;
  const tickets = Object.fromEntries(r.ready.map((x) => [x.id, { first: now - 10 * 60000, last: now - 60000, waited: true }]));
  const input = { now, mode: 'always', ready: r.ready, active: r.active, perComponent: r.active_per_component ?? {}, caps: { max_active_tickets: r.caps?.max_active_tickets ?? null, max_active_per_component: r.caps?.max_active_per_component ?? null }, memory: { inUse: 8 * G, max: 48 * G, ceiling: 0.8 }, load: { avg5: 1, max: 18 }, fleet: null, launched: r.active, supervisorAt: now - 60 * 60000, startsAt: [], state: { at: now - 60000, blocked: false, tickets } };
  return { start: AS.autoStartDecide(input).start?.id ?? null, refusal: (id) => AS.autoStartRefusal(id, input) };
}
