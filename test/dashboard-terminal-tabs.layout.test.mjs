// The side panel's Supervisor and Shell tabs (kit-614; terminal@1, test/contracts/terminal.md): headless Chrome
// on a real dashboard of a project of its own (threadsFixture), its /api/term/* routes answered by the contract's
// fake (test/fixtures/term-fake.mjs). One origin serves both: a small front server here sends /api/term/* to the
// fake and everything else to the dashboard, logs every terminal request, and can slow or rewrite an answer, or
// drop a header, as a test asks. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/dashboard-terminal-tabs.test.mjs (whole tests)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { measureAt } from './lib/measure.mjs';
import { PANEL_AT_REST, sleep, shared, open, focusScreen, screenText, hex, pickThreads } from './lib/kit-1209-dashboard-terminal-tabs.mjs';

after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });
// ArrowUp, as a keyboard sends it (chrome.mjs's key() knows only a few named keys)
const arrowUp = async (p) => { for (const type of ['rawKeyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }); };

test('terminal A14: the font scales down to fit the columns, to a 9 px floor, then the screen scrolls sideways', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { cols: 40, rows: 10, lines: ['x'.repeat(40)] } });
  const font = `termTab('supervisor').term?.options.fontSize`;
  const fits = `(() => { const w = document.querySelector('.term-box[data-term="supervisor"] .term-wrap'); return w.scrollWidth <= w.clientWidth; })()`;
  await R.soon(`${font} > 0`, 'drawn');
  assert.equal(await R.p.ev(font), 12, '40 columns fit at 12 px');
  R.fake.set({ cols: 52, lines: ['x'.repeat(52)] });
  await R.soon(`${font} < 12 && ${font} > 9`, 'scaled down');
  assert.ok(await R.p.ev(fits), 'and fits without scrolling');
  R.fake.set({ cols: 120, lines: ['x'.repeat(120)] });
  await R.soon(`${font} === 9`, 'the floor');
  assert.equal(await R.p.ev(fits), false, 'wider than the box');
  assert.match(await R.p.ev(`getComputedStyle(document.querySelector('.term-box[data-term="supervisor"] .term-wrap')).overflowX`), /^(auto|scroll)$/, 'the screen scrolls sideways, not clipped');
});

test('terminal A14: Wide widens the panel to half the window on a terminal tab, is remembered, and moves a side peek with it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const w = `document.getElementById('threads').getBoundingClientRect().width`;
  await R.soon(`!!document.getElementById('th-wide') && !document.getElementById('th-wide').hidden`, 'Wide shown');
  assert.equal(Math.round(await R.p.ev(w)), 380);
  await R.p.click('#th-wide');
  await R.soon(`Math.round(${w}) === 720`, 'half the 1440 px window');
  assert.equal(await R.p.ev(`localStorage.getItem('devteam.threads.wide')`), '1', 'remembered');
  assert.equal(await R.p.ev(`document.getElementById('th-wide').getAttribute('aria-pressed')`), 'true');
  // the page reads the panel's width back in pixels (a new card is placed left of it, never under it)
  assert.equal(Math.round(await R.p.ev(`thWidth()`)), 720, 'thWidth() is the wide panel in pixels');
  // pressed looks pressed: its inset line, which has no transition (the background eases over 0.12 s, and a hover
  // gives the same well), so one read is the settled look
  const look = `getComputedStyle(document.getElementById('th-wide')).boxShadow`;
  const pressed = await R.p.ev(look);
  const unpressed = await R.p.ev(`(() => { const b = document.getElementById('th-wide'); b.setAttribute('aria-pressed', 'false'); const v = ${look}; b.setAttribute('aria-pressed', 'true'); return v; })()`);
  assert.notEqual(pressed, unpressed, 'pressed looks pressed');
  // a side peek's right edge meets the panel's left edge
  await R.p.ev(`location.hash = '#file?path=docs%2Fdevteam%2Fgovernance%2Fquality.md'`);
  await R.soon(`document.body.classList.contains('peek-open') || document.querySelector('.shell.peek-open')`, 'a peek');
  await R.p.ev(`thGo({ th: 'supervisor' })`);
  await R.soon(`Math.round(document.querySelector('.drawer').getBoundingClientRect().right) === 720`, "the peek's right edge at the wide panel's left");
  // not on Threads: back to 380, Wide hidden (kit-712: Threads through Inbox and its filter)
  await pickThreads(R);
  await R.soon(`Math.round(${w}) === 380 && document.getElementById('th-wide').hidden`, 'Threads is the panel’s own width');
  // remembered across a reload
  await R.p.ev(`location.hash = '#overview?th=supervisor'; location.reload()`);
  await R.soon(`typeof TERM === 'object' && Math.round(${w}) === 720`, 'wide again after a reload');
});

test('terminal A14: Ctrl+] releases focus; Escape goes to the pane; the + button hides on terminal tabs', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const plus = `getComputedStyle(document.querySelector('.threads-head [data-tl-new]')).display`;
  await focusScreen(R);
  assert.equal(await R.p.ev(plus), 'none', 'the + hidden on Supervisor');
  await R.p.key('Escape');
  await sleep(500);
  assert.equal(R.fake.typed('supervisor').join(''), '\x1b', 'Escape is typed into the pane');
  assert.equal(await R.p.ev(`document.body.classList.contains('threads-open') || !!document.querySelector('.shell.threads-open')`), true, 'and the panel stays open');
  await R.p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ']', code: 'BracketRight', modifiers: 2, windowsVirtualKeyCode: 221 });
  await R.p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ']', code: 'BracketRight', modifiers: 2, windowsVirtualKeyCode: 221 });
  await R.soon(`!document.activeElement?.classList.contains('xterm-helper-textarea')`, 'released');
  assert.equal(await R.p.ev(`document.activeElement?.dataset.tab`), 'supervisor', 'focus goes to the selected tab');
  await sleep(300);
  assert.equal(R.fake.typed('supervisor').join(''), '\x1b', 'Ctrl+] is not typed');
  assert.ok(await R.p.ev(`document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent.includes('to leave it')`), 'the hint says so');
  // kit-712: Threads through Inbox and its filter
  await pickThreads(R);
  await R.soon(`${plus} !== 'none'`, 'the + back on Threads');
});

test('terminal measure: the measure check passes at 1440, 720 and 390 px with a terminal tab open', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { lines: ['a line of the supervisor\'s screen, wider than half the grid would ever let running text be, as code is'] } });
  const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
  // each size is the same address, so a hash change, not a load: the page keeps easing its margin from the size
  // before (Wide's 720 px at 1440 down to 0 at 720), and is measured only once nothing is moving
  const settled = `!document.getAnimations().some((a) => a.playState === 'running')`;
  const res = await measureAt(R.p, `${R.url}/#overview?th=supervisor`, { ready: `${PANEL_AT_REST} && !!document.querySelector('.term-box[data-term="supervisor"] .xterm-rows') && ${settled}`, ...o });
  for (const [size, fails] of Object.entries(res)) assert.deepEqual(fails, [], `the screen, ${size}: ${fails.join('; ')}`);
  // the tab's running text at its widest: Wide on, the supervisor not running
  await R.p.ev(`localStorage.setItem('devteam.threads.wide', '1'); true`);
  R.fake.set({ supervisor: 'gone' });
  const gone = await measureAt(R.p, `${R.url}/#overview?th=supervisor`, { ready: `${PANEL_AT_REST} && !!document.querySelector('.term-box[data-term="supervisor"] .term-state:not([hidden]) code') && ${settled}`, ...o });
  for (const [size, fails] of Object.entries(gone)) assert.deepEqual(fails, [], `not running, Wide, ${size}: ${fails.join('; ')}`);
});

test("terminal A14b: the page asks GET /api/term/token once on load, before any tab is pressed; why view hides both tabs", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview' });
  await sleep(800);
  assert.equal(R.term(/\/token$/).length, 1, 'one token request on load');
  assert.equal(R.term(/\/screen$/).length, 0, 'and nothing else before a tab is pressed');
  for (const fo of [{ refuse: 'view' }, { gatewayView: true }]) {
    // the token's answer held 2 s: no terminal tab is ever drawn, before or after
    const V = await open(t, { hash: '#overview?th=open', fake: fo, setup: (p, fr) => { fr.hooks.delay = (path) => (path.endsWith('/token') ? 2000 : 0); } });
    // kit-712: the bar is Inbox | Terminal; with the terminal refused it holds Inbox alone (Terminal hidden, as
    // Supervisor and Shell were)
    await V.soon(`!!document.querySelector('#th-tabs [data-tab="inbox"]')`, 'the bar drawn');
    assert.deepEqual(await V.p.ev(`[...document.querySelectorAll('#th-tabs [role="tab"]')].map((b) => b.dataset.tab)`), ['inbox'], `${JSON.stringify(fo)}: no terminal tab while the token is asked`);
    await V.soon(`!!document.querySelector('#th-tabs [data-tab="inbox"]') && TERM.why === 'view'`, 'refused');
    assert.deepEqual(await V.p.ev(`[...document.querySelectorAll('#th-tabs [role="tab"]')].map((b) => b.dataset.tab)`), ['inbox'], `${JSON.stringify(fo)}: both terminal tabs hidden`);
  }
});

test('terminal A14b: held over 2 minutes on an unknown prompt adds the answer-it-here sentence; app_cursor makes ArrowUp ESC O A', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const hint = `document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent`;
  await focusScreen(R);
  await R.p.type('x');
  R.fake.set({ held: { count: 1, oldest_ms: 119000, prompt: 'unknown' } });
  await sleep(800);
  assert.doesNotMatch(await R.p.ev(hint), /waiting until/, 'under 2 minutes: no note');
  R.fake.set({ held: { count: 1, oldest_ms: 121000, prompt: 'unknown' } });
  await R.soon(`/waiting until you send or clear your line\\. Answer it here to let them through\\./.test(${hint})`, 'the note with the answer-it-here sentence');
  // cursor keys: as the program asked
  await arrowUp(R.p);
  await sleep(400);
  assert.equal(R.posts().at(-1).data, hex('\x1b[A'), 'normal mode: ESC [ A');
  R.fr.hooks.rewrite = (p, j) => (p.endsWith('/screen') || p.endsWith('/keys') ? { ...j, modes: { app_cursor: true, app_keypad: false } } : j);
  // a new screen (a 304 has no body to rewrite)
  R.fake.set({ lines: ['a program in cursor-key mode'] });
  await R.soon(`${screenText()}.includes('cursor-key mode')`, 'the new screen');
  await arrowUp(R.p);
  await sleep(600);
  assert.equal(R.posts().at(-1).data, hex('\x1bOA'), 'app_cursor: ESC O A');
});

test('terminal A14b: a slow read backs off to 2 s and a fast one comes back', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .xterm')`, 'drawn');
  // back-off: reads held 400 ms each; the gap after each grows to 2 s
  const reads = () => R.term(/\/supervisor\/screen$/);
  R.fr.hooks.delay = (p) => (p.endsWith('/screen') ? 400 : 0);
  const from = reads().length;
  await sleep(11000);
  const slow = reads().slice(from);
  const gaps = slow.slice(1).map((e, i) => e.start - slow[i].end);
  // 150 ms doubled after each slow read (300, 600, 1200), then held at 2 s
  assert.ok(gaps.some((g) => g >= 500 && g <= 1400), `slow reads: the gap doubles (${gaps})`);
  assert.ok(gaps.slice(-2).every((g) => g >= 1800 && g <= 2600), `slow reads: up to 2 s (${gaps})`);
  R.fr.hooks.delay = () => 0;
  await sleep(3500);
  const fast = reads().slice(-5);
  const gf = fast.slice(1).map((e, i) => e.start - fast[i].end);
  assert.ok(gf.every((g) => g < 400), `fast reads: back to 150 ms (${gf})`);
});
