// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.cards.test.mjs (A15-A21)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, VIEWER_UP, CLOSED } from './fixtures/artifact-viewer/harness.mjs';
import { SHOT, ROW, withFrame, V_C11 } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cardsWorld } from './lib/kit-1209-artifact-notes-viewer.cards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await cardsWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21): A15-A21', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { X, sub, N, AV_WT, plant, openAt, shown, text, has, tabOf, cardOf, at, AV_MAIN, beside } = await WORLD(t);
  await sub('A15: the picture: a 160px thumbnail from /api/shot/, its caption, full size with Light and Dark', async () => {
    plant(N.trial, V_C11.shot.stamp, ['light', 'dark']);
    const V = await tabOf({ [N.trial]: ROW.C12({ shot: SHOT({ dirty: true, dark: true, sum: V_C11.shot.sum }) }) });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await beside(V, N.trial);
    await has(V, '#tl-card .tl-shot img', 'the thumbnail');
    const img = await V.p.ev(`(() => { const i = document.querySelector('#tl-card .tl-shot img'); return { w: i.getBoundingClientRect().width, src: i.getAttribute('src'), n: i.naturalWidth }; })()`);
    assert.deepEqual([img.w, img.src], [160, `/api/shot/${N.trial}/${V_C11.shot.stamp}-light.png`], 'width and URL');
    assert.equal(await V.p.ev(text('#tl-card .tl-shot-cap')), "From plan-pricing's draft · 3f7c2a9 + uncommitted changes · 1400px wide", 'the caption');
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the full-size view');
    assert.ok((await V.p.ev(`document.querySelector('#av-shot img').getAttribute('src')`)).endsWith('-light.png'), 'light first');
    await V.p.click('#av-shot [data-shot="dark"]');
    assert.ok((await V.p.ev(`document.querySelector('#av-shot img').getAttribute('src')`)).endsWith('-dark.png'), 'Dark');
    await V.p.key('Escape');
    assert.ok(await V.settle(`!${shown('#av-shot')} && !document.getElementById('tl-card').hidden`, 3000), 'Escape closes the picture, the card stays');
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the full-size view again');
    await V.frameEscape();
    assert.ok(await V.settle(`!${shown('#av-shot')} && !document.getElementById('tl-card').hidden && ${VIEWER_UP}`, 3000), "the frame's Escape closes the picture only");
    // X; a press outside (the stage's corner); neither closes the card
    for (const how of ['x', 'outside']) {
      await V.p.click('#tl-card .tl-shot');
      await has(V, '#av-shot', `the view (${how})`);
      if (how === 'x') await V.p.click('#av-shot [data-shot-close]');
      else { const at = await V.p.ev(`(() => { const r = document.getElementById('av-shot').getBoundingClientRect(); return { x: r.left + 5, y: r.bottom - 5 }; })()`); await V.p.clickAt(at.x, at.y); }
      assert.ok(await V.settle(`!document.getElementById('av-shot') && !document.getElementById('tl-card').hidden && ${VIEWER_UP}`, 3000), `${how} closes the picture only`);
    }
    // the viewer closed under the picture: nothing of it is left to take a key
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'the view, then Back');
    await V.p.ev('history.back(); void 0');
    await V.soon(CLOSED, 'Back closed the viewer');
    assert.ok(await V.settle(`!document.getElementById('av-shot')`, 3000), 'the picture went with it');
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await beside(V, N.trial);
    await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ src: 'main' }) }) });
    await V.p.click('#tl-card .tl-shot');
    await has(V, '#av-shot', 'a picture with no dark one');
    assert.equal(await V.p.ev(`document.querySelectorAll('#av-shot [data-shot]').length`), 0, 'no switch');
    await V.p.key('Escape');
    assert.ok(await V.settle(`${text('#tl-card .tl-shot-cap')} === 'From main · 3f7c2a9 · 1400px wide'`, 3000), 'From main');
  });

  await sub('A16: the picture\'s words: gone, hidden, changed, no-change, none, a missing file; the row\'s thumbnail', async () => {
    const words = {
      gone: 'The noted element is gone; this is where it was.',
      hidden: 'The noted element is on the page but hidden on this view; this is where it was.',
      changed: 'Its text has changed since the note.',
    };
    plant(N.trial, V_C11.shot.stamp);
    const V = await tabOf({ [N.trial]: ROW.C12({ shot: SHOT({ anchor: 'gone' }) }) });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    assert.match(await V.p.ev(text('#tl-card')), new RegExp(words.gone.replace(/[.;]/g, '\\$&')), 'gone');
    for (const [a, w] of Object.entries(words).slice(1)) {
      await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ anchor: a }) }) });
      assert.ok(await V.settle(`${text('#tl-card')}.includes(${J(w)})`, 3000), a);
    }
    await V.rows({ [N.trial]: ROW.C17() });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('Nothing to picture: proposed with no change')`, 3000), 'noshot');
    await V.rows({ [N.trial]: ROW.C12({ shot: null }) });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('No picture (marked before pictures)')`, 3000), 'no picture');
    await V.rows({ [N.trial]: ROW.C12({ shot: SHOT({ stamp: '20261120-100900000' }) }) });
    assert.ok(await V.settle(`${text('#tl-card')}.includes('Picture not on this machine') && ${text('#tl-card')}.includes('The mark stands; Show me still opens the spot.')`, 4000), 'a missing file');
    assert.equal(await V.p.ev(`document.querySelectorAll('#tl-card img').length`), 0, 'no broken image left');
    const W = await tabOf({ [N.trial]: ROW.C12() }, '#library?th=open');
    assert.ok(await W.settle(`!!document.querySelector('[data-tl-show="${N.trial}"]')?.closest('li')?.querySelector('.th-shot img')`, 4000), "the row's thumbnail beside its Show me");
  });

  await sub('A17: a withdrawn mark shows its reason', async () => {
    const V = await tabOf({ [N.trial]: ROW.C13() });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    assert.ok(await V.settle(`${text('#tl-card')}.includes('The supervisor withdrew a mark: The mark no longer matches the page.')`, 3000), 'the reason');
  });

  await sub('A18: a new note posts frame {w, h, hash}: the frame element\'s own size, clamped', async () => {
    const frameOf = async (V) => {
      // a note on empty page, where no note is yet (a Shift+click there starts one by tlStart)
      await V.p.ev(`(TS.viewport = { w: 999, h: 999 }, tlStart({ subject: tsSubject(null, 700, 500), title: 'Empty page', x: 700, y: 500 }), true)`);
      await V.p.ev(`(window.__replies['thread-new'] = { body: { ok: true, out: 't-20261120-100000000-owner\\n' } }, true)`);
      await V.soon(`!!document.getElementById('tl-c-text')`, 'setup: the composer');
      await V.p.ev(`(document.getElementById('tl-c-text').value = 'Make it primary', document.getElementById('tl-c-text').dispatchEvent(new Event('input', { bubbles: true })), true)`);
      await V.p.ev('tlSend(); void 0');
      await V.soon(`window.__posts.some((x) => x.action === 'thread-new')`, 'setup: the note posted');
      return V.p.ev(`window.__posts.filter((x) => x.action === 'thread-new').pop().body.frame ?? null`);
    };
    const V = await tabOf({}, '#library', { width: 1280, height: 800 });
    await openAt(V, AV_MAIN, 'main');
    const want = await V.p.ev(`({ w: tsFrame().clientWidth, h: tsFrame().clientHeight, hash: TS.hash })`);
    assert.deepEqual(await frameOf(V), want, "the frame element's own size and TS.hash");
    const W = await tabOf({}, '#library', { width: 320, height: 800 });
    await openAt(W, AV_MAIN, 'main');
    assert.equal((await frameOf(W))?.w, 320, '304 wide posts 320');
    const X = await tabOf({}, '#library', { width: 4100, height: 900 });
    await openAt(X, AV_MAIN, 'main');
    assert.equal((await frameOf(X))?.w, 3840, '4000 posts 3840');
    // a window whose frame is under 240 tall (the bar and the margins take the rest)
    const Y = await tabOf({}, '#library', { width: 1280, height: 300 });
    await openAt(Y, AV_MAIN, 'main');
    assert.ok(await Y.p.ev('tsFrame().clientHeight < 240'), 'setup: the frame under 240 tall');
    assert.equal((await frameOf(Y))?.h, 240, 'under 240 tall posts 240');
  });

  await sub('A19: pins show a ring when handed and a check to check; the row says to check and counts as ready', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C1(), ''), [N.plans]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await openAt(V, AV_WT, 'plan-pricing');
    await V.soon(`!!document.querySelector('#av-pins [data-tl-pin="${N.trial}"]') && !!document.querySelector('#av-pins [data-tl-pin="${N.plans}"]')`, 'setup: both pins');
    assert.deepEqual(await V.p.ev(`[document.querySelector('#av-pins [data-tl-pin="${N.trial}"]').classList.contains('handed'), document.querySelector('#av-pins [data-tl-pin="${N.plans}"]').classList.contains('check')]`), [true, true], 'ring and check');
    const look = await V.p.ev(`(() => { const p = (id) => document.querySelector('#av-pins [data-tl-pin="' + id + '"]'), h = getComputedStyle(p(${J(N.trial)})); return [h.backgroundColor, h.borderTopStyle, h.borderTopWidth, getComputedStyle(p(${J(N.plans)}), '::after').content]; })()`);
    assert.deepEqual(look.slice(0, 3), ['rgba(0, 0, 0, 0)', 'solid', '2px'], 'handed: a hollow ring');
    assert.match(look[3], /[^\s"]/, 'check: a mark');
    assert.deepEqual(await V.p.ev(`tButton(tCounts(TL.threads)).cls`), 'ok', 'the button counts it ready');
    assert.equal(await V.p.ev(`!!document.querySelector('[data-tl-open="${N.plans}"] .th-st.ok.icon-check') && document.querySelector('[data-tl-open="${N.plans}"]').closest('li').querySelector('.badge')?.textContent === 'to check'`), true, 'the green mark and the badge');
    assert.equal(await V.p.ev(`tState(TL.threads.find((t) => t.id === ${J(N.plans)}))`), 'ready', 'to check counts as ready');
    assert.match(await V.p.ev(`document.querySelector('[data-tl-open="${N.plans}"]')?.closest('li')?.textContent ?? ''`), /to check/, 'the row says to check');
  });

  await sub('A20: Hand over, With and the stepper are 20px pills between the version pill and Reload', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20(), [N.plans]: ROW.C1() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'Hand over');
    const g = await V.p.ev(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { h: [r('av-handover').height, r('av-with').height, r('av-next').height], ver: r('av-ver').right, reload: r('av-reload').left, left: Math.min(r('av-handover').left, r('av-step').left), right: Math.max(r('av-handover').right, r('av-with').right, r('av-step').right) }; })()`);
    assert.deepEqual(g.h, [20, 20, 20], '20px');
    assert.deepEqual(await V.p.ev(`['av-prev', 'av-step', 'av-filter'].map((id) => document.getElementById(id).getBoundingClientRect().height)`), [20, 20, 20], '20px, the stepper');
    assert.ok(g.left >= g.ver && g.right <= g.reload, `between the version pill and Reload (${J(g)})`);
  });

  await sub('A21: at 1440x900 the card\'s running text is at most 560px; the bar and the rest uncapped', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12(), [N.hiddenQ]: ROW.C13() }, '#library', { width: 1440, height: 900 });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await has(V, '#tl-card .tl-addr .tx', 'the note');
    const mw = (sel) => `getComputedStyle(document.querySelector(${J(sel)})).maxWidth`;
    assert.deepEqual(await V.p.ev(`[${mw('#tl-card .tl-addr .tx')}, ${mw('#tl-card .tl-turn .tl-text')}]`), ['560px', '560px'], 'the note and the turns');
    // (the withdrawn mark's card, opened by a step onto a note this view doesn't show)
    await V.p.ev(`tlOpen(${J(N.hiddenQ)}, false); void 0`);
    await has(V, '#tl-card .tl-wd .tx', 'the withdrawn mark');
    await V.p.ev(`document.querySelector('#tl-c-note').firstElementChild.insertAdjacentHTML('beforeend', '<div class="tl-nview">x</div><span class="badge">x</span>'); void 0`);
    assert.deepEqual(await V.p.ev(`[${mw('#tl-card .tl-wd .tx')}, ${mw('#tl-card .tl-nview')}]`), ['560px', '560px'], 'the withdrawn mark and the view line');
    assert.deepEqual(await V.p.ev(`['#av-step', '#av-next', '#tl-card .badge', '.tl-pin'].map((q) => getComputedStyle(document.querySelector(q)).maxWidth)`), ['none', 'none', 'none', 'none'], 'the controls uncapped');
    assert.deepEqual(await V.p.ev(`[${mw('#av-notes')}, ${mw('#av-handover')}, ${mw('#tl-c-title')}, ${mw('#artifact-view')}]`), ['none', 'none', 'none', 'none'], 'the bar and the viewer uncapped');
  });
});
