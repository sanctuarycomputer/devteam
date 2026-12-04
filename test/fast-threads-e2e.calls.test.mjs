// Fast threads end to end (kit-107), one part of the test kit-1208 split, with a fixture of its own: thread
// new about a question or a decision, and an answer while the stub is busy (E7 to E9).
// test/lib/kit-1208-fast-threads.mjs says what the test does and holds what the parts share. Run: node --test
// test/fast-threads-e2e.calls.test.mjs (tmux, on a private TMUX_TMPDIR and a server of its own)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_TMUX, sleep, start, E0 } from './lib/kit-1208-fast-threads.mjs';

test('fast threads end to end (kit-107): E7, E8 and E9', { skip: NO_TMUX, timeout: 290000 }, async (t) => {
  const c = start(t, 'fast-threads-e2e-calls');
  const { F, it, stubLog, steer, replyTo, opened, sup, routed, queue, settle } = c;
  await E0(c);

  await it('E7 the supervisor\'s thread new about a question: the owner\'s "yes" is routed_to supervisor and settles it; an unprompted supervisor turn is refused', () => {
    const Q = F.sup(['ask', '--question', 'Ship on Friday?', '--goal', F.goal, '--stake', '1', '--urgency', '1']).split('\n')[0];
    const keys = F.P.typed();
    const before = stubLog().length;
    const T7 = F.sup(['thread', 'new', '--title', 'Friday', '--subject', JSON.stringify({ kind: 'item', ref: `question:${Q}` }), '--', 'Shall we ship on Friday?']).split('\n')[0];
    assert.match(T7, /^t-/);
    const s = F.say(T7, 'yes');
    assert.equal(s.line.routed_to, 'supervisor', 'routed_to supervisor');
    assert.ok(F.stays(() => stubLog().slice(before), new RegExp(T7)), 'nothing of it typed into the stub\'s pane');
    assert.ok(F.reaches(() => F.P.typed().slice(keys.length), new RegExp(`\\[devteam thread ${T7} from owner[^\\]]*\\] yes`)), 'typed into the supervisor\'s');
    F.sup(['answer', Q, 'yes', '--from-turn', s.U]);
    assert.deepEqual((({ status, turn }) => [status, turn])(JSON.parse(F.sup(['questions', '--id', Q, '--json']))[0]), ['answered', s.U], 'the owner\'s yes settles it');
    settle(T7);
    const no = sup(['thread', 'reply', T7, '--', 'One more thing.']);
    assert.notEqual(no.status, 0, 'an unprompted turn with no refs is refused');
    assert.match(no.err, new RegExp(`nothing in ${T7} is waiting on you`));
  });

  await it('E8 a turn in a thread about a decision is routed_to supervisor; correct --from-turn --said records it and drops the class to rung 1; another decision is refused', () => {
    // two of the supervisor's calls at rung 2, written as the kit writes them (a call at rung 2 asks first)
    const call = (n, what) => F.hand('supervisor', { id: `d-20261118-00000010${n}-supervisor`, type: 'decision', class: 'release-scope', what, authority: 'rung', rung: 2 }, 3600000 - n);
    const D = call(1, 'Ship the dashboard without a review');
    const D2 = call(2, 'Ship the notes without a review');
    const said = 'That was the wrong call: the PR needed review.';
    const out = F.owner(['thread', 'new', '--title', 'The dashboard call', '--subject', JSON.stringify({ kind: 'item', ref: `decision:${D}` }), '--', said], F.withSup()).split('\n');
    const T8 = out[0];
    const U = F.show(T8).turns[0].id;
    assert.equal(routed(U), 'supervisor', 'routed_to supervisor');
    const no = sup(['correct', D2, '--from-turn', U, '--said', said]);
    assert.notEqual(no.status, 0, 'naming a different decision is refused');
    assert.match(no.err, new RegExp(`that thread is about decision:${D}, not ${D2}`));
    const ok = sup(['correct', D, '--from-turn', U, '--said', said]);
    assert.equal(ok.status, 0, ok.err);
    assert.match(`${ok.out}\n${ok.err}`, /release-scope drops to rung 1/);
    const c = F.raw(D).find((l) => l.corrected)?.corrected;
    assert.deepEqual([c?.turn, c?.said], [U, said], 'recorded inside corrected');
    assert.equal(JSON.parse(F.sup(['trust', '--json'])).find((r) => r.class === 'release-scope')?.rung, 1, 'the class is at rung 1');
    settle(T8);
    const next = F.say(T8, 'Thanks for fixing it.');
    assert.equal(next.line.routed_to, 'responder', 'the next owner turn there takes the ordinary rules');
    assert.ok(replyTo(T8, next.U, 20000), `the stub answered it; stub log:\n${stubLog()}`);
  });

  await it('E9 the supervisor answers a turn while the stub is held busy: it leaves the stub\'s queue, and the stub\'s reply to it needs --anyway', () => {
    const B = opened('Build check');
    steer('mode silent');
    const x = F.say(B.T, 'Can you check the build?');
    assert.equal(x.line.delivered, 'typed', 'typed into the stub');
    // the stub's promise of more (thread reply --pending): busy until it follows up
    const log = steer(`pending ${B.T} Looking into it.`);
    for (let i = 0; i < 100 && !/ran thread reply t-\S+ -> 0/.test(log()); i++) sleep(100);
    steer('forget');
    const c = F.say(B.T, 'Any news?');
    assert.deepEqual([c.line.routed_to, c.line.delivered, c.said], ['responder', 'queued', 'the responder is busy; it takes this next'], 'the next turn is queued: the stub is busy');
    assert.ok(queue().some((q) => q.turn === c.U), 'in the stub\'s queue');
    settle(B.T);
    assert.ok(!queue().some((q) => q.turn === c.U), `out of the stub's queue once the supervisor answered: ${JSON.stringify(queue())}`);
    const r = steer(`reply ${B.T} Here is what I found.`);
    for (let i = 0; i < 100 && !/--anyway -> /.test(r()); i++) sleep(100);
    assert.match(r(), /ran thread reply t-\S+ -> 1 .*the supervisor has answered this/, `its reply is refused: ${r()}`);
    assert.match(r(), /ran thread reply t-\S+ --anyway -> 0/, `and goes with --anyway: ${r()}`);
    assert.ok(F.show(B.T).turns.some((u) => u.writer === 'responder' && u.text === 'Here is what I found.'), 'the reply is in the thread');
    steer('mode answer');
  });
});
