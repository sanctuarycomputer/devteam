// The dashboard's half of dashboard-shell@2 §10 (kit-268): it tells a hub that frames it where it is (hub-route)
// and keeps the base the hub gives it (hub-base). Headless Chrome against a real dashboard on a project of its own,
// framed by the hub's fake (test/fixtures/hub-frame-fake.html) on the hub's loopback origin. Split from
// test/dashboard-permalinks.test.mjs, so each file stays well inside CI's per-file limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const RATE = ['--stake', '1', '--urgency', '1'];
const HUB_PORT = PORTS + 2;
const enc = encodeURIComponent;
// a wait of 20 s at most (lib/kit's until waits 120 s): a missing step fails while the file is inside CI's 300 s limit
async function until(f, what = 'the condition', ms = 20000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}

// One project with a record of each peek kind the tests open, its dashboard, and a Chrome tab. Records: a goal
// with a feature (a story, its release) and a ticket on it (a card on Progress), an answered question, a message,
// a governance-free file on main, and an artifact (for the viewer's own tab).
async function linkFixture(t, name) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-links-${name}-`));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(HUB_PORT), DEVTEAM_PORT_BASE: String(PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE', 'DEVTEAM_BOX'].includes(k)) delete env[k];
  // the hub's port is the hub fake's (the dashboard's frame-ancestors names it): the dashboard starts no hub there
  env.DEVTEAM_IMAGE_HUB = String(HUB_PORT);
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, name);
  const dt = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: role ? { ...env, DEVTEAM_ROLE: role } : env, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout.trim();
  };
  const art = path.join(root, 'docs/devteam/project/artifacts/link-mock');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Link mock', summary: 'A page to view', by: 'supervisor', for: [] }));
  fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Link mock</title></head><body><p>the mock</p></body></html>\n');
  fs.mkdirSync(path.join(root, 'docs/notes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs/notes/plan.md'), '# The plan\n\nA file to peek at.\n');
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'add', '-A'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'the project'], { cwd: root });
  const ids = { feature: 'pay', story: 'PAY-S1', release: 'v0.2.0', ticket: 'pay-01-card', file: 'docs/notes/plan.md', artifact: 'link-mock' };
  const goalFrom = dt(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']).split('\n')[0].trim();
  ids.goal = dt(['goal', 'add', '--title', 'Launch checkout', '--outcome', 'admins pay alone', '--from', goalFrom]);
  dt(['feature', 'add', 'pay', '--json', JSON.stringify({ title: 'Pay', goals: [ids.goal], stories: [{ id: ids.story, text: 'admin adds a card', release: ids.release }] })]);
  dt(['ticket', 'add', ids.ticket, '--json', JSON.stringify({ title: 'card capture', feature: 'pay', component: 'pay', kind: 'build', size: 'S', risk: 'normal', serves: [ids.story], depends_on: [], touches: ['pay/**'], done_when: ['the card check passes in CI'] })]);
  ids.q = dt(['ask', '--question', 'Ship it?', '--ticket', ids.ticket, '--choices', '[{"label":"Yes"},{"label":"No"}]', ...RATE]);
  dt(['answer', ids.q, 'Yes'], null);
  ids.qOpen = dt(['ask', '--question', 'Which way?', '--ticket', ids.ticket, '--choices', '[{"label":"Left"},{"label":"Right"}]', ...RATE]);
  ids.thread = dt(['send', ids.ticket, 'take the card form first', '--kind', 'info']);
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setScrollbarsHidden', { hidden: true });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const origin = `http://127.0.0.1:${port}`;
  const evNav = (expr) => p.ev(expr).catch((e) => { if (/navigated or closed|Cannot find context|context was destroyed|Execution context/i.test(e.message)) return false; throw e; });
  const soon = (expr, what, ms) => until(() => evNav(expr), what, ms);
  const DRAWN = "location.protocol === 'http:' && document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')";
  // a fresh visit (a new document, its history afresh): its first route is a cold one. before: script run before
  // the page's own, on every document of the visit (a store seeded, a listener). Gives history.length as the visit
  // arrived (about:blank's, plus the visit's own entry): a cold rewrite in place adds nothing to it
  const load = async (hash, { before = null, at = origin } = {}) => {
    await p.send('Page.resetNavigationHistory');
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    const blank = await p.ev('history.length');
    let script = null;
    if (before) script = (await p.send('Page.addScriptToEvaluateOnNewDocument', { source: before })).identifier;
    await p.send('Page.navigate', { url: `${at}/${hash}` });
    await soon(DRAWN, `${hash} drawn`);
    if (script) await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
    return blank + 1;
  };
  return { p, port, origin, root, ids, dt, soon, load, evNav, later };
}

// the page shown, alone
const SHOWN = "[...document.querySelectorAll('main > section[data-page]')].filter((s) => getComputedStyle(s).display !== 'none').map((s) => s.dataset.page).join()";
// a peek of that kind open and at rest
const PEEK = (kind) => `(!document.getElementById('drawer').hidden && document.body.classList.contains('peek-open') && DRAWER.kind === ${JSON.stringify(kind)} && getComputedStyle(document.getElementById('drawer')).transform === 'none' && !document.getElementById('drawer').getAnimations().some((a) => a.transitionProperty === 'transform'))`;
const NO_PEEK = "(document.getElementById('drawer').hidden && !document.body.classList.contains('peek-open'))";
const THREADS_OPEN = "document.body.classList.contains('threads-open')";
const at = (hash) => `location.hash === ${JSON.stringify(hash)}`;
const stamped = "typeof history.state?.page === 'string'";
// a link on the page shown, clicked as the owner would (a hash assigned by a click on an <a>)
const linkOn = async (p, page, href) => {
  await p.ev(`(() => { document.querySelector('#t-link')?.remove(); const a = document.createElement('a'); a.id = 't-link'; a.href = ${JSON.stringify(href)}; a.textContent = 'a link'; document.querySelector(${JSON.stringify(`#${page}`)}).prepend(a); })()`);
  await p.click('#t-link');
};
const closePeek = (p) => p.ev("document.getElementById('drawer-close').click()");

// The hub's fake, served on the hub's loopback origin (the dashboard's frame-ancestors names it), and a page of
// the test's own that records what a top window receives.
const FAKE = fs.readFileSync(path.join(here, 'fixtures/hub-frame-fake.html'));
const serveHub = () => new Promise((resolve, reject) => {
  const s = http.createServer((req, res) => {
    if (new URL(req.url, 'http://x').pathname !== '/hub-frame-fake.html') { res.writeHead(404); return void res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(FAKE);
  });
  s.on('error', reject);
  s.listen(HUB_PORT, '127.0.0.1', () => resolve(s));
});
// what the hub fake received from the frame: each hub-route's head, in order
const ROUTES = "JSON.stringify(window.__log.filter((x) => x.got === 'hub-route').map((x) => x.head))";

test('hub-route: framed by the hub, after its first hub-base, for every change of the address', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, ids, origin, soon, load, evNav, later } = await linkFixture(t, 'hubroute');
  const hub = await serveHub();
  later(() => new Promise((r) => hub.close(r)));
  const hubO = `http://127.0.0.1:${HUB_PORT}`;
  const T = ids.ticket;
  const routes = async () => JSON.parse(await p.ev(ROUTES));
  const inFrame = (expr) => p.evIn(origin, expr).catch(() => false);
  const frameSoon = (expr, what) => until(() => inFrame(expr), what);
  const open = async (head, hold) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `${hubO}/hub-frame-fake.html?key=proj&src=${enc(`${origin}/${head}`)}${hold ? '&hold=1' : ''}` });
    await until(() => evNav('Array.isArray(window.__log)'), 'the hub fake');
    await frameSoon("document.readyState === 'complete' && !!document.querySelector('main') && !document.querySelector('main.waiting')", 'the framed dashboard drawn');
  };
  await t.test('nothing before hub-base; then the current head at once, to the hub-base origin', async () => {
    await open('#board', true);
    await inFrame("location.hash = '#goals'");
    await frameSoon("location.hash === '#goals'", 'the frame on Goals');
    await p.ev('new Promise((r) => setTimeout(r, 800))');
    assert.deepEqual(await routes(), [], 'no hub-route before the first hub-base');
    await p.ev('window.__release()');
    await until(async () => JSON.stringify(await routes()) === JSON.stringify(['#goals']), 'the head at once');
    assert.equal(await p.ev("window.__log.find((x) => x.got === 'hub-route').accepted"), true, 'accepted: from the frame, at its origin');
    // the target is the hub-base message's origin, kept beside the base: never '*'
    assert.equal(await inFrame('HUB_ORIGIN'), hubO, "posted to the hub-base message's origin");
  });
  await t.test('one for each change: a peek, Threads opened and closed, a thread changed under the peek, the peek closed', async () => {
    await open('#board');
    await until(async () => (await routes()).at(-1) === '#board', 'the first head');
    const last = async () => (await routes()).at(-1);
    await inFrame(`location.hash = '#ticket/${T}'`);
    const tk = `#board?p=${enc(`ticket/${T}`)}`;
    await until(async () => (await last()) === tk, 'the peek, canonical');
    await frameSoon(PEEK('ticket'), 'the peek open');
    const len = await inFrame('history.length');
    // Threads opened under the peek: replaceState, p kept
    await inFrame("thGo({ th: 'open' })");
    await until(async () => (await last()) === `#board?th=open&p=${enc(`ticket/${T}`)}`, 'Threads opened under the peek');
    // a t changed under the peek: replaceState, p kept
    await inFrame("thGo({ th: 'open', t: 't-20261101-000000000-owner' })");
    await until(async () => (await routes()).some((h) => /[?&]t=t-20261101-000000000-owner(&|$)/.test(h ?? '') && h.endsWith(`&p=${enc(`ticket/${T}`)}`)), 't under the peek, p kept');
    await inFrame("thGo({ th: null, t: null })");
    await until(async () => (await last()) === tk, 'Threads closed under the peek');
    assert.equal(await inFrame('history.length'), len, 'the three Threads changes under the peek made no entry');
    await inFrame("document.getElementById('drawer-close').click()");
    await until(async () => (await last()) === '#board', 'the peek closed');
    // every route the hub was sent is the frame's hash as it was then: the last is where it is now
    assert.equal(await last(), await inFrame('location.hash'));
  });
  await t.test('a head over 2,048 characters is sent as null', async () => {
    await open('#board');
    const long = `#file?path=${enc(`docs/${'a'.repeat(2100)}.md`)}`;
    await inFrame(`location.hash = ${JSON.stringify(long)}`);
    await until(async () => (await routes()).at(-1) === null, 'null');
    assert.equal(await p.ev('location.hash'), '#proj', 'the hub shows the bare key');
  });
  await t.test('nothing is posted when not framed, or from the artifact viewer', async () => {
    const listen = "window.__heard = []; addEventListener('message', (e) => { if (e.data?.devteam === 'hub-route') window.__heard.push(e.data.head); });";
    await load('#board', { before: listen });
    await p.ev(`location.hash = '#ticket/${T}'`);
    await soon(PEEK('ticket'), 'the peek');
    await p.ev("window.postMessage({ devteam: 'hub-base', base: 'https://h.example/#p/' }, '*')");
    await p.ev('new Promise((r) => setTimeout(r, 600))');
    assert.deepEqual(await p.ev('window.__heard'), [], 'top level: nothing');
    // the viewer's own page, framed by the hub
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `${hubO}/hub-frame-fake.html?key=proj&src=${enc(`${origin}/view/artifact/${ids.artifact}?at=main#x`)}` });
    await until(() => evNav("Array.isArray(window.__log) && window.__log.some((x) => x.sent === 'hub-base')"), 'hub-base sent to the viewer');
    await frameSoon("typeof VIEWER !== 'undefined' && !!VIEWER && document.readyState === 'complete'", 'the viewer running in the frame');
    await p.ev('new Promise((r) => setTimeout(r, 1000))');
    assert.deepEqual(await routes(), [], 'the viewer: nothing');
  });
});

test('hub-base: an http(s) base without credentials is kept, any other ignored', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 240000 }, async (t) => {
  const { p, origin, later, evNav } = await linkFixture(t, 'hubbase');
  const hub = await serveHub();
  later(() => new Promise((r) => hub.close(r)));
  const hubO = `http://127.0.0.1:${HUB_PORT}`;
  await p.send('Page.navigate', { url: `${hubO}/hub-frame-fake.html?key=proj&src=${enc(`${origin}/#board`)}` });
  await until(() => evNav('Array.isArray(window.__log)'), 'the hub fake');
  const inFrame = (expr) => p.evIn(origin, expr).catch(() => undefined);
  await until(async () => (await inFrame('HUB_BASE')) === `${hubO}/hub-frame-fake.html#proj/`, "the hub fake's own base kept");
  // the fake sends its base again after the route the first base brought: let that one land before the test's own
  await until(() => p.ev("window.__log.some((x) => x.sent === 'hub-base' && x.why === 'hub-route')"), "the fake's second base sent");
  await p.ev('new Promise((r) => setTimeout(r, 300))');
  // from the hub's window, as the hub sends it
  const send = (base) => p.ev(`document.getElementById('f').contentWindow.postMessage({ devteam: 'hub-base', base: ${JSON.stringify(base)} }, ${JSON.stringify(origin)})`);
  await send('https://h.example/#p/');
  await until(async () => (await inFrame('HUB_BASE')) === 'https://h.example/#p/', 'an https base kept');
  for (const bad of ['javascript:alert(1)//', 'data:text/html,x', 'http://u:pw@h.example/#p/', 'https://u@h.example/#p/']) {
    await send(bad);
    await p.ev('new Promise((r) => setTimeout(r, 300))');
    assert.equal(await inFrame('HUB_BASE'), 'https://h.example/#p/', `${bad}: ignored, the last good base stays`);
  }
});

// Done-when 5: hub-route goes only to the origin of the hub-base it accepted, never to any origin
test('hubRoutePost posts hub-route only to HUB_ORIGIN', () => {
  const page = fs.readFileSync(path.join(here, '../docs/devteam/dashboard/index.html'), 'utf8');
  const m = page.match(/\/\* hubRoutePost start \*\/([\s\S]*?)\/\* hubRoutePost end \*\//);
  assert.ok(m, 'the hubRoutePost region');
  const posts = m[1].match(/\.postMessage\(([^;]*)\)\s*;/g) ?? [];
  assert.ok(posts.length >= 1, 'it posts');
  for (const call of posts) assert.match(call, /,\s*HUB_ORIGIN\s*\)\s*;$/, `${call}: to HUB_ORIGIN`);
  assert.doesNotMatch(m[1], /postMessage\([^;]*['"]\*['"]/, "never to '*'");
});
