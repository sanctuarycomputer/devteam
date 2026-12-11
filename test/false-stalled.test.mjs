// Stalled means stuck or broken; a valid wait reads waiting (the owner's rule, 12-03). Three moves read
// stalled when nothing was stuck:
//   1. a goal's move borrowed from a ticket (via) carries that ticket move's since and flag, never the
//      goal's own age;
//   2. a move whose own finding of the kind it is in now (move-owed while owed, move-stalled while
//      stalled, the latter only by a dated ack: ack --next --by) the supervisor or the owner set aside
//      since its since reads waiting, naming the reason, until that ack ends as metrics reads it (at
//      most 7 days on); then it ages again, a cached copy too (hello, the watchdog). A worker's ack, a
//      broken graph, a budget spent, an ack from before the move: none sets it aside;
//   3. the goal-met question waits for the release that carries the goal's last merged ticket where
//      its repo's release is "tag" with a release tag on main: the move is waits-for-release, the
//      supervisor's step (notes, release-production), aging from that merge; goal-at-target and ask
//      --class goal-met say so; then the question is owed once a tag holds the merge. A repo released on
//      merge is asked at once, as before.
// Fixture fleets drive the real CLI; every move is held to next-move@1's checker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { goalMove, here, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { json } from './lib/kit.mjs';

const H = 3600000;
const DAY = 24 * H;
const iso = (ms) => new Date(ms).toISOString();
const LOG = (P) => path.join(P.F.old, 'docs/devteam/run/log');
const append = (P, file, o) => fs.appendFileSync(path.join(LOG(P), file), `${JSON.stringify({ v: 1, ...o })}\n`);
const supFile = (P) => fs.readdirSync(LOG(P)).find((f) => f.startsWith('supervisor'));
let seq = 0;
const idAt = (at, who) => { const d = at.replace(/\D/g, ''); return `${who === 'supervisor' ? 'o' : 'h'}-${d.slice(0, 8)}-${d.slice(8, 14)}${String(++seq % 1000).padStart(3, '0')}-${who}`; };
// a worker's phase line, written at a time of the test's choosing
const phase = (P, id, at, from, to) => append(P, `${id}.jsonl`, { id: idAt(at, id), type: 'phase', op: 'new', at, by: id, from, to });
// a finding-ack as cmdAck writes one (source ack; next and until when dated), at a time and by a writer
// of the test's choosing: one already past its until, or a worker's, can't be written through the CLI
const ackLine = (P, kind, subject, { at = iso(Date.now()), until, reason = 'looked at it', by = 'supervisor', source = 'ack' }) => {
  const o = { id: idAt(at, by === 'supervisor' ? 'supervisor' : by), type: 'observation', op: 'new', at, by, source, kind: 'finding-ack', subject: `${kind} ${subject}`, detail: reason, source_ref: `metrics:${kind}:${subject}`, ...(until ? { next: 'look again', until } : {}), refs: [] };
  if (by !== 'supervisor') o.id = `o-${o.id.slice(2)}`;
  append(P, by === 'supervisor' ? supFile(P) : `${by}.jsonl`, o);
};
// a ticket's merge on main, committed at a time of the test's choosing
const mergeAt = (P, id, at) => {
  const env = { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at };
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: landed`], { cwd: P.F.old, env });
  P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
  return new Date(P.F.g(['log', '-1', '--format=%cI'], P.F.old)).toISOString();
};
const metrics = (P) => json(P.sup(['metrics', '--json']));
// the move findings on these subjects (a fixture fleet raises others of its own, a retro's)
const onSubjects = (xs, on) => xs.filter((x) => /^move-|^no-next-move$/.test(x.kind) && on.some((s) => x.subject.startsWith(`${s} `)));
const moveFindings = (P, ...on) => onSubjects(metrics(P).findings, on);
// the move findings set aside, with their acks (metrics' acknowledged)
const setAside = (P, subject) => metrics(P).acknowledged.filter((x) => /^move-/.test(x.kind) && x.subject === subject).map((x) => [x.kind, x.ack.until, x.ack.reason]);
const statusNext = (P, G) => { const L = P.sup(['status']).split('\n'); const i = L.findIndex((l) => l.includes(G)); assert.ok(i >= 0, `status names ${G}`); return L[i + 1]; };
const cacheFile = (P) => path.join(P.F.old, 'docs/devteam/run/cache/next-moves.json');
const hello = (P) => json(P.F.ok(P.F.old, ['hello', '--json', '--no-kit'], { DEVTEAM_ROLE: '' })).pulse;

test('a goal borrowing a ticket\'s give-word carries its since and flag; an ack with a reason makes both read waiting until it ends, the cache too', async (t) => {
  const P = project('fs-word');
  const G = P.ready('The word');
  P.feature('word', G);
  P.ticket('ch-01-word', 'word');
  const began = iso(Date.now() - 7 * DAY);
  // asked for the word a week ago, and asked again under two hours ago: the move dates from the first
  phase(P, 'ch-01-word', began, null, 'awaiting-word');
  phase(P, 'ch-01-word', iso(Date.now() - 1.7 * H), 'awaiting-word', 'awaiting-word');
  const own = 'ticket:ch-01-word give-word:';
  const mine = (P_) => moveFindings(P_, 'ticket:ch-01-word', `goal:${G}`);

  await t.test('unacked: the ticket\'s move is stalled since the word was first asked, and the goal\'s copy carries that since and flag', () => {
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.move, tm.since, tm.flag, tm.rung, 'set_aside' in tm], ['give-word', began, 'stalled', 2, false]);
    const gm = goalMove(P, G);
    assert.equal(gm.via, 'ticket:ch-01-word');
    assert.deepEqual([gm.move, gm.since, gm.flag, gm.rung, gm.words], [tm.move, tm.since, tm.flag, tm.rung, tm.words]);
    assert.deepEqual(P.goal(G).next_move, gm, 'goal show\'s next_move is the same move');
    assert.match(statusNext(P, G), /Give the word, or merge {2}7 d {2}stalled$/);
    assert.deepEqual(mine(P).map((x) => [x.kind, x.subject]), [['move-stalled', own]]);
  });

  await t.test('an ack past its until sets nothing aside: still stalled', () => {
    ackLine(P, 'move-stalled', own, { at: iso(Date.now() - 3 * H), until: iso(Date.now() - H), reason: 'waited on the soak, now over' });
    assert.equal(P.need('ticket:ch-01-word').flag, 'stalled');
    assert.equal(goalMove(P, G).flag, 'stalled');
    assert.deepEqual(mine(P).map((x) => x.subject), [own]);
  });

  const by = iso(Date.now() + 22 * H);
  const reason = 'the owner said go after the cutoff; promote tomorrow';
  await t.test('acked with a reason until tomorrow: the ticket and the goal read waiting, naming the reason and the until, set_aside keeping what it was', () => {
    P.sup(['ack', 'move-stalled', own, '--reason', reason, '--next', 'run the promote step', '--by', by]);
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.flag, tm.rung, tm.since], ['waiting', 0, began]);
    assert.equal(tm.words, `Give the word, or merge; set aside until ${by.slice(0, 16)}Z: ${reason}`);
    assert.deepEqual(tm.set_aside, { flag: 'stalled', rung: 2, words: 'Give the word, or merge', reason, until: by });
    const gm = goalMove(P, G);
    assert.deepEqual([gm.via, gm.flag, gm.rung, gm.since, gm.words], ['ticket:ch-01-word', 'waiting', 0, began, tm.words]);
    assert.deepEqual(gm.set_aside, tm.set_aside, 'the goal\'s copy carries set_aside');
    assert.deepEqual(P.goal(G).next_move, gm);
    const next = statusNext(P, G);
    assert.match(next, new RegExp(`set aside until .*: ${reason} {2}7 d {2}waiting$`));
    assert.doesNotMatch(next, /stalled/);
    assert.ok(Array.isArray(json(P.sup(['status', '--json'])).tickets), 'status --json still reads');
    assert.deepEqual(mine(P), []);
    assert.deepEqual(setAside(P, own), [['move-stalled', by, reason]], 'its finding is listed as set aside, with the ack');
  });

  await t.test('the cache keeps set_aside with its until: hello reads waiting, then stalled once until goes by, with no metrics run', () => {
    P.sup(['observe-metrics']);
    const c = JSON.parse(fs.readFileSync(cacheFile(P), 'utf8'));
    const cm = c.moves.find((m) => m.subject === `goal:${G}`);
    assert.deepEqual([cm.flag, cm.set_aside?.until], ['waiting', by]);
    let p = hello(P);
    assert.deepEqual([p.goal_moves, p.next?.flag], [{ stalled: 0, waiting: 1, roots: [] }, 'waiting']);
    cm.set_aside.until = iso(Date.now() - 60000);
    fs.writeFileSync(cacheFile(P), JSON.stringify(c));
    p = hello(P);
    assert.deepEqual([p.goal_moves, p.next?.flag], [{ stalled: 1, waiting: 0, roots: ['ch-01-word'] }, 'stalled'], 'past until: stalled again, pulse.next too');
  });
});

test('moveFlag (the watchdog and hello read the cache with it): a set-aside move waits until its until, then ages again', () => {
  const SRC = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
  const i = SRC.indexOf('\nfunction moveFlag(');
  const flagIn = vm.runInContext(`${SRC.slice(i, SRC.indexOf('\n}\n', i) + 2)}\n;moveFlag`, vm.createContext({ Date, MERGE_LINE_STOPPED_MS: 3 * H, moveSetting: (k) => ({ next_move_stall_hours: 24, next_move_owed_minutes: 60 })[k] }));
  // (a plain object of this realm: the context's own Object prototype is another)
  const moveFlag = (x) => ({ ...flagIn(x) });
  const m = (until, since = iso(Date.now() - 3 * DAY)) => ({ subject: 'goal:g', move: 'give-word', holder: 'supervisor', since, quiet: null, flag: 'waiting', rung: 0, set_aside: { flag: 'stalled', rung: 2, words: 'w', reason: 'r', until } });
  assert.deepEqual(moveFlag(m(iso(Date.now() + H))), { flag: 'waiting', rung: 0 });
  assert.deepEqual(moveFlag(m(iso(Date.now() - H))), { flag: 'stalled', rung: 2 });
  assert.deepEqual(moveFlag(m(iso(Date.now() - H), iso(Date.now() - 2 * H))), { flag: 'owed', rung: 1 }, 'aged by its since: owed');
  assert.deepEqual(moveFlag({ ...m(null), set_aside: undefined }), { flag: 'waiting', rung: 0 }, 'a plain wait stays waiting');
});

test('what sets a move aside: its own kind of ack, the supervisor\'s or the owner\'s, since it began, dated while stalled, at most 7 days; never a broken graph or a spent budget', async (t) => {
  const P = project('fs-acks');
  const G = P.ready('Acks');
  P.feature('acks', G);
  for (const id of ['ch-21-owed', 'ch-23-spent', 'ch-24-cap', 'ch-25-since', 'ch-26-plain']) P.ticket(id, 'acks');
  P.sup(['ticket', 'add', 'ch-22-bad', '--json', JSON.stringify({ title: 'Ticket ch-22-bad', feature: 'acks', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: ['ch-99-missing'], touches: ['ch-22-bad/**'], done_when: ['its check passes in CI'] })]);
  const owedAt = iso(Date.now() - 2 * H);
  phase(P, 'ch-21-owed', owedAt, null, 'awaiting-word');
  const own = (id, ref = '') => `ticket:${id} give-word:${ref}`;
  const later = iso(Date.now() + 3 * DAY);

  await t.test('owed, acked move-owed: waiting; past 24 h it is stalled, the move-owed ack doesn\'t carry over, and metrics says stalled too', () => {
    assert.deepEqual([P.need('ticket:ch-21-owed').flag], ['owed']);
    // a finding-ack line not written by ack (an observe, say) sets nothing aside
    ackLine(P, 'move-owed', own('ch-21-owed'), { source: 'observe', reason: 'observed, not acked' });
    assert.deepEqual([P.need('ticket:ch-21-owed').flag], ['owed']);
    ackLine(P, 'move-owed', own('ch-21-owed'), { until: later, reason: 'the soak runs till Friday' });
    const m = P.need('ticket:ch-21-owed');
    assert.deepEqual([m.flag, m.set_aside?.flag], ['waiting', 'owed']);
    assert.deepEqual(setAside(P, own('ch-21-owed')).map((x) => x[0]), ['move-owed']);
    // a day on: the phase began 25 h ago
    const f = path.join(LOG(P), 'ch-21-owed.jsonl');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(owedAt, iso(Date.now() - 25 * H)));
    assert.deepEqual([P.need('ticket:ch-21-owed').flag, 'set_aside' in P.need('ticket:ch-21-owed')], ['stalled', false]);
    assert.deepEqual(moveFindings(P, 'ticket:ch-21-owed').map((x) => x.kind), ['move-stalled'], 'metrics agrees');
  });

  await t.test('a worker\'s ack sets nothing aside, in the move or in metrics', () => {
    ackLine(P, 'move-stalled', own('ch-21-owed'), { until: later, by: 'ch-21-owed', reason: 'I am on it' });
    assert.equal(P.need('ticket:ch-21-owed').flag, 'stalled');
    assert.deepEqual(moveFindings(P, 'ticket:ch-21-owed').map((x) => x.kind), ['move-stalled']);
  });

  await t.test('a stalled move is set aside only by a dated ack (ack --next --by): a plain one, or one not written by ack, leaves it stalled', () => {
    // (a ticket of its own: ch-21-owed's acks so far have spent its budget)
    phase(P, 'ch-26-plain', iso(Date.now() - 2 * DAY), null, 'awaiting-word');
    ackLine(P, 'move-stalled', own('ch-26-plain'), { reason: 'plain' });
    ackLine(P, 'move-stalled', own('ch-26-plain'), { until: later, source: 'observe', reason: 'observed' });
    assert.equal(P.need('ticket:ch-26-plain').flag, 'stalled');
  });

  await t.test('a broken graph (fix-dependency, stuck at once) stays stalled, acked or not', () => {
    const m = P.need('ticket:ch-22-bad');
    assert.equal(m.move, 'fix-dependency');
    ackLine(P, 'move-stalled', `ticket:ch-22-bad fix-dependency:${m.ref.id}`, { until: later });
    assert.equal(P.need('ticket:ch-22-bad').flag, 'stalled');
  });

  await t.test('a finding acked through the budget (ack_budget, 3) stays stalled', () => {
    phase(P, 'ch-23-spent', iso(Date.now() - 3 * DAY), null, 'awaiting-word');
    for (let i = 3; i >= 1; i--) ackLine(P, 'move-stalled', own('ch-23-spent'), { at: iso(Date.now() - i * H), until: later });
    assert.equal(P.need('ticket:ch-23-spent').flag, 'stalled');
  });

  await t.test('an ack lives at most 7 days from when it was written, whatever its until says', () => {
    phase(P, 'ch-24-cap', iso(Date.now() - 10 * DAY), null, 'awaiting-word');
    ackLine(P, 'move-stalled', own('ch-24-cap'), { at: iso(Date.now() - 8 * DAY), until: iso(Date.now() + 2 * DAY) });
    assert.equal(P.need('ticket:ch-24-cap').flag, 'stalled');
  });

  await t.test('an ack written before the move began is an earlier move\'s', () => {
    phase(P, 'ch-25-since', iso(Date.now() - 2 * DAY), null, 'awaiting-word');
    ackLine(P, 'move-stalled', own('ch-25-since'), { at: iso(Date.now() - 3 * DAY), until: iso(Date.now() + 2 * DAY) });
    assert.equal(P.need('ticket:ch-25-since').flag, 'stalled');
  });
});

test('the goal-met question waits for the release that carries the last merged ticket, a supervisor step that ages; then it is owed, and an ack with a reason makes it waiting', async (t) => {
  const P = project('fs-release');
  // the repo ships by tag: a release on main before the goals' work
  P.F.g(['tag', 'v0.1.0'], P.F.old);
  const G = P.ready('Shipped work');
  P.feature('shipped', G);
  P.ticket('ch-11-ship', 'shipped');
  const merged = mergeAt(P, 'ch-11-ship', iso(Date.now() - 9 * DAY));
  // read by a check that is at its target: goal-at-target is raised for it
  const G2 = P.ready('Fresh work', { source: 'repo', check: 'echo 0' });
  P.feature('fresh', G2);
  P.ticket('ch-12-fresh', 'fresh');
  const fresh = mergeAt(P, 'ch-12-fresh', iso(Date.now() - 2 * H));

  await t.test('merged, in no release yet: the release is the supervisor\'s step, named with its commands, aging from the merge', () => {
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.since, m.via, m.flag, m.rung], ['waits-for-release', 'supervisor', merged, null, 'stalled', 2]);
    assert.match(m.words, /^Release the work that carries ch-11-ship: draft the notes and ask release-production \(quality\.md §5\)/);
    assert.match(m.command, /^notes v0\.1\.0, then ask --class release-production --approves ch-11-ship .*gh release create/);
    assert.deepEqual(m.ref, { kind: 'ticket', id: 'ch-11-ship' });
    assert.deepEqual([goalMove(P, G2).move, goalMove(P, G2).since, goalMove(P, G2).flag], ['waits-for-release', fresh, 'owed']);
    const x = metrics(P);
    assert.deepEqual(onSubjects(x.findings, [`goal:${G}`]).map((f) => [f.kind, f.subject]), [['move-stalled', `goal:${G} waits-for-release:ch-11-ship`]]);
    const at = x.findings.filter((f) => f.kind === 'goal-at-target' && f.subject === G2);
    assert.equal(at.length, 1, JSON.stringify(x.findings.filter((f) => f.kind === 'goal-at-target')));
    assert.match(at[0].detail, /waits for the release that carries ch-12-fresh$/);
    assert.doesNotMatch(at[0].suggestion, /ask --class goal-met/, 'not "ask now"');
  });

  await t.test('ask --class goal-met warns while no release carries the work', () => {
    const r = P.F.run(P.F.old, ['ask', '--class', 'goal-met', '--goal', G2, '--recommendation', 'yes'], { DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /no release carries ch-12-fresh yet/);
  });

  const own = `goal:${G} ask-goal-met:`;
  await t.test('a release tag holds the merge: the supervisor asks (G13), since the merge, stalled by now', () => {
    P.F.g(['tag', 'v0.2.0'], P.F.old);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.words, m.since, m.flag], ['ask-goal-met', 'Ask you whether it is met', merged, 'stalled']);
    assert.match(statusNext(P, G), /Ask you whether it is met {2}9 d {2}stalled$/);
    assert.deepEqual(moveFindings(P, `goal:${G}`).map((x) => x.subject), [own]);
  });

  await t.test('acked with a reason: waiting, naming it, until the ack\'s own until; no long-chain for a wait that is no line', () => {
    const by = iso(Date.now() + 3 * DAY);
    P.sup(['ack', 'move-stalled', own, '--reason', 'the measure needs its first scheduled run', '--next', 'ask once the job has run', '--by', by]);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.flag, m.rung], ['ask-goal-met', 'waiting', 0]);
    assert.equal(m.words, `Ask you whether it is met; set aside until ${by.slice(0, 16)}Z: the measure needs its first scheduled run`);
    assert.match(statusNext(P, G), /set aside until .*: the measure needs its first scheduled run {2}9 d {2}waiting$/);
    const x = metrics(P);
    assert.deepEqual(onSubjects(x.findings, [`goal:${G}`]), []);
    assert.deepEqual(x.findings.filter((f) => f.kind === 'long-chain' && f.subject === G), [], 'set aside, 9 days on: no long-chain');
    assert.deepEqual(x.acknowledged.filter((f) => f.subject === own).map((f) => [f.kind, f.ack.until]), [['move-stalled', by]]);
  });
});

test('a repo whose release is not "tag" asks the goal-met question once the work merged, tags or not (as before)', () => {
  const P = project('fs-merge', { release: 'merge' });
  P.F.g(['tag', 'v0.1.0'], P.F.old);
  const G = P.ready('Deployed on merge');
  P.feature('deployed', G);
  P.ticket('ch-31-dep', 'deployed');
  const merged = mergeAt(P, 'ch-31-dep', iso(Date.now() - 2 * H));
  const m = goalMove(P, G);
  assert.deepEqual([m.move, m.since], ['ask-goal-met', merged]);
});
