#!/usr/bin/env node
// The dev links chain in a real browser: Chrome over the DevTools protocol against a real dashboard,
// a real Vite app, (between them) the thread layer, and (the second half) a real gateway on
// *.localhost, with its preview lens and the owner's view of a public page, first against a stand-in
// instance and then against this dashboard's own viewer. Run by hand (needs Chrome
// and npm's network once; not in CI). Node 22+. The dashboard and the hub serve the built apps, so build them first, as
// CI does: for each <app> of hub and dashboard, npm ci && npm run build in apps/<app>, then from the kit's root
//   mkdir -p docs/devteam/apps; rm -rf docs/devteam/apps/<app>; mv apps/<app>/out docs/devteam/apps/<app>
// (an old build left there would be what is tested). One full run at a time.
//   node test/browser/dev-links.mjs [--only threads]
// A synthetic test can't show what a popup, the hub's sandboxed frame, a clipboard or an HMR socket
// does: this drives them with real input events.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from '../lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const kit = path.resolve(here, '..', '..', 'docs', 'devteam');
const CHROMES = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'chromium'];
const chromeBin = CHROMES.find((c) => { try { return spawnSync(c, ['--version'], { stdio: 'ignore', timeout: 30000 }).status === 0; } catch { return false; } });
if (!chromeBin) { console.log('no Chrome here; skipped'); process.exit(0); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 45000) {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try { last = await f(); if (last) return last; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}${last instanceof Error ? `: ${last.message}` : ''}`);
    await sleep(150);
  }
}
const say = (s) => console.log(s);
const stepOk = (s) => say(`ok   ${s}`);
const freePort = () => new Promise((resolve, reject) => { const v = net.createServer(); v.on('error', reject); v.listen(0, '127.0.0.1', () => { const { port } = v.address(); v.close(() => resolve(port)); }); });
// A block of ports nothing holds, away from the machine's real hub and instance block.
async function portBlock(n) {
  for (let i = 0; i < 40; i++) {
    const base = 26000 + Math.floor(Math.random() * 4000);
    const free = await Promise.all(Array.from({ length: n }, (_, k) => new Promise((resolve) => { const v = net.createServer(); v.once('error', () => resolve(false)); v.listen(base + k, '127.0.0.1', () => v.close(() => resolve(true))); })));
    if (free.every(Boolean)) return base;
  }
  throw new Error('no free block of ports');
}

// ===== the DevTools protocol, over Node's global WebSocket =====
class Cdp {
  constructor(url) { this.url = url; this.seq = 0; this.waits = new Map(); this.sessions = new Map(); this.urls = new Map(); this.listeners = []; }
  open() { return new Promise((resolve, reject) => { const ws = new WebSocket(this.url); ws.onopen = () => { this.ws = ws; resolve(this); }; ws.onerror = (e) => reject(e.error ?? new Error('cdp socket')); ws.onmessage = (m) => this.incoming(JSON.parse(m.data)); }); }
  send(method, params = {}, sessionId) {
    const id = ++this.seq;
    const msg = JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) });
    return new Promise((resolve, reject) => {
      this.waits.set(id, { resolve, reject, method });
      this.ws.send(msg);
    });
  }
  incoming(m) {
    if (m.id && this.waits.has(m.id)) {
      const w = this.waits.get(m.id);
      this.waits.delete(m.id);
      return m.error ? w.reject(new Error(`${w.method}: ${m.error.message}`)) : w.resolve(m.result);
    }
    for (const l of this.listeners) l(m);
    return undefined;
  }
  on(fn) { this.listeners.push(fn); }
}

class Browser {
  async start(userDir) {
    this.proc = spawn(chromeBin, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    const wsUrl = await new Promise((resolve, reject) => {
      this.proc.stderr.on('data', (b) => { err += b; const m = /DevTools listening on (ws:\S+)/.exec(err); if (m) resolve(m[1]); });
      this.proc.on('exit', (c) => reject(new Error(`chrome exited ${c}: ${err}`)));
    });
    this.cdp = await new Cdp(wsUrl).open();
    this.sessions = new Map(); // sessionId -> { targetId, type, sockets: [] }
    this.cdp.on((m) => this.event(m));
    await this.cdp.send('Target.setDiscoverTargets', { discover: true });
    await this.cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    return this;
  }
  event(m) {
    if (m.method === 'Target.attachedToTarget') return this.attached(m.params);
    if (m.method === 'Target.targetInfoChanged' || m.method === 'Target.targetCreated') { for (const s of this.sessions.values()) if (s.targetId === m.params.targetInfo.targetId) s.url = m.params.targetInfo.url; return undefined; }
    if (m.method === 'Target.detachedFromTarget') { this.sessions.delete(m.params.sessionId); return undefined; }
    const s = m.sessionId ? this.sessions.get(m.sessionId) : null;
    if (!s) return undefined;
    if (m.method === 'Network.webSocketCreated') s.sockets.push({ url: m.params.url, requestId: m.params.requestId, status: null, frames: [] });
    if (m.method === 'Network.webSocketHandshakeResponseReceived') { const w = s.sockets.find((x) => x.requestId === m.params.requestId); if (w) w.status = m.params.response.status; }
    if (m.method === 'Network.webSocketFrameReceived') { const w = s.sockets.find((x) => x.requestId === m.params.requestId); if (w) w.frames.push(m.params.response.payloadData); }
    if (m.method === 'Network.requestWillBeSent') { s.requests.push(m.params.request.url); s.urls.set(m.params.requestId, m.params.request.url); }
    if (m.method === 'Network.loadingFailed') s.failed.push({ url: s.urls.get(m.params.requestId), blockedReason: m.params.blockedReason ?? null, errorText: m.params.errorText });
    if (m.method === 'Network.loadingFinished') s.bytes += m.params.encodedDataLength;
    if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) { s.url = m.params.frame.url; s.navigations += 1; }
    // each frame's page's own world, for evalMain
    if (m.method === 'Runtime.executionContextCreated' && m.params.context.auxData?.isDefault) s.worlds.set(m.params.context.auxData.frameId, m.params.context.id);
    if (m.method === 'Runtime.executionContextDestroyed') for (const [k, v] of s.worlds) if (v === m.params.executionContextId) s.worlds.delete(k);
    if (m.method === 'Runtime.executionContextsCleared') s.worlds.clear();
    return undefined;
  }
  async attached({ sessionId, targetInfo, waitingForDebugger }) {
    const s = { sessionId, targetId: targetInfo.targetId, type: targetInfo.type, url: targetInfo.url, sockets: [], requests: [], urls: new Map(), failed: [], navigations: 0, bytes: 0, worlds: new Map() };
    this.sessions.set(sessionId, s);
    const c = this.cdp;
    if (['page', 'iframe'].includes(targetInfo.type)) {
      // sent in order and not awaited: a target waiting for the debugger answers some only once it runs
      for (const [m, p] of [['Network.enable', {}], ['Page.enable', {}], ['Runtime.enable', {}], ['Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }]]) c.send(m, p, sessionId).catch(() => {});
    }
    if (waitingForDebugger) c.send('Runtime.runIfWaitingForDebugger', {}, sessionId).catch(() => {});
  }
  pages() { return [...this.sessions.values()].filter((s) => s.type === 'page'); }
  async newPage(url) {
    const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
    const s = await until(() => [...this.sessions.values()].find((x) => x.targetId === targetId), 'a session for the new tab');
    await this.cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, s.sessionId).catch(() => {});
    if (url) await this.navigate(s, url);
    return s;
  }
  async navigate(s, url) {
    const before = s.navigations;
    await this.cdp.send('Page.navigate', { url }, s.sessionId);
    await until(() => s.navigations > before, `the tab to navigate to ${url}`);
  }
  // A session's frame tree, or null: a target that never answers (one left waiting as a popup closed
  // under it) is passed over after 2 s, never waited on forever.
  async treeOf(s) {
    let t;
    try { return await Promise.race([this.cdp.send('Page.getFrameTree', {}, s.sessionId), new Promise((r) => { t = setTimeout(() => r(null), 2000); })]); } catch { return null; } finally { clearTimeout(t); }
  }
  // The frame (in any session) whose URL starts with prefix, or the session's main frame.
  async frameWhere(prefix) {
    const walk = (t, out) => { out.push(t.frame); for (const c of t.childFrames ?? []) walk(c, out); return out; };
    for (const s of this.sessions.values()) {
      if (!['page', 'iframe'].includes(s.type)) continue;
      const tree = await this.treeOf(s);
      if (!tree) continue;
      const f = walk(tree.frameTree, []).find((x) => x.url.startsWith(prefix));
      if (f) return { session: s, frameId: f.id, url: f.url };
    }
    return null;
  }
  async evalIn(prefix, expression) {
    const f = await this.frameWhere(prefix);
    if (!f) throw new Error(`no frame ${prefix}`);
    return this.evalFrame(f, expression);
  }
  async evalFrame(f, expression) {
    const { executionContextId } = await this.cdp.send('Page.createIsolatedWorld', { frameId: f.frameId, worldName: 'dt', grantUniveralAccess: true }, f.session.sessionId);
    const r = await this.cdp.send('Runtime.evaluate', { expression, contextId: executionContextId, awaitPromise: true, returnByValue: true }, f.session.sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  // In the page's own world, where its scripts' globals are (an isolated world sees only the DOM);
  // gesture: as if inside the user's click, so a window.open isn't blocked.
  async evalMain(prefix, expression, { gesture = false } = {}) {
    const f = await this.frameWhere(prefix);
    if (!f) throw new Error(`no frame ${prefix}`);
    const s = [f.session, ...this.sessions.values()].find((x) => x.worlds?.has(f.frameId));
    if (!s) throw new Error(`no page world yet in ${prefix}`);
    const r = await this.cdp.send('Runtime.evaluate', { expression, contextId: s.worlds.get(f.frameId), awaitPromise: true, returnByValue: true, userGesture: gesture }, s.sessionId);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  // A frame the browser refused to load (its error page in place), by the URL it was asked for.
  async refusedFrame(pred) {
    const walk = (t, out) => { out.push(t.frame); for (const c of t.childFrames ?? []) walk(c, out); return out; };
    for (const s of this.sessions.values()) {
      if (!['page', 'iframe'].includes(s.type)) continue;
      const tree = await this.treeOf(s);
      if (!tree) continue;
      const f = walk(tree.frameTree, []).find((x) => x.unreachableUrl && pred(x.unreachableUrl));
      // why it failed: Chrome reports a frame-ancestors block as ERR_BLOCKED_BY_RESPONSE (blockedReason
      // "other"; "csp" for some builds), so a refusal is that, never a refused connection or a 404
      if (f) { const why = s.failed.find((x) => x.url === f.unreachableUrl); return why && why.blockedReason !== 'csp' && why.errorText !== 'net::ERR_BLOCKED_BY_RESPONSE' ? null : f; }
    }
    return null;
  }
  // A real click at a real place on the screen, so a popup and a clipboard write count as the user's. Made once the
  // element is shown and stands still: one just drawn can move as its card settles, and the press would land beside it.
  async click(pagePrefix, framePrefix, selector) {
    const page = this.pages().find((s) => (s.url ?? '').startsWith(pagePrefix));
    assert.ok(page, `a tab at ${pagePrefix}`);
    await this.cdp.send('Page.bringToFront', {}, page.sessionId).catch(() => {});
    const at = () => this.evalIn(framePrefix, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('no ' + ${JSON.stringify(selector)}); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); if (!r.width || !r.height) throw new Error('not shown: ' + ${JSON.stringify(selector)}); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    let rect = await at();
    await until(async () => { const was = rect; await sleep(200); rect = await at(); return rect.x === was.x && rect.y === was.y; }, `${selector} to stand still`, 10000);
    let ox = 0; let oy = 0;
    if (framePrefix !== pagePrefix) {
      const off = await this.evalIn(pagePrefix, `(() => { const f = [...document.querySelectorAll('iframe')].find((x) => !x.hidden && x.src.startsWith(${JSON.stringify(framePrefix)})); if (!f) throw new Error('no iframe'); const r = f.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
      ox = off.x; oy = off.y;
    }
    const x = rect.x + ox;
    const y = rect.y + oy;
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }, page.sessionId);
  }
  // What is on the clipboard: read from a tab of its own at url, top level (the hub's frame allows
  // writing only), with the permission granted to that origin.
  async readClipboard(url) {
    await this.cdp.send('Browser.grantPermissions', { origin: new URL(url).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
    const tab = await this.newPage(url);
    await this.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
    const f = { session: tab, frameId: (await this.cdp.send('Page.getFrameTree', {}, tab.sessionId)).frameTree.frame.id };
    const text = await this.evalFrame(f, 'navigator.clipboard.readText()');
    await this.cdp.send('Target.closeTarget', { targetId: tab.targetId });
    return text;
  }
  // Real input on a tab, at a point in its main frame, with modifiers (8 is Shift).
  async mouseAt(page, x, y, modifiers = 0, click = false) {
    for (const type of click ? ['mouseMoved', 'mousePressed', 'mouseReleased'] : ['mouseMoved']) await this.cdp.send('Input.dispatchMouseEvent', { type, x, y, modifiers, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }, page.sessionId);
  }
  async shift(page, down) { await this.cdp.send('Input.dispatchKeyEvent', { type: down ? 'rawKeyDown' : 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: down ? 8 : 0 }, page.sessionId); }
  async typeIn(page, text) { await this.cdp.send('Input.insertText', { text }, page.sessionId); }
  // Cmd+Enter on a Mac, Ctrl+Enter elsewhere (modifiers 4, 2): what sends the dashboard's and the hub's thread box
  // (kit-711, kit-721; Enter and Shift+Enter are new lines there). Chrome reports this machine's platform.
  async enter(page) { for (const type of ['keyDown', 'keyUp']) await this.cdp.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: process.platform === 'darwin' ? 4 : 2 }, page.sessionId); }
  // Ask Chrome to quit, wait up to 5 s for it, then SIGKILL: a Chrome that ignores SIGTERM can't hang the cleanup.
  async kill() {
    const p = this.proc;
    if (!p || p.exitCode !== null || p.signalCode) return;
    const gone = new Promise((r) => p.once('exit', r));
    try { p.kill('SIGTERM'); } catch {}
    let t;
    await Promise.race([gone, new Promise((r) => { t = setTimeout(r, 5000); })]);
    clearTimeout(t);
    if (p.exitCode === null && !p.signalCode) { try { p.kill('SIGKILL'); } catch {} }
  }
}

// ===== the throwaway project =====
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-dev-links-'));
// tmux's socket path has a length limit a long TMPDIR can pass
const tmuxDir = fs.mkdtempSync(path.join(fs.existsSync('/tmp') ? '/tmp' : os.tmpdir(), 'dt-tmux-'));
const repo = path.join(base, 'repo');
const DT = path.join(repo, 'docs/devteam/scripts/devteam.mjs');
const nodeBin = path.dirname(process.execPath);
const procs = [];
let browser;
let env;

function git(args, cwd = repo) { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function dt(args, role = {}, cwd = repo) {
  const r = spawnSync(process.execPath, [DT, ...args], { cwd, env: { ...env, ...role }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`devteam ${args.join(' ')}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
// owner_sessions off, as the kit's own fixtures have it (test/lib/kit.mjs, sessionsOff): on, a thread starts an agent
// session of its own and its turns go there, and what threads() reads is the turn typed into the supervisor's pane.
function makeRepo() {
  fs.mkdirSync(repo);
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 't@t']);
  git(['config', 'user.name', 't']);
  fs.cpSync(kit, path.join(repo, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  dt(['init', '--name', 'demo']);
  const sf = path.join(repo, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {}', '"gates": {}, "owner_sessions": false, "agent_command": "true", "resume_command": "true"'));
  git(['add', '-A']);
  git(['commit', '-qm', 'init']);
}
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'demo-01-page' };
function makeApp() {
  const app = path.join(repo, '.worktrees', 'demo-01-page');
  git(['worktree', 'add', '-q', '-b', 'ticket/demo-01-page', app, 'HEAD']);
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'dev-links-app', private: true, type: 'module' }));
  fs.writeFileSync(path.join(app, 'index.html'), '<!doctype html><title>Vite page</title><div id="app"></div><a id="next" href="/next" style="position:fixed;right:24px;bottom:24px">Next page</a><script>document.documentElement.dataset.boot = String(performance.timeOrigin)</script><script type="module" src="/main.js"></script>\n');
  writeMain(app, 'hello one');
  say('installing vite (npm, the one network step)');
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--silent', 'vite@5'], { cwd: app, stdio: 'inherit', env: { ...process.env, PATH: `${nodeBin}${path.delimiter}${process.env.PATH}`, TMUX_TMPDIR: tmuxDir } });
  return app;
}
// top: an edit that also moves the element down, so a pin on it has to follow it
function writeMain(app, text, { top = null } = {}) {
  const move = top === null ? '' : `document.getElementById('app').style.marginTop = '${top}px';\n`;
  fs.writeFileSync(path.join(app, 'main.js'), `document.getElementById('app').textContent = ${JSON.stringify(text)};\n${move}if (import.meta.hot) import.meta.hot.accept();\n`);
}
function startDashboard(port) {
  const p = spawn(process.execPath, [DT, 'dashboard', '--port', String(port)], { cwd: repo, env, stdio: 'ignore' });
  procs.push(p);
}

// ===== the card, the same on a laptop and through the gateway =====
// The framed Library shows the card live; Copy and Open from it; the page, its HMR socket, an edit.
async function throughCard({ hubUrl, dashUrl, name, previewUrl, socketPrefix, app }) {
  // by its link in the nav, once the dashboard has its data: a page asked for while it is still starting can be lost, for a person's press too
  await until(() => browser.evalIn(dashUrl, `document.getElementById('loading').hidden && !!document.querySelector('nav a[href="#library"]')?.getClientRects().length`), 'the framed dashboard to draw', 60000);
  await browser.click(hubUrl, dashUrl, 'nav a[href="#library"]');
  const card = `[data-preview="${name}"]`;
  // shown, not only there: the cards are drawn while the Library is still hidden, where a click has nothing to land on
  await until(() => browser.evalIn(dashUrl, `!!document.querySelector('${card} .badge.good')?.getClientRects().length`), 'the Previews card, shown, to read live', 60000);
  stepOk('the framed Library shows the card as live');
  await browser.click(hubUrl, dashUrl, `${card} [data-copy]`);
  await until(() => browser.evalIn(dashUrl, `/Copied/.test(document.querySelector('#toasts .toast')?.textContent ?? '') && document.querySelector('${card} [data-copy]').textContent === 'Copy link'`), 'the Copied toast, Copy link keeping its label');
  const clip = await browser.readClipboard(dashUrl);
  assert.equal(clip, previewUrl);
  stepOk(`Copy link put ${clip} on the clipboard, from the hub's frame`);
  // Open: the viewer, in a tab of its own; the page itself is the link the card copies
  const before = new Set(browser.pages().map((s) => s.targetId));
  await browser.click(hubUrl, dashUrl, `${card} a.av-open`);
  const viewerTab = await until(() => browser.pages().find((s) => !before.has(s.targetId) && /\/view\/preview\//.test(s.url ?? '')), 'Open to make a new tab at the viewer');
  stepOk(`Open made a new tab at the viewer, ${viewerTab.url}`);
  await browser.cdp.send('Target.closeTarget', { targetId: viewerTab.targetId });
  const tab = await browser.newPage(previewUrl);
  stepOk(`the copied link opens in a tab of its own: ${tab.url}`);
  await until(() => browser.evalIn(previewUrl, `document.getElementById('app')?.textContent === 'hello one'`), 'the Vite page to render');
  stepOk('the new tab shows the Vite page');
  const hmr = await until(() => tab.sockets.find((w) => w.url.startsWith(socketPrefix) && w.status === 101), 'the HMR socket to open');
  stepOk(`the HMR socket opened: ${hmr.url.split('?')[0]} (101)`);
  const boot = await browser.evalIn(previewUrl, 'document.documentElement.dataset.boot');
  writeMain(app, 'hello two');
  await until(() => hmr.frames.some((f) => /"type":"update"/.test(f)), 'an update frame on the socket');
  await until(() => browser.evalIn(previewUrl, `document.getElementById('app').textContent === 'hello two'`), 'the page to change');
  assert.equal(await browser.evalIn(previewUrl, 'document.documentElement.dataset.boot'), boot, 'no navigation');
  stepOk('an edit hot-reloaded: update frame, the DOM changed, no navigation');
  return tab;
}

// ===== the laptop half =====
async function laptop({ HUB, DASH, app }) {
  const hubUrl = `http://127.0.0.1:${HUB}/`;
  const dashUrl = `http://127.0.0.1:${DASH}/`;
  await until(() => fetch(`${hubUrl}instances.json`, { headers: { 'sec-fetch-site': 'same-origin' } }).then((r) => r.json()).then((j) => j.instances.some((i) => i.port === DASH)), 'the hub to list the dashboard');
  const said = dt(['preview', '--run', 'node_modules/.bin/vite --port {port} --strictPort --host 127.0.0.1'], WORKER, app);
  const name = /preview (\S+) /.exec(said)[1];
  const previewPort = Number(/127\.0\.0\.1:(\d+)/.exec(said)[1]);
  stepOk(`preview --run started Vite as ${name} on port ${previewPort}`);
  const previewUrl = `http://127.0.0.1:${previewPort}/`;

  const hub = await browser.newPage(hubUrl);
  // the hub lands on its Overview, which frames no dashboard: a project's own tab does
  await until(() => browser.evalIn(hubUrl, `location.hash === '#overview' && !document.getElementById('overview').hidden && [...document.querySelectorAll('[role=tab]')].some((t) => t.textContent.includes('demo'))`), 'the hub on its Overview, the dashboard\'s tab beside it');
  assert.equal(await browser.frameWhere(dashUrl), null, 'the Overview frames no dashboard');
  stepOk('the hub lands on its Overview');
  await browser.evalIn(hubUrl, `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('demo')).click()`);
  await until(() => browser.frameWhere(dashUrl), 'the dashboard frame inside the hub');
  stepOk('the hub frames the dashboard');
  await browser.cdp.send('Browser.grantPermissions', { origin: `http://127.0.0.1:${DASH}`, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  await throughCard({ hubUrl, dashUrl, name, previewUrl, socketPrefix: `ws://127.0.0.1:${previewPort}/?token=`, app });
  return { name, previewPort, hub };
}

// ===== threads on a running app: the viewer through the laptop's relay, a pin through hot reload =====
async function previewThreads({ DASH, name, previewPort, app }) {
  const viewer = `http://127.0.0.1:${DASH}/view/preview/${name}`;
  const tab = await browser.newPage(viewer);
  // a relay this tab's own ask opened makes it load once more (decision 6): either way its lens says ready, on /
  await until(() => browser.evalMain(viewer, `TS.ready && TS.route === '/'`), 'the lens through the relay');
  const lensUrl = await browser.evalIn(viewer, `document.getElementById('pv-frame').src`);
  assert.match(lensUrl, /^http:\/\/127\.0\.0\.1:48\d\d\/\.devteam\/lens\?route=%2F$/);
  const relay = new URL(lensUrl);
  assert.notEqual(relay.port, String(previewPort), 'the relay is not Vite\'s own port');
  assert.equal(await browser.evalMain(viewer, 'TS.origin'), relay.origin, 'what goes to the lens goes to the relay only');
  const inApp = (expr) => browser.evalIn(lensUrl, `(() => { const o = document.getElementById('app').getBoundingClientRect(), d = document.getElementById('app').contentDocument; return ${expr}; })()`);
  await until(() => inApp(`d && d.getElementById('app') && d.getElementById('app').textContent`), 'the Vite page inside the lens');
  assert.equal(await inApp('d.location.origin'), relay.origin, 'the app framed on the relay, not on its own port');
  stepOk(`the viewer frames the lens on the relay (${relay.origin}), and the lens the Vite app, both on the relay`);

  const hmr = await until(() => tab.sockets.find((w) => w.url.startsWith(`ws://127.0.0.1:${relay.port}/`) && w.status === 101), 'the HMR socket through the relay');
  assert.ok(!tab.sockets.some((w) => w.url.startsWith(`ws://127.0.0.1:${previewPort}/`)), 'no socket straight to Vite');
  stepOk(`the app's HMR socket opened through the relay: ${hmr.url.split('?')[0]} (101), none straight to Vite on ${previewPort}`);

  // Shift and point at the app's element, then click: a thread on it, at its route
  const f = await browser.evalIn(viewer, `(() => { const r = document.getElementById('pv-frame').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  const el = await inApp(`(() => { const r = d.getElementById('app').getBoundingClientRect(); return { x: o.left + r.left + 10, y: o.top + r.top + r.height / 2 }; })()`);
  await browser.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
  // a click in the viewer's bar makes sure of the keyboard
  const bar = await browser.evalIn(viewer, `(() => { const r = document.getElementById('av-title').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await browser.mouseAt(tab, bar.x, bar.y, 0, true);
  await until(() => browser.evalIn(viewer, 'document.hasFocus()'), 'the keyboard in the viewer');
  await browser.shift(tab, true);
  await until(() => browser.evalIn(viewer, `!document.getElementById('av-over').hidden`), 'the overlay, Shift held');
  await browser.mouseAt(tab, f.x + el.x, f.y + el.y, 8);
  await until(() => browser.evalMain(viewer, `!document.getElementById('tl-hl').hidden && TS.hit?.anchor?.selector === '#app' && document.getElementById('tl-chip').textContent.length > 0`), 'the app\'s element named');
  stepOk(`Shift and point over the Vite app: the lens names its element (#app), outlined, the chip "${await browser.evalIn(viewer, `document.getElementById('tl-chip').textContent`)}"`);
  await browser.mouseAt(tab, f.x + el.x, f.y + el.y, 8, true);
  await browser.shift(tab, false);
  await until(() => browser.evalMain(viewer, `TL.draft?.subject?.kind === 'preview' && TL.draft.subject.anchor?.selector === '#app'`), 'a thread about to start on it');
  await browser.evalIn(viewer, `document.getElementById('tl-c-text').focus()`);
  await browser.typeIn(tab, 'Say hello louder');
  await browser.enter(tab);
  const th = await until(() => JSON.parse(dt(['thread', 'list', '--json'])).find((x) => x.subject?.kind === 'preview' && x.subject.name === name), 'the thread in the log');
  assert.deepEqual([th.subject.route, th.subject.anchor?.selector, th.turns[0].text], ['/', '#app', 'Say hello louder']);
  // Escape, from the card's own box, closes it: the pin stays, and the app's link is clear of the card
  for (const type of ['keyDown', 'keyUp']) await browser.cdp.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab.sessionId);
  await until(() => browser.evalIn(viewer, `document.getElementById('tl-card').hidden`), 'the card closed');
  // the pin, against the element it is on: the lens found it (a rect for this thread), not the point alone
  const where = async () => {
    const p = await browser.evalMain(viewer, `(() => { const b = document.querySelector('#av-pins .tl-pin'); return b && TS.rects.get(${JSON.stringify(th.id)})?.rect ? { left: parseFloat(b.style.left), top: parseFloat(b.style.top) } : null; })()`);
    if (!p) return null;
    const e = await inApp(`(() => { const r = d.getElementById('app').getBoundingClientRect(); return { x: o.left + r.left, y: o.top + r.top }; })()`);
    return { dx: p.left - e.x, dy: p.top - e.y, top: e.y };
  };
  const before = await until(where, 'its pin, on the element the lens found');
  stepOk(`a Shift+click on the Vite app started a thread on a preview (${name}) at route /, on #app, pinned there`);

  // an edit that moves the element: hot-reloaded through the relay's socket, and the pin goes with it
  const boot = await inApp('d.documentElement.dataset.boot');
  const seen = hmr.frames.length;
  writeMain(app, 'hello again, hot', { top: 120 });
  await until(() => hmr.frames.slice(seen).some((x) => /"type":"update"/.test(x)), 'an update frame on the relay\'s socket');
  await until(() => inApp(`d.getElementById('app').textContent === 'hello again, hot'`), 'the hot reload inside the lens');
  assert.equal(await inApp('d.documentElement.dataset.boot'), boot, 'a hot update, not a navigation');
  const after = await until(async () => { const w = await where(); return w && w.top > before.top && Math.abs(w.dx - before.dx) <= 1 && Math.abs(w.dy - before.dy) <= 1 ? w : null; }, 'the pin to follow its element');
  stepOk(`an edit hot-reloaded inside the lens (an update frame through the relay, no navigation), the element moved ${Math.round(after.top - before.top)}px, and the pin re-resolved onto it`);

  // a real click on the app's own link: the app navigates, and the stage's route follows
  const next = await inApp(`(() => { const r = d.getElementById('next').getBoundingClientRect(); return { x: o.left + r.left + r.width / 2, y: o.top + r.top + r.height / 2 }; })()`);
  const nx = f.x + next.x;
  const ny = f.y + next.y;
  assert.equal(await browser.evalIn(viewer, `document.elementFromPoint(${nx}, ${ny})?.id`), 'pv-frame', 'the app\'s link is under nothing of the viewer\'s');
  await browser.mouseAt(tab, nx, ny, 0, true);
  await until(() => browser.evalMain(viewer, `TS.route === '/next' && document.getElementById('av-where').textContent.includes('/next')`), 'the route to follow the app');
  assert.equal(await inApp('d.location.pathname'), '/next');
  await until(() => browser.evalIn(viewer, `!document.querySelector('#av-pins .tl-pin')`), 'the pin, on /, gone from /next');
  stepOk('a click on a link inside the app took it to /next: the stage\'s route and its bar say so, and the pin on / is not drawn there');
  assert.ok(!tab.sockets.some((w) => w.url.startsWith(`ws://127.0.0.1:${previewPort}/`)), 'still no socket straight to Vite');
  await browser.cdp.send('Target.closeTarget', { targetId: tab.targetId });
}

// ===== the gateway half: a real gateway on box.localhost, a real passkey (a virtual authenticator) =====
async function viaGateway({ DASH, HUB, app, G, SP, goal }) {
  const pub = `http://box.localhost:${G}`;
  const hubUrl = `${pub}/`;
  // the dashboard at its project's name (project-hosts@1): makeRepo's project is demo
  const dashUrl = `http://demo.box.localhost:${G}/`;
  const gwEnv = { ...env, DEVTEAM_PUBLIC_URL: pub, PORT: String(G), DEVTEAM_GATEWAY_DIR: path.join(base, 'gateway'), DEVTEAM_TTYD_PORT: String(G + 2) };
  const gwProc = spawn(process.execPath, [path.resolve(here, '..', '..', 'cloud', 'gateway.mjs'), 'serve'], { cwd: base, env: gwEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(gwProc);
  let logs = '';
  gwProc.stdout.on('data', (b) => { logs += b; });
  gwProc.stderr.on('data', (b) => { logs += b; });
  const claim = await until(() => /(http:\/\/box\.localhost:\d+\/auth\/claim#\S+)/.exec(logs)?.[1], `the claim link (gateway said: ${logs})`, 15000);
  stepOk(`the gateway is up on ${pub}, unclaimed`);

  // offered again, now as the box's: same name, a link through the gateway
  writeMain(app, 'hello one');
  const said = dt(['preview', '--run', 'node_modules/.bin/vite --port {port} --strictPort --host 127.0.0.1'], { ...WORKER, DEVTEAM_PUBLIC_URL: pub, DEVTEAM_PREVIEWS: '1' }, app);
  const name = /preview (\S+) /.exec(said)[1];
  const previewUrl = `http://${name}.box.localhost:${G}/`;
  assert.ok(said.includes(`is live at http://${name}.box.localhost:${G}`), said);
  stepOk(`preview printed the link through the gateway: ${previewUrl}`);

  const tab = await browser.newPage();
  await browser.cdp.send('WebAuthn.enable', { enableUI: false }, tab.sessionId);
  await browser.cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } }, tab.sessionId);
  await browser.navigate(tab, claim);
  await until(() => browser.evalIn(`${pub}/auth/claim`, `!!document.getElementById('go')`), 'the claim page');
  await browser.click(`${pub}/auth/claim`, `${pub}/auth/claim`, '#go');
  await until(() => (tab.url ?? '').startsWith(hubUrl) && !(tab.url ?? '').includes('/auth/'), 'the claim to finish and land on the hub');
  stepOk('claimed the box with a passkey (Chrome\'s virtual authenticator)');
  await until(() => browser.evalIn(hubUrl, `[...document.querySelectorAll('[role=tab]')].some((t) => t.textContent.includes('Terminal')) && [...document.querySelectorAll('[role=tab]')].some((t) => t.textContent.includes('demo'))`), 'the Terminal tab and the dashboard tab');
  await browser.evalIn(hubUrl, `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('demo')).click()`);
  await until(() => browser.frameWhere(dashUrl), 'the dashboard frame inside the hub');
  stepOk('the hub shows the Terminal tab and the framed dashboard, on the gateway');
  await browser.cdp.send('Browser.grantPermissions', { origin: new URL(dashUrl).origin, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'] });
  const appTab = await throughCard({ hubUrl, dashUrl, name, previewUrl, socketPrefix: `ws://${name}.box.localhost:${G}/?token=`, app });
  void appTab;

  // the hub's Previews link, in its Settings (kit-94), which the Overview's head opens; and the box's list page
  await browser.evalIn(hubUrl, `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('Overview')).click()`);
  await until(() => browser.evalIn(hubUrl, `!document.getElementById('overview').hidden && !!document.querySelector('#ov-body > .ov-head a.set')`), 'the Overview, with its Settings link');
  await browser.click(hubUrl, hubUrl, '#ov-body > .ov-head a.set');
  await until(() => browser.evalIn(hubUrl, `location.hash === '#settings' && !!document.querySelector('#hub-settings a[data-k="settings:Previews"]')`), 'the hub\'s Settings, with its Previews row');
  // Settings is painted again as its parts load and every 10 s, the link with it, and a press across that gives the link no
  // click. Only such a press is made again, and said: a link still there with no click fails, and a click it got must open /dev/.
  const link = '#hub-settings a[data-k="settings:Previews"]';
  await browser.evalIn(hubUrl, `document.addEventListener('click', (e) => { if (e.target.closest?.(${JSON.stringify(link)})) document.documentElement.dataset.got = '1'; }, true)`);
  for (let i = 1; i <= 3; i++) {
    await browser.evalIn(hubUrl, `document.querySelector(${JSON.stringify(link)}).dataset.pressed = '1'`);
    await browser.click(hubUrl, hubUrl, link);
    if (await browser.evalIn(hubUrl, `location.pathname.startsWith('/dev/') || document.documentElement.dataset.got === '1'`).catch(() => true)) break; // an error: the page is changing, so it opened
    assert.ok(await browser.evalIn(hubUrl, `!document.querySelector(${JSON.stringify(link + '[data-pressed]')})`), 'the Previews link was pressed, got no click, and was not replaced');
    console.log(`note press ${i} on the Previews link fell across a repaint of Settings: the link got no click`);
  }
  await until(() => (tab.url ?? '').startsWith(`${pub}/dev/`), 'the Previews link to open /dev/');
  await until(() => browser.evalIn(`${pub}/dev/`, `document.body.textContent.includes(${JSON.stringify(name)}) && document.body.textContent.includes('answers')`), 'the list page to show the preview');
  stepOk('the Previews link in the hub\'s Settings opens /dev/, which lists the preview as answering');

  // signing out, then signing in, lands back on the preview. Signed out from the sign-in page, which asks for nothing by
  // itself. Signed out from the hub, its next poll is refused and it goes to sign in, which the wait below took for the
  // preview's.
  const quiet = `${pub}/auth/login`;
  await browser.navigate(tab, quiet);
  const status = await until(() => browser.evalIn(quiet, `fetch('/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.status)`), 'sign-out');
  assert.equal(status, 200, 'sign-out');
  await browser.navigate(tab, previewUrl);
  await until(() => (tab.url ?? '').startsWith(`${pub}/auth/login`), 'the preview to send a signed-out owner to sign-in');
  assert.ok(tab.url.includes(encodeURIComponent(previewUrl.slice(0, -1))), `sign-in remembers the preview: ${tab.url}`);
  stepOk(`signed out: the preview sends the owner to sign-in (${tab.url.split('?')[0]})`);
  await browser.click(`${pub}/auth/login`, `${pub}/auth/login`, '#go');
  await until(() => (tab.url ?? '').startsWith(previewUrl), 'sign-in to land back on the preview');
  await until(() => browser.evalIn(previewUrl, `document.getElementById('app')?.textContent === 'hello two'`), 'the preview after sign-in');
  stepOk('signed in with the passkey again: landed back on the preview');

  // C38: signed out at a project's address with a hash, a real sign-in lands on that address, hash
  // and all (the signed-out page sends location.href, which only a script can read)
  const inTop = async (expression) => browser.evalFrame({ session: tab, frameId: (await browser.cdp.send('Page.getFrameTree', {}, tab.sessionId)).frameTree.frame.id }, expression);
  const deep = `${dashUrl}#goals`;
  await browser.navigate(tab, quiet);
  assert.equal(await until(() => browser.evalIn(quiet, `fetch('/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.status)`), 'sign-out again'), 200, 'sign-out again');
  await browser.navigate(tab, deep);
  await until(() => (tab.url ?? '').startsWith(`${pub}/auth/login`), 'the dashboard\'s name to send a signed-out owner to sign-in');
  await browser.click(`${pub}/auth/login`, `${pub}/auth/login`, '#go');
  const landed = await until(async () => ((tab.url ?? '').startsWith(dashUrl) ? inTop('location.href') : null), 'sign-in to land on the dashboard\'s name');
  assert.equal(landed, deep, 'sign-in lands on the address it was asked for, hash included');
  stepOk(`C38: signed out at ${deep}, a passkey sign-in landed on that address, hash and all`);

  // what no-store costs: a second load through the gateway, against one straight to the server
  // in this tab's own frame: another tab can sit at the same address
  const inTab = async (expression) => browser.evalFrame({ session: tab, frameId: (await browser.cdp.send('Page.getFrameTree', {}, tab.sessionId)).frameTree.frame.id }, expression);
  const loadTwice = async (url) => {
    await browser.navigate(tab, url);
    await until(() => inTab(`document.getElementById('app')?.textContent === 'hello two'`), `the page at ${url}`);
    await sleep(800);
    tab.bytes = 0;
    await browser.navigate(tab, url);
    await until(() => inTab(`document.getElementById('app')?.textContent === 'hello two'`), `the page at ${url}`);
    await sleep(800);
    const ms = await inTab(`(() => { const n = performance.getEntriesByType('navigation')[0]; return Math.round(n.loadEventEnd - n.startTime); })()`);
    return { bytes: tab.bytes, ms };
  };
  const direct = `http://127.0.0.1:${JSON.parse(dt(['preview', 'list', '--json'], WORKER, app))[0].port}/`;
  const viaGw = await loadTwice(previewUrl);
  const straight = await loadTwice(direct);
  say(`measure  no-store: second load through the gateway ${viaGw.bytes} bytes in ${viaGw.ms} ms; straight to the server ${straight.bytes} bytes in ${straight.ms} ms`);
  // the session from the sign-in above carries on into the gateway's half of viewers
  await gatewayViewers({ G, HUB, SP, tab, app });
  await kitViewers({ G, DASH, tab, goal });
}

// ===== threads: Shift and point on the dashboard, a turn typed into a stand-in supervisor's pane =====
// A stand-in for the supervisor's agent (not a shell, which the kit never types into): it draws a
// line and logs what it is sent, so the step reads the exact line the kit typed.
function standIn() {
  const agent = path.join(base, 'stand-in.mjs');
  const keys = path.join(base, 'typed.txt');
  fs.writeFileSync(agent, "import fs from 'node:fs';\nprocess.stdout.write('stand-in supervisor\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  spawnSync('tmux', ['new-session', '-d', '-x', '220', '-y', '50', '-s', 'dt-sup', '-n', 'main', `${process.execPath} ${agent} ${keys}`], { env });
  return { target: 'dt-sup:main', typed: () => (fs.existsSync(keys) ? cliRead(fs.readFileSync, fs, keys, 'utf8') : '') };
}
// How long what the log now says may take to reach the page: its read every 10 s, and dashboard-data built again, which
// waits for a build already running (about 5 s each on a quiet machine, several times that on a loaded one).
const REBUILD_MS = 90000;
async function threads({ DASH, pane }) {
  const dash = `http://127.0.0.1:${DASH}/`;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const O = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
  const G = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'people can pay', '--measure', 'orders', '--target', '500', '--unit', 'orders', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--non-goals', 'invoices', '--preconditions', 'cards work', '--priority', '1', '--from', O], SUP);
  const tab = await browser.newPage(`${dash}#goals`);
  const card = `#goals-list [data-subject="goal:${G}"]`;
  await until(() => browser.evalIn(dash, `!!document.querySelector('${card}')`), 'the goal card', 60000);
  const center = (sel) => browser.evalIn(dash, `(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const at = await center(`${card} h4`);
  await browser.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
  await browser.shift(tab, true);
  await browser.mouseAt(tab, at.x, at.y, 8);
  await until(() => browser.evalIn(dash, `!document.getElementById('tl-cursor').hidden && document.getElementById('tl-chip').textContent === 'Launch checkout'`), 'the pin cursor and the chip');
  stepOk('Shift and point: the pin cursor, the goal outlined, a chip naming it');
  await browser.mouseAt(tab, at.x, at.y, 8, true);
  await browser.shift(tab, false);
  await until(() => browser.evalIn(dash, `!document.getElementById('tl-card').hidden && location.hash === '#goals'`), 'the card, the link under it not followed');
  stepOk('Shift+click opened the card with the goal as its context, and nothing else');
  await browser.evalIn(dash, `document.getElementById('tl-c-text').focus()`);
  await browser.typeIn(tab, 'Narrow this to the EU launch');
  await browser.enter(tab);
  const T = await until(() => JSON.parse(dt(['thread', 'list', '--json'])).find((x) => x.turns[0]?.text === 'Narrow this to the EU launch')?.id, 'the thread in the log');
  const typed = await until(() => pane.typed().includes(T) && pane.typed(), "the turn in the supervisor's pane");
  assert.ok(typed.includes(`[devteam thread ${T} from owner on goal ${G}] Narrow this to the EU launch (whole) — devteam.mjs thread show ${T}`), typed);
  stepOk(`the turn reached the supervisor's pane as one line: ${typed.trim().split('\n').pop()}`);
  dt(['thread', 'reply', T, 'That drops the measure to EU orders.'], SUP);
  const t0 = Date.now();
  await until(() => browser.evalIn(dash, `document.querySelector('#tl-c-turns .tl-turn.supervisor')?.textContent.includes('drops the measure')`), 'the reply in the card', 10000);
  const ms = Date.now() - t0;
  // the card polls every 2 s: two polls and a margin for a loaded machine
  assert.ok(ms < 2 * 2000 + 1500, `the reply took ${ms} ms`);
  stepOk(`the supervisor's turn showed in the card after ${ms} ms`);
  const Q = dt(['thread', 'ask', T, '--question', 'Narrow the goal to EU orders?', '--choices', '[{"label":"Yes"},{"label":"Not yet"}]', '--recommendation', 'Yes', '--goal', G, '--stake', '2', '--urgency', '1'], SUP);
  // the question asked in the thread takes the card's pinned bottom, one at a time (kit-716), with kit-715's answer layout
  // asked while the owner is in the reply box: the chat stays, with Back to the question in its bar (kit-716), pressed here
  const qbar = `#tl-card #tl-c-bar #t-qa-${Q}`;
  await until(() => browser.evalIn(dash, `!!document.querySelector('${qbar}') || !!document.querySelector('#tl-c-bar [data-qa-back]:not([hidden])')`), 'the question in the card\'s bottom, or Back to it', REBUILD_MS);
  if (await browser.evalIn(dash, `!document.querySelector('${qbar}')`)) await browser.click(dash, dash, '#tl-c-bar [data-qa-back]:not([hidden])');
  await until(() => browser.evalIn(dash, `!!document.querySelector('${qbar}') && document.querySelector('${qbar} .qv-head > b')?.textContent.trim() === 'Question 1 of 1'`), 'the question in the card\'s bottom, Question 1 of 1', 30000);
  // the card redraws on its poll, so each attempt finds its elements again; a click that lands on a redrawn card is tried again
  const answered = () => JSON.parse(dt(['questions', '--id', Q, '--json']))[0].status === 'answered';
  await until(async () => {
    if (answered()) return true;
    await browser.click(dash, dash, `${qbar} input[value="Yes"]`);
    if (!(await browser.evalIn(dash, `!!document.querySelector('${qbar} input[value="Yes"]')?.checked`))) return false;
    try { await browser.click(dash, dash, `${qbar} button[data-answer="${Q}"]`); } catch (e) { if (!/^no /.test(e.message)) throw e; }
    await sleep(300);
    return answered();
  }, 'the answer in the log', 30000);
  // folded into the chat as a You picked card, and the reply box back
  await until(() => browser.evalIn(dash, `[...document.querySelectorAll('#tl-c-turns .qa-picked .qa-pa')].some((e) => e.textContent.trim() === 'You picked: Yes') && !!document.getElementById('tl-c-text')`), 'a You picked card in the chat, the reply box back', 20000);
  stepOk('a question asked in the thread, answered in its pinned bottom, folds into the chat as You picked: Yes');
  const pinAt = () => browser.evalIn(dash, `(() => { const p = document.querySelector('.tl-pin'), g = document.querySelector('${card}'); if (!p || !g) return null; const a = p.getBoundingClientRect(), b = g.getBoundingClientRect(); return Math.round(a.left + a.width / 2 - b.right) + ',' + Math.round(a.top + a.height / 2 - b.top); })()`);
  await browser.evalIn(dash, 'document.activeElement?.blur()');
  const before = await until(pinAt, 'the pin on the goal');
  await browser.evalIn(dash, `document.querySelector('${card}').dataset.mark = 'old'`);
  // the list is drawn again only when what it shows changed, so the goal changes: its target, as the card says it
  dt(['goal', 'set', G, '--target', '400'], SUP);
  await until(() => browser.evalIn(dash, `(() => { const g = document.querySelector('${card}'); return !!g && !g.dataset.mark && g.textContent.includes('target 400'); })()`), 'the goal drawn again with its new target', REBUILD_MS);
  assert.equal(await pinAt(), before);
  stepOk('the pin is on the goal again after a rebuild that drew its card anew');
  dt(['thread', 'ready', T, '--outcome', 'Goal narrowed to EU orders'], SUP);
  // a proposal arriving with the card open is said in its bar (kit-714): Resolve shows it, with Accept
  await until(() => browser.evalIn(dash, `!!document.getElementById('tl-c-prop') && !document.getElementById('tl-c-prop').hidden`), 'an outcome is proposed', 10000);
  await browser.click(dash, dash, '[data-tl-resolve]');
  await until(() => browser.evalIn(dash, `!!document.querySelector('[data-tl-accept]')`), 'the ready banner', 10000);
  await browser.click(dash, dash, '[data-tl-accept]');
  await until(() => JSON.parse(dt(['thread', 'show', T, '--json'])).status === 'resolved', 'resolved');
  await until(() => browser.evalIn(dash, `!document.querySelector('.tl-pin')`), 'the pin gone');
  await browser.click(dash, dash, '.pagebar .tt');
  // the button opens the panel on its Inbox tab (kit-100), clicked once the panel is at rest: two tabs, Inbox and Terminal (kit-712)
  await until(() => browser.evalIn(dash, `document.body.classList.contains('threads-open') && getComputedStyle(document.getElementById('threads')).transform === 'none'`), 'the panel open, at rest', 10000);
  const tabs = await until(() => browser.evalIn(dash, `(() => { const t = [...document.querySelectorAll('#th-tabs [role="tab"]')].map((e) => e.dataset.tab).join(); return t || null; })()`), 'the panel\'s tabs');
  assert.equal(tabs, 'inbox,terminal', 'two tabs: Inbox and Terminal');
  await browser.click(dash, dash, '#th-tabs [role="tab"][data-tab="terminal"]');
  await until(() => browser.evalIn(dash, `!!document.querySelector('#th-pane [data-thf="supervisor"]') && !!document.querySelector('#th-pane [data-thf="shell"]')`), 'Terminal: Supervisor and Shell', 10000);
  await browser.click(dash, dash, '#th-tabs [role="tab"][data-tab="inbox"]');
  // the Inbox's feed (kit-713): the goal's thread is gone from it, and listed under the Resolved filter
  await until(() => browser.evalIn(dash, `!!document.querySelector('#th-pane [data-thf="resolved"]') && !document.querySelector('#tl-list [data-feed="thread:${T}"]')`), 'the Inbox\'s feed, the thread no longer in it', 10000);
  await browser.click(dash, dash, '#th-pane [data-thf="resolved"]');
  await until(() => browser.evalIn(dash, `/[?&]th=resolved\\b/.test(location.hash) && !!document.querySelector('#tl-list [data-feed="thread:${T}"]')`), 'listed under Resolved');
  stepOk('accepting the proposal resolved it: the pin went; the panel\'s tabs are Inbox and Terminal, and the Inbox lists it under Resolved');
  return G;
}

// ===== the gateway's half of viewers: the lens on a preview's name, the owner's view on the project's
// name, against a stand-in instance: its hello says viewer: 1, and its pages carry the kit's kinds of
// policy in its loopback origin, as the kit's do. kitViewers runs the owner's view against the real one. =====
// A server of the test's own on 127.0.0.1, closed (its open connections too) with everything else.
async function serve(port, handler) {
  const srv = http.createServer(handler);
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(port, '127.0.0.1', resolve); });
  procs.push({ kill: () => { srv.closeAllConnections(); srv.close(); } });
  return srv;
}
async function gatewayViewers({ G, HUB, SP, tab, app }) {
  const pub = `http://box.localhost:${G}`;
  // the stand-in instance at its project's name (its hello says standin)
  const inst = `http://standin.box.localhost:${G}`;
  const self = `http://127.0.0.1:${SP}`;
  const T = 'e'.repeat(40);
  // an app that refuses every frame, as many do: only its lens's own load may hold it. Its console
  // error comes 1.5 s after load, so the lens has attached by then (its poll is 250 ms): don't shorten it.
  // Two buttons try to move it as the viewer would: a real postMessage to the lens (from the app, so
  // not the viewer's), and a made-up message event dispatched on the lens's window, claiming the
  // viewer as its source and origin, which only isTrusted tells apart.
  const goSecond = "{ lens: 1, type: 'go', route: '/second' }";
  const appPage = (title) => `<!doctype html><title>${title}</title><body style="margin:0;height:3000px"><button id="buy">Buy now</button><div id="card" style="padding:24px"><span>one</span><span><b>deep</b> two</span></div><p id="long">${'é'.repeat(600)}</p><button id="forge" onclick="parent.postMessage(${goSecond}, '*')">forge</button><button id="synth" onclick="parent.dispatchEvent(new MessageEvent('message', { data: ${goSecond}, origin: parent.location.ancestorOrigins[0], source: parent.parent }))">synth</button><script>setTimeout(() => console.error('boom from the app'), 1500)</script></body>`;
  const appPort = await freePort();
  await serve(appPort, (q, s) => {
    s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self' 'unsafe-inline'; frame-ancestors 'none'" });
    s.end(appPage(q.url.startsWith('/second') ? 'Second' : 'First'));
  });
  // and one that sends no framing headers at all, as dev servers (Vite, Next) do by default
  const plainPort = await freePort();
  await serve(plainPort, (q, s) => { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); s.end(appPage('Plain')); });
  const plainName = 'plain-app';
  const plainLens = `http://${plainName}.box.localhost:${G}/.devteam/lens`;
  // The stand-in instance lists both, not the repo's dashboard: the app's relaxed policy names only the
  // instance that lists a preview, so only that instance's viewer may hold the app (spec §7).
  const name = 'framed-app';
  const lensUrl = `http://${name}.box.localhost:${G}/.devteam/lens`;

  // the stand-in instance: a viewer page that frames what it's given and keeps what it hears in #got,
  // posting whatever the test puts in data-send. Its hello says devteam: 1, so the hub (the real
  // dashboard's) shows it as a tab of its own, "standin"; nothing here looks at the hub's tabs again.
  // A second, "other", on the next port, frames the same lens and lists nothing.
  const viewerPage = (src, sandbox) => `<!doctype html><title>Stand-in viewer</title><iframe id="f" src="${src}" ${sandbox} style="width:800px;height:600px;border:0"></iframe><pre id="got"></pre><script>
const f = document.getElementById('f');
const got = document.getElementById('got');
addEventListener('message', (e) => { if (e.source === f.contentWindow) got.textContent += JSON.stringify({ origin: e.origin, data: e.data }) + '\\n'; });
new MutationObserver(() => { const m = document.body.dataset.send; if (!m) return; delete document.body.dataset.send; f.contentWindow.postMessage(JSON.parse(m), new URL(f.src, location.href).origin); }).observe(document.body, { attributes: true });
</script>`;
  const policy = (extra) => `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; ${extra}; frame-ancestors 'self' http://127.0.0.1:${HUB}`;
  const dir = `${self}/artifact/tree/${T}/mock/`;
  const artPolicy = `default-src 'none'; style-src 'unsafe-inline' ${dir}; frame-ancestors ${self} http://127.0.0.1:${HUB}; sandbox allow-scripts`;
  await serve(SP, (q, s) => {
    const send = (type, csp, body) => { s.writeHead(200, { 'content-type': type, 'content-security-policy': csp }); s.end(body); };
    if (q.url === '/api/hello') return send('application/json', "default-src 'none'", JSON.stringify({ devteam: 1, name: 'standin', root: '/srv/standin', port: SP, viewer: 1, inbox: 0, previews: [{ name, port: appPort, project: 'standin', session: 'standin-01-x', label: 'framed', at: new Date().toISOString(), up: true, run: false }, { name: plainName, port: plainPort, project: 'standin', session: 'standin-01-x', label: 'plain', at: new Date().toISOString(), up: true, run: false }] }));
    if (q.url.startsWith(`/view/preview/${plainName}`)) return send('text/html; charset=utf-8', policy(`frame-src http://${plainName}.box.localhost:${G}`), viewerPage(`${plainLens}?route=%2F`, 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"'));
    if (q.url.startsWith(`/view/preview/${name}`)) return send('text/html; charset=utf-8', policy(`frame-src http://${name}.box.localhost:${G}`), viewerPage(`${lensUrl}?route=%2F`, 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"'));
    // its tab in the hub: the same viewer, so the whole chain is hub, this instance, the lens, the app
    if (q.url === '/' || q.url.startsWith('/?')) return send('text/html; charset=utf-8', policy(`frame-src http://${name}.box.localhost:${G}`), viewerPage(hubLens, 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"'));
    if (q.url.startsWith('/view/artifact/mock')) return send('text/html; charset=utf-8', policy("frame-src 'self'"), viewerPage(`/artifact/tree/${T}/mock/index.html`, ''));
    if (q.url === `/artifact/tree/${T}/mock/index.html`) return send('text/html; charset=utf-8', artPolicy, '<!doctype html><link rel="stylesheet" href="s.css"><p id="art">the instance at the published tree</p>');
    if (q.url === `/artifact/tree/${T}/mock/s.css`) return send('text/css; charset=utf-8', artPolicy, '#art { color: rgb(1, 2, 3) }');
    s.writeHead(404);
    return s.end();
  });
  const otherLens = `${lensUrl}?route=%2F&from=other`;
  const hubLens = `${lensUrl}?route=%2F&from=hub`;
  await serve(SP + 1, (q, s) => {
    const send = (type, csp, body) => { s.writeHead(200, { 'content-type': type, 'content-security-policy': csp }); s.end(body); };
    if (q.url === '/api/hello') return send('application/json', "default-src 'none'", JSON.stringify({ devteam: 1, name: 'other', root: '/srv/other', port: SP + 1, viewer: 1, inbox: 0, previews: [] }));
    if (q.url.startsWith(`/view/preview/${name}`)) return send('text/html; charset=utf-8', policy(`frame-src http://${name}.box.localhost:${G}`), viewerPage(otherLens, 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"'));
    if (q.url.startsWith(`/view/preview/${plainName}`)) return send('text/html; charset=utf-8', policy(`frame-src http://${plainName}.box.localhost:${G}`), viewerPage(`${plainLens}?route=%2F&from=other`, 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"'));
    s.writeHead(404);
    return s.end();
  });
  // listed by the hub before the lens asks the gateway for the app
  await until(async () => (await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances.some((x) => x.port === SP && (x.previews ?? []).some((p) => p.name === name) && (x.previews ?? []).some((p) => p.name === plainName)), 'the hub to list the framed apps');
  // and, as the gateway reads it for the owner's view of a public page (below), with its root and viewers
  assert.ok((await (await fetch(`http://127.0.0.1:${HUB}/instances.json`)).json()).instances.some((x) => x.port === SP && x.root === '/srv/standin' && x.viewer === 1), 'the hub lists the stand-in with its root and viewer: 1');

  // --- the lens ---
  const viewer = `${inst}/view/preview/${name}`;
  await browser.navigate(tab, viewer);
  await browser.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
  const inApp = (expr) => browser.evalIn(lensUrl, `(() => { const d = document.getElementById('app').contentDocument; return ${expr}; })()`);
  await until(() => inApp(`d && d.getElementById('buy') && d.getElementById('buy').textContent`), 'the app inside the lens');
  stepOk('the lens on the preview\'s name frames an app that sends X-Frame-Options: DENY and frame-ancestors \'none\'');
  const tell = (m) => browser.evalIn(viewer, `document.body.dataset.send = ${JSON.stringify(JSON.stringify({ lens: 1, ...m }))}`);
  const heard = async () => (await browser.evalIn(viewer, 'document.getElementById(\'got\').textContent')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const hear = (pred, what) => until(async () => (await heard()).find((x) => pred(x.data)), what, 10000);
  await tell({ type: 'hello' });
  const ready = await hear((d) => d.type === 'ready' && d.route === '/', 'ready');
  assert.equal(ready.origin, `http://${name}.box.localhost:${G}`, 'from the preview\'s own origin');
  const centre = (id) => inApp(`(() => { const r = d.getElementById('${id}').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await tell({ type: 'hit', id: 'h1', ...(await centre('buy')) });
  const buy = (await hear((d) => d.type === 'hit-reply' && d.id === 'h1', 'the hit on the button')).data.anchor;
  assert.deepEqual([buy.selector, buy.tag, buy.role, buy.text, buy.name, buy.html], ['#buy', 'button', 'button', 'Buy now', 'Buy now', '<button id="buy">Buy now</button>']);
  assert.ok(buy.rect.w > 0 && buy.rect.h > 0 && Math.abs(buy.point.x - buy.rect.w / 2) <= 1, JSON.stringify(buy));
  const corner = await inApp(`(() => { const r = d.getElementById('card').getBoundingClientRect(); return { x: r.left + 4, y: r.top + 4 }; })()`);
  await tell({ type: 'hit', id: 'h2', ...corner });
  const card = (await hear((d) => d.type === 'hit-reply' && d.id === 'h2', 'the hit on the card')).data.anchor;
  assert.equal(card.html, '<div id="card" style="padding:24px"><span>…</span><span>…</span></div>', 'its children kept, their contents collapsed');
  await tell({ type: 'hit', id: 'h3', ...(await centre('long')) });
  const long = (await hear((d) => d.type === 'hit-reply' && d.id === 'h3', 'the hit on the long text')).data.anchor;
  assert.ok(long.text.length === 40 && Buffer.byteLength(long.name) <= 80 && Buffer.byteLength(long.html) <= 1024 && long.html.endsWith('…'), JSON.stringify(long));
  await tell({ type: 'resolve', id: 'r1', anchors: [{ key: 'buy', anchor: buy }, { key: 'gone', anchor: { selector: '#gone', tag: 'p', text: 'nothing like it' } }] });
  const r1 = (await hear((d) => d.type === 'rects' && d.id === 'r1', 'rects')).data.rects;
  assert.deepEqual(r1.map((x) => [x.key, x.rect && x.rect.y]), [['buy', buy.rect.y], ['gone', null]]);
  stepOk('the lens names what is under a point (selector, role, text, the HTML with its children collapsed, within spec §5\'s caps) and finds it again');
  await tell({ type: 'scroll-by', dx: 0, dy: 300, x: 5, y: 5 });
  await hear((d) => d.type === 'rects' && d.id === undefined && d.rects[0].rect && d.rects[0].rect.y === buy.rect.y - 300, 'the rect to move with a scroll');
  stepOk('scroll-by scrolls the app, and the watched rect follows, unasked');
  // newPage turned on focus emulation, so a headless tab holds focus. If a Chrome still keeps the key
  // out of the frame, click the button first with a real mouse event (mouseAt at the iframe's offset
  // plus the button's centre) and dispatch Shift after that.
  await inApp(`(d.getElementById('buy').focus(), true)`);
  await browser.shift(tab, true);
  await hear((d) => d.type === 'key' && d.key === 'Shift' && d.shift === true, 'Shift, seen inside the app');
  await browser.shift(tab, false);
  await hear((d) => d.type === 'key' && d.key === 'Shift' && d.shift === false, 'Shift up');
  stepOk('Shift held with the app focused reaches the viewer as key {shift}');
  await hear((d) => d.type === 'errors' && d.errors.some((e) => e.includes('boom from the app')), 'the app\'s console error');
  stepOk('a console error in the app reaches the viewer');
  // Both tries are in the lens's queue (the made-up one ran at once, inside the click) before the
  // viewer's resolve below is sent, so its answer means they were weighed: a go taken would have set
  // the frame's src at once.
  await inApp(`(d.getElementById('forge').click(), d.getElementById('synth').click(), true)`);
  await tell({ type: 'resolve', id: 'r2', anchors: [] });
  await hear((d) => d.type === 'rects' && d.id === 'r2', 'the lens to answer after the app\'s tries');
  assert.deepEqual(await browser.evalIn(lensUrl, `[document.getElementById('app').getAttribute('src'), document.getElementById('app').contentDocument.location.pathname]`), ['/', '/'], 'neither the app\'s message nor a made-up event took the lens anywhere');
  await tell({ type: 'go', route: '/second' });
  await hear((d) => d.type === 'ready' && d.route === '/second' && d.title === 'Second', 'the app at /second');
  stepOk('go takes the app to its own path; the same go posted by the app, or dispatched as a made-up event claiming the viewer, moved nothing');
  // the hub frames the owning instance, which frames the lens, which frames the app: every ancestor is allowed
  await browser.navigate(tab, `${pub}/`);
  await until(() => browser.evalIn(`${pub}/`, `[...document.querySelectorAll('[role=tab]')].some((t) => t.textContent.includes('standin'))`), 'the stand-in\'s tab in the hub');
  await browser.evalIn(`${pub}/`, `[...document.querySelectorAll('[role=tab]')].find((t) => t.textContent.includes('standin')).click()`);
  await until(() => browser.evalIn(hubLens, `(() => { const d = document.getElementById('app').contentDocument; return d && d.getElementById('buy') && d.getElementById('buy').textContent; })()`), 'the app in the lens in the owning instance in the hub');
  stepOk('in the hub, the owning instance\'s viewer holds the lens and the app in it');
  // the app that sends no framing headers, in its owner's viewer: the policy the lens's load gets lets it in
  await browser.navigate(tab, `${inst}/view/preview/${plainName}`);
  await until(() => browser.evalIn(`${plainLens}?route=%2F`, `(() => { const d = document.getElementById('app').contentDocument; return d && d.getElementById('buy') && d.getElementById('buy').textContent; })()`), 'the header-less app in its owner\'s viewer');
  stepOk('an app that sends no framing headers shows in the lens in the owning instance\'s viewer');
  // On project hosts the lens's own policy names, beside the hub, only the host of the project that
  // lists the preview (C24), so another project's viewer can't hold the lens at all, whether the app
  // sends framing headers or none: Chrome refuses the lens's frame by its frame-ancestors.
  await browser.navigate(tab, `http://other.box.localhost:${G}/view/preview/${name}`);
  await until(() => browser.refusedFrame((u) => u === otherLens), 'the lens to be refused in another project\'s viewer (X-Frame-Options and frame-ancestors \'none\')', 15000);
  await browser.navigate(tab, `http://other.box.localhost:${G}/view/preview/${plainName}`);
  await until(() => browser.refusedFrame((u) => u === `${plainLens}?route=%2F&from=other`), 'the lens to be refused in another project\'s viewer (no framing headers)', 15000);
  stepOk('another project\'s viewer is refused the lens, with framing headers or none: its policy names only the project that lists the preview');

  // --- the owner's view of a public page: what the box serves for standin/mock, bound to the stand-in ---
  const gwDir = path.join(base, 'gateway');
  const copy = '<!doctype html><p id="art">the box\'s own copy</p>';
  const sha = crypto.createHash('sha256').update(copy).digest('hex');
  fs.mkdirSync(path.join(gwDir, 'public', 'blobs'), { recursive: true });
  fs.writeFileSync(path.join(gwDir, 'public', 'blobs', sha), copy);
  const sf = path.join(gwDir, 'state.json');
  const st = JSON.parse(cliRead(fs.readFileSync, fs, sf, 'utf8'));
  st.public = { ...(st.public ?? {}), standin: { root: '/srv/standin', port: SP, artifacts: { mock: { tree: T, title: 'Mock', at: new Date().toISOString(), files: { 'index.html': { sha256: sha, size: Buffer.byteLength(copy) } } } } } };
  fs.writeFileSync(sf, JSON.stringify(st, null, 2));
  // published pages are on their project's own name now, at /<slug>/; the owner's visit is sent to
  // the wrapper on the box's own name (/w/<project>/<slug>/), off the dashboard's origin
  const page = `${inst}/mock/`;
  const wrapped = `${pub}/w/standin/mock/`;
  await browser.navigate(tab, page);
  await until(() => (tab.url ?? '') === wrapped, 'the owner\'s visit sent to the wrapper on the box');
  // the gateway reads the hub's list every 10 s: the stand-in has been listed far longer than that
  const viewerFrame = await until(() => browser.frameWhere(`${inst}/view/artifact/mock?at=tree:${T}&w=`), 'the viewer in the owner\'s view, under the wrapper\'s grant');
  assert.match(viewerFrame.url, /&w=\d+\.[\w-]{22}$/, viewerFrame.url);
  const shown = await until(() => browser.evalIn(`${inst}/c/`, `(() => { const p = document.getElementById('art'); return p && p.textContent + '|' + getComputedStyle(p).color; })()`), 'the artifact in the viewer in the owner\'s view');
  assert.equal(shown, 'the instance at the published tree|rgb(1, 2, 3)');
  assert.match(await browser.evalIn(wrapped, 'document.querySelector(\'header\').textContent'), /Public · standin\/mock/);
  stepOk('signed in, the public link is the owner\'s view on the box: the viewer at the published tree, the artifact under its capability, each frame allowed by every ancestor');
  await browser.click(wrapped, wrapped, 'header a');
  await until(() => (tab.url ?? '') === `${page}?plain`, 'the plain link');
  assert.equal(await browser.evalIn(`${page}?plain`, 'document.getElementById(\'art\').textContent + \'|\' + document.querySelectorAll(\'iframe\').length'), 'the box\'s own copy|0');
  stepOk('"Open it as the public sees it" is the box\'s own copy, plain');
}

// ===== the same chain against the real kit (PR 3): the owner's view of a public page frames the
// project's own dashboard's viewer, which frames the artifact at the published tree, with its lens.
// Every frame must be allowed by every ancestor: the wrapper (the box's own name, /w/), the viewer (the
// project's name, under the wrapper's w= grant), the artifact (under its capability, at the bound tree). =====
async function kitViewers({ G, DASH, tab, goal }) {
  // the dashboard's project's name, demo, which serves its published pages too
  const inst = `http://demo.box.localhost:${G}`;
  const rel = 'docs/devteam/project/artifacts/mock';
  // the page writes its own address (under /c/<capability>/ when framed on a box) into its title and
  // an attribute, so the lens's every answer about it has the capability to leave out
  const page = '<!doctype html><html><head><style>body{margin:0}#art{position:absolute;left:20px;top:20px;width:200px;height:40px;margin:0}</style></head><body><p id="art">the kit\'s published mock</p><script>document.title = "Mock at " + location.href; document.getElementById("art").dataset.from = location.pathname;</script></body></html>';
  fs.mkdirSync(path.join(repo, rel), { recursive: true });
  fs.writeFileSync(path.join(repo, rel, 'artifact.json'), JSON.stringify({ v: 1, title: 'Mock', summary: 'A published page', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(repo, rel, 'index.html'), page);
  git(['add', '-A', rel]);
  git(['commit', '-qm', 'artifact: mock']);
  const T = git(['rev-parse', `HEAD:${rel}`]);
  // the box's copy of what was published, bound to this dashboard
  const gwDir = path.join(base, 'gateway');
  const sha = crypto.createHash('sha256').update(page).digest('hex');
  fs.mkdirSync(path.join(gwDir, 'public', 'blobs'), { recursive: true });
  fs.writeFileSync(path.join(gwDir, 'public', 'blobs', sha), page);
  const sf = path.join(gwDir, 'state.json');
  const st = JSON.parse(cliRead(fs.readFileSync, fs, sf, 'utf8'));
  st.public = { ...(st.public ?? {}), demo: { root: fs.realpathSync(repo), port: DASH, artifacts: { mock: { tree: T, title: 'Mock', at: new Date().toISOString(), files: { 'index.html': { sha256: sha, size: Buffer.byteLength(page) } } } } } };
  fs.writeFileSync(sf, JSON.stringify(st, null, 2));
  // the owner's visit to the public link is sent to the wrapper on the box's own name, off the
  // dashboard's origin: framed by its own origin, the dashboard's page stops itself
  const wrapper = `http://box.localhost:${G}/w/demo/mock/`;
  const viewer = `${inst}/view/artifact/mock?at=tree:${T}`;
  await browser.navigate(tab, `${inst}/mock/`);
  await until(() => (tab.url ?? '') === wrapper, 'the owner\'s visit sent to the wrapper on the box');
  await browser.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
  const vf = await until(() => browser.frameWhere(viewer), 'the kit\'s viewer in the owner\'s view');
  assert.match(vf.url, /^[^#]*\?at=tree:[0-9a-f]{40}&w=\d+\.[\w-]{22}$/, `the viewer under the wrapper's grant: ${vf.url}`);
  await until(() => browser.evalMain(viewer, `document.getElementById('av-title').textContent === 'Mock' && document.getElementById('av-where').textContent === 'the published version' && TS.ready`), 'the viewer\'s bar, and its lens answering through the chain');
  const shown = await until(() => browser.evalIn(`${inst}/c/`, `(() => { const p = document.getElementById('art'); return p && p.textContent; })()`), 'the artifact at the published tree, under its capability');
  assert.equal(shown, 'the kit\'s published mock');
  assert.match(await browser.evalIn(`${inst}/c/`, 'location.pathname'), new RegExp(`^/c/\\d+\\.[\\w-]{16}\\.[\\w-]{22}/artifact/tree/${T}/mock/$`));
  stepOk('signed in, the public link frames the real kit\'s viewer (under the wrapper\'s w= grant) at the published tree, and the artifact in it (at the bound tree, under its capability) answers through its lens');

  // the keyboard, before any click: the wrapper's frame has autofocus (decision 16), so Shift reaches
  // the viewer; a Chrome that keeps it out must show the hint instead. The hint is checked twice a
  // second, so wait for it to agree with where the focus is.
  const focused = await until(async () => { const [f, h] = await browser.evalIn(viewer, `[document.hasFocus(), document.getElementById('av-hint').hidden]`); return f === h ? { f } : null; }, 'the hint to say where the keyboard is');
  if (focused.f) {
    await browser.shift(tab, true);
    await until(() => browser.evalIn(viewer, `!document.getElementById('av-over').hidden`), 'the overlay, Shift held with no click first');
    await browser.shift(tab, false);
    await until(() => browser.evalIn(viewer, `document.getElementById('av-over').hidden`), 'the overlay down with Shift');
    stepOk('with no click first, the wrapper\'s autofocus gives the viewer the keyboard: Shift raises the overlay, and no hint shows');
  } else {
    assert.equal(await browser.evalIn(viewer, `document.getElementById('av-hint').textContent`), 'Click the page, then hold Shift to point at something');
    stepOk('with no click first and no keyboard in the viewer, its hint says to click the page');
  }

  // what the lens says to the viewer from here on, heard in the viewer's own page; a reload of the
  // frame makes it say ready again, with the page's title
  await browser.evalMain(viewer, `(() => { const f = document.getElementById('av-frame'); window.dtHeard = []; addEventListener('message', (e) => { if (e.source === f.contentWindow && e.data && e.data.lens === 1) dtHeard.push(JSON.stringify(e.data)); }); document.getElementById('av-reload').click(); return true; })()`);
  await until(() => browser.evalMain(viewer, `TS.ready && dtHeard.some((m) => JSON.parse(m).type === 'ready')`), 'the lens to say ready again, heard');

  // a thread on the published page, from inside the owner's view: the viewer's own fetches through the gateway
  const off = await browser.evalIn(wrapper, `(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  const inner = await browser.evalIn(viewer, `(() => { const r = document.getElementById('av-frame').getBoundingClientRect(); return { x: r.left, y: r.top }; })()`);
  const x = off.x + inner.x + 60;
  const y = off.y + inner.y + 30;
  // a click in the viewer's bar makes sure of the keyboard either way
  const bar = await browser.evalIn(viewer, `(() => { const r = document.getElementById('av-title').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await browser.mouseAt(tab, off.x + bar.x, off.y + bar.y, 0, true);
  await until(() => browser.evalIn(viewer, `document.hasFocus() && document.getElementById('av-hint').hidden`), 'no "click the page" hint once the viewer has the keyboard');
  await browser.shift(tab, true);
  await until(() => browser.evalIn(viewer, `!document.getElementById('av-over').hidden`), 'the overlay, Shift held');
  await browser.mouseAt(tab, x, y, 8);
  await until(() => browser.evalIn(viewer, `document.getElementById('tl-chip').textContent.length > 0 && !document.getElementById('tl-hl').hidden`), 'the paragraph named');
  await browser.mouseAt(tab, x, y, 8, true);
  await browser.shift(tab, false);
  await until(() => browser.evalMain(viewer, `TL.draft?.subject?.anchor?.selector === '#art'`), 'a thread about to start on it');
  await browser.evalIn(viewer, `document.getElementById('tl-c-text').focus()`);
  await browser.typeIn(tab, 'Say who it is for');
  await browser.enter(tab);
  const th = await until(() => JSON.parse(dt(['thread', 'list', '--json'])).find((x2) => x2.subject?.kind === 'artifact' && x2.subject.slug === 'mock'), 'the thread in the log');
  assert.deepEqual([th.subject.at, th.subject.path, th.subject.anchor?.selector, th.turns[0].text], [`tree:${T}`, 'index.html', '#art', 'Say who it is for']);
  await until(() => browser.evalIn(viewer, `!!document.querySelector('#av-pins .tl-pin')`), 'its pin on the published page');
  stepOk('a Shift+click in the owner\'s view starts a thread on the published version, and pins it');

  // the capability the artifact's frame is under is in none of it: not in what the lens said (its
  // ready, its answers about the point, the rects for the pin), not in the saved subject, not in the log
  const cap = (await browser.evalIn(`${inst}/c/`, 'location.pathname')).split('/')[2];
  const [, sid, capMac] = cap.split('.');
  const heard = (await browser.evalMain(viewer, 'dtHeard')).join('\n');
  for (const t of ['ready', 'hit-reply', 'rects']) assert.ok(heard.includes(`"type":"${t}"`), `the lens said ${t}: ${heard.slice(0, 400)}`);
  assert.ok(heard.includes(`/artifact/tree/${T}/mock/`), `the page told its own address, cut: ${heard.slice(0, 400)}`);
  const logs = [path.join(repo, 'docs/devteam/run'), path.join(repo, 'docs/devteam/project/log')].filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d, { recursive: true }).filter((f) => String(f).endsWith('.jsonl')).map((f) => cliRead(fs.readFileSync, fs, path.join(d, String(f)), 'utf8'))).join('\n');
  assert.ok(logs.includes('Say who it is for'), 'the log files read are the ones the thread is in');
  for (const [what, text] of [['a lens message', heard], ['the saved subject', JSON.stringify(th.subject) + dt(['thread', 'show', th.id, '--json'])], ['the log', logs]]) {
    for (const bit of ['/c/', sid, capMac]) assert.ok(!text.includes(bit), `${what} holds ${bit === '/c/' ? 'a /c/ path' : 'the capability'}: ${text.slice(Math.max(0, text.indexOf(bit) - 80), text.indexOf(bit) + 80)}`);
  }
  stepOk('no /c/ capability in any lens message, the saved subject or the log, though the page wrote its own address into what the lens reads');

  // the wrapper's grant stays in the viewer's URL, so a reload inside the wrapper is still allowed there
  assert.match(await browser.evalIn(viewer, 'location.search'), /[?&]w=\d+\.[\w-]{22}$/);
  await browser.evalIn(viewer, 'location.reload(), true').catch(() => {});
  await until(() => browser.evalMain(viewer, `TS.ready && document.getElementById('av-title').textContent === 'Mock' && !!document.querySelector('#av-pins .tl-pin')`), 'the viewer again after a reload in the wrapper');
  assert.match((await browser.frameWhere(viewer)).url, /&w=\d+\.[\w-]{22}$/);
  stepOk('the viewer keeps the wrapper\'s grant in its URL: reloaded inside the wrapper, it loads, its lens and pin with it');

  // A new tab from the viewer inside the wrapper has no handle on it: the viewer's own way out, a link
  // into the dashboard in a turn (a real click; the viewer opens it noopener), and a window.open that
  // asks for one, which the wrapper's opener policy cuts (a cross-origin frame in a same-origin-COOP
  // page opens popups with no opener).
  dt(['thread', 'reply', th.id, `It is for the goal ${goal}`], { DEVTEAM_ROLE: 'supervisor' });
  // the pin opens the card; it is drawn again as the thread's turns come in, so click it until the card is open
  await until(async () => {
    if (await browser.evalIn(viewer, `!!document.querySelector('#tl-c-turns a[href^="#goal/"]')`)) return true;
    if (await browser.evalIn(viewer, `document.getElementById('tl-card').hidden`)) await browser.click(wrapper, viewer, '#av-pins .tl-pin').catch(() => {});
    return false;
  }, 'the supervisor\'s turn, with the goal linked, in the card');
  const popup = async (open, what) => {
    const before = new Set(browser.pages().map((s) => s.targetId));
    const handle = await open();
    const p = await until(() => browser.pages().find((s) => !before.has(s.targetId) && (s.url ?? '').startsWith(`${inst}/`)), `the new tab (${what})`);
    const opener = await until(async () => { const tree = await browser.treeOf(p); if (!tree) return null; const r = await browser.evalFrame({ session: p, frameId: tree.frameTree.frame.id }, `document.readyState !== 'loading' && String(window.opener === null)`); return r || null; }, `the new tab to load (${what})`);
    await browser.cdp.send('Target.closeTarget', { targetId: p.targetId });
    await browser.cdp.send('Page.bringToFront', {}, tab.sessionId).catch(() => {});
    assert.equal(opener, 'true', `${what}: window.opener in the new tab`);
    return handle;
  };
  await popup(() => browser.click(wrapper, viewer, '#tl-c-turns a[href^="#goal/"]'), 'a link in a turn');
  const handle = await popup(() => browser.evalMain(viewer, `window.open('/', '_blank') === null`, { gesture: true }), 'window.open asking for an opener');
  assert.equal(handle, true, 'window.open gave the viewer no handle on the new tab');
  stepOk('a tab opened from the viewer inside the wrapper has window.opener === null: from a link in a turn, and from a window.open that asks for one');

  // and the grant is what lets the viewer in: without w=, it is refused inside the wrapper. (The
  // artifact's own ancestors are the project's host and the box, as in the hub: what the viewer frames
  // is the viewer's to choose once it is in.)
  await browser.evalIn(wrapper, `(document.querySelector('iframe').src = ${JSON.stringify(viewer)}, true)`);
  await until(() => browser.refusedFrame((u) => u === viewer), 'the viewer without the wrapper\'s grant to be refused', 15000);
  stepOk('inside the wrapper, the viewer without its w= grant is refused');
}

async function main() {
  // --only threads: the thread layer alone (no Vite, no npm, no gateway)
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
  if (only && only !== 'threads') throw new Error(`--only takes threads, not ${only}`);
  const block = await portBlock(34);
  const HUB = block;
  const DASH = block + 1;
  env = { ...process.env, TMUX_TMPDIR: tmuxDir, DEVTEAM_HUB_PORT: String(HUB), DEVTEAM_PORT_BASE: String(block + 1), DEVTEAM_CSWAP: 'off', PATH: `${nodeBin}${path.delimiter}${process.env.PATH}`, DEVTEAM_PREVIEW_TICK_MS: '1000', DEVTEAM_OWN_KIT: '1' };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE', 'DEVTEAM_PUBLIC_URL', 'DEVTEAM_PREVIEWS', 'PORT', 'DEVTEAM_SUPERVISOR']) delete env[k];
  // a HOME of its own, and with it DEVTEAM_BOX=off: on a devteam box the kit would read the box's own files, its gateway's key among them
  Object.assign(env, { HOME: path.join(base, 'home'), DEVTEAM_BOX: 'off' });
  fs.mkdirSync(env.HOME);
  makeRepo();
  const app = only ? null : makeApp();
  const pane = standIn();
  env.DEVTEAM_SUPERVISOR = pane.target;
  startDashboard(DASH);
  browser = await new Browser().start(path.join(base, 'chrome'));
  // the laptop half leaves the hub open, framing this same dashboard: closed, so a step here reads the thread tab's page
  // and the preview it offered, still running, is the app the viewer's threads are on
  if (!only) { const lap = await laptop({ HUB, DASH, app }); await previewThreads({ DASH, name: lap.name, previewPort: lap.previewPort, app }); await browser.cdp.send('Target.closeTarget', { targetId: lap.hub.targetId }); }
  const goal = await threads({ DASH, pane });
  if (!only) await viaGateway({ HUB, DASH, app, G: block + 30, SP: block + 20, goal });
  say('all steps passed');
}

// Chrome, the servers, the gateway and tmux go however the run ends: a failure, a pass, Ctrl-C, or
// a throw outside the steps (stdout closed under it, by a pipe into head, is one).
let cleaned = false;
async function cleanUp(code) {
  if (cleaned) return;
  cleaned = true;
  try { await browser?.kill(); } catch {}
  for (const p of procs) { try { p.kill(); } catch {} }
  // $TMUX, set when this runs inside a tmux pane, wins over TMUX_TMPDIR: without deleting it this kills the developer's own server.
  const tenv = { ...process.env, TMUX_TMPDIR: tmuxDir }; delete tenv.TMUX; delete tenv.TMUX_PANE;
  spawnSync('tmux', ['kill-server'], { env: tenv });
  await sleep(500);
  // a process still writing under base can make the removal throw (ENOTEMPTY): that must not lose the exit code below
  if (!process.env.DEVTEAM_TEST_KEEP) { try { fs.rmSync(base, { recursive: true, force: true, maxRetries: 3 }); fs.rmSync(tmuxDir, { recursive: true, force: true }); } catch (e) { console.log(`left ${base}: ${e.code ?? e.message}`); } } else console.log(`kept ${base}`);
  process.exit(exitCode || code);
}
// A failure reported while a passing run is cleaning up (an unhandled rejection) still sets the exit code, so output and code agree.
let exitCode = 0;
const stop = (why) => { exitCode = 1; try { console.error(`FAIL ${why}`); } catch {} cleanUp(1); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(`stopped by ${sig}`));
for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => stop(e?.stack ?? e));
let failed = false;
try { await main(); } catch (e) { failed = true; console.error(`FAIL ${e.stack ?? e}`); }
await cleanUp(failed ? 1 : 0);
