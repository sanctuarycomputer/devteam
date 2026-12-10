// Live changes on the page (kit-638; the design's "Live changes", presence@1 §8): on the server's changed the open
// thread and, in the viewer, the artifact's notes are read at once, /api/data at most once every 3 s with a change
// inside that window read at its end (A26); while the socket is live the thread's 2 s poll (a card open) and the
// viewer's 5 s poll don't run, the 10 s /api/data poll does, and when the socket drops they all come back (A27); a
// turn or pin someone else added that came on changed shows the arrival class and "just now" (A28).
//
// The pages run in headless Chrome behind a front of the test's own: every request goes to the real dashboard,
// Host and Origin rewritten to its, and the /presence upgrade to the contract's fake (test/lib/presence-fake.mjs),
// so the test says when changed comes and when the socket drops. A person header on that upgrade (a front's
// `person`) makes the page someone other than the owner, whose turns the kit writes here.
//
// No real-clock window is asserted (the box runs CPU-throttled): "at once" is a read made inside the page's handler
// for changed; "at most once every 3 s" is read off the page's own clock as a lower bound between two reads;
// everything else waits on a condition with a bound. The polls' periods are shortened in the page (A27) or stubbed
// off (A26, A28), each interval tagged with its period, so a read is known to come from the 2 s, 5 s or 10 s poll.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, threadsFixture, write } from './lib/kit.mjs';

const skip = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await fn(); err = null; } catch (e) { v = false; err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}${err ? `; last: ${err.message}` : ''}`);
    await sleep(25);
  }
}
const J = JSON.stringify;

// ---- one project, its dashboard, an artifact landed on main, one Chrome, for the file ----
const SLUG = 'live-mock';
const MOCK = {
  'artifact.json': J({ v: 1, title: 'Live mock', summary: 'A page to pin notes on', by: 'supervisor', for: [] }),
  'index.html': '<!doctype html><html><head><title>Live mock</title><style>body { margin: 0; height: 600px }</style></head><body><div id="box" style="position:absolute;left:100px;top:100px;width:200px;height:100px"></div></body></html>',
};
let fx = null;
before(async () => {
  if (!canDrive) return;
  const F = threadsFixture(`presence-live-${process.pid}`);
  const dir = path.join(F.old, 'docs/devteam/project/artifacts', SLUG);
  for (const [rel, text] of Object.entries(MOCK)) write(path.join(dir, rel), text);
  F.g(['add', '-A', dir], F.old);
  F.g(['commit', '-qm', `artifact: ${SLUG}`], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const chrome = await openChrome();
  fx = { F, dash, port, chrome };
}, { timeout: 240000 });
const fronts = new Set();
after(async () => {
  for (const f of fronts) f.close();
  if (!fx) return;
  await fx.chrome.close();
  await fx.dash.stop();
  fx.F.done();
});

// A front: every request and upgrade to the dashboard, but /presence, which goes to the fake on `presence` (its
// port), with `person` ('<id>;name=<name>') as the gateway's person header when given.
// `upgrades`: how many /presence upgrades it passes on; each one after is held open and never answered, a dead path.
// `freeze()`: from then on nothing passes either way on the /presence sockets it passed, both ends kept open (a
// half-open path: the page's frames, its close included, reach no one, and nothing reaches the page)
async function front(presence, { person = null, upgrades = Infinity } = {}) {
  let passed = 0;
  const pairs = [];
  const target = fx.port;
  const headersFor = (raw, port) => {
    const out = [];
    for (let i = 0; i < raw.length; i += 2) {
      const k = raw[i].toLowerCase();
      if (k === 'host' || k === 'x-devteam-person' || k === 'x-devteam-level') continue;
      out.push([raw[i], k === 'origin' ? `http://127.0.0.1:${port}` : raw[i + 1]]);
    }
    return [['Host', `127.0.0.1:${port}`], ...out];
  };
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const headers = {};
    for (const [k, v] of headersFor(req.rawHeaders, target)) headers[k] = v;
    // a policy naming the dashboard's origin names the front's, as a gateway's would its own (an artifact's
    // frame-ancestors, so the viewer's frame loads under the front)
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => {
      const h = { ...r.headers };
      if (typeof h['content-security-policy'] === 'string') h['content-security-policy'] = h['content-security-policy'].split(`127.0.0.1:${target}`).join(`127.0.0.1:${server.address().port}`);
      res.writeHead(r.statusCode, h);
      r.pipe(res);
    });
    up.on('error', () => { try { res.writeHead(502); res.end(); } catch {} });
    req.pipe(up);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const isPresence = req.url.split('?')[0] === '/presence';
    if (isPresence && ++passed > upgrades) return;
    const port = isPresence ? presence : target;
    const extra = isPresence && person ? [['x-devteam-person', person]] : [];
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...[...headersFor(req.rawHeaders, port), ...extra].map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    if (isPresence) pairs.push([up, socket]);
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const freeze = () => { for (const [up, socket] of pairs) { up.unpipe(socket); socket.unpipe(up); up.pause(); socket.pause(); } };
  const f = { port: server.address().port, freeze, close: () => { for (const s of sockets) s.destroy(); server.close(); } };
  fronts.add(f);
  return f;
}

// The page's intervals of 2 s, 5 s and 10 s (the card's, the viewer's and the dashboard's polls): with `polls`
// false they never run; else each runs at a tenth of its period (the 10 s one every second), tagged: while a
// callback runs, window.__tick is its period, and each run is kept in window.__ticks.
const TICKS = (polls) => `(() => {
  window.__ticks = [];
  window.__tick = null;
  const SCALE = { 2000: 200, 5000: 500, 10000: 1000 };
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) {
    if (typeof f !== 'function' || !Object.hasOwn(SCALE, String(ms))) return si.call(this, f, ms, ...a);
    if (${!polls}) return 0;
    return si.call(this, function (...b) { const was = window.__tick; window.__tick = ms; window.__ticks.push({ ms, at: Date.now() }); try { return f.apply(this, b); } finally { window.__tick = was; } }, SCALE[ms], ...a);
  };
})();`;
// Every fetch the page makes: its path, the page's clock, the poll whose callback made it (tick) and the type of
// the socket message whose handler made it (during: 'changed' is a read made at once, whatever the clock says).
const WATCH = `(() => {
  window.__fetches = [];
  let during = null;
  const f = window.fetch;
  window.fetch = function (u, ...a) { window.__fetches.push({ path: new URL(String(u?.url ?? u), location.href).pathname, at: Date.now(), during, tick: window.__tick ?? null }); return f.call(this, u, ...a); };
  const add = WebSocket.prototype.addEventListener;
  WebSocket.prototype.addEventListener = function (type, fn, ...a) {
    if (type !== 'message' || typeof fn !== 'function') return add.call(this, type, fn, ...a);
    return add.call(this, type, function (e) { let t = null; try { t = JSON.parse(e.data).t; } catch {} const was = during; during = t; try { return fn.call(this, e); } finally { during = was; } }, ...a);
  };
})();`;
// The shell's 35 s quiet timer (dashboard-shell@10 §11), run at `ms` instead: every setTimeout of 35000 ms
const QUIET = (ms) => `(() => {
  const st = window.setTimeout;
  window.setTimeout = function (f, d, ...a) { return st.call(this, f, d === 35000 ? ${ms} : d, ...a); };
})();`;
async function page(t, url, { polls = false, quiet = null } = {}) {
  const p = await fx.chrome.newPage();
  t.after(async () => { try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {} p.close(); });
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: TICKS(polls) });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  if (quiet !== null) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: QUIET(quiet) });
  await p.send('Page.navigate', { url });
  return p;
}
const shows = (p, expr, what, ms = 30000) => until(() => p.ev(expr), what, ms);
const fetchesSince = (p, mark) => p.ev(`window.__fetches.slice(${mark})`);
const live = (p) => shows(p, "typeof presence === 'object' && presence.live()", 'the page on the socket (welcomed)');
// the page has read the threads once: what a later read brings can be told from what was there
const threadsRead = (p) => shows(p, "typeof TL === 'object' && TL.have > 0", 'the threads read once');

let tn = 0;
const newThread = (words, subject = null) => fx.F.owner(['thread', 'new', '--title', `Live ${++tn}`, ...(subject ? ['--subject', J(subject)] : []), '--', words]).split('\n')[0].trim();
const reply = (T, words) => fx.F.sup(['thread', 'reply', T, words, '--no-ask', 'a test of the page, not of asks']);
const ownerSays = (T, words) => fx.F.owner(['thread', 'say', T, words]);
// the open card's turn whose words include `words`, as { cls, meta } (null: not drawn)
const TURN = (words) => `(() => { const e = [...document.querySelectorAll('#tl-c-turns .tl-turn')].find((x) => x.textContent.includes(${J(words)})); return e ? { cls: e.className, meta: e.querySelector(':scope > .meta')?.textContent ?? '' } : null; })()`;
const PIN = (box, id) => `(() => { const b = document.querySelector('${box} [data-tl-pin="${id}"]'); return b ? { cls: b.className, label: b.getAttribute('aria-label') ?? '' } : null; })()`;
const VIEWER_READY = "typeof TS === 'object' && TS.ready && TS.kind === 'artifact'";
const VIEWER_STATE = "JSON.stringify({ href: location.href, kind: typeof TS === 'object' ? TS.kind : null, ready: typeof TS === 'object' ? TS.ready : null, src: document.getElementById('av-frame')?.getAttribute('src') ?? null, note: document.getElementById('av-note')?.textContent ?? null, hidden: document.getElementById('artifact-view')?.hidden ?? null, err: document.getElementById('err')?.textContent ?? null })";
async function viewerOpen(p) {
  try { await shows(p, VIEWER_READY, 'the viewer open, its lens ready', 60000); } catch (e) { assert.fail(`${e.message}; the page: ${await p.ev(VIEWER_STATE).catch((x) => x.message)}`); }
}
const noteOn = (words, point) => newThread(words, { kind: 'artifact', slug: SLUG, at: 'main', path: 'index.html', point });

// ---- A26 ----

test('presence A26: on changed the open thread and, in the viewer, the artifact\'s notes are read at once; /api/data at most once every 3 s, a changed inside the window read at its end', { skip, timeout: 240000 }, async (t) => {
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(fake.port);

  await t.test('A26a: the open thread, at once', async () => {
    const T = newThread('anyone?');
    const p = await page(t, `http://127.0.0.1:${fr.port}/#talk/${T}`);
    await shows(p, `${TURN('anyone?')} !== null`, 'the card with its first turn');
    await live(p);
    reply(T, 'read on changed');
    const mark = await p.ev('window.__fetches.length');
    fake.changed();
    await shows(p, `${TURN('read on changed')} !== null`, 'the reply drawn after changed', 10000);
    const reads = (await fetchesSince(p, mark)).filter((x) => x.during === 'changed').map((x) => x.path);
    assert.ok(reads.includes('/api/threads'), `the page read /api/threads inside its handler for changed: ${J(reads)}`);
  });

  await t.test("A26b: with the viewer open, the artifact's notes, at once", async () => {
    const p = await page(t, `http://127.0.0.1:${fr.port}/view/artifact/${SLUG}`);
    await viewerOpen(p);
    await live(p);
    const N = noteOn('a note from someone else', { x: 150, y: 150 });
    const mark = await p.ev('window.__fetches.length');
    fake.changed();
    await shows(p, `TL.threads.some((x) => x.id === ${J(N)})`, 'the new note read after changed', 10000);
    const reads = (await fetchesSince(p, mark)).filter((x) => x.during === 'changed').map((x) => x.path);
    assert.ok(reads.includes('/api/threads'), `the viewer read /api/threads inside its handler for changed: ${J(reads)}`);
    await shows(p, `${PIN('#av-pins', N)} !== null`, "the note's pin on the stage", 10000);
  });

  await t.test('A26c: /api/data at most once every 3 s; a changed inside the window is read at its end', async () => {
    const p = await page(t, `http://127.0.0.1:${fr.port}/#overview`);
    await shows(p, "typeof DATA !== 'undefined' && !!DATA", 'the first data drawn');
    await live(p);
    // nothing of this page's own in flight, and the 3 s window since its last changed long gone
    await sleep(3500);
    const mark = await p.ev('window.__fetches.length');
    const t0 = await p.ev('Date.now()');
    fake.changed();
    const data = async () => (await fetchesSince(p, mark)).filter((x) => x.path === '/api/data');
    await until(async () => (await data()).length >= 1, 'a /api/data read after the first changed', 10000);
    // more changes inside the window: the fake sends at most one every 500 ms, so these are two or three changed
    for (let i = 0; i < 4; i++) { await sleep(300); fake.changed(); }
    const tLast = await p.ev('Date.now()');
    await until(async () => (await data()).some((x) => x.at >= tLast), 'a /api/data read after the last changed (the window\'s end)', 15000);
    await sleep(3500);
    const reads = await data();
    assert.ok(reads[0].at >= t0, 'the first read came after the first changed');
    for (let i = 1; i < reads.length; i++) assert.ok(reads[i].at - reads[i - 1].at >= 2990, `reads ${i - 1} and ${i} ${reads[i].at - reads[i - 1].at} ms apart (at least 3 s): ${J(reads.map((x) => x.at - t0))}`);
    assert.ok(reads.length >= 2, 'the read at the window\'s end came');
  });
});

// ---- A27 ----

test("presence A27: while the socket is live the thread's 2 s and the viewer's 5 s polls don't run and the 10 s /api/data poll does; when it drops they all come back", { skip, timeout: 240000 }, async (t) => {
  // each poll's runs since `mark`, and the reads it made
  const ran = async (p, mark, ms) => (await p.ev(`window.__ticks.slice(${mark}).filter((x) => x.ms === ${ms}).length`));
  const readBy = async (p, mark, ms, where) => (await fetchesSince(p, mark)).filter((x) => x.tick === ms && x.path === where).length;

  await t.test("A27a: the dashboard with a thread's card open", async () => {
    const fake = await startPresenceFake();
    t.after(() => fake.close());
    const fr = await front(fake.port);
    const T = newThread('polled or pushed?');
    const p = await page(t, `http://127.0.0.1:${fr.port}/#talk/${T}`, { polls: true });
    await shows(p, `${TURN('polled or pushed?')} !== null`, 'the card with its first turn');
    await live(p);
    const [fm, tm] = await p.ev('[window.__fetches.length, window.__ticks.length]');
    await until(async () => (await ran(p, tm, 2000)) >= 8 && (await ran(p, tm, 10000)) >= 2, "the card's poll run 8 times and the data poll twice", 20000);
    assert.equal(await readBy(p, fm, 2000, '/api/threads'), 0, "while live, the card's 2 s poll read no threads");
    assert.ok((await fetchesSince(p, fm)).some((x) => x.path === '/api/data'), 'while live, the 10 s /api/data poll still read');
    // the socket drops: the polls come back
    await fake.close();
    await shows(p, '!presence.live()', 'the page off the socket', 10000);
    const [fm2, tm2] = await p.ev('[window.__fetches.length, window.__ticks.length]');
    await until(async () => (await readBy(p, fm2, 2000, '/api/threads')) >= 2, "the card's 2 s poll reading threads again", 10000);
    await until(async () => (await fetchesSince(p, fm2)).some((x) => x.path === '/api/data'), 'the 10 s /api/data poll still reading', 10000);
    assert.ok((await ran(p, tm2, 2000)) >= 2);
  });

  await t.test("A27b: the viewer's 5 s poll", async () => {
    const fake = await startPresenceFake();
    t.after(() => fake.close());
    const fr = await front(fake.port);
    const p = await page(t, `http://127.0.0.1:${fr.port}/view/artifact/${SLUG}`, { polls: true });
    await viewerOpen(p);
    await live(p);
    const [fm, tm] = await p.ev('[window.__fetches.length, window.__ticks.length]');
    await until(async () => (await ran(p, tm, 5000)) >= 6, "the viewer's poll run 6 times", 20000);
    assert.equal(await readBy(p, fm, 5000, '/api/threads'), 0, "while live, the viewer's 5 s poll read no threads");
    await fake.close();
    await shows(p, '!presence.live()', 'the page off the socket', 10000);
    const fm2 = await p.ev('window.__fetches.length');
    await until(async () => (await readBy(p, fm2, 5000, '/api/threads')) >= 2, "the viewer's 5 s poll reading threads again", 10000);
  });
});

// ---- A28 ----

test("presence A28: a turn or pin someone else added that came on changed shows the arrival class and 'just now' for a minute; one already there, one a read without changed brought, or your own, doesn't", { skip, timeout: 240000 }, async (t) => {
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  // the page is Ann's: the owner's turns, as the kit writes them here, are someone else's
  const ann = await front(fake.port, { person: 'p-ann;name=Ann' });

  await t.test('A28a: a turn, in the open card', async () => {
    const T = newThread('there before');
    const p = await page(t, `http://127.0.0.1:${ann.port}/#talk/${T}`);
    await shows(p, `${TURN('there before')} !== null`, 'the card with its first turn');
    await live(p);
    assert.equal(await p.ev("presence.you()?.id"), 'p-ann', 'the page is Ann\'s');
    reply(T, 'it came live');
    fake.changed();
    await shows(p, `${TURN('it came live')} !== null`, 'the reply drawn after changed', 10000);
    const got = await p.ev(TURN('it came live'));
    assert.match(got.cls, /(^| )tl-arrived( |$)/, `the arrived turn has the class: ${got.cls}`);
    assert.match(got.meta, /just now/, `the arrived turn says just now: ${got.meta}`);
    const old = await p.ev(TURN('there before'));
    assert.doesNotMatch(old.cls, /tl-arrived/, 'a turn drawn before the change has no arrival class');
    assert.doesNotMatch(old.meta, /just now/, 'nor says just now');
  });

  await t.test('A28b: a pin on the page, and a note on the stage', async () => {
    const p = await page(t, `http://127.0.0.1:${ann.port}/#goals`);
    await shows(p, `!!document.querySelector('[data-goal="${fx.F.goal}"], #goals')`, 'the goals page');
    await threadsRead(p);
    await live(p);
    const G = newThread('about the goal', { kind: 'item', ref: `goal:${fx.F.goal}` });
    fake.changed();
    await shows(p, `${PIN('#tl-pins', G)} !== null`, "the new thread's pin on the page", 15000);
    const pin = await p.ev(PIN('#tl-pins', G));
    assert.match(pin.cls, /(^| )tl-arrived( |$)/, `the arrived pin has the class: ${pin.cls}`);
    assert.match(pin.label, /just now/, `the arrived pin says just now: ${pin.label}`);

    const v = await page(t, `http://127.0.0.1:${ann.port}/view/artifact/${SLUG}`);
    await viewerOpen(v);
    await threadsRead(v);
    await live(v);
    const N = noteOn('a note that came live', { x: 200, y: 150 });
    fake.changed();
    await shows(v, `${PIN('#av-pins', N)} !== null`, "the new note's pin on the stage", 15000);
    const sp = await v.ev(PIN('#av-pins', N));
    assert.match(sp.cls, /(^| )tl-arrived( |$)/, `the arrived stage pin has the class: ${sp.cls}`);
    assert.match(sp.label, /just now/, `the arrived stage pin says just now: ${sp.label}`);
  });

  await t.test("A28d: when the minute is up the mark goes, with no redraw of the thread", async () => {
    const T = newThread('a short minute');
    const p = await page(t, `http://127.0.0.1:${ann.port}/#talk/${T}`);
    await shows(p, `${TURN('a short minute')} !== null`, 'the card with its first turn');
    await live(p);
    // the page's minute made 1.5 s, so the test waits seconds, not a minute
    await p.ev("(typeof LIVE === 'object' && LIVE !== null && (LIVE.ms = 1500), true)");
    reply(T, 'marked, then not');
    // and a thread with no subject, which nothing on this page draws: its mark must go all the same
    newThread('marked, never drawn');
    fake.changed();
    await shows(p, `${TURN('marked, then not')}?.cls.includes('tl-arrived') === true`, 'the reply drawn, marked', 10000);
    await shows(p, `(() => { const x = ${TURN('marked, then not')}; return !!x && !/tl-arrived/.test(x.cls) && !/just now/.test(x.meta); })()`, 'the mark and "just now" gone once its minute is up', 10000);
    assert.match((await p.ev(TURN('marked, then not'))).meta, /· now/, 'its age shows instead');
    // every mark gone, the drawn one's and the undrawn thread's, and no timer left running
    await shows(p, 'LIVE.arrived.size === 0 && LIVE.timer === null', 'no mark kept and no timer running once every minute is up', 10000)
      .catch(async (e) => assert.fail(`${e.message}: ${await p.ev('JSON.stringify({ arrived: [...LIVE.arrived.keys()], timer: LIVE.timer !== null })')}`));
  });

  await t.test('A28e: what a later read brings without a changed is not an arrival, even when nothing was drawn for the changed', async () => {
    const p = await page(t, `http://127.0.0.1:${ann.port}/#overview`);
    await threadsRead(p);
    await live(p);
    // a thread with no subject: no pin, no card, nothing on this page draws it
    const T = newThread('quiet, no pin');
    fake.changed();
    await shows(p, `TL.raw.some((x) => x.id === ${J(T)})`, 'the thread read after changed', 10000);
    // a reply the page reads later with no changed (as a poll would)
    reply(T, 'brought by a later read');
    await p.ev('tlRefresh()');
    await shows(p, `TL.raw.find((x) => x.id === ${J(T)})?.turns.length === 2`, 'the reply read', 10000);
    await p.ev(`location.hash = '#talk/${T}'`);
    await shows(p, `${TURN('brought by a later read')} !== null`, 'the card open on it', 10000);
    const later = await p.ev(TURN('brought by a later read'));
    assert.doesNotMatch(later.cls, /tl-arrived/, `a turn a read without changed brought has no arrival class: ${later.cls}`);
    assert.doesNotMatch(later.meta, /just now/, 'nor says just now');
    assert.match((await p.ev(TURN('quiet, no pin'))).cls, /(^| )tl-arrived( |$)/, 'the turn that came on changed, a moment ago, is marked');
  });

  await t.test('A28f: a turn written minutes ago, read on changed, is not "just now"', async () => {
    const T = newThread('waiting a while');
    const p = await page(t, `http://127.0.0.1:${ann.port}/#talk/${T}`);
    await shows(p, `${TURN('waiting a while')} !== null`, 'the card with its first turn');
    await live(p);
    // a reply the log has from ten minutes ago, as one that waited while this tab was hidden would be
    fx.F.hand('supervisor', { type: 'turn', thread: T, text: 'written ten minutes ago' }, 10 * 60000);
    fake.changed();
    await shows(p, `${TURN('written ten minutes ago')} !== null`, 'the old reply drawn after changed', 10000);
    const old = await p.ev(TURN('written ten minutes ago'));
    assert.doesNotMatch(old.cls, /tl-arrived/, `a turn written ten minutes ago has no arrival class: ${old.cls}`);
    assert.doesNotMatch(old.meta, /just now/, 'nor says just now');
  });

  await t.test("A28c: your own turn, come on changed, is not someone else's arrival", async () => {
    // a front with no person header: the page is the owner's, whose turns these are
    const own = await front(fake.port);
    const T = newThread('mine');
    const p = await page(t, `http://127.0.0.1:${own.port}/#talk/${T}`);
    await shows(p, `${TURN('mine')} !== null`, 'the card with its first turn');
    await live(p);
    assert.equal(await p.ev("presence.you()?.id"), 'owner');
    reply(T, 'not mine');
    ownerSays(T, 'also mine');
    fake.changed();
    await shows(p, `${TURN('also mine')} !== null && ${TURN('not mine')} !== null`, 'both turns drawn after changed', 10000);
    const mine = await p.ev(TURN('also mine'));
    assert.doesNotMatch(mine.cls, /tl-arrived/, `your own turn has no arrival class: ${mine.cls}`);
    assert.doesNotMatch(mine.meta, /just now/, 'nor says just now');
    assert.match((await p.ev(TURN('not mine'))).cls, /(^| )tl-arrived( |$)/, "the supervisor's turn beside it does");

    // and a thread you start yourself: its pin on the stage is not an arrival either (final-1 F1)
    const v = await page(t, `http://127.0.0.1:${own.port}/view/artifact/${SLUG}`);
    await viewerOpen(v);
    await threadsRead(v);
    await live(v);
    const N = noteOn('my own note', { x: 250, y: 220 });
    fake.changed();
    await shows(v, `${PIN('#av-pins', N)} !== null`, "your new note's pin on the stage", 15000);
    const pin = await v.ev(PIN('#av-pins', N));
    assert.doesNotMatch(pin.cls, /tl-arrived/, `your own thread's pin has no arrival class: ${pin.cls}`);
    assert.doesNotMatch(pin.label, /just now/, `nor says just now: ${pin.label}`);
  });
});

// ---- A29 (kit-1438) ----

// The fake on its manual clock pings only when ticked: a ping, then a wait until every connection has answered it
// (bounded), then the next, until stopped. No real-clock window: a slow pong only slows the pings.
function pinger(fake) {
  let on = true;
  const done = (async () => {
    while (on) {
      await fake.tick(20000);
      await until(() => fake.stats().every((c) => c.unanswered === 0), 'each ping answered', 10000);
      await sleep(200);
    }
  })();
  return async () => { on = false; await done; };
}

test("presence A29: a socket held open while nothing passes on it counts as dropped once the shell's quiet timer runs out (dashboard-shell@10), so the viewer's 5 s and the card's 2 s polls come back; pings keep it live", { skip, timeout: 240000 }, async (t) => {
  const readBy = async (p, mark, ms, where) => (await fetchesSince(p, mark)).filter((x) => x.tick === ms && x.path === where).length;
  // The dead path: answered pings keep the page live (however long it takes to open), then the front freezes the
  // socket with both ends open, so no ping, no close and no reply passes; later upgrades are held unanswered. A
  // viewer tab with a thread's card open, the 35 s timer run at 3 s, the polls at a tenth of their periods.
  // Resolves once frozen, with the fetch mark taken then.
  const deadPath = async () => {
    const fake = await startPresenceFake({ clock: 'manual' });
    t.after(() => fake.close());
    const fr = await front(fake.port, { upgrades: 1 });
    const stop = pinger(fake);
    t.after(stop);
    const T = newThread('still there?');
    const p = await page(t, `http://127.0.0.1:${fr.port}/view/artifact/${SLUG}#talk/${T}`, { polls: true, quiet: 3000 });
    await viewerOpen(p);
    await shows(p, `${TURN('still there?')} !== null`, "the thread's card open in the viewer");
    await live(p);
    await stop();
    fr.freeze();
    assert.equal(await p.ev('presence.live()'), true, 'live as the path goes dead');
    return { fake, p, mark: await p.ev('window.__fetches.length') };
  };

  await t.test('A29a: nothing passes and the socket stays open: within the bound presence.live() turns false, and stays so on the dead path', async () => {
    const { p } = await deadPath();
    await shows(p, '!presence.live()', 'the page off the socket by its own timer, the socket still open', 10000);
    await sleep(3000);
    assert.equal(await p.ev('presence.live()'), false, 'and off it still: the reconnect is held on the dead path');
  });

  await t.test("A29b: nothing passes and the socket stays open: within the bound the viewer's 5 s and the card's 2 s polls read the threads again", async () => {
    const { p, mark } = await deadPath();
    await until(async () => (await readBy(p, mark, 5000, '/api/threads')) >= 2, "the viewer's 5 s poll reading threads again", 15000);
    await until(async () => (await readBy(p, mark, 2000, '/api/threads')) >= 2, "the card's 2 s poll reading threads again", 15000);
  });

  await t.test('A29c: pings coming, the timer restarts on each and the page stays live', async () => {
    const fake = await startPresenceFake({ clock: 'manual' });
    t.after(() => fake.close());
    const fr = await front(fake.port);
    const stop = pinger(fake);
    t.after(stop);
    const p = await page(t, `http://127.0.0.1:${fr.port}/view/artifact/${SLUG}`, { quiet: 4000 });
    await viewerOpen(p);
    await live(p);
    // 12 s of answered pings, three times the 4 s bound
    const end = Date.now() + 12000;
    let drops = 0;
    while (Date.now() < end) {
      await sleep(300);
      if (!(await p.ev('presence.live()'))) drops += 1;
    }
    await stop();
    assert.equal(drops, 0, 'the page stayed live while pings came');
  });
});
