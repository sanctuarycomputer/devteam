// session-jobs@1 (test/contracts/session-jobs.md): the document and the code (sessionJobs, in lib/hub/bounds.mjs) say the
// same. The tables of processes are made up but in R1 and R2, which start their own; nothing else is signalled.
//   J1 to J19  what is a job, and what never is
//   W          the ways to a wrong stop that the document names
//   N          what isn't stopped, and is counted
//   R1, R2     the kernel's part, on real processes
//   P1         the time it takes
//   D          the document
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasTmux, until } from './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const part = () => { assert.ok(boundsFile.sessionJobs?.list, 'lib/hub/bounds.mjs has no sessionJobs.list'); return { ...boundsFile.sessionBounds, ...boundsFile.sessionJobs }; };
const A = '/code/alpha', C = '/code/gamma';
const roots = [{ root: A, name: 'alpha' }, { root: C, name: 'gamma' }];
const MB = 2 ** 20;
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
// each one's kernel session, where a case gives none: its own for a tmux, a pane and one whose parent isn't here, else its parent's
const sids = (procs) => {
  const T = new Map(procs.map((x) => [x.pid, x])), tmux = (x) => /^tmux/.test(x?.words?.[0] ?? '');
  const up = (x) => { const q = T.get(x.ppid); return q && q.start <= x.start ? q : null; };
  const of = (x, n = 0) => (x.sid !== undefined ? x.sid : n > 99 || tmux(x) || !up(x) || tmux(up(x)) ? x.pid : of(up(x), n + 1));
  return procs.map((x) => ({ ...x, sid: of(x) }));
};
// what the look with these owners made of each process: the next look needs both
const kept = new WeakMap();
const look = (B, seen, { by, before, ...opts } = {}) => {
  const procs = sids(seen), owners = B.owner(procs, { roots, agents: given(seen), before, ...opts }), { sessions, parts } = B.list(procs, owners, { before: kept.get(before), by });
  kept.set(owners, parts);
  return { owners, sessions, parts };
};
const partOf = (owners, pid) => kept.get(owners).get(pid).part;
const who = (owners, pid) => { const { kind, project, name } = owners.get(pid); return [kind, project, name]; };
const listed = (sessions) => [...sessions.values()].flatMap((s) => s.jobs.flatMap((j) => j.pids.map((x) => x.pid))).sort((a, b) => a - b);
const DOC = path.join(root, 'test', 'contracts', 'session-jobs.md');
const doc = () => fs.readFileSync(DOC, 'utf8');
const rows = (head) => { const l = doc().split('\n'), i = l.findIndex((x) => x.startsWith(`| ${head}`)); assert.ok(i >= 0, `a table headed ${head}`); const o = []; for (let j = i + 2; l[j]?.startsWith('|'); j++) o.push(l[j].slice(1, -1).split('|').map((c) => c.trim())); return o; };
const num = (xs) => xs.map((x) => x.pid).sort((a, b) => a - b);
const only = (sessions, name) => [...sessions.values()].find((s) => s.name === name);

test('J1 the jobs under an agent, the largest first, by memory or by processes, each from its top down', () => {
  const B = part();
  const procs = [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(22, 21, 'bash small.sh'), p(23, 21, 'bash big.sh'), p(24, 23, 'node a.mjs', { memory: 900 * MB }), p(25, 21, 'bash many.sh'), ...[26, 27, 28, 29].map((x) => p(x, x === 29 ? 28 : 25, 'sleep 9'))];
  const one = (by) => only(look(B, procs, { by }).sessions, 'kit-1-a');
  assert.deepEqual(one('memory').jobs.map((j) => j.pid), [23, 25, 22]);
  assert.deepEqual(one('processes').jobs.map((j) => j.pid), [25, 23, 22]);
  const s = one('memory');
  assert.deepEqual([s.processes, s.memory, s.agents], [9, 908 * MB, [21]]);
  assert.deepEqual(s.jobs[0], { pid: 23, processes: 2, memory: 901 * MB, pids: [{ pid: 23, start: 46000 }, { pid: 24, start: 48000 }] });
  const pids = s.jobs[1].pids.map((x) => x.pid);
  assert.ok(pids.indexOf(28) < pids.indexOf(29) && pids[0] === 25, 'a parent comes before its children');
});

test('J2 the agent given and all it runs under are never in a list, and what it starts is, whatever any of them is called', () => {
  const B = part();
  const env = worker('kit-1-a'), init = p(1, 0, 'tini -- x');
  const e = (pid, ppid, words, start = 2000 * pid) => p(pid, ppid, words, { env, start });
  // what the pane's shell started, down to the agent, which is the last
  const chains = [
    ['claude --settings x'], ['/opt/bin/zork run'], ['node /opt/zork.js'], ['node /usr/lib/bin/codex', '/usr/lib/codex-linux/codex'], ['npm exec @anthropic-ai/claude-code', 'sh -c claude', 'claude'],
    ['uvx --from aider-chat aider', 'python /x/bin/aider'], ['node /x/bin/npx-cli.js zork', 'sh -c zork', 'zork'], ['bash /x/start.sh', 'claude'], ['ccswap run', 'zork'], ['bash', 'claude'],
    ['codex', 'node /x/bin/codex', '/x/vendor/codex'], ['claude', 'node --no-warnings /x/bin/claude'], ['codex', 'sh -c codex', 'codex'], ['codex', '/opt/vendor/codex-linux-x64'], ['node /x/lib/cli.js'],
  ];
  for (const words of chains) {
    const what = words.join(' > '), chain = words.map((w, i) => e(21 + i, 20 + i, w)), last = chain.at(-1), ids = [20, ...chain.map((x) => x.pid)];
    // beside it: what a wrapper or a script started
    const beside = chain.length > 1 ? [e(30, 21, 'claude mcp serve'), e(31, 21, 'node proxy.mjs', 90000)] : [];
    // what it starts at once, by an agent's name and by any other
    const jobs = [e(40, last.pid, 'bash job.sh', last.start), e(41, 40, 'node t.mjs', 95100), e(42, last.pid, 'claude -p hi', 95200), e(43, last.pid, "bash -lc 'claude -p hi; node huge.mjs'", 95300), e(44, last.pid, 'timeout 600 node stress.mjs claude', 95400)];
    const all = [init, p(10, 1, 'tmux: server'), p(20, 10, '-bash'), ...chain, ...beside, ...jobs], agents = given([{ ...last, agent: true }]);
    assert.deepEqual(listed(look(B, all, { agents }).sessions), [40, 41, 42, 43, 44], what);
    const gone = (...pids) => (xs) => xs.filter((x) => !pids.includes(x.pid)).map((x) => (pids.includes(x.ppid) ? { ...x, ppid: 1 } : x));
    const hide = (pid) => (xs) => xs.filter((x) => x.pid !== pid);
    const blank = (pid, key) => (xs) => xs.map((x) => (x.pid === pid ? { ...x, [key]: null } : x));
    const same = (xs) => xs;
    const ways = [[same], [gone(10)], [gone(10, 20)], [same, gone(10, 20)], [hide(20), gone(10, 20)], [hide(last.pid), gone(10, 20)], [gone(10, 20), hide(last.pid), gone(10, 20)], ['restart', same, 'restart', gone(10, 20)], ['not given', same, 'given', same], [same, 'not given', same, gone(10, 20)]];
    for (const key of ['env', 'words', 'cwd']) for (const pid of [20, 21, last.pid]) ways.push([blank(pid, key), gone(10, 20)], [same, blank(pid, key), gone(10, 20)]);
    for (const [n, way] of ways.entries()) {
      let before = new Map(), now = agents, sessions;
      for (const step of way) {
        if (step === 'restart') { before = new Map(); continue; }
        if (step === 'not given' || step === 'given') { now = step === 'given' ? agents : []; continue; }
        const at = look(B, step(all), { before, agents: now });
        ({ sessions } = at); before = at.owners;
        for (const pid of listed(sessions)) assert.ok(!ids.includes(pid), `${what}, way ${n}: ${pid} is listed`);
      }
      assert.deepEqual(listed(sessions), [40, 41, 42, 43, 44], `${what}, way ${n}: its jobs, in the end`);
    }
    // it stays the agent when it isn't given again
    const later = look(B, [...all, e(60, last.pid, 'node new.mjs', 97000)], { before: look(B, all, { agents }).owners, agents: [] });
    assert.deepEqual([partOf(later.owners, last.pid), listed(later.sessions)], ['agent', [40, 41, 42, 43, 44, 60]], what);
    // nor when its command line can't be read at that look, or couldn't be at the one that gave it
    const dark = blank(last.pid, 'words')(all);
    for (const looks of [[all, dark, all], [dark, all], [dark, dark, all], ['fork', dark, all]]) { let before; if (looks[0] === 'fork') { looks.shift(); before = look(B, all.map((x) => (x.pid === last.pid ? { ...x, words: ['bash', 'x.sh'] } : x)), { agents: [] }).owners; } for (const [i, table] of looks.entries()) { const at = look(B, table, { before, agents: i ? [] : agents }); before = at.owners; assert.equal(partOf(before, last.pid), 'agent', what); } }
    // an old agent that had its process id is in the list too, before or after it
    for (const both of [[agents[0], { pid: last.pid, start: 5 }], [{ pid: last.pid, start: 5 }, agents[0]]]) assert.deepEqual(listed(look(B, all, { agents: both }).sessions), [40, 41, 42, 43, 44], what);
    // with no agent given, or one that had its process id, all is counted and nothing is listed
    for (const other of [[], [{ pid: last.pid, start: last.start - 1 }]]) {
      const { sessions } = look(B, all, { agents: other }), s = only(sessions, 'kit-1-a');
      assert.deepEqual([listed(sessions), s.agents, s.processes, s.unproven.processes], [[], [], all.length - 3, all.length - 3], what);
    }
  }
});

test('J3 a pane\'s shell and tmux are never in a list, also when they carry the marker', () => {
  const B = part();
  const env = worker('kit-1-a');
  const inPane = [p(20, 10, '-bash', { env }), a(21, 20, 'claude', { env }), p(22, 21, 'sleep 9')];
  const { sessions, owners } = look(B, [TMUX, ...inPane]);
  assert.deepEqual([partOf(owners, 20), partOf(owners, 21)], ['unproven', 'agent']);
  assert.deepEqual(listed(sessions), [22]);
  // a tmux a session started for itself is spared whole, its panes with it
  assert.deepEqual(listed(look(B, [p(10, 1, 'tmux: server', { env }), ...inPane], { agents: [] }).sessions), []);
  // the same inside a job, where the tmux and the shell are left
  const deep = [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', env), p(30, 21, 'bash t.sh', { env }), p(31, 30, 'tmux -L x new', { env }), p(32, 31, 'bash', { env }), a(33, 32, 'claude', { env }), p(34, 33, 'node t.mjs', { env }), p(35, 32, 'node beside.mjs', { env })];
  assert.deepEqual(listed(look(B, deep).sessions), [34]);
  assert.deepEqual(listed(look(B, deep, { agents: given(deep.slice(0, 5)) }).sessions), [30]);
  // its id is given a look late, there and in the session's own tmux
  assert.deepEqual(listed(look(B, deep, { before: look(B, deep, { agents: given(deep.slice(0, 5)) }).owners }).sessions), [34]);
  const own = [p(10, 1, 'tmux: server', { env }), ...inPane, p(23, 22, 'node t.mjs')];
  assert.deepEqual(listed(look(B, own, { before: look(B, own, { agents: [] }).owners }).sessions), [22, 23]);
  // but for what a given agent in it starts
  assert.deepEqual(listed(look(B, [p(10, 1, 'tmux: server', { env }), ...inPane]).sessions), [22]);
});

test('J4 a tmux, a database or a devteam server inside a job is left with what is under it, and its parents are not', () => {
  const B = part();
  const spared = {
    tmux: ['tmux -S /x/s new-session -d', 'tmux.distrib new-session', 'tmux: server'],
    database: ['/usr/lib/postgresql/17/bin/postgres -D /x', 'postgres: checkpointer', 'mysqld', 'mongod --dbpath /x', 'redis-server *:6379'],
    server: ['node docs/devteam/scripts/devteam.mjs hub', 'node /x/docs/devteam/scripts/cli.mjs dashboard', '/usr/local/bin/node /opt/devteam/gateway.mjs serve'],
  };
  for (const [kind, all] of Object.entries(spared)) for (const words of all) {
    assert.equal(B.apart(words.split(' ')), kind, words);
    const { sessions } = look(B, [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(22, 21, 'bash test.sh'), p(23, 22, 'node run.mjs'), p(24, 23, words), p(25, 24, 'bash'), p(26, 25, 'node under.mjs'), p(27, 23, 'node beside.mjs')]);
    assert.deepEqual(listed(sessions), [22, 23, 27], words);
  }
  for (const words of ['node --import ./x.mjs docs/devteam/scripts/devteam.mjs hub', 'node --import ./x.mjs docs/devteam/scripts/cli.mjs hub', 'node --max-old-space-size=4096 --require x /opt/devteam/gateway.mjs serve', 'node --max-old-space-size=4096 /x/scripts/devteam.mjs dashboard', 'node --disable-warning ExperimentalWarning /k/scripts/devteam.mjs hub', 'node --dns-result-order ipv4first --watch-path /r /r/cloud/gateway.mjs serve', 'node --inspect /opt/devteam/cli.mjs hub']) assert.equal(B.apart(words.split(' ')), 'server', words);
  for (const words of ['node docs/devteam/scripts/devteam.mjs status', 'node app/gateway.mjs', 'psql -c x', 'bash postgres.sh', 'tmuxinator', 'node hub']) assert.equal(B.apart(words.split(' ')), null, words);
  // the kit's path as another script's argument makes no server
  for (const words of ['node stress.mjs cloud/gateway.mjs', 'node --check /r/cloud/gateway.mjs', 'node scripts/loop.mjs docs/devteam/scripts/devteam.mjs hub', 'node -e x docs/devteam/scripts/devteam.mjs hub', 'node --import x stress.mjs /opt/devteam/gateway.mjs']) {
    assert.equal(B.apart(words.split(' ')), null, words);
    assert.deepEqual(listed(look(B, [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(22, 21, words), p(23, 22, 'node under.mjs')]).sessions), [22, 23], words);
  }
  // one that is a job by itself leaves nothing to list
  assert.deepEqual(listed(look(B, [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(22, 21, 'postgres'), p(23, 22, 'postgres: writer')]).sessions), []);
});

test('J5 nothing of the owner\'s or of a service is ever listed, however large', () => {
  const B = part();
  for (const env of [{ HOME: A, ROLE: 'session', THREAD: 't-1' }, { HOME: A, ROLE: 'responder' }, { ROLE: 'operator' }]) {
    const { sessions } = look(B, [TMUX, ...pane(20, 'claude', env), p(22, 21, 'node huge.mjs', { memory: 60000 * MB }), p(23, 1, 'node huge.mjs', { env, memory: 60000 * MB })]);
    assert.deepEqual([sessions.size, listed(sessions), [...sessions.values()][0].processes], [1, [], 3], JSON.stringify(env));
  }
  // nor is what the owner's agent left to a worker's job that takes orphans over, in the job's kernel session
  const o = { env: { HOME: A, ROLE: 'session', THREAD: 't-1' } }, w = { env: worker('kit-1-a') }, job = [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', w.env), p(30, 21, 'tini -s -- npm test', w)];
  const seen = look(B, [...job, a(31, 30, 'claude', o), p(32, 31, 'node t.mjs', o)]);
  const after = [...job, p(32, 30, 'node t.mjs', o)], one = look(B, after, { before: seen.owners });
  assert.deepEqual([seen, one, look(B, after, { before: one.owners })].map((x) => listed(x.sessions)), [[], [], [30]]);
});

test('J6 a table read while processes came and went, one with a circle in it or an unread environment, gives an answer', () => {
  const B = part();
  const env = worker('kit-1-a');
  const { owners } = look(B, [p(5, 6, 'a', { env }), p(6, 5, 'b'), p(7, 7, 'c'), p(8, 999, 'd', { env: null, cwd: null, memory: undefined }), p(9, 5, '', { words: [] })]);
  assert.equal(owners.size, 5);
  // a circle of processes that started at once
  assert.equal(look(B, [p(5, 6, 'a', { start: 9 }), p(6, 5, 'b', { start: 9 })]).owners.size, 2);
  // one whose environment was never read may be another session's: a check's shell under a worker's runner
  const mine = [TMUX, ...pane(20, 'claude', env), p(30, 21, 'node devteam.mjs recurring run --due', { env }), p(31, 30, 'sh -c x', { env: null, cwd: A })];
  const shut = look(B, mine);
  assert.deepEqual([listed(shut.sessions), partOf(shut.owners, 31)], [[30], 'unproven']);
  // a check whose environment can't be read at the next look
  const run = [p(30, 1, 'node devteam.mjs recurring', { cwd: A }), p(31, 30, 'sh -c x', { env: { RECURRING: `30:${AT}:nightly` }, cwd: A })];
  assert.deepEqual(listed(look(B, [run[0], { ...run[1], env: null }], { before: look(B, run).owners }).sessions), [31]);
  assert.equal(owners.get(8).kind, 'none');
});

test('J7 what is proven a job is listed: under the agent, under a job, and what a job left behind', () => {
  const B = part();
  const env = worker('kit-1-a'), agent = pane(20, 'claude', env), init = p(1, 0, 'tini -- x');
  const many = (n, ppid, words) => Array.from({ length: n }, (_, i) => p(100 + i, ppid, words, { env }));
  const count = (procs, opts) => listed(look(B, [init, TMUX, ...agent, ...procs], opts).sessions).length;
  assert.equal(count([p(40, 21, 'bash job.sh'), p(41, 40, 'claude -p hello'), p(42, 41, 'node t.mjs')]), 3);
  // left behind between two looks by a script never seen: nothing shows it is a job, so it is counted
  assert.equal(count(many(400, 1, 'node runaway.mjs')), 0);
  assert.deepEqual(only(look(B, [init, TMUX, ...agent, ...many(400, 1, 'node runaway.mjs')]).sessions, 'kit-1-a').unproven, { processes: 400, memory: 400 * MB });
  // 400 agents that a script seen once has started and left
  const seen = look(B, [init, TMUX, ...agent, p(50, 21, 'bash many.sh', { env }), ...many(400, 50, 'claude -p hello')]);
  assert.equal(count(many(400, 1, 'claude -p hello'), { before: seen.owners }), 400);
  // a job stays one when the agent has ended, and what it starts is one
  const ended = look(B, [init, ...many(1, 1, 'claude -p hello'), p(700, 100, 'node new.mjs', { env })], { before: seen.owners });
  assert.deepEqual(listed(ended.sessions), [100, 700]);
  // one that has a tool's name for its script
  assert.equal(count([p(30, 21, 'node docs/devteam/scripts/cli.mjs simulate', { env }), p(31, 30, 'node /x/claude.js', { env })]), 2);
  // with an environment that is empty or can't be read, at the first look too, and what is under it
  const bareJob = [init, TMUX, ...agent, p(30, 21, 'bash build.sh', { env: null }), p(31, 30, 'node huge.mjs', { env }), p(32, 31, 'node more.mjs', { env: null })], first = look(B, bareJob);
  assert.deepEqual([listed(first.sessions), listed(look(B, bareJob, { before: first.owners }).sessions)], [[30, 31, 32], [30, 31, 32]]);
  // new and unread at its first look, straight under the agent or a job: it is one from the look that can read it
  const born = (words) => [init, TMUX, ...agent, p(30, 21, 'bash a.sh', { env }), { ...p(31, 30, 'node b.mjs', { env }), ...words }, { ...p(40, 21, 'bash c.sh', { env }), ...words }];
  const dark = look(B, born({ words: null }));
  assert.deepEqual([listed(dark.sessions), partOf(dark.owners, 31), listed(look(B, born({}), { before: dark.owners }).sessions)], [[30], 'unproven', [30, 31, 40]]);
  // straight under a job, one that leads a kernel session is a job where its parent takes no orphans over, else not, nor is
  // what it starts; one in a third kernel session, or with none given, never is. One that was seen before it left stays a job
  const far = (words, sid) => [init, TMUX, ...agent, p(30, 21, words, { env, sid: 30 }), p(31, 30, 'node t.mjs', { env, sid }), p(32, 31, 'node u.mjs', { env, sid: 31 }), p(33, 30, 'node v.mjs', { env, sid: 30 })];
  for (const [words, sid, ids] of [...['node run.mjs', 'bash run.sh', '/bin/sh -c x', 'dash x'].map((w) => [w, 31, [30, 31, 32, 33]]), ...['python3 x.py', 'tini -s -- x', 'claude -p hi', 'npm test'].map((w) => [w, 31, [30, 33]]), ['node run.mjs', 29, [30, 33]], ['node run.mjs', null, [30, 33]]]) {
    const own = look(B, far(words, sid));
    assert.deepEqual([listed(own.sessions), only(own.sessions, 'kit-1-a').unproven.processes, listed(look(B, far(words, sid), { before: own.owners }).sessions)], [ids, 4 - ids.length, ids], `${words}, ${sid}`);
    const less = (at) => far(words, at).filter((x) => x.pid !== 32);
    assert.deepEqual(listed(look(B, less(sid), { before: look(B, less(30)).owners }).sessions), [30, 31, 33], `${words}, ${sid}, seen before`);
  }
  // the same straight under the agent, and under a check's runner
  for (const [sid, ids] of [[20, [30]], [30, [30]], [29, []], [null, []]]) assert.deepEqual(listed(look(B, [init, TMUX, ...agent, p(30, 21, 'bash c.sh', { env, sid })]).sessions), ids, `under the agent, ${sid}`);
  for (const [sid, ids] of [[5, [6]], [6, [6]], [4, []]]) assert.deepEqual(listed(look(B, [init, p(5, 1, 'node devteam.mjs recurring', { cwd: A, sid: 5 }), p(6, 5, 'sh -c x', { env: { RECURRING: `5:${AT}:nightly` }, cwd: A, sid })]).sessions), ids, `under a runner, ${sid}`);
  // what was unproven and can't be read now is so still
  const odd = [init, TMUX, ...agent, p(30, 1, 'bash run.sh', { env })];
  assert.equal(partOf(look(B, odd.map((x) => (x.pid === 30 ? { ...x, words: null } : x)), { before: look(B, odd).owners }).owners, 30), 'unproven');
});

test('J8 what is not proven is counted and not listed', () => {
  const B = part();
  const env = worker('kit-1-a'), agent = pane(20, 'claude', env), init = p(1, 0, 'tini -- x');
  const e = (pid, ppid, words, more = {}) => p(pid, ppid, words, { env, ...more });
  for (const [what, procs, ids = []] of [
    ['a session with no agent given', [init, TMUX, p(20, 10, '-bash'), e(21, 20, 'claude'), e(22, 21, 'node t.mjs')]],
    ['agents left by a script never seen', [init, TMUX, ...agent, e(30, 1, 'claude -p hi')]],
    ['one older than the agent in the pane', [init, TMUX, ...agent, e(19, 1, 'zork')]],
    ['one of a session with no pane', [init, e(21, 1, 'claude'), e(30, 1, 'node left.mjs')]],
    ['one of a session whose agent stands behind something', [init, TMUX, p(20, 10, '-bash'), e(21, 20, 'bash start.sh'), e(22, 21, 'claude'), e(30, 1, 'zork')]],
    ['one that has an agent\'s name, straight under the agent', [init, TMUX, ...agent, e(22, 21, 'claude'), e(23, 22, 'node t.mjs')], [22, 23]],
    ['one whose parent could not be read', [init, TMUX, ...agent, e(31, 30, 'node t.mjs')]],
    ['one in a terminal beside the pane', [init, TMUX, ...agent, p(29, 1, 'bash'), e(30, 29, 'zork')]],
  ]) {
    const { sessions } = look(B, procs), s = only(sessions, 'kit-1-a');
    assert.deepEqual(listed(sessions), ids, what);
    assert.equal(s.processes, s.agents.length + s.unproven.processes + ids.length, what);
    assert.equal(s.unproven.memory, s.unproven.processes * MB, what);
  }
  // read in the middle of its exec, a process has an empty command line and environment: it is judged when it has them
  const half = (pid, ppid) => p(pid, ppid, '', { words: [], env: B.env('') ?? {} });
  for (const [what, words, ids] of [['a database', 'postgres -D /x', []], ['a tmux', 'tmux new', []], ['a job', 'node t.mjs', [22]]]) {
    const first = look(B, [init, TMUX, ...agent, half(22, 21)]), then = look(B, [init, TMUX, ...agent, e(22, 21, words)], { before: first.owners });
    assert.deepEqual([partOf(first.owners, 22), listed(first.sessions), listed(then.sessions)], ['unproven', [], ids], what);
  }
  assert.equal(B.env(''), null);
  // the agent itself in the middle of one, its pane and its server gone after
  const given = { THREAD: 't-1' }, has = { env: { ...given, ...env }, cwd: A }, serve = [init, p(10, 1, 'tmux: server', { env: given }), p(20, 10, '-bash', { env: given })];
  const seen = look(B, [...serve, a(21, 20, 'claude', has), p(40, 21, 'node t.mjs', has)]).owners;
  const mid = look(B, [...serve, half(21, 20), p(40, 21, 'node t.mjs', has)], { before: seen }).owners;
  const after = look(B, [init, a(21, 1, 'claude', has), p(40, 21, 'node t.mjs', has)], { before: mid });
  assert.deepEqual([who(after.owners, 21), listed(after.sessions)], [['worker', 'alpha', 'kit-1-a'], [40]]);
  const later = look(B, [init, a(21, 1, 'claude', has), p(40, 21, 'node t.mjs', has), p(50, 21, 'node new.mjs', has)], { before: mid });
  assert.deepEqual(listed(later.sessions), [40, 50], 'what it starts after');
  // a job that couldn't be read, or whose parent couldn't, is one again as soon as it can be
  const job = [e(30, 21, 'bash run.sh'), ...Array.from({ length: 31 }, (_, i) => e(100 + i, 30, 'node runaway.mjs'))], all = [init, TMUX, ...agent, ...job];
  const hidden = look(B, all.filter((x) => x.pid !== 30));
  assert.equal(listed(hidden.sessions).length, 0);
  assert.equal(listed(look(B, all, { before: hidden.owners }).sessions).length, 32);
  // one that a look missed is what it was, for one look; after two it is new
  const left = p(100, 1, 'node runaway.mjs', { env }), first = look(B, all).owners, missed = look(B, [init, TMUX, ...agent], { before: first }).owners;
  assert.equal(missed.get(100).missed, true);
  assert.deepEqual(listed(look(B, [init, TMUX, ...agent, left], { before: missed }).sessions), [100]);
  assert.deepEqual(listed(look(B, [init, TMUX, ...agent, { ...left, start: left.start + 1 }, p(990, 1, 'sleep 9')], { before: new Map([...missed, [990, { ...missed.get(1), pid: 990, start: 2000 * 990 }]]) }).sessions), [], 'a reused process id');
  const twice = look(B, [init, TMUX, ...agent], { before: missed });
  assert.deepEqual([kept.get(missed).get(100).missed, twice.parts.has(100)], [true, false]);
  // and one that was proven stays one in a look that can't read its parent, its words or its environment
  const known = look(B, all).owners;
  assert.equal(listed(look(B, all.filter((x) => x.pid !== 30), { before: known }).sessions).length, 31);
  const lost = look(B, all.map((x) => (x.pid === 100 ? { ...x, words: null, env: null, cwd: null } : x)), { before: known });
  assert.deepEqual([listed(lost.sessions).length, only(lost.sessions, 'kit-1-a').unproven.processes], [31, 1], 'left out while it can\'t be read');
  assert.equal(listed(look(B, all, { before: lost.owners }).sessions).length, 32);
  assert.equal(listed(look(B, all.map((x) => (x.pid === 100 ? { ...x, words: [] } : x)), { before: known }).sessions).length, 31, 'an empty command line is one that was not read');
  // nor is another process of the session that has a job's old id, nor one whose owner is another's, by its start time or its session
  assert.deepEqual(listed(look(B, [init, TMUX, ...agent, p(100, 1, 'node t.mjs', { env, start: 200001 })], { before: known }).sessions), []);
  const orphan = [init, TMUX, ...agent, left], own = B.owner(sids(orphan), { roots, agents: orphan.filter((x) => x.agent), before: known }), with100 = (o) => B.list(sids(orphan), new Map([...own, [100, { ...own.get(100), ...o }]]), { before: kept.get(known) }).sessions;
  assert.deepEqual([{}, { start: 1 }, { id: 'ffffffff' }].map((o) => listed(with100(o))), [[100], [], []]);
});

test('J9 a check is a job from its runner down, and its orphans when they were seen', () => {
  const B = part();
  const init = p(1, 0, 'tini -- x'), env = { ROLE: 'supervisor', RECURRING: `30:${AT}:nightly` }, c = (pid, ppid, words) => p(pid, ppid, words, { env, cwd: A });
  // started by a supervisor, and by a hub that a worker's job started, with the table in any order
  for (const above of [[TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' }), p(30, 21, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A })], [TMUX, ...pane(20, 'claude', worker('kit-1-a')), p(25, 21, 'node devteam.mjs hub', { env: worker('kit-1-a') }), p(30, 25, 'node devteam.mjs recurring', { env: worker('kit-1-a') })]]) {
    const procs = [init, ...above, c(31, 30, 'sh -c x'), c(32, 31, 'node slow.mjs'), c(33, 32, 'claude -p hi')];
    for (const table of [procs, [...procs].reverse()]) {
      const one = look(B, table);
      const night = only(one.sessions, 'nightly');
      assert.deepEqual([night.kind, night.jobs.length, night.jobs[0].pids.map((x) => x.pid)], ['check', 1, [31, 32, 33]]);
      assert.deepEqual(only(look(B, [init, c(32, 1, 'node slow.mjs')], { before: one.owners }).sessions, 'nightly').jobs.map((j) => j.pid), [32]);
    }
  }
  // what one left, first seen when its runner has gone, is in no list
  const sup = [init, TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' })];
  assert.deepEqual([listed(look(B, [...sup, c(90, 1, 'node slow.mjs')]).sessions), listed(look(B, [...sup, p(90, 1, 'node slow.mjs', { env: { ROLE: 'supervisor' }, cwd: A })]).sessions)], [[], []]);
  // the shell of a check is missing from the first look
  const shell = [init, p(30, 1, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A }), c(31, 30, 'sh -c x'), c(32, 31, 'node slow.mjs')];
  assert.deepEqual(listed(look(B, shell, { before: look(B, shell.filter((x) => x.pid !== 31)).owners }).sessions), [31, 32]);
  // it and the runner are
  assert.deepEqual(listed(look(B, shell, { before: look(B, shell.filter((x) => ![30, 31].includes(x.pid))).owners }).sessions), [31, 32]);
  // its shell is missing from the look that first sees what it started, and its id was another project's session's
  const other = look(B, [init, a(31, 1, 'claude', { env: worker('x-1', C), start: 5 })]).owners, bare = shell.map((x) => ({ ...x, env: x.pid === 30 ? {} : { RECURRING: env.RECURRING } }));
  const odd = look(B, bare.filter((x) => x.pid !== 31), { before: other }).owners;
  assert.deepEqual(listed(look(B, bare, { before: odd }).sessions), [31, 32]);
  // its runner can't be read in one look, and has gone in the next
  const blind = look(B, shell.map((x) => (x.pid === 30 ? { ...x, words: null, env: null } : x)), { before: look(B, shell).owners }).owners;
  assert.deepEqual(listed(look(B, shell.filter((x) => x.pid !== 30).map((x) => (x.pid === 31 ? { ...x, ppid: 1 } : x)), { before: blind }).sessions), [31, 32]);
  // a worker's check whose runner has gone, and whose shell two looks in a row don't have
  const w = worker('kit-1-a'), night = { env: { ...w, RECURRING: env.RECURRING }, cwd: A }, runs = [init, p(30, 1, 'node devteam.mjs recurring run --due', { env: w }), p(31, 30, 'sh -c x', night), p(32, 31, 'node slow.mjs', night)];
  const left = [init, { ...runs[2], ppid: 1 }, runs[3]];
  let past = look(B, runs).owners;
  for (const table of [[init, runs[3]], [init, runs[3]], left]) { const at = look(B, table, { before: past }); past = at.owners; assert.deepEqual([who(past, 32)[0], listed(at.sessions)], ['check', [32]]); }
  // its runner is missing from the first look
  const late = [init, p(30, 1, 'node devteam.mjs recurring', { cwd: A }), ...[c(31, 30, 'sh -c x'), c(32, 31, 'node slow.mjs')].map((x) => ({ ...x, env: { RECURRING: `30:${AT}:nightly` } }))];
  assert.deepEqual(listed(look(B, late, { before: look(B, late.filter((x) => x.pid !== 30)).owners }).sessions), [31, 32]);
  // its marker on what doesn't come from its runner proves nothing: an agent in a tmux that the check started has it too
  const tmux = [c(31, 30, 'sh -c x'), c(40, 31, 'tmux: server'), c(41, 40, '-bash'), c(42, 41, 'claude')];
  const start = [init, p(30, 1, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A })];
  const one = look(B, [...start, ...tmux]);
  assert.deepEqual(listed(one.sessions), [31]);
  const two = look(B, [...start, c(40, 1, 'tmux: server'), ...tmux.slice(2)], { before: one.owners });
  const three = look(B, [init, c(41, 1, '-bash'), c(42, 41, 'claude')], { before: two.owners });
  assert.deepEqual([listed(two.sessions), listed(three.sessions), listed(look(B, [init, c(41, 1, '-bash'), c(42, 41, 'claude')]).sessions)], [[], [], []]);
  // straight under its runner it is one at once, though what is above the runner can't be read; not while it can't be itself
  const by = { env: { ROLE: 'supervisor', RECURRING: `5:${AT}:links` }, cwd: A }, own = { env: { ...by.env, RECURRING: `30:${AT}:links` }, cwd: A };
  const high = [p(1, 0, 'tini -- x'), p(5, 1, 'node devteam.mjs recurring', { cwd: A }), { ...p(20, 1, '-bash', by), words: null }, p(21, 20, 'claude', by), p(30, 21, 'node devteam.mjs recurring run --due', by), p(31, 30, 'sh -c x', own)];
  assert.deepEqual(listed(look(B, high).sessions), [31]);
  assert.deepEqual(listed(look(B, high.map((x) => (x.pid === 31 ? { ...x, words: null } : x))).sessions), []);
  const db = high.map((x) => (x.pid === 31 ? { ...x, words: ['postgres'] } : x));
  assert.deepEqual(listed(look(B, db, { before: look(B, high.map((x) => (x.pid === 31 ? { ...x, words: null } : x))).owners }).sessions), []);
});

test('J10 nothing under a tmux, a database or a server is proven, also once that has gone', () => {
  const B = part();
  const env = worker('kit-1-a'), agent = pane(20, 'claude', env), init = p(1, 0, 'tini -- x');
  const e = (pid, ppid, words) => p(pid, ppid, words, { env });
  for (const words of ['tmux -L x new', 'postgres -D /x', 'node docs/devteam/scripts/devteam.mjs hub']) {
    const procs = (ppid) => [init, TMUX, ...agent, e(30, 21, 'bash t.sh'), ...(ppid === 31 ? [e(31, 30, words)] : []), e(32, ppid, 'bash'), e(33, 32, 'claude'), e(34, 33, 'node t.mjs')];
    const one = look(B, procs(31));
    assert.deepEqual(listed(one.sessions), [30], words);
    // unread between, and then gone: what was started in it is not taken for what a job left
    const gap = look(B, procs(31).filter((x) => x.pid !== 32), { before: one.owners });
    assert.deepEqual(listed(gap.sessions), [30], words);
    // it has gone, straight away and after a look in which it, or what it started, could not be read
    for (const between of [null, 32, 31]) {
      const last = between ? look(B, procs(31).filter((x) => x.pid !== between), { before: one.owners }).owners : one.owners;
      assert.deepEqual(listed(look(B, procs(1), { before: last }).sessions), [30], `${words}, gone`);
    }
    // it, or its environment too, can't be read at a later look: it is still what it was
    for (const lost of [{ words: null }, { words: [], env: null }]) assert.deepEqual(listed(look(B, procs(31).map((x) => (x.pid === 31 ? { ...x, ...lost } : x)), { before: one.owners }).sessions), [30], `${words}, read before`);
    // it has gone, and a job took over what it left, as one can that asks for its orphans
    const taken = look(B, procs(30), { before: one.owners });
    assert.deepEqual([listed(taken.sessions), partOf(taken.owners, 34)], [[30], 'spared'], `${words}, taken over`);
    // its command line can't be read
    assert.deepEqual([31, 32, 34].map((x) => partOf(look(B, procs(31).map((y) => (y.pid === 31 ? { ...y, words: null } : y))).owners, x)), ['unproven', 'unproven', 'unproven'], words);
    assert.deepEqual(listed(look(B, procs(31).map((x) => (x.pid === 31 ? { ...x, words: null } : x))).sessions), [30], `${words}, no words`);
    // it is missing from the first look and can't be read in the second, whether or not it has gone in the third
    const missing = look(B, procs(31).filter((x) => x.pid !== 31)).owners, blank = procs(31).map((x) => (x.pid === 31 ? { ...x, words: null, env: null } : x));
    const second = look(B, blank, { before: missing });
    for (const { sessions } of [second, look(B, procs(31), { before: second.owners }), look(B, procs(1), { before: second.owners })]) assert.deepEqual(listed(sessions), [30], `${words}, twice unread`);
    // first seen between its fork and its exec, as a job; then it can't be read, and something is under it; then it can
    const fork = look(B, [...procs(1).filter((x) => x.pid < 31), e(31, 30, 'bash t.sh')]);
    const lost = look(B, blank, { before: fork.owners });
    assert.deepEqual([listed(fork.sessions), listed(lost.sessions), listed(look(B, procs(31), { before: lost.owners }).sessions)], [[30, 31], [30], [30]], `${words}, forked`);
    // first seen with one of those above it missing: neither it nor what it runs is a job, until all can be read
    for (const lost of [31, 32]) {
      const first = look(B, procs(31).filter((x) => x.pid !== lost));
      assert.deepEqual(listed(first.sessions), [30], `${words}, without ${lost}`);
      assert.deepEqual(listed(look(B, procs(31), { before: first.owners }).sessions), [30], `${words}, then all`);
    }
  }
  // a job that takes orphans over gets the pane of a tmux in it, the session's own or another's: it stays what it was seen to be
  const w = worker('kit-1-a'), k = worker('kit-9-b', C), run = [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', w), p(30, 21, 'tini -s -- npm test', { env: w })];
  for (const env of [w, k]) for (const words of ['tmux -L x new', 'postgres -D /x', 'node docs/devteam/scripts/devteam.mjs hub']) {
    const under = (ppid) => [p(32, ppid, 'bash', { env }), p(33, 32, 'claude', { env }), p(34, 33, 'node t.mjs', { env })];
    let { owners: before, sessions } = look(B, [...run, p(31, 30, words, { env: w }), ...under(31)]);
    for (let n = 0; n < 4; n++) {
      assert.deepEqual([listed(sessions), who(before, 33)], [[30], ['worker', env === w ? 'alpha' : 'gamma', env.TICKET]], `${words}, look ${n}`);
      ({ owners: before, sessions } = look(B, [...run, ...under(30), ...(n > 1 ? [p(35, 34, 'node new.mjs', { env })] : [])], { before }));
    }
  }
  // a tmux that was read as a shell for a look, its pane with it, then as what it is; what it leaves to the job isn't one
  const sh = [...run.slice(0, -1), p(30, 21, 'bash run.sh', { env: w })], in32 = (up) => [p(32, up, '-bash', { env: k, sid: 32 }), p(33, 32, 'node t.mjs', { env: k, sid: 32 })];
  const race = [[...sh, p(31, 30, 'sh -c tmux', { env: w }), ...in32(31)], [...sh, p(31, 30, 'tmux', { env: w }), ...in32(31)], [...sh, ...in32(30)], [...sh, ...in32(30)]];
  let was;
  for (const [n, table] of race.entries()) { const at = look(B, table, { before: was }); was = at.owners; assert.deepEqual(listed(at.sessions), n ? [30] : [30, 31, 32, 33], `look ${n}`); }
  // what the job itself started and left is still its own
  const mine = look(B, [...run, p(36, 30, 'bash x.sh', { env: w }), p(37, 36, 'node y.mjs', { env: w })]);
  assert.deepEqual(listed(look(B, [...run, p(37, 30, 'node y.mjs', { env: w })], { before: mine.owners }).sessions), [30, 37]);
  // what it takes over that no look had under the tmux: a pane's shell with what is under it, or what that shell left. The
  // tmux runs still or has ended, was seen or not, by whatever had started it, with anything missing or unread on the way
  const mid = (up) => [p(28, 30, 'bash z.sh', { env: w }), p(29, up, 'tmux -L x new', { env: w })];
  for (const env of [w, k]) for (const sid of [40, 39]) {
    const new40 = [p(40, 30, '-bash', { env, sid }), p(41, 40, 'claude', { env, sid }), p(42, 41, 'node t.mjs', { env, sid })];
    const firsts = [null, [...run, ...mid(28)], [...run, ...mid(30)], [...run, ...mid(28)].filter((x) => x.pid !== 28), [...run, ...mid(28)].map((x) => (x.pid === 29 ? { ...x, words: null } : x)), [...run, ...mid(28)].map((x) => (x.pid === 29 ? { ...x, words: ['sh', '-c', 'tmux'] } : x))];
    for (const [n, first] of firsts.entries()) for (const still of [[], mid(30).slice(1), mid(28)]) for (const gone of [0, 30, 40]) {
      let before = first ? look(B, first).owners : new Map();
      for (let l = 0; l < 3; l++) {
        const at = look(B, [...run, ...still, ...new40].filter((x) => l || x.pid !== gone), { before }), ids = listed(at.sessions).filter((x) => x > 30 && x < 40 ? false : x !== 30);
        assert.deepEqual(ids, [], `${env.TICKET}, ${sid}, first ${n}, without ${gone}, look ${l}`); before = at.owners;
      }
    }
  }
  // and beside a tmux or a database, before or after it, what the job starts is one
  for (const words of ['tmux -L x new', 'postgres -D /x']) assert.deepEqual(listed(look(B, [...run, p(35, 30, 'bash a.sh', { env: w }), p(31, 30, words, { env: w }), { ...p(32, 30, 'x', { env: w }), words: null }, p(33, 30, 'node w.mjs', { env: w }), p(34, 33, 'node d.mjs', { env: w })]).sessions), [30, 33, 34, 35]);
});

test('J11 an agent and all that it stands under are in no job, whatever they were taken for', () => {
  const B = part(), env = worker('kit-1-a'), init = p(1, 0, 'tini -- x'), e = (pid, ppid, words, more) => p(pid, ppid, words, { env, ...more });
  // an agent under a job: the job and the shell between are left, what is beside them isn't
  const inner = (agent) => [init, TMUX, ...pane(20, 'claude', env), e(30, 21, 'node up.mjs'), e(31, 30, 'bash'), { ...e(32, 31, 'claude'), agent }, e(33, 32, 'node t.mjs'), e(34, 30, 'node beside.mjs')];
  const first = look(B, inner(false)), then = look(B, inner(true), { before: first.owners }), s = only(then.sessions, 'kit-1-a');
  assert.deepEqual([listed(first.sessions), listed(then.sessions)], [[30, 31, 32, 33, 34], [33, 34]]);
  assert.deepEqual([s.agents, s.unproven, s.processes], [[21, 32], { processes: 2, memory: 2 * MB }, 6]);
  // it isn't in this look, so it may only have been missed; nor in the next, so it has ended, and they are a job again
  const ended = inner(true).filter((x) => ![32, 33].includes(x.pid)), once = look(B, ended, { before: then.owners });
  assert.deepEqual([listed(once.sessions), listed(look(B, ended, { before: once.owners }).sessions)], [[34], [30, 31, 34]]);
  // a look, or two, that miss what stands between it and the job
  let past = then.owners;
  for (let i = 0; i < 2; i++) { const at = look(B, inner(true).filter((x) => x.pid !== 31), { before: past }); past = at.owners; assert.deepEqual(listed(at.sessions), [33, 34]); }
  // what stood between has ended: the job is one again at once
  assert.deepEqual(listed(look(B, inner(true).filter((x) => x.pid !== 31).map((x) => (x.pid === 32 ? { ...x, ppid: 1 } : x)), { before: past }).sessions), [30, 33, 34]);
  // the same for a worker's agent under a supervisor's job
  const sup = { env: { ROLE: 'supervisor' }, cwd: A }, two2 = [init, TMUX, ...pane(20, 'claude', sup.env), p(30, 21, 'node up.mjs', sup), a(32, 30, 'claude', { env }), e(33, 32, 'node t.mjs')], at2 = look(B, two2);
  assert.deepEqual([listed(at2.sessions), listed(look(B, two2.filter((x) => x.pid !== 32), { before: at2.owners }).sessions)], [[33], [33]]);
  // a child caught between its fork and its exec looks like the agent, and was given for that look; then it is what it is
  for (const [mine, cwd] of [[env, A], [{ ROLE: 'supervisor' }, C]]) for (const [words, ids] of [['bash job.sh', [30, 31, 32]], ['claude -p hi', [30, 31, 32]], ['tmux new', []], ['postgres -D /x', []], ['node docs/devteam/scripts/devteam.mjs hub', []]]) {
    const top = [init, TMUX, ...pane(20, 'claude --x', mine)], has = { env: mine, cwd }, fork = look(B, [...top, a(30, 21, 'claude --x', { env: mine, cwd: A })]);
    const now = [...top, p(30, 21, words, has), p(31, 30, 'bash', has), p(32, 31, 'node t.mjs', has)], what = `${mine.ROLE}, ${words}`;
    const then = look(B, now, { before: fork.owners });
    assert.deepEqual([listed(fork.sessions), listed(then.sessions), then.owners.get(30).id], [[], ids, then.owners.get(21).id], what);
    // its command line can't be read at the look between
    const blind = look(B, now.slice(0, 5).map((x) => (x.pid === 30 ? { ...x, words: [], env: {} } : x)), { before: fork.owners });
    assert.deepEqual([listed(blind.sessions), listed(look(B, now, { before: blind.owners }).sessions)], [[], ids], `${what}, unread between`);
    // the same with something under it already: it isn't judged until the child can be read
    const kids = [p(31, 30, '-bash', { env: worker('kit-9-b', C), cwd: C }), p(32, 31, 'claude', { env: worker('kit-9-b', C), cwd: C })], dim = look(B, [...top, { ...p(30, 21, words, has), words: null }, ...kids], { before: fork.owners });
    assert.deepEqual([listed(dim.sessions), listed(look(B, [...top, p(30, 21, words, has), ...kids], { before: dim.owners }).sessions)], [[], ids], `${what}, unread with something under it`);
    // and it is given still
    if (!ids.length) assert.deepEqual(listed(look(B, now, { before: fork.owners, agents: given([...top, a(30, 21, 'x')]) }).sessions), [], `${what}, given still`);
  }
  // an agent of no session here, and of one that has no jobs
  for (const other of [{}, { HOME: A, ROLE: 'session', THREAD: 't-1' }]) assert.deepEqual(listed(look(B, [init, TMUX, ...pane(20, 'claude', env), e(30, 21, 'node up.mjs'), a(32, 30, 'claude', { env: other }), e(34, 30, 'node beside.mjs')]).sessions), [34]);
  // its shell's id is a job's by now, in a table that still has the old parent: a parent is no younger than its child
  const seen = look(B, [init, TMUX, ...pane(20, 'claude', env), e(41, 21, 'node t.mjs')]).owners;
  const torn = [init, TMUX, a(21, 20, 'claude', { env }), e(41, 21, 'node t.mjs'), e(20, 41, 'node x.mjs', { start: 950000 })];
  const two = look(B, torn, { before: seen });
  assert.deepEqual([partOf(two.owners, 21), listed(two.sessions)], ['agent', [20, 41]]);
  assert.deepEqual(listed(look(B, torn.map((x) => (x.pid === 21 ? { ...x, ppid: 1 } : x)), { before: two.owners }).sessions), [20, 41]);
  // the pane's row is the torn one: all above the agent and under it is still judged from the top down
  const from = { THREAD: 't-1' }, has = { env: { ...from, ...env }, cwd: A }, ring = [init, p(10, 1, 'tmux: server', { env: from }), p(20, 41, '-bash', { env: from, cwd: A }), a(21, 20, 'claude', has), p(40, 21, 'bash x.sh', has), p(41, 40, 'node t.mjs', has)];
  for (const table of [ring, [...ring].reverse(), [ring[5], ...ring.slice(0, 5)]]) assert.deepEqual([who(look(B, table).owners, 21), listed(look(B, table).sessions)], [['worker', 'alpha', 'kit-1-a'], [40, 41]]);
  // nor does its session come from one that had the id later
  assert.equal(look(B, [init, p(61, 60, 'sleep 9')], { before: look(B, [init, TMUX, ...pane(20, 'claude', env), e(60, 21, 'node x.mjs', { start: 950000 })]).owners }).owners.get(61).kind, 'none');
  // nor does one that isn't given become a job by it
  const plain = [init, e(22, 30, 'node old.mjs'), ...pane(20, 'claude', env), e(30, 21, 'node x.mjs', { start: 950000 })];
  assert.deepEqual(listed(look(B, plain).sessions), [30]);
});

test('J12 an agent that is not given, and that a check or another session\'s job starts, is part of that job', () => {
  const B = part(), init = p(1, 0, 'tini -- x'), sup = { ROLE: 'supervisor' }, w = worker('kit-1-a'), mark = { ...w, RECURRING: `5:${AT}:nightly` };
  const up = (agent) => [init, TMUX, ...pane(20, 'claude', sup), p(30, 21, 'bash up.sh', { env: sup, cwd: A }), { ...p(31, 30, 'claude', { env: sup, cwd: C }), agent }];
  const night = (agent) => [init, p(5, 1, 'node devteam.mjs recurring', { cwd: A }), p(6, 5, 'sh -c x', { env: mark, cwd: A }), { ...p(7, 6, 'claude', { env: mark, cwd: A }), agent }, p(8, 7, 'node t.mjs', { env: mark, cwd: A })];
  assert.deepEqual([listed(look(B, up(false)).sessions), listed(look(B, night(false)).sessions)], [[30, 31], [6, 7, 8]]);
  // two of one session, the second an exact restart under the first or a job's: neither is a job, and what each starts is
  const again = [init, TMUX, ...pane(20, 'claude', w), p(22, 21, 'node a.mjs', { env: w }), a(23, 21, 'claude', { env: w }), p(24, 23, 'node b.mjs', { env: w }), p(30, 21, 'bash x.sh', { env: w }), a(31, 30, 'claude', { env: w }), p(32, 31, 'node c.mjs', { env: w }), p(33, 30, 'claude -p hi', { env: w })];
  const two = look(B, again).sessions;
  assert.deepEqual([only(two, 'kit-1-a').agents, listed(two)], [[21, 23, 31], [22, 24, 32, 33]]);
  // given, neither it nor what it stands under is
  const at = look(B, night(true));
  assert.deepEqual([listed(look(B, up(true)).sessions), listed(at.sessions), who(at.owners, 7)[0], who(at.owners, 8)[0]], [[], [8], 'worker', 'worker']);
});

// §5 of the document: each way to a wrong stop. looks: the tables, the last of which is judged; stop: who of them is
// wrongly listed there; not: a row for each of its conditions, the looks without it, where none of those is
const env = worker('kit-1-a'), k = { env: worker('kit-9-b', C), cwd: C }, e = (pid, ppid, words, more) => p(pid, ppid, words, { env, ...more });
const top = [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', env)];
const left = (up, sid) => [p(32, up, 'claude', { ...k, sid }), p(33, 32, 'node t.mjs', { ...k, sid })];
const DB = (up, sid) => e(31, up, 'postgres -D /x', { sid }), MUX = (up) => e(31, up, 'tmux -L x new');
const taker = (words) => [...top, e(30, 21, words, { sid: 20 })];
const chain = [...top, e(30, 21, 'node up.mjs'), e(31, 30, 'bash x.sh'), a(32, 31, 'claude', { env }), e(33, 32, 'node t.mjs')], broken = chain.filter((x) => x.pid !== 31);
const start = (agent, launcher) => [p(1, 0, 'tini -- x'), TMUX, p(20, 10, '-bash'), { ...e(21, 20, 'bash start.sh'), agent: launcher }, { ...e(22, 21, 'claude'), agent }, e(23, 22, 'node t.mjs')];
const early = chain.map((x) => (x.pid === 32 ? { ...x, agent: false } : x));
const nested = (agent, words = 'bash up.sh') => [...top, e(30, 21, words), { ...p(32, 30, 'claude', k), agent }, p(33, 32, 'node t.mjs', k)];
const gone = (agent) => [...nested(agent), p(34, 33, 'node u.mjs', k)], after = gone(true).filter((x) => x.pid !== 33).map((x) => (x.pid === 34 ? { ...x, ppid: 1 } : x));
// a check whose runner is 5, and what a tmux in it leaves to that; the shell of one, as it forks and as it is
const mark = { RECURRING: `5:${AT}:nightly` }, check = (env, up, sid = 32) => [p(1, 0, 'tini -- x'), p(5, 1, 'node devteam.mjs recurring', { env: { ROLE: 'supervisor' }, cwd: A }), p(6, 5, 'sh -c x', { env: { ROLE: 'supervisor', ...mark }, cwd: A }), p(32, up, '-bash', { ...k, env: { ...k.env, ...env }, sid }), p(33, 32, 'node t.mjs', { ...k, env: { ...k.env, ...env }, sid })];
const sup = { env: { ROLE: 'supervisor' }, cwd: A }, runs = (up, words, env) => [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', sup.env), ...(up === 30 ? [p(30, 21, 'node devteam.mjs recurring', sup)] : []), p(31, up, words, { env: { ...sup.env, ...env }, cwd: A, sid: 31 })];
const forked = runs(30, 'node devteam.mjs recurring', {}), its = { RECURRING: `30:${AT}:nightly` };
const WAYS = {
  W1: { looks: [[...taker('tini -s -- npm test'), ...left(30, 20)]], stop: [32, 33], not: {
    'the job takes no orphans over': [[...taker('tini -s -- npm test'), ...left(1, 20)]],
    'a look had it where it came from': [[...taker('tini -s -- npm test'), DB(30, 20), ...left(31, 20)], [...taker('tini -s -- npm test'), ...left(30, 20)]],
    'it has another kernel session': [[...taker('tini -s -- npm test'), ...left(30, 32)]] } },
  W2: { looks: [[...taker('bash run.sh'), ...left(30, 32)]], stop: [32, 33], not: {
    'it is called something else': [[...taker('python run.py'), ...left(30, 32)]],
    'the job takes no orphans over': [[...taker('bash run.sh'), ...left(1, 32)]],
    'a look had it where it came from': [[...taker('bash run.sh'), MUX(30), ...left(31, 32)], [...taker('bash run.sh'), ...left(30, 32)]],
    'it leads no kernel session': [[...taker('bash run.sh'), ...left(30, 29)]] } },
  W3: { looks: [[...top, ...left(21, 32)]], stop: [32, 33], not: {
    'the agent takes no orphans over': [[...top, ...left(1, 32)]],
    'a look had it where it came from': [[...top, MUX(21), ...left(31, 32)], [...top, ...left(21, 32)]],
    'it has neither kernel session': [[...top, ...left(21, 29)]] } },
  W4: { looks: [nested(false)], stop: [32, 33], own: 'kit-9-b', not: {
    'it is given': [nested(true)],
    'a tmux is between': [nested(false, 'tmux -L x new')],
    'nothing of a given agent\'s started it': [nested(false).map((x) => (x.pid === 32 ? { ...x, ppid: 1 } : x))],
    'it was given at the look that had them': [gone(true), after] } },
  W5: { looks: [start(false, true)], stop: [22], not: { 'it is given too': [start(true, true)], 'its launcher isn\'t given': [start(false, false)] } },
  W6: { looks: [[...top, e(31, 21, 'zellij --server'), ...left(31, 20)]], stop: [31, 32, 33], not: {
    'it is known by its name': [[...top, MUX(21), ...left(31, 20)]],
    'nothing of a given agent\'s started it': [[...top, e(31, 1, 'zellij --server'), ...left(31, 20)]] } },
  W7: { looks: [[...top, e(31, 21, 'sh -c tmux')]], stop: [31], not: {
    'its command line was read after': [[...top, MUX(21)]],
    'it is the next look': [[...top, e(31, 21, 'sh -c tmux')], [...top, MUX(21), ...left(31, 32)]] } },
  W8: { looks: [broken], stop: [30], not: {
    'it is no job': [broken.map((x) => (x.pid === 30 ? { ...x, ppid: 1 } : x))],
    'nothing is missing': [chain],
    'a look had the whole way up': [chain, broken, broken],
    'a look had it before the agent was given': [early, broken],
    'a look had it before that, and two have missed the one between': [early, broken, broken] } },
  W9: { looks: [[...top, e(40, 21, 'node t.mjs')], [...top, p(40, 1, 'vim', k)]], stop: [40], not: {
    'its start time is another': [[...top, e(40, 21, 'node t.mjs')], [...top, p(40, 1, 'vim', { ...k, start: 80001 })]] } },
  W10: { looks: [[...top, e(31, 21, 'sh -c tmux'), ...left(31, 32)], [...top, ...left(1, 32)], [...top, ...left(1, 32)]], stop: [32, 33], not: {
    'its parent\'s command line was read after its row': [[...top, MUX(21), ...left(31, 32)], [...top, ...left(1, 32)]],
    'a later look has both': [[...top, e(31, 21, 'sh -c tmux'), ...left(31, 32)], [...top, MUX(21), ...left(31, 32)], [...top, ...left(1, 32)]] } },
  W11: { looks: [check(mark, 5)], stop: [32, 33], not: {
    'the runner takes no orphans over': [check(mark, 1)],
    'a look had it where it came from': [[...check(mark, 7), p(7, 6, 'tmux -L x new', { env: { ROLE: 'supervisor', ...mark }, cwd: A })], check(mark, 5)],
    'it has neither kernel session': [check(mark, 5, 29)],
    'it hasn\'t the check\'s marker': [check({}, 5)] } },
  W12: { looks: [forked, runs(1, 'sh -c x', its)], stop: [31], own: 'nightly', not: {
    'it was seen after its exec': [runs(30, 'sh -c x', its), runs(1, 'sh -c x', its)],
    'its runner is there at the next look': [forked, runs(30, 'sh -c x', its), runs(1, 'sh -c x', its)] } },
};
const last = (B, looks, opts) => { let at; for (const table of looks) at = look(B, table, { before: at?.owners, ...opts }); return at; };

test('W the ways to a wrong stop are the document\'s, each needs every one of its conditions, and none reaches a given agent', () => {
  const B = part(), table = rows('');
  assert.deepEqual(table.map((r) => r[0]), Object.keys(WAYS));
  for (const [i, [name, { looks, stop, own, not }]] of Object.entries(WAYS).entries()) {
    const hit = (at) => listed(new Map([...at.sessions].filter(([, s]) => s.name !== own))).filter((pid) => stop.includes(pid)); // own: whose they are, where one can say
    assert.deepEqual(hit(last(B, looks)), stop, `${name}: ${table[i][1]}`);
    for (const [why, without] of Object.entries(not)) assert.deepEqual(hit(last(B, without)), [], `${name}, but ${why}`);
    // whichever of them is an agent that is given isn't listed, nor is what it stands under
    for (const pid of stop) {
      const agents = [...looks.at(-1).filter((x) => x.pid === pid), ...looks.at(-1).filter((x) => x.agent)].map(({ pid, start }) => ({ pid, start }));
      assert.ok(!listed(last(B, looks, { agents }).sessions).includes(pid), `${name}: ${pid}, given`);
    }
  }
});

test('J17 the other ways into W1, W4 and W8: a tmux with -D, what an agent left before it was given, a given agent that isn\'t in the table', () => {
  const B = part(), fg = [...taker('tini -s -- npm test'), e(31, 30, 'tmux -D', { sid: 20 }), ...left(31, 20)], freed = [...taker('tini -s -- npm test'), ...left(30, 20)];
  assert.deepEqual([listed(look(B, fg).sessions), listed(look(B, freed).sessions), listed(look(B, freed, { before: look(B, fg).owners }).sessions)], [[30], [30, 32, 33], [30]]);
  const then = look(B, after, { before: look(B, gone(false)).owners }), wrong = (at) => only(at.sessions, 'kit-1-a').jobs.flatMap((j) => j.pids.map((x) => x.pid));
  assert.deepEqual([wrong(then), wrong(look(B, after, { before: then.owners })), wrong(last(B, [gone(true), after]))], [[34], [34], []]);
  // the same while it stands under the agent still, left to what takes orphans over there; and when one between can't be read
  const inner = (agent, up = 34) => [...nested(agent).slice(0, -1), p(33, 32, 'python3 take.py', k), ...(up === 34 ? [p(34, 33, 'sh mid.sh', k)] : []), p(35, up, 'sleep 9', k)];
  assert.deepEqual([wrong(last(B, [inner(false), inner(true, 33), inner(true, 33)])), wrong(last(B, [inner(true), inner(true, 33)])), wrong(last(B, [inner(false), inner(true)]))], [[35], [], []]);
  const dim = gone(true).map((x) => (x.pid === 33 ? { ...x, words: null } : x));
  assert.deepEqual([wrong(last(B, [gone(false), dim])), wrong(last(B, [gone(false), dim, gone(true)])), wrong(last(B, [gone(false), dim, after]))], [[34], [], [34]]);
  // what a tmux's pane left behind, with a kernel session of its own and with the pane's
  assert.deepEqual([32, 29].map((sid) => listed(look(B, [...taker('bash run.sh'), p(32, 30, 'sleep 311', { ...k, sid })]).sessions)), [[30, 32], [30]]);
  // the shell of a check is there with its runner at the next look, but its environment can't be read
  const shy = runs(30, 'sh -c x', its).map((x) => (x.pid === 31 ? { ...x, env: null } : x));
  assert.deepEqual(only(last(B, [forked, shy, runs(1, 'sh -c x', its)]).sessions, 'supervisor').jobs.map((j) => j.pid), [31]);
  // read again, the table has the agent
  const less = chain.filter((x) => ![32, 33].includes(x.pid)), agents = given(chain);
  assert.deepEqual([listed(look(B, less, { agents }).sessions), listed(look(B, chain, { agents }).sessions)], [[30, 31], [33]]);
  const known = look(B, less, { agents, before: look(B, chain).owners });
  assert.deepEqual([listed(known.sessions), listed(look(B, less, { agents, before: known.owners }).sessions)], [[], [30, 31]]);
  // what it started is there still
  let past = look(B, chain);
  for (let n = 0; n < 3; n++) { past = look(B, chain.filter((x) => x.pid !== 32), { before: past.owners }); assert.deepEqual(listed(past.sessions), [33]); }
  // also what it has started since, though no look had the two together
  past = look(B, chain.filter((x) => x.pid !== 33));
  for (let n = 0; n < 3; n++) { past = look(B, chain.filter((x) => x.pid !== 32), { before: past.owners }); assert.ok(!listed(past.sessions).some((pid) => [30, 31].includes(pid)), `look ${n}`); }
  // what stood between has ended, and the agent is left to one further up, whose own row is missing
  const high = [...top, e(24, 21, 'node up.mjs'), e(25, 24, 'tini -s -- npm test'), e(31, 25, 'bash x.sh'), a(32, 31, 'claude', { env })];
  assert.deepEqual(listed(look(B, high.filter((x) => ![25, 31].includes(x.pid)).map((x) => (x.pid === 32 ? { ...x, ppid: 25 } : x)), { before: look(B, high).owners }).sessions), []);
  // the agent's row names an id that a job, younger than it, has by now: that isn't above it
  const reused = [...top, a(22, 21, 'claude', { env }), e(30, 21, 'bash x.sh'), e(31, 30, 'node t.mjs')];
  assert.deepEqual(listed(look(B, reused.map((x) => (x.pid === 22 ? { ...x, ppid: 31 } : x)), { before: look(B, reused).owners }).sessions), [30, 31]);
  // and where it stood before still is
  const under31 = [...top, e(30, 21, 'bash up.sh'), a(31, 30, 'claude', { env }), e(40, 21, 'bash x.sh')], at31 = look(B, under31).owners;
  assert.deepEqual(listed(look(B, under31.map((x) => (x.pid === 31 ? { ...x, ppid: 40 } : x)), { before: at31 }).sessions), [40]);
  // the id of the one between is a younger process's by now: what was above it isn't known any more
  const taken = chain.map((x) => (x.pid === 31 ? e(31, 1, 'vim', { start: 950000 }) : x));
  assert.deepEqual([listed(look(B, broken, { before: look(B, chain).owners }).sessions), listed(look(B, taken, { before: look(B, chain).owners }).sessions)], [[33], [30, 33]]);
  // what takes the orphans over is never in the table: what is remembered doesn't grow by a look
  let on = look(B, [...top, e(100, 21, 'bash x.sh')]);
  for (let n = 1; n < 40; n++) on = look(B, [...top, e(99 + n, 50, 'bash x.sh'), e(100 + n, 99 + n, 'bash x.sh')], { before: on.owners });
  assert.ok(on.parts.size < 12, `${on.parts.size} remembered`);
});

test('J18 how far a wrong listing reaches: under one that isn\'t listed itself, after the first is put right, and an id used again on the way up', () => {
  const B = part(), its2 = (at, name) => only(at.sessions, name)?.jobs.flatMap((j) => j.pids.map((x) => x.pid)) ?? [];
  // a pane's shell taken over with a given agent in it: that shell isn't listed, what else it started is
  const pane2 = (up) => [...taker('bash run.sh'), p(32, up, '-bash', { ...k, sid: 32 }), a(33, 32, 'claude', { ...k, sid: 32 }), p(34, 32, 'sh -c x', { ...k, sid: 32 }), p(35, 34, 'sleep 302', { ...k, sid: 32 })];
  const one = look(B, pane2(30));
  assert.deepEqual([its2(one, 'kit-1-a'), its2(look(B, pane2(30), { before: one.owners }), 'kit-1-a')], [[34, 35], [34, 35]]);
  // with a look that had the tmux neither is, nor the job, which the agent stands under
  const tmux = [...pane2(31), MUX(30)];
  assert.deepEqual(listed(look(B, pane2(30), { before: look(B, tmux).owners }).sessions), []);
  // the shell of a check, seen in its fork, then unread with something under it: it is put right, that isn't
  const with33 = (env) => [...runs(30, 'sh -c x', its).map((x) => (x.pid === 31 ? { ...x, env } : x)), p(33, 31, 'node slow.mjs', { env: { ...sup.env, ...its }, cwd: A, sid: 31 })], full = { ...sup.env, ...its };
  const then = last(B, [forked, with33(null), with33(full), with33(full)]);
  assert.deepEqual([its2(then, 'nightly'), its2(then, 'supervisor').includes(33)], [[31], true]);
  // nor is the shell, while the runner's command line can't be read
  const dumb = with33(full).slice(0, -1).map((x) => (x.pid === 30 ? { ...x, words: null } : x));
  assert.deepEqual([its2(last(B, [forked, dumb]), 'supervisor').includes(31), its2(last(B, [forked, with33(full).slice(0, -1)]), 'nightly')], [true, [31]]);
  // an agent under an agent that is given late: its work leaves the old session's list, and is in the new one's until it is given too
  const deep = (one, two) => [...nested(one).slice(0, -1), { ...p(33, 32, 'claude', { env: worker('kit-7-c', C), cwd: C }), agent: two }, p(34, 33, 'node t.mjs', { env: worker('kit-7-c', C), cwd: C })];
  const inner = [[deep(false, false)], [deep(false, false), deep(true, false)], [deep(false, false), deep(true, false), deep(true, true)]].map((looks) => last(B, looks));
  assert.deepEqual(inner.map((at) => ['kit-1-a', 'kit-9-b', 'kit-7-c'].map((n) => its2(at, n).includes(34))), [[true, false, false], [false, true, false], [false, false, true]]);
  // a row read while it moved names a younger process as its parent: what was above it stays so, and a job there is left out for that look
  const torn = [...top, e(40, 21, 'bash job.sh'), e(41, 40, 'bash a.sh'), e(42, 41, 'node b.mjs'), a(43, 42, 'claude', { env })];
  const moves = (up) => [...torn.filter((x) => x.pid !== 41).map((x) => (x.pid === 42 ? { ...x, ppid: up } : x)), e(50, 21, 'vim')];
  assert.deepEqual([[torn], [torn, moves(50)], [torn, moves(50), moves(1)]].map((looks) => listed(last(B, looks).sessions).includes(40)), [false, false, true]);
  // the agent is missing for good; what it started holds it in memory, but not over one between that no look had
  const held = [...top, e(30, 21, 'node up.mjs'), a(32, 30, 'claude', { env })], none32 = held.slice(0, -1), child = (up) => e(41, up, 'node t.mjs');
  assert.deepEqual([32, 40].map((up) => its2(last(B, [[...held, child(up)], ...Array(3).fill([...none32, child(up)])]), 'kit-1-a').includes(30)), [false, true]);
  // what an agent of no project here had started before it was given
  const none = (agent) => nested(agent).map((x) => (x.pid >= 32 ? { ...x, env: { ...x.env, HOME: '/elsewhere' }, cwd: '/elsewhere' } : x));
  assert.deepEqual(its2(last(B, [none(false), none(true), none(true)]), 'kit-1-a'), [33]);
  // the first is given later: what is where it was first seen, all the way up, is put right; what was left to the first isn't
  const line = [...nested(false), p(34, 33, 'node u.mjs', k), p(35, 34, 'node v.mjs', k)], given = (x) => (x.pid === 32 ? { ...x, agent: true } : x);
  const moved = line.filter((x) => x.pid !== 33).map((x) => given(x.pid === 34 ? { ...x, ppid: 32 } : x));
  assert.deepEqual([its2(last(B, [line, line.map(given)]), 'kit-1-a'), its2(last(B, [line, moved, moved, moved]), 'kit-1-a')], [[], [34, 35]]);
  // the first has ended: what it left stays listed, until it is given itself, or two looks in a row have missed it and it has its own session again
  const alone = [...line.filter((x) => x.pid < 32), p(33, 1, 'node t.mjs', k)], without = alone.slice(0, -1);
  const ends = [[line, alone, alone], [line, alone, without, alone], [line, alone, without, without, alone], [line, alone, [...without, { ...alone.at(-1), agent: true }]]];
  assert.deepEqual(ends.map((looks) => its2(last(B, looks), 'kit-1-a').includes(33)), [true, true, false, false]);
  // a tmux or a database read late, under an agent given late: what is under it is put right while both are in one session
  for (const words of ['tmux new', 'postgres -D /x']) {
    const m = (agent, w) => [...nested(agent).slice(0, -1), p(34, 32, w, k), p(35, 34, '-bash', { env: worker('kit-7-c', C), cwd: C, sid: 35 }), p(36, 35, 'node t.mjs', { env: worker('kit-7-c', C), cwd: C, sid: 35 })];
    const [none, both, first, read] = [m(false, 'sh -c x'), m(true, words), m(true, 'sh -c x'), m(false, words)];
    assert.deepEqual([[none, both, both, both], [none, first, both], [none, read, both]].map((looks) => listed(last(B, looks).sessions).filter((x) => x > 34)), [[35, 36], [], []], words);
  }
  // one between has ended and its id is another's; the one it leaves is missing: what is above isn't known
  const way = [...top, e(30, 21, 'tini -s -- npm test'), e(31, 30, 'bash a.sh'), e(32, 31, 'node up.mjs'), a(33, 32, 'claude', { env })];
  const now = (reused) => [...top, way.find((x) => x.pid === 30), ...(reused ? [e(31, 1, 'vim', { start: 950000 })] : []), way.at(-1)];
  assert.deepEqual([true, false].map((v) => listed(look(B, now(v), { before: look(B, way).owners }).sessions)), [[30], []]);
});

test('J19 a table with a process id in two rows is refused, whatever the two are and in either order, and the next look goes on from the last good one', () => {
  const B = part(), base = [...top, e(30, 21, 'bash x.sh')], old = e(40, 30, 'node old.mjs', { start: 80000 }), at = { start: 99000 }, wrong = [];
  for (const [what, row] of Object.entries({
    'a given agent': e(40, 30, 'claude', { ...at, agent: true }), 'another session\'s agent': a(40, 30, 'claude', { ...k, ...at }),
    'a pane\'s shell': p(40, 10, '-bash', at), 'an owner\'s process': p(40, 1, 'node mine.mjs', { env: { HOME: A, ROLE: 'session', THREAD: 't-1' }, cwd: A, ...at }),
    'the same process': { ...old, ppid: 21 }, 'the same row': { ...old }, 'the very same row': old,
  })) for (const [order, two] of [['last', [old, row]], ['first', [row, old]]]) for (const rows of [[...base, ...two], [...two, ...base], [two[0], ...base, two[1]]]) {
    let listed40 = null;
    try { listed40 = listed(look(B, rows).sessions); } catch (x) { assert.match(x.message, /^session-jobs: process id 40 is in the table twice: read it again$/, what); }
    if (listed40) wrong.push(`${what}, ${order}: ${listed40}`);
  }
  assert.deepEqual(wrong, []);
  // also when it is one object in two places, which look would have copied
  const same = [...base, old, old].map((x) => ({ sid: 20, ...x })), one = [...same.slice(0, -1), same.at(-2)];
  assert.throws(() => B.list(one, B.owner(one, { roots, agents: [] })), /process id 40 is in the table twice/);
  // the refused look leaves the last good one as it was: what had an agent under it stays out of the lists while the agent's row is missing
  const good = look(B, [...base, a(40, 30, 'claude', { ...k, ...at })]), was = JSON.stringify([...good.owners, ...good.parts]);
  assert.throws(() => look(B, [...base, old, a(40, 30, 'claude', { ...k, ...at })], { before: good.owners }));
  assert.equal(JSON.stringify([...good.owners, ...good.parts]), was);
  assert.deepEqual(listed(look(B, base, { before: good.owners }).sessions), []);
});

test('J16 jobs of one size go by the other measure, and a way up that is missing further off is remembered too', () => {
  const B = part(), two = [...top, e(30, 21, 'bash a.sh', { memory: 2 * MB }), e(31, 21, 'bash b.sh'), e(32, 31, 'node t.mjs'), e(33, 21, 'bash c.sh', { memory: 3 * MB })];
  const order = (by) => only(look(B, two, { by }).sessions, 'kit-1-a').jobs.map((j) => j.pid);
  assert.deepEqual([order('memory'), order('processes')], [[33, 31, 30], [31, 33, 30]]);
  const far = [...top, e(30, 21, 'node up.mjs'), e(31, 30, 'bash x.sh'), e(32, 31, 'bash y.sh'), a(33, 32, 'claude', { env }), e(34, 33, 'node t.mjs')];
  const all = look(B, far), less = look(B, far.filter((x) => x.pid !== 31), { before: all.owners });
  assert.deepEqual([listed(all.sessions), listed(less.sessions)], [[34], [34]]);
  // two looks miss what is straight above the agent, so nothing is remembered of that; it is back when the next one up is missing
  let past = all;
  for (const pid of [32, 32, 31]) { past = look(B, far.filter((x) => x.pid !== pid), { before: past.owners }); assert.ok(!listed(past.sessions).includes(30), `without ${pid}`); }
  // that is remembered for as long as one below it is there, and no longer
  for (let n = 0; n < 3; n++) past = look(B, far.filter((x) => x.pid !== 31), { before: past.owners });
  const has = [past.parts.has(31)];
  for (let n = 0; n < 2; n++) { past = look(B, top, { before: past.owners }); has.push(past.parts.has(31)); }
  assert.deepEqual([has, past.parts.size], [[true, true, false], top.length]);
  // one whose memory wasn't read adds none
  const some = only(look(B, [...top, e(30, 21, 'bash a.sh', { memory: undefined }), e(31, 30, 'node t.mjs')]).sessions, 'kit-1-a').jobs[0];
  assert.deepEqual([some.processes, some.memory], [2, MB]);
  // an agent that isn't given any more, and runs something else, is counted with what is unproven
  const none = look(B, top.map((x) => (x.pid === 21 ? { ...x, words: ['bash', 'x.sh'] } : x)), { before: look(B, top).owners, agents: [] });
  assert.deepEqual([none.parts.get(21).part, only(none.sessions, 'kit-1-a').unproven.processes], ['unproven', 1]);
  // what stood between has ended, and the row of process 1 is missing: the agent stands under none of it now
  const moved = far.filter((x) => ![1, 32].includes(x.pid)).map((x) => (x.pid === 33 ? { ...x, ppid: 1 } : x));
  assert.deepEqual(listed(look(B, moved, { before: all.owners }).sessions), [30, 31, 34]);
  // a check's process that isn't proven has nothing under it that is, though that comes from the runner
  const mark = { env: { ROLE: 'supervisor', RECURRING: `30:${AT}:nightly` }, cwd: A }, sup = { env: { ROLE: 'supervisor' }, cwd: A };
  const run = [p(1, 0, 'tini -- x'), p(30, 1, 'node devteam.mjs recurring', sup), p(31, 30, 'tini -s -- npm test', mark), p(32, 31, 'node t.mjs', { ...mark, sid: 5 }), p(33, 32, 'node u.mjs', { ...mark, sid: 5 })];
  assert.deepEqual(listed(look(B, run).sessions), [31]);
  // straight under its runner only by lineage (run), not by what its marker says
  const own = look(B, run).owners, at = own.get(31);
  assert.deepEqual([true, false].map((v) => listed(B.list(sids(run), new Map([...own, [31, { ...at, run: v }]])).sessions)), [[31], []]);
});

test('J14 what a check left behind, and what stands under what was taken over, is W1 to W3\'s; with its own kernel session it is not', () => {
  const B = part(), sup = { env: { ROLE: 'supervisor' }, cwd: A }, mark = { env: { ROLE: 'supervisor', RECURRING: `31:${AT}:nightly` }, cwd: A };
  const run = (words) => [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', sup.env), p(30, 21, words, sup), p(31, 30, 'node devteam.mjs recurring run --due', sup), p(32, 31, 'sh -c x', { ...mark, sid: 32 })];
  const of = (words, up, sid) => { const at = look(B, [...run(words), p(33, up, 'node t.mjs', { ...mark, sid }), p(34, 33, 'node u.mjs', { ...mark, sid })]).sessions; return [only(at, 'supervisor'), only(at, 'nightly')].map((s) => num(s.jobs.flatMap((j) => j.pids))); };
  assert.deepEqual(of('tini -s -- npm test', 32, 32), [[30, 31], [32, 33, 34]], 'where it belongs');
  assert.deepEqual(of('tini -s -- npm test', 30, 32), [[30, 31], [32]], 'left with the check\'s kernel session');
  assert.deepEqual([of('tini -s -- npm test', 30, 20), of('bash x.sh', 30, 33), of('tini -s -- npm test', 21, 33)], Array(3).fill([[30, 31, 33, 34], [32]]), 'W1, W2, W3');
  // the way of it: a look that misses the pane's shell has what is under it, before that is left to the agent
  const one = look(B, [...top, ...left(31, 20).slice(1)]), two = look(B, [...top, ...left(21, 20)], { before: one.owners });
  assert.deepEqual(listed(two.sessions), [32, 33]);
});

test('J15 what was seen under a tmux, a database or a server stays spared when that runs something else, but for a given agent\'s in it', () => {
  const B = part();
  for (const words of ['tmux -L x new', 'postgres -D /x', 'node docs/devteam/scripts/devteam.mjs hub']) {
    const at = (w, agent) => [...top, e(31, 21, w, { sid: 31 }), e(32, 31, '-bash', { sid: 32 }), { ...e(33, 32, 'claude'), agent }, e(34, 33, 'node t.mjs'), e(35, 34, 'node u.mjs')];
    let was = look(B, at(words, false));
    for (const [w, agent, ids] of [[words, false, []], ['bash x.sh', false, []], ['bash x.sh', false, []], ['bash x.sh', true, [34, 35]], [words, true, [34, 35]]]) {
      was = look(B, at(w, agent), { before: was.owners });
      assert.deepEqual(listed(was.sessions), ids, `${words}, now ${w}, ${agent}`);
    }
  }
});

test('J13 a process known only by its folder, and one that no rule claims, are never listed, however large', () => {
  const B = part(), big = { memory: 60000 * MB }, tree = { ...big, cwd: `${A}/.worktrees/kit-1-a/src` };
  const procs = [...top, e(30, 21, 'bash x.sh'), p(50, 1, 'node huge.mjs', tree), p(51, 50, 'node huge.mjs', tree), p(60, 1, 'node huge.mjs', big), p(61, 60, 'node huge.mjs', big)];
  let before;
  for (let n = 0; n < 3; n++) {
    const at = look(B, procs, { before }); before = at.owners;
    assert.deepEqual([50, 51, 60, 61].map((pid) => [at.owners.get(pid).kind, at.parts.get(pid).part]), [['folder', null], ['folder', null], ['none', null], ['none', null]]);
    assert.deepEqual([listed(at.sessions), [...at.sessions.values()].map((s) => s.name)], [[30], ['kit-1-a']]);
  }
});

test('N what the document says isn\'t stopped is counted as unproven, at this look and the next', () => {
  const B = part(), mark = { ROLE: 'supervisor', RECURRING: `5:${AT}:nightly` };
  for (const [what, procs, name, n, ids = []] of [
    ['no agent given', [TMUX, p(20, 10, '-bash'), e(21, 20, 'claude'), e(40, 21, 'node t.mjs')], 'kit-1-a', 2],
    ['an orphan never seen under its agent', [...top, e(40, 1, 'node t.mjs'), e(41, 40, 'node u.mjs')], 'kit-1-a', 2],
    ['python\'s child in a kernel session of its own', [...top, e(30, 21, 'python3 x.py'), e(31, 30, 'node t.mjs', { sid: 31 }), e(32, 31, 'node u.mjs')], 'kit-1-a', 2, [30]],
    ['a command of claude -p\'s', [...top, e(30, 21, 'claude -p hi'), e(31, 30, 'bash -c x', { sid: 31 }), e(32, 31, 'node u.mjs')], 'kit-1-a', 2, [30]],
    ['what a database in a job started', [...top, e(30, 21, 'bash x.sh'), DB(30), e(32, 31, 'postgres: writer')], 'kit-1-a', 2, [30]],
    ['one that can\'t be read, and what is under it', [...top, { ...e(30, 21, 'x'), words: null }, e(31, 30, 'node t.mjs')], 'kit-1-a', 2],
    ['one with no kernel session given', [...top, e(30, 21, 'bash x.sh', { sid: null }), e(31, 30, 'node t.mjs')], 'kit-1-a', 2],
    ['a job that a given agent stands under', chain, 'kit-1-a', 2, [33]],
    ['a check\'s orphan whose runner has gone', [p(1, 0, 'tini -- x'), TMUX, ...pane(20, 'claude', { ROLE: 'supervisor' }), p(60, 1, 'node slow.mjs', { env: mark, cwd: A })], 'supervisor', 1],
  ]) {
    const one = look(B, procs);
    for (const at of [one, look(B, procs, { before: one.owners })]) assert.deepEqual([listed(at.sessions), only(at.sessions, name).unproven], [ids, { processes: n, memory: n * MB }], what);
  }
  // a script put in the background, whose starter had ended by the first look, and what it starts later
  const back = [...top, e(50, 1, 'bash run.sh')], later = look(B, [...back, e(51, 50, 'node big.mjs'), e(52, 51, 'node big.mjs')], { before: look(B, back).owners });
  assert.deepEqual([listed(later.sessions), only(later.sessions, 'kit-1-a').unproven.processes], [[], 3]);
});

// Real processes: a table of all that stands under this process, which plays the agent of kit-1-a
const canRun = fs.existsSync('/proc/self/stat') && hasTmux && spawnSync('python3', ['-c', 'import ctypes; ctypes.CDLL(None).prctl']).status === 0;
const real = () => {
  const all = new Map();
  for (const n of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) try {
    const s = fs.readFileSync(`/proc/${n}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' ');
    all.set(Number(n), { pid: Number(n), ppid: Number(f[1]), sid: Number(f[3]), start: Number(f[19]), words: fs.readFileSync(`/proc/${n}/cmdline`, 'utf8').split('\0').filter(Boolean), env, cwd: A, memory: MB, gone: f[0] === 'Z' });
  } catch {}
  const under = (x) => { for (let q = x, n = 0; q && n < 99; q = all.get(q.ppid), n++) if (q.pid === process.pid) return true; return false; };
  return [...all.values()].filter((x) => under(x) && !x.gone).map((x) => (x.pid === process.pid ? { ...x, agent: true } : x));
};
const stop = (procs) => { for (const x of procs.filter((q) => q.pid !== process.pid).reverse()) try { process.kill(x.pid, 'SIGKILL'); } catch {} };

test('R1 on real processes: what a job that takes orphans over got from a tmux isn\'t listed, whether a look had the tmux or not', { skip: canRun ? false : 'no /proc, tmux or python3' }, async (t) => {
  const B = part(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-')), sock = path.join(dir, 's'), pids = path.join(dir, 'pids');
  // the pane's shell and what it left both live on when their terminal goes; then the job leaves one of its own
  fs.writeFileSync(path.join(dir, 'pane.sh'), `trap '' HUP\n(sleep 300 & echo $! >> ${pids})\necho $$ >> ${pids}\nwhile :; do sleep 300; done\n`);
  fs.writeFileSync(path.join(dir, 'job.py'), `import ctypes, subprocess, sys\nassert ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) == 0\nsubprocess.run(['tmux', '-f', '/dev/null', '-S', ${JSON.stringify(sock)}, 'new-session', '-d', 'sh ${dir}/pane.sh'], check=True)\nsubprocess.run(['sh', '-c', '(sleep 300 & echo $! > ${dir}/own)'])\nsys.stdin.read()\n`);
  const clean = Object.fromEntries(Object.entries(process.env).filter(([n]) => !/^(TMUX$|TMUX_PANE$|DEVTEAM_)/.test(n)));
  const job = spawn('python3', [path.join(dir, 'job.py')], { env: clean, stdio: ['pipe', 'ignore', 'inherit'] });
  t.after(() => { stop(real()); fs.rmSync(dir, { recursive: true, force: true }); });
  const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim().split('\n').map(Number); } catch { return []; } };
  await until(() => job.exitCode !== null || (read(pids).length === 2 && read(path.join(dir, 'own'))[0]), 'the pane and the orphans');
  assert.equal(job.exitCode, null, 'the job runs');
  const [orphan, shell] = read(pids), [own] = read(path.join(dir, 'own'));
  const before = real(), first = look(B, before), server = before.find((x) => B.apart(x.words) === 'tmux' && x.ppid === job.pid);
  assert.ok(server, 'the job took the tmux server over');
  assert.equal(before.find((x) => x.pid === orphan).ppid, job.pid, 'and what a pane left while the tmux runs');
  process.kill(server.pid, 'SIGKILL');
  await until(() => real().find((x) => x.pid === shell)?.ppid === job.pid, 'the pane\'s shell is the job\'s');
  const after = real();
  for (const [what, at] of [['with the tmux', first], ['after a look that had it', look(B, after, { before: first.owners })], ['with no look before', look(B, after)]]) {
    const ids = listed(at.sessions);
    assert.deepEqual([job.pid, orphan, shell, server.pid].map((x) => ids.includes(x)), [true, false, false, false], what);
  }
  // the job's own orphan has the job's kernel session, so it is told from those
  assert.deepEqual([own, orphan, shell].map((x) => after.find((q) => q.pid === x).sid === after.find((q) => q.pid === job.pid).sid), [true, false, false]);
  assert.ok(listed(look(B, after).sessions).includes(own));
});

test('R2 on real processes: a suite that the kit\'s runner runs, each file detached, is listed whole', { skip: canRun ? false : 'no /proc, tmux or python3' }, async (t) => {
  const B = part(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-'));
  const files = ['a', 'b'].map((n) => { const f = path.join(dir, `${n}.test.mjs`); fs.writeFileSync(f, `import { test } from 'node:test';\nimport { spawn } from 'node:child_process';\ntest('${n}', () => new Promise(() => { spawn('sh', ['-c', 'sleep 301; :'], { stdio: 'ignore' }); setInterval(() => {}, 1000); }));\n`); return f; });
  const clean = Object.fromEntries(Object.entries(process.env).filter(([n]) => !/^(TMUX$|TMUX_PANE$|DEVTEAM_|NODE_TEST_CONTEXT$)/.test(n)));
  const suite = spawn(process.execPath, [path.join(root, 'test', 'run.mjs'), '--concurrency', '2', ...files], { cwd: root, env: { ...clean, TMPDIR: dir }, stdio: 'ignore' });
  t.after(async () => { stop(real()); fs.rmSync(dir, { recursive: true, force: true }); });
  const sleeps = (procs) => procs.filter((x) => x.words.join(' ') === 'sleep 301');
  await until(() => suite.exitCode !== null || sleeps(real()).length === 2, 'both files run');
  assert.equal(suite.exitCode, null, 'the suite runs');
  const procs = real(), mine = procs.filter((x) => x.pid !== process.pid), at = look(B, procs);
  assert.ok(mine.filter((x) => x.ppid === suite.pid && x.sid === x.pid).length >= 2, 'each file leads a kernel session');
  assert.deepEqual(listed(at.sessions), mine.map((x) => x.pid).sort((x, y) => x - y));
  assert.deepEqual(only(at.sessions, 'kit-1-a').jobs.map((j) => j.pid), [suite.pid]);
});

test('P1 the jobs of 1,000 processes take under 10 ms beside the owners', () => {
  const B = part(), seen = [TMUX];
  // 40 sessions of 25: a pane, an agent, and jobs three deep, one of them 10 long
  for (let s = 0; s < 40; s++) {
    const at = 100 + s * 100, w = worker(`kit-${s}-a`, s % 2 ? A : C);
    seen.push(...pane(at, 'claude', w));
    for (let i = 2; i < 25; i++) seen.push(p(at + i, i < 12 ? at + 1 : at + i - 1, 'node docs/x/y.mjs --flag', { env: i % 2 ? w : {} }));
  }
  assert.ok(seen.length >= 1000, `${seen.length} processes`);
  const procs = sids(seen), took = [];
  let owned = new Map(), before = new Map();
  for (let i = 0; i < 25; i++) {
    owned = B.owner(procs, { roots, agents: given(seen), before: owned });
    const t = process.cpuUsage(), { sessions, parts } = B.list(procs, owned, { before }), { user, system } = process.cpuUsage(t);
    took.push((user + system) / 1000); before = parts;
    assert.equal(listed(sessions).length, 40 * 23);
  }
  // the processor's time, not the clock's, and the least of 25: a busy machine makes neither longer
  const ms = Math.min(...took);
  // a script that starts itself is one long chain; the row above the pane is missing at each look
  const deep = sids([p(1, 0, 'tini -- x'), ...pane(20, 'claude', worker('kit-1-a')), ...Array.from({ length: 1000 }, (_, i) => p(22 + i, 21 + i, 'bash x.sh', { env: worker('kit-1-a'), sid: 20 }))]), chained = [];
  before = new Map();
  for (let i = 0; i < 25; i++) {
    const own = B.owner(deep, { roots, agents: [{ pid: 21, start: deep.find((x) => x.pid === 21).start }] }), t = process.cpuUsage(), at = B.list(deep, own, { before }), { user, system } = process.cpuUsage(t);
    chained.push((user + system) / 1000); before = at.parts;
    assert.equal(listed(at.sessions).length, 1000);
  }
  const long = Math.min(...chained);
  if (process.env.SHOW_MS) console.error(`P1: ${ms.toFixed(2)} ms, one chain ${long.toFixed(2)} ms`);
  assert.ok(ms < 10 && long < 10, `${ms.toFixed(1)} ms, one chain ${long.toFixed(1)} ms`);
});

test('D the document\'s fields, parts and programs are the code\'s', () => {
  const B = part(), { sessions, parts } = look(B, [...top, e(30, 21, 'bash x.sh'), DB(30), e(40, 1, 'node t.mjs')]), s = only(sessions, 'kit-1-a'), says = (x) => assert.ok(doc().includes(x), x);
  says(`\`v: ${boundsFile.sessionJobs.v}\``);
  says(`one of the programs that take no orphans over: ${B.parents.map((n) => `\`${n}\``).join(', ')}.`);
  says(`\`{ ${Object.keys(s).slice(0, -2).join(', ')} }\`, and two more:`);
  assert.deepEqual(Object.keys(s).slice(-2), ['unproven', 'jobs']);
  says(`\`[{ ${Object.keys(s.jobs[0]).join(', ')} }]\``);
  says(`\`{ ${Object.keys(parts.get(30)).join(', ')} }\``);
  const named = [...doc().matchAll(/^\d\. `(\w+)`:/gm)].map((m) => m[1]);
  assert.deepEqual(named, ['agent', 'spared', 'job', 'unproven']);
  assert.deepEqual([...new Set([...parts.values()].map((x) => x.part).filter(Boolean))].sort(), [...named].sort());
});
