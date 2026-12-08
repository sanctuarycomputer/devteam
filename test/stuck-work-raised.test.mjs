// What the stuck-work question has raised, through the real CLI (rule 3 in stuck-work-root.test.mjs's
// header): an item that leaves and one that comes back, whatever their titles; an ack from before the move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { H, pastToday, project } from './lib/stuck-work.mjs';

// A digest's item leaves, and one explained when it was asked comes back: it is asked about, whatever
// its title (review d F1, review c P3)
for (const [name, xt, yt] of [['one title', 'Print the label', 'Print the label'], ['a title that begins the other', 'Print the label', 'Print the label: on the new printer']]) {
  test(`an item explained when the digest was asked never takes the place of one that left: ${name}`, () => {
    const P = project(name === 'one title' ? 'twins' : 'prefix');
    P.feature('labels', P.ready('Labels'));
    P.ticket('ch-61-lab', 'labels', yt);
    P.ticket('ch-62-lab', 'labels', xt);
    for (const id of ['ch-61-lab', 'ch-62-lab']) P.holdToday(id);
    const L = pastToday(50);
    assert.equal(P.ack('ch-62-lab', L - 1, 'its own printer').status, 0);
    P.metrics(L);
    const [q1] = P.open();
    assert.ok(q1, P.show());
    assert.match(q1.question, /: 1 item waiting/);
    assert.deepEqual(P.members(q1.id), [[P.moveKey('ch-61-lab', L)]], 'an explained item is no member');
    P.holdOn('ch-61-lab', L + 1, 20);
    P.metrics(L + 1);
    assert.deepEqual(P.open(), [], P.show());
    // its ack lapsed: no digest ever covered it, so it is asked about at once
    P.metrics(L + 24);
    const [q2] = P.open();
    assert.ok(q2, P.show());
    assert.deepEqual(P.members(q2.id), [[P.moveKey('ch-62-lab', L + 24)]]);
  });
}

test('an ack from before the move began explains nothing', () => {
  const P = project('before');
  const G = P.ready('Returns');
  P.feature('returns', G);
  P.ticket('ch-71-ret', 'returns', 'Return label');
  P.holdToday('ch-71-ret');
  const L = pastToday(50);
  const m = P.move('ch-71-ret', L);
  // an ack of this very finding an hour before this move began (an earlier review of the same hold)
  P.hand({ source: 'ack', kind: 'finding-ack', subject: `move-stalled ${m.subject} ${m.move}:${m.ref?.id ?? ''}`, detail: 'an earlier stretch', source_ref: 'metrics:x', next: 'ask the carrier', until: new Date(Date.parse(m.since) + 6 * 24 * H).toISOString() }, Date.parse(m.since) - H);
  P.metrics(L);
  const [q] = P.open();
  assert.ok(q, P.show());
  assert.match(q.context, /^- Return label: /m);
});
