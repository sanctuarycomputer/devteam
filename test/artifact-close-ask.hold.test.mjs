// The ask before a close (kit-937, spec §Acceptance checks A1-A7): closing the viewer by a way it owns (X, a
// click on the scrim, Escape from the dashboard or from the frame) while the bar's Hand over (N) names notes
// nobody handed over keeps the viewer up and asks first (#av-ask). Headless Chrome against a real dashboard
// on kit-141's harness (fixtures/artifact-viewer/harness.mjs), skipped where Chrome can't be driven.
//
// A1 is the owner's own path (u-20261126-001926632-owner): the dashboard inside hub.html's project frame, a
// two-page artifact landed on main with open notes, in-frame link moves and a link back, then each close. The
// hub frames only dashboards on the ports it scans (its page's frame-src), so a second dashboard of the
// fixture runs on one of them, and the hub the first one serves (the block's hub port) frames it.
// kit-1206: split from test/artifact-close-ask.test.mjs (A5, A5 (hand over), A5 (keep))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, J } from './fixtures/artifact-viewer/harness.mjs';
import { world, ASK, POSTS } from './lib/kit-1206-artifact-close-ask.mjs';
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

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['ask-guard', 'ask-hold', 'ask-hold2', 'ask-keep'] }, (t) => harness(t, 'artifact-close-ask')); return { ...w1 }; }, SKIP);

test('the ask before a close (part 8 of 15: A5)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, visit, sub, note, V_HOLD, openAt, wrap, pressId, pressArmed, askedBy, noAsk, noCard } = await WORLD(t);
  // ---- A5: I'll come back and the hold; Keep annotating, Escape and a click outside ----
  await sub("A5: I'll come back closes and holds; a new note or one sent back asks again", async () => {
    const V = await visit('#library');
    await wrap(V);
    await openAt(V, 'ask-hold', V_HOLD);
    await askedBy(V, 'x', 'A5 first');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A5 I'll come back");
    await noCard(V, "A5 I'll come back");
    await openAt(V, 'ask-hold');
    await V.close('x');
    await V.closedOn('#library', 'A5 held');
    await noAsk(V, 'A5 held');
    // a new note
    const C = note('ask-hold');
    await openAt(V, 'ask-hold', [C]);
    let s = await askedBy(V, 'x', 'A5 a new note');
    assert.match(s.tx, /^3 notes on Two pages aren't handed over yet\./, 'A5: a new note asks again');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A5 I'll come back again");
    // handed from the bar, then a reply sends one back
    await openAt(V, 'ask-hold');
    await pressArmed(V, 'av-handover');
    await V.soon(`${J([...V_HOLD, C])}.every((id) => TL.threads.find((t) => t.id === id)?.handed)`, 'setup: A5 handed from the bar');
    F.owner(['thread', 'say', V_HOLD[0], 'Not quite: bigger still']);
    await V.p.ev('tlRefresh(); void 0');
    await V.soon(`TL.threads.find((t) => t.id === ${J(V_HOLD[0])})?.handed == null`, 'setup: A5 the reply sent it back');
    s = await askedBy(V, 'x', 'A5 sent back');
    assert.match(s.tx, /^1 note on Two pages isn't handed over yet\./, 'A5: a note sent back asks again');
    assert.deepEqual(await V.p.ev("[...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => /remind|ask/i.test(k))"), [], 'A5: nothing stored');
  });
});

test('the ask before a close (kit-1940: A5, not listed yet)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, note, openAt, pressId, askedBy } = await WORLD(t);
  await sub("A5: a draft the Library doesn't list yet is named by its title when first asked, and asked again after a new note", async () => {
    const V = await visit('#library');
    await unlisted(V);
    await openAt(V, 'ask-guard');
    let s = await askedBy(V, 'x', 'A5 unlisted');
    assert.match(s.tx, /^2 notes on Two pages aren't handed over yet\./, 'A5 unlisted: the first ask');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A5 unlisted I'll come back");
    const C = note('ask-guard');
    await openAt(V, 'ask-guard', [C]);
    s = await askedBy(V, 'x', 'A5 unlisted, a new note');
    assert.match(s.tx, /^3 notes on Two pages aren't handed over yet\./, 'A5 unlisted: a new note asks again');
    assert.equal(await V.p.ev(LISTED([])), true, 'setup: A5 still not listed as it was asked');
  });
});

test('the ask before a close (part 9 of 15: A5 (hand over))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, visit, sub, note, V_HOLD2, openAt, wrap, pressId, pressArmed, askedBy, noAsk } = await WORLD(t);
  await sub("A5: Hand over and close ends the hold; a close the owner answered goes ahead though a note came meanwhile", async () => {
    const V = await visit('#library');
    await wrap(V);
    await openAt(V, 'ask-hold2', V_HOLD2);
    await askedBy(V, 'x', 'A5b first');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A5b I'll come back");
    // a new note: asked again, and handed over from the ask
    const C = note('ask-hold2');
    await openAt(V, 'ask-hold2', [C]);
    await askedBy(V, 'x', 'A5b a new note');
    await pressArmed(V, 'av-ask-hand');
    await V.closedOn('#library', 'A5b Hand over and close');
    await V.soon(`${J([...V_HOLD2, C])}.every((id) => TL.threads.find((t) => t.id === id)?.handed)`, 'setup: A5b handed from the ask');
    // a reply sends one back: the hold ended with the hand-over, so it is asked about
    F.owner(['thread', 'say', V_HOLD2[0], 'Not quite: smaller']);
    await openAt(V, 'ask-hold2');
    await V.p.ev('tlRefresh(); void 0');
    await V.soon(`TL.threads.find((t) => t.id === ${J(V_HOLD2[0])})?.handed == null`, 'setup: A5b the reply sent it back');
    const s = await askedBy(V, 'x', 'A5b sent back after Hand over and close');
    assert.match(s.tx, /^1 note on Two pages isn't handed over yet\./, 'A5b: a note sent back after Hand over and close asks again');
    // a note added while the ask is up: I'll come back still closes
    const D = note('ask-hold2');
    await V.p.ev('tlRefresh(); void 0');
    await V.soon(`TL.threads.some((t) => t.id === ${J(D)})`, 'setup: A5b the page read a note added while the ask is up');
    await pressId(V, 'av-ask-later');
    await V.closedOn('#library', "A5b I'll come back with a note added meanwhile");
    await noAsk(V, 'A5b answered');
  });
});

test('the ask before a close (part 10 of 15: A5 (keep))', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, openAt, wrap, pressId, noCard } = await WORLD(t);
  await sub('A5: Keep annotating, Escape on the ask and a click outside it take it away; the viewer stays, and the frame Escape asks again', async () => {
    const V = await visit('#library');
    await wrap(V);
    // the legacy head (kit-273): openAt assigns the old head in the running page; it lands on its p, in place
    const n0 = await V.p.ev('history.length');
    await openAt(V, 'ask-keep');
    assert.deepEqual(await V.p.ev('[location.hash, history.length]'), ['#library?p=artifact%2Fwt%2Fask-keep%2Ftwo-pages', n0 + 1], "A5: the old head '#artifact/wt/ask-keep/two-pages' lands on #library?p=, one entry (the assignment's own), none from the rewrite");
    const away = async (how) => {
      await V.before();
      if (how === 'keep') await pressId(V, 'av-ask-keep');
      else if (how === 'escape') await V.p.key('Escape');
      else if (how === 'veil') {
        const p = await V.p.ev("(() => { const d = document.getElementById('av-ask').getBoundingClientRect(), i = document.querySelector('.av-ask-in').getBoundingClientRect(); return { x: d.left + 8, y: (d.top + i.top) / 2 }; })()");
        await V.press(p.x, p.y, 'av-ask');
      } else if (how === 'scrim') await V.press(6, 400, 'scrim');
      await V.settle(`!${ASK}`, 2000);
      const s = await V.state();
      assert.equal(await V.p.ev(ASK), false, `A5 ${how}: the ask is gone`);
      assert.equal(s.open, true, `A5 ${how}: the viewer stays open`);
      assert.deepEqual([s.backs, s.leaveReplaces, s.hash], [0, 0, '#library?p=artifact%2Fwt%2Fask-keep%2Ftwo-pages'], `A5 ${how}: nothing closed it`);
      assert.equal(await V.p.ev('AV_FRAME_ESC'), false, `A5 ${how}: AV_FRAME_ESC cleared`);
      assert.deepEqual(await V.p.ev(POSTS), [], `A5 ${how}: nothing handed over`);
      await noCard(V, `A5 ${how}`);
    };
    for (const how of ['keep', 'escape', 'veil', 'scrim']) {
      // raised by the frame's Escape each time: a later one asks again
      await V.frameEscape();
      assert.ok(await V.settle(ASK, 2000), `A5 before ${how}: the frame Escape asks`);
      await away(how);
    }
    // raised by the dashboard's own Escape, Escape again takes it away
    await V.focusBody();
    await V.p.key('Escape');
    assert.ok(await V.settle(ASK, 2000), "A5: the dashboard's Escape asks");
    await away('escape');
  });
});
