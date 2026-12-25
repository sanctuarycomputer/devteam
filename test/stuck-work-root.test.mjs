// The dashboard's Stuck work list (stuckItems, stuckRoot, stuckWorkView) names every move left stuck
// past twice next_move_stall_hours, each item's root and whose move is next. Two rules:
//   1. only the owner's own word leaves a stuck move off it: their Inbox Yes to its move-stalled, while
//      the finding reads as asked. The supervisor's acks, real or forged, and ack --owner never do;
//   2. each item names whose move is next and what it really waits on: a hold's open causes, by
//      title, each followed to the move that holds it.
// Whatever the list holds, the kit asks the owner nothing about it (stuck-work-dashboard.test.mjs).
// Fixture projects drive the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, json, pastToday, project } from './lib/stuck-work.mjs';

test('the supervisor\'s ack, real or forged, never takes a move off the Stuck work list', () => {
  const P = project('ack');
  P.feature('shipping', P.ready('Shipping'));
  const ids = ['ch-31-ship', 'ch-32-ship', 'ch-33-ship'];
  for (const id of ids) { P.ticket(id, 'shipping', `Part ${id}`); P.holdToday(id); }
  const L = pastToday(50);
  const done = (r) => assert.equal(r.status, 0, r.err);
  done(P.ack(ids[0], L - 1, 'the carrier signs on Friday'));
  // forged: observe with ack's and the owner's Yes's own sources, and a line written by hand
  const subject = `move-stalled ${P.moveKey(ids[1], L - 1)}`;
  for (const source of ['ack', 'question']) done(P.raw(['observe', '--source', source, '--kind', 'finding-ack', '--subject', subject, '--detail', 'quiet'], { hours: L - 1 }));
  P.hand({ source: 'ack', kind: 'finding-ack', subject, detail: 'quiet', next: 'ask', until: new Date(Date.now() + (L + 23) * H).toISOString() }, Date.now() + (L - 1) * H);
  // ack --owner from a shell with no role: the owner's terminal, or a supervisor that cleared its variables
  done(P.raw(['ack', 'move-stalled', P.moveKey(ids[2], L - 1), '--owner', '--reason', 'quiet', '--next', 'ask', '--by', new Date(Date.now() + (L + 23) * H).toISOString()], { hours: L - 1, role: {} }));
  P.metrics(L);
  assert.deepEqual(P.stuck(L).map((x) => x.subject).sort(), ids.map((id) => `ticket:${id}`));
  assert.deepEqual(P.asked(), [], 'and nothing asked');
});

test('the owner\'s Inbox Yes takes a move off the list for its days, only while the finding reads as when asked', async (t) => {
  const P = project('yes');
  const G = P.ready('Billing');
  P.feature('billing', G);
  P.ticket('ch-51-bill', 'billing', 'Invoice export');
  P.holdToday('ch-51-bill');
  const L = pastToday(50);
  await t.test('listed; the owner says Yes to setting its finding aside: off the list, and still off past finding_ack_hours', () => {
    assert.deepEqual(P.stuck(L).map((x) => x.title), ['Invoice export']);
    const asked = P.raw(['ask', '--acks', `move-stalled ${P.moveKey('ch-51-bill', L)}`, '--for-days', '10', '--question', 'Set the invoice export\'s stall aside while the carrier signs?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'the carrier'], { hours: L });
    assert.equal(asked.status, 0, asked.err);
    const qa = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => x.acks);
    assert.ok(qa, asked.out);
    const yes = P.raw(['answer', qa.id, '--choice', 'Yes'], { hours: L, role: {} });
    assert.equal(yes.status, 0, yes.err);
    assert.match(yes.out, /set aside for 10 day/);
    assert.deepEqual(P.stuck(L), []);
    assert.deepEqual(P.stuck(L + 30), []);
  });
  await t.test('the finding changes (its title, so its words): the Yes no longer covers it, and it is listed again', () => {
    const r = P.raw(['ticket', 'set', 'ch-51-bill', '--json', JSON.stringify({ title: 'Invoice export to the carrier' })], { hours: L + 31 });
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(P.stuck(L + 31).map((x) => x.title), ['Invoice export to the carrier']);
    assert.deepEqual(P.asked(), []);
  });
});

test('each item names whose move is next and what it waits on, by title', async (t) => {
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
  await t.test('a held item names its open causes by title, followed down their line to the root move', () => {
    const xs = P.stuck(later);
    const by = new Map(xs.map((x) => [x.title, x]));
    // the rotation waits in line (copied from its root): never an item of its own
    assert.deepEqual([...by.keys()].sort(), ['Issue the vendor key', 'Post the new secret', 'Retire the old key']);
    const post = by.get('Post the new secret'), retire = by.get('Retire the old key'), issue = by.get('Issue the vendor key');
    assert.match(post.words, /^Its hold date passed on /);
    assert.equal(post.whose, "the supervisor's");
    assert.equal(post.root, 'waits for "Rotate the API key" to merge, behind "Issue the vendor key": the supervisor\'s move, start a worker');
    assert.equal(retire.root, 'waits for "Issue the vendor key" to merge: the supervisor\'s move, start a worker');
    assert.deepEqual([issue.words, issue.holder, issue.root], ['Start a worker', 'supervisor', 'a goal waits on it: "Secrets"']);
    for (const x of xs) {
      assert.match(x.waited, /^\d+ (min|h|d)$/);
      assert.ok(!Number.isNaN(Date.parse(x.since)));
      assert.doesNotMatch(`${x.title} ${x.words} ${x.root}`, /ch-4\d-sec|q-\d|ticket:|goal:/, 'no raw ids in the words');
      assert.doesNotMatch(x.root, /vault/, 'an answered cause is not listed');
    }
  });
  await t.test('the root moves on: the vendor key leaves the list, the held items read differently, nothing is asked', () => {
    // the vendor key now held, a known wait, so it leaves the list
    const off = new Date(Date.now() + (later + 24 * 10) * H).toISOString().slice(0, 10);
    const r = P.raw(['ticket', 'hold', 'ch-40-sec', '--reason', 'waits for the vendor', '--for', 'external:the vendor key', '--until', off], { hours: later });
    assert.equal(r.status, 0, r.err);
    const m = P.metrics(later + 5);
    assert.ok(!m.findings.some((f) => f.subject.startsWith('ticket:ch-40-sec ')), 'the vendor key is no longer stuck');
    assert.ok(!P.stuck(later + 5).some((x) => x.title === 'Issue the vendor key'));
    assert.deepEqual(P.asked(), []);
  });
});
