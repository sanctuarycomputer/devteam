// This instance's links, pasted in a turn, a message or a document, open in place (kit-270; dashboard-shell@5 §6, §10).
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
const INIT = `(() => { window.__opened = []; window.open = (...a) => { window.__opened.push(a); return null; }; window.__doc = Math.random(); })()`;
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
  W.S = fx.S; W.G = fx.G; W.Q = fx.Q; W.uS = turnsOf(fx.S); W.uG = turnsOf(fx.G);
  assert.equal(W.uS.length, 5, 'S has five turns');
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
const hashIs = (p, h, what) => p.soon(`location.hash === ${JSON.stringify(h)}`, `${what}: the head is ${h}`);


// --- pasted links ---
const OWN_A = () => `#tl-card .tl-turn.owner a[href=${JSON.stringify(W.own)}]`;
const HUB_A = () => `#tl-card .tl-turn.owner a[href=${JSON.stringify(W.hubLink)}]`;
check('C18 pasted links: an owner turn holding this dashboard\'s permalink renders it as a link', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`);
  await p.soon(OPEN_ON(W.L), 'the thread is drawn');
  await p.soon(`!!document.querySelector(${JSON.stringify(OWN_A())})`, 'the permalink is a link');
  assert.equal(await p.ev('permalinkPrefixes().length'), 1, 'unframed, one prefix');
  assert.equal(await p.ev(`permalinkHead('https://example.com/#x')`), null, 'another origin is no head');
});

check('C19 pasted links: other URLs stay plain text', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`);
  await p.soon(`[...document.querySelectorAll('#tl-card .tl-turn.owner')].some((e) => e.textContent.includes(${JSON.stringify(W.otherPath)}))`, 'the turn is drawn');
  const links = await p.ev(`[...document.querySelectorAll('#tl-card .tl-turn.owner a')].map((a) => a.href)`);
  assert.ok(!links.includes(W.other) && !links.includes(W.otherPath), `no link to another URL: ${JSON.stringify(links)}`);
});

check('C20 pasted links: a message holding this dashboard\'s permalink renders it as a link', async (visit) => {
  const p = await visit(`#thread/${W.mid}`);
  await p.soon(`document.getElementById('drawer').textContent.includes('see ')`, 'the message is drawn');
  await p.soon(`!!document.querySelector(${JSON.stringify(`#drawer a[href=${JSON.stringify(W.own)}]`)})`, 'the permalink is a link');
});

check('C21 pasted links: clicking one in a turn assigns its head to location.hash, with no navigation and no tab', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`);
  await p.soon(`!!document.querySelector(${JSON.stringify(OWN_A())})`, 'the permalink is a link');
  const doc = await p.ev('window.__doc');
  await p.ev(`document.querySelector(${JSON.stringify(OWN_A())}).click(), true`);
  await hashIs(p, W.ownHead, 'routed in place');
  assert.equal(await p.ev('window.__doc'), doc, 'the page was not loaded again');
  assert.deepEqual(await p.ev('window.__opened'), [], 'no new tab');
});

check('C21m pasted links: a modified click on a permalink is the browser\'s', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`);
  await p.soon(`${OPEN_ON(W.L)} && [...document.querySelectorAll('#tl-card .tl-turn.owner')].some((e) => e.textContent.includes('#board?th=open'))`, 'the turn is drawn');
  // runs after the page's own document listeners: records what they did, then keeps the browser from opening anything
  await p.ev("(window.addEventListener('click', (e) => { window.__dp = e.defaultPrevented; e.preventDefault(); }), true)");
  const before = await p.ev('location.hash');
  await p.ev(`(() => { const a = document.querySelector(${JSON.stringify(OWN_A())}) || [...document.querySelectorAll('#tl-card .tl-turn.owner a, #tl-card .tl-turn.owner')].pop(); a.dispatchEvent(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true })); return true; })()`);
  assert.equal(await p.ev('window.__dp'), false, 'a modified click is left to the browser');
  assert.equal(await p.ev('location.hash'), before, 'the head is unchanged');
});

check('C30 pasted links: clicking one in a message\'s peek routes in place', async (visit) => {
  const p = await visit(`#thread/${W.mid}`);
  const A = `#drawer a[href=${JSON.stringify(W.own)}]`;
  await p.soon(`!!document.querySelector(${JSON.stringify(A)})`, 'the permalink is a link');
  const doc = await p.ev('window.__doc');
  await p.ev(`document.querySelector(${JSON.stringify(A)}).click(), true`);
  await hashIs(p, W.ownHead, 'routed in place');
  assert.equal(await p.ev('window.__doc'), doc, 'no navigation');
  assert.deepEqual(await p.ev('window.__opened'), [], 'no new tab');
});

check('C22 pasted links: framed in the hub, a turn drawn before hub-base arrives shows the hub permalink as a link once it does', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`, { framed: true, hold: true });
  await p.soon(`${OPEN_ON(W.L)} && [...document.querySelectorAll('#tl-card .tl-turn.owner')].some((e) => e.textContent.includes('hub-frame-fake.html#proj/'))`, 'the turn is drawn before the base');
  assert.equal(await p.in('!!window.parent && window.parent !== window'), true, 'framed');
  await p.ev('window.__release(), true');
  await p.soon(`!!document.querySelector(${JSON.stringify(HUB_A())})`, 'the hub permalink is a link after the base arrives');
});

check('C31 pasted links: framed in the hub, clicking a turn\'s hub permalink routes in place in the frame and leaves the hub page', async (visit) => {
  const p = await visit(`#board?th=open&t=${W.L}`, { framed: true });
  await p.soon(`!!document.querySelector(${JSON.stringify(HUB_A())})`, 'the hub permalink is a link');
  const doc = await p.in('window.__doc');
  await p.in(`document.querySelector(${JSON.stringify(HUB_A())}).click(), true`);
  await p.soon(`location.hash === ${JSON.stringify(W.hubHead)}`, 'the frame routed in place');
  assert.equal(await p.in('window.__doc'), doc, 'the frame was not loaded again');
  assert.equal(await p.ev('location.pathname'), '/hub-frame-fake.html', 'the hub page stays');
});

// --- markdown ---
const MD_A = (box, href) => `${box} a[href=${JSON.stringify(href)}]`;
const TLDR = '#drawer .md.tldr', DOC = '#drawer .md[data-md="rendered"]';
// a markdown link clicked: by the element's click(), as a reader's click runs the page's handlers and then the browser's
async function mdClick(visit, head, box, href, opts) {
  const p = await visit(head, opts);
  await p.soon(`!!document.querySelector(${JSON.stringify(MD_A(box, href))})`, 'the markdown is drawn with its links');
  const doc = await p.in('window.__doc');
  await p.in(`document.querySelector(${JSON.stringify(MD_A(box, href))}).click(), true`);
  return { p, doc };
}

check('C23 markdown: in a goal\'s TL;DR, this dashboard\'s permalink routes in place', async (visit) => {
  const { p, doc } = await mdClick(visit, `#goal/${W.goal}`, TLDR, W.own);
  await hashIs(p, W.ownHead, 'routed in place');
  assert.equal(await p.ev('window.__doc'), doc, 'no navigation');
  assert.deepEqual(await p.ev('window.__opened'), [], 'no new tab');
});

check('C24 markdown: in a goal\'s TL;DR, another link opens with window.open noopener,noreferrer', async (visit) => {
  const { p } = await mdClick(visit, `#goal/${W.goal}`, TLDR, W.other);
  assert.deepEqual(await p.ev('window.__opened'), [[W.other, '_blank', 'noopener,noreferrer']], 'a new tab, no opener');
});

check('C25 markdown: in the file viewer, a relative #<head> link routes in place by its resolved href and opens no tab', async (visit) => {
  const { p, doc } = await mdClick(visit, `#file?path=${enc('docs/links.md')}`, DOC, '#goals');
  // an in-page link is a fresh entry, so the router may add the panel this browser remembers (shell.md §8): the page is what it names
  await p.soon("location.hash === '#goals' || location.hash.startsWith('#goals?')", 'routed in place to #goals');
  assert.equal(await p.ev('window.__doc'), doc, 'no navigation');
  assert.deepEqual(await p.ev('window.__opened'), [], 'no new tab');
});

check('C26 markdown: in the file viewer, this dashboard\'s permalink routes in place', async (visit) => {
  const { p, doc } = await mdClick(visit, `#file?path=${enc('docs/links.md')}`, DOC, W.own);
  await hashIs(p, W.ownHead, 'routed in place');
  assert.equal(await p.ev('window.__doc'), doc, 'no navigation');
  assert.deepEqual(await p.ev('window.__opened'), [], 'no new tab');
});

check('C27 markdown: in the file viewer, another link opens with window.open noopener,noreferrer', async (visit) => {
  const { p } = await mdClick(visit, `#file?path=${enc('docs/links.md')}`, DOC, W.other);
  assert.deepEqual(await p.ev('window.__opened'), [[W.other, '_blank', 'noopener,noreferrer']], 'a new tab, no opener');
});

check('C32 markdown: framed in the hub, a hub permalink in the file viewer routes in place in the frame and leaves the hub page', async (visit) => {
  const { p, doc } = await mdClick(visit, `#file?path=${enc('docs/links.md')}`, DOC, W.hubLink, { framed: true });
  await p.soon(`location.hash === ${JSON.stringify(W.hubHead)}`, 'the frame routed in place');
  assert.equal(await p.in('window.__doc'), doc, 'the frame was not loaded again');
  assert.deepEqual(await p.in('window.__opened'), [], 'no new tab');
  assert.equal(await p.ev('location.pathname'), '/hub-frame-fake.html', 'the hub page stays');
});
