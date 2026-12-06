// Pages that listen (presence@1 §8): the dashboard page and the hub page open /presence, say here, and
// on the server's changed read their threads at once, so a reply shows when it is written rather than
// at the next poll; with the socket refused or closed they poll as before. And the servers' side of it:
// a dashboard sends changed when a session's thread-working mark moves (no log line), and the hub when
// its own threads with the operator change.
//
// The pages run in headless Chrome behind a front of the test's own: every request goes to the real
// dashboard (or its real hub), Host and Origin rewritten to the target's, and the /presence upgrade to
// the contract's fake (test/lib/presence-fake.mjs), so the test says when changed comes; or the front
// refuses the upgrade, as a server that has none would. The page's polls are stubbed off where a
// check is that changed alone drew the turn.
//
// "At once" is checked exactly, not by the clock (kit-1250): the page's threads read is made inside
// its handler for changed, which a watch on the page sees. The draw after it has the design's bound
// (about two seconds), never 300 ms: changed also sets off the page's /api/data and /api/hello reads,
// whose full redraws share the page's thread with the threads draw, and on a CI runner running four
// Chrome files at once that took 497 ms (run 47407660521). A page's first card that doesn't show
// prints what the front was asked and the page's state, so a hang names itself in CI's log (the card
// once timed out at 30 s on main, run 47087238624, with nothing to say why).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS, threadsFixture } from './lib/kit.mjs';

const HUB = PORTS + 44;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = await fn(); } catch { v = false; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(20);
  }
}

// ---- one fleet, its dashboard and the dashboard's hub, on a HOME of the test's own ----
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const F = threadsFixture('presence-pages');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-pages-home-'));
    // DEVTEAM_BOX=off with a HOME of its own: the hub keeps its threads with the operator under this HOME,
    // never in a box's real ~/operator
    const env = { ...F.env({}), HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(HUB + 1), DEVTEAM_HUB_RETRY_MS: '500' };
    for (const k of ['DEVTEAM_SUPERVISOR', 'DEVTEAM_PUBLIC_URL', 'TMUX', 'TMUX_PANE']) delete env[k];
    const { dash, port } = await dashboardOnFreePort(F.old, env);
    await until(async () => (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).ok, 'the hub listening', 60000);
    const opDir = path.join(home, '.devteam', `operator-${HUB}`);
    return { F, dash, port, home, opDir, runDir: path.join(F.old, 'docs/devteam/run') };
  })();
  return fixture;
}
const fronts = new Set();
after(async () => {
  for (const f of fronts) f.close();
  if (!fixture) return;
  const { F, dash, home } = await fixture;
  await dash.stop();
  F.done();
  fs.rmSync(home, { recursive: true, force: true });
});

// A front: every request and upgrade to `target`, but /presence, which goes to the fake on `presence`
// (its port) or, with none, is refused 403 before any upgrade.
async function front(target, presence = null) {
  const headersFor = (raw, port) => {
    const out = [];
    for (let i = 0; i < raw.length; i += 2) {
      const k = raw[i].toLowerCase();
      if (k === 'host') continue;
      out.push([raw[i], k === 'origin' ? `http://127.0.0.1:${port}` : raw[i + 1]]);
    }
    return [['Host', `127.0.0.1:${port}`], ...out];
  };
  const sockets = new Set();
  // every request and every WebSocket upgrade (upgrade: true), when it came and when the target answered
  // (ms from the front's start), for a setup wait's diagnostic. An upgrade's status is 'refused 403' (the
  // front refused it), 'proxied' (its target took the connection) or '502 <code>' (the target couldn't be reached; an error after
  // the connect leaves 'proxied').
  const t0 = Date.now();
  const asked = [];
  const server = http.createServer((req, res) => {
    const headers = {};
    for (const [k, v] of headersFor(req.rawHeaders, target)) headers[k] = v;
    const row = { url: req.url.slice(0, 60), in: Date.now() - t0, answered: null, status: null };
    asked.push(row);
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => { Object.assign(row, { answered: Date.now() - t0, status: r.statusCode }); res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', (e) => { row.status = `502 ${e.code ?? ''}`.trim(); try { res.writeHead(502); res.end(); } catch {} });
    req.pipe(up);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const isPresence = req.url.split('?')[0] === '/presence';
    const row = { url: req.url.slice(0, 60), in: Date.now() - t0, answered: null, status: null, upgrade: true };
    asked.push(row);
    if (isPresence && !presence) { Object.assign(row, { answered: row.in, status: 'refused 403' }); server.refused = (server.refused ?? 0) + 1; return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
    const port = isPresence ? presence : target;
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...headersFor(req.rawHeaders, port).map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { Object.assign(row, { answered: Date.now() - t0, status: 'proxied' }); up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    up.on('error', (e) => { if (row.status === null) row.status = `502 ${e.code ?? ''}`.trim(); socket.destroy(); });
    socket.on('close', () => up.destroy());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const f = { port: server.address().port, server, asked, close:() => { for (const s of sockets) s.destroy(); server.close(); } };
  fronts.add(f);
  return f;
}

// The page's own polls (the card's 2 s, the viewer's 5 s, the dashboard's and the hub's 10 s) never fire:
// only changed, or a read the page makes for itself, can bring a reply.
const NO_POLLS = '(() => { const si = window.setInterval; window.setInterval = (f, ms, ...a) => ([2000, 5000, 10000].includes(ms) ? 0 : si(f, ms, ...a)); })();';
// How soon after changed a reply is drawn: the design's "within about two seconds" (see-who-else-is-here-live,
// on changed), the page's own redraws included
const DRAWN_MS = 2000;
// When a matching element first showed, by the page's own clock (the same machine's as the test's).
const seenAt = (expr) => `(() => { window.__seenAt = null; const look = () => { if (window.__seenAt === null && (${expr})) window.__seenAt = Date.now(); }; new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }); look(); })()`;

// Every fetch the page makes, with the type of the socket message whose handler made it (null: none):
// a read made inside the handler for changed is one changed made at once, whatever the clock says.
const WATCH = `(() => {
  window.__fetches = [];
  let during = null;
  const f = window.fetch;
  window.fetch = function (u, ...a) { window.__fetches.push({ path: new URL(String(u?.url ?? u), location.href).pathname, during }); return f.call(this, u, ...a); };
  const add = WebSocket.prototype.addEventListener;
  WebSocket.prototype.addEventListener = function (type, fn, ...a) {
    if (type !== 'message' || typeof fn !== 'function') return add.call(this, type, fn, ...a);
    return add.call(this, type, function (e) { let t = null; try { t = JSON.parse(e.data).t; } catch {} const was = during; during = t; try { return fn.call(this, e); } finally { during = was; } }, ...a);
  };
})();`;
// The reads the page made since `mark` (its count of fetches) inside a changed handler, by path
const fetchedOnChanged = (p, mark) => p.ev(`JSON.stringify(window.__fetches.slice(${mark}).filter((x) => x.during === 'changed').map((x) => x.path))`).then(JSON.parse);

async function page(chrome, url, { polls = true } = {}) {
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  if (!polls) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: NO_POLLS });
  await p.send('Page.navigate', { url });
  return p;
}
const shows = (p, expr, what, ms = 30000) => until(() => p.ev(expr), what, ms);
// What a page is showing, for a diagnostic: where it is, whether its script ran and its data drew, and
// what it says went wrong (a page script that stopped before its globals reads 'unreadable' for them,
// never losing the rest); a page that doesn't answer in 5 s says so.
const PAGE_STATE = `JSON.stringify({ href: location.href, ready: document.readyState, title: document.title, script: (() => { try { return typeof DATA !== 'undefined'; } catch { return 'unreadable'; } })(), data: (() => { try { return typeof DATA !== 'undefined' && !!DATA; } catch { return 'unreadable'; } })(), err: document.getElementById('err')?.textContent ?? null, banner: document.getElementById('banner')?.hidden === false ? document.getElementById('banner').textContent.slice(0, 300) : null, card: !!document.querySelector('#tl-card:not([hidden])'), turns: document.querySelectorAll('#tl-c-turns .tl-turn').length, threads: (() => { try { return typeof TL !== 'undefined' ? TL.threads.length : null; } catch { return 'unreadable'; } })(), fetches: (window.__fetches ?? []).map((x) => x.path).slice(-20) })`;
const pageState = (p) => Promise.race([p.ev(PAGE_STATE).catch((e) => `no state: ${e.message}`), sleep(5000).then(() => 'no state: the page did not answer in 5 s')]);
// A page's first card: on a timeout, what the front was asked (ms from the front's start, when the target
// answered, its status) and what the page shows go to the test's output, then the failure as before.
async function firstCard(t, p, fr, expr, what) {
  try { await shows(p, expr, what); } catch (e) {
    t.diagnostic(`front: ${JSON.stringify(fr.asked)}`);
    t.diagnostic(`page: ${await pageState(p)}`);
    throw e;
  }
}

let tn = 0;
const newThread = (F, words) => F.owner(['thread', 'new', '--title', `Live ${++tn}`, '--', words]).split('\n')[0];
const reply = (F, T, words) => F.sup(['thread', 'reply', T, words, '--no-ask', 'a test of the page, not of asks']);
const cardHas = (by, words) => `!!document.querySelector('#tl-c-turns .tl-turn.${by}')  && [...document.querySelectorAll('#tl-c-turns .tl-turn.${by}')].some((e) => e.textContent.includes(${JSON.stringify(words)}))`;

const skip = canDrive ? false : 'needs Chrome and a Node with WebSocket';

test('the dashboard page: here on open, and a changed reads the threads at once and draws the new turn, with no poll', { skip, timeout: 240000 }, async (t) => {
  const { F, port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const chrome = await openChrome();
  t.after(() => chrome.close());
  const T = newThread(F, 'is anyone there?');
  const p = await page(chrome, `http://127.0.0.1:${fr.port}/#talk/${T}`, { polls: false });
  await firstCard(t, p, fr, cardHas('owner', 'is anyone there?'), 'the card with its first turn');
  // here: the page is listed, visible, as the owner (no person header: a laptop)
  await until(() => fake.stats().some((s) => s.here), 'the page to say here');
  // the front's log has the page's /presence upgrade, proxied to the fake (what a first-card diagnostic prints)
  assert.ok(fr.asked.some((r) => r.upgrade && r.url.split('?')[0] === '/presence' && r.status === 'proxied'), `the front logged the /presence upgrade as proxied: ${JSON.stringify(fr.asked.filter((r) => r.upgrade))}`);
  await until(() => fake.present().present.length === 1, 'the page listed as present (visible)');
  assert.equal(fake.present().present[0].id, 'owner');

  // a reply written: the log grows, but nothing tells this page (its socket is the fake's) and no poll runs
  reply(F, T, 'pushed, not polled');
  await sleep(2500);
  assert.equal(await p.ev(cardHas('supervisor', 'pushed, not polled')), false, 'with no poll and no changed, the reply is not drawn yet');
  await p.ev(seenAt(cardHas('supervisor', 'pushed, not polled')));
  const mark = await p.ev('window.__fetches.length');
  const at = Date.now();
  fake.changed();
  await shows(p, 'window.__seenAt !== null', 'the reply drawn after changed', 5000);
  // at once: the threads read is made inside the page's handler for changed (no timer, no poll, no other read first)
  assert.ok((await fetchedOnChanged(p, mark)).includes('/api/threads'), 'the page read /api/threads inside its handler for changed');
  const took = (await p.ev('window.__seenAt')) - at;
  assert.ok(took <= DRAWN_MS, `the reply drawn ${took} ms after changed (at most ${DRAWN_MS})`);

  // the thread open is the page's `at`, so a face on a thread could be drawn on it (§5)
  const said = () => fake.stats().find((s) => s.here).messages;
  const n0 = said();
  await p.ev(`location.hash = '#goals'`);
  await until(() => said() > n0, 'a here again for the new spot', 5000);
  await p.close();
});

test('the dashboard page: with the socket refused, or closed, the page polls as before', { skip, timeout: 240000 }, async (t) => {
  const { F, port } = await fleet();
  const chrome = await openChrome();
  t.after(() => chrome.close());
  // refused: the front answers 403 to every /presence upgrade, and the page keeps trying (its backoff)
  const fr = await front(port, null);
  const T = newThread(F, 'polled?');
  const p = await page(chrome, `http://127.0.0.1:${fr.port}/#talk/${T}`);
  await firstCard(t, p, fr, cardHas('owner', 'polled?'), 'the card');
  await until(() => fr.server.refused >= 1, 'the page to have asked for /presence');
  // the front's log has that refused upgrade (what a first-card diagnostic prints)
  assert.ok(fr.asked.some((r) => r.upgrade && r.url.split('?')[0] === '/presence' && r.status === 'refused 403'), `the front logged the /presence upgrade as refused 403: ${JSON.stringify(fr.asked.filter((r) => r.upgrade))}`);
  reply(F, T, 'brought by the poll');
  await shows(p, cardHas('supervisor', 'brought by the poll'), 'the reply drawn by the poll (2 s with a card open)', 15000);
  await p.close();

  // closed: the fake goes away under an open page; the poll still brings the next reply
  const fake = await startPresenceFake();
  const fr2 = await front(port, fake.port);
  const T2 = newThread(F, 'and now?');
  const p2 = await page(chrome, `http://127.0.0.1:${fr2.port}/#talk/${T2}`);
  await firstCard(t, p2, fr2, cardHas('owner', 'and now?'), 'the second card');
  await until(() => fake.stats().some((s) => s.here), 'the page to say here');
  await fake.close();
  reply(F, T2, 'after the socket closed');
  await shows(p2, cardHas('supervisor', 'after the socket closed'), 'the reply drawn by the poll once the socket closed', 15000);
  await p2.close();
});

test('the hub page: a changed reads the threads with the operator at once', { skip, timeout: 240000 }, async (t) => {
  const { opDir } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(HUB, fake.port);
  const chrome = await openChrome();
  t.after(() => chrome.close());
  fs.mkdirSync(opDir, { recursive: true });
  const id = `ot-20261128-120000000-${'abcdef'}`;
  const now = new Date().toISOString();
  const store = path.join(opDir, 'threads.jsonl');
  fs.appendFileSync(store, `${JSON.stringify({ v: 1, at: now, type: 'thread', op: 'new', id, by: 'owner', title: 'Live hub' })}\n${JSON.stringify({ v: 1, at: now, type: 'turn', op: 'new', id: 'otu-1', thread: id, by: 'owner', text: 'hub, are you there?' })}\n`);
  const p = await page(chrome, `http://127.0.0.1:${fr.port}/#overview?ot=${id}`, { polls: false });
  await shows(p, cardHas('owner', 'hub, are you there?'), "the hub's card with the owner's turn");
  await until(() => fake.stats().some((s) => s.here), 'the hub page to say here');
  fs.appendFileSync(store, `${JSON.stringify({ v: 1, at: new Date().toISOString(), type: 'turn', op: 'new', id: 'otu-2', thread: id, by: 'operator', text: 'the operator, live' })}\n`);
  await sleep(2500);
  assert.equal(await p.ev(cardHas('operator', 'the operator, live')), false, 'with no poll and no changed, the reply is not drawn yet');
  await p.ev(seenAt(cardHas('operator', 'the operator, live')));
  const mark = await p.ev('window.__fetches.length');
  const at = Date.now();
  fake.changed();
  await shows(p, 'window.__seenAt !== null', "the operator's reply drawn after changed", 5000);
  assert.ok((await fetchedOnChanged(p, mark)).includes('/operator/threads'), 'the hub page read operator/threads inside its handler for changed');
  const took = (await p.ev('window.__seenAt')) - at;
  assert.ok(took <= DRAWN_MS, `the reply drawn ${took} ms after changed (at most ${DRAWN_MS})`);
  await p.close();
});

// ---- the servers: changed for what the pages read that is no log line ----

// a client that has said here, answering pings, and the changed it has had since `mark`
async function listener(url) {
  const c = await openPresence(url);
  assert.equal(c.status, 101);
  c.send({ t: 'here', at: { page: 'zq9-live', tab: null, peek: null, art: null, thread: null }, visible: true });
  await c.next((m) => m.t === 'people', 5000);
  const pong = setInterval(() => { if (c.messages.some((m) => m.t === 'ping')) c.send({ t: 'pong' }); }, 1000);
  pong.unref();
  c.closed.then(() => clearInterval(pong));
  return c;
}
const changedSince = (c, mark) => c.messages.slice(mark).filter((m) => m.t === 'changed').length;

test("a dashboard sends changed when a session's thread-working mark moves, with no log line", { timeout: 120000 }, async () => {
  const { port, runDir } = await fleet();
  const c = await listener(`http://127.0.0.1:${port}`);
  try {
    await sleep(1500); // anything the fixture's own writes set off, sent and done
    const logDir = path.join(runDir, 'log');
    const sig = () => fs.readdirSync(logDir).map((f) => `${f}:${fs.statSync(path.join(logDir, f)).size}`).join('|');
    const before = sig();
    const mark = c.messages.length;
    const file = path.join(runDir, 'thread-working.json');
    fs.writeFileSync(file, JSON.stringify({ 't-20261128-120000000-zq9': { by: 'responder', stage: 'replying', at: new Date().toISOString() } }));
    await until(() => changedSince(c, mark) >= 1, 'a changed after thread-working.json changed', 3000);
    assert.equal(sig(), before, 'the log did not grow: the mark alone sent it');
    // rewritten at the same size: still a change
    const mark2 = c.messages.length;
    await sleep(600);
    fs.writeFileSync(file, JSON.stringify({ 't-20261128-120000000-zq9': { by: 'responder', stage: 'reading!', at: new Date().toISOString() } }));
    await until(() => changedSince(c, mark2) >= 1, 'a changed after a same-size rewrite', 3000);
  } finally { c.close(1000); }
});

test('the hub sends changed when its threads with the operator change, and none for a project log', { timeout: 120000 }, async () => {
  const { opDir, runDir } = await fleet();
  const c = await listener(`http://127.0.0.1:${HUB}`);
  try {
    await sleep(1500);
    const mark = c.messages.length;
    // a project's log grows: nothing from the hub
    const logDir = path.join(runDir, 'log');
    fs.appendFileSync(path.join(logDir, fs.readdirSync(logDir).find((f) => f.endsWith('.jsonl'))), `${JSON.stringify({ v: 1, ts: new Date().toISOString(), type: 'note', by: 'test', text: 'a line' })}\n`);
    await sleep(1500);
    assert.equal(changedSince(c, mark), 0, 'the hub sends no changed for a project log');
    fs.mkdirSync(opDir, { recursive: true });
    fs.appendFileSync(path.join(opDir, 'threads.jsonl'), `${JSON.stringify({ v: 1, at: new Date().toISOString(), type: 'thread', op: 'new', id: 'ot-20261128-120000001-abcdef', by: 'owner', title: 'zq9' })}\n`);
    await until(() => changedSince(c, mark) >= 1, "a changed after the operator's threads changed", 3000);
  } finally { c.close(1000); }
});
