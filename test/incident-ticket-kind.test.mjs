// kit-820: an incident fix is always a fix ticket, so its release and check are followed. The
// supervisor decides incident-fix for a ticket id and the kit follows only a ticket of kind fix to
// its release and check (the Overview's story of the fix): deciding a fix for an existing ticket of
// another kind is refused, and so is adding, or changing to, another kind a ticket a live
// incident-fix decision names. A corrected decision names nothing any more.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const body = (kind, title = 'payment errors') => JSON.stringify({ title, feature: 'chores', component: 'bill', kind, size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['billing/**'], done_when: ['no payment errors'] });

// an open incident (a problem with fingerprints, written by hand: sensors are not what this tests),
// and incident-fix raised to rung 3 at its scope by the owner, so a fix is decided without asking
function incident(F) {
  const { old, ok } = F;
  const at = new Date().toISOString();
  const pid = `p-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
  const logDir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(logDir, { recursive: true });
  fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', type: 'problem', title: 'payment errors', severity: 1, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web', id: pid, at, by: 'supervisor' }));
  const q = ok(old, ['ask', ...RATE, '--class', 'incident-fix', '--blocks', pid, '--question', 'Fix the payment errors?', '--recommendation', 'fix it', '--no-default', 'the test waits for the owner'], SUP);
  ok(old, ['answer', q, 'fix it', '--autonomy', '3', '--scope', 'sev:low']);
  return pid;
}
// a line written by hand into the supervisor's log (an id in obj wins over the one made here); returns its id
function hand(F, prefix, obj, ms = 0) {
  const at = new Date(Date.now() + ms).toISOString();
  const made = `${prefix}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
  fs.appendFileSync(path.join(F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), line({ op: 'new', id: made, ...obj, at, by: 'supervisor' }));
  return obj.id ?? made;
}
const decisions = (F) => json(F.ok(F.old, ['log', '--type', 'decision', '--json'])).filter((d) => d.class === 'incident-fix');
const kindOf = (F, id) => json(F.ok(F.old, ['ticket', 'show', id])).kind;

test('incident kind A1: an incident fix decided for an existing ticket that isn\'t kind fix is refused', () => {
  const F = fleetFixture('incident-kind-a1');
  const { old, ok, run } = F;
  try {
    const pid = incident(F);
    ok(old, ['ticket', 'add', 'bill-02-retry', '--json', body('chore', 'retry payments')], SUP);
    ok(old, ['ticket', 'add', 'bill-03-cards', '--json', body('build', 'card payments')], SUP);
    for (const [tid, kind] of [['bill-02-retry', 'chore'], ['bill-03-cards', 'build']]) {
      const r = run(old, ['decide', '--class', 'incident-fix', '--refs', pid, tid, '--', 'fix the payment errors'], SUP);
      assert.notEqual(r.status, 0, `a fix decided for the ${kind} ticket ${tid}`);
      assert.match(r.err, new RegExp(`${tid} is a ${kind} ticket[\\s\\S]*name a new id[\\s\\S]*kind fix[\\s\\S]*--decision`), `${tid}: says to name a new id and add it as kind fix with --decision`);
    }
    // a watch decision names no ticket; one that names a ticket of another kind is refused too
    const w = run(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-02-retry', '--', 'watch the payment errors'], SUP);
    assert.notEqual(w.status, 0, 'a watch naming a chore ticket');
    assert.match(w.err, /bill-02-retry is a chore ticket/);
    assert.deepEqual(decisions(F), [], 'nothing was decided');
    // the way it says: a new id, decided, then added as kind fix with the decision
    const d = ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-04-payment-fix', '--', 'fix the payment errors'], SUP).trim();
    ok(old, ['ticket', 'add', 'bill-04-payment-fix', '--json', body('fix'), '--decision', d], SUP);
    assert.equal(kindOf(F, 'bill-04-payment-fix'), 'fix');
    // the non-fix ticket named after a new id is refused too: every ref is read
    const second = run(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-11-new', 'bill-02-retry', '--', 'fix the payment errors'], SUP);
    assert.notEqual(second.status, 0, 'a chore ticket named second');
    assert.match(second.err, /bill-02-retry is a chore ticket/);
    assert.equal(decisions(F).length, 1, 'only the fix for the new id was decided');
  } finally { F.done(); }
});

test('incident kind A2: a ticket a live incident-fix decision names is added and kept only as kind fix', () => {
  const F = fleetFixture('incident-kind-a2');
  const { old, ok, run } = F;
  try {
    const pid = incident(F);
    const d = ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-05-fix', '--', 'fix the payment errors'], SUP).trim();
    for (const kind of ['chore', 'build', 'spike', 'contract', 'integration']) {
      const r = run(old, ['ticket', 'add', 'bill-05-fix', '--json', body(kind)], SUP);
      assert.notEqual(r.status, 0, `added as kind ${kind}`);
      assert.match(r.err, new RegExp(`bill-05-fix is named by incident-fix decision ${d}[\\s\\S]*kind fix[\\s\\S]*--decision ${d}`), `kind ${kind}: names the decision and says to add it as kind fix`);
    }
    assert.equal(run(old, ['ticket', 'show', 'bill-05-fix']).status === 0, false, 'nothing was added');
    ok(old, ['ticket', 'add', 'bill-05-fix', '--json', body('fix'), '--decision', d], SUP);
    for (const kind of ['chore', 'build', 'spike', 'contract', 'integration']) {
      const r = run(old, ['ticket', 'set', 'bill-05-fix', '--json', JSON.stringify({ kind })], SUP);
      assert.notEqual(r.status, 0, `set to kind ${kind}`);
      assert.match(r.err, new RegExp(`bill-05-fix is named by incident-fix decision ${d}[\\s\\S]*kind fix`), `set to ${kind}: names the decision`);
    }
    assert.equal(kindOf(F, 'bill-05-fix'), 'fix', 'still a fix ticket');
    ok(old, ['ticket', 'set', 'bill-05-fix', '--json', JSON.stringify({ notes: 'the payment retry' })], SUP);
    // a ticket of another kind a live decision names (added before this kit, or in the same moment as
    // the decision; written by hand): a set that keeps its kind works, a change to another is refused
    const d3 = ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-12-old-chore', '--', 'fix the payment errors in the old chore'], SUP).trim();
    hand(F, 't', { type: 'ticket', id: 'bill-12-old-chore', title: 'old chore', feature: 'chores', component: 'bill', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['billing/**'], done_when: ['no payment errors'], notes: 'a chore' });
    ok(old, ['ticket', 'set', 'bill-12-old-chore', '--json', JSON.stringify({ kind: 'chore', notes: 'kept as it was' })], SUP);
    const moved = run(old, ['ticket', 'set', 'bill-12-old-chore', '--json', JSON.stringify({ kind: 'build' })], SUP);
    assert.notEqual(moved.status, 0, 'a decided chore changed to build');
    assert.match(moved.err, new RegExp(`bill-12-old-chore is named by incident-fix decision ${d3}`));
    // a decision whose recorded authority doesn't hold (an answer no question gave; written by hand)
    // names nothing either
    hand(F, 'd', { type: 'decision', class: 'incident-fix', scope: 'sev:low', what: 'fix the payment errors', refs: [pid, 'bill-13-lapsed'], reversible: true, authority: 'answer', approved_by: 'q-20990101-000000000-supervisor' });
    ok(old, ['ticket', 'add', 'bill-13-lapsed', '--json', body('chore')], SUP);
    // a corrected decision names nothing: its ticket may be added, or changed to, another kind
    // (on the owner's standing rule, which a correction doesn't take back as it takes back the rung,
    // so the decision is out of the guard for being corrected and for nothing else)
    const rule = /k-\S+/.exec(ok(old, ['knowledge', 'add', '--kind', 'preference', '--statement', 'Fix payment errors without asking.', '--scope', 'class:incident-fix', '--owner']))[0];
    const d2 = ok(old, ['decide', '--class', 'incident-fix', '--approved', rule, '--refs', pid, 'bill-06-fix', 'bill-07-later', '--', 'fix the payment errors in the retry'], SUP).trim();
    assert.equal(json(ok(old, ['log', '--id', d2, '--json']))[0].authority, 'standing-rule');
    ok(old, ['ticket', 'add', 'bill-06-fix', '--json', body('fix'), '--decision', d2], SUP);
    const live = run(old, ['ticket', 'add', 'bill-07-later', '--json', body('chore')], SUP);
    assert.notEqual(live.status, 0, 'refused while live');
    assert.match(live.err, new RegExp(`named by incident-fix decision ${d2}`), 'refused while live');
    ok(old, ['correct', d2, '--reason', 'the retry is not the cause']);
    ok(old, ['ticket', 'add', 'bill-07-later', '--json', body('chore')], SUP);
    ok(old, ['ticket', 'set', 'bill-06-fix', '--json', JSON.stringify({ kind: 'chore' })], SUP);
    assert.equal(kindOf(F, 'bill-07-later'), 'chore');
    assert.equal(kindOf(F, 'bill-06-fix'), 'chore');
  } finally { F.done(); }
});

test('incident kind A3: a ticket no incident-fix decision names is added and decided about as before', () => {
  const F = fleetFixture('incident-kind-a3');
  const { old, ok } = F;
  try {
    // no incident at all
    ok(old, ['ticket', 'add', 'bill-08-export', '--json', body('chore', 'export')], SUP);
    ok(old, ['ticket', 'set', 'bill-08-export', '--json', JSON.stringify({ kind: 'build' })], SUP);
    ok(old, ['ticket', 'set', 'bill-08-export', '--json', JSON.stringify({ kind: 'chore' })], SUP);
    assert.equal(kindOf(F, 'bill-08-export'), 'chore');
    // beside a live incident-fix decision that names another ticket
    const pid = incident(F);
    const d = ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-09-fix', '--', 'fix the payment errors'], SUP).trim();
    ok(old, ['ticket', 'add', 'bill-09-fix', '--json', body('fix'), '--decision', d], SUP);
    ok(old, ['ticket', 'add', 'bill-10-invoices', '--json', body('build', 'invoices')], SUP);
    ok(old, ['ticket', 'set', 'bill-10-invoices', '--json', JSON.stringify({ kind: 'chore' })], SUP);
    ok(old, ['ticket', 'set', 'bill-08-export', '--json', JSON.stringify({ kind: 'build' })], SUP);
    assert.equal(kindOf(F, 'bill-10-invoices'), 'chore');
    // decided about as before: a fix decided again for an existing fix ticket, a watch with no ticket,
    // and another class's decision naming a chore ticket
    ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-09-fix', '--', 'fix the payment errors, decided again'], SUP);
    ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, '--', 'watch the payment errors'], SUP);
    // a ref that is a record but no ticket (an observation the call cites) is let through, as today
    const o = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the payment errors began at the deploy'], SUP).split('\n')[0].trim();
    ok(old, ['decide', '--class', 'incident-fix', '--refs', pid, 'bill-14-retry-fix', o, '--', 'fix the payment errors in the retry'], SUP);
    ok(old, ['decide', '--class', 'add-ticket', '--refs', 'bill-10-invoices', '--', 'add the invoices chore'], SUP);
    assert.equal(decisions(F).length, 4, 'four incident-fix decisions logged');
    // a decision of another class naming a ticket refuses nothing
    ok(old, ['ticket', 'set', 'bill-10-invoices', '--json', JSON.stringify({ kind: 'build' })], SUP);
    assert.equal(kindOf(F, 'bill-10-invoices'), 'build');
  } finally { F.done(); }
});
