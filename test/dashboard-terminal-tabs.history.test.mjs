// The side panel's Supervisor and Shell tabs (kit-614; terminal@1, test/contracts/terminal.md): headless Chrome
// on a real dashboard of a project of its own (threadsFixture), its /api/term/* routes answered by the contract's
// fake (test/fixtures/term-fake.mjs). One origin serves both: a small front server here sends /api/term/* to the
// fake and everything else to the dashboard, logs every terminal request, and can slow or rewrite an answer, or
// drop a header, as a test asks. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/dashboard-terminal-tabs.test.mjs (whole tests)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, shared, open, focusScreen, screenText, pickTerm } from './lib/kit-1209-dashboard-terminal-tabs.mjs';

after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });


// kit-800, terminal@1 §7: the wheel past the top of the screen reads the history above it into xterm's scrollback.
// Each step compares xterm's whole buffer with the lines it should hold: in order, none twice, none missed.
const EARLY = Array.from({ length: 1200 }, (_, i) => `early ${String(i + 1).padStart(4, '0')}`);
const ROWS = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => `screen ${String(a + i).padStart(2, '0')}`);
const NEXT = (n) => Array.from({ length: n }, (_, i) => `next ${i + 1}`);
const MORE = Array.from({ length: 64 }, (_, i) => `more ${String(i + 1).padStart(2, '0')}`);
const BUFFER = `(() => { const b = termTab('supervisor').term.buffer.active, out = []; for (let i = 0; i < b.length; i++) out.push(b.getLine(i).translateToString(true)); while (out.length && out.at(-1) === '') out.pop(); return JSON.stringify(out); })()`;
// xterm's whole buffer, waited for until it is want; else the first line that differs, with its neighbours
async function bufferIs(R, want, what) {
  let got = '[]';
  for (const end = Date.now() + 15000; Date.now() < end; await sleep(100)) if ((got = await R.p.ev(BUFFER)) === JSON.stringify(want)) return;
  const g = JSON.parse(got), first = g.findIndex((l, i) => l !== want[i]);
  assert.fail(`${what}: ${g.length} lines for ${want.length}; first difference at ${first}: ${JSON.stringify(g.slice(Math.max(0, first - 2), first + 3))} for ${JSON.stringify(want.slice(Math.max(0, first - 2), first + 3))}`);
}
// xterm's rows lower than its viewport element, which sits at its top: what a wheel xterm skipped leaves (wheel, below)
const STUCK = `(() => { const t = termTab('supervisor').term; return !!t && t.buffer.active.viewportY > 0 && t.element.querySelector('.xterm-viewport').scrollTop === 0; })()`;
// xterm's scroll state and the history held, printed when a wheel never shows its line
const STATE = `(() => { const s = termTab('supervisor'), b = s.term?.buffer.active; return JSON.stringify({ viewportY: b?.viewportY, length: b?.length, scrollTop: s.term?.element.querySelector('.xterm-viewport').scrollTop, hist: s.hist?.lines.length ?? null, histBusy: s.histBusy }); })()`;
// one wheel turn up over the screen
async function wheel(R) {
  const at = await R.p.at('.term-box[data-term="supervisor"] .term-screen');
  // xterm 5.5.0 skips the scroll event its own move of the viewport element fires (a paint's), and a wheel handled
  // before that event is dispatched is skipped with it: at 2000 px that leaves the element at its top and xterm's rows
  // lower, where no wheel up moves either again (CI runs 48934150079, 49055248095). A short turn down first, which
  // xterm reads, joins them again
  if (await R.p.ev(STUCK) && (console.log('# k1600 stuck ' + (await R.p.ev(STATE))), true)) await R.p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: 100 });
  await R.p.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: -2000 });
}
// the wheel turned up until line shows in xterm's rows
async function wheelTo(R, line) {
  for (const end = Date.now() + 20000; Date.now() < end; ) {
    await wheel(R);
    await sleep(150);
    if (await R.p.ev(`${screenText()}.split('\\n').includes(${JSON.stringify(line)})`)) return true;
  }
  // the state it ended in, so a red names it (kit-1600)
  console.log('# wheelTo ' + line + ': ' + (await R.p.ev(STATE).catch((e) => e.message)));
  return false;
}

test("terminal A12: th=shell posts shell/open once and draws the shell; an ended shell shows 'The shell ended.' with Open a new shell", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=shell', fake: { shell: false, lines: ['SUPERVISOR-PANE-ONLY'] } });
  await R.soon(`!!document.querySelector('.term-box[data-term="shell"] .xterm')`, 'the shell drawn');
  await sleep(400);
  assert.ok(!(await R.p.ev(`${screenText('shell')}.includes('SUPERVISOR-PANE-ONLY')`)), "the Shell tab draws the shell's screen, never the supervisor's");
  await focusScreen(R, 'shell');
  await R.p.type('ls');
  await R.soon(`${screenText('shell')}.includes('ls')`, 'typed into the shell');
  assert.deepEqual(R.fake.typed('supervisor'), [], "nothing typed into the supervisor's pane");
  // another tab and back: no second open (kit-712: Supervisor and Shell on Terminal's sub bar)
  await pickTerm(R, 'supervisor');
  await pickTerm(R, 'shell');
  await sleep(600);
  const opens = R.term(/\/shell\/open$/);
  assert.equal(opens.length, 1, 'shell/open posted once');
  const b = JSON.parse(opens[0].body);
  assert.ok(b.which === 'shell' && b.cols >= 20 && b.cols <= 500 && b.rows >= 5 && b.rows <= 200, `the panel's size: ${opens[0].body}`);
  // the shell exits
  R.fake.set({ shell: false });
  await R.soon(`document.querySelector('.term-box[data-term="shell"] .term-state:not([hidden])')?.textContent.includes('The shell ended.')`, 'The shell ended.');
  // a read of the ended shell still out when Open a new shell is pressed: its gone answer, held 1.5 s, comes after the
  // new shell's screen and is dropped (final-1b 1b-1)
  const before = R.term(/\/shell\/screen$/).length;
  let once = true;
  R.fr.hooks.answer = (p) => (p.endsWith('/shell/screen') && once ? ((once = false), { status: 200, ms: 1500, json: { v: 1, which: 'shell', state: 'gone', pane: null, cols: 0, rows: 0, lines: [], cursor: { x: 0, y: 0, visible: false }, modes: { app_cursor: false, app_keypad: false }, history_size: 0, held: { count: 0, oldest_ms: 0, prompt: 'readable' }, etag: 'stale' } }) : null);
  for (const end = Date.now() + 8000; R.term(/\/shell\/screen$/).length === before; await sleep(50)) if (Date.now() > end) assert.fail('timed out: a read of the ended shell out');
  await R.p.click('.term-box[data-term="shell"] [data-term-newshell]');
  await R.soon(`!!document.querySelector('.term-box[data-term="shell"] .term-state[hidden]')`, 'a new shell drawn');
  assert.equal(R.term(/\/shell\/open$/).length, 2, 'Open a new shell posts shell/open again');
  await sleep(2000);
  R.fr.hooks.answer = () => null;
  assert.ok(await R.p.ev(`document.querySelector('.term-box[data-term="shell"] .term-state').hidden`), "a read from before the new shell's open is dropped: no 'The shell ended.' on the new shell");
});

test('terminal S1: the wheel past the top reads earlier lines from history, in order, meeting the live screen with none twice', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  // 1200 lines written before the page opened, 24 on the screen
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { history: EARLY, lines: ROWS(1, 24) } });
  await R.soon(`${screenText()}.includes('screen 24')`, 'the screen drawn');
  assert.ok(await wheelTo(R, 'early 0701'), `S1a: wheeling up shows a line written before the page opened (history reads: ${R.term(/\/history$/).length})`);
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24)], 'S1a: the 500 lines above the screen, in order');
  // the screen scrolls 3 lines: they join the scrollback's end once
  R.fake.set({ history: [...EARLY, ...ROWS(1, 3)], lines: [...ROWS(4, 24), ...NEXT(3)] });
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24), ...NEXT(3)], 'S1b: lines that scrolled off the screen join the history once');
  // at the history limit: 3 more scroll off and the 3 oldest drop, history_size stays 1203
  R.fake.set({ history: [...EARLY, ...ROWS(1, 6)].slice(3), lines: [...ROWS(7, 24), ...NEXT(6)] });
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24), ...NEXT(6)], 'S1c: at the history limit the lines that scrolled off join once');
  // 3 more scroll off at the limit while the page's screen reads are held, so the next older read meets numbers
  // shifted by 3 that no screen told it of: it finds the held lines by their text, and the line at the top stays in
  // view (a read that lost them would start again from the screen)
  let release = null;
  const held = new Promise((r) => { release = r; });
  R.fr.hooks.delay = (p) => (p.endsWith('/screen') ? held : 0);
  await sleep(400);
  R.fake.set({ history: [...EARLY, ...ROWS(1, 9)].slice(6), lines: [...ROWS(10, 24), ...NEXT(9)] });
  const top = `termTab('supervisor').term.buffer.active.viewportY`;
  for (const end = Date.now() + 20000; (await R.p.ev(top)) !== 0 && Date.now() < end; await sleep(150)) await wheel(R);
  const reads = R.term(/\/history$/).length;
  for (const end = Date.now() + 10000; R.term(/\/history$/).length === reads && Date.now() < end; await sleep(150)) await wheel(R);
  await R.soon(`!termTab('supervisor').histBusy`, 'the older read answered');
  await sleep(300);
  assert.equal(await R.p.ev(`${screenText()}.split('\\n')[0]`), 'early 0701', 'S1d: the read of older lines keeps the line at the top in view');
  R.fr.hooks.delay = () => 0;
  release();
  // the held screen comes: its 3 lines join the history found through the shift, which is still held (a history
  // let go here would be read again by the next wheel, so this is the one place a drop shows)
  await bufferIs(R, [...EARLY.slice(235), ...ROWS(1, 24), ...NEXT(9)], 'S1d: the screen held back meets the history read through the shift');
  // then on up to the oldest line tmux still holds
  assert.ok(await wheelTo(R, 'early 0007'), 'S1d: wheeling on up shows the oldest line left');
  await bufferIs(R, [...EARLY.slice(6), ...ROWS(1, 24), ...NEXT(9)], 'S1d: the older lines and the held screen meet the held ones with none twice');
  // the screen changes with nothing scrolled off (a spinner, say): the history stays as it was
  const now = [...ROWS(10, 24), ...NEXT(8), 'next 9 changed'];
  R.fake.set({ lines: now });
  await bufferIs(R, [...EARLY.slice(6), ...ROWS(1, 24), ...NEXT(8), 'next 9 changed'], 'S1e: a screen change with nothing scrolled off keeps the history');
  // 64 lines scroll off between two screens at the limit (more than one short read looks past): all join, once
  R.fake.set({ history: [...EARLY, ...ROWS(1, 9), ...now, ...MORE.slice(0, 40)].slice(6 + 64), lines: MORE.slice(40) });
  await bufferIs(R, [...EARLY.slice(6), ...ROWS(1, 24), ...NEXT(8), 'next 9 changed', ...MORE], 'S1f: 64 lines scrolled off at the limit join once');
});

for (let n = 1; n <= 20; n++) test(`terminal S2 (${n}/20): a pane that shrinks with its cursor on the last row leaves no old rows in the scrollback`, { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const OLD = Array.from({ length: 100 }, (_, i) => `old ${String(i + 1).padStart(3, '0')}`);
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { history: OLD, lines: ROWS(1, 24) } });
  await R.soon(`${screenText()}.includes('screen 24')`, 'the screen drawn');
  // the cursor to the last row: 23 Enters, echoed by the fake as new rows with no scroll
  await focusScreen(R);
  for (let i = 0; i < 23; i++) await R.p.key('Enter');
  await R.soon(`termTab('supervisor').screen?.cursor.y === 23`, 'the cursor on the last row');
  // 24 rows to 20: the fake's top 4 rows go to its history; xterm's scrollback, read or not, holds none of them
  R.fake.set({ rows: 20 });
  await bufferIs(R, ROWS(5, 24), 'S2a: with no history read, the buffer is the screen alone');
  assert.ok(await wheelTo(R, 'old 001'), 'S2b: wheeling up shows the first line');
  await bufferIs(R, [...OLD, ...ROWS(1, 24)], 'S2b: the history above the screen');
  // 20 rows to 16 while the owner reads the history (scrolled up): the 4 rows join it once (the buffer it should be
  // is the one before, so it is read only once the 16-row screen is drawn)
  R.fake.set({ rows: 16 });
  await R.soon(`termTab('supervisor').term.rows === 16 && !termTab('supervisor').histBusy`, 'the 16-row screen drawn');
  await sleep(300);
  await bufferIs(R, [...OLD, ...ROWS(1, 24)], 'S2b: after a shrink with the history held, none twice');
});

test('terminal S3: lines that scroll off while the first history read is out join it once', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { history: EARLY, lines: ROWS(1, 24) } });
  await R.soon(`${screenText()}.includes('screen 24')`, 'the screen drawn');
  // the first history read is held; the screen scrolls 3 lines and is drawn meanwhile (no history held yet)
  let release = null;
  const held = new Promise((r) => { release = r; });
  R.fr.hooks.delay = (p) => (p.endsWith('/history') ? held : 0);
  await wheel(R);
  await R.soon(`termTab('supervisor').histBusy`, 'the first read out');
  R.fake.set({ history: [...EARLY, ...ROWS(1, 3)], lines: [...ROWS(4, 24), ...NEXT(3)] });
  await R.soon(`${screenText()}.includes('next 3')`, 'the scrolled screen drawn while the read is out');
  R.fr.hooks.delay = () => 0;
  release();
  // the read, asked from the older screen, meets the newer one: the 3 lines between join once
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24), ...NEXT(3)], 'S3: lines that scrolled off during the first read join it once');
});

test('terminal S4: a screen that comes while a history read is out, with history held, is drawn after it and its lines join once', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { history: EARLY, lines: ROWS(1, 24) } });
  await R.soon(`${screenText()}.includes('screen 24')`, 'the screen drawn');
  assert.ok(await wheelTo(R, 'early 0701'), 'S4: the first read shows early 0701');
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24)], 'S4: the first read held');
  // history reads held: the screen scrolls 3 lines and its seam read goes out; 3 more scroll off while it is out
  let release = null;
  let held = new Promise((r) => { release = r; });
  R.fr.hooks.delay = (p) => (p.endsWith('/history') ? held : 0);
  R.fake.set({ history: [...EARLY, ...ROWS(1, 3)], lines: [...ROWS(4, 24), ...NEXT(3)] });
  await R.soon(`termTab('supervisor').histBusy`, 'S4a: the seam read out');
  R.fake.set({ history: [...EARLY, ...ROWS(1, 6)], lines: [...ROWS(7, 24), ...NEXT(6)] });
  await R.soon(`termTab('supervisor').screen?.history_size === 1206`, 'S4a: the newer screen read while the seam read is out');
  R.fr.hooks.delay = () => 0;
  release();
  await bufferIs(R, [...EARLY.slice(700), ...ROWS(1, 24), ...NEXT(6)], 'S4a: a screen that came while the seam read was out is drawn after it, its lines once');
  // an older read held at the top while 3 more scroll off: the screen waits for it, then joins once
  held = new Promise((r) => { release = r; });
  R.fr.hooks.delay = (p) => (p.endsWith('/history') ? held : 0);
  const top = `termTab('supervisor').term.buffer.active.viewportY`;
  for (const end = Date.now() + 20000; (await R.p.ev(top)) !== 0 && Date.now() < end; await sleep(150)) await wheel(R);
  for (const end = Date.now() + 10000; !(await R.p.ev(`termTab('supervisor').histBusy`)) && Date.now() < end; await sleep(150)) await wheel(R);
  await R.soon(`termTab('supervisor').histBusy`, 'S4b: the older read out');
  R.fake.set({ history: [...EARLY, ...ROWS(1, 9)], lines: [...ROWS(10, 24), ...NEXT(9)] });
  await R.soon(`termTab('supervisor').screen?.history_size === 1209`, 'S4b: the newer screen read while the older read is out');
  R.fr.hooks.delay = () => 0;
  release();
  await bufferIs(R, [...EARLY.slice(232), ...ROWS(1, 24), ...NEXT(9)], 'S4b: a screen that came while the older read was out is drawn after it, its lines once');
});

test('terminal S5: at the history limit, a held top of repeated lines is found at its one true place, none doubled', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  // 600 lines, then 40 the same, then 460: the first read holds the last 500, so its top is the 40 repeated lines
  const A = Array.from({ length: 600 }, (_, i) => `a ${String(i + 1).padStart(4, '0')}`);
  const SAME = Array(40).fill('~ same ~');
  const B = Array.from({ length: 460 }, (_, i) => `b ${String(i + 1).padStart(3, '0')}`);
  const HIST = [...A, ...SAME, ...B];
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { history: HIST, lines: ROWS(1, 24) } });
  await R.soon(`${screenText()}.includes('screen 24')`, 'the screen drawn');
  assert.ok(await wheelTo(R, '~ same ~'), 'S5: the first read shows the repeated lines');
  await bufferIs(R, [...SAME, ...B, ...ROWS(1, 24)], 'S5: the first read held');
  // at the limit, 3 scroll off and the 3 oldest drop while the page's screen reads are held: the older read meets
  // numbers shifted by 3 that no screen told it of, and its held top matches at 4 places
  let release = null;
  const held = new Promise((r) => { release = r; });
  R.fr.hooks.delay = (p) => (p.endsWith('/screen') ? held : 0);
  await sleep(400);
  R.fake.set({ history: [...HIST, ...ROWS(1, 3)].slice(3), lines: [...ROWS(4, 24), ...NEXT(3)] });
  const top = `termTab('supervisor').term.buffer.active.viewportY`;
  for (const end = Date.now() + 20000; (await R.p.ev(top)) !== 0 && Date.now() < end; await sleep(150)) await wheel(R);
  const reads = R.term(/\/history$/).length;
  for (const end = Date.now() + 10000; R.term(/\/history$/).length === reads && Date.now() < end; await sleep(150)) await wheel(R);
  await R.soon(`!termTab('supervisor').histBusy`, 'S5: the older read answered');
  R.fr.hooks.delay = () => 0;
  release();
  await bufferIs(R, [...A.slice(167), ...SAME, ...B, ...ROWS(1, 24), ...NEXT(3)], 'S5: the older read through a shift past repeated lines, none doubled');
});
