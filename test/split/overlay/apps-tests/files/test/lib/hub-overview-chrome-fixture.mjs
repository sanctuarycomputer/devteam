// What the hub Overview's Chrome test files share (kit-226 split test/hub-overview.test.mjs): a fixture hub, Chrome on it, the page reads.
//
// Ported to the apps (kit-1450): the fixture hub's / serves the built hub (apps/hub's export, its index.html at /, its
// other files as the hub-overview copy's serveBuild does, kit-1021's) in place of hub.html, which the tree doesn't have.
// Nothing else changes.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { freePort, kit, until } from './kit.mjs';
import { openChrome } from './chrome.mjs';
import { defer, hubHtml } from './hub-overview-fixture.mjs';
export const STAND_IN = `<!doctype html><meta charset="utf-8"><title>stand-in</title><script>
const say = () => fetch('/hash?h=' + encodeURIComponent(location.hash));
say(); addEventListener('hashchange', say);
addEventListener('message', async (ev) => {
  const m = ev.data;
  if (!m || m.devteam !== 'hub-fleet' || ev.source !== parent) return;
  const r = await (await fetch('/asked?mode=' + encodeURIComponent(m.mode) + '&all=' + (m.all === true) + '&nonce=' + encodeURIComponent(m.nonce))).json();
  if (r.answer) parent.postMessage({ devteam: 'hub-fleet-done', nonce: m.nonce, ...r.answer }, ev.origin);
});
</script>`;
// The built hub's files, as the gateway's asset hook serves the export (kit-1021): a regular file under dir, no '..'
// or NUL, by a type from its extension; else false, and the caller answers.
const HUB_APP = path.join(kit, 'apps', 'hub');
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(fs.readFileSync(file));
  return true;
}
export async function listenOn(t, srv, port = 0, host = '127.0.0.1') {
  await new Promise((r) => srv.listen(port, host, r));
  defer(t, () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
// auth: the gateway's /auth/* answers on a box, (F, pathname) => [status, body] (Your sign-in and People)
export async function fixtureHub(t, { ports = [], box = null, kit: hubKit = 'v0.57.0', image, auth = null } = {}) {
  const F = { posts: [], list: [], asks: new Map(), hashes: new Map(), fail: new Map(), delay: new Map() };
  F.setList = (list) => { F.list = list; };
  for (const port of ports) {
    F.asks.set(port, []);
    F.hashes.set(port, []);
    const seen = new Set();
    await listenOn(t, http.createServer(async (q, s) => {
      const u = new URL(q.url, 'http://x');
      if (u.pathname === '/hash') { F.hashes.get(port).push(u.searchParams.get('h')); return s.end('{}'); }
      if (u.pathname === '/asked') {
        const nonce = u.searchParams.get('nonce');
        if (seen.has(nonce)) return s.end('{"answer":null}');
        seen.add(nonce);
        await new Promise((r) => setTimeout(r, F.delay.get(port) ?? 0));
        F.asks.get(port).push({ mode: u.searchParams.get('mode'), all: u.searchParams.get('all') === 'true' });
        const err = F.fail.get(port);
        return s.end(JSON.stringify({ answer: err ? { ok: false, error: err } : { ok: true } }));
      }
      s.writeHead(200, { 'content-type': 'text/html' });
      s.end(STAND_IN);
    }), port);
  }
  const hubPort = await listenOn(t, http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') return serveBuild(s, HUB_APP, '/index.html') || (s.writeHead(404), s.end());
    if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: hubKit, ...(image ? { image: true } : {}), instances: F.list })); }
    // what a page posts to /auth/* is kept in F.posts ({ path, body }), and the answer is auth's
    if (u.pathname.startsWith('/auth/') && auth) {
      let raw = '';
      q.on('data', (c) => { raw += c; });
      q.on('end', () => {
        let got = null;
        try { got = raw ? JSON.parse(raw) : null; } catch {}
        if (q.method === 'POST') F.posts.push({ path: u.pathname, body: got });
        const [code, body] = auth(F, u.pathname, got);
        s.writeHead(code, { 'content-type': 'application/json' });
        s.end(JSON.stringify(body));
      });
      return;
    }
    if (u.pathname === '/box.json' && box) { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify(box(F))); }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    s.writeHead(404, { 'content-type': 'application/json' });
    s.end('{}');
  }));
  F.port = hubPort;
  F.url = (at = '/') => `http://127.0.0.1:${hubPort}${at}`;
  return F;
}
export async function freePorts(n) { const out = []; while (out.length < n) { const p = await freePort(); if (!out.includes(p)) out.push(p); } return out; }
// Chrome on the fixture's hub, at a size
export async function hubPage(t, url, { width = 1440, height = 900 } = {}) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  return p;
}
// in the page: a project's card, its tab
export const cardOf = (name) => `[...document.querySelectorAll('.ov-card')].find((c) => c.querySelector('.ov-name')?.textContent === ${JSON.stringify(name)})`;
export const tabOf = (name) => `[...document.querySelectorAll('#tabs [role=tab]')].find((x) => x.textContent.startsWith(${JSON.stringify(name)}))`;

// in the page: the button with that data-k, and the switch around it
export const kBtn = (k) => `[...document.querySelectorAll('#ov-body [data-k]')].find((b) => b.dataset.k === ${JSON.stringify(k)})`;
export const focusK = (p, k) => p.ev(`${kBtn(k)}.focus()`);
export const textK = (k) => `(${kBtn(k)}?.textContent ?? null)`;
