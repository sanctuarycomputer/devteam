// Stalled means stuck or broken; a valid wait reads waiting (the owner's rule, 12-03). Moves that read
// stalled when nothing was stuck:
//   1. a goal's move borrowed from a ticket (via) carries that ticket move's since and flag, never the
//      goal's own age;
//   2. a move whose own finding of the kind it is in now (move-owed while owed, move-stalled while
//      stalled, the latter only by a dated ack, ack --next --by, or the owner's Inbox Yes) the
//      supervisor or the owner set aside since its since reads waiting, naming the reason, until that
//      ack lapses (its until, at most 7 days on; a move-owed one once the move would stall); then it is
//      read by its own age again, and a line behind it by its root's, a cached copy as a fresh one (hello,
//      the watchdog). A worker's ack, a broken graph, a budget spent, an ack from before the move: none
//      sets it aside.
// The release before the goal-met question: test/false-stalled.release.test.mjs. Fixture fleets drive
// the real CLI; every move is held to next-move@1's checker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { goalMove, here, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { DAY, H, ackLine, cacheFile, editCache, hello, iso, json, metrics, moveFindings, phase, rewriteLine, setAside, statusNext } from './lib/false-stalled.mjs';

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
    assert.deepEqual(tm.set_aside, { flag: 'stalled', rung: 2, words: 'Give the word, or merge', kind: 'move-stalled', until: by, since: began });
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

  await t.test('the cache keeps set_aside: hello reads waiting, then, once the ack lapses, stalled with its own words, as a fresh read does, with no metrics run', () => {
    P.sup(['observe-metrics']);
    const cm = JSON.parse(fs.readFileSync(cacheFile(P), 'utf8')).moves.find((m) => m.subject === `goal:${G}`);
    assert.deepEqual([cm.flag, cm.set_aside?.until], ['waiting', by]);
    let p = hello(P);
    assert.deepEqual([p.goal_moves, p.next?.flag], [{ stalled: 0, waiting: 1, roots: [] }, 'waiting']);
    // the ack lapses: its until gone by, in the log and in the cache alike
    const past = iso(Date.now() - 60000);
    rewriteLine(P, (o) => o.kind === 'finding-ack' && o.until === by, (o) => ({ ...o, until: past }));
    editCache(P, (m) => { if (m.set_aside) m.set_aside.until = past; });
    p = hello(P);
    assert.deepEqual([p.goal_moves, p.next?.flag, p.next?.words], [{ stalled: 1, waiting: 0, roots: ['ch-01-word'] }, 'stalled', 'Give the word, or merge'], 'past until: stalled again, pulse.next in its own words');
    const fresh = goalMove(P, G);
    assert.deepEqual([fresh.flag, fresh.words, 'set_aside' in fresh], ['stalled', 'Give the word, or merge', false], 'a fresh read agrees');
  });
});

test('moveFlag (the watchdog and hello read the cache with it): a set-aside move waits while its ack holds, then is read by the age of what was set aside', () => {
  const SRC = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
  const i = SRC.indexOf('\nfunction moveFlag(');
  const at = SRC.indexOf('\nconst ROOT_BROKEN_MOVES');
  const flagIn = vm.runInContext(`${SRC.slice(at, SRC.indexOf('\n', at + 1))}${SRC.slice(i, SRC.indexOf('\n}\n', i) + 2)}\n;moveFlag`, vm.createContext({ Date, MERGE_LINE_STOPPED_MS: 3 * H, moveSetting: (k) => ({ next_move_stall_hours: 24, next_move_owed_minutes: 60 })[k] }));
  // (a plain object of this realm: the context's own Object prototype is another)
  const moveFlag = (x) => ({ ...flagIn(x) });
  const ago = (h) => iso(Date.now() - h * H);
  const m = (o = {}, sa = {}) => ({ subject: 'goal:g', move: 'give-word', holder: 'supervisor', since: ago(72), quiet: null, flag: 'waiting', rung: 0, ...o, set_aside: { flag: 'stalled', rung: 2, words: 'w', kind: 'move-stalled', until: iso(Date.now() + H), since: ago(72), ...sa } });
  const waiting = { flag: 'waiting', rung: 0 }, stalled = { flag: 'stalled', rung: 2 }, owed = { flag: 'owed', rung: 1 };
  assert.deepEqual(moveFlag(m()), waiting, 'its ack holds');
  assert.deepEqual(moveFlag(m({}, { until: ago(1) })), stalled, 'lapsed: stalled by its age');
  assert.deepEqual(moveFlag(m({ since: ago(2) }, { until: ago(1), since: ago(2), flag: 'owed', kind: 'move-owed' })), owed, 'lapsed, two hours old: owed');
  // DO-I2: set aside while owed, its until days ahead, the move a day old by now: stalled, as fresh
  assert.deepEqual(moveFlag(m({ since: ago(25) }, { until: iso(Date.now() + 5 * DAY), since: ago(25), flag: 'owed', kind: 'move-owed' })), stalled, 'a move-owed ack no longer holds a move past next_move_stall_hours');
  assert.deepEqual(moveFlag(m({ since: ago(23) }, { until: iso(Date.now() + 5 * DAY), since: ago(23), flag: 'owed', kind: 'move-owed' })), waiting, 'still owed: it holds');
  // DO-I1: a line (chain) ages by its root (set_aside.since), never by its own since
  const line = (lineSince, rootSince, rootMove = 'give-word') => m({ move: 'waits-for-ticket', since: lineSince, chain: { ahead: 1, depth: 1, roots: [{ id: 'r', move: rootMove, words: 'w', holder: 'supervisor', stuck: false }] } }, { until: ago(1), since: rootSince, flag: 'owed', kind: 'move-owed' });
  assert.deepEqual(moveFlag(line(ago(1), ago(72))), stalled, 'a young line behind a root stalled by now: stalled');
  assert.deepEqual(moveFlag(line(ago(72), ago(2))), waiting, 'an old line behind a root only owed: a valid wait');
  assert.deepEqual(moveFlag(line(ago(72), ago(2), 'resume')), stalled, 'behind a broken root owed (rootStuck): stalled');
  assert.deepEqual(moveFlag({ ...m(), set_aside: undefined }), waiting, 'a plain wait stays waiting');
});

test('what sets a move aside: its own kind of ack, the supervisor\'s or the owner\'s (their Inbox Yes too), since it began, dated while stalled, at most 7 days; never a broken graph or a spent budget', async (t) => {
  const P = project('fs-acks');
  const G = P.ready('Acks');
  P.feature('acks', G);
  for (const id of ['ch-21-owed', 'ch-23-spent', 'ch-24-cap', 'ch-25-since', 'ch-26-plain', 'ch-27-inbox']) P.ticket(id, 'acks');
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
    assert.deepEqual([m.flag, m.set_aside?.flag, m.set_aside?.kind], ['waiting', 'owed', 'move-owed']);
    assert.deepEqual(setAside(P, own('ch-21-owed')).map((x) => x[0]), ['move-owed']);
    // a day on: the phase began 25 h ago
    const f = path.join(P.F.old, 'docs/devteam/run/log', 'ch-21-owed.jsonl');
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

  await t.test('the owner\'s Inbox Yes (ask --acks) sets a stalled move aside, for the days asked', () => {
    phase(P, 'ch-27-inbox', iso(Date.now() - 2 * DAY), null, 'awaiting-word');
    const q = P.sup(['ask', '--acks', `move-stalled ${own('ch-27-inbox')}`, '--question', 'Leave this word as it is for now?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).split('\n').pop().trim();
    assert.equal(P.need('ticket:ch-27-inbox').flag, 'stalled', 'asked, not yet answered');
    P.owner(['answer', q, '--choice', 'Yes']);
    const m = P.need('ticket:ch-27-inbox');
    assert.deepEqual([m.flag, m.set_aside?.kind], ['waiting', 'move-stalled']);
    assert.ok(Date.parse(m.set_aside.until) > Date.now() + 20 * DAY, `the days asked: ${m.set_aside.until}`);
    assert.deepEqual(moveFindings(P, 'ticket:ch-27-inbox'), [], 'metrics agrees');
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

// A goal whose ticket waits on another goal's ticket: its move is a line (waits-for-ticket, chain)
// behind that root. The root set aside, then its ack lapsing: the cache (hello) reads each goal as a
// fresh read does, both ways round.
test('a line behind a set-aside root: once the ack lapses, the cache reads it as a fresh read does, by the root\'s age', async (t) => {
  const P = project('fs-line');
  const counts = (ms) => ({ stalled: ms.filter((m) => m.flag === 'stalled').length, waiting: ms.filter((m) => m.flag === 'waiting').length });
  const fresh = () => counts(P.moves().filter((m) => m.subject.startsWith('goal:')));
  const cached = () => { const g = hello(P).goal_moves ?? { stalled: 0, waiting: 0 }; return { stalled: g.stalled, waiting: g.waiting }; };
  const longChain = (G) => metrics(P).findings.filter((f) => f.kind === 'long-chain' && f.subject === G);
  const lapse = (until) => {
    const past = iso(Date.now() - 60000);
    rewriteLine(P, (o) => o.kind === 'finding-ack' && o.until === until, (o) => ({ ...o, until: past }));
    editCache(P, (m) => { if (m.set_aside) m.set_aside.until = past; });
  };
  const pair = (n, rootAt, kind) => {
    const GR = P.ready(`Root ${n}`); P.feature(`root${n}`, GR); P.ticket(`ch-${n}1-root`, `root${n}`);
    const GL = P.ready(`Line ${n}`); P.feature(`line${n}`, GL);
    P.sup(['ticket', 'add', `ch-${n}2-line`, '--json', JSON.stringify({ title: `Ticket ch-${n}2-line`, feature: `line${n}`, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [`ch-${n}1-root`], touches: [`ch-${n}2-line/**`], done_when: ['its check passes in CI'] })]);
    phase(P, `ch-${n}1-root`, rootAt, null, 'awaiting-word');
    const until = iso(Date.now() + 22 * H);
    // (as ack --next --by writes it: an owed move's own finding may be covered, so ack has none to name)
    ackLine(P, kind, `ticket:ch-${n}1-root give-word:`, { until, reason: 'waiting on the vendor' });
    return { GR, GL, until, rootAt };
  };

  await t.test('the root stalled by now: a young line behind it is stalled from the cache too', () => {
    const { GR, GL, until, rootAt } = pair(4, iso(Date.now() - 8 * DAY), 'move-stalled');
    const line = goalMove(P, GL);
    assert.deepEqual([line.move, line.flag, line.set_aside?.since, !!line.chain], ['waits-for-ticket', 'waiting', rootAt, true], 'the line carries its root\'s set_aside, with the root\'s since');
    // the root's own goal, a copy of the move set aside 8 days on: a recorded wait, no long-chain
    assert.deepEqual(longChain(GR), [], 'no long-chain on a goal\'s copy of a set-aside move');
    P.sup(['observe-metrics']);
    assert.deepEqual(cached(), fresh(), 'while the ack holds');
    lapse(until);
    assert.equal(goalMove(P, GL).flag, 'stalled', 'fresh: stalled behind the root');
    assert.deepEqual(cached(), fresh(), 'lapsed');
    assert.deepEqual(hello(P).goal_moves.roots, ['ch-41-root'], 'the line names its root as the stuck one');
    // the line's own words from the cache, as a fresh read words them: stalled behind its root (the
    // root's goal left out of the cache, so the line is pulse.next)
    const c = JSON.parse(fs.readFileSync(cacheFile(P), 'utf8'));
    fs.writeFileSync(cacheFile(P), JSON.stringify({ ...c, moves: c.moves.filter((m) => m.subject !== `goal:${GR}`) }));
    const next = hello(P).next;
    assert.deepEqual([next?.flag, next?.words], ['stalled', goalMove(P, GL).words], 'pulse.next: stalled behind the root, in a fresh read\'s words');
    assert.match(next.words, /^Stalled behind ch-41-root \(give the word, or merge\): /);
  });

  await t.test('the root only owed: an old line behind it stays a valid wait from the cache too', () => {
    // a line made eight days ago, behind a root asked two hours ago and set aside while owed
    const { GL, until } = pair(5, iso(Date.now() - 2 * H), 'move-owed');
    rewriteLine(P, (o) => o.type === 'ticket' && o.id === 'ch-52-line', (o) => ({ ...o, at: iso(Date.now() - 8 * DAY), ...(o.created_at ? { created_at: iso(Date.now() - 8 * DAY) } : {}) }));
    assert.ok(Date.parse(goalMove(P, GL).since) < Date.now() - 7 * DAY, 'the line is old');
    // a line behind a set-aside root is still a line: long-chain reads it
    assert.equal(longChain(GL).length, 1, 'long-chain on a long line behind a set-aside root');
    P.sup(['observe-metrics']);
    assert.deepEqual(cached(), fresh(), 'while the ack holds');
    lapse(until);
    assert.equal(goalMove(P, GL).flag, 'waiting', 'fresh: the root is only owed');
    assert.deepEqual(cached(), fresh(), 'lapsed');
  });
});
