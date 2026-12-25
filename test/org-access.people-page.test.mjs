// People on the hub's Settings (cloud/gateway.mjs and docs/devteam/dashboard/hub.html, kit-249): the
// gateway's /auth/people/* routes, the rules behind them (only the owner and admins read People, every
// change needs a fresh sign-in and the row's rev, nobody changes the owner's row but to rename it),
// what a removal ends at once (the person's requests, sign-ins, invites, devices, terminal and preview
// sockets), that a Full person's session does what the owner's does, /box.json's people and role, and
// the sections on the hub's Settings in Chrome. Tests for the org-access goal's measure are named
// 'org-access A<n>: …'. People, invites and sessions are seeded by writing the state file (the store
// re-reads a replaced file), as test/org-access.methods.test.mjs does.
// kit-1207: the owner's People in Chrome are in org-access.people-page.owner (parts 1-2) and .owner-changes
// (parts 3-4); the code the three files share is test/lib/kit-1207-people-page.mjs.
// Run: node --test test/org-access.people-page.test.mjs (Chrome checks need Node 22 and Chrome)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// the suite's shared env scrub (through the module's ./kit.mjs), the box's neighbours, a box and the hub in Chrome
import { within, listening, freePort, connectionsOf, closing, u, sleep, STALE, ECHO, seen, TTYD, peopleFile, row, mint, seedInvite, ownerOf, rowOf, STALE_AT, box, hubAs, toast, sent, clickText, textOf, personSel } from './lib/kit-1207-people-page.mjs';
import { canDrive } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const HUB_APP = path.join(repo, 'docs', 'devteam', 'apps', 'hub');
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const { newClaim } = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway', 'base.mjs')).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-people-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

const ACTIONS = ['invite', 'relink', 'revoke', 'rename', 'remove'];
const OWNER_ONLY = ['relink', 'revoke'];
const has = (list, yes, no = []) => yes.every((a) => list.includes(a)) && !no.some((a) => list.includes(a));

// the box's neighbours (test/lib/kit-1207-people-page.mjs) listen before any test; box() uses this file's gateway
await peopleFile(gateway);

// --- a gateway on a free port, and a browser's requests to it -------------------------------------
let made = 0;
async function gateway(name) {
  const tag = `${name}-${++made}`;
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const host = `box.localhost:${port}`;
  const ttydPage = path.join(tmp, `${tag}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'the gateway\'s copy of ttyd');
  const uploadsDir = path.join(tmp, `${tag}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(tmp, tag);
  const g = G.createGateway({ publicUrl, dir, ttydPort: TTYD, ttydPage, uploadsDir, hubApp: HUB_APP, log: (m) => logs.push(m) });
  const conns = connectionsOf(g.server);
  await listening(`${tag}'s gateway`, g.server, port);
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const file = path.join(dir, 'state.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  // on: 'term', an instance's or a preview's name, else the box's own
  const origin = (on) => (on ? `http://${on}.${host}` : publicUrl);
  const req = (method, route, { body, cookie = '', headers = {}, on, hold } = {}) => { let r; return within(`${tag}: ${method} ${on ? `${on}.` : ''}${route}`, new Promise((resolve, reject) => {
    const self = origin(on);
    const h = { host: new URL(self).host, ...(method !== 'GET' ? { origin: self, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers };
    r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h }, (res) => {
      let b = '';
      res.on('error', reject); // an answer cut off before its end
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
    });
    r.on('error', reject);
    const end = () => r.end(body === undefined || typeof body === 'string' ? body : JSON.stringify(body));
    if (hold) { r.flushHeaders(); hold.then(end); } else end();
  }), () => r.destroy(), { from: hold }); };
  // A WebSocket handshake on a name; resolves with the socket once it answers 101 (or the status)
  const ws = (on, route, cookie) => new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${route} HTTP/1.1\r\nhost: ${on}.${host}\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\nsec-websocket-version: 13\r\norigin: ${origin(on)}\r\ncookie: ${cookie}\r\n\r\n`));
    let b = '';
    opened.add(s);
    const t = setTimeout(() => { s.destroy(); resolve({ status: 0, socket: null }); }, 5000);
    s.on('error', () => {});
    s.on('close', () => { clearTimeout(t); resolve({ status: 0, socket: null }); });
    s.on('data', function head(c) { b += c; if (!b.includes('\r\n\r\n')) return; clearTimeout(t); s.off('data', head); resolve(b.startsWith('HTTP/1.1 101') ? { status: 101, socket: s } : { status: Number(b.split(' ')[1]), socket: null }); });
  });
  // every socket a test opened goes with the gateway, whatever the test asserted before it got there
  const opened = new Set();
  return { g, port, publicUrl, host, logs, token, dir, file, state, write, req, ws, close: () => { for (const s of opened) s.destroy(); return closing(`${tag}'s gateway`, g.server, conns); } };
}
// Is a socket still relayed? A ping comes back within a second, or it doesn't.
const alive = (s) => new Promise((resolve) => {
  if (!s || s.destroyed) return resolve(false);
  const t = setTimeout(() => resolve(false), 1000);
  s.once('data', () => { clearTimeout(t); resolve(true); });
  s.once('close', () => { clearTimeout(t); resolve(false); });
  s.write('ping');
});
const closedWithin = (s, ms) => new Promise((resolve) => { if (s.destroyed) return resolve(true); const t = setTimeout(() => resolve(false), ms); s.once('close', () => { clearTimeout(t); resolve(true); }); });

const post = (gw, action, cookie, body) => gw.req('POST', `/auth/people/${action}`, { cookie, body });
// a body each action would take for this row, at its rev
const bodyFor = (action, p) => (action === 'invite' ? { name: `New ${crypto.randomBytes(3).toString('hex')}`, level: 'full' } : action === 'rename' ? { id: p.id, rev: p.rev, name: `${p.name} B` } : { id: p.id, rev: p.rev });
// No key material nor devices in a People body (kit-1104). One assert per word, read against every
// field name at any depth, never against the body's text, where a random person id can hold "jwk";
// then one per kind of secret the state holds, its people's and the box's own (kit-1107), read against
// every string value. Each failure names its word or kind of secret and the path where it sat, never
// the value: the assert compares the path alone, since a reporter prints whatever it compares (kit-2003).
const KEY_WORDS = ['key', 'jwk', 'endpoint', 'device', 'pushsubs', 'p256dh', 'auth'];
const fieldsOf = (v, at, out = []) => {
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const p = Array.isArray(v) ? `${at}[${k}]` : `${at}.${k}`;
      out.push({ name: Array.isArray(v) ? null : k, at: p, value: x });
      fieldsOf(x, p, out);
    }
  }
  return out;
};
const secretsOf = (s) => {
  const methods = (s.people ?? []).flatMap((p) => p.methods ?? []);
  const subs = [...(s.pushSubs ?? []), ...(s.people ?? []).flatMap((p) => p.pushSubs ?? [])];
  const tops = s.passkeys ?? [];
  return {
    'passkey id': [...methods.map((m) => m.key), ...tops.map((k) => k.id)],
    'passkey public key': [...methods, ...tops.map((k) => ({ data: k }))].flatMap((m) => [m.data?.jwk?.x, m.data?.jwk?.y]),
    'push endpoint': subs.map((x) => x.endpoint),
    'push key': subs.flatMap((x) => [x.p256dh, x.auth]),
    // the PEM's base64 alone, so the key is found with or without its BEGIN and END lines
    'thread-signing private key': (s.threadKey?.privateKey ?? '').split('\n').filter((l) => !l.startsWith('-----')),
    'push-signing private key': [s.vapid?.jwk?.d],
    'push-signing public key': [s.vapid?.jwk?.x, s.vapid?.jwk?.y, s.vapid?.publicKey],
    'session hash': [...(s.sessions ?? []), ...(s.peopleSessions ?? [])].map((x) => x.hash),
    'invite hash': (s.invites ?? []).map((x) => x.hash),
    // one kind per place a grant keeps a hash, so each must be held
    'grant refresh hash': (s.grants ?? []).map((g) => g.refresh_hash),
    'grant spent refresh hash': (s.grants ?? []).flatMap((g) => g.refresh_spent),
    'grant access hash': (s.grants ?? []).flatMap((g) => g.access.map((a) => a.hash)),
    'claim hash': [s.claimHash],
  };
};
function noKeyMaterial(json, state) {
  const fields = fieldsOf(json, 'body');
  for (const w of KEY_WORDS) {
    const hit = fields.find((f) => f.name?.toLowerCase().includes(w));
    assert.equal(hit?.at, undefined, `no "${w}" field in People: at ${hit?.at}`);
  }
  const strings = fields.filter((f) => typeof f.value === 'string');
  for (const [kind, list] of Object.entries(secretsOf(state))) {
    const secrets = list.filter((x) => typeof x === 'string' && x.length >= 16);
    assert.ok(secrets.length > 0, `the box holds a ${kind} to look for`);
    const hit = strings.find((f) => secrets.some((x) => f.value.includes(x)));
    assert.equal(hit?.at, undefined, `no ${kind} in People: at ${hit?.at}`);
  }
}
// A computer signed in to the hub as the owner and refreshed once, through the gateway's own routes (as
// test/gateway-grant.test.mjs does): its grant holds a refresh hash, a spent one and access hashes.
async function signInComputer({ gw, owner: cookie, ownerKey }) {
  const verifier = u(crypto.randomBytes(32));
  const app = { client_id: 'devteam', redirect_uri: 'http://127.0.0.1:53682/cb' };
  const resource = `${gw.publicUrl}/`;
  const ok = (r, what) => { assert.equal(r.status, 200, `${what}: ${r.status}`); return r; };
  const page = ok(await gw.req('GET', `/auth/grant/authorize?${new URLSearchParams({ ...app, resource, response_type: 'code', code_challenge: u(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', label: 'a laptop' })}`, { cookie }), 'the consent page');
  const consent = /const consent = "([\w-]+)";/.exec(page.body)?.[1];
  const o = ok(await gw.req('POST', '/auth/grant/consent/options', { cookie, body: { consent } }), 'the consent\'s challenge');
  const allowed = ok(await gw.req('POST', '/auth/grant/consent', { cookie, body: { consent, decision: 'allow', assertion: ownerKey.get(o.json, gw.publicUrl) } }), 'Allow');
  const token = async (what, fields) => ok(await gw.req('POST', '/auth/grant/token', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...app, resource, ...fields }).toString() }), what).json;
  const first = await token('the code\'s tokens', { grant_type: 'authorization_code', code: new URL(allowed.json.redirect).searchParams.get('code'), code_verifier: verifier });
  await token('a refresh', { grant_type: 'refresh_token', refresh_token: first.refresh_token });
}
const refused = (r, status, code, what) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.body}`); assert.equal(r.json?.code, code, `${what}: ${r.body}`); assert.equal(typeof r.json?.error, 'string', what); };

// --- A3: who gets People, and that every change needs a fresh sign-in and the row's rev ------------

test('org-access A3: the owner reads People with a session only, each row with the actions they may take', async () => {
  const B = await box('a3-list');
  try {
    // the gateway makes each of its signing keys when first asked for it: both sit in the state before People is read
    B.gw.g.threadPublicKey();
    assert.equal((await B.gw.req('GET', '/box.json', { cookie: B.ownerStale })).status, 200, 'the push-signing pair, made for /box.json');
    await signInComputer(B);
    newClaim({ load: B.gw.state, save: B.gw.write }); // a claim link's hash, as devteam-reclaim writes it
    const r = await B.gw.req('GET', '/auth/people/list', { cookie: B.ownerStale });
    assert.equal(r.status, 200, `a session signed in ten minutes ago reads it: ${r.body}`);
    noKeyMaterial(r.json, B.gw.state()); // before any assert that would print a part of the body
    assert.deepEqual(r.json.viewer, { id: B.ownerRow.id, role: 'owner', invite: true });
    const by = Object.fromEntries(r.json.people.map((p) => [p.name, p]));
    assert.deepEqual(r.json.people.map((p) => p.name), ['Owner', 'Sam Rivera', 'Ana Costa', 'Lee Park'], 'the owner first, then as they were added');
    assert.deepEqual(by.Owner.actions, ['rename'], 'the owner\'s own row: only Rename');
    assert.equal(by.Owner.you, true);
    for (const n of ['Ana Costa', 'Sam Rivera']) assert.ok(has(by[n].actions, ['rename', 'relink', 'remove'], ['revoke']), `${n}, who joined: Rename, Send a new link, Remove, and no Revoke: ${by[n].actions}`);
    assert.ok(has(by['Lee Park'].actions, ['revoke'], ['relink', 'remove']), `someone who hasn't joined: Revoke, not a new link nor Remove: ${by['Lee Park'].actions}`);
    assert.deepEqual({ kind: by['Lee Park'].link?.kind, expired: by['Lee Park'].link?.expired }, { kind: 'invite', expired: false });
    assert.equal(typeof by['Lee Park'].link.expires, 'number');
    assert.deepEqual([by.Owner.methods, by['Ana Costa'].methods, by['Lee Park'].methods], [1, 1, 0], 'how many sign-in methods each has');
    assert.deepEqual(Object.keys(by['Ana Costa']).sort(), ['actions', 'added_at', 'id', 'last_seen', 'level', 'link', 'methods', 'name', 'rev', 'role', 'you']);
    // a person id is random base32 (gateway.mjs newId), so it can spell a word: one that does trips nothing
    const s0 = B.gw.state();
    B.gw.write({ ...s0, people: [...s0.people, { ...row('Kim Jo'), id: 'p-jwkendpointk' }] });
    const kim = await B.gw.req('GET', '/auth/people/list', { cookie: B.ownerStale });
    assert.ok(kim.json.people.some((p) => p.id === 'p-jwkendpointk'), `the row whose id spells words is listed: ${kim.body}`);
    noKeyMaterial(kim.json, B.gw.state());
    B.gw.write(s0);
    // a new link to someone who joined: their row stays as it was, with Revoke first and no new link
    seedInvite(B.gw, B.ana.id);
    const again = (await B.gw.req('GET', '/auth/people/list', { cookie: B.ownerStale })).json.people.find((p) => p.id === B.ana.id);
    assert.equal(again.link.kind, 'new-link');
    assert.ok(has(again.actions, ['revoke', 'rename', 'remove'], ['relink']), `a link out: Revoke first, no second link: ${again.actions}`);
    assert.equal(again.actions[0], 'revoke');
    // the stand-in owner: a claimed box whose owner row isn't written yet reads People as the owner
    const t = B.gw.state();
    B.gw.write({ ...t, people: t.people.filter((p) => p.role !== 'owner') });
    const st = await B.gw.req('GET', '/auth/people/list', { cookie: B.owner });
    assert.equal(st.status, 200, `the stand-in owner: ${st.body}`);
    assert.deepEqual([st.json.viewer.id, st.json.viewer.role], [null, 'owner']);
    assert.ok(st.json.people.every((p) => p.you === false && p.role !== 'owner'), 'no owner row, and no row is theirs');
    // someone who never joined and whose link was swept (an invite's save keeps only live ones)
    const u = B.gw.state();
    B.gw.write({ ...u, invites: u.invites.filter((x) => x.person !== B.lee.id) });
    const lee = (await B.gw.req('GET', '/auth/people/list', { cookie: B.owner })).json.people.find((p) => p.id === B.lee.id);
    assert.deepEqual([lee.link, has(lee.actions, ['remove'], ['revoke', 'relink'])], [null, true], `no link left: Remove only, nothing to revoke: ${lee.actions}`);
    const sb = (await B.gw.req('GET', '/box.json', { cookie: B.owner })).json;
    assert.deepEqual([sb.role, sb.people], ['owner', `${B.gw.publicUrl}/auth/people/list`], 'the stand-in owner\'s /box.json names People');
  } finally { await B.gw.close(); }
});

test('org-access A3: an admin reads People with no owner-only action; a member and anyone signed out are refused it', async () => {
  const B = await box('a3-who');
  try {
    const a = await B.gw.req('GET', '/auth/people/list', { cookie: B.samC });
    assert.equal(a.status, 200, a.body);
    assert.deepEqual(a.json.viewer, { id: B.sam.id, role: 'admin', invite: false });
    assert.equal(a.json.people.length, 4, 'an admin sees every row, pending links included');
    assert.deepEqual(a.json.people[0].actions, [], 'an admin has no action on the owner\'s row');
    for (const x of a.json.people) assert.ok(has(x.actions, [], OWNER_ONLY), `an admin is offered no owner-only action: ${x.name} ${x.actions}`);
    refused(await B.gw.req('GET', '/auth/people/list', { cookie: B.anaC }), 403, 'not-allowed', 'a member');
    assert.equal((await B.gw.req('GET', '/auth/people/list')).status, 401, 'signed out');
  } finally { await B.gw.close(); }
});

test('org-access A3: every People action needs a fresh sign-in, refused with fresh-sign-in, and changes nothing', async () => {
  const B = await box('a3-fresh');
  try {
    const before = B.gw.state();
    for (const action of ACTIONS) {
      const target = action === 'revoke' ? B.lee : B.ana;
      refused(await post(B.gw, action, B.ownerStale, bodyFor(action, target)), 403, 'fresh-sign-in', `the owner's ${action}, signed in ten minutes ago`);
    }
    assert.deepEqual({ people: B.gw.state().people, invites: B.gw.state().invites }, { people: before.people, invites: before.invites }, 'nothing changed');
  } finally { await B.gw.close(); }
});

test('org-access A3: a member is refused every People action, an admin every owner-only one', async () => {
  const B = await box('a3-roles');
  try {
    const before = B.gw.state();
    for (const action of ACTIONS) refused(await post(B.gw, action, B.anaC, bodyFor(action, action === 'revoke' ? B.lee : B.sam)), 403, 'not-allowed', `a member's ${action}`);
    for (const action of ['invite', 'relink', 'revoke']) refused(await post(B.gw, action, B.samC, bodyFor(action, action === 'revoke' ? B.lee : B.ana)), 403, 'not-allowed', `an admin's ${action}`);
    // kit-253 lets admins rename and remove; never someone who hasn't joined, nor the owner (A8)
    for (const action of ['rename', 'remove']) refused(await post(B.gw, action, B.samC, bodyFor(action, B.lee)), 403, 'not-allowed', `an admin's ${action} of someone who never joined`);
    assert.deepEqual({ people: B.gw.state().people, invites: B.gw.state().invites }, { people: before.people, invites: before.invites }, 'nothing changed');
  } finally { await B.gw.close(); }
});

test('org-access A3: a change from a stale tab is refused: an old rev, or a person since removed', async () => {
  const B = await box('a3-rev');
  try {
    // a rev the row never had, and then one it had before a change
    for (const action of ['rename', 'remove', 'relink', 'revoke']) refused(await post(B.gw, action, B.owner, bodyFor(action, { ...(action === 'revoke' ? B.lee : B.ana), rev: 99 })), 409, 'stale', `${action} at a rev the row never had`);
    refused(await post(B.gw, 'rename', B.owner, { id: B.ana.id, rev: 'one', name: 'Ana' }), 409, 'stale', 'a rev that isn\'t a number');
    refused(await post(B.gw, 'rename', B.owner, { id: B.ana.id, rev: String(rowOf(B.gw, B.ana.id).rev), name: 'Ana' }), 409, 'stale', 'a rev sent as a string');
    refused(await post(B.gw, 'rename', B.owner, { id: 7, rev: 1, name: 'Ana' }), 409, 'stale', 'an id that isn\'t a string');
    const stale = await post(B.gw, 'remove', B.owner, { id: B.ana.id, rev: 99 });
    assert.equal(stale.json?.error, STALE, 'in the words the hub shows');
    const s = B.gw.state();
    B.gw.write({ ...s, people: s.people.map((p) => (p.id === B.ana.id ? { ...p, name: 'Ana C', rev: 2 } : p)) });
    for (const action of ['rename', 'remove', 'relink']) refused(await post(B.gw, action, B.owner, bodyFor(action, { ...B.ana, rev: 1 })), 409, 'stale', `${action} at the row's old rev`);
    const o = ownerOf(B.gw);
    refused(await post(B.gw, 'rename', B.samC, { id: o.id, rev: o.rev + 5, name: 'X' }), 409, 'stale', 'an admin at a wrong rev: the rev is asked before who may');
    // Sam removed meanwhile (by another tab): nothing brings him back
    const t = B.gw.state();
    B.gw.write({ ...t, people: t.people.filter((p) => p.id !== B.sam.id) });
    for (const action of ['rename', 'remove', 'relink']) refused(await post(B.gw, action, B.owner, bodyFor(action, B.sam)), 409, 'stale', `${action} of someone removed`);
    refused(await post(B.gw, 'revoke', B.owner, { id: B.ana.id, rev: 2 }), 409, 'stale', 'a revoke with no link to revoke');
    refused(await post(B.gw, 'rename', B.owner, ['a list']), 400, 'bad-request', 'a body that isn\'t an object');
    refused(await B.gw.req('POST', '/auth/people/list', { cookie: B.owner, body: {} }), 405, 'bad-request', 'a POST to the list');
    refused(await B.gw.req('GET', '/auth/people/rename', { cookie: B.owner }), 404, 'not-found', 'a GET of an action');
    assert.deepEqual([rowOf(B.gw, B.sam.id), rowOf(B.gw, B.ana.id).name], [null, 'Ana C'], 'nothing changed');
  } finally { await B.gw.close(); }
});

test('org-access A3: Your sign-in learns how long the sign-in stays fresh, beside its methods and notices', async () => {
  const B = await box('a3-freshms');
  try {
    const f = await B.gw.req('GET', '/auth/method/list', { cookie: B.owner });
    assert.equal(f.status, 200, f.body);
    assert.ok(Number.isInteger(f.json.fresh_ms) && f.json.fresh_ms > 4 * 60e3 && f.json.fresh_ms <= 5 * 60e3, `just signed in: about five minutes left: ${f.json.fresh_ms}`);
    assert.ok(Array.isArray(f.json.methods) && f.json.methods.length === 1 && Array.isArray(f.json.notices), 'methods and notices as they were');
    assert.equal((await B.gw.req('GET', '/auth/method/list', { cookie: B.ownerStale })).json.fresh_ms, 0, 'signed in ten minutes ago: none left');
    assert.equal((await B.gw.req('GET', '/auth/method/list', { cookie: B.anaC })).json.fresh_ms > 0, true, 'a member\'s own, too');
  } finally { await B.gw.close(); }
});

test('org-access A3: a change whose body arrives after its row went, or its session ended, writes nothing', async () => {
  const B = await box('a3-race');
  try {
    let go;
    const held = B.gw.req('POST', '/auth/people/rename', { cookie: B.owner, body: { id: B.ana.id, rev: B.ana.rev, name: 'Ana Back' }, hold: new Promise((r) => { go = r; }) });
    await sleep(300);
    const s = B.gw.state();
    B.gw.write({ ...s, people: s.people.filter((p) => p.id !== B.ana.id) });
    go();
    const r = await held;
    assert.ok([401, 409].includes(r.status), `the row went while its body waited: ${r.status} ${r.body}`);
    assert.equal(rowOf(B.gw, B.ana.id), null, 'nothing brings her back');
    let go2;
    const held2 = B.gw.req('POST', '/auth/people/rename', { cookie: B.owner, body: { id: B.sam.id, rev: B.sam.rev, name: 'Sam R' }, hold: new Promise((r2) => { go2 = r2; }) });
    await sleep(300);
    const t = B.gw.state();
    B.gw.write({ ...t, peopleSessions: [], sessions: [] });
    go2();
    assert.equal((await held2).status, 401, 'the session ended while its body waited');
    assert.equal(rowOf(B.gw, B.sam.id).name, 'Sam Rivera', 'nothing renamed');
    // a sign-in fresh when the headers came, but not by the time the body did
    const o = ownerOf(B.gw);
    const late = mint(B.gw, o, { at: Date.now() - (5 * 60e3 - 2500) });
    let go3;
    const held3 = B.gw.req('POST', '/auth/people/rename', { cookie: late, body: { id: o.id, rev: o.rev, name: 'Late Name' }, hold: new Promise((r3) => { go3 = r3; }) });
    await sleep(4000);
    go3();
    refused(await held3, 403, 'fresh-sign-in', 'fresh when the headers came, not when the body did');
    assert.equal(ownerOf(B.gw).name, o.name, 'nothing renamed');
  } finally { await B.gw.close(); }
});

test('org-access A3: an admin made a member while their change\'s body waits is refused, and writes nothing', async () => {
  const B = await box('a3-demoted');
  let go;
  const held = B.gw.req('POST', '/auth/people/rename', { cookie: B.samC, body: { id: B.ana.id, rev: B.ana.rev, name: 'Ana Late' }, hold: new Promise((r) => { go = r; }) });
  try {
    await sleep(300);
    const d = await post(B.gw, 'role', B.owner, { id: B.sam.id, rev: rowOf(B.gw, B.sam.id).rev, role: 'member' });
    assert.equal(d.status, 200, `the owner takes Admin from Sam: ${d.body}`);
    go();
    assert.equal((await held).status, 401, 'the role is asked again once the body is in');
    assert.equal(rowOf(B.gw, B.ana.id).name, 'Ana Costa', 'nothing renamed');
  } finally { go?.(); await held.catch(() => {}); await B.gw.close(); }
});

test('org-access A3: a name is required, one line, at most 60 characters and unique ignoring case', async () => {
  const B = await box('a3-names');
  try {
    for (const [name, code] of [['', 'bad-name'], ['   ', 'bad-name'], ['a\nb', 'bad-name'], ['a‮b', 'bad-name'], ['x'.repeat(61), 'bad-name'], ['a\u2066b', 'bad-name'], ['a\u2069b', 'bad-name'], ['\u{1F600}'.repeat(61), 'bad-name'], [7, 'bad-name'], ['owner', 'name-taken'], [' SAM RIVERA ', 'name-taken']]) refused(await post(B.gw, 'rename', B.owner, { id: B.ana.id, rev: 1, name }), 400, code, `rename to ${JSON.stringify(name)}`);
    assert.equal(rowOf(B.gw, B.ana.id).name, 'Ana Costa', 'nothing changed');
    const wide = await post(B.gw, 'rename', B.owner, { id: B.lee.id, rev: 1, name: '\u{1F600}'.repeat(60) });
    assert.equal(wide.status, 200, `60 characters counted as characters, not UTF-16 units: ${wide.body}`);
    const s = B.gw.state();
    B.gw.write({ ...s, people: s.people.map((p) => (p.id === B.ana.id ? { ...p, name: '\u00c1na Costa' } : p)) });
    refused(await post(B.gw, 'rename', B.owner, { id: B.sam.id, rev: 1, name: 'A\u0301na Costa' }), 400, 'name-taken', 'Sam renamed to Ana\'s name in another Unicode form');
    assert.equal(rowOf(B.gw, B.sam.id).name, 'Sam Rivera', 'nothing renamed');
  } finally { await B.gw.close(); }
});

test('org-access A3: the owner renames anyone, themselves included, and rev moves on', async () => {
  const B = await box('a3-rename');
  try {
    const ok = await post(B.gw, 'rename', B.owner, { id: B.ana.id, rev: 1, name: '  Ana Costa-Lima ' });
    assert.equal(ok.status, 200, ok.body);
    assert.deepEqual(ok.json, { ok: true, rev: 2 });
    assert.deepEqual([rowOf(B.gw, B.ana.id).name, rowOf(B.gw, B.ana.id).rev], ['Ana Costa-Lima', 2], 'trimmed, and a new rev');
    assert.equal((await post(B.gw, 'rename', B.owner, { id: B.ana.id, rev: 2, name: 'ana costa-lima' })).status, 200, 'their own name in other case is no clash');
    const o = ownerOf(B.gw);
    const me = await post(B.gw, 'rename', B.owner, { id: o.id, rev: o.rev, name: 'Robin Hale' });
    assert.equal(me.status, 200, `the owner renames their own row: ${me.body}`);
    assert.equal(ownerOf(B.gw).name, 'Robin Hale');
  } finally { await B.gw.close(); }
});

test('org-access A3: Revoke: someone who never joined goes with their link; someone who joined keeps their row', async () => {
  const B = await box('a3-revoke');
  try {
    const r = await post(B.gw, 'revoke', B.owner, { id: B.lee.id, rev: 1 });
    assert.equal(r.status, 200, r.body);
    assert.deepEqual([rowOf(B.gw, B.lee.id), B.gw.state().invites.length], [null, 0], 'Lee\'s row goes with the only link');
    seedInvite(B.gw, B.ana.id, { expires: Date.now() - 1000 });
    seedInvite(B.gw, B.ana.id);
    assert.equal((await post(B.gw, 'revoke', B.owner, { id: B.ana.id, rev: 1 })).status, 200);
    assert.deepEqual([rowOf(B.gw, B.ana.id)?.name, B.gw.state().invites.length], ['Ana Costa', 0], 'Ana stays; only the link goes');
  } finally { await B.gw.close(); }
});

test('org-access A3: /box.json names People for the owner and admins, and each person\'s role', async () => {
  const B = await box('a3-boxjson');
  try {
    const of = async (cookie) => (await B.gw.req('GET', '/box.json', { cookie })).json;
    const o = await of(B.owner);
    assert.deepEqual([o.box, o.role, o.people], [2, 'owner', `${B.gw.publicUrl}/auth/people/list`]);
    const a = await of(B.samC);
    assert.deepEqual([a.role, a.people], ['admin', `${B.gw.publicUrl}/auth/people/list`]);
    const m = await of(B.anaC);
    assert.equal(m.role, 'member');
    assert.equal(Object.hasOwn(m, 'people'), false, 'a member\'s has no People');
  } finally { await B.gw.close(); }
});

// --- A6: a Full person's session does what the owner's does ----------------------------------------

test('org-access A6: a Full member\'s session signs the owner\'s posts, as the owner\'s does', async () => {
  const B = await box('a6-signed');
  try {
    const pub = crypto.createPublicKey(B.gw.g.threadPublicKey());
    for (const [route, domain, body] of [['/api/pane-answer', 'devteam-pane-answer-v1', { digest: 'a'.repeat(40), option: 1, token: 't' }], ['/api/owner-setting', 'devteam-owner-setting-v1', { key: 'max_active_tickets', value: 7 }]]) {
      for (const [who, cookie] of [['the owner', B.owner], ['Ana', B.anaC]]) {
        const r = await B.gw.req('POST', route, { on: 'echo', cookie, body });
        assert.equal(r.status, 200, `${who}'s ${route}: ${r.body}`);
        const h = seen.echo.at(-1).headers;
        const bytes = Buffer.from(`${domain}\n${ECHO}\n${h['x-devteam-gateway-ts']}\n${h['x-devteam-gateway-nonce']}\n${crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex')}`);
        assert.equal(crypto.verify(null, bytes, pub, Buffer.from(h['x-devteam-gateway-sig'] ?? '', 'base64url')), true, `${who}'s ${route} is signed`);
      }
    }
  } finally { await B.gw.close(); }
});

test('org-access A6: a Full member\'s session reaches the operator\'s threads, as the owner\'s does', async () => {
  const B = await box('a6-operator');
  try {
    for (const [who, cookie] of [['the owner', B.owner], ['Ana', B.anaC]]) {
      const n = seen.hub.length;
      const r = await B.gw.req('POST', '/operator/thread-new', { cookie, body: { text: `from ${who}` } });
      assert.equal(r.status, 200, `${who}: ${r.body}`);
      const got = seen.hub.slice(n).find((x) => x.url === '/operator/thread-new');
      assert.ok(got, `${who}'s press reached the hub`);
      assert.match(got.headers['x-devteam-gateway-sig'] ?? '', /^[\w-]{40,}$/, `${who}'s press is signed for the hub`);
    }
  } finally { await B.gw.close(); }
});

test('org-access A6: a Full member\'s session opens the terminal and its socket, as the owner\'s does', async () => {
  const B = await box('a6-term');
  try {
    for (const [who, cookie] of [['the owner', B.owner], ['Ana', B.anaC]]) {
      const page = await B.gw.req('GET', '/', { on: 'term', cookie });
      assert.equal(page.status, 200, `${who}'s terminal page`);
      const w = await B.gw.ws('term', '/ws', cookie);
      assert.equal(w.status, 101, `${who}'s terminal socket`);
      assert.equal(await alive(w.socket), true, `${who}'s socket relays`);
      w.socket.destroy();
    }
  } finally { await B.gw.close(); }
});

test('org-access A6: a Full member\'s session opens the publish page, as the owner\'s does', async () => {
  const B = await box('a6-publish');
  try {
    const nav = { 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' };
    const route = `/public/publish?port=${ECHO}&slug=x`;
    const o = await B.gw.req('GET', route, { cookie: B.owner, headers: nav });
    const a = await B.gw.req('GET', route, { cookie: B.anaC, headers: nav });
    assert.equal(o.status, 200, o.body.slice(0, 200));
    assert.equal(a.status, 200, `Ana's publish page: ${a.body.slice(0, 200)}`);
    const p = await B.gw.req('POST', '/public/publish', { cookie: B.anaC, body: { port: ECHO, items: [] } });
    assert.equal(p.status, 400, `Ana's publish reaches its own checks: ${p.body}`);
  } finally { await B.gw.close(); }
});

test('org-access A6: a Full member\'s session posts to a dashboard, as the owner\'s does', async () => {
  const B = await box('a6-dash');
  try {
    for (const [who, cookie] of [['the owner', B.owner], ['Ana', B.anaC]]) {
      const n = seen.echo.length;
      const r = await B.gw.req('POST', '/api/fleet', { on: 'echo', cookie, body: { op: 'drain' }, headers: { 'sec-fetch-site': 'same-origin' } });
      assert.equal(r.status, 200, `${who}: ${r.body}`);
      assert.equal(seen.echo.slice(n).some((x) => x.method === 'POST' && x.url === '/api/fleet'), true, `${who}'s post reached the dashboard`);
    }
  } finally { await B.gw.close(); }
});

test('org-access A6: a Full member\'s session opens artifacts under a capability that ends with it', async () => {
  const B = await box('a6-artifact');
  try {
    const frame = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' };
    const opaque = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' };
    const af = await B.gw.req('GET', '/artifact/main/x/?v=1', { on: 'echo', cookie: B.anaC, headers: frame });
    assert.equal(af.status, 302, `Ana's artifact frame goes under a capability: ${af.body}`);
    const cap = /^(\/c\/[^/]+)\//.exec(af.headers.location ?? '')?.[1];
    assert.ok(cap, af.headers.location);
    assert.equal((await B.gw.req('GET', `${cap}/artifact/main/x/a.js`, { on: 'echo', headers: opaque })).status, 200, 'its files load with no cookie');
    assert.equal((await B.gw.req('POST', '/auth/logout', { cookie: B.anaC, body: {} })).status, 200);
    assert.equal((await B.gw.req('GET', `${cap}/artifact/main/x/a.js`, { on: 'echo', headers: opaque })).status, 403, 'and end with her session');
  } finally { await B.gw.close(); }
});

// --- A7: removing a person ends their access at once ----------------------------------------------

test('org-access A7: after Remove, the person\'s next request is refused, their passkey signs no one in, and their invites and devices go', async () => {
  const B = await box('a7-access');
  try {
    const link = seedInvite(B.gw, B.ana.id);
    const before = B.gw.state();
    const others = (x) => ({ rows: x.people.filter((q) => q.id === B.sam.id || q.id === B.lee.id), sessions: (x.peopleSessions ?? []).filter((q) => q.person !== B.ana.id), invites: (x.invites ?? []).filter((q) => q.person !== B.ana.id) });
    const r = await post(B.gw, 'remove', B.owner, { id: B.ana.id, rev: 1 });
    assert.equal(r.status, 200, r.body);
    assert.equal((await B.gw.req('GET', '/box.json', { cookie: B.anaC })).status, 401, 'her next request');
    const s = B.gw.state();
    assert.equal(rowOf(B.gw, B.ana.id), null, 'her row, methods and devices');
    assert.equal(JSON.stringify(s).includes('web.push.apple.com/ana'), false, 'her push subscription');
    assert.deepEqual((s.peopleSessions ?? []).filter((x) => x.person === B.ana.id), [], 'her sessions');
    assert.deepEqual((s.invites ?? []).filter((x) => x.person === B.ana.id), [], 'her invites');
    // no one else's: Sam's and Lee's rows, Sam's session, Lee's invite, each as it was
    assert.deepEqual(others(s), others(before), 'everyone else\'s rows, sessions and invites are as they were');
    assert.equal(others(s).sessions.length > 0 && others(s).invites.length > 0, true, 'there was something else to keep');
    const o = await B.gw.req('POST', '/auth/login/options', { body: {} });
    const flow = o.cookies.map((c) => c.split(';')[0]).join('; ');
    const v = await B.gw.req('POST', '/auth/login/verify', { cookie: flow, body: B.anaKey.get(o.json, B.gw.publicUrl) });
    assert.notEqual(v.status, 200, `her passkey: ${v.body}`);
    assert.match(v.body, /unknown passkey/, 'her passkey is no one\'s now');
    assert.equal(v.cookies.some((c) => c.startsWith('devteam_session=') && !c.startsWith('devteam_session=;')), false, 'and opens no session');
    const st = await B.gw.req('POST', '/auth/method/passkey/start', { body: { purpose: 'invite', token: link } });
    assert.equal(st.status, 403, 'an invite made for her before the removal');
    assert.equal(st.json?.error, 'This invite has expired or was used; ask for a new one.');
    assert.equal((await B.gw.req('GET', '/box.json', { cookie: B.owner })).status, 200, 'the owner is still in');
    assert.equal((await B.gw.req('GET', '/box.json', { cookie: B.samC })).status, 200, 'Sam is still in');
    assert.equal((await B.gw.req('POST', '/auth/claim/invite', { body: { token: B.leeToken } })).status, 200, 'Lee\'s link still opens');
  } finally { await B.gw.close(); }
});

test('org-access A7: Remove closes the person\'s open terminal and preview sockets at once, and no one else\'s', async () => {
  const B = await box('a7-sockets');
  try {
    // the preview's name known to the gateway: a first request on it reads the hub's list
    assert.equal((await B.gw.req('GET', '/', { on: 'cool-tiger', cookie: B.owner, headers: { 'sec-fetch-mode': 'cors', accept: '*/*' } })).status, 200, 'the preview answers');
    const term = await B.gw.ws('term', '/ws', B.anaC);
    const prev = await B.gw.ws('cool-tiger', '/hmr', B.anaC);
    const ownerTerm = await B.gw.ws('term', '/ws', B.owner);
    const samPrev = await B.gw.ws('cool-tiger', '/hmr', B.samC);
    assert.deepEqual([term.status, prev.status, ownerTerm.status, samPrev.status], [101, 101, 101, 101], 'all four open');
    const r = await post(B.gw, 'remove', B.owner, { id: B.ana.id, rev: 1 });
    assert.equal(r.status, 200, r.body);
    assert.equal(await closedWithin(term.socket, 1000), true, 'her terminal socket closes');
    assert.equal(await closedWithin(prev.socket, 1000), true, 'her preview socket closes');
    assert.equal(await alive(ownerTerm.socket), true, 'the owner\'s terminal stays');
    assert.equal(await alive(samPrev.socket), true, 'Sam\'s preview stays');
    for (const s of [ownerTerm.socket, samPrev.socket]) s.destroy();
  } finally { await B.gw.close(); }
});

// --- A8: nobody changes the owner's row but to rename it -------------------------------------------

test('org-access A8: nobody removes the owner, the owner included', async () => {
  const B = await box('a8-remove');
  try {
    const o = ownerOf(B.gw);
    refused(await post(B.gw, 'remove', B.owner, { id: o.id, rev: o.rev }), 403, 'not-allowed', 'the owner removing themselves');
    assert.deepEqual([ownerOf(B.gw), B.gw.state().passkeys.length], [o, 1], 'the owner\'s row and passkey are as they were');
  } finally { await B.gw.close(); }
});

test('org-access A8: nobody sends the owner a new link, the owner included', async () => {
  const B = await box('a8-relink');
  try {
    const o = ownerOf(B.gw);
    refused(await post(B.gw, 'relink', B.owner, { id: o.id, rev: o.rev }), 403, 'not-allowed', 'a new link to the owner');
    assert.deepEqual(B.gw.state().invites.filter((x) => x.person === o.id), [], 'no invite names the owner');
  } finally { await B.gw.close(); }
});

test('org-access A8: nobody makes the owner View, the owner included', async () => {
  const B = await box('a8-level');
  try {
    const o = ownerOf(B.gw);
    for (const [who, cookie] of [['the owner', B.owner], ['an admin', B.samC]]) {
      const lv = await post(B.gw, 'level', cookie, { id: o.id, rev: o.rev, level: 'view' });
      assert.ok(lv.status >= 400, `${who} making the owner View: ${lv.status}`);
    }
    assert.equal(ownerOf(B.gw).level, 'full');
  } finally { await B.gw.close(); }
});

test('org-access A8: no admin changes the owner\'s row', async () => {
  const B = await box('a8-admin');
  try {
    const o = ownerOf(B.gw);
    for (const action of ['rename', 'remove', 'relink', 'revoke']) refused(await post(B.gw, action, B.samC, bodyFor(action, o)), 403, 'not-allowed', `an admin's ${action} of the owner's row`);
    const lv = await post(B.gw, 'level', B.samC, { id: o.id, rev: o.rev, level: 'view' });
    assert.ok(lv.status >= 400, `an admin making the owner View: ${lv.status}`);
    assert.deepEqual(ownerOf(B.gw), o, 'the owner\'s row is as it was');
  } finally { await B.gw.close(); }
});

// --- the hub's Settings, in Chrome, on a real gateway ---------------------------------------------
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const groups = `[...document.querySelectorAll('#hub-settings .sec > .lbl')].map((x) => x.textContent)`;

test('org-access A3: in Chrome, a member\'s Settings has no People section; the owner\'s and an admin\'s do', CHROME, async (t) => {
  const B = await box('a3-chrome');
  t.after(() => B.gw.close());
  for (const [who, cookie, want] of [['the owner', B.owner, true], ['Sam', B.samC, true], ['Ana', B.anaC, false]]) {
    const p = await hubAs(t, B, cookie);
    if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
    await p.until(`${who}'s Settings`, `document.querySelectorAll('#hub-settings .sec').length >= 3`);
    if (want) await p.until(`${who}'s People`, `${groups}.includes('People') && document.querySelectorAll('#hub-settings .person').length === 4`);
    else await sleep(1500);
    assert.equal((await p.ev(groups)).includes('People'), want, `${who}: ${await p.ev(groups)}`);
  }
});

// C25, its first half: Your sign-in as the mock words it, on a real gateway
const dMon = (iso) => { const d = new Date(iso); return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}`; };
const methodRows = `[...document.querySelectorAll('#hub-settings .set-row.method')].map((r) => r.textContent)`;
const removeOf = (label) => `[...document.querySelectorAll('#hub-settings .set-row.method')].find((r) => r.querySelector('.t').textContent.endsWith(${JSON.stringify(label)}))?.querySelector('button')?.click() ?? 'none'`;
// a second passkey for the owner, as the claim stores one (top-level `passkeys`)
function secondOwnerKey(gw, name = 'Phone') {
  const s = gw.state();
  const k = { ...s.passkeys[0], id: u(crypto.randomBytes(16)), name, createdAt: new Date().toISOString() };
  delete k.usedAt;
  gw.write({ ...s, passkeys: [...s.passkeys, k] });
  return k;
}

test('org-access A3: in Chrome, Your sign-in works as the mock does', CHROME, async (t) => {
  const B = await box('a3-signin');
  t.after(() => B.gw.close());
  // Ana's passkey came by a new link: its notice, and a method added at the same minute
  const at = new Date(Date.now() - 3 * 864e5).toISOString();
  const s = B.gw.state();
  const label = B.ana.methods[0].label;
  B.gw.write({ ...s, people: s.people.map((p) => (p.id !== B.ana.id ? p : { ...p, methods: p.methods.map((m) => ({ ...m, added_at: at })), notices: [{ kind: 'method-added', at, type: 'passkey', label, method: p.methods[0].id, shown_at: null }] })) });
  const a = await hubAs(t, B, B.anaC);
  if (!a) return t.skip('headless Chrome can\'t load box.localhost here');
  await a.until('Ana\'s Your sign-in', `${groups}.includes('Your sign-in') && document.querySelectorAll('#hub-settings .set-row.method').length === 1`);
  assert.equal(await a.ev(`document.querySelector('#oa-notice p')?.textContent`), `A sign-in method (a passkey) was added to your account on ${dMon(at)}, from a new link the box's owner sent. If you didn't ask for one, tell them.`);
  assert.deepEqual(await a.ev(methodRows), [`Passkey · ${label}added ${dMon(at)} by a new link · used neverRemove`], 'her row, added by a new link');
  await a.ev(`document.querySelector('#oa-notice button').click()`);
  await a.until('the notice goes', `!document.querySelector('#oa-notice')`);
  await a.send('Page.reload');
  await a.until('Ana\'s Settings again', `document.querySelectorAll('#hub-settings .set-row.method').length === 1`);
  await sleep(1000);
  assert.equal(await a.ev(`Boolean(document.querySelector('#oa-notice'))`), false, 'OK is kept on this device');
  // her only method: refused in the hub in the mock's words, nothing sent
  await a.ev(removeOf(label));
  await a.until('the last-method words', `${toast} === "Your last sign-in method can't be removed; add another first"`);
  assert.equal(await a.ev(sent('auth/method/remove')), 0, 'nothing sent');
  assert.equal(rowOf(B.gw, B.ana.id).methods.length, 1, 'she keeps it');
  // Add a passkey: the gateway's add ceremony, through this device's (virtual) authenticator
  await a.send('WebAuthn.enable');
  await a.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
  await a.ev(clickText('#hub-settings button', 'Add a passkey'));
  await a.until('the added toast', `${toast} === 'Passkey added. Your device asked to make one'`);
  await a.until('two methods', `document.querySelectorAll('#hub-settings .set-row.method').length === 2`);
  assert.equal(rowOf(B.gw, B.ana.id).methods.length, 2, 'the box holds her new passkey');

  // the owner's only passkey: refused in the hub, nothing sent
  const p = await hubAs(t, B, B.owner);
  await p.until('the owner\'s Your sign-in', `document.querySelectorAll('#hub-settings .set-row.method').length === 1`);
  assert.equal(await p.ev(`document.querySelector('#hub-settings .oa-intro').textContent`), 'Any of these signs you in to this box as you. Today a sign-in method is a passkey; other ways to sign in can be added here later. Keep at least one, and as the owner, at least one passkey.', 'the owner\'s intro');
  const only = B.gw.state().passkeys[0];
  assert.match((await p.ev(methodRows))[0], new RegExp(`^Passkey · ${only.name}added ${dMon(only.createdAt)} · used `), 'the owner\'s row');
  await p.ev(removeOf(only.name));
  await p.until('the last-passkey words', `${toast} === "Your last passkey can't be removed: the box would look unclaimed. Add another first"`);
  assert.equal(B.gw.state().passkeys.length, 1, 'the box still holds it');
  // a second, removed
  const phone = secondOwnerKey(B.gw);
  await p.send('Page.reload');
  await p.until('two methods', `document.querySelectorAll('#hub-settings .set-row.method').length === 2`);
  await p.ev(removeOf('Phone'));
  await p.until('the removed toast', `${toast} === 'Removed. Sessions opened with it were signed out'`);
  // the list asked again right after the change, not at the next 10 s draw
  await p.until('one method again, at once', `document.querySelectorAll('#hub-settings .set-row.method').length === 1`, 1500);
  assert.equal(B.gw.state().passkeys.some((k) => k.id === phone.id), false, 'the box no longer holds it');
  // fresh by the page's count, but the box says otherwise (the session aged meanwhile): the refusal
  // makes the hub ask again, and the answer brings Confirm it's you
  const laptop = secondOwnerKey(B.gw, 'Laptop');
  await p.send('Page.reload');
  await p.until('two methods again', `document.querySelectorAll('#hub-settings .set-row.method').length === 2`);
  const aged = B.gw.state();
  B.gw.write({ ...aged, sessions: aged.sessions.map((x) => ({ ...x, at: STALE_AT() })) });
  await p.ev(removeOf('Laptop'));
  await p.until('Confirm it\'s you after the refusal', `Boolean(document.querySelector('#oa-fresh'))`);
  assert.equal(await p.ev(sent('auth/method/remove')), 1, 'sent once, and refused');
  assert.equal(B.gw.state().passkeys.some((k) => k.id === laptop.id), true, 'Laptop kept');

  // signed in ten minutes ago: Confirm it's you, and nothing sent. Minted now: the removal above
  // ended the owner's other sessions, B.ownerStale with them.
  secondOwnerKey(B.gw, 'Tablet');
  const q = await hubAs(t, B, mint(B.gw, ownerOf(B.gw), { at: STALE_AT() }));
  await q.until('the stale owner\'s methods', `document.querySelectorAll('#hub-settings .set-row.method').length === 3`);
  await q.ev(removeOf('Tablet'));
  await q.until('Confirm it\'s you', `Boolean(document.querySelector('#oa-fresh'))`);
  assert.equal(await q.ev(`document.querySelector('#oa-fresh p').textContent`), "Confirm it's you to change this. You signed in more than five minutes ago; sign in again with your passkey, then make the change again.");
  assert.equal(await q.ev(`document.querySelector('#hub-settings').children[1]?.id`), 'oa-fresh', 'at the top of Settings, under its heading');
  assert.equal(B.gw.state().passkeys.length, 3, 'nothing removed');
  assert.equal(await q.ev(sent('auth/method/remove')), 0, 'nothing sent: the page knew the sign-in was stale');
  await sleep(11000);
  assert.equal(await q.ev(`Boolean(document.querySelector('#oa-fresh'))`), true, 'a repaint keeps the note');
  await q.ev(`document.querySelector('#oa-fresh button').click()`);
  const want = `${B.gw.publicUrl}/auth/login?next=${encodeURIComponent(`${B.gw.publicUrl}/#settings`)}`;
  await q.until('the sign-in page', `location.href === ${JSON.stringify(want)}`);
});

test('org-access A3: in Chrome, an admin\'s People: the admin\'s words, each row\'s line, and no Invite', CHROME, async (t) => {
  const B = await box('a3-admin');
  t.after(() => B.gw.close());
  const s = B.gw.state();
  B.gw.write({ ...s, people: s.people.map((x) => (x.id === B.ana.id ? { ...x, last_seen: new Date(Date.now() - 2 * 3600e3).toISOString() } : x)), invites: s.invites.map((x) => (x.person === B.lee.id ? { ...x, expires: Date.now() - 1000 } : x)) });
  const p = await hubAs(t, B, B.samC);
  if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
  await p.until('Sam\'s People', `document.querySelectorAll('#hub-settings .person').length === 4`);
  assert.equal(await p.ev(textOf('#oa-people .oa-intro')), "You're an admin: you can move members between Full and View only, and rename or remove members and other admins. Only the owner invites, makes admins or hands the box over, and nobody changes the owner's row.");
  assert.equal(await p.ev(`document.querySelectorAll('${personSel(B.ownerRow.id)} .menu-btn').length`), 0, 'no ⋯ on the owner\'s row (an admin\'s menus are kit-253\'s C21)');
  assert.equal(await p.ev(`[...document.querySelectorAll('#oa-people button')].some((b) => b.textContent === 'Invite someone')`), false, 'no Invite someone');
  assert.equal(await p.ev(textOf(`${personSel(B.sam.id)} .nm`)), 'Sam Rivera (you) Admin', 'his own row');
  assert.equal(await p.ev(textOf(`${personSel(B.sam.id)} .pmeta`)), '1 sign-in method · signed in now', 'the admin\'s own row: signed in, reading it');
  assert.equal(await p.ev(textOf(`${personSel(B.ana.id)} .pmeta`)), '1 sign-in method · signed in 2 h ago');
  assert.equal(await p.ev(textOf(`${personSel(B.lee.id)} .pmeta`)), 'Full · invite link expired');
});
