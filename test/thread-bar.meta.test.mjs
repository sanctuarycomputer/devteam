// kit-714: every thread ends in one bottom bar (design question-threads.md, A thread's bottom bar and chat; owner
// D3, D8, D10, D11). The chat scrolls above a bar pinned to the panel's foot. Its reply side: kit-711's box with Send
// to its right and Resolve at the bar's top right. Its resolve side, in the muted green .tl-ready panel: Back at its
// top left, the supervisor's proposed outcome when there is one, and the outcome box with one button to its right,
// reading Accept while the box is empty and a proposal exists, Resolve otherwise. A thread with a live proposal opens
// on its resolve side; from there Back goes to the reply box, where a turn declines the proposal. Who and when sit
// under each bubble, muted; while a session is responding the chat ends in a three-dot typing indicator.
// Real headless Chrome over a real dashboard (a threads fixture). The page's fetch is wrapped only to record posts.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-bar.test.mjs (Node 22: on 18 the Chrome tests skip)
// kit-1209: split from test/thread-bar.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, fixture, open, SIDE, BAR } from './lib/kit-1209-thread-bar.mjs';


test('thread chat meta: who and when under each bubble, a typing dot while a session responds, and a resolved thread\'s outcome and Reopen', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 200000 }, async (t) => {
  const { F, X } = fixture(['M', 'W', 'R']);
  const P = await open(t, F);
  await P.go(X.M);
  const metas = await P.p.ev(`[...document.querySelectorAll('#tl-c-turns .tl-turn')].map((u) => { const m = u.querySelector(':scope > .meta'); return m && { text: ((m) => { const c = m.cloneNode(true); c.querySelectorAll('[data-copy-link]').forEach((b) => b.remove()); return c.textContent.trim(); })(m), last: u.lastElementChild === m, muted: getComputedStyle(m).color === getComputedStyle(document.body).getPropertyValue('--muted').trim() || m.classList.contains('muted') || getComputedStyle(m).color === (() => { const x = document.createElement('span'); x.style.color = 'var(--muted)'; document.body.append(x); const c = getComputedStyle(x).color; x.remove(); return c; })() }; })`);
  assert.deepEqual(metas.map((m) => m?.text), ['You · 40m', 'Supervisor · 25m', 'The planner for dash · 20m'], 'who and when');
  assert.deepEqual(metas.map((m) => m?.last), [true, true, true], 'under each bubble');
  assert.deepEqual(metas.map((m) => m?.muted), [true, true, true], 'in the muted colour');

  const dots = `(() => { const c = document.getElementById('tl-c-turns'), d = c.querySelector('.tl-typing'); return !!d && c.lastElementChild === d && d.querySelectorAll('i').length === 3; })()`;
  await P.go(X.W);
  assert.equal(await P.p.ev(`!!document.querySelector('#tl-c-turns .tl-typing')`), false, 'no dot before a session responds');
  F.sup(['thread', 'show', X.W]);
  F.sup(['thread', 'working', X.W]);
  await P.soon(dots, 'the chat ends in a three-dot typing indicator');
  assert.equal(await P.p.ev(`typeof tlTyping === 'function'`), true, "drawn by qt-stream's tlTyping");
  // the words stay the live region's, shown on either side
  const stateShown = `(() => { const e = document.getElementById('tl-c-state'); return !!e.getClientRects().length && / is responding…$/.test(e.textContent); })()`;
  assert.equal(await P.p.ev(stateShown), true, 'the state line says it, on the reply side');
  await P.p.click(`${BAR} [data-tl-resolve]`);
  await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
  assert.equal(await P.p.ev(stateShown), true, 'and on the resolve side');
  await P.p.click('#tl-c-ready [data-tl-resolve-cancel]');
  await P.soon(`${SIDE} === 'reply'`, 'back to the reply side');
  F.sup(['thread', 'reply', X.W, 'Here.']);
  await P.soon(`!document.querySelector('#tl-c-turns .tl-typing') && [...document.querySelectorAll('#tl-c-turns .tl-turn')].pop()?.textContent.includes('Here.')`, 'gone when the reply arrives');

  await P.go(X.R);
  assert.match(await P.p.ev(`document.querySelector(${J(BAR)})?.textContent ?? ''`), /All sorted/, 'its outcome in the bar');
  assert.equal(await P.p.ev(`!!document.querySelector(${J(`${BAR} [data-tl-reopen]`)})`), true, 'Reopen in the bar');
});
