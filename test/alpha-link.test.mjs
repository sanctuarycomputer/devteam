// kit-964 (alpha@1 step 6, design kit-package-dist D8): a small "Try the alpha" link to /next/ on the stable
// pages, shown only when the server's status says the alpha is on and its install verified: the
// dashboard's page bar (index.html's html-pagebar, read from GET /api/alpha) and the hub's header
// (hub.html, read from GET /alpha.json), on the laptop hub a project's dashboard starts and on a gateway.
// Off (the project's setting alpha: false on main; DEVTEAM_ALPHA=0 for the gateway) or unverified (an
// install whose record says provenance_ok false; a gateway folder whose record isn't verified): no link.
// The installs are test/fixtures/kit-install's trees holding test/fixtures/alpha-build's exports, as
// test/alpha-hub-route.test.mjs and test/gateway-alpha.test.mjs make them. Every server runs with a
// scratch HOME, ports in this file's block or free ones (never 4320), and every DEVTEAM_* of the shell
// unset (test/lib/kit.mjs). Checks are numbered as in the ticket's spec (L1 to L6).
// Ports: +50 the dashboard's hub (the dashboard itself on a free port), +2 the gateways' hub port,
// where nothing listens (their hub page's list fails; the link is read before it).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PORTS, HARNESS_ENV, testDir, bareProject, dashboardOnFreePort, until, freePort } from './lib/kit.mjs';
import { canDrive, openChrome, cleanup } from './lib/chrome.mjs';

const HUB = PORTS + 50;
const GW_HUB = PORTS + 2;
const NAME = ['@sanctuarycomputer', 'devteam'];
const INSTALLS = path.join(testDir, 'fixtures', 'kit-install', 'kit-link');
const GOOD = '0.101.0-63959e27d616';
const PROVENANCE_FALSE = '0.99.0-d12588c848a5';
const UNVERIFIED = '0.100.0-2adfe5123521';
const TEXT = 'Try the alpha';

// lib/kit.mjs drops every DEVTEAM_* of the shell but its HARNESS_ENV ones and sets these switches of its
// own (test/lib/kit.mjs:31-77); this file adds only OWN. L0 checks nothing else is there, so a variable
// of the shell that lib/kit.mjs failed to drop shows.
const KIT_SET = ['DEVTEAM_BOX', 'DEVTEAM_CSWAP', 'DEVTEAM_SUPERVISOR_UP', 'DEVTEAM_MEMORY_RECORD', 'DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'];
const AT_IMPORT = Object.keys(process.env).filter((k) => k.startsWith('DEVTEAM_'));
const OWN = ['DEVTEAM_HUB_PORT', 'DEVTEAM_GATEWAY_DIR', 'DEVTEAM_DATA_WAIT_MS', 'DEVTEAM_ALPHA_DIR', 'DEVTEAM_ALPHA'];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-alpha-link-'));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
process.env.HOME = scratch('home');
process.env.DEVTEAM_HUB_PORT = String(GW_HUB);
process.env.DEVTEAM_GATEWAY_DIR = scratch('gateway');
for (const k of ['DEVTEAM_ALPHA', 'DEVTEAM_ALPHA_DIR', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS', 'DEVTEAM_PUBLIC_URL']) delete process.env[k];
const G = await import('../cloud/gateway.mjs');
const later = [];
after(async () => {
  for (const f of later.reverse()) { try { await f(); } catch {} }
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

function ask(port, p, { host = `127.0.0.1:${port}`, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method: 'GET', headers: { host, ...(cookie ? { cookie } : {}) } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {} resolve({ status: res.statusCode, json }); });
    });
    r.on('error', reject);
    r.setTimeout(60000, () => r.destroy(new Error(`GET ${p}: no answer in 60 s`)));
    r.end();
  });
}
// a status route says want (a state is kept 2 s)
async function says(s, want, what) {
  let last;
  await until(async () => { try { last = (await ask(s.port, s.status, s)).json; } catch {} return JSON.stringify(last) === JSON.stringify(want); }, `${what}: ${s.status} to say ${JSON.stringify(want)}`).catch(() => assert.deepEqual(last, want, `${what}: ${s.status}`));
}

// ---- the project: its kit (this checkout's pages), an install made current, the setting -------------
function alphaProject() {
  const root = bareProject(scratch('project'), 'alpha');
  const env = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  execFileSync('git', ['add', '-A'], { cwd: root });
  execFileSync('git', ['commit', '-qm', 'project'], { cwd: root, env: { ...process.env, ...env } });
  const K = path.join(root, 'docs', 'devteam', '.kit');
  fs.mkdirSync(K);
  for (const v of [GOOD, PROVENANCE_FALSE]) fs.cpSync(path.join(INSTALLS, v), path.join(K, v), { recursive: true });
  for (const app of ['dashboard', 'hub']) fs.cpSync(path.join(testDir, 'fixtures', 'alpha-build', app, 'out'), path.join(K, GOOD, 'node_modules', ...NAME, 'docs', 'devteam', 'alpha', app), { recursive: true });
  fs.symlinkSync(GOOD, path.join(K, 'current'));
  return { root, K, env };
}
function setAlpha(P, on) {
  const f = path.join(P.root, 'docs', 'devteam', 'project', 'settings.md');
  const text = fs.readFileSync(f, 'utf8');
  const m = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
  fs.writeFileSync(f, text.replace(m[0], () => `\`\`\`json devteam\n${JSON.stringify({ ...JSON.parse(m[1]), alpha: on }, null, 2)}\n\`\`\``));
  execFileSync('git', ['add', '-A', 'docs/devteam/project/settings.md'], { cwd: P.root });
  // --allow-empty: a restore to the value main already has is no change
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `alpha ${on}`], { cwd: P.root, env: { ...process.env, ...P.env } });
}
function makeCurrent(P, v) {
  fs.rmSync(path.join(P.K, 'current'));
  fs.symlinkSync(v, path.join(P.K, 'current'));
}

// ---- a gateway on a localhost name, claimed with a software passkey: { port, box, origin, cookie } ----
function cbor(v) {
  const head = (mt, x) => (x < 24 ? Buffer.from([(mt << 5) | x]) : x < 256 ? Buffer.from([(mt << 5) | 24, x]) : Buffer.from([(mt << 5) | 25, x >> 8, x & 255]));
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
const u = (b) => Buffer.from(b).toString('base64url');
function passkey(opts, origin) {
  const { publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
  const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
  const ad = Buffer.concat([crypto.createHash('sha256').update(opts.rp.id).digest(), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
  return { rawId: u(id), clientDataJSON: u(cd), attestationObject: u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
}
// the gateway's alpha folder: one of kit-install's trees with the hub export
function alphaFolder(tree) {
  const dir = path.join(scratch(`alpha-${tree}`), 'install');
  fs.cpSync(path.join(INSTALLS, tree), dir, { recursive: true });
  fs.cpSync(path.join(testDir, 'fixtures', 'alpha-build', 'hub', 'out'), path.join(dir, 'node_modules', ...NAME, 'docs', 'devteam', 'alpha', 'hub'), { recursive: true });
  return dir;
}
async function gateway(name, env) {
  const port = await freePort();
  const origin = `http://box.localhost:${port}`;
  const ttydPage = path.join(tmp, `${name}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'ttyd');
  const uploadsDir = path.join(tmp, `${name}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const gw = G.createGateway({ publicUrl: origin, dir: path.join(process.env.DEVTEAM_GATEWAY_DIR, name), ttydPort: await freePort(), ttydPage, uploadsDir, log: (m) => logs.push(m), env });
  await new Promise((r) => gw.server.listen(port, '127.0.0.1', r));
  later.push(() => new Promise((r) => { gw.server.closeAllConnections?.(); gw.server.close(r); }));
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  assert.ok(token, `${name}: a claim link in its log`);
  const box = new URL(origin).host;
  let flow = '';
  let cookie = '';
  const post = (route, body) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: route, headers: { host: box, origin, 'content-type': 'application/json', ...(flow ? { cookie: flow } : {}) } }, (res) => {
      for (const c of res.headers['set-cookie'] ?? []) {
        if (/^(?:__Host-)?devteam_flow=/.test(c)) flow = /;\s*Max-Age=0\b/i.test(c) ? '' : c.split(';')[0];
        if (c.startsWith('devteam_session=')) cookie = c.split(';')[0];
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null') }));
    });
    r.on('error', reject);
    r.end(JSON.stringify(body));
  });
  const o = await post('/auth/claim/options', { token });
  assert.equal(o.status, 200, `${name}: claim options`);
  const v = await post('/auth/claim/verify', { token, ...passkey(o.json, origin) });
  assert.equal(v.status, 200, `${name}: claim verify`);
  assert.ok(cookie, `${name}: a session cookie`);
  return { name: `the gateway (${name})`, port, host: box, origin, cookie, status: '/alpha.json', env };
}

// ---- what every check shares, made once -----------------------------------------------------------
const S = {}; // { P, dash, hub, gwOn, gwOff, gwUnverified, envs, ports }
const ON = { on: true, verified: true, release: '0.101.0', why: null };
before(async () => {
  S.P = alphaProject();
  const env = { ...process.env, HOME: scratch('dash-home'), DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_DATA_WAIT_MS: '0' };
  const { dash, port } = await dashboardOnFreePort(S.P.root, env);
  later.push(() => dash.stop());
  S.dash = { name: 'the dashboard', port, status: '/api/alpha', page: 'dashboard' };
  S.hub = { name: 'the laptop hub', port: HUB, status: '/alpha.json', page: 'hub' };
  await until(async () => { try { return (await ask(HUB, '/instances.json')).status === 200; } catch { return false; } }, `the hub on ${HUB}`);
  S.gwOn = { ...(await gateway('on', { DEVTEAM_ALPHA_DIR: alphaFolder(GOOD) })), page: 'hub' };
  S.gwOff = { ...(await gateway('alpha-0', { DEVTEAM_ALPHA_DIR: alphaFolder(GOOD), DEVTEAM_ALPHA: '0' })), page: 'hub' };
  S.gwUnverified = { ...(await gateway('unverified', { DEVTEAM_ALPHA_DIR: alphaFolder(UNVERIFIED) })), page: 'hub' };
  // the gateways run in this process, on its environment, with their own env beside it (createGateway's opts.env)
  S.envs = [['the dashboard (and the hub it starts)', env], ['this process (the gateways)', process.env], ...[S.gwOn, S.gwOff, S.gwUnverified].map((g) => [`${g.name}'s own env`, { HOME: process.env.HOME, ...g.env }])];
  S.ports = [S.dash.port, HUB, GW_HUB, S.gwOn.port, S.gwOff.port, S.gwUnverified.port];
}, { timeout: 240000 });

test('L0 every server runs with a scratch HOME, ports away from 4320 and no DEVTEAM_* of the shell', () => {
  assert.ok(S.envs && S.ports, 'L0 setup reached the servers');
  assert.deepEqual(AT_IMPORT.filter((k) => !HARNESS_ENV.test(k) && !KIT_SET.includes(k)), [], 'L0 after lib/kit.mjs, no DEVTEAM_* of the shell is left');
  for (const [what, env] of S.envs) {
    assert.ok(String(env.HOME).startsWith(`${tmp}${path.sep}`), `L0 ${what}: HOME under the scratch folder (${env.HOME})`);
    const extra = Object.keys(env).filter((k) => k.startsWith('DEVTEAM_') && !HARNESS_ENV.test(k) && !KIT_SET.includes(k) && !OWN.includes(k));
    assert.deepEqual(extra, [], `L0 ${what}: no DEVTEAM_* but lib/kit.mjs's and this file's`);
  }
  for (const p of S.ports) assert.ok(p !== 4320 && p !== 4321, `L0 port ${p} is not 4320 or 4321`);
});

// ---- in Chrome --------------------------------------------------------------------------------------
// init: a script Chrome runs in the page before the page's own (L8, L9)
async function open(chrome, keep, s, init) {
  const tab = await chrome.newPage();
  keep(() => tab.close());
  await tab.send('Page.enable');
  await tab.send('Runtime.enable');
  if (init) await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  const origin = s.origin ?? `http://127.0.0.1:${s.port}`;
  if (s.cookie) {
    const [name, value] = s.cookie.split('=');
    const set = await tab.send('Network.setCookie', { name, value, url: `${origin}/`, path: '/', httpOnly: true });
    assert.equal(set.success, true, `${s.name}: the session cookie set in Chrome`);
  }
  await tab.send('Page.navigate', { url: `${origin}/` });
  let ok = false;
  for (let i = 0; i < 300 && !ok; i++) { try { ok = await tab.ev("document.readyState === 'complete'"); } catch {} if (!ok) await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(ok, `${s.name}: the stable page loaded within 30 s`);
  return { tab, origin };
}
// what the page shows of the link: null when there is no #alpha-link element
const LINK = "(() => { const a = document.getElementById('alpha-link'); return a && { read: a.dataset.alpha ?? null, hidden: a.hidden, drawn: a.getClientRects().length > 0, text: a.textContent, href: a.getAttribute('href'), url: a.href, style: [...a.style].filter((p) => p !== 'order').map((p) => `${p}: ${a.style.getPropertyValue(p)}`).join('; '), order: a.style.order, last: [...a.parentElement.children].every((c) => c === a || !c.getClientRects().length || c.getBoundingClientRect().right <= a.getBoundingClientRect().left + 1), in: a.parentElement?.matches('header.pagebar') ? 'pagebar' : a.parentElement?.matches('body > header') ? 'header' : String(a.parentElement?.tagName) }; })()";
// the link shown, as the page's own read leaves it (up to 30 s; the hub reads on its draw)
async function shown(tab, s, what) {
  let link = null;
  for (let i = 0; i < 300; i++) { link = await tab.ev(LINK); if (link && !link.hidden && link.drawn) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(link, `${what}: an #alpha-link element`);
  assert.equal(link.hidden, false, `${what}: the link shows`);
  assert.equal(link.drawn, true, `${what}: the link is drawn`);
  return link;
}
// no link: first what the page's own read left (up to 30 s for it to be done: data-alpha set), then a
// read awaited through the page's alphaLink(), and again nothing at #alpha-link drawn
async function none(tab, s, what) {
  let link = null;
  for (let i = 0; i < 300; i++) { link = await tab.ev(LINK); if (link?.read) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.deepEqual(link && { read: link.read, drawn: link.drawn }, { read: 'hidden', drawn: false }, `${what}: the page's own read done, and no link drawn (${JSON.stringify(link)})`);
  assert.equal(await tab.ev('alphaLink()'), false, `${what}: alphaLink() resolves to false`);
  link = await tab.ev(LINK);
  assert.ok(link.hidden && !link.drawn, `${what}: no link shows after alphaLink() (${JSON.stringify(link)})`);
}
// a status the page can't take, each answered in place of the server's by a stand-in window.fetch for the
// status URL only: the link, shown first by a real read, is hidden by each one's read
const UNREADABLE = [
  ['a 401 (a gateway session that ended)', "Promise.resolve(new Response('sign in with your passkey', { status: 401 }))"],
  ['a 500 whose body says on and verified', "Promise.resolve(new Response(JSON.stringify({ on: true, verified: true, release: '0.101.0', why: null }), { status: 500, headers: { 'content-type': 'application/json' } }))"],
  ['a 200 that is not JSON', "Promise.resolve(new Response('<html>not json</html>', { status: 200 }))"],
  ['a fetch that fails', "Promise.reject(new TypeError('Failed to fetch'))"],
  ['JSON with no verified', "Promise.resolve(new Response(JSON.stringify({ on: true, release: '0.101.0', why: null }), { status: 200 }))"],
  ['JSON whose on and verified are not booleans', "Promise.resolve(new Response(JSON.stringify({ on: 'true', verified: 1, release: '0.101.0', why: null }), { status: 200 }))"],
];
async function unreadable(tab, s, what) {
  await tab.ev(`window.__realFetch ??= window.fetch; window.fetch = window.__realFetch; true`);
  for (const [name, answer] of UNREADABLE) {
    await tab.ev('window.fetch = window.__realFetch; true');
    assert.equal(await tab.ev('alphaLink()'), true, `${what}, before ${name}: a real read shows the link`);
    await tab.ev(`window.fetch = (u, o) => (new URL(String(u), location.href).pathname === ${JSON.stringify(s.status)} ? ${answer} : window.__realFetch(u, o)); true`);
    assert.equal(await tab.ev('alphaLink()'), false, `${what}, ${name}: alphaLink() resolves to false`);
    const link = await tab.ev(LINK);
    assert.deepEqual({ read: link.read, drawn: link.drawn }, { read: 'hidden', drawn: false }, `${what}, ${name}: no link drawn`);
  }
  await tab.ev('window.fetch = window.__realFetch; true');
}
function same(link, s, origin, what) {
  assert.equal(link.text, TEXT, `${what}: the text "${TEXT}"`);
  assert.equal(link.href, '/next/', `${what}: href /next/`);
  assert.equal(link.url, `${origin}/next/`, `${what}: to /next/ on the same server`);
  assert.equal(link.in, s.page === 'dashboard' ? 'pagebar' : 'header', `${what}: in the ${s.page === 'dashboard' ? 'page bar' : 'header'}`);
  // the hub's: drawn at the header's end (flex order 1), though first in its DOM (the View only badge stays last)
  if (s.page === 'hub') assert.deepEqual([link.order, link.last], ['1', true], `${what}: order 1, drawn after everything else in the header`);
}

test('L1 the dashboard\'s page bar shows "Try the alpha" to /next/ when /api/alpha says on and verified, and the link reaches /next/', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  await says(S.dash, ON, 'L1');
  const { tab, origin } = await open(chrome, keep, S.dash);
  same(await shown(tab, S.dash, 'L1 the dashboard'), S.dash, origin, 'L1 the dashboard');
  await tab.click('#alpha-link');
  let at = null;
  for (let i = 0; i < 150; i++) { try { at = await tab.ev('location.pathname'); } catch {} if (at === '/next/') break; await new Promise((r) => setTimeout(r, 100)); }
  assert.equal(at, '/next/', 'L1 the click reaches /next/');
});

test('L2 the dashboard shows no link when /api/alpha says off or unverified', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 240000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  try {
    setAlpha(S.P, false);
    await says(S.dash, { on: false, verified: true, release: '0.101.0', why: 'off' }, 'L2 off');
    await none((await open(chrome, keep, S.dash)).tab, S.dash, 'L2 the dashboard, alpha off');
    setAlpha(S.P, true);
    makeCurrent(S.P, PROVENANCE_FALSE);
    await says(S.dash, { on: true, verified: false, release: null, why: 'unverified' }, 'L2 unverified');
    await none((await open(chrome, keep, S.dash)).tab, S.dash, 'L2 the dashboard, unverified');
  } finally {
    makeCurrent(S.P, GOOD);
    setAlpha(S.P, true);
    await says(S.dash, ON, 'L2 restored');
  }
});

test('L3 the laptop hub\'s header shows the same link when /alpha.json says on and verified: the text, target and style of the dashboard\'s', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  await says(S.hub, ON, 'L3');
  const { tab, origin } = await open(chrome, keep, S.hub);
  const hub = await shown(tab, S.hub, 'L3 the laptop hub');
  same(hub, S.hub, origin, 'L3 the laptop hub');
  const d = await open(chrome, keep, S.dash);
  const dash = await shown(d.tab, S.dash, 'L3 the dashboard');
  assert.deepEqual([hub.text, hub.href, hub.style], [dash.text, dash.href, dash.style], 'L3 the same text, target and style on both pages');
});

test('L4 the laptop hub shows no link when /alpha.json says off or unverified', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 240000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  try {
    // the hub open, the link shown, then the alpha off: a later turn of draw (every 10 s) hides it, no reload
    const open1 = await open(chrome, keep, S.hub);
    await shown(open1.tab, S.hub, 'L4 the laptop hub before off');
    setAlpha(S.P, false);
    await says(S.hub, { on: false, verified: true, release: '0.101.0', why: 'off' }, 'L4 off');
    let link = null;
    for (let i = 0; i < 300; i++) { link = await open1.tab.ev(LINK); if (link.hidden && !link.drawn) break; await new Promise((r) => setTimeout(r, 100)); }
    assert.deepEqual({ hidden: link.hidden, drawn: link.drawn }, { hidden: true, drawn: false }, 'L4 the open hub hides the link on a later turn of draw, within 30 s');
    await none((await open(chrome, keep, S.hub)).tab, S.hub, 'L4 the laptop hub, alpha off');
    setAlpha(S.P, true);
    makeCurrent(S.P, PROVENANCE_FALSE);
    await says(S.hub, { on: true, verified: false, release: null, why: 'unverified' }, 'L4 unverified');
    await none((await open(chrome, keep, S.hub)).tab, S.hub, 'L4 the laptop hub, unverified');
  } finally {
    makeCurrent(S.P, GOOD);
    setAlpha(S.P, true);
    await says(S.hub, ON, 'L4 restored');
  }
});

test('L5 a gateway\'s hub header shows the same link when its /alpha.json says on and verified', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  await says(S.gwOn, ON, 'L5');
  const { tab, origin } = await open(chrome, keep, S.gwOn);
  const gw = await shown(tab, S.gwOn, 'L5 the gateway');
  same(gw, S.gwOn, origin, 'L5 the gateway');
  const d = await open(chrome, keep, S.dash);
  const dash = await shown(d.tab, S.dash, 'L5 the dashboard');
  assert.deepEqual([gw.text, gw.href, gw.style], [dash.text, dash.href, dash.style], 'L5 the same text, target and style as the dashboard\'s');
});

test('L6 a gateway shows no link when its /alpha.json says off (DEVTEAM_ALPHA=0) or unverified', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  await says(S.gwOff, { on: false, verified: true, release: '0.101.0', why: 'off' }, 'L6 off');
  await none((await open(chrome, keep, S.gwOff)).tab, S.gwOff, 'L6 the gateway, DEVTEAM_ALPHA=0');
  await says(S.gwUnverified, { on: true, verified: false, release: null, why: 'unverified' }, 'L6 unverified');
  await none((await open(chrome, keep, S.gwUnverified)).tab, S.gwUnverified, 'L6 the gateway, unverified');
});

test('L7 a status the page can\'t take (a 401, any non-2xx, a body that isn\'t JSON, a failed fetch, no or non-boolean on and verified) hides the link, on the dashboard and the laptop hub', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  for (const s of [S.dash, S.hub]) {
    await says(s, ON, `L7 ${s.name}`);
    const { tab } = await open(chrome, keep, s);
    await shown(tab, s, `L7 ${s.name}`);
    await unreadable(tab, s, `L7 ${s.name}`);
  }
});

// ---- the status read held, and turns that answer out of order (kit-1415) -----------------------------
// HOLD(status, on): a stand-in window.fetch, in place before the page's own script runs, that keeps each
// read of the status URL pending while window.__alphaHold is true (from the start when on), in
// window.__alphaHeld, until the test lets it go: go() with no answer reads the server, go(answer)
// answers that JSON with a 200. Every other read, and every status read while not held, goes through.
// It also keeps the ids setInterval gives, so L9 can stop the hub's 10 s draw.
const HOLD = (status, on) => `(() => {
  const real = window.fetch.bind(window);
  window.__alphaHold = ${on ? 'true' : 'false'};
  window.__alphaHeld = [];
  window.fetch = (u, o) => {
    if (!window.__alphaHold || new URL(String(u), location.href).pathname !== ${JSON.stringify(status)}) return real(u, o);
    return new Promise((resolve, reject) => window.__alphaHeld.push({ go: (answer) => (answer ? Promise.resolve(new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } })) : real(u, o)).then(resolve, reject) }));
  };
  window.__intervals = [];
  const every = window.setInterval.bind(window);
  window.setInterval = (...a) => { const id = every(...a); window.__intervals.push(id); return id; };
})();`;
// until the page holds n status reads (up to 30 s)
async function held(tab, n, what) {
  let k = 0;
  for (let i = 0; i < 300; i++) { k = await tab.ev('window.__alphaHeld.length'); if (k >= n) break; await new Promise((r) => setTimeout(r, 100)); }
  assert.ok(k >= n, `${what}: ${n} status read(s) held (${k})`);
  return k;
}
const OFF = { on: false, verified: true, release: '0.101.0', why: 'off' };

test('L8 while the status read is held pending as the page loads, the link is there and hidden, on the dashboard and the laptop hub; let go, it shows', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  for (const s of [S.dash, S.hub]) {
    await says(s, ON, `L8 ${s.name}`);
    const { tab } = await open(chrome, keep, s, HOLD(s.status, true));
    await held(tab, 1, `L8 ${s.name}`);
    const link = await tab.ev(LINK);
    assert.deepEqual(link && { hidden: link.hidden, drawn: link.drawn, read: link.read }, { hidden: true, drawn: false, read: null }, `L8 ${s.name}: while the status read is held, the link is there, hidden and not drawn (${JSON.stringify(link)})`);
    await tab.ev('window.__alphaHold = false; for (const h of window.__alphaHeld.splice(0)) h.go(); true');
    await shown(tab, s, `L8 ${s.name}, the read let go`);
  }
});

test('L9 on the hub, two overlapping reads that answer out of order (the older last) leave the link as the newer answer says, either way', { skip: canDrive ? false : 'needs Chrome and Node 22 or later (a WebSocket)', timeout: 180000 }, async (t) => {
  const keep = cleanup(t);
  const chrome = await openChrome();
  keep(() => chrome.close());
  await says(S.hub, ON, 'L9');
  const { tab } = await open(chrome, keep, S.hub, HOLD(S.hub.status, false));
  await shown(tab, S.hub, 'L9 the laptop hub at load');
  // no more turns of draw: only the two reads below run
  await tab.ev('window.__intervals.forEach((id) => clearInterval(id)); window.__alphaHold = true; true');
  for (const [newer, older, show] of [[OFF, ON, false], [ON, OFF, true]]) {
    const what = `L9 the newer read says ${newer.on ? 'on' : 'off'}, the older ${older.on ? 'on' : 'off'}, last`;
    await tab.ev('window.__alphaHeld = []; window.__older = alphaLink(); window.__newer = alphaLink(); true');
    assert.equal(await held(tab, 2, what), 2, `${what}: exactly the two reads held`);
    assert.equal(await tab.ev(`window.__alphaHeld[1].go(${JSON.stringify(newer)}); window.__newer`), show, `${what}: the newer read resolves to ${show}`);
    await tab.ev(`window.__alphaHeld[0].go(${JSON.stringify(older)}); window.__older`);
    const link = await tab.ev(LINK);
    assert.deepEqual({ hidden: link.hidden, drawn: link.drawn, read: link.read }, { hidden: !show, drawn: show, read: show ? 'shown' : 'hidden' }, `${what}: the link is as the newer read says (${JSON.stringify(link)})`);
    assert.equal(await tab.ev('window.__older'), show, `${what}: the older read resolves to what the newer said`);
  }
});
