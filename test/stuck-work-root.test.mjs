// The kit's stuck-work digest (the rung above the supervisor) tells the owner about every move left
// stuck, names each item's root and whose move is next, and isn't asked again for the same items.
// Three rules (stuckItems, stuckRoot, keepStuckDigest):
//   1. only the owner's own word leaves a stuck move out: their Inbox Yes to its move-stalled, while
//      the finding reads as asked. The supervisor's acks, real or forged, and ack --owner never do;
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

test('the supervisor\'s ack, real or forged, changes nothing about what the owner is asked', async (t) => {
  const P = project('ack');
  P.feature('shipping', P.ready('Shipping'));
  const ids = ['ch-31-ship', 'ch-32-ship', 'ch-33-ship'];
  for (const id of ids) { P.ticket(id, 'shipping', `Part ${id}`); P.holdToday(id); }
  const L = pastToday(50);
  const done = (r) => assert.equal(r.status, 0, r.err);
  const setAside = (hours) => {
    done(P.ack(ids[0], hours, 'the carrier signs on Friday'));
    // forged: observe with ack's and the owner's Yes's own sources, and a line written by hand
    const subject = `move-stalled ${P.moveKey(ids[1], hours)}`;
    for (const source of ['ack', 'question']) done(P.raw(['observe', '--source', source, '--kind', 'finding-ack', '--subject', subject, '--detail', 'quiet'], { hours }));
    P.hand({ source: 'ack', kind: 'finding-ack', subject, detail: 'quiet', next: 'ask', until: new Date(Date.now() + (hours + 24) * H).toISOString() }, Date.now() + hours * H);
    // ack --owner from a shell with no role: the owner's terminal, or a supervisor that cleared its variables
    done(P.raw(['ack', 'move-stalled', P.moveKey(ids[2], hours), '--owner', '--reason', 'quiet', '--next', 'ask', '--by', new Date(Date.now() + (hours + 24) * H).toISOString()], { hours, role: {} }));
  };
  let q;
  await t.test('set aside before it is asked: all three are asked about', () => {
    setAside(L - 1);
    P.metrics(L);
    [q] = P.open();
    assert.ok(q, P.show());
    assert.match(q.question, /: 3 items waiting/);
    assert.deepEqual(P.members(q.id).flat().sort(), ids.map((id) => P.moveKey(id, L)));
  });
  await t.test('set aside while it is open: it stays', () => {
    // a day on: the first acks have lapsed, and ack refuses a finding still set aside
    setAside(L + 25);
    P.metrics(L + 26);
    assert.deepEqual(P.digests().map((x) => [x.id, x.status]), [[q.id, 'open']], P.show());
  });
  await t.test('answered: quiet from then on, once every ack has lapsed too', () => {
    done(P.raw(['answer', q.id, 'Seen'], { hours: L + 26, role: {} }));
    for (const h of [L + 32, L + 400]) { P.metrics(h); assert.deepEqual(P.open(), [], `at +${h} h: ${P.show()}`); }
  });
});

test('the owner\'s Inbox Yes leaves a move out for its days, only while the finding reads as when asked', async (t) => {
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
