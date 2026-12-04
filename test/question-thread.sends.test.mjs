// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "sends what it shows", building qA only (B0-B4 read qA and no sibling; each starts at fresh); the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, fresh, choose, typeNote, answer, tap, lastPost, same, MAIN, RECORD } from './lib/kit-1208-question-thread.mjs';

test('question view sends what it shows: the same POST /api/answer body as kit-100\'s card: B0-B4', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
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
});
