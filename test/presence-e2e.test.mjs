// Two people on one box see each other, live (kit-640; the design's goals 1 to 5 end to end, presence@1, people@1).
// Nothing here is a fake of presence: a real gateway (cloud/gateway.mjs, in this process) in front of a real dashboard,
// which serves the hub, as on a box. Ann and Bo are people@1 members with sessions of their own, each in a Chrome of
// their own (two browsers: two cookie jars), on the project's own name (<project>.box.localhost). Five more members,
// with sessions too, are the "fake people" of A32: test clients (test/lib/presence-fake.mjs's openPresence) that open
// /presence through the same gateway, move at 15 a second and read /api/data through it.
//
// A30: each sees the other's face on Board and in the same ticket's peek within 2 s, and the other's cursor on the same
// card. A31: a pin Bo places on an artifact shows on Ann's open viewer within 2 s; Bo's turn shows in Ann's open thread
// within 2 s; a question Bo answers leaves Ann's Inbox within 10 s. Ann's pages there have their 2 s, 5 s and 10 s
// polls stubbed off, so only the live path (changed) can bring any of it. A32: five people moving at 15 a second for
// 10 s on Board, then on an open artifact, with Ann's own mouse moving and the log growing every 500 ms: no run of
// presence code (the shell's presence block, the viewer's artifact cursors and, in the artifact's own process, the
// lens's pointer and place) over 50 ms in a 1 ms CPU profile; the median animation-frame interval at most 20 ms; and
// dashboard-data started at most four times in the window. A33: the owner removes Bo; his socket closes and his face
// leaves Ann's page within 2 s, and his page stays off.
//
// Times: a "within" is read off the machine's clock in the pages themselves (Date.now(): the event's page and the
// seeing page are on one machine), from the moment named in each check to the first animation frame (or mutation) at
// which the seeing page shows it. A profile's run of presence code (consecutive samples with presence code on the
// stack) is as long as the CPU time its thread spent across the run's span (from the sample before it to the sample
// after it), read from the thread's own clock in a Chrome trace taken beside the profile: a loaded machine stops the
// renderer, and its sampler, for 50 ms and more, which is wall time no code of the page's spent. The trace knows the
// thread's clock at each traced event's start and end; the run's CPU time is taken from the last such point at or
// before the span to the first at or after it, so it can only be counted high, never low.
//
// Ports: the hub on this file's block's first port, the dashboard on the next (lib/kit.mjs: DEVTEAM_HUB_PORT and
// DEVTEAM_PORT_BASE); the gateway and its stand-ins on free ports.
// Run: node --test --test-concurrency=1 test/presence-e2e.test.mjs (Chrome and Node 22 or later; else it skips)
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, startDashboard, threadsFixture, until as listed, write } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence } from './lib/presence-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HUB = PORTS;
const P = PORTS + 1;
assert.equal(process.env.DEVTEAM_HUB_PORT, String(HUB));
process.env.DEVTEAM_HUB_RETRY_MS = '500';
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import('../cloud/gateway.mjs');
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skip = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await fn(); err = null; } catch (e) { v = false; err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}${err ? `; last: ${err.message}` : ''}`);
    await sleep(25);
  }
}
const J = JSON.stringify;
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const u = (b) => Buffer.from(b).toString('base64url');

// ---- the box: a project with two tickets, an artifact on main and a question; the gateway's people; the dashboard ----
const SLUG = 'e2e-mock';
const MOCK = {
  'artifact.json': J({ v: 1, title: 'E2E mock', summary: 'A page to pin notes on', by: 'supervisor', for: [] }),
  'index.html': '<!doctype html><html><head><title>E2E mock</title><style>body { margin: 0; height: 600px }</style></head><body><div id="box" style="position:absolute;left:100px;top:100px;width:300px;height:200px;background:#eef"></div></body></html>',
};
const ids = { ticket: 'ch-01-cards', ticket2: 'ch-02-more', q: null };
// each dashboard-data start, by the dashboard's children (NODE_OPTIONS --import, as test/lib/kit-1205-presence-changed.mjs)
const PROBE = `import fs from 'node:fs';
if (process.argv.slice(2).includes('dashboard-data') && process.env.ZQ_BUILDS) {
  fs.appendFileSync(process.env.ZQ_BUILDS, 'start ' + Date.now() + '\\n');
  process.on('exit', () => fs.appendFileSync(process.env.ZQ_BUILDS, 'end ' + Date.now() + '\\n'));
}
`;
let F = null, gw = null, dash = null, ttyd = null, label = null, cookies = null, builds = null;
const people = {};
before(async () => {
  if (!canDrive) return;
  F = threadsFixture('presence-e2e');
  for (const id of [ids.ticket, ids.ticket2]) F.sup(['ticket', 'add', id, '--json', J({ title: `the ${id} card`, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes'] })]);
  const adir = path.join(F.old, 'docs/devteam/project/artifacts', SLUG);
  for (const [rel, text] of Object.entries(MOCK)) write(path.join(adir, rel), text);
  F.g(['add', '-A', adir], F.old);
  F.g(['commit', '-qm', `artifact: ${SLUG}`], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  ids.q = F.sup(['ask', '--reasons', 'missing-info', '--question', 'Ship the live presence?', '--goal', F.goal, '--choices', '[{"label":"Yes"},{"label":"No"}]', '--stake', '1', '--urgency', '1']).split('\n')[0].match(/q-\S+/)[0];
  // people@1's state, claimed: the owner, and Ann, Bo and five more, each a Full member signed in
  const dir = path.join(F.base, 'gateway');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const pair = crypto.generateKeyPairSync('ed25519');
  const keys = { privateKey: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), publicKey: pair.publicKey.export({ type: 'spki', format: 'pem' }) };
  const pub = path.join(F.base, 'thread-key.pub');
  fs.writeFileSync(pub, keys.publicKey);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const row = (id, name, role = 'member') => ({ id, name, role, level: 'full', methods: role === 'owner' ? [] : [{ id: `m-${id}`, type: 'passkey', key: `${id}-key`, label: 'passkey 1', added_at: iso, last_used: null, data: {} }], pushSubs: [], added_at: iso, last_seen: null, notices: [], rev: 1 });
  Object.assign(people, { owner: row('p-owner', 'Olive Owner', 'owner'), ann: row('p-ann', 'Ann Lee'), bo: row('p-bo', 'Bo Park') });
  for (let i = 1; i <= 5; i++) people[`f${i}`] = row(`p-f${i}`, `Fay${i} Fake`);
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
  gw = { g, port, state: path.join(dir, 'state.json') };
  const probe = path.join(F.base, 'probe.mjs');
  builds = path.join(F.base, 'builds.txt');
  write(probe, PROBE);
  write(builds, '');
  const env = F.env({ DEVTEAM_PUBLIC_URL: `http://box.localhost:${port}`, DEVTEAM_GATEWAY_THREAD_KEY: pub, DEVTEAM_HELLO_MS: '1000', NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(probe).href}`].filter(Boolean).join(' '), ZQ_BUILDS: builds });
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'TMUX', 'TMUX_PANE']) delete env[k];
  dash = startDashboard(F.old, env, ['--port', String(P)]);
  await listed(async () => { try { const j = await (await fetch(`http://127.0.0.1:${HUB}/instances.json`, { headers: { 'sec-fetch-site': 'same-origin' } })).json(); label = j.instances.find((x) => x.port === P)?.name; return !!label; } catch { return false; } }, 'the hub, listing the dashboard');
}, { timeout: 180000 });
const chromes = [];
const clients = new Set();
after(async () => {
  for (const c of clients) c.destroy();
  for (const l of links) l.close();
  for (const c of chromes) await c.close();
  await dash?.stop();
  if (gw) { gw.g.server.closeAllConnections?.(); await new Promise((r) => gw.g.server.close(r)); }
  if (ttyd) { ttyd.closeAllConnections?.(); await new Promise((r) => ttyd.close(r)); }
  // F.done() would kill the fixture's tmux server: this file starts none, so its folders are removed instead
  if (F) { const tmuxDir = F.env({}).TMUX_TMPDIR; fs.rmSync(F.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); fs.rmSync(tmuxDir, { recursive: true, force: true }); }
});
const site = () => `http://${label}.box.localhost:${gw.port}`;

// ---- the people's browsers: one Chrome each, signed in on the box's names; pages with the test's watches ----
// In every page: each here it sends (its time and at), each WebSocket it closes (when), and __watch(key, expr), which
// keeps the time of the first animation frame or mutation at which expr is true.
const WATCH = `(() => {
  window.__heres = [];
  window.__closes = [];
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.t === 'here') window.__heres.push({ at: Date.now(), here: m.at }); } catch {} return send.call(this, d); };
  const Real = window.WebSocket;
  window.WebSocket = new Proxy(Real, { construct(T, a) { const ws = new T(...a); ws.addEventListener('close', () => window.__closes.push(Date.now())); return ws; } });
  window.__seen = {};
  window.__watch = (key, expr) => {
    const f = new Function('return (' + expr + ')');
    let mo = null;
    const look = () => { if (window.__seen[key]) return; let v = false; try { v = f(); } catch {} if (v) { window.__seen[key] = Date.now(); mo?.disconnect(); } };
    mo = new MutationObserver(look);
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const frame = () => { look(); if (!window.__seen[key]) requestAnimationFrame(frame); };
    frame();
  };
})();`;
// the page's 2 s, 5 s and 10 s polls (the thread card's, the viewer's, /api/data's) never started: only changed brings news
const NOPOLL = `(() => { const si = window.setInterval; window.setInterval = function (f, ms, ...a) { if (typeof f === 'function' && [2000, 5000, 10000].includes(ms)) return 0; return si.call(this, f, ms, ...a); }; })();`;
// once the test sets window.__holdData, a read of /api/data never answers: what the page then shows came another way
const HOLD = `(() => { const f = window.fetch; window.fetch = function (u, ...a) { if (window.__holdData && String(u?.url ?? u).split('?')[0].endsWith('/api/data')) return new Promise(() => {}); return f.call(this, u, ...a); }; })();`;
const browsers = {};
async function browser(who) {
  if (browsers[who]) return browsers[who];
  const chrome = await openChrome();
  chromes.push(chrome);
  const X = { chrome, pages: new Set(), who };
  // the session cookie on the box's name and every name under it
  const p0 = await chrome.newPage();
  await p0.send('Network.enable');
  await p0.send('Network.setCookie', { name: 'devteam_session', value: cookies[who], domain: '.box.localhost', path: '/', httpOnly: true });
  p0.close();
  browsers[who] = X;
  return X;
}
async function page(who, url, { polls = true, hold = false, cover = false, width = 1440, height = 900 } = {}) {
  const X = await browser(who);
  const p = await X.chrome.newPage();
  X.pages.add(p);
  p.shut = async () => { X.pages.delete(p); try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {} p.close(); };
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
  if (!polls) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: NOPOLL });
  if (hold) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: HOLD });
  if (cover) { await p.send('Profiler.enable'); await p.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false }); }
  await p.send('Page.navigate', { url });
  return p;
}
// every page of every browser left open by a check, closed before the next starts
async function shutAll() { for (const X of Object.values(browsers)) for (const p of [...X.pages]) await p.shut(); }
const live = (p, what) => until(() => p.ev("typeof presence === 'object' && presence.live()"), `${what}: the page on its socket`, 60000);
const watch = (p, key, expr) => p.ev(`window.__watch(${J(key)}, ${J(expr)})`);
const seen = (p, key, what, ms = 15000) => until(() => p.ev(`window.__seen[${J(key)}] ?? null`), what, ms);
// a POST as the page's own code sends one (the shell's press: /api/<action>, JSON), through the gateway; when it answered
const post = (p, route, body) => p.ev(`fetch(${J(route)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${J(J(body))} }).then(async (r) => ({ status: r.status, body: (await r.text()).slice(0, 300), at: Date.now() }))`);
const within = (ms, from, to, what) => assert.ok(to - from <= ms, `${what}: ${to - from} ms (at most ${ms})`);

const FACE = (id) => `!!document.querySelector('[data-presence-faces] .pres-face[data-face="${id}"]')`;
const PEEK_FACE = (id) => `!!document.querySelector('.drawer-head .pres-sm [data-face="${id}"]')`;
const CARD = (id) => `section[data-page="board"] [data-presence="ticket:${id}"]`;
const BOARD = (p) => until(() => p.ev(`!!document.querySelector(${J(CARD(ids.ticket))})`), 'the Board drawn, its card marked', 60000);
// the cursor named `name` in the page's layer, its tip within 1.5 px of the fraction x, y across `sel`
const CURSOR_AT = (name, sel, x, y) => `(() => { const c = [...document.querySelectorAll('.pres-layer [data-cursor]')].find((e) => e.textContent.trim() === ${J(name)}); const a = document.querySelector(${J(sel)}); if (!c || !a) return false; const m = new DOMMatrix(c.style.transform), r = a.getBoundingClientRect(); return Math.abs(m.e - (r.left + ${x} * r.width)) <= 1.5 && Math.abs(m.f - (r.top + ${y} * r.height)) <= 1.5; })()`;
const centre = (p, sel) => p.ev(`(() => { const e = document.querySelector(${J(sel)}); e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);

// ---- A30 ----

test('presence A30: through a real gateway, dashboard and hub, two people each see the other\'s face on Board and on the same ticket\'s peek within 2 s, and the other\'s cursor on the same card', { skip, timeout: 240000 }, async () => {
  const a = await page('ann', `${site()}/#board`);
  await live(a, 'Ann');
  assert.equal(await a.ev('presence.you()?.id'), 'p-ann', "Ann's page is Ann's, as the gateway says");
  await BOARD(a);
  await watch(a, 'bo', FACE('p-bo'));
  const b = await page('bo', `${site()}/#board`);
  await live(b, 'Bo');
  assert.equal(await b.ev('presence.you()?.id'), 'p-bo', "Bo's page is Bo's");
  await watch(b, 'ann', FACE('p-ann'));
  const arrived = await until(() => b.ev('window.__heres[0]?.at ?? null'), "Bo's first here");
  within(2000, arrived, await seen(a, 'bo', "Ann sees Bo's face on Board"), "Board: Bo's face on Ann's page after Bo's here");
  within(2000, arrived, await seen(b, 'ann', "Bo sees Ann's face on Board"), "Board: Ann's face on Bo's page after Bo's here");

  // the same ticket's peek: Bo opens it, then Ann; each sees the other in the peek's header
  const PEEK = `#board?p=ticket/${ids.ticket}`;
  await b.ev(`void (location.hash = ${J(PEEK)})`);
  await until(() => b.ev(`window.__heres.some((h) => h.here.peek === 'ticket/${ids.ticket}')`), "Bo's here in the peek");
  await watch(a, 'boPeek', PEEK_FACE('p-bo'));
  await watch(b, 'annPeek', PEEK_FACE('p-ann'));
  await a.ev(`void (location.hash = ${J(PEEK)})`);
  const opened = await until(() => a.ev(`window.__heres.find((h) => h.here.peek === 'ticket/${ids.ticket}')?.at ?? null`), "Ann's here in the peek");
  within(2000, opened, await seen(a, 'boPeek', "Ann sees Bo in the peek's header"), "peek: Bo's face in Ann's peek header after Ann's here");
  within(2000, opened, await seen(b, 'annPeek', "Bo sees Ann in the peek's header"), "peek: Ann's face in Bo's peek header after Ann's here");

  // each one's mouse on the same card: the other's cursor on that card, at the same fraction across it
  for (const p of [a, b]) await p.ev("void (location.hash = '#board')");
  for (const p of [a, b]) await until(() => p.ev("!document.body.classList.contains('peek-open')"), 'the peek closed');
  // the card drawn on both Boards: only Ann's was waited for, and Bo's data can come after his face and his peek (kit-2399)
  for (const p of [a, b]) await BOARD(p);
  const sel = CARD(ids.ticket);
  for (const [from, to, name, x] of [[a, b, 'Ann', 0.25], [b, a, 'Bo', 0.75]]) {
    const r = await centre(from, sel);
    await centre(to, sel);
    await watch(to, `cursor${name}`, CURSOR_AT(name, sel, x, 0.5));
    const moved = await from.ev('Date.now()');
    await from.move(r.x + r.w * x, r.y + r.h * 0.5);
    within(2000, moved, await seen(to, `cursor${name}`, `${name}'s cursor on the card on the other's page`), `${name}'s cursor on the same card`);
  }
  await shutAll();
});

// ---- A31 ----

test("presence A31: Bo's pin shows on Ann's open viewer within 2 s, his turn in her open thread within 2 s, and the question he answers leaves her Inbox within 10 s, her polls stubbed off", { skip, timeout: 240000 }, async () => {
  const b = await page('bo', `${site()}/#overview`);
  await live(b, 'Bo');

  // the pin: Ann's viewer open on the artifact, no pin on it yet
  const v = await page('ann', `${site()}/view/artifact/${SLUG}`, { polls: false });
  await until(() => v.ev("typeof TS === 'object' && TS.ready && TS.kind === 'artifact' && typeof TL === 'object' && TL.have > 0"), 'the viewer open, its lens ready, the threads read', 60000);
  await live(v, "Ann's viewer");
  assert.equal(await v.ev("document.querySelectorAll('#av-pins [data-tl-pin]').length"), 0, 'no pin yet');
  await watch(v, 'pin', "document.querySelectorAll('#av-pins [data-tl-pin]').length > 0");
  const pinned = await post(b, '/api/thread-new', { title: 'A note from Bo', subject: { kind: 'artifact', slug: SLUG, at: 'main', path: 'index.html', point: { x: 200, y: 150 } }, text: 'a pin from Bo' });
  assert.equal(pinned.status, 200, pinned.body);
  const T1 = /t-\d{8}-\d{9}-[a-z0-9-]+/.exec(pinned.body)?.[0];
  within(2000, pinned.at, await seen(v, 'pin', "Bo's pin on Ann's stage"), "Bo's pin on Ann's viewer after his POST answered");
  assert.equal(await v.ev("document.querySelector('#av-pins [data-tl-pin]').getAttribute('data-tl-pin')"), T1, "the pin is Bo's thread");

  // the turn: Ann's card open on a thread; once it is drawn, her /api/data reads held, so the turn can come only by the
  // card's own read on changed (presChanged's load() would bring it too, a build later)
  const T = F.owner(['thread', 'new', '--title', 'Talk', '--', 'shall we?']).split('\n')[0].trim();
  const c = await page('ann', `${site()}/#talk/${T}`, { polls: false, hold: true });
  const TURN = (words) => `[...document.querySelectorAll('#tl-c-turns .tl-turn')].some((x) => x.textContent.includes(${J(words)}))`;
  await until(() => c.ev(TURN('shall we?')), 'the card open on the thread', 60000);
  await live(c, "Ann's card");
  // no /api/data read in flight (one begun before the hold could still bring the turn): the hold set in the same turn
  await until(() => c.ev('loading === null ? (window.__holdData = true) : false'), "Ann's card with no /api/data read in flight");
  await watch(c, 'turn', TURN('a turn from Bo'));
  const said = await post(b, '/api/thread-say', { id: T, text: 'a turn from Bo' });
  assert.equal(said.status, 200, said.body);
  within(2000, said.at, await seen(c, 'turn', "Bo's turn in Ann's card"), "Bo's turn in Ann's open thread after his POST answered");

  // the Inbox: the question's card in Ann's panel, then gone once Bo answers
  const i = await page('ann', `${site()}/#board?th=inbox`, { polls: false });
  const QCARD = `!!document.querySelector('#th-inbox [data-qcard="${ids.q}"]')`;
  await until(() => i.ev(QCARD), "the question's card in Ann's Inbox", 60000);
  await live(i, "Ann's Inbox");
  await watch(i, 'gone', `!${QCARD}`);
  const answered = await post(b, '/api/answer', { id: ids.q, answer: 'Yes' });
  assert.equal(answered.status, 200, answered.body);
  within(10000, answered.at, await seen(i, 'gone', "the question gone from Ann's Inbox", 20000), "the answered question out of Ann's Inbox after Bo's POST answered");
  await shutAll();
});

// ---- A32 ----

// What counts as presence code in a profile: in a dashboard page, a function that lies in one of the parts below; in the
// artifact's frame, a function the lens defines in its pointer and place sections. Each part is a declaration of the
// kit's page, and is found in the scripts the page runs, whether they are the page's own or the app's minified chunks
// (no comments, other names, a small function put inside its caller): it is the innermost function that holds all its
// marks, text a minifier keeps (properties and strings). At the source, where the names are still there, the function
// found must be the one declared by the part's name. What else the kit's presence has adds nothing of its own:
// presenceHash, presenceAt, presenceWords, presenceGo, presenceFaces and liveOwn are called only by these parts;
// presVisibility calls the client, liveFlashSoon sets liveFlash's timer, and presStart and PRESENCE_TABS run once, at load.
const PARTS = {
  presence: [/\bonPeople\(/, /\bonDraw\(/, /hub-base/],
  presenceSmallFaces: [/data-presence-sm/, /goals-pane/, /\bMutationObserver\(/],
  presHere: [/\.setAt\(/, /\btree:/, /\bpeek: ?null/],
  presChanged: [/\.dataTimer\b/, /\.dataAt\b/, /\bPromise\.resolve\(/, /\bsetTimeout\(/],
  presenceArtCursors: [/av-cursors/, /\bmouseleave\b/, /\bplaced\b/],
  liveStart: [/\.upto\b/, /\.flatMap\(/, /\.onDrop\(/],
  liveSettle: [/\.upto\b/, /\.fresh\b/, /\.created_at\b/],
  liveIs: [/\.arrived\.get\(/],
  liveFlash: [/0 0 0 4px var\(--blue\)/, /\.flashed\b/],
  liveExpire: [/\.liveAge\b/, /\.arrived\b/, /\bclearTimeout\(/],
};
const NAMED = fs.existsSync(path.join(repo, 'docs/devteam/dashboard/index.html'));
// scripts: [{ id, text, fns: [[start, end]] }]; each part's { name, id, start, end }
function presenceParts(scripts) {
  return Object.entries(PARTS).map(([name, marks]) => {
    const all = scripts.filter((s) => marks.every((m) => m.test(s.text))).flatMap((s) => s.fns
      .filter(([x, y]) => { const own = s.text.slice(x, y); return marks.every((m) => m.test(own)); }).map(([start, end]) => ({ name, id: s.id, start, end, text: s.text })));
    const held = all.filter((f) => !all.some((g) => g !== f && g.id === f.id && g.start >= f.start && g.end <= f.end));
    assert.equal(held.length, 1, `${name} found once in the page's scripts, not ${held.length} times`);
    const [{ text, ...f }] = held;
    const line = text.slice(text.lastIndexOf('\n', f.start) + 1).split('\n', 1)[0];
    if (NAMED) assert.match(line, new RegExp(`^(?:const|function) ${name}\\b`), `${name} is what its marks find`);
    return f;
  });
}
// whether a profile's frame on p (a page opened with cover) is presence code. The page's functions are V8's own list,
// kept from its load and no longer once read, so nothing is counted while the page is measured
async function presenceOn(p) {
  const { result } = await p.send('Profiler.takePreciseCoverage');
  await p.send('Profiler.stopPreciseCoverage');
  await p.send('Debugger.enable');
  const scripts = [];
  for (const s of result) {
    if (!s.url.startsWith(`${site()}/`)) continue;
    const { scriptSource: text } = await p.send('Debugger.getScriptSource', { scriptId: s.scriptId });
    const fns = new Map(s.functions.map(({ ranges: [r] }) => [`${r.startOffset}-${r.endOffset}`, [r.startOffset, r.endOffset]]));
    // a script's own top level is no function
    fns.delete(`0-${text.length}`);
    scripts.push({ id: s.scriptId, url: s.url, text, fns: [...fns.values()] });
  }
  await p.send('Debugger.disable');
  const parts = presenceParts(scripts);
  assert.throws(() => presenceParts(scripts.map((s) => ({ ...s, fns: s.fns.filter(([x, y]) => !parts.some((f) => f.name === 'presence' && f.id === s.id && x <= f.start && y >= f.end)) }))), /^AssertionError.*: presence found once in the page's scripts, not 0 times/, 'a page without the presence client is no pass');
  // a frame's line and column: the document's for a script written in it (its url is the document's own), else the
  // script's. One the fetched document does not hold has no place in it, and would count other functions: it fails
  const doc = await p.ev("location.href.split('#')[0]");
  const html = await p.ev('fetch(location.pathname).then((r) => r.text())');
  const own = scripts.filter((s) => s.url === doc);
  assert.ok(own.length, `the page's scripts written in its document, at ${doc}`);
  for (const s of own) assert.ok(html.includes(s.text), `a script of the document's own is in the document as fetched: ${J(s.text.slice(0, 80))}`);
  const spans = parts.map((f) => {
    const script = scripts.find((s) => s.id === f.id), { text } = script;
    const [whole, at] = own.includes(script) ? [html, html.indexOf(text)] : [text, 0];
    const pos = (n) => { const before = whole.slice(0, at + n); return [before.split('\n').length - 1, before.length - before.lastIndexOf('\n') - 1]; };
    return { id: f.id, from: pos(f.start), to: pos(f.end) };
  });
  const le = ([l, c], [m, d]) => l < m || (l === m && c <= d);
  return (cf) => spans.some((r) => r.id === cf.scriptId && le(r.from, [cf.lineNumber, cf.columnNumber]) && le([cf.lineNumber, cf.columnNumber], r.to));
}
const LENS_FNS = (() => {
  const src = cliRead(fs.readFileSync, fs, path.join(repo, 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const lens = src.slice(src.indexOf('const ARTIFACT_LENS = String.raw`'));
  const from = lens.indexOf('// --- where the pointer is'), to = lens.indexOf("// --- the viewer's questions");
  assert.ok(from > 0 && to > from, "the lens's pointer and place sections");
  const names = new Set([...lens.slice(from, to).matchAll(/(?:const|let|function)\s+([A-Za-z_$][\w$]*)\s*=?\s*(?:\(|async|function)/g)].map((m) => m[1]));
  for (const n of ['pointerOf', 'flushPointer', 'sayPointer', 'shownRect', 'placedNow', 'placeFrame']) assert.ok(names.has(n), `the lens defines ${n}`);
  return names;
})();
// The runs of presence code in a profile: consecutive samples whose stack holds a presence frame, each with its span
// on the trace's clock (µs: the time of the sample before the first to the time of the sample after the last), and
// its longest gap between two samples.
function presenceRuns(profile, isPres) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const memo = new Map();
  const pres = (id) => { if (!memo.has(id)) { let v = false; for (let x = id; x != null && !v; x = parent.get(x)) v = isPres(byId.get(x).callFrame); memo.set(id, v); } return memo.get(id); };
  const runs = [];
  let run = null, t = profile.startTime, prev = profile.startTime;
  const n = profile.samples.length;
  for (let s = 0; s < n; s++) {
    prev = t;
    t += profile.timeDeltas[s];
    const next = s + 1 < n ? profile.timeDeltas[s + 1] : 1000;
    // V8's own work (a collection, the engine's bookkeeping) inside a run is the run's: it carries the run on
    if (run && VM.has(byId.get(profile.samples[s]).callFrame.functionName)) { run.from = Math.min(run.from, t); run.to = Math.max(run.to, t, t + next); run.gap = Math.max(run.gap, Math.abs(next) / 1000); continue; }
    if (!pres(profile.samples[s])) { run = null; continue; }
    // a profile's samples can come a little out of order (a negative time delta): a span is the least and the most of
    // every time it touches
    if (!run) runs.push(run = { first: t, from: Math.min(prev, t), to: Math.max(prev, t), gap: Math.abs(t - prev) / 1000, fns: new Set() });
    run.from = Math.min(run.from, t, t + next);
    run.to = Math.max(run.to, t, t + next);
    run.gap = Math.max(run.gap, Math.abs(next) / 1000);
    run.fns.add(byId.get(profile.samples[s]).callFrame.functionName || '(anonymous)');
  }
  return { runs, samples: n, presence: [...memo].filter(([, v]) => v).length };
}
const VM = new Set(['(garbage collector)', '(program)']);
// A thread's clock as the trace knows it: at each complete event's start and end on the thread, its wall time (µs) and
// its thread time (tts), in wall order. The thread time a span [from, to] holds is at most the thread clock's advance
// from the last point at or before `from` to the first at or after `to` (the clock only moves forward), and at most the
// span's own length; null when no point bounds it on one side (the run is then not measured, and the check fails).
function threadClock(events) {
  const pts = [], spans = [];
  for (const e of events) if (e.ph === 'X' && typeof e.tts === 'number' && typeof e.tdur === 'number' && typeof e.dur === 'number') { pts.push([e.ts, e.tts], [e.ts + e.dur, e.tts + e.tdur]); spans.push([e.ts, e.ts + e.dur]); }
  pts.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  // the two clocks are one: a sample of running code at wall time w lies inside one of the thread's traced events
  // (within 2 ms); spans by start, with the latest end so far
  spans.sort((x, y) => x[0] - y[0]);
  const reach = [];
  for (const [i, [, b]] of spans.entries()) reach.push(Math.max(b, i ? reach[i - 1] : -Infinity));
  const covered = (w) => { let lo = 0, hi = spans.length - 1, at = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (spans[m][0] <= w + 2000) { at = m; lo = m + 1; } else hi = m - 1; } return at >= 0 && reach[at] >= w - 2000; };
  const before = (w) => { let lo = 0, hi = pts.length - 1, at = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= w) { at = m; lo = m + 1; } else hi = m - 1; } return at; };
  const cpu = (from, to) => {
    const a = before(from);
    let b = before(to);
    if (b >= 0 && pts[b][0] < to) b += 1;
    while (b >= 0 && b < pts.length && pts[b][0] < to) b += 1;
    if (a < 0 || b < 0 || b >= pts.length) return null;
    // the most thread time anywhere in [pts[a], pts[b]]: the largest thread time of any point up to b, less the smallest from a on
    let hiT = -Infinity, loT = Infinity;
    for (let i = a; i <= b; i++) { hiT = Math.max(hiT, pts[i][1]); loT = Math.min(loT, pts[i][1]); }
    return Math.min(to - from, Math.max(0, hiT - loT));
  };
  return { cpu, covered, points: pts.length };
}
// A profile judged with the trace: the thread is the one whose JavaScript calls (FunctionCall) match `mine`; each run's
// length is the most CPU time that thread can have spent across the run's span; every run must be measured; the
// longest kept, with its wall time and gap for the diagnostics.
function longestRun(profile, isPres, events, mine) {
  const { runs, samples, presence } = presenceRuns(profile, isPres);
  const calls = events.filter((e) => e.name === 'FunctionCall' && mine(e.args?.data ?? {}));
  const threads = new Map();
  for (const e of calls) threads.set(`${e.pid}:${e.tid}`, (threads.get(`${e.pid}:${e.tid}`) ?? 0) + 1);
  const key = [...threads].sort((x, y) => y[1] - x[1])[0]?.[0];
  assert.ok(key, `the trace has the profiled thread's calls (${calls.length} of ${events.length} events)`);
  const clock = threadClock(events.filter((e) => `${e.pid}:${e.tid}` === key));
  let longest = { ms: 0, wall: 0, gap: 0, fns: [] }, unmeasured = 0, outside = 0;
  for (const r of runs) {
    if (!clock.covered(r.first)) outside++;
    const us = clock.cpu(r.from, r.to);
    if (us === null) { unmeasured++; continue; }
    if (us / 1000 > longest.ms) longest = { ms: Math.round(us) / 1000, wall: Math.round(r.to - r.from) / 1000, gap: r.gap, fns: [...r.fns] };
  }
  return { ...longest, runs: runs.length, unmeasured, outside, points: clock.points, samples, presence };
}
// The browser's own DevTools socket (its port in the profile folder's DevToolsActivePort): calls, and its events
async function browserLink(X) {
  if (X.link) return X.link;
  const port = cliRead(fs.readFileSync, fs, path.join(path.dirname(X.chrome.tmp), 'DevToolsActivePort'), 'utf8').split('\n')[0].trim();
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('the browser socket')); });
  let n = 0;
  const calls = new Map(), on = new Map();
  ws.onmessage = (m) => {
    const o = JSON.parse(m.data);
    if (o.method) { for (const fn of on.get(o.method) ?? []) fn(o.params); return; }
    const c = calls.get(o.id); if (!c) return; calls.delete(o.id); if (o.error) c.no(new Error(`${c.method}: ${o.error.message}`)); else c.ok(o.result);
  };
  const call = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; calls.set(id, { ok, no, method }); ws.send(J({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  X.link = { call, on: (method, fn) => on.set(method, [...(on.get(method) ?? []), fn]), off: (method) => on.delete(method), close: () => ws.close() };
  links.push(X.link);
  return X.link;
}
const links = [];
// A trace of every process of the browser: its top-level tasks (with their thread time) and its JavaScript calls
async function traceStart(X) {
  const L = await browserLink(X);
  const events = [];
  L.on('Tracing.dataCollected', (p) => { for (const e of p.value) events.push(e); });
  const done = new Promise((ok) => L.on('Tracing.tracingComplete', ok));
  await L.call('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { recordMode: 'recordContinuously', includedCategories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline'], excludedCategories: ['*'] } });
  return async () => { await L.call('Tracing.end'); await done; L.off('Tracing.dataCollected'); L.off('Tracing.tracingComplete'); return events; };
}
// A session on the artifact's frame, which runs in a process of its own (an iframe target), attached flat to it
async function frameSession(X, origin) {
  const { call } = await browserLink(X);
  const { targetInfos } = await call('Target.getTargets');
  const frames = targetInfos.filter((t) => t.type === 'iframe' && t.url.startsWith(origin));
  assert.equal(frames.length, 1, `one frame of the artifact, out of process: ${J(targetInfos.map((t) => `${t.type} ${t.url}`))}`);
  const { sessionId } = await call('Target.attachToTarget', { targetId: frames[0].targetId, flatten: true });
  return { send: (method, params) => call(method, params, sessionId), close: () => {} };
}
// The five, through the gateway, each signed in as its own person, here on `at`
async function one(i, at) {
  {
    const c = await openPresence(`http://127.0.0.1:${gw.port}`, { host: `${label}.box.localhost:${gw.port}`, origin: site(), headers: { cookie: `devteam_session=${cookies[`f${i}`]}` }, keep: false });
    clients.add(c);
    assert.equal(c.status, 101, `person ${i} on the socket (${c.status})`);
    assert.equal(c.you?.id, `p-f${i}`, `person ${i} is who the gateway says`);
    c.say = (where) => { c.at = where; c.send({ t: 'here', at: where, visible: true }); };
    c.say(at);
    return c;
  }
}
async function five(at) {
  const cs = [];
  for (let i = 1; i <= 5; i++) cs.push(await one(i, at));
  return cs;
}
// a GET of /api/data through the gateway, as person `who`'s page sends one
const dataAs = (who) => new Promise((resolve) => {
  const host = `${label}.box.localhost:${gw.port}`;
  const r = http.request({ host: '127.0.0.1', port: gw.port, path: '/api/data', headers: { host, cookie: `devteam_session=${cookies[who]}`, 'sec-fetch-site': 'same-origin' } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
  r.on('error', () => resolve(0));
  r.end();
});
// a line in the live log, as a busy fleet writes them: the dashboard's watch sees the log grow
let grown = 0;
function grow() {
  const at = new Date(Date.now() + grown++);
  const stamp = `${at.toISOString().slice(0, 10).replaceAll('-', '')}-${at.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  fs.appendFileSync(path.join(F.logDir, `zq9-e2e-${at.toISOString().slice(0, 7)}.jsonl`), `${J({ v: 1, id: `h-${stamp}-zq9-e2e`, type: 'phase', op: 'new', at: at.toISOString(), by: 'zq9-e2e', to: 'done' })}\n`);
}
const starts = () => cliRead(fs.readFileSync, fs, builds, 'utf8').split('\n').filter((l) => l.startsWith('start ')).map((l) => Number(l.slice(6)));
const ends = () => cliRead(fs.readFileSync, fs, builds, 'utf8').split('\n').filter((l) => l.startsWith('end ')).map((l) => Number(l.slice(4)));
// Ten seconds of five people moving at 15 a second on `anchor(i)`, Ann's mouse moving over `box` at 15 a second, the
// log growing every 500 ms and each of the five reading /api/data every second, with a 1 ms CPU profile of each
// session in `profiled` and the page's animation frames. What it measured: each profile's longest presence run, the
// median frame interval, and the dashboard-data starts in the window.
async function tenSeconds(p, cs, anchor, box, profiled) {
  // one loop of animation frames per window (a window's own number: an earlier window's loop stops at its next frame)
  await p.ev("(() => { const me = window.__win = (window.__win || 0) + 1; window.__frames = []; const f = (t) => { if (window.__win !== me) return; window.__frames.push(t); requestAnimationFrame(f); }; requestAnimationFrame(f); })()");
  const traced = await traceStart(browsers.ann);
  for (const { s } of profiled) { await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: 1000 }); await s.send('Profiler.start'); }
  const from = Date.now();
  // paced by the time gone, not by a timer's ticks (a loaded machine slips those): by each tick each person has sent
  // floor(elapsed × 15) moves; Ann's mouse moves at most once a tick, at the same pace
  let tick = 0, mouse = 0, moving = true, away = -1;
  const sent = cs.map(() => 0);
  const pacer = setInterval(() => {
    if (!moving) return;
    const due = Math.min(150, Math.floor(((Date.now() - from) * 15) / 1000));
    cs.forEach((c, i) => { if (i === away) return; for (; sent[i] < due; sent[i]++) { tick++; c.send({ t: 'move', a: { k: anchor(i), x: ((tick * 7 + i * 13) % 97) / 97, y: ((tick * 3 + i * 29) % 89) / 89 } }); } });
    if (mouse < due) { mouse++; p.move(box.x + box.w * (0.1 + (0.8 * ((mouse * 11) % 50)) / 50), box.y + box.h * (0.2 + (0.6 * ((mouse * 7) % 30)) / 30)).catch(() => {}); }
  }, 10);
  const growing = setInterval(grow, 500);
  const reading = setInterval(() => { for (let i = 1; i <= 5; i++) setTimeout(() => dataAs(`f${i}`), i * 150); }, 1000);
  // people change under the load too: at 2, 4.5 and 7 s person 5 leaves (its socket closed) and comes back (a new
  // one, here again), so the measured page takes about six people messages inside the window; its moves wait, then
  // catch up. A fault here is kept for the judge's last check, so a slow page shows its own measure first
  const churn = (async () => {
    const rounds = [];
    try {
      for (const start of [2000, 4500, 7000]) {
        await until(() => Date.now() - from >= start, `${start} ms into the window`, 20000);
        const at = cs[4].at;
        away = 4;
        cs[4].close();
        const left = Date.now();
        await until(() => p.ev("!presence.people().some((x) => x.id === 'p-f5')"), 'person 5 gone from the page', 2000);
        cs[4] = await one(5, at);
        await until(() => p.ev("presence.people().some((x) => x.id === 'p-f5')"), 'person 5 back on the page', 2000);
        away = -1;
        rounds.push({ gone: Date.now() - left, at: Date.now() - from });
      }
    } catch (e) {
      away = -1;
      return { rounds, error: e.message };
    }
    return { rounds };
  })();
  await until(() => Date.now() - from >= 10000, 'ten seconds', 20000);
  const churned = await churn;
  moving = false;
  clearInterval(pacer);
  clearInterval(growing);
  clearInterval(reading);
  const to = Date.now();
  const out = { profiles: [] };
  const profiles = [];
  for (const { s } of profiled) profiles.push((await s.send('Profiler.stop')).profile);
  const events = await traced();
  profiled.forEach(({ isPres, what, mine }, i) => out.profiles.push({ what, ...longestRun(profiles[i], isPres, events, mine) }));
  out.events = events.length;
  const frames = await p.ev('(window.__win += 1, window.__frames)');
  const gaps = frames.slice(1).map((x, i) => x - frames[i]).sort((x, y) => x - y);
  out.median = gaps[gaps.length >> 1];
  out.frames = frames.length;
  out.sent = sent;
  out.churned = churned;
  out.mouse = mouse;
  out.starts = starts().filter((x) => x >= from && x <= to).length;
  out.took = starts().map((x, i) => (ends()[i] ?? NaN) - x).slice(-6);
  return out;
}
// the load first (the rate, the builds), then the frames, then the runs: a fault in one shows as its own
function judge(where, m) {
  for (const [i, n] of m.sent.entries()) assert.ok(n >= 143, `${where}: person ${i + 1} sent ${n} moves in the 10 s (at least 143 of 150: 15 a second)`);
  assert.ok(m.starts <= 4, `${where}: dashboard-data started ${m.starts} times in the 10 s (at most 4)`);
  assert.ok(m.median <= 20, `${where}: the median animation-frame interval is ${m.median} ms (at most 20) over ${m.frames} frames`);
  for (const r of m.profiles) {
    assert.ok(r.presence > 0, `${where}: presence code ran in ${r.what}'s profile`);
    assert.ok(r.outside === 0, `${where}: every presence run in ${r.what} starts inside one of its thread's traced events, the profile and the trace on one clock (${r.outside} of ${r.runs} not)`);
    assert.ok(r.unmeasured === 0, `${where}: every presence run in ${r.what} lies between two points of its thread's traced clock (${r.unmeasured} of ${r.runs} not)`);
    assert.ok(r.ms <= 50, `${where}: the longest run of presence code in ${r.what} is ${r.ms} ms of CPU time (at most 50; ${r.wall} ms of wall time, its longest gap ${r.gap} ms): ${J(r.fns)}`);
  }
  // the people path ran under the load: person 5 left and came back three times, inside the window
  assert.ok(!m.churned.error && m.churned.rounds.length === 3 && m.churned.rounds[2].at <= 10000, `${where}: person 5 left and came back three times inside the 10 s (${JSON.stringify(m.churned)})`);
}

test("presence A32, its look-up: any script of the document's own that the fetched document does not hold fails it", { skip, timeout: 120000 }, async () => {
  const a = await page('ann', `${site()}/#board`, { cover: true });
  await live(a, 'Ann');
  const texts = await a.ev('[...document.scripts].filter((s) => !s.src && s.textContent.trim()).map((s) => s.textContent)');
  assert.ok(texts.length, 'the page has scripts of its own');
  // V8 gives a page's functions once: each look-up here is handed the same list
  let list = null, cuts = 0;
  const less = (text) => ({
    send: async (m, x) => (m === 'Profiler.takePreciseCoverage' ? (list ??= await a.send(m, x)) : a.send(m, x)),
    ev: async (x) => { const v = await a.ev(x); if (!text || !v.includes(text)) return v; cuts++; return v.replace(text, () => ''); },
  });
  await presenceOn(less(null));
  for (const text of texts) await assert.rejects(presenceOn(less(text)), /a script of the document's own is in the document as fetched/, `without ${J(text.slice(0, 80))}`);
  assert.equal(cuts, texts.length, 'each script taken out of the document once');
  await shutAll();
});

test('presence A32: five people moving at 15 a second for 10 s, on Board and in an open artifact: no presence run over 50 ms in a 1 ms profile, a median frame interval of at most 20 ms, dashboard-data at most four times', { skip, timeout: 240000 }, async (t) => {
  // Bo's page on Board too: a page that reads /api/data on changed, as any page does
  const b = await page('bo', `${site()}/#board`);
  await live(b, 'Bo');
  const a = await page('ann', `${site()}/#board`, { cover: true });
  await live(a, 'Ann');
  await BOARD(a);
  // a call of the page's own scripts, wherever they were served from
  const mine = (d) => (d.url ?? '').startsWith(`${site()}/`);
  const onBoard = await presenceOn(a);
  const cs = await five(await a.ev('presence.spot()'));
  await until(() => a.ev("['p-f1', 'p-f2', 'p-f3', 'p-f4', 'p-f5'].every((id) => presence.people().some((x) => x.id === id))"), "the five on Ann's page");
  const card = await centre(a, CARD(ids.ticket));
  const m1 = await tenSeconds(a, cs, (i) => `ticket:${i % 2 ? ids.ticket : ids.ticket2}`, card, [{ s: a, isPres: onBoard, mine, what: 'the Board page' }]);
  t.diagnostic(`Board: ${J(m1)}`);
  judge('Board', m1);
  assert.ok(await a.ev("document.querySelectorAll('.pres-layer [data-cursor]').length") >= 5, 'the five drawn as cursors on the Board');

  // the artifact, open in the viewer: the five on its spot, their anchor the artifact's #box
  await a.shut();
  const vurl = `${site()}/view/artifact/${SLUG}`;
  const v = await page('ann', vurl, { cover: true });
  await until(() => v.ev("typeof TS === 'object' && TS.ready && TS.kind === 'artifact'"), 'the viewer open, its lens ready', 60000);
  await live(v, "Ann's viewer");
  const onViewer = await presenceOn(v);
  const vat = await v.ev('presence.spot()');
  assert.equal(vat.art, `${SLUG}@main`, "the viewer's spot names the artifact");
  for (const c of cs) c.say(vat);
  const lens = await frameSession(browsers.ann, await v.ev("new URL(document.getElementById('av-frame').src).origin"));
  t.after(() => lens.close());
  const f = await v.ev("(() => { const r = document.getElementById('av-frame').getBoundingClientRect(); return { x: r.left, y: r.top }; })()");
  const m2 = await tenSeconds(v, cs, () => '#box', { x: f.x + 100, y: f.y + 100, w: 300, h: 200 }, [
    { s: v, isPres: onViewer, mine, what: 'the viewer page' },
    { s: lens, isPres: (cf) => LENS_FNS.has(cf.functionName), mine: (d) => LENS_FNS.has(d.functionName), what: "the artifact's frame (the lens)" },
  ]);
  t.diagnostic(`artifact: ${J(m2)}`);
  judge('artifact', m2);
  assert.ok(await v.ev("document.querySelectorAll('#av-stage [data-cursor]').length") >= 5, 'the five drawn as cursors on the stage');
  for (const c of cs) { c.destroy(); clients.delete(c); }
  await shutAll();
});

// ---- A33 ----

test("presence A33: the owner removes Bo; his socket closes and his face leaves Ann's page within 2 s, and his page stays off", { skip, timeout: 120000 }, async () => {
  const a = await page('ann', `${site()}/#board`);
  const b = await page('bo', `${site()}/#board`);
  await live(a, 'Ann');
  await live(b, 'Bo');
  await until(() => a.ev(FACE('p-bo')), "Bo's face on Ann's page");
  await watch(a, 'left', `!${FACE('p-bo')}`);
  const closesBefore = await b.ev('window.__closes.length');
  const rev = JSON.parse(cliRead(fs.readFileSync, fs, gw.state, 'utf8')).people.find((x) => x.id === 'p-bo').rev;
  const removed = await new Promise((resolve, reject) => {
    const body = Buffer.from(J({ id: 'p-bo', rev }));
    const host = `box.localhost:${gw.port}`;
    const q = http.request({ host: '127.0.0.1', port: gw.port, method: 'POST', path: '/auth/people/remove', headers: { host, origin: `http://${host}`, cookie: `devteam_session=${cookies.owner}`, 'content-type': 'application/json', 'content-length': body.length } }, (res) => { let x = ''; res.on('data', (d) => { x += d; }); res.on('end', () => resolve({ status: res.statusCode, body: x, at: Date.now() })); });
    q.on('error', reject);
    q.end(body);
  });
  assert.equal(removed.status, 200, removed.body);
  const closed = await until(() => b.ev(`window.__closes[${closesBefore}] ?? null`), "Bo's socket closed");
  within(2000, removed.at, closed, "Bo's socket closed after the removal answered");
  within(2000, removed.at, await seen(a, 'left', "Bo's face gone from Ann's page"), "Bo's face gone from Ann's page after the removal answered");
  // the page tries again after 1 s, then less often: 4 s after the close it has tried at least once
  await until(() => Date.now() - closed >= 4000, 'four seconds after the close', 10000);
  assert.equal(await b.ev('presence.live()'), false, "Bo's page stays off the socket: his session is gone");

  await shutAll();
});
