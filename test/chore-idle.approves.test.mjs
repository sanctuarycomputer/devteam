// The idle question (kit-177): what a chore-idle question approves, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { D, H, chores, near } from './fixtures/chore-idle/lib.mjs';

test('kit-177: what a chore-idle question approves, and nothing else', async (t) => {
  const C = chores('cidle-auth');
  C.set({ chore_idle_open: 50 });
  for (const s of ['a', 'b']) C.branch(s, 5);
  const yes = (blocks = 'chore-a', more) => { const Q = C.idleQ(blocks, 3 * D, more); C.answer(Q, 'Drop it', 2 * D); return Q; };

  await t.test('Z1: chore drop refuses another chore, and a Keep it, Land it, open or withdrawn question', () => {
    const Q = yes();
    C.no(['chore', 'drop', 'b', '--approved', Q], /asked about chore-a, not chore-b/);
    for (const w of ['Keep it', 'Land it']) {
      const K = C.idleQ('chore-a', 3 * D);
      C.answer(K, w, 2 * D);
      C.no(['chore', 'drop', 'a', '--approved', K], new RegExp(`answered "${w}", not "Drop it"`));
    }
    const O = C.idleQ('chore-a', 3 * D);
    C.no(['chore', 'drop', 'a', '--approved', O], /is not an answered question/);
    C.ok(['withdraw', O, '--reason', 'test']);
    C.no(['chore', 'drop', 'a', '--approved', O], /is not an answered question/);
    C.no(['chore', 'drop', 'a', '--approved', yes(['chore-a', 'chore-b'])], /not a question about one idle chore/);
    C.no(['chore', 'drop', 'a', '--approved', yes('chore-a', { kind: 'clarification' })], /not a question about one idle chore/);
    C.no(['chore', 'drop', 'a', '--approved', 'k-20261101-000000000-owner'], /names the idle question/);
  });

  await t.test('Z2: a default before its deadline, or with none on its line, approves no drop', () => {
    const early = C.idleQ('chore-a', D / 2);
    C.hand({ type: 'question', op: 'set', id: early, status: 'defaulted' }, D / 4);
    C.no(['chore', 'drop', 'a', '--approved', early], /before its deadline/);
    const bare = C.idleQ('chore-a', 3 * D, { deadline: undefined });
    C.hand({ type: 'question', op: 'set', id: bare, status: 'defaulted' }, D);
    C.no(['chore', 'drop', 'a', '--approved', bare], /no deadline/);
    const rungless = C.idleQ('chore-a', 3 * D, { why_asked: undefined });
    C.hand({ type: 'question', op: 'set', id: rungless, status: 'defaulted' }, D);
    C.no(['chore', 'drop', 'a', '--approved', rungless], /no rung it was asked on/);
  });

  await t.test('Z3: decide and act refuse it in every class, its own and chore-drop too', () => {
    const Q = yes();
    for (const verb of ['decide', 'act']) {
      for (const cls of ['chore-idle', 'new-feature', 'merge-chore', 'one-way-door']) C.no([verb, '--class', cls, '--approved', Q, '--refs', 'chore-a', '--', 'x'], /approves only dropping that chore/);
      C.no([verb, '--class', 'chore-drop', '--approved', Q, '--refs', 'chore-a', '--', 'x'], new RegExp(`carried out by chore drop a --approved ${Q}`));
    }
  });

  await t.test('Z6: merge and link refuse it, its own chore included', () => {
    const Q = yes();
    const L = C.idleQ('chore-b', 3 * D, { recommendation: 'Land it' });
    C.answer(L, 'Land it', 2 * D);
    write(path.join(C.old, 'docs/devteam/run/pr/chore-b.md'), '# chore-b: the work\n\nA chore.\n\n## One-way doors\n\nNone.\n');
    for (const q of [Q, L]) {
      C.no(['merge', '--chore', 'b', '--approved', q], /merge --approved: .* approves only dropping that chore/);
      C.no(['link', 'add', 'x', '--kind', 'repo', '--remote', 'o/x', '--title', 'X', '--approved', q], /link --approved: .* approves only dropping that chore/);
    }
    assert.equal(C.g(['ls-tree', '--name-only', 'origin/main', '--', 'b.md'], C.old), '', 'nothing landed');
  });

  await t.test('Z7: an applied default drops no commit made since it was asked; the owner\'s own answer does; only the last answer counts', () => {
    const Qs = {};
    for (const s of ['live', 'own']) {
      C.branch(s, 6);
      Qs[s] = C.idleQ(`chore-${s}`, 2 * D);
      const dir = path.join(C.F.base, `more-${s}`);
      C.g(['worktree', 'add', '-q', dir, `chore-${s}`], C.old);
      C.commit(dir, s, 0.5);
    }
    C.ok(['answer', Qs.live, '--defaulted']);
    C.answer(Qs.own, 'Drop it', H);
    // the same, its new commit idle past the wait since: asked about again
    C.branch('again', 9);
    const old = C.idleQ('chore-again', 7 * D);
    const dir = path.join(C.F.base, 'more-again');
    C.g(['worktree', 'add', '-q', dir, 'chore-again'], C.old);
    C.commit(dir, 'again', 5);
    C.hand({ type: 'question', op: 'set', id: old, status: 'defaulted' }, 2 * D);
    // the new commit only in the local branch, which diverged from origin's
    C.branch('div', 6);
    const div = C.idleQ('chore-div', 2 * D);
    const dd = path.join(C.F.base, 'more-div');
    C.g(['worktree', 'add', '-q', dd, 'chore-div'], C.old);
    C.g(['reset', '-q', '--hard', 'main'], dd);
    C.commit(dd, 'div', 0.2);
    C.ok(['answer', div, '--defaulted']);
    C.branch('two', 30);
    const first = C.idleQ('chore-two', 20 * D);
    C.answer(first, 'Drop it', 19 * D);
    C.answer(C.idleQ('chore-two', 10 * D), 'Keep it', 2 * D);
    C.tick();
    const ms = C.moves();
    assert.deepEqual(['live', 'own', 'two'].map((s) => C.one(s, ms).move), ['open-pr', 'apply-drop', 'open-pr']);
    assert.equal(C.one('div', ms).move, 'open-pr', 'diverged: new work in the local branch');
    near(C.one('div', ms).since, 0.2, 'diverged: since the local commit');
    C.no(['chore', 'drop', 'div', '--approved', div], /its default drops no new work/);
    near(C.one('live', ms).since, 0.5, 'since the new work, not the default');
    assert.equal(C.one('again', ms).move, 'ask-idle', 'idle since its new work: asked about again');
    near(C.one('again', ms).since, 2, 'its wait ran from the new work');
    C.ok(['chore', 'ask', 'again']);
    C.no(['chore', 'drop', 'live', '--approved', Qs.live], /its default drops no new work/);
    C.no(['chore', 'drop', 'two', '--approved', first], /only the last answer is carried out/);
    const r = C.run(['chore', 'drop', 'own', '--approved', Qs.own]);
    assert.deepEqual([r.status, /warning/.test(r.err)], [0, false], r.err);
  });

  await t.test('Z4: a decision line written by hand gets the same rule, read back by act --decision', () => {
    const sha = C.g(['rev-parse', 'chore-a'], C.old);
    const good = (Q, more = {}) => ({ type: 'decision', class: 'chore-drop', what: `dropped chore-a at ${sha}: x`, refs: ['chore-a'], reversible: true, authority: 'answer', approved_by: Q, ...more });
    const gap = (o) => { const d = C.hand(o, H); const r = C.run(['act', '--decision', d, '--refs', o.refs[0], '--', 'x']); return r.status === 0 ? null : r.err; };
    assert.equal(gap(good(yes())), null, 'the real one holds');
    for (const [more, re, q] of [
      [{ refs: ['chore-b'] }, /asked about chore-a, not chore-b/],
      [{ refs: ['chore-a', 'chore-b'] }, /asked about chore-a, not chore-a, chore-b/],
      [{ what: `dropped chore-a at ${sha}: and chore-b` }, /words name chore-b/],
      [{ class: 'chore-idle' }, /approves only dropping/],
      [{ class: 'new-feature' }, /approves only dropping/],
      [{ class: 'merge-chore', authority: 'constitution' }, /approves only dropping/],
      [{ authority: 'default' }, /records authority default/],
      [{ authority: 'constitution' }, /records authority constitution/],
      [{}, /not "Drop it"/, () => { const K = C.idleQ('chore-a', 3 * D); C.answer(K, 'Keep it', 2 * D); return K; }],
      [{}, /is open, not answered/, () => C.idleQ('chore-a', 3 * D)],
      [{ authority: 'default' }, /before its deadline/, () => { const E = C.idleQ('chore-a', D / 2); C.hand({ type: 'question', op: 'set', id: E, status: 'defaulted' }, D / 4); return E; }],
    ]) assert.match(gap(good((q ?? yes)(), more)) ?? 'it holds', re, JSON.stringify(more));
    const Q = yes();
    assert.equal(gap(good(Q)), null);
    assert.match(gap(good(Q)) ?? 'it holds', /already approved/, 'one answer, one drop');
  });

  await t.test('Z5: the rung a default needs is chore-idle\'s: on rung 1 it approves no drop, and leaves no move to carry it out', () => {
    C.branch('r', 6);
    C.branch('early', 6);
    C.hand({ type: 'question', op: 'set', id: C.idleQ('chore-early', D / 2), status: 'defaulted' }, D / 4);
    const Q = C.idleQ('chore-r', 2 * D);
    C.ok(['answer', Q, '--defaulted']);
    C.tick();
    assert.equal(C.one('r').move, 'apply-drop');
    assert.equal(C.one('early').move, 'open-pr', 'a default applied before its deadline is nothing to carry out');
    const L = C.hand({ type: 'question', kind: 'trust', class: 'chore-idle', question: 'How next time?', recommendation: 'x' }, H);
    C.hand({ type: 'question', op: 'set', id: L, answer: 'x', autonomy: { class: 'chore-idle', rung: 1 } }, H / 2, 'owner');
    assert.equal(C.one('r').move, 'open-pr');
    C.no(['chore', 'drop', 'r', '--approved', Q], /chore-idle is on rung 1/);
  });
});
