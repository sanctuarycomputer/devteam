// The gateway's client-metadata fetch (kit-72, hub-grant@1 §6, §4's redirects and consent, §5's
// label from client_name): the first request the gateway makes to the outside. The fetch runs
// against a local HTTPS server (a certificate openssl makes for app.example.com at the start) through
// the gateway's own hooks: a stubbed resolver (clientMetadataResolve), a dial that sends the socket
// for a checked public address to the local server and records it (clientMetadataDial), the
// certificate as an extra trusted root (clientMetadataCa), and the grant server's clock (grantNow).
// The contract's fixtures (addresses.json, metadata.json and its documents) run against the
// gateway's own rules. Then a claimed gateway signs an app in through the consent page with a
// software passkey, as test/gateway-grant.test.mjs does. Three tests (F7, F10, F11) wait the real 5 s.
// Run: node --test test/gateway-client-metadata.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, freePort } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FX = path.join(repo, 'test', 'fixtures', 'hub-grant');
const fx = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, f), 'utf8'));
const fxText = (f) => cliRead(fs.readFileSync, fs, path.join(FX, f), 'utf8');
// the hub's port and the instance block, set before the gateway reads them at import
process.env.DEVTEAM_HUB_PORT = String(PORTS);
process.env.DEVTEAM_PORT_BASE = String(PORTS + 1);
delete process.env.DEVTEAM_CLAIM_TOKEN;
for (const k of ['DEVTEAM_IMAGE_HUB', 'DEVTEAM_KIT_RELEASE', 'DEVTEAM_BOX_TOOLS']) delete process.env[k];
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-cmeta-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const MIN = 60e3, HOUR = 3600e3;
const HOST = 'app.example.com';
const URL1 = `https://${HOST}/oauth/client.json`;
const PUBLIC = '93.184.215.14';
const NO_DETAILS = "couldn't read this app's details";

// --- a certificate for app.example.com, made here, trusted only through clientMetadataCa ----------
const certDir = path.join(tmp, 'cert');
fs.mkdirSync(certDir);
const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', path.join(certDir, 'key.pem'), '-out', path.join(certDir, 'cert.pem'), '-days', '2', '-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30e3 });
assert.equal(made.status, 0, `openssl makes the test certificate: ${made.stderr}`);
const KEY = cliRead(fs.readFileSync, fs, path.join(certDir, 'key.pem'));
const CERT = cliRead(fs.readFileSync, fs, path.join(certDir, 'cert.pem'), 'utf8');

// --- the client's site: a local HTTPS server whose answers a test sets by path ---------------------
// routes: path -> (req, res); hits: paths asked, in order; names: each TLS connection's SNI
const site = { routes: new Map(), hits: [], hosts: [], names: [], sockets: 0 };
const server = https.createServer({ key: KEY, cert: CERT }, (req, res) => {
  site.hits.push(req.url);
  site.hosts.push(req.headers.host);
  const h = site.routes.get(req.url);
  if (h) return h(req, res);
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('nothing here');
});
server.on('connection', () => { site.sockets++; });
server.on('secureConnection', (s) => { site.names.push(s.servername ?? null); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const SITE_PORT = server.address().port;
const json = (body, status = 200) => (req, res) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const docFor = (url, over = {}) => ({ client_id: url, client_name: 'Example App', redirect_uris: ['https://app.example.com/oauth/cb'], ...over });
const resetSite = () => { site.routes.clear(); site.hits.length = 0; site.hosts.length = 0; site.names.length = 0; site.sockets = 0; };

// The hooks a gateway's fetch takes: a resolver answering `answers` (host -> list, or a function of
// the call's number), a dial that records the checked address and opens the local server instead,
// the certificate, and a clock. calls: { resolve: [host], dial: [[address, port]] }
function hooks({ answers = {}, clock = { t: Date.UTC(2026, 11, 4) }, dialPort = SITE_PORT } = {}) {
  const calls = { resolve: [], dial: [] };
  return {
    calls, clock,
    opts: {
      grantNow: () => clock.t,
      clientMetadataCa: CERT,
      clientMetadataResolve: async (host) => {
        calls.resolve.push(host);
        const a = answers[host] ?? [{ address: PUBLIC, family: 4 }];
        return typeof a === 'function' ? a(calls.resolve.filter((x) => x === host).length) : a;
      },
      clientMetadataDial: (address, port) => { calls.dial.push([address, port]); return { host: '127.0.0.1', port: dialPort }; },
    },
  };
}
const fetcher = (h) => G.createClientMetadata(h.opts);

// --- F1: addresses.json and the done-when's list, against the gateway's address rule -------------------
const REFUSED = ['127.0.0.1', '::1', '0.0.0.0', '::', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.169.254', '100.64.0.1', 'fc00::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '224.0.0.1', 'ff02::1', '240.0.0.1', '255.255.255.255', '192.0.2.1', '2001:db8::1', '::2', '4000::1', '1::1'];
test('F1: addresses.json, and every address the done-when names, are judged as §6 says', () => {
  for (const c of fx('addresses.json').cases) assert.equal(G.clientMetadataAddressAllowed(c.ip), c.ok, `addresses.json ${c.ip}`);
  for (const ip of REFUSED) assert.equal(G.clientMetadataAddressAllowed(ip), false, ip);
  for (const x of [undefined, null, '', 'app.example.com', '1.2.3', '93.184.215.14 ']) assert.equal(G.clientMetadataAddressAllowed(x), false, String(x));
});

test('F2: a host that resolves to any refused address is refused without a connection to it; so is an address in the URL', async () => {
  resetSite();
  for (const ip of REFUSED) {
    const h = hooks({ answers: { [HOST]: [{ address: ip, family: ip.includes(':') ? 6 : 4 }] } });
    site.routes.set('/oauth/client.json', json(docFor(URL1)));
    assert.equal(await fetcher(h)(URL1), null, `resolved to ${ip}`);
    assert.deepEqual(h.calls.dial, [], `no connection for ${ip}`);
  }
  for (const lit of ['https://127.0.0.1/c.json', 'https://[::1]/c.json', 'https://[::ffff:127.0.0.1]/c.json', 'https://10.0.0.1/c.json', 'https://169.254.169.254/latest']) {
    const h = hooks();
    assert.equal(await fetcher(h)(lit), null, lit);
    assert.deepEqual(h.calls, { resolve: [], dial: [] }, `${lit}: no lookup and no connection`);
  }
  assert.equal(site.sockets, 0, 'the site saw no connection at all');
});

test('F3: the connection goes to the address checked: one lookup, every address checked, never a second', async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1)));
  // a public address first and loopback second: refused, the resolver asked once, nothing dialled
  const mixed = hooks({ answers: { [HOST]: [{ address: PUBLIC, family: 4 }, { address: '127.0.0.1', family: 4 }] } });
  assert.equal(await fetcher(mixed)(URL1), null);
  assert.deepEqual(mixed.calls.resolve, [HOST]);
  assert.deepEqual(mixed.calls.dial, []);
  // a resolver that answers public the first time and loopback after: the fetch dials the public
  // address it checked, asking the resolver once
  const rebind = hooks({ answers: { [HOST]: (n) => [{ address: n === 1 ? PUBLIC : '127.0.0.1', family: 4 }] } });
  const doc = await fetcher(rebind)(URL1);
  assert.equal(doc?.client_id, URL1);
  assert.deepEqual(rebind.calls.resolve, [HOST], 'the resolver is asked once');
  assert.deepEqual(rebind.calls.dial, [[PUBLIC, 443]], 'the socket is for the address checked');
  // TLS is the URL's host's: its SNI is the host, and a certificate for another host is refused
  assert.deepEqual(site.names, [HOST]);
  // (a document that names its own URL, so only the certificate can refuse it)
  const OTHER = 'https://other.example.net/oauth/other.json';
  site.routes.set('/oauth/other.json', json(docFor(OTHER)));
  const other = hooks();
  assert.equal(await fetcher(other)(OTHER), null, 'a certificate for another host');
  assert.equal(other.calls.dial.length, 1, 'it got as far as the connection');
  // a service that speaks plain HTTP, or nothing, at the address: null, nothing shown back
  const plain = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(docFor(URL1))); });
  await new Promise((ok) => plain.listen(0, '127.0.0.1', ok));
  const tcpSockets = new Set();
  const tcp = net.createServer((s) => { tcpSockets.add(s); s.on('error', () => {}); s.end('SSH-2.0-x\r\n'); });
  await new Promise((ok) => tcp.listen(0, '127.0.0.1', ok));
  try {
    for (const [what, srv] of [['plain HTTP', plain], ['plain TCP', tcp]]) {
      const x = hooks({ dialPort: srv.address().port });
      assert.equal(await fetcher(x)(URL1), null, what);
      assert.equal(x.calls.dial.length, 1, `${what}: dialled`);
    }
  } finally {
    plain.closeAllConnections?.();
    await new Promise((ok) => plain.close(ok));
    for (const s of tcpSockets) s.destroy();
    await new Promise((ok) => tcp.close(ok));
  }
});

test('F4: with no resolver hook, the system lookup is checked too: localhost is refused without a connection', async () => {
  resetSite();
  const calls = [];
  const f = G.createClientMetadata({ clientMetadataCa: CERT, clientMetadataDial: (a, p) => { calls.push([a, p]); return { host: '127.0.0.1', port: SITE_PORT }; } });
  assert.equal(await f('https://localhost/oauth/client.json'), null);
  assert.deepEqual(calls, []);
  assert.equal(site.sockets, 0);
});

test('F5: an http URL, one with no path, and every URL metadata.json refuses for its shape: refused before any lookup', async () => {
  const bad = ['http://app.example.com/oauth/client.json', 'https://app.example.com', 'https://app.example.com/', 'https://app.example.com:8443/', 'https:///x', 'https://%61pp.example.com/x', 'https://0x7f.1/x', 'https://app.example.com/a//b', 'https://app.example.com/a/%2Fb', 'https://app.example.com/a/.', 'https://app.example.com/oauth/client.json#x', 'https://app.example.com/oauth/client.json#'];
  const urlCases = fx('metadata.json').cases.filter((c) => c.url !== URL1);
  assert.ok(urlCases.length >= 9, 'metadata.json has its URL-shape cases');
  for (const url of [...bad, ...urlCases.map((c) => c.url)]) {
    assert.notEqual(G.clientMetadataUrlProblem(url), null, url);
    const h = hooks();
    assert.equal(await fetcher(h)(url), null, url);
    assert.deepEqual(h.calls, { resolve: [], dial: [] }, `${url}: no lookup, no connection`);
  }
  assert.equal(G.clientMetadataUrlProblem('https://u:p@app.example.com/oauth/client.json'), 'user info');
  assert.equal(G.clientMetadataUrlProblem('https://u@app.example.com/oauth/client.json'), 'user info');
  assert.equal(G.clientMetadataUrlProblem('https://app.example.com/c#x'), 'a fragment');
  for (const ok of [URL1, 'https://app.example.com:8443/oauth/client.json', 'https://APP.example.com/c', 'https://app.example.com:443/c']) assert.equal(G.clientMetadataUrlProblem(ok), null, ok);
});

test('F6: metadata.json\'s answers, served for real: a 30x, a non-200, not JSON, another client_id, over 5 KB or a bad redirect is refused', async () => {
  for (const c of fx('metadata.json').cases.filter((x) => x.url === 'https://app.example.com/oauth/client.json' && x.answer.ms === undefined)) {
    resetSite();
    const body = c.answer.file ? fxText(c.answer.file) : c.answer.body;
    site.routes.set('/oauth/client.json', (req, res) => {
      res.writeHead(c.answer.status, { 'content-type': 'application/json', ...(c.answer.status >= 300 && c.answer.status < 400 ? { location: '/oauth/moved.json' } : {}) });
      res.end(body);
    });
    site.routes.set('/oauth/moved.json', json(fxText('metadata/good.json')));
    const h = hooks();
    const doc = await fetcher(h)(c.url);
    assert.equal(doc !== null, c.ok, `${c.name}: ${c.ok ? 'read' : 'refused'}`);
    assert.deepEqual(site.hits, ['/oauth/client.json'], `${c.name}: one request, no redirect followed`);
    if (c.ok && c.redirect_uri) assert.equal(G.grantRedirectAllowed(doc, c.redirect_uri), c.redirect_ok ?? true, `${c.name}: ${c.redirect_uri}`);
  }
  // the document's own rules: redirect_uris 1 to 10, client_name a string of at most 200 bytes, one object
  const DOCS = [
    ['no redirect_uris', docFor(URL1, { redirect_uris: [] }), false],
    ['redirect_uris missing', { client_id: URL1, client_name: 'Example App' }, false],
    ['11 redirect_uris', docFor(URL1, { redirect_uris: Array.from({ length: 11 }, (_, i) => `https://app.example.com/cb${i}`) }), false],
    ['10 redirect_uris', docFor(URL1, { redirect_uris: Array.from({ length: 10 }, (_, i) => `https://app.example.com/cb${i}`) }), true],
    ['redirect_uris not a list', docFor(URL1, { redirect_uris: 'https://app.example.com/oauth/cb' }), false],
    ['a client_name of 201 bytes', docFor(URL1, { client_name: `${'é'.repeat(100)}x` }), false],
    ['a client_name of 200 bytes', docFor(URL1, { client_name: 'é'.repeat(100) }), true],
    ['a numeric client_name', docFor(URL1, { client_name: 5 }), false],
    ['no client_name', { client_id: URL1, redirect_uris: ['https://app.example.com/oauth/cb'] }, true],
    ['a list of one document', [docFor(URL1)], false],
    ['null', null, false],
  ];
  for (const [what, d, ok] of DOCS) {
    resetSite();
    site.routes.set('/oauth/client.json', json(JSON.stringify(d)));
    assert.equal((await fetcher(hooks())(URL1)) !== null, ok, what);
  }
  // exactly 5120 bytes is read; 5121 is refused
  resetSite();
  const at = (n) => { const d = JSON.stringify(docFor(URL1, { pad: '' })); return JSON.stringify(docFor(URL1, { pad: 'x'.repeat(n - d.length) })); };
  assert.equal(Buffer.byteLength(at(5120)), 5120);
  site.routes.set('/oauth/client.json', json(at(5120)));
  assert.equal((await fetcher(hooks())(URL1))?.client_id, URL1, '5120 bytes');
  site.routes.set('/oauth/client.json', json(at(5121)));
  assert.equal(await fetcher(hooks())(URL1), null, '5121 bytes');
  // a body that never ends: dropped, refused
  let closed = false;
  site.routes.set('/oauth/client.json', (req, res) => { res.writeHead(200); res.write('{"x":"'); const t = setInterval(() => res.write('x'.repeat(1024)), 5); res.on('close', () => { closed = true; clearInterval(t); }); });
  assert.equal(await fetcher(hooks())(URL1), null, 'an endless body');
  await until(() => closed, 'the endless body\'s connection is dropped');
});

test('F7: a site slower than 5 s is refused, whether it sends nothing, stops in its body, or drips a byte every 500 ms', { timeout: 15e3 }, async () => {
  resetSite();
  const held = [];
  site.routes.set('/oauth/a.json', (req, res) => { held.push(res); });
  site.routes.set('/oauth/b.json', (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"client_id":'); held.push(res); });
  // a byte every 500 ms: under 5120 bytes long after 5 s, never idle for long
  const drips = [];
  site.routes.set('/oauth/c.json', (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"x":"'); drips.push(setInterval(() => res.write('x'), 500)); held.push(res); });
  const f = fetcher(hooks());
  const got = await Promise.all(['https://app.example.com/oauth/a.json', 'https://app.example.com/oauth/b.json', 'https://app.example.com/oauth/c.json'].map((x) => f(x)));
  assert.deepEqual(got, [null, null, null], 'stalled, stopped, dripping');
  for (const d of drips) clearInterval(d);
  for (const r of held) r.destroy();
});

test('F11: a lookup that never answers is refused at 5 s, the lookup counted in the time, and nothing is dialled', { timeout: 15e3 }, async () => {
  const h = hooks({ answers: { 'never.example.com': () => new Promise(() => {}) } });
  assert.equal(await fetcher(h)('https://never.example.com/oauth/client.json'), null, 'a lookup that never answers');
  assert.deepEqual(h.calls.dial, [], 'nothing dialled');
});

test('F8: a document is kept an hour and a failure 60 s, by URL', async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1)));
  const h = hooks();
  const f = fetcher(h);
  const t0 = h.clock.t;
  assert.equal((await f(URL1))?.client_id, URL1);
  h.clock.t = t0 + 59 * MIN;
  assert.equal((await f(URL1))?.client_id, URL1);
  assert.equal(site.hits.length, 1, 'within the hour: no second fetch');
  h.clock.t = t0 + HOUR + 1;
  assert.equal((await f(URL1))?.client_id, URL1);
  assert.equal(site.hits.length, 2, 'after the hour: fetched again');
  resetSite();
  const URL2 = 'https://app.example.com/oauth/missing.json';
  h.clock.t = t0;
  assert.equal(await f(URL2), null);
  h.clock.t = t0 + 59e3;
  assert.equal(await f(URL2), null);
  assert.equal(site.hits.length, 1, 'a failure is kept 60 s');
  h.clock.t = t0 + 61e3;
  await f(URL2);
  assert.equal(site.hits.length, 2, 'then fetched again');
});

test('F9: one fetch of a URL at a time, and at most 4 at once', async () => {
  resetSite();
  const held = [];
  for (const p of ['a', 'b', 'c', 'd', 'e']) site.routes.set(`/oauth/${p}.json`, (req, res) => { held.push(() => json(docFor(`https://app.example.com/oauth/${p}.json`))(req, res)); });
  const h = hooks();
  const f = fetcher(h);
  const url = (p) => `https://app.example.com/oauth/${p}.json`;
  const a1 = f(url('a'));
  const a2 = f(url('a'));
  const rest = ['b', 'c', 'd'].map((p) => f(url(p)));
  await until(() => held.length === 4, 'four requests reach the site');
  assert.equal(await f(url('e')), null, 'a fifth at once gets the fixed reason');
  assert.equal(h.calls.dial.length, 4, 'and no connection');
  for (const go of held.splice(0)) go();
  const docs = await Promise.all([a1, a2, ...rest]);
  assert.deepEqual(docs.map((d) => d?.client_id), [url('a'), url('a'), url('b'), url('c'), url('d')]);
  assert.equal(site.hits.filter((x) => x === '/oauth/a.json').length, 1, 'the same URL twice at once: one fetch');
  await new Promise((ok) => setImmediate(ok));
  const e = f(url('e'));
  await until(() => held.length === 1, 'once the others are done, e is fetched');
  held.splice(0)[0]();
  assert.equal((await e)?.client_id, url('e'));
});

test('F10: a fetch whose lookup outlives its 5 s keeps its slot until the lookup ends', { timeout: 15e3 }, async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1)));
  const later = [];
  // the late answers are public: only the fetch having ended keeps them from a dial
  const slow = (n) => new Promise((ok) => { later.push(() => ok([{ address: PUBLIC, family: 4 }])); });
  const hosts = ['s1', 's2', 's3', 's4'].map((x) => `${x}.example.com`);
  const h = hooks({ answers: Object.fromEntries(hosts.map((x) => [x, slow])) });
  const f = fetcher(h);
  const got = await Promise.all(hosts.map((x) => f(`https://${x}/oauth/client.json`)));
  assert.deepEqual(got, [null, null, null, null], 'each is refused at 5 s');
  // the four lookups are still out: no fifth fetch starts, so no fifth lookup either
  assert.equal(await f(URL1), null, 'no slot while four lookups are out');
  assert.equal(h.calls.resolve.filter((x) => x === HOST).length, 0, 'and no lookup for it');
  for (const go of later.splice(0)) go();
  await new Promise((ok) => setImmediate(ok));
  assert.equal((await f('https://app.example.com/oauth/client.json'))?.client_id, URL1, 'once they end, a fetch runs');
  assert.deepEqual(h.calls.dial, [[PUBLIC, 443]], 'the late answers dialled nothing');
});

test('F12: a slot comes back after an IP-literal fetch and after a lookup that throws', async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1)));
  const h = hooks();
  const f = fetcher(h);
  // four public IP literals (their certificate is app.example.com's, so each is refused after the dial)
  const lits = await Promise.all(['a', 'b', 'c', 'd'].map((p) => f(`https://93.184.215.14/oauth/${p}.json`)));
  assert.deepEqual(lits, [null, null, null, null]);
  assert.equal(h.calls.dial.length, 4, 'each IP literal took a slot and was dialled');
  await new Promise((ok) => setImmediate(ok));
  assert.equal((await f(URL1))?.client_id, URL1, 'the IP-literal fetches gave their slots back');
  // a resolver that throws as it is called (not a rejected promise), on a fetcher of its own
  const g = G.createClientMetadata({ ...h.opts, clientMetadataResolve: (host) => { if (host === 'throws.example.com') throw new Error('no answer'); return [{ address: PUBLIC, family: 4 }]; } });
  const thrown = await Promise.all(['a', 'b', 'c', 'd'].map((p) => g(`https://throws.example.com/oauth/${p}.json`)));
  assert.deepEqual(thrown, [null, null, null, null]);
  await new Promise((ok) => setImmediate(ok));
  const URL3 = 'https://app.example.com/oauth/again.json';
  site.routes.set('/oauth/again.json', json(docFor(URL3)));
  assert.equal((await g(URL3))?.client_id, URL3, 'the throwing lookups gave their slots back');
});

test('F13: the request carries the URL\'s host as its Host, and goes to the URL\'s port', async () => {
  resetSite();
  const PORTED = 'https://app.example.com:8443/oauth/client.json';
  site.routes.set('/oauth/client.json', (req, res) => json(docFor(req.headers.host === 'app.example.com:8443' ? PORTED : URL1))(req, res));
  const h = hooks();
  const f = fetcher(h);
  assert.equal((await f(URL1))?.client_id, URL1);
  assert.equal((await f(PORTED))?.client_id, PORTED);
  assert.deepEqual(site.hosts, ['app.example.com', 'app.example.com:8443'], 'Host is the URL\'s host, its port when it has one');
  assert.deepEqual(h.calls.dial, [[PUBLIC, 443], [PUBLIC, 8443]], 'the dial is for the URL\'s port');
});

// --- a claimed gateway, and an app signing in through its consent page ----------------------------
async function until(cond, what, ms = 10e3) {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u64 = (b) => Buffer.from(b).toString('base64url');
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : Buffer.from([(mt << 5) | 25, n >> 8, n & 255]));
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
// a software passkey (test/gateway-grant.test.mjs's)
function authenticator() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  let count = 0;
  return {
    create(opts, origin) {
      this.userHandle = opts.user.id;
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: u64(id), clientDataJSON: u64(cd), attestationObject: u64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
    get(opts, origin) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: opts.challenge, origin }));
      const c = Buffer.alloc(4); c.writeUInt32BE(++count);
      const ad = Buffer.concat([sha(opts.rpId), Buffer.from([0x05]), c]);
      const sig = crypto.sign('sha256', Buffer.concat([ad, sha(cd)]), privateKey);
      return { rawId: u64(id), clientDataJSON: u64(cd), authenticatorData: u64(ad), signature: u64(sig), userHandle: this.userHandle ?? null };
    },
  };
}
const flowOf = (r) => r.cookies.find((c) => /^devteam_flow=/.test(c) && !/Max-Age=0/i.test(c))?.split(';')[0] ?? '';
const cookieOf = (r) => r.cookies.find((c) => c.startsWith('devteam_session=') && !/Max-Age=0/i.test(c))?.split(';')[0] ?? null;
const form = (pairs) => pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const CHALLENGE = u64(sha(VERIFIER));

// a gateway claimed by the owner's software passkey, its fetch on this file's hooks
let gateways = 0;
async function box(h) {
  const tag = `g${++gateways}`;
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const ttydPage = path.join(tmp, `${tag}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'ttyd');
  const uploadsDir = path.join(tmp, `${tag}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(tmp, tag);
  const g = G.createGateway({ publicUrl, dir, ttydPort: await freePort(), ttydPage, uploadsDir, log: (m) => logs.push(m), ...h.opts });
  await new Promise((r) => g.server.listen(port, '127.0.0.1', r));
  const host = new URL(publicUrl).host;
  const raw = (method, route, { body, cookie = '', headers = {}, type = 'application/json' } = {}) => new Promise((resolve, reject) => {
    const hd = { host, ...(method !== 'GET' ? { origin: publicUrl, 'content-type': type } : {}), ...(cookie ? { cookie } : {}), ...headers };
    for (const k of Object.keys(hd)) if (hd[k] === undefined) delete hd[k];
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: hd }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
    });
    r.on('error', reject);
    r.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
  });
  const key = authenticator();
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const o = await raw('POST', '/auth/claim/options', { body: { token } });
  assert.equal(o.status, 200, o.body);
  const v = await raw('POST', '/auth/claim/verify', { cookie: flowOf(o), body: { token, ...key.create(o.json, publicUrl) } });
  assert.equal(v.status, 200, v.body);
  const cookie = cookieOf(v);
  const close = () => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); });
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'state.json'), 'utf8'));
  return { g, raw, key, cookie, close, state, publicUrl, mcp: `${publicUrl}/mcp` };
}
const appPairs = (gw, over = {}) => {
  const base = [['response_type', 'code'], ['client_id', URL1], ['redirect_uri', 'https://app.example.com/oauth/cb'], ['code_challenge', CHALLENGE], ['code_challenge_method', 'S256'], ['state', 's1'], ['resource', gw.mcp], ['scope', 'mcp']];
  const out = base.filter(([k]) => !(k in over));
  for (const [k, v] of Object.entries(over)) if (v !== null) out.push([k, v]);
  return out;
};
const CONSENT_ID = /const consent = "([A-Za-z0-9_-]{43})";/;
async function authorize(gw, pairs) {
  const r = await gw.raw('GET', `/auth/grant/authorize?${form(pairs)}`, { cookie: gw.cookie });
  return { status: r.status, location: r.headers.location ?? null, page: r.body, consent: CONSENT_ID.exec(r.body)?.[1] ?? null };
}
// Allow on the consent page, with the owner's passkey: the URL the browser goes to next
async function allow(gw, consent) {
  const o = await gw.raw('POST', '/auth/grant/consent/options', { cookie: gw.cookie, body: { consent } });
  assert.equal(o.status, 200, o.body);
  const d = await gw.raw('POST', '/auth/grant/consent', { cookie: gw.cookie, body: { consent, decision: 'allow', assertion: gw.key.get(o.json, gw.publicUrl) } });
  assert.equal(d.status, 200, d.body);
  return new URL(d.json.redirect);
}
const text = (page) => page.replace(/<script>[\s\S]*$/, '').replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

test('G1: an app whose document names it is shown with its name and redirect host, and its code goes only to a listed redirect (a listed loopback on any port)', async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1, { redirect_uris: ['https://app.example.com/oauth/cb', 'http://127.0.0.1/callback'] })));
  const h = hooks();
  const gw = await box(h);
  try {
    const a = await authorize(gw, appPairs(gw));
    assert.equal(a.status, 200, a.page);
    const t = text(a.page);
    assert.match(t, /Let Example App sign in to your hub as you\?/);
    assert.match(t, /App: Example App, from app\.example\.com/);
    assert.match(t, /Sends you back to: app\.example\.com/);
    assert.doesNotMatch(a.page, /class="warn"/, 'an https redirect listed: no loopback warning');
    const back = await allow(gw, a.consent);
    assert.equal(`${back.origin}${back.pathname}`, 'https://app.example.com/oauth/cb');
    const code = back.searchParams.get('code');
    assert.match(code ?? '', /^[A-Za-z0-9_-]{43}$/);
    const tr = await gw.raw('POST', '/auth/grant/token', { type: 'application/x-www-form-urlencoded', headers: { origin: undefined }, body: form([['grant_type', 'authorization_code'], ['code', code], ['code_verifier', VERIFIER], ['client_id', URL1], ['redirect_uri', 'https://app.example.com/oauth/cb'], ['resource', gw.mcp]]) });
    assert.equal(tr.status, 200, tr.body);
    assert.equal(tr.json.scope, 'mcp');
    // the listed loopback redirect, on a port of the app's choosing
    const l = await authorize(gw, appPairs(gw, { redirect_uri: 'http://127.0.0.1:49152/callback' }));
    assert.equal(l.status, 200, l.page);
    const lb = await allow(gw, l.consent);
    assert.equal(`${lb.origin}${lb.pathname}`, 'http://127.0.0.1:49152/callback');
    assert.ok(lb.searchParams.get('code'));
    // anything the document doesn't list: the error page, never a redirect
    for (const r of ['https://app.example.com/oauth/other', 'http://127.0.0.1:49152/other', 'http://localhost:49152/callback', 'https://evil.example/oauth/cb']) {
      const x = await authorize(gw, appPairs(gw, { redirect_uri: r }));
      assert.equal(x.status, 400, r);
      assert.equal(x.location, null, r);
      assert.equal(x.consent, null, r);
    }
    assert.equal(site.hits.length, 1, 'one fetch for every sign-in within the hour');
  } finally { await gw.close(); }
});

test('G2: every refusal at authorize shows the same fixed words and never what came back', async () => {
  resetSite();
  const SECRET = 'SECRET-7f3a';
  const cases = {
    '/oauth/r404.json': json(`{"error":"${SECRET}"}`, 404),
    '/oauth/r302.json': (req, res) => { res.writeHead(302, { location: `/${SECRET}` }); res.end(SECRET); },
    '/oauth/rhtml.json': json(`<html>${SECRET}</html>`),
    '/oauth/rother.json': json(docFor('https://app.example.com/oauth/other.json', { client_name: SECRET })),
    '/oauth/rbig.json': json(docFor('https://app.example.com/oauth/rbig.json', { client_name: SECRET, pad: 'x'.repeat(6000) })),
  };
  for (const [p, h] of Object.entries(cases)) site.routes.set(p, h);
  const h = hooks({ answers: { 'loop.example.com': [{ address: '127.0.0.1', family: 4 }] } });
  const gw = await box(h);
  try {
    const pages = [];
    const urls = [...Object.keys(cases).map((p) => `https://app.example.com${p}`), 'https://loop.example.com/oauth/client.json', 'http://app.example.com/oauth/client.json', 'https://app.example.com/'];
    for (const url of urls) {
      const a = await authorize(gw, appPairs(gw, { client_id: url }));
      assert.equal(a.status, 400, url);
      assert.equal(a.location, null, `${url}: no redirect`);
      assert.ok(text(a.page).includes(NO_DETAILS), `${url}: the fixed reason`);
      assert.ok(!a.page.includes(SECRET), `${url}: nothing that came back`);
      pages.push(a.page);
    }
    assert.equal(new Set(pages).size, 1, 'every refusal is the same page');
    assert.equal(site.hits.length, Object.keys(cases).length, 'only the https URLs on public addresses were fetched');
  } finally { await gw.close(); }
});

test('G3: an app whose only redirects are loopback gets the plain-words warning on the consent page', async () => {
  resetSite();
  site.routes.set('/oauth/client.json', json(docFor(URL1, { client_name: 'Local Tool', redirect_uris: ['http://127.0.0.1/callback', 'http://localhost:8000/cb'] })));
  const gw = await box(hooks());
  try {
    const a = await authorize(gw, appPairs(gw, { redirect_uri: 'http://127.0.0.1:5000/callback' }));
    assert.equal(a.status, 200, a.page);
    const warn = /<p class="warn">([\s\S]*?)<\/p>/.exec(a.page)?.[1] ?? '';
    assert.match(text(warn), /Any program on .* can call itself "Local Tool"/);
    assert.match(text(warn), /Only a program on this computer will get the key/);
  } finally { await gw.close(); }
});

test('G4: an app that sends no label is labelled with its client_name cut to the label rule, or "an app"', async () => {
  resetSite();
  const names = {
    '/oauth/controls.json': ['\u0007\u001b\u202e ', 'an app'],
    '/oauth/cut.json': [`${'a'.repeat(39)}\u20ac and more`, 'a'.repeat(39)],
    '/oauth/plain.json': ['Example App', 'Example App'],
  };
  for (const [p, [name]] of Object.entries(names)) {
    const url = `https://app.example.com${p}`;
    site.routes.set(p, json(docFor(url, { client_name: name })));
  }
  const gw = await box(hooks());
  try {
    for (const [p, [, label]] of Object.entries(names)) {
      const url = `https://app.example.com${p}`;
      const a = await authorize(gw, appPairs(gw, { client_id: url }));
      assert.equal(a.status, 200, a.page);
      assert.ok(text(a.page).includes(`Computer: ${label} (the name it gave)`), `${p}: ${label}`);
      const back = await allow(gw, a.consent);
      const tr = await gw.raw('POST', '/auth/grant/token', { type: 'application/x-www-form-urlencoded', headers: { origin: undefined }, body: form([['grant_type', 'authorization_code'], ['code', back.searchParams.get('code')], ['code_verifier', VERIFIER], ['client_id', url], ['redirect_uri', 'https://app.example.com/oauth/cb'], ['resource', gw.mcp]]) });
      assert.equal(tr.status, 200, tr.body);
      const g = gw.state().grants.find((x) => x.client_id === url);
      assert.equal(g?.label, label, `${p}: the grant's label`);
    }
  } finally { await gw.close(); }
});

test.after(() => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }));
