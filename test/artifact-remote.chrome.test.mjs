// The Library shows pushes from other machines (kit-750), in Chrome: split out of artifact-remote.test.mjs
// by kit-859, whose header says what is built. Skips where Chrome can't be driven, as the kit's other
// Chrome tests do.
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.chrome.test.mjs (M1b (another page), M4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, INT, art } from './lib/artifact-remote-fixture.mjs';
import { world } from './lib/kit-1206-artifact-remote.chrome.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 1 of 8: M1b (another page))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { spy, B, W, soon, go } = await WORLD(t);
  // M1b: the dashboard on another page, no stage: no fetch; the Library hidden: none; the Library seen: one
  await go(`${B}/#overview`);
  await soon(30000, `typeof PAGE_NOW === 'string' && PAGE_NOW !== 'library' && typeof DATA === 'object' && !!DATA`, 'M1b: the dashboard drawn');
  await sleep(INT * 3 + W);
  assert.deepEqual(spy.fetches(), [], 'M1b: no fetch from a page that is not the Library and shows no stage');
});

test('artifact remote main: in Chrome, the page asks only from the Library or a stage, a viewer reloads to a push, and the Library shows cards, drafts and stale (part 6 of 8: M4)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { other, B, V, soon, go } = await WORLD(t);
  // M4: a viewer on main, a push of v2 to origin's main, the frame on v2 with no click
  await go(`${B}/view/artifact/remote-main`);
  await soon(30000, `window.__titles.includes('v1')`, 'M4: v1 framed');
  other.push('main', 'remote-main', art('v2'));
  await soon(V, `window.__titles.includes('v2')`, 'M4: the viewer reloaded to v2 by itself');
});
