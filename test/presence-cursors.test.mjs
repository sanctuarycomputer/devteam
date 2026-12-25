// Others' cursors, each on the thing it points at (kit-636, dashboard-shell@9): the page's mouse sent as a fraction
// across the nearest data-presence, at most 15 a second; a person on your spot drawn as a named cursor on that same
// thing at any width, hidden when it isn't on screen; none at phone width or with a coarse pointer; send and
// drawCursors called from page code; and every record on the pages and in the peeks marked with data-presence.
//
// Ports: the peek fixture's own (PORTS + 2, + 3 on). Every test file claims a block of its own (lib/ports.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence, shapeErrors, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS } from './lib/kit.mjs';
import { peekDrawn, peekFixtureBuild, peekFixtureCopy, peekHashes } from './lib/dashboard-peek-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SKIPPED = 'needs Chrome and a Node with WebSocket';
// ---- the shell block in vm ----
// kit-1764: the page is the apps' now. Its devteam-shell-js block is the app's shell (lib-dist/shared/shell/shell.js)
// and its presence client (lib-dist/shared/presence/index.js), wired as the app's views wire it: APP_BLOCK
// joins them into one script whose top level declares the block's presence names, so it runs in vm as the block did
const LIB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'dashboard', 'lib-dist');
const lib = (...p) => fs.readFileSync(path.join(LIB, ...p), 'utf8').replace(/^export /gm, '');
const PRES_NAMES = ['PRESENCE_TABS', 'presenceHash', 'presenceAt', 'presenceWords', 'presenceGo', 'presenceFaces', 'presence'];
const APP_BLOCK = () => `${lib('shared', 'shell', 'shell.js')}\nconst SHELL_WIRED = { escHtml, parseHead, headFor, shellPages };\nconst { ${PRES_NAMES.join(', ')} } = (() => {\n${lib('shared', 'presence', 'index.js')}\nwirePresence(SHELL_WIRED);\nreturn { ${PRES_NAMES.join(', ')} };\n})();`;
const JS = APP_BLOCK();
const plain = (x) => JSON.parse(JSON.stringify(x ?? null));

// ---- in Chrome, against the fake relay ----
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
// one project with a record of every kind (the peek fixture) and its dashboard, on a HOME of the test's own
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-cursors-'));
    const { root, ids } = peekFixtureCopy(base);
    const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
    for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
    for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
    const { dash, port } = await dashboardOnFreePort(root, env);
    return { dash, port, base, ids };
  })();
  return fixture;
}
before(() => { if (canDrive) { peekFixtureBuild(); return fleet(); } }, { timeout: 240000 });
const fronts = new Set();
let chromeP = null;
const browser = () => (chromeP ??= openChrome());
after(async () => {
  for (const f of fronts) f.close();
  if (chromeP) await (await chromeP).close();
  if (!fixture) return;
  const { dash, base } = await fixture;
  await dash.stop();
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// ---- the front ----
// Every request and upgrade to `target`, but /presence, which is piped to the fake on `fakePort`; with
// none, or while `refuse` is true, it is answered 403 before any upgrade. drop() destroys every piped
// /presence socket, both ends. With `own` set (a list of server messages) the front answers /presence itself
// (the RFC 6455 handshake, then each message as an unmasked text frame; what the page sends is read into heard).
// RFC 6455 §1.3's GUID
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const wsFrame = (obj) => {
  const p = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
  const head = p.length < 126 ? Buffer.from([0x81, p.length]) : Buffer.from([0x81, 126, p.length >> 8, p.length & 255]);
  return Buffer.concat([head, p]);
};
async function front(target, fakePort = null) {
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
  const f = { refuse: false, own: null, heard: [], upgrades: [], piped: new Set() };
  const server = http.createServer((req, res) => {
    const headers = {};
    for (const [k, v] of headersFor(req.rawHeaders, target)) headers[k] = v;
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { try { res.writeHead(502); res.end(); } catch {} });
    req.pipe(up);
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const isPresence = req.url.split('?')[0] === '/presence';
    if (isPresence) {
      const row = { at: Date.now(), status: null };
      f.upgrades.push(row);
      if (f.own) {
        row.status = 'own';
        const accept = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}${WS_GUID}`).digest('base64');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        for (const m of f.own) socket.write(wsFrame(m));
        // the page's text frames (masked, as a client's are), kept in heard: its here says it took the handshake
        let buf = Buffer.alloc(0);
        socket.on('data', (d) => {
          buf = Buffer.concat([buf, d]);
          for (;;) {
            if (buf.length < 2) return;
            const len7 = buf[1] & 0x7f;
            const off = len7 === 126 ? 4 : len7 === 127 ? 10 : 2;
            if (buf.length < off + 4) return;
            const len = len7 === 126 ? buf.readUInt16BE(2) : len7 === 127 ? Number(buf.readBigUInt64BE(2)) : len7;
            if (buf.length < off + 4 + len) return;
            const mask = buf.subarray(off, off + 4);
            const body = Buffer.from(buf.subarray(off + 4, off + 4 + len)).map((x, i) => x ^ mask[i & 3]);
            if ((buf[0] & 0x0f) === 1) { try { f.heard.push(JSON.parse(body.toString('utf8'))); } catch {} }
            buf = buf.subarray(off + 4 + len);
          }
        });
        socket.on('end', () => socket.end());
        return;
      }
      if (f.refuse || !fakePort) { row.status = 'refused 403'; return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
      row.status = 'piped';
    }
    const port = isPresence ? fakePort : target;
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...headersFor(req.rawHeaders, port).map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
    if (isPresence) {
      const cut = () => { socket.destroy(); up.destroy(); };
      f.piped.add(cut);
      socket.on('close', () => f.piped.delete(cut));
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  f.port = server.address().port;
  f.drop = () => { for (const cut of [...f.piped]) cut(); };
  f.close = () => { for (const s of sockets) s.destroy(); server.close(); };
  fronts.add(f);
  return f;
}

// ---- a page, and the people beside it ----
async function page(chrome, url, { width = 1200, height = 800, init = [] } = {}) {
  const p = await chrome.newPage();
  // kit-1764: an artifact lets the dashboard behind the front frame it, not the front, so Chrome refuses it here, as it
  // does on the old page; the tree's harness fails a test on any refusal, so this one is taken
  p.spare((v) => v.directive === 'frame-ancestors' && v.blocked === `${new URL(url).origin}/`);
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (const source of init) await p.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await p.send('Page.navigate', { url });
  return p;
}
async function shut(p) {
  try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {}
  p.send('Page.close').catch(() => {});
  await sleep(50);
  p.close();
}
const NONE = { page: null, tab: null, peek: null, art: null, thread: null };
// A fake person: an openPresence client with a person header, here at `at`, answering every ping.
async function person(fake, { id, name, level = 'full', at = {}, visible = true }) {
  const headers = { 'x-devteam-person': `${id};name=${encodeURIComponent(name)}` };
  if (level === 'view') headers['x-devteam-level'] = 'view';
  const c = await openPresence(fake.url, { headers });
  assert.equal(c.status, 101, `${name} connected to the fake`);
  c.say = (a, v = visible) => c.send({ t: 'here', at: { ...NONE, ...a }, visible: v });
  c.say(at);
  let answered = 0;
  const pong = setInterval(() => { const n = c.messages.filter((m) => m.t === 'ping').length; for (; answered < n; answered++) c.send({ t: 'pong' }); }, 250);
  pong.unref();
  c.closed.then(() => clearInterval(pong));
  await c.next((m) => m.t === 'people', 5000);
  return c;
}
// the people, opened in order, each closed after the test
async function people(t, fake, list) {
  const out = {};
  for (const x of list) {
    out[x.id] = await person(fake, x);
    t.after(() => out[x.id].close());
  }
  return out;
}
// a page at `head` behind a fresh fake and front, with these people there
async function setup(t, head, list, opts = {}) {
  const { port } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  const ps = await people(t, fake, list);
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/${head}`, opts);
  t.after(() => shut(p));
  await until(() => fake.stats().some((s) => s.id === 'owner' && s.here), 'the page here on the fake', 30000);
  return { fake, fr, ps, p };
}
const ANN = { id: 'ann', name: 'Ann Lee' };
const BO = { id: 'bo', name: 'Bo Park' };
// a page drawn, with its first data
const DRAWN = "document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')";
// the cursors drawn in `layer`: each one's name and where its tip is
const CURSORS = (layer = '.pres-layer') => `[...document.querySelectorAll(${JSON.stringify(`${layer} [data-cursor]`)})].map((e) => { const m = new DOMMatrix(e.style.transform); return { name: e.textContent.trim(), x: m.e, y: m.f }; })`;
const cursors = (p, layer) => p.ev(CURSORS(layer));
const box = (p, sel) => p.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
const moves = (c, from = 0) => c.messages.slice(from).filter((m) => m.t === 'move');
const CARD = (id) => `section[data-page="board"] [data-presence="ticket:${id}"]`;
const size = (p, width, height = 900) => p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const drawn = (p) => until(() => p.ev(DRAWN), 'the dashboard drawn');
// how many cursors are drawn four frames after `act` (page code), run once the page has been still for 500 ms (no
// change under main.page and no read in flight; it fails after 15 s without that). Any redraw of the page redraws the
// cursors too, and the page's first reads and charts land while a test runs, so a time window could pass without the
// redraw `act` should cause
const afterStill = (p, act) => p.ev(`new Promise((done, fail) => {
  const frames = (n, then) => requestAnimationFrame(() => (n > 1 ? frames(n - 1, then) : then()));
  let last = performance.now();
  const seen = new MutationObserver(() => { last = performance.now(); });
  seen.observe(document.querySelector('main.page'), { childList: true, subtree: true, attributes: true, characterData: true });
  const t0 = performance.now();
  const still = () => {
    if (performance.now() - last < 500 || loading !== null) return void (performance.now() - t0 < 15000 ? setTimeout(still, 50) : (seen.disconnect(), fail(new Error('the page never went still for 500 ms in 15 s'))));
    seen.disconnect();
    frames(2, () => { ${act}; frames(4, () => done(document.querySelectorAll('.pres-layer [data-cursor]').length)); });
  };
  still();
})`);
// the tip of the one cursor within 1.5 px of the fraction x, y across sel
const onAnchor = (p, sel, x, y, what) => until(async () => {
  const [c, ...more] = await cursors(p), r = await box(p, sel);
  return c && !more.length && Math.abs(c.x - (r.x + x * r.w)) <= 1.5 && Math.abs(c.y - (r.y + y * r.h)) <= 1.5;
}, what, 8000);

test('presence A21: the mouse is sent as a fraction across the nearest anchor, at most 15 a second, and null when it leaves', { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { ids } = await fleet();
  const { fake, ps, p } = await setup(t, '#board', [{ ...ANN, at: { page: 'board' } }], { width: 1440, height: 900 });
  await drawn(p);
  const sel = CARD(ids.ticket);
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`), "the ticket's card marked");
  await p.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center', inline: 'center' })`);
  const r = await box(p, sel);
  await p.move(r.x + r.w * 0.25, r.y + r.h * 0.5);
  const m = await ps.ann.next((x) => x.t === 'move' && x.a, 5000);
  assert.deepEqual(shapeErrors('server-move', m), []);
  assert.equal(m.a.k, `ticket:${ids.ticket}`, 'the nearest data-presence');
  assert.ok(Math.abs(m.a.x - 0.25) < 0.02 && Math.abs(m.a.y - 0.5) < 0.02, `a quarter across, half down: ${JSON.stringify(m.a)}`);
  // moves every few ms for 1.5 s, made in the page so none is coalesced on the way; the page's own send times counted
  const from = ps.ann.messages.length;
  const told = await p.ev(`new Promise((done) => {
    const at = [], send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) { if (String(d).includes('"move"')) at.push(performance.now()); return send.call(this, d); };
    const t0 = performance.now(); let n = 0;
    const f = () => {
      const x = ${r.x} + 4 + (n % 97) * (${r.w} - 8) / 97;
      document.elementFromPoint(x, ${r.y + r.h / 2}).dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: ${r.y + r.h / 2} }));
      n++;
      if (performance.now() - t0 < 1500) return void setTimeout(f, 4);
      setTimeout(() => { WebSocket.prototype.send = send; done({ at, n, last: (x - ${r.x}) / ${r.w} }); }, 300);
    };
    f();
  })`);
  const most = Math.max(0, ...told.at.map((a) => told.at.filter((b) => b >= a && b < a + 1000).length));
  assert.ok(told.at.length >= 3 && most <= 15, `at most 15 in any second: ${most} (${told.at.length} sent of ${told.n} moves)`);
  assert.ok(told.n > told.at.length, 'the moves in between dropped');
  await until(() => Math.abs((moves(ps.ann, from).at(-1)?.a?.x ?? -1) - told.last) < 0.01, 'where the mouse came to rest is the last word', 5000);
  await p.ev("document.documentElement.dispatchEvent(new MouseEvent('mouseleave'))");
  await until(() => moves(ps.ann, from).at(-1)?.a === null, 'the mouse out of the page: null', 5000);
  await p.move(r.x + r.w * 0.6, r.y + r.h * 0.5);
  await until(() => moves(ps.ann, from).at(-1)?.a, 'back on the card', 5000);
  // someone who comes later hears where the still mouse is
  const cy = await person(fake, { id: 'cy', name: 'Cy Diaz', at: { page: 'board' } });
  t.after(() => cy.close());
  await until(() => moves(cy).at(-1)?.a?.k === `ticket:${ids.ticket}`, 'a newcomer hears the still mouse', 5000);
  // over the page bar, where nothing is marked: null too
  await p.move(720, 10);
  await until(() => moves(ps.ann, from).at(-1)?.a === null, 'off every anchor: null', 5000);
  // nobody else on this page: the mouse is neither read nor sent, and the first to come hears where it is
  ps.ann.say({ page: 'goals' });
  cy.say({ page: 'goals' });
  await until(() => p.ev("presence.people().filter((x) => x.id !== 'owner').every((x) => x.conns.every((c) => c.at.page === 'goals'))"), 'alone on the Board', 5000);
  await sleep(200);
  const alone = await p.ev(`new Promise((done) => {
    let sent = 0, read = 0;
    const send = WebSocket.prototype.send, efp = document.elementFromPoint, card = document.querySelector(${JSON.stringify(sel)});
    WebSocket.prototype.send = function (d) { if (String(d).includes('"move"')) sent++; return send.call(this, d); };
    document.elementFromPoint = function (x, y) { read++; return efp.call(document, x, y); };
    let n = 0;
    const f = () => {
      card.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: ${r.x} + 10 + n, clientY: ${r.y + r.h / 2} }));
      if (++n < 50) return void setTimeout(f, 10);
      setTimeout(() => { WebSocket.prototype.send = send; delete document.elementFromPoint; done({ sent, read }); }, 200);
    };
    f();
  })`);
  assert.deepEqual(alone, { sent: 0, read: 0 }, 'alone: not read, not sent');
  // still alone, after page code's move on an artifact: the mouse back on the page ends that artifact's spot
  assert.equal(await p.ev("presence.send({ k: 'body > p', x: 0.5, y: 0.5 }, { art: 'x@main' }) && presence.spot().art"), 'x@main');
  await p.move(r.x + r.w * 0.4, r.y + r.h * 0.5);
  await until(() => p.ev('(presence.spot().art ?? null) === null'), "alone: the mouse on the page ends page code's art", 5000);
  const back = ps.ann.messages.length;
  ps.ann.say({ page: 'board' });
  await until(() => moves(ps.ann, back).at(-1)?.a?.k === `ticket:${ids.ticket}`, 'the first to come hears the mouse', 5000);
});

test("presence A22: a person's cursor is on the same thing at 1440 and 900 px, and nowhere else", { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { ids } = await fleet();
  const { fr, ps, p } = await setup(t, '#board', [{ ...ANN, at: { page: 'board' } }, { ...BO, at: { page: 'goals' } }], { width: 1440, height: 900 });
  await drawn(p);
  const sel = CARD(ids.ticket), show = `document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center', inline: 'center' })`;
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`), "the ticket's card marked");
  const say = (k, x = 0.3, y = 0.6) => ps.ann.send({ t: 'move', a: { k, x, y } });
  const K = `ticket:${ids.ticket}`;
  for (const w of [1440, 900]) {
    await size(p, w);
    await p.ev(show);
    say(K);
    await onAnchor(p, sel, 0.3, 0.6, `at ${w} px Ann's cursor is 0.3, 0.6 across the card`);
    assert.equal((await cursors(p))[0].name, 'Ann', 'her first name on it');
  }
  // a new place eases; a scroll moves it with its anchor, and scrolled off screen it is hidden
  say(K, 0.7, 0.2);
  await onAnchor(p, sel, 0.7, 0.2, 'a second move');
  await p.ev(`(() => { const s = document.createElement('div'); s.id = 'tall'; s.style.height = '4000px'; document.querySelector('main.page').append(s); })()`);
  await sleep(300); // the page taller, drawn: what follows is the scroll alone
  await onAnchor(p, sel, 0.7, 0.2, 'the page taller: still shown');
  assert.equal(await afterStill(p, 'scrollTo(0, 3500)'), 0, 'scrolled off screen: hidden within four frames');
  await p.ev(`document.getElementById('tall').remove(); ${show}`);
  await onAnchor(p, sel, 0.7, 0.2, 'scrolled back: shown');
  // covered: something over the card there
  assert.equal(await afterStill(p, "(() => { const s = document.createElement('div'); s.id = 'over'; s.style.cssText = 'position: fixed; inset: 0; z-index: 25'; document.body.append(s); })()"), 0, 'covered: hidden within four frames');
  assert.equal(await afterStill(p, "document.getElementById('over').hidden = true"), 1, 'uncovered: shown within four frames');
  await onAnchor(p, sel, 0.7, 0.2, 'uncovered: on its place');
  // anchors that are nowhere, or crafted: hidden, no throw, and the next good move still draws
  await p.ev("window.__errs = []; addEventListener('error', (e) => window.__errs.push(e.message)); void 0");
  for (const k of ['ticket:gone', 'x"], main, [a="', `${K}"],[data-presence="page`, "a'b]c\\", '<img src=x onerror=window.__errs.push(1)>', '*', 'a\nb']) {
    say(k);
    await until(async () => !(await cursors(p)).length, `${JSON.stringify(k)}: nothing drawn`, 5000);
    say(K);
    await onAnchor(p, sel, 0.3, 0.6, `after ${JSON.stringify(k)}, a good one`);
  }
  assert.deepEqual(await p.ev('window.__errs'), [], 'nothing thrown');
  // the tab hidden and shown: the relay told it nothing meanwhile, so nothing from before is drawn
  const seen = (v) => p.ev(`(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => ${JSON.stringify(v)} }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await seen('hidden');
  await until(() => ps.ann.messages.filter((m) => m.t === 'people').at(-1).people.find((x) => x.id === 'owner')?.conns[0].visible === false, 'hidden, as Ann hears it', 5000);
  ps.ann.send({ t: 'move', a: null });
  await seen('visible');
  await until(() => ps.ann.messages.filter((m) => m.t === 'people').at(-1).people.find((x) => x.id === 'owner')?.conns[0].visible === true, 'shown, as Ann hears it', 5000);
  await sleep(300);
  assert.deepEqual(await cursors(p), [], 'shown again: no cursor from before');
  say(K);
  await onAnchor(p, sel, 0.3, 0.6, 'her next move draws');
  // the socket drops: cursors stop
  fr.refuse = true;
  fr.drop();
  await until(async () => !(await cursors(p)).length, 'disconnected: gone', 5000);
  fr.refuse = false;
  await until(() => p.ev('presence.live()'), 'connected again', 15000);
  await until(async () => { say(K); return (await cursors(p)).length === 1; }, 'back with the next move', 8000);
  // she goes to another page: gone
  ps.ann.say({ page: 'goals' });
  await until(async () => !(await cursors(p)).length, 'on another page: gone', 5000);
});

test('presence A22: (b) a move from a connection on another spot, hidden, or your own draws nothing', { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { port, ids } = await fleet();
  const fr = await front(port);
  const K = `ticket:${ids.ticket}`, at = (o) => ({ ...NONE, ...o });
  const who = (id, conn, a, visible = true) => ({ id, name: id, level: 'full', conns: [{ conn, at: at(a), visible }] });
  const mv = (id, conn) => ({ t: 'move', id, conn, a: { k: K, x: 0.5, y: 0.5 } });
  fr.own = [{ t: 'welcome', presence: 1, you: { id: 'me', conn: 'm1' } },
    { t: 'people', people: [who('me', 'm2', { page: 'board' }), who('goals', 'g1', { page: 'goals' }), who('tab', 't1', { page: 'board', tab: 'x' }), who('peek', 'p1', { page: 'board', peek: 'ticket/x' }), who('art', 'a1', { page: 'board', art: 'x@main' }), { ...who('hid', 'h1', { page: 'goals' }), conns: [{ conn: 'h1', at: at({ page: 'goals' }), visible: true }, { conn: 'h2', at: at({ page: 'board' }), visible: false }] }, { ...who('here', 'e1', { page: 'board', thread: 't-1' }), name: '<b>x</b> y' }] },
    mv('me', 'm2'), mv('goals', 'g1'), mv('tab', 't1'), mv('peek', 'p1'), mv('art', 'a1'), mv('hid', 'h2'), mv('here', 'e1')];
  const p = await page(await browser(), `http://127.0.0.1:${fr.port}/#board`, { width: 1440, height: 900 });
  t.after(() => shut(p));
  await drawn(p);
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(CARD(ids.ticket))})`), 'the card marked');
  await p.ev(`document.querySelector(${JSON.stringify(CARD(ids.ticket))}).scrollIntoView({ block: 'center', inline: 'center' })`);
  // the one on this spot (another thread is the same spot); her name has markup in it, shown as text
  await until(async () => (await cursors(p)).some((c) => c.name === '<b>x</b>'), 'the one on this spot, her first word as text', 8000);
  assert.deepEqual((await cursors(p)).map((c) => c.name), ['<b>x</b>'], 'and nobody else');
  assert.equal(await p.ev("document.querySelectorAll('.pres-layer b').length"), 0, 'a name is never markup');
});

test('presence A22: (c) in one side peek, the mouse is sent and a cursor drawn on its records', { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { ids } = await fleet();
  const { ps, p } = await setup(t, `#board?p=ticket/${ids.ticket}`, [{ ...ANN, at: { page: 'board', peek: `ticket/${ids.ticket}` } }], { width: 1440, height: 900 });
  // the merged ticket it waits on: its card is on the Board under the peek too
  const K = `ticket:${ids.ticketMerged}`, sel = `#drawer-body [data-presence="${K}"]`;
  await until(() => p.ev(`${peekDrawn('ticket')} && !!document.querySelector(${JSON.stringify(sel)}) && getComputedStyle(document.getElementById('drawer')).transform === 'none'`), 'the peek open, its record marked');
  assert.ok(await p.ev(`!!document.querySelector(${JSON.stringify(CARD(ids.ticketMerged))})`), 'the same record on the page under it');
  await p.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`);
  const tip = await p.ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); for (let x = 0.05; x < 1; x += 0.05) { const e = document.elementFromPoint(r.left + x * r.width, r.top + r.height / 2); if (e && e.closest('[data-presence]') === document.querySelector(${JSON.stringify(sel)})) return { x, px: r.left + x * r.width, py: r.top + r.height / 2 }; } return null; })()`);
  assert.ok(tip, 'a point on the record itself');
  await p.move(tip.px, tip.py);
  const m = await ps.ann.next((x) => x.t === 'move' && x.a, 5000);
  assert.equal(m.a.k, K, 'the record in the peek');
  ps.ann.send({ t: 'move', a: { k: K, x: tip.x, y: 0.5 } });
  await onAnchor(p, sel, tip.x, 0.5, "Ann's cursor on the record in the peek");
});

test('presence A23: no cursors at 390 px or with a coarse pointer; the faces still show', { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { ids } = await fleet();
  const { ps, p } = await setup(t, '#board', [{ ...ANN, at: { page: 'board' } }], { width: 1440, height: 900 });
  await drawn(p);
  const sel = CARD(ids.ticket);
  const go = async () => {
    await until(() => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`), 'the card marked');
    await p.ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center', inline: 'center' })`);
    ps.ann.send({ t: 'move', a: { k: `ticket:${ids.ticket}`, x: 0.5, y: 0.5 } });
  };
  const none = async (what) => {
    await until(async () => !(await cursors(p)).length, `${what}: the cursor gone`, 5000);
    await go();
    await sleep(400);
    assert.deepEqual(await cursors(p), [], `${what}: none drawn`);
    assert.ok(await p.ev(`document.querySelector('[data-presence-faces] [data-face="ann"]')?.getClientRects().length > 0`), `${what}: Ann's face shows`);
    const from = ps.ann.messages.length, r = await box(p, sel);
    await p.ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: ${r.x + r.w / 2}, clientY: ${r.y + r.h / 2} }))`);
    await sleep(400);
    assert.deepEqual(moves(ps.ann, from).filter((m) => m.a), [], `${what}: none sent`);
  };
  await go();
  await onAnchor(p, sel, 0.5, 0.5, 'at 1440 with a mouse: drawn');
  await size(p, 390, 844);
  await none('at 390 px');
  await size(p, 1440);
  await go();
  await onAnchor(p, sel, 0.5, 0.5, 'wide again: drawn');
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: true });
  await until(() => p.ev("matchMedia('(pointer: coarse)').matches"), 'a coarse pointer', 5000);
  await none('with a coarse pointer');
});

// the block in vm with just enough of a page: a layer that keeps its children, a socket that keeps what is sent
function vmPage() {
  const el = () => ({ style: {}, kids: [], attrs: {}, isConnected: true, clientWidth: 800, clientHeight: 600, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, appendChild(c) { this.kids.push(c); c.up = this; }, remove() { this.up.kids.splice(this.up.kids.indexOf(this), 1); } });
  const frames = [], looked = [], sent = [];
  const main = { contains: (x) => !!x, querySelectorAll: () => [] };
  const document = { visibilityState: 'visible', body: el(), documentElement: { addEventListener() {} }, addEventListener() {}, createElement: el, getElementById: () => null, querySelector: (s) => (s === 'main.page' ? main : null), querySelectorAll: (s) => { looked.push(s); return []; } };
  let ws = null;
  class Socket { constructor() { ws = this; this.on = {}; } addEventListener(k, f) { this.on[k] = f; } send(d) { sent.push(JSON.parse(d)); } close() {} }
  const window = { addEventListener() {} };
  window.parent = window;
  const c = vm.createContext({ URLSearchParams, document, window, location: { hash: '#library', host: 'x', protocol: 'http:', origin: 'http://x' }, setTimeout: (f, ms, ...a) => { const t = setTimeout(f, ms, ...a); if (ms === 35000) t.unref(); return t; }, clearTimeout, requestAnimationFrame: (f) => frames.push(f), CSS: { escape: (s) => s } });
  vm.runInContext(`${JS}\n;globalThis.P = presence;`, c);
  c.P.start({ routes: { pages: ['library'], peeks: [], links: {} }, socket: Socket });
  return { P: c.P, sent, looked, layer: el(), other: el(), tell: (m) => ws.on.message({ data: JSON.stringify(m) }), run: () => { for (const f of frames.splice(0)) f(); } };
}

test('presence A39: in vm, send takes an element or a ready anchor and an art; drawCursors asks place, never the document', () => {
  const { P, sent, looked, layer, other, tell, run } = vmPage();
  const ready = { k: '#hero > h2', x: 0.5, y: 0.25 };
  assert.equal(P.send(ready), false, 'not live: not sent');
  tell({ t: 'welcome', presence: 1, you: { id: 'me', conn: 'm1' } });
  sent.length = 0;
  assert.equal(P.send(ready, { art: 'pricing@main' }), true);
  assert.deepEqual(sent.map((m) => m.t), ['here', 'move'], 'the art said first');
  assert.equal(sent[0].at.art, 'pricing@main');
  assert.deepEqual(plain(sent[1].a), ready);
  sent.length = 0;
  assert.equal(P.send({ ...ready, x: 0.6 }, { art: 'pricing@main' }), true);
  assert.deepEqual(sent.map((m) => m.t), ['move'], 'the same art: no second here');
  for (const bad of [{ k: '', x: 0, y: 0 }, { k: 'a', x: 2, y: 0 }, { k: 'a', x: NaN, y: 0 }, { k: 'é'.repeat(101), x: 0, y: 0 }, { t: 'here' }, 'x']) assert.equal(P.send(bad, { art: 'pricing@main' }), false, JSON.stringify(bad));
  assert.equal(sent.length, 1, 'nothing bad sent');
  const at = (art) => ({ ...NONE, page: 'library', art });
  tell({ t: 'people', people: [{ id: 'ann', name: 'Ann Lee', conns: [{ conn: 'a1', at: at('pricing@main'), visible: true }] }, { id: 'bo', name: 'Bo Park', conns: [{ conn: 'b1', at: at('pricing@wt/x'), visible: true }] }] });
  for (const [id, conn] of [['ann', 'a1'], ['bo', 'b1']]) tell({ t: 'move', id, conn, a: ready });
  const asked = [];
  let rect = { x: 100, y: 40, w: 200, h: 80 };
  P.drawCursors(layer, (k) => { asked.push(k); return rect; });
  assert.deepEqual(asked, ['#hero > h2'], 'place asked for Ann alone: Bo is on another version');
  assert.equal(layer.kids.length, 1);
  assert.equal(layer.kids[0].style.transform, 'translate(200px, 60px)');
  assert.match(layer.kids[0].innerHTML, />Ann</);
  // a move and a place that finds nothing are drawn in the next frame, with no second call
  tell({ t: 'move', id: 'ann', conn: 'a1', a: { ...ready, x: 1 } });
  run();
  assert.equal(layer.kids[0].style.transform, 'translate(300px, 60px)');
  assert.match(layer.kids[0].style.transition, /80ms/, 'eased to her new pointer');
  tell({ t: 'move', id: 'bo', conn: 'b1', a: ready });
  run();
  assert.match(layer.kids[0].style.transition, /80ms/, "another's move leaves her easing alone");
  rect = { ...rect, y: 50 };
  tell({ t: 'move', id: 'bo', conn: 'b1', a: ready });
  run();
  assert.deepEqual([layer.kids[0].style.transform, layer.kids[0].style.transition], ['translate(300px, 70px)', 'none'], 'only the page moved: at once');
  rect = null;
  tell({ t: 'move', id: 'ann', conn: 'a1', a: ready });
  run();
  assert.equal(layer.kids.length, 0, 'place says null: hidden');
  rect = { x: 0, y: 0, w: 10, h: 10 };
  tell({ t: 'move', id: 'ann', conn: 'a1', a: ready });
  run();
  assert.equal(layer.kids.length, 1);
  tell({ t: 'people', people: [] });
  run();
  assert.equal(layer.kids.length, 0, 'she left: gone, with no second call');
  assert.deepEqual(looked.filter((s) => s.includes('hero')), [], "an artifact's selector is never looked up in the dashboard");
  sent.length = 0;
  assert.equal(P.send(null), true);
  assert.deepEqual(sent.map((m) => [m.t, m.at ? m.at.art : m.a]), [['here', null], ['move', null]], 'a move without the art lets it go');
  // an element with no art, sent while one is kept: read on the page's own spot
  const el = { closest() { return this; }, getAttribute: () => 'goal:g', getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) };
  assert.equal(P.send(ready, { art: 'pricing@main' }), true);
  sent.length = 0;
  assert.equal(P.send({ el, clientX: 5, clientY: 5 }), true, 'an element after an art is sent');
  assert.deepEqual([sent[0].at.art, plain(sent[1].a)], [null, { k: 'goal:g', x: 0.5, y: 0.5 }]);
  // a layer out of the document is dropped at the next drawCursors, with nobody there
  layer.isConnected = false;
  P.drawCursors(other, () => ({ x: 0, y: 0, w: 10, h: 10 }));
  layer.isConnected = true;
  tell({ t: 'people', people: [{ id: 'ann', name: 'Ann Lee', conns: [{ conn: 'a1', at: at(null), visible: true }] }] });
  tell({ t: 'move', id: 'ann', conn: 'a1', a: ready });
  run();
  assert.deepEqual([layer.kids.length, other.kids.length], [0, 1], 'the layer that left is dropped');
});

test('presence A39: (b) in Chrome, page code sends from an element and draws in its own layer', { skip: canDrive ? false : SKIPPED, timeout: 180000 }, async (t) => {
  const { ids } = await fleet();
  const { ps, p } = await setup(t, '#board', [{ ...ANN, at: { page: 'board' } }], { width: 1440, height: 900 });
  await drawn(p);
  const sel = CARD(ids.ticket);
  await until(() => p.ev(`!!document.querySelector(${JSON.stringify(sel)})`), 'the card marked');
  assert.equal(await p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), r = e.getBoundingClientRect(); return presence.send({ el: e.firstElementChild, clientX: r.left + r.width * 0.75, clientY: r.top + r.height * 0.5 }); })()`), true);
  const m = await ps.ann.next((x) => x.t === 'move' && x.a, 5000);
  assert.equal(m.a.k, `ticket:${ids.ticket}`, "the element's nearest anchor");
  assert.ok(Math.abs(m.a.x - 0.75) < 0.01 && Math.abs(m.a.y - 0.5) < 0.01, JSON.stringify(m.a));
  // in the viewer (.no-shell), on an artifact: page code's layer and place; the page's own layer draws none
  ps.ann.say({ page: 'library', art: 'peek-mock@main' });
  await p.ev("void (location.hash = '#library?p=artifact/main/peek-mock')");
  await until(() => p.ev("!document.getElementById('artifact-view').hidden"), 'the viewer open');
  await p.ev("(() => { const q = document.querySelectorAll; window.__looked = []; document.querySelectorAll = function (s) { if (s.startsWith('[data-presence=\"')) window.__looked.push(s); return q.call(this, s); }; })()");
  await p.ev(`(() => { const l = document.createElement('div'); l.id = 'mine'; l.style.cssText = 'position: absolute; inset: 0; pointer-events: none'; document.getElementById('av-stage').append(l); window.__asked = []; presence.drawCursors(l, (k) => { window.__asked.push(k); return k === 'body > p' ? { x: 10, y: 20, w: 100, h: 40 } : null; }); })()`);
  await until(async () => { ps.ann.send({ t: 'move', a: { k: 'body > p', x: 0.5, y: 0.5 } }); return (await cursors(p, '#mine')).length === 1; }, 'drawn in the given layer', 8000);
  assert.deepEqual(await cursors(p, '#mine'), [{ name: 'Ann', x: 60, y: 40 }]);
  assert.deepEqual(await cursors(p), [], "none in the page's own layer");
  assert.deepEqual(await p.ev('window.__looked'), [], "the artifact's selector never looked up in the dashboard");
  assert.notEqual(await p.ev("getComputedStyle(document.querySelector('#mine [data-cursor] span')).backgroundColor"), 'rgba(0, 0, 0, 0)', 'styled inside .no-shell');
  const from = ps.ann.messages.length;
  const heard = () => moves(ps.ann, from).map((x) => x.a && x.a.x);
  const lens = (x) => p.ev(`presence.send({ k: 'body > p', x: ${x}, y: 0.2 }, { art: 'peek-mock@main' })`);
  assert.equal(await lens(0.1), true);
  await until(() => heard().includes(0.1), 'a ready anchor reaches the person on that artifact', 5000);
  // out to the viewer's bar: null; straight back into the frame, whose move can come while a reading of the bar is
  // due, and before the page hears of the frame: never a null after that move
  const over = (sel) => `document.querySelector('${sel}').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 300, clientY: 70 }))`;
  await p.ev(over('.av-bar'));
  await until(() => heard().at(-1) === null, "on the viewer's bar: null", 5000);
  await lens(0.2);
  await p.ev(`${over('.av-bar')}; presence.send({ k: 'body > p', x: 0.3, y: 0.2 }, { art: 'peek-mock@main' })`);
  await sleep(400);
  assert.equal(heard().at(-1), 0.3, 'a reading of the bar still due does not cancel the move');
  await p.ev(`presence.send({ k: 'body > p', x: 0.4, y: 0.2 }, { art: 'peek-mock@main' }); ${over('#av-stage iframe')}`);
  await sleep(400);
  assert.equal(heard().at(-1), 0.4, 'the move before the page hears of the frame stands');
});

// Each record drawn, read without the block's own rule: the pages' record cards and rows by their classes, with
// the id each must carry; `missing` the ones whose data-presence doesn't hold it.
const PAGES = {
  overview: { '#ov-secs a.ov-goal': 'e.dataset.goal', '#ov-secs a.rowline': "decodeURIComponent(e.getAttribute('href').split('/')[1])" },
  goals: { '.card.goal': "decodeURIComponent(e.dataset.open.split('/')[1])" },
  board: { '.tcard[data-ticket]': 'e.dataset.ticket', '.plcard': 'e.dataset.planner', '.chcard': 'e.dataset.chore' },
  progress: { '.row[data-open]': "decodeURIComponent(e.dataset.open.split('/')[1])" },
  'progress?pt=changelog': { '.cl-row[data-kind="ticket"]': 'e.dataset.key.slice(2)' },
  library: { '.lib-card': "(e.dataset.subject || '').split(':')[1] || e.dataset.libId" },
};
// every record in `root`, by its own id: itself, or a row or card around it that is the same record's. links: every
// record link too (a peek); without it the cards and rows alone
const own = (root, links) => `(() => {
  const root = document.querySelector(${JSON.stringify(root)}), kinds = Object.keys(SHELL_ROUTES.links);
  const name = (e) => {
    if (e.dataset.subject) return e.dataset.subject;
    const h = (e.dataset.open || e.getAttribute('href') || '').replace(/^#/, ''), kind = h.split(/[/?]/)[0];
    if (!h) return e.dataset.libId ? 'lib:' + e.dataset.libId : null;
    if (!kinds.includes(kind) || !/[/?]/.test(h)) return null;
    const id = kind === 'file' ? new URLSearchParams(h.slice(5)).get('path') : decodeURIComponent(h.slice(kind.length + 1).split('?')[0]);
    return (kind === 'q' ? 'question' : kind) + ':' + id;
  };
  const recs = [...root.querySelectorAll('[data-subject], [data-open], [data-lib-id]${links ? ', a[href^="#"]' : ''}')].filter(name);
  const has = (e, v) => { for (let o = e; o && o !== root; o = o.parentElement) { const p = o.getAttribute('data-presence'); if (p !== null && (p.replace(/~\\d+$/, '') === v || p.startsWith('h:'))) return true; } return false; };
  const all = [...root.querySelectorAll('[data-presence]')].map((e) => e.getAttribute('data-presence'));
  return { n: recs.length, missing: recs.filter((e) => !has(e, name(e))).map((e) => name(e) + ' ' + e.outerHTML.slice(0, 120)), twice: all.filter((v, i) => all.indexOf(v) !== i) };
})()`;
const tally = (page, sel, id) => `(() => { const all = [...document.querySelectorAll(${JSON.stringify(`section[data-page="${page.split('?')[0]}"]`)} + ' ' + ${JSON.stringify(sel)})]; return { n: all.length, missing: all.filter((e) => !(e.getAttribute('data-presence') || '').includes(':' + (${id}))).map((e) => e.outerHTML.slice(0, 160)) }; })()`;

test('presence A44: every record card and row on the pages carries data-presence with its id, through redraws', { skip: canDrive ? false : SKIPPED, timeout: 300000 }, async (t) => {
  const { p } = await setup(t, '#overview', [], { width: 1440, height: 900 });
  await drawn(p);
  const check = async (pg, when = '') => {
    for (const [sel, id] of Object.entries(PAGES[pg])) {
      await until(async () => (await p.ev(tally(pg, sel, id))).n > 0, `${pg}${when}: ${sel} drawn`);
      const { n, missing } = await p.ev(tally(pg, sel, id));
      t.diagnostic(`${pg}${when}: ${n} ${sel}`);
      assert.deepEqual(missing, [], `${pg}${when}: every ${sel} marked`);
    }
  };
  for (const pg of Object.keys(PAGES)) {
    await p.ev(`void (location.hash = ${JSON.stringify(`#${pg}`)})`);
    // the fixture has no chore at work: one as the kit serves it, kept through the page's own reads
    if (pg === 'board') await p.ev("(() => { const mv = { subject: 'chore:tidy-up', title: 'Tidy up', chore: { branch: 'chore-tidy-up', ahead: 1, pr: null, for: [] } }; const draw = drawFilterPage; DATA.next_moves = [...(DATA.next_moves || []), mv]; draw('board'); })()");
    await check(pg);
    const r = await p.ev(own(`section[data-page="${pg.split('?')[0]}"]`, false));
    assert.deepEqual(r.missing, [], `${pg}: every record drawn there, by its own id`);
  }
  // Progress redrawn by its filter, and Overview by the hello
  const tag = (sel) => p.ev(`document.querySelectorAll(${JSON.stringify(sel)}).forEach((e) => { e.__old = true; })`);
  const fresh = (sel) => until(() => p.ev(`(() => { const a = [...document.querySelectorAll(${JSON.stringify(sel)})]; return a.length > 0 && a.every((e) => !e.__old); })()`), `${sel} redrawn`);
  await tag('section[data-page="progress"] .row[data-open]');
  await p.ev("void (location.hash = '#progress?show=all')");
  await fresh('section[data-page="progress"] .row[data-open]');
  await check('progress', ' after a filter');
  await p.ev("void (location.hash = '#overview')");
  await tag('#ov-secs a.ov-goal');
  await p.ev("(() => { HELLO.name = 'x'; HELLO.pulse = { ...HELLO.pulse, state: 'working', last_activity: new Date(Date.now() - 7 * 60000).toISOString(), activity: [] }; renderOverview(); })()");
  await fresh('#ov-secs a.ov-goal');
  await check('overview', ' after a hello');
});

test('presence A45: every record in a peek body carries data-presence', { skip: canDrive ? false : SKIPPED, timeout: 300000 }, async (t) => {
  const { ids } = await fleet();
  const { p } = await setup(t, '#board', [], { width: 1440, height: 900 });
  await drawn(p);
  let all = 0;
  for (const [key, [kind, hash]] of Object.entries(peekHashes(ids))) {
    await p.ev(`void (location.hash = ${JSON.stringify(hash)})`);
    await until(() => p.ev(`DRAWER.id === ${JSON.stringify(decodeURIComponent(hash.replace(/^#file\?path=|^#[a-z]+\//, '')))} && ${peekDrawn(kind)}`), `${key}: its peek drawn`);
    const r = await p.ev(own('#drawer-body', true));
    all += r.n;
    assert.deepEqual(r.missing, [], `${key}: every record marked`);
    assert.deepEqual(r.twice, [], `${key}: no mark twice`);
  }
  t.diagnostic(`${all} records in the peeks`);
  assert.ok(all > 50, `records counted: ${all}`);
});
