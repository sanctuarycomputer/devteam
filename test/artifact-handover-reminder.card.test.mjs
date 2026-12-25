// The reminder when the viewer closes with notes nobody handed over (kit-148), and the thread code's
// third waiting value, 'session' (spec §Acceptance checks R1-R12). Headless Chrome against a real
// dashboard on a project of its own, on kit-141's harness (fixtures/artifact-viewer/harness.mjs),
// skipped where Chrome can't be driven. Each version of viewer-a the cases use is a plain draft folder
// under the fixture's .worktrees/<w>/, with notes made by the real CLI as the owner.
// kit-1206: split from test/artifact-handover-reminder.test.mjs (R6, R7, R9, R10, R11, R12, R12b)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { harness, J } from './fixtures/artifact-viewer/harness.mjs';
import { world, REMIND } from './lib/kit-1206-artifact-handover-reminder.mjs';
import { oneWorld } from './lib/kit-1206-world.mjs';


const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const WORLD = oneWorld(async (t) => { const w1 = await world(t, { make: ['plan-rem', 'rem-x', 'rem-res', 'rem-card'] }, (t) => harness(t, 'artifact-handover-reminder')); return { ...w1 }; }, SKIP);

test('the reminder on close, and notes with a session (part 10 of 16: R6)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { PV, visit, sub, openW, wrap, pressId, closeBy, shownSoon } = await WORLD(t);
  // R6: never in the way: the page behind navigates, no history entry, a viewer opening hides it.
  await sub('R6: never in the way', async () => {
    const V = await visit('#library');
    await openW(V, 'plan-rem');
    await wrap(V);
    const len0 = await V.p.ev('history.length');
    await closeBy(V, 'back');
    await shownSoon(V, 'R6');
    await pressId(V, 'av-remind-later');
    assert.deepEqual(await V.p.ev('[history.length, window.__pushes, location.hash]'), [len0, 0, '#library'], "R6: showing it and I'll come back add no entry");
    await openW(V, 'rem-x');
    await closeBy(V, 'back');
    await shownSoon(V, 'R6 again');
    const len = await V.p.ev('history.length');
    const link = await V.p.ev(`(() => { const a = [...document.querySelectorAll('nav.nav a[href^="#"]')].find((x) => x.getAttribute('href') !== location.hash && x.getBoundingClientRect().width > 0); if (!a) return null; const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    assert.ok(link, 'setup: a nav link to press');
    await V.p.clickAt(link.x, link.y);
    await V.settle(`location.hash.startsWith(${J(link.href)})`, 3000);
    assert.ok((await V.p.ev('location.hash')).startsWith(link.href), 'R6: the page behind navigates');
    assert.equal(await V.p.ev(REMIND), true, 'R6: the reminder stays');
    assert.equal(await V.p.ev('history.length'), len, 'R6: the nav click took the forward entry X left');
    await V.p.ev('history.back(); void 0');
    await V.settle(`location.hash === '#library'`, 3000);
    assert.equal(await V.p.ev('location.hash'), '#library', 'R6: only the nav link added an entry');
    // a viewer opening hides it
    const W = await visit('#library');
    await openW(W, 'plan-rem');
    await closeBy(W, 'back');
    await shownSoon(W, 'R6 before a viewer opens');
    await W.open('#artifact/main/viewer-b');
    assert.equal(await W.p.ev(REMIND), false, 'R6: an artifact opening hides it');
    const X = await visit('#library');
    await openW(X, 'plan-rem');
    await closeBy(X, 'back');
    await shownSoon(X, 'R6 before a preview opens');
    await X.open(PV);
    assert.equal(await X.p.ev(REMIND), false, 'R6: a preview opening hides it');
    // with the Threads panel open at desktop width: beside it, never over it, and on top where it is. At
    // 1000 px the panel's left is 620, so a card centred in the window (280-720) would cross it (plan-1 F1).
    const Y = await visit('#library?th=open', { width: 1000, height: 800 });
    await Y.soon("document.body.classList.contains('threads-open')", 'setup: the Threads panel open');
    await openW(Y, 'plan-rem');
    await closeBy(Y, 'back');
    await shownSoon(Y, 'R6 with the panel open');
    const g = await Y.p.ev("(() => { const r = document.getElementById('av-remind').getBoundingClientRect(), p = document.querySelector('.threads').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { right: r.right, panel: p.left, top: !!document.elementFromPoint(x, y)?.closest('#av-remind'), z: [getComputedStyle(document.getElementById('av-remind')).zIndex, getComputedStyle(document.querySelector('.threads')).zIndex].map(Number) }; })()");
    assert.ok(g.right <= g.panel, `R6: the card ${J(g)} is left of the panel`);
    assert.ok(g.top, 'R6: the card is on top at its centre');
    assert.ok(g.z[0] < g.z[1], `R6: the card is under the panel (${J(g.z)})`);
    // Y is the one tab in this file opened with the Threads panel, which the page remembers in localStorage
    // (devteam.threads.open), so the next tab's WATCH would clear a stored key as its first document starts. Three
    // times on CI (kit-924) that next tab, R7's first, never committed its navigation. Not reproduced off CI and
    // not shown to be the cause: Y leaves nothing stored, so the next tab's clear finds nothing.
    await Y.p.ev('localStorage.clear(); void 0');
    assert.equal(await Y.p.ev('localStorage.length'), 0, 'setup: Y leaves nothing in localStorage (kit-924)');
  });
});

test('the reminder on close, and notes with a session (part 11 of 16: R7)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { PV, visit, sub, openW, closeBy, shownSoon, notShown } = await WORLD(t);
  // R7: a preview, and a viewer replaced, show none; at 375 px it fits.
  await sub('R7: previews, replacing, and 375 px', async () => {
    // A tab that got its response and never committed (CI, kit-924): Chrome holds every call to a tab while its
    // navigation is pending, so the visit's first wait gets "no answer from Chrome in 30 s", the tab not yet at a URL
    // and the answer to Page.navigate the last thing its socket heard (kit-914's diagnosis). That shape alone is said
    // as such (kit-924); the diagnosis's processes line names each Chrome process's state and CPU (kit-930). Any other
    // failure is thrown as it was.
    const NEVER_COMMITTED = /no answer from Chrome in 30 s; tab \S+ at ; last heard on its socket: [^;]*the answer to Page\.navigate [\d.]+ s ago; /;
    const visit7 = async (hash, opts) => {
      try { return await visit(hash, opts); } catch (e) {
        if (NEVER_COMMITTED.test(e.message)) assert.fail(`R7: the tab sent to ${hash} got its response and never committed its navigation: a stall inside Chrome, not this case's (kit-924; its processes line says which Chrome process was doing what, kit-930). ${e.message}`);
        throw e;
      }
    };
    let V = await visit7('#library');
    await V.open(PV);
    await closeBy(V, 'back');
    await notShown(V, 'R7 a preview');
    V = await visit7('#library');
    await openW(V, 'plan-rem');
    await V.open('#artifact/main/viewer-b');
    await notShown(V, 'R7 replaced by another artifact');
    await V.open(PV);
    await notShown(V, 'R7 replaced by a preview');
    V = await visit7('#library', { width: 375, height: 700 });
    await openW(V, 'plan-rem');
    await closeBy(V, 'back');
    await shownSoon(V, 'R7 375');
    const box = await V.p.ev("(() => { const r = document.getElementById('av-remind').getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth, sw: document.scrollingElement.scrollWidth }; })()");
    assert.ok(box.l >= 0 && box.r <= box.w, `R7: the box ${J(box)} inside the window`);
    assert.ok(box.sw <= box.w, `R7: no horizontal scroll (${J(box)})`);
  });
});

test('the reminder on close, and notes with a session (part 12 of 16: R9)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, row, withRow, plain, where } = await WORLD(t);
  await sub('R9: the row says not handed over, or with whom', async () => {
    const V = await visit('#library');
    assert.match(await where(V, row()) ?? '', /Open · not handed over yet$/, 'R9: an open note');
    assert.match(await where(V, withRow('plan-pricing')) ?? '', /With plan-pricing$/, 'R9: a with note');
    assert.doesNotMatch(await where(V, plain) ?? '', /handed|With /, 'R9: another thread');
  });
});

test('the reminder on close, and notes with a session (part 13 of 16: R10)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, row, withRow, ev } = await WORLD(t);
  await sub("R10: 'with' has no dot and no number", async () => {
    const V = await visit('#library');
    const w = withRow('plan-pricing');
    assert.equal(await ev(V, `return tState(${J(w)});`), 'with', "R10: tState of a with row");
    assert.ok(await ev(V, 'return Array.isArray(TH_MARK.with);'), 'R10: TH_MARK.with');
    const mark = await ev(V, `const d = document.createElement('ul'); document.body.append(d); d.innerHTML = thRow(${J(w)}, new Map()); const m = d.querySelector('.th-st'); const c = m && getComputedStyle(m); const o = m ? { cls: [...m.classList], bg: c.backgroundColor, border: c.borderTopStyle } : null; d.remove(); return o;`);
    assert.ok(mark && !mark.cls.includes('you') && !mark.cls.includes('ok') && !mark.cls.includes('wait'), `R10: the mark ${J(mark)} has no dot`);
    assert.deepEqual([mark.bg, mark.border], ['rgba(0, 0, 0, 0)', 'none'], 'R10: the mark draws nothing');
    const c1 = await ev(V, `const c = tCounts([${J(w)}]); return { c, b: tButton(c) };`);
    assert.deepEqual([c1.c.with, c1.c.you, c1.b.n], [1, 0, 0], 'R10: counted under with, in no number');
    const c2 = await ev(V, `return tButton(tCounts([${J(w)}, ${J(row({ id: 't-20261120-100000001-owner' }))}])).n;`);
    assert.equal(c2, 1, 'R10: with and your move: 1');
  });
});

test('the reminder on close, and notes with a session (part 14 of 16: R11)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, draft, note, T0, row, withRow, plain, ev } = await WORLD(t);
  await sub('R11: the instant update', async () => {
    const V = await visit('#library');
    const r = withRow('plan-pricing', { check: 'addressed', ready: { at: T0, outcome: 'x' }, addressed: { by: 'plan-pricing', at: T0, note: 'The button is primary now', sha: null, draft: null } });
    const pend = { thread: r.id, had: 1, turn: { id: null, by: 'owner', at: '2026-11-20T10:05:00.000Z', text: 'Not yet', refs: [], question: null, pending: true, files: [] } };
    const got = await ev(V, `const t = tOverlay([${J(r)}], [${J(pend)}])[0]; return { waiting: t.waiting, ready: t.ready, check: t.check, handed: t.handed, has: 'with' in t };`);
    assert.deepEqual(got, { waiting: 'owner', ready: null, check: null, handed: null, has: false }, 'R11: the owner\'s move, nothing standing');
    const pl = await ev(V, `return tOverlay([${J({ ...plain, waiting: 'supervisor' })}], [${J({ ...pend, thread: plain.id })}])[0].waiting;`);
    assert.equal(pl, 'supervisor', 'R11: another thread waits on the supervisor');
    const res = row({ id: 't-20261120-100000002-owner', status: 'resolved', outcome: 'x', waiting: 'supervisor' });
    const re = await ev(V, `const t = tOverlay([${J(res)}], [${J({ thread: res.id, real: res.id, status: 'open', confirmed: false })}])[0]; return { status: t.status, waiting: t.waiting, check: t.check, handed: t.handed };`);
    assert.deepEqual(re, { status: 'open', waiting: 'owner', check: null, handed: null }, 'R11: a pending reopen is the owner\'s move');
    const fresh = await ev(V, `return tPendingThread('t-new', 'New', ${J(row().subject)}, ${J(pend.turn)}).waiting;`);
    assert.equal(fresh, 'owner', 'R11: a new note is the owner\'s move');
  });
});

test('the reminder on close, and notes with a session (part 15 of 16: R12)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, draft, note, RES, openW, T0, row, withRow, ev } = await WORLD(t);
  await sub("R12: an artifact note's card line", async () => {
    const V = await visit('#library');
    await V.soon("(DATA?.library?.artifacts ?? []).some((x) => x.slug === 'viewer-a' && x.at === 'plan-rem')", 'setup: the Library lists plan-rem');
    const at = (min) => Date.parse(T0) + min * 60000;
    const line = (r, now, pane = true) => ev(V, `return tCardState(${J(r)}, ${now}, null, ${pane}, null, null);`);
    const pendRow = row({ turns: [{ id: null, by: 'owner', at: T0, text: 'x', refs: [], question: null, pending: true, files: [] }] });
    assert.equal(await line(row(), at(1)), 'Not handed over yet. Hand over sends it to plan-rem.', 'R12: open');
    assert.equal(await line(pendRow, at(1)), 'Sending…', 'R12: pending');
    assert.equal(await line(withRow('plan-pricing'), at(1)), 'With plan-pricing.', 'R12: with a session');
    const sup = withRow('supervisor', { waiting: 'supervisor' });
    assert.equal(await line(sup, at(5)), 'With supervisor.', 'R12: with the supervisor, 5 min');
    assert.equal(await line(sup, at(11)), "The supervisor hasn't replied yet.", 'R12: the supervisor, 11 min, pane');
    assert.equal(await line(sup, at(11), false), "The supervisor hasn't replied yet.", 'R12: the supervisor, 11 min, no pane');
    const said = withRow('supervisor', { waiting: 'session', turns: [...row().turns, { id: 'u-2', by: 'supervisor', at: '2026-11-20T10:01:00.000Z', text: 'On it', refs: [], question: null, files: [] }] });
    assert.equal(await line(said, at(11)), 'With supervisor.', 'R12: the supervisor said On it');
    assert.equal(await line(withRow('plan-x'), at(11)), 'With plan-x.', 'R12: with plan-x, 11 min');
    // a resolved note's card, opened in the viewer: today's words stay
    await openW(V, 'rem-res');
    await V.soon(`TL.threads.some((t) => t.id === ${J(RES)} && t.status === 'resolved')`, 'setup: the page has the resolved note');
    await V.p.ev(`tlOpen(${J(RES)}); void 0`);
    await V.settle(`document.getElementById('tl-c-state')?.textContent === 'Resolved: Bigger now. Writing reopens it.'`, 3000);
    assert.equal(await V.p.ev("document.getElementById('tl-c-state')?.textContent"), 'Resolved: Bigger now. Writing reopens it.', 'R12: resolved');
    assert.equal(await line(row({ check: 'addressed', addressed: { by: 'plan-rem', at: T0, note: 'The button is primary now', sha: null, draft: null } }), at(1)), null, 'R12: to check');
  });
});

test('the reminder on close, and notes with a session (part 16 of 16: R12b)', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { visit, sub, CARD, openW, hasThreads } = await WORLD(t);
  // R12b: the card itself, in the viewer: an open note whose newest turn is the owner's says the line, not
  // kit-145's "Kept with the note" (catchup.md D-1; a-20261125-063728613's ruling)
  await sub("R12b: an open note's card says it isn't handed over", async () => {
    const V = await visit('#library');
    await openW(V, 'rem-card');
    await hasThreads(V, [CARD]);
    await V.p.ev(`TL.typed[${J(CARD)}] = false; tlOpen(${J(CARD)}); void 0`);
    await V.settle(`document.getElementById('tl-c-state')?.textContent === 'Not handed over yet. Hand over sends it to the supervisor.'`, 3000);
    assert.equal(await V.p.ev("document.getElementById('tl-c-state')?.textContent"), 'Not handed over yet. Hand over sends it to the supervisor.', 'R12b: the open card');
  });
});
