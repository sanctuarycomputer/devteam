// Threads bound to work (kit-576; design every-wait-names-its-cause-and-every-put, "Threads bound to
// work"): an open thread is a subject, thread:<t-id>, when an owner turn waits on the supervisor (H1)
// or something names it by kit-178's list of places. While a thing that names it is live the thread
// takes that thing's move (H2); once every one has ended, the supervisor proposes it ready (H3). A
// thread named by nothing, or only by a goal, has no move: that is kit-178's untracked-work.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { addTicket, project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json, line, testDir } from './lib/kit.mjs';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

// A thread or turn line as the kit would have written it agoMs back (owner lines carry their
// channel); its id from that time, a few ms apart so no two lines share one.
function hand(P, by, o, agoMs) {
  sleep(3);
  const at = iso(Date.now() - agoMs);
  const id = `${{ thread: 't', turn: 'u' }[o.type]}-${stamp(at)}-${by}`;
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${by}-${at.slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at, by }));
  return { id, at };
}
// An owner's thread, the owner's first turn in it, and (unless reply is null) the supervisor's reply
// with refs: the reply leaves nothing owed, so only what names the thread can give it a move.
function thread(P, title, reply = {}) {
  const t = hand(P, 'owner', { type: 'thread', title }, 2 * HOUR).id;
  const asked = hand(P, 'owner', { type: 'turn', thread: t, text: `please look at ${title}` }, 2 * HOUR - 1000);
  if (reply) hand(P, 'supervisor', { type: 'turn', thread: t, text: 'On it.', ...reply }, HOUR);
  return { t, asked: asked.at };
}
// a read with the wall clock pinned ms ahead (test/lib/freeze-clock.mjs), in a cold process
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
function at(P, ms, args) {
  const r = spawnSync(process.execPath, ['--import', FREEZE, path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: P.F.old, env: P.F.env({ ...SUP, DEVTEAM_TEST_FREEZE_AT: iso(ms) }), encoding: 'utf8', input: '' });
  assert.equal(r.status, 0, `${args.join(' ')} at ${iso(ms)}: ${r.stderr}`);
  return r.stdout;
}
const threadMove = (P, t) => P.moves().find((m) => m.subject === `thread:${t}`) ?? null;
const onThread = (fs_, t) => fs_.filter((f) => f.subject === t || f.subject === `thread:${t}` || String(f.subject).startsWith(`thread:${t} `));

test('waits A17: a thread is followed through the work that names it, then proposed ready; one named by nothing or a goal has no move', async (t) => {
  const P = project('threads-a17');
  const G = readyGoal(P, 'Threads followed', 'thf');
  const waiting = thread(P, 'Waiting note', null);
  const byTurn = thread(P, 'Turn note', { refs: ['ticket:thf-01-work'] });
  const byNotes = thread(P, 'Noted note');
  const byGoal = thread(P, 'Goal note', { refs: [`goal:${G}`] });
  const byNone = thread(P, 'Bare note');
  addTicket(P, 'thf-01-work', 'thf');
  addTicket(P, 'thf-02-noted', 'thf', { notes: `carries the owner's thread ${byNotes.t}` });

  await t.test('H1: an owner turn waiting on the supervisor is "Reply to you", covered by thread-waiting', () => {
    const m = threadMove(P, waiting.t);
    assert.ok(m, `thread:${waiting.t} has a move`);
    assert.equal(m.move, 'reply-to-owner');
    assert.equal(m.words, 'Reply to you');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, waiting.asked, 'since the owner\'s turn');
    assert.deepEqual(m.ref, { kind: 't', id: waiting.t });
    assert.ok(m.covered_by.some((c) => c.kind === 'thread-waiting' && c.subject === waiting.t), `covered by thread-waiting: ${JSON.stringify(m.covered_by)}`);
    // owed past an hour: the cover is raised in its place, and no move-owed beside it
    const f = json(at(P, Date.now() + 2 * HOUR, ['metrics', '--json'])).findings;
    assert.equal(onThread(f, waiting.t).filter((x) => x.kind === 'thread-waiting').length, 1, `thread-waiting is raised: ${JSON.stringify(onThread(f, waiting.t))}`);
    assert.deepEqual(onThread(f, waiting.t).filter((x) => /^move-/.test(x.kind)), [], 'no move finding beside it');
  });

  await t.test('H2: a thread named by an open ticket, through a turn\'s refs or the ticket\'s own, takes that ticket\'s move', () => {
    for (const [x, id] of [[byTurn, 'thf-01-work'], [byNotes, 'thf-02-noted']]) {
      const src = P.move(`ticket:${id}`);
      const m = threadMove(P, x.t);
      assert.ok(m, `thread:${x.t} has a move`);
      assert.equal(m.via, `ticket:${id}`, `via the ticket that names it: ${JSON.stringify(m)}`);
      for (const k of ['move', 'words', 'holder', 'since', 'flag']) assert.deepEqual(m[k], src[k], `${k} is the ticket's`);
    }
  });

  await t.test('H3: once the ticket merges, "Propose it ready" with thread ready as its command', () => {
    const merged = P.merge('thf-01-work');
    const m = threadMove(P, byTurn.t);
    assert.ok(m, `thread:${byTurn.t} has a move`);
    assert.equal(m.move, 'propose-ready');
    assert.match(m.words, /^Propose it ready: .*thf-01-work.* landed$/);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.via, null);
    assert.deepEqual(m.ref, { kind: 't', id: byTurn.t });
    assert.equal(m.since, merged, 'since the merge');
    assert.match(m.command, new RegExp(`^thread ready ${byTurn.t} --outcome "`));
    assert.ok(m.covered_by.some((c) => c.kind === 'untracked-work' && c.subject === `thread:${byTurn.t}`), `covered by untracked-work: ${JSON.stringify(m.covered_by)}`);
    assert.equal(threadMove(P, byNotes.t)?.via, 'ticket:thf-02-noted', 'the other ticket is still open: its thread still follows it');
  });

  await t.test('H3 is owed after an hour, and covered while untracked-work is raised on thread:<t-id>', () => {
    const soon = Date.now() + 2 * HOUR;
    at(P, soon, ['observe-metrics']);
    const owed = onThread(json(at(P, soon, ['metrics', '--json'])).findings, byTurn.t);
    assert.deepEqual(owed.map((x) => x.kind), ['move-owed'], `two hours on, before untracked-work: move-owed alone: ${JSON.stringify(owed)}`);
    const later = Date.now() + 2 * DAY;
    at(P, later, ['observe-metrics']);
    const f = onThread(json(at(P, later, ['metrics', '--json'])).findings, byTurn.t);
    const uw = f.filter((x) => x.kind === 'untracked-work');
    assert.equal(uw.length, 1, `untracked-work is raised on thread:${byTurn.t}: ${JSON.stringify(f)}`);
    assert.equal(uw[0].severity, 'high', 'a move lists it, so it stands in for the move\'s finding');
    assert.deepEqual(f.filter((x) => /^move-/.test(x.kind)), [], 'and no move finding beside it');
  });

  await t.test('an open thread whose only ref is a goal, or with nothing, has no move', () => {
    assert.equal(threadMove(P, byGoal.t), null, 'a goal ref binds nothing');
    assert.equal(threadMove(P, byNone.t), null, 'nothing names it');
  });

  await t.test('a chore that names it is live until the log ends it, though no tick has listed it; once dropped, H3', () => {
    const byChore = thread(P, 'Chore note');
    P.sup(['chore', 'start', 'thf-chore', '--for', byChore.t]);
    assert.equal(threadMove(P, byChore.t), null, 'started since the last tick: no chore move to follow yet, and never "Propose it ready"');
    P.sup(['chore', 'drop', 'thf-chore', '--reason', 'not wanted any more']);
    const m = threadMove(P, byChore.t);
    assert.equal(m?.move, 'propose-ready', `dropped: ${JSON.stringify(m)}`);
    assert.match(m.words, /^Propose it ready: chore-thf-chore landed$/);
  });
});
