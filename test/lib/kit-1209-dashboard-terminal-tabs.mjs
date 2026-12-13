// kit-1209: test/dashboard-terminal-tabs.test.mjs's shared code, for its files (test/dashboard-terminal-tabs.test.mjs, test/dashboard-terminal-tabs.poll.test.mjs, test/dashboard-terminal-tabs.states.test.mjs, test/dashboard-terminal-tabs.layout.test.mjs, test/dashboard-terminal-tabs.history.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: its listed chunks, exported.
import http from 'node:http';
import assert from 'node:assert/strict';
import { threadsFixture, dashboardOnFreePort } from './kit.mjs';
import { cleanup, openChrome } from './chrome.mjs';
import { startTermFake } from '../fixtures/term-fake.mjs';

// The panel open and done sliding; the measure's options as dashboard-measure.test.mjs gives them for the panel
// (THREADS_OPTS: the panel is an overlay the page's own checks leave out; its own text is judged)
export const PANEL_AT_REST = "document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The front: one origin for the page (the dashboard's) and the terminal routes (the fake's). Host and Origin are
// rewritten to the server each request goes to, so the fake's own guards see a same-origin request; Sec-Fetch-Site
// is passed as the browser sent it (or dropped, with hooks.noFetchSite). log: every /api/term/* request with its
// start and end times and its body; hooks.delay(path) holds an answer that many ms, or until the promise it gives
// settles; hooks.rewrite(path, json) changes
// a JSON answer; hooks.answer(path) gives { status, json, ms? } to answer in the fake's place (held ms first). /__hub (on localhost, another origin) is a page that frames the dashboard, as the hub does.
export async function front(dashPort, fake) {
  const log = [];
  const hooks = { delay: () => 0, rewrite: null, noFetchSite: false, answer: () => null };
  let port = 0;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/__hub') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(`<!doctype html><iframe id="f" src="http://127.0.0.1:${port}/${decodeURIComponent(u.searchParams.get('h') || '')}" style="width:1400px;height:860px;border:0"></iframe>`);
    }
    const term = u.pathname.startsWith('/api/term/');
    const to = term ? fake.port : dashPort;
    const headers = { ...req.headers, host: `127.0.0.1:${to}` };
    if (headers.origin === `http://127.0.0.1:${port}`) headers.origin = `http://127.0.0.1:${to}`;
    if (term && hooks.noFetchSite) delete headers['sec-fetch-site'];
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const body = Buffer.concat(chunks);
      const entry = term ? { method: req.method, path: u.pathname, start: Date.now(), end: null, status: null, body: body.length ? body.toString('utf8') : null } : null;
      if (entry) log.push(entry);
      const own = term ? hooks.answer(u.pathname) : null;
      if (own?.ms) await sleep(own.ms);
      if (own) { entry.end = Date.now(); entry.status = own.status; res.writeHead(own.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify(own.json)); }
      const up = http.request({ host: '127.0.0.1', port: to, path: req.url, method: req.method, headers }, async (r) => {
        const got = [];
        r.on('data', (c) => got.push(c));
        r.on('end', async () => {
          let out = Buffer.concat(got);
          const h = { ...r.headers };
          delete h['content-length'];
          delete h['transfer-encoding'];
          // the page's own policy lets only itself and the machine's hub frame it: the test's hub is neither
          if (!term && h['content-security-policy']) h['content-security-policy'] = String(h['content-security-policy']).replace(/frame-ancestors[^;]*/, `frame-ancestors 'self' http://localhost:${port}`);
          if (term && hooks.rewrite && /json/.test(h['content-type'] || '') && out.length) {
            try { out = Buffer.from(JSON.stringify(hooks.rewrite(u.pathname, JSON.parse(out.toString('utf8'))))); } catch {}
          }
          const wait = term ? hooks.delay(u.pathname) : 0;
          if (wait) await (typeof wait === 'number' ? sleep(wait) : wait);
          if (entry) { entry.end = Date.now(); entry.status = r.statusCode; }
          res.writeHead(r.statusCode, h);
          res.end(out);
        });
      });
      up.on('error', () => { if (!res.headersSent) { res.writeHead(502); res.end(); } });
      up.end(body);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  return { port, url: `http://127.0.0.1:${port}`, log, hooks, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); }) };
}

// A wait on a condition in the page: an evaluation that throws is "not yet".
export const soonIn = (p, ms = 20000) => async (expr, what) => {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await p.ev(expr); err = null; } catch (e) { err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
    await sleep(50);
  }
};

// One fixture's dashboard and one Chrome for the file (each test reads only; a test's own front is its own origin,
// so its storage is its own); each test gets its own fake, front and tab.
export let shared = null;
export const base = () => (shared ??= (async () => {
  const F = threadsFixture('term');
  // two threads for the router's checks: one shown in the panel (no subject), one on its subject's page (a goal)
  F.owner(['thread', 'new', 'Where do we start?']);
  F.owner(['thread', 'new', 'About this goal', '--subject', JSON.stringify({ kind: 'item', ref: `goal:${F.goal}` })]);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const chrome = await openChrome();
  return { F, dash, port, chrome };
})());

// The fake, the front, and a Chrome tab at 1440x900 on hash (or a path), its page and threads read, and an open
// panel done sliding (a click on a moving panel misses).
export async function open(t, { fake: fo = {}, hash = '#overview', path = '/', setup = null, size = [1440, 900], ready = true } = {}) {
  const later = cleanup(t);
  const { port, chrome } = await base();
  const fake = await startTermFake(fo);
  later(() => fake.close());
  const fr = await front(port, fake);
  later(() => fr.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Network.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  // a port the OS gives out again is the same origin: a last test's remembered panel (thRemember) or Wide would carry over
  await p.send('Storage.clearDataForOrigin', { origin: new URL(fr.url).origin, storageTypes: 'local_storage' });
  if (setup) await setup(p, fr, fake);
  await p.send('Page.navigate', { url: `${fr.url}${path}${hash}` });
  const soon = soonIn(p);
  if (ready) await soon('document.readyState === "complete" && typeof DATA === "object" && DATA !== null && TL.have > 0', 'the page and its threads read');
  if (ready && /[?&]th=/.test(hash)) await soon(PANEL_AT_REST, 'the panel open and at rest');
  const term = (re) => fr.log.filter((e) => re.test(e.path));
  const posts = (w = 'supervisor') => fr.log.filter((e) => e.method === 'POST' && e.path === `/api/term/${w}/keys`).map((e) => JSON.parse(e.body));
  return { p, fake, fr, soon, term, posts, url: fr.url };
}
// The tab's screen focused (a click in it), so keys go to xterm.
export async function focusScreen(R, w = 'supervisor') {
  await R.soon(`!!document.querySelector('.term-box[data-term="${w}"] .xterm-helper-textarea')`, 'xterm drawn');
  await R.p.click(`.term-box[data-term="${w}"] .term-screen`);
  await R.soon(`document.activeElement?.classList.contains('xterm-helper-textarea')`, 'the screen focused');
}
export const screenText = (w = 'supervisor') => `[...document.querySelectorAll('.term-box[data-term="${w}"] .xterm-rows > div')].map((d) => d.textContent).join('\\n')`;
// A paste into the focused screen, as the browser fires it.
export const pasteIn = (text) => `(() => { const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true; })()`;
export const hex = (s) => Buffer.from(s, 'latin1').toString('hex');
// kit-712 (dashboard-shell@4): the panel's tabs are Inbox | Terminal. Supervisor and Shell are Terminal's sub bar
// (#th-pane .tabbar.sub), Threads a button of the Inbox filter (#th-pane .seg). The tests reach them as the owner
// does: the top tab, then the sub bar's tab or the filter's button; what each test then asserts is as before.
export const SUB = (w) => `#th-pane .tabbar.sub [data-tab="${w}"]`;
export async function pickTerm(R, w) {
  await R.p.click('#th-tabs [data-tab="terminal"]');
  await R.soon(`!!document.querySelector(${JSON.stringify(SUB(w))})`, `Terminal's sub bar, with ${w}`);
  await R.p.click(SUB(w));
  await R.soon(`TH.th === ${JSON.stringify(w)}`, `${w} chosen`);
}
export async function pickThreads(R) {
  await R.p.click('#th-tabs [data-tab="inbox"]');
  await R.soon(`!!document.querySelector('#th-pane .seg [data-thf="threads"]')`, 'the Inbox filter');
  await R.p.click('#th-pane .seg [data-thf="threads"]');
  await R.soon(`TH.th === 'threads'`, 'the Threads filter chosen');
}

