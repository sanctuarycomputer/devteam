// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "ask about this", D13, D1, D12, D2, D3, D4, D5, D6; the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { openRow, rectOf, card, choose, SEEN, STEADY, aboutThis } from './lib/kit-1208-question-thread.mjs';

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back: D13, D1, D12, D2, D3, D4, D5, D6', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { P, p, soon, fx, head, at, inView, chat } = await aboutThis(t, ['qA', 'Tq', 'To']);
  // D4's measure (kit-1298): the chat side at rest (the panel's slide done, the bar and Back the same on two reads in a
  // row), then Back's box and the bar's in one evaluation, so both are of the same layout
  const backAtTopLeft = async () => {
    await soon(`${chat} && document.body.classList.contains('threads-open') && !document.querySelector('.threads').getAnimations().some((a) => a.playState === 'running') && ${STEADY('#tl-c-bar')} && ${STEADY('#tl-c-bar [data-qv-back]')}`, "Tq's chat inside qA's view, at rest");
    const { back, bar, panel } = await p.ev(`({ back: ${rectOf('#tl-c-bar [data-qv-back]')}, bar: ${rectOf('#tl-c-bar')}, panel: getComputedStyle(document.querySelector('.threads')).transform })`);
    const off = back && bar ? `${back.left - bar.left} px from its left, ${back.top - bar.top} px from its top` : 'not both drawn';
    assert.ok(back && bar && back.left - bar.left <= 16 && back.top - bar.top <= 16, `Back (${JSON.stringify(back)}) at the top left of the bar (${JSON.stringify(bar)}): ${off}; the panel's transform ${panel}`);
  };
  // the late slide: the panel 30 px short of rest, put at rest by the first read of Back's box after it (once)
  const LATE = `(() => { const th = document.querySelector('.threads'); th.style.transition = 'none'; th.style.transform = 'translateX(30px)'; void th.offsetWidth; window.__late = false;
    const real = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { const r = real.call(this); if (this.matches('[data-qv-back]')) { Element.prototype.getBoundingClientRect = real; th.style.transform = 'none'; window.__late = true; } return r; };
  })(); void 0`;
  // d-20261201-185248005: #th-card-slot is unchanged for every other thread
  await t.test('D13 a thread with no question subject still opens in #th-card-slot, with Resolve', async () => {
    await at('#overview?th=inbox&t=${To}');
    await soon(`TL.open === ${JSON.stringify(fx.To)} && document.getElementById('tl-card').parentElement.id === 'th-card-slot' && (${SEEN})(document.getElementById('tl-card'))`, "To's card in #th-card-slot");
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), true, 'Resolve, as today');
    assert.equal(await p.ev(`!!document.querySelector('#tl-card [data-qv-back]')`), false, 'no question Back');
    // and opened over qA's view (i=qA): still #th-card-slot's, never the view's, after a read of the threads too
    await at('#overview?th=inbox&i=${qA}&t=${To}');
    await soon(`TL.open === ${JSON.stringify(fx.To)} && (${SEEN})(document.getElementById('tl-card'))`, "To's card over qA's view");
    await p.ev('tlRefresh().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    assert.equal(await p.ev(`document.getElementById('tl-card').parentElement.id`), 'th-card-slot', "To's card in #th-card-slot over qA's view");
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), true, 'Resolve, over the view too');
  });
  await t.test('D1 opening a question from the feed sets i=<q-id>, a new entry', async () => {
    await at('#overview?th=inbox');
    const len = await p.ev('history.length');
    await openRow(P, fx.qA);
    assert.equal((await head()).i, fx.qA, 'i in the head');
    assert.equal(await p.ev('history.length'), len + 1, 'a history entry');
  });
  await t.test('D12 both sides keep the question\'s context and its turns; Ask about this counts them', async () => {
    await at('#overview?th=inbox&i=${qA}');
    const both = (side) => `(${SEEN})(${card(fx.qA)}?.querySelector('.qv-ctx')) && ${inView(fx.qA)} && [...document.querySelectorAll('#tl-c-turns .tl-turn')].some((e) => (${SEEN})(e))`;
    await soon(`${both('answer')} && (${SEEN})(${card(fx.qA)}.querySelector('.qv-bar'))`, 'the answer side: context, turns and the answer bar');
    assert.equal(await p.ev(`(${SEEN})(document.getElementById('tl-c-text'))`), false, 'the answer side: no chat composer');
    const turns = await p.ev("[...document.querySelectorAll('#tl-c-turns .tl-turn')].length");
    assert.equal(await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').textContent.replace(/\\s+/g, ' ').trim()`), `Ask about this · ${turns}`);
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').click(); void 0`);
    await soon(`${both('chat')} && (${SEEN})(document.getElementById('tl-c-text')) && !(${SEEN})(${card(fx.qA)}.querySelector('.qv-bar'))`, 'the chat side: context, turns and the composer, no answer bar');
  });
  await t.test('D2 Ask about this at the bar\'s top right', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    const ask = await p.ev(rectOf(`#q-${fx.qA} .qv-bar [data-qv-ask]`));
    const bar = await p.ev(rectOf(`#q-${fx.qA} .qv-bar`));
    assert.ok(ask && bar && bar.right - ask.right <= 24 && ask.top - bar.top <= 16, `Ask about this (${JSON.stringify(ask)}) at the top right of the bar (${JSON.stringify(bar)})`);
    assert.match(await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]').textContent.trim()`), /^Ask about this\b/);
  });
  await t.test('D3 Ask about this swaps the bar to its thread\'s chat inside the view, pushing t=<thread id> beside i', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    const len = await p.ev('history.length');
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's chat inside qA's view");
    const h = await head();
    assert.deepEqual([h.i, h.t, await p.ev('history.length')], [fx.qA, fx.Tq, len + 1], 'i kept, t pushed, a new entry');
    assert.equal(await p.ev(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`), false, 'the answer side gives way to the chat');
  });
  await t.test('D4 the chat side: Back at its top left, no Resolve', async () => {
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await backAtTopLeft();
    assert.equal(await p.ev(`(${SEEN})(document.querySelector('#tl-card [data-tl-resolve]'))`), false, 'no Resolve');
  });
  // kit-1298: the panel slides in on each load (index.html:197); here it is still moving at the first read of Back's
  // box and at rest by the next, as on a loaded runner, and D4's measure still holds
  await t.test('D4 through a late slide: the panel 30 px short of rest at the first read of Back, at rest after it', async () => {
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    await p.ev(LATE);
    await backAtTopLeft();
    assert.equal(await p.ev('window.__late === true'), true, 'the late slide was forced (Back read while the panel was short of rest)');
  });
  await t.test('D5 Back returns to the answer with the pick kept', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    await choose(P, fx.qA, 'Mollie');
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's card in the panel");
    await p.click('#tl-c-bar [data-qv-back]');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && TL.open === null`, 'the answer again');
    assert.equal(await p.ev(`${card(fx.qA)}.querySelector('input[data-pick][value="Mollie"]').checked`), true, 'Mollie still picked');
    const h = await head();
    assert.deepEqual([h.i, h.t], [fx.qA, undefined], 'i kept, t dropped');
  });
  await t.test('D6 history Back walks t, then i, in reverse', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qA);
    await p.ev(`${card(fx.qA)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(chat, "Tq's card in the panel");
    await p.ev('history.back(); void 0');
    await soon(`TL.open === null && (${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, 'back: the answer');
    assert.deepEqual([(await head()).i, (await head()).t], [fx.qA, undefined], 'back once: i, no t');
    await p.ev('history.back(); void 0');
    await soon(`(${SEEN})(document.getElementById('tl-list'))`, 'back again: the feed');
    assert.equal((await head()).i, undefined, 'back twice: no i');
  });
});
