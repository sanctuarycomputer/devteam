// Recurring failures (kit-168): upkeep.recurring in the dashboard data and the peek.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, closed, DASH, DAY, group, HOUR, iso, ISO, J, PEEK_SHAPE, REGISTERED, schemaErrors, setup, str, time } from './lib/kit-1202-recurring-failures.mjs';

const DASHBOARD_SHAPE = closed({
  entries: {
    type: 'array',
    items: closed({
      name: str, title: str, what: str, kind: { enum: ['check', 'chore'] }, by: { enum: ['supervisor', 'worker', null] },
      every: str, on: { type: ['string', 'integer', 'null'] }, at: { type: ['string', 'null'] },
      state: { enum: ['passing', 'failing', 'due', 'started', 'overdue', 'held', 'never'] }, fails_in_a_row: { type: 'integer', minimum: 0 },
      last: { type: ['object', 'null'], properties: { status: { enum: ['pass', 'fail', 'error', 'started', 'done', 'nothing', 'abandoned'] }, at: time, seconds: { type: ['number', 'null'], minimum: 0 }, excerpt: { type: ['string', 'null'], maxLength: 200 } }, required: ['status', 'at', 'seconds', 'excerpt'], additionalProperties: false },
      next_at: { type: ['string', 'null'], pattern: ISO }, ticket: { type: ['string', 'null'] }, registered: REGISTERED,
      signals: { type: 'array', items: closed({ kind: { enum: ['flapping', 'erroring', 'slow', 'failing-long', 'idle', 'overdue', 'quiet'] }, since: time, text: str, may: str, evidence: { type: 'array', minItems: 1, items: { type: 'string', pattern: '^o-' } } }) },
    }),
  },
  builtin: { type: 'array', items: closed({ name: { enum: ['retro', 'research', 'kit-sync', 'sensors', 'prune'] }, every: str, last_at: { type: ['string', 'null'], pattern: ISO }, next_at: { type: ['string', 'null'], pattern: ISO }, next_due: { type: ['string', 'null'], pattern: ISO }, state: { enum: ['ok', 'due', 'overdue', null] }, overdue_days: { type: ['integer', 'null'], minimum: 0 }, note: { type: 'string', minLength: 1 }, setting: { enum: ['retro_every_days', 'research_every_days', 'upstream_check_hours', null] } }) },
  proposals: { type: 'array', items: closed({ qid: { type: 'string', pattern: '^q-' }, name: str, title: str, asked_at: time, status: { enum: ['open', 'registering', 'stopping'] } }) },
});

// ===== A7: dashboard-data and peek =====

const sameShape = (want, got, where) => {
  for (const [k, v] of Object.entries(want)) {
    assert.ok(Object.hasOwn(got ?? {}, k), `${where} has ${k}`);
    if (got[k] !== null && v !== null) assert.equal(Array.isArray(got[k]) ? 'array' : typeof got[k], Array.isArray(v) ? 'array' : typeof v, `${where}.${k}'s type`);
  }
};

const A7 = group(() => {
  const CF = check({ every: '6h', title: 'CF fails' });
  const F = setup('a7', { ok: check({ every: '1d' }), nv: check({ every: '1w', on: 'mon' }) });
  const landed = Date.now() - 3 * DAY + 60000;
  const qid = F.registerYes('cf', CF, landed);
  F.onMain((j) => { j.cf = CF; }, landed);
  const t0 = Date.now() - 2 * DAY;
  for (const [i, s] of ['pass', 'fail', 'error', 'fail'].entries()) F.addRun('cf', { slot: F.dueOf('cf').slot, at: t0 + i * 7 * HOUR, status: s, seconds: 2, excerpt: `run ${i}` });
  F.addRun('ok', { slot: F.dueOf('ok').slot, at: Date.now() - HOUR, status: 'pass', seconds: 3.5, excerpt: 'all good' });
  F.addRun('ok', { slot: F.dueOf('ok').slot, at: Date.now() - 60000, status: 'fail', by: 'ops-09-x' });
  F.hand('supervisor', { type: 'observation', source: 'supervisor', kind: 'retro', subject: 'project', detail: 'retro' }, Date.now() - DAY);
  const rec = F.data().upkeep?.recurring;
  // 19 more runs of cf, all older than its four, for the peek's cap
  for (let i = 0; i < 19; i++) F.addRun('cf', { slot: iso(t0 - DAY / 2 + i * 60000), at: t0 - DAY / 2 + i * 60000 + 1000, status: i % 2 ? 'pass' : 'fail', seconds: 1, excerpt: `old ${i}` });
  return Object.assign(F, { rec, qid });
});
test("A7a: upkeep.recurring.entries lists main's checks, and the whole of upkeep.recurring meets the contract's shape", () => {
  const F = A7();
  assert.deepEqual(F.rec?.entries?.map((e) => e.name), ['cf', 'nv', 'ok']);
  assert.deepEqual(schemaErrors(DASHBOARD_SHAPE, F.rec, 'upkeep.recurring'), []);
  assert.deepEqual(F.rec.entries.map((e) => e.registered?.qid ?? null), [F.qid, null, null], 'registered from the answered landing, else null');
});

// final-1b F3: a counted line whose slot doesn't parse is no run, so the peek and the dashboard still answer
test('A7m: a counted line with a slot that does not parse is skipped by the peek and the dashboard', () => {
  const F = setup('a7m', { cm: check({ every: '1d' }) });
  F.addRun('cm', { slot: F.dueOf('cm').slot, at: Date.now() - 10 * 60000, status: 'fail' });
  F.addRun('cm', { slot: 'not a time', at: Date.now() - 5 * 60000, status: 'pass' });
  const p = F.dt(['peek', 'recurring', 'cm', '--json']);
  assert.equal(p.status, 0, `the peek answers: ${p.text}`);
  assert.deepEqual(JSON.parse(p.out).runs.map((r) => r.status), ['fail']);
  const e = F.data().upkeep.recurring.entries.find((x) => x.name === 'cm');
  assert.deepEqual([e.state, e.fails_in_a_row], ['failing', 1]);
});

// task-7 review F1: a counted line with a longer excerpt (written by hand) still meets the shape
test("A7e: an entry's last.excerpt is at most its last 200 characters, as the peek's are", () => {
  const F = setup('a7e', { ce: check({ every: '1d' }) });
  const long = 'x'.repeat(100) + 'y'.repeat(200);
  F.addRun('ce', { slot: F.dueOf('ce').slot, at: Date.now() - 5 * 60000, status: 'fail', excerpt: long });
  const e = F.data().upkeep.recurring.entries.find((x) => x.name === 'ce');
  assert.equal(e.last.excerpt, 'y'.repeat(200));
});

test('A7s: each entry has its state, last result and fails_in_a_row, counting only the supervisor\'s lines', () => {
  const by = Object.fromEntries((A7().rec?.entries ?? []).map((e) => [e.name, e]));
  assert.deepEqual([by.cf?.state, by.cf?.fails_in_a_row, by.cf?.last?.status, by.cf?.last?.excerpt], ['failing', 3, 'fail', 'run 3']);
  assert.deepEqual([by.ok.state, by.ok.fails_in_a_row, by.ok.last.status, by.ok.last.seconds], ['passing', 0, 'pass', 3.5]);
  assert.deepEqual([by.nv.state, by.nv.last], ['never', null]);
  assert.deepEqual([by.cf.kind, by.cf.by, by.cf.every, by.nv.on, by.cf.title], ['check', null, '6h', 'mon', 'CF fails']);
});

test("A7n: each entry's next_at is recurring due's next", () => {
  const F = A7();
  const due = F.due().checks;
  const got = (F.rec?.entries ?? []).map((e) => [e.name, e.next_at]);
  const sec = (t) => (t ? new Date(t).toISOString().slice(0, 19) + 'Z' : t);
  assert.deepEqual(got, due.map((c) => [c.name, sec(c.next)]).sort());
});

test('A7i: builtin rows for retro, research, kit-sync, sensors and prune, each with its note and setting, in the fixture\'s shape', () => {
  const r = A7().rec;
  assert.deepEqual(r?.builtin?.map((b) => [b.name, b.setting, b.every]), [['retro', 'retro_every_days', '7d'], ['research', 'research_every_days', '7d'], ['kit-sync', 'upstream_check_hours', '24h'], ['sensors', null, 'each cycle'], ['prune', null, '1d']]);
  for (const b of r.builtin) { sameShape(DASH.builtin[0], b, `builtin ${b.name}`); assert.ok(typeof b.note === 'string' && b.note.length > 10, `${b.name} has a note`); }
  const retro = r.builtin[0];
  assert.equal(Date.parse(retro.next_at) - Date.parse(retro.last_at), 7 * DAY, J(retro));
  assert.ok(Array.isArray(r.proposals));
});

test("A7b: peek recurring <name> --json gives the name, the entry with registered, and runs in peek.json's shape", () => {
  const F = A7();
  const p = JSON.parse(F.ok(['peek', 'recurring', 'cf', '--json']));
  assert.deepEqual(schemaErrors(PEEK_SHAPE, p, 'peek'), []);
  assert.deepEqual([p.name, p.entry.run, p.entry.registered?.qid, Object.hasOwn(p.entry, 'on')], ['cf', 'true', F.qid, false]);
});

test('A7c: the peek has the last 20 of 23 runs, newest first', () => {
  const p = JSON.parse(A7().ok(['peek', 'recurring', 'cf', '--json']));
  assert.equal(p.runs?.length, 20, 'the last 20 of 23');
  const ats = p.runs.map((x) => x.at);
  assert.deepEqual(ats, [...ats].sort().reverse(), 'newest first');
  assert.equal(p.runs[0].excerpt, 'run 3');
});

test('A7x: peek recurring of a job not on main fails (the dashboard gets a 404)', () => {
  assert.notEqual(A7().dt(['peek', 'recurring', 'nope', '--json']).status, 0, 'no such job');
});
