// Fleet moves: a goal that holds itself keeps its own hold through a move and its undo.
// Its fleet is in ./lib/upkeep-moves-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { json } from './lib/kit.mjs';
import { SUP, setup } from './lib/upkeep-moves-fixture.mjs';

// Review 13 / review 12: a move never takes or changes a goal that holds itself (the owner's park, a
// drain set by hand). It takes the goals under the fleet op, and Upkeep; the undo removes exactly what
// it wrote, so after it nothing is moving and the self-held goals are as the owner left them.
test('a drain move over a goal the owner parked: the park is untouched through the move and its undrain', () => {
  for (const who of ['owner', 'supervisor']) {
    const F = setup(`self-held-${who}`);
    const { old, ok, G } = F;
    try {
      const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
      F.owner(['goal', 'hold', G, 'park', '--reason', 'later']);
      const own = () => { const h = json(ok(old, ['goal', 'show', G, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
      const said = who === 'owner' ? F.owner(['fleet', 'drain', '--move']) : ok(old, ['fleet', 'drain', '--move'], SUP);
      assert.match(said, /^draining the fleet \(f-\S+\): 2 goal\(s\) set to drain, Upkeep included/m, said);
      assert.deepEqual(own(), ['park', 'later', null, null], `${who}: the owner's park is not taken`);
      assert.deepEqual([F.mode(B), F.mode('upkeep')], ['drain', 'drain']);
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
      assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0, ok(old, ['log-check']));
      if (who === 'owner') {
        // a goal run mid-move lets Upkeep go while the move stands (it held the whole fleet: B on it, G
        // holding itself), and extending the move holds Upkeep again; G is still untouched
        F.owner(['goal', 'hold', B, 'run']);
        assert.equal(F.mode('upkeep'), 'run');
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true, 'the move stands');
        assert.match(F.owner(['fleet', 'drain', '--move']), /^extended the move \(f-\S+\): 2 goal\(s\) set to drain, Upkeep included/m);
        assert.equal(F.mode('upkeep'), 'drain');
        assert.deepEqual(own(), ['park', 'later', null, null]);
      }
      if (who === 'owner') F.owner(['fleet', 'undrain']); else ok(old, ['fleet', 'undrain'], SUP);
      assert.deepEqual(own(), ['park', 'later', null, null], `${who}: the undrain leaves it too`);
      assert.deepEqual([F.mode(B), F.mode('upkeep')], ['run', 'run']);
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false, `${who}: after the undo nothing is moving`);
      // and a new move holds Upkeep afresh
      F.owner(['fleet', 'park', '--move']);
      assert.equal(F.mode('upkeep'), 'park');
      assert.deepEqual(own(), ['park', 'later', null, null]);
    } finally { F.done(); }
  }
});

// Review 13 B-F2 / review 12 F1: the supervisor's drain --move over goals each drained by hand holds
// Upkeep alone, a real move the fold honours (not reported and then ignored), and the undo leaves the
// hand drains.
test("the supervisor's drain --move over goals drained by hand holds just Upkeep, and the undo leaves the drains", () => {
  const F = setup('self-held-drain');
  const { old, ok, G } = F;
  try {
    F.owner(['goal', 'hold', G, 'drain', '--reason', 'wind down']);
    const own = () => { const h = json(ok(old, ['goal', 'show', G, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
    const said = ok(old, ['fleet', 'drain', '--move'], SUP);
    assert.match(said, /^draining the fleet \(f-\S+\): 1 goal\(s\) set to drain, Upkeep included/m, said);
    assert.equal(F.mode('upkeep'), 'drain', `the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0, ok(old, ['log-check']));
    ok(old, ['fleet', 'undrain'], SUP);
    assert.equal(F.mode('upkeep'), 'run');
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
    // a park move leaves the hand drain too, and says so (review 14 N1)
    const p = ok(old, ['fleet', 'park', '--move'], SUP);
    assert.match(p, new RegExp(`^parked the fleet \\(f-\\S+\\): 1 goal\\(s\\) set to park, Upkeep included \\(a move holds it\\); left as they were, holding themselves: 1 goal\\(s\\) drained by hand \\(${G}\\)`, 'm'), p);
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
  } finally { F.done(); }
});

// Review 12 F1, the during-move variant: a single-goal drain move; the owner runs the goal (the fold
// lets Upkeep go and keeps the move marked on it), then drains it by hand. The goal now holds itself,
// so extending the move holds Upkeep again, as it says.
test('a goal run and then drained by hand mid-move: extending the move holds Upkeep, as it says', () => {
  const F = setup('self-held-during');
  const { old, ok, G } = F;
  try {
    F.owner(['fleet', 'drain', '--move']);
    F.owner(['goal', 'hold', G, 'run']);
    assert.equal(F.mode('upkeep'), 'run', 'a goal running mid-move lets Upkeep go');
    F.owner(['goal', 'hold', G, 'drain']);
    const o = F.owner(['fleet', 'drain', '--move']);
    assert.match(o, /^extended the move \(f-\S+\): 1 goal\(s\) set to drain, Upkeep included/m, o);
    assert.equal(F.mode('upkeep'), 'drain', `the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
    assert.equal(F.mode(G), 'drain');
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    // the only line set aside is the first move's on Upkeep, let go when G ran; the extension holds
    const ign = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
    assert.equal(ign.length, 1, ign.join('\n'));
    assert.match(ign[0], /1 goal\(s\) are not on it/);
    F.owner(['fleet', 'undrain']);
    assert.deepEqual([F.mode('upkeep'), F.mode(G)], ['run', 'drain']);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
  } finally { F.done(); }
});
