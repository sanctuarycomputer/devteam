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
import { measureAt, SIZES } from './lib/measure.mjs';
import { J, fixture, open, SIDE, BAR } from './lib/kit-1209-thread-bar.mjs';


test('thread bar measure: the measure check passes at 1440, 720 and 390 px with the reply side, the resolve side and the typing dot, in light and dark', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { F, X } = fixture(['N', 'P', 'W', 'G']);
  const P = await open(t, F);
  F.sup(['thread', 'show', X.W]);
  F.sup(['thread', 'working', X.W]);
  const url = `http://127.0.0.1:${P.port}/`;
  const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
  const settled = `!document.getAnimations().some((a) => a.playState === 'running' && !a.effect?.target?.closest?.('.tl-typing'))`;
  const inPanel = (id) => `TL.open === ${J(id)} && document.getElementById('tl-card').classList.contains('in-panel') && !!document.querySelector('#tl-c-turns .tl-turn')`;
  const floating = (id) => `TL.open === ${J(id)} && !document.getElementById('tl-card').hidden && !document.getElementById('tl-card').classList.contains('in-panel') && !!document.querySelector('#tl-c-turns .tl-turn')`;
  const views = [
    ['reply side', `#overview?th=threads&t=${X.N}`, `${inPanel(X.N)} && ${SIDE} === 'reply'`, SIZES],
    ['resolve side', `#overview?th=threads&t=${X.P}`, `${inPanel(X.P)} && ${SIDE} === 'resolve'`, SIZES],
    ['typing dot', `#overview?th=threads&t=${X.W}`, `${inPanel(X.W)} && !!document.querySelector('#tl-c-turns .tl-typing')`, SIZES],
    // a floating card shows only beside the open panel above 900 px (at 900 and below the panel covers the page)
    ['floating, resolve side', `#goals?th=open&t=${X.G}`, `${floating(X.G)} && ${SIDE} === 'resolve'`, SIZES.filter(([w]) => w > 900)],
  ];
  // measure() leaves out what a scrolling or clipping box holds, and #th-body scrolls: the card's own check. Each shown
  // element of the bar inside the bar, the bar inside the card, the card inside the window and (in the panel) inside
  // #th-body, side to side; nothing in the bar wider than the bar; the bar's foot inside the window.
  const FIT = `(() => {
    const out = [], card = document.getElementById('tl-card'), bar = document.querySelector(${J(BAR)});
    const shown = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList.length ? '.' + [...el.classList].join('.') : '');
    const inside = (el, box, what) => { const r = el.getBoundingClientRect(); if (r.left < box.left - 1 || r.right > box.right + 1) out.push('overflow: ' + name(el) + ' sticks out of ' + what + ' by ' + Math.round(Math.max(box.left - r.left, r.right - box.right)) + 'px'); };
    const b = bar.getBoundingClientRect(), c = card.getBoundingClientRect();
    for (const el of bar.querySelectorAll('*')) if (shown(el) && !el.closest('textarea, svg')) inside(el, b, 'the bar');
    inside(bar, c, 'the card');
    inside(card, { left: 0, right: innerWidth }, 'the window');
    if (card.classList.contains('in-panel')) inside(bar, document.getElementById('th-body').getBoundingClientRect(), 'the panel');
    if (b.bottom > innerHeight + 1) out.push('the bar ends ' + Math.round(b.bottom - innerHeight) + 'px below the window');
    return out;
  })()`;
  for (const dark of [false, true]) {
    await P.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [what, hash, ready, sizes] of views) {
      for (const size of sizes) {
        const res = await measureAt(P.p, `${url}${hash}`, { sizes: [size], ready: `${ready} && ${settled}`, ...o });
        const fit = await P.p.ev(FIT);
        for (const [at, fails] of Object.entries(res)) assert.deepEqual([...fails, ...fit], [], `${what}, ${dark ? 'dark' : 'light'}, ${at}: ${[...fails, ...fit].join('; ')}`);
      }
    }
  }
});
