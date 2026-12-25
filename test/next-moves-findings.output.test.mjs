// next-moves (kit-290): no-next-move for a state no row knows, and what the table writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, sleep, SRC } from './lib/kit-1202-next-moves-findings.mjs';
import { json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('next-moves A11: no-next-move: a state no row knows raises it, high', async (t) => {
  const P = project('a11');
  await t.test('a ready goal no row knows: no source, its work all merged (G20)', () => {
    const G = P.ready('Unread', { source: 'none' });
    P.feature('unread', G);
    P.ticket('ch-31-one', 'unread');
    P.merge('ch-31-one');
    assert.equal(P.move(`goal:${G}`).move, 'no-next-move');
    const f = P.on(`goal:${G}`);
    assert.deepEqual(f.map((x) => [x.severity, x.kind, x.subject]), [['high', 'no-next-move', `goal:${G} no-next-move:`]]);
    assert.match(f[0].suggestion, /knowledge add --kit/);
  });
  await t.test('a ticket in a phase no ticket row knows (T14)', () => {
    const G = P.ready('Odd phase');
    P.feature('odd', G);
    P.ticket('ch-32-odd', 'odd');
    P.phase('ch-32-odd', 'build');
    // a phase line the schema allows but no ticket row reads: the supervisor's own phase, on a ticket
    const live = path.join(P.F.old, 'docs/devteam/run/log');
    const file = fs.readdirSync(live).find((f) => cliRead(fs.readFileSync, fs, path.join(live, f), 'utf8').includes('"by":"ch-32-odd"'));
    const last = cliRead(fs.readFileSync, fs, path.join(live, file), 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'phase' && l.by === 'ch-32-odd').at(-1);
    sleep(5);
    const at = new Date().toISOString();
    fs.appendFileSync(path.join(live, file), `${JSON.stringify({ ...last, id: `${last.id.split('-')[0]}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-ch-32-odd`, at, from: 'build', to: 'supervisor' })}\n`);
    const m = P.move('ticket:ch-32-odd');
    assert.equal(m.move, 'no-next-move');
    assert.equal(m.holder, 'nobody');
    assert.deepEqual(P.on('ticket:ch-32-odd').map((x) => [x.severity, x.kind]), [['high', 'no-next-move']]);
  });
});

test('next-moves A12: output: moves, /api/data, goal views and status carry the table, and metrics writes the hub\'s cache', async (t) => {
  // owed at once, so the cache has a flag to carry (the draft's G6)
  const P = project('a12', { next_move_owed_minutes: 0 });
  const G = P.ready('Shown');
  P.feature('shown', G);
  P.ticket('ch-41-shown', 'shown');
  P.phase('ch-41-shown', 'build');
  P.ticket('ch-42-waits', 'shown', { depends_on: ['ch-41-shown'] });
  const D = P.gappy('A draft');
  P.planner('planned', P.defined('Being planned'));
  await t.test('moves --json: next_move 1, every running goal, active ticket and planner exactly once', () => {
    const out = json(P.F.ok(P.F.old, ['moves', '--json']));
    assert.equal(out.next_move, 1);
    const subjects = out.moves.map((m) => m.subject);
    assert.equal(new Set(subjects).size, subjects.length, `no subject twice: ${subjects.join(', ')}`);
    const goals = json(P.F.ok(P.F.old, ['goal', 'list', '--json'])).filter((g) => !['met', 'abandoned'].includes(g.status) && !/upkeep/i.test(g.title ?? '')).map((g) => `goal:${g.id}`);
    for (const s of [...goals, 'ticket:ch-41-shown', 'ticket:ch-42-waits', 'planner:planned']) assert.equal(subjects.filter((x) => x === s).length, 1, `${s} once in ${subjects.join(', ')}`);
    assert.ok(goals.includes(`goal:${D}`) && goals.includes(`goal:${G}`));
  });
  await t.test('/api/data next_moves and each goal view\'s next_move match it', () => {
    const moves = P.moves();
    const d = json(P.F.ok(P.F.old, ['dashboard-data']));
    const bySubject = (xs) => Object.fromEntries(xs.map((m) => [m.subject, { ...m, since: undefined }]));
    assert.deepEqual(bySubject(d.next_moves), bySubject(moves));
    for (const g of d.ooda.goals.filter((x) => moves.some((m) => m.subject === `goal:${x.id}`))) assert.deepEqual({ ...g.next_move, since: undefined }, { ...moves.find((m) => m.subject === `goal:${g.id}`), since: undefined }, g.id);
    assert.equal(json(P.F.ok(P.F.old, ['goal', 'show', G])).next_move.subject, `goal:${G}`);
  });
  await t.test('status prints each running goal\'s move', () => {
    const status = P.F.ok(P.F.old, ['status']).split('\n');
    for (const id of [G, D]) {
      const at = status.findIndex((l) => /^goal\s/.test(l) && l.includes(id));
      assert.ok(at >= 0, `${id} in status:\n${status.join('\n')}`);
      assert.match(status[at + 1], /^\s+next: \S+ {2}\S/);
    }
  });
  const cache = path.join(P.F.old, 'docs/devteam/run/cache/next-moves.json');
  await t.test('metrics writes run/cache/next-moves.json: next_move 1, its time, the goals\' moves', () => {
    fs.rmSync(cache, { force: true });
    const before = Date.now();
    P.metrics();
    const c = json(cliRead(fs.readFileSync, fs, cache, 'utf8'));
    assert.deepEqual(Object.keys(c).sort(), ['at', 'moves', 'next_move']);
    assert.equal(c.next_move, 1);
    assert.ok(Date.parse(c.at) >= before - 1000, c.at);
    const goalMoves = P.moves().filter((m) => m.subject.startsWith('goal:'));
    assert.deepEqual(c.moves.map((m) => m.subject).sort(), goalMoves.map((m) => m.subject).sort(), 'the goals\' moves, and only theirs');
    // each as the table has it, flag and all: the hub reads the flags from here
    const bySubject = (xs) => Object.fromEntries(xs.map((m) => [m.subject, m]));
    assert.deepEqual(bySubject(c.moves), bySubject(goalMoves), 'each move field by field');
    assert.equal(bySubject(c.moves)[`goal:${D}`]?.flag, 'owed', 'the draft\'s owed flag reaches the cache');
  });
  await t.test('observe-metrics writes it again as its last step: newer than every line the tick wrote', () => {
    fs.rmSync(cache, { force: true });
    P.sup(['observe-metrics']);
    const c = json(cliRead(fs.readFileSync, fs, cache, 'utf8'));
    const lines = json(P.F.ok(P.F.old, ['log', '--json']));
    const lastAt = lines.map((l) => l.created_at ?? l.at).filter(Boolean).sort().at(-1);
    assert.ok(c.at >= lastAt, `the cache (${c.at}) is newer than the last line (${lastAt})`);
    assert.ok(lines.some((l) => l.type === 'observation' && l.detector === 'metrics'), 'the tick wrote observations');
    // and nothing after it: its last statements are the fresh read and the write, after the
    // worktree tidy (which this fixture, with no finished worktree, writes nothing for)
    const i = SRC.indexOf('\nasync function cmdObserveMetrics(');
    const body = SRC.slice(i, SRC.indexOf('\n}\n', i));
    const tail = body.trimEnd().split('\n').filter((l) => !/^\s*\/\//.test(l)).slice(-3).map((l) => l.trim());
    // (its moves read at one sha, as the findings are: readsAtOneSha)
    assert.deepEqual(tail, ['tidyFinishedWorktrees();', 'dropLogCache();', 'writeMovesCache(readsAtOneSha(() => nextMoves()));'], 'the cache is written last, after the tidy');
  });
  await t.test('the cache is no older than the newest line it read, though a line\'s time runs ahead of the clock', () => {
    // appendLog keeps each file's times increasing, so a busy file's next line can carry a time
    // past the clock; one a minute ahead stands in for it
    const live = path.join(P.F.old, 'docs/devteam/run/log');
    const file = fs.readdirSync(live).filter((f) => f.endsWith('.jsonl')).sort().at(-1);
    const obs = cliRead(fs.readFileSync, fs, path.join(live, file), 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'observation').at(-1) ?? assert.fail('an observation line to copy');
    const ahead = new Date(Date.now() + 60000).toISOString();
    fs.appendFileSync(path.join(live, file), `${JSON.stringify({ ...obs, id: `o-${ahead.slice(0, 10).replace(/-/g, '')}-${ahead.slice(11, 23).replace(/[:.]/g, '')}-${obs.by}`, at: ahead })}\n`);
    fs.rmSync(cache, { force: true });
    P.metrics();
    const c = json(cliRead(fs.readFileSync, fs, cache, 'utf8'));
    assert.ok(c.at >= ahead, `the cache (${c.at}) is no older than the line it read (${ahead})`);
  });
});
