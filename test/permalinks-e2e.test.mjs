// kit-272: permalinks end to end, through a real laptop hub (test/lib/permalinks-e2e-fixture.mjs). F0 the fixture
// itself; C3 five views reached by clicks survive a reload, a switch to beta and back, and a reload (done-when 2); C4 the
// legacy heads the kit writes into the fixture's messages and question links end canonical with their record shown, and
// a talk/ head stays (done-when 3); C5 x on a ticket peek link copied over Progress closes onto Progress in place, and
// Back then leaves (done-when 4). Its siblings, test/permalinks-e2e.ids*.test.mjs, open every shown id's Copy link (done-when 1).
// Ports: +0 the hub (started by alpha's dashboard, as a laptop's first dashboard starts it), +1 alpha's dashboard, +2
// beta's (test/lib/permalinks-e2e-fixture.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, LOADED, e2eFixture, enc, pressIn, seedOf, soon, stateOf } from './lib/permalinks-e2e-fixture.mjs';

const nap = (ms) => new Promise((r) => setTimeout(r, ms));

let fx = null;
let done = null;
before(async () => { if (canDrive) fx = await e2eFixture({ after: (f) => { done = f; } }); }, { timeout: 600000 });
after(async () => { await done?.(); });

test('F0 the fixture: the hub lists alpha and beta and frames alpha; a fresh context sees none of another context\'s storage, and its seed is in alpha\'s storage (C2b proves it is read)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const list = await (await fetch(`${fx.hub}/instances.json`)).json();
  const ports = (list.instances ?? []).map((i) => Number(i.port ?? new URL(i.url ?? 'http://x').port)).sort();
  assert.deepEqual(ports, [Number(new URL(fx.A).port), Number(new URL(fx.B).port)], `the hub lists alpha and beta: ${J(list.instances)}`);
  // one context writes into alpha's localStorage; another, fresh, doesn't see it
  const one = await fx.hubTab('#alpha');
  try {
    // the hub selects alpha and writes its head (#alpha/<head>, as hub-route keeps it)
    // (its hub-route lands after alpha's own first route: waited for, never read once)
    let at = null;
    try { await soon(async () => /^#alpha\/overview\b/.test(at = await one.ev('location.hash')), 'the hub at alpha, on its head', 15000); } catch {}
    assert.match(at, /^#alpha\/overview\b/, 'the hub at alpha, on its head');
    await one.in("localStorage.setItem('kit-272-mark', 'one')");
    assert.equal(await one.in("localStorage.getItem('kit-272-mark')"), 'one');
    const two = await fx.hubTab('#alpha', { storage: seedOf(fx) });
    try {
      assert.equal(await two.in("localStorage.getItem('kit-272-mark')"), null, 'a fresh context sees none of the other\'s storage');
      // the seed is in alpha's storage (that the page reads it before its first route is C2b's, in the ids file)
      assert.equal(await two.in("JSON.parse(localStorage.getItem('devteam.board.filters') || '{}').goal"), fx.ids.goal2, 'the seeded goal is in alpha\'s localStorage');
      assert.equal(await two.in(LOADED), true);
    } finally { await two.dispose(); }
  } finally { await one.dispose(); }
});


// a press on an element of the hub's own page (its tabs)
async function pressHub(p, expr, what) {
  const at = await p.ev(`(() => { const e = ${expr}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  assert.ok(at, `nothing to press in the hub: ${what}`);
  await p.clickAt(at.x, at.y);
}
const hubTabOf = (name) => `[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent.trim().startsWith(${J(name)}))`;
// the view s, still the same (polled, then compared whole, and again half a second later: settled, not passing by)
async function sameAs(p, s, after) {
  let now = null;
  try { await soon(async () => { now = await stateOf(p); return J(now) === J(s); }, `${after}: the same view`, 15000); } catch {}
  assert.deepEqual(now, s, `${after}: the view changed`);
  await nap(500);
  assert.deepEqual(await stateOf(p), s, `${after}: the view changed once settled`);
}
// a reload of the hub, seen through: a mark set in the hub and in alpha's frame before, both gone after (never the old
// page read as the new one)
async function reload(p, label) {
  await p.ev('window.__beforeReload = true');
  await p.in('window.__beforeReload = true');
  await p.send('Page.reload');
  await soon(async () => !(await p.ev('window.__beforeReload === true')), `${label}: the hub reloaded`);
  await soon(async () => (await p.in(`!window.__beforeReload && (${LOADED})`).catch(() => false)), `${label}: alpha reloaded`);
}
// a view kept through a reload of the hub, a switch to beta and back, and another reload; the view taken once the hub
// follows it (a reload before then reloads the hub's older head)
async function survives(p, label) {
  const s = await reach(p, () => true, `${label}: the view, the hub following`);
  await reload(p, `${label}, the reload`);
  await sameAs(p, s, `${label}, after a reload`);
  await pressHub(p, hubTabOf('beta'), "beta's tab");
  await soon(async () => (await p.ev('location.hash')).startsWith('#beta'), `${label}: the hub on beta`);
  await pressHub(p, hubTabOf('alpha'), "alpha's tab");
  await sameAs(p, s, `${label}, after beta and back`);
  await reload(p, `${label}, the second reload`);
  await sameAs(p, s, `${label}, after a second reload`);
  return s;
}
// the hub's hash follows alpha's frame: #alpha/<the frame's head>. The frame changes its hash first and posts it
// (hub-route), and the hub writes it on that message's arrival, so a view read in between is one the hub hasn't
// kept yet (kit-1440: on CI the view was taken there, and the reload then showed the hub's newer head)
const follows = (s) => s.hub === `#alpha/${s.frame.slice(1)}`;
// a view, polled until check holds on it and the hub follows it (each step reached by a press, never a hash written)
async function reach(p, check, what) {
  let s = null;
  try { await soon(async () => { s = await stateOf(p); return follows(s) && check(s); }, what, 15000); } catch {}
  assert.ok(s && follows(s) && check(s), `${what}: ${J(s)}`);
  return s;
}

test('C3 a page, a peek, a thread with a turn, a question in the Inbox and an artifact at an earlier version on its second page, each reached by clicks through the hub, survive a reload, a switch to beta and back, and a reload', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 90000 }, async () => {
  const { ids } = fx;
  const p = await fx.hubTab('#alpha');
  try {
    // (i) Board from the nav
    await pressIn(p, `document.querySelector('nav a[href="#board"]')`, 'Board in the nav');
    await reach(p, (s) => s.frame.startsWith('#board') && s.peek === null, 'Board, no peek');
    await survives(p, 'Board');
    // (ii) a ticket's card on it
    await pressIn(p, `document.querySelector('#board [data-open="ticket/${ids.ticket}"]')`, 'the ticket card');
    await reach(p, (s) => s.peek === ids.ticket, "the ticket's peek");
    await survives(p, "the ticket's peek");
    // (iii) the Inbox button, the Threads filter, thread S: its card with both turns
    await pressIn(p, "document.getElementById('drawer-close')", 'x');
    await pressIn(p, "document.getElementById('inbox-btn')", 'the Inbox button');
    await pressIn(p, `document.querySelector('#th-pane .seg [data-thf="threads"]')`, 'the Threads filter');
    await pressIn(p, `document.querySelector('[data-tl-open="${ids.S}"]')`, "thread S's row");
    await reach(p, (s) => s.panel?.thread === ids.S, "thread S's card");
    await p.soon(`document.querySelectorAll('#tl-card .tl-turn[data-u]').length >= 2`, "thread S's two turns");
    await survives(p, 'thread S');
    // (iv) back to the list, the Inbox filter, q1's row: its card open and marked
    await pressIn(p, "document.querySelector('#th-pane [data-tl-back]')", 'back to the list');
    await pressIn(p, `document.querySelector('#th-pane .seg [data-thf="inbox"]')`, 'the Inbox filter');
    await pressIn(p, `document.querySelector('#tl-list [data-feed-el="q-${ids.q1}"]')`, "q1's row");
    await reach(p, (s) => s.panel?.card === `q-${ids.q1}` && s.marked === `q-${ids.q1}`, "q1's card, marked");
    await survives(p, "q1's card");
    // (v) the Library, the artifact, its earlier version, its second page
    await pressIn(p, `document.querySelector('nav a[href="#library"]')`, 'Library in the nav');
    await pressIn(p, `document.querySelector('#library a[href="#artifact/main/${ids.artifact}"]')`, 'the artifact');
    await reach(p, (s) => s.viewer === `artifact/main/${ids.artifact}`, 'the artifact in the viewer');
    await pressIn(p, "document.getElementById('av-ver')", 'the version pill');
    await pressIn(p, `document.querySelector('#av-vers [role=option][data-at="tree:${ids.tree}"]')`, 'the earlier version');
    await reach(p, (s) => s.viewer === `artifact/tree/${ids.tree}/${ids.artifact}`, 'the earlier version in the viewer');
    // the artifact's own link to b.html, a block at its page's top left, once its page is in and its lens ready (as
    // test/dashboard-viewer-links.test.mjs's onArt waits)
    await p.soon(`TS.kind === 'artifact' && TS.at === ${J(`tree:${ids.tree}`)} && TS.ready && TS.path === 'index.html'`, "the earlier version's page in and ready");
    // The viewer's frame is sandboxed, so its page runs out of process: a press goes to it only once the browser routes
    // input there, which a fresh frame may not do yet when its page has said ready (kit-1440: on CI the press landed on
    // #av-frame in alpha's page, and the frame never moved). So the pointer goes onto the link until the page itself
    // has it under the pointer (a:hover, read in the frame's own target), and the press follows.
    const o = await p.ev("(() => { const f = [...document.querySelectorAll('iframe')].find((x) => !x.hidden && x.getClientRects().length && x.contentWindow); const r = f.getBoundingClientRect(); return { x: r.left, y: r.top }; })()");
    let link = null;
    let at = null;
    try {
      try {
        await soon(async () => {
          link ??= await p.oopif(`${fx.A}/artifact/tree/${ids.tree}/${ids.artifact}/`);
          if (!link) return false;
          const af = await p.in("(() => { const b = document.getElementById('av-frame').getBoundingClientRect(); return { x: b.left + 30, y: b.top + 20 }; })()");
          await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: o.x + af.x, y: o.y + af.y });
          if (!(await link.ev(`!!document.querySelector('a[href="b.html"]')?.matches(':hover')`))) return false;
          at = { x: o.x + af.x, y: o.y + af.y };
          return true;
        }, "the earlier version's link under the pointer", 15000);
      } catch {}
      assert.ok(at, "the earlier version's link under the pointer, in its own frame");
      await p.clickAt(at.x, at.y);
    } finally { link?.close(); }
    await reach(p, (s) => s.viewer === `artifact/tree/${ids.tree}/${ids.artifact}?path=b.html`, "the earlier version's b.html");
    await survives(p, "the earlier version's b.html");
  } finally { await p.dispose(); }
});

test('C4 every legacy head in the fixture\'s messages and question links, opened as #alpha/<head>, ends canonical with its record shown; #alpha/talk/<t> stays a talk/ head', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const { ids } = fx;
  const g = await fx.hubTab('#alpha');
  let heads;
  try {
    // thread S's turns (linkify writes #ticket/, #q/, #goal/) and q1's card (its artifact link)
    await g.in(`location.hash = '#overview?th=threads&t=${enc(ids.S)}'`);
    await g.soon(`TL.open === ${J(ids.S)} && document.querySelectorAll('#tl-card .tl-turn[data-u]').length >= 2`, "thread S's card");
    const fromS = await g.in(`[...document.querySelectorAll('#tl-card a[href^="#"]')].map((a) => a.getAttribute('href'))`);
    await g.in(`location.hash = '#overview?th=inbox&i=${enc(ids.q1)}'`);
    await g.soon(`FEED.open === 'q-' + ${J(ids.q1)} && !!document.getElementById('q-' + ${J(ids.q1)})`, "q1's card");
    await g.soon(`!!document.getElementById('q-' + ${J(ids.q1)}).querySelector('a[href^="#artifact/"]')`, "q1's artifact link");
    const fromQ = await g.in(`[...document.getElementById('q-' + ${J(ids.q1)}).querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href'))`);
    heads = [...new Set([...fromS, ...fromQ].filter((h) => /^#(ticket|q|goal|artifact)\//.test(h)))];
  } finally { await g.dispose(); }
  const kinds = new Set(heads.map((h) => h.slice(1, h.indexOf('/'))));
  assert.deepEqual([...kinds].sort(), ['artifact', 'goal', 'q', 'ticket'], `a legacy head of each kind in the messages and question links: ${J(heads)}`);
  const HOME = { ticket: 'board', q: 'overview', goal: 'goals', artifact: 'library' };
  for (const h of heads) {
    const kind = h.slice(1, h.indexOf('/'));
    const want = `#${HOME[kind]}?p=${enc(h.slice(1))}`;
    const p = await fx.fresh();
    try {
      await p.send('Page.navigate', { url: `${fx.hub}/#alpha/${h.slice(1)}` });
      await p.soon(LOADED, `${h}: alpha loaded`);
      const id = decodeURIComponent(h.slice(h.lastIndexOf('/') + 1));
      const shown = kind === 'artifact' ? (s) => s.viewer === h.slice(1) : (s) => s.peek === id;
      const s = await reach(p, (x) => x.frame === want && shown(x), `${h}: canonical, its record shown`);
      assert.equal(s.hub, `#alpha/${want.slice(1)}`, `${h}: the hub follows`);
    } finally { await p.dispose(); }
  }
  const p = await fx.fresh();
  try {
    await p.send('Page.navigate', { url: `${fx.hub}/#alpha/talk/${ids.S}` });
    await p.soon(LOADED, 'talk/: alpha loaded');
    const s = await reach(p, (x) => x.panel?.thread === ids.S, "talk/: thread S's card");
    assert.equal(s.frame, `#talk/${ids.S}`, 'the frame stays a talk/ head');
    assert.equal(s.hub, `#alpha/talk/${ids.S}`, 'the hub stays a talk/ head');
  } finally { await p.dispose(); }
});

test('C5 x on a ticket peek link copied over Progress closes onto Progress in place, the hub following; Back then leaves', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 45000 }, async () => {
  const { ids } = fx;
  // the link: pay-01-card's menu in story PAY-S1's peek, opened on Progress (Progress draws no ticket card of its own)
  const g = await fx.hubTab('#alpha');
  let url;
  try {
    await pressIn(g, `document.querySelector('nav a[href="#progress"]')`, 'Progress in the nav');
    await g.soon(`location.hash.startsWith('#progress')`, 'Progress');
    await pressIn(g, `document.querySelector('section[data-page="progress"] [data-open="story/${ids.story}"]')`, "the story's card");
    await g.soon(`!document.getElementById('drawer').hidden && parseHead(location.hash, SHELL_ROUTES).state.p === 'story/${ids.story}'`, "the story's peek");
    const menu = `[...document.querySelectorAll('#drawer details.menu')].find((m) => m.querySelector(':scope > .pop > [data-copy]')?.dataset.copy === ${J(ids.ticket)})`;
    await g.soon(`!!(${menu})`, "the ticket's menu in the story's peek");
    url = await g.in(`(async () => { const m = ${menu}; m.open = true; const n = (window.__copied || []).length; m.querySelector(':scope > .pop > [data-copy-link]').click(); for (let i = 0; i < 80 && (window.__copied || []).length === n; i++) await new Promise((r) => setTimeout(r, 100)); m.open = false; return window.__copied?.[n] ?? null; })()`);
  } finally { await g.dispose(); }
  assert.ok(url && url.startsWith(`${fx.hub}/#alpha/progress?`) && url.includes(`p=${enc(`ticket/${ids.ticket}`)}`), `a ticket peek link over Progress: ${url}`);
  const head = `#${url.slice(url.indexOf('#alpha/') + '#alpha/'.length)}`;
  const q = new URLSearchParams(head.slice(head.indexOf('?') + 1));
  q.delete('p');
  const page = `${head.slice(0, head.indexOf('?'))}?${q.toString()}`;
  const p = await fx.fresh();
  try {
    await p.send('Page.navigate', { url });
    await p.soon(LOADED, 'the pasted link: alpha loaded');
    await reach(p, (s) => s.peek === ids.ticket && s.frame === head, "the pasted link: the ticket's peek over Progress");
    const before = await p.ev('history.length');
    await pressIn(p, "document.getElementById('drawer-close')", 'x');
    const s = await reach(p, (x) => x.peek === null && x.frame === page, 'x: Progress, the peek closed');
    assert.equal(s.hub, `#alpha/${page.slice(1)}`, 'the hub follows');
    assert.equal(await p.ev('history.length'), before, 'x replaced the entry, in place: nothing pushed, nothing gone back');
    await p.ev('history.back()');
    await soon(async () => (await p.ev('location.href')) === 'about:blank', 'Back leaves the visit, to about:blank', 10000);
  } finally { await p.dispose(); }
});
