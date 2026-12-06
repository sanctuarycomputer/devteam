// kit-108: the supervisor starts its own thread about a question or goal (thread new --subject, run as
// the supervisor), with its own cap of 20 open; and a supervisor's or responder's turn nothing asked for
// (no owed owner turn, no open handoff, no --re to its own pending turn) names what it is about, on the
// thread's subject, or is refused. The dashboard labels such a thread as from the supervisor.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1208: supervisor-thread-new.unsolicited: A11-A13; split from test/supervisor-thread-new.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture } from './lib/kit.mjs';
import { REMEDIES, logLines, lineOf, askQ, supThread, quietThread, subjectOf, RESPONDER } from './lib/kit-1208-supervisor-thread-new.mjs';

test('kit-108 A11: an unsolicited turn naming a question or goal off the thread\'s subject is refused; --off-subject lets it through and keeps the reason', () => {
  const F = threadsFixture('sup-thread-a11');
  try {
    const Q = askQ(F, 'Which region?');
    const Qx = askQ(F, 'Keep daily sales totals?');
    const T = supThread(F, Q);
    const said = F.fails(['thread', 'reply', T, 'About sales.', '--refs', `question:${Qx}`], F.SUP);
    assert.match(said, new RegExp(`question:${Qx} is off this thread's subject`));
    for (const r of REMEDIES) assert.match(said, r);
    const other = F.sup(['goal', 'add', '--title', 'Other', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 1', '--horizon', '2027-03-31', '--non-goals', 'n', '--preconditions', 'p', '--priority', '2', '--from', Q]);
    assert.match(F.fails(['thread', 'reply', T, 'About the other goal.', '--refs', `goal:${other}`], F.SUP), new RegExp(`goal:${other} is off this thread's subject`));
    const u = F.sup(['thread', 'reply', T, 'About the other goal.', '--refs', `goal:${other}`, '--off-subject', 'at my cap; nearest thread']).split('\n')[0];
    assert.equal(lineOf(F, u).off_subject, 'at my cap; nearest thread');
    assert.match(F.sup(['thread', 'show', T]), new RegExp(`\\(${u}\\)[^\\n]*, off subject: "at my cap; nearest thread"`), 'show gives the reason (task-3 F4)');
    // a thread ask whose --goal is off subject: refused, then let through
    const T2 = quietThread(F, 'EU');
    F.sup(['thread', 'reply', T2, 'Keeping to the launch goal.', '--refs', `goal:${F.goal}`, '--off-subject', 'naming the goal']);
    assert.match(F.fails(['thread', 'ask', T2, '--question', 'Which region for the other?', '--goal', other, '--stake', '1', '--urgency', '1'], F.SUP), new RegExp(`goal:${other} is off this thread's subject`));
    const q = F.sup(['thread', 'ask', T2, '--question', 'Which region for the other?', '--goal', other, '--stake', '1', '--urgency', '1', '--off-subject', 'the owner asked about it elsewhere']).split('\n')[0];
    const turn = logLines(F).find((o) => o.type === 'turn' && o.question === q);
    assert.equal(turn.off_subject, 'the owner asked about it elsewhere');
  } finally { F.done(); }
});

test('kit-108 A12: an unsolicited turn whose question and goal refs are all on subject (the subject, its goal, or already named) is written', () => {
  const F = threadsFixture('sup-thread-a12');
  try {
    const Q = askQ(F, 'Which region?');
    const T = supThread(F, Q);
    // the subject itself, a ticket ref (not checked), and the subject question's own goal-approval goal
    assert.match(F.sup(['thread', 'reply', T, 'Still on it.', '--refs', `question:${Q}`, 'ticket:demo-01-x']).split('\n')[0], /^u-/);
    const ap = F.approval();
    const TA = supThread(F, ap.question, 'About the goal approval.');
    assert.match(F.sup(['thread', 'reply', TA, 'The goal it approves.', '--refs', `goal:${ap.goal}`]).split('\n')[0], /^u-/);
    // already named: an earlier turn's ref, then named again
    const Qn = askQ(F, 'Which currency?');
    F.sup(['thread', 'reply', T, 'This too.', '--refs', `question:${Qn}`, '--off-subject', 'the owner linked them']);
    assert.match(F.sup(['thread', 'reply', T, 'And again.', '--refs', `question:${Qn}`]).split('\n')[0], /^u-/);
    // a question asked in the thread is named
    const Ta = quietThread(F, 'Asked');
    const Qa = F.sup(['thread', 'ask', Ta, '--question', 'Which day?', '--stake', '1', '--urgency', '1']).split('\n')[0];
    assert.match(F.sup(['thread', 'reply', Ta, 'About that.', '--refs', `question:${Qa}`]).split('\n')[0], /^u-/);
    // a ticket subject's feature's goals
    const G2 = F.sup(['goal', 'add', '--title', 'Second', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 1', '--horizon', '2027-03-31', '--non-goals', 'n', '--preconditions', 'p', '--priority', '3', '--from', Qa]);
    F.hand('supervisor', { type: 'feature', id: 'demo', title: 'Demo', goals: [G2] }, 70000);
    F.hand('supervisor', { type: 'ticket', id: 'demo-01-x', title: 'Demo one', feature: 'demo' }, 69000);
    const Tt = F.owner(['thread', 'new', 'About this ticket', '--title', 'Demo one', '--subject', subjectOf('ticket:demo-01-x')]).split('\n')[0];
    F.sup(['thread', 'reply', Tt, 'Looking.']);
    assert.match(F.sup(['thread', 'reply', Tt, 'Its goal.', '--refs', `goal:${G2}`]).split('\n')[0], /^u-/);
    // and a goal subject: its goal named
    const TG = F.sup(['thread', 'new', '--subject', subjectOf(`goal:${F.goal}`), '--title', 'g', '--', 'About the goal.']).split('\n')[0];
    assert.match(F.sup(['thread', 'reply', TG, 'More on it.', '--refs', `goal:${F.goal}`]).split('\n')[0], /^u-/);
  } finally { F.done(); }
});

test('kit-108 A13: an open handoff for the thread makes the supervisor\'s turn solicited', () => {
  const F = threadsFixture('sup-thread-a13');
  try {
    // a quiet thread, owed nothing, so the handoff is the only thing that asks (task-3 F3)
    const T = quietThread(F, 'Merge');
    assert.match(F.fails(['thread', 'reply', T, 'Merged.'], F.SUP), /is waiting on you/, 'nothing asks before the handoff');
    const h0 = F.run(F.old, ['send', 'supervisor', 'needs a merge', '--kind', 'handoff', '--thread', T], RESPONDER);
    assert.equal(h0.status, 0, h0.err);
    assert.match(F.sup(['thread', 'reply', T, 'Merged.']).split('\n')[0], /^u-/);
    // settled now: the next one is unsolicited
    assert.match(F.fails(['thread', 'reply', T, 'Another note.'], F.SUP), /is waiting on you/);
    // a handoff the supervisor answered with a reply naming it is settled too
    const r = F.run(F.old, ['send', 'supervisor', 'one more', '--kind', 'handoff', '--thread', T], RESPONDER);
    assert.equal(r.status, 0, r.err);
    const H = logLines(F).filter((o) => o.type === 'message' && o.kind === 'handoff').pop().id;
    F.sup(['send', 'responder', 'done', '--kind', 'info', '--re', H]);
    assert.match(F.fails(['thread', 'reply', T, 'And another.'], F.SUP), /is waiting on you/);
    // and one a question answered, naming it with --re, as kit-104's openHandoffs reads it (task-3 F2)
    const r2 = F.run(F.old, ['send', 'supervisor', 'and this', '--kind', 'handoff', '--thread', T], RESPONDER);
    assert.equal(r2.status, 0, r2.err);
    const H2 = logLines(F).filter((o) => o.type === 'message' && o.kind === 'handoff').pop().id;
    F.sup(['ask', '--question', 'Merge the other one too?', '--goal', F.goal, '--stake', '1', '--urgency', '1', '--re', H2]);
    assert.match(F.fails(['thread', 'reply', T, 'And more.'], F.SUP), /is waiting on you/);
    // any open handoff solicits, whoever wrote it (cmdSend says who may send one; kit-109 widens it)
    const d = new Date(Date.now() + 2000);
    const mid = `m-${d.toISOString().replace(/[-:TZ.]/g, '').replace(/^(\d{8})(\d{9})$/, '$1-$2')}-demo-01-x`;
    F.hand('demo-01-x', { id: mid, type: 'message', to: 'supervisor', kind: 'handoff', thread: T, text: 'x' }, -2000, 'demo-01-x.jsonl');
    assert.ok(JSON.parse(F.owner(['log', '--json'])).some((o) => o.id === mid), 'the hand-written handoff is read');
    assert.match(F.sup(['thread', 'reply', T, 'Still another.']).split('\n')[0], /^u-/);
    // but a handoff is to the supervisor, never from it: one it wrote itself solicits nothing
    const d2 = new Date(Date.now() + 2000);
    const sid = `m-${d2.toISOString().replace(/[-:TZ.]/g, '').replace(/^(\d{8})(\d{9})$/, '$1-$2')}-supervisor`;
    const Ts = quietThread(F, 'Self');
    F.hand('supervisor', { id: sid, type: 'message', to: 'supervisor', kind: 'handoff', thread: Ts, text: 'x' }, -2000);
    assert.ok(JSON.parse(F.owner(['log', '--json'])).some((o) => o.id === sid), 'the supervisor\'s own handoff line is read');
    assert.match(F.fails(['thread', 'reply', Ts, 'Yet another.'], F.SUP), /is waiting on you/);
  } finally { F.done(); }
});
