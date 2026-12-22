// The Inbox in the side panel (kit-100): the panel's first tab, opened by the top-right Inbox button and
// by th=inbox, holding the one Inbox element (#th-inbox) moved out of <main>. Headless Chrome against a
// real dashboard on a project of its own (inboxFixture, spec §3), skipped where Chrome can't be driven,
// as the kit's other Chrome tests are.
import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, IS_OPEN, ON_PAGE, SEEN, STEADY, TAB, THF, clickSaying, open, paneInit, paneMenu, pickThreads, soonIn, toFilter } from './lib/dashboard-inbox-panel-fixture.mjs';

// kit-1003: threads-core runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's threads-core block;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// the lib wired with threadsCoreState alone, as the block loaded by itself in vm: the names the vm context held
const threadsCore = async () => {
  const lib = await import(new URL('lib/threads-core-rules.js', LIB).href);
  const { threadsCoreState } = await import(new URL('views/threads-core/state.js', LIB).href);
  lib.wireThreadsCore({ threadsCoreState });
  return { ...threadsCoreState, ...lib, threadsCoreState };
};
// another view's statement, as the built app has it (ruling m-20261128-085239616-supervisor): the text of the one
// lib-dist/lib/ module that holds it; until that view is ported (kit-1004, kit-1005), none does
const libSlice = (marker, what) => {
  const dir = new URL('lib/', LIB);
  const hits = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && fs.readFileSync(new URL(f, dir), 'utf8').includes(marker));
  assert.equal(hits.length, 1, `${what}: ${marker} in exactly one apps/dashboard/lib-dist/lib/ module`);
  return fs.readFileSync(new URL(hits[0], dir), 'utf8');
};

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';

// A peek's lineage drawn (kit-1080): its list is the first paint and its Mermaid graph, once drawn, replaces it, and
// showDrawer writes the whole #drawer-body again, so every link in the peek is a new node in the same place. A press
// on a link before that and a release after it is no click (CI, twice). Drawn: the lineage is in the peek and no graph
// draw is in flight; one that failed leaves the list, and nothing redraws for it again.
const LINEAGE_DRAWN = "(!!document.querySelector('#drawer-body .lineage') && LINEAGE_FLIGHT.size === 0)";

test('the Inbox in the panel (part 1 of 9: the tab and the nav)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // AC1 (done-when 1)
  await t.test('the tab and the button', async () => {
    // kit-712: the tab list is Inbox | Terminal
    assert.deepEqual(await p.ev('threadsTabs.list().map((t) => t.id)'), ['inbox', 'terminal']);
    // kit-712 (A14, R2): the first tab, Inbox, counts what waits on the owner, q: the seven open questions (six, and
    // the review) and the terminal's permission prompt, 8, in orange (inboxFixture asks no one-way door); the Inbox
    // button's red count and the title keep inboxCount, q plus the two lessons, 10, as at main (asserted below)
    await soon("document.querySelector('#th-tabs [data-tab=\"inbox\"] .n.qt-q')?.textContent === '8'", "the Inbox tab's q, 8");
    const tab = await p.ev(`(() => { const b = document.querySelector('#th-tabs [role="tab"]'), n = b.querySelector('.n.qt-q');
      const probe = document.createElement('span'); probe.style.color = 'var(--amber-fg)'; document.getElementById('threads').append(probe); const orange = getComputedStyle(probe).color; probe.remove();
      return { id: b.dataset.tab, text: b.textContent, n: n.textContent, cls: n.className, color: getComputedStyle(n).color, orange }; })()`);
    assert.equal(tab.id, 'inbox');
    assert.match(tab.text, /^Inbox/);
    // kit-712: was the tab's red 10 (inboxCount); now q, 8, orange
    assert.equal(tab.n, '8');
    assert.match(tab.cls, /\borange\b/, `the q count is orange: ${JSON.stringify(tab)}`);
    assert.equal(tab.color, tab.orange, `the count is --amber-fg: ${JSON.stringify(tab)}`);
    // the button's red count and the page title: inboxCount (q plus the two owner lessons), 10, unchanged
    assert.equal(await p.ev("document.querySelector('.pagebar .tt .n.q').textContent"), '10', "the button's red count");
    assert.ok((await p.ev('document.title')).startsWith('(10) '), 'the title starts (10) ');

    // the button opens the panel on the Inbox tab, over the page in force
    assert.equal(await p.ev(IS_OPEN), false, 'closed at first');
    await p.click('.pagebar .tt');
    await soon(`location.hash === '#overview?th=inbox' && ${AT_REST}`, 'the panel open on #overview?th=inbox');
    assert.equal(await p.ev(`${TAB('inbox')}.getAttribute('aria-selected')`), 'true', 'the Inbox tab selected');
    await soon(`${SEEN('#th-inbox')} && document.getElementById('threads').contains(document.getElementById('th-inbox'))`, '#th-inbox shown inside #threads');
    // what the terminal asks, every open question's card with the review's, the lessons, the secrets form, Answered
    await soon("!!document.querySelector('#th-inbox #ask-inbox .ask')", "the terminal's card in #ask-inbox");
    const inbox = await p.ev(`(() => { const box = document.getElementById('th-inbox');
      // (kit-715: a card's answer bar carries the card's data-qcard too: the cards are #questions' own children)
      return { cards: box.querySelectorAll('#questions > [data-qcard]').length, review: !!box.querySelector('#questions [data-qcard="${fx.r}"]'), lesson: !!box.querySelector('#questions [data-know="${fx.L1}"]') && !!box.querySelector('#questions [data-know="${fx.L2}"]'),
        secret: !!box.querySelector('[data-secret]'), gone: !document.getElementById('answered-wrap') && !document.getElementById('answered-sum'), shut: [...box.querySelectorAll('#questions > *, #answered > *')].every((c) => c.hidden), answered: DATA.ooda.answered.length }; })()`);
    assert.equal(inbox.cards, 7, 'six open questions and the review');
    assert.ok(inbox.review, 'the review card');
    assert.ok(inbox.lesson, 'the lesson cards');
    assert.ok(inbox.secret, 'the secrets form');
    // kit-713: no #answered-wrap or #answered-sum; every card hidden until its row is pressed; Answered is the Resolved filter's rows
    assert.ok(inbox.gone, 'no #answered-wrap, no #answered-sum');
    assert.ok(inbox.shut, 'every card hidden until opened (the Answered ones collapsed)');
    await toFilter(p, soon, 'resolved');
    await soon(`document.querySelectorAll('#th-inbox #tl-list [data-feed^="answered:"]').length === ${inbox.answered}`, `Resolved: Answered (${inbox.answered}), one row each`);
    // .tt's red count stays inboxCount, 10 (kit-712: no longer the tab's, whose q is 8)
    assert.equal(await p.ev("document.querySelector('.pagebar .tt .n.q').textContent"), '10');

    // Threads, then Inbox again
    // kit-712: Threads through the Inbox filter (th=threads), pressed
    await pickThreads(p, soon);
    await soon(`location.hash.endsWith('th=threads') && document.querySelector('${THF('threads')}')?.getAttribute('aria-pressed') === 'true'`, 'Threads: th=threads, the button pressed');
    // kit-712: Inbox again is the filter's All (the Inbox tab, already shown, does nothing)
    await p.click(THF('inbox'));
    await soon(`location.hash.endsWith('th=inbox') && ${SEEN('#th-inbox')} && ${TAB('inbox')}.getAttribute('aria-selected') === 'true'`, 'Inbox: th=inbox, #th-inbox shown');

    // a reload of #goals?th=inbox: Goals, the panel on Inbox
    await p.ev("location.hash = '#goals?th=inbox'");
    await soon(ON_PAGE('goals'), 'Goals');
    await reload();
    await soon(`location.hash === '#goals?th=inbox' && ${ON_PAGE('goals')} && ${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`, 'Goals with the panel on Inbox, after a reload');

    // on the shell: no no-shell around it
    assert.equal(await p.ev("!document.getElementById('th-inbox').closest('.no-shell')"), true, '#th-inbox is not inside .no-shell');

    // × hides it; with the panel closed, no pin for Q and nothing sideways on any page
    await p.click('#th-close');
    await soon(`!${IS_OPEN} && document.getElementById('th-inbox').hidden`, 'closed: #th-inbox hidden');
    for (const pg of ['overview', 'goals']) {
      await p.ev(`location.hash = '#${pg}'`);
      await soon(`${ON_PAGE(pg)} && !${IS_OPEN}`, `${pg}, the panel closed`);
      await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
      assert.equal(await p.ev(`!!document.querySelector('[data-tl-pin="${Q}"]')`), false, `${pg}: no pin for Q`);
      // the window's width less a classic scrollbar's (a page taller than the window has one): clientWidth
      const w = await p.ev('[document.documentElement.scrollWidth, document.documentElement.clientWidth, innerWidth]');
      assert.equal(w[0], w[1], `${pg}: nothing sideways (scrollWidth, clientWidth, innerWidth): ${JSON.stringify(w)}`);
    }
  });

  // AC2 (done-when 2)
  await t.test('the nav and the roads', async () => {
    assert.equal(await p.ev("!!document.querySelector('.side nav a[href=\"#inbox\"]')"), false, 'no Inbox in the nav');
    assert.deepEqual(await p.ev("[...document.querySelectorAll('.side nav.nav[data-group=\"project\"] a .nl')].map((a) => a.textContent.trim())"), ['Overview', 'Goals', 'Progress', 'Board', 'Library']);
    assert.equal(await p.ev("SHELL_ROUTES.pages.includes('inbox')"), false, 'SHELL_ROUTES.pages has no inbox');

    // an open question's #q/ link on Board opens its side peek, over Board (kit-766; the test draws the
    // anchor: the routing is the page's). A legacy head: the address is Board's head plus p (kit-268)
    await p.ev("location.hash = '#board'");
    await soon(`location.hash === '#board' && ${ON_PAGE('board')} && !${IS_OPEN}`, 'Board, the panel closed');
    const q2 = fx.q.q2;
    await p.ev(`(() => { const a = document.createElement('a'); a.id = 'probe-q'; a.href = '#q/${q2}'; a.textContent = 'the probe'; document.querySelector('main.page > section[data-page="board"]').prepend(a); })()`);
    let n = await len();
    await p.click('#probe-q');
    await soon(`location.hash === '#board?p=q%2F${q2}' && ${ON_PAGE('board')} && !${IS_OPEN} && DRAWER.kind === 'q' && DRAWER.id === '${q2}' && !document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body [id="p-q-' + '${q2}' + '"]')`, 'the peek with its card, the panel closed');
    assert.equal(await len(), n + 1, 'one new entry');
    await back();
    await soon(`location.hash === '#board' && ${ON_PAGE('board')} && !${IS_OPEN} && document.getElementById('drawer').hidden`, 'Back: #board, the peek closed');

    // a settled question's #q/: its read-only peek
    for (const id of [fx.answered, fx.defaulted, fx.withdrawn]) {
      await p.ev(`location.hash = '#q/${id}'`);
      await soon(`DRAWER.id === ${JSON.stringify(id)} && !document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body section.attrs')`, `${id}: its peek`);
      assert.equal(await p.ev("[...document.querySelectorAll('#drawer button')].some((b) => /^Answer/.test(b.textContent.trim()))"), false, `${id}: no Answer in the peek`);
      await p.ev("location.hash = '#board'");
      await soon("location.hash === '#board' && !document.body.classList.contains('peek-open')", 'back on Board');
    }

    // an Inbox link inside a peek: the lesson's, over Loop; the peek stays, the panel opens on Inbox beside it
    await p.ev("location.hash = '#loop'");
    await soon(ON_PAGE('loop'), 'Loop');
    await p.ev(`location.hash = '#lesson/${fx.L1}'`);
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && !!document.querySelector('#drawer-body a[href="#inbox"]') && getComputedStyle(document.getElementById('drawer')).transform === 'none'`, "the lesson's peek at rest, its Inbox link");
    // the peek's own read in, and the link still: the peek draws first without it, then again taller with it, the
    // link moving down (a click on where it was lands on nothing)
    await soon(`PEEKS.has(peekKey('lesson', ${JSON.stringify(fx.L1)})) && ${LINEAGE_DRAWN} && ${STEADY('#drawer-body a[href="#inbox"]')}`, "the lesson's peek drawn with its read and its lineage, the link still");
    const lessonHash = await p.ev('location.hash');
    await clickSaying(p, '#drawer-body a[href="#inbox"]', () => soon(`history.state?.page === '#loop?th=inbox' && ${ON_INBOX} && !document.getElementById('drawer').hidden`, 'the peek open, the panel on Inbox under it'));
    // (kit-268: the panel's th joins the page's head under the peek, by replaceState; p kept, last)
    assert.equal(await p.ev('location.hash'), lessonHash.replace('#loop?', '#loop?th=inbox&'), 'the peek\'s head kept, the panel in it: no #inbox hop');
    assert.equal(await p.ev(ON_PAGE('loop')), true, 'still Loop');
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');

    // the Inbox link of an owner's proposed lesson's peek, opened from its row on Orient (kit-96: the Knowledge feed's own
    // "waiting for you in the Inbox" line is gone with the feed; this is the link the Loop has now): a modified click is the
    // browser's (no preventDefault, no panel); a plain one opens the tab over Loop, the peek staying
    const LINK = '#drawer-body a[href="#inbox"]';
    await p.ev("location.hash = '#loop?lt=orient'");
    await soon(`location.hash === '#loop/orient' && ${ON_PAGE('loop')} && !document.body.classList.contains('peek-open') && !${IS_OPEN} && !!document.querySelector('#knowledge tr[data-row] [data-subject="lesson:${fx.L1}"]')?.getClientRects().length`, "Orient, the lesson's row");
    await p.click(`#knowledge tr[data-row]:has([data-subject="lesson:${fx.L1}"]) td`);
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && !!document.querySelector('${LINK}') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && PEEKS.has(peekKey('lesson', ${JSON.stringify(fx.L1)}))`, "the lesson's peek from its row, its Inbox link");
    await soon(STEADY(LINK), "the peek's Inbox link still");
    const lessonAt = await p.ev('location.hash');
    const modified = await p.ev(`(() => { const a = document.querySelector('${LINK}'), seen = [];
      // after the page's handlers (window, bubbling): what they did, then the default stopped so nothing navigates
      const look = (e) => { seen.push(e.defaultPrevented); e.preventDefault(); };
      addEventListener('click', look);
      for (const k of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [k]: true }));
      removeEventListener('click', look);
      // (a Shift+click is also the thread layer's: any draft it began is dropped)
      if (TL.draft) tlClose();
      return { seen, th: TH.th, at: INBOX_AT, hash: location.hash }; })()`);
    assert.deepEqual(modified, { seen: [false, false, false, false], th: null, at: null, hash: lessonAt }, 'a modified click: not prevented, no panel');
    await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
    assert.equal(await p.ev(IS_OPEN), false, 'still closed');
    await soon(`${LINEAGE_DRAWN} && ${STEADY(LINK)}`, "the peek's lineage drawn, its Inbox link still");
    await clickSaying(p, LINK, () => soon(`history.state?.page === '#loop/orient?th=inbox' && ${ON_PAGE('loop')} && ${ON_INBOX} && !document.getElementById('drawer').hidden`, "the peek's link: the panel on Inbox over Loop, the peek open"));
    // (kit-268: the panel's th joins the page's head under the peek, by replaceState; p kept, last)
    assert.equal(await p.ev('location.hash'), await p.ev(`headFor((() => { const h = parseHead(${JSON.stringify(lessonAt)}, SHELL_ROUTES); return { page: h.page, state: { ...h.state, th: 'inbox' } }; })())`), 'the peek\'s head kept, the panel in it');
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');
    await p.ev("document.getElementById('drawer-close').click()");
    await soon("document.getElementById('drawer').hidden", 'the peek closed');

    await p.ev("location.hash = '#overview'");
    await soon(`location.hash === '#overview' && ${ON_PAGE('overview')} && !document.body.classList.contains('peek-open') && !${IS_OPEN}`, 'Overview');

    // old #inbox and #questions, by a hash change from Overview: replaced by #overview?th=inbox; Back, Overview
    for (const old of ['#inbox', '#questions']) {
      // (a fresh #overview entry each time: a push after Back drops the entry ahead, so history.length wouldn't grow)
      if (old !== '#inbox') {
        await p.ev("location.hash = '#goals'");
        await soon(`location.hash === '#goals' && ${ON_PAGE('goals')} && !${IS_OPEN}`, 'Goals');
        await p.ev("location.hash = '#overview'");
        await soon(`location.hash === '#overview' && ${ON_PAGE('overview')} && !${IS_OPEN}`, 'Overview');
      }
      n = await len();
      await p.ev(`location.hash = '${old}'`);
      await soon(`location.hash === '#overview?th=inbox' && ${ON_INBOX}`, `${old}: #overview?th=inbox`);
      assert.equal(await len(), n + 1, `${old}: one entry, replaced`);
      await back();
      await soon(`location.hash === '#overview' && ${ON_PAGE('overview')} && !${IS_OPEN}`, `${old}: Back lands on Overview, the panel closed`);
    }
    // both are redirects, read from the table inside the shell-routes block, after devteam-shell-js
    assert.deepEqual(await p.ev("[SHELL_ROUTES.redirects.inbox, SHELL_ROUTES.redirects.questions]"), ['overview?th=inbox', 'overview?th=inbox']);
    // the block in the app's source: a module of its own, which the shell view imports (src/views/shell/index.tsx)
    const file = fs.readFileSync(new URL('../apps/dashboard/src/lib/shell-routes.ts', import.meta.url), 'utf8');
    const start = file.indexOf('/* shell-routes start */'), end = file.indexOf('/* shell-routes end */');
    assert.ok(start >= 0 && end > start, 'the shell-routes block, in src/lib/shell-routes.ts');
    const block = file.slice(start, end);
    assert.match(block, /redirects: \{[^}]*\binbox: 'overview\?th=inbox'/, 'inbox in the block\'s redirects');
    assert.match(block, /redirects: \{[^}]*\bquestions: 'overview\?th=inbox'/, 'questions in the block\'s redirects');

    // a cold load of an open question's #q/ in a new tab, /api/data held back: nothing thrown, then the
    // question's side peek with its card (kit-766)
    const q1 = await chrome.newPage();
    later(() => q1.close());
    await q1.send('Page.enable');
    await q1.send('Runtime.enable');
    await q1.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await q1.send('Page.addScriptToEvaluateOnNewDocument', { source: `${paneInit(paneMenu())};(() => {
      window.__thrown = [];
      addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
      addEventListener('unhandledrejection', (e) => window.__thrown.push(String(e.reason?.stack || e.reason)));
      const f = window.fetch; let held = false;
      window.fetch = async (u, o) => { if (!held && String(u && u.url ? u.url : u).startsWith('/api/data')) { held = true; await new Promise((r) => setTimeout(r, 1500)); } return f(u, o); };
    })()` });
    await q1.send('Page.navigate', { url: `http://127.0.0.1:${port}/#q/${fx.q.q3}` });
    const soon1 = soonIn(q1, 30000);
    await soon1(`DRAWER.kind === 'q' && DRAWER.id === '${fx.q.q3}' && !document.getElementById('drawer').hidden && !!document.querySelector('#drawer-body [id="p-q-' + '${fx.q.q3}' + '"]')`, 'cold: the peek with its card');
    assert.deepEqual(await q1.ev('window.__thrown'), [], 'nothing thrown');
  });

});

test('the Inbox in the panel (part 2 of 9: a lost click and th=inbox)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

  // a click lost to something over the link: the failure says what took it (kit-880)
  await t.test('a lost click says where it landed', async () => {
    const LINK = '#drawer-body a[href="#inbox"]';
    await p.ev("location.hash = '#loop'");
    await soon(`${ON_PAGE('loop')} && !${IS_OPEN}`, 'Loop');
    await p.ev(`location.hash = '#lesson/${fx.L1}'`);
    await soon(`DRAWER.id === ${JSON.stringify(fx.L1)} && !!document.querySelector('${LINK}') && getComputedStyle(document.getElementById('drawer')).transform === 'none' && PEEKS.has(peekKey('lesson', ${JSON.stringify(fx.L1)})) && ${STEADY(LINK)}`, "the lesson's peek at rest, its Inbox link still");
    await p.ev("(() => { const c = document.createElement('div'); c.id = 'cover'; c.style.cssText = 'position:fixed;inset:0;z-index:2147483647'; document.body.append(c); })()");
    await p.at(LINK);
    const r = await p.ev(`(() => { const b = document.querySelector('${LINK}').getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 10) / 10); })()`);
    let said = null;
    await assert.rejects(clickSaying(p, LINK, () => soonIn(p, 300)(IS_OPEN, 'the panel')), (e) => { said = e.message; return true; });
    await p.ev("document.getElementById('cover').remove()");
    assert.match(said, /^timed out: the panel; /, 'the wait\'s own words first');
    const j = JSON.parse(said.slice(said.indexOf('; the click: ') + '; the click: '.length));
    assert.match(j.at, /^div#cover /, `the element at the click's point: ${said}`);
    assert.deepEqual(j.link.box, r, "the link's box");
    assert.deepEqual([j.peek.kind, j.peek.id, j.peek.hidden, j.peek.open], ['lesson', fx.L1, false, true], "the peek's state");
    assert.equal(j.hash, `#loop?p=${encodeURIComponent(`lesson/${fx.L1}`)}`, "the page's hash");
    assert.deepEqual(j.events.filter((e) => e.type !== 'mousemove').map((e) => [e.type, e.target.split(' ')[0], e.prevented]), [['mousedown', 'div#cover', false], ['mouseup', 'div#cover', false], ['click', 'div#cover', false]], 'the press, each event and its target');
    assert.equal(await p.ev('window.__click === undefined'), true, 'the recorder gone');
    await p.ev("document.getElementById('drawer-close').click()");
    await soon("document.getElementById('drawer').hidden", 'the peek closed');
  });

  // AC3, first part (done-when 3)
  await t.test('th=inbox', async () => {
    await p.ev(`location.hash = '#board?goal=${fx.goal}&th=inbox'`);
    await soon(`${ON_PAGE('board')} && ${ON_INBOX}`, 'Board with the panel on Inbox');
    const h = await p.ev('location.hash');
    assert.ok(h.startsWith('#board?') && new URLSearchParams(h.split('?')[1]).get('goal') === fx.goal && new URLSearchParams(h.split('?')[1]).get('th') === 'inbox', `goal and th kept: ${h}`);
    assert.deepEqual(await p.ev("Object.keys(SHELL_ROUTES.redirects).filter((k) => k.endsWith('?th=inbox'))"), [], 'no redirect key ends ?th=inbox');
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');

    // th=inbox with an in-panel t (S has no subject) keeps th=inbox (kit-713: no rewrite to th=open), S's card shown in the
    // panel in place of the feed (spec §2.3, §4): by a hash change from another page, and cold in a new tab
    const { S } = fx;
    // kit-712: the Threads filter is the one in force (panelFilter, as its button is pressed; a card shown in the panel
    // draws the back row alone, no filter), where the Threads tab was selected
    const S_SHOWN = `${AT_REST} && panelFilter(TH.th) === 'inbox' && ${TAB('inbox')}.getAttribute('aria-selected') === 'true' && document.getElementById('th-inbox').hidden && TL.open === '${S}' && ${SEEN('#th-card-slot .tl-card')}`;
    await p.ev("location.hash = '#goals'");
    await soon(`location.hash === '#goals' && ${ON_PAGE('goals')} && !${IS_OPEN}`, 'Goals, the panel closed');
    await p.ev(`location.hash = '#overview?th=inbox&t=${S}'`);
    await soon(`location.hash === '#overview?th=inbox&t=${S}' && ${ON_PAGE('overview')} && ${S_SHOWN}`, "a hash change to th=inbox&t=S: th=inbox kept, S's card in the panel");
    await p.click('#th-close');
    await soon(`!${IS_OPEN}`, 'the panel closed');
    const c = await chrome.newPage();
    later(() => c.close());
    await c.send('Page.enable');
    await c.send('Runtime.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: paneInit(paneMenu()) });
    await c.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=inbox&t=${S}` });
    await soonIn(c, 30000)(`location.hash === '#overview?th=inbox&t=${S}' && ${ON_PAGE('overview')} && ${S_SHOWN}`, "cold th=inbox&t=S: th=inbox kept, S's card in the panel");
    await p.send('Page.bringToFront');
  });

});

// askEscCancels, in vm (AC5, ruling m-20261116-041710126): kit-241's paneEscCancels answers for kit-241's four hints.
test('askEscCancels gives paneEscCancels\'s answers', () => {
  const html = libSlice('const askEscCancels =', 'askEscCancels (thread, kit-1005)');
  const at = html.indexOf('const askEscCancels =');
  assert.ok(at >= 0, 'askEscCancels in apps/dashboard/lib-dist/lib/ (thread, kit-1005)');
  const ctx = vm.createContext({});
  vm.runInContext(`${html.slice(at, html.indexOf('\n', at))}\n;globalThis.f = askEscCancels;`, ctx);
  assert.deepEqual(['Esc to cancel', 'Enter to confirm · Esc to exit', 'Esc to cancel · Esc to quit', 'Enter to confirm'].map((h) => ctx.f(h)), [true, false, false, false]);
  assert.equal(ctx.f(undefined), false);
  assert.equal(ctx.f('enter to confirm · esc TO CANCEL'), true, 'any case');
});

// T_HOME and tlHome, in vm (AC4): a question's home is its open card in the Inbox tab (#th-inbox #questions), never
// the Answered list; other kinds keep their page's section; both fall back to anything main draws.
test("a question's home is the Inbox tab", async () => {
  const html = libSlice('function tlHome(', 'tlHome (threads-panel, kit-1004)');
  const { threadsCoreState, T_HOME } = await threadsCore();
  const at = html.indexOf('function tlHome(');
  assert.ok(at >= 0, 'tlHome in apps/dashboard/lib-dist/lib/ (threads-panel, kit-1004)');
  const fn = html.slice(at, html.indexOf('\n}\n', at) + 2);
  const asked = [];
  const ctx = vm.createContext({ threadsCoreState, T_HOME, TextEncoder, URL, CSS: { escape: (s) => s }, document: { querySelector: (sel) => { asked.push(sel); return null; } } });
  vm.runInContext(`${fn}\n;globalThis.api = { T_HOME, tlHome };`, ctx);
  assert.equal(ctx.api.T_HOME.question, 'inbox');
  assert.equal(ctx.api.tlHome({ kind: 'item', ref: 'question:q-1' }), null);
  assert.deepEqual(asked, ['#th-inbox #questions [data-subject="question:q-1"]', 'main [data-subject="question:q-1"]']);
  asked.length = 0;
  ctx.api.tlHome({ kind: 'item', ref: 'goal:g-1' });
  assert.deepEqual(asked, ['main #goals [data-subject="goal:g-1"]', 'main [data-subject="goal:g-1"]']);
  assert.ok(!asked.some((s) => s.includes('answered')), 'never the Answered list');
});
