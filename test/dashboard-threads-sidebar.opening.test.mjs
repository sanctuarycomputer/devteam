// The Threads panel (kit-89): opening threads, reload and Back (split from test/dashboard-threads-sidebar.test.mjs, kit-226).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture, until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { soonIn, STEADY, FRAMES, goalArgs, idOf, open, IS_OPEN, AT_REST, ROW, CARD, IN_PANEL, FLOATING, STORE } from './lib/dashboard-threads-sidebar-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// shut and still: the panel slides out and .main's margin slides back over --dur, and each one's transitionend
// re-places a floating card (tlReplace, tlDraw), so a click aimed before then lands where the card was (spec-1 S4)
const PANEL_SHUT = `(!${IS_OPEN} && document.getElementById('threads').getAnimations().length === 0 && document.querySelector('.main').getAnimations().length === 0)`;
const stored = (v) => JSON.stringify(v === null ? null : JSON.stringify(v));

test('opening threads', { skip: SKIP, timeout: 600000 }, async (t) => {
  const F = threadsFixture('threads-open');
  const G2 = F.sup(goalArgs('Self-serve billing', 2, F.goal)).split('\n')[0].trim();
  // A: no subject, with a question asked in it (in the panel)
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  const QA = F.sup(['thread', 'ask', A, '--question', 'Which colour?', '--goal', F.goal, '--stake', '1', '--urgency', '1', '--off-subject', 'a question after the reply']).split('\n')[0].trim();
  // G: on the first goal (floating, beside its pin on Goals)
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  // X: on a ticket the project doesn't have (its subject gone: in the panel)
  const X = idOf(F.owner(['thread', 'new', 'About a ticket', '--subject', JSON.stringify({ kind: 'item', ref: 'ticket:kit-gone' })]));
  const { p, soon, size } = await open(t, F, '#overview?th=open');
  const isOpen = "document.body.classList.contains('threads-open')";
  const atRest = `${isOpen} && getComputedStyle(document.getElementById('threads')).transform === 'none'`;
  const row = (id) => `document.querySelector('#tl-list [data-tl-open="${id}"]')`;
  const card = "document.getElementById('tl-card')";
  const inPanel = (id) => `(!!document.querySelector('#th-card-slot > #tl-card.in-panel') && !${card}.hidden && ${card}.dataset.key === '${id}')`;
  const floating = (id) => `(${card}.parentElement?.id === 'tl' && !${card}.hidden && !${card}.classList.contains('in-panel') && ${card}.dataset.key === '${id}')`;
  const seen = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0; })()`;
  const go = async (hash, what) => { await p.ev(`location.hash = ${JSON.stringify(hash)}; void 0`); await soon(`location.hash === ${JSON.stringify(hash)}`, what); };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  // A's row: the thread in the panel, one #tl-card moved into the slot
  await soon(`${atRest} && !!${row(A)}`, 'the panel on the list');
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`location.hash === '#overview?th=open&t=${A}' && ${inPanel(A)}`, 'A in the panel');
  assert.match(await p.ev("document.getElementById('tl-c-turns').textContent"), /Here, I think\./, "A's turns");
  // kit-95: the composer says Reply once a thread has a turn (the mock's word), Message on a new one
  assert.equal(await p.ev("document.getElementById('tl-c-text').placeholder"), 'Reply', 'a thread with turns: Reply');
  await soon("document.activeElement?.matches('#th-pane [data-tl-back]')", 'the focus on the back arrow');
  // A asks: its question is in the bar, the composer and Resolve under Ask about this (kit-716)
  await soon(`!!document.querySelector('#tl-c-bar #t-qa-${QA}')`, 'the question in the bar');
  await p.click('#tl-c-bar [data-qa-chat]');
  await soon(`${seen('#tl-c-text')}`, 'the reply side');
  assert.deepEqual(await p.ev(`[${seen('#tl-c-text')}, ${seen('#tl-c-title')}, ${seen('#tl-card [data-tl-close]')}, ${seen('#tl-c-acts [data-tl-resolve]')}, ${card}.getAttribute('role'), ${seen('#ask-threads')}, document.querySelectorAll('#tl-card').length]`),
    [true, false, false, true, null, false, 1], 'the composer and Resolve shown; its title, its × and the terminal ask hidden; no role; one card');
  assert.equal(await p.ev("document.querySelector('#th-pane [data-tl-back]').getAttribute('aria-label')"), 'Back to the threads');
  assert.match(await p.ev("document.getElementById('th-pane').textContent"), /Where do we start\?/, "the pane's row carries the title");
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && !!${row(A)} && document.activeElement === ${row(A)} && ${card}.hidden`, "the list, the focus on A's row");

  // Review Focus 1: typing in the in-panel composer across the 10 s render and a threads poll
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`${inPanel(A)} && document.activeElement?.matches('[data-tl-back]')`, 'A again');
  await soon(`!!document.querySelector('#tl-c-bar #t-qa-${QA}')`, 'the question in the bar');
  await p.click('#tl-c-bar [data-qa-chat]');
  await p.ev("document.getElementById('tl-c-text').focus()");
  await p.type('half a thought');
  await p.ev("document.getElementById('tl-c-text').setSelectionRange(4, 4); window.__threadsRead = 0; void 0");
  await pause(11000);
  await soon('window.__threadsRead > 0', 'a read of the threads after the wait');
  await p.ev(FRAMES);
  assert.deepEqual(await p.ev("[document.getElementById('tl-c-text').value, document.getElementById('tl-c-text').selectionStart, document.activeElement?.id]"), ['half a thought', 4, 'tl-c-text'], 'words, caret and focus kept');
  await p.ev("(() => { const ta = document.getElementById('tl-c-text'); ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.blur(); })()");

  // A's question in the panel: its words are its own, the Inbox's copy (in the panel's Inbox tab, kit-100) untouched
  // (Back from the chat to the question, kit-716)
  await p.click('#tl-c-bar [data-qa-back]');
  const qBox = `#tl-c-bar #t-qa-${QA} textarea[data-q="${QA}"]`;
  await soon(`!!document.querySelector('${qBox}') && !!document.querySelector('#th-inbox textarea[data-q="${QA}"]')`, 'both copies of the question');
  await p.ev(`document.querySelector('${qBox}').focus()`);
  await p.type('panel words');
  await p.ev('window.__threadsRead = 0; void 0');
  await soon('window.__threadsRead > 0', 'a read of the threads');
  await pause(700);
  assert.deepEqual(await p.ev(`[document.querySelector('${qBox}').value, document.querySelector('#th-inbox textarea[data-q="${QA}"]').value]`), ['panel words', ''], "the panel's words kept, the Inbox's copy unchanged");
  await p.ev(`(() => { const b = document.querySelector('${qBox}'); b.value = ''; b.blur(); })()`);
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && !!${row(X)}`, 'the list');

  // X (its subject gone) opens in the pane
  await soon(STEADY(`#tl-list [data-tl-open="${X}"]`), `X's row at rest`);
  await p.click(`#tl-list [data-tl-open="${X}"]`);
  await soon(`location.hash === '#overview?th=open&t=${X}' && ${inPanel(X)}`, 'X in the panel');
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && ${card}.hidden`, 'the list');

  // on Goals, a Shift+click on the second goal: a floating draft beside it; sent, it is listed with its pin, clear of the panel
  await go('#goals?th=open', 'Goals with the panel');
  const g2 = `#goals-list [data-subject="goal:${G2}"] h4`;
  await soon(`${atRest} && getComputedStyle(document.querySelector('.main')).marginRight === '380px' && !!document.querySelector('${g2}')`, 'Goals at rest beside the panel');
  const at = await p.at(g2);
  await p.hold('Shift', true);
  await p.move(at.x, at.y, 8);
  await soon("!document.getElementById('tl-cursor').hidden", 'the pin');
  await p.clickAt(at.x, at.y, 8);
  await p.hold('Shift', false);
  await soon(`TL.draft?.subject?.ref === 'goal:${G2}' && ${card}.parentElement?.id === 'tl' && !${card}.hidden && document.activeElement?.id === 'tl-c-text'`, 'a floating draft beside it');
  await p.type('hello');
  await p.key('Enter', 2);
  const N = await soon(`TL.threads.find((x) => x.subject?.ref === 'goal:${G2}' && !String(x.id).startsWith('pending-') && !x.pending)?.id`, 'the new thread read');
  await soon(`!!${row(N)}?.querySelector('.pinchip') && ${row(N)}.querySelector('.pinchip').textContent === String(tPins(TL.threads).find((g) => g.ids.includes('${N}')).n) && /Goals/.test(${row(N)}.querySelector('.th-where').textContent)`, 'listed with its pin number');
  await soon(`${floating(N)} && ${card}.getBoundingClientRect().right <= innerWidth - 380`, 'its card clear of the panel');
  await p.click('#tl-card [data-tl-close]');
  await soon(`${card}.hidden`, 'closed');

  // from Overview, G's row: one entry to Goals with the panel kept, the goal in view, its card floating
  await go('#overview?th=open', 'Overview with the panel');
  await soon(`${atRest} && !!${row(G)}`, "G's row");
  await soon(STEADY(`#tl-list [data-tl-open="${G}"]`), 'the row at rest');
  const len = await p.ev('history.length');
  await p.click(`#tl-list [data-tl-open="${G}"]`);
  await soon(`location.hash === '#goals?th=open&t=${G}' && ${floating(G)}`, "G's card on Goals");
  assert.equal(await p.ev('history.length'), len + 1, 'one entry');
  await soon(`(() => { const r = document.querySelector('#goals-list [data-subject="goal:${F.goal}"]').getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; })()`, 'the goal in view');
  await soon(`${row(G)}?.getAttribute('aria-current') === 'true' && document.activeElement === ${row(G)}`, "its row marked, the focus on it");
  await p.ev('history.back()');
  await soon(`location.hash === '#overview?th=open' && ${card}.hidden && ${isOpen}`, 'Back: Overview, the panel on the list');

  // at 720x800 the row closes the panel and the card shows
  await size(720, 800);
  await soon(`innerWidth === 720 && ${atRest} && !!${row(G)}`, 'the panel at 720');
  await soon(STEADY(`#tl-list [data-tl-open="${G}"]`), 'the row at rest');
  await p.click(`#tl-list [data-tl-open="${G}"]`);
  await soon(`location.hash === '#goals?t=${G}' && !${isOpen} && ${floating(G)} && getComputedStyle(${card}).display !== 'none'`, 'the panel closed, the card shown');
  await go('#overview', 'Overview');
  await soon(`${card}.hidden`, 'the card closed with its t');
  await size(1440, 900);

  // + : an in-panel draft, the URL unchanged; Send makes it its thread (a new entry), words typed after kept
  await go('#overview?th=open', 'the panel');
  await soon(`innerWidth === 1440 && ${atRest} && !!document.querySelector('#th-pane [data-thf="resolved"]')`, 'the list at 1440');
  await soon(STEADY('#threads [data-tl-new]'), '+ at rest');
  // kit-712: Resolved's count is drawn only when there is one (none: no number)
  const resolvedN = Number(await p.ev("document.querySelector('#th-pane [data-thf=\"resolved\"] .n')?.textContent ?? 0"));
  await p.click('#threads [data-tl-new]');
  await soon(`document.activeElement?.id === 'tl-c-text' && !!document.querySelector('#th-card-slot > #tl-card.in-panel') && !${card}.hidden`, 'an in-panel draft, focused');
  assert.equal(await p.ev('location.hash'), '#overview?th=open', 'the URL unchanged');
  assert.equal(await p.ev("document.getElementById('tl-c-text').placeholder"), 'Message', 'a new thread: Message (kit-95)');
  assert.match(await p.ev("document.getElementById('th-pane').textContent"), /New thread/, 'its row says New thread');
  const len2 = await p.ev('history.length');
  await p.type('new one');
  await p.key('Enter', 2);
  await p.type('second');
  const N2 = await soon("(/[?&]t=([^&]+)/.exec(location.hash) || [])[1]", 't added');
  assert.equal(await p.ev('history.length'), len2 + 1, 'a new entry');
  await p.ev(FRAMES);
  assert.deepEqual(await p.ev("[document.activeElement?.id, document.getElementById('tl-c-text').value]"), ['tl-c-text', 'second'], 'the focus and the words kept');
  assert.ok(await p.ev(inPanel(N2)), 'the thread in the panel');
  await p.ev("(() => { const ta = document.getElementById('tl-c-text'); ta.value = ''; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.blur(); })()");
  await soon(`TL.threads.some((x) => x.id === '${N2}' && !x.pending)`, 'the thread read');
  await p.click('#tl-c-acts [data-tl-resolve]');
  await soon("!!document.querySelector('#tl-card [data-tl-resolve-go]')", 'the resolve form');
  await p.click('#tl-card [data-tl-resolve-go]');
  await soon(`${inPanel(N2)} && !!document.querySelector('#tl-c-acts [data-tl-reopen]')`, 'resolved, still shown, with Reopen');
  await p.ev('history.back()');
  await soon(`location.hash === '#overview?th=open' && ${card}.hidden && Number(document.querySelector('#th-pane [data-thf="resolved"] .n')?.textContent) === ${resolvedN + 1}`, 'Back: the list, one more resolved');

  // + over a thread open in the panel: one press of the arrow leaves both, to the list, the focus on its row;
  // and while the draft is up, a route that keeps the thread's t doesn't put the thread back
  await go(`#overview?th=open&t=${A}`, 'A in the panel');
  await soon(`${atRest} && ${inPanel(A)}`, 'A shown');
  await soon(STEADY('#threads [data-tl-new]'), '+ at rest');
  await p.click('#threads [data-tl-new]');
  await soon(`document.activeElement?.id === 'tl-c-text' && ${card}.dataset.key === 'new:none' && /New thread/.test(document.getElementById('th-pane').textContent)`, 'a + draft over A');
  await p.ev('thRoute(); void 0');
  await p.ev(FRAMES);
  assert.equal(await p.ev(`${card}.dataset.key`), 'new:none', 'a route keeping t leaves the draft');
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && !!${row(A)} && document.activeElement === ${row(A)} && ${card}.hidden`, "one press: the list, the focus on A's row");
  assert.equal(await p.ev("!!document.querySelector('#th-pane [data-tl-back]')"), false, 'no draft left');

  // between 901px and 1019px a floating card is still clear of the open panel: a draft on a spot 200px in,
  // whose card would go to the spot's right
  await size(960, 800);
  await go('#goals?th=open', 'Goals at 960');
  await soon(`innerWidth === 960 && ${atRest}`, 'the panel at 960');
  await p.ev("tlStart({ subject: { kind: 'page', view: '#goals', at: { x: 0, y: 0 } }, title: 'A spot', x: 200, y: 200 }); void 0");
  await soon(`${card}.parentElement?.id === 'tl' && !${card}.hidden && !${card}.classList.contains('in-dock') && !${card}.classList.contains('sheet')`, 'a floating draft at 960');
  await p.ev(FRAMES);
  const right = await p.ev(`${card}.getBoundingClientRect().right`);
  assert.ok(right <= 960 - 380, `clear of the panel at 960: its right edge ${right}`);
  await p.ev('tlClose(); void 0');
  await soon(`${card}.hidden`, 'closed');
  await go('#overview?th=open', 'Overview');
  await size(1440, 900);

  // at 720x800 with the panel open, Pin closes the panel first and starts pin mode
  await size(720, 800);
  await soon(`innerWidth === 720 && ${atRest}`, 'the panel at 720');
  await soon(STEADY('#tl-pinbtn'), 'Pin at rest');
  await p.click('#tl-pinbtn');
  await soon(`!${isOpen} && location.hash === '#overview' && TL.pin && document.getElementById('tl-pinbtn').getAttribute('aria-pressed') === 'true'`, 'the panel closed, pin mode on');
  await p.key('Escape');
  await soon('!TL.pin', 'pin mode off');
  await size(1440, 900);

  // a #talk/ link to A, on Board: the panel open on A over Board
  await go('#board', 'Board');
  await soon(`innerWidth === 1440 && !${isOpen}`, 'Board, the panel closed');
  await p.ev(`location.hash = '#talk/${A}'; void 0`);
  await soon(`${isOpen} && ${inPanel(A)} && history.state?.page === '#board?th=open&t=${A}'`, 'the panel on A over Board');
  // closed by its × first: a nav to a head without keys would carry the remembered panel (T3, spec §2.5)
  await soon(STEADY('#th-close'), '× at rest');
  await p.click('#th-close');
  await soon(`!${isOpen}`, 'the panel closed');
  await go('#overview', 'Overview');
  await soon(`!${isOpen} && ${card}.hidden`, 'closed');

  // a floating card with no box on screen: in the corner, beside the open panel; hidden while the panel covers the page
  await go(`#overview?th=open&t=${G}`, 'G on Overview');
  await soon(`${atRest} && ${floating(G)} && ${card}.classList.contains('in-dock')`, 'in the corner');
  await soon(`(() => { const r = ${card}.getBoundingClientRect(); return r.right <= innerWidth - 380 - 16 + 0.5 && Math.abs(innerHeight - 16 - r.bottom) <= 1; })()`, 'beside the panel, 16px up');
  assert.equal(await p.ev(`getComputedStyle(${card}).bottom`), '16px');
  await size(720, 800);
  await soon(`innerWidth === 720 && getComputedStyle(${card}).display === 'none'`, 'hidden at 720 under the open panel');
  await size(1440, 900);
  await soon(`innerWidth === 1440 && getComputedStyle(${card}).display !== 'none'`, 'shown again at 1440');

  // Escape: on the panel list, the panel closes and the floating card stays
  await soon(`${atRest} && !!${row(A)}`, 'the list');
  await p.ev(`${row(A)}.focus()`);
  await p.key('Escape');
  await soon(`location.hash === '#overview?t=${G}' && !${isOpen} && ${floating(G)}`, 'the panel closed, the card kept');
  // in an in-panel thread, Escape goes back to the list, the focus on its row
  await go(`#overview?th=open&t=${A}`, 'A in the panel');
  await soon(`${atRest} && ${inPanel(A)}`, 'A shown');
  await soon(`!!document.querySelector('#tl-c-bar #t-qa-${QA}')`, 'the question in the bar');
  await p.click('#tl-c-bar [data-qa-chat]');
  await p.ev("document.getElementById('tl-c-text').focus()");
  await p.key('Escape');
  await soon(`location.hash === '#overview?th=open' && document.activeElement === ${row(A)}`, "the list, the focus on A's row");
  // in pin mode, with the focus in the panel, Escape ends pin mode first
  await p.click('#tl-pinbtn');
  await soon('TL.pin', 'pin mode');
  await p.ev("document.getElementById('tl-pinbtn').focus()");
  await p.key('Escape');
  await soon('!TL.pin', 'pin mode off');
  await p.ev(FRAMES);
  assert.equal(await p.ev(`${isOpen} && location.hash === '#overview?th=open'`), true, 'the panel still open');

  // Escape with the focus on the page, nothing else open (spec §2.9; final-1 F1)
  const blur = async () => { await p.ev('document.activeElement?.blur(); void 0'); await soon('document.activeElement === document.body', 'the focus on the page'); };
  // typed in a field on the page (outside the panel and the card): the field's, the panel stays open
  await p.ev("(() => { const i = document.createElement('input'); i.id = 'esc-probe'; document.querySelector('main').prepend(i); i.focus(); })(); void 0");
  await soon("document.activeElement?.id === 'esc-probe'", 'the focus in a page field');
  await p.key('Escape');
  await p.ev(FRAMES);
  assert.equal(await p.ev(`${isOpen} && location.hash === '#overview?th=open'`), true, 'Escape in a page field leaves the panel open');
  await p.ev("document.getElementById('esc-probe').remove(); void 0");
  // on the page: the panel closes, the focus to the Inbox button
  await blur();
  await p.key('Escape');
  await soon(`!${isOpen} && location.hash === '#overview' && document.activeElement === document.querySelector('.pagebar .tt')`, 'Escape from the page closed the panel, the focus on the Inbox button');
  // a floating card open, the focus on the page: the card closes, t gone, a new entry
  await go(`#goals?t=${G}`, 'G on Goals');
  await soon(`!${isOpen} && ${floating(G)}`, "G's card beside its pin");
  await blur();
  await p.key('Escape');
  await soon(`location.hash === '#goals' && ${card}.hidden`, 'Escape from the page closed the card, t gone');
  // a new entry, as its ×: Back is the card again
  await p.ev('history.back(); void 0');
  await soon(`location.hash === '#goals?t=${G}' && ${floating(G)}`, 'Back: the card again');
  // the card first, then the panel: both open, two presses
  await go(`#goals?th=open&t=${G}`, 'G on Goals, the panel open');
  await soon(`${atRest} && ${floating(G)}`, 'the panel and the card');
  await blur();
  await p.key('Escape');
  // and routed: the hash and the card change at once, TH.t only once the hashchange has routed; an Escape before
  // that would close the panel onto the card's t (#goals?t=G)
  await soon(`location.hash === '#goals?th=open' && ${card}.hidden && ${isOpen} && TH.t === null`, 'the card first, routed');
  await blur();
  await p.key('Escape');
  await soon(`location.hash === '#goals' && !${isOpen}`, 'then the panel');
});

test('reload and Back', { skip: SKIP, timeout: 600000 }, async (t) => {
  const F = threadsFixture('threads-history');
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  const R = idOf(F.owner(['thread', 'new', 'A done thing']));
  F.owner(['thread', 'resolve', R, '--outcome', 'ok']);
  const { p, soon, reload, chrome, port } = await open(t, F, `#overview?th=open&t=${A}`);
  const go = async (hash, what) => { await p.ev(`location.hash = ${JSON.stringify(hash)}; void 0`); await soon(`location.hash === ${JSON.stringify(hash)}`, what); };
  const nav = async (page) => { await soon(STEADY(`.side nav.nav a[href="#${page}"]`), `the ${page} link at rest`); await p.click(`.side nav.nav a[href="#${page}"]`); };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  // AC7: a reload keeps the panel on A
  await soon(`${AT_REST} && ${IN_PANEL(A)}`, 'A in the panel');
  await reload();
  await soon(`location.hash === '#overview?th=open&t=${A}' && ${IN_PANEL(A)}`, 'reloaded: A in the panel');
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'open', t: A }), 'remembered');

  // a fresh tab on #goals, /api/threads held by its own init script (at least 3 s, then until the test lets it go,
  // so a loaded box can't end the hold before the checks): the stored keys written into its hash at once, kept
  // while the read is held, the store unchanged; A opens in the panel when the read lands
  await soon(AT_REST, 'the panel at rest before the second tab');
  const q = await chrome.newPage();
  t.after(() => q.close());
  await q.send('Page.enable');
  await q.send('Runtime.enable');
  await q.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await q.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const t0 = Date.now(); const gate = new Promise((r) => { window.__let = r; }); const rf = window.fetch; window.fetch = async (u, o) => { if (String(u).startsWith('/api/threads')) { await gate; await new Promise((r) => setTimeout(r, Math.max(0, t0 + 3000 - Date.now()))); } return rf(u, o); }; })()` });
  await q.send('Page.navigate', { url: `http://127.0.0.1:${port}/#goals` });
  const soonQ = soonIn(q, 30000);
  await soonQ(`typeof DATA === "object" && DATA !== null && location.hash === '#goals?th=open&t=${A}'`, 'the remembered keys in the new tab');
  assert.deepEqual(await q.ev(`[TL.have, location.hash, ${STORE}, document.body.classList.contains('threads-open')]`), [0, `#goals?th=open&t=${A}`, JSON.stringify({ th: 'open', t: A }), true], 'held: t kept, the store unchanged, the panel open');
  await pause(1000);
  assert.deepEqual(await q.ev(`[TL.have, location.hash, ${STORE}]`), [0, `#goals?th=open&t=${A}`, JSON.stringify({ th: 'open', t: A })], 'still held, still kept');
  await q.ev('window.__let(); void 0');
  await soonQ(`TL.have > 0 && ${IN_PANEL(A)} && location.hash === '#goals?th=open&t=${A}'`, 'A in the panel once the read lands');
  // the tab closed, not only its socket: close() only drops the socket, and a tab left open can keep the first
  // behind it (CI: the first tab still hidden, 'the first tab in front'); closed, the first tab is the only one
  await q.send('Page.close');
  q.close();
  // the first tab in front again: a tab behind another runs no transitions after a reload
  await p.send('Page.bringToFront');
  await soon(`document.visibilityState === 'visible' && ${AT_REST}`, 'the first tab in front, the panel at rest');
  await p.ev(FRAMES);
  await soon(STEADY('#th-pane [data-tl-back]'), 'the back arrow at rest');

  // after opening a thread from the list, Back shows the list; Back after the back arrow reopens the thread
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && !!${ROW(A)}`, 'the list');
  // (kit-713: Back draws the feed and puts its scroll back: the row is pressed once it is at rest)
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), "A's row at rest");
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`location.hash === '#overview?th=open&t=${A}' && ${IN_PANEL(A)}`, 'A from the list');
  await p.ev('history.back()');
  await soon(`location.hash === '#overview?th=open' && ${AT_REST} && !!${ROW(A)} && ${CARD}.hidden`, 'Back: the list');
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`${IN_PANEL(A)}`, 'A again');
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#overview?th=open' && !!${ROW(A)}`, 'the arrow: the list');
  await p.ev('history.back()');
  await soon(`location.hash === '#overview?th=open&t=${A}' && ${IN_PANEL(A)}`, 'Back after the arrow: A again');

  // × then a nav click: closed; the focus back on .tt; opening by .tt focuses the selected tab
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`location.hash === '#overview' && !${IS_OPEN} && ${STORE} === null && ${PANEL_SHUT}`, 'closed, nothing remembered, at rest');
  await soon("document.activeElement === document.querySelector('.pagebar .tt')", 'the focus on .tt');
  await nav('goals');
  await soon(`location.hash === '#goals' && !${IS_OPEN}`, 'Goals, still closed');
  // with the panel open on the list, a nav click carries th=open
  await soon(STEADY('.pagebar .tt'), 'the button at rest');
  await p.click('.pagebar .tt');
  await soon(`location.hash === '#goals?th=inbox' && ${AT_REST}`, 'the panel on Goals');
  assert.equal(await p.ev("document.activeElement?.closest('#th-tabs [role=\"tab\"]')?.getAttribute('aria-selected')"), 'true', 'the focus on the selected tab');
  // kit-712: the filter's Threads press (th=threads, which a nav click and a floating card then carry; was th=open)
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`location.hash === '#goals?th=threads' && ${AT_REST}`, 'the panel on Goals, on Threads');
  await nav('overview');
  await soon(`location.hash === '#overview?th=threads' && ${IS_OPEN}`, 'Overview with the panel');
  // with a floating card open and the panel open, a nav click carries th=threads only
  await soon(`${AT_REST} && !!${ROW(G)}`, "G's row");
  await soon(STEADY(`#tl-list [data-tl-open="${G}"]`), 'the row at rest');
  await p.click(`#tl-list [data-tl-open="${G}"]`);
  await soon(`location.hash === '#goals?th=threads&t=${G}' && ${FLOATING(G)}`, "G's card on Goals");
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'threads' }));
  await nav('overview');
  await soon(`location.hash === '#overview?th=threads' && ${IS_OPEN} && ${CARD}.hidden`, 'th=threads only');

  // + then Send, then Back: the list
  await soon(STEADY('#threads [data-tl-new]'), '+ at rest');
  await p.click('#threads [data-tl-new]');
  await soon("document.activeElement?.id === 'tl-c-text'", 'the draft');
  await p.type('a new one');
  await p.key('Enter', 2);
  await soon("/[?&]t=/.test(location.hash)", 't added');
  await p.ev('history.back()');
  await soon(`location.hash === '#overview?th=threads' && !!${ROW(A)} && ${CARD}.hidden`, 'Back: the list');

  // bad values dropped; t without th for an in-panel thread gets th=inbox (kit-713: was th=open)
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${STORE} === null && ${PANEL_SHUT}`, 'closed, at rest');
  await p.ev("location.hash = '#overview?th=bogus&t=BAD!'; void 0");
  await soon(`location.hash === '#overview' && !${IS_OPEN} && history.state?.page === '#overview'`, 'dropped: #overview, closed');
  await p.ev(`location.hash = '#overview?t=${A}'; void 0`);
  await soon(`location.hash === '#overview?th=inbox&t=${A}' && ${IN_PANEL(A)} && history.state?.page === '#overview?th=inbox&t=${A}'`, 'th=inbox added, A in the panel');

  // Review Focus 3: a remembered t the threads don't have: the list, t dropped
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${PANEL_SHUT}`, 'closed, at rest');
  await p.ev(`localStorage.setItem('devteam.threads.open', JSON.stringify({ th: 'open', t: 't-nope' })); void 0`);
  await nav('goals');
  await soon(`location.hash === '#goals?th=open' && ${AT_REST} && !!${ROW(A)} && ${STORE} === ${stored({ th: 'open' })}`, 'the list, t dropped');

  // a floating card's ×: a new entry without t; Back reopens it
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${PANEL_SHUT}`, 'closed, at rest');
  await go(`#goals?t=${G}`, "G's card");
  await soon(FLOATING(G), "G's card open");
  let n = await p.ev('history.length');
  await p.click('#tl-card [data-tl-close]');
  await soon(`location.hash === '#goals' && ${CARD}.hidden`, 'closed, t gone');
  assert.equal(await p.ev('history.length'), n + 1, 'a new entry');
  await p.ev('history.back()');
  await soon(`location.hash === '#goals?t=${G}' && ${FLOATING(G)}`, 'Back: the card again');
  await go('#goals', 'Goals');
  await soon(`${CARD}.hidden`, 'closed');

  // a resolved thread's t survives a reload; Reopen in the in-panel card reopens it
  await go(`#overview?th=resolved&t=${R}`, 'R');
  await soon(IN_PANEL(R), 'R in the panel');
  await reload();
  await soon(`location.hash === '#overview?th=resolved&t=${R}' && ${IN_PANEL(R)}`, 'reloaded: R in the panel');
  await soon(AT_REST, 'the panel at rest');
  await soon("!!document.querySelector('#tl-c-acts [data-tl-reopen]')", 'Reopen');
  await soon(STEADY('#tl-c-acts [data-tl-reopen]'), 'Reopen at rest');
  await p.click('#tl-c-acts [data-tl-reopen]');
  await soon(`TL.threads.find((x) => x.id === '${R}')?.status === 'open'`, 'reopened');
  await soon(IN_PANEL(R), 'still shown');
  await until(() => JSON.parse(F.owner(['thread', 'show', R, '--json'])).status === 'open', 'reopened on the server');

  // under a #talk/<G> card with the panel open, A from the list replaces the talk/ entry
  await go('#overview?th=open', 'the list');
  await p.ev(`location.hash = '#talk/${G}'; void 0`);
  await soon(`${FLOATING(G)} && ${IS_OPEN} && history.state?.page === '#goals?th=open&t=${G}'`, "the talk/ card over Goals, the panel kept, t added");
  n = await p.ev('history.length');
  await soon(`${AT_REST} && !!${ROW(A)}`, 'the list beside it');
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`location.hash === '#goals?th=open&t=${A}' && ${IN_PANEL(A)}`, 'the talk/ entry replaced by A in the panel');
  assert.equal(await p.ev('history.length'), n, 'history.length unchanged');
  // under a #talk/<A> card, the back arrow replaces the talk/ entry with the list
  await p.ev(`location.hash = '#talk/${A}'; void 0`);
  await soon(`location.hash === '#talk/${A}' && ${IN_PANEL(A)} && history.state?.page === '#goals?th=open&t=${A}'`, 'A by its talk/ link');
  n = await p.ev('history.length');
  await p.click('#th-pane [data-tl-back]');
  await soon(`location.hash === '#goals?th=open' && !!${ROW(A)}`, 'the talk/ entry replaced by the list');
  assert.equal(await p.ev('history.length'), n, 'history.length unchanged');

  // a pin opens its card in place (spec §2.4: today's [data-tl-pin]), no entry; its × closes it in place
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`location.hash === '#goals' && !${IS_OPEN} && ${PANEL_SHUT}`, 'closed, at rest');
  // a fresh #talk/ link from a page head without keys: the remembered th applied before its route (review T3-2)
  await p.ev(`localStorage.setItem('devteam.threads.open', JSON.stringify({ th: 'open' })); location.hash = '#talk/${G}'; void 0`);
  await soon(`location.hash === '#talk/${G}' && ${FLOATING(G)} && ${IS_OPEN} && history.state?.page === '#goals?th=open&t=${G}'`, 'the remembered th under the talk/ card');
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && history.state?.page === '#goals?t=${G}' && ${PANEL_SHUT}`, 'the panel closed, the card kept, at rest');
  await p.ev("document.querySelector('#tl-card [data-tl-close]').click(); void 0");
  await soon(`location.hash === '#goals' && ${CARD}.hidden && !${IS_OPEN}`, 'the card closed: back to Goals');
  await soon(`!!document.querySelector('#tl-pins [data-tl-pin="${G}"]')`, "G's pin");
  n = await p.ev('history.length');
  await p.ev(`document.querySelector('#tl-pins [data-tl-pin="${G}"]').click()`);
  await soon(FLOATING(G), 'the pin: the card');
  assert.deepEqual(await p.ev('[location.hash, history.length]'), ['#goals', n], 'in place: the hash kept, no entry');
  await p.ev("document.querySelector('#tl-card [data-tl-close]').click(); void 0");
  await soon(`${CARD}.hidden`, 'closed');
  assert.deepEqual(await p.ev('[location.hash, history.length]'), ['#goals', n], 'closed in place');
  // resolving a card the route opened (its t) takes t away
  await go(`#goals?t=${G}`, "G's card by its t");
  await soon(FLOATING(G), "G's card open");
  await p.click('#tl-c-acts [data-tl-resolve]');
  await soon("!!document.querySelector('#tl-card [data-tl-resolve-go]')", 'the resolve form');
  await p.click('#tl-card [data-tl-resolve-go]');
  await soon(`location.hash === '#goals' && ${CARD}.hidden`, 'resolved: closed, t gone');
});
