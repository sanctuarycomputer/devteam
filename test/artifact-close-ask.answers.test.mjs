// The ask before a close (kit-937, spec §Acceptance checks A1-A7): closing the viewer by a way it owns (X, a
// click on the scrim, Escape from the dashboard or from the frame) while the bar's Hand over (N) names notes
// nobody handed over keeps the viewer up and asks first (#av-ask). Headless Chrome against a real dashboard
// on kit-141's harness (fixtures/artifact-viewer/harness.mjs), skipped where Chrome can't be driven.
//
// A1 is the owner's own path (u-20261126-001926632-owner): the dashboard inside hub.html's project frame, a
// two-page artifact landed on main with open notes, in-frame link moves and a link back, then each close. The
// hub frames only dashboards on the ports it scans (its page's frame-src), so a second dashboard of the
// fixture runs on one of them, and the hub the first one serves (the block's hub port) frames it.
// kit-1206: split from test/artifact-close-ask.test.mjs (A2, A3, A3 (refused), A4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, FRAMES, J, setupWait } from './fixtures/artifact-viewer/harness.mjs';
import { world, ASK, ASKS, REMIND, CARD, POSTS, HELD } from './lib/kit-1206-artifact-close-ask.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


// kit-1940: the page's data as a server still answering from a build before the artifact was made gives it: no row of
// two-pages but those at keep. On until the tab goes; returns once the page has such data. Each /api/view asked is in
// __views, and its answer waits while __viewHold is set, until __viewGo(); no data is read once __dataStop is set.
const unlisted = async (V, keep = []) => {
  await V.p.ev(`(() => { const f = window.fetch.bind(window), held = [];
    window.__views = []; window.__viewHold = false; window.__viewGo = () => { window.__viewHold = false; held.splice(0).forEach((go) => go()); };
    window.fetch = async (u, o) => {
      const view = String(u).startsWith('/api/view?');
      if (view) window.__views.push(new URLSearchParams(String(u).split('?')[1]).get('at'));
      const r = await f(u, o);
      if (view && window.__viewHold) await new Promise((go) => held.push(go));
      if (!String(u).includes('/api/data') || !r.ok) return r;
      if (window.__dataStop) await new Promise(() => {});
      const d = await r.json();
      d.library.artifacts = d.library.artifacts.filter((a) => a.slug !== 'two-pages' || ${J(keep)}.includes(a.at));
      return new Response(JSON.stringify(d), { status: r.status, headers: r.headers });
    }; void load({ force: true }); })()`);
  await V.soon(LISTED(keep), 'setup: the page has data without those rows of two-pages');
};
const LISTED = (keep) => `Array.isArray(DATA.library?.artifacts) && JSON.stringify(DATA.library.artifacts.filter((a) => a.slug === 'two-pages').map((a) => a.at)) === ${J(J(keep))}`;
const BAR = "document.getElementById('av-title').textContent";

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['plan-ask', 'ask-one', 'ask-moved', 'ask-refuse', 'ask-guard'] }, (t) => harness(t, 'artifact-close-ask')); return { ...w1 }; }, SKIP);

test('the ask before a close (part 4 of 15: A2)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, V_PLAN, openAt, pressId, askedBy } = await WORLD(t);
  // ---- A2: the words, by count and recipient ----
  await sub('A2: one note and the supervisor; two and a planner', async () => {
    const V = await visit('#library');
    // Who a draft's notes go to is worked out from the Library's rows (avRecipient), and a dashboard whose builds take
    // over 5 s answers from its last build, so the drafts' rows can come many seconds after the page (kit-1999)
    await setupWait(V.p, `['ask-one', 'plan-ask'].every((at) => DATA.library?.artifacts?.some((a) => a.slug === 'two-pages' && a.at === at && a.title === 'Two pages'))`, "setup: the page's data lists two-pages at ask-one and plan-ask by its title");
    await openAt(V, 'ask-one');
    let s = await askedBy(V, 'x', 'A2 one');
    assert.equal(s.tx, "1 note on Two pages isn't handed over yet. The supervisor won't start on it until you do.", 'A2: one note, the supervisor');
    await pressId(V, 'av-ask-keep');
    await openAt(V, 'plan-ask', V_PLAN);
    s = await askedBy(V, 'x', 'A2 planner');
    assert.equal(s.tx, "2 notes on Two pages aren't handed over yet. plan-ask, the session drawing it, won't start on them until you do.", 'A2: two notes, the draft\'s planner');
  });
});

// kit-1940: the Library's data can be older than the artifact; the bar and the ask name it by its title all the same
test('the ask before a close (kit-1940: A2, not listed yet)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, askedBy } = await WORLD(t);
  // main's count takes in the notes of drafts the page has no row of, so the numbers aren't read
  const named = async (V, what) => {
    await V.settle(`${BAR} === 'Two pages'`, 20000);
    const s = await askedBy(V, 'x', what);
    assert.deepEqual([await V.p.ev(BAR), /^\d+ notes? on (.+) (?:isn't|aren't) handed over yet\./.exec(s.tx)?.[1]], ['Two pages', 'Two pages'], `${what}: the bar and the ask name it by its title: ${s.tx}`);
  };
  for (const [what, at, keep, views] of [
    ['a draft', 'ask-one', [], ['ask-one']],
    ['main', 'main', [], ['main']],
    // another version's row has the title: nothing is asked
    ['main, a draft of it listed,', 'main', ['plan-ask'], []],
  ]) {
    await sub(`A2: ${what} with no row of its own is named by its title, in the bar and in the ask`, async () => {
      const V = await visit('#library');
      await unlisted(V, keep);
      await openAt(V, at);
      await named(V, `A2 ${what}`);
      assert.deepEqual(await V.p.ev('window.__views'), views, `A2 ${what}: /api/view asked no more than it needs`);
      assert.equal(await V.p.ev(LISTED(keep)), true, `setup: A2 ${what} still without its row`);
    });
  }
  await sub('A2: main, a link to it followed while its title is asked for, is named by its title once told', async () => {
    const V = await visit('#library');
    await unlisted(V);
    await V.p.ev('(window.__viewHold = true, true)');
    await openAt(V, 'main');
    await V.soon('window.__views.length > 0', 'setup: A2 the title asked for');
    await V.p.ev("(window.__av = AV, location.hash = '#artifact/main/two-pages', true)");
    await V.soon('AV && AV !== window.__av', 'setup: A2 the same stage routed again');
    // no data read from here on: it is the answer itself that names it, not the next poll
    await V.p.ev('(window.__dataStop = true, window.__viewGo(), true)');
    await named(V, 'A2 routed again');
  });
});

test('the ask before a close (part 5 of 15: A3)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, visit, sub, V_PLAN, openAt, wrap, pressArmed, askedBy, noAsk } = await WORLD(t);
  // ---- A3: Hand over and close ----
  await sub('A3: Hand over and close hands over, then closes as the X does, and the closed page says With <session>', async () => {
    // after a move: the close replaces the entry (kit-141); with none: it steps back
    for (const moved of [false, true]) {
      const V = await visit('#library');
      await openAt(V, moved ? 'ask-moved' : 'plan-ask', moved ? [] : V_PLAN);
      if (moved) await V.frameClick('to-b', 'two-pages/b.html');
      await wrap(V);
      await askedBy(V, 'x', `A3 ${moved ? 'moved' : 'plain'}`);
      const len = await V.before();
      await pressArmed(V, 'av-ask-hand');
      const s = await V.closedOn('#library', `A3 ${moved ? 'after a move' : 'unmoved'}`);
      assert.deepEqual(await V.p.ev(POSTS), [{ slug: 'two-pages', at: moved ? 'ask-moved' : 'plan-ask' }], `A3 ${moved ? 'moved' : 'plain'}: one post, the bar's {slug, at}`);
      // kit-1782: the build shortens names, so a close by replace is known by what it writes, not by a function in
      // an error stack: the head closed on, into the entry the press found
      const replaced = await V.p.ev("window.__replaces.filter((r) => r.url === '#library').length");
      assert.deepEqual([s.backs, replaced, s.length], moved ? [0, 1, len] : [1, 0, len], `A3 ${moved ? 'moved' : 'plain'}: kit-141's close (${moved ? 'the entry replaced' : 'one step back'}), the history as before`);
      await V.settle(`${REMIND} && document.querySelector('#av-remind .tx').textContent.startsWith('With ')`, 3000);
      const c = await V.p.ev(CARD);
      assert.equal(c.tx, moved ? 'With supervisor' : 'With plan-ask', `A3 ${moved ? 'moved' : 'plain'}: the closed page says With <session>`);
      await noAsk(V, `A3 ${moved ? 'moved' : 'plain'}`);
    }
    for (const id of V_PLAN) assert.equal(JSON.parse(F.owner(['thread', 'show', id, '--json'])).handed?.to, 'plan-ask', `A3: ${id} handed to plan-ask`);
  });
});

test('the ask before a close (part 6 of 15: A3 (refused))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, wrap, pressArmed } = await WORLD(t);
  await sub('A3: a refused hand-over shows its error in the ask; the viewer stays and the frame Escape asks again', async () => {
    const V = await visit('#library');
    await openAt(V, 'ask-refuse');
    await wrap(V);
    await V.p.ev("window.__stub['artifact-handoff'] = { status: 400, body: { error: 'the log is busy' } }; void 0");
    await V.close('escape-frame');
    await V.settle(ASK, 3000);
    assert.equal(await V.p.ev('AV_FRAME_ESC'), true, 'setup: A3 the frame Escape set AV_FRAME_ESC');
    await pressArmed(V, 'av-ask-hand');
    await V.settle("document.getElementById('e-ava')?.textContent === 'Not saved: the log is busy'", 3000);
    const s = await V.p.ev(ASKS);
    assert.equal(s.err, 'Not saved: the log is busy', 'A3: the refusal in the ask');
    assert.equal(s.up, true, 'A3: the viewer stays open');
    assert.equal(await V.p.ev('AV_FRAME_ESC'), false, 'A3: AV_FRAME_ESC cleared');
  });
});

test('the ask before a close (part 7 of 15: A4)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, wrap, centre, pressArmed } = await WORLD(t);
  // ---- A4: Hand over and close under kit-145's press guard ----
  await sub('A4: a press as a frame Escape raises the ask hands nothing over; once settled it does', async () => {
    const V = await visit('#library');
    await openAt(V, 'ask-guard');
    await wrap(V);
    await V.p.ev("window.__stub['artifact-handoff'] = { status: 200, body: { to: 'supervisor', typed: true, count: 2 } }; void 0");
    await V.frameEscape();
    await V.settle(ASK, 2000);
    const since = await V.p.ev('performance.now()');
    const at = await centre(V, 'av-ask-hand');
    assert.ok(at?.top, 'setup: A4 #av-ask-hand is up and uncovered');
    await V.p.clickAt(at.x, at.y);
    assert.ok((await V.p.ev('performance.now()')) - since < await V.p.ev('ASK_ARM_MS'), 'setup: A4 the press came within the settle time');
    await V.settle(HELD, 2000);
    await V.p.ev(FRAMES);
    assert.deepEqual(await V.p.ev(POSTS), [], 'A4: a press at once hands nothing over');
    assert.equal(await V.p.ev(HELD), true, "A4: it says the guard's words");
    assert.equal(await V.p.ev(ASK), true, 'A4: the ask stays');
    await pressArmed(V, 'av-ask-hand');
    await V.soon("window.__posts.some((p) => p.action === 'artifact-handoff')", 'A4: the settled press posted');
    assert.deepEqual(await V.p.ev(POSTS), [{ slug: 'two-pages', at: 'ask-guard' }], 'A4: once settled, one post');
  });
});
