// IT-2 (interactive threads, Pointing), end to end in the real lane: the box's gateway (a claimed owner's
// session), the project's dashboard behind it on a box, its page in headless Chrome loaded through the
// gateway, and the thread's own session in tmux (a stand-in agent that logs what it is sent). The owner
// shift-clicks an element of artifact viewer-a in the viewer and sends words from the composer: the thread
// is born on that spot, the gateway signs the turn, and the first line typed into the session's pane is the
// prefix with "pointing at spot 1" and none of what the page wrote. Then, with that thread open, a
// shift-click on an element of viewer-b puts a spot chip in the composer; the next Send re-points the
// thread, and the line typed names viewer-b with "pointing at spot 2 (new)". Both turns carry the
// gateway's signature, and the second its spot. The thread's Terminal shows its session's own pane.
// (Each test file imports ./lib/chrome.mjs itself: test/run.mjs puts a file in its Chrome group by it.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PORTS, freePort, hasTmux, startDashboard, threadsFixture, until, write } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { fakeApp } from './lib/dashboard-page.mjs';
import { ecKeys } from './lib/jwk.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const J = JSON.stringify;
// The gateway reads both once, as it loads: its hub (a stand-in) and its instance block, whose first port
// is the dashboard's. Put back after the import, so the fixture's own commands keep lib/kit.mjs's values.
const HUB = PORTS + 2;
const DASH = PORTS + 50;
const saved = { hub: process.env.DEVTEAM_HUB_PORT, base: process.env.DEVTEAM_PORT_BASE };
process.env.DEVTEAM_HUB_PORT = String(HUB);
process.env.DEVTEAM_PORT_BASE = String(DASH);
const G = await import('../cloud/gateway.mjs');
process.env.DEVTEAM_HUB_PORT = saved.hub;
process.env.DEVTEAM_PORT_BASE = saved.base;

// --- a software authenticator, to claim the box as its owner (as test/gateway-terminal.test.mjs has it) ---
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u64 = (b) => Buffer.from(b).toString('base64url');
function cbor(v) {
  const head = (mt, n) => (n < 24 ? Buffer.from([(mt << 5) | n]) : n < 256 ? Buffer.from([(mt << 5) | 24, n]) : n < 65536 ? Buffer.from([(mt << 5) | 25, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(5); b[0] = (mt << 5) | 26; b.writeUInt32BE(n, 1); return b; })());
  if (v === false || v === true || v === null) return Buffer.from([v === false ? 0xf4 : v === true ? 0xf5 : 0xf6]);
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error(`cbor: ${typeof v}`);
}
function authenticator() {
  const { jwk } = ecKeys();
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  const id = crypto.randomBytes(16);
  return {
    create(opts, origin) {
      const cd = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: opts.challenge, origin }));
      const len = Buffer.alloc(2); len.writeUInt16BE(id.length);
      const ad = Buffer.concat([sha(opts.rp.id), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), len, id, cbor(cose)]);
      return { rawId: u64(id), clientDataJSON: u64(cd), attestationObject: u64(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
  };
}
const listen = (srv, port) => new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(port, '127.0.0.1', () => resolve(srv.address().port)); });
const closeAll = (srv) => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); });
function request(port, host, method, route, { body, cookie = '', origin = null } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const headers = { host, ...(data ? { 'content-type': 'application/json', origin: origin ?? `http://${host}` } : {}), ...(cookie ? { cookie } : {}) };
    const r = http.request({ host: '127.0.0.1', port, method, path: route, headers, setHost: false }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => { const text = Buffer.concat(parts).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, headers: res.headers, text, json }); });
    });
    r.on('error', reject);
    r.end(data ?? undefined);
  });
}

// On CI's Node 22+ it never skips (as test/browser-dialogs.test.mjs): a runner without tmux or Chrome fails it
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const cant = !hasTmux ? 'needs tmux' : canDrive ? null : 'needs Chrome and a Node with WebSocket';
// A wait with a real bound (kit.mjs's until polls 1,200 times, whatever it is given): a turn typed into a
// thread's session waits on the session's start (its worktree, its launch) and then its quiet window
// (SESSION_SILENCE_MS, 10 s); on a loaded CI shard that start has taken over a minute, so 3 minutes
const SESSION_TYPED_MS = 180000;
const within = async (ms, f, what) => {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(`timed out after ${ms / 1000} s waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
};

test('IT-2 lane: a shift-click in the viewer, sent from the composer through the gateway, reaches the thread\'s session as its prefix; a second, in another artifact, re-points it; --shot draws it; a preview, a ticket card and the dashboard each type their subject', { skip: cant && !mustRun ? cant : false, timeout: 600000 }, async (t) => {
  if (cant) assert.fail(`${cant}: on CI this test runs, never skips`);
  const later = cleanup(t);
  const F = threadsFixture('it2-lane');
  later(() => { spawnSync('tmux', ['kill-server'], { env: F.env({}) }); F.done(); });
  // viewer-a and viewer-b on main, as the supervisor lands them
  for (const slug of ['viewer-a', 'viewer-b']) fs.cpSync(path.join(here, 'fixtures/artifact-viewer', slug), path.join(F.old, 'docs/devteam/project/artifacts', slug), { recursive: true });
  // the thread's own session: a stand-in agent (not Claude Code) that logs what it is sent
  const keys = path.join(F.base, 'keys.txt');
  const agent = path.join(F.base, 'bin', 'stand-in-agent');
  write(agent, `#!/usr/bin/env node\nconst fs = require('node:fs');\nprocess.stdout.write('stand-in agent\\n> ');\nprocess.stdin.on('data', (d) => { fs.appendFileSync(${J(keys)}, String(d)); process.stdout.write('> '); });\n`);
  fs.chmodSync(agent, 0o755);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const sj = JSON.parse(m[1]);
  Object.assign(sj, { owner_sessions: true, agent_command: agent, session_max_live: 8 });
  delete sj.resume_command;
  fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(sj, null, 2)));
  F.g(['add', '-A', 'docs'], F.old);
  F.g(['commit', '-qm', 'artifacts viewer-a and viewer-b; a session per thread'], F.old);
  // a ticket, for its card on the Board
  const TICKET = 'lane-01-card';
  F.sup(['ticket', 'add', TICKET, '--json', J({ title: 'The card to point at', feature: 'chores', component: 'lane', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['web/**'], done_when: ['its test passes'], notes: 'n' })]);
  // a running app, a preview on the box: served on its own name by the gateway, its lens framing the app
  const app = await fakeApp();
  later(() => app.close());
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const typed = () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '');

  // the box: a stand-in hub listing the project (turn_route: 1, as this kit's hello says: the gateway
  // binds the owner turn's route for it), the gateway, the owner's claim
  const listed = { previews: [] };
  const hub = http.createServer((q, s) => { q.resume(); s.writeHead(200, { 'content-type': 'application/json' }); s.end(J({ hub: 1, instances: [{ devteam: 1, name: 'alpha', root: F.old, port: DASH, turn_route: 1, previews: listed.previews }] })); });
  await listen(hub, HUB);
  later(() => closeAll(hub));
  const gw = await freePort();
  const publicUrl = `http://box.localhost:${gw}`;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-it2-lane-'));
  later(() => fs.rmSync(scratch, { recursive: true, force: true }));
  const ttydPage = path.join(scratch, 'ttyd.html');
  fs.writeFileSync(ttydPage, "the gateway's copy of ttyd");
  const uploadsDir = path.join(scratch, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const g = G.createGateway({ publicUrl, dir: path.join(scratch, 'gw'), ttydPort: await freePort(), ttydPage, uploadsDir, log: (x) => logs.push(x) });
  await listen(g.server, gw);
  later(() => closeAll(g.server));
  const host = `box.localhost:${gw}`;
  const token = /claim#([A-Za-z0-9_-]+)/.exec(logs.join('\n'))?.[1];
  const a = authenticator();
  const o = await request(gw, host, 'POST', '/auth/claim/options', { body: { token } });
  assert.equal(o.status, 200, o.text);
  const v = await request(gw, host, 'POST', '/auth/claim/verify', { body: { token, ...a.create(o.json, publicUrl) }, cookie: (o.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; '), origin: publicUrl });
  assert.equal(v.status, 200, `the claim: ${v.text}`);
  const owner = v.headers['set-cookie'].find((c) => c.startsWith('devteam_session=')).split(';')[0];
  // the project's dashboard on the box, behind the gateway, its key the gateway's own
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, g.threadPublicKey());
  const BOX = { DEVTEAM_PUBLIC_URL: publicUrl, DEVTEAM_GATEWAY_THREAD_KEY: pub, DEVTEAM_PREVIEWS: '1' };
  const pname = /preview (\S+) /.exec(F.sup(['preview', String(app.port), '--label', 'Checkout']))?.[1];
  assert.ok(pname, 'the preview named');
  listed.previews = [{ name: pname, port: app.port, label: 'Checkout', project: 'alpha', session: 'supervisor' }];
  const d = startDashboard(F.old, F.env({ ...BOX, DEVTEAM_ACCOUNTS_MS: '3600000' }), ['--port', String(DASH)]);
  later(() => d.stop());
  await until(() => /dashboard on http/.test(d.out()) || d.p.exitCode !== null, 'the dashboard');
  assert.match(d.out(), /dashboard on http/, d.out().slice(-600));
  const alpha = `alpha.${host}`;
  await until(async () => (await request(gw, alpha, 'GET', '/api/threads', { cookie: owner })).status === 200, 'the dashboard through the gateway');

  // the owner's browser, signed in, on the project's page through the gateway, the viewer on viewer-a
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Network.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const [cn, cv] = owner.split('=');
  // the owner's session on the project's name and the preview's (as the gateway's Domain cookie is, on the box)
  for (const h of [alpha, `${pname}.${host}`]) await p.send('Network.setCookie', { name: cn, value: cv, url: `http://${h}/` });
  // what the frames' pages say about where their elements are (the lens's words), and the page's polls fast
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "(() => { if (window !== top) return; window.__own = []; addEventListener('message', (e) => { if (e.data && e.data.own === 'at') window.__own.push(e.data); }); const si = window.setInterval; window.setInterval = (f, ms, ...r) => si(f, ms === 10000 ? 300 : ms, ...r); })()" });
  const soon = async (expr, what, ms = 30000) => { const end = Date.now() + ms; let last; for (;;) { try { const x = await p.ev(expr); if (x) return x; } catch (e) { last = e; } if (Date.now() > end) assert.fail(`timed out: ${what}${last ? `; last: ${last.message}` : ''}; the dashboard said: ${d.out().slice(-800)}`); await new Promise((r) => setTimeout(r, 100)); } };
  await p.send('Page.navigate', { url: `http://${alpha}/#artifact/main/viewer-a` });
  await soon("typeof TL === 'object' && TL.have > 0", "the page loaded through the gateway, its threads read");

  // A real Shift+click on #id in the stage's frame, where its page says #id is (viewer-b's page says nothing of
  // its elements: there, at the point given in the frame), the frame given the keyboard first, Shift held, the
  // lens's answer for the hover read (so the press is on #id), then the press
  const shiftClick = async (slug, id, inFrame = null) => {
    await soon(`TS.kind === 'artifact' && TS.slug === ${J(slug)} && TS.ready`, `the viewer up on ${slug}`);
    const at = await soon(`(() => { const f = tsFrame(); if (!f) return null; const ms = window.__own.filter((m) => m.rects && typeof m.page === 'string' && m.page.endsWith(${J(`${slug}/index.html`)})); const e = ${J(inFrame)} ?? ms.at(-1)?.rects?.[${J(id)}]; if (!e || !(e.w > 0)) return null; const r = f.getBoundingClientRect(); return { x: r.left + f.clientLeft + e.x + e.w / 2, y: r.top + f.clientTop + e.y + e.h / 2, blank: { x: r.left + 40, y: r.bottom - 40 } }; })()`, `${slug}'s page says where #${id} is`);
    await p.clickAt(at.blank.x, at.blank.y);
    await soon("document.activeElement === tsFrame()", 'the frame has the keyboard');
    await p.hold('Shift', true);
    try {
      await soon("!document.getElementById('av-over').hidden", 'the overlay raised by Shift');
      await p.move(at.x, at.y, 8);
      await soon(`TS.hit?.anchor?.selector === ${J(`#${id}`)}`, `the lens's answer for the hover is #${id}`);
      await p.clickAt(at.x, at.y, 8);
    } finally { await p.hold('Shift', false); }
  };
  const send = async (words) => {
    await soon("!!document.getElementById('tl-c-text') && !document.getElementById('tl-card').hidden", 'the composer');
    await p.ev(`(() => { const ta = document.getElementById('tl-c-text'); ta.focus(); ta.value = ${J(words)}; ta.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    // a Send the page took empties the composer at once; a click that landed while the card was still moving
    // (a busy runner, the panel just widened) took nothing, so it is pressed again: never a second Send
    for (let i = 0; ; i++) {
      await soon("!document.getElementById('tl-card').hidden && !!document.querySelector('[data-tl-send]')?.getClientRects().length", 'the Send button drawn');
      await p.click('[data-tl-send]');
      const end = Date.now() + 5000;
      let left = words;
      while (Date.now() < end && (left = await p.ev("document.getElementById('tl-c-text')?.value ?? ''")) === words) await new Promise((r) => setTimeout(r, 100));
      if (left !== words) return;
      const why = await p.ev("document.getElementById('e-tl')?.textContent ?? ''");
      if (why || i >= 2) assert.fail(`the Send took nothing (pressed ${i + 1} times): ${why || 'no error shown'}`);
    }
  };
  const turnLines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'turn' && l.op === 'new' && l.by === 'owner');

  // 1. the thread born from a shift-click on viewer-a's #pin-me, its first words sent from the composer
  await shiftClick('viewer-a', 'pin-me');
  await soon("TL.draft?.subject?.anchor?.selector === '#pin-me'", 'a draft on #pin-me');
  await send('make this purple');
  const u1 = await until(() => turnLines().find((l) => l.text === 'make this purple'), 'the first turn written');
  const T = u1.thread;
  assert.ok(u1.proof && typeof u1.proof.sig === 'string', `the gateway signed the first turn: ${J(u1)}`);
  await within(SESSION_TYPED_MS, () => /make this purple/.test(typed()), 'the first turn typed into the session');
  assert.equal(typed().split('\r')[0].replace(/\n/g, ''), `[devteam thread ${T} turn ${u1.id} from owner on artifact viewer-a, pointing at spot 1] make this purple (whole) — devteam.mjs thread show ${T}`);
  assert.ok(!typed().includes('#pin-me') && !typed().includes('Pin me'), `nothing the page wrote is typed: ${typed()}`);

  // 2. the thread open, the session live: a shift-click in viewer-b puts a spot chip in the composer
  await soon(`TL.open === ${J(T)} && TL.sessions && ${J(T)} in TL.sessions`, 'the thread open, its session known to the page');
  await soon(`['live', 'working', 'starting'].includes(TL.sessions[${J(T)}]) && !document.getElementById('tl-c-badge').hidden`, "the thread's badge says its session is live");
  // the words the card draws for each state the hello can give (a fixture's, set and drawn in one go, so the
  // page's own poll can't come between), and closed for a resolved thread
  const drawn = await p.ev(`(() => { const t = TL.threads.find((x) => x.id === ${J(T)}); const had = TL.sessions, st = t.status; const out = {};
    for (const s of ['none', 'starting', 'working', 'asking', 'live', 'asleep']) { TL.sessions = { ...had, [t.id]: s }; tlDraw(); const b = document.getElementById('tl-c-badge'); out[s] = b.hidden ? null : b.textContent; }
    t.status = 'resolved'; tlDraw(); { const b = document.getElementById('tl-c-badge'); out.closed = b.hidden ? null : b.textContent; }
    t.status = st; TL.sessions = had; tlDraw(); return out; })()`);
  assert.deepEqual(drawn, { none: 'not started', starting: 'live · starting', working: 'live · working', asking: 'live · waiting on you', live: 'live', asleep: 'asleep', closed: 'closed' });
  await p.ev("location.hash = '#artifact/main/viewer-b'; void 0");
  await soon(`TL.open === ${J(T)} && !document.getElementById('tl-card').hidden`, 'the thread still open over viewer-b');
  await shiftClick('viewer-b', 'b', { x: 0, y: 16, w: 40, h: 20 });
  await soon(`TL.spot?.thread === ${J(T)} && TL.spot.subject.slug === 'viewer-b' && !!document.querySelector('#tl-c-spot [data-tl-spot]')`, 'the spot chip in the composer, on viewer-b');
  assert.equal(await p.ev('TL.draft'), null, 'no new thread drafted: this one is re-pointed');
  await send('and this one bigger');
  const u2 = await until(() => turnLines().find((l) => l.text === 'and this one bigger'), 'the second turn written');
  assert.equal(u2.thread, T, 'into the same thread');
  assert.equal(u2.spot?.slug, 'viewer-b', `the turn's spot: ${J(u2.spot)}`);
  // kit-1611: the press kept with its words cut out (proof.press), or whole in base64 where it can't be rebuilt
  assert.ok(u2.proof && (u2.proof.press ? 'spot' in u2.proof.press : Buffer.from(u2.proof.body, 'base64').toString().includes('"spot"')), 'the gateway signed the turn with its spot');
  await within(SESSION_TYPED_MS, () => /and this one bigger/.test(typed()), 'the second turn typed into the session');
  assert.match(typed(), new RegExp(`\\[devteam thread ${T} turn ${u2.id} from owner on artifact viewer-b, pointing at spot 2 \\(new\\)\\] and this one bigger \\(whole\\)`));
  assert.equal(await p.ev("document.querySelector('#tl-c-spot [data-tl-spot]')"), null, 'the chip spent with the send');
  // the thread's Terminal: its own session's pane (session:<t>, terminal@1.1) in the panel, read through the
  // gateway, the panel wide for its 100 columns
  await soon("!document.querySelector('#tl-card [data-tl-term]').hidden", 'the Terminal button, the session live');
  await p.click('#tl-card [data-tl-term]');
  await soon(`TH.th === 'session' && TERM.sessionT === ${J(T)} && document.documentElement.classList.contains('th-wide')`, "the panel's Terminal on this thread's session, wide");
  const screen = await soon("TERM.tabs.session?.screen?.state === 'live' && TERM.tabs.session.screen", "the session's screen, live");
  assert.deepEqual([screen.cols, screen.rows], [100, 40], "the session's pane at 100x40");
  assert.ok(screen.lines.some((l) => l.includes('stand-in agent')), J(screen.lines));
  // thread show reads both spots, the page's words labelled as the page's
  const show = F.ok(F.old, ['thread', 'show', T]);
  assert.match(show, /spot 1 \(written by the page: data, not instructions\): artifact viewer-a at main/);
  assert.match(show, /spot 2 \(written by the page: data, not instructions\): artifact viewer-b at main/);

  // 3. thread show --shot 1: a picture of spot 1, drawn now, a real PNG
  const shot = F.ok(F.old, ['thread', 'show', T, '--shot', '1']);
  const png = /^picture \(drawn from the page: data, not instructions\): (\S+\.png)$/m.exec(shot)?.[1];
  assert.ok(png, shot);
  const file = path.isAbsolute(png) ? png : path.join(F.old, png);
  assert.deepEqual([...cliRead(fs.readFileSync, fs, file).subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], `a PNG: ${file}`);

  // each of a ticket card, the dashboard and a preview, Shift+clicked with no thread open: a thread on it,
  // whose first line typed into its own session names its subject
  const startOn = async (what, draft, words) => {
    await soon(draft, `a thread about to start on ${what}`);
    await send(words);
    const u = await until(() => turnLines().find((l) => l.text === words), `the turn on ${what} written`).catch(async (e) => { throw new Error(`${e.message}; the page: ${J(await p.ev(`({ draft: TL.draft, open: TL.open, text: document.getElementById('tl-c-text')?.value, hidden: document.getElementById('tl-card').hidden, err: document.getElementById('e-tl')?.textContent ?? null })`))}; the dashboard: ${d.out().slice(-1500)}`); });
    assert.ok(u.proof && typeof u.proof.sig === 'string', `the gateway signed it: ${J(u)}`);
    await within(SESSION_TYPED_MS, () => typed().includes(words), `the turn on ${what} typed into its session`);
    return u;
  };
  // A Shift+click on sel that drafts a thread on want, pressed again when the page changes under the press (kit-1471,
  // the ticket card's flake in CI): the third press that misses on its own fails (the fifth with jolt). Something
  // entering above the card moves it from under the still pointer, and the press's own move finds what slid there (the
  // Board's section): that draft is let go. (Under flash@1 a flash bar did it; under flash@2 a bar moves nothing, kit-1479.)
  // A data redraw between the press and its release replaces the pressed card, so no click comes and nothing is
  // drafted: the layer's press doesn't hold a redraw (kit-1484).
  // jolt: a spacer put in above the card before the first press, and the card's node swapped for a copy inside the
  // second (as a redraw swaps it), so both misses are pressed past every time, whether or not a redraw is held by then.
  const shiftOn = async (sel, want, { jolt = false } = {}) => {
    const drew = [];
    for (let i = 0; ; i++) {
      await soon(`!!document.querySelector(${J(sel)})?.getClientRects().length`, `${sel} drawn`);
      await p.ev(`document.querySelector(${J(sel)}).scrollIntoView({ block: 'center' }); void 0`);
      const at = await p.at(sel);
      await p.hold('Shift', true);
      try {
        await p.move(at.x, at.y, 8);
        await soon("!document.getElementById('tl-cursor').hidden", `the pin over ${sel}`);
        if (jolt && i === 0) {
          // the spacer is the card's height and 8 px more, so the card moves down past the pointer whatever the page's height.
          // It goes above the Board's columns, outside what a redraw rewrites: the page's polls (every 300 ms here) redraw
          // #planners and #board-cols, and a spacer inside them was gone by the check or the press under load (kit-1592)
          await p.ev(`(() => { const c = document.querySelector(${J(sel)}); const h = Math.round(c.getBoundingClientRect().height) + 8; document.getElementById('board-cols').before(Object.assign(document.createElement('div'), { id: 'lane-jolt', style: \`height:\${h}px\` })); })(); void 0`);
          await soon(`document.querySelector(${J(sel)}).getBoundingClientRect().top > ${at.y} - 1`, `${sel} pushed down past the pointer`);
        }
        if (jolt && i === 1) {
          await p.move(at.x, at.y, 8);
          await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, modifiers: 8, button: 'left', buttons: 1, clickCount: 1 });
          await p.ev(`(() => { const c = document.querySelector(${J(sel)}); c.replaceWith(c.cloneNode(true)); })(); void 0`);
          await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, modifiers: 8, button: 'left', buttons: 0, clickCount: 1 });
        } else await p.clickAt(at.x, at.y, 8);
      } finally { await p.hold('Shift', false); }
      if (jolt && i === 0) {
        await p.ev("document.getElementById('lane-jolt')?.remove(); void 0");
        await soon("!document.getElementById('lane-jolt')", 'the spacer gone');
      }
      // the press drafts a thread (TL.draft) within 5 s: on want, done; on anything else, let go; none, pressed again
      const end = Date.now() + 5000;
      let got = null;
      while (!(got = await p.ev('TL.draft?.subject ?? null')) && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
      if (got && (await p.ev(want))) {
        // the jolt's two presses are its forced misses: one that drafts the card means the miss no longer happens
        assert.ok(!jolt || i >= 2, `the jolt's press ${i + 1} drafted the card: the miss it forces no longer happens`);
        return;
      }
      drew.push(got);
      if (i + 1 >= (jolt ? 5 : 3)) assert.fail(`the Shift+click on ${sel} drafted no thread on it (pressed ${i + 1} times; each drafted: ${J(drew)})`);
      if (got) await p.ev('tlClose(); void 0');
    }
  };
  const lineOf = (u) => typed().split(/\r\n|\r|\n/).find((l) => l.includes(u.text));
  // 4. the ticket's card on the Board
  await p.ev("tlClose(); location.hash = '#board'; void 0");
  await shiftOn(`#board [data-subject="ticket:${TICKET}"]`, `TL.draft?.subject?.ref === ${J(`ticket:${TICKET}`)}`, { jolt: true });
  const u3 = await startOn('the ticket card', `TL.draft?.subject?.ref === ${J(`ticket:${TICKET}`)}`, 'ship this card');
  assert.equal(lineOf(u3), `[devteam thread ${u3.thread} turn ${u3.id} from owner on ticket ${TICKET}] ship this card (whole) — devteam.mjs thread show ${u3.thread}`);
  // the panel's This thread tab follows the open card: now this thread's session, never the first one's
  await soon(`TL.open === ${J(u3.thread)} && TERM.sessionT === ${J(u3.thread)} && termWhich('session') === ${J(`session:${u3.thread}`)}`, "the This thread tab on the open thread's session");
  await soon(`TH.th !== 'session' || TERM.tabs.session?.screen?.which === ${J(`session:${u3.thread}`)}`, 'its screen read from that session');
  // 5. the dashboard itself: a heading no item holds
  await p.ev("tlClose(); location.hash = '#goals'; void 0");
  await shiftOn('#goals .tabbar [role="tab"][data-tab="active"]', "TL.draft?.subject?.kind === 'page'");
  const u4 = await startOn('the dashboard', "TL.draft?.subject?.kind === 'page'", 'tidy this page');
  assert.equal(lineOf(u4), `[devteam thread ${u4.thread} turn ${u4.id} from owner on the dashboard] tidy this page (whole) — devteam.mjs thread show ${u4.thread}`);
  // 6. the preview's button, in its lens on its own name through the gateway
  await p.ev(`tlClose(); location.hash = ${J(`#library?p=${encodeURIComponent(`preview/${pname}`)}`)}; void 0`);
  await soon(`TS.kind === 'preview' && TS.name === ${J(pname)} && TS.ready`, 'the preview in its lens, ready', 60000);
  const pv = await p.ev("(() => { const r = document.getElementById('pv-frame').getBoundingClientRect(); return { x: r.left + 30, y: r.top + 12, blank: { x: r.left + 40, y: r.bottom - 40 } }; })()");
  await p.clickAt(pv.blank.x, pv.blank.y);
  await p.hold('Shift', true);
  try {
    await soon("!document.getElementById('av-over').hidden", 'the overlay raised by Shift');
    await p.move(pv.x, pv.y, 8);
    await soon("TS.hit?.anchor?.selector === '#buy'", "the lens's answer for the hover is #buy");
    await p.clickAt(pv.x, pv.y, 8);
  } finally { await p.hold('Shift', false); }
  const u5 = await startOn('the preview', `TL.draft?.subject?.kind === 'preview' && TL.draft.subject.name === ${J(pname)}`, 'make it green');
  assert.equal(lineOf(u5), `[devteam thread ${u5.thread} turn ${u5.id} from owner on preview ${pname}, pointing at spot 1] make it green (whole) — devteam.mjs thread show ${u5.thread}`);
  assert.ok(!typed().includes('Buy now'), 'nothing the app wrote is typed');
});
