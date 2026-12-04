// Questions in any thread (kit-716, design question-threads.md "Questions in any thread", owner decision D6): a thread
// where the supervisor asked questions with thread ask shows the oldest open one in its pinned bottom through kit-715's
// answer layout (qAnswer), headed "Question k of n"; each answer folds into the chat as a "You picked" card where it was
// answered, and the next open one takes the bottom; with none left, the reply box returns. Ask about this swaps to the
// thread's chat, Back returns to the open question. A goal drafted in a thread is approved only by its goal-approval
// question: Accept or Resolve on the thread approves nothing. Headless Chrome against a real dashboard on a project of its
// own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "sends what it shows", building TS and QI; the project and the helpers are test/lib/kit-1208-thread-asks.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { open, sent } from './lib/kit-1208-thread-asks.mjs';

test('thread asks sends what it shows: the pinned bottom posts the body kit-715\'s question view posts', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['TS', 'QI'], 'TS');
  await P.p.ev('window.__fake = true; void 0');
  for (const [name, steps] of [
    ['B1 a picked choice', [['pick', 'Adyen']]],
    ['B2 Something else, with words', [['pick', '__other'], ['note', 'Use Braintree instead']]],
    ['B3 a choice and a note', [['pick', 'Mollie'], ['note', 'cheaper in the EU']]],
  ]) {
    await t.test(name, async () => {
      const view = await sent(P, 'view', steps);
      const bottom = await sent(P, 'bottom', steps);
      assert.equal(view.url, '/api/answer', "the view's post");
      assert.deepEqual(bottom, view, 'the same body');
    });
  }
});
