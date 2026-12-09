// Detail questions (ask --detail), PR #961 round 24 (finals AS and AT): the question's own ticket carries the
// recommendation it was built with, however late it is named (AS2); a pick handed on to a replacement is carried,
// not told (AS3); what work carries is what its worker was last told (AS4); a "nothing changed" after work shipped
// an option they dropped needs evidence (AS5); and a new answer from a thread turn reads clean in metrics (AT F1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { multiFixture } from './lib/kit.mjs';
import { MIN, ready } from './lib/detail-round11.mjs';
import { TM, asked } from './lib/detail-round15.mjs';
import { seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 24 (AS2): the own ticket named late for a remark still carries the recommendation', () => {
  const F = seenIn(multiFixture('detail-round24-own', { home: true }));
  try {
    const { k } = asked(F, 0);
    const { owner, sup, outcome } = k;
    const stale = (q) => outcome(q).stale.map((x) => `${x.name} ${x.pick}`);
    // the own ticket merged five minutes on (a merge less than a minute after it was named doesn't count)
    const mergeLater = (t) => { const iso = new Date(Date.now() + 5 * MIN).toISOString(); const r = F.runIn(F.old, ['merge', t], { DEVTEAM_ROLE: 'supervisor' }, { GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso }); assert.equal(r.status, 0, r.err); };
    // Store shipped in a follow-up; then a remark named into the question's own ticket, which was built with Save
    const storeThenRemark = (T, FU, tell) => {
      ready(F, T);
      const q = k.saveStore(T);
      owner(['answer', q, '--choice', 'Store']);
      ready(F, FU);
      sup(['detail', q, '--follow-up', FU]);
      sup(['merge', FU]);
      k.settled(q, 'Store shipped');
      owner(['answer', q, 'and make it bold']);
      sup(['send', T, tell]);
      sup(['detail', q, '--applied-in', T]);
      return q;
    };
    const q = storeThenRemark('console-91-own', 'console-92-fu', 'the owner wants it bold');
    assert.deepEqual(stale(q), ['console-91-own Save'], 'named for the remark, it still carries Save');
    assert.equal(k.fu(q)?.severity, 'medium', 'stale work: a finding');
    mergeLater('console-91-own');
    k.owed(q, 'it merged with Save after Store had shipped');
    assert.match(sup(['detail', q]), /console-91-own merged after an answer was settled/);
    assert.match(sup(['detail', q]), /owed w-\S+: "Store"/);

    // the control: its worker told Store with the remark, it carries Store, and its merge reopens nothing
    const c = storeThenRemark('console-93-own', 'console-94-fu', 'the owner picked Store; also make it bold');
    assert.deepEqual(stale(c), [], 'told Store: it carries Store');
    mergeLater('console-93-own');
    k.settled(c, 'it merged with Store');

    // dated from the ask, not its late naming: their pick is Save (what it was built with), words closed with nothing
    // changed, then a later remark named into it; its merge reopens the close, as work named before the close does
    ready(F, 'console-90-own');
    const d = k.saveStore('console-90-own');
    owner(['answer', d, '--choice', 'Save']);
    owner(['answer', d, 'and keep it bold']);
    sup(['detail', d, '--no-change', '--reason', 'it is bold already']);
    owner(['answer', d, 'and italic']);
    sup(['send', 'console-90-own', 'the owner wants it italic too']);
    sup(['detail', d, '--applied-in', 'console-90-own']);
    mergeLater('console-90-own');
    assert.equal(outcome(d).state, 'follow-up', 'the close is owed again');
    assert.match(sup(['detail', d]), /owed w-\S+: "and keep it bold"/);
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 24 (AS3, AS4): a handed-on pick still needs a tell; work carries what its worker was last told', () => {
  const F = seenIn(multiFixture('detail-round24-told', { home: true }));
  try {
    const { k, qs: [qH, qT, qA, qL] } = asked(F, 4);
    const { owner, sup, dq, refused, outcome } = k;
    const stale = (q) => outcome(q).stale.map((x) => `${x.name} ${x.pick}`);
    const name = (q, t) => { ready(F, t); return sup(['detail', q, '--follow-up', t]).trim(); };

    // AS3: Store named in a ticket that is then replaced: the replacement carries Store, but its worker was never told
    owner(['answer', qH, '--choice', 'Store']);
    name(qH, 'console-95-a');
    ready(F, 'console-96-b');
    sup(['ticket', 'set', 'console-95-a', '--json', JSON.stringify({ superseded_by: 'console-96-b' })]);
    assert.equal(outcome(qH).state, 'lost', 'the Store pick is owed again: its work was replaced');
    refused(dq(qH, ['--follow-up', 'console-96-b']), /console-96-b took "Store" over from console-95-a, which its own worker was never told.*tell its worker the owner's answer first \(send console-96-b/, 'a replacement never told');
    sup(['send', 'console-96-b', 'please build the button as the owner asked on the question']);
    sup(['detail', qH, '--follow-up', 'console-96-b']);
    sup(['merge', 'console-96-b']);
    k.settled(qH, 'told, named and merged');

    // AS4: Store, then Save (told, never recorded), then Store again: it carries Save, so it needs telling again
    owner(['answer', qT, '--choice', 'Store']);
    name(qT, 'console-97-t');
    owner(['answer', qT, '--choice', 'Save']);
    sup(['send', 'console-97-t', 'the owner now wants Save']);
    assert.deepEqual(stale(qT), [], 'told Save, it carries their pick');
    owner(['answer', qT, '--choice', 'Store']);
    assert.deepEqual(stale(qT), ['console-97-t Save'], 'last told Save: stale');
    assert.equal(k.fu(qT)?.severity, 'medium');
    refused(dq(qT, ['--follow-up', 'console-97-t']), /was named for an earlier answer.*tell its worker the owner's answer first \(send console-97-t/, 'named for Store, it was last told Save');
    sup(['send', 'console-97-t', 'back to Store, sorry']);
    assert.deepEqual(stale(qT), [], 'told Store again');
    sup(['detail', qT, '--follow-up', 'console-97-t']);
    sup(['merge', 'console-97-t']);
    k.settled(qT, 'told Store, named and merged');

    // work named after Store's act settled it, for a remark, then told Save: its merge reopens Store
    owner(['answer', qL, '--choice', 'Store']);
    name(qL, 'console-87-l1');
    sup(['merge', 'console-87-l1']);
    k.settled(qL, 'Store shipped');
    owner(['answer', qL, 'thanks, and blue']);
    name(qL, 'console-86-l2');
    // merged in the second it was told: a merge's time is whole seconds, so it reads as just before the message, and the
    // message still counts (CI at 35f5d8b02 ran these in one second and read the work as never told). The merge is
    // dated to the start of the message's own second, which its id carries (m-<yyyymmdd>-<hhmmss><ms>)
    const sent = sup(['send', 'console-86-l2', 'build it with Save']);
    const [, d8, t6] = sent.match(/m-(\d{8})-(\d{6})\d{3}/) ?? [];
    assert.ok(d8, `send prints the message id: ${sent}`);
    const sec = `${d8.slice(0, 4)}-${d8.slice(4, 6)}-${d8.slice(6)}T${t6.slice(0, 2)}:${t6.slice(2, 4)}:${t6.slice(4)}.000Z`;
    assert.deepEqual(stale(qL), ['console-86-l2 Save'], 'told a dropped option: stale');
    { const r = F.runIn(F.old, ['merge', 'console-86-l2'], { DEVTEAM_ROLE: 'supervisor' }, { GIT_COMMITTER_DATE: sec, GIT_AUTHOR_DATE: sec }); assert.equal(r.status, 0, r.err); }
    k.owed(qL, 'named after Store shipped, told Save, merged');
    assert.match(sup(['detail', qL]), /owed w-\S+: "Store"/);

    // a tell that names two options leaves what it carries unsure: not their pick, so its merge reopens the answer
    // an act settled before it (here: a close)
    owner(['answer', qA, '--choice', 'Store']);
    name(qA, 'console-98-a');
    owner(['answer', qA, '--choice', 'Save']);
    sup(['send', 'console-98-a', 'the owner went from Store to Save']);
    sup(['detail', qA, '--no-change', '--reason', 'the shipped button says Save']);
    sup(['merge', 'console-98-a']);
    k.owed(qA, 'an unsure tell: its merge reopens the close');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 24 (AS5): after work shipped an option they dropped, "nothing changed" needs evidence or their reading', () => {
  const F = seenIn(multiFixture('detail-round24-shipped', { home: true }));
  try {
    const { k, qs: [qE, qP] } = asked(F, 2);
    const { owner, sup, dq, refused, outcome } = k;
    const storeShipsAfterSave = (q, t) => {
      owner(['answer', q, '--choice', 'Store']);
      ready(F, t);
      sup(['detail', q, '--follow-up', t]);
      owner(['answer', q, '--choice', 'Save']);
      sup(['merge', t]);
      assert.deepEqual(outcome(q).stale_merged.map((x) => x.name), [t]);
    };
    const REFUSED = (t) => new RegExp(`${t} merged with "Store" after the owner picked "Save", so what shipped is "Store".*--proposes "Store".*--evidence`);
    storeShipsAfterSave(qE, 'console-99-e');
    refused(dq(qE, ['--no-change', '--reason', 'leave it']), REFUSED('console-99-e'), 'no evidence');
    refused(dq(qE, ['--no-change', '--reason', 'it says Save', '--evidence', TM]), REFUSED('console-99-e'), 'evidence that merged before it');
    // work that put Save back, merged after it: the close stands, and the card says Save is there again
    ready(F, 'console-89-back');
    sup(['merge', 'console-89-back']);
    sup(['detail', qE, '--no-change', '--reason', 'console-89-back put Save back', '--evidence', 'console-89-back']);
    k.settled(qE, 'closed with evidence');
    const o = outcome(qE);
    assert.deepEqual([o.stale_merged, o.undone.map((x) => x.name)], [[], ['console-99-e']], 'shipped what they dropped, since undone');

    // their words say to keep what shipped: the supervisor's reading, then their Confirm, and it is true
    storeShipsAfterSave(qP, 'console-88-p');
    owner(['answer', qP, 'leave it as it shipped']);
    refused(dq(qP, ['--no-change', '--reason', 'they say leave it']), REFUSED('console-88-p'), 'words alone');
    sup(['detail', qP, '--proposes', 'Store']);
    owner(['answer', qP, '--choice', 'Store']);
    assert.deepEqual(outcome(qP).stale_merged, [], 'their pick is what shipped');
    sup(['detail', qP, '--no-change', '--reason', 'console-88-p shipped Store']);
    k.settled(qP, 'their pick shipped');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 24 (AT F1): a new answer recorded from a thread turn reads clean in metrics; a second over the same words does not', () => {
  const F = seenIn(multiFixture('detail-round24-turn', { home: true }));
  try {
    const { k, qs: [q] } = asked(F, 1);
    const { owner, sup } = k;
    const unbound = () => k.findings().filter((f) => f.kind === 'thread-answer-unbound' && f.subject === q);
    owner(['answer', q, '--choice', 'Save']);
    const T = k.thread(q, 'The save button');
    const u = k.say(T, 'Store, I think');
    sup(['answer', q, 'Store', '--from-turn', u]);
    assert.deepEqual(unbound(), [], 'a valid new answer from a thread');
    // the same words recorded again, by hand (the kit refuses it): metrics names the overlap
    const dir = path.join(F.old, 'docs/devteam/run/log');
    const file = fs.readdirSync(dir).find((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').some((l) => l.includes(`"turn":"${u}"`) && l.includes('"corrected"')));
    const line = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').split('\n').find((l) => l.includes(`"turn":"${u}"`) && l.includes('"corrected"')));
    fs.appendFileSync(path.join(dir, file), `${JSON.stringify({ ...line, at: new Date(Date.parse(line.at) + 1000).toISOString() })}\n`);
    const f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`overlaps words of the turn that already bound ${q}`));
  } finally { F.done(); }
});
