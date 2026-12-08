// Detail questions (ask --detail), PR #961 round 18: work named for a later answer leaves an earlier one with its
// own work, and an act records the owner's pick only when it covers a pick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, multiFixture } from './lib/kit.mjs';
import { DAY, HOUR, SUP, ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 18: Store in one ticket, "also blue" in another; neither carries the other\'s answer', () => {
  const F = seenIn(multiFixture('detail-round18-work', { home: true }));
  try {
    const { k, qs: [qBlue, qBack, qWrong, qLay, qElse, qSave, qHand, qOld, qWait] } = asked(F, 9);
    const { owner, sup, dq, refused, outcome } = k;
    const name = (q, t) => { ready(F, t); sup(['detail', q, '--follow-up', t]); };
    const both = (q, slug, g) => {
      owner(['answer', q, '--choice', 'Store']);
      sup(['chore', 'start', slug, '--for', q]);
      sup(['detail', q, '--chore', slug]);
      owner(['answer', q, 'also blue']);
      assert.match(sup(['detail', q]), /\(work you name covers only: w-\S+ "also blue"\)/);
      name(q, g);
    };
    const drop = (slug) => sup(['chore', 'drop', slug, '--reason', 'not now']);

    // Store's work dropped: Store alone is owed, and blue's ticket can't take it until its worker is told
    both(qBlue, 'store-e', 'console-80-blue');
    drop('store-e');
    assert.equal(outcome(qBlue).state, 'lost');
    assert.match(sup(['detail', qBlue]), /owed w-\S+: "Store"\n {2}owed w-\S+: "also blue"; console-80-blue is on its way with it\n/);
    refused(dq(qBlue, ['--follow-up', 'console-80-blue']), /tell its worker the owner's answer first/, 'never told of Store');
    sup(['merge', 'console-80-blue']);
    assert.equal(outcome(qBlue).state, 'lost', 'blue merged, Store is still owed');
    assert.equal(owedIds(sup(['detail', qBlue])).length, 1);
    assert.equal(k.fu(qBlue, k.findingsAt(4 * DAY + HOUR))?.severity, 'high');

    // back to Save: the blue ticket is not said to carry, or to have shipped, Store
    both(qBack, 'store-f', 'console-81-blue');
    owner(['answer', qBack, '--choice', 'Save']);
    assert.deepEqual(outcome(qBack).stale.map((x) => x.name), ['chore-store-f']);
    drop('store-f');
    sup(['merge', 'console-81-blue']);
    assert.deepEqual(outcome(qBack).stale_merged, []);

    // all of them on their way: naming other work moves them all, so a wrong ticket can be corrected
    both(qWrong, 'store-g', 'console-82-wrong');
    assert.match(sup(['detail', qWrong]), /\(work you name covers all of them: w-\S+ "Store", w-\S+ "also blue"\)/);
    name(qWrong, 'console-83-right');
    drop('store-g');
    sup(['merge', 'console-83-right']);
    k.settled(qWrong, 'both in the right one');

    // words on top of a pick that landed: settled by their own work; a second remark's work that merges first
    // is owed again when the first one's lands, and the supervisor is told why
    owner(['answer', qLay, '--choice', 'Store']);
    k.ship(qLay, 'console-84-store');
    owner(['answer', qLay, 'the blue one, but on Store\'s layout']);
    name(qLay, 'console-85-layout');
    owner(['answer', qLay, 'and bold']);
    name(qLay, 'console-86-bold');
    sup(['merge', 'console-86-bold']);
    assert.equal(outcome(qLay).state, 'pending');
    sup(['merge', 'console-85-layout']);
    k.owed(qLay, 'the layout landed after the bold');
    const why = /console-85-layout merged after an answer was settled, so what is there may have changed/;
    assert.match(sup(['detail', qLay]), why);
    assert.match(k.fu(qLay).detail, why);
    assert.equal(owedIds(sup(['detail', qLay])).length, 1);
    sup(['detail', qLay, '--no-change', '--reason', 'it is blue, bold and on that layout']);
    k.settled(qLay, 'looked at');
    owner(['answer', qLay, 'the red one, but on Store\'s layout']);
    k.ship(qLay, 'console-87-red');
    k.settled(qLay, 'one remark, one ticket');

    // its follow-up closed done elsewhere, at a commit that landed since: landed, as a merge is
    owner(['answer', qElse, '--choice', 'Store']);
    name(qElse, 'console-88-store');
    ready(F, 'console-89-other');
    sup(['merge', 'console-89-other']);
    F.g(['fetch', '-q', 'origin'], F.console);
    assert.equal(outcome(qElse).state, 'pending');
    sup(['ticket', 'done-elsewhere', 'console-88-store', '--commit', F.g(['rev-parse', 'origin/trunk'], F.console), '--reason', 'console-89-other did its work']);
    k.settled(qElse, 'done elsewhere');

    // AK1: Store, blue in its own ticket, then Save: work for Save takes over Store, never blue
    both(qSave, 'store-h', 'console-90-blue');
    owner(['answer', qSave, '--choice', 'Save']);
    assert.match(sup(['detail', qSave]), /\(work you name covers only: w-\S+ "Store", w-\S+ "Save"\)/);
    name(qSave, 'console-92-save');
    drop('store-h');
    sup(['merge', 'console-92-save']);
    assert.equal(outcome(qSave).state, 'pending', 'blue is still on its way');
    // and the other way round: blue's own work dropped, blue alone is owed again
    sup(['ticket', 'set', 'console-90-blue', '--json', JSON.stringify({ superseded_by: 'console-92-save' })]);
    assert.equal(outcome(qSave).state, 'lost');
    assert.match(sup(['detail', qSave]), /owed w-\S+: "also blue"\n(?! {2}owed)/);

    // AL1: a matched act written by hand settles only a bare pick of the recommendation
    owner(['answer', qHand, 'make it louder']);
    const w = owedIds(sup(['detail', qHand]))[0];
    const dir = path.join(F.old, 'docs/devteam/run/log');
    const sl = path.join(dir, fs.readdirSync(dir).filter((x) => /^supervisor.*\.jsonl$/.test(x)).sort().pop());
    fs.appendFileSync(sl, line({ type: 'act', op: 'new', id: 'a-20261208-000000001-supervisor', class: 'carry-answer', what: 'by hand', refs: [qHand], reversible: true, detail: { q: qHand, answers: [w], reading: 'matched' }, created_at: new Date().toISOString(), created_by: 'supervisor', by: 'supervisor', at: new Date().toISOString() }));
    k.owed(qHand, 'words are not a bare pick');

    // AK minor: a reading waiting for the owner is not "nothing owed" as if settled
    owner(['answer', qWait, '--choice', 'Save']);
    owner(['answer', qWait, 'hmm, the other one']);
    sup(['detail', qWait, '--proposes', 'Store']);
    assert.match(sup(['detail', qWait]), /Waits for the owner's click[^\n]*\nNothing owed of yours: the reading above waits for the owner\./);

    // AL M5: a nothing-changed with no OK stays on the owner's page however many questions were answered since
    owner(['answer', qOld, 'thanks']);
    sup(['detail', qOld, '--no-change', '--reason', 'they said thanks']);
    const other = k.saveStore('console-02-merged');
    owner(['answer', other, '--choice', 'Save']);
    const files = fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'));
    const mine = files.flatMap((x) => fs.readFileSync(path.join(dir, x), 'utf8').split('\n').filter(Boolean).map((l) => [x, JSON.parse(l)])).filter(([, l]) => l.id === other);
    const at = Date.now() + 60000;
    // (an answer's question_hash covers the question's id, so a copy's answer carries none, as older lines don't)
    // the copies' ids have 99 for seconds, which no real id has, so none can be another question's (round 21, AN F3)
    for (let i = 0; i < 81; i++) for (const [x, { question_hash: _, ...l }] of mine) {
      const id = `${other.slice(0, -16)}99${String(i).padStart(3, '0')}-supervisor`;
      const t = new Date(at + i * 1000).toISOString();
      fs.appendFileSync(path.join(dir, x), line({ ...l, id, ...(l.at ? { at: t } : {}), ...(l.created_at ? { created_at: t } : {}), ...(l.answered_at ? { answered_at: t } : {}) }));
    }
    const d = json(F.okIn(F.old, ['dashboard-data']));
    assert.ok(d.ooda.answered.length > 81, `${d.ooda.answered.length} answered`);
    assert.equal(d.ooda.answered.findIndex((q) => q.id === qOld) >= 80, true, 'older than the 80 newest');
    assert.deepEqual(k.outcomeIn(d, qOld).closed.map((c) => c.why), ['they said thanks']);
    sup(['validate']);
  } finally { F.done(); }
});
