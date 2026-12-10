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
// kit-1206: split from test/artifact-live-reload.test.mjs (C2, C3, C3b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { SLUG, WT, sleep, soonIn } from './lib/artifact-live.mjs';
import { world } from './lib/kit-1206-artifact-live-reload.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('a viewer on a draft reloads by itself when its fingerprint changes (part 3 of 9: C2)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, VIEW, open, asks } = await WORLD(t);
  await t.test('C2: hidden, no ask; visible again, an ask at once', async () => {
    await open(`${VIEW}?at=${WT}`, WT);
    await soon('__fpAsks.length >= 2', 'two asks');
    await p.ev(`(window.__hidden = true, document.dispatchEvent(new Event('visibilitychange')), true)`);
    // an ask already in flight when it hid may land; none starts after
    await sleep(300);
    const n = await asks();
    await sleep(6000);
    assert.equal(await asks(), n, 'no /api/artifact-fp ask while hidden');
    assert.equal(await p.ev('__fpAsks.some((x) => x.hidden)'), false, 'none made while the page read as hidden');
    // shown again midway between two of the 2 s ticks (their phase is the last ask's): only an ask on
    // visibilitychange comes within 400 ms
    const last = await p.ev('__fpAsks[__fpAsks.length - 1].t');
    const now = await p.ev('Date.now()');
    const at = last + Math.ceil((now - last + 200) / 2000) * 2000 + 1000;
    await sleep(at - now);
    // the time taken before the event: the page's ask is logged while the event is dispatched
    const t0 = await p.ev(`(() => { const t = Date.now(); window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); return t; })()`);
    await sleep(400);
    const first = await p.ev(`__fpAsks.find((x) => x.t >= ${t0})?.t ?? null`);
    assert.ok(first !== null && first - t0 <= 400, `an ask at once when shown again (${first === null ? 'none' : `${first - t0} ms`} after, the tick ~1000 ms away)`);
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 4 of 9: C3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, VIEW, open, asks } = await WORLD(t);
  await t.test("C3: a viewer tab: a 404 says the draft was landed or removed, links main's (shown in place), and stops asking", async () => {
    await open(`${VIEW}?at=${WT}`, WT, 'v1');
    await soon('__fpAsks.length >= 1', 'the first ask');
    await p.ev('(window.__fake.status = 404, true)');
    const note = await soonIn(p, 5000)(`(() => { const n = document.getElementById('av-note'); return !n.hidden && n.textContent.includes('This draft was landed or removed') && { text: n.textContent, href: n.querySelector('a')?.getAttribute('href') ?? null }; })()`, 'the note');
    assert.equal(note.href, `/view/artifact/${SLUG}`, "the note's link is main's version");
    const n = await asks();
    await sleep(6000);
    assert.equal(await asks(), n, 'no ask after the 404');
    const href = await p.ev('location.href');
    await p.click('#av-note a');
    await soon(`TS.at === 'main' && document.getElementById('av-frame').getAttribute('src') === '/artifact/main/${SLUG}/' && __titles.some((x) => x.title === 'main')`, "main's version on the stage");
    assert.equal(await p.ev('location.href'), href, 'shown in place: the address unchanged');
  });
});

test('a viewer on a draft reloads by itself when its fingerprint changes (part 5 of 9: C3b)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 900000 }, async (t) => {
  const { p, soon, DRAFT_HEAD, openOverLibrary, asks } = await WORLD(t);
  await t.test("C3: the dashboard: a 404 says so, links main's (shown in place), stops asking; × still closes to the page under", async () => {
    await openOverLibrary();
    await soon('__fpAsks.length >= 1', 'the first ask');
    await p.ev('(window.__fake.status = 404, true)');
    const note = await soonIn(p, 5000)(`(() => { const n = document.getElementById('av-note'); return !n.hidden && n.textContent.includes('This draft was landed or removed') && { href: n.querySelector('a')?.getAttribute('href') ?? null }; })()`, 'the note');
    // the legacy head (kit-273): the note's link is main's old head; pressed, main is shown in place and the head is its p
    assert.equal(note.href, `#artifact/main/${SLUG}`, "the note's link is main's version");
    const n = await asks();
    await sleep(6000);
    assert.equal(await asks(), n, 'no ask after the 404');
    const h0 = await p.ev('history.length');
    await p.click('#av-note a');
    await soon(`TS.at === 'main' && __titles.some((x) => x.title === 'main')`, "main's version on the stage");
    assert.deepEqual(await p.ev('[location.hash, history.length]'), [`#library?p=${encodeURIComponent(`artifact/main/${SLUG}`)}`, h0], "shown in place: no route, no history entry; the head names main's version");
    await p.click('#av-close');
    await soon(`document.getElementById('artifact-view').hidden && location.hash === '#library'`, '× closes the viewer to #library');
  });
});
