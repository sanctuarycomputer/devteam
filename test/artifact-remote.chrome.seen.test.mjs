// The Library shows pushes from other machines (kit-750), in Chrome: split out of artifact-remote.test.mjs
// by kit-859, whose header says what is built. Skips where Chrome can't be driven, as the kit's other
// Chrome tests do.
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.chrome.test.mjs (M1b (hidden, then seen), S3)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, INT, within } from './lib/artifact-remote-fixture.mjs';
import { world } from './lib/kit-1206-artifact-remote.chrome.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 2 of 8: M1b (hidden, then seen))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { spy, B, W, p, soon, go } = await WORLD(t);
  // M1b: the dashboard on another page, no stage: no fetch; the Library hidden: none; the Library seen: one
  await go(`${B}/#overview`);
  await soon(30000, `typeof PAGE_NOW === 'string' && PAGE_NOW !== 'library' && typeof DATA === 'object' && !!DATA`, 'M1b: the dashboard drawn');
  await p.ev('(window.__hidden = true, location.hash = "#library", true)');
  await soon(10000, `PAGE_NOW === 'library'`, 'M1b: on the Library, hidden');
  await sleep(INT * 3 + W);
  assert.deepEqual(spy.fetches(), [], 'M1b: no fetch from a hidden Library');
  await p.ev('(window.__hidden = false, document.dispatchEvent(new Event("visibilitychange")), true)');
  await within(INT + 11000, async () => spy.fetches().length > 0, 'M1b: a fetch once the Library is seen');
});

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 8 of 8: S3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { spy, L, soon } = await WORLD(t);
  // S3: a failing fetch puts the stale sentence at the Library's top, without git's words, and a good one takes it away
  spy.hang(true);
  const said = await soon(L + 10000, `(() => { const e = document.getElementById('lib-top'); return !e.hidden && /may be out of date/.test(e.textContent) && /couldn't reach/.test(e.textContent) && e.textContent; })()`, 'S3: stale said in the Library');
  assert.doesNotMatch(said, /fatal|error:|refs\/|\.git\b/i, "S3: git's own words are not in the sentence");
  spy.hang(false);
  await soon(8000 + L + 10000, `!/may be out of date/.test(document.getElementById('lib-top').textContent)`, 'S3: stale gone after a good fetch');
});
