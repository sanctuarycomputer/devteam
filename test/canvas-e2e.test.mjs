// The design canvas end to end (kit-666; the design's A2, A5 and A7, and a pin): nothing here is a fake. A real
// gateway (cloud/gateway.mjs, in this process) in front of a real dashboard, which serves the hub as on a box; a
// canvas made by `canvas new` (its chore-canvas-board worktree, branch and bare origin) and seeded by `canvas apply`;
// the editor page as the dashboard serves it, under its own content policy, holding its canvas socket and its
// presence socket through the gateway. Ann and Bo are Full people@1 members and Vi a View one, each signed in with a
// session of their own, each in a Chrome of their own (their own cookie jar), on the project's name
// (<project>.box.localhost). The owner's session is the test's own client (test/lib/canvas-fake.mjs's openCanvas)
// through the same gateway.
//
// A2: each sees the other's edit within 1 s, and each other's cursor (presence@1, through the real relay) and
// selection (canvas@1's selections). A5: two edits to one property converge, every screen and canvas.json end with
// the same document, a resent edit applies once, and after a dashboard restart that reuses rev numbers every page
// reloads and ends with the file's document. A7: Vi sees edits live; Vi's edit, image upload and import are refused.
// The pin: Ann pins a layer in the page as served, the dashboard lists the thread, and the supervisor's reply shows
// on the pin.
//
// Times: a "within" is read off the machine's clock in the pages themselves (Date.now(): both pages are on one
// machine), from the edit frame the editing page sent to the first animation frame (or mutation) at which the
// seeing page shows it. On a box too loaded to show it the edit is tried again, never at a longer bound (as A6 does
// for its 1 s on disk).
//
// Ports: the hub on this file's block's first port, the dashboard on the next (lib/kit.mjs: DEVTEAM_HUB_PORT and
// DEVTEAM_PORT_BASE); the gateway on a free port.
// Run: node --test --test-concurrency=1 test/canvas-e2e.test.mjs (Chrome and Node 22 or later; else it skips)
import { after, afterEach, before, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, kit, startDashboard, threadsFixture, until as listed } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openCanvas } from './lib/canvas-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HUB = PORTS;
const P = PORTS + 1;
assert.equal(process.env.DEVTEAM_HUB_PORT, String(HUB));
process.env.DEVTEAM_HUB_RETRY_MS = '500';
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import('../cloud/gateway.mjs');
const here = path.dirname(fileURLToPath(import.meta.url));
const IMG = cliRead(fs.readFileSync, fs, path.join(here, 'fixtures/canvas/images/429be16d0a91e377.png'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = JSON.stringify;
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');
async function until(fn, what, ms = 30000, why = null) {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await fn(); err = null; } catch (e) { v = false; err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}${err ? `; last: ${err.message}` : ''}${why ? `; ${await why().catch((e) => e.message)}` : ''}`);
    await sleep(25);
  }
}

// ---- the box: a project with a canvas open for editing; the gateway's people; the dashboard ----
const SLUG = 'board';
const ART = 'docs/devteam/project/artifacts';
// the design's own policy for the editor page (the design's "Content that could run or load"), but for
// frame-ancestors, which the gateway rewrites for the box's public name
const POLICY = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
const VIEW_ONLY = { error: 'View only: you can look at everything here, but not change anything.', code: 'view-only' };
let F = null, gw = null, dash = null, ttyd = null, label = null, cookies = null, env = null, page1 = null;
const people = {};
const wt = () => path.join(F.old, '.worktrees', `chore-canvas-${SLUG}`);
const fileDoc = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(wt(), ART, SLUG, 'canvas.json'), 'utf8'));
const hubLists = async () => { try { const j = await (await fetch(`http://127.0.0.1:${HUB}/instances.json`, { headers: { 'sec-fetch-site': 'same-origin' } })).json(); return j.instances.find((x) => x.port === P)?.name ?? null; } catch { return null; } };
const startDash = async () => { dash = startDashboard(F.old, env, ['--port', String(P)]); await listed(async () => (label = await hubLists()), 'the hub, listing the dashboard'); };
before(async () => {
  if (!canDrive) return;
  F = threadsFixture('canvas-e2e');
  F.sup(['canvas', 'new', SLUG, '--title', 'Board', '--summary', 'A canvas two people draw on']);
  page1 = fileDoc().pages[0].id;
  const frame = (id, name, x, y, w, h, fill, after) => ({ op: 'add', node: { id, type: 'frame', parent: page1, name, x, y, size: { w, h }, fill, layout: { mode: 'none' } }, after });
  const ops = path.join(F.base, 'ops.json');
  fs.writeFileSync(ops, J([frame('n-card', 'Card', 0, 0, 320, 200, '#dbe4ff', null), frame('n-side', 'Side', 400, 0, 200, 300, '#d3f9d8', 'n-card')]));
  F.sup(['canvas', 'apply', SLUG, '--ops', ops]);
  // people@1's state, claimed: the owner; Ann and Bo, Full members; Vi, a View one; each signed in
  const dir = path.join(F.base, 'gateway');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const pair = crypto.generateKeyPairSync('ed25519');
  const keys = { privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }) };
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, keys.publicKey);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const row = (id, name, role = 'member', level = 'full') => ({ id, name, role, level, methods: role === 'owner' ? [] : [{ id: `m-${id}`, type: 'passkey', key: `${id}-key`, label: 'passkey 1', added_at: iso, last_used: null, data: {} }], pushSubs: [], added_at: iso, last_seen: null, notices: [], rev: 1 });
  Object.assign(people, { owner: row('p-owner', 'Olive Owner', 'owner'), ann: row('p-ann', 'Ann Lee'), bo: row('p-bo', 'Bo Park'), vi: row('p-vi', 'Vi Moss', 'member', 'view') });
  const toks = Object.fromEntries(Object.keys(people).map((k) => [k, crypto.randomBytes(32)]));
  const passkeys = [{ id: 'owner-key', rp: 'box.localhost' }];
  fs.writeFileSync(path.join(dir, 'state.json'), J({
    passkeys, claimHash: null, pushSubs: [], threadKey: keys, people: Object.values(people),
    sessions: [{ hash: u(sha(toks.owner)), method: 'owner-key', at: now, expires: now + 86400e3 }],
    peopleSessions: Object.keys(people).filter((k) => k !== 'owner').map((k) => ({ hash: u(sha(toks[k])), person: people[k].id, method: people[k].methods[0].id, at: now, expires: now + 86400e3 })),
    peopleStamp: u(sha(`devteam-people-stamp-v1\n${passkeys.map((p) => p.id).sort().join('\n')}`)),
  }), { mode: 0o600 });
  cookies = Object.fromEntries(Object.entries(toks).map(([k, v]) => [k, u(v)]));
  const port = await new Promise((r) => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const ttydPage = path.join(F.base, 'ttyd.html');
  fs.writeFileSync(ttydPage, 'ttyd');
  const uploadsDir = path.join(F.base, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  ttyd = http.createServer((q, r) => r.end('ttyd'));
  await new Promise((r) => ttyd.listen(0, '127.0.0.1', r));
  const g = G.createGateway({ publicUrl: `http://box.localhost:${port}`, dir, ttydPort: ttyd.address().port, ttydPage, uploadsDir, log: () => {} });
  await new Promise((r) => g.server.listen(port, '127.0.0.1', r));
  gw = { g, port };
  env = F.env({ DEVTEAM_PUBLIC_URL: `http://box.localhost:${port}`, DEVTEAM_GATEWAY_THREAD_KEY: pub, DEVTEAM_HELLO_MS: '1000' });
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'TMUX', 'TMUX_PANE']) delete env[k];
  await startDash();
}, { timeout: 180000 });
const chromes = [];
const clients = new Set();
after(async () => {
  for (const c of clients) c.destroy();
  for (const c of chromes) await c.close();
  await dash?.stop();
  if (gw) { gw.g.server.closeAllConnections?.(); await new Promise((r) => gw.g.server.close(r)); }
  if (ttyd) { ttyd.closeAllConnections?.(); await new Promise((r) => ttyd.close(r)); }
  // F.done() would kill the fixture's tmux server: this file starts none, so its folders are removed instead
  if (F) { const tmuxDir = F.env({}).TMUX_TMPDIR; fs.rmSync(F.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); fs.rmSync(tmuxDir, { recursive: true, force: true }); }
});
const site = () => `http://${label}.box.localhost:${gw.port}`;

// ---- the people's browsers and pages ----
// In every page: each frame of each WebSocket, both ways, parsed, with its time and socket (__frames); the sockets
// (__socks); each fetch's URL and time (__fetches); each content-policy violation (__violations); and
// __watch(key, expr), which keeps the time of the first animation frame or mutation at which expr is true.
const WATCH = `(() => {
  window.__frames = [];
  window.__socks = [];
  window.__fetches = [];
  window.__violations = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(e.violatedDirective + ' ' + e.blockedURI));
  const Real = window.WebSocket;
  const send = Real.prototype.send;
  Real.prototype.send = function (d) { try { window.__frames.push({ dir: 'out', url: this.url, at: Date.now(), m: JSON.parse(d) }); } catch {} return send.call(this, d); };
  window.WebSocket = new Proxy(Real, { construct(T, a) { const ws = new T(...a); window.__socks.push(ws); ws.addEventListener('message', (e) => { try { window.__frames.push({ dir: 'in', url: ws.url, at: Date.now(), m: JSON.parse(e.data) }); } catch {} }); return ws; } });
  const f = window.fetch;
  window.fetch = function (r, ...a) { window.__fetches.push({ url: String(r?.url ?? r), at: Date.now() }); return f.call(this, r, ...a); };
  window.__seen = {};
  window.__watch = (key, expr) => {
    const fn = new Function('return (' + expr + ')');
    let mo = null;
    const look = () => { if (window.__seen[key]) return; let v = false; try { v = fn(); } catch {} if (v) { window.__seen[key] = Date.now(); mo?.disconnect(); } };
    mo = new MutationObserver(look);
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const frame = () => { look(); if (!window.__seen[key]) requestAnimationFrame(frame); };
    frame();
  };
})();`;
const browsers = {};
async function browser(who) {
  if (browsers[who]) return browsers[who];
  const chrome = await openChrome();
  chromes.push(chrome);
  const X = { chrome, pages: new Set() };
  // the session cookie on the box's name and every name under it
  const p0 = await chrome.newPage();
  await p0.send('Network.enable');
  await p0.send('Network.setCookie', { name: 'devteam_session', value: cookies[who], domain: '.box.localhost', path: '/', httpOnly: true });
  p0.close();
  browsers[who] = X;
  return X;
}
async function page(who, route = `/view/canvas/${SLUG}`) {
  const X = await browser(who);
  const p = await X.chrome.newPage();
  X.pages.add(p);
  p.who = who;
  p.shut = async () => { X.pages.delete(p); try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {} p.close(); };
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Network.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  await p.send('Page.navigate', { url: `${site()}${route}` });
  return p;
}
afterEach(async () => {
  for (const X of Object.values(browsers)) for (const p of [...X.pages]) await p.shut();
  for (const c of clients) c.destroy();
  clients.clear();
});
const body = (p, key) => p.ev(`document.body?.dataset[${J(key)}] ?? null`);
// the page on both its sockets, its level known
const live = (p, level = 'full') => until(async () => (await body(p, 'live')) === 'on' && (await body(p, 'level')) === level && p.ev("window.__frames.some((f) => f.dir === 'in' && f.url.split('?')[0].endsWith('/presence') && f.m.t === 'people')"), `${p.who}: the page live on the canvas and on presence, as ${level}`, 60000);
const frames = (p, from = 0) => p.ev(`window.__frames.slice(${from})`);
const frameCount = (p) => p.ev('window.__frames.length');
const onCanvas = (f) => f.url.split('?')[0].endsWith('/canvas');
const onPresence = (f) => f.url.split('?')[0].endsWith('/presence');
const watch = (p, key, expr) => p.ev(`window.__watch(${J(key)}, ${J(expr)})`);
const seen = (p, key) => p.ev(`window.__seen[${J(key)}] ?? null`);
const nameShown = (id, value) => `document.querySelector('#layers .layer[data-node="${id}"] .nm')?.textContent === ${J(value)}`;
// a layer renamed in the Properties panel as a person does it: its row clicked, the name typed, Enter
async function typeName(p, id, value) {
  await p.click(`#layers .layer[data-node="${id}"]`);
  await until(async () => (await p.ev(`document.querySelector('#layers .layer[data-node="${id}"]')?.getAttribute('aria-selected')`)) === 'true', `${p.who}: ${id}'s row selected`, 10000);
  assert.equal(await p.ev(`(() => { const e = document.querySelector('#props [data-prop="name"]'); if (!e) return false; e.focus(); e.select(); return document.activeElement === e; })()`), true, `${p.who}: ${id}'s Name field focused`);
  await p.type(value);
}
async function enter(p) {
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r', unmodifiedText: '\r' });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
// the page's edit frame for `id`'s name set to `value`, once sent
const sentEdit = (p, id, value, from = 0) => until(async () => (await frames(p, from)).find((f) => f.dir === 'out' && onCanvas(f) && f.m.t === 'edit' && J(f.m.ops) === J([{ op: 'set', id, prop: 'name', value }])), `${p.who}: the edit naming ${id} ${value} sent`, 10000);
// what a page draws, node by node (its Layers name and its box's left, top, width and height), with its
// rev, saved, pending and kept; and the same read from a document
const SCREEN = `(() => { const o = {}; for (const e of document.querySelectorAll('#surface [data-id]')) o[e.dataset.id] = { name: document.querySelector('#layers .layer[data-node="' + e.dataset.id + '"] .nm')?.textContent ?? null, l: e.style.left, t: e.style.top, w: e.style.width, h: e.style.height }; const d = document.body.dataset; return { rev: d.rev, saved: d.saved, pending: d.pending, kept: d.kept, nodes: o }; })()`;
const docScreen = (d) => Object.fromEntries(Object.entries(d.nodes).map(([id, n]) => [id, { name: n.name, l: `${n.x}px`, t: `${n.y}px`, w: `${n.size.w}px`, h: `${n.size.h}px` }]));
// every page settled (nothing pending or kept, saved at its rev) on the file's rev and drawing the file's document
async function sameAsFile(pages, what, ms = 30000) {
  const now = async () => ({ file: (() => { const d = fileDoc(); return { rev: String(d.rev), nodes: docScreen(d) }; })(), pages: await Promise.all(pages.map((p) => p.ev(SCREEN))) });
  await until(async () => { const s = await now(); return s.pages.every((x) => x.pending === '0' && x.kept === '0' && x.saved === x.rev && x.rev === s.file.rev && J(x.nodes) === J(s.file.nodes)); }, what, ms, async () => J(await now()));
}
// the other person's conn on the page's own spot (presence@1: a move is drawn only then)
const onMySpot = (p, id) => until(async () => {
  const all = await frames(p);
  const at = all.findLastIndex((f) => f.dir === 'out' && onPresence(f) && f.m.t === 'here');
  const mine = at < 0 ? null : all[at];
  // only a people that came after that here (an older one may be from before a reconnect)
  const ppl = all.slice(at + 1).filter((f) => f.dir === 'in' && onPresence(f) && f.m.t === 'people').at(-1);
  const e = ppl?.m.people.find((x) => x.id === id);
  return !!mine && !!e && e.conns.some((c) => c.visible === true && ['page', 'tab', 'peek', 'art'].every((k) => c.at[k] === mine.m.at[k]));
}, `${p.who}: ${id} on the page's spot`, 30000);
const nodeBox = (p, id) => p.ev(`(() => { const e = document.querySelector('#surface [data-id="${id}"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
const cursorOf = (p, person) => p.ev(`(() => { const c = [...document.querySelectorAll('#others .cursor[data-person="${person}"]')].find((e) => e.getClientRects().length > 0); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, k: c.dataset.k, name: c.querySelector('.cursor-name')?.textContent ?? null }; })()`);
const selsOf = (p, person) => p.ev(`[...document.querySelectorAll('#others .others-sel[data-person="${person}"]')].filter((e) => e.getClientRects().length > 0).map((e) => ({ node: e.dataset.node, tag: e.querySelector('.tag')?.textContent ?? null }))`);
// a request as the page's own code sends one, through the gateway: its status and its body, parsed (else its text)
const post = (p, route, b) => p.ev(`fetch(${J(route)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${J(J(b))} }).then(async (r) => { const t = await r.text(); let j = t; try { j = JSON.parse(t); } catch {} return { status: r.status, body: j }; })`);

// One edit seen on the other page within 1 s of being sent: tried again (a new name each time) on a box too loaded
// to show it, never at a longer bound. The times of every try, for the message.
async function seenWithin(from, to, id, names) {
  const took = [];
  for (const value of names) {
    const key = `${id}=${value}`;
    await watch(to, key, nameShown(id, value));
    const n0 = await frameCount(from);
    await typeName(from, id, value);
    await enter(from);
    const sent = (await sentEdit(from, id, value, n0)).at;
    const at = await until(() => seen(to, key), `${to.who} sees ${from.who}'s ${value}`, 15000);
    took.push(at - sent);
    if (at - sent <= 1000) return took;
  }
  assert.fail(`${from.who}'s edit on ${to.who}'s page: ${took.join(', ')} ms (at most 1000 ms, any try)`);
}

// ---- A2 ----

test('canvas A2: two people through the gateway on one canvas each see the other\'s edit within 1 s, and each other\'s cursor and selection through the real presence relay', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async () => {
  const ann = await page('ann');
  const bo = await page('bo');
  await live(ann);
  await live(bo);
  // both sockets of each page go to the gateway on the project's name, never to the dashboard's own port
  for (const p of [ann, bo]) {
    const urls = [...new Set(await p.ev("window.__socks.map((w) => w.url.split('?')[0])"))].sort();
    assert.deepEqual(urls, [`ws://${label}.box.localhost:${gw.port}/canvas`, `ws://${label}.box.localhost:${gw.port}/presence`], `${p.who}'s sockets`);
  }
  // E1: each sees the other's edit within 1 s
  const a = await seenWithin(ann, bo, 'n-card', ['Ann 1', 'Ann 2', 'Ann 3']);
  const b = await seenWithin(bo, ann, 'n-side', ['Bo 1', 'Bo 2', 'Bo 3']);
  console.log(`# A2 edit times: Ann to Bo ${a.join(', ')} ms; Bo to Ann ${b.join(', ')} ms`);
  // C1: cursors, over presence through the gateway, anchored to the layer under the pointer
  await onMySpot(bo, people.ann.id);
  await onMySpot(ann, people.bo.id);
  for (const [from, to, person, id, fx, fy] of [[ann, bo, people.ann, 'n-card', 0.3, 0.7], [bo, ann, people.bo, 'n-side', 0.6, 0.25]]) {
    const box = await nodeBox(from, id);
    const pt = { x: Math.round(box.l + fx * box.w), y: Math.round(box.t + fy * box.h) };
    const f = { x: (pt.x - box.l) / box.w, y: (pt.y - box.t) / box.h };
    const n0 = await frameCount(to);
    await from.move(pt.x, pt.y);
    let last = null, want = null;
    await until(async () => {
      last = await cursorOf(to, person.id);
      const tb = await nodeBox(to, id);
      want = { x: tb.l + f.x * tb.w, y: tb.t + f.y * tb.h };
      return !!last && last.k === id && last.name === person.name && Math.abs(last.x - want.x) <= 2 && Math.abs(last.y - want.y) <= 2;
    }, `${person.name}'s cursor on ${to.who}'s page at ${id} (${fx}, ${fy})`, 15000, async () => `cursor ${J(last)}, want ${J(want)}`);
    assert.ok((await frames(to, n0)).some((x) => x.dir === 'in' && onPresence(x) && x.m.t === 'move'), `${to.who}'s page got the move on its presence socket`);
  }
  // S1: selections, each shown on the other's page, tagged with the selector's name
  await until(async () => J(await selsOf(bo, people.ann.id)) === J([{ node: 'n-card', tag: people.ann.name }]), "Ann's selection of n-card on Bo's page", 15000, async () => J(await selsOf(bo, people.ann.id)));
  await until(async () => J(await selsOf(ann, people.bo.id)) === J([{ node: 'n-side', tag: people.bo.name }]), "Bo's selection of n-side on Ann's page", 15000, async () => J(await selsOf(ann, people.bo.id)));
  await sameAsFile([ann, bo], 'both pages and canvas.json end with the same document');
});

// ---- A5 ----

test('canvas A5: two edits to one property converge, every screen and canvas.json end with the same document, a resent edit applies once, and after a dashboard restart that reuses rev numbers every page reloads and ends with the file\'s document', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async () => {
  const ann = await page('ann');
  const bo = await page('bo');
  await live(ann);
  await live(bo);
  // V1: two edits to one property, sent at once: both applied, and both pages and the file end with the later
  await typeName(ann, 'n-side', 'From Ann');
  await typeName(bo, 'n-side', 'From Bo');
  const [na, nb] = [await frameCount(ann), await frameCount(bo)];
  await Promise.all([enter(ann), enter(bo)]);
  const ea = await sentEdit(ann, 'n-side', 'From Ann', na);
  const eb = await sentEdit(bo, 'n-side', 'From Bo', nb);
  const ackOf = async (p, e, from) => until(async () => (await frames(p, from)).find((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'ops' && f.m.ack?.client === e.m.client && f.m.ack?.seq === e.m.seq), `${p.who}'s edit acked`, 10000);
  const [aa, ab] = [await ackOf(ann, ea, na), await ackOf(bo, eb, nb)];
  assert.notEqual(aa.m.rev, ab.m.rev, 'two edits, two revs');
  await sameAsFile([ann, bo], 'V1: both pages and canvas.json end with the same document');
  assert.equal(fileDoc().nodes['n-side'].name, aa.m.rev > ab.m.rev ? 'From Ann' : 'From Bo', 'V1: the later edit (the higher rev) is what all of them hold');
  // V2: a resent edit applies once: Ann's page's socket sends her edit again, as the same client and seq
  const rev0 = fileDoc().rev;
  const [a0, b0] = [await frameCount(ann), await frameCount(bo)];
  await ann.ev(`(() => { const s = window.__socks.filter((w) => w.url.split('?')[0].endsWith('/canvas') && w.readyState === 1).at(-1); s.send(${J(J(ea.m))}); return true; })()`);
  const re = await until(async () => (await frames(ann, a0)).find((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'ops' && f.m.ack?.client === ea.m.client && f.m.ack?.seq === ea.m.seq), 'V2: the resent edit acked again', 10000);
  assert.deepEqual([re.m.rev, re.m.ops], [rev0, []], 'V2: acked again at the same rev, with no ops: not applied');
  await sleep(1000);
  assert.deepEqual((await frames(bo, b0)).filter((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'ops'), [], 'V2: Bo got nothing for it');
  assert.equal(fileDoc().rev, rev0, 'V2: the file\'s rev unchanged');
  // R1: an edit acked and not yet written (another git holds the worktree's index.lock, so the write waits), then
  // the dashboard killed: the next one starts from the last saved rev, so the rev Ann's edit had is used again
  const lock = path.join(F.old, '.git/worktrees', `chore-canvas-${SLUG}`, 'index.lock');
  fs.writeFileSync(lock, '');
  let locked = true;
  try {
    await typeName(ann, 'n-card', 'Lost then resent');
    const n0 = await frameCount(ann);
    await enter(ann);
    const lost = await sentEdit(ann, 'n-card', 'Lost then resent', n0);
    const acked = await ackOf(ann, lost, n0);
    process.kill(dash.p.pid, 'SIGKILL');
    const late = Date.now() - acked.at;
    await dash.stop();
    // the save waits 5 s for another git's index.lock, then keeps the edit in run/ (canvas@1's paused): a kill after
    // that is a box too slow for this check, never a product fault, and says so
    assert.ok(late < 4500, `R1: the dashboard killed ${late} ms after Ann's ack: past the save's 5 s wait for index.lock, so the edit may be kept and the rev not reused (a box too slow for this check)`);
    assert.ok(fileDoc().rev < acked.m.rev, `R1: rev ${acked.m.rev} acked, not on disk (canvas.json at ${fileDoc().rev})`);
    assert.notEqual(fileDoc().nodes['n-card'].name, 'Lost then resent', 'R1: the lost edit is not in canvas.json');
    fs.rmSync(lock);
    locked = false;
    // Ann's page held offline until the rev is used again by someone else
    await ann.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    const [w0a, w0b] = [await frameCount(ann), await frameCount(bo)];
    const docs0 = { ann: await ann.ev('window.__fetches.length'), bo: await bo.ev('window.__fetches.length') };
    const sessions0 = (await frames(ann)).filter((f) => onCanvas(f) && f.m.t === 'welcome').map((f) => f.m.session);
    await startDash();
    let c = null;
    await until(async () => { c = await openCanvas(`http://127.0.0.1:${gw.port}`, { slug: SLUG, host: `${label}.box.localhost:${gw.port}`, headers: { cookie: `devteam_session=${cookies.owner}` } }); clients.add(c); return c.status === 101; }, 'the owner on the restarted canvas, through the gateway', 30000);
    const welcome = c.messages.find((m) => m.t === 'welcome');
    assert.ok(welcome.rev < acked.m.rev, `R1: the new session starts below Ann's rev (${welcome.rev} < ${acked.m.rev})`);
    assert.ok(!sessions0.includes(welcome.session), 'R1: a new session id');
    c.send({ t: 'edit', client: 'owner00000000000', seq: 1, ops: [{ op: 'set', id: 'n-side', prop: 'name', value: 'Reused' }] });
    const reused = await c.next((m) => m.t === 'ops' && m.ack?.client === 'owner00000000000', 10000);
    assert.equal(reused.rev, acked.m.rev, `R1: the owner's edit takes rev ${acked.m.rev} again, Ann's lost edit's`);
    await ann.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    // R2: every page reloads the document and ends with the file's, Ann's lost edit resent and in it
    await sameAsFile([ann, bo], 'R2: both pages and canvas.json end with the same document after the restart', 45000);
    const d = fileDoc();
    assert.deepEqual([d.nodes['n-card'].name, d.nodes['n-side'].name], ['Lost then resent', 'Reused'], 'R2: Ann\'s resent edit and the owner\'s, both in the file');
    for (const [p, w0] of [[ann, w0a], [bo, w0b]]) {
      const w = (await frames(p, w0)).filter((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'welcome');
      assert.ok(w.length >= 1 && w.every((f) => f.m.session === welcome.session), `R2: ${p.who}'s page welcomed by the new session`);
      const docs = (await p.ev('window.__fetches')).slice(docs0[p.who]).filter((x) => x.url.split('?')[0].endsWith('/api/canvas/doc'));
      assert.ok(docs.length >= 1 && docs.some((x) => x.at >= w[0].at), `R2: ${p.who}'s page read the document again after the new session's welcome`);
    }
    const resent = (await frames(ann, w0a)).filter((f) => f.dir === 'out' && onCanvas(f) && f.m.t === 'edit' && f.m.client === lost.m.client && f.m.seq === lost.m.seq);
    assert.ok(resent.length >= 1, "R2: Ann's page resent her lost edit, as the same client and seq");
  } finally {
    if (locked) fs.rmSync(lock, { force: true });
    // a check that failed while the dashboard was down: start it again, so the tests after this one fail only on their own
    if (dash.p.exitCode !== null || dash.p.signalCode !== null) await startDash().catch((e) => console.log(`# the dashboard, started again after A5: ${e.message}`));
  }
});

// ---- A7 ----

test('canvas A7: a View person sees edits live, and their edit, image upload and import are refused (import by the gateway\'s refusal of every View POST, since the import route comes in M3)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async () => {
  const ann = await page('ann');
  const vi = await page('vi');
  await live(ann);
  await live(vi, 'view');
  // W1: Vi sees Ann's edit live
  await watch(vi, 'w1', nameShown('n-card', 'For Vi to see'));
  const n0 = await frameCount(ann);
  await typeName(ann, 'n-card', 'For Vi to see');
  await enter(ann);
  const sent = (await sentEdit(ann, 'n-card', 'For Vi to see', n0)).at;
  const at = await until(() => seen(vi, 'w1'), "Vi sees Ann's edit", 15000);
  assert.ok(at - sent <= 2000, `W1: Vi saw it ${at - sent} ms after it was sent (at most 2000)`);
  await sameAsFile([ann, vi], 'W1: both pages on the file\'s document');
  // W2: Vi's edit, made in the panel as a Full person would: refused as View, said so, and nowhere applied
  const doc0 = fileDoc();
  const a0 = await frameCount(ann);
  const v0 = await frameCount(vi);
  await typeName(vi, 'n-card', 'By Vi');
  await enter(vi);
  const ve = await sentEdit(vi, 'n-card', 'By Vi', v0);
  const no = await until(async () => (await frames(vi, v0)).find((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'refused' && f.m.seq === ve.m.seq), "W2: Vi's edit answered", 10000);
  assert.deepEqual([no.m.client, no.m.why], [ve.m.client, 'view'], 'W2: refused as View');
  await until(async () => (await vi.ev('document.body.innerText')).includes('You can watch this canvas but not change it.'), 'W2: Vi\'s page says why', 10000);
  await sameAsFile([ann, vi], "W2: Vi's page back on the file's document");
  assert.deepEqual(fileDoc(), doc0, 'W2: canvas.json unchanged');
  assert.deepEqual((await frames(ann, a0)).filter((f) => f.dir === 'in' && onCanvas(f) && f.m.t === 'ops'), [], 'W2: Ann got no edit of Vi\'s');
  // W3: Vi's image upload, refused by the gateway; Ann's, the same request, taken
  const images = () => { try { return fs.readdirSync(path.join(wt(), ART, SLUG, 'images')); } catch { return []; } };
  const img = { name: 'dot.png', data: IMG.toString('base64') };
  const up = await post(vi, `/api/canvas/image?slug=${SLUG}`, img);
  assert.deepEqual([up.status, up.body], [403, VIEW_ONLY], "W3: Vi's image upload refused by the gateway, as View");
  assert.deepEqual(images(), [], 'W3: no image saved');
  const upAnn = await post(ann, `/api/canvas/image?slug=${SLUG}`, img);
  assert.deepEqual([upAnn.status, upAnn.body], [200, { src: 'images/429be16d0a91e377.png' }], "W3: Ann's, the same request, taken");
  // W4: Vi's import, refused by the gateway; Ann's is not refused so
  const imp = await post(vi, `/api/canvas/import?slug=${SLUG}`, { key: 'abcdefghij' });
  assert.deepEqual([imp.status, imp.body], [403, VIEW_ONLY], "W4: Vi's import refused by the gateway, as View");
  const impAnn = await post(ann, `/api/canvas/import?slug=${SLUG}`, { key: 'abcdefghij' });
  assert.notEqual(impAnn.status, 403, `W4: Ann's import is not refused so (${impAnn.status})`);
  await sameAsFile([ann, vi], 'both pages and canvas.json end with the same document');
});

// ---- the pin ----

test("canvas e2e: a Full person's pin on a layer, in the page as served under its own content policy, is a thread the dashboard lists, and the supervisor's reply shows on the pin", { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async () => {
  const ann = await page('ann');
  await live(ann);
  // N1: the page as served, under the editor's own policy (frame-ancestors aside, which the gateway sets)
  const csp = await ann.ev("fetch(location.href).then((r) => r.headers.get('content-security-policy'))");
  // kit-1783 (apps@1 Serving): in the tree the page is the dashboard build's /view/canvas/, so its
  // script-src is 'self' and the build's hashes for that route
  const built = JSON.parse(cliRead(fs.readFileSync, fs, path.join(kit, 'apps', 'dashboard', 'csp-hashes.json'), 'utf8')).pages['/view/canvas/'];
  const policy = POLICY.replace("script-src 'self' 'unsafe-inline'", `script-src 'self'${built.map((h) => ` '${h}'`).join('')}`);
  assert.equal(csp.split('; ').filter((d) => !d.startsWith('frame-ancestors')).join('; '), policy, "N1: the page's content policy");
  assert.deepEqual(csp.split('; ').filter((d) => d.startsWith('frame-ancestors')), [`frame-ancestors 'self' http://box.localhost:${gw.port}`], "N1: its frame-ancestors, as the gateway sets it for the box's name");
  // N2: Ann pins n-card with the Comment tool
  await until(() => ann.ev("(() => { const e = document.getElementById('pinTool'); return !!e && !e.closest('[hidden]') && e.getClientRects().length > 0; })()"), "N2: Ann's Comment tool", 15000);
  await ann.click('#pinTool');
  await ann.click('#surface [data-id="n-card"]');
  await until(() => ann.ev("!!document.querySelector('#pinCard #pinText')"), "N2: the new pin's card", 10000);
  await ann.ev("document.getElementById('pinText').focus()");
  await ann.send('Input.insertText', { text: 'Can the card say the total?' });
  await ann.click('#pinSend');
  const listedNow = () => JSON.parse(F.sup(['thread', 'list', '--json'])).find((x) => x.subject?.slug === SLUG && x.turns?.length > 0);
  const th = await until(listedNow, 'N2: the thread made', 20000);
  assert.deepEqual(th.subject, { kind: 'artifact', slug: SLUG, at: `chore-canvas-${SLUG}`, anchor: { node: 'n-card' } }, "N2: the thread's subject, an artifact note on n-card");
  assert.deepEqual(th.turns.map((x) => [x.person?.id, x.text]), [[people.ann.id, 'Can the card say the total?']], "N2: its first turn, Ann's words");
  // N3: the dashboard lists it, in its Threads panel, as Ann opens it through the gateway
  const d = await page('ann', '/#overview?th=threads');
  await until(() => d.ev(`!!document.querySelector('[data-tl-open="${th.id}"]')`), "N3: the thread in the dashboard's Threads panel", 30000);
  // N4: the supervisor replies; the pin's card shows the reply
  F.sup(['thread', 'reply', th.id, 'Done: the card says the total.']);
  await ann.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await ann.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(() => ann.ev("document.getElementById('pinCard').hidden"), 'N4: the card closed', 10000);
  await ann.click(`#pins .pin[data-thread="${th.id}"]`);
  const turns = () => ann.ev("[...document.querySelectorAll('#pinCard .turn')].map((e) => ({ who: e.querySelector('.who')?.textContent ?? '', text: e.querySelector('.text')?.textContent ?? '' }))");
  await until(async () => (await turns()).some((x) => x.who === 'The supervisor' && x.text === 'Done: the card says the total.'), "N4: the supervisor's reply on the pin", 20000, async () => J(await turns()));
  assert.deepEqual(await ann.ev('window.__violations'), [], 'no content-policy violation on the page');
});
