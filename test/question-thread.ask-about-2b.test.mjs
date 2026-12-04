// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "ask about this", D8, D9, D16, building qA and Tq (D8 and D16 read qA, D9 and D16 read Tq; D7's qD and the threads D7 and D19 sent are read by none; D9 makes the proposal on Tq that D16 finds, in this file; kit-1208 Task 9, the second half of "ask about this"); the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { card, SEEN, aboutThis } from './lib/kit-1208-question-thread.mjs';

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back: D8, D9, D16', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { P, p, soon, fx, head, at, inView, chat } = await aboutThis(t, ['qA', 'Tq']);
  await t.test('D8 a cold load of i=<q-id> opens its view', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && !(${SEEN})(document.getElementById('tl-list'))`, "qA's view from its address");
  });
  // last: it leaves a proposal on Tq
  await t.test('D9 a proposal on that thread shows as a supervisor turn, not as the resolve side', async () => {
    fx.dt(['thread', 'ready', fx.Tq, '--outcome', 'Stripe, as recommended']);
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(`!!TL.threads.find((x) => x.id === ${JSON.stringify(fx.Tq)})?.ready && TL.open === ${JSON.stringify(fx.Tq)} && (${SEEN})(document.getElementById('tl-card'))`, 'the proposal read, Tq open');
    await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    assert.equal(await p.ev(`[...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].some((e) => e.textContent.includes('Stripe, as recommended'))`), true, 'the proposal as a supervisor turn');
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-c-ready .tl-ready'))`), false, 'no resolve side');
  });
  // plan-1 F1, F6: a data read rebuilds #questions under the chat; the card goes back into the view with its words
  await t.test('D16 a redraw under the chat side keeps the card in the view, its words, and its focus', async () => {
    const frames = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    await p.click('#tl-c-text');
    await p.type('draft words');
    // (a) blurred: a threads read and a forced redraw
    await p.ev('document.activeElement.blur(); void 0');
    await p.ev('tlRefresh().then(() => true)');
    await p.ev('redrawNow(); void 0');
    await p.ev(frames);
    assert.deepEqual(await p.ev(`[${inView(fx.qA)}, (${SEEN})(document.getElementById('tl-c-text')), document.getElementById('tl-c-text')?.value ?? null, TL.open]`), [true, true, 'draft words', fx.Tq], 'blurred: the card in the view, its composer shown, the words kept, Tq open');
    // (b) focused: a forced redraw rebuilds #questions under the focused composer
    await p.ev("document.getElementById('tl-c-text').focus(); void 0");
    await p.ev('redrawNow(); void 0');
    await p.ev(frames);
    assert.deepEqual(await p.ev(`[document.getElementById('tl-c-text')?.value ?? null, document.activeElement?.id ?? null, ${inView(fx.qA)}]`), ['draft words', 'tl-c-text', true], 'focused: the words kept, the focus on the composer');
    // the draft let go, so the next checks start with an empty box
    await p.ev("(() => { const b = document.getElementById('tl-c-text'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); b.blur(); })(); void 0");
  });
});
