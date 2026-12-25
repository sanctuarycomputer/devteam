// kit-1437: an Inbox card's ⋯ menu left open when its card closes (Back, another card, another filter) is closed with
// it, so the card opens again with its menu shut and a first press on ⋯ opens it, in a question's chat view too
// (feedDraw). Before, the hidden card kept its menu open until the next data read rebuilt the cards, and that press
// closed it. Headless Chrome on the Inbox panel's fixture (test/lib/dashboard-inbox-panel-fixture.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { AT_REST, CARD_SHOWN, FRAMES, TAB, open } from './lib/dashboard-inbox-panel-fixture.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const J = JSON.stringify;

test('an Inbox card\'s ⋯ menu closes with its card: a first press opens it again, in a question\'s chat view too', { skip: SKIP, timeout: 300000 }, async (t) => {
  const { p, soon, fx } = await open(t, '#overview?th=inbox');
  const { Q } = fx, q1 = fx.q.q1;
  const el = `q-${q1}`;
  // q1's own ⋯ (its card head's, not one in the thread's card its view holds)
  const MENU = `document.querySelector(${J(`#${el} details.menu:not(#tl-card *)`)})`;
  const SUMMARY = `#${el} details.menu:not(#tl-card *) > summary`;
  const ROW = `#tl-list [data-feed-el="${el}"]`;
  const CHAT = `(TL.open === ${J(Q)} && !!document.getElementById('tl-card')?.closest(${J(`#${el} > .qv-chat-slot`)}) && document.getElementById(${J(el)}).classList.contains('qv-chatting'))`;
  await soon(`${AT_REST} && ${TAB('inbox')}?.getAttribute('aria-selected') === 'true'`, 'the panel on its Inbox');
  // Every read of /api/data held from here: a data read draws the cards again (inboxFill), which shuts every menu and
  // would hide the fault (the fixture polls every 300 ms). The panel's own draws (thDraw, feedDraw) still run.
  await p.ev(`(() => { const f = window.fetch, h = window.__held = { n: 0 }; window.fetch = (u, o) => String(u && u.url ? u.url : u).startsWith('/api/data') ? (h.n++, new Promise(() => {})) : f(u, o); return true; })()`);
  await soon('window.__held.n > 0', 'a data read held');
  // A CDP press on q1's ⋯, scrolled to the panel's top (lower down, the view's pinned answer bar lies over it): it fails
  // unless the ⋯ is what lies at the point pressed.
  const pressMenu = async () => {
    const at = await p.ev(`(() => { const s = document.querySelector(${J(SUMMARY)}); if (!s) return null; s.scrollIntoView({ block: 'start', behavior: 'instant' }); const r = s.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, e = document.elementFromPoint(x, y); return { x, y, hit: !!e && s.contains(e) }; })()`);
    assert.ok(at?.hit, `q1's ⋯ is what lies at its middle (${J(at)})`);
    await p.clickAt(at.x, at.y);
    await p.ev(FRAMES);
  };
  const openFromRow = async () => {
    await soon(`!document.getElementById('tl-list').hidden && !!document.querySelector(${J(ROW)})`, 'q1\'s row in the feed');
    await p.click(ROW);
    await soon(CARD_SHOWN(el), 'q1\'s card shown');
  };
  await openFromRow();

  await t.test('C3 the open card\'s menu opens on a press and stays open through the panel\'s draws', async () => {
    await pressMenu();
    assert.equal(await p.ev(`${MENU}.open`), true, 'q1\'s menu open after a press');
    await p.ev('(thDraw(), feedDraw(), true)');
    await p.ev(FRAMES);
    assert.equal(await p.ev(`${MENU}.open`), true, 'q1\'s menu still open after thDraw and feedDraw');
  });

  // q1's menu open (from C3; opened here where C3 failed), then Back: the card hidden with its menu as it was. Then its
  // chat view: the row again, then Ask about this (q1 has its thread Q: t beside i)
  if (!await p.ev(`${MENU}.open`)) await pressMenu();
  await soon(`${MENU}.open === true`, 'q1\'s menu open before Back');
  await p.click('#th-pane [data-tl-back]');
  await soon(`FEED.open === null && document.getElementById(${J(el)}).hidden`, 'Back: q1\'s card hidden');
  await openFromRow();
  await p.click(`#${el} > .qv-bar [data-qv-ask]`);
  await soon(CHAT, 'q1\'s chat view, its thread Q in it');

  await t.test('C1 the cause: the card comes back with its ⋯ menu shut (it was left open when the card closed)', async () => {
    assert.equal(await p.ev(`${MENU}.open`), false, 'q1\'s menu is shut when its chat view opens');
  });

  await t.test('C2 one press on the card\'s ⋯ in a question\'s chat view opens its menu', async () => {
    await pressMenu();
    assert.equal(await p.ev(`${MENU}.open`), true, 'q1\'s menu open after one press in its chat view');
    assert.equal(await p.ev(CHAT), true, 'still q1\'s chat view');
  });

});
