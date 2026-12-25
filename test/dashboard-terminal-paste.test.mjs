// An image pasted in the side panel's Supervisor or Shell tab (kit-692; design paste-images-from-the-clipboard-into-
// ter.md, rows P1 to P4 and The side panel's Supervisor and Shell tabs): headless Chrome on a real dashboard of a
// project of its own (threadsFixture), its /api/term/* routes answered by terminal@1's fake (test/fixtures/
// term-fake.mjs) and its POST /upload by the dashboard itself. One origin serves both: a small front server here
// sends /api/term/* to the fake and everything else to the dashboard, logs every terminal post and upload, and can
// hold an upload, drop an upload's Sec-Fetch-Site, or answer a key post in the fake's place. Skipped where Chrome
// can't be driven, as the kit's other Chrome tests are.
import { test, after } from 'node:test';
import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import { threadsFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { measureAt } from './lib/measure.mjs';
import { startTermFake } from './fixtures/term-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PANEL_AT_REST = "document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'";
const DONE = 'Pasted. In Claude Code, images arrive as attachments.';
const ONLY = 'Only images paste here. Drop other files instead.';
const READ = "That image can't be read here. Save it and drop the file.";
const STAMPED = /^pasted-\d{8}-\d{6}\.png$/;

// The front. log: every /api/term/* request and every POST /upload, with start and end times, the body (a
// terminal post's text; an upload's size and first 8 bytes as hex) and, for an upload, the answer's JSON.
// hooks.hold(): a promise an upload's answer waits for; hooks.noUploadSite drops an upload's Sec-Fetch-Site;
// hooks.answer(path) gives { status, json, ms? } to answer a terminal request in the fake's place, or { cut: true } to
// close its connection with no answer, or { bad: true, ms? } to answer, after ms, with two Content-Lengths that differ
// (Chrome's fetch fails with no answer, as after a cut, and never sends the post again; after a cut on a reused
// connection, it does); hooks.uploadAnswer(n) gives { status, json } to answer the n-th upload (from 0)
// in the dashboard's place; hooks.uploadPath(path) rewrites the path an upload's answer gives.
async function front(dashPort, fake) {
  const log = [];
  const hooks = { hold: null, noUploadSite: false, answer: () => null, uploadAnswer: () => null, uploadPath: null };
  let port = 0;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const term = u.pathname.startsWith('/api/term/');
    const up = u.pathname === '/upload';
    const to = term ? fake.port : dashPort;
    const headers = { ...req.headers, host: `127.0.0.1:${to}` };
    if (headers.origin === `http://127.0.0.1:${port}`) headers.origin = `http://127.0.0.1:${to}`;
    if (up && hooks.noUploadSite) delete headers['sec-fetch-site'];
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const body = Buffer.concat(chunks);
      const entry = term || up ? { method: req.method, path: u.pathname, name: u.searchParams.get('name'), start: Date.now(), end: null, status: null, body: term ? (body.length ? body.toString('utf8') : null) : { size: body.length, head: body.subarray(0, 8).toString('hex') }, json: null } : null;
      if (entry) log.push(entry);
      const own = term ? hooks.answer(u.pathname) : up ? hooks.uploadAnswer(log.filter((e) => e.path === '/upload').length - 1) : null;
      if (own?.cut) { entry.end = Date.now(); entry.status = 0; return void res.socket.destroy(); }
      if (own?.bad) { if (own.ms) await sleep(own.ms); entry.end = Date.now(); entry.status = 0; return void res.socket.end('HTTP/1.1 200 OK\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\nxx'); }
      if (own) {
        if (own.ms) await sleep(own.ms);
        entry.end = Date.now(); entry.status = own.status;
        res.writeHead(own.status, { 'content-type': 'application/json' });
        return res.end(JSON.stringify(own.json));
      }
      const r2 = http.request({ host: '127.0.0.1', port: to, path: req.url, method: req.method, headers }, (r) => {
        const got = [];
        r.on('data', (c) => got.push(c));
        r.on('end', async () => {
          let out = Buffer.concat(got);
          if (up && hooks.uploadPath && r.statusCode === 200) { try { const j = JSON.parse(out.toString('utf8')); j.path = hooks.uploadPath(j.path); out = Buffer.from(JSON.stringify(j)); } catch {} }
          const h = { ...r.headers };
          delete h['content-length'];
          delete h['transfer-encoding'];
          if (up && hooks.hold) await hooks.hold();
          if (entry) { entry.end = Date.now(); entry.status = r.statusCode; try { entry.json = JSON.parse(out.toString('utf8')); } catch {} }
          res.writeHead(r.statusCode, h);
          res.end(out);
        });
      });
      r2.on('error', () => { if (!res.headersSent) { res.writeHead(502); res.end(); } });
      r2.end(body);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  return { port, url: `http://127.0.0.1:${port}`, log, hooks, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); }) };
}

// A wait on a condition in the page: an evaluation that throws is "not yet".
const soonIn = (p, ms = 20000) => async (expr, what) => {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await p.ev(expr); err = null; } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
    await sleep(50);
  }
};
const until = async (f, what, ms = 20000) => {
  for (const end = Date.now() + ms; ; await sleep(50)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
  }
};

let shared = null;
const base = () => (shared ??= (async () => {
  const F = threadsFixture('termpaste');
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const chrome = await openChrome();
  return { F, dash, port, chrome };
})());
after(async () => { if (!shared) return; const s = await shared; await s.chrome.close(); await s.dash.stop(); s.F.done(); });

const LINUX = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'Linux x86_64' };
const WINDOWS = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'Win32' };
const MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'MacIntel' };
// before the page's own script: isSecureContext false while window.__insecure is set (kit-171's laptop 403), and
// every clipboard read counted (none may be made)
const BEFORE = `(() => {
  const secure = window.isSecureContext;
  Object.defineProperty(window, 'isSecureContext', { configurable: true, get: () => (window.__insecure ? false : secure) });
  window.__reads = 0;
  const c = navigator.clipboard;
  if (c) for (const k of ['read', 'readText']) { const f = c[k]?.bind(c); if (f) c[k] = (...a) => { window.__reads++; return f(...a); }; }
})();`;

// The fake, the front, and a Chrome tab at 1440x900 on th=<w>, its screen live and focused.
async function open(t, { w = 'supervisor', fake: fo = {}, who = LINUX, size = [1440, 900] } = {}) {
  const later = cleanup(t);
  const { port, chrome } = await base();
  const fake = await startTermFake(fo);
  later(() => fake.close());
  const fr = await front(port, fake);
  later(() => fr.close());
  const p = await chrome.newPage();
  later(() => p.close());
  for (const d of ['Page', 'Runtime', 'Network']) await p.send(`${d}.enable`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setUserAgentOverride', who);
  await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await p.send('Storage.clearDataForOrigin', { origin: fr.url, storageTypes: 'local_storage' });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE });
  await p.send('Page.navigate', { url: `${fr.url}/#overview?th=${w}` });
  const soon = soonIn(p);
  await soon(`document.readyState === 'complete' && ${PANEL_AT_REST}`, 'the panel open and at rest');
  const R = { p, fake, fr, soon, url: fr.url, w };
  await focus(R, w);
  return R;
}
const BOX = (w) => `.term-box[data-term="${w}"]`;
async function focus(R, w) {
  await R.soon(`!!document.querySelector('${BOX(w)} .xterm-helper-textarea') && TERM.tabs.${w}?.screen?.state === 'live'`, `${w}: xterm drawn, live`);
  await R.p.click(`${BOX(w)} .term-screen`);
  await R.soon(`document.activeElement?.closest?.('${BOX(w)}') && document.activeElement.classList.contains('xterm-helper-textarea')`, `${w}: the screen focused`);
}
async function pickTerm(R, w) {
  await R.p.click('#th-tabs [data-tab="terminal"]');
  await R.soon(`!!document.querySelector('#th-pane .tabbar.sub [data-tab="${w}"]')`, `Terminal's sub bar, with ${w}`);
  await R.p.click(`#th-pane .tabbar.sub [data-tab="${w}"]`);
  await R.soon(`TH.th === ${JSON.stringify(w)}`, `${w} chosen`);
}
const keyPosts = (R, w = R.w) => R.fr.log.filter((e) => e.method === 'POST' && e.path === `/api/term/${w}/keys`).map((e) => ({ ...JSON.parse(e.body), status: e.status, start: e.start, end: e.end }));
const pastes = (R, w) => keyPosts(R, w).filter((b) => b.paste !== undefined);
// The key posts from the from-th on, once there is one and each has its answer's status: the front logs a post as it
// comes in, and its status only when it is answered.
const answered = (R, from, what) => until(() => { const ps = keyPosts(R).slice(from); return ps.length > 0 && ps.every((p) => p.status !== null) && ps; }, `${what}: answered`);
const uploads = (R) => R.fr.log.filter((e) => e.path === '/upload');
const note = (R, w = R.w) => R.p.ev(`(() => { const n = document.querySelector('${BOX(w)} > .term-paste-note'); return n && !n.hidden ? n.querySelector('span').textContent : ''; })()`);
const asked = (R, w = R.w) => R.p.ev(`!!document.querySelector('${BOX(w)} .term-ask:not([hidden])')`);

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// two pixels, red then blue
const BMP = (() => {
  const b = Buffer.alloc(62);
  b.write('BM');
  b.writeUInt32LE(62, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(2, 18); b.writeInt32LE(1, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(8, 34);
  b.set([0, 0, 255, 255, 0, 0], 54);
  return b.toString('base64');
})();
// A synthetic paste at the focused screen, carrying exactly the files, text and HTML given; whether it was prevented.
// A file is [name, type, 'png' | 'bmp' | 'big' (3 MB, PNG-typed) | literal text].
const paste = (R, spec) => R.p.ev(`(() => {
  const bytes = { png: '${PNG}', bmp: '${BMP}' };
  const s = ${JSON.stringify(spec)};
  const d = new DataTransfer();
  for (const [name, type, what] of s.files ?? []) d.items.add(new File([what === 'big' ? new Uint8Array(3 * 1024 * 1024) : bytes[what] ? Uint8Array.from(atob(bytes[what]), (c) => c.charCodeAt(0)) : what], name, { type }));
  if (s.text !== undefined) d.setData('text/plain', s.text);
  if (s.html !== undefined) d.setData('text/html', s.html);
  const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true, composed: true });
  document.activeElement.dispatchEvent(e);
  return e.defaultPrevented;
})()`);
const SHOT = ['image.png', 'image/png', 'png'];
// A pasted image's outcome: one new upload, then exactly one new key post, a paste of the path the upload returned,
// typed by the fake as it is: no data post, no trailing space, no \r.
async function expectImage(R, before, what) {
  const up = await until(() => uploads(R).length > before.up && uploads(R)[before.up].json && uploads(R)[before.up], `${what}: an upload answered`);
  assert.equal(uploads(R).length, before.up + 1, `${what}: one upload`);
  assert.equal(typeof up.json?.path, 'string', `${what}: stored (${JSON.stringify(up.json)})`);
  await until(() => keyPosts(R).length > before.posts, `${what}: a key post`);
  await sleep(500);
  const ps = keyPosts(R).slice(before.posts);
  assert.deepEqual(ps.map((b) => b.paste), [up.json.path], `${what}: exactly one post, a paste of the stored path (${JSON.stringify(ps.map((b) => b.paste ?? b.data))})`);
  assert.ok(!/[\s\r]$/.test(ps[0].paste) && !ps[0].paste.includes('\r'), `${what}: no trailing space, no \\r`);
  assert.equal(R.fake.typed(R.w).slice(before.typed).join(''), up.json.path, `${what}: the pane got the path alone`);
  return up;
}
const counts = (R) => ({ up: uploads(R).length, posts: keyPosts(R).length, typed: R.fake.typed(R.w).length });

// The design's paste rules on this surface: [label, paste, outcome]. image: P2 (uploaded, its path posted); text:
// P1 (pasted as today: one line is one paste post of the text, more lines ask 'Paste N lines?'); none: P3 (taken
// from the browser, the note, nothing sent); empty: P4 (nothing).
const RULES = [
  ['a screenshot (one PNG, no text)', { files: [SHOT] }, 'image'],
  ["Chrome's Copy Image (a PNG and HTML of a lone <img>)", { files: [SHOT], html: `<meta charset='utf-8'><img src="https://x.test/cat.png">` }, 'image'],
  ["Firefox's Copy Image (the image, its URL as text, one <img> in Chrome's wrappers)", { files: [SHOT], text: 'https://x.test/image?id=7', html: `<meta charset='utf-8'><html><body><!--StartFragment--><img src="https://x.test/image?id=7"><!--EndFragment--></body></html>` }, 'image'],
  ['a Finder copy of shot.jpg (the file plus its name as text)', { files: [['shot.jpg', 'image/jpeg', 'png']], text: 'shot.jpg' }, 'image'],
  ["a spreadsheet's cells (an image, tab-separated text, HTML with a table)", { files: [SHOT], text: 'a\tb\n1\t2', html: '<table><tr><td>a</td><td>b</td></tr><tr><td>1</td><td>2</td></tr></table>' }, 'text'],
  ['a single cell holding a URL (an image, the URL with a trailing \\r\\n, HTML with a table)', { files: [SHOT], text: 'https://x.test/a\r\n', html: '<table><tr><td>https://x.test/a</td></tr></table>' }, 'text'],
  ['a one-word text with an image', { files: [SHOT], text: 'hello' }, 'text'],
  ["an address followed by words ('https://x.test/a is down') with an image", { files: [SHOT], text: 'https://x.test/a is down' }, 'text'],
  ["words ending in the image's name ('see the logo', an image named logo)", { files: [['logo', 'image/png', 'png']], text: 'see the logo' }, 'text'],
  ['a PNG with a PDF', { files: [SHOT, ['a.pdf', 'application/pdf', '%PDF-1.4']] }, 'image+note'],
  ['a PDF alone', { files: [['a.pdf', 'application/pdf', '%PDF-1.4']] }, 'none'],
  ['an empty paste', {}, 'empty'],
];
for (const w of ['supervisor', 'shell']) {
  test(`terminal paste rules: th=${w}, every row of the design's paste rules`, { skip: SKIP, timeout: 240000 }, async (t) => {
    const R = await open(t, { w });
    for (const [label, spec, want] of RULES) {
      const what = `${w}, ${label}`;
      // each case starts with no note, but the empty paste, which must leave the PDF's note as it is
      if (want !== 'empty') await R.p.ev(`document.querySelector('${BOX(w)} [data-term-paste-close]')?.click(); true`);
      const before = counts(R);
      const prevented = await paste(R, spec);
      if (want === 'image' || want === 'image+note') {
        assert.equal(prevented, true, `${what}: taken from the browser`);
        await expectImage(R, before, what);
        await R.soon(`(() => { const n = document.querySelector('${BOX(w)} > .term-paste-note'); return n && !n.hidden && n.dataset.kind !== 'busy'; })()`, `${what}: the note after the post`);
        if (want === 'image+note') assert.ok((await note(R)).includes(ONLY), `${what}: the note says only images paste`);
      } else if (want === 'text') {
        const lines = spec.text.split(/\r\n|\r|\n/).length;
        if (lines > 1) {
          await R.soon(`document.querySelector('${BOX(w)} .term-ask:not([hidden])')?.textContent.includes('Paste ${lines} lines?')`, `${what}: the paste is left to the browser (its text): asked 'Paste ${lines} lines?'`);
          await R.p.click(`${BOX(w)} [data-term-paste="no"]`);
          await focus(R, w);
        } else {
          await until(() => keyPosts(R).length > before.posts, `${what}: the paste is left to the browser (its text)`);
          await sleep(300);
          assert.deepEqual(keyPosts(R).slice(before.posts).map((b) => b.paste), [spec.text], `${what}: the text, as today`);
        }
        assert.equal(uploads(R).length, before.up, `${what}: nothing uploaded`);
      } else {
        await sleep(600);
        // kit-614's own screen listener prevents every paste it sees, so an empty one reads as prevented today too
        if (want === 'none') assert.equal(prevented, true, `${what}: taken from the browser`);
        assert.deepEqual([uploads(R).length, keyPosts(R).length], [before.up, before.posts], `${what}: nothing uploaded or sent`);
        assert.equal(await note(R), ONLY, `${what}: the note${want === 'empty' ? ' (the one before it, untouched)' : ''}`);
      }
    }
    assert.equal(await R.p.ev('window.__reads'), 0, 'no clipboard read was made during the pastes');
  });
}

test('terminal paste names: a clipboard name is stamped, a real one kept, a BMP redrawn, an unreadable image refused, a laptop 403 said', { skip: SKIP, timeout: 120000 }, async (t) => {
  const R = await open(t);
  let b = counts(R);
  await paste(R, { files: [SHOT] });
  let up = await expectImage(R, b, 'image.png');
  assert.match(up.name, STAMPED, 'a clipboard image named image.png is uploaded as pasted-<YYYYMMDD>-<HHMMSS>.png');
  b = counts(R);
  await paste(R, { files: [['shot.jpg', 'image/jpeg', 'png']], text: 'shot.jpg' });
  up = await expectImage(R, b, 'shot.jpg');
  assert.equal(up.name, 'shot.jpg', 'a copied file named shot.jpg keeps its name');
  b = counts(R);
  await paste(R, { files: [['image.bmp', 'image/bmp', 'bmp']] });
  up = await expectImage(R, b, 'a BMP');
  assert.match(up.name, STAMPED, 'a clipboard BMP is uploaded as pasted-<stamp>.png');
  assert.equal(up.body.head, '89504e470d0a1a0a', 'a BMP is redrawn and uploaded as PNG');
  b = counts(R);
  await paste(R, { files: [['image.tiff', 'image/tiff', 'not an image at all']] });
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note')?.textContent.includes(${JSON.stringify(READ)})`, "an image the browser can't decode: the note says so");
  await sleep(500);
  assert.deepEqual([uploads(R).length, keyPosts(R).length], [b.up, b.posts], "an image the browser can't decode: nothing uploaded or sent");
  // a laptop dashboard over plain http: the browser sends no Sec-Fetch-Site, the upload is refused (403)
  R.fr.hooks.noUploadSite = true;
  await R.p.ev('window.__insecure = true');
  b = counts(R);
  await paste(R, { files: [SHOT] });
  await until(() => uploads(R).length > b.up && uploads(R)[b.up].status, 'the upload answered');
  assert.equal(uploads(R)[b.up].status, 403, 'the upload is refused');
  await R.soon(`/^This browser doesn't say which page an upload comes from over plain http/.test(document.querySelector('${BOX('supervisor')} > .term-paste-note span')?.textContent)`, "a laptop 403: the note in kit-171's words");
  assert.equal(await note(R), await R.p.ev('attPlainHttp()'), "the note is kit-171's own words");
  await sleep(500);
  assert.equal(keyPosts(R).length, b.posts, 'a laptop 403: nothing posted');
});

test('terminal paste bound: the post carries the tab and pane of the paste; a pane changed meanwhile is 423, not retried, and said', { skip: SKIP, timeout: 120000 }, async (t) => {
  const R = await open(t, { fake: { shell: true } });
  // a plain key post is unchanged: the screen's pane, at send time (ruling m-20261210-021037228-supervisor)
  await R.p.type('x');
  await until(() => keyPosts(R).length === 1, 'the key post');
  assert.deepEqual(Object.keys(keyPosts(R)[0]).filter((k) => !['status', 'start', 'end'].includes(k)).sort(), ['data', 'page', 'pane', 'seq', 'token', 'which'], 'a key post: data, as before');
  assert.equal(keyPosts(R)[0].pane, '%1');
  // switching tabs while it uploads: still posted to Supervisor, with its pane
  let release;
  R.fr.hooks.hold = () => new Promise((r) => { release = r; });
  let b = counts(R);
  await paste(R, { files: [SHOT] });
  await until(() => release, 'the upload held');
  await pickTerm(R, 'shell');
  await R.soon(`TERM.tabs.shell?.screen?.state === 'live'`, 'Shell shown and live');
  R.fr.hooks.hold = null;
  release();
  const up = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await until(() => pastes(R, 'supervisor').length + pastes(R, 'shell').length > 0, 'a paste post');
  await sleep(500);
  const where = (x) => pastes(R, x).map((q) => [q.which, q.pane, q.paste]);
  assert.deepEqual({ supervisor: where('supervisor'), shell: where('shell') }, { supervisor: [['supervisor', '%1', up.path]], shell: [] }, 'the paste post went to the tab pasted into, with its pane');
  // the pane changes while it uploads: the post carries the pane of the paste, gets 423, is not retried
  await pickTerm(R, 'supervisor');
  await focus(R, 'supervisor');
  release = null;
  R.fr.hooks.hold = () => new Promise((r) => { release = r; });
  b = counts(R);
  await paste(R, { files: [SHOT] });
  await until(() => release, 'the upload held');
  R.fake.set({ pane: '%7' });
  await R.soon(`TERM.tabs.supervisor.screen?.pane === '%7'`, 'the page has read the new pane');
  R.fr.hooks.hold = null;
  release();
  const up2 = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note span')?.textContent === ${JSON.stringify(`Stored at ${up2.path}, but not sent: the pane changed`)}`, "the note: 'Stored at <path>, but not sent: the pane changed'");
  await sleep(1500);
  const after = await answered(R, b.posts, 'the paste post');
  assert.deepEqual(after.map((p) => [p.paste, p.pane, p.status]), [[up2.path, '%1', 423]], 'one post, with the pane of the paste, refused 423 and not retried');
  assert.equal(R.fake.typed('supervisor').slice(b.typed).join(''), '', 'nothing typed into the new pane');
  // and a key typed now goes to the pane on screen, as before
  await R.p.type('y');
  const next = await answered(R, b.posts + 1, 'the next key post');
  assert.deepEqual(next.map((p) => [p.data, p.pane, p.status]), [['79', '%7', 200]], 'a key post carries the pane on screen');
});

test('terminal paste queue: images together are one post; a paste waits behind a key post; a failed or dropped paste says its path', { skip: SKIP, timeout: 120000 }, async (t) => {
  const R = await open(t);
  // two images in one paste: two uploads, one paste post of both paths joined by a space
  let b = counts(R);
  await paste(R, { files: [SHOT, ['shot.jpg', 'image/jpeg', 'png']] });
  await until(() => uploads(R).length === b.up + 2 && uploads(R)[b.up + 1].json, 'two uploads answered');
  await until(() => keyPosts(R).length > b.posts, 'the post');
  await sleep(500);
  const two = uploads(R).slice(b.up).map((u) => u.json.path);
  assert.deepEqual(keyPosts(R).slice(b.posts).map((p) => p.paste), [two.join(' ')], 'one paste post of both paths, joined by a space');
  // a paste made while a key post is in flight waits in the tab's queue: never two posts in flight
  R.fake.set({ sendMs: 1200 });
  b = counts(R);
  await R.p.type('k');
  await until(() => keyPosts(R).length > b.posts, 'the key post out');
  await paste(R, { files: [SHOT] });
  await until(() => keyPosts(R).length === b.posts + 2 && keyPosts(R)[b.posts + 1].end, 'both posts answered');
  R.fake.set({ sendMs: 0 });
  const [k, pp] = keyPosts(R).slice(b.posts);
  assert.deepEqual([k.data, typeof pp.paste], ['6b', 'string'], 'the key, then the paste');
  assert.ok(pp.start >= k.end, `the paste post started after the key post was answered (${pp.start} < ${k.end})`);
  assert.equal(pp.seq, k.seq + 1, "the paste post takes the tab's next seq, like any key post");
  assert.equal(pp.page, await R.p.ev('TERM.page'), "with the tab's page");
  // a failed paste post: not retried, its note
  R.fake.set({ busy: true });
  b = counts(R);
  await paste(R, { files: [SHOT] });
  const up = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note span')?.textContent === ${JSON.stringify(`Stored at ${up.path}, but not sent: the terminal is busy. Try again in a moment.`)}`, "a failed paste post: 'Stored at <path>, but not sent: <reason>'");
  await sleep(1500);
  assert.deepEqual((await answered(R, b.posts, 'the failed paste post')).map((p) => p.status), [503], 'one post, not retried');
  R.fake.set({ busy: false });
  // a paste queued behind a key post that fails is dropped with the queue, and says its path
  let held = true;
  R.fr.hooks.answer = (path) => (held && path.endsWith('/keys') ? ((held = false), { status: 503, json: { error: 'the terminal is busy; try again' }, ms: 2500 }) : null);
  b = counts(R);
  await R.p.type('q');
  await until(() => keyPosts(R).length > b.posts, 'the key post out');
  await paste(R, { files: [SHOT] });
  const up2 = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note span')?.textContent === ${JSON.stringify(`Stored at ${up2.path}, but not sent: the terminal is busy. Try again in a moment.`)}`, 'a paste dropped from the queue: its note, with its path');
  await sleep(800);
  assert.deepEqual(keyPosts(R).slice(b.posts).map((p) => p.data ?? `paste:${p.paste}`), ['71'], 'the dropped paste was never posted');
  R.fr.hooks.answer = () => null;
  // a stored path with a space and a quote goes quoted as the gateway's shellQuote quotes it
  R.fr.hooks.uploadPath = (p) => p.replace(/\/([^/]+)$/, "/it's here/$1");
  b = counts(R);
  await R.p.click('.term-box[data-term="supervisor"] [data-term-paste-close]');
  await focus(R, 'supervisor');
  await paste(R, { files: [SHOT] });
  const q = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await until(() => keyPosts(R).length > b.posts, 'the post');
  assert.equal(q.path, uploads(R)[b.up].json.path);
  const quoted = `'${q.path.replace("/it's here/", "/it'\\''s here/")}'`;
  assert.equal(keyPosts(R).slice(b.posts)[0].paste, quoted, 'a path with a space and a quote is quoted, as shellQuote does');
  R.fr.hooks.uploadPath = null;
  // two images, the second refused (D4): the first is posted, and the note gives the refusal's words
  R.fr.hooks.uploadAnswer = (n) => (n === b.up + 1 ? { status: 413, json: { error: 'that file is too large for this machine' } } : null);
  b = counts(R);
  await focus(R, 'supervisor');
  await paste(R, { files: [SHOT, ['shot.jpg', 'image/jpeg', 'png']] });
  await until(() => keyPosts(R).length > b.posts && keyPosts(R)[b.posts].end, 'some stored, one refused: the stored one posted');
  await sleep(500);
  R.fr.hooks.uploadAnswer = () => null;
  assert.deepEqual(keyPosts(R).slice(b.posts).map((p) => p.paste), [uploads(R)[b.up].json.path], 'some stored, one refused: the stored one posted alone');
  await R.soon(`document.querySelector('.term-box[data-term="supervisor"] > .term-paste-note span')?.textContent === ${JSON.stringify(`${DONE} that file is too large for this machine`)}`, "some stored, one refused: the note says the refusal's words");
  // a key post whose connection goes with no answer: the note says the path may have been typed
  R.fr.hooks.answer = (path) => (path.endsWith('/keys') ? { cut: true } : null);
  b = counts(R);
  await R.p.click('.term-box[data-term="supervisor"] [data-term-paste-close]');
  await focus(R, 'supervisor');
  await paste(R, { files: [SHOT] });
  const na = await until(() => uploads(R)[b.up]?.json, 'the upload answered');
  await R.soon(`document.querySelector('.term-box[data-term="supervisor"] > .term-paste-note span')?.textContent === ${JSON.stringify(`Stored at ${na.path}. The dashboard didn't answer, so it may or may not have been typed: look at the screen before pasting it again.`)}`, 'no answer: the note says it may have been typed');
  R.fr.hooks.answer = () => null;
});

// kit-1446: the note says only what is known. A paste post answered with a 5xx other than 503, or with a 2xx that
// isn't terminal@1's answer (no v: 1), may have been typed before it went wrong, so its note says it may or may not
// have been, as a post with no answer does. A paste dropped from the queue behind a key post that failed was never
// posted, so it says 'not sent' with its path, whatever that post's answer was.
const UNSURE = (path, why) => `Stored at ${path}. ${why}, so it may or may not have been typed: look at the screen before pasting it again.`;
const errNote = (w = 'supervisor') => `(() => { const n = document.querySelector('${BOX(w)} > .term-paste-note'); return n && !n.hidden && n.dataset.kind === 'err'; })()`;
for (const [label, ans, why] of [
  ['a 500', { status: 500, json: { error: 'boom at gateway.mjs:1' } }, 'The dashboard had a problem'],
  ['a 502', { status: 502, json: {} }, 'The dashboard had a problem'],
  ['a 200 without v: 1', { status: 200, json: { ok: true } }, "The dashboard's answer couldn't be read"],
]) {
  test(`terminal paste unsure: a paste post answered with ${label} says it may or may not have been typed`, { skip: SKIP, timeout: 60000 }, async (t) => {
    const R = await open(t);
    R.fr.hooks.answer = (path) => (path.endsWith('/keys') ? ans : null);
    const b = counts(R);
    await paste(R, { files: [SHOT] });
    const up = await until(() => uploads(R)[b.up]?.json, `${label}: the upload answered`);
    await R.soon(errNote(), `${label}: the note after the post`);
    assert.equal(await note(R), UNSURE(up.path, why), `a paste post answered with ${label}: the unsure note, with its path`);
    await sleep(800);
    assert.deepEqual((await answered(R, b.posts, label)).map((p) => [p.paste, p.status]), [[up.path, ans.status]], `${label}: one post, the paste, not retried`);
  });
}
for (const [label, ans, why] of [
  ['no answer', { bad: true }, "the dashboard didn't answer, so nothing more was sent."],
  ['a 500', { status: 500, json: {} }, 'the dashboard had a problem, so nothing more was sent.'],
  ['a 200 without v: 1', { status: 200, json: { ok: true } }, 'the dashboard refused that, so nothing more was sent.'],
]) {
  test(`terminal paste dropped: a paste queued behind a key post answered with ${label} says 'not sent', with its path`, { skip: SKIP, timeout: 60000 }, async (t) => {
    const R = await open(t);
    let held = true;
    R.fr.hooks.answer = (path) => (held && path.endsWith('/keys') ? ((held = false), { ...ans, ms: 2500 }) : null);
    const b = counts(R);
    await R.p.type('q');
    await until(() => keyPosts(R).length > b.posts, `${label}: the key post out`);
    await paste(R, { files: [SHOT] });
    const up = await until(() => uploads(R)[b.up]?.json, `${label}: the upload answered`);
    await R.soon(errNote(), `${label}: the note after the key post failed`);
    assert.equal(await note(R), `Stored at ${up.path}, but not sent: ${why}`, `a paste dropped behind a key post answered with ${label}: 'not sent', with its path`);
    await sleep(800);
    assert.deepEqual(keyPosts(R).slice(b.posts).map((p) => p.data ?? `paste:${p.paste}`), ['71'], `${label}: the dropped paste was never posted`);
  });
}

test('terminal paste note: the progress, then the done words, gone after 5 s or a click; no lines question; the measure check passes with the note shown', { skip: SKIP, timeout: 180000 }, async (t) => {
  const R = await open(t);
  let release;
  R.fr.hooks.hold = () => new Promise((r) => { release = r; });
  await paste(R, { files: [['image.png', 'image/png', 'big']] });
  await R.soon(`/^Pasting image… \\d+%$/.test(document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden]) span')?.textContent ?? '')`, "the note reads 'Pasting image…' with a percentage");
  // the body is all sent while the answer is held: the percentage moves past 0 (the upload's own progress)
  await R.soon(`/^Pasting image… [1-9]\\d*%$/.test(document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden]) span')?.textContent ?? '')`, 'the percentage counts the bytes sent');
  await until(() => release, 'the upload held');
  R.fr.hooks.hold = null;
  release();
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden]) span')?.textContent === ${JSON.stringify(DONE)}`, `then '${DONE}'`);
  const shown = Date.now();
  assert.equal(await asked(R), false, "the 'Paste N lines?' question never shows for a pasted image");
  await sleep(1000);
  assert.equal(await note(R), DONE, 'still shown a second later');
  await R.soon(`!document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden])')`, 'the note goes after 5 s');
  assert.ok(Date.now() - shown >= 4000, `not before its time (${Date.now() - shown} ms)`);
  // a click takes it away
  await paste(R, { files: [SHOT] });
  await R.soon(`document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden]) span')?.textContent === ${JSON.stringify(DONE)}`, 'done again');
  // the 5 s timer cleared, so only the click can take it away
  await R.p.ev(`clearTimeout(document.querySelector('${BOX('supervisor')} > .term-paste-note').timer); true`);
  await R.p.click('.threads-head');
  await R.soon(`!document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden])')`, 'a click takes it away');
  assert.equal(await asked(R), false, 'no lines question');
  // the measure check, at 1440, 720 and 390, with a note shown: the longest one, a failed post's
  R.fake.set({ busy: true });
  await focus(R, 'supervisor');
  await paste(R, { files: [SHOT] });
  await R.soon(`/^Stored at /.test(document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden]) span')?.textContent ?? '')`, 'the failed post note');
  const o = { view: '#no-such-view', inbox: '#no-such-inbox', ignore: '.term-screen' };
  const settled = `!document.getAnimations().some((a) => a.playState === 'running')`;
  const res = await measureAt(R.p, `${R.url}/#overview?th=supervisor`, { ready: `${PANEL_AT_REST} && !!document.querySelector('${BOX('supervisor')} > .term-paste-note:not([hidden])') && ${settled}`, ...o });
  for (const [size, fails] of Object.entries(res)) assert.deepEqual(fails, [], `the note shown, ${size}: ${fails.join('; ')}`);
  // the panel's body clips, so the measure can't see the note stick out: its fit, at 390, checked here
  const fit = await R.p.ev(`(() => { const n = document.querySelector('${BOX('supervisor')} > .term-paste-note'); const b = n.parentElement.getBoundingClientRect(), r = n.querySelector('span').getBoundingClientRect(); return { inner: innerWidth, scroll: n.scrollWidth, client: n.clientWidth, right: Math.round(r.right), box: Math.round(b.right) }; })()`);
  assert.ok(fit.inner === 390 && fit.scroll <= fit.client + 1 && fit.right <= fit.box + 1, `the note's words wrap inside the panel at 390 px (${JSON.stringify(fit)})`);
});

// A real copy, so the keys paste for real: an image, the address, or both.
async function copy(R, what) {
  await R.p.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: R.url });
  await R.p.ev(`(async () => { const c = document.createElement('canvas'); c.width = c.height = 2; c.getContext('2d').fillRect(0, 0, 2, 2); const b = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b${what === 'both' ? ", 'text/plain': new Blob(['https://x.test/cat'], { type: 'text/plain' })" : ''} })]); return true; })()`);
  await R.p.ev(`document.querySelector('${BOX(R.w)} .xterm-helper-textarea').focus(); true`);
  await R.p.ev(`window.__prevented = []; addEventListener('keydown', (e) => { setTimeout(() => window.__prevented.push(e.defaultPrevented), 0); }, true); true`);
}
const key = async (R, k, code, vk, modifiers, commands) => {
  await R.p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(commands ? { commands } : {}) });
  await R.p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
};
for (const [os, who] of [['Windows', WINDOWS], ['Linux', LINUX]]) {
  test(`terminal paste chord: ${os}, Ctrl+V and Shift+Insert paste the clipboard's image with no ^V; Ctrl+Shift+V pastes text; Ctrl+C is ^C`, { skip: SKIP, timeout: 120000 }, async (t) => {
    for (const [keys, args] of [['Ctrl+V', ['v', 'KeyV', 86, 2]], ['Shift+Insert', ['Insert', 'Insert', 45, 8]]]) {
      const R = await open(t, { who });
      await copy(R, 'image');
      const b = counts(R);
      await key(R, ...args, ['paste']);
      const up = await expectImage(R, b, `${os}, ${keys}`);
      assert.match(up.name, STAMPED, `${os}, ${keys}: the clipboard's image`);
      assert.ok(!keyPosts(R).some((p) => p.data === '16'), `${os}, ${keys}: no 0x16 byte sent`);
      assert.deepEqual(await R.p.ev('window.__prevented'), [false], `${os}, ${keys}: the key is not prevented`);
    }
    const R = await open(t, { who });
    await copy(R, 'both');
    await key(R, 'V', 'KeyV', 86, 10, ['pasteAndMatchStyle']);
    await until(() => keyPosts(R).length > 0, 'the text pasted');
    await sleep(800);
    assert.ok(keyPosts(R).every((p) => p.paste === 'https://x.test/cat'), `Ctrl+Shift+V: the clipboard's text, as today (${JSON.stringify(keyPosts(R).map((p) => p.paste ?? p.data))})`);
    assert.equal(uploads(R).length, 0, 'Ctrl+Shift+V: nothing uploaded');
    await key(R, 'c', 'KeyC', 67, 2);
    // the text can go out as two posts, the second only once the first is answered: Ctrl+C's is the first with data
    const typed = await until(() => keyPosts(R).find((p) => p.data !== undefined), 'Ctrl+C');
    assert.equal(typed.data, '03', 'Ctrl+C still sends 0x03');
    const before = keyPosts(R).slice(0, keyPosts(R).findIndex((p) => p.data !== undefined));
    assert.ok(before.every((p) => p.paste === 'https://x.test/cat'), `nothing but the text went before Ctrl+C (${JSON.stringify(before.map((p) => p.paste))})`);
  });
}
test('terminal paste chord: Linux, Ctrl+V with only text copied pastes the text, and no ^V is sent', { skip: SKIP, timeout: 60000 }, async (t) => {
  const R = await open(t, { who: LINUX });
  await R.p.send('Browser.grantPermissions', { permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: R.url });
  await R.p.ev(`navigator.clipboard.writeText('https://x.test/cat').then(() => { document.querySelector('${BOX('supervisor')} .xterm-helper-textarea').focus(); return true; })`);
  await key(R, 'v', 'KeyV', 86, 2, ['paste']);
  for (const end = Date.now() + 5000; !keyPosts(R).length && Date.now() < end; ) await sleep(50);
  await sleep(500);
  assert.deepEqual(keyPosts(R).map((p) => p.paste ?? `data:${p.data}`), ['https://x.test/cat'], 'Ctrl+V with text: the text pasted, no 0x16');
  assert.equal(uploads(R).length, 0, 'nothing uploaded');
});
test("terminal paste chord: a Mac's Ctrl+V still sends 0x16, and Cmd+V pastes the image", { skip: SKIP, timeout: 60000 }, async (t) => {
  const R = await open(t, { who: MAC });
  await copy(R, 'image');
  await key(R, 'v', 'KeyV', 86, 2);
  for (const end = Date.now() + 5000; !keyPosts(R).length && Date.now() < end; ) await sleep(50);
  await sleep(500);
  assert.deepEqual(keyPosts(R).map((p) => p.data), ['16'], 'Ctrl+V sends 0x16 on a Mac');
  assert.equal(uploads(R).length, 0, 'nothing uploaded');
  // and Cmd+V, a Mac's own paste, pastes the clipboard's image
  const b = counts(R);
  await copy(R, 'image');
  await key(R, 'v', 'KeyV', 86, 4, ['paste']);
  const up = await expectImage(R, b, 'a Mac, Cmd+V');
  assert.match(up.name, STAMPED, "a Mac's Cmd+V: the clipboard's image");
});

test("terminal paste route: the page's script calls no navigator.clipboard.read or readText", () => {
  // kit-1766: the page's script is the built app's: every file of its build that a page may load
  const built = new URL('../docs/devteam/apps/dashboard/', import.meta.url), chunks = new URL('_next/static/chunks/', built);
  const page = [new URL('index.html', built), ...fs.readdirSync(chunks).filter((f) => f.endsWith('.js')).sort().map((f) => new URL(f, chunks))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(page.includes(DONE), "the terminal paste's own words are in the script read");
  assert.doesNotMatch(page, /clipboard\s*(\?\.|\.)\s*(read|readText)\b|clipboard\s*(\?\.)?\s*\[\s*['"`](read|readText)['"`]\s*\]/, "the app's script names no navigator.clipboard.read or readText");
});
