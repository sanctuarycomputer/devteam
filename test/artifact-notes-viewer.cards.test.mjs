// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.cards.test.mjs (A11-A6b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cardsWorld } from './lib/kit-1209-artifact-notes-viewer.cards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await cardsWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21): A11-A6b', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, has, tabOf } = await WORLD(t);
  await sub('A11: a step to a note whose anchor is hidden opens its card at the stage\'s top right, Not on this view', async () => {
    const V = await tabOf({ [N.hiddenQ]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.hiddenQ)} && TS.path === 'faq.html' && !document.getElementById('tl-card').hidden`, 'its card open');
    // the lens says where the anchor is a frame or two after the page is ready: the words come with it, then the place
    assert.ok(await V.settle(`/Not on this view/.test(${text('#tl-card .tl-nview')})`, 4000), 'the words');
    await V.p.ev(FRAMES);
    const box = await V.p.ev(`(() => { const c = document.getElementById('tl-card').getBoundingClientRect(), s = document.getElementById('av-stage').getBoundingClientRect(); return { right: s.right - c.right, top: c.top - s.top }; })()`);
    assert.ok(Math.abs(box.right - 8) <= 2 && Math.abs(box.top - 8) <= 2, `at the stage's top right, 8px in (${J(box)})`);
  });

  await sub('A8b: steps while one is under way: the last wins; the owner moving on drops it', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), ''), [N.plans]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    const ids = await V.p.ev('avStep.list().map((t) => t.id)');
    const i = ids.indexOf(N.cancel), next = ids[(i + 1) % 3], prev = ids[(i + 2) % 3];
    // from the note before: faq.html's, and at once the one after, on index.html
    await V.p.ev(`tlOpen(${J(prev)}, false); void 0`);
    await V.p.ev('(avStep(1), avStep(1), true)');
    assert.notEqual(await V.p.ev('TL.open'), next, 'not landed on the page being left');
    await V.soon(`TL.open === ${J(next)} && TS.ready && TS.path === 'index.html'`, 'the last step landed on its own page');
    await new Promise((r) => setTimeout(r, 600));
    assert.deepEqual(await V.p.ev('[TL.open, TS.path]'), [next, 'index.html'], 'the frame stays under its card');
    // under way to faq.html, the owner opens another note
    await V.p.ev(`(tlOpen(${J(prev)}, false), avStep(1), tlOpen(${J(next)}, false), true)`);
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'the frame came');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await V.p.ev('TL.open'), next, "the owner's own card kept");
  });
  await sub('A8c: a step under way is dropped by a new note, pin mode, or words in the card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    // a new note with no card open: the draft alone says so
    await V.p.ev(`(avStep.sent = null, tlClose(), avStep.want = { id: ${J(N.cancel)}, av: AV, open: null, draft: null }, tlStart({ subject: tsSubject(null, 700, 500), title: 'x', x: 700, y: 500 }), document.activeElement?.blur?.(), avStep.land('late'), true)`);
    assert.deepEqual(await V.p.ev('[TL.open, !!TL.draft, avStep.want]'), [null, true, null], 'dropped by a draft alone');
    await V.p.ev('(tlClose(), true)');
    for (const [what, act, undo] of [
      ['a new note', `tlStart({ subject: tsSubject(null, 700, 500), title: 'x', x: 700, y: 500 })`, 'tlClose()'],
      ['pin mode', 'tlPinMode(true)', 'tlPinMode(false)'],
      ['words in the card', `document.getElementById('tl-c-text').focus()`, 'document.activeElement.blur()'],
      ['the picture', `document.getElementById('av-stage').insertAdjacentHTML('beforeend', '<div id="av-shot"></div>')`, `document.getElementById('av-shot')?.remove()`],
    ]) {
      await V.p.ev(`(avStep.sent = null, avStep.want = null, tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), true)`);
      await V.soon(`TL.open === ${J(N.trial)} && !document.getElementById('tl-card').hidden`, `setup: the card (${what})`);
      await V.p.ev(`(avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, ${act}, avStep.land('late'), true)`);
      assert.equal(await V.p.ev(`TL.open === ${J(N.cancel)}`), false, `dropped by ${what}`);
      assert.equal(await V.p.ev('avStep.want'), null, `nothing left of it (${what})`);
      await V.p.ev(`(${undo}, true)`);
    }
    // and not dropped with none of them
    await V.p.ev(`(avStep.sent = null, tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, avStep.land('late'), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'the late landing opens its card');
  });
  await sub('A8d: a page that is slow or changes its own view is loaded once; nothing of the step outlives its card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '#own') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    // a lens that says nothing for the while: the step goes late
    await V.p.ev(`(window.__sets = 0, new MutationObserver((l) => { window.__sets += l.length; }).observe(tsFrame(), { attributes: true, attributeFilter: ['src'] }), tlOpen(${J(N.trial)}, false), avStep(1), TS.ready = false, true)`);
    await V.p.ev(`(avStep.land('late'), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'late: its card');
    await V.p.ev(`(avStep.land('late'), avStep.land('late'), true)`);
    assert.deepEqual(await V.p.ev('[window.__sets, avStep.want]'), [1, null], 'sent once, the step over');
    // the owner opens another: next steps from it
    await V.soon(`TS.ready && TS.path === 'faq.html'`, 'the page came');
    await V.p.ev(`(tlOpen(${J(N.trial)}, false), avStep(1), true)`);
    await V.soon(`TL.open === ${J(N.cancel)}`, 'the next step goes from the open card');
    assert.equal(await V.p.ev('window.__sets'), 1, 'no load: it is on that page');
    // the owner opens another card while a step is under way: the next goes from that card, at once
    await V.p.ev(`(avStep.sent = null, avStep.want = { id: ${J(N.cancel)}, av: AV, open: ${J(N.cancel)}, draft: TL.draft }, TL.open = ${J(N.trial)}, true)`);
    assert.equal(await V.p.ev(`(() => { let to = null; const was = avStep.to; avStep.to = (t) => { to = t.id; }; avStep(1); avStep.to = was; return to; })()`), N.cancel, 'from the open card, not the step');
  });
  await sub('A8e: late never sends again; a late page is scrolled to when it comes; a forgotten move holds nothing', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    const cancel = `TL.threads.find((t) => t.id === ${J(N.cancel)})`;
    // sent, and the stage is ready elsewhere (a link the owner followed): late opens the card and sends nothing
    await V.p.ev(`(window.__sets = 0, new MutationObserver((l) => { window.__sets += l.length; }).observe(tsFrame(), { attributes: true, attributeFilter: ['src'] }), tlOpen(${J(N.trial)}, false), document.activeElement?.blur?.(), avStep.sent = { av: AV, file: 'faq.html', vh: '', load: true, until: Date.now() - 1 }, avStep.want = { id: ${J(N.cancel)}, av: AV, open: TL.open, draft: TL.draft }, window.__k = window.__tsPosts.length, avStep.land('late'), window.__left = avStep.want, true)`);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev(`[window.__sets, TL.open, avStep.sent?.scroll, window.__left]`), [0, N.cancel, N.cancel, null], 'nothing sent again, the step over');
    // the page comes: scrolled to
    await V.p.ev(`(TS.path = 'faq.html', avStep.land('ready'), true)`);
    assert.equal(await V.p.ev(`window.__tsPosts.slice(window.__k).filter((m) => m.type === 'scroll-to' && m.anchor.selector === '#q-cancel').length`), 1, 'scrolled when it came');
    // a move that never said so, and a note on the page that is there: landed at once, no load
    await V.p.ev(`(TS.path = 'index.html', TS.hash = '', TS.ready = true, tlOpen(${J(N.cancel)}, false), document.activeElement?.blur?.(), window.__sets = 0, avStep.sent = { av: AV, file: 'x.html', vh: '', load: true, until: Date.now() - 1 }, avStep.to(TL.threads.find((t) => t.id === ${J(N.trial)})), true)`);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev('[window.__sets, TL.open, avStep.sent]'), [0, N.trial, null], 'a forgotten move holds nothing');
    // a page not ready that is this file already is never loaded again
    await V.p.ev(`(avStep.sent = null, avStep.want = null, TS.ready = false, tsFrame().setAttribute('src', artSrc(AV.slug, AV.at)), true)`);
    await V.p.ev(FRAMES);
    await V.p.ev(`(window.__sets = 0, tlOpen(${J(N.cancel)}, false), document.activeElement?.blur?.(), avStep.want = { id: ${J(N.trial)}, av: AV, open: TL.open, draft: TL.draft }, TS.ready = false, avStep.land('late'), true)`);
    await V.p.ev(FRAMES);
    assert.equal(await V.p.ev('window.__sets'), 0, 'the plain address is index.html');
    // Show me's own load is on its way from the start
    assert.equal(await V.p.ev(`(avStep.sent = null, avStep.to(${cancel}, { opening: true }), avStep.sent?.file)`), 'faq.html', "Show me's page is on its way");
  });
  await sub('A6b: where a note is: a path with no view and no frame, or a bare #, says nothing of the view', async () => {
    const V = await tabOf({});
    const vh = (t) => V.p.ev(`avStep.where(${J(t)}).vh`);
    assert.equal(await vh({ subject: { path: 'index.html', point: { x: 1, y: 1 } } }), null, 'an old point note');
    assert.equal(await vh({ subject: { path: 'index.html#', point: { x: 1, y: 1 } } }), null, 'a bare #');
    assert.equal(await vh({ subject: { path: 'index.html', point: { x: 1, y: 1 } }, frame: { hash: '' } }), '', 'a framed one with no view');
    assert.equal(await vh({ subject: { path: 'index.html#a', point: { x: 1, y: 1 } } }), '#a', "its path's");
  });
});
