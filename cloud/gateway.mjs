#!/usr/bin/env node
// devteam's gateway: the one public listener on a cloud box. It lets in only the owner, by a
// passkey registered when the box was claimed, and passes the owner through to the machine's hub
// (box.example.com), a web terminal on the box's tmux server (term.box.example.com), and each
// project's dashboard at a host of its own, its name (alpha.box.example.com: project-hosts@2, below).
// Signed out, a navigation on a project's host gets the gateway's signed-out page, the same for a
// listed name and a made-up one, which sends the whole address, hash included, to sign-in. Signing
// in and passkeys are under /auth on the box's name, so an installed hub signs in without leaving
// its own scope. Every agent runs as the box's user and can change files and take ports, so the box
// and term names serve only bytes the gateway holds: its own copy of the hub page and of ttyd's
// page, and its own pages. Only the hub's JSON (its list, and the owner's threads with the operator)
// and the terminal's socket come from behind it. An agent's page can exist only on a project's or a
// preview's host. The gateway also sends the hub's notifications, by Web Push.
// The box's name also serves the alpha hub at /next/, from the image's own verified install of the
// kit's package, and /alpha.json, both behind the session (alpha@1: alphaState, alphaServe below).
// Behind it the kit runs unchanged: every proxied request looks to the kit like a local browser's,
// and the kit's loopback origins in its response headers are mapped to the public ones.
// A file the owner drops on the terminal is the one thing it stores for the agents' side: under a
// folder only it writes, and handed over as a path pasted into the terminal.
// A session's running dev server gets a name of its own too (cool-tiger.box.example.com), behind the
// owner's session like a project, from the hub's list; the gateway holds nothing about them, never
// picks between two claimants of one name, and box.example.com/dev/ lists them.
// A project's public pages are at <project>.<box>/<slug>/, for anyone, from the gateway's own copy of
// what the owner published.
// The kit's viewers (for threads) lean on it twice. A preview's name answers /.devteam/lens, the
// gateway's own page that frames the app, and the app's own framing headers give way for that one
// frame. The signed-in owner's own visit to a published page is sent to the owner's wrapper on the
// box's own name, <box>/w/<project>/<slug>/, a page of the gateway's framing that project's viewer at
// the published version, under a grant bound to project, slug and tree; everyone else, and any
// doubt, gets the published bytes. A project's host reads the cookie on a published page for that
// choice alone.
// Node only, no dependencies. Usage: node gateway.mjs [serve | reclaim]
// project-hosts@2: where a project is on a box
// This section is the definition the gateway moves to: the address of a project on a box. Until the
// gateway follows it, the lines above describe today's names. A new reserved segment, or any change
// to these rules, bumps the version (@2 reserved `next`, the path of the dashboard's next apps).
// A project is https://<project>.<box>/, its dashboard, behind the owner's sign-in. <project> is the
// project's name (the name /api/hello gives: settings.md's `project`, else the folder's name) when
// it passes the label rule.
// A public page is https://<project>.<box>/<artifact>/..., for anyone, from the gateway's store (no
// sign-in).
// The label rule: a DNS label of a-z, 0-9 and -, no leading or trailing -, 1 to 63 characters, not
// all digits, and not `term`, `public` or `www`:
//   label: /^(?!\d+$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
// A name two projects share gets no dashboard on its host; its stored pages still answer (the store
// ties each page to the one project folder that published it). A preview whose generated name is a
// project's is not served under it: the name is the project's. A host is known from the hub's list
// (projects first, then previews) or the gateway's store (published pages).
// Reserved first segments, the paths the dashboard and the gateway answer on a project's host: `api`,
// `artifact`, `c`, `healthz`, `index.html`, `next`, `presence`, `public-manifest`, `review`, `upload`, `view`. They are
// checked before the store, so a page stored under one never answers on a project's host, and
// Publish refuses those names. The path decides first, in this order. A reserved segment is never a
// published page: it is checked as on today's names (`healthz` is the gateway's own answer, a `c`
// link keeps its own check, every other one needs the session) and, but for `healthz`, goes to the
// project's port. Then a first segment that is not reserved and is a page that name published is
// served to anyone. Anything else needs the session and goes to the project's port, for a name only
// one listed project has.
// Gone, and not redirected: <port>.<box> (all-digit labels) and public.<box>, both 421.
// The box's own name keeps the hub, sign-in (/auth), passkeys, pushes and /dev/. Publish's pages name
// the project: /public/publish?project=<project>&...; ?port= is still accepted from older dashboards.
// /box.json becomes box: 2: `project`, https://{project}.<box>/, in place of `instance`
// (https://{port}.<box>/); its other keys stay.
// The cases are in test/fixtures/project-hosts.json, which the gateway's, the hub's and the
// dashboard's tests read.
// end project-hosts@2
// people@1: who is on a box, in the gateway's state.json beside today's fields
// Today's fields keep their meaning, the owner's: `passkeys` (the owner's passkeys), `sessions` (the
// owner's sessions; each new one also names the passkey it was opened with as `method`), `pushSubs`
// (the owner's devices), `claimHash`/`claimExpires`. "Claimed" stays `passkeys` not empty. So a gateway
// older than this one, which reads only these, lets in the owner alone; it keeps the fields below
// (it writes { ...load(), … }), unread, until a newer gateway returns.
// people: [{ id, name, role, level, methods, pushSubs, added_at, last_seen, notices, rev }]
//   id `p-` + 12 of [a-z2-7]; role 'owner' | 'admin' | 'member', exactly one owner; level 'full' |
//   'view', an admin always full. The owner's row is named "Owner" when made (on the claim, or on
//   the first start over a claimed box); its `methods` hold only the owner's non-passkey methods and
//   its `pushSubs` stay [], since theirs are the top-level fields. `rev` starts at 1 and goes up on
//   every change to the row's name, role, level or methods (not last_seen, nor a method's last_used).
//   notices: [{ kind, at, … }]; kind 'people-reset' carries sessions_ended, invites_deleted and
//   methods_deleted (below).
// A method: { id, type, key, label, added_at, last_used, data }. id `m-` + 12 of [a-z2-7]. A passkey
//   is type 'passkey', key its credential id (base64url), data { userId, jwk, alg, signCount, rp }.
//   (type, key) is unique on the box, the owner's top-level passkeys counted as ('passkey', id).
// peopleSessions: [{ hash, person, method, at, expires }], everyone's but the owner's, each live only
//   while its person's row exists; dropped when expired, as `sessions` are.
// invites: [{ hash, person, expires }].
// peopleStamp: b64u(sha256("devteam-people-stamp-v1\n" + the owner's passkey ids, sorted, joined by
//   "\n")), written with every change this gateway makes to `passkeys`. On start, a stamp that isn't
//   that of `passkeys` means an older gateway reset the owner (a reclaim, a passkey removed or added):
//   every peopleSessions entry and invite goes, and every method in the owner's row with the owner's
//   sessions opened with one, in one write that adds a 'people-reset' notice to the owner's row.
// A new method type adds values of `type` and its `data`; any other change bumps the version.
// end people@1
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

// A relay into a stream (a browser's response or socket, an upstream request) that may already be gone: a page that
// closed while its answer was on the way. Node 24's pipeline throws (ERR_STREAM_UNABLE_TO_PIPE) when its destination
// is already closed or destroyed, and at these sites, in event callbacks, nothing catches it; Node 22 only calls back.
// So none is started: the source is let go instead. On what these sites pipe into (a server's response, a socket, an
// upstream request), destroyed turns true no later than closed, so destroyed alone is Node's test here.
function pipeQuiet(src, dest) {
  if (dest.destroyed) { src.destroy(); return; }
  pipeline(src, dest, () => {});
}

const env = process.env;
const HUB_PORT = Number(env.DEVTEAM_HUB_PORT ?? 4320);
const PORT_BASE = Number(env.DEVTEAM_PORT_BASE ?? 4321);
const BLOCK = Array.from({ length: 25 }, (_, i) => PORT_BASE + i);
const SESSION_MS = 14 * 24 * 3600 * 1000;
const CHALLENGE_MS = 5 * 60 * 1000;
const CLAIM_MS = 24 * 3600 * 1000;
const CAPABILITY_MS = 12 * 3600 * 1000;
const here = path.dirname(fileURLToPath(import.meta.url));
const b64u = (b) => Buffer.from(b).toString('base64url');
const unb64u = (s) => (typeof s === 'string' && /^[A-Za-z0-9_-]*$/.test(s) ? Buffer.from(s, 'base64url') : null);
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();
const sameBytes = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);

// --- CBOR, only as much as WebAuthn needs: definite lengths, no tags or floats, bounded --------
export function cborDecode(buf, start = 0) {
  let i = start;
  let depth = 0;
  const need = (n) => { if (i + n > buf.length) throw new Error('cbor: truncated'); };
  const len = (ai) => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return buf[i++]; }
    if (ai === 25) { need(2); i += 2; return buf.readUInt16BE(i - 2); }
    if (ai === 26) { need(4); i += 4; return buf.readUInt32BE(i - 4); }
    if (ai === 27) { need(8); i += 8; const v = buf.readBigUInt64BE(i - 8); if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('cbor: length too large'); return Number(v); }
    throw new Error('cbor: indefinite length');
  };
  const item = () => {
    if (++depth > 16) throw new Error('cbor: too deep');
    need(1);
    const b = buf[i++];
    const mt = b >> 5;
    const ai = b & 31;
    let v;
    if (mt === 0) v = len(ai);
    else if (mt === 1) v = -1 - len(ai);
    else if (mt === 2 || mt === 3) { const n = len(ai); need(n); v = mt === 2 ? Buffer.from(buf.subarray(i, i + n)) : buf.toString('utf8', i, i + n); i += n; }
    else if (mt === 4) { const n = len(ai); if (n > 256) throw new Error('cbor: array too long'); v = []; for (let k = 0; k < n; k++) v.push(item()); }
    else if (mt === 5) { const n = len(ai); if (n > 256) throw new Error('cbor: map too long'); v = new Map(); for (let k = 0; k < n; k++) { const key = item(); if (v.has(key)) throw new Error('cbor: duplicate key'); v.set(key, item()); } }
    else if (mt === 7 && [20, 21, 22].includes(ai)) v = ai === 20 ? false : ai === 21 ? true : null;
    else throw new Error('cbor: unsupported item');
    depth--;
    return v;
  };
  const value = item();
  return { value, end: i };
}

// A COSE public key as a JWK node can load, for the three algorithms the gateway offers.
export function coseToJwk(m) {
  if (!(m instanceof Map)) throw new Error('cose: not a map');
  const kty = m.get(1);
  const alg = m.get(3);
  const bytes = (k, n) => { const v = m.get(k); if (!Buffer.isBuffer(v) || (n && v.length !== n)) throw new Error('cose: bad key field'); return b64u(v); };
  let jwk;
  if (kty === 2 && alg === -7 && m.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: bytes(-2, 32), y: bytes(-3, 32) };
  else if (kty === 1 && alg === -8 && m.get(-1) === 6) jwk = { kty: 'OKP', crv: 'Ed25519', x: bytes(-2, 32) };
  else if (kty === 3 && alg === -257) jwk = { kty: 'RSA', n: bytes(-1), e: bytes(-2) };
  else throw new Error('cose: unsupported key type or algorithm');
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  if (kty === 3 && (key.asymmetricKeyDetails.modulusLength < 2048 || jwk.e !== 'AQAB')) throw new Error('cose: RSA key under 2048 bits or with an unusual exponent');
  return { jwk, alg };
}

// authenticatorData: rpIdHash, flags, signCount, and the attested credential when AT is set.
export function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error('authData: too short');
  const flags = buf[32];
  const out = { rpIdHash: buf.subarray(0, 32), up: !!(flags & 1), uv: !!(flags & 4), at: !!(flags & 64), ed: !!(flags & 128), signCount: buf.readUInt32BE(33) };
  if (out.at) {
    if (buf.length < 55) throw new Error('authData: too short for a credential');
    const n = buf.readUInt16BE(53);
    if (n < 1 || n > 1023 || buf.length < 55 + n) throw new Error('authData: bad credential id');
    out.credentialId = buf.subarray(55, 55 + n);
    const { value, end } = cborDecode(buf, 55 + n);
    out.cose = value;
    if (!out.ed && end !== buf.length) throw new Error('authData: trailing bytes');
  }
  return out;
}

export function verifySignature({ jwk, alg }, data, sig) {
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  try { return crypto.verify(alg === -8 ? null : 'sha256', data, key, sig); } catch { return false; }
}

// --- the box's state: passkeys, sessions, the claim token's hash; one small file ---------------
function stateStore(dir) {
  const file = path.join(dir, 'state.json');
  let cache = null;
  let at = '';
  const empty = () => ({ passkeys: [], sessions: [], claimHash: null });
  // read again whenever the file is replaced, so `reclaim` from another process takes effect at once
  const stamp = () => { try { const st = fs.statSync(file); return `${st.ino}:${st.mtimeMs}:${st.size}`; } catch { return 'none'; } };
  const load = () => {
    const now = stamp();
    if (now !== at || !cache) {
      // only a missing file is a new box: one that can't be read must not read as unclaimed
      let text = null;
      try {
        try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
        cache = text === null ? empty() : { ...empty(), ...JSON.parse(text) };
      } catch (e) { cache = null; throw Object.assign(new Error(`the gateway's state can't be read: ${e.message}`), { unreadable: true }); }
      at = now;
    }
    return cache;
  };
  const save = (s) => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    s.sessions = s.sessions.filter((x) => x.expires > Date.now());
    if (s.peopleSessions) s.peopleSessions = s.peopleSessions.filter((x) => x.expires > Date.now());
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
    cache = s;
    at = stamp();
  };
  return { load, save };
}

// --- people@1 (the header block): the owner's row and the stamp of the owner's passkeys --------
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
// 256 is a multiple of 32, so x & 31 is unbiased
const newId = (prefix) => prefix + Array.from(crypto.randomBytes(12), (x) => B32[x & 31]).join('');
const peopleStamp = (passkeys) => b64u(sha256(`devteam-people-stamp-v1\n${passkeys.map((p) => p.id).sort().join('\n')}`));
const ownerRow = (s) => (s.people ?? []).find((p) => p.role === 'owner') ?? null;
// Kept when there is one (a claim after a reclaim keeps the owner's row); added after every old key.
const withOwner = (s, now = Date.now()) => (ownerRow(s) ? s : { ...s, people: [...(s.people ?? []), { id: newId('p-'), name: 'Owner', role: 'owner', level: 'full', methods: [], pushSubs: [], added_at: new Date(now).toISOString(), last_seen: null, notices: [], rev: 1 }] });
// Every write that changes `passkeys` goes through this, so an older gateway's change shows on start.
const stamped = (s) => ({ ...s, peopleStamp: peopleStamp(s.passkeys) });
// An older gateway reset the owner (its reclaim, a passkey removed or added under it): whoever it
// let in may not be the owner we knew, so nobody else's session or invite stands, nor any other way
// in as the owner. Other people keep their methods: they sign in again. The counts go in a notice.
const resetPeople = (s, now = Date.now()) => {
  const owner = ownerRow(s);
  const gone = new Set((owner?.methods ?? []).map((m) => m.id));
  const live = (x) => x.expires > now;
  const counts = {
    sessions_ended: (s.peopleSessions ?? []).filter(live).length + s.sessions.filter((x) => live(x) && gone.has(x.method)).length,
    invites_deleted: (s.invites ?? []).length,
    methods_deleted: gone.size,
  };
  const notice = { kind: 'people-reset', at: new Date(now).toISOString(), ...counts };
  const people = s.people.map((p) => (p === owner ? { ...p, methods: [], rev: p.rev + 1, notices: [...(p.notices ?? []), notice] } : p));
  return { next: stamped({ ...s, people, peopleSessions: [], invites: [], sessions: s.sessions.filter((x) => !gone.has(x.method)) }), counts };
};

// --- sign-in methods: one table of types, passkey built in (createGateway's PASSKEY row) ---------
// What a flow is for. A claim, an add and an invite keep a pending record; a sign-in keeps nothing.
const PURPOSES = ['claim', 'sign-in', 'add', 'invite'];
// The rows a caller adds (only tests do, by createGateway's `methodTypes`): checked before anything
// starts, so a bad one, or one named `passkey`, stops the gateway rather than replacing the passkey.
function methodRows(given = {}) {
  return Object.entries(given ?? {}).map(([name, row]) => {
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(name) || name === 'passkey') throw new Error(`methodTypes: "${name}" can't name a sign-in method type`);
    if (!['start', 'finish', 'describe'].every((k) => typeof row?.[k] === 'function')) throw new Error(`methodTypes: "${name}" needs start, finish and describe`);
    return [name, row];
  });
}

// The box's own address. Each instance is a subdomain of it, so its DNS needs the name and a
// wildcard under it (box.example.com and *.box.example.com). http only for a *.localhost test.
function publicUrl(raw = env.DEVTEAM_PUBLIC_URL) {
  if (!raw) throw new Error('set DEVTEAM_PUBLIC_URL to the box\'s address, e.g. https://box.example.com (and point *.box.example.com at it too)');
  const u = new URL(raw);
  const local = u.hostname === 'localhost' || u.hostname.endsWith('.localhost');
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('DEVTEAM_PUBLIC_URL must be https (passkeys need a secure origin)');
  if (/^\d+\.\d+\.\d+\.\d+$|^\[/.test(u.hostname)) throw new Error('DEVTEAM_PUBLIC_URL must be a name, not an IP address: each instance is a subdomain of it');
  return u.origin;
}
// What the box's image is, from its ENV (cloud/Dockerfile, last lines): the kit release it was cut at
// and its tools' pins, name=version separated by spaces, in their order. Only values of the token form
// are kept, since they go to a page and a log; null when neither is set (a laptop, an older image).
// The one place the gateway reads them: /box.json and the start line both come through here.
const BOX_TOKEN = /^[\w.+-]{1,64}$/;
export function boxImage(e) {
  const rel = String(e.DEVTEAM_KIT_RELEASE ?? '').trim();
  const pins = String(e.DEVTEAM_BOX_TOOLS ?? '').trim();
  if (!rel && !pins) return null;
  const tools = new Map();
  for (const pair of pins ? pins.split(/\s+/) : []) {
    const i = pair.indexOf('=');
    const [name, version] = [pair.slice(0, i), pair.slice(i + 1)];
    if (i > 0 && BOX_TOKEN.test(name) && BOX_TOKEN.test(version) && !tools.has(name)) tools.set(name, version);
  }
  // own keys whatever the name (fromEntries defines them, so even __proto__ is a key, not a prototype)
  return { release: BOX_TOKEN.test(rel) ? rel : null, tools: Object.fromEntries(tools) };
}
const gatewayDir = () => env.DEVTEAM_GATEWAY_DIR ?? path.join(env.HOME ?? '.', '.devteam-gateway');

// The key the gateway signs the owner's thread presses with, for the hub (devteam.mjs,
// gatewayProofProblem): Ed25519, made the first time it's asked for, kept with the passkeys.
export function threadKey(store) {
  const now = store.load();
  if (now.threadKey?.privateKey && now.threadKey?.publicKey) return now.threadKey;
  const pair = crypto.generateKeyPairSync('ed25519');
  const made = { privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }) };
  store.save({ ...now, threadKey: made });
  return made;
}
// The headers a signed press carries: the route, when, a nonce, and the body's hash, signed. The
// hub checks each within two minutes and takes each nonce once.
// A box's claim and invite links carry their token after the fragment: one pasted into an operator
// thread turn would reach the hub, be signed and kept, and sit in threads.jsonl for anyone on the box
// to reuse. The token goes before the gateway signs the press; the link's shape stays
// (/auth/claim#…). devteam.mjs's redactClaimLinks holds the same CLAIM_LINK line, byte for byte
// (test/org-access.invites.test.mjs compares them), so a press redacted here is kept word for word
// there and still reads as signed. Strings anywhere in an object or array, keys kept.
// The preview the hub labels so is the supervisor's browser view: the owner's alone (kit-248).
const BROWSER_VIEW = "Supervisor's browser";
export function redactClaimLinks(v, depth = 0) {
  const CLAIM_LINK = /((?:[\\/]|%2F|%5C)auth(?:[\\/]|%2F|%5C)(?:(?:\.|%2E)(?:[\\/]|%2F|%5C)){0,4}claim(?:\?[^\s#"'<>`]{0,2048})?(?:#|%23))(?!…)[^\s"'<>`)\]}…]+/gi;
  if (typeof v === 'string') return v.replace(CLAIM_LINK, '$1…');
  if (!v || typeof v !== 'object' || depth >= 6) return v;
  if (Array.isArray(v)) return v.map((x) => redactClaimLinks(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactClaimLinks(x, depth + 1)]));
}
export function hubSignature(privateKeyPem, route, body, ts = Date.now(), nonce = b64u(crypto.randomBytes(24))) {
  const msg = Buffer.from(`devteam-operator-post-v1\n${route}\n${ts}\n${nonce}\n${crypto.createHash('sha256').update(body).digest('hex')}`);
  return { 'x-devteam-gateway-ts': String(ts), 'x-devteam-gateway-nonce': nonce, 'x-devteam-gateway-sig': b64u(crypto.sign(null, msg, crypto.createPrivateKey(privateKeyPem))) };
}
// The same for the owner's answer to what a supervisor's terminal asks, on that instance's
// dashboard (/api/pane-answer): its port in place of the route, under a name of its own, so a
// signature made for one is never good for the other.
export function paneSignature(privateKeyPem, port, body, ts = Date.now(), nonce = b64u(crypto.randomBytes(24))) {
  const msg = Buffer.from(`devteam-pane-answer-v1\n${port}\n${ts}\n${nonce}\n${crypto.createHash('sha256').update(body).digest('hex')}`);
  return { 'x-devteam-gateway-ts': String(ts), 'x-devteam-gateway-nonce': nonce, 'x-devteam-gateway-sig': b64u(crypto.sign(null, msg, crypto.createPrivateKey(privateKeyPem))) };
}
// The same for the owner's Save on an instance's Settings page (/api/owner-setting): its own name,
// so a pane-answer signature is never good for a setting, nor the reverse.
export function ownerSettingSignature(privateKeyPem, port, body, ts = Date.now(), nonce = b64u(crypto.randomBytes(24))) {
  const msg = Buffer.from(`devteam-owner-setting-v1\n${port}\n${ts}\n${nonce}\n${crypto.createHash('sha256').update(body).digest('hex')}`);
  return { 'x-devteam-gateway-ts': String(ts), 'x-devteam-gateway-nonce': nonce, 'x-devteam-gateway-sig': b64u(crypto.sign(null, msg, crypto.createPrivateKey(privateKeyPem))) };
}
// The same for the owner's own turn in one of an instance's threads (/api/thread-say, /api/thread-new;
// interactive threads IT-1): its own name, and the signer's role in the signed bytes, so the proof the
// kit keeps on the turn line says whose press it was (IT-2: and the route, `route:thread-say` and so on,
// as a field). Signed only for the box's owner; anyone else's turn goes on unsigned.
// fields: lines a later ticket binds into the signed bytes after the role (IT-3's `merge:<pr> <sha>`),
// one per line; none, the default, signs the v1 bytes unchanged
export function ownerTurnSignature(privateKeyPem, port, body, ts = Date.now(), nonce = b64u(crypto.randomBytes(24)), fields = []) {
  const msg = Buffer.from(`devteam-owner-turn-v1\n${port}\nowner\n${fields.map((f) => `${f}\n`).join('')}${ts}\n${nonce}\n${crypto.createHash('sha256').update(body).digest('hex')}`);
  return { 'x-devteam-gateway-ts': String(ts), 'x-devteam-gateway-nonce': nonce, 'x-devteam-gateway-sig': b64u(crypto.sign(null, msg, crypto.createPrivateKey(privateKeyPem))) };
}
// Whether a dashboard checks IT-2's route in an owner turn's signed bytes, by its hello as the hub's
// list gives it: one that says turn_route: 1, or one on kit v0.119.0 or later (that release checks the
// route but doesn't say so; +local keeps its base's release). A kit before it checks the v1 bytes with
// no fields and refuses a bound turn ("its signature is not the gateway's"), so the gateway signs its
// owner's turns as before IT-2, unbound. Anything else (no kit yet, an unreleased one, turn_route as
// true or "1") is unbound. A dashboard that checks the route never takes an unbound turn, so a list
// that wrongly says unbound costs that press a refusal, never a turn taken unchecked.
export function turnRouteBound(x) {
  if (x?.turn_route === 1) return true;
  const m = /^v(\d+)\.(\d+)\.(\d+)(?:\+local)?$/.exec(typeof x?.kit === 'string' ? x.kit : '');
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a > 0 || b >= 119;
}
// The same for the owner's terminal posts on an instance's dashboard (terminal@1 §3): keys under
// devteam-term-keys-v1 and the shell's open under devteam-term-open-v1, each naming its which, so a
// signature for one route, or one which, is never good for another, nor for a pane answer or a setting.
export function termSignature(privateKeyPem, domain, port, which, body, ts = Date.now(), nonce = b64u(crypto.randomBytes(24))) {
  const msg = Buffer.from(`${domain}\n${port}\n${which}\n${ts}\n${nonce}\n${crypto.createHash('sha256').update(body).digest('hex')}`);
  return { 'x-devteam-gateway-ts': String(ts), 'x-devteam-gateway-nonce': nonce, 'x-devteam-gateway-sig': b64u(crypto.sign(null, msg, crypto.createPrivateKey(privateKeyPem))) };
}
const claimLive = (s) => Boolean(s.claimHash) && (s.claimExpires ?? 0) > Date.now();
const claimUrl = (pub, token) => `${pub}/auth/claim#${token}`;
function newClaim(store) {
  const token = b64u(crypto.randomBytes(32));
  store.save({ ...store.load(), claimHash: b64u(sha256(token)), claimExpires: Date.now() + CLAIM_MS });
  return token;
}

// --- Web Push: encrypted to the browser that subscribed (RFC 8291), signed by the box (RFC 8292) ---
const PUSH_POLL_MS = 10000;
const PUSH_DEVICES = 20;
const PUSH_SEEN_MAX = 200;
const PUSH_BURST = 3;
const PUSH_REST_MS = 60000;
const PUSH_SENDS = 6;
const PUSH_URL_MAX = 1024;
const PUSH_TEST = { title: 'devteam: test notification', body: 'Push is working on this device.', tag: 'devteam-test', url: '/' };
const hkdf = (ikm, salt, info, n) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, n));
export function encryptPush({ p256dh, auth }, plain, sender = null, salt = crypto.randomBytes(16)) {
  const ua = unb64u(p256dh);
  const ecdh = sender ?? crypto.createECDH('prime256v1');
  if (!sender) ecdh.generateKeys();
  const as = ecdh.getPublicKey();
  const ikm = hkdf(ecdh.computeSecret(ua), unb64u(auth), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const cipher = crypto.createCipheriv('aes-128-gcm', hkdf(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), hkdf(ikm, salt, 'Content-Encoding: nonce\0', 12));
  const text = Buffer.concat([cipher.update(plain), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()]);
  const head = Buffer.alloc(21);
  salt.copy(head);
  head.writeUInt32BE(4096, 16);
  head[20] = as.length;
  return Buffer.concat([head, as, text]);
}
// Apple refuses a token good for more than an hour.
export function vapidToken(jwk, audience, subject, now = Date.now()) {
  const part = (o) => b64u(JSON.stringify(o));
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: audience, exp: Math.floor(now / 1000) + 1800, sub: subject })}`;
  return `${head}.${b64u(crypto.sign('sha256', Buffer.from(head), { key: crypto.createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }))}`;
}
// Only the browsers' own push services: the gateway posts to whatever a subscription names.
const PUSH_HOSTS = /^(?:[\w-]+\.push\.apple\.com|fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;
export function pushSubscription(b) {
  try {
    const u = new URL(b.endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !PUSH_HOSTS.test(u.hostname) || b.endpoint.length > 1024) return null;
    const p256dh = unb64u(b.keys.p256dh);
    const auth = unb64u(b.keys.auth);
    if (auth?.length !== 16 || p256dh?.length !== 65) return null;
    crypto.ECDH.convertKey(p256dh, 'prime256v1'); // throws if it isn't a point on the curve
    return { endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, at: new Date().toISOString() };
  } catch { return null; }
}
// The list can hold any string JSON can, and encodeURIComponent throws on half a surrogate pair (a
// cut can make one out of an emoji, so this goes after the cut). With u, \p{Cs} only matches an
// unpaired half; Node 18, which the tests still run on, has no toWellFormed.
const wellFormed = (s) => s.replace(/\p{Cs}/gu, '\ufffd');
// One entry per root, from what the hub's list says; whatever holds the hub's port wrote it, so each
// field is checked before it is used, and the list's length can't reach beyond the port block.
function listedByPort(instances, ports) {
  const perPort = new Map();
  for (const x of instances) {
    try {
      if (!x || typeof x.root !== 'string' || x.root.length > 1024 || x.root === '__proto__') continue;
      const port = Number(x.port);
      if (ports.includes(port) && !perPort.has(port)) perPort.set(port, x);
    } catch {}
  }
  return perPort;
}
function listedByRoot(instances, ports) {
  const perPort = listedByPort(instances, ports);
  const perRoot = new Map();
  for (const x of perPort.values()) if (!perRoot.has(x.root) || Number(x.port) < Number(perRoot.get(x.root).port)) perRoot.set(x.root, x);
  return [...perRoot.values()];
}
export const HOST_LABEL = /^(?!\d+$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const RESERVED_LABELS = ['term', 'public', 'www'];
export const RESERVED_SEGMENTS = ['api', 'artifact', 'c', 'healthz', 'index.html', 'next', 'presence', 'public-manifest', 'review', 'upload', 'view'];
// A name that can be a project's host: a label, and not a reserved one.
const hostable = (name) => HOST_LABEL.test(name) && !RESERVED_LABELS.includes(name);
// A page needs an address: <project>.<box>/<slug>/, where the slug is none of the dashboard's paths
// and the project's name is a host label. Publish's check, slug first; null when it has one.
export const addressProblem = (m) => {
  if (RESERVED_SEGMENTS.includes(m.slug)) return `${m.slug} is a path of the dashboard, so a page can't be published under it: rename the artifact`;
  if (!hostable(m.project)) return `${m.project} can't be a host name, so a page of it would have no address: rename the project (settings.md's project)`;
  return null;
};
// The kit's rule for a branch name (docs/devteam/scripts/devteam.mjs), copied because the gateway
// imports nothing of the kit; a test holds the two to the same characters.
const BRANCH_AT = /^(?!.*\.\.)(?!.*\/\/)(?!.*\/\.)(?!.*\.lock(?:\/|$))(?!.*[/.]$)[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
// A preview's host name: two letter-only words and an optional number, which no reserved name of
// the box can be. A word list would say nothing more; the map says whether it is live.
export const PREVIEW_NAME = /^[a-z]{3,7}-[a-z]{3,7}(?:-[1-9]\d?)?$/;
const PREVIEW_MAX = 20;
const PREVIEW_CAPS = { project: 63, session: 80, label: 40 };
const previewCap = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
// The previews the hub's list names, as the Inbox counts are read: it is agent-written, so each
// entry is checked and capped, and a port outside the allowed set is dropped (a link must never
// put a dashboard, the hub, the terminal or the gateway behind a second name). A name two ports
// list is ambiguous: the gateway never picks, or one hostile hello could repoint the owner's link.
// Every port counts, whatever root each claims: a root is agent-written too. So does a dev server's
// port: the instance that lists it is the one whose page may hold the app (spec §7), and one listing
// another's port under a name of its own would be that, so a port two instances list is no one's.
// That denies nothing new (a copied name already breaks a link). A port only one lists is its.
export function previewLinks(list, ports, ownPort, ttydPort = 7681) {
  const links = new Map();
  if (!Array.isArray(list)) return links;
  const byDevPort = new Map(); // dev port -> instance port -> its first claimant
  for (const x of listedByPort(list, ports).values()) {
    if (!Array.isArray(x.previews)) continue;
    const seen = new Set();
    for (const p of x.previews.slice(0, PREVIEW_MAX)) {
      try {
        if (!p || typeof p.name !== 'string' || !PREVIEW_NAME.test(p.name) || seen.has(p.name)) continue;
        const port = p.port;
        if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === HUB_PORT || ports.includes(port) || port === ttydPort || port === ownPort) continue;
        if (typeof p.label === 'string' && p.label.length > PREVIEW_CAPS.label) continue;
        seen.add(p.name);
        const row = { port, instance: Number(x.port), root: x.root, project: previewCap(p.project, PREVIEW_CAPS.project), session: previewCap(p.session, PREVIEW_CAPS.session), label: previewCap(p.label, PREVIEW_CAPS.label), run: p.run === true };
        const listers = byDevPort.get(port) ?? byDevPort.set(port, new Map()).get(port);
        // a shared port's claimant: every name its instance lists on the port, so a stop covers them all
        if (!listers.has(row.instance)) listers.set(row.instance, { root: row.root, project: row.project, port, names: [p.name], why: 'port' });
        else if (!listers.get(row.instance).names.includes(p.name)) listers.get(row.instance).names.push(p.name);
        const had = links.get(p.name);
        if (!had) links.set(p.name, row);
        else {
          const claimants = (had.ambiguous ?? [{ root: had.root, project: had.project, port: had.port, name: p.name, why: 'name' }]).concat({ root: row.root, project: row.project, port: row.port, name: p.name, why: 'name' }).sort((a, b) => a.root.localeCompare(b.root) || a.port - b.port);
          links.set(p.name, { ambiguous: claimants });
        }
      } catch {}
    }
  }
  // Each claimant says what clashed: one name two instances list ('name', with that name), or one dev
  // port listed under names of their own ('port', with every name its instance lists there).
  for (const [n, link] of links) {
    const listers = link.ambiguous ? null : byDevPort.get(link.port);
    if (listers && listers.size > 1) links.set(n, { ambiguous: [...listers.values()].map((c) => ({ ...c, names: [...c.names] })).sort((a, b) => a.root.localeCompare(b.root) || a.port - b.port) });
  }
  return links;
}
// --- the preview lens: the gateway's own page on a preview's name, framing the app -------------
// The kit's viewer frames it at /.devteam/lens. On the app's own origin, it reads the app's page for
// the viewer over postMessage (spec §7). The kit's laptop relay serves the same bytes, so its
// source is in devteam.mjs too, and a test holds the two equal. It is a String.raw, so its regular
// expressions read as written, and so it may hold no backtick and no dollar sign before a brace.
export const PREVIEW_LENS = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>Preview</title><style>html{touch-action:manipulation}html,body{margin:0;height:100%;overflow:hidden;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style></head>
<body><!-- The sandbox is advisory: the same-origin app can lift it. frame-src 'self' is what keeps the app's frame on its own origin. -->
<iframe id="app" title="The app" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-pointer-lock allow-downloads"></iframe><script>
(() => {
  'use strict';
  // devteam's preview lens. It is on the app's own origin, so it can read the app's page. It frames
  // the app, and answers the viewer that frames it, over postMessage, about what is where. It takes
  // only the viewer's questions (hello, hit, resolve, scroll-by, scroll-to, go), tells it only about
  // the app (ready, route, hit-reply, rects, key, errors), and holds nothing of the owner's.
  const CAPS = { selector: 200, tag: 40, role: 40, text: 80, name: 80, html: 1024, route: 300, error: 200, errors: 3 };
  const WATCH_MAX = 200;
  const KEY_MAX = 120;
  const frame = document.getElementById('app');
  const enc = new TextEncoder();
  const size = (s) => enc.encode(s).length;
  // at most n bytes of UTF-8, never half a character
  const cap = (s, n) => {
    const str = String(s == null ? '' : s);
    if (size(str) <= n) return str;
    let out = '';
    let b = 0;
    for (const c of str) { const k = size(c); if (b + k > n) break; out += c; b += k; }
    return out;
  };
  const capDots = (s, n) => (size(s) <= n ? s : cap(s, n - 3) + '\u2026');
  const oneLine = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const num = (v) => typeof v === 'number' && isFinite(v);
  const idOk = (id) => (typeof id === 'string' && id.length > 0 && id.length <= 64) || (Number.isInteger(id) && id >= 0);

  // --- the viewer: the page that frames this one, and only it ----------------------------------
  // This page's frame-ancestors says who that may be. Here: a message must come from that frame
  // (never the app, which shares this origin), and from the origin first heard.
  let viewer = null;
  const tell = (m) => { if (viewer) parent.postMessage(Object.assign({ lens: 1 }, m), viewer); };

  // --- the app ----------------------------------------------------------------------------------
  const appWindow = () => { try { const w = frame.contentWindow; return w && w.document && w.location.href !== 'about:blank' ? w : null; } catch (e) { return null; } };
  const routeOf = (w) => { try { return w.location.origin === location.origin ? cap(w.location.pathname + w.location.search + w.location.hash, CAPS.route) : null; } catch (e) { return null; } };
  // a path on this origin, and never the lens's own
  const safeRoute = (r) => {
    if (typeof r !== 'string' || r[0] !== '/' || r[1] === '/' || r.indexOf('\\') >= 0 || size(r) > 2048) return null;
    try { const u = new URL(r, location.origin); return u.origin === location.origin && u.pathname.indexOf('/.devteam/') !== 0 ? u.pathname + u.search + u.hash : null; } catch (e) { return null; }
  };

  // --- what is where ------------------------------------------------------------------------------
  // an id or a class a person wrote, not one a build made (digit runs, hashes, React's :r1:)
  const plain = (s) => /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(s) && !/[0-9]{3,}/.test(s) && !s.split(/[-_]/).some((p) => p.length >= 5 && /[0-9]/.test(p) && /[A-Za-z]/.test(p));
  const only = (doc, sel) => { try { return doc.querySelectorAll(sel).length === 1; } catch (e) { return false; } };
  const quoted = (v) => '"' + String(v).replace(/["\\]/g, '\\$&') + '"';
  const selectorOf = (el, doc) => {
    const tag = el.localName;
    if (el.id && plain(el.id) && only(doc, '#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    for (const [n, ok] of [['data-testid', true], ['name', /^(input|select|textarea|button|form)$/.test(tag)], ['aria-label', true]]) {
      const v = el.getAttribute(n);
      const sel = v ? tag + '[' + n + '=' + quoted(v) + ']' : '';
      if (ok && v && size(sel) <= CAPS.selector && only(doc, sel)) return sel;
    }
    const steps = [];
    for (let e = el; e && e.nodeType === 1 && e !== doc.documentElement && steps.length < 6; e = e.parentElement) {
      if (e !== el && e.id && plain(e.id) && only(doc, '#' + CSS.escape(e.id))) { steps.unshift('#' + CSS.escape(e.id)); break; }
      let n = 1;
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) if (s.localName === e.localName) n += 1;
      steps.unshift(e.localName + Array.prototype.filter.call(e.classList, plain).slice(0, 2).map((c) => '.' + CSS.escape(c)).join('') + ':nth-of-type(' + n + ')');
    }
    while (steps.length > 1 && size(steps.join(' > ')) > CAPS.selector) steps.shift();
    return cap(steps.join(' > '), CAPS.selector);
  };
  const ROLES = { button: 'button', select: 'combobox', textarea: 'textbox', img: 'img', nav: 'navigation', main: 'main', header: 'banner', footer: 'contentinfo', form: 'form', table: 'table', ul: 'list', ol: 'list', li: 'listitem', dialog: 'dialog', aside: 'complementary', section: 'region', option: 'option', summary: 'button' };
  const INPUTS = { checkbox: 'checkbox', radio: 'radio', button: 'button', submit: 'button', reset: 'button', image: 'button', range: 'slider', search: 'searchbox' };
  const roleOf = (el) => {
    const r = el.getAttribute('role');
    if (r) return r;
    const t = el.localName;
    if (t === 'a') return el.hasAttribute('href') ? 'link' : '';
    if (t === 'input') return INPUTS[(el.getAttribute('type') || 'text').toLowerCase()] || 'textbox';
    if (/^h[1-6]$/.test(t)) return 'heading';
    return ROLES[t] || '';
  };
  const nameOf = (el, doc) => {
    const label = el.getAttribute('aria-label');
    if (label) return label;
    const by = el.getAttribute('aria-labelledby');
    const named = by ? by.split(/\s+/).map((id) => { const x = doc.getElementById(id); return x ? x.textContent : ''; }).join(' ') : '';
    if (oneLine(named)) return named;
    if (el.labels && el.labels.length) return el.labels[0].textContent;
    for (const n of ['alt', 'title', 'placeholder']) { const v = el.getAttribute(n); if (v) return v; }
    return el.textContent;
  };
  // the element with its own children, each child's contents collapsed to an ellipsis
  const htmlOf = (el) => {
    const top = el.cloneNode(false);
    let k = 0;
    for (const c of el.childNodes) {
      if (++k > 50) { top.appendChild(el.ownerDocument.createTextNode('\u2026')); break; }
      if (c.nodeType === 3) top.appendChild(c.cloneNode(false));
      else if (c.nodeType === 1) { const d = c.cloneNode(false); if (c.firstChild) d.textContent = '\u2026'; top.appendChild(d); }
    }
    return capDots(top.outerHTML, CAPS.html);
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const textOf = (el) => cap(oneLine(el.textContent), CAPS.text);
  const anchorOf = (el, doc, x, y) => {
    const rect = rectOf(el);
    return { selector: selectorOf(el, doc), tag: cap(el.localName, CAPS.tag), role: cap(roleOf(el), CAPS.role), text: textOf(el), name: cap(oneLine(nameOf(el, doc)), CAPS.name), html: htmlOf(el), rect, point: { x: Math.round(x - rect.x), y: Math.round(y - rect.y) } };
  };
  // Where an anchor is now: by its selector (changed: with other text now), else an element of its
  // tag with its text, the nearest to where it was.
  const find = (doc, a) => {
    let el = null;
    try { el = doc.querySelector(a.selector); } catch (e) { el = null; }
    if (el) { const t = textOf(el); return { el, changed: typeof a.text === 'string' && t !== a.text, text: t }; }
    if (typeof a.text !== 'string' || !a.text || typeof a.tag !== 'string' || !/^[a-z][a-z0-9-]*$/.test(a.tag)) return null;
    const was = a.rect && num(a.rect.x) && num(a.rect.y) ? a.rect : { x: 0, y: 0 };
    const all = doc.getElementsByTagName(a.tag);
    let best = null;
    let far = Infinity;
    for (let i = 0; i < all.length && i < 5000; i++) {
      if (textOf(all[i]) !== a.text) continue;
      const r = all[i].getBoundingClientRect();
      const d = Math.hypot(r.left - was.x, r.top - was.y);
      if (d < far) { far = d; best = all[i]; }
    }
    return best ? { el: best, changed: false, text: a.text } : null;
  };

  // --- what the viewer watches: sent when it moves --------------------------------------------
  let watched = [];
  let sent = '';
  const sendRects = (id) => {
    const w = appWindow();
    const rects = watched.map((x) => { const f = w ? find(w.document, x.anchor) : null; return f ? { key: x.key, rect: rectOf(f.el), changed: f.changed, text: f.text } : { key: x.key, rect: null }; });
    const now = JSON.stringify(rects);
    if (id === undefined && now === sent) return;
    sent = now;
    tell(id === undefined ? { type: 'rects', rects } : { type: 'rects', id, rects });
  };
  let framePending = false;
  const soon = () => { if (framePending || !watched.length) return; framePending = true; requestAnimationFrame(() => { framePending = false; sendRects(); }); };
  let settle = 0;
  const later = () => { if (!watched.length) return; clearTimeout(settle); settle = setTimeout(() => sendRects(), 100); };

  // --- what the app does: its route, its keys, its errors ----------------------------------------
  let route = null;
  const checkRoute = () => { const w = appWindow(); const r = w ? routeOf(w) : null; if (r === route) return; route = r; tell({ type: 'route', route: r }); soon(); };
  let errors = [];
  const describe = (x) => { try { return x && typeof x === 'object' && 'message' in x ? String(x.message) : String(x); } catch (e) { return 'an error'; } };
  const noteError = (text) => { const one = cap(oneLine(text), CAPS.error); if (!one) return; errors = errors.concat(one).slice(-CAPS.errors); tell({ type: 'errors', errors }); };
  let shiftDown = false;
  const onKey = (e) => {
    if (e.key !== 'Shift' && e.key !== 'Escape') return;
    shiftDown = e.type === 'keydown' ? e.key === 'Shift' || e.shiftKey : e.key !== 'Shift' && e.shiftKey;
    tell({ type: 'key', key: e.key, shift: shiftDown, ...(e.type === 'keyup' ? { up: true } : {}) });
  };
  const onBlur = () => { if (shiftDown) { shiftDown = false; tell({ type: 'key', key: 'Shift', shift: false }); } };
  const readyOf = (w) => (w ? { type: 'ready', route: routeOf(w), title: cap(oneLine(w.document.title), CAPS.text), viewport: { w: w.innerWidth, h: w.innerHeight } } : { type: 'ready', route: null, title: '', viewport: null });
  // Each page the app loads is a new window: listen on it, in the capture phase so the app can't stop
  // a key reaching here, and note the errors it logs from then on.
  let attached = null;
  const attach = () => {
    const w = appWindow();
    if (!w || w.document === attached) return;
    attached = w.document;
    errors = [];
    try {
      w.addEventListener('keydown', onKey, true);
      w.addEventListener('keyup', onKey, true);
      w.addEventListener('blur', onBlur);
      w.addEventListener('error', (e) => { if (e && e.message) noteError(e.message); }, true);
      w.addEventListener('unhandledrejection', (e) => noteError('Unhandled rejection: ' + describe(e.reason)));
      const own = w.console && w.console.error;
      if (typeof own === 'function') w.console.error = function () { noteError(Array.prototype.map.call(arguments, describe).join(' ')); return own.apply(this, arguments); };
      w.addEventListener('scroll', soon, true);
      w.addEventListener('resize', soon);
      w.addEventListener('popstate', checkRoute);
      w.addEventListener('hashchange', checkRoute);
      new w.MutationObserver(later).observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true });
    } catch (e) { /* a page that can't be watched is still framed */ }
    route = routeOf(w);
    tell(readyOf(w));
    sendRects();
  };

  // --- the viewer's questions ----------------------------------------------------------------------
  let last = { x: 0, y: 0 };
  const ORDERS = {
    hello: () => { tell(readyOf(appWindow())); if (errors.length) tell({ type: 'errors', errors }); },
    hit: (m) => {
      if (!idOk(m.id) || !num(m.x) || !num(m.y)) return;
      const w = appWindow();
      const doc = w && w.document;
      let el = doc ? doc.elementFromPoint(m.x, m.y) : null;
      // the page itself is no thing to point at: the viewer pins the point instead
      if (el && (el === doc.documentElement || el === doc.body)) el = null;
      last = { x: m.x, y: m.y };
      const anchor = el ? anchorOf(el, doc, m.x, m.y) : null;
      tell({ type: 'hit-reply', id: m.id, anchor, rect: anchor ? anchor.rect : null, route: w ? routeOf(w) : null });
    },
    resolve: (m) => {
      if (!idOk(m.id) || !Array.isArray(m.anchors)) return;
      watched = m.anchors.slice(0, WATCH_MAX).filter((x) => x && typeof x.key === 'string' && size(x.key) <= KEY_MAX && x.anchor && typeof x.anchor === 'object' && typeof x.anchor.selector === 'string' && size(x.anchor.selector) <= CAPS.selector).map((x) => ({ key: x.key, anchor: x.anchor }));
      sendRects(m.id);
    },
    'scroll-by': (m) => {
      const w = appWindow();
      if (!w) return;
      const step = (v) => (num(v) ? Math.max(-10000, Math.min(10000, v)) : 0);
      const at = num(m.x) && num(m.y) ? { x: m.x, y: m.y } : last;
      // the box under the pointer that scrolls, else the page
      for (let el = w.document.elementFromPoint(at.x, at.y); el && el !== w.document.body && el !== w.document.documentElement; el = el.parentElement) {
        const s = w.getComputedStyle(el);
        if (/(auto|scroll|overlay)/.test(s.overflowY + ' ' + s.overflowX) && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)) { el.scrollBy(step(m.dx), step(m.dy)); return; }
      }
      w.scrollBy(step(m.dx), step(m.dy));
    },
    'scroll-to': (m) => {
      const w = appWindow();
      const a = m.anchor;
      if (!w || !a || typeof a !== 'object' || typeof a.selector !== 'string' || size(a.selector) > CAPS.selector) return;
      const f = find(w.document, a);
      if (f) f.el.scrollIntoView({ block: 'center', inline: 'nearest' });
    },
    go: (m) => { const r = safeRoute(m.route); if (r) frame.src = r; },
  };
  addEventListener('message', (e) => {
    if (!e.isTrusted) return;
    if (e.source !== parent || parent === window) return;
    if (e.origin === location.origin || e.origin === 'null') return;
    const ancestors = location.ancestorOrigins;
    if (ancestors && ancestors.length && ancestors[0] !== e.origin) return;
    if (viewer && e.origin !== viewer) return;
    const m = e.data;
    if (!m || typeof m !== 'object' || m.lens !== 1 || typeof m.type !== 'string' || !Object.prototype.hasOwnProperty.call(ORDERS, m.type)) return;
    viewer = e.origin;
    try { ORDERS[m.type](m); } catch (err) { /* one bad question costs only itself */ }
  });
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKey, true);
  // the poll can find a page mid-parse (no title yet): its load says ready again, whatever attach did
  frame.addEventListener('load', () => { attach(); const w = appWindow(); if (w) tell(readyOf(w)); checkRoute(); });
  // an SPA's pushState can't be seen without touching its code: the route is polled
  setInterval(() => { attach(); checkRoute(); }, 250);
  setInterval(() => { if (watched.length) sendRects(); }, 1000);
  frame.src = safeRoute(new URLSearchParams(location.search).get('route')) || '/';
})();
</script></body></html>
`;
// The lens's policy: its one script and its one style by hash, its own origin to frame, and who may hold it.
const lensPart = (tag) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(PREVIEW_LENS)[1];
const lensHash = (tag) => `'sha256-${crypto.createHash('sha256').update(lensPart(tag)).digest('base64')}'`;
export const previewLensCsp = (ancestors) => `default-src 'none'; script-src ${lensHash('script')}; style-src ${lensHash('style')}; frame-src 'self'; frame-ancestors ${ancestors}; base-uri 'none'; form-action 'none'`;
// What the hub page marks with "!" (a supervisor at a usage limit, the operator's box-alert), pushed
// when it turns up or changes, so it needs no page open. The list is checked as the Inbox counts are,
// and capped; one alert on every repo's tab is one push.
const ALERT_MAX = 200;
const BOX_KEY = '\u0000box';
// an earlier box text still folded on a lagging older kit's alert (each dashboard refreshes on its
// own timer, so an older kit can drop the box's copy a poll after this kit drops box_alert)
const BOX_WAS = '\u0000box-was';
// the box's text folded at the end (every kit folds it, for older readers): matched whole or as a
// " · " suffix against the untouched text, never split, so one holding " · " still comes off
const lessBox = (a, b) => (!a || !b ? a : a === b ? '' : a.endsWith(` · ${b}`) ? a.slice(0, -(b.length + 3)).trim() : a);
export function alertNews(seen, instances, ports, resting = new Set()) {
  const list = listedByRoot(instances, ports);
  const next = {};
  const fresh = new Map();
  // the box's own alert (box_alert, the same on every hello) is one push named for the box; a
  // project's alert is its own, less the box's, which every kit folds in at its end for older readers
  const boxRaw = list.map((x) => (typeof x.box_alert === 'string' ? x.box_alert.trim() : '')).find(Boolean) || '';
  const boxText = boxRaw ? wellFormed(boxRaw.slice(0, ALERT_MAX)) : '';
  // a gateway from before box_alert stored each project's whole alert, the box's folded in: that
  // copy was pushed already, so it counts as the box's seen and comes off each project's
  if (boxText && !Object.hasOwn(seen, BOX_KEY) && Object.entries(seen).some(([k, v]) => k !== BOX_WAS && typeof v === 'string' && lessBox(v, boxText) !== v)) {
    seen = Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, typeof v === 'string' ? lessBox(v, boxText) : v]));
    seen[BOX_KEY] = boxText;
  }
  if (boxText) {
    next[BOX_KEY] = boxText;
    if (seen[BOX_KEY] !== boxText && !resting.has(`alert:${boxText}`)) fresh.set(boxText, ['the box']);
  }
  // the box texts this gateway knew before this poll, other than the current one
  const was = [seen[BOX_KEY], seen[BOX_WAS]].filter((t) => typeof t === 'string' && t && t !== boxText);
  for (const x of list) {
    const a = typeof x.alert === 'string' ? x.alert.trim() : '';
    const b = typeof x.box_alert === 'string' && x.box_alert.trim() ? x.box_alert.trim() : boxRaw;
    let own = lessBox(a, b);
    // an older kit still folding a box text that has since cleared or changed: it comes off too, and
    // is remembered while any project still carries it
    for (const t of was) {
      const less = lessBox(own, t);
      if (less !== own) { next[BOX_WAS] = t; own = less; }
    }
    if (!own) continue;
    const text = wellFormed(own.slice(0, ALERT_MAX));
    if (!text) continue;
    next[x.root] = text;
    if (seen[x.root] !== text && !resting.has(`alert:${text}`)) (fresh.get(text) ?? fresh.set(text, []).get(text)).push(wellFormed(String(x.name ?? x.root).slice(0, 80)));
  }
  let messages = [...fresh.entries()].map(([text, names]) => ({ title: names.length === 1 && names[0] === 'the box' ? 'Box alert' : `Alert (${names.join(', ').slice(0, 80)})`, body: text, tag: wellFormed(`devteam-alert-${crypto.createHash('sha1').update(text).digest('hex').slice(0, 12)}`), url: '/' }));
  const keys = [...fresh.keys()].map((t) => `alert:${t}`);
  if (messages.length > PUSH_BURST) messages = [{ title: `${messages.length} alerts on this box`, body: [...fresh.keys()].join(' · ').slice(0, ALERT_MAX), tag: 'devteam-alerts', url: '/' }];
  return { seen: next, messages, keys };
}

// What the hub page would notify about, from two reads of the list: an Inbox that went up (an
// instance not seen before counts from nothing). Whatever holds the hub's port wrote this list, so
// it is checked as the page checks it, and kept short.
export function inboxNews(seen, instances, ports, resting = new Set()) {
  const list = listedByRoot(instances, ports);
  const named = new Map();
  for (const x of list) named.set(x.name, (named.get(x.name) ?? 0) + 1);
  const next = { ...seen };
  let messages = [];
  const roots = [];
  const names = [];
  for (const x of list) {
    try {
      // a root that just notified is left as it was, rises and falls alike, until it has rested
      if (!Number.isInteger(x.inbox) || x.inbox < 0 || resting.has(x.root)) continue;
      const before = Object.hasOwn(seen, x.root) ? seen[x.root] : 0;
      next[x.root] = x.inbox;
      if (x.inbox <= before) continue;
      const name = wellFormed(String(x.name ?? x.root).slice(0, 80));
      // the hub page's address for this tab (its keyOf): two of one name are told apart by their root
      const key = named.get(x.name) > 1 ? `${String(x.name)}-${crypto.createHash('sha1').update(x.root).digest('hex').slice(0, 6)}` : String(x.name);
      const url = `/#${encodeURIComponent(wellFormed(key))}`;
      messages.push({ title: `${name}: ${x.inbox - before} new in the Inbox`, body: wellFormed(x.root.slice(0, 200)), tag: wellFormed(`devteam-${x.root}`.slice(0, 256)), url: url.length > PUSH_URL_MAX ? '/' : url });
      roots.push(x.root);
      names.push(name);
    } catch {}
  }
  if (messages.length > PUSH_BURST) messages = [{ title: `${messages.length} instances have new Inbox items`, body: wellFormed(names.join(', ').slice(0, 200)), tag: 'devteam-inbox', url: '/' }];
  // only what's no longer listed is forgotten, oldest first: a live root forgotten would be all news again
  const live = new Set(list.map((x) => x.root));
  let over = Object.keys(next).length - PUSH_SEEN_MAX;
  for (const k of Object.keys(next)) {
    if (over <= 0) break;
    if (!live.has(k)) { delete next[k]; over -= 1; }
  }
  return { seen: next, messages, roots };
}

// --- installing the hub: its manifest, icons and service worker ----------------------------------
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
// A white "d" on black: drawn here so the image needs no file of its own.
export function iconPng(size) {
  const lit = (x, y) => { const d = Math.hypot(x - 0.46, y - 0.6); return (d <= 0.22 && d >= 0.12) || (x >= 0.58 && x <= 0.68 && y >= 0.2 && y <= 0.8); };
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let on = 0;
    for (const i of [1, 3, 5]) for (const j of [1, 3, 5]) if (lit((x + i / 6) / size, (y + j / 6) / size)) on++;
    raw.fill(Math.round((on / 9) * 255), y * (size * 3 + 1) + 1 + x * 3, y * (size * 3 + 1) + 4 + x * 3);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const ICON_SIZES = [180, 192, 512];
const MANIFEST = JSON.stringify({ name: 'devteam', short_name: 'devteam', start_url: '/', scope: '/', display: 'standalone', background_color: '#000000', theme_color: '#000000', icons: ICON_SIZES.map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) });
// It shows every push (iOS ends a subscription that pushes without showing) and opens the tab the
// notification names. It has no fetch handler, so it never stands between a page and the box.
const SERVICE_WORKER = `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'devteam: new in the Inbox', { body: d.body, tag: d.tag, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin);
  e.waitUntil((async () => {
    const hub = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => ['/', '/index.html'].includes(new URL(c.url).pathname));
    if (!hub) return self.clients.openWindow(url.href);
    try { await hub.focus(); } catch {}
    hub.postMessage({ hash: url.hash });
  })());
});
`;
const iconCache = new Map();
const INSTALL = Object.assign(Object.create(null), {
  '/manifest.webmanifest': { type: 'application/manifest+json', body: () => MANIFEST },
  '/sw.js': { type: 'text/javascript; charset=utf-8', body: () => SERVICE_WORKER },
  ...Object.fromEntries(ICON_SIZES.map((n) => [`/icon-${n}.png`, { type: 'image/png', body: () => { if (!iconCache.has(n)) iconCache.set(n, iconPng(n)); return iconCache.get(n); } }])),
});

// --- public artifacts: what the owner published, served to anyone from the gateway's own copy ---
// The kit's rules for serving an artifact, kept here because the gateway runs apart from any
// checkout: its type map, its CDN list, its path rule and its policy. A test compares each with the
// kit's, so a change there fails until it is made here too (and the box deploys with it).
export const PUBLIC_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', wasm: 'application/wasm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8' });
export const PUBLIC_CDNS = ['https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://unpkg.com'];
export const publicPathOk = (p) => /^[A-Za-z0-9._/-]+$/.test(p) && p.split('/').every((s) => s && !s.startsWith('.'));
// The kit's artifact policy, its own folder as self, framed by nothing. The sandbox (no
// allow-same-origin) makes the page an opaque origin, so it can't read or write the box's cookies.
// frame-src 'none' is load-bearing too: a published page is served on its project's own host, whose
// dashboard pages accept 'self' as a frame ancestor, and frame-ancestors matches by URL, not origin,
// so a published page that could frame would satisfy it, sandbox or not. A test pins both.
export const publicCsp = (self) => {
  const cdns = PUBLIC_CDNS.join(' ');
  return [
    "default-src 'none'", `script-src 'unsafe-inline' 'unsafe-eval' ${self} ${cdns}`, `style-src 'unsafe-inline' ${self} ${cdns} https://fonts.googleapis.com`, `font-src ${self} ${cdns} https://fonts.gstatic.com data:`,
    `img-src ${self} data: blob:`, `media-src ${self} data: blob:`, `connect-src ${self} ${cdns}`, `worker-src ${self} blob:`, "frame-src 'none'", "form-action 'none'", "base-uri 'none'",
    "frame-ancestors 'none'", 'sandbox allow-scripts allow-forms allow-modals allow-pointer-lock',
  ].join('; ');
};
// The frame-ancestors directive of each policy in a header (several arrive joined by ", "), with
// what precedes it and the list it names.
const FRAME_ANCESTORS = /(^|[;,])(\s*)frame-ancestors(?=[\s;,]|$)([^;,]*)/gi;
// Who may frame the page, replaced in every policy that says. A policy that doesn't say gets nothing.
export const replaceFrameAncestors = (csp, sources) => csp.replace(FRAME_ANCESTORS, (all, sep, sp, list) => `${sep}${sp}frame-ancestors ${sources}${/\s$/.test(list) ? ' ' : ''}`);
export const LINK_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
// a project's name, as the kit requires it for publishing: part of every public URL
export const PROJECT = /^[a-z0-9][a-z0-9._-]{0,62}$/;
export const TREE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
export const FILE_MAX = 8 * 1024 * 1024;
export const ARTIFACT_MAX = 25 * 1024 * 1024;
const MANIFEST_KEYS = ['public', 'project', 'slug', 'title', 'summary', 'root', 'tree', 'files', 'recorded'];
const hex256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
// at most n of fn at a time, the answers in the items' order
// A private artifact's artifact.json (the kit's "private": true): the box never publishes it, read from
// the bytes it fetched, whatever the instance's manifest said. Anything but false counts as private.
export const privateBytes = (buf) => { try { const j = JSON.parse(buf.toString('utf8')); return !!j && typeof j === 'object' && Object.hasOwn(j, 'private') && j.private !== false; } catch { return false; } };
async function mapPool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } })); return out; }
// The kit's canonical JSON: the owner confirms a manifest by its sha256, so both sides hash one text.
export const canonicalJson = (v) => (Array.isArray(v) ? `[${v.map(canonicalJson).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}` : JSON.stringify(v));
// Whatever holds an instance's port wrote this, so it is checked as untrusted data, and only then
// shown (escaped) or followed: every path the kit would serve, every size within the kit's limits.
export function manifestProblem(m, slug) {
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.public !== 1) return 'not a manifest';
  const extra = Object.keys(m).find((k) => !MANIFEST_KEYS.includes(k));
  if (extra) return `unknown key "${extra.slice(0, 40)}"`;
  if (typeof m.project !== 'string' || !PROJECT.test(m.project)) return 'the project name is not one a public link can carry';
  if (typeof m.root !== 'string' || !m.root.startsWith('/') || m.root.length > 1024 || /[\u0000-\u001f\u007f]/.test(m.root)) return 'root is not an absolute path';
  if (m.slug !== slug) return `the manifest is for ${String(m.slug).slice(0, 80)}, not ${slug}`;
  if (typeof m.tree !== 'string' || !TREE.test(m.tree)) return 'tree is not a git tree id';
  // what the instance's log says was last published: shown as that, and never relied on
  if (m.recorded !== undefined && (!m.recorded || typeof m.recorded !== 'object' || Array.isArray(m.recorded) || typeof m.recorded.tree !== 'string' || !TREE.test(m.recorded.tree) || typeof m.recorded.at !== 'string' || m.recorded.at.length > 40)) return 'recorded is not a tree and a date';
  if (typeof m.title !== 'string' || m.title.length > 120 || typeof m.summary !== 'string' || m.summary.length > 500) return 'title or summary is not the kit\'s one line of text';
  const files = m.files && typeof m.files === 'object' && !Array.isArray(m.files) ? Object.entries(m.files) : [];
  if (!files.length || files.length > 2000) return 'a manifest lists 1 to 2000 files';
  let total = 0;
  for (const [rel, f] of files) {
    if (!publicPathOk(rel)) return `${rel.slice(0, 120)}: not a path the kit serves`;
    if (!f || typeof f !== 'object' || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 0 || f.size > FILE_MAX || !['100644', '100755'].includes(f.mode)) return `${rel}: a bad entry (sha256, a size up to 8 MB, mode 100644 or 100755)`;
    total += f.size;
  }
  if (total > ARTIFACT_MAX) return 'over 25 MB in all';
  if (!Object.hasOwn(m.files, 'index.html')) return 'no index.html';
  return null;
}
// git's own object ids, from the bytes: the record then names a tree git can check against main.
export const gitBlobId = (buf, algo = 'sha1') => crypto.createHash(algo).update(`blob ${buf.length}\0`).update(buf).digest('hex');
export function gitTreeId(files, algo = 'sha1') {
  const root = new Map();
  for (const [rel, f] of Object.entries(files)) {
    const parts = rel.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.has(parts[i])) node.set(parts[i], new Map());
      node = node.get(parts[i]);
      if (!(node instanceof Map)) throw new Error(`${parts.slice(0, i + 1).join('/')} is both a file and a folder`);
    }
    if (node.get(parts.at(-1)) instanceof Map) throw new Error(`${rel} is both a file and a folder`);
    node.set(parts.at(-1), f);
  }
  // git sorts a tree's entries by name, a folder's name as if it ended in "/"
  const write = (node) => {
    const entries = [...node].map(([name, v]) => (v instanceof Map ? { name, key: `${name}/`, mode: '40000', oid: write(v) } : { name, key: name, mode: v.mode, oid: v.oid }));
    entries.sort((a, b) => Buffer.compare(Buffer.from(a.key), Buffer.from(b.key)));
    const body = Buffer.concat(entries.flatMap((e) => [Buffer.from(`${e.mode} ${e.name}\0`), Buffer.from(e.oid, 'hex')]));
    return crypto.createHash(algo).update(`tree ${body.length}\0`).update(body).digest('hex');
  };
  return write(root);
}
// The published bytes, content-addressed under the gateway's own directory (no agent can write
// there), and the one queue every change to them and to state.json's public map runs through.
export function publicStore(dir) {
  const blobs = path.join(dir, 'public', 'blobs');
  const blobPath = (sha) => path.join(blobs, sha);
  let queue = Promise.resolve();
  const referenced = (pub) => {
    const m = new Map();
    for (const p of Object.values(pub ?? {})) for (const a of Object.values(p?.artifacts ?? {})) for (const f of Object.values(a?.files ?? {})) m.set(f.sha256, f.size);
    return m;
  };
  return {
    blobs,
    blobPath,
    serial: (fn) => { const run = queue.then(() => fn()); queue = run.catch(() => {}); return run; },
    referenced,
    write: (sha, buf) => {
      if (fs.existsSync(blobPath(sha))) return false;
      fs.mkdirSync(blobs, { recursive: true, mode: 0o700 });
      const tmpFile = `${blobPath(sha)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      fs.writeFileSync(tmpFile, buf, { mode: 0o600 });
      fs.renameSync(tmpFile, blobPath(sha));
      return true;
    },
    // only ever inside the queue, so no temp file is still being written
    sweep: (pub) => {
      const keep = referenced(pub);
      let names = [];
      try { names = fs.readdirSync(blobs); } catch { return; }
      for (const n of names) if (!keep.has(n)) fs.rmSync(path.join(blobs, n), { force: true });
    },
  };
}

// --- files dropped on the terminal ---------------------------------------------------------------
const UPLOAD_MAX = 512 * 1024 * 1024; // a file, and so a request: each file is a request of its own
const UPLOAD_TOTAL = 4 * 1024 * 1024 * 1024;
const UPLOAD_FREE = 1024 * 1024 * 1024; // left on the disk for the agents, whatever is dropped
const UPLOAD_KEEP_MS = 7 * 24 * 3600 * 1000;
const UPLOAD_STALL_MS = 60 * 1000;
const UPLOAD_SWEEP_MS = 3600 * 1000;
const UPLOAD_NAME = 200;
const UPLOAD_PART = '.part';
const UPLOAD_FOLDER = /^\d{4}-\d{2}-\d{2}-[0-9a-f]{24}$/;
// Node's limit on a whole request is five minutes, too short for a big file on a slow line, and it
// is one setting for the server. So the server's is the upload's, and every other body keeps those
// five minutes by a timer of its own (BODY_MS). A stalled upload goes sooner (UPLOAD_STALL_MS).
const REQUEST_MS = 3600 * 1000;
const BODY_MS = 5 * 60 * 1000;
// What the kit's own upload routes (devteam.mjs) share with this gateway; a test holds the two copies equal.
export const UPLOAD_RULES = { max: UPLOAD_MAX, total: UPLOAD_TOTAL, free: UPLOAD_FREE, keepMs: UPLOAD_KEEP_MS, stallMs: UPLOAD_STALL_MS, name: UPLOAD_NAME, part: UPLOAD_PART, folder: UPLOAD_FOLDER };
// The name a dropped file is stored under: its own, reduced to letters, digits, '.', '-' and '_',
// so its path needs no quoting wherever it's pasted, and a program that recognises an image by its
// path (Claude Code, which attaches it) sees a plain one. It can't leave its folder, or be hidden.
export function safeUploadName(raw) {
  const base = String(raw ?? '').split(/[/\\]/).pop().normalize('NFD').replace(/[\p{M}\p{Cc}\p{Cf}]/gu, '');
  const plain = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+|[.-]+$/g, '');
  const dot = plain.lastIndexOf('.');
  const ext = dot >= 0 && plain.length - dot <= 17 ? plain.slice(dot).toLowerCase().replace(/[^.a-z0-9]/g, '') : '';
  // the extension first: a name that's all replaced characters still comes out an image
  const stem = (ext ? plain.slice(0, dot) : plain).replace(/^[._-]+/, '').slice(0, UPLOAD_NAME).replace(/[.-]+$/, '');
  const name = `${stem || 'file'}${ext.length > 1 ? ext : ''}`;
  // again until it settles, so a stored name is always the rule's own (x.Z._ gives x.Z, which gives x.z);
  // each further pass only shortens or lower-cases it
  return name === raw ? name : safeUploadName(name);
}
// These run in the terminal's page too (TERM_DROP has their source), and are tested here.
// A stored path never needs the quotes; they're for whatever else this is ever handed.
export function shellQuote(s) {
  return /^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}
export function dropPaste(paths) {
  return paths.map(shellQuote).join(' ');
}
// What follows the paste: a space, so what the owner types next doesn't run into a path. Not after
// images alone: Claude Code turns those into attachments, and it has no path left to separate.
export function isDropImage(p) {
  return /\.(png|jpe?g|gif|webp)$/i.test(p);
}
export function dropSpace(paths) {
  return paths.some((p) => !isDropImage(p));
}
// How a stored file is served back: these four as images, every other file (HTML and SVG among
// them) as bytes to save, never to render. A .jpeg is saved too: the list is the design's.
const UPLOAD_IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
function uploadType(name) {
  const ext = path.extname(name);
  return Object.hasOwn(UPLOAD_IMAGES, ext) ? { type: UPLOAD_IMAGES[ext], attachment: false } : { type: 'application/octet-stream', attachment: true };
}
// What the owner is told after a drop, or ("Pasted") a paste. The paths stay on screen: a paste can still go astray.
export function dropNote(paths, verb = 'Sent') {
  const images = paths.filter(isDropImage).length;
  const how = images === paths.length ? 'images arrive as attachments' : images ? 'images arrive as attachments, PDFs and other files as a path' : 'PDFs and other files arrive as a path';
  return `${verb} to the focused pane. In Claude Code, ${how}.\n${paths.join('\n')}`;
}

// --- the alpha hub (alpha@1 step 4, kit-962) ----------------------------------------------------
// <box>/next/ serves the alpha hub from the image's own install of the kit's package: the folder
// `package install --into` makes (kit-install@1), DEVTEAM_ALPHA_DIR, /opt/devteam/alpha on the box,
// holding verified.json, the pin pair and node_modules/<name>/, whose docs/devteam/alpha/hub/ is the
// hub's static export (alpha-build@1). It serves only while DEVTEAM_ALPHA is not 0 and the folder's
// record says both checks passed and agrees with its pair; anything else serves the why-page.
export const ALPHA_BASE = '/next';
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const SEMVER = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
// A regular file (never a symlink) of at most max bytes, parsed; a throw for anything else.
const smallJson = (f, max) => {
  const st = fs.lstatSync(f);
  if (!st.isFile() || st.size > max) throw new Error(`${f}: not a regular file of at most ${max} bytes`);
  return JSON.parse(fs.readFileSync(f, 'utf8'));
};
// What an alpha folder holds: { ok: true, version, pages } with pages the hub export's real path or
// null, or { ok: false, why } with why 'no-install' (no folder, or one holding neither verified.json
// nor node_modules) or 'unverified'. Verified means: verified.json is a regular file of at most 4 KiB
// with every field of kit-install@1's record and its type, both _ok true; its name, version, layout
// and integrity agree with package.json, package-lock.json and node_modules/<name>/package.json; the
// package's folder is inside the alpha folder (symlinks followed); and, when the image names its
// release (boxImage's release, vX.Y.Z), the version is that release. The pages are the package's
// docs/devteam/alpha/hub/, when that is a folder inside it.
export function alphaInstall(dir, stamp) {
  const no = (why) => ({ ok: false, why });
  let top;
  try { if (!fs.lstatSync(dir).isDirectory()) return no('no-install'); top = fs.realpathSync(dir); } catch { return no('no-install'); }
  if (!fs.existsSync(path.join(top, 'verified.json')) && !fs.existsSync(path.join(top, 'node_modules'))) return no('no-install');
  let rec;
  try { rec = smallJson(path.join(top, 'verified.json'), 4096); } catch { return no('unverified'); }
  const text = (x) => typeof x === 'string' && x.length > 0 && x.length <= 512;
  const P = rec?.provenance;
  const fields = rec && typeof rec === 'object' && !Array.isArray(rec) && rec.v === 1
    && typeof rec.name === 'string' && rec.name.length <= 214 && NPM_NAME.test(rec.name)
    && typeof rec.version === 'string' && SEMVER.test(rec.version)
    && (rec.layout === 1 || rec.layout === 2)
    && typeof rec.integrity === 'string' && /^sha512-[A-Za-z0-9+/]{86}==$/.test(rec.integrity)
    && rec.integrity_ok === true && rec.provenance_ok === true
    && P && typeof P === 'object' && !Array.isArray(P) && ['repo', 'workflow', 'ref', 'commit'].every((k) => text(P[k]))
    && text(rec.at);
  if (!fields) return no('unverified');
  const s = String(stamp ?? '').trim();
  if (s && s !== `v${rec.version}`) return no('unverified');
  const own = (o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined);
  let pkg, lock, inner, pkgDir;
  try {
    pkg = smallJson(path.join(top, 'package.json'), 64 * 1024);
    lock = smallJson(path.join(top, 'package-lock.json'), 64 * 1024);
    pkgDir = fs.realpathSync(path.join(top, 'node_modules', ...rec.name.split('/')));
    if (!pkgDir.startsWith(top + path.sep)) return no('unverified');
    inner = smallJson(path.join(pkgDir, 'package.json'), 1024 * 1024);
  } catch { return no('unverified'); }
  const entry = own(own(lock, 'packages'), `node_modules/${rec.name}`);
  const agrees = own(own(pkg, 'dependencies'), rec.name) === rec.version && own(own(pkg, 'devteam'), 'layout') === rec.layout
    && own(entry, 'version') === rec.version && own(entry, 'integrity') === rec.integrity
    && own(inner, 'name') === rec.name && own(inner, 'version') === rec.version;
  if (!agrees) return no('unverified');
  let pages = null;
  try {
    const hub = fs.realpathSync(path.join(pkgDir, 'docs', 'devteam', 'alpha', 'hub'));
    if (hub.startsWith(pkgDir + path.sep) && fs.statSync(hub).isDirectory()) pages = hub;
  } catch { /* no pages yet */ }
  return { ok: true, version: rec.version, pages };
}
// The gateway's alpha, from its environment: { on, verified, release, why, folder }. on unless
// DEVTEAM_ALPHA is 0; why null only when /next/ serves files (folder), else 'off', 'no-install',
// 'unverified' or 'no-pages', in that order. GET /alpha.json gives all but folder. stamp is the
// image's release as boxImage gives it (BOX_IMAGE.release): null (none, or one boxImage drops) checks
// no release.
export function alphaState(e, stamp) {
  const on = String(e.DEVTEAM_ALPHA ?? '').trim() !== '0';
  const got = alphaInstall(e.DEVTEAM_ALPHA_DIR || '/opt/devteam/alpha', stamp);
  const why = !on ? 'off' : !got.ok ? got.why : got.pages ? null : 'no-pages';
  return { on, verified: got.ok, release: got.ok ? got.version : null, why, folder: why ? null : got.pages };
}
// The page /next/ serves when it serves no files: a string here, never a file of the install, no
// script, and a link back to the hub.
const ALPHA_WHY = {
  off: 'The alpha is turned off on this box.',
  'no-install': 'This box\'s image has no install of the alpha: its release wasn\'t published yet, or the registry couldn\'t be reached when the image was built.',
  unverified: 'This box\'s install of the alpha didn\'t pass its checks (integrity and provenance), so none of it is served.',
  'no-pages': 'The alpha has no pages yet in this release.',
};
export const ALPHA_WHY_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
export function alphaWhyPage(why, release) {
  const words = (ALPHA_WHY[why] ?? ALPHA_WHY.unverified).replace('this release', release ? `release ${release}` : 'this release');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The alpha</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:36rem}</style></head><body><h1>The alpha isn't here</h1><p>${words}</p><p><a href="/">Back to the hub</a></p></body></html>`;
}
// A page's policy under /next/: the hub page's own (hubCsp) with script-src 'self' and the page's
// hashes, no 'unsafe-inline', and style-src with 'self' added; and font-src 'self' after img-src, since
// default-src 'none' would block the export's own fonts (ruling a-20261127-062049575-supervisor);
// every other directive as it is.
export function alphaCsp(policy, hashes) {
  return policy.split('; ').flatMap((d) => (d.startsWith('script-src ') ? [`script-src 'self'${hashes.map((h) => ` '${h}'`).join('')}`] : d.startsWith('style-src ') ? [d.replace(/^style-src /, "style-src 'self' ")] : d.startsWith('img-src ') ? [d, "font-src 'self'"] : [d])).join('; ');
}
// The gateway's copy of the kit's serveAppFiles (page-seam@1; devteam.mjs), held to the same table
// (test/fixtures/alpha-serving.json): a static export served from folder at base. A caller's mistake
// throws before any request is read: a base that is not '' or '/<name>[/<name>…]', or a folder that is
// not a non-empty string. false for a method
// but GET and HEAD, or a path (the query cut off, and ignored from here on) neither base nor under
// base/; inside it, it always answers. A 404 (text/plain, 'not found') for a request over 2048 bytes;
// a segment that does not decode (each is decoded once), an empty segment but the last, '.', '..', or
// a decoded '/', '\' or NUL; a real path (symlinks followed) missing or outside the folder's real
// path; a file asked for with a trailing slash; a folder's index.html whose real path is missing or
// outside; anything not a regular file; a type not in the known list. A 301 for base itself (to
// base/) and for a folder without its slash (to the path with one, no query). A folder is its
// index.html. A 200 carries the type, content-length, no-store and nosniff, and no body to a HEAD.
// An .html file carries policyFor(<route>), <route> its folder as csp-hashes.json keys a route ('/',
// '/threads/one/'); a policy that is not a non-empty string, or a throw, is a 500. head goes on every
// answer.
export function alphaServe(folder, base, req, res, policyFor, head = {}) {
  if (typeof base !== 'string' || (base !== '' && !/^\/[^/?#]+(?:\/[^/?#]+)*$/.test(base))) throw new Error(`alphaServe: base ${JSON.stringify(base)} is not '' or /<name>`);
  if (typeof folder !== 'string' || !folder) throw new Error('alphaServe: no folder');
  const KNOWN = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const raw = String(req.url);
  const p = raw.split('?')[0];
  if (p !== base && !p.startsWith(`${base}/`)) return false;
  const answer = (code, headers, body) => { res.writeHead(code, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...head, ...headers }); res.end(req.method === 'HEAD' ? undefined : body); return true; };
  const none = () => answer(404, { 'content-type': 'text/plain; charset=utf-8' }, 'not found\n');
  if (Buffer.byteLength(raw) > 2048) return none();
  if (p === base) return answer(301, { location: `${base}/` });
  const segs = p.slice(base.length + 1).split('/');
  const parts = [];
  for (const [i, s] of segs.entries()) {
    let d;
    try { d = decodeURIComponent(s); } catch { return none(); }
    if (d === '') { if (i === segs.length - 1) continue; return none(); }
    if (d === '.' || d === '..' || /[/\\\0]/.test(d)) return none();
    parts.push(d);
  }
  let top, real, st;
  try { top = fs.realpathSync(folder); real = fs.realpathSync(path.join(top, ...parts)); st = fs.statSync(real); } catch { return none(); }
  const inside = (f) => f === top || f.startsWith(top + path.sep);
  if (!inside(real)) return none();
  if (!st.isDirectory() && parts.length && p.endsWith('/')) return none();
  if (st.isDirectory()) {
    if (!p.endsWith('/')) return answer(301, { location: `${p}/` });
    try { real = fs.realpathSync(path.join(real, 'index.html')); st = fs.statSync(real); } catch { return none(); }
    if (!inside(real)) return none();
  }
  if (!st.isFile()) return none();
  const ext = path.extname(real).slice(1).toLowerCase();
  const type = Object.hasOwn(KNOWN, ext) ? KNOWN[ext] : null;
  if (!type) return none();
  let body;
  try { body = fs.readFileSync(real); } catch { return none(); }
  const headers = { 'content-type': type, 'content-length': body.length };
  if (ext === 'html') {
    const rel = path.relative(top, path.dirname(real)).split(path.sep).join('/');
    const route = rel ? `/${rel}/` : '/';
    let policy;
    try { policy = policyFor(route); } catch { policy = null; }
    if (typeof policy !== 'string' || !policy) return answer(500, { 'content-type': 'text/plain; charset=utf-8' }, 'no policy for this page\n');
    headers['content-security-policy'] = policy;
  }
  return answer(200, headers, body);
}
// A page's hashes under the export's csp-hashes.json ({ v: 1, pages: { <route>: ['sha256-…'] } }), a
// regular file of at most 1 MiB: [] for a route it doesn't list; a throw (so a 500) for a manifest
// that isn't one, or a hash anywhere in it that isn't a sha256 source.
export function alphaHashes(folder, route) {
  const m = smallJson(path.join(folder, 'csp-hashes.json'), 1024 * 1024);
  if (m?.v !== 1 || !m.pages || typeof m.pages !== 'object' || Array.isArray(m.pages)) throw new Error('csp-hashes.json: not { v: 1, pages }');
  // every route's list is checked, not only this one's: a manifest with one bad source is no manifest
  for (const [r, list] of Object.entries(m.pages)) {
    if (!Array.isArray(list) || list.length > 256 || !list.every((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/]{43}=$/.test(h))) throw new Error(`csp-hashes.json: ${r} is not a list of sha256 sources`);
  }
  return Object.hasOwn(m.pages, route) ? m.pages[route] : [];
}

// --- page-seam@1: the hub page (kit-985; designs/kit-package-apps.md, "Contract page-seam@1") -----------
// The box's hub page goes through these three names and nothing else, so the generated tree overrides
// only them to serve the built hub app. At main they are the gateway's own code, unchanged.
// gatewayHubPage(opts): the hub page's bytes, read once, from the first of opts.hubPage,
// DEVTEAM_HUB_PAGE, hub.html beside the gateway (the box's image) and the kit's
// docs/devteam/dashboard/hub.html (a checkout) that exists; none at all throws, as createGateway did.
// What it gives is the `hub` the other two take.
export function gatewayHubPage(opts = {}) {
  const firstFile = (...c) => c.find((f) => f && fs.existsSync(f));
  return fs.readFileSync(firstFile(opts.hubPage, env.DEVTEAM_HUB_PAGE, path.join(here, 'hub.html'), path.join(here, '..', 'docs', 'devteam', 'dashboard', 'hub.html')));
}
// serveGatewayHub(req, res, hub, policy): the hub route's answer (a signed-in GET of / or /index.html on
// the box's name): 200 and the hub, with the headers every gateway answer has, policy.hsts (the box's,
// {} on http), then policy.csp (hubCsp), x-frame-options DENY and no referrer.
export function serveGatewayHub(req, res, hub, policy) {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...policy.hsts, 'content-security-policy': policy.csp, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  res.end(hub);
}
// serveGatewayAsset(req, res, hub, policy): asked for a signed-in GET on the box's name that no route
// took, just before its 404, with the hub route's policy as it is for this request ({ csp, hsts }, as
// serveGatewayHub takes it); true when it has answered. At main the hub page has no files of its own,
// so it answers nothing and the 404 is sent as before.
export function serveGatewayAsset(req, res, hub, policy) {
  return false;
}

/* client-metadata start */
// hub-grant@1 §6 (test/contracts/hub-grant.md), the client-metadata fetch (kit-72), the gateway's
// first way out of the box. createClientMetadata(opts) is the `clientMetadata` that hub-grant's
// authorize calls when no test answer is given: async (url) => the client's metadata document, or
// null for any failure, which hub-grant shows as its one fixed reason. Only a request with a live
// session reaches it (§4, check 0). Its rules, in order: the URL (clientMetadataUrlProblem), the
// cache, one fetch of a URL at a time and 4 in all, one lookup whose every address must be public
// (clientMetadataAddressAllowed), a connection to the first of those addresses with TLS checked for
// the URL's host, a 200 within 5 s of at most 5120 bytes, and the document (clientMetadataDocProblem).
// The system's lookup is c-ares (resolve4, resolve6), off libuv's threadpool, cancelled at the end;
// a fetch's slot is held until its lookup has ended. Test hooks, read from createGateway's opts:
// clientMetadataResolve (async (host) => [{ address, family }], in place of the system's lookup), clientMetadataDial ((address, port) => { host, port }
// that the socket really opens to, given the checked address) and clientMetadataCa (a PEM trusted
// besides the system's roots); its clock is grantNow, as the grant server's is.
const CLIENT_METADATA = { ms: 5000, tryMs: 2000, bytes: 5120, redirectUris: 10, nameBytes: 200, goodMs: 3600e3, badMs: 60e3, atOnce: 4, kept: 500 };
const cmV4 = (ip) => ip.split('.').reduce((a, o) => a * 256 + Number(o), 0);
const CM_V4_REFUSED = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]];
const cmInV4 = (n, [base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(cmV4(base) / 2 ** (32 - bits));
// an IPv6 address (a dotted IPv4 tail allowed) as a 128-bit BigInt
function cmV6(ip) {
  let s = ip;
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) { const n = cmV4(tail[1]); s = s.slice(0, -tail[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`; }
  const [head, rest] = s.split('::');
  const a = head ? head.split(':') : [];
  const b = rest !== undefined && rest !== '' ? rest.split(':') : [];
  const parts = rest === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  return parts.reduce((x, h) => (x << 16n) + BigInt(parseInt(h, 16)), 0n);
}
const CM_V6_REFUSED = [['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['100::', 64], ['2001::', 23], ['2001:db8::', 32], ['3fff::', 20], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]];
const cmInV6 = (n, [base, bits]) => (n >> BigInt(128 - bits)) === (cmV6(base) >> BigInt(128 - bits));
// §6: may an address the client's host resolved to be fetched? public unicast only
export function clientMetadataAddressAllowed(ip) {
  const kind = net.isIP(String(ip ?? ''));
  if (kind === 4) return ip !== '255.255.255.255' && !CM_V4_REFUSED.some((r) => cmInV4(cmV4(ip), r));
  if (kind === 6) {
    const n = cmV6(String(ip).toLowerCase().replace(/%.*$/, ''));
    return cmInV6(n, ['2000::', 3]) && !CM_V6_REFUSED.some((r) => cmInV6(n, r));
  }
  return false;
}
// §6: why a client_id can't be fetched, or null: https, printable ASCII, no backslash, query,
// fragment or user info, the host as URL parsing reads it, and a path other than / that §7's
// raw-path rule passes (no dot segment, %2e, encoded slash or backslash, or doubled slash)
export function clientMetadataUrlProblem(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return 'not an https URL';
  if (/[^\x21-\x7e]/.test(url)) return 'a space, control or non-ASCII character';
  if (/\\|%5c/i.test(url)) return 'a backslash';
  if (url.includes('#')) return 'a fragment';
  if (url.includes('?')) return 'a query';
  const authority = /^https:\/\/([^/]*)/.exec(url)[1];
  if (authority.includes('@')) return 'user info';
  let u;
  try { u = new URL(url); } catch { return 'not a URL'; }
  const a = authority.toLowerCase();
  if (u.protocol !== 'https:' || !u.hostname || (a !== u.host && a !== `${u.host}:443`)) return 'a host written in another form';
  const raw = url.slice(8 + authority.length);
  if (raw === '' || raw === '/') return 'no path';
  if (/(^|\/)\.\.?(\/|$)/.test(raw) || /%2e/i.test(raw)) return 'a dot segment';
  if (/%2f/i.test(raw)) return 'an encoded slash';
  if (raw.includes('//')) return 'a doubled slash';
  return null;
}
// §6: why a fetched document (parsed) is refused, or null
export function clientMetadataDocProblem(url, doc) {
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) return 'not a JSON object';
  if (doc.client_id !== url) return 'client_id differs from the URL';
  const r = doc.redirect_uris;
  if (!Array.isArray(r) || r.length < 1 || r.length > CLIENT_METADATA.redirectUris) return 'redirect_uris is not 1 to 10 URIs';
  if (!r.every((x) => typeof x === 'string' && (grantHttps(x) || grantListedLoopback(x)))) return 'a redirect URI is neither https nor loopback';
  if (doc.client_name !== undefined && (typeof doc.client_name !== 'string' || Buffer.byteLength(doc.client_name) > CLIENT_METADATA.nameBytes)) return 'client_name is not a string of at most 200 bytes';
  return null;
}
export function createClientMetadata(opts = {}) {
  const now = () => (opts.grantNow ?? Date.now)();
  const dial = opts.clientMetadataDial ?? ((address, port) => ({ host: address, port }));
  // The system's lookup, without the hook: c-ares (resolve4 and resolve6 at once, 2 s a try, two
  // tries), off libuv's threadpool, so a nameserver that never answers holds no thread the gateway's
  // files need. onCancel(f) hands the fetch its cancel and says whether the fetch has already
  // ended, in which case no query starts; else the fetch's end cancels both.
  const systemLookup = async (host, onCancel) => {
    const { default: dns } = await import('node:dns');
    const r = new dns.promises.Resolver({ timeout: CLIENT_METADATA.tryMs, tries: 2 });
    if (onCancel(() => r.cancel())) return [];
    const got = await Promise.allSettled([r.resolve4(host), r.resolve6(host)]);
    return got.flatMap((x, i) => (x.status === 'fulfilled' ? x.value.map((address) => ({ address, family: i ? 6 : 4 })) : []));
  };
  // by URL: { doc, until }, a document for an hour and a failure (null) for 60 s, the oldest dropped past 500
  const cache = new Map();
  const inFlight = new Map();
  let active = 0;
  // one fetch: { doc, settled }. doc is null on any failure, never what came back; settled is when
  // its lookup has ended (answered, failed or cancelled), which may be after doc.
  const fetchOnce = (url) => {
    let settle;
    const settled = new Promise((r) => { settle = r; });
    const doc = new Promise((resolve) => {
      const u = new URL(url);
      const host = u.hostname.replace(/^\[|\]$/g, '');
      const port = Number(u.port || 443);
      let done = false;
      let req = null;
      let cancel = null;
      // 5 s for the whole fetch, the lookup included, from here
      const timer = setTimeout(() => finish(null), CLIENT_METADATA.ms);
      function finish(v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cancel?.();
        req?.destroy();
        resolve(v);
      }
      (async () => {
        // the host resolved once (an address in the URL is its own answer); every address public
        const literal = net.isIP(host);
        let found;
        if (literal) {
          settle();
          found = [{ address: host, family: literal }];
        } else {
          const asked = opts.clientMetadataResolve ? opts.clientMetadataResolve(host) : systemLookup(host, (c) => { cancel = c; return done; });
          Promise.resolve(asked).then(settle, settle);
          found = await asked;
        }
        if (done) return;
        if (!Array.isArray(found) || !found.length || !found.every((x) => clientMetadataAddressAllowed(x?.address))) return finish(null);
        const [{ default: https }, { default: tls }] = await Promise.all([import('node:https'), import('node:tls')]);
        if (done) return;
        // the connection goes to the address checked; TLS is the URL's host's, never the address's.
        // agent: false, a fresh agent: no proxy setting of the global agent applies, no socket is shared.
        const to = dial(found[0].address, port);
        req = https.request({
          host: to.host, port: to.port, method: 'GET', path: u.pathname, agent: false,
          servername: literal ? undefined : host,
          checkServerIdentity: (_, cert) => tls.checkServerIdentity(host, cert),
          ...(opts.clientMetadataCa ? { ca: [...tls.rootCertificates, opts.clientMetadataCa] } : {}),
          headers: { host: u.host, accept: 'application/json' },
        }, (res) => {
          // a 200 only: a 3xx is never followed
          if (res.statusCode !== 200) return finish(null);
          const parts = [];
          let n = 0;
          res.on('data', (c) => {
            n += c.length;
            if (n > CLIENT_METADATA.bytes) return finish(null);
            parts.push(c);
          });
          res.on('end', () => {
            let d = null;
            try { d = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { return finish(null); }
            finish(clientMetadataDocProblem(url, d) ? null : d);
          });
          res.on('error', () => finish(null));
        });
        req.on('error', () => finish(null));
        req.end();
      })().catch(() => { settle(); finish(null); });
    });
    return { doc, settled };
  };
  return async function clientMetadata(url) {
    if (clientMetadataUrlProblem(url)) return null;
    const hit = cache.get(url);
    if (hit && hit.until > now()) return hit.doc;
    if (inFlight.has(url)) return inFlight.get(url);
    if (active >= CLIENT_METADATA.atOnce) return null;
    active++;
    const { doc, settled } = fetchOnce(url);
    const p = doc.then((d) => {
      cache.delete(url);
      cache.set(url, { doc: d, until: now() + (d ? CLIENT_METADATA.goodMs : CLIENT_METADATA.badMs) });
      while (cache.size > CLIENT_METADATA.kept) cache.delete(cache.keys().next().value);
      return d;
    }).finally(() => { inFlight.delete(url); });
    inFlight.set(url, p);
    // the slot is given back once the lookup has ended too, so at most 4 lookups (8 c-ares queries) are ever out
    Promise.all([p, settled]).finally(() => { active--; });
    return p;
  };
}
/* client-metadata end */

/* hub-grant start */
// hub-grant@1 (test/contracts/hub-grant.md), the gateway's authorization server (kit-71): its
// metadata (§3), authorize with the consent page and a fresh passkey (§4), the label (§5), tokens
// and refresh (§9), the person at each use (§10), revoke and the list, and the grants record in
// state.json's top-level `grants` (§14). The client-metadata fetch (§6) is the region above; the
// bearer routes, the mark and /mcp (§7, §8, §11, §13) are not here: createHubGrant's `lookup` and
// `isGrantToken` are what the bearer routes call. Its rules follow the contract's fake
// (test/lib/hub-grant-fake.mjs). Test hooks, read from createGateway's opts: grantNow (this
// server's clock) and clientMetadata (async (url) => the client's metadata document or null, in
// place of the fetch).
const GRANT_SCOPES = ['hub:read', 'threads:write', 'mcp', 'bridge', 'owner:act'];
// §7's first table: the audience each scope belongs to; owner:act to either
const GRANT_AUDIENCE = { 'hub:read': 'root', 'threads:write': 'root', mcp: 'mcp', bridge: 'root', 'owner:act': 'either' };
const GRANT = {
  labelBytes: 40, codeMs: 60e3, accessMs: 3600e3, refreshIdleMs: 30 * 86400e3, refreshMaxMs: 90 * 86400e3, consentMs: 10 * 60e3,
  assertionMs: 2 * 60e3, liveGrants: 20, spentKept: 100, stateChars: 512, lastUsedMs: 60e3, queryBytes: 8 * 1024, formBytes: 16 * 1024,
  jsonBytes: 4096, inMemory: 100, endedKeptMs: 90 * 86400e3,
};
const GRANT_NO_DETAILS = "couldn't read this app's details";
const GRANT_TOO_MANY = 'revoke one on your People page';
const GRANT_AUTHORIZE_PARAMS = new Set(['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource', 'label']);
const GRANT_TOKEN_PARAMS = new Set(['grant_type', 'code', 'redirect_uri', 'client_id', 'code_verifier', 'resource', 'refresh_token', 'scope']);
const GRANT_PATHS = new Set(['/.well-known/oauth-authorization-server', '/auth/grant/authorize', '/auth/grant/consent/options', '/auth/grant/consent', '/auth/grant/token', '/auth/grant/revoke', '/auth/grant/list']);
const grantHash = (s) => b64u(sha256(String(s)));
const grantToken = () => b64u(crypto.randomBytes(32));
const grantIsObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const grantEsc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// §5: why a label (decoded) is bad, or null
export function grantLabelProblem(label) {
  if (typeof label !== 'string') return 'no label';
  if (label === '') return 'the label is empty';
  if (/\p{Cs}/u.test(label)) return 'the label is not valid UTF-8';
  if (Buffer.byteLength(label) > GRANT.labelBytes) return `the label is over ${GRANT.labelBytes} bytes`;
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(label)) return 'the label holds a control, format or separator character';
  if (/[[\];%]/.test(label)) return 'the label holds [, ], ; or %';
  if (/^\p{Zs}|\p{Zs}$/u.test(label)) return 'the label starts or ends with a space';
  return null;
}
// §5: a metadata-document client's label from its client_name: forbidden characters removed, cut
// on a character boundary to 40 bytes, spaces trimmed; else "an app"
export function grantLabelFromClientName(name) {
  if (typeof name !== 'string') return 'an app';
  let out = '';
  for (const ch of name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}[\];%]/gu, '')) {
    if (Buffer.byteLength(out + ch) > GRANT.labelBytes) break;
    out += ch;
  }
  out = out.replace(/^\p{Zs}+|\p{Zs}+$/gu, '');
  return out === '' ? 'an app' : out;
}
// A query or form as [name, value] pairs in order ('+' a space); a part that won't decode is null.
const grantDecode = (raw) => { try { return decodeURIComponent(raw.replace(/\+/g, ' ')); } catch { return null; } };
export function grantPairs(s) {
  if (!s) return [];
  return s.split('&').filter((x) => x !== '').map((part) => {
    const i = part.indexOf('=');
    return [grantDecode(i < 0 ? part : part.slice(0, i)), i < 0 ? '' : grantDecode(part.slice(i + 1))];
  });
}
const grantGroup = (pairs) => {
  const m = new Map();
  for (const [k, v] of pairs) m.set(k, [...(m.get(k) ?? []), v]);
  return m;
};
// §10: may a person hold a scope now?
export function grantMayHold(person, scope) {
  if (!person) return false;
  if (scope === 'hub:read' || scope === 'mcp') return true;
  if (scope === 'threads:write') return person.level !== 'view';
  return person.role === 'owner';
}
// §4: the kit's own client's redirects: http, 127.0.0.1 or localhost, a port 1 to 65535 written out,
// then a path or a query; no fragment, no user info
const GRANT_LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost):([1-9][0-9]{0,4})([/?][^#]*)?$/;
const grantKitRedirect = (uri) => { const m = GRANT_LOOPBACK.exec(uri); return Boolean(m && Number(m[2]) <= 65535); };
const grantHttps = (uri) => {
  if (typeof uri !== 'string' || uri.includes('#') || !/^https:\/\//.test(uri)) return false;
  try { const u = new URL(uri); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
};
// §6: a listed loopback redirect (127.0.0.1, localhost or [::1], a port or none, then a path),
// matched with the port left out (RFC 8252 §7.3)
const GRANT_LISTED_LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::([1-9][0-9]{0,4}))?(\/[^#]*)$/;
const grantListedLoopback = (uri) => {
  const m = typeof uri === 'string' ? GRANT_LISTED_LOOPBACK.exec(uri) : null;
  return m && (m[2] === undefined || Number(m[2]) <= 65535) ? { host: m[1], rest: m[3] } : null;
};
// client: 'devteam', or a metadata document ({ redirect_uris })
export function grantRedirectAllowed(client, uri) {
  if (typeof uri !== 'string' || uri.includes('#')) return false;
  if (client === 'devteam') return grantKitRedirect(uri);
  if (!grantIsObj(client) || !Array.isArray(client.redirect_uris)) return false;
  if (client.redirect_uris.includes(uri) && (grantHttps(uri) || grantListedLoopback(uri))) return true;
  const asked = grantListedLoopback(uri);
  return Boolean(asked && client.redirect_uris.some((l) => { const x = grantListedLoopback(l); return x && x.host === asked.host && x.rest === asked.rest; }));
}
// a client_id that names a metadata document: https, printable ASCII, no space or control (§6)
const grantClientUrl = (id) => typeof id === 'string' && /^https:\/\/[\x21-\x7e]+$/.test(id) && !/\\|%5c/i.test(id);
// Each gateway's codes and consent records, in memory, by the opts object it was made with, so the
// save below (which runs before the server exists, at start) can drop them too.
const GRANT_MEMORY = new WeakMap();
// Every save in createGateway goes through this. In that very write: a grant not yet ended whose stamp
// is not the state's ends `passkeys changed` (the claim, the owner's passkey add and remove, the
// start-up reset: §14), else one whose person has no row ends `person removed` (a removal: §10); and
// the codes and consent records of either kind are dropped, so re-adding no one revives them.
export function hubGrantSave(opts, s) {
  const mem = GRANT_MEMORY.get(opts);
  const people = Array.isArray(s?.people) ? new Set(s.people.map((p) => p.id)) : null;
  const why = (x) => (x.stamp !== s.peopleStamp ? 'passkeys changed' : people && !people.has(x.person) ? 'person removed' : null);
  if (mem) for (const m of [mem.codes, mem.consents]) for (const [k, x] of m) if (why(x)) m.delete(k);
  if (!Array.isArray(s?.grants) || !s.grants.some((g) => !g.ended && why(g))) return s;
  const at = (opts?.grantNow ?? Date.now)();
  return { ...s, grants: s.grants.map((g) => (!g.ended && why(g) ? { ...g, ended: { at, reason: why(g) } } : g)) };
}
// An owner transfer re-stamps (transferTo), but it is this gateway's own write by the signed-in
// owner, not a reset: the live grants of the old stamp move to the new one in the same write
// (kit-71 spec D1), and each person's standing is read at its next use (§10).
// Only a grant whose person still has a row is carried; its scopes are never copied or widened, and
// each use reads them against the person's standing then (ruling d-20261203-185414579-supervisor).
export function hubGrantCarry(fromStamp, s) {
  if (!Array.isArray(s?.grants)) return s;
  const people = new Set((s.people ?? []).map((p) => p.id));
  return { ...s, grants: s.grants.map((g) => (!g.ended && g.stamp === fromStamp && people.has(g.person) ? { ...g, stamp: s.peopleStamp } : g)) };
}

export function createHubGrant(opts, deps) {
  const { PUB, store, sessionOf, asserted, holderOf, loginAt, doc, send, json, redirect, page, log } = deps;
  const now = () => (opts.grantNow ?? Date.now)();
  const clientMetadata = opts.clientMetadata ?? createClientMetadata(opts);
  const ROOT = `${PUB}/`;
  const MCP = `${PUB}/mcp`;
  const audienceKey = (r) => (r === ROOT ? 'root' : r === MCP ? 'mcp' : null);
  // consent records by id, codes by hash: memory only, each at most 100, the oldest dropped; a
  // person's consent records at most 10, their oldest dropped, so no page that sends a person's
  // browser to authorize again and again can push out anyone else's
  const consents = new Map();
  const codes = new Map();
  GRANT_MEMORY.set(opts, { consents, codes });
  const keep = (m, k, v) => {
    if (m === consents) { const mine = [...m.values()].filter((x) => x.person === v.person); for (const x of mine.slice(0, Math.max(0, mine.length - 9))) m.delete(x.id); }
    m.set(k, v);
    while (m.size > GRANT.inMemory) m.delete(m.keys().next().value);
  };

  const personOf = (s, id) => (s.people ?? []).find((p) => p.id === id) ?? null;
  const end = (g, reason) => (g.ended ? g : { ...g, ended: { at: now(), reason } });
  // why a grant is dead now, or null: ended, another stamp, its person gone, its refresh expired
  const deadWhy = (s, g) => {
    if (g.ended) return g.ended.reason;
    if (g.stamp !== s.peopleStamp) return 'passkeys changed';
    if (!personOf(s, g.person)) return 'person removed';
    if (g.refresh_expires <= now()) return 'expired';
    return null;
  };
  const liveCount = (s, pid) => (s.grants ?? []).filter((g) => g.person === pid && !deadWhy(s, g)).length;
  // the scopes a token opens now: its own (as issued or narrowed), of its audience, that its person may hold now
  const scopesNow = (s, g, resource, own) => {
    const k = audienceKey(resource);
    const p = personOf(s, g.person);
    return GRANT_SCOPES.filter((x) => g.scopes.includes(x) && (!own || own.includes(x)) && (GRANT_AUDIENCE[x] === k || GRANT_AUDIENCE[x] === 'either') && grantMayHold(p, x));
  };
  // one write of the grants: dead ones ended with their reason (stamp-dead ones are hubGrantSave's),
  // expired access entries dropped, ended grants past 90 days dropped
  const saveGrants = (s, grants) => {
    const t = now();
    const tidy = grants.filter((g) => !g.ended || g.ended.at + GRANT.endedKeptMs > t).map((g) => {
      const why = !g.ended && g.stamp === s.peopleStamp ? deadWhy(s, g) : null;
      const x = why ? end(g, why) : g;
      return x.access.some((a) => a.expires <= t) ? { ...x, access: x.access.filter((a) => a.expires > t) } : x;
    });
    store.save({ ...s, grants: tidy });
  };
  const withGrant = (s, g) => (s.grants ?? []).map((x) => (x.id === g.id ? g : x));

  const words = (res, status, title, text) => send(res, status, 'text/html; charset=utf-8', doc(grantEsc(title), `<h1>${grantEsc(title)}</h1><p>${grantEsc(text)}</p>`), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  const errorPage = (res, text) => words(res, 400, 'Can\'t sign in', text);
  const oauthError = (res, error, description, status = 400) => json(res, status, { error, error_description: description });
  // a body, or null once over max bytes (read to its end, so 413 can be answered)
  const readBody = (req, max) => new Promise((resolve) => {
    const parts = [];
    let n = 0;
    req.on('data', (c) => { n += c.length; if (n <= max) parts.push(c); });
    req.on('end', () => resolve(n > max ? null : Buffer.concat(parts).toString('utf8')));
    req.on('error', () => resolve(null));
  });
  const readJsonBody = async (req) => { const t = await readBody(req, GRANT.jsonBytes); if (t === null) return null; try { const v = JSON.parse(t); return grantIsObj(v) ? v : null; } catch { return null; } };
  // §3: Origin absent or the box's own
  const originOk = (req, required) => (req.headers.origin === undefined ? !required : req.headers.origin === PUB);

  async function clientOf(id) {
    if (id === 'devteam') return { id: 'devteam', name: 'devteam', doc: 'devteam', kit: true };
    if (!grantClientUrl(id) || !clientMetadata) return null;
    let d = null;
    try { d = await clientMetadata(id); } catch { d = null; }
    if (!grantIsObj(d) || d.client_id !== id || !Array.isArray(d.redirect_uris)) return null;
    return { id, name: typeof d.client_name === 'string' ? d.client_name : null, doc: d, kit: false };
  }

  // --- authorize (§4) -------------------------------------------------------------------------
  async function authorize(req, res, rawQuery) {
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    // 0. no live session: sign in, and back only to this path on the box; nothing else read first
    if (!who) return redirect(res, s.passkeys.length ? loginAt(`${PUB}/auth/grant/authorize${rawQuery === null ? '' : `?${rawQuery}`}`) : loginAt());
    const query = rawQuery ?? '';
    if (Buffer.byteLength(query) > GRANT.queryBytes) return errorPage(res, 'This sign-in request is too long.');
    const person = who.person;
    if (person.id === null) return errorPage(res, 'Restart the box first, then sign in again.');
    const q = grantGroup(grantPairs(query));
    const one = (k) => (q.get(k)?.length === 1 ? q.get(k)[0] : undefined);
    // 1. to 4. never redirected
    const clientId = one('client_id');
    if (typeof clientId !== 'string') return errorPage(res, 'This sign-in names no app, or more than one.');
    const client = await clientOf(clientId);
    if (!client) return errorPage(res, `This app can't sign in: ${GRANT_NO_DETAILS}.`);
    const redirectUri = one('redirect_uri');
    if (typeof redirectUri !== 'string' || !grantRedirectAllowed(client.doc, redirectUri)) return errorPage(res, 'This app may not send you back to that address.');
    let label;
    if (q.has('label')) {
      if (q.get('label').length !== 1) return errorPage(res, 'The computer\'s label is given more than once.');
      label = one('label');
      const bad = label === null ? 'the label is not valid UTF-8' : grantLabelProblem(label);
      if (bad) return errorPage(res, `The computer's label can't be used: ${bad}.`);
    } else if (client.kit) return errorPage(res, 'devteam login sends the computer\'s label; this sign-in has none.');
    else label = grantLabelFromClientName(client.name);
    const s2 = store.load();
    if (liveCount(s2, person.id) >= GRANT.liveGrants) return errorPage(res, `You have ${GRANT.liveGrants} computers and apps signed in: ${GRANT_TOO_MANY}.`);
    // from here every error goes back to the redirect, with iss
    const state = one('state');
    const goodState = typeof state === 'string' && state.length >= 1 && state.length <= GRANT.stateChars ? state : undefined;
    const back = (params) => {
      const u = new URL(redirectUri);
      for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.append(k, v);
      return u.toString();
    };
    const fail = (error, description) => redirect(res, back({ error, error_description: description, state: goodState, iss: PUB }));
    for (const [k, v] of q) if (k === null || v.includes(null)) return fail('invalid_request', 'a parameter is not valid UTF-8');
    for (const [k, v] of q) if (k !== 'resource' && GRANT_AUTHORIZE_PARAMS.has(k) && v.length > 1) return fail('invalid_request', `${k} is given more than once`);
    if (one('response_type') !== 'code') return fail('unsupported_response_type', 'only response_type=code');
    if (one('code_challenge_method') !== 'S256') return fail('invalid_request', 'code_challenge_method must be S256');
    if (!/^[A-Za-z0-9_-]{43}$/.test(one('code_challenge') ?? '')) return fail('invalid_request', 'code_challenge must be a base64url SHA-256');
    if (state !== undefined && !goodState) return fail('invalid_request', 'state must be 1 to 512 characters');
    const resources = q.get('resource') ?? [];
    if (!resources.length) return fail('invalid_request', 'at least one resource is required');
    if (new Set(resources).size !== resources.length || !resources.every(audienceKey)) return fail('invalid_target', 'an unknown or repeated resource');
    if (!client.kit && resources.some((r) => audienceKey(r) !== 'mcp')) return fail('invalid_target', 'an app signs in for the MCP server alone');
    const keys = resources.map(audienceKey);
    let scopes;
    const asked = one('scope');
    if (asked === undefined) scopes = [...(keys.includes('root') ? ['hub:read'] : []), ...(keys.includes('mcp') ? ['mcp'] : [])];
    else {
      scopes = asked.split(' ');
      if (scopes.some((x) => !GRANT_SCOPES.includes(x)) || new Set(scopes).size !== scopes.length) return fail('invalid_scope', 'an unknown or repeated scope');
      if (scopes.some((x) => GRANT_AUDIENCE[x] !== 'either' && !keys.includes(GRANT_AUDIENCE[x]))) return fail('invalid_scope', 'a scope whose audience was not asked for');
      if (!client.kit && scopes.some((x) => x !== 'mcp')) return fail('invalid_scope', 'an app may ask only for mcp');
    }
    if (scopes.some((x) => (x === 'bridge' || x === 'owner:act') && !grantMayHold(person, x))) return fail('access_denied', 'only the owner may allow bridge or owner:act');
    // threads:write for a View person is left out, never refused
    const granted = scopes.filter((x) => grantMayHold(person, x));
    if (!granted.length) return fail('access_denied', 'nothing you asked for is yours to allow');
    const id = grantToken();
    keep(consents, id, {
      id, session: who.session.hash, person: person.id, stamp: s2.peopleStamp, client: { id: client.id, name: client.name, kit: client.kit },
      redirect: redirectUri, resources, scopes: granted, left: scopes.filter((x) => !granted.includes(x)), label, challenge: one('code_challenge'),
      state: goodState, expires: now() + GRANT.consentMs, challengeAt: null, assertionChallenge: null,
      loopbackOnly: client.kit || client.doc.redirect_uris.every((u) => grantListedLoopback(u)),
    });
    return page(res, consentPage(consents.get(id), person));
  }

  // --- the consent page (§4, "The consent"); the words follow the hub-login mock's scene B ------
  const CAN = {
    'hub:read': 'Read everything you can read on this hub',
    'threads:write': 'Post to threads as you, with files, marked with this computer',
    mcp: 'Connect MCP clients as you, at your level',
    bridge: 'Hold the bridge\'s connection to your browser. Only you can allow this, and only because the app asked by name.',
    'owner:act': 'Answer your questions and press owner buttons, as you. Only you can allow this, and only because the app asked by name.',
  };
  function consentPage(rec, person) {
    const host = (u) => { try { return new URL(u).host; } catch { return u; } };
    const app = rec.client.kit
      ? `<p>App: <b>devteam</b>, devteam's own app, built in to this hub.</p>`
      : `<p>App: <b>${grantEsc(rec.client.name ?? 'an app')}</b>, from <b>${grantEsc(new URL(rec.client.id).hostname)}</b>, which is all that vouches for the name.</p>`;
    const warn = rec.loopbackOnly ? `<p class="warn">Only a program on this computer will get the key. Any program on ${grantEsc(rec.label)} can call itself "${grantEsc(rec.client.kit ? 'devteam' : rec.client.name ?? 'an app')}". Allow it only if you started it yourself, just now.</p>` : '';
    const left = rec.left.includes('threads:write') ? '<p>Posting to threads isn\'t included: you can read this hub, not post.</p>' : '';
    const body = `<h1>Let ${grantEsc(rec.client.kit ? 'devteam' : rec.client.name ?? 'an app')} sign in to your hub as you?</h1>
<p>Signed in here as <b>${grantEsc(person.name ?? 'Owner')}</b>${person.role === 'owner' ? ', the owner' : ''}.</p>${warn}${app}
<p>Sends you back to: <b>${grantEsc(host(rec.redirect))}</b></p>
<p>Computer: <b>${grantEsc(rec.label)}</b> (the name it gave)</p>
<p>It will be able to:</p><ul>${rec.scopes.map((x) => `<li>${grantEsc(CAN[x])}</li>`).join('')}</ul>${left}
<p><button id="allow">Allow with passkey</button> <button id="deny">Deny</button></p><p id="err"></p>
<p>You can take it back any time, on the People page under Your computers and apps.</p>`;
    return `${doc('Allow sign-in', body)}<script>
  const consent = ${JSON.stringify(rec.id)};
  const go = async (decision) => {
  let assertion;
  if (decision === 'allow') {
    const o = await post('/auth/grant/consent/options', { consent });
    o.challenge = b(o.challenge); o.allowCredentials = o.allowCredentials.map((c) => ({ ...c, id: b(c.id) }));
    const c = await navigator.credentials.get({ publicKey: o });
    assertion = { rawId: s(c.rawId), clientDataJSON: s(c.response.clientDataJSON), authenticatorData: s(c.response.authenticatorData), signature: s(c.response.signature), userHandle: c.response.userHandle ? s(c.response.userHandle) : null };
  }
  const r = await post('/auth/grant/consent', { consent, decision, assertion });
  location.assign(r.redirect);
  };
  document.getElementById('allow').onclick = run(() => go('allow'));
  document.getElementById('deny').onclick = run(() => go('deny'));
</script></body></html>`;
  }

  // the person's own passkeys, as asserted() looks them up: the owner's top-level ones, else their row's
  const ownPasskey = (s, personId, key) => {
    const h = holderOf(s, 'passkey', key);
    if (!h || h.person.id !== personId) return null;
    return { userId: h.method.data.userId, jwk: h.method.data.jwk, alg: h.method.data.alg, signCount: h.method.data.signCount, top: h.top, methodId: h.method.id };
  };
  const ownKeys = (s, personId) => [...(personOf(s, personId)?.role === 'owner' ? s.passkeys.map((p) => p.id) : []), ...((personOf(s, personId)?.methods ?? []).filter((m) => m.type === 'passkey').map((m) => m.key))];

  // the consent record this session may use now, or the words why not
  const consentFor = (s, who, id) => {
    const rec = typeof id === 'string' ? consents.get(id) : null;
    if (!rec || rec.expires <= now()) return { why: 'This sign-in request has expired or was already used. Start it again from the app.' };
    if (rec.session !== who.session.hash || rec.person !== who.person.id) return { why: 'This sign-in request belongs to another session.' };
    if (rec.stamp !== s.peopleStamp) return { why: 'The passkeys on this hub changed since this sign-in started. Start it again from the app.' };
    return { rec };
  };
  async function consentRoute(req, res, step) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    if (!originOk(req, true)) return send(res, 403, 'text/plain; charset=utf-8', 'only from this box\'s own pages');
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    if (!who) return json(res, 401, { error: 'sign in with your passkey' });
    const body = await readJsonBody(req);
    if (!body) return json(res, 400, { error: 'This request can\'t be read.' });
    const s2 = store.load();
    const got = consentFor(s2, who, body.consent);
    if (step === 'options') {
      if (!got.rec) return json(res, 400, { error: got.why });
      got.rec.assertionChallenge = grantToken();
      got.rec.challengeAt = now();
      return json(res, 200, { challenge: got.rec.assertionChallenge, rpId: new URL(PUB).hostname, userVerification: 'required', timeout: GRANT.assertionMs, allowCredentials: ownKeys(s2, who.person.id).map((id) => ({ type: 'public-key', id })) });
    }
    // the record ends here, whatever happens
    if (got.rec) consents.delete(got.rec.id);
    if (!got.rec) return json(res, 400, { error: got.why });
    const rec = got.rec;
    if (body.decision === 'deny') return json(res, 200, { redirect: backTo(rec, { error: 'access_denied', error_description: 'the person said no', state: rec.state, iss: PUB }) });
    if (body.decision !== 'allow') return json(res, 400, { error: 'Allow or Deny.' });
    if (!rec.assertionChallenge || now() - rec.challengeAt > GRANT.assertionMs) return json(res, 400, { error: 'Allowing needs your passkey, just now. Press Allow again.' });
    let used;
    try {
      used = asserted(body.assertion, rec.assertionChallenge, (key) => ownPasskey(s2, rec.person, key));
    } catch (e) {
      return json(res, 400, { error: `Your passkey wasn't accepted: ${e.message}.` });
    }
    // the counter back, as a sign-in writes it
    const pk = ownPasskey(s2, rec.person, used.key);
    const iso = new Date().toISOString();
    const next = pk.top
      ? { ...s2, passkeys: s2.passkeys.map((x) => (x.id === used.key ? { ...x, signCount: used.data.signCount, usedAt: iso } : x)) }
      : { ...s2, people: s2.people.map((p) => (p.id !== rec.person ? p : { ...p, methods: p.methods.map((m) => (m.id === pk.methodId ? { ...m, data: { ...m.data, signCount: used.data.signCount }, last_used: iso } : m)) })) };
    store.save(next);
    const code = grantToken();
    keep(codes, grantHash(code), { ...rec, expires: now() + GRANT.codeMs, used: false, grant: null });
    return json(res, 200, { redirect: backTo(rec, { code, state: rec.state, iss: PUB }) });
  }
  const backTo = (rec, params) => {
    const u = new URL(rec.redirect);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.append(k, v);
    return u.toString();
  };

  // --- token (§9) -------------------------------------------------------------------------------
  function issue(res, s, g, resource, narrow) {
    const t = now();
    const a = grantToken();
    const r = grantToken();
    const own = narrow ?? g.scopes;
    const next = {
      ...g,
      access: [...g.access.filter((x) => x.expires > t), { hash: grantHash(a), resource, scopes: own, expires: t + GRANT.accessMs }],
      refresh_hash: grantHash(r),
      refresh_expires: Math.min(t + GRANT.refreshIdleMs, g.created_at + GRANT.refreshMaxMs),
      last_used: g.last_used !== null && t - g.last_used < GRANT.lastUsedMs ? g.last_used : t,
    };
    const exists = (s.grants ?? []).some((x) => x.id === g.id);
    saveGrants(s, exists ? withGrant(s, next) : [...(s.grants ?? []), next]);
    const p = personOf(s, g.person);
    return json(res, 200, { access_token: a, token_type: 'Bearer', expires_in: GRANT.accessMs / 1000, refresh_token: r, scope: scopesNow(s, next, resource, own).join(' '), person: { id: p.id, name: p.name } });
  }
  async function tokenRoute(req, res) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    if (!originOk(req, false)) return send(res, 403, 'text/plain; charset=utf-8', 'not from another site\'s page');
    const body = await readBody(req, GRANT.formBytes);
    if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
    const f = grantGroup(grantPairs(body));
    for (const [k, v] of f) if (k === null || v.includes(null) || (GRANT_TOKEN_PARAMS.has(k) && v.length > 1)) return oauthError(res, 'invalid_request', 'a parameter is repeated or not valid UTF-8');
    const one = (k) => f.get(k)?.[0];
    const s = store.load();
    const pick = (resources) => {
      const r = one('resource');
      if (r === undefined) return resources.length === 1 ? { r: resources[0] } : { error: ['invalid_request', 'name the resource: this sign-in has two'] };
      return resources.includes(r) ? { r } : { error: ['invalid_target', 'not a resource of this sign-in'] };
    };
    if (one('grant_type') === 'authorization_code') {
      const c = codes.get(grantHash(one('code') ?? ''));
      if (!c) return oauthError(res, 'invalid_grant', 'that code is unknown');
      // spent by the first request that names it, whatever its answer
      const used = c.used;
      c.used = true;
      if (used) {
        const made = c.grant && (s.grants ?? []).find((x) => x.id === c.grant);
        if (made && !made.ended) saveGrants(s, withGrant(s, end(made, 'code reused')));
        return oauthError(res, 'invalid_grant', 'that code was used before');
      }
      if (c.expires <= now()) return oauthError(res, 'invalid_grant', 'that code has expired');
      if (c.stamp !== s.peopleStamp) return oauthError(res, 'invalid_grant', 'the passkeys changed since this code was made: sign in again');
      if (!personOf(s, c.person)) return oauthError(res, 'invalid_grant', 'this person is no longer on the hub');
      const verifier = one('code_verifier');
      if (verifier === undefined || !/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return oauthError(res, 'invalid_request', 'code_verifier is missing or malformed');
      if (one('client_id') !== c.client.id || one('redirect_uri') !== c.redirect) return oauthError(res, 'invalid_grant', 'the client or redirect differs from the authorize request');
      if (b64u(sha256(verifier)) !== c.challenge) return oauthError(res, 'invalid_grant', 'the verifier does not match');
      if (liveCount(s, c.person) >= GRANT.liveGrants) return oauthError(res, 'invalid_grant', `${GRANT_TOO_MANY}: this person has ${GRANT.liveGrants} computers and apps signed in`);
      const r = pick(c.resources);
      if (r.error) return oauthError(res, ...r.error);
      const g = { id: `g-${b64u(crypto.randomBytes(12))}`, person: c.person, client_id: c.client.id, client_name: c.client.name, label: c.label, scopes: c.scopes, resources: c.resources, stamp: s.peopleStamp, refresh_hash: null, refresh_expires: 0, refresh_spent: [], access: [], created_at: now(), last_used: null, ended: null };
      c.grant = g.id;
      return issue(res, s, g, r.r, null);
    }
    if (one('grant_type') === 'refresh_token') {
      const h = grantHash(one('refresh_token') ?? '');
      const g = (s.grants ?? []).find((x) => x.refresh_hash === h);
      if (!g) {
        const reused = (s.grants ?? []).find((x) => x.refresh_spent.includes(h));
        if (reused && !reused.ended) saveGrants(s, withGrant(s, end(reused, 'refresh reused')));
        return oauthError(res, 'invalid_grant', reused ? 'that refresh token was used before: the sign-in has ended' : 'that refresh token is unknown');
      }
      const why = deadWhy(s, g);
      if (why) {
        if (!g.ended && g.stamp === s.peopleStamp) saveGrants(s, withGrant(s, end(g, why)));
        return oauthError(res, 'invalid_grant', 'this sign-in has ended or expired');
      }
      if (one('client_id') !== g.client_id) return oauthError(res, 'invalid_grant', 'another app\'s refresh token');
      const r = pick(g.resources);
      if (r.error) return oauthError(res, ...r.error);
      let narrow = null;
      if (one('scope') !== undefined) {
        narrow = one('scope').split(' ');
        if (narrow.some((x) => !g.scopes.includes(x))) return oauthError(res, 'invalid_scope', 'a refresh never widens the sign-in');
        if (!scopesNow(s, g, r.r, narrow).length) return oauthError(res, 'invalid_scope', 'nothing in that scope is for the resource named');
      }
      return issue(res, s, { ...g, refresh_spent: [...g.refresh_spent, g.refresh_hash].slice(-GRANT.spentKept) }, r.r, narrow);
    }
    return oauthError(res, 'unsupported_grant_type', 'authorization_code or refresh_token');
  }

  // --- revoke and the list (§9, §14) --------------------------------------------------------------
  async function revokeRoute(req, res) {
    if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json' && type !== 'application/x-www-form-urlencoded') return send(res, 415, 'text/plain', 'a form (RFC 7009) or JSON (the hub)');
    if (type === 'application/json') {
      if (!originOk(req, true)) return send(res, 403, 'text/plain; charset=utf-8', 'only from this box\'s own pages');
      const s0 = store.load();
      const who = s0.passkeys.length ? sessionOf(req) : null;
      if (!who) return json(res, 401, { error: 'sign in with your passkey' });
      const body = await readBody(req, GRANT.formBytes);
      if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
      let id;
      try { id = JSON.parse(body)?.id; } catch {}
      const s = store.load();
      const viewer = s.passkeys.length ? sessionOf(req) : null;
      if (!viewer) return json(res, 401, { error: 'sign in with your passkey' });
      const g = typeof id === 'string' ? (s.grants ?? []).find((x) => x.id === id && (viewer.person.role === 'owner' || x.person === viewer.person.id)) : null;
      if (!g) return json(res, 404, { error: 'no such sign-in' });
      if (!g.ended) saveGrants(s, withGrant(s, end(g, 'revoked')));
      return json(res, 200, { ok: true });
    }
    if (!originOk(req, false)) return send(res, 403, 'text/plain; charset=utf-8', 'not from another site\'s page');
    const body = await readBody(req, GRANT.formBytes);
    if (body === null) return oauthError(res, 'invalid_request', 'the request is over 16 KB', 413);
    const f = grantGroup(grantPairs(body));
    const tok = f.get('token')?.[0];
    if (typeof tok !== 'string') return oauthError(res, 'invalid_request', 'token is required');
    const s = store.load();
    const h = grantHash(tok);
    const g = (s.grants ?? []).find((x) => x.refresh_hash === h || x.refresh_spent.includes(h) || x.access.some((a) => a.hash === h));
    if (g && !g.ended) saveGrants(s, withGrant(s, end(g, 'revoked')));
    return send(res, 200, 'text/plain', '');
  }
  function listRoute(req, res) {
    if (req.method !== 'GET') return send(res, 405, 'text/plain', 'GET only');
    const s = store.load();
    const who = s.passkeys.length ? sessionOf(req) : null;
    if (!who) return json(res, 401, { error: 'sign in with your passkey' });
    const rows = (s.grants ?? []).filter((g) => who.person.role === 'owner' || g.person === who.person.id).map((g) => {
      const why = deadWhy(s, g);
      const p = personOf(s, g.person);
      return { id: g.id, person: { id: g.person, name: p?.name ?? null }, client_id: g.client_id, client_name: g.client_name, label: g.label, scopes: g.scopes, resources: g.resources, created_at: g.created_at, last_used: g.last_used, ended: g.ended ?? (why ? { at: now(), reason: why } : null) };
    }).reverse();
    return json(res, 200, { grants: rows });
  }

  // --- the lookup, for the bearer routes (kit-73) -------------------------------------------------
  // null when the token opens nothing: malformed, unknown, expired, or its grant not live (ended
  // here, with its reason, when its person is gone or its refresh has expired). Otherwise who it is
  // and what it may do now. last_used is written when a minute or more old.
  function lookup(tokenValue) {
    if (typeof tokenValue !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(tokenValue)) return null;
    const s = store.load();
    const h = grantHash(tokenValue);
    const g = (s.grants ?? []).find((x) => x.access.some((a) => a.hash === h));
    if (!g) return null;
    const a = g.access.find((x) => x.hash === h);
    const t = now();
    if (a.expires <= t) return null;
    const why = deadWhy(s, g);
    if (why) {
      if (!g.ended && g.stamp === s.peopleStamp) saveGrants(s, withGrant(s, end(g, why)));
      return null;
    }
    if (g.last_used === null || t - g.last_used >= GRANT.lastUsedMs) saveGrants(s, withGrant(s, { ...g, last_used: t }));
    const p = personOf(s, g.person);
    const scopes = scopesNow(s, g, a.resource, a.scopes);
    return { grant: { id: g.id, label: g.label, client_id: g.client_id }, person: { id: p.id, name: p.name, role: p.role, level: p.level }, resource: a.resource, scopes, ownerAct: scopes.includes('owner:act') };
  }
  // whether a token is one of this gateway's, live or ended (§8: never forwarded to a preview)
  function isGrantToken(tokenValue) {
    if (typeof tokenValue !== 'string') return false;
    const h = grantHash(tokenValue);
    return (store.load().grants ?? []).some((g) => g.refresh_hash === h || g.refresh_spent.includes(h) || g.access.some((a) => a.hash === h));
  }

  const metadata = () => ({
    issuer: PUB, authorization_endpoint: `${PUB}/auth/grant/authorize`, token_endpoint: `${PUB}/auth/grant/token`, revocation_endpoint: `${PUB}/auth/grant/revoke`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'], scopes_supported: [...GRANT_SCOPES],
    authorization_response_iss_parameter_supported: true, client_id_metadata_document_supported: true,
  });
  const rawPathOf = (req) => req.url.split('?')[0];
  const owns = (req) => { const p = rawPathOf(req); return GRANT_PATHS.has(p) || p.startsWith('/auth/grant/'); };
  async function handle(req, res) {
    const p = rawPathOf(req);
    const i = req.url.indexOf('?');
    const rawQuery = i < 0 ? null : req.url.slice(i + 1);
    try {
      if (p === '/.well-known/oauth-authorization-server') return req.method === 'GET' ? json(res, 200, metadata()) : send(res, 405, 'text/plain', 'GET only');
      if (p === '/auth/grant/authorize') return req.method === 'GET' ? await authorize(req, res, rawQuery) : send(res, 405, 'text/plain', 'GET only');
      if (p === '/auth/grant/consent/options') return await consentRoute(req, res, 'options');
      if (p === '/auth/grant/consent') return await consentRoute(req, res, 'decide');
      if (p === '/auth/grant/token') return await tokenRoute(req, res);
      if (p === '/auth/grant/revoke') return await revokeRoute(req, res);
      if (p === '/auth/grant/list') return listRoute(req, res);
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      if (!e?.unreadable) log(`hub-grant: ${e?.message ?? e}`);
      if (!res.headersSent) return send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'sign-in can\'t be answered just now');
      res.destroy();
    }
  }
  return { owns, handle, lookup, isGrantToken };
}
/* hub-grant end */

// a reading's or a sample's at as the hub writes it: UTC to the second, milliseconds or none, a real time
const hubAtOk = (at) => { const t = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(at) ? Date.parse(at) : NaN; return Number.isFinite(t) && new Date(t).toISOString().slice(0, 19) === at.slice(0, 19); };
const memoryParams = (search) => {
  const keys = [...search.keys()];
  const other = keys.find((k) => k !== 'since' && k !== 'after');
  if (other !== undefined) return { error: 'only since and after are parameters of /memory.json' };
  if (new Set(keys).size !== keys.length) return { error: 'give since and after once each' };
  const since = search.get('since'), after = search.get('after');
  const q = [];
  if (since !== null) {
    const m = /^(\d{1,3})([hd])$/.exec(since);
    const hours = m ? Number(m[1]) * (m[2] === 'd' ? 24 : 1) : 0;
    if (!m || hours < 1 || hours > 8 * 24) return { error: 'since should be hours or days, 1 to 3 digits then h or d, up to 8 days (24h, 8d)' };
    q.push(`since=${since}`);
  }
  if (after !== null) {
    if (!hubAtOk(after)) return { error: 'after should be a reading\'s at, YYYY-MM-DDTHH:MM:SSZ in UTC (milliseconds may follow the seconds)' };
    q.push(`after=${encodeURIComponent(after)}`);
  }
  return { path: `/memory.json${q.length ? `?${q.join('&')}` : ''}` };
};

// --- the server ---------------------------------------------------------------------------------
export function createGateway(opts = {}) {
  const PUB = publicUrl(opts.publicUrl);
  const BOX_IMAGE = boxImage(opts.env ?? env);
  const pubUrl = new URL(PUB);
  const NAME = pubUrl.hostname;
  const SECURE = pubUrl.protocol === 'https:';
  const SUFFIX = pubUrl.port ? `:${pubUrl.port}` : '';
  const projectOrigin = (name) => `${pubUrl.protocol}//${name}.${NAME}${SUFFIX}`;
  // Exactly <label>.<box>: a look-alike suffix or a second label is no name of this box.
  const labelOf = (host) => {
    const h = String(host ?? '');
    const tail = `.${NAME}${SUFFIX}`;
    if (!h.endsWith(tail)) return null;
    const l = h.slice(0, -tail.length);
    return HOST_LABEL.test(l) && !RESERVED_LABELS.includes(l) ? l : null;
  };
  // A preview's name, one label directly under the box's, on the wildcard DNS and certificate it has.
  const previewOf = (host) => {
    const m = /^([a-z0-9-]+)\.(.+)$/.exec(String(host ?? ''));
    return m && m[2] === `${NAME}${SUFFIX}` && PREVIEW_NAME.test(m[1]) ? m[1] : null;
  };
  const previewOrigin = (name) => `${pubUrl.protocol}//${name}.${NAME}${SUFFIX}`;
  // Who may hold a preview's lens: frame-ancestors is checked against every ancestor, so the hub
  // (which frames a dashboard) as well as the project host of the instance that lists the preview
  // (whose viewer frames the lens), as the list last said. The bytes are the same on every preview's
  // name, as the kit's relay serves them. A name two instances list, or none, gets the hub alone.
  const lensCsp = (name) => {
    const l = previews.get(name);
    return previewLensCsp([PUB, l && !l.ambiguous ? portHost.get(l.instance) : null].filter(Boolean).join(' '));
  };
  // Passkeys belong to the box's name. A page on an instance's subdomain may ask for one, but its
  // answer names that page's origin, and only an answer from the box's own origin is accepted.
  const RP_ID = NAME;
  const TERM = `${pubUrl.protocol}//term.${pubUrl.host}`;
  const termHost = new URL(TERM).host;
  // What the owner published, to anyone: under its project's own host. A project whose name isn't a
  // host label has no such host, so a page of it has no address.
  const publicAddress = (project, slug) => `${projectOrigin(project)}/${slug}/`;
  // Parsed once, before anything else starts: a cap that isn't a number would compare false
  // against every total and publish without limit, so a bad one stops the gateway instead.
  const maxSet = opts.publicMax ?? env.DEVTEAM_PUBLIC_MAX;
  const PUBLIC_MAX = maxSet === undefined ? 500 * 1024 * 1024 : Number(maxSet);
  if (!Number.isFinite(PUBLIC_MAX) || PUBLIC_MAX <= 0) throw new Error('DEVTEAM_PUBLIC_MAX must be a positive number of bytes');
  const EXTRA_METHODS = methodRows(opts.methodTypes);
  // How long a pending flow lives (records and sign-in states); only a test shortens it.
  const CHALLENGE = opts.challengeMs ?? CHALLENGE_MS;
  const COOKIE = 'devteam_session';
  const dir = opts.dir ?? gatewayDir();
  const ttydPort = Number(opts.ttydPort ?? env.DEVTEAM_TTYD_PORT ?? 7681);
  const stored = stateStore(dir);
  // every write is followed by a look at the open presence and canvas sockets (endPresence), in the same turn
  let afterSave = () => {};
  const store = { load: stored.load, save: (s) => { stored.save(hubGrantSave(opts, s)); afterSave(); } };
  const hubPage = gatewayHubPage(opts);
  const ttydPage = () => fs.readFileSync(opts.ttydPage ?? env.DEVTEAM_TTYD_PAGE ?? path.join(here, 'ttyd.html'));
  const log = opts.log ?? ((m) => process.stdout.write(`gateway: ${m}\n`));
  const uploadsRoot = opts.uploadsDir ?? env.DEVTEAM_UPLOADS_DIR ?? '/data/uploads';
  const uploadMax = opts.uploadMax ?? UPLOAD_MAX;
  const uploadTotal = opts.uploadTotal ?? UPLOAD_TOTAL;
  const uploadFree = opts.uploadFree ?? UPLOAD_FREE;
  const uploadKeepMs = opts.uploadKeepMs ?? UPLOAD_KEEP_MS;
  const uploadStallMs = opts.uploadStallMs ?? UPLOAD_STALL_MS;
  const bodyMs = opts.bodyMs ?? BODY_MS;

  // Unclaimed: the token named in the environment, else one made now and printed once (whoever
  // reads the platform's logs can already open a shell on the box, the root of trust anyway).
  try {
    let s = store.load();
    // A box claimed before people: its passkeys, sessions and devices become the owner's where they
    // are, so the write only adds the row and the stamp after the old keys. Once there, nothing.
    if (s.passkeys.length && !s.people) store.save(s = stamped(withOwner(s)));
    // Only an older gateway changes `passkeys` without the stamp, and none runs beside this one, so
    // the check is here alone. A sign-in under it changes counters, never ids, and trips nothing.
    else if (s.people && s.peopleStamp !== peopleStamp(s.passkeys)) {
      store.save(s = resetPeople(s).next);
      log('the owner\'s passkeys changed under an older gateway: every other person\'s session and every invite ended; they sign in again');
    }
    // made before sign-in moved under /auth (or for another name): the browser won't offer them here
    if (s.passkeys.some((x) => x.rp !== RP_ID)) log(`passkeys made before sign-in moved to ${PUB}/auth (or for another name) can't sign in here: run devteam-reclaim in a shell on the box for a claim link, and claim it again`);
    if (!s.passkeys.length) {
      const given = env.DEVTEAM_CLAIM_TOKEN;
      // a link `reclaim` printed outlives a restart, for its day; the environment's token is only the first
      if (claimLive(s)) log(`unclaimed: open the claim link printed earlier (${PUB}/auth/claim#…), or run devteam-reclaim for a new one`);
      else if (given && given.length >= 32) { store.save({ ...s, claimHash: b64u(sha256(given)), claimExpires: Date.now() + CLAIM_MS }); log(`unclaimed: open ${PUB}/auth/claim#<DEVTEAM_CLAIM_TOKEN> within a day to claim this box with a passkey`); }
      else { if (given) log('DEVTEAM_CLAIM_TOKEN is shorter than 32 characters; ignored'); log(`unclaimed: open ${claimUrl(PUB, newClaim(store))} within a day to claim this box with a passkey`); }
    }
  } catch (e) {
    // never taken for a new box, never overwritten: every request answers 503 until it is mended
    if (!e.unreadable) throw e;
    log(e.message);
  }

  const secret = crypto.randomBytes(32);
  const mac = (...parts) => crypto.createHmac('sha256', secret).update(parts.join('|')).digest().subarray(0, 16);

  const isOwner = (person) => person?.role === 'owner';
  // 'owner', 'admin' or 'member': any other role in a row reads as a member's, the least it can be
  const roleOf = (person) => (isOwner(person) ? 'owner' : person?.role === 'admin' ? 'admin' : 'member');
  // 'full' or 'view' (kit-250): only a row that says view is View; the stand-in and any other value are Full
  const levelOf = (person) => (person?.level === 'view' ? 'view' : 'full');
  // A claimed file with no owner row (one restored from before people, read while running): its
  // top-level sessions are still the owner's, until the next start's upgrade writes the row.
  const STAND_IN = { id: null, role: 'owner', level: 'full', name: 'Owner' };
  // The one rule for who a session is, for pages, sockets and artifact links alike: a live top-level
  // session is the owner's; a live peopleSessions entry is its person's, only while that row exists
  // (so nobody outlives their removal, and an entry naming no one is never taken for the owner).
  const liveSession = (s, test) => {
    const now = Date.now();
    const top = s.sessions.find((x) => x.expires > now && test(x));
    if (top) return { session: top, person: ownerRow(s) ?? STAND_IN };
    for (const x of s.peopleSessions ?? []) {
      if (!(x.expires > now) || !test(x)) continue;
      const person = (s.people ?? []).find((p) => p.id === x.person);
      if (person) return { session: x, person };
    }
    return null;
  };
  // Every devteam_session the browser sends: one set by something else can't shadow the real one.
  const sessionOf = (req) => {
    const s = store.load();
    for (const part of String(req.headers.cookie ?? '').split(';')) {
      const k = part.indexOf('=');
      if (k < 0 || part.slice(0, k).trim() !== COOKIE) continue;
      const tok = unb64u(part.slice(k + 1).trim());
      if (!tok || tok.length !== 32) continue;
      const h = b64u(sha256(tok));
      const found = liveSession(s, (x) => x.hash === h);
      if (found) return found;
    }
    return null;
  };
  // A write that waited on a body (up to five minutes) asks again, of the state as it is now: a
  // reclaim or a removal meanwhile must win, so a stolen session's request in flight lands nothing.
  const stillHeld = (s, session) => (s.passkeys.length ? liveSession(s, (x) => x.hash === session.hash) : null);
  // Adding a passkey takes a sign-in in the last five minutes, not only a session.
  const fresh = (session) => Date.now() - (session.at ?? 0) < CHALLENGE_MS;
  // One cookie for the box and every instance's subdomain. SameSite=None: a review page or an
  // artifact runs in a sandboxed frame with an opaque origin, and a browser treats its requests
  // (the kit's helpers, committed images) as cross-site, so a Lax cookie would not go with them.
  // Cross-site requests are refused below by their Origin, and by the kit's own checks.
  const cookie = (value, maxAge) => `${COOKIE}=${value}; Domain=${NAME}; Path=/; HttpOnly; Max-Age=${maxAge}${SECURE ? '; Secure; SameSite=None' : '; SameSite=Lax'}`;
  // `method`: the one it was opened with, so removing that method can end it. The owner's go in
  // top-level `sessions`, where an older gateway reads them; anyone else's in `peopleSessions`. The
  // state with it, and its cookie, so a flow's finish writes it with the rest in one save.
  const sessionFor = (s, person, methodId) => {
    const tok = crypto.randomBytes(32);
    const hash = b64u(sha256(tok));
    const at = Date.now();
    const next = isOwner(person)
      ? { ...s, sessions: [...s.sessions, { hash, method: methodId, at, expires: at + SESSION_MS }] }
      : { ...s, peopleSessions: [...(s.peopleSessions ?? []), { hash, person: person.id, method: methodId, at, expires: at + SESSION_MS }] };
    return { next, set: cookie(b64u(tok), SESSION_MS / 1000) };
  };
  // The hash of every devteam_session the request carries, live or not.
  const sessionHashes = (req) => String(req.headers.cookie ?? '').split(';').flatMap((part) => {
    const k = part.indexOf('=');
    const tok = k < 0 || part.slice(0, k).trim() !== COOKIE ? null : unb64u(part.slice(k + 1).trim());
    return tok?.length === 32 ? [b64u(sha256(tok))] : [];
  });

  const hsts = SECURE ? { 'strict-transport-security': 'max-age=31536000' } : {};
  const send = (res, code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...hsts, ...extra }); res.end(body); };
  const json = (res, code, obj, extra) => send(res, code, 'application/json', JSON.stringify(obj), extra);
  const redirect = (res, to) => { res.writeHead(302, { location: to, 'cache-control': 'no-store', ...hsts }); res.end(); };
  const PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  const page = (res, html) => send(res, 200, 'text/html; charset=utf-8', html, { 'content-security-policy': PAGE_CSP, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
  const readJson = (req, cap = 64 * 1024) => new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > cap) { req.destroy(); resolve(null); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve(null); } });
    req.on('error', () => resolve(null));
  });
  // Where to go after signing in: the box or one of its instances, never anywhere else.
  const safeNext = (n) => {
    try {
      const u = new URL(String(n ?? '/'), PUB);
      if (u.origin === PUB || u.origin === TERM || (u.protocol === pubUrl.protocol && labelOf(u.host) && u.origin === projectOrigin(labelOf(u.host)))) return u.href;
    } catch {}
    return `${PUB}/`;
  };

  // A person's own sign-in methods, without key material: the owner's are the top-level passkeys and
  // then their row's methods; anyone else's, their row's.
  const ownMethods = (s, person) => {
    const row = person.id === null ? null : (s.people ?? []).find((p) => p.id === person.id);
    const methods = (row?.methods ?? []).map((m) => ({ id: m.id, type: m.type, label: m.label, added_at: m.added_at, last_used: m.last_used ?? null }));
    return isOwner(person) ? [...s.passkeys.map((p) => ({ id: p.id, type: 'passkey', label: p.name, added_at: p.createdAt, last_used: p.usedAt ?? null })), ...methods] : methods;
  };
  // Every passkey on the box, everyone's: one credential belongs to one person.
  const allCredentialIds = (s) => [...s.passkeys.map((p) => p.id), ...(s.people ?? []).flatMap((p) => (p.methods ?? []).filter((m) => m.type === 'passkey').map((m) => m.key))];
  // A person's push devices: the owner's in top-level `pushSubs`, where an older gateway reads them;
  // anyone else's in their row. Devices aren't what `rev` counts, so neither bumps it.
  const subsOf = (s, person) => (isOwner(person) ? s.pushSubs ?? [] : (s.people ?? []).find((p) => p.id === person.id)?.pushSubs ?? []);
  const withSubs = (s, person, subs) => (isOwner(person) ? { ...s, pushSubs: subs } : { ...s, people: (s.people ?? []).map((p) => (p.id === person.id ? { ...p, pushSubs: subs } : p)) });
  // Whom news goes to: the owner's devices and every Full person's. A View person gets none (kit-801),
  // even if their row holds a device (a hand-edited state); removing a dead one still reads every list.
  const everySub = (s) => [...(s.pushSubs ?? []), ...(s.people ?? []).flatMap((p) => (levelOf(p) === 'view' ? [] : p.pushSubs ?? []))];
  // Every list, everyone's, keeping only what `keep` passes.
  const keepSubs = (s, keep) => ({ ...s, pushSubs: (s.pushSubs ?? []).filter(keep), ...(s.people ? { people: s.people.map((p) => ({ ...p, pushSubs: (p.pushSubs ?? []).filter(keep) })) } : {}) });
  // "Yours" before "last", so nobody learns anything of anyone else's. On success: whoever held it
  // may hold a session too, so every other session of yours ends, and the requester's as well when it
  // was opened with this method; your devices' notifications go (each subscribes again when its hub
  // next opens). Nobody else's sessions or devices change.
  const removeMethod = (s, person, id, session) => {
    const own = ownMethods(s, person);
    if (!own.some((m) => m.id === id)) return { status: 404, error: 'no such sign-in method of yours' };
    const owner = isOwner(person);
    const top = owner && s.passkeys.some((p) => p.id === id);
    // the owner's last top-level passkey is what keeps the box claimed, whatever else they hold
    if (owner ? top && s.passkeys.length < 2 : own.length < 2) return { status: 400, error: owner ? 'the last passkey can\'t be removed; add another first' : 'your last sign-in method can\'t be removed; add another first' };
    const keep = (x) => x.hash === session.hash && x.method !== id;
    const people = s.people?.map((p) => (p.id === person.id && p.methods.some((m) => m.id === id) ? { ...p, methods: p.methods.filter((m) => m.id !== id), rev: p.rev + 1 } : p));
    const next = owner
      ? { ...s, ...(top ? { passkeys: s.passkeys.filter((p) => p.id !== id) } : {}), sessions: s.sessions.filter(keep), ...(people ? { people } : {}) }
      : { ...s, people, peopleSessions: (s.peopleSessions ?? []).filter((x) => x.person !== person.id || keep(x)) };
    const cleared = withSubs(next, person, []);
    return { status: 200, next: top ? stamped(cleared) : cleared };
  };
  // The passkey's user names its person, so a password manager doesn't file anyone's as the owner's.
  const createOptions = (challenge, userId, person) => ({
    challenge, rp: { id: RP_ID, name: 'devteam' },
    user: isOwner(person) ? { id: userId, name: `owner@${RP_ID}`, displayName: `devteam owner (${RP_ID})` } : { id: userId, name: `${person.name}@${RP_ID}`, displayName: `${person.name} (${RP_ID})` },
    pubKeyCredParams: [-7, -8, -257].map((alg) => ({ type: 'public-key', alg })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    attestation: 'none', timeout: CHALLENGE_MS, excludeCredentials: allCredentialIds(store.load()).map((id) => ({ type: 'public-key', id })),
  });
  const checkAuthData = (ad) => {
    if (!sameBytes(Buffer.from(ad.rpIdHash), sha256(RP_ID))) throw new Error('wrong relying party');
    if (!ad.up || !ad.uv) throw new Error('the passkey did not verify you (user presence and verification are required)');
  };
  // --- sign-in methods: the table, pending flows, the flow cookie (spec kit-254) ----------------
  // The owner's passkeys stay top-level in today's shape; this is the one mapping between that and
  // a method's { key, data, label, added_at, last_used }, both ways.
  const topToMethod = (p) => ({ key: p.id, data: { userId: p.userId, jwk: p.jwk, alg: p.alg, signCount: p.signCount, rp: p.rp }, label: p.name, added_at: p.createdAt, last_used: p.usedAt ?? null });
  const methodToTop = (m) => ({ id: m.key, userId: m.data.userId, jwk: m.data.jwk, alg: m.data.alg, signCount: m.data.signCount, name: m.label, rp: m.data.rp, createdAt: m.added_at });
  // Hand the box from `from` (the owner's row) to `to` (joined, no link out, a passkey): the next
  // state, which the caller saves in one write (kit-253 spec §2). The top-level fields, all an older
  // gateway reads, become `to`'s alone; `from`'s passkeys, sessions and devices move into their row,
  // each moved session naming the new id of the passkey it named, the id of another method still in
  // their row, or none. The stamp follows.
  const transferTo = (s, from, to) => {
    const pk = (to.methods ?? []).filter((m) => m.type === 'passkey');
    const keyOf = new Map(pk.map((m) => [m.id, m.key]));
    const idOf = new Map(s.passkeys.map((p) => [p.id, newId('m-')]));
    const moved = s.passkeys.map((p) => ({ id: idOf.get(p.id), type: 'passkey', ...topToMethod(p) }));
    const theirs = (s.peopleSessions ?? []).filter((x) => x.person === to.id);
    return stamped({
      ...s,
      passkeys: pk.map((m) => ({ ...methodToTop(m), ...(m.last_used ? { usedAt: m.last_used } : {}) })),
      sessions: theirs.map(({ person, ...x }) => ({ ...x, method: keyOf.get(x.method) ?? x.method ?? null })),
      pushSubs: to.pushSubs ?? [],
      people: s.people.map((p) => {
        if (p.id === to.id) return { ...p, role: 'owner', level: 'full', methods: (p.methods ?? []).filter((m) => m.type !== 'passkey'), pushSubs: [], rev: p.rev + 1 };
        if (p.id === from.id) return { ...p, role: 'admin', level: 'full', methods: [...(p.methods ?? []), ...moved], pushSubs: (s.pushSubs ?? []).slice(-PUSH_DEVICES), rev: p.rev + 1 };
        return p;
      }),
      peopleSessions: [...(s.peopleSessions ?? []).filter((x) => x.person !== to.id), ...s.sessions.map((x) => ({ ...x, person: from.id, method: idOf.get(x.method) ?? ((from.methods ?? []).some((m) => m.id === x.method) ? x.method : null) }))],
      invites: (s.invites ?? []).filter((x) => x.person !== from.id && x.person !== to.id),
    });
  };
  // Who holds (type, key) on the box: the owner's top-level passkeys, else anyone's row.
  const holderOf = (s, type, key) => {
    const pk = type === 'passkey' ? s.passkeys.find((p) => p.id === key) : null;
    if (pk) return { person: ownerRow(s) ?? STAND_IN, method: topToMethod(pk), top: true };
    for (const person of s.people ?? []) {
      const method = (person.methods ?? []).find((m) => m.type === type && m.key === key);
      if (method) return { person, method, top: false };
    }
    return null;
  };

  // The passkey row: today's ceremonies behind the table's interface. Its state is the challenge.
  const clientDataOf = (b64) => {
    const raw = unb64u(b64);
    if (!raw) throw new Error('no clientDataJSON');
    return { raw, c: JSON.parse(raw.toString('utf8')) };
  };
  const ceremony = (b64, type, state) => {
    const { raw, c } = clientDataOf(b64);
    if (c?.type !== type) throw new Error('wrong ceremony');
    if (c.origin !== PUB || c.crossOrigin === true) throw new Error('wrong origin');
    // stateOf read the state from this same clientDataJSON; checked again so the row holds on its own
    if (c.challenge !== state) throw new Error('unknown or expired challenge');
    return raw;
  };
  // A new passkey from navigator.credentials.create(): the attestation itself is not checked
  // (attestation 'none'); what makes it trusted is who may start the flow (a claim token, a fresh
  // session, an invite). Its user id was made at start (`kept`).
  const attested = (body, state, kept) => {
    ceremony(body?.clientDataJSON, 'webauthn.create', state);
    const attBytes = unb64u(body?.attestationObject) ?? Buffer.alloc(0);
    const { value: att, end } = cborDecode(attBytes);
    if (end !== attBytes.length) throw new Error('bad attestationObject');
    if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new Error('bad attestationObject');
    const ad = parseAuthData(att.get('authData'));
    checkAuthData(ad);
    if (!ad.at) throw new Error('no credential in the response');
    const rawId = unb64u(body?.rawId);
    if (!rawId || !sameBytes(rawId, Buffer.from(ad.credentialId))) throw new Error('credential id mismatch');
    const { jwk, alg } = coseToJwk(ad.cose);
    return { key: b64u(rawId), data: { userId: kept?.userId, jwk, alg, signCount: ad.signCount, rp: RP_ID } };
  };
  const asserted = (body, state, lookup) => {
    const key = body?.rawId;
    const pk = typeof key === 'string' ? lookup(key) : null;
    if (!pk) throw new Error('unknown passkey');
    const raw = ceremony(body?.clientDataJSON, 'webauthn.get', state);
    const adBytes = unb64u(body?.authenticatorData);
    const sig = unb64u(body?.signature);
    if (!adBytes || !sig) throw new Error('bad assertion');
    if (body?.userHandle && pk.userId && body.userHandle !== pk.userId) throw new Error('the passkey is for another account');
    const ad = parseAuthData(adBytes);
    checkAuthData(ad);
    if (!verifySignature(pk, Buffer.concat([adBytes, sha256(raw)]), sig)) throw new Error('bad signature');
    // A counter that stopped going up means a cloned authenticator; synced passkeys keep it at 0.
    if ((ad.signCount || pk.signCount) && ad.signCount <= pk.signCount) throw new Error('the passkey\'s counter went backwards');
    return { key, data: { ...pk, signCount: ad.signCount } };
  };
  const PASSKEY = {
    start: ({ purpose, state, person }) => {
      if (purpose === 'sign-in') return { send: { challenge: state, rpId: RP_ID, userVerification: 'required', timeout: CHALLENGE_MS, allowCredentials: [] } };
      const userId = b64u(crypto.randomBytes(16));
      return { send: createOptions(state, userId, person), keep: { userId } };
    },
    stateOf: (body) => clientDataOf(body?.clientDataJSON).c?.challenge,
    finish: ({ purpose, state, body, lookup, kept }) => (purpose === 'sign-in' ? asserted(body, state, lookup) : attested(body, state, kept)),
    describe: ({ body, count }) => (typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 60) : `passkey ${count + 1}`),
  };
  const METHODS = new Map([['passkey', PASSKEY], ...EXTRA_METHODS]);

  // A claim, add or invite keeps a record under its state, in memory, one use (today's rule: at most
  // 100, the oldest dropped). Only someone already let in (or the claimer) can start one.
  const records = new Map();
  const putRecord = (state, rec) => {
    records.set(state, rec);
    while (records.size > 100) records.delete(records.keys().next().value);
  };
  // A sign-in keeps nothing, so no flood of anonymous starts evicts anyone's: its state carries its
  // own expiry and a MAC over the type and the browser's nonce; only a sign-in that succeeded is
  // spent, and the spent-set holds each for its lifetime.
  const signInMac = (type, head, nonceHash) => mac('sign-in', type, head.toString('hex'), b64u(nonceHash));
  const signInState = (type, nonceHash) => {
    const head = Buffer.alloc(24);
    crypto.randomFillSync(head, 0, 16);
    head.writeBigUInt64BE(BigInt(Date.now() + CHALLENGE), 16);
    return b64u(Buffer.concat([head, signInMac(type, head, nonceHash)]));
  };
  // a sign-in state is 40 bytes, a record's 32: the length says which
  const isSignIn = (state) => unb64u(state)?.length === 40;
  const signInOk = (state, type, nonceHash) => { const b = unb64u(state); return sameBytes(b.subarray(24), signInMac(type, b.subarray(0, 24), nonceHash)); };
  const signInLive = (state) => Number(unb64u(state).readBigUInt64BE(16)) > Date.now();
  const usedSignIns = new Map();
  const spendSignIn = (state) => {
    for (const [k, t] of usedSignIns) if (t < Date.now()) usedSignIns.delete(k);
    usedSignIns.set(state, Date.now() + CHALLENGE);
  };

  // The flow cookie binds a flow to the browser that started it: pairs <state>.<nonce>, the newest 4.
  // Host-only on the box's name; on HTTPS only the __Host- name is read, which no instance's page can set.
  const FLOW = SECURE ? '__Host-devteam_flow' : 'devteam_flow';
  const PAIR = /^[\w-]{16,128}\.[\w-]{43}$/;
  const flowPairs = (req) => String(req.headers.cookie ?? '').split(';').flatMap((part) => {
    const k = part.indexOf('=');
    return k < 0 || part.slice(0, k).trim() !== FLOW ? [] : part.slice(k + 1).trim().split('~').filter((x) => PAIR.test(x));
  });
  const flowCookie = (pairs) => `${FLOW}=${pairs.join('~')}; Path=/; HttpOnly;${SECURE ? ' Secure;' : ''} SameSite=Lax; Max-Age=${pairs.length ? CHALLENGE_MS / 1000 : 0}`;
  const pairState = (x) => x.slice(0, x.lastIndexOf('.'));

  const OTHER_BROWSER = 'unknown or expired challenge: this was started in another browser, or too long ago; start again';
  const START_AGAIN = 'unknown or expired challenge: start again';
  const INVITE_GONE = 'This invite has expired or was used; ask for a new one.';
  const NOT_FRESH = 'sign in again to change your sign-in methods (reload this page)';
  const CLAIM_EXPIRED = 'this claim link has expired: restart the box, or run devteam-reclaim in a shell on it, for a new one';
  const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  const no = (status, error, cookies = []) => ({ status, body: { error }, cookies });
  const said = (e) => String(e?.message ?? e);
  // A live invite for someone who isn't the owner; by its hash.
  const inviteOf = (s, hash) => {
    // compared as bytes, as the claim token's hash is
    const want = unb64u(hash);
    const inv = want ? (s.invites ?? []).find((x) => { const got = unb64u(x.hash); return got && sameBytes(got, want) && x.expires > Date.now(); }) : undefined;
    const person = inv ? (s.people ?? []).find((p) => p.id === inv.person) : null;
    return person && !isOwner(person) ? { inv, person } : null;
  };

  // A method a new link added to someone who already had one: a notice in their row, shown once at
  // their next sign-in with another method (never the added one's own, so whoever holds a leaked
  // link can't spend the warning), and always in their own method list. The newest 20 are kept.
  const NOTICES_KEPT = 20;
  const withNotice = (row, n) => {
    const all = [...(row.notices ?? []), n];
    const added = all.filter((x) => x?.kind === 'method-added');
    const drop = new Set(added.slice(0, Math.max(0, added.length - NOTICES_KEPT)));
    return all.filter((x) => !drop.has(x));
  };
  const noticeOut = ({ kind, at, type, label }) => ({ kind, at, type, label });
  const noticesOf = (s, person) => (person.id === null ? [] : ((s.people ?? []).find((p) => p.id === person.id)?.notices ?? []).filter((x) => x?.kind === 'method-added').map(noticeOut));

  // --- the owner's People routes (kit-249's route contract): a refusal is { error, code } --------
  const refuse = (res, status, code, error) => json(res, status, { error, code });
  const INVITE_MS = 24 * 3600 * 1000;
  const MAX_INVITES = 50;
  const MAX_PEOPLE = 200;
  const STALE = 'This changed since you opened it; reload';
  // C0 and C1 controls, line and paragraph separators, bidi controls (as the kit's UNSAFE_TEXT)
  const NAME_BAD = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  const liveInvites = (s) => (s.invites ?? []).filter((x) => x.expires > Date.now());
  // The link is shown once; only the hash of its token is kept, as startFlow reads it.
  const newInvite = (personId) => {
    const token = b64u(crypto.randomBytes(32));
    return { link: `${PUB}/auth/claim#${token}`, invite: { hash: b64u(sha256(token)), person: personId, expires: Date.now() + INVITE_MS } };
  };
  // The one name rule, for an invite's name and a rename: one line of 1 to 60 characters, kept
  // trimmed and in NFC, and no other row's in NFC ignoring case. `except`: the row being renamed,
  // whose own name never clashes. A name, or the refusal's { code, error }.
  const nameIssue = (s, raw, except = null) => {
    const name = typeof raw === 'string' ? raw.normalize('NFC').trim() : null;
    if (!name || [...name].length > 60 || NAME_BAD.test(name)) return { code: 'bad-name', error: 'A name is one line of 1 to 60 characters.' };
    const key = name.toLowerCase();
    if ((s.people ?? []).some((p) => p.id !== except && String(p.name).normalize('NFC').toLowerCase() === key)) return { code: 'name-taken', error: 'Someone on this box already has that name.' };
    return { name };
  };
  // Who may: the owner, signed in in the last five minutes. Asked before the body is read and again,
  // of the state as it is, after (stillHeld): a reclaim or a removal meanwhile wins.
  const ownerGuard = (res, who) => {
    if (!isOwner(who.person)) return refuse(res, 403, 'not-allowed', 'Only the box\'s owner can do this.'), false;
    if (!fresh(who.session)) return refuse(res, 403, 'fresh-sign-in', 'Sign in again to change who is on this box (reload this page).'), false;
    return true;
  };
  const peopleBody = async (req, res, session) => {
    const body = await readJson(req, 4096);
    const s = store.load();
    const held = stillHeld(s, session);
    if (!held) return json(res, 401, { error: 'your session ended; sign in again' }), null;
    if (!ownerGuard(res, held)) return null;
    if (!isObject(body)) return refuse(res, 400, 'bad-request', 'bad request'), null;
    return { s, body };
  };
  const inviteRoute = async (req, res, who) => {
    if (!ownerGuard(res, who)) return;
    const got = await peopleBody(req, res, who.session);
    if (!got) return;
    const { s, body } = got;
    if (body.level !== undefined && body.level !== 'full' && body.level !== 'view') return refuse(res, 400, 'bad-request', 'a level is full or view');
    // a file from before people gets its owner row here, stamped as start stamps it: a people list
    // with no stamp reads, at the next start, as an older gateway's change and is reset
    const base = s.people ? s : stamped(withOwner(s));
    const named = nameIssue(base, body.name);
    if (named.code) return refuse(res, 400, named.code, named.error);
    const { name } = named;
    const open = liveInvites(base);
    if (open.length >= MAX_INVITES || base.people.length >= MAX_PEOPLE) return refuse(res, 409, 'too-many', `A box holds ${MAX_PEOPLE} people and ${MAX_INVITES} open invites; remove one first.`);
    const iso = new Date().toISOString();
    const row = { id: newId('p-'), name, role: 'member', level: body.level === 'view' ? 'view' : 'full', methods: [], pushSubs: [], added_at: iso, last_seen: null, notices: [], rev: 1 };
    const { link, invite } = newInvite(row.id);
    store.save({ ...base, people: [...base.people, row], invites: [...open, invite] });
    log(`invited "${name}"`);
    return json(res, 200, { person: { id: row.id, rev: row.rev }, link, expires: invite.expires });
  };
  // A new link for someone already here: their earlier one dies (one live link per person); their
  // row, level and rev are as they were.
  const relinkRoute = async (req, res, who) => {
    if (!ownerGuard(res, who)) return;
    const got = await peopleBody(req, res, who.session);
    if (!got) return;
    const { s, body } = got;
    const row = typeof body.id === 'string' ? (s.people ?? []).find((p) => p.id === body.id) : null;
    if (!row) return refuse(res, 409, 'stale', STALE);
    if (isOwner(row)) return refuse(res, 403, 'not-allowed', 'The owner gets back in with devteam-reclaim, in a shell on the box.');
    if (body.rev !== row.rev) return refuse(res, 409, 'stale', STALE);
    const others = liveInvites(s).filter((x) => x.person !== row.id);
    if (others.length >= MAX_INVITES) return refuse(res, 409, 'too-many', `A box holds ${MAX_INVITES} open invites; remove one first.`);
    const { link, invite } = newInvite(row.id);
    store.save({ ...s, invites: [...others, invite] });
    log(`a new link for "${row.name}"`);
    return json(res, 200, { link, expires: invite.expires });
  };

  // --- People: the list, and the changes kit-249 owns (rename, revoke, remove) ---------------------
  // Who sees People: the owner (the stand-in included) and admins. Admins rename, remove and raise
  // joined members and admins, and leave (kit-253, a-20261123-051441425-supervisor).
  const seesPeople = (person) => roleOf(person) !== 'member';
  const FRESH_AGAIN = "Confirm it's you: sign in again, then make the change again";
  const joined = (s, row) => ownMethods(s, row).length > 0;
  // Any invite naming the row, expired or not, is a link out until it is revoked (kit-253 R3).
  const linkOut = (s, id) => (s.invites ?? []).some((x) => x.person === id);
  const hasPasskey = (s, row) => ownMethods(s, row).some((m) => m.type === 'passkey');
  const isAdmin = (person) => roleOf(person) === 'admin';
  // A move to Full is offered only to a View member (an admin is always Full); kit-250 adds View.
  const movable = (row) => roleOf(row) === 'member';
  // The newest invite naming the row: a first invite for someone who never joined, else a new link.
  const linkOf = (s, row) => {
    const mine = (s.invites ?? []).filter((x) => x.person === row.id);
    if (!mine.length) return null;
    const newest = mine.reduce((a, b) => (b.expires > a.expires ? b : a));
    return { kind: joined(s, row) ? 'new-link' : 'invite', expires: newest.expires, expired: newest.expires <= Date.now() };
  };
  // What this viewer may post for this row, in menu order; the routes refuse the rest. One link per
  // person: with one out (expired too, until it is revoked: kit-253 R3), Revoke comes first and no
  // second link is offered (relink still takes one, replacing it). Someone who never joined and whose link is gone (swept as expired by an
  // invite or relink's save) can only be removed.
  // Make admin and Make owner only where they land: joined, no link out, and for Make owner a passkey,
  // never from the stand-in (it restarts first). The list never offers what mayPeople refuses.
  const peopleActions = (s, viewer, row) => {
    const offered = (() => {
      if (isOwner(viewer)) {
        if (isOwner(row)) return ['rename'];
        const link = linkOf(s, row);
        if (!joined(s, row)) return link ? ['revoke'] : ['remove'];
        const lv = movable(row) ? ['level'] : [];
        if (link) return ['revoke', 'rename', ...lv, 'remove'];
        return ['rename', ...lv, 'role', ...(hasPasskey(s, row) && viewer.id !== null ? ['transfer'] : []), 'relink', 'remove'];
      }
      if (!isAdmin(viewer) || isOwner(row) || !joined(s, row)) return [];
      return ['rename', ...(movable(row) ? ['level'] : []), 'remove'];
    })();
    return offered.filter((a) => !mayPeople(viewer, row, a, s));
  };
  const peopleList = (s, viewer) => {
    const rows = s.people ?? [];
    const order = [...rows.filter((r) => isOwner(r)), ...rows.filter((r) => !isOwner(r))];
    return {
      viewer: { id: viewer.id, role: roleOf(viewer), invite: isOwner(viewer) },
      people: order.map((r) => ({
        id: r.id, name: r.name, role: roleOf(r), level: r.level, you: viewer.id !== null && r.id === viewer.id,
        methods: ownMethods(s, r).length, added_at: r.added_at, last_seen: r.last_seen ?? null, rev: r.rev,
        link: linkOf(s, r), actions: peopleActions(s, viewer, r),
      })),
    };
  };
  // Step 9: why this viewer may not do this to this row (403 not-allowed, its sentence), or null. The
  // rules peopleActions draws from (kit-253 spec §1). `self`: the row is the viewer's own.
  const mayPeople = (viewer, row, action, s) => {
    const no = (error) => ({ status: 403, code: 'not-allowed', error });
    const self = viewer.id !== null && row.id === viewer.id;
    if (isOwner(viewer)) {
      if (action === 'remove' && isOwner(row)) return no('Nobody can remove the box\'s owner.');
      if (action === 'revoke' && isOwner(row)) return no('The box\'s owner has no link to revoke.');
      if (action === 'level' && roleOf(row) !== 'member') return no(isAdmin(row) ? 'An admin is always Full; take Admin away first' : 'The box\'s owner is always Full');
      if (action === 'level' && !joined(s, row)) return no('They haven\'t joined yet: their level is their invite\'s');
      if (action === 'role' && (self || isOwner(row))) return no('The owner stops being the owner only by handing the box over');
      if (action === 'transfer' && (self || isOwner(row))) return no('You already own this box');
      return null;
    }
    if (!isAdmin(viewer)) return no('Only the owner and admins can change People.');
    if (isOwner(row)) return no('Nobody but the owner changes the owner\'s row');
    if (action === 'role') return no('Only the owner makes admins');
    if (action === 'transfer') return no('Only the owner hands the box over');
    if (action !== 'rename' && action !== 'remove' && action !== 'level') return no('Only the owner sends or revokes links');
    if (action === 'level' && isAdmin(row)) return no(self ? 'An admin is always Full' : 'An admin is always Full; take Admin away first');
    // R1: an invite not used yet is the owner's to change
    if (!self && !joined(s, row)) return no('They haven\'t joined yet: only the owner changes an invite');
    return null;
  };
  // The guards, in the spec's order: role and fresh (before the body), the body, still held and still
  // fresh (on the state as it is: no I/O between this load and the route's save, only the one
  // microtask the route's await of this guard takes; the store is synchronous), the row, its rev, then may.
  const peopleGuard = async (req, res, who, action) => {
    if (!seesPeople(who.person)) return refuse(res, 403, 'not-allowed', 'Only the owner and admins can change People.'), null;
    if (!fresh(who.session)) return refuse(res, 403, 'fresh-sign-in', FRESH_AGAIN), null;
    const body = await readJson(req, 4096);
    if (!isObject(body)) return refuse(res, 400, 'bad-request', 'bad request'), null;
    const s = store.load();
    const held = stillHeld(s, who.session);
    if (!held || !seesPeople(held.person)) return json(res, 401, { error: 'your session ended; sign in again' }), null;
    if (!fresh(held.session)) return refuse(res, 403, 'fresh-sign-in', FRESH_AGAIN), null;
    const row = typeof body.id === 'string' ? (s.people ?? []).find((x) => x.id === body.id) : null;
    if (!row || body.rev !== row.rev) return refuse(res, 409, 'stale', STALE), null;
    const no = mayPeople(held.person, row, action, s);
    if (no) return refuse(res, no.status, no.code, no.error), null;
    return { s, person: held.person, row, body };
  };
  const renameRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'rename');
    if (!g) return;
    const { s, row, body } = g;
    const named = nameIssue(s, body.name, row.id);
    if (named.code) return refuse(res, 400, named.code, named.error);
    const rev = row.rev + 1;
    store.save({ ...s, people: s.people.map((x) => (x.id === row.id ? { ...x, name: named.name, rev } : x)) });
    log('a person on this box was renamed');
    return json(res, 200, { ok: true, rev });
  };
  // Every link naming the person goes; someone who never joined goes with theirs.
  const revokeRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'revoke');
    if (!g) return;
    const { s, row } = g;
    if (!(s.invites ?? []).some((x) => x.person === row.id)) return refuse(res, 409, 'stale', STALE);
    const stays = joined(s, row);
    store.save({ ...s, invites: s.invites.filter((x) => x.person !== row.id), ...(stays ? {} : { people: s.people.filter((x) => x.id !== row.id) }) });
    log(stays ? 'a new link was revoked' : 'an invite was revoked, with its person who never joined');
    return json(res, 200, { ok: true });
  };
  // One write ends everything the row held (its methods and devices go with it), every session and
  // invite naming them; then the terminal and preview sockets they hold close. The owner's row is
  // never removed (mayPeople). Removing your own row is Leave: the answer clears your cookie too.
  const removeRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'remove');
    if (!g) return;
    const { s, person, row } = g;
    store.save({ ...s, people: s.people.filter((x) => x.id !== row.id), peopleSessions: (s.peopleSessions ?? []).filter((x) => x.person !== row.id), invites: (s.invites ?? []).filter((x) => x.person !== row.id) });
    dropPerson(row.id);
    const left = person.id !== null && person.id === row.id;
    log(left ? 'a person left the box: their sessions, invites and open sockets ended' : 'a person was removed: their sessions, invites and open sockets ended');
    return json(res, 200, { ok: true }, left ? { 'set-cookie': cookie('', 0) } : undefined);
  };
  // A move between Full and View (kit-250). Already there: its rev, nothing written (R4). A move to
  // View drops their push subscriptions in the same write, then closes their terminal and preview
  // sockets; their sessions go on, at View from their next request.
  const levelRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'level');
    if (!g) return;
    const { s, row, body } = g;
    if (body.level !== 'full' && body.level !== 'view') return refuse(res, 400, 'bad-request', 'a level is full or view');
    if (levelOf(row) === body.level) return json(res, 200, { ok: true, rev: row.rev });
    const rev = row.rev + 1;
    const next = body.level === 'view' ? { level: 'view', pushSubs: [], rev } : { level: 'full', rev };
    store.save({ ...s, people: s.people.map((x) => (x.id === row.id ? { ...x, ...next } : x)) });
    if (body.level === 'view') dropPerson(row.id);
    log(body.level === 'view' ? 'a person was made view only: their terminal and preview sockets closed' : 'a person was made full');
    return json(res, 200, { ok: true, rev });
  };
  // Make admin (joined, no link out; a View member becomes Full too) or Take Admin away (they stay
  // Full). Their sessions go on; their next People request is judged by the new role.
  const roleRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'role');
    if (!g) return;
    const { s, row, body } = g;
    if (body.role !== 'admin' && body.role !== 'member') return refuse(res, 400, 'bad-request', 'a role is admin or member');
    if (body.role === 'admin') {
      if (!joined(s, row)) return refuse(res, 409, 'not-joined', 'They haven\'t joined yet');
      if (linkOut(s, row.id)) return refuse(res, 409, 'link-outstanding', 'Revoke their link first');
    }
    if (roleOf(row) === body.role) return json(res, 200, { ok: true, rev: row.rev });
    const rev = row.rev + 1;
    const next = body.role === 'admin' ? { role: 'admin', level: 'full', rev } : { role: 'member', rev };
    store.save({ ...s, people: s.people.map((x) => (x.id === row.id ? { ...x, ...next } : x)) });
    log(body.role === 'admin' ? 'a person was made admin' : 'a person is no longer an admin');
    return json(res, 200, { ok: true, rev });
  };
  // Make owner: the owner (never the stand-in: its row is written at the next start) hands the box to
  // a joined person with no link out who holds a passkey, and stays on as a Full admin. One write.
  const transferRoute = async (req, res, who) => {
    const g = await peopleGuard(req, res, who, 'transfer');
    if (!g) return;
    const { s, person, row } = g;
    if (person.id === null) return refuse(res, 409, 'restart-first', 'Restart the box first, then try again');
    if (!joined(s, row)) return refuse(res, 409, 'not-joined', 'They haven\'t joined yet');
    if (linkOut(s, row.id)) return refuse(res, 409, 'link-outstanding', 'Revoke their link first');
    if (!hasPasskey(s, row)) return refuse(res, 409, 'no-passkey', 'They need a passkey first: the box\'s owner always has one');
    store.save(hubGrantCarry(s.peopleStamp, transferTo(s, person, row)));
    log('the box was handed to another person; the old owner is an admin');
    return json(res, 200, { ok: true });
  };
  const PEOPLE_POSTS = { rename: renameRoute, revoke: revokeRoute, remove: removeRoute, level: levelRoute, role: roleRoute, transfer: transferRoute };

  // Start, guards in the spec's order. `who`: the request's session (sessionOf), for an add.
  const startFlow = async (req, type, purpose, body, who) => {
    const row = METHODS.get(type);
    if (!isObject(body)) return no(400, 'bad request');
    if (!PURPOSES.includes(purpose)) return no(400, 'unknown purpose');
    const s = store.load();
    let person = null;
    let restsOn = {};
    if (purpose === 'claim') {
      if (type !== 'passkey') return no(400, 'a box is claimed with a passkey');
      if (s.passkeys.length) return no(409, 'this box is already claimed');
      if (s.claimHash && !claimLive(s)) return no(403, CLAIM_EXPIRED);
      const want = unb64u(s.claimHash ?? '');
      if (!want || !sameBytes(sha256(typeof body.token === 'string' ? body.token : ''), want)) return no(403, 'that is not this box\'s claim token');
      person = ownerRow(s) ?? STAND_IN;
      restsOn = { claimHash: s.claimHash };
    } else if (purpose === 'sign-in') {
      if (!s.passkeys.length) return no(409, 'this box is not claimed yet');
    } else if (purpose === 'add') {
      if (!who) return no(401, 'sign in first');
      if (!fresh(who.session)) return no(403, NOT_FRESH);
      person = who.person;
      restsOn = { session: who.session.hash, person: person.id, role: person.role };
    } else {
      if (!s.passkeys.length) return no(409, 'this box is not claimed yet');
      const found = typeof body.token === 'string' ? inviteOf(s, b64u(sha256(body.token))) : null;
      if (!found) return no(403, INVITE_GONE);
      person = found.person;
      restsOn = { invite: found.inv.hash };
    }
    const nonce = crypto.randomBytes(32);
    const nonceHash = sha256(nonce);
    const state = purpose === 'sign-in' ? signInState(type, nonceHash) : b64u(crypto.randomBytes(32));
    let out;
    try { out = await row.start({ purpose, state, person, body }); } catch (e) { return no(400, said(e)); }
    // sign-in stores nothing, so a row that would keep something can't start one
    if (purpose === 'sign-in' && out?.keep !== undefined) return no(500, 'this sign-in method can\'t start a sign-in');
    if (purpose !== 'sign-in') putRecord(state, { type, purpose, expires: Date.now() + CHALLENGE, nonceHash, keep: out?.keep, ...restsOn });
    return { status: 200, body: { ...(isObject(out?.send) ? out.send : {}), state }, cookies: [flowCookie([...flowPairs(req), `${state}.${b64u(nonce)}`].slice(-4))] };
  };

  // Finish, guards in the spec's order. `purpose`: the body's (POST), or null (GET: the flow's own).
  // Everything before the type's finish is in memory; after it, one load, the re-checks and the
  // write, with no await between, so a reclaim, revoke or removal meanwhile wins.
  const finishFlow = async (req, type, purpose, input, method) => {
    const row = METHODS.get(type);
    if (!isObject(input)) return no(400, 'bad request');
    if (method === 'POST' && !PURPOSES.includes(purpose)) return no(400, 'unknown purpose');
    let state;
    try { state = row.stateOf ? row.stateOf(input) : input.state; } catch (e) { return no(400, said(e)); }
    if (typeof state !== 'string' || !/^[\w-]{16,128}$/.test(state)) return no(400, 'no sign-in state');
    // 3. this browser: before anything is spent, so a state someone learns burns nobody's flow
    const pairs = flowPairs(req);
    const nonces = pairs.filter((x) => pairState(x) === state).map((x) => sha256(unb64u(x.slice(x.lastIndexOf('.') + 1))));
    const signIn = isSignIn(state);
    const rec = signIn ? null : records.get(state) ?? null;
    const mine = signIn ? nonces.some((h) => signInOk(state, type, h)) : nonces.length > 0 && (!rec || nonces.some((h) => sameBytes(h, rec.nonceHash)));
    if (!mine) return no(403, OTHER_BROWSER);
    // 4. the flow: a record is spent here, once, whatever follows; a sign-in only when it succeeds
    const dropped = [flowCookie(pairs.filter((x) => pairState(x) !== state).slice(-4))];
    const after = rec ? dropped : [];
    if (rec) records.delete(state);
    const p = signIn ? 'sign-in' : rec?.purpose;
    if (signIn ? usedSignIns.has(state) || !signInLive(state) : !rec || !(rec.expires > Date.now()) || rec.type !== type) return no(403, START_AGAIN, after);
    if (method === 'POST' && purpose !== p) return no(403, START_AGAIN, after);
    // 5. an add finishes in the session that started it (by hash, before asking if it's live)
    if (p === 'add' && !sessionHashes(req).includes(rec.session)) return no(403, 'this challenge was issued to another session: finish it where you started it', after);
    // 6. the type's own finish
    const lookup = (key) => holderOf(store.load(), type, key)?.method.data ?? null;
    let out;
    try { out = await row.finish({ purpose: p, state, body: input, lookup, kept: rec?.keep }); } catch (e) { return no(400, said(e), after); }
    const key = out?.key;
    if (typeof key !== 'string' || !key || key.length > 512) return no(400, 'bad sign-in method', after);
    let data;
    try { data = JSON.parse(JSON.stringify(out.data ?? null)); } catch { return no(400, 'bad sign-in method', after); }
    // 7. what start rested on, against the state as it is now
    const s = store.load();
    const now = Date.now();
    const iso = new Date(now).toISOString();
    let person = null;
    if (p === 'claim') {
      if (s.passkeys.length) return no(409, 'this box is already claimed', after);
      if (!claimLive(s) || s.claimHash !== rec.claimHash) return no(403, CLAIM_EXPIRED, after);
    } else if (p === 'sign-in') {
      if (!s.passkeys.length) return no(409, 'this box is not claimed yet');
    } else if (p === 'add') {
      const held = stillHeld(s, { hash: rec.session });
      if (!held) return no(401, 'your session ended; sign in again', after);
      if (!fresh(held.session)) return no(403, NOT_FRESH, after);
      // a top-level session is whoever owns the box now, so the person is checked by id as well; an
      // add the stand-in owner started (no row yet) stays the owner's once the row is written
      if ((rec.person != null && held.person.id !== rec.person) || held.person.role !== rec.role) return no(409, 'your account changed since; start again', after);
      person = held.person;
    } else {
      const found = inviteOf(s, rec.invite);
      if (!found) return no(403, INVITE_GONE, after);
      person = found.person;
    }
    // 8. one write
    const holder = holderOf(s, type, key);
    if (p === 'sign-in') {
      // another finish of this state may have landed while this one's finish was awaited
      if (usedSignIns.has(state)) return no(403, START_AGAIN);
      if (!holder) return no(403, 'no one on this box signs in with that');
      const usedId = holder.top ? key : holder.method.id;
      const shown = ((s.people ?? []).find((x) => x.id === holder.person.id)?.notices ?? []).filter((n) => n?.kind === 'method-added' && !n.shown_at && n.method !== usedId);
      const people = s.people?.map((x) => (x.id !== holder.person.id ? x : { ...x, last_seen: iso, methods: holder.top ? x.methods : x.methods.map((m) => (m.id === holder.method.id ? { ...m, data, last_used: iso } : m)), ...(shown.length ? { notices: x.notices.map((n) => (shown.includes(n) ? { ...n, shown_at: iso } : n)) } : {}) }));
      // a top-level passkey takes back only its counter and last use, as today
      const used = { ...s, ...(holder.top ? { passkeys: s.passkeys.map((x) => (x.id === key ? { ...x, signCount: data?.signCount, usedAt: iso } : x)) } : {}), ...(people ? { people } : {}) };
      const { next, set } = sessionFor(used, holder.person, usedId);
      store.save(next);
      spendSignIn(state);
      return { status: 200, body: { ok: true, ...(shown.length ? { notices: shown.map(noticeOut) } : {}) }, cookies: [set, ...dropped] };
    }
    if (holder) return no(400, type === 'passkey' ? 'that passkey is already registered' : 'that sign-in method is already registered', after);
    const owner = p === 'claim' || isOwner(person);
    const base = owner ? withOwner(s, now) : s;
    const ownRow = owner ? ownerRow(base) : null;
    const count = ownMethods(base, owner ? ownRow ?? STAND_IN : person).filter((m) => m.type === type).length;
    // one line: a label is logged, and an invitee chooses it
    const label = String(row.describe({ key, data, body: input, count }) ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 60);
    const m = { id: newId('m-'), type, key, label, added_at: iso, last_used: p === 'invite' ? iso : null, data };
    // only the owner's passkey lands top-level, in today's shape
    const top = owner && type === 'passkey' ? methodToTop(m) : null;
    const rowId = owner ? ownRow?.id : person.id;
    const addTo = (st) => (top ? st : { ...st, people: st.people.map((x) => (x.id !== rowId ? x : { ...x, methods: [...x.methods, m], rev: x.rev + 1, ...(p === 'invite' ? { last_seen: iso } : {}) })) });
    if (p === 'claim') {
      const claimed = stamped(withOwner({ ...s, passkeys: [top], claimHash: null, claimExpires: null, sessions: [], peopleSessions: [] }, now));
      const { next, set } = sessionFor(claimed, ownerRow(claimed) ?? STAND_IN, top.id);
      store.save(next);
      log(`claimed with passkey "${top.name}"`);
      return { status: 200, body: { ok: true }, cookies: [set, ...dropped] };
    }
    if (p === 'add') {
      store.save(top ? stamped({ ...s, passkeys: [...s.passkeys, top] }) : addTo(base));
      log(type === 'passkey' ? `passkey "${label}" added` : `a ${type} sign-in method "${label}" added`);
      return { status: 200, body: { ok: true }, cookies: dropped };
    }
    // an invite: the method to its person, the invite gone in the same write, and a session
    const had = (person.methods ?? []).length > 0;
    const added = addTo(s);
    const noted = had ? { ...added, people: added.people.map((x) => (x.id !== person.id ? x : { ...x, notices: withNotice(x, { kind: 'method-added', at: iso, type, label, method: m.id, shown_at: null }) })) } : added;
    const { next, set } = sessionFor({ ...noted, invites: (s.invites ?? []).filter((x) => x.hash !== rec.invite) }, person, m.id);
    store.save(next);
    log(`an invite added a ${type} sign-in method "${label}"`);
    return { status: 200, body: { ok: true }, cookies: [set, ...dropped] };
  };
  // A flow's answer: JSON, the session cookie (if any) first and the flow cookie second.
  const flowAnswer = (res, out) => json(res, out.status, out.body, out.cookies.length ? { 'set-cookie': out.cookies } : undefined);
  // Today's routes never refused a body that wasn't an object; they read it as empty.
  const asBody = (b) => (isObject(b) ? b : {});

  // --- requests that look local to the kit, and its headers mapped back to the public names ---
  const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'referer', 'forwarded', 'x-real-ip', 'true-client-ip', 'cf-connecting-ip']);
  // Who a request is and what it may see are the gateway's to say (kit-252): the browser's copies of
  // x-devteam-person and x-devteam-level never pass, on any route; nor x-devteam-grant (hub-grant@1
  // §8, §11). Authorization passes only to a preview or the terminal (keepAuth): from the box's host
  // or a project's, no token reaches anything behind the gateway (§8).
  const upstreamHeaders = (req, port, publicOrigin, { loopbackHost = '127.0.0.1', keepAuth = false } = {}) => {
    const h = {};
    // a name with a space before its colon is no header of ours, and older Nodes let one in
    for (const [k, v] of Object.entries(req.headers)) if (k === k.trim() && !HOP.has(k) && !k.startsWith('x-forwarded-') && !k.startsWith('fly-') && !k.startsWith('rndr-') && !k.startsWith('render-') && k !== 'x-devteam-person' && k !== 'x-devteam-level' && k !== 'x-devteam-grant' && !k.startsWith('x-devteam-gateway-') && (keepAuth || k !== 'authorization')) h[k] = v;
    h.host = `${loopbackHost}:${port}`;
    if (req.headers.origin === publicOrigin) h.origin = `http://${loopbackHost}:${port}`;
    const rest = String(req.headers.cookie ?? '').split(';').map((p) => p.trim()).filter((p) => p && p.split('=')[0] !== COOKIE).join('; ');
    if (rest) h.cookie = rest; else delete h.cookie;
    return h;
  };
  // The person a session is, as x-devteam-person (presence@1 §4) for a dashboard or the hub to put on
  // the owner's lines it writes for them (kit-252): null for the owner's stand-in (a state from before
  // people: no person, the owner as ever), false for a row whose id or name the header can't carry
  // (only a hand-edited state makes one), never a throw. A lone surrogate is U+FFFD (encodeURIComponent
  // throws on one), and the name is cut, by whole characters, to 80 bytes of JSON without its quotes.
  // Attribution, not authority: it is not signed, and the kit gives it no say in who may do what.
  const PERSON_ID = /^[A-Za-z0-9._:@/-]{1,64}$/;
  const personHeader = (person) => {
    if (!person || person.id === null) return null;
    if (typeof person.id !== 'string' || !PERSON_ID.test(person.id) || typeof person.name !== 'string') return false;
    const whole = person.name.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
    let name = '';
    let n = 0;
    for (const ch of whole) { const b = Buffer.byteLength(JSON.stringify(ch)) - 2; if (n + b > 80) break; name += ch; n += b; }
    return name ? `${person.id};name=${encodeURIComponent(name)}` : false;
  };
  const LOOP = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)/g;
  // A block port to its project's host, as the list last said; a port no one name holds stays as sent.
  const mapLoop = (s) => s.replace(LOOP, (all, p) => (Number(p) === HUB_PORT ? PUB : BLOCK.includes(Number(p)) ? portHost.get(Number(p)) ?? all : all));
  // A preview's own headers: only this link's port, http and ws forms, to its own origin.
  const PREVIEW_LOOP = /\b(http|ws):\/\/(?:127\.0\.0\.1|localhost):(\d+)/g;
  const mapPreview = (s, port, own) => s.replace(PREVIEW_LOOP, (all, scheme, p) => (Number(p) !== port ? all : scheme === 'ws' ? own.replace(/^http/, 'ws') : own));
  // lensOf: for a preview's page framed from its own origin, which is how its lens holds it (spec §7),
  // the instance that lists the preview. For that load alone the app's own framing headers give way,
  // to the lens, the hub and that one instance's dashboard: no other instance's page may hold the app.
  const downstreamHeaders = (h, cap, own, previewPort = null, lensOf = null) => {
    const out = {};
    for (const [k, v] of Object.entries(h)) {
      // x-devteam-public is the gateway's to say (what the box serves); an upstream's copy never passes
      if (['connection', 'keep-alive', 'transfer-encoding', 'strict-transport-security', 'clear-site-data', 'x-devteam-public', 'x-devteam-previews'].includes(k)) continue;
      // nothing behind the gateway sets a cookie for the box's names (the kit sets none at all)
      if (k === 'set-cookie') { const keep = [].concat(v).filter((c) => !/;\s*domain\s*=/i.test(c) && !new RegExp(`^\\s*${COOKIE}\\s*=`).test(c)); if (keep.length) out[k] = keep; continue; }
      out[k] = k !== 'content-security-policy' && k !== 'location' ? v : previewPort ? mapPreview(String(v), previewPort, own) : mapLoop(String(v));
    }
    // an artifact under its capability: its policy stays under it too
    if (cap && out['content-security-policy']) out['content-security-policy'] = out['content-security-policy'].split(`${own}/artifact/`).join(`${own}${cap}/artifact/`);
    // a port off the block is no instance's: then nothing gives way
    if (previewPort && BLOCK.includes(lensOf)) {
      const ancestors = ["'self'", PUB, portHost.get(lensOf)].filter(Boolean).join(' ');
      delete out['x-frame-options'];
      const csp = out['content-security-policy'] ? String(out['content-security-policy']) : '';
      if (csp.search(FRAME_ANCESTORS) >= 0) out['content-security-policy'] = replaceFrameAncestors(csp, ancestors);
      // The app said nothing of frames by policy: by X-Frame-Options alone, or not at all (a dev
      // server's default). Either way a policy of its own keeps every other instance's page out.
      else out['content-security-policy'] = `${csp ? `${csp}, ` : ''}frame-ancestors ${ancestors}`;
    }
    return { ...out, ...hsts };
  };
  // viewer: null, or for the viewer's page whether the wrapper's grant holds (viewerAncestors)
  // person: the session's x-devteam-person (personHeader), on a dashboard's request alone
  // level: the session's, sent beside the person (kit-250), never the browser's
  // grant: what a grant's request carries (bearerGate): the mark (hub-grant@1 §11)
  const proxy = (req, res, { port, path: p, publicOrigin, cap, extra = null, viewer = null, person = null, level = 'full', grant = null }) => {
    const up = http.request({ host: '127.0.0.1', port, method: req.method, path: p, headers: { ...upstreamHeaders(req, port, publicOrigin), ...(person ? { 'x-devteam-person': person, 'x-devteam-level': level } : {}), ...(grant ? grant.headers(port) : {}) } }, (ur) => {
      // Never kept: a page an agent served once on this name must not come back from the browser's
      // cache after a real dashboard has taken its port.
      const head = downstreamHeaders(ur.headers, cap, publicOrigin);
      if (viewer !== null && head['content-security-policy']) head['content-security-policy'] = viewerAncestors(String(head['content-security-policy']), viewer.granted);
      res.writeHead(ur.statusCode, { ...head, 'cache-control': 'no-store', ...(extra ?? {}) });
      // an upstream cut off mid-body cuts the browser's response too, rather than leaving it open
      pipeQuiet(ur, res);
    });
    // and a browser that goes away stops the kit's work for it
    res.on('close', () => { if (!res.writableFinished) up.destroy(); });
    up.on('error', () => {
      if (res.headersSent) return res.destroy();
      send(res, 502, 'text/plain; charset=utf-8', `Nothing answers on instance ${port}.`);
    });
    pipeQuiet(req, up);
  };
  // The owner's answer to what an instance's supervisor's terminal asks (paneSignature), and the
  // owner's Save on its Settings page (ownerSettingSignature): the two dashboard requests the gateway
  // signs, after the session check, since on a box every agent can send that dashboard any header.
  // The body is read whole (it is small) so its hash is what is signed; whatever signature headers
  // the browser sent are replaced.
  const SIGNED_POSTS = { '/api/pane-answer': paneSignature, '/api/owner-setting': ownerSettingSignature };
  // The owner's own turns (IT-1; IT-2: a reopen's words too): signed for the box's owner alone; anyone else's go on unsigned (with
  // whatever signature headers they sent dropped, as upstreamHeaders drops them on every request), and
  // the kit keeps such a turn as unsigned: it never settles an owner's-word question.
  // IT-2's route (route:thread-say and so on) is bound into the bytes only for a dashboard that checks it
  // (turnRouteBound, from the hub's list as last read: at most PUSH_POLL_MS old on a box); for an older
  // kit's dashboard they are the v1 bytes, which it checks.
  const OWNER_TURN_POSTS = new Set(['/api/thread-say', '/api/thread-new', '/api/thread-reopen']);
  const signedPost = (req, res, port, publicOrigin, route, signer, person = null, level = 'full', { cap = 20000, cut = Infinity, leave = false, over = (extra) => send(res, 400, 'application/json', JSON.stringify({ error: 'missing or invalid fields' }), extra) } = {}) => {
    const chunks = [];
    let size = 0;
    let answered = false;
    req.on('data', (c) => {
      if (answered) return;
      size += c.length;
      if (size <= cap) chunks.push(c); else chunks.length = 0;
      if (size > cut) { answered = true; over({ connection: 'close' }); }
    });
    req.on('error', () => res.destroy());
    req.on('end', () => {
      if (answered) return;
      if (size > cap) return over();
      const data = Buffer.concat(chunks);
      const up = http.request({ host: '127.0.0.1', port, method: 'POST', path: route, headers: { ...upstreamHeaders(req, port, publicOrigin), ...(person ? { 'x-devteam-person': person, 'x-devteam-level': level } : {}), 'content-length': data.length, ...signer(threadKey(store).privateKey, port, data) } }, (ur) => {
        res.writeHead(ur.statusCode, { ...downstreamHeaders(ur.headers, undefined, publicOrigin), 'cache-control': 'no-store' });
        pipeQuiet(ur, res);
      });
      // a terminal post: a browser that goes away stops the kit's work for it, as proxy does
      if (leave) res.on('close', () => { if (!res.writableFinished) up.destroy(); });
      up.on('error', () => { if (res.headersSent) return res.destroy(); send(res, 502, 'text/plain; charset=utf-8', `Nothing answers on instance ${port}.`); });
      up.end(data);
    });
  };
  // The terminal's two posts (terminal@1 §3): keys, for the supervisor or the shell, and the shell's
  // open, each signed under its own domain with the path's own which. Matched on the path as the
  // dashboard routes it (url.pathname: dot segments resolved, %2e among them, nothing else decoded), so what is signed is
  // what it routes; any other POST under /api/term/ goes on unsigned and the dashboard refuses it,
  // and its reads (token, screen, history) go on unsigned as any GET does.
  // Their bodies are capped at 100 KB, as the dashboard caps them: over it is a 413, with nothing
  // forwarded, and a body more than four times over is cut off once the 413 is sent. A View session
  // never gets here: viewRefusal's rule 0 answers it first.
  const TERM_CAP = 102400;
  const termPost = (p) => {
    const m = /^\/api\/term\/(supervisor|shell|session:t-\d{8}-\d{9}-[a-z0-9]+(?:-[a-z0-9]+)*)\/keys$/.exec(p); // IT-2, terminal@1.1: and a thread's session:<t>
    if (m) return (key, port, body) => termSignature(key, 'devteam-term-keys-v1', port, m[1], body);
    return p === '/api/term/shell/open' ? (key, port, body) => termSignature(key, 'devteam-term-open-v1', port, 'shell', body) : null;
  };
  const termCap = (res) => ({ cap: TERM_CAP, cut: 4 * TERM_CAP, leave: true, over: (extra) => send(res, 413, 'application/json', JSON.stringify({ error: 'that is too large to send' }), extra) });
  // Where a preview's server is listening: a dev server bound to localhost may sit on either family.
  const previewHost = (port) => new Promise((resolve) => {
    const next = (hosts) => {
      if (!hosts.length) return resolve(null);
      const c = net.connect({ port, host: hosts[0], timeout: 300 });
      c.once('connect', () => { c.destroy(); resolve(hosts[0]); });
      c.once('timeout', () => { c.destroy(); next(hosts.slice(1)); });
      c.once('error', () => next(hosts.slice(1)));
    };
    next(['127.0.0.1', '::1']);
  });
  // Never HTML to a fetch or an asset: a dev client must see a failure, not a page it takes for its own.
  const previewUnavailable = (req, res, html) => (navigating(req)
    ? send(res, 503, 'text/html; charset=utf-8', html(), { 'content-security-policy': PAGE_CSP, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' })
    : send(res, 503, 'text/plain; charset=utf-8', 'this preview is not available right now', { 'retry-after': '5' }));
  // The server is tried on 127.0.0.1, then ::1 when that's refused. The body starts only once a
  // connection is up, so a refused attempt has taken none of it and the retry sends all of it.
  // Only a link the map holds unambiguously gets here (servePreview), with the one instance listing it.
  const proxyPreview = (req, res, name, link, own) => {
    let current = null;
    res.on('close', () => { if (!res.writableFinished) current?.destroy(); });
    const attempt = (hosts) => {
      let connected = false;
      // agent: false, a fresh connection each time: a kept-alive one to a server since stopped would read as a 502, not as down
      const up = http.request({ host: hosts[0], agent: false, port: link.port, method: req.method, path: req.url, headers: upstreamHeaders(req, link.port, own, { loopbackHost: 'localhost', keepAuth: true }) }, (ur) => {
        res.writeHead(ur.statusCode, { ...downstreamHeaders(ur.headers, null, own, link.port, req.headers['sec-fetch-dest'] === 'iframe' && req.headers['sec-fetch-site'] === 'same-origin' ? link.instance : null), 'cache-control': 'no-store' });
        pipeQuiet(ur, res);
      });
      current = up;
      const relay = () => { connected = true; pipeQuiet(req, up); };
      up.on('socket', (s) => { if (s.connecting) s.once('connect', relay); else relay(); });
      up.on('error', (e) => {
        if (!connected && e.code === 'ECONNREFUSED' && hosts.length > 1) return attempt(hosts.slice(1));
        if (res.headersSent) return res.destroy();
        if (res.destroyed) return undefined;
        if (!connected) return previewUnavailable(req, res, () => PAGES.previewDown(name, link));
        return send(res, 502, 'text/plain; charset=utf-8', 'that preview\'s server stopped answering');
      });
    };
    attempt(['127.0.0.1', '::1']);
  };
  // After the session check, and no sooner: a name not in the map asks the hub once more, once.
  const servePreview = async (req, res, name, own) => {
    let link = previews.get(name);
    if (!link) { await refreshPreviews(); link = previews.get(name); }
    if (!link) return previewUnavailable(req, res, () => PAGES.previewUnknown(name, [...previews.keys()].sort(), previewOrigin));
    if (link.ambiguous) return previewUnavailable(req, res, () => PAGES.previewAmbiguous(name, link.ambiguous));
    return proxyPreview(req, res, name, link, own);
  };
  // The hub's list is the one thing the box's name takes from behind it, and only as data: whatever
  // holds the port, the page reads JSON and shows it as text. No hub yet is an empty list.
  // Each read is a connection of its own (agent: false): since Node 19 the global agent keeps
  // sockets alive, and one the hub closed (a restart, its idle timeout) failed the next read, which
  // emptied the list until the poll after it.
  const hubList = () => new Promise((settle) => {
    let deadline = null;
    const resolve = (v) => { clearTimeout(deadline); settle(v); };
    const none = () => resolve(null);
    const up = http.get({ host: '127.0.0.1', port: HUB_PORT, agent: false, path: '/instances.json', timeout: 10000, headers: { host: `127.0.0.1:${HUB_PORT}`, 'sec-fetch-site': 'same-origin' } }, (ur) => {
      if (ur.statusCode !== 200) { ur.resume(); return none(); }
      const chunks = [];
      let size = 0;
      ur.on('data', (c) => { size += c.length; if (size > 1024 * 1024) { none(); up.destroy(); } else chunks.push(c); });
      ur.on('end', () => resolve(Buffer.concat(chunks)));
      ur.on('error', none);
      ur.on('close', none);
    });
    up.on('timeout', () => up.destroy());
    up.on('error', none);
    // the whole answer, not only each pause in it: one sent a byte at a time would hold the poller
    deadline = setTimeout(() => { up.destroy(); none(); }, opts.hubDeadlineMs ?? 15000);
  });
  // No hub answering (nothing on the port, or an answer no list could be) is the empty list with
  // down: true, which only this fallback ever sets: the page says the hub isn't answering.
  const instances = async (req, res) => send(res, 200, 'application/json', (await hubList()) ?? JSON.stringify({ hub: 1, instances: [], down: true }));
  // The machine's memory readings (machine-memory@1, the hub's /memory.json), for the Overview's
  // memory line, after the session check. Only since and after go to the hub, each once and checked
  // here first, in the path the gateway builds itself: never thin, which the hub takes only from
  // loopback (as the gateway is) and which would unthin 24 hours. The hub thins long windows; a
  // body past MEMORY_CAP anyway is refused whole, never cut.
  // The cap is 8 MiB (kit-756): a reading is about 650 bytes and 115 more a project, and the hub keeps
  // the last 6 hours whole (one a minute) and one reading per 5 minutes before, so at 60 projects the
  // 6 hours alone are 2.6 MiB and the Overview's day 4.1 MiB. Thinning harder can't keep the 6 hours
  // whole, and buckets over 10 minutes read on the page as restarts. 8 MiB holds a day up to about
  // 115 projects with short names (about 100 with real ones); 8 days are refused from about 47.
  const MEMORY_CAP = 8 * 1024 * 1024;
  const MEMORY_MB = MEMORY_CAP / 1048576;
  const MEMORY_DOWN = { error: 'the hub isn\'t answering' };
  // { status, body } as the hub answered p, { over: true } past cap bytes, or null (nothing answering,
  // a broken answer, or none within the deadline).
  const hubRead = (p, cap) => new Promise((settle) => {
    let deadline = null;
    let settled = false;
    const resolve = (v) => { if (settled) return; settled = true; clearTimeout(deadline); settle(v); };
    const up = http.get({ host: '127.0.0.1', port: HUB_PORT, path: p, timeout: 10000, headers: { host: `127.0.0.1:${HUB_PORT}`, 'sec-fetch-site': 'same-origin' } }, (ur) => {
      const chunks = [];
      let size = 0;
      ur.on('data', (c) => { size += c.length; if (size > cap) { resolve({ over: true }); up.destroy(); } else chunks.push(c); });
      ur.on('end', () => resolve({ status: ur.statusCode, body: Buffer.concat(chunks) }));
      ur.on('error', () => resolve(null));
      ur.on('close', () => resolve(null));
    });
    up.on('timeout', () => up.destroy());
    up.on('error', () => resolve(null));
    deadline = setTimeout(() => { up.destroy(); resolve(null); }, opts.hubDeadlineMs ?? 15000);
  });
  // The hub's 200 goes back byte for byte when it is a JSON object; its 400 (an after over 6 hours
  // old, which the Overview reads as "ask for the day again") and 500 go back as their one line of
  // error. Anything else is the route's own 502, never another route's body.
  const memory = async (req, res, search) => {
    const q = memoryParams(search);
    if (q.error) return json(res, 400, { error: q.error });
    const r = await hubRead(q.path, MEMORY_CAP);
    if (r?.over) {
      log(`/memory.json: the hub's answer to ${q.path} was over ${MEMORY_MB} MB; refused`);
      return json(res, 502, { error: `the hub's readings for that window are over ${MEMORY_MB} MB: ask for a shorter one` });
    }
    return hubPass(res, r);
  };
  // The machine's live health (box-health@1, the hub's /box-health.json; kit-845), as /memory.json is:
  // after the session check, View people too; only after and reclaim=1 (box.reclaim too), each once, checked here; a body past 1 MB refused
  // whole; the hub's 404 (box health off, or an older kit) is 404, not "the hub isn't answering".
  const boxHealth = async (req, res, search) => {
    const keys = [...search.keys()], after = search.get('after');
    const reclaim = search.get('reclaim');
    if (keys.some((k) => k !== 'after' && k !== 'reclaim') || new Set(keys).size !== keys.length || (reclaim !== null && reclaim !== '1')) return json(res, 400, { error: 'after and reclaim=1, each given once, are the parameters of /box-health.json' });
    if (after !== null && !hubAtOk(after)) return json(res, 400, { error: 'after should be a sample\'s at, YYYY-MM-DDTHH:MM:SSZ in UTC (milliseconds may follow the seconds)' });
    const asked = [reclaim && 'reclaim=1', after !== null && `after=${encodeURIComponent(after)}`].filter(Boolean).join('&');
    const q = `/box-health.json${asked && `?${asked}`}`;
    const r = await hubRead(q, 1024 * 1024);
    if (r?.over) { log(`/box-health.json: the hub's answer to ${q} was over 1 MB; refused`); return json(res, 502, { error: 'the hub\'s box health was over 1 MB, so none was given' }); }
    if (r?.status === 404) return json(res, 404, { error: 'this box\'s hub gives no box health: it is turned off, or its kit is older' });
    return hubPass(res, r);
  };
  const hubPass = (res, r) => {
    let body = null;
    try { body = r ? JSON.parse(r.body.toString('utf8')) : null; } catch {}
    const object = body !== null && typeof body === 'object' && !Array.isArray(body);
    if (object && r.status === 200) return send(res, 200, 'application/json', r.body);
    if (object && [400, 500].includes(r.status) && typeof body.error === 'string') return json(res, r.status, { error: body.error.slice(0, 600) });
    return json(res, 502, MEMORY_DOWN);
  };
  // The owner's threads with the box's operator (the Overview's dock): the hub keeps them and types
  // each owner turn into the operator's pane, so the box's name passes these few requests to it, after
  // the session check, as the hub's own page would send them on the machine. What comes back is JSON
  // the page shows as text, whatever holds the port; whatever holds it also reads what the owner
  // wrote there, as anything running as the box's user can read the threads' file.
  // Each press is signed (hubSignature), with a key kept with the passkeys: every agent runs as the
  // hub's own Unix user and can send the hub any header, so on a box the hub takes a press only
  // with this signature, checked against the public half the boot gave root (gateway.mjs thread-key).
  // action-failure: the hub page's report of a failure it saw (devteam.mjs appendActionFailure), signed and passed on as a press is
  const HUB_POSTS = ['thread-new', 'thread-say', 'thread-close', 'thread-reopen', 'start', 'action-failure'];
  const hubAsk = (method, p, body = null, person = null) => new Promise((settle) => {
    let deadline = null;
    const resolve = (v) => { clearTimeout(deadline); settle(v); };
    const none = () => resolve(null);
    const data = body === null ? null : Buffer.from(JSON.stringify(body));
    const up = http.request({ host: '127.0.0.1', port: HUB_PORT, path: p, method, timeout: 150000, headers: { host: `127.0.0.1:${HUB_PORT}`, 'sec-fetch-site': 'same-origin', ...(person ? { 'x-devteam-person': person } : {}), ...(data ? { origin: `http://127.0.0.1:${HUB_PORT}`, 'content-type': 'application/json', 'content-length': data.length, ...hubSignature(threadKey(store).privateKey, p, data) } : {}) } }, (ur) => {
      const chunks = [];
      let size = 0;
      ur.on('data', (c) => { size += c.length; if (size > 4 * 1024 * 1024) { none(); up.destroy(); } else chunks.push(c); });
      ur.on('end', () => { try { resolve({ status: ur.statusCode, json: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); } catch { resolve({ status: ur.statusCode, json: null }); } });
      ur.on('error', none);
      ur.on('close', none);
    });
    up.on('timeout', () => up.destroy());
    up.on('error', none);
    // a read waits no longer than the list does; a press waits out the owner's command behind it
    deadline = setTimeout(() => { up.destroy(); none(); }, data ? 160000 : opts.hubDeadlineMs ?? 15000);
    up.end(data ?? undefined);
  });
  // An answer the hub gave as JSON goes back as it is: 200, or a refusal with its reason (400 for
  // what the press asked, 403 for a press the hub wouldn't take: its signature, its key, a
  // replay), 413 for a body over its limit, 429, or a 5xx the hub itself answered. Only the status and the one
  // line of error go back from a refusal, so the page reports the hub's own status, which the hub's failures
  // file has too. Anything else (no hub, a hub on a kit from before these threads, something else on the port)
  // is a 502.
  const operatorThreads = async (req, res, action, person = null) => {
    let body = null;
    if (action) { body = await readJson(req, 20000); if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: 'missing or invalid fields' }); body = redactClaimLinks(body); }
    const r = await hubAsk(action ? 'POST' : 'GET', action ? `/operator/${action}` : '/operator/threads', body, person);
    const answered = r && r.json && typeof r.json === 'object' && !Array.isArray(r.json);
    if (answered && r.status === 200) return json(res, 200, r.json);
    // 429: the hub took no more of a page's failure reports this minute (action-failure)
    if (answered && ([400, 403, 413, 429].includes(r.status) || (r.status >= 500 && r.status <= 599 && r.status !== 502)) && typeof r.json.error === 'string') return json(res, r.status, { error: r.json.error.slice(0, 600) });
    return json(res, 502, { error: r ? 'the hub on this box is served by a kit from before threads with the operator' : 'the hub on this box is not answering' });
  };

  // --- previews: the name-to-port map, from the same list ---------------------------------------
  // Nothing is stored: the map is whatever the list said last, and a hub that doesn't answer lists
  // nothing, so a stale name can't keep pointing at a port. A miss after the session check asks the
  // hub once more, with every waiter sharing one read, so no anonymous request can make it poll.
  const ownPort = opts.port ?? null;
  let previews = new Map();
  let browserPorts = new Set();
  // Each name the list gives to the ports that hold it (with each one's root and whether its kit has
  // viewers, as the hub's list last said, every poll, PUSH_POLL_MS: the owner wrapper's choice is a
  // lookup in it, so no visit asks anything, spec §8); a port's origin only for a name one port holds;
  // whether the last read gave a list; and the hub page's copy of the hosts, which a failed read leaves.
  let projects = new Map();
  let portHost = new Map();
  let hubFrames = [];
  let listRead = false;
  let listed = new Map();
  const takePreviews = (body) => {
    let list = null;
    try { list = JSON.parse(body).instances; } catch {}
    const ok = Array.isArray(list) ? list : [];
    const byPort = listedByPort(ok, BLOCK);
    const names = new Map();
    for (const [port, x] of byPort) if (typeof x.name === 'string' && HOST_LABEL.test(x.name) && !RESERVED_LABELS.includes(x.name)) names.set(x.name, [...(names.get(x.name) ?? []), { port, root: x.root, viewer: x.viewer === 1, mark: x.grant_mark === 1, turnRoute: turnRouteBound(x) }]);
    // every name the list gives, host or not: an older page may be stored under one that can't be
    listed = new Map();
    for (const x of byPort.values()) if (typeof x.name === 'string') listed.set(x.name, (listed.get(x.name) ?? 0) + 1);
    projects = names;
    portHost = new Map([...names].filter(([, c]) => c.length === 1).map(([n, c]) => [c[0].port, projectOrigin(n)]));
    previews = previewLinks(ok, BLOCK, ownPort, ttydPort);
    browserPorts = new Set(ok.flatMap((x) => (Array.isArray(x?.previews) ? x.previews : [])).filter((p) => p?.label === BROWSER_VIEW && Number.isInteger(p.port)).map((p) => p.port));
    // a preview whose generated name is a project's is not served under it
    for (const n of names.keys()) previews.delete(n);
    listRead = Array.isArray(list);
    if (listRead) hubFrames = [...portHost.values()];
  };
  // At most ms of waiting on the shared read; the read itself goes on and still updates the maps.
  const refreshWithin = (ms) => new Promise((done) => { const t = setTimeout(done, ms); refreshPreviews().catch(() => {}).finally(() => { clearTimeout(t); done(); }); });
  // One listed project, else a name two share (no dashboard), else a listed preview.
  const resolveLabel = (l) => {
    const c = projects.get(l);
    if (c?.length === 1) return { port: c[0].port, mark: c[0].mark, turnRoute: c[0].turnRoute };
    if (c) return { shared: true };
    return previews.has(l) ? { preview: l } : null;
  };
  // A page is a published one when the gateway's store holds it under this name, by its first path
  // segment as sent (raw, before any decoding). Never a reserved segment: those are the dashboard's
  // (and the gateway's own /upload), whatever an older store holds under them. The store alone, so
  // it answers alike signed in or out, with the hub down. Throws only if the store can't be read.
  const publishedBy = (label, seg) => {
    if (!seg || RESERVED_SEGMENTS.includes(seg) || !LINK_ID.test(seg)) return false;
    const pub = store.load().public ?? {};
    return Object.hasOwn(pub, label) && Object.hasOwn(pub[label].artifacts ?? {}, seg);
  };
  // Whether a raw path is /<slug>/… for a slug some other project published: on this host that is
  // a page's address under the wrong name, so the gateway answers 404 rather than the dashboard.
  // /<slug> with no slash and every reserved segment stay the dashboard's (or the gateway's).
  const anotherProjects = (label, raw) => {
    const m = /^\/([^/]+)\//.exec(raw);
    if (!m || RESERVED_SEGMENTS.includes(m[1]) || !LINK_ID.test(m[1])) return false;
    return Object.entries(store.load().public ?? {}).some(([n, x]) => n !== label && Object.hasOwn(x?.artifacts ?? {}, m[1]));
  };
  // Every read that feeds the maps is numbered when it begins, so a slow older answer never undoes
  // a newer one: an answer is applied only if no read begun after it has been applied already.
  let readSeq = 0;
  let appliedSeq = 0;
  const readList = () => {
    const seq = ++readSeq;
    return hubList().then((body) => { if (seq > appliedSeq) { appliedSeq = seq; takePreviews(body); } return body; });
  };
  let previewRefresh = null;
  const refreshPreviews = () => (previewRefresh ??= readList().finally(() => { previewRefresh = null; }));
  // The projects of a list read that began after this call and returned within ms, or null (no list
  // in time, or none the hub could give). A read already under way may hold an older answer, so it
  // is waited out, not counted. What Publish takes as proof that a name is one project's.
  const freshList = (ms) => new Promise((done) => {
    const t = setTimeout(() => done(null), ms);
    Promise.resolve(previewRefresh).catch(() => {}).then(() => refreshPreviews()).then(() => (listRead ? projects : null), () => null).then((v) => { clearTimeout(t); done(v); });
  });
  const sharedWhy = (name, from = projects) => (from.get(name)?.length > 1 ? `two listed projects share the name ${name}, so the box can't tell which one you mean: rename one (settings.md's project)` : null);
  // Whether two listed instances give this name, whether or not it can be a host: what Unpublish asks
  // (a-20261122-032256363), as of the newest list applied, which is at least as new as any proof.
  const listedShared = (name) => (listed.get(name) ?? 0) > 1;
  // Why a page of this project can't be published now: no fresh list to prove the name is one
  // project's, or a name two share, by that list or the live one.
  const publishBlocked = (name, proved) => (!proved ? `the hub's list can't be read, so the box can't check that only one project is named ${name}: start the hub and try again` : sharedWhy(name, proved) || sharedWhy(name));
  // The port a project's name stands for, as the list says after at most a second's re-read.
  const projectPort = async (name) => {
    await refreshWithin(1000);
    const c = projects.get(name) ?? [];
    return c.length > 1 ? { refused: sharedWhy(name) } : { port: c[0]?.port ?? null };
  };

  // --- notifications: the gateway reads the hub's list itself, so they need no page open ----------
  // The signing key sits with the passkeys, where no agent can read it. Made the first time it's asked for.
  const vapid = () => {
    const now = store.load();
    if (now.vapid) return now.vapid;
    // by ECDH: a JWK export of a generated key can stop Node 18 and 20 on a lock for good (kit-873)
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.generateKeys();
    const point = ecdh.getPublicKey(); // 04, x, y
    const jwk = { kty: 'EC', x: b64u(point.subarray(1, 33)), y: b64u(point.subarray(33)), crv: 'P-256', d: b64u(Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32)) }; // export's key order; d can come short
    const made = { jwk, publicKey: b64u(point) };
    store.save({ ...now, vapid: made });
    return made;
  };
  const pushFetch = opts.pushFetch ?? fetch;
  const sendPush = async (sub, message) => {
    const { jwk, publicKey } = vapid();
    const r = await pushFetch(sub.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { authorization: `vapid t=${vapidToken(jwk, new URL(sub.endpoint).origin, PUB)}, k=${publicKey}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' },
      body: encryptPush(sub, Buffer.from(JSON.stringify(message))),
    });
    return r.status;
  };
  // Counts are kept on the disk, so a restart, when every dashboard comes back with its Inbox as it
  // was, is not news. Only a read that worked counts: a hub that's down changes nothing.
  let polling = false;
  const lastSent = new Map();
  const pollPush = async () => {
    if (polling) return;
    polling = true;
    try {
      const body = await readList();
      let list = null;
      try { list = JSON.parse(body).instances; } catch {}
      if (!Array.isArray(list)) return;
      const before = store.load();
      const now = Date.now();
      for (const [r, t] of lastSent) if (now - t >= PUSH_REST_MS) lastSent.delete(r);
      const { seen, messages: inboxMessages, roots } = inboxNews(before.pushSeen ?? {}, list, BLOCK, new Set(lastSent.keys()));
      const alerts = alertNews(before.pushAlerts ?? {}, list, BLOCK, new Set(lastSent.keys()));
      const messages = [...inboxMessages, ...alerts.messages];
      const subs = everySub(before);
      // a root rests after news to anyone's devices, not only the owner's
      if (subs.length) for (const r of [...roots, ...alerts.keys]) lastSent.set(r, now);
      if (JSON.stringify(seen) !== JSON.stringify(before.pushSeen ?? {}) || JSON.stringify(alerts.seen) !== JSON.stringify(before.pushAlerts ?? {})) store.save({ ...before, pushSeen: seen, pushAlerts: alerts.seen });
      const dead = new Set();
      const jobs = subs.flatMap((sub) => messages.map((message) => ({ sub, message })));
      const worker = async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          try {
            const status = await sendPush(job.sub, job.message);
            // the browser dropped it (uninstalled, or notifications turned off)
            if (status === 404 || status === 410) dead.add(job.sub.endpoint);
            else if (status >= 300) log(`a push to ${new URL(job.sub.endpoint).host} was refused (${status})`);
          } catch (e) { log(`a push to ${new URL(job.sub.endpoint).host} failed: ${e.message}`); }
        }
      };
      await Promise.all(Array.from({ length: PUSH_SENDS }, worker));
      // whoever's list each is in, all in one write
      if (dead.size) store.save(keepSubs(store.load(), (x) => !dead.has(x.endpoint)));
    } finally { polling = false; }
  };

  const navigating = (req) => req.method === 'GET' && (req.headers['sec-fetch-mode'] === 'navigate' || (!req.headers['sec-fetch-mode'] && String(req.headers.accept ?? '').includes('text/html')));
  // View only (kit-250): a View session reads and changes nothing. One check, run once the name is
  // resolved and before any route or body; the sockets refuse View on their own (upgrade). null, or
  // the 403's type and body. project: the name is a dashboard's (not a preview's); p: the pathname.
  const VIEW_ANY = 'View only: you can look at everything here, but not change anything.';
  const VIEW_TERM = 'View only: there is no terminal for view-only people.';
  // Is this a dashboard's terminal route, as terminal@1 §3 reads a path (parsed as a URL,
  // percent-decoded, dot segments resolved, repeated slashes folded)? Readings differ on where a
  // decoded / or . counts, so every plausible one is taken and any that lands under /api/term/ is
  // refused: refusing a View session too much costs nothing, too little reaches the terminal.
  const dots = (d) => {
    const out = [];
    const segs = d.replace(/\/+/g, '/').split('/').slice(1);
    segs.forEach((seg, i) => {
      if (seg === '..') out.pop();
      else if (seg !== '.') out.push(seg);
      if ((seg === '.' || seg === '..') && i === segs.length - 1) out.push('');
    });
    return `/${out.join('/')}`;
  };
  const decoded = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
  const isTermRoute = (raw) => {
    let parsed = raw;
    try { parsed = new URL(raw.replace(/^\/+/, '/'), 'http://x').pathname; } catch {}
    // the raw path resolved first (as the dashboard parses it), then decoded; decoded first; neither
    return [dots(decoded(parsed)), dots(decoded(raw)), dots(raw), dots(parsed)].some((p) => p.startsWith('/api/term/'));
  };
  const VIEW_EXEMPT = (p, method) => (method === 'POST' && p === '/auth/logout') || p.startsWith('/auth/method/') || p === '/auth/passkeys' || p.startsWith('/auth/passkeys/');
  const viewRefusal = (req, person, { isBox, isTerm, project, p }) => {
    if (person?.level !== 'view') return null;
    // 0: a dashboard's terminal routes answer as the dashboard's own View deny does (terminal@1 §4)
    if (project && isTermRoute(req.url.split('?')[0])) return { type: 'json', body: '{"why":"view"}' };
    const no = (sentence) => (navigating(req) ? { type: 'text', body: sentence } : { type: 'json', body: JSON.stringify({ error: sentence, code: 'view-only' }) });
    if (isTerm) return no(VIEW_TERM);
    if (isBox && (p === '/public' || p.startsWith('/public/'))) return no(VIEW_ANY);
    if (req.method === 'GET' || req.method === 'HEAD') return null;
    if (isBox && VIEW_EXEMPT(p, req.method)) return null;
    return no(VIEW_ANY);
  };
  // The cookie is SameSite=None, so a page elsewhere (another site, or another name of the box)
  // could make the browser send it with an <img> or <script>, or navigate a frame to the API. Such
  // a request is refused, but for a link to a page and for what a sandboxed review page loads (its
  // opaque origin makes those cross-site too): the kit's two helpers and a committed image. An
  // artifact's files don't need this: they load under a capability in the path (below).
  const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i;
  const PREVIEW_FRAMED = ['iframe', 'frame', 'object', 'embed', 'fencedframe'];
  const CAP_LINK = /^\/c\/(\d+)\.([\w-]+)\.([\w-]+)(\/artifact\/.*)$/;
  // An artifact navigating its own frame (a link, location.href, a reload, a meta refresh) arrives as
  // a cross-site iframe request, since its sandbox has no allow-same-origin, with its capability as the
  // only credential. (A nested frame never gets here: the kit's CSP blocks it.) So an exact capability
  // path answers to its own check instead of the frame refusal. Judged on the
  // raw path: anything a server could decode or normalise into another path keeps the refusal.
  // Any escape at all, a backslash, or a doubled slash.
  const CAP_NOT_EXACT = /%|\\|\/\//;
  // The one exception: the kit's link to a draft on a fetched branch encodes the branch into one
  // segment (/artifact/origin/ticket%2Fkit-1/<slug>/...). That segment may hold %2F and no other
  // escape: with %2F decoded it must be a branch the kit accepts, whose characters hold no %. The
  // path is forwarded unchanged, so the kit decodes this segment to this branch.
  const capLinkExact = (raw) => {
    const m = CAP_LINK.exec(raw);
    if (!m) return false;
    const [, branch, rest] = /^\/artifact\/origin\/([^/]+)(\/.*)$/.exec(m[4]) ?? [];
    if (branch !== undefined && !BRANCH_AT.test(branch.replace(/%2f/gi, '/'))) return false;
    const judged = branch !== undefined ? rest : raw;
    return !CAP_NOT_EXACT.test(judged) && !judged.split('/').some((x) => x === '.' || x === '..');
  };
  const crossSiteOk = (req, p, url) => {
    const site = req.headers['sec-fetch-site'];
    if (!site || site === 'same-origin' || site === 'none') return true;
    if (req.headers['sec-fetch-mode'] === 'navigate') return !p.startsWith('/api/');
    const dest = req.headers['sec-fetch-dest'];
    if (/^\/review\/[^/]+\/devteam-ui\.(js|css)$/.test(p)) return ['script', 'style'].includes(dest);
    return p === '/api/file' && dest === 'image' && IMAGE.test(url.searchParams.get('path') ?? '');
  };
  // A sandboxed artifact can't be told from another site's page by its headers, and its bytes use
  // relative URLs. So the frame's first load (same-origin, with the session) is redirected under
  // /c/<expiry>.<session>.<mac>/, good for that one artifact folder, and its files need no cookie.
  // The folder is main's, a worktree's, a draft's fetched from another machine (origin/<branch>, the
  // branch encoded into one segment: kit-750), or a published tree's (the owner's wrapper shows
  // exactly the version the public sees: spec §8).
  const ARTIFACT = /^\/artifact\/(?:main|wt\/[^/]+|origin\/[^/]+|tree\/[0-9a-f]{40}(?:[0-9a-f]{24})?)\/[^/]+\//;
  // The grant the owner's wrapper puts in its frame's URL (spec §8): this project, this page, this
  // published tree, for a few minutes, MACed with this process's secret. The wrapper is on the box's
  // own name (<box>/w/<project>/<slug>/), off the dashboard's origin, whose page stops itself when a
  // page of its own origin frames it. The kit's viewer names the hub as a frame ancestor, which is the
  // box: so the gateway takes the box out of the viewer's ancestors, and puts it back only under a
  // valid grant. It only widens who may frame the viewer; it never stands in for the session.
  const WRAP_GRANT_MS = 5 * 60 * 1000;
  const wrapMac = (project, slug, at, exp) => b64u(mac('wrap', project, `/view/artifact/${slug}`, at, exp));
  const wrapGrant = (project, slug, at, exp = Date.now() + WRAP_GRANT_MS) => `${exp}.${wrapMac(project, slug, at, exp)}`;
  // The viewer's own path, as the kit reads it (dot segments resolved), and the exact raw path a grant is good for.
  const VIEWER = /^\/view\/artifact\/([^/]+)$/;
  const wrapGranted = (label, rawPath, url) => {
    const m = VIEWER.exec(rawPath);
    if (!m || !LINK_ID.test(m[1]) || url.searchParams.getAll('at').length !== 1 || url.searchParams.getAll('w').length !== 1) return false;
    const at = url.searchParams.get('at');
    if (!/^tree:/.test(at) || !TREE.test(at.slice(5))) return false;
    const w = /^(\d{1,15})\.([\w-]{22})$/.exec(url.searchParams.get('w'));
    const exp = w ? Number(w[1]) : 0;
    if (!w || exp < Date.now() || exp > Date.now() + WRAP_GRANT_MS) return false;
    return sameBytes(Buffer.from(w[2]), Buffer.from(wrapMac(label, m[1], at, exp)));
  };
  // The viewer's frame-ancestors: the box out of every list, and back in, alone, under the grant. A
  // list left empty is 'none'; a policy that names no ancestors is left as it is.
  const viewerAncestors = (csp, granted) => csp.replace(FRAME_ANCESTORS, (all, sep, sp, list) => {
    if (!list.trim() || /^\s*'none'\s*$/i.test(list)) return all;
    const kept = list.trim().split(/\s+/).filter((s) => s !== PUB);
    const out = granted ? [...kept, PUB] : kept;
    return `${sep}${sp}frame-ancestors ${out.length ? out.join(' ') : "'none'"}${/\s$/.test(list) ? ' ' : ''}`;
  });
  const capMac = (label, port, prefix, exp, sid) => b64u(mac('artifact', label, port, prefix, exp, sid));
  const capFor = (label, port, prefix, session) => {
    const exp = Date.now() + CAPABILITY_MS;
    const sid = session.hash.slice(0, 16);
    return `/c/${exp}.${sid}.${capMac(label, port, prefix, exp, sid)}`;
  };
  const capOk = (label, port, inner, exp, sid, given) => {
    const prefix = ARTIFACT.exec(inner)?.[0];
    if (!prefix || /\.\.|%2e|%5c|\\/i.test(inner) || Number(exp) < Date.now()) return false;
    const want = Buffer.from(capMac(label, port, prefix, exp, sid));
    const got = Buffer.from(given);
    const s = store.load();
    return sameBytes(got, want) && s.passkeys.length > 0 && liveSession(s, (x) => x.hash.startsWith(sid)) !== null;
  };
  // The hub page frames the terminal and each listed project's host: hubFrames, as the last list read
  // said (a failed read keeps the last copy). Never a wildcard, which would admit any preview's name.
  const hubCsp = () => `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; img-src 'self'; frame-src ${[TERM, ...hubFrames].join(' ')}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
  const TERM_DROP = termDrop(uploadMax);
  const TERM_CSP = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'self' ${TERM.replace(/^http/, 'ws')}; frame-ancestors ${PUB}; base-uri 'none'; form-action 'none'`;
  // The page the terminal is served, and a name for it that changes only when its bytes do.
  const termPage = () => {
    const html = ttydPage();
    const build = b64u(sha256(Buffer.concat([html, Buffer.from(TERM_SOCKET), TERM_CLIPBOARD, TERM_DROP, TERM_TOUCH, TERM_KEYS]))).slice(0, 22);
    return { build, body: Buffer.concat([withSocketWatch(html, Buffer.from(TERM_SOCKET.replace('@@BUILD@@', build))), TERM_CLIPBOARD, TERM_DROP, TERM_TOUCH, TERM_KEYS]) };
  };
  const loginAt = (next) => `${PUB}/auth/login${next ? `?next=${encodeURIComponent(next)}` : ''}`;

  // A published artifact, from the gateway's own copy alone: reads only, the raw path matched
  // before any decoding, the gateway's own headers. Nothing here reads the cookie, sets one, or
  // talks to an instance, so taking a port, rewriting main or forging log lines changes nothing.
  // (The owner's wrapper, tried before this, reads the cookie to choose itself, and only that.)
  // The bytes are the public's, whoever asks. A page's index also varies on the cookie and
  // sec-fetch-dest, which can make it the wrapper, and has the wrapper's opener policy: without it
  // on both, a site that opens the page in a popup could tell from the window (its frame count, or
  // whether it can still see it) whether the visitor is the signed-in owner. The page's sandbox
  // has no allow-popups, so it opens no window that the policy could cut off.
  // On <label>.<box>, the page is /<slug>/… of the project of that name.
  const servePublic = (req, res, label) => {
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, 'text/plain; charset=utf-8', 'GET or HEAD only', { allow: 'GET, HEAD' });
    if (req.headers['service-worker'] || req.headers['sec-fetch-dest'] === 'serviceworker') return send(res, 403, 'text/plain; charset=utf-8', 'no service workers on this box');
    const notFound = () => send(res, 404, 'text/plain; charset=utf-8', 'not found');
    const raw = /^\/([^/]+)(\/.*)?$/.exec(req.url.split('?')[0]);
    const m = raw ? [raw[0], label, raw[1], raw[2]] : null;
    if (!m || !LINK_ID.test(m[2])) return notFound();
    const pub = store.load().public ?? {};
    const proj = Object.hasOwn(pub, m[1]) ? pub[m[1]] : null;
    const art = proj && Object.hasOwn(proj.artifacts ?? {}, m[2]) ? proj.artifacts[m[2]] : null;
    if (!art) return notFound();
    if (m[3] === undefined) { res.writeHead(302, { location: `/${m[2]}/`, 'cache-control': 'no-store', ...hsts }); return res.end(); }
    const rel = m[3] === '/' ? 'index.html' : m[3].slice(1);
    const f = publicPathOk(rel) && Object.hasOwn(art.files ?? {}, rel) ? art.files[rel] : null;
    if (!f || !/^[0-9a-f]{64}$/.test(f.sha256 ?? '')) return notFound();
    const tag = `"${f.sha256}"`;
    const head = { etag: tag, 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': publicCsp(publicAddress(m[1], m[2])), ...(rel === 'index.html' ? { vary: 'cookie, sec-fetch-dest', 'cross-origin-opener-policy': 'same-origin' } : {}), ...hsts };
    const asked = String(req.headers['if-none-match'] ?? '').split(',').map((t) => t.trim());
    if (asked.includes('*') || asked.includes(tag)) { res.writeHead(304, head); return res.end(); }
    // no range requests, as in the kit: the whole file or its headers
    const all = { ...head, 'content-type': PUBLIC_TYPES[rel.split('.').pop().toLowerCase()] ?? 'application/octet-stream', 'content-length': f.size };
    // a stat, never a read, so a HEAD says what a plain GET would (a HEAD is never the wrapper)
    const file = path.join(dir, 'public', 'blobs', f.sha256);
    const st = fs.statSync(file, { throwIfNoEntry: false });
    if (!st || st.size !== f.size) return send(res, 500, 'text/plain; charset=utf-8', 'the box has lost its copy of this page: publish it again');
    res.writeHead(200, all);
    if (req.method === 'HEAD') return res.end();
    pipeQuiet(fs.createReadStream(file), res);
  };

  // --- publishing: only from the gateway's own page on the box's name, of bytes it checked itself ---
  const pstore = publicStore(dir);
  const LOOP_MS = opts.publicDeadlineMs ?? 15000;
  // One publish item's whole time on its instance (manifest, files, record): an instance that
  // answers slowly but within each request's deadline still runs out.
  const ITEM_MS = opts.publicItemMs ?? 120000;
  // A request to an instance as a loopback client: its own Host, no sec-fetch-* or cookie, and no
  // Origin on a GET. A POST (the publish record) says the instance's own Origin, which the
  // dashboard's owner actions need (kit-324), as any local process can say it. It never carries
  // the owner's session or the box's signature. One deadline for the whole answer, and a cap on its
  // size: whatever holds the port wrote it.
  const loopback = (port, method, p, { body = null, cap = 2 * 1024 * 1024, ms = LOOP_MS } = {}) => new Promise((resolve, reject) => {
    let deadline = null;
    let settled = false;
    const finish = (err, v) => { if (settled) return; settled = true; clearTimeout(deadline); if (err) reject(err); else resolve(v); };
    // a POST says the instance's own Origin, as its page does: the dashboard takes an owner action
    // only with that (or Sec-Fetch-Site same-origin), never from a bare client (kit-324)
    const headers = { host: `127.0.0.1:${port}`, ...(body === null ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), origin: `http://127.0.0.1:${port}` }) };
    const up = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (ur) => {
      const chunks = [];
      let size = 0;
      ur.on('data', (c) => { size += c.length; if (size > cap) { up.destroy(); finish(new Error(`instance ${port} sent more than ${cap} bytes for ${p}`)); } else chunks.push(c); });
      ur.on('end', () => finish(null, { status: ur.statusCode, body: Buffer.concat(chunks) }));
      ur.on('error', () => finish(new Error(`instance ${port} broke off its answer to ${p}`)));
      ur.on('close', () => finish(new Error(`instance ${port} broke off its answer to ${p}`)));
    });
    up.on('error', () => finish(new Error(`nothing answers on instance ${port}`)));
    deadline = setTimeout(() => { up.destroy(); finish(Object.assign(new Error(`instance ${port} took over ${ms / 1000} s to answer ${p}`), { deadline: true })); }, ms);
    up.end(body ?? undefined);
  });
  const errorOf = (r) => { try { return String(JSON.parse(r.body.toString('utf8')).error ?? `HTTP ${r.status}`).slice(0, 300); } catch { return `HTTP ${r.status}`; } };
  const fetchManifest = async (port, slug, ms = LOOP_MS) => {
    const r = await loopback(port, 'GET', `/public-manifest/${slug}`, { ms });
    // the kit's refusal of a private one names its checkout, for withdrawPrivate
    let no = null;
    try { no = r.status === 403 ? JSON.parse(r.body.toString('utf8')) : null; } catch {}
    if (no?.private === true && typeof no.root === 'string') throw Object.assign(new Error(`${slug} is private: never published`), { private: true, root: no.root });
    if (r.status !== 200) throw new Error(`instance ${port}: ${errorOf(r)}`);
    let m;
    try { m = JSON.parse(r.body.toString('utf8')); } catch { throw new Error(`instance ${port} sent a manifest that isn't JSON`); }
    const why = manifestProblem(m, slug);
    if (why) throw new Error(`instance ${port}'s manifest for ${slug}: ${why}`);
    return m;
  };
  const manifestHash = (m) => hex256(canonicalJson(m));
  // Whether this item may go on the box as it stands: bound to the root the owner saw, and under
  // the cap with this item's files in place of its old version. Checked before the slow work, and
  // again in the queue against the state it will change.
  const publishProblem = (pubNow, m, item) => {
    const where = addressProblem(m);
    if (where) return where;
    const bound = Object.hasOwn(pubNow, m.project) ? pubNow[m.project] : null;
    if (bound && bound.root !== m.root) {
      if (item.move !== true) return `${m.project} is published from ${bound.root}; this instance is ${m.root}: tick "move it" to publish it from here`;
      // "move it" is consent to take down what the page showed, so only from that root
      if (bound.root !== item.movedFrom) return 'this project moved since you looked; reload the page';
    }
    const after = { ...pubNow, [m.project]: { ...(bound ?? {}), artifacts: { ...(bound && bound.root === m.root ? bound.artifacts ?? {} : {}) } } };
    delete after[m.project].artifacts[m.slug];
    const sizes = pstore.referenced(after);
    for (const f of Object.values(m.files)) sizes.set(f.sha256, f.size);
    const total = [...sizes.values()].reduce((n, s) => n + s, 0);
    if (total > PUBLIC_MAX) return `publishing it would hold ${total} bytes, over the box's public cap of ${PUBLIC_MAX} bytes (DEVTEAM_PUBLIC_MAX)`;
    return null;
  };
  // One confirmed item. Bound to the manifest the owner saw (its sha256), every file to the
  // manifest, the tree id to the bytes; anything off refuses this item. Everything that waits on
  // the instance runs before the queue, within one budget, so a slow instance holds up no one
  // else's change (an unpublish least of all); the queue holds only the writes, the record and
  // the save, and the sweep after them drops whatever a refused item wrote.
  const publishItem = async (port, item) => {
    const t0 = Date.now();
    const late = () => new Error(`instance ${port} took over ${ITEM_MS / 1000} s for this item; nothing was published`);
    const left = () => { const n = ITEM_MS - (Date.now() - t0); if (n <= 0) throw late(); return Math.min(LOOP_MS, n); };
    // decided by cause, not by the clock: a timer may fire a millisecond early, and a deadline
    // shorter than LOOP_MS can only be the item's budget running out
    const ask = async (f) => { const ms = left(); try { return await f(ms); } catch (e) { throw e.deadline && ms < LOOP_MS ? late() : e; } };
    const m = await ask((ms) => fetchManifest(port, item.slug, ms));
    if (manifestHash(m) !== item.manifest) throw new Error('this changed since you looked; reload the page');
    let why = publishProblem(store.load().public ?? {}, m, item);
    if (why) throw new Error(why);
    const algo = m.tree.length === 40 ? 'sha1' : 'sha256';
    const bytes = new Map();
    const ids = Object.create(null);   // a file may be named __proto__
    for (const [rel, f] of Object.entries(m.files)) {
      const r = await ask((ms) => loopback(port, 'GET', `/artifact/main/${m.slug}/${rel}`, { cap: f.size, ms }));
      if (r.status !== 200 || r.body.length !== f.size || hex256(r.body) !== f.sha256) throw new Error(`${rel} is not the file the manifest names (its bytes differ); nothing was published`);
      bytes.set(f.sha256, r.body);
      ids[rel] = { oid: gitBlobId(r.body, algo), mode: f.mode };
    }
    if (gitTreeId(ids, algo) !== m.tree) throw new Error(`the files don't make the tree ${m.tree.slice(0, 12)} the manifest names; nothing was published`);
    if (Object.hasOwn(m.files, 'artifact.json') && privateBytes(bytes.get(m.files['artifact.json'].sha256))) throw Object.assign(new Error(`${m.slug} is private: never published`), { private: true, root: m.root });
    // this item's own proof that its name is one project's, from a list read begun now, taken
    // outside the store's queue so a stalled hub never holds anyone else's change
    const proof = await freshList(1000);
    const blocked = publishBlocked(m.project, proof);
    if (blocked) throw Object.assign(new Error(blocked), { noProof: !proof });
    return pstore.serial(async () => {
      try {
        // the budget may have run out while this item queued: refuse before any blob is written
        left();
        // the state may have changed while this item waited: a move, another publish, the cap, a
        // second project of this name listed since
        why = publishProblem(store.load().public ?? {}, m, item) || publishBlocked(m.project, proof);
        if (why) throw new Error(why);
        for (const [sha, buf] of bytes) pstore.write(sha, buf);
        // the record gets the full deadline, whatever is left of the budget: cutting it short would leave a recorded-but-unsaved publish
        const k = await loopback(port, 'POST', '/api/artifact-publish', { body: JSON.stringify({ op: 'publish', slug: m.slug, tree: m.tree }), ms: LOOP_MS });
        if (k.status !== 200) throw new Error(`the kit didn't record it, so it wasn't published: ${errorOf(k)}`);
        // load, change and save with nothing awaited in between
        const now = store.load();
        const pub = { ...(now.public ?? {}) };
        const prev = Object.hasOwn(pub, m.project) ? pub[m.project] : null;
        const kept = prev && prev.root === m.root ? prev.artifacts ?? {} : {};
        // a move is a new binding, so never an update
        const update = Object.hasOwn(kept, m.slug);
        pub[m.project] = { root: m.root, port, artifacts: { ...kept, [m.slug]: { tree: m.tree, title: m.title, at: new Date().toISOString(), files: Object.fromEntries(Object.entries(m.files).map(([rel, f]) => [rel, { sha256: f.sha256, size: f.size }])) } } };
        store.save({ ...now, public: pub });
        return { url: publicAddress(m.project, m.slug), update };
      } finally { try { pstore.sweep(store.load().public); } catch {} }
    });
  };

  // An unpublish is recorded on the instance only when it is that project, at that checkout: its
  // manifest says so, or its hello for a slug no longer on main. Otherwise the Library's Forget does it.
  const recordUnpublish = async (port, project, root, slug) => {
    const r = await loopback(port, 'GET', `/public-manifest/${slug}`);
    let says = null;
    if (r.status === 200) { try { says = JSON.parse(r.body.toString('utf8')); } catch {} }
    else { const h = await loopback(port, 'GET', '/api/hello'); try { const x = JSON.parse(h.body.toString('utf8')); says = { project: x.name, root: x.root }; } catch {} }
    if (says?.project !== project || says?.root !== root) throw new Error(`instance ${port} is not ${project} at ${root}, so the record wasn't written there`);
    const k = await loopback(port, 'POST', '/api/artifact-publish', { body: JSON.stringify({ op: 'unpublish', slug }) });
    if (k.status !== 200) throw new Error(`instance ${port} didn't record it (${errorOf(k)})`);
  };

  // A private artifact: whatever copy this box serves of it from that checkout comes down, and the
  // instance's record says so (as Unpublish's does). True when one came down.
  const withdrawPrivate = async (port, root, slug) => {
    const gone = await pstore.serial(() => {
      const now = store.load();
      const pub = { ...(now.public ?? {}) };
      const names = Object.keys(pub).filter((n) => pub[n].root === root && Object.hasOwn(pub[n].artifacts ?? {}, slug));
      for (const n of names) { const artifacts = { ...pub[n].artifacts }; delete artifacts[slug]; pub[n] = { ...pub[n], artifacts }; }
      if (names.length) { store.save({ ...now, public: pub }); try { pstore.sweep(pub); } catch {} }
      return names;
    });
    for (const n of gone) { log(`public: ${n}/${slug} withdrawn: it is private`); try { await recordUnpublish(port, n, root, slug); } catch {} }
    return gone.length > 0;
  };
  const privateRow = async (port, slug, e) => ({ slug, private: true, error: e.message, withdrawn: await withdrawPrivate(port, e.root, slug) });

  // What the box serves, for the Library: each project's checkout, last port and slug -> tree. At
  // most 32 KB; past that, only the projects last seen on the asking instance.
  const publicMap = (port) => {
    const pub = store.load().public ?? {};
    const all = Object.fromEntries(Object.entries(pub).map(([n, x]) => [n, { port: x.port, root: x.root, artifacts: Object.fromEntries(Object.entries(x.artifacts ?? {}).map(([s, a]) => [s, a.tree])) }]));
    const text = asciiJson(all);
    return text.length <= 32 * 1024 ? text : asciiJson(Object.fromEntries(Object.entries(all).filter(([, x]) => x.port === port)));
  };

  // The owner's page at a published page's address (spec §8): the project's viewer at the published version,
  // with threads. Only for a top-level visit (sec-fetch-dest: document; navigate also matches frames)
  // to a published page's index, by the signed-in owner, whose bound instance the hub's list (as last
  // polled) shows as that checkout with a kit that has viewers. Anything in doubt is null: a session
  // that isn't one, a store that can't be read, no binding, an instance not listed so, another
  // checkout or an older kit. Then the public's bytes are served, as before. It reads the cookie, and
  // nothing else of the owner's, and it is synchronous: nothing is asked on the request path, not even
  // on a miss, so its timing says nothing of who is visiting. The list can be up to a poll stale.
  // The root check is for consistency, against another real checkout on that port, not for
  // authenticity: that rests on the port binding, as it does for the dashboard on that name.
  // On <label>.<box> the binding is found by name and root, not by the port stored at publish: the
  // listed project of that name, one port only, at the stored root, with viewers. A project whose
  // port moved keeps its wrapper; a name two projects share gets the plain bytes.
  // The viewer it frames is on the project's host, and the wrapper is on the box's own name
  // (<box>/w/<project>/<slug>/): the dashboard's page stops itself when a page of its own origin
  // frames it, so the wrapper can't share that origin. The owner's visit to the page's index is sent
  // there; the wrapper page is signed in only and holds no byte of the artifact.
  // The wrapper's own policy: styles and one frame, the project's host; no script, nothing to fetch.
  const WRAP_CSP = (origin) => `default-src 'none'; style-src 'unsafe-inline'; frame-src ${origin}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
  const WRAP_HEAD = { 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store, private', vary: 'cookie, sec-fetch-dest', 'cross-origin-opener-policy': 'same-origin' };
  // The binding, by name and root, of a page this project published, or null in any doubt.
  const wrapBinding = (label, slug) => {
    if (!LINK_ID.test(slug) || RESERVED_SEGMENTS.includes(slug)) return null;
    const s = store.load();
    const bound = Object.hasOwn(s.public ?? {}, label) ? s.public[label] : null;
    const art = bound && Object.hasOwn(bound.artifacts ?? {}, slug) ? bound.artifacts[slug] : null;
    if (!art || typeof bound.root !== 'string' || typeof art.tree !== 'string' || !TREE.test(art.tree)) return null;
    const c = projects.get(label) ?? [];
    if (c.length !== 1 || !c[0].viewer || c[0].root !== bound.root) return null;
    return { art, at: `tree:${art.tree}` };
  };
  // On <project>.<box>: the slug of the signed-in owner's own document visit to a bound page's index, or null.
  const ownerVisit = (req, url, label) => {
    try {
      if (req.method !== 'GET' || req.headers['sec-fetch-dest'] !== 'document' || url.searchParams.has('plain')) return null;
      const m = /^\/([^/]+)\/(?:index\.html)?$/.exec(req.url.split('?')[0]);
      if (!m || !store.load().passkeys.length || !sessionOf(req)) return null;
      return wrapBinding(label, m[1]) ? m[1] : null;
    } catch { return null; }
  };
  // On the box, after the session: /w/<project>/<slug>/, or null for anything it can't bind.
  const ownerWrapper = (rawPath) => {
    try {
      const m = /^\/w\/([^/]+)\/([^/]+)\/$/.exec(rawPath);
      if (!m || !HOST_LABEL.test(m[1]) || RESERVED_LABELS.includes(m[1])) return null;
      const b = wrapBinding(m[1], m[2]);
      if (!b) return null;
      const origin = projectOrigin(m[1]);
      const title = typeof b.art.title === 'string' && b.art.title ? b.art.title : m[2];
      return { origin, html: PAGES.ownerWrapper({ project: m[1], slug: m[2], title, plain: `${origin}/${m[2]}/?plain`, frame: `${origin}/view/artifact/${m[2]}?at=${b.at}&w=${wrapGrant(m[1], m[2], b.at)}` }) };
    } catch { return null; }
  };

  // --- a file dropped on the terminal: streamed to a folder of its own, never read back or run ---
  // The root is made at boot, by root, for gw to write and dev to read. It is checked here, not
  // assumed, so the gateway never writes through something an agent could have put in its place.
  const uploadsRootOk = async () => {
    try {
      const st = await fs.promises.lstat(uploadsRoot);
      return st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o022);
    } catch { return false; }
  };
  // What's there, from the disk once, and kept up to date here: only this process writes the root.
  const kept = new Map(); // folder -> { bytes, at }
  const receiving = new Map(); // folder -> the most it may yet take
  const sum = (ns) => { let t = 0; for (const n of ns) t += n; return t; };
  let scan = null;
  const scanUploads = () => {
    scan ??= (async () => {
      for (const e of await fs.promises.readdir(uploadsRoot, { withFileTypes: true })) {
        if (!e.isDirectory() || !UPLOAD_FOLDER.test(e.name)) continue;
        const folder = path.join(uploadsRoot, e.name);
        // one that can't be read or removed costs only itself; one not made by this user isn't ours
        try {
          const st = await fs.promises.lstat(folder);
          if (st.uid !== process.getuid()) continue;
          const names = await fs.promises.readdir(folder);
          // a restart cut this one off: nothing is receiving yet, the scan comes first
          if (!names.length || names.includes(UPLOAD_PART)) { await fs.promises.rm(folder, { recursive: true, force: true }); continue; }
          let bytes = 0;
          for (const n of names) bytes += (await fs.promises.lstat(path.join(folder, n))).size;
          kept.set(e.name, { bytes, at: st.mtimeMs });
        } catch (err) { log(`dropped files: skipping ${e.name}: ${err.message}`); }
      }
    })().catch((e) => { scan = null; throw e; });
    return scan;
  };
  // Removes only what the scan or an upload recorded: a folder named as ours, made by this process's user.
  const sweepUploads = async (now = Date.now()) => {
    if (!(await uploadsRootOk())) return;
    await scanUploads();
    for (const [name, u] of kept) {
      if (now - u.at <= uploadKeepMs) continue;
      try {
        await fs.promises.rm(path.join(uploadsRoot, name), { recursive: true, force: true });
        kept.delete(name);
      } catch (err) { log(`dropped files: could not remove ${name}: ${err.message}`); }
    }
  };
  const receiveUpload = async (req, res, rawName) => {
    const refuse = (code, error, extra) => json(res, code, { error }, extra);
    // closes, so what's still being sent is dropped with the connection, not read
    const tooBig = () => refuse(413, `over the ${Math.floor(uploadMax / 1048576)} MB limit for a file`, { connection: 'close' });
    if (!(await uploadsRootOk())) return refuse(503, 'this box has no folder for dropped files');
    const declared = req.headers['content-length'] === undefined ? null : Number(req.headers['content-length']);
    if (declared !== null && declared > uploadMax) return tooBig();
    const want = declared ?? uploadMax;
    // housekeeping: whatever goes wrong with it, the owner's file still goes in
    await sweepUploads().catch((e) => log(`dropped files: ${e.message}`));
    const pending = sum(receiving.values());
    if (sum([...kept.values()].map((u) => u.bytes)) + pending + want > uploadTotal) return refuse(507, `the box already holds as many dropped files as it keeps (${Math.floor(uploadTotal / 1048576)} MB); they go after ${Math.round(uploadKeepMs / 86400000)} days`);
    const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(12).toString('hex')}`;
    const folder = path.join(uploadsRoot, id);
    const part = path.join(folder, UPLOAD_PART);
    const stored = path.join(folder, safeUploadName(rawName));
    receiving.set(id, want);
    let fh = null;
    let size = 0;
    const stall = setTimeout(() => req.destroy(new Error('stalled')), uploadStallMs);
    try {
      const { bavail, bsize } = await fs.promises.statfs(uploadsRoot);
      if (bavail * bsize - pending - want < uploadFree) throw Object.assign(new Error('full'), { code: 'ENOSPC' });
      // a new folder of a random name, then a new file in it: neither can be anything already there
      await fs.promises.mkdir(folder, { mode: 0o750 });
      fh = await fs.promises.open(part, 'wx', 0o600);
      // one chunk at a time, each written before the next is read: a big body waits, in the socket
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > uploadMax) throw Object.assign(new Error('too big'), { tooBig: true });
        await fh.writeFile(chunk);
        stall.refresh();
      }
      await fh.chmod(0o640);
      await fh.close();
      await fs.promises.rename(part, stored);
      kept.set(id, { bytes: size, at: Date.now() });
      return json(res, 200, { path: stored, size });
    } catch (e) {
      await fh?.close().catch(() => {});
      await fs.promises.rm(folder, { recursive: true, force: true }).catch(() => {});
      if (e.tooBig) return tooBig();
      // req.destroyed is true once a body is read whole, so it can't say the client has gone: the socket can
      if (res.destroyed || req.socket?.destroyed) return;
      if (e.code === 'ENOSPC') return refuse(507, 'the box\'s disk is too full for this file', { connection: 'close' });
      log(`a dropped file could not be stored: ${e.message}`);
      return refuse(500, 'the box could not store this file', { connection: 'close' });
    } finally {
      clearTimeout(stall);
      receiving.delete(id);
    }
  };

  // GET /upload/<folder>/<name>: a file dropped on an instance's page, back to that page (spec §5).
  // Matched on the raw path, so nothing URL parsing folds (.., %2e, %2F) can name another file:
  // only a name exactly as one is stored, in a folder named as ours, really inside the root.
  const serveUpload = async (req, res, rawPath) => {
    const none = () => send(res, 404, 'text/plain', 'not found');
    const m = /^\/upload\/([^/]+)\/([^/]+)$/.exec(rawPath);
    if (!m || !UPLOAD_FOLDER.test(m[1]) || m[2] === UPLOAD_PART || m[2] !== safeUploadName(m[2])) return none();
    let fh = null;
    try {
      const root = await fs.promises.realpath(uploadsRoot);
      const real = await fs.promises.realpath(path.join(uploadsRoot, m[1], m[2]));
      // exactly the file named, not merely inside the root: a link in a folder to another stored file,
      // or out to <root>-evil/…, names a file never dropped there (task review T3-1)
      if (real !== path.join(root, m[1], m[2])) return none();
      fh = await fs.promises.open(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      const st = await fh.stat();
      if (!st.isFile()) { await fh.close(); return none(); }
      const { type, attachment } = uploadType(m[2]);
      res.writeHead(200, { 'content-type': type, ...(attachment ? { 'content-disposition': `attachment; filename="${m[2]}"` } : {}), 'content-length': st.size, 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...hsts });
      if (req.method === 'HEAD') { await fh.close(); return res.end(); }
      // pipeline: a reader who goes mid-file closes the file too
      pipeQuiet(fh.createReadStream(), res);
    } catch {
      await fh?.close().catch(() => {});
      return res.headersSent ? res.destroy() : none();
    }
  };

  // hub-grant@1's authorization server (the region above): its routes on the box's own name, and the lookup the bearer routes call
  const hubGrant = createHubGrant(opts, { PUB, store, sessionOf, asserted, holderOf, loginAt, doc, send, json, redirect, page, log });
  // hub-grant@1's bearer routes (kit-73): a token opens exactly §7's routes, by exact method and raw
  // path, on its own audience's host, as its person is now (hubGrant.lookup, §10); everything it
  // forwards carries the mark (§11) and no Authorization (upstreamHeaders); /mcp answers §13.
  const PRM = `${PUB}/.well-known/oauth-protected-resource/mcp`;
  const THREAD_POSTS = ['/api/thread-new', '/api/thread-say'];
  const BEARER_ROUTES = [['GET', '/box.json', 'box', 'hub:read'], ['GET', '/instances.json', 'box', 'hub:read'], ['GET', '/memory.json', 'box', 'hub:read'], ['GET', '/api/data', 'project', 'hub:read'], ['GET', '/api/threads', 'project', 'hub:read'], ['POST', '/api/thread-new', 'project', 'threads:write'], ['POST', '/api/thread-say', 'project', 'threads:write'], ['POST', '/upload', 'project', 'threads:write']];
  const MCP_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28'];
  const MCP_MAX = 1024 * 1024;
  const TEXT = 'text/plain; charset=utf-8';
  // every Authorization header as sent: req.headers keeps only the first
  const authsOf = (req) => { const out = []; for (let i = 0; i + 1 < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === 'authorization') out.push(req.rawHeaders[i + 1]); return out; };
  // one of this gateway's tokens, live or ended, anywhere in a value: every run of base64url
  // characters a token long (43, §8) is looked up, so a bare token, another scheme, or a Bearer value
  // with a trailing word or comma is caught as `Bearer <token>` is (kit-73 final-1b F1); never forwarded (§8)
  const ourToken = (v) => String(v).split(/[^A-Za-z0-9_-]+/).some((w) => w.length === 43 && hubGrant.isGrantToken(w));
  // the same for every access_token in a query string, on every host and socket
  const ourQuery = (search) => new URLSearchParams(search).getAll('access_token').some(ourToken);
  const passkeyCookie = (req) => String(req.headers.cookie ?? '').split(';').some((p) => p.split('=')[0].trim() === COOKIE);
  const challenge = (res, status, params, why) => send(res, status, TEXT, why, { 'www-authenticate': `Bearer ${params}` });
  const onMcpTo = (onMcp) => (onMcp ? `, resource_metadata="${PRM}", scope="mcp"` : '');
  // §8's reading of a bearer request: false once answered (400, 401), else what lookup says of its token
  const readBearer = (req, res, url, onMcp) => {
    const auths = authsOf(req);
    if (auths.length > 1 || url.searchParams.has('access_token')) return send(res, 400, TEXT, 'a token comes in one Authorization: Bearer header, never in the query'), false;
    if (passkeyCookie(req)) return send(res, 400, TEXT, 'a request is a session\'s or a sign-in\'s, never both'), false;
    const m = /^bearer ([^ ]+)$/i.exec(auths[0]);
    if (!m) return send(res, 400, TEXT, 'Authorization: Bearer <token>'), false;
    const t = hubGrant.lookup(m[1]);
    if (!t) return challenge(res, 401, `error="invalid_token"${onMcpTo(onMcp)}`, 'this sign-in has ended or expired: sign in again'), false;
    return t;
  };
  // §8 and §13: /mcp on the box's host, with a token for its audience holding mcp, and no cookie read
  const mcpRoute = async (req, res, url) => {
    if (url.searchParams.has('access_token')) return send(res, 400, TEXT, 'a token comes in one Authorization: Bearer header, never in the query');
    if (!authsOf(req).length) return challenge(res, 401, `resource_metadata="${PRM}", scope="mcp"`, 'sign in: devteam login');
    const t = readBearer(req, res, url, true);
    if (!t) return undefined;
    if (t.resource !== `${PUB}/mcp` || !t.scopes.includes('mcp')) return challenge(res, 403, 'error="insufficient_scope", scope="mcp"', 'this sign-in is not for the MCP server');
    if (req.headers.origin !== undefined && req.headers.origin !== PUB) return send(res, 403, TEXT, 'only from this box\'s own pages');
    if (req.method !== 'POST') return send(res, 405, TEXT, 'POST only', { allow: 'POST' });
    const raw = await new Promise((done) => { const parts = []; let n = 0; req.on('data', (c) => { n += c.length; if (n <= MCP_MAX) parts.push(c); }); req.on('end', () => done(n > MCP_MAX ? null : Buffer.concat(parts).toString('utf8'))); req.on('error', () => done(null)); });
    if (raw === null) return send(res, 413, TEXT, 'over 1 MB');
    let msg;
    try { msg = JSON.parse(raw); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'not JSON' } }); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'not one JSON-RPC request object' } });
    if (!Object.hasOwn(msg, 'id')) { res.writeHead(202, { 'cache-control': 'no-store', ...hsts }); return res.end(); }
    const ok = (result) => json(res, 200, { jsonrpc: '2.0', id: msg.id, result });
    if (msg.method === 'initialize') return ok({ protocolVersion: MCP_VERSIONS.includes(msg.params?.protocolVersion) ? msg.params.protocolVersion : '2026-07-28', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'devteam', version: BOX_IMAGE?.release?.replace(/^v/, '') ?? '0.0.0' } });
    if (msg.method === 'tools/list') return ok({ tools: [] });
    if (msg.method === 'ping') return ok({});
    return json(res, 200, { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'the tools come with the MCP goal' } });
  };
  // §7, §8: null to go on as today (no Authorization, or a preview's own on its host or the
  // terminal's), false once answered, else { found, grant }: the label's class, looked up once, and
  // for a token's request the person it goes on as and the headers it is forwarded with (§11).
  const bearerGate = async (req, res, url, { isBox, isTerm, label, own }) => {
    // the raw request line's query, as it is forwarded: a URL's search stops at a #, the request line doesn't
    const qs = req.url.indexOf('?');
    if (qs >= 0 && ourQuery(req.url.slice(qs))) return send(res, 400, TEXT, 'a token comes in one Authorization: Bearer header, never in the query'), false;
    const auths = authsOf(req);
    if (!auths.length) return null;
    const ours = auths.some(ourToken);
    if (isTerm) return ours ? (send(res, 400, TEXT, 'a devteam token is never sent to a preview'), false) : null;
    // with a live session the label is looked up first: a preview's own Authorization goes on to it
    const resolve = async () => { const f = resolveLabel(label); if (f) return f; await refreshWithin(1000); return resolveLabel(label); };
    if (label && store.load().passkeys.length && sessionOf(req)) {
      const found = await resolve();
      if (found?.preview) return ours ? (send(res, 400, TEXT, 'a devteam token is never sent to a preview'), false) : { found, grant: null };
    }
    const t = readBearer(req, res, url, false);
    if (!t) return false;
    let found = null;
    if (label) {
      found = await resolve();
      if (found?.shared) return previewUnavailable(req, res, () => PAGES.sharedName(label)), false;
      if (!found?.port) return send(res, 404, TEXT, 'not found'), false;
    }
    const rawPath = req.url.split('?')[0];
    if (rawPath.includes('//') || /%2e|%2f|%5c|\\/i.test(rawPath) || rawPath.split('/').some((x) => x === '.' || x === '..')) return send(res, 400, TEXT, 'that path is not one a sign-in can reach'), false;
    const route = BEARER_ROUTES.find(([m, p, h]) => m === req.method && p === rawPath && h === (isBox ? 'box' : 'project'));
    if (!route) return challenge(res, 403, 'error="insufficient_scope"', 'a sign-in can\'t reach this'), false;
    if (t.resource !== `${PUB}/` || !t.scopes.includes(route[3])) return challenge(res, 403, `error="insufficient_scope", scope="${route[3]}"`, `this needs ${route[3]}`), false;
    if (req.headers.origin !== undefined && req.headers.origin !== own) return send(res, 403, TEXT, 'only from this box\'s own pages'), false;
    const post = THREAD_POSTS.includes(route[1]);
    // fail closed (ruling d-20261210-233127641): a post goes on only to a dashboard whose hello says it
    // records the mark (grant_mark: 1, kit-74), never to an older one that would write it as the owner's
    if (post && !found?.mark) return send(res, 403, TEXT, 'this project\'s devteam can\'t record which computer posted yet: update its kit, then post again'), false;
    const mark = `${t.grant.id};owner-act=${t.ownerAct ? 1 : 0};label=${encodeURIComponent(t.grant.label)}`;
    // a thread post goes on as the dashboard's own page's (§8), as the hub's own posts do: the mark,
    // which the dashboard records on the turn (kit-74, §12), says which computer wrote it
    return { found, grant: { person: t.person, headers: (port) => ({ 'x-devteam-grant': mark, ...(post ? { origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' } : {}) }) } };
  };
  // Room for a jar a page has stuffed; past it, see clientError below.
  const server = http.createServer({ maxHeaderSize: 64 * 1024 }, async (req, res) => {
    // Node's five minutes for a body, for all but an upload that has passed its checks (REQUEST_MS)
    const bodyTimer = setTimeout(() => { if (!req.complete) req.destroy(); }, bodyMs);
    bodyTimer.unref();
    req.once('close', () => clearTimeout(bodyTimer));
    // origin-form only: a request line with a full URL, or *, is refused
    if (!req.url.startsWith('/') || req.url.startsWith('//')) return send(res, 400, 'text/plain', 'bad request');
    let url;
    try { url = new URL(req.url, PUB); } catch { return send(res, 400, 'text/plain', 'bad request'); }
    // an app's own /healthz is reachable through its link; the platform's probe is on the service's name
    // The gateway's own ok on every name, but for a live preview's own /healthz to its signed-in owner:
    // signed out, a real name and a made-up one answer alike.
    if (url.pathname === '/healthz' && !authsOf(req).length) {
      const l = labelOf(req.headers.host);
      let app = false;
      // the session work first, for every label, so its cost says nothing of which names are live
      try {
        const signedIn = !!l && store.load().passkeys.length > 0 && !!sessionOf(req);
        app = signedIn && previews.has(l);
      } catch {}
      if (!app) return send(res, 200, 'text/plain', 'ok');
    }
    // Our own names only; and anything but a read must come from a page on the same name.
    const isBox = req.headers.host === pubUrl.host;
    const isTerm = req.headers.host === termHost;
    const label = isBox || isTerm ? null : labelOf(req.headers.host);
    if (!isBox && !isTerm && !label) return send(res, 421, 'text/plain; charset=utf-8', `this box answers only on its own names: open ${PUB}/`);
    const own = isBox ? PUB : isTerm ? TERM : projectOrigin(label);
    // hub-grant@1's routes run their own guards (§3) and catch their own throws, so they come before
    // the Origin rule and the cross-site rule
    if (isBox && hubGrant.owns(req)) return hubGrant.handle(req, res);
    // hub-grant@1 §3, §8, §13: the MCP server's metadata, /mcp, and every other bearer request, before the Origin rule
    if (isBox && req.url.split('?')[0] === '/.well-known/oauth-protected-resource/mcp') return req.method === 'GET' ? json(res, 200, { resource: `${PUB}/mcp`, authorization_servers: [PUB], scopes_supported: ['mcp'], bearer_methods_supported: ['header'] }) : send(res, 405, TEXT, 'GET only', { allow: 'GET' });
    if (isBox && req.url.split('?')[0] === '/mcp') return mcpRoute(req, res, url).catch((e) => (res.headersSent ? res.destroy() : send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'this can\'t be answered just now')));
    let gate;
    try { gate = await bearerGate(req, res, url, { isBox, isTerm, label, own }); } catch (e) { return res.headersSent ? res.destroy() : send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'this can\'t be answered just now'); }
    if (gate === false) return undefined;
    const grant = gate?.grant ?? null;
    if (!grant && !['GET', 'HEAD'].includes(req.method) && req.headers.origin !== own) return send(res, 403, 'text/plain; charset=utf-8', 'only from this box\'s own pages');
    // The kit has no service workers. One an agent's page registers on a project's name would
    // outlive its server, and run as that name's real dashboard once one takes the port.
    if (label && (req.headers['service-worker'] || req.headers['sec-fetch-dest'] === 'serviceworker')) return send(res, 403, 'text/plain; charset=utf-8', 'no service workers on this box');
    // Before any lookup, for every label: no other site lays one of these under its own page with
    // the owner's session in it. An exact capability path, which an artifact navigating its own frame
    // sends as a cross-site iframe request, has its own check instead, and reads no session.
    const rawPath = req.url.split('?')[0];
    if (label && !capLinkExact(rawPath) && PREVIEW_FRAMED.includes(req.headers['sec-fetch-dest']) && !['same-origin', 'same-site'].includes(req.headers['sec-fetch-site'])) return send(res, 403, 'text/plain; charset=utf-8', 'not in another site\'s frame');
    const p = url.pathname;
    // A page this name published: anyone's, from the gateway's own store, before every check about
    // the owner. The one exception reads the cookie to choose a page, never to refuse one: the
    // owner's own visit is sent to the wrapper on the box (/w/), and whatever that can't settle gets
    // the public's bytes. Nothing after this runs for a published page.
    if (label) {
      let published = false;
      try { published = publishedBy(label, rawPath.split('/')[1]); } catch (e) { return send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'this page can\'t be served just now'); }
      if (published) {
        const slug = ownerVisit(req, url, label);
        if (slug) {
          res.writeHead(302, { location: `${PUB}/w/${label}/${slug}/`, ...WRAP_HEAD, ...hsts });
          return res.end();
        }
        try { return servePublic(req, res, label); } catch (e) { return send(res, e?.unreadable ? 503 : 500, 'text/plain; charset=utf-8', 'this page can\'t be served just now'); }
      }
    }
    const isAuth = isBox && (p === '/auth' || p.startsWith('/auth/'));
    try {
      const cm = label ? CAP_LINK.exec(rawPath) : null;
      if (cm) {
        // A link names its project and its port (kit-771): good only on this name at that port. The same MAC and state
        // read for every name: an unlisted one is checked against port 0, which no link is minted for, so a failure costs the same.
        const only = projects.get(label);
        const capPort = only?.length === 1 ? only[0].port : null;
        const capGood = capOk(label, capPort ?? 0, cm[4], cm[1], cm[2], cm[3]);
        if (!['GET', 'HEAD'].includes(req.method) || capPort === null || !capGood) return send(res, 403, 'text/plain; charset=utf-8', 'that artifact link has expired: open it again from the dashboard');
        // the capability is this request's only credential: no cookie of any name goes on to the port
        delete req.headers.cookie;
        return proxy(req, res, { port: capPort, path: cm[4] + url.search, publicOrigin: own, cap: `/c/${cm[1]}.${cm[2]}.${cm[3]}` });
      }
      if (!crossSiteOk(req, p, url)) return send(res, 403, 'text/plain; charset=utf-8', 'not for another site\'s page');
      const s = store.load();
      const claimed = s.passkeys.length > 0;
      if (isAuth) {
        if (p === '/auth' && req.method === 'GET') return redirect(res, '/auth/login');
        // Every type's start and finish, for a claim, a sign-in, an invite, an add (which looks up its
        // own session): before the session gate, since only an add has one.
        const mt = /^\/auth\/method\/([^/]+)\/(start|finish)$/.exec(p);
        if (mt) {
          const [, type, step] = mt;
          const row = METHODS.get(type);
          if (!row) return json(res, 404, { error: 'no such sign-in method type' });
          // a redirect type's provider sends the browser back by GET, state and the rest in the query
          if (step === 'finish' && req.method === 'GET' && row.finishByGet) {
            const q = Object.fromEntries(url.searchParams);
            const out = await finishFlow(req, type, null, q, 'GET');
            const head = out.cookies.length ? { 'set-cookie': out.cookies } : {};
            if (out.status !== 200) return send(res, out.status, 'text/plain; charset=utf-8', out.body.error, head);
            res.writeHead(302, { location: safeNext(q.next), 'cache-control': 'no-store', ...hsts, ...head });
            return res.end();
          }
          if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
          const body = await readJson(req);
          if (step === 'start') return flowAnswer(res, await startFlow(req, type, body?.purpose, body, claimed ? sessionOf(req) : null));
          return flowAnswer(res, await finishFlow(req, type, body?.purpose, body, 'POST'));
        }
        // on a claimed box a claim link is an invite's: its page reads the token from the fragment
        if (p === '/auth/claim' && req.method === 'GET') return page(res, claimed ? PAGES.invite(PUB) : PAGES.claim(PUB));
        // What the invite page shows before the passkey: whose invite, at what level, and whether it
        // adds a method to someone already here. Reads only; every dead token gets the same answer.
        if (p === '/auth/claim/invite' && req.method === 'POST') {
          const body = await readJson(req, 4096);
          const s2 = store.load();
          const found = s2.passkeys.length && typeof body?.token === 'string' ? inviteOf(s2, b64u(sha256(body.token))) : null;
          if (!found) return json(res, 403, { error: INVITE_GONE });
          return json(res, 200, { name: found.person.name, level: found.person.level, again: (found.person.methods ?? []).length > 0, expires: found.inv.expires });
        }
        // Today's passkey routes are aliases of the passkey row, each naming its purpose (today's
        // pages send none). The claim's keep today's 405 and 409 before reading the body.
        if (p === '/auth/claim/options' || p === '/auth/claim/verify') {
          if (req.method !== 'POST') return send(res, 405, 'text/plain', 'POST only');
          if (claimed) return json(res, 409, { error: 'this box is already claimed' });
          const body = asBody(await readJson(req));
          return flowAnswer(res, p === '/auth/claim/options' ? await startFlow(req, 'passkey', 'claim', body, null) : await finishFlow(req, 'passkey', 'claim', body, 'POST'));
        }
        if (p === '/auth/login' && req.method === 'GET') return page(res, claimed ? PAGES.login(safeNext(url.searchParams.get('next'))) : PAGES.unclaimed());
        // as today, options reads no body
        if (p === '/auth/login/options' && req.method === 'POST') return flowAnswer(res, await startFlow(req, 'passkey', 'sign-in', {}, null));
        if (p === '/auth/login/verify' && req.method === 'POST') {
          const body = asBody(await readJson(req));
          // as today, first: a challenge fetched before a reclaim must not open a session after it
          if (!store.load().passkeys.length) return json(res, 409, { error: 'this box is not claimed yet' });
          return flowAnswer(res, await finishFlow(req, 'passkey', 'sign-in', body, 'POST'));
        }
      }
      // What installing the hub fetches. Public: a browser asks for the manifest without the cookie, and
      // refreshes the worker after a session has ended. Nothing here says anything about the box.
      const installed = isBox && req.method === 'GET' ? INSTALL[p] : null;
      if (installed) return send(res, 200, installed.type, installed.body());
      const who = grant ? { session: null, person: grant.person } : claimed ? sessionOf(req) : null;
      if (!who) {
        // On a project's name, the same bytes for every name; only its script can read the hash.
        if (label && claimed && navigating(req)) return send(res, 401, 'text/html; charset=utf-8', PAGES.signedOut(PUB), { 'content-security-policy': PAGE_CSP, 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
        if (navigating(req)) return redirect(res, claimed ? loginAt(`${own}${req.url}`) : loginAt());
        return send(res, claimed ? 401 : 403, 'text/plain; charset=utf-8', claimed ? 'sign in with your passkey' : 'this box is unclaimed');
      }
      const { session, person } = who;
      // who this session is, for the kit (kit-252): read here, once, before anything is forwarded
      const personH = personHeader(person);
      if (personH === false) return send(res, 500, 'text/plain; charset=utf-8', "this person's record can't be read");
      // Only now, with the session, does the name mean anything: a miss asks the hub once, shared.
      let port = null;
      let pv = null;
      // whether this project's dashboard checks the route in an owner turn's signature (turnRouteBound)
      let turnRoute = false;
      if (label) {
        let found = gate?.found ?? resolveLabel(label);
        if (!found) { await refreshWithin(1000); found = resolveLabel(label); }
        if (found?.shared) return previewUnavailable(req, res, () => PAGES.sharedName(label));
        if (!found) {
          let stored = false;
          try { stored = Object.hasOwn(store.load().public ?? {}, label); } catch {}
          return previewUnavailable(req, res, () => PAGES.unknownHost(label, listRead, stored, [...projects].filter(([, c]) => c.length === 1).map(([n]) => n).sort(), [...previews.keys()].sort(), projectOrigin));
        }
        port = found.port ?? null;
        pv = found.preview ?? null;
        turnRoute = found.turnRoute === true;
      }
      const viewNo = viewRefusal(req, person, { isBox, isTerm, project: Boolean(port && !pv), p });
      if (viewNo) return send(res, 403, viewNo.type === 'text' ? 'text/plain; charset=utf-8' : 'application/json', viewNo.body);
      if (pv && !isOwner(person) && ownerOnlyPreview(pv)) return send(res, 403, 'text/plain; charset=utf-8', 'Only the box\'s owner can open the supervisor\'s browser.');
      // A preview's lens: the gateway's own page, after the session check, never the app's (spec §7).
      // Static, so it asks the hub nothing; any other method or path there is the app's, as before.
      if (pv && req.method === 'GET' && p === '/.devteam/lens') return send(res, 200, 'text/html; charset=utf-8', PREVIEW_LENS, { 'content-security-policy': lensCsp(pv), 'referrer-policy': 'no-referrer' });
      if (pv) return servePreview(req, res, pv, own);
      // An instance's dashboard, on its own subdomain: the request exactly as the browser sent it.
      if (port) {
        // another project's page under this name is no page: 404, never the dashboard (reserved
        // segments, /upload among them, are never another project's)
        if (anotherProjects(label, rawPath)) return send(res, 404, 'text/plain; charset=utf-8', 'not found');
        // dropped files, as on term. (receiveUpload, after the session and the Origin rule above), and served back
        if (rawPath === '/upload' && req.method === 'POST') { clearTimeout(bodyTimer); return await receiveUpload(req, res, url.searchParams.get('name')); }
        if (['GET', 'HEAD'].includes(req.method) && rawPath.startsWith('/upload/')) return await serveUpload(req, res, rawPath);
        const prefix = req.method === 'GET' && ['iframe', 'document'].includes(req.headers['sec-fetch-dest']) && ['same-origin', 'none'].includes(req.headers['sec-fetch-site']) ? ARTIFACT.exec(rawPath)?.[0] : null;
        if (prefix) return redirect(res, `${capFor(label, port, prefix, session)}${req.url}`);
        if (req.method === 'POST' && Object.hasOwn(SIGNED_POSTS, rawPath)) return signedPost(req, res, port, own, rawPath, SIGNED_POSTS[rawPath], personH, levelOf(person));
        if (req.method === 'POST' && OWNER_TURN_POSTS.has(rawPath) && isOwner(person) && !grant) return signedPost(req, res, port, own, rawPath, (k, p, d) => ownerTurnSignature(k, p, d, undefined, undefined, turnRoute ? [`route:${rawPath.slice(5)}`] : []), personH, levelOf(person));
        const termSigner = req.method === 'POST' ? termPost(p) : null;
        if (termSigner) return signedPost(req, res, port, own, p, termSigner, personH, levelOf(person), termCap(res));
        // the viewer, by its path as the kit resolves it: the box may frame it only under the wrapper's grant
        const viewer = VIEWER.test(p) || VIEWER.test(rawPath) ? { granted: wrapGranted(label, rawPath, url) } : null;
        // what the box serves, on the dashboard's read and on a viewer tab's (/api/view: it reads no /api/data)
        return proxy(req, res, { port, path: req.url, publicOrigin: own, viewer, person: personH, level: levelOf(person), grant, extra: req.method === 'GET' && (p === '/api/data' || p === '/api/view') ? { 'x-devteam-public': publicMap(port), 'x-devteam-previews': '1' } : null });
      }
      // The terminal: the gateway's copy of ttyd's page. Only its socket reaches ttyd (see upgrade).
      if (isTerm) {
        if (req.method === 'GET' && p === '/') {
          let body;
          try { body = termPage().body; } catch { return send(res, 502, 'text/plain; charset=utf-8', 'This image has no terminal page.'); }
          return send(res, 200, 'text/html; charset=utf-8', body, { 'content-security-policy': TERM_CSP, 'referrer-policy': 'no-referrer' });
        }
        if (req.method === 'GET' && p === '/token') return json(res, 200, { token: '' });
        if (req.method === 'GET' && p === '/build') { try { return json(res, 200, { build: termPage().build }); } catch { return send(res, 502, 'text/plain; charset=utf-8', 'This image has no terminal page.'); } }
        // a session, and (like every POST, above) this page's own Origin: an agent's page has neither
        if (req.method === 'POST' && p === '/upload') { clearTimeout(bodyTimer); return await receiveUpload(req, res, url.searchParams.get('name')); }
        return send(res, 404, 'text/plain', 'not found');
      }
      if (isAuth) {
        if (p === '/auth/logout' && req.method === 'POST') {
          const now = store.load();
          store.save({ ...now, sessions: now.sessions.filter((x) => x.hash !== session.hash), ...(now.peopleSessions ? { peopleSessions: now.peopleSessions.filter((x) => x.hash !== session.hash) } : {}) });
          return json(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
        }
        if (p === '/auth/people/invite' && req.method === 'POST') return await inviteRoute(req, res, who);
        if (p === '/auth/people/relink' && req.method === 'POST') return await relinkRoute(req, res, who);
        if (p === '/auth/people/list') {
          if (req.method !== 'GET') return refuse(res, 405, 'bad-request', 'the People list is read with GET');
          if (!seesPeople(person)) return refuse(res, 403, 'not-allowed', 'only the owner and admins see People');
          return json(res, 200, peopleList(store.load(), person));
        }
        if (p.startsWith('/auth/people/')) {
          const route = req.method === 'POST' && Object.hasOwn(PEOPLE_POSTS, p.slice(13)) ? PEOPLE_POSTS[p.slice(13)] : null;
          if (!route) return refuse(res, 404, 'not-found', 'no such People action');
          return await route(req, res, who);
        }
        // Each of these acts on the signed-in person's own methods only (ownMethods, removeMethod).
        // fresh_ms: how long this sign-in still counts as fresh, so the hub asks to confirm it's you
        // before trying a change that would be refused
        if (p === '/auth/method/list' && req.method === 'GET') { const now = store.load(); return json(res, 200, { methods: ownMethods(now, person), notices: noticesOf(now, person), fresh_ms: Math.max(0, (session.at ?? 0) + CHALLENGE_MS - Date.now()) }); }
        if (p === '/auth/passkeys' && req.method === 'GET') return fresh(session) ? page(res, PAGES.passkeys(ownMethods(store.load(), person).filter((m) => m.type === 'passkey').map((m) => ({ id: m.id, name: m.label, createdAt: m.added_at })), PUB)) : redirect(res, loginAt(`${PUB}/auth/passkeys`));
        if ((p.startsWith('/auth/passkeys/') || p === '/auth/method/remove') && !fresh(session)) return json(res, 403, { error: 'sign in again to change passkeys (reload this page)' });
        // the passkey row's add, after the gate and the fresh rule above (today's place and answers);
        // its finish re-checks the session, the person's role and freshness against the state as it is
        if (p === '/auth/passkeys/options' && req.method === 'POST') return flowAnswer(res, await startFlow(req, 'passkey', 'add', {}, who));
        if (p === '/auth/passkeys/verify' && req.method === 'POST') return flowAnswer(res, await finishFlow(req, 'passkey', 'add', asBody(await readJson(req)), 'POST'));
        if ((p === '/auth/method/remove' || p === '/auth/passkeys/remove') && req.method === 'POST') {
          const body = await readJson(req);
          const now = store.load();
          const held = stillHeld(now, session);
          if (!held) return json(res, 401, { error: 'your session ended; sign in again' });
          const out = removeMethod(now, held.person, body?.id, held.session);
          if (!out.next) return json(res, out.status, { error: out.error });
          store.save(out.next);
          log('a sign-in method was removed; its person\'s other sessions ended');
          return json(res, 200, { ok: true });
        }
        return send(res, 404, 'text/plain', 'not found');
      }
      // The alpha hub (alpha@1, kit-962): every raw path at or under /next, before the hub page (whose
      // match is on the parsed path, which /next/.. would reach), from the image's own verified install,
      // else the why-page; and what the hub's link reads, /alpha.json. Both behind the session, as here.
      if (['GET', 'HEAD'].includes(req.method) && (rawPath === ALPHA_BASE || rawPath.startsWith(`${ALPHA_BASE}/`))) {
        const a = alphaState(opts.env ?? env, BOX_IMAGE?.release);
        const head = { 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', ...hsts };
        if (a.why) return send(res, 200, 'text/html; charset=utf-8', alphaWhyPage(a.why, a.release), { 'content-security-policy': ALPHA_WHY_CSP, ...head });
        // a page load reads the list first, as the hub page does, so its frame-src frames a project listed a moment ago
        if (rawPath.endsWith('/') || rawPath.endsWith('.html')) await refreshWithin(1000);
        return alphaServe(a.folder, ALPHA_BASE, req, res, (route) => alphaCsp(hubCsp(), alphaHashes(a.folder, route)), head);
      }
      if (['GET', 'HEAD'].includes(req.method) && p === '/alpha.json') {
        const { on, verified, release, why } = alphaState(opts.env ?? env, BOX_IMAGE?.release);
        return json(res, 200, { on, verified, release, why });
      }
      // The box's own name: the gateway's copy of the hub page, what it needs to know, and the list.
      if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
        // a project listed a moment ago is framed at once: one shared read first, a second at most
        await refreshWithin(1000);
        return serveGatewayHub(req, res, hubPage, { csp: hubCsp(), hsts });
      }
      // The owner's wrapper of a published page, on the box's own name (ownerWrapper). Anything it
      // can't bind answers as any other unknown path here does.
      if (req.method === 'GET' && isBox && rawPath.startsWith('/w/')) {
        const wrap = ownerWrapper(rawPath);
        if (wrap) return send(res, 200, 'text/html; charset=utf-8', wrap.html, { 'content-security-policy': WRAP_CSP(wrap.origin), ...WRAP_HEAD });
        return send(res, 404, 'text/plain', 'not found');
      }
      // /box.json, box: 2: { box, terminal, project, passkeys, previews, push, image }. project is where a
      // project is (project-hosts@2), {project} its name. image is what the
      // box's image says it is (boxImage, from the image's ENV: its release and its tools' pins):
      // { release: 'vX.Y.Z' | null, tools: { name: version } } in the ENV's order, or null with neither
      // set (a laptop, an older image). Versions only. An additive change keeps box: 2.
      // role is the signed-in person's ('owner', 'admin' or 'member'); people, where the People list
      // is, for the owner and admins only, so the hub draws People for them alone.
      if (['GET', 'HEAD'].includes(req.method) && p === '/box.json') return json(res, 200, { box: 2, terminal: `${TERM}/`, project: `${pubUrl.protocol}//{project}.${NAME}${SUFFIX}/`, passkeys: `${PUB}/auth/passkeys`, previews: `${PUB}/dev/`, push: vapid().publicKey, image: BOX_IMAGE, role: roleOf(person), level: levelOf(person), ...(roleOf(person) === 'member' ? {} : { people: `${PUB}/auth/people/list` }) });
      if (req.method === 'GET' && p === '/instances.json') return instances(req, res);
      if (req.method === 'GET' && p === '/memory.json') return memory(req, res, url.searchParams);
      if (req.method === 'GET' && p === '/box-health.json') return boxHealth(req, res, url.searchParams);
      if (req.method === 'GET' && p === '/operator/threads') return operatorThreads(req, res, null, personH);
      if (req.method === 'POST' && p.startsWith('/operator/') && HUB_POSTS.includes(p.slice(10))) return operatorThreads(req, res, p.slice(10), personH);
      // a file for a thread with the operator: dropped as on an instance's name (the session and the Origin
      // rule above), and served back to the hub's own page alone, which its browser says it is
      if (req.method === 'POST' && rawPath === '/upload') { clearTimeout(bodyTimer); return await receiveUpload(req, res, url.searchParams.get('name')); }
      if (['GET', 'HEAD'].includes(req.method) && rawPath.startsWith('/upload/')) {
        if (req.headers['sec-fetch-site'] !== 'same-origin') return send(res, 403, 'text/plain; charset=utf-8', 'dropped files only to the hub\'s own page');
        return await serveUpload(req, res, rawPath);
      }
      if (req.method === 'POST' && p === '/push/subscribe') {
        const sub = pushSubscription(await readJson(req));
        if (!sub) return json(res, 400, { error: 'that is not a push subscription this box can send to' });
        // One device, one person: out of every list, then into the subscriber's, capped per person so
        // nobody can push the owner's devices off.
        const now = store.load();
        const held = stillHeld(now, session);
        if (!held) return json(res, 401, { error: 'your session ended; sign in again' });
        // moved to View while its body was read (the View rule ran at Full): no device, as the guard answers
        if (levelOf(held.person) === 'view') return json(res, 403, { error: VIEW_ANY, code: 'view-only' });
        const freed = keepSubs(now, (x) => x.endpoint !== sub.endpoint);
        store.save(withSubs(freed, held.person, [...subsOf(freed, held.person), sub].slice(-PUSH_DEVICES)));
        return json(res, 200, { ok: true });
      }
      // The hub's "is this working?": one push, to the device that asked, if it is the asker's own.
      if (req.method === 'POST' && p === '/push/test') {
        const body = await readJson(req);
        const now = store.load();
        const held = stillHeld(now, session);
        if (!held) return json(res, 401, { error: 'your session ended; sign in again' });
        const sub = subsOf(now, held.person).find((x) => x.endpoint === body?.endpoint);
        if (!sub) return json(res, 404, { error: 'this device is not subscribed: reload the hub' });
        let status;
        try { status = await sendPush(sub, PUSH_TEST); } catch (e) { return json(res, 502, { error: e.message }); }
        return status < 300 ? json(res, 200, { ok: true }) : json(res, 502, { error: `the push service answered ${status}` });
      }
      // Publishing: the gateway's own page, from the manifest it fetched itself, then a POST of what
      // that page showed (only from this page: the Origin rule above refuses any other).
      // Its pages open as a page only: another site's frame navigated here carries the cookie, and
      // would have the gateway ask an instance for up to 50 manifests each time.
      // Every preview on the box, the phone's way in: one tap from the hub, this one document only.
      if (req.method === 'GET' && (p === '/dev' || p === '/dev/')) {
        if (req.headers['sec-fetch-dest'] !== undefined && req.headers['sec-fetch-dest'] !== 'document') return send(res, 403, 'text/plain; charset=utf-8', 'open this page on its own, not in a frame');
        await refreshPreviews();
        const rows = (await Promise.all([...previews].map(async ([name, l]) => {
          // a shared port's claimants go by names of their own: each name shows its own row only
          if (l.ambiguous) return l.ambiguous.filter((c) => c.why !== 'port' || c.names.includes(name)).map((c) => {
            const others = l.ambiguous.filter((o) => o !== c).flatMap((o) => o.names ?? []);
            return { name, project: c.project, root: c.root, port: c.port, session: '', label: '', state: c.why === 'port' ? `ambiguous: ${others.join(' and ')} also ${others.length === 1 ? 'points' : 'point'} at port ${c.port}` : 'ambiguous (two instances)' };
          });
          return [{ name, project: l.project, root: l.root, port: l.port, session: l.session, label: l.label, state: (await previewHost(l.port)) ? 'answers' : 'not answering', link: `${previewOrigin(name)}/` }];
        }))).flat().sort((a, b) => a.root.localeCompare(b.root) || a.name.localeCompare(b.name));
        return page(res, PAGES.previewList(rows));
      }
      if (req.method === 'GET' && (p === '/public' || p.startsWith('/public/')) && req.headers['sec-fetch-dest'] !== undefined && req.headers['sec-fetch-dest'] !== 'document') return send(res, 403, 'text/plain; charset=utf-8', 'open this page on its own, not in a frame');
      if (req.method === 'GET' && p === '/public/publish') {
        // One proof for what the page shows; each item of the POST takes its own.
        const proved = await freshList(1000);
        const byName = url.searchParams.has('project') && !url.searchParams.has('port');
        if (byName && !proved) return send(res, 503, 'text/plain; charset=utf-8', publishBlocked(url.searchParams.get('project'), null));
        // by the project's name, or by an instance's port as an older dashboard sends it
        const named = url.searchParams.has('port') ? { port: Number(url.searchParams.get('port')) } : byName ? await projectPort(url.searchParams.get('project')) : { port: NaN };
        if (named.refused) return send(res, 409, 'text/plain; charset=utf-8', named.refused);
        const port = named.port;
        const slugs = [...new Set(url.searchParams.getAll('slug'))];
        if (!BLOCK.includes(port) || !slugs.length || slugs.length > 50 || !slugs.every((x) => LINK_ID.test(x))) return send(res, 400, 'text/plain; charset=utf-8', 'publish?project=<project>&slug=<slug>[&slug=…] (or ?port=<an instance of this box>), at most 50');
        const pub = store.load().public ?? {};
        // at most four manifests at a time: each is a node child on the instance, and Restore all asks for up to 50
        const rows = await mapPool(slugs, 4, async (slug) => {
          try {
            const m = await fetchManifest(port, slug);
            // however the instance was named, the manifest's project is judged against the proof
            const why = addressProblem(m) || publishBlocked(m.project, proved);
            if (why) throw new Error(why);
            const bound = Object.hasOwn(pub, m.project) ? pub[m.project] : null;
            const now = bound && Object.hasOwn(bound.artifacts ?? {}, slug) ? bound.artifacts[slug] : null;
            const moving = bound && bound.root !== m.root;
            // what the owner approved earlier, if this box still holds it: the only copy to compare with
            const held = now && !moving ? now : null;
            // a move takes down every other page of the old checkout: the page names them
            return { slug, m, hash: manifestHash(m), url: publicAddress(m.project, slug), held: !!held, changes: held && held.tree !== m.tree ? fileChanges(held.files, m.files) : null, state: !held ? 'not on this box' : held.tree === m.tree ? 'already public at this version' : 'an update', movedFrom: moving ? bound.root : null, others: moving ? Object.keys(bound.artifacts ?? {}).filter((x) => x !== slug).sort() : [] };
          } catch (e) { return e.private ? privateRow(port, slug, e) : { slug, error: e.message }; }
        });
        return page(res, PAGES.publish(port, rows));
      }
      if (req.method === 'POST' && p === '/public/publish') {
        const body = await readJson(req);
        const port = Number(body?.port);
        const items = Array.isArray(body?.items) ? body.items : [];
        if (!BLOCK.includes(port) || !items.length || items.length > 50 || !items.every((x) => x && typeof x.slug === 'string' && LINK_ID.test(x.slug) && typeof x.manifest === 'string' && /^[0-9a-f]{64}$/.test(x.manifest))) return json(res, 400, { error: 'publish takes { port, items: [{ slug, manifest, move, movedFrom }] }, 1 to 50 items' });
        const results = [];
        // a proof that failed stops the request: the rest get the same refusal and are not asked for
        let stopped = null;
        for (const it of items) {
          if (stopped) { results.push({ slug: it.slug, ok: false, error: stopped }); continue; }
          try { results.push({ slug: it.slug, ok: true, ...(await publishItem(port, it)) }); }
          catch (e) { results.push(e.private ? { ok: false, ...(await privateRow(port, it.slug, e)) } : { slug: it.slug, ok: false, error: e.message }); if (e.noProof) stopped = e.message; }
        }
        log(`public: ${results.map((x) => `${x.slug} ${x.ok ? 'published' : 'refused'}`).join(', ')} from instance ${port}`);
        return json(res, 200, { results });
      }
      // Taking a page down never waits on an instance: the gateway's copy goes first, then the record.
      if (req.method === 'GET' && p === '/public/unpublish') {
        const pub = store.load().public ?? {};
        const slug = url.searchParams.get('slug') ?? '';
        let port = url.searchParams.has('port') ? Number(url.searchParams.get('port')) : null;
        let project = url.searchParams.get('project');
        if (project === null && port !== null) {
          const named = Object.keys(pub).filter((n) => pub[n].port === port && Object.hasOwn(pub[n].artifacts ?? {}, slug));
          project = named.length === 1 ? named[0] : null;
        }
        if (!LINK_ID.test(slug) || (port !== null && !BLOCK.includes(port)) || !PROJECT.test(project ?? '')) return send(res, 400, 'text/plain; charset=utf-8', 'unpublish?project=<project>&slug=<slug>[&port=<instance>]');
        const a = Object.hasOwn(pub, project) && Object.hasOwn(pub[project].artifacts ?? {}, slug) ? pub[project].artifacts[slug] : null;
        if (!a) return send(res, 404, 'text/plain; charset=utf-8', `${project}/${slug} is not public on this box`);
        // by the project's name, the instance to tell is the one the list names (a shared name, none)
        if (url.searchParams.has('project') && port === null) port = (await projectPort(project)).port ?? null;
        // Never refused: a page nobody could take down is worse. Without a fresh list proving the name
        // one project's, the box can't know which instance holds the record, so it tells none.
        const proved = await freshList(1000);
        const shared = listedShared(project);
        return page(res, PAGES.unpublish({ project, slug, port: shared || !proved ? null : port, title: a.title, url: hostable(project) ? publicAddress(project, slug) : null, shared }));
      }
      if (req.method === 'POST' && p === '/public/unpublish') {
        const body = await readJson(req);
        const project = String(body?.project ?? '');
        const slug = String(body?.slug ?? '');
        const asked = body?.port === undefined || body?.port === null ? null : Number(body.port);
        if (!PROJECT.test(project) || !LINK_ID.test(slug) || (asked !== null && !BLOCK.includes(asked))) return json(res, 400, { error: 'unpublish takes { project, slug, port? }' });
        // A shared name, or no fresh list to say it isn't: only the gateway's copy comes down, and no
        // instance is told, even one sent, since the box can't know which one holds the record.
        const proved = await freshList(1000);
        const shared = listedShared(project);
        const port = shared || !proved ? null : asked;
        const root = await pstore.serial(() => {
          const now = store.load();
          const pub = { ...(now.public ?? {}) };
          const x = Object.hasOwn(pub, project) ? pub[project] : null;
          if (!x || !Object.hasOwn(x.artifacts ?? {}, slug)) return null;
          const artifacts = { ...x.artifacts };
          delete artifacts[slug];
          // the binding stays: another checkout of this name still needs "move it"
          pub[project] = { ...x, artifacts };
          store.save({ ...now, public: pub });
          // the page is down once saved; a blob the sweep can't drop is the next sweep's
          try { pstore.sweep(pub); } catch {}
          return x.root;
        });
        if (root === null) return json(res, 404, { error: `${project}/${slug} is not public on this box` });
        log(`public: ${project}/${slug} unpublished`);
        if (shared) return json(res, 200, { ok: true, recorded: false, shared: true, note: `${project}/${slug} is down. Two listed projects share that name, so it may have been the other project's page. No instance's record was written; the Library's Forget clears it.` });
        if (port === null) return json(res, 200, { ok: true, recorded: false, note: asked !== null ? 'the hub\'s list can\'t be read, so no instance\'s record was written; the Library\'s Forget clears it' : 'no instance was named, so the record wasn\'t written; the Library\'s Forget clears it' });
        try { await recordUnpublish(port, project, root, slug); return json(res, 200, { ok: true, recorded: true, note: null }); }
        catch (e) { return json(res, 200, { ok: true, recorded: false, note: `${e.message}; the Library's Forget clears it` }); }
      }
      if (req.method === 'GET' && (p === '/public' || p === '/public/')) return page(res, PAGES.publicList(store.load().public ?? {}, (n, s) => (hostable(n) ? publicAddress(n, s) : null)));
      // page-seam@1: a file of the hub's own (none at main), before the 404
      if (req.method === 'GET' && serveGatewayAsset(req, res, hubPage, { csp: hubCsp(), hsts })) return;
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      if (res.headersSent) return res.destroy();
      return json(res, e?.unreadable ? 503 : 400, { error: String(e?.message ?? e) });
    }
  });

  // A stuffed cookie jar (any page on an instance's name can write cookies for the whole box) would
  // otherwise answer 431 on every name, sign-in included, for good. Clearing the jar costs a sign-in.
  server.on('clientError', (e, socket) => {
    if (e.code !== 'HPE_HEADER_OVERFLOW') return socket.destroy();
    const body = 'Too many cookies; cleared. Reload to sign in.';
    socket.end(`HTTP/1.1 431 Request Header Fields Too Large\r\nclear-site-data: "cookies"\r\ncontent-type: text/plain\r\nconnection: close\r\ncontent-length: ${body.length}\r\n\r\n${body}`);
  });

  // The head of an upstream's answer to an upgrade, its headers under the same rules as any response.
  // A lone CR is refused: a browser may read it as a line break where this parse didn't.
  const previewHandshake = (head, own, port) => {
    if (/\r(?!\n)/.test(head)) return null;
    const [status, ...rows] = head.split(/\r?\n/);
    if (!/^HTTP\/1\.[01] \d{3}/.test(status)) return null;
    const parsed = {};
    let last = null;
    for (const row of rows) {
      // a folded continuation belongs to the header it follows, dropped with it if that is
      if (/^[ \t]/.test(row)) { if (last) parsed[last] = [].concat(parsed[last]).map((v, i, all) => (i === all.length - 1 ? `${v} ${row.trim()}` : v)); continue; }
      const i = row.indexOf(':');
      if (i < 1) { last = null; continue; }
      const k = row.slice(0, i).trim().toLowerCase();
      const v = row.slice(i + 1).trim();
      last = k;
      if (k === 'set-cookie') (parsed[k] ??= []).push(v);
      else parsed[k] = parsed[k] === undefined ? v : `${parsed[k]}, ${v}`;
    }
    const out = downstreamHeaders(parsed, null, own, port);
    const is101 = / 101\b/.test(status);
    const lines = [status, `connection: ${is101 ? 'Upgrade' : 'close'}`];
    for (const [k, v] of Object.entries(out)) for (const one of [].concat(v)) lines.push(`${k}: ${one}`);
    return lines.join('\r\n');
  };
  // A preview's sockets (HMR, mostly): the checks an instance's request gets, a cap per name so a
  // client's reconnect loop can't exhaust the gateway, and the terminal's raw relay. No hub refresh on
  // a miss: the page that opened the socket already made one.
  const PREVIEW_SOCKETS = 32;
  const previewSockets = new Map();
  // Every relayed socket (the terminal's and each preview's) by the person whose session opened it:
  // their row's id, or null for the stand-in owner. Added the moment the handshake's session check
  // passes, before anything is awaited, so a removal at any point after closes it.
  const heldSockets = new Map();
  const holdSocket = (socket, person) => {
    heldSockets.set(socket, { person: person?.id ?? null });
    socket.once('close', () => heldSockets.delete(socket));
  };
  const dropPerson = (id) => { for (const [sock, holder] of heldSockets) if (holder.person === id) sock.destroy(); };
  // A /presence or /canvas socket (presence@1 §2, canvas@1 §3) lives no longer than its session, at the level it opened with.
  // Looked at after every write (sign-out, removal, a level or role change), at the session's own end,
  // and each second while any is open, for a write by another process (devteam-reclaim). A state that
  // can't be read ends them all: the page tries again.
  const PRESENCE_POLL_MS = 1000;
  let presencePoll = null;
  const presenceOpen = () => [...heldSockets].filter(([, h]) => h.session);
  const endPresence = () => {
    const open = presenceOpen();
    if (!open.length) { clearInterval(presencePoll); presencePoll = null; return; }
    let s = null;
    try { s = store.load(); } catch {}
    for (const [sock, h] of open) {
      let now = null;
      try { now = s ? stillHeld(s, h.session) : null; } catch {}
      if (!now || (now.person.id ?? null) !== h.person || levelOf(now.person) !== h.level) sock.destroy();
    }
  };
  afterSave = endPresence;
  const holdPresence = (socket, { session, person }) => {
    holdSocket(socket, person);
    heldSockets.set(socket, { person: person?.id ?? null, session, level: levelOf(person) });
    // The session's end, by the wall clock its liveness is read by (liveSession). A timer runs on the
    // monotonic clock and can fire a little before the wall clock gets there, while the session still
    // reads live: it is then set again for what is left, so an early timer never leaves the close to
    // the next poll (kit-927).
    let end = null;
    const atEnd = () => {
      const left = session.expires - Date.now();
      if (left > 0) { end = setTimeout(atEnd, Math.min(left + 1, 2 ** 31 - 1)); end.unref(); return; }
      endPresence();
    };
    end = setTimeout(atEnd, Math.min(Math.max(session.expires - Date.now(), 0) + 1, 2 ** 31 - 1));
    end.unref();
    socket.once('close', () => clearTimeout(end));
    if (!presencePoll) { presencePoll = setInterval(endPresence, PRESENCE_POLL_MS); presencePoll.unref(); }
  };
  // The supervisor's browser view (the preview the hub labels so): whoever opens it drives the
  // owner's signed-in browser, so it is the owner's alone, under any name its port is listed by.
  const ownerOnlyPreview = (name) => {
    const link = previews.get(name);
    if (!link || link.ambiguous) return false;
    return browserPorts.has(link.port);
  };
  // A refusal, and the socket gone a second later even if the browser keeps its half open or sends on.
  const endUpgrade = (socket, code, msg) => {
    socket.on('error', () => {});
    socket.end(`HTTP/1.1 ${code} ${msg}\r\nconnection: close\r\ncontent-length: 0\r\n\r\n`);
    socket.resume();
    const t = setTimeout(() => socket.destroy(), 1000);
    t.unref();
    socket.once('close', () => clearTimeout(t));
  };
  // An upgrade, forwarded on a raw socket. extra: headers the gateway sets over the browser's.
  // answerMs: how long the upstream has to answer (0: no limit). only101: any other answer is told by
  // its status alone and both sides end, and nothing of the browser's goes on before a 101: a server
  // with no such socket (an older kit) would read what came next as requests the gateway never saw.
  const relayUpgrade = (req, socket, head, { port, host, own, loopbackHost, extra = null, answerMs = 0, only101 = false, keepAuth = false }) => {
    // each side's pipe listens to both: more than Node's 10 without any leak
    socket.setMaxListeners(20);
    const up = net.connect(port, host);
    const late = answerMs ? setTimeout(() => socket.destroy(), answerMs) : null;
    late?.unref();
    socket.once('close', () => clearTimeout(late));
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
    socket.on('close', () => up.destroy());
    up.once('close', () => socket.destroy());
    up.on('connect', () => {
      if (socket.destroyed) return up.destroy();
      const h = { ...upstreamHeaders(req, port, own, { loopbackHost, keepAuth }), ...extra };
      h.connection = 'Upgrade';
      h.upgrade = req.headers.upgrade;
      const lines = [`GET ${req.url} HTTP/1.1`, ...Object.entries(h).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)];
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length && !only101) up.write(head);
      // The handshake's answer gets the rules any response does (cookies above all): held until its
      // headers are whole, then relayed, so a Set-Cookie on a 101 can't shadow anything either.
      let held = Buffer.alloc(0);
      const onHead = (chunk) => {
        held = Buffer.concat([held, chunk]);
        const text = held.toString('latin1');
        const end = /\r?\n\r?\n/.exec(text);
        if (!end) { if (held.length > 64 * 1024) { up.destroy(); socket.destroy(); } return; }
        up.off('data', onHead);
        clearTimeout(late);
        const status = /^HTTP\/1\.[01] (\d{3})(?: |\r|\n|$)/.exec(text)?.[1];
        if (only101 && status !== '101') {
          up.removeAllListeners('close');
          up.destroy();
          return endUpgrade(socket, status && status >= '400' ? status : '502', 'Refused');
        }
        const filtered = previewHandshake(text.slice(0, end.index), own, port);
        if (!filtered) { up.destroy(); socket.destroy(); return; }
        socket.write(Buffer.from(`${filtered}\r\n\r\n`, 'latin1'));
        if (only101 && head?.length) up.write(head);
        const rest = held.subarray(end.index + end[0].length);
        if (rest.length) socket.write(rest);
        pipeQuiet(up, socket);
        pipeQuiet(socket, up);
      };
      up.on('data', onHead);
      return undefined;
    });
    return undefined;
  };
  const previewUpgrade = async (req, socket, head, name, refuse) => {
    const own = previewOrigin(name);
    if (req.headers.origin !== own) return refuse(403, 'Forbidden');
    let who = null;
    try { who = store.load().passkeys.length ? sessionOf(req) : null; } catch { return refuse(503, 'Service Unavailable'); }
    if (!who) return refuse(401, 'Unauthorized');
    if (who.person?.level === 'view') return refuse(403, 'Forbidden');
    if (!isOwner(who.person) && ownerOnlyPreview(name)) return refuse(403, 'Forbidden');
    holdSocket(socket, who.person);
    const link = previews.get(name);
    // a project's name that has the form of a preview's: no socket of its but /presence and /canvas
    if (!link && projects.has(name)) return refuse(421, 'Misdirected Request');
    if (!req.url.startsWith('/') || req.url.startsWith('//')) return refuse(400, 'Bad Request');
    if (!link || link.ambiguous) return refuse(503, 'Service Unavailable');
    const open = previewSockets.get(name) ?? new Set();
    if (open.size >= PREVIEW_SOCKETS) return refuse(429, 'Too Many Requests');
    const host = await previewHost(link.port);
    if (socket.destroyed) return undefined;
    if (!host) return refuse(503, 'Service Unavailable');
    if (open.size >= PREVIEW_SOCKETS) return refuse(429, 'Too Many Requests');
    previewSockets.set(name, open);
    open.add(socket);
    const drop = () => { open.delete(socket); if (!open.size && previewSockets.get(name) === open) previewSockets.delete(name); };
    socket.once('close', drop);
    return relayUpgrade(req, socket, head, { port: link.port, host, own, loopbackHost: 'localhost', keepAuth: true });
  };
  // A page's presence socket (presence@1 §2), on a project's name or the box's own, or its canvas
  // socket (canvas@1 §3, the same handshake), on a project's name alone: that name's Origin
  // (an artifact frame's is null), a session, at any level, and the person and level the gateway says.
  // Project and preview names share a form, so the list decides, once there is a session.
  const PRESENCE_ANSWER_MS = opts.presenceAnswerMs ?? 10000; // only a test shortens it
  const presenceUpgrade = async (req, socket, head, label, refuse) => {
    const own = label ? projectOrigin(label) : PUB;
    if (req.headers.origin !== own) return refuse(403, 'Forbidden');
    let who = null;
    try { who = store.load().passkeys.length ? sessionOf(req) : null; } catch { return refuse(503, 'Service Unavailable'); }
    if (!who) return refuse(401, 'Unauthorized');
    const person = personHeader(who.person);
    if (person === false) return refuse(500, 'Internal Server Error');
    holdPresence(socket, who);
    socket.on('error', () => socket.destroy());
    let port = HUB_PORT;
    if (label) {
      let found = resolveLabel(label);
      if (!found) { await refreshWithin(1000); found = resolveLabel(label); }
      if (socket.destroyed) return undefined;
      if (!found?.port) return previewOf(req.headers.host) && !found?.shared ? previewUpgrade(req, socket, head, label, refuse) : refuse(421, 'Misdirected Request');
      port = found.port;
    }
    return relayUpgrade(req, socket, head, { port, host: '127.0.0.1', own, loopbackHost: '127.0.0.1', extra: person ? { 'x-devteam-person': person, 'x-devteam-level': levelOf(who.person) } : null, answerMs: PRESENCE_ANSWER_MS, only101: true });
  };
  // The terminal's WebSocket, on the terminal's name, its Origin, a session; any preview's; presence; and a canvas.
  server.on('upgrade', (req, socket, head) => {
    const refuse = (code, msg) => endUpgrade(socket, code, msg);
    const label = labelOf(req.headers.host);
    // hub-grant@1 §8: no socket takes a token in this version, and none of this gateway's is forwarded
    // anywhere; a preview's own Authorization still reaches it, with a session
    const qs = req.url.indexOf('?');
    try { if (qs >= 0 && ourQuery(req.url.slice(qs))) return refuse(400, 'Bad Request'); } catch { return refuse(503, 'Service Unavailable'); }
    if (authsOf(req).length) {
      let no;
      try { no = authsOf(req).some(ourToken) || req.headers.host === pubUrl.host || (label && !(store.load().passkeys.length && sessionOf(req) && resolveLabel(label)?.preview)); } catch { return refuse(503, 'Service Unavailable'); }
      if (no) return refuse(400, 'Bad Request');
    }
    // the path exactly as sent, less a query, as the relay reads it: only /presence is /presence, and
    // only /canvas is /canvas (canvas@1 §3), which a project's dashboard serves and the hub doesn't
    const route = req.method === 'GET' ? req.url.split('?')[0] : null;
    if ((route === '/presence' && (label || req.headers.host === pubUrl.host)) || (route === '/canvas' && label)) return presenceUpgrade(req, socket, head, label, refuse).catch(() => socket.destroy());
    const pv = previewOf(req.headers.host);
    if (pv) return previewUpgrade(req, socket, head, pv, refuse).catch(() => socket.destroy());
    if (req.headers.host !== termHost) return refuse(421, 'Misdirected Request');
    if (req.headers.origin !== TERM) return refuse(403, 'Forbidden');
    let who = null;
    try { who = store.load().passkeys.length ? sessionOf(req) : null; } catch { return refuse(503, 'Service Unavailable'); }
    if (!who) return refuse(401, 'Unauthorized');
    if (who.person?.level === 'view') return refuse(403, 'Forbidden');
    holdSocket(socket, who.person);
    let p;
    try { p = new URL(req.url, PUB); } catch { return refuse(400, 'Bad Request'); }
    if (!req.url.startsWith('/') || p.pathname !== '/ws') return refuse(404, 'Not Found');
    const up = net.connect(ttydPort, '127.0.0.1');
    up.on('error', () => socket.destroy());
    socket.on('error', () => up.destroy());
    socket.on('close', () => up.destroy());
    up.on('connect', () => {
      if (socket.destroyed) return up.destroy();
      const h = upstreamHeaders(req, ttydPort, null, { keepAuth: true });
      delete h.origin;
      h.connection = 'Upgrade';
      h.upgrade = req.headers.upgrade;
      const lines = [`GET ${p.pathname}${p.search} HTTP/1.1`, ...Object.entries(h).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`)];
      up.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length) up.write(head);
      pipeQuiet(up, socket);
      pipeQuiet(socket, up);
    });
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.requestTimeout = REQUEST_MS;
  return { server, publicUrl: PUB, hubGrant, pollPush, sweepUploads, previewOf, safeNext, wrapGrant, threadPublicKey: () => threadKey(store).publicKey };
}

// --- the gateway's own pages -------------------------------------------------------------------
const STYLE = `<style>
:root{color-scheme:light dark;--bg:#fafafa;--fg:#171717;--fg2:#666;--line:#e5e5e5;--btn:#171717;--btnfg:#fff;--red:#cb2a2f}
@media (prefers-color-scheme:dark){:root{--bg:#000;--fg:#ededed;--fg2:#a1a1a1;--line:#2e2e2e;--btn:#ededed;--btnfg:#000;--red:#ff6166}}
html{touch-action:manipulation}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}
main{max-width:440px;margin:12vh auto;padding:0 16px}h1{font-size:20px;margin:0 0 8px}p{color:var(--fg2)}
button{font:inherit;padding:8px 14px;border-radius:8px;border:1px solid var(--btn);background:var(--btn);color:var(--btnfg);cursor:pointer}
button.quiet{background:none;color:var(--fg);border-color:var(--line)}input{font:inherit;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:none;color:var(--fg);width:100%;box-sizing:border-box;margin:8px 0}
#err{color:var(--red)}li{margin:6px 0;display:flex;gap:8px;align-items:center;justify-content:space-between}ul{padding:0;list-style:none}a{color:inherit}
li.pub{display:block;padding:8px 0;border-bottom:1px solid var(--line)}li.pub.private{opacity:.55}li.pub small,li.pub code,li.pub span{display:block;color:var(--fg2);overflow-wrap:anywhere}
.files{max-height:14em;overflow:auto;margin:4px 0;font:12px/1.5 ui-monospace,monospace;color:var(--fg2);overflow-wrap:anywhere}li.pub .files small{display:inline}
</style>`;
// The browser half of a ceremony: base64url in JSON both ways.
const CLIENT = `<script>
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
const b = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const s = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
const err = (m) => { document.getElementById('err').textContent = m || ''; };
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
async function create(optionsUrl, verifyUrl, extra) {
  const o = await post(optionsUrl, extra);
  o.challenge = b(o.challenge); o.user.id = b(o.user.id);
  o.excludeCredentials = o.excludeCredentials.map((c) => ({ ...c, id: b(c.id) }));
  const c = await navigator.credentials.create({ publicKey: o });
  return post(verifyUrl, { ...extra, rawId: s(c.rawId), clientDataJSON: s(c.response.clientDataJSON), attestationObject: s(c.response.attestationObject) });
}
async function signIn() {
  const o = await post('/auth/login/options');
  o.challenge = b(o.challenge);
  const c = await navigator.credentials.get({ publicKey: o });
  return post('/auth/login/verify', { rawId: s(c.rawId), clientDataJSON: s(c.response.clientDataJSON), authenticatorData: s(c.response.authenticatorData), signature: s(c.response.signature), userHandle: c.response.userHandle ? s(c.response.userHandle) : null });
}
const run = (f) => async () => { err(); try { await f(); } catch (e) { err(e.name === 'NotAllowedError' ? 'Cancelled, or the passkey was not allowed.' : e.message); } };
</script>`;
// ttyd's page has no OSC 52, how tmux and a program in it (Claude Code's fullscreen) put text on
// the clipboard. This adds it, to write only (a request to read is ignored), and only just after
// the owner clicked or typed here, so what an agent prints can't quietly replace the clipboard.
const TERM_CLIPBOARD = Buffer.from(`<script>(() => {
  let at = 0;
  for (const e of ['mouseup', 'keydown']) addEventListener(e, () => { at = Date.now(); }, true);
  const hook = setInterval(() => {
    const t = window.term;
    if (!t || !t.parser) return;
    clearInterval(hook);
    t.parser.registerOscHandler(52, (d) => {
      const b64 = d.slice(d.indexOf(';') + 1);
      if (b64 && b64 !== '?' && Date.now() - at < 3000) {
        try { navigator.clipboard.writeText(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).catch(() => {}); } catch {}
      }
      return true;
    });
  }, 100);
})();</script>`);
// A phone's swipe doesn't scroll tmux: xterm.js sends tmux a mouse wheel, but nothing for a touch, and
// tmux's history isn't in xterm's own scrollback. This turns a one-finger vertical swipe into wheel
// steps on the terminal, which tmux (mouse on) reads as scrolling its history. Taps are left alone.
const TERM_TOUCH = Buffer.from(`<script>(() => {
  // y follows the finger; y0 is where it touched down, and every wheel step of the gesture goes there,
  // kept off the last rows: tmux's status bar is the bottom row, and a wheel on it switches windows
  let y = null, y0 = null, acc = 0;
  const STEP = 18;
  addEventListener('touchstart', (e) => { y = y0 = e.touches.length === 1 ? e.touches[0].clientY : null; acc = 0; }, { passive: true, capture: true });
  addEventListener('touchmove', (e) => {
    if (y === null || e.touches.length !== 1) return;
    const t = document.querySelector('.xterm-screen');
    if (!t) return;
    const ny = e.touches[0].clientY;
    acc += y - ny;
    y = ny;
    const r = t.getBoundingClientRect();
    const row = document.querySelector('.xterm-rows > div')?.getBoundingClientRect().height || 20;
    const at = Math.min(Math.max(y0, r.top + row / 2), r.bottom - 2 * row);
    while (Math.abs(acc) >= STEP) {
      const d = acc > 0 ? STEP : -STEP;
      acc -= d;
      t.dispatchEvent(new WheelEvent('wheel', { deltaY: d, deltaMode: 0, clientX: r.left + r.width / 2, clientY: at, bubbles: true, cancelable: true }));
    }
    e.preventDefault();
  }, { passive: false, capture: true });
  addEventListener('touchend', () => { y = null; }, { capture: true });
})();</script>`);
// ttyd's page drops what's typed or pasted while its socket is down, and gives no sign. So this
// goes in ahead of its bundle, to note the socket it opens; a paste then waits for a live one.
// ttyd reconnects without loading the page again, so a tab left open through a deploy keeps the
// old page, and whatever a new one adds never reaches it. So when its socket closes or comes back
// this asks which page is current and, if it has changed, loads it: tmux redraws the screen, as it
// does on a reconnect. It keeps asking while the box is away: ttyd tries once, then waits for Enter.
// Not while a dropped file is on its way or waiting to paste, once per page (one that still comes
// back old can't loop), and past ttyd's "leave site?" prompt, which is for the owner's own leaving.
const TERM_SOCKET = `<script>(() => {
  const BUILD = '@@BUILD@@';
  let opens = 0;
  let reloading = false;
  addEventListener('beforeunload', (e) => { if (reloading) e.stopImmediatePropagation(); }, true);
  const reload = () => {
    if (window.devteamDropBusy && window.devteamDropBusy()) return void setTimeout(reload, 1000);
    reloading = true;
    location.reload();
  };
  const checkBuild = async () => {
    const r = await fetch('/build', { cache: 'no-store' });
    if (r.status >= 500) throw new Error('the box is away');
    const build = r.ok ? (await r.json()).build : null;
    if (!build || build === BUILD) return;
    try {
      if (sessionStorage.getItem('devteam-term-reloaded') === build) return;
      sessionStorage.setItem('devteam-term-reloaded', build);
    } catch { return; }
    reload();
  };
  let asking = false;
  const watchBuild = async () => {
    if (asking) return;
    asking = true;
    for (let i = 0; i < 200; i++) {
      try { await checkBuild(); break; } catch {}
      await new Promise((r) => setTimeout(r, 3000));
    }
    asking = false;
  };
  window.WebSocket = new Proxy(window.WebSocket, { construct(T, args, nt) {
    const socket = Reflect.construct(T, args, nt);
    const live = { socket, at: 0 };
    window.devteamTermSocket = live;
    socket.addEventListener('open', () => {
      live.at = Date.now();
      if (++opens > 1) watchBuild();
    });
    socket.addEventListener('close', () => { watchBuild(); });
    return socket;
  } });
})();</script>`;
const withSocketWatch = (html, watch) => {
  const at = html.indexOf('<head>');
  return at < 0 ? html : Buffer.concat([html.subarray(0, at + 6), watch, html.subarray(at + 6)]);
};
// ⌘⌥← and ⌘⌥→ (on a Mac; Ctrl+Alt+←/→ elsewhere) move to the previous or next tmux window, as they
// move between tabs elsewhere. The terminal types them as Ctrl+Alt+Shift+←/→ (xterm's \e[1;8D and
// \e[1;8C), which the box's .tmux.conf binds to previous-window and next-window: no shell or agent
// uses that chord, and tmux needs no prefix for it. On a Mac nothing is lost: terminal programs don't
// use ⌘⌥←/→. Off a Mac, Ctrl+Alt+←/→ is taken from the pane: emacs -nw's C-M-left/right (sexp
// movement) and any readline or vim binding of \e[1;7D/\e[1;7C no longer reach it, and on Windows
// AltGr+←/→ (which reports Ctrl+Alt) is caught too; Ctrl+Alt+Shift+←/→ itself still reaches tmux.
// A browser or desktop that keeps the chord for its own tabs or workspaces takes it before the page,
// and is left to; nothing else is caught.
const TERM_KEYS = Buffer.from(`<script>(() => {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (!e.altKey || e.shiftKey || !(mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) return;
    if (!window.term || typeof window.term.input !== 'function') return;
    e.preventDefault();
    e.stopPropagation();
    window.term.input(e.key === 'ArrowLeft' ? '\\x1b[1;8D' : '\\x1b[1;8C');
  }, { capture: true });
})();</script>`);
// A native terminal pastes the path of a file dropped on it, and Claude Code picks it up from
// there. So does this: each file goes to the box first, and then its path goes in by term.paste,
// bracketed like any paste when the program in the pane has asked for that, to the focused pane.
// No Enter, so the owner can add to the message. The drop is the owner's own act, on their page.
const termDrop = (uploadMax) => Buffer.from(`<script>(() => {
  const MAX = ${uploadMax};
  const shellQuote = ${shellQuote};
  const dropPaste = ${dropPaste};
  const isDropImage = ${isDropImage};
  const dropSpace = ${dropSpace};
  const dropNote = ${dropNote};
  // ttyd is attached and tmux has redrawn (bracketed paste back on) a moment after a socket opens
  const SETTLE_MS = 1500;
  const box = (css) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;z-index:10000;font:14px system-ui,sans-serif;display:none;' + css; document.documentElement.appendChild(d); return d; };
  const veil = box('inset:0;align-items:center;justify-content:center;background:rgba(0,0,0,.6);color:#fff;border:2px dashed #fff;box-sizing:border-box;pointer-events:none');
  veil.id = 'devteam-drop-veil';
  veil.textContent = 'Drop to send to the box';
  const note = box('right:12px;bottom:12px;max-width:70%;padding:8px 12px;border-radius:6px;background:#222;color:#eee;white-space:pre-wrap;cursor:pointer');
  note.id = 'devteam-drop-note';
  note.onclick = () => { note.style.display = 'none'; };
  const say = (text, bad) => {
    note.textContent = text;
    note.style.background = bad ? '#b3261e' : '#222';
    note.style.display = 'block';
  };
  const send = (file, label) => new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/upload?name=' + encodeURIComponent(file.name));
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) say(label + ' ' + Math.round(100 * e.loaded / (e.total || 1)) + '%'); };
    x.onload = () => {
      let j = {};
      try { j = JSON.parse(x.responseText); } catch {}
      if (x.status === 200 && j.path) done(j.path); else fail(new Error(j.error || x.responseText || 'the box answered ' + x.status));
    };
    x.onerror = () => fail(new Error('the upload was refused or cut off'));
    x.send(file);
  });
  // Safari reads HEIC, so an iPhone photo can go as a JPEG, which Claude Code attaches. Elsewhere
  // (Chrome can't decode it) the original goes, and arrives as a path.
  const toJpeg = async (file) => {
    if (!/\\.hei[cf]$/i.test(file.name) && !/^image\\/hei[cf]/i.test(file.type)) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      return blob ? new File([blob], file.name.replace(/\\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
    } catch { return file; }
  };
  // A paste's image: the kinds Claude Code attaches go as they are, any other is redrawn as a PNG here.
  const ASIS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
  const toPng = async (file) => {
    if (Object.hasOwn(ASIS, file.type)) return file;
    let blob = null;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      bitmap.close();
      blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    } catch {}
    if (!blob) throw Object.assign(new Error("That image can't be read here. Save it and drop the file."), { whole: true });
    return new File([blob], file.name.replace(/\\.[^.]*$/, '') + '.png', { type: 'image/png' });
  };
  // Stored but not yet pasted. Tried again until the terminal is back, and on screen until then.
  let waiting = [];
  let verb = 'Sent';
  let trouble = [];
  let active = 0;
  window.devteamDropBusy = () => active > 0 || waiting.length > 0;
  const ready = () => {
    const live = window.devteamTermSocket;
    return Boolean(window.term && window.term.paste && live && live.socket.readyState === 1 && live.at && Date.now() - live.at >= SETTLE_MS);
  };
  const flush = () => {
    if (!waiting.length || !ready()) return false;
    const paths = waiting;
    waiting = [];
    window.term.paste(dropPaste(paths));
    if (dropSpace(paths)) window.term.input(' ');
    window.term.focus();
    say(trouble.concat(dropNote(paths, verb)).join('\\n'), trouble.length > 0);
    trouble = [];
    return true;
  };
  setInterval(flush, 500);
  const take = async (picks, skipped) => {
    const paths = [];
    const failed = skipped ? [skipped] : [];
    for (const [i, p] of picks.entries()) {
      const name = p.file ? p.file.name : 'that item';
      try {
        if (!p.file || p.dir) throw new Error('is a folder: zip it and drop that');
        if (p.file.size > MAX) throw new Error('is over the ' + Math.floor(MAX / 1048576) + ' MB limit');
        const label = (picks.length > 1 ? (i + 1) + '/' + picks.length + ' ' : '') + name;
        say(label + ' 0%');
        paths.push(await send(await (p.pasted ? toPng : toJpeg)(p.file), label));
      } catch (e) { failed.push(e.whole ? e.message : name + ': ' + e.message); }
    }
    trouble = failed;
    // a drop and a paste waiting together are told as a drop
    if (paths.length) verb = picks[0].pasted && (!waiting.length || verb === 'Pasted') ? 'Pasted' : 'Sent';
    waiting.push(...paths);
    if (flush()) return;
    if (waiting.length) say(trouble.concat('terminal not connected: stored at ' + dropPaste(waiting) + '\\nIt pastes when the terminal reconnects.').join('\\n'), true);
    else if (trouble.length) { say(trouble.join('\\n'), true); trouble = []; }
  };
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
  let hide = 0;
  let queue = Promise.resolve();
  const enqueue = (picks, skipped) => {
    active++;
    queue = queue.then(() => take(picks, skipped)).catch((err) => say(String(err && err.message || err), true)).finally(() => { active--; });
  };
  addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    veil.style.display = 'flex';
    clearTimeout(hide);
    hide = setTimeout(() => { veil.style.display = 'none'; }, 500);
  }, true);
  addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    clearTimeout(hide);
    veil.style.display = 'none';
    // only while the event lasts: the list is empty afterwards
    const picks = Array.from(e.dataTransfer.items).filter((i) => i.kind === 'file').map((i) => { const entry = i.webkitGetAsEntry && i.webkitGetAsEntry(); return { file: i.getAsFile(), dir: Boolean(entry && entry.isDirectory) }; });
    enqueue(picks);
  }, true);
  // --- a pasted image: only in the owner's own paste, and never in place of text ---
  const IMAGES_ONLY = 'Only images paste here. Drop other files instead.';
  // The text of a paste that only names its files: a copied image's address, or a copied file's name.
  // Browsers and apps wrap a copied image's HTML differently (Slack's <span>, Google Docs' <b id="docs-internal-guid-…">),
  // so it is judged by the text a reader would see in its body: none, and the image is the paste (kit-1583).
  const onlyNames = (text, html, files) => {
    const line = text.replace(/[\\r\\n]+$/, '');
    // the HTML first, even with no text, as the text box judges it (kit-1445's ruling)
    if (html) {
      const body = new DOMParser().parseFromString(html, 'text/html').body;
      // what a <style>, <script> or <template> holds is never shown
      for (const e of body.querySelectorAll('style, script, template, noscript, title')) e.remove();
      // a table is a spreadsheet's cells, never the image, even one holding only an <img> (P1, kit-1445's D1 order)
      if (body.querySelector('table')) return false;
      if (body.textContent.trim()) return false;
    }
    // blanks, and U+FFFC (where a rich text copy had its attachment), name nothing (kit-1583)
    if (!/[^\\s\\uFFFC]/.test(line)) return true;
    // every line break there is, not only the ones a browser writes
    if (/[\\r\\n\\v\\f\\x85\\u2028\\u2029]/.test(line)) return false;
    // wholly an address, a file's own name or a path ending in it, an absolute path to an image with spaces allowed
    // (a screenshot tool's: ~/, /<folder>/ or C:\\, kit-1583), or one word ending in an image's extension: words that
    // only end in a name or an extension ("see the logo") are real text (kit-691's D1, the text box's rule)
    return /^(https?|file|data):\\S+$/i.test(line)
      || files.some((f) => f.name && (line === f.name || line.endsWith('/' + f.name) || line.endsWith('\\\\' + f.name)))
      || /^(?:~[/\\\\]|\\/[^/\\\\]+\\/|[A-Za-z]:\\\\)(?:[^/\\\\]+[/\\\\])*[^/\\\\]+\\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(line)
      || /^\\S+\\.(png|jpe?g|gif|webp|heic|tiff?|bmp)$/i.test(line);
  };
  const pastedName = (file, at) => {
    if (file.name && !/^image\\.[a-z0-9]+$/i.test(file.name)) return file;
    const two = (n) => String(n).padStart(2, '0');
    const stamp = at.getFullYear() + two(at.getMonth() + 1) + two(at.getDate()) + '-' + two(at.getHours()) + two(at.getMinutes()) + two(at.getSeconds());
    return new File([file], 'pasted-' + stamp + '.' + (Object.hasOwn(ASIS, file.type) ? ASIS[file.type] : 'png'), { type: file.type });
  };
  addEventListener('paste', (e) => {
    const data = e.clipboardData;
    const files = data ? Array.from(data.files) : [];
    if (!files.length || !onlyNames(data.getData('text/plain'), data.getData('text/html'), files)) return;
    // before xterm.js, which would type the clipboard's text
    e.preventDefault();
    e.stopImmediatePropagation();
    const images = files.filter((f) => /^image\\//i.test(f.type));
    if (!images.length) return void enqueue([], IMAGES_ONLY);
    const at = new Date();
    enqueue(images.map((f) => ({ file: pastedName(f, at), dir: false, pasted: true })), images.length < files.length ? IMAGES_ONLY : '');
  }, true);
  // Off a Mac, xterm.js types Ctrl+V as ^V and prevents the browser's paste, so Ctrl+V never reaches it.
  // keyCode follows the keyboard's layout, as the browser's own shortcut does. On a Mac, Cmd+V pastes
  // and Ctrl+V stays ^V. Shift+Insert needs nothing: xterm.js neither types nor prevents it.
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  addEventListener('keydown', (e) => {
    if (mac || e.altKey || e.metaKey) return;
    if (e.ctrlKey && e.keyCode === 86) e.stopPropagation();
  }, true);
})();</script>`);
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const jsonIn = (x) => JSON.stringify(x).replace(/</g, '\\u003c');
const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
// JSON as a header value: a header carries only Latin-1, so everything past ~ is escaped.
const asciiJson = (v) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
// What a new version changes against the copy the box serves: each file added or changed, by name, and those removed.
const fileChanges = (old, files) => {
  const before = old ?? {};
  const marks = new Map();
  for (const [rel, f] of Object.entries(files)) {
    if (!Object.hasOwn(before, rel)) marks.set(rel, 'new');
    else if (before[rel].sha256 !== f.sha256) marks.set(rel, 'changed');
  }
  return { marks, removed: Object.keys(before).filter((rel) => !Object.hasOwn(files, rel)).sort() };
};
const treeShort = (t) => String(t).slice(0, 12);
// The files going up, by name: a title can say one thing while the folder holds another.
const publishFiles = (r) => {
  const line = (rel, mark, size) => `<div>${mark ? `<b>${mark}</b> ` : ''}${esc(rel)}${size === null ? '' : ` <small>${esc(fmtSize(size))}</small>`}</div>`;
  return `<div class="files">${Object.entries(r.m.files).map(([rel, f]) => line(rel, r.changes?.marks.get(rel), f.size)).join('')}${(r.changes?.removed ?? []).map((rel) => line(rel, 'removed', null)).join('')}</div>`;
};
// Why an item is ticked or not, in words that claim only what the gateway knows. The log is the
// instance's to report and can be forged, so it is quoted, never relied on.
const publishNote = (r) => {
  if (r.changes) {
    const marks = [...r.changes.marks.values()];
    return `This replaces the copy this box serves: ${marks.filter((x) => x === 'changed').length} changed, ${marks.filter((x) => x === 'new').length} new, ${r.changes.removed.length} removed.`;
  }
  if (r.held) return '';
  const said = r.m.recorded;
  const day = said && esc(said.at.slice(0, 10));
  const why = !said ? 'This instance\'s log records no publish of it.'
    : said.tree === r.m.tree ? `This instance's log says it was published on ${day} at this same version; a log can be forged, so check the files.`
      : `This instance's log says it was published on ${day} at tree ${esc(treeShort(said.tree))}. This is tree ${esc(treeShort(r.m.tree))}, what main holds now, so it is not that version, and the box can't show what changed.`;
  return `Not ticked, because ${r.movedFrom ? 'this box\'s copy of it came from another checkout' : 'this box holds no copy of it'}. ${why} Tick it to make this version public.`;
};
const doc = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${title}</title>${STYLE}</head><body><main>${body}</main>${CLIENT}`;
const PREVIEW_REFRESH = '<meta http-equiv="refresh" content="5">';
// A name not listed yet may be a moment away (a `preview` command takes one to show up): retry for a few minutes, never forever.
const RETRY_UNLISTED = "<script>try{const k='dt-preview-since',t=Date.now();let s=Number(sessionStorage.getItem(k)||0);if(!s||t-s>600000){s=t;sessionStorage.setItem(k,String(s))}if(t-s<180000)setTimeout(()=>location.reload(),5000)}catch{}</script>";
const PAGES = {
  // Signed out on a project's host: the same bytes for every name. Only script can read the hash.
  signedOut: (box) => `${doc('Sign in', '<h1>devteam</h1><p>Sign in to open this page.</p>')}<script>const here = location.pathname === '/.devteam/lens' ? location.origin + '/' : location.href; location.replace(${jsonIn(`${box}/auth/login?next=`)} + encodeURIComponent(here));</script></body></html>`,
  sharedName: (name) => `${doc('No dashboard', `<h1>Two projects are named ${esc(name)}</h1><p>This box can't tell which one this address means, so it opens neither. Rename one (settings.md's project). Their published pages still answer.</p>`)}</body></html>`,
  unknownHost: (name, read, stored, names, previewNames, originOf) => `${doc('Not found', `${RETRY_UNLISTED}<h1>${!read || stored ? `${esc(name)} isn't running` : `Nothing is named ${esc(name)} on this box`}</h1><p>${!read ? 'The hub isn\'t running, so the box can\'t list its projects.' : `Live now: ${[...names, ...previewNames].map((n) => `<a href="${esc(originOf(n))}/">${esc(n)}</a>`).join(', ') || 'none'}.`}</p>`)}</body></html>`,
  // Every preview on the box, by instance. Each value came through the hub's list and is shown as text.
  previewList: (rows) => doc('Previews', `<h1>Previews on this box</h1><p>Only you can open these, signed in. Each is a running server a session offered.</p>${rows.length ? Object.entries(rows.reduce((g, r) => { (g[r.root] ??= []).push(r); return g; }, Object.create(null))).map(([root, rs]) => `<h2 style="font-size:15px;margin:16px 0 4px">${esc(rs[0].project)} <small>${esc(root)}</small></h2><ul>${rs.map((r) => `<li class="pub"><span><b>${esc(r.name)}</b> <small>${[r.session && esc(r.session), r.label && esc(r.label), `port ${esc(r.port)}`, esc(r.state)].filter(Boolean).join(' · ')}</small></span>${r.link ? `<a href="${esc(r.link)}">Open</a>` : ''}</li>`).join('')}</ul>`).join('') : '<p>Nothing is offered right now.</p>'}`),
  previewDown: (name, l) => `${doc('Preview', `${PREVIEW_REFRESH}<h1>Preview ${esc(l.label || name)} isn't answering</h1><p>Offered by ${esc(l.session)} of ${esc(l.project)}, instance ${esc(l.root)}: nothing answers on port ${esc(l.port)}. Its server may be starting, or stopped. This page retries every 5 s.</p>`)}`,
  // A shared port (names of their own, one dev port) says so: the name was never the clash.
  // How many claim it, in words: two, or the count.
  previewAmbiguous: (name, cs, two = cs.length === 2, many = two ? 'Two instances' : `${cs.length} instances`) => (cs.some((c) => c.why === 'port')
    ? `${doc('Preview', `${PREVIEW_REFRESH}<h1>${many} offer port ${esc(cs[0].port)}</h1><p>${cs.map((c) => `${c.names.map(esc).join(', ')} (${esc(c.project)} at ${esc(c.root)})`).join(' and ')} ${two ? 'both' : 'all'} point at port ${esc(cs[0].port)}, so the box serves ${two ? 'neither' : 'none of them'} until ${two ? 'one stops' : 'only one is left'}: run ${cs.map((c) => c.names.map((x) => `<code>devteam.mjs preview stop ${esc(x)}</code>`).join(' and ')).join(' or ')} in ${two ? "the one that shouldn't" : "each that shouldn't"}. This page retries every 5 s.</p>`)}`
    : `${doc('Preview', `${PREVIEW_REFRESH}<h1>${many} offer a preview named ${esc(name)}</h1><p>${cs.map((c) => `${esc(c.project)} at ${esc(c.root)} (port ${esc(c.port)})`).join(' and ')}. The box serves ${two ? 'neither until one stops' : 'none of them until only one is left'}; run <code>devteam.mjs preview stop ${esc(name)}</code> in ${two ? "the one that shouldn't" : "each that shouldn't"}. This page retries every 5 s.</p>`)}`),
  // A preview command can be a second behind the link: the page retries for a few minutes, not forever.
  previewUnknown: (name, names, originOf) => `${doc('Preview', `${RETRY_UNLISTED}<h1>No preview named ${esc(name)} on this box</h1><p>${names.length ? `Offered now: ${names.map((n) => `<a href="${esc(originOf(n))}/">${esc(n)}</a>`).join(', ')}.` : 'Nothing is offered right now.'} This page retries for a few minutes; a <code>preview</code> command takes a moment to show up.</p>`)}`,
  // An invite's page: whose it is (POST /auth/claim/invite), then the passkey row's flow, purpose
  // invite. Every name and level is set as text.
  invite: (box) => `${doc('Join this box', `<h1 id="h">Join this devteam box</h1><p id="who"></p><p id="how">Make a passkey to join. Your password manager (1Password, iCloud Keychain…) saves it.</p><input id="name" placeholder="Name this passkey (optional)" maxlength="60"><p><button id="go">Create passkey and join</button></p><p id="err"></p><p id="after" hidden><a href="${esc(box)}/">Open the hub</a></p><p id="signin" hidden><a href="/auth/login">Already have a sign-in method? Sign in</a></p>`)}
<script>
const token = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
const el = (id) => document.getElementById(id);
const host = ${jsonIn(new URL(box).host)};
const hide = (...ids) => { for (const id of ids) el(id).hidden = true; };
const dead = () => { el('h').textContent = 'This invite can\\'t be used'; el('who').textContent = 'It has expired or was already used. Each link works once, for 24 hours. Ask the person who sent it for a new one.'; hide('how', 'name', 'go'); el('signin').hidden = false; };
let again = false;
if (!token) location.replace('/auth/login');
else post('/auth/claim/invite', { token }).then((i) => {
  again = i.again === true;
  if (again) { el('h').textContent = 'Add a sign-in method to your account'; el('who').textContent = 'This link adds a sign-in method (a passkey) to ' + i.name + '\\'s account on ' + host + '. Your other sign-in methods keep working.'; el('how').textContent = ''; el('go').textContent = 'Create passkey'; }
  else el('who').textContent = 'You\\'re invited to ' + host + ', ' + i.name + ', as ' + (i.level === 'view' ? 'view only: you can see everything here (the hub, dashboards, artifacts, boards and goals) and change only your own sign-in methods. One exception: opening a running preview can set off what that app does when a page opens.' : 'Full: you can do everything on the box except manage people.');
}, (e) => (/expired or was used/.test(e.message) ? dead() : err(e.message + ' Reload to try again.')));
el('go').onclick = run(async () => {
  try { await create('/auth/method/passkey/start', '/auth/method/passkey/finish', { purpose: 'invite', token, name: el('name').value }); }
  catch (e) { if (/expired or was used/.test(e.message)) return dead(); throw e; }
  el('h').textContent = 'You\\'re in';
  el('who').textContent = again ? 'The passkey is added. Sign in with it from now on.' : 'Your password manager saved the passkey. Use it to sign in here from now on.';
  hide('how', 'name', 'go');
  el('after').hidden = false;
});
</script></body></html>`,
  claim: (box) => `${doc('Claim this box', `<h1>Claim this devteam box</h1><p>Make a passkey for this box. Your password manager (1Password, iCloud Keychain…) saves it; from then on only a passkey made here opens the box.</p><input id="name" placeholder="Name this passkey (optional)" maxlength="60"><p><button id="go">Create passkey and claim</button></p><p id="err"></p>`)}
<script>
const token = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
if (!token) err('This link has no claim token. Use the full link from the box\\'s logs (it ends in #…).');
document.getElementById('go').onclick = run(async () => { await create('/auth/claim/options', '/auth/claim/verify', { token, name: document.getElementById('name').value }); location.replace(${jsonIn(`${box}/`)}); });
</script></body></html>`,
  login: (next) => `${doc('Sign in', '<h1>devteam</h1><p>Sign in with this box\'s passkey.</p><p><button id="go" autofocus>Sign in with a passkey</button></p><p id="err"></p><div id="notes" hidden></div>')}
<script>const next = ${jsonIn(next)};
// a notice the sign-in hands back is shown, as text, before going on
const day = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? 'a recent day' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
document.getElementById('go').onclick = run(async () => {
  const j = await signIn();
  const ns = Array.isArray(j?.notices) ? j.notices.filter((n) => n && n.kind === 'method-added') : [];
  if (!ns.length) return location.replace(next);
  const box = document.getElementById('notes');
  for (const n of ns) {
    const p = document.createElement('p');
    p.textContent = 'A sign-in method (a ' + String(n.type) + ') was added to your account on ' + day(n.at) + ', from a new link the box\\'s owner sent. If you didn\\'t ask for one, tell them.' + (n.label ? ' It is named "' + String(n.label) + '".' : '');
    box.append(p);
  }
  const ok = document.createElement('button');
  ok.textContent = 'OK';
  ok.onclick = () => location.replace(next);
  box.append(ok);
  box.hidden = false;
  document.getElementById('go').hidden = true;
});</script></body></html>`,
  unclaimed: () => `${doc('Unclaimed', '<h1>This box is unclaimed</h1><p>Open the claim link from the box\'s logs (it ends in <code>/auth/claim#…</code>). Lost it? In a shell on the box, run <code>devteam-reclaim</code>.</p>')}</body></html>`,
  passkeys: (list, box) => `${doc('Passkeys', `<h1>Passkeys</h1><p>Any of these opens the box. Add one for another device or password manager; keep at least one. Removing one signs out every other session.</p><ul>${list.map((p) => `<li><span>${esc(p.name)} <small style="color:var(--fg2)">${esc(p.createdAt.slice(0, 10))}</small></span>${list.length > 1 ? `<button class="quiet" data-id="${esc(p.id)}">Remove</button>` : ''}</li>`).join('')}</ul><input id="name" placeholder="Name the new passkey" maxlength="60"><p><button id="add">Add a passkey</button> <button class="quiet" id="out">Sign out</button> <a href="${esc(`${box}/`)}">Back to the hub</a></p><p id="err"></p>`)}
<script>
document.getElementById('add').onclick = run(async () => { await create('/auth/passkeys/options', '/auth/passkeys/verify', { name: document.getElementById('name').value }); location.reload(); });
document.getElementById('out').onclick = run(async () => { await post('/auth/logout'); location.replace('/auth/login'); });
for (const x of document.querySelectorAll('button[data-id]')) x.onclick = run(async () => { if (confirm('Remove this passkey?')) { await post('/auth/passkeys/remove', { id: x.dataset.id }); location.reload(); } });
</script></body></html>`,
  // Each item from the manifest the gateway fetched itself, escaped; its state from the gateway's
  // own copy; ticked only when the box already holds a copy of what the owner approved, never
  // "move it". The POST binds each item to the manifest shown.
  publish: (port, rows) => `${doc('Publish', `<h1>Publish to anyone</h1><p>Anyone with a link below can read that page, with no sign-in. The box keeps its own copy of exactly what is listed here, which is what main holds now; a later change on main reaches the public only when you publish again. From instance ${esc(port)}: the project, checkout and log below are as that instance reports them. An item this box doesn't already serve starts unticked.</p><ul>${rows.map((r) => (r.private ? `<li class="pub private" aria-disabled="true"><b>${esc(r.slug)}</b><span>private: never published</span>${r.withdrawn ? '<span>This box\'s public copy of it came down just now.</span>' : ''}</li>` : r.error ? `<li class="pub"><b>${esc(r.slug)}</b><span>${esc(r.error)}</span></li>` : `<li class="pub"><label><input type="checkbox" data-slug="${esc(r.slug)}" data-manifest="${esc(r.hash)}"${r.held ? ' checked' : ''}> <b>${esc(r.m.title)}</b></label><small>${esc(r.m.project)} · ${esc(r.slug)} · ${esc(Object.keys(r.m.files).length)} files, ${esc(fmtSize(Object.values(r.m.files).reduce((n, f) => n + f.size, 0)))} · ${esc(r.state)}</small><small>from the checkout ${esc(r.m.root)}, as this instance reports it</small><code>${esc(r.url)}</code>${publishNote(r) ? `<span>${publishNote(r)}</span>` : ''}${publishFiles(r)}${r.movedFrom ? `<span>${esc(r.m.project)} is published from ${esc(r.movedFrom)}; this instance is ${esc(r.m.root)}. <label><input type="checkbox" data-move="${esc(r.slug)}" data-moved-from="${esc(r.movedFrom)}"> move it${r.others.length ? ` (its ${r.others.length} other page${r.others.length === 1 ? '' : 's'} from ${esc(r.movedFrom)} come${r.others.length === 1 ? 's' : ''} down: ${r.others.map(esc).join(', ')})` : ''}</label></span>` : ''}</li>`)).join('')}</ul>${rows.some((r) => !r.error) ? '<p><button id="go">Publish</button></p>' : ''}<p id="err"></p><ul id="out"></ul>`)}
<script>
const PORT = ${jsonIn(port)};
const go = document.getElementById('go');
if (go) go.onclick = run(async () => {
  const moves = [...document.querySelectorAll('input[data-move]')];
  const items = [...document.querySelectorAll('input[data-manifest]')].filter((x) => x.checked).map((x) => { const m = moves.find((y) => y.dataset.move === x.dataset.slug && y.checked); return { slug: x.dataset.slug, manifest: x.dataset.manifest, move: !!m, ...(m ? { movedFrom: m.dataset.movedFrom } : {}) }; });
  if (!items.length) return err('Nothing is ticked.');
  go.disabled = true;
  try {
    const r = await post('/public/publish', { port: PORT, items });
    document.getElementById('out').replaceChildren(...r.results.map((x) => {
      const li = document.createElement('li');
      if (!x.ok) { li.textContent = x.slug + ': refused: ' + x.error + (x.withdrawn ? '; its public copy on this box came down' : ''); return li; }
      const a = document.createElement('a');
      a.href = x.url; a.textContent = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      li.append(x.slug + (x.update ? ': updated at ' : ': public at '), a);
      return li;
    }));
  } finally { go.disabled = false; }
});
</script></body></html>`,
  unpublish: (x) => `${doc('Unpublish', `<h1>Take this page down</h1><p><b>${esc(x.title)}</b> (${esc(x.project)} · ${esc(x.slug)}) comes down within a minute, for everyone:</p>${x.url ? `<p><code>${esc(x.url)}</code></p>` : ''}${x.shared ? `<p id="shared">Two listed projects share the name ${esc(x.project)}, so this page may be the other project's. Only this page comes down, and no instance's record is written; the Library's Forget clears it.</p>` : ''}<p><button id="go">Unpublish</button></p><p id="err"></p><p id="out"></p>`)}
<script>
const ITEM = ${jsonIn({ project: x.project, slug: x.slug, ...(x.port ? { port: x.port } : {}) })};
const go = document.getElementById('go');
go.onclick = run(async () => {
  const r = await post('/public/unpublish', ITEM);
  go.disabled = true;
  document.getElementById('out').textContent = 'Taken down.' + (r.recorded ? ' The Library shows it.' : ' ' + (r.note || ''));
});
</script></body></html>`,
  // address(project, slug): a page's address, or null for a project whose name can't be a host
  publicList: (pub, address) => {
    const rows = Object.entries(pub).flatMap(([n, x]) => Object.entries(x.artifacts ?? {}).map(([s, a]) => ({ n, s, a, root: x.root, link: address(n, s) })));
    return `${doc('Public', `<h1>Public on this box</h1><p>Anyone can read these, with no sign-in. Each is the box's own copy of what you published.</p>${rows.length ? `<ul>${rows.map((r) => `<li class="pub"><b>${esc(r.a.title)}</b><small>${esc(r.n)} · ${esc(r.s)} · published ${esc(String(r.a.at).slice(0, 10))} from ${esc(r.root)}</small>${r.link ? `<code><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.link)}</a></code>` : '<small>this name can\'t be a host, so the page has no address</small>'}<a href="${esc(`/public/unpublish?project=${r.n}&slug=${r.s}`)}">Unpublish</a></li>`).join('')}</ul>` : '<p>Nothing is public.</p>'}`)}</body></html>`;
  },
  // The owner's view of a public page: the instance's viewer, framed full size under one line, and
  // no script of its own. The frame may not navigate this tab, nor open a window outside its
  // sandbox (an artifact viewer needs none); its sandbox keeps its origin.
  ownerWrapper: ({ project, slug, title, plain, frame }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${esc(title)}</title><style>
html{touch-action:manipulation}:root{color-scheme:light dark;--bg:#fafafa;--fg:#171717;--fg2:#666;--line:#e5e5e5}@media (prefers-color-scheme:dark){:root{--bg:#000;--fg:#ededed;--fg2:#a1a1a1;--line:#2e2e2e}}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:13px/1.4 ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif}body{display:flex;flex-direction:column}
header{padding:6px 12px;border-bottom:1px solid var(--line);color:var(--fg2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}a{color:var(--fg)}iframe{flex:1;border:0;width:100%}
</style></head><body><header>Public · ${esc(project)}/${esc(slug)} · <a href="${esc(plain)}">Open it as the public sees it</a></header><iframe src="${esc(frame)}" title="${esc(title)}" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads" autofocus></iframe></body></html>`,
};

// --- command line ------------------------------------------------------------------------------
if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const cmd = process.argv[2] ?? 'serve';
  try {
    if (cmd === 'serve') {
      const { server, publicUrl: pub, pollPush, sweepUploads } = createGateway({ port: Number(env.PORT ?? 8080) });
      setInterval(() => pollPush().catch((e) => process.stdout.write(`gateway: notifications: ${e.message}\n`)), PUSH_POLL_MS);
      const sweep = () => sweepUploads().catch((e) => process.stdout.write(`gateway: dropped files: ${e.message}\n`));
      sweep();
      setInterval(sweep, UPLOAD_SWEEP_MS);
      const port = Number(env.PORT ?? 8080);
      process.stdout.write(`image: ${boxImage(env)?.release ?? 'none'}\n`);
      // every address, IPv6 too: a port left open on either family is one an agent could take
      const up = () => process.stdout.write(`gateway: ${pub} on :${port}\n`);
      const fallback = (e) => { if (e.code !== 'EAFNOSUPPORT' && e.code !== 'EADDRNOTAVAIL') throw e; server.listen(port, '0.0.0.0', up); };
      server.once('error', fallback);
      server.listen(port, '::', () => { server.off('error', fallback); up(); });
      for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
    } else if (cmd === 'reclaim') {
      // Lost every passkey: forget them and every session, and print a new claim link. Run it in a
      // shell on the box (Render's Shell tab, fly ssh console): that access is the root of trust.
      const pub = publicUrl();
      const store = stateStore(gatewayDir());
      // Everyone's sessions and every invite go too, and the owner's other methods, since whoever
      // claims next is the owner; other people keep theirs, to be checked in People after the claim.
      const s = store.load();
      const people = s.people?.map((p) => (p.role === 'owner' ? { ...p, methods: [], rev: p.rev + 1 } : p));
      store.save(stamped({ ...s, passkeys: [], sessions: [], pushSubs: [], peopleSessions: [], invites: [], ...(people ? { people } : {}) }));
      process.stdout.write(`every passkey and session is forgotten. Claim the box again: ${claimUrl(pub, newClaim(store))}\n`);
      const n = (people ?? []).filter((p) => p.role !== 'owner' && p.methods.length).length;
      if (n > 0) process.stdout.write(`${n} other ${n === 1 ? 'person' : 'people'} can still sign in: check who they are in the hub's Settings › People after claiming\n`);
    } else if (cmd === 'thread-key') {
      // The public half of the key that signs the owner's thread presses, for the boot to put where
      // only root can write and every user can read (cloud/Dockerfile, /etc/devteam/thread-key.pub).
      process.stdout.write(threadKey(stateStore(gatewayDir())).publicKey);
    } else {
      process.stderr.write('usage: node gateway.mjs [serve | reclaim | thread-key]\n');
      process.exit(2);
    }
  } catch (e) {
    process.stderr.write(`gateway: ${e.message}\n`);
    process.exit(1);
  }
}
