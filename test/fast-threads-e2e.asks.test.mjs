// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: thread
// ask and answer --from-turn (E4 to E6). test/lib/kit-1208-fast-threads.mjs says what the test does and holds
// what the parts share. Run: node --test test/fast-threads-e2e.asks.test.mjs (tmux, on a private TMUX_TMPDIR
// and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SUP, NO_TMUX, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E4, E5 and E6', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-asks');
  const { F, it, run, stubLog, answered, opened, sup, owedToSup, settle } = c;
  await E0(c);

  await it('E4 a turn in a thread holding the supervisor\'s open thread ask question is routed_to supervisor, and stays so after it closes', () => {
    const n = opened('Colours', `goal:${F.goal}`);
    const Q = F.sup(['thread', 'ask', n.T, '--question', 'Which colour for the button?', '--goal', F.goal, '--stake', '1', '--urgency', '1']).split('\n')[0];
    assert.match(Q, /^q-/);
    const before = stubLog().length;
    const s = F.say(n.T, 'Blue, I think.');
    assert.equal(s.line.routed_to, 'supervisor', 'routed_to supervisor while the question is open');
    assert.ok(F.reaches(F.P.typed, new RegExp(`\\[devteam thread ${n.T} from owner[^\\]]*\\] Blue, I think\\.`)), 'typed into the supervisor\'s pane');
    assert.ok(F.stays(() => stubLog().slice(before), /Blue, I think/), 'not typed into the stub\'s');
    F.sup(['withdraw', Q, '--reason', 'kit-107: closing it']);
    assert.equal(JSON.parse(F.sup(['questions', '--id', Q, '--json']))[0].status, 'withdrawn', 'the question is closed');
    assert.equal(F.show(n.T).turns.find((u) => u.id === s.U)?.routed_to, 'supervisor', 'the turn stays routed_to supervisor, as the kit shows it');
    assert.match(F.sup(['thread', 'show', n.T]), new RegExp(`owner \\(${s.U}\\), routed to the supervisor:`), 'thread show says so');
    assert.ok(owedToSup(n.T).length, `still waiting on the supervisor: ${F.run(['thread', 'list', '--waiting'], SUP).out}`);
    settle(n.T);
    // one open thread per subject: this goal's thread is closed for E6's
    F.owner(['thread', 'resolve', n.T]);
  });

  await it('E5 "Merge the dashboard PR." settles a question asked after it with thread ask --turn, through answer --from-turn --said; the stub\'s relaying turn is refused', () => {
    const n = opened('Dashboard');
    const s = answered(n.T, 'Merge the dashboard PR.');
    const relay = s.reply;
    assert.match(relay.text, /^Passed to the supervisor/, 'the stub relayed it');
    const Q = F.sup(['thread', 'ask', n.T, '--turn', s.U, '--question', 'Merge the dashboard PR now?', '--recommendation', 'Yes', '--goal', F.goal, '--stake', '1', '--urgency', '1']).split('\n')[0];
    assert.match(Q, /^q-/);
    const no = sup(['answer', Q, 'Yes', '--from-turn', relay.id, '--said', 'Merge the dashboard PR.']);
    assert.notEqual(no.status, 0, 'citing the stub\'s turn is refused');
    assert.match(no.err, new RegExp(`--from-turn ${relay.id}: that turn is the responder's; only the owner's words settle a question`));
    assert.equal(JSON.parse(F.sup(['questions', '--id', Q, '--json']))[0].status, 'open', 'and leaves it open');
    F.sup(['answer', Q, 'Yes', '--from-turn', s.U, '--said', 'Merge the dashboard PR.']);
    const q = JSON.parse(F.sup(['questions', '--id', Q, '--json']))[0];
    assert.deepEqual([q.status, q.channel, q.turn, q.said], ['answered', 'thread', s.U, 'Merge the dashboard PR.'], 'settled by the owner\'s words in that turn');
  });

  await it('E6 thread ask --turn, then "No, hold off.": answer --from-turn --said is refused without --seen-turn; with it, answer_seen, and the answer stands', () => {
    const n = opened('Release day', `goal:${F.goal}`);
    const s = answered(n.T, 'Ship the release notes today.');
    const Q = F.sup(['thread', 'ask', n.T, '--turn', s.U, '--question', 'Ship the notes today?', '--recommendation', 'Yes', '--goal', F.goal, '--stake', '1', '--urgency', '1']).split('\n')[0];
    const later = F.say(n.T, 'No, hold off.');
    const no = sup(['answer', Q, 'Yes', '--from-turn', s.U, '--said', 'Ship the release notes today.']);
    assert.notEqual(no.status, 0, 'refused without --seen-turn');
    assert.match(no.err, new RegExp(`the owner wrote in ${n.T} after ${s.U}; read it first, then run this again with --seen-turn ${later.U}`));
    F.sup(['answer', Q, 'Yes', '--from-turn', s.U, '--said', 'Ship the release notes today.', '--seen-turn', later.U]);
    assert.equal(F.raw(Q).find((l) => l.answer !== undefined)?.answer_seen, later.U, 'the answer line records answer_seen');
    const q = JSON.parse(F.sup(['questions', '--id', Q, '--json']))[0];
    assert.deepEqual([q.status, q.answer], ['answered', 'Yes'], 'the question\'s answer stands');
    assert.equal(F.finding('thread-answer-unbound', Q), undefined, 'and no finding says otherwise');
    settle(n.T);
  });
});
