// The ask before a close (kit-937, spec §Acceptance checks A1-A7): closing the viewer by a way it owns (X, a
// click on the scrim, Escape from the dashboard or from the frame) while the bar's Hand over (N) names notes
// nobody handed over keeps the viewer up and asks first (#av-ask). Headless Chrome against a real dashboard
// on kit-141's harness (fixtures/artifact-viewer/harness.mjs), skipped where Chrome can't be driven.
//
// A1 is the owner's own path (u-20261126-001926632-owner): the dashboard inside hub.html's project frame, a
// two-page artifact landed on main with open notes, in-frame link moves and a link back, then each close. The
// hub frames only dashboards on the ports it scans (its page's frame-src), so a second dashboard of the
// fixture runs on one of them, and the hub the first one serves (the block's hub port) frames it.
// kit-1206: split from test/artifact-close-ask.test.mjs (A1 (x, scrim), A1 (escape-dash, escape-frame), A1 Back)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, CLOSED } from './fixtures/artifact-viewer/harness.mjs';
import { world, hub, REMIND, CARD, BUTTONS } from './lib/kit-1206-artifact-close-ask.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: [] }, (t) => harness(t, 'artifact-close-ask')); const w2 = await hub(t, { make: [] }, (t) => harness(t, 'artifact-close-ask'), { ...w1 }); return { ...w1, ...w2 }; }, SKIP);

test('the ask before a close (part 1 of 15: A1 (x, scrim))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { sub, MAIN, openAt, askedBy, MAIN_TX, inHub, moves } = await WORLD(t);
  for (const kind of ['x', 'scrim']) {
    await sub(`A1: in the hub's frame, ${kind} after in-frame moves asks first`, async () => {
      const V = await inHub();
      assert.equal(await V.p.ev('window !== top'), true, "setup: the dashboard is in the hub's frame");
      await openAt(V, 'main', MAIN);
      await moves(V);
      const s = await askedBy(V, kind, `A1 ${kind}`);
      assert.equal(s.up, true, `A1 ${kind}: the viewer stays open`);
      assert.deepEqual([s.role, s.modal], ['alertdialog', 'true'], `A1 ${kind}: role alertdialog, aria-modal`);
      assert.equal(s.head, 'Close without handing over?', `A1 ${kind}: its heading`);
      assert.equal(s.tx, MAIN_TX, `A1 ${kind}: its words`);
      assert.deepEqual(s.buttons, BUTTONS, `A1 ${kind}: its buttons`);
      assert.equal(s.focus, 'av-ask-keep', `A1 ${kind}: the focus on its first button`);
      // Tab and Shift+Tab go round inside it
      const seen = [];
      for (let i = 0; i < 4; i++) { await V.p.key('Tab'); seen.push(await V.p.ev('document.activeElement?.id ?? null')); }
      await V.p.key('Tab', 8);
      seen.push(await V.p.ev('document.activeElement?.id ?? null'));
      assert.deepEqual(seen, ['av-ask-later', 'av-ask-hand', 'av-ask-keep', 'av-ask-later', 'av-ask-keep'], `A1 ${kind}: the focus kept inside`);
    });
  }
});

test('the ask before a close (part 2 of 15: A1 (escape-dash, escape-frame))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { sub, MAIN, openAt, askedBy, MAIN_TX, inHub, moves } = await WORLD(t);
  for (const kind of ['escape-dash', 'escape-frame']) {
    await sub(`A1: in the hub's frame, ${kind} after in-frame moves asks first`, async () => {
      const V = await inHub();
      assert.equal(await V.p.ev('window !== top'), true, "setup: the dashboard is in the hub's frame");
      await openAt(V, 'main', MAIN);
      await moves(V);
      const s = await askedBy(V, kind, `A1 ${kind}`);
      assert.equal(s.up, true, `A1 ${kind}: the viewer stays open`);
      assert.deepEqual([s.role, s.modal], ['alertdialog', 'true'], `A1 ${kind}: role alertdialog, aria-modal`);
      assert.equal(s.head, 'Close without handing over?', `A1 ${kind}: its heading`);
      assert.equal(s.tx, MAIN_TX, `A1 ${kind}: its words`);
      assert.deepEqual(s.buttons, BUTTONS, `A1 ${kind}: its buttons`);
      assert.equal(s.focus, 'av-ask-keep', `A1 ${kind}: the focus on its first button`);
      // Tab and Shift+Tab go round inside it
      const seen = [];
      for (let i = 0; i < 4; i++) { await V.p.key('Tab'); seen.push(await V.p.ev('document.activeElement?.id ?? null')); }
      await V.p.key('Tab', 8);
      seen.push(await V.p.ev('document.activeElement?.id ?? null'));
      assert.deepEqual(seen, ['av-ask-later', 'av-ask-hand', 'av-ask-keep', 'av-ask-later', 'av-ask-keep'], `A1 ${kind}: the focus kept inside`);
    });
  }
});

test('the ask before a close (part 3 of 15: A1 Back)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { sub, MAIN, openAt, noAsk, inHub } = await WORLD(t);
  await sub("A1: in the hub's frame, Back with no move closes and shows kit-148's card", async () => {
    const V = await inHub();
    await openAt(V, 'main', MAIN);
    await V.p.ev('history.back(); void 0');
    await V.settle(CLOSED, 3000);
    assert.equal(await V.p.ev(CLOSED), true, 'A1 back: the viewer closed');
    await V.settle(REMIND, 3000);
    const c = await V.p.ev(CARD);
    assert.ok(c.shown, "A1 back: kit-148's card is shown");
    assert.equal(c.later, "I'll come back", "A1 back: the card's I'll come back");
    await noAsk(V, 'A1 back');
  });
});
