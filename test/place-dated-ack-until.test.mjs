// An observation's place (placeOf, on its card in dashboard-data) says a finding is set aside for as
// long as metrics hides it: a dated ack (ack --next --by, kit-297) until its own until, capped at
// ACK_BY_MAX_DAYS from when it was written as metrics caps it; an ack without one for
// finding_ack_hours (kit-1382).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const H = 3600000;
const DAY = 24 * H;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
// A line as the kit would have written it agoMs ago, in its writer's file; each line its own agoMs.
function handFor(F) {
  const logDir = path.join(F.old, 'docs/devteam/run/log');
  return (o, agoMs) => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `o-${stamp(d)}-supervisor`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...o, id, at: d.toISOString(), by: 'supervisor' }));
    return { id, at: d.toISOString() };
  };
}
// a metrics finding's observation, as observeFindings writes it, found agoMs ago
const observed = (hand, kind, subject, agoMs) => hand({ type: 'observation', source: 'metrics', detector: 'metrics', subject, kind, detail: 'quiet', source_key: `metrics:${kind}:${subject}` }, agoMs).id;
// an ack of it written agoMs ago (extra: a dated ack's fields, or another source)
const acked = (hand, kind, subject, id, agoMs, extra = {}) => { const a = hand({ type: 'observation', source: 'ack', kind: 'finding-ack', subject: `${kind} ${subject}`, detail: `waiting on ${subject}`, source_ref: `metrics:${kind}:${subject}`, refs: [id], ...extra }, agoMs); return { ack: a.id, ackAt: Date.parse(a.at) }; };
// a stale-worker finding and one ack of it
function finding(hand, worker, foundAgo, ackAgo, extra = {}) {
  const id = observed(hand, 'stale-worker', worker, foundAgo);
  return { id, ...acked(hand, 'stale-worker', worker, id, ackAgo, extra) };
}
const placesOf = (F) => { const d = json(F.ok(F.old, ['dashboard-data'])); return (id) => d.ooda.observations.find((o) => o.id === id)?.place; };

let F;
let place;
const until = new Date(Date.now() + 3 * DAY).toISOString();
const rows = {};
before(() => {
  F = fleetFixture('place-dated-ack');
  const hand = handFor(F);
  // dated, 2 days old, until 3 days ahead
  rows.dated = finding(hand, 'w-01-a', 3 * DAY, 2 * DAY, { next: 'restart the worker', until });
  // undated, 25 h old: past the 24 h window
  rows.stale = finding(hand, 'w-02-b', 3 * DAY + 1000, 25 * H);
  // undated, 1 h old
  rows.fresh = finding(hand, 'w-03-c', 3 * DAY + 2000, 1 * H);
  // dated with a hand-edited until 20 days after it was written
  rows.far = finding(hand, 'w-04-d', 3 * DAY + 3000, 1 * DAY, { next: 'later', until: new Date(Date.now() + 19 * DAY).toISOString() });
  // an older live dated ack and a newer undated one, 25 h old, past its window (final-1 M1)
  rows.both = finding(hand, 'w-06-f', 3 * DAY + 4000, 2 * DAY + 5000, { next: 'restart it', until });
  rows.both.newer = acked(hand, 'stale-worker', 'w-06-f', rows.both.id, 25 * H + 5000).ack;
  // dated, 3 days old, its until a day ago (final-1 M2)
  rows.gone = finding(hand, 'w-07-g', 3 * DAY + 6000, 3 * DAY - 7000, { next: 'x', until: new Date(Date.now() - DAY).toISOString() });
  // an until on an ack not written by ack, 25 h old: the window applies (final-1 M2)
  rows.other = finding(hand, 'w-08-h', 3 * DAY + 8000, 25 * H + 8000, { source: 'supervisor', next: 'x', until });
  // a move (a ready ticket, written 10 h ago: start-worker, since then) and its findings; a dated ack
  // written before its since is an earlier move's, one after it is this move's (final-1 I1)
  hand({ type: 'ticket', id: 'ch-01-start', title: 'start it', feature: 'chores', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['its check passes'] }, 10 * H);
  rows.move = json(F.ok(F.old, ['moves', '--json'])).moves.find((m) => m.subject === 'ticket:ch-01-start');
  const subject = `${rows.move?.subject} ${rows.move?.move}:${rows.move?.ref?.id ?? ''}`;
  rows.earlier = { id: observed(hand, 'move-stalled', subject, 5 * H) };
  Object.assign(rows.earlier, acked(hand, 'move-stalled', subject, rows.earlier.id, 11 * H, { next: 'start it', until }));
  rows.later = { id: observed(hand, 'move-owed', subject, 5 * H + 1000) };
  Object.assign(rows.later, acked(hand, 'move-owed', subject, rows.later.id, 2 * H, { next: 'start it', until }));
  place = placesOf(F);
});
after(() => F?.done());

test('a dated ack 2 days old is still set aside, until its own until', { timeout: 120000 }, () => {
  assert.deepEqual(place(rows.dated.id), { state: 'set-aside', ref: rows.dated.ack, why: 'waiting on w-01-a', until });
});

test('an undated ack past finding_ack_hours sets nothing aside', { timeout: 120000 }, () => {
  assert.equal(place(rows.stale.id)?.state, 'new');
});

test('an undated ack keeps the finding_ack_hours window', { timeout: 120000 }, () => {
  assert.deepEqual(place(rows.fresh.id), { state: 'set-aside', ref: rows.fresh.ack, why: 'waiting on w-03-c', until: new Date(rows.fresh.ackAt + 24 * H).toISOString() });
});

test('a dated ack is set aside at most 7 days from when it was written, as metrics caps it', { timeout: 120000 }, () => {
  assert.deepEqual(place(rows.far.id), { state: 'set-aside', ref: rows.far.ack, why: 'waiting on w-04-d', until: new Date(rows.far.ackAt + 7 * DAY).toISOString() });
});

test('a dated ack whose until is no time sets nothing aside, and the dashboard still reads', { timeout: 120000 }, () => {
  const G = fleetFixture('place-bad-until');
  try {
    const row = finding(handFor(G), 'w-05-e', 2 * DAY, 1 * H, { next: 'x', until: 'not a time' });
    assert.equal(placesOf(G)(row.id)?.state, 'new');
  } finally { G.done(); }
});

test('any live ack sets aside, the newest of them: an older dated ack outlives a newer expired one', { timeout: 120000 }, () => {
  assert.deepEqual(place(rows.both.id), { state: 'set-aside', ref: rows.both.ack, why: 'waiting on w-06-f', until });
});

test('a dated ack past its own until sets nothing aside', { timeout: 120000 }, () => {
  assert.equal(place(rows.gone.id)?.state, 'new');
});

test('an until on an ack not written by ack is ignored: the window applies', { timeout: 120000 }, () => {
  assert.equal(place(rows.other.id)?.state, 'new');
});

test('a move finding\'s dated ack written before the move\'s since sets nothing aside; one after it does', { timeout: 120000 }, () => {
  assert.equal(rows.move?.move, 'start-worker', 'the ticket has its move');
  const since = Date.parse(rows.move.since);
  assert.ok(rows.earlier.ackAt < since && since < rows.later.ackAt, `the acks fall either side of the move's since ${rows.move.since}`);
  assert.equal(place(rows.earlier.id)?.state, 'new', 'an earlier move\'s ack');
  assert.deepEqual(place(rows.later.id), { state: 'set-aside', ref: rows.later.ack, why: `waiting on ${rows.move.subject} start-worker:`, until });
});
