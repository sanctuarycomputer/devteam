// A question's view (kit-715, design question-threads.md "A question's view", owner decisions D2 and D4): a question
// opened from the Inbox feed shows its context at the top and its whole answer pinned at the bottom (at most 60% of the
// panel, scrolling inside, Answer always in view); what it posts is what kit-100's card posted for the same picks; Ask
// about this swaps to the question's own thread in the panel, with Back and no Resolve. Headless Chrome against a real
// dashboard on a project of its own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "measure", building the whole project (its check reads the whole page, so each half builds all of it); this half runs the dark scheme only (kit-1208 Task 9, the second half of "measure"); the project and the helpers are test/lib/kit-1208-question-thread.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { measure } from './lib/measure.mjs';
import { open, fresh, card } from './lib/kit-1208-question-thread.mjs';

test('question view in the panel: the measure check at three sizes, light and dark, with three and eight choices: dark', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t);
  const { p, fx } = P;
  const fails = [];
  for (const dark of [true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      for (const qid of [fx.qA, fx.q8]) {
        await fresh(P, qid);
        const got = await measure(p, { view: '#no-such-view', inbox: '#no-such-inbox' });
        assert.equal(await p.ev(`!!${card(qid)}?.querySelector('.qv-bar')`), true, `F0 ${qid}'s view has its pinned answer`);
        for (const f of got) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h} ${qid === fx.qA ? 'three' : 'eight'}: ${f}`);
      }
    }
  }
  assert.deepEqual(fails, [], 'F1 the measure check passes');
});
