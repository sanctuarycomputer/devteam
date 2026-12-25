// The reminder when the viewer closes with notes nobody handed over (kit-148), and the thread code's
// third waiting value, 'session' (spec §Acceptance checks R1-R12). Headless Chrome against a real
// dashboard on a project of its own, on kit-141's harness (fixtures/artifact-viewer/harness.mjs),
// skipped where Chrome can't be driven. Each version of viewer-a the cases use is a plain draft folder
// under the fixture's .worktrees/<w>/, with notes made by the real CLI as the owner.
// kit-1206: split from test/artifact-handover-reminder.test.mjs (R13, R5, R5b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, J } from './fixtures/artifact-viewer/harness.mjs';
import { world, REMIND } from './lib/kit-1206-artifact-handover-reminder.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['rem-busy', 'rem-hold', 'rem-u1', 'rem-u2'] }, (t) => harness(t, 'artifact-handover-reminder')); return { ...w1 }; }, SKIP);

test('the reminder on close, and notes with a session (part 7 of 16: R13)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openW, wrap, pressArmed, closeBy, shownSoon, SAMPLE, SAMPLED, CLOSE_NOW, STUB, VIEW, clear } = await WORLD(t);
  for (const [w, h] of [[1280, 800], [375, 700]]) {
    await sub(`R13a: at ${w} px the held words clear the card's buttons`, async () => {
      const V = await visit('#library', { width: w, height: h });
      await openW(V, 'rem-busy');
      await wrap(V);
      await V.p.ev(`${STUB} void 0`);
      await V.p.ev(SAMPLE);
      // one real press on the card's Hand over as it appears (as R4b (a))
      const at = await V.p.ev(`(() => { ${CLOSE_NOW} const b = document.getElementById('av-remind-hand'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, shown: ${REMIND}, top: !!document.elementFromPoint(x, y)?.closest('#av-remind-hand') }; })()`);
      assert.ok(at.shown && at.top, `setup: R13a ${w} the card came up with its Hand over bare (${J(at)})`);
      await V.p.clickAt(at.x, at.y);
      await V.settle("(() => { const e = document.getElementById('av-held'); return !!e && !e.hidden && e.textContent === 'That moved just now. Press again in a second.'; })()", 2000);
      await new Promise((r) => setTimeout(r, 1500));
      clear(await V.p.ev(SAMPLED), 'av-held', 'the held words', w);
      assert.deepEqual(await V.p.ev("window.__posts.filter((p) => p.action === 'artifact-handoff')"), [], 'setup: R13a the held press posted nothing');
    });
    await sub(`R13b: at ${w} px View only's words, up as the card comes, clear its buttons`, async () => {
      const W = await visit('#library', { width: w, height: h });
      await openW(W, 'rem-busy');
      await wrap(W);
      await W.p.ev(VIEW);
      await W.p.ev(SAMPLE);
      // View only's words up, as a press on the bar's Hand over shows them; then the close, and the card under them
      await W.p.ev(`viewToast(); ${CLOSE_NOW} void 0`);
      await shownSoon(W, `R13b ${w}`);
      await new Promise((r) => setTimeout(r, 1000));
      clear(await W.p.ev(SAMPLED), 'view-only-toast', "View only's words", w);
    });
    await sub(`R13c: at ${w} px View only's words, pressed on the card, clear its buttons`, async () => {
      const W = await visit('#library', { width: w, height: h });
      await openW(W, 'rem-busy');
      await closeBy(W, 'back');
      await shownSoon(W, `R13c ${w}`);
      await wrap(W);
      await W.p.ev(VIEW);
      await W.p.ev(SAMPLE);
      await pressArmed(W, 'av-remind-hand');
      await W.settle("document.getElementById('view-only-toast')?.hidden === false", 2000);
      await new Promise((r) => setTimeout(r, 1500));
      clear(await W.p.ev(SAMPLED), 'view-only-toast', "View only's words", w);
      assert.deepEqual(await W.p.ev("window.__posts.filter((p) => p.action === 'artifact-handoff')"), [], 'setup: R13c view only posted nothing');
    });
  }
});

test('the reminder on close, and notes with a session (part 8 of 16: R5)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, visit, sub, note, V_HOLD, openW, hasThreads, wrap, pressId, pressArmed, closeBy, shownSoon, notShown } = await WORLD(t);
  // R5: I'll come back (kit-148's Not now, kit-937) holds; a new note shows it again; Hand over ends the hold; a reload ends it; no storage.
  await sub("R5: I'll come back and the hold", async () => {
    let V = await visit('#library');
    await openW(V, 'rem-hold');
    await closeBy(V, 'back');
    await shownSoon(V, 'R5 first');
    await pressId(V, 'av-remind-later');
    await V.settle(`!${REMIND}`, 2000);
    assert.equal(await V.p.ev(REMIND), false, "R5: I'll come back hides it");
    await openW(V, 'rem-hold');
    await closeBy(V, 'back');
    await notShown(V, 'R5 held');
    const C = note('rem-hold', 'Note 3 on rem-hold');
    await hasThreads(V, [C]);
    await openW(V, 'rem-hold');
    await closeBy(V, 'back');
    let s = await shownSoon(V, 'R5 a new note');
    assert.match(s.tx, /^3 notes on Viewer A aren't handed over\./, 'R5: a new note');
    await pressId(V, 'av-remind-later');
    await openW(V, 'rem-hold');
    await wrap(V);
    await pressArmed(V, 'av-handover');
    await V.soon(`${J([...V_HOLD, C])}.every((id) => TL.threads.find((t) => t.id === id)?.handed)`, 'R5: handed from the bar');
    F.owner(['thread', 'say', V_HOLD[0], 'Not quite: bigger still']);
    // (read now, not at the page's next 5 s poll)
    await V.p.ev('tlRefresh(); void 0');
    await V.soon(`TL.threads.find((t) => t.id === ${J(V_HOLD[0])})?.handed == null`, 'R5: the reply sent A back');
    await closeBy(V, 'back');
    s = await shownSoon(V, 'R5 sent back');
    assert.match(s.tx, /^1 note on Viewer A isn't handed over\./, 'R5: the note sent back');
    assert.deepEqual(await V.p.ev("[...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => /remind/i.test(k))"), [], 'R5: nothing stored');
    await pressId(V, 'av-remind-later');
    await V.reload();
    await openW(V, 'rem-hold');
    await closeBy(V, 'back');
    await shownSoon(V, 'R5 after a reload');
  });
});

test('the reminder on close, and notes with a session (part 9 of 16: R5b)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openW, pressId, closeBy, shownSoon, notShown } = await WORLD(t);
  // R5b: a second I'll come back on another version of the artifact adds to the hold, never replaces it.
  await sub('R5b: the hold adds up across versions', async () => {
    const V = await visit('#library');
    await openW(V, 'rem-u1');
    await closeBy(V, 'back');
    await shownSoon(V, 'R5b first');
    await pressId(V, 'av-remind-later');
    await openW(V, 'rem-u2');
    await closeBy(V, 'back');
    await shownSoon(V, 'R5b the other version');
    await pressId(V, 'av-remind-later');
    await openW(V, 'rem-u1');
    await closeBy(V, 'back');
    await notShown(V, 'R5b the first version, still held');
  });
});
