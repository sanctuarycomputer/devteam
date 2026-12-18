// ticket drop (kit-1846): a ticket that will never be built is closed for good with the reason and the
// record that settled it. Its superseded_by names that record, so every reader that skips a closed
// ticket skips it; its dropped record says why. Reopened only by the supervisor, with both fields. Its
// refusals are in ticket-drop.refusals.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const first = (s) => /[a-z]-\d{8}-\d{9}-[a-z0-9-]+/.exec(s)?.[0];

function fleet(name) {
  const F = fleetFixture(name);
  const { old } = F;
  F.sup = (args) => F.ok(old, args, SUP);
  F.try = (args, env = SUP) => F.run(old, args, env);
  F.owner = (args) => F.ok(old, args, {});
  F.ticket = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['its check passes in CI'], notes: 'upkeep', ...extra })]);
  // refused, with its words in err or out
  F.refused = (args, env = SUP) => { const r = F.try(args, env); assert.notEqual(r.status, 0, `${args.join(' ')} should be refused: ${r.out}`); return `${r.err}\n${r.out}`; };
  F.active = (id) => !json(F.sup(['ticket', 'show', id])).superseded_by && JSON.stringify(json(F.sup(['ready', '--json']))).includes(id);
  return F;
}

test('ticket drop: a ticket whose hold lifted with the answer is closed for good, and every reader leaves it', () => {
  const F = fleet('drop-closes');
  const { old } = F;
  try {
    F.ticket('ch-01-stub');
    const q = first(F.sup(['ask', '--blocks', 'ch-01-stub', '--question', 'Should we build the stub?', '--recommendation', 'yes', '--stake', '3', '--urgency', '3']));
    F.sup(['ticket', 'hold', 'ch-01-stub', '--reason', 'waits on the answer', '--for', q, '--whole', 'all of it turns on the answer']);
    F.owner(['answer', q, 'No']);
    // the case reported: its cause answered, its move asks to release it
    assert.equal(json(F.sup(['moves', '--json'])).moves.find((m) => m.subject === 'ticket:ch-01-stub')?.move, 'release');

    // C1a: dropped, with what settled it
    assert.match(F.sup(['ticket', 'drop', 'ch-01-stub', '--reason', 'the owner said no to the stub', '--refs', q]), /^dropped ch-01-stub: the owner said no to the stub/);
    const names = (s) => s.includes('ch-01-stub');
    // C1b-C1f: no move, finding, ready line, wait or count names it (one assertion, so a mutant shows which)
    const d = json(F.sup(['dashboard-data']));
    const leaks = {
      moves: names(F.sup(['moves', '--json'])),
      findings: names(JSON.stringify(json(F.sup(['metrics', '--json'])).findings)),
      ready: names(F.sup(['ready', '--json'])) || names(F.sup(['ready'])),
      waits: names(JSON.stringify(json(F.sup(['waits', '--json'])).tickets)),
      counts: names(JSON.stringify([d.progress.tickets, d.critical_path, d.upkeep.chores])) || names(F.sup(['roadmap', '--json'])),
    };
    assert.deepEqual(leaks, { moves: false, findings: false, ready: false, waits: false, counts: false }, 'no reader names it');
    // C1g: its hold is gone; show says dropped, by whom and why
    const t = json(F.sup(['ticket', 'show', 'ch-01-stub']));
    assert.equal(t.held, null, 'its hold is gone');
    assert.deepEqual(t.dropped, { why: 'the owner said no to the stub', refs: [q] });
    assert.equal(t.superseded_by, q);
    const u = t.updates.at(-1);
    assert.ok(u.by === 'supervisor' && u.dropped, `the drop is the supervisor's line: ${JSON.stringify(u)}`);
    // C1h: history says dropped, by whom and why; status says so on its row
    assert.match(F.sup(['history', 'ch-01-stub']), /act\s+supervisor\s+dropped ticket ch-01-stub: the owner said no to the stub/);
    assert.match(F.sup(['status']), /ch-01-stub.*\[dropped: the owner said no to the stub\]/);
    assert.equal(json(F.sup(['status', '--json'])).tickets.find((x) => x.id === 'ch-01-stub').dropped.why, 'the owner said no to the stub');
    // C1i: the graph stays valid
    const v = F.try(['validate']);
    assert.equal(v.status, 0, v.out);
    assert.doesNotMatch(v.out, /ticket\.dropped/, 'the schema knows the field');
  } finally { F.done(); }
});

test('ticket drop: reopened only by the supervisor, with both fields; never written by hand', () => {
  const F = fleet('drop-reopen');
  try {
    F.ticket('ch-01-x');
    const ref = first(F.sup(['observe', '--subject', 'ch-01-x', '--kind', 'note', '--detail', 'nobody needs it now']));
    // C4a: a hand-written drop is refused
    assert.match(F.refused(['ticket', 'set', 'ch-01-x', '--json', JSON.stringify({ superseded_by: ref, dropped: { why: 'x', refs: [ref] } })]), /a ticket is dropped with its checks: ticket drop ch-01-x/);
    F.sup(['ticket', 'drop', 'ch-01-x', '--reason', 'nobody needs it', '--refs', ref]);
    // C4b: only the supervisor reopens, and with both fields
    assert.match(F.refused(['ticket', 'set', 'ch-01-x', '--json', '{"superseded_by": null, "dropped": null}'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'chores' }), /only the supervisor reopens a dropped ticket/);
    assert.match(F.refused(['ticket', 'set', 'ch-01-x', '--json', '{"dropped": null}']), /reopen ch-01-x with both: \{"superseded_by": null, "dropped": null\}/);
    F.sup(['ticket', 'set', 'ch-01-x', '--json', '{"superseded_by": null, "dropped": null}']);
    assert.ok(F.active('ch-01-x'), 'open again');
    // C4d: an older kit's reopen ({"superseded_by": null} alone, written past this graphEdit) leaves dropped
    // set on an open ticket: it reads open, shows no drop, and drops again
    F.sup(['ticket', 'drop', 'ch-01-x', '--reason', 'nobody needs it', '--refs', ref]);
    const d = new Date();
    fs.appendFileSync(path.join(F.old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ type: 'ticket', op: 'set', id: 'ch-01-x', superseded_by: null, at: d.toISOString(), by: 'supervisor' }));
    assert.ok(F.active('ch-01-x'), 'open after the older reopen');
    assert.equal(json(F.sup(['status', '--json'])).tickets.find((x) => x.id === 'ch-01-x').dropped, undefined, 'no drop shown');
    assert.match(F.sup(['ticket', 'drop', 'ch-01-x', '--reason', 'still nobody needs it', '--refs', ref]), /^dropped ch-01-x: still nobody needs it/);
    // C4e: a dropped ticket is superseded by a ticket in one line, dropped null with it
    F.ticket('ch-03-new');
    F.sup(['ticket', 'set', 'ch-01-x', '--json', '{"superseded_by": "ch-03-new", "dropped": null}']);
    const sx = json(F.sup(['ticket', 'show', 'ch-01-x']));
    assert.deepEqual([sx.superseded_by, sx.dropped], ['ch-03-new', null]);
    // C4c: a superseded_by naming no ticket, with no drop, is still a validate error
    F.sup(['ticket', 'add', 'ch-02-y', '--json', JSON.stringify({ title: 'y', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/y/**'], done_when: ['its check passes in CI'], notes: 'n' })]);
    const v = F.run(F.old, ['ticket', 'set', 'ch-02-y', '--json', JSON.stringify({ superseded_by: ref })], SUP);
    const val = F.try(['validate']);
    assert.ok(v.status !== 0 || /superseded_by "o-\S+" does not exist/.test(val.out), `${v.err} ${val.out}`);
  } finally { F.done(); }
});
