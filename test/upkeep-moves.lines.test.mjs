// Fleet moves read from lines written by hand: held hours, lines set aside, a new held Upkeep, a re-point.
// Its fleet is in ./lib/upkeep-moves-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line } from './lib/kit.mjs';
import { SUP, setup } from './lib/upkeep-moves-fixture.mjs';

// Review 15 N1: held hours count by move period, not by op: one op made a move again after each undo
// (drain --move, park --move over it, unpark, drain --move, twice) counts each period in full.
test('one op made a move again after each undo counts every period of held hours', () => {
  const F = setup('cycled-reused');
  const { old, run, G } = F;
  try {
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
    const D = 'f-20261101-000000031';
    const set = (h, hold) => fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(h), by: 'owner', channel: 'cli', hold }));
    // the park move made over it reuses one op too (by hand), so counting by op, not by period, counts
    // one period of each op and reads under 12 hours
    const M = 'f-20261101-000000041';
    for (const [from, park, undo] of [[17.5, 11.75, 11.7], [11.6, 5.85, 5.8]]) {
      set(from, { mode: 'drain', reason: 'moving', fleet: D, move: true, prior: { mode: 'run' } });
      set(park, { mode: 'park', reason: 'moving', fleet: M, move: true, prior: { mode: 'drain', fleet: D } });
      set(undo, { mode: 'drain', fleet: D, undoes: M });
    }
    set(5.7, { mode: 'drain', reason: 'moving', fleet: D, move: true, prior: { mode: 'run' } });
    const [f] = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled');
    assert.ok(f, 'upkeep-moves-cycled');
    assert.equal(f.severity, 'high', JSON.stringify(f));
    assert.match(f.detail, /which could hold Upkeep 17\.\d hours of it/);
  } finally { F.done(); }
});

// Review 17 N1: an undo back to run ends a move period, so three short moves, each undone to run, count
// only the time they stood (and three moves in a day are still medium). All three reuse one op id (by
// hand), so the finding counts moves by period, not by op
test('three short moves each undone to run count only the hours they stood', () => {
  const F = setup('cycled-short');
  const { old, run, G } = F;
  try {
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
    for (const from of [20, 13, 6.5]) {
      const op = 'f-20261101-000000051';
      fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(from), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: op, move: true, prior: { mode: 'run' } } }));
      fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(from - 0.2), by: 'owner', channel: 'cli', hold: { mode: 'run', undoes: op } }));
    }
    const [f] = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled');
    assert.ok(f, 'upkeep-moves-cycled');
    assert.equal(f.severity, 'medium', JSON.stringify(f));
    assert.match(f.detail, /^3 fleet moves in the last day \(.*\), which could hold Upkeep 0\.[5-7] hours of it/);
  } finally { F.done(); }
});

// Review 16 M1b: the findings read only the lines the fold accepted too: move lines it sets aside (on an
// id that names nothing) count for no move and no held hours
test('move lines the fold sets aside raise no cycled-moves finding', () => {
  const F = setup('cycled-ignored');
  const { old, run } = F;
  try {
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const supFile = path.join(F.logDir, `supervisor-${ago(0).slice(0, 7)}.jsonl`);
    for (const [i, from] of [[1, 23], [2, 16], [3, 9]]) fs.appendFileSync(supFile, line({ id: 'g-20261101-999999999-supervisor', type: 'goal', op: 'set', at: ago(from), by: 'supervisor', hold: { mode: 'park', reason: 'moving', fleet: `f-20261101-00000006${i}`, move: true, host: 'h', prior: { mode: 'run' } } }));
    assert.match(run(old, ['log-check']).out, /ignored: .*set on an unknown id/);
    assert.deepEqual(json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled'), []);
  } finally { F.done(); }
});

// Review 19 F1/F2: a hand-written new line that makes Upkeep with a hold (a repo with no Upkeep line yet)
// holds nothing: Upkeep is born running, and every reader still works with a move hold on it
test('a new line that makes Upkeep with a hold leaves it running, and every reader works', () => {
  for (const hold of [{ mode: 'park', reason: 'x' }, { mode: 'drain' }, { mode: 'park', fleet: 'f-20261202-000000001' }, { mode: 'park', fleet: 'f-20261202-000000001', move: true, prior: { mode: 'run' } }]) {
    const F = setup('new-held');
    const { old, run, ok } = F;
    try {
      const at = new Date().toISOString();
      fs.appendFileSync(path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ id: 'g-20261202-000000001-supervisor', type: 'goal', op: 'new', at, by: 'supervisor', kind: 'upkeep', title: 'Upkeep', hold }));
      const tag = JSON.stringify(hold);
      assert.equal(F.mode('upkeep'), 'run', tag);
      assert.equal(F.upkeep().hold ?? null, null, tag);
      assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run', tag);
      for (const args of [['hello', '--json'], ['metrics', '--json'], ['goal', 'list']]) assert.equal(run(old, args, SUP).status, 0, `${tag}: ${args.join(' ')}`);
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false, tag);
    } finally { F.done(); }
  }
});

// Review 19 F3: the supervisor's line that takes Upkeep off an older mark onto a move counts only with
// that mark (a pause's) or the old move's prior (a move's) recorded as prior; one with another prior is
// set aside, so the undo can't lose what it should put back
test("the supervisor's re-point line onto a move counts only with the right prior", () => {
  const F = setup('repoint-prior');
  const { old, ok } = F;
  try {
    ok(old, ['fleet', 'park'], SUP);
    const up = F.upkeep();
    const P1 = up.hold.fleet;
    const file = path.join(F.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
    const put = (hold) => fs.appendFileSync(file, line({ id: up.id, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'supervisor', hold }));
    // a pause's marker: the prior must be that marker
    // (either way it holds nothing: no goal is on that op, so the fold lets Upkeep go back to its marker;
    // what differs is why the line is set aside)
    put({ mode: 'park', reason: 'm', fleet: 'f-20261202-000000077', host: 'h', move: true, prior: { mode: 'run' } });
    assert.match(ok(old, ['log-check']), /ignored: .*a move records the pause marker it takes Upkeep off as prior/);
    assert.equal(F.upkeep().hold.fleet, P1, 'set aside: Upkeep keeps its marker');
    put({ mode: 'park', reason: 'm', fleet: 'f-20261202-000000077', host: 'h', move: true, prior: { mode: 'run', fleet: P1, pause: 'park', reason: up.hold.reason } });
    assert.equal((ok(old, ['log-check']).match(/a move records the pause marker it takes Upkeep off as prior/g) ?? []).length, 1, 'with the marker as prior the hold rule takes it');
    assert.match(ok(old, ['log-check']), /ignored: .*a move holds Upkeep only with the rest of the fleet/, 'and the fold lets it go: no goal is on that op');
    assert.equal(F.mode('upkeep'), 'run');
  } finally { F.done(); }
  const F2 = setup('repoint-prior-move');
  try {
    const { old, ok, G } = F2;
    ok(old, ['fleet', 'park', '--move'], SUP);
    F2.owner(['goal', 'hold', G, 'run']);
    const up = F2.upkeep();
    assert.equal(up.hold.move, true);
    const file = path.join(F2.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
    const put = (hold) => fs.appendFileSync(file, line({ id: up.id, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'supervisor', hold }));
    // an older move's mark: the prior must be that move's own prior
    const rest = () => (ok(old, ['log-check']).match(/a move holds Upkeep only with the rest of the fleet/g) ?? []).length;
    const rest0 = rest();
    put({ mode: 'park', reason: 'm', fleet: 'f-20261202-000000078', host: 'h', move: true, prior: { mode: 'drain' } });
    assert.match(ok(old, ['log-check']), /ignored: .*a fleet park doesn't change a goal on park/);
    assert.equal(F2.upkeep().hold.fleet, up.hold.fleet, 'set aside: Upkeep keeps the old mark');
    assert.equal(rest(), rest0);
    put({ mode: 'park', reason: 'm', fleet: 'f-20261202-000000078', host: 'h', move: true, prior: up.hold.prior ?? { mode: 'run' } });
    assert.equal(rest(), rest0 + 1, "with the old move's prior the hold rule takes it, and the fold lets it go: no goal is on that op");
  } finally { F2.done(); }
});
