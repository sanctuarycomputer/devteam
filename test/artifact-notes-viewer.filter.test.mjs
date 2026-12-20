// kit-145: the viewer's Hand over, the note stepper, to-check cards, the picture and Show me. The
// viewer reads kit-143's note fields from /api/threads and draws them; it computes no state and no
// version of its own. Checked in headless Chrome on the kit-141 harness
// (fixtures/artifact-viewer/harness.mjs) with an artifact of this file's own, `pricing`, written by the
// test (on main and in three worktrees); /api/threads and the two new actions stubbed in the page from
// kit-143's fixture rows (the view block of test/fixtures/artifact-notes/<case>/expected.json: what
// /api/threads gives once kit-144 folds the marks); the pictures planted where kit-147's /api/shot/ route
// reads them. The lens's arrow keys are checked in vm. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.test.mjs (A3-A6)
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES } from './fixtures/artifact-viewer/harness.mjs';
import { ADDR, ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';
import { viewerWorld } from './lib/kit-1209-artifact-notes-viewer.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

// kit-1005: the page's script runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's views;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const WORLD = oneWorld(async (t) => { const w1 = await viewerWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// --- the viewer, in Chrome ---------------------------------------------------------------------------
test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 1 of 2: A1-A10): A3-A6', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, text, has, tabOf, stepTo } = await WORLD(t);
  await sub('A3: the filter starts on To check once any exist, Open and All on choice, kept in localStorage', async () => {
    const V = await tabOf({ [N.trial]: ROW.C12(), [N.plans]: ROW.C20(), [N.cancel]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-filter', 'the stepper');
    assert.equal(await V.p.ev(`document.getElementById('av-filter').value`), 'check', 'To check by default once any exist');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 1', 'one note to check, none current');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(await V.p.ev(`localStorage.getItem('devteam.notes.filter')`), '"all"', 'the choice kept');
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 3', 'All: every open note');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'open'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert.equal(await V.p.ev(text('#av-stepn')), '– / 2', 'Open: the open and handed notes');
    await V.p.ev(`(() => { const s = document.getElementById('av-filter'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await V.reload();
    await V.rows({ [N.trial]: ROW.C12(), [N.plans]: ROW.C20(), [N.cancel]: ROW.C20() });
    await openAt(V, AV_WT, 'plan-pricing');
    assert.equal(await V.p.ev(`document.getElementById('av-filter').value`), 'all', 'a reload keeps All');
    const W = await tabOf({ [N.trial]: ROW.C20() });
    await openAt(W, AV_WT, 'plan-pricing');
    assert.equal(await W.p.ev(`document.getElementById('av-filter')?.value`), 'open', 'with none to check, Open');
  });

  await sub('A3b: the version Show me opened holds the note whose change is there', async () => {
    const V = await tabOf({ [N.onMain]: withFrame(ROW.C9(), '') }, '#library?th=open');
    await V.soon(`!!document.querySelector('[data-tl-show="${N.onMain}"]')`, 'the row has Show me');
    await V.p.click(`[data-tl-show="${N.onMain}"]`);
    await V.soon(`location.hash === '#library?th=open&p=artifact%2Fwt%2Fchore-artifact-pricing%2Fpricing' && TS.ready`, 'Show me opened the chore draft');
    await has(V, '#av-step', 'the stepper on the chore draft');
    assert.deepEqual(await V.p.ev(`[document.getElementById('av-filter').value, ${text('#av-stepn')}]`), ['check', '1 / 1'], 'the note to check, current');
  });


  await sub('A4: a step to a note on another file sets the frame\'s src, posts scroll-to and opens the card', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12({ addressed: ADDR({ note: 'The cancel answer is one line', sha: null, draft: null }) }), '') });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.trial)}`, 'the first step opens the first note');
    const before = await V.p.ev('window.__tsPosts.length');
    await V.p.click('#av-next');
    await V.soon(`(tsFrame().getAttribute('src') || '').endsWith('/pricing/faq.html')`, "the frame's src is faq.html");
    await V.soon(`TS.ready && TS.path === 'faq.html' && window.__tsPosts.slice(${before}).some((m) => m.type === 'scroll-to' && m.anchor && m.anchor.selector === '#q-cancel')`, 'scroll-to the note\'s anchor');
    assert.ok(await V.settle(`TL.open === ${J(N.cancel)} && !document.getElementById('tl-card').hidden`, 4000), 'its card open');
    // another file with a view hash: back on index.html, then the step to faq.html carries #x
    const W = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.cancel]: withFrame(ROW.C12(), '#x') });
    await openAt(W, AV_WT, 'plan-pricing');
    await stepTo(W, N.cancel);
    await W.soon(`(tsFrame().getAttribute('src') || '').endsWith('/pricing/faq.html#x')`, 'src ends /faq.html#x');
  });

  await sub('A5: a step on the same file to another view posts go, with no load', async () => {
    const V = await tabOf({ [N.trial]: withFrame(ROW.C12(), ''), [N.annual]: withFrame(ROW.C12(), '#annual'), [N.pointAnnual]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await V.p.click('#av-next');
    await V.soon(`TL.open === ${J(N.trial)}`, 'on the trial note');
    const loads = await V.p.ev('window.__loads.length'), k = await V.p.ev('window.__tsPosts.length');
    await V.p.click('#av-next');
    await V.soon(`window.__tsPosts.slice(${k}).some((m) => m.type === 'go' && m.hash === '#annual')`, 'go #annual posted');
    await V.soon(`TS.hash === '#annual'`, 'the frame on #annual');
    assert.equal(await V.p.ev('window.__loads.length'), loads, 'no load');
    // back to the default view (the trial note, frame.hash ''), then the point-only note on index.html#annual
    await stepTo(V, N.trial);
    await V.soon(`TS.hash === ''`, 'setup: back on the default view');
    const k2 = await V.p.ev('window.__tsPosts.length');
    // straight to it, past the annual price's own #annual
    await V.p.ev(`(avStep.to(TL.threads.find((t) => t.id === ${J(N.pointAnnual)})), true)`);
    await V.soon(`window.__tsPosts.slice(${k2}).some((m) => m.type === 'go' && m.hash === '#annual')`, "the point note's hash, read from its path: go #annual");
  });

  await sub('A6: an empty view hash resets to the plain file; an element note with no frame never moves the hash', async () => {
    const V = await tabOf({ [N.annual]: withFrame(ROW.C12(), '#annual'), [N.trial]: withFrame(ROW.C12(), ''), [N.monthly]: ROW.C12() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-next', 'the stepper');
    await stepTo(V, N.annual);
    await V.soon(`TS.hash === '#annual'`, 'setup: on #annual');
    await stepTo(V, N.trial);
    await V.soon(`/\\/pricing\\/index\\.html$/.test(tsFrame().getAttribute('src') || '')`, 'the plain file loaded');
    await stepTo(V, N.annual);
    await V.soon(`TS.hash === '#annual' && TS.ready`, 'setup: on #annual again');
    const k = await V.p.ev('window.__tsPosts.length'), loads = await V.p.ev('window.__loads.length');
    await stepTo(V, N.monthly);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev(`[window.__tsPosts.slice(${k}).filter((m) => m.type === 'go').length, window.__loads.length - ${loads}, TS.hash]`), [0, 0, '#annual'], 'no go, no load, the hash kept for a note with no frame');
  });

});
