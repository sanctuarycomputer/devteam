// Fleet moves and goals that hold themselves (reviews 12 to 15): a move never takes or changes a goal
// held by its own hold, the undo removes exactly what it wrote, a --move that can't be one move of the
// fleet refuses, every --move that succeeds holds Upkeep, and a move's bound and held hours come only
// from lines the log accepted. Split from upkeep-never-paused.test.mjs to keep each file in CI's limit.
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
    for (const [i, from, park, undo] of [[1, 17.5, 11.75, 11.7], [2, 11.6, 5.85, 5.8]]) {
      const M = `f-20261101-00000004${i}`;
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

// Review 15 F2: a drain --move over a park op (a pause, or a move) can't be one move of the fleet, so it
// is refused, writing nothing, and names the way out. And the guard: across the mix of ops in force,
// goals run mid-op and goals holding themselves, a --move that exits 0 always leaves a real move,
// moving and holding Upkeep; one that refuses writes nothing.
test('every --move that succeeds is a real move holding Upkeep; one that cannot be refuses and writes nothing', () => {
  const F = setup('move-matrix');
  const { old, run, ok, G } = F;
  try {
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    const C = F.owner(['goal', 'add', '--title', 'Gamma']).split('\n')[0].trim();
    // the log as it stands now, put back before each case
    const base = new Map(fs.readdirSync(F.logDir).map((f) => [f, fs.readFileSync(path.join(F.logDir, f))]));
    const reset = () => { for (const f of fs.readdirSync(F.logDir)) if (!base.has(f)) fs.rmSync(path.join(F.logDir, f)); for (const [f, b] of base) fs.writeFileSync(path.join(F.logDir, f), b); };
    let refused = 0, moved = 0;
    for (const prior of ['none', 'park', 'drain', 'park --move', 'drain --move']) {
      for (const ran of [false, true]) {
        for (const self of ['none', 'drain', 'park']) {
          for (const mode of ['park', 'drain']) {
            reset();
            const tag = `${prior} / ran ${ran} / self ${self} / ${mode} --move`;
            if (prior !== 'none') ok(old, ['fleet', ...prior.split(' ')], SUP);
            if (ran) F.owner(['goal', 'hold', G, 'run']);
            if (self !== 'none') F.owner(['goal', 'hold', C, self, '--reason', 'by hand']);
            const before = F.lines().length;
            const ignored = () => ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
            const ignoredBefore = ignored();
            const r = run(old, ['fleet', mode, '--move'], SUP);
            if (r.status !== 0) {
              refused++;
              assert.equal(F.lines().length, before, `${tag}: a refusal writes nothing: ${r.err}`);
              assert.match(r.err, /fleet resume first|fleet un(park|drain) first/, `${tag}: names the way out`);
              continue;
            }
            moved++;
            assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true, `${tag}: moving\n${r.out}`);
            assert.notEqual(F.mode('upkeep'), 'run', `${tag}: the move holds Upkeep\n${r.out}\n${JSON.stringify(F.upkeep().hold)}`);
            if (self !== 'none') assert.equal(json(ok(old, ['goal', 'show', C, '--json'])).hold.fleet ?? null, null, `${tag}: the self-held goal is left as it is`);
            assert.deepEqual(ignored().filter((l) => !ignoredBefore.includes(l)), [], `${tag}: the fold takes every line the move wrote`);
          }
        }
      }
    }
    assert.ok(moved > 0 && refused > 0, `${moved} moved, ${refused} refused`);
    // the reviewed case, named: a park pause, the owner runs a goal, then drain --move
    reset();
    ok(old, ['fleet', 'park'], SUP);
    F.owner(['goal', 'hold', G, 'run']);
    const r = run(old, ['fleet', 'drain', '--move'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /a drain --move over it can't cover the goals that op parks .*run fleet park --move \(it makes f-\S+ the move\), or fleet resume first, then fleet drain --move/);
    // two ops in force: a park pause holds Beta, a newer drain pause holds Alpha (run mid-park, then
    // drained): a park --move would tighten Alpha alone and leave Beta on the older op, so it refuses
    reset();
    ok(old, ['fleet', 'park'], SUP);
    F.owner(['goal', 'hold', G, 'run']);
    ok(old, ['fleet', 'drain'], SUP);
    const before = F.lines().length;
    const t = run(old, ['fleet', 'park', '--move'], SUP);
    assert.notEqual(t.status, 0, t.out);
    assert.match(t.err, new RegExp(`a park --move would leave \\d goal\\(s\\) held by f-\\S+ off the move \\(.*${B}.*\\), and a move holds Upkeep only with the rest of the fleet: .*or fleet resume first, then fleet park --move`));
    assert.equal(F.lines().length, before, 'nothing written');
  } finally { F.done(); }
});
