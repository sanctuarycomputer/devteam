// What the stuck-work question has raised, through the real CLI (rule 3 in stuck-work-root.test.mjs's
// header): more than ten items, who sees stuck_items, an answer from chat; and a blocking question.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, pastToday, project } from './lib/stuck-work.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('past ten items an answer settles only those named; the rest, and one left out then, are named a day on', () => {
  const P = project('more');
  P.feature('many', P.ready('Many'));
  const ids = Array.from({ length: 13 }, (_, i) => `ch-${i + 10}-many-parts-end`);
  // titles so long that ten of them don't fit the line whole
  for (const id of ids) { P.ticket(id, 'many', `Part ${id.slice(3, 5)} ${'of the long label run: é漢 '.repeat(12)}`.trim()); P.holdToday(id); }
  const L = pastToday(50);
  const X = ids[0];
  const keys = (xs) => [xs.map((id) => `ticket:${id} review-hold:`)];
  const names = (q) => [...q.context.matchAll(/^- Part (\d+) /gm)].map((m) => ids.find((id) => id.startsWith(`ch-${m[1]}-`)));
  const back = P.aside(X, L - 1);
  P.metrics(L);
  const [q1] = P.open();
  assert.ok(q1, P.show());
  assert.match(q1.question, /: 12 items waiting/);
  assert.match(q1.context, /^- \+2 more$/m);
  assert.deepEqual([names(q1), P.members(q1.id)], [ids.slice(1, 11), keys(ids.slice(1, 11))], 'what it names is what it records');
  assert.equal(P.raw(['log-check']).status, 0, P.raw(['log-check']).err);
  // never in a view the owner reads
  for (const args of [['questions', '--all', '--json'], ['peek', 'q', q1.id, '--json'], ['record', q1.id, '--json'], ['search', 'stuck work label', '--json'], ['dashboard-data', '--json']]) { const r = P.raw(args); assert.equal(r.status, 0, r.err); assert.ok(!r.out.includes('stuck_items'), args.join(' ')); }
  P.F.ok(P.F.old, ['answer', q1.id, 'Seen']);
  P.metrics(L + 5);
  assert.deepEqual(P.open(), [], P.show());
  back(L + 25);
  P.metrics(L + 26);
  const [q2] = P.open();
  assert.ok(q2, P.show());
  const rest = [X, ...ids.slice(11)];
  assert.deepEqual([names(q2), P.members(q2.id)], [rest, keys(rest)]);
  assert.match(q2.context, / 10 more items you have already answered about are still stuck/);
  // an answer the supervisor records from chat settles them as one from the Inbox does
  const chat = P.raw(['answer', q2.id, 'Seen', '--from-chat', '--said', 'seen'], { hours: L + 26 });
  assert.equal(chat.status, 0, chat.err);
  P.metrics(L + 400);
  assert.deepEqual(P.open(), [], P.show());
  P.ticket('ch-90-new', 'many', 'Part 90 new');
  P.metrics(L + 400);
  const [q3] = P.open();
  assert.ok(q3, P.show());
  assert.match(q3.question, /: 1 item waiting/);
  assert.match(q3.context, / 13 more items you have already answered about/);
  // an older kit drops the field: the owner's answer binds to the same question either way
  const dir = path.join(P.F.old, 'docs/devteam/run/log');
  for (const f of fs.readdirSync(dir).filter((x) => x.startsWith('supervisor-'))) {
    const ls = cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    fs.writeFileSync(path.join(dir, f), ls.map(({ stuck_items, ...l }) => line(l)).join(''));
  }
  assert.deepEqual(P.members(q1.id), []);
  assert.equal(P.digests().find((q) => q.id === q1.id).status, 'answered');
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
