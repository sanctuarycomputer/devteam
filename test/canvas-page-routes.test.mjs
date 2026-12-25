// kit-659: the canvas editor's page and its images on a real dashboard (canvas@1 §8, test/contracts/canvas.md):
// GET /view/canvas/<slug> under the design's own content policy, POST /api/canvas/image and
// GET /api/canvas/image/<slug>/<file>; and, in headless Chrome, the page under that policy, the paused banner set
// at welcome (kit-657 design-calls, call 2) and the pace of its resends (kit-656 final-1b, finding 1) against the
// kit-651 fake (test/lib/canvas-fake.mjs). Every wait is for a condition, with a deadline.
// Ports: this file's dashboard's hub at +70.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { dashboardOnFreePort, fleetFixture, kit, PORTS, testDir, write } from './lib/kit.mjs';
import { openCanvas, request } from './lib/canvas-fake.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { BANNER, DOM_GONE, EVERY, IMG, IMG_FILE, PAGE_FILE, ackOf, afterWelcome, body, closePageSocket, editsTimed, gotOf, kept, live, open, recorder, rename, shownText, welcomeCount, within } from './lib/canvas-fixture.mjs';
import { LIMITS } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ART = 'docs/devteam/project/artifacts';
const FIX = path.join(testDir, 'fixtures', 'canvas');
const MINIMAL = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, 'doc-minimal.json'), 'utf8'));
const MB = 1024 * 1024;
const WAIT = 20000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = WAIT) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`${what}: not within ${ms} ms`);
    await sleep(20);
  }
}
const HUB = PORTS + 70;
// the design's policy, exactly (a-design-canvas-designers-can-work-in.md, "Content that could run or load")
const POLICY = `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'self' http://127.0.0.1:${HUB}; base-uri 'none'; form-action 'none'`;

// One project and dashboard for the file: canvases open for editing (a worktree of their branch, as canvas new
// makes it), and a gh that always fails, so the doc route's repo is unknown at once.
function project() {
  const F = fleetFixture('canvas-page-routes');
  write(path.join(F.base, 'bin', 'gh'), '#!/bin/sh\nexit 1\n');
  fs.chmodSync(path.join(F.base, 'bin', 'gh'), 0o755);
  const wt = (slug) => path.join(F.old, '.worktrees', `chore-canvas-${slug}`);
  const dirOf = (slug) => path.join(wt(slug), ART, slug);
  const canvas = (slug, doc = MINIMAL, images = []) => {
    if (!fs.existsSync(wt(slug))) F.g(['worktree', 'add', '-q', '-f', '-B', `chore-canvas-${slug}`, wt(slug)], F.old);
    write(path.join(dirOf(slug), 'canvas.json'), `${JSON.stringify(doc, null, 2)}\n`);
    for (const f of images) { fs.mkdirSync(path.join(dirOf(slug), 'images'), { recursive: true }); fs.copyFileSync(path.join(FIX, 'images', f), path.join(dirOf(slug), 'images', f)); }
    return slug;
  };
  const land = (slug) => write(path.join(F.old, 'docs/devteam/run/canvas', `${slug}.landed`), '{}\n');
  const images = (slug) => { try { return fs.readdirSync(path.join(dirOf(slug), 'images')).sort(); } catch { return []; } };
  return { F, wt, dirOf, canvas, land, images };
}
let shared = null;
const board = () => (shared ??= (async () => {
  const P = project();
  try {
    const env = P.F.env({ DEVTEAM_HUB_PORT: String(HUB), PATH: `${path.join(P.F.base, 'bin')}${path.delimiter}${process.env.PATH}` });
    const { dash, port } = await dashboardOnFreePort(P.F.old, env);
    return { ...P, dash, port, url: `http://127.0.0.1:${port}` };
  } catch (e) { P.F.done(); throw e; }
})());
after(async () => { const B = await shared?.catch(() => null); if (B) { await B.dash.stop(); B.F.done(); } });
const check = (name, fn) => test(`canvas page routes: ${name}`, { timeout: 240000 }, fn);

const person = (id, level) => ({ 'x-devteam-person': `${id};name=${encodeURIComponent(`N ${id}`)}`, ...(level ? { 'x-devteam-level': level } : {}) });
const b64 = (buf) => buf.toString('base64');
const hex16 = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
// images of each kind, by their first bytes (the rest is filler: the route sniffs, it doesn't decode)
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('kit-659 jpeg')]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 kit-659 webp')]);
const GIF = Buffer.from('GIF89a kit-659 gif');
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = (n, fill = 1) => Buffer.concat([PNG_HEAD, Buffer.alloc(n - PNG_HEAD.length, fill)]);
const post = (B, slug, payload, headers = {}, more = {}) => request(`${B.url}/api/canvas/image${slug === null ? '' : `?slug=${slug}`}`, { method: 'POST', headers: { Origin: B.url, 'Content-Type': 'application/json', ...headers }, body: payload, ...more });
const image = (data, name = 'pic.png') => ({ name, data: b64(data) });
// a body sent chunked, with no Content-Length, `total` bytes long: the answer's status, or null when none came
const chunked = (B, slug, total) => new Promise((resolve) => {
  const r = http.request({ host: '127.0.0.1', port: B.port, method: 'POST', path: `/api/canvas/image?slug=${slug}`, headers: { Origin: B.url, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => { res.resume(); resolve(res.statusCode); });
  r.on('error', () => resolve(null));
  const piece = Buffer.alloc(MB, 0x41);
  let sent = 0;
  const pump = () => { while (sent < total) { const n = Math.min(piece.length, total - sent); sent += n; if (!r.write(piece.subarray(0, n))) return void r.once('drain', pump); } r.end(); };
  pump();
});

// ---- the page ----

check('C1 GET /view/canvas/<slug> serves canvas.html under exactly the design\'s policy', async () => {
  const B = await board();
  B.canvas('demo');
  const r = await request(`${B.url}/view/canvas/demo`);
  assert.equal(r.status, 200, 'GET /view/canvas/demo: 200');
  // kit-1783 (apps@1 Serving): in the tree the page is the dashboard build's /view/canvas/, under the
  // design's policy with script-src 'self' and the build's hashes for that route
  const built = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'dashboard', 'csp-hashes.json'), 'utf8')).pages['/view/canvas/'];
  const policy = POLICY.replace("script-src 'self' 'unsafe-inline'", `script-src 'self'${built.map((h) => ` '${h}'`).join('')}`);
  assert.equal(r.headers['content-security-policy'], policy, 'the policy, exactly');
  assert.match(r.headers['content-type'], /^text\/html/, 'HTML');
  assert.equal(r.headers['cache-control'], 'no-store', 'no-store');
  assert.equal(r.headers['x-content-type-options'], 'nosniff', 'nosniff');
  assert.equal(r.headers['referrer-policy'], 'no-referrer', 'no referrer');
  // kit-1783 (apps@1 Serving): the build's view/canvas/index.html
  assert.ok(r.body.equals(cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'dashboard', 'view', 'canvas', 'index.html'))), "the body is canvas.html's bytes");
});

check('C2 the page route answers only GET, and only a slug', async () => {
  const B = await board();
  B.canvas('demo');
  for (const p of ['/view/canvas/Bad', '/view/canvas/a..b', '/view/canvas/%2Fdemo', '/view/canvas/demo%2F', '/view/canvas/', '/view/canvas/demo/x', '/view/canvas/-demo']) {
    const r = await request(`${B.url}${p}`);
    assert.equal(r.status, 404, `${p}: 404`);
  }
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const r = await request(`${B.url}/view/canvas/demo`, { method, headers: { Origin: B.url, 'Content-Type': 'application/json' }, body: {} });
    assert.equal(r.status, 404, `${method} /view/canvas/demo: 404`);
    assert.equal(r.headers['content-security-policy'], undefined, `${method}: not the page`);
  }
});

test('canvas page routes: C3 the page from the real dashboard runs under its policy and draws its image', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 240000 }, async (t) => {
  const B = await board();
  B.canvas('shown', EVERY, [IMG_FILE]);
  const later = cleanup(t);
  const chrome = await openChrome();
  later(() => chrome.close());
  const dir = chrome.proc.spawnargs.find((a) => a.startsWith('--user-data-dir=')).slice('--user-data-dir='.length);
  const portFile = path.join(dir, 'DevToolsActivePort');
  await until(() => fs.existsSync(portFile) && /^\d+\n/.test(cliRead(fs.readFileSync, fs, portFile, 'utf8')), 'DevToolsActivePort');
  const devPort = cliRead(fs.readFileSync, fs, portFile, 'utf8').split('\n')[0];
  const list = async () => (await fetch(`http://127.0.0.1:${devPort}/json/list`)).json();
  const before = new Set((await list()).map((x) => x.id));
  const p = await chrome.newPage();
  later(() => p.close());
  const target = (await list()).find((x) => x.type === 'page' && !before.has(x.id));
  assert.ok(target, 'the new page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('could not reach the page for the recorder')); });
  later(() => ws.close());
  const rec = await recorder(ws, B.url);
  // every report the policy makes, kept where the test reads it (this script is the browser's, not the page's)
  // the script below runs in each new document only once the Page domain is on
  await p.send('Page.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));" });
  const url = `${B.url}/view/canvas/shown`;
  await p.send('Page.navigate', { url });
  const ev = (expr) => p.ev(expr).catch((e) => { if (DOM_GONE.test(e.message)) return null; throw e; });
  await until(() => ev(`location.href === ${JSON.stringify(url)} && document.body && document.body.dataset.state === 'ready'`), 'the page ready', WAIT);
  await live(p);
  const drawn = await until(() => ev(`(() => { const i = [...document.querySelectorAll('#surface img')].find((x) => x.src.endsWith('/api/canvas/image/shown/${IMG_FILE}')); return i && i.complete && i.naturalWidth > 0 ? i.naturalWidth : null; })()`), 'the image node drawn from the route', WAIT);
  assert.ok(drawn > 0, 'the image has pixels');
  assert.deepEqual(await ev('window.__csp'), [], 'no policy report');
  assert.deepEqual(rec.exceptions.map((e) => e.exception?.description ?? e.text), [], 'no exception');
  assert.deepEqual([...rec.urls].filter((u) => !u.startsWith(`${B.url}/`)), [], "no request off the dashboard's origin");
});

// ---- the upload ----

check('C4 POST /api/canvas/image saves a PNG, a JPEG, a WebP and a GIF by their hash', async () => {
  const B = await board();
  B.canvas('up');
  for (const [bytes, ext] of [[IMG, 'png'], [JPEG, 'jpg'], [WEBP, 'webp'], [GIF, 'gif']]) {
    const r = await post(B, 'up', image(bytes));
    assert.equal(r.status, 200, `${ext}: 200`);
    assert.deepEqual(r.json, { src: `images/${hex16(bytes)}.${ext}` }, `${ext}: its src`);
    assert.ok(cliRead(fs.readFileSync, fs, path.join(B.dirOf('up'), r.json.src)).equals(bytes), `${ext}: the bytes on disk`);
  }
  const again = await post(B, 'up', image(IMG, 'again.png'));
  assert.deepEqual([again.status, again.json], [200, { src: `images/${hex16(IMG)}.png` }], 'the same bytes again: the same src');
  assert.deepEqual(B.images('up'), [`${hex16(IMG)}.png`, `${hex16(JPEG)}.jpg`, `${hex16(WEBP)}.webp`, `${hex16(GIF)}.gif`].sort(), 'one file each');
  assert.deepEqual(fs.readdirSync(B.dirOf('up')).filter((f) => f.endsWith('.tmp')), [], 'no temporary file left');
});

check('C5 POST /api/canvas/image refuses in canvas@1 §8\'s order, and a refused upload writes nothing', async () => {
  const B = await board();
  B.canvas('strict');
  B.canvas('closed');
  B.land('closed');
  B.canvas('moved');
  B.F.g(['checkout', '-q', '-b', 'elsewhere'], B.wt('moved'));
  B.canvas('full');
  // the folder at 25 MB less the PNG's size: the PNG fits exactly, anything more doesn't
  const room = () => fs.readdirSync(B.dirOf('full'), { recursive: true }).map((f) => path.join(B.dirOf('full'), String(f))).filter((f) => fs.statSync(f).isFile()).reduce((n, f) => n + fs.statSync(f).size, 0);
  fs.writeFileSync(path.join(B.dirOf('full'), 'filler.bin'), Buffer.alloc(25 * MB - room() - IMG.length));
  assert.ok(b64(png(64, 3)).endsWith('=='), 'the unpadded row drops real padding');
  const before = B.images('strict');
  const ok = image(IMG);
  for (const [what, status, send] of [
    ['a Content-Length over 6 MB, nothing sent', 413, () => post(B, 'strict', undefined, {}, { contentLength: 6 * MB + 1 })],
    ['a chunked body over 6 MB', 413, async () => ({ status: await chunked(B, 'strict', 6 * MB + 1) })],
    ['a landed slug, a Content-Length over 6 MB (413 first)', 413, () => post(B, 'closed', undefined, {}, { contentLength: 6 * MB + 1 })],
    ['an unknown slug, a Content-Length over 6 MB (413 first)', 413, () => post(B, 'nosuch', undefined, {}, { contentLength: 6 * MB + 1 })],
    ['a landed slug', 423, () => post(B, 'closed', ok)],
    ['a landed slug, bad JSON (423 first)', 423, () => post(B, 'closed', 'not json')],
    ['an unknown slug', 404, () => post(B, 'nosuch', ok)],
    ['no slug', 404, () => post(B, null, ok)],
    ['a worktree off its branch', 404, () => post(B, 'moved', ok)],
    ['an unknown slug, bad JSON (404 first)', 404, () => post(B, 'nosuch', 'not json')],
    ['not JSON', 400, () => post(B, 'strict', 'not json')],
    ['an extra key', 400, () => post(B, 'strict', { ...ok, x: 1 })],
    ['no name', 400, () => post(B, 'strict', { data: ok.data })],
    ['a name not a string', 400, () => post(B, 'strict', { ...ok, name: 5 })],
    ['an empty name', 400, () => post(B, 'strict', { ...ok, name: '' })],
    ['a control character in the name', 400, () => post(B, 'strict', { ...ok, name: 'a\u0001b' })],
    ['a name of 201 characters', 400, () => post(B, 'strict', { ...ok, name: 'n'.repeat(201) })],
    ['data not base64', 400, () => post(B, 'strict', { ...ok, data: '@@@@' })],
    // 64 bytes take two = of padding; IMG's length is a multiple of 3, so its base64 has none to drop
    ['data unpadded', 400, () => post(B, 'strict', { ...ok, data: b64(png(64, 3)).replace(/=+$/, '') })],
    ['empty data', 400, () => post(B, 'strict', { ...ok, data: '' })],
    ['4 MB + 1 of PNG with an extra key (400 first)', 400, () => post(B, 'strict', { ...image(png(4 * MB + 1)), x: 1 })],
    ['4 MB + 1 of PNG', 413, () => post(B, 'strict', image(png(4 * MB + 1)))],
    ['4 MB + 1 of SVG (the size first)', 413, () => post(B, 'strict', image(Buffer.concat([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'), Buffer.alloc(4 * MB, 0x20)])))],
    ['SVG', 415, () => post(B, 'strict', image(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg'))],
    ['text', 415, () => post(B, 'strict', image(Buffer.from('hello'), 'x.txt'))],
    ['SVG into a full folder (415 first)', 415, () => post(B, 'full', image(Buffer.from('<svg/>')))],
    ['a JPEG into a folder at 25 MB less a PNG', 413, () => post(B, 'full', image(Buffer.concat([JPEG, Buffer.alloc(IMG.length)])))],
  ]) {
    const r = await send();
    assert.equal(r.status, status, `${what}: ${status}`);
  }
  assert.deepEqual(B.images('strict'), before, 'strict: nothing written');
  assert.deepEqual(B.images('closed'), [], 'closed: nothing written');
  assert.deepEqual(B.images('moved'), [], 'moved: nothing written');
  assert.deepEqual(B.images('full'), [], 'full: nothing written');
  // and what the limits let through: exactly 4 MB of image, a body of exactly 6 MB, a name of 200 code points
  B.canvas('edges');
  const four = png(4 * MB, 2);
  assert.deepEqual((await post(B, 'edges', image(four))).json, { src: `images/${hex16(four)}.png` }, 'exactly 4 MB of image: saved');
  const small = image(png(64, 3));
  const text = JSON.stringify(small);
  const six = Buffer.concat([Buffer.from(text), Buffer.alloc(6 * MB - Buffer.byteLength(text), 0x20)]);
  assert.equal((await post(B, 'edges', six)).status, 200, 'a body of exactly 6 MB (JSON and spaces): 200');
  // one byte more, sent with no length, so the 413 comes from what is read, all of it (a 413 by Content-Length
  // closes with the body unread, and a client still sending may be reset before it reads the answer)
  assert.equal(await chunked(B, 'edges', 6 * MB + 1), 413, 'and one byte more: 413');
  assert.equal((await post(B, 'edges', { ...small, name: '\u{1F600}'.repeat(200) })).status, 200, 'a name of 200 code points (400 UTF-16 units): 200');
  assert.equal((await post(B, 'edges', { ...small, name: '\u{1F600}'.repeat(201) })).status, 400, 'a name of 201 code points: 400');
  assert.equal((await post(B, 'edges', { ...small, name: '\uD800x' })).status, 400, 'a lone surrogate in the name: 400');
  assert.equal((await post(B, 'edges', { ...small, name: 'tab\there\nline\rcr' })).status, 200, 'tab, line feed and carriage return in the name: 200');
  // the folder counts the document as written (canvas@1 §2: JSON.stringify(doc, null, 2) and a newline), not
  // the file's bytes: 3 MB of spaces after the JSON on disk would refuse a PNG that fits
  B.canvas('padded');
  const written = Buffer.byteLength(`${JSON.stringify(MINIMAL, null, 2)}\n`);
  fs.appendFileSync(path.join(B.dirOf('padded'), 'canvas.json'), Buffer.alloc(3 * MB, 0x20));
  fs.writeFileSync(path.join(B.dirOf('padded'), 'filler.bin'), Buffer.alloc(25 * MB - written - IMG.length));
  assert.equal((await post(B, 'padded', ok)).status, 200, 'a folder at 25 MB less a PNG, its canvas.json padded on disk: the PNG fits');
  // links on the way in: images/ a link to a folder elsewhere, and the image's own name a link; neither is written through
  const away = path.join(B.F.base, 'away');
  fs.mkdirSync(away, { recursive: true });
  B.canvas('linkdir');
  fs.symlinkSync(away, path.join(B.dirOf('linkdir'), 'images'));
  assert.equal((await post(B, 'linkdir', ok)).status, 500, 'images/ a link: 500');
  B.canvas('linkfile');
  fs.mkdirSync(path.join(B.dirOf('linkfile'), 'images'));
  fs.symlinkSync(path.join(away, 'target.png'), path.join(B.dirOf('linkfile'), 'images', `${hex16(IMG)}.png`));
  assert.equal((await post(B, 'linkfile', ok)).status, 500, "the image's name a link: 500");
  assert.deepEqual(fs.readdirSync(away), [], 'nothing written through either link');
  const fits = await post(B, 'full', ok);
  assert.equal(fits.status, 200, 'the PNG that brings the folder to 25 MB exactly: 200');
  assert.equal((await post(B, 'full', ok)).status, 200, 'and again: the same file adds nothing');
  // the limits are canvas@1 §7's
  assert.deepEqual([LIMITS.imageBytes, LIMITS.imageBodyBytes, LIMITS.folderBytes], [4 * MB, 6 * MB, 25 * MB], "canvas.mjs's limits are the ones asked here");
});

// ---- the image ----

check('C13 the folder is counted with the document the session holds, not the file', async () => {
  const B = await board();
  B.canvas('held');
  // saving paused: a file staged in the worktree, so the session keeps its document and doesn't write it
  write(path.join(B.wt('held'), 'other.txt'), 'x\n');
  B.F.g(['add', 'other.txt'], B.wt('held'));
  const c = await openCanvas(B.url, { slug: 'held' });
  try {
    assert.equal(c.status, 101, 'a page on the canvas');
    // the session's document grows by six text nodes of 9000 characters (one edit, under 64 KB)
    const ops = [];
    for (let i = 1; i <= 6; i++) ops.push({ op: 'add', node: { id: `t${i}`, type: 'text', parent: 'p1' }, after: null }, { op: 'set', id: `t${i}`, prop: 'text', value: 'w'.repeat(9000) });
    c.send({ t: 'edit', client: crypto.randomBytes(8).toString('hex'), seq: 1, ops });
    const m = await c.next((x) => x.t === 'ops' || x.t === 'refused', WAIT);
    assert.equal(m.t, 'ops', 'the edit applied');
    await c.next((x) => x.t === 'paused', WAIT);
    const disk = fs.statSync(path.join(B.dirOf('held'), 'canvas.json')).size;
    const held = (await request(`${B.url}/api/canvas/doc?slug=held`)).json.doc;
    const written = Buffer.byteLength(`${JSON.stringify(held, null, 2)}\n`);
    assert.ok(written > disk + 50000, `the session's document (${written}) well past the file (${disk})`);
    // by the file, the PNG fits exactly; by the session's document, it doesn't
    fs.writeFileSync(path.join(B.dirOf('held'), 'filler.bin'), Buffer.alloc(25 * MB - disk - IMG.length));
    const r = await post(B, 'held', image(IMG));
    assert.equal(r.status, 413, "counted with the session's document: 413");
    assert.deepEqual(B.images('held'), [], 'nothing written');
    // the page still open, the worktree moved off its branch: the session still answers with its document,
    // so the upload's own branch check is what refuses it
    fs.rmSync(path.join(B.dirOf('held'), 'filler.bin'));
    B.F.g(['checkout', '-q', '-b', 'held-away'], B.wt('held'));
    assert.equal((await request(`${B.url}/api/canvas/doc?slug=held`)).status, 200, 'the session still holds the document');
    assert.equal((await post(B, 'held', image(IMG))).status, 404, 'an upload once the worktree is off its branch: 404');
    assert.deepEqual(B.images('held'), [], 'nothing written there');
  } finally { c.destroy(); }
});

check('C6 GET /api/canvas/image/<slug>/<file> serves the folder\'s image, else main\'s, with its type and nosniff', async () => {
  const B = await board();
  B.canvas('pics');
  const types = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
  for (const [bytes, ext] of [[IMG, 'png'], [JPEG, 'jpg'], [WEBP, 'webp'], [GIF, 'gif']]) {
    const file = `${hex16(bytes)}.${ext}`;
    fs.mkdirSync(path.join(B.dirOf('pics'), 'images'), { recursive: true });
    fs.writeFileSync(path.join(B.dirOf('pics'), 'images', file), bytes);
    const r = await request(`${B.url}/api/canvas/image/pics/${file}`);
    assert.equal(r.status, 200, `${file}: 200`);
    assert.equal(r.headers['content-type'], types[ext], `${file}: ${types[ext]}`);
    assert.equal(r.headers['x-content-type-options'], 'nosniff', `${file}: nosniff`);
    assert.equal(r.headers['cross-origin-resource-policy'], 'same-origin', `${file}: same-origin only`);
    assert.ok(r.body.equals(bytes), `${file}: its bytes`);
  }
  // a link in images/ is never followed
  fs.symlinkSync(path.join(B.dirOf('pics'), 'canvas.json'), path.join(B.dirOf('pics'), 'images', `${'a'.repeat(16)}.png`));
  for (const p of [`pics/${'a'.repeat(16)}.png`, `pics/${'b'.repeat(16)}.png`, 'pics/canvas.json', `pics/${'A'.repeat(16)}.png`, `pics/${hex16(IMG)}.svg`, `pics/..%2Fcanvas.json`, `pics/images%2F${hex16(IMG)}.png`, `Pics/${hex16(IMG)}.png`, `nosuch/${hex16(IMG)}.png`, `pics/${hex16(IMG)}.png/x`, 'pics']) {
    const r = await request(`${B.url}/api/canvas/image/${p}`);
    assert.equal(r.status, 404, `${p}: 404`);
  }
  // nothing outside images/ is read, however the name is encoded: image-named files in the canvas's folder and in
  // the worktree's root, reached by encoded dot segments, all 404 (the 16-hex name rule is the only thing in the way)
  fs.writeFileSync(path.join(B.dirOf('pics'), 'escape.png'), IMG);
  fs.writeFileSync(path.join(B.wt('pics'), 'outside.png'), IMG);
  const up = path.relative(path.join(B.dirOf('pics'), 'images'), B.wt('pics')).split(path.sep).join('%2F');
  for (const p of ['pics/..%2Fescape.png', 'pics/%2E%2E%2Fescape.png', 'pics/images%2F..%2F..%2Fescape.png', `pics/${up}%2Foutside.png`]) {
    const r = await request(`${B.url}/api/canvas/image/${p}`);
    assert.equal(r.status, 404, `${p}: 404`);
  }
  // images/ itself a link to another canvas's images/: its file isn't served through it
  B.canvas('owner', MINIMAL, [IMG_FILE]);
  B.canvas('borrower');
  fs.symlinkSync(path.join(B.dirOf('owner'), 'images'), path.join(B.dirOf('borrower'), 'images'));
  assert.equal((await request(`${B.url}/api/canvas/image/owner/${IMG_FILE}`)).status, 200, "the owner's image: 200");
  assert.equal((await request(`${B.url}/api/canvas/image/borrower/${IMG_FILE}`)).status, 404, 'through a linked images/: 404');
  // a worktree off its branch isn't open for editing: its image comes from main, which lacks it
  B.canvas('strayed', MINIMAL, [IMG_FILE]);
  assert.equal((await request(`${B.url}/api/canvas/image/strayed/${IMG_FILE}`)).status, 200, 'on its branch: 200');
  B.F.g(['checkout', '-q', '-b', 'strayed-away'], B.wt('strayed'));
  assert.equal((await request(`${B.url}/api/canvas/image/strayed/${IMG_FILE}`)).status, 404, 'off its branch: 404');
  // landed and on main: from main's tree, whatever the worktree holds
  B.canvas('shipped', MINIMAL, [IMG_FILE]);
  B.F.g(['add', '-A'], B.wt('shipped'));
  B.F.g(['commit', '-qm', 'the canvas shipped'], B.wt('shipped'));
  B.F.g(['push', '-q', 'origin', 'chore-canvas-shipped:main'], B.wt('shipped'));
  B.F.g(['fetch', '-q', 'origin'], B.F.old);
  B.land('shipped');
  fs.rmSync(path.join(B.dirOf('shipped'), 'images', IMG_FILE));
  const main = await request(`${B.url}/api/canvas/image/shipped/${IMG_FILE}`);
  assert.equal(main.status, 200, "a landed canvas's image: from main");
  assert.ok(main.body.equals(IMG), "main's bytes");
  assert.equal(main.headers['x-content-type-options'], 'nosniff', 'nosniff');
  assert.equal(main.headers['cross-origin-resource-policy'], 'same-origin', 'same-origin only');
  assert.equal((await request(`${B.url}/api/canvas/image/shipped/${'c'.repeat(16)}.png`)).status, 404, 'a file main lacks: 404');
});

// ---- the guard ----

check('C7 POST /api/canvas/image passes the canvas POST guard first', async () => {
  const B = await board();
  B.canvas('guarded');
  const ok = image(GIF);
  for (const [what, status, headers] of [
    ["another page's Origin", 403, { Origin: 'http://evil.example' }],
    ['no Origin', 403, { Origin: null }],
    ['the relay mark', 403, { 'x-devteam-relay': '1' }],
    ["a View person's", 403, { 'Sec-Fetch-Site': 'same-origin', ...person('p-v', 'view') }],
    ["a form's type", 415, { 'Content-Type': 'text/plain' }],
  ]) {
    const r = await post(B, 'guarded', ok, headers);
    assert.equal(r.status, status, `${what}: ${status}`);
    assert.deepEqual(B.images('guarded'), [], `${what}: nothing written`);
  }
  const full = await post(B, 'guarded', ok, { 'Sec-Fetch-Site': 'same-origin', ...person('p-a', 'full') });
  assert.equal(full.status, 200, "a Full person's, through the gateway: 200");
  assert.deepEqual(B.images('guarded'), [`${hex16(GIF)}.gif`], 'and saved');
});

check('C12 the image paths answer only their own method', async () => {
  const B = await board();
  B.canvas('methods');
  const ok = image(IMG);
  for (const method of ['PUT', 'PATCH', 'DELETE', 'GET']) {
    const r = await request(`${B.url}/api/canvas/image?slug=methods`, { method, headers: { 'Content-Type': 'application/json', ...person('p-v', 'view') }, body: ok });
    assert.equal(r.status, 404, `${method} /api/canvas/image as a View person: 404`);
    assert.deepEqual(B.images('methods'), [], `${method}: nothing written`);
  }
  fs.mkdirSync(path.join(B.dirOf('methods'), 'images'));
  fs.writeFileSync(path.join(B.dirOf('methods'), 'images', `${hex16(IMG)}.png`), IMG);
  for (const method of ['POST', 'PUT', 'DELETE']) {
    const r = await request(`${B.url}/api/canvas/image/methods/${hex16(IMG)}.png`, { method, headers: { Origin: B.url, 'Content-Type': 'application/json' }, body: ok });
    assert.equal(r.status, 404, `${method} /api/canvas/image/<slug>/<file>: 404`);
  }
  assert.ok(fs.existsSync(path.join(B.dirOf('methods'), 'images', `${hex16(IMG)}.png`)), 'the image is still there');
  const r = await request(`${B.url}/api/canvas/image/methods/${hex16(IMG)}.png`);
  assert.equal(r.status, 200, 'and GET serves it');
});

// ---- the page against the fake ----

// The page's editing socket closed from the page's side, and gone at the fake. closePageSocket's count can't say so:
// it counts every WebSocket the page has, and the presence one, which this fake refuses, may still be connecting
// just then (kit-2000). Until the returned function is called the page opens no WebSocket (each try throws, which
// it takes as a failed connect and tries again later), so what a test does while the page is away is done while it
// is away, however slow the machine.
async function dropPage(p, fake, rec) {
  const conns = () => fake.stats().map((c) => c.conn);
  assert.equal(conns().length, 1, "the page's one editing socket");
  await p.ev("(() => { const W = window.WebSocket; const Held = function () { throw new Error('held by the test'); }; Held.prototype = W.prototype; Held.real = W; window.WebSocket = Held; })()");
  await closePageSocket(rec);
  await within(async () => conns().length === 0, "the page's editing socket gone from the server", async () => conns().join(' '));
  return () => p.ev('(() => { window.WebSocket = window.WebSocket.real; })()');
}

test('canvas page routes: C8a a page that opens while saving is paused shows the banner from welcome', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 180000 }, async (t) => {
  const { p, fake, rec, load } = await open(t, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } } });
  await live(p);
  const banner = () => shownText(p, '#banner');
  fake.pause('every');
  await load('/view/canvas/every');
  await live(p);
  // the page's live flag and the recorder's frames come over two DevTools connections, unordered
  // (kit-1866): the reloaded page's welcome is the second one the recorder holds, once it holds it
  await within(async () => welcomeCount(rec) >= 2, "the reloaded page's welcome recorded", async () => `${welcomeCount(rec)} welcomes`, 5000);
  assert.deepEqual(gotOf(rec, 'welcome')[1].m.paused, { why: 'branch-moved' }, 'the welcome says paused');
  await within(async () => (await banner()) === BANNER.paused, 'the paused banner from welcome', banner, 5000);
});

test('canvas page routes: C8b a page told paused, away while saving resumed, clears the banner at its next welcome', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 180000 }, async (t) => {
  const { p, fake, rec } = await open(t, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } } });
  await live(p);
  const banner = () => shownText(p, '#banner');
  // paused by a frame on the live socket, as a page meets it
  fake.pause('every');
  await within(async () => (await banner()) === BANNER.paused, 'the paused banner from the paused frame', banner, 5000);
  // dropped; saving resumes while it is away (no resumed frame reaches it); the next welcome says not paused
  const n = welcomeCount(rec);
  const letBack = await dropPage(p, fake, rec);
  await within(async () => (await body(p, 'live')) === 'off', 'data-live off', async () => body(p, 'live'), 5000);
  fake.resume('every');
  await letBack();
  await live(p);
  await within(async () => welcomeCount(rec) > n, 'a new welcome');
  assert.equal(gotOf(rec, 'welcome').at(-1).m.paused, undefined, 'the new welcome has no paused');
  assert.equal(gotOf(rec, 'resumed').length, 0, 'no resumed frame reached the page');
  await within(async () => (await banner()) === null, 'no banner once the welcome says not paused', banner, 5000);
});

test('canvas page routes: C10 a long resend after a restart stays at 20 edits a second', { skip: canDrive ? false : 'needs Chrome and WebSocket', timeout: 240000 }, async (t) => {
  const { p, fake, rec } = await open(t, { canvases: { every: EVERY }, images: { every: { [IMG_FILE]: IMG } } });
  await live(p);
  fake.pause('every');
  const N = 45;
  for (let i = 1; i <= N; i++) await ackOf(rec, await rename(p, rec, 'title', `n${i}`));
  await within(async () => (await kept(p)) === String(N), `${N} edits kept`, async () => `kept ${await kept(p)}`);
  fake.restart('every');
  await within(async () => welcomeCount(rec) >= 2, 'a second welcome');
  const from = afterWelcome(rec, 2);
  // the pace first, over the first N frames sent after the welcome, whatever happens after
  await within(async () => editsTimed(rec, from).length >= N, `${N} edits resent`, async () => `${editsTimed(rec, from).length} sent`, 60000);
  const sent = editsTimed(rec, from).slice(0, N);
  let most = 0;
  for (const [i, a] of sent.entries()) most = Math.max(most, sent.slice(i).filter((b) => b.ts - a.ts < 900).length);
  assert.ok(most <= 20, `at most 20 edits in any 900 ms: ${most}`);
  await within(async () => fake.doc('every').nodes.title.name === `n${N}`, 'every kept edit applied again', async () => fake.doc('every').nodes.title.name, 60000);
  assert.equal(welcomeCount(rec), 2, 'never closed and welcomed again');
  fake.resume('every');
});
