// The dashboard's pages: the router's history, and threads on pages (split from test/dashboard-pages.test.mjs, kit-226).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { warmChrome } from './lib/chrome-warm.mjs';
import { STEADY, THREADS_TAB, PANEL_STILL, pagesFixture } from './lib/dashboard-pages-fixture.mjs';
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// this file can start among a chrome shard's first (run.mjs deals by test/timings.json): Chrome's cold first
// start on a fresh runner is paid here, not by its first test (lib/chrome-warm.mjs)
before(async () => { if (canDrive) console.log(`# Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`); });

// The router's history (spec §4, done-whens 1d and 2a-2e, the Edge cases): every entry stamped
// { page, depth, openedHere }, a peek over the page it was clicked on, closing by closeTarget.
test('history', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, load, reload, shown, onPage } = await pagesFixture(t, 'history');
  const T = ids.ticket;
  const state = async () => JSON.parse(await p.ev('JSON.stringify(history.state)'));
  const len = () => p.ev('history.length');
  const go = (hash) => p.ev(`location.hash = ${JSON.stringify(hash)}`);
  const back = () => p.ev('history.back()');
  const forward = () => p.ev('history.forward()');
  const peekOpen = () => p.ev("document.querySelector('#drawer')?.hidden === false");
  const title = () => p.ev("document.querySelector('#page-title').textContent.trim()");
  // a peek open over this page alone, with its title in the page bar, the address the page's head with the peek's own
  // head as its p (kit-268; the pages here are bare): peek is that head without # (ticket/<id>)
  // (and routed: the entry stamped, as the hash changes before its hashchange is handled)
  // the peek slid in (kit-88): its slide over, so a click on its × lands on it
  const slidIn = () => p.ev("(() => { const d = document.querySelector('#drawer'); return getComputedStyle(d).transform === 'none' && !d.getAnimations().some((a) => a.transitionProperty === 'transform'); })()");
  const peekOver = (peek, page, what) => until(async () => await peekOpen() && await slidIn() && await p.ev(`location.hash === ${JSON.stringify(`#${page}?p=${encodeURIComponent(peek)}`)} && typeof history.state?.page === 'string'`) && JSON.stringify(await shown()) === JSON.stringify([page]), what);
  const closed = (page) => until(async () => !(await peekOpen()) && JSON.stringify(await shown()) === JSON.stringify([page]) && await p.ev(`location.hash === ${JSON.stringify(`#${page}`)}`), `no peek, ${page} alone`);
  // a click on what a selector finds, once it is drawn (a peek's body loads after it opens)
  const clickWhen = async (sel) => { await until(() => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`), sel); await p.click(sel); };
  // a link on the page shown, clicked (a link the page draws, or one put on it for the head under test)
  const linkOn = async (page, href) => {
    await p.ev(`(() => { const a = document.createElement('a'); a.id = 't-link'; a.href = ${JSON.stringify(href)}; a.textContent = 'a link'; document.querySelector('#t-link')?.remove(); document.querySelector(${JSON.stringify(`#${page}`)}).prepend(a); })()`);
    await p.click('#t-link');
  };

  // 1d: redirects by replaceState, read from the page's own table
  await load('#overview');
  const redirects = JSON.parse(await p.ev('JSON.stringify(SHELL_ROUTES.redirects)'));
  const mon = Object.keys(redirects).find((k) => k === 'monitoring');
  assert.equal(redirects[mon], 'sensors', 'the table sends monitoring to sensors');
  assert.equal(redirects.inbox, 'overview?th=inbox', 'the table sends #inbox to the Inbox tab over Overview');
  assert.equal(redirects.questions, 'overview?th=inbox', 'the table sends #questions likewise');
  assert.ok(!Object.keys(redirects).some((k) => k.endsWith('?th=inbox')), 'no <page>?th=inbox entry: that is the page with the panel on Inbox');
  // (the redirect's click-through to the panel is exercised once the panel draws the Inbox, kit-100 T2 and on)
  for (const [head, page] of [[`#${mon}`, redirects[mon]]]) {
    // Overview the newest entry (none ahead of it), so the click's one entry shows in history.length
    await go('#goals');
    await onPage('goals');
    await go('#overview');
    await onPage('overview');
    const n = await len();
    await linkOn('overview', head);
    await onPage(page);
    assert.equal(await len(), n + 1, `${head} from Overview adds exactly one entry`);
    assert.equal((await state()).page, `#${page}`, `${head}: its entry is stamped as ${page}`);
    await back();
    await onPage('overview');
  }

  // 2a: a ticket link clicked on Progress (which draws no ticket link of its own here) opens over
  // Progress; × returns to Progress. The link is a legacy head (#ticket/<id>), rewritten to Progress's head plus p
  await go('#progress');
  await onPage('progress');
  await linkOn('progress', `#ticket/${T}`);
  await peekOver(`ticket/${T}`, 'progress', 'the ticket over Progress');
  assert.equal(await title(), 'Progress', 'the page bar still says Progress');
  assert.deepEqual(await state(), { page: '#progress', depth: 1, openedHere: true });
  await p.click('#drawer-close');
  await closed('progress');

  // Forward into the peek entry: it reopens over Progress; Back: Progress again
  await forward();
  await peekOver(`ticket/${T}`, 'progress', 'Forward reopens the ticket over Progress');
  // another page, then Back into the peek entry: over its recorded page
  await go('#board');
  await closed('board');
  await back();
  await peekOver(`ticket/${T}`, 'progress', 'Back into the peek entry reopens it over Progress');
  await forward();
  await closed('board');
  await back();
  await peekOver(`ticket/${T}`, 'progress', 'Back again: over Progress');

  // the ticket's peek from Board's own card (its opener, not a link put there): over Board, × back to Board
  await go('#board');
  await onPage('board');
  await clickWhen(`#board [data-ticket="${T}"]`);
  await peekOver(`ticket/${T}`, 'board', "Board's card opens the ticket over Board");
  assert.deepEqual(await state(), { page: '#board', depth: 1, openedHere: true });
  await p.click('#drawer-close');
  await closed('board');
  await back();
  await peekOver(`ticket/${T}`, 'progress', 'and Back to the peek over Progress');

  // 2c: a reload keeps the stamp: the peek reopens over Progress, and × still goes back to it
  await reload();
  await peekOver(`ticket/${T}`, 'progress', 'reloaded: the ticket over Progress');
  const n2c = await len();
  await p.click('#drawer-close');
  await closed('progress');
  assert.equal(await len(), n2c, 'closing by Back adds no entry');

  // 2g: a peek link inside the peek: depth 2; Back is the first peek, Forward the second, × the page under both
  await linkOn('progress', `#ticket/${T}`);
  await peekOver(`ticket/${T}`, 'progress', 'the ticket over Progress');
  await clickWhen('#drawer a[href="#wave/1"]');
  await peekOver('wave/1', 'progress', 'the wave over Progress');
  assert.deepEqual(await state(), { page: '#progress', depth: 2, openedHere: true });
  await back();
  await peekOver(`ticket/${T}`, 'progress', 'Back from the second peek: the first');
  assert.equal((await state()).depth, 1);
  await forward();
  await peekOver('wave/1', 'progress', 'Forward: the second peek');
  assert.equal((await state()).depth, 2);
  await p.click('#drawer-close');
  await closed('progress');

  // 2b: a cold load of a ticket opens over Board; × lands on #board in place
  await load(`#ticket/${T}`);
  await peekOver(`ticket/${T}`, 'board', 'cold: the ticket over Board');
  assert.equal(await title(), 'Board');
  assert.deepEqual(await state(), { page: '#board', depth: 1, openedHere: false });
  let n = await len();
  await p.click('#drawer-close');
  await closed('board');
  assert.equal(await len(), n, 'closed in place: no entry added');

  // a peek opened inside a cold-loaded peek closes in place, never through history outside the visit
  await load(`#ticket/${T}`);
  await peekOver(`ticket/${T}`, 'board', 'cold: the ticket over Board');
  await clickWhen('#drawer a[href="#wave/1"]');
  await peekOver('wave/1', 'board', 'the wave over Board');
  assert.deepEqual(await state(), { page: '#board', depth: 2, openedHere: false });
  n = await len();
  await p.click('#drawer-close');
  await closed('board');
  assert.equal(await len(), n, 'closed in place: history.length unchanged');

  // 2d: the Loop's tabs are entries (lt); a fresh #loop opens on Observe
  const tab = () => p.ev("document.querySelector('#loop-tabs [aria-selected=\"true\"]')?.dataset.tab");
  await go('#loop');
  await onPage('loop');
  assert.equal(await tab(), 'observe');
  await p.click('#loop-tabs [data-tab="orient"]');
  await until(async () => await p.ev("location.hash === '#loop?lt=orient'") && await tab() === 'orient', 'Orient, in the URL');
  await back();
  await until(async () => await p.ev("location.hash === '#loop'") && await tab() === 'observe', 'Back: Observe');
  await forward();
  await until(async () => await tab() === 'orient', 'Forward: Orient');
  await go('#overview');
  await onPage('overview');
  await go('#loop');
  await onPage('loop');
  assert.equal(await tab(), 'observe', 'a fresh #loop opens on Observe: the tab is not remembered');

  // 2e: an open question's link on Goals: the question's side peek with its card (kit-766), one new entry;
  // Back returns to Goals
  // (kit-715: i, a question's view open in the Inbox tab, in the head)
  const onInbox = (page, i = null) => until(async () => JSON.stringify(await shown()) === JSON.stringify([page]) && await p.ev(`location.hash === ${JSON.stringify(`#${page}?th=inbox${i ? `&i=${i}` : ''}`)} && document.body.classList.contains('threads-open') && document.querySelector('#th-tabs [role="tab"][data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && !document.getElementById('th-inbox').hidden && getComputedStyle(document.getElementById('threads')).transform === 'none'`), `${page} with the panel on Inbox, at rest`);
  await go('#goals');
  await onPage('goals');
  n = await len();
  await p.click(`#goals a[href="#q/${ids.goalQ}"]`);
  await until(() => p.ev(`location.hash === ${JSON.stringify(`#goals?p=${encodeURIComponent(`q/${ids.goalQ}`)}`)} && DRAWER.kind === 'q' && !document.getElementById('drawer').hidden && !!document.querySelector(${JSON.stringify(`#drawer-body [id="p-q-${ids.goalQ}"]`)})`), 'the peek with its card');
  assert.equal(await len(), n + 1, 'one new entry');
  assert.deepEqual(await shown(), ['goals'], 'Goals alone, under the peek');
  await back();
  await onPage('goals');

  // a review: over the Inbox tab it was opened from (over Overview), × goes Back; cold, it closes to
  // #overview?th=inbox (kit-100)
  const reviewing = (page) => until(async () => await p.ev("!document.querySelector('#review-view').hidden && document.querySelector('main').classList.contains('reviewing')") && JSON.stringify(await shown()) === JSON.stringify([page]), `the review over ${page}`);
  await go('#overview?th=inbox');
  await onInbox('overview');
  // the question's card is hidden until its row is pressed, once the row is at rest
  const qrow = `#tl-list [data-feed="q:${ids.review}"]`;
  await until(() => p.ev(`(() => { const e = document.querySelector(${JSON.stringify(qrow)}); if (!e) return false; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = window.__rowAt; window.__rowAt = k; return was === k; })()`), 'the review question\'s row at rest');
  await p.click(qrow);
  await until(() => p.ev(`!!document.querySelector('[data-open-review="${ids.review}"]') && document.querySelector('[data-open-review="${ids.review}"]').getClientRects().length > 0`), 'the review question\'s card shown');
  await p.click(`[data-open-review="${ids.review}"]`);
  await reviewing('overview');
  assert.equal(await p.ev('location.hash'), `#review/${ids.review}`);
  await until(() => p.ev("!!document.querySelector('#review-view [data-rv-close]')"), 'the review\'s close button');
  const nRv = await len();
  await p.click('#review-view [data-rv-close]');
  // (kit-715: the review question's view, opened from its row, is the entry Back returns to)
  await onInbox('overview', ids.review);
  assert.equal(await p.ev("document.querySelector('#review-view').hidden"), true);
  assert.equal(await len(), nRv, '× closes the review by Back: no entry added');
  await load(`#review/${ids.review}`);
  await until(() => p.ev("!document.querySelector('#review-view').hidden"), 'cold: the review');
  await until(() => p.ev("!!document.querySelector('#review-view [data-rv-close]')"), 'the review\'s close button');
  await p.click('#review-view [data-rv-close]');
  await onInbox('overview');
  // the panel closed, so the remembered panel (kit-89) doesn't open over the visits below
  await p.click('#th-close');
  await until(() => p.ev("location.hash === '#overview' && !document.body.classList.contains('threads-open')"), 'the panel closed');

  // the viewer, each case in a visit of its own (see the note below): opened on Overview, closed
  // back to it; cold, over Library and closed to #library
  // Note: the viewer's frame is navigated again on a second open in one visit, which adds a frame
  // entry to the joint history, so a close by Back (today's leaveArtifact) steps the frame back
  // instead; that is today's viewer code, not the router's, and is left to its own ticket.
  await load('#overview');
  await linkOn('overview', '#artifact/main/no-such');
  await until(async () => await p.ev("!document.querySelector('#artifact-view').hidden") && JSON.stringify(await shown()) === '["overview"]', 'the viewer over Overview');
  assert.deepEqual(await state(), { page: '#overview', depth: 1, openedHere: true });
  await p.click('#av-close');
  await onPage('overview');
  assert.equal(await p.ev("document.querySelector('#artifact-view').hidden"), true);
  await load('#artifact/main/no-such');
  await until(async () => await p.ev("!document.querySelector('#artifact-view').hidden") && JSON.stringify(await shown()) === '["library"]', 'cold: the viewer over Library');
  await p.click('#av-close');
  await onPage('library');
});

// The thread layer on pages (spec §5, done-when 2f, the Edge cases): a thread's subject has a page
// head; a #talk/ link opens its card over that page (its entry's stamp changed in place, no entry
// added), closing follows closeTarget; the Threads panel's row goes to the page; a pin keeps it; pins are
// drawn for the page shown.
test('threads on pages', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, dt, size, load, reload, shown, onPage } = await pagesFixture(t, 'threads');
  const T = ids.ticket;
  // started through the owner channel (no role), as test/dashboard.test.mjs starts them
  const thread = (text, subject) => dt(['thread', 'new', text, '--subject', JSON.stringify(subject)], null).split('\n')[0];
  const TT = thread('About the small ticket', { kind: 'item', ref: `ticket:${T}` });
  const TO = thread('On Orient', { kind: 'page', view: '#loop/orient', at: { x: 0.5, y: 0.1 } });
  const TM = thread('On the sensors', { kind: 'page', view: '#monitoring', at: { x: 0.5, y: 0.1 } });
  const TG = thread('On a ticket gone', { kind: 'item', ref: 'ticket:no-such-ticket' });
  const TB = thread('On the Board', { kind: 'page', view: '#board', at: { x: 0.5, y: 0.9 } });
  const state = async () => JSON.parse(await p.ev('JSON.stringify(history.state)'));
  const len = () => p.ev('history.length');
  const go = (hash) => p.ev(`location.hash = ${JSON.stringify(hash)}`);
  const back = () => p.ev('history.back()');
  const hash = () => p.ev('location.hash');
  const cardOn = (id) => p.ev(`!document.getElementById('tl-card').hidden && document.getElementById('tl-card').dataset.key === ${JSON.stringify(id)}`);
  const cardShut = () => p.ev(`document.getElementById('tl-card').hidden`);
  const loaded = () => until(() => p.ev(`[${JSON.stringify([TT, TO, TM, TG, TB])}].flat().every((id) => TL.threads.some((x) => x.id === id))`), 'the threads read in');
  // the card open at #talk/<id>, over this page alone (and routed: the entry stamped with that page)
  const cardOver = (id, page, what) => until(async () => await cardOn(id) && await p.ev(`location.hash === ${JSON.stringify(`#talk/${id}`)} && history.state?.page?.split('?')[0] === ${JSON.stringify(`#${page}`)}`) && JSON.stringify(await shown()) === JSON.stringify([page]), what);
  const shut = (page, what) => until(async () => await cardShut() && await hash() === `#${page}` && JSON.stringify(await shown()) === JSON.stringify([page]), what);
  const linkOn = async (page, href) => {
    await p.ev(`(() => { const a = document.createElement('a'); a.id = 't-link'; a.href = ${JSON.stringify(href)}; a.textContent = 'a link'; document.querySelector('#t-link')?.remove(); document.querySelector(${JSON.stringify(`#${page}`)}).prepend(a); })()`);
    await p.click('#t-link');
  };
  const tcard = `#board [data-subject="ticket:${T}"]`;
  // the card's box within 400px of the ticket card's
  const gap = () => p.ev(`(() => { const a = document.getElementById('tl-card').getBoundingClientRect(), b = document.querySelector(${JSON.stringify(tcard)}).getBoundingClientRect(); return Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom)); })()`);
  const pinned = (id) => p.ev(`[...document.querySelectorAll('#tl-pins .tl-pin')].some((b) => b.dataset.tlPin === ${JSON.stringify(id)})`);

  await size(1440, 900);

  // 2f: a talk/ link on Goals: one entry, over Board, the card beside the ticket
  await load('#goals');
  await loaded();
  let n = await len();
  await linkOn('goals', `#talk/${TT}`);
  await cardOver(TT, 'board', 'the card over Board');
  assert.equal(await len(), n + 1, 'the talk/ link adds one entry');
  // since kit-89 (spec §2.5) the subject's page head carries the card's thread (t)
  assert.deepEqual(await state(), { page: `#board?t=${TT}`, depth: 1, openedHere: true }, "its stamp's page is the subject's");
  await until(async () => await gap() <= 400, 'the card beside the ticket');
  // a reload reopens it over Board
  await reload();
  await cardOver(TT, 'board', 'reloaded: the card over Board');
  // × goes Back to Goals (closeTarget)
  n = await len();
  await p.click('[data-tl-close]');
  await shut('goals', '× back to Goals');
  assert.equal(await len(), n, 'closed by Back: no entry added');
  // Back from a fresh open: Goals, and the card closed (spec-3 F3-2)
  await linkOn('goals', `#talk/${TT}`);
  await cardOver(TT, 'board', 'the card over Board again');
  await back();
  await shut('goals', 'Back: Goals, the card closed');

  // cold: over Board, × in place to #board
  await load(`#talk/${TT}`);
  await cardOver(TT, 'board', 'cold: the card over Board');
  assert.deepEqual(await state(), { page: `#board?t=${TT}`, depth: 1, openedHere: false });
  n = await len();
  await p.click('[data-tl-close]');
  await shut('board', 'cold ×: #board');
  assert.equal(await len(), n, 'closed in place');

  // page subjects, through the router's redirects: #loop/orient is the Loop on Orient, #monitoring is Sensors
  await go('#overview');
  await onPage('overview');
  await linkOn('overview', `#talk/${TO}`);
  await cardOver(TO, 'loop', 'the Orient thread over the Loop');
  assert.equal((await state()).page, `#loop?lt=orient&t=${TO}`);
  assert.equal(await p.ev("document.querySelector('#loop-tabs [aria-selected=\"true\"]')?.dataset.tab"), 'orient', 'on Orient');
  await p.click('[data-tl-close]');
  await shut('overview', '× back to Overview');
  await linkOn('overview', `#talk/${TM}`);
  await cardOver(TM, 'sensors', 'the Sensors thread over Sensors');
  assert.equal((await state()).page, `#sensors?t=${TM}`);
  await p.click('[data-tl-close]');
  await shut('overview', '× back to Overview');
  // a subject not drawn: since kit-89 (spec §2.4, §2.5) an in-panel thread, so the link opens the Threads panel
  // on it over the page it was clicked on, the recorded page head given th and t
  await linkOn('overview', `#talk/${TG}`);
  await until(async () => await cardOn(TG) && await p.ev(`location.hash === ${JSON.stringify(`#talk/${TG}`)} && history.state?.page === ${JSON.stringify(`#overview?th=open&t=${TG}`)} && !!document.querySelector('#th-card-slot > #tl-card.in-panel')`) && JSON.stringify(await shown()) === '["overview"]', 'a thread on a ticket not drawn, in the panel over Overview');
  // closed by the panel's × (kit-89 T3: a nav to a head without keys would carry the remembered panel)
  await until(() => p.ev("getComputedStyle(document.getElementById('threads')).transform === 'none'"), 'the panel at rest');
  await p.click('#th-close');
  await until(async () => await cardShut() && await hash() === '#overview' && !(await p.ev("document.body.classList.contains('threads-open')")), 'the panel and the card closed, on Overview');

  // the Threads panel's list on Overview: the row is one entry to Board's head with the thread (t) and the panel kept (th)
  // (Overview made the newest entry, none ahead of it, so the one entry shows in history.length)
  await go('#goals');
  await onPage('goals');
  await go('#overview');
  await onPage('overview');
  await until(() => p.ev(`!document.body.classList.contains('threads-open') && ${STEADY('#inbox-btn')}`), 'the Inbox button at rest, the panel closed');
  await p.click('#inbox-btn');
  // the button opens the panel on its Inbox tab (kit-100): the Threads tab lists it
  await until(() => p.ev(`location.hash.endsWith('th=inbox') && ${PANEL_STILL}`), 'the panel on Inbox, at rest');
  await p.click(THREADS_TAB);
  await until(() => p.ev(`document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none' && !!document.querySelector('#tl-list [data-tl-open="${TT}"]')`), 'the Threads panel, at rest, lists it');
  await until(() => p.ev(STEADY(`#tl-list [data-tl-open="${TT}"]`)), 'the row at rest');
  n = await len();
  await p.click(`#tl-list [data-tl-open="${TT}"]`);
  // kit-712: the row keeps the th in force, th=threads from the filter's press (th=open was the Threads tab's)
  // since kit-89 (spec §2.4, §2.5) the row's entry is Board's head with the thread (t) and, above 900px, the
  // panel kept open (th); its × takes t away, a new entry, the panel staying on the list
  try { await until(async () => await cardOn(TT) && await hash() === `#board?th=threads&t=${TT}` && JSON.stringify(await shown()) === '["board"]', 'the panel row opens it over Board'); } catch (e) {
    e.message += `; at ${await hash()}, card ${await cardOn(TT)}, shown ${JSON.stringify(await shown())}, entries ${await len()} of ${n}`;
    throw e;
  }
  assert.equal(await len(), n + 1, 'the row adds one entry');
  await until(async () => await gap() <= 400, 'the card beside the ticket');
  n = await len();
  await p.click('[data-tl-close]');
  await until(() => cardShut(), 'closed');
  assert.equal(await hash(), '#board?th=threads', 'closed on Board, t gone');
  assert.equal(await len(), n + 1, 'one entry: t taken away');
  // closed by its × (kit-89 T3: a nav to a head without keys would carry the remembered panel)
  await p.click('#th-close');
  await until(async () => await hash() === '#board' && !(await p.ev("document.body.classList.contains('threads-open')")) && await p.ev("getComputedStyle(document.querySelector('.main')).marginRight === '0px'"), 'the panel closed, Board at rest');

  // pins: the ticket thread's on Board; a pin keeps the page and opens the card; none on Overview
  await until(() => pinned(TT), "the ticket thread's pin on Board");
  n = await len();
  await p.click(`#tl-pins [data-tl-pin="${TT}"]`);
  await until(() => cardOn(TT), 'the pin opens the card');
  assert.equal(await hash(), '#board', 'the pin keeps the page');
  assert.equal(await len(), n, 'and adds no entry');
  await p.click('[data-tl-close]');
  await until(() => cardShut(), 'closed');

  // a card opened from outside a route closes in place, even over a #talk/ entry (review T4-1): with
  // #talk/<TT> open over Board, B's pin opens B's card; its × moves no history and leaves the hash
  await go(`#talk/${TT}`);
  await cardOver(TT, 'board', 'the ticket thread over Board');
  await until(() => pinned(TB), "the Board thread's pin");
  n = await len();
  // clicked on the pin itself (the open card may lie over it)
  await p.ev(`document.querySelector('#tl-pins [data-tl-pin="${TB}"]').click()`);
  await until(() => cardOn(TB), "B's card, from its pin");
  await p.click('[data-tl-close]');
  await until(() => cardShut(), "B's card closed");
  assert.equal(await hash(), `#talk/${TT}`, 'the hash unchanged');
  assert.equal(await len(), n, 'history.length unchanged');
  assert.deepEqual(await shown(), ['board'], 'still on Board');

  await go('#overview');
  await onPage('overview');
  assert.equal(await pinned(TT), false, 'no pin for it on Overview, redrawn on the page change');
});
