// kit-714: every thread ends in one bottom bar (design question-threads.md, A thread's bottom bar and chat; owner
// D3, D8, D10, D11). The chat scrolls above a bar pinned to the panel's foot. Its reply side: kit-711's box with Send
// to its right and Resolve at the bar's top right. Its resolve side, in the muted green .tl-ready panel: Back at its
// top left, the supervisor's proposed outcome when there is one, and the outcome box with one button to its right,
// reading Accept while the box is empty and a proposal exists, Resolve otherwise. A thread with a live proposal opens
// on its resolve side; from there Back goes to the reply box, where a turn declines the proposal. Who and when sit
// under each bubble, muted; while a session is responding the chat ends in a three-dot typing indicator.
// Real headless Chrome over a real dashboard (a threads fixture). The page's fetch is wrapped only to record posts.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-bar.test.mjs (Node 22: on 18 the Chrome tests skip)
// kit-1209: split from test/thread-bar.test.mjs (subtests 1-3, subtests 4-7)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { FRAMES } from './lib/dashboard-page.mjs';
import { barWorld, J, SIDE, BAR, BTN } from './lib/kit-1209-thread-bar.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const BOX = (sel) => `(() => { const el = document.querySelector(${J(sel)}); if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })()`;
const WORLD = oneWorld(async (t) => { const w1 = await barWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('thread bar: the chat scrolls above a bar pinned to the panel foot; Resolve swaps in the green resolve side, Back swaps back with the draft kept: subtests 1-3', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { X, P } = await WORLD(t);

  await t.test('thread bar: the reply side, pinned at the foot under a scrolling chat', async () => {
    await P.go(X.N);
    assert.equal(await P.p.ev(SIDE), 'reply', 'an open thread with no proposal shows its reply box');
    await P.p.ev(`document.getElementById('th-body').scrollTop = 0; true`);
    await P.p.ev(FRAMES);
    const [bar, body, turns] = [await P.p.ev(BOX(BAR)), await P.p.ev(BOX('#th-body')), await P.p.ev(BOX('#tl-c-turns'))];
    assert.ok(bar && body, 'the bar and the panel body');
    assert.ok(Math.abs(bar.b - body.b) <= 24, `the bar sits at the panel's foot with the chat scrolled to its top (bar bottom ${Math.round(bar.b)}, panel bottom ${Math.round(body.b)})`);
    assert.ok(turns.t < bar.t, 'the chat is above the bar');
    assert.equal(await P.p.ev(`(() => { const b = document.getElementById('th-body'), c = document.getElementById('tl-c-turns'); return b.scrollHeight > b.clientHeight + 1 || c.scrollHeight > c.clientHeight + 1; })()`), true, 'the long chat scrolls');
    // the box with Send to its right, and Resolve at the bar's top right
    const [cbox, send, resolve] = [await P.p.ev(BOX(`${BAR} .cbox:has(#tl-c-text)`)), await P.p.ev(BOX(`${BAR} [data-tl-send]`)), await P.p.ev(BOX(`${BAR} [data-tl-resolve]`))];
    assert.ok(cbox && send, "kit-711's box and Send in the bar");
    assert.ok(send.l >= cbox.r - 1 && send.b <= cbox.b + 2 && send.b >= cbox.b - 4, 'Send to the right of the box, bottom-aligned');
    assert.ok(resolve, 'Resolve in the bar');
    assert.ok(resolve.b <= cbox.t + 1 && bar.r - resolve.r <= 16, `Resolve at the bar's top right (${J(resolve)} in ${J(bar)})`);
    assert.equal(await P.p.ev(`!!document.querySelector('[data-tl-notyet]')`), false, 'no Not yet button');
  });

  await t.test('thread bar: a short chat still has the bar at the panel foot', async () => {
    await P.go(X.NR);
    const [bar, body, turns] = [await P.p.ev(BOX(BAR)), await P.p.ev(BOX('#th-body')), await P.p.ev(BOX('#tl-c-turns'))];
    assert.ok(bar && body && turns, 'the bar, the panel body and the chat');
    assert.ok(Math.abs(bar.b - body.b) <= 24, `a two-turn chat: the bar at the panel's foot (bar bottom ${Math.round(bar.b)}, panel bottom ${Math.round(body.b)})`);
    assert.ok(turns.b <= bar.t + 1, 'the chat above it');
    await P.go(X.N);
  });

  await t.test('thread bar: Resolve swaps in the resolve side; Back swaps back with the draft kept', async () => {
    await P.type('#tl-c-text', 'a half-typed draft');
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    assert.equal(await P.p.ev(`(() => { const r = document.querySelector('#tl-c-ready .tl-ready'); return !!r && !!r.closest(${J(BAR)}); })()`), true, 'the resolve side is the bar, in the .tl-ready panel');
    assert.equal(await P.p.ev(`!!document.querySelector('#tl-c-ready .tl-proposal')`), false, 'no proposal shown where there is none');
    const [back, box, btn] = [await P.p.ev(BOX('#tl-c-ready [data-tl-resolve-cancel]')), await P.p.ev(BOX('#tl-c-ready .cbox:has(#tl-outcome)')), await P.p.ev(BOX(BTN))];
    assert.ok(back && box && btn, 'Back, the outcome box and its button');
    assert.equal(await P.p.ev(`document.querySelector('#tl-c-ready [data-tl-resolve-cancel]').textContent.trim()`), 'Back');
    assert.ok(back.b <= box.t + 1 && back.l - box.l <= 16, 'Back at its top left');
    assert.ok(btn.l >= box.r - 1, 'one button to the right of the box');
    assert.equal(await P.p.ev(`document.querySelectorAll('#tl-c-ready button:not([data-cb-clip]):not(.att-x):not([data-tl-resolve-cancel])').length`), 1, 'one button');
    await P.p.click('#tl-c-ready [data-tl-resolve-cancel]');
    await P.soon(`${SIDE} === 'reply'`, 'the reply side again');
    assert.equal(await P.p.ev(`document.getElementById('tl-c-text').value`), 'a half-typed draft', 'the draft kept');
    await P.soon(`document.activeElement?.id === 'tl-c-text'`, 'Back focuses the draft');
  });

});

test('thread bar: the chat scrolls above a bar pinned to the panel foot; Resolve swaps in the green resolve side, Back swaps back with the draft kept: subtests 4-7', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { F, X, P } = await WORLD(t);
  await t.test('thread bar: a proposal shows on the resolve side', async () => {
    await P.go(X.P);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    assert.match(await P.p.ev(`document.querySelector('#tl-c-ready .tl-proposal')?.textContent ?? ''`), /Shipped the fix/, "the supervisor's proposed outcome");
    assert.equal(await P.p.ev(`!!document.querySelector('[data-tl-notyet]')`), false, 'no Not yet button');
  });

  await t.test('thread bar accept: Accept while the box is empty, Resolve once typed', async () => {
    await P.go(X.PA);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    assert.equal(await P.p.ev(`document.querySelector(${J(BTN)}).textContent.trim()`), 'Accept', 'a proposal and an empty box: Accept');
    await P.type('#tl-outcome', 'x');
    assert.equal(await P.p.ev(`document.querySelector(${J(BTN)}).textContent.trim()`), 'Resolve', 'one character: Resolve');
    await P.type('#tl-outcome', '');
    assert.equal(await P.p.ev(`document.querySelector(${J(BTN)}).textContent.trim()`), 'Accept', 'emptied: Accept again');
    // Accept is the button scripts and older tests know: data-tl-accept, as the banner's was
    assert.deepEqual(await P.p.ev(`(() => { const b = document.querySelector(${J(BTN)}); return [b.hasAttribute('data-tl-accept'), b.hasAttribute('data-tl-resolve-go')]; })()`), [true, false], 'Accept is data-tl-accept');
    await P.p.click(BTN);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-accept' && JSON.parse(x.body).id === ${J(X.PA)})`, 'thread-accept posted');
    assert.deepEqual(await P.posts('/api/thread-resolve', X.PA), [], 'no thread-resolve');
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.PA)})?.status === 'resolved'`, 'resolved');

    await P.go(X.PR);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    await P.type('#tl-outcome', 'My own words');
    await P.p.click(BTN);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-resolve' && JSON.parse(x.body).id === ${J(X.PR)})`, 'thread-resolve posted');
    assert.deepEqual((await P.posts('/api/thread-resolve', X.PR)).map((b) => b.outcome), ['My own words'], 'with the typed outcome');
    assert.deepEqual(await P.posts('/api/thread-accept', X.PR), [], 'no thread-accept');

    await P.go(X.NR);
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    assert.equal(await P.p.ev(`document.querySelector(${J(BTN)}).textContent.trim()`), 'Resolve', 'no proposal: Resolve');
  });

  await t.test('thread bar accept: three lines post as one; the bytes left from 60 down; nothing past 300 bytes', async () => {
    await P.go(X.N3);
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    await P.type('#tl-outcome', 'one\ntwo\nthree');
    await P.p.click(BTN);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-resolve' && JSON.parse(x.body).id === ${J(X.N3)})`, 'posted');
    assert.deepEqual((await P.posts('/api/thread-resolve', X.N3)).map((b) => b.outcome), ['one two three'], 'one line');

    await P.go(X.NB);
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    const left = `document.getElementById('tl-res-bytes')?.textContent.trim() ?? null`;
    await P.type('#tl-outcome', 'a'.repeat(239));
    assert.equal(await P.p.ev(left), '', '61 bytes left: nothing shown');
    await P.type('#tl-outcome', 'a'.repeat(240));
    assert.equal(await P.p.ev(left), '60 bytes left', '60 left: shown');
    await P.type('#tl-outcome', `${'a'.repeat(298)}é`);
    assert.equal(await P.p.ev(left), '0 bytes left', 'a two-byte letter counts two');
    // 151 two-byte letters: 151 characters, 302 bytes
    await P.type('#tl-outcome', 'é'.repeat(151));
    assert.equal(await P.p.ev(left), '2 bytes over', 'past 300: over');
    const off = await P.p.ev(`document.querySelector(${J(BTN)}).disabled`);
    // the press itself refuses too, whatever the button's state: turned on by hand, pressed by a click and by the keys
    await P.p.ev(`(() => { const b = document.querySelector(${J(BTN)}); b.disabled = false; b.click(); document.getElementById('tl-outcome')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })); return true; })()`);
    await new Promise((r) => setTimeout(r, 1200));
    assert.deepEqual(await P.posts('/api/thread-resolve', X.NB), [], 'nothing sent past 300 bytes');
    assert.match(await P.p.ev(`document.getElementById('e-tl').textContent`), /at most 300 bytes/, 'it says why');
    assert.equal(off, true, 'the button off past 300 bytes');
  });

  await t.test('thread bar accept: a file makes it Resolve; it posts as a turn, then resolves with the proposal', async () => {
    await P.go(X.PF);
    await P.soon(`${SIDE} === 'resolve'`, 'the resolve side');
    assert.equal(await P.p.ev(`document.querySelector(${J(BTN)}).textContent.trim()`), 'Accept');
    await P.setFiles('#tl-c-ready .cbox:has(#tl-outcome) input[type=file][data-cb-file]', [X.file]);
    await P.soon(`document.querySelectorAll('#tl-c-ready .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
    await P.soon(`document.querySelector(${J(BTN)}).textContent.trim() === 'Resolve'`, 'a file: Resolve');
    await P.p.click(BTN);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-resolve' && JSON.parse(x.body).id === ${J(X.PF)})`, 'resolve posted');
    const order = await P.p.ev(`window.__posts.filter((x) => ['/api/thread-say', '/api/thread-resolve', '/api/thread-accept'].includes(x.url) && JSON.parse(x.body).id === ${J(X.PF)}).map((x) => [x.url, JSON.parse(x.body)])`);
    assert.deepEqual(order.map(([u, b]) => [u, b.files?.map((f) => f.name) ?? null, u.endsWith('resolve') ? b.outcome : null]), [['/api/thread-say', ['log.txt'], null], ['/api/thread-resolve', null, 'The proposal, as the outcome']], 'the turn with the file, then resolve with the proposal');
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.PF)})?.status === 'resolved'`, 'the thread ends resolved');
    // the server's word, not the page's pending one: the log's thread, read until it says resolved (10 s at most)
    let shown = null;
    for (const end = Date.now() + 10000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) { shown = JSON.parse(F.sup(['thread', 'show', X.PF, '--json'])); if (shown.status === 'resolved') break; }
    assert.deepEqual([shown.status, shown.outcome], ['resolved', 'The proposal, as the outcome'], `resolved in the log: ${JSON.stringify(shown).slice(0, 400)}`);
  });

});
