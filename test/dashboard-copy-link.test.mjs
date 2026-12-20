// kit-271: the dashboard's Copy link buttons (feature permalinks, PL-S4 and PL-S6), their presence, words and room.
// C1 every bar, peek header, viewer, Inbox card and ⋯ menu has one; C10 a press says Copied, or Select and copy when the
// clipboard refuses; C11 the viewer bar keeps one row with the button and its × on screen at three sizes. Headless
// Chrome against a real dashboard on the shared fixture (test/lib/copy-link-fixture.mjs): one fixture and one Chrome
// for the file, a fresh tab per check. Its siblings: test/dashboard-copy-link.pages.test.mjs (C2-C6, what the page,
// card and viewer links say and open) and test/dashboard-copy-link.panel.test.mjs (C7-C9, the Inbox, the hub, threads).
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { $q, PEEK_OPEN, SHOWN, cid, closeTabs, copyLinkFixture, enc, menuLink, openMenu, press, tabAt, ticketMenu } from './lib/copy-link-fixture.mjs';

let fx = null;
let done = null;
before(async () => { if (canDrive) fx = await copyLinkFixture({ after: (f) => { done = f; } }); }, { timeout: 600000 });
afterEach(async () => { if (fx) await closeTabs(fx); });
after(async () => { await done?.(); });

const J = JSON.stringify;
// the viewer open on a view (an artifact's frame is #av-frame, a preview's its lens's #pv-frame)
const VIEWING = "!document.getElementById('artifact-view').hidden && typeof AV !== 'undefined' && !!AV && document.getElementById('av-title').textContent.trim() !== ''";
// a Copy link's accessible name
const NAME = (el) => `(() => { const e = ${el}; return e ? (e.getAttribute('aria-label') ?? e.textContent.trim()) : null; })()`;

test('C1 every bar, peek header, viewer, Inbox card and ⋯ menu has a Copy link', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async () => {
  const { ids } = fx;
  const p = await tabAt(fx, '#overview', { lib: true });
  // kit-1773: in the tree a frame the page's policy refuses fails the case (kit-986). The Library refuses one by design, the
  // live preview's thumbnail, framed at the preview's own port (kit-1007): that one, by its exact origin, is spared
  const thumb = `http://127.0.0.1:${fx.previews.find((x) => x.name === ids.preview).port}`;
  p.spare((v) => v.directive === 'frame-src' && v.blocked === thumb);
  // the page bar of every page: right after the title, named Copy link
  const pages = await p.in('SHELL_ROUTES.pages.slice()');
  assert.ok(pages.length >= 14, `the pages: ${pages}`);
  for (const page of pages) {
    await p.in(`(location.hash = ${J(`#${page}`)}, true)`);
    await p.soon(`pageHeadNow().page === ${J(page)} && !${PEEK_OPEN}`, `on ${page}`);
    const bar = await p.in(`(() => { const t = document.getElementById('page-title'), b = t.nextElementSibling; return b && b.matches('[data-copy-link]') ? { name: b.getAttribute('aria-label') } : null; })()`);
    assert.ok(bar, `the page bar has a Copy link (on ${page}, right after #page-title)`);
    assert.equal(bar.name, 'Copy link', `${page}: the page bar's button is named Copy link`);
  }
  // every peek kind but the viewer's two: the peek header's, before ×
  const peeks = await p.in('SHELL_ROUTES.peeks.slice()');
  assert.equal(peeks.length, 27, 'the 27 peek kinds');
  const own = { ticket: ids.ticket, goal: ids.goal, feature: ids.feature, story: ids.story, release: ids.release, lesson: ids.k, thread: ids.S, q: ids.q1 };
  for (const kind of peeks.filter((k) => k !== 'artifact' && k !== 'preview')) {
    const pv = kind === 'file' ? `file?path=${enc(ids.file)}` : `${kind}/${own[kind] ?? 'zz-none'}`;
    await p.in("(location.hash = '#overview', true)");
    await p.soon(`!${PEEK_OPEN} && location.hash === '#overview'`, `${kind}: no peek open`);
    await p.in(`(location.hash = ${J(`#overview?p=${enc(pv)}`)}, true)`);
    await p.soon(PEEK_OPEN, `${kind}: the peek of ${pv} open`);
    const head = await p.in(`(() => { const c = document.getElementById('drawer-close'), b = c.previousElementSibling; return b && b.matches('#drawer .drawer-head .end [data-copy-link]') ? { name: b.getAttribute('aria-label'), shown: b.getClientRects().length > 0 } : null; })()`);
    assert.ok(head, `the peek header has a Copy link (${kind}: ${pv}, before #drawer-close)`);
    assert.deepEqual(head, { name: 'Copy link', shown: true }, `${kind}: the peek header's button, named Copy link and shown`);
  }
  // the viewers: an artifact's and a preview's, right after #av-tab, shown
  for (const head of [`#progress?p=${enc(`artifact/main/${ids.artifact}`)}`, `#library?p=${enc(`preview/${ids.preview}`)}`]) {
    await p.in("(location.hash = '#overview', true)");
    await p.soon(`document.getElementById('artifact-view').hidden && location.hash === '#overview'`, `${head}: no viewer open`);
    await p.in(`(location.hash = ${J(head)}, true)`);
    await p.soon(VIEWING, `${head}: the viewer open`);
    const v = await p.in(`(() => { const b = document.getElementById('av-tab').nextElementSibling; return b && b.matches('.av-bar [data-copy-link]') ? { name: b.getAttribute('aria-label'), shown: !b.hidden && b.getClientRects().length > 0 } : null; })()`);
    assert.ok(v, `the viewer bar has a Copy link (${head}, right after #av-tab)`);
    assert.deepEqual(v, { name: 'Copy link', shown: true }, `${head}: the viewer's button, named Copy link and shown`);
  }
  // every Copy ID on Overview, Board, Progress, Goals and Library has a Copy link right after it, in its menu
  const COPY_IDS = (scope) => `[...document.querySelectorAll(${J(`${scope} button[data-copy]`)})].filter((b) => b.textContent.trim() === 'Copy ID').map((b) => ({ id: b.dataset.copy, pop: b.parentElement.matches('.pop'), next: !!b.nextElementSibling?.matches('[data-copy-link]'), name: b.nextElementSibling?.matches('[data-copy-link]') ? b.nextElementSibling.textContent.trim() : null }))`;
  let seen = 0;
  for (const page of ['overview', 'board', 'progress', 'goals', 'library']) {
    await p.in("(location.hash = '#overview', true)");
    await p.in(`(location.hash = ${J(`#${page}`)}, true)`);
    await p.soon(`pageHeadNow().page === ${J(page)} && !${PEEK_OPEN}`, `on ${page}`);
    const all = await p.in(COPY_IDS(`main > section[data-page="${page}"]`));
    seen += all.length;
    for (const x of all) assert.deepEqual(x, { id: x.id, pop: true, next: true, name: 'Copy link' }, `${page}: the Copy ID of ${x.id} has a Copy link right after it in its menu`);
  }
  assert.ok(seen > 0, 'Copy ID buttons were seen on the pages');
  // each Inbox card, opened from its feed row: exactly one Copy link of its own (an open question's view holds its
  // thread's card, whose buttons are the thread's, not the card's), the first three in their menu
  const CARD = (el) => `document.getElementById(${J(el)})`;
  const COUNT = (el) => `[...${CARD(el)}.querySelectorAll('[data-copy-link]')].filter((b) => !b.closest('#tl-card'))`;
  for (const [filter, el, inMenu] of [['inbox', cid(ids.q1), true], ['inbox', cid(ids.r), true], ['inbox', cid(ids.k), true], ['resolved', `a-${ids.answered}`, false]]) {
    await p.in(`(location.hash = ${J(`#overview?th=${filter}`)}, true)`);
    await p.soon(`TH.th === ${J(filter)} && FEED.open === null && !!document.querySelector(${J(`#tl-list [data-feed-el="${el}"]`)})`, `${el}: its row in the ${filter} list`);
    await p.in(`(document.querySelector(${J(`#tl-list [data-feed-el="${el}"]`)}).click(), true)`);
    await p.soon(`FEED.open === ${J(el)} && ${SHOWN(CARD(el))}`, `${el}: its card open`);
    const got = await p.in(`(() => { const bs = ${COUNT(el)}; return { n: bs.length, menu: bs.every((b) => b.parentElement.matches('details.menu > .pop')), ids: ${COPY_IDS(`[id="${el}"]`)} }; })()`);
    assert.equal(got.n, 1, `${el}: the card has exactly one Copy link`);
    if (inMenu) assert.equal(got.menu, true, `${el}: its Copy link is in its ⋯ menu`);
    for (const x of got.ids) assert.deepEqual(x, { id: x.id, pop: true, next: true, name: 'Copy link' }, `${el}: its Copy ID has a Copy link right after it`);
    await p.in("(document.querySelector('#th-pane [data-tl-back]')?.click(), true)");
    await p.soon('FEED.open === null', `${el}: closed`);
  }
});

test('C10 a press says Copied, or Select and copy when the clipboard refuses; the icon button says it in its name', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async () => {
  const { ids } = fx;
  const p = await tabAt(fx, `#board?goal=${ids.goal}`);
  await p.soon(`!${PEEK_OPEN} && !!${ticketMenu(ids.ticket)} && !!${ticketMenu(ids.ticket2)}`, 'the two tickets\' cards on Board');
  // a menu's text button
  await openMenu(p, ticketMenu(ids.ticket), 'press', `${ids.ticket}'s menu`);
  const one = menuLink(ticketMenu(ids.ticket));
  await press(p, one, `[data-copy-link] in ${ids.ticket}'s menu`);
  await p.soon(`(${one.js})?.textContent.trim() === 'Copied'`, 'the menu\'s Copy link reads Copied');
  assert.equal(await p.in('(window.__copied || []).length'), 1, 'one copy');
  // the clipboard refuses: another menu's press reads Select and copy
  await p.in('(window.__refuse = true)');
  await p.in("(document.querySelectorAll('details.menu[open]').forEach((d) => { d.open = false; }), true)");
  await openMenu(p, ticketMenu(ids.ticket2), 'press', `${ids.ticket2}'s menu`);
  const two = menuLink(ticketMenu(ids.ticket2));
  await press(p, two, `[data-copy-link] in ${ids.ticket2}'s menu`);
  await p.soon(`(${two.js})?.textContent.trim() === 'Select and copy'`, 'refused: the menu\'s Copy link reads Select and copy');
  // the page bar's icon button: its accessible name says Copied right after a press
  await p.in('(window.__refuse = false)');
  await p.in("(document.querySelectorAll('details.menu[open]').forEach((d) => { d.open = false; }), true)");
  const bar = '.pagebar [data-copy-link]';
  await press(p, bar, `${bar}`);
  await p.soon(`${$q(bar)}.getAttribute('aria-label') === 'Copied'`, 'the page bar\'s button is named Copied');
  assert.equal(await p.in('(window.__copied || []).length'), 2, 'the page bar\'s press copied');
  // refused: the icon button's name says Select and copy (its Copied first back to Copy link, so the 2 s reset can't land
  // on the refusal)
  await p.soon(`${$q(bar)}.getAttribute('aria-label') === 'Copy link'`, 'the page bar\'s button named Copy link again');
  await p.in('(window.__refuse = true)');
  await press(p, bar, `${bar}`);
  await p.soon(`${$q(bar)}.getAttribute('aria-label') === 'Select and copy'`, 'refused: the page bar\'s button is named Select and copy');
  assert.equal(await p.in('(window.__copied || []).length'), 2, 'the refused press copied nothing');
});

test('C11 the viewer bar keeps one row, its Copy link and × on screen, at 1440x900, 720x800 and 390x844', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 150000 }, async () => {
  const { ids } = fx;
  for (const [width, height] of [[1440, 900], [720, 800], [390, 844]]) {
    const p = await tabAt(fx, `#progress?p=${enc(`artifact/main/${ids.artifact}`)}`, { width, height });
    await p.soon(VIEWING, `${width}x${height}: the viewer open`);
    const m = await p.in(`(() => { const hit = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const at = document.elementFromPoint(x, y); return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, found: !!at && (at === e || e.contains(at)) }; };
      return { bar: document.querySelector('.av-bar').getBoundingClientRect().height, link: hit(document.querySelector('.av-bar [data-copy-link]')), close: hit(document.getElementById('av-close')) }; })()`);
    assert.ok(m.link, `${width}x${height}: no [data-copy-link] in the viewer bar`);
    assert.equal(m.bar, 41, `${width}x${height}: .av-bar is 41 px tall (one row)`);
    assert.deepEqual(m.link, { inside: true, found: true }, `${width}x${height}: the Copy link is inside the viewport and found at its centre`);
    assert.deepEqual(m.close, { inside: true, found: true }, `${width}x${height}: #av-close is inside the viewport and found at its centre`);
    await closeTabs(fx);
  }
});
