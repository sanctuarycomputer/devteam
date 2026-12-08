// kit-656: the canvas's sessions (canvas@1 §3 to §8, test/contracts/canvas.md) on a real dashboard: the
// /canvas socket, GET /api/canvas/doc and the guard every canvas POST passes. The client, the shapes and
// the exchanges are the contract's own (test/lib/canvas-fake.mjs, test/fixtures/canvas/). The clock is
// real: every wait is for a message or a close, with a deadline, and nothing asserts a window of ms.
// Saving is kit-657's, so no `saved` comes yet: the replay leaves it out of what a fixture expects.
// Ports: the gateway's hub +0, the dashboard +3 (the gateway serves instances of that block alone), the
// gateway +40, the dashboards' own hubs +60 and +61.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, fleetFixture, PORTS, startDashboard, testDir, write } from './lib/kit.mjs';
import { openCanvas, request } from './lib/canvas-fake.mjs';

const FIX = path.join(testDir, 'fixtures', 'canvas');
const ART = 'docs/devteam/project/artifacts';
const fixture = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
const MINIMAL = fixture('doc-minimal.json');
const WAIT = 20000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = async (p, what, ms = WAIT) => {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what}: not within ${ms} ms`)), ms); });
  try { return await Promise.race([p, late]); } finally { clearTimeout(timer); }
};
async function until(fn, what, ms = WAIT) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`${what}: not within ${ms} ms`);
    await sleep(10);
  }
}

// A project with canvases open for editing, a stub gh (its answer and its calls in files), and a kit
// whose routes end with a stub canvas POST, /api/canvas/stub, after the canvas's own.
function project(name, hub, env = {}) {
  const F = fleetFixture(name);
  const calls = path.join(F.base, 'gh.log');
  const mode = path.join(F.base, 'gh.mode');
  write(mode, 'PRIVATE');
  write(calls, '');
  write(path.join(F.base, 'bin', 'gh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${calls}'\nm=$(cat '${mode}')\n[ "$m" = fail ] && exit 1\n[ "$m" = slow ] && sleep 30\necho "$m"\n`);
  fs.chmodSync(path.join(F.base, 'bin', 'gh'), 0o755);
  const scripts = path.join(F.old, 'docs/devteam/scripts');
  const ends = 'dashRoutesApp, dashRoutesOwner];';
  const routes = fs.readdirSync(scripts, { recursive: true }).map((f) => path.join(scripts, String(f))).filter((f) => f.endsWith('.mjs') && fs.readFileSync(f, 'utf8').includes(ends));
  if (routes.length) {
    assert.equal(routes.length, 1, 'one file holds DASHBOARD_ROUTES');
    fs.writeFileSync(routes[0], fs.readFileSync(routes[0], 'utf8').replace(ends, "dashRoutesApp, (D, req, res, q) => (q.u.pathname === '/api/canvas/stub' ? D.send(res, 200, 'text/plain', 'stub ran') : DASH_NEXT), dashRoutesOwner];"));
  }
  const dirOf = (slug) => path.join(F.old, '.worktrees', `chore-canvas-${slug}`, ART, slug);
  // a canvas open for editing: its folder in a worktree named for it
  const canvas = (slug, doc = MINIMAL, images = []) => {
    write(path.join(dirOf(slug), 'canvas.json'), typeof doc === 'string' ? doc : `${JSON.stringify(doc, null, 2)}\n`);
    for (const f of images) { fs.mkdirSync(path.join(dirOf(slug), 'images'), { recursive: true }); fs.copyFileSync(path.join(FIX, 'images', f), path.join(dirOf(slug), 'images', f)); }
    return slug;
  };
  // on a free port, or on `at`, in this file's own block
  const start = async (at = null) => {
    const e = F.env({ DEVTEAM_HUB_PORT: String(hub), DEVTEAM_GH_TIMEOUT_MS: '3000', PATH: `${path.join(F.base, 'bin')}${path.delimiter}${process.env.PATH}`, ...env });
    if (at === null) { const { dash, port } = await dashboardOnFreePort(F.old, e); return { dash, port, url: `http://127.0.0.1:${port}` }; }
    const dash = startDashboard(F.old, e, ['--port', String(at)]);
    const port = at;
    try { await until(() => { assert.equal(dash.p.exitCode, null, `the dashboard exited: ${dash.out().slice(-800)}`); return /dashboard on http/.test(dash.out()); }, 'the dashboard', 120000); } catch (err) { await dash.stop(); throw err; }
    return { dash, port, url: `http://127.0.0.1:${port}` };
  };
  return { F, calls, mode, dirOf, canvas, start };
}

let shared = null;
const board = () => (shared ??= (async () => { const P = project('canvas-session', PORTS + 60); return { ...P, ...await P.start(PORTS + 3) }; })());
after(async () => { if (shared) { const B = await shared; await B.dash.stop(); B.F.done(); } });

const clients = new Set();
const person = (id, level) => ({ 'x-devteam-person': `${id};name=${encodeURIComponent(`N ${id}`)}`, ...(level ? { 'x-devteam-level': level } : {}) });
async function open(url, slug, headers = {}, opts = {}) {
  const c = await within(openCanvas(url, { slug, headers, ...opts }), `the upgrade for ${slug}`);
  clients.add(c);
  return c;
}
async function join(url, slug, headers, opts) {
  const c = await open(url, slug, headers, opts);
  assert.equal(c.status, 101, `${slug}: upgraded`);
  assert.ok(c.you, `${slug}: welcomed`);
  return c;
}
const check = (name, fn) => test(`canvas session: ${name}`, { timeout: 240000 }, async (t) => {
  try { await fn(t); } finally { const all = [...clients]; clients.clear(); for (const c of all) c.destroy(); await Promise.all(all.map((c) => within(c.closed, 'a client closed'))); }
});
// the server has read everything `c` sent before this, and `c` everything the server sent it before
let trips = 0;
async function roundTrip(c) {
  const tag = `t${++trips}`;
  c.frame(Buffer.from(tag), { opcode: 9 });
  await until(() => c.controls.some((k) => k.opcode === 10 && k.payload.toString() === tag), 'the round trip');
}
const code = (c, what) => within(c.closed, `${what}: closed`);
const get = (url, slug, q = '') => request(`${url}/api/canvas/doc?slug=${slug}${q}`);
const client = () => crypto.randomBytes(8).toString('hex');
const PAGE = MINIMAL.pages[0].id;
const rename = (name, c = client(), seq = 1) => ({ t: 'edit', client: c, seq, ops: [{ op: 'set', id: PAGE, prop: 'name', value: name }] });

check('every other owner POST answers each mix of Origin, Sec-Fetch-Site and type as before the guard was shared', async () => {
  const B = await board();
  // [Sec-Fetch-Site, Origin, the four strict kinds take it, the rest do]; null is not sent
  const mixes = [
    ['same-origin', B.url, true, true], ['same-origin', null, false, true], [null, B.url, false, true], [null, null, false, false],
    ['same-origin', 'null', false, false], ['same-origin', 'http://evil.example', false, false], [null, 'null', false, false], [null, 'http://evil.example', false, false],
    ['cross-site', B.url, false, false], ['cross-site', null, false, false], ['same-site', B.url, false, false], ['none', B.url, false, false],
  ];
  const routes = [['secret', true], ['review-draft', true], ['review-answer', true], ['pane-answer', true], ['owner-setting', true], ['answer', false], ['thread-resolve', false]];
  for (const [route, strict] of routes) {
    for (const [site, origin, ifStrict, ifNot] of mixes) {
      for (const type of ['application/json', 'application/json; charset=utf-8', 'text/plain', null]) {
        // an empty body: a POST the guard takes is refused by its own route, so nothing is done. The
        // level header changes nothing here: the gateway refuses a View person's POST before this
        const r = await request(`${B.url}/api/${route}`, { method: 'POST', headers: { 'Sec-Fetch-Site': site, Origin: origin, 'Content-Type': type, ...person('p-v', 'view') }, body: '{}' });
        const refused = r.status === 403 && r.body.toString().includes("owner actions only from this dashboard's own page");
        const want = (strict ? ifStrict : ifNot) && !!type?.startsWith('application/json');
        assert.equal(!refused, want, `${route}, Sec-Fetch-Site ${site}, Origin ${origin}, ${type}: ${want ? 'past the guard' : 'refused'} (${r.status})`);
      }
    }
  }
});
