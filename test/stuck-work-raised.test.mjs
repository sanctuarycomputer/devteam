// What the stuck-work question has raised, through the real CLI (rule 3 in stuck-work-root.test.mjs's
// header): an item that leaves and one that comes back, whatever their titles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pastToday, project } from './lib/stuck-work.mjs';

// A digest's item leaves, and one that was the owner's move when it was asked comes back: it is asked about, whatever
// its title (review d F1, review c P3)
for (const [name, xt, yt] of [['one title', 'Print the label', 'Print the label'], ['a title that begins the other', 'Print the label', 'Print the label: on the new printer']]) {
  test(`an item left out when the digest was asked never takes the place of one that left: ${name}`, () => {
    const P = project(name === 'one title' ? 'twins' : 'prefix');
    P.feature('labels', P.ready('Labels'));
    P.ticket('ch-61-lab', 'labels', yt);
    P.ticket('ch-62-lab', 'labels', xt);
    for (const id of ['ch-61-lab', 'ch-62-lab']) P.holdToday(id);
    const L = pastToday(50);
    const back = P.aside('ch-62-lab', L - 1);
    P.metrics(L);
    const [q1] = P.open();
    assert.ok(q1, P.show());
    assert.match(q1.question, /: 1 item waiting/);
    assert.deepEqual(P.members(q1.id), [[P.moveKey('ch-61-lab', L)]], 'an item left out is no member');
    P.holdOn('ch-61-lab', L + 1, 20);
    P.metrics(L + 1);
    assert.deepEqual(P.open(), [], P.show());
    back(L + 23);
    // no digest ever covered it, so it is asked about at once
    P.metrics(L + 24);
    const [q2] = P.open();
    assert.ok(q2, P.show());
    assert.deepEqual(P.members(q2.id), [[P.moveKey('ch-62-lab', L + 24)]]);
  });
}
