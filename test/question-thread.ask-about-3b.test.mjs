// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "ask about this", D18, D11b, D11, building qA, Tq, To and q8 (D18 and D11b read q8, D11b reads To, D11 reads qA and the thread card inside its view, which is Tq's: so Tq is built and D9's proposal and D17's resolve are replayed below, as these cases found Tq in the one test; task-9 F1)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { card, SEEN, aboutThis } from './lib/kit-1208-question-thread.mjs';

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back: D18, D11b, D11', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { P, p, soon, fx, head, at, inView, chat } = await aboutThis(t, ['qA', 'Tq', 'To', 'q8']);
  // D9's proposal on Tq and D17's resolve, as the cases after them found Tq in the one test (task-9 F1): D11's
  // thread card is Tq's, inside qA's view, and answering qA must put it back
  fx.dt(['thread', 'ready', fx.Tq, '--outcome', 'Stripe, as recommended']);
  fx.own(['thread', 'resolve', fx.Tq, '--outcome', 'done']);
  // task-6 F1: a question's side peek, Start a thread, with no thread and its view not open: a draft as before (kit-88)
  await t.test('D18 a question peek\'s Start a thread opens a draft about it, its view not open', async () => {
    await at('#overview?th=inbox');
    await p.ev(`location.hash = '#q/${fx.q8}'; void 0`);
    const btn = `#drawer-body [data-thread-on="question:${fx.q8}"]`;
    await soon(`(${SEEN})(document.querySelector(${JSON.stringify(btn)}))`, "q8's peek with Start a thread");
    // (pressed in the page: at 1440px the open panel lies over the peek's right edge, where the button may be)
    await p.ev(`document.querySelector(${JSON.stringify(btn)}).click(); void 0`);
    await soon(`TL.draft?.subject?.ref === 'question:${fx.q8}' && !document.getElementById('tl-card').hidden && (${SEEN})(document.getElementById('tl-c-text'))`, "a draft about q8, its composer shown");
    assert.equal(await p.ev("document.activeElement?.id ?? null"), 'tl-c-text', 'its composer focused');
  });
  // task-5-2 F1 (dashboard-shell §7: a stamp's page never holds p): a question answered elsewhere while a talk/ link is
  // open over its view: the page under the link loses the i, with no p in its place (it answers q8)
  await t.test('D11b under a talk/ link, a question answered elsewhere leaves the page under it with no i and no p', async () => {
    await at('#overview?th=inbox&i=${q8}');
    await soon(`(${SEEN})(${card(fx.q8)}?.querySelector('.qv-bar'))`, "q8's view open");
    await p.ev(`location.hash = '#talk/${fx.To}'; void 0`);
    await soon(`TL.open === ${JSON.stringify(fx.To)} && location.hash.startsWith('#talk/') && /[?&]i=/.test(history.state?.page ?? '')`, "To's card over q8's view, i in the page under the link");
    fx.own(['answer', fx.q8, 'Option 3']);
    await soon(`!DATA.questions.some((q) => q.id === ${JSON.stringify(fx.q8)}) && !/[?&]i=/.test(history.state?.page ?? '')`, 'q8 answered, its i gone from the page under the link', 30000);
    const st = await p.ev('({ hash: location.hash, page: history.state?.page ?? null })');
    assert.ok(st.hash.startsWith('#talk/'), `the link left on screen: ${st.hash}`);
    assert.equal(/[?&]p=/.test(st.page ?? ''), false, `no p in the page under a link: ${st.page}`);
  });
  // last of all: it answers qA. A question answered elsewhere while its view is open: the view closes, i becomes its peek
  await t.test('D11 the question answered elsewhere: its view closes and i becomes p=q/<id>', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, "qA's view open");
    fx.own(['answer', fx.qA, 'Stripe']);
    await soon(`!DATA.questions.some((q) => q.id === ${JSON.stringify(fx.qA)}) && !/[?&]i=/.test(location.hash) && new URLSearchParams(location.hash.split('?')[1]).get('p') === 'q/${fx.qA}'`, 'the view closed, i become its peek', 30000);
    // the thread card survived the read that emptied #questions of qA (tlCard put it back)
    assert.equal(await p.ev("document.getElementById('tl-card')?.isConnected === true"), true, 'the thread card still in the page');
  });
});
