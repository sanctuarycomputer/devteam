// The move chain's bound (reviews 20 and 21): a move holds Upkeep only within the bound of the first
// move of the chain still in force it joins (moveChainStart); a --move whose chain is past it refuses,
// whichever path it takes; no line starts a chain afresh; only an undo ends one. Split from
// upkeep-moves.test.mjs to keep each file in CI's limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, monoFixture } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  const owner = (args) => ok(old, [...args, '--owner']);
  const upkeep = () => json(ok(old, ['goal', 'show', 'upkeep', '--json']));
  const mode = (id) => (id === 'upkeep' ? upkeep().hold_view.mode : json(ok(old, ['goal', 'show', id, '--json'])).hold_view?.mode ?? json(ok(old, ['goal', 'show', id, '--json'])).hold?.mode ?? 'run');
  const status = () => run(old, ['fleet', 'status', '--no-fetch'], SUP);
  return { ...F, G, lines, owner, upkeep, mode, status, logDir };
}

// Reviews 20 and 21: one rule for the bound (moveChainStart): a move holds Upkeep only within the bound of
// the first move of the chain still in force it joins, a mark kept on Upkeep and a pause made over a move
// included. A --move whose chain is past it refuses, writing nothing, whichever op it writes or marks; no
// line, by the kit or by hand, starts a chain afresh; only an undo ends one.
test('a --move joining a chain past its bound refuses, by every path; no line restarts a chain', () => {
  const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
  const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, ms));
  // A20 F1: drain --move (Y), the owner runs the goal (Y's mark stays on Upkeep), a drain pause (Z), past
  // Y's bound; then park --move and drain --move both refuse; resume until nothing is in force; then a
  // move holds afresh. B21 F1: drain --move, past the bound, a park pause, park --move: refused too.
  for (const [name, steps] of [
    ['a20-park', ['drain --move', 'run', 'drain', 'WAIT', 'park --move']],
    ['a20-drain', ['drain --move', 'run', 'drain', 'WAIT', 'drain --move']],
    ['b21', ['drain --move', 'WAIT', 'park', 'park --move']],
  ]) {
    const F = setup(`chain-${name}`);
    const { old, run, ok, G } = F;
    try {
      const sup = { ...SUP, ...STALE };
      const up = () => json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE));
      let t0 = 0, r;
      for (const [i, s] of steps.entries()) {
        if (s === 'WAIT') { wait(t0 + 7700 - Date.now()); continue; }
        if (s === 'run') { ok(old, ['goal', 'hold', G, 'run', '--owner'], STALE); continue; }
        const n = F.lines().length;
        r = run(old, ['fleet', ...s.split(' ')], sup);
        if (!t0) t0 = Date.now();
        if (i < steps.length - 1) assert.equal(r.status, 0, `${name} ${s}: ${r.err}`);
        else {
          assert.notEqual(r.status, 0, `${name}: ${r.out}`);
          assert.match(r.err, /has stood past the kit's 0\.002-hour bound .*joins its chain, so it can't hold Upkeep .*run fleet resume first/, r.err);
          assert.equal(F.lines().length, n, 'nothing written');
        }
      }
      assert.equal(up().hold_view.mode, 'run');
      // resume until no fleet op is in force (each run undoes the newest park and drain), then a move holds
      for (let i = 0; i < 4 && !/no fleet park or drain in force/.test(ok(old, ['fleet', 'resume'], sup)); i++);
      assert.equal(up().hold.fleet ?? null, null, `no mark left: ${JSON.stringify(up().hold)}`);
      assert.match(ok(old, ['fleet', 'park', '--move'], sup), /Upkeep included/);
      assert.equal(up().hold_view.mode, 'park', 'a move with no chain in force starts afresh and holds');
    } finally { F.done(); }
  }
  // B21 F2 and rule 3: past the bound of a move that holds Upkeep alone (every other goal holds itself),
  // hand-written re-point lines on Upkeep, by the supervisor and the owner, with the right prior and a
  // wrong one, never hold it afresh
  const F = setup('chain-hand');
  const { old, ok, G } = F;
  try {
    ok(old, ['goal', 'hold', G, 'park', '--owner', '--reason', 'later'], STALE);
    ok(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE });
    const up = () => json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE));
    assert.equal(up().hold_view.mode, 'park');
    wait(7700);
    assert.equal(up().hold_view.mode, 'run', 'past the bound');
    const U = up().id;
    let i = 0;
    for (const by of ['supervisor', 'owner', 'supervisor', 'owner']) {
      for (const prior of [up().hold.prior ?? { mode: 'run' }, { mode: 'drain' }]) {
        const file = path.join(F.logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`);
        fs.appendFileSync(file, line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by, ...(by === 'owner' ? { channel: 'cli' } : {}), hold: { mode: 'park', reason: 'again', fleet: `f-20261203-00000009${i++}`, host: 'h', move: true, prior } }));
        assert.equal(up().hold_view.mode, 'run', `${by} ${JSON.stringify(prior)}: no line starts the chain afresh`);
      }
    }
  } finally { F.done(); }
});

// A20 minor: a park move made over a drain re-issued after a goal ran mid-move (Upkeep on the old
// drain move's mark) holds Upkeep within the chain's bound, and one unpark leaves no mark of the old move
test('a park move over a re-drain after a mid-move run holds Upkeep, and its undo leaves no old mark', () => {
  const F = setup('re-drain-park');
  const { old, ok, G } = F;
  try {
    const Y = /\((f-\d{8}-\d{9})\)/.exec(ok(old, ['fleet', 'drain', '--move'], SUP))[1];
    F.owner(['goal', 'hold', G, 'run']);
    ok(old, ['fleet', 'drain'], SUP);
    assert.match(ok(old, ['fleet', 'park', '--move'], SUP), /Upkeep included/);
    assert.equal(F.mode('upkeep'), 'park');
    ok(old, ['fleet', 'unpark'], SUP);
    assert.equal(F.mode('upkeep'), 'run');
    assert.notEqual(F.upkeep().hold.fleet ?? null, Y, `no mark of the old move: ${JSON.stringify(F.upkeep().hold)}`);
    for (let i = 0; i < 4 && !/no fleet park or drain in force/.test(ok(old, ['fleet', 'resume'], SUP)); i++);
    assert.equal(F.upkeep().hold.fleet ?? null, null, `nothing left: ${JSON.stringify(F.upkeep().hold)}`);
  } finally { F.done(); }
});
