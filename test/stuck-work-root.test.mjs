// The kit's stuck-work digest (the rung above the supervisor) asks the owner only about work nobody
// has answered for, names each item's root and whose move is next, and isn't asked again for the
// same items. Three rules (stuckItems, stuckRoot, keepStuckDigest):
//   1. a wait explained for now (its own move-stalled set aside by ack, or the owner's Inbox Yes while
//      the finding reads as asked) is left out while that holds; nothing else explains one: a covering
//      finding's ack, an ack from before the move began, or a line the ack command couldn't have
//      written (observe's, a worker's, one past the budget);
//   2. each item names whose move is next and what it really waits on: a hold's open causes, by
//      title, each followed to the move that holds it;
//   3. the digest records every item it names and the move it was on (stuck_items). Once the owner has
//      answered one asked since that move began, that item on that move is never asked about again. A
//      withdrawn one raises nothing: its items only wait finding_ack_hours (a day at most) from when it
//      was asked. Wording, titles and counts never matter.
// Fixture projects drive the real CLI. Also in stuck-work-raised, -more and -moves (the CLI), and in
// stuck-work-alone (the functions by themselves, and simulated months).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, json, pastToday, project } from './lib/stuck-work.mjs';

test('an ack only postpones the owner\'s question: a lapsed or spent explanation reaches the owner again, for days', async (t) => {
  const P = project('ack');
  const G = P.ready('Shipping');
  P.feature('shipping', G);
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.ticket('ch-32-ship', 'shipping', 'Tracking page');
  for (const id of ['ch-31-ship', 'ch-32-ship']) P.holdToday(id);
  const L = pastToday(50);
  const acked = (id, hours, why) => { const r = P.ack(id, hours, why); assert.equal(r.status, 0, r.err); };
  await t.test('acked with a reason: only the other item is listed; a worker\'s finding-ack, or the supervisor\'s written by observe, explains nothing', () => {
    acked('ch-31-ship', L, 'the carrier signs on Friday');
    const subj = `move-stalled ${P.moveKey('ch-32-ship', L)}`;
    const w = P.raw(['observe', '--kind', 'finding-ack', '--subject', subj, '--detail', 'mine can wait'], { hours: L, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-32-ship' } });
    assert.equal(w.status, 0, w.err);
    const s = P.raw(['observe', '--kind', 'finding-ack', '--subject', subj, '--detail', 'set aside outside the budget'], { hours: L });
    assert.equal(s.status, 0, s.err);
    P.metrics(L);
    const [q] = P.open();
    assert.ok(q, P.show());
    assert.match(q.question, /: 1 item waiting/);
    assert.match(q.context, /^- Tracking page: /m);
    assert.ok(!q.context.includes('Label printer'), q.context);
  });
  let q2;
  await t.test('the ack lapses (its --by date): the item reaches the owner', () => {
    // 25 h on: the ack is past its date, and the list changed past standing_high_hours
    P.metrics(L + 25);
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    [q2] = open;
    assert.match(q2.question, /: 2 items waiting/);
    assert.match(q2.context, /^- Label printer: /m);
  });
  await t.test('both acked: nothing stuck, the digest withdrawn', () => {
    acked('ch-31-ship', L + 25, 'the carrier moved it to Monday');
    acked('ch-32-ship', L + 25, 'the same contract');
    P.metrics(L + 25);
    assert.deepEqual(P.open(), []);
    assert.equal(P.digests().find((q) => q.id === q2.id)?.status, 'withdrawn');
  });
  let q3;
  await t.test('both acks lapse, the same two items still stuck: the owner is asked again (the withdrawal was the acks\', not the owner\'s)', () => {
    const m = P.metrics(L + 50);
    assert.ok(m.findings.some((f) => f.kind === 'move-stalled' && f.subject.startsWith('ticket:ch-31-ship ')), 'still stuck, and the supervisor still told');
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    [q3] = open;
    assert.notEqual(q3.id, q2.id);
    assert.match(q3.question, /: 2 items waiting/);
  });
  await t.test('acked through the budget: refused; observe\'s finding-ack hides nothing; the other item\'s ack only shrinks the list', () => {
    // the tracking page's two observe lines and its ack are its three set-asides
    const refused = P.ack('ch-32-ship', L + 50, 'once more');
    assert.notEqual(refused.status, 0, 'past ack_budget');
    assert.match(refused.err, /ack_budget/);
    const o = P.raw(['observe', '--kind', 'finding-ack', '--subject', `move-stalled ${P.moveKey('ch-32-ship', L + 50)}`, '--detail', 'past the budget'], { hours: L + 50 });
    assert.equal(o.status, 0, o.err);
    acked('ch-31-ship', L + 50, 'the carrier is late again');
    P.metrics(L + 50);
    assert.deepEqual(P.open().map((q) => q.id), [q3.id], P.show());
  });
  await t.test('every ack spent and lapsed: the owner holds the question, for days, asked no more often', () => {
    assert.notEqual(P.ack('ch-31-ship', L + 75, 'a fourth').status, 0, 'past ack_budget');
    P.metrics(L + 75);
    const open = P.open();
    assert.equal(open.length, 1, P.show());
    // q3 covers both and is still open: an ack that lapses under it asks nothing more
    assert.equal(open[0].id, q3.id);
    for (const h of [L + 125, L + 225, L + 400]) {
      P.metrics(h);
      assert.deepEqual(P.open().map((q) => q.id), [q3.id], `at +${h} h: ${P.show()}`);
    }
  });
});

test('the owner\'s Inbox Yes explains a wait for its days, only while the finding reads as when asked', async (t) => {
  const P = project('yes');
  const G = P.ready('Billing');
  P.feature('billing', G);
  P.ticket('ch-51-bill', 'billing', 'Invoice export');
  P.holdToday('ch-51-bill');
  const L = pastToday(50);
  let q1;
  await t.test('asked; the owner says Yes to setting its finding aside: withdrawn, and still left out past finding_ack_hours', () => {
    P.metrics(L);
    [q1] = P.open();
    assert.ok(q1, P.show());
    const asked = P.raw(['ask', '--acks', `move-stalled ${P.moveKey('ch-51-bill', L)}`, '--for-days', '10', '--question', 'Set the invoice export\'s stall aside while the carrier signs?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'the carrier'], { hours: L });
    assert.equal(asked.status, 0, asked.err);
    const qa = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => x.acks);
    assert.ok(qa, asked.out);
    const yes = P.raw(['answer', qa.id, '--choice', 'Yes'], { hours: L, role: {} });
    assert.equal(yes.status, 0, yes.err);
    assert.match(yes.out, /set aside for 10 day/);
    P.metrics(L);
    assert.deepEqual(P.open(), [], P.show());
    P.metrics(L + 30);
    assert.deepEqual(P.open(), [], P.show());
  });
  await t.test('the finding changes (its title, so its words): the Yes no longer covers it, and it is asked again', () => {
    const r = P.raw(['ticket', 'set', 'ch-51-bill', '--json', JSON.stringify({ title: 'Invoice export to the carrier' })], { hours: L + 31 });
    assert.equal(r.status, 0, r.err);
    P.metrics(L + 31);
    const [q] = P.open();
    assert.ok(q && q.id !== q1.id, P.show());
    assert.match(q.context, /^- Invoice export to the carrier: /m);
  });
});

test('each item names whose move is next and what it waits on, by title; new words for the same items ask nothing', async (t) => {
  const P = project('root');
  const G = P.ready('Secrets');
  P.feature('secrets', G);
  P.ticket('ch-40-sec', 'secrets', 'Issue the vendor key');
  P.ticket('ch-41-sec', 'secrets', 'Rotate the API key', ['ch-40-sec']);
  P.ticket('ch-42-sec', 'secrets', 'Post the new secret');
  P.ticket('ch-43-sec', 'secrets', 'Retire the old key');
  // a question the owner has answered: a closed cause, never listed
  const asked = P.raw(['ask', '--question', 'Which vault holds the new key?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--goal', G, '--stake', '1', '--urgency', '1']);
  assert.equal(asked.status, 0, asked.err);
  const qv = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => /vault/.test(x.question))?.id;
  assert.ok(qv, asked.out);
  P.F.ok(P.F.old, ['answer', qv, '--choice', 'Yes']);
  // the rotation waits in line behind the vendor key, which waits on the supervisor to start it; the
  // secret's PR is held for the rotation and the answered question, reviewed today; the old key is
  // held for the vendor key itself, its own root
  const today = new Date().toISOString().slice(0, 10);
  P.sup(['ticket', 'hold', 'ch-42-sec', '--reason', 'posts the key the rotation makes', '--for', 'ch-41-sec', qv, '--until', today, '--whole', 'the key and its vault go together']);
  P.sup(['ticket', 'hold', 'ch-43-sec', '--reason', 'retires once the vendor key is out', '--for', 'ch-40-sec', '--until', today]);
  const later = pastToday(50);
  let q;
  await t.test('a held item names its open causes by title, followed down their line to the root move', () => {
    P.metrics(later);
    [q] = P.open();
    assert.ok(q, P.show());
    // the rotation waits in line (copied from its root): never an item of its own
    assert.match(q.question, /: 3 items waiting/);
    assert.ok(!/^- Rotate the API key/m.test(q.context), q.context);
    assert.match(q.context, /^- Post the new secret: Its hold date passed on .+ \(next move: the supervisor's, unchanged for \d+ \w+\); waits for "Rotate the API key" to merge, behind "Issue the vendor key": the supervisor's move, start a worker$/m);
    assert.match(q.context, /^- Retire the old key: Its hold date passed on .+ \(next move: the supervisor's, unchanged for \d+ \w+\); waits for "Issue the vendor key" to merge: the supervisor's move, start a worker$/m);
    assert.match(q.context, /^- Issue the vendor key: Start a worker \(next move: the supervisor's, unchanged for \d+ \w+\); a goal waits on it: "Secrets"$/m);
    assert.doesNotMatch(q.context, /ch-4\d-sec|q-\d|ticket:|goal:/, 'no raw ids');
    assert.doesNotMatch(q.context, /vault/, 'an answered cause is not listed');
  });
  await t.test('the root moves on: the held items read differently, nothing is asked again', () => {
    // the vendor key now held, a known wait, so it leaves the list; past standing_high_hours
    const off = new Date(Date.now() + (later + 24 * 10) * H).toISOString().slice(0, 10);
    const r = P.raw(['ticket', 'hold', 'ch-40-sec', '--reason', 'waits for the vendor', '--for', 'external:the vendor key', '--until', off], { hours: later });
    assert.equal(r.status, 0, r.err);
    const m = P.metrics(later + 5);
    assert.ok(!m.findings.some((f) => f.subject.startsWith('ticket:ch-40-sec ')), 'the vendor key is no longer stuck');
    assert.match(json(P.raw(['moves', '--json'], { hours: later + 5 }).out).moves.find((x) => x.subject === 'ticket:ch-42-sec').wait.causes[0].ref, /ch-41-sec/);
    assert.deepEqual(P.digests().map((x) => [x.id, x.status]), [[q.id, 'open']]);
  });
});
