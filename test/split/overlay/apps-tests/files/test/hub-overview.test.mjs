// The hub's Overview reads each project's hello: its pulse says whether the project is moving, how
// far along it is, what needs the owner, and what the fleet did each day for twelve weeks.
//
// Ported to the apps (kit-1009): "the page" is now apps/hub. The box line, the Overview's rules and the box's
// alert run as the apps/hub/lib-dist/lib/hub-overview-{box-line,rules,alerts}.js modules in place of vm slices of
// hub.html; the text cases read the port's own sources (SRC below), with body()'s slice end gaining (export )?,
// BOXMEM's regex reading the state property and keyOf's taking the shell's _hubKey wrapper. Every case is as before.
// kit-1957: the copy holds the cases main's test/hub-overview.test.mjs holds. kit-226 moved the Overview's Chrome cases to
// hub-overview.{cards,switch,settings}.test.mjs, whose tree copies run them on the built hub; here they ran a second time.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { PORTS, bareProject, fleetFixture, json, kit, line, startDashboard, testDir, until } from './lib/kit.mjs';

const REPO = path.join(testDir, '..');
const LIB = (m) => import(pathToFileURL(path.join(REPO, 'apps', 'hub', 'lib-dist', 'lib', `${m}.js`)).href);
// with no hub build at all (no lib-dist/ marker), every case skips locally; under CI the file fails. A build
// without a module fails the cases that import it.
const UNBUILT = fs.existsSync(path.join(REPO, 'apps', 'hub', 'lib-dist', 'package.json')) ? false : 'build apps/hub first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
// The port's own sources, in place of hub.html: the Overview's, the shell's, then Settings', Threads', then the
// hub's lib, each file read alone, in that order
const SRC_DIR = path.join(REPO, 'apps', 'hub', 'src');
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const ts = (files) => files.filter((p) => /\.ts$/.test(p));
const SRC = () => [
  ...ts(walk(path.join(SRC_DIR, 'views', 'hub-overview'))).filter((p) => path.dirname(p) === path.join(SRC_DIR, 'views', 'hub-overview')),
  ...ts(walk(path.join(SRC_DIR, 'views', 'hub-shell'))).filter((p) => path.dirname(p) === path.join(SRC_DIR, 'views', 'hub-shell')),
  ...ts(walk(path.join(SRC_DIR, 'views', 'hub-settings'))),
  ...ts(walk(path.join(SRC_DIR, 'views', 'hub-threads'))),
  ...walk(path.join(SRC_DIR, 'lib')).filter((p) => /^hub-.*\.ts$/.test(path.basename(p))),
];
const srcBody = (start) => {
  const file = SRC().map((p) => fs.readFileSync(p, 'utf8')).find((t) => t.includes(start));
  assert.ok(file, start);
  const rest = file.slice(file.indexOf(start) + start.length);
  const j = rest.search(/\n(export )?(async )?function /);
  return rest.slice(0, j < 0 ? undefined : j);
};

const SUP = { DEVTEAM_ROLE: 'supervisor' };

// t.after runs hooks in the order they were added and skips the rest once one throws, so a folder's
// removal added before the dashboards writing into it ran first, could fail, and left them running:
// their pipes then held this file open until the job was cancelled. A test's cleanup goes through
// defer instead: the last step added runs first, every step runs, each within ms (a ref'd timer: an
// unref'd one lets Node 22 cancel the hook before it fires), and the first error is the one thrown.
async function runSteps(steps, ms = 30000) {
  let first = null;
  for (const step of [...steps].reverse()) {
    let timer;
    const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`cleanup step did not settle in ${ms / 1000} s`)), ms); });
    try { await Promise.race([Promise.resolve().then(step), limit]); } catch (e) { first ??= e; } finally { clearTimeout(timer); }
  }
  return first;
}
// A step added while run() runs starts at once and run() waits for it; one added after starts at once
// too, and its error can only be told on stderr: the test has ended.
function cleanup(ms = 30000) {
  const steps = [];
  const late = [];
  let state = 'open';
  return {
    add(fn) {
      if (state === 'open') return void steps.push(fn);
      const p = runSteps([fn], ms);
      if (state === 'running') late.push(p);
      else p.then((e) => { if (e) process.stderr.write(`cleanup after the test: ${e.message}\n`); });
    },
    async run() {
      state = 'running';
      let first = await runSteps(steps, ms);
      for (let i = 0; i < late.length; i++) { const e = await late[i]; first ??= e; }
      state = 'done';
      if (first) throw first;
    },
  };
}
// One cleanup per test, run by a single t.after. A test's first defer must come before its hooks
// start (a t.after added after that never runs): every test here calls it at its start.
const cleanups = new WeakMap();
function defer(t, fn) {
  let c = cleanups.get(t);
  if (!c) { c = cleanup(); cleanups.set(t, c); t.after(() => c.run()); }
  c.add(fn);
}

test('cleanup: last added runs first, every step runs, the first error is the one thrown', async () => {
  const order = [];
  const steps = [() => { order.push('A'); throw new Error('a'); }, () => { order.push('B'); }, () => { order.push('C'); throw new Error('c'); }];
  const err = await runSteps(steps);
  assert.deepEqual(order, ['C', 'B', 'A']);
  assert.equal(err?.message, 'c');
  const c = cleanup();
  for (const s of steps) c.add(s);
  await assert.rejects(c.run(), /^Error: c$/);
});

test('cleanup: a step that never settles is bounded and the rest still run', async () => {
  const order = [];
  const started = Date.now();
  const err = await runSteps([() => order.push(1), () => new Promise(() => {})], 50);
  assert.ok(Date.now() - started < 1000, 'bounded');
  assert.match(err?.message ?? '', /did not settle/);
  assert.deepEqual(order, [1]);
});

test('cleanup: a step added while cleanup runs is awaited and its error counts', async () => {
  const c = cleanup();
  c.add(() => c.add(() => { throw new Error('late'); }));
  await assert.rejects(c.run(), /late/);
  // and when a step before it failed: run still waits for it, and the earlier error is the one thrown
  const d = cleanup();
  let lateDone = false;
  d.add(() => { d.add(() => new Promise((r) => setTimeout(() => { lateDone = true; r(); }, 100))); throw new Error('first'); });
  await assert.rejects(d.run(), /^Error: first$/);
  assert.equal(lateDone, true, 'the late step finished before run did');
});

test('cleanup: a step added after cleanup ran still runs', async () => {
  const c = cleanup();
  await c.run();
  let ran = false;
  c.add(() => { ran = true; });
  await new Promise((r) => setImmediate(r));
  assert.equal(ran, true);
});

test('hello carries a pulse: idle, moving, fully and partly blocked, building', () => {
  const F = fleetFixture('hub-pulse');
  const { old, ok } = F;
  const pulse = () => json(ok(old, ['hello', '--json', '--no-kit'])).pulse;
  try {
    let p = pulse();
    assert.equal(p.state, 'idle', 'nothing open');
    assert.equal(p.activity.length, 84, 'twelve weeks, a day each');
    assert.ok(p.activity.every((n) => Number.isInteger(n) && n >= 0));
    assert.deepEqual(p.attention, []);

    // a goal, a feature and a ticket: open work
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from'], SUP).split('\n')[0].trim();
    const G = ok(old, ['goal', 'add', '--title', 'Billing', '--outcome', 'it works', '--priority', '1', '--from', O], SUP);
    ok(old, ['feature', 'add', 'bill', '--json', JSON.stringify({ title: 'bill', goals: [G], stories: [{ id: 'BILL-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    ok(old, ['ticket', 'add', 'app-01-bill', '--json', JSON.stringify({ title: 'Billing page', feature: 'bill', component: 'app', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: [], touches: ['src/bill/**'], done_when: ['its test passes in CI'] })], SUP);
    p = pulse();
    assert.equal(p.goal, null, 'a draft goal is not what it is working on');
    assert.equal(p.goals_open, 0);
    assert.equal(p.open_tickets, 1);
    assert.equal(p.done_tickets, 0);
    assert.equal(p.state, 'moving', 'open work, and the fleet began just now: no session has run yet');
    // the grid is commits on main, by author date, from git: days before the fleet existed count too,
    // once they are on origin's main
    assert.equal(p.activity_of, 'commits');
    const before = p.activity;
    const commitAt = (daysAgo) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', `${daysAgo} days ago`], { cwd: old, env: { ...process.env, GIT_AUTHOR_DATE: new Date(Date.now() - daysAgo * 86400000).toISOString() } });
    assert.equal(execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: old, encoding: 'utf8' }).trim(), 'main', 'the fixture works on main');
    commitAt(3); commitAt(3); commitAt(40); commitAt(200);
    execFileSync('git', ['push', '-q', 'origin', 'main'], { cwd: old });
    const after = pulse().activity;
    assert.deepEqual(after.map((n, i) => n - before[i]).map((d, i) => (d ? [83 - i, d] : null)).filter(Boolean), [[40, 1], [3, 2]], 'two commits 3 days back, one 40 back, none for 200 days back (outside the 12 weeks)');
    assert.ok(p.last_activity && Date.now() - Date.parse(p.last_activity) < 60000);

    // a question with no default holding up the only ticket: fully blocked
    ok(old, ['ask', '--question', 'Charge per seat or per team?', '--blocks', 'app-01-bill', '--recommendation', 'Per team'], SUP);
    p = pulse();
    assert.equal(p.state, 'blocked');
    assert.equal(p.blocking, 'full');
    assert.equal(p.blocked_tickets, 1);
    assert.match(p.attention[0], /^Fully blocked: all 1 open ticket wait on your answer to 1 question/);

    // a ticket that depends on it waits too; one that doesn't can move: partly blocked
    const add = (id, deps) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'bill', component: 'app', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: deps, touches: [`src/${id}/**`], done_when: ['its test passes in CI'] })], SUP);
    add('app-02-invoices', ['app-01-bill']);
    p = pulse();
    assert.equal(p.blocking, 'full', 'what depends on a held ticket is held too');
    assert.equal(p.blocked_tickets, 2);
    add('app-03-receipts', []);
    p = pulse();
    assert.equal(p.blocking, 'partial');
    assert.equal(p.blocked_tickets, 2);
    assert.equal(p.open_tickets, 3);
    assert.notEqual(p.state, 'blocked');
    assert.match(p.attention[0], /^Partly blocked: 2 of 3 open tickets wait on your answer to 1 question; the rest can move/);

    // a worker mid-ticket, writing now: building, and still partly blocked
    const ym = new Date().toISOString().slice(0, 7);
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', 'app-03-receipts.jsonl'), line({ v: 1, id: `h-${ym.replace('-', '')}01-000000000-app-03-receipts`, type: 'phase', op: 'new', at: new Date().toISOString(), by: 'app-03-receipts', from: null, to: 'build' }));
    p = pulse();
    assert.equal(p.working, 1);
    assert.equal(p.state, 'building');
    assert.equal(p.blocking, 'partial');


    // the owner approves the goal: the card names it, with its own tickets merged of planned
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `owner-${ym}.jsonl`), line({ id: G, type: 'goal', op: 'set', status: 'ready', at: new Date().toISOString(), by: 'owner', channel: 'cli' }));
    p = pulse();
    assert.deepEqual([p.goal?.title, p.goal?.done, p.goal?.total, p.goals_open], ['Billing', 0, 3, 1]);
  } finally { F.done(); }
});

test('the pulse: an approved goal with nothing planned is not idle; a goal the owner parked is neither moving nor stalled', () => {
  const F = fleetFixture('hub-pulse-goals');
  const { old, ok } = F;
  const pulse = () => json(ok(old, ['hello', '--json', '--no-kit'])).pulse;
  const dir = path.join(old, 'docs/devteam/run/log');
  // every line written so far, as if written that long ago
  const age = (ms) => { for (const f of fs.readdirSync(dir)) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(dir, f), 'utf8').replace(/"at":"([^"]+)"/g, (all, t) => `"at":"${new Date(Date.parse(t) - ms).toISOString()}"`)); };
  try {
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from'], SUP).split('\n')[0].trim();
    const G = ok(old, ['goal', 'add', '--title', 'Billing', '--outcome', 'it works', '--priority', '1', '--from', O], SUP);
    fs.appendFileSync(path.join(dir, `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ id: G, type: 'goal', op: 'set', status: 'ready', at: new Date().toISOString(), by: 'owner', channel: 'cli' }));
    let p = pulse();
    assert.equal(p.state, 'moving', 'approved and not planned yet: planning is owed');
    assert.equal(p.open_tickets, 0);
    age(3 * 3600000);
    p = pulse();
    assert.equal(p.state, 'stalled', 'and nobody planning it for hours is a stall, not "waiting for a new goal"');
    assert.match(p.attention.join('\n'), /An approved goal with no tickets, and nothing has moved in 3 h/);

    ok(old, ['feature', 'add', 'bill', '--json', JSON.stringify({ title: 'bill', goals: [G], stories: [{ id: 'BILL-S1', text: 'it works', release: 'v1.0.0' }] })], SUP);
    ok(old, ['ticket', 'add', 'app-01-bill', '--json', JSON.stringify({ title: 'Billing page', feature: 'bill', component: 'app', kind: 'build', size: 'S', risk: 'normal', serves: ['BILL-S1'], depends_on: [], touches: ['src/bill/**'], done_when: ['its test passes in CI'] })], SUP);
    // the supervisor wrote just now, but no worker or planner has: its own lines are not work moving
    assert.equal(pulse().state, 'stalled', 'only the supervisor\'s lines are fresh');
    // nor its acks, observations and readings, a tick's bookkeeping
    ok(old, ['observe', '--kind', 'note', '--subject', 'fleet', '--detail', 'nothing running'], SUP);
    assert.equal(pulse().state, 'stalled', 'a fresh supervisor observation');
    // a planner whose progress is commits on its plan branch: moving
    const sha = execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'design bill'], { cwd: old, encoding: 'utf8' }).trim();
    execFileSync('git', ['branch', 'plan/bill', sha], { cwd: old });
    assert.equal(pulse().state, 'moving', 'a plan branch commit just now');
    execFileSync('git', ['branch', '-D', 'plan/bill'], { cwd: old });
    // a worker that wrote a moment ago: building again
    const ym = new Date().toISOString().slice(0, 7);
    fs.appendFileSync(path.join(dir, 'app-01-bill.jsonl'), line({ v: 1, id: `h-${ym.replace('-', '')}01-000000000-app-01-bill`, type: 'phase', op: 'new', at: new Date().toISOString(), by: 'app-01-bill', from: null, to: 'build' }));
    assert.equal(pulse().state, 'building', 'a worker line just now');
    fs.unlinkSync(path.join(dir, 'app-01-bill.jsonl'));
    // the owner parks that one goal: Upkeep still runs, so the fleet is not parked
    ok(old, ['goal', 'hold', G, 'park', '--reason', 'later', '--owner'], { DEVTEAM_CHANNEL: 'dashboard' });
    age(3 * 86400000);
    p = pulse();
    assert.equal(json(ok(old, ['hello', '--json', '--no-kit'])).fleet.mode, 'run');
    assert.equal(p.state, 'idle', 'its ticket waits by the owner\'s choice: nothing is stalled');
    assert.equal(p.open_tickets, 1, 'still counted as not merged');
    assert.deepEqual(p.attention, ['1 open ticket is on hold with its goal']);
    assert.equal(p.goal.mode, 'park');
    // a question on it blocks nothing that could move
    ok(old, ['ask', '--question', 'Charge per seat or per team?', '--blocks', 'app-01-bill', '--recommendation', 'Per team'], SUP);
    p = pulse();
    assert.equal(p.blocking, null);
    assert.notEqual(p.state, 'blocked');
  } finally { F.done(); }
});

// ----- the box line: what the box's image is, and who serves its hub ------------------------------
// The Overview's one line on a box, built by a pure block of hub.html from /box.json's image and the
// latest /instances.json, run here as dashboard.test.mjs runs index.html's: no Chrome needed.
const hubHtml = () => [...SRC(), path.join(SRC_DIR, 'views', 'hub-shell', 'hub-shell.css')].map((p) => fs.readFileSync(p, 'utf8')).join('\n');
async function boxLineFn() {
  return (await LIB('hub-overview-box-line')).boxLine;
}
const lineText = (p) => p && [...p].map((x) => String(x.text)).join(' · ');
const amberOf = (p) => [...p].filter((x) => x.amber).map((x) => String(x.text));
const toolsOf = (p) => [...p].slice(2).map((x) => String(x.text));
const IMG = { release: 'v0.52.0', tools: { 'claude-code': '2.1.310', 'claude-swap': '0.4.1', gh: '2.83.0', ttyd: '1.7.7', mise: '2025.11.3', uv: '0.9.9' } };

test('the box line: the image\'s release, the hub\'s, and the tools; amber when the hub isn\'t the image\'s', async () => {
  const boxLine = await boxLineFn();
  const texts = [];
  const run = (image, list) => { const p = boxLine(image, list); if (p) texts.push(...[...p].map((x) => x.text)); return p; };
  let p = run(IMG, { hub: 1, kit: 'v0.52.0', image: true, instances: [] });
  assert.equal(lineText(p), 'Box v0.52.0 · hub v0.52.0 · Claude Code 2.1.310 · claude-swap 0.4.1 · gh 2.83.0 · ttyd 1.7.7 · mise 2025.11.3 · uv 0.9.9');
  assert.deepEqual(amberOf(p), [], 'the image\'s own hub, at its release: nothing amber');
  // a project's kit holds the port: amber, whatever its release (even the image's)
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: 'v0.50.4', instances: [] })), ['hub served by a project\'s kit, v0.50.4']);
  assert.deepEqual(amberOf(run(IMG, { hub: 1, instances: [] })), ['hub served by a project\'s kit, ?']);
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: null, instances: [] })), ['hub served by a project\'s kit, ?']);
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: 'v0.52.0', instances: [] })), ['hub served by a project\'s kit, v0.52.0']);
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: 'v0.52.0', image: 'yes', instances: [] })), ['hub served by a project\'s kit, v0.52.0'], 'only image: true is the image\'s');
  // the image's hub, at another release than the box
  p = run({ ...IMG, release: 'v0.53.0' }, { hub: 1, kit: 'v0.52.0', image: true, instances: [] });
  assert.deepEqual(amberOf(p), ['hub v0.52.0, box v0.53.0']);
  assert.ok(lineText(p).startsWith('Box v0.53.0 · hub v0.52.0, box v0.53.0 · Claude Code 2.1.310'), lineText(p));
  // no hub: the gateway's fallback, or nothing readable at all
  assert.deepEqual(amberOf(run(IMG, { hub: 1, instances: [], down: true })), ['hub not answering']);
  assert.deepEqual(amberOf(run(IMG, null)), ['hub not answering']);
  assert.deepEqual(amberOf(run(IMG, 'nope')), ['hub not answering']);
  // something that isn't a hub on its port
  assert.deepEqual(amberOf(run(IMG, { hub: 2, instances: [] })), ['hub port held by something that isn\'t a hub']);
  assert.deepEqual(amberOf(run(IMG, { instances: [] })), ['hub port held by something that isn\'t a hub']);
  // a kit that isn't a plain version is never shown, nor compared
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: '\u001b[31mx', image: true, instances: [] })), ['hub ?, box v0.52.0']);
  assert.deepEqual(amberOf(run(IMG, { hub: 1, kit: 'v'.repeat(10240), image: true, instances: [] })), ['hub ?, box v0.52.0']);
  // nothing at all without a readable image: a laptop (no box.json), an older image, a bad answer
  for (const image of [null, undefined, 'v1', 7, [], { release: '<b>', tools: {} }, { tools: {} }, { release: 'v'.repeat(65) }]) assert.equal(boxLine(image, { hub: 1, kit: 'v1', image: true }), null, JSON.stringify(image));
  // tools: in order, plain versions only
  assert.deepEqual(toolsOf(run({ release: 'v1.0.0', tools: { gh: '2', 'x y': '1', uv: '<i>', mise: 3, ttyd: 'a'.repeat(65) } }, { hub: 1, kit: 'v1.0.0', image: true })), ['gh 2']);
  assert.deepEqual([...run({ release: 'v1.0.0', tools: 'gh=2' }, { hub: 1, kit: 'v1.0.0', image: true })].length, 2, 'tools not an object: just the box and the hub');
  assert.deepEqual([...run({ release: 'v1.0.0' }, { hub: 1, kit: 'v1.0.0', image: true })].length, 2);
  // plain words and versions (R2): no markup, no links
  assert.ok(texts.length > 20);
  for (const s of texts) { assert.equal(typeof s, 'string'); assert.match(s, /^[\w .,'+?-]+$/, s); assert.ok(!s.includes('http') && !s.includes('<'), s); }
});

test('Settings draws the box line from box.json and the latest list; the Overview draws none', () => {
  const html = hubHtml();
  const body = srcBody;
  // kit-1012: the port reads the shell's box and list through hubShellState (hs), as kit-1009 ruled (m-20261129-120737016)
  assert.match(body('function paintSettings('), /boxLine\(hs\.box\?\.image \?\? null, hs\.hubSeen\)/, 'Settings draws it');
  assert.doesNotMatch(body('function paintSettings('), /innerHTML/, 'no markup from the line');
  assert.doesNotMatch(body('function paintOverview('), /boxLine/, 'the Overview shows no box line (owner, thread t-20261115-204523188-owner)');
  // kit-1012: findBox reads box.json through boxFrom (lib/hub-shell-box.ts), which keeps the image
  assert.match(body('async function findBox('), /\bboxFrom\(/, 'findBox reads box.json through boxFrom');
  assert.match(body('function boxFrom('), /image: j\.image/, 'findBox keeps the image');
  const draw = body('async function draw(');
  assert.match(draw, /hubSeen = data;/, 'draw keeps the list it read');
  assert.match(draw, /if \(!data \|\| typeof data !== 'object'\) throw/, 'JSON that is no list (null, a number) is none');
  assert.doesNotMatch(html, /\.ov-box/, 'nor its styles');
  assert.ok(html.includes("This browser can't notify from this page"), 'the row says why when the browser cannot notify');
});

test("the box's alert: once, from any project's box_alert; a project's alert less the box's folded at its end", async () => {
  const html = hubHtml();
  assert.match(html, /\n  BOXMEM: \{ now: null as string \| null, was: null as string \| null \},\n/, 'what the box text was, kept beside them');
  const ctx = { items: new Map(), BOXMEM: { now: null, was: null } };
  const L = await LIB('hub-overview-alerts');
  ctx.api = { boxAlertNow: () => L.boxAlertNow(ctx.items, ctx.BOXMEM), ownAlert: (x) => L.ownAlert(x, ctx.items, ctx.BOXMEM) };
  const { boxAlertNow, ownAlert } = ctx.api;
  assert.equal(boxAlertNow(), null);
  assert.equal(ownAlert({ alert: 'at a usage limit' }), 'at a usage limit');
  assert.equal(ownAlert({}), null);
  ctx.items.set('/a', { x: { box_alert: ' disk · full ' } });
  ctx.items.set('/b', { x: {} });
  assert.equal(boxAlertNow(), 'disk · full', "any project's box_alert");
  assert.equal(ownAlert({ alert: 'disk · full', box_alert: 'disk · full' }), null, 'only the box\'s: no "!" on the project\'s tab');
  assert.equal(ownAlert({ alert: 'at a usage limit · disk · full', box_alert: 'disk · full' }), 'at a usage limit', 'a box alert holding " · " comes off whole');
  assert.equal(ownAlert({ alert: 'at a usage limit · disk · full' }), 'at a usage limit', 'an older kit without box_alert: the box text another project carries');
  assert.equal(ownAlert({ alert: 'disk · full is not mine' }), 'disk · full is not mine', 'only a trailing copy');
  // cleared (or changed): this kit drops box_alert a refresh before an older kit drops its folded copy
  ctx.items.set('/b', { x: { alert: 'disk · full' } });
  ctx.items.set('/c', { x: { alert: 'at a usage limit · disk · full' } });
  ctx.items.set('/a', { x: {} });
  assert.equal(boxAlertNow(), null, 'cleared');
  assert.equal(ownAlert(ctx.items.get('/b').x), null, "an older kit's lagging copy is still the box's: no \"!\" on its tab");
  assert.equal(ownAlert(ctx.items.get('/c').x), 'at a usage limit', 'and its own part stays');
  ctx.items.set('/a', { x: { box_alert: 'memory high', alert: 'memory high' } });
  assert.equal(boxAlertNow(), 'memory high', 'changed');
  assert.equal(ownAlert(ctx.items.get('/b').x), null, 'the old text, still lagging, comes off too');
  ctx.items.set('/b', { x: {} });
  ctx.items.set('/c', { x: { alert: 'at a usage limit' } });
  ctx.items.set('/a', { x: {} });
  boxAlertNow();
  assert.equal(ctx.BOXMEM.was, null, 'once no tab folds the old text, it is forgotten');
  ctx.items.set('/b', { x: { alert: 'disk · full' } });
  assert.equal(ownAlert(ctx.items.get('/b').x), 'disk · full', 'so the same text raised later on older kits alone shows on their tabs again');
  // where they are used: the Overview tab and the line under its header, and each tab and card's own
  const body = srcBody;
  assert.match(body('async function draw('), /boxAlertNow\(\)/);
  assert.match(body('function paintOvTab('), /boxAlertNow\(\)/);
  assert.match(body('function paintTab('), /ownAlert\(x\)/);
  assert.match(body('function overviewCard('), /ownAlert\(x\)/);
  assert.doesNotMatch(body('function paintTab('), /x\.alert/, 'a tab never shows the raw alert');
});

// ----- the Overview's rules: a pure block of hub.html (kit-94), run here in vm -------------------
// The tab counts, the partly-held pill, the machine switch's mode and the addresses a view keeps.
// They read T_UNSAFE and tLine, two one-line definitions of the page, which the loader takes too.
async function overviewRules() {
  // the rules module's copy of T_UNSAFE and tLine is the alerts module's text (ruling m-20261129-043157380)
  const lib = (m) => fs.readFileSync(path.join(SRC_DIR, 'lib', `${m}.ts`), 'utf8');
  const lineOf = (src, start) => { const i = src.search(new RegExp(`^(export )?${start}`, 'm')); assert.ok(i >= 0, start); return src.slice(i, src.indexOf('\n', i)).replace(/^export /, ''); };
  for (const start of ['const T_UNSAFE = ', 'const tLine = ']) assert.equal(lineOf(lib('hub-overview-rules'), start), lineOf(lib('hub-overview-alerts'), start), `rules' ${start}is alerts'`);
  const { tabCounts, heldPill, machineMode, hubKey } = await LIB('hub-overview-rules');
  return { tabCounts, heldPill, machineMode, hubKey };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('the Overview\'s rules: tab counts', async () => {
  const { tabCounts } = await overviewRules();
  assert.deepEqual(plain(tabCounts(3, { you: 1, waiting: 1, ready: 1 })), { q: 3, th: { n: 2, tone: 'ok', title: '1 ready to accept, 1 your move' } });
  assert.deepEqual(plain(tabCounts(0, { you: 0, waiting: 0, ready: 2 })), { q: 0, th: { n: 2, tone: 'ok', title: '2 ready to accept' } });
  assert.deepEqual(plain(tabCounts(0, { you: 2, waiting: 0, ready: 0 }).th), { n: 2, tone: 'you', title: '2 your move' });
  assert.deepEqual(plain(tabCounts(0, { you: 0, waiting: 2, ready: 0 }).th), { n: 2, tone: 'wait', title: 'all waiting on the supervisor' });
  assert.deepEqual(plain(tabCounts(0, { you: 1, waiting: 2, ready: 0 }).th), { n: 1, tone: 'you', title: '1 your move' }, 'your move before waiting');
  assert.deepEqual(plain(tabCounts(0, { you: 0, waiting: 0, ready: 0 })), { q: 0, th: null });
  assert.deepEqual(plain(tabCounts(1, null)), { q: 1, th: null }, 'an older kit: questions only');
  assert.deepEqual(plain(tabCounts('x', { you: -1 })), { q: 0, th: null });
  assert.deepEqual(plain(tabCounts(2.5, { you: 1.5, waiting: '3', ready: null })), { q: 0, th: null }, 'only whole numbers count');
});

test('the Overview\'s rules: the partly-held pill', async () => {
  const { heldPill } = await overviewRules();
  let p = plain(heldPill({ mode: 'run', goals: { run: 2, drain: 0, park: 9 } }));
  assert.deepEqual(p, { word: 'Partly parked', running: 2, total: 11, text: 'Partly parked · 2 of 11 goals running', title: '9 parked, 0 draining' });
  assert.equal(heldPill({ goals: { run: 0, drain: 3, park: 8 } }).text, 'Partly parked · 0 of 11 goals running', 'every goal held, split between parked and draining');
  assert.equal(heldPill({ goals: { run: 5, drain: 1, park: 0 } }).word, 'Partly draining');
  for (const f of [{ goals: { run: 11, drain: 0, park: 0 } }, { goals: { run: 0, drain: 0, park: 4 } }, { goals: { run: 0, drain: 4, park: 0 } }, { goals: { run: 0, drain: 0, park: 0 } }, { goals: { run: -1, drain: 2, park: 2 } }, { goals: { run: '2', drain: 0, park: 9 } }, { goals: { run: 1.5, drain: 0, park: 9 } }, { goals: null }, { mode: 'run' }, null, undefined, 'park']) assert.equal(heldPill(f), null, JSON.stringify(f));
  // the held goals, named: each its title and why (its mode without a why), as plain lines
  p = heldPill({ goals: { run: 2, drain: 1, park: 1, held: [{ title: 'Recurring checks', mode: 'park', why: 'waits on your approval' }, { title: 'Sense', mode: 'drain' }, { mode: 'park' }, 'x'] } });
  assert.equal(p.title, 'Recurring checks: waits on your approval\nSense: drain');
  const many = Array.from({ length: 25 }, (_, i) => ({ title: `g${i}`, mode: 'park', why: 'later' }));
  assert.equal(heldPill({ goals: { run: 1, drain: 0, park: 25, held: many } }).title.split('\n').length, 20, 'at most 20');
  assert.equal(heldPill({ goals: { run: 1, drain: 0, park: 1, held: [{ title: 'a‮b', mode: 'park', why: 'c\nd' }] } }).title, 'a b: c d', 'what a reader\'s eye acts on goes, as tLine does');
  assert.equal(heldPill({ goals: { run: 1, drain: 0, park: 1, held: 'nope' } }).title, '1 parked, 0 draining', 'held not a list: the counts');
  assert.equal(heldPill({ goals: { run: 1, drain: 0, park: 1, held: [{ title: 'Quiet', mode: 7 }] } }).title, 'Quiet: held', 'no why and no mode: held');
});

test('the Overview\'s rules: the machine switch\'s mode', async () => {
  const { machineMode } = await overviewRules();
  assert.deepEqual(plain(machineMode(['run', 'run'])), { mode: 'run', counts: { running: 2, draining: 0, parked: 0 } });
  assert.deepEqual(plain(machineMode(['park', 'park'])), { mode: 'park', counts: { running: 0, draining: 0, parked: 2 } });
  assert.deepEqual(plain(machineMode(['run', 'park', 'drain'])), { mode: 'mixed', counts: { running: 1, draining: 1, parked: 1 } });
  assert.deepEqual(plain(machineMode([])), { mode: null, counts: { running: 0, draining: 0, parked: 0 } });
  assert.deepEqual(plain(machineMode(['run', 'nope', null])), { mode: 'run', counts: { running: 1, draining: 0, parked: 0 } }, 'what is no mode is not counted');
});

test('the Overview\'s rules: addresses a view never loses', async () => {
  const { hubKey } = await overviewRules();
  assert.equal(hubKey('alpha', false, 'abc123'), 'alpha');
  assert.equal(hubKey('alpha', true, 'abc123'), 'alpha-abc123', 'two of one name');
  for (const v of ['settings', 'overview', 'terminal']) assert.equal(hubKey(v, false, 'abc123'), `${v}-abc123`, v);
  assert.match(hubHtml(), /return _?hubKey\(it\.x\.name, twins, hex6\.get\(it\.x\.root\)\);/, 'keyOf uses it');
});

// ----- org-access A14's list of the hub's writes, read from the port's sources (no Chrome) ---------
test('org-access A14: the hub stops and greys exactly spec §3\'s writes (one list, twice)', () => {
  const src = hubHtml();
  const js = /^const HUB_WRITES = ("[^\n]*");$/m.exec(src);
  const css = /^  body\.view-only :is\(([^\n]*)\) \{ opacity: \.45; cursor: not-allowed; \}$/m.exec(src);
  assert.ok(js && css, 'both lists found');
  const want = ['.fleet-switch [data-fleet]', '[data-tl-send]', '#tl-c-text', '[data-cb-clip]', '[data-tl-start]', '[data-tl-end]', '[data-tl-reopen]', '#view-notify'];
  assert.deepEqual(JSON.parse(js[1]).split(', '), want);
  assert.deepEqual(css[1].split(', '), want);
  // and the listener hears the keyboard
  assert.match(src, /for \(const type of \['click', 'submit', 'keydown'\]\) window\.addEventListener\(type, viewStop, true\);/);
});

// ----- the hub on its own (devteam.mjs hub), as the box's boot starts it from the image's kit ----
// The image's kit, laid out as the box has it at /opt/devteam/kit: a copy in a folder that is no git
// repo, so the hub's checkout is its cwd, exactly as there. A box's ENV reaches every process on it,
// these tests included: each hub and dashboard here gets the three variables only where it means to.
const BOX_VARS = ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS'];
function imageKit(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-image-kit-'));
  defer(t, () => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  fs.cpSync(kit, d, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  return path.join(d, 'scripts', 'devteam.mjs');
}
// A machine of its own: a home, a folder to run in, and the env (hub port as given).
function hubMachine(t, name, hubPort, extra = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-${name}-`));
  defer(t, () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(base, 'home');
  const cwd = path.join(base, 'cwd');
  fs.mkdirSync(home);
  fs.mkdirSync(cwd);
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(hubPort), DEVTEAM_PORT_BASE: String(PORTS + 41), DEVTEAM_HUB_RETRY_MS: '200', CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of [...BOX_VARS, 'DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'TMUX', 'TMUX_PANE']) delete env[k];
  Object.assign(env, extra);
  return { base, home, cwd, env, log: path.join(home, '.devteam', `hub-${hubPort}.log`) };
}
// `devteam.mjs hub`, in a process group of its own, ended (and waited for) after the test.
function startHubCmd(t, script, cwd, env, args = []) {
  const p = spawn(process.execPath, [script, 'hub', ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let o = '';
  p.stdout.on('data', (b) => { o += b; });
  p.stderr.on('data', (b) => { o += b; });
  const alive = () => p.exitCode === null && p.signalCode === null;
  defer(t, () => (alive() ? new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }) : undefined));
  return { p, alive, out: () => o };
}
const hubList = async (port) => { try { const r = await fetch(`http://127.0.0.1:${port}/instances.json`); return r.status === 200 ? await r.json() : null; } catch { return null; } };
const readOr = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('hub --release, from a folder that is no repo: the list with the image\'s release, and nothing written there', { timeout: 240000 }, async (t) => {
  const HUB = PORTS + 40;
  const M = hubMachine(t, 'hub-alone', HUB);
  const h = startHubCmd(t, imageKit(t), M.cwd, M.env, ['--release', 'v9.9.9']);
  await until(async () => (await hubList(HUB))?.kit === 'v9.9.9', `the image's hub (${h.out()})`);
  const A = bareProject(M.base, 'alpha');
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: A });
  const d = startDashboard(A, M.env);
  defer(t, () => d.stop());
  const list = await until(async () => { const l = await hubList(HUB); return l?.instances?.some((x) => x.root === fs.realpathSync(A)) ? l : null; }, 'alpha listed by the image\'s hub');
  assert.deepEqual([list.hub, list.kit, list.image], [1, 'v9.9.9', true]);
  assert.ok(h.alive(), 'still serving');
  assert.equal(fs.existsSync(path.join(M.cwd, 'docs')), false, 'nothing written under its cwd, no docs/devteam/run');
  assert.deepEqual(fs.readdirSync(M.cwd), []);
});

test('hub without --release names no release, whatever DEVTEAM_KIT_RELEASE says; a bad --release serves anyway', { timeout: 120000 }, async (t) => {
  const script = imageKit(t);
  for (const [port, args] of [[PORTS + 36, []], [PORTS + 37, ['--release', '']], [PORTS + 38, ['--release', 'nope']]]) {
    const M = hubMachine(t, 'hub-norel', port, { DEVTEAM_KIT_RELEASE: 'v9.9.9' });
    const h = startHubCmd(t, script, M.cwd, M.env, args);
    const list = await until(() => hubList(port), `the hub on ${port} (${args.join(' ')})`);
    assert.equal(list.hub, 1);
    assert.equal(list.kit, null, `kit null for ${JSON.stringify(args)}`);
    assert.equal('image' in list, false, `no image field for ${JSON.stringify(args)}`);
    await pause(1000);
    assert.ok(h.alive(), `still up a second later (${JSON.stringify(args)}): ${h.out()}`);
  }
});

test('a dashboard\'s hub names its project\'s kit and no image, whatever DEVTEAM_KIT_RELEASE says', { timeout: 240000 }, async (t) => {
  const HUB = PORTS + 39;
  const M = hubMachine(t, 'hub-dash-kit', HUB, { DEVTEAM_KIT_RELEASE: 'v9.9.9' });
  const A = bareProject(M.base, 'alpha');
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: A });
  const d = startDashboard(A, M.env);
  defer(t, () => d.stop());
  const list = await until(() => hubList(HUB), "the dashboard's hub");
  const hello = json(spawnSync(process.execPath, [path.join(A, 'docs/devteam/scripts/devteam.mjs'), 'hello', '--json'], { cwd: A, env: M.env, encoding: 'utf8' }).stdout);
  assert.equal(typeof list.kit, 'string');
  assert.equal(list.kit, hello.kit);
  assert.notEqual(list.kit, 'v9.9.9');
  assert.equal('image' in list, false);
});

test('the hub waits out another hub and a non-hub, logging the non-hub once, and takes the port', { timeout: 120000 }, async (t) => {
  const script = imageKit(t);
  const holder = (port, body) => new Promise((r) => { const s = http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(body); }); defer(t, () => s.listening && new Promise((c) => s.close(c))); s.listen(port, '127.0.0.1', () => r(s)); });
  // another hub holds it: the image's hub stays up, retrying, and takes it when that one goes
  const A = PORTS + 30;
  const M1 = hubMachine(t, 'hub-wait', A);
  let s = await holder(A, JSON.stringify({ hub: 1, instances: [] }));
  const h1 = startHubCmd(t, script, M1.cwd, M1.env, ['--release', 'v9.9.9']);
  await pause(1500);
  assert.ok(h1.alive(), `still up behind another hub: ${h1.out()}`);
  assert.equal((await hubList(A)).kit, undefined, 'the holder answers, not the image\'s hub');
  await new Promise((r) => s.close(r));
  await until(async () => (await hubList(A))?.kit === 'v9.9.9', 'the image\'s hub on the port it waited for');
  // something that isn't a hub: said once, however many retries, and the port taken once it frees
  const B = PORTS + 31;
  const M2 = hubMachine(t, 'hub-wait-other', B);
  s = await holder(B, 'ok');
  const h2 = startHubCmd(t, script, M2.cwd, M2.env, ['--release', 'v9.9.9']);
  await until(() => readOr(M2.log).includes("isn't a devteam hub"), `the non-hub logged (${h2.out()})`);
  await pause(2000);
  assert.ok(h2.alive(), `still up behind a non-hub: ${h2.out()}`);
  assert.equal(readOr(M2.log).split('\n').filter((l) => l.includes("isn't a devteam hub")).length, 1, 'once, not at every retry');
  await new Promise((r) => s.close(r));
  await until(async () => (await hubList(B))?.kit === 'v9.9.9', 'the image\'s hub once the non-hub went');
});

test('the hub\'s log stays under 1 MB and records a SIGTERM', { timeout: 120000 }, async (t) => {
  const HUB = PORTS + 32;
  const M = hubMachine(t, 'hub-log', HUB);
  fs.mkdirSync(path.dirname(M.log), { recursive: true });
  fs.writeFileSync(M.log, 'x'.repeat(1048570));
  const h = startHubCmd(t, imageKit(t), M.cwd, M.env, ['--release', 'v9.9.9']);
  await until(() => readOr(M.log).includes('hub on http://'), `the hub's start line (${h.out()})`);
  assert.equal(fs.statSync(`${M.log}.1`).size, 1048570, 'the full log moved aside');
  assert.ok(fs.statSync(M.log).size <= 1048576);
  process.kill(h.p.pid, 'SIGTERM');
  await until(() => readOr(M.log).includes('stopped by SIGTERM'), 'the signal logged');
  assert.ok(fs.statSync(M.log).size <= 1048576);
});

test('a dashboard leaves the hub to the image only when DEVTEAM_IMAGE_HUB names its own hub port', { timeout: 480000 }, async (t) => {
  const left = (port) => `hub: left to the image (DEVTEAM_IMAGE_HUB=${port})`;
  const listens = (port) => new Promise((r) => { const c = net.connect({ port, host: '127.0.0.1' }); c.once('connect', () => { c.destroy(); r(true); }); c.once('error', () => r(false)); });
  // the box's own case, the image naming this dashboard's hub port: the port left alone, and said once
  const run = async (hubPort, value) => {
    const M = hubMachine(t, 'hub-image', hubPort, value === undefined ? {} : { DEVTEAM_IMAGE_HUB: value });
    const A = bareProject(M.base, 'alpha');
    execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: A });
    const d = startDashboard(A, M.env);
    defer(t, () => d.stop());
    try {
      await until(() => /dashboard on http/.test(d.out()), 'the dashboard');
      return { d, logOf: () => readOr(path.join(A, 'docs/devteam/run/dashboard.log')) };
    } catch (e) { await d.stop(); throw e; }
  };
  const a = await run(PORTS + 26, String(PORTS + 26));
  try {
    await until(() => a.logOf().includes(left(PORTS + 26)), 'the line saying so');
    await pause(1000);
    assert.equal(await listens(PORTS + 26), false, 'nothing listens on the hub port');
    assert.equal(a.logOf().split('\n').filter((l) => l.endsWith(left(PORTS + 26))).length, 1, 'said exactly once');
  } finally { await a.d.stop(); }
  // unset, the real box's 4320 while this hub is a fixture's, or a number that isn't a plain port
  for (const [port, value] of [[PORTS + 27, undefined], [PORTS + 28, '4320'], [PORTS + 29, `0x${(PORTS + 29).toString(16)}`]]) {
    const r = await run(port, value);
    try {
      await until(async () => (await hubList(port))?.hub === 1, `its hub on ${port} (DEVTEAM_IMAGE_HUB=${value})`);
      assert.doesNotMatch(r.logOf(), /left to the image/, `served as before with DEVTEAM_IMAGE_HUB=${value}`);
    } finally { await r.d.stop(); }
  }
});

test('a non-hub that answers slowly now and then is still logged once', { timeout: 120000 }, async (t) => {
  const HUB = PORTS + 33;
  const M = hubMachine(t, 'hub-slow-other', HUB);
  // every other answer comes after the hub's 2 s patience: other, unsure, other, …
  let n = 0;
  const s = http.createServer((q, res) => { const slow = n++ % 2 === 1; setTimeout(() => { if (!res.destroyed) res.end('ok'); }, slow ? 2500 : 0); });
  await new Promise((r) => s.listen(HUB, '127.0.0.1', r));
  defer(t, () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }));
  const h = startHubCmd(t, imageKit(t), M.cwd, M.env, ['--release', 'v9.9.9']);
  await until(() => n >= 6, `six asks of the holder (${h.out()})`);
  assert.ok(h.alive());
  assert.equal(readOr(M.log).split('\n').filter((l) => l.includes("isn't a devteam hub")).length, 1, 'once, whatever answered slowly in between');
});

// The hub is the machine's, like machine and operator-thread: a session's DEVTEAM_RUN in its env (a
// worker starting it by hand, say) is never refused there, and nothing is written into that run folder.
test('the hub runs with another home\'s DEVTEAM_RUN in its env, and writes nothing there', { timeout: 120000 }, async (t) => {
  const HUB = PORTS + 34;
  const elsewhere = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-other-home-')), 'docs', 'devteam', 'run');
  fs.mkdirSync(elsewhere, { recursive: true });
  defer(t, () => fs.rmSync(path.dirname(path.dirname(path.dirname(elsewhere))), { recursive: true, force: true }));
  const M = hubMachine(t, 'hub-run', HUB, { DEVTEAM_RUN: elsewhere });
  const h = startHubCmd(t, imageKit(t), M.cwd, M.env, ['--release', 'v9.9.9']);
  await until(async () => (await hubList(HUB))?.kit === 'v9.9.9' || !h.alive(), 'the hub, or its exit');
  assert.ok(h.alive(), `the hub was refused: ${h.out()}`);
  assert.deepEqual(fs.readdirSync(elsewhere), [], 'nothing in that run folder');
});

// A dashboard run against a project by a kit that isn't that project's own checkout (the image's, or
// another copy) never names the project's release as the hub's.
test('a dashboard\'s hub run by a kit outside its project names no release', { timeout: 240000 }, async (t) => {
  const HUB = PORTS + 35;
  const M = hubMachine(t, 'hub-dash-foreign', HUB);
  const A = bareProject(M.base, 'alpha');
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm init'], { cwd: A });
  const p = spawn(process.execPath, [imageKit(t), 'dashboard'], { cwd: A, env: M.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let o = '';
  p.stdout.on('data', (b) => { o += b; });
  p.stderr.on('data', (b) => { o += b; });
  defer(t, () => (p.exitCode === null && p.signalCode === null ? new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }) : undefined));
  const list = await until(() => hubList(HUB), `the foreign kit's dashboard hub (${o})`);
  assert.equal(list.kit, null);
  assert.equal('image' in list, false);
});

// box-status's box line: machine status, right after the hub line, names what the box's image is
// (its ENV), and nothing on a machine without it.
test('machine status prints the box line after the hub line, only with the image ENV', { timeout: 120000 }, async (t) => {
  const M = hubMachine(t, 'box-line', PORTS + 96);
  const empty = fs.mkdtempSync(path.join(M.base, 'no-repos-'));
  const script = path.join(kit, 'scripts', 'devteam.mjs');
  const repo = path.resolve(kit, '..', '..');
  const before = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' });
  const status = (vars) => {
    const r = spawnSync(process.execPath, [script, 'machine', 'status', '--in', empty], { cwd: M.cwd, env: { ...M.env, ...vars }, encoding: 'utf8', timeout: 60000 });
    const lines = r.stdout.split('\n');
    const hub = lines.findIndex((l) => l.startsWith('machine: hub '));
    assert.ok(hub >= 0, `a hub line: ${r.stdout}${r.stderr}`);
    return { next: lines[hub + 1], box: lines.filter((l) => l.startsWith('machine: box')) };
  };
  let s = status({ DEVTEAM_KIT_RELEASE: 'v9.9.9', DEVTEAM_BOX_TOOLS: 'claude-code=2.1.310 gh=2.83.0' });
  assert.equal(s.next, 'machine: box v9.9.9: claude-code 2.1.310, gh 2.83.0', 'right after the hub line, in the ENV\'s order');
  assert.equal(s.box.length, 1);
  assert.deepEqual(status({}).box, [], 'no image ENV: no box line');
  assert.deepEqual(status({ DEVTEAM_KIT_RELEASE: ' ', DEVTEAM_BOX_TOOLS: '' }).box, [], 'spaces only are unset');
  assert.equal(status({ DEVTEAM_KIT_RELEASE: '\u001b[31mx', DEVTEAM_BOX_TOOLS: 'gh=2.83.0 uv=\u001b[0m \u001b[1m=1 gh=9' }).next, 'machine: box ?: gh 2.83.0', 'only plain values reach the terminal');
  assert.equal(status({ DEVTEAM_KIT_RELEASE: 'v1.0.0' }).next, 'machine: box v1.0.0', 'no tools named');
  assert.equal(status({ DEVTEAM_BOX_TOOLS: 'gh=2.83.0\t uv=0.9.9' }).next, 'machine: box ?: gh 2.83.0, uv 0.9.9', 'tools with no release; any spaces between pairs');
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }), before, 'no file added');
});
