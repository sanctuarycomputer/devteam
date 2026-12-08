// Detail questions (ask --detail), PR #961 round 21 (finals AM and AN): every settling act is checked against
// later merges of stale work, work for a remark never takes a pick from work that carries the pick now, a
// settled question with stale work on its way has a finding, a no-change closes words given under a pick the
// owner moved off, and a done-elsewhere question's 24 h count from the close.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { json, multiFixture } from './lib/kit.mjs';
import { DAY, HOUR, ready } from './lib/detail-round11.mjs';
import { asked } from './lib/detail-round15.mjs';
import { mergeAct } from './lib/done-elsewhere.mjs';
import { owedIds, seenIn } from './lib/detail-seen.mjs';

test('detail questions, round 21 (AM1, AM2): stale work merging after a later act reopens every answer it settled, the pick now too', () => {
  const F = seenIn(multiFixture('detail-round21-stale', { home: true }));
  try {
    const { k, qs: [qAm, qBlue, qBold] } = asked(F, 3);
    const { owner, sup, outcome } = k;
    const name = (q, t) => { ready(F, t); return sup(['detail', q, '--follow-up', t]).trim(); };
    const logged = (a) => json(F.okIn(F.old, ['log', '--id', a, '--json']))[0];

    // AM1: Store in F; Save in H, which takes Store over and merges
    owner(['answer', qAm, '--choice', 'Store']);
    name(qAm, 'console-60-store');
    owner(['answer', qAm, '--choice', 'Save']);
    assert.match(sup(['detail', qAm]), /\(work you name covers all of them: w-\S+ "Store", w-\S+ "Save"\)/);
    name(qAm, 'console-61-save');
    sup(['merge', 'console-61-save']);
    assert.equal(outcome(qAm).state, 'logged');
    // AM2: settled, but F is still on its way with the Store they dropped: a finding says so
    const stale = k.fu(qAm);
    assert.equal(stale?.severity, 'medium', 'stale work on its way is a finding');
    assert.match(stale.detail, /console-60-store is still on its way with "Store", which they dropped/);
    // "thanks!", closed and OK'd; then F merges with Store after all that
    owner(['answer', qAm, 'thanks!']);
    owner(['correct', sup(['detail', qAm, '--no-change', '--reason', 'they said thanks']).trim(), '--ok']);
    sup(['merge', 'console-60-store']);
    k.owed(qAm, 'Store merged over Save');
    const shown = sup(['detail', qAm]);
    assert.match(shown, /console-60-store merged after an answer was settled/);
    assert.equal(owedIds(shown).length, 3, 'Store, Save and the thanks are owed again');
    assert.match(shown, /owed w-\S+: "Save"\n/, 'Save, their pick now, is owed');
    assert.match(shown, /\(work you name covers all of them: w-\S+ "Store", w-\S+ "Save", w-\S+ "thanks!"\)/, 'and detail can name it');
    assert.deepEqual(outcome(qAm).closed, [], 'the close is not on their page as standing');
    k.ship(qAm, 'console-62-save-again');
    k.settled(qAm, 'Save put back');

    // the blue ticket takes nothing from Save's, and isn't recorded as carrying Save
    owner(['answer', qBlue, '--choice', 'Store']);
    name(qBlue, 'console-63-store');
    owner(['answer', qBlue, '--choice', 'Save']);
    assert.equal(logged(name(qBlue, 'console-64-save')).detail.pick, 'Save');
    owner(['answer', qBlue, 'also blue']);
    assert.match(sup(['detail', qBlue]), /\(work you name covers only: w-\S+ "also blue"\)/);
    const blue = logged(name(qBlue, 'console-65-blue'));
    assert.equal(blue.detail.answers.length, 1);
    assert.equal(blue.detail.pick, undefined, 'its worker was given no pick');
    sup(['merge', 'console-65-blue']);
    assert.equal(outcome(qBlue).state, 'pending', 'Store and Save stay with Save\'s ticket');

    // AN F2: words given under a pick the owner has moved off, their work still on its way: a no-change closes
    // them, while work named would not take them
    owner(['answer', qBold, '--choice', 'Store']);
    owner(['answer', qBold, 'and bold']);
    name(qBold, 'console-66-bold');
    owner(['answer', qBold, '--choice', 'Save']);
    const d = sup(['detail', qBold]);
    assert.match(d, /\(work you name covers only: w-\S+ "Store", w-\S+ "Save"\)/);
    assert.match(d, /\(closes all of them: w-\S+ "Store", w-\S+ "and bold", w-\S+ "Save";/);
    sup(['detail', qBold, '--no-change', '--reason', 'it still says Save, not bold']);
    assert.deepEqual(outcome(qBold).closed.map((c) => c.answers), [['Store', 'and bold', 'Save']]);
    assert.equal(outcome(qBold).state, 'logged');
  } finally { F.done(); }
});

test('detail questions, round 21 (AN F1): a done-elsewhere question stays in the Inbox until 24 h after the close, not after its evidence landed', () => {
  const F = seenIn(multiFixture('detail-round21-elsewhere', { home: true }));
  try {
    const { k } = asked(F, 0);
    const T = 'console-67-own';
    ready(F, T);
    const q = k.saveStore(T);
    // the evidence: a chore's merge onto the console's trunk, as the kit lands one, dated three days ago
    const iso = new Date(Date.now() - 3 * DAY).toISOString();
    const old = { ...process.env, GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso };
    const w = path.join(F.base, 'land-old');
    const git = (args) => execFileSync('git', args, { cwd: w, env: old, encoding: 'utf8' }).trim();
    F.g(['fetch', '-q', 'origin'], F.console);
    F.g(['worktree', 'add', '-q', '-b', 'chore-land-old', w, 'origin/trunk'], F.console);
    fs.writeFileSync(path.join(w, 'landed-old.txt'), 'x\n');
    git(['add', '-A']);
    git(['commit', '-qm', 'the work, landed elsewhere']);
    const head = git(['rev-parse', 'HEAD']);
    git(['checkout', '-q', '--detach', 'origin/trunk']);
    git(['merge', '-q', '--no-ff', '-m', `the work, landed elsewhere\n\nMerged chore-land-old at ${head}`, 'chore-land-old']);
    git(['push', '-q', 'origin', 'HEAD:trunk']);
    mergeAct(F.old, 'chore-land-old', head, { at: new Date(iso) });
    F.g(['fetch', '-q', 'origin'], F.console);
    // closed 12 h after it was asked: the question's own 24 h then run from the close, not from the ask or the evidence
    k.okAt(12 * HOUR, ['ticket', 'done-elsewhere', T, '--commit', F.g(['rev-parse', 'origin/trunk'], F.console), '--reason', 'a chore did its work']);
    const landed = Date.parse(((t) => t?.done_elsewhere ?? (t?.updates ?? []).findLast((u) => u.done_elsewhere)?.done_elsewhere)(json(F.okIn(F.old, ['log', '--id', T, '--json']))[0])?.landed_at ?? '');
    assert.ok(landed < Date.now() - 2 * DAY, `its evidence landed days before the close (${new Date(landed).toISOString()})`);
    const closed = (ms) => k.dataAt(ms).ooda.answered.find((x) => x.id === q)?.detail_closed ?? null;
    assert.equal(closed(30 * HOUR), null, 'still in the Inbox 18 h after the close (30 h after it was asked)');
    assert.equal(closed(37 * HOUR)?.from, 'merged', 'gone 25 h after the close');
  } finally { F.done(); }
});
