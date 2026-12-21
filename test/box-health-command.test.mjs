// machine health (kit-846): the operator's command over box-health@1. It asks the hub on loopback for
// /box-health.json and prints one line a section in plain words, or the hub's answer with --json.
// The hub here is a fake in this process, answering with the contract's own fixtures
// (test/fixtures/box-health/contract/answer.mjs); the CLI runs as a child with a HOME of its own and
// every DEVTEAM_* variable unset but DEVTEAM_HUB_PORT, so it never reaches this machine's hub.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS } from './lib/ports.mjs';
import { STATES, MORE, answer, respond } from './fixtures/box-health/contract/answer.mjs';
import { checks } from './fixtures/box-health/contract/check.mjs';
import { cliRead } from './lib/cli-source.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const devteam = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
const src = cliRead(fs.readFileSync, fs, devteam, 'utf8');
const P = { hub: PORTS + 5, none: PORTS + 6 };
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-846-'));

// What the fake hub says: a fixture state, or one of the failures by name.
let mode = 'normal';
// Answers box-health@1 allows with a field missing inside a section (task-1 review): each clause that
// would need it is left out, never printed as undefined or a made-up zero.
const EDGES = {
  'no-pause': { make: () => { const a = answer('normal'); delete a.pool.what_if.steps[25].paused_until; return a; } },
  'swap-half': { make: () => { const a = answer('normal'); a.now.memory.swap_max = 5e9; delete a.now.memory.swap_used; return a; } },
  'empty-room': { make: () => { const a = answer('normal'); a.headroom = {}; return a; } },
  'no-goals': { make: () => { const a = answer('claude-runs-out'); for (const r of a.claude.park) { r.enough = false; } a.claude.park[2].goals = []; return a; } },
};
const held = [];
// claude-runs-out with control characters (C0, DEL and C1) in every kind of text the lines print: a
// goal title, a fleet name, the active account's label, the label of the account that needs
// attention, a fleet whose ready count isn't known, and the kit and latest releases. box-health@1 lets them through (its text check is length
// only, a label refuses only @; a status is a word, so it can't carry one).
function controlled() {
  const a = answer('claude-runs-out');
  a.claude.park[0].goals[0].title = 'Old\nimporter\x1b[2J';
  a.claude.park[1].fleet = 'web\x7fsite';
  a.claude.accounts[0].label = 'Account\u009b5';
  const sick = a.claude.accounts.find((x) => x.status === 'token_expired');
  sick.label = 'Account\x1b9';
  a.box.kit = 'v0.89.0\r';
  a.box.latest = 'v0.90.0\u009b';
  a.headroom.ready_unknown = ['web\u009bsite'];
  delete a.headroom.starts;
  return a;
}
const MIN_ANSWER = { v: 1, at: '2026-11-24T18:40:00Z', window_s: 3600, now: {}, samples: [] };
const hub = http.createServer((req, res) => {
  const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(body); };
  // a hub older than box.reclaim: after is all it takes
  if (mode === 'older') return /reclaim/.test(req.url) ? send(400, JSON.stringify({ error: '/box-health.json takes only after' })) : send(200, JSON.stringify(answer('normal')));
  if (mode === 'no-route') return send(404, 'not found', 'text/plain; charset=utf-8');
  if (mode === 'broken') return send(500, JSON.stringify({ error: 'box health unavailable' }));
  if (mode === 'not-the-contract') return send(200, JSON.stringify({ v: 2 }));
  if (mode === 'minimal') return send(200, JSON.stringify(MIN_ANSWER));
  if (mode === 'oversize') return send(200, ' '.repeat(1048577));
  if (mode === 'not-json') return send(200, 'not json');
  if (mode === 'reset') return req.socket.destroy();
  if (mode === 'silent') { held.push(res); return; }
  if (mode === 'control') return send(200, JSON.stringify(controlled()));
  if (mode === 'fraction') { const a = answer('normal'); a.claude.accounts[0].week_left = 66.7; a.claude.accounts[0].five_left = 71.5; return send(200, JSON.stringify(a)); }
  if (EDGES[mode]) { const a = EDGES[mode].make(); return send(200, JSON.stringify(a)); }
  if (mode === 'all-read') { const a = answer('claude-runs-out'); a.claude.accounts = a.claude.accounts.filter((x) => x.status === 'ok'); return send(200, JSON.stringify(a)); }
  const r = respond(mode, req.url);
  return send(r.status, r.body);
});
before(() => new Promise((resolve) => hub.listen(P.hub, '127.0.0.1', resolve)));
after(() => { for (const r of held) r.destroy(); hub.closeAllConnections?.(); hub.close(); fs.rmSync(home, { recursive: true, force: true }); });

function cli(args, port = P.hub) {
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && k !== 'DEVTEAM_HUB_PORT') delete env[k];
  return new Promise((resolve) => {
    execFile(process.execPath, [devteam, ...args], { cwd: home, env, encoding: 'utf8', timeout: 60000 }, (e, stdout, stderr) => {
      resolve({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, stdout, stderr });
    });
  });
}
async function health(state) {
  mode = state;
  const r = await cli(['machine', 'health']);
  assert.equal(r.code, 0, `${state}: exits 0 (stderr: ${r.stderr})`);
  return r.stdout.split('\n').filter((l) => l !== '');
}
const line = (lines, label) => lines.find((l) => l.startsWith(`${label}: `));

// The sections, in the order printed, and whether an answer has each: a section the answer leaves
// out has no line.
const SECTIONS = [
  ['room', (a) => a.headroom !== undefined],
  ['max', (a) => a.headroom?.max_workers !== undefined],
  ['cpu', (a) => a.now.cpu !== undefined],
  ['memory', (a) => a.now.memory !== undefined],
  ['disk', (a) => (a.now.disks ?? []).length > 0],
  ['io', (a) => a.now.io !== undefined],
  ['claude', (a) => a.claude !== undefined],
  ['forecast', (a) => a.pool?.what_if !== undefined],
  ['pool', (a) => a.pool !== undefined],
  ['box', (a) => a.box !== undefined],
];

test('H1: every fixture state prints one line a section it has, in order, and none for a section it leaves out', async () => {
  for (const state of [...STATES, ...MORE]) {
    const a = answer(state);
    const want = SECTIONS.filter(([, has]) => has(a)).map(([label]) => label);
    const lines = await health(state);
    assert.deepEqual(lines.map((l) => l.split(': ')[0]), want, `${state}: the lines are its sections`);
  }
});

test('H1b: box says what the machine\'s last prune could free', async () => {
  const box = (await health('top-step-lasts')).find((l) => l.startsWith('box: '));
  assert.match(box, /; reclaimable: 41 GB, 3 processes \(machine prune\)$/);
});

test('H1c: an older hub, which refuses reclaim=1, is asked without it', async () => {
  assert.deepEqual(await health('older'), await health('normal'));
});

test('H2: normal, laptop and just-restarted print these lines exactly', async () => {
  assert.deepEqual(await health('normal'), [
    'room: 7 more workers, held by memory (memory 7, CPU 9, Claude 12); 11 tickets ready, 7 can start now',
    "cpu: 6.4 of 12 cores in use, tasks waited for CPU 4% of the last minute, held at the limit 3% of the time; load 15.4, 30.8, 30.3 (the host's)",
    'memory: 25.1 GB in use of 48 GB, new sessions wait at 80%; 22.9 GB available; no swap; tasks waited for memory 0% of the last minute',
    'disk: 44 GB free of 246 GB, 43% of inodes free, free space falling 0.6 GB an hour',
    'io: tasks waited on IO 2% of the last 10 seconds and 2% of the last minute, all stalled 0% of the last minute',
    "claude: 6 accounts, Account 5 active with 66% of its week and 72% of its 5 hours left; burning 4.0% of an account's week an hour over the last 6 hours; lasts past every reset at this rate",
    'forecast: 12 workers hold a slot, 11 of them measured; tokens last with up to 24 workers; at 25 they run out Nov 28 01:40 UTC and work pauses until Nov 28 14:40 UTC; memory is full at 20 workers, CPU at 22',
    'pool: 12 workers hold a slot in 5 projects, beside 2 planners; tokens measured for 11 of 12; 1 with no agent running; 1 test run; 5 left a slot in the last 24 hours; 3 groups of stray processes, 7 in all',
    'box: up since Nov 24 09:40 UTC, 0 out-of-memory kills since; GitHub calls 3120 of 5000 left; kit v0.89.0, the latest',
  ]);
  assert.deepEqual(await health('laptop'), [
    "room: not measured here; 11 tickets ready; Claude: Token use isn't forecast without cswap's numbers",
    'cpu: 2.1 of 8 cores in use; load 2.4, 2.2, 2.1',
    'memory: 11.2 GB in use of 16 GB; 4.8 GB available',
    'disk: 210 GB free of 494 GB, free space steady',
    'pool: 12 workers hold a slot in 5 projects, beside 2 planners; tokens measured for 11 of 12; 5 left a slot in the last 24 hours',
    'box: up since Nov 18 18:40 UTC; GitHub calls 4812 of 5000 left; kit v0.89.0, the latest',
  ]);
  assert.deepEqual(await health('just-restarted'), [
    "room: 9 more workers, held by memory (memory 9, CPU 12); 10 tickets ready, not counting website, whose count isn't known; Claude: The token forecast needs more readings",
    "cpu: 3.2 of 12 cores in use, tasks waited for CPU 2% of the last minute, held at the limit 3% of the time; load 15.4, 30.8, 30.3 (the host's)",
    'memory: 9.8 GB in use of 48 GB, new sessions wait at 80%; 38.2 GB available; no swap; tasks waited for memory 0% of the last minute',
    'disk: 44 GB free of 246 GB, 43% of inodes free',
    'io: tasks waited on IO 6% of the last 10 seconds and 6% of the last minute, all stalled 0% of the last minute',
    'claude: 6 accounts, Account 5 active with 66% of its week and 72% of its 5 hours left; measuring the burn rate',
    'forecast: 12 workers hold a slot, 10 of them measured; the token forecast needs more readings; memory is full at 22 workers, CPU at 25',
    'pool: 12 workers hold a slot in 5 projects, beside 2 planners; tokens measured for 10 of 12; 1 with no agent running; 1 test run; 5 left a slot in the last 24 hours; 3 groups of stray processes, 7 in all',
    'box: up since Nov 24 18:28 UTC, 0 out-of-memory kills since; GitHub calls 3120 of 5000 left; kit v0.89.0, the latest',
  ]);
});

test('H3: the room line says what limits it in each state', async () => {
  assert.equal(line(await health('cpu-full'), 'room'), 'room: no more workers, held by CPU (memory 4, CPU 0, Claude 12); 11 tickets ready, 0 can start now');
  assert.equal(line(await health('claude-runs-out'), 'room'), 'room: no more workers, held by Claude capacity (memory 7, CPU 9, Claude 0); 11 tickets ready, 0 can start now');
  assert.equal(line(await health('few-ready'), 'room'), 'room: 7 more workers, held by ready tickets (memory 7, CPU 9, Claude 12); 2 tickets ready, 2 can start now');
  assert.match(line(await health('no-cswap'), 'room'), /; Claude: Token use isn't forecast without cswap's numbers$/);
  assert.match(line(await health('top-step-lasts'), 'room'), /; Claude: Claude capacity doesn't limit it$/);
  assert.match(line(await health('why-unknown'), 'room'), /; Claude: There is no Claude limit to state now$/);
});

test('H4: the claude line: running out, what to park in each case, and no parking that helps', async () => {
  assert.equal(line(await health('claude-runs-out'), 'claude'), "claude: 11 accounts, Account 5 active with 66% of its week and 40% of its 5 hours left; needs attention: Account 9 (its login has expired); burning 8.9% of an account's week an hour over the last 6 hours; runs out Nov 26 01:40 UTC at the earliest, next reset Nov 26 09:40 UTC; parking one of these would make it last: acme-app on 4322 (Old importer), website on 4323 (Plain search)");
  assert.match(line(await health('fraction'), 'claude'), /^claude: 6 accounts, Account 5 active with 67% of its week and 72% of its 5 hours left;/, 'percents whole');
  assert.match(line(await health('all-read'), 'claude'), /^claude: 10 accounts, Account 5 active with 66% of its week and 40% of its 5 hours left; burning 8\.9% of an account's week an hour over the last 6 hours; runs out Nov 26 01:40 UTC, next reset Nov 26 09:40 UTC; parking one of these/);
  assert.match(line(await health('park-together'), 'claude'), /; parking all of these would make it last: acme-app on 4322 \(Old importer\), website on 4323 \(Plain search\), website on 4324 \(Invoices and Footer\)$/);
  assert.match(line(await health('park-not-enough'), 'claude'), /; parking all of these slows it but won't make it last: acme-app on 4322 \(Old importer\), website on 4323 \(Plain search\), website on 4324 \(Invoices and Footer\)$/);
  assert.match(line(await health('park-no-rate'), 'claude'), /; runs out Nov 24 18:40 UTC at the earliest, next reset Nov 26 09:40 UTC; no parking would make it last$/);
  assert.match(line(await health('no-claude-use'), 'claude'), /; burning 0\.0% of an account's week an hour over the last 6 hours; lasts past every reset at this rate$/);
  assert.match(line(await health('no-projection'), 'claude'), /^claude: 6 accounts, Account 5 active; needs attention: Account 5 \(needs a new login\), .*; burning 4\.0% of an account's week an hour over the last 6 hours$/);
});

test('H5: the forecast line: the top step lasting, and each reason there is no token forecast', async () => {
  const f = async (state) => line(await health(state), 'forecast');
  assert.equal(await f('top-step-lasts'), 'forecast: 12 workers hold a slot, 11 of them measured; tokens last with 32 workers or more; memory is full at 20 workers, CPU at 22');
  assert.equal(await f('claude-runs-out'), 'forecast: 12 workers hold a slot, 11 of them measured; tokens last with up to 8 workers; at 9 they run out Nov 26 08:40 UTC and work pauses until Nov 26 09:40 UTC; memory is full at 20 workers, CPU at 22');
  assert.equal(await f('park-no-rate'), 'forecast: 12 workers hold a slot, 11 of them measured; no number of workers lasts: at 12 they run out Nov 24 18:40 UTC and work pauses until Nov 26 09:40 UTC; memory is full at 20 workers, CPU at 22');
  assert.equal(await f('no-cswap'), "forecast: 12 workers hold a slot, 11 of them measured; token use isn't forecast without cswap's numbers; memory is full at 20 workers, CPU at 22");
  assert.equal(await f('too-many'), 'forecast: 61 workers hold a slot, 59 of them measured; the pool is too large for a forecast; memory is full at 69 workers, CPU at 71');
  assert.match(await f('no-projection'), /; there is no token forecast now; /);
  assert.match(await f('no-claude-use'), /; no Claude use was measured on this machine in the last hour; /);
  assert.match(await f('none-measured'), /^forecast: 12 workers hold a slot, 0 of them measured; no worker's token use is measured; /);
  assert.match(await f('none-by-workers'), /; none of the last hour's measured Claude use is by a worker; /);
  assert.match(await f('why-unknown'), /; there is no token forecast now; /);
});

test('H6: the pool line counts past the 60 rows listed', async () => {
  assert.match(line(await health('too-many'), 'pool'), /^pool: 61 workers hold a slot in 5 projects, beside 2 planners; tokens measured for 59 of the 60 listed; /);
});

test('H7: an answer with nothing read yet says so in one line', async () => {
  assert.equal(checks().boxHealthProblem(MIN_ANSWER), null, 'the answer is box-health@1');
  assert.deepEqual(await health('minimal'), ['health: nothing read yet']);
});

test('H8: a control character in a text from the answer is shown as ?, so each section stays one line and no escape reaches the terminal', async () => {
  assert.equal(checks().boxHealthProblem(controlled()), null, 'box-health@1 lets them through');
  const plain = await health('claude-runs-out');
  mode = 'control';
  const r = await cli(['machine', 'health']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(r.stdout), 'no control character but the line ends');
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  assert.deepEqual(lines.map((l) => l.split(': ')[0]), plain.map((l) => l.split(': ')[0]), 'the same one line a section');
  const c = line(lines, 'claude');
  assert.match(c, /^claude: 11 accounts, Account\?5 active with /, 'the active label');
  assert.match(c, /; needs attention: Account\?9 \(its login has expired\);/, 'the label of an account that needs attention');
  assert.match(c, /acme-app on 4322 \(Old\?importer\?\[2J\), web\?site on 4323 \(Plain search\)$/, 'a goal title and a fleet');
  assert.match(line(lines, 'box'), /kit v0\.89\.0\?, v0\.90\.0\? is out$/, 'the releases');
  assert.match(line(lines, 'room'), /, not counting web\?site, whose count isn't known$/, 'a ready_unknown name');
});

test('H9: a field missing inside a section leaves its clause out, and a section with nothing left has no line', async () => {
  for (const k of Object.keys(EDGES)) assert.equal(checks().boxHealthProblem(EDGES[k].make()), null, `${k} is box-health@1`);
  assert.match(line(await health('no-pause'), 'forecast'), /; tokens last with up to 24 workers; at 25 they run out Nov 28 01:40 UTC; memory is full at 20 workers, CPU at 22$/);
  assert.equal(line(await health('swap-half'), 'memory'), 'memory: 25.1 GB in use of 48 GB, new sessions wait at 80%; 22.9 GB available; tasks waited for memory 0% of the last minute');
  const lines = await health('empty-room');
  assert.equal(line(lines, 'room'), undefined, 'no room line');
  assert.equal(lines[0].split(': ')[0], 'cpu');
  assert.match(line(await health('no-goals'), 'claude'), /: acme-app on 4322 \(Old importer\), website on 4323 \(Plain search\), website on 4324$/);
});

test('J1: --json prints the hub\'s answer, and exits 0', async () => {
  for (const state of ['normal', 'laptop', 'park-no-rate']) {
    mode = state;
    const r = await cli(['machine', 'health', '--json']);
    assert.equal(r.code, 0, `${state}: exits 0 (stderr: ${r.stderr})`);
    assert.deepEqual(JSON.parse(r.stdout), answer(state), `${state}: the hub's answer`);
  }
});

test('J2: --json writes DEL and C1 characters as \\u escapes, so none reaches the terminal, and the JSON is still the hub\'s answer', async () => {
  mode = 'control';
  const r = await cli(['machine', 'health', '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!/[\x7f-\x9f]/.test(r.stdout), 'no DEL or C1 character on stdout');
  assert.match(r.stdout, /\\u009b/);
  assert.deepEqual(JSON.parse(r.stdout), controlled());
});

test('E1: no hub answering says so and exits 1, with or without --json', async () => {
  for (const args of [['machine', 'health'], ['machine', 'health', '--json']]) {
    const r = await cli(args, P.none);
    assert.equal(r.code, 1, `${args.join(' ')}: exits 1`);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, new RegExp(`no hub answers on 127\\.0\\.0\\.1:${P.none}`));
  }
});

test('E2: a hub without the route says so and exits 1, with or without --json', async () => {
  mode = 'no-route';
  for (const args of [['machine', 'health'], ['machine', 'health', '--json']]) {
    const r = await cli(args);
    assert.equal(r.code, 1, `${args.join(' ')}: exits 1`);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, new RegExp(`the hub on 127\\.0\\.0\\.1:${P.hub} has no box health`));
  }
});

test('E3: a hub answering an error, or an answer box-health@1 refuses, says so and exits 1', async () => {
  mode = 'broken';
  let r = await cli(['machine', 'health']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /answered 500/);
  mode = 'not-the-contract';
  r = await cli(['machine', 'health', '--json']);
  assert.equal(r.code, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /isn't box-health@1: v is 2/);
});

test('E5: a body over 1 MB or not JSON is refused by the contract check; a reset socket and a hub that never answers (10 s) are no hub', async () => {
  mode = 'oversize';
  let r = await cli(['machine', 'health']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /isn't box-health@1: answer is over 1048576 bytes/);
  mode = 'not-json';
  r = await cli(['machine', 'health']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /isn't box-health@1: answer is not JSON/);
  for (const m of ['reset', 'silent']) {
    mode = m;
    const t = Date.now();
    r = await cli(['machine', 'health']);
    assert.equal(r.code, 1, m);
    assert.equal(r.stdout, '', m);
    assert.match(r.stderr, new RegExp(`no hub answers on 127\\.0\\.0\\.1:${P.hub}`), m);
    if (m === 'silent') assert.ok(Date.now() - t < 50000, 'the timer ends it, well before the 60 s the test allows');
  }
});

test('E4: anything after health is a usage error, exit 2', async () => {
  const r = await cli(['machine', 'health', 'now']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /machine health \[--json\]/);
});

test('D1: help lists machine health', async () => {
  const r = await cli(['help']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /machine health \[--json\]/);
});

test('D2: operator.md, Checking in, names machine health and what each of its lines says', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(root, 'docs', 'devteam', 'process', 'operator.md'), 'utf8');
  const at = doc.indexOf('\n## Checking in\n');
  assert.ok(at >= 0, 'operator.md has Checking in');
  const end = doc.indexOf('\n## ', at + 1);
  const part = doc.slice(at, end < 0 ? undefined : end);
  assert.match(part, /node \/opt\/devteam\/kit\/scripts\/devteam\.mjs machine health/, 'the box form');
  assert.match(part, /node "\$DEVTEAM_KIT" machine health/, 'the laptop form');
  for (const [label] of SECTIONS) assert.ok(part.includes(`\`${label}:\``), `Checking in says what the ${label}: line says`);
});

// In the split tree (package.json devteam.layout 2, kit-1776) the shipped lib/box-pins.mjs's IMAGE_RUNS is
// the override's declaration less its first line, the `// override IMAGE_RUNS sha256:` pin the split takes
// off, so there the check is that it is, read from what ships; on main, that the pin is the hash of main's.
const SPLIT_TREE = (() => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
test('I3: the apps-serve override of IMAGE_RUNS lists machineHealth and pins the hash of main\'s IMAGE_RUNS', async () => {
  const { findDecls, hash } = await import('./split/lib/overlay.mjs');
  const o = cliRead(fs.readFileSync, fs, path.join(root, 'test', 'split', 'overlay', 'apps-serve', 'overrides', 'IMAGE_RUNS.mjs'), 'utf8');
  assert.match(o, /'machineHealth'/, 'the override\'s parts list it');
  if (SPLIT_TREE) {
    const shipped = findDecls(cliRead(fs.readFileSync, fs, path.join(root, 'docs', 'devteam', 'scripts', 'lib', 'box-pins.mjs'), 'utf8'), 'IMAGE_RUNS')[0]?.text ?? '';
    const decl = findDecls(o, 'IMAGE_RUNS')[0]?.text ?? '';
    const want = decl.replace(/^\/\/ override IMAGE_RUNS sha256:[0-9a-f]{64}\n/, '');
    assert.ok(want && want !== decl, 'the override\'s declaration starts with its pin line');
    assert.equal(shipped, want, 'the tree\'s IMAGE_RUNS is the override\'s, its pin line aside');
    assert.match(shipped, /'machineHealth'/, 'and the shipped parts list machineHealth');
    return;
  }
  const pin = /^\/\/ override IMAGE_RUNS sha256:([0-9a-f]{64})/.exec(o)?.[1];
  const ours = findDecls(src, 'IMAGE_RUNS')[0]?.text ?? '';
  if (ours === (findDecls(o, 'IMAGE_RUNS')[0]?.text ?? null)) return;
  assert.equal(pin, hash(ours), 'the pin is main\'s IMAGE_RUNS');
});

test('I2: IMAGE_RUNS lists machineHealth, a declaration of its own', () => {
  const at = src.indexOf('\nconst IMAGE_RUNS = {');
  const end = src.indexOf('\n};', at);
  assert.ok(at >= 0 && end > at);
  assert.match(src.slice(at, end), /'machineHealth'/);
  assert.match(src, /\nasync function machineHealth\(/);
});
