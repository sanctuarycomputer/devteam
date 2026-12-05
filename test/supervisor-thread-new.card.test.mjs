// kit-108: the supervisor starts its own thread about a question or goal (thread new --subject, run as
// the supervisor), with its own cap of 20 open; and a supervisor's or responder's turn nothing asked for
// (no owed owner turn, no open handoff, no --re to its own pending turn) names what it is about, on the
// thread's subject, or is refused. The dashboard labels such a thread as from the supervisor.
// Ports: none of its own (lib/kit.mjs's +0 hub, +1..25)
// kit-1208: supervisor-thread-new.card: A17; split from test/supervisor-thread-new.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dashboardOnFreePort, until, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn, POLL_FAST } from './lib/dashboard-page.mjs';
import { subjectOf } from './lib/kit-1208-supervisor-thread-new.mjs';

test('kit-108 A17: in Chrome, a supervisor-started thread is labelled from the supervisor in the list and the card, and the owner replies, resolves and reopens it', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 }, async (t) => {
  const later = cleanup(t);
  const F = threadsFixture('sup-thread-chrome');
  later(() => F.done());
  // (kit-713: a thread about an open question is that question's chat, with no row of its own in the Inbox feed, so the
  // supervisor's thread here is about the goal: a row under Threads, as a question's had)
  const T = F.sup(['thread', 'new', '--subject', subjectOf(`goal:${F.goal}`), '--title', 'Your answer', '--', 'I recorded your answer on sales.']).split('\n')[0];
  const O = F.owner(['thread', 'new', 'Mine', '--title', 'Mine']).split('\n')[0];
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
  const soon = soonIn(p);
  const still = async (f) => { await p.ev('window.__still()'); try { return await f(); } finally { await p.ev('window.__stir()'); } };
  const released = () => soon('!TL.pressed && PRESSED === 0', 'the release handled');
  const click = (sel) => still(async () => { await p.click(sel); await released(); });
  const threads = () => JSON.parse(F.owner(['thread', 'list', '--all', '--json']));
  const onThreads = async () => {
    if (!await p.ev(`document.body.classList.contains('threads-open')`)) await click('.pagebar .tt');
    await soon(`document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'`, 'the panel open, at rest');
    // kit-712 (dashboard-shell@4): Threads is a button of the Inbox filter (th=threads), under the Inbox tab
    const tab = '#th-pane .seg [data-thf="threads"]';
    if (await p.ev(`!document.querySelector('${tab}')`)) await click('#th-tabs [role="tab"][data-tab="inbox"]');
    await soon(`!!document.querySelector('${tab}')`, 'the Inbox filter');
    if (await p.ev(`document.querySelector('${tab}')?.getAttribute('aria-pressed') !== 'true'`)) await click(tab);
    await soon(`document.querySelector('${tab}')?.getAttribute('aria-pressed') === 'true'`, 'the panel on Threads');
  };
  await soon(`TL.threads.some((x) => x.id === '${T}')`, 'the page has the thread');
  await onThreads();
  const row = (id) => `#tl-list [data-tl-open="${id}"]`;
  await soon(`!!document.querySelector('${row(T)}')`, 'listed');
  assert.match(await p.ev(`document.querySelector('${row(T)}').textContent`), /From the supervisor/, 'the list labels it');
  assert.doesNotMatch(await p.ev(`document.querySelector('${row(O)}').textContent`), /From the supervisor/, "the owner's is not");
  // and the owner's own card says nothing of the supervisor (task-4 F1)
  await click(row(O));
  await soon(`TL.open === '${O}' && /Mine/.test(document.getElementById('tl-c-ctx')?.textContent ?? '')`, "the owner's card open");
  assert.doesNotMatch(await p.ev(`document.getElementById('tl-c-ctx').textContent`), /from the supervisor/i, "the owner's card is not labelled");
  await p.ev("location.hash = '#goals?th=open'");
  await soon(`!TL.open`, 'the card closed');
  await onThreads();
  await soon(`!!document.querySelector('${row(T)}')`, 'listed again');
  await click(row(T));
  await soon(`!!document.querySelector('#tl-c-ctx') && /from the supervisor/i.test(document.getElementById('tl-c-ctx').textContent)`, 'the card labels it');
  // reply
  await p.ev(`(() => { const ta = document.getElementById('tl-c-text'); ta.value = 'Thanks, that is right.'; ta.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await click('[data-tl-send]');
  await until(() => threads().find((x) => x.id === T).turns.some((u) => u.by === 'owner' && u.text === 'Thanks, that is right.'), 'the owner replied');
  // resolve
  await soon(`!!document.querySelector('[data-tl-resolve]')`, 'Resolve in its header');
  await click('[data-tl-resolve]');
  await soon(`!!document.getElementById('tl-outcome')`, 'the form');
  await p.ev(`document.getElementById('tl-outcome').value = 'Read it'`);
  await click('[data-tl-resolve-go]');
  await until(() => threads().find((x) => x.id === T).status === 'resolved', 'resolved');
  // reopen, from the Resolved list
  await onThreads();
  await click('#th-pane [data-thf="resolved"]');
  await soon(`!!document.querySelector('${row(T)}')`, 'listed under Resolved');
  await click(row(T));
  await soon(`!!document.querySelector('[data-tl-reopen]')`, 'Reopen in its header');
  await click('[data-tl-reopen]');
  await until(() => threads().find((x) => x.id === T).status === 'open', 'reopened');
  t.diagnostic('kit-108 A17 ran in Chrome');
});
