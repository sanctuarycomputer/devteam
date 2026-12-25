// Who else is here (kit-635, dashboard-shell@6): a framed dashboard's visibility, and the marks the
// cursors tickets will use. The shell block's presence client counts a framed page as shown only once
// it has heard hub-visible true from its parent, at the origin of a hub-base it accepted (dashboard-shell
// @3's guards: from the parent, an origin not the page's and not 'null', a base an http(s) URL of at most
// 2,048 characters with no user or password); a viewer tab counts as shown by its own visibility alone.
// The pages run in headless Chrome behind a front of the test's own, as test/presence-pages.test.mjs's:
// every request goes to the real dashboard, the /presence upgrade to the contract's fake relay
// (test/lib/presence-fake.mjs). The front strips frame-ancestors (the dashboard lets only itself and its
// configured hub frame it) and serves a test hub page, /hub-test.html, from more listeners on 127.0.0.1
// at other ports: other origins of the same site, so Chrome keeps the frame in the top page's process,
// where init scripts and evIn reach it (a cross-site frame, localhost under 127.0.0.1, gets none). The
// hub page frames the dashboard and posts to it; a sibling frame posts too. What the frame says is read
// from the fake's side, in a fake person's people, so a frame on another origin needs no script of ours.
// A36a-f are the guards, A38 the data-presence marks.
//
// Ports: +18 the fleet's hub, +19..43 its instance base (the dashboard is pinned on a free port, the
// hub's list scans the base). Every test file claims a block of its own (lib/ports.mjs), so no other
// file's offsets can collide; +18/19 are also used by no other test file (presence-faces.test.mjs takes
// +14/15, the popover file +16/17). The test hub's own listeners take free ports (port 0).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence, startPresenceFake } from './lib/presence-fake.mjs';
import { dashboardOnFreePort, PORTS, threadsFixture } from './lib/kit.mjs';
import { landArtifact, VIEWER_MOCK } from './lib/dashboard-page.mjs';

const HUB = PORTS + 18;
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
async function untilEq(read, want, what, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { last = await read(); } catch (e) { last = `unreadable: ${e.message}`; }
    if (JSON.stringify(last) === JSON.stringify(want)) return last;
    if (Date.now() > end) assert.deepEqual(last, want, what);
    await sleep(50);
  }
}

// ---- one fleet, its dashboard and the dashboard's hub, on a HOME of the test's own ----
let fixture = null;
function fleet() {
  fixture ??= (async () => {
    const F = threadsFixture('presence-faces-frame');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'presence-faces-frame-home-'));
    const env = { ...F.env({}), HOME: home, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(HUB + 1), DEVTEAM_HUB_RETRY_MS: '500' };
    for (const k of ['DEVTEAM_SUPERVISOR', 'DEVTEAM_PUBLIC_URL', 'TMUX', 'TMUX_PANE']) delete env[k];
    const { dash, port } = await dashboardOnFreePort(F.old, env);
    await until(async () => (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).ok, 'the hub listening', 60000);
    const slug = 'faces-frame';
    landArtifact(F, slug, VIEWER_MOCK);
    return { F, dash, port, home, slug };
  })();
  return fixture;
}
// the fleet starts before the first test and under its own bound, as presence-pages gives its first
// test 240 s: a dashboard's start (up to 2 min) and the hub's (up to 60 s) on a loaded runner
before(() => (canDrive ? fleet() : null), { timeout: 240000 });
const fronts = new Set();
let chromeP = null;
const browser = () => (chromeP ??= openChrome());
after(async () => {
  for (const f of fronts) f.close();
  if (chromeP) await (await chromeP).close();
  if (!fixture) return;
  const { F, dash, home } = await fixture;
  await dash.stop();
  F.done();
  fs.rmSync(home, { recursive: true, force: true });
});

// ---- the front ----
// Every request and upgrade to `target`, /presence piped to the fake on `fakePort`. Its answers lose
// frame-ancestors from their content-security-policy, and x-frame-options (strip). pages: paths it
// serves itself (a body, or { headers, body }). hold: the next GET / is written but for its last 16
// bytes, `</body>\n</html>\n`, kept until release() (heldTail: what they were). also(n): n more
// listeners on 127.0.0.1, free ports, serving the same.
// kit-1764: the app's page ends in the same tags with no newlines, 14 bytes; 16 would cut its last script's end tag
const TAIL = '</body></html>';
async function front(target, fakePort) {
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
  const servers = [];
  const f = { pages: {}, hold: false, held: null, heldTail: null };
  const strip = (h) => {
    const out = { ...h };
    delete out['x-frame-options'];
    if (out['content-security-policy']) out['content-security-policy'] = String(out['content-security-policy']).split(';').map((x) => x.trim()).filter((x) => x && !/^frame-ancestors\b/i.test(x)).join('; ');
    return out;
  };
  const serve = (req, res) => {
    const at = req.url.split('?')[0];
    if (Object.hasOwn(f.pages, at)) {
      const pg = typeof f.pages[at] === 'string' ? { body: f.pages[at] } : f.pages[at];
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(pg.headers ?? {}) });
      return res.end(pg.body);
    }
    const headers = {};
    for (const [k, v] of headersFor(req.rawHeaders, target)) headers[k] = v;
    const held = f.hold && req.method === 'GET' && at === '/';
    if (held) f.hold = false;
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers }, (r) => {
      if (!held) { res.writeHead(r.statusCode, strip(r.headers)); return r.pipe(res); }
      const parts = [];
      r.on('data', (d) => parts.push(d));
      r.on('end', () => {
        const body = Buffer.concat(parts);
        const cut = body.length - Buffer.byteLength(TAIL);
        f.heldTail = body.subarray(cut).toString('utf8');
        res.writeHead(r.statusCode, strip(r.headers));
        res.write(body.subarray(0, cut));
        f.held = () => { f.held = null; res.end(body.subarray(cut)); };
      });
    });
    up.on('error', () => { try { res.writeHead(502); res.end(); } catch {} });
    req.pipe(up);
  };
  const upgrade = (req, socket, head) => {
    socket.on('error', () => {});
    const port = req.url.split('?')[0] === '/presence' ? fakePort : target;
    const lines = [`${req.method} ${req.url} HTTP/1.1`, ...headersFor(req.rawHeaders, port).map(([k, v]) => `${k}: ${v}`), '', ''];
    const up = net.connect({ host: '127.0.0.1', port }, () => { up.write(lines.join('\r\n')); if (head.length) up.write(head); up.pipe(socket); socket.pipe(up); });
    up.on('error', () => socket.destroy());
    socket.on('close', () => up.destroy());
  };
  const listen = async () => {
    const s = http.createServer(serve);
    s.on('connection', (c) => { sockets.add(c); c.on('close', () => sockets.delete(c)); });
    s.on('upgrade', upgrade);
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    servers.push(s);
    return s.address().port;
  };
  f.port = await listen();
  f.also = async (n) => { const out = []; for (let i = 0; i < n; i++) out.push(await listen()); return out; };
  f.release = () => f.held?.();
  f.close = () => { f.release(); for (const s of sockets) s.destroy(); for (const s of servers) s.close(); };
  fronts.add(f);
  return f;
}

// The test hub: __open(src, sandbox) frames src (in place of the last frame; with sandbox, the iframe's sandbox
// attribute); __post(m) posts m to it; __frame2(m) adds a sibling frame, on the hub's origin, that posts m to
// the dashboard frame once (__sib counts them).
const HUB_SCRIPT = `<script>
window.__open = (src, sandbox) => { document.getElementById('f')?.remove(); const f = document.createElement('iframe'); f.id = 'f'; if (sandbox) f.setAttribute('sandbox', sandbox); f.src = src; f.style.cssText = 'width:1000px;height:700px;border:0'; document.body.append(f); };
window.__post = (m) => document.getElementById('f').contentWindow.postMessage(m, '*');
window.__sib = 0;
window.__frame2 = (m) => { const s = document.createElement('iframe'); s.src = '/hub-sib.html#' + encodeURIComponent(JSON.stringify(m)); document.body.append(s); };
</script>`;
const HUB_TEST = `<!doctype html><meta charset="utf-8"><title>hub test</title><body>${HUB_SCRIPT}</body>`;
const HUB_SIB = "<!doctype html><meta charset=\"utf-8\"><script>parent.document.getElementById('f').contentWindow.postMessage(JSON.parse(decodeURIComponent(location.hash.slice(1))), '*'); parent.__sib += 1;</script>";
const PAGES = {
  '/hub-test.html': HUB_TEST,
  '/hub-sib.html': HUB_SIB,
  // a hub page whose origin is 'null'
  '/hub-null.html': { headers: { 'content-security-policy': 'sandbox allow-scripts' }, body: HUB_TEST },
};

// ---- a page, and the people beside it ----
// the hidden wait shortened only once the test sets window.__short in the frame: a framed page is hidden
// from load until the hub posts, and a 300 ms wait started then races the posts (A36c, kit-635 task 3)
const SHORT_HIDE = '(() => { const st = window.setTimeout; window.setTimeout = function (f, ms, ...a) { return st.call(this, f, ms === 60000 && window.__short ? 300 : ms, ...a); }; })();';
async function page(chrome, url, { width = 1200, height = 800, shortHide = false } = {}) {
  const p = await chrome.newPage();
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (shortHide) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SHORT_HIDE });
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
const peopleOf = (c) => [...c.messages].reverse().find((m) => m.t === 'people')?.people ?? [];
// what a connection of the page last said of its visibility, as Ann was told (undefined: not in her people)
const visibleOf = (ann, conn) => peopleOf(ann).find((x) => x.id === 'owner')?.conns.find((x) => x.conn === conn)?.visible;

// A fake, a front with the test hub's pages and one more listener (hubPort: the hub's origin), and Ann.
async function setup(t) {
  const { port, slug } = await fleet();
  const fake = await startPresenceFake();
  t.after(() => fake.close());
  const fr = await front(port, fake.port);
  Object.assign(fr.pages, PAGES);
  const [hubPort] = await fr.also(1);
  const ann = await person(fake, { id: 'ann', name: 'Ann Lee', at: { page: 'overview' } });
  t.after(() => ann.close());
  return { fake, fr, hubPort, ann, slug, dash: `http://127.0.0.1:${fr.port}` };
}
// a fresh frame of src in the hub page p: its connection, once it has said here
async function framed(p, fake, src, sandbox = null) {
  const known = new Set(fake.stats().map((s) => s.conn));
  await p.ev(`window.__open(${JSON.stringify(src)}, ${JSON.stringify(sandbox)})`);
  const s = await until(() => fake.stats().find((x) => x.id === 'owner' && x.here && !known.has(x.conn)), `the frame of ${src} here on the fake`, 15000);
  return s.conn;
}
const hubBase = (base) => ({ devteam: 'hub-base', base });
const SHOWN = { devteam: 'hub-visible', visible: true };
const HIDDEN = { devteam: 'hub-visible', visible: false };
const post = (p, m) => p.ev(`window.__post(${JSON.stringify(m)})`);
// a post that must change nothing: the frame still hidden 1.5 s on (people come at most every 250 ms)
async function staysHidden(ann, conn, what) {
  await sleep(1500);
  assert.equal(visibleOf(ann, conn), false, what);
}

// ---- A36: a framed dashboard ----

test('presence A36a: a framed page says visible false until hub-base then hub-visible true from its parent', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, ann, hubPort, dash } = await setup(t);
  const p = await page(await browser(), `http://127.0.0.1:${hubPort}/hub-test.html`);
  t.after(() => shut(p));
  await until(() => p.ev("typeof window.__open === 'function'"), 'the test hub page', 15000);
  const conn = await framed(p, fake, `${dash}/#board`);
  await untilEq(() => visibleOf(ann, conn), false, 'before any post: visible false', 5000);
  await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
  await post(p, SHOWN);
  await untilEq(() => visibleOf(ann, conn), true, 'after hub-base and hub-visible true: visible true', 5000);
});

test('presence A36b: hub-visible true from a sibling frame, or from the parent before any hub-base, changes nothing', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, ann, hubPort, dash } = await setup(t);
  const p = await page(await browser(), `http://127.0.0.1:${hubPort}/hub-test.html`);
  t.after(() => shut(p));
  await until(() => p.ev("typeof window.__open === 'function'"), 'the test hub page', 15000);
  // a good hub-base from the parent, then true from a sibling on the same (kept) origin: not the parent
  const one = await framed(p, fake, `${dash}/#board`);
  await untilEq(() => visibleOf(ann, one), false, 'before any post: visible false', 5000);
  await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
  await sleep(300);
  await p.ev(`window.__frame2(${JSON.stringify(SHOWN)})`);
  await until(() => p.ev('window.__sib >= 1'), 'the sibling posted', 10000);
  await staysHidden(ann, one, 'hub-visible true from a sibling frame: still visible false');
  // a fresh frame: true from the parent before any hub-base
  const two = await framed(p, fake, `${dash}/#board`);
  await untilEq(() => visibleOf(ann, two), false, 'the fresh frame: visible false', 5000);
  await post(p, SHOWN);
  await staysHidden(ann, two, 'hub-visible true before any hub-base: still visible false');
  // and the frame was listening: the same, after a good hub-base, counts
  await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
  await post(p, SHOWN);
  await untilEq(() => visibleOf(ann, two), true, 'after a good hub-base, hub-visible true counts', 5000);
});

test('presence A36c: 60 s (shortened) after hub-visible false the socket closes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, ann, hubPort, dash } = await setup(t);
  const p = await page(await browser(), `http://127.0.0.1:${hubPort}/hub-test.html`, { shortHide: true });
  t.after(() => shut(p));
  await until(() => p.ev("typeof window.__open === 'function'"), 'the test hub page', 15000);
  const conn = await framed(p, fake, `${dash}/#board`);
  await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
  await post(p, SHOWN);
  await untilEq(() => visibleOf(ann, conn), true, 'shown: visible true', 5000);
  await p.evIn(dash, 'window.__short = true');
  await post(p, HIDDEN);
  await until(() => !fake.stats().some((s) => s.conn === conn), 'the connection closed after the (shortened) hidden wait', 3000);
});

test('presence A36d: hub-base and hub-visible posted before the frame has loaded still count, at once', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, fr, ann, hubPort, dash } = await setup(t);
  const p = await page(await browser(), `http://127.0.0.1:${hubPort}/hub-test.html`);
  t.after(() => shut(p));
  await until(() => p.ev("typeof window.__open === 'function'"), 'the test hub page', 15000);
  fr.hold = true;
  const conn = await framed(p, fake, `${dash}/#board`);
  assert.equal(fr.heldTail, TAIL, 'the held bytes are the page\'s last 14, its closing tags');
  assert.equal(await p.evIn(dash, 'document.readyState'), 'loading', 'the frame still loading (its script ran, load not fired)');
  await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
  await post(p, SHOWN);
  await untilEq(() => visibleOf(ann, conn), true, 'visible true while the frame is still held', 5000);
  assert.ok(fr.held, 'the tail was still held');
  fr.release();
});

test('presence A36e: no bad hub-base is trusted: from the page\'s own origin, from a null origin, a javascript:, data:, user:password, too long or non-string base', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const { fake, ann, hubPort, dash } = await setup(t);
  const chrome = await browser();
  // a parent page at `hub`, a fresh frame, the hub-base then hub-visible true from that parent: still hidden
  const tryBase = async (hub, base, what, control, sandbox = null) => {
    const p = await page(chrome, hub);
    try {
      await until(() => p.ev("typeof window.__open === 'function'"), `${what}: the test hub page`, 15000);
      const conn = await framed(p, fake, `${dash}/#board`, sandbox);
      await untilEq(() => visibleOf(ann, conn), false, `${what}: visible false before any post`, 5000);
      await post(p, hubBase(base));
      await post(p, SHOWN);
      await staysHidden(ann, conn, `${what}: hub-visible after it changes nothing`);
      // the frame was listening: a good hub-base from the same parent counts
      if (control) {
        await post(p, hubBase(`http://127.0.0.1:${hubPort}/`));
        await post(p, SHOWN);
        await untilEq(() => visibleOf(ann, conn), true, `${what}: a good hub-base after it counts`, 5000);
      }
    } finally { await shut(p); }
  };
  // the dashboard stops itself under a parent of its own origin (frameElement, index.html's first script), so
  // that parent frames it sandboxed: its document's origin is opaque, location.origin still the dashboard's
  await tryBase(`${dash}/hub-test.html`, `${dash}/`, "a hub page on the dashboard's own origin (a sandboxed frame)", false, 'allow-scripts');
  await tryBase(`http://127.0.0.1:${hubPort}/hub-null.html`, `http://127.0.0.1:${hubPort}/`, "a hub page whose origin is 'null'", false);
  const hub = `http://127.0.0.1:${hubPort}/hub-test.html`;
  await tryBase(hub, 'javascript:alert(1)', 'base javascript:alert(1)', true);
  await tryBase(hub, 'data:,x', 'base data:,x', true);
  await tryBase(hub, 'http://u:p@h/', 'base http://u:p@h/', true);
  const long = `http://h/${'a'.repeat(2040)}`;
  assert.equal(long.length, 2049);
  await tryBase(hub, long, 'a base of 2,049 characters', true);
  await tryBase(hub, ['http://h/'], "base ['http://h/'], not a string", true);
});

test('presence A36f: a viewer tab framed by a page that never posts says visible true', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, ann, hubPort, dash, slug } = await setup(t);
  const p = await page(await browser(), `http://127.0.0.1:${hubPort}/hub-test.html`);
  t.after(() => shut(p));
  await until(() => p.ev("typeof window.__open === 'function'"), 'the test hub page', 15000);
  const conn = await framed(p, fake, `${dash}/view/artifact/${slug}`);
  await untilEq(() => visibleOf(ann, conn), true, 'a framed viewer: visible true', 5000);
});

// ---- A38: the marks ----

test('presence A38: main.page, each section[data-page], #drawer-body and a viewer\'s #av-stage carry data-presence', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, async (t) => {
  const { fake, dash, slug } = await setup(t);
  const chrome = await browser();
  const p = await page(chrome, `${dash}/#board`);
  t.after(() => shut(p));
  await until(() => fake.stats().some((s) => s.id === 'owner' && s.here), 'the page here on the fake', 15000);
  await until(() => p.ev("!!document.querySelector('main.page[data-presence=\"page\"]')"), 'main.page marked page', 5000);
  const sections = await p.ev("[...document.querySelectorAll('section[data-page]')].map((s) => [s.dataset.page, s.dataset.presence ?? null])");
  assert.ok(sections.length > 3, `the page has its sections: ${sections.length}`);
  for (const [id, mark] of sections) assert.equal(mark, id, `section ${id} marked ${id}`);
  assert.equal(await p.ev("document.getElementById('drawer-body').dataset.presence ?? null"), 'peek', '#drawer-body marked peek');
  const v = await page(chrome, `${dash}/view/artifact/${slug}`);
  t.after(() => shut(v));
  await until(() => v.ev("!!document.getElementById('av-stage')"), 'the viewer drawn', 15000);
  await until(() => v.ev("document.getElementById('av-stage').dataset.presence === 'viewer'"), '#av-stage marked viewer', 5000);
});
