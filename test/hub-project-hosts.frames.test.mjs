// hub-project-hosts' frame tests (kit-1211): each project framed at its own host (C1.1) and a laptop's moved port (C3.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { kit, until } from './lib/kit.mjs';
import { openChrome } from './lib/chrome.mjs';
import { defer, hello, STAND_IN, listenOn, box2, freePorts, CHROME, cardOf, hasTerminal, shown, open, menuOf } from './lib/kit-1211-hub-project-hosts.mjs';
import { cliRead } from './lib/cli-source.mjs';

const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'hub', 'index.html'), 'utf8');
// The built hub's other files, as the gateway's asset hook serves the export (kit-1021): a regular
// file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(cliRead(fs.readFileSync, fs, file));
  return true;
}
// box(F): box.json's body, or null for none (404). csp: send frame-src naming F.allowed (read at each
// load) and the terminal. hold: ms every hub load after the first waits before it is answered, so the
// page that asked for it stays up meanwhile (as a slow reload leaves it). F.loads counts the hub's loads.
async function fixture(t, { box = null, csp = false, standIns = [], hold = 0 } = {}) {
  const F = { list: [], loads: 0, seen: [], asks: [], allowed: [] };
  const nonces = new Set();
  const serve = (q, s) => {
    const u = new URL(q.url, 'http://x');
    if (q.headers.host === `hub.localhost:${F.port}`) {
      if (u.pathname === '/') {
        F.loads++;
        const answer = () => {
          s.writeHead(200, { 'content-type': 'text/html', ...(csp ? { 'content-security-policy': `frame-src ${[...F.allowed, `http://term.localhost:${F.port}`].join(' ')}` } : {}) });
          s.end(hubHtml());
        };
        return void (hold && F.loads > 1 ? setTimeout(answer, hold) : answer());
      }
      if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.57.0', instances: F.list })); }
      const b = u.pathname === '/box.json' && box ? box(F) : null;
      if (b) { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify(b)); }
      if (q.method === 'GET' && serveBuild(s, path.join(kit, 'apps', 'hub'), u.pathname)) return;
      s.writeHead(404, { 'content-type': 'application/json' });
      return s.end('{}');
    }
    if (u.pathname === '/seen') { F.seen.push({ host: u.searchParams.get('host'), hash: u.searchParams.get('hash') }); return s.end('{}'); }
    if (u.pathname === '/asked') {
      const nonce = u.searchParams.get('nonce');
      if (nonces.has(nonce)) return s.end('{"answer":null}');
      nonces.add(nonce);
      F.asks.push({ host: q.headers.host, mode: u.searchParams.get('mode') });
      return s.end('{"answer":{"ok":true}}');
    }
    s.writeHead(200, { 'content-type': 'text/html' });
    s.end(STAND_IN);
  };
  F.port = await listenOn(t, http.createServer(serve));
  for (const port of standIns) await listenOn(t, http.createServer(serve), port);
  F.at = (label) => `http://${label}.localhost:${F.port}/`;
  F.hub = (hash = '#overview') => `http://hub.localhost:${F.port}/${hash}`;
  F.seenFrom = (host) => F.seen.filter((x) => x.host === host).length;
  return F;
}
// Chrome on the hub at hub.localhost: a page that can't load it fails the test (CI's chrome jobs can)
async function hubPage(t, url) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  await p.until('the hub, loaded from hub.localhost', `document.title === 'devteam' && typeof select === 'function'`);
  return p;
}

test('box: 2: each project framed at its own host, Open in a new tab opens it, and nothing rendered names a port (C1.1, C1.2, C1.3)', CHROME, async (t) => {
  const F = await fixture(t, { box: (F_) => box2(F_), csp: true });
  const [PA, PB] = await freePorts(2, [F.port]);
  F.allowed = [F.at('alpha'), F.at('beta-app')].map((u) => u.replace(/\/$/, ''));
  F.list = [hello('alpha', PA), hello('beta-app', PB)];
  const p = await hubPage(t, F.hub());
  await p.until('two cards', `document.querySelectorAll('.ov-card').length === 2`);
  assert.equal(await p.ev(hasTerminal), true, 'box: 2 is a box: the Terminal tab');
  for (const name of ['alpha', 'beta-app']) {
    await p.ev(open(`/srv/${name}`));
    await p.until(`${name}'s frame`, `${shown} !== null`);
    assert.equal(await p.ev(shown), F.at(name), `${name} at its host`);
    await until(() => F.seenFrom(`${name}.localhost:${F.port}`) > 0, `${name}'s stand-in loaded from its host`);
  }
  // C1.2: the card's ⋯, Open in a new tab
  await p.ev(`window.opened = []; window.open = (...a) => { window.opened.push(a); return null; }`);
  await p.ev(open('\u0000overview'));
  await p.until('the cards again', `!document.getElementById('overview').hidden && ${cardOf('alpha')} !== undefined`);
  const m = await p.ev(menuOf('alpha'));
  assert.deepEqual(m.rows, [['root', '/srv/alpha'], ['host', `alpha.localhost:${F.port}`]], 'the host in place of the port');
  assert.deepEqual(m.buttons, ['Open its dashboard', 'Open in a new tab']);
  await p.ev(`[...document.querySelectorAll('.menu-pop button')].find((b) => b.textContent === 'Open in a new tab').click()`);
  assert.deepEqual(await p.ev('window.opened'), [[F.at('alpha'), '_blank', 'noopener']]);
  // C1.3: both frames made, the menu open, and no port in any text or address the hub renders
  await p.ev(menuOf('alpha'));
  const said = await p.ev(`(() => { const b = document.body.cloneNode(true); b.querySelectorAll('script, style').forEach((e) => e.remove()); const attrs = [...document.querySelectorAll('*')].flatMap((e) => ['href', 'src', 'title', 'aria-label'].map((a) => e.getAttribute(a)).filter((v) => v !== null)); return [document.body.innerText, b.textContent, ...attrs]; })()`);
  assert.equal(await p.ev(`document.querySelectorAll('#frames iframe').length`), 2, 'both frames are there');
  for (const port of [PA, PB]) {
    const hit = said.find((s) => new RegExp(`\\b${port}\\b`).test(s));
    assert.equal(hit, undefined, `port ${port} rendered: ${hit?.slice(0, 200)}`);
  }
});

test('a laptop (no box.json): 127.0.0.1 frames, no Terminal tab, and a moved port moves the frame once (C3.2)', CHROME, async (t) => {
  const [A, A2] = await freePorts(2);
  const F = await fixture(t, { standIns: [A, A2] });
  F.list = [hello('alpha', A)];
  const p = await hubPage(t, F.hub());
  await p.until('the card', `document.querySelectorAll('.ov-card').length === 1`);
  assert.equal(await p.ev(hasTerminal), false, 'no Terminal tab');
  await p.ev(open('/srv/alpha'));
  await p.until("alpha's frame", `${shown} !== null`);
  assert.equal(await p.ev(shown), `http://127.0.0.1:${A}/`);
  await until(() => F.seenFrom(`127.0.0.1:${A}`) > 0, 'the stand-in on its port loaded');
  // alpha's dashboard comes back on another port: the next draw points the frame there, once
  F.list = [hello('alpha', A2)];
  await p.until('the frame on the new port', `${shown} === 'http://127.0.0.1:${A2}/'`);
  await until(() => F.seenFrom(`127.0.0.1:${A2}`) > 0, 'the stand-in on the new port loaded');
  // past a draw, forced (ruling d-20261210-123419699): the observer's records are made synchronously with draw's DOM work, so two awaited draws that change no iframe leave it empty
  await p.ev(`window.__frameChanges = []; const isFrame = (n) => n.nodeName === 'IFRAME' || !!n.querySelector?.('iframe'); new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'attributes' && m.target.nodeName === 'IFRAME') window.__frameChanges.push('src ' + m.target.getAttribute('src')); else if (m.type === 'childList') { for (const n of m.addedNodes) if (isFrame(n)) window.__frameChanges.push('added ' + n.nodeName); for (const n of m.removedNodes) if (isFrame(n)) window.__frameChanges.push('removed ' + n.nodeName); } } }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] }); true`);
  await p.ev('draw()');
  await p.ev('draw()');
  assert.deepEqual(await p.ev('window.__frameChanges'), [], 'two forced draws change no frame');
  assert.equal(F.seenFrom(`127.0.0.1:${A2}`), 1, 'loaded once, not again on every draw');
  assert.equal(F.loads, 1, 'the hub loaded once');
});
