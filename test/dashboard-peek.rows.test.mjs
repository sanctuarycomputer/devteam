// The side peek (kit-88): the frame over the viewer and beside the top-right button; rows and cards open their records (split from test/dashboard-peek.test.mjs, kit-226).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { kit, peekFixture, until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { peekPage, frameSeed, RECORD, isOpen, atRest, isClosed, peekHashes } from './lib/dashboard-peek-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// seen: laid out, visible and not transparent
const SEEN = `const seen = (el) => { if (!el) return false; const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) > 0 && el.getClientRects().length > 0; };`;

test('the frame (part 2 of 2: slide out survives, the viewer over the scrim, the top-right button)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, size, soon, load } = await peekPage(t, { seed: frameSeed, name: 'frame' });
  const T = ids.ticket;
  await size(1440, 900);
  await load('#board');
  await soon(`!!document.querySelector('#board [data-ticket="${T}"]')`, 'the ticket on Board');
  // the ticket's peek over Board (kit-268): openPeek's legacy head #ticket/<T>, assigned on Board, is rewritten to it
  const TK_BOARD = `#board?p=${encodeURIComponent(`ticket/${T}`)}`;
  // the viewer's own head (kit-273): its p on the page head it opens over (a peek's p replaced)
  const AV_P = encodeURIComponent(`artifact/main/${ids.artifact}`);
  const openPeek = async (hash) => {
    await p.ev(`location.hash = ${JSON.stringify(hash)}`);
    await soon(atRest, `${hash} open`);
  };
  const closePeek = async () => {
    await p.ev("document.getElementById('drawer-close').click()");
    await soon(isClosed, 'the peek closed');
  };

  // A close during the slide in, or in the frame it ends, still slides out (kit-289): the slide in's own
  // transitioncancel (or a late transitionend), sent with the next frame, must not hide the drawer at once.
  // Each close clears __tr in its own task, so the first transitionrun read after it is the slide out's.
  const slidesOut = async (what) => {
    await soon("window.__tr.some((x) => x.type === 'transitionrun')", `${what}: the slide out runs`);
    assert.equal(await p.ev("window.__tr.find((x) => x.type === 'transitionrun').hidden"), false, `${what}: shown when the slide out's transitionrun arrives`);
    await soon(isClosed, `${what}: closed`);
    assert.equal(await p.ev('window.__cut'), null, `${what}: not hidden while its slide out ran`);
    await soon("window.__tr.some((x) => x.type === 'transitionend')", `${what}: the slide out ended`);
    await soon('window.__endHidden !== null', `${what}: the slide out's own end heard`);
    assert.equal(await p.ev('window.__endHidden'), true, `${what}: hidden by the slide's own end`);
  };
  // Open from Board and close from the task in which ready(a) first holds (a: the slide in's animation, or
  // null once it is gone), polled from setTimeout tasks as a CDP evaluate or a key event lands: between frames.
  const closeWhen = async (ready) => {
    await p.ev("location.hash = '#board'");
    await soon(isClosed, 'back on Board');
    await p.ev(RECORD);
    return p.ev(`new Promise((resolve) => {
      const d = document.getElementById('drawer'), t0 = performance.now(), ready = ${ready};
      let began = false;
      location.hash = '#ticket/${T}';
      (function poll() {
        const a = d.getAnimations().find((x) => x.transitionProperty === 'transform') || null;
        if (a) began = true;
        if (began && ready(a)) { window.__tr.length = 0; document.getElementById('drawer-close').click(); return resolve(true); }
        if (performance.now() - t0 > 5000) return resolve(false);
        setTimeout(poll, 0);
      })();
    })`);
  };

  await t.test('slide out survives: a leftover cancel from the slide in', async () => {
    await openPeek(`#ticket/${T}`);
    await p.ev(RECORD);
    const hidden = await p.ev(`(() => {
      const d = document.getElementById('drawer');
      window.__tr.length = 0;
      document.getElementById('drawer-close').click();
      d.dispatchEvent(new TransitionEvent('transitioncancel', { propertyName: 'transform', bubbles: true }));
      return d.hidden;
    })()`);
    assert.equal(hidden, false, 'a leftover cancel from the slide in leaves the slide out running');
    await slidesOut('leftover cancel');
  });

  await t.test('slide out survives: a close mid slide in', async () => {
    // mid slide: drawn (its transitionrun sent) and 40-200 ms into its 280. A try counts once the slide in's
    // cancel reached the page while the slide out ran (__hit). It is tried again when the poll missed the
    // window, or when one slow frame on a loaded runner outlasted the shorter reversed slide out (over before
    // Chrome sent its events, so nothing is left to cut short, and hiding then is right)
    let hit = false;
    for (let i = 0; i < 8 && !hit; i++) {
      if (!(await closeWhen("(a) => !!a && window.__tr.some((x) => x.type === 'transitionrun') && a.currentTime >= 40 && a.currentTime <= 200"))) continue;
      await soon(isClosed, 'closed');
      hit = await p.ev('window.__hit');
    }
    assert.ok(hit, 'closed mid slide in, and its leftover cancel came while the slide out ran');
    await slidesOut('mid slide in');
  });

  await t.test('slide out survives: a close in the frame the slide in ends', async () => {
    for (let i = 1; i <= 5; i++) {
      assert.ok(await closeWhen('(a) => !a'), `round ${i}: closed as the slide in ended`);
      await soon("window.__tr.some((x) => x.type === 'transitionrun')", `round ${i}: the slide out runs`);
      assert.equal(await p.ev("window.__tr.find((x) => x.type === 'transitionrun').hidden"), false, `round ${i}: shown when the slide out's transitionrun arrives`);
      await soon(isClosed, `round ${i}: closed`);
      assert.equal(await p.ev('window.__cut'), null, `round ${i}: not hidden while its slide out ran`);
    }
  });

  await t.test('a slide out that sends neither end nor cancel still hides: the safety net, well past --dur', async () => {
    await openPeek(`#ticket/${T}`);
    // the frame's transitionend and transitioncancel stopped on the way down (a background tab, a frame
    // whose display changed): the slide runs, and nothing tells peekHide it is over
    const r = await p.ev(`new Promise((resolve) => {
      const d = document.getElementById('drawer'), swallowed = [];
      const swallow = (e) => { if (e.target === d) { swallowed.push(e.type); e.stopPropagation(); } };
      for (const ty of ['transitionend', 'transitioncancel']) addEventListener(ty, swallow, true);
      let ran = false;
      d.addEventListener('transitionrun', (e) => { if (e.propertyName === 'transform') ran = true; });
      const dur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur'));
      let mo = null;
      const done = (hiddenAt) => { for (const ty of ['transitionend', 'transitioncancel']) removeEventListener(ty, swallow, true); mo.disconnect(); resolve({ ran, hiddenAt, swallowed, dur, open: document.body.classList.contains('peek-open') }); };
      const t0 = performance.now();
      mo = new MutationObserver(() => { if (d.hidden) done(Math.round(performance.now() - t0)); });
      mo.observe(d, { attributes: true, attributeFilter: ['hidden'] });
      setTimeout(() => done(null), 6000);
      document.getElementById('drawer-close').click();
    })`);
    assert.ok(r.dur > 0, `a slide to run: --dur ${r.dur}`);
    assert.ok(r.ran, `the slide out ran: ${JSON.stringify(r)}`);
    assert.ok(r.hiddenAt !== null, `hidden, with no end or cancel: ${JSON.stringify(r)}`);
    assert.ok(r.hiddenAt >= r.dur + 900, `by the safety net, not the slide's own timer: ${JSON.stringify(r)}`);
    assert.equal(r.open, false, 'and closed');
    await soon(isClosed, 'the scrim gone too');
  });

  await t.test('a preview over the scrim: overlay-open shows it, and its close clears it', async () => {
    // a fresh visit (see the viewer cases below)
    await load('#library');
    await p.ev("location.hash = '#library?p=preview%2Fcalm-river'");
    await soon("!document.getElementById('artifact-view').hidden && document.body.classList.contains('overlay-open') && !document.getElementById('scrim').hidden && getComputedStyle(document.getElementById('scrim')).opacity === '1'", 'the preview over the scrim');
    // the preview's note is a flash above the viewer (kit-739), whose bar slides in and moves the viewer down: let it go and
    // let the viewer stand still before aiming at its close
    await p.ev("(unflash('viewer:*'), true)");
    await soon("(async () => { const top = () => document.getElementById('artifact-view').getBoundingClientRect().top; const a = top(); await new Promise((r) => setTimeout(r, 300)); return top() === a; })()", 'the viewer settled');
    await p.click('#av-close');
    await soon("document.getElementById('artifact-view').hidden && !document.body.classList.contains('overlay-open') && document.getElementById('scrim').hidden", 'the preview closed, overlay-open cleared');
  });

  // the viewer's frame has loaded the artifact (a frame of its own process: the page hears it, as a load in the
  // capture phase on the frame with a src); armed after each visit's load, before the viewer opens
  const armLoad = () => p.ev("window.__avLoaded = false; if (!window.__avArmed) { window.__avArmed = true; document.addEventListener('load', (e) => { if (e.target.id === 'av-frame' && e.target.getAttribute('src')) window.__avLoaded = true; }, true); } true");
  const frameLoaded = () => p.ev('window.__avLoaded === true');
  await t.test('the shared scrim: the viewer and a review show it and close on it; the viewer leaves a peek it opened over', async () => {
    const scrimShown = "(!document.getElementById('scrim').hidden && getComputedStyle(document.getElementById('scrim')).opacity === '1')";
    const scrimClick = async () => {
      // the window's left edge: the scrim, outside the viewer (80% centred) and the review (96vw at the right)
      const at = await p.ev("(() => { const e = document.elementFromPoint(6, 450); return e && e.id; })()");
      assert.equal(at, 'scrim', 'the scrim takes the click');
      await p.clickAt(6, 450);
    };
    // the viewer over nothing
    await p.ev("location.hash = '#library'");
    await soon(isClosed, 'no peek');
    await p.ev(`location.hash = '#library?p=${AV_P}'`);
    await soon(`!document.getElementById('artifact-view').hidden && ${scrimShown}`, 'the viewer over the scrim');
    await scrimClick();
    await soon("document.getElementById('artifact-view').hidden && document.getElementById('scrim').hidden && !document.body.classList.contains('overlay-open')", 'the viewer closed by the scrim');
    // a review over nothing
    await p.ev("location.hash = '#review-preview?path=review%2Fpage.html&ref=main'");
    await soon(`!document.getElementById('review-view').hidden && ${scrimShown}`, 'the review over the scrim');
    await scrimClick();
    await soon("document.getElementById('review-view').hidden && document.getElementById('scrim').hidden && !document.body.classList.contains('overlay-open')", 'the review closed by the scrim');
    // the viewer over a peek: closing it shows the peek again (a fresh visit, so each case's history is short;
    // see load())
    await load('#board');
    await openPeek(`#ticket/${T}`);
    await soon(`location.hash === ${JSON.stringify(TK_BOARD)}`, 'the legacy head rewritten over Board');
    // DEVTEAM_TEST_FRAME_LATENCY_MS=n holds the viewer's frame back until after the close is pressed, the order
    // CI's speed gives
    const FL = Number(process.env.DEVTEAM_TEST_FRAME_LATENCY_MS) || 0;
    const latency = (ms) => p.send('Network.emulateNetworkConditions', { offline: false, latency: ms, downloadThroughput: -1, uploadThroughput: -1 });
    if (FL) { await p.send('Network.enable'); await latency(FL); }
    // (taken off again however the section ends, so a later subtest's failure is never the knob's)
    try {
      await p.ev(`location.hash = '#board?p=${AV_P}'`);
      await soon("!document.getElementById('artifact-view').hidden", 'the viewer over the peek');
      await p.click('#av-close');
      await soon(`document.getElementById('artifact-view').hidden && location.hash === ${JSON.stringify(TK_BOARD)}`, 'the viewer closed');
      assert.ok(await p.ev(isOpen), 'the peek is still open');
      assert.ok(await p.ev(scrimShown), 'with its scrim');
      await closePeek();
    } finally {
      if (FL) await latency(0).catch(() => {});
    }
    // the viewer over a review: closing it leaves the review's scrim dark (R1)
    await load('#library');
    await p.ev("location.hash = '#review-preview?path=review%2Fpage.html&ref=main'");
    await soon(`!document.getElementById('review-view').hidden && ${scrimShown}`, 'the review');
    await armLoad();
    await p.ev(`location.hash = '#library?p=${AV_P}'`);
    await soon("!document.getElementById('artifact-view').hidden", 'the viewer over the review');
    await until(frameLoaded, "the viewer's frame loaded");
    await p.click('#av-close');
    await soon("document.getElementById('artifact-view').hidden && location.hash.startsWith('#review-preview')", 'back to the review');
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(await p.ev(`!document.getElementById('review-view').hidden && document.body.classList.contains('overlay-open') && ${scrimShown}`), 'the review keeps its scrim');
    // and the review's own close then lands on the page under it: the viewer's close, its frame loaded, left no
    // frame entry for its history.back() to step instead (kit-303)
    await scrimClick();
    await soon("document.getElementById('review-view').hidden && document.getElementById('scrim').hidden && !document.body.classList.contains('overlay-open')", 'the review closed by the scrim after the viewer');
    assert.equal(await p.ev('location.hash'), '#library', 'the review closed to #library');
    await load('#board');
  });

  await t.test('a peek under a closed viewer closes to #board, and a reload shows the board (kit-303)', async () => {
    // the viewer's frame has loaded before its ×, as a person's has ('the shared scrim' closes it loaded or not)
    await load('#board');
    await openPeek(`#ticket/${T}`);
    await armLoad();
    await p.ev(`location.hash = '#board?p=${AV_P}'`);
    await soon("!document.getElementById('artifact-view').hidden", 'the viewer over the peek');
    await until(frameLoaded, "the viewer's frame loaded");
    await p.click('#av-close');
    await soon(`document.getElementById('artifact-view').hidden && location.hash === ${JSON.stringify(TK_BOARD)}`, 'the viewer closed by ×');
    await closePeek();
    // the peek's close lands on the page it was opened over, not on an entry the viewer's frame left
    // (kit-303): a reload then shows the board, with no peek. closePeek waits for the slide out, not for the
    // history.go it started, so the hash is read after the same settle as the history checks
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await p.ev('location.hash'), '#board', 'the peek closed to #board');
    await p.ev('window.__beforeReload = true');
    await p.send('Page.reload');
    await soon("!window.__beforeReload && location.protocol === 'http:' && !!document.querySelector('main') && !document.querySelector('main.waiting')", 'the dashboard drawn again');
    assert.equal(await p.ev('location.hash'), '#board', 'reloaded on #board');
    const after = await p.ev(`({ closed: ${isClosed}, board: document.getElementById('board').classList.contains('on') })`);
    assert.deepEqual(after, { closed: true, board: true }, 'the reload shows the board, not the ticket');
    await load('#board');
  });

  await t.test('closing the viewer by its × adds no history entry once its frame has loaded (kit-303)', async () => {
    // back to the peek's entry, with the viewer's entry still ahead of it: an entry the close pushed for the frame
    // would have replaced that one, and the peek's next close would move only the frame
    const nav = () => p.send('Page.getNavigationHistory');
    await load('#board');
    await openPeek(`#ticket/${T}`);
    await armLoad();
    await p.ev(`location.hash = '#board?p=${AV_P}'`);
    await soon("!document.getElementById('artifact-view').hidden", 'the viewer over the peek');
    await until(frameLoaded, "the viewer's frame loaded");
    const open = await nav();
    await p.click('#av-close');
    await soon(`document.getElementById('artifact-view').hidden && location.hash === ${JSON.stringify(TK_BOARD)}`, 'the viewer closed by ×');
    await new Promise((r) => setTimeout(r, 400));
    const shut = await nav();
    assert.equal(shut.entries.length, open.entries.length, 'as many entries');
    assert.equal(shut.currentIndex, open.currentIndex - 1, 'one back');
    assert.match(shut.entries[open.currentIndex].url, /[?&]p=artifact%2F/, "the viewer's entry is still ahead");
    await closePeek();
    await load('#board');
  });

  await t.test('closing the viewer by a route away adds no history entry once its frame has loaded (kit-303)', async () => {
    // history.length goes up by the new hash's entry, and by none for the frame
    await load('#library');
    await armLoad();
    // the legacy head (kit-273): the old head assigned in the running page lands on its p over #library, in place
    const n0 = await p.ev('history.length');
    await p.ev(`location.hash = '#artifact/main/${ids.artifact}'`);
    await soon("!document.getElementById('artifact-view').hidden", 'the viewer');
    assert.deepEqual(await p.ev('[location.hash, history.length]'), [`#library?p=${AV_P}`, n0 + 1], "the old head lands on #library?p=, one entry (the assignment's own), none from the rewrite");
    await until(frameLoaded, "the viewer's frame loaded");
    const before = await p.ev('history.length');
    await p.ev("location.hash = '#board'");
    await soon("document.getElementById('artifact-view').hidden && document.getElementById('board').classList.contains('on')", 'the viewer closed by a route');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await p.ev('history.length'), before + 1, "the route's entry only");
    await load('#board');
  });

  await t.test('the top-right button stays reachable beside the peek', async () => {
    // a fresh visit: a kit-303 case that failed partway leaves no viewer or peek here
    await load('#board');
    const m = () => p.ev(`(() => { ${SEEN}
      const tt = document.querySelector('.pagebar .tt'), tp = document.getElementById('tt-peek'), d = document.getElementById('drawer');
      const r = tp?.getBoundingClientRect(), tr = tt.getBoundingClientRect(), dr = d.getBoundingClientRect();
      const hit = r && r.width ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      const ttAt = document.elementFromPoint(tr.left + tr.width / 2, tr.top + tr.height / 2);
      return { ttSeen: seen(tt), ttVis: getComputedStyle(tt).visibility, tpSeen: seen(tp), right: r?.right, top: r?.top, ttTop: tr.top, drawerLeft: dr.left, hit: !!(hit && hit.closest('#tt-peek')),
        ttOnTop: !!(ttAt && ttAt.closest('.pagebar .tt')), tpPointer: tp ? getComputedStyle(tp).pointerEvents : null, text: tp?.textContent.trim(), ttText: tt.textContent.trim(), onBody: tp?.parentElement === document.body, ids: document.querySelectorAll('#inbox-btn-n').length, tpIds: tp ? tp.querySelectorAll('[id]').length : -1 };
    })()`);
    // no peek: the mirror isn't shown, .tt is
    let v = await m();
    assert.ok(v.onBody, '#tt-peek is on <body>');
    assert.equal(v.tpSeen, false, 'no peek: #tt-peek not shown');
    assert.equal(v.ttSeen, true, 'no peek: .tt shown');
    // and not clickable where it would sit: what is there is not it, and it takes no pointer
    assert.equal(v.hit, false, 'no peek: elementFromPoint where #tt-peek sits is not it');
    assert.equal(v.tpPointer, 'none', 'no peek: #tt-peek takes no pointer');
    assert.ok(v.ttOnTop, 'no peek: .tt takes the click at its place');
    await openPeek(`#ticket/${T}`);
    await soon(`(() => { ${SEEN} return seen(document.getElementById('tt-peek')) && getComputedStyle(document.getElementById('tt-peek')).opacity === '1'; })()`, '#tt-peek shown');
    v = await m();
    assert.equal(v.ttVis, 'hidden', '.pagebar .tt is visibility: hidden while the mirror shows');
    assert.ok(v.right <= v.drawerLeft - 16 + 1, `its right (${v.right}) is --header-pad left of the drawer (${v.drawerLeft})`);
    assert.ok(Math.abs(v.top - v.ttTop) <= 1, `level with .tt: ${v.top} vs ${v.ttTop}`);
    assert.ok(v.hit, 'above the scrim: its centre is #tt-peek');
    assert.equal(v.text, v.ttText, 'its text is .tt\'s');
    assert.equal(v.ids, 1, 'one #inbox-btn-n: the copy carries no ids');
    assert.equal(v.tpIds, 0, 'no id in the mirror\'s copy');
    // the counts change: the mirror follows within a frame
    await p.ev("document.getElementById('inbox-btn-n').textContent = '42'; void 0");
    await p.ev('new Promise((r) => requestAnimationFrame(() => r(true)))');
    v = await m();
    assert.equal(v.text, v.ttText, 'it follows .tt');
    assert.match(v.text, /42/);
    // fades rather than pops
    const tr = await p.ev("getComputedStyle(document.getElementById('tt-peek')).transitionProperty");
    assert.match(tr, /opacity/, 'it fades');
    // no room beside the peek (840px and below): no mirror, and .tt is left as it is (under the peek)
    for (const [w, h] of [[800, 800], [720, 800]]) {
      await size(w, h);
      await soon(`(() => { ${SEEN} const tp = document.getElementById('tt-peek'); return innerWidth === ${w} && getComputedStyle(tp).display === 'none' && !seen(tp); })()`, `${w}px: #tt-peek not rendered`);
      v = await m();
      assert.equal(v.tpSeen, false, `${w}px: #tt-peek not shown`);
      assert.notEqual(v.ttVis, 'hidden', `${w}px: .tt not visibility: hidden`);
      assert.equal(v.ttOnTop, false, `${w}px: .tt is under the peek`);
    }
    await size(1440, 900);
    await soon(`(() => { ${SEEN} return seen(document.getElementById('tt-peek')) && getComputedStyle(document.getElementById('tt-peek')).opacity === '1'; })()`, '#tt-peek shown again');
    // its click is .tt's
    await p.ev("window.__ttc = 0; document.querySelector('.pagebar .tt').addEventListener('click', () => { window.__ttc++; }); void 0");
    await p.click('#tt-peek');
    await soon('window.__ttc === 1', ".tt's click ran");
    // .tt opens the Threads panel beside the peek (kit-89): the peek closed, then the panel
    await soon("document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'", 'the Threads panel, at rest');
    await p.click('#drawer-close');
    await soon(isClosed, 'the peek closed');
    if (await p.ev("document.body.classList.contains('threads-open')")) await p.click('#th-close');
    await soon("!document.body.classList.contains('threads-open')", 'the panel closed');
    await soon(`(() => { ${SEEN} return !seen(document.getElementById('tt-peek')) && seen(document.querySelector('.pagebar .tt')); })()`, 'no peek: .tt again');
  });
});

// Every row and card opens its record (spec §2.5, AC6): Board's ticket cards and Progress rows on a
// click and on Enter; every record card's title link and its ⋯ menu's Open in side peek; the one Copy
// ID; a click on the ⋯, a link or a control inside a card does only its own thing; the ticket and
// incident cards look as they did as buttons; peekFor gives every opener's hash, which route() opens.
test('rows and cards', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, size, soon, load } = await peekPage(t, { fixture: peekFixture, name: 'rows' });
  await size(1440, 900);
  const J = JSON.stringify;
  // Chrome's navigation throttle (see 'the peeks'): past NAV_BUDGET navigations a fresh visit
  const NAV_BUDGET = 120;
  const visit = async (hash) => {
    await load(hash);
    await p.ev("window.__navn = 0; navigation.addEventListener('navigate', () => { window.__navn++; }); void 0");
  };
  await visit('#board');
  // on a page, no peek open
  const on = async (hash) => {
    if (await p.ev('window.__navn') > NAV_BUDGET) await visit(hash);
    else if (await p.ev(`location.hash !== ${J(hash)}`)) await p.ev(`location.hash = ${J(hash)}; void 0`);
    await soon(`location.hash === ${J(hash)} && !document.body.classList.contains('peek-open') && document.getElementById('drawer').hidden`, `on ${hash}`);
  };
  // the peek in the address (kit-268): the head's p, the peek's own head (a data-open value, or a link's href without
  // its #), decoded; null with no peek. The page's head carries it: a legacy head opened on a page is rewritten to it
  const PEEK_HEAD = "(() => { const v = parseHead(location.hash, SHELL_ROUTES).state?.p; return v === undefined ? null : decodeURIComponent(v); })()";
  // the peek a data-open value names: its p (decoded) and its kind's drawer, open
  const opened = (open, what) => soon(`(() => { const want = ${J(open)}; const k = want.startsWith('file?') ? 'file' : want.split('/')[0];
    return ${PEEK_HEAD} === decodeURIComponent(want) && DRAWER.kind === k && !document.getElementById('drawer').hidden; })()`, what);
  const settle = () => new Promise((r) => setTimeout(r, 200));
  const enter = (expr) => p.ev(`(() => { const el = ${expr}; el.focus(); if (document.activeElement !== el) return 'not focused';
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); return true; })()`);
  const CARDS = '.card[data-open], .tcard[data-open]';
  const T = ids.ticket;
  const tcard = `document.querySelector('#board [data-ticket="${T}"]')`;

  await t.test('Board: a ticket card opens on a click and on Enter', async () => {
    await on('#board');
    await soon(`!!${tcard}`, 'the ticket on Board');
    assert.deepEqual(await p.ev(`(() => { const c = ${tcard}; return [c.tagName, c.getAttribute('role'), c.getAttribute('tabindex'), decodeURIComponent(c.dataset.open ?? '')]; })()`), ['DIV', 'button', '0', `ticket/${T}`]);
    await p.ev(`${tcard}.click(); void 0`);
    await opened(`ticket/${T}`, 'a click on the card');
    await on('#board');
    assert.equal(await enter(tcard), true);
    await opened(`ticket/${T}`, 'Enter on the focused card');
  });

  await t.test('Progress: a row opens on a click and on Enter', async () => {
    await on('#progress');
    await soon("!!document.querySelector('#w-features .row')", 'the feature rows');
    const rows = await p.ev("[...document.querySelectorAll('#w-features .row, #w-stories .row, #w-releases .row, #w-waves .row')].map((r) => [r.dataset.open ?? null, r.getAttribute('tabindex')])");
    assert.ok(rows.length >= 4, `rows: ${J(rows)}`);
    for (const [open, tab] of rows) assert.ok(open && tab === '0', `every Progress row opens its record and takes focus: ${J(rows)}`);
    for (const [box, kind] of [['#w-features', 'feature'], ['#w-stories', 'story'], ['#w-releases', 'release'], ['#w-waves', 'wave']]) {
      await on('#progress');
      const row = `document.querySelector('${box} .row[data-open]')`;
      const open = await p.ev(`${row}.dataset.open`);
      assert.equal(open.split('/')[0], kind, `${box}: its record's kind`);
      await p.ev(`${row}.querySelector('.meter').click(); void 0`);
      await opened(open, `${box}: a click on the row`);
      await on('#progress');
      assert.equal(await enter(row), true);
      await opened(open, `${box}: Enter on the focused row`);
    }
  });

  // each page's record cards, where they are drawn (kit-96: the Loop's feeds are tables now, not cards with ⋯ menus, so they
  // are not here; their rows are checked by A5 in dashboard-loop.test.mjs, and the Loop-row block of the test below)
  const PLACES = [['#goals', '#goals-list'], ['#board', '#board-cols'], ['#sensors', '#incidents']];
  // the Loop's tables (kit-96), one per tab: a row's own record is its first cell's [data-subject] (kind:id; a question is q/…)
  const LOOP_ROWS = [['#loop?lt=observe', '#observations'], ['#loop?lt=orient', '#knowledge'], ['#loop?lt=decide', '#decisions-feed'], ['#loop?lt=act', '#acts-feed']];
  const ROW_OWN = "(tr) => { const s = tr.querySelector('[data-subject]')?.dataset.subject; if (!s) return null; const i = s.indexOf(':'); return '#' + ({ question: 'q' }[s.slice(0, i)] ?? s.slice(0, i)) + '/' + s.slice(i + 1); }";
  // the first row, on any Loop tab, with a link to another record (a link inside a row is its own, the row's click or Enter never)
  const loopRowLink = async (go) => {
    for (const [page, box] of LOOP_ROWS) {
      await go(page);
      await soon(`!!document.querySelector(${J(box + ' table.db-t')})`, `${box}: drawn`);
      const link = await p.ev(`(() => { ${DEC} const own = ${ROW_OWN};
        for (const tr of document.querySelectorAll(${J(box + ' tr[data-row]')})) { const o = own(tr); if (!o) continue; const a = [...tr.querySelectorAll('a[href^="#"]')].find((x) => { const h = dec(x.getAttribute('href')); return h !== dec(o) && /^#(ticket|goal|feature|lesson|decision|act|problem|observation)\\//.test(h); });
          if (a) { window.__a = a; return { own: dec(o), href: dec(a.getAttribute('href')), box: ${J(box)} }; } }
        return null; })()`);
      if (link) return link;
    }
    return null;
  };
  const cardsIn = (sel) => `[...document.querySelectorAll(${J(sel)})].flatMap((x) => [...x.querySelectorAll(${J(CARDS)})])`;
  const DEC = 'const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };';

  await t.test('every record card: one ⋯ with Open in side peek and Copy ID, a title link, no Open link', async () => {
    const kinds = new Set();
    for (const [page, sel] of PLACES) {
      await on(page);
      await soon(`${cardsIn(sel)}.length > 0`, `${page}: its cards`);
      const cards = await p.ev(`(() => { ${DEC} return ${cardsIn(sel)}.map((c) => { const own = dec('#' + c.dataset.open);
        const menus = [...c.querySelectorAll('details.menu')].filter((m) => m.closest(${J(CARDS)}) === c);
        const pop = menus[0]?.querySelector('.pop'), mo = pop?.querySelector('[data-menu-open]'), cp = pop?.querySelector('[data-copy]');
        return { open: c.dataset.open, menus: menus.length, openIn: mo ? [mo.textContent.trim(), dec('#' + mo.dataset.menuOpen) === own] : null, copy: cp ? cp.textContent.trim() : null,
          title: (() => { const tl = [...c.querySelectorAll('a.title-link')].filter((a) => a.closest(${J(CARDS)}) === c && !a.closest('details.menu'));
            return tl.length > 0 && tl.every((a) => dec(a.getAttribute('href')) === own && !a.closest('.meta')) && (!!tl[0].closest('h4, .t, .act-head') || !!tl[0].querySelector(':scope > b, :scope > .badge')); })(), openLinks: [...c.querySelectorAll('a')].filter((a) => a.textContent.trim() === 'Open').length }; }); })()`);
      for (const c of cards) {
        kinds.add(decodeURIComponent(c.open).split('/')[0]);
        assert.deepEqual(c, { open: c.open, menus: 1, openIn: ['Open in side peek', true], copy: 'Copy ID', title: true, openLinks: 0 }, `${page}: ${c.open}`);
      }
    }
    // (kit-96: the observation, signal, problem, lesson, act and decision cards are the Loop's rows now)
    for (const k of ['goal', 'ticket']) assert.ok(kinds.has(k), `a ${k} card was checked: ${[...kinds].join(' ')}`);
    // no goal card keeps an Open link (Upkeep's included)
    await on('#goals');
    assert.equal(await p.ev("[...document.querySelectorAll('#goals .card.goal a')].filter((a) => a.textContent.trim() === 'Open').length"), 0, 'no Open link on a goal card');
  });

  await t.test('a card opens on its title, on Open in side peek, and on a click on itself', async () => {
    for (const [page, sel] of PLACES) {
      await on(page);
      const n = await p.ev(`${cardsIn(sel)}.length`);
      for (let i = 0; i < n; i++) {
        const card = `${cardsIn(sel)}[${i}]`;
        await on(page);
        const open = await p.ev(`${card}.dataset.open`);
        await p.ev(`(() => { ${DEC} const c = ${card}; c.querySelector('a.title-link').click(); })(); void 0`);
        await opened(open, `${page}: ${open}, its title link`);
        await on(page);
        await p.ev(`(() => { const d = ${card}.querySelector('details.menu'); d.open = true; window.__menu = d; d.querySelector('[data-menu-open]').click(); })(); void 0`);
        await opened(open, `${page}: ${open}, Open in side peek`);
        assert.equal(await p.ev('window.__menu.open'), false, `${page}: ${open}, the menu closes`);
        if (i === 0) {
          await on(page);
          await p.ev(`${card}.click(); void 0`);
          await opened(open, `${page}: ${open}, a click on the card`);
        }
      }
    }
    // Enter on a focused goal and incident card (a ticket card's: above)
    for (const [page, sel] of [['#goals', '#goals-list .card.goal[data-open]'], ['#sensors', '#incidents .tcard[data-open]']]) {
      await on(page);
      const el = `document.querySelector(${J(sel)})`;
      const open = await p.ev(`${el}.dataset.open`);
      assert.deepEqual(await p.ev(`[${el}.getAttribute('role'), ${el}.getAttribute('tabindex')]`), ['button', '0'], `${sel}: a button to the keyboard`);
      assert.equal(await enter(el), true);
      await opened(open, `${sel}: Enter on the focused card`);
    }
    // a Loop row (kit-96: the feeds are tables; a row that stands for a record is tabindex=0 and opens on Enter, as the card
    // did); a sensor's observations are rows in its peek now (kit-93), checked by A12 in dashboard-autonomy.test.mjs
    for (const [page, sel] of [['#loop?lt=observe', '#observations tr[data-row]']]) {
      await on(page);
      await soon(`!!document.querySelector(${J(sel)})`, `${sel}: drawn`);
      assert.equal(await p.ev(`[...document.querySelectorAll(${J(sel)})].every((c) => c.getAttribute('tabindex') === '0')`), true, `${sel}: every row focusable by the keyboard`);
      const el = `document.querySelector(${J(sel)})`;
      const open = await p.ev(`${el}.querySelector('[data-subject]').dataset.subject.replace(':', '/')`);
      assert.equal(await enter(el), true);
      await opened(open, `${sel}: Enter on the focused row`);
      // Enter on a link inside a row: the link's own thing (a link to another record goes there), never the row's handler;
      // a real Enter on a focused link follows it (the observation rows hold no such link in the fixture, so the first Loop row with one)
      const link = await loopRowLink(on);
      assert.ok(link, 'a Loop row with a link to another record');
      assert.equal(await p.ev(`(() => { const a = window.__a; a.focus(); if (document.activeElement !== a) return 'not focused';
        const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }); a.dispatchEvent(ev); return ev.defaultPrevented ? 'the row took it' : true; })()`), true, `${link.box}: Enter on a link is left to the link`);
      await p.ev('window.__a.click(); void 0');
      await soon(`${PEEK_HEAD} === ${J(link.href.slice(1))}`, `${link.box}: the link's own place: ${link.href}`);
      await settle();
      assert.equal(await p.ev(PEEK_HEAD), link.href.slice(1), `${link.box}: still the link's, not the row's (${link.own})`);
    }
  });

  await t.test('Copy ID copies the id; copy refused says Select and copy', async (st) => {
    await on('#board');
    const copy = (ok) => p.ev(`(async () => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (s) => { window.__copied.push(s); return ${ok ? 'Promise.resolve()' : "Promise.reject(new Error('refused'))"}; } } });
      const d = ${tcard}.querySelector('details.menu'); d.open = true; const b = d.querySelector('[data-copy]'); window.__cp = b; window.__label = b.textContent; b.click(); return true; })()`);
    await copy(true);
    await soon("/Copied/.test(document.getElementById('toasts')?.textContent ?? '') && window.__cp.textContent === window.__label", 'the Copied toast, the label kept exactly');
    assert.deepEqual(await p.ev('window.__copied'), [T], 'called with the id');
    await settle();
    assert.equal(await p.ev("location.hash === '#board' && !document.body.classList.contains('peek-open')"), true, 'Copy ID opens nothing');
    await st.test('copy refused', async () => {
      await on('#board');
      await copy(false);
      await soon("flashState().list().some((x) => x.key === 'copy' && x.text === 'Select and copy') && window.__cp.textContent === window.__label", 'the Select and copy flash, the label kept exactly');
      assert.deepEqual(await p.ev('window.__copied'), [T]);
      assert.equal(await p.ev(`${tcard}.querySelector('details.menu .kv code')?.textContent`), T, 'the id is there to select');
    });
  });

  await t.test('inner controls keep their click', async () => {
    const still = async (page, what) => {
      await settle();
      assert.equal(await p.ev(`location.hash === ${J(page)} && !document.body.classList.contains('peek-open') && document.getElementById('drawer').hidden`), true, `${what}: no peek, still on ${page}`);
    };
    // the ⋯: on a ticket card and on a goal card, it only opens its menu
    for (const [page, el] of [['#board', tcard], ['#goals', "document.querySelector('#goals-list .card.goal[data-open]:not(.upkeep)')"]]) {
      await on(page);
      await p.ev(`(() => { const d = ${el}.querySelector('details.menu'); d.open = false; window.__menu = d; d.querySelector('summary').click(); })(); void 0`);
      await still(page, `${page}: the ⋯`);
      assert.equal(await p.ev('window.__menu.open'), true, `${page}: the ⋯ opened its menu`);
      await p.ev('window.__menu.open = false; void 0');
    }
    // a goal's hold control is in its peek (kit-90): its first Let go asks to confirm, and opens nothing else
    await on('#goals');
    const gopen = await p.ev(`document.querySelector('#goals-list .card.goal[data-open]:not(.upkeep)').dataset.open`);
    await p.ev(`location.hash = ${J(gopen)}; void 0`);
    await opened(gopen, 'the goal\'s peek');
    await soon(`!!document.querySelector('#drawer-body [data-hold-id][data-mode="let-go"]')`, 'the peek\'s Hold');
    await p.ev(`(() => { const b = document.querySelector('#drawer-body [data-hold-id][data-mode="let-go"]'); window.__hb = b; b.click(); })(); void 0`);
    await settle();
    assert.equal(await p.ev(`${PEEK_HEAD} === decodeURIComponent(${J(gopen)}) && DRAWER.kind === 'goal' && !document.getElementById('drawer').hidden`), true, 'Let go: still the goal\'s peek, nothing else opened');
    assert.equal(await p.ev('window.__hb.textContent'), 'Confirm let go', 'the hold button did its own thing');
    // a link to another record inside a card: it goes there, not to the card's own peek
    let found = null;
    for (const [page, sel] of PLACES) {
      await on(page);
      found = await p.ev(`(() => { ${DEC} const cs = ${cardsIn(sel)};
        for (let i = 0; i < cs.length; i++) { const own = dec('#' + cs[i].dataset.open); const a = [...cs[i].querySelectorAll('a[href^="#"]')].find((x) => { const h = dec(x.getAttribute('href')); return h !== own && /^#(ticket|goal|feature|lesson|decision|act|problem|observation)\\//.test(h); });
          if (a) { a.click(); return { own, href: dec(a.getAttribute('href')) }; } }
        return null; })()`);
      if (found) break;
    }
    // kit-96: the Loop's rows, which hold such links now (the cards above hold none)
    if (!found) { found = await loopRowLink(on); if (found) await p.ev('window.__a.click(); void 0'); }
    assert.ok(found, 'a card or row with a link to another record');
    await soon(`${PEEK_HEAD} === ${J(found.href.slice(1))}`, `the link's own peek: ${found.href}`);
    await settle();
    assert.equal(await p.ev(PEEK_HEAD), found.href.slice(1), `not the card's own ${found.own}`);
  });

  await t.test('a ticket card and an incident card look as they did as buttons', async () => {
    // the values today's button.tcard rules and the .tcard rule set (index.html, before kit-88's §2.5):
    // padding 8px 10px, font-size 12px, text-align left, cursor pointer, border-radius 6px, width 100%
    const look = (el) => p.ev(`(() => { const c = ${el}, s = getComputedStyle(c), col = c.parentElement, cs = getComputedStyle(col);
      const inner = col.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return { padding: s.padding, fontSize: s.fontSize, textAlign: s.textAlign, cursor: s.cursor, borderRadius: s.borderRadius, width: Math.abs(c.getBoundingClientRect().width - inner) < 0.5 }; })()`);
    const WAS = { padding: '8px 10px', fontSize: '12px', textAlign: 'left', cursor: 'pointer', borderRadius: '6px', width: true };
    await on('#board');
    assert.deepEqual(await look(tcard), WAS, 'the Board ticket card');
    await on('#sensors');
    await soon("!!document.querySelector('#incidents .tcard')", 'the incident board');
    assert.deepEqual(await look("document.querySelector('#incidents .tcard')"), WAS, 'the incident card');
  });

  await t.test('peekFor: every opener kind\'s hash, opened through route()', async () => {
    const ON = { ticket: 'ticket', goal: 'goal', feature: 'feature', story: 'story', release: 'release', wave: 'wave', milestone: 'milestone', act: 'act', decision: 'decision', retro: 'retro', lesson: 'lesson', problem: 'problem', thread: 'thread', planner: 'planner', q: 'qAnswered', file: 'file', sensor: 'sensorHttp', observation: 'observation', signal: 'signal', learning: 'learning', lib: 'lib', class: 'class', recurring: 'recurring', builtin: 'builtin', chore: 'chore' };
    assert.deepEqual((await p.ev('Object.keys(OPENERS())')).sort(), Object.keys(ON).sort(), 'a fixture record for every opener kind');
    // lib and class are NOT_A_RECORD, so not in peekHashes: their hashes and ids here, the fixture's artifact peek-mock
    // and its ladder's new-feature
    const H = { ...peekHashes(ids), lib: ['lib', `#lib/${encodeURIComponent(`artifact:${ids.artifact}`)}`], class: ['class', '#class/new-feature'], recurring: ['recurring', '#recurring/none'], builtin: ['builtin', '#builtin/none'], chore: ['chore', '#chore/none'] };
    const idOf = { ...ids, lib: `artifact:${ids.artifact}`, class: 'new-feature', recurring: 'none', builtin: 'none', chore: 'none' };
    for (const [k, key] of Object.entries(ON)) {
      const h = await p.ev(`peekFor(${J(k)}, ${J(idOf[key])})`);
      assert.equal(h, H[key][1], `${k}: the opener's hash`);
      await on('#board');
      await p.ev(`location.hash = peekFor(${J(k)}, ${J(idOf[key])}); void 0`);
      await soon(`DRAWER.kind === ${J(k)} && !document.getElementById('drawer').hidden`, `${k}: route() opens its peek`);
    }
    assert.equal(await p.ev("peekFor('file', 'docs/a b.md')"), '#file?path=docs%2Fa%20b.md');
  });
});
