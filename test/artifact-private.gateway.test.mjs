// Private artifacts on the cloud box (cloud/gateway.mjs, Publish): the gateway never publishes one,
// whatever is posted to it. The kit's manifest refuses it (403, private), the confirm page greys it
// out ("private: never published"), a hand-made POST is refused, and so is a manifest that hides it,
// from the artifact.json bytes the gateway fetched itself. A page already public that becomes private
// comes down at the next publish run, or when its confirm page opens, and the result says so.
// A real kit's dashboard is the instance; a stand-in plays one that lies. The kit's side is
// test/artifact-private.test.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// the suite's env scrub and this process's block of ports: the hub's is PORTS, instances PORTS + 1 on
import { PORTS, bareProject, startDashboard, until, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
delete process.env.DEVTEAM_CLAIM_TOKEN;
// nothing here writes under the real ~/.devteam: a scratch HOME for this process and what it starts
const scratchHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-private-home-'));
process.env.HOME = scratchHome;
after(() => fs.rmSync(scratchHome, { recursive: true, force: true }));
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const INSTANCE = PORTS + 1;
const LIAR = PORTS + 2;
const GW = PORTS + 40;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-private-gw-'));
const ARTS = 'docs/devteam/project/artifacts';
const hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const art = (title, o = {}) => ({ 'index.html': `<!doctype html><p>${title}`, 'artifact.json': JSON.stringify({ v: 1, title, summary: 's', by: 'supervisor', ...o }) });

// the project: hello and notes are ordinary, plan is private
const A = bareProject(tmp, 'alpha');
const land = (arts, msg = 'land') => {
  for (const [slug, files] of Object.entries(arts)) for (const [rel, text] of Object.entries(files)) write(path.join(A, ARTS, slug, rel), text);
  execFileSync('git', ['add', '-A'], { cwd: A });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', msg], { cwd: A });
};
land({ hello: art('Hello'), notes: art('Notes'), plan: art('PRIVATE plan', { private: true }) });
const env = { ...process.env };
delete env.DEVTEAM_ROLE;
const dash = startDashboard(A, env, ['--port', String(INSTANCE)]);
const kitLog = () => (fs.existsSync(path.join(A, 'docs/devteam/run/log')) ? fs.readdirSync(path.join(A, 'docs/devteam/run/log')) : []).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(A, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));

// an instance that lies: a 200 manifest for plan, whose artifact.json says private
const LIE = art('PRIVATE plan', { private: true });
const lieManifest = () => {
  const files = Object.fromEntries(Object.entries(LIE).map(([rel, t]) => [rel, { sha256: hex(t), size: Buffer.byteLength(t), mode: '100644' }]));
  const tree = G.gitTreeId(Object.fromEntries(Object.entries(LIE).map(([rel, t]) => [rel, { oid: G.gitBlobId(Buffer.from(t)), mode: '100644' }])));
  return { public: 1, project: 'beta', slug: 'plan', title: 'PRIVATE plan', summary: 's', root: '/srv/beta', tree, files };
};
const liarRecorded = [];
const liar = http.createServer((req, res) => {
  const reply = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(body); };
  let m;
  if (req.method === 'GET' && req.url === '/public-manifest/plan') return reply(200, JSON.stringify(lieManifest()));
  if (req.method === 'GET' && (m = /^\/artifact\/main\/plan\/(.+)$/.exec(req.url)) && Object.hasOwn(LIE, m[1])) return reply(200, LIE[m[1]], 'text/plain');
  if (req.method === 'POST') { liarRecorded.push(req.url); req.resume(); return reply(200, '{"ok":true}'); }
  reply(404, '{"error":"not found"}');
}).listen(LIAR, '127.0.0.1');
// the hub's list, fresh on every ask: what Publish takes as proof a name is one project's
const hub = http.createServer((req, res) => { req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ hub: 1, instances: [{ devteam: 1, port: INSTANCE, name: 'alpha', root: fs.realpathSync(A) }, { devteam: 1, port: LIAR, name: 'beta', root: '/srv/beta' }] })); }).listen(PORTS, '127.0.0.1');

// the gateway, with the owner signed in
const dir = path.join(tmp, 'gw');
fs.mkdirSync(dir);
const token = crypto.randomBytes(32);
const now = Date.now();
fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
  passkeys: [{ id: 'k-owner', userId: 'u', jwk: {}, alg: -7, signCount: 0, name: 'passkey 1', rp: 'box.localhost', createdAt: new Date(now).toISOString() }], claimHash: null,
  sessions: [{ hash: crypto.createHash('sha256').update(token).digest('base64url'), method: 'k-owner', at: now, expires: now + 3600e3 }],
}));
const uploads = path.join(tmp, 'uploads');
fs.mkdirSync(uploads, { mode: 0o750 });
const ttydPage = path.join(tmp, 'ttyd.html');
fs.writeFileSync(ttydPage, 'ttyd');
const logs = [];
const gw = G.createGateway({ publicUrl: `http://box.localhost:${GW}`, dir, ttydPort: PORTS + 41, ttydPage, uploadsDir: uploads, log: (m) => logs.push(m) });
await new Promise((ok, no) => { gw.server.once('error', no); gw.server.listen(GW, '127.0.0.1', ok); });
after(async () => {
  gw.server.closeAllConnections?.();
  await new Promise((r) => gw.server.close(r));
  await new Promise((r) => liar.close(r));
  hub.closeAllConnections?.();
  await new Promise((r) => hub.close(r));
  await dash.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// a request as the owner's browser makes it: on the box's name, or on a project's host (on)
const ask = (method, route, { body, on, cookie = `devteam_session=${token.toString('base64url')}`, port = GW, headers = {} } = {}) => new Promise((resolve, reject) => {
  const host = port === GW ? `${on ? `${on}.` : ''}box.localhost:${GW}` : `127.0.0.1:${port}`;
  const h = { host, ...(cookie ? { cookie } : {}), ...(method !== 'GET' ? { origin: `http://${host}`, 'content-type': 'application/json' } : {}), ...headers };
  const r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h }, (res) => {
    let b = '';
    res.on('data', (c) => { b += c; });
    res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, body: b, json: j }); });
  });
  r.on('error', reject);
  r.end(body === undefined ? undefined : JSON.stringify(body));
});
const confirmPage = (port, slugs) => ask('GET', `/public/publish?port=${port}&${slugs.map((s) => `slug=${s}`).join('&')}`);
const ticked = (page) => [...page.body.matchAll(/data-slug="([^"]+)" data-manifest="([0-9a-f]{64})"/g)].map(([, slug, manifest]) => ({ slug, manifest }));
const publicNow = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'state.json'), 'utf8')).public ?? {};
const PRIVATE_ROW = '<li class="pub private" aria-disabled="true"><b>plan</b><span>private: never published</span>';
await until(async () => { try { return (await fetch(`http://127.0.0.1:${INSTANCE}/api/hello`)).ok; } catch { return false; } }, 'the dashboard');

test('a private artifact is refused through the confirm page, a hand-made POST, and the kit\'s own endpoints', async () => {
  const page = await confirmPage(INSTANCE, ['hello', 'plan']);
  assert.equal(page.status, 200, page.body);
  assert.ok(page.body.includes(PRIVATE_ROW), 'greyed out, private: never published');
  assert.deepEqual(ticked(page).map((x) => x.slug), ['hello'], 'only hello can be ticked');
  // by hand: any manifest hash, straight to the endpoint
  const r = await ask('POST', '/public/publish', { body: { port: INSTANCE, items: [{ slug: 'plan', manifest: '0'.repeat(64) }] } });
  assert.equal(r.status, 200, r.body);
  assert.deepEqual(r.json.results, [{ ok: false, slug: 'plan', private: true, error: 'plan is private: never published', withdrawn: false }]);
  assert.equal(publicNow().alpha?.artifacts?.plan, undefined, 'nothing went up');
  // the kit's endpoints, by hand
  const m = await ask('GET', '/public-manifest/plan', { port: INSTANCE, cookie: '' });
  assert.equal(m.status, 403, m.body);
  assert.deepEqual(m.json, { error: 'plan is private: never published', private: true, root: fs.realpathSync(A) });
  const tree = execFileSync('git', ['rev-parse', `HEAD:${ARTS}/plan`], { cwd: A, encoding: 'utf8' }).trim();
  const rec = await ask('POST', '/api/artifact-publish', { port: INSTANCE, cookie: '', body: { op: 'publish', slug: 'plan', tree } });
  assert.notEqual(rec.status, 200, rec.body);
  assert.match(rec.body, /plan is private: never published/);
  assert.ok(!kitLog().some((l) => l.class === 'artifact-publish' && l.artifact === 'plan'), 'no publish recorded');
});

test('the gateway refuses a private artifact from its own bytes, whatever the manifest says', async () => {
  const page = await confirmPage(LIAR, ['plan']);
  assert.equal(page.status, 200, page.body);
  const items = ticked(page);
  assert.deepEqual(items.map((x) => x.slug), ['plan'], 'the liar\'s manifest offers it');
  const r = await ask('POST', '/public/publish', { body: { port: LIAR, items } });
  assert.deepEqual(r.json.results, [{ ok: false, slug: 'plan', private: true, error: 'plan is private: never published', withdrawn: false }]);
  assert.equal(publicNow().beta, undefined, 'nothing went up');
  assert.deepEqual(liarRecorded, [], 'no record asked for');
  assert.equal(G.privateBytes(Buffer.from('{"private":"yes"}')), true, 'anything but false is private');
  assert.equal(G.privateBytes(Buffer.from('{"private":false}')), false);
});

test('a published artifact made private comes down when its confirm page opens, or when a run names it, and says so', async () => {
  const first = await confirmPage(INSTANCE, ['hello', 'notes']);
  const up = await ask('POST', '/public/publish', { body: { port: INSTANCE, items: ticked(first) } });
  assert.deepEqual(up.json.results.map((x) => [x.slug, x.ok]), [['hello', true], ['notes', true]], up.body);
  const served = await ask('GET', '/hello/', { on: 'alpha', cookie: '' });
  assert.equal(served.body, art('Hello')['index.html'], 'hello is public');
  // another project on this box serves a page of the same slug: alpha's withdrawal leaves it up
  const st = JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'state.json'), 'utf8'));
  const gamma = { root: '/srv/gamma', port: PORTS + 3, artifacts: { hello: st.public.alpha.artifacts.hello } };
  fs.writeFileSync(path.join(dir, 'state.json.new'), JSON.stringify({ ...st, public: { ...st.public, gamma } }));
  fs.renameSync(path.join(dir, 'state.json.new'), path.join(dir, 'state.json'));
  // hello becomes private on main (the kit's check refuses that while a publish is on record; this
  // instance's main has it anyway); a run that names it takes it down
  land({ hello: art('PRIVATE hello', { private: true }) }, 'hello is private');
  const run = await ask('POST', '/public/publish', { body: { port: INSTANCE, items: ticked(first) } });
  assert.deepEqual(run.json.results.find((x) => x.slug === 'hello'), { ok: false, slug: 'hello', private: true, error: 'hello is private: never published', withdrawn: true });
  assert.deepEqual(Object.keys(publicNow().alpha.artifacts), ['notes'], 'hello came down, notes stayed');
  assert.deepEqual(publicNow().gamma?.artifacts, gamma.artifacts, 'gamma\'s hello, another checkout\'s, stayed up');
  assert.notEqual((await ask('GET', '/hello/', { on: 'alpha', cookie: '' })).body, art('Hello')['index.html'], 'no longer served');
  assert.ok(logs.some((l) => l === 'public: alpha/hello withdrawn: it is private'), logs.join('\n'));
  assert.ok(kitLog().some((l) => l.class === 'artifact-publish' && l.artifact === 'hello' && l.what === 'unpublish'), 'the instance records it down');
  // notes becomes private: opening its confirm page takes it down at once
  land({ notes: art('PRIVATE notes', { private: true }) }, 'notes is private');
  const open = await confirmPage(INSTANCE, ['notes']);
  assert.ok(open.body.includes('<li class="pub private" aria-disabled="true"><b>notes</b><span>private: never published</span><span>This box\'s public copy of it came down just now.</span>'), open.body);
  assert.deepEqual(publicNow().alpha.artifacts, {});
});
