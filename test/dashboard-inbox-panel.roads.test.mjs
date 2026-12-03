import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { dashboardOnFreePort, threadsFixture, until } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { AT_REST, FRAMES, IS_OPEN, ON_PAGE, SEEN, STEADY, TAB, THF, backToFeed, clickSaying, open, paneInit, paneMenu, pickThreads, showCard, soonIn, toFilter } from './lib/dashboard-inbox-panel-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

// an element inside #th-body's visible box (the panel's scroller), and so within the window
const IN_BODY = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}), b = document.getElementById('th-body'); if (!e || !b.contains(e)) return false;
  const r = e.getBoundingClientRect(), v = b.getBoundingClientRect(); return r.height > 0 && r.top >= v.top - 1 && r.bottom <= v.bottom + 1 && r.top >= 0 && r.bottom <= innerHeight; })()`;
// Every read of /api/data and of /api/threads held in the page until letReads (kit-1125), for a step that must be drawn
// whole before the next read. In place once a data read waits (they run one at a time, load(), so none is in flight and
// no draw is coming) and every read of the threads started has landed or is held (tlRefresh numbers each, TL.seq, and
// TL.have is the last landed; a held one never lands): a data read in flight as the hold went in draws and starts a
// threads read, which is held. The threads are read after each data draw and by an open card's poll, both held.
const holdReads = async (p, soon) => {
  await p.ev(`(() => { if (window.__held) return; const f = window.fetch; const h = window.__held = { f, on: true, data: 0, threads: 0 }; h.gate = new Promise((r) => { h.go = r; });
    window.fetch = async (u, o) => { const url = String(u && u.url ? u.url : u), k = url.startsWith('/api/data') ? 'data' : url.startsWith('/api/threads') ? 'threads' : null;
      if (k && h.on) { h[k]++; await h.gate; } return f(u, o); }; })()`);
  await soon('window.__held.data > 0 && TL.seq - TL.have === window.__held.threads', 'a read of the data held, every read of the threads landed or held');
};
const letReads = (p) => p.ev('(() => { const h = window.__held; if (h) { h.on = false; window.fetch = h.f; delete window.__held; h.go(); } })()');
test('the Inbox in the panel (part 3 of 7: a thread on a question and the inventory)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // AC3, second part, and AC4 (done-when 3, 4)
  await t.test('a thread on a question', async () => {
    const { Q, P, G } = fx, q1 = fx.q.q1, q2 = fx.q.q2;
    const CARD = "document.getElementById('tl-card')";
    const PIN = (id) => `document.querySelector('#tl-pins [data-tl-pin="${id}"]')`;
    const SHOWN = (e) => `(() => { const e = ${e}; if (!e || e.hidden) return false; const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && e.getClientRects().length > 0; })()`;
    // the pin's centre inside an element's box (±1px)
    const PIN_ON = (id, sel) => `(() => { const b = ${PIN(id)}, c = document.querySelector(${JSON.stringify(sel)}); if (!b || !c || !${SHOWN(PIN(id))}) return false;
      const r = b.getBoundingClientRect(), k = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      return x >= k.left - 1 && x <= k.right + 1 && y >= k.top - 1 && y <= k.bottom + 1; })()`;
    // the floating card open on a thread, shown, beside the panel: its right edge at most the panel's left, its top in the window
    const FLOAT = (id) => `(TL.open === '${id}' && ${CARD}.parentElement?.id === 'tl' && ${SHOWN(CARD)})`;
    const BESIDE = `(() => { const c = ${CARD}.getBoundingClientRect(), l = document.getElementById('threads').getBoundingClientRect().left; return c.right <= l + 0.5 && c.top >= 0 && c.top <= innerHeight; })()`;
    const ROW = (id) => `document.querySelector('#tl-list [data-tl-open="${id}"]')`;
    const thread = (id) => `TL.threads.find((x) => x.id === '${id}')`;
    // kit-715: a question's own thread is drawn inside that question's view (its card in the view's .qv-chat-slot), never
    // floating: its chat side shown, the composer with it
    // (the view is taller than the panel, so the part of it in #th-body's box on the chat side is the pinned composer: IN_BODY('#tl-c-text'))
    const IN_VIEW = (q, id) => `(TL.open === '${id}' && !!${CARD}.closest('#q-${q} > .qv-chat-slot') && ${SHOWN(CARD)} && ${SHOWN("document.getElementById('tl-c-text')")})`;
    // a head (location.hash, or another expression's) as a page and exactly these keys, in any order
    const HEAD = (pg, kv, src = 'location.hash') => `(() => { const [a, q = ''] = String(${src} ?? '').split('?'), u = new URLSearchParams(q); return a === '${pg}' && [...u.keys()].length === ${Object.keys(kv).length} && Object.entries(${JSON.stringify(kv).replace(/"/g, "'")}).every(([k, v]) => u.get(k) === v); })()`;
    // the tab in front (an earlier subtest's cold tab took it): a tab behind runs no animation frames
    await p.send('Page.bringToFront');

    // on Overview with the panel on Inbox: Q's home is q1's card in #th-inbox; P's is the Inbox too, so P floats; G's isn't
    // (kit-715: Q is q1's own thread, drawn inside q1's view in the panel, so it never floats)
    await p.ev("location.hash = '#overview?th=inbox'");
    await soon(`location.hash === '#overview?th=inbox' && ${ON_PAGE('overview')} && ${ON_INBOX} && !!document.getElementById('q-${q1}')`, 'Overview, the panel on Inbox');
    assert.equal(await p.ev(`!!tlHome({ kind: 'item', ref: 'question:${q1}' })?.closest('#th-inbox')`), true, 'tlHome: inside #th-inbox');
    assert.equal(await p.ev(`tlHome({ kind: 'item', ref: 'question:${q1}' }) === document.getElementById('q-${q1}')`), true, "tlHome: q1's open card");
    assert.deepEqual(await p.ev(`[${thread(Q)}, ${thread(P)}, ${thread(G)}].map((t) => [tlInboxHome(t), tlInPanel(t)])`), [[true, true], [true, false], [false, false]], 'tlInboxHome and tlInPanel for Q, P and G');

    // Q's pin on q1's card, over the panel (kit-713: the card shows once its row is pressed; Q, q1's chat, has no row)
    assert.equal(await p.ev(`!!${ROW(Q)}`), false, "Q, q1's chat, has no row in the feed");
    // (kit-1125: with every read held, q1's view opens whole from its row: Q's card in it with the terminal's question,
    // and a read later the card is the same height. A card that grew at the next read, the ask drawn only then, moved
    // Back or the answer bar from under a press STEADY had placed: Back's press landed on the bar and t stayed in the
    // head, the note box's on the view's body, about 1 run in 8 on main)
    const DRAWN = "({ asked: !!document.querySelector('#tl-c-ask [data-ask]'), height: Math.round(document.getElementById('tl-card').getBoundingClientRect().height) })";
    assert.equal(await p.ev(`!!document.querySelector('#q-${q1} > .qv-chat-slot > #tl-card:not([hidden])')`), false, "q1's view not open before the hold, so it opens under it");
    await holdReads(p, soon);
    await showCard(p, soon, `q:${q1}`, `q-${q1}`);
    await soon(`!!document.querySelector('#q-${q1} > .qv-chat-slot > #tl-card:not([hidden])')`, "q1's view, Q's card in it");
    await p.ev(FRAMES);
    const drawn = await p.ev(DRAWN);
    const read = await p.ev('TL.have');
    await letReads(p);
    assert.equal(drawn.asked, true, `the terminal's question in q1's view as it opens, before any read: ${JSON.stringify(drawn)}`);
    await soon(`TL.have > ${read}`, 'a read of the threads after the open');
    await p.ev(FRAMES);
    assert.deepEqual(await p.ev(DRAWN), drawn, "Q's card in q1's view a read later as it opened: nothing drawn into it after");
    await p.ev(`document.getElementById('q-${q1}').scrollIntoView({ block: 'center' }); void 0`);
    await soon(PIN_ON(Q, `#q-${q1}`), "Q's pin on q1's card");
    const top = await p.ev(`(() => { const r = ${PIN(Q)}.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[data-tl-pin]') === ${PIN(Q)}; })()`);
    assert.equal(top, true, 'the pin is the element at its centre: above the panel');
    // a tall page scrolled: the pin stays on the card
    await p.ev("(() => { const d = document.createElement('div'); d.id = 'probe-tall'; d.style.height = '3000px'; document.querySelector('main.page > section[data-page=\"overview\"]').append(d); window.scrollTo(0, 400); })()");
    // (kit-713: the panel holds one card, not all of them: a tall block after it gives #th-body the length it scrolls over)
    await p.ev("(() => { const d = document.createElement('div'); d.id = 'probe-tall-panel'; d.style.height = '3000px'; document.getElementById('th-inbox').append(d); })()");
    await p.ev(FRAMES);
    assert.equal(await p.ev('scrollY'), 400, 'the page scrolled to 400');
    assert.equal(await p.ev(PIN_ON(Q, `#q-${q1}`)), true, `the pin on the card after a page scroll: ${JSON.stringify(await p.ev(`(() => { const b = ${PIN(Q)}; return b && { cls: b.className, pos: getComputedStyle(b).position, pin: b.getBoundingClientRect().toJSON(), card: document.getElementById('q-${q1}').getBoundingClientRect().toJSON(), body: document.getElementById('th-body').getBoundingClientRect().toJSON(), sy: scrollY }; })()`))}`);
    // #th-body scrolled by 100: the pin follows the card
    const was = await p.ev("document.getElementById('th-body').scrollTop");
    await p.ev("document.getElementById('th-body').scrollTop += 100; void 0");
    assert.equal(await p.ev("document.getElementById('th-body').scrollTop"), was + 100, '#th-body scrolled by 100');
    await p.ev(FRAMES);
    assert.equal(await p.ev(PIN_ON(Q, `#q-${q1}`)), true, 'the pin on the card after #th-body scrolled');
    // q1's card scrolled out of #th-body's box: no pin shown
    const out = await p.ev(`(() => { const b = document.getElementById('th-body'), c = document.getElementById('q-${q1}');
      const off = () => { const k = c.getBoundingClientRect(), v = b.getBoundingClientRect(); return k.bottom <= v.top || k.top >= v.bottom; };
      b.scrollTop += c.getBoundingClientRect().bottom - b.getBoundingClientRect().top + 20;
      if (!off()) b.scrollTop = 0;
      if (!off()) b.scrollTop = b.scrollHeight;
      return off(); })()`);
    assert.equal(out, true, "q1's card scrolled out of #th-body's box");
    await p.ev(FRAMES);
    assert.equal(await p.ev(SHOWN(PIN(Q))), false, 'no pin once the card is out of the box');
    await p.ev("document.getElementById('probe-tall').remove(); document.getElementById('probe-tall-panel').remove(); window.scrollTo(0, 0); void 0");
    await p.ev(`document.getElementById('q-${q1}').scrollIntoView({ block: 'center' }); void 0`);
    await soon(PIN_ON(Q, `#q-${q1}`), 'the pin back on the card');

    // the pin opens Q (kit-715: inside q1's view, on its chat side, i and t in the head; its Back gives the answer side)
    await p.click(`#tl-pins [data-tl-pin="${Q}"]`);
    await soon(`${IN_VIEW(q1, Q)} && ${HEAD('#overview', { th: 'inbox', i: q1, t: Q })}`, "Q open inside q1's view");
    await soon(STEADY('#tl-c-bar [data-qv-back]'), 'Back at rest'); await p.click('#tl-c-bar [data-qv-back]');
    await soon(`TL.open === null && ${HEAD('#overview', { th: 'inbox', i: q1 })}`, 'Q closed: t taken away, the view kept');

    // from #goals?th=open, Q's row: the panel on Inbox, the card in view, the floating card beside it
    // (kit-713: Q is q1's chat and has no row, under any filter: its route is the hash its row used to make)
    // (kit-715: the view's Back first; its route gets q1's i, and Q opens inside q1's view)
    await backToFeed(p);
    await p.ev("location.hash = '#goals?th=inbox'");
    await soon(`location.hash === '#goals?th=inbox' && ${ON_PAGE('goals')} && ${AT_REST} && !${ROW(Q)}`, "Goals, the panel on Inbox, no row for Q");
    await p.ev(`location.hash = '#goals?th=inbox&t=${Q}'`);
    await soon(`${HEAD('#goals', { th: 'inbox', i: q1, t: Q })} && ${ON_PAGE('goals')} && ${ON_INBOX} && ${IN_BODY('#tl-c-text')} && ${IN_VIEW(q1, Q)}`, "Q's row: #goals?th=inbox&t=Q, q1's i added, the card in view, Q inside it")
      .catch(async (e) => assert.fail(`${e.message}; [head, page, inbox, in body, in view]: ${JSON.stringify(await p.ev(`[${HEAD('#goals', { th: 'inbox', i: q1, t: Q })}, ${ON_PAGE('goals')}, ${ON_INBOX}, ${IN_BODY('#tl-c-text')}, ${IN_VIEW(q1, Q)}, document.getElementById('q-${q1}').getBoundingClientRect().toJSON(), document.getElementById('th-body').getBoundingClientRect().toJSON()]`))}`));
    await soon(STEADY('#tl-c-bar [data-qv-back]'), 'Back at rest'); await p.click('#tl-c-bar [data-qv-back]');
    await soon(`TL.open === null && ${HEAD('#goals', { th: 'inbox', i: q1 })}`, 'closed: t taken away');
    await backToFeed(p);
    await soon("location.hash === '#goals?th=inbox'", "q1's view closed");

    // P, an old Inbox spot: listed under Threads as "Inbox"; its row opens the Inbox tab and its card, no pin, no rewrite to open
    await pickThreads(p, soon);
    await soon(`location.hash === '#goals?th=threads' && !!${ROW(P)}`, "Threads, P's row");
    assert.equal(await p.ev(`${ROW(P)}.querySelector('.th-where').textContent`), 'Inbox', "P's subject line");
    await soon(STEADY(`#tl-list [data-tl-open="${P}"]`), "P's row at rest");
    await p.click(`#tl-list [data-tl-open="${P}"]`);
    await soon(`location.hash === '#goals?th=inbox&t=${P}' && ${ON_INBOX} && ${FLOAT(P)} && ${BESIDE}`, "P's row: #goals?th=inbox&t=P, its card beside the panel");
    // a read of the threads and a redraw later: still th=inbox, still no pin
    const seq = await p.ev('TL.have');
    await soon(`TL.have > ${seq}`, 'another read of the threads');
    await p.ev(FRAMES);
    assert.equal(await p.ev('location.hash'), `#goals?th=inbox&t=${P}`, 'P stays on th=inbox');
    assert.equal(await p.ev(`!!document.querySelector('[data-tl-pin="${P}"]')`), false, 'P draws no pin');
    await soon(STEADY('#tl-card [data-tl-close]'), 'the × at rest'); await p.click('#tl-card [data-tl-close]');
    await soon(`${CARD}.hidden && location.hash === '#goals?th=inbox'`, "P's card closed");

    // Shift held over the tab bar: no pin; a Shift+click on q2's card in the Inbox tab starts a draft beside it, sent a thread on q2
    // (kit-713: q2's card shows from its row, under All)
    await toFilter(p, soon, 'inbox');
    await showCard(p, soon, `q:${q2}`, `q-${q2}`);
    const tab = await p.at('#th-tabs [role="tab"][data-tab="inbox"]');
    await p.hold('Shift', true);
    await p.move(tab.x, tab.y, 8);
    await p.move(tab.x + 3, tab.y + 1, 8);
    await p.ev(FRAMES);
    assert.equal(await p.ev("document.getElementById('tl-cursor').hidden"), true, 'no pin over the tab bar');
    let shifted = true;
    await again(async () => {
      if (!shifted) { await p.hold('Shift', true); shifted = true; }
      await p.ev(`document.getElementById('q-${q2}').scrollIntoView({ block: 'center' }); void 0`);
      await p.ev(FRAMES);
      const c2 = await p.ev(`(() => { const r = document.getElementById('q-${q2}').getBoundingClientRect(); return { x: Math.round(r.left + 40), y: Math.round(r.top + 20) }; })()`);
      await p.move(c2.x, c2.y, 8);
      await p.move(c2.x + 2, c2.y + 2, 8);
      await soon("!document.getElementById('tl-cursor').hidden", 'the pin over q2\'s card');
      await p.clickAt(c2.x + 2, c2.y + 2, 8);
      await p.hold('Shift', false); shifted = false;
      // (kit-715: q2's view is open, so a draft about q2 is drawn inside it, not beside it)
    }, `TL.draft?.subject?.ref === 'question:${q2}' && !!${CARD}.closest('#q-${q2} > .qv-chat-slot') && ${SHOWN(CARD)} && document.activeElement?.id === 'tl-c-text'`, 'a draft inside q2\'s view');
    await p.type('hello');
    await p.key('Enter', 2);
    const N = await soon(`TL.threads.find((x) => x.subject?.ref === 'question:${q2}' && !String(x.id).startsWith('pending-') && !x.pending)?.id`, 'the new thread read');
    await toFilter(p, soon, 'threads');
    // (kit-713: a thread on an open question is that question's chat: its subject question:<q2>, and no row of its own)
    await soon(`!${ROW(N)} && ${thread(N)}.subject.kind === 'item' && ${thread(N)}.subject.ref === 'question:${q2}'`, 'its subject question:<q2>, no row');
    await soon(`${CARD}.hidden || TL.open === '${N}'`, 'the card');
    if (await p.ev(`!${CARD}.hidden`)) { await soon(STEADY('#tl-card [data-tl-close]'), 'the × at rest'); await p.click('#tl-card [data-tl-close]'); await soon(`${CARD}.hidden`, 'closed'); }

    // a Shift+click on L1's lesson card in the Inbox tab starts a draft floating beside the panel (kit-715: a question's
    // thread is drawn inside its view, so the floating card beside an Inbox item is a lesson's draft)
    const L1 = fx.L1;
    await toFilter(p, soon, 'inbox');
    await showCard(p, soon, `lesson:${L1}`, `k-${L1}`);
    await again(async () => {
      if (!shifted) { await p.hold('Shift', true); shifted = true; }
      await p.ev(`document.getElementById('k-${L1}').scrollIntoView({ block: 'center' }); void 0`);
      await p.ev(FRAMES);
      const cL = await p.ev(`(() => { const r = document.getElementById('k-${L1}').getBoundingClientRect(); return { x: Math.round(r.left + 40), y: Math.round(r.top + 20) }; })()`);
      await p.move(cL.x, cL.y, 8);
      await p.move(cL.x + 2, cL.y + 2, 8);
      await soon("!document.getElementById('tl-cursor').hidden", "the pin over L1's card");
      await p.clickAt(cL.x + 2, cL.y + 2, 8);
      await p.hold('Shift', false); shifted = false;
    }, `TL.draft?.subject?.ref === 'lesson:${L1}' && ${CARD}.parentElement?.id === 'tl' && ${SHOWN(CARD)} && ${BESIDE}`, "a draft beside L1's card");
    // (kit-1130: a data read redraws the Inbox tab's cards, every 300 ms here, and the draft's card follows L1's card
    // redrawn. Placed from the click point instead, it moved 2px at the next redraw, 690 to 692, and the gap read -2 in
    // CI whenever that redraw landed before the read. So the gap is read after the page's own next redraw of L1's card)
    await p.ev(`document.getElementById('k-${L1}').__old = 1; void 0`);
    await soon(`!!document.getElementById('k-${L1}') && !document.getElementById('k-${L1}').__old`, "the page's next redraw of L1's card");
    await p.ev(FRAMES);
    // at 1440, at rest: its right edge 10px left of the panel's (spec §2.6), within 1px
    await soon(STEADY('#tl-card'), 'the draft at rest');
    const gap = await p.ev(`document.getElementById('threads').getBoundingClientRect().left - 10 - ${CARD}.getBoundingClientRect().right`);
    assert.ok(Math.abs(gap) <= 1, `the card's right edge is the panel's left less 10px (off by ${gap}; the card ${JSON.stringify(await p.ev(`[${CARD}.className, ${CARD}.getBoundingClientRect().toJSON(), document.getElementById('threads').getBoundingClientRect().left, TL.draft?.px, TL.draft?.py]`))})`);
    // (kit-1130: the draft finds its card again only among the Inbox's own cards: a copy with the same id elsewhere in the
    // page, here one planted in the peek's body, which comes before #questions, is never taken)
    // (the planted copy is taken out however the step ends, so nothing after subtest 5 sees it)
    let kept = false;
    try {
      await p.ev(`(() => { const c = document.createElement('div'); c.id = 'k-${L1}'; c.dataset.planted = '1'; c.hidden = true; document.getElementById('drawer-body').prepend(c); document.querySelector('#questions > [id="k-${L1}"]').__old = 1; })()`);
      await soon(`!!document.querySelector('#questions > [id="k-${L1}"]') && !document.querySelector('#questions > [id="k-${L1}"]').__old`, "the page's next redraw of L1's card, a copy of its id in the peek");
      await p.ev(FRAMES);
      kept = await p.ev(`TL.draft?.el === document.querySelector('#questions > [id="k-${L1}"]')`);
    } finally { await p.ev("document.querySelector('#drawer-body > [data-planted]')?.remove(); void 0").catch(() => {}); }
    assert.equal(kept, true, "L1's draft keeps its card in #questions, not the copy of its id in the peek");
    await soon(STEADY('#tl-card [data-tl-close]'), 'the × at rest'); await p.click('#tl-card [data-tl-close]');
    await soon(`${CARD}.hidden && !TL.draft`, "L1's draft let go");

    // a cold #talk/<Q> in a new tab, /api/data held back: nothing thrown; #overview?th=inbox&t=Q, the card in view, Q's card beside it
    // (kit-715, dashboard-shell@5 (c): q1's view on its chat side, i and t, Q inside the view)
    const c = await chrome.newPage();
    later(() => c.close());
    await c.send('Page.enable');
    await c.send('Runtime.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `${paneInit(paneMenu())};(() => {
      window.__thrown = [];
      addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
      addEventListener('unhandledrejection', (e) => window.__thrown.push(String(e.reason?.stack || e.reason)));
      const f = window.fetch; let held = false;
      window.fetch = async (u, o) => { if (!held && String(u && u.url ? u.url : u).startsWith('/api/data')) { held = true; await new Promise((r) => setTimeout(r, 1500)); } return f(u, o); };
    })()` });
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/#talk/${Q}` });
    const soonC = soonIn(c, 30000);
    await soonC(`${HEAD('#overview', { th: 'inbox', i: q1, t: Q }, 'history.state?.page')} && ${ON_INBOX} && ${IN_BODY('#tl-c-text')} && ${IN_VIEW(q1, Q)}`, 'cold #talk/Q: #overview?th=inbox&i=q1&t=Q, the card in view, Q inside it');
    assert.deepEqual(await c.ev('window.__thrown'), [], 'nothing thrown');
    await p.send('Page.bringToFront');

    // at 720x800: Q's row keeps the panel open on Inbox, and Q's card shows over it (kit-715: inside q1's view, in the panel)
    await size(720, 800);
    await soon('innerWidth === 720', 'at 720');
    await p.ev("location.hash = '#goals?th=inbox'");
    await soon(`location.hash === '#goals?th=inbox' && ${AT_REST} && !${ROW(Q)}`, 'at 720, Inbox, no row for Q (its chat)');
    await p.ev(`location.hash = '#goals?th=inbox&t=${Q}'`);
    await soon(`${HEAD('#goals', { th: 'inbox', i: q1, t: Q })} && ${ON_INBOX} && ${IN_VIEW(q1, Q)} && ${IN_BODY('#tl-c-text')} && (() => { const r = document.getElementById('tl-c-text').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('#tl-card') === ${CARD}; })()`, "at 720: the panel on Inbox, Q's card shown in it (its composer on top)");
    await soon(STEADY('#tl-c-bar [data-qv-back]'), 'Back at rest'); await p.click('#tl-c-bar [data-qv-back]');
    try { await soon(`TL.open === null && ${HEAD('#goals', { th: 'inbox', i: q1 })}`, 'closed'); } catch (e) {
      e.message += `; state: ${await p.ev(`JSON.stringify({ open: TL.open, th: TH.th, feed: FEED.open, follow: FEED.follow, x: (() => { const b = document.querySelector('#tl-card [data-tl-close]'); if (!b) return null; const r = b.getBoundingClientRect(), u = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { at: [r.left, r.top], under: u ? u.tagName + '#' + u.id + '.' + u.className : null }; })() })`)}`;
      throw e;
    }

    // at 720x800 on Goals with the panel on Inbox: G's pin stays under the panel
    await p.click('#th-close');
    await soon(`!${IS_OPEN} && location.hash === '#goals'`, 'Goals, the panel closed');
    await p.ev(`document.querySelector('#goals-list [data-subject="goal:${fx.goal}"]').scrollIntoView({ block: 'center' }); void 0`);
    await soon(SHOWN(PIN(G)), "G's pin");
    await p.ev(FRAMES);
    const g = await p.ev(`(() => { const r = ${PIN(G)}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    assert.ok(g.x > 0 && g.x < 720 && g.y > 0 && g.y < 800, `G's pin in the window: ${JSON.stringify(g)}`);
    await p.ev("location.hash = '#goals?th=inbox'");
    await soon(`${ON_PAGE('goals')} && ${ON_INBOX}`, 'at 720, Goals with the panel on Inbox');
    assert.equal(await p.ev(`!!document.elementFromPoint(${g.x}, ${g.y})?.closest('#threads')`), true, "the element at G's pin's centre is in #threads");
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');
    await size(1440, 900);
    await soon('innerWidth === 1440', 'at 1440');
  });

  // AC7 (done-when 7), each item of the mock's Inbox inventory that this fixture draws, asserted inside #th-inbox: q1 is the
  // decision (recommendation, sureness, effect, default, Next time, Why you), q2 a plain one, q3 the owner-action, q4 to q6 the
  // secrets, r the review. Not drawn by this fixture: "changed since asked" (test/dashboard-answers.test.mjs), a refused
  // answer's reason (test/dashboard.test.mjs, test/dashboard-answers.test.mjs), Ctrl+Enter (test/dashboard.test.mjs,
  // test/dashboard-answers.test.mjs), the owner-action card's per-record buttons (test/dashboard-owner-action.test.mjs), "Don't use
  // this sensor" (a sensor's question), the review's changed-since-asked error (a page changed after the ask).
  // Runs before "every control from the panel", which answers the questions it reads.
  await t.test('the inventory, in the panel', async () => {
    const { q1, q2, q3, q4, q5, q6 } = fx.q;
    const IN = (sel) => `#th-inbox ${sel}`;
    const card = (id) => IN(`[data-qcard="${id}"]`);
    const text = (sel) => p.ev(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
    const texts = (sel) => p.ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
    const has = (sel) => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    await p.send('Page.bringToFront');
    await p.ev("location.hash = '#overview?th=inbox'");
    await soon(`location.hash === '#overview?th=inbox' && ${ON_INBOX} && !!document.getElementById('q-${q1}')`, 'Overview, the panel open on Inbox, at rest');
    // kit-713: Answered is the Resolved filter's rows (no summary); the feed's rows show first, each card hidden until its row is pressed
    await soon('DATA.ooda.answered.length === 3', 'the three answered questions');
    await showCard(p, soon, `q:${q1}`, `q-${q1}`);

    // the decision card: head and its ⋯ menu (ID, asked, kind), why chips, choices with Recommended / sure / effect
    assert.equal(await has(card(q1) + ' .card-head details.menu summary'), true, "q1's ⋯ menu");
    await p.ev(`document.querySelector(${JSON.stringify(card(q1) + ' details.menu summary')}).scrollIntoView({ block: 'start' }); void 0`);
    await soon(STEADY(card(q1) + ' details.menu summary'), 'the menu button at rest');
    const MENU_OPEN = `!!document.querySelector(${JSON.stringify(card(q1) + ' details.menu')})?.open`;
    // a click only when it is shut: a late open is not clicked shut again
    // (pressed where it is, at the panel's top: p.click centres it first, under the pinned answer)
    const MENU_AT = `(() => { const e = document.querySelector(${JSON.stringify(card(q1) + ' details.menu summary')}); e.scrollIntoView({ block: 'start' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`;
    await again(async () => { if (!(await p.ev(MENU_OPEN))) { const m = await p.ev(MENU_AT); await p.clickAt(m.x, m.y); } }, MENU_OPEN, "q1's menu open");
    const kv = await p.ev(`[...document.querySelectorAll(${JSON.stringify(card(q1) + ' details.menu .kv > *')})].map((e) => e.textContent)`);
    assert.deepEqual(kv.filter((x, i) => i % 2 === 0), ['ID', 'Asked', 'Kind', 'Order', 'Rated'], `the menu's rows: ${JSON.stringify(kv)}`);
    assert.equal(kv[1], q1, 'the ID');
    assert.equal(await has(card(q1) + ' details.menu [data-copy]'), true, 'Copy ID');
    await again(async () => { if (await p.ev(MENU_OPEN)) await p.click(card(q1) + ' details.menu summary'); }, `!${MENU_OPEN}`, "q1's menu closed again");
    assert.ok((await texts(card(q1) + ' .why span')).some((c) => /Launch checkout/.test(c)), 'the why-ranked chips');
    // kit-715 (its Call 3): the view's badge reads "Your decision" for an owner-decision
    assert.match(await text(card(q1) + ' .card-head .badge'), /^Your decision$/);
    assert.match(await text(card(q1) + ' .tag'), /^Recommended · 80% sure$/, 'Recommended with the sure percentage');
    assert.equal(await has(card(q1) + ' .choice.rec input[value="Stripe"]'), true, 'the recommended choice marked');
    assert.equal(await text(card(q1) + ' .choice .e'), 'Buyers pay with the cards they already use.', "a choice's effect for users");
    assert.deepEqual(await p.ev(`[...document.querySelectorAll(${JSON.stringify(card(q1) + ' input[data-pick]')})].map((e) => e.value)`), ['Stripe', 'Adyen', '__other'], 'the choices and Something else');
    // the note box, the standing-rule box, Next time, the default and deadline line, Why you, Answer
    assert.match(await p.ev(`document.querySelector(${JSON.stringify(card(q1) + ' textarea[data-q]')}).placeholder`), /Add a note/);
    assert.match(await text(card(q1) + ' label.rulebox'), /Keep this answer as a standing rule for the whole project/);
    assert.equal(await has(card(q1) + ` input[data-rulebox="${q1}"][type="checkbox"]`), true);
    assert.match(await text(card(q1) + ' fieldset.next legend'), /^Next time, for decisions like this \(.+\), the supervisor…$/);
    assert.deepEqual(await texts(card(q1) + ' fieldset.next label'), ['asks you first', 'asks, with a default (now)', 'decides, then tells you'], 'the rungs, the current one marked');
    assert.match(await text(card(q1) + ' p.meta'), /^If you don’t answer by .+, the supervisor goes with: Stripe$/, 'the default and its deadline');
    assert.equal(await text(card(q1) + ` [data-answer="${q1}"]`), 'Answer');
    assert.match(await text(card(q1) + ' .meta:last-child'), /^Why you: .+\.$/, 'Why you');
    // a plain decision: Answer, its note box and rule box
    assert.equal(await text(card(q2) + ` [data-answer="${q2}"]`), 'Answer');
    assert.equal(await has(card(q2) + ` textarea[data-q="${q2}"]`), true);
    assert.equal(await has(card(q2) + ` input[data-rulebox="${q2}"]`), true);
    assert.equal(await has(card(q2) + ' .tag'), false, 'no Recommended mark where none was recommended');

    // the owner-action: Done and Can't right now as the answers, a note, Send, and no standing-rule box
    assert.deepEqual(await texts(card(q3) + ' .choice b'), ['Done', 'Can’t right now']);
    assert.equal(await text(card(q3) + ` [data-answer="${q3}"]`), 'Send');
    assert.equal(await has(card(q3) + ` textarea[data-q="${q3}"]`), true);
    assert.equal(await has(card(q3) + ' input[data-rulebox]'), false, 'an owner-action has no standing-rule box');

    // the secrets forms: Post, Reply, Can't right now (no sensor here, so no "Don't use this sensor")
    for (const [id, n] of [[q4, 4], [q5, 5], [q6, 6]]) {
      assert.equal(await has(card(id) + ` .secrets [data-secret="${id}:KEY_${n}"]`), true, `KEY_${n}'s paste box`);
      assert.deepEqual(await texts(card(id) + ' .row-inline button'), ['Post', 'Reply', 'Can’t right now'], `${id}'s buttons`);
      assert.equal(await has(card(id) + ` [data-reply="${id}"]`) && await has(card(id) + ` [data-cant="${id}"]`) && await has(card(id) + ` [data-post-secrets="${id}"]`), true);
      assert.equal(await has(card(id) + ' [data-dontuse]'), false);
      assert.equal(await has(card(id) + ` textarea[data-q="${id}"]`), true, 'the reply box');
    }

    // the review card: Open the review, Send it back (with its reason box)
    assert.equal(await text(card(fx.r) + ` [data-open-review="${fx.r}"]`), 'Open the review');
    assert.equal(await text(card(fx.r) + ` [data-decline-open="${fx.r}"]`), 'Send it back');
    assert.match(await p.ev(`document.querySelector(${JSON.stringify(card(fx.r) + ` [data-decline-form="${fx.r}"] textarea`)}).placeholder`), /What should change\?/, 'the reason box');
    assert.equal(await text(card(fx.r) + ` [data-decline="${fx.r}"]`), 'Send it back');

    // the lesson cards: Keep it, Retire it, the note box, the technical wording
    for (const L of [fx.L1, fx.L2]) {
      assert.equal(await text(IN(`[data-know="${L}"][data-status="accepted"]`)), 'Keep it');
      assert.equal(await text(IN(`[data-know="${L}"][data-status="retired"]`)), 'Retire it');
      assert.equal(await has(IN(`textarea[data-know-note="${L}"]`)), true, `${L}'s note box`);
    }
    assert.equal(await has(IN('details[data-technical] summary')), true);
    assert.equal(await text(IN('details[data-technical] summary')), 'The technical wording');

    // the terminal's card: one button per numbered option, then the usage limit's line
    const menu = paneMenu();
    await soon(`!!document.querySelector('#ask-inbox [data-ask="${menu.digest}"]')`, "the terminal's card");
    assert.deepEqual(await texts(IN(`#ask-inbox [data-ask="${menu.digest}"] [data-ask-option]`)), menu.options.map((o) => `${o.n}. ${o.label}`), 'a button per numbered option');
    assert.match(await text(IN('#ask-inbox .ask-q')), /Do you want to proceed\?/);
    const limit = { kind: 'limit', digest: 'e5'.repeat(20), text: "You've hit your usage limit. Try again in 2h 5m." };
    await p.ev(`window.__pane = ${JSON.stringify(limit)}; void 0`);
    await soon(`!!document.querySelector('#ask-inbox [data-ask-kind="limit"]')`, "the usage limit's card");
    const lim = await text(IN('#ask-inbox [data-ask-kind="limit"]'));
    assert.match(lim, /The supervisor is stopped at a usage limit/);
    assert.match(lim, /You've hit your usage limit\. Try again in 2h 5m\./);
    assert.match(lim, /Nothing to click here\. With account rotation set up/);
    assert.equal(await has(IN('#ask-inbox button')), false, 'a usage limit has no buttons');
    await p.ev(`window.__pane = ${JSON.stringify(menu)}; void 0`);
    await soon(`!!document.querySelector('#ask-inbox [data-ask="${menu.digest}"] [data-ask-option="1"]:not([disabled])')`, 'the menu back, armed');

    // the Answered list (kit-713: the Resolved filter's rows): hidden cards, an answered card opened from its row, Overrule on the defaulted one only
    await toFilter(p, soon, 'resolved');
    assert.equal(await p.ev("[...document.querySelectorAll('#answered > *')].every((c) => c.hidden)"), true, 'collapsed: every answered card hidden');
    assert.equal(await p.ev("document.getElementById('th-inbox').contains(document.getElementById('answered'))"), true);
    await soon(`document.querySelectorAll('#th-inbox #tl-list [data-feed^="answered:"]').length === 3`, 'Answered (3): one row each');
    await showCard(p, soon, `answered:${fx.answered}`, `a-${fx.answered}`);
    assert.match(await text(IN(`#answered #a-${fx.answered}`)), /Keep the receipts\?[\s\S]*Yes[\s\S]*answered/, 'an answered card');
    assert.match(await text(IN(`#answered #a-${fx.defaulted}`)), /Which port\?[\s\S]*went with the default/, 'the defaulted card');
    assert.equal(await text(IN(`#answered [data-overrule-send="${fx.defaulted}"]`)), 'Overrule');
    assert.equal(await has(IN(`#answered textarea[data-overrule="${fx.defaulted}"]`)), true);
    assert.equal(await has(IN(`#answered #a-${fx.answered} [data-overrule-send]`)), false, 'Overrule only on the defaulted one');
    assert.equal(await has(IN(`#answered #a-${fx.withdrawn} [data-overrule-send]`)), false);
    assert.match(await text(IN(`#answered #a-${fx.withdrawn}`)), /withdrawn by the supervisor/);
    await p.click('#th-pane [data-tl-back]');
    await soon("[...document.querySelectorAll('#answered > *')].every((c) => c.hidden) && !document.getElementById('tl-list').hidden", 'the Answered list collapsed again');
  });

});

test('the Inbox in the panel (part 4 of 7: at 900px and below, and /view/)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // At 900px and below the panel and a peek each take the full width, so the one opened last is on top (the design's
  // Threads sidebar; final-1 F1): a link in the Inbox tab opens its peek, or the viewer, over the panel, and closing it
  // (×, Escape, Back) gives the panel on Inbox as it was. The other way round, a panel opened from a peek is over it.
  await t.test('a peek or the viewer from the Inbox tab, at 900px and below', async () => {
    await p.send('Page.bringToFront');
    const LINK = `#th-inbox #k-${fx.L1} a[href^="#observation/"]`;
    // the element at a box's centre is inside sel
    const TOP = (sel, box = sel) => `(() => { const b = document.querySelector(${JSON.stringify(box)})?.getBoundingClientRect(); if (!b || !b.width) return false; return !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest(${JSON.stringify(sel)}); })()`;
    const PEEK_AT_REST = "(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none')";
    const AS_IT_WAS = `location.hash === '#goals?th=inbox' && ${ON_PAGE('goals')} && document.getElementById('drawer').hidden && ${ON_INBOX} && ${TOP('#threads')}`;
    // the lesson card's evidence link, in the Inbox tab: its peek, on top
    const openPeek = async (what) => {
      await soon(`${ON_INBOX} && !!document.querySelector(${JSON.stringify(LINK)})`, `${what}: the lesson's evidence link`);
      // (kit-713: the lesson's card is hidden until its row is pressed)
      await showCard(p, soon, `lesson:${fx.L1}`, `k-${fx.L1}`);
      await p.ev(`document.querySelector(${JSON.stringify(LINK)}).scrollIntoView({ block: 'center' }); void 0`);
      await soon(STEADY(LINK), `${what}: the link at rest`);
      await clickSaying(p, LINK, () => soon(`location.hash.startsWith('#observation/') && ${PEEK_AT_REST}`, `${what}: the peek open, at rest`), { firstLine: true });
      assert.equal(await p.ev(TOP('#drawer')), true, `${what}: the peek is on top at its centre, over the panel`);
    };
    for (const [w, h] of [[720, 800], [390, 844]]) {
      await size(w, h);
      await soon(`innerWidth === ${w}`, `at ${w}`);
      await p.ev("location.hash = '#goals?th=inbox'");
      await soon(`location.hash === '#goals?th=inbox' && ${ON_PAGE('goals')} && ${ON_INBOX}`, `at ${w}: Goals, the panel on Inbox`);
      await openPeek(`at ${w}, ×`);
      await soon(STEADY('#drawer-close'), 'the peek\'s × at rest');
      await p.click('#drawer-close');
      await soon(AS_IT_WAS, `at ${w}: × closed the peek, the panel on Inbox`);
      await openPeek(`at ${w}, Escape`);
      await p.key('Escape');
      await soon(AS_IT_WAS, `at ${w}: Escape closed the peek, the panel on Inbox`);
      await openPeek(`at ${w}, Back`);
      await back();
      await soon(AS_IT_WAS, `at ${w}: Back closed the peek, the panel on Inbox`);
    }
    // the viewer, from an #artifact/ link in the Inbox tab (the test draws the anchor: the routing is the page's), at 720
    // (once: a second viewer in one visit is the frame-history quirk dashboard-peek.test.mjs works around)
    await size(720, 800);
    await soon('innerWidth === 720', 'at 720');
    await soon(AS_IT_WAS, 'at 720, the panel on Inbox');
    await p.ev("(() => { const a = document.createElement('a'); a.id = 'probe-art'; a.href = '#artifact/main/inbox-probe'; a.textContent = 'an artifact'; document.getElementById('th-inbox').prepend(a); a.scrollIntoView({ block: 'center' }); })()");
    await soon(STEADY('#probe-art'), 'the artifact link at rest');
    await p.click('#probe-art');
    await soon("location.hash === '#artifact/main/inbox-probe' && !document.getElementById('artifact-view').hidden", 'the viewer open');
    await soon(STEADY('#av-close'), "the viewer's × at rest");
    assert.equal(await p.ev(TOP('#artifact-view')), true, 'the viewer is on top at its centre, over the panel');
    assert.equal(await p.ev(TOP('#av-close')), true, "the viewer's × is on top");
    await p.key('Escape');
    await soon(`document.getElementById('artifact-view').hidden && ${AS_IT_WAS}`, 'Escape closed the viewer, the panel on Inbox');
    await p.ev("document.getElementById('probe-art').remove(); void 0");
    // a panel opened from a peek: over the peek; closed, the peek is on top again
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');
    await p.ev(`location.hash = '#lesson/${fx.L1}'`);
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && ${PEEK_AT_REST} && PEEKS.has(peekKey('lesson', ${JSON.stringify(fx.L1)})) && !!document.querySelector('#drawer-body a[href="#inbox"]')`, "the lesson's peek with its read, its Inbox link");
    await soon(STEADY('#drawer-body a[href="#inbox"]'), 'the link still');
    await p.click('#drawer-body a[href="#inbox"]');
    await soon(`${ON_INBOX} && ${PEEK_AT_REST} && ${TOP('#threads')}`, 'the panel opened from the peek, on top');
    await p.click('#th-close');
    await soon(`!${IS_OPEN} && ${PEEK_AT_REST} && ${TOP('#drawer')}`, 'the panel closed: the peek on top');
    // (left by a page's hash, as the nav and the roads leave theirs: × here walks back through the panel's entries)
    await p.ev("location.hash = '#overview'");
    await soon("location.hash === '#overview' && document.getElementById('drawer').hidden", 'Overview, the peek closed');
    await size(1440, 900);
    await soon('innerWidth === 1440', 'at 1440');
  });

  // An Inbox road from a peek on top of the panel, at 900px and below (final-2 F2-1): it is the last thing opened, so the
  // panel comes on top, the peek staying under it (kit-88: a peek the link is in stays open). kit-88's How it changes on
  // a defaulted question's peek opened from the Answered list: the owner sees the focused Overrule box, nothing over it;
  // × on the panel gives the peek back on top. The lesson peek's Inbox link, the same.
  await t.test('an Inbox road from a peek over the panel, at 900px and below', async () => {
    await p.send('Page.bringToFront');
    const D = fx.defaulted;
    const TOP = (sel, box = sel) => `(() => { const b = document.querySelector(${JSON.stringify(box)})?.getBoundingClientRect(); if (!b || !b.width) return false; return !!document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest(${JSON.stringify(sel)}); })()`;
    const PEEK_AT_REST = "(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none')";
    const OVR = `#th-inbox #a-${D} textarea[data-overrule="${D}"]`;
    // where things are, for a message
    const where = () => p.ev(`(() => { const i = document.querySelector(${JSON.stringify(OVR)}), r = i?.getBoundingClientRect(), e = r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { hash: location.hash, body: document.body.className, active: document.activeElement?.outerHTML.slice(0, 80), atInput: e ? (e.id || e.className || e.tagName) + ' in ' + (e.closest('#threads,#drawer')?.id ?? '-') : null }; })()`);
    await size(720, 800);
    await soon('innerWidth === 720', 'at 720');
    await p.ev("location.hash = '#goals?th=resolved'");
    await soon(`location.hash === '#goals?th=resolved' && ${ON_PAGE('goals')} && ${ON_INBOX}`, 'Goals, the panel on Resolved');
    // the defaulted question's row opens its Answered card (kit-713), its #q/ link: its peek, on top of the panel
    await showCard(p, soon, `answered:${D}`, `a-${D}`);
    const QL = `#th-inbox #a-${D} a[href="#q/${D}"]`;
    await soon(`!!document.querySelector(${JSON.stringify(QL)})`, "the defaulted card's #q/ link");
    await p.ev(`document.querySelector(${JSON.stringify(QL)}).scrollIntoView({ block: 'center' }); void 0`);
    await soon(STEADY(QL), 'the link at rest');
    await p.click(QL);
    await soon(`location.hash === '#q/${D}' && ${PEEK_AT_REST} && !!document.querySelector('#drawer-body [data-answered-go]')`, "the defaulted question's peek, its How it changes link");
    assert.equal(await p.ev(TOP('#drawer')), true, 'the peek is on top of the panel');
    await soon(STEADY('#drawer-body [data-answered-go]'), 'the How it changes link at rest');
    await p.click('#drawer-body [data-answered-go]');
    // the panel on Inbox and on top, its Overrule box focused and the element at its centre (nothing over it)
    const SEEN_FOCUSED = `${ON_INBOX} && document.activeElement === document.querySelector(${JSON.stringify(OVR)}) && ${TOP(`#a-${D}`, OVR)} && ${TOP('#threads', '#th-tabs')}`;
    await soon(SEEN_FOCUSED, 'How it changes: the panel on Inbox on top, the focused Overrule box seen')
      .catch(async (e) => { e.message += `; ${JSON.stringify(await where())}`; throw e; });
    await p.ev(FRAMES);
    assert.equal(await p.ev(SEEN_FOCUSED), true, `still, a frame later: ${JSON.stringify(await where())}`);
    // × on the panel: the peek it was opened from, on top again
    await p.click('#th-close');
    await soon(`!${IS_OPEN} && location.hash === '#q/${D}' && ${PEEK_AT_REST} && ${TOP('#drawer')}`, '× on the panel: the peek on top again');
    await p.ev("location.hash = '#overview'");
    await soon("location.hash === '#overview' && document.getElementById('drawer').hidden", 'Overview, the peek closed');
    // the lesson peek's Inbox link, from a lesson peek opened over the panel
    await p.ev("location.hash = '#goals?th=inbox'");
    await soon(`location.hash === '#goals?th=inbox' && ${ON_INBOX}`, 'Goals, the panel on Inbox again');
    const LL = '#th-inbox #probe-lesson';
    await p.ev(`(() => { const a = document.createElement('a'); a.id = 'probe-lesson'; a.href = '#lesson/${fx.L1}'; a.textContent = 'the lesson'; document.getElementById('th-inbox').prepend(a); })()`);
    await p.ev(`document.querySelector(${JSON.stringify(LL)}).scrollIntoView({ block: 'center' }); void 0`);
    await soon(STEADY(LL), 'the lesson link at rest');
    await p.click(LL);
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && ${PEEK_AT_REST} && !!document.querySelector('#drawer-body a[href="#inbox"]')`, "the lesson's peek, its Inbox link");
    assert.equal(await p.ev(TOP('#drawer')), true, 'the lesson peek is on top of the panel');
    await soon(STEADY('#drawer-body a[href="#inbox"]'), 'the Inbox link at rest');
    await p.click('#drawer-body a[href="#inbox"]');
    await soon(`${ON_INBOX} && ${TOP('#threads')} && ${TOP('#threads', '#th-tabs')}`, "the lesson peek's Inbox link: the panel on Inbox, on top")
      .catch(async (e) => { e.message += `; ${JSON.stringify(await where())}`; throw e; });
    await p.click('#th-close');
    await soon(`!${IS_OPEN} && ${PEEK_AT_REST} && ${TOP('#drawer')}`, '× on the panel: the lesson peek on top again');
    await p.ev("document.getElementById('probe-lesson')?.remove(); location.hash = '#overview'");
    await soon("location.hash === '#overview' && document.getElementById('drawer').hidden", 'Overview, the peek closed');
    await size(1440, 900);
    await soon('innerWidth === 1440', 'at 1440');
  });

  // AC9 (done-when 9): the artifact viewer, /view/artifact/<slug>, has no Inbox data and no render(): its panel registers
  // the same tabs, the Inbox tab shows hello's count and one line to the dashboard's Inbox; its button opens Threads
  // (ruling m-20261115-230458641-supervisor). A fixture and a tab of its own.
  await t.test('/view/', async () => {
    const F = threadsFixture('inbox-view-tab');
    const dir = path.join(F.old, 'docs/devteam/project/artifacts/viewer-mock');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'artifact.json'), JSON.stringify({ v: 1, title: 'Viewer mock', summary: 'A page to point at', by: 'supervisor', for: [] }));
    fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><body><p id="art">the mock</p></body></html>');
    F.g(['add', '-A', dir], F.old);
    F.g(['commit', '-qm', 'artifact: viewer-mock'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    F.sup(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]', '--goal', F.goal, '--stake', '1', '--urgency', '1']);
    const later = cleanup(t);
    later(() => F.done());
    const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
    later(() => dash.stop());
    await until(async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/api/hello`)).json()).inbox === 1; } catch { return false; } }, "hello's inbox");
    const v = await chrome.newPage();
    later(() => v.close());
    await v.send('Page.enable');
    await v.send('Runtime.enable');
    await v.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await v.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__asked = []; { const rf = window.fetch; window.fetch = (u, o) => { window.__asked.push(String(u)); return rf(u, o); }; }" });
    await v.send('Page.navigate', { url: `http://127.0.0.1:${port}/view/artifact/viewer-mock` });
    const vs = soonIn(v, 30000, () => dash.out());
    await vs("document.documentElement.classList.contains('viewer') && typeof TL === 'object' && TL.have > 0 && document.querySelector('#tt-peek .n.q')?.textContent === '1'", 'the viewer, its threads and hello read');

    // the button opens the panel on Threads (kit-89), not Inbox
    await v.click('#tt-peek');
    // kit-712: Threads is the Inbox filter's, under the Inbox tab; the tab list is Inbox | Terminal
    await vs(`${AT_REST} && document.querySelector('#th-tabs [role="tab"][aria-selected="true"]')?.dataset.tab === 'inbox' && document.querySelector('${THF('threads')}')?.getAttribute('aria-pressed') === 'true'`, 'the panel open on Threads');
    assert.deepEqual(await v.ev('threadsTabs.list().map((t) => t.id)'), ['inbox', 'terminal']);
    // kit-712 (spec: no data in /view/): the Inbox tab leaves q out (hello's inbox counts lessons and prompts too, so it is
    // not q) and counts t over the open threads, of which this fixture has none: no number (was: hello's inbox, 1). The
    // button, #tt-peek, keeps hello's 1 (asserted above)
    await vs("!!document.querySelector('#th-tabs [data-tab=\"inbox\"]') && document.querySelector('#th-tabs [data-tab=\"inbox\"] .n') === null", "the Inbox tab has no count: no q without data, no thread");
    // the tab: one line to the dashboard's Inbox; #th-inbox stays hidden (no data here)
    // kit-712: the Inbox tab is already shown, so All is the filter's button
    await v.click(THF('inbox'));
    await vs(`document.querySelector('#th-tabs [data-tab="inbox"]')?.getAttribute('aria-selected') === 'true' && !!document.querySelector('#th-pane a')`, 'the Inbox tab chosen');
    const pane = await v.ev(`(() => { const as = [...document.querySelectorAll('#th-pane a')]; return { n: as.length, text: as[0]?.textContent, href: as[0]?.getAttribute('href'), cls: as[0]?.className, inbox: !!document.getElementById('th-inbox') && !document.getElementById('th-inbox').hidden && document.getElementById('th-inbox').getClientRects().length > 0 }; })()`);
    assert.deepEqual(pane, { n: 1, text: 'Answer questions on the dashboard.', href: '/#overview?th=inbox', cls: 'linkish', inbox: false });
    assert.equal(await v.ev("document.querySelector('#th-tabs [data-tab=\"inbox\"] .n')"), null, 'the tab still has no count');
    assert.equal(await v.ev("document.querySelector('#tt-peek .n.q')?.textContent"), '1', "the button's count stays hello's");
    assert.equal(await v.ev("location.pathname + location.hash"), '/view/artifact/viewer-mock', 'no route');
    assert.deepEqual(await v.ev("window.__asked.filter((u) => u.startsWith('/api/data'))"), [], '/api/data never asked');
  });

});
