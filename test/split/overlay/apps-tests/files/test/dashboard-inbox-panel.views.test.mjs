import { test as nodeTest } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { dashboardOnFreePort, threadsFixture, until } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { AT_REST, FRAMES, IS_OPEN, ON_PAGE, SEEN, STEADY, TAB, THF, clickSaying, open, showCard, soonIn } from './lib/dashboard-inbox-panel-fixture.mjs';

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

});

test('the Inbox in the panel (part 6 of 9: /view/)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, soon, again, size, reload, fx, chrome, later, port } = await open(t, '#overview');
  const { Q } = fx;
  const len = () => p.ev('history.length');
  const back = () => p.ev('history.back(); void 0');
  const ON_INBOX = `${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true' && ${SEEN('#th-inbox')}`;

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
