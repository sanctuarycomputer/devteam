// idle-planning reads the acks of a goal's planner start (kit-1755). A goal whose own move, start a
// planner (or plan the next features), the supervisor set aside with a reason and a date (ack
// move-stalled … --next --by) is neither counted nor named by idle-planning, or by memory-full in its
// place, until that date passes. An ack that has ended (the date gone by, the goal redefined, its move
// another one now) hides nothing, and the goal's own row still shows the move, its holder and the
// reason. Fixture fleets drive the real CLI; a stall takes no time here (next_move_stall_hours 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HOUR = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const STALL = { next_move_stall_hours: 0 };
const REASON = 'every session is on a ticket until the trial ends';
const own = (G, move = 'start-planner') => `goal:${G} ${move}:`;
const ack = (P, G, { by = iso(Date.now() + 22 * HOUR), move } = {}) => { P.sup(['ack', 'move-stalled', own(G, move), '--reason', REASON, '--next', 'start its planner', '--by', by]); return by; };
const metrics = (P, env) => json(P.F.ok(P.F.old, ['metrics', '--json'], env));
// the goals idle-planning names, by its count, its detail (titles) and its suggestion (ids)
const names = (P, goals, m = metrics(P)) => {
  const f = m.findings.find((x) => x.kind === 'idle-planning');
  return { count: f?.subject ?? null, detail: goals.filter(([t]) => f?.detail.includes(`"${t}"`)).map(([t]) => t), suggestion: goals.filter(([, G]) => f?.suggestion.includes(G)).map(([t]) => t) };
};
const only = (...ts) => ({ count: ts.length ? `${ts.length} goal${ts.length > 1 ? 's' : ''}` : null, detail: ts, suggestion: ts });
// the until of each ack of the goal, moved into the past, in the log lines the kit wrote
const expire = (P, G) => {
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    const file = path.join(dir, f);
    const lines = cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').map((l) => {
      const o = l ? JSON.parse(l) : {};
      if (o.kind !== 'finding-ack' || !o.subject.includes(G)) return l;
      n++;
      return JSON.stringify({ ...o, until: iso(Date.now() - 60000) });
    });
    fs.writeFileSync(file, lines.join('\n'));
  }
  assert.ok(n, `an ack of ${G} is in the log`);
};

test('a goal whose planner start is set aside until a date: idle-planning is quiet about it until then', async (t) => {
  const P = project('ipa-one', STALL);
  const A = P.defined('Set me aside');
  const all = [['Set me aside', A]];
  await t.test('A1 not acked: counted and named', () => assert.deepEqual(names(P, all), only('Set me aside')));
  const by = ack(P, A);
  const acked = metrics(P);
  await t.test('A2 acked with --next and --by: no idle-planning', () => assert.deepEqual(names(P, all, acked), only()));
  await t.test('A3 the goal\'s own row still shows the move, its holder and the reason, and metrics lists the ack', () => {
    const m = goalMove(P, A);
    assert.deepEqual([m.move, m.holder, m.flag, m.words], ['start-planner', 'supervisor', 'waiting', `Start a planner; set aside until ${by.slice(0, 16)}Z: ${REASON}`]);
    assert.deepEqual(P.goal(A).next_move, m, 'goal show has the same move');
    assert.deepEqual(acked.acknowledged.filter((x) => x.subject === own(A)).map((x) => [x.kind, x.ack.until, x.ack.reason]), [['move-stalled', by, REASON]]);
  });
  expire(P, A);
  await t.test('A4 the date gone by: counted and named again', () => assert.deepEqual(names(P, all), only('Set me aside')));
  // the kit takes a new ack once the last has ended
  ack(P, A);
  expire(P, A);
  const last = ack(P, A, { by: iso(Date.now() + 23 * HOUR) });
  await t.test('A5 the budget\'s last ack (the third): quiet until its date too, as metrics lists it', () => {
    const m = metrics(P);
    assert.deepEqual(m.acknowledged.filter((x) => x.subject === own(A)).map((x) => x.ack.until), [last]);
    assert.deepEqual(names(P, all, m), only());
  });
});

test('goals set aside, a draft\'s start-planner, a design sent back and a ready goal\'s plan-next-features, and one not: only that one is named', () => {
  const P = project('ipa-two', STALL);
  const A = P.defined('Aside draft'), B = P.defined('Open draft'), C = P.ready('Aside ready'), E = P.defined('Aside sent back');
  const all = [['Aside draft', A], ['Open draft', B], ['Aside ready', C], ['Aside sent back', E]];
  P.owner(['goal', 'decide', E, 'refine', '--notes', 'smaller', '--force']);
  ack(P, E, { move: 'rework-design' });
  ack(P, A);
  ack(P, C, { move: 'plan-next-features' });
  assert.deepEqual(names(P, all), only('Open draft'));
});

test('an ack of another move of the goal, not a planner\'s start, hides nothing', () => {
  const P = project('ipa-other', STALL);
  P.onMain('gaps.txt', '0\n');
  const A = P.ready('At its target', { source: 'repo' });
  P.sup(['ack', 'move-stalled', own(A, 'ask-goal-met'), '--reason', REASON, '--next', 'ask', '--by', iso(Date.now() + 22 * HOUR)]);
  const m = goalMove(P, A);
  assert.deepEqual([m.move, m.flag], ['ask-goal-met', 'waiting'], 'its move is set aside');
  assert.deepEqual(names(P, [['At its target', A]]), only('At its target'), 'it still needs planning');
});

test('an ack that has ended hides nothing', async (t) => {
  const P = project('ipa-ended', STALL);
  const A = P.defined('Redefined'), B = P.defined('Approved'), C = P.defined('Still aside');
  const all = [['Redefined', A], ['Approved', B], ['Still aside', C]];
  for (const G of [A, B, C]) ack(P, G);
  P.sup(['goal', 'set', A, '--outcome', 'it holds, and stays so']);
  await t.test('C1 the goal redefined since: named again, the other two not', () => assert.deepEqual(names(P, all), only('Redefined')));
  P.sup(['goal', 'set', B, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  P.owner(['goal', 'decide', B, 'approve', '--force']);
  await t.test('C2 its move another one now (approved: plan the next features): named again', () => {
    assert.equal(goalMove(P, B).move, 'plan-next-features');
    assert.deepEqual(names(P, all), only('Redefined', 'Approved'));
  });
});

test('an owed move, not yet stalled, set aside: quiet as well', () => {
  const P = project('ipa-owed', { next_move_owed_minutes: 0 });
  const A = P.defined('Owed');
  P.owner(['goal', 'decide', A, 'refine', '--notes', 'smaller', '--force']);
  const all = [['Owed', A]];
  assert.equal(goalMove(P, A).flag, 'owed');
  assert.deepEqual(names(P, all), only('Owed'), 'not acked: named');
  P.sup(['ack', 'move-owed', own(A, 'rework-design'), '--reason', REASON]);
  assert.deepEqual(names(P, all), only(), 'acked: not named');
});

test('memory-full, in idle-planning\'s place, counts no goal set aside', async (t) => {
  const P = project('ipa-memory', STALL);
  const A = P.defined('Aside'), B = P.defined('Open');
  ack(P, A);
  const GB = 1024 ** 3;
  const cg = fs.mkdtempSync(path.join(P.F.base, 'cgroup-'));
  for (const [f, v] of [['memory.max', 32 * GB], ['memory.current', 31 * GB], ['memory.stat', `anon ${30 * GB}\nfile ${GB}`]]) fs.writeFileSync(path.join(cg, f), `${v}\n`);
  const full = () => metrics(P, { DEVTEAM_CGROUP: cg, DEVTEAM_MEMINFO: path.join(P.F.base, 'none') }).findings.find((f) => f.kind === 'memory-full')?.detail ?? null;
  await t.test('D1 one of two set aside: one waits for a planner', () => assert.match(full() ?? '', /, and 1 waiting for a planner$/));
  ack(P, B);
  await t.test('D2 both set aside: nothing waits, so no memory-full', () => assert.equal(full(), null));
});
