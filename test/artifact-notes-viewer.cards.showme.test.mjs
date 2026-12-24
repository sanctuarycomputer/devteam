// kit-145's viewer in headless Chrome, as test/artifact-notes-viewer.test.mjs: the Hand over test's subtests A11 to A21.
// kit-1239: split from test/artifact-notes-viewer.test.mjs, its lines moved byte for byte (the setup lines copied), so
// each file is well under its watchdog at CI's chrome concurrency. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.cards.test.mjs (A14)
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { J, FRAMES, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { ROW, withFrame } from './fixtures/artifact-notes-viewer/kit.mjs';
import { cardsWorld } from './lib/kit-1209-artifact-notes-viewer.cards.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

// kit-1005: the page's script runs as apps/dashboard/lib-dist/ modules, the port of the dashboard page's views;
// with no lib-dist/, every test skips locally; under CI the file fails
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const WORLD = oneWorld(async (t) => { const w1 = await cardsWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 2 of 2: A11-A21): A14', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { X, sub, N, text, tabOf, at } = await WORLD(t);
  await sub('A14: Show me from the Threads panel opens the source, the note\'s own file first, its card open', async () => {
    // each lands on its p (kit-273) over #library with the panel open, the page in it when it isn't index.html
    const cases = [
      [N.trial, { at: 'plan-pricing', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fplan-pricing%2Fpricing', 'index.html', 'Draft · live in plan-pricing'],
      [N.cancel, { at: 'kit-9-x', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fkit-9-x%2Fpricing%3Fpath%3Dfaq.html', 'faq.html', 'Draft · live in kit-9-x'],
      [N.plans, { at: 'chore-artifact-pricing', slug: 'pricing' }, '#library?th=open&p=artifact%2Fwt%2Fchore-artifact-pricing%2Fpricing', 'index.html', 'Draft · live in chore-artifact-pricing'],
      [N.onMain, { at: 'main', slug: 'pricing' }, '#library?th=open&p=artifact%2Fmain%2Fpricing', 'index.html', 'Landed on main'],
    ];
    for (const [id, source, head, file, where] of cases) {
      const V = await tabOf({ [id]: withFrame(ROW.C12({ source }), '') }, '#library?th=open');
      await V.soon(`!!document.querySelector('[data-tl-show="${id}"]')`, `the row of ${file} has Show me`);
      const len = await V.p.ev('history.length');
      await V.p.click(`[data-tl-show="${id}"]`);
      await V.soon(`location.hash === ${J(head)} && ${VIEWER_UP} && TS.ready`, `Show me lands on ${head}`);
      assert.equal(await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src).length`), 1, 'one load');
      assert.ok((await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src)[0].src`)).endsWith(`/pricing/${file}`), `the first load is ${file}`);
      assert.equal(await V.p.ev('history.length'), len + 1, 'one entry');
      await V.soon(`TL.open === ${J(id)}`, 'its card open');
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await V.p.ev(`window.__loads.filter((l) => l.id === 'av-frame' && l.src).length`), 1, 'still one load');
      assert.ok((await V.p.ev(text('#av-where'))).startsWith(where), `the version pill names ${where}`);
    }
    const V = await tabOf({ [N.annual]: withFrame(ROW.C12(), '#annual') }, '#library?th=open');
    await V.p.click(`[data-tl-show="${N.annual}"]`);
    await V.soon(`${VIEWER_UP} && TS.ready && TS.hash === '#annual'`, 'a frame.hash #annual note lands on #annual');
    const W = await tabOf({ [N.trial]: withFrame(ROW.C12({ source: null }), '') }, '#library?th=open');
    await W.p.click(`[data-tl-show="${N.trial}"]`);
    await W.soon(`location.hash === '#library?th=open&p=artifact%2Fmain%2Fpricing' && ${VIEWER_UP} && TS.ready`, 'source null: main');
    assert.ok(await W.settle(`/Showing main: the version with the change is gone\\./.test(${text('#tl-card')})`, 4000), 'the card says so');
    await W.p.ev(`(tlClose(), tlOpen(${J(N.trial)}, false), true)`);
    await W.p.ev(FRAMES);
    assert.doesNotMatch(await W.p.ev(text('#tl-card')), /Showing main/, 'opened again, it does not');
    // the panel's thread route open on another thread: Show me still lands its card
    const X = await tabOf({ [N.trial]: withFrame(ROW.C12(), '') , [N.plans]: withFrame(ROW.C12(), '') }, '#library?th=open');
    await X.soon(`!!document.querySelector('[data-tl-show="${N.trial}"]')`, 'the rows');
    // (the head's thread is put back by the route as it ends: no move of the owner's)
    await X.p.ev(`(thGo({ th: 'open', t: ${J(N.plans)} }), true)`);
    await X.soon(`TH.t === ${J(N.plans)} && TL.open === ${J(N.plans)}`, 'setup: the head names a thread');
    await X.p.ev(`(tlOpen(${J(N.trial)}, false), avShowMe(${J(N.trial)}), true)`);
    await X.soon(`TL.open === ${J(N.trial)} && TS.ready && TS.at === 'plan-pricing'`, "another card open: Show me's own card lands");
  });

});
