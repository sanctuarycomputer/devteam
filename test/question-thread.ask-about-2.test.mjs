// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "ask about this", D7, D19, building qA, Tq and qD (D7 sends on qD, D19 on goal G, which the base has; nothing a case reads is made by an earlier one); the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { openRow, card, SEEN, aboutThis } from './lib/kit-1208-question-thread.mjs';

test('ask about this: the question\'s own thread in the panel, Back to the answer, and the address walked back: D7, D19', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { P, p, soon, fx, head, at, inView, chat } = await aboutThis(t, ['qA', 'Tq', 'qD']);
  await t.test('D7 a question with no thread: the first send posts thread-new with the question as subject, then t is pushed', async () => {
    await at('#overview?th=inbox');
    await openRow(P, fx.qD);
    await p.ev(`${card(fx.qD)}.querySelector('[data-qv-ask]')?.click(); void 0`);
    await soon(`${inView(fx.qD)} && (${SEEN})(document.getElementById('tl-c-text'))`, "a new chat inside qD's view");
    const k = await p.ev('window.__posts.length');
    await p.click('#tl-c-text');
    await p.type('Why keep it?');
    await p.click('[data-tl-send]');
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/thread-new')`, 'thread-new');
    const post = await p.ev(`window.__posts.slice(${k}).find((x) => x.url === '/api/thread-new')`);
    assert.deepEqual([post.body.subject, post.body.text], [{ kind: 'item', ref: `question:${fx.qD}` }, 'Why keep it?'], 'the question as subject');
    await soon(`/[?&]t=t-/.test(location.hash) && /[?&]i=${fx.qD}/.test(location.hash)`, 't pushed beside i');
  });
  // final-1 F2: D7's adopt is for the view's own question only; a draft about another record (goal G, as a Shift+click
  // on it starts one) sent while qA's view is open starts its thread with no t in the head
  await t.test('D19 a goal\'s draft sent beside the view leaves t out of the head', async () => {
    await at('#overview?th=inbox&i=${qA}');
    await soon(`(${SEEN})(${card(fx.qA)}?.querySelector('.qv-bar'))`, "qA's view open");
    // the draft as a Shift+click on G starts it (tlStart, the hit a Shift+click or a peek's Start a thread hands it): a
    // cold head with i and p=g/<G> draws no peek beside the view, so its button can't be pressed here
    await p.ev(`tlStart({ subject: { kind: 'item', ref: 'goal:${fx.G}', quote: 'Launch checkout' }, title: 'Launch checkout', x: 200, y: 200 }); void 0`);
    await soon(`TL.draft?.subject?.ref === 'goal:${fx.G}' && TH.i === ${JSON.stringify(fx.qA)} && (${SEEN})(document.getElementById('tl-c-text'))`, "a draft about G, qA's view still open");
    const k = await p.ev('window.__posts.length');
    await p.click('#tl-c-text');
    await p.type('Is G on track?');
    await p.click('[data-tl-send]');
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/thread-new')`, 'thread-new');
    const post = await p.ev(`window.__posts.slice(${k}).find((x) => x.url === '/api/thread-new')`);
    assert.equal(post.body.subject?.ref, `goal:${fx.G}`, 'the goal as subject');
    // the threads read that has the new thread is where an adopt would push t (thAdopt)
    await soon(`!!TL.open && !String(TL.open).startsWith('pending-') && TL.raw.some((x) => x.id === TL.open)`, 'the new thread read, open');
    await p.ev('tlRefresh().then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))))');
    const h = await head();
    assert.deepEqual([h.t, h.i], [undefined, fx.qA], `no t in the head, the view's i kept: ${await p.ev('location.hash')}`);
  });
});
