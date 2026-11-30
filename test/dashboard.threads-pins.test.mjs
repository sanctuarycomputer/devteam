// Threads on the dashboard page in Chrome, part 2: slow reads, the thread box's keys, #talk, pins and the panel.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardOnFreePort, until, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';

// The threads page's setup, the one test's own before it was cut in parts (base :3177-3238: a fixture,
// a dashboard, a Chrome page under POLL_FAST at #goals, and the steps its subtests share), for each
// part; a part then builds the rest of the state its subtests read, through the kit's commands.
async function openThreadsPage(t, name) {
  // stopped last-in first-out, each whatever the one before did: the fixture's files go only once the
  // dashboard writing into them has stopped, and one cleanup that throws leaves no Chrome running
  const later = cleanup(t);
  const F = threadsFixture(name);
  later(() => F.done());
  const Q0 = F.sup(['ask', '--question', 'Which way?', '--choices', '[{"label":"Left"},{"label":"Right"}]', '--goal', F.goal, '--stake', '1', '--urgency', '1']);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: POLL_FAST });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#goals` });
  // 30 s, however long each look takes: a loaded runner's page answers slowly
  const soon = soonIn(p);
  // A step no poll may move: the page held still from finding what to press until it is pressed, so a
  // redraw (the Inbox growing above the goal, the card placed again as it grows) can't move it between.
  const still = async (f) => { await p.ev('window.__still()'); try { return await f(); } finally { await p.ev('window.__stir()'); } };
  // A release's own work runs a task later (pointerup's setTimeout: the press let go, what it held back
  // drawn, the card placed again as it has grown), and a CDP call can come first: the next step's
  // look at where a button is could see the card before it moves. So a click ends once that has run.
  const released = () => soon('!TL.pressed && PRESSED === 0', 'the release handled');
  const click = (sel) => still(async () => { await p.click(sel); await released(); });
  // the panel open on its Threads tab: the Inbox button opens it on its Inbox tab (kit-100), so Threads is a
  // click on its tab, once the panel is at rest
  const onThreads = async () => {
    if (!await p.ev(`document.body.classList.contains('threads-open')`)) await click('.pagebar .tt');
    await soon(`document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'`, 'the panel open, at rest');
    // kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter (th=threads), under the Inbox tab
    const tab = '#th-pane .seg [data-thf="threads"]';
    if (await p.ev(`!document.querySelector('${tab}')`)) await click('#th-tabs [role="tab"][data-tab="inbox"]');
    await soon(`!!document.querySelector('${tab}')`, 'the Inbox filter');
    if (await p.ev(`document.querySelector('${tab}')?.getAttribute('aria-pressed') !== 'true'`)) await click(tab);
    await soon(`document.querySelector('${tab}')?.getAttribute('aria-pressed') === 'true' && !!document.getElementById('th-inbox').hidden`, 'the panel on Threads');
  };
  const goalSel = `#goals-list [data-subject="goal:${F.goal}"]`;
  const shown = (id) => `!document.getElementById('${id}').hidden`;
  // the peek slid in (kit-88): shown, and at rest, so a point read on it stays where it is
  const slid = () => `${shown('drawer')} && getComputedStyle(document.getElementById('drawer')).transform === 'none'`;
  // and loaded (kit-784): until the load event, Chrome makes a script's hash change with no user gesture (every
  // p.ev here) replace the entry rather than add one, so a Back or a close after it would land off the page
  await soon(`document.readyState === 'complete' && !!document.querySelector('${goalSel}')`, 'the goal card');
  const threads = () => JSON.parse(F.owner(['thread', 'list', '--all', '--json']));
  // An Enter keyDown as a keyboard sends it, with its '\r' (p.key sends none), so a newline lands
  // unless the page cancels the key. It can be sent with Shift, Ctrl, Alt or Meta, as a key repeat, or as 229
  // (the Enter that ends an IME's composition). Each arrives in window.__keys, so a check knows the
  // key it meant reached the page.
  const enter = async ({ shift = false, ctrl = false, alt = false, meta = false, repeat = false, code = 13 } = {}) => {
    const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: code, modifiers: (shift ? 8 : 0) | (meta ? 4 : 0) | (ctrl ? 2 : 0) | (alt ? 1 : 0) };
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r', autoRepeat: repeat });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  };
  // a composition's Enter as the page sees it: CDP can't start one, so the event is made on the box
  const composing = () => p.ev(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }))`);
  const lastKey = () => p.ev('window.__keys.at(-1)');
  // what the owner sent, from the fixture's record of every POST: an answer or a thread's words
  const posts = () => p.ev(`(window.__posts ?? []).filter((x) => /^\\/api\\/(answer|thread-say|thread-new|thread-reopen)$/.test(x.url)).length`);
  // the page's own time going by: 8 of its polls (about 2.4 s under POLL_FAST), in which a send a key
  // set off, at once or later, would have gone through
  // (each poll waits for the read before it, so a loaded runner stretches them: 2 minutes to see 8)
  const soonTicks = soonIn(p, 120000);
  const ticks = async (n = 8) => { const at = await p.ev('window.__polls'); await soonTicks(`window.__polls >= ${at + n}`, `${n} polls`); };
  return { F, Q0, dash, port, p, soon, still, released, click, onThreads, goalSel, shown, slid, threads, enter, composing, lastKey, posts, soonTicks, ticks, later };
}

test("threads on the dashboard page: Shift and point, the card, the pins and the dock (part 2 of 8: slow reads, the thread box's keys, #talk, pins, the panel)", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const { F, p, soon, still, click, onThreads, goalSel, shown, threads, enter, composing, lastKey, posts, ticks } = await openThreadsPage(t, 'threads-page-2');
  let T;
  // T as the page makes it in subtest 6 (base :3328-3349: the owner's first words on the goal, with
  // the subject and title its Shift+click gives, as :3344 asserts) and subtest 9's reply (:3373)
  T = F.owner(['thread', 'new', 'Narrow this to the EU launch', '--title', 'Launch checkout', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}`, quote: 'Launch checkout' })]).split('\n')[0];
  { const th = threads().find((x) => x.id === T); assert.deepEqual([th.subject.kind, th.subject.ref, th.title], ['item', `goal:${F.goal}`, 'Launch checkout']); }
  F.sup(['thread', 'reply', T, 'That drops the measure to EU orders; want me to propose the change?', '--no-ask', 'a test of the page, not of asks']);
  // its card open from the link, as subtests 7-10 leave it (:3443-3444)
  await p.ev(`location.hash = '#talk/${T}'`);
  await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'the card from the link');

  await t.test('reads of the threads slower than the 2 s poll: a reply still shows, and the owner can still send twice', async () => {
    await p.ev('window.__threadsDelay = 2500');
    try {
      F.sup(['thread', 'reply', T, 'Slow box: still here.', '--off-subject', 'a note while the reads are slow']);
      await soon(`[...document.querySelectorAll('#tl-c-turns .tl-turn.supervisor')].some((e) => e.textContent.includes('Slow box'))`, 'the reply through slow reads');
      for (const w of ['First on a slow box', 'Second on a slow box']) {
        await p.ev("document.getElementById('tl-c-text').focus()");
        await p.type(w);
        await p.key('Enter', 2);
        await until(() => threads().find((x) => x.id === T)?.turns.some((u) => u.text === w), `"${w}" in the log`);
        await soon(`[...document.querySelectorAll('#tl-c-turns .tl-turn.owner')].some((e) => e.textContent.includes(${JSON.stringify(w)})) && document.getElementById('tl-c-text').value === '' && !TL.pend.length`, `"${w}" in the card, the composer free`);
      }
    } finally { await p.ev('window.__threadsDelay = 0'); }
    await p.ev('document.activeElement.blur()');
  });

  await t.test('Ctrl+Enter in the thread box sends once; Enter and Shift+Enter are new lines; a repeat, composition and Ctrl+Shift+Enter add nothing', async () => {
    await p.ev(`(() => { if (window.__keys) return; window.__keys = []; addEventListener('keydown', (e) => { const { key, shiftKey, ctrlKey, altKey, metaKey, keyCode, isComposing, repeat } = e; window.__keys.push({ key, shiftKey, ctrlKey, altKey, metaKey, keyCode, isComposing, repeat }); }, true); })()`);
    const box = () => p.ev(`document.getElementById('tl-c-text').value`);
    const turns = () => threads().find((x) => x.id === T).turns.length;
    const n = turns(), sent = await posts();
    await p.ev("document.getElementById('tl-c-text').focus()");
    await p.type('kept line one');
    await enter();
    assert.equal(await box(), 'kept line one\n', 'Enter is a new line');
    await enter({ shift: true });
    assert.equal(await box(), 'kept line one\n\n', 'Shift+Enter is a new line');
    await enter({ ctrl: true, repeat: true });
    assert.deepEqual([(await lastKey()).ctrlKey, (await lastKey()).repeat], [true, true]);
    assert.equal(await box(), 'kept line one\n\n', 'a repeat adds no line');
    await composing();
    assert.equal((await lastKey()).isComposing, true);
    await enter({ ctrl: true, code: 229 });
    assert.equal((await lastKey()).keyCode, 229);
    // left alone, that key may have put its own line in: back to the words as they were
    await p.ev(`(() => { const ta = document.getElementById('tl-c-text'); ta.value = 'kept line one\\n'; ta.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    for (const held of ['shift', 'alt', 'meta']) {
      await enter({ ctrl: true, [held]: true });
      assert.equal((await lastKey())[`${held}Key`], true, `${held} held`);
    }
    assert.equal(await box(), 'kept line one\n', 'Ctrl with Shift, Alt or Meta adds no line');
    await ticks();
    assert.deepEqual([turns(), await posts()], [n, sent], 'nothing sent');
    await enter({ ctrl: true });
    await enter({ ctrl: true, repeat: true });
    await until(() => turns() === n + 1, 'the turn in the log');
    await ticks();
    const t1 = threads().find((x) => x.id === T);
    assert.deepEqual([t1.turns.length, t1.turns.at(-1).text, await posts(), await box()], [n + 1, 'kept line one', sent + 1, ''], 'sent once, the box cleared');
    await p.ev('document.activeElement.blur()');
  });

  await t.test('#talk/<id> opens the thread beside its subject', async () => {
    await click('[data-tl-close]');
    await soon(`document.getElementById('tl-card').hidden`, 'closed');
    await p.ev(`location.hash = '#talk/${T}'`);
    await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'the card from the link');
    // closed either way, the same link opens it again
    await click('[data-tl-close]');
    await soon(`document.getElementById('tl-card').hidden && location.hash === '#goals'`, 'closed, the link let go for its subject\'s section');
    await p.ev(`location.hash = '#talk/${T}'`);
    await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'the same link again');
    await p.ev("document.getElementById('tl-c-text').focus()");
    await p.key('Escape');
    await soon(`document.getElementById('tl-card').hidden && location.hash === '#goals'`, 'Escape closed it');
    await soon('TL.polling === null', 'no poll with no thread open');
    await p.ev(`location.hash = '#talk/${T}'`);
    await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'and again after Escape');
    // The link followed again before the Back's hashchange is handled (a loaded runner's pace, or an
    // owner's quick click): history.go fires popstate at once and queues hashchange, so the new entry
    // must be stamped from #goals, not from the card's entry Back left; else its × goes back two.
    await p.ev(`addEventListener('popstate', () => { location.hash = '#talk/${T}'; }, { once: true }); void 0`);
    await p.ev("document.getElementById('tl-c-text').focus()");
    await p.key('Escape');
    // (the subject's page head carries the card's t since kit-89, spec §2.5)
    await soon(`${shown('tl-card')} && location.hash === '#talk/${T}' && history.state?.page === '#goals?t=${T}'`, 'the link followed again at once');
    assert.equal(await p.ev('history.state.depth'), 1, 'one entry above #goals');
  });

  await t.test('a numbered pin on the goal, placed again after the 10 s rebuild, opening the thread without Shift', async () => {
    await p.ev('document.activeElement?.blur()');
    await soon(`!!document.querySelector('.tl-pin')`, 'a pin');
    const pin = () => p.ev(`(() => { const r = document.querySelector('.tl-pin').getBoundingClientRect(), g = document.querySelector('${goalSel}').getBoundingClientRect(); return { dx: Math.round(r.left + r.width / 2 - g.right), dy: Math.round(r.top + r.height / 2 - g.top), n: document.querySelector('.tl-pin').textContent }; })()`);
    const before = await pin();
    assert.equal(before.n, '1');
    assert.ok(Math.abs(before.dx) <= 2 && Math.abs(before.dy) <= 2, `at the goal's top right corner: ${JSON.stringify(before)}`);
    // Goals draws only what changed (kit-90): its last drawing forgotten, so the next poll rebuilds the card
    await p.ev(`window.__g = document.querySelector('${goalSel}'); GOALS_HTML = ''; void 0`);
    await soon('!window.__g.isConnected', 'the goal card redrawn');
    assert.deepEqual(await pin(), before, 'placed again after the rebuild');
    await click('[data-tl-close]');
    await soon(`document.getElementById('tl-card').hidden`, 'closed');
    await click('.tl-pin');
    await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'the card from its pin');
  });

  await t.test('the panel: the Inbox button counting a reply, where each subject is, New thread with no subject', async () => {
    await click('[data-tl-close]');
    F.sup(['thread', 'reply', T, 'Noted.']);
    await soon(`document.querySelector('.pagebar .tt .n.th.you')?.textContent === '1'`, 'the count: one your move');
    await onThreads();
    await soon(`document.querySelector('#tl-list [data-tl-open="${T}"]')?.textContent.includes('Goals') && !!document.querySelector('#tl-list [data-tl-open="${T}"] .th-st.you')`, 'where its subject is, and its mark');
    await click('[data-tl-new]');
    await soon(`${shown('tl-card')} && !!document.querySelector('#th-card-slot #tl-card.in-panel')`, 'a card in the panel');
    await p.ev("document.getElementById('tl-c-text').focus()");
    await p.type('What about onboarding?');
    await p.key('Enter', 2);
    const n = await until(() => threads().find((x) => x.title === 'What about onboarding?'), 'the thread with no subject');
    assert.equal(n.subject, null);
    await p.ev('document.activeElement?.blur()');
    await click('[data-tl-back]');
    // kit-712: "Open 2" counted the open list; it is two rows in #tl-list under the Threads filter (the filter's own count
    // is t, which leaves out a thread on an open question, E3)
    await soon(`document.querySelector('#th-pane .seg [data-thf="threads"]')?.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#tl-list > li > button.th-row[data-tl-open]').length === 2`, 'two open');
  });

  await t.test('the pin button: pointing without Shift, until Esc', async () => {
    await onThreads();
    await click('#tl-pinbtn');
    assert.equal(await p.ev(`document.getElementById('tl-pinbtn').getAttribute('aria-pressed')`), 'true');
    await still(async () => { const at = await p.at(`${goalSel} h4`); await p.move(at.x, at.y, 0); });
    await soon(shown('tl-cursor'), 'the pin without Shift');
    await p.key('Escape');
    await soon(`document.getElementById('tl-cursor').hidden && document.getElementById('tl-pinbtn').getAttribute('aria-pressed') === 'false'`, 'out of pin mode');
  });

  await t.test("a panel row keeps the keyboard's focus through reads that change the list", async () => {
    await onThreads();
    // the owner's word first, so the supervisor's reply below changes the row's mark
    F.owner(['thread', 'say', T, 'Over to you.']);
    await p.ev('tlRefresh()');
    await soon(`!!document.querySelector('#tl-list [data-tl-open="${T}"] .th-st.wait')`, 'its row, waiting on the supervisor');
    await p.ev(`window.__row = document.querySelector('#tl-list [data-tl-open="${T}"]'); window.__row.focus(); void 0`);
    F.sup(['thread', 'reply', T, 'One more thing.']);
    // a read begun now, and the polls beside it: waited on until one has brought the reply in
    await p.ev('tlRefresh()');
    await soon(`TL.threads.find((x) => x.id === '${T}').turns.some((u) => u.text === 'One more thing.')`, 'the reads brought the reply in');
    assert.ok(await p.ev('document.activeElement === window.__row && window.__row.isConnected'), 'focus still on the same row');
    await p.ev('window.__row.blur()');
    await p.ev('tlRefresh()');
    await soon(`!!document.querySelector('#tl-list [data-tl-open="${T}"] .th-st.you[role="img"][aria-label]')`, 'drawn once focus left, its mark named');
  });

  await t.test('a press on a pin across a read that adds a pin still opens its card', async () => {
    // the page places its pins when the slide's transitionend runs (a task after the frame that ends it, late on a loaded runner); a listener added after the page's own says that has run. The panel-closed term keeps a late end of subtest 7's opening slide from counting.
    await p.ev(`window.__slid = false; document.querySelector('.main').addEventListener('transitionend', (e) => { if (e.target === e.currentTarget && e.propertyName === 'margin-right' && !document.body.classList.contains('threads-open')) window.__slid = true; }); void 0`);
    await click('#th-close');
    // closed, and the page back at rest (its margin slides over --dur), so the pin stays where it is found
    await soon(`!document.body.classList.contains('threads-open') && getComputedStyle(document.querySelector('.main')).marginRight === '0px' && window.__slid`, 'the panel closed, the page at rest, its pins placed');
    // still from finding the pin to pressing it; the reads then land under the press
    const at = await still(async () => {
      const xy = await p.at('.tl-pin');
      await p.ev(`window.__pin = document.querySelector('.tl-pin'); void 0`);
      await p.move(xy.x, xy.y);
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...xy, button: 'left', buttons: 1, clickCount: 1 });
      return xy;
    });
    F.owner(['thread', 'new', 'About this spot', '--subject', JSON.stringify({ kind: 'page', view: '#goals', at: { x: 0.5, y: 0.9 } })]);
    await p.ev('tlRefresh()');
    await soon(`document.querySelectorAll('.tl-pin').length === 2`, 'the new pin drawn');
    assert.ok(await p.ev('window.__pin.isConnected'), 'the pressed pin kept, not drawn again');
    await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', buttons: 0, clickCount: 1 });
    await soon(`${shown('tl-card')} && document.getElementById('tl-card').dataset.key === '${T}'`, 'the card from the pressed pin');
    await click('[data-tl-close]');
  });

  await t.test('pins stay under the drawer and its scrim', async () => {
    await p.ev('document.activeElement?.blur()');
    const at = await p.at('.tl-pin');
    await p.ev(`location.hash = '#goal/${F.goal}'`);
    await soon(shown('drawer'), 'the drawer');
    assert.equal(await p.ev(`!!document.elementFromPoint(${at.x}, ${at.y})?.closest('#tl-pins')`), false, 'no pin hit over the drawer');
    assert.equal(await p.ev(`[...document.querySelectorAll('.tl-pin')].some((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.tl-pin') === b; })`), false, 'none on top anywhere');
    await p.key('Escape');
    await soon(`document.getElementById('drawer').hidden`, 'the drawer closed');
  });
});
