// kit-145: the viewer's Hand over, the note stepper, to-check cards, the picture and Show me. The
// viewer reads kit-143's note fields from /api/threads and draws them; it computes no state and no
// version of its own. Checked in headless Chrome on the kit-141 harness
// (fixtures/artifact-viewer/harness.mjs) with an artifact of this file's own, `pricing`, written by the
// test (on main and in three worktrees); /api/threads and the two new actions stubbed in the page from
// kit-143's fixture rows (the view block of test/fixtures/artifact-notes/<case>/expected.json: what
// /api/threads gives once kit-144 folds the marks); the pictures planted where kit-147's /api/shot/ route
// reads them. The lens's arrow keys are checked in vm. Skipped where Chrome can't be driven, as the kit's
// other Chrome tests are.
// kit-1209: split from test/artifact-notes-viewer.test.mjs (G4b, G4d)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { J } from './fixtures/artifact-viewer/harness.mjs';
import { ROW } from './fixtures/artifact-notes-viewer/kit.mjs';
import { viewerWorld } from './lib/kit-1209-artifact-notes-viewer.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';

const WORLD = oneWorld(async (t) => { const w1 = await viewerWorld(t); return { ...w1 }; }, canDrive ? false : 'needs Chrome and a Node with WebSocket');

// --- the viewer, in Chrome ---------------------------------------------------------------------------
test('the viewer: Hand over, the stepper, the cards, the picture and Show me (part 1 of 2: A1-A10): G4b, G4d', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { sub, N, AV_WT, openAt, shown, text, has, tabOf } = await WORLD(t);
  await sub('G4b: a gone session\'s note counts in Hand over (N), and a press no pane took says where it waits', async () => {
    const V = await tabOf({ [N.trial]: { ...ROW.C1(), with: 'supervisor', waiting: 'supervisor' }, [N.plans]: ROW.C1() });
    await openAt(V, AV_WT, 'plan-pricing');
    await has(V, '#av-handover', 'the gone one is open again');
    assert.equal(await V.p.ev(text('#av-handover')), 'Hand over (1)', 'only the gone session\'s note');
    // its card (kit-148's tCardState): open again, so Hand over again; never With the gone session
    // (at a place the Library doesn't list, as a gone session's isn't: Hand over goes to the supervisor)
    assert.equal(await V.p.ev(`(() => { const t = TL.threads.find((x) => x.id === ${J(N.trial)}); return tCardState({ ...t, subject: { ...t.subject, at: 'plan-went' } }, Date.now()); })()`), 'Not handed over yet. Hand over sends it to the supervisor.', "the gone session's card says to hand it over again");
    const gone = { ...ROW.C1(), with: 'supervisor', waiting: 'supervisor' };
    // each press on a note of its own: the one just pressed is believed handed for 10 s
    for (const [to, words, rows, nobody = false] of [['plan-pricing', 'Not typed: plan-pricing has no pane. It waits in its messages until plan-pricing or the supervisor reads it.', { [N.trial]: gone, [N.plans]: ROW.C1() }], ['supervisor', 'Not typed: the supervisor has no pane. It waits in its messages until it reads them.', { [N.trial]: ROW.C1(), [N.plans]: gone }], ['plan-pricing', 'Not typed: neither plan-pricing nor the supervisor has a pane. It waits in their messages until one of them is back.', { [N.trial]: ROW.C1(), [N.plans]: ROW.C1(), [N.annual]: gone }, true]]) {
      await V.rows(rows);
      assert.ok(await V.settle(`${shown('#av-handover')} && ${text('#av-handover')} === 'Hand over (1)' && !AV.notesBusy`, 4000), `${to}: setup: one note to press`);
      await V.p.ev(`(avNotes.say(''), window.__replies['artifact-handoff'] = { body: { to: ${J(to)}, typed: false, count: 1, nobody: ${nobody} } }, true)`);
      const posts = await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff').length`);
      await V.p.click('#av-handover');
      await V.soon(`window.__posts.filter((x) => x.action === 'artifact-handoff').length === ${posts + 1}`, `${to}: setup: the press posted`);
      assert.ok(await V.settle(`${text('#e-avn')} === ${J(words)}`, 4000), `${to}: it says ${J(await V.p.ev(text('#e-avn')))}`);
    }
  });

  await sub('G4d: the reminder\'s Hand over says the bar\'s line when no pane took it, under With <to>', async () => {
    const V = await tabOf({ [N.trial]: ROW.C20() });
    // each case: the viewer opened on an open note and closed by Back (a close the page can't stop, so kit-148's
    // reminder shows; the X would ask first, kit-937); its Hand over answered typed: false
    for (const [to, words, nobody = false] of [['plan-pricing', 'Not typed: plan-pricing has no pane. It waits in its messages until plan-pricing or the supervisor reads it.'], ['supervisor', 'Not typed: the supervisor has no pane. It waits in its messages until it reads them.'], ['plan-pricing', 'Not typed: neither plan-pricing nor the supervisor has a pane. It waits in their messages until one of them is back.', true]]) {
      await V.rows({ [N.trial]: ROW.C20() });
      await openAt(V, AV_WT, 'plan-pricing');
      await has(V, '#av-handover', `${to}: setup: an open note`);
      await V.p.ev('history.back(); void 0');
      assert.ok(await V.settle(shown('#av-remind'), 4000), `${to}: setup: the reminder shows`);
      assert.equal(await V.p.ev(text('#e-avr')), '', `${to}: a new card shows no line from the one before`);
      await V.p.ev(`(window.__replies['artifact-handoff'] = { body: { to: ${J(to)}, typed: false, count: 1, nobody: ${nobody} } }, true)`);
      const posts = await V.p.ev(`window.__posts.filter((x) => x.action === 'artifact-handoff').length`);
      await V.p.click('#av-remind-hand');
      await V.soon(`window.__posts.filter((x) => x.action === 'artifact-handoff').length === ${posts + 1}`, `${to}: setup: the card's press posted`);
      const got = `[${text('#av-remind .tx')}, ${text('#e-avr')}]`;
      assert.ok(await V.settle(`(([tx, e]) => tx === ${J(`With ${to}`)} && e === ${J(words)})(${got})`, 4000), `${to}: it says ${J(await V.p.ev(got))}`);
    }
  });

});
