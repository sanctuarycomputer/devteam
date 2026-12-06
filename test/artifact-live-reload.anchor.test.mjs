// The viewer reloads a draft by itself when its files change (kit-106): every 2 s while the page is seen,
// a viewer on a draft asks /api/artifact-fp, and on a new fingerprint loads its frame again in a fresh
// frame (no history entry: kit-141's close rule), at the anchor its address carried or the page the lens
// last named. A 404 says the draft was landed or removed, links main's version (shown in place) and stops
// the asking; main and a published tree are never asked about, and keep kit-206's outline on Reload, which
// a draft never shows. Headless Chrome against a real dashboard; the fingerprint route is faked in the
// page (a fetch wrapper), so the test says when the draft "changed" and how the route answers.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// Since kit-757 the draft test's later subtests (C9, C10, C6) are in artifact-live-reload.guards.test.mjs
// and main's place-keeping test in artifact-live-reload.main-place.test.mjs, each file with a stage of
// its own (lib/artifact-live.mjs's draftStage), so none nears CI's 300 s per-file watchdog.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1206: split from test/artifact-live-reload.test.mjs (C4, C5, C8, C11)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { J, SLUG, WT, sleep, soonIn, follower } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 6 of 9: C4)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { tree, VIEW, DASH_MAIN, open, asks } = await WORLD(t);
  await t.test('C4: a viewer on main or a tree makes no /api/artifact-fp ask', async () => {
    for (const [url, at] of [[VIEW, 'main'], [`${VIEW}?at=tree:${tree}`, `tree:${tree}`], [DASH_MAIN, 'main']]) {
      await open(url, at, 'main');
      await sleep(6000);
      assert.equal(await asks(), 0, `${url}: no ask`);
    }
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 7 of 9: C5)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open, titles, change, reloadedSince, NEW_FP } = await WORLD(t);
  await t.test("C5: a viewer tab's anchor is the frame's, and the reload keeps it", async () => {
    await open(`${VIEW}?at=${WT}#section`, WT);
    assert.match(await p.ev(`document.getElementById('av-frame').getAttribute('src')`), /#section$/, "the frame's src carries the anchor");
    assert.equal((await titles())[0], 'v1#section', 'the page loaded at the anchor');
    const t0 = await change(NEW_FP);
    const got = await reloadedSince(t0, 'a reload after fp changed');
    assert.equal(got.title, 'v1#section', 'reloaded at the anchor');    // a thread's hash (#talk/) or one over 200 characters is no anchor (the browser's hash never holds whitespace)
    for (const h of ['#talk/t-20261120-000000000-owner', `#${'a'.repeat(201)}`]) {
      await open(`${VIEW}?at=${WT}${h}`, WT);
      assert.equal(await p.ev(`document.getElementById('av-frame').getAttribute('src')`), `/artifact/wt/${WT}/${SLUG}/`, `${h.slice(0, 24)}: no anchor`);
    }
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 8 of 9: C8)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, VIEW, open, change, reloadedSince, NEW_FP } = await WORLD(t);
  await t.test('C8: a reload keeps the page the owner followed a link to', async (st) => {
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    // the lib's follower: the click sent again (up to 3 times) while the lens names nothing new (kit-758, kit-757 final-1 F1)
    await follower(p, st)(20, `__titles.some((x) => x.title === 'page2') && TS.path === 'page2.html'`);
    const t0 = await change(NEW_FP);
    const got = await reloadedSince(t0, 'a reload after fp changed');
    assert.equal(got.title, 'page2', 'reloaded on the second page');
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 9 of 9: C11)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { draft, p, soon, VIEW, open, change, NEW_FP } = await WORLD(t);
  await t.test('C11: a move the owner makes in the frame while the reload asks for its page wins', async (st) => {
    const P2 = `/artifact/wt/${WT}/${SLUG}/page2.html`;
    write(path.join(draft, 'page2.html'), '<!doctype html><html><head><title>page2</title></head><body style="margin:0"><a id="p3" href="page3.html" style="display:block;position:fixed;left:0;top:0;width:80px;height:40px;background:#ccc">page 3</a><a id="t2" href="#tab2" style="display:block;position:fixed;left:100px;top:0;width:80px;height:40px;background:#ccc">tab 2</a><p style="margin-top:60px">the second page</p><p id="tab2" style="margin-top:900px">tab 2</p></body></html>');
    write(path.join(draft, 'page3.html'), '<!doctype html><html><head><title>page3</title></head><body><p>the third page</p></body></html>');
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    const follow = follower(p, st);
    await follow(20, `__titles.some((x) => x.title === 'page2') && TS.path === 'page2.html'`);
    const src = () => p.ev(`document.getElementById('av-frame').getAttribute('src')`);
    // the reload's first ask for page2 held (one ask: any later one goes on), the owner's move, the ask let
    // go 300 ms after the move; the time the ask was let go, in the page's clock
    const held = async (fp, hold, move, lens, what) => {
      await p.ev(`(window.__artStatus[${J(P2)}] = [{ status: 200, hold: ${J(hold)} }], true)`);
      await change(fp);
      const t0 = await soon(`window.__artRelease?.[${J(hold)}] && Date.now()`, `${what}: the reload's ask for page2, held`);
      await follow(move, lens);
      const t1 = await p.ev(`Date.now()`);
      assert.ok(t1 - t0 <= 4000, `${what}: the move landed ${t1 - t0} ms into the hold (the reload gives its ask up at 5000)`);
      await sleep(300);
      return p.ev(`(window.__artRelease[${J(hold)}](), Date.now())`);
    };
    // (a) #tab2 in the same page: the change loads at #tab2, once
    const ta = await held(NEW_FP, 'h1', 120, `TS.path === 'page2.html' && TS.hash === '#tab2'`, 'a move to #tab2 in the same page');
    await soonIn(p, 10000)(`__titles.some((x) => x.t > ${ta}) && TS.ready && TS.path === 'page2.html'`, 'a move to #tab2: the change loaded after the ask was let go');
    await sleep(2000);
    assert.equal(await p.ev(`__titles.filter((x) => x.t > ${ta}).length`), 1, 'a move to #tab2: loaded once');
    assert.deepEqual(await p.ev('[TS.path, TS.hash]'), ['page2.html', '#tab2'], 'a move to #tab2: loaded at #tab2, where the owner moved');
    assert.equal(await src(), `/artifact/wt/${WT}/${SLUG}/page2.html#tab2`, "a move to #tab2: the fresh frame's src is the page at #tab2");
    assert.equal(await p.ev('TS.fp'), NEW_FP, 'a move to #tab2: the stage names the new fingerprint');
    // (b) a link to page3, a new load: the reload is dropped, page3 stays
    // the frame element marked: a fresh frame (avFreshFrame) is another element, without the mark
    await p.ev(`(document.getElementById('av-frame').__c11 = 1, true)`);
    const tb = await held('e'.repeat(64), 'h2', 20, `__titles.some((x) => x.title === 'page3') && TS.path === 'page3.html'`, 'a link to page3');
    await sleep(3000);
    assert.equal(await p.ev(`__titles.filter((x) => x.t > ${tb}).length`), 0, 'a link to page3: no page loaded after the ask was let go');
    assert.equal(await p.ev('TS.path'), 'page3.html', 'a link to page3: still on page3');
    assert.equal(await p.ev(`document.getElementById('av-frame').__c11 ?? 0`), 1, 'a link to page3: no fresh frame set (the frame the owner moved in)');
    assert.equal(await p.ev('TS.fp'), 'e'.repeat(64), 'a link to page3: the stage names the new fingerprint');
  });
});
