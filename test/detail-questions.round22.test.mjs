// Detail questions (ask --detail), PR #961 round 22 (finals AO and AP): stale work named again for a later remark
// keeps the pick it carries and the date it was first named, so it stays a finding and its merge reopens what was
// settled after it; and a merge less than a second before a settling act counts as after it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, multiFixture } from './lib/kit.mjs';
import { ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 22 (AO1): stale work named again for a remark still carries the dropped pick, and its merge reopens', () => {
  const F = seenIn(multiFixture('detail-round22-rename', { home: true }));
  try {
    const { k, qs: [qAo, qAp] } = asked(F, 2);
    const { owner, sup } = k;
    const name = (q, t) => { ready(F, t); return sup(['detail', q, '--follow-up', t]).trim(); };
    // named again, as detail advises: its worker told first
    const again = (q, t) => { sup(['send', t, 'the owner added a remark: see the question']); return sup(['detail', q, '--follow-up', t]).trim(); };
    const logged = (a) => json(F.okIn(F.old, ['log', '--id', a, '--json']))[0];
    const staleMedium = (q, t, what) => {
      const f = k.fu(q);
      assert.equal(f?.severity, 'medium', `${what}: still a finding`);
      assert.match(f.detail, new RegExp(`${t} is still on its way with "Store", which they dropped`), what);
    };
    const saveOwed = (q, what) => {
      k.owed(q, what);
      assert.match(sup(['detail', q]), /owed w-\S+: "Save"\n/, `${what}: Save, their pick now, is owed`);
    };

    // AO's probe: Store in 70; Save closed with nothing changed; "thanks!" given to 70 too; then 70 merges
    owner(['answer', qAo, '--choice', 'Store']);
    name(qAo, 'console-70-store');
    owner(['answer', qAo, '--choice', 'Save']);
    sup(['detail', qAo, '--no-change', '--reason', 'it still says Save']);
    staleMedium(qAo, 'console-70-store', 'settled, 70 stale');
    owner(['answer', qAo, 'thanks!']);
    assert.equal(logged(again(qAo, 'console-70-store')).detail.pick, undefined, 'named for words only');
    staleMedium(qAo, 'console-70-store', 'named again for the thanks');
    assert.match(sup(['detail', qAo]), /console-70-store is still on its way with "Store", which they dropped/);
    sup(['merge', 'console-70-store']);
    saveOwed(qAo, '70 merged with Store');

    // AP's probe: Store in 71, taken over by Save's 72, which merges; "also blue" given to 71; then 71 merges
    owner(['answer', qAp, '--choice', 'Store']);
    name(qAp, 'console-71-store');
    owner(['answer', qAp, '--choice', 'Save']);
    name(qAp, 'console-72-save');
    sup(['merge', 'console-72-save']);
    staleMedium(qAp, 'console-71-store', 'settled, 71 stale');
    owner(['answer', qAp, 'also blue']);
    assert.match(sup(['detail', qAp]), /\(work you name covers all of them: w-\S+ "also blue"\)/, 'only blue is owed');
    again(qAp, 'console-71-store');
    staleMedium(qAp, 'console-71-store', 'named again for blue');
    sup(['merge', 'console-71-store']);
    saveOwed(qAp, '71 merged with Store over Save');
    sup(['validate']);
  } finally { F.done(); }
});

test('detail questions, round 22 (AP minor): a merge less than a second before a settling act counts as after it', () => {
  const F = seenIn(multiFixture('detail-round22-second', { home: true }));
  try {
    const { k, qs: [q] } = asked(F, 1);
    const { owner, sup, outcome } = k;
    owner(['answer', q, '--choice', 'Store']);
    ready(F, 'console-73-store');
    sup(['detail', q, '--follow-up', 'console-73-store']);
    owner(['answer', q, '--choice', 'Save']);
    sup(['merge', 'console-73-store']);
    F.g(['fetch', '-q', 'origin'], F.console);
    // its merge time is the merge commit's, in whole seconds
    const merged = Number(F.g(['log', '-1', '--format=%ct', 'origin/trunk'], F.console)) * 1000;
    const ids = owedIds(sup(['detail', q]));
    assert.ok(ids.length > 0);
    // a nothing-changed dated half a second after that second began: it can't be told from one before the merge
    const at = new Date(merged + 500).toISOString();
    const stamp = `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
    const dir = path.join(F.old, 'docs/devteam/run/log');
    const sl = path.join(dir, fs.readdirSync(dir).filter((x) => /^supervisor.*\.jsonl$/.test(x)).sort().pop());
    fs.appendFileSync(sl, line({ type: 'act', op: 'new', id: `a-${stamp}-supervisor`, class: 'carry-answer', what: 'nothing changed', refs: [q], reversible: true, detail: { q, answers: ids, reading: 'no-change', why: 'it says Save' }, created_at: at, created_by: 'supervisor', by: 'supervisor', at }));
    assert.equal(outcome(q).state, 'follow-up', 'owed again: the merge may have come after it');
    // one a second or more after the merge's second stands
    owner(['answer', q, 'thanks']);
    const ids2 = owedIds(sup(['detail', q]));
    // (round 24, AS5: after Store shipped over Save, a close names the work that put Save back, merged since)
    ready(F, 'console-74-back');
    sup(['merge', 'console-74-back']);
    sup(['detail', q, '--no-change', '--reason', 'they said thanks; console-74-back put Save back', '--evidence', 'console-74-back']);
    assert.equal(outcome(q).state, 'logged', `a close made later stands (${ids2.length} owed before it)`);
  } finally { F.done(); }
});
