// The reminder when the viewer closes with notes nobody handed over (kit-148), and the thread code's
// third waiting value, 'session' (spec §Acceptance checks R1-R12). Headless Chrome against a real
// dashboard on a project of its own, on kit-141's harness (fixtures/artifact-viewer/harness.mjs),
// skipped where Chrome can't be driven. Each version of viewer-a the cases use is a plain draft folder
// under the fixture's .worktrees/<w>/, with notes made by the real CLI as the owner.
// kit-1206: split from test/artifact-handover-reminder.test.mjs (R1 (asks), R1 (shows), R2, R3)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { harness, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { world } from './lib/kit-1206-artifact-handover-reminder.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['plan-rem', 'rem-one', 'rem-x', 'ch-01-tidy-docs', 'plan-gone', 'rem-quiet'] }, (t) => harness(t, 'artifact-handover-reminder')); return { ...w1 }; }, SKIP);

test('the reminder on close, and notes with a session (part 1 of 16: R1 (asks))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, V_REM, openW, hasThreads, notShown, ASK } = await WORLD(t);
  for (const kind of ['x', 'escape-dash', 'escape-frame', 'scrim']) {
    await sub(`R1: ${kind} asks first (kit-937), no card`, async () => {
      const V = await visit('#library');
      await openW(V, 'plan-rem');
      await hasThreads(V, V_REM);
      await V.close(kind);
      await V.settle(ASK, 3000);
      assert.equal(await V.p.ev(ASK), true, `R1 ${kind}: #av-ask is shown`);
      assert.equal(await V.p.ev(VIEWER_UP), true, `R1 ${kind}: the viewer stays open`);
      await notShown(V, `R1 ${kind}`);
    });
  }
});

test('the reminder on close, and notes with a session (part 2 of 16: R1 (shows))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, V_REM, openW, hasThreads, closeBy, shownSoon, TWO_REM } = await WORLD(t);
  for (const kind of ['back', 'link']) {
    await sub(`R1: ${kind} shows the reminder`, async () => {
      const V = await visit('#library');
      await openW(V, 'plan-rem');
      await hasThreads(V, V_REM);
      await closeBy(V, kind);
      const s = await shownSoon(V, `R1 ${kind}`);
      assert.equal(s.tx, TWO_REM, `R1 ${kind}: the words`);
      assert.deepEqual([s.role, s.live], ['status', 'polite'], `R1 ${kind}: role status, aria-live polite`);
      assert.deepEqual([s.later, s.hand], ["I'll come back", 'Hand over to plan-rem'], `R1 ${kind}: the buttons`);
      assert.equal(s.focusIn, false, `R1 ${kind}: the focus is not in the reminder`);
    });
  }
});

test('the reminder on close, and notes with a session (part 3 of 16: R2)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, T, visit, sub, openW, closeBy, shownSoon } = await WORLD(t);
  // R2: one note, and the supervisor as recipient.
  // (From here each case closes by Back, a close the page can't stop: the card's own cases; kit-937.)
  await sub('R2: one note, and the supervisor', async () => {
    const V = await visit('#library');
    await openW(V, 'rem-one');
    await closeBy(V, 'back');
    let s = await shownSoon(V, 'R2 one');
    assert.equal(s.tx, "1 note on Viewer A isn't handed over. The supervisor won't start on it until you do.", 'R2: one note, the supervisor');
    assert.equal(s.hand, 'Hand over to the supervisor', 'R2: the button names the supervisor');
    await openW(V, 'rem-x');
    await closeBy(V, 'back');
    s = await shownSoon(V, 'R2 two');
    assert.equal(s.tx, "2 notes on Viewer A aren't handed over. The supervisor won't start on them until you do.", 'R2: two notes, the supervisor');
    // a ticket in the graph (the harness's TK) with its worktree: that ticket's session
    await openW(V, 'ch-01-tidy-docs');
    await closeBy(V, 'back');
    s = await shownSoon(V, 'R2 a ticket');
    assert.equal(s.tx, "2 notes on Viewer A aren't handed over. ch-01-tidy-docs, the session drawing it, won't start on them until you do.", 'R2: a ticket worktree');
    assert.equal(s.hand, 'Hand over to ch-01-tidy-docs', 'R2: the button names the ticket');
    // a planner whose worktree is gone (the Library no longer lists it): the supervisor
    await openW(V, 'plan-gone');
    fs.rmSync(path.join(F.old, '.worktrees', 'plan-gone'), { recursive: true, force: true });
    // the dashboard serves a finished data build again for 20 s unless the log moves (DATA_REUSE_MS, dataEpoch), and
    // a folder removed moves nothing: a line in the log (the harness's own thread T, which no case here reads) makes
    // the page's next read a fresh build, not one up to 20 s old
    F.owner(['thread', 'say', T, 'The Library reads again']);
    await V.soon("!(DATA?.library?.artifacts ?? []).some((x) => x.at === 'plan-gone')", 'setup: the Library no longer lists plan-gone');
    await closeBy(V, 'back');
    s = await shownSoon(V, 'R2 a planner gone');
    assert.equal(s.tx, "2 notes on Viewer A aren't handed over. The supervisor won't start on them until you do.", 'R2: a planner whose worktree is gone');
  });
});

test('the reminder on close, and notes with a session (part 4 of 16: R3)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, draft, note, V_QUIET, openW, over, closeBy, notShown } = await WORLD(t);
  // R3: nothing open (handed, resolved, to check), and an artifact with no notes: no card.
  await sub('R3: nothing open shows nothing', async () => {
    const V = await visit('#library');
    const at = new Date().toISOString();
    await over(V, V_QUIET[0], { handed: { to: 'supervisor', at }, waiting: 'session', with: 'supervisor' });
    await over(V, V_QUIET[1], { status: 'resolved', outcome: 'done' });
    await over(V, V_QUIET[2], { check: 'addressed', addressed: { by: 'supervisor', at, note: 'The button is primary now', sha: null, draft: null }, waiting: 'owner' });
    await openW(V, 'rem-quiet');
    await closeBy(V, 'back');
    await notShown(V, 'R3 handed, resolved, to check');
    await V.open('#artifact/main/viewer-b');
    await closeBy(V, 'back');
    await notShown(V, 'R3 viewer-b, no notes');
  });
});
