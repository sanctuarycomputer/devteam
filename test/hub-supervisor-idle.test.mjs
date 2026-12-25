// The hub, for the watchdog (kit-295): a project whose supervisor stopped ticking is 'stalled' in
// hello (red, first, counted with the blocked), with main's alert and the plain line on how long,
// and no command: the command goes only to the operator's surfaces (machine status, the finding). The hellos are the
// test's own, shaped as hello --json says it (test/supervisor-watchdog.test.mjs checks the kit's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { kit, until } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HUB_APP = path.join(kit, 'apps', 'hub');
const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'index.html'), 'utf8');
// The built hub's other files, as hub-stalled's tree copy serves them (kit-1768): a regular file under dir,
// no '..' or NUL, by a type from its extension; else false, and the caller answers.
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
function hello(name, port, pulse = {}) {
  return {
    devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.57.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 },
    pulse: { state: 'moving', blocking: null, working: 1, last_activity: new Date().toISOString(), activity: Array(84).fill(0), activity_of: 'commits', attention: [], open_tickets: 2, done_tickets: 1, blocked_tickets: 0, goals_open: 1, goal: { title: `${name}'s goal`, done: 1, total: 3 }, ...pulse },
  };
}
async function listenOn(later, srv) {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
// a hub of the test's own: the built hub app, and the instances the test lists; each instance's port
// answers with an empty page
async function fixtureHub(later, n) {
  const F = { list: [], ports: [] };
  for (let i = 0; i < n; i++) F.ports.push(await listenOn(later, http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<!doctype html><title>stand-in</title>'); })));
  const hub = await listenOn(later, http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(hubHtml()); }
    if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.57.0', instances: F.list })); }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    s.writeHead(404, { 'content-type': 'application/json' });
    s.end('{}');
  }));
  F.url = `http://127.0.0.1:${hub}/`;
  return F;
}
async function hubPage(later, url) {
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  return p;
}
const cardOf = (name) => `[...document.querySelectorAll('.ov-card')].find((c) => c.querySelector('.ov-name')?.textContent === ${JSON.stringify(name)})`;
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };

test('next-moves A22: the hub row reads Stalled, red, with main\'s alert and the plain line on how long, and no command', CHROME, async (t) => {
  const later = cleanup(t);
  const F = await fixtureHub(later, 2);
  const words = "The supervisor hasn't moved for 60 min.";
  // main's alert, as hello --json carries it (quietSupervisor's closure, unchanged): the loop step's name, no command
  const alert = 'supervisor-quiet: the supervisor of mothership has not run wait for 60 min while goal:g-1 merge-it is owed (3 nudges typed): look at its terminal';
  F.list = [{ ...hello('mothership', F.ports[0], { state: 'stalled', attention: [words] }), alert }, hello('invoices', F.ports[1], { state: 'building' })];
  const p = await hubPage(later, F.url);
  await p.until('two cards', "document.querySelectorAll('.ov-card').length === 2");
  const card = await p.ev(`(() => { const c = ${cardOf('mothership')}; const pill = c.querySelector('.card-head .pill:not(.shrink)'); const lis = [...c.querySelectorAll('.ov-att li')].map((l) => ({ t: l.textContent, red: l.classList.contains('red') })); return { pill: pill?.textContent, tone: pill?.className, lis, text: c.textContent }; })()`);
  assert.equal(card.pill, 'Stalled');
  assert.match(card.tone, /\bred\b/);
  assert.deepEqual(card.lis, [{ t: alert, red: true }, { t: words, red: true }]);
  for (const cmd of [/recover/, /devteam\.mjs/, /--[a-z]/, /\btmux\b/]) assert.doesNotMatch(card.text, cmd, 'no command on the hub');
  // it sorts with the red ones first, and the summary counts it with the blocked
  assert.equal(await p.ev("document.querySelector('.ov-card .ov-name')?.textContent"), 'mothership');
  assert.match(await p.ev("document.querySelector('#ov-body > .ov-head .sum').textContent"), /1 blocked/);
});
