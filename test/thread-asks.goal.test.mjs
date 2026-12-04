// Questions in any thread (kit-716, design question-threads.md "Questions in any thread", owner decision D6): a thread
// where the supervisor asked questions with thread ask shows the oldest open one in its pinned bottom through kit-715's
// answer layout (qAnswer), headed "Question k of n"; each answer folds into the chat as a "You picked" card where it was
// answered, and the next open one takes the bottom; with none left, the reply box returns. Ask about this swaps to the
// thread's chat, Back returns to the open question. A goal drafted in a thread is approved only by its goal-approval
// question: Accept or Resolve on the thread approves nothing. Headless Chrome against a real dashboard on a project of its
// own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "goal", building TG, TG2 and TB; the project and the helpers are test/lib/kit-1208-thread-asks.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, until, seen, BAR, text, tap, typeIn, openThread, toFeed, APPROVE_BUTTONS } from './lib/kit-1208-thread-asks.mjs';

test('thread asks goal: a goal approval asked in a thread approves only by its own question', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['TG', 'TG2', 'TB'], 'TG');
  const { p, soon, fx } = P;
  const before = { GA: fx.goalStatus(fx.GA), GA2: fx.goalStatus(fx.GA2) };
  await t.test('G1 Approve, Refine and Let go in the pinned bottom; no button on the thread reads Approve', async () => {
    await openThread(P, fx.TG);
    await soon(seen(BAR(fx.QG)), "QG in TG's bottom");
    assert.deepEqual(await p.ev(`[...document.querySelectorAll('${BAR(fx.QG)} input[data-pick]')].map((r) => r.value)`), ['Approve', 'Refine', 'Let go']);
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
  });
  await t.test('G2 Accept on the thread resolves it and leaves the goal as it was', async () => {
    await tap(P, `${BAR(fx.QG)} [data-qa-chat]`);
    await tap(P, '#tl-c-acts [data-tl-resolve]');
    await soon(seen('#tl-c-ready .cb-row > button'), 'the resolve side');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Accept');
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
    await tap(P, '#tl-c-ready .cb-row > button');
    await until(() => fx.threadOf(fx.TG).status === 'resolved', 'TG resolved');
    assert.equal(fx.goalStatus(fx.GA), before.GA, "GA's status unchanged");
  });
  await t.test('G3 Resolve with an outcome typed leaves the goal as it was', async () => {
    await toFeed(P);
    await openThread(P, fx.TG2);
    await soon(seen(BAR(fx.QG2)), "QG2 in TG2's bottom");
    await tap(P, `${BAR(fx.QG2)} [data-qa-chat]`);
    await tap(P, '#tl-c-acts [data-tl-resolve]');
    await typeIn(P, '#tl-outcome', 'Drafted, approve it later');
    assert.equal(await p.ev(APPROVE_BUTTONS), 0, 'no Approve button');
    assert.equal(await p.ev(text('#tl-c-ready .cb-row > button')), 'Resolve');
    await tap(P, '#tl-c-ready .cb-row > button');
    await until(() => fx.threadOf(fx.TG2).status === 'resolved', 'TG2 resolved');
    assert.equal(fx.goalStatus(fx.GA2), before.GA2, "GA2's status unchanged");
  });
  await t.test('G4 Approve in its own question runs goal decide', async () => {
    await toFeed(P);
    await openThread(P, fx.TB);
    await soon(seen(BAR(fx.QB)), "QB in TB's bottom");
    const k = await p.ev('window.__posts.length');
    await tap(P, `${BAR(fx.QB)} input[data-pick][value="Approve"]`);
    await tap(P, `${BAR(fx.QB)} button[data-answer]`);
    await soon(`window.__posts.slice(${k}).some((x) => x.url === '/api/goal-decide' && x.body?.id === '${fx.GB}' && x.body.verdict === 'approve')`, 'goal decide posted');
    await until(() => fx.goalStatus(fx.GB) !== fx.goalStatus(fx.GA2) && fx.goalStatus(fx.GB) === 'ready', 'GB approved (ready, devteam.mjs goal decide)');
  });
});
