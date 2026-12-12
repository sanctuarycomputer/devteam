// The most workers in all (headroom.max_workers, box-health@1): the hub's room part works out each
// limit as a total of workers (CPU, memory, sustained Claude capacity, disk), the least of them and its
// name, and words to raise it; machine health prints a max: line and the Overview a figure under the
// lead. The room region runs here alone as test/box-health-room.test.mjs runs it, fed made-up parts;
// the CLI asks a fake hub in this process; the page's block runs under node:vm. Every project, account
// and figure is made up. Its own file: the room, command and page tests read the contract's shared
// fixtures, which stay as they are.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { PORTS } from './lib/ports.mjs';
import { SCRIPT, checks, regionOf } from './fixtures/box-health/contract/check.mjs';
import { STATES, MORE, answer } from './fixtures/box-health/contract/answer.mjs';

const src = fs.readFileSync(SCRIPT, 'utf8');
const { boxHealthProblem, poolProblem } = checks(src);
const T0 = Date.parse('2031-03-04T05:00:00.000Z');
const MIN = 60000, HOUR = 3600000, GB = 2 ** 30;
const iso = (ms) => new Date(ms).toISOString();

function load() {
  const names = { fs: {}, path: { join: (...a) => a.join('/') }, Buffer, process: { env: {}, pid: 1 } };
  const code = `'use strict';\n${['box-memory', 'box-health-contract', 'box-health-sampler', 'box-health-claude', 'box-health-room'].map((n) => regionOf(n, src)).join('\n')}\nreturn { boxHealthRoom };`;
  return new Function(...Object.keys(names), code)(...Object.values(names));
}
// one account, 50 points of its week used, resetting in 10 hours: a rate of 5 or less lasts
const rows = () => [{ n: 1, label: 'Account 1', active: true, disabled: false, status: 'ok', week_pct: 50, week_resets_at: iso(T0 + 10 * HOUR), five_pct: 0, models_full: [] }];
const claude = (rate) => ({ rows: rows(), rate, measuring: false, projection: { lasts: rate <= 5, ...(rate <= 5 ? {} : { runs_out_at: iso(T0 + HOUR) }), points: [] }, has_room: true });
const tok = (nw) => ({ state: 'measured', new: 1000, cached: 0, points: [], usd_hour: nw / 1e5, new_hour: nw });
function file(workers, other) {
  const f = { v: 1, at: iso(T0), hour_end: iso(T0), ready: 5, planners: 0, goals: [], workers, recent: [], other: { usd_hour: other / 1e5, new_hour: other } };
  assert.equal(poolProblem(f), null, 'the fixture is a pool@1 file');
  return f;
}
// one worker, measured at 1000 new tokens an hour, and 1000 of other use: burn(W) = rate × (1 + W) ÷ 2
const allocated = [
  { project: 'p0', name: 'kit-1', tokens: { state: 'measured', new: 1, cached: 0, points: [] }, agent: false, tests: { n: 2 } },
];
const pool = () => ({ answer: { pool: { projects: [], allocated, recent: [] } }, projects: [{ root: '/r/p0', name: 'p0', port: 4321, dashboard: 'up', mode: 'run', fresh: true, ready: 5, pool: file([{ name: 'kit-1', phase: 'build', since: iso(T0), tokens: tok(1000) }], 1000) }], ready: 5, ready_unknown: [] });
const walk = (at) => ({
  at, over_s: 15,
  places: [{ root: '/r/p0', project: 'p0', worktree: 'kit-1', n: 3, agents: 1, cpu: 1, rss: GB, tests: { n: 0, cpu: 0, rss: 0 }, own: { n: 0, cpu: 0, rss: 0 } }],
  outside: { n: 1, agents: 0, cpu: 0, rss: 0 }, strays: [],
});
// memory: (0.8 × 64 − used) ÷ 1 GB; CPU: (10.8 − 2) ÷ 1 = 8 more
const reading = (used = 20) => ({ cpu: { limit: 12, used: 2, some60: 1 }, memory: { used: used * GB, max: 64 * GB, available: 10 * GB, ceiling: 0.8 }, disks: [{ free: 100e9, total: 200e9 }] });
const disk = (sizes) => ({ worktrees: sizes.map((d, i) => ({ root: '/r/p0', worktree: `w${i}`, ...(d === null ? {} : { disk: d }), disk_at: iso(T0) })) });
// the part after five minutes of walks (walks = false: none, so memory and CPU aren't measured), then one tick
function tick(parts, { walks = true } = {}) {
  const { boxHealthRoom } = load();
  const clock = { t: T0 };
  const ctx = { now: () => clock.t, real: () => { throw new Error('not the clock'); } };
  boxHealthRoom.start(ctx);
  if (walks) for (let t = T0 - 5 * MIN; t <= T0; t += 15000) { clock.t = t; boxHealthRoom.part(ctx, { processes: walk(t), now: reading(), samples: [] }); }
  clock.t = T0;
  const got = boxHealthRoom.part(ctx, { ...(walks ? { processes: walk(T0) } : {}), now: reading(), samples: [{ at: iso(T0), cpu: 2 }], pool: pool(), ...parts });
  const whole = { v: 1, at: iso(T0), window_s: 3600, now: {}, samples: [], headroom: got.answer.headroom };
  if (got.answer.pool) whole.pool = { projects: [], allocated: [], recent: [], ...got.answer.pool };
  assert.equal(boxHealthProblem(whole), null, 'box-health@1 accepts it');
  return got.answer.headroom.max_workers;
}

test('M1 the max is the least of the limits, each a total of workers, and names the one that binds', () => {
  // claude: burn 1 + W at rate 2 lasts to W = 4; cpu 1 + 8; memory 1 + 31; disk 1 + 100 ÷ 10
  const c = tick({ claude: claude(2), disk: disk([10e9, 10e9, null]) });
  assert.deepEqual([c.now, c.claude, c.cpu, c.memory, c.disk, c.disk_per_worker, c.most, c.binds], [1, 4, 9, 32, 11, 10e9, 4, 'claude']);
  assert.equal(c.disk_estimate, undefined, 'measured worktrees: no estimate (a failed du is left out of the mean)');
  assert.equal(c.worker_rate, 1, "one worker's share of the burn: 2 × 1000 ÷ (1000 + 1000)");
  // cpu: rate 0.5 lasts to 19 workers
  const p = tick({ claude: claude(0.5), disk: disk([10e9]) });
  assert.deepEqual([p.claude, p.cpu, p.most, p.binds], [19, 9, 9, 'cpu']);
  // memory: 50 GB used of a 51.2 GB ceiling leaves 1 more
  const m = tick({ claude: claude(0.5), disk: disk([10e9]), now: reading(50) });
  assert.deepEqual([m.memory, m.most, m.binds], [2, 2, 'memory']);
  // disk: 100 GB free at 40 GB a worktree
  const d = tick({ claude: claude(0.5), disk: disk([40e9]) });
  assert.deepEqual([d.disk, d.most, d.binds], [3, 3, 'disk']);
});

test('M2 a limit not measured is left out, never 0; the disk falls back to a marked estimate', () => {
  const x = tick({}, { walks: false });
  for (const k of ['memory', 'cpu', 'claude', 'claude_at_least', 'worker_rate']) assert.equal(Object.hasOwn(x, k), false, `${k} is absent, not 0`);
  assert.equal(x.disk_estimate, true, 'no worktree measured: the estimate, marked');
  assert.deepEqual([x.disk_per_worker, x.disk, x.most, x.binds], [2e9, 51, 51, 'disk'], 'the one limit known is the max');
  const none = tick({ now: { ...reading(), disks: [] } }, { walks: false });
  assert.deepEqual(none, { now: 1 }, 'nothing measured: no most, binds or suggest');
  // a forecast whose top step lasts: claude isn't a limit within its reach
  const far = tick({ claude: claude(0.1), disk: disk([1e9]) });
  assert.deepEqual([far.claude, far.claude_at_least, far.binds], [undefined, 21, 'cpu']);
});

test('M3 suggestions follow the limit that binds, then the next one, and are words only', () => {
  const park = { answer: { claude: { park: [{ fleet: 'web', goals: [], share: 0.2, enough: false }, { fleet: 'shop', goals: [], share: 0.6, enough: true }] } } };
  const c = tick({ claude: claude(2), disk: disk([10e9]), park });
  assert.deepEqual(c.suggest, [
    "Add Claude accounts: a worker burns 1% of an account's week an hour, so each account sustains about 0.6 more workers.",
    'Move work to cheaper Claude tiers or lower effort: the Efficiency levers, such as a smaller model where it fits.',
    "Park the costliest fleet's running goals: shop, 60% of the hour's Claude use.",
    'Cut cache rebuilds: a fresh or compacted session writes its whole prompt cache again.',
    'Run fewer test and build runs at once: 2 running inside workers now.',
    'Move to a bigger machine with more cores: this box may use 12.',
  ]);
  const m = tick({ claude: claude(0.5), disk: disk([40e9]), now: reading(50) });
  assert.deepEqual(m.suggest, [
    'Move to a bigger machine with more memory: this box has 68.7 GB.',
    'End idle sessions that hold memory: 1 worker holds a slot with no agent running.',
    "Remove merged worktrees (the supervisor's job): a worktree here holds about 40 GB.",
    'Grow the disk: 100 GB free of 200 GB.',
  ]);
});

test('M4 the contract change is additive: every old answer still passes, max_workers is checked', () => {
  for (const s of [...STATES, ...MORE]) assert.equal(boxHealthProblem(answer(s)), null, `${s}: an answer without max_workers is still box-health@1`);
  const base = (mx) => ({ v: 1, at: iso(T0), window_s: 3600, now: {}, samples: [], headroom: { max_workers: mx } });
  assert.equal(boxHealthProblem(base({ now: 3, cpu: 9, most: 9, binds: 'cpu', suggest: ['Fewer tests.'] })), null);
  assert.match(boxHealthProblem(base({ cpu: 9 })), /^headroom\.max_workers\.now is missing/);
  assert.match(boxHealthProblem(base({ now: 3, claude: 4, claude_at_least: 21 })), /claude_at_least is there without an absent claude/);
  assert.match(boxHealthProblem(base({ now: 3, disk_estimate: true })), /disk_estimate is there without a disk/);
  assert.match(boxHealthProblem(base({ now: 3, disk: 9 })), /disk_per_worker is missing/);
  assert.match(boxHealthProblem(base({ now: 3, binds: 'cpu' })), /binds is there without a most/);
  assert.match(boxHealthProblem(base({ now: 3, most: 3, binds: 'ready' })), /binds is/);
  assert.match(boxHealthProblem(base({ now: 3, other: 1 })), /other is not a field of headroom\.max_workers/);
});

// ----- machine health's max: line, against a fake hub -----
const PORT = PORTS + 7;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'max-workers-'));
let body = null;
const hub = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); });
before(() => new Promise((resolve) => hub.listen(PORT, '127.0.0.1', resolve)));
after(() => { hub.closeAllConnections?.(); hub.close(); fs.rmSync(home, { recursive: true, force: true }); });
function health(a) {
  body = a;
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(PORT) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && k !== 'DEVTEAM_HUB_PORT') delete env[k];
  return new Promise((resolve) => execFile(process.execPath, [SCRIPT, 'machine', 'health'], { cwd: home, env, encoding: 'utf8', timeout: 60000 }, (e, stdout, stderr) => {
    assert.equal(e, null, `exits 0 (stderr: ${stderr})`);
    resolve(stdout.split('\n').filter(Boolean));
  }));
}
const withMax = (mx) => { const a = answer('normal'); a.headroom.max_workers = mx; assert.equal(boxHealthProblem(a), null); return a; };
const MAX = { now: 27, cpu: 28, memory: 139, claude: 11, disk: 40, disk_per_worker: 1800000000, disk_estimate: true, worker_rate: 0.05, most: 11, binds: 'claude', suggest: ['Add Claude accounts.', 'Cut cache rebuilds.'] };

test('M5 machine health prints a max: line after room:, and none without max_workers', async () => {
  const lines = await health(withMax(MAX));
  assert.equal(lines[1], 'max: about 11 workers, held by sustained Claude capacity (CPU 28, memory 139, disk ~40 by estimate); 27 workers hold a slot now; to raise it: Add Claude accounts. Cut cache rebuilds.');
  assert.ok(lines[0].startsWith('room: '));
  const unknown = await health(withMax({ now: 2, disk: 5, disk_per_worker: 1e9, most: 5, binds: 'disk' }));
  assert.equal(unknown[1], 'max: about 5 workers, held by disk; 2 workers hold a slot now; not measured: CPU, memory, Claude capacity', 'an unknown limit is named as not measured, never 0');
  const old = await health(answer('normal'));
  assert.equal(old.some((l) => l.startsWith('max: ')), false);
});

// ----- the Overview's figure -----
function bhMax(a) {
  const html = fs.readFileSync(path.join(path.dirname(SCRIPT), '..', 'dashboard', 'hub.html'), 'utf8');
  const block = html.slice(html.indexOf('/* box-memory start */'), html.indexOf('/* box-memory end */'));
  const ctx = vm.createContext({});
  vm.runInContext(`${block}\n;globalThis.api = { bhMax };`, ctx);
  return JSON.parse(JSON.stringify(ctx.api.bhMax(a)));
}

test('M6 the Overview names the bottleneck, the others with their numbers, today\'s workers, and the suggestions', () => {
  assert.deepEqual(bhMax(withMax(MAX)), {
    big: 'Maximum workers: about 11',
    words: 'Bottleneck: Claude capacity — about 11 workers sustained. Others: CPU 28, Memory 139, Disk about 40 (estimate). 27 workers hold a slot now.',
    suggest: ['Add Claude accounts.', 'Cut cache rebuilds.'],
  });
  assert.deepEqual(bhMax(withMax({ now: 1, cpu: 9, claude_at_least: 21, most: 9, binds: 'cpu' })), {
    big: 'Maximum workers: about 9',
    words: 'Bottleneck: CPU — about 9 workers. Others: Claude capacity lasts past 21. Not measured: Memory, Disk. 1 worker holds a slot now.',
    suggest: [],
  });
  assert.deepEqual(bhMax(withMax({ now: 4 })).big, "Maximum workers isn't measured yet");
  assert.equal(bhMax(answer('normal')), null, 'no max_workers: no figure');
});
