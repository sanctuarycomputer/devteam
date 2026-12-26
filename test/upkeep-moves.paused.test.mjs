// Fleet moves: a pause issued again after a goal ran, then a --move, holds Upkeep.
// Its fleet is in ./lib/upkeep-moves-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json } from './lib/kit.mjs';
import { SUP, setup } from './lib/upkeep-moves-fixture.mjs';

// Review 17 F1: a pause issued again after a goal ran (its goals go on the new op, Upkeep's marker stays
// on the first), then a --move: the move takes Upkeep off the old marker onto its op, so it holds Upkeep,
// for drain and park, the supervisor and the owner; a repeat has nothing to do
test('a pause issued again after a goal ran, then a --move, holds Upkeep', () => {
  for (const mode of ['drain', 'park']) {
    for (const who of ['supervisor', 'owner']) {
      const F = setup(`repause-${mode}-${who}`);
      const { old, run, ok, G } = F;
      try {
        const fleet = (...a) => (who === 'owner' ? F.owner(['fleet', ...a]) : ok(old, ['fleet', ...a], SUP));
        fleet(mode);
        F.owner(['goal', 'hold', G, 'run']);
        fleet(mode);
        const said = fleet(mode, '--move');
        assert.match(said, /Upkeep included/, said);
        assert.equal(F.mode('upkeep'), mode, `${mode}/${who}: the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
        assert.equal(json(ok(old, ['duties', '--json'])).upkeep, mode);
        assert.match(fleet(mode, '--move'), /already held as a move; nothing to do/);
        // the undo puts back what the move wrote: Upkeep runs under the first pause's marker again
        fleet(`un${mode}`);
        assert.equal(F.mode('upkeep'), 'run');
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
        void run;
      } finally { F.done(); }
    }
  }
});
