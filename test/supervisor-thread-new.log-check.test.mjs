// kit-108: the supervisor starts its own thread about a question or goal (thread new --subject, run as
// the supervisor), with its own cap of 20 open; and a supervisor's or responder's turn nothing asked for
// (no owed owner turn, no open handoff, no --re to its own pending turn) names what it is about, on the
// thread's subject, or is refused. The dashboard labels such a thread as from the supervisor.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1208: supervisor-thread-new.log-check: A6-A10; split from test/supervisor-thread-new.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture } from './lib/kit.mjs';
import { view, askQ, lineOf, REMEDIES, quietThread } from './lib/kit-1208-supervisor-thread-new.mjs';

test('kit-108 A6: log-check takes a supervisor thread line with a question or goal item subject, and refuses any other subject, none, or the supervisor setting status or outcome', () => {
  const F = threadsFixture('sup-thread-a6');
  try {
    const Q = askQ(F, 'Which region?');
    const ok = F.checkWith(['supervisor', { type: 'thread', title: 'mine', subject: { kind: 'item', ref: `question:${Q}` } }]);
    assert.equal(ok.status, 0, ok.said);
    for (const subject of [{ kind: 'page', view: '#goals' }, { kind: 'item', ref: 'ticket:demo-01-x' }, undefined]) {
      const r = F.checkWith(['supervisor', { type: 'thread', title: 'mine', ...(subject ? { subject } : {}) }]);
      assert.notEqual(r.status, 0, `refused: ${JSON.stringify(subject)}`);
      assert.match(r.said, /supervisor may not create thread lines except about a question or a goal/);
    }
    const T = F.hand('supervisor', { type: 'thread', title: 'mine', subject: { kind: 'item', ref: `question:${Q}` } }, 60000);
    for (const field of [{ status: 'resolved' }, { outcome: 'done' }]) {
      const r = F.checkWith(['supervisor', { type: 'thread', op: 'set', id: T, ...field }]);
      assert.notEqual(r.status, 0);
      assert.match(r.said, /supervisor may not set thread\./);
    }
    // re and off_subject are a reply's, never the owner's turn; off_subject is one line of at most 300 bytes (task-1 F2)
    const U = F.hand('supervisor', { type: 'turn', thread: T, text: 'Looking', pending: true }, 50000);
    const good = F.checkWith(['supervisor', { type: 'turn', thread: T, text: 'Done', re: U, off_subject: 'x'.repeat(300) }]);
    assert.equal(good.status, 0, good.said);
    for (const [by, more, words] of [['owner', { re: U }, /re and off_subject are on a reply/], ['owner', { off_subject: 'why' }, /re and off_subject are on a reply/], ['supervisor', { off_subject: 'two\nlines' }, /off_subject is one line/], ['supervisor', { off_subject: 'x'.repeat(301) }, /off_subject/]]) {
      const r = F.checkWith([by, { type: 'turn', thread: T, text: 'Done', ...more }]);
      assert.notEqual(r.status, 0, `refused: ${by} ${JSON.stringify(more).slice(0, 60)}`);
      assert.match(r.said, words);
    }
  } finally { F.done(); }
});

test('kit-108 A7: a hand-written supervisor thread line that is born resolved (or with an outcome or proposal) folds open, with none of them', () => {
  const F = threadsFixture('sup-thread-a7');
  try {
    const Q = askQ(F, 'Which region?');
    const T = F.hand('supervisor', { type: 'thread', title: 'mine', subject: { kind: 'item', ref: `question:${Q}` }, status: 'resolved', outcome: 'settled by me', ready: { outcome: 'x', at: new Date().toISOString() } }, 60000);
    const v = view(F, T);
    assert.equal(v.status, 'open', 'the supervisor never resolves its own thread');
    assert.equal(v.outcome, null);
    assert.equal(v.ready, null);
    // one not about a question or a goal is dropped by every reader, not only refused by log-check
    const P = F.hand('supervisor', { type: 'thread', title: 'page', subject: { kind: 'page', view: '#goals' } }, 50000);
    const N = F.hand('supervisor', { type: 'thread', title: 'none' }, 40000);
    const A = F.hand('supervisor', { type: 'thread', title: 'array', subject: { kind: 'item', ref: [`question:${Q}`] } }, 30000);
    const all = JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).map((x) => x.id);
    assert.ok(all.includes(T) && !all.includes(P) && !all.includes(N) && !all.includes(A), `dropped: ${all.join(', ')}`);
    // and thread list says which are the supervisor's, in the third person as the rest of its line
    assert.match(F.owner(['thread', 'list']), new RegExp(`${T} \\[open, the owner's move, from the supervisor\\]`));
  } finally { F.done(); }
});

test('kit-108 A8: a reply to an owed owner turn is never refused, whatever it names', () => {
  const F = threadsFixture('sup-thread-a8');
  try {
    const O = F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
    const other = F.sup(['goal', 'add', '--title', 'Other', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 1', '--horizon', '2027-03-31', '--non-goals', 'n', '--preconditions', 'p', '--priority', '2', '--from', O]);
    const T = F.owner(['thread', 'new', 'What about the EU?', '--title', 'EU']).split('\n')[0];
    const u = F.sup(['thread', 'reply', T, 'That is on the other goal.', '--refs', `goal:${other}`]).split('\n')[0];
    assert.match(u, /^u-.*-supervisor$/);
  } finally { F.done(); }
});

test('kit-108 A9: --re follows up the writer\'s own pending turn once; a second --re, or one naming anything else, is refused', () => {
  const F = threadsFixture('sup-thread-a9');
  try {
    const T = F.owner(['thread', 'new', 'Open a ticket for it', '--title', 'Ticket']).split('\n')[0];
    const P = F.sup(['thread', 'reply', T, 'On it: opening a ticket', '--pending']).split('\n')[0];
    const D = F.sup(['thread', 'reply', T, 'Done: the ticket is open.', '--re', P]).split('\n')[0];
    assert.equal(lineOf(F, D).re, P, 're kept on the turn');
    assert.match(F.sup(['thread', 'show', T]), new RegExp(`\\(${D}\\) \\(following up ${P}\\)`), 'show says what it follows up (task-3 F4)');
    assert.match(F.fails(['thread', 'reply', T, 'Done again.', '--re', P], F.SUP), /already followed up/);
    // not pending, not the writer's, not this thread's
    const N = F.sup(['thread', 'reply', T, 'A plain note.', '--refs', `ticket:demo-01-x`]).split('\n')[0];
    assert.match(F.fails(['thread', 'reply', T, 'More.', '--re', N], F.SUP), /not your pending turn in this thread/);
    const O = view(F, T).turns[0].id;
    assert.match(F.fails(['thread', 'reply', T, 'More.', '--re', O], F.SUP), /not your pending turn in this thread/);
    const T2 = F.owner(['thread', 'new', 'Another', '--title', 'Another']).split('\n')[0];
    const P2 = F.sup(['thread', 'reply', T2, 'On it', '--pending']).split('\n')[0];
    assert.match(F.fails(['thread', 'reply', T, 'More.', '--re', P2], F.SUP), /not your pending turn in this thread/);
    // a follow-up's question:/goal: refs stay on subject, so a --re --pending chain carries no other subject unmarked
    F.owner(['thread', 'say', T, 'And the second one?']);
    const P3 = F.sup(['thread', 'reply', T, 'On it again', '--pending']).split('\n')[0];
    assert.match(F.fails(['thread', 'reply', T, 'Also this.', '--re', P3, '--pending', '--refs', `goal:${F.goal}`], F.SUP), /off this thread's subject: a follow-up \(--re\)/);
    assert.match(F.sup(['thread', 'reply', T, 'Also this.', '--re', P3, '--refs', `goal:${F.goal}`, '--off-subject', 'the goal it serves']).split('\n')[0], /^u-/);
    // the owner's own turn takes no --re
    assert.match(F.fails(['thread', 'say', T, 'ok', '--re', P]), /--re goes with a reply/);
  } finally { F.done(); }
});

test('kit-108 A10: an unsolicited supervisor turn with no refs is refused, listing the remedies', () => {
  const F = threadsFixture('sup-thread-a10');
  try {
    const T = quietThread(F);
    const said = F.fails(['thread', 'reply', T, 'An unrelated note.'], F.SUP);
    assert.match(said, /nothing in t-\S+ is waiting on you/);
    for (const r of REMEDIES) assert.match(said, r);
    // the remedies in order
    const at = REMEDIES.map((r) => said.search(r));
    assert.deepEqual([...at].sort((a, b) => a - b), at, `in order: ${said}`);
  } finally { F.done(); }
});
