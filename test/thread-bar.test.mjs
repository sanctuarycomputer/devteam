// kit-714: every thread ends in one bottom bar (design question-threads.md, A thread's bottom bar and chat; owner
// D3, D8, D10, D11). The chat scrolls above a bar pinned to the panel's foot. Its reply side: kit-711's box with Send
// to its right and Resolve at the bar's top right. Its resolve side, in the muted green .tl-ready panel: Back at its
// top left, the supervisor's proposed outcome when there is one, and the outcome box with one button to its right,
// reading Accept while the box is empty and a proposal exists, Resolve otherwise. A thread with a live proposal opens
// on its resolve side; from there Back goes to the reply box, where a turn declines the proposal. Who and when sit
// under each bubble, muted; while a session is responding the chat ends in a three-dot typing indicator.
// Real headless Chrome over a real dashboard (a threads fixture). The page's fetch is wrapped only to record posts.
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-bar.test.mjs (Node 22: on 18 the Chrome tests skip)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST, FRAMES } from './lib/dashboard-page.mjs';
import { measureAt, SIZES } from './lib/measure.mjs';

const J = JSON.stringify;
const MIN = 60000;
const idOf = (out) => out.split('\n')[0].trim();
const R10 = 'Not yet? Tell the supervisor what’s missing…';

// The fixture: threads with and without a proposal, one with a long chat, one hand-written with turns 40, 25 and 20
// minutes old (the owner, the supervisor, a planner), one to respond in, one resolved, one about a goal. Each test
// builds only the threads it names (each is CLI calls, and CI kills a file past 300 s).
function fixture(only) {
  const F = threadsFixture('thread-bar');
  const plain = (title, ...replies) => { const id = idOf(F.owner(['thread', 'new', title, '--title', title])); replies.forEach((r, i) => F.sup(['thread', 'reply', id, r, ...(i ? ['--off-subject', 'a long chat for the test'] : [])])); return id; };
  const proposed = (title, outcome) => { const id = plain(title, 'Done, I think.'); F.sup(['thread', 'ready', id, '--outcome', outcome]); return id; };
  const make = {
    N: () => plain('Where do we start?', ...Array.from({ length: 24 }, (_, i) => `Reply ${i + 1}: a line of words long enough to take a row of the chat.`)),
    NR: () => plain('No proposal here', 'Noted.'),
    N3: () => plain('Three lines', 'Noted.'),
    NB: () => plain('Many bytes', 'Noted.'),
    P: () => proposed('Can this one close?', 'Shipped the fix'),
    PA: () => proposed('Accept this one', 'Accept me'),
    PR: () => proposed('Resolve with words', 'Proposed words'),
    PF: () => proposed('Resolve with a file', 'The proposal, as the outcome'),
    PO: () => proposed('Opens on its proposal', 'Opens on its proposal'),
    PB: () => proposed('Back, then the list', 'Still proposed'),
    PW: () => proposed('Withdrawn while typing', 'To be withdrawn'),
    NP: () => plain('Proposed while replying', 'Noted.'),
    PX: () => proposed('Resolved elsewhere', 'Done elsewhere'),
    NT: () => plain('Reopened in the terminal', 'Noted.'),
    PH: () => proposed('A file with the polls held', 'Held proposal'),
    W: () => plain('Are you there?'),
    // a thread about a goal, its card floating beside the goal on Goals, with a proposal
    G: () => { const id = idOf(F.owner(['thread', 'new', 'About this goal', '--title', 'About this goal', '--subject', J({ kind: 'item', ref: `goal:${F.goal}` })])); F.sup(['thread', 'reply', id, 'On it.']); F.sup(['thread', 'ready', id, '--outcome', 'The goal is clear']); return id; },
    R: () => { const id = plain('A done thing', 'Done.'); F.owner(['thread', 'resolve', id, '--outcome', 'All sorted']); return id; },
    M: () => {
      const id = F.hand('owner', { type: 'thread', title: 'Who said what' }, 41 * MIN);
      F.hand('owner', { type: 'turn', thread: id, text: 'How is it going?' }, 40 * MIN);
      F.hand('supervisor', { type: 'turn', thread: id, text: 'Going well.' }, 25 * MIN);
      F.hand('plan-dash', { type: 'turn', thread: id, text: 'The planner, here.' }, 20 * MIN);
      return id;
    },
  };
  const X = {};
  for (const k of only ?? Object.keys(make)) X[k] = make[k]();
  const files = path.join(F.base, 'files');
  fs.mkdirSync(files, { recursive: true });
  X.file = path.join(files, 'log.txt');
  fs.writeFileSync(X.file, 'the log\n');
  return { F, X };
}

async function open(t, F, { width = 1440, height = 900 } = {}) {
  const later = cleanup(t);
  later(() => F.done());
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `${POLL_FAST}; try { localStorage.removeItem("devteam.threads.open"); } catch {}` });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=threads` });
  const soon = soonIn(p);
  await soon('document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
  // a thread opened in the panel, at rest
  const go = async (id) => {
    await p.ev(`void (location.hash = ${J(`#overview?th=threads&t=${id}`)})`);
    await soon(`TL.open === ${J(id)} && !document.getElementById('tl-card').hidden && document.getElementById('tl-card').classList.contains('in-panel') && !!document.querySelector('#tl-c-turns .tl-turn') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.closest?.('#threads'))`, `${id} open in the panel`);
    await p.ev(FRAMES);
  };
  const type = (sel, v) => p.ev(`(() => { const f = document.querySelector(${J(sel)}); f.focus(); f.value = ${J(v)}; f.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  const posts = (url, id) => p.ev(`(window.__posts ?? []).filter((x) => x.url === ${J(url)} && JSON.parse(x.body).id === ${J(id)}).map((x) => JSON.parse(x.body))`);
  const setFiles = async (sel, paths) => {
    for (let i = 0; ; i++) {
      const { root } = await p.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      assert.ok(nodeId, `no ${sel}`);
      try { return void await p.send('DOM.setFileInputFiles', { nodeId, files: paths }); } catch (e) { if (i >= 2 || !/Could not find node/.test(e.message)) throw e; }
    }
  };
  return { p, soon, go, type, posts, setFiles, port };
}

// What the bar shows: which side (reply: the reply box shown and no outcome box; resolve: the outcome box shown in a
// .tl-ready panel and the reply box not shown), and its parts' boxes.
const SIDE = `(() => {
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const reply = vis(document.getElementById('tl-c-text')), out = document.getElementById('tl-outcome'), res = vis(out) && !!out.closest('.tl-ready');
  return reply && !res ? 'reply' : res && !reply ? 'resolve' : reply && res ? 'both' : 'none';
})()`;
const BOX = (sel) => `(() => { const el = document.querySelector(${J(sel)}); if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })()`;
const BAR = '#tl-card > .tl-compose';
const BTN = '#tl-c-ready .cb-row > button';

test('thread bar: the chat scrolls above a bar pinned to the panel foot; Resolve swaps in the green resolve side, Back swaps back with the draft kept', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const { F, X } = fixture(['N', 'NR', 'N3', 'NB', 'P', 'PA', 'PR', 'PF', 'PO', 'PB', 'PW', 'NP', 'PX', 'NT', 'PH']);
  const P = await open(t, F);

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
