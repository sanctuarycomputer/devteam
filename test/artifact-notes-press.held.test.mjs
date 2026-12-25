// kit-145: what a framed page can't do in the viewer: make a press of the owner's count that they didn't aim (spec, amendment 2).
// The page's own messages, real mouse, touch and keys, in headless Chrome, on the setup of fixtures/artifact-notes-viewer.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1206: split from test/artifact-notes-press.test.mjs (A24b, A24b (send), A24c)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { ROW } from './fixtures/artifact-notes-viewer/kit.mjs';
import { world } from './lib/kit-1206-artifact-notes-press.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 10 of 16: A24b)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, ARMED, enter, byArrow, counts, DRAWN, BAR, NOT_DRAWN, FREE } = await WORLD(t);
  await sub('A24b: every decision press in the card and the bar is held until it has settled', async () => {
    const V = await byArrow();
    // kit-1609: the fixture draws the viewer's scrim with no blur (see NOBLUR there); without that, a busy runner spaces frames past the sampler's 250 ms
    assert.equal(await V.p.ev(`getComputedStyle(document.getElementById('scrim')).backdropFilter`), 'none', 'setup: the scrim draws no blur (kit-1609)');
    const all = (await V.p.ev('VIEW_WRITES')).split(', ');
    assert.deepEqual([...all].sort(), [...DRAWN, ...BAR, ...NOT_DRAWN, ...FREE].sort(), 'every entry of VIEW_WRITES is in one list here');
    // one of each, in the card and the bar, with the owner's handlers seen and not run
    await V.p.ev(`(() => {
      const tag = (s) => s[0] === '#' ? '' : s.replace(/^\\[|\\]$/g, '');
      const c = document.getElementById('tl-card'), w = document.createElement('div'); w.id = 'zz-w'; w.style.cssText = 'position:fixed;left:20px;top:90px;width:700px;z-index:99;background:#fff';
      for (const s of ${J(DRAWN)}) w.insertAdjacentHTML('beforeend', '<button style="width:80px;height:24px" class="zz" data-zz="' + tag(s) + '" ' + tag(s) + '="x">B</button>');
      w.insertAdjacentHTML('beforeend', '<button style="width:80px;height:24px" class="zz" data-zz="two" data-oa-know="l-1">Same</button><button style="width:80px;height:24px" class="zz" data-zz="two" data-oa-know="l-1">Same</button>');
      c.append(w);
      const b = document.createElement('div'); b.id = 'zz-b'; b.style.cssText = 'position:fixed;left:900px;top:600px;z-index:99;background:#fff';
      for (const s of ${J(BAR.slice(1))}) b.insertAdjacentHTML('beforeend', '<button style="width:80px;height:24px" class="zz" data-zz="' + tag(s) + '" ' + tag(s) + '="x">B</button>');
      document.querySelector('.av-bar').append(b);
      window.__zz = []; window.addEventListener('click', (e) => { const z = e.target.closest?.('.zz'); if (z) { window.__zz.push(z.dataset.zz); e.stopImmediatePropagation(); } }, true);
      return true;
    })()`);
    const spots = () => V.p.ev(`[...document.querySelectorAll('.zz')].map((e) => { const r = e.getBoundingClientRect(); return { n: e.dataset.zz, x: r.left + r.width / 2, y: r.top + r.height / 2 }; })`);
    const names = (await spots()).map((s) => s.n);
    // settled, then all moved, then each pressed at once
    await new Promise((r) => setTimeout(r, ARMED + 100));
    let left = 40;
    for (let i = 0; i < names.length; i++) {
      await V.p.ev(`(document.getElementById('zz-w').style.left = '${left}px', document.getElementById('zz-b').style.left = '${880 + left++}px', true)`);
      const s = (await spots())[i];
      await V.p.clickAt(s.x, s.y);
    }
    assert.deepEqual(await V.p.ev('window.__zz'), [], 'moved just now: none gets through');
    // (frames that stall on a busy box start a second again: each is pressed once it is live)
    for (const [i, x] of (await spots()).entries()) await counts(V, `.zz[data-zz="${x.n}"]`, `window.__zz.length > ${i}`, 'settled: each gets through', () => V.p.clickAt(x.x, x.y));
    assert.deepEqual(await V.p.ev('window.__zz'), names, 'settled: each gets through');
    // another lesson's button in the same place
    await V.p.ev(`(window.__zz = [], document.querySelectorAll('.zz[data-zz="two"]').forEach((e) => { e.dataset.oaKnow = 'l-2'; }), true)`);
    const two = (await spots()).find((s) => s.n === 'two');
    await V.p.clickAt(two.x, two.y);
    assert.deepEqual(await V.p.ev('window.__zz'), [], 'another lesson in its place: nothing');
    // a key isn't held
    await V.p.ev(`(document.getElementById('zz-w').style.left = '60px', document.querySelector('.zz[data-tl-reopen]').focus(), true)`);
    await enter(V);
    assert.deepEqual(await V.p.ev('window.__zz'), ['data-tl-reopen'], 'the keyboard at once');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 11 of 16: A24b (send))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, tabOf, cardOf, holdPoll, press, SETTLE, counts } = await WORLD(t);
  await sub('A24b: Send of plain words is not held; Send that reopens a resolved thread is', async () => {
    // at rest by the page's own frames, its crop drawn and, where the page watches its note, beside its pin: the framed
    // page's place and the crop come late, and a busy runner can draw nothing new for longer than two quick reads take (kit-1605)
    const REST = `(async () => { const th = TL.threads.find((x) => x.id === TL.open), k = th && TS.keyOf.get(tKey(th.subject)); if (!th || (k && !TS.rects.get(k)?.rect) || document.querySelector('#tl-card sj-crop[data-sj-crop="wait"]')) return false; const was = ${SETTLE('[data-tl-send]')}; for (let i = 0; i < 3; i++) await new Promise((f) => requestAnimationFrame(f)); return ${SETTLE('[data-tl-send]')} === was; })()`;
    for (const [row, want] of [[{ ...ROW.C20() }, 1], [{ ...ROW.C20(), status: 'resolved' }, 0]]) {
      const V = await tabOf({ [N.trial]: row });
      await openAt(V, AV_WT, 'plan-pricing');
      await cardOf(V, N.trial);
      await holdPoll(V);
      await V.p.ev(`(window.__s = 0, window.addEventListener('pointerdown', (e) => { window.__on = e.target.closest('button')?.outerHTML ?? e.target.className; window.__hit = !!e.target.closest('[data-tl-send]'); }, true), addEventListener('pointerup', (e) => { window.__up = !!e.target.closest('[data-tl-send]'); }, true), document.addEventListener('click', (e) => { if (e.target.closest('[data-tl-send]')) window.__s++; else { e.preventDefault(); e.stopImmediatePropagation(); } }, true), true)`);
      // a press that Send moved away from after it was read (down or up beside it) says nothing of holding: it lands on
      // nothing that acts, and is made again, moved just now again; one that never reached this page went into the framed
      // page, which REST is there to prevent, so it is red
      for (let k = 0; ; k++) {
        await V.soon(REST, 'setup: the card at rest');
        await V.p.ev(`(window.__hit = null, window.__up = null, window.__on = null, document.getElementById('tl-card').style.marginLeft = '${2 + (k % 2) * 2}px', true)`);
        await press(V, '[data-tl-send]');
        const hit = await V.p.ev('window.__hit === null ? null : window.__hit && window.__up === true');
        assert.notEqual(hit, null, `setup: the press reached the page (pressed ${await V.p.ev('window.__on')})`);
        if (hit) break;
        assert.ok(k < 3, `setup: a press lands on Send (pressed ${await V.p.ev('window.__on')})`);
      }
      assert.equal(await V.p.ev('window.__s'), want, `${want ? 'plain words: at once' : 'it would reopen: held'} (pressed ${await V.p.ev('window.__on')})`);
      if (!want) { await counts(V, '[data-tl-send]', 'window.__s > 0', 'settled: it goes'); assert.equal(await V.p.ev('window.__s'), 1, 'settled: once'); }
    }
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 12 of 16: A24c)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { X, sub, N, settled, enter, SETTLE, acts, heldShown, byArrow, tapOn, counts } = await WORLD(t);
  await sub('A24c: a page that never rests holds no one for ever; a redraw in place restarts nothing', async () => {
    const V = await byArrow();
    const loop = (on) => V.p.ev(on ? `(window.__k = 0, window.__lp = setInterval(() => { const key = TS.keyOf.get(tKey(TL.threads.find((t) => t.id === ${J(N.trial)}).subject)); tsFrame().contentWindow.postMessage({ forge: { type: 'rects', rects: [{ key, rect: { x: 100 + Math.abs((window.__k++ % 24) - 12), y: 120, w: 60, h: 20 } }] } }, '*'); }, 16), true)` : '(clearInterval(window.__lp), true)');
    // waited for, not sampled: a busy runner can draw no new place for longer than a few samples take (kit-1400)
    const moves = async (what) => { const was = await V.p.ev(SETTLE('#tl-card')); await V.soon(`${SETTLE('#tl-card')} !== ${J(was)}`, `${what} (it stays at ${was})`); };
    await loop(true);
    await new Promise((r) => setTimeout(r, 400));
    await moves('setup: the card moves before the tap');
    // a tap where it is now, and Enter, while it moves
    await V.p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await tapOn(V, '#tl-card [data-tl-accept]');
    assert.ok(await V.settle(heldShown, 1500), 'a tap is refused with the words');
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'a tap while it moves: nothing');
    await V.p.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await V.p.move(5, 790);
    await V.p.ev(`(document.activeElement?.blur?.(), true)`);
    await new Promise((r) => setTimeout(r, 300));
    await moves('setup: the card moves');
    const c = await V.p.ev(`(() => { const r = document.getElementById('tl-card').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await V.p.move(c.x, c.y);
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'the pointer on the card: it settles and posts');
    await loop(false);
    // the keyboard, on a page that moves it with nothing on the card
    const W = await byArrow();
    await W.p.move(5, 5);
    await W.p.ev(`(window.__mg = 0, window.__mt = setInterval(() => { document.getElementById('tl-card').style.marginLeft = (window.__mg++ % 20) + 'px'; }, 16), document.querySelector('#tl-card [data-tl-accept]').focus(), true)`);
    await enter(W);
    await W.soon(`window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'Enter at once');
    await W.p.ev('(clearInterval(window.__mt), true)');
    // redrawn in the same place every 100 ms: the same deed, so its second runs out
    const X = await byArrow();
    await X.p.ev(`(avStep.forget(), window.__rd = setInterval(() => { const p = document.querySelector('#tl-card .tl-addr')?.parentElement; if (p) p.innerHTML = p.innerHTML; }, 100), true)`);
    await X.soon(`document.querySelector('#tl-card .tl-addr [data-tl-accept]').classList.contains('waiting')`, 'setup: its second begun again');
    await settled(X);
    await X.p.ev('(clearInterval(window.__rd), true)');
  });
});
