// The side panel's Supervisor and Shell tabs (kit-614; terminal@1, test/contracts/terminal.md): headless Chrome
// on a real dashboard of a project of its own (threadsFixture), its /api/term/* routes answered by the contract's
// fake (test/fixtures/term-fake.mjs). One origin serves both: a small front server here sends /api/term/* to the
// fake and everything else to the dashboard, logs every terminal request, and can slow or rewrite an answer, or
// drop a header, as a test asks. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/dashboard-terminal-tabs.test.mjs (whole tests)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, shared, open, focusScreen, screenText, pasteIn, SUB } from './lib/kit-1209-dashboard-terminal-tabs.mjs';

// xterm.js as the page loads it: the old page from jsdelivr (5.5.0), the dashboard app from its own vendor/xterm/
// (kit-1966; the tree serves the app), each with the same integrity
const XTERM = 'https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js';
const XTERM_OWN = /\/vendor\/xterm\/xterm\.js$/;
const XTERM_SRI = 'sha384-M169f14mRZOXm3hD/v2Ti0ThIT/RnAQagXA9nlE15yHAtrW19gdePJh/HaTzUOe/';
after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });

// The router (dashboard-shell@3, th): th=supervisor and th=shell exclude t and u; opening a thread from a terminal tab
// gives th=open. The fixture's own threads: one shown in the panel, one on its subject's page.
const threadIds = (R) => R.p.ev(`(() => { const open = TL.threads.filter((t) => t.status === 'open'); const inPanel = open.find((t) => tlInPanel(t)); const onPage = open.find((t) => !tlInPanel(t) && !tlInboxHome(t) && t.subject?.kind !== 'artifact' && t.subject?.kind !== 'preview'); return { inPanel: inPanel?.id ?? null, onPage: onPage?.id ?? null }; })()`);

test('terminal routing: th=supervisor and th=shell drop t and u from the address (dashboard-shell@3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R0 = await open(t, { hash: '#overview' });
  const { inPanel } = await threadIds(R0);
  assert.ok(inPanel, 'the fixture has a thread shown in the panel');
  for (const w of ['supervisor', 'shell']) {
    const R = await open(t, { hash: `#overview?th=${w}&t=${inPanel}&u=u-20261101-000000000-owner` });
    await R.soon(`location.hash.includes('th=${w}') && !/[?&][tu]=/.test(location.hash)`, `th=${w}: t and u dropped, th kept (${w})`);
  }
});

test('terminal routing: a thread opened from a terminal tab opens on Threads (th=open), never beside th=supervisor', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const { inPanel, onPage } = await threadIds(R);
  assert.ok(inPanel && onPage, `the fixture has a thread in the panel and one on its subject's page: ${inPanel}, ${onPage}`);
  for (const id of [inPanel, onPage]) {
    await R.p.ev(`thGo({ th: 'supervisor' }); true`);
    await R.soon(`TH.th === 'supervisor'`, 'back on Supervisor');
    // a thread's link, as a card or a mention gives it (#talk/<id>, the router's tlRoute)
    await R.p.ev(`location.hash = ${JSON.stringify(`#talk/${id}`)}; true`);
    await R.soon(`TH.th === 'open' && TH.t === ${JSON.stringify(id)}`, `${id === inPanel ? 'in the panel' : "on its subject's page"}: th=open with t (${id})`);
  }
});

test("terminal A11: th=supervisor draws the fake's screen with xterm.js, loaded with its integrity hash only on the first open", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { fake: { lines: ['hello from the fake', '\x1b[32mgreen\x1b[0m line'] } });
  // not loaded before a terminal tab is open
  assert.equal(await R.p.ev(`performance.getEntriesByType('resource').filter((e) => /\\/xterm\\.(js|css)$/.test(new URL(e.name).pathname)).length + document.querySelectorAll('script[src$="/xterm.js"]').length`), 0, 'xterm.js is not asked for before a terminal tab opens');
  await R.p.ev(`location.hash = '#overview?th=supervisor'`);
  await R.soon(`${screenText()}.includes('hello from the fake')`, "the fake's screen drawn by xterm");
  assert.ok(await R.p.ev(`${screenText()}.includes('green line')`), 'an SGR line drawn as its text');
  const s = await R.p.ev(`(() => { const e = document.querySelector('script[src$="/xterm.js"]'); return e && { src: e.src, own: new URL(e.src).origin === location.origin, integrity: e.integrity, cross: e.crossOrigin }; })()`);
  assert.ok(s && (s.src === XTERM || (s.own && XTERM_OWN.test(s.src))), `xterm.js is loaded from jsdelivr at 5.5.0, or from the app's own vendor/xterm/: ${s?.src}`);
  assert.equal(s.integrity, XTERM_SRI, 'with its integrity hash');
  assert.equal(s.cross, 'anonymous');
  // kit-712: the Supervisor tab is the sub bar's, under the Terminal tab; each selected and enabled
  assert.equal(await R.p.ev(`document.querySelector('${SUB('supervisor')}').getAttribute('aria-selected')`), 'true', 'the Supervisor tab is selected');
  assert.equal(await R.p.ev(`document.querySelector('${SUB('supervisor')}').hasAttribute('aria-disabled')`), false, 'and enabled');
  assert.equal(await R.p.ev(`document.querySelector('#th-tabs [data-tab="terminal"]').getAttribute('aria-selected')`), 'true', 'under the Terminal tab, selected');
  assert.equal(await R.p.ev(`document.querySelector('#th-tabs [data-tab="terminal"]').hasAttribute('aria-disabled')`), false, 'the Terminal tab enabled');
});

test("terminal A11: typing 'echo hi' and Enter posts the bytes, in order, and the echo shows", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  await focusScreen(R);
  await R.p.type('echo hi');
  await R.p.key('Enter');
  await R.soon(`${screenText()}.includes('echo hi')`, 'the echo on the screen');
  // the Enter can be a post of its own, still out when the echo shows: wait for as many bytes as were typed
  for (const end = Date.now() + 20000; R.fake.typed('supervisor').join('').length < 'echo hi\r'.length && Date.now() < end; ) await sleep(50);
  const typed = R.fake.typed('supervisor').join('');
  assert.equal(typed, 'echo hi\r', 'exactly the keys, in order, once each');
  const ps = R.posts();
  assert.ok(ps.every((b, i) => b.seq === i + 1 && b.which === 'supervisor' && b.pane === '%1' && /^[A-Za-z0-9_-]{16,64}$/.test(b.page)), `seq counts up from 1 with the pane and page: ${JSON.stringify(ps)}`);
});

test('terminal A11: at most one key post is in flight; queued keys merge up to 4096 bytes; a failed post is not retried', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { sendMs: 400 } });
  await focusScreen(R);
  await R.p.type('abcd');
  // until n bytes are typed and every key post is answered (d-20261213-004115824: was a fixed 2 s, then 3 s)
  const typedAll = async (n) => { for (const end = Date.now() + 20000; R.fake.typed('supervisor').join('').length < n || R.term(/\/keys$/).some((e) => !e.end); await sleep(50)) if (Date.now() > end) assert.fail(`timed out: ${n} bytes typed`); };
  await typedAll(4);
  const ks = R.term(/\/keys$/);
  // never two at once: each post starts after the one before has been answered
  for (let i = 1; i < ks.length; i++) assert.ok(ks[i].start >= ks[i - 1].end, `post ${i + 1} started before post ${i} was answered`);
  assert.equal(R.fake.typed('supervisor').join(''), 'abcd');
  assert.ok(ks.length < 4, `the keys queued behind the first were merged: ${ks.length} posts`);
  // 5000 bytes typed at once while a post is in flight: merged into posts of at most 4096 bytes
  await R.p.type('x');
  await R.p.send('Input.insertText', { text: 'y'.repeat(5000) });
  await typedAll(5005);
  const sizes = R.posts().map((b) => (b.data ? b.data.length / 2 : 0));
  assert.ok(sizes.every((n) => n <= 4096), `no post over 4096 bytes: ${sizes}`);
  assert.equal(R.fake.typed('supervisor').join(''), `abcdx${'y'.repeat(5000)}`, 'every byte once, in order');
  // a failure: the fake's supervisor busy (503); one post, its error shown, the queue dropped, nothing resent
  R.fake.set({ busy: true, sendMs: 0 });
  const before = R.posts().length;
  await R.p.type('q');
  await R.soon(`/busy/.test(document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent)`, 'the busy words');
  await sleep(1500);
  assert.equal(R.posts().length, before + 1, 'the refused post is sent once and never retried');
  R.fake.set({ busy: false });
  await R.p.type('s');
  for (const end = Date.now() + 20000; !R.fake.typed('supervisor').join('').endsWith('s'); await sleep(100)) if (Date.now() > end) assert.fail('timed out: a post taken again');
  const seqs = R.posts().map((b) => b.seq);
  assert.ok(seqs.every((q, i) => i === 0 || q === seqs[i - 1] + 1), `seq counts up by one and a refused one is never reused: ${seqs}`);
  assert.equal(new Set(R.posts().map((b) => b.page)).size, 1, 'one page id for every post of a page load');
  // a 423 (the pane moved): the screen read again at once, not at the next poll
  R.fr.hooks.delay = (p) => (p.endsWith('/screen') ? 400 : 0);
  await sleep(3500);
  R.fr.hooks.answer = (path) => (path.endsWith('/keys') ? { status: 423, json: { error: 'the pane moved' } } : null);
  await R.p.type('m');
  await R.soon(`/pane moved/i.test(document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent)`, 'a 423: its words');
  const posted = R.term(/\/keys$/).at(-1).end;
  const after = () => R.term(/\/supervisor\/screen$/).find((e) => e.start >= posted);
  for (const end = Date.now() + 3000; !after() && Date.now() < end; ) await sleep(50);
  const next = after();
  // a read out when the 423 came (400 ms each here) is followed by a new one as soon as it ends
  assert.ok(next && next.start - posted < 700, `a 423 reads the screen at once (${next ? next.start - posted : 'none'} ms after; the poll was 2 s)`);
  R.fr.hooks.answer = () => null;
  R.fr.hooks.delay = () => 0;
  // a 500 carrying an exception's text: fixed words, the text never shown
  R.fake.set({ busy: false });
  R.fr.hooks.answer = (path) => (path.endsWith('/keys') ? { status: 500, json: { error: 'EACCES: permission denied, open /home/owner/.devteam/secret' } } : null);
  await R.p.type('r');
  await R.soon(`document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent.includes('had a problem')`, 'a 500: fixed words');
  assert.ok(!(await R.p.ev(`document.querySelector('.term-box[data-term="supervisor"]').textContent.includes('EACCES')`)), "a 500's own text is never shown");
});

test('terminal A11: a failed read shows its words until a read succeeds again, and failed reads back off', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const hint = `document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent`;
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .xterm')`, 'drawn');
  const reads = () => R.term(/\/supervisor\/screen$/).length;
  R.fr.hooks.answer = (p) => (p.endsWith('/screen') ? { status: 502, json: {} } : null);
  await R.soon(`/couldn't be read just now/.test(${hint})`, 'a failed read: its words');
  const a = reads();
  await sleep(3000);
  assert.ok(reads() - a <= 8, `failed reads back off: ${reads() - a} reads in 3 s`);
  R.fr.hooks.answer = () => null;
  R.fake.set({ lines: ['back again'] });
  await R.soon(`${screenText()}.includes('back again')`, 'a good read draws');
  await R.soon(`!/couldn't be read|didn't answer/.test(${hint}) && /Click the screen to type/.test(${hint})`, "a good read takes the read's words away");
});

test('terminal A11: a screen line carrying a query (DSR, a focus-report mode, an 8-bit CSI) types nothing back', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor', fake: { lines: ['ask \x1b[6n me', '\x1b[?1004h\x1b[c\u009b6n done'] } });
  await focusScreen(R);
  await R.soon(`${screenText()}.includes('done')`, 'drawn');
  await sleep(1500);
  assert.equal(R.posts().length, 0, 'no post without a key press');
});

test("terminal A11b: a multi-line paste asks 'Paste N lines?'; confirmed, one paste post; cancelled, nothing", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  await focusScreen(R);
  await R.p.ev(pasteIn('one\ntwo\nthree'));
  await R.soon(`document.querySelector('.term-box[data-term="supervisor"] .term-ask:not([hidden])')?.textContent.includes('Paste 3 lines?')`, 'the question');
  assert.equal(R.posts().length, 0, 'nothing sent while it asks');
  await R.p.click('.term-box[data-term="supervisor"] [data-term-paste="no"]');
  await sleep(800);
  assert.equal(R.posts().length, 0, 'cancelled: nothing sent');
  await R.p.ev(pasteIn('one\ntwo\nthree'));
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .term-ask:not([hidden])')`, 'asked again');
  await R.p.click('.term-box[data-term="supervisor"] [data-term-paste="yes"]');
  await sleep(800);
  const ps = R.posts();
  assert.equal(ps.length, 1, 'confirmed: one post');
  assert.deepEqual(Object.keys(ps[0]).sort(), ['page', 'pane', 'paste', 'seq', 'token', 'which'], 'a paste post, not keys');
  assert.equal(ps[0].paste, 'one\ntwo\nthree', 'the text whole');
  // a one-line paste goes without asking; its bracket markers are left to the server to drop (kit-612 F1)
  await R.p.ev(pasteIn('a\x1b[201~b'));
  await sleep(800);
  assert.equal(R.posts().length, 2, 'a one-line paste is sent without a question');
  assert.equal(R.posts()[1].paste, 'a\x1b[201~b', 'as it was pasted: the server drops bracket markers (terminal@1 §8)');
  // the cap counts UTF-8 bytes: 60,000 characters of é are 120,000 bytes
  await R.p.ev(pasteIn('é'.repeat(60000)));
  await R.soon(`/too large/.test(document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent)`, 'too large in bytes');
  assert.equal(R.posts().length, 2, 'nothing of it sent: the cap is in bytes');
  // too large for one post: refused here, whole
  await R.p.ev(pasteIn('"'.repeat(60000)));
  await R.soon(`/too large/.test(document.querySelector('.term-box[data-term="supervisor"] .term-hint').textContent)`, 'too large');
  assert.equal(R.posts().length, 2, 'nothing of it sent');
  // keys never merge into a queued paste, nor a paste into keys: a key in flight, a paste and a key behind it
  R.fake.set({ sendMs: 600 });
  await R.p.type('k');
  await sleep(100);
  await R.p.ev(pasteIn('p1'));
  await R.p.type('q');
  for (const end = Date.now() + 10000; R.posts().length < 5 && Date.now() < end; ) await sleep(100);
  R.fake.set({ sendMs: 0 });
  const tail = R.posts().slice(2).map((b) => (b.paste !== undefined ? `paste:${b.paste}` : `data:${Buffer.from(b.data, 'hex')}`));
  assert.deepEqual(tail, ['data:k', 'paste:p1', 'data:q'], 'three posts, in order, a paste never merged with keys');
});
