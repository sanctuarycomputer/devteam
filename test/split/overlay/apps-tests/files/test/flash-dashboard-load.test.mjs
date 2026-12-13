// The dashboard's own load, draw, stale, updated and held messages, as flashes (kit-731, flash@1,
// test/contracts/flash.md): A1-A4. The old #banner, #updated, #held, .stale-note and the sidebar's
// #err text are gone from index.html; so are the .banner rules and the review pane's #rv-link (kit-735; kit-1539 here).
// One scratch dashboard in headless Chrome. The page's /api/data reads go through a hook (LD below)
// that can fail them, or mark them stale or from another page version, as the server would.
// Ports: +21/+22 (pinned)
//
// Ported to the apps (kit-1450): "index.html" is now the dashboard app's sources for that page: src() is the .ts and
// .tsx of apps/dashboard/src/** but views/canvas/** and views/design-system/** (pages of their own, with their own
// #banner) and shared/ui/** (the design system's specimens, which show the old banners), joined, with JSX's className=
// read as class=; css() is the .css of the same files. Two hooks are keyed on what the built app does: the poll is stopped by its function (window.load,
// the function views/data/boot.ts passes to setInterval), since the build minifies its name; and A3's draw failure is
// raised by render's first write (#title's textContent, an own setter deleted after), since drawOrHold calls its
// imported render, not window.render. Every assert is main's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
const LD = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f === window.load && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const f0 = window.fetch;
  const S = window.__ld = { fail: sessionStorage.getItem('ld-fail') === '1' ? Infinity : 0, page: null, stale: false, reads: 0 };
  sessionStorage.removeItem('ld-fail');
  window.fetch = async (u, o) => {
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
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 21), DEVTEAM_PORT_BASE: String(PORTS + 22), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-load');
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

  await t.test('flash load A4: a changed x-devteam-page shows an info flash with Reload, which reloads', async () => {
    await p.ev("if (window.__render) delete document.getElementById('title').textContent; true");
    // nothing held from the check before (a field it left focused would hold every read)
    await p.ev("document.getElementById('ld-field')?.remove(); if (HELD) drawOrHold(HELD, true); true");
    await p.ev("Object.assign(window.__ld, { fail: 0, stale: false, page: null }); true");
    await p.ev(READ);
    // a newer page: Reload reloads
    await p.ev("window.__ld.page = 'a-newer-page'; true");
    await p.ev(READ);
    const u = await soon(one('page-updated'), 'the updated flash');
    assert.equal(u.tone, 'info');
    assert.equal(u.text, 'The dashboard was updated since this tab opened, so some of what you see may be out of date.');
    assert.equal(u.action, 'Reload');
    await p.ev('window.__before = 1; true');
    await press('#flashes [data-key="page-updated"] [data-fl="run"]');
    await soon('window.__before === undefined && document.readyState === "complete" && !!DATA', 'the page reloaded');
    assert.equal(await p.ev(gone('page-updated')), true, 'a fresh tab says nothing');
  });
});
