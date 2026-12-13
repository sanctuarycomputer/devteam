// The side panel's Supervisor and Shell tabs (kit-614; terminal@1, test/contracts/terminal.md): headless Chrome
// on a real dashboard of a project of its own (threadsFixture), its /api/term/* routes answered by the contract's
// fake (test/fixtures/term-fake.mjs). One origin serves both: a small front server here sends /api/term/* to the
// fake and everything else to the dashboard, logs every terminal request, and can slow or rewrite an answer, or
// drop a header, as a test asks. Skipped where Chrome can't be driven, as the kit's other Chrome tests are.
// kit-1209: split from test/dashboard-terminal-tabs.test.mjs (whole tests)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { canDrive } from './lib/chrome.mjs';
import { sleep, shared, base, open, pickTerm, pickThreads } from './lib/kit-1209-dashboard-terminal-tabs.mjs';

after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });

const pollRig = (R) => {
  const reads = () => R.term(/\/supervisor\/screen$/).length;
  return {
    polling: async (what) => { const a = reads(); await sleep(800); assert.ok(reads() - a >= 3, `${what}: polling (${reads() - a} reads in 800 ms)`); },
    still: async (what) => { await sleep(400); const a = reads(); await sleep(1200); assert.equal(reads() - a, 0, `${what}: no reads`); },
  };
};

test('terminal A11: the screen polls only while the document is visible and its box is seen', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const reads = () => R.term(/\/supervisor\/screen$/).length;
  const polling = async (what) => { const a = reads(); await sleep(800); assert.ok(reads() - a >= 3, `${what}: polling (${reads() - a} reads in 800 ms)`); };
  const still = async (what) => { await sleep(400); const a = reads(); await sleep(1200); assert.equal(reads() - a, 0, `${what}: no reads`); };
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .xterm')`, 'drawn');
  await polling('the tab shown');
  // the document hidden
  await R.p.ev(`Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); true`);
  await still('the document hidden');
  await R.p.ev(`delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); true`);
  await polling('visible again');
  // the box off screen: the IntersectionObserver no longer sees it
  await R.p.ev(`document.querySelector('.term-box[data-term="supervisor"]').style.cssText = 'position: fixed; left: -5000px; top: 0; width: 300px; height: 300px'; true`);
  await still('the box off screen');
  await R.p.ev(`document.querySelector('.term-box[data-term="supervisor"]').style.cssText = ''; true`);
  await polling('the box back');
});

test('terminal A11: the poll stops when the panel closes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const { polling, still } = pollRig(R);
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .xterm')`, 'drawn');
  await polling('the tab shown');
  await R.p.click('#th-close');
  await still('the panel closed');
});

test('terminal A11: the poll stops when another tab is chosen', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { hash: '#overview?th=supervisor' });
  const reads = () => R.term(/\/supervisor\/screen$/).length;
  const polling = async (what) => { const a = reads(); await sleep(800); assert.ok(reads() - a >= 3, `${what}: polling (${reads() - a} reads in 800 ms)`); };
  const still = async (what) => { await sleep(400); const a = reads(); await sleep(1200); assert.equal(reads() - a, 0, `${what}: no reads`); };
  await R.soon(`!!document.querySelector('.term-box[data-term="supervisor"] .xterm')`, 'drawn');
  await polling('the tab shown');
  // another tab (kit-712: Threads through Inbox and its filter; Supervisor again through Terminal and its sub bar)
  await pickThreads(R);
  await still('the Threads tab chosen');
  await pickTerm(R, 'supervisor');
  await polling('Supervisor again');
});

test("terminal A11: in the hub's frame, hub-visible false stops the poll and true starts it again; before a hub-base it is ignored", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' }, async (t) => {
  const R = await open(t, { ready: false, hash: '' });
  const reads = () => R.term(/\/supervisor\/screen$/).length;
  const port = R.fr.port;
  await R.p.send('Page.navigate', { url: `http://localhost:${port}/__hub?h=${encodeURIComponent('#overview?th=supervisor')}` });
  await R.soon(`(() => { try { return document.getElementById('f').contentWindow.length >= 0; } catch { return false; } })()`, 'the hub page');
  const until = async (f, what) => { const end = Date.now() + 20000; while (!f()) { if (Date.now() > end) assert.fail(what); await sleep(100); } };
  await until(() => reads() >= 3, 'the framed tab polls');
  const post = (v) => R.p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-visible', visible: ${v} }, 'http://127.0.0.1:${port}'); true`);
  // before any hub-base (dashboard-shell@3): ignored, the tab keeps polling
  await post(false);
  await sleep(500);
  const b0 = reads();
  for (const end = Date.now() + 1200; reads() - b0 < 3 && Date.now() < end; ) await sleep(50);
  assert.ok(reads() - b0 >= 3, `hub-visible before a hub-base is ignored (${reads() - b0} reads)`);
  // a hub-base whose base isn't an http(s) address without credentials, of at most 2048 characters (@3): no origin kept
  for (const [what, base] of [['javascript:', 'javascript:alert(1)'], ['credentials', `http://u:p@localhost:${port}/#proj/`], ['2049 characters', `http://localhost:${port}/#${'a'.repeat(2049 - `http://localhost:${port}/#`.length)}`]]) {
    await R.p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-base', base: ${JSON.stringify(base)} }, 'http://127.0.0.1:${port}'); true`);
    await sleep(200);
    await post(false);
    await sleep(500);
    const b = reads();
    for (const end = Date.now() + 1200; reads() - b < 3 && Date.now() < end; ) await sleep(50);
    assert.ok(reads() - b >= 3, `a hub-base with a bad base (${what}) keeps no origin: hub-visible still ignored (${reads() - b} reads)`);
  }
  // the hub's base, as the hub sends it on the frame's load (laptop form)
  await R.p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-base', base: 'http://localhost:${port}/#proj/' }, 'http://127.0.0.1:${port}'); true`);
  await sleep(200);
  await post(false);
  await sleep(500);
  const a = reads();
  await sleep(1200);
  assert.equal(reads() - a, 0, 'no reads after hub-visible false');
  await post(true);
  await until(() => reads() - a >= 3, 'polling again after hub-visible true');
});
