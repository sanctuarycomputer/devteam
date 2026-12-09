// kit-271: the Copy links of the Threads panel and the hub (C7-C9). C7 an Inbox card links that card (th=inbox&i=<id>),
// an answered card its read-only peek; C8 framed by the hub, a link is the hub's base plus the head, a long one whole;
// C9 a thread's card links its thread and a turn that turn, in the panel, in a question's view and floating over its
// subject. Headless Chrome against a real dashboard on the shared fixture (test/lib/copy-link-fixture.mjs), the hub's
// fake (test/fixtures/hub-frame-fake.html) framing it for C8: one fixture and one Chrome for the file, a fresh tab per
// check. Its siblings: test/dashboard-copy-link.test.mjs (C1, C10, C11), test/dashboard-copy-link.pages.test.mjs (C2-C6).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { PEEK_OPEN, SHOWN, cid, closeTabs, copied, copiedCount, copyLinkFixture, copyOf, domClick, enc, headOf, menuLink, openMenu, tabAt } from './lib/copy-link-fixture.mjs';

let fx = null;
let done = null;
before(async () => { if (canDrive) fx = await copyLinkFixture({ after: (f) => { done = f; } }); }, { timeout: 600000 });
afterEach(async () => { if (fx) await closeTabs(fx); });
after(async () => { await done?.(); });

const J = JSON.stringify;
const ON_INBOX = "TH.th === 'inbox' && !document.getElementById('th-inbox').hidden";
const CARD = (el) => `document.getElementById(${J(el)})`;
// an Inbox card's own ⋯ menu (not one in the thread's card its view holds)
const CARD_MENU = (el) => `[...(${CARD(el)}?.querySelectorAll('details.menu') ?? [])].find((m) => !m.closest('#tl-card'))`;
// an Inbox card opened from its row in the filter's list
async function openCard(p, filter, el) {
  await p.soon(`TH.th === ${J(filter)} && !!document.querySelector(${J(`#tl-list [data-feed-el="${el}"]`)})`, `${el}: its row in the ${filter} list`);
  await p.in(`(document.querySelector(${J(`#tl-list [data-feed-el="${el}"]`)}).click(), true)`);
  await p.soon(`FEED.open === ${J(el)} && ${SHOWN(CARD(el))}`, `${el}: its card open`);
}
async function cardMenuLink(p, el) {
  await openMenu(p, CARD_MENU(el), 'press', `${el}'s menu`);
  return copyOf(p, menuLink(CARD_MENU(el)), { what: `no [data-copy-link] in ${el}'s menu` });
}
async function back(p) {
  await p.in("(document.querySelector('#th-pane [data-tl-back]')?.click(), true)");
  await p.soon('FEED.open === null', 'the card closed');
}
const MARKED = (sel) => `!!document.querySelector(${J(`${sel}[data-marked]`)})`;

test('C7 an Inbox card copies th=inbox&i=<its id>; an answered card its read-only peek; each opens the Inbox at that card, marked', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async () => {
  const { ids, url } = fx;
  const pin = `${url}#board?goal=${ids.goal}&feat=&repo=&att=`;
  const p = await tabAt(fx, `#board?goal=${ids.goal}&th=inbox`);
  await p.soon(ON_INBOX, 'the Inbox tab');
  const links = [];
  for (const id of [ids.q1, ids.r, ids.k]) {
    await openCard(p, 'inbox', cid(id));
    const got = await cardMenuLink(p, cid(id));
    assert.equal(got, `${pin}&th=inbox&i=${id}`, `${cid(id)}'s menu`);
    links.push([got, cid(id)]);
    await back(p);
  }
  // the answered card: from its row in the Resolved filter, its own text button
  await p.in(`(location.hash = ${J(`#board?goal=${ids.goal}&th=resolved`)}, true)`);
  await openCard(p, 'resolved', `a-${ids.answered}`);
  const a = await copyOf(p, { js: `[...${CARD(`a-${ids.answered}`)}.querySelectorAll('[data-copy-link]')][0]` }, { what: `no [data-copy-link] in a-${ids.answered}` });
  assert.equal(a, `${pin}&th=resolved&p=${enc(`q/${ids.answered}`)}`, 'the answered card');
  await closeTabs(fx);
  // each card's link opened cold: the Inbox tab at that card, marked
  for (const [link, el] of links) {
    const q = await tabAt(fx, link);
    await q.soon(`${ON_INBOX} && FEED.open === ${J(el)}`, `${link}: the Inbox tab at ${el}`);
    await q.soon(MARKED(`#th-inbox #questions > [id="${el}"]`), `${link}: ${el} marked`);
    await closeTabs(fx);
  }
});

test('C7b the copied Inbox link of a question id reads back to that id', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids } = fx;
  const p = await tabAt(fx, `#board?goal=${ids.goal}&th=inbox`);
  await p.soon(ON_INBOX, 'the Inbox tab');
  await openCard(p, 'inbox', cid(ids.q1));
  const got = await cardMenuLink(p, cid(ids.q1));
  assert.equal(await p.in(`parseHead(${J(headOf(got))}, SHELL_ROUTES).state.i`), ids.q1, `${got}: i reads back as ${ids.q1}`);
});

test('C8 framed by the hub, a Copy link is the hub\'s base and the head, a head over 2,048 characters whole', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 200000 }, async () => {
  const { ids, origin } = fx;
  const BASE = 'https://h.example/#proj/';
  const p = await tabAt(fx, `#board?goal=${ids.goal}`, { framed: true });
  // the view's own hub-route (null over 2,048) and the fake's resend after it, then the test's base, kept
  const baseAfter = async (what) => {
    const hash = await p.in('location.hash');
    const head = hash.length > 2048 ? null : hash;
    await p.soon(`!!${PEEK_OPEN} === ${what === 'long'}`, `${what}: the view drawn`);
    await fxSoon(`(() => { const l = window.__log || [], a = l.at(-2), b = l.at(-1); return !!a && !!b && a.got === 'hub-route' && a.head === ${J(head)} && a.accepted === true && b.sent === 'hub-base' && b.why === 'hub-route'; })()`, `${what}: the fake took the view's hub-route and sent its base again`);
    await p.ev(`(document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-base', base: ${J(BASE)} }, ${J(origin)}), true)`);
    await p.soon(`HUB_BASE === ${J(BASE)}`, `${what}: the frame keeps the hub's base`);
  };
  const fxSoon = async (expr, what) => { const end = Date.now() + 20000; for (;;) { if (await p.ev(expr).catch(() => false)) return; if (Date.now() > end) assert.fail(`timed out: ${what}; the fake's log: ${J(await p.ev('window.__log').catch(() => null))}`); await new Promise((r) => setTimeout(r, 100)); } };
  // the page bar (a DOM click: the button is in the frame)
  await baseAfter('page');
  const page = await copyOf(p, '.pagebar [data-copy-link]', { how: 'click', what: 'no [data-copy-link] in the framed page bar' });
  assert.equal(page, `${BASE}board?goal=${ids.goal}&feat=&repo=&att=&th=`, 'the page bar, on the hub\'s base');
  // a file peek whose head is over 2,048 characters: its hub-route is null; the peek header copies it whole
  const pv = `file?${new URLSearchParams({ path: ids.file, title: 'a'.repeat(2100) })}`;
  await p.in(`(location.hash = ${J(`#board?goal=${ids.goal}&p=${enc(pv)}`)}, true)`);
  await p.soon(PEEK_OPEN, 'the file peek open');
  await baseAfter('long');
  const n = await copiedCount(p);
  await domClick(p, '#drawer .drawer-head .end [data-copy-link]', 'no [data-copy-link] in the framed peek header');
  const long = (await copied(p, n)).at(-1);
  const open = await p.in('parseHead(location.hash, SHELL_ROUTES).state.p');
  const want = `${BASE}board?${new URLSearchParams([['goal', ids.goal], ['feat', ''], ['repo', ''], ['att', ''], ['th', ''], ['p', open]])}`;
  assert.ok(want.length > 2048, `the long head is over 2,048 characters (${want.length})`);
  assert.equal(long, want, 'the peek header, on the hub\'s base, whole');
});

test('C9 a thread\'s card copies its thread and a turn that turn: in the panel, in a question\'s view, floating; each turn link marks that turn', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async () => {
  const { ids, url } = fx;
  const pin = `${url}#board?goal=${ids.goal}&feat=&repo=&att=`;
  const CARD_LINK = '#tl-card .tl-head [data-copy-link]';
  const FIRST_TURN = "document.querySelector('#tl-card .tl-turn[data-u]')";
  const turnLink = { js: `${FIRST_TURN}?.querySelector('[data-copy-link]')`, what: 'no [data-copy-link] in the first turn' };
  const turns = [];
  // how: the card's button and the turn's are pressed (CDP) or clicked (DOM). In the panel and in a question's view the
  // card is .in-panel and its head is not drawn (.tl-card.in-panel > .tl-head { display: none }, index.html 1617 at
  // main), so there the card's button is clicked; in a question's view on its answer side the pinned answer bar (.qv-bar)
  // lies over its thread's last turn, so there the turn's is clicked too. Floating, both are pressed.
  const both = async (p, card, turn, what, how = { card: 'press', turn: 'press' }) => {
    const c = await copyOf(p, CARD_LINK, { how: how.card, what: `no [data-copy-link] in the thread's card (${what})` });
    assert.equal(c, card, `${what}: the thread's card`);
    const u = await p.in(`${FIRST_TURN}?.dataset.u ?? null`);
    assert.ok(u, `${what}: a turn with an id`);
    const t = await copyOf(p, turnLink, { how: how.turn, what: `${turnLink.what} (${what})` });
    assert.equal(t, turn(u), `${what}: its first turn`);
    turns.push([t, u, what]);
  };
  // (a) a thread open in the panel
  let p = await tabAt(fx, `#board?goal=${ids.goal}&th=open&t=${ids.S}`);
  await p.soon(`TL.open === ${J(ids.S)} && !document.getElementById('tl-card').hidden && document.querySelectorAll('#tl-card .tl-turn[data-u]').length > 0`, 'S open in the panel');
  await both(p, `${pin}&th=open&t=${ids.S}`, (u) => `${pin}&th=open&t=${ids.S}&u=${u}`, 'in the panel', { card: 'click', turn: 'press' });
  await closeTabs(fx);
  // (b) q1's view on its answer side: TL.open null, its thread Q shown
  p = await tabAt(fx, `#board?goal=${ids.goal}&th=inbox&i=${ids.q1}`);
  await p.soon(`FEED.open === ${J(cid(ids.q1))} && document.getElementById('tl-card').dataset.key === ${J(ids.Q)} && !!document.getElementById('tl-card').closest('.qv-chat-slot') && document.querySelectorAll('#tl-card .tl-turn[data-u]').length > 0`, 'q1\'s view, its thread Q shown');
  await both(p, `${pin}&th=inbox&t=${ids.Q}&i=${ids.q1}`, (u) => `${pin}&th=inbox&t=${ids.Q}&i=${ids.q1}&u=${u}`, 'in q1\'s view', { card: 'click', turn: 'click' });
  await closeTabs(fx);
  // (c) G floating over its goal's card
  p = await tabAt(fx, `#talk/${ids.G}`);
  await p.soon(`TL.open === ${J(ids.G)} && !document.getElementById('tl-card').hidden && !document.getElementById('tl-card').classList.contains('in-panel') && document.querySelectorAll('#tl-card .tl-turn[data-u]').length > 0`, 'G floating over its subject');
  await both(p, `${url}#talk/${ids.G}`, (u) => `${url}#talk/${ids.G}?u=${u}`, 'floating');
  await closeTabs(fx);
  // each turn link opened cold: that turn marked
  for (const [link, u, what] of turns) {
    const q = await tabAt(fx, link);
    await q.soon(MARKED(`.tl-turn[data-u="${u}"]`), `${what}: ${link} opened cold marks its turn`);
    await closeTabs(fx);
  }
});
