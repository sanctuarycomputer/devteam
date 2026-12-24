// The move chain's bound (reviews 20 and 21): a move holds Upkeep only within the bound of the first
// move of the chain still in force it joins (moveChainStart); a --move whose chain is past it refuses,
// whichever path it takes; no line starts a chain afresh; only an undo ends one. Split from
// upkeep-moves.test.mjs to keep each file in CI's limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, monoFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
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
        const was = up().hold.fleet;
        fs.appendFileSync(file, line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by, ...(by === 'owner' ? { channel: 'cli' } : {}), hold: { mode: 'park', reason: 'again', fleet: `f-20261203-00000009${i++}`, host: 'h', move: true, prior } }));
        assert.equal(up().hold_view.mode, 'run', `${by} ${JSON.stringify(prior)}: no line starts the chain afresh`);
        // nor is it taken, by either writer (r23 B F3): a re-point never takes Upkeep off a move past its
        // bound, so goal show keeps the mark log-check reads, and log-check names the line as set aside
        assert.equal(up().hold.fleet, was, `${by} ${JSON.stringify(prior)}: set aside, Upkeep keeps its mark`);
        assert.match(ok(old, ['log-check'], STALE), /can't re-point Upkeep off it onto another op/);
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

// The chain is the one Upkeep's hold belongs to: once nothing is on a stale move any more (the owner ran
// Upkeep and every goal by hand), no move is in force, so a --move starts a fresh chain and holds
test('a --move after a stale move that nothing holds any more starts afresh', () => {
  const F = setup('chain-gone');
  const { old, ok, G } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
    ok(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 7700);
    ok(old, ['goal', 'hold', G, 'run', '--owner'], STALE);
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner'], STALE);
    assert.equal(json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE)).hold.fleet ?? null, null, 'nothing is on the old move');
    assert.match(ok(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE }), /Upkeep included/);
    assert.equal(json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE)).hold_view.mode, 'park', 'a fresh chain holds Upkeep');
  } finally { F.done(); }
});

// Review 21 (minor): after a hand line the fold lets go, fleet status still says the move chain is past
// its bound (read by moveChainStart, not from the mark put back), and its way out names no --move over
// the stale chain, which would refuse
test('past the bound, fleet status names the bound and a way out that works', () => {
  const F = setup('stale-put-back');
  const { old, ok, G } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
    ok(old, ['fleet', 'park', '--move'], { ...SUP, ...STALE });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 7700);
    ok(old, ['goal', 'hold', G, 'run', '--owner'], STALE);
    const U = json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE)).id;
    fs.appendFileSync(path.join(F.logDir, `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'by hand', fleet: 'f-20261203-000000099', host: 'h', move: true, prior: { mode: 'run' } } }));
    // the fold puts back the old move's mark
    const u = json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE)).hold;
    assert.equal(u.fleet !== 'f-20261203-000000099' && u.move, true, JSON.stringify(u));
    // with Alpha running the fleet is no move of the whole; the way out names no --move that would refuse
    const st = F.run(old, ['fleet', 'status', '--no-fetch'], { ...SUP, ...STALE }).out;
    assert.match(st, /the move chain in force is past the kit's 6-hour bound, so a --move can't hold Upkeep: run fleet resume/, st);
    assert.doesNotMatch(st, /it extends/);
    // the owner parks Alpha by hand: the fleet reads parked, Upkeep runs, and status says why: the bound
    ok(old, ['goal', 'hold', G, 'park', '--owner', '--reason', 'later'], STALE);
    const st2 = F.run(old, ['fleet', 'status', '--no-fetch'], { ...SUP, ...STALE }).out;
    assert.match(st2, /Upkeep runs again: the move \S+ is past the kit's 6-hour bound/, st2);
    assert.doesNotMatch(st2, /a goal joined the fleet mid-move/);
  } finally { F.done(); }
});

// Reviews 22 and 23 (F1): an undo line on one goal, or on Upkeep alone, by the supervisor or the owner,
// ends no chain while the op still stands anywhere else: a --move past the bound still refuses (writing
// nothing), Upkeep runs, and resume still ends the chain, so a move holds afresh after it
test('an undo on one goal or on Upkeep alone ends no chain while the op stands elsewhere', () => {
  const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
  const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, ms));
  for (const [target, by, start] of [['G', 'supervisor', 'park'], ['G', 'owner', 'drain'], ['U', 'supervisor', 'drain'], ['U', 'owner', 'park']]) {
    const F = setup(`undo-one-${target}-${by}`);
    const { old, run, ok } = F;
    try {
      const sup = { ...SUP, ...STALE };
      const up = () => json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE));
      ok(old, ['goal', 'add', '--title', 'Beta', '--owner'], STALE);
      const Y = /\((f-\d{8}-\d{9})\)/.exec(ok(old, ['fleet', start, '--move'], sup))[1];
      assert.equal(up().hold_view.mode, start);
      wait(7700);
      const id = target === 'U' ? up().id : F.G;
      const file = path.join(F.logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`);
      fs.appendFileSync(file, line({ id, type: 'goal', op: 'set', at: new Date().toISOString(), by, ...(by === 'owner' ? { channel: 'cli' } : {}), hold: { mode: 'run', undoes: Y, host: 'h' } }));
      const h = json(ok(old, ['goal', 'show', id, '--json'], STALE)).hold ?? {};
      assert.equal(h.fleet ?? null, null, `${target} ${by}: the undo line is taken (${JSON.stringify(h)})`);
      for (const m of ['drain --move', 'park --move']) {
        const n = F.lines().length;
        const r = run(old, ['fleet', ...m.split(' ')], sup);
        assert.notEqual(r.status, 0, `${target} ${by} ${m}: ${r.out}`);
        // (a drain --move over a park move refuses first for that, and names no --move past the bound)
        if (start === 'park' && m === 'drain --move') assert.doesNotMatch(r.err, /run fleet park --move/, r.err);
        else assert.match(r.err, /has stood past the kit's 0\.002-hour bound .*joins its chain/, r.err);
        assert.equal(F.lines().length, n, 'nothing written');
        assert.equal(up().hold_view.mode, 'run');
      }
      for (let i = 0; i < 4 && !/no fleet park or drain in force/.test(ok(old, ['fleet', 'resume'], sup)); i++);
      assert.match(ok(old, ['fleet', 'park', '--move'], sup), /Upkeep included/);
      assert.equal(up().hold_view.mode, 'park', 'once resume ends the chain, a move holds afresh');
    } finally { F.done(); }
  }
});

// Review 23 (F2, the rule's text): an op put back as a plain pause everywhere (the undo of a pause made
// over it) is a move nowhere, as after undrain, so a --move on it later starts afresh (upkeep-moves holds
// that case). And (no deadlock) a goal met or abandoned while on a move holds it no more, so resume still
// ends the chain.
test('a goal let go while on a move holds no chain', () => {
  const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
  const F2 = setup('let-go-on-move');
  try {
    const sup = { ...SUP, ...STALE };
    const B = F2.ok(F2.old, ['goal', 'add', '--title', 'Beta', '--owner'], STALE).split('\n')[0].trim();
    const Y = /\((f-\d{8}-\d{9})\)/.exec(F2.ok(F2.old, ['fleet', 'park', '--move'], sup))[1];
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 7700);
    // Beta is let go by the owner, on the move still
    fs.appendFileSync(path.join(F2.logDir, `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ id: B, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', status: 'abandoned' }));
    assert.equal(json(F2.ok(F2.old, ['goal', 'show', B, '--json'], STALE)).hold?.fleet, Y, 'let go on the move');
    for (let i = 0; i < 4 && !/no fleet park or drain in force/.test(F2.ok(F2.old, ['fleet', 'resume'], sup)); i++);
    assert.match(F2.ok(F2.old, ['fleet', 'park', '--move'], sup), /Upkeep included/);
    assert.equal(json(F2.ok(F2.old, ['goal', 'show', 'upkeep', '--json'], STALE)).hold_view.mode, 'park', 'a goal let go holds no chain');
  } finally { F2.done(); }
});

// Found by the probe (review 23 round): a hand move line on Upkeep alone, with the goals running, keeps
// nothing (the fold lets Upkeep go, no mark kept), so it holds no chain: past the bound, with no fleet op
// in force for resume to end, a --move starts afresh and holds Upkeep
test('a hand move line on Upkeep that keeps nothing holds no chain', () => {
  const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.002' }; // 7.2 seconds
  const F = setup('upkeep-line-alone');
  const { old, ok } = F;
  try {
    const up = () => json(ok(old, ['goal', 'show', 'upkeep', '--json'], STALE));
    ok(old, ['fleet', 'drain'], { ...SUP, ...STALE });
    ok(old, ['fleet', 'resume'], { ...SUP, ...STALE });
    fs.appendFileSync(path.join(F.logDir, `owner-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ id: up().id, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'by hand', fleet: 'f-20261203-000000077', host: 'h', move: true, prior: { mode: 'run' } } }));
    assert.equal(up().hold_view.mode, 'run', 'it keeps nothing');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 7700);
    assert.match(ok(old, ['fleet', 'drain', '--move'], { ...SUP, ...STALE }), /Upkeep included/);
    assert.equal(up().hold_view.mode, 'drain', 'a fresh move holds Upkeep');
  } finally { F.done(); }
});
