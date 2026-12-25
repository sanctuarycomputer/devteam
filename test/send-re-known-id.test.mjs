// send --re names the message it answers by its whole id (report 2026-11-30 §2, "False opens"): a
// reply citing an id that names no message closed nothing, so the message it meant stayed open as
// unanswered. A unique prefix of one message's id is taken as that id; an id that starts several, or
// none, is refused, naming the candidates or the nearest.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fleetFixture, json } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const W = (t) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: t });
const F = fleetFixture('send-re');
after(() => F.done());
const first = (s) => s.split('\n')[0].trim();
const open = () => json(F.ok(F.old, ['messages', '--open', '--to', 'supervisor', '--json'], SUP)).map((m) => m.id);

test('send --re: a unique prefix resolves to its message and closes it; an unknown or ambiguous id is refused', () => {
  const a = first(F.ok(F.old, ['send', 'supervisor', 'which table?', '--kind', 'blocked'], W('demo-1-a')));
  const b = first(F.ok(F.old, ['send', 'supervisor', 'which column?', '--kind', 'blocked'], W('demo-2-b')));
  assert.match(a, /^m-\d{8}-\d{9}-demo-1-a$/);
  assert.deepEqual(open().sort(), [a, b].sort());

  // an id that names no message: refused, nothing logged, the nearest named
  const gone = `${a.slice(0, 11)}999999999-nobody`;
  const r1 = F.run(F.old, ['send', 'demo-1-a', 'the new one', '--kind', 'ruling', '--re', gone], SUP);
  assert.notEqual(r1.status, 0);
  assert.match(r1.err, /names no logged message, so the reply would close nothing; nearest: /);
  assert.ok(r1.err.includes(a) && r1.err.includes(b), r1.err);
  assert.equal(json(F.ok(F.old, ['messages', '--to', 'demo-1-a', '--json'], SUP)).length, 0);

  // a prefix two ids start: refused, both listed
  let n = 0;
  while (a[n] === b[n]) n++;
  const r2 = F.run(F.old, ['send', 'demo-1-a', 'the new one', '--kind', 'ruling', '--re', a.slice(0, n)], SUP);
  assert.notEqual(r2.status, 0);
  assert.match(r2.err, /starts 2 message ids: .*Give the whole id/);
  assert.ok(r2.err.includes(a) && r2.err.includes(b), r2.err);

  // the id without its writer suffix, as a supervisor cut it short: taken as a's, said, and a closes
  const short = a.replace(/-demo-1-a$/, '');
  const r3 = F.run(F.old, ['send', 'demo-1-a', 'the new one', '--kind', 'ruling', '--re', short], SUP);
  assert.equal(r3.status, 0, r3.err);
  assert.ok(r3.err.includes(`--re ${short} is short for ${a}`), r3.err);
  const reply = json(F.ok(F.old, ['messages', '--to', 'demo-1-a', '--json'], SUP));
  assert.equal(reply.length, 1);
  assert.equal(reply[0].re, a);
  assert.deepEqual(open(), [b]);

  // the whole id still goes through as before
  assert.equal(F.run(F.old, ['send', 'demo-2-b', 'the old one', '--kind', 'ruling', '--re', b], SUP).status, 0);
  assert.deepEqual(open(), []);
});
