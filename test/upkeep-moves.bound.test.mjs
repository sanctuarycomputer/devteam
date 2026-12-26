// Fleet moves: past the kit's bound a move holds nothing, no ignored line restarts it, and a new one starts afresh.
// Its fleet is in ./lib/upkeep-moves-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line } from './lib/kit.mjs';
import { SUP, setup } from './lib/upkeep-moves-fixture.mjs';

// Review 14 F1: the move starts come only from lines the fold accepted. Two hand lines it sets aside, an
// undo naming some op and then a move line on the move's own op, on Upkeep, on a goal, or on an id
// that names nothing, restart no stale move's bound: Upkeep keeps running and the finding stands.
test('two ignored hand lines restart no stale move\'s bound, on Upkeep, a goal or an unknown id', () => {
  for (const target of ['upkeep', 'goal', 'unknown']) {
    const F = setup(`ignored-restart-${target}`);
    const { old, run, G } = F;
    try {
      const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
      const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      const D = /\((f-\d{8}-\d{9})\)/.exec(run(old, ['fleet', 'drain', '--move'], { ...SUP, ...STALE }).out)[1];
      wait(4000);
      const up = () => json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out);
      assert.equal(up().hold_view.mode, 'run', 'past the bound');
      const id = target === 'upkeep' ? up().id : target === 'goal' ? G : 'g-20261101-999999999-supervisor';
      const at = new Date().toISOString();
      const supFile = path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`);
      const set = (ms, hold) => fs.appendFileSync(supFile, line({ id, type: 'goal', op: 'set', at: new Date(Date.now() + ms).toISOString(), by: 'supervisor', hold }));
      set(0, { mode: 'drain', reason: 'x', fleet: D, undoes: 'f-20991231-000000001', host: 'h' });
      set(5, { mode: 'drain', reason: 'moving', fleet: D, move: true, host: 'h', prior: { mode: 'run' } });
      assert.equal(up().hold_view.mode, 'run', `${target}: the lines restart nothing`);
      assert.equal(json(run(old, ['duties', '--json'], STALE).out).upkeep, 'run');
      const f = json(run(old, ['metrics', '--json'], { ...SUP, ...STALE }).out).findings.filter((x) => x.kind === 'upkeep-move-stale');
      assert.equal(f.length, 1, `${target}: still stale ${JSON.stringify(f)}`);
      assert.match(run(old, ['log-check'], STALE).out, /ignored: /, `${target}: the fold set the lines aside`);
    } finally { F.done(); }
  }
});

// Review 16 F1: a move made over the pause an undo put back starts afresh: drain --move, park --move
// over it, unpark (the drain is a pause again), then past the first move's bound park --move holds
// Upkeep, and fleet status names no stale move
test('a park move over the drain an unpark put back holds Upkeep afresh, past the first move\'s bound', () => {
  const F = setup('chain-ended');
  const { old, run } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const up = () => json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out);
    run(old, ['fleet', 'drain', '--move'], { ...SUP, ...STALE });
    run(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE });
    run(old, ['fleet', 'unpark'], { ...SUP, ...STALE });
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, false);
    wait(4000);
    const p = run(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE });
    assert.equal(p.status, 0, p.err);
    assert.equal(up().hold_view.mode, 'park', `the new move holds Upkeep: ${JSON.stringify(up().hold)}`);
    assert.doesNotMatch(run(old, ['fleet', 'status', '--no-fetch'], { ...SUP, ...STALE }).out, /past the kit's 6-hour bound|Upkeep runs/);
  } finally { F.done(); }
});

// Review 19 N1: a --move over a move already past the kit's bound (extending it, or a park move over a
// drain move, which chains to its start) can't hold Upkeep, so it refuses, writes nothing, and names the
// way out, which works
test('a --move over a move past its bound refuses and names a way out that works', () => {
  for (const [first, then] of [['drain', 'park'], ['park', 'park'], ['drain', 'drain']]) {
    const F = setup(`stale-over-${first}-${then}`);
    const { old, run, ok } = F;
    try {
      const STALE = { ...SUP, DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
      ok(old, ['fleet', first, '--move'], STALE);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000);
      const before = F.lines().length;
      const r = run(old, ['fleet', then, '--move'], STALE);
      assert.notEqual(r.status, 0, `${first}/${then}: ${r.out}`);
      assert.match(r.err, /has stood past the kit's 0\.001-hour bound .* can't hold Upkeep .*run fleet resume first, then fleet (park|drain) --move/, r.err);
      assert.equal(F.lines().length, before, 'nothing written');
      ok(old, ['fleet', 'resume'], STALE);
      assert.match(ok(old, ['fleet', then, '--move'], STALE), /Upkeep included/);
      assert.equal(json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE)).hold_view.mode, then);
    } finally { F.done(); }
  }
});
