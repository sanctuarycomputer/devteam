// Stalled means stuck or broken; a valid wait reads waiting (the owner's rule, 12-03). Three moves read
// stalled when nothing was stuck:
//   1. a goal's move borrowed from a ticket (via) carries that ticket move's since and flag, never the
//      goal's own age;
//   2. a move whose own finding (move-owed, move-stalled) is set aside by an ack with a reason reads
//      waiting, naming the reason, until that ack ends as metrics reads it (a dated ack at its until,
//      any other finding_ack_hours on); expired, it is stalled again;
//   3. the goal-met question waits for the release that carries the goal's last merged ticket where
//      its repo ships by tag (release "tag" and a release tag on main): "Waits for the release that
//      carries <ticket>", then owed once a tag holds the merge. A repo with no release tag ships at
//      merge, as before (test/next-moves-goal-rows.trigger.test.mjs).
// Fixture fleets drive the real CLI; every move is held to next-move@1's checker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { json } from './lib/kit.mjs';

const H = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const LOG = (P) => path.join(P.F.old, 'docs/devteam/run/log');
const append = (P, file, o) => fs.appendFileSync(path.join(LOG(P), file), `${JSON.stringify({ v: 1, ...o })}\n`);
// a worker's phase line, written at a time of the test's choosing
const phase = (P, id, at, from, to) => append(P, `${id}.jsonl`, { id: `h-${at.replace(/\D/g, '').slice(0, 8)}-${at.replace(/\D/g, '').slice(8, 17)}-${id}`, type: 'phase', op: 'new', at, by: id, from, to });
// an ack as cmdAck writes it, at a time of the test's choosing (one already past its until can't be
// written through the CLI)
const ackLine = (P, kind, subject, { at, until, reason, next = 'look again' }) => {
  const sv = fs.readdirSync(LOG(P)).find((f) => f.startsWith('supervisor'));
  const stamp = at.replace(/\D/g, '');
  append(P, sv, { id: `o-${stamp.slice(0, 8)}-${stamp.slice(8, 17)}-supervisor`, type: 'observation', op: 'new', at, by: 'supervisor', source: 'ack', kind: 'finding-ack', subject: `${kind} ${subject}`, detail: reason, source_ref: `metrics:${kind}:${subject}`, next, until, refs: [] });
};
// a ticket's merge on main, committed at a time of the test's choosing
const mergeAt = (P, id, at) => {
  const env = { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at };
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: landed`], { cwd: P.F.old, env });
  P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
  return new Date(P.F.g(['log', '-1', '--format=%cI'], P.F.old)).toISOString();
};
// the move findings on these subjects (a fixture fleet raises others of its own, a retro's)
const moveFindings = (P, ...on) => json(P.sup(['metrics', '--json'])).findings.filter((x) => /^move-|^no-next-move$/.test(x.kind) && on.some((s) => x.subject.startsWith(`${s} `)));
// the move findings set aside, with their acks (metrics' acknowledged)
const setAside = (P, subject) => json(P.sup(['metrics', '--json'])).acknowledged.filter((x) => /^move-/.test(x.kind) && x.subject === subject).map((x) => [x.kind, x.ack.until, x.ack.reason]);
const statusNext = (P, G) => { const L = P.sup(['status']).split('\n'); const i = L.findIndex((l) => l.includes(G)); assert.ok(i >= 0, `status names ${G}`); return L[i + 1]; };

test('a goal borrowing a ticket\'s give-word carries its since and flag; an ack with a reason makes both read waiting until it ends', async (t) => {
  const P = project('fs-word');
  const G = P.ready('The word');
  P.feature('word', G);
  P.ticket('ch-01-word', 'word');
  const began = iso(Date.now() - 7 * 24 * H);
  // asked for the word a week ago, and asked again under two hours ago: the move dates from the first
  phase(P, 'ch-01-word', began, null, 'awaiting-word');
  phase(P, 'ch-01-word', iso(Date.now() - 1.7 * H), 'awaiting-word', 'awaiting-word');
  const own = 'ticket:ch-01-word give-word:';

  await t.test('unacked: the ticket\'s move is stalled since the word was first asked, and the goal\'s copy carries that since and flag', () => {
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.move, tm.since, tm.flag, tm.rung], ['give-word', began, 'stalled', 2]);
    const gm = goalMove(P, G);
    assert.equal(gm.via, 'ticket:ch-01-word');
    assert.deepEqual([gm.move, gm.since, gm.flag, gm.rung, gm.words], [tm.move, tm.since, tm.flag, tm.rung, tm.words]);
    assert.deepEqual(P.goal(G).next_move, gm, 'goal show\'s next_move is the same move');
    assert.match(statusNext(P, G), /Give the word, or merge {2}7 d {2}stalled$/);
    assert.deepEqual(moveFindings(P, 'ticket:ch-01-word', `goal:${G}`).map((x) => [x.kind, x.subject]), [['move-stalled', own]]);
  });

  await t.test('an ack past its until sets nothing aside: still stalled', () => {
    ackLine(P, 'move-stalled', own, { at: iso(Date.now() - 3 * H), until: iso(Date.now() - H), reason: 'waited on the soak, now over' });
    assert.equal(P.need('ticket:ch-01-word').flag, 'stalled');
    assert.equal(goalMove(P, G).flag, 'stalled');
    assert.deepEqual(moveFindings(P, 'ticket:ch-01-word', `goal:${G}`).map((x) => x.subject), [own]);
  });

  await t.test('acked with a reason until tomorrow: the ticket and the goal read waiting, naming the reason and the until; no move finding', () => {
    const by = iso(Date.now() + 22 * H);
    P.sup(['ack', 'move-stalled', own, '--reason', 'the owner said go after the cutoff; promote tomorrow', '--next', 'run the promote step', '--by', by]);
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.flag, tm.rung, tm.since], ['waiting', 0, began]);
    assert.equal(tm.words, `Give the word, or merge; set aside until ${by.slice(0, 16)}Z: the owner said go after the cutoff; promote tomorrow`);
    const gm = goalMove(P, G);
    assert.deepEqual([gm.via, gm.flag, gm.rung, gm.since, gm.words], ['ticket:ch-01-word', 'waiting', 0, began, tm.words]);
    assert.deepEqual(P.goal(G).next_move, gm);
    const next = statusNext(P, G);
    assert.match(next, /set aside until .*: the owner said go after the cutoff; promote tomorrow {2}7 d {2}waiting$/);
    assert.doesNotMatch(next, /stalled/);
    assert.ok(Array.isArray(json(P.sup(['status', '--json'])).tickets), 'status --json still reads');
    assert.deepEqual(moveFindings(P, 'ticket:ch-01-word', `goal:${G}`), []);
    assert.deepEqual(setAside(P, own), [['move-stalled', by, 'the owner said go after the cutoff; promote tomorrow']], 'its finding is listed as set aside, with the ack');
  });
});

test('the goal-met question waits for the release that carries the last merged ticket, then is owed; an ack with a reason makes it waiting', async (t) => {
  const P = project('fs-release');
  // the repo ships by tag: a release on main before the goal's work
  P.F.g(['tag', 'v0.1.0'], P.F.old);
  const G = P.ready('Shipped work');
  P.feature('shipped', G);
  P.ticket('ch-11-ship', 'shipped');
  const merged = mergeAt(P, 'ch-11-ship', iso(Date.now() - 3 * 24 * H));

  await t.test('merged, in no release yet: it waits for the release that carries it, never stalled, no move finding', () => {
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.words, m.holder, m.flag, m.rung, m.since, m.via], ['waits-for-release', 'Waits for the release that carries ch-11-ship', 'supervisor', 'waiting', 0, merged, null]);
    assert.deepEqual(m.ref, { kind: 'ticket', id: 'ch-11-ship' });
    assert.match(statusNext(P, G), /Waits for the release that carries ch-11-ship {2}3 d {2}waiting$/);
    assert.deepEqual(moveFindings(P, 'ticket:ch-11-ship', `goal:${G}`), []);
  });

  const own = `goal:${G} ask-goal-met:`;
  await t.test('a release tag holds the merge: the supervisor asks (G13), since the merge, stalled by now', () => {
    P.F.g(['tag', 'v0.2.0'], P.F.old);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.words, m.since, m.flag], ['ask-goal-met', 'Ask you whether it is met', merged, 'stalled']);
    assert.match(statusNext(P, G), /Ask you whether it is met {2}3 d {2}stalled$/);
    assert.deepEqual(moveFindings(P, 'ticket:ch-11-ship', `goal:${G}`).map((x) => x.subject), [own]);
  });

  await t.test('acked with a reason: waiting, naming it, until the ack\'s own until', () => {
    const by = iso(Date.now() + 3 * 24 * H);
    P.sup(['ack', 'move-stalled', own, '--reason', 'the measure needs its first scheduled run', '--next', 'ask once the job has run', '--by', by]);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.flag, m.rung], ['ask-goal-met', 'waiting', 0]);
    assert.equal(m.words, `Ask you whether it is met; set aside until ${by.slice(0, 16)}Z: the measure needs its first scheduled run`);
    assert.match(statusNext(P, G), /set aside until .*: the measure needs its first scheduled run {2}3 d {2}waiting$/);
    assert.deepEqual(moveFindings(P, 'ticket:ch-11-ship', `goal:${G}`), []);
    assert.deepEqual(setAside(P, own), [['move-stalled', by, 'the measure needs its first scheduled run']]);
  });
});
