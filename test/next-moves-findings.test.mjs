// The move findings of the next-move table (kit-290): move-owed, move-stalled and no-next-move,
// raised by collectMetrics from nextMoves() after every other finding, only on a move's own subject
// (never a quiet or a copied one), and never while a high finding the move's covered_by names is
// raised on its subject, un-acked, nor, while it is only owed, one it names on "*"; and the hub's cache, run/cache/next-moves.json, written by every metrics run and again as
// observe-metrics' last step. Fixture projects drive the real CLI; the cover rule is also run on its
// own, loaded from devteam.mjs under node:vm (as test/credentials.test.mjs loads parseArgs), so a
// finding no kit raises yet (goal-work-merged) can be passed in as raised.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { here, loadMoveFindings, move, MOVE_KINDS, project } from './lib/kit-1202-next-moves-findings.mjs';
import { json } from './lib/kit.mjs';
import { familyText } from './lib/kit-1202-shared.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('next-moves A8: quiet moves: holds, drains, the queue for a slot, never raise a finding', async (t) => {
  // owed and stalled at once: every move that isn't quiet raises one
  const P = project('a8', { next_move_owed_minutes: 0, next_move_stall_hours: 0, max_active_tickets: 1, max_active_planners: 1 });
  const parked = P.ready('Parked');
  P.owner(['goal', 'hold', parked, 'park', '--owner']);
  const letGo = P.ready('Let go');
  P.feature('letgo', letGo);
  P.ticket('ch-05-letgo', 'letgo');
  P.owner(['goal', 'decide', letGo, 'let-go']);
  const drained = P.ready('Drained');
  P.feature('drained', drained);
  P.ticket('ch-01-drained', 'drained');
  P.owner(['goal', 'hold', drained, 'drain', '--owner', '--reason', 'finishing up']);
  const running = P.ready('Running');
  P.feature('running', running);
  P.ticket('ch-02-building', 'running');
  P.phase('ch-02-building', 'build');
  P.ticket('ch-03-queued', 'running');
  const slotless = P.defined('Waits for a slot');
  P.planner('slottaker', P.defined('Takes the slot'));
  // a planner fills its slot only with its window open: a branch whose window is gone runs nothing
  const slotTaken = P.window('plan-slottaker');
  await t.test('each is quiet, with no flag: a park, a ticket under a let-go, a goal drain, the slot queue, the planner queue', () => {
    const want = { [`goal:${parked}`]: 'hold', 'ticket:ch-05-letgo': 'hold', [`goal:${drained}`]: 'drain', 'ticket:ch-01-drained': 'drain', 'ticket:ch-03-queued': 'queue', ...(slotTaken ? { [`goal:${slotless}`]: 'queue' } : {}) };
    for (const [s, q] of Object.entries(want)) {
      const m = P.move(s);
      assert.equal(m.quiet, q, `${s} is quiet (${q})`);
      assert.equal(m.flag, null, `${s} has no flag`);
    }
  });
  await t.test('none raises a move finding; a move that isn\'t quiet does', () => {
    const all = P.raised();
    for (const s of [`goal:${parked}`, 'ticket:ch-05-letgo', `goal:${drained}`, 'ticket:ch-01-drained', 'ticket:ch-03-queued', `goal:${slotless}`]) assert.deepEqual(P.on(s, all), [], `${s} raises nothing`);
    assert.equal(P.on('ticket:ch-02-building', all).length, 1, `the building ticket, not quiet, raises one: ${JSON.stringify(all)}`);
  });
  await t.test('a fleet drain: a goal with nothing running and a ticket not started are quiet and raise nothing; a parked one is to resume', () => {
    P.ticket('ch-04-parked', 'running');
    P.phase('ch-04-parked', 'build');
    P.phase('ch-04-parked', 'parked', ['--note', 'parked']);
    // a fleet drain (the old drain act is retired: only fleet drain --move moves)
    const fresh = P.ready('Fresh in a drain');
    P.sup(['fleet', 'drain', '--move']);
    const all = P.raised();
    for (const [s, q] of [[`goal:${fresh}`, 'drain'], ['ticket:ch-03-queued', 'drain']]) {
      assert.equal(P.move(s).quiet, q, `${s} is quiet (${q})`);
      assert.deepEqual(P.on(s, all), [], `${s} raises nothing`);
    }
    // a parked one under a fleet drain is no longer quiet (the old drain act parked everything): a
    // draining goal finishes what it started, so it is to resume
    assert.equal(P.move('ticket:ch-04-parked').quiet, null);
  });
  await t.test('the machine\'s memory full: a ready ticket and a defined draft wait in the queue, quiet, and raise nothing', () => {
    const Q = project('a8-memory', { next_move_owed_minutes: 0, next_move_stall_hours: 0 });
    const G = Q.ready('Memory');
    Q.feature('memory', G);
    Q.ticket('ch-06-memory', 'memory');
    const D = Q.defined('Waits for memory');
    // a 32 GiB container at 85%, over the default 80% ceiling (as test/memory-ceiling.test.mjs fakes it)
    const GB = 1024 ** 3;
    const cg = fs.mkdtempSync(path.join(Q.F.base, 'cgroup-'));
    fs.writeFileSync(path.join(cg, 'memory.max'), `${32 * GB}\n`);
    fs.writeFileSync(path.join(cg, 'memory.current'), `${Math.round(28.2 * GB)}\n`);
    fs.writeFileSync(path.join(cg, 'memory.stat'), `anon ${Math.round(27.2 * GB)}\nfile ${GB}\n`);
    const M = { DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(Q.F.base, 'no-such-file') };
    const moves = json(Q.F.ok(Q.F.old, ['moves', '--json'], M)).moves;
    const m = json(Q.F.ok(Q.F.old, ['metrics', '--json'], M));
    assert.ok(m.findings.some((x) => x.kind === 'memory-full'), 'memory is full');
    const all = [...m.findings, ...m.acknowledged].filter((x) => MOVE_KINDS.includes(x.kind));
    for (const s of ['ticket:ch-06-memory', `goal:${D}`]) {
      const mv = moves.find((x) => x.subject === s) ?? assert.fail(`${s} has a move`);
      assert.equal(mv.quiet, 'queue', `${s} waits in the queue`);
      assert.deepEqual(Q.on(s, all), [], `${s} raises nothing`);
    }
  });
  await t.test('alone: a quiet move raises nothing, whatever its flag says', () => {
    const moveFindings = loadMoveFindings();
    for (const quiet of ['hold', 'drain', 'queue']) assert.deepEqual(moveFindings([move({ quiet })], []), [], `quiet ${quiet}`);
  });
});

test('next-moves: idle-capacity reads the rows: a ticket its component\'s cap holds back isn\'t offered', () => {
  const P = project('capacity', { max_active_tickets: 5, max_active_per_component: 1 });
  const G = P.ready('Capped');
  P.feature('capped', G);
  P.ticket('ch-51-running', 'capped');
  P.phase('ch-51-running', 'build');
  P.ticket('ch-52-capped', 'capped');
  const m = P.move('ticket:ch-52-capped');
  assert.equal(m.move, 'waits-for-slot', 'its component is at its cap (T12)');
  const idle = P.metrics().findings.filter((x) => x.kind === 'idle-capacity');
  assert.deepEqual(idle.map((x) => x.subject), [], `idle-capacity offers nothing the rows hold back: ${JSON.stringify(idle)}`);
  P.ticket('ch-53-other', 'capped', { component: 'other' });
  assert.equal(P.move('ticket:ch-53-other').move, 'start-worker');
  assert.deepEqual(P.metrics().findings.filter((x) => x.kind === 'idle-capacity').map((x) => x.subject), ['1 ready'], 'a ticket the rows would start is offered');
});

test('next-moves: the tick reads the moves: supervisor.md §3 step 9 and planning.md\'s "Met is the owner\'s word"', () => {
  const doc = (p) => cliRead(fs.readFileSync, fs, path.join(here, '..', 'docs', 'devteam', 'process', p), 'utf8');
  const tick = doc('supervisor.md').split(/^## /m).find((s) => s.startsWith('3. The tick'));
  assert.ok(tick, 'supervisor.md has §3');
  const step9 = tick.split('\n').find((l) => /^9\. /.test(l));
  assert.ok(step9, '§3 has a step 9');
  assert.match(step9, /moves --holder supervisor/);
  const met = doc('planning.md').split('\n').find((l) => l.includes('Met is the owner\'s word'));
  assert.ok(met, 'planning.md has the paragraph');
  assert.match(met, /next-move table/);
});

test('next-moves: each check this file names is a real test of its own, and no fixture or comment names one', () => {
  const name = new RegExp(`next-moves ${'A'}\\d+:`);
  const own = familyText(import.meta.url, ['owed', 'output']);
  const named = own.split('\n').filter((l) => name.test(l));
  assert.deepEqual(named.map((l) => l.match(new RegExp(`next-moves ${'A'}(\\d+):`))[1]), ['8', '9', '10', '11', '12'], named.join('\n'));
  for (const l of named) assert.match(l, new RegExp(`^test\\('next-moves ${'A'}\\d+: .+', (async )?\\(t?\\) => \\{$`), `a check is named only as a test's own name, never skipped: ${l}`);
  const fix = path.join(here, 'fixtures', 'next-moves-findings');
  for (const f of fs.existsSync(fix) ? fs.readdirSync(fix, { recursive: true }) : []) {
    const p = path.join(fix, String(f));
    if (fs.statSync(p).isFile()) assert.doesNotMatch(cliRead(fs.readFileSync, fs, p, 'utf8'), name, `${f} names no check`);
  }
});
