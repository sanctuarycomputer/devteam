// kit-145: what a framed page can't do in the viewer: make a press of the owner's count that they didn't aim (spec, amendment 2).
// The page's own messages, real mouse, touch and keys, in headless Chrome, on the setup of fixtures/artifact-notes-viewer.
// Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1206: split from test/artifact-notes-press.test.mjs (A24 (bared), A24 (waits), A24 (settles), A24 (tap), A24 (view))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { FRAMES, CLOSED } from './fixtures/artifact-viewer/harness.mjs';
import { ADDR, ROW, withFrame, NEWER } from './fixtures/artifact-notes-viewer/kit.mjs';
import { world } from './lib/kit-1206-artifact-notes-press.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await world(t, {}); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 5 of 16: A24 (bared))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, has, ARMED, at, press, forge, SETTLE, acts, heldShown, byArrow, counts } = await WORLD(t);
  await sub('A24: Hand over bared by the card closing, and another artifact\'s in the same place', async () => {
    const V = await byArrow();
    const bar = '#av-handover';
    await V.rows({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: ROW.C20() });
    await has(V, bar, 'Hand over');
    // the card over Hand over, as a short window or a page's spot can put it
    await V.p.ev(`(() => { const r = document.getElementById('av-handover').getBoundingClientRect(), st = document.createElement('style'); st.id = 'zz-st'; st.textContent = '#tl-card { position: fixed !important; left: ' + (r.left - 100) + 'px !important; top: ' + (r.top - 40) + 'px !important; z-index: 99 !important; }'; document.head.append(st); return true; })()`);
    const p = await at(V, bar);
    assert.ok(await V.p.ev(`document.getElementById('tl-card').contains(document.elementFromPoint(${p.x}, ${p.y}))`), 'setup: the card is over Hand over');
    await new Promise((r) => setTimeout(r, ARMED));
    await V.focusFrame();
    await forge(V, { type: 'key', key: 'Escape' });
    await V.soon(`TL.open === null && document.getElementById('av-handover').contains(document.elementFromPoint(${p.x}, ${p.y}))`, 'setup: the page closed the card');
    await V.p.clickAt(p.x, p.y);
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'artifact-handoff'), [], 'bared just now: nothing');
    assert.ok(await V.settle(heldShown, 1000), 'and the words say why');
    await V.rows({ [N.trial]: ROW.C20(), [N.onMain]: ROW.C20() });
    await has(V, bar, 'Hand over');
    await new Promise((r) => setTimeout(r, ARMED));
    const was = await V.p.ev(SETTLE(bar));
    await V.p.ev(`(TS.at = 'main', true)`);
    assert.equal(await V.p.ev(SETTLE(bar)), was, 'setup: in the same place');
    await press(V, bar);
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'artifact-handoff'), [], 'another artifact\'s Hand over in its place: nothing');
    await V.p.ev(`(TS.at = 'plan-pricing', true)`);
    await new Promise((r) => setTimeout(r, ARMED));
    await counts(V, bar, `window.__posts.some((x) => x.action === 'artifact-handoff')`, 'settled: Hand over posts');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 6 of 16: A24 (waits))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, tabOf, cardOf, ARMED, press, enter, forge, heldShown } = await WORLD(t);
  await sub('A24: after the viewer closes, what it bared waits a second, by pointer and key; plain Send does not', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') });
    await V.p.ev(`(() => { const d = document.createElement('div'); d.id = 'zz'; d.innerHTML = '<button id="zz-a" data-answer="q-x">Answer</button><button id="zz-k" data-know="k-x">Know</button><button id="zz-g" data-goal-grip>Grip</button>'; d.style.cssText = 'position:fixed;left:300px;top:300px;z-index:50'; document.body.append(d); window.__hits = []; d.addEventListener('click', (e) => { window.__hits.push(e.target.id); e.stopPropagation(); }); d.addEventListener('keydown', (e) => { if (e.key.startsWith('Arrow')) window.__hits.push('arrow'); e.stopPropagation(); }); d.addEventListener('pointerdown', (e) => { if (e.target.id === 'zz-g') window.__hits.push('drag'); }); return true; })()`);
    await openAt(V, AV_WT, 'plan-pricing');
    await V.focusFrame();
    const shut = async () => { await V.p.ev(`(window.__hits = [], leaveArtifact(), true)`); await V.soon(CLOSED, 'setup: closed'); };
    await V.p.ev(`(window.__t0 = 0, new MutationObserver(() => { window.__t0 = performance.now(); }).observe(document.getElementById('artifact-view'), { attributes: true, attributeFilter: ['hidden'] }), true)`);
    // a run slower than the second shows nothing: it is made again
    let late = Infinity;
    for (let i = 0; i < 5 && late >= 950; i++) {
      if (i) { await openAt(V, AV_WT, 'plan-pricing'); await V.focusFrame(); await V.p.ev('(window.__hits = [], true)'); }
      await forge(V, { type: 'key', key: 'Escape' });
      await V.soon(CLOSED, 'setup: the page closed the viewer');
      await press(V, '#zz-a'); await press(V, '#zz-k');
      await V.p.ev(`(document.getElementById('zz-a').focus(), true)`); await enter(V);
      await V.p.ev(`(document.getElementById('zz-k').focus(), true)`); await enter(V);
      await V.p.ev(`(document.getElementById('zz-g').focus(), true)`); await V.p.key('ArrowDown'); await press(V, '#zz-g');
      late = await V.p.ev('performance.now() - window.__t0');
    }
    assert.ok(late < 950, `setup: all within the second (${late})`);
    assert.deepEqual(await V.p.ev('window.__hits'), [], 'nothing within the second, by pointer or key');
    assert.ok(await V.settle(heldShown, 1000), 'the words say why');
    await new Promise((r) => setTimeout(r, ARMED));
    await press(V, '#zz-a'); await press(V, '#zz-k');
    await V.p.ev(`(document.getElementById('zz-a').focus(), true)`); await enter(V);
    assert.deepEqual(await V.p.ev('window.__hits'), ['zz-a', 'zz-k', 'zz-a'], 'the second over: as ever');
    await V.p.ev(`(window.__hits = [], document.getElementById('zz-g').focus(), true)`); await V.p.key('ArrowDown'); await press(V, '#zz-g');
    assert.deepEqual(await V.p.ev('window.__hits'), ['arrow', 'drag', 'zz-g'], 'the grip too');
    // plain Send isn't held
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    await V.p.ev(`(window.__sent = 0, window.__sendSpy = (e) => { if (e.target.closest('[data-tl-send]')) { window.__sent++; e.stopPropagation(); } }, document.getElementById('tl-card').addEventListener('click', window.__sendSpy), true)`);
    await shut();
    await V.p.ev(`(document.querySelector('[data-tl-send]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })), true)`);
    assert.equal(await V.p.ev('window.__sent'), 1, 'plain Send at once');
    // the counter off: Ctrl+Enter presses Send, and the reopen below must reach it
    await V.p.ev(`(document.getElementById('tl-card').removeEventListener('click', window.__sendSpy), true)`);
    // Ctrl+Enter in a resolved thread's composer reopens it: held, then not
    await V.p.ev(`(window.__replies['thread-say'] = window.__replies['thread-reopen'] = { body: { ok: true, out: '' } }, true)`);
    await V.rows({ [N.trial]: { ...ROW.C20(), status: 'resolved' } });
    await openAt(V, AV_WT, 'plan-pricing');
    await cardOf(V, N.trial);
    const turns = () => V.p.ev(`window.__posts.filter((x) => /^thread-(say|reopen)$/.test(x.action)).length`);
    const ctrlEnter = async () => { await V.p.ev(`(() => { const t = document.getElementById('tl-c-text'); t.focus(); t.value = 'Again'; return true; })()`); const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 2 }; await V.p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k }); await V.p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); };
    const n = await turns();
    await shut();
    await cardOf(V, N.trial);
    await ctrlEnter();
    assert.equal(await turns(), n, 'Ctrl+Enter that reopens: nothing within the second');
    await new Promise((r) => setTimeout(r, ARMED));
    await ctrlEnter();
    await V.soon(`window.__posts.filter((x) => /^thread-(say|reopen)$/.test(x.action)).length > ${n}`, 'the second over: it posts');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 7 of 16: A24 (settles))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, has, tabOf, cardOf, holdPoll, at, press, settled, acts, counts } = await WORLD(t);
  await sub('A24: with no viewer up Resolve settles and posts, and holds a mark swapped in; other presses as today', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, window.__replies['thread-reopen'] = { body: { ok: true, out: '' } }, true)`);
    await V.p.ev('(leaveArtifact(), true)');
    await V.soon(CLOSED, 'setup: no viewer');
    await cardOf(V, N.trial);
    await holdPoll(V);
    await has(V, '#tl-card .tl-addr .tl-words', 'the block');
    await settled(V);
    await V.rows({ [N.trial]: withFrame(ROW.C12({ addressed: ADDR({ at: NEWER, note: 'Swapped in', sha: null }) }), '') });
    await V.soon(`${text('#tl-card .tl-addr .tx')} === 'Swapped in'`, 'the new note drawn');
    await press(V, '#tl-card [data-tl-accept]');
    await V.p.ev(FRAMES);
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [], 'a mark swapped in: nothing');
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'settled with no viewer: Resolve posts');
    assert.deepEqual(await acts(V, 'thread-accept-addressed'), [{ id: N.trial, at: NEWER }], 'the new mark');
    // another press in the same card isn't held
    const W = await tabOf({ [N.trial]: { ...ROW.C20(), status: 'resolved' } });
    await W.p.ev(`(window.__replies['thread-reopen'] = { body: { ok: true, out: '' } }, true)`);
    await cardOf(W, N.trial);
    await W.p.ev(`(document.querySelector('#tl-card [data-tl-reopen]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })), true)`);
    await W.soon(`window.__posts.some((x) => x.action === 'thread-reopen')`, 'no viewer: Reopen at once');
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 8 of 16: A24 (tap))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, has, ARMED, settled, byArrow, tapOn, counts } = await WORLD(t);
  await sub('A24: a tap on what has settled posts (Resolve, Hand over, an answer)', async () => {
    const V = await byArrow();
    await V.rows({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: ROW.C20() });
    await has(V, '#av-handover', 'Hand over');
    await V.p.ev(`(document.querySelector('#tl-card .tl-addr').insertAdjacentHTML('beforebegin', '<button id="zz-q" data-answer="x">Answer</button>'), window.__q = 0, window.addEventListener('click', (e) => { if (e.target.id === 'zz-q') { window.__q++; e.stopImmediatePropagation(); } }, true), true)`);
    await V.p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await new Promise((r) => setTimeout(r, ARMED));
    await settled(V);
    await counts(V, '#zz-q', 'window.__q === 1', 'a tap on a settled answer', tapOn);
    await counts(V, '#av-handover', `window.__posts.some((x) => x.action === 'artifact-handoff')`, 'a tap on a settled Hand over posts', tapOn);
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'a tap on the settled Resolve posts', tapOn);
  });
});

test('the viewer: what a framed page cannot do to a press, the bar, the card (part 9 of 16: A24 (view))', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, tabOf, cardOf, holdPoll, ARMED, press, settled, acts, heldShown, byArrow, counts } = await WORLD(t);
  await sub('A24: the rule holds in a /view/ tab; a person who may only look gets their own words', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: ROW.C20() }, '', { path: 'view/artifact/pricing?at=plan-pricing' });
    await V.p.ev(`(window.__replies['thread-accept-addressed'] = { body: { ok: true, out: '' } }, window.__replies['artifact-handoff'] = { body: { to: 'plan-pricing', typed: true, count: 1 } }, true)`);
    await V.soon('TS.ready', 'setup: the page is up');
    await cardOf(V, N.trial);
    await holdPoll(V);
    await settled(V);
    await V.p.ev(`(document.getElementById('tl-card').style.marginLeft = '3px', document.getElementById('av-notes').style.marginRight = '9px', true)`);
    await press(V, '#tl-card [data-tl-accept]');
    await press(V, '#av-handover');
    await V.p.ev(FRAMES);
    assert.deepEqual([await acts(V, 'thread-accept-addressed'), await acts(V, 'artifact-handoff')], [[], []], 'moved just now: nothing');
    await new Promise((r) => setTimeout(r, ARMED));
    await settled(V);
    await counts(V, '#av-handover', `window.__posts.some((x) => x.action === 'artifact-handoff')`, 'settled: Hand over posts');
    await settled(V);
    await counts(V, '#tl-card [data-tl-accept]', `window.__posts.some((x) => x.action === 'thread-accept-addressed')`, 'settled: Resolve posts');
    const W = await byArrow();
    await W.p.ev(`(window.__vo = viewOnly, viewOnly = () => window.__vo('view'), viewOnly(), avStep.forget(), true)`);
    await press(W, '#tl-card [data-tl-accept]');
    await W.p.ev(FRAMES);
    assert.deepEqual(await acts(W, 'thread-accept-addressed'), [], 'a person who may only look: nothing');
    assert.equal(await W.p.ev(`document.getElementById('view-only-toast')?.textContent`), 'View only: you can look, but not change anything', 'their own words');
    assert.equal(await W.p.ev(heldShown), false, 'not the rule\'s');
  });
});
