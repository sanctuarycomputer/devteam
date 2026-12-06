// kit-145: what a framed page can't do in the viewer: make a press of the owner's count that they didn't aim (spec, amendment 2).
// The page's own messages, real mouse, touch and keys, in headless Chrome, on the setup of fixtures/artifact-notes-viewer.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1206: split from test/artifact-notes-press.test.mjs (A24 (moves), A24 (swap), A24 (double), A24 (closed))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { AT, SHOT, ROW, withFrame, V_C11 } from './fixtures/artifact-notes-viewer/kit.mjs';
import { world } from './lib/kit-1206-artifact-notes-press.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 1 of 16: A24 (moves))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, at, press, settled, spot, SETTLE, acts, heldShown, byArrow, counts } = await WORLD(t);
  await sub('A24: a page that moves Resolve under the pointer gets no press', async () => {
    const V = await byArrow();
    const was = await V.p.ev(SETTLE('#tl-card [data-tl-accept]'));
    await spot(V, N.trial, { x: 700, y: 420, w: 60, h: 20 });
    await V.soon(`${SETTLE('#tl-card [data-tl-accept]')} !== ${J(was)}`, 'setup: the card moved');
    await press(V, '#tl-card [data-tl-accept]');
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'a press on what just moved posts nothing');
    assert.ok(await V.settle(heldShown, 1000), 'the words say why');
    await V.rows({ [N.trial]: withFrame(ROW.C12(), '') });
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(await V.p.ev(heldShown), true, 'the words still there after a redraw');
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'settled: Resolve posts');
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [{ id: N.trial, at: AT }], 'the note as drawn');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 2 of 16: A24 (swap))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, ARMED, at, press, acts, byArrow } = await WORLD(t);
  await sub('A24: a move or a swap in the press itself, a press begun too soon, and a double click', async () => {
    const V = await byArrow();
    const posts = () => acts(V, 'thread-accept-addressed');
    // moved between the press and the release, by a listener that runs first
    await V.p.ev(`(document.getElementById('tl-card').style.marginLeft = '0px', window.__mv = (e) => { document.getElementById('tl-card').style.marginLeft = '3px'; }, window.addEventListener('mousedown', window.__mv, { capture: true, once: true }), true)`);
    await press(V, '#tl-card [data-tl-accept]');
    await V.p.ev(FRAMES);
    assert.deepEqual(await posts(), [], 'moved in the press: nothing');
    // begun before it settled, released after
    await V.p.ev(`(document.getElementById('tl-card').style.marginLeft = '0px', true)`);
    await V.p.ev(FRAMES);
    const { x, y } = await at(V, '#tl-card [data-tl-accept]');
    await V.p.move(x, y);
    await V.p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await new Promise((r) => setTimeout(r, ARMED + 300));
    await V.p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    await V.p.ev(FRAMES);
    assert.deepEqual(await posts(), [], 'begun before it settled: nothing');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 3 of 16: A24 (double))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, ARMED, at, press, settled, spot, SETTLE, acts, byArrow } = await WORLD(t);
  await sub('A24: a double click on the page that moves Resolve under its second press, and a thing drawn above it', async () => {
    const V = await byArrow();
    const R = '#tl-card .tl-addr [data-tl-accept]';
    const move = async (rect) => { const was = await V.p.ev(SETTLE(R)); await spot(V, N.trial, rect); await V.soon(`${SETTLE(R)} !== ${J(was)}`, 'setup: the card moved'); };
    await V.p.move(5, 5);
    await move({ x: 760, y: 420, w: 60, h: 20 });
    const p = await at(V, R);
    await move({ x: 40, y: 120, w: 220, h: 40 });
    await V.p.move(p.x, p.y);
    assert.ok(await V.p.ev(`document.elementFromPoint(${p.x}, ${p.y}) === tsFrame()`), 'setup: the page is there');
    await settled(V);
    const click = async (n) => { const b = { x: p.x, y: p.y, button: 'left', clickCount: n }; await V.p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...b, buttons: 1 }); await V.p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...b, buttons: 0 }); };
    await click(1);
    await move({ x: 760, y: 420, w: 60, h: 20 });
    assert.ok(await V.p.ev(`document.querySelector(${J(R)}).contains(document.elementFromPoint(${p.x}, ${p.y}))`), 'setup: Resolve is under the pointer');
    await click(2);
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'the second press of two: nothing');
    // something over it for its whole second, gone as the press comes
    await settled(V);
    await V.p.ev(`(() => { const r = document.querySelector(${J(R)}).getBoundingClientRect(), d = document.createElement('div'); d.id = 'zz-over'; d.style.cssText = 'position:fixed;z-index:999;background:red;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; document.body.append(d); return true; })()`);
    await V.soon(`document.querySelector(${J(R)}).classList.contains('waiting')`, 'setup: under it, it waits');
    await new Promise((r) => setTimeout(r, ARMED));
    await V.p.ev(`(document.getElementById('zz-over').remove(), true)`);
    await press(V, R);
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'drawn above it until just now: nothing');
    // and a thing drawn above it in its card, pushing it down
    // (away from the edges: against the bottom the card is placed higher as it grows, and Resolve never moves at all)
    await V.p.move(5, 5);
    await V.p.ev('(document.activeElement?.blur(), true)');
    await move({ x: 40, y: 120, w: 220, h: 40 });
    await settled(V);
    // (pushed as the press's own move arrives, so a slow box can't let the second go by in between)
    await V.p.ev(`(window.__under = null, window.addEventListener('mousemove', (e) => {
      document.querySelector('#tl-card .tl-addr .by').insertAdjacentHTML('afterend', '<div style="height:4px"></div>');
      window.__under = document.querySelector(${J(R)}).contains(document.elementFromPoint(e.clientX, e.clientY)); }, { capture: true, once: true }), true)`);
    await press(V, R);
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev('window.__under'), true, 'setup: pushed, and Resolve is still under the pointer');
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'pushed down just now: nothing');
    // crept, less than half a pixel a frame
    await settled(V);
    await V.p.ev(`(window.__cr = 0, window.__ct = true, (function creep() { if (!window.__ct) return; document.getElementById('tl-card').style.marginLeft = (window.__cr += 0.3) + 'px'; requestAnimationFrame(creep); })(), true)`);
    await V.soon('window.__cr > 5', 'setup: it crept, a little each frame');
    await new Promise((r) => setTimeout(r, ARMED + 300));
    await press(V, R);
    await V.p.ev(FRAMES);
    await V.p.ev('(window.__ct = false, true)');
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'crept there: nothing');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 4 of 16: A24 (closed))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, plant, openAt, tabOf, cardOf, holdPoll, ARMED, press, settled, forge, acts, counts } = await WORLD(t);
  await sub('A24: the picture closed by the page, stopped frames and a hidden tab leave Resolve unsettled', async () => {
    plant(N.trial, V_C11.shot.stamp);
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12({ shot: SHOT() }), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await holdPoll(V);
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, true)`);
    await settled(V);
    const posts = () => acts(V, 'thread-accept-addressed');
    const soonAfter = async (what) => { await press(V, '#tl-card [data-tl-accept]'); await V.p.ev(FRAMES); assert.deepEqual(await posts(), [], what); };
    await V.p.click('#tl-card .tl-shot');
    await V.soon(`!!document.getElementById('av-shot')`, 'setup: the picture up');
    await new Promise((r) => setTimeout(r, ARMED));
    await V.focusFrame();
    await forge(V, { type: 'key', key: 'Escape' });
    await V.soon(`!document.getElementById('av-shot')`, 'setup: the page closed the picture');
    await soonAfter('uncovered just now: nothing');
    await settled(V);
    // frames that stopped for 400 ms, as the sampler sees it
    await V.p.ev(`(avStep.press.last -= 400, true)`);
    await V.p.ev(`(avStep.sample(), true)`);
    await soonAfter('a gap in the frames: nothing');
    await settled(V);
    await V.p.ev(`(document.dispatchEvent(new Event('visibilitychange')), true)`);
    await soonAfter('the tab hidden or shown: nothing');
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'settled: Resolve posts');
  });
});
