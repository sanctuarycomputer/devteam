// Questions in any thread (kit-716, design question-threads.md "Questions in any thread", owner decision D6): a thread
// where the supervisor asked questions with thread ask shows the oldest open one in its pinned bottom through kit-715's
// answer layout (qAnswer), headed "Question k of n"; each answer folds into the chat as a "You picked" card where it was
// answered, and the next open one takes the bottom; with none left, the reply box returns. Ask about this swaps to the
// thread's chat, Back returns to the open question. A goal drafted in a thread is approved only by its goal-approval
// question: Accept or Resolve on the thread approves nothing. Headless Chrome against a real dashboard on a project of its
// own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: this file keeps "the oldest open question" and supervisor.md; the rest are test/thread-asks.<part>.test.mjs; the project and the helpers are test/lib/kit-1208-thread-asks.mjs.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { CH3, until, SEEN, seen, BAR, heading, text, tap, openThread, toFeed, PICKED, open } from './lib/kit-1208-thread-asks.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('thread asks: the oldest open question in the pinned bottom, each answer a You picked card, then the reply box', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['T3', 'TP', 'To']);
  const { p, soon, fx } = P;
  await t.test('A1 the feed row reads Asks you (1 of 3)', async () => {
    await soon(`${text(`#tl-list [data-feed="thread:${fx.T3}"] .th-last`)} === 'Asks you (1 of 3): Which processor?'`, "T3's row asking 1 of 3");
  });
  await t.test('A2 the oldest open question in the pinned bottom, headed Question 1 of 3, the reply box gone', async () => {
    await openThread(P, fx.T3);
    await soon(seen(BAR(fx.Q1)), "Q1 in T3's bottom");
    assert.equal(await p.ev(heading(fx.Q1)), 'Question 1 of 3', 'the heading');
    assert.match(await p.ev(text(BAR(fx.Q1))), /Which processor\?/, 'the question in the bottom');
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card').closest('#th-body')) && document.querySelector('${BAR(fx.Q1)}').closest('#tl-c-bar') !== null`), true, "the bottom is the card's pinned bar");
    assert.deepEqual(await p.ev(`[...document.querySelectorAll('${BAR(fx.Q1)} input[data-pick]')].map((r) => r.value + (r.checked ? '*' : ''))`), ['Stripe*', 'Adyen', 'Mollie', '__other'], "kit-715's choices, the recommended one picked, Something else");
    assert.equal(await p.ev(seen('#tl-c-text')), false, 'no reply box while it asks');
    assert.equal(await p.ev(seen(BAR(fx.Q2))) || await p.ev(seen(BAR(fx.Q3))), false, 'one question at a time');
    assert.equal(await p.ev(`!!document.querySelector('#tl-c-turns [data-qcard]')`), false, 'no question card in the chat');
  });
  await t.test('A3 answered: posted, a You picked card where it was answered, Question 2 of 3, the row Asks you (2 of 3)', async () => {
    const k = await p.ev('window.__posts.length');
    await tap(P, `${BAR(fx.Q1)} input[data-pick][value="Adyen"]`);
    await tap(P, `${BAR(fx.Q1)} button[data-answer]`);
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/answer' && x.body?.id === '${fx.Q1}' && x.body.choice === 'Adyen')`, "Q1's answer posted");
    await soon(`${PICKED}.length === 1`, 'one You picked card');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which processor?', a: 'You picked: Adyen' }], 'the question above, the pick');
    assert.equal(await p.ev(`(() => { const c = document.querySelector('#tl-c-turns .qa-picked'); const t = c.closest('.tl-turn'); return !t.nextElementSibling || t.nextElementSibling.classList.contains('tl-typing'); })()`), true, 'folded in where it was answered: after every turn before it');
    assert.match(await p.ev(`(() => { const t = document.querySelector('#tl-c-turns .qa-picked').closest('.tl-turn').previousElementSibling; return t ? t.textContent : ''; })()`), /Take your time with these\./, 'after the turn written after Q1 was asked');
    assert.equal(await p.ev(`(() => { const c = document.querySelector('#tl-c-turns .qa-picked'), q = c.querySelector('.qa-pq'), a = c.querySelector('.qa-pa'); return q.getBoundingClientRect().bottom <= a.getBoundingClientRect().top + 1 && parseFloat(getComputedStyle(q).fontSize) < parseFloat(getComputedStyle(a).fontSize); })()`), true, 'the question in small type above the pick');
    await soon(seen(BAR(fx.Q2)), "Q2 in T3's bottom");
    assert.equal(await p.ev(heading(fx.Q2)), 'Question 2 of 3', 'the heading');
    await until(() => fx.threadOf(fx.T3).questions.find((q) => q.id === fx.Q1).status === 'answered', "Q1 answered in the log");
    await toFeed(P);
    await soon(`${text(`#tl-list [data-feed="thread:${fx.T3}"] .th-last`)} === 'Asks you (2 of 3): Which currency first?'`, "T3's row asking 2 of 3");
  });
  await t.test('A4 Ask about this swaps to the chat (the reply box, Back at its top left); Back returns to the open question', async () => {
    await openThread(P, fx.T3);
    await soon(seen(BAR(fx.Q2)), 'Q2 again');
    await tap(P, `${BAR(fx.Q2)} [data-qa-chat]`);
    await soon(`${seen('#tl-c-text')} && !${seen(BAR(fx.Q2))}`, "the thread's chat");
    const r = await p.ev(`(() => { const b = document.querySelector('#tl-c-bar [data-qa-back]'), bar = document.getElementById('tl-c-bar'); if (!b || !(${SEEN})(b)) return null; const x = b.getBoundingClientRect(), y = bar.getBoundingClientRect(); return { dl: x.left - y.left, dt: x.top - y.top }; })()`);
    assert.ok(r && r.dl < 24 && r.dt < 24, `Back at the bar's top left: ${JSON.stringify(r)}`);
    await tap(P, '#tl-c-bar [data-qa-back]');
    await soon(`${seen(BAR(fx.Q2))} && !${seen('#tl-c-text')}`, 'the open question again');
    assert.equal(await p.ev(heading(fx.Q2)), 'Question 2 of 3');
  });
  await t.test('A5 after the last, the reply box returns, the chat holding three You picked cards', async () => {
    await tap(P, `${BAR(fx.Q2)} button[data-answer]`);
    await soon(seen(BAR(fx.Q3)), 'Q3');
    assert.equal(await p.ev(heading(fx.Q3)), 'Question 3 of 3');
    await tap(P, `${BAR(fx.Q3)} input[data-pick][value="Next week"]`);
    await tap(P, `${BAR(fx.Q3)} button[data-answer]`);
    await soon(`${seen('#tl-c-text')} && !document.querySelector('#tl-card .qv-bar')`, 'the reply box, no question left');
    assert.deepEqual(await p.ev(PICKED), [{ q: 'Which processor?', a: 'You picked: Adyen' }, { q: 'Which currency first?', a: 'You picked: EUR' }, { q: 'Ship on Friday?', a: 'You picked: Next week' }]);
  });
  await t.test('A6 a thread with an open ask and a live proposal opens on the ask', async () => {
    await toFeed(P);
    await openThread(P, fx.TP);
    await soon(seen(BAR(fx.QP)), "QP in TP's bottom");
    assert.equal(await p.ev(heading(fx.QP)), 'Question 1 of 1');
    assert.equal(await p.ev(seen('#tl-c-ready .tl-ready')), false, 'not the resolve side');
    // answered, the last: the live proposal's resolve side (Call 7, as the artifact's askAdvance)
    await tap(P, `${BAR(fx.QP)} button[data-answer]`);
    await soon(`${seen('#tl-c-ready .tl-ready')} && !document.querySelector('#tl-card .qv-bar')`, 'the resolve side after the last answer');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Accept');
  });
  await t.test('A9 an answered review or secrets question stays as the chat drew it, never a You picked card', async () => {
    // once answered it leaves DATA.questions; its kind is read from the page's answered list
    const r = await p.ev(`(() => {
      const rows = [{ id: 'q-a9-review', kind: 'review', question: 'Review it?', answer: 'Approve', channel: 'dashboard', answered_at: new Date().toISOString() },
        { id: 'q-a9-secret', kind: 'owner-action', secrets: ['TOKEN'], question: 'Set the token?', answer: 'Done', channel: 'dashboard', answered_at: new Date().toISOString() }];
      DATA.ooda.answered = [...(DATA.ooda.answered || []), ...rows];
      try {
        return rows.map((x) => qaTurn({ questions: [{ id: x.id, kind: x.kind, question: x.question, status: 'answered', answer: x.answer, channel: 'dashboard', answered_at: x.answered_at }] }, { question: x.id }));
      } finally { DATA.ooda.answered = DATA.ooda.answered.filter((x) => !rows.includes(x)); }
    })()`);
    assert.deepEqual(r, [null, null], 'drawn as today (tlQuestion), not folded');
  });
  await t.test('A8 a question arriving while the owner is on the resolve side leaves it there, with Back to the question', async () => {
    // TP is open on its resolve side (A6); the supervisor asks again (Call 2: the bar stays, and shows Back)
    const Q = fx.dt(['thread', 'ask', fx.TP, '--question', 'Tag it today?', '--choices', CH3('Yes', 'No', 'Monday'), '--recommendation', 'Yes', '--goal', fx.G, '--stake', '1', '--urgency', '1', '--off-subject', 'the thread settles it']).match(/q-\S+/)[0];
    await soon(`${seen('#tl-c-bar [data-qa-back]')} && (DATA?.questions || []).some((q) => q.id === '${Q}')`, 'Back to the arriving question');
    assert.equal(await p.ev(seen('#tl-c-ready .tl-ready')), true, 'still the resolve side');
    assert.equal(await p.ev(seen(BAR(Q))), false, 'the question waits behind Back');
    await tap(P, '#tl-c-bar [data-qa-back]');
    await soon(seen(BAR(Q)), 'the arriving question in the bottom');
    assert.equal(await p.ev(heading(Q)), 'Question 2 of 2');
  });
  await t.test('A7 a thread with no ask is as before: the reply box and Resolve', async () => {
    await toFeed(P);
    await openThread(P, fx.To);
    await soon(`${seen('#tl-c-text')} && ${seen('#tl-c-acts [data-tl-resolve]')}`, "To's reply box and Resolve");
    assert.equal(await p.ev(`!!document.querySelector('#tl-card .qv-bar')`), false, 'no question bar');
  });
});

test('thread asks supervisor.md: §14 says to ask one at a time in the thread, and what approves a goal', () => {
  const md = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/process/supervisor.md', import.meta.url), 'utf8');
  const s = md.match(/^## 14\. Questions one at a time in a thread\n([\s\S]*?)(?=^## )/m)?.[1] ?? null;
  assert.ok(s !== null, 'S1 supervisor.md has "## 14. Questions one at a time in a thread", ended by the next heading');
  assert.ok(md.indexOf('## 13. The responder') < md.indexOf('## 14. Questions one at a time in a thread'), 'S2 §14 after §13');
  const flat = s.replace(/\s+/g, ' ');
  for (const [k, re] of [
    ['S3 several answers in a row: one at a time in its thread with thread ask, each its own question, not separate Inbox questions', /several owner answers in a row[^.]*one at a time in its thread with `thread ask`[^.]*each its own question[^.]*rather than as separate Inbox questions/],
    ['S4 a goal drafted in a thread is approved only by its goal-approval question', /a goal drafted in a thread is approved only by its goal-approval question/i],
    ['S5 an accepted thread outcome approves nothing', /an accepted thread outcome approves nothing/i],
    ['S6 in a question\'s own thread, reply with --refs question:<qid>', /in a question's own thread, reply with `--refs question:<qid>`/i],
    ['S7 answer --from-turn <u-id> proposes the outcome in the owner\'s words; the owner\'s Accept resolves the thread', /`answer[^`]*--from-turn <u-id>`[^.]*proposes the outcome in the owner's words[^.]*the owner's Accept resolves the thread/i],
  ]) assert.match(flat, re, k);
});
