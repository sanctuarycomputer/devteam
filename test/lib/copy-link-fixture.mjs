// The shared fixture of test/dashboard-copy-link*.test.mjs (kit-271): one project with a record of each kind a Copy
// link names, its dashboard, the hub's fake and one Chrome per test file (each file is a process of its own), and the
// helpers the checks press and read with. Every Copy link button is found by [data-copy-link], never by its name: a
// Library preview card has another "Copy link" (a data-copy one) that copies the preview's own URL.
//
// The project: bareProject with the Inbox fixture on it (inboxFixture: questions q1 to q6, a review r with its page,
// two lessons sent to the owner, an answered question, goals goal and goal2, the threads Q on q1, S with no subject
// and G on goal's card), then, as test/dashboard-hub-route.test.mjs's linkFixture does, a feature on goal with a
// story and its release and two tickets (ticket, ticket2), a file docs/notes/plan.md, and the artifact link-mock
// (index.html and b.html) committed twice: its earlier version is tree/<sha>, sha the first commit's artifact tree.
// S and G get a second turn each. The preview is the Library fixture's live one, put into the served data by
// libraryMergeInit in a tab that asks for it (tabAt's lib option).
//
// The hub's fake listens first, on a port the OS picks, and is the hub every command and the dashboard are told of
// (kit-1253, as test/dashboard-thread-links.test.mjs does): the dashboard lets only itself and the hub frame it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, inboxFixture, libraryFixture } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { soonIn } from './dashboard-page.mjs';
import { libraryMergeInit } from './dashboard-library-fixture.mjs';

const J = JSON.stringify;
export const enc = encodeURIComponent;
// every wait in a check is 20 s at most: a missing step fails while the file is well inside CI's 300 s limit
export const WAIT_MS = 20000;
const CMD_MS = 60000;
// a setup step that can't hang: past ms it fails, naming itself
const step = (what, ms, p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${what}: no end in ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };

// the clipboard every tab has, in every frame: what is written goes to window.__copied; with window.__refuse set,
// writeText rejects (as a browser that refuses the clipboard)
export const CLIPBOARD = "Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (s) => { if (window.__refuse) return Promise.reject(new Error('no')); (window.__copied ||= []).push(s); return Promise.resolve(); } } });";
// the dashboard's data and threads are in
export const LOADED = "typeof DATA !== 'undefined' && !!DATA && typeof TL !== 'undefined' && TL.have > 0 && document.readyState === 'complete'";

export async function copyLinkFixture(t) {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-copy-link-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  // the hub's fake, before anything is told the hub's port
  const fake = fs.readFileSync(new URL('../fixtures/hub-frame-fake.html', import.meta.url));
  const hub = http.createServer((req, res) => { if (req.url.startsWith('/hub-frame-fake.html')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(fake); } else { res.writeHead(404); res.end(); } });
  const hubPort = await step('the hub fake listens', 10000, new Promise((ok, no) => { hub.once('error', (e) => no(new Error(`the hub fake could not listen: ${e.message}`))); hub.listen(0, '127.0.0.1', () => ok(hub.address().port)); }));
  later(() => new Promise((r) => hub.close(() => r())));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(hubPort), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'copylink');
  const fx = inboxFixture(root, env);
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `devteam ${args.map((a) => (a.length > 60 ? `${a.slice(0, 57)}...` : a)).join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
    return r.stdout.trim();
  };
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8', timeout: CMD_MS });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.error ? r.error.message : `${r.stderr}${r.stdout}`}`);
    return r.stdout.trim();
  };
  const ids = { goal: fx.goal, goal2: fx.goal2, q1: fx.q.q1, r: fx.r, k: fx.L1, answered: fx.answered, S: fx.S, Q: fx.Q, G: fx.G, artifact: 'link-mock', feature: 'pay', story: 'PAY-S1', release: 'v0.2.0', ticket: 'pay-01-card', ticket2: 'pay-02-receipt', file: 'docs/notes/plan.md' };
  // the feature on the goal, its story and release, and two tickets on it (two cards on Board under the goal)
  dt(['feature', 'add', ids.feature, '--json', J({ title: 'Pay', goals: [ids.goal], stories: [{ id: ids.story, text: 'admin adds a card', release: ids.release }] })]);
  const ticket = (id, title) => dt(['ticket', 'add', id, '--json', J({ title, feature: ids.feature, component: 'pay', kind: 'build', size: 'S', risk: 'normal', serves: [ids.story], depends_on: [], touches: ['pay/**'], done_when: ['the card check passes in CI'] })]);
  ticket(ids.ticket, 'card capture');
  ticket(ids.ticket2, 'receipt mail');
  // a second turn in S and in G (the supervisor's)
  dt(['thread', 'reply', ids.S, '--', 'The checkout keeps the card form on one page.']);
  dt(['thread', 'reply', ids.G, '--', 'The goal is on track.']);
  // the file, and the artifact in two versions, each with its second page b.html
  const art = path.join(root, 'docs/devteam/project/artifacts', ids.artifact);
  const page = (title, words) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body><p>${words}</p></body></html>\n`;
  const put = (n) => {
    fs.mkdirSync(art, { recursive: true });
    fs.writeFileSync(path.join(art, 'artifact.json'), J({ v: 1, title: 'Link mock', summary: 'A page to view', by: 'supervisor', for: [] }));
    fs.writeFileSync(path.join(art, 'index.html'), page('Link mock', `the mock, version ${n}`));
    fs.writeFileSync(path.join(art, 'b.html'), page('Link mock b', `the second page, version ${n}`));
  };
  fs.mkdirSync(path.join(root, 'docs/notes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/notes/plan.md'), '# The plan\n\nA file to peek at.\n');
  put(1);
  git('add', '-A');
  git('commit', '-qm', 'link-mock v1');
  ids.commit = git('rev-parse', 'HEAD');
  ids.sha = git('rev-parse', `HEAD:docs/devteam/project/artifacts/${ids.artifact}`);
  put(2);
  git('add', '-A');
  git('commit', '-qm', 'link-mock v2');
  assert.notEqual(git('rev-parse', `HEAD:docs/devteam/project/artifacts/${ids.artifact}`), ids.sha, 'two versions of the artifact');
  // the preview: the Library fixture's live one, served through libraryMergeInit
  const lf = libraryFixture();
  const previews = lf.patch.library.previews;
  ids.preview = lf.ids.pvLive;
  assert.ok(previews.some((x) => x.name === ids.preview), 'the live preview is among the fixture previews');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const origin = `http://127.0.0.1:${port}`;
  const chrome = await openChrome();
  later(() => chrome.close());
  const out = { root, url: `${origin}/`, origin, ids, chrome, dash, dt, hubPort, hubO: `http://127.0.0.1:${hubPort}`, previews, tabs: [] };
  // a first visit, so the dashboard's first background run (hello) is behind every check's own 20 s waits
  await tabAt(out, '#overview', { loadMs: 120000 });
  await closeTabs(out);
  return out;
}

// What a tab runs before the page, once per tab (sessionStorage is the tab's own): the dashboard's localStorage
// emptied, then storage's keys set (a string) or removed (null), so no check sees what a former tab remembered.
const storeInit = (origin, storage) => `(() => { try { if (location.origin !== ${J(origin)} || sessionStorage.getItem('__copyLinkTab')) return; sessionStorage.setItem('__copyLinkTab', '1'); localStorage.clear();
  for (const [k, v] of Object.entries(${J(storage ?? {})})) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } } catch {} })();`;

// A fresh tab at head (a head with '#', or a whole URL) on the fixture's dashboard, at width x height, its clipboard
// stubbed, once the dashboard's data and threads are in. framed: the hub's fake framing the dashboard at that head
// (p.in then evaluates in the frame). lib: the Library fixture's previews served. Closed by closeTabs.
export async function tabAt(fx, head, { width = 1440, height = 900, storage = null, framed = false, lib = false, loadMs = WAIT_MS } = {}) {
  const p = await step('a new tab', 30000, fx.chrome.newPage());
  fx.tabs.push(p);
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: CLIPBOARD });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: storeInit(fx.origin, storage) });
  if (lib) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: libraryMergeInit({ previews: fx.previews }) });
  const url = /^https?:/.test(head) ? head : `${fx.origin}/${head}`;
  await p.send('Page.navigate', { url: framed ? `${fx.hubO}/hub-frame-fake.html?key=proj&src=${enc(url)}` : url });
  p.in = framed ? (x) => p.evIn(fx.origin, x) : p.ev;
  p.soon = (expr, what, ms = WAIT_MS) => soonIn({ ev: p.in }, ms, () => fx.dash.out())(expr, what);
  await p.soon(LOADED, `${head}: the dashboard loaded`, loadMs);
  return p;
}
// every tab the fixture opened, closed
export async function closeTabs(fx) {
  for (const p of fx.tabs.splice(0)) { try { await p.send('Page.close'); } catch {} try { p.close(); } catch {} }
}

// The middle of an element (a JS expression giving it, or null), brought into view, or null when there is none or
// it is not drawn.
// it: the element itself (or a child of it) is what lies at that point, once any scroll has settled.
const centre = (el) => `(() => { const e = ${el}; if (!e || !e.getClientRects().length) return null; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const at = document.elementFromPoint(x, y); return { x, y, it: !!at && (at === e || e.contains(at)) }; })()`;
export const $q = (sel) => `document.querySelector(${J(sel)})`;
// A press: a CDP mouse click at the middle of what sel finds (a selector, or { js } giving the element). Fails
// naming what when there is none.
export async function press(p, sel, what = typeof sel === 'string' ? sel : sel.js) {
  const el = typeof sel === 'string' ? $q(sel) : sel.js;
  let at = await p.in(centre(el));
  if (!at) assert.fail(/^no /.test(what) ? what : `no ${what}`);
  // a scroll or a slide still under way (the Threads panel slides in, a smooth scroll moves the element after it was
  // measured): up to 3 s for the element to be what lies at its own middle, and its middle to hold still 100 ms, then
  // the press goes there whatever is on top (a covered button then fails at the copy it never makes)
  for (const end = Date.now() + 3000; Date.now() < end;) {
    await new Promise((r) => setTimeout(r, 100));
    const now = (await p.in(centre(el))) ?? at;
    const still = Math.abs(now.x - at.x) < 0.5 && Math.abs(now.y - at.y) < 0.5;
    at = now;
    if (still && at.it) break;
  }
  await p.clickAt(at.x, at.y);
}
// A DOM click() on what sel finds (for a button the scrim covers while a peek is open, or one inside a frame)
export async function domClick(p, sel, what = typeof sel === 'string' ? sel : sel.js) {
  const ok = await p.in(`(() => { const e = ${typeof sel === 'string' ? $q(sel) : sel.js}; if (!e) return false; e.click(); return true; })()`);
  if (!ok) assert.fail(/^no /.test(what) ? what : `no ${what}`);
}
// How many copies the tab's clipboard took, and what it holds once it has more than n (window.__copied)
export const copiedCount = (p) => p.in('(window.__copied || []).length');
export async function copied(p, n = 0) {
  await p.soon(`(window.__copied || []).length > ${n}`, 'the clipboard written');
  return p.in('window.__copied.slice()');
}
// One Copy link press and the URL it wrote: how is 'press' (CDP) or 'click' (DOM)
export async function copyOf(p, sel, { how = 'press', what } = {}) {
  const n = await copiedCount(p);
  await (how === 'click' ? domClick : press)(p, sel, what);
  return (await copied(p, n)).at(-1);
}
// A card's ⋯ menu's Copy link, its menu opened first: DOM clicks (under the scrim) or CDP presses
export const menuLink = (menu) => ({ js: `(() => { const m = ${menu}; return m && m.querySelector(':scope > .pop > [data-copy-link]'); })()`, what: 'no [data-copy-link] in the menu' });
export async function openMenu(p, menu, how = 'press', what = 'the menu') {
  const summary = { js: `(() => { const m = ${menu}; return m && m.querySelector(':scope > summary'); })()` };
  await (how === 'click' ? domClick : press)(p, summary, `${what}'s ⋯`);
  await p.soon(`!!(${menu})?.open`, `${what} open`);
}
// A Board ticket card's menu
export const ticketMenu = (id) => `document.querySelector(${J(`#board [data-ticket="${id}"] details.menu`)})`;
// the copied URL's head, read the way the dashboard reads one
export const headOf = (url) => url.slice(url.indexOf('#'));
// whether an element is drawn
export const SHOWN = (el) => `(() => { const e = ${el}; return !!e && !e.hidden && e.getClientRects().length > 0; })()`;
// a peek open
export const PEEK_OPEN = "(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open'))";
// a peek open and at rest (its slide in ended): a press lands where the button is
export const PEEK_AT_REST = `(${PEEK_OPEN} && getComputedStyle(document.getElementById('drawer')).transform === 'none' && !document.getElementById('drawer').getAnimations().some((a) => a.transitionProperty === 'transform'))`;
export const THREADS_OPEN = "document.body.classList.contains('threads-open')";
// the card id of an Inbox question or lesson (its id is q-… or k-…: the card's is that with q- or k- before it)
export const cid = (id) => `${id.startsWith('k-') ? 'k' : 'q'}-${id}`;
