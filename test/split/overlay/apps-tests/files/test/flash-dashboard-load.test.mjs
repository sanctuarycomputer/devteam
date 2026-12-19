// The dashboard's own load, draw, stale, updated and held messages, as flashes (kit-731, flash@1,
// test/contracts/flash.md): A1-A4. The old #banner, #updated, #held, .stale-note and the sidebar's
// #err text are gone from index.html, and since kit-735 (the review pane's #rv-link became a flash) every .banner rule too.
// One scratch dashboard in headless Chrome. The page's /api/data reads go through a hook (LD below)
// that can fail them, or mark them stale or from another page version, as the server would.
// kit-1537: R1-R8, an updated page reloading a tab with nothing unsent by itself (reload-wiring).
//
// Ported to the apps (kit-1450): "index.html" is now the dashboard app's sources for that page: src() is the .ts and
// .tsx of apps/dashboard/src/** but views/canvas/** and views/design-system/** (pages of their own, with their own
// #banner) and shared/ui/** (the design system's specimens, which show the old banners), joined, with JSX's className=
// read as class=; css() is the .css of the same files. Two hooks are keyed on what the built app does: the poll is stopped by its function (window.load,
// the function views/data/boot.ts passes to setInterval), since the build minifies its name; and A3's draw failure is
// raised by render's first write (#title's textContent, an own setter deleted after), since drawOrHold calls its
// imported render, not window.render. Every assert is main's.
// kit-1675: reload-wiring is views/data/boot.ts's region. Its 1 s check is counted by what it does (a function that
// calls location.reload(), the only one the app passes to setInterval at 1000 ms), since the build minifies its name;
// R1 appends to the build's route index.html (docs/devteam/apps/dashboard/index.html), the file the tree's server
// fingerprints (apps-serve's pageVersion); R7's viewer tab is ready once flash is on window too (bootShell puts it
// there, after VIEWER). A1's ld-fail flag is read and cleared in the tab's own document only: the hook runs in the
// app's same-origin preview frame (#pv-frame) too, which could take the flag just before A1's reload. The page globals
// R1-R8 read (drafts, SECRET_DRAFTS, SENDING, PAGE_VERSION, VIEWER) are kit-1675 carry-overs (APPS.md, the kit-1675 line).
// Ports: +21/+22 (pinned)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';

const APP = fileURLToPath(new URL('../apps/dashboard/src/', import.meta.url));
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
// index.html's page: the app's sources but the canvas's and the design system's pages and shared/ui's specimens
const PAGE = walk(APP).filter((f) => !/[\\/](?:views[\\/](?:canvas|design-system)|shared[\\/]ui)[\\/]/.test(f)).sort();
const src = () => PAGE.filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\bclassName=/g, 'class=');
// the page's CSS files, so a class named only in markup or script doesn't count as a rule
const css = () => PAGE.filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');

// Each /api/data read: failed while LD.fail > 0 (a fetch that never reached the server, as when it is
// down), else the server's answer with x-devteam-page set to LD.page and x-devteam-stale to "true"
// while LD.stale. The page's own 10 s poll (setInterval(load, 10000)) is never started, so every read
// after the first is one a step starts (a press, or READ): a poll can't stand in for Retry or Refresh.
// kit-1537: reload-wiring's 1 s check is counted in window.__checks, so a step waits for checks, not a clock;
// a beforeunload listener is skipped while window.__noLeaveAsk; a GET of this page fails while LD.pageDown,
// and waits for LD.release() while LD.pageHold (LD.pageAsked says it came).
const LD = `(() => {
  const si = window.setInterval;
  window.__checks = 0;
  window.setInterval = function (f, ms, ...a) {
    if (f && f === window.load && ms === 10000) return 0;
    if (f && ms === 1000 && String(f).includes('location.reload()')) return si.call(this, function () { window.__checks++; return f.apply(this, arguments); }, ms, ...a);
    return si.call(this, f, ms, ...a);
  };
  const ael = window.addEventListener;
  window.addEventListener = function (t, f, o) { return ael.call(this, t, t === 'beforeunload' ? (e) => { if (!window.__noLeaveAsk) return f(e); } : f, o); };
  const f0 = window.fetch;
  const S = window.__ld = { fail: window === top && sessionStorage.getItem('ld-fail') === '1' ? Infinity : 0, page: null, stale: false, reads: 0, pageDown: false, pageHold: false, pageAsked: false, release: () => {} };
  if (window === top) sessionStorage.removeItem('ld-fail');
  window.fetch = async (u, o) => {
    if (S.pageDown && String(u) === location.pathname) throw new TypeError('Failed to fetch');
    if (S.pageHold && String(u) === location.pathname) { S.pageAsked = true; await new Promise((r) => { S.release = r; }); }
    if (!String(u).startsWith('/api/data')) return f0(u, o);
    S.reads++;
    if (S.fail > 0) { S.fail--; throw new TypeError('Failed to fetch'); }
    const r = await f0(u, o);
    if (S.page === null && !S.stale) return r;
    const h = new Headers(r.headers);
    if (S.page !== null) h.set('x-devteam-page', S.page);
    if (S.stale) h.set('x-devteam-stale', 'true');
    return new Response(await r.text(), { status: r.status, statusText: r.statusText, headers: h });
  };
})();`;
// the page's flashes as the store holds them, and the bars the zone draws
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text, detail: e.detail, more: e.more, action: e.action?.label ?? null }))";
const BARS = "[...document.querySelectorAll('#flashes .flash')].map((b) => ({ key: b.dataset.key, tone: [...b.classList].find((c) => ['error', 'warning', 'info', 'success'].includes(c)), run: b.querySelector('[data-fl=run]')?.textContent ?? null }))";
const one = (key) => `(${SHOWN}).find((e) => e.key === ${JSON.stringify(key)}) ?? null`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${JSON.stringify(key)}) && !document.querySelector('#flashes [data-key="${key}"]')`;
// a read the test starts, and its end: load() resolves once the read is drawn or said to have failed
const READ = 'load({ force: true }).then(() => true)';
const shownAt = 'new Date(DATA.generated_at).toLocaleTimeString()';

test('flash load A1: index.html drops #banner, the sidebar\'s #err text, the .banner.updated rules and .stale-note; no .banner rule is left (kit-735)', () => {
  const s = src(), c = css();
  assert.doesNotMatch(s, /id="banner"/, '#banner is gone');
  assert.doesNotMatch(s, /\$\('banner'\)/, 'nothing writes #banner');
  assert.doesNotMatch(s, /id="err"/, 'the sidebar foot\'s #err is gone');
  assert.doesNotMatch(s, /\$\('err'\)/, 'nothing writes #err');
  assert.doesNotMatch(s, /could not (load|draw) \(see the top of the page\)/, 'the sidebar foot\'s words are gone');
  assert.doesNotMatch(c, /\.banner\.updated/, 'the .banner.updated rules are gone');
  assert.doesNotMatch(s, /stale-note/, '.stale-note is gone, rules and element');
  assert.doesNotMatch(c, /^\s*\.banner \{/m, 'the base .banner rule is gone (kit-735)');
  assert.doesNotMatch(c, /^\s*\.banner b \{/m, 'the base .banner b rule is gone');
  assert.doesNotMatch(c, /^\s*\.banner pre \{/m, 'the base .banner pre rule is gone');
});

test('flash load A4: index.html drops #updated, #held and their listeners, and the review pane\'s #rv-link banner and its rules (kit-735)', () => {
  const s = src(), c = css();
  assert.doesNotMatch(s, /id="updated"/, '#updated is gone');
  assert.doesNotMatch(s, /id="held"/, '#held is gone');
  assert.doesNotMatch(s, /id="reload-page"/, 'the Reload button is gone');
  assert.doesNotMatch(s, /\$\('(held|updated|reload-page)'\)/, 'no listener or write reaches them');
  assert.doesNotMatch(c, /^\s*\.held \{/m, 'the .held rule is gone');
  assert.doesNotMatch(s, /id="rv-link"/, 'the review pane\'s banner is gone (its link request is a flash)');
  assert.doesNotMatch(c, /^\s*\.banner\.stale \{/m, 'its .banner.stale rule is gone');
  assert.doesNotMatch(c, /^\s*\.banner\.stale b \{/m, 'its .banner.stale b rule is gone');
});

test('flash load: the dashboard\'s load, draw, stale, updated and held messages are flashes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-load-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  // DEVTEAM_BOX off: the laptop's upload route, for R3's file in a box
  const env = { ...process.env, HOME: base, DEVTEAM_BOX: 'off', DEVTEAM_HUB_PORT: String(PORTS + 21), DEVTEAM_PORT_BASE: String(PORTS + 22), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-load');
  // one open Yes/No question (the owner's shape, its note shown), for R1-R4's Inbox note
  const asked = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'ask', '--question', 'Ship the reload?', '--choices', JSON.stringify([{ label: 'Yes' }, { label: 'No' }])], { cwd: root, env: { ...env, DEVTEAM_ROLE: 'supervisor' }, encoding: 'utf8', timeout: 120000 });
  assert.equal(asked.status, 0, asked.stderr);
  const Q = asked.stdout.trim().split('\n')[0];
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  // no slide: a bar opening from height 0 moves its buttons under a click aimed at them (flash@1 § Motion)
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: LD });
  const soon = soonIn(p, 20000, () => dash.out());
  const url = `http://127.0.0.1:${port}/`;
  // a bar's button pressed once it is what a click at its centre hits: a bar settling (its open, the zone's
  // height) moves or clips its buttons for a moment
  const press = async (sel) => {
    await soon(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  // kit-1537: a step's tab told of a newer page stays: two of reload-wiring's checks start with the page-updated
  // flash up and the tab's window.__before mark still set, or the tab reloaded (the mark gone), which fails here
  const stays = async (what) => {
    const n = await p.ev('window.__checks');
    await soon(`window.__before !== 1 || (window.__checks >= ${n + 2} && !!(${one('page-updated')}))`, `${what}: two checks`);
    assert.equal(await p.ev('window.__before'), 1, `${what}: the tab did not reload`);
    assert.ok(await p.ev(one('page-updated')), `${what}: the updated flash still shows`);
  };
  const fresh = "Object.assign(window.__ld, { fail: 0, stale: false, page: null, pageDown: false, pageHold: false, pageAsked: false }); sessionStorage.removeItem('devteam-auto-reloads'); true";
  const newer = "window.__before = 1; window.__ld.page = 'a-newer-page'; void load({ force: true }); true";

  await t.test('flash load A1: the first read failing shows one error flash with Retry; Retry reads again; the next good read clears it', async () => {
    // the origin first, so the hook can be told to fail from the page's first read on
    await p.send('Page.navigate', { url });
    await soon('document.readyState === "complete" && !!window.__ld', 'the page');
    await p.ev("sessionStorage.setItem('ld-fail', '1'); location.reload(); true");
    await soon('!!window.__ld && window.__ld.fail === Infinity && window.__ld.reads >= 1 && document.readyState === "complete"', 'the page again, its reads failing');
    const e = await soon(one('data-load'), 'the data-load flash');
    assert.equal(e.tone, 'error');
    assert.equal(e.text, 'Could not load the dashboard data.');
    assert.match(e.detail, /^Every section below needs it\. The dashboard server is not answering\. Restart it: node docs\/devteam\/scripts\/devteam\.mjs dashboard\.$/, 'the hint with the restart command, in the detail, as text');
    assert.equal(e.more, 'Failed to fetch', 'the error under Details');
    assert.equal(e.action, 'Retry');
    assert.deepEqual(await p.ev(BARS), [{ key: 'data-load', tone: 'error', run: 'Retry' }], 'one bar, the error, with Retry');
    assert.equal(await p.ev('DATA'), null, 'nothing drew');
    // the same failure again leaves the bar as it is (not drawn again under the owner's pointer)
    await p.ev(`window.__bar = document.querySelector('#flashes [data-key="data-load"]'); true`);
    await p.ev(READ);
    assert.equal(await p.ev('window.__bar.isConnected'), true, 'the same failure keeps its bar');
    // Retry starts a read of its own (the page's poll is 10 s away), which fails too: the same one bar
    const n = await p.ev('window.__ld.reads');
    await press('#flashes [data-key="data-load"] [data-fl="run"]');
    await soon(`window.__ld.reads > ${n}`, 'Retry reading again');
    await soon(`(${BARS}).length === 1 && (${BARS})[0].key === 'data-load' && (${BARS})[0].run === 'Retry'`, 'still one bar, Retry ready again');
    // the next good read clears it
    await p.ev('window.__ld.fail = 0; true');
    await press('#flashes [data-key="data-load"] [data-fl="run"]');
    await soon(`!!DATA && ${gone('data-load')}`, 'the flash cleared by the good read');
    assert.deepEqual(await p.ev(BARS), [], 'no bar left');
  });

  await t.test('flash load A2: a failed refresh shows a warning flash with Retry, cleared by the next good read', async () => {
    await p.ev("Object.assign(window.__ld, { fail: 0, stale: false, page: null }); true");
    await p.ev(READ);
    await soon('!!DATA', 'data drawn');
    await p.ev('window.__ld.fail = Infinity; true');
    await p.ev(READ);
    const e = await soon(one('data-load'), 'the refresh-failed flash');
    const at = await p.ev(shownAt);
    assert.equal(e.tone, 'warning');
    assert.equal(e.text, `Showing data from ${at}; refreshing failed.`);
    assert.equal(e.detail, 'The dashboard server is not answering. Restart it: node docs/devteam/scripts/devteam.mjs dashboard.', 'the hint, as it was');
    assert.equal(e.action, 'Retry');
    assert.equal(e.more, 'Failed to fetch');
    await p.ev('window.__ld.fail = 0; true');
    await p.ev(READ);
    await soon(gone('data-load'), 'cleared by the next good read');
  });

  await t.test('flash load A2: a stale answer shows a warning flash with the time of what is drawn; × hides it until fresh data lands, and a later stale answer shows it again', async () => {
    await p.ev("Object.assign(window.__ld, { fail: 0, stale: false, page: null }); true");
    await p.ev(READ);
    // a stale answer: the time of what is drawn, until fresh data lands
    await p.ev('window.__ld.stale = true; true');
    await p.ev(READ);
    const s = await soon(one('data-stale'), 'the stale flash');
    const at2 = await p.ev(`(() => { const a = new Date(DATA.generated_at); return a.toDateString() === new Date().toDateString() ? a.toLocaleTimeString() : a.toLocaleString(); })()`);
    assert.equal(s.tone, 'warning');
    assert.equal(s.text, `Showing data from ${at2}.`);
    assert.equal(s.detail, 'Newer data is taking a while to load; this page will update by itself.');
    // × hides it, and further stale answers don't bring it back
    await press('#flashes [data-key="data-stale"] [data-fl="x"]');
    await soon(gone('data-stale'), 'dismissed');
    await p.ev(READ);
    await p.ev(READ);
    assert.equal(await p.ev(gone('data-stale')), true, 'still hidden while the answers stay stale');
    // fresh data: unflash('data-stale'); then a later stale answer shows it again
    await p.ev('window.__ld.stale = false; true');
    await p.ev(READ);
    assert.equal(await p.ev(gone('data-stale')), true, 'nothing on fresh data');
    await p.ev('window.__ld.stale = true; true');
    await p.ev(READ);
    await soon(one('data-stale'), 'the stale flash again, on a later stale answer');
    await p.ev('window.__ld.stale = false; true');
    await p.ev(READ);
    await soon(gone('data-stale'), 'cleared by fresh data');
  });

  await t.test('flash load A3: render throwing shows an error flash with Retry and the error under Details, cleared by the next good draw', async () => {
    await p.ev("Object.assign(window.__ld, { fail: 0, stale: false, page: null }); true");
    await p.ev(READ);
    await p.ev("window.__render = true; Object.defineProperty(document.getElementById('title'), 'textContent', { set() { throw new Error('probe: the draw failed'); }, configurable: true }); true");
    await p.ev(READ);
    const e = await soon(one('data-draw'), 'the draw flash');
    assert.equal(e.tone, 'error');
    assert.equal(e.text, 'The data loaded but the page failed to draw it.');
    assert.equal(e.detail, 'Some sections may be blank or out of date. Please report this upstream with the error under Details.');
    assert.equal(e.action, 'Retry');
    assert.match(e.more, /probe: the draw failed/, 'the error, for Details');
    await p.ev(`window.__bar = document.querySelector('#flashes [data-key="data-draw"]'); true`);
    await p.ev(READ);
    assert.equal(await p.ev('window.__bar.isConnected'), true, 'the same error keeps its bar');
    await press('#flashes [data-key="data-draw"] [data-fl="more"]');
    await soon("(document.querySelector('#flashes .fl-more')?.textContent ?? '').includes('probe: the draw failed')", 'the error under Details');
    // no poll runs here (LD), so only Retry's own read can draw again
    await p.ev("delete document.getElementById('title').textContent; true");
    const n = await p.ev('window.__ld.reads');
    await press('#flashes [data-key="data-draw"] [data-fl="run"]');
    await soon(`window.__ld.reads > ${n}`, 'Retry reading again');
    await soon(gone('data-draw'), 'cleared by the next good draw');
    await soon('!!document.querySelector("#overview")?.textContent', 'drawn again');
  });

  await t.test('flash load A4: data held back while a field is focused shows the info flash "New data." with Refresh, which redraws and clears it, the field keeping focus', async () => {
    await p.ev("if (window.__render) delete document.getElementById('title').textContent; true");
    await p.ev("Object.assign(window.__ld, { fail: 0, stale: false, page: null }); true");
    await p.ev(READ);
    // held: a field focused, a read comes in, and it has waited long enough to say so
    await p.ev("(() => { const i = document.createElement('input'); i.id = 'ld-field'; document.querySelector('main').prepend(i); i.focus(); return true; })()");
    await p.type('abc');
    await p.ev('window.__d0 = DATA; true');
    await p.ev(READ);
    await soon('!!HELD', 'the read held');
    assert.equal(await p.ev(gone('data-held')), true, 'not said at once');
    await p.ev('(() => { const n = Date.now; Date.now = () => n() + 300000; return true; })()');
    await p.ev(READ);
    const h = await soon(one('data-held'), 'the New data flash');
    assert.equal(h.tone, 'info');
    assert.equal(h.text, 'New data.');
    assert.equal(h.action, 'Refresh');
    assert.equal(await p.ev('DATA === window.__d0'), true, 'not drawn yet');
    await press('#flashes [data-key="data-held"] [data-fl="run"]');
    await soon(`!HELD && ${gone('data-held')}`, 'drawn, and cleared');
    assert.equal(await p.ev('DATA !== window.__d0'), true, 'Refresh drew the held data');
    assert.equal(await p.ev("document.activeElement?.id"), 'ld-field', 'the field keeps focus');
    assert.equal(await p.ev("document.getElementById('ld-field').value"), 'abc');
    await p.ev("document.getElementById('ld-field').remove(); true");
  });

  await t.test('flash load A4: a changed x-devteam-page shows an info flash with Reload, which reloads (words in a box, so the tab waits: kit-1537)', async () => {
    await p.ev("if (window.__render) delete document.getElementById('title').textContent; true");
    // nothing held from the check before (a field it left focused would hold every read)
    await p.ev("document.getElementById('ld-field')?.remove(); if (HELD) drawOrHold(HELD, true); true");
    await p.ev(fresh);
    await p.ev(READ);
    // words typed in a textarea hold the tab's own reload (kit-1537), so the flash stays for Reload; blurred, and
    // in no drafts entry, so the textarea's words are all that holds it
    await p.ev("(() => { const a = document.createElement('textarea'); a.id = 'ld-words'; document.querySelector('main').prepend(a); a.focus(); return true; })()");
    await p.type('unsent');
    await p.ev("document.getElementById('ld-words').blur(); true");
    // a newer page: the flash, and Reload reloads
    await p.ev(newer);
    await stays('words in a textarea');
    const u = await p.ev(one('page-updated'));
    assert.equal(u.tone, 'info');
    assert.equal(u.text, 'The dashboard was updated since this tab opened, so some of what you see may be out of date.');
    assert.equal(u.action, 'Reload');
    await press('#flashes [data-key="page-updated"] [data-fl="run"]');
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the page reloaded');
    assert.equal(await p.ev(gone('page-updated')), true, 'a fresh tab says nothing');
  });

  // kit-1537: an updated page reloads a tab with nothing unsent by itself. The Inbox card's note is the box.
  const card = `document.querySelector('#questions [data-qcard="${Q}"]')`;
  const note = `${card}?.querySelector('textarea[data-q]')`;
  // the Inbox's note, the panel at rest, focused for typing
  const typeIn = async (words) => {
    await soon(`!!${note}?.getClientRects().length && document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'`, 'the Inbox panel at rest');
    await p.ev(`${note}.focus(); true`);
    await soon(`document.activeElement === ${note}`, 'the note focused');
    await p.type(words);
    await soon(`${note}.value.endsWith(${JSON.stringify(words)})`, 'the words typed');
  };
  // one step's hold given up and the next one's taken in one evaluation, so the tab is never left with nothing unsent between them
  const swap = (js) => p.ev(`(() => { ${js}; return true; })()`);
  let h0 = null;

  await t.test('reload R1: with nothing unsent, rewriting the served index.html reloads the tab by itself into the new page, keeping its hash', async () => {
    await p.ev(`location.hash = '#overview?th=inbox&i=${Q}'; true`);
    await soon(`!!${note}?.getClientRects().length`, 'the Inbox card and its empty note');
    h0 = await p.ev('location.hash');
    await p.ev(fresh);
    await p.ev(READ);
    // the server's own page changes (S2): one comment more in the fixture's index.html
    const served = path.join(root, 'docs/devteam/apps/dashboard/index.html');
    fs.appendFileSync(served, '\n<!-- kit-1537 R1 -->\n');
    const sha = crypto.createHash('sha256').update(fs.readFileSync(served)).digest('hex').slice(0, 16);
    await p.ev("window.__before = 1; void load({ force: true }); true");
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded by itself');
    assert.equal(await p.ev("new XMLSerializer().serializeToString(document).includes('kit-1537 R1')"), true, 'the new page is the new file');
    assert.equal(await p.ev('location.hash'), h0, 'the hash kept');
    assert.equal(await p.ev(gone('page-updated')), true, 'the new page says nothing');
    assert.equal(await p.ev('PAGE_VERSION'), sha, 'the new page\'s version is the new file\'s');
  });

  await t.test('reload R2: words typed in the Inbox note hold the tab and the flash; so, each alone, does a focused empty box, words or a secret (words or a file) kept for a box not drawn, a secret\'s file chosen in its input, and a save, a send or a terminal answer on its way', async () => {
    await soon(`!!${note}`, 'the note');
    await p.ev(fresh);
    await typeIn('not sent yet');
    await p.ev(newer);
    await stays('words in the note');
    assert.equal(await p.ev(`${note}.value`), 'not sent yet', 'the words still in the note');
    // the note emptied, still focused: the focus alone
    await swap(`const t = ${note}; t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true }))`);
    await soon(`!String(drafts['${Q}'] ?? '').trim() && document.activeElement === ${note}`, 'the note empty and focused');
    await stays('a focused empty box');
    // words kept for a box not drawn (an Inbox card off the page keeps its note in drafts): no textarea holds them
    await swap(`drafts['q-not-drawn'] = 'kept words'; ${note}.blur()`);
    await soon(`document.activeElement === document.body && ![...document.querySelectorAll('textarea')].some((t) => t.value.trim())`, 'nothing focused, no box holds words');
    await stays('words kept for a box not drawn');
    await swap("SECRET_DRAFTS.set('q-not-drawn:TOKEN', 'kept secret'); delete drafts['q-not-drawn']");
    await stays('a secret kept for a box not drawn');
    await swap("SECRET_DRAFTS.set('q-not-drawn:TOKEN', new File(['s3cret'], 'token.txt'))");
    await stays('a secret chosen as a file');
    // a secret's file chosen in its input, drawn (input[type=file][data-secret]) and not yet kept
    await swap("const i = document.createElement('input'); i.type = 'file'; i.dataset.secret = 'probe-file'; i.hidden = true; const dt = new DataTransfer(); dt.items.add(new File(['s3cret'], 'token.txt')); i.files = dt.files; document.querySelector('main').append(i); SECRET_DRAFTS.delete('q-not-drawn:TOKEN')");
    await stays('a secret\'s file chosen in its input');
    // a save, then a send, on its way; a reload under a save would ask before leaving, so the question is off here
    await swap("window.__noLeaveAsk = true; SAVING++; document.querySelector('input[data-secret=\"probe-file\"]').remove()");
    await stays('a save on its way');
    await swap('SENDING++; SAVING--');
    await stays('a send on its way');
    await swap('ASK.busy = true; SENDING--');
    await stays('a terminal question\'s answer on its way');
    // words again before the answer ends, so R3 starts with the tab held
    await swap("drafts['q-not-drawn'] = 'kept words'; ASK.busy = false; window.__noLeaveAsk = false");
  });

  await t.test('reload R3: a file in the box, with no words, keeps the tab and the flash', async () => {
    await p.ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File(['hello'], 'notes.txt', { type: 'text/plain' })); const el = ${note}; for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); return true; })()`);
    await soon(`ATTACH.get('q:${Q}')?.length === 1 && ATTACH.get('q:${Q}')[0].state === 'ok'`, 'the file uploaded, a pill in the box');
    // R2's kept words go only now, with the pill in
    await swap("delete drafts['q-not-drawn']; document.activeElement?.blur()");
    await stays('a file and no words');
  });

  await t.test('reload R4: once the answer with its file is sent, every box is empty and its toast has gone, the tab reloads by itself, still on the Inbox', async () => {
    await typeIn('sent now');
    // what the tab showed as it unloaded
    await p.ev("addEventListener('pagehide', () => sessionStorage.setItem('ld-toast', toastState().current() ? 'showing' : 'none')); true");
    await p.ev(`(() => { const c = ${card}; c.querySelector('input[data-pick][value="Yes"]').click(); c.querySelector('[data-answer]').click(); return true; })()`);
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded once the answer was sent');
    assert.equal(await p.ev("sessionStorage.getItem('ld-toast')"), 'none', 'the tab waited for the Answered toast to leave');
    // the answered card's i= leaves the hash as the card goes (the router); the exact hash kept is R1's
    assert.equal(await p.ev("location.hash.startsWith('#overview?th=inbox')"), true, 'still on the Inbox');
    assert.equal(await p.ev(`(DATA.questions ?? []).some((q) => q.id === '${Q}')`), false, 'the answer reached the server before the reload');
  });

  await t.test('reload R5: a flash that says work wasn\'t kept, the Library viewer framing a page, or a page the server can\'t serve yet hold the tab; a state warning and an image in the viewer don\'t, and once nothing holds it reloads', async () => {
    await p.ev(fresh);
    await p.ev(READ);
    // a refusal's "Not saved" (press:<key>), sticky, with nothing in any box
    await swap("flash({ key: 'press:probe', tone: 'error', clears: 'sticky', text: 'Not saved: the probe was refused' })");
    await p.ev(newer);
    await stays('a refusal\'s flash');
    await swap("flash({ key: 'review-disk', tone: 'warning', clears: 'fix', text: 'Your progress is not on disk: probe' }); unflash('press:probe')");
    await stays('the review page\'s progress not on disk');
    await swap("flash({ key: 'ask', tone: 'error', clears: 'sticky', text: 'The dashboard did not answer; look at the terminal before trying again.' }); unflash('review-disk')");
    await stays('a terminal answer\'s refusal');
    await swap("flash({ key: 'data-load', tone: 'warning', clears: 'fix', text: 'Showing data from probe; refreshing failed.' }); unflash('ask')");
    await stays('the data not loading');
    // the Library's viewer open over an artifact
    await swap("window.__av = AV; AV = { at: 'main', slug: 'probe' }; unflash('data-load')");
    await stays('the viewer framing a page');
    // the page itself not served (a server restarting): GET of this page fails; meanwhile a state warning
    // (an unpriced model's, say) and an image in the viewer come up, neither of which holds
    await swap("window.__ld.pageDown = true; AV = { upload: '/probe.png' }; flash({ key: 'unpriced', tone: 'warning', clears: 'fix', text: 'A model has no price: probe' })");
    await stays('the page not served');
    await p.ev('window.__ld.pageDown = false; true');
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded once nothing held it (a state warning and an image in the viewer don\'t)');
  });

  await t.test('reload R6: a tab that reloaded itself three times in ten minutes stays, with the flash; once they are ten minutes old it reloads', async () => {
    await p.ev(fresh);
    await p.ev(READ);
    await p.ev("sessionStorage.setItem('devteam-auto-reloads', JSON.stringify([Date.now(), Date.now(), Date.now()])); true");
    await p.ev(newer);
    await stays('three reloads already');
    // the three aged past ten minutes: it reloads
    await p.ev("sessionStorage.setItem('devteam-auto-reloads', JSON.stringify([1, 2, 3].map((k) => Date.now() - 600000 - k * 1000))); true");
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded once under the cap');
  });

  await t.test('reload R8: an empty box focused in a window without focus, or in a hidden tab, doesn\'t hold the tab; a flash dismissed while the page is asked for does', async () => {
    await p.ev(fresh);
    await p.ev(READ);
    // the owner left the window with the cursor in an empty box (a composer the page focused itself)
    await p.ev("(() => { const a = document.createElement('textarea'); a.id = 'ld-empty'; document.querySelector('main').prepend(a); a.focus(); document.hasFocus = () => false; return true; })()");
    await p.ev(newer);
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded with only an empty box focused in a window without focus');
    // the same in a tab the owner switched away from (hidden), its window still focused
    await p.ev(fresh);
    await p.ev(READ);
    await p.ev("(() => { const a = document.createElement('textarea'); a.id = 'ld-empty'; document.querySelector('main').prepend(a); a.focus(); document.hasFocus = () => true; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); return true; })()");
    await p.ev(newer);
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the tab reloaded with only an empty box focused in a hidden tab');
    // the page asked for and held; the flash dismissed meanwhile: no reload once the server answers
    await p.ev(fresh);
    await p.ev(READ);
    await p.ev('window.__ld.pageHold = true; true');
    await p.ev(newer);
    await soon('window.__ld.pageAsked', 'the page asked for');
    await p.ev("flashState().dismiss('page-updated'); window.__ld.pageHold = false; window.__ld.release(); true");
    const n = await p.ev('window.__checks');
    await soon(`window.__before !== 1 || window.__checks >= ${n + 2}`, 'two checks after the dismissal');
    assert.equal(await p.ev('window.__before'), 1, 'dismissed while the page was asked for: the tab did not reload');
  });

  await t.test('reload R7: a viewer tab never reloads by itself', async () => {
    await p.send('Page.navigate', { url: `${url}view/artifact/no-such-art` });
    await soon('document.readyState === "complete" && !!VIEWER && typeof window.flash === "function"', 'the viewer tab');
    // nothing in a viewer tab checks, so there is no check to count: this waits 5 s, five of another tab's checks
    await p.ev("sessionStorage.removeItem('devteam-auto-reloads'); window.__before = 1; flash({ key: 'page-updated', tone: 'info', clears: 'sticky', text: 'The dashboard was updated since this tab opened, so some of what you see may be out of date.' }); true");
    await new Promise((r) => setTimeout(r, 5000));
    assert.equal(await p.ev('window.__before'), 1, 'a viewer tab: the tab did not reload');
  });
});
