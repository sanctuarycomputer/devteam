// A turn (u) and an Inbox card (i) open in place from their address (kit-270; dashboard-shell@5 §6: u and i).
// The rest of this header is the shared fixture's, as in its sibling file.
// Headless Chrome against a real dashboard on a project of its own: the peek fixture (a ticket and
// its message, a goal's design, markdown files) with the Inbox fixture on it (open and answered questions,
// lessons, threads), a thread of five long turns (S) and one of three (G, on a goal's card), and kit-267's hub
// fake (test/fixtures/hub-frame-fake.html) on the hub's port for the framed cases. Each check is its own test in
// a fresh tab, closed at its end, so one red never hides another. A turn is marked by data-marked on its
// .tl-turn (each turn carries data-u, its id); a card in the Inbox tab by data-marked on the card. The tabs share
// one Chrome profile, so a check whose head names no Threads key may get the panel a former tab left open
// (shell.md §8); each head here names what it needs. Two checks write to the project: the reply check posts a
// turn into S (after every check that counts S's turns) and the redraw check adds one to G (the last check).
// The hub fake listens first, on a port the OS picks, and is the hub every command and the dashboard are told
// of (kit-1253): a dashboard serves its own hub on DEVTEAM_HUB_PORT once it listens, so a fake started after it
// could lose the port to it and wait for ever. Each setup step is bounded and fails naming itself.
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { PORTS, dashboardOnFreePort, inboxFixture, peekFixture, write } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const W = {};
// long words, so a turn is taller than the turns' box and the panel must scroll to show the third (a turn is at most 2,000 bytes)
const long = (n) => `Turn ${n}. ${'The checkout keeps the card form on one page while the admin adds a card. '.repeat(24)}`;
// what every tab runs first: window.open recorded and stubbed, and a mark that a reload or a navigation loses
const INIT = `(() => { window.__opened = []; window.open = (...a) => { window.__opened.push(a); return null; }; window.__doc = Math.random(); window.__err = []; addEventListener('error', (e) => window.__err.push(String(e.message))); })()`;
// in view: on screen, and inside every box that clips it (the panel's body, the turns' box)
const SEEN = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el || !el.getClientRects().length) return false; const r = el.getBoundingClientRect(); let top = Math.max(r.top, 0), bot = Math.min(r.bottom, innerHeight); for (let x = el.parentElement; x; x = x.parentElement) { if (!/(auto|scroll|hidden)/.test(getComputedStyle(x).overflowY)) continue; const q = x.getBoundingClientRect(); top = Math.max(top, q.top); bot = Math.min(bot, q.bottom); } return bot - top >= Math.min(24, r.height); })()`;
// scrolls the box that holds sel until sel is out of it (to the end away from it)
const SCROLL_AWAY = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); for (let x = el.parentElement; x; x = x.parentElement) { if (!/(auto|scroll)/.test(getComputedStyle(x).overflowY) || x.scrollHeight <= x.clientHeight) continue; const mid = el.getBoundingClientRect().top - x.getBoundingClientRect().top + x.scrollTop; x.scrollTop = mid < x.scrollHeight / 2 ? x.scrollHeight : 0; x.dispatchEvent(new Event('scroll')); return true; } return false; })()`;
const MARKED_TURNS = `[...document.querySelectorAll('.tl-turn[data-marked]')].map((e) => e.dataset.u ?? '?')`;
const MARKED_CARDS = `[...document.querySelectorAll('#th-inbox [data-marked]')].map((e) => e.id || '?')`;
const ON_INBOX = `TH.th === 'inbox' && !document.getElementById('th-inbox').hidden`;
const cid = (id) => `${id.startsWith('k-') ? 'k' : 'q'}-${id}`;
const card = (id) => `#th-inbox #questions > [id="${cid(id)}"]`;
const SHOWN = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && !el.hidden && el.getClientRects().length > 0; })()`;
const turn = (u) => `.tl-turn[data-u="${u}"]`;
// the n-th turn drawn (1-based), by position: a selector that holds on a dashboard whose turns carry no id
const nth = (n) => `#tl-c-turns .tl-turn:nth-child(${n})`;
const OPEN_ON = (t) => `TL.open === ${JSON.stringify(t)} && !document.getElementById('tl-card').hidden && document.querySelectorAll('#tl-c-turns .tl-turn').length > 0`;
const enc = encodeURIComponent;
const SKIPPED = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// a step that can't hang: past ms it fails, naming itself (a hang here once printed nothing but 'TAP version 13')
const step = (what, ms, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: no end in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };
const CMD_MS = 60000;
// whether any process is left in group g (EPERM: one is, another user's)
const groupAlive = (g) => { try { process.kill(-g, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

before(async () => {
  if (!canDrive) return;
  W.base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-thread-links-'));
  // the hub fake, before anything is told the hub's port (the dashboard lets only itself and the hub frame it). A
  // dashboard serves its own hub on DEVTEAM_HUB_PORT as soon as it listens; a fake started after it on that port
  // lost the race now and then and waited for a listen that never called back (kit-1253). This port is the OS's pick
  // and held before any command or the dashboard learns it, so no block port is needed (test/lib/ports.mjs).
  const fake = cliRead(fs.readFileSync, fs, new URL('./fixtures/hub-frame-fake.html', import.meta.url));
  W.hub = http.createServer((req, res) => { if (req.url.startsWith('/hub-frame-fake.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fake); } else { res.writeHead(404); res.end(); } });
  W.hubPort = await step('the hub fake listens', 10000, new Promise((ok, no) => { W.hub.once('error', (e) => no(new Error(`the hub fake could not listen: ${e.message}`))); W.hub.listen(0, '127.0.0.1', () => ok(W.hub.address().port)); }));
  W.hubBase = `http://127.0.0.1:${W.hubPort}/hub-frame-fake.html#proj/`;
  const { root, ids } = peekFixture(W.base, 'links');
  const env = { ...process.env, HOME: W.base, DEVTEAM_HUB_PORT: String(W.hubPort), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(W.base, 'claude'), CODEX_HOME: path.join(W.base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const fx = inboxFixture(root, env);
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `devteam ${args.map((a) => (a.length > 60 ? `${a.slice(0, 57)}...` : a)).join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
    return r.stdout.trim();
  };
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
  };
  W.dt = dt;
  // S: five turns, the owner's first; G: three, on the goal's card
  dt(['thread', 'reply', fx.S, '--', long(2)]);
  dt(['thread', 'say', fx.S, '--', long(3)], null);
  dt(['thread', 'reply', fx.S, '--', long(4)]);
  dt(['thread', 'say', fx.S, '--', long(5)], null);
  dt(['thread', 'reply', fx.G, '--', long(6)]);
  dt(['thread', 'say', fx.G, '--', long(7)], null);
  const turnsOf = (t) => JSON.parse(dt(['thread', 'show', t, '--json'])).turns.map((u) => u.id);
  W.S = fx.S; W.G = fx.G; W.Q = fx.Q; W.uS = turnsOf(fx.S); W.uG = turnsOf(fx.G); W.uQ = turnsOf(fx.Q);
  assert.equal(W.uS.length, 5, 'S has five turns');
  // A: an owner turn, then the supervisor's turn asking a question the owner has answered since (final-1 F2): the chat
  // draws that turn folded, as the You picked card
  W.A = dt(['thread', 'new', '--', 'About the receipt wording'], null).match(/t-\S+/)[0];
  W.qA = dt(['thread', 'ask', W.A, '--question', 'Say receipt or invoice?', '--choices', '[{"label":"Receipt"},{"label":"Invoice"}]', '--stake', '1', '--urgency', '1']).match(/q-\S+/)[0];
  dt(['answer', W.qA, 'Receipt'], null);
  W.uAsk = JSON.parse(dt(['thread', 'show', W.A, '--json'])).turns.find((u) => u.question === W.qA)?.id;
  assert.ok(W.uAsk, 'A has the turn that asks');
  W.q1 = fx.q.q1; W.q2 = fx.q.q2; W.q6 = fx.q.q6; W.L2 = fx.L2; W.answered = fx.answered; W.goal = ids.goal; W.ticket = ids.ticket;
  const { dash, port } = await dashboardOnFreePort(root, env);
  W.dash = dash;
  W.origin = `http://127.0.0.1:${port}`;
  // the links, once the dashboard's address is known: in an owner turn, a message, a goal's TL;DR, a document
  W.own = `${W.origin}/#board?th=open&t=${W.S}&u=${W.uS[2]}`;
  W.ownHead = `#board?th=open&t=${W.S}&u=${W.uS[2]}`;
  W.hubLink = `${W.hubBase}overview?th=open&t=${W.S}`;
  W.hubHead = `#overview?th=open&t=${W.S}`;
  W.other = 'https://example.com/elsewhere#board';
  W.otherPath = `${W.origin}/elsewhere#board`;
  W.L = dt(['thread', 'new', '--', `Pasted: ${W.own} and ${W.hubLink} but not ${W.other} nor ${W.otherPath}`], null).match(/t-\S+/)[0];
  const logDir = path.join(root, 'docs/devteam/run/log');
  const d = new Date();
  W.mid = `m-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${W.ticket}`;
  fs.appendFileSync(path.join(logDir, `${W.ticket}.jsonl`), `${JSON.stringify({ op: 'new', type: 'message', to: 'supervisor', kind: 'info', text: `see ${W.own}`, id: W.mid, at: d.toISOString(), by: W.ticket })}\n`);
  W.md = `[open the thread](${W.own}) and [the goals](#goals) and [elsewhere](${W.other}) and [in the hub](${W.hubLink})`;
  write(path.join(root, 'docs/devteam/project/designs/launch-checkout.md'), `# Launch checkout\n\n## TL;DR\n\n${W.md}\n`);
  write(path.join(root, 'docs/links.md'), `# Links\n\n${W.md}\n`);
  git('add', '-A');
  git('commit', '-qm', 'the links');
  W.chrome = await openChrome();
  // a cold tab's history length, for "by replaceState": a tab opened on a head no rewrite touches
  const p0 = await visit('#overview');
  W.len0 = await p0.ev('history.length');
  await shut(p0);
});
after(async () => {
  if (!canDrive) return;
  await W.chrome?.close();
  await new Promise((r) => (W.hub ? W.hub.close(r) : r()));
  // stop() waits for the dashboard to exit and its whole process group to be gone. In the tree every kit process
  // keeps a compile cache under HOME (~/.cache/devteam/compile) and writes its entry as it exits normally, as the
  // dashboard does on stop()'s SIGTERM: removing HOME before that raced it, and the rmdir failed ENOTEMPTY
  await W.dash?.stop();
  if (W.dash) assert.equal(groupAlive(W.dash.p.pid), false, "the dashboard's process group is gone before its HOME is removed");
  if (W.base) fs.rmSync(W.base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

// A fresh tab on the dashboard at head (or the hub fake framing it, its first hub-base held with hold), at
// 1440x900, once its data and threads are in. shut() closes the tab itself, so no tab polls past its check.
async function visit(head, { framed = false, hold = false } = {}) {
  const p = await step('a new tab', 30000, W.chrome.newPage());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  const dashUrl = `${W.origin}/${head}`;
  await p.send('Page.navigate', { url: framed ? `http://127.0.0.1:${W.hubPort}/hub-frame-fake.html?key=proj${hold ? '&hold=1' : ''}&src=${enc(dashUrl)}` : dashUrl });
  const ev = framed ? (x) => p.evIn(W.origin, x) : p.ev;
  p.soon = soonIn({ ...p, ev }, 30000, () => W.dash.out());
  await p.soon('typeof DATA !== "undefined" && !!DATA && typeof TL !== "undefined" && TL.have > 0', 'the dashboard loaded');
  p.in = ev;
  return p;
}
async function shut(p) { try { await p.send('Page.close'); } catch {} try { await p.close(); } catch {} }
// a check in a fresh tab, closed after it whatever it ends with
const check = (name, fn) => test(name, { skip: SKIPPED }, async () => { const open = []; const v = async (...a) => { const p = await visit(...a); open.push(p); return p; }; try { await fn(v); } finally { for (const p of open) await shut(p); } });
const FRAMES2 = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
const hashIs = (p, h, what) => p.soon(`location.hash === ${JSON.stringify(h)}`, `${what}: the head is ${h}`);


// --- u: a turn ---
check('C1 u: a cold #board?th=open&t=<t>&u=<third turn> opens the panel on that thread with the third turn marked and in view', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}&u=${W.uS[2]}`);
  await p.soon(`TH.th === 'open' && ${OPEN_ON(W.S)} && document.body.classList.contains('threads-open')`, 'the panel is open on the thread');
  await p.soon(`!!document.querySelector(${JSON.stringify(`${turn(W.uS[2])}[data-marked]`)})`, 'the third turn is marked');
  await p.soon(SEEN(turn(W.uS[2])), 'the third turn is in view');
});

check('C1s the third turn of the thread opened without u is out of view in the panel: what C1\'s in-view half tells apart', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}`);
  await p.soon(`${OPEN_ON(W.S)} && document.querySelectorAll('#tl-c-turns .tl-turn').length >= 5`, 'the thread is open');
  await p.soon(SEEN(nth(1)), 'the panel shows the thread\'s turns');
  assert.equal(await p.ev(SEEN(nth(3))), false, 'the third turn is out of view');
});

check('C2 u: no other turn is marked', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}&u=${W.uS[2]}`);
  await p.soon(`${MARKED_TURNS}.length > 0 && document.querySelectorAll('#tl-c-turns .tl-turn').length >= 5`, 'a turn is marked');
  assert.deepEqual(await p.ev(MARKED_TURNS), [W.uS[2]], 'only the third turn is marked');
});

check('C3 talk/<t> (no u) opens the thread\'s card beside its subject, unmarked', async (visit) => {
  const p = await visit(`#talk/${W.G}`);
  await p.soon(`${OPEN_ON(W.G)} && !document.getElementById('tl-card').classList.contains('in-panel')`, 'the thread\'s card is open beside its subject');
  assert.deepEqual(await p.ev(MARKED_TURNS), [], 'no turn is marked');
});

check('C4 u: a cold talk/<t>?u=<u> opens the thread\'s card beside its subject with that turn marked and in view', async (visit) => {
  const p = await visit(`#talk/${W.G}?u=${W.uG[1]}`);
  await p.soon(`${OPEN_ON(W.G)} && !document.getElementById('tl-card').classList.contains('in-panel')`, 'the thread\'s card is open beside its subject');
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uG[1])}`, 'that turn is marked');
  await p.soon(SEEN(turn(W.uG[1])), 'that turn is in view');
  await shut(p);
  // a u that is no id (Review Focus 3): matches nothing, throws nothing
  const q = await visit(`#talk/${W.G}?u=%22%5D`);
  await q.soon(`${OPEN_ON(W.G)} && !document.getElementById('tl-card').classList.contains('in-panel')`, 'with u="], the thread\'s card is open');
  await q.ev(FRAMES2);
  assert.deepEqual(await q.ev(MARKED_TURNS), [], 'with u="], no turn is marked');
  assert.deepEqual(await q.ev('window.__err'), [], 'with u="], nothing throws');
});

check('C5 u: a u that names no turn in the thread opens the thread unmarked', async (visit) => {
  for (const [head, t] of [[`#talk/${W.G}?u=${W.uS[2]}`, W.G], [`#board?th=open&t=${W.S}&u=${W.uG[1]}`, W.S]]) {
    const p = await visit(head);
    await p.soon(OPEN_ON(t), `${head}: the thread is open`);
    // two frames more, so a mark drawn late would show
    await p.ev('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    assert.deepEqual(await p.ev(MARKED_TURNS), [], `${head}: no turn is marked`);
  }
});

check('C16 u: scrolling the marked turn out of view drops u by replaceState', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}&u=${W.uS[2]}`);
  await p.soon(`${OPEN_ON(W.S)} && document.querySelectorAll('#tl-c-turns .tl-turn').length >= 5`, 'the thread is open');
  // the third turn brought into view, as u does, then scrolled away: on a dashboard that marks it, its mark is seen first
  await p.ev(`document.querySelector(${JSON.stringify(nth(3))}).scrollIntoView({ block: 'center' }), true`);
  await p.soon(SEEN(nth(3)), 'the third turn is in view');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
  assert.ok(await p.ev(SCROLL_AWAY(nth(3))), 'the turns scroll');
  await hashIs(p, `#board?th=open&t=${W.S}`, 'u dropped');
  assert.equal(await p.ev('history.length'), W.len0, 'by replaceState');
  assert.deepEqual(await p.ev(MARKED_TURNS), [], 'the mark is gone');
});

check('C34 u: a page head with u but no t drops u by replaceState', async (visit) => {
  const p = await visit(`#board?th=open&u=${W.uS[2]}`);
  await hashIs(p, '#board?th=open', 'u dropped');
  assert.equal(await p.ev('history.length'), W.len0, 'by replaceState');
});

check('C38 u: a u naming a turn whose question is answered since marks that turn\'s folded card, in view (final-1 F2)', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.A}&u=${W.uAsk}`);
  await p.soon(`${OPEN_ON(W.A)} && !!document.querySelector('#tl-c-turns .tl-turn.qa')`, 'the thread is open with the answered card');
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uAsk)}`, 'the answered card is marked');
  assert.equal(await p.ev(`document.querySelector(${JSON.stringify(turn(W.uAsk))}).classList.contains('qa')`), true, 'the marked turn is the folded card');
  await p.soon(SEEN(turn(W.uAsk)), 'and in view');
});
check('C39 u: a second talk/<t>?u=<another turn> on the open card marks that turn without leaving the card (final-1 F3)', async (visit) => {
  const p = await visit(`#talk/${W.G}?u=${W.uG[0]}`);
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uG[0])}`, 'the first turn is marked');
  // kit-1773: the app calls its own tlLeave, not window's: a leave closes the card, TL.open set to null
  await p.ev('(() => { window.__leaves = 0; let at = TL.open; Object.defineProperty(TL, "open", { configurable: true, enumerable: true, get: () => at, set: (v) => { if (v === null && at !== null) window.__leaves++; at = v; } }); return true; })()');
  await p.ev(`(location.hash = ${JSON.stringify(`#talk/${W.G}?u=${W.uG[1]}`)}, true)`);
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uG[1])}`, 'the other turn is marked');
  assert.equal(await p.ev('window.__leaves'), 0, 'the card was not left');
  assert.equal(await p.ev(OPEN_ON(W.G)), true, 'the card is open');
});
check('C40 u: a redraw does not scroll the marked turn again while it is still in view (final-1 F4)', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}&u=${W.uS[2]}`);
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uS[2])} && ${SEEN(turn(W.uS[2]))}`, 'the third turn is marked and in view');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
  // the owner scrolls a little: the turn stays in view
  const top = await p.ev(`(() => { let x = document.querySelector(${JSON.stringify(turn(W.uS[2]))}).parentElement; while (x && !(x.scrollHeight > x.clientHeight && /(auto|scroll)/.test(getComputedStyle(x).overflowY))) x = x.parentElement; window.__box = x; x.scrollTop += 60; return x.scrollTop; })()`);
  await p.ev(FRAMES2);
  assert.equal(await p.ev(SEEN(turn(W.uS[2]))), true, 'the turn is still in view');
  await p.ev('(TL.sig = null, tlCard(), true)');
  await p.ev(FRAMES2);
  await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
  assert.equal(await p.ev(`document.querySelector(${JSON.stringify(turn(W.uS[2]))}).hasAttribute('data-marked')`), true, 'the redrawn turn is marked');
  assert.ok(Math.abs((await p.ev('window.__box.scrollTop')) - top) <= 1, 'the box keeps the owner\'s scroll');
  assert.equal(await p.ev('location.hash'), `#board?th=open&t=${W.S}&u=${W.uS[2]}`, 'u stays');
});
check('C35 u: under a talk/ head, scrolling the marked turn away drops u to #talk/<t>, and a redraw does not mark it again', async (visit) => {
  const p = await visit(`#talk/${W.G}?u=${W.uG[1]}`);
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uG[1])} && ${SEEN(turn(W.uG[1]))}`, 'that turn is marked and in view');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 300))');
  assert.ok(await p.ev(SCROLL_AWAY(turn(W.uG[1]))), 'the turns scroll');
  await hashIs(p, `#talk/${W.G}`, 'u dropped');
  await p.ev('(TL.sig = null, tlCard(), true)');
  assert.deepEqual(await p.ev(MARKED_TURNS), [], 'no mark after the drop and a redraw');
});

check('C36 u: on a thread already open, a head that adds u marks that turn and scrolls to it', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}`);
  await p.soon(`${OPEN_ON(W.S)} && document.querySelectorAll('#tl-c-turns .tl-turn').length >= 5`, 'the thread is open');
  await p.soon(SEEN(nth(1)), 'the panel shows the thread\'s first turns');
  await p.ev(`(location.hash = ${JSON.stringify(`#board?th=open&t=${W.S}&u=${W.uS[2]}`)}, true)`);
  await p.soon(`!!document.querySelector(${JSON.stringify(`${turn(W.uS[2])}[data-marked]`)})`, 'the third turn is marked');
  await p.soon(SEEN(turn(W.uS[2])), 'the third turn is in view');
});

check('C37s talk/<a question\'s thread> opens that question\'s view (kit-715): what C37 builds on', async (visit) => {
  const p = await visit(`#talk/${W.Q}`);
  await p.soon(`!!TH.i && FEED.open === 'q-' + TH.i && TL.open === ${JSON.stringify(W.Q)}`, 'the question\'s view is open on its chat');
});

check('C37 u: talk/<a question\'s thread>?u=<its turn> opens the question\'s view with u kept and that turn marked and in view', async (visit) => {
  const p = await visit(`#talk/${W.Q}?u=${W.uQ[0]}`);
  await p.soon(`!!TH.i && FEED.open === 'q-' + TH.i && TL.open === ${JSON.stringify(W.Q)}`, 'the question\'s view is open on its chat');
  await p.soon(`new URLSearchParams(location.hash.split('?')[1] || '').get('u') === ${JSON.stringify(W.uQ[0])}`, 'the head keeps u');
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uQ[0])}`, 'that turn is marked');
  await p.soon(SEEN(turn(W.uQ[0])), 'that turn is in view');
});

// --- i: an Inbox card (dashboard-shell@5: opening a card shows it alone, its view for an open question, kit-713/715) ---
check('C6 i: a cold #overview?th=inbox&i=<open q> opens that question\'s view, its card marked and in view, and keeps its head', async (visit) => {
  const p = await visit(`#overview?th=inbox&i=${W.q6}`);
  await p.soon(`${ON_INBOX} && FEED.open === ${JSON.stringify(cid(W.q6))}`, 'the question\'s view is open');
  await p.soon(`${MARKED_CARDS}.join() === ${JSON.stringify(cid(W.q6))}`, 'that card is marked');
  await p.soon(SEEN(card(W.q6)), 'that card is in view');
  assert.equal(await p.ev('location.hash'), `#overview?th=inbox&i=${W.q6}`, 'its head stays');
  await shut(p);
  // an i that is no id (Review Focus 3): marks nothing, throws nothing
  const q = await visit('#overview?th=inbox&i=%22%5D');
  await q.soon(ON_INBOX, 'with i="], the Inbox shows');
  await q.ev(FRAMES2);
  assert.deepEqual(await q.ev(MARKED_CARDS), [], 'with i="], no card is marked');
  assert.deepEqual(await q.ev('window.__err'), [], 'with i="], nothing throws');
});

check('C7 i: a reload of #overview?th=inbox&i=<q> keeps that card marked and in view', async (visit) => {
  const p = await visit(`#overview?th=inbox&i=${W.q6}`);
  await p.soon(`FEED.open === ${JSON.stringify(cid(W.q6))}`, 'the question\'s view is open');
  await p.send('Page.reload');
  await p.soon('typeof DATA !== "undefined" && !!DATA && TL.have > 0 && document.readyState === "complete"', 'reloaded');
  await hashIs(p, `#overview?th=inbox&i=${W.q6}`, 'after the reload');
  await p.soon(`${MARKED_CARDS}.join() === ${JSON.stringify(cid(W.q6))}`, 'after the reload that card is marked');
  await p.soon(SEEN(card(W.q6)), 'after the reload that card is in view');
});

check('C8 i: a cold #goals?th=inbox&i=<lesson> opens that lesson\'s card, marked and in view, and keeps its head', async (visit) => {
  const p = await visit(`#goals?th=inbox&i=${W.L2}`);
  await p.soon(`${ON_INBOX} && !!document.querySelector(${JSON.stringify(card(W.L2))})`, 'the Inbox tab shows, the lesson card drawn');
  await p.soon(SHOWN(card(W.L2)), 'the lesson card is open');
  await p.soon(`${MARKED_CARDS}.join() === ${JSON.stringify(cid(W.L2))}`, 'the lesson card is marked');
  await p.soon(SEEN(card(W.L2)), 'the lesson card is in view');
  assert.equal(await p.ev('location.hash'), `#goals?th=inbox&i=${W.L2}`, 'its head stays');
  // Back in the pane (kit-270 plan T3 step 4): the card closes and its i goes
  await p.ev("document.querySelector('#th-pane [data-tl-back]').click(), true");
  await hashIs(p, '#goals?th=inbox', 'Back on the lesson drops i');
  await p.soon(`FEED.open === null && !${SHOWN(card(W.L2))}`, 'Back on the lesson closes it');
});

check('C29 i: a redraw of the Inbox (a forced data draw) keeps i and the card marked', async (visit) => {
  const p = await visit(`#overview?th=inbox&i=${W.q6}`);
  await p.soon(`FEED.open === ${JSON.stringify(cid(W.q6))}`, 'the question\'s view is open');
  await p.ev(`(window.__was = document.querySelector(${JSON.stringify(card(W.q6))}), true)`);
  // the draw every poll makes, forced: #questions drawn again from scratch, then the panel
  await p.ev('(drawOrHold(DATA, true), true)');
  await p.soon(`document.querySelector(${JSON.stringify(card(W.q6))}) !== window.__was`, 'the card was drawn again');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 500))');
  assert.equal(await p.ev('location.hash'), `#overview?th=inbox&i=${W.q6}`, 'i stays after the redraw');
  assert.deepEqual(await p.ev(MARKED_CARDS), [cid(W.q6)], 'the redrawn card is marked');
});

check('C12 i: switching the panel\'s tab to Terminal drops i, from the new head and by replaceState from the entry left', async (visit) => {
  const p = await visit(`#goals?th=inbox&i=${W.q6}`);
  await p.soon(`FEED.open === ${JSON.stringify(cid(W.q6))}`, 'the question\'s view is open');
  await p.ev(`document.querySelector('#th-tabs [role="tab"][data-tab="terminal"]').click(), true`);
  await p.soon('isTermTab(TH.th)', 'the panel is on Terminal');
  assert.ok(!/[?&]i=/.test(await p.ev('location.hash')), `the head has no i: ${await p.ev('location.hash')}`);
  await p.ev('history.back(), true');
  await hashIs(p, '#goals?th=inbox', 'the entry left behind has no i either');
});

// --- the two checks that write: last, so no other check sees their turns ---
check('C17 u: posting a reply in the thread drops u by replaceState (writes a turn into S)', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.S}&u=${W.uS[2]}`);
  await p.soon(OPEN_ON(W.S), 'the thread is open');
  await p.ev(`(() => { const t = document.getElementById('tl-c-text'); t.value = 'A reply'; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-tl-send]').click(); return true; })()`);
  await hashIs(p, `#board?th=open&t=${W.S}`, 'u dropped');
  assert.equal(await p.ev('history.length'), W.len0, 'by replaceState');
});

check('C33 u: a turn landing in the thread keeps u, the marked turn marked and in view (writes a turn into G)', async (visit) => {
  const p = await visit(`#talk/${W.G}?u=${W.uG[1]}`);
  await p.soon(`${MARKED_TURNS}.join() === ${JSON.stringify(W.uG[1])} && ${SEEN(turn(W.uG[1]))}`, 'that turn is marked and in view');
  const n = await p.ev(`document.querySelectorAll('#tl-c-turns .tl-turn').length`);
  W.dt(['thread', 'reply', W.G, '--', long(9)]);
  await p.soon(`document.querySelectorAll('#tl-c-turns .tl-turn').length > ${n}`, 'the new turn is drawn');
  await p.ev('new Promise((r) => setTimeout(() => r(true), 500))');
  assert.equal(await p.ev('location.hash'), `#talk/${W.G}?u=${W.uG[1]}`, 'u stays');
  assert.deepEqual(await p.ev(MARKED_TURNS), [W.uG[1]], 'the turn is still marked');
  assert.equal(await p.ev(SEEN(turn(W.uG[1]))), true, 'and still in view');
  // the observer follows the redrawn turn (kit-270 plan T2 step 9): scrolled away now, u is dropped
  assert.ok(await p.ev(SCROLL_AWAY(turn(W.uG[1]))), 'the turns scroll');
  await hashIs(p, `#talk/${W.G}`, 'scrolled away after the redraw, u dropped');
});
