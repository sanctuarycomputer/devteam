// The idle question (kit-177; designs/recurring-checks-and-chores-under-upkeep.md, "The idle question").
// A chore with no progress for chore_idle_days gets the move "Ask the owner: land, keep or drop" (row
// C2b); chore ask writes one chore-idle question with the default "Drop it"; a "Drop it" is the
// supervisor's to carry out (row C1b), the PR closed first, through chore drop --approved, and approves
// that one drop and nothing else. This file: row C2b; chore-idle.ask.test.mjs: the wait and the
// question; chore-idle.drop.test.mjs: carrying it out; chore-idle.approves.test.mjs: what it approves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { kit, write } from './lib/kit.mjs';
import { ASK, D, H, chores, near } from './fixtures/chore-idle/lib.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('kit-177: row C2b, when it matches and each case it leaves out', async (t) => {
  const C = chores('cidle-row');
  C.set({ chore_idle_open: 50 });

  await t.test('B1: idle past 3 days, with and without a PR and with no record: the supervisor is to ask, since the wait ran out; 2 days is not idle', () => {
    C.branch('nopr', 3.1);
    C.branch('withpr', 4);
    C.pr('withpr', 4);
    C.branch('fresh', 2);
    C.tick();
    const ms = C.moves();
    const m = C.one('nopr', ms);
    assert.deepEqual([m.move, m.words, m.holder, m.command, m.flag, m.rung], ['ask-idle', ASK, 'supervisor', 'chore ask nopr', 'owed', 1], 'owed after the hour, with no PR');
    near(m.since, 0.1, 'since the wait ran out');
    assert.equal(C.one('withpr', ms).move, 'ask-idle');
    assert.equal(C.one('fresh', ms).move, 'open-pr');
    C.no(['chore', 'ask', 'fresh'], /not idle long enough/);
  });

  await t.test('B2: a new PR on an old commit is progress', () => {
    C.branch('newpr', 9);
    C.pr('newpr', 1);
    C.tick();
    assert.equal(C.one('newpr').move, 'merge-chore');
  });

  await t.test('B3: never the record, the jobs\' chore or a job\'s own chore', () => {
    for (const s of ['fleet-handoff', 'secret-1', 'recurring', 'recurring-ci-main-20261201']) C.branch(s, 9);
    C.branch('recurring-notes', 9);
    C.tick();
    const ms = C.moves();
    for (const s of ['fleet-handoff', 'secret-1', 'recurring', 'recurring-ci-main-20261201']) {
      assert.equal(C.one(s, ms).move, 'open-pr', s);
      C.no(['chore', 'ask', s], /never asked about/);
    }
    assert.equal(C.one('recurring-notes', ms).move, 'ask-idle', 'a chore only named like one');
  });

  await t.test('B4: an open message naming it: left out, and C2b\'s covered_by is C4\'s', () => {
    C.branch('told', 9);
    C.tick();
    assert.deepEqual(C.one('told').covered_by, [{ kind: 'untracked-work', subject: 'branch:chore-told' }]); // kit-178: no chore-start names it
    const M = C.hand({ type: 'message', from: 'kit-1-x', to: 'supervisor', kind: 'blocked', text: 'please land chore-told' }, 2 * H, 'kit-1-x');
    const m = C.one('told');
    assert.deepEqual([m.move, m.covered_by], ['open-pr', [{ kind: 'unanswered-message', subject: M }, { kind: 'untracked-work', subject: 'branch:chore-told' }]]);
    C.no(['chore', 'ask', 'told'], /already named by unanswered-message/);
  });

  await t.test('B5: an answered review pinned to it, its result not on main: left out; declined, or its result on main: asked, covered_by kept', () => {
    const review = (slug, more) => {
      C.branch(slug, 9);
      const id = C.hand({ type: 'question', kind: 'review', question: 'Which rows?', review: { ref: `chore-${slug}`, commit: 'a'.repeat(40), page: { path: 'p.html', sha256: 'b'.repeat(64) } } }, 8 * D);
      C.hand({ type: 'question', op: 'set', id, answer: 'reviewed', ...more }, 7 * D, 'owner');
      return id;
    };
    review('reviewed', { result: { path: 'r.json', sha256: 'c'.repeat(64), decided: 1, undecided: 0 } });
    const no = review('declined', { declined: true });
    // a third whose result is on main, at the path its PR would have put it
    const text = '{"v":1}\n';
    const on = review('landed', { result: { path: 'r.json', sha256: createHash('sha256').update(text).digest('hex'), decided: 1, undecided: 0 } });
    const dir = path.join(C.F.base, 'on-main');
    C.g(['fetch', '-q', 'origin'], C.old);
    C.g(['worktree', 'add', '-q', '--detach', dir, 'origin/main'], C.old);
    write(path.join(dir, `docs/devteam/project/questions/${on}/result.json`), text);
    C.g(['add', '-A'], dir);
    C.g(['commit', '-qm', 'the result'], dir);
    C.g(['push', '-q', 'origin', 'HEAD:main'], dir);
    C.g(['fetch', '-q', 'origin'], C.old);
    C.tick();
    const ms = C.moves();
    assert.equal(C.one('reviewed', ms).move, 'open-pr');
    assert.equal(C.one('landed', ms).move, 'ask-idle', 'its result is on main');
    const m = C.one('declined', ms);
    assert.deepEqual([m.move, m.covered_by], ['ask-idle', [{ kind: 'review-unlanded', subject: no }, { kind: 'untracked-work', subject: 'branch:chore-declined' }]], 'C2b carries C4\'s covered_by');
  });

  await t.test('B6: chore-settings while a setting the owner asked for is not on main', () => {
    C.branch('settings', 9);
    C.tick();
    assert.equal(C.one('settings').move, 'ask-idle', 'nothing asked for: asked about');
    C.hand({ type: 'act', class: 'owner-setting', key: 'max_active_tickets', value: 7, what: 'asked for max_active_tickets 7' }, H, 'owner');
    assert.equal(C.one('settings').move, 'open-pr');
    C.no(['chore', 'ask', 'settings'], /already named by owner-setting-unlanded/);
  });

  await t.test('B7: while Upkeep is held (C0), and once its thread is resolved (C2)', () => {
    C.branch('threaded', 9);
    const T = C.owner(['thread', 'new', '--title', 'Tidy', '--', 'Tidy, please']).match(/\bt-\d{8}-\d{9}-[a-z0-9-]+/)[0];
    C.ok(['chore', 'adopt', 'threaded', '--what', 'Tidy the docs', '--for', T]);
    C.tick();
    assert.equal(C.one('threaded').move, 'ask-idle', 'its thread is open');
    C.owner(['thread', 'resolve', T]);
    assert.equal(C.one('threaded').move, 'land-or-close');
    C.no(['chore', 'ask', 'threaded'], /its thread is resolved/);
    C.owner(['fleet', 'park', '--move', '--reason', 'a test move', '--owner']);
    assert.equal(C.one('nopr').move, 'held-with-upkeep');
    C.no(['chore', 'ask', 'nopr'], /held with Upkeep/);
  });
});

test('kit-177: the constitution has chore-idle at rung 2, ceiling 3, by the owner\'s answer', () => {
  const s = cliRead(fs.readFileSync, fs, path.join(kit, 'governance/constitution.md'), 'utf8');
  const c = JSON.parse(s.match(/```json devteam\s*\n([\s\S]*?)\n```/)[1]).classes['chore-idle'];
  assert.deepEqual([c?.start, c?.ceiling], [2, 3]);
  assert.ok(s.split('\n').some((l) => l.includes('`chore-idle`') && l.includes('q-20261117-161851911-supervisor')), 'a line cites the question');
});
