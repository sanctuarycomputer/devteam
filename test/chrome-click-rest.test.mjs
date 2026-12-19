// kit-1666: lib/chrome.mjs's click aims only once its target holds still. The Threads panel slides in with its
// rows, and a press aimed mid-slide lands where the row was (kit-1599: 19 of 80 lost on CI). Here the slide is held
// to two seconds, so the press comes mid-slide on any runner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadsFixture } from './lib/kit.mjs';
import { canDrive, openChrome, REST_MS, stillAt } from './lib/chrome.mjs';
import { open, ROW, IN_PANEL, FRAMES, idOf } from './lib/dashboard-threads-sidebar-fixture.mjs';

const SLIDE_MS = 2000;
const J = JSON.stringify;
// each press from here on: true on the selector's element, else what it landed on
const PRESSES = (sel) => `(() => { window.__presses = []; window.__pressSel = ${J(sel)}; if (!window.__pressing) { window.__pressing = true; addEventListener('pointerdown', (e) => window.__presses.push(e.target.closest(window.__pressSel) ? true : (e.target.id || e.target.tagName)), true); } return true; })()`;
// a button that never rests: 1 px further right every frame
const NEVER_STILL = `(() => { const b = document.createElement('button'); b.id = 'never-still'; b.textContent = 'never still'; b.style.cssText = 'position:fixed;top:40px;left:40px;z-index:99;width:120px;height:40px'; document.body.append(b); let x = 40; const go = () => { x = 40 + ((x - 39) % 200); b.style.left = x + 'px'; if (b.isConnected) requestAnimationFrame(go); }; requestAnimationFrame(go); return true; })()`;
// a call that must settle within ms, or the check fails saying what didn't
const within = (ms, what, call) => Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error(`${what} still waiting after ${ms} ms`)), ms).unref())]);
const SLIDING = "document.getElementById('threads').getAnimations().length > 0";
const STILL = "document.getElementById('threads').getAnimations().length === 0";

test('the click waits for its target to hold still', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const F = threadsFixture('click-rest');
  const A = idOf(F.owner(['thread', 'new', 'Where do we start?']));
  const { p, soon, chrome } = await open(t, F, '#overview');
  const row = `#tl-list [data-tl-open="${A}"]`;
  const toList = async () => {
    await p.ev(`location.hash = '#overview?th=open'; void 0`);
    await soon(`${STILL} && !!${ROW(A)} && document.getElementById('tl-card').hidden`, 'the panel open on its list, still');
    await p.ev(FRAMES);
  };

  await t.test('C1: a row pressed as the Threads panel slides in opens its thread', async () => {
    await p.ev(`document.documentElement.style.setProperty('--dur', '${SLIDE_MS}ms'); void 0`);
    await p.ev(PRESSES(row));
    await p.ev(`location.hash = '#overview?th=open'; void 0`);
    await soon(`${SLIDING} && !!${ROW(A)}`, 'the panel sliding in, its row drawn');
    await p.click(row);
    const presses = await p.ev('window.__presses');
    assert.deepEqual(presses, [true], `the press lands on A's row, not beside it: ${J(presses)}`);
    await soon(IN_PANEL(A), 'A open in the panel');
    await p.ev(`document.documentElement.style.removeProperty('--dur'); void 0`);
  });

  await t.test('C2: a row at rest holds at the first look, and is pressed', async () => {
    await toList();
    assert.equal((await p.ev(stillAt(row))).looks, 1, 'a still row holds at the first look: its box, two frames, its box');
    await p.ev(PRESSES(row));
    await p.click(row);
    assert.deepEqual(await p.ev('window.__presses'), [true], 'the press lands on the row');
  });

  await t.test('C3: a row drawn anew while the click waits (a poll redrawing the list) is pressed where the new one is', async () => {
    await p.ev("document.getElementById('tl-card').hidden || history.back(); void 0");
    await toList();
    await p.ev(PRESSES(row));
    // the panel slid out and in again, held long, and the row swapped for a copy of itself once the click has looked
    await p.ev("document.getElementById('th-close').click(); void 0");
    await soon(`!document.body.classList.contains('threads-open') && ${STILL}`, 'the panel shut');
    await p.ev(`document.documentElement.style.setProperty('--dur', '${SLIDE_MS}ms'); location.hash = '#overview?th=open'; void 0`);
    await soon(`${SLIDING} && !!${ROW(A)}`, 'the panel sliding in, its row drawn');
    const pressed = p.click(row);
    await p.ev(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => { const o = document.querySelector(${J(row)}); o.replaceWith(o.cloneNode(true)); r(true); })))`);
    await pressed;
    const presses = await p.ev('window.__presses');
    assert.deepEqual(presses, [true], `the press lands on the row drawn anew: ${J(presses)}`);
    await p.ev(`document.documentElement.style.removeProperty('--dur'); void 0`);
    await soon(IN_PANEL(A), 'A open in the panel');
  });

  await t.test('C4: a target that never holds still fails the click by REST_MS, naming it, and nothing is pressed', async () => {
    await p.ev(NEVER_STILL);
    await p.ev(PRESSES('#never-still'));
    const t0 = Date.now();
    const said = await within(REST_MS + 15000, 'the click on #never-still', p.click('#never-still').then(() => 'pressed', (e) => e.message));
    assert.match(said, new RegExp(`click: #never-still did not hold still on screen for two frames in ${REST_MS} ms \\(\\d+ looks; last, its box went from \\d+,\\d+,120,40 to \\d+,\\d+,120,40\\)$`), 'it names the target and its last move');
    assert.ok(Date.now() - t0 >= REST_MS, `it gave up after ${Date.now() - t0} ms, not before ${REST_MS}`);
    assert.deepEqual(await p.ev('window.__presses'), [], 'no press sent');
  });

  await t.test('C5: at() and clickAt() still press a moving target at once, for a test that means to', async () => {
    // the target never rests, so an aim that waited for rest would fail here as C4's click does
    await p.ev(PRESSES('#never-still'));
    const at = await within(REST_MS, 'at() on #never-still', p.at('#never-still'));
    await p.clickAt(at.x, at.y);
    assert.equal((await p.ev('window.__presses')).length, 1, 'one press sent, aimed once');
    await p.ev("document.getElementById('never-still').remove(); void 0");
  });

  await t.test('C6: in a tab behind another, which draws no frames, the click still lands, a slide begun there included', async () => {
    await toList();
    const q = await chrome.newPage();
    try {
      await q.send('Page.bringToFront');
      await soon('document.hidden', 'this tab behind the new one');
      await p.ev(PRESSES(row));
      // a slide begun on the row's ancestor here, behind: it is still to start only until the next task, and need not
      // move after (kit-1666's probes), so it never holds the click to the bound (spec-3 F1). It runs 20 s, past the
      // bound, and moves nothing (min-height 0 to 1 px under a list taller than that), so a wait held by it fails
      await p.ev("(() => { const l = document.getElementById('tl-list'); l.style.minHeight = '0px'; void l.offsetHeight; l.style.transition = 'min-height 20s'; void l.offsetHeight; l.style.minHeight = '1px'; window.__slideAt = []; addEventListener('pointerdown', () => window.__slideAt.push(l.getAnimations().some((a) => a.pending)), { capture: true, once: true }); return l.getAnimations().length; })()");
      // Chrome takes about 5 s over a press in a tab behind another, with or without the wait
      await within(REST_MS + 15000, 'the click in the tab behind', p.click(row));
      assert.deepEqual(await p.ev('[window.__presses, window.__slideAt]'), [[true], [false]], 'the press lands on the row, with nothing still to start');
    } finally { await q.close(); await p.send('Page.bringToFront'); await p.ev("(() => { const l = document.getElementById('tl-list'); l.style.transition = 'none'; l.style.minHeight = ''; void l.offsetHeight; l.style.transition = ''; return true; })()"); }
  });

  await t.test('C7: a tab sent behind mid-wait, where the frame waited for never comes, still lands: a second ends that frame', async () => {
    await toList();
    // a button moved by the page's own frames, so it stops once the tab goes behind; the click starts while it moves
    await p.ev("(() => { const b = document.createElement('button'); b.id = 'sent-behind'; b.textContent = 'sent behind'; b.style.cssText = 'position:fixed;top:40px;left:40px;z-index:99;width:120px;height:40px'; document.body.append(b); let x = 40; const go = () => { x = 40 + ((x - 39) % 200); b.style.left = x + 'px'; if (b.isConnected) requestAnimationFrame(go); }; requestAnimationFrame(go); return true; })()");
    const q = await chrome.newPage();
    try {
      await p.send('Page.bringToFront');
      await soon('!document.hidden', 'this tab in front');
      await p.ev(PRESSES('#sent-behind'));
      const pressed = p.click('#sent-behind');
      await new Promise((r) => setTimeout(r, 300));
      await q.send('Page.bringToFront');
      // Chrome takes about 5 s over a press in a tab behind another, with or without the wait
      await within(REST_MS + 15000, 'the click in the tab sent behind', pressed);
      assert.deepEqual(await p.ev('window.__presses'), [true], 'the press lands on the button');
    } finally { await q.close(); await p.send('Page.bringToFront'); await p.ev("document.getElementById('sent-behind')?.remove(); void 0"); }
  });

  await t.test('C8: while an animation is still to start, a still row is not pressed; once none is, it is', async () => {
    await toList();
    // as the panel's own slide is for a frame or more under load: its transform transition made and not yet started (pending)
    await p.ev("window.__ga0 = document.getAnimations.bind(document); window.__held = true; document.getAnimations = () => window.__held ? [{ pending: true, transitionProperty: 'transform', effect: { target: document.getElementById('threads'), pseudoElement: null, getComputedTiming: () => ({ iterations: 1 }) } }] : window.__ga0(); void 0");
    try {
      await p.ev(`(() => { window.__presses = []; window.__pressSel = ${J(row)}; window.__heldAt = []; addEventListener('pointerdown', () => window.__heldAt.push(window.__held), { capture: true, once: true }); return true; })()`);
      const pressed = p.click(row);
      for (let i = 0; i < 15; i++) await p.ev(FRAMES);
      await p.ev('window.__held = false; void 0');
      await within(REST_MS + 15000, 'the click once nothing is pending', pressed);
      assert.deepEqual(await p.ev('[window.__presses, window.__heldAt]'), [[true], [false]], 'one press on the row, and none while an animation was still to start');
    } finally { await p.ev('document.getAnimations = window.__ga0; void 0'); }
  });

  await t.test('C9: a still target off screen fails the click by REST_MS, saying so, and nothing is pressed', async () => {
    await p.ev("(() => { const b = document.createElement('button'); b.id = 'off-screen'; b.textContent = 'off screen'; b.style.cssText = 'position:fixed;top:40px;left:' + (innerWidth + 20) + 'px;width:120px;height:40px'; document.body.append(b); return true; })()");
    await p.ev(PRESSES('#off-screen'));
    const said = await within(REST_MS + 15000, 'the click on #off-screen', p.click('#off-screen').then(() => 'pressed', (e) => e.message));
    assert.match(said, new RegExp(`^click: #off-screen did not hold still on screen for two frames in ${REST_MS} ms \\(\\d+ looks; last, its middle \\d+,\\d+ was off screen \\(\\d+x\\d+\\)\\)$`), 'it names the target and says it is off screen');
    assert.deepEqual(await p.ev('window.__presses'), [], 'no press sent');
    await p.ev("document.getElementById('off-screen').remove(); void 0");
  });

  await t.test('C10: a row beside an infinite spinner is pressed at once, and no animation that cannot move the row holds it', async () => {
    await toList();
    // a real spinner in the panel's head, reported still to start for as long as it runs; and four more reported still
    // to start that cannot move the row, one apiece for each part of the rule: infinite (on the panel, the row's
    // ancestor), on another element (the spinner), not of place or size (opacity, on the panel), on a pseudo-element
    await p.ev(`(() => { const s = document.createElement('i'); s.id = 'spin'; s.style.cssText = 'display:inline-block;width:12px;height:12px;border:2px solid;border-radius:50%'; document.querySelector('#tl-list').before(s); const k = s.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 700, iterations: Infinity }); const panel = document.getElementById('threads'); const fake = (target, iterations, prop, pseudoElement = null) => ({ pending: true, effect: { target, pseudoElement, getComputedTiming: () => ({ iterations }), getKeyframes: () => [{ [prop]: 'none' }] } }); window.__ga0 = document.getAnimations.bind(document); document.getAnimations = () => [...window.__ga0(), { pending: true, effect: k.effect }, fake(panel, Infinity, 'transform'), fake(s, 1, 'transform'), fake(panel, 1, 'opacity'), fake(panel, 1, 'transform', '::after')]; return true; })()`);
    try {
      assert.equal((await within(REST_MS, 'the look beside the spinner', p.ev(stillAt(row)))).looks, 1, 'the row holds at the first look');
      await p.ev(PRESSES(row));
      await p.click(row);
      assert.deepEqual(await p.ev('window.__presses'), [true], 'the press lands on the row');
    } finally { await p.ev("document.getAnimations = window.__ga0; document.getElementById('spin')?.remove(); void 0"); }
  });

  await t.test("C11: a selector that matches nothing fails at once in click's words; any other error comes as ev gives it", async () => {
    await assert.rejects(p.click('#no-such-thing'), (e) => { assert.equal(e.message, 'click: nothing matches #no-such-thing'); return true; });
    await assert.rejects(p.click('[[bad'), (e) => { assert.match(e.message, /: SyntaxError: [^\n]*'\[\[bad' is not a valid selector/, "the page's own error, after the expression, as ev throws it"); return true; });
  });

  await t.test('C12: a target below the fold of its scrolling box is brought into view, then pressed (task-1 F1)', async () => {
    // a box that scrolls, its button 2000 px down: off screen until scrolled to
    await p.ev("(() => { const box = document.createElement('div'); box.id = 'scroller'; box.style.cssText = 'position:fixed;top:40px;left:40px;z-index:99;width:300px;height:200px;overflow:auto;background:#fff'; const pad = document.createElement('div'); pad.style.height = '2000px'; const b = document.createElement('button'); b.id = 'below-fold'; b.textContent = 'below the fold'; b.style.cssText = 'width:120px;height:40px'; box.append(pad, b); document.body.append(box); return true; })()");
    try {
      assert.ok(await p.ev("document.getElementById('below-fold').getBoundingClientRect().top > innerHeight"), 'the button starts below the fold');
      await p.ev(PRESSES('#below-fold'));
      await within(REST_MS, 'the click below the fold', p.click('#below-fold'));
      assert.deepEqual(await p.ev('window.__presses'), [true], 'the press lands on the button, scrolled into view');
    } finally { await p.ev("document.getElementById('scroller')?.remove(); void 0"); }
  });
  await t.test("C13: a page that replaces its timers and frames (a poll watch, a frame hold) sees none of the wait's, and the click lands (final-1 F1)", async () => {
    await toList();
    // as apps-design-system's WATCH and browser-view-page-fixture do: setTimeout and setInterval spied on, requestAnimationFrame
    // held; a call is counted only when no page script made it (the dashboard's own timers come from its URL)
    await p.ev("(() => { const w = window.__spied = []; const own = window.__own = [window.setTimeout, window.setInterval, window.requestAnimationFrame]; const ours = () => !/https?:\\/\\//.test(new Error().stack); window.setTimeout = function (fn, ms, ...a) { if (ours()) w.push('setTimeout ' + ms); return own[0].call(this, fn, ms, ...a); }; window.setInterval = function (fn, ms, ...a) { if (ours()) w.push('setInterval ' + ms); return own[1].call(this, fn, ms, ...a); }; window.requestAnimationFrame = () => { if (ours()) w.push('requestAnimationFrame'); return 0; }; return true; })()");
    try {
      await p.ev(PRESSES(row));
      await within(REST_MS + 15000, "the click with the page's timers replaced", p.click(row));
      assert.deepEqual(await p.ev('[window.__presses, window.__spied]'), [[true], []], "the press lands on the row, and the page saw none of the wait's timers or frames");
    } finally { await p.ev('[window.setTimeout, window.setInterval, window.requestAnimationFrame] = window.__own; void 0'); }
  });
});

// kit-1900: newPage keeps the clock on every document its tab opens, not only the first about:blank: Chrome runs
// newPage's CLOCK script on a new document only with the Page domain on, which newPage now turns on itself. Here a tab
// that never sends Page.enable goes to a page with no script of its own, so every timer or frame asked for there is the wait's.
const CLOCK_PAGE = `data:text/html,${encodeURIComponent('<!doctype html><button id="b" style="position:fixed;top:40px;left:40px;width:120px;height:40px">b</button>')}`;
const CLOCK_LOADED = "location.protocol === 'data:' && document.readyState === 'complete' && !!document.getElementById('b')";
// setTimeout and setInterval spied on, requestAnimationFrame held (as C13), and each press counted
const CLOCK_SPY = "(() => { const w = window.__spied = []; const own = [window.setTimeout, window.setInterval]; window.setTimeout = function (fn, ms, ...a) { w.push('setTimeout ' + ms); return own[0].call(this, fn, ms, ...a); }; window.setInterval = function (fn, ms, ...a) { w.push('setInterval ' + ms); return own[1].call(this, fn, ms, ...a); }; window.requestAnimationFrame = () => { w.push('requestAnimationFrame'); return 0; }; window.__presses = []; addEventListener('pointerdown', (e) => window.__presses.push(e.target.id || e.target.tagName), true); return true; })()";

test('C14: after a navigation, on a page that never sends Page.enable itself, the clock is still kept and the click lands (kit-1900)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 60000 }, async () => {
  const chrome = await openChrome();
  try {
    const p = await chrome.newPage();
    await p.send('Page.navigate', { url: CLOCK_PAGE });
    // the new document, read once it answers (a read mid-navigation can find its world gone)
    let loaded = false;
    for (let i = 0; i < 100 && !loaded; i++) { loaded = await p.ev(CLOCK_LOADED).catch(() => false); if (!loaded) await new Promise((r) => setTimeout(r, 100)); }
    assert.ok(loaded, 'the page navigated to');
    await p.ev(CLOCK_SPY);
    await within(REST_MS + 15000, 'the click after a navigation', p.click('#b'));
    assert.deepEqual(await p.ev('[!!window.__devteamClock, window.__presses, window.__spied]'), [true, ['b'], []], "the new document has the kept clock, the press lands, and the page saw none of the wait's timers or frames");
  } finally { await chrome.close(); }
});
