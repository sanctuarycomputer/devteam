// A page of the artifact that the change removed (kit-755). Headless Chrome against a real dashboard,
// as artifact-live-reload.test.mjs, whose helpers it shares (lib/artifact-live.mjs); a draft's
// fingerprint route is faked in the page. Skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-reload-removed.test.mjs (R4, R5, R6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, sleep, soonIn } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-reload-removed.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// A page of the artifact that the change removed (kit-755): a reload by itself (main's, kit-753, and a
// draft's, kit-142) on a page the server no longer has would show its plain 404, which has no lens, so
// every later reload stayed on it. It goes to the page the artifact was opened at instead, with its
// anchor; a page that is still there keeps the owner's place. The pages are `placed`'s: each version
// titles its pages with its name, so a reload is told from the page it lands on.
test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 4 of 8: R4)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { landed, follow, VIEW, open, changeAndSee, onMain, MAIN } = await WORLD(t);
  await t.test("R4: a viewer tab on main, on page2.html when main changes and keeps it: the owner's place kept", async () => {
    landed('r4');
    await open(VIEW, 'main', 'r4');
    await follow(20, `TS.path === 'page2.html'`);
    await changeAndSee(onMain('r5'), 'r5', 'r5-page2', `${MAIN}page2.html`);
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 5 of 8: R5)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, follow, VIEW, open, changeAndSee, onMain, MAIN } = await WORLD(t);
  await t.test("R5: a viewer tab on main, on page2.html, whose ask answers 503 (not a 404): the owner's place kept", async () => {
    await open(VIEW, 'main', 'r5');
    await follow(20, `TS.path === 'page2.html'`);
    await p.ev(`(window.__artStatus[${J(`${MAIN}page2.html`)}] = 503, true)`);
    await changeAndSee(onMain('r6'), 'r6', 'r6-page2', `${MAIN}page2.html`);
    assert.deepEqual(await p.ev('__artAsks'), [`${MAIN}page2.html`], 'the reload asked for page2.html and got the 503');
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 6 of 8: R6)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open } = await WORLD(t);
  await t.test('R6: main, a frame loaded before any fingerprint was known (TS.fp null): the first one seen only taken, no reload', async () => {
    await open(VIEW, 'main', 'r6');
    const t0 = await p.ev(`(document.getElementById('av-frame').__before = 1, TS.fp = null, Date.now())`);
    // the viewer tab's next /api/view check (every 10 s) gives the fingerprint again
    await soonIn(p, 30000)('!!TS.fp', 'the fingerprint taken again');
    await sleep(3000);
    assert.deepEqual(await p.ev(`__titles.filter((x) => x.t > ${t0}).map((x) => x.title)`), [], 'no reload');
    assert.equal(await p.ev(`document.getElementById('av-frame').__before`), 1, 'the same frame');
  });
});
