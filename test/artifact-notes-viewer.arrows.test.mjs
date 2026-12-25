// kit-145: the viewer's Hand over, the note stepper, to-check cards, the picture and Show me. The
// viewer reads kit-143's note fields from /api/threads and draws them; it computes no state and no
// version of its own. Checked in headless Chrome on the kit-141 harness
// (fixtures/artifact-viewer/harness.mjs) with an artifact of this file's own, `pricing`, written by the
// test (on main and in three worktrees); /api/threads and the two new actions stubbed in the page from
// kit-143's fixture rows (the view block of test/fixtures/artifact-notes/<case>/expected.json: what
// /api/threads gives once kit-144 folds the marks); the pictures planted where kit-147's /api/shot/ route
// reads them. The lens's arrow keys are checked in vm. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.test.mjs (A7-A10)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES, VIEWER_UP, AIM } from './fixtures/artifact-viewer/harness.mjs';
import { ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';
import { viewerWorld } from './lib/kit-1209-artifact-notes-viewer.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await viewerWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// --- the viewer, in Chrome ---------------------------------------------------------------------------
test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 1 of 2: A1-A10): A7-A10', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, has, tabOf, at, stepTo } = await WORLD(t);
  await sub('A7: the arrow keys step with the viewer focused, not from the composer', async (t) => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    // the page's own field and radio keep their arrows (a real click focuses each, in the frame), checked first, before
    // any note's card has opened (kit-1132)
    for (const id of ['field', 'plan-annual']) {
      // no card over the stage, and none has opened yet; the element pressed is the frame's, and the page says it has the focus
      assert.deepEqual(await V.p.ev("[TL.open, document.querySelectorAll('sj-crop').length]"), [null, 0], 'setup: no card has opened yet');
      // aimed as V.frameClick aims: the stage's frame at rest, then where #id is by the stage's own drawn word (kit-928, kit-948)
      await V.soon("(() => { const r = tsFrame().getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join(); const was = window.__a7Steady; window.__a7Steady = k; return was === k; })()", "setup: the stage's frame at rest");
      await V.soon(`${AIM(id)} !== null`, `setup: the page on the stage said where #${id} is`);
      const at = await V.p.ev(AIM(id));
      assert.ok(at.hit, `setup: #${id} is not covered`);
      // pressed as V.press presses: drawn first and the mouse moved there. Chrome can drop a press in a fresh document
      // onto the frame's own element, so the dashboard's document gets it (window.__clicks) and the page never does:
      // then, and only then, it is pressed once more, and said so (kit-1132, ruling d-20261202-172242311)
      const focused = `window.__own.filter((m) => m.own === 'focus' && window.__ownFrom.get(m) === tsFrame()).pop()?.id === ${J(id)}`;
      for (let i = 0; i < 2; i++) {
        const n = await V.p.ev('window.__clicks.length');
        await V.p.ev(FRAMES);
        await V.p.move(at.x, at.y);
        await V.p.ev(FRAMES);
        await V.p.clickAt(at.x, at.y);
        await V.soon(`${focused} || window.__clicks.slice(${n}).includes('av-frame')`, `setup: the page's #${id} has the focus`);
        if (await V.p.ev(focused)) break;
        t.diagnostic(`the press on #${id} reached the dashboard's frame element, not the page: ${i ? 'twice' : 'pressed again'}`);
      }
      await V.soon(focused, `setup: the page's #${id} has the focus`);
      const now = await V.p.ev('TL.open');
      assert.equal(now, null, 'setup: no card open');
      await V.p.key('ArrowRight');
      await new Promise((r) => setTimeout(r, 400));
      assert.equal(await V.p.ev('TL.open'), now, `nothing with the page's #${id} focused`);
    }
    await V.focusBody();
    await V.p.key('ArrowRight');
    assert.ok(await V.settle(`TL.open !== null`, 3000), 'ArrowRight stepped');
    const first = await V.p.ev('TL.open');
    await V.p.key('ArrowRight');
    await V.soon(`TL.open !== ${J(first)}`, 'ArrowRight again');
    await V.p.key('ArrowLeft');
    await V.soon(`TL.open === ${J(first)}`, 'ArrowLeft back');
    await V.p.ev(`document.getElementById('tl-c-text').focus(); void 0`);
    await V.p.key('ArrowRight');
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev('TL.open'), first, 'nothing from the composer');
    await V.focusFrame();
    await V.p.key('ArrowRight');
    assert.ok(await V.settle(`TL.open !== ${J(first)}`, 3000), 'ArrowRight from the frame stepped');
  });

  await sub('A7: a page that takes the arrow keys keeps them', async () => {
    const V = await tabOf({ [N.cancel]: withFrame(ROW.C12(), ''), [N.hiddenQ]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await V.p.ev(`(tsFrame().setAttribute('src', artSrc('pricing', 'plan-pricing') + 'faq.html'), true)`);
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'setup: faq.html, a page that takes the arrows');
    await V.focusFrame();
    const now = await V.p.ev('TL.open');
    await V.p.key('ArrowRight');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await V.p.ev('TL.open'), now, 'a key the page took steps nothing');
    assert.equal(await V.p.ev(`window.__lensKeys.filter((k) => k.key === 'ArrowRight').length`), 0, 'the lens told nothing');
  });

  await sub('A8: a step to a note on the same file and view hash does not reload the frame', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon('TL.open !== null', 'setup: first step');
    const loads = await V.p.ev('[window.__loads.length, AV_LOADS.get(tsFrame())]'), one = await V.p.ev('TL.open');
    await V.p.click('#av-next');
    await V.soon(`TL.open !== null && TL.open !== ${J(one)}`, 'second step');
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(await V.p.ev('[window.__loads.length, AV_LOADS.get(tsFrame())]'), loads, 'no load');
  });

  await sub('A9: X closes to the pre-open hash after a step that loaded and after Show me on another version', async (t) => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), ''), [N.onMain]: withFrame(ROW.C11(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await stepTo(V, N.cancel);
    await V.soon(`TS.path === 'faq.html' && AV_NAVS === 1`, 'the step loaded faq.html, counted');
    const len = await V.p.ev('history.length');
    await V.close('x');
    await V.closedOn('#library', 'after a step');
    assert.equal(await V.p.ev('history.length'), len, 'no entry added');
    // Show me from an open viewer's card onto another version (main)
    const W = await tabOf({ [N.onMain]: withFrame(ROW.C11(), '') });
    await openAt(W, AV_WT, 'plan-pricing');
    await W.p.ev(`tlOpen(${J(N.onMain)}, false); void 0`);
    await W.soon(`!!document.querySelector('#tl-card [data-tl-show]')`, 'the card has Show me');
    // the picture isn't there: its words are in, so nothing moves under the press
    await W.soon(`/Picture not on this machine/.test(${text('#tl-card')})`, 'the card at rest');
    const navs = await W.p.ev('AV_NAVS');
    // kit-1866: once on CI Show me's press opened nothing (the hash never moved) and the cause wasn't found. A press
    // that reached nothing (a card that moved under the aim) is pressed once more, said; one that reached Show me and
    // opened nothing fails, naming what each press met and the hashes since
    await W.p.ev(`(() => { window.__shows = 0; window.__hashes = []; addEventListener('click', (e) => { if (e.target.closest?.('[data-tl-show]')) window.__shows++; }, true); addEventListener('hashchange', () => window.__hashes.push(location.hash)); return true; })()`);
    const aimAt = W.p.clickAt, aims = [];
    W.p.clickAt = async (x, y, m) => { aims.push(await W.p.ev(`(document.elementFromPoint(${x}, ${y})?.outerHTML ?? 'nothing').slice(0, 60)`)); return aimAt(x, y, m); };
    await W.p.click('#tl-card [data-tl-show]');
    if (!await W.p.ev('window.__shows > 0')) { t.diagnostic('A9: the press on Show me reached nothing; pressed once more'); await W.p.click('#tl-card [data-tl-show]'); }
    W.p.clickAt = aimAt;
    await W.soon(`TS.at === 'main' && TS.ready`, 'Show me opened main in the open viewer').catch(async (e) => { throw new Error(`${e.message} (clicks on Show me ${await W.p.ev('window.__shows')}, under the press ${JSON.stringify(aims)}, hashes since ${JSON.stringify(await W.p.ev('window.__hashes'))})`); });
    assert.deepEqual(await W.p.ev('[AV_RET, AV_NAVS]'), ['#library', navs + 1], 'AV_RET kept, the version change counted');
    await W.close('x');
    await W.closedOn('#library', 'after Show me on another version');
  });

  await sub('A10: Show me from the closed viewer is a plain open', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await V.soon(`!!document.querySelector('[data-tl-show="${N.trial}"]')`, 'the row has Show me');
    await V.p.click(`[data-tl-show="${N.trial}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.at === 'plan-pricing'`, 'up');
    await V.soon(`TL.open === ${J(N.trial)}`, 'its card');
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(await V.p.ev('[AV_NAVS, AV_RET]'), [0, '#library?th=open'], 'the first load not counted');
    await V.p.ev('window.__backs = 0, 0');
    await V.close('x');
    await V.closedOn('#library?th=open', 'after Show me');
    assert.equal(await V.p.ev('window.__backs'), 1, 'one step back');
  });
});
