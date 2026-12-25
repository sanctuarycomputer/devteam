// The Threads panel (kit-89): a full-height side panel with real tabs, opened from the top-right Inbox
// button, which carries the threads' counts. Headless Chrome against a real dashboard on a project of
// its own (threadsFixture), skipped where Chrome can't be driven, as the kit's other Chrome tests are.
import { before, test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { threadsFixture, dashboardOnFreePort, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { warmChrome } from './lib/chrome-warm.mjs';
import { soonIn, STEADY, idOf, open, IS_OPEN, AT_REST, ROW, IN_PANEL, FLOATING, STORE } from './lib/dashboard-threads-sidebar-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// this file starts among a chrome shard's first (its weight in test/timings.json): Chrome's cold first
// start on a fresh runner is paid here, not by its first test (lib/chrome-warm.mjs)
before(async () => { if (canDrive) console.log(`# Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`); });
const PEEK = "(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && getComputedStyle(document.getElementById('drawer')).transform === 'none')";
const NO_PEEK = "!document.body.classList.contains('peek-open')";

// An artifact on main, as the supervisor lands one (dashboard.test.mjs's landArtifact).
const VIEWER_MOCK = {
  'artifact.json': JSON.stringify({ v: 1, title: 'Viewer mock', summary: 'A page to point at', by: 'supervisor', for: [] }),
  'index.html': '<!doctype html><html><body><p id="art">the mock</p></body></html>',
};
function landArtifact(F, slug, files) {
  const dir = path.join(F.old, 'docs/devteam/project/artifacts', slug);
  for (const [rel, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
  F.g(['add', '-A', dir], F.old);
  F.g(['commit', '-qm', `artifact: ${slug}`], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
// Shown: rendered, not hidden, not faded out.
const SEEN_FN = "const seen = (el) => { if (!el) return false; const c = getComputedStyle(el); return c.display !== 'none' && c.visibility !== 'hidden' && c.opacity !== '0' && el.getClientRects().length > 0; };";
// Where #tt-peek is, against .tt's own place and the window's top right, and what is at its centre.
const MIRROR = `(() => { ${SEEN_FN} const m = document.getElementById('tt-peek'), r = m.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
  const pad = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-pad')), bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar-h'));
  const av = document.getElementById('artifact-view');
  return { seen: seen(m), hit: !!hit?.closest('#tt-peek'), fromRight: innerWidth - r.right, pad, cy: y, bar, bottom: r.bottom, avTop: av.hidden ? null : av.getBoundingClientRect().top, z: +getComputedStyle(m).zIndex, avZ: +getComputedStyle(av).zIndex }; })()`;
const VIEWER_UP = "(!document.getElementById('artifact-view').hidden && document.body.classList.contains('av-open') && document.body.classList.contains('overlay-open'))";
const MIRROR_SHOWN = `(() => { ${SEEN_FN} const m = document.getElementById('tt-peek'); return seen(m) && getComputedStyle(m).opacity === '1'; })()`;

test('a peek and a thread over a reload', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('threads-peek');
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  const TK = 'ch-01-tidy-docs';
  F.sup(['ticket', 'add', TK, '--json', JSON.stringify({ title: 'Tidy the docs', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['docs/**'], done_when: ['the docs check passes in CI'], notes: 'n' })]);
  const { p, soon, reload } = await open(t, F, '#board');
  await soon(`!!document.querySelector('#board [data-ticket="${TK}"]')`, 'the ticket on Board');

  // a ticket's peek over Board; the panel opened from #tt-peek and A opened in it: no entry, the page under it changed.
  // The legacy head #ticket/<TK> is rewritten to Board's head plus p; the panel's th and t join the page's head, p last
  // (kit-268)
  const tkp = `p=${encodeURIComponent(`ticket/${TK}`)}`;
  await p.ev(`location.hash = '#ticket/${TK}'; void 0`);
  await soon(`${PEEK} && location.hash === '#board?${tkp}'`, 'the peek');
  const len = await p.ev('history.length');
  await soon("getComputedStyle(document.getElementById('tt-peek')).visibility === 'visible'", '#tt-peek shown');
  await p.click('#tt-peek');
  await soon(`${AT_REST} && history.state?.page === '#board?th=inbox'`, 'the panel over the peek, on Inbox');
  // kit-712: the filter's Threads press writes th=threads, and a row opened from it keeps that th (th=open was the tab's)
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`${AT_REST} && history.state?.page === '#board?th=threads' && !!${ROW(A)}`, 'the panel over the peek');
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`${IN_PANEL(A)} && history.state?.page === '#board?th=threads&t=${A}'`, 'A in the panel, under the peek');
  assert.deepEqual(await p.ev(`[location.hash, history.length, ${PEEK}]`), [`#board?th=threads&t=${A}&${tkp}`, len, true], 'the peek still open, no entry added (Review Focus 2)');
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'threads', t: A }), 'remembered under the peek');

  // Back and Forward through it: the entry below shows its own keys; the peek's entry keeps th and t
  await p.ev('history.back()');
  await soon(`location.hash === '#board' && ${NO_PEEK} && !${IS_OPEN}`, 'Back: Board, its own keys');
  await p.ev('history.forward()');
  await soon(`location.hash === '#board?th=threads&t=${A}&${tkp}' && ${PEEK} && ${IN_PANEL(A)} && history.state?.page === '#board?th=threads&t=${A}'`, 'Forward: the peek, the panel on A');
  assert.equal(await p.ev('history.length'), len, 'no entry stacked');

  // AC6: a reload keeps the peek over Board and the panel on A; closing the peek leaves #board?th=threads&t=<A>
  await reload();
  await soon(`location.hash === '#board?th=threads&t=${A}&${tkp}' && ${PEEK} && ${IN_PANEL(A)} && document.querySelector('main.page > section[data-page="board"]').classList.contains('on')`, 'reloaded: the peek over Board, A in the panel');
  await p.click('#drawer-close');
  await soon(`${NO_PEEK} && location.hash === '#board?th=threads&t=${A}' && ${IN_PANEL(A)}`, 'the peek closed, the panel still on A');

  // opening a peek keeps the remembered panel
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'threads', t: A }));
  await p.ev(`location.hash = '#ticket/${TK}'; void 0`);
  await soon(`${PEEK} && ${IN_PANEL(A)} && history.state?.page === '#board?th=threads&t=${A}'`, 'the peek over the panel on A');
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'threads', t: A }), 'kept with a peek open');

  // Escape with the focus in the in-panel composer: back to the list, the peek stays; again on the list: the
  // panel closes, the peek stays, the focus on #tt-peek
  await p.ev("document.getElementById('tl-c-text').focus()");
  await p.key('Escape');
  await soon(`${PEEK} && history.state?.page === '#board?th=threads' && document.activeElement === ${ROW(A)}`, "the list, the focus on A's row, the peek open");
  await p.key('Escape');
  await soon(`${PEEK} && !${IS_OPEN} && history.state?.page === '#board' && document.activeElement === document.getElementById('tt-peek')`, 'the panel closed, the peek open, the focus on #tt-peek');
  assert.equal(await p.ev(STORE), null, 'closed is remembered');

  // G's row under the peek: the peek closes, Goals with G's card
  await p.click('#tt-peek');
  await soon(AT_REST, 'the panel over the peek');
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`${AT_REST} && !!${ROW(G)}`, 'the panel over the peek, on Threads');
  await soon(STEADY(`#tl-list [data-tl-open="${G}"]`), 'the row at rest');
  await p.click(`#tl-list [data-tl-open="${G}"]`);
  await soon(`location.hash === '#goals?th=threads&t=${G}' && ${NO_PEEK} && ${FLOATING(G)}`, "Goals, the peek closed, G's card open");
  assert.equal(await p.ev(STORE), JSON.stringify({ th: 'threads' }), 'a floating t is not remembered');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${STORE} === null`, 'closed');
});

test('with the viewer', { skip: SKIP, timeout: 600000 }, async (t) => {
  const F = threadsFixture('threads-viewer');
  landArtifact(F, 'viewer-mock', VIEWER_MOCK);
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  const TK = 'ch-01-tidy-docs';
  F.sup(['ticket', 'add', TK, '--json', JSON.stringify({ title: 'Tidy the docs', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['docs/**'], done_when: ['the docs check passes in CI'], notes: 'n' })]);
  const { p, soon, size, reload } = await open(t, F, '#overview');
  const AV = '#artifact/main/viewer-mock';
  // the viewer's own head (kit-273): its p, last, on the head of the page under it
  const AV_P = encodeURIComponent('artifact/main/viewer-mock');
  const probe = "document.getElementById('av-right-probe').getBoundingClientRect().width";
  await p.ev("(() => { const d = document.createElement('div'); d.id = 'av-right-probe'; d.style.cssText = 'position: fixed; left: 0; top: 0; height: 1px; width: var(--av-right, 0px); pointer-events: none'; document.body.append(d); return true; })()");
  assert.equal(await p.ev(probe), 0, '--av-right unset with the panel closed');

  // the viewer up: #tt-peek at the window's top right, above it; .tt hidden; the viewer has no Inbox button
  // the legacy head (kit-273): the old head assigned in the running page lands on its p over #overview, in place
  const n0 = await p.ev('history.length');
  await p.ev(`location.hash = '${AV}'; void 0`);
  await soon(VIEWER_UP, 'the viewer up, av-open set');
  assert.deepEqual(await p.ev('[location.hash, history.length]'), [`#overview?p=${AV_P}`, n0 + 1], "the old head lands on #overview?p=, one entry (the assignment's own), none from the rewrite");
  await soon(MIRROR_SHOWN, '#tt-peek shown above the viewer');
  let m = await p.ev(MIRROR);
  assert.ok(m.hit, 'the element at its centre is #tt-peek');
  assert.ok(Math.abs(m.fromRight - m.pad) <= 1, `--header-pad from the right: ${JSON.stringify(m)}`);
  assert.ok(Math.abs(m.cy - m.bar / 2) <= 1.5, `centred in the --bar-h band: ${JSON.stringify(m)}`);
  assert.ok(m.bottom <= m.avTop && m.z > m.avZ, `above the viewer: ${JSON.stringify(m)}`);
  assert.equal(await p.ev("getComputedStyle(document.querySelector('.pagebar .tt')).visibility"), 'hidden', '.tt itself hidden');
  assert.equal(await p.ev("!!document.querySelector('#artifact-view .tt, #artifact-view [data-inbox]')"), false, 'the viewer has no Inbox button');
  // the backdrop: #scrim's background is --backdrop
  assert.equal(await p.ev("(() => { const d = document.createElement('div'); d.style.background = 'var(--backdrop)'; document.body.append(d); const v = getComputedStyle(d).backgroundColor; d.remove(); return getComputedStyle(document.getElementById('scrim')).backgroundColor === v && v !== 'rgba(0, 0, 0, 0)'; })()"), true, "#scrim's background is --backdrop");

  // pressed: the panel above the viewer, the viewer still up, its p still in the hash
  await p.click('#tt-peek');
  await soon(`${AT_REST} && history.state?.page === '#overview?th=inbox'`, 'the panel over the viewer, on Inbox');
  // kit-712: th=threads from the filter's press (was th=open from the tab), kept by the row opened from it
  await p.click('#th-pane .seg [data-thf="threads"]');
  await soon(`${AT_REST} && history.state?.page === '#overview?th=threads' && !!${ROW(A)}`, 'the panel over the viewer');
  assert.deepEqual(await p.ev(`[location.hash, ${VIEWER_UP}]`), [`#overview?th=threads&p=${AV_P}`, true], 'the viewer still open');
  const inPanel = await p.ev("(() => { const r = document.getElementById('threads').getBoundingClientRect(); return !!document.elementFromPoint(r.left + 60, r.top + 300)?.closest('#threads'); })()");
  assert.ok(inPanel, 'a point in the panel is the panel');
  assert.equal(await p.ev(probe), 396, '--av-right: --threads-w + 16px while open above 900px');
  // a thread opened in the panel under the viewer, then the viewer closed: its page head keeps th and t (spec §2.5)
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(`${IN_PANEL(A)} && history.state?.page === '#overview?th=threads&t=${A}' && location.hash === '#overview?th=threads&t=${A}&p=${AV_P}'`, 'A in the panel, under the viewer');
  await p.clickAt(10, 450);
  await soon(`document.getElementById('artifact-view').hidden && !document.body.classList.contains('av-open') && location.hash === '#overview?th=threads&t=${A}' && ${IN_PANEL(A)}`, 'the viewer closed: the page head carries th and t, A still in the panel');
  await soon(AT_REST, 'the panel at rest');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && location.hash === '#overview'`, 'the panel closed');
  await soon(`${probe} === 0`, '--av-right gone once it closes');

  // a peek and the panel at 1440x900: the drawer meets the panel, the scrim doesn't cover it, the three bars level
  await p.ev(`location.hash = '#ticket/${TK}'; void 0`);
  await soon(PEEK, 'the peek');
  await soon(MIRROR_SHOWN, '#tt-peek beside the peek');
  assert.deepEqual(await p.ev("(() => { const a = document.querySelector('.pagebar .tt'), b = document.getElementById('tt-peek'); return [b.getAttribute('aria-label'), b.getAttribute('title')].join('|') === [a.getAttribute('aria-label'), a.getAttribute('title')].join('|') && !!b.getAttribute('title'); })()"), true, "#tt-peek's aria-label and title are .tt's");
  await p.click('#tt-peek');
  await soon(`${AT_REST} && ${PEEK}`, 'the panel beside the peek');
  await soon("getComputedStyle(document.getElementById('drawer')).right === '380px'", 'the drawer moved over');
  const g = await p.ev("(() => { const d = document.getElementById('drawer').getBoundingClientRect(), th = document.getElementById('threads').getBoundingClientRect(); const b = (s) => document.querySelector(s).getBoundingClientRect().bottom; return { dr: d.right, tl: th.left, hit: !!document.elementFromPoint(th.left + 60, th.top + 300)?.closest('#threads'), heads: [b('.drawer-head'), b('.pagebar'), b('.threads-head')] }; })()");
  assert.ok(Math.abs(g.dr - g.tl) <= 1, `the drawer's right edge is the panel's left edge: ${JSON.stringify(g)}`);
  assert.ok(g.hit, 'the scrim does not cover the panel');
  assert.ok(Math.max(...g.heads) - Math.min(...g.heads) <= 1, `the three bars level: ${JSON.stringify(g)}`);
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${PEEK}`, 'the panel closed, the peek open');

  // the viewer opened over the peek: #tt-peek at the window's top right, not beside the peek
  await soon(MIRROR_SHOWN, '#tt-peek beside the peek again');
  await p.ev(`location.hash = '#overview?p=${AV_P}'; void 0`);
  await soon(`${VIEWER_UP} && document.body.classList.contains('peek-open')`, 'the viewer over the peek');
  await soon(`(() => { const r = document.getElementById('tt-peek').getBoundingClientRect(); return Math.abs(innerWidth - r.right - 16) <= 1; })()`, '#tt-peek moved to the top right');
  m = await p.ev(MIRROR);
  assert.ok(m.seen && m.hit && Math.abs(m.fromRight - m.pad) <= 1, `over a peek, at the top right: ${JSON.stringify(m)}`);

  // 720x800: the panel overlays (left 0); with the viewer up #tt-peek is hidden and #av-close is what is at its place
  await p.ev(`location.hash = '#overview'; void 0`);
  await soon(`location.hash === '#overview' && document.getElementById('artifact-view').hidden && ${NO_PEEK}`, 'back on Overview');
  await size(720, 800);
  await soon("innerWidth === 720", '720 wide');
  await soon(STEADY('.pagebar .tt'), '.tt at rest');
  await p.click('.pagebar .tt');
  await soon(AT_REST, 'the panel open at 720');
  assert.equal(await p.ev("document.getElementById('threads').getBoundingClientRect().left"), 0, 'it overlays: its left edge is 0');
  assert.equal(await p.ev(probe), 0, 'no --av-right at 900px and below');
  await p.click('#th-close');
  await soon(`!${IS_OPEN}`, 'closed');
  await reload();
  await p.ev(`location.hash = '#overview?p=${AV_P}'; void 0`);
  await soon(VIEWER_UP, 'the viewer up at 720');
  const small = await p.ev(`(() => { ${SEEN_FN} const c = document.getElementById('av-close').getBoundingClientRect(); return { mirror: seen(document.getElementById('tt-peek')), close: !!document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2)?.closest('#av-close') }; })()`);
  assert.deepEqual(small, { mirror: false, close: true }, '#tt-peek hidden, #av-close not covered');
  // and the panel with the viewer up at 720: it overlays (left 0), no --av-right
  // (the reload dropped the probe)
  await p.ev("(() => { const d = document.createElement('div'); d.id = 'av-right-probe'; d.style.cssText = 'position: fixed; left: 0; top: 0; height: 1px; width: var(--av-right, 0px); pointer-events: none'; document.body.append(d); return true; })()");
  await p.ev("thGo({ th: 'open' }); void 0");
  await soon(AT_REST, 'the panel open over the viewer at 720');
  assert.equal(await p.ev("document.getElementById('threads').getBoundingClientRect().left"), 0, 'with the viewer up it overlays: its left edge is 0');
  assert.equal(await p.ev(probe), 0, 'no --av-right at 900px and below, the viewer up');
  await p.click('#th-close');
  await soon(`!${IS_OPEN}`, 'closed over the viewer');
  await size(1440, 900);
});

test('the /view/ tab', { skip: SKIP, timeout: 300000 }, async (t) => {
  const F = threadsFixture('threads-view-tab');
  landArtifact(F, 'viewer-mock', VIEWER_MOCK);
  F.sup(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]', '--goal', F.goal, '--stake', '1', '--urgency', '1']);
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  F.sup(['thread', 'reply', A, 'Here, I think.']);
  const G = idOf(F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]));
  F.sup(['thread', 'reply', G, 'On it.']);
  const later = cleanup(t);
  later(() => F.done());
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  await until(async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/api/hello`)).json()).inbox === 1; } catch { return false; } }, "hello's inbox");
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const size = (width, height) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 900);
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__asked = []; { const rf = window.fetch; window.fetch = (u, o) => { window.__asked.push(String(u)); return rf(u, o); }; }" });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/view/artifact/viewer-mock` });
  const soon = soonIn(p, 30000, () => dash.out());
  await soon("document.documentElement.classList.contains('viewer') && typeof TL === 'object' && TL.have > 0", 'the viewer and its threads read');

  // #tt-peek at the window's top right with the thread count and the red count; the stage below a --bar-h band and
  // the viewer tab's flash strip, one bar (flash@2, kit-1479)
  for (const [w, h] of [[1440, 900], [720, 800]]) {
    await size(w, h);
    await soon(`innerWidth === ${w} && ${MIRROR_SHOWN} && document.querySelector('#tt-peek .n.th')?.textContent === '2' && document.querySelector('#tt-peek .n.q')?.textContent === '1'`, `#tt-peek with the counts at ${w}`);
    const m = await p.ev(MIRROR);
    assert.ok(m.hit && Math.abs(m.fromRight - m.pad) <= 1 && Math.abs(m.cy - m.bar / 2) <= 1.5, `${w}: at the top right, centred in the band: ${JSON.stringify(m)}`);
    assert.equal(m.avTop, 98, `${w}: #artifact-view's top is --bar-h and the strip`);
  }
  await size(1440, 900);
  await soon(`innerWidth === 1440 && ${MIRROR_SHOWN}`, 'back at 1440');
  // the accessible name carries the red count (hello's inbox) as well as the thread counts
  await soon("/1 open question/.test(document.getElementById('tt-peek').getAttribute('aria-label') || '')", "#tt-peek's name has the red count");
  assert.match(await p.ev("document.getElementById('tt-peek').getAttribute('aria-label')"), /^Inbox: 1 open question, .*your move/, "#tt-peek's name: the red count, then the threads");

  // pressed: the panel with the list; A's row in the pane, G's (a dashboard item: no page here) in the pane too; × closes
  await p.click('#tt-peek');
  await soon(`${AT_REST} && !!${ROW(A)} && !!${ROW(G)}`, 'the panel with the list');
  await soon(STEADY(`#tl-list [data-tl-open="${A}"]`), `A's row at rest`);
  await p.click(`#tl-list [data-tl-open="${A}"]`);
  await soon(IN_PANEL(A), 'A in the pane');
  await p.click('#th-pane [data-tl-back]');
  await soon(`!!${ROW(G)}`, 'the list again');
  await soon(STEADY(`#tl-list [data-tl-open="${G}"]`), 'the row at rest');
  await p.click(`#tl-list [data-tl-open="${G}"]`);
  await soon(IN_PANEL(G), 'G in the pane');
  await p.click('#th-close');
  await soon(`!${IS_OPEN} && ${MIRROR_SHOWN}`, 'closed, #tt-peek again');
  assert.equal(await p.ev("location.pathname + location.hash"), '/view/artifact/viewer-mock', 'no route');
  assert.deepEqual(await p.ev("window.__asked.filter((u) => u.startsWith('/api/data'))"), [], '/api/data never asked');
});
