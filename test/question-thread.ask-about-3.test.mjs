// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "ask about this", D14, D15, D17, D10, building qA and Tq (D14, D15 and D17 read Tq, D10 reads no item; To and q8 go to the second half, whose D18 and D11b read them; the replay of D9's proposal on Tq below is read by D14, D15 and D17, who saw it at the base); the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { card, SEEN, aboutThis } from './lib/kit-1208-question-thread.mjs';

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back: D14, D15, D17, D10', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { P, p, soon, fx, head, at, inView, chat } = await aboutThis(t, ['qA', 'Tq']);
  // D9's proposal on Tq, as the cases after it found it in the one test (D9 left it there)
  fx.dt(['thread', 'ready', fx.Tq, '--outcome', 'Stripe, as recommended']);
  // dashboard-shell@5 (c): a question thread's talk/ link opens that question's view on its chat side
  await t.test('D14 a cold #talk/<thread> of a question thread opens its view on the chat side', async () => {
    await at(`#talk/${fx.Tq}`);
    await soon(`${chat} && (${SEEN})(${card(fx.qA)}?.querySelector('.qv-ctx'))`, "qA's view, Tq's chat inside it");
    const h = await head();
    assert.deepEqual([h.th, h.i, h.t], ['inbox', fx.qA, fx.Tq], 'the head it lands on');
  });
  // dashboard-shell@5 (b): an open question's thread t comes with its i
  await t.test('D15 t of a question thread with no i gets its i, in place', async () => {
    await at('#overview?th=inbox&t=${Tq}');
    await soon(`new URLSearchParams(location.hash.split('?')[1]).get('i') === ${JSON.stringify(fx.qA)} && ${chat}`, 'i added beside t, the chat inside the view');
  });
  // review focus: the question's thread resolved elsewhere while its chat side is open; Back still returns to the answer
  await t.test('D17 its thread resolved elsewhere while the chat side shows: Back still returns to the answer', async () => {
    await at('#overview?th=inbox&i=${qA}&t=${Tq}');
    await soon(chat, "Tq's chat inside qA's view");
    fx.own(['thread', 'resolve', fx.Tq, '--outcome', 'done']);
    const end = Date.now() + 30000;
    for (;;) {
      await p.ev('tlRefresh().then(() => true)');
      if (await p.ev(`TL.threads.find((x) => x.id === ${JSON.stringify(fx.Tq)})?.status === 'resolved'`)) break;
      assert.ok(Date.now() < end, 'timed out: Tq read as resolved');
      await new Promise((r) => setTimeout(r, 200));
    }
    await soon(`TL.open === ${JSON.stringify(fx.Tq)} && ${inView(fx.qA)} && (${SEEN})(document.querySelector('#tl-c-bar [data-qv-back]'))`, 'the chat side, Tq resolved, Back shown');
    // the chat side says the thread is resolved (task-6 F2)
    assert.match(await p.ev("document.getElementById('tl-c-state')?.textContent ?? ''"), /^Resolved: done\./, 'the chat side shows Tq resolved');
    await p.click('#tl-c-bar [data-qv-back]');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar')) && TL.open === null`, 'the answer again');
    const h = await head();
    assert.deepEqual([h.i, h.t], [fx.qA, undefined], 'i kept, t dropped');
  });
  // dashboard-shell@4 (shell.md:133): an i the Inbox has no card for is replaced by that record's peek, p=q/<id>
  await t.test('D10 an i with no open question is replaced by p=q/<id>, in place', async () => {
    const gone = 'q-20260101-000000000-supervisor';
    await at(`#overview?th=inbox&i=${gone}`);
    await soon(`!/[?&]i=/.test(location.hash) && new URLSearchParams(location.hash.split('?')[1]).get('p') === 'q/${gone}'`, 'i replaced by p=q/<id>');
    // stamped as a cold p head is (dashboard-shell §7): its page the head without p, depth 1, so closing the peek can leave it
    const st = await p.ev('history.state');
    assert.deepEqual([typeof st?.page === 'string' && !/[?&]p=/.test(st.page), st?.depth, st?.openedHere], [true, 1, false], `the entry stamped as a cold peek: ${JSON.stringify(st)}`);
  });
});
