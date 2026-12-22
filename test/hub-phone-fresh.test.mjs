// kit-286: on a phone the hub's tab counts match the dashboard. The hub draws again at once when its page is
// shown again (visibilitychange to visible) and on a pageshow that restores it from the back-forward cache, not
// only on its 10 s timer; and a project's dashboard in the hub's frame tells the hub its Inbox number and open
// threads (hub-counts), which its tab shows at once, taken from that frame on its origin only.
// Headless Chrome on the built hub. The hub's own 10 s timer is dropped in every check (a script run before
// the page's own), so a tab that changes can only have changed by the path under test. Visibility is the test's:
// document.visibilityState is made the test's to set, and visibilitychange is dispatched, as a phone's browser
// does when the app comes back (headless Chrome never hides a page by itself); a restore's pageshow likewise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, kit, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { defer, hello } from './lib/hub-overview-fixture.mjs';
import { fixtureHub, freePorts, listenOn, tabOf } from './lib/hub-overview-chrome-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const HUB_PORT = PORTS + 2;
const HUB_APP = path.join(kit, 'apps', 'hub');
const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'index.html'), 'utf8');
// The built hub's other files, as the gateway's asset hook serves the export (kit-1021): a regular
// file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(cliRead(fs.readFileSync, fs, file));
  return true;
}
// a wait of 20 s at most (lib/kit's until waits 120 s): a step that never comes fails well inside CI's per-file limit
async function until(f, what = 'the condition', ms = 20000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}

// Run in the hub's own document before its script (never in a frame): the 10 s draw timer dropped (matched by its
// delay, as the apps port keeps it: apps/dashboard/APPS.md, The poll), visibility the
// test's to set, a restore's pageshow at hand, and the counts a tab showed kept (__seen, once WATCH runs).
const BEFORE = `if (window === window.top) {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { if (ms === 10000) return 0; return si.call(this, f, ms, ...a); };
  let vis = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
  window.__show = (v) => { vis = v ? 'visible' : 'hidden'; document.dispatchEvent(new Event('visibilitychange')); return true; };
  window.__restore = () => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); return true; };
  window.__seen = [];
  window.__drawn = 0;
}`;
// after the load: every draw counted as it ends, whoever calls it (draw is the hub script's global function)
const WRAP_DRAW = `(() => { if (window.__wrapped) return true; const d = window.draw; window.draw = async function (...a) { try { return await d.apply(this, a); } finally { window.__drawn++; } }; window.__wrapped = true; return true; })()`;

// Chrome on a hub URL, at a phone's size, with BEFORE in place
async function hubOpen(t, url) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: BEFORE });
  await p.send('Page.navigate', { url });
  p.until = (what, expr, ms) => until(() => p.ev(expr).catch(() => false), what, ms);
  return p;
}
// a project's tab, as numbers: its red questions and its threads ('' where it shows none)
const countsOf = (name) => `(() => { const t = ${tabOf(name)}; if (!t) return null; return JSON.stringify({ q: t.querySelector('.n.q')?.textContent ?? '', th: t.querySelector('.n.th')?.textContent ?? '' }); })()`;
const shows = (name, q, th = '') => `${countsOf(name)} === ${JSON.stringify(JSON.stringify({ q: String(q), th: String(th) }))}`;
// every count that project's tab showed from now on, in window.__seen
const WATCH = (name) => `(() => { const look = () => { const v = ${countsOf(name)}; if (v && window.__seen.at(-1) !== v) window.__seen.push(v); }; new MutationObserver(look).observe(document.getElementById('tabs'), { subtree: true, childList: true, characterData: true }); look(); return true; })()`;
const seenQ = `JSON.stringify([...new Set(window.__seen.map((v) => JSON.parse(v).q))])`;
// a message posted to the hub from a frame, as a dashboard posts it
const post = (msg) => `(parent.postMessage(${JSON.stringify(msg)}, '*'), true)`;
const counts = (inbox, threads = { you: 0, waiting: 0, ready: 0 }) => ({ devteam: 'hub-counts', inbox, threads });

test('V1: the hub draws again at once when its page is shown again, not on its 10 s timer', CHROME, async (t) => {
  const F = await fixtureHub(t, { ports: [] });
  F.setList([hello('alpha', 1, { inbox: 1 })]);
  const p = await hubOpen(t, F.url('/'));
  await p.until("alpha's tab at 1", shows('alpha', 1));
  await p.ev('window.__show(false)');
  F.setList([hello('alpha', 1, { inbox: 3 })]);
  await p.ev('window.__show(true)');
  await p.until("V1 alpha's tab at 3 once the page is shown again", shows('alpha', 3));
});

test('V2: the hub draws again at once on a pageshow that restores it from the back-forward cache', CHROME, async (t) => {
  const F = await fixtureHub(t, { ports: [] });
  F.setList([hello('alpha', 1, { inbox: 1 })]);
  const p = await hubOpen(t, F.url('/'));
  await p.until("alpha's tab at 1", shows('alpha', 1));
  F.setList([hello('alpha', 1, { inbox: 4 })]);
  await p.ev('window.__restore()');
  await p.until("V2 alpha's tab at 4 after the restore's pageshow", shows('alpha', 4));
});

// Two stand-in dashboards (lib/hub-overview-chrome-fixture.mjs), alpha selected, so its frame is made
async function framed(t) {
  const [A, B] = await freePorts(2);
  const F = await fixtureHub(t, { ports: [A, B] });
  F.setList([hello('alpha', A, { inbox: 1 }), hello('beta', B)]);
  const p = await hubOpen(t, F.url('/#alpha'));
  const oA = `http://127.0.0.1:${A}`, oB = `http://127.0.0.1:${B}`;
  await p.until("alpha's tab at 1", shows('alpha', 1));
  await until(() => p.evIn(oA, 'true').catch(() => false), "alpha's frame, reachable");
  await p.ev(WRAP_DRAW);
  await p.ev(WATCH('alpha'));
  return { F, p, A, B, oA, oB };
}

test("H1: what a project's frame posts shows on its tab at once, and holds through the hub's own draws", CHROME, async (t) => {
  const { p, oA } = await framed(t);
  await p.evIn(oA, post(counts(7, { you: 2, waiting: 0, ready: 0 })));
  await p.until("H1 alpha's tab at 7 and 2 from its frame", shows('alpha', 7, 2));
  // a draw of the hub's own (its list still says 1) leaves the frame's counts on the tab
  const n = await p.ev('window.__drawn');
  await p.ev('window.__restore()');
  await p.until('a draw after the restore', `window.__drawn > ${n}`);
  assert.equal(await p.ev(countsOf('alpha')), JSON.stringify({ q: '7', th: '2' }), "H1 the frame's counts hold through a draw of the hub's");
  // the Overview's Inbox stat for alpha says the same (alpha's frame stays, hidden)
  await p.ev("(location.hash = '#overview', true)");
  await p.until("H1b alpha's Overview Inbox stat at 7 and 2", "(() => { const b = [...document.querySelectorAll('#ov-body [data-k]')].find((x) => x.dataset.k === '/srv/alpha:inbox'); return !!b && b.querySelector('.n.q')?.textContent === '7' && b.querySelector('.n.th')?.textContent === '2'; })()");
});

// the hub's message queue caught up: a message the hub posts itself now is handled after every one posted before it
const SETTLED = "new Promise((r) => { const f = (e) => { if (e.data === '__settled') { removeEventListener('message', f); setTimeout(() => r(true), 100); } }; addEventListener('message', f); postMessage('__settled', '*'); })";

test("H2: counts in a bad shape, from the hub's own window, from a frame on the project's origin that isn't its frame, or from its frame on another origin change no tab", CHROME, async (t) => {
  const { p, oA, oB } = await framed(t);
  await p.evIn(oA, post(counts(7)));
  await p.until("alpha's tab at 7 from its frame", shows('alpha', 7));
  // from alpha's frame, shapes the hub doesn't take; and from the hub's own window, a good one
  for (const bad of [counts(-1), counts(2.5), counts('5'), counts(10 ** 7), { devteam: 'hub-counts', inbox: 6 }, counts(6, { you: -1, waiting: 0, ready: 0 }), counts(6, { you: 0, waiting: 0, ready: 0, with: -1 }), counts(6, [1, 2]), { devteam: 'hub-count', inbox: 6, threads: { you: 0, waiting: 0, ready: 0 } }]) await p.evIn(oA, post(bad));
  await p.ev(`(window.postMessage(${JSON.stringify(counts(9))}, '*'), true)`);
  await p.ev(SETTLED);
  assert.deepEqual(JSON.parse(await p.ev(seenQ)), ['1', '7'], "H2a alpha's tab took nothing in a bad shape, or from the hub's own window");
  // a frame on alpha's origin that isn't alpha's project frame (the newest page there from now on)
  await p.ev(`(() => { const f = document.createElement('iframe'); f.id = 'rogue'; f.src = ${JSON.stringify(`${oA}/rogue`)}; document.body.append(f); return true; })()`);
  await until(() => p.evIn(oA, "location.pathname === '/rogue'").catch(() => false), 'the rogue frame, reachable');
  await p.evIn(oA, post(counts(10)));
  await p.ev(SETTLED);
  assert.deepEqual(JSON.parse(await p.ev(seenQ)), ['1', '7'], "H2b alpha's tab took nothing from a frame on its origin that isn't its frame");
  await p.ev("(document.getElementById('rogue').remove(), true)");
  // alpha's own frame, gone to beta's origin: its window, but not alpha's origin
  await p.ev(`(document.querySelector('#frames iframe').src = ${JSON.stringify(`${oB}/`)}, true)`);
  await until(() => p.evIn(oB, 'true').catch(() => false), "alpha's frame at beta's origin");
  await p.evIn(oB, post(counts(11)));
  await p.ev(SETTLED);
  assert.deepEqual(JSON.parse(await p.ev(seenQ)), ['1', '7'], "H2c alpha's tab took nothing from its frame on another origin");
});

test('H3: counts a frame posted are dropped when the page is hidden, and after 30 s', CHROME, async (t) => {
  const { p, oA } = await framed(t);
  await p.evIn(oA, post(counts(7)));
  await p.until("alpha's tab at 7 from its frame", shows('alpha', 7));
  await p.ev('window.__show(false)');
  await p.ev('window.__show(true)');
  await p.until("H3a alpha's tab back at its list's 1 once shown again", shows('alpha', 1));
  await p.evIn(oA, post(counts(8)));
  await p.until("alpha's tab at 8 from its frame", shows('alpha', 8));
  await p.ev('(() => { const was = Date.now; Date.now = () => was() + 31000; return true; })()');
  const n = await p.ev('window.__drawn');
  await p.ev('window.__restore()');
  await p.until('a draw after the restore', `window.__drawn > ${n}`);
  assert.equal(await p.ev(countsOf('alpha')), JSON.stringify({ q: '1', th: '' }), "H3b alpha's tab back at its list's 1 once its frame's counts are 30 s old");
});

// alpha's Overview card's Inbox stat, at these numbers
const ovShows = (q, th) => `(() => { const b = [...document.querySelectorAll('#ov-body [data-k]')].find((x) => x.dataset.k === '/srv/alpha:inbox'); return !!b && b.querySelector('.n.q')?.textContent === ${JSON.stringify(String(q))} && b.querySelector('.n.th')?.textContent === ${JSON.stringify(String(th))}; })()`;

test('H4: a frame posting the counts it posted before redraws nothing (an open card menu stays), but holds them 30 s from then; new counts show at once', CHROME, async (t) => {
  const { p, oA } = await framed(t);
  const seven = counts(7, { you: 2, waiting: 0, ready: 0 });
  await p.evIn(oA, post(seven));
  await p.until("alpha's tab at 7 and 2 from its frame", shows('alpha', 7, 2));
  await p.ev("(location.hash = '#overview', true)");
  await p.until("alpha's Overview Inbox stat at 7 and 2", ovShows(7, 2));
  // alpha's card's ⋯ menu, open (the same counts posted again redraw nothing, so it stays the same node)
  await p.ev("(document.querySelector('#ov-body .menu-btn[data-k=\"/srv/alpha:menu\"]').click(), true)");
  await p.until("alpha's card menu open", "(() => { window.__menu = document.querySelector('.menu-pop[data-root=\"/srv/alpha\"]'); return !!window.__menu; })()");
  await p.evIn(oA, post(seven));
  await p.ev(SETTLED);
  assert.equal(await p.ev('window.__menu.isConnected'), true, 'H4a the same counts posted again left the open card menu in place');
  // new counts: the tab and the Overview's stat show them at once
  const eight = counts(8, { you: 3, waiting: 0, ready: 0 });
  await p.evIn(oA, post(eight));
  await p.until("H4b alpha's tab at 8 and 3 from its frame", shows('alpha', 8, 3));
  await p.until("H4b alpha's Overview Inbox stat at 8 and 3", ovShows(8, 3));
  // the same counts again, 20 s on (the page's clock), hold them 30 s from then: 40 s after they came first, a draw keeps them
  const later = '(() => { const was = Date.now; Date.now = () => was() + 20000; return true; })()';
  await p.ev(later);
  await p.evIn(oA, post(eight));
  await p.ev(SETTLED);
  await p.ev(later);
  const n = await p.ev('window.__drawn');
  await p.ev('window.__restore()');
  await p.until('a draw after the restore', `window.__drawn > ${n}`);
  assert.equal(await p.ev(countsOf('alpha')), JSON.stringify({ q: '8', th: '3' }), "H4c the same counts posted again 20 s on hold alpha's tab 40 s after they came first");
});

test("F1: the dashboard posts the hub-counts only to the hub's origin it accepted", async () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, '..', '..', 'apps', 'dashboard', 'src', 'views', 'data', 'hub-counts.ts'), 'utf8');
  const part = /\/\* hubCountsPost start \*\/([\s\S]*?)\/\* hubCountsPost end \*\//.exec(src)?.[1];
  assert.ok(part, 'F1 hub-counts.ts has the hubCountsPost part');
  const posts = [...part.matchAll(/postMessage\(([^;]*)\)/g)].map((m) => m[1]);
  assert.ok(posts.length > 0 && posts.every((a) => /,\s*HUB_ORIGIN\s*\)?\s*$/.test(a)), `F1 every postMessage there goes to HUB_ORIGIN: ${JSON.stringify(posts)}`);
});

// A real dashboard on a project of its own, framed by the real hub on the hub's loopback port (which the
// dashboard's frame-ancestors names). The hub's list says 0 and never changes: only the frame can change the tab.
async function dashFixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-fresh-'));
  defer(t, () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB_PORT), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  env.DEVTEAM_IMAGE_HUB = String(HUB_PORT);
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'fresh');
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const ask = (q) => dt(['ask', '--question', q, '--recommendation', 'Yes', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--stake', '1', '--urgency', '1']);
  ask('Ship it?');
  const { dash, port } = await dashboardOnFreePort(root, env);
  defer(t, () => dash.stop());
  const list = [hello('fresh', port, { root: fs.realpathSync(root), inbox: 0 })];
  await listenOn(t, http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(hubHtml()); }
    if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.57.0', instances: list })); }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    s.writeHead(404, { 'content-type': 'application/json' });
    s.end('{}');
  }), HUB_PORT);
  const p = await hubOpen(t, `http://127.0.0.1:${HUB_PORT}/#fresh`);
  const origin = `http://127.0.0.1:${port}`;
  await until(() => p.evIn(origin, "!!document.querySelector('main') && !document.querySelector('main.waiting')").catch(() => false), 'the dashboard drawn in its frame', 60000);
  return { p, dt, ask, origin };
}

test("D1: a real dashboard in the hub's frame puts its Inbox and open threads on its tab, and the tab follows each change", CHROME, async (t) => {
  const { p, dt, ask } = await dashFixture(t);
  await p.until("D1 the tab at the dashboard's 1 open question, though the hub's list says 0", shows('fresh', 1), 30000);
  // the owner starts a thread: one open, waiting on the supervisor
  dt(['thread', 'new', 'A plain thread'], null);
  await p.until("D2 the tab at the dashboard's 1 open thread", shows('fresh', 1, 1), 30000);
  ask('And this?');
  await p.until("D3 the tab at the dashboard's 2 open questions", shows('fresh', 2, 1), 30000);
});

// The dashboard's two sends, each alone. The counts it posts are made, in the frame, ones it never has but for that
// one call: 40 (then 60) more permission prompts (TL.prompts, which promptCount counts into the Inbox), put back in
// the same task. No timer of the page's (its 10 s read, its 5 s threads read) can run inside that task, so a tab at
// that number was sent by that call. The threads read's own send counts only on the first read (TL.have 0: before
// it, its inboxTitle sends nothing), so (b) is a first read again, its /api/threads answered at once (the server's
// threads, as just read, with the prompts added) so the whole read runs in the task.
test("D4: each of the dashboard's sends puts its counts on the tab alone: inboxTitle's, and the first threads read's (tlRefresh)", CHROME, async (t) => {
  const { p, origin } = await dashFixture(t);
  await p.until("the tab at the dashboard's 1 open question", shows('fresh', 1), 30000);
  await p.ev(WATCH('fresh'));
  const fakes = (k) => `Array.from({ length: ${k} }, (_, i) => ({ window: 'd4-' + i }))`;
  const a = await p.evIn(origin, `(() => { const was = TL.prompts; TL.prompts = [...was, ...${fakes(40)}]; const n = inboxCount(); inboxTitle(INBOX_D); TL.prompts = was; return n; })()`);
  await p.until(`D4a the tab at ${a} sent by inboxTitle alone`, `JSON.parse(${seenQ}).includes(${JSON.stringify(String(a))})`);
  const b = await p.evIn(origin, `(async () => {
    const j = await (await fetch('/api/threads')).json();
    const real = window.fetch, was = TL.prompts;
    const sup = { ...(j.supervisor ?? {}), prompts: [...(Array.isArray(j.supervisor?.prompts) ? j.supervisor.prompts : []), ...${fakes(60)}] };
    window.fetch = (u, ...o) => String(u) === '/api/threads' ? Promise.resolve({ ok: true, json: () => Promise.resolve({ ...j, supervisor: sup }) }) : real(u, ...o);
    TL.have = 0;
    const read = tlRefresh();
    window.fetch = real;
    let n = 0;
    try { await read; n = inboxCount(); } finally { TL.prompts = was; }
    return n;
  })()`);
  assert.ok(b > a, `D4b the first threads read counted its ${b} (more than ${a})`);
  await p.until(`D4b the tab at ${b} sent by the first threads read alone`, `JSON.parse(${seenQ}).includes(${JSON.stringify(String(b))})`);
});
