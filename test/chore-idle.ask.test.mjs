// The idle question (kit-177): the wait, the limit, the rung, and the words chore ask writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CHOICES, D, H, ago, chores, near } from './fixtures/chore-idle/lib.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('kit-177: the wait, the limit and the rung', async (t) => {
  const C = chores('cidle-wait');

  await t.test('W1: chore_idle_days moves the wait; off its shape it is 3', () => {
    C.branch('a', 4);
    C.tick();
    const at = (v) => { C.set(v === undefined ? {} : { chore_idle_days: v }); return C.one('a').move; };
    assert.deepEqual([at(), at(5), at(1), at(31), at(0), at('x')], ['ask-idle', 'open-pr', 'ask-idle', 'ask-idle', 'ask-idle', 'ask-idle']);
    C.set();
  });

  await t.test('W2: two at once, the longest idle first; an open question takes a place; chore_idle_open moves the limit', () => {
    C.branch('b', 6);
    C.branch('c', 5);
    C.tick();
    const asked = () => C.moves().filter((m) => m.move === 'ask-idle').map((m) => m.subject).sort();
    assert.deepEqual(asked(), ['chore:b', 'chore:c']);
    C.no(['chore', 'ask', 'a'], /2 idle questions at most at once/);
    const Q = C.ok(['chore', 'ask', 'b']);
    assert.equal(C.one('b').move, 'answer-question');
    assert.deepEqual(asked(), ['chore:c']);
    C.no(['chore', 'ask', 'b'], new RegExp(`${Q} already asks about it`));
    C.set({ chore_idle_open: 1 });
    assert.deepEqual(asked(), []);
    C.set({ chore_idle_open: 3 });
    assert.deepEqual(asked(), ['chore:a', 'chore:c']);
    C.ok(['withdraw', Q, '--reason', 'test']);
    C.set();
  });

  await t.test('W3: each Keep it doubles the wait, from the answer, to 30 days at most', () => {
    C.set({ chore_idle_open: 50 });
    const kept = (slug, ...days) => { C.branch(slug, 90); for (const d of days) C.answer(C.idleQ(`chore-${slug}`, (d + 0.5) * D), 'Keep it', d * D); };
    kept('k5', 5);
    kept('k7', 7);
    kept('k11', 40, 11);
    kept('k13', 40, 13);
    kept('k29', 80, 70, 60, 50, 29);
    kept('k31', 80, 70, 60, 50, 31);
    C.tick();
    const ms = C.moves();
    assert.deepEqual(['k5', 'k7', 'k11', 'k13', 'k29', 'k31'].map((s) => C.one(s, ms).move), ['open-pr', 'ask-idle', 'open-pr', 'ask-idle', 'open-pr', 'ask-idle']);
  });

  await t.test('W4: Land it puts it back on C3 or C4 since the answer, with the single wait; so do words nobody has read', () => {
    const answered = (slug, days, o) => { C.branch(slug, 20); C.hand({ type: 'question', op: 'set', id: C.idleQ(`chore-${slug}`, (days + 0.5) * D), ...o }, days * D, 'owner'); };
    answered('land2', 2, { answer: 'Land it', choice: 'Land it' });
    C.pr('land2', 20);
    answered('land4', 4, { answer: 'Land it', choice: 'Land it' });
    answered('words', 2, { answer: 'hmm, not sure', choice: null });
    C.tick();
    const ms = C.moves();
    const m = C.one('land2', ms);
    assert.equal(m.move, 'merge-chore');
    near(m.since, 2, 'since the answer');
    assert.equal(C.one('land4', ms).move, 'ask-idle');
    const w = C.one('words', ms);
    assert.equal(w.move, 'open-pr');
    near(w.since, 2, 'since the words');
  });

  await t.test('W5: an answer about an earlier chore of the same name says nothing about this one', () => {
    for (const [slug, ended] of [['again', { type: 'act', class: 'merge-chore', what: `merged chore-again at ${'a'.repeat(40)}`, refs: ['chore-again'] }], ['redo', { type: 'decision', class: 'chore-drop', what: `dropped chore-redo at ${C.g(['rev-parse', 'main'], C.old)}: old`, refs: ['chore-redo'], authority: 'constitution' }]]) {
      C.branch(slug, 10);
      const dir = path.join(C.F.base, `on-${slug}`);
      C.g(['worktree', 'add', '-q', dir, `chore-${slug}`], C.old);
      C.commit(dir, slug, 4);
      const Q = C.idleQ(`chore-${slug}`, 9 * D);
      C.answer(Q, 'Drop it', 8.5 * D);
      C.hand(ended, 8 * D);
      C.tick();
      assert.equal(C.one(slug).move, 'ask-idle', `${slug}: not "Apply your answer"`);
      C.no(['chore', 'drop', slug, '--approved', Q], /earlier chore-/);
    }
    // the earlier one left no line when it ended (its PR merged on GitHub): all the work is newer than the question
    C.branch('out', 4);
    const Q = C.idleQ('chore-out', 9 * D);
    C.answer(Q, 'Drop it', 8.5 * D);
    C.tick();
    assert.equal(C.one('out').move, 'ask-idle', 'out: not "Apply your answer"');
    C.no(['chore', 'drop', 'out', '--approved', Q], /earlier chore-/);
  });

  await t.test('W6: on rung 1 and on rung 3 nobody is asked', () => {
    assert.equal(C.one('a').move, 'ask-idle');
    const rung = (n) => { const Q = C.hand({ type: 'question', kind: 'trust', class: 'chore-idle', question: 'How next time?', recommendation: 'x' }, H / 60); C.hand({ type: 'question', op: 'set', id: Q, answer: 'x', autonomy: { class: 'chore-idle', rung: n } }, 0, 'owner'); };
    rung(1);
    assert.equal(C.one('a').move, 'open-pr');
    C.no(['chore', 'ask', 'a'], /rung 1/);
    rung(3);
    assert.equal(C.one('a').move, 'open-pr');
    C.no(['chore', 'ask', 'a'], /rung 3/);
  });
});

test('kit-177: chore ask writes one plain question', async (t) => {
  const C = chores('cidle-ask');
  const T = C.owner(['thread', 'new', '--title', 'The footer', '--', 'Tidy the footer, please']).match(/\bt-\d{8}-\d{9}-[a-z0-9-]+/)[0];

  await t.test('Q1: no PR: every field, the recommendation Drop it, the default at question_default_after_hours', () => {
    C.branch('footer', 4.5);
    C.ok(['chore', 'adopt', 'footer', '--what', 'Tidy the footer.', '--for', T]);
    C.tick();
    const id = C.ok(['chore', 'ask', 'footer']);
    const q = C.log('question').filter((x) => x.id === id)[0];
    assert.deepEqual([q.kind, q.class, q.question, q.blocks, q.choices.map((c) => c.label), q.recommendation, q.default, q.why_asked], ['owner-decision', 'chore-idle', 'Tidy the footer has had no progress for 4 days. Land it, keep it, or drop it?', ['chore-footer'], CHOICES, 'Drop it', 'Drop it', { rung: 2, ceiling: 3, reasons: ['below-rung'] }]);
    assert.equal(q.context, '- The work: 1 commit not on main yet, on the branch chore-footer.\n- PR: no PR yet.\n- It came from the thread "The footer".');
    near(q.deadline, -1, 'the deadline');
    const m = C.one('footer');
    assert.deepEqual([m.move, m.holder, m.ref], ['answer-question', 'owner', { kind: 'q', id }]);
    C.no(['answer', id, '--defaulted'], /until then it is the owner's/);
  });

  await t.test('Q2: an open PR: the recommendation Land it, the default still Drop it', () => {
    C.branch('header', 4);
    C.pr('header', 4);
    C.tick();
    const q = C.q(C.ok(['chore', 'ask', 'header']));
    assert.deepEqual([q.recommendation, q.default], ['Land it', 'Drop it']);
    assert.match(q.context, /- PR: open\./);
    C.withdraw();
  });

  await t.test('Q3: after a Keep it, the question says so, and whether anything moved since', () => {
    C.branch('kept', 20);
    C.answer(C.idleQ('chore-kept', 10 * D), 'Keep it', 9 * D);
    C.branch('moved', 12);
    const more = path.join(C.F.base, 'moved2');
    C.g(['worktree', 'add', '-q', more, 'chore-moved'], C.old);
    C.commit(more, 'moved', 7);
    C.answer(C.idleQ('chore-moved', 10 * D), 'Keep it', 9 * D);
    C.tick();
    const day = ago(9 * D).slice(0, 10);
    assert.ok(C.q(C.ok(['chore', 'ask', 'kept'])).context.startsWith(`You said keep it on ${day}; it has had no progress since.\n`));
    assert.ok(C.q(C.ok(['chore', 'ask', 'moved'])).context.startsWith(`You said keep it on ${day}.\n`));
    C.withdraw();
  });

  await t.test('Q4: the branch moved, or a PR opened, since the tick; no such chore: refused', () => {
    C.set({ chore_idle_open: 50 });
    C.branch('late', 5);
    C.branch('latepr', 5);
    C.branch('gone', 5);
    C.branch('amended', 5);
    C.branch('landed', 5);
    C.tick();
    C.pr('latepr', 0);
    C.no(['chore', 'ask', 'latepr'], /PR was opened since the last tick/);
    const dir = path.join(C.F.base, 'late2');
    C.g(['worktree', 'add', '-q', dir, 'chore-late'], C.old);
    C.commit(dir, 'late', 0);
    C.no(['chore', 'ask', 'late'], /changed since the last tick/);
    C.no(['chore', 'ask', 'ghost'], /no open chore/);
    // an amend made since the tick and not pushed: the tip read is still origin's
    const am = path.join(C.F.base, 'amended2');
    C.g(['worktree', 'add', '-q', am, 'chore-amended'], C.old);
    C.g(['commit', '-q', '--amend', '-m', 'chore-amended: more'], am);
    C.no(['chore', 'ask', 'amended'], /changed since the last tick/);
    // facts an older kit wrote
    const facts = path.join(C.old, 'docs/devteam/run/cache/chores.json');
    const was = cliRead(fs.readFileSync, fs, facts, 'utf8');
    const j = JSON.parse(was);
    for (const x of j.open) delete x.work_from;
    fs.writeFileSync(facts, JSON.stringify(j));
    C.no(['chore', 'ask', 'landed'], /didn't read when its work began/);
    fs.writeFileSync(facts, was);
    // dropped, or landed, since the tick
    C.ok(['chore', 'drop', 'gone', '--reason', 'not needed']);
    assert.equal(C.one('gone').move, 'open-pr', 'no "Ask the owner" on a chore just dropped');
    C.no(['chore', 'ask', 'gone'], /dropped since the last tick/);
    C.owner(['correct', C.drops().at(-1).id, '--reason', 'still wanted']);
    assert.equal(C.one('gone').move, 'ask-idle', 'the drop was corrected');
    C.no(['chore', 'ask', 'gone'], /supervisor/, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'x-1' });
    C.g(['push', '-q', 'origin', 'chore-landed:main'], C.old);
    C.g(['fetch', '-q', 'origin'], C.old);
    C.no(['chore', 'ask', 'landed'], /changed since the last tick/);
  });
});
