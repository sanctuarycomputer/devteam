// next-moves (kit-288): holds, the queue for a planner slot, and the flags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, moveErrors, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { hasTmux, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('next-moves: holds, the queue for a planner slot, and a state no row knows', async (t) => {
  const P = project('holds', { max_active_planners: 1 });
  await t.test('parked by the owner: quiet, never flagged (G2)', () => {
    const G = P.defined('Parked one');
    P.owner(['goal', 'hold', G, 'park', '--owner']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'parked');
    assert.equal(m.words, 'Parked by you');
    assert.equal(m.holder, 'owner');
    assert.equal(m.quiet, 'hold');
    assert.equal(m.flag, null);
  });
  await t.test('draining with nothing of it running: quiet (G3)', () => {
    const G = P.defined('Drained one');
    P.owner(['goal', 'hold', G, 'drain', '--owner', '--reason', 'finishing up']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'draining');
    assert.equal(m.quiet, 'drain');
    assert.equal(m.holder, 'owner', 'whoever set it');
  });
  await t.test('drained for a ticket that then merges: release, the supervisor\'s, owed at once (G3)', () => {
    const O = P.ready('Other work');
    P.feature('otherwork', O);
    P.ticket('ch-81-other', 'otherwork');
    const G = P.defined('Drained for a ticket');
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'waits on the other work', '--for', 'ch-81-other']);
    const before = P.raw(`goal:${G}`);
    assert.equal(before.move, 'draining', 'its cause is open: quiet');
    assert.equal(before.quiet, 'drain');
    P.merge('ch-81-other');
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'release');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Release the drain: "Ticket ch-81-other" merged is done');
    assert.equal(m.command, `goal hold ${G} run --reason "…"`);
    assert.equal(m.quiet, null);
    assert.equal(m.flag, 'owed', 'owed at once, before next_move_owed_minutes');
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('the owner\'s drain for a ticket that merges: release, the owner\'s, with no command (G3)', () => {
    const O = P.ready('More other work');
    P.feature('moreother', O);
    P.ticket('ch-82-other', 'moreother');
    const G = P.defined('Drained by the owner');
    P.owner(['goal', 'hold', G, 'drain', '--owner', '--reason', 'after the other work', '--for', 'ch-82-other']);
    assert.equal(P.raw(`goal:${G}`).move, 'draining');
    P.merge('ch-82-other');
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'draining', 'the owner\'s drain stays G3 (kit-572)');
    assert.equal(m.holder, 'owner', 'the owner set it, so the owner releases it');
    assert.equal(m.command, null);
    assert.equal(m.quiet, 'drain', 'quiet: the owner ends it');
  });
  await t.test('a drain whose date has gone by: review-hold, owed at once (G3)', () => {
    const G = P.defined('Drained until a date');
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'the vendor said next week', '--for', 'external:the vendor', '--until', today]);
    assert.equal(P.raw(`goal:${G}`).move, 'draining', 'its date is today: not gone by yet');
    // the hold line as an older hold left it (a hold refuses a past date)
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    const files = fs.readdirSync(dir).map((f) => path.join(dir, f)).filter((f) => cliRead(fs.readFileSync, fs, f, 'utf8').includes(`"hold_until":"${today}"`));
    assert.equal(files.length, 1);
    fs.writeFileSync(files[0], cliRead(fs.readFileSync, fs, files[0], 'utf8').replace(`"hold_until":"${today}"`, `"hold_until":"${yesterday}"`));
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'review-hold');
    assert.equal(m.words, `Its hold date passed on ${yesterday}: release it or hold it again`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.command, `goal hold ${G} run --reason "…"`);
    assert.equal(m.flag, 'owed');
  });
  await t.test('draining with its planner still running: not quiet, the planner\'s move (G9)', () => {
    const G = P.defined('Draining, planned');
    P.planner('drainplanned', G);
    P.owner(['goal', 'hold', G, 'drain', '--owner', '--reason', 'finishing up']);
    const m = goalMove(P, G);
    assert.notEqual(m.move, 'draining');
    assert.equal(m.via, 'planner:drainplanned');
  });
  await t.test('met and let go: no move (G1)', () => {
    const G = P.gappy('Let go');
    P.owner(['goal', 'decide', G, 'let-go']);
    assert.equal(P.move(`goal:${G}`), undefined, 'let go');
    const M = P.ready('Met');
    P.feature('metgoal', M);
    P.ticket('ch-82-met', 'metgoal');
    P.merge('ch-82-met');
    const Q = P.ask(['--class', 'goal-met', '--goal', M, '--recommendation', 'yes']);
    P.owner(['answer', Q, 'Yes']);
    assert.equal(P.goal(M).status, 'met');
    assert.equal(P.move(`goal:${M}`), undefined, 'met');
  });
  await t.test('a defined draft while the planner slots are full: quiet, the queue (G11)', { skip: hasTmux ? false : 'needs tmux: a planner fills its slot only with its window open' }, () => {
    const G = P.defined('Waits for a slot');
    P.planner('slottaker', P.defined('Takes the slot'));
    P.window('plan-slottaker');
    const m = goalMove(P, G);
    assert.equal(m.move, 'start-planner');
    assert.equal(m.quiet, 'queue');
    assert.equal(m.flag, null);
  });
  await t.test('a state no row knows: no next move (G20), held by nobody, flag none', () => {
    // a ready goal with no source, its work all merged: nothing reads it, and nobody is asked
    const G = P.ready('Unread', { source: 'none' });
    P.feature('unread', G);
    P.ticket('ch-81-one', 'unread');
    P.merge('ch-81-one');
    const m = goalMove(P, G);
    assert.equal(m.move, 'no-next-move');
    assert.equal(m.words, 'No next move');
    assert.equal(m.holder, 'nobody');
    assert.equal(m.flag, 'none');
    assert.equal(m.since, P.lastChange(G));
  });
});

test('next-moves: flags come from holder and age alone, with the two settings', async (t) => {
  await t.test('the settings: defaults 60 and 24, on the Settings page', () => {
    const P = project('flag-defaults');
    const rows = json(P.F.ok(P.F.old, ['dashboard-data'])).settings_all;
    for (const [key, value] of [['next_move_owed_minutes', 60], ['next_move_stall_hours', 24]]) {
      const r = rows.find((x) => x.key === key) ?? assert.fail(`${key} is on the Settings page`);
      assert.equal(r.value, value);
      assert.equal(r.default, value);
      assert.equal(r.group, 'Questions and findings');
      assert.equal(r.shown, 'value');
    }
    const G = P.gappy('Fresh');
    const m = goalMove(P, G);
    assert.equal(m.flag, null, 'a fresh supervisor move is not owed yet');
    assert.equal(m.rung, 0);
  });
  await t.test('past next_move_owed_minutes: a supervisor move is owed, an owner\'s and a quiet one are not', () => {
    const P = project('flag-owed', { next_move_owed_minutes: 0 });
    const S = P.gappy('Owed');
    const O = P.gappy('Asked');
    P.ask(['--kind', 'goal-definition', '--goal', O, '--question', 'What is Asked for?']);
    const H = P.defined('Held');
    P.owner(['goal', 'hold', H, 'park', '--owner']);
    const s = P.raw(`goal:${S}`);
    assert.equal(s.flag, 'owed');
    assert.equal(s.rung, 1);
    assert.equal(P.raw(`goal:${O}`).flag, 'waiting', 'the owner never owes: an open question is a known wait');
    assert.equal(P.raw(`goal:${H}`).flag, null, 'quiet');
    P.moves();
  });
  await t.test('past next_move_stall_hours: an owner\'s question is waiting (a known wait), a quiet move unflagged', () => {
    const P = project('flag-stalled', { next_move_stall_hours: 0 });
    const O = P.gappy('Asked long ago');
    P.ask(['--kind', 'goal-definition', '--goal', O, '--question', 'What is it for?']);
    const H = P.defined('Held long');
    P.owner(['goal', 'hold', H, 'park', '--owner']);
    const o = P.raw(`goal:${O}`);
    assert.equal(o.holder, 'owner');
    assert.equal(o.flag, 'waiting');
    assert.equal(o.rung, 0);
    assert.equal(P.raw(`goal:${H}`).flag, null, 'quiet');
    P.moves();
  });
  await t.test('past both: a supervisor move is stalled at rung 2, not owed', () => {
    const P = project('flag-both', { next_move_owed_minutes: 0, next_move_stall_hours: 0 });
    const S = P.gappy('Owed and stalled');
    const s = P.raw(`goal:${S}`);
    assert.equal(s.holder, 'supervisor');
    assert.equal(s.flag, 'stalled');
    assert.equal(s.rung, 2);
    P.moves();
  });
  await t.test('a fleet drain with nothing of the goal running: quiet (G3)', () => {
    const P = project('fleet-drain');
    // a fleet drain (the old drain act is retired: only fleet drain --move moves)
    const G = P.defined('Under a fleet drain');
    P.sup(['fleet', 'drain', '--move']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'draining');
    assert.equal(m.quiet, 'drain');
    assert.equal(m.flag, null);
  });
});
