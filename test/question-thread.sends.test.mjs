// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "sends what it shows", building qA only; the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, fresh, choose, typeNote, answer, tap, lastPost, same, MAIN, RECORD, card } from './lib/kit-1208-question-thread.mjs';

test('question view sends what it shows: the same POST /api/answer body as kit-100\'s card', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['qA']);
  const { p, soon, fx } = P;
  await p.ev('window.__fake = true; void 0');
  const n = () => p.ev('window.__posts.length');
  // the one change in what is sent: the recommended choice is preselected, so Answer with nothing else pressed sends it
  // (main's body for a pick, with Stripe; at main the press posts nothing: "Pick a choice or write an answer.")
  await t.test('B0 Answer with nothing else pressed sends the preselected recommended choice', async () => {
    await fresh(P, fx.qA);
    const k = await n(); await answer(P, fx.qA);
    if (RECORD) return;
    await soon(`window.__posts.length > ${k}`, 'a post with nothing pressed but Answer');
    assert.deepEqual(await lastPost(P, k, fx.qA), { ...MAIN.pick, body: { ...MAIN.pick.body, choice: 'Stripe' } });
  });
  await t.test('B1 a picked choice', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "pick");
  });
  await t.test('B2 Something else, with words', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, '__other');
    await typeNote(P, fx.qA, 'Use Braintree instead');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "other");
  });
  await t.test('B3 a note with a file', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Mollie');
    await typeNote(P, fx.qA, 'See the price sheet');
    await p.ev(`window.__drop('#q-${fx.qA} .dropbox[data-drop="q:${fx.qA}"]', [{ name: 'prices.txt', text: 'Stripe 2.9%' }]); void 0`);
    await soon(`(ATTACH.get('q:${fx.qA}') || []).some((x) => x.state === 'ok')`, 'the file uploaded');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "file");
  });
  await t.test('B4 the standing rule ticked', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    await tap(P, `#q-${fx.qA} input[data-rulebox]`);
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "rule");
  });
  await t.test('B5 a pick changed after the note is typed sends the new pick', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    await typeNote(P, fx.qA, 'cheaper');
    await choose(P, fx.qA, 'Mollie');
    const k = await n(); await answer(P, fx.qA);
    same(await lastPost(P, k, fx.qA), "repick");
  });
  // what is sent is the radio shown: the page's memory of the pick (picks) set apart from the checked radio, with no redraw
  await t.test('B6 the press sends the checked radio, not the page\'s memory of the pick', async () => {
    await fresh(P, fx.qA);
    await choose(P, fx.qA, 'Adyen');
    const k = await n();
    await p.ev(`picks[${JSON.stringify(fx.qA)}] = 'Mollie'; ${card(fx.qA)}.querySelector('button[data-answer]').click(); void 0`);
    if (RECORD) return;
    assert.equal((await lastPost(P, k, fx.qA)).body.choice, 'Adyen', 'the checked radio');
  });
  await t.test('B7 a press on the side peek\'s copy shows its refusal on that copy, not on the Inbox\'s', async () => {
    await fresh(P, fx.qA);
    await p.ev(`location.hash = '#q/${fx.qA}'; void 0`);
    await soon(`!!document.querySelector('#drawer-body [id="p-q-${fx.qA}"] button[data-answer]')`, "qA's peek copy");
    // the pick first, and the peek at rest after the redraw it brings; then Answer on the copy as drawn
    await p.ev(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="__other"]').click(); void 0`);
    await soon(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="__other"]')?.checked === true`, "Something else picked on the peek copy");
    await p.ev('new Promise((r) => setTimeout(r, 1500))');
    await p.ev(`document.querySelector('#p-q-${fx.qA} button[data-answer]').click(); void 0`);
    if (RECORD) return;
    await soon(`(document.getElementById('e-p-${fx.qA}')?.textContent ?? '') !== ''`, "the refusal on the peek copy's error line");
    assert.equal(await p.ev(`document.getElementById('e-${fx.qA}')?.textContent ?? ''`), '', "the Inbox copy's error line stays empty");
  });
  // two copies open at once: a pick on the peek is the pick both copies draw (Review focus 3)
  await t.test('B8 a pick on the side peek\'s copy is checked on the Inbox copy after a redraw', async () => {
    await fresh(P, fx.qA);
    await p.ev(`location.hash = '#q/${fx.qA}'; void 0`);
    await soon(`!!document.querySelector('#drawer-body [id="p-q-${fx.qA}"] input[data-pick][value="Mollie"]')`, "qA's peek copy");
    await p.ev(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="Mollie"]').click(); void 0`);
    await soon(`document.querySelector('#p-q-${fx.qA} input[data-pick][value="Mollie"]')?.checked === true`, 'Mollie picked on the peek copy');
    // both copies drawn again from the page's data, as a poll does
    await p.ev('load({ force: true })');
    if (RECORD) return;
    assert.equal(await p.ev(`document.querySelector('#q-${fx.qA} input[data-pick][value="Mollie"]')?.checked ?? null`), true, 'Mollie checked on the Inbox copy');
  });
});
