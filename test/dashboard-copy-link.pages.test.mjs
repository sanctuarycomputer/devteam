// kit-271: what the page bar's, a card menu's, the peek header's and the viewer's Copy link copy, and what each
// copied link opens in a browser that remembers other filters (C2-C6, C3b). Headless Chrome against a real dashboard on
// the shared fixture (test/lib/copy-link-fixture.mjs): one fixture and one Chrome for the file, a fresh tab per check.
// Every link is in the shell's pinned form (dashboard-shell@9 §8): each remembered filter of the page and th written,
// empty when unset, the keys in headFor's order (the page's STATE_KEYS, then th t i u p). Its siblings:
// test/dashboard-copy-link.test.mjs (C1, C10, C11) and test/dashboard-copy-link.panel.test.mjs (C7-C9).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { PEEK_AT_REST, PEEK_OPEN, THREADS_OPEN, closeTabs, copyLinkFixture, copyOf, enc, menuLink, openMenu, press, tabAt, ticketMenu } from './lib/copy-link-fixture.mjs';

let fx = null;
let done = null;
before(async () => { if (canDrive) fx = await copyLinkFixture({ after: (f) => { done = f; } }); }, { timeout: 600000 });
afterEach(async () => { if (fx) await closeTabs(fx); });
after(async () => { await done?.(); });

const J = JSON.stringify;
// a peek of that kind and id open, at rest
const PEEK_ON = (kind, id) => `${PEEK_AT_REST} && DRAWER.kind === ${J(kind)} && DRAWER.id === ${J(id)}`;
// Board, Threads closed, a ticket's peek open: the state C2-C5 press in (no remembered Threads, so th is unset)
async function boardWithPeek() {
  const { ids } = fx;
  const p = await tabAt(fx, `#board?goal=${ids.goal}&p=${enc(`ticket/${ids.ticket}`)}`, { storage: { 'devteam.threads.open': null } });
  await p.soon(`${PEEK_ON('ticket', ids.ticket)} && !${THREADS_OPEN} && !!${ticketMenu(ids.ticket2)}`, `Board under ${ids.ticket}'s peek, Threads closed`);
  return p;
}
// the three presses: the page bar's (a DOM click: the scrim covers it), ticket2's card menu's (DOM clicks, under the
// scrim) and the peek header's (a CDP press)
const pageBar = (p) => copyOf(p, '.pagebar [data-copy-link]', { how: 'click', what: 'no [data-copy-link] in the page bar' });
async function cardLink(p) {
  const { ids } = fx;
  await openMenu(p, ticketMenu(ids.ticket2), 'click', `${ids.ticket2}'s menu`);
  return copyOf(p, menuLink(ticketMenu(ids.ticket2)), { how: 'click', what: `no [data-copy-link] in ${ids.ticket2}'s menu` });
}
const peekHeader = (p) => copyOf(p, '#drawer .drawer-head .end [data-copy-link]', { what: 'no [data-copy-link] in the peek header' });

test('C2 the page bar copies the pinned head: every remembered filter and th, empty when unset, no p', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids, url } = fx;
  const p = await boardWithPeek();
  assert.equal(await pageBar(p), `${url}#board?goal=${ids.goal}&feat=&repo=&att=&th=`);
});

test('C3 a card menu copies the pinned head and its own card\'s peek, not the open one', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids, url } = fx;
  const p = await boardWithPeek();
  assert.equal(await cardLink(p), `${url}#board?goal=${ids.goal}&feat=&repo=&att=&th=&p=${enc(`ticket/${ids.ticket2}`)}`);
});

test('C3b a press on a card menu\'s Copy link copies and opens nothing: the head stays, no peek', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids } = fx;
  const p = await tabAt(fx, `#board?goal=${ids.goal}`, { storage: { 'devteam.threads.open': null } });
  await p.soon(`!${PEEK_OPEN} && !!${ticketMenu(ids.ticket)}`, `Board with ${ids.ticket}'s card, no peek`);
  const head = await p.in('location.hash');
  await openMenu(p, ticketMenu(ids.ticket), 'press', `${ids.ticket}'s menu`);
  const got = await copyOf(p, menuLink(ticketMenu(ids.ticket)), { what: `no [data-copy-link] in ${ids.ticket}'s menu` });
  assert.ok(got.endsWith(`&p=${enc(`ticket/${ids.ticket}`)}`), `the card's link copied: ${got}`);
  await p.in('new Promise((r) => setTimeout(() => r(true), 600))');
  assert.equal(await p.in('location.hash'), head, 'the head is unchanged');
  assert.equal(await p.in("document.getElementById('drawer').hidden"), true, 'no peek opened');
});

test('C4 the peek header copies the pinned head and the open peek', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids, url } = fx;
  const p = await boardWithPeek();
  assert.equal(await peekHeader(p), `${url}#board?goal=${ids.goal}&feat=&repo=&att=&th=&p=${enc(`ticket/${ids.ticket}`)}`);
});

test('C5 each copied link, opened where another goal and an open Threads panel are remembered, shows what it names', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 200000 }, async () => {
  const { ids } = fx;
  const p = await boardWithPeek();
  // pressed here, never asserted here (C2-C4 own the strings): what the opening browser shows is this check's
  const links = [[await pageBar(p), null], [await cardLink(p), ids.ticket2], [await peekHeader(p), ids.ticket]];
  await closeTabs(fx);
  for (const [link, peek] of links) {
    const q = await tabAt(fx, link, { storage: { 'devteam.board.filters': J({ goal: ids.goal2 }), 'devteam.threads.open': J({ th: 'open' }) } });
    await q.soon(`pageHeadNow().page === 'board' && document.querySelector('.pagebar .extra [data-f="goal"]')?.value === ${J(ids.goal)}`, `${link}: Board, its goal control on ${ids.goal}`);
    if (peek) await q.soon(PEEK_ON('ticket', peek), `${link}: ${peek}'s peek open`);
    await q.in('new Promise((r) => setTimeout(() => r(true), 600))');
    assert.equal(await q.in(`document.querySelector('.pagebar .extra [data-f="goal"]').value`), ids.goal, `${link}: the goal control shows ${ids.goal}, not the remembered ${ids.goal2}`);
    assert.equal(await q.in(THREADS_OPEN), false, `${link}: Threads closed, not the remembered panel`);
    if (peek) assert.equal(await q.in(PEEK_ON('ticket', peek)), true, `${link}: ${peek}'s peek open`);
    else assert.equal(await q.in(PEEK_OPEN), false, `${link}: no peek`);
    await closeTabs(fx);
  }
});

test('C6 the viewer copies the version and page it shows, and that link opens them over the same page', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 150000 }, async () => {
  const { ids, url } = fx;
  const view = `artifact/tree/${ids.sha}/${ids.artifact}?path=b.html`;
  const SHOWS = `!document.getElementById('artifact-view').hidden && String(AV?.at) === ${J(`tree:${ids.sha}`)} && (document.getElementById('av-frame').getAttribute('src') || '').split('?')[0].endsWith('/b.html')`;
  const p = await tabAt(fx, `#progress?p=${enc(view)}`, { storage: { 'devteam.threads.open': null } });
  await p.soon(SHOWS, 'the earlier version\'s b.html in the viewer');
  // the viewer knows the page its frame shows (viewerHead, main's own: the version and page the viewer says it shows)
  await p.soon(`viewerHead() === ${J(view)}`, 'the viewer says it shows b.html of the earlier version');
  const got = await copyOf(p, '.av-bar [data-copy-link]', { what: 'no [data-copy-link] in the viewer bar' });
  assert.equal(got, `${url}#progress?goal=&th=&p=${enc(view)}`);
  await closeTabs(fx);
  const q = await tabAt(fx, got);
  await q.soon(SHOWS, `${got}: the earlier version's b.html in the viewer`);
  assert.equal(await q.in('pageHeadNow().page'), 'progress', 'over Progress');
  const where = await q.in("document.getElementById('av-where').textContent");
  assert.ok(!/^Landed on main/.test(where) && where.trim() !== '', `#av-where names the earlier version, not main: ${J(where)}`);
});
