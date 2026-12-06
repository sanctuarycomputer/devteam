// The Library shows pushes from other machines (kit-750), in Chrome: split out of artifact-remote.test.mjs
// by kit-859, whose header says what is built. Skips where Chrome can't be driven, as the kit's other
// Chrome tests do.
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.chrome.test.mjs (M5 D7, D9 D7, D11, D6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { canDrive } from './lib/chrome.mjs';
import { ARTS, INT, art, within } from './lib/artifact-remote-fixture.mjs';
import { world } from './lib/kit-1206-artifact-remote.chrome.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, { env: { DEVTEAM_DATA_REUSE_MS: '3000' } }); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 3 of 8: M5 D7)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { spy, other, B, P, p, soon, go } = await WORLD(t);
  // M1b: the dashboard on another page, no stage: no fetch; the Library hidden: none; the Library seen: one
  await go(`${B}/#overview`);
  await soon(30000, `typeof PAGE_NOW === 'string' && PAGE_NOW !== 'library' && typeof DATA === 'object' && !!DATA`, 'M1b: the dashboard drawn');
  await p.ev('(window.__hidden = true, location.hash = "#library", true)');
  await soon(10000, `PAGE_NOW === 'library'`, 'M1b: on the Library, hidden');
  await p.ev('(window.__hidden = false, document.dispatchEvent(new Event("visibilitychange")), true)');
  await within(INT + 11000, async () => spy.fetches().length > 0, 'M1b: a fetch once the Library is seen');
  // M5 + D7: the Library, a new landed card and a draft from another machine, without a reload of the page
  await p.ev('(window.__loaded = true)');
  other.push('main', 'new-card', art('New card'));
  other.push('ticket/far-02', 'far-card', art('Far card'));
  await soon(P, `!!document.querySelector('[data-lib-id="artifact:new-card"]')`, 'M5: the pushed card');
  const card = await soon(P, `(() => { const c = document.querySelector('[data-lib-id="artifact:far-card"]'); return c && c.textContent; })()`, 'D7: the draft card');
  assert.match(card, /from another machine/, 'D7: says it is from another machine');
  assert.match(card, /ticket\/far-02/, 'D7: names its branch');
  assert.equal(await p.ev('window.__loaded === true'), true, 'M5: no reload of the page');
});

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 4 of 8: D9 D7)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon } = await WORLD(t);
  // D9: the card opens the newer branch's copy
  const href = await p.ev(`(() => { const a = document.querySelector('[data-lib-id="artifact:two-mock"] a.lib-title'); return a && (a.getAttribute('href') || ''); })()`);
  assert.match(decodeURIComponent(href ?? ''), /two-b/, `D9: the card opens two-b's draft (${href})`);
  // D7: opened, it frames the branch's route
  await p.ev(`(document.querySelector('[data-lib-id="artifact:far-card"] a.lib-title').click(), true)`);
  await soon(30000, `document.getElementById('av-frame')?.getAttribute('src')?.startsWith('/artifact/origin/ticket%2Ffar-02/far-card/') && window.__titles.includes('Far card')`, 'D7: framed from the branch');
});

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 5 of 8: D11)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { other, B, soon, go } = await WORLD(t);
  // D11: a viewer on the remote draft reloads by itself after a push changes it
  await go(`${B}/view/artifact/far-card?at=${encodeURIComponent('origin:ticket/far-02')}`);
  await soon(30000, `window.__titles.includes('Far card')`, 'D11: the remote draft framed');
  other.push('ticket/far-02', 'far-card', art('Far card 2'));
  await soon(INT + 2000 + 5000 + 5000, `window.__titles.includes('Far card 2')`, 'D11: the viewer reloaded to the new push by itself');
});

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 7 of 8: D6)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { F, B, P, soon, go } = await WORLD(t);
  // D6: a local worktree draft of the same slug wins and says so
  await go(`${B}/#library`);
  for (const [rel, text] of Object.entries(art('Local far'))) write(path.join(F.old, '.worktrees/far-02', ARTS, 'far-card', rel), text);
  await soon(P, `(() => { const c = document.querySelector('[data-lib-id="artifact:far-card"]'); return c && /Also pushed from another machine on ticket\\/far-02/.test(c.textContent); })()`, 'D6: the local card says so');
});
