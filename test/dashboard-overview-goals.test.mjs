// The dashboard's Overview and Goals (kit-90): goalBlock and heartbeatDays, run alone in vm; then the
// pages in real headless Chrome over a real dashboard on a fixture project seeded with the kit's own
// commands (skipped where Chrome can't run).
//
// Ported to the apps (kit-992): "the page" is now apps/dashboard. The goal-block block runs as the
// apps/dashboard/lib-dist/lib/goals-block.js module (src/lib/goals-block.ts), the hello-pulse block as
// lib-dist/lib/overview-hello.js (wired by wireHello with the globals the vm context held, a fresh module per
// context) and the score-of block as lib-dist/lib/overview-score.js, each imported in place of slicing
// index.html. Every other case is as before: the Chrome cases drive the page, and the shell blocks' case reads
// the dashboard's blocks where index.html's moved, in the app's sources (kit-1007), and the hub's imports of them (kit-1012).
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, bareProject } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { DATA_PATCH, XSS_MEASURE, checkSeeded, goalsFixture, openOn, pulseFixture, upkeepDaysFixture } from './lib/dashboard-overview-goals-fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// the index half of the shell blocks' case (kit-1007): index.html's two blocks are the dashboard app's, in its
// sources (dashboard-shell@2: src/shared/layout/layout.css and src/shared/shell/shell.ts), read in that case's body
const APP_SRC = path.join(here, '..', 'apps', 'dashboard', 'src');
const BLOCK_AT = { 'devteam-layout': ['shared', 'layout', 'layout.css'], 'devteam-shell-js': ['shared', 'shell', 'shell.ts'] };
const LIB = path.join(here, '..', 'apps', 'dashboard', 'lib-dist', 'lib');
const GOALS_BLOCK = path.join(LIB, 'goals-block.js'), HELLO = path.join(LIB, 'overview-hello.js'), SCORE = path.join(LIB, 'overview-score.js');
// with no lib-dist/ build, the module cases skip locally; under CI the file fails
const UNBUILT = [GOALS_BLOCK, HELLO, SCORE].every((f) => fs.existsSync(f)) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT && !o.skip ? { ...o, skip: UNBUILT } : o, fn); };
// a fresh overview-hello module per context, as each vm context had its own HELLO, HELLO_SEQ and OV_MOSAIC: a
// query makes a new module record
let inst = 0;
const HELLO_POOL = UNBUILT ? [] : await Promise.all(Array.from({ length: 8 }, () => import(`${pathToFileURL(HELLO).href}?i=${inst++}`)));
const block = (src, name) => {
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`);
  assert.ok(a >= 0 && b > a, `the ${name} block is in the page`);
  assert.equal(src.indexOf(`/* ${name} start */`, a + 1), -1, `one ${name} block`);
  return src.slice(a, b + `/* ${name} end */`.length);
};

test('goalBlock: full, partial and null', async () => {
  // the block alone, with no page globals: its module, which imports nothing
  const ctx = await import(pathToFileURL(GOALS_BLOCK).href);
  const goalBlock = (g, d) => ctx.goalBlock(JSON.parse(JSON.stringify(g)), JSON.parse(JSON.stringify(d)));
  const G = { id: 'g1', status: 'ready' };
  const mk = (over = {}) => {
    const d = {
      ooda: { roadmap: { goals: [{ id: 'g1', features: ['f1'] }, { id: 'g2', features: ['f2'] }], features: { f1: {}, f2: {} } } },
      tickets: [{ id: 'a', feature: 'f1', stage: 'building' }, { id: 'b', feature: 'f1', stage: 'building' }],
      questions: [], planners: [],
    };
    return { ...d, ...over };
  };
  const tk = (d, id, o) => { Object.assign(d.tickets.find((t) => t.id === id), o); return d; };
  const q1 = { id: 'q-1', status: 'open' };
  let d = mk({ questions: [q1] }); tk(d, 'a', { held_by: 'q-1' }); tk(d, 'b', { phase: 'blocked' });
  assert.equal(goalBlock(G, d), 'full');
  d = mk({ questions: [{ id: 'q-2', status: 'open', default: 'x' }] }); tk(d, 'a', { held_by: 'q-2' });
  assert.equal(goalBlock(G, d), null);
  d = mk({ questions: [q1] }); tk(d, 'a', { held_by: 'q-1' }); tk(d, 'b', { depends_on: ['a'] });
  assert.equal(goalBlock(G, d), 'full');
  d = mk(); tk(d, 'a', { held: { reason: 'x' } });
  assert.equal(goalBlock(G, d), 'partial');
  d = mk({ questions: [{ id: 'q-3', status: 'open', blocks: ['b'] }] }); tk(d, 'a', { stage: 'merged' });
  assert.equal(goalBlock(G, d), 'full');
  const P = { goals: ['g1'], waiting: { kind: 'prompt' } };
  d = mk({ tickets: [], planners: [P] });
  assert.equal(goalBlock(G, d), 'full');
  d = mk({ tickets: [{ id: 'm', feature: 'f1', stage: 'building' }], planners: [P] });
  assert.equal(goalBlock(G, d), 'partial');
  assert.equal(goalBlock(G, mk()), null);
  assert.equal(goalBlock(G, mk({ tickets: [] })), null);
  d = mk({ questions: [q1] }); tk(d, 'a', { held_by: 'q-1' }); tk(d, 'b', { held_by: 'q-1' });
  assert.equal(goalBlock({ ...G, status: 'met' }, d), null);
  assert.equal(goalBlock({ ...G, status: 'abandoned' }, d), null);
  assert.equal(goalBlock({ ...G, hold_view: { mode: 'park' } }, d), null);
  d = mk({ tickets: [{ id: 'z', feature: 'f2', stage: 'building' }, { id: 'a', feature: 'f1', stage: 'building' }], questions: [{ id: 'q-4', status: 'open', blocks: ['z'] }] });
  assert.equal(goalBlock(G, d), null);
  d = mk({ tickets: [{ id: 'a', feature: 'f1', stage: 'building', held_by: 'q-1' }, { id: 'b', feature: 'f1', stage: 'building', depends_on: ['c'] }, { id: 'c', feature: 'f1', stage: 'building', depends_on: ['a'] }], questions: [q1] });
  assert.equal(goalBlock(G, d), 'full');
  d = mk({ questions: [{ id: 'q-5', status: 'open', default: 'y', blocks: ['a'] }] });
  assert.equal(goalBlock(G, d), null);
  d = mk({ tickets: [], planners: [{ goals: ['g1'], waiting: { kind: 'limit' } }] });
  assert.equal(goalBlock(G, d), null);
  // an open question with no default names a ticket by its ticket field
  d = mk({ questions: [{ id: 'q-6', status: 'open', ticket: 'a' }] }); tk(d, 'b', { depends_on: ['a'] });
  assert.equal(goalBlock(G, d), 'full');
  // a detail question (ask --detail) holds nothing up: its work ships with the recommendation
  d = mk({ questions: [{ id: 'q-8', status: 'open', ticket: 'a', detail: true }] }); tk(d, 'b', { depends_on: ['a'] });
  assert.equal(goalBlock(G, d), null);
  // a question that is not open holds nothing, by held_by or by blocks or ticket
  const ans = { id: 'q-7', status: 'answered', blocks: ['a', 'b'], ticket: 'a' };
  d = mk({ questions: [ans] }); tk(d, 'a', { held_by: 'q-7' });
  assert.equal(goalBlock(G, d), null);
  // merged, released and superseded tickets are done work, not stuck work
  for (const stage of ['released', 'superseded']) {
    d = mk({ questions: [q1] }); tk(d, 'a', { held_by: 'q-1' }); tk(d, 'b', { held_by: 'q-1', stage });
    assert.equal(goalBlock(G, d), 'full', stage);
    d = mk({ questions: [q1] }); tk(d, 'a', { stage }); tk(d, 'b', { held_by: 'q-1' });
    assert.equal(goalBlock(G, d), 'full', stage);
    d = mk({ questions: [q1] }); tk(d, 'a', { stage }); tk(d, 'b', { stage });
    assert.equal(goalBlock(G, d), null, stage);
  }
  // a stuck ticket that is done does not count, so a lone live one moving is not blocked
  d = mk({ questions: [q1] }); tk(d, 'a', { held_by: 'q-1', stage: 'released' });
  assert.equal(goalBlock(G, d), null);
});

// kit-84's upkeep_days as the shell's heartbeat takes them: { day, items: [words], failed }
test('heartbeatDays: kit-84\'s days in the heartbeat\'s shape', async () => {
  const ctx = await import(pathToFileURL(GOALS_BLOCK).href);
  const hd = (x) => JSON.parse(JSON.stringify(ctx.heartbeatDays(x)));
  assert.deepEqual(hd(upkeepDaysFixture(new Date('2026-11-17T12:00:00Z')).slice(-3)), [
    { day: '2026-11-15', items: [], failed: false },
    { day: '2026-11-16', items: ['ran the retro'], failed: true },
    { day: '2026-11-17', items: ['fixed CI on main', 'synced the kit'], failed: false },
  ]);
  assert.deepEqual(hd(upkeepDaysFixture(new Date('2026-11-17T12:00:00Z')))[5], { day: '2026-11-09', items: ['a chore', 'a retro', 'a kit sync', 'a CI fix', 'a trial'], failed: false });
  assert.deepEqual(hd([]), []);
  assert.deepEqual(hd(undefined), []);
});

// The hello-pulse block alone: helloLoad applies only the latest ask's answer and redraws Overview only
// when the answer changed; ovMosaic formats its days with one formatter and is kept while the activity
// and the day are the same.
const helloCtx = (globals = {}) => {
  const asks = [], draws = [];
  // the vm context's globals as the module's wire: its page state (DATA, and HELLO as overview's state), the
  // functions it calls, and the test's own Intl and Date
  const m = HELLO_POOL.shift(), st = { HELLO: null };
  m.wireHello({
    ...globals,
    shell: { DATA: {} }, overviewState: st, AbortSignal: { timeout: () => undefined }, esc: (x) => String(x),
    renderOverview: () => draws.push(1),
    // each ask waits until the test answers it: answer(i, body) or answer(i, null) for a failed ask
    fetch: () => new Promise((resolve, reject) => asks.push({ resolve, reject })),
  });
  const ctx = { helloLoad: m.helloLoad, hello: () => st.HELLO, ovMosaic: m.ovMosaic };
  const answer = async (i, body) => {
    if (body === null) asks[i].reject(new Error('down')); else asks[i].resolve({ ok: true, json: async () => body });
    for (let k = 0; k < 5; k++) await new Promise((r) => setImmediate(r));
  };
  return { ctx, asks, draws, answer, hello: () => JSON.parse(JSON.stringify(ctx.hello())) };
};

test('helloLoad: only the latest ask\'s answer is applied, and Overview redraws only on a change', async () => {
  const { ctx, asks, draws, answer, hello } = helloCtx();
  // two asks in flight; the later one answers first, then the earlier, slower one lands
  const a = ctx.helloLoad(), b = ctx.helloLoad();
  assert.equal(asks.length, 2);
  await answer(1, { name: 'new', pulse: { state: 'working' } });
  assert.deepEqual(hello(), { name: 'new', pulse: { state: 'working' } });
  assert.equal(draws.length, 1, 'the latest answer drew Overview');
  await answer(0, { name: 'old', pulse: { state: 'waiting' } });
  await Promise.all([a, b]);
  assert.deepEqual(hello(), { name: 'new', pulse: { state: 'working' } }, 'a slower, older answer does not overwrite the newer one');
  assert.equal(draws.length, 1, 'nor draws');
  // the same answer again: no redraw
  const c = ctx.helloLoad();
  await answer(2, { name: 'new', pulse: { state: 'working' } });
  await c;
  assert.equal(draws.length, 1, 'an unchanged answer does not redraw Overview');
  // a changed answer redraws; a failed ask leaves none, and redraws once
  const d = ctx.helloLoad();
  await answer(3, { name: 'new', pulse: { state: 'waiting' } });
  await d;
  assert.equal(draws.length, 2, 'a changed answer redraws Overview');
  const e = ctx.helloLoad();
  await answer(4, null);
  await e;
  assert.equal(ctx.hello(), null, 'a failed ask leaves none');
  assert.equal(draws.length, 3, 'which is a change');
  const f = ctx.helloLoad();
  await answer(5, null);
  await f;
  assert.equal(draws.length, 3, 'and failing again is not');
});

test('ovMosaic: one day formatter, and the same mosaic while the activity and the day are unchanged', () => {
  // count the formatters the page makes and the days they format, and set the clock
  let made = 0, formatted = 0, now = Date.parse('2026-11-17T12:00:00Z');
  const RealDTF = Intl.DateTimeFormat;
  const { ctx } = helloCtx({
    Intl: { DateTimeFormat: function (...a) { made++; const f = new RealDTF(...a); return { format: (d) => { formatted++; return f.format(d); } }; } },
    Date: class extends Date { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } },
  });
  const act = Array.from({ length: 84 }, (_, i) => (i * 7) % 5);
  const m1 = ctx.ovMosaic(act);
  assert.equal((m1.match(/<i/g) || []).length, 84, '84 cells');
  assert.match(m1, /title="Nov 17: \d+ commits?"/, 'today last, by the shared formatter');
  assert.ok(made <= 1, `one formatter at most: ${made}`);
  assert.equal(formatted, 84, 'a day formatted per cell');
  assert.equal(ctx.ovMosaic([...act]), m1, 'the same activity, the same mosaic');
  assert.equal(formatted, 84, 'not formatted again');
  const act2 = [...act]; act2[83] += 1;
  assert.notEqual(ctx.ovMosaic(act2), m1, 'a changed activity draws anew');
  assert.equal(formatted, 168);
  now += 864e5;
  const m3 = ctx.ovMosaic(act2);
  assert.equal(formatted, 252, 'a new day draws anew');
  assert.match(m3, /title="Nov 18: /);
  assert.ok(made <= 1, `still one formatter: ${made}`);
});

// The score-of block alone: SCORE_TILES (label → path → the place of its %), scoreAt and scoreOf
const SCORE_MOD = UNBUILT ? null : await import(pathToFileURL(SCORE).href);
const scoreCtx = () => {
  const ctx = SCORE_MOD;
  return { tiles: JSON.parse(JSON.stringify(ctx.SCORE_TILES)), of: (...a) => JSON.parse(JSON.stringify(ctx.scoreOf(...a))), at: (...a) => ctx.scoreAt(...a) };
};
const weeksOf = (xs) => xs.map((score) => ({ starts_at: '2026-01-05T00:00:00Z', score }));
const W12 = [50, 52, 55, 54, 58, 60, 61, 63, 65, 66, 70, 71.6];

test('scoreOf and SCORE_TILES: the four tiles, their places, the % and the weeks', () => {
  const S = scoreCtx();
  assert.deepEqual(S.tiles, [['autonomy score', 'autonomy_score', 'this_week'], ['trust score', 'autonomy.decisions', 'score.this_week'], ['efficiency score', 'efficiency', 'score.this_week'], ['orientation score', 'orientation', 'score.this_week']]);
  // the data tickets' shape: { score: { this_week, last_week }, weeks: [12 × { score, … }] }
  assert.deepEqual(S.of({ score: { this_week: 71.6, last_week: 70 }, weeks: weeksOf(W12) }), { pct: 72, weeks: W12 });
  // autonomy_score's: { this_week, last_week, weeks }, its % at this_week
  assert.equal(S.of({ this_week: 71.6, last_week: 70, weeks: weeksOf(W12) }, 'this_week').pct, 72);
  // autonomy.decisions has a top-level this_week that is a week record: read there, no %, never NaN
  const dec = { score: { this_week: 64, last_week: 60 }, this_week: { score: 64, decisions: 3 }, weeks: weeksOf(W12) };
  assert.equal(S.of(dec, 'this_week').pct, null);
  assert.equal(S.of(dec).pct, 64);
  // a null week, and a week record with no score, stay null
  const gappy = weeksOf(W12); gappy[3] = { starts_at: 'x', score: null }; gappy[4] = { starts_at: 'x' }; gappy[5] = null;
  assert.deepEqual(S.of({ score: { this_week: 50 }, weeks: gappy }).weeks, W12.map((x, i) => ([3, 4, 5].includes(i) ? null : x)));
  // nothing there: no %
  for (const r of [undefined, null, {}, { score: { this_week: null } }, { score: null }, { score: { this_week: '50' } }, { score: { this_week: NaN } }]) assert.equal(S.of(r).pct, null, JSON.stringify(r));
  assert.deepEqual(S.of(undefined), { pct: null, weeks: [] });
  // a % with no weeks, or weeks that are not an array: the % and no weeks
  assert.deepEqual(S.of({ score: { this_week: 50 } }), { pct: 50, weeks: [] });
  assert.deepEqual(S.of({ score: { this_week: 50 }, weeks: 'x' }), { pct: 50, weeks: [] });
  // more than 12 weeks: the last 12
  assert.deepEqual(S.of({ score: { this_week: 1 }, weeks: weeksOf([1, 2, ...W12]) }).weeks, W12);
  // the paths on an /api/data-shaped object: autonomy.decisions (not autonomy), autonomy_score's this_week
  const d = { autonomy: { score: { this_week: 11 }, decisions: { score: { this_week: 22 }, weeks: [] } }, autonomy_score: { this_week: 33, weeks: [] }, efficiency: { score: { this_week: 44 } }, orientation: { score: { this_week: 55 } } };
  assert.deepEqual(S.tiles.map(([, p, at]) => S.of(S.at(d, p), at).pct), [33, 22, 44, 55]);
  assert.equal(S.at(d, 'autonomy.nothing.here'), undefined);
  assert.equal(S.at(null, 'autonomy'), undefined);
  // only own properties: nothing up the prototype chain
  assert.equal(S.at({}, 'constructor'), undefined);
  assert.equal(S.of({ score: { this_week: 5 }, weeks: [] }, 'score.toString').pct, null);
});

// The G1 golden of /api/data: at each of the four paths, scored or not, the shape the tiles read. A
// renamed, moved or reshaped field fails here even while it serves no score.
const G1_DATA = () => {
  const t = fs.readFileSync(path.join(here, 'fixtures', 'g1', 'dashboard-data.txt'), 'utf8');
  const a = t.indexOf('--- stdout\n') + '--- stdout\n'.length, b = t.indexOf('\n--- stderr', a);
  return JSON.parse(t.slice(a, b < 0 ? undefined : b));
};
function checkScoreShapes(d, S = scoreCtx()) {
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  for (const [label, p, at] of S.tiles) {
    const rec = p.split('.').reduce((o, k) => (o && typeof o === 'object' && own(o, k) ? o[k] : undefined), d);
    assert.ok(rec && typeof rec === 'object' && !Array.isArray(rec), `${label}: ${p} is an object`);
    const parts = at.split('.');
    const holder = parts.slice(0, -1).reduce((o, k) => (o && typeof o === 'object' && own(o, k) ? o[k] : undefined), rec);
    assert.ok(holder && typeof holder === 'object' && own(holder, parts[parts.length - 1]), `${label}: ${p}.${at} is there`);
    const v = holder[parts[parts.length - 1]];
    assert.ok(v === null || (typeof v === 'number' && Number.isFinite(v)), `${label}: ${p}.${at} is a number or null: ${JSON.stringify(v)}`);
    assert.ok(Array.isArray(rec.weeks) && rec.weeks.length === 12, `${label}: ${p}.weeks is 12 weeks`);
    for (const w of rec.weeks) assert.ok(w && typeof w === 'object' && own(w, 'score'), `${label}: each week has its score`);
    const got = S.of(rec, at);
    assert.deepEqual(got.weeks, rec.weeks.map((w) => w.score), `${label}: the weeks`);
    assert.equal(got.pct, v === null ? null : Math.round(v), `${label}: the %`);
  }
}
test('SCORE_TILES on the G1 golden of /api/data: each path in the shape the tiles read', () => {
  const S = scoreCtx();
  checkScoreShapes(G1_DATA(), S);
  // and it fails on a renamed, moved or reshaped field (a scratch copy each)
  const broken = [
    ['autonomy_score renamed', (d) => { d.autonomy_score_v2 = d.autonomy_score; delete d.autonomy_score; }],
    ['decisions moved up', (d) => { d.decisions = d.autonomy.decisions; delete d.autonomy.decisions; }],
    ['efficiency\'s score an object no more', (d) => { d.efficiency.score = d.efficiency.score.this_week; }],
    ['orientation\'s % renamed', (d) => { d.orientation.score = { now: d.orientation.score.this_week }; }],
    ['autonomy_score\'s % moved under score', (d) => { d.autonomy_score.score = { this_week: d.autonomy_score.this_week }; delete d.autonomy_score.this_week; }],
    ['a week without its score', (d) => { delete d.efficiency.weeks[4].score; }],
    ['eleven weeks', (d) => { d.orientation.weeks.pop(); }],
    ['weeks renamed', (d) => { d.autonomy.decisions.history = d.autonomy.decisions.weeks; delete d.autonomy.decisions.weeks; }],
    ['a % that is a string', (d) => { d.autonomy.decisions.score.this_week = '100'; }],
  ];
  for (const [what, mutate] of broken) {
    const d = G1_DATA();
    mutate(d);
    assert.throws(() => checkScoreShapes(d, S), assert.AssertionError, what);
  }
});

// ---- the shared Chrome setup (Tasks 2–4) ----

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };
test('goals: tabs, two across, cards and Upkeep', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-overview-goals-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const { root, env, ids } = goalsFixture(base);
  // a planner on g1's feature, stopped at a prompt (its waiting is read from a tmux pane, so it is given here)
  const planner = { feature: 'pay', title: 'Pay by card', goals: [ids.g1], tickets: 0, branch: 'plan/pay', window: true, problem: null, waiting: { kind: 'prompt', line: 'Do you want to proceed?' }, parked: false, last_seen: new Date().toISOString(), minutes_silent: 0, waiting_on_supervisor: [], waiting_on_owner: [], held_by: null };
  const { p, soon, port, go, reload } = await openOn(later, root, env, { init: { data: { ...DATA_PATCH(), planners: [planner] }, hello: { pulse: pulseFixture() } } });
  await checkSeeded(port, ids);
  await go('#goals');
  const card = (k) => `document.querySelector('#goals .card.goal[data-subject="goal:${k === 'upkeep' ? 'upkeep' : ids[k]}"]')`;
  await soon(`!!document.querySelector('#goals .tabbar') && !!${card('g1')} && !!${card('upkeep')}`, 'the Goals tabs and cards');

  // tabs with counts: Active is g0, g1, g2, g3, g6 and Upkeep
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#goals .tabbar [role="tab"]')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim())`), ['Active 6', 'Met 1', 'Let go 1']);
  assert.equal(await p.ev(`document.querySelector('#goals .tabbar [aria-selected="true"]').dataset.tab`), 'active');
  // Upkeep first, then the goals in priority order (g0 has none: last)
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#goals .card.goal')].map((c) => c.dataset.subject)`), ['upkeep', 'g1', 'g2', 'g3', 'g6', 'g0'].map((k) => `goal:${k === 'upkeep' ? 'upkeep' : ids[k]}`));
  // two across: each card half the grid (less the gap), equal heights in a row
  const geo = await p.ev(`(() => { const cs = [...document.querySelectorAll('#goals .card.goal')]; const grid = cs[0].parentElement; const gap = parseFloat(getComputedStyle(grid).columnGap); return { grid: grid.clientWidth, gap, isGrid: grid.classList.contains('g12'), cards: cs.map((c) => ({ w: c.getBoundingClientRect().width, h: c.offsetHeight, top: c.offsetTop, c6: c.classList.contains('c6') })) }; })()`);
  assert.ok(geo.isGrid, 'the cards sit in a .g12');
  for (const c of geo.cards) {
    assert.ok(c.c6, 'each card is .c6');
    assert.ok(Math.abs(c.w - (geo.grid - geo.gap) / 2) < 2, `a card is half the grid: ${c.w} of ${geo.grid}`);
  }
  const rows = new Map();
  for (const c of geo.cards) rows.set(c.top, [...(rows.get(c.top) || []), c]);
  assert.equal(rows.size, 3, 'six cards in three rows');
  for (const r of rows.values()) { assert.equal(r.length, 2); assert.equal(r[0].h, r[1].h, 'cards side by side are the same height'); }
  // blocked outlines
  const cls = (k) => p.ev(`[...${card(k)}.classList]`);
  assert.ok((await cls('g1')).includes('blk-full'), 'g1 fully blocked');
  assert.ok((await cls('g2')).includes('blk-partial'), 'g2 partly blocked');
  // a state badge ends in an ellipsis when it is too long for its head; its title is the whole label
  const badges = await p.ev(`[...document.querySelectorAll('#goals .card.goal:not(.upkeep) > .card-head > .badge')].map((b) => [b.title, b.textContent])`);
  assert.equal(badges.length, 5, 'a badge on each goal card');
  for (const [title, text] of badges) assert.ok(text && title === text, `the badge's title is its full label: ${JSON.stringify([title, text])}`);
  for (const k of ['g0', 'g3', 'g6', 'upkeep']) assert.ok(!(await cls(k)).some((c) => c.startsWith('blk-')), `${k} not blocked`);
  // today's head: priority first, then the impact's words
  assert.equal(await p.ev(`${card('g1')}.querySelector('.card-head .grow').textContent.trim()`), 'priority 1 · moves a number the project watches');
  assert.equal(await p.ev(`${card('g2')}.querySelector('.card-head .grow').textContent.trim()`), 'priority 2');
  // each goal card: step bar, next line, its design; Mark met only on g3
  for (const k of ['g0', 'g1', 'g2', 'g3', 'g6']) assert.ok(await p.ev(`!!${card(k)}.querySelector('ol.steps')`), `${k} has a step bar`);
  for (const k of ['g0', 'g3', 'g6']) assert.ok(await p.ev(`!!${card(k)}.querySelector('.goal-next')`), `${k} has a next line`);
  for (const k of ['g1', 'g2', 'g3', 'g6']) assert.ok(await p.ev(`[...${card(k)}.querySelectorAll('a')].some((a) => a.textContent.trim() === 'Read the design')`), `${k} links its design`);
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#goals [data-met-id]')].map((b) => b.dataset.metId)`), [ids.g3], 'Mark met only on the goal at its target');
  // its links: the planner on its feature, stuck on a prompt; and the registry attestation line
  assert.deepEqual(await p.ev(`[...${card('g1')}.querySelectorAll('.meta a[href^="#planner/"]')].map((a) => [a.getAttribute('href'), a.textContent.trim()])`), [['#planner/pay', 'planner on Pay by card']], 'g1 links its planner');
  assert.deepEqual(await p.ev(`[...${card('g1')}.querySelectorAll('.meta .badge')].map((b) => b.textContent.trim())`), ['stuck on a prompt'], 'the planner is stuck on a prompt');
  for (const k of ['g0', 'g2', 'g3', 'g6']) assert.equal(await p.ev(`${card(k)}.querySelectorAll('a[href^="#planner/"]').length`), 0, `no planner link on ${k}`);
  assert.deepEqual(await p.ev(`[...${card('g6')}.querySelectorAll('.meta')].map((m) => m.textContent.trim()).filter((t) => t.startsWith('Registry attestation'))`), ['Registry attestation: precondition 1, not asked'], 'g6 says where its registry attestation stands');
  for (const k of ['g0', 'g1', 'g2', 'g3']) assert.ok(!(await p.ev(`${card(k)}.textContent`)).includes('Registry attestation'), `no registry attestation line on ${k}`);
  // gone: hold controls (Upkeep's too), Open and Strategy links, the retro badge, the heading's sub-line
  assert.equal(await p.ev(`document.querySelectorAll('#goals [data-hold-id]').length`), 0, 'no hold control on Goals');
  assert.equal(await p.ev(`[...document.querySelectorAll('#goals a')].filter((a) => ['Open', 'Strategy'].includes(a.textContent.trim())).length`), 0, 'no Open or Strategy link');
  assert.equal(await p.ev(`!!document.querySelector('#goals #retro, #goals #strategy-link, #goals h2 .sub')`), false, 'no retro badge and no heading sub-line');
  assert.equal(await p.ev(`/\\bretro\\b/i.test(document.querySelector('#goals').textContent)`), false, 'no retro text');
  // #unassigned under the cards
  assert.ok(await p.ev(`(() => { const u = document.querySelector('#goals #unassigned'), cs = [...document.querySelectorAll('#goals .card.goal')]; return !!u && u.getBoundingClientRect().top >= Math.max(...cs.map((c) => c.getBoundingClientRect().bottom)); })()`), '#unassigned under the cards');
  // Upkeep: always on, a 14-day heartbeat, no step bar
  assert.equal(await p.ev(`${card('upkeep')}.querySelector('.card-head .grow').textContent.trim()`), 'always on');
  assert.equal(await p.ev(`${card('upkeep')}.querySelectorAll('ol.steps').length`), 0, 'Upkeep has no step bar');
  const hb = await p.ev(`[...${card('upkeep')}.querySelectorAll('.heartbeat > i')].map((i) => ({ cls: i.className, title: i.title }))`);
  assert.equal(hb.length, 14, '14 days');
  assert.match(hb[13].title, /\(today\): fixed CI on main, synced the kit$/, 'today last, its items in the hover');
  assert.equal(hb[12].cls, 'bad', 'a failed day is red');
  assert.equal(hb[5].cls, 'l4', 'a busy day is shaded');
  assert.ok(!/\bl[1-4]\b/.test(hb[0].cls) && hb[0].cls === '', 'a quiet day is empty');
  assert.match(hb[0].title, /: quiet$/);
  // the step bar is the shell's goalSteps on goalStepData, for four states
  for (const k of ['g0', 'g2', 'g3', 'g6', 'g1']) {
    assert.equal(await p.ev(`${card(k)}.querySelector('ol.steps').outerHTML`), await p.ev(`(() => { const g = DATA.ooda.goals.find((x) => x.id === ${JSON.stringify(ids[k])}); const R = DATA.ooda.roadmap; return goalSteps(goalStepData(g, goalState(g, R, DATA.questions || []), R)); })()`), `${k}'s step bar`);
  }
  const words = (k) => p.ev(`(() => { const ol = ${card(k)}.querySelector('ol.steps'); const w = (li) => li.firstChild.textContent; return { done: [...ol.querySelectorAll('li.done')].map(w), now: [...ol.querySelectorAll('li.now')].map(w) }; })()`);
  assert.deepEqual(await words('g0'), { done: [], now: ['Defining'] });
  assert.deepEqual(await words('g2'), { done: ['Defined', 'Planned', 'Approved'], now: ['Building'] });
  assert.deepEqual(await words('g6'), { done: ['Defined', 'Planned'], now: ['Waiting on you'] });
  assert.deepEqual(await words('g3'), { done: ['Defined', 'Planned', 'Approved', 'Built'], now: ['Met?'] });
  const subs = await p.ev(`[...${card('g3')}.querySelectorAll('ol.steps li')].map((li) => li.querySelector('.step-sub')?.textContent ?? null)`);
  assert.ok(subs[3] && subs[4], `Built and Met carry their lines on g3: ${JSON.stringify(subs)}`);
  assert.match(subs[4], /90 now → 80 %/);
  // colours: done is --series-1, now is amber
  const col = await p.ev(`(() => { const root = getComputedStyle(document.documentElement); const ol = ${card('g2')}.querySelector('ol.steps'); const seg = (li) => getComputedStyle(li).getPropertyValue('--seg').trim(); return { done: seg(ol.querySelector('li.done')), now: seg(ol.querySelector('li.now')), series: root.getPropertyValue('--series-1').trim(), amber: root.getPropertyValue('--amber').trim() }; })()`);
  assert.equal(col.done, col.series, 'a done step is --series-1');
  assert.equal(col.now, col.amber, 'the current step is amber');

  // Met: the hash, the cards, through polls; Back; a reload keeps Let go
  await p.click('#goals .tabbar [data-tab="met"]');
  await soon(`location.hash === '#goals/met' && document.querySelector('#goals .tabbar [aria-selected="true"]')?.dataset.tab === 'met'`, 'Met selected, in the hash');
  await soon(`!!${card('g4')}`, 'the met goal\'s card');
  assert.equal(await p.ev(`document.querySelectorAll('#goals .card.goal').length`), 1, 'only the met goal');
  assert.match(await p.ev(`${card('g4')}.textContent`), /Met/);
  // its measure line shows the markup in its description as text, never as an element
  assert.ok((await p.ev(`${card('g4')}.querySelector('.goal-next').textContent`)).includes(`${XSS_MEASURE}: `), 'the measure description as text');
  assert.equal(await p.ev(`document.querySelectorAll('#probe-xss').length`), 0, 'no element made from a measure description');
  // the when is the update that set it met, not the day it was opened
  assert.equal(await p.ev(`${card('g4')}.querySelector('.card-head .grow').textContent.trim()`), await p.ev(`(() => { const g = DATA.ooda.goals.find((x) => x.id === ${JSON.stringify(ids.g4)}); return 'met ' + when([...g.updates].reverse().find((u) => u.status === 'met').at); })()`));
  const dated = await p.ev(`(() => { const R = DATA.ooda.roadmap; const mk = (status, updates) => ({ id: 'g-x', title: 'X', status, created_at: '2026-01-02T10:00:00Z', updates, readings: [], measure: {}, check: { definition: [] } }); const d = document.createElement('div'); const head = (g) => { d.innerHTML = closedGoalCardHtml(g, R, []); return d.querySelector('.card-head .grow').textContent.trim(); }; return { met: head(mk('met', [{ at: '2026-02-01T10:00:00Z', priority: 2 }, { at: '2026-03-04T10:00:00Z', status: 'met' }])), gone: head(mk('abandoned', [{ at: '2026-03-05T10:00:00Z', status: 'abandoned' }])), none: head(mk('met', [])), want: ['2026-03-04T10:00:00Z', '2026-03-05T10:00:00Z'].map(when), opened: when('2026-01-02T10:00:00Z') }; })()`);
  assert.equal(dated.met, `met ${dated.want[0]}`, 'a met card dates the update that set it met');
  assert.equal(dated.gone, `let go ${dated.want[1]}`, 'a let-go card dates the update that let it go');
  assert.equal(dated.none, '', 'no status update: no date, never the opened date');
  assert.ok(![dated.met, dated.gone].some((x) => x.includes(dated.opened)), 'never the opened date');
  assert.equal(await p.ev(`document.querySelectorAll('#goals [data-hold-id]').length`), 0);
  const at = await p.ev('window.__polls');
  await new Promise((r) => setTimeout(r, 1000));
  await soon(`window.__polls >= ${at + 3}`, 'three polls');
  assert.equal(await p.ev(`document.querySelector('#goals .tabbar [aria-selected="true"]').dataset.tab`), 'met', 'still Met after polls');
  assert.ok(await p.ev(`!!${card('g4')} && !${card('g1')}`), 'still the Met cards');
  await p.ev('history.back(); void 0');
  await soon(`location.hash === '#goals' && document.querySelector('#goals .tabbar [aria-selected="true"]')?.dataset.tab === 'active' && !!${card('g1')}`, 'Back shows Active');
  await p.ev(`location.hash = '#goals?gt=letgo'; void 0`);
  await soon(`!!${card('g5')}`, 'the let-go goal\'s card');
  await reload();
  assert.equal(await p.ev('location.hash'), '#goals/letgo');
  await soon(`document.querySelector('#goals .tabbar [aria-selected="true"]')?.dataset.tab === 'letgo' && !!${card('g5')}`, 'a reload keeps Let go');
  assert.match(await p.ev(`${card('g5')}.textContent`), /Let go/);
  assert.equal(await p.ev(`${card('g5')}.querySelector('.card-head .grow').textContent.trim()`), await p.ev(`(() => { const g = DATA.ooda.goals.find((x) => x.id === ${JSON.stringify(ids.g5)}); return 'let go ' + when([...g.updates].reverse().find((u) => u.status === 'abandoned').at); })()`));
  assert.match(await p.ev(`${card('g5')}.textContent`), /processor’s page covers it|processor's page covers it/);
  // done-when 3: an @10 link to Met, rewritten in place, and a reload there show Met
  await p.ev(`location.hash = '#goals?gt=met'; void 0`);
  await soon(`!!${card('g4')}`, 'the met goal\'s card again');
  await reload();
  assert.equal(await p.ev('location.hash'), '#goals/met');
  await soon(`document.querySelector('#goals .tabbar [aria-selected="true"]')?.dataset.tab === 'met' && !!${card('g4')} && !${card('g1')}`, 'a reload keeps Met');
});

test('overview: no goals and no questions say None, and no Next chip', { ...CHROME, timeout: 300000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-overview-none-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = bareProject(base, 'overview-empty');
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 48), DEVTEAM_PORT_BASE: String(PORTS + 49), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  // whatever init asks is patched away: no open questions
  const { p, soon, port, go } = await openOn(later, root, env, { init: { data: { questions: [] } } });
  const d = await (await fetch(`http://127.0.0.1:${port}/api/data`)).json();
  assert.equal(d.ooda.goals.length, 0, 'no goals');
  await go('#overview');
  const OV = "document.querySelector('#overview')";
  await soon(`!!${OV}.querySelector('.sec')`, 'the sections');
  const body = (name) => p.ev(`[...${OV}.querySelectorAll('.sec')].find((s) => s.querySelector('.lbl').textContent === ${JSON.stringify(name)}).querySelector('.lbl').nextElementSibling.textContent.trim()`);
  assert.equal(await body('Goals'), 'None');
  assert.equal(await body('Needs you'), 'None');
  assert.equal(await p.ev(`document.querySelectorAll('.chip-next').length`), 0, 'no Next chip in the page');
  assert.equal(await p.ev('NEXT_ID()'), null);
  assert.match(await p.ev(`${OV}.querySelector('.ov-head .sum').textContent`), /^0 questions · 0 tickets in flight$/);
});

test('the shell blocks are untouched', () => {
  // the index half first: each block, once, in the app's source that holds it; then the hub's (kit-1012's half)
  const index = Object.fromEntries(Object.entries(BLOCK_AT).map(([name, at]) => [name, block(fs.readFileSync(path.join(APP_SRC, ...at), 'utf8'), name)]));
  // kit-1012: the hub's half. hub.html held its own copy of each block; the hub app keeps none and imports the very
  // file the index half reads, so the two can't differ: no hub source holds the block's start marker, and one
  // imports its module (the specifier as the hub's tsconfig maps @shared to apps/dashboard/src/shared)
  const HUB_DIR = path.join(here, '..', 'apps', 'hub', 'src');
  const hubFiles = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => (e.isDirectory() ? hubFiles(path.join(d, e.name)) : /\.(ts|tsx|css)$/.test(e.name) ? [path.join(d, e.name)] : []));
  const HUB = hubFiles(HUB_DIR).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const SPEC = { 'devteam-layout': /^import '@shared\/layout\/layout\.css';$/m, 'devteam-shell-js': /^import [^;]* from '@shared\/shell\/shell';$/m };
  for (const name of ['devteam-layout', 'devteam-shell-js']) {
    assert.ok(index[name].length > 0, `${name} is in the dashboard's source`);
    assert.equal(HUB.indexOf(`/* ${name} start */`), -1, `${name}: no copy of its own in the hub's sources`);
    assert.match(HUB, SPEC[name], `${name}: the hub imports ${BLOCK_AT[name].join('/')}, the file the index half reads`);
  }
});
