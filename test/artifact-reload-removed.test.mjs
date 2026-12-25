// A page of the artifact that the change removed (kit-755). Headless Chrome against a real dashboard,
// as artifact-live-reload.test.mjs, whose helpers it shares (lib/artifact-live.mjs); a draft's
// fingerprint route is faked in the page. Skipped where Chrome can't be driven.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-reload-removed.test.mjs (R1, R2, R3, R7, R8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, SLUG, WT, sleep, soonIn } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-reload-removed.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// A page of the artifact that the change removed (kit-755): a reload by itself (main's, kit-753, and a
// draft's, kit-142) on a page the server no longer has would show its plain 404, which has no lens, so
// every later reload stayed on it. It goes to the page the artifact was opened at instead, with its
// anchor; a page that is still there keeps the owner's place. The pages are `placed`'s: each version
// titles its pages with its name, so a reload is told from the page it lands on.
test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 1 of 8: R1)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { follow, VIEW, open, changeAndSee, onMain, MAIN } = await WORLD(t);
  await t.test('R1: a viewer tab on main, on page2.html when main removes it: reloaded to the page it opened, not a 404', async () => {
    await open(VIEW, 'main', 'r0');
    await follow(20, `TS.path === 'page2.html'`);
    await changeAndSee(onMain('r1', ['page2.html']), 'r1', 'r1', MAIN);
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 2 of 8: R2)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { landed, follow, VIEW, open, changeAndSee, onMain, MAIN } = await WORLD(t);
  await t.test('R2: a viewer tab on main opened at #section, on page2.html when main removes it: reloaded to #section', async () => {
    landed('r2');
    await open(`${VIEW}#section`, 'main', 'r2#section');
    await follow(20, `TS.path === 'page2.html'`);
    await changeAndSee(onMain('r3', ['page2.html']), 'r3', 'r3#section', `${MAIN}#section`);
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 3 of 8: R3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { draft, put, p, follow, VIEW, open, changeAndSee } = await WORLD(t);
  await t.test('R3: a viewer tab on a draft, on page2.html when the draft removes it: reloaded to the page it opened, not a 404', async () => {
    await open(`${VIEW}?at=${WT}`, WT, 'd0');
    await follow(20, `TS.path === 'page2.html'`);
    const edit = async () => { put(draft, 'd1', ['page2.html']); return p.ev(`(window.__fake.fp = ${J('f'.repeat(64))}, Date.now())`); };
    await changeAndSee(edit, 'd1', 'd1', `/artifact/wt/${WT}/${SLUG}/`);
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 7 of 8: R7)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { draft, put, p, soon, follow, VIEW, src, open, draftFp, DRAFT } = await WORLD(t);
  await t.test('R7: a draft, two reloads asking at once: the later one wins, even when the earlier one\'s answer comes first (final-1 F1)', async () => {
    put(draft, 'd2');
    await open(`${VIEW}?at=${WT}`, WT, 'd2');
    await follow(20, `TS.path === 'page2.html'`);
    // the first reload's ask is held, then answers 200 (page2.html there); the second's is held, then
    // answers 404 (removed since): the second chose from the newer state, so its fallback is what loads
    await p.ev(`(window.__artStatus[${J(`${DRAFT}page2.html`)}] = [{ status: 200, hold: 'a' }, { status: 404, hold: 'b' }], true)`);
    const t0 = await draftFp('1'.repeat(64));
    await soon(`__artAsks.length === 1`, 'the first reload asking');
    await draftFp('2'.repeat(64));
    await soon(`__artAsks.length === 2`, 'the second reload asking');
    await p.ev(`(__artRelease.a(), true)`);
    // long enough for the first to load page2.html, were it let through
    await sleep(1500);
    await p.ev(`(__artRelease.b(), true)`);
    const got = await soonIn(p, 10000)(`__titles.find((x) => x.t > ${t0})`, 'a reload');
    assert.equal(got.title, 'd2', 'the later reload\'s page: the opened one');
    assert.equal(await src(), DRAFT, "the frame's src");
    await sleep(1500);
    assert.deepEqual(await p.ev(`__titles.filter((x) => x.t > ${t0}).map((x) => x.title)`), ['d2'], 'one reload, no later one');
  });
});

test('reload removed page: a viewer whose page the change removed reloads to the page the artifact was opened at, with its anchor (part 8 of 8: R8)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { draft, put, p, follow, VIEW, open, changeAndSee, draftFp, DRAFT } = await WORLD(t);
  await t.test("R8: a draft, its ask failing (a network error): the owner's place kept (final-1 F2)", async () => {
    put(draft, 'd3');
    await open(`${VIEW}?at=${WT}`, WT, 'd3');
    await follow(20, `TS.path === 'page2.html'`);
    await p.ev(`(window.__artStatus[${J(`${DRAFT}page2.html`)}] = 0, true)`);
    await changeAndSee(() => draftFp('3'.repeat(64)), 'd3', 'd3-page2', `${DRAFT}page2.html`);
    assert.deepEqual(await p.ev('__artAsks'), [`${DRAFT}page2.html`], 'the reload asked for page2.html and its ask failed');
  });
});
