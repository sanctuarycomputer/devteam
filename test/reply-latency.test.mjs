// Reply latency in metrics (metrics' latency) and the reply-slow finding: the time from each owner
// act to the agents' answer, counted from the log, against the reply_slow_* and
// handoff_slow_minutes budgets; and the typed_at stamp a delivered turn carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const S = 1000;
const H = 3600 * S;
const D = 24 * H;
// a message id as the kit mints one (F.hand mints thread, turn, question and observation ids only)
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const mid = (by, ago) => `m-${stamp(new Date(Date.now() - ago))}-${by}`;

test('latency: exact percentiles over 7 days and 24 hours, from a log with known gaps', () => {
  const F = threadsFixture('latency-gaps');
  try {
    // a thread whose owner turn (the first of a run of them) was answered gap seconds later
    let n = 0;
    const thread = (ago, gap, { pending = null } = {}) => {
      const T = F.hand('owner', { type: 'thread', title: `T${n++}` }, ago + 2);
      const U = F.hand('owner', { type: 'turn', thread: T, text: 'hello', routed_to: 'responder' }, ago);
      // the second turn of the run is not timed: the reply answers the first
      F.hand('owner', { type: 'turn', thread: T, text: 'and this' }, ago - 1);
      if (pending !== null) F.hand('supervisor', { type: 'turn', thread: T, text: 'on it', pending: true }, ago - pending * S);
      F.hand('supervisor', { type: 'turn', thread: T, text: 'done' }, ago - gap * S);
      return { T, U };
    };
    // the last 24 hours: first replies 5, 10, 20, 40 and 80 s; the first one a pending 5 s, its real one 60 s
    const a = thread(1 * H, 60, { pending: 5 });
    // typed into its pane 2 s after it was written: 2 s the kit's, 8 s the agent's
    const c = thread(2 * H, 10);
    F.hand('owner', { type: 'turn', op: 'set', id: c.U, typed_at: new Date(Date.now() - 2 * H + 2 * S).toISOString() }, 2 * H - 2 * S);
    thread(3 * H, 20);
    thread(4 * H, 40);
    thread(5 * H, 80);
    // three days back: 100 and 200 s; ten days back: out of every window
    thread(3 * D, 100);
    thread(3 * D + H, 200);
    thread(10 * D, 999);
    // a hand-off settled by the supervisor's turn 150 s on; another by a reply naming it (re) 30 s on
    const h1 = F.hand('responder', { id: mid('responder', 30 * 60 * S), type: 'message', to: 'supervisor', kind: 'handoff', text: 'merge it', re: null, sha: null, ticket: null, thread: a.T }, 30 * 60 * S, 'responder.jsonl');
    F.hand('supervisor', { type: 'turn', thread: a.T, text: 'merged' }, 30 * 60 * S - 150 * S);
    const b = thread(6 * H, 10);
    const h2 = F.hand('responder', { id: mid('responder', 5 * H), type: 'message', to: 'supervisor', kind: 'handoff', text: 'land it', re: null, sha: null, ticket: null, thread: b.T }, 5 * H, 'responder.jsonl');
    F.hand('supervisor', { id: mid('supervisor', 5 * H - 30 * S), type: 'message', to: 'responder', kind: 'info', text: 'landed', re: h2, sha: null, ticket: null }, 5 * H - 30 * S);
    assert.ok(h1 && h2);

    const m = JSON.parse(F.sup(['metrics', '--json']));
    const L = m.latency;
    assert.ok(L, 'metrics --json has latency');
    assert.deepEqual(L.budgets, { first_reply_s: 30, supervisor_first_reply_s: 300, slow_turns: 1, handoff_s: 120 }, 'the defaults');
    // first replies, 7 days: 5 10 10 20 40 80 100 200 (nearest rank: p50 the 4th, p90 the 8th)
    assert.deepEqual(L.first_reply_s.d7, { p50: 20, p90: 200, n: 8 });
    // 24 hours: 5 10 10 20 40 80
    assert.deepEqual(L.first_reply_s.h24, { p50: 10, p90: 80, n: 6 });
    // real replies: the pending one's real reply is 60 s
    assert.deepEqual(L.real_reply_s.d7, { p50: 40, p90: 200, n: 8 });
    assert.deepEqual(L.real_reply_s.h24, { p50: 20, p90: 80, n: 6 });
    assert.deepEqual(L.to_pane_s.h24, { p50: 2, p90: 2, n: 1 });
    assert.deepEqual(L.pane_to_first_s.d7, { p50: 8, p90: 8, n: 1 });
    assert.deepEqual(L.handoff_s.d7, { p50: 30, p90: 150, n: 2 });
    assert.deepEqual(L.handoff_s.h24, { p50: 30, p90: 150, n: 2 });
    assert.equal(L.handoff_p50_s, 30);
    assert.deepEqual(L.note_round_s.d7, { p50: null, p90: null, n: 0 });
    // slow first replies: 40, 80, 100 and 200 s are over 30 s, of 8 turns in 7 days
    assert.deepEqual(L.slow_turns, { slow: 4, of: 8, waiting: 0 });
    const text = F.sup(['metrics']);
    assert.ok(text.split('\n').some((l) => l.startsWith('reply latency, p50/p90 s (n), 7 days | 24 h: first reply 20/200 (8) | 10/80 (6); real reply 40/200 (8) | 20/80 (6); to pane 2/2 (1) | 2/2 (1); pane to first 8/8 (1) | 8/8 (1); handoff 30/150 (2) | 30/150 (2)')), text);
  } finally { F.done(); }
});

test('reply-slow: 2 slow first replies of the last 50 raise it, 1 does not, and the hub\'s Overview names it', () => {
  const F = threadsFixture('latency-slow');
  try {
    const reply = (ago, gap) => {
      const T = F.hand('owner', { type: 'thread', title: `T${ago}` }, ago + 2);
      F.hand('owner', { type: 'turn', thread: T, text: 'hi', routed_to: 'responder' }, ago);
      F.hand('supervisor', { type: 'turn', thread: T, text: 'yes' }, ago - gap * S);
      return T;
    };
    const finding = () => JSON.parse(F.sup(['metrics', '--json'])).findings.find((x) => x.kind === 'reply-slow');
    // routed to the responder: reply_slow_seconds. 50 quick ones, then one slow: 1 of the last 50
    for (let i = 0; i < 50; i++) reply(2 * H + i * 60 * S, 5);
    reply(H, 45);
    assert.equal(finding(), undefined, '1 slow of 50 is within reply_slow_turns');
    // a second slow one: 2 of the last 50
    reply(H - 10 * 60 * S, 31);
    const f = finding();
    assert.ok(f, '2 slow of 50 raise reply-slow');
    assert.equal(f.severity, 'medium');
    assert.equal(f.subject, 'threads');
    assert.match(f.detail, /^2 of the last 50 owner turns waited longer than their budget for a first reply \(30 s, 300 s when the supervisor takes it\)$/);
    // the hub's Overview names it: hello's pulse, from the last metrics run
    const said = () => JSON.parse(F.owner(['hello', '--json'])).pulse.attention.find((l) => l.startsWith('Replies to you are slower than their budget'));
    assert.equal(said(), `Replies to you are slower than their budget: ${f.detail}`);
    // the budget is a setting: 2 allowed, no finding
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const was = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const block = was.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    fs.writeFileSync(sf, was.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), reply_slow_turns: 2 }, null, 2)));
    assert.equal(finding(), undefined, 'reply_slow_turns 2');
    assert.equal(said(), undefined, 'and off the pulse at the next metrics run');
    fs.writeFileSync(sf, was);
    assert.ok(finding() && said(), 'back at the default');
    // set aside, it leaves the findings
    F.sup(['ack', 'reply-slow', 'threads', '--reason', 'seen']);
    assert.equal(said(), undefined, 'the ack takes it off the pulse at once');
    assert.equal(finding(), undefined, 'acked');
  } finally { F.done(); }
});

test('reply-slow: a turn the supervisor takes (every turn, with the responder off) has its own budget; an unanswered one counts while owed', () => {
  const F = threadsFixture('latency-supervisor');
  try {
    const reply = (ago, gap) => {
      const T = F.hand('owner', { type: 'thread', title: `T${ago}` }, ago + 2);
      F.hand('owner', { type: 'turn', thread: T, text: 'hi', routed_to: 'supervisor' }, ago);
      if (gap !== null) F.hand('supervisor', { type: 'turn', thread: T, text: 'yes' }, ago - gap * S);
      return T;
    };
    const L = () => JSON.parse(F.sup(['metrics', '--json']));
    const finding = () => L().findings.find((x) => x.kind === 'reply-slow');
    // 50 at 45 s: over the responder's 30 s, under the supervisor's 300 s
    for (let i = 0; i < 50; i++) reply(2 * H + i * 60 * S, 45);
    assert.equal(finding(), undefined, "45 s is within the supervisor's budget");
    reply(H, 400);
    assert.equal(finding(), undefined, '1 over 300 s');
    // unanswered, written before the owner resolved the thread: owed to nobody, never waiting
    const R = reply(H - 5 * 60 * S, null);
    F.hand('owner', { type: 'thread', op: 'set', id: R, status: 'resolved', outcome: null }, H - 6 * 60 * S);
    assert.equal(finding(), undefined, 'a turn the owner resolved after is not waiting');
    assert.equal(L().latency.slow_turns.waiting, 0);
    // unanswered for 50 min in an open thread: the second slow one
    reply(50 * 60 * S, null);
    const f = finding();
    assert.ok(f, 'an owed turn 50 min old');
    assert.match(f.detail, /^2 of the last 50 owner turns .* \(1 still waiting\)$/);
  } finally { F.done(); }
});

test('reply-slow: a median hand-off over handoff_slow_minutes raises it, an open one counted at its age', () => {
  const F = threadsFixture('latency-handoff');
  try {
    const T = F.hand('owner', { type: 'thread', title: 'Merge' }, H + 2);
    F.hand('owner', { type: 'turn', thread: T, text: 'merge it' }, H);
    F.hand('responder', { type: 'turn', thread: T, text: 'Passed to the supervisor' }, H - 5 * S, 'responder.jsonl');
    F.hand('responder', { id: mid('responder', H - 6 * S), type: 'message', to: 'supervisor', kind: 'handoff', text: 'merge it', re: null, sha: null, ticket: null, thread: T }, H - 6 * S, 'responder.jsonl');
    const finding = () => JSON.parse(F.sup(['metrics', '--json'])).findings.find((x) => x.kind === 'reply-slow');
    // open for an hour: over 2 min
    const f = finding();
    assert.ok(f, 'an open hand-off an hour old');
    assert.match(f.detail, /^a hand-off to the supervisor waits 59\.9 min at the median, over 2 min$/);
    const L = JSON.parse(F.sup(['metrics', '--json'])).latency;
    assert.equal(L.handoffs_open, 1);
    assert.equal(L.handoff_s.d7.n, 0, 'percentiles are of settled hand-offs');
    const H1 = L.handoff_p50_s && JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json'])).find((x) => x.kind === 'handoff').id;
    // a ticket session's line naming it 15 s on settles nothing (handledMessages: the supervisor's re alone), as messages --open agrees
    F.sup(['feature', 'add', 'probe', '--json', JSON.stringify({ title: 'Probe', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'it works', release: 'v1.0.0' }] })]);
    F.sup(['ticket', 'add', 'probe-01-x', '--json', JSON.stringify({ title: 'probe', feature: 'probe', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['PR-S1'], depends_on: [], touches: ['src/probe/**'], done_when: ['its test passes in CI'] })]);
    F.hand('probe-01-x', { id: mid('probe-01-x', H - 21 * S), type: 'message', to: 'supervisor', kind: 'info', text: 'done that', re: H1, sha: null, ticket: null }, H - 21 * S, 'probe-01-x.jsonl');
    assert.ok(JSON.parse(F.sup(['messages', '--json'])).some((x) => x.re === H1 && x.created_by === 'probe-01-x'), "the ticket's line is in the log");
    assert.ok(finding(), "another session's re");
    assert.ok(JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json'])).some((x) => x.id === H1), 'still open to messages --open');
    // the owner resolving the thread leaves it open, as openHandoffs reads it
    F.hand('owner', { type: 'thread', op: 'set', id: T, status: 'resolved', outcome: null }, 20 * 60 * S);
    assert.ok(finding(), 'open in a resolved thread');
    // the supervisor takes it 90 s after it was sent: under the budget
    F.hand('supervisor', { type: 'turn', thread: T, text: 'merged' }, H - 96 * S);
    assert.equal(finding(), undefined, 'a 90 s hand-off');
  } finally { F.done(); }
});

test('typed_at: a turn typed into a pane is stamped, unread lists only the turn, and the stamp is set-only', { skip: hasTmux ? false : 'no tmux' }, () => {
  const F = threadsFixture('latency-typed');
  try {
    const pane = F.standIn();
    const T = F.hand('owner', { type: 'thread', title: 'Typed' }, 60000);
    const before = Date.now();
    const [U, said] = F.owner(['thread', 'say', T, 'this one is typed'], { DEVTEAM_SUPERVISOR: pane.target }).split('\n');
    assert.equal(said, "sent to the supervisor's pane");
    const u = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.find((x) => x.id === U);
    assert.ok(typeof u.typed_at === 'string' && Date.parse(u.typed_at) >= before && u.typed_at >= u.at, `typed_at on the turn: ${JSON.stringify(u)}`);
    const unread = JSON.parse(F.sup(['unread', '--json'])).unread.filter((l) => l.id === U);
    assert.equal(unread.length, 1, 'the stamp is no unread line of its own');
    // a turn not typed (no pane) carries none
    const [U2] = F.owner(['thread', 'say', T, 'nobody takes this']).split('\n');
    assert.equal(JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.find((x) => x.id === U2).typed_at, undefined);
    // log-check: typed_at is set later, by the owner's side alone
    assert.equal(F.checkWith(['owner', { type: 'turn', thread: T, text: 'x', typed_at: new Date().toISOString() }]).status, 1, 'never at creation');
    assert.equal(F.checkWith(['supervisor', { type: 'turn', op: 'set', id: U, typed_at: new Date().toISOString() }]).status, 1, "never the supervisor's");
    assert.equal(F.checkWith(['owner', { type: 'turn', op: 'set', id: U, typed_at: new Date().toISOString() }]).status, 0, "the owner's set");
  } finally { F.done(); }
});
