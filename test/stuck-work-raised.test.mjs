// What the stuck-work question has raised, through the real CLI (rule 3 in stuck-work-root.test.mjs's
// header): items that leave and come back, the "+N more" place, a blocking question, an early ack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { H, json, line, pastToday, project } from './lib/stuck-work.mjs';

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

test('an item explained when the digest was asked never takes a "+N more" place; members that don\'t fit the line follow it', () => {
  const P = project('more');
  P.feature('many', P.ready('Many'));
  const ids = Array.from({ length: 13 }, (_, i) => `ch-${i + 10}-many-${'parts-'.repeat(10)}end`);
  // ids and titles so long the question's own line has no room for the members
  for (const id of ids) { P.ticket(id, 'many', `Part ${id.slice(3, 5)} ${'of the long label run '.repeat(12)}`.trim()); P.holdToday(id); }
  const L = pastToday(50);
  const X = ids[0];
  assert.equal(P.ack(X, L - 1, 'its own printer').status, 0);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  assert.match(q1.question, /: 12 items waiting/);
  assert.match(q1.context, /^- \+\d+ more$/m);
  const lists = P.members(q1.id);
  assert.deepEqual(lists, [[], ids.slice(1).map((id) => `ticket:${id} review-hold:`)], 'its own line keeps an empty list, a set line the members');
  assert.equal(P.raw(['log-check']).status, 0, P.raw(['log-check']).err);
  // never in a view the owner reads
  for (const args of [['questions', '--all', '--json'], ['peek', 'q', q1.id, '--json'], ['record', q1.id, '--json'], ['search', 'stuck work label', '--json'], ['dashboard-data', '--json']]) { const r = P.raw(args); assert.equal(r.status, 0, r.err); assert.ok(!r.out.includes('stuck_items'), args.join(' ')); }
  // one counted but not named leaves; nothing new until X's ack lapses
  P.holdOn(ids.at(-1), L + 1, 20);
  P.metrics(L + 5);
  assert.deepEqual(P.open().map((q) => q.id), [q1.id], P.show());
  P.metrics(L + 26);
  const [q2] = P.open();
  assert.ok(q2 && q2.id !== q1.id, P.show());
  assert.ok(P.members(q2.id).flat().includes(`ticket:${X} review-hold:`));
  // the owner's answer stands though the members came on a later line
  P.F.ok(P.F.old, ['answer', q2.id, 'Seen']);
  P.metrics(L + 40);
  assert.deepEqual([P.open(), P.digests().find((q) => q.id === q2.id).status], [[], 'answered'], P.show());
  // and to an older kit, which drops the field: the answer binds to the same question either way
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('supervisor-'))) {
    const ls = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((l) => !(l.op === 'set' && l.stuck_items));
    fs.writeFileSync(path.join(dir, f), ls.map(({ stuck_items, ...l }) => line(l)).join(''));
  }
  assert.deepEqual(P.members(q2.id), []);
  assert.equal(P.digests().find((q) => q.id === q2.id).status, 'answered');
});

test('a question that blocks the item, asked and withdrawn, only delays the digest (review c P1)', () => {
  const P = project('blocks');
  P.feature('shipping', P.ready('Shipping'));
  P.ticket('ch-31-ship', 'shipping', 'Label printer');
  P.holdToday('ch-31-ship');
  const L = pastToday(50);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  const since = P.move('ch-31-ship', L).since;
  const asked = P.raw(['ask', '--question', 'Which printer?', '--recommendation', 'Yes', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }]), '--blocks', 'ch-31-ship', '--stake', '1', '--urgency', '1'], { hours: L });
  assert.equal(asked.status, 0, asked.err);
  P.metrics(L);
  assert.deepEqual(P.open(), [], 'the owner\'s move now');
  const b = json(P.F.ok(P.F.old, ['questions', '--json'])).find((x) => /Which printer/.test(x.question));
  const w = P.raw(['withdraw', b.id, '--reason', 'found out'], { hours: L + 1 });
  assert.equal(w.status, 0, w.err);
  assert.equal(P.move('ch-31-ship', L + 1).since, since, 'the same move again');
  P.metrics(L + 6);
  assert.deepEqual(P.open(), [], 'a day from when it was asked, not standing_high_hours');
  P.metrics(L + 25);
  const [q2] = P.open();
  assert.ok(q2 && q2.id !== q1.id, P.show());
  P.metrics(L + 500);
  assert.deepEqual(P.open().map((q) => q.id), [q2.id], P.show());
});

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
