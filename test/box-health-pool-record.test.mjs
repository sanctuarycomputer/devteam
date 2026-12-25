// kit-841: a supervisor's `metrics` writes run/cache/pool.json (pool@1): the workers holding a slot,
// those that lost one in the last day and why, the ready count, and each one's measured tokens.
// Tokens come only from the kit's measured spend (Claude Code and Codex session logs, usage_command).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { threadsFixture, write } from './lib/kit.mjs';
import { checks, SCRIPT } from './fixtures/box-health/contract/check.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { poolProblem } = checks();
const FIX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures/box-health/pool-record');
const MIN = 60000, HOUR = 3600000, BUCKET = 600000;
// memory never holds idle-capacity back: a roomy meminfo, and no cgroup
const MEM = { DEVTEAM_MEMINFO: path.join(FIX, 'meminfo'), DEVTEAM_CGROUP: path.join(FIX, 'no-cgroup') };
const stampOf = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A project with goals, features and tickets, and helpers for the lines and logs the tests write.
function project(name) {
  const F = threadsFixture(name);
  const sup = (args, extra = {}) => F.sup(args, { ...MEM, ...extra });
  const run = (args, role = {}) => F.run(F.old, args, { ...MEM, ...role });
  const G2 = sup(F.goalArgs ? F.goalArgs('Second', 2) : ['goal', 'add', '--title', 'Second', '--outcome', 'it ships', '--measure', 'share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'none', '--preconditions', 'a', '--priority', '2', '--from', F.goal]);
  const feature = (id, goals) => sup(['feature', 'add', id, '--json', JSON.stringify({ title: `F ${id}`, goals, stories: [{ id: `${id.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]);
  const ticket = (id, feat, extra = {}) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `${id} title`, feature: feat, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [`${feat.toUpperCase()}-S1`], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...extra })]);
  let seq = 0;
  const phase = (id, to, agoMs) => { const d = new Date(Date.now() - agoMs - (seq++ % 1000)); F.hand(id, { id: `h-${stampOf(d)}-${id}`, type: 'phase', from: null, to }, Date.now() - d.getTime(), `${id}.jsonl`); };
  const slug = fs.realpathSync(F.old).replace(/[^a-zA-Z0-9]/g, '-');
  // a Claude Code session log in the folder named for a checkout (the main one with dir '')
  let msg = 0;
  const claude = (dir, recs) => write(path.join(F.home, 'claude/projects', dir ? `${slug}--worktrees-${dir}` : slug, `s${msg++}.jsonl`), recs.map((r) => JSON.stringify({ type: 'assistant', timestamp: new Date(r.at).toISOString(), message: { id: `m${msg++}`, model: r.model ?? 'claude-opus-4-7', usage: { input_tokens: r.input ?? 0, output_tokens: r.output ?? 0, cache_read_input_tokens: r.read ?? 0, cache_creation_input_tokens: r.write ?? 0 } } })).join('\n') + '\n');
  // a Codex rollout in a checkout's folder: running totals, cached input part of input
  const codex = (dir, at, total) => write(path.join(F.home, 'codex/sessions', `rollout-${msg++}.jsonl`), [
    JSON.stringify({ timestamp: new Date(at - MIN).toISOString(), payload: { cwd: path.join(F.old, '.worktrees', dir) } }),
    JSON.stringify({ timestamp: new Date(at - MIN).toISOString(), type: 'turn_context', payload: { model: 'gpt-5-codex' } }),
    JSON.stringify({ timestamp: new Date(at).toISOString(), type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: total } } }),
  ].join('\n') + '\n');
  const poolFile = path.join(F.old, 'docs/devteam/run/cache/pool.json');
  const pool = () => JSON.parse(cliRead(fs.readFileSync, fs, poolFile, 'utf8'));
  const editSettings = (fn) => {
    const f = path.join(F.old, 'docs/devteam/project/settings.md');
    const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const j = JSON.parse(m[1]);
    fn(j);
    fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    // settings are read from main: commit and push them
    F.g(['commit', '-qam', 'settings'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  };
  const merge = (id, agoMs) => {
    const d = new Date(Date.now() - agoMs).toISOString();
    const env = { ...process.env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d };
    const g = (args) => execFileSync('git', args, { cwd: F.old, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    g(['checkout', '-q', '-b', `ticket/${id}`]);
    write(path.join(F.old, 'src', id, 'x.js'), 'x\n');
    g(['add', '-A', 'src']);
    g(['commit', '-qm', `${id}: work`]);
    g(['checkout', '-q', 'main']);
    g(['merge', '-q', '--no-ff', '-m', `Merge pull request #${++seq} from t/ticket/${id}`, `ticket/${id}`]);
    g(['push', '-q', 'origin', 'main']);
  };
  const findings = () => JSON.parse(sup(['metrics', '--json'])).findings;
  return { F, G2, sup, run, feature, ticket, phase, slug, claude, codex, poolFile, pool, editSettings, merge, findings };
}
// The ten-minute bucket of a time, and the 36 that end with the one holding `end`.
const bucket = (t) => Math.floor(t / BUCKET) * BUCKET;
const pointsOf = (recs, end) => {
  const first = bucket(end) - 35 * BUCKET;
  const m = new Map();
  for (const r of recs) { const b = bucket(r.at); if (b >= first && b <= bucket(end) && r.at <= end) m.set(b, (m.get(b) ?? 0) + r.new); }
  return [...m].sort((a, b) => a[0] - b[0]).map(([b, n]) => ({ at: new Date(b).toISOString(), new: n }));
};
const newOf = (r) => (r.input ?? 0) + (r.output ?? 0) + (r.write ?? 0);

test('pool: the workers holding a slot, their tokens apart from their reviewers\', Claude-only hours, goals, other and points (A1, A2, A4, A6-A10)', () => {
  const P = project('pool-record');
  const { F, G2 } = P;
  try {
    const now = Date.now();
    P.feature('fone', [F.goal]);
    P.feature('fboth', [G2, F.goal]);
    P.feature('fnone', []);
    const ids = { build: 'w-01-build', held: 'w-02-held', stopped: 'w-03-stopped', done: 'w-04-done', parked: 'w-05-parked', merged: 'w-06-merged', two: 'w-07-two', none: 'w-08-none', young: 'w-09-young' };
    for (const [k, id] of Object.entries(ids)) P.ticket(id, k === 'two' ? 'fboth' : k === 'none' ? 'fnone' : 'fone');
    for (const k of ['build', 'held', 'two', 'none', 'merged']) P.phase(ids[k], 'build', 2 * HOUR);
    P.phase(ids.stopped, 'starting', 2 * HOUR);
    P.phase(ids.done, 'build', 3 * HOUR); P.phase(ids.done, 'done', HOUR);
    P.phase(ids.parked, 'build', 3 * HOUR); P.phase(ids.parked, 'parked', HOUR);
    P.phase(ids.young, 'build', 5 * MIN);
    P.sup(['ticket', 'hold', ids.held, '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(now + 7 * 86400000).toISOString().slice(0, 10)]);
    P.merge(ids.merged, 30 * MIN);
    // a planner whose feature line is only on its plan branch: its hour goes to G2
    F.g(['checkout', '-q', '-b', 'plan/fthree'], F.old);
    write(path.join(F.old, 'docs/devteam/project/log/plan-fthree.jsonl'), `${JSON.stringify({ v: 1, id: 'fthree', type: 'feature', op: 'new', at: new Date(now - HOUR).toISOString(), by: 'plan-fthree', title: 'Fthree', goals: [G2] })}\n`);
    F.g(['add', '-A', 'docs/devteam/project/log/plan-fthree.jsonl'], F.old);
    F.g(['commit', '-qm', 'plan-fthree: design'], F.old);
    F.g(['checkout', '-q', 'main'], F.old);

    // the records
    const b2 = bucket(now - 2 * HOUR);
    const w01 = [
      { at: now - 10 * MIN, input: 100, output: 50, read: 1000, write: 20 },
      { at: b2 + MIN, input: 30, output: 5, read: 10, write: 0 },
      { at: b2 + 2 * MIN, input: 40, output: 6, read: 20, write: 1 },
      { at: now - 7 * HOUR, input: 9, output: 9, read: 9, write: 9 },
    ];
    P.claude(ids.build, w01);
    P.codex(ids.build, now - 20 * MIN, { input_tokens: 1000, cached_input_tokens: 400, output_tokens: 10 });
    const review = [{ at: now - 15 * MIN, input: 10, output: 10 }];
    P.claude('review-w-01-0123abcd', review);
    const plannerRecs = [{ at: now - 5 * MIN, input: 7, output: 3 }];
    P.claude('plan-fthree', plannerRecs);
    const supRecs = [{ at: now - 30 * MIN, input: 40 }];
    P.claude('', supRecs);
    const two = [{ at: now - 5 * MIN, input: 1, output: 1, model: 'claude-unknown-9' }];
    P.claude(ids.two, two);

    // A4: an operator's, a worker's, a planner's and the owner's own metrics write nothing
    for (const role of [{ DEVTEAM_ROLE: 'operator' }, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ids.build }, { DEVTEAM_ROLE: 'planner' }, {}]) {
      const r = P.run(['metrics', '--json'], role);
      assert.equal(r.status, 0, r.err);
      assert.ok(!fs.existsSync(P.poolFile), `metrics as ${role.DEVTEAM_ROLE ?? 'the owner'} wrote pool.json`);
    }

    // A1: the supervisor's writes one poolProblem accepts, with no temp file left
    P.sup(['metrics']);
    const text = cliRead(fs.readFileSync, fs, P.poolFile, 'utf8');
    assert.equal(poolProblem(text), null);
    assert.deepEqual(fs.readdirSync(path.dirname(P.poolFile)).filter((f) => f.startsWith('pool.json') && f !== 'pool.json'), [], 'no temp file left');
    const p = JSON.parse(text);

    // A2: workers are exactly countsAsWorker's: not held, stopped, done, parked or merged
    assert.deepEqual(p.workers.map((w) => w.name).sort(), [ids.build, ids.two, ids.none, ids.young].sort(), 'the workers holding a slot');
    const w = Object.fromEntries(p.workers.map((x) => [x.name, x]));
    assert.equal(w[ids.build].title, `${ids.build} title`);
    assert.equal(w[ids.build].phase, 'build');

    // A6: a worker's own records; its reviewers' apart
    const codexNew = 600 + 10;
    assert.equal(w[ids.build].tokens.state, 'measured');
    assert.equal(w[ids.build].tokens.new, w01.reduce((n, r) => n + newOf(r), 0) + codexNew, "the worker's new: its own Claude and Codex records, no reviewer's");
    assert.equal(w[ids.build].tokens.cached, w01.reduce((n, r) => n + r.read, 0) + 400);
    assert.equal(w[ids.build].tokens.reviews_new, 20, "its reviewer's new, apart");
    assert.equal(w[ids.build].tokens.reviews_new_hour, 20);
    assert.equal(typeof w[ids.build].tokens.reviews_usd_hour, 'number');

    // A7: hours are Claude only (the Codex record is out); an unpriced record makes usd_hour null
    assert.equal(w[ids.build].tokens.new_hour, newOf(w01[0]), 'the hour holds the Claude record of the hour only, not the Codex one');
    assert.ok(w[ids.build].tokens.usd_hour > 0);
    assert.equal(w[ids.two].tokens.usd_hour, null, 'an unpriced record of the hour: usd_hour null');
    assert.equal(w[ids.two].tokens.new_hour, 2);

    // A9: ten-minute buckets over six hours, every provider; two records in one bucket summed
    const own = [...w01.map((r) => ({ at: r.at, new: newOf(r) })), { at: now - 20 * MIN, new: codexNew }];
    assert.deepEqual(w[ids.build].tokens.points, pointsOf(own, Date.parse(p.at)), 'points: ten-minute buckets, the seven-hour-old record left out');
    assert.ok(w[ids.build].tokens.points.some((x) => x.at === new Date(b2).toISOString() && x.new === newOf(w01[1]) + newOf(w01[2])), 'two records in one bucket are summed');

    // A10: none-yet under 15 minutes with no record; not-measured no-reader past it (agent_command "true", no usage_command)
    assert.deepEqual(w[ids.young].tokens, { state: 'none-yet' });
    assert.deepEqual(w[ids.none].tokens, { state: 'not-measured', reason: 'no-reader' });

    // A8: goals take their workers', their reviewers' and their planners' hours; a two-goal ticket
    // goes to its first goal only; a no-goal ticket to none; other is the rest; nothing twice
    const g = Object.fromEntries(p.goals.map((x) => [x.id, x]));
    assert.equal(g[F.goal].new_hour, newOf(w01[0]) + 20, "the goal's hour: its worker's and its worker's reviewer's");
    assert.equal(g[G2].new_hour, 2 + 10, "G2's hour: the two-goal ticket's (its first goal) and the planner's on its branch");
    assert.equal(p.goals[w[ids.build].goal].id, F.goal);
    assert.equal(p.goals[w[ids.two].goal].id, G2);
    assert.equal(w[ids.none].goal, undefined, 'a no-goal ticket has no goal');
    assert.equal(p.other.new_hour, 10 + 40, 'other: the planner and the supervisor');
    const whole = newOf(w01[0]) + 20 + 2 + 10 + 40;
    assert.equal(p.workers.reduce((n, x) => n + (x.tokens.new_hour ?? 0) + (x.tokens.reviews_new_hour ?? 0), 0) + p.other.new_hour, whole, 'workers + reviewers + other = the whole hour');
    assert.ok(Number.isInteger(p.planners) && p.planners >= 0, 'planners: a count');
    assert.equal(p.cap, undefined, 'no max_active_tickets: no cap');
    // a second write reads the first as its previous file: a worker still holding its slot is never in recent
    P.sup(['metrics']);
    const again = P.pool();
    assert.deepEqual(again.workers.map((x) => x.name).sort(), [ids.build, ids.two, ids.none, ids.young].sort());
    assert.deepEqual(again.recent.filter((x) => again.workers.some((y) => y.name === x.name)).map((x) => x.name), [], 'no live worker in recent');
    // metrics --json (wait runs it every cycle) rewrites the file too: a worker that started since the
    // last write is in it, and its time moved on
    P.phase(ids.stopped, 'build', 0);
    assert.ok(!again.workers.some((x) => x.name === ids.stopped), 'not a worker at the last write');
    JSON.parse(P.sup(['metrics', '--json']));
    const viaJson = cliRead(fs.readFileSync, fs, P.poolFile, 'utf8');
    assert.equal(poolProblem(viaJson), null);
    assert.ok(JSON.parse(viaJson).workers.some((x) => x.name === ids.stopped), 'metrics --json rewrote pool.json, holding the worker that started since');
    assert.ok(Date.parse(JSON.parse(viaJson).at) > Date.parse(again.at), 'and its time moved on');
  } finally { P.F.done(); }
});

test('pool: a failed write costs metrics nothing (A5)', () => {
  const P = project('pool-record-fail');
  try {
    const base = P.run(['metrics', '--json'], { DEVTEAM_ROLE: 'worker' });
    // run/cache is a file: the write throws
    const cache = path.dirname(P.poolFile);
    fs.rmSync(cache, { recursive: true, force: true });
    fs.writeFileSync(cache, 'not a folder\n');
    for (const extra of [{}, { DEVTEAM_TEST_POOL_FAIL: 'die' }]) {
      const r = P.run(['metrics', '--json'], { DEVTEAM_ROLE: 'supervisor', ...extra });
      assert.equal(r.status, 0, `metrics exits 0 when the pool write fails (${JSON.stringify(extra)}): ${r.err}`);
      assert.equal(r.err, base.err, 'nothing more said');
      assert.deepEqual(Object.keys(JSON.parse(r.out)), Object.keys(JSON.parse(base.out)), 'the same answer');
    }
    fs.rmSync(cache, { force: true });
  } finally { P.F.done(); }
});

test('pool: ready is idle-capacity\'s count with the cap and a drained fleet applied, from a function in the pool-record region (A3, A3b)', () => {
  const src = cliRead(fs.readFileSync, fs, SCRIPT, 'utf8');
  const from = src.indexOf('/* pool-record start */'), to = src.indexOf('/* pool-record end */');
  assert.ok(from > 0 && to > from, 'the pool-record region');
  assert.match(src.slice(from, to), /\nfunction poolReady\(/, 'poolReady is defined in the pool-record region');
  assert.equal((src.match(/\nfunction poolReady\(|\nconst poolReady\b/g) ?? []).length, 1, 'and only there');

  const P = project('pool-record-ready');
  const { F } = P;
  try {
    P.feature('fone', [F.goal]);
    P.ticket('r-01-run', 'fone');
    for (const id of ['r-02-start', 'r-03-start', 'r-06-stopped', 'r-05-held']) P.ticket(id, 'fone');
    P.ticket('r-04-blocked', 'fone', { depends_on: ['r-01-run'] });
    P.phase('r-01-run', 'build', HOUR);
    P.phase('r-06-stopped', 'starting', HOUR);
    P.sup(['ticket', 'hold', 'r-05-held', '--reason', 'waits', '--for', 'external:x', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
    const idle = () => { const f = P.findings().find((x) => x.kind === 'idle-capacity' && /^\d+ ready$/.test(x.subject)); return f ? Number(f.subject.split(' ')[0]) : 0; };
    const ready = () => { P.sup(['metrics']); return P.pool().ready; };
    const active = 1;
    // no cap: idle-capacity's count (the startable two and the stopped launch; not blocked or held)
    assert.equal(idle(), 3);
    assert.equal(ready(), 3, 'ready is idle-capacity\'s count');
    // a cap below the startable: the free slots
    P.editSettings((j) => { j.max_active_tickets = 2; });
    const n = idle();
    assert.equal(n, 3);
    assert.equal(ready(), Math.min(n, 2 - active), 'capped at the free slots (ruling a-20261207-114425946)');
    assert.equal(P.pool().cap, 2);
    // at the cap: idle-capacity says nothing, and nothing is ready
    P.editSettings((j) => { j.max_active_tickets = 1; });
    assert.equal(idle(), 0);
    assert.equal(ready(), 0, 'at the cap');
    // below the active count: a second worker over a cap of 1
    P.ticket('r-07-run', 'fone');
    P.phase('r-07-run', 'build', MIN);
    assert.equal(idle(), 0);
    assert.equal(ready(), 0, 'a cap below the workers active');
    assert.ok(P.pool().workers.some((x) => x.name === 'r-07-run'), 'and the file was rewritten, holding the second worker');
    // a drained fleet: nothing starts
    P.editSettings((j) => { j.max_active_tickets = null; });
    P.sup(['goal', 'hold', F.goal, 'drain', '--reason', 'test', '--for', 'external:test', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
    assert.equal(idle(), 0);
    assert.equal(ready(), 0, 'a drained fleet: 0 ready');
    // a parked fleet: nothing starts either
    const parked = P.run(['goal', 'hold', F.goal, 'park', '--reason', 'later', '--owner'], { DEVTEAM_CHANNEL: 'dashboard' });
    assert.equal(parked.status, 0, parked.err);
    assert.equal(idle(), 0);
    assert.equal(ready(), 0, 'a parked fleet: 0 ready');
  } finally { P.F.done(); }
});

test('pool: not-measured says why, told apart by commandUsage; the records are what they were (A10, A14, A14b)', () => {
  const P = project('pool-record-usage');
  const { F } = P;
  try {
    P.feature('fone', [F.goal]);
    P.ticket('u-01-old', 'fone');
    P.phase('u-01-old', 'build', HOUR);
    const wt = path.join(fs.realpathSync(F.old), '.worktrees', 'u-01-old');
    const at = new Date(Date.now() - 10 * MIN).toISOString();
    const usage = (mode) => ({ POOL_USAGE_MODE: mode, POOL_USAGE_CWD: wt, POOL_USAGE_AT: at });
    const tokens = (mode) => { P.sup(['metrics'], usage(mode)); return P.pool().workers.find((x) => x.name === 'u-01-old').tokens; };
    // a harness with no reader and no usage_command: no-reader
    P.editSettings((j) => { j.agent_command = 'opencode run'; j.usage_sources = []; });
    assert.deepEqual(tokens('empty'), { state: 'not-measured', reason: 'no-reader' });
    P.editSettings((j) => { j.usage_command = `sh ${path.join(FIX, 'usage.sh')}`; });
    assert.deepEqual(tokens('exit3'), { state: 'not-measured', reason: 'command-failed' }, 'a non-zero exit');
    assert.deepEqual(tokens('notjson'), { state: 'not-measured', reason: 'command-failed' }, 'output with no JSON in it');
    assert.deepEqual(tokens('empty'), { state: 'not-measured', reason: 'no-record' }, 'an empty success is no record');
    assert.deepEqual(tokens('othercwd'), { state: 'not-measured', reason: 'no-record' }, "JSON for another folder: no record of this worker's");
    // a harness with a reader: no-record when nothing is found
    P.editSettings((j) => { j.agent_command = 'claude --x'; j.usage_sources = ['claude-code']; });
    assert.deepEqual(tokens('exit3'), { state: 'not-measured', reason: 'no-record' }, 'a reader that found nothing: no-record, whatever the command did');

    // A14b: the records a succeeding command prints are read as before: the usd it names, the
    // tokens it counts, the blank and non-JSON lines skipped
    const r = tokens('records');
    assert.equal(r.state, 'measured');
    assert.equal(r.new, 1000 + 200 + 300 + 2000 + 100);
    assert.equal(r.cached, 5000);
    const cost = (mode) => JSON.parse(P.sup(['metrics', '--json'], usage(mode))).cost;
    const c = cost('records');
    assert.equal(c.by_model['claude-opus-4-7'].output_tokens, 300, 'the command\'s records, as read before');
    assert.ok(c.by_model['claude-opus-4-7'].usd >= 0.5, 'the usd a record names is used');

    // A14: a failing command changes no record: the spend read with and without it is the same
    P.claude('u-01-old', [{ at: Date.now() - 20 * MIN, input: 50, output: 5 }]);
    const withFail = cost('exit3');
    P.editSettings((j) => { delete j.usage_command; });
    assert.deepEqual(cost('exit3'), withFail, 'the same spend with a failing usage_command as with none');
  } finally { P.F.done(); }
});

test('pool: recent has each why with its time, at most 20 in 24 hours; a lost file loses only the stopped (A11, A12)', () => {
  const P = project('pool-record-recent');
  const { F } = P;
  try {
    P.feature('fone', [F.goal]);
    const now = Date.now();
    for (const id of ['e-01-merged', 'e-02-done', 'e-03-parked', 'e-04-held', 'e-05-stopped', 'e-06-old']) P.ticket(id, 'fone');
    P.phase('e-01-merged', 'build', 5 * HOUR);
    P.merge('e-01-merged', 2 * HOUR);
    P.phase('e-02-done', 'build', 5 * HOUR); P.phase('e-02-done', 'done', 3 * HOUR);
    P.phase('e-03-parked', 'build', 5 * HOUR); P.phase('e-03-parked', 'parked', HOUR);
    P.phase('e-04-held', 'build', 5 * HOUR);
    P.sup(['ticket', 'hold', 'e-04-held', '--reason', 'waits', '--for', 'external:x', '--until', new Date(now + 7 * 86400000).toISOString().slice(0, 10)]);
    P.phase('e-05-stopped', 'build', 5 * HOUR);
    P.phase('e-06-old', 'build', 40 * HOUR); P.phase('e-06-old', 'done', 30 * HOUR);
    // the parked one's records: points end when its slot ended
    P.claude('e-03-parked', [{ at: now - 2 * HOUR, input: 10, output: 1 }, { at: now - 30 * MIN, input: 99, output: 1 }]);
    // e-05 is a worker in the first write
    P.sup(['metrics']);
    assert.ok(P.pool().workers.some((x) => x.name === 'e-05-stopped'));
    // then its launch stops: a last phase "starting" with no worktree or window, which the log doesn't date
    P.phase('e-05-stopped', 'starting', MIN);
    const before = Date.now();
    P.sup(['metrics']);
    const p = P.pool();
    const row = Object.fromEntries(p.recent.map((x) => [x.name, x]));
    assert.deepEqual(Object.keys(row).sort(), ['e-01-merged', 'e-02-done', 'e-03-parked', 'e-04-held', 'e-05-stopped'], 'each ended slot of the last day, and not the 30-hour-old one');
    assert.equal(row['e-01-merged'].why, 'merged');
    assert.equal(Math.abs(Date.parse(row['e-01-merged'].left_at) - (now - 2 * HOUR)) < MIN, true, 'merged: the merge commit\'s time');
    assert.equal(row['e-02-done'].why, 'done');
    assert.equal(Math.abs(Date.parse(row['e-02-done'].left_at) - (now - 3 * HOUR)) < MIN, true, 'done: its phase line\'s time');
    assert.equal(row['e-03-parked'].why, 'parked');
    assert.equal(row['e-04-held'].why, 'held');
    assert.ok(Date.parse(row['e-04-held'].left_at) >= now - MIN, "held: the hold line's time");
    assert.equal(row['e-05-stopped'].why, 'stopped');
    assert.ok(Date.parse(row['e-05-stopped'].left_at) >= before - 1000, 'stopped: when metrics first found it gone');
    assert.deepEqual(p.recent.map((x) => x.left_at), [...p.recent.map((x) => x.left_at)].sort().reverse(), 'newest first');
    const parked = row['e-03-parked'];
    assert.deepEqual(parked.tokens.points, pointsOf([{ at: now - 2 * HOUR, new: 11 }], Date.parse(parked.left_at)), 'its points end when its slot ended');
    assert.equal(parked.tokens.new, 11, 'only what it used before its slot ended');
    assert.equal(parked.tokens.new_hour, undefined, 'recent has no hour fields');
    assert.equal(poolProblem(cliRead(fs.readFileSync, fs, P.poolFile, 'utf8')), null);

    // the stopped row is carried to the next write, dated as first found
    const stoppedAt = row['e-05-stopped'].left_at;
    P.sup(['metrics']);
    assert.equal(P.pool().recent.find((x) => x.name === 'e-05-stopped')?.left_at, stoppedAt, 'carried, with its first time');
    // its worker starts again: it holds a slot, and leaves recent
    P.phase('e-05-stopped', 'build', 0);
    P.sup(['metrics']);
    assert.ok(P.pool().workers.some((x) => x.name === 'e-05-stopped'), 'a restarted worker holds a slot again');
    assert.ok(!P.pool().recent.some((x) => x.name === 'e-05-stopped'), 'and is not in recent');
    P.phase('e-05-stopped', 'starting', 0);
    P.sup(['metrics']);

    // A12: a lost pool.json loses only the stopped row
    fs.rmSync(P.poolFile);
    P.sup(['metrics']);
    assert.deepEqual(P.pool().recent.map((x) => x.name).sort(), ['e-01-merged', 'e-02-done', 'e-03-parked', 'e-04-held'], 'the log\'s whys come back; the stopped one is lost');

    // at most 20: seventeen more done in the day make 21 ended slots
    for (let i = 10; i < 27; i++) { const id = `e-${i}-more`; P.ticket(id, 'fone'); P.phase(id, 'build', 8 * HOUR); P.phase(id, 'done', (4 + i / 10) * HOUR); }
    P.sup(['metrics']);
    const many = P.pool().recent;
    assert.equal(many.length, 20, 'at most 20');
    assert.ok(!many.some((x) => x.name === 'e-26-more'), 'the oldest of the 21 is the one left out');
  } finally { P.F.done(); }
});
