// Auto-start's rules (auto_start_ready, supervisor.md §5): the auto-start region of devteam.mjs cut
// out and run under node:vm with nothing in scope, so a rule that reaches outside it throws. One
// start a tick at most, only with the setting on, only a ticket on ready's list that never ran, with
// no running ticket overlapping it, under every cap and the memory ceiling less its margin, ready and
// stable for minutes, with the supervisor quiet, within the hourly rate; when-freed only for one that
// waited for room. A wake when room frees while ready work waits, whatever the setting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `${a} … ${b} marks a block in devteam.mjs`); return src.slice(i, j); };
const R = vm.runInContext(`${cut('/* auto-start start */', '/* auto-start end */')}\n;({ autoStartDecide, autoStartRefusal, autoStartProblem, autoStartMode, autoStartMaxLoad, autoStartLoadProblem, autoStartLoad, AUTO_START, AUTO_START_MODES })`, vm.createContext({}));
const { autoStartDecide: decide, autoStartRefusal: refusal, AUTO_START: K } = R;

const G = 1024 ** 3;
const MIN = 60000;
const T0 = Date.parse('2026-12-03T12:00:00Z');
const row = (id, extra = {}) => ({ id, component: 'api', kind: 'feature', mode: 'build', ...extra });
// a fleet with room: 1 worker of no cap, load 6 under 18 (12 CPUs), memory at 50% of 48 GB under an 80% ceiling, the supervisor
// last moved an hour ago, nothing auto-started, every ready ticket seen ready on every tick for 10 min
const base = (over = {}) => {
  const now = over.now ?? T0;
  const ready = over.ready ?? [row('a-01')];
  const tickets = Object.fromEntries(ready.map((r) => [r.id, { first: now - 10 * MIN, last: now - MIN, waited: true }]));
  return { now, mode: 'always', ready, active: ['x-09'], perComponent: { api: 1 }, caps: { max_active_tickets: null, max_active_per_component: null }, memory: { inUse: 24 * G, max: 48 * G, ceiling: 0.8 }, load: { avg5: 6, max: 18 }, fleet: null, launched: ['x-09'], supervisorAt: now - 60 * MIN, startsAt: [], state: { at: now - MIN, blocked: false, tickets }, ...over };
};
const started = (input) => decide(input).start?.id ?? null;
// the region's objects are another realm's: compared as plain data
const plain = (x) => JSON.parse(JSON.stringify(x));

test('the control: room, stable, quiet, on: the first ready ticket starts, with why in words', () => {
  const d = decide(base({ ready: [row('a-01'), row('a-02')] }));
  assert.equal(d.start.id, 'a-01');
  assert.match(d.start.why, /^ready 10 min, after it waited for room; 2\/no cap workers with it; load 6\.0, under 18; memory at 50%, under its 80% ceiling$/);
  assert.equal(d.idle, null);
  // a start alone is no wake: the tick says it once it has started or failed (review a3 F2)
  assert.equal(d.wake, null);
});

test('the setting: off (and anything not a mode) starts nothing; settings check names a bad value', () => {
  for (const mode of ['off', undefined, 'on', true, 'ALWAYS']) {
    const d = decide(base({ mode }));
    assert.equal(d.start, null, String(mode));
    assert.equal(d.idle, 'auto_start_ready is off');
  }
  assert.equal(R.autoStartMode('nope'), 'off');
  assert.equal(R.autoStartProblem('off'), null);
  assert.equal(R.autoStartProblem(undefined), null);
  assert.match(R.autoStartProblem('on'), /auto_start_ready is "on": it is "off", "when-freed" or "always"; until it is, off applies/);
  assert.match(refusal('a-01', base({ mode: 'off' })), /auto_start_ready is off/);
});

test('only what ready lists: never a ticket off its list (held, parked, deps unmerged, goal held)', () => {
  // ready leaves those out; one that isn't there is never started, even with state from before
  const input = base({ ready: [] });
  input.state.tickets = { 'a-01': { first: T0 - 30 * MIN, last: T0 - MIN, waited: true } };
  assert.equal(started(input), null);
  assert.match(refusal('a-01', input), /a-01 is not on ready's list/);
  // a plan-ahead row is not ready to build
  assert.equal(started(base({ ready: [row('a-01', { mode: 'plan-ahead' })] })), null);
  assert.match(refusal('a-01', base({ ready: [row('a-01', { mode: 'plan-ahead' })] })), /not ready to build/);
});

test('the fleet parked, drained or under an old drain starts nothing', () => {
  const d = decide(base({ fleet: 'the fleet is parked' }));
  assert.equal(d.start, null);
  assert.equal(d.idle, 'the fleet is parked: nothing starts');
  assert.match(refusal('a-01', base({ fleet: 'the fleet is draining' })), /draining: nothing starts/);
});

test('a ticket whose touches overlap a running one waits for it to merge', () => {
  const ready = [row('a-01', { overlaps_active: ['x-09'] }), row('a-02')];
  assert.equal(started(base({ ready })), 'a-02');
  assert.match(refusal('a-01', base({ ready })), /overlap x-09/);
  assert.equal(started(base({ ready: [ready[0]] })), null);
  // its stable time counts from when the overlap ended: overlapping, it isn't ready to start
  const was = base({ ready: [ready[0]] });
  const next = decide(was).state;
  assert.equal(next.tickets['a-01'], undefined);
  assert.equal(started(base({ state: next })), null, 'free of the overlap a minute ago: not yet stable');
  // nor does it count among the ready a wake names
  assert.equal(decide(base({ mode: 'off', ready, state: { at: T0 - MIN, blocked: true, tickets: {} } })).wake.ready, 1);
});

test('a ticket that waits its turn behind a better one on the same part is never auto-started (planning.md D4)', () => {
  const ready = [row('a-01', { waits_turn: { behind: 'a-00', parts: ['src/a.js'] } }), row('a-02')];
  assert.equal(started(base({ ready })), 'a-02');
  assert.match(refusal('a-01', base({ ready })), /a-01 waits its turn behind a-00/);
  assert.equal(started(base({ ready: [ready[0]] })), null);
  // nor is it tracked as ready, nor counted among the ready a wake names
  assert.equal(decide(base({ ready })).state.tickets['a-01'], undefined);
  assert.equal(decide(base({ mode: 'off', ready, state: { at: T0 - MIN, blocked: true, tickets: {} } })).wake.ready, 1);
});

test('a ticket that ran before (ended, parked by hand, a stopped launch) is the supervisor\'s to start again', () => {
  assert.equal(started(base({ launched: ['x-09', 'a-01'] })), null);
  assert.match(refusal('a-01', base({ launched: ['a-01'] })), /started before/);
});

test('caps: max_active_tickets and max_active_per_component, as the kit reads them (none or 0 is no cap)', () => {
  assert.equal(started(base({ caps: { max_active_tickets: 1 } })), null);
  assert.match(refusal('a-01', base({ caps: { max_active_tickets: 1 } })), /1\/1 workers, at max_active_tickets/);
  assert.equal(started(base({ caps: { max_active_tickets: 2 } })), 'a-01');
  assert.equal(started(base({ caps: { max_active_tickets: 0 } })), 'a-01');
  assert.equal(started(base({ caps: { max_active_per_component: 1 } })), null);
  assert.match(refusal('a-01', base({ caps: { max_active_per_component: 1 } })), /1\/1 workers in api, at max_active_per_component/);
  // another component has room
  assert.equal(started(base({ caps: { max_active_per_component: 1 }, ready: [row('a-01'), row('w-01', { component: 'web' })] })), 'w-01');
  // a fix ticket counts against the cap like any other: its incident slot is the supervisor's call
  assert.equal(started(base({ caps: { max_active_tickets: 1 }, ready: [row('f-01', { kind: 'fix' })] })), null);
});

test('memory: under the ceiling less the margin; an unread reading starts nothing', () => {
  const at = (pct) => base({ memory: { inUse: (pct / 100) * 48 * G, max: 48 * G, ceiling: 0.8 } });
  assert.equal(started(at(74)), 'a-01');
  assert.equal(started(at(76)), null, 'between the ceiling less the margin and the ceiling');
  assert.match(refusal('a-01', at(76)), /memory at 76%, not 5 points under its 80% ceiling/);
  assert.equal(started(at(85)), null);
  assert.equal(started(base({ memory: null })), null);
  assert.match(refusal('a-01', base({ memory: null })), /can't be read/);
  assert.equal(K.margin, 0.05);
});

test('stable: ready for a few minutes, on every tick; a gap or a new ticket starts the count again', () => {
  const input = base();
  input.state.tickets['a-01'].first = T0 - K.stable_ms + MIN;
  assert.equal(started(input), null, 'not yet stable');
  input.state.tickets['a-01'].first = T0 - K.stable_ms;
  assert.equal(started(input), 'a-01');
  // a tick that didn't see it in between: counted again from now
  const gap = base();
  gap.state.tickets['a-01'].last = T0 - K.gap_ms - 1000;
  const d = decide(gap);
  assert.equal(d.start, null);
  assert.equal(d.state.tickets['a-01'].first, T0);
  // never seen before
  const fresh = base();
  fresh.state = null;
  assert.equal(started(fresh), null);
  assert.equal(decide(fresh).state.tickets['a-01'].first, T0);
  // it went off the list for a tick (held, then released): the next tick counts from then
  const off = decide(base({ ready: [] }));
  assert.deepEqual(plain(off.state.tickets), {});
});

test('quiet: nothing starts within minutes of the supervisor\'s own start, end, hold or release', () => {
  assert.equal(started(base({ supervisorAt: T0 - K.quiet_ms + MIN })), null);
  assert.match(decide(base({ supervisorAt: T0 - 2 * MIN })).idle, /the supervisor started, ended, held or released something 2 min ago/);
  assert.equal(started(base({ supervisorAt: T0 - K.quiet_ms })), 'a-01');
  assert.equal(started(base({ supervisorAt: null })), 'a-01');
});

test('rate: one a tick, at most per_hour an hour', () => {
  assert.equal(K.per_hour, 4);
  const hour = [50, 40, 30, 20].map((m) => T0 - m * MIN);
  assert.equal(started(base({ startsAt: hour })), null);
  assert.match(decide(base({ startsAt: hour })).idle, /4 auto-starts in the last hour, its limit/);
  assert.equal(started(base({ startsAt: [T0 - 70 * MIN, ...hour.slice(1)] })), 'a-01');
  assert.equal(started(base({ startsAt: [T0 - 30000] })), null, 'one this tick already');
  assert.equal(started(base({ startsAt: [T0 - K.spacing_ms] })), 'a-01');
  // one start a decision, however many could
  const d = decide(base({ ready: [row('a-01'), row('a-02'), row('a-03')] }));
  assert.equal(d.start.id, 'a-01');
});

test('when-freed: only a ticket that waited for room while it was ready', () => {
  const input = base({ mode: 'when-freed' });
  input.state.tickets['a-01'].waited = false;
  assert.equal(started(input), null);
  input.state.tickets['a-01'].waited = true;
  assert.equal(started(input), 'a-01');
  // waiting for room is what marks it: memory over the ceiling, or a cap at its limit
  const full = base({ mode: 'when-freed', memory: { inUse: 40 * G, max: 48 * G, ceiling: 0.8 } });
  full.state.tickets['a-01'].waited = false;
  assert.equal(decide(full).state.tickets['a-01'].waited, true);
  const capped = base({ mode: 'when-freed', caps: { max_active_tickets: 1 } });
  capped.state.tickets['a-01'].waited = false;
  assert.equal(decide(capped).state.tickets['a-01'].waited, true);
  // in the margin it has room by the kit's rule: not waiting for room
  const margin = base({ mode: 'when-freed', memory: { inUse: 0.77 * 48 * G, max: 48 * G, ceiling: 0.8 } });
  margin.state.tickets['a-01'].waited = false;
  assert.equal(decide(margin).state.tickets['a-01'].waited, false);
  // always doesn't need it
  const always = base();
  always.state.tickets['a-01'].waited = false;
  assert.equal(started(always), 'a-01');
});

test('a start that failed is not tried again for retry_ms', () => {
  const input = base();
  input.state.tickets['a-01'].failed_at = T0 - 5 * MIN;
  assert.equal(started(input), null);
  input.state.tickets['a-01'].failed_at = T0 - K.retry_ms;
  assert.equal(started(input), 'a-01');
  // off the list for a while after it failed (an overlap, a hold): the hold on retrying is kept
  const off = base({ ready: [] });
  off.state.tickets = { 'a-01': { first: T0 - 30 * MIN, last: T0 - MIN, waited: true, failed_at: T0 - 5 * MIN } };
  const kept = decide(off).state;
  assert.equal(kept.tickets['a-01'].failed_at, T0 - 5 * MIN);
  // back on the list and stable again (ticks a minute apart), inside retry_ms: still not retried
  let st = kept;
  for (let k = 1; k <= 5; k++) { const d = decide(base({ now: T0 + k * MIN, state: st })); assert.equal(d.start, null, `minute ${k}`); st = d.state; }
  assert.ok(T0 + 5 * MIN - st.tickets['a-01'].first >= K.stable_ms, 'stable by then');
  // and past retry_ms it is dropped
  off.state.tickets['a-01'].failed_at = T0 - K.retry_ms;
  assert.equal(decide(off).state.tickets['a-01'], undefined);
});

test('the wake: room freed while ready work waits, once, whatever the setting', () => {
  // memory over the ceiling: blocked, no wake
  const full = decide(base({ mode: 'off', memory: { inUse: 40 * G, max: 48 * G, ceiling: 0.8 } }));
  assert.equal(full.state.blocked, true);
  assert.match(full.state.blocked_why, /memory at 83%, at or over its 80% ceiling/);
  assert.equal(full.wake, null);
  // under it again: freed, with the count and what it was
  const freed = decide(base({ mode: 'off', memory: { inUse: 33 * G, max: 48 * G, ceiling: 0.8 }, state: full.state, ready: [row('a-01'), row('a-02')] }));
  assert.deepEqual(plain(freed.wake), { at: T0, ready: 2, freed: true, why: 'room freed (it was: memory at 83%, at or over its 80% ceiling)' });
  // the next tick: no wake again
  assert.equal(decide(base({ mode: 'off', state: freed.state })).wake, null);
  // a slot freeing counts too
  const capped = decide(base({ mode: 'off', caps: { max_active_tickets: 1 } }));
  assert.equal(capped.state.blocked, true);
  assert.equal(decide(base({ mode: 'off', caps: { max_active_tickets: 2 }, state: capped.state })).wake.freed, true);
  // nothing ready, nothing to wake for
  assert.equal(decide(base({ mode: 'off', ready: [], state: full.state })).wake, null);
  // with it on, the start rides the same wake
  const on = decide(base({ memory: { inUse: 30 * G, max: 48 * G, ceiling: 0.8 }, state: { ...full.state, tickets: base().state.tickets } }));
  assert.equal(on.start.id, 'a-01');
  assert.equal(on.wake.freed, true);
});

test('CPU: the 5-minute load under auto_start_max_load, for a start and for room freed; an unread load starts nothing', () => {
  assert.equal(started(base({ load: { avg5: 17.9, max: 18 } })), 'a-01');
  assert.equal(started(base({ load: { avg5: 18, max: 18 } })), null);
  assert.match(refusal('a-01', base({ load: { avg5: 41.2, max: 18 } })), /load 41\.2 \(5-minute average\), at or over auto_start_max_load 18/);
  assert.equal(started(base({ load: null })), null);
  assert.match(refusal('a-01', base({ load: null })), /load can't be read/);
  // the wake: blocked while the load is high, freed once it is under, never freed while it stays high
  const hot = decide(base({ mode: 'off', load: { avg5: 40, max: 18 } }));
  assert.equal(hot.state.blocked, true);
  assert.match(hot.state.blocked_why, /^load 40\.0/);
  assert.equal(decide(base({ mode: 'off', load: { avg5: 30, max: 18 }, memory: { inUse: 10 * G, max: 48 * G, ceiling: 0.8 }, state: hot.state })).wake, null);
  assert.equal(decide(base({ mode: 'off', load: { avg5: 10, max: 18 }, state: hot.state })).wake.freed, true);
  // memory freed while the load stays high is no room freed
  const full = decide(base({ mode: 'off', memory: { inUse: 40 * G, max: 48 * G, ceiling: 0.8 } }));
  assert.equal(decide(base({ mode: 'off', load: { avg5: 40, max: 18 }, state: full.state })).wake, null);
  // an unread load never blocks the wake (the kit's own rule for an unread reading)
  assert.equal(decide(base({ mode: 'off', load: null, state: full.state })).wake.freed, true);
  // the setting: null is 1.5 a CPU; a positive number sets it
  assert.equal(R.autoStartMaxLoad(null, 12), 18);
  assert.equal(R.autoStartMaxLoad(undefined, 4), 6);
  assert.equal(R.autoStartMaxLoad(24, 12), 24);
  assert.equal(R.autoStartMaxLoad(-1, 12), 18);
  assert.equal(R.autoStartLoadProblem(null), null);
  assert.match(R.autoStartLoadProblem('lots'), /auto_start_max_load is "lots": it is a load average above 0/);
});

test('hysteresis: once work waits for room, room frees only well under each ceiling; a stale state frees nothing', () => {
  const hot = decide(base({ mode: 'off', load: { avg5: 20, max: 18 } }));
  assert.equal(hot.state.blocked, true);
  // just under the ceiling: still waiting, no wake (it would flap every other tick)
  const near = decide(base({ mode: 'off', load: { avg5: 17, max: 18 }, state: hot.state }));
  assert.equal(near.wake, null);
  assert.equal(near.state.blocked, true);
  assert.match(near.state.blocked_why, /^load 17\.0 \(5-minute average\), not 10% under auto_start_max_load 18$/);
  // 10% under it: freed
  assert.equal(decide(base({ mode: 'off', load: { avg5: 16.1, max: 18 }, state: near.state })).wake.freed, true);
  // memory the same way: at 77% of an 80% ceiling stays waiting, at 74% frees
  const full = decide(base({ mode: 'off', memory: { inUse: 40 * G, max: 48 * G, ceiling: 0.8 } }));
  assert.equal(decide(base({ mode: 'off', memory: { inUse: 37 * G, max: 48 * G, ceiling: 0.8 }, state: full.state })).wake, null);
  assert.equal(decide(base({ mode: 'off', memory: { inUse: 35.5 * G, max: 48 * G, ceiling: 0.8 }, state: full.state })).wake.freed, true);
  // not waiting before: the plain ceiling, so a ticket just under it is not blocked
  assert.equal(decide(base({ mode: 'off', load: { avg5: 17, max: 18 } })).state.blocked, false);
  // a waiting state from longer ago than a tick's gap (the setting was off meanwhile), or dated ahead: no wake
  assert.equal(decide(base({ mode: 'off', state: { ...hot.state, at: T0 - K.gap_ms - 1 } })).wake, null);
  assert.equal(decide(base({ mode: 'off', state: { ...hot.state, at: T0 + MIN } })).wake, null);
  assert.equal(decide(base({ mode: 'off', state: { ...hot.state, at: T0 - K.gap_ms } })).wake.freed, true);
});

test("the load: the host's load a CPU times the cgroup's CPUs, never more than the host's", () => {
  assert.equal(R.autoStartLoad(52, 12, 32), 19.5);
  assert.equal(R.autoStartLoad(52, 32, 32), 52);
  assert.equal(R.autoStartLoad(6, 12, 4), 6);
  assert.equal(R.autoStartLoad(6, 12, 0), 6);
});

test('the clock stepping back: a first seen or a start dated ahead of now counts as nothing yet', () => {
  // a ticket first seen in the future (the clock went back): counted again from now, not stable
  const ahead = base();
  ahead.state.tickets['a-01'] = { first: T0 + 10 * MIN, last: T0 - MIN, waited: true };
  assert.equal(started(ahead), null);
  assert.equal(decide(ahead).state.tickets['a-01'].first, T0);
  // starts dated ahead of now don't fill the hour
  assert.equal(started(base({ startsAt: [1, 2, 3, 4].map((m) => T0 + m * MIN) })), 'a-01');
});

test('waited for room: a gap in the ticks starts it again, as the stable count does', () => {
  const gap = base({ mode: 'when-freed' });
  gap.state.tickets['a-01'].last = T0 - K.gap_ms - 1000;
  const d = decide(gap);
  assert.equal(d.state.tickets['a-01'].waited, false, 'room now, and the wait before the gap is not this run of readiness');
  assert.equal(d.start, null);
});

test('IT-1: a live thread session holds a worker slot: with them the cap is full, and the next ticket waits', () => {
  const capped = { caps: { max_active_tickets: 3, max_active_per_component: null } };
  assert.equal(started(base({ ...capped, sessions: 1 })), 'a-01', '1 worker and 1 session under 3');
  const d = decide(base({ ...capped, sessions: 2 }));
  assert.equal(d.start, null);
  assert.match(refusal('a-01', base({ ...capped, sessions: 2 })), /^3\/3 workers \(2 live thread sessions among them\), at max_active_tickets$/);
  assert.equal(started(base({ ...capped, sessions: 'two' })), 'a-01', 'a count that is not one is none');
});
