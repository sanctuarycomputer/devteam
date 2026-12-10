// The dashboard's frame (kit-87, spec §1-4 and §6): a grouped side nav, a page bar with the Inbox
// button, one page shown at a time, and the router's history. Headless Chrome against a real
// dashboard on a project of its own.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { until } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { warmChrome } from './lib/chrome-warm.mjs';
import { STEADY, THREADS_TAB, PANEL_STILL, pagesFixture } from './lib/dashboard-pages-fixture.mjs';

const NAV = [['Project', ['Overview', 'Goals', 'Progress', 'Board', 'Library']], ['Autonomy', ['Trust', 'Efficiency', 'Awareness', 'Governance', 'Sensors', 'Jobs', 'Retros', 'Self Improvement']]];
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// this file can start among a chrome shard's first (run.mjs deals by test/timings.json): Chrome's cold first
// start on a fresh runner is paid here, not by its first test (lib/chrome-warm.mjs)
before(async () => { if (canDrive) console.log(`# Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`); });

test('pages and nav (part 1 of 2: the nav, each link, Back, the scroll, the Inbox count)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, size, load, shown, onPage } = await pagesFixture(t, 'pages', { records: false });

  await size(1440, 900);
  await load('#overview');

  // the nav, by group
  const nav = await p.ev("[...document.querySelectorAll('.side nav.nav[data-group]')].map((n) => [n.previousElementSibling?.textContent.trim(), [...n.querySelectorAll('a')].map((a) => a.querySelector('.nl').textContent.trim())])");
  assert.deepEqual(nav, NAV);
  const links = await p.ev("[...document.querySelectorAll('.side nav.nav[data-group] a')].map((a) => ({ href: a.getAttribute('href'), label: a.querySelector('.nl').textContent.trim() }))");

  // each link: only its page, the title, aria-current
  for (const { href, label } of links) {
    await p.click(`.side nav.nav a[href="${href}"]`);
    const id = href.slice(1);
    await onPage(id);
    assert.equal(await p.ev("document.querySelector('#page-title').textContent.trim()"), label, `${href}: the page bar's title`);
    assert.deepEqual(await p.ev("[...document.querySelectorAll('.side nav.nav a[aria-current=\"page\"]')].map((a) => a.getAttribute('href'))"), [href], `${href}: aria-current`);
  }
  // Back: the previous page
  const prev = links.at(-2).href.slice(1);
  await p.ev('history.back()');
  await onPage(prev);

  // changing page scrolls to the top
  await p.click('.side nav.nav a[href="#board"]');
  await onPage('board');
  // both pages taller than the window, so only showPage can bring Library to the top
  await p.ev("document.querySelector('#board').style.minHeight = '4000px'; document.querySelector('#library').style.minHeight = '4000px'");
  await p.ev('window.scrollTo(0, 1500)');
  await until(() => p.ev('scrollY > 0'), 'Board scrolled down');
  await p.click('.side nav.nav a[href="#library"]');
  await onPage('library');
  assert.equal(await p.ev('scrollY'), 0, 'Library opens at the top');
  await p.ev("document.querySelector('#board').style.minHeight = ''; document.querySelector('#library').style.minHeight = ''");

  // the Inbox button's count is the Inbox's (kit-100: inboxCount(), the panel tab's, since the nav item went)
  assert.equal(await p.ev("document.querySelector('#inbox-btn-n').textContent"), await p.ev("String(inboxCount() || '')"));
});

test('pages and nav (part 2 of 2: a cold load of an unknown head, the page bar at two sizes, the panel)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, size, load, shown, onPage } = await pagesFixture(t, 'pages', { records: false });

  await size(1440, 900);
  await load('#overview');
  const links = await p.ev("[...document.querySelectorAll('.side nav.nav[data-group] a')].map((a) => ({ href: a.getAttribute('href'), label: a.querySelector('.nl').textContent.trim() }))");

  // a cold load of an unknown head: Overview, in the address bar too
  await load('#nonsense');
  await until(() => p.ev("location.hash === '#overview'"), '#overview in the address bar');
  assert.deepEqual(await shown(), ['overview']);

  // the page bar and its Inbox button at two sizes, on every page
  const pages = [...links.map((l) => l.href.slice(1)), 'settings'];
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await size(w, h);
    for (const id of pages) {
      await p.ev(`location.hash = ${JSON.stringify(`#${id}`)}`);
      await onPage(id);
      await p.ev('window.scrollTo(0, 0)');
      const m = await p.ev(`(() => {
        const cs = getComputedStyle(document.documentElement);
        const bar = document.querySelector('.pagebar').getBoundingClientRect(), b = document.querySelector('#inbox-btn').getBoundingClientRect();
        return { pageMax: parseFloat(cs.getPropertyValue('--page-max')), headerPad: parseFloat(cs.getPropertyValue('--header-pad')), barW: bar.width, barTop: bar.top, barBottom: bar.bottom, right: innerWidth - b.right, bTop: b.top };
      })()`);
      const at = `#${id} at ${w}x${h}`;
      if (w === 1440) assert.ok(m.barW > m.pageMax, `${at}: the page bar (${m.barW}px) is wider than --page-max (${m.pageMax}px)`);
      assert.ok(Math.abs(m.right - m.headerPad) <= 0.5, `${at}: the Inbox button ends ${m.right}px from the window's right, not --header-pad ${m.headerPad}px`);
      assert.equal(m.barTop, 0, `${at}: the page bar starts at the window's top`);
      assert.ok(m.bTop >= m.barTop && m.bTop < m.barBottom, `${at}: the Inbox button's top (${m.bTop}) is inside the page bar (${m.barTop}-${m.barBottom})`);
    }
    await p.ev("location.hash = '#overview'");
    await onPage('overview');
    // the Inbox button opens the panel over the page on its Inbox tab (kit-100), and its Threads tab is a click away (kit-89)
    await p.click('#inbox-btn');
    await until(() => p.ev(`location.hash === '#overview?th=inbox' && ${PANEL_STILL}`), 'the panel over Overview on Inbox, at rest');
    await p.click(THREADS_TAB);
    // kit-712: the filter's Threads button writes th=threads
    await until(() => p.ev("location.hash === '#overview?th=threads' && TH.th === 'threads' && document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'"), 'the Threads panel over Overview, at rest');
    assert.deepEqual(await shown(), ['overview'], 'Overview still shown under the panel');
    await p.click('#th-close');
    await until(() => p.ev("!document.body.classList.contains('threads-open') && getComputedStyle(document.querySelector('.main')).marginRight === '0px'"), 'the panel closed, the page at rest');
  }
});

// The settings area (spec §7, §9): the shared fleet switch, its state line, the Settings link and the
// updated time; each press posts once through the switch's binder; Park asks in place; the switch keeps
// its confirm, busy line and error across redraws; the Overview fleet strip and Check are gone.
test('settings area', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, size, load } = await pagesFixture(t, 'settings', { records: false });
  await size(1440, 900);
  await load('#overview');
  // every POST /api/fleet body, in window.__posts; __stub 'fail' answers 500, 'hang' holds the request
  // until __release() (which then answers 500)
  await p.ev(`(() => {
    window.__posts = []; window.__stub = null;
    const real = window.fetch;
    const nope = () => new Response(JSON.stringify({ error: 'nope' }), { status: 500, headers: { 'content-type': 'application/json' } });
    window.fetch = (u, o) => {
      if (String(u) === '/api/fleet' && o && o.method === 'POST') {
        window.__posts.push(JSON.parse(o.body));
        if (window.__stub === 'fail') return Promise.resolve(nope());
        if (window.__stub === 'hang') return new Promise((res) => { window.__release = () => res(nope()); });
      }
      return real(u, o);
    };
  })()`);
  const SW = '.settings .fleet-switch[data-scope="project"]';
  const posts = () => p.ev('JSON.stringify(window.__posts)');
  const mode = () => p.ev(`document.querySelector(${JSON.stringify(SW)})?.dataset.mode ?? null`);
  const btn = (m) => `${SW} [data-fleet="${m}"]`;
  // where Run sits: the switch must not move under the owner's pointer while its busy line, its error or
  // the state line come and go (the settings area sits at the sidebar's foot, so a line growing below
  // the buttons would push them up)
  const place = () => p.ev(`(() => { const r = document.querySelector(${JSON.stringify(btn('run'))}).getBoundingClientRect(); return JSON.stringify([r.left, r.top]); })()`);
  const idle = () => until(() => p.ev(`![...document.querySelectorAll(${JSON.stringify(`${SW} button`)})].some((b) => b.disabled) && SAVING === 0`), 'the switch idle');

  // what the area holds; what goes
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(SW)})`), 'the fleet switch in the settings area');
  assert.ok(await p.ev(`!!document.querySelector('.settings a[href="#settings"]')`), 'the Settings link');
  assert.match(await p.ev(`document.querySelector('.settings #when').textContent`), /^updated /, 'the updated time');
  assert.equal(await p.ev(`!!document.querySelector('#fleet-strip')`), false, 'no fleet strip');
  assert.equal(await p.ev(`!!document.querySelector('[data-fleet="check"]')`), false, 'no Check');
  assert.equal(await mode(), 'run');
  assert.equal(await p.ev(`document.querySelector('#side-state').textContent`), 'running');

  // Run on a running fleet: no post; Drain: one post, then the mode shows drain
  // the click scrolls its button into view, and a page taller than the window (Overview) scrolls with it,
  // moving the sticky nav by a fraction of a pixel: so Run is scrolled into view as the click does,
  // without a press, and the place is read once it holds still; pressing Run must not move it
  await p.ev(`document.querySelector(${JSON.stringify(btn('run'))}).scrollIntoView({ block: 'center' }); void 0`);
  await until(() => p.ev(STEADY(btn('run'))), 'Run held still after its scroll');
  const at0 = await place();
  await p.click(btn('run'));
  assert.equal(await place(), at0, 'pressing Run on a running fleet leaves the switch where it was');
  await p.click(btn('drain'));
  await until(async () => (await posts()) !== '[]', 'the drain posted');
  assert.equal(await posts(), JSON.stringify([{ op: 'drain' }]), 'Run on a running fleet posts nothing; Drain posts once');
  await until(async () => (await mode()) === 'drain', 'the mode drain');
  await idle();
  // the server's reason (its default for an owner's drain) arrives with the next read
  await until(async () => /^(draining…|drained) · \S/.test(await p.ev(`document.querySelector('#side-state').textContent`)), 'the state line and the reason');
  assert.equal(await place(), at0, 'the switch stays put as the state line takes the reason');
  // the press over, focus is back on the pressed button (review T5-2)
  const focused = (m) => p.ev(`document.activeElement === document.querySelector(${JSON.stringify(btn(m))})`);
  assert.ok(await focused('drain'), 'focus back on Drain');

  // Drain while draining: no post (review T5-1); Run on a held fleet: one resume
  await p.click(btn('drain'));
  await p.click(btn('run'));
  await until(async () => (await mode()) === 'run', 'the mode run');
  await idle();
  assert.equal(await posts(), JSON.stringify([{ op: 'drain' }, { op: 'resume' }]), 'Drain while draining posts nothing; Run on a held fleet posts one resume');

  // Park asks in place, with focus; two redraws keep it; Escape cancels with no post
  const confirming = () => p.ev(`(() => { const b = document.querySelector(${JSON.stringify(btn('park'))}); return !!b && b.textContent === 'Confirm park' && b.dataset.confirm === '1' && document.activeElement === b; })()`);
  await p.click(btn('park'));
  await until(() => confirming(), 'Confirm park, focused');
  await p.ev('render(DATA); render(DATA)');
  assert.ok(await confirming(), 'two redraws keep the confirm and its focus');
  await p.key('Escape');
  await until(() => p.ev(`document.querySelector(${JSON.stringify(btn('park'))}).textContent === 'Park'`), 'Escape restores Park');
  assert.equal(await p.ev(`!!document.querySelector(${JSON.stringify(`${SW} [data-confirm]`)})`), false);
  assert.equal(JSON.parse(await posts()).length, 2, 'Escape posts nothing');

  // Park, confirm: one park
  await p.click(btn('park'));
  await until(() => confirming(), 'Confirm park again');
  await p.click(btn('park'));
  await until(async () => (await mode()) === 'park', 'the mode park');
  await idle();
  assert.equal(await posts(), JSON.stringify([{ op: 'drain' }, { op: 'resume' }, { op: 'park' }]), 'the confirm posts one park');

  // Drain on a parked fleet: no post, and the switch says why; the mode stays park (review T5-1)
  await p.click(btn('drain'));
  await until(() => p.ev(`(document.querySelector(${JSON.stringify(`${SW} .err`)})?.textContent ?? '') === 'Parked: Run first, then Drain'`), 'the switch says Run first');
  assert.equal(await place(), at0, 'the switch stays put as its error shows');
  assert.equal(await mode(), 'park', 'the mode stays park');
  assert.equal(JSON.parse(await posts()).length, 3, 'Drain on a parked fleet posts nothing');

  // a refusal: its error in the switch, the mode the data's again, focus back on the button
  await p.ev("window.__stub = 'fail'");
  await p.click(btn('run'));
  await until(() => p.ev(`(document.querySelector(${JSON.stringify(`${SW} .err`)})?.textContent ?? '').includes('nope')`), 'the error in the switch');
  await until(async () => (await mode()) === 'park', 'the mode back to park');
  await idle();
  assert.equal(await posts(), JSON.stringify([{ op: 'drain' }, { op: 'resume' }, { op: 'park' }, { op: 'resume' }]), 'the refused Run posted once');
  assert.ok(await focused('run'), 'focus back on Run after a refusal');
  await p.ev('render(DATA)');
  assert.ok(await p.ev(`(document.querySelector(${JSON.stringify(`${SW} .err`)})?.textContent ?? '').includes('nope')`), 'a redraw keeps the error');
  // a redraw with nothing changed leaves the switch's node in place (final-1 F3: a rewrite could drop a click)
  assert.ok(await p.ev(`(() => { window.__sw = document.querySelector(${JSON.stringify(SW)}); render(DATA); render(DATA); return window.__sw === document.querySelector(${JSON.stringify(SW)}); })()`), 'two redraws keep the switch node while it shows an error');

  // in flight: the buttons disabled and the busy line shown, across a redraw
  await p.ev("window.__stub = 'hang'");
  await p.click(btn('run'));
  const busy = () => p.ev(`[...document.querySelectorAll(${JSON.stringify(`${SW} button`)})].every((b) => b.disabled) && (document.querySelector(${JSON.stringify(`${SW} .msg`)})?.textContent ?? '') !== ''`);
  await until(() => busy(), 'the switch busy');
  assert.equal(await place(), at0, 'the switch stays put as its busy line shows');
  assert.equal(await p.ev(`!!document.querySelector(${JSON.stringify(`${SW} .err`)})`), false, 'a new press clears the old error');
  await p.ev('render(DATA)');
  assert.ok(await busy(), 'a redraw keeps the busy line');
  assert.ok(await p.ev(`(() => { window.__sw = document.querySelector(${JSON.stringify(SW)}); render(DATA); render(DATA); return window.__sw === document.querySelector(${JSON.stringify(SW)}); })()`), 'two redraws keep the switch node while it is busy');
  await p.ev('window.__stub = null; window.__release()');
  await idle();

  // the state line's words, from the data and fleet status
  // these lines set FLEET.data by hand, so no real fleet read may land over it: the held Run's refusal
  // above reloads with FLEET.at cleared, so a read is out here, slow (git, gh) on a busy runner (kit-1362).
  // Wait for it to end and hold the next one off, in one step, as loadFleet reads FLEET.busy
  await until(() => p.ev('!FLEET.busy && (FLEET.busy = true)'), 'no fleet read out (then none let start)');
  const line = (fleet, st) => p.ev(`(() => { FLEET.busy = true; FLEET.data = ${JSON.stringify(st)}; render({ ...DATA, fleet: ${JSON.stringify(fleet)} }); return document.querySelector('#side-state').textContent; })()`);
  assert.equal(await line({ mode: null, op: null, reason: null }, null), 'running');
  assert.equal(await line({ mode: 'drain', op: 'f-1', reason: 'quiet week' }, null), 'draining… · quiet week');
  assert.equal(await line({ mode: 'drain', op: 'f-1', reason: 'quiet week' }, { ready: true, blockers: [] }), 'drained · quiet week');
  assert.equal(await line({ mode: 'park', op: 'f-1', reason: 'new laptop' }, { ready: false, blockers: ['x'] }), 'parking… · new laptop');
  // what is left rides on the line's hover, each up to its first parenthesis, so the line (and the switch above it) stays put
  await line({ mode: 'park', op: 'f-1', reason: 'new laptop' }, { ready: false, blockers: ['app-9-x: not parked (phase awaiting-word)', 'the live log is not on main yet (a.jsonl: 3 line(s))'] });
  assert.equal(await p.ev(`document.querySelector('#side-state b').title`), 'Left before the move: app-9-x: not parked; the live log is not on main yet');
  await line({ mode: 'park', op: 'f-1', reason: 'new laptop' }, { ready: true, blockers: [] });
  assert.equal(await p.ev(`document.querySelector('#side-state b').title`), '', 'ready: no hover');
  // reachable without a mouse: it takes focus and its label carries the list
  await line({ mode: 'park', op: 'f-1', reason: 'new laptop' }, { ready: false, blockers: ['app-9-x: not parked (phase awaiting-word)'] });
  assert.equal(await p.ev(`document.querySelector('#side-state b').tabIndex`), 0, 'focusable');
  assert.match(await p.ev(`document.querySelector('#side-state b').getAttribute('aria-label')`), /^parking…\. Left before the move: app-9-x: not parked$/);
  // focused, the list shows whole inside the window, and nothing on the page moves
  const popAt = () => p.ev(`(() => { const b = document.querySelector('#side-state b'), sw = document.querySelector('#side-fleet'), before = [sw.getBoundingClientRect().top, document.documentElement.scrollWidth, document.querySelector('#side-state').parentElement.scrollWidth]; b.focus(); const e = document.getElementById('fleet-left-pop'), r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const out = { text: e.textContent, inside: r.left >= 0 && r.top >= 0 && r.right <= document.documentElement.clientWidth && r.bottom <= innerHeight, onTop: e.contains(hit), same: JSON.stringify(before) === JSON.stringify([sw.getBoundingClientRect().top, document.documentElement.scrollWidth, document.querySelector('#side-state').parentElement.scrollWidth]) , clear: r.top >= sw.getBoundingClientRect().bottom || r.bottom <= sw.getBoundingClientRect().top }; b.blur(); return out; })()`);
  const whole = { text: 'Left before the move: app-9-x: not parked', inside: true, onTop: true, same: true, clear: true };
  assert.deepEqual(await popAt(), whole, 'at desktop width');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
  assert.deepEqual(await popAt(), whole, 'at phone width');
  // the list changes while it is open: it stays open, with the new words
  assert.equal(await p.ev(`(() => { const b = document.querySelector('#side-state b'); b.focus(); FLEET.data = { ready: false, blockers: ['app-7-y: not parked'] }; drawFleet(); const e = document.getElementById('fleet-left-pop'), t = e.hidden ? null : e.textContent; document.activeElement.blur(); return t; })()`), 'Left before the move: app-7-y: not parked');
  await p.ev(`(() => { FLEET.data = { ready: false, blockers: ['app-9-x: not parked (phase awaiting-word)'] }; drawFleet(); })()`);
  await p.send('Emulation.clearDeviceMetricsOverride', {});
  await until(async () => p.ev(`document.getElementById('fleet-left-pop').hidden`), 'it closes when focus leaves');
  // a settled goal's card says the fleet as a whole isn't ready yet
  assert.match(await p.ev(`(() => { FLEET.data = { ready: false, blockers: ['x'] }; return goalState({ id: 'g-1', status: 'met', hold_view: { mode: 'park', state: 'parked', fleet: 'f-1', running: [], reason: null } }, {}, []).label; })()`), /^Parked \(the fleet isn\u2019t ready to move yet\)/);
  // after a failed check the list would be old: none
  assert.equal(await p.ev(`(() => { FLEET.error = 'offline'; render({ ...DATA, fleet: { mode: 'park', op: 'f-1', reason: 'new laptop' } }); const t = document.querySelector('#side-state b').title; FLEET.error = null; return t; })()`), '', 'no list from an old answer');
  // a fleet-held goal whose own sessions settled reads Parked while the fleet isn't ready to move
  // (it read Parking… until the whole fleet was ready, for days on one box)
  assert.equal(await p.ev(`(() => { FLEET.data = { ready: false, blockers: ['x'] }; return holdState({ mode: 'park', state: 'parked', fleet: 'f-1', running: [] }); })()`), 'parked');
  assert.equal(await p.ev(`holdState({ mode: 'park', state: 'parking', fleet: 'f-1', running: ['a-1'] })`), 'parking', 'its own session still settling: parking');
  assert.equal(await line({ mode: 'park', op: 'f-1', reason: 'new laptop' }, { ready: true, blockers: [] }), 'parked · new laptop');
  assert.equal(await line({ mode: null, op: 'f-1', reason: 'set apart' }, null), 'partly held (a goal was set apart after the fleet op) · set apart');
  await p.ev('FLEET.busy = false; redrawNow()');

  // on a phone the switch sits in the nav row
  await size(390, 844);
  await until(() => p.ev(`(() => {
    const sw = document.querySelector(${JSON.stringify(SW)}), side = document.querySelector('.side');
    sw.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = sw.getBoundingClientRect(), s = side.getBoundingClientRect();
    return getComputedStyle(sw).display !== 'none' && r.width > 0 && r.height > 0 && r.top >= s.top && r.bottom <= s.bottom && r.left >= -1 && r.right <= innerWidth + 1 && s.top < 200;
  })()`), 'the switch in the nav row at 390');
});

// Every Settings row is a thread target (spec §8, done-when 8): a page subject on #settings?key=<key>
// with the row's plain name as its quote; a second Shift+click opens that thread; its pin on the row;
// opened from elsewhere, #settings with the row in view and marked while the card is open.
test('settings rows as thread targets', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, port, dt, size, load, onPage } = await pagesFixture(t, 'setthreads', { records: false });
  const api = async (route) => { const r = await fetch(`http://127.0.0.1:${port}${route}`); assert.equal(r.status, 200, route); return r.json(); };
  const threads = async () => (await api('/api/threads')).threads;
  const K = 'max_active_tickets', K2 = 'max_active_per_component';
  const view = (k) => `#settings?key=${k}`;
  const row = (k) => `#settings [data-setting="${k}"]`;
  const box = (sel) => p.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)})?.getBoundingClientRect(); return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);
  const pinOf = (id) => `#tl-pins [data-tl-pin="${id}"]`;
  const cardKey = () => p.ev(`document.getElementById('tl-card').hidden ? null : document.getElementById('tl-card').dataset.key`);
  const marked = () => p.ev(`[...document.querySelectorAll('.tl-marked')].map((e) => e.dataset.setting ?? e.tagName)`);
  // a Shift+click on the row's name (not its control); while the pin shows, the whole row is outlined
  const shiftClick = async (k) => {
    const at = await p.at(`${row(k)} .set-name`);
    await p.hold('Shift', true);
    await p.move(at.x, at.y, 8);
    await until(() => p.ev("!document.getElementById('tl-cursor').hidden"), 'the pin cursor');
    const hl = await box('#tl-hl'), r = await box(row(k));
    assert.ok(Math.abs(hl.left - (r.left - 3)) <= 1 && Math.abs(hl.right - (r.right + 3)) <= 1 && Math.abs(hl.top - (r.top - 3)) <= 1 && Math.abs(hl.bottom - (r.bottom + 3)) <= 1, `the whole row outlined: ${JSON.stringify([hl, r])}`);
    await p.clickAt(at.x, at.y, 8);
    await p.hold('Shift', false);
  };

  await size(1440, 900);
  await load('#settings');
  await onPage('settings');
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(row(K))}) && !!document.querySelector(${JSON.stringify(row(K2))})`), 'the Settings rows');
  // arriving checks the fleet (POST /api/fleet-check): aim at a row only once that read has answered and been drawn
  await until(() => p.ev('!FLEET.busy && !!FLEET.data && !FLEET.wantFetch'), 'the fleet read settled');
  const all = (await api('/api/data')).settings_all;
  const name = all.find((e) => e.key === K).name, name2 = all.find((e) => e.key === K2).name;
  assert.ok(name && name2, 'settings_all names both limits');

  // a Shift+click on the row: a new-thread card titled for the setting, nothing written yet
  const before = (await threads()).length;
  await shiftClick(K);
  await until(async () => await cardKey() === `new:page:${view(K)}:undefined:undefined`, 'a new-thread card on the row');
  assert.equal(await p.ev("document.getElementById('tl-c-title').textContent"), `Setting · ${name} (${K})`);
  assert.deepEqual(await p.ev('TL.draft.subject'), { kind: 'page', view: view(K), quote: name });
  assert.equal(await p.ev("document.activeElement.id"), 'tl-c-text', 'ready to write');
  assert.equal((await threads()).length, before, 'nothing written yet');
  // the first words: a thread on the row
  await p.type('Lower this to two');
  await p.key('Enter', 2);
  const th = await until(async () => (await threads()).find((x) => x.subject?.view === view(K)), 'the thread in /api/threads');
  assert.deepEqual(th.subject, { kind: 'page', view: view(K), quote: name });
  assert.equal(th.title, `Setting · ${name} (${K})`);
  const TA = th.id;
  await until(async () => await cardKey() === TA, 'the card the thread');
  // its pin on the row, at its top right
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(pinOf(TA))})`), "the thread's pin");
  const onCorner = async (id, k) => { const b = await box(pinOf(id)), r = await box(row(k)); return b && r && b.left <= r.right && r.right <= b.right && b.top <= r.top && r.top <= b.bottom; };
  await until(() => onCorner(TA, K), "the pin on the row's top right");
  // the row is marked while its card is open, and the mark survives a redraw of the page
  await until(async () => JSON.stringify(await marked()) === JSON.stringify([K]), 'the row marked');
  await p.ev('SET_DRAWN = null; drawSettings()');
  assert.deepEqual(await marked(), [K], 'still marked after a redraw');
  await p.click('[data-tl-close]');
  await until(async () => await cardKey() === null && (await marked()).length === 0, 'closed, the mark gone');

  // a second Shift+click on the row opens that thread: no new card, no new thread
  const count = (await threads()).length;
  await shiftClick(K);
  await until(async () => await cardKey() === TA, 'the same thread opened');
  assert.equal(await p.ev('TL.draft'), null, 'no draft');
  assert.equal((await threads()).length, count, 'the thread count unchanged');
  await p.click('[data-tl-close]');
  await until(async () => await cardKey() === null, 'closed');

  // the Threads panel's row names the setting
  await until(() => p.ev(`!document.body.classList.contains('threads-open') && ${STEADY('#inbox-btn')}`), 'the Inbox button at rest, the panel closed');
  await p.click('#inbox-btn');
  // the button opens the panel on its Inbox tab (kit-100): the Threads tab lists it
  await until(() => p.ev(`location.hash.endsWith('th=inbox') && ${PANEL_STILL}`), 'the panel on Inbox, at rest');
  await p.click(THREADS_TAB);
  await until(() => p.ev(`document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none' && !!document.querySelector('#tl-list [data-tl-open="${TA}"]')`), 'the Threads panel, at rest, lists it');
  assert.equal(await p.ev(`document.querySelector('#tl-list [data-tl-open="${TA}"] .th-where').textContent`), `Settings, ${name}`);
  await p.click('#th-close');
  await until(() => p.ev("!document.body.classList.contains('threads-open')"), 'the panel closed');

  // a thread on the other limit's row has its own pin, on its own row
  const TB = dt(['thread', 'new', 'Per component too', '--subject', JSON.stringify({ kind: 'page', view: view(K2), quote: name2 })], null).split('\n')[0];
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(pinOf(TB))})`), "the other row's pin");
  await until(() => onCorner(TB, K2), "on the other row's top right");
  assert.ok(await onCorner(TA, K), 'the first pin still on its row');

  // from Overview, a talk/ link: #settings, the row in view and marked; the mark goes with the card
  await p.ev("location.hash = '#overview'");
  await onPage('overview');
  await p.ev(`location.hash = '#talk/${TA}'`);
  await until(async () => await cardKey() === TA && JSON.stringify(await p.ev("[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page)")) === '["settings"]', 'the card over Settings');
  await until(async () => { const r = await box(row(K)); return r.top >= 0 && r.bottom <= await p.ev('innerHeight'); }, 'the row in view');
  await until(async () => JSON.stringify(await marked()) === JSON.stringify([K]), 'the row marked');
  await p.click('[data-tl-close]');
  await until(async () => await cardKey() === null && (await marked()).length === 0, 'closed, the mark gone');
});
