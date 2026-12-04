// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "kinds", building qG, qM, qR and qS; the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, fresh, choose, typeNote, answer, tap, lastPost, same, RECORD, card, SEEN } from './lib/kit-1208-question-thread.mjs';

test('question view kinds: each kind\'s own controls in the pinned bottom, posting what they post at main', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['qG', 'qM', 'qR', 'qS'], 'qG');
  const { p, fx } = P;
  await p.ev('window.__fake = true; void 0');
  const n = () => p.ev('window.__posts.length');
  const inBar = (qid, sel) => p.ev(`(() => { const e = ${card(qid)}?.querySelector(${JSON.stringify(`.qv-bar ${sel}`)}); return !!e && (${SEEN})(e); })()`);
  await t.test('C1 a goal approval: Approve, Refine and Let go, each posting what it posts at main', async () => {
    for (const [label, note, key] of [['Approve', '', 'goal-approve'], ['Refine', 'Narrow the measure', 'goal-refine'], ['Let go', '', 'goal-letgo']]) {
      await fresh(P, fx.qG);
      if (!RECORD) assert.equal(await inBar(fx.qG, `input[data-pick][value="${label}"]`), true, `${label} in the pinned bottom`);
      await choose(P, fx.qG, label);
      if (note) await typeNote(P, fx.qG, note);
      const k = await n(); await answer(P, fx.qG);
      same(await lastPost(P, k, fx.qG), key, label);
    }
  });
  await t.test('C2 a review: its review link and Send back, posting what it posts at main', async () => {
    await fresh(P, fx.qR);
    if (!RECORD) assert.equal(await inBar(fx.qR, '[data-open-review]'), true, 'Open the review in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qR, '[data-decline-open]'), true, 'Send it back in the pinned bottom');
    // the form opened and its box focused before a poll's redraw can close it again (it stays open once it has words)
    for (let i = 0; ; i++) {
      await tap(P, `#q-${fx.qR} [data-decline-open]`);
      await p.ev(`document.querySelector('#q-${fx.qR} textarea[data-q]')?.focus(); void 0`);
      if (await p.ev(`document.activeElement?.matches('#q-${fx.qR} textarea[data-q]') && (${SEEN})(document.activeElement)`)) break;
      assert.ok(i < 5, 'the send-back form opens');
    }
    await p.type('The heading is wrong');
    const k = await n(); await tap(P, `#q-${fx.qR} [data-decline]`);
    same(await lastPost(P, k, fx.qR), 'review-back');
  });
  await t.test('C3 an owner-action: its secret fields and Post, posting what it posts at main', async () => {
    await fresh(P, fx.qS);
    if (!RECORD) assert.equal(await inBar(fx.qS, 'textarea[data-secret]'), true, 'the secret field in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qS, '[data-post-secrets]'), true, 'Post in the pinned bottom');
    assert.equal(await p.ev(`${card(fx.qS)}.querySelector('.qv-bar input[data-pick]')`), null, 'no radio on a secrets bar');
    await tap(P, `#q-${fx.qS} textarea[data-secret]`);
    await p.type('sk-test-1');
    const k = await n(); await tap(P, `#q-${fx.qS} [data-post-secrets]`);
    same(await lastPost(P, k, fx.qS), "secret");
  });
  await t.test('C4 a goal-met: Yes and No, posting what it posts at main', async () => {
    await fresh(P, fx.qM);
    if (!RECORD) assert.equal(await inBar(fx.qM, 'input[data-pick][value="Yes"]'), true, 'Yes in the pinned bottom');
    if (!RECORD) assert.equal(await inBar(fx.qM, 'input[data-pick][value="No"]'), true, 'No in the pinned bottom');
    await choose(P, fx.qM, 'Yes');
    const k = await n(); await answer(P, fx.qM);
    same(await lastPost(P, k, fx.qM), 'met-yes');
  });
});
