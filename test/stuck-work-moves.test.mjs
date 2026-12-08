// The stuck-work question is about a move, not only its subject: a different move on the same item is
// asked about, however old its since, and one the owner has answered never comes back (reviews e, f).
// And only an ack the ack command could have made explains a wait. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, pastToday, project } from './lib/stuck-work.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.err); return r; };

test('a new move with an older since is asked about; an answered one never comes back', async (t) => {
  const P = project('moves');
  P.feature('shipping', P.ready('Shipping'));
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.ticket('ch-32-ship', 'shipping', 'Tracking page');
  P.ticket('ch-33-ship', 'shipping', 'Carrier login');
  P.ticket('ch-34-ship', 'shipping', 'Old tracking feed');
  for (const id of ['ch-31-ship', 'ch-33-ship']) P.holdToday(id);
  P.holdOn('ch-34-ship', 0, 25);
  const L = pastToday(50);
  const seen = (q, hours) => ok(P.raw(['answer', q.id, 'Seen'], { hours, role: {} }));
  ok(P.ack('ch-33-ship', L - 1, 'the carrier sends it tomorrow'));
  await t.test('answered, then the hold is released and nobody starts it; the other\'s new dependency is closed unmerged', () => {
    P.metrics(L);
    const [q1] = P.open();
    assert.ok(q1, P.show());
    assert.match(q1.question, /: 2 items waiting/);
    seen(q1, L);
    const was = P.move('ch-31-ship', L).since;
    ok(P.raw(['ticket', 'release', 'ch-31-ship'], { hours: L + 5 }));
    ok(P.raw(['ticket', 'set', 'ch-32-ship', '--json', JSON.stringify({ depends_on: ['ch-34-ship'] })], { hours: L + 5 }));
    ok(P.raw(['ticket', 'set', 'ch-34-ship', '--json', JSON.stringify({ superseded_by: 'ch-31-ship' })], { hours: L + 5 }));
    assert.ok(P.move('ch-31-ship', L + 6).since < was, 'a new move, an older since');
    P.metrics(L + 6);
    const [q2] = P.open();
    assert.ok(q2, P.show());
    assert.match(q2.context, /^- Label printer: Start a worker /m);
    assert.match(q2.context, /^- Tracking page: Fix its dependency/m);
    assert.deepEqual(P.members(q2.id).flat().sort(), ['ticket:ch-31-ship start-worker:', 'ticket:ch-32-ship fix-dependency:ch-34-ship']);
    seen(q2, L + 6);
  });
  await t.test('answered, then acked while another item is asked about: not asked again when the ack lapses, nor listed beside the new one', () => {
    ok(P.ack('ch-31-ship', L + 7, 'a slot frees tomorrow'));
    P.metrics(L + 24);
    const [q3] = P.open();
    assert.ok(q3, P.show());
    assert.match(q3.question, /: 1 item waiting/);
    assert.match(q3.context, /^- Carrier login: /m);
    assert.doesNotMatch(q3.context, /Label printer|Tracking page/);
    assert.match(q3.context, /1 more item you have already answered about is still stuck/);
    seen(q3, L + 24);
    for (const h of [L + 33, L + 400]) { P.metrics(h); assert.deepEqual(P.open(), [], `at +${h} h: ${P.show()}`); }
  });
});

test('a finding-ack the ack command did not write explains nothing: refused by observe, and not counted in a log that holds one', () => {
  const P = project('forged');
  P.feature('shipping', P.ready('Shipping'));
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.holdToday('ch-31-ship');
  const L = pastToday(50);
  P.metrics(L);
  const [q] = P.open();
  assert.ok(q, P.show());
  const subject = `move-stalled ${P.moveKey('ch-31-ship', L)}`;
  for (const source of ['ack', 'question']) {
    const r = P.raw(['observe', '--source', source, '--kind', 'finding-ack', '--subject', subject, '--detail', 'quiet'], { hours: L });
    assert.notEqual(r.status, 0, `--source ${source} is refused`);
    assert.match(r.err, /ack command|ask --acks/);
  }
  // as an older kit's observe wrote it
  P.hand({ source: 'ack', kind: 'finding-ack', subject, detail: 'quiet' }, Date.now() + L * H);
  P.metrics(L + 1);
  assert.deepEqual(P.open().map((x) => x.id), [q.id], P.show());
});
