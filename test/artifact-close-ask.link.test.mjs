// The ask before a close (kit-937, spec §Acceptance checks A1-A7): closing the viewer by a way it owns (X, a
// click on the scrim, Escape from the dashboard or from the frame) while the bar's Hand over (N) names notes
// nobody handed over keeps the viewer up and asks first (#av-ask). Headless Chrome against a real dashboard
// on kit-141's harness (fixtures/artifact-viewer/harness.mjs), skipped where Chrome can't be driven.
//
// A1 is the owner's own path (u-20261126-001926632-owner): the dashboard inside hub.html's project frame, a
// two-page artifact landed on main with open notes, in-frame link moves and a link back, then each close. The
// hub frames only dashboards on the ports it scans (its page's frame-src), so a second dashboard of the
// fixture runs on one of them, and the hub the first one serves (the block's hub port) frames it.
// kit-1206: split from test/artifact-close-ask.test.mjs (A6, A8, A7, A7 (view only), A7 (375 px))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, J, FRAMES, VIEWER_UP, CLOSED } from './fixtures/artifact-viewer/harness.mjs';
import { world, ASK, REMIND, CARD, POSTS } from './lib/kit-1206-artifact-close-ask.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['ask-keep', 'ask-focus', 'ask-narrow', 'ask-vo'] }, (t) => harness(t, 'artifact-close-ask')); return { ...w1 }; }, SKIP);

test('the ask before a close (part 11 of 15: A6)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { PV, visit, sub, MAIN, openAt, pressId, noAsk, noCard } = await WORLD(t);
  // ---- A6: a close the page can't stop, and a viewer replaced ----
  await sub("A6: a link closes at once and shows kit-148's card with I'll come back, which holds; another artifact or a preview asks nothing", async () => {
    const V = await visit('#library');
    await openAt(V, 'main', MAIN);
    await V.p.ev("location.hash = '#board'; void 0");
    await V.settle(CLOSED, 3000);
    assert.equal(await V.p.ev(CLOSED), true, 'A6 link: the viewer closed');
    await V.settle(REMIND, 3000);
    const c = await V.p.ev(CARD);
    assert.ok(c.shown, "A6 link: kit-148's card");
    assert.equal(c.later, "I'll come back", "A6 link: its I'll come back");
    await pressId(V, 'av-remind-later');
    await openAt(V, 'main');
    await V.close('x');
    await V.closedOn('#board', "A6: held by the card's I'll come back");
    await noAsk(V, 'A6 held');
    const W = await visit('#library');
    await openAt(W, 'ask-narrow');
    await W.open('#artifact/main/viewer-b');
    await noAsk(W, 'A6 another artifact');
    await noCard(W, 'A6 another artifact');
    await W.open(PV);
    await noAsk(W, 'A6 a preview');
    await noCard(W, 'A6 a preview');
  });
});

test('the ask before a close (part 12 of 15: A8)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, pressId, askedBy, INSIDE, ON } = await WORLD(t);
  for (const how of ['text', 'body']) {
    await sub(`A8: with the ask up, ${how === 'text' ? 'a click on its text' : 'the focus sent to the page body'} leaves the focus inside #av-ask`, async () => {
      const V = await visit('#library');
      await openAt(V, 'ask-focus');
      await askedBy(V, 'x', `A8 ${how}`);
      await V.p.ev("window.__left = []; document.getElementById('av-ask').addEventListener('focusout', (e) => window.__left.push(e.relatedTarget?.id || e.relatedTarget?.tagName || null)); void 0");
      if (how === 'text') await pressId(V, 'av-ask-tx');
      else await V.p.ev('document.activeElement.blur(); void 0');
      assert.ok((await V.p.ev('window.__left.length')) > 0, `setup: A8 ${how} took the focus off the ask's button`);
      await V.settle(INSIDE, 1000);
      await V.p.ev(FRAMES);
      assert.equal(await V.p.ev(ASK), true, `A8 ${how}: the ask stays`);
      assert.equal(await V.p.ev(INSIDE), true, `A8 ${how}: the focus back inside #av-ask (it is on ${await V.p.ev(ON)})`);
    });
  }
});

test('the ask before a close (part 13 of 15: A7)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { PV, visit, sub, noAsk } = await WORLD(t);
  // ---- A7: nothing to ask about, view only, and 375 px ----
  await sub('A7: no open notes, all handed or a preview: no ask, the viewer closes', async () => {
    const V = await visit('#library');
    // viewer-b has no notes; viewer-a's two are handed over (the harness)
    for (const head of ['#artifact/main/viewer-b', '#artifact/main/viewer-a', PV]) {
      await V.open(head);
      await V.close('x');
      await V.closedOn('#library', `A7 ${head}`);
      await noAsk(V, `A7 ${head}`);
    }
  });
});

test('the ask before a close (part 14 of 15: A7 (view only))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, wrap, pressId, pressArmed, askedBy } = await WORLD(t);
  await sub("A7: view only gets the ask; Hand over and close says View only's words and hands nothing over; the other two work", async () => {
    const V = await visit('#library');
    await wrap(V);
    // (kept at view through the page's polls, as kit-145's A24 does)
    await V.p.ev("window.__vo = viewOnly; viewOnly = () => window.__vo('view'); viewOnly(); void 0");
    await V.soon("document.body.classList.contains('view-only')", 'setup: A7 view only');
    await openAt(V, 'ask-vo');
    await askedBy(V, 'x', 'A7 view only');
    await pressArmed(V, 'av-ask-hand');
    await V.settle("document.getElementById('view-only-toast')?.textContent === 'View only: you can look, but not change anything'", 2000);
    assert.equal(await V.p.ev("document.getElementById('view-only-toast')?.hidden === false && document.getElementById('view-only-toast').textContent"), 'View only: you can look, but not change anything', "A7: View only's words");
    assert.deepEqual(await V.p.ev(POSTS), [], 'A7: view only hands nothing over');
    assert.equal(await V.p.ev(`${ASK} && ${VIEWER_UP}`), true, 'A7: the ask and the viewer stay');
    await pressId(V, 'av-ask-keep');
    await V.settle(`!${ASK}`, 2000);
    assert.equal(await V.p.ev(`!${ASK} && ${VIEWER_UP}`), true, 'A7 view only: Keep annotating works');
    await askedBy(V, 'x', 'A7 view only again');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A7 view only: I'll come back closes");
  });
});

test('the ask before a close (part 15 of 15: A7 (375 px))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, askedBy } = await WORLD(t);
  await sub('A7: at 375 px the ask fits, with no horizontal scroll', async () => {
    const V = await visit('#library', { width: 375, height: 700 });
    await openAt(V, 'ask-narrow');
    await askedBy(V, 'x', 'A7 375');
    const box = await V.p.ev("(() => { const r = document.querySelector('#av-ask .av-ask-in').getBoundingClientRect(); const b = [...document.querySelectorAll('#av-ask button')].map((x) => x.getBoundingClientRect()); return { l: r.left, r: r.right, w: innerWidth, sw: document.scrollingElement.scrollWidth, bl: Math.min(...b.map((x) => x.left)), br: Math.max(...b.map((x) => x.right)) }; })()");
    assert.ok(box.l >= 0 && box.r <= box.w && box.bl >= box.l && box.br <= box.r, `A7: the ask ${J(box)} inside the window`);
    assert.ok(box.sw <= box.w, `A7: no horizontal scroll (${J(box)})`);
  });
});
