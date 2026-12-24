import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, FRAMES, IS_OPEN, ON_PAGE, PEEK_ON, SEEN, STEADY, TAB, clickSaying, open, showCard } from './lib/dashboard-inbox-panel-fixture.mjs';

// kit-1003: threads-core runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's threads-core block;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

test('the Inbox in the panel (part 5 of 9: at 900px and below)', { skip: SKIP, timeout: 600000 }, async (t) => {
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
      await clickSaying(p, LINK, () => soon(`${PEEK_ON('goals', 'observation/')} && ${PEEK_AT_REST}`, `${what}: the peek open, at rest`), { firstLine: true });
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
    // the legacy head (kit-273): a link with the old head, pressed, lands on its p over the page and panel, in place
    await p.ev("(() => { const a = document.createElement('a'); a.id = 'probe-art'; a.href = '#artifact/main/inbox-probe'; a.textContent = 'an artifact'; document.getElementById('th-inbox').prepend(a); a.scrollIntoView({ block: 'center' }); })()");
    await soon(STEADY('#probe-art'), 'the artifact link at rest');
    assert.equal(await p.ev("document.getElementById('probe-art').getAttribute('href')"), '#artifact/main/inbox-probe', 'the link carries the old head');
    // (counted by the tab's own list: history.length also counts the entries ahead a Back left, which the press drops)
    const i0 = (await p.send('Page.getNavigationHistory')).currentIndex;
    await p.click('#probe-art');
    await soon("location.hash === '#goals?th=inbox&p=artifact%2Fmain%2Finbox-probe' && !document.getElementById('artifact-view').hidden", 'the viewer open');
    const nav = await p.send('Page.getNavigationHistory');
    assert.deepEqual([nav.currentIndex, nav.entries.length], [i0 + 1, i0 + 2], "the link's own entry, none from the rewrite");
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
    // the peek is drawn at once with its record loading, and the record's redraw moves the link: aim only once it is in (kit-1259)
    await soon(`${PEEK_ON('goals', `q/${D}`)} && ${PEEK_AT_REST} && PEEKS.has(peekKey('q', ${JSON.stringify(D)})) && !!document.querySelector('#drawer-body [data-answered-go]')`, "the defaulted question's peek with its read, its How it changes link");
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
    await soon(`!${IS_OPEN} && ${PEEK_ON('goals', `q/${D}`)} && ${PEEK_AT_REST} && ${TOP('#drawer')}`, '× on the panel: the peek on top again');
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
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && ${PEEK_AT_REST} && PEEKS.has(peekKey('lesson', ${JSON.stringify(fx.L1)})) && !!document.querySelector('#drawer-body a[href="#inbox"]')`, "the lesson's peek with its read, its Inbox link");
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

});
