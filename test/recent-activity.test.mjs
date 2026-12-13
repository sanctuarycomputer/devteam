// kit-816: the Overview's Recent activity list (design: the-project-dashboard-s-overview-shows-r.md, The list).
// A real dashboard on goalsFixture's project, Chrome on it. Each load runs INIT first: /api/recent's asks are
// counted and, by window.__ra.mode, passed to the server (real), answered with __ra.body (fake), failed with a
// 503 (fail) or left unanswered until the page gives up or the test flushes them (hang); /api/data can be held
// unanswered (holdData) or changed by __ra.data; and the page's 10 s data refresh runs every 300 ms, so a
// change to the data shows at once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { dashboardOnFreePort } from './lib/kit.mjs';
import { goalsFixture, soonIn } from './lib/dashboard-overview-goals-fixture.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 150000 };

const INIT = `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  const ra = window.__ra = { asks: [], aborts: 0, mode: 'real', body: null, holdData: false, data: null, hung: [] };
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const answer = () => (ra.mode === 'fail' ? json(503, { error: 'down' }) : json(200, ra.body));
  ra.flush = () => { for (const ok of ra.hung.splice(0)) ok(answer()); };
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (url.startsWith('/api/recent')) {
      ra.asks.push(Date.now());
      if (ra.mode === 'hang') return new Promise((ok, no) => { ra.hung.push(ok); o?.signal?.addEventListener('abort', () => { ra.aborts++; no(o.signal.reason); }); });
      if (ra.mode === 'fail' || ra.mode === 'fake') return answer();
      return real(u, o);
    }
    if (url.startsWith('/api/data')) {
      if (ra.holdData) { ra.held = true; return new Promise(() => {}); }
      const r = await real(u, o);
      if (!r.ok || !ra.data) return r;
      return json(r.status, ra.data(await r.json()));
    }
    return real(u, o);
  };
})();`;

let base, root, ids, dash, port, chrome, p, soon;
before(async () => {
  if (!canDrive) return;
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-recent-list-'));
  const f = goalsFixture(base, 'recent-list');
  ({ root, ids } = f);
  ({ dash, port } = await dashboardOnFreePort(root, f.env));
  chrome = await openChrome();
  p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  soon = soonIn(p, 20000, () => dash.out());
});
after(async () => {
  for (const stop of [() => p?.close(), () => chrome?.close(), () => dash?.stop()]) { try { await stop(); } catch {} }
  if (base) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const size = (width, height = 900) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const motion = (value) => p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });
// a fresh document at a head, with __ra set before the page's first ask
async function go(hash, ra = {}) {
  await p.send('Page.navigate', { url: 'about:blank' });
  await soon("location.href === 'about:blank'", 'about:blank');
  const src = `Object.assign(window.__ra, ${JSON.stringify(ra)});`;
  const { identifier } = await p.send('Page.addScriptToEvaluateOnNewDocument', { source: src });
  try {
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    if (!hash.startsWith('view/')) await soon("!document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA", 'the page with its data');
  } finally { await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier }); }
}
const LIST = "document.querySelector('#ov-recent')";
const said = () => p.ev(`${LIST}?.textContent.trim() ?? null`);
const rows = () => p.ev(`[...document.querySelectorAll('#ov-recent [data-ev]')].map((r) => ({ ev: r.dataset.ev, tag: r.tagName, href: r.getAttribute('href'), target: r.getAttribute('target'), rel: r.getAttribute('rel'), dot: [...r.querySelector('.dot').classList].filter((c) => c !== 'dot').join(' '), what: r.querySelector('.what')?.textContent, t: r.querySelector('.t')?.textContent, tt: r.querySelector('.t')?.title, r: r.querySelector('.r')?.textContent, rt: r.querySelector('.r')?.title, fresh: r.classList.contains('fresh') }))`);
const shown = (n) => soon(`document.querySelectorAll('#ov-recent [data-ev]').length === ${n}`, `${n} rows`);
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const body = (events) => ({ recent: 1, events });
const ev = (id, kind, ref, min, text) => ({ id, at: ago(min), kind, ref, ...(text === undefined ? {} : { text }) });
const T = (id) => ({ type: 'ticket', id }), G = (id) => ({ type: 'goal', id }), F = (id) => ({ type: 'feature', id }), U = (url) => ({ type: 'url', url });
const setRa = (o) => p.ev(`Object.assign(window.__ra, ${JSON.stringify(o)}), true`);

test('recent list A1: an appended log line shows within 5 s while /api/data is held, and its time moves', CHROME, async () => {
  await size(1280);
  await go('#overview');
  await soon(`!!${LIST} && document.querySelectorAll('#ov-recent [data-ev]').length > 0`, 'the fixture\'s own events');
  await p.ev('window.__mark = 1; window.__ra.holdData = true');
  // now: newer than every line the fixture wrote, so the route sends it first
  const at = new Date().toISOString();
  const id = `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
  const act = { v: 1, id, type: 'act', op: 'new', at, by: 'supervisor', class: 'merge-word', what: `merged ticket/${ids.t3a} at abc`, refs: [ids.t3a], reversible: true };
  fs.appendFileSync(path.join(root, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify(act)}\n`);
  await soonIn(p, 5000)(`document.querySelector('#ov-recent [data-ev]')?.dataset.ev === ${JSON.stringify(id)}`, 'the appended line as the first row within 5 s');
  const [first] = await rows();
  assert.deepEqual([first.what, first.t, first.href], ['Merged', 'the invoice button', `#ticket/${ids.t3a}`]);
  assert.equal(first.r, 'just now');
  assert.equal(await p.ev('window.__mark'), 1, 'no reload');
  // a minute on, by the page's clock: the next ask's redraw says so, with no new event
  await p.ev('(() => { const n = Date.now; Date.now = () => n() + 61000; })()');
  await soonIn(p, 5000)("document.querySelector('#ov-recent [data-ev] .r')?.textContent === '1 min ago'", 'the time moved to 1 min ago');
  assert.equal((await rows())[0].ev, id, 'still the first row: no new event');
});

test('recent list A2: its place, each kind\'s words and dot, what a row opens, text drawn as text, unknown kinds skipped', CHROME, async () => {
  await size(1280);
  const goal = (k) => ids[k];
  const first = [
    ev('e1', 'merged', T(ids.t1a), 1), ev('e2', 'pr', U('https://github.com/acme/app/pull/289'), 2, '#289'),
    ev('e3', 'release', U('https://github.com/acme/app/releases/tag/v1.2.0'), 3, 'v1.2.0'), ev('e4', 'release', T(ids.t2a), 4),
    ev('e5', 'met', G(goal('g4')), 5), ev('e6', 'approved', G(goal('g1')), 6), ev('e7', 'goal', G(goal('g0')), 7),
    ev('e8', 'letgo', G(goal('g5')), 8), ev('e9', 'planning', G(goal('g2')), 9), ev('e10', 'planned', F('pay'), 10),
    ev('e11', 'started', T(ids.t3a), 11), // one over the ten the list shows
  ];
  await go('#overview', { mode: 'fake', body: body(first) });
  await shown(10);
  const labels = await p.ev("[...document.querySelectorAll('#overview .sec > .lbl')].map((l) => l.textContent)");
  const i = labels.indexOf('Recent activity');
  assert.deepEqual(labels.slice(i - 1, i + 2), ['Needs you', 'Recent activity', 'Commit history'], 'between Needs you and Commit history');
  const r = await rows();
  const hash = (type, id) => `#${type}/${encodeURIComponent(id)}`;
  assert.deepEqual(r.map((x) => [x.ev, x.dot, x.what, x.t, x.href]), [
    ['e1', 'green', 'Merged', 'the card form', hash('ticket', ids.t1a)],
    ['e2', 'green', 'Merged', '#289', 'https://github.com/acme/app/pull/289'],
    ['e3', 'green', 'Released', 'v1.2.0', 'https://github.com/acme/app/releases/tag/v1.2.0'],
    ['e4', 'green', 'Released', 'mail the receipt', hash('ticket', ids.t2a)],
    ['e5', 'green', 'Goal met', 'Cards on file', hash('goal', goal('g4'))],
    ['e6', 'blue', 'Goal approved', 'Admins pay alone', hash('goal', goal('g1'))],
    ['e7', 'blue', 'Goal added', 'Faster onboarding', hash('goal', goal('g0'))],
    ['e8', '', 'Goal let go', 'A hosted billing page', hash('goal', goal('g5'))],
    ['e9', 'blue', 'Planning', 'Receipts for every payment', hash('goal', goal('g2'))],
    ['e10', 'blue', 'Planned', 'pay', hash('feature', 'pay')],
  ]);
  for (const x of r.filter((y) => y.href.startsWith('https:'))) assert.deepEqual([x.target, x.rel], ['_blank', 'noopener noreferrer'], `${x.ev} opens in a new tab`);
  for (const x of r.filter((y) => !y.href.startsWith('https:'))) assert.equal(x.target, null, `${x.ev} opens in place`);
  // the rest, with a non-https URL, markup in a text, and two kinds this page doesn't know
  const second = [
    ev('f1', 'started', T(ids.t2b), 1), ev('f2', 'blocked', T(ids.t1a), 2), ev('f3', 'unblocked', T(ids.t2a), 3),
    ev('f4', 'story', T(ids.t1b), 4, 'a story'), ev('f5', 'bogus', T(ids.t1b), 5),
    ev('f6', 'pr', U('http://github.com/acme/app/pull/7'), 6, '#7'), ev('f7', 'pr', U('javascript:alert(1)'), 7, '#8'),
    ev('f8', 'release', U('https://github.com/acme/app/releases/tag/x'), 8, '<img src=x id=probe-xss>'),
  ];
  await setRa({ body: body(second) });
  await shown(6);
  assert.deepEqual((await rows()).map((x) => [x.ev, x.dot, x.what, x.t, x.tag, x.href]), [
    ['f1', 'blue', 'Started', 'a receipt as a PDF', 'A', hash('ticket', ids.t2b)],
    ['f2', 'red', 'Blocked', 'the card form', 'A', hash('ticket', ids.t1a)],
    ['f3', 'green', 'Unblocked', 'mail the receipt', 'A', hash('ticket', ids.t2a)],
    ['f6', 'green', 'Merged', '#7', 'DIV', null],
    ['f7', 'green', 'Merged', '#8', 'DIV', null],
    ['f8', 'green', 'Released', '<img src=x id=probe-xss>', 'A', 'https://github.com/acme/app/releases/tag/x'],
  ], 'story and bogus skipped; a non-https URL drawn as text, never a link');
  assert.equal(await p.ev("document.getElementById('probe-xss')"), null, 'markup drawn as text');
  // a row opens its peek: a ticket's, a goal's, a feature's
  for (const [e, h] of [['e1', hash('ticket', ids.t1a)], ['e6', hash('goal', goal('g1'))], ['e10', hash('feature', 'pay')]]) {
    await go('#overview', { mode: 'fake', body: body(first) });
    await shown(10);
    await p.ev(`document.querySelector('#ov-recent [data-ev="${e}"]').click()`);
    // the router keeps the page and puts the peek in the head's p (#overview?p=ticket%2F…)
    await soon(`location.hash.endsWith(${JSON.stringify(`?p=${encodeURIComponent(h.slice(1))}`)}) && !document.getElementById('drawer').hidden`, `${e}'s peek open for ${h}`);
  }
});

test('recent list A3: Loading, None, rows kept on a failed ask, asks only on a visible Overview, at once on return, none in a viewer tab', CHROME, async () => {
  await size(1280);
  await go('#overview', { mode: 'hang', body: body([]) });
  assert.equal(await said(), 'Loading…', 'before the first answer');
  await p.ev('window.__ra.flush()');
  await soon(`${LIST}.textContent.trim() === 'None'`, 'None for an empty list');
  await setRa({ mode: 'fake', body: body([ev('k1', 'merged', T(ids.t1a), 1), ev('k2', 'started', T(ids.t2b), 2)]) });
  await shown(2);
  // the rows as drawn once their tint is over (a new row is fresh for 2 s, then drawn without it)
  await soon(`!${LIST}.querySelector('.fresh')`, 'the new rows\' tint over');
  const before = await p.ev(`${LIST}.innerHTML`);
  const n = await p.ev('window.__ra.asks.length');
  await setRa({ mode: 'fail' });
  await soon(`window.__ra.asks.length >= ${n + 2}`, 'two failed asks');
  assert.equal(await p.ev(`${LIST}.innerHTML`), before, 'the rows kept through failed asks');
  await setRa({ mode: 'fake' });
  // another page: no ask; Overview again: one at once
  const away = async (leave, back, what) => {
    await leave();
    await new Promise((r) => setTimeout(r, 500));
    const m = await p.ev('window.__ra.asks.length');
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(await p.ev('window.__ra.asks.length'), m, `no ask while ${what}`);
    const t0 = await p.ev('Date.now()');
    await back();
    await soonIn(p, 1000)(`window.__ra.asks.length === ${m + 1}`, `one ask at once on return from ${what}`);
    await new Promise((r) => setTimeout(r, 1500));
    const asks = await p.ev(`window.__ra.asks.slice(${m})`);
    assert.equal(asks.length, 1, `exactly one ask in the 1.5 s after return from ${what}`);
    assert.ok(asks[0] - t0 < 1000, `at once: ${asks[0] - t0} ms`);
  };
  await away(() => p.ev("location.hash = '#board'"), () => p.ev("location.hash = '#overview'"), 'another page is open');
  const hide = "(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); })()";
  const show = "(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); })()";
  await away(() => p.ev(hide), () => p.ev(show), 'the tab is hidden');
  // a viewer tab never asks
  await go('view/artifact/nothing-here', { mode: 'fake', body: body([]) });
  await soon("document.documentElement.classList.contains('viewer')", 'the viewer tab booted');
  await new Promise((r) => setTimeout(r, 4000));
  assert.deepEqual(await p.ev('window.__ra.asks'), [], 'no ask in a viewer tab');
});

test('recent list A4: a new row is fresh, reduced motion runs none, focus survives a row above, no sideways scroll at 390px', CHROME, async () => {
  await size(1280);
  await motion('no-preference');
  const old = [ev('m1', 'merged', T(ids.t1a), 2), ev('m2', 'started', T(ids.t2b), 3), ev('m3', 'blocked', T(ids.t2a), 4)];
  await go('#overview', { mode: 'fake', body: body(old) });
  await shown(3);
  assert.deepEqual((await rows()).map((x) => x.fresh), [false, false, false], 'none fresh on the first draw');
  await p.ev("document.querySelector('#ov-recent [data-ev=\"m2\"]').focus()");
  await setRa({ body: body([ev('m0', 'unblocked', T(ids.t2a), 1), ...old]) });
  await shown(4);
  assert.deepEqual((await rows()).map((x) => [x.ev, x.fresh]), [['m0', true], ['m1', false], ['m2', false], ['m3', false]], 'only the new row is fresh');
  assert.notEqual(await p.ev("getComputedStyle(document.querySelector('#ov-recent .fresh')).animationName"), 'none', 'a fresh row is tinted');
  assert.equal(await p.ev('document.activeElement?.dataset?.ev ?? null'), 'm2', 'the focused row keeps focus');
  await motion('reduce');
  await setRa({ body: body([ev('mm', 'started', T(ids.t1b), 0.5), ev('m0', 'unblocked', T(ids.t2a), 1), ...old]) });
  await shown(5);
  assert.equal((await rows())[0].fresh, true);
  assert.equal(await p.ev("getComputedStyle(document.querySelector('#ov-recent .fresh')).animationName"), 'none', 'no animation with reduced motion');
  await motion('no-preference');
  // 390px wide, with the longest texts the route sends
  await size(390, 844);
  const long = 'x'.repeat(80);
  await go('#overview', { mode: 'fake', body: body([ev('w1', 'release', U(`https://github.com/acme/app/releases/tag/${long}`), 1, long), ev('w2', 'goal', G(ids.g6), 2400)]) });
  await shown(2);
  const w = await p.ev("({ sw: document.scrollingElement.scrollWidth, iw: innerWidth, right: Math.max(...[...document.querySelectorAll('#ov-recent [data-ev] > *')].map((e) => e.getBoundingClientRect().right)) })");
  assert.ok(w.sw <= w.iw && w.right <= w.iw, `no sideways scroll at 390px: ${JSON.stringify(w)}`);
  await size(1280);
});

test('recent list A5: an id until the data has its title, an unanswered ask given up at 10 s, Couldn\'t load, whole on hover', CHROME, async () => {
  await size(1280);
  await go('#overview', { mode: 'fail' });
  await soon(`${LIST}?.textContent.trim() === "Couldn't load"`, "Couldn't load after a first failed ask");
  const later = 'pay-09-later';
  const e = ev('n1', 'merged', T(later), 3);
  await go('#overview', { mode: 'fake', body: body([e]) });
  await shown(1);
  assert.equal((await rows())[0].t, later, 'its id while the data lacks it');
  await p.ev(`window.__ra.data = (d) => { d.tickets.push({ ...d.tickets[0], id: ${JSON.stringify(later)}, title: 'later work' }); return d; }`);
  await soon("document.querySelector('#ov-recent [data-ev] .t')?.textContent === 'later work'", 'its title once the data has it');
  const [x] = await rows();
  assert.equal(x.tt, 'later work', 'the title whole on hover');
  assert.equal(x.rt, await p.ev(`new Date(${JSON.stringify(e.at)}).toLocaleString()`), 'the exact time on hover');
  // an ask unanswered: given up at 10 s, and asked again
  await setRa({ mode: 'hang', asks: [], aborts: 0 });
  await soonIn(p, 20000)('window.__ra.asks.length >= 2', 'a second ask after the first went unanswered');
  const r = await p.ev('({ asks: window.__ra.asks, aborts: window.__ra.aborts })');
  const gap = r.asks[1] - r.asks[0];
  assert.ok(r.aborts >= 1, 'the first ask was given up');
  assert.ok(gap >= 9500 && gap <= 14000, `asked again after giving up at 10 s: ${gap} ms`);
});

test('recent list A6: a press on a row outlives an answer that comes while it is held, and the answer is drawn on release', CHROME, async () => {
  await size(1280);
  const old = [ev('p1', 'merged', T(ids.t1a), 2), ev('p2', 'started', T(ids.t2b), 3)];
  await go('#overview', { mode: 'fake', body: body(old) });
  await shown(2);
  const at = await p.ev(`(() => { const r = document.querySelector('#ov-recent [data-ev="p2"]'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  const mouse = (type) => p.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  // no data load redraws the page: one is left unanswered, and the page reads one at a time
  await setRa({ holdData: true, held: false });
  await soon('window.__ra.held', 'a data load left unanswered');
  // the page's clock stopped, so a slow machine can't outlast its hold on a press
  await p.ev('window.__now = Date.now; { const t = Date.now(); Date.now = () => t; } true');
  await mouse('mousePressed');
  await setRa({ body: body([ev('p0', 'unblocked', T(ids.t2a), 1), ...old]) });
  const asks = await p.ev('window.__ra.asks.length');
  // an ask at once (the tab shown again), answered while the press is held
  await p.ev("document.dispatchEvent(new Event('visibilitychange')), true");
  await soon(`window.__ra.asks.length > ${asks} && !RECENT.asking && RECENT.events.length === 3`, 'an answer while the press is held');
  assert.deepEqual((await rows()).map((x) => x.ev), ['p1', 'p2'], 'the list is left as it is under the press');
  // nothing answers from here, so only the release can draw the new row
  await setRa({ mode: 'hang' });
  await mouse('mouseReleased');
  await soon(`location.hash.endsWith(${JSON.stringify(`?p=${encodeURIComponent(`ticket/${ids.t2b}`)}`)}) && !document.getElementById('drawer').hidden`, "the pressed row's peek open");
  await soonIn(p, 5000)("document.querySelector('#ov-recent [data-ev]')?.dataset.ev === 'p0'", 'the held answer drawn on release');
  await p.ev('Date.now = window.__now, true');
});
