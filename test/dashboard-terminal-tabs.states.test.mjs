// The side panel's Supervisor and Shell tabs (kit-614; terminal@1, test/contracts/terminal.md): headless Chrome
// on a real dashboard of a project of its own (threadsFixture), its /api/term/* routes answered by the contract's
// fake (test/fixtures/term-fake.mjs). One origin serves both: a small front server here sends /api/term/* to the
// fake and everything else to the dashboard, logs every terminal request, and can slow or rewrite an answer, or
// drop a header, as a test asks. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/dashboard-terminal-tabs.test.mjs (whole tests)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, shared, open, focusScreen, pasteIn } from './lib/kit-1209-dashboard-terminal-tabs.mjs';

after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });

test("terminal A13: state gone shows 'The supervisor isn't running.' with the recover command and polls every 5 s", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { supervisor: 'gone' } });
  const st = `document.querySelector('.term-box[data-term="supervisor"] .term-state:not([hidden])')`;
  await R.soon(`${st}?.textContent.includes("The supervisor isn't running.")`, 'the words');
  assert.ok(await R.p.ev(`${st}.querySelector('code').textContent === 'node docs/devteam/scripts/devteam.mjs recover'`), 'the recover command');
  assert.equal(await R.p.ev(`!!${st}.querySelector('[data-term-terminal]')`), false, 'no Terminal page link on a laptop');
  const at = R.term(/\/supervisor\/screen$/).length;
  await sleep(6000);
  const n = R.term(/\/supervisor\/screen$/).length - at;
  assert.ok(n >= 1 && n <= 2, `every 5 s while it is gone: ${n} reads in 6 s`);
  // on a box, the Terminal page's link: the same draw with this page's address as a box's
  const html = await R.p.ev(`(() => { const h = hostHere({ host: '4321.box.example', protocol: 'https:' }, null); return h && h.box; })()`);
  assert.equal(html, 'box.example');
  R.fake.set({ supervisor: 'live' });
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .term-state[hidden]')`, 'back once it runs');
});

test('terminal A13: on a box the not-running state links the Terminal page', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { supervisor: 'gone' } });
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .term-state:not([hidden])')`, 'gone');
  // where the page is: a box's <port>.<name> (hostHere's own rule); the same draw then carries the link
  const href = await R.p.ev(`(() => { const real = window.hostHere; window.hostHere = () => ({ box: 'box.example' }); try { termPaint('supervisor'); return document.querySelector('.term-box[data-term="supervisor"] [data-term-terminal]')?.getAttribute('href'); } finally { window.hostHere = real; } })()`);
  assert.equal(href, 'http://box.example/#terminal');
});

test('terminal A13: with the xterm.js script blocked the tab shows the plain screen and sends no keys', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { lines: ['plain \x1b[1mbold\x1b[0m'] }, setup: (p) => p.send('Network.setBlockedURLs', { urls: ['*@xterm/xterm*', '*/vendor/xterm/*'] }) });
  const box = `document.querySelector('.term-box[data-term="supervisor"]')`;
  try { await R.soon(`${box}?.querySelector('.term-plain:not([hidden])')?.textContent.trimEnd() === 'plain bold'`, 'the plain screen'); } catch (e) { throw new Error(`${e.message}: ${await R.p.ev(`JSON.stringify({ lib: String(TERM.lib), html: ${box}?.innerHTML.slice(0, 900) })`).catch((x) => x.message)}`); }
  assert.match(await R.p.ev(`${box}.querySelector('.term-hint').textContent`), /typing is off/);
  await R.p.click('.term-box[data-term="supervisor"] .term-plain');
  await R.p.type('x');
  await R.p.key('Enter');
  await sleep(800);
  assert.equal(R.posts().length, 0, 'no keys sent');
});

for (const [why, words, how] of [
  ['not-loopback', "only work on this machine's own address", { fake: { refuse: 'not-loopback' } }],
  ['cross-site', "This browser can't use the terminal tabs", { noFetchSite: true }],
]) {
  test(`terminal A13: a ${why} refusal shows its note and stops asking`, { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
    const R = await open(t, { hash: '#overview?th=supervisor', fake: how.fake ?? {}, setup: (p, fr) => { if (how.noFetchSite) fr.hooks.noFetchSite = true; } });
    await R.soon(`document.querySelector('.term-box[data-term="supervisor"] .term-state:not([hidden])')?.textContent.includes(${JSON.stringify(words)})`, 'the note');
    await sleep(1500);
    const tokens = R.term(/\/token$/).length;
    assert.equal(tokens, why === 'cross-site' ? 2 : 1, `asked ${why === 'cross-site' ? 'twice' : 'once'}`);
    assert.equal(R.term(/\/screen$/).length, 0, 'and no screen read');
    assert.equal(await R.p.ev(`document.querySelector('.term-box[data-term="supervisor"] .term-state').textContent.includes(${JSON.stringify(why)})`), false, 'the code is never shown');
  });
}

test('terminal A13: the /view/ page keeps both slots disabled', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { path: '/view/artifact/nothing-here', hash: '', ready: false });
  // kit-712: both terminals sit under the one Terminal tab, so the slot kept disabled is that tab
  await R.soon(`!!document.querySelector('#th-tabs [data-tab="terminal"]') || (typeof thDraw === 'function' && (thGo({ th: 'open' }), false))`, 'the panel drawn');
  assert.equal(await R.p.ev(`document.querySelector('#th-tabs [data-tab="terminal"]').getAttribute('aria-disabled')`), 'true');
  assert.equal(R.term(/./).length, 0, 'the /view/ page asks nothing of the terminal routes');
});

test('terminal A13: a refused shell/open shows its words with Try again, which stays and opens the shell', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  // the open's answer held until released, and a redraw while it is out (thDraw ends in termSync, as the panel's
  // slide end does on its own): a screen read started then is of a shell not open yet, the read CI saw (kit-1248)
  let release;
  const held = new Promise((r) => { release = r; });
  const R = await open(t, { hash: '#overview?th=shell', fake: { shell: false, openFails: true }, setup: (p, fr) => { fr.hooks.delay = (u) => (u.endsWith('/shell/open') ? held : 0); } });
  await R.soon("termTab('shell').opening === true", 'the open out');
  await R.p.ev('(thDraw(), true)');
  release();
  const again = `!!document.querySelector('.term-box[data-term="shell"] .term-state:not([hidden]) [data-term-newshell]')?.textContent.includes('Try again')`;
  await R.soon(again, 'the refusal with Try again');
  await sleep(1200);
  assert.ok(await R.p.ev(again), 'Try again stays: no read takes the refusal away');
  assert.equal(R.term(/\/shell\/screen$/).length, 0, 'a refused open reads no screen');
  R.fake.set({ openFails: false });
  R.fr.hooks.delay = () => 0;
  await R.p.click('.term-box[data-term="shell"] [data-term-newshell]');
  await R.soon(`!!document.querySelector('.term-box[data-term="shell"] .xterm') && document.querySelector('.term-box[data-term="shell"] .term-state').hidden`, 'Try again opens the shell');
  assert.equal(R.term(/\/shell\/open$/).length, 2, 'Try again posts shell/open again');
});

test('terminal A13: held kit messages behind an open owner line show the waiting note', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const hint = `document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent`;
  await focusScreen(R);
  // held lines alone (a question on the pane held them): no note
  R.fake.set({ held: { count: 2, oldest_ms: 130000, prompt: 'readable' } });
  await sleep(800);
  assert.doesNotMatch(await R.p.ev(hint), /waiting until/, 'the count alone never shows the note');
  await R.p.type('half a line');
  await R.soon(`/Messages for the supervisor are waiting until you send or clear your line\\./.test(${hint})`, 'the note, behind the open line');
  assert.doesNotMatch(await R.p.ev(hint), /Answer it here/, 'a readable prompt: no answer-it-here sentence');
  await R.p.key('Enter');
  await R.soon(`!/waiting until/.test(${hint})`, 'a line sent: no note');
  // a paste leaves the line open (it never submits); Ctrl+C ends it
  await R.p.ev(pasteIn('pasted'));
  await R.soon(`/waiting until/.test(${hint})`, 'a paste leaves the line open: the note');
  for (const type of ['keyDown', 'keyUp']) await R.p.send('Input.dispatchKeyEvent', { type, key: 'c', code: 'KeyC', modifiers: 2, windowsVirtualKeyCode: 67 });
  await R.soon(`!/waiting until/.test(${hint})`, 'Ctrl+C ends the line: no note');
  // a post the server didn't take changes nothing
  R.fr.hooks.rewrite = (p, j) => (p.endsWith('/keys') ? { ...j, taken: false } : j);
  await R.p.type('z');
  await sleep(800);
  assert.doesNotMatch(await R.p.ev(hint), /waiting until/, 'a post not taken leaves the line as it was');
  R.fr.hooks.rewrite = null;
  // exactly 2 minutes is over the threshold
  R.fake.set({ held: { count: 1, oldest_ms: 120000, prompt: 'readable' } });
  await sleep(800);
  await R.p.type('y');
  await R.soon(`/waiting until/.test(${hint})`, 'held exactly 2 minutes: the note');
});
