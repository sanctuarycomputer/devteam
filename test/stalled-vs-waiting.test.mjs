// Stalled means stuck; a valid wait in the chain is waiting (next-move@1's waiting flag and chain).
// A move that waits on tickets is resolved down its line to its roots: waiting while every root is
// healthy, stalled only behind a stuck one, whose own finding (one, keyed on the root) names the
// goals behind it; a broken edge (T9b) or a cycle (T9c) is stuck at once; long waits show apart
// (long-chain, medium). The queue's shape (graph --shape, parallelism-low) is held to a
// brute-force oracle. The pure parts are loaded alone; a fixture drives the real CLI, its log lines
// written with old times, as the moves would see them days later.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json, sessionOf, hasTmux } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = cliRead(fs.readFileSync, fs, path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const cut = (head) => { const i = SRC.indexOf(`\n${head}`); assert.ok(i > 0, head); const j = SRC.indexOf('\n}\n', i); return SRC.slice(i, j + 2); };
const line = (head) => { const i = SRC.indexOf(`\n${head}`); assert.ok(i > 0, head); return SRC.slice(i, SRC.indexOf('\n', i + 1)); };
const R = vm.runInContext(`${line('const PARALLEL_RATIO')}${line('const LONG_WAIT_DAYS')}${cut('function depCycles(')}${cut('function graphShape(')}${cut('function parallelismFinding(')}${cut('function longChainFindings(')}${cut('function moveFindings(')}${cut('function rootStuck(')}${cut('function staleGoals(')}
;({ depCycles, graphShape, parallelismFinding, longChainFindings, moveFindings, rootStuck, staleGoals })`, vm.createContext({}));
// the context's own objects are plain JSON again here, so deepEqual compares values
const plain = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const P = {
  ...Object.fromEntries(['graphShape', 'parallelismFinding', 'longChainFindings', 'moveFindings', 'rootStuck'].map((k) => [k, (...a) => plain(R[k](...a))])),
  depCycles: (g) => new Map(plain([...R.depCycles(g)])),
};

test('depCycles: every id in a cyclic component maps to its least id and one cycle through it', () => {
  const g = new Map([['a', ['b']], ['b', ['c']], ['c', ['a', 'd']], ['d', []], ['e', ['e']], ['f', ['d']]]);
  const c = P.depCycles(g);
  assert.deepEqual([...c.keys()].sort(), ['a', 'b', 'c', 'e']);
  assert.deepEqual(c.get('b'), { key: 'a', cycle: ['a', 'b', 'c', 'a'] });
  assert.deepEqual(c.get('e').cycle, ['e', 'e']);
});

test('rootStuck: stuck when its own move is stalled or has none, owed where the move says it is broken, or its worker is stale; owed only is a wait', () => {
  const m = (o) => ({ holder: 'supervisor', quiet: null, flag: null, ...o });
  assert.equal(P.rootStuck(m({ flag: 'waiting' })), false, 'a hold');
  assert.equal(P.rootStuck(m({ quiet: 'queue' })), false, 'queued for a slot');
  assert.equal(P.rootStuck(m({ holder: 'owner', flag: 'stalled' })), false, 'the owner\'s question is a known wait');
  assert.equal(P.rootStuck(m({ holder: 'worker' })), false, 'in flight');
  assert.equal(P.rootStuck(m({ holder: 'worker' }), true), true, 'in flight, silent');
  for (const flag of ['stalled', 'none']) assert.equal(P.rootStuck(m({ flag })), true, flag);
  for (const move of ['start-worker', 'give-word', 'merge-it', 'answer-message']) assert.equal(P.rootStuck(m({ flag: 'owed', move })), false, `${move}, owed only: the line waits`);
  for (const move of ['resume', 'resume-worker', 'release', 'review-hold', 'fix-dependency', 'break-cycle']) assert.equal(P.rootStuck(m({ flag: 'owed', move })), true, `${move}: broken, stuck at once`);
});

test('staleGoals: each stuck root names the stalled goals behind it (its own move flagged or not: a silent worker\'s stale-worker covers it)', () => {
  const g = (id, roots) => ({ subject: `goal:${id}`, title: `Goal ${id}`, flag: 'stalled', chain: { ahead: 1, depth: 1, roots } });
  const gs = R.staleGoals([{ subject: 'ticket:w', flag: null }, { subject: 'ticket:r', flag: 'stalled' }, g('a', [{ id: 'w', stuck: true }]), g('b', [{ id: 'w', stuck: true }, { id: 'r', stuck: true }]), { ...g('c', [{ id: 'w', stuck: true }]), flag: 'waiting' }]);
  assert.deepEqual(plain([...gs]), [['w', ['Goal a', 'Goal b']], ['r', ['Goal b']]]);
});

test('moveFindings: a stuck root raises one finding naming the goals behind it; a wait raises none', () => {
  const root = { subject: 'ticket:r', move: 'resume', words: 'Resume it', holder: 'supervisor', ref: null, title: 'Root', since: '2026-01-01T00:00:00.000Z', command: 'worker r --resume', covered_by: [], quiet: null, via: null, flag: 'stalled', rung: 2 };
  const goal = (id, flag, stuck) => ({ ...root, subject: `goal:${id}`, title: `Goal ${id}`, move: 'waits-for-ticket', via: 'ticket:r', flag, chain: { ahead: 3, depth: 2, roots: [{ id: 'r', move: 'resume', words: 'Resume it', holder: 'supervisor', stuck }] } });
  const held = { ...root, subject: 'ticket:h', move: 'held', flag: 'waiting', rung: 0 };
  const xs = P.moveFindings([root, goal('g1', 'stalled', true), goal('g2', 'stalled', true), goal('g3', 'waiting', false), held], [], Date.parse('2026-01-05T00:00:00Z'));
  assert.deepEqual(xs.map((x) => [x.kind, x.subject]), [['move-stalled', 'ticket:r resume:']]);
  assert.match(xs[0].detail, /2 goals wait on it: "Goal g1", "Goal g2"$/);
});

test('longChainFindings: a waiting goal past a week, or behind a line 8 deep, is medium long-chain; a stalled one is not', () => {
  const now = Date.parse('2026-01-20T00:00:00Z');
  const g = (id, since, depth, flag = 'waiting') => ({ subject: `goal:${id}`, title: id, words: 'Waiting in line', flag, since, chain: { ahead: depth, depth, roots: [] } });
  const xs = P.longChainFindings([g('old', '2026-01-10T00:00:00Z', 2), g('deep', '2026-01-19T00:00:00Z', 8), g('fine', '2026-01-19T00:00:00Z', 7), g('stuck', '2026-01-01T00:00:00Z', 9, 'stalled')], now, (m) => (m.subject === 'goal:deep' ? 'whole-file edges' : null));
  assert.deepEqual(xs.map((x) => [x.severity, x.kind, x.subject]), [['medium', 'long-chain', 'old'], ['medium', 'long-chain', 'deep']]);
  assert.match(xs[1].detail, /8 tickets ahead in a line 8 deep .*; whole-file edges$/);
  const asked = { ...g('asked', '2026-01-01T00:00:00Z', 9), holder: 'owner' };
  const behindAsk = { ...g('behind', '2026-01-01T00:00:00Z', 9), holder: 'supervisor', chain: { ahead: 9, depth: 9, roots: [{ id: 'q', holder: 'owner', stuck: false }] } };
  assert.deepEqual(P.longChainFindings([asked, behindAsk], now), [], 'waiting on the owner: the question names it, no cut helps');
});

// the oracle: by enumeration, apart from graphShape's code
function oracle(nodes) {
  const ids = nodes.map((n) => n.id);
  const by = new Map(nodes.map((n) => [n.id, n.deps.filter((d) => ids.includes(d))]));
  const reach = (g, a) => { const s = new Set(); const st = [...g.get(a)]; while (st.length) { const x = st.pop(); if (!s.has(x)) { s.add(x); st.push(...g.get(x)); } } return s; };
  const g = new Map(ids.map((a) => [a, by.get(a).filter((b) => !reach(by, b).has(a))]));
  const longest = (gg) => { let best = 0; const walk = (v, n) => { best = Math.max(best, n); for (const d of gg.get(v)) walk(d, n + 1); }; for (const v of ids) walk(v, 1); return best; };
  const R = new Map(ids.map((a) => [a, reach(g, a)]));
  let width = 0;
  for (let m = 1; m < 1 << ids.length; m++) {
    const s = ids.filter((_, i) => m & (1 << i));
    if (s.length > width && s.every((a) => s.every((b) => a === b || !R.get(a).has(b)))) width = s.length;
  }
  const done = new Set(), frontier = [];
  while (done.size < ids.length) { const now = ids.filter((a) => !done.has(a) && g.get(a).every((d) => done.has(d))); frontier.push(now.length); now.forEach((a) => done.add(a)); }
  return { depth: longest(g), width, frontier, g, longest };
}

test('graphShape: depth, width, frontier and best cuts agree with brute force on 400 random graphs', () => {
  let seed = 1;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 400; k++) {
    const n = Math.floor(rnd() * 10);
    const ids = Array.from({ length: n }, (_, i) => `t${i}`);
    const nodes = ids.map((id, i) => ({ id, deps: ids.filter((_, j) => (j < i ? rnd() < 0.35 : rnd() < 0.04)), ready: false, in_flight: false, held: false }));
    const sh = P.graphShape(nodes);
    const o = oracle(nodes);
    const tag = JSON.stringify(nodes.map((x) => [x.id, x.deps]));
    assert.deepEqual([sh.depth, sh.width, sh.frontier, sh.critical_path.length], [o.depth, o.width, o.frontier, o.depth], tag);
    for (let i = 1; i < sh.critical_path.length; i++) assert.ok(o.g.get(sh.critical_path[i]).includes(sh.critical_path[i - 1]), tag);
    const gains = sh.path_edges.map((e) => { const g2 = new Map(o.g); g2.set(e.from, o.g.get(e.from).filter((d) => d !== e.to)); return o.depth - o.longest(g2); }).filter((x) => x > 0).sort((a, b) => b - a).slice(0, 3);
    assert.deepEqual(sh.best_cuts.map((c) => c.gain), gains, tag);
    for (const c of sh.best_cuts) assert.equal(c.depth_after, o.depth - c.gain, tag);
  }
});

test('graphShape classes the path\'s edges by why, and counts collision files; parallelismFinding fires only when the graph is the limit', () => {
  const nodes = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i, all) => ({ id, deps: i ? [all[i - 1]] : [], ready: id === 'a', in_flight: false, held: false }));
  const why = (from) => (['b', 'c', 'd'].includes(from) ? { class: 'collision', files: ['big.js'] } : { class: 'real', files: [] });
  const sh = P.graphShape(nodes, why);
  assert.deepEqual(sh.path_edges.map((e) => e.class), ['collision', 'collision', 'collision', 'real', 'real']);
  assert.deepEqual(sh.collision_files, [{ file: 'big.js', edges: 3 }]);
  assert.equal(sh.best_cuts[0].class, 'collision', 'an even cut that is a collision comes first');
  const f = P.parallelismFinding(sh, false);
  assert.equal(f.kind, 'parallelism-low');
  assert.match(f.detail, /6 open tickets, 0 in flight and 1 ready: the critical path is 6 deep and at most 1 could run at once; best cuts: .*collision files: big\.js \(3\)/);
  assert.equal(P.parallelismFinding(sh, true), null, 'a cap or memory is the limit');
  assert.equal(P.parallelismFinding({ ...sh, depth: 3 }, false), null, 'a short graph');
  assert.equal(P.parallelismFinding({ ...sh, in_flight: 2, ready: 1 }, false), null, 'enough runs: open is under 3 times running');
});

// ---- the CLI, on a fixture whose log lines are written with old times ----
const H = 3600000;
const F = fleetFixture('stalled-waiting');
after(() => F.done());
const { old, ok } = F;
// no memory reading: a loaded machine would queue ready work for memory and hide the graph's limit
const SUP = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_CGROUP: path.join(here, 'no-such-cgroup'), DEVTEAM_MEMINFO: path.join(here, 'no-such-meminfo') };
const sup = (a) => ok(old, a, SUP);
const first = (s) => s.split('\n')[0].trim();
const origin = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the goals came from']));
const G = first(sup(['goal', 'add', '--title', 'The line', '--outcome', 'it holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin]));
sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
ok(old, ['goal', 'decide', G, 'approve', '--force']);
sup(['feature', 'add', 'line', '--json', JSON.stringify({ title: 'Feature line', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'LINE-S1', text: 'it works', release: 'v1.0.0' }] })]);
// a second goal, parked by the owner: its tickets are held by the park
const G2 = first(sup(['goal', 'add', '--title', 'The parked line', '--outcome', 'it holds too', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold too?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '2', '--from', origin]));
sup(['goal', 'set', G2, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
ok(old, ['goal', 'decide', G2, 'approve', '--force']);
sup(['feature', 'add', 'parked', '--json', JSON.stringify({ title: 'Feature parked', goals: [G2], preconditions: [`${G2}#1`, `${G2}#2`], stories: [{ id: 'PARK-S1', text: 'it works', release: 'v1.0.0' }] })]);
ok(old, ['goal', 'hold', G2, 'park', '--owner', '--reason', 'not now']);
const LOG = path.join(old, 'docs/devteam/run/log');
const base = Object.fromEntries(fs.readdirSync(LOG).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(LOG, f), 'utf8')]));
// the log as it was, plus these ticket lines, ago ms back: { id, deps, touches, held, phase, superseded }
function world(ts, ago = 3 * 24 * H) {
  for (const f of fs.readdirSync(LOG)) fs.rmSync(path.join(LOG, f));
  for (const [f, t] of Object.entries(base)) fs.writeFileSync(path.join(LOG, f), t);
  fs.rmSync(path.join(old, 'docs/devteam/run/cache'), { recursive: true, force: true });
  const at = new Date(Date.now() - ago).toISOString();
  const sv = Object.keys(base).find((f) => f.startsWith('supervisor'));
  const add = (f, o) => fs.appendFileSync(path.join(LOG, f), `${JSON.stringify({ v: 1, at, ...o })}\n`);
  for (const t of ts) {
    add(sv, { id: t.id, type: 'ticket', op: 'new', by: 'supervisor', title: `Ticket ${t.id}`, feature: t.feature ?? 'line', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: t.deps ?? [], touches: t.touches ?? [`${t.id}/**`], done_when: ['its check passes in CI'] });
    if (t.held) add(sv, { id: t.id, type: 'ticket', op: 'set', by: 'supervisor', held: t.held });
    if (t.superseded) add(sv, { id: t.id, type: 'ticket', op: 'set', by: 'supervisor', superseded_by: t.superseded });
    if (t.phase) add(`${t.id}.jsonl`, { id: `h-20260101-000000001-${t.id}`, type: 'phase', op: 'new', by: t.id, from: null, to: t.phase });
    // a live worker: a ping in its phase a minute ago
    if (t.live) fs.appendFileSync(path.join(LOG, `${t.id}.jsonl`), `${JSON.stringify({ v: 1, at: new Date(Date.now() - 60000).toISOString(), id: `h-20260101-000000002-${t.id}`, type: 'phase', op: 'new', by: t.id, from: t.phase, to: t.phase })}\n`);
  }
}
const moves = (env = SUP) => new Map(json(ok(old, ['moves', '--json'], env)).moves.map((m) => [m.subject, m]));
const findings = (env = SUP) => json(ok(old, ['metrics', '--json'], env)).findings;

test('a line behind a held root is waiting, days on: no stalled flag, no finding, nothing on the Stuck work list', () => {
  world([{ id: 'ch-01-root', held: 'waits on the vendor' }, { id: 'ch-02-mid', deps: ['ch-01-root'] }, { id: 'ch-03-end', deps: ['ch-02-mid'] }]);
  const m = moves();
  assert.deepEqual([m.get('ticket:ch-01-root').move, m.get('ticket:ch-01-root').flag], ['held', 'waiting']);
  const end = m.get('ticket:ch-03-end');
  assert.deepEqual([end.move, end.flag, end.rung, end.quiet, end.via], ['waits-for-ticket', 'waiting', 0, null, 'ticket:ch-01-root']);
  assert.match(end.words, /^Waiting behind ch-01-root \(held: waits on the vendor.*: 2 tickets ahead$/);
  assert.deepEqual(end.chain, { ahead: 2, depth: 2, roots: [{ id: 'ch-01-root', move: 'held', words: m.get('ticket:ch-01-root').words, holder: 'supervisor', stuck: false }] });
  assert.equal(m.get(`goal:${G}`).flag, 'waiting');
  const fs_ = findings();
  assert.deepEqual(fs_.filter((x) => /^move-|no-next-move/.test(x.kind)), []);
  assert.ok(!json(ok(old, ['questions', '--json'], SUP)).some((q) => q.class === 'stuck-work' && q.status === 'open'), 'no Stuck work question');
  assert.equal(json(ok(old, ['dashboard-data'], SUP)).stuck_work, undefined, 'nothing on the Stuck work list');
});

test('a line behind a parked worker is stalled: one finding, on the root, naming the goal; the line ahead of it says why', () => {
  world([{ id: 'ch-01-root', phase: 'parked' }, { id: 'ch-02-mid', deps: ['ch-01-root'] }, { id: 'ch-03-end', deps: ['ch-02-mid'] }]);
  const m = moves();
  const end = m.get('ticket:ch-03-end');
  assert.deepEqual([end.flag, end.rung, end.chain.roots[0].stuck], ['stalled', 2, true]);
  assert.match(end.words, /^Stalled behind ch-01-root \(resume it\): 2 tickets ahead/);
  assert.equal(m.get(`goal:${G}`).flag, 'stalled');
  const mine = findings().filter((x) => /^move-|no-next-move/.test(x.kind));
  assert.deepEqual(mine.map((x) => [x.kind, x.subject]), [['move-stalled', 'ticket:ch-01-root resume:']]);
  assert.match(mine[0].detail, /a goal waits on it: "The line"/);
});

test('a dependency that doesn\'t exist, or was closed unmerged, and a cycle are stuck at once, each once', () => {
  world([{ id: 'ch-01-gone', superseded: 'ch-09-other' }, { id: 'ch-02-bad', deps: ['ch-01-gone', 'ch-08-missing'] }, { id: 'ch-03-ca', deps: ['ch-04-cb'] }, { id: 'ch-04-cb', deps: ['ch-03-ca'] }, { id: 'ch-05-after', deps: ['ch-04-cb'] }], H);
  const m = moves();
  const bad = m.get('ticket:ch-02-bad');
  assert.deepEqual([bad.move, bad.flag], ['fix-dependency', 'stalled']);
  assert.match(bad.words, /ch-01-gone was closed unmerged \(superseded by ch-09-other\); ch-08-missing doesn't exist/);
  assert.deepEqual([m.get('ticket:ch-03-ca').move, m.get('ticket:ch-03-ca').words], ['break-cycle', 'Break the dependency cycle: ch-03-ca → ch-04-cb → ch-03-ca']);
  for (const id of ['ch-04-cb', 'ch-05-after']) assert.deepEqual([m.get(`ticket:${id}`).flag, m.get(`ticket:${id}`).chain.roots.map((r) => r.id)], ['stalled', ['ch-03-ca']], id);
  const mine = findings().filter((x) => /^move-|no-next-move/.test(x.kind)).map((x) => x.subject).sort();
  assert.deepEqual(mine, ['ticket:ch-02-bad fix-dependency:ch-01-gone', 'ticket:ch-03-ca break-cycle:ch-04-cb']);
});

test('graph --shape names the critical path, classes a whole-file edge as a collision, and parallelism-low names the cut', () => {
  const ts = Array.from({ length: 7 }, (_, i) => ({ id: `ch-0${i + 1}-s${i}`, deps: i ? [`ch-0${i}-s${i - 1}`] : [], touches: i >= 1 && i <= 3 ? ['src/big.js', `t${i}/**`] : [`t${i}/**`] }));
  ts[1].touches = ['src/big.js'];
  ts[0].touches = ['src/big.js'];
  world(ts, 10 * 60000);
  const sh = json(ok(old, ['graph', '--shape', '--json'], SUP));
  assert.deepEqual([sh.open, sh.depth, sh.width, sh.critical_path], [7, 7, 1, ts.map((t) => t.id)]);
  assert.deepEqual(sh.path_edges.slice(0, 3).map((e) => [e.from, e.class, e.files]), [['ch-02-s1', 'collision', ['src/big.js']], ['ch-03-s2', 'collision', ['src/big.js']], ['ch-04-s3', 'collision', ['src/big.js']]]);
  assert.equal(sh.path_edges[4].class, 'unknown', 'nothing says why: unknown, never a guess');
  assert.deepEqual(sh.collision_files, [{ file: 'src/big.js', edges: 3 }]);
  assert.match(ok(old, ['graph', '--shape'], SUP), /critical path: 7 deep: ch-01-s0 -> /);
  const p = findings().find((x) => x.kind === 'parallelism-low');
  assert.ok(p, 'parallelism-low');
  assert.equal(p.severity, 'medium');
  assert.match(p.detail, /critical path is 7 deep .*collision files: src\/big\.js \(3\)/);
});

test('moveFlag: a waiting move stays waiting however old (the watchdog re-checks cached flags with it); others still age', () => {
  const moveFlag = vm.runInContext(`${cut('function moveFlag(')}\n;moveFlag`, vm.createContext({ Date, moveSetting: (k) => ({ next_move_stall_hours: 48, next_move_owed_minutes: 30 })[k] }));
  const old = new Date(Date.now() - 30 * 86400000).toISOString();
  const m = { holder: 'supervisor', since: old, quiet: null };
  assert.deepEqual({ ...moveFlag({ ...m, flag: 'waiting' }) }, { flag: 'waiting', rung: 0 });
  assert.deepEqual({ ...moveFlag({ ...m, flag: null }) }, { flag: 'stalled', rung: 2 });
  assert.deepEqual({ ...moveFlag({ ...m, flag: 'waiting', quiet: 'hold' }) }, { flag: null, rung: 0 }, 'quiet wins');
  const fresh = { ...m, since: new Date().toISOString() };
  assert.deepEqual({ ...moveFlag({ ...fresh, flag: 'stalled' }) }, { flag: 'stalled', rung: 2 }, 'stalled at once (T9b, T9c, behind a stuck root) stays stalled read back from the cache');
  assert.deepEqual({ ...moveFlag({ ...fresh, flag: null }) }, { flag: null, rung: 0 });
});

test('a silent worker in flight is a stuck root before any move stalls: the line is stalled and its stale-worker finding names the goal', () => {
  world([{ id: 'ch-01-quiet', phase: 'build' }, { id: 'ch-02-after', deps: ['ch-01-quiet'] }], 2 * H);
  const m = moves();
  assert.deepEqual([m.get('ticket:ch-01-quiet').move, m.get('ticket:ch-01-quiet').flag], ['build', null], 'its own move is not flagged yet');
  const after = m.get('ticket:ch-02-after');
  assert.deepEqual([after.flag, after.chain.roots.map((r) => [r.id, r.stuck])], ['stalled', [['ch-01-quiet', true]]]);
  assert.equal(m.get(`goal:${G}`).flag, 'stalled');
  const st = findings().find((x) => x.kind === 'stale-worker' && x.subject === 'ch-01-quiet');
  assert.ok(st, 'stale-worker');
  assert.match(st.detail, /a goal waits on it: "The line"$/);
});

test('a parked plan-ahead worker with a dependency open owes a resume (T7), a stuck root with its own finding, never a place in line', () => {
  world([{ id: 'ch-01-first', phase: 'build', live: true }, { id: 'ch-02-ahead', deps: ['ch-01-first'], phase: 'parked' }, { id: 'ch-03-end', deps: ['ch-02-ahead'] }]);
  const m = moves();
  assert.deepEqual([m.get('ticket:ch-02-ahead').move, m.get('ticket:ch-02-ahead').words], ['resume', 'Resume it']);
  assert.ok(['owed', 'stalled'].includes(m.get('ticket:ch-02-ahead').flag));
  assert.deepEqual(m.get('ticket:ch-03-end').chain.roots.map((r) => [r.id, r.stuck]), [['ch-02-ahead', true]]);
  assert.ok(findings().some((x) => /^move-/.test(x.kind) && x.subject === 'ticket:ch-02-ahead resume:'), 'its own finding');
});

test('a cycle whose least id is in a parked goal is still named: break-cycle on it, the running line stalled behind it', () => {
  world([{ id: 'ch-03-ca', deps: ['ch-04-cb'], feature: 'parked' }, { id: 'ch-04-cb', deps: ['ch-03-ca'] }, { id: 'ch-05-after', deps: ['ch-04-cb'] }], H);
  const m = moves();
  assert.deepEqual([m.get('ticket:ch-03-ca').move, m.get('ticket:ch-03-ca').flag], ['break-cycle', 'stalled']);
  assert.deepEqual([m.get('ticket:ch-05-after').flag, m.get('ticket:ch-05-after').chain.roots.map((r) => r.id)], ['stalled', ['ch-03-ca']]);
  assert.ok(findings().some((x) => x.subject === 'ticket:ch-03-ca break-cycle:ch-04-cb'), 'its finding');
});

test('a parked goal\'s tickets are not the graph: graph --shape leaves them out and parallelism-low stays quiet', () => {
  world(Array.from({ length: 8 }, (_, i) => ({ id: `ch-0${i + 1}-p${i}`, deps: i ? [`ch-0${i}-p${i - 1}`] : [], feature: 'parked' })), 10 * 60000);
  const sh = json(ok(old, ['graph', '--shape', '--json'], SUP));
  assert.deepEqual([sh.open, sh.depth], [0, 0]);
  assert.ok(!findings().some((x) => x.kind === 'parallelism-low'));
});

test('graph reads git as status does (GIT_READ_ONLY), and the dashboard keeps the shape a minute', () => {
  assert.match(SRC, /\nconst GIT_READ_ONLY = new Set\(\[[^\]]*'graph'[^\]]*\]\);/);
  let calls = 0;
  const kept = vm.runInContext(`${line('const GRAPH_SHAPE_KEEP_MS')}\nconst graphShapeSeen = new Map();\n${cut('function graphShapeKept(')}\n;graphShapeKept`, vm.createContext({ process: { env: {}, cwd: () => '/p' }, graphShapeNow: () => { calls++; return { open: 3, depth: 2, width: 2 }; } }));
  const t0 = 1e12;
  assert.deepEqual({ ...kept(t0) }, { open: 3, depth: 2, width: 2 });
  kept(t0 + 30000);
  assert.equal(calls, 1, 'read again within the minute: kept');
  kept(t0 + 61000);
  assert.equal(calls, 2, 'after it: worked out again');
});

// ---- a session waiting on its own background work (a long test or mutation run) is working ----
// Seen live: a worker idle at its prompt with "1 shell still running" while its mutation run went on
// read STALE for an hour, and every goal behind it stalled. A pane of the fixture's own tmux server
// stands in for the agent. Where /proc can be read, CPU decides: a process under the agent at work
// (CPU rising between two reads) is working, with the footer's shell count only naming it; an idle
// background shell (a tail -f, a dev server at rest) is not. Without /proc the footer alone decides.
// Past background_work_max_hours it is stale again.
const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
const S = sessionOf(old, 'stalled-waiting');
// a child that burns CPU, or sleeps, until the pane's process is gone; it writes a file named by its
// pid in UP once it is in that state (idle: 200 ms after its script ran, since starting Node is CPU
// that reads as work). An idle one then blocks in Atomics.wait, using no CPU: utime and stime are
// each floored to a tick, so a fraction of a millisecond can move their sum by the 2 ticks that read
// as work, as a timer every 200 ms (0.4 ms a second) did every few minutes of a child's life. The
// window's hangup ends it; it looks for its parent every 10 s only as a backstop. A stand-in
// agent that burns CPU itself (its own redraws), its children idle
const UP = path.join(F.base, 'up');
const CHILD = path.join(F.base, 'child.js');
fs.writeFileSync(CHILD, `const p = process.ppid; const busy = process.argv[2] === 'busy';\nconst up = () => require('fs').writeFileSync(${JSON.stringify(UP + path.sep)} + process.pid, '');\nif (busy) { up(); for (;;) { for (let i = 0; i < 5e6; i++); if (process.ppid !== p) process.exit(0); } }\nelse setTimeout(() => { if (process.ppid !== p) process.exit(0); up(); const w = new Int32Array(new SharedArrayBuffer(4)); for (;;) { Atomics.wait(w, 0, 0, 10000); if (process.ppid !== p) process.exit(0); } }, 200);\n`);
// a process that starts one other (node <script> <args>) on the stdio given (pipe: its stdin and
// stdout sockets, as a Node agent such as Claude Code starts a stdio MCP server; inherit; ignore),
// says it stands in when its own stdout is the pane, and waits until its parent is gone
const NEST = path.join(F.base, 'nest.cjs');
fs.writeFileSync(NEST, "const p = process.ppid; const [how, ...rest] = process.argv.slice(2);\nrequire('child_process').spawn(process.execPath, rest, { stdio: how });\nif (process.stdout.isTTY) { console.log('stand-in agent'); console.log('❯ '); }\nsetInterval(() => { if (process.ppid !== p) process.exit(0); }, 200);\n");
const AGENT = path.join(F.base, 'agent.js');
fs.writeFileSync(AGENT, "console.log('stand-in agent'); console.log('❯ ');\nfor (;;) { for (let i = 0; i < 5e6; i++); }\n");
function pane(id, cmd, fn) {
  fs.rmSync(UP, { recursive: true, force: true });
  fs.mkdirSync(UP);
  const children = cmd.split(CHILD).length - 1;
  const r = tmux(['has-session', '-t', `=${S}`]).status === 0 ? tmux(['new-window', '-d', '-t', `=${S}:`, '-n', id, cmd]) : tmux(['new-session', '-d', '-x', '200', '-y', '40', '-s', S, '-n', id, cmd]);
  assert.equal(r.status, 0, r.stderr);
  try {
    for (let i = 0; i < 50 && !/stand-in/.test(tmux(['capture-pane', '-p', '-t', `=${S}:${id}`]).stdout ?? ''); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    for (let i = 0; i < 300 && fs.readdirSync(UP).length < children; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    assert.equal(fs.readdirSync(UP).length, children, `${id}: its children up`);
    fn();
  } finally { tmux(['kill-window', '-t', `=${S}:${id}`]); }
}
const SAY_FOOTER = 'echo "✻ Cogitated for 20s · done 9:56 PM · 1 shell still running"; echo "❯ "; echo "⏵⏵ bypass permissions on · 1 shell · ↓ to manage"';
// the pane: its footer counting a shell or not, and a child under it busy, idle or none
const PANE = ({ footer = false, child = null } = {}) => `sh -c '${child ? `${process.execPath} ${CHILD} ${child} & ` : ''}echo "stand-in agent"; ${footer ? SAY_FOOTER : 'echo "❯ "'}; exec sleep 600'`;
const NO_PROC = { ...SUP, DEVTEAM_PROC: path.join(here, 'no-such-proc') };
const statusOf = (id, env = SUP) => ok(old, ['status'], env).split('\n').find((l) => l.includes(id)) ?? '';
function reads(id, working, why, env = SUP) {
  const m = moves(env);
  const after = m.get('ticket:ch-02-next');
  assert.deepEqual([after.flag, after.chain.roots.map((r) => [r.id, r.stuck])], working ? ['waiting', [[id, false]]] : ['stalled', [[id, true]]], `${why}: the line behind it`);
  if (working) assert.notEqual(m.get(`goal:${G}`).flag, 'stalled', `${why}: the goal`);
  else assert.equal(m.get(`goal:${G}`).flag, 'stalled', `${why}: the goal`);
  assert.equal(findings(env).some((x) => x.kind === 'stale-worker' && x.subject === id), !working, `${why}: stale-worker`);
  const line = statusOf(id, env);
  assert.match(line, working ? /WORKING IN THE BACKGROUND/ : /\bSTALE\]/, `${why}: status`);
  return line;
}
const line2 = (id) => [{ id, phase: 'verify' }, { id: 'ch-02-next', deps: [id] }];

test('a background shell at work reads as working, not stale; an idle one (a tail -f, a server at rest) does not, whatever the footer says', { skip: (!hasTmux || process.platform !== 'linux') && 'no tmux or no /proc' }, () => {
  world(line2('ch-01-shell'), H);
  pane('ch-01-shell', PANE({ footer: true, child: 'busy' }), () => assert.match(reads('ch-01-shell', true, 'footer and a busy child'), /a background shell still running, at work/));
  world(line2('ch-01-shell'), H);
  pane('ch-01-shell', PANE({ footer: true, child: 'idle' }), () => {
    reads('ch-01-shell', false, 'footer and an idle child: the footer alone is no sign of work');
    assert.match(findings().find((x) => x.kind === 'stale-worker' && x.subject === 'ch-01-shell').detail, /background shell still running and nothing under it using CPU/);
  });
  world(line2('ch-01-shell'), H);
  pane('ch-01-shell', PANE({ footer: true }), () => reads('ch-01-shell', false, 'footer, nothing under it'));
  world(line2('ch-01-shell'), H);
  pane('ch-01-shell', PANE(), () => reads('ch-01-shell', false, 'the same silence, nothing running'));
});

test('where /proc can\'t be read the footer alone decides', { skip: !hasTmux && 'no tmux' }, () => {
  world(line2('ch-01-noproc'), H);
  pane('ch-01-noproc', PANE({ footer: true }), () => assert.match(reads('ch-01-noproc', true, 'no /proc, footer', NO_PROC), /a background shell still running\]/));
  world(line2('ch-01-noproc'), H);
  pane('ch-01-noproc', PANE(), () => reads('ch-01-noproc', false, 'no /proc, no footer', NO_PROC));
});

test('a process the agent started, at work, reads as working whatever the harness shows; an idle one does not; the agent\'s own CPU never counts', { skip: (!hasTmux || process.platform !== 'linux') && 'no tmux or no /proc' }, () => {
  world(line2('ch-01-busy'), H);
  pane('ch-01-busy', PANE({ child: 'busy' }), () => assert.match(reads('ch-01-busy', true, 'a child burning CPU'), /a process of its own at work/));
  world(line2('ch-01-busy'), H);
  pane('ch-01-busy', PANE({ child: 'idle' }), () => reads('ch-01-busy', false, 'a child that only waits (an MCP server, a watcher at rest)'));
  // the agent itself busy (its redraws), its child idle: not background work
  world(line2('ch-01-busy'), H);
  pane('ch-01-busy', `sh -c '${process.execPath} ${CHILD} idle & exec ${process.execPath} ${AGENT}'`, () => reads('ch-01-busy', false, 'the agent busy, its child idle'));
  // the pane a shell with two children (job control gives the foreground one the terminal, as an
  // interactive shell does), each with a child of its own, the first one's busy: no telling which is
  // the agent, so nothing is claimed (paneAgentChildren's rule) and it is stale as before. Taking
  // either child for the agent would read the first one's busy child as its work.
  world(line2('ch-01-busy'), H);
  pane('ch-01-busy', `bash -m -c 'echo "stand-in agent"; ${process.execPath} ${NEST} inherit ${CHILD} busy & ${process.execPath} ${NEST} inherit ${CHILD} idle; true'`, () => reads('ch-01-busy', false, 'a shell with two children'));
});

test('a stdio server the agent keeps (an MCP server) is no work, busy or with a busy child; a busy child on the terminal is', { skip: (!hasTmux || process.platform !== 'linux') && 'no tmux or no /proc' }, () => {
  world(line2('ch-01-mcp'), H);
  pane('ch-01-mcp', `exec ${process.execPath} ${NEST} pipe ${CHILD} busy`, () => reads('ch-01-mcp', false, 'a stdio server burning CPU'));
  world(line2('ch-01-mcp'), H);
  pane('ch-01-mcp', `exec ${process.execPath} ${NEST} pipe ${NEST} ignore ${CHILD} busy`, () => reads('ch-01-mcp', false, 'a stdio server with a busy child'));
  world(line2('ch-01-mcp'), H);
  pane('ch-01-mcp', `exec ${process.execPath} ${NEST} inherit ${CHILD} busy`, () => assert.match(reads('ch-01-mcp', true, 'a busy child on the terminal'), /a process of its own at work/));
});

test('a worker waiting on background work keeps the fleet from reading idle; one whose child only waits does not', { skip: (!hasTmux || process.platform !== 'linux') && 'no tmux or no /proc' }, () => {
  const idle = () => findings().filter((x) => x.kind === 'fleet-idle');
  world(line2('ch-01-fleet'), H);
  pane('ch-01-fleet', PANE({ child: 'busy' }), () => assert.deepEqual(idle(), [], 'a busy child: the fleet is at work'));
  world(line2('ch-01-fleet'), H);
  pane('ch-01-fleet', PANE({ child: 'idle' }), () => assert.equal(idle().length, 1, 'an idle child: the fleet is idle'));
});

test('past background_work_max_hours background work no longer covers it: stale, as a hung command should be', { skip: (!hasTmux || process.platform !== 'linux') && 'no tmux or no /proc' }, () => {
  world(line2('ch-01-hung'), 4 * H);
  pane('ch-01-hung', PANE({ footer: true, child: 'busy' }), () => {
    reads('ch-01-hung', false, 'four hours on, over the 3 h default');
    assert.match(findings().find((x) => x.kind === 'stale-worker' && x.subject === 'ch-01-hung').detail, /background shell still running past background_work_max_hours \(3 h\)/);
  });
});

test('procReadsNow: however many windows a run looks at cold, one shared second read a second after the first', () => {
  let reads = 0;
  const waits = [];
  let now = 1e12;
  const ctx = vm.createContext({ readProcTable: () => { reads++; return new Map(); }, Date: { now: () => now }, Atomics: { wait: (a, i, v, ms) => { waits.push(ms); now += ms; } }, Int32Array, SharedArrayBuffer });
  const procReadsNow = vm.runInContext(`${line('const BG_SECOND_READ_MS')}\nlet procReads = null;\n${cut('function procReadsNow(')}\n;procReadsNow`, ctx);
  procReadsNow();
  now += 200;
  for (let w = 0; w < 20; w++) procReadsNow(true);
  assert.equal(reads, 2, 'two /proc reads for twenty cold windows');
  assert.deepEqual(waits, [800], 'one wait, up to a second after the first read');
});

test('background_work_max_hours: a number 0 or more; null and negatives are refused', () => {
  const p = vm.runInContext(`const SETTINGS_DEFAULTS = { background_work_max_hours: 3 };\n${line('const backgroundWorkProblem')}\n;backgroundWorkProblem`, vm.createContext({}));
  for (const v of [0, 0.5, 3, 24]) assert.equal(p(v), null, String(v));
  for (const v of [null, -1, '3', undefined, NaN]) assert.match(p(v), /a number 0 or more/, String(v));
});
