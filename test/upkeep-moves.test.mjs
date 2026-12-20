// Fleet moves and goals that hold themselves (reviews 12 to 15): a move never takes or changes a goal
// held by its own hold, the undo removes exactly what it wrote, a --move that can't be one move of the
// fleet refuses, every --move that succeeds holds Upkeep, and a move's bound and held hours come only
// from lines the log accepted. Split from upkeep-never-paused.test.mjs to keep each file in CI's limit.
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
