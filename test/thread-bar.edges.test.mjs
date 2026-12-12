// kit-714: every thread ends in one bottom bar (design question-threads.md, A thread's bottom bar and chat; owner
// D3, D8, D10, D11). The chat scrolls above a bar pinned to the panel's foot. Its reply side: kit-711's box with Send
// to its right and Resolve at the bar's top right. Its resolve side, in the muted green .tl-ready panel: Back at its
// top left, the supervisor's proposed outcome when there is one, and the outcome box with one button to its right,
// reading Accept while the box is empty and a proposal exists, Resolve otherwise. A thread with a live proposal opens
// on its resolve side; from there Back goes to the reply box, where a turn declines the proposal. Who and when sit
// under each bubble, muted; while a session is responding the chat ends in a three-dot typing indicator.
// Real headless Chrome over a real dashboard (a threads fixture). The page's fetch is wrapped only to record posts.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-bar.test.mjs (Node 22: on 18 the Chrome tests skip)
// kit-1209: split from test/thread-bar.test.mjs (subtests 8-12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { FRAMES } from './lib/dashboard-page.mjs';
import { barWorld, J, fixture, open, SIDE, BAR, BTN } from './lib/kit-1209-thread-bar.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const R10 = 'Not yet? Tell the supervisor what’s missing…';
const WORLD = oneWorld(async (t) => { const w1 = await barWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('thread bar: the chat scrolls above a bar pinned to the panel foot; Resolve swaps in the green resolve side, Back swaps back with the draft kept: subtests 8-12', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { F, X, P } = await WORLD(t);
  await t.test('thread bar opens: on the proposal; Back to the reply box declines with a turn', async () => {
    await P.go(X.NR);
    assert.equal(await P.p.ev(SIDE), 'reply', 'no proposal: the reply box');
    await P.go(X.PO);
    assert.equal(await P.p.ev(SIDE), 'resolve', 'a live proposal: the resolve side');
    const before = await P.p.ev(`(window.__posts ?? []).length`);
    await P.p.click('#tl-c-ready [data-tl-resolve-cancel]');
    await P.soon(`${SIDE} === 'reply'`, 'Back: the reply box');
    assert.equal(await P.p.ev(`document.getElementById('tl-c-text').placeholder`), R10, 'the r10 placeholder');
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await P.p.ev(`(window.__posts ?? []).length`), before, 'Back posts nothing');
    assert.equal(await P.p.ev(SIDE), 'reply', 'still the reply box after polls');
    await P.type('#tl-c-text', 'Missing the tests');
    await P.p.click(`${BAR} [data-tl-send]`);
    await P.soon(`(window.__posts ?? []).some((x) => x.url === '/api/thread-say' && JSON.parse(x.body).id === ${J(X.PO)})`, 'thread-say posted');
    await P.soon(`(() => { const t = TL.threads.find((x) => x.id === ${J(X.PO)}); return !!t && t.ready === null && tState(t) === 'wait'; })()`, 'the proposal gone and the thread waiting on the supervisor');
    await P.go(X.NR);
    await P.go(X.PO);
    assert.equal(await P.p.ev(SIDE), 'reply', 'reopened: the reply box');
  });

  await t.test('thread bar opens: Back holds only while the card is open; back to the list and in again, the proposal', async () => {
    await P.go(X.PB);
    assert.equal(await P.p.ev(SIDE), 'resolve', 'a live proposal: the resolve side');
    await P.p.click('#tl-c-ready [data-tl-resolve-cancel]');
    await P.soon(`${SIDE} === 'reply'`, 'Back: the reply box');
    await P.p.ev(`void (location.hash = '#overview?th=threads')`);
    await P.soon(`document.getElementById('tl-card').hidden && !!document.querySelector('#tl-list .th-row')`, 'the list');
    await P.go(X.PB);
    assert.equal(await P.p.ev(SIDE), 'resolve', 'opened again, the proposal still live: the resolve side');
  });

  await t.test('thread bar edges: a proposal coming or going while the card is open moves no side, a resolve elsewhere does', async () => {
    // gone while the owner types an outcome (the owner's turn from the terminal clears it): the side and the words stay,
    // the button reads Resolve
    await P.go(X.PW);
    assert.equal(await P.p.ev(SIDE), 'resolve', 'the resolve side');
    await P.type('#tl-outcome', 'Half typed');
    F.owner(['thread', 'say', X.PW, 'One more thing, from the terminal']);
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.PW)})?.ready === null`, 'the proposal gone');
    await P.p.ev(FRAMES);
    assert.deepEqual(await P.p.ev(`[${SIDE}, document.getElementById('tl-outcome')?.value, document.querySelector(${J(BTN)})?.textContent.trim(), !!document.querySelector('#tl-c-ready .tl-proposal')]`), ['resolve', 'Half typed', 'Resolve', false], 'gone: still the resolve side, the words kept, Resolve, no proposal');
    // proposed while the owner writes a reply: the reply box and its draft stay; its head says an outcome is proposed
    await P.go(X.NP);
    await P.type('#tl-c-text', 'a reply on its way');
    F.sup(['thread', 'ready', X.NP, '--outcome', 'Proposed meanwhile']);
    await P.soon(`!!TL.threads.find((x) => x.id === ${J(X.NP)})?.ready`, 'the proposal read');
    await P.p.ev(FRAMES);
    assert.deepEqual(await P.p.ev(`[${SIDE}, document.getElementById('tl-c-text').value, (() => { const e = document.getElementById('tl-c-prop'); return !!e && !!e.getClientRects().length && e.textContent; })(), !!document.querySelector(${J(`${BAR} [data-tl-resolve]`)})]`), ['reply', 'a reply on its way', 'An outcome is proposed', true], 'proposed meanwhile: the reply box, its draft, the note and Resolve');
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve' && (document.querySelector('#tl-c-ready .tl-proposal')?.textContent ?? '').includes('Proposed meanwhile')`, 'Resolve shows it');
    // resolved elsewhere while its resolve side is up: the side goes, the bar says Resolved, with Reopen
    await P.go(X.PX);
    assert.equal(await P.p.ev(SIDE), 'resolve', 'the resolve side');
    F.owner(['thread', 'resolve', X.PX, '--outcome', 'Closed in the terminal']);
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.PX)})?.status === 'resolved'`, 'resolved, read');
    await P.soon(`${SIDE} === 'reply' && /Resolved: Closed in the terminal/.test(document.getElementById('tl-c-state').textContent) && !!document.querySelector(${J(`${BAR} [data-tl-reopen]`)})`, 'the side gone; Resolved and Reopen in the bar');
    // the owner writes, which reopens it (final-1 F1): the reply side stays, the resolve side ended with the thread
    await P.type('#tl-c-text', 'Opening it again');
    await P.p.click(`${BAR} [data-tl-send]`);
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.PX)})?.status === 'open'`, 'reopened by the turn, read');
    await P.p.ev(FRAMES);
    assert.equal(await P.p.ev(SIDE), 'reply', 'reopened by a turn: the reply side, not an empty resolve form');
    // an artifact note's mark to check is never the bar's proposal (it has its own block and Resolve, kit-145)
    assert.deepEqual(await P.p.ev(`[tlProposal({ ready: { outcome: 'x', at: 'a' }, check: 'ready', subject: { kind: 'artifact' } }), tlProposal({ ready: { outcome: 'x', at: 'a' }, subject: { kind: 'item' } })?.outcome]`), [null, 'x'], "an artifact note's check is no proposal");
  });

  await t.test('thread bar edges: Resolve pressed, then resolved and reopened only from the terminal: the reply side', async () => {
    // kit-1112: Resolve's press (TL.resolving) ends with the thread, as the side does, even when the resolve and the
    // reopen are only read from a poll
    await P.go(X.NT);
    assert.equal(await P.p.ev(SIDE), 'reply', 'no proposal: the reply box');
    await P.p.click(`${BAR} [data-tl-resolve]`);
    await P.soon(`${SIDE} === 'resolve'`, 'Resolve shows the resolve side');
    F.owner(['thread', 'resolve', X.NT, '--outcome', 'Closed in the terminal']);
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.NT)})?.status === 'resolved' && ${SIDE} === 'reply'`, 'resolved, read: the side gone');
    F.owner(['thread', 'reopen', X.NT]);
    await P.soon(`TL.threads.find((x) => x.id === ${J(X.NT)})?.status === 'open' && !document.querySelector(${J(`${BAR} [data-tl-reopen]`)})`, 'reopened, read');
    await P.p.ev(FRAMES);
    assert.equal(await P.p.ev(SIDE), 'reply', 'reopened from the terminal: the reply side, not the resolve form');
  });

  await t.test('thread bar accept: with the polls held, a file still turns Accept to Resolve (tlBarWatch)', async () => {
    // kit-1112: no poll redraws the card here, so only the watch on the resolve side's pills moves the button's words
    await P.go(X.PH);
    await P.soon(`${SIDE} === 'resolve' && document.querySelector(${J(BTN)})?.textContent.trim() === 'Accept'`, 'the resolve side, Accept');
    await P.p.ev('window.__still()');
    try {
      await P.setFiles('#tl-c-ready .cbox:has(#tl-outcome) input[type=file][data-cb-file]', [X.file]);
      await P.soon(`document.querySelectorAll('#tl-c-ready .att-pill[data-pill-state="ok"]').length === 1`, 'the pill taken');
      await P.soon(`document.querySelector(${J(BTN)}).textContent.trim() === 'Resolve'`, 'a file, polls held: Resolve');
    } finally { await P.p.ev('window.__stir()'); }
  });
});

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
