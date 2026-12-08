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
    const id = `o-${stamp(d)}-supervisor`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...o, id, at: d.toISOString(), by: 'supervisor' }));
    return { id, at: d.toISOString() };
  };
}
// a metrics finding's observation, and an ack of it written ackAgo ago (extra: a dated ack's fields)
function finding(hand, worker, foundAgo, ackAgo, extra = {}) {
  const key = `metrics:stale-worker:${worker}`;
  const { id } = hand({ type: 'observation', source: 'metrics', detector: 'metrics', subject: worker, kind: 'stale-worker', detail: 'quiet', source_key: key }, foundAgo);
  const ack = hand({ type: 'observation', source: 'ack', kind: 'finding-ack', subject: `stale-worker ${worker}`, detail: `waiting on ${worker}`, source_ref: key, refs: [id], ...extra }, ackAgo);
  return { id, ack: ack.id, ackAt: Date.parse(ack.at) };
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
