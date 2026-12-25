// Questions in any thread (kit-716, design question-threads.md "Questions in any thread", owner decision D6): a thread
// where the supervisor asked questions with thread ask shows the oldest open one in its pinned bottom through kit-715's
// answer layout (qAnswer), headed "Question k of n"; each answer folds into the chat as a "You picked" card where it was
// answered, and the next open one takes the bottom; with none left, the reply box returns. Ask about this swaps to the
// thread's chat, Back returns to the open question. A goal drafted in a thread is approved only by its goal-approval
// question: Accept or Resolve on the thread approves nothing. Headless Chrome against a real dashboard on a project of its
// own, built with the kit's commands; skipped where Chrome can't be driven.
// kit-1208: "measure", building TM; the project and the helpers are test/lib/kit-1208-thread-asks.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { DEFAULTS, measureInPage } from './lib/measure.mjs';
import { open, seen, BAR, heading, openThread, PICKED } from './lib/kit-1208-thread-asks.mjs';

test('thread asks measure: Question 2 of 3 above two You picked cards, at three sizes, light and dark', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const P = await open(t, ['TM'], 'TM');
  const { p, soon, fx } = P;
  await openThread(P, fx.TM);
  // measure.mjs skips .no-shell regions (the thread card is one) and what a scrolling or clipping container holds; as
  // compound-box's measure does, .no-shell is judged here, and each clipping ancestor of the bar and the chat is fixed
  // at its own width with its overflow visible for the measure, then put back. What lies outside the thread card is
  // marked out for the measure (task-6 review F1: every failure inside the card counts, not only named classes)
  const IGNORE = DEFAULTS.ignore.replace(', .no-shell', '');
  assert.notEqual(IGNORE, DEFAULTS.ignore, '.no-shell taken out of the ignore list');
  const OPTS = JSON.stringify({ ...DEFAULTS, view: '#no-such-view', inbox: '#no-such-inbox', ignore: `${IGNORE}, .ta-out` });
  const expose = `(() => {
    window.__exposed = [];
    for (const from of ['#tl-c-bar', '#tl-c-turns']) for (let x = document.querySelector(from)?.parentElement; x && x !== document.body; x = x.parentElement) {
      if (!/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX) || window.__exposed.some(([y]) => y === x)) continue;
      window.__exposed.push([x, x.style.width, x.style.overflow]);
      x.style.width = getComputedStyle(x).width; x.style.overflow = 'visible';
    }
    for (let x = document.getElementById('tl-card'); x && x !== document.body; x = x.parentElement) for (const y of x.parentElement.children) if (y !== x) y.classList.add('ta-out');
    return !!document.getElementById('tl-card');
  })()`;
  const unexpose = '(() => { for (const [x, w, o] of window.__exposed ?? []) { x.style.width = w; x.style.overflow = o; } window.__exposed = []; document.querySelectorAll(\'.ta-out\').forEach((y) => y.classList.remove(\'ta-out\')); })()';
  const fails = [];
  for (const dark of [false, true]) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [w, h] of [[1440, 900], [720, 800], [390, 844]]) {
      await P.size(w, h);
      await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
      await soon(`${seen(BAR(fx.M2))} && ${PICKED}.length === 2`, `M2 in the bottom above two You picked cards at ${w}`);
      assert.equal(await p.ev(heading(fx.M2)), 'Question 2 of 3', 'M0 the heading');
      assert.equal(await p.ev(seen(`${BAR(fx.M2)} .ctx`)), true, 'M0 its context shown, so the prose check measures the bar');
      assert.equal(await p.ev(expose), true, 'the thread card to measure');
      const got = await p.ev(`(${measureInPage.toString()})(${OPTS})`);
      await p.ev(unexpose);
      for (const f of got) fails.push(`${dark ? 'dark' : 'light'} ${w}x${h}: ${f}`);
    }
  }
  assert.deepEqual(fails, [], 'M1 the measure check passes');
});
