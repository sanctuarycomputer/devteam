/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ACTION_UNSURE } from './failures.mjs';
import { ARTIFACTS_REL } from './state.mjs';
import { DASH_NEXT } from './dashboard/routes.mjs';
import { ENTRY } from './state.mjs';
import { HUB_ACTIONS } from './dashboard/data.mjs';
import { HUB_BODY_MAX } from './dashboard/data.mjs';
import { HUB_PORT } from './dashboard/data.mjs';
import { OPERATOR_PROOF_MS } from './hub/operator.mjs';
import { PERSON_MALFORMED } from './dashboard/data.mjs';
import { PORT_RANGE } from './dashboard/data.mjs';
import { UPLOAD_REQUEST_MS } from './hub/operator.mjs';
import { alphaServe } from './dashboard/hub.mjs';
import { alphaState } from './dashboard/hub.mjs';
import { appendActionFailure } from './failures.mjs';
import { boxHealth } from './hub/health.mjs';
import { canvasToken } from './canvas-command.mjs';
import { commonDir } from './state.mjs';
import { diskEntries } from './artifacts.mjs';
import { draftDirOk } from './artifacts.mjs';
import { draftWorktree } from './artifacts.mjs';
import { draining } from './fleet.mjs';
import { dropHeld } from './panes.mjs';
import { execFile } from 'node:child_process';
import { failureField } from './failures.mjs';
import { failureVocabLoad } from './failures.mjs';
import { fileExt } from './failures.mjs';
import { firstLine } from './reviews.mjs';
import { gatewayProofProblem } from './hub/operator.mjs';
import { ghSpec } from './repos.mjs';
import { gitAsync } from './artifacts.mjs';
import { here } from './state.mjs';
import { hubDir } from './lineage.mjs';
import { hubFailuresFile } from './failures.mjs';
import { hubTurnTooLong } from './dashboard/data.mjs';
import { isObj } from './canvas-command.mjs';
import { keepAlive } from './dashboard/data.mjs';
import { laptopUploadsDir } from './hub/operator.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { memoryRecorder } from './hub/memory.mjs';
import { onBox } from './hub/operator.mjs';
import { operatorDir } from './hub/operator.mjs';
import { operatorThreads } from './hub/operator.mjs';
import { operatorThreadsFile } from './hub/operator.mjs';
import { out } from './base.mjs';
import { ownerActionEnv } from './dashboard/data.mjs';
import { pageFailure } from './failures.mjs';
import { pageFailureRateOk } from './failures.mjs';
import { personEnv } from './dashboard/data.mjs';
import { pidLive } from './hub/health-room.mjs';
import { pidStartTicks } from './hub/health-room.mjs';
import { probeHello } from './dashboard/data.mjs';
import { readText } from './base.mjs';
import { receiveLaptopUpload } from './hub/operator.mjs';
import { refusedFields } from './failures.mjs';
import { repo } from './repos.mjs';
import { report } from './log-rules.mjs';
import { requestPerson } from './dashboard/data.mjs';
import { rest } from './state.mjs';
import { runOwnerAction } from './dashboard/data.mjs';
import { runPath } from './state.mjs';
import { safe } from './box-pins.mjs';
import { sentError } from './failures.mjs';
import { serveLaptopUpload } from './hub/operator.mjs';
import { serveMemory } from './hub/memory.mjs';
import { servePage } from './dashboard/hub.mjs';
import { servePageAsset } from './dashboard/hub.mjs';
import { sha256 } from './lens.mjs';
import { slug } from './base.mjs';
import { spawn } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { stampOf } from './accounts.mjs';
import { textOf } from './observe.mjs';
import { threadsNeedGateway } from './hub/operator.mjs';
import { trackRequests } from './dashboard/data.mjs';
import { treeNow } from './artifacts.mjs';
import { uploadLimits } from './hub/operator.mjs';
import { warn } from './base.mjs';
/* imports end */
// ===== live presence: the relay (presence@1, test/contracts/presence.md) =====
// A /presence WebSocket on a dashboard's server and on the hub's: RFC 6455's server side by hand (Node
// built-ins only). Each page says where it is (here) and where its pointer is (move); the relay tells
// everyone on this server who is here (people, coalesced to one each 250 ms) and passes each move only
// to the others on the sender's spot. Who a connection is comes only from the upgrade's headers
// (x-devteam-person, x-devteam-level, which the box's gateway sets); with neither it is the owner.
// Everything is in this process's memory: nothing is logged, written or kept. A connection that
// breaks a rule is closed with the contract's code; a throw closes only its own connection (1011).
// `okHost(host)` is the server's own Host check; `ownerCwd` where `git config user.name` names the
// owner; `draining()` true while the dashboard hands over to a new kit (an upgrade then gets 503).
export function presenceRelay({ okHost, ownerCwd, draining = () => false } = {}) {
  const AT_KEYS = ['page', 'tab', 'peek', 'art', 'thread'];
  const AT_PART = /^[A-Za-z0-9._:@/-]{1,120}$/;
  const ID_RE = /^[A-Za-z0-9._:@/-]{1,64}$/;
  const NAME_RE = /^(?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-Fa-f]{2})+$/;
  const L = { pageMsg: 2048, frames: 16, anchorBytes: 200, nameBytes: 80, peopleMs: 250, changedMs: 500, unsent: 1024 * 1024, closeWaitMs: 5000, perSecond: 30, overSeconds: 10, perPerson: 8, perServer: 200, present: 50 };
  // every 20 s; DEVTEAM_PRESENCE_PING_MS (tests) when it is a whole number of at least 100
  const pingMs = ((v) => (/^\d+$/.test(v ?? '') && Number(v) >= 100 ? Number(v) : 20000))(process.env.DEVTEAM_PRESENCE_PING_MS);
  const STATUS = { 400: 'Bad Request', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 503: 'Service Unavailable' };
  const OPCODES = [0, 1, 2, 8, 9, 10];
  const jsonBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;
  // §4: the longest start, by whole characters, whose JSON encoding (without quotes) is at most 80 bytes
  const cutName = (name) => { let out = ''; let n = 0; for (const ch of String(name)) { const b = jsonBytes(ch); if (n + b > L.nameBytes) break; out += ch; n += b; } return out; };
  const ownerName = (() => {
    try {
      const r = spawnSync('git', ['config', 'user.name'], { cwd: ownerCwd ?? process.cwd(), encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
      return cutName((r.status === 0 && r.stdout.trim()) || 'Owner') || 'Owner';
    } catch { return 'Owner'; }
  })();
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  // §5: only the five keys, each a string in the set or null, built afresh
  const checkAt = (at) => Object.fromEntries(AT_KEYS.map((k) => { const v = own(at, k) ? at[k] : null; return [k, typeof v === 'string' && AT_PART.test(v) ? v : null]; }));
  const sameSpot = (a, b) => a.page === b.page && a.tab === b.tab && a.peek === b.peek && a.art === b.art;
  const sameAt = (a, b) => AT_KEYS.every((k) => a[k] === b[k]);
  const frac01 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
  // §6: a move's `a` from checked fields; undefined when it is neither null nor a pointer
  const pointerOf = (a) => {
    if (a === null) return null;
    if (!isObj(a) || typeof a.k !== 'string' || a.k.length === 0 || Buffer.byteLength(a.k) > L.anchorBytes || !frac01(a.x) || !frac01(a.y)) return undefined;
    return { k: a.k, x: a.x, y: a.y };
  };
  // ---- frames (server frames are unmasked and whole) ----
  const frame = (payload, opcode) => {
    const n = payload.length;
    const head = n < 126 ? Buffer.from([0x80 | opcode, n]) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    if (n >= 126 && n < 65536) { head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(n, 2); }
    if (n >= 65536) { head[0] = 0x80 | opcode; head[1] = 127; head.writeUInt32BE(Math.floor(n / 2 ** 32), 2); head.writeUInt32BE(n >>> 0, 6); }
    return Buffer.concat([head, payload]);
  };
  const textFrame = (m) => frame(Buffer.from(JSON.stringify(m)), 1);
  const closeFrame = (code) => { const b = Buffer.alloc(code == null ? 0 : 2); if (code != null) b.writeUInt16BE(code); return frame(b, 8); };
  const utf8 = (buf) => new TextDecoder('utf-8', { fatal: true }).decode(buf);
  // ---- the upgrade's headers (§2, §4) ----
  const rawValues = (req, name) => { const out = []; for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === name) out.push(req.rawHeaders[i + 1]); return out; };
  const decodeName = (s) => {
    const bytes = [];
    for (let i = 0; i < s.length;) { if (s[i] === '%') { bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 3; } else { bytes.push(s.charCodeAt(i)); i += 1; } }
    try { return utf8(Uint8Array.from(bytes)); } catch { return null; }
  };
  const personOf = (req) => {
    const ps = rawValues(req, 'x-devteam-person');
    const ls = rawValues(req, 'x-devteam-level');
    if (ps.length > 1 || ls.length > 1) return null;
    if (ls.length && ls[0] !== 'full' && ls[0] !== 'view') return null;
    if (!ps.length) return ls.length ? null : { id: 'owner', name: ownerName, level: 'full' };
    const m = /^([^;]*);name=(.*)$/.exec(ps[0]);
    if (!m || !ID_RE.test(m[1]) || !NAME_RE.test(m[2])) return null;
    const name = decodeName(m[2]);
    if (!name) return null;
    const cut = cutName(name);
    return cut ? { id: m[1], name: cut, level: ls.length ? ls[0] : 'full' } : null;
  };
  const validKey = (k) => typeof k === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(k) && Buffer.from(k, 'base64').length === 16;
  // the path exactly as sent, less a query: never normalised, so only /presence is /presence (§2)
  // (and only /canvas is /canvas: canvas@1 §3 takes these guards with its own path)
  const pathOf = (url) => String(url ?? '').split('?')[0];
  // §2's guards in order: the person, or the status refusing it
  const guard = (req, upgrade, at = '/presence') => {
    const host = req.headers.host;
    if (!okHost(host)) return 403;
    if (rawValues(req, 'x-devteam-relay').length) return 403;
    if (pathOf(req.url) !== at) return 404;
    if (!upgrade || String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || !validKey(req.headers['sec-websocket-key'])) return 400;
    const origin = req.headers.origin;
    if (origin === undefined || origin === 'null' || origin !== `http://${host}`) return 403;
    return personOf(req) || 403;
  };

  const conns = new Set(); // open connections past welcome, in open order
  let connSeq = 0;
  let hereSeq = 0;
  let peopleTimer = null;
  const chg = { open: false, pending: false };
  const hereConns = () => [...conns].filter((c) => c.here).sort((a, b) => a.seq - b.seq);
  const peopleList = () => {
    const by = new Map();
    for (const c of hereConns()) {
      let p = by.get(c.who.id);
      if (!p) { p = { id: c.who.id, name: c.who.name, level: c.who.level, conns: [] }; by.set(c.who.id, p); }
      p.conns.push({ conn: c.conn, at: { ...c.at }, visible: c.visible });
    }
    return [...by.values()];
  };
  // What the socket code below asks of the server a connection is on (c.kind): presence's own, or a
  // canvas's (canvasSession). pageMsg, frames and unsent are its limits; counted(c, 'ping' | 'pong')
  // counts a control frame, false to drop it; message(c, m) takes a page's JSON object; leave(c) lets
  // the connection go.
  const presenceKind = { pageMsg: L.pageMsg, frames: L.frames, unsent: L.unsent, counted: (c, what) => { const over = count(c); return what === 'pong' || !over; }, message, leave };
  // a socket that would hold over its server's unsent limit isn't reading: dropped without a close frame
  const write = (c, buf) => {
    if (!c.open || c.socket.destroyed) return;
    if (c.socket.writableLength + buf.length > c.kind.unsent) { c.open = false; c.socket.destroy(); c.kind.leave(c); return; }
    c.socket.write(buf);
  };
  function leave(c) {
    if (!conns.delete(c)) return;
    for (const cancel of Object.values(c.timers)) cancel();
    if (c.here) peopleChanged();
  }
  // the socket ended with `last`, and destroyed if the peer hasn't hung up within 5 s (its side is half-open)
  const endSocket = (socket, last) => {
    try { socket.end(last); } catch {}
    const t = setTimeout(() => socket.destroy(), L.closeWaitMs);
    t.unref();
    socket.once('close', () => clearTimeout(t));
  };
  // a close frame, the socket ended
  function kill(c, code) {
    if (!c.open) return;
    c.open = false;
    endSocket(c.socket, closeFrame(code));
    c.kind.leave(c);
  }
  const safe = (c, fn) => { try { fn(); } catch { kill(c, 1011); } };
  // a repeating timer of `c`'s, cleared when it leaves
  const every = (c, name, ms, fn) => { const t = setInterval(() => { if (c.open) safe(c, fn); }, ms); t.unref(); c.timers[name] = () => clearInterval(t); };
  // §7: the count, per whole second from the connection's open; closed after 10 seconds in a row over 30
  const roll = (c) => { c.over = c.sec > L.perSecond ? c.over + 1 : 0; c.sec = 0; if (c.over >= L.overSeconds) kill(c, 1008); };
  // counts one message or control frame; true when it is over the 30 of this second
  const count = (c) => { c.sec += 1; return c.sec > L.perSecond; };
  // §6: a ping each interval; two in a row unanswered by the next close it (1001)
  const ping = (c) => { if (c.unanswered >= 2) return kill(c, 1001); write(c, textFrame({ t: 'ping' })); c.unanswered += 1; return undefined; };
  // one message to every connection that has said here; each write wrapped on its own
  const broadcast = (build) => {
    const to = hereConns();
    let f;
    try { f = build(); } catch { for (const c of to) kill(c, 1011); return; }
    for (const c of to) safe(c, () => write(c, f));
  };
  const flushPeople = () => { peopleTimer = null; broadcast(() => textFrame({ t: 'people', people: peopleList() })); };
  // §6: the first change opens a 250 ms window; one people at its end carries all of them
  function peopleChanged() { if (!peopleTimer) { peopleTimer = setTimeout(flushPeople, L.peopleMs); peopleTimer.unref(); } }
  const sendChanged = () => broadcast(() => textFrame({ t: 'changed' }));
  const changedWindow = () => {
    chg.open = true;
    setTimeout(() => { if (chg.pending) { chg.pending = false; sendChanged(); changedWindow(); } else chg.open = false; }, L.changedMs).unref();
  };

  // RFC 6455's answer to a handshake the guards passed
  const shake = (req, socket) => {
    socket.setNoDelay(true);
    socket.setTimeout(0);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
  };
  // an upgrade refused with its status
  const turnAway = (socket, status) => endSocket(socket, `HTTP/1.1 ${status} ${STATUS[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  const connection = (kind, who, socket) => ({ kind, conn: `c${++connSeq}`, who, socket, buf: Buffer.alloc(0), held: [], have: 0, need: 2, msg: null, open: true, timers: {}, sec: 0, unanswered: 0 });
  // reads a welcomed connection: the bytes that came with its handshake, then the socket's. Chunks are
  // joined only once they hold what parse waits for, or at 128 of them, so a big frame sent a byte at a
  // time costs little to copy or to hold.
  const serve = (c, head) => {
    const take = (d) => {
      if (!c.open) return;
      c.held.push(Buffer.from(d));
      c.have += d.length;
      if (c.have < c.need) { if (c.held.length >= 128) c.held = [Buffer.concat(c.held)]; return; }
      c.buf = Buffer.concat(c.held);
      parse(c);
      c.held = [c.buf];
      c.have = c.buf.length;
    };
    c.socket.on('data', (d) => safe(c, () => take(d)));
    // the http server's sockets are half-open: a peer that ends without a close frame is gone too
    c.socket.on('end', () => { c.open = false; c.kind.leave(c); try { c.socket.end(); } catch {} });
    c.socket.on('close', () => { c.open = false; c.kind.leave(c); });
    if (head && head.length) safe(c, () => take(head));
  };

  function accept(req, socket, head, who) {
    shake(req, socket);
    // §7: counted from the handshake; one over is accepted and closed at once, before welcome
    const mine = [...conns].filter((o) => o.who.id === who.id).length;
    if (mine >= L.perPerson || conns.size >= L.perServer) return endSocket(socket, closeFrame(1008));
    const c = { ...connection(presenceKind, who, socket), here: false, seq: 0, at: null, visible: false, over: 0 };
    conns.add(c);
    write(c, textFrame({ t: 'welcome', presence: 1, you: { id: who.id, conn: c.conn } }));
    every(c, 'second', 1000, () => roll(c));
    every(c, 'ping', pingMs, () => ping(c));
    serve(c, head);
  }

  // §2: a whole header first, checked for validity, then its length weighed, then the payload awaited
  function parse(c) {
    while (c.open) {
      const b = c.buf;
      c.need = 2; // the bytes the next look needs (serve's take)
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0;
      const rsv = b[0] & 0x70;
      const op = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      const len7 = b[1] & 0x7f;
      const control = op >= 8;
      if (rsv || !OPCODES.includes(op) || !masked || (control && !fin)) return kill(c, 1002);
      if (op === 0 && !c.msg) return kill(c, 1002);
      if ((op === 1 || op === 2) && c.msg) return kill(c, 1002);
      const ext = len7 === 126 ? 2 : len7 === 127 ? 8 : 0;
      const start = 2 + ext + 4;
      c.need = start;
      if (b.length < start) return;
      let len = len7;
      if (ext === 2) len = b.readUInt16BE(2);
      else if (ext === 8) {
        const hi = b.readUInt32BE(2);
        if (hi >= 0x80000000) return kill(c, 1002);
        len = hi * 2 ** 32 + b.readUInt32BE(6);
      }
      if (control && len > 125) return kill(c, 1002);
      if (!control) {
        if (op === 2) return kill(c, 1008);
        if ((c.msg ? c.msg.size : 0) + len > c.kind.pageMsg || (c.msg ? c.msg.parts.length : 0) + 1 > c.kind.frames) return kill(c, 1008);
      }
      c.need = start + len;
      if (b.length < start + len) return;
      const key = b.subarray(start - 4, start);
      const payload = Buffer.alloc(len);
      for (let i = 0; i < len; i++) payload[i] = b[start + i] ^ key[i & 3];
      c.buf = b.subarray(start + len);
      if (control) controlFrame(c, op, payload);
      else {
        if (!c.msg) c.msg = { parts: [], size: 0 };
        c.msg.parts.push(payload);
        c.msg.size += len;
        if (fin) { const whole = Buffer.concat(c.msg.parts); c.msg = null; dataMessage(c, whole); }
      }
    }
  }

  function controlFrame(c, op, payload) {
    if (op === 8) { // a close: answered with a close of its code and the socket ended
      if (!c.open) return;
      c.open = false;
      endSocket(c.socket, closeFrame(payload.length >= 2 ? payload.readUInt16BE(0) : null));
      c.kind.leave(c);
      return;
    }
    const taken = c.kind.counted(c, op === 10 ? 'pong' : 'ping');
    if (op === 10) { c.unanswered = 0; return; } // a pong frame: never dropped
    if (taken) write(c, frame(payload, 10)); // not a ping frame over the rate
  }

  // a whole data message: one JSON object, or the connection is closed
  function dataMessage(c, buf) {
    let m;
    try { m = JSON.parse(utf8(buf)); } catch { return kill(c, 1008); }
    return isObj(m) ? c.kind.message(c, m) : kill(c, 1008);
  }

  function message(c, m) {
    const over = count(c);
    if (m.t === 'here') return here(c, m); // never dropped, whatever the rate
    if (m.t === 'pong') { c.unanswered = 0; return undefined; }
    if (over) return undefined; // a move or an unknown t over the rate
    if (m.t === 'move') return move(c, m);
    return undefined; // any other t is ignored (additive)
  }

  function here(c, m) {
    if (!isObj(m.at)) return; // a here whose at is not an object is ignored
    const at = checkAt(m.at);
    const visible = m.visible === true;
    if (c.here && sameAt(c.at, at) && c.visible === visible) return; // changes nothing: no people
    if (!c.here) { c.here = true; c.seq = ++hereSeq; }
    c.at = at;
    c.visible = visible;
    peopleChanged();
  }

  function move(c, m) {
    if (!c.here || !c.visible) return;
    const a = pointerOf(m.a);
    if (a === undefined) return;
    const f = textFrame({ t: 'move', id: c.who.id, conn: c.conn, a });
    for (const o of conns) if (o !== c && o.here && o.visible && o.who.id !== c.who.id && sameSpot(o.at, c.at)) safe(o, () => write(o, f));
  }

  return {
    // an upgrade on this server: refused with the first guard's status, or accepted
    upgrade(req, socket, head) {
      socket.on('error', () => {});
      try {
        const who = draining() ? 503 : guard(req, true);
        if (typeof who === 'number') return void turnAway(socket, who);
        accept(req, socket, head, who);
      } catch { socket.destroy(); }
    },
    // a plain request for /presence: the guard's status, an empty body
    refuse(req, res) {
      let code = 400;
      try { const r = guard(req, false); code = typeof r === 'number' ? r : 400; } catch {}
      res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', connection: 'close' });
      res.end();
      req.resume();
    },
    // §11: the people with a connection whose last here said visible, in people's order; 50 and the rest counted
    present() {
      const ps = peopleList().filter((p) => p.conns.some((x) => x.visible));
      return { present: ps.slice(0, L.present).map(({ id, name, level }) => ({ id, name, level })), present_more: Math.max(0, ps.length - L.present) };
    },
    // what the pages read grew (a dashboard's log, the hub's threads with the operator): a changed at
    // once, then at most one each 500 ms, never dropped. The hub never calls it for a project's log.
    changed() {
      if (chg.open) { chg.pending = true; return; }
      sendChanged();
      changedWindow();
    },
    // every connection closed with `code` (a hand-over to a new kit, the hub closing)
    closeAll(code = 1001) { for (const c of [...conns]) kill(c, code); },
    // who a request says it is (§4), or null for one that breaks the rule
    personOf,
    // the handshake and the frames, for the dashboard's canvas sockets (canvasSession)
    ws: { guard, turnAway, shake, connection, serve, write, kill, safe, every, ping, pingMs, textFrame, closeFrame, endSocket },
  };
}

// A canvas's export (canvas-doc@1 §11) in a child process of its own, so a large one never holds the
// dashboard's thread (GET /api/canvas/export, canvas@1 §8): canvas.mjs's exporter for `target` on the
// document, sent on the child's stdin as it is now (read before any wait), its answer on stdout. The child
// gets no environment (no NODE_OPTIONS of the dashboard's). Asks of the same input share one, waiting or
// running. At most 4 children run at once; any more wait their turn, first come first. `ms` runs from the ask,
// the wait in it: past it a child is killed, and one that never got its turn never starts. → the exporter's
// { ok, files, report } or { ok: false, errors }, { timeout: true }, or { failed: why }.
export function canvasExportRun({ doc, target, slug, tree, ms = 30000 }) {
  const input = JSON.stringify({ doc, target, slug, tree });
  const running = (canvasExportRun.running ??= new Map());
  const turns = (canvasExportRun.turns ??= { free: 4, waiting: [] });
  const key = sha256(input);
  if (running.has(key)) return running.get(key);
  const child = [
    "const fs = await import('node:fs');",
    "const url = await import('node:url');",
    'const C = await import(url.pathToFileURL(process.argv[1]).href);',
    "const a = JSON.parse(fs.readFileSync(0, 'utf8'));",
    "const r = a.target === 'web' ? C.exportWeb(a.doc) : a.target === 'tokens' ? C.exportTokens(a.doc) : C.exportSpec(a.doc, { slug: a.slug, tree: a.tree });",
    'process.stdout.write(JSON.stringify(r));',
  ].join('\n');
  const job = new Promise((resolve) => {
    let late = false, p = null, has = false;
    // why goes to the dashboard's own log (run/dashboard.log): the 500 carries none
    const failed = (why) => { warn(`canvas export ${slug} (${target}): its child failed (${String(why).slice(0, 200)})`); resolve({ failed: why }); };
    const start = () => {
      has = true;
      turns.free--;
      try {
        p = execFile(process.execPath, ['--input-type=module', '-e', child, path.join(here, 'canvas.mjs')], { env: {}, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }, (e, so) => {
          ended();
          if (late) return resolve({ timeout: true });
          if (e) return failed(e.code ?? e.message);
          try { resolve(JSON.parse(so)); } catch { failed('its answer is not JSON'); }
        });
        p.stdin.on('error', () => {});
        p.stdin.end(input);
      } catch (e) { ended(); failed(e.code ?? e.message); }
    };
    // its place, once, to the first that waits
    const ended = () => { clearTimeout(timer); if (!has) return; has = false; turns.free++; turns.waiting.shift()?.(); };
    const timer = setTimeout(() => {
      late = true;
      if (p) return p.kill('SIGKILL');
      turns.waiting.splice(turns.waiting.indexOf(start), 1);
      resolve({ timeout: true });
    }, ms);
    if (turns.free > 0) start(); else turns.waiting.push(start);
  }).finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

// ===== the design canvas: its sessions (canvas@1, test/contracts/canvas.md) =====
// A /canvas?slug= WebSocket on a dashboard's server: one session in memory per open canvas, from its
// first connection to its last. Each page's edit is judged whole (canvas.mjs apply), raises rev by one
// and goes to every page on that canvas in the order taken; a refused one goes back to its sender
// alone. A View person's edits are refused here, by the level header the gateway sets. The document is
// read from the canvas's own worktree, .worktrees/chore-canvas-<slug>, written back there within 500 ms
// of an edit, and committed and pushed by a child (canvas save) 30 s after the last one ("saving", below).
// C is canvas.mjs, or null when it couldn't be loaded (every canvas request is then a 503); ws the
// relay's handshake and frames; draining() as presenceRelay's.
export function canvasSession({ C, ws, draining = () => false }) {
  const SLUG = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
  const CLIENT = /^[0-9a-z]{16}$/;
  // past the contract: a page holding 8 MB unsent isn't reading; a session keeps the seqs of each
  // person's last 100 clients; the page waits 5 s for gh, whose answer serves the whole dashboard for a
  // minute (DEVTEAM_CANVAS_REPO_MS, tests)
  const UNSENT = 8 * 1024 * 1024, CLIENTS = 100, GH_MS = 5000, REPO_MS = Number(process.env.DEVTEAM_CANVAS_REPO_MS) || 60000;
  const L = C?.LIMITS;
  const canvases = new Map(); // slug -> its session, open (doc) or the one its next connection opens
  const conns = new Set();
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const newId = () => Array.from({ length: 16 }, () => crypto.randomInt(36).toString(36)).join('');
  const fresh = (cv) => Object.assign(cv, { session: newId(), book: new Map(), people: new Map(), repo: null });
  // doc is held while a page is open, and after that until all of it is written and committed
  const canvasOf = (slug) => { if (!canvases.has(slug)) canvases.set(slug, fresh({ slug, doc: null, conns: new Set(), files: null, selTimer: null, saved: 0, text: null, disk: null, known: new Set(), behind: false, clean: null, paused: null, editors: new Map(), sending: new Map(), keptRev: null, since: null, saving: null, committing: Promise.resolve(), timers: {}, unpushed: false, quiet: 0, tries: 0, last: { head: null, rev: null, pushed: null, error: null } })); return canvases.get(slug); };

  // ---- the canvas on disk ----
  const runFile = (slug, ext) => path.join(runPath('canvas'), `${slug}.${ext}`);
  const landed = (slug) => fs.existsSync(runFile(slug, 'landed'));
  // its folder while it is open for editing: in a worktree really named for it, not landed; else null
  const folderOf = (slug) => {
    if (typeof slug !== 'string' || !SLUG.test(slug)) return null;
    const root = draftWorktree(`chore-canvas-${slug}`);
    if (!root || path.basename(root) !== `chore-canvas-${slug}` || !draftDirOk(root, slug)) return null;
    const dir = path.join(root, ARTIFACTS_REL, slug);
    try { if (!fs.lstatSync(path.join(dir, 'canvas.json')).isFile()) return null; } catch { return null; }
    return landed(slug) ? null : dir;
  };
  // the image names and the bytes beside canvas.json, as canvas check counts them; null when the
  // folder can't be read (its worktree gone), so a session goes on with what it last read
  const filesIn = (dir) => {
    try {
      if (!fs.existsSync(dir)) return null;
      const files = diskEntries(dir).filter((e) => e.path !== 'canvas.json');
      return { images: new Set(files.filter((e) => e.mode === '100644' && /^images\/[^/]+$/.test(e.path)).map((e) => e.path.slice(7))), folderBytes: files.reduce((n, e) => n + e.size, 0) };
    } catch { return null; }
  };
  // a document's text as a valid document, or null
  const docFrom = (text, files) => {
    if (text === null || Buffer.byteLength(text) > L.docBytes) return null;
    try { const doc = JSON.parse(text); return C.validate(doc, files).length ? null : doc; } catch { return null; }
  };
  const stampOf = (st) => `${st.ino}:${st.size}:${st.mtimeNs}:${st.ctimeNs}`;
  const stampAt = (file) => { try { return stampOf(fs.lstatSync(file, { bigint: true })); } catch { return 'none'; } };
  // canvas.json as it is: { text, stamp }, or null
  const readRaw = (dir) => {
    let fd = null;
    try {
      // never through a link, nor waiting on a pipe
      fd = fs.openSync(path.join(dir, 'canvas.json'), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
      const st = fs.fstatSync(fd, { bigint: true });
      return st.isFile() && st.size <= L.docBytes ? { text: fs.readFileSync(fd, 'utf8'), stamp: stampOf(st) } : null;
    } catch { return null; } finally { if (fd !== null) fs.closeSync(fd); }
  };
  const readDoc = (dir, files) => docFrom(readRaw(dir)?.text ?? null, files);

  // ---- the repo the canvas goes to ----
  // origin's owner/repo, and whether GitHub says it is public: true, false, or null for anything else
  // (INTERNAL, no GitHub remote, gh missing, failing or slow), which the editor shows as "may be public"
  const askRepo = async () => {
    const ask = (cmd, args) => new Promise((resolve, reject) => {
      let child = null;
      // resolved by the timer itself: a child of gh's can hold its output open after gh is killed
      const late = setTimeout(() => { resolve(null); child?.kill('SIGKILL'); child?.stdout?.destroy(); child?.stderr?.destroy(); }, Number(process.env.DEVTEAM_GH_TIMEOUT_MS) || GH_MS);
      late.unref();
      try { child = execFile(cmd, args, { cwd: mainRoot, encoding: 'utf8' }, (e, so) => { clearTimeout(late); resolve(e ? null : so.trim()); }); } catch (e) { clearTimeout(late); reject(e); }
    });
    const spec = ghSpec((await ask('git', ['config', '--get', 'remote.origin.url'])) ?? '');
    if (!spec) return { name: null, public: null };
    const said = await ask('gh', ['repo', 'view', spec, '--json', 'visibility', '--jq', '.visibility']).catch(() => null);
    return { name: spec.split('/').slice(-2).join('/'), public: said === 'PUBLIC' ? true : said === 'PRIVATE' ? false : null };
  };
  // One answer for the whole dashboard, as every canvas has the same origin: asked again only when over
  // a minute old, and never while a call is running, so no page can make gh run more often than that.
  // An ask that throws (no process to be had, before gh is called) is kept by nobody.
  const gh = { at: 0, running: false, answer: null };
  const UNKNOWN = { name: null, public: null };
  const repoNow = () => {
    if (!gh.running && (!gh.answer || performance.now() - gh.at > REPO_MS)) {
      const answer = askRepo().then((r) => { gh.running = false; return r; }, () => { Object.assign(gh, { answer: null, running: false }); return UNKNOWN; });
      Object.assign(gh, { at: performance.now(), running: true, answer });
    }
    return gh.answer;
  };
  // an open session keeps the answer its first GET took
  const repoOf = async (cv) => {
    const repo = await (cv.conns.size ? (cv.repo ??= repoNow()) : repoNow());
    if (repo === UNKNOWN) cv.repo = null;
    return repo;
  };

  // ---- what each page is sent ----
  // one whole text frame, or a message over 256 KB (a local apply's ops, up to 1 MB: kit-658) as a text
  // frame and continuations of at most 256 KB each (§3)
  const framed = (m) => {
    const all = Buffer.from(JSON.stringify(m));
    if (all.length <= L.serverFrameBytes) return ws.textFrame(m);
    const parts = [];
    for (let at = 0; at < all.length; at += L.serverFrameBytes) {
      const p = all.subarray(at, at + L.serverFrameBytes);
      const b0 = (at + L.serverFrameBytes >= all.length ? 0x80 : 0) | (at ? 0 : 1);
      // the length in the fewest bytes (RFC 6455 §5.2): a part is at most 256 KB
      const n = p.length;
      const head = n < 126 ? Buffer.from([b0, n]) : n < 65536 ? Buffer.from([b0, 126, n >> 8, n & 255]) : Buffer.from([b0, 127, 0, 0, 0, 0, n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]);
      parts.push(head, p);
    }
    return Buffer.concat(parts);
  };
  const tell = (c, m) => ws.write(c, framed(m));
  const tellAll = (cv, m) => { const f = framed(m); for (const c of [...cv.conns]) ws.safe(c, () => ws.write(c, f)); };
  // §5: the first change opens a 250 ms window; one selections at its end carries all of them
  const selectionsChanged = (cv) => {
    if (cv.selTimer) return;
    cv.selTimer = setTimeout(() => { cv.selTimer = null; tellAll(cv, { t: 'selections', people: [...cv.people.values()].map(({ id, name, ids }) => ({ id, name, ids })) }); }, L.selectionsMs);
    cv.selTimer.unref();
  };

  // ---- saving: the file, the commits, and what the supervisor's commands ask ----
  // An edit is in canvas.json within 500 ms, then saved goes to every page. 30 s after the last edit (45 s
  // after the first, while people go on drawing) a child commits it on the canvas's branch with a trailer
  // per editor, and pushes it: cmdCanvas's `canvas save`, so this thread never waits on git, and the push
  // has the origin checks of canvas new, edit and land. Nothing is written unless the worktree is on its
  // branch, with nothing staged outside the folder, and canvas.json is what this session left there; else
  // saving is paused, the document kept here, and looked at again each second.
  const SAVE_MS = 250, LOOK_MS = 1000, QUIET_MS = 180000, BUSY_MS = 5000, CHILD_MS = 180000, GIT_MS = 10000;
  const COMMIT_MS = Number(process.env.DEVTEAM_CANVAS_COMMIT_MS) || 30000;
  const PROMISOR = '^(remote\\..*\\.(promisor|partialclonefilter)|extensions\\.partialclone)$';
  const MIDWAY = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer'];
  // a new file beside it, renamed over it, so a reader sees the old text or the new, and a link there is
  // replaced, never followed
  const put = (file, text, mode = 0o644) => {
    const tmp = path.join(path.dirname(file), `.canvas-${crypto.randomBytes(8).toString('hex')}.tmp`);
    try { fs.writeFileSync(tmp, text, { flag: 'wx', mode }); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  };
  // run/canvas-token, read at each use, and made when it isn't there as this account's alone: every
  // dashboard of the project has the same one, so one that starts beside another takes nothing from it
  const token = () => canvasToken(runPath('canvas-token'), true);
  try { fs.mkdirSync(runPath('canvas'), { recursive: true }); token(); } catch {}
  const later = (cv, name, ms, fn) => { clearTimeout(cv.timers[name]); cv.timers[name] = setTimeout(() => { cv.timers[name] = null; fn(); }, ms); cv.timers[name].unref(); };
  const stop = (cv, name) => { clearTimeout(cv.timers[name]); cv.timers[name] = null; };

  // run/canvas/<slug>.lock: this dashboard holds the canvas, so no other dashboard or command writes it
  // meanwhile. A lock whose process is gone is taken over, set aside by a rename first, so of two takers
  // one gets it.
  const lock = (cv) => {
    const file = runFile(cv.slug, 'lock');
    const mine = JSON.stringify({ pid: process.pid, start: pidStartTicks(process.pid), id: newId() });
    for (let i = 0; i < 3; i++) {
      const whole = `${file}.${newId()}`;
      try { fs.writeFileSync(whole, mine, { flag: 'wx' }); fs.linkSync(whole, file); cv.lock = mine; return true; } catch (e) { if (e.code !== 'EEXIST') return false; } finally { fs.rmSync(whole, { force: true }); }
      const was = readText(file);
      let o = null;
      try { o = JSON.parse(was); } catch {}
      if (isObj(o) && pidLive(o.pid, o.start)) return false;
      const aside = `${file}.${newId()}`;
      try { fs.renameSync(file, aside); if (readText(aside) !== was) fs.linkSync(aside, file); } catch {}
      fs.rmSync(aside, { force: true });
    }
    return false;
  };
  const unlock = (cv) => { const file = runFile(cv.slug, 'lock'); if (cv.lock && readText(file) === cv.lock) fs.rmSync(file, { force: true }); cv.lock = null; };
  // who has edited since the last commit, kept in run/ too, so a dashboard that stops before it commits
  // leaves their names for the next
  const keepEditors = (cv) => { const file = runFile(cv.slug, 'editors'); const all = new Map([...cv.sending, ...cv.editors]); if (all.size) put(file, JSON.stringify([...all])); else fs.rmSync(file, { force: true }); };
  const editorsKept = (slug) => { try { const l = JSON.parse(fs.readFileSync(runFile(slug, 'editors'), 'utf8')); return l.filter((e) => Array.isArray(e) && e.length === 2 && e.every((x) => typeof x === 'string')); } catch { return []; } };

  // run/canvas/<slug>.held: the document while any of it is uncommitted, for a dashboard that starts after this
  // one stops: until then the worktree's file is its only other copy, and a checkout or a stash can take that
  const heldFile = (slug) => runFile(slug, 'held');
  const keepHeld = (cv) => { keepEditors(cv); if (cv.keptRev === cv.doc.rev) return; put(heldFile(cv.slug), JSON.stringify({ doc: cv.doc, images: [...cv.files.images], folderBytes: cv.files.folderBytes, saved: cv.saved, disk: cv.disk.hash, known: [...cv.known, cv.disk.hash].slice(-200) }), 0o600); cv.keptRev = cv.doc.rev; };
  const dropHeld = (cv) => { fs.rmSync(heldFile(cv.slug), { force: true }); cv.keptRev = null; };
  const textOf = (doc) => `${JSON.stringify(doc, null, 2)}\n`;
  const readHeld = (cv) => {
    try {
      const h = JSON.parse(fs.readFileSync(heldFile(cv.slug), 'utf8'));
      const files = { images: new Set(h.images), folderBytes: h.folderBytes };
      const doc = docFrom(JSON.stringify(h.doc), files);
      return doc && { files, doc, saved: h.saved, disk: { stamp: 'unread', hash: h.disk }, known: new Set([...h.known, sha256(textOf(doc))]), behind: true };
    } catch { return null; }
  };
  // the canvas read and held: null, or the status that refuses it. One whose worktree is off its branch isn't
  // read: that is another branch's document
  const hold = (cv, dir) => {
    const kept = fs.existsSync(heldFile(cv.slug));
    if (!kept && where(cv.slug).why) return 503;
    if (!lock(cv)) return 503;
    if (kept) {
      const h = readHeld(cv);
      if (!h) { unlock(cv); return 500; }
      const root = path.join(mainRoot, '.worktrees', `chore-canvas-${cv.slug}`);
      Object.assign(cv, h, { dir: path.join(root, ARTIFACTS_REL, cv.slug), text: null, clean: null, editors: new Map(editorsKept(cv.slug)), since: null, quiet: 0 });
      later(cv, 'commit', LOOK_MS, () => commit(cv));
      save(cv);
      return null;
    }
    // a file a save was making when its process died; anything odd by that name stays, and holds nothing up
    try { for (const f of fs.readdirSync(dir)) if (/^\.canvas-[0-9a-f]{16}\.tmp$/.test(f)) fs.rmSync(path.join(dir, f), { force: true }); } catch {}
    const files = filesIn(dir);
    const raw = readRaw(dir);
    const doc = files && docFrom(raw?.text ?? null, files);
    if (!doc) { unlock(cv); return 500; }
    const hash = sha256(raw.text);
    Object.assign(cv, { dir, files, doc, saved: doc.rev, text: raw.text, disk: { stamp: raw.stamp, hash }, known: new Set([hash]), behind: false, clean: null, editors: new Map(editorsKept(cv.slug)), since: null, quiet: 0 });
    if (cv.editors.size) later(cv, 'commit', LOOK_MS, () => commit(cv)); // what the last dashboard left uncommitted
    save(cv); // says paused at once if something is staged or midway
    return null;
  };
  // the canvas `slug` names, held here or kept by the last dashboard or open for editing: its folder, or null
  const openAt = (slug) => {
    if (typeof slug !== 'string' || !SLUG.test(slug) || landed(slug)) return null;
    const cv = canvases.get(slug);
    if (!cv?.doc && fs.existsSync(heldFile(slug))) hold(canvasOf(slug));
    return canvases.get(slug)?.doc ? canvases.get(slug).dir : folderOf(slug);
  };

  // why the canvas's newest edits can't be read here, so its worktree's file may be behind them, or null (kit-1848):
  // 'held', another dashboard has it open; 'kept', edits a stopped one kept weren't taken by the openAt before this.
  // The lock is read first: a dashboard letting a canvas go drops what it kept, its file written, before it unlocks.
  // A canvas command's lock (its id starts cli-) is not a dashboard's: it holds no edits
  const elsewhere = (slug) => {
    if (typeof slug !== 'string' || !SLUG.test(slug) || landed(slug) || canvases.get(slug)?.doc) return null;
    let o = null;
    try { o = JSON.parse(readText(runFile(slug, 'lock'))); } catch {}
    if (isObj(o) && pidLive(o.pid, o.start) && !String(o.id ?? '').startsWith('cli-')) return 'held';
    return fs.existsSync(heldFile(slug)) ? 'kept' : null;
  };

  // the worktree's own git folder, the one git made for it, or null
  const adminOf = (root) => {
    try {
      const named = /^gitdir: (.+)\n?$/.exec(fs.lstatSync(path.join(root, '.git')).isFile() ? fs.readFileSync(path.join(root, '.git'), 'utf8') : '')?.[1];
      const adm = fs.realpathSync(path.resolve(root, named));
      const back = fs.realpathSync(path.dirname(path.resolve(adm, fs.readFileSync(path.join(adm, 'gitdir'), 'utf8').trim())));
      return back === root && path.dirname(adm) === fs.realpathSync(path.join(commonDir, 'worktrees')) ? adm : null;
    } catch { return null; }
  };
  // the canvas's worktree, on its branch: { root, adm, br }, or { why }
  const where = (slug) => {
    const br = `chore-canvas-${slug}`;
    const root = draftWorktree(br);
    const adm = root && path.basename(root) === br ? adminOf(root) : null;
    if (!adm) return { why: 'worktree-gone' };
    return readText(path.join(adm, 'HEAD'))?.trim() === `ref: refs/heads/${br}` ? { root, adm, br } : { why: 'branch-moved' };
  };
  // where the canvas is written, as far as files alone say: { dir, root, adm, key }, or { why } saving waits.
  // `key` changes whenever the index or the branch does, so git is asked about the index only then.
  const standing = (cv) => {
    const { why, root, adm, br } = where(cv.slug);
    if (why) return { why };
    if (MIDWAY.some((f) => fs.existsSync(path.join(adm, f)))) return { why: 'index-dirty' };
    if (!draftDirOk(root, cv.slug)) return { why: 'branch-moved' };
    const dir = path.join(root, ARTIFACTS_REL, cv.slug);
    if (stampAt(path.join(dir, 'canvas.json')) !== cv.disk.stamp) {
      // a checkout there and back gives a version this session wrote or committed: written over. Any other
      // text is someone else's change, which is never written over. No file at all is nobody's, so the canvas is
      // written there: the way out once someone's change is seen to (a checkout removes it too, under index.lock)
      const raw = readRaw(dir);
      const hash = raw && sha256(raw.text);
      const none = stampAt(path.join(dir, 'canvas.json')) === 'none' && !fs.existsSync(path.join(adm, 'index.lock'));
      if (!none && (!raw || (hash !== cv.disk.hash && !cv.known.has(hash)))) return { why: 'branch-moved' };
      if (none || hash !== cv.disk.hash) cv.behind = true;
      cv.disk = { stamp: none ? 'none' : raw.stamp, hash: none ? cv.disk.hash : hash };
    }
    return { dir, root, adm, key: [path.join(adm, 'index'), path.join(commonDir, 'refs', 'heads', br), path.join(commonDir, 'packed-refs')].map(stampAt).join(' ') };
  };
  // whether anything outside the folder is staged: null, or why saving waits. The worktree's git folder is
  // given, and no hook, monitor or replace ref is followed.
  // A repository that fetches missing objects from a remote is refused first, as the read could run its program
  const staged = (cv, at) => new Promise((resolve) => {
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_DIR: at.adm, GIT_WORK_TREE: at.root, GIT_COMMON_DIR: path.resolve(commonDir), GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' };
    const opts = { cwd: at.root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: GIT_MS, killSignal: 'SIGKILL' };
    execFile('git', ['config', '--get-regexp', PROMISOR], opts, (none) => (none?.code !== 1 ? resolve('index-dirty') : execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.commitGraph=false', 'diff-index', '--cached', '--name-only', '--no-renames', '-z', 'HEAD', '--'], opts, (e, so) => {
      resolve(e || so.split('\0').some((f) => f && !f.startsWith(`${ARTIFACTS_REL}/${cv.slug}/`)) ? 'index-dirty' : null);
    })));
  });
  const pause = (cv, why) => {
    if (why) later(cv, 'look', LOOK_MS, () => save(cv));
    if (cv.paused === why) return;
    cv.paused = why;
    tellAll(cv, why ? { t: 'paused', why } : { t: 'resumed' });
    if (!why) { stop(cv, 'look'); if (cv.editors.size) armCommit(cv); }
  };
  const writeNow = (cv, at) => {
    keepHeld(cv);
    const text = textOf(cv.doc);
    put(path.join(at.dir, 'canvas.json'), text);
    Object.assign(cv, { text, saved: cv.doc.rev, behind: false, disk: { stamp: stampAt(path.join(at.dir, 'canvas.json')), hash: sha256(text) } });
  };
  // the document written, unless saving must wait: true once canvas.json holds it
  const save = (cv) => {
    cv.saving ??= (async () => {
      stop(cv, 'save');
      if (!cv.doc) return false;
      // judged until it is right with nothing awaited since: the index read again whenever it or the branch changed
      // (the worktree may move while git runs), and another git's index.lock waited for, 5 s at most. A checkout
      // midway holds it, while HEAD and the index still read as they were
      let at = standing(cv);
      for (const end = performance.now() + BUSY_MS; !at.why;) {
        const busy = fs.existsSync(path.join(at.adm, 'index.lock'));
        if (!busy && cv.clean?.key === at.key) break;
        if (performance.now() >= end || (busy && cv.paused)) { at = { why: 'index-dirty' }; break; }
        const why = busy ? await new Promise((r) => { setTimeout(() => r(null), 50); }) : await staged(cv, at);
        if (!cv.doc) return false; // let go meanwhile: its last page left, with nothing to write
        if (!busy) cv.clean = why ? null : { key: at.key };
        at = why ? { why } : standing(cv);
      }
      let wrote = false;
      if (!at.why && (cv.doc.rev !== cv.saved || cv.behind)) { try { writeNow(cv, at); wrote = true; } catch { at = { why: 'worktree-gone' }; } } // a full disk, a folder that can't be written
      if (at.why && (cv.doc.rev !== cv.saved || cv.editors.size)) { try { keepHeld(cv); } catch {} }
      pause(cv, at.why ?? null);
      if (wrote) tellAll(cv, { t: 'saved', rev: cv.saved });
      return !at.why;
    })().catch(() => false).finally(() => { cv.saving = null; }); // never rejects: most callers don't wait
    return cv.saving;
  };
  const armCommit = (cv) => { const now = performance.now(); cv.since ??= now; later(cv, 'commit', Math.max(0, Math.min(now + COMMIT_MS, cv.since + 1.5 * COMMIT_MS) - now), () => commit(cv)); };
  const edited = (cv, who) => {
    cv.editors.set(who.id, who.name);
    if (!cv.saving && !cv.timers.save) later(cv, 'save', SAVE_MS, () => save(cv));
    armCommit(cv);
  };
  // `canvas save` in a child: { head, pushed, error }
  const saver = (slug, ask) => new Promise((resolve) => {
    const fail = (e) => resolve({ head: null, pushed: false, error: e.message });
    const child = spawn(process.execPath, [ENTRY, 'canvas', 'save', slug], { cwd: mainRoot, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), stdio: ['pipe', 'pipe', 'pipe'] });
    child.on('error', fail); // first: with no file descriptor left there are no pipes, and the error comes later
    if (!child.stdin || !child.stdout || !child.stderr) return;
    let so = '', se = '';
    const late = setTimeout(() => child.kill('SIGKILL'), CHILD_MS);
    late.unref();
    child.stdout.on('data', (d) => { so += d; });
    child.stderr.on('data', (d) => { se = `${se}${d}`.slice(-4000); });
    child.stdin.on('error', () => {});
    child.on('close', (code) => {
      clearTimeout(late);
      const said = Object.assign({ head: null, pushed: false }, ...so.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {}; } }));
      resolve({ ...said, error: code === 0 ? null : firstLine(se) || `canvas save stopped (${code ?? 'killed'})` });
    });
    child.stdin.end(JSON.stringify({ token: token(), ...ask }));
  });
  // what was edited since the last commit, committed and pushed; one at a time. True once all of it is.
  // `land`: canvas land is at work on the branch, so nothing is pushed meanwhile.
  const commit = (cv) => {
    cv.committing = cv.committing.then(async () => {
      // the next dashboard commits it (editorsKept), or this one if the hand-over fails
      if (draining()) { later(cv, 'commit', COMMIT_MS, () => commit(cv)); return false; }
      if (!cv.doc && (landed(cv.slug) || where(cv.slug).why)) cv.unpushed = false; // landed, or taken away: no push to try again
      stop(cv, 'commit');
      const editors = cv.editors;
      let ok = true;
      if (editors.size || (cv.doc && cv.doc.rev !== cv.saved)) ok = await save(cv);
      const push = performance.now() >= cv.quiet;
      if (ok && (editors.size || (cv.unpushed && push))) {
        const { text, saved: rev } = cv;
        Object.assign(cv, { editors: new Map(), sending: editors, since: null });
        const r = await saver(cv.slug, { text: editors.size ? text : null, rev, editors: [...editors], push }).catch((e) => ({ head: null, pushed: false, error: e.message }));
        cv.sending = new Map();
        ok = !!r.head;
        if (ok && editors.size) { cv.known.add(sha256(text)); cv.last = { ...cv.last, head: r.head, rev }; }
        if (!ok) cv.editors = new Map([...editors, ...cv.editors]);
        cv.unpushed = !r.pushed;
        cv.last = { ...cv.last, pushed: r.pushed, error: r.error };
        try { keepEditors(cv); } catch {}
        cv.tries = r.error ? cv.tries + 1 : 0;
        // again: an edit taken meanwhile, a commit or push that failed (later each time), a push held back
        if (cv.editors.size || cv.unpushed) later(cv, 'commit', r.error ? Math.min(COMMIT_MS * 2 ** cv.tries, 600000) : push ? COMMIT_MS : Math.max(0, cv.quiet - performance.now()), () => commit(cv));
      }
      if (cv.doc && !cv.editors.size && cv.doc.rev === cv.saved && !cv.behind) dropHeld(cv);
      // nobody on it and nothing left to write or commit: let go
      if (!cv.conns.size && cv.doc && !cv.editors.size && cv.doc.rev === cv.saved && !cv.behind) { stop(cv, 'look'); Object.assign(cv, { doc: null, text: null, paused: null }); unlock(cv); }
      return ok;
    }).catch(() => false);
    return cv.committing;
  };
  // edits a dashboard wrote and stopped before committing
  if (C && commonDir) setTimeout(() => {
    let left = [];
    try { left = fs.readdirSync(runPath('canvas')).filter((f) => /\.(editors|held)$/.test(f)).map((f) => f.replace(/\.(editors|held)$/, '')); } catch {}
    for (const slug of new Set(left)) { if (canvases.get(slug)?.doc) continue; try { const dir = openAt(slug); if (!dir) continue; const cv = canvasOf(slug); if (cv.doc || hold(cv, dir) === null) commit(cv); } catch {} }
  }, 1000).unref();

  // POST /api/canvas/local (§8): a command of the supervisor's, never a browser's nor anything the gateway
  // forwards. { by, do: 'show' | 'save' | 'land' }, or an apply's or a take's { by, via, ops } (kit-658).
  const FORBIDDEN = ['origin', 'sec-fetch-site', 'x-devteam-relay', 'x-devteam-person', 'x-devteam-level'];
  // The CLI's proof in place of the token (kit-658; kit-657 final-1b M1): it sends a nonce of its own in
  // x-devteam-canvas-hello and gets { nonce, proof }, the dashboard's nonce and an HMAC under the token of
  // both, which only a holder of run/canvas-token can make; its request then carries x-devteam-canvas-proof,
  // `<that nonce>.<HMAC of it, the slug and the body's sha256>`, so the token never leaves the CLI. A nonce
  // is good for one request within 30 s; 256 at most are kept, the oldest dropped first. The two HMACs are
  // made with different words first, so no answer to a hello is ever a request's proof.
  const HEX64 = /^[0-9a-f]{64}$/;
  const NONCE_MS = 30000, NONCES = 256;
  const nonces = new Map();
  const mac = (key, ...parts) => crypto.createHmac('sha256', key).update(parts.join('\n')).digest('hex');
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && crypto.timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));
  const hello = (key, theirs) => {
    const now = performance.now();
    for (const [n, until] of nonces) if (until < now) nonces.delete(n);
    while (nonces.size >= NONCES) nonces.delete(nonces.keys().next().value);
    const nonce = crypto.randomBytes(32).toString('hex');
    nonces.set(nonce, now + NONCE_MS);
    return { nonce, proof: mac(key, 'devteam canvas dashboard', theirs, nonce) };
  };
  // a request's proof, its nonce spent as its header is read, before anything else is (spec-1 F3): { nonce, h } while
  // the nonce was issued here and is under 30 s old, else null
  const spend = (proof) => {
    const [nonce, h, more] = String(proof).split('.');
    const until = nonces.get(nonce);
    nonces.delete(nonce);
    return more === undefined && HEX64.test(h ?? '') && until !== undefined && until >= performance.now() ? { nonce, h } : null;
  };
  const proven = (key, spent, slug, body) => same(spent.h, mac(key, 'devteam canvas cli', spent.nonce, String(slug), sha256(body)));
  // A local apply's runs (§8): consecutive ops whose ops message fits 1 MB; null when one op alone passes it
  const runsOf = (base, by, ops) => {
    const head = (rev) => Buffer.byteLength(JSON.stringify({ t: 'ops', rev, by, ack: null, ops: [] }));
    const runs = [];
    let cur = [], bytes = 0;
    for (const op of ops) {
      const n = Buffer.byteLength(JSON.stringify(op));
      if (cur.length && head(base + runs.length + 1) + bytes + 1 + n <= L.serverMsgBytes) { cur.push(op); bytes += 1 + n; continue; }
      if (cur.length) runs.push(cur);
      if (head(base + runs.length + 1) + n > L.serverMsgBytes) return null;
      cur = [op];
      bytes = n;
    }
    if (cur.length) runs.push(cur);
    return runs;
  };
  // { by, via, ops } from the CLI: judged as one edit, sent as its runs, then written at once; the answer
  // waits for the write covering its rev, or says saved: false while saving is paused
  const applyLocal = async (cv, m) => {
    cv.files = filesIn(cv.dir) ?? cv.files;
    const { doc, why } = judge(cv, m.ops, 'full', null);
    if (why) return { status: 409, body: { why } };
    const by = { id: m.by, name: m.by, via: m.via };
    const base = cv.doc.rev;
    const runs = runsOf(base, by, m.ops);
    if (!runs) return { status: 409, body: { why: 'limit' } };
    cv.doc = runs.length === 1 ? doc : Object.freeze({ ...doc, rev: base + runs.length });
    runs.forEach((ops, i) => tellAll(cv, { t: 'ops', rev: base + i + 1, by, ack: null, ops }));
    edited(cv, { id: `by:${m.by}`, name: m.by });
    unselect(cv);
    const rev = cv.doc.rev;
    stop(cv, 'save');
    // a save already running may have read the document before this edit: saved again until it covers rev
    for (let i = 0; i < 3 && cv.doc && cv.saved < rev; i++) if (!await save(cv)) break;
    return { status: 200, body: { rev, edits: runs.length, saved: cv.saved >= rev } };
  };
  const bodyOf = (req) => new Promise((resolve) => {
    const parts = [];
    let n = 0;
    req.on('data', (d) => { n += d.length; if (n > L.localBodyBytes) { resolve(null); parts.length = 0; } else parts.push(d); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    for (const ev of ['error', 'close']) req.on(ev, () => resolve(null));
  });
  // every answer to a proven request is sealed (spec-1 F1): x-devteam-canvas-seal, an HMAC of its nonce, its status
  // and its body's sha256 (an empty body's for none), so a listener that relays the request can't change, swap or
  // drop the seal of what the CLI is told without the CLI seeing it
  const local = async (req, slug) => {
    const ctx = {};
    const r = await answerLocal(req, slug, ctx);
    return ctx.seal ? { ...r, seal: ctx.seal } : r;
  };
  const answerLocal = async (req, slug, ctx) => {
    if (!C) return { status: 503 };
    if (FORBIDDEN.some((h) => req.headers[h] !== undefined)) return { status: 403 };
    const given = req.headers['x-devteam-canvas-token'];
    const greeting = req.headers['x-devteam-canvas-hello'];
    const proof = req.headers['x-devteam-canvas-proof'];
    const key = token();
    if (!key || [given, greeting, proof].filter((x) => x !== undefined).length !== 1) return { status: 403 };
    // a hello is answered with nothing read of its body, and changes nothing
    if (greeting !== undefined) { req.resume(); return HEX64.test(greeting) ? { status: 200, body: hello(key, greeting) } : { status: 403 }; }
    if (given !== undefined && !same(given, key)) return { status: 403 };
    const spent = proof === undefined ? null : spend(proof);
    if (proof !== undefined && !spent) return { status: 403 };
    if (spent) ctx.seal = (status, text) => mac(key, 'devteam canvas answer', spent.nonce, String(status), sha256(text));
    if (Number(req.headers['content-length']) > L.localBodyBytes) return { status: 413 };
    const body = await bodyOf(req);
    if (!body) return { status: 413 };
    // the slug's form checked before it goes into the HMAC, so no part holds a line feed (plan-2 F6)
    if (spent && !(typeof slug === 'string' && SLUG.test(slug) && proven(key, spent, slug, body))) return { status: 403 };
    let m = null;
    try { m = JSON.parse(body.toString('utf8')); } catch {}
    const keys = isObj(m) ? Object.keys(m).sort().join() : '';
    const byOk = isObj(m) && typeof m.by === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(m.by);
    const asks = keys === 'by,do' && byOk && ['show', 'save', 'land'].includes(m.do) ? m.do : null;
    const applies = keys === 'by,ops,via' && byOk && ['apply', 'take'].includes(m.via) && Array.isArray(m.ops);
    let cv = typeof slug === 'string' && SLUG.test(slug) ? canvases.get(slug) : null;
    // land marks the canvas landed, then asks the open session to close
    if (typeof slug === 'string' && SLUG.test(slug) && landed(slug) && !(asks && cv?.doc)) return { status: 423, body: { why: 'closed' } };
    if (!cv?.doc && !openAt(slug)) return { status: 404 };
    // openAt holds what the last dashboard kept in run/, so the canvas is read again after it
    cv = canvases.get(slug);
    if (!cv?.doc) return { status: 503, body: { why: 'no-session' } };
    if (applies) return applyLocal(cv, m);
    if (!asks) return { status: 400 };
    if (asks !== 'show') {
      cv.quiet = performance.now() + QUIET_MS;
      if (asks === 'land' && !landed(slug)) return { status: 400 };
      if (!await save(cv)) return { status: 409, body: { why: 'paused' } };
      if (asks === 'land') {
        // no edit is taken from here: each page is told, and closed
        for (const c of [...cv.conns]) ws.safe(c, () => { tell(c, { t: 'closed', why: 'landed' }); ws.kill(c, 1000); });
      }
      if (!await commit(cv)) return { status: 409, body: { why: cv.paused ? 'paused' : 'commit' } };
      if (asks === 'land') { cv.unpushed = false; stop(cv, 'commit'); }
      // head: the branch's commit, whoever made it (canvas@1 §8)
      const head = (await gitAsync(['rev-parse', '--verify', '--quiet', `refs/heads/chore-canvas-${slug}^{commit}`]))?.trim() || cv.last.head;
      return { status: 200, body: { rev: cv.saved, saved: true, head } };
    }
    return { status: 200, body: { session: cv.session, rev: cv.doc.rev, saved: cv.saved, paused: cv.paused && { why: cv.paused }, commit: cv.last, people: [...cv.people.values()].map(({ id, name, ids }) => ({ id, name, ids })), doc: cv.doc } };
  };

  // ---- each client's seqs (§5): applied, seen, and the refusals remembered ----
  // Kept by person, then client: every ops shows each page's client and seq to all, so another person
  // may send them, and that must touch no one's book but their own.
  const judged = (cv, who, client, seq) => {
    const b = cv.book.get(who)?.get(client);
    if (b?.refused.has(seq)) return { refused: b.refused.get(seq) };
    return b && seq <= b.applied ? 'reack' : 'new';
  };
  const record = (cv, who, client, seq, why) => {
    if (!cv.book.has(who)) cv.book.set(who, new Map());
    const mine = cv.book.get(who);
    const b = mine.get(client) ?? { applied: 0, seen: 0, refused: new Map() };
    mine.delete(client);
    mine.set(client, b); // the latest last
    if (mine.size > CLIENTS) {
      // the oldest is forgotten, but never one an open connection is sending as
      const live = new Set([...cv.conns].filter((o) => o.who.id === who).map((o) => o.client));
      mine.delete([...mine.keys()].find((k) => !live.has(k)));
    }
    if (why) b.refused.set(seq, why); else b.applied = Math.max(b.applied, seq);
    b.seen = Math.max(b.seen, seq);
    for (const s of b.refused.keys()) if (s < b.seen - L.refusedMemory) b.refused.delete(s);
  };

  // ---- a page's messages ----
  // ops nested too deep to walk are a malformed edit (§5), not a fault of the server's
  // (a local apply's ops are bound by its body, not by a page's edit: maxOpsBytes null)
  const judge = (cv, ops, level, maxOpsBytes = L.editOpsBytes) => {
    try { return C.apply(cv.doc, ops, { ...cv.files, level, maxOpsBytes }); } catch (e) { if (e instanceof RangeError) return { why: 'shape' }; throw e; }
  };
  // a deleted node leaves every selection
  const unselect = (cv) => {
    for (const p of cv.people.values()) {
      const left = p.ids.filter((id) => own(cv.doc.nodes, id));
      if (left.length !== p.ids.length) { p.ids = left; selectionsChanged(cv); }
    }
  };
  const edit = (c, m) => {
    if (typeof m.client !== 'string' || !CLIENT.test(m.client) || !Number.isSafeInteger(m.seq) || m.seq < 1) return ws.kill(c, 1008);
    const cv = c.cv;
    const by = { id: c.who.id, name: c.who.name, via: 'page' };
    const ack = { client: m.client, seq: m.seq };
    // a View person's, before the book is read: it moves nobody's numbers, their own included
    if (c.who.level !== 'full') return tell(c, { t: 'refused', ...ack, why: 'view' });
    c.client = m.client;
    const before = judged(cv, c.who.id, m.client, m.seq);
    if (before === 'reack') return tell(c, { t: 'ops', rev: cv.doc.rev, by, ack, ops: [] });
    if (before !== 'new') return tell(c, { t: 'refused', ...ack, why: before.refused });
    cv.files = filesIn(cv.dir) ?? cv.files;
    const { doc, why } = judge(cv, m.ops, c.who.level);
    record(cv, c.who.id, m.client, m.seq, why);
    if (why) return tell(c, { t: 'refused', ...ack, why });
    cv.doc = doc;
    tellAll(cv, { t: 'ops', rev: doc.rev, by, ack, ops: m.ops });
    edited(cv, c.who);
    unselect(cv);
    return undefined;
  };
  const select = (c, m) => {
    if (!Array.isArray(m.ids) || m.ids.length > L.selectIds || !m.ids.every((x) => typeof x === 'string' && C.NODE_ID_RE.test(x))) return;
    const ids = [...new Set(m.ids)].filter((id) => own(c.cv.doc.nodes, id));
    const p = c.cv.people.get(c.who.id);
    if (p.ids.join() === ids.join()) return;
    p.ids = ids;
    selectionsChanged(c.cv);
  };
  // §7: a data message or a ping frame; the 31st in a second closes the connection
  // Messages are counted as they are read, so a server that stood still reads what came meanwhile all at
  // once: the time it stood still (a 250 ms beat that came late) is added to what each page may send, each
  // stall's share for as long as it lasted and a second more, so many short ones never add up. A page is owed
  // only the part since it opened, when the loop was running: one that opened while the beat was overdue gets
  // what came after (kit-1447), and one that opened after the stall has nothing to catch up on, and gets none.
  const BEAT = 250, JITTER = 50, STALL_MAX = 60000;
  let beatAt = performance.now();
  const beat = () => {
    const now = performance.now();
    const late = Math.min(now - beatAt - BEAT, STALL_MAX);
    beatAt = now;
    if (late > JITTER) for (const c of conns) { const owed = Math.min(late, now - c.opened); if (owed > JITTER) c.credits.push({ n: Math.ceil(L.perSecond * owed / 1000), until: now + owed + 1000 }); }
  };
  if (L) setInterval(beat, BEAT).unref();
  const allowed = (c) => { const now = performance.now(); return c.credits.reduce((n, x) => n + (now < x.until ? x.n : 0), L.perSecond); };
  const second = (c) => {
    let over = Math.max(0, c.sec - L.perSecond);
    for (const x of c.credits) { const n = Math.min(over, x.n); x.n -= n; over -= n; }
    c.credits = c.credits.filter((x) => x.n && performance.now() < x.until);
    c.sec = 0;
  };
  const counted = (c) => {
    c.sec += 1;
    if (c.sec > allowed(c)) { if (performance.now() - beatAt > BEAT + JITTER) beat(); if (c.sec > allowed(c)) ws.kill(c, 1008); }
    return c.open;
  };
  const kind = {
    pageMsg: L?.pageMsgBytes, frames: L?.pageFrames, unsent: UNSENT,
    counted: (c, what) => what === 'pong' || counted(c),
    message(c, m) {
      if (!counted(c)) return;
      if (m.t === 'edit') edit(c, m);
      else if (m.t === 'select') select(c, m);
      else if (m.t === 'pong') c.unanswered = 0;
    },
    leave(c) {
      if (!conns.delete(c)) return;
      for (const cancel of Object.values(c.timers)) cancel();
      const cv = c.cv;
      cv.conns.delete(c);
      const p = cv.people.get(c.who.id);
      if (--p.n === 0) { cv.people.delete(c.who.id); selectionsChanged(cv); }
      if (cv.conns.size) return;
      // the session ends with its last connection; the next has a new id. What it took is written and
      // committed now, and the document let go once it is.
      clearTimeout(cv.selTimer);
      cv.selTimer = null;
      fresh(cv);
      commit(cv);
    },
  };

  const accept = (req, socket, head, who, slug, dir) => {
    const cv = canvasOf(slug);
    const full = conns.size >= L.perServer || cv.conns.size >= L.perCanvas || [...cv.conns].filter((o) => o.who.id === who.id).length >= L.perPerson
      || (!cv.conns.size && [...canvases.values()].filter((x) => x.conns.size).length >= L.openCanvases);
    // §7: one over is accepted and closed at once, before welcome, so the page reads the code
    if (full) { ws.shake(req, socket); return ws.endSocket(socket, ws.closeFrame(1008)); }
    if (!cv.doc) { const status = hold(cv, dir); if (status) return ws.turnAway(socket, status); }
    ws.shake(req, socket);
    const c = { ...ws.connection(kind, who, socket), cv, credits: [], opened: performance.now() };
    conns.add(c);
    cv.conns.add(c);
    if (!cv.people.has(who.id)) { cv.people.set(who.id, { id: who.id, name: who.name, ids: [], n: 0 }); selectionsChanged(cv); }
    cv.people.get(who.id).n += 1;
    tell(c, { t: 'welcome', canvas: 1, session: cv.session, rev: cv.doc.rev, you: { id: who.id, conn: c.conn }, ...(cv.paused ? { paused: { why: cv.paused } } : {}) });
    ws.every(c, 'second', 1000, () => second(c));
    ws.every(c, 'ping', ws.pingMs, () => ws.ping(c));
    return ws.serve(c, head);
  };
  // presence@1 §2's guards with /canvas as the path, then the slug: { who, slug, dir }, or the status
  const guard = (req, upgrade) => {
    const who = ws.guard(req, upgrade, '/canvas');
    if (typeof who === 'number') return who;
    if (!C) return 503;
    const slug = new URLSearchParams(String(req.url).split('?').slice(1).join('?')).get('slug');
    const dir = openAt(slug);
    return dir ? { who, slug, dir } : 404;
  };

  // what the doc and export routes refuse a canvas asked without `at` with, in §8's order, or null. Never an
  // older copy without a word (kit-1848)
  const turned = (slug) => {
    const dir = openAt(slug);
    const why = elsewhere(slug);
    if (why) return { status: 503, body: { why } };
    if (!dir) return { status: 404 };
    return !canvases.get(slug)?.doc && where(slug).why ? { status: 503 } : null;
  };
  // the document of a canvas `turned` just let through: its session's, else its worktree's file; null for a bad one
  const newest = (slug) => {
    const held = canvases.get(slug)?.doc;
    if (held) return held;
    const dir = folderOf(slug);
    const files = dir && filesIn(dir);
    return files ? readDoc(dir, files) : null;
  };

  return {
    upgrade(req, socket, head) {
      socket.on('error', () => {});
      try {
        const g = draining() ? 503 : guard(req, true);
        if (typeof g === 'number') return void ws.turnAway(socket, g);
        accept(req, socket, head, g.who, g.slug, g.dir);
      } catch { socket.destroy(); }
    },
    // the status a plain request for /canvas gets: its guard's
    refusal: (req) => guard(req, false),
    // GET /api/canvas/doc: { status, body }. at 'main' is the canvas as main has it, session null.
    async doc(slug, at) {
      if (!C) return { status: 503 };
      if (at === 'main') {
        const ref = typeof slug === 'string' && SLUG.test(slug) ? mainRef() : null;
        const text = ref ? await gitAsync(['show', `${ref}:${ARTIFACTS_REL}/${slug}/canvas.json`]) : null;
        if (text === null) return { status: 404 };
        const doc = docFrom(text, {});
        return doc ? { status: 200, body: { session: null, rev: doc.rev, doc, repo: await repoNow() } } : { status: 500 };
      }
      if (at !== null) return { status: 404 };
      const no = turned(slug);
      if (no) return no;
      const held = canvasOf(slug);
      const repo = await repoOf(held);
      // judged and read after the wait: a session may have opened, ended or taken edits meanwhile
      const late = turned(slug);
      if (late) return late;
      const doc = newest(slug);
      return doc ? { status: 200, body: { session: held.session, rev: doc.rev, doc, repo } } : { status: 500 };
    },
    // GET /api/canvas/export (kit-1496): { status, body }, in §8's order. The target is judged first; then the
    // document the doc route answers with, without its repo: main's read from its folder's tree, so the tree
    // named is the one exported. The exporter runs in a child (canvasExportRun), 30 s at most; the rev is
    // the document's as sent to it.
    async export(slug, target, at) {
      if (!C) return { status: 503 };
      if (!['web', 'tokens', 'spec'].includes(target)) return { status: 400, body: { why: 'target' } };
      let doc = null, tree = null;
      if (at === 'main') {
        const ref = typeof slug === 'string' && SLUG.test(slug) ? mainRef() : null;
        tree = ref ? treeNow(await gitAsync(['ls-tree', ref, '--', `${ARTIFACTS_REL}/${slug}`])) : null;
        const text = tree ? await gitAsync(['cat-file', 'blob', `${tree}:canvas.json`]) : null;
        if (text === null) return { status: 404 };
        doc = docFrom(text, {});
      } else {
        const no = at === null ? turned(slug) : { status: 404 };
        if (no) return no;
        doc = newest(slug);
      }
      if (!doc) return { status: 500 };
      const rev = doc.rev;
      const r = await canvasExportRun({ doc, target, slug, tree });
      if (r.timeout) return { status: 503 };
      if (r.ok !== true) return r.errors?.some?.((e) => e.code === 'limit') ? { status: 413, body: { why: 'limit' } } : { status: 500 };
      return { status: 200, body: { target, rev, tree, files: r.files, report: r.report } };
    },
    local,
    // every connection closed with `code` (a hand-over to a new kit), what wasn't written yet kept in
    // run/ first; the new kit's dashboard writes and commits it
    closeAll(code = 1001) {
      for (const cv of canvases.values()) if (cv.doc && (cv.doc.rev !== cv.saved || cv.editors.size)) { try { keepHeld(cv); } catch {} }
      for (const c of [...conns]) ws.kill(c, code);
    },
  };
}

// ===== live presence: the log's changes (presence@1 changed, kit-633) =====
// What a dashboard calls `onChange` for: its instance's live log folder (run/log/, append-only files),
// as the names and sizes of its *.jsonl files, differing from the last look. fs.watch only prompts a
// look, and tick() looks too (the dashboard runs it each second): where watching isn't reliable (a
// network disk, a watch that died or never started because the folder didn't exist yet) a change is
// still seen within a second. A difference is all that counts, so a lock file, or an event with
// nothing new, is nothing. look() is also run by each /api/data read, so a change the watch hasn't
// delivered yet still counts. Returns { look, tick, close }.
// With `file`, one file in `dir` is watched instead, by its size and mtime (it may be rewritten at
// the same size): a session's thread-working mark, the hub's threads with the operator. Only an
// event naming it (or naming nothing) prompts a look, so a busy folder such as run/ costs little.
export function presenceChanged(dir, onChange, { file = null } = {}) {
  let seen = null;
  let watcher = null;
  const sig = () => {
    if (file) { try { const st = fs.statSync(path.join(dir, file)); return `${st.size}:${st.mtimeMs}`; } catch { return '-'; } }
    let names;
    try { names = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).sort(); } catch { return ''; }
    return names.map((f) => { try { return `${f}:${fs.statSync(path.join(dir, f)).size}`; } catch { return `${f}:-`; } }).join('|');
  };
  const look = () => {
    const s = sig();
    if (seen === null || s === seen) { seen = s; return; }
    seen = s;
    try { onChange(); } catch {}
  };
  const close = () => { try { watcher?.close(); } catch {} watcher = null; };
  const watch = () => {
    if (watcher) return;
    try {
      watcher = fs.watch(dir, { persistent: false }, (_, name) => { if (!file || !name || String(name) === file) look(); });
      watcher.on('error', close);
    } catch { watcher = null; }
  };
  look();
  watch();
  return { look, tick: () => { watch(); look(); }, close };
}

export function startHub(log, { kit = null, image = false, standalone = false } = {}) {
  // the hub alone runs its owner actions where it was started, as box-thread's run: on a box that is
  // where the image's kit is no checkout; a dashboard's run in its project
  const actionCwd = standalone ? process.cwd() : mainRoot;
  const listHead = { hub: 1, kit, ...(image ? { image: true } : {}) };
  const retry = Number(process.env.DEVTEAM_HUB_RETRY_MS ?? 30000);
  const ownHost = (h) => [`127.0.0.1:${HUB_PORT}`, `localhost:${HUB_PORT}`].includes(h ?? '');
  // the hub page's policy, and its alpha's under alphaCsp
  const hubPolicy = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; frame-src ${PORT_RANGE.map((p) => `http://127.0.0.1:${p}`).join(' ')}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
  // One scan at a time, its answer kept for 2 s: however often pages ask, the block is probed at
  // most every 2 s. An instance speaking a newer hello than this hub knows lists only root and port.
  let scanning = null;
  let scanned = { at: 0, list: [] };
  const probeAll = async () => (await Promise.all(PORT_RANGE.map(async (p) => {
    const h = await probeHello(p);
    if (!h) return null;
    return Number(h.devteam) === 1 ? { ...h, port: p } : { devteam: h.devteam, root: h.root, port: p };
  }))).filter(Boolean).sort((a, b) => String(a.root).localeCompare(String(b.root)));
  const scan = () => {
    if (Date.now() - scanned.at < 2000) return Promise.resolve(scanned.list);
    scanning ??= probeAll().then((list) => { scanned = { at: Date.now(), list }; return list; }).finally(() => { scanning = null; });
    return scanning;
  };
  // the machine's memory, a reading a minute (kit-591): started when a listen succeeds, stopped only
  // when the hub is closed for good
  const recorder = memoryRecorder(log, scan);
  // its live health, a sample every 5 s in this process's memory (kit-836), started and stopped with it
  const health = boxHealth(log, scan, { kit });
  // What holds the hub port: 'hub', 'other' (a clean answer that isn't a hub), or 'unsure' (slow,
  // or gone between the bind and the ask), which is no reason to stop trying.
  const holder = () => new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: HUB_PORT, path: '/instances.json', timeout: 2000, headers: { host: `127.0.0.1:${HUB_PORT}`, 'sec-fetch-site': 'same-origin' } }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => { try { resolve(JSON.parse(b)?.hub === 1 ? 'hub' : 'other'); } catch { resolve('other'); } }); });
    r.on('timeout', () => { r.destroy(); resolve('unsure'); });
    r.on('error', () => resolve('unsure'));
  });
  // The threads as the dock reads them, folded again only when the store's file changed.
  let threadsMemo = { key: null, body: '[]' };
  const threadsRead = () => {
    const st = fs.statSync(operatorThreadsFile(), { throwIfNoEntry: false });
    const key = st ? `${st.size}:${st.mtimeMs}` : '';
    if (key !== threadsMemo.key) threadsMemo = { key, body: JSON.stringify(st ? operatorThreads() : []) };
    return threadsMemo.body;
  };
  // What the operator is at, as the owner's own command reads it from tmux (operator-thread status):
  // in a child, one at a time, its answer kept 5 s, so a read of the threads never waits on tmux
  // beyond the first. A press asks again at once.
  const ownerEnv = ownerActionEnv('hub');
  let op = { at: 0, state: { state: 'unknown', can_start: false, box: onBox() } };
  let asking = null;
  const askOperator = () => (asking ??= new Promise((resolve) => {
    execFile(process.execPath, [ENTRY, 'operator-thread', 'status', '--json'], { cwd: actionCwd, env: ownerEnv, timeout: 20000, maxBuffer: 65536 }, (err, stdout) => {
      try { const j = JSON.parse(stdout); if (!err && isObj(j) && typeof j.state === 'string') op = { at: Date.now(), state: { state: j.state, can_start: j.can_start === true, box: j.box === true, session: String(j.session ?? '') } }; } catch {}
      resolve();
    });
  }).finally(() => { asking = null; }));
  const operatorNow = async () => {
    if (!op.at) await askOperator();
    else if (Date.now() - op.at > 5000) askOperator();
    return op.state;
  };
  // An owner action: from the hub's own page and nowhere else. A browser sends Origin and
  // Sec-Fetch-Site on every fetch POST, and both must say this page (a dashboard takes a secret on
  // the same terms); on a box the gateway, behind its passkey, asks for the owner's page and says so.
  // On a laptop that is all it can tell: anything on this machine can send those headers, a session
  // of the owner's own fleets included, as it can to any dashboard here (and type into tmux). On a
  // box the owner is never local, so a press must also carry the gateway's signature (threadsNeedGateway),
  // each nonce taken once; the owner's command is handed it and checks it again.
  const seenNonces = new Map();
  // Every refusal or failure is a line in the hub's failures file (appendActionFailure); a page's own
  // report of one (report: true, /operator/action-failure) takes the same checks, then is kept there.
  const ownerPost = (req, send0, act, { report = false } = {}) => {
    const failed = { raw: null, stderr: null, size: 0, ran: false };
    const action = String(req.url).split('?')[0].slice(10);
    const send = (status, type, payload) => {
      if (status >= 400 && !report) appendActionFailure(hubFailuresFile(), { req, port: HUB_PORT, repo: null, action, status, error: sentError(payload), kitSaid: failed.kitSaid, field: failed.field, stderr: failed.stderr, bodyBytes: failed.size || undefined }, failed.raw);
      return send0(status, type, payload);
    };
    const refuse = (error) => send(403, 'application/json', JSON.stringify({ error }));
    if (req.headers['sec-fetch-site'] !== 'same-origin' || req.headers.origin !== `http://127.0.0.1:${HUB_PORT}` || !(req.headers['content-type'] ?? '').startsWith('application/json')) return refuse('owner actions only from the hub\'s own page');
    const boxed = threadsNeedGateway();
    const header = (k) => { const v = req.headers[`x-devteam-gateway-${k}`]; return typeof v === 'string' ? v : null; };
    const boxOnly = 'on a box the owner\'s threads come only through the box\'s gateway';
    if (boxed && !(header('ts') && header('nonce') && header('sig'))) return refuse(boxOnly);
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size <= HUB_BODY_MAX) return void chunks.push(c);
      // cut off, so the page sees a network failure: the reason is kept here
      if (size - c.length <= HUB_BODY_MAX && !report) appendActionFailure(hubFailuresFile(), { req, port: HUB_PORT, repo: null, action, status: 413, error: `the body is over ${HUB_BODY_MAX} bytes; cut off, nothing was saved`, bodyBytes: size });
      chunks.length = 0;
      req.destroy();
    });
    req.on('end', async () => { try {
      const raw = Buffer.concat(chunks);
      failed.size = size;
      failed.raw = raw.toString('utf8');
      let proof = null;
      if (boxed) {
        proof = { path: req.url, ts: header('ts'), nonce: header('nonce'), sig: header('sig'), body: raw.toString('base64') };
        const why = gatewayProofProblem(proof) ?? (seenNonces.has(proof.nonce) ? 'its signature was used already' : null);
        if (why) { log(`hub: refused ${req.url}: ${why}`); return refuse(`${boxOnly} (${why})`); }
        const now = Date.now();
        for (const [n, at] of seenNonces) if (now - at > 2 * OPERATOR_PROOF_MS) seenNonces.delete(n);
        seenNonces.set(proof.nonce, now);
      }
      // who pressed it (kit-252), only now that every check above has passed
      const person = requestPerson(req);
      if (person?.bad) return send(400, 'application/json', JSON.stringify({ error: PERSON_MALFORMED }));
      let args = null;
      // a body no check foresaw is a bad request, never a crash: a throw here would end the dashboard
      let parsed = null;
      if (report) {
        try { parsed = JSON.parse(raw.toString('utf8') || '{}'); } catch {}
        const rec = pageFailure(parsed);
        if (!rec) return send(400, 'application/json', JSON.stringify({ error: 'missing or invalid fields: { action, message or status, cause?, id?, thread?, question?, goal?, client?, files? }' }));
        if (!pageFailureRateOk(hubFailuresFile(), req)) return send(429, 'application/json', JSON.stringify({ error: 'too many failure reports this minute; this one was not kept' }));
        appendActionFailure(hubFailuresFile(), { ...rec, req, source: 'page', port: HUB_PORT, repo: null });
        return send(200, 'application/json', JSON.stringify({ ok: true }));
      }
      try { parsed = JSON.parse(raw.toString('utf8') || '{}'); args = isObj(parsed) ? act(parsed) : null; } catch { args = null; }
      if (args && args.some((a) => typeof a !== 'string' || a.includes('\0'))) args = null;
      // the owner's message too long for a turn: what to cut, in their terms (the dashboard's ACTION_LONG)
      const long = !args && isObj(parsed) && typeof parsed.text === 'string' ? hubTurnTooLong(parsed.text) : null;
      // (each of these two the kit's own words: a length, a field's name)
      if (long) { failed.kitSaid = true; return send(400, 'application/json', JSON.stringify({ error: long })); }
      if (!args) { failed.kitSaid = true; failed.field = failureField(act, parsed); return send(400, 'application/json', JSON.stringify({ error: refusedFields(failed.field) })); }
      // Start writes no line, and the operator's tmux session it opens must carry no person
      const env = personEnv(ownerEnv, args[1] === 'start' ? null : person);
      failed.ran = true;
      const r = await runOwnerAction(args, { env: proof ? { ...env, DEVTEAM_THREAD_PROOF: 'stdin' } : env, timeout: 120000, log, input: proof ? JSON.stringify(proof) : null, cwd: actionCwd });
      if (!r.ok) failed.stderr = r.stderr;
      // what the operator is at is asked afresh before the next read answers: a press may have
      // started it, and a read served from before the press would offer Start again
      op.at = 0;
      send(r.ok ? 200 : 400, 'application/json', JSON.stringify(r.ok ? { ok: true, out: r.stdout.trim() } : { error: r.stderr.split('\n').filter((l) => l && !l.startsWith('devteam: warning:')).join(' ').replace(/^devteam: /, '') || r.stdout.trim() || 'failed' }));
    } catch (e) {
      // a throw no check foresaw: a 500, and its class and message in the failures file, never an unhandled rejection
      failed.stderr = `${e?.name ?? typeof e}: ${e?.message ?? String(e)}`;
      log(`hub: ${req.url} failed: ${e?.name ?? typeof e}`);
      try { send(500, 'application/json', JSON.stringify({ error: failed.ran ? ACTION_UNSURE : 'the hub failed before it did this; nothing was saved' })); } catch {}
    } });
  };
  let held = null;
  // what a dashboard handing over to a new kit closes (kit-288): the hub it serves, or its next try
  let current = null;
  let again = null;
  let stopped = false;
  const hubDir = () => laptopUploadsDir({ hub: true });
  const bodyMs = uploadLimits().bodyMs;
  // live presence on the hub's own pages (presence@1): its people, and a changed when its threads
  // with the operator change (their store's file), so the dock shows a reply when it is written; a
  // project's log is its own dashboard's to tell, never the hub's
  const presence = presenceRelay({ okHost: ownHost, ownerCwd: actionCwd });
  const threadsWatch = presenceChanged(operatorDir(), () => presence.changed(), { file: path.basename(operatorThreadsFile()) });
  const threadsTick = setInterval(threadsWatch.tick, 1000);
  threadsTick.unref();
  const handle = { close() { stopped = true; clearTimeout(again); clearInterval(threadsTick); threadsWatch.close(); recorder.stop(); health.stop(); presence.closeAll(1001); current?.close(); current?.closeIdleConnections?.(); current = null; } };
  const tryListen = () => {
    if (stopped) return;
    failureVocabLoad(); // the kit's words, for a refused action's line, read now and off the request path
    const hub = trackRequests(http.createServer(async (req, res) => {
      // as a dashboard's: five minutes for a body, for all but an upload (UPLOAD_REQUEST_MS, and its stall timer)
      const bodyTimer = setTimeout(() => { if (!req.complete) req.destroy(); }, bodyMs);
      bodyTimer.unref();
      req.once('close', () => clearTimeout(bodyTimer));
      const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); res.end(body); };
      if (!ownHost(req.headers.host)) return send(403, 'text/plain; charset=utf-8', 'the hub answers only on its own address');
      // /presence is a socket: a plain request gets its guard's status (presence@1 §2), before the redirect
      if (req.url === '/presence' || req.url.startsWith('/presence?')) return presence.refuse(req, res);
      // One address: the hub listens on 127.0.0.1 only, and dashboards let only that origin frame
      // them, so localhost (which may mean ::1, held by something else) is sent there.
      if (req.headers.host !== `127.0.0.1:${HUB_PORT}`) { res.writeHead(302, { location: `http://127.0.0.1:${HUB_PORT}${req.url.startsWith('/') ? req.url : '/'}`, 'cache-control': 'no-store' }); return res.end(); }
      // a file for a thread with the operator (kit-724), stored and served beside no project: on a box the gateway's
      const sendRes = (_, ...a) => send(...a);
      if (req.method === 'POST' && (req.url === '/upload' || req.url.startsWith('/upload?'))) {
        clearTimeout(bodyTimer);
        let name = null; // read in the try below (a bad URL is its 500)
        // a refused upload is a failed owner action too (appendActionFailure): its reason, size and type, never its name
        const upSend = (_, status, type, payload, ...rest) => {
          if (status >= 400) appendActionFailure(hubFailuresFile(), { req, port: HUB_PORT, repo: null, action: 'upload', status, error: sentError(payload), bodyBytes: Number(req.headers['content-length']) || undefined, fileType: fileExt(name) || undefined, scrub: name ? [name] : [] });
          return send(status, type, payload, ...rest);
        };
        try { name = new URL(req.url, 'http://x').searchParams.get('name'); return await receiveLaptopUpload(req, res, name, upSend, { dir: hubDir, hub: true }); } catch (e) {
          log(`hub: a dropped file could not be stored: ${e.message}`);
          if (!res.headersSent && !res.destroyed) return upSend(res, 500, 'application/json', JSON.stringify({ error: 'this machine could not store this file' }), { connection: 'close' });
          return void req.destroy();
        }
      }
      if (req.method === 'GET' && req.url.startsWith('/upload/')) return await serveLaptopUpload(req, res, req.url.split('?')[0], sendRes, { dir: hubDir, hub: true });
      const act = req.method === 'POST' && req.url.startsWith('/operator/') && Object.hasOwn(HUB_ACTIONS, req.url.slice(10)) ? HUB_ACTIONS[req.url.slice(10)] : null;
      if (act) return ownerPost(req, send, act);
      if (req.method === 'POST' && req.url === '/operator/action-failure') return ownerPost(req, send, null, { report: true });
      if (req.method !== 'GET') return send(405, 'text/plain; charset=utf-8', 'the hub only lists, and takes the owner\'s threads with the operator', { allow: 'GET' });
      if (req.url === '/') return servePage(null, req, res, 'hub', hubPolicy, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      // the live alpha (alpha@1, kit-961): the hub app of the project whose dashboard started this hub,
      // under the hub page's policy with alphaCsp's changes; a hub with no project has no install
      if (req.url === '/alpha.json') { const { on, verified, release, why } = alphaState('hub', !standalone); return send(200, 'application/json', JSON.stringify({ on, verified, release, why })); }
      if (alphaServe('hub', req, res, () => hubPolicy, !standalone) !== DASH_NEXT) return;
      // The list is for the hub's own page: another site's page doesn't get to make the hub probe
      // the block (a browser always says where a request came from). The page itself opens from
      // anywhere, a link in a README included.
      const site = req.headers['sec-fetch-site'];
      if (req.url === '/instances.json' && site && !['same-origin', 'none'].includes(site)) return send(403, 'text/plain; charset=utf-8', 'the list is for the hub\'s own page');
      if (req.url === '/instances.json') return send(200, 'application/json', JSON.stringify({ ...listHead, instances: await scan() }));
      // the machine's memory readings (machine-memory@1), refused to another site's page as the list is
      if (req.url === '/memory.json' || req.url.startsWith('/memory.json?')) {
        if (site && !['same-origin', 'none'].includes(site)) return send(403, 'text/plain; charset=utf-8', 'the readings are for the hub\'s own page');
        // the detail (it can name the hub's own file) goes to the hub's log, once, never to the page
        try { return await serveMemory(req, send); } catch (e) { recorder.say(`/memory.json: ${e?.message ?? String(e)}`); return send(500, 'application/json', JSON.stringify({ error: 'memory readings unavailable' })); }
      }
      // the machine's live health (box-health@1), refused as the readings are; off, no route
      if (health.on && (req.url === '/box-health.json' || req.url.startsWith('/box-health.json?'))) {
        if (site && !['same-origin', 'none'].includes(site)) return send(403, 'text/plain; charset=utf-8', 'the readings are for the hub\'s own page');
        try { return health.serve(req, send); } catch (e) { health.fail('sampler', '/box-health.json', e); return send(500, 'application/json', JSON.stringify({ error: 'box health unavailable' })); }
      }
      // The operator's threads, for the Overview's dock: a GET carries no Origin, so it is refused
      // when the browser says another site's page asks (as a dashboard's /api/threads is).
      if (req.url === '/operator/threads') {
        if (site !== undefined && site !== 'same-origin') return send(403, 'application/json', JSON.stringify({ error: "not for another site's page" }));
        let threads;
        try { threads = threadsRead(); } catch (e) { return send(500, 'application/json', JSON.stringify({ error: e.message })); }
        const body = `{"operator":${JSON.stringify(await operatorNow())},"threads":${threads}}`;
        // nothing changed since the page's last read: a 304, and the browser keeps its copy
        const tag = `"${sha256(body).slice(0, 20)}"`;
        if (req.headers['if-none-match'] === tag) { res.writeHead(304, { etag: tag, 'cache-control': 'private, no-cache' }); return res.end(); }
        return send(200, 'application/json', body, { etag: tag, 'cache-control': 'private, no-cache' });
      }
      if (servePageAsset(req, res, 'hub') !== DASH_NEXT) return;
      return send(404, 'text/plain; charset=utf-8', 'not found');
    }));
    current = hub;
    hub.on('upgrade', (req, socket, head) => presence.upgrade(req, socket, head));
    hub.once('error', async (e) => {
      if (current === hub) current = null;
      if (stopped) return;
      if (standalone) {
        // said once for each state, never at each retry (a slow answer, unsure, changes nothing); the
        // timer keeps this process alive
        const now = e.code === 'EADDRINUSE' ? await holder() : `error ${e.message}`;
        if (now !== held && now === 'other') log(`hub: port ${HUB_PORT} is held by something that isn't a devteam hub; retrying every ${retry / 1000} s`);
        else if (now !== held && now.startsWith('error ')) log(`hub: ${e.message}; retrying every ${retry / 1000} s`);
        if (now !== 'unsure') held = now;
        return void (again = setTimeout(tryListen, retry));
      }
      if (e.code !== 'EADDRINUSE') return log(`hub: ${e.message}`);
      if ((await holder()) !== 'other') { if (!stopped) (again = setTimeout(tryListen, retry)).unref(); }
      else log(`hub: port ${HUB_PORT} is held by something that isn't a devteam hub; this dashboard won't serve the hub`);
    });
    hub.requestTimeout = UPLOAD_REQUEST_MS;
    keepAlive(hub).listen(HUB_PORT, '127.0.0.1', () => { log(`hub on http://127.0.0.1:${HUB_PORT}`); recorder.start(); health.start(); });
  };
  tryListen();
  return handle;
}

