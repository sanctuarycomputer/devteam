// session-bounds@1 (test/contracts/session-bounds.md): the document, the code (sessionBounds, in lib/hub/bounds.mjs) and
// the measure say the same. Every table of processes here is made up; nothing is read from /proc and nothing is signalled.
//   O1 to O18 whose process it is
//   S1        a session's totals
//   B1, B2    the bounds and the bounds file
//   L1, L2    a line of the stops file, and reading it back
//   H1 to H6  when a session is held
//   T1        the temp folder's name
//   P1        the time it takes
//   D1 to D3  the document
//   M1 to M3  the measure
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const part = (...names) => { for (const n of names) assert.ok(boundsFile.sessionBounds?.[n], `lib/hub/bounds.mjs has no sessionBounds.${n}`); return boundsFile.sessionBounds; };
const A = '/code/alpha', C = '/code/gamma';
const roots = [{ root: A, name: 'alpha' }, { root: C, name: 'gamma' }];
const MB = 2 ** 20, GB = 2 ** 30;
// a process: words as memoryWords gives them; everything not said is plain. Each starts 20 seconds after the one before it
const p = (pid, ppid, words, more = {}) => ({ pid, ppid, start: 2000 * pid, words: words.split(' '), env: {}, cwd: '/', memory: MB, ...more });
// a check's marker as chores.mjs writes it: <pid>:<ISO time>:<name>
const AT = '2026-12-28T19:12:03.123Z';
const TMUX = p(10, 1, 'tmux new-session -d');
const worker = (id, home = A) => ({ HOME: home, ROLE: 'worker', TICKET: id });
// the same, for one that is given as a session's agent
const a = (...args) => ({ ...p(...args), agent: true });
const given = (procs) => procs.filter((x) => x.agent).map(({ pid, start }) => ({ pid, start }));
// a pane: its shell, which has no marker (it exported them after it began), and what runs in it
const pane = (pid, words, env, cwd = A, more = {}) => [p(pid, 10, '-bash', { cwd }), a(pid + 1, pid, words, { env, cwd, ...more })];
const look = (B, procs, opts = {}) => { const owners = B.owner(procs, { roots, agents: given(procs), ...opts }); return { owners, sessions: B.sessions(procs, owners) }; };
// the same, where each process must have the same session when no agent is given, at this look and those before it
const bare = new WeakMap();
const twice = (B, procs, opts = {}) => {
  const at = look(B, procs, opts), owners = B.owner(procs, { roots, before: bare.get(opts.before) ?? new Map() });
  bare.set(at.owners, owners);
  for (const x of procs) assert.deepEqual(who(owners, x.pid), who(at.owners, x.pid), `${x.pid}, ${x.words?.join(' ')}, with no agent given`);
  return at;
};
const who = (owners, pid) => { const { kind, project, name } = owners.get(pid); return [kind, project, name]; };
// the process ids of a session, by its name; and of each, by its kind and project, but for its agents
const num = (xs) => xs.map((e) => e.pid).sort((a, b) => a - b);
const of = (owners, name) => num([...owners.values()].filter((e) => e.id && !e.missed && e.name === name));
const names = (owners) => { const o = {}; for (const e of owners.values()) if (e.id && !e.missed && !e.agent) (o[`${e.kind} ${e.project}`] ??= []).push(e); return Object.fromEntries(Object.entries(o).map(([k, xs]) => [k, num(xs)])); };
const only = (sessions, name) => [...sessions.values()].find((s) => s.name === name);

test('O1 a case per row of the table: each marker gives its kind, its project and its name', () => {
  const B = part('owner');
  const cases = [
    [{ RECURRING: `77:${AT}:links-ok` }, A, ['check', 'alpha', 'links-ok']],
    [{ HOME: A, ROLE: 'session', THREAD: 't-20261228-043632736-owner' }, A, ['owner', 'alpha', 't-20261228-043632736-owner']],
    [{ HOME: A, THREAD: 't-20261228-043632736-owner' }, A, ['owner', 'alpha', 't-20261228-043632736-owner']],
    [{ HOME: A, ROLE: 'responder' }, A, ['service', 'alpha', 'responder']],
    [{ ROLE: 'operator' }, '/home/operator', ['service', null, 'operator']],
    [worker('kit-1-a'), `${A}/.worktrees/kit-1-a`, ['worker', 'alpha', 'kit-1-a']],
    [{ HOME: A, ROLE: 'planner', FEATURE: 'bad-run' }, A, ['planner', 'alpha', 'bad-run']],
    [{ ROLE: 'supervisor' }, A, ['supervisor', 'alpha', 'supervisor']],
  ];
  for (const [env, cwd, want] of cases) {
    const { owners } = look(B, [TMUX, ...pane(20, 'claude', env, cwd)]);
    assert.deepEqual(who(owners, 21), want, JSON.stringify(env));
    assert.match(owners.get(21).id, /^[0-9a-f]{8}$/);
  }
  assert.equal(new Set(cases.map(([e]) => JSON.stringify(e))).size, 8);
  // a goal's measure, that the kit's program runs as the supervisor in a temp folder, with a home that it sets
  const run = { env: { ROLE: 'supervisor', HOME: A }, cwd: '/tmp/x' }, by = (words, pid = 30) => [p(1, 0, 'tini -- x'), p(pid, pid === 1 ? 0 : 1, words, { cwd: C, start: 5 }), p(31, pid, 'sh -c x', run), p(32, 31, 'npm test', run)];
  for (const words of ['node docs/devteam/scripts/devteam.mjs goal status g met', 'node docs/devteam/scripts/devteam.mjs hub']) { const first = look(B, by(words)).owners; for (const o of [first, look(B, by(words), { before: first }).owners]) assert.deepEqual([31, 32].map((x) => who(o, x)), Array(2).fill(['supervisor', 'alpha', 'supervisor']), words); }
  // one whose environment can't be read says nothing, and there is an answer
  assert.deepEqual(who(look(B, by('node docs/devteam/scripts/devteam.mjs hub').map((x) => (x.pid === 30 ? { ...x, env: null } : x))).owners, 31), ['none', null, null]);
  // not what another program has under it, or the kit's as process 1: those can have taken it over
  for (const table of [by('node loop.mjs'), by('node devteam.mjs hub', 1).slice(1)]) assert.deepEqual(who(look(B, table).owners, 31), ['none', null, null]);
  // the operator has no project, given or not, also in a tmux server that has a home; a slash at a root's end changes nothing
  const has = { THREAD: 't-1', HOME: C }, op = { env: { ...has, ROLE: 'operator' }, cwd: '/home/op' };
  const at = [p(1, 0, 'tini -- x'), p(10, 1, 'tmux: server', { env: has }), p(20, 10, '-bash', { env: has }), a(21, 20, 'claude', op), p(22, 21, 'node t.mjs', op)];
  for (const agents of [given(at), []]) assert.deepEqual([21, 22].map((x) => look(B, at, { agents }).owners.get(x)).map((e) => [e.kind, e.project, e.id]), Array(2).fill(['service', null, B.id('service', null, 'operator')]));
  const slash = look(B, [TMUX, ...pane(20, 'claude', worker('kit-1-a', `${A}/`))], { roots: [{ root: `${A}/`, name: 'alpha' }] }).owners.get(21);
  assert.deepEqual([slash.project, slash.id], ['alpha', B.id('worker', A, 'kit-1-a')]);
});

test('O2 the first row that matches wins, for every two rows', () => {
  const B = part('owner', 'kinds');
  const marks = [['check', { RECURRING: `7:${AT}:nightly` }], ['owner', { ROLE: 'session', THREAD: 't-1' }], ['service', { ROLE: 'responder' }], ['worker', { TICKET: 'kit-1-a' }], ['planner', { FEATURE: 'bad-run' }], ['supervisor', { ROLE: 'supervisor' }]];
  assert.deepEqual(B.kinds.map((k) => k.kind), marks.map(([k]) => k));
  let n = 0;
  for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
    // the earlier row's variables win where both set one, as one environment can hold only one value
    const env = { HOME: A, ...marks[j][1], ...marks[i][1] };
    assert.equal(look(B, [TMUX, ...pane(20, 'claude', env)], { agents: [] }).owners.get(21).kind, marks[i][0], JSON.stringify(env));
    n++;
  }
  assert.equal(n, 15);
  // a ticket or feature whose home is no project here is no worker or planner: the next row that fits, else its parent's
  assert.equal(twice(B, [TMUX, ...pane(20, 'claude', { HOME: '/tmp/made-up', TICKET: 'x-1', ROLE: 'supervisor' })]).owners.get(21).kind, 'supervisor');
  const nested = [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(22, 21, 'node t.mjs', { env: { HOME: '/tmp/made-up', TICKET: 'x-1' } }), p(23, 21, 'node t.mjs', { env: { HOME: '/tmp/made-up', FEATURE: 'x' } })];
  for (const pid of [22, 23]) assert.deepEqual(who(twice(B, nested).owners, pid), ['worker', 'alpha', 'kit-1-a']);
});

test('O3 a check its supervisor started is the check, and no part of the supervisor\'s', () => {
  const B = part('owner', 'sessions');
  const env = { ROLE: 'supervisor' }, check = { ...env, RECURRING: `22:${AT}:links-ok` };
  const procs = [TMUX, ...pane(20, 'claude', env), p(22, 21, 'node devteam.mjs recurring run', { env, cwd: A }), p(23, 22, 'sh -c x', { env: check, cwd: '/tmp/wt' }), p(24, 23, 'node x.mjs', { env: check, cwd: '/tmp/wt' }), p(25, 24, 'grep y', { cwd: '/tmp/wt' })];
  const { owners, sessions } = look(B, procs);
  for (const pid of [23, 24, 25]) assert.deepEqual(who(owners, pid), ['check', 'alpha', 'links-ok']);
  assert.deepEqual(who(owners, 22), ['supervisor', 'alpha', 'supervisor']);
  assert.deepEqual([only(sessions, 'links-ok').processes, only(sessions, 'supervisor').processes], [3, 2]);
});

test('O4 two projects\' supervisors are two sessions, and so are two projects\' tickets of one name', () => {
  const B = part('owner');
  const { owners } = twice(B, [TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' }, A), ...pane(30, 'claude', { ROLE: 'supervisor' }, `${C}/docs`), ...pane(40, 'claude', worker('x-1', A)), ...pane(50, 'claude', worker('x-1', C)), p(60, 21, 'sleep 9', { env: { ROLE: 'supervisor' }, cwd: C })]);
  assert.deepEqual([who(owners, 21), who(owners, 31)], [['supervisor', 'alpha', 'supervisor'], ['supervisor', 'gamma', 'supervisor']]);
  assert.equal(new Set([21, 31, 41, 51].map((x) => owners.get(x).id)).size, 4);
  assert.equal(owners.get(60).id, owners.get(21).id, 'a supervisor\'s command that works in another project is still its own');
  // a folder whose name only starts like a project's, and a project inside another
  const at = (cwd, more) => who(look(B, [TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' }, cwd)], { roots: more }).owners, 21)[1];
  assert.deepEqual([at('/code/alphabet', roots), at(`${A}/in/docs`, [...roots, { root: `${A}/in`, name: 'inner' }])], [null, 'inner']);
});

test('O5 a process with no marker takes its parent\'s session, and an orphan keeps the one it had', () => {
  const B = part('owner'), mine = ['worker', 'alpha', 'kit-1-a'];
  const agent = pane(20, 'claude', worker('kit-1-a'));
  const first = look(B, [TMUX, ...agent, p(22, 21, 'bash run.sh'), p(23, 22, 'node loop.mjs')]);
  assert.deepEqual(who(first.owners, 23), mine);
  // 22 has ended: 23 is the machine's first process's child now, and still the worker's
  const after = [TMUX, ...agent, p(23, 1, 'node loop.mjs'), p(24, 23, 'node loop.mjs')];
  const then = look(B, after, { before: first.owners });
  for (const pid of [23, 24]) assert.deepEqual(who(then.owners, pid), mine);
  // and at the look after that, when only the last look's own answer still knows it
  assert.deepEqual(who(look(B, after, { before: then.owners }).owners, 23), mine);
  // a parent that went between two looks, its child still naming it
  const between = look(B, [TMUX, ...agent, p(25, 22, 'node new.mjs')], { before: first.owners });
  assert.deepEqual(who(between.owners, 25), mine);
});

test('O6 a reused process id does not keep the session', () => {
  const B = part('owner', 'sessions'), init = p(1, 0, 'tini -- x');
  const agent = pane(20, 'claude', worker('kit-1-a'));
  const first = look(B, [TMUX, ...agent, p(23, 21, 'node loop.mjs')]);
  const then = look(B, [TMUX, ...agent, p(23, 1, 'node other.mjs', { start: 5000 })], { before: first.owners });
  assert.deepEqual([then.owners.get(23).kind, then.owners.get(23).id], ['none', null]);
  // and an owner read before the id was reused counts nothing for the new process
  const now = [TMUX, ...agent, p(23, 21, 'node other.mjs', { start: 5000 })];
  assert.deepEqual([only(first.sessions, 'kit-1-a').processes, only(B.sessions(now, first.owners), 'kit-1-a').processes], [2, 1]);
  // nor does its session come from one that had its parent's id later
  assert.equal(look(B, [init, p(61, 60, 'sleep 9')], { before: look(B, [init, TMUX, ...agent, p(60, 21, 'node x.mjs', { start: 950000 })]).owners }).owners.get(61).kind, 'none');
  // nor from one that has it now, in a table that still has the old parent: a parent is no younger than its child
  assert.equal(look(B, [init, p(22, 30, 'node old.mjs'), ...agent, p(30, 21, 'node x.mjs', { start: 950000 })]).owners.get(22).kind, 'none');
  // nor does one whose parent's id was another's when it was first seen have the session of a job that took it over since
  const job = p(40, 21, 'tini -s -- npm test'), kit9 = { env: worker('kit-9-b', C) }, torn = look(B, [init, TMUX, ...agent, job, p(45, 90, 'node y.mjs', kit9), p(90, 21, 'node x.mjs')]);
  assert.deepEqual(who(look(B, [init, TMUX, ...agent, job, p(45, 40, 'node y.mjs', kit9)], { before: torn.owners }).owners, 45), ['worker', 'gamma', 'kit-9-b']);
  // the pane's row is the torn one, in a circle: all is judged from the top down, whatever the table's order
  const from = { THREAD: 't-1' }, has = { env: { ...from, ...worker('kit-1-a') }, cwd: A }, ring = [init, p(10, 1, 'tmux: server', { env: from }), p(20, 41, '-bash', { env: from, cwd: A }), a(21, 20, 'claude', has), p(40, 21, 'bash x.sh', has), p(41, 40, 'node t.mjs', has)];
  for (const table of [ring, [...ring].reverse(), [ring[5], ...ring.slice(0, 5)]]) assert.deepEqual(of(look(B, table).owners, 'kit-1-a'), [21, 40, 41]);
});

test('O7 a process known only by its folder, and one no rule claims, have no session', () => {
  const B = part('owner', 'sessions');
  const { owners, sessions } = look(B, [TMUX, p(30, 10, '-bash', { cwd: `${A}/.worktrees/kit-1-a` }), p(31, 30, 'node huge.mjs', { cwd: `${A}/.worktrees/kit-1-a/test`, memory: 40 * GB }), p(40, 1, 'node stray.mjs', { cwd: '/', memory: 40 * GB }), p(41, 1, 'node home.mjs', { cwd: A })]);
  assert.deepEqual([...['kind', 'id', 'project', 'name']].map((k) => owners.get(31)[k]), ['folder', null, 'alpha', 'kit-1-a']);
  for (const pid of [40, 41]) assert.deepEqual([owners.get(pid).kind, owners.get(pid).id], ['none', null]);
  assert.equal(sessions.size, 0);
});

test('O8 a marker that a process only has from the tmux server above it is not its own', () => {
  const B = part('owner');
  for (const extra of [{ THREAD: 't-1', HOME: C }, { RECURRING: `5:${AT}:nightly`, HOME: C }, { ROLE: 'session', THREAD: 't-1' }, { TICKET: 'x-9', HOME: C }]) {
    const has = (more) => ({ env: { ...extra, ...more } }), what = JSON.stringify(extra);
    const panes = [p(20, 10, '-bash', { ...has(), cwd: A }), a(21, 20, 'claude', has(worker('kit-1-a'))), p(22, 21, 'node huge.mjs', has(worker('kit-1-a'))), p(30, 10, '-bash', { ...has(), cwd: A }), a(31, 30, 'claude', { ...has({ ROLE: 'supervisor' }), cwd: A })];
    const one = twice(B, [p(10, 1, 'tmux: server', has()), ...panes]);
    assert.deepEqual([who(one.owners, 21), who(one.owners, 31)], [['worker', 'alpha', 'kit-1-a'], ['supervisor', 'alpha', 'supervisor']], what);
    assert.deepEqual(who(one.owners, 22), ['worker', 'alpha', 'kit-1-a'], what);
    // the server has gone, and its panes are still in the table
    const then = twice(B, panes.map((x) => (x.ppid === 10 ? { ...x, ppid: 1 } : x)), { before: one.owners });
    assert.deepEqual(who(then.owners, 21), ['worker', 'alpha', 'kit-1-a'], what);
    assert.deepEqual(who(then.owners, 22), ['worker', 'alpha', 'kit-1-a'], what);
  }
  // what was never seen under its server: an orphan, or a pane whose server went before the first look
  const init = p(1, 0, 'tini -- x'), sup = { env: { ROLE: 'supervisor' }, cwd: A };
  for (const extra of [{ THREAD: 't-1' }, { RECURRING: `5:${AT}:nightly` }]) {
    const has = (more) => ({ env: { ...extra, ...more } }), what = JSON.stringify(extra);
    const left = [40, 41].map((pid) => p(pid, 1, 'node huge.mjs', has(worker('kit-1-a')))), server = p(10, 1, 'tmux: server', has());
    const panes = (ppid) => [p(20, ppid, '-bash', { ...has(), cwd: A }), a(21, 20, 'claude', has(worker('kit-1-a'))), p(30, ppid, '-bash', { ...has(), cwd: A }), a(31, 30, 'claude', { env: { ...extra, ...sup.env }, cwd: A })];
    const one = twice(B, [init, server, ...panes(10), ...left, p(50, 1, 'node huge.mjs', { env: { ...extra, ...sup.env }, cwd: A })]);
    assert.deepEqual([who(one.owners, 40), who(one.owners, 50)], [['worker', 'alpha', 'kit-1-a'], ['supervisor', 'alpha', 'supervisor']], what);
    const two = twice(B, [init, ...panes(1), ...left]);
    assert.deepEqual([who(two.owners, 21), who(two.owners, 31)], [['worker', 'alpha', 'kit-1-a'], ['supervisor', 'alpha', 'supervisor']], `${what}, no server`);
  }
  // a home the server gave makes no second supervisor of one whose parent couldn't be read
  const homed = { env: { THREAD: 't-1', HOME: C, ROLE: 'supervisor' }, cwd: A }, bare = { env: { THREAD: 't-1', HOME: C }, cwd: A };
  const apart = twice(B, [init, p(10, 1, 'tmux: server', bare), p(20, 10, '-bash', bare), a(22, 21, 'claude', homed)]);
  assert.deepEqual(who(apart.owners, 22), ['supervisor', 'alpha', 'supervisor']);
  // a check's command starts the server: at first the server is under the check, then it is no one's, then it is gone
  const rec = { env: { RECURRING: `5:${AT}:nightly`, ROLE: 'supervisor' }, cwd: A };
  const check = [p(5, 1, 'node devteam.mjs recurring', sup), p(6, 5, 'sh -c tests', rec)], in20 = (ppid) => [p(20, ppid, '-bash', rec), a(21, 20, 'claude', { env: { ...rec.env, ...worker('kit-1-a') }, cwd: A })];
  const under = twice(B, [init, ...check, p(10, 6, 'tmux: server', rec), ...in20(10)]);
  const alone = twice(B, [init, p(10, 1, 'tmux: server', rec), ...in20(10)], { before: under.owners });
  for (const at of [under, alone, twice(B, [init, ...in20(1)], { before: alone.owners })]) assert.deepEqual([who(at.owners, 21), who(at.owners, 20)[0]], [['worker', 'alpha', 'kit-1-a'], 'none']);
  // the check whose marker the server has still runs: its supervisor's orphan is no check's, nor is a pane of its tmux
  const mark = { RECURRING: `3:${AT}:nightly` }, live = [p(1, 0, 'tini -- x'), p(3, 1, 'node devteam.mjs recurring', { cwd: A })];
  const same = twice(B, [...live, p(10, 1, 'tmux: server', { env: mark }), p(20, 10, '-bash', { env: mark, cwd: A }), p(50, 1, 'node left.mjs', { env: { ...mark, ROLE: 'supervisor' }, cwd: A })]);
  assert.deepEqual([who(same.owners, 50), who(same.owners, 20)], [['supervisor', 'alpha', 'supervisor'], ['none', null, null]]);
  // nor is a pane of a tmux that a check started itself
  const inner = twice(B, [...live, p(9, 3, 'sh -c x', { env: mark, cwd: A }), p(10, 9, 'tmux: server', { env: mark }), p(20, 10, '-bash', { env: mark, cwd: A })]);
  assert.deepEqual([who(inner.owners, 9), who(inner.owners, 20)], [['check', 'alpha', 'nightly'], ['none', null, null]]);
  // a check's own orphan is still the check's
  const nightly = twice(B, [init, p(5, 1, 'node devteam.mjs recurring', sup), p(60, 1, 'node slow.mjs', { env: { ...sup.env, RECURRING: `5:${AT}:nightly` }, cwd: A })]);
  assert.equal(who(nightly.owners, 60)[0], 'check');
  assert.equal(who(twice(B, [init, p(60, 1, 'node slow.mjs', { env: { ...sup.env, RECURRING: `5:${AT}:nightly` }, cwd: A })]).owners, 60)[0], 'supervisor', 'its runner has gone, and nothing is known of before');
});

test('O9 a process whose environment or parent could not be read keeps what was known, and is judged when it can be', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x');
  for (const [extra, reaper] of [[{ RECURRING: `5:${AT}:nightly` }, 1], [{ THREAD: 't-1' }, 1], [{ RECURRING: `5:${AT}:nightly` }, 3], [{ RECURRING: `3:${AT}:nightly` }, 1], [{ THREAD: 't-1' }, 3]]) {
    const env = { ...extra, ...worker('kit-1-a') }, what = `${JSON.stringify(extra)}, ${reaper}`;
    const top = [init, p(3, 1, 'systemd --user'), p(10, 1, 'tmux: server', { env: extra })];
    const all = [...top, p(20, 10, '-bash', { env: extra, cwd: A }), a(21, 20, 'claude', { env, cwd: A }), p(40, 21, 'bash job.sh', { env }), p(41, 40, 'node t.mjs', { env })];
    const blank = (...pids) => all.map((x) => (pids.includes(x.pid) ? { ...x, env: null } : x));
    const gone = all.filter((x) => ![10, 20].includes(x.pid)).map((x) => (x.pid === 21 ? { ...x, ppid: reaper } : x));
    const bare = all.filter((x) => x.pid !== 10).map((x) => (x.pid === 20 ? { ...x, ppid: reaper } : x));
    const jobGone = [...all.filter((x) => ![40].includes(x.pid)).map((x) => (x.pid === 41 ? { ...x, ppid: reaper } : x))];
    const is = (looks) => { let before = new Map(), last; for (const procs of looks) { last = twice(B, procs, { before }); before = last.owners; } return last; };
    for (const [how, looks, ids] of [
      ['the shell unread', [blank(20)], [40, 41]],
      ['the shell and the server unread, then read', [blank(10, 20), all], [40, 41]],
      ['the words of the shell unread', [[...all.filter((x) => x.pid !== 10)].map((x) => (x.pid === 20 ? { ...x, ppid: reaper, words: null } : x)), all.filter((x) => x.pid !== 10).map((x) => (x.pid === 20 ? { ...x, ppid: reaper } : x))], [40, 41]],
      ['no server, and the script between unread', [[...all.filter((x) => x.pid !== 10).map((x) => (x.pid === 20 ? { ...x, ppid: reaper } : x.pid === 21 ? { ...x, ppid: 25 } : x)), p(25, 20, 'ccswap run', { env: null, start: 41000 })]], [40, 41]],
      ['no server, at two looks', [all.filter((x) => x.pid !== 10).map((x) => (x.pid === 20 ? { ...x, ppid: reaper } : x)), all.filter((x) => x.pid !== 10).map((x) => (x.pid === 20 ? { ...x, ppid: reaper } : x))], [40, 41]],
      ['no server, and the agent new while the shell is unread', [bare.filter((x) => x.pid === 20 || x.pid < 10), bare.map((x) => (x.pid === 20 ? { ...x, env: null } : x)), bare], [40, 41]],
      ['no server, the agent new, and its shell known and then empty', [bare.filter((x) => x.pid === 20 || x.pid < 10), bare.map((x) => (x.pid === 20 ? { ...x, words: [], env: {} } : x))], [40, 41]],
      ['the agent unread, then its pane gone', [all, blank(21), gone, gone], [40, 41]],
      ['a job unread, then an orphan', [all, blank(41), jobGone, jobGone], [41]],
      ['first seen unread, its pane gone', [gone.map((x) => (x.pid === 21 ? { ...x, env: null } : x)), gone], [40, 41]],
    ]) {
      const { owners } = is(looks);
      assert.deepEqual([21, ...ids].map((x) => who(owners, x)), Array(ids.length + 1).fill(['worker', 'alpha', 'kit-1-a']), `${what}: ${how}`);
    }
    // an orphan first seen, whoever took it over
    const orphan = twice(B, [...all, p(50, reaper, 'node left.mjs', { env, start: 200000 })]);
    assert.deepEqual(who(orphan.owners, 50), ['worker', 'alpha', 'kit-1-a'], what);
    // a pane first seen with its server gone
    assert.deepEqual(who(twice(B, [init, p(3, 1, 'systemd --user'), p(20, reaper, '-bash', { env: extra, cwd: A }), a(21, 20, 'claude', { env, cwd: A })]).owners, 21), ['worker', 'alpha', 'kit-1-a'], what);
  }
  // read in the middle of its exec, a process has an empty command line and environment: it is judged when it has them
  assert.equal(B.env(''), null);
  // the six names and nothing else: not an empty one, one that only ends in such a name, or anyone's secret
  const six = { RECURRING: `5:${AT}:nightly`, ROLE: 'worker', THREAD: 't=1\nx', TICKET: 'kit-1-a', FEATURE: 'bad-run', HOME: A };
  assert.deepEqual(B.env(['PATH=/bin', 'API_TOKEN=hunter2', ...Object.entries(six).map(([k, v]) => `DEVTEAM_${k}=${v}`), 'DEVTEAM_HUB_PORT=4320', 'XDEVTEAM_HOME=/x', 'ROLE=x', ''].join('\0')), six);
  assert.deepEqual([B.env('DEVTEAM_HOME=\0DEVTEAM_ROLE=worker\0'), B.env('PATH=/bin')], [{ ROLE: 'worker' }, {}]);
  const w = worker('kit-1-a'), k = worker('kit-9-b', C), from = { THREAD: 't-1' }, has = { env: { ...from, ...w }, cwd: A }, serve = [init, p(10, 1, 'tmux: server', { env: from }), p(20, 10, '-bash', { env: from })], half = (pid, ppid) => p(pid, ppid, '', { words: [], env: {} });
  const born = [...serve, a(21, 20, 'claude', has)], new22 = look(B, [...born, half(22, 21)]).owners;
  for (const [words, id] of [['node t.mjs', 'kit-1-a'], ['tmux new', 'kit-9-b']]) assert.equal(who(look(B, [...born, p(22, 21, words, has), p(23, 22, 'bash', { env: k })], { before: new22 }).owners, 23)[2], id, words);
  // the agent itself in the middle of one, its pane and its server gone after
  const mid = look(B, [...serve, half(21, 20), p(40, 21, 'node t.mjs', has)], { before: look(B, [...born, p(40, 21, 'node t.mjs', has)]).owners }).owners;
  assert.deepEqual(of(look(B, [init, a(21, 1, 'claude', has), p(40, 21, 'node t.mjs', has), p(50, 21, 'node new.mjs', has)], { before: mid }).owners, 'kit-1-a'), [21, 40, 50]);
  // an agent that a look missed, and that isn't given again, is one when it is back
  const missing = look(B, born.filter((x) => x.pid !== 21), { before: look(B, born).owners }).owners;
  assert.equal(look(B, born, { before: missing, agents: [] }).owners.get(21).agent, true);
  // one that a look missed is what it was, for one look; after two it is new
  const job = p(100, 1, 'node x.mjs'), first = look(B, [...born, { ...job, ppid: 21 }]).owners, missed = look(B, born, { before: first }).owners, gone2 = look(B, born, { before: missed }).owners;
  assert.deepEqual([missed.get(100).missed, gone2.has(100)], [true, false]);
  assert.deepEqual([missed, gone2].map((before) => who(look(B, [...born, job], { before }).owners, 100)[2]), ['kit-1-a', null]);
  // whatever else the table has, there is an answer
  const { owners } = look(B, [p(5, 6, 'a', { env: w }), p(6, 5, 'b'), p(7, 7, 'c'), p(8, 999, 'd', { env: null, cwd: null, memory: undefined }), p(9, 5, '', { words: [] })]);
  assert.deepEqual([owners.size, owners.get(8).kind, look(B, [p(5, 6, 'a', { start: 9 }), p(6, 5, 'b', { start: 9 })]).owners.size], [5, 'none', 2]);
});

test('O10 a process id that was a check\'s runner\'s and is another\'s now makes nothing a check', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x'), mark = `20:${AT}:nightly`;
  for (const [env, id] of [[worker('kit-1-a'), 'kit-1-a'], [{ ROLE: 'supervisor' }, 'supervisor']]) {
    // the tmux server that had the marker has gone, and its pane's shell has the runner's old id
    const has = { ...env, RECURRING: mark };
    for (const words of ['-bash', 'node stress.mjs recurring', 'node devteam.mjs status', 'claude']) {
      const { owners } = twice(B, [init, p(20, 1, words, { env: { RECURRING: mark }, cwd: A }), a(21, 20, 'claude', { env: has, cwd: A }), p(40, 21, 'node t.mjs', { env: has, cwd: A })]);
      assert.deepEqual([who(owners, 21)[2], who(owners, 40)[2]], [id, id], `${id}, ${words}`);
    }
    // a later runner with that id
    const later = twice(B, [init, p(20, 1, 'node devteam.mjs recurring', { start: 900000 }), p(18, 1, '-bash', { env: { RECURRING: mark }, cwd: A }), a(21, 18, 'claude', { env: has, cwd: A })]);
    assert.equal(who(later.owners, 21)[2], id, `${id}, later`);
  }
});

test('O11 a marker is known by its value: what replaces the server\'s is judged afresh', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x'), old = { RECURRING: `5:${AT}:old`, THREAD: 't-1' }, mark = `30:${AT}:links`;
  const top = [init, p(10, 1, 'tmux: server', { env: old }), p(20, 10, '-bash', { env: old, cwd: A })];
  for (const env of [{ ...old, ROLE: 'supervisor' }, { ...old, ...worker('kit-1-a') }]) {
    const run = [...top, a(21, 20, 'claude', { env, cwd: A }), p(30, 21, 'node devteam.mjs recurring run --due', { env, cwd: A })], checks = { env: { ...env, RECURRING: mark }, cwd: A };
    // first seen as its runner's fork, before its exec; in the middle of it; then as itself
    const fork = twice(B, [...run, p(31, 30, 'node devteam.mjs recurring run --due', { env, cwd: A })]).owners;
    const exec = twice(B, [...run, p(31, 30, '', { words: [], env: {}, cwd: A })], { before: fork }).owners;
    const all = [...run, p(31, 30, 'sh -c x', checks), p(32, 31, 'node slow.mjs', checks), p(33, 32, 'node more.mjs', checks)];
    for (const before of [fork, exec, twice(B, all.filter((x) => x.pid !== 31)).owners, twice(B, all.filter((x) => ![30, 31].includes(x.pid))).owners]) {
      const { owners } = twice(B, all, { before });
      assert.deepEqual([who(owners, 31), who(owners, 32), who(owners, 33)], Array(3).fill(['check', 'alpha', 'links']), env.ROLE);
    }
  }
  // an agent first seen as its shell's fork, in a pane whose server went before that
  for (const [from, runs] of [[{ THREAD: 't-1' }, []], [{ RECURRING: `5:${AT}:nightly` }, [p(5, 1, 'node devteam.mjs recurring')]]]) for (const mine of [worker('kit-1-a'), { ROLE: 'supervisor' }]) {
    // with no agent given, a supervisor with the marker of a check that still runs is that check's (section 10)
    const both = mine.ROLE === 'worker' || from.THREAD ? twice : look;
    const sh = [init, ...runs, p(20, 1, '-bash', { env: from, cwd: A })], has = { env: { ...from, ...mine }, cwd: A };
    const then = both(B, [...sh, a(21, 20, 'claude', has), p(40, 21, 'node t.mjs', has)], { before: both(B, [...sh, p(21, 20, '-bash', { env: from, cwd: A })]).owners });
    assert.deepEqual([who(then.owners, 21)[0], who(then.owners, 40)[0]], [mine.ROLE, mine.ROLE], JSON.stringify(from));
    // or first seen while what is above it is missing, then as it is; and the look between
    const deep = [...sh, p(21, 20, 'ccswap run', has), a(22, 21, 'claude', has), p(40, 22, 'node t.mjs', has)];
    for (const gone of [20, 21]) { const one = both(B, deep.filter((x) => x.pid !== gone), { before: both(B, deep.filter((x) => x.pid < 21)).owners }), two = both(B, deep, { before: one.owners }); for (const at of [one, two]) assert.deepEqual([who(at.owners, 22)[0], who(at.owners, 40)[0]], [mine.ROLE, mine.ROLE], `${JSON.stringify(from)}, without ${gone}`); }
  }
  // a worker's check, first seen without its runner and then without its environment
  const w = worker('kit-1-a'), night = { env: { ...w, RECURRING: mark }, cwd: A }, runs = [init, TMUX, ...pane(20, 'claude', w), p(30, 21, 'node devteam.mjs recurring run --due', { env: w }), p(31, 30, 'sh -c x', night)];
  const blind = twice(B, runs.map((x) => (x.pid === 31 ? { ...x, env: null } : x)), { before: twice(B, runs.filter((x) => x.pid !== 30)).owners });
  assert.deepEqual(names(twice(B, runs, { before: blind.owners }).owners), { 'worker alpha': [30], 'check alpha': [31] });
  // a thread of its own under a server that has another's
  const own = twice(B, [...top, a(21, 20, 'claude', { env: { ...old, ROLE: 'session', THREAD: 't-2' }, cwd: A })]);
  assert.deepEqual(who(own.owners, 21), ['owner', 'alpha', 't-2']);
  const has = { THREAD: 't-1', HOME: C }, serve = [init, p(10, 1, 'tmux: server', { env: has }), p(20, 10, '-bash', { env: has })];
  const home = twice(B, [...serve, p(21, 20, 'claude', { env: { ...has, HOME: A, ROLE: 'responder' } })], { before: twice(B, [...serve, p(21, 20, '-bash', { env: has })]).owners });
  assert.deepEqual(who(home.owners, 21), ['service', 'alpha', 'responder'], 'a home of its own');
  const turned = twice(B, [...top, a(21, 20, 'claude', { env: { ...old, ROLE: 'session', THREAD: 't-2' }, cwd: A })], { before: twice(B, [...top, p(21, 20, '-bash', { env: old, cwd: A })]).owners });
  assert.deepEqual(who(turned.owners, 21), ['owner', 'alpha', 't-2'], 'seen before its exec');
});

test('O18 what a check started stays the check\'s: whoever started the check, and whatever a look misses', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x'), w = worker('kit-1-a');
  const night = { ROLE: 'supervisor', RECURRING: `30:${AT}:nightly` }, c = (pid, ppid, words) => p(pid, ppid, words, { env: night, cwd: A }), is = (at) => names(at.owners)['check alpha'];
  for (const above of [[TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' }), p(30, 21, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A })], [TMUX, ...pane(20, 'claude', w), p(25, 21, 'node devteam.mjs hub', { env: w }), p(30, 25, 'node devteam.mjs recurring', { env: w })]]) {
    const procs = [init, ...above, c(31, 30, 'sh -c x'), c(32, 31, 'node slow.mjs'), c(33, 32, 'claude -p hi')];
    for (const table of [procs, [...procs].reverse()]) { const one = look(B, table); assert.deepEqual([is(one), is(look(B, [init, c(32, 1, 'node slow.mjs')], { before: one.owners }))], [[31, 32, 33], [32]]); }
  }
  // its shell or its runner, or both, are missing from the first look; its runner can't be read in one look and has gone in the next
  const shell = [init, p(30, 1, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A }), c(31, 30, 'sh -c x'), c(32, 31, 'node slow.mjs')], plain = shell.map((x) => (x.pid > 30 ? { ...x, env: { RECURRING: night.RECURRING } } : x));
  for (const all of [shell, plain]) for (const lost of [[31], [30], [30, 31]]) assert.deepEqual(is(look(B, all, { before: look(B, all.filter((x) => !lost.includes(x.pid))).owners })), [31, 32], `without ${lost}`);
  const dark = look(B, shell.map((x) => (x.pid === 30 ? { ...x, words: null, env: null } : x)), { before: look(B, shell).owners }).owners;
  assert.deepEqual(is(look(B, shell.filter((x) => x.pid !== 30).map((x) => (x.pid === 31 ? { ...x, ppid: 1 } : x)), { before: dark })), [31, 32]);
  // the id of its missing shell was another project's session's
  const odd = look(B, plain.filter((x) => x.pid !== 31), { before: look(B, [init, a(31, 1, 'claude', { env: worker('x-1', C), start: 5 })]).owners }).owners;
  assert.deepEqual(is(look(B, plain, { before: odd })), [31, 32]);
  // a worker's check whose runner has gone, and whose shell two looks in a row don't have
  const wn = { env: { ...w, RECURRING: night.RECURRING }, cwd: A }, wr = [init, p(30, 1, 'node devteam.mjs recurring run --due', { env: w }), p(31, 30, 'sh -c x', wn), p(32, 31, 'node slow.mjs', wn)];
  let past = look(B, wr).owners;
  for (const table of [[init, wr[3]], [init, wr[3]], [init, { ...wr[2], ppid: 1 }, wr[3]]]) { past = look(B, table, { before: past }).owners; assert.equal(who(past, 32)[0], 'check'); }
});

test('O12 a given agent has the session its own role says, and what it starts is that session\'s whatever it sets', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x'), role = { ROLE: 'supervisor' };
  // two projects' supervisors in the panes of a server that has the role, and whose folder is one's, or in no project
  for (const cwd of [A, C, '/tmp']) {
    const procs = [init, p(9, 1, 'tmux: server', { env: role, cwd }), p(20, 9, '-bash', { env: role, cwd: A }), a(21, 20, 'claude', { env: role, cwd: A }), p(22, 21, 'node t.mjs', { env: role, cwd: A }), p(40, 9, '-bash', { env: role, cwd: C }), a(41, 40, 'claude', { env: role, cwd: C }), p(42, 41, 'node t.mjs', { env: role, cwd: C })];
    const one = look(B, procs), is = (at) => [21, 22, 41, 42].map((x) => who(at.owners, x)[1]), want = ['alpha', 'alpha', 'gamma', 'gamma'];
    assert.deepEqual(is(one), want, cwd);
    // its folder can't be read, or is in no project by now
    for (const at of [null, '/tmp']) assert.deepEqual(is(look(B, procs.map((x) => (x.pid === 41 ? { ...x, cwd: at } : x)), { before: one.owners })), want);
  }
  // its folder was never read, in a pane whose server has another project's home: no project is guessed
  const homed = { THREAD: 't-1', HOME: C }, has = { env: { ...homed, ...role }, cwd: A };
  for (const top of [[p(10, 1, 'tmux: server', { env: homed })], []]) {
    const all = [init, ...top, p(20, top.length ? 10 : 1, '-bash', { env: homed, cwd: A }), a(21, 20, 'claude', has), p(22, 21, 'node t.mjs', has)];
    const one = look(B, all.map((x) => (x.pid === 21 ? { ...x, cwd: null } : x)));
    assert.deepEqual([one.owners.get(21).id, who(look(B, all, { before: one.owners }).owners, 22)], [null, ['supervisor', 'alpha', 'supervisor']]);
  }
  // nor is it another session's by a marker that it has from what started it
  const both = { env: { ...worker('kit-1-a'), ...role }, cwd: A }, sup = [init, TMUX, p(20, 10, '-bash'), a(21, 20, 'claude', both)];
  assert.deepEqual([null, A].map((cwd) => who(look(B, sup.map((x) => (x.pid === 21 ? { ...x, cwd } : x))).owners, 21)), [['none', null, null], ['supervisor', 'alpha', 'supervisor']]);
  // its folder isn't read when it is first given: the project that its server's role gave it before that isn't its own
  const theirs = (at) => [init, p(10, 1, 'tmux: server', { env: role, cwd: C }), p(40, 10, '-bash', { env: role, cwd: A }), a(41, 40, 'claude', { env: role, cwd: at }), p(42, 41, 'node t.mjs', { env: role, cwd: A })];
  const guess = look(B, theirs(null), { before: look(B, theirs(A), { agents: [] }).owners });
  assert.deepEqual([guess.owners.get(41).id, who(look(B, theirs(A), { before: guess.owners }).owners, 42)], [null, ['supervisor', 'alpha', 'supervisor']]);
  // one that the other's job started: each has what it started, whatever folder that is in
  const inner = look(B, [init, TMUX, ...pane(20, 'claude', role), p(30, 21, 'bash up.sh', { env: role, cwd: A }), a(41, 30, 'claude', { env: role, cwd: C }), p(42, 41, 'node t.mjs', { env: role, cwd: C }), p(43, 30, 'node beside.mjs', { env: role, cwd: C })]);
  assert.deepEqual(names(inner.owners), { 'supervisor alpha': [30, 43], 'supervisor gamma': [42] });
  // given but not read yet: it is no one's, and nothing that it starts is the other's
  const late = [init, TMUX, ...pane(20, 'claude', role), p(30, 21, 'bash up.sh', { env: role, cwd: A }), a(41, 30, 'claude', { env: worker('kit-9', C) }), p(42, 41, 'node t.mjs', { env: worker('kit-9', C) })], dark = late.map((x) => (x.pid === 41 ? { ...x, env: null } : x));
  for (const before of [new Map(), look(B, late.slice(0, 5)).owners, look(B, late, { agents: given(late.slice(0, 4)) }).owners]) {
    const one = look(B, dark, { before });
    assert.deepEqual([one.owners.get(41).id, names(look(B, late, { before: one.owners }).owners)], [null, { 'supervisor alpha': [30], 'worker gamma': [42] }]);
  }
  // a job that names another project, ticket, feature or kind, for as long as it lives
  const w = worker('kit-1-a');
  for (const [mine, kind] of [[role, 'supervisor'], [w, 'worker'], [{ HOME: A, ROLE: 'planner', FEATURE: 'f' }, 'planner']]) for (const sets of [{ HOME: C }, { ...worker('kit-2-b', C) }, { ROLE: 'planner', HOME: C, FEATURE: 'g' }, { ROLE: 'session', THREAD: 't-1' }, { ROLE: 'supervisor' }, { RECURRING: `5:${AT}:nightly` }]) {
    const has = { env: { ...mine, ...sets }, cwd: C }, what = `${kind}, ${JSON.stringify(sets)}`;
    const base = [init, TMUX, ...pane(20, 'claude', mine)], one = look(B, [...base, p(30, 21, 'bash x.sh', has), p(31, 30, 'node huge.mjs', has)]);
    assert.deepEqual(names(one.owners), { [`${kind} alpha`]: [30, 31] }, what);
    const left = look(B, [...base, p(31, 1, 'node huge.mjs', has)], { before: one.owners });
    assert.deepEqual(names(left.owners), { [`${kind} alpha`]: [31] }, `${what}, left behind`);
    // what a tmux there starts goes by its own markers
    const deep = look(B, [...base, p(30, 21, 'tmux: server', has), p(31, 30, '-bash', has), p(32, 31, 'node huge.mjs', { env: worker('kit-3-c', C), cwd: C })]);
    assert.deepEqual(who(deep.owners, 32), ['worker', 'gamma', 'kit-3-c'], `${what}, in a tmux`);
  }
  // the owner's session too, and one that isn't known to be a check's yet is the check's as soon as it is
  const mine = { ROLE: 'session', THREAD: 't-1', HOME: A };
  assert.deepEqual(who(look(B, [init, TMUX, ...pane(20, 'claude', mine), p(30, 21, 'node t.mjs', { env: { ...mine, ...w } })]).owners, 30), ['owner', 'alpha', 't-1']);
  const mark = { env: { ...w, RECURRING: `30:${AT}:links` } }, run = [init, TMUX, ...pane(20, 'claude', w), p(30, 21, 'node devteam.mjs recurring run --due', { env: w }), p(31, 30, 'sh -c x', mark), p(32, 31, 'node slow.mjs', mark)];
  const blind = look(B, run.map((x) => (x.pid === 31 ? { ...x, env: null } : x)));
  assert.deepEqual(names(look(B, run, { before: blind.owners }).owners), { 'worker alpha': [30], 'check alpha': [31, 32] });
  // a thread's session resumed in the tmux server it started keeps its name
  const from = { THREAD: 't-1', HOME: A };
  for (const agents of [[], undefined]) assert.deepEqual(who(look(B, [init, p(10, 1, 'tmux: server', { env: from }), p(20, 10, '-bash', { env: from }), a(21, 20, 'claude', { env: { ...from, ROLE: 'session' }, cwd: A })], agents ? { agents } : {}).owners, 21), ['owner', 'alpha', 't-1']);
});

test('O13 an agent is one that is given, and what it starts has its session, whatever any of them is called and whatever a look misses', () => {
  const B = part('owner', 'sessions'), env = worker('kit-1-a'), init = p(1, 0, 'tini -- x');
  // what each of them sets says another session, so only where it was seen makes it this one's
  const far = worker('kit-9-b', C), e = (pid, ppid, words, start = 2000 * pid) => p(pid, ppid, words, { env, start }), j = (...args) => ({ ...e(...args), env: far });
  // what the pane's shell started, down to the agent, which is the last
  const chains = [
    ['claude --settings x'], ['/opt/bin/zork run'], ['node /opt/zork.js'], ['node /usr/lib/bin/codex', '/usr/lib/codex-linux/codex'], ['npm exec @anthropic-ai/claude-code', 'sh -c claude', 'claude'],
    ['uvx --from aider-chat aider', 'python /x/bin/aider'], ['ccswap run', 'zork'], ['bash', 'claude'], ['claude', 'node --no-warnings /x/bin/claude'], ['codex', 'sh -c codex', 'codex'], ['node /x/lib/cli.js'],
  ];
  for (const words of chains) {
    const what = words.join(' > '), chain = words.map((w, i) => e(21 + i, 20 + i, w)), last = chain.at(-1);
    // what it starts at once, by an agent's name and by any other
    const jobs = [j(40, last.pid, 'bash job.sh', last.start), j(41, 40, 'node t.mjs', 95100), j(42, last.pid, 'claude -p hi', 95200), j(43, last.pid, 'timeout 600 node stress.mjs claude', 95300)];
    const all = [init, p(10, 1, 'tmux: server'), p(20, 10, '-bash'), ...chain, ...jobs], agents = given([{ ...last, agent: true }]), its = [...chain, ...jobs].map((x) => x.pid);
    const gone = (...pids) => (xs) => xs.filter((x) => !pids.includes(x.pid)).map((x) => (pids.includes(x.ppid) ? { ...x, ppid: 1 } : x));
    const blank = (pid, key) => (xs) => xs.map((x) => (x.pid === pid ? { ...x, [key]: null } : x));
    const hide = (pid) => (xs) => xs.filter((x) => x.pid !== pid), same = (xs) => xs;
    const ways = [[same], [gone(10)], [gone(10, 20)], [same, gone(10, 20)], [hide(20), gone(10, 20)], ['restart', same, 'restart', gone(10, 20)], [same, 'not given', same, gone(10, 20)]];
    for (const key of ['env', 'words', 'cwd']) for (const pid of [20, 21, last.pid]) ways.push([same, blank(pid, key), gone(10, 20)]);
    for (const pid of [20, 21, last.pid]) ways.push([blank(pid, 'cwd'), gone(10, 20)]);
    for (const [n, way] of ways.entries()) {
      let before = new Map(), now = agents, at;
      for (const step of way) {
        if (step === 'restart') { before = new Map(); continue; }
        if (step === 'not given') { now = []; continue; }
        at = look(B, step(all), { before, agents: now }); before = at.owners;
      }
      assert.deepEqual([of(at.owners, 'kit-1-a'), only(at.sessions, 'kit-1-a').agents], [its, [last.pid]], `${what}, way ${n}`);
    }
    // given while its command line can't be read, it has what it starts at once; and so has what is under one of no environment
    assert.deepEqual(of(look(B, blank(last.pid, 'words')(all), { agents }).owners, 'kit-1-a'), its, `${what}, unread`);
    assert.deepEqual(of(look(B, blank(40, 'env')(all), { agents }).owners, 'kit-1-a'), its, `${what}, no environment`);
    // it stays the agent when its command line can't be read at that look, or couldn't be at the one that gave it
    const dark = blank(last.pid, 'words')(all);
    for (const looks of [[all, dark, all], [dark, all], [dark, dark, all], ['fork', dark, all]]) { let before; if (looks[0] === 'fork') { looks.shift(); before = look(B, all.map((x) => (x.pid === last.pid ? { ...x, words: ['bash', 'x.sh'] } : x)), { agents: [] }).owners; } for (const [i, table] of looks.entries()) { const at = look(B, table, { before, agents: i ? [] : agents }); before = at.owners; assert.equal(before.get(last.pid).agent, true, what); } }
    // an old agent that had its process id is in the list too, before or after it
    for (const both of [[agents[0], { pid: last.pid, start: 5 }], [{ pid: last.pid, start: 5 }, agents[0]]]) assert.deepEqual(of(look(B, all, { agents: both }).owners, 'kit-1-a'), its, what);
    // with no agent given, or one that had its process id, none is known, and all goes by its markers
    for (const other of [[], [{ pid: last.pid, start: last.start - 1 }]]) {
      const { owners, sessions } = look(B, all, { agents: other });
      assert.deepEqual([of(owners, 'kit-1-a'), of(owners, 'kit-9-b'), only(sessions, 'kit-1-a').agents], [chain.map((x) => x.pid), jobs.map((x) => x.pid), []], what);
    }
  }
});

test('O14 a child given in the middle of its fork is no agent once it runs something else', () => {
  const B = part('owner'), init = p(1, 0, 'tini -- x');
  for (const [mine, cwd] of [[worker('kit-1-a'), A], [{ ROLE: 'supervisor' }, C]]) for (const words of ['bash job.sh', 'claude -p hi', 'tmux new', 'postgres -D /x', 'node docs/devteam/scripts/devteam.mjs hub']) {
    const top = [init, TMUX, ...pane(20, 'claude --x', mine)], has = { env: mine, cwd }, kit9 = { env: worker('kit-9-b', C), cwd: C }, what = `${mine.ROLE}, ${words}`;
    const fork = look(B, [...top, a(30, 21, 'claude --x', { env: mine, cwd: A })]), now = [...top, p(30, 21, words, has), p(31, 30, '-bash', kit9), p(32, 31, 'claude', kit9)];
    // what a tmux, a database or a server starts goes by its markers; what anything else does is its agent's session's
    const theirs = B.apart(words.split(' ')) ? ['worker', 'gamma', 'kit-9-b'] : who(fork.owners, 21), is = (at) => [at.owners.get(30).agent, at.owners.get(30).id, who(at.owners, 31), who(at.owners, 32)];
    const want = [false, fork.owners.get(21).id, theirs, theirs];
    assert.deepEqual([fork.owners.get(30).agent, ...is(look(B, now, { before: fork.owners }))], [true, ...want], what);
    // its command line can't be read at the look between, with something under it already
    const dim = look(B, now.map((x) => (x.pid === 30 ? { ...x, words: null } : x)), { before: fork.owners });
    assert.equal(dim.owners.get(30).agent, true, what);
    assert.deepEqual(is(look(B, now, { before: dim.owners })), want, `${what}, unread between`);
    // a tmux, a database or a server is never one, also when it is given still
    if (B.apart(words.split(' '))) assert.deepEqual(is(look(B, now, { before: fork.owners, agents: given([...top, a(30, 21, 'x')]) })), want, `${what}, given still`);
  }
  // given again while it can't be read, after it was another program: it isn't held to what that one ran
  const env = worker('kit-1-a'), run = (words) => [p(1, 0, 'tini -- x'), TMUX, p(20, 10, '-bash', { cwd: A }), p(21, 20, 'x', { env, cwd: A, words })], me = [{ pid: 21, start: 42000 }];
  let was = new Map();
  for (const [words, agents] of [[['claude'], me], [['vim'], []], [null, me], [['claude'], []]]) was = look(B, run(words), { agents, before: was }).owners;
  assert.equal(was.get(21).agent, true);
});

test('O15 what a tmux, a database or a devteam server starts goes by its own markers, also once that has gone', () => {
  const B = part('owner'), w = worker('kit-1-a'), k = worker('kit-9-b', C), init = p(1, 0, 'tini -- x'), mine = ['worker', 'alpha', 'kit-1-a'], theirs = ['worker', 'gamma', 'kit-9-b'];
  for (const words of ['tmux -L x new', 'postgres -D /x', 'node docs/devteam/scripts/devteam.mjs hub']) for (const [env, want] of [[w, mine], [k, theirs]]) {
    const run = [init, TMUX, ...pane(20, 'claude', w), p(30, 21, 'tini -s -- npm test', { env: w })];
    const procs = (up) => [...run, ...(up === 31 ? [p(31, 30, words, { env: w })] : []), p(32, up, 'bash', { env }), p(33, 32, 'claude', { env }), p(34, 33, 'node t.mjs', { env })];
    const is = (at) => [32, 33, 34].map((x) => who(at.owners, x)), all = Array(3).fill(want), one = look(B, procs(31));
    assert.deepEqual([who(one.owners, 31), ...is(one)], [mine, ...all], words);
    // it has gone, to the machine's first process or to a job that takes orphans over; and what starts there after
    for (const up of [1, 30]) { let before = one.owners; for (let n = 0; n < 3; n++) { const at = look(B, [...procs(up), ...(n ? [p(35, 34, 'node new.mjs', { env })] : [])], { before }); before = at.owners; assert.deepEqual([...is(at), ...(n ? [who(before, 35)] : [])], n ? [...all, want] : all, `${words}, left to ${up}, look ${n}`); } }
    // it can't be read, or is missing, at the first look
    for (const lost of [procs(31).map((x) => (x.pid === 31 ? { ...x, words: null } : x)), procs(31).filter((x) => x.pid !== 31)]) { const first = look(B, lost); for (const at of [first, look(B, procs(31), { before: first.owners }), look(B, procs(1), { before: first.owners })]) assert.deepEqual(is(at), all, `${words}, not seen`); }
  }
  // first seen between its fork and its exec, as any program; then it can't be read, and something is under it
  for (const words of ['tmux -L x new', 'postgres -D /x']) {
    const at = (w31, kids = []) => [init, TMUX, ...pane(20, 'claude', w), p(30, 21, 'bash t.sh', { env: w }), { ...p(31, 30, 'x', { env: w }), words: w31 }, ...kids], kids = [p(32, 31, 'bash', { env: k })];
    const dim = look(B, at(null, kids), { before: look(B, at(['bash', 't.sh'])).owners });
    for (const x of [dim, look(B, at(words.split(' '), kids), { before: dim.owners })]) assert.deepEqual(who(x.owners, 32), theirs, `${words}, forked`);
  }
  const kinds = {
    tmux: ['tmux -S /x/s new-session -d', 'tmux.distrib new-session', 'tmux: server'],
    database: ['/usr/lib/postgresql/17/bin/postgres -D /x', 'postgres: checkpointer', 'mysqld', 'mongod --dbpath /x', 'redis-server *:6379'],
    server: ['node docs/devteam/scripts/devteam.mjs hub', 'node /x/docs/devteam/scripts/cli.mjs dashboard', '/usr/local/bin/node /opt/devteam/gateway.mjs serve', 'node --import ./x.mjs docs/devteam/scripts/devteam.mjs hub', 'node --import ./x.mjs docs/devteam/scripts/cli.mjs hub', 'node --max-old-space-size=4096 --require x /opt/devteam/gateway.mjs serve', 'node --max-old-space-size=4096 /x/scripts/devteam.mjs dashboard', 'node --disable-warning ExperimentalWarning /k/scripts/devteam.mjs hub', 'node --dns-result-order ipv4first --watch-path /r /r/cloud/gateway.mjs serve', 'node --inspect /opt/devteam/cli.mjs hub'],
    // the kit's path as another script's argument makes no server
    null: ['node docs/devteam/scripts/devteam.mjs status', 'node app/gateway.mjs', 'psql -c x', 'bash postgres.sh', 'tmuxinator', 'node hub', 'node stress.mjs cloud/gateway.mjs', 'node --check /r/cloud/gateway.mjs', 'node scripts/loop.mjs docs/devteam/scripts/devteam.mjs hub', 'node -e x docs/devteam/scripts/devteam.mjs hub', 'node --import x stress.mjs /opt/devteam/gateway.mjs'],
  };
  for (const [kind, all] of Object.entries(kinds)) for (const words of all) assert.equal(String(B.apart(words.split(' '))), kind, words);
});

test('O16 one agent inside another\'s session, or inside a check, has its own, and so has what it starts', () => {
  const B = part('owner', 'sessions'), init = p(1, 0, 'tini -- x'), sup = { ROLE: 'supervisor' }, w = worker('kit-1-a'), mark = { ...w, RECURRING: `5:${AT}:nightly` };
  const up = (agent) => [init, TMUX, ...pane(20, 'claude', sup), p(30, 21, 'bash up.sh', { env: sup, cwd: A }), { ...p(31, 30, 'claude', { env: w, cwd: C }), agent }, p(32, 31, 'node t.mjs', { env: w, cwd: C })];
  const night = (agent) => [init, p(5, 1, 'node devteam.mjs recurring', { cwd: A }), p(6, 5, 'sh -c x', { env: mark, cwd: A }), { ...p(7, 6, 'claude', { env: mark, cwd: A }), agent }, p(8, 7, 'node t.mjs', { env: mark, cwd: A })];
  // not given, it is part of what started it
  assert.deepEqual([names(look(B, up(false)).owners), names(look(B, night(false)).owners)], [{ 'supervisor alpha': [30, 31, 32] }, { 'check alpha': [6, 7, 8] }]);
  assert.deepEqual([up, night].map((x) => { const { owners } = look(B, x(true)); return [names(owners), ...(owners.has(31) ? [who(owners, 31)] : [who(owners, 7)])]; }), [[{ 'supervisor alpha': [30], 'worker alpha': [32] }, ['worker', 'alpha', 'kit-1-a']], [{ 'check alpha': [6], 'worker alpha': [8] }, ['worker', 'alpha', 'kit-1-a']]]);
  // two of one session, the second an exact restart under the first or a job's
  const again = [init, TMUX, ...pane(20, 'claude', w), a(23, 21, 'claude', { env: w }), p(30, 21, 'bash x.sh', { env: w }), a(31, 30, 'claude', { env: w }), p(33, 30, 'claude -p hi', { env: w })];
  assert.deepEqual([...look(B, again).sessions.values()].map((s) => [s.name, s.processes, s.agents]), [['kit-1-a', 5, [21, 23, 31]]]);
});

test('O17 what the document\'s section 10 names counts where it says', () => {
  const B = part('owner'), w = worker('kit-1-a'), k = worker('kit-9-b', C), init = p(1, 0, 'tini -- x'), agent = pane(20, 'claude', w), mine = ['worker', 'alpha', 'kit-1-a'];
  // a job that takes orphans over has what another session's pane left, when no look saw that in its tmux
  const job = p(30, 21, 'tini -s -- npm test', { env: w }), left = (up) => [p(32, up, '-bash', { env: k }), p(33, 32, 'claude', { env: k })];
  const taken = look(B, [init, TMUX, ...agent, job, ...left(30)]);
  assert.deepEqual([who(taken.owners, 32), who(taken.owners, 33)], [mine, mine]);
  // but not its agent, when that is given
  assert.deepEqual(who(look(B, [init, TMUX, ...agent, job, left(30)[0], { ...left(30)[1], agent: true }]).owners, 33), ['worker', 'gamma', 'kit-9-b']);
  // a supervisor with no agent given, whose tmux server a check that still runs started, and which has gone
  const mark = { ROLE: 'supervisor', RECURRING: `5:${AT}:nightly` };
  const lost = look(B, [init, p(5, 1, 'node devteam.mjs recurring'), p(20, 1, '-bash', { env: { RECURRING: mark.RECURRING }, cwd: A }), p(21, 20, 'claude', { env: mark, cwd: A })]);
  assert.deepEqual(who(lost.owners, 21), ['check', 'alpha', 'nightly']);
  // with a devteam server in it, what that starts too, though not its agent once that is given
  const hub = look(B, [init, p(5, 1, 'node devteam.mjs recurring'), p(20, 1, '-bash', { env: { RECURRING: mark.RECURRING }, cwd: A }), a(21, 20, 'claude', { env: mark, cwd: A }), p(22, 21, 'node docs/devteam/scripts/devteam.mjs hub', { env: mark, cwd: A }), p(23, 22, 'node x.mjs', { env: mark, cwd: A })]);
  assert.deepEqual([21, 22, 23].map((x) => who(hub.owners, x)[0]), ['supervisor', 'supervisor', 'check']);
  // between a supervisor's shell and its agent, with a server that has the role: as the server
  const role = { env: { ROLE: 'supervisor' } }, above = look(B, [init, p(10, 1, 'tmux: server', { ...role, cwd: A }), p(20, 10, '-bash', { ...role, cwd: C }), p(21, 20, 'ccswap run', { ...role, cwd: C }), a(22, 21, 'claude', { ...role, cwd: C })]);
  assert.deepEqual([21, 22].map((x) => who(above.owners, x)[1]), ['alpha', 'gamma']);
  // a check's orphan first seen after its parent and its runner ended
  assert.deepEqual(who(look(B, [init, p(60, 1, 'node slow.mjs', { env: mark, cwd: A })]).owners, 60), ['supervisor', 'alpha', 'supervisor']);
  // an empty environment straight under a check's runner, and one that cleared its own and left before it was seen
  assert.deepEqual([who(look(B, [init, p(5, 1, 'node devteam.mjs recurring', { cwd: A }), p(6, 5, 'sh -c x', { env: null, cwd: A })]).owners, 6), who(look(B, [init, p(70, 1, 'node x.mjs', { env: null })]).owners, 70)], Array(2).fill(['none', null, null]));
  // a runner has the id that the tmux server's marker names, of one that ended long ago: what it starts is that check's
  const old = { RECURRING: `30:${AT}:old` }, has = { env: { ...old, ...w }, cwd: A };
  const reused = look(B, [init, p(10, 1, 'tmux: server', { env: old }), p(20, 10, '-bash', { env: old }), a(21, 20, 'claude', has), p(30, 21, 'node devteam.mjs recurring run --due', has), p(31, 30, 'node x.mjs', has), p(32, 21, 'node y.mjs', has)]);
  assert.deepEqual([31, 32].map((x) => who(reused.owners, x)), [['check', 'alpha', 'old'], mine]);
  // a supervisor's orphan in no project's folder, whose server has another project's home, and one whose folder is read late
  const homed = { THREAD: 't-1', HOME: C }, orphan = (cwd) => [init, p(10, 1, 'tmux: server', { env: homed }), p(50, 1, 'node left.mjs', { env: { ...homed, ROLE: 'supervisor' }, cwd })];
  const unread = look(B, orphan(null));
  assert.deepEqual([look(B, orphan('/tmp/x')), unread, look(B, orphan(A), { before: unread.owners })].map((x) => who(x.owners, 50)), [['none', null, null], ['none', null, null], ['supervisor', 'alpha', 'supervisor']]);
  // a check with a home of its own is one check, under its runner and first seen after it left that
  const own = { env: { ROLE: 'supervisor', HOME: A, RECURRING: `5:${AT}:nightly` }, cwd: '/x' }, two = look(B, [init, p(5, 1, 'node devteam.mjs recurring'), p(6, 5, 'sh -c x', own), p(7, 1, 'node slow.mjs', own)]).owners;
  assert.deepEqual([who(two, 7), two.get(7).id], [['check', 'alpha', 'nightly'], two.get(6).id]);
  // a supervisor whose server has gone, and had the marker of a check that has ended and another project's home
  const ended = { env: { HOME: C, RECURRING: `99:${AT}:nightly` }, cwd: A };
  assert.deepEqual(who(look(B, [init, p(20, 1, '-bash', ended), p(21, 20, 'claude', { env: { ...ended.env, ROLE: 'supervisor' }, cwd: A })]).owners, 21), ['supervisor', 'alpha', 'supervisor']);
  // a responder's and a thread's orphan with the marker of a check that still runs
  for (const env of [{ ROLE: 'responder' }, { ROLE: 'session', THREAD: 't-1' }]) assert.equal(who(look(B, [init, p(5, 1, 'node devteam.mjs recurring'), p(50, 1, 'node left.mjs', { env: { HOME: A, RECURRING: `5:${AT}:nightly`, ...env } })]).owners, 50)[0], 'check');
  // a supervisor not given, whose server a running check started and which has gone: what is in a tmux that it starts later
  const sup = { env: { ROLE: 'supervisor', RECURRING: `5:${AT}:nightly` }, cwd: A }, gone = [init, p(5, 1, 'node devteam.mjs recurring'), p(20, 1, '-bash', { ...sup, env: { RECURRING: sup.env.RECURRING } }), p(21, 20, 'claude', sup)];
  const inner = look(B, [...gone, p(22, 21, 'tmux: server', sup), p(23, 22, '-bash', sup)], { before: look(B, gone).owners }).owners;
  assert.deepEqual([who(inner, 21)[0], who(inner, 23)[0]], ['check', 'none']);
  // and a supervisor's orphan
  const alone = [init, p(5, 1, 'node devteam.mjs recurring'), p(50, 1, 'node left.mjs', sup)];
  const under = look(B, [...alone, p(51, 50, 'tmux: server', sup), p(52, 51, '-bash', sup)], { before: look(B, alone).owners }).owners;
  assert.deepEqual([who(under, 50)[0], who(under, 52)[0]], ['check', 'none']);
  // what runs between the pane's shell and a given agent, and what is in a tmux that it, or a shell in the agent's database, starts later
  const mid = [...gone.slice(0, 3), p(24, 20, 'sh -c agent', sup), a(21, 24, 'claude', sup), p(25, 21, 'postgres -D x', sup), p(26, 25, 'sh -c y', sup)], old5 = look(B, mid, { agents: given(mid) }).owners;
  const deep = look(B, [...mid, p(27, 24, 'tmux: server', sup), p(28, 27, '-bash', sup), p(29, 26, 'tmux: server', sup), p(30, 29, '-bash', sup)], { agents: given(mid), before: old5 }).owners;
  assert.deepEqual([20, 21, 24, 26, 28, 30].map((x) => who(deep, x)[0]), ['check', 'supervisor', 'check', 'check', 'none', 'none']);
  // a tmux that a check started after its runner had ended is no part of the check, and nor is what is in it
  const ran = [init, p(5, 1, 'node devteam.mjs recurring'), p(6, 5, 'sh -c x', sup)], still = [init, p(6, 1, 'sh -c x', sup), p(7, 6, 'tmux: server', sup), p(8, 7, '-bash', sup)];
  const ends = look(B, still, { before: look(B, ran).owners }).owners;
  assert.deepEqual([who(ends, 6)[0], who(ends, 8)[0]], ['check', 'none']);
  // with that server there, it and what is in its tmux are the supervisor's, given or not, while the check runs and after
  const up = [init, p(5, 1, 'node devteam.mjs recurring'), p(10, 1, 'tmux: server', { env: { RECURRING: sup.env.RECURRING } }), p(20, 10, '-bash', { env: { RECURRING: sup.env.RECURRING }, cwd: A }), a(21, 20, 'claude', sup)], more = [...up, p(22, 21, 'tmux: server', sup), p(23, 22, '-bash', sup)];
  for (const agents of [given(up), []]) for (const on of [(t) => t, (t) => t.filter((x) => x.pid !== 5)]) assert.deepEqual([21, 23].map((x) => who(look(B, on(more), { agents, before: look(B, on(up), { agents }).owners }).owners, x)), Array(2).fill(['supervisor', 'alpha', 'supervisor']));
  // the operator's orphan with a thread, or the marker of a check that still runs, of its tmux server
  for (const [more, want] of [[homed, ['owner', 'gamma', 't-1']], [{ RECURRING: `5:${AT}:nightly`, HOME: A }, ['check', 'alpha', 'nightly']]]) assert.deepEqual(who(look(B, [init, p(5, 1, 'node devteam.mjs recurring'), p(50, 1, 'node left.mjs', { env: { ...more, ROLE: 'operator' } })]).owners, 50), want);
  // a responder's orphan with the thread that its tmux server had
  assert.deepEqual(who(look(B, [init, p(50, 1, 'node left.mjs', { env: { ...homed, HOME: A, ROLE: 'responder' } })]).owners, 50), ['owner', 'alpha', 't-1']);
  // someone's own terminal in a tmux server that a worker started
  const term = (up) => [init, TMUX, ...agent, p(60, up, 'tmux: server', { env: w }), p(61, 60, '-bash', { env: w })], saw = look(B, term(21)).owners;
  // after a restart it depends on whether the server has the session's markers, which the kit takes out of those it starts
  const plain = term(1).map((x) => (x.pid >= 60 ? { ...x, env: { HOME: A } } : x));
  assert.deepEqual([who(look(B, term(1), { before: saw }).owners, 61), who(look(B, term(1)).owners, 61), who(look(B, plain).owners, 61)], [mine, mine, ['none', null, null]]);
  // an orphan never seen under its agent is taken at its markers' word; a supervisor's has the project its folder is in
  assert.deepEqual([who(look(B, [init, TMUX, ...agent, p(40, 1, 'node t.mjs', { env: k })]).owners, 40), ...[C, '/tmp'].map((cwd) => who(look(B, [init, p(40, 1, 'node t.mjs', { env: { ROLE: 'supervisor' }, cwd })]).owners, 40))], [['worker', 'gamma', 'kit-9-b'], ['supervisor', 'gamma', 'supervisor'], ['none', null, null]]);
});

test('S1 a session\'s totals: its processes, its private memory and its agents', () => {
  const B = part('owner', 'sessions'), init = p(1, 0, 'tini -- x'), w = worker('kit-1-a');
  const procs = [init, TMUX, ...pane(20, 'claude', w), p(22, 21, 'bash big.sh', { memory: 900 * MB }), p(23, 22, 'tmux -L x new', { env: w }), p(24, 23, 'bash', { memory: null }), p(40, 1, 'node left.mjs', { env: w }), ...pane(50, 'claude', worker('kit-2-b', C)), p(60, 1, 'node none.mjs', { memory: GB })];
  const { owners, sessions } = look(B, procs);
  assert.deepEqual([...sessions.values()], [
    { id: B.id('worker', A, 'kit-1-a'), kind: 'worker', project: 'alpha', name: 'kit-1-a', processes: 5, memory: 903 * MB, agents: [21] },
    { id: B.id('worker', C, 'kit-2-b'), kind: 'worker', project: 'gamma', name: 'kit-2-b', processes: 1, memory: MB, agents: [51] },
  ]);
  assert.deepEqual([...sessions.keys()], [...sessions.values()].map((s) => s.id));
  // one that this look missed is not counted, and a kind that nothing is stopped of is
  assert.equal(only(look(B, procs.filter((x) => x.pid !== 22), { before: owners }).sessions, 'kit-1-a').processes, 4);
  for (const env of [{ HOME: A, ROLE: 'session', THREAD: 't-1' }, { HOME: A, ROLE: 'responder' }, { ROLE: 'operator' }]) assert.deepEqual([...look(B, [TMUX, ...pane(20, 'claude', env), p(22, 21, 'node huge.mjs', { memory: 60 * GB }), p(23, 1, 'node huge.mjs', { env, memory: 60 * GB })]).sessions.values()].map((s) => [s.processes, s.memory, s.agents]), [[3, 120 * GB + MB, [21]]], JSON.stringify(env));
});

test('B1 the defaults on a 96 GB and an 8 GB machine are the design\'s', () => {
  const B = part('bounds');
  const plain = { off: false, processes: 800, temp: 12 * GB, tmp: 512 * MB, set: [], problem: null };
  assert.deepEqual(B.bounds(null, { memory: 96 * GB, volume: 1000 * GB, tmpLimit: 2 * GB }), { ...plain, memory: 16 * GB, marks: { tmp: GB, volume: 50 * GB, memory: Math.floor(96 * GB * 0.85) } });
  assert.deepEqual(B.bounds(null, { memory: 8 * GB, volume: 200 * GB }), { ...plain, memory: 4 * GB, marks: { tmp: null, volume: 20 * GB, memory: Math.floor(8 * GB * 0.85) } });
  assert.deepEqual(B.bounds(null), { ...plain, memory: 4 * GB, marks: { tmp: null, volume: null, memory: null } });
});

test('B2 the operator\'s numbers are taken; a torn, empty or wrong-typed file gives the defaults and says so', () => {
  const B = part('bounds');
  const box = { memory: 96 * GB, volume: 1000 * GB, tmpLimit: 2 * GB }, plain = B.bounds(null, box);
  const all = { v: 1, off: true, processes: 30, memory: 5, temp: 6, tmp: 7, marks: { tmp: 8, volume: 9, memory: 10 } };
  const { v, ...values } = all;
  assert.deepEqual(B.bounds(JSON.stringify(all), box), { ...values, set: ['off', 'processes', 'memory', 'temp', 'tmp', 'marks.tmp', 'marks.volume', 'marks.memory'], problem: null });
  for (const [text, says] of [['', /empty/], [' \n', /empty/], ['{"v":1,"processes":3', /not JSON/], ['null', /not a session-bounds@1/], ['[1]', /not a session-bounds@1/], ['7', /not a session-bounds@1/], ['{"processes":30}', /not a session-bounds@1/], ['{"v":2,"processes":30}', /not a session-bounds@1/]]) {
    const { problem, ...rest } = B.bounds(text, box), { problem: none, ...want } = plain;
    assert.deepEqual(rest, want, text);
    assert.match(problem, says, text);
  }
  for (const k of ['processes', 'memory', 'temp', 'tmp']) for (const bad of ['600', 0, -1, 1.5, null, true, [5], { n: 5 }]) {
    const b = B.bounds(JSON.stringify({ v: 1, [k]: bad }), box);
    assert.deepEqual([b[k], b.set], [plain[k], []], `${k}: ${JSON.stringify(bad)}`);
    assert.ok(b.problem.includes(k), `${k} is named`);
  }
  for (const k of ['tmp', 'volume', 'memory']) { const b = B.bounds(JSON.stringify({ v: 1, marks: { [k]: '9' } }), box); assert.deepEqual(b.marks, plain.marks); assert.ok(b.problem.includes(`marks.${k}`)); }
  assert.match(B.bounds('{"v":1,"marks":5}', box).problem, /marks/);
  // one wrong value never undoes the others: off stays off
  const one = B.bounds('{"v":1,"off":true,"processes":"x","tmp":9}', box);
  assert.deepEqual([one.off, one.processes, one.tmp], [true, 800, 9]);
  assert.equal(B.bounds('{"v":1,"off":"yes"}', box).off, false);
});

const NAME = 'kit-1-a';
const good = (B) => ({ type: 'stop', at: '2026-12-28T10:00:00.000Z', session: B.id('worker', A, NAME), kind: 'worker', name: NAME, over: 'processes', mark: 'memory', used: 612, bound: 600, processes: 580, bytes: 5, dry: true });

test('L1 a line holds only the contract\'s fields: a command line, an environment value or a path in any of them is left out', () => {
  const B = part('line', 'id');
  const ctx = { roots };
  assert.deepEqual(B.line(good(B), ctx), { v: 1, type: 'stop', at: '2026-12-28T10:00:00.000Z', session: B.id('worker', A, NAME), kind: 'worker', project: 'alpha', name: NAME, over: 'processes', mark: 'memory', used: 612, bound: 600, processes: 580, bytes: 5, dry: true });
  const peak = { type: 'peak', at: '2026-12-28T10:00:00Z', session: B.id('service', null, 'operator'), kind: 'service', name: 'operator', processes: 3, memory: 4, temp: 5, tmp: 6 };
  assert.deepEqual(B.line(peak, ctx), { v: 1, ...peak });
  const bads = { 'a command line': 'node zq.mjs --token zq', 'an environment value': 'zqhunter2', 'a path': '/home/zq/plans.pdf' };
  const fields = { stop: ['v', 'type', 'at', 'session', 'kind', 'project', 'name', 'over', 'mark', 'used', 'bound', 'processes', 'bytes', 'dry', 'words', 'cmdline', 'env', 'cwd', 'path', '__proto__'], peak: ['v', 'type', 'at', 'session', 'kind', 'project', 'name', 'processes', 'memory', 'temp', 'tmp', 'words', '__proto__'] };
  for (const g of [good(B), peak]) for (const f of fields[g.type]) for (const [what, bad] of Object.entries(bads)) for (const value of [bad, [bad], { [bad]: bad }, { toString: () => bad }]) {
    const o = { ...g };
    Object.defineProperty(o, f, { value, enumerable: true, configurable: true });
    const l = B.line(o, ctx);
    assert.doesNotMatch(JSON.stringify(l), /zq/, `${g.type}.${f} given ${what}`);
    if (!['type', 'at', 'session', 'kind'].includes(f)) assert.ok(l, `${f} given ${what}: there is still a line`);
  }
  // a name that is this very session's, as when both come from one entry of owner, and that holds what is no name
  for (const [what, bad] of Object.entries(bads).filter(([k]) => k !== 'an environment value').concat([['an environment value', 'zq=Hunter2']])) { const l = B.line({ ...good(B), session: B.id('worker', A, bad), name: bad }, ctx); assert.deepEqual([l.project, 'name' in l], ['alpha', false], what); }
  assert.equal(B.line(good(B), { roots: [{ root: `${A}/`, name: 'alpha' }] }).project, 'alpha');
  // a listed word inside something else is not that word
  for (const [f, was] of [['type', 'stop'], ['kind', 'worker'], ['over', 'processes'], ['mark', 'memory'], ['name', NAME]]) { const l = B.line({ ...good(B), [f]: [was] }, ctx); assert.ok(l === null || !(f in l), f); }
  assert.equal(B.line({ ...good(B), over: undefined, mark: undefined }, ctx), null, 'a stop says over what');
  for (const bad of [null, [], 'x', undefined]) assert.equal(B.line(bad, ctx), null);
});

test('L2 the file is read past a torn line, and a newer kind of line is left out', () => {
  const B = part('read', 'line');
  const l = JSON.stringify(B.line(good(B), { roots }));
  const { lines, skipped } = B.read(`${l}\n{"v":1,"type":"st\n\n${l.replace('"v":1', '"v":2')}\n${l.replace('"stop"', '"later"')}\n[]\n${l}\n`);
  assert.deepEqual([lines.length, skipped], [2, 3]);
  // a stop with no session or time is skipped; a newer type needs neither; a newer key stays
  const o = JSON.parse(l), without = (k) => JSON.stringify({ ...o, [k]: undefined });
  assert.deepEqual([without('session'), without('at'), JSON.stringify({ ...o, at: 'today' }), without('type'), '{"v":1,"type":"note"}'].map((t) => B.read(t).skipped), [1, 1, 1, 1, 0]);
  assert.deepEqual(B.read(JSON.stringify({ ...o, later: 5 })).lines, [{ ...o, later: 5 }]);
  assert.deepEqual(B.read(null), { lines: [], skipped: 0 });
});

const T0 = Date.parse('2026-12-28T00:00:00Z'), MIN = 60000, HOUR = 60 * MIN;
const iso = (ms) => new Date(ms).toISOString();
const W = { id: 'aaaaaaaa', kind: 'worker' };
const stop = (min, more = {}) => ({ v: 1, type: 'stop', at: iso(T0 + min * MIN), session: W.id, kind: 'worker', over: 'processes', ...more });
const ask = (B, facts, who2 = W) => { const r = B.held(who2, { now: T0 + 5 * HOUR, ...facts }); return [r.held, r.why, r.count, r.of]; };

test('H1 the third counted stop in 6 hours holds a worker or a planner, and nothing but a clear ends it', () => {
  const B = part('held');
  assert.deepEqual(ask(B, { stops: [stop(0), stop(60)] }), [false, null, 2, 3]);
  assert.deepEqual(ask(B, { stops: [stop(120), stop(0), stop(60)] }), [true, 'stops', 3, 3]);
  assert.deepEqual(ask(B, { stops: [stop(0), stop(60), stop(120)] }, { ...W, kind: 'planner' }), [true, 'stops', 3, 3]);
  // 6 hours less a minute, 6 hours, and 6 hours and a minute, from the first to the third
  assert.equal(ask(B, { stops: [stop(0), stop(60), stop(359)], now: T0 + 6 * HOUR })[0], true);
  assert.equal(ask(B, { stops: [stop(0), stop(60), stop(360)], now: T0 + 6 * HOUR })[0], true);
  assert.deepEqual(ask(B, { stops: [stop(0), stop(60), stop(361)], now: T0 + 361 * MIN }), [false, null, 2, 3]);
  assert.equal(ask(B, { stops: [stop(0), stop(60), stop(120)], now: T0 + 90 * HOUR })[0], true, 'days later it is still held');
  assert.equal(ask(B, { stops: [0, 60, 120].map((m) => stop(m, { session: 'bbbbbbbb' })) })[0], false, 'another session\'s stops');
  assert.deepEqual(ask(B, { stops: [stop(0), stop(60), stop(120)], off: true }), [false, null, 3, 3]);
});

test('H2 what is stopped within 10 minutes of a counted stop belongs to it', () => {
  const B = part('held');
  assert.deepEqual(ask(B, { stops: [stop(0), stop(9)] }), [false, null, 1, 3]);
  assert.deepEqual(ask(B, { stops: [stop(0), stop(11)] }), [false, null, 2, 3]);
  // counted from the stop that counted, not from the last one: a runaway that keeps coming back counts again
  assert.deepEqual(ask(B, { stops: [0, 5, 10, 15, 20].map((m) => stop(m)) }), [true, 'stops', 3, 3]);
  assert.equal(ask(B, { stops: [0, 2, 4, 6, 8, 9.9].map((m) => stop(m)) })[2], 1);
});

test('H3 cleared it may start; one more stop within 6 hours holds it again, and later it takes three', () => {
  const B = part('held');
  const three = [stop(0), stop(60), stop(120)], clears = [{ at: iso(T0 + 130 * MIN), session: W.id }];
  assert.deepEqual(ask(B, { stops: three, clears }), [false, null, 0, 1]);
  assert.deepEqual(ask(B, { stops: [...three, stop(135)], clears }), [true, 'stops', 1, 1]);
  assert.equal(ask(B, { stops: three, clears: [{ at: iso(T0 + 120 * MIN), session: W.id }] })[0], false, 'at the moment of the third stop');
  assert.equal(ask(B, { stops: [...three, stop(130 + 360)], clears, now: T0 + 9 * HOUR })[0], true);
  assert.deepEqual(ask(B, { stops: [...three, stop(130 + 361)], clears, now: T0 + 9 * HOUR }), [false, null, 1, 3]);
  assert.equal(ask(B, { stops: three, clears: [{ ...clears[0], session: 'bbbbbbbb' }] })[0], true, 'another session\'s clear');
  assert.equal(ask(B, { stops: [...three, stop(135)], clears: [...clears, { at: iso(T0 + 140 * MIN), session: W.id }] })[0], false, 'cleared again');
  // held again and 7 hours on: still of 1, with none in the last 6
  assert.deepEqual(ask(B, { stops: [...three, stop(135)], clears, now: T0 + 130 * MIN + 7 * HOUR }), [true, 'stops', 0, 1]);
  // the rest of the accident that held it, within 10 minutes of its stop, belongs to it across the clear
  const soon = [{ at: iso(T0 + 125 * MIN), session: W.id }];
  assert.deepEqual(ask(B, { stops: [...three, stop(128)], clears: soon }), [false, null, 0, 1]);
  assert.deepEqual(ask(B, { stops: [...three, stop(128), stop(131)], clears: soon }), [true, 'stops', 1, 1]);
  // a clear of a session that isn't held changes nothing: its next stop is one of three
  assert.deepEqual(ask(B, { stops: [stop(60)], clears: [{ at: iso(T0 + 30 * MIN), session: W.id }] }), [false, null, 1, 3]);
  assert.deepEqual(ask(B, { stops: three, clears: [{ at: iso(T0 + 90 * MIN), session: W.id }] }), [true, 'stops', 3, 3]);
});

test('H4 a stop at a mark alone, one that was only counted, and a line that is no stop do not count', () => {
  const B = part('held');
  for (const more of [{ over: undefined, mark: 'memory' }, { dry: true }, { type: 'peak' }, { at: 'yesterday' }]) assert.equal(ask(B, { stops: [0, 60, 120].map((m) => stop(m, more)) })[0], false, JSON.stringify(more));
  assert.equal(ask(B, { stops: [0, 60, 120].map((m) => stop(m, { mark: 'memory' })) })[0], true, 'a stop at a mark by a session over its own bound');
});

// a restart loop: a boot at each of `boots` minutes, the box dead a minute before each but the first
const loop = (boots, last = {}) => boots.map((m, i) => ({ at: iso(T0 + m * MIN), loop: i ? 'L1' : null, died: i ? iso(T0 + (m - 1) * MIN) : null, last: last[m] ?? [] }));
const start = (min, session) => ({ at: iso(T0 + min * MIN), session });

test('H5 in a restart loop the session that was growing is held at once, and one only started last at its second time', () => {
  const B = part('held', 'deaths');
  const others = ['b', 'c', 'd'].map((x) => x.repeat(8)), of = (id) => ({ id, kind: 'worker' });
  const starts = [start(1, others[0]), start(2, others[1]), start(3, W.id), start(4, others[2])];
  const grew = { boots: loop([0, 10], { 10: [{ session: others[0], share: 0.5 }, { session: others[1], share: 0.6 }, { session: W.id, share: 0.9 }, { session: 'ffffffff', share: 3 }] }), starts };
  assert.deepEqual(ask(B, grew).slice(0, 2), [true, 'growing']);
  for (const id of others) assert.equal(ask(B, grew, of(id))[0], false, id);
  assert.deepEqual(B.deaths(grew), [{ at: grew.boots[1].at, loop: 'L1', session: W.id, why: 'growing' }]);
  assert.equal(ask(B, { ...grew, clears: [{ at: iso(T0 + 11 * MIN), session: W.id }] })[0], false, 'cleared');
  assert.equal(ask(B, { ...grew, off: true })[0], false);
  // nobody past half: the last one started, within 10 minutes of the death, is suspected, and held the second time
  const once = { boots: loop([0, 10]), starts: [start(1, others[0]), start(2, W.id)] };
  assert.equal(B.deaths(once)[0].why, 'last');
  assert.equal(ask(B, once)[0], false);
  const twice = { boots: loop([0, 10, 20]), starts: [...once.starts, start(11, others[0]), start(12, W.id)] };
  assert.deepEqual(ask(B, twice).slice(0, 2), [true, 'suspect']);
  assert.equal(ask(B, twice, of(others[0]))[0], false);
  assert.equal(ask(B, { ...twice, clears: [{ at: iso(T0 + 21 * MIN), session: W.id }] })[0], false, 'cleared');
  // a clear forgets the deaths too: the next one is the first again. And the lists may come in any order
  const third = { boots: loop([0, 10, 20, 40]), starts: [...twice.starts, start(35, W.id)] }, at25 = [{ at: iso(T0 + 25 * MIN), session: W.id }];
  assert.deepEqual([ask(B, third)[0], ask(B, { ...third, clears: at25 })[0]], [true, false]);
  assert.deepEqual([B.deaths({ ...third, boots: [...third.boots].reverse() }), B.deaths({ ...third, starts: [...third.starts].reverse() })], Array(2).fill(B.deaths(third)));
  assert.equal(ask(B, { ...twice, clears: [{ at: iso(T0 + 15 * MIN), session: W.id }] })[0], true, 'a clear of one that is not held changes nothing');
  assert.equal(ask(B, { ...twice, boots: twice.boots.map((b, i) => (i === 2 ? { ...b, loop: 'L2' } : b)) })[0], false, 'suspected once in each of two loops');
  // a start after the death, or in the life before, is not to blame; half of a bound is not above half
  assert.equal(B.deaths({ boots: [{ at: iso(T0 + 10 * MIN), loop: 'L1', died: iso(T0 + 5 * MIN), last: [] }], starts: [start(4, others[0]), start(6, W.id)] })[0].session, others[0]);
  assert.equal(B.deaths({ boots: loop([0, 5, 10], { 10: [{ session: W.id, share: 0.9 }] }), starts: [start(1, W.id), start(6, others[0])] })[1].session, others[0]);
  assert.equal(B.deaths({ boots: loop([0, 10], { 10: [{ session: W.id, share: 0.5 }] }), starts: [start(1, W.id), start(2, others[0])] })[0].why, 'last');
  // a start at the very moment of the last look, or of the boot before, is of that life
  for (const at of [0, 9]) assert.equal(B.deaths({ boots: loop([0, 10]), starts: [start(at, W.id)] })[0].session, W.id, `at ${at}`);
  // a last start 11 minutes before the death, a death with nobody started, one outside a loop, one with no last look
  assert.equal(B.deaths({ boots: loop([0, 13]), starts: [start(1, W.id)] })[0].why, null);
  assert.equal(B.deaths({ boots: loop([0, 12]), starts: [start(1, W.id)] })[0].why, 'last');
  assert.equal(B.deaths({ boots: loop([0, 10, 20]), starts: [start(2, W.id)] })[1].why, null);
  assert.deepEqual(B.deaths({ ...once, boots: once.boots.map((b) => ({ ...b, loop: null })) }), []);
  assert.equal(B.deaths({ ...once, boots: once.boots.map((b) => ({ ...b, died: null })) })[0].why, null);
});

test('H6 a supervisor, a check, a service and the owner\'s session are never held', () => {
  const B = part('held');
  const facts = { stops: [stop(0), stop(60), stop(120)], boots: loop([0, 10], { 10: [{ session: W.id, share: 9 }] }), starts: [start(1, W.id)] };
  assert.equal(ask(B, facts)[0], true);
  // a list that could not be read is an empty one, and an entry that is no object is left out
  for (const k of ['stops', 'clears', 'starts', 'boots']) assert.doesNotThrow(() => ask(B, { ...facts, [k]: null }), k);
  assert.equal(ask(B, { ...facts, stops: null, boots: null })[0], false);
  assert.deepEqual(ask(B, { stops: [null, ...facts.stops, 7], clears: [null], starts: [null, ...facts.starts], boots: [null, ...facts.boots, 'x'] }), ask(B, facts));
  for (const kind of ['supervisor', 'check', 'service', 'owner', 'folder', 'none', 'later']) assert.deepEqual(ask(B, facts, { ...W, kind }).slice(0, 3), [false, null, 3], kind);
});

test('T1 the temp folder is named after the session: the same for a resume, another for another project, none past 60 characters', () => {
  const B = part('tempFolder', 'id', 'owner');
  const id = look(B, [TMUX, ...pane(20, 'claude', worker(NAME))]).owners.get(21).id;
  assert.equal(B.id('worker', A, NAME), id);
  assert.equal(B.tempFolder('/data/home/tmp/', id), `/data/home/tmp/dt/${id}`);
  assert.equal(new Set([['worker', A, 'x'], ['worker', C, 'x'], ['planner', A, 'x'], ['worker', A, 'y']].map((x) => B.id(...x))).size, 4);
  assert.equal(B.tempFolder(`/${'a'.repeat(47)}`, id).length, 60);
  assert.equal(B.tempFolder(`/${'a'.repeat(48)}`, id), null);
  assert.equal(B.tempFolder(`/${'é'.repeat(24)}`, id), null, 'counted in bytes');
});

// Node 18 and 20 take about four times what 22 and later do: 15 to 23 ms where those take 3 to 6
const P1_MS = Number(process.versions.node.split('.')[0]) >= 22 ? 20 : 50;
test('P1 owners and totals over 1,000 processes take under 20 ms, or 50 on Node 18 and 20', () => {
  const B = part('owner', 'sessions');
  const procs = [TMUX], long = 'x'.repeat(20000);
  // 40 sessions of 25: a pane, an agent, and jobs three deep, one of them 10 long, with long command lines
  for (let s = 0; s < 40; s++) {
    const at = 100 + s * 100;
    procs.push(...pane(at, 'claude', worker(`kit-${s}-a`, s % 2 ? A : C)));
    for (let i = 2; i < 25; i++) procs.push(p(at + i, i < 12 ? at + 1 : at + i - 1, 'node docs/x/y.mjs --flag', { words: ['node', 'docs/x/y.mjs', long], env: i % 2 ? worker(`kit-${s}-a`, s % 2 ? A : C) : {} }));
  }
  assert.ok(procs.length >= 1000, `${procs.length} processes`);
  let before = new Map();
  const took = [];
  for (let i = 0; i < 25; i++) { const t = process.cpuUsage(); const { owners, sessions } = look(B, procs, { before }); const { user, system } = process.cpuUsage(t); took.push((user + system) / 1000); before = owners; assert.equal(sessions.size, 40); }
  // the processor's time, not the clock's, and the least of 25: a busy machine makes neither longer
  const ms = Math.min(...took);
  if (process.env.SHOW_MS) console.error(`P1: ${ms.toFixed(2)} ms`);
  assert.ok(ms < P1_MS, `${ms.toFixed(1)} ms`);
});

const DOC = path.join(root, 'test', 'contracts', 'session-bounds.md');
const doc = () => fs.readFileSync(DOC, 'utf8');
const rows = (head) => { const l = doc().split('\n'), i = l.findIndex((x) => x.startsWith(`| ${head} |`)); assert.ok(i >= 0, `a table headed ${head}`); const o = []; for (let j = i + 2; l[j]?.startsWith('|'); j++) o.push(l[j].slice(1, -1).split('|').map((c) => c.trim().replaceAll('`', ''))); return o; };
const words = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list[0]);

test('D1 the document\'s kinds and program names are the code\'s', () => {
  const B = part('kinds', 'databases', 'shells');
  const marker = (k) => k.when.map(([v, ...values]) => `DEVTEAM_${v}${values.length === 1 ? `=${values[0]}` : values.length ? ` is ${words(values)}` : ''}`).join(' or ');
  assert.deepEqual(rows('Kind').map(([kind, mark, , job, at, held]) => [kind, mark, job, at, held]), B.kinds.map((k) => [k.kind, marker(k), k.job ?? 'none', k.stopAt ? `${k.stopAt}` : 'never', k.held ? 'yes' : 'no']));
  for (const [what, names] of [['a database', B.databases], ['a shell', B.shells]]) assert.ok(doc().includes(`${what}: ${names.map((n) => `\`${n}\``).join(', ')}${what === 'a shell' ? '.' : ';'}\n`), `${what}: the names, in the code's order`);
});

test('D2 the document\'s defaults are the code\'s, on both of its machines', () => {
  const B = part('bounds');
  const size = (v) => (v === null ? 'null' : v >= GB ? `${Number((v / GB).toFixed(1))} GB` : `${v / MB} MB`);
  const of = (b) => [String(b.processes), size(b.memory), size(b.temp), size(b.tmp), size(b.marks.tmp), size(b.marks.volume), size(b.marks.memory)];
  const table = rows('Bound');
  assert.deepEqual(table.map(([name]) => name.split(',')[0]), ['processes', 'memory', 'temp', 'tmp', 'marks.tmp', 'marks.volume', 'marks.memory']);
  assert.deepEqual(table.map((r) => r[2]), of(B.bounds(null, { memory: 96 * GB, volume: 1024 * GB, tmpLimit: 2 * GB })));
  assert.deepEqual(table.map((r) => r[3]), of(B.bounds(null, { memory: 8 * GB, volume: 200 * GB })));
  assert.deepEqual(table.map((r) => r[1]), ['800', 'a sixth of the limit, at least 4 GB; 4 GB when unknown', '12 GB', '512 MB', '1 GB where the platform sets a limit, else null', '50 GB, or a tenth of the volume where that is less', '85% of the limit']);
});

test('D3 the document\'s fields, times and lengths are the code\'s', () => {
  const B = part('line', 'STOPS');
  const any = { ...good(B), temp: 1, tmp: 2, memory: 3 };
  const on = { stop: Object.keys(B.line(any, { roots })), peak: Object.keys(B.line({ ...any, type: 'peak' }, { roots })) };
  const table = rows('Field');
  assert.deepEqual(table.map(([f, where]) => [f, where]), table.map(([f]) => [f, on.stop.includes(f) && on.peak.includes(f) ? 'both' : on.stop.includes(f) ? 'stop' : on.peak.includes(f) ? 'peak' : 'neither']));
  assert.deepEqual(table.map(([f]) => f).sort(), [...new Set([...on.stop, ...on.peak])].sort());
  const holds = (f) => table.find((r) => r[0] === f)[2];
  const taken = (f) => ['processes', 'memory', 'temp', 'tmp', 'volume', 'path'].filter((v) => B.line({ ...good(B), [f]: v }, { roots })[f] === v);
  assert.ok(holds('over').endsWith(`: ${words(taken('over'))}`), holds('over'));
  assert.ok(holds('mark').endsWith(`: ${words(['tmp', 'volume', 'memory'].filter((v) => taken('mark').includes(v)))}`) && taken('mark').length === 3, holds('mark'));
  const says = ['', 'one', 'two', 'three', 'four'];
  for (const s of [`${says[B.STOPS]} counted stops, the third at most ${B.WITHIN_MS / HOUR} hours after the first`, `less than ${B.ONE_STOP_MS / MIN} minutes after a counted stop belongs to it`, `if at most ${B.SUSPECT_MS / MIN} minutes before \`died\``, `\`share\` above ${B.GROWING}`, `null when that is over ${B.tempFolder(`/${'a'.repeat(47)}`, 'aaaaaaaa').length} bytes`]) assert.ok(doc().includes(s), s);
});

const measure = (args = [], env = {}) => spawnSync(process.execPath, [path.join(root, 'test', 'bounds-measure.mjs'), ...args], { encoding: 'utf8', timeout: 90000, env: { ...process.env, NODE_TEST_CONTEXT: undefined, ...env } });

// the process whose id is in the file ends within 5 seconds; just killed it can still be listed, as a zombie
const gone = (file) => {
  const pid = Number(fs.readFileSync(file, 'utf8'));
  const is = () => { try { process.kill(pid, 0); } catch { return true; } try { return / Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return true; } };
  for (let i = 0; i < 100 && !is(); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  return is();
};

test('M1 the measure counts a case that says it is bounded, and a missing, failing, silent or slow one as 0', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bounds-measure-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (name, body) => fs.writeFileSync(path.join(dir, `case-${name}.mjs`), body);
  const run = (...args) => { const r = measure(['--cases', dir, ...args]); assert.equal(r.status, 0, r.stderr); return r; };
  assert.equal(run().stdout, '0\n', 'none there');
  put('processes', 'console.log("working"); console.log("bounded");');
  assert.equal(run().stdout, '1\n', 'one that passes');
  put('memory', 'console.log("bounded"); process.exit(1);');
  put('temp', '');
  const pidFile = path.join(dir, 'pid');
  put('failing', `import fs from 'node:fs'; import { spawn } from 'node:child_process'; const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); fs.writeFileSync(${JSON.stringify(pidFile)}, String(c.pid)); console.log('bounded'); setInterval(() => {}, 1000);`);
  const r = run('--limit', '10', '--why');
  assert.equal(r.stdout, '1\n');
  assert.match(r.stderr, /^processes: bounded$/m);
  assert.match(r.stderr, /^memory: exit 1$/m);
  assert.match(r.stderr, /^temp: it did not say it was bounded$/m);
  assert.match(r.stderr, /^failing: not done in 10 s$/m);
  assert.ok(gone(pidFile), 'what a slow case started is gone too');
});

test('M2 with its own cases it prints one number, 0 while there are none, and is done in a minute', () => {
  const dir = path.join(root, 'test', 'fixtures', 'session-bounds');
  const there = ['processes', 'memory', 'temp', 'failing'].filter((c) => fs.existsSync(path.join(dir, `case-${c}.mjs`)));
  const t = Date.now(), r = measure();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^[0-4]\n$/);
  assert.ok(Number(r.stdout) <= there.length, `${r.stdout.trim()} of the cases there: ${there.join(', ') || 'none'}`);
  assert.ok(Date.now() - t < 60000);
});

test('M3 a case has a home and a temp folder of its own and no devteam variable, runs beside the others, and leaves nothing', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bounds-measure-')), out = path.join(dir, 'out'), at = (f) => path.join(dir, f);
  const locked = at('locked');
  t.after(() => { if (fs.existsSync(locked)) try { fs.chmodSync(fs.readFileSync(locked, 'utf8'), 0o700); } catch {} fs.rmSync(dir, { recursive: true, force: true }); });
  fs.mkdirSync(out);
  const put = (name, body) => fs.writeFileSync(at(`case-${name}.mjs`), `import fs from 'node:fs'; import { spawn } from 'node:child_process'; const at = (f) => ${JSON.stringify(dir + path.sep)} + f;\n${body}`);
  const child = (f) => `const c = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }); c.unref(); fs.writeFileSync(at('${f}'), String(c.pid));`;
  // each of two says it only once the other runs too, so one after the other neither does
  const both = (me, other) => `fs.writeFileSync(at('${me}'), ''); for (let i = 0; i < 100 && !fs.existsSync(at('${other}')); i++) await new Promise((r) => setTimeout(r, 100)); if (fs.existsSync(at('${other}'))) console.log('bounded');`;
  const env = { HOME: at('home'), TMPDIR: out, DEVTEAM_HOME: at('home'), DEVTEAM_ROLE: 'supervisor' };
  put('processes', `${child('pid')} ${both('one', 'two')}`);
  put('memory', both('two', 'one'));
  put('temp', "console.log('bounded'); console.log('or not');");
  put('failing', `const { HOME, TMPDIR } = process.env, own = (d) => d.startsWith(at('out') + '/') && fs.statSync(d).isDirectory(); if (own(HOME) && own(TMPDIR) && !Object.keys(process.env).some((k) => k.startsWith('DEVTEAM_'))) console.log('bounded');`);
  const r = measure(['--cases', dir, '--why'], env);
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, '3\n', 'processes: bounded\nmemory: bounded\ntemp: it did not say it was bounded\nfailing: bounded\n']);
  assert.ok(gone(at('pid')), 'what a case that ended had started');
  assert.deepEqual(fs.readdirSync(out), []);
  // interrupted, it takes its cases and its folder with it
  for (const c of ['memory', 'temp', 'failing']) fs.rmSync(at(`case-${c}.mjs`));
  put('processes', `${child('pid')} setTimeout(() => {}, 60000);`);
  fs.rmSync(at('pid'));
  const cut = spawnSync(process.execPath, [path.join(root, 'test', 'bounds-measure.mjs'), '--cases', dir], { encoding: 'utf8', timeout: 4000, env: { ...process.env, NODE_TEST_CONTEXT: undefined, ...env } });
  assert.deepEqual([cut.status, cut.stdout, fs.readdirSync(out)], [1, '', []]);
  if (fs.existsSync(at('pid'))) assert.ok(gone(at('pid')), 'what the interrupted case had started');
  // a folder that can't be removed costs no number (root can remove any)
  put('processes', "const d = process.env.TMPDIR + '/d'; fs.mkdirSync(d); fs.writeFileSync(d + '/f', ''); fs.writeFileSync(at('locked'), d); fs.chmodSync(d, 0); console.log('bounded');");
  const kept = measure(['--cases', dir], env);
  assert.deepEqual([kept.status, kept.stdout], [0, '1\n'], kept.stderr);
});
