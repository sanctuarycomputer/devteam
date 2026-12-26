// Fleet moves: a move let go mid-move, the fleet paused again, then a --move, holds Upkeep.
// Its fleet is in ./lib/upkeep-moves-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json } from './lib/kit.mjs';
import { SUP, setup } from './lib/upkeep-moves-fixture.mjs';

// Review 18 F1: a move let go mid-move (the owner ran a goal: Upkeep keeps the move's mark), the fleet
// paused again, then a --move: the move takes Upkeep off the old move's mark onto its op, so it holds
// Upkeep; one undo ends it all (no old mark left for a second unpark), for drain and park, both writers
test('a move let go mid-move, the fleet paused again, then a --move, holds Upkeep; one undo clears it', () => {
  for (const mode of ['drain', 'park']) {
    for (const who of ['supervisor', 'owner']) {
      const F = setup(`remove-${mode}-${who}`);
      const { old, ok, G } = F;
      try {
        const fleet = (...a) => (who === 'owner' ? F.owner(['fleet', ...a]) : ok(old, ['fleet', ...a], SUP));
        fleet(mode, '--move');
        F.owner(['goal', 'hold', G, 'run']);
        assert.equal(F.mode('upkeep'), 'run', 'a goal run mid-move lets Upkeep go');
        fleet(mode);
        const ignored = () => ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
        const ignoredBefore = ignored();
        const said = fleet(mode, '--move');
        assert.match(said, /Upkeep included/, said);
        assert.equal(F.mode('upkeep'), mode, `${mode}/${who}: the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
        assert.deepEqual(ignored().filter((l) => !ignoredBefore.includes(l)), [], 'the fold takes every line the move wrote');
        fleet(`un${mode}`);
        assert.equal(F.mode('upkeep'), 'run');
        assert.equal(F.upkeep().hold.fleet ?? null, null, `one undo leaves no old mark: ${JSON.stringify(F.upkeep().hold)}`);
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
        assert.match(ok(old, ['fleet', 'resume'], SUP), /nothing to resume/);
      } finally { F.done(); }
    }
  }
});
