// kit-656: the canvas's sessions (canvas@1 §3 to §8, test/contracts/canvas.md) on a real dashboard: the
// /canvas socket, GET /api/canvas/doc and the guard every canvas POST passes. The client, the shapes and
// the exchanges are the contract's own (test/lib/canvas-fake.mjs, test/fixtures/canvas/). The clock is
// real: every wait is for a message or a close, with a deadline, and nothing asserts a window of ms.
// `saved` comes when the disk has the document, so the replay leaves it out of what a step expects
// (canvas-saving.test.mjs has saving's own checks).
// gh's answer is kept a second on the shared dashboard (DEVTEAM_CANVAS_REPO_MS), a minute on the others.
// Ports: the gateway's hub +0, the dashboard +3 (the gateway serves instances of that block alone), the
// gateway +40, the dashboards' own hubs +60 to +62.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { dashboardOnFreePort, fleetFixture, PORTS, startDashboard, testDir, write } from './lib/kit.mjs';
import { LIMITS, openCanvas, request, shapeErrors } from './lib/canvas-fake.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FIX = path.join(testDir, 'fixtures', 'canvas');
const ART = 'docs/devteam/project/artifacts';
const fixture = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, f), 'utf8'));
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
  // `from` replaced by `to` in the one kit file that holds it
  const patch = (from, to) => {
    const files = fs.readdirSync(scripts, { recursive: true }).map((f) => path.join(scripts, String(f))).filter((f) => f.endsWith('.mjs') && cliRead(fs.readFileSync, fs, f, 'utf8').includes(from));
    assert.equal(files.length, 1, `one file holds ${from}`);
    fs.writeFileSync(files[0], cliRead(fs.readFileSync, fs, files[0], 'utf8').replace(from, () => to));
  };
  patch('dashRoutesApp, dashRoutesOwner];', "dashRoutesApp, (D, req, res, q) => (q.u.pathname === '/api/canvas/stub' ? D.send(res, 200, 'text/plain', 'stub ran') : DASH_NEXT), dashRoutesOwner];");
  const dirOf = (slug) => path.join(F.old, '.worktrees', `chore-canvas-${slug}`, ART, slug);
  // a canvas open for editing: its folder in a worktree of its branch, as canvas new makes it
  const canvas = (slug, doc = MINIMAL, images = []) => {
    const wt = path.join(F.old, '.worktrees', `chore-canvas-${slug}`);
    if (!fs.existsSync(wt)) F.g(['worktree', 'add', '-q', '-f', '-B', `chore-canvas-${slug}`, wt], F.old);
    write(path.join(dirOf(slug), 'canvas.json'), typeof doc === 'string' ? doc : `${JSON.stringify(doc, null, 2)}\n`);
    for (const f of images) { fs.mkdirSync(path.join(dirOf(slug), 'images'), { recursive: true }); fs.copyFileSync(path.join(FIX, 'images', f), path.join(dirOf(slug), 'images', f)); }
    return slug;
  };
  // on a free port, or on `at`, in this file's own block
  const start = async (at = null) => {
    const e = F.env({ DEVTEAM_HUB_PORT: String(hub), DEVTEAM_GH_TIMEOUT_MS: '8000', PATH: `${path.join(F.base, 'bin')}${path.delimiter}${process.env.PATH}`, ...env });
    if (at === null) { const { dash, port } = await dashboardOnFreePort(F.old, e); return { dash, port, url: `http://127.0.0.1:${port}` }; }
    const dash = startDashboard(F.old, e, ['--port', String(at)]);
    const port = at;
    try { await until(() => { assert.equal(dash.p.exitCode, null, `the dashboard exited: ${dash.out().slice(-800)}`); return /dashboard on http/.test(dash.out()); }, 'the dashboard', 120000); } catch (err) { await dash.stop(); throw err; }
    return { dash, port, url: `http://127.0.0.1:${port}` };
  };
  // origin as a GitHub url, while git itself still reaches the bare repository; and back
  const github = 'https://github.com/acme/site.git';
  const onGithub = () => { F.g(['config', `url.${F.org}.insteadOf`, github], F.old); F.g(['remote', 'set-url', 'origin', github], F.old); };
  const offGithub = () => { F.g(['remote', 'set-url', 'origin', F.org], F.old); F.g(['config', '--remove-section', `url.${F.org}`], F.old); };
  const asked = () => cliRead(fs.readFileSync, fs, calls, 'utf8').split('\n').filter((l) => l.startsWith('repo view acme/site ')).length;
  return { F, calls, mode, dirOf, canvas, start, patch, onGithub, offGithub, asked };
}

const REPO_MS = 1000;
let shared = null;
const board = () => (shared ??= (async () => { const P = project('canvas-session', PORTS + 60, { DEVTEAM_CANVAS_REPO_MS: String(REPO_MS) }); try { return { ...P, ...await P.start(PORTS + 3) }; } catch (e) { P.F.done(); throw e; } })());
after(async () => { const B = await shared?.catch(() => null); if (B) { await B.dash.stop(); B.F.done(); } });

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

check('the upgrade has presence\'s guards in their order, then the slug', async () => {
  const B = await board();
  B.canvas('guards');
  B.canvas('landed');
  write(path.join(B.F.old, 'docs/devteam/run/canvas/landed.landed'), '{}\n');
  // a worktree that is a link to another, and a canvas.json that is a link
  B.canvas('real');
  fs.symlinkSync('chore-canvas-real', path.join(B.F.old, '.worktrees/chore-canvas-alias'));
  fs.cpSync(B.dirOf('real'), path.join(B.F.old, '.worktrees/chore-canvas-real', ART, 'alias'), { recursive: true });
  B.canvas('linked');
  fs.rmSync(path.join(B.dirOf('linked'), 'canvas.json'));
  fs.symlinkSync(path.join(B.dirOf('real'), 'canvas.json'), path.join(B.dirOf('linked'), 'canvas.json'));
  const evil = `evil.example:${B.port}`;
  const bad = { 'Sec-WebSocket-Key': null };
  const cases = [
    ['a foreign Host', 403, 'guards', {}, { host: evil }],
    ['the relay mark', 403, 'guards', { 'x-devteam-relay': '1' }],
    ['no key', 400, 'guards', bad],
    ['version 12', 400, 'guards', { 'Sec-WebSocket-Version': '12' }],
    ['no Origin', 403, 'guards', {}, { origin: null }],
    ['Origin null', 403, 'guards', {}, { origin: 'null' }],
    ['another Origin', 403, 'guards', {}, { origin: 'http://evil.example' }],
    ['a level with no person', 403, 'guards', { 'x-devteam-level': 'view' }],
    ['a bad person', 403, 'guards', { 'x-devteam-person': 'p-a' }],
    ['a person twice', 403, 'guards', { 'x-devteam-person': ['p-a;name=A', 'p-a;name=A'] }],
    ['an unknown slug', 404, 'nosuch', {}],
    ['a malformed slug', 404, '../guards', {}],
    ['no slug', 404, undefined, {}],
    ['a landed canvas', 404, 'landed', {}],
    ['a worktree that is a link', 404, 'alias', {}],
    ['a canvas.json that is a link', 404, 'linked', {}],
    // two broken at once: the earlier guard's status
    ['the relay mark and no key', 403, 'guards', { 'x-devteam-relay': '1', ...bad }],
    ['no key and no Origin', 400, 'guards', bad, { origin: null }],
    ['no key and an unknown slug', 400, 'nosuch', bad],
    ['no Origin and an unknown slug', 403, 'nosuch', {}, { origin: null }],
    ['a bad person and an unknown slug', 403, 'nosuch', { 'x-devteam-person': 'p-a' }],
  ];
  for (const [what, status, slug, headers, opts] of cases) {
    const c = await open(B.url, slug, headers, opts);
    assert.equal(c.status, status, `${what}: ${status}`);
    assert.deepEqual(c.messages, [], `${what}: nothing sent`);
  }
  for (const p of ['/canvas/', '/canvases', '/canvas.html', '/CANVAS', '//canvas']) assert.equal((await open(`${B.url}${p}?slug=guards`)).status, 404, `${p}: 404`);
  assert.equal((await request(`${B.url}/canvas?slug=guards`, { headers: { Origin: B.url } })).status, 400, 'a plain GET /canvas: 400');
  const c = await join(B.url, 'guards');
  assert.equal(c.headers['sec-websocket-accept'], crypto.createHash('sha1').update(`${c.key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64'));
  assert.deepEqual(shapeErrors('welcome', c.messages[0]), []);
  // presence is still where it was
  assert.equal((await open(`${B.url}/presence`)).messages[0]?.presence, 1, '/presence still answers');
});

check('GET /api/canvas/doc gives the session, rev, document and repo, as the disk or the open session has it', async () => {
  const B = await board();
  const made = B.F.run(B.F.old, ['canvas', 'new', 'demo', '--title', 'Demo', '--summary', 'A canvas'], { DEVTEAM_ROLE: 'supervisor' });
  assert.equal(made.status, 0, `canvas new: ${made.err}`);
  const onDisk = JSON.parse(cliRead(fs.readFileSync, fs, path.join(B.dirOf('demo'), 'canvas.json'), 'utf8'));
  const first = await get(B.url, 'demo');
  assert.equal(first.status, 200);
  assert.deepEqual(shapeErrors('doc-response', first.json), []);
  assert.deepEqual([first.json.rev, first.json.doc], [0, onDisk], 'the document canvas new made');
  const c = await join(B.url, 'demo');
  assert.equal(c.messages[0].session, first.json.session, 'the socket opens the session the GET named');
  c.send({ ...rename('Live'), ops: [{ op: 'set', id: onDisk.pages[0].id, prop: 'name', value: 'Live' }] });
  await c.next((m) => m.t === 'ops', WAIT);
  const live = (await get(B.url, 'demo')).json;
  assert.deepEqual([live.session, live.rev, live.doc.pages[0].name], [first.json.session, 1, 'Live'], 'the open session\'s document');
  c.close(1000);
  await code(c, 'the last connection');
  const next = await until(async () => { const r = (await get(B.url, 'demo')).json; return r.session !== first.json.session && r; }, 'a new session id once the last connection closed');
  assert.equal(next.rev, 1, 'and the document as the last session saved it');
  for (const [slug, q] of [['nosuch', ''], ['..%2Fdemo', ''], ['demo', '&at=main'], ['demo', '&at=x']]) assert.equal((await get(B.url, slug, q)).status, 404, `${slug}${q}: 404`);
  B.F.g(['fetch', '-q', 'origin', 'chore-canvas-demo'], B.F.old);
  B.F.g(['push', '-q', 'origin', 'FETCH_HEAD:main'], B.F.old);
  B.F.g(['fetch', '-q', 'origin'], B.F.old);
  B.F.g(['merge', '-q', '--ff-only', 'origin/main'], B.F.old);
  const main = await get(B.url, 'demo', '&at=main');
  assert.equal(main.status, 200, 'at=main, once main has it');
  assert.deepEqual([main.json.session, main.json.doc], [null, onDisk]);
  B.canvas('broken', '{"canvas":1}');
  assert.equal((await get(B.url, 'broken')).status, 500, 'a document that breaks the rules: 500');
  assert.equal((await open(B.url, 'broken')).status, 500, 'and no socket');
  assert.equal((await request(`${B.url}/api/canvas/doc?slug=demo`, { headers: { 'x-devteam-relay': '1' } })).status, 403, 'through a preview relay: 403');
});

check('repo.public is true, false or null as gh says, kept for the session', async () => {
  const B = await board();
  B.onGithub();
  const { asked } = B;
  // what gh says from now on, once the answer held is too old to use
  const now = async (says) => { fs.writeFileSync(B.mode, says); await sleep(REPO_MS + 100); };
  const probe = B.canvas('repo-probe');
  for (const [says, want] of [['PUBLIC', true], ['PRIVATE', false], ['INTERNAL', null], ['fail', null], ['slow', null]]) {
    const slug = B.canvas(`repo-${says.toLowerCase()}`);
    await now(says);
    const n = asked();
    const c = await join(B.url, slug);
    const first = within(get(B.url, slug), `${says}: the doc`);
    if (says === 'slow') {
      // the call running is the only one, however old it gets
      await until(() => asked() > n, 'gh asked');
      await sleep(REPO_MS + 100);
      await within(Promise.all([first, get(B.url, probe)]), 'a second GET while gh is asked');
    }
    assert.deepEqual((await first).json.repo, { name: 'acme/site', public: want }, says);
    assert.equal(asked(), n + 1, `${says}: gh asked once`);
    const other = says === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC';
    await now(other);
    assert.equal((await get(B.url, probe)).json.repo.public, other === 'PUBLIC', `${says}: gh asked again once its answer is old`);
    assert.equal((await get(B.url, slug)).json.repo.public, want, `${says}: kept for the session`);
    c.close(1000);
    await code(c, 'the session');
    await until(async () => (await get(B.url, slug)).json.repo.public === (other === 'PUBLIC'), `${says}: the next session has the newer answer`);
  }
  // a session that opens and takes an edit while the GET waits for gh is the one it answers with
  await now('slow');
  let k = 0;
  await until(async () => {
    const slug = B.canvas(`repo-wait-${++k}`);
    const before = asked();
    let done = false;
    const waiting = get(B.url, slug).then((r) => { done = true; return r; });
    await until(() => asked() > before, 'gh asked');
    const c = await join(B.url, slug);
    c.send(rename('Meanwhile'));
    await c.next((m) => m.t === 'ops', WAIT);
    const inTime = !done; // else gh's 8 s ran out first, on a loaded box: again
    const r = (await waiting).json;
    c.destroy();
    if (inTime) assert.deepEqual([r.session, r.doc.pages[0].name], [c.messages[0].session, 'Meanwhile'], 'the session opened during the wait');
    return inTime;
  }, 'an edit while gh is asked', 60000);
  B.offGithub();
  await now('PUBLIC');
  const n = asked();
  assert.deepEqual((await get(B.url, B.canvas('repo-none'))).json.repo, { name: null, public: null }, 'no GitHub remote');
  assert.equal(asked(), n, 'and gh not asked');
});

check('however many sessions open and close, gh is asked once a minute for the whole dashboard', async () => {
  const P = project('canvas-gh', PORTS + 62);
  let dash = null;
  try {
    P.onGithub();
    // while this file is there, no process can be started to read origin
    const none = path.join(P.F.base, 'no-process');
    write(none, '');
    P.patch('const ask = (cmd, args) => new Promise(', `const ask = (cmd, args) => cmd === 'git' && fs.existsSync(${JSON.stringify(none)}) ? Promise.reject(new Error('no process')) : new Promise(`);
    const D = await P.start();
    dash = D.dash;
    const from = Date.now();
    const one = await join(D.url, P.canvas('thrown'));
    const thrown = await get(D.url, 'thrown');
    assert.deepEqual([thrown.status, thrown.json?.repo], [200, { name: null, public: null }], 'an ask that throws');
    fs.rmSync(none);
    assert.deepEqual((await get(D.url, 'thrown')).json.repo, { name: 'acme/site', public: false }, 'is not kept, by the session or the dashboard');
    one.close(1000);
    await code(one, 'the session');
    for (let i = 0; i < 12; i++) {
      const slug = P.canvas(`short-${i % 3}`);
      const c = await join(D.url, slug, person('p-v', 'view'));
      assert.equal((await get(D.url, slug)).json.repo.public, false);
      c.close(1000);
      await code(c, 'a short session');
      await until(async () => (await get(D.url, slug)).json.session !== c.messages[0].session, 'the session ended');
    }
    const minutes = Math.floor((Date.now() - from) / 60000) + 1;
    assert.ok(P.asked() <= minutes, `12 short sessions: gh asked ${P.asked()} times in ${minutes} minute(s)`);
  } finally { await dash?.stop(); P.F.done(); }
});

check('two sockets on one canvas: ops with rev, by and ack; a resend acked again; a refusal for its seq alone', async () => {
  const B = await board();
  B.canvas('pair');
  B.canvas('other');
  const [a, b, o] = [await join(B.url, 'pair', person('p-a')), await join(B.url, 'pair', person('p-b')), await join(B.url, 'other')];
  const me = client();
  const ops = rename('One', me).ops;
  a.send(rename('One', me));
  const want = { t: 'ops', rev: MINIMAL.rev + 1, by: { id: 'p-a', name: 'N p-a', via: 'page' }, ack: { client: me, seq: 1 }, ops };
  for (const c of [a, b]) assert.deepEqual(await c.next((m) => m.t === 'ops', WAIT), want);
  a.send(rename('Again', me));
  assert.deepEqual(await a.next((m) => m.t === 'ops', WAIT), { ...want, ops: [] }, 'acked again, not applied');
  a.send({ t: 'edit', client: me, seq: 2, ops: [{ op: 'set', id: 'gone', prop: 'name', value: 'x' }] });
  a.send(rename('Three', me, 3));
  assert.deepEqual(await a.next((m) => m.t === 'refused', WAIT), { t: 'refused', client: me, seq: 2, why: 'missing' });
  assert.equal((await a.next((m) => m.t === 'ops', WAIT)).rev, want.rev + 1, 'the next edit stands');
  a.send(rename('Two', me, 2));
  assert.equal((await a.next((m) => m.t === 'refused', WAIT)).why, 'missing', 'the refused seq, resent, is refused again');
  // a refusal is remembered 2000 seqs back from the highest seen, and one further is forgotten (§7)
  const far = client();
  const seqs = async (seq, ops = rename('Far').ops) => { a.send({ t: 'edit', client: far, seq, ops }); return a.next((m) => ['ops', 'refused'].includes(m.t) && (m.ack ?? m).client === far, WAIT); };
  assert.equal((await seqs(1, [{ op: 'set', id: 'gone', prop: 'name', value: 'x' }])).why, 'missing');
  await seqs(1 + LIMITS.refusedMemory);
  assert.equal((await seqs(1)).why, 'missing', '2000 back: still refused');
  await seqs(2 + LIMITS.refusedMemory);
  assert.deepEqual((await seqs(1)).ops, [], '2001 back: forgotten, so acked again');
  for (const c of [a, b, o]) await roundTrip(c);
  assert.deepEqual(b.messages.filter((m) => m.t === 'ops' && m.ack.client === me).map((m) => [m.rev, m.ack.seq]), [[want.rev, 1], [want.rev + 1, 3]], 'the other page got each applied edit once, in order');
  assert.ok(!b.messages.some((m) => m.t === 'refused'), 'and no refusal');
  assert.ok(!o.messages.some((m) => m.t === 'ops'), 'another canvas got nothing');
});

check('each person\'s seqs are their own: another person sending as a page\'s client changes nothing for it', async () => {
  const B = await board();
  B.canvas('own');
  const [a, full, view] = [await join(B.url, 'own', person('p-a')), await join(B.url, 'own', person('p-b')), await join(B.url, 'own', person('p-v', 'view'))];
  const me = client();
  const answer = (c, seq) => c.next((m) => (m.ack ?? m).client === me && (m.ack ?? m).seq === seq && (m.t === 'refused' || m.by?.name === `N ${c === a ? 'p-a' : 'p-b'}`), WAIT);
  a.send(rename('One', me, 1));
  await answer(a, 1);
  // what View and Full people could send, having read a's client in its ops
  view.send(rename('V', me, 2));
  assert.equal((await answer(view, 2)).why, 'view');
  full.send(rename('F', me, 9));
  await answer(full, 9);
  a.send(rename('Two', me, 2));
  assert.equal((await answer(a, 2)).ops?.[0]?.value, 'Two', 'the page\'s own next edit is applied');
  // one person, two tabs open, each a client of its own: both send seq 1, and both are applied
  const tabs = [await join(B.url, 'own', person('p-two')), await join(B.url, 'own', person('p-two'))];
  for (const [i, t] of tabs.entries()) {
    const as = client();
    t.send(rename(`Tab ${i + 1}`, as));
    assert.equal((await t.next((m) => m.ack?.client === as, WAIT)).ops[0]?.value, `Tab ${i + 1}`, `tab ${i + 1}'s seq 1 is applied`);
  }
  // a level refusal moves nobody's numbers, the sender's own included: made Full, the same seq is new
  const raised = await join(B.url, 'own', person('p-v', 'full'));
  raised.send(rename('Raised', me, 2));
  assert.equal((await raised.next((m) => m.t === 'refused' || m.by?.id === 'p-v', WAIT)).ops?.[0]?.value, 'Raised', 'an edit refused for its level was not counted');
  // and made View again, even an edit applied before is refused, not acked
  view.send(rename('Raised', me, 2));
  assert.equal((await view.next((m) => m.t === 'refused' || m.ops?.length === 0, WAIT)).why, 'view', 'a View person resends an applied edit: view');
  // a person's own reconnect: the edits it resends are acked once each, and not applied again
  a.close(1000);
  await code(a, 'the page');
  const back = await join(B.url, 'own', person('p-a'));
  for (const seq of [1, 2]) back.send(rename('Resent', me, seq));
  await roundTrip(back);
  await roundTrip(full);
  assert.deepEqual(back.messages.filter((m) => m.t === 'ops').map((m) => [m.ack.seq, m.rev, m.ops]), [1, 2].map((seq) => [seq, back.messages[0].rev, []]), 'each resent edit acked once');
  assert.ok(!full.messages.some((m) => m.ops?.[0]?.value === 'Resent'), 'and sent to no one else');
  // a person's last 100 clients are remembered, and an open connection's whatever else they send
  const [kept, gone, near] = [client(), client(), client()];
  const tab = await join(B.url, 'own', person('p-t'));
  const once = async (c, as, name) => { c.send(rename(name, as)); return c.next((m) => m.ack?.client === as, WAIT); };
  await once(tab, kept, 'Kept');
  // one edit from a tab that then closes
  const passing = async (seq) => {
    const c = await join(B.url, 'own', person('p-t'));
    c.send(rename('Near', near, seq));
    const m = await c.next((x) => x.ack?.client === near, WAIT);
    c.close(1000);
    await code(c, 'a passing tab');
    return m.ops.length;
  };
  assert.equal(await passing(1), 1);
  const left = await join(B.url, 'own', person('p-t'));
  await once(left, gone, 'Gone');
  left.close(1000);
  await code(left, 'a tab');
  for (let i = 0; i < 4; i++) {
    if (i === 2) assert.equal(await passing(2), 1, 'sent again, so among the latest');
    const c = await join(B.url, 'own', person('p-t'));
    c.raw(Buffer.concat(Array.from({ length: 25 }, () => c.build(Buffer.from(JSON.stringify(rename('x')))))));
    await roundTrip(c);
    c.destroy();
    await c.closed;
  }
  assert.deepEqual((await once(tab, kept, 'Kept')).ops, [], 'the open tab\'s edit, resent: acked again');
  assert.equal(await passing(2), 0, 'a closed tab\'s, 50 clients ago: acked again');
  await tab.next((m) => m.ack?.client === gone, WAIT); // the first time it was sent
  assert.equal((await once(tab, gone, 'Gone')).ops.length, 1, 'a closed tab\'s, 100 clients ago: forgotten');
  const deep = client();
  tab.raw(tab.build(Buffer.from(`{"t":"edit","client":"${deep}","seq":1,"ops":${'['.repeat(30000)}${']'.repeat(30000)}}`)));
  assert.equal((await tab.next((m) => m.client === deep, WAIT)).why, 'shape', 'ops nested 30,000 deep: refused, the connection kept');
});

check('each edit sees the folder\'s images as they are, and goes on when the worktree is gone', async () => {
  const B = await board();
  B.canvas('files');
  const c = await join(B.url, 'files');
  const png = fs.readdirSync(path.join(FIX, 'images'))[0];
  const add = async (id) => { const as = client(); c.send({ t: 'edit', client: as, seq: 1, ops: [{ op: 'add', node: { id, type: 'image', parent: PAGE, src: `images/${png}` }, after: null }] }); return c.next((m) => (m.ack ?? m).client === as, WAIT); };
  assert.equal((await add('i1')).t, 'refused', 'an image not in the folder');
  B.canvas('files', MINIMAL, [png]);
  assert.equal((await add('i1')).t, 'ops', 'once it is there');
  // Node 24's rmSync can return with part of the tree left when an entry vanishes mid-walk (the server's
  // own save writes in it): the worktree goes in one step, a rename, then its copy is removed (kit-1464)
  const wt = path.join(B.F.old, '.worktrees/chore-canvas-files');
  fs.renameSync(wt, `${wt}.gone`);
  fs.rmSync(`${wt}.gone`, { recursive: true, force: true });
  assert.equal((await add('i2')).t, 'ops', 'and with the worktree gone');
});

check('an open session keeps its own document when the disk changes or the canvas lands, and a person\'s place while any tab is open', async () => {
  const B = await board();
  B.canvas('held');
  const ana = { 'x-devteam-person': 'p-ana;name=Ana%20L%C3%ADma%20%E2%9C%8F' };
  const [one, two, other] = [await join(B.url, 'held', ana), await join(B.url, 'held', ana), await join(B.url, 'held', person('p-o'))];
  one.send({ t: 'edit', client: client(), seq: 1, ops: [{ op: 'add', node: { id: 'r1', type: 'rect', parent: PAGE }, after: null }] });
  assert.equal((await other.next((m) => m.t === 'ops', WAIT)).by.name, 'Ana L\u00edma \u270f', 'a name past ASCII');
  one.send({ t: 'select', ids: ['r1'] });
  const ids = (m) => m.people.find((p) => p.id === 'p-ana')?.ids;
  await other.next((m) => m.t === 'selections' && ids(m)?.length === 1, WAIT);
  one.close(1000);
  await code(one, 'the first tab');
  B.canvas('held', { ...MINIMAL, rev: 40 });
  write(path.join(B.F.old, 'docs/devteam/run/canvas/held.landed'), '{}\n');
  other.send({ t: 'select', ids: ['r1'] });
  assert.deepEqual(ids(await other.next((m) => m.t === 'selections' && m.people.find((p) => p.id === 'p-o').ids.length === 1, WAIT)), ['r1'], 'still there, by the second tab');
  two.send(rename('Held'));
  assert.equal((await other.next((m) => m.t === 'ops', WAIT)).rev, MINIMAL.rev + 2, 'the session\'s own rev, not the disk\'s');
  assert.equal((await open(B.url, 'held')).status, 404, 'but nobody new joins a landed canvas');
});

check('a page that stops reading is dropped, and the others go on', async () => {
  const B = await board();
  B.canvas('stuck');
  const on = await join(B.url, 'stuck', person('p-on'));
  on.send({ t: 'edit', client: client(), seq: 1, ops: [{ op: 'add', node: { id: 'big', type: 'text', parent: PAGE }, after: null }] });
  await on.next((m) => m.t === 'ops', WAIT);
  const s = net.connect({ port: B.port, host: '127.0.0.1' });
  s.on('error', () => {});
  s.pause();
  const listed = () => on.messages.filter((m) => m.t === 'selections').at(-1)?.people.some((p) => p.id === 'p-stuck');
  const stop = { now: false };
  try {
    s.write(`GET /canvas?slug=stuck HTTP/1.1\r\nHost: 127.0.0.1:${B.port}\r\nOrigin: ${B.url}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nx-devteam-person: p-stuck;name=S\r\n\r\n`);
    await until(listed, 'it is on the canvas');
    // 60 KB an edit, each sent once the last is acked, at most 20 a second from each of four pages: past the kernel's buffers and 8 MB in
    // some seconds, long before two pings (40 s) would close it
    const text = 'x'.repeat(10000);
    const ops = Array.from({ length: 6 }, () => ({ op: 'set', id: 'big', prop: 'text', value: text }));
    const senders = await Promise.all([1, 2, 3, 4].map((n) => join(B.url, 'stuck', person(`p-s${n}`))));
    const sending = senders.map(async (c) => { for (let seq = 1, as = client(); !stop.now; seq++) { c.send({ t: 'edit', client: as, seq, ops }); await c.next((m) => m.ack?.client === as && m.ack.seq === seq, WAIT); await sleep(50); } });
    try { await until(() => !listed(), 'the page that stopped reading is dropped', 30000); } finally { stop.now = true; await Promise.all(sending); }
    await roundTrip(on);
  } finally { s.destroy(); }
});

// An exchange on the real clock: every step's welcome, ops, refused and close as the fixture has them,
// in order. `selections` come when their 250 ms window ends, so only a tick's are waited for, the last of
// them by its content. A step waits 80 ms: the round trips are ping frames, which count
// toward the 30 messages a second.
async function replay(B, name) {
  const x = fixture(`exchange-${name}.json`);
  const slug = B.canvas(`x-${name}`, fixture(x.canvas), x.images);
  const cs = new Map();
  for (const [i, s] of x.steps.entries()) {
    const where = `${name} step ${i + 1}`;
    // a person's second tab changes nothing (§5), so it may get no selections until something does
    if (s.open) cs.set(s.open, { person: s.person, second: [...cs.values()].some((e) => e.person === s.person), c: await join(B.url, slug, { ...(s.person ? { 'x-devteam-person': s.person } : {}), ...(s.level ? { 'x-devteam-level': s.level } : {}) }), seen: 0 });
    else if (s.close) { const e = cs.get(s.as); e.c.close(1000); await code(e.c, where); cs.delete(s.as); } else if (s.as) cs.get(s.as).c.send(s.send);
    else assert.ok(s.tick, `${where}: an open, a send, a close or a tick`);
    await sleep(80);
    const ends = (who) => s.expect?.[who]?.find((m) => m.$close)?.$close;
    if (s.as && cs.has(s.as) && !ends(s.as)) await roundTrip(cs.get(s.as).c);
    for (const [who, e] of cs) {
      if (ends(who)) { assert.equal(await code(e.c, `${where}: ${who}`), ends(who), `${where}: ${who}: its close`); cs.delete(who); } else if (s.as !== who) await roundTrip(e.c);
      const expected = s.expect?.[who] ?? [];
      const direct = (m) => !m.$close && !['selections', 'saved'].includes(m.t);
      const got = e.c.messages.filter(direct);
      const session = e.c.messages[0].session;
      const want = JSON.parse(JSON.stringify(expected.filter(direct)).replaceAll('"$session"', JSON.stringify(session)).replace(/"\$conn:([^"]+)"/g, (_, n) => JSON.stringify(cs.get(n).c.you.conn)).replaceAll('"Owner"', JSON.stringify('t')));
      assert.deepEqual(got.slice(e.seen), want, `${where}: ${who}`);
      e.seen = got.length;
      for (const m of e.c.messages) assert.deepEqual(shapeErrors(m.t, m), [], `${where}: ${who}: a ${m.t}`);
      const sel = expected.filter((m) => m.t === 'selections').at(-1);
      const same = (m) => JSON.stringify(m.people.map(({ id, ids }) => [id, ids])) === JSON.stringify(sel.people.map(({ id, ids }) => [id, ids]));
      if (sel) await until(() => { const last = e.c.messages.filter((m) => m.t === 'selections').at(-1); return last ? same(last) : e.second; }, `${where}: ${who}: selections ${JSON.stringify(sel.people)}`);
    }
    if (s.doc) assert.deepEqual((await get(B.url, slug)).json.doc, s.doc, `${where}: the document`);
  }
}
for (const name of ['edit', 'hostile', 'pages', 'refusals', 'resend', 'same-client', 'select', 'tokens', 'view', 'whole-edit']) check(`replays exchange-${name}.json`, async () => replay(await board(), name));

check('a View connection gets ops and has every edit refused; a select reaches the others', async () => {
  const B = await board();
  B.canvas('view');
  const full = await join(B.url, 'view', person('p-full', 'full'));
  const view = await join(B.url, 'view', person('p-view', 'view'));
  view.send(rename('Mine'));
  assert.equal((await view.next((m) => m.t === 'refused', WAIT)).why, 'view');
  full.send(rename('Theirs'));
  assert.equal((await view.next((m) => m.t === 'ops', WAIT)).rev, MINIMAL.rev + 1, 'the first edit applied is the Full person\'s');
  const node = { id: 'sel-1', type: 'rect', parent: PAGE };
  full.send({ t: 'edit', client: client(), seq: 1, ops: [{ op: 'add', node, after: null }] });
  await view.next((m) => m.t === 'ops', WAIT);
  // a loaded box can delay any one, so selects go on until one arrives in its 250 ms window (and 150 ms
  // for the trip); a longer window never gives one
  let on = false;
  const heard = (ids) => view.next((x) => x.t === 'selections' && x.people.some((p) => p.id === 'p-full' && p.ids.join() === ids.join()), WAIT);
  await until(async () => {
    on = !on;
    const ids = on ? ['sel-1'] : [];
    const at = Date.now();
    full.send({ t: 'select', ids });
    await heard(ids);
    return Date.now() - at < LIMITS.selectionsMs + 150;
  }, 'a select reaching the other page in 250 ms');
  if (!on) { full.send({ t: 'select', ids: ['sel-1'] }); await heard(['sel-1']); }
  // at most one selections a window, however many selects: ten, 20 ms apart
  const mark = view.messages.length;
  const from = Date.now();
  for (let i = 0; i < 10; i++) { full.send({ t: 'select', ids: i % 2 ? ['sel-1'] : [] }); await sleep(20); }
  await roundTrip(full);
  await roundTrip(view);
  const told = view.messages.slice(mark).filter((m) => m.t === 'selections').length;
  const windows = Math.floor((Date.now() - from) / LIMITS.selectionsMs) + 1;
  assert.ok(told <= windows, `${told} selections in ${windows} windows`);
  // one bad id, and the whole select is ignored; so are 101 ids: the next selections, for someone else's change, still has the old ones
  full.send({ t: 'select', ids: ['Not an id'] });
  full.send({ t: 'select', ids: Array.from({ length: LIMITS.selectIds + 1 }, () => 'sel-2') });
  await roundTrip(full);
  view.send({ t: 'select', ids: ['sel-1'] });
  const last = await view.next((x) => x.t === 'selections' && x.people.some((p) => p.id === 'p-view' && p.ids.length), WAIT);
  assert.deepEqual(last.people.map((p) => [p.id, p.ids]), [['p-full', ['sel-1']], ['p-view', ['sel-1']]], 'a bad id, 101 ids: ignored');
});

check('every canvas POST passes the dashboard\'s guard before its route', async () => {
  const B = await board();
  const ok = { Origin: B.url, 'Content-Type': 'application/json' };
  const post = (headers, route = 'stub') => request(`${B.url}/api/canvas/${route}`, { method: 'POST', headers: { ...ok, ...headers }, body: {} });
  const good = await post({});
  assert.deepEqual([good.status, good.body.toString()], [200, 'stub ran'], 'this page\'s POST runs the route');
  assert.equal((await post({ 'Sec-Fetch-Site': 'same-origin', ...person('p-a', 'full') })).status, 200, 'a Full person\'s through the gateway');
  for (const [what, status, headers] of [
    ['another page\'s Origin', 403, { Origin: 'http://evil.example' }],
    ['a sandboxed frame\'s', 403, { Origin: 'null' }],
    ['no Origin', 403, { Origin: null }],
    ['no Origin, Sec-Fetch-Site alone', 403, { Origin: null, 'Sec-Fetch-Site': 'same-origin' }],
    ['Sec-Fetch-Site cross-site', 403, { 'Sec-Fetch-Site': 'cross-site' }],
    ['a relayed one', 403, { 'x-devteam-relay': '1' }],
    ['a View person\'s', 403, person('p-v', 'view')],
    ['a level with no person', 403, { 'x-devteam-level': 'full' }],
    ['a bad person', 403, { 'x-devteam-person': 'p-a' }],
    ['a form\'s type', 415, { 'Content-Type': 'text/plain' }],
    // the type is judged last (§8)
    ['another page\'s form', 403, { Origin: 'http://evil.example', 'Content-Type': 'text/plain' }],
    ['a View person\'s form', 403, { ...person('p-v', 'view'), 'Content-Type': 'text/plain' }],
  ]) {
    const r = await post(headers);
    assert.equal(r.status, status, `${what}: ${status}`);
    assert.ok(!r.body.toString().includes('stub ran'), `${what}: the route didn't run`);
  }
  assert.equal((await post({}, 'nosuch')).status, 404, 'a POST no route takes: 404');
  // /api/canvas/local alone is left to its own guard (kit-657)
  for (const route of ['local/', 'locals', 'local/x']) assert.equal((await post({ Origin: null }, route)).body.toString(), '', `${route}: the canvas's guard answers`);
});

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
        assert.ok(r.status < 500, `${route}: no server error (${r.status})`);
      }
    }
  }
});

check('a message over a size, frame or rate limit closes its own connection', async () => {
  const B = await board();
  B.canvas('sizes');
  const by = await join(B.url, 'sizes', person('p-by'));
  const pad = (n) => Buffer.from(JSON.stringify({ t: 'x', p: '' }).replace('""', `"${'a'.repeat(n - 16)}"`));
  assert.equal(pad(100).length, 100);
  const parts = (c, n) => Buffer.concat(Array.from({ length: n }, (_, i) => c.build(i ? Buffer.from(' ') : Buffer.from('{"t":"x"}'), { opcode: i ? 0 : 1, fin: i === n - 1 })));
  const header = (len) => { const b = Buffer.alloc(14); b[0] = 0x81; b[1] = 0xff; b.writeUInt32BE(Math.floor(len / 2 ** 32), 2); b.writeUInt32BE(len >>> 0, 6); return b; };
  const many = (c, n, opcode) => Buffer.concat(Array.from({ length: n }, () => c.build(Buffer.from(opcode === 9 ? '' : '{"t":"x"}'), { opcode })));
  const fine = [
    ['256 KB', (c) => c.build(pad(LIMITS.pageMsgBytes))],
    ['16 frames', (c) => parts(c, LIMITS.pageFrames)],
    ['29 messages at once', (c) => many(c, LIMITS.perSecond - 1, 1)],
  ];
  for (const [what, bytes] of fine) {
    const c = await join(B.url, 'sizes', person('p-ok'));
    c.raw(bytes(c));
    await roundTrip(c);
    c.destroy();
    await c.closed;
  }
  const bad = [
    ['a byte over 256 KB', 1008, (c) => c.build(pad(LIMITS.pageMsgBytes + 1))],
    ['a header declaring 2^40 bytes', 1008, () => header(2 ** 40)],
    ['17 frames', 1008, (c) => parts(c, LIMITS.pageFrames + 1)],
    ['31 messages at once', 1008, (c) => many(c, LIMITS.perSecond + 1, 1)],
    ['31 ping frames at once', 1008, (c) => many(c, LIMITS.perSecond + 1, 9)],
    ['not JSON', 1008, (c) => c.build(Buffer.from('zz'))],
    ['a list', 1008, (c) => c.build(Buffer.from('[]'))],
    ['an edit with a bad client', 1008, (c) => c.build(Buffer.from(JSON.stringify(rename('x', 'short'))))],
    ['an edit with seq 0', 1008, (c) => c.build(Buffer.from(JSON.stringify(rename('x', client(), 0))))],
    ['an unmasked frame', 1002, (c) => c.build(Buffer.from('{}'), { mask: false })],
  ];
  for (const [what, want, bytes] of bad) {
    const c = await join(B.url, 'sizes', person('p-bad'));
    c.raw(bytes(c));
    assert.equal(await code(c, what), want, `${what}: closed ${want}`);
  }
  const c = await join(B.url, 'sizes', person('p-ok'));
  const big = (n) => ({ t: 'edit', client: client(), seq: 1, ops: [{ op: 'token', path: 'a'.repeat(n), value: null }] });
  const over = LIMITS.editOpsBytes - JSON.stringify(big(0).ops).length;
  for (const [n, why] of [[over, 'shape'], [over + 1, 'limit']]) { c.send(big(n)); assert.equal((await c.next((m) => m.t === 'refused', WAIT)).why, why, `ops of 64 KB and ${n - over} bytes`); }
  // a frame sent a byte at a time, so it is held in more pieces than are kept apart (128)
  const bytes = c.build(Buffer.from(`${JSON.stringify(rename('A byte at a time'))}${' '.repeat(400)}`));
  for (const b of bytes) { c.raw(Buffer.of(b)); await new Promise((r) => setImmediate(r)); }
  assert.equal((await c.next((m) => m.t === 'ops', WAIT)).ops[0].value, 'A byte at a time');
  await by.next((m) => m.t === 'ops', WAIT);
  by.send(rename('Still here'));
  await by.next((m) => m.t === 'ops', WAIT);
});

check('one connection over a person\'s, a canvas\'s, the open canvases\' or the server\'s limit is closed 1008 before welcome', async () => {
  const B = await board();
  const refused = async (slug, who, what) => {
    const c = await open(B.url, slug, person(who));
    assert.equal(c.status, 101, `${what}: accepted`);
    assert.equal(await code(c, what), 1008, `${what}: closed 1008`);
    assert.deepEqual(c.messages, [], `${what}: no welcome`);
  };
  for (let i = 0; i <= LIMITS.openCanvases; i++) B.canvas(`cap-${i}`);
  const quiet = { keep: false };
  const held = [];
  for (let i = 0; i < LIMITS.perPerson; i++) held.push(await join(B.url, 'cap-0', person('p-0'), quiet));
  await refused('cap-0', 'p-0', 'a person\'s 9th');
  await join(B.url, 'cap-1', person('p-0'), quiet);
  for (let i = LIMITS.perPerson; i < LIMITS.perCanvas; i++) await join(B.url, 'cap-0', person(`p-${i}`), quiet);
  await refused('cap-0', 'p-new', 'a canvas\'s 51st');
  for (let i = 2; i < LIMITS.openCanvases; i++) await join(B.url, `cap-${i}`, person('p-0'), quiet);
  await refused(`cap-${LIMITS.openCanvases}`, 'p-0', 'a 21st open canvas');
  for (let n = LIMITS.perCanvas + LIMITS.openCanvases - 1; n < LIMITS.perServer; n++) await join(B.url, `cap-${1 + (n % (LIMITS.openCanvases - 1))}`, person(`q-${n}`), quiet);
  await refused('cap-1', 'p-new', 'the server\'s 201st');
  held[0].close(1000);
  await code(held[0], 'one leaves');
  await until(async () => (await open(B.url, 'cap-1', person('p-new'), quiet)).you, 'its place is free');
});

check('bytes sent with the handshake are read, and the server ends its half when the page ends its', async () => {
  const B = await board();
  B.canvas('early');
  const key = crypto.randomBytes(16).toString('base64');
  const c = await join(B.url, 'early');
  const early = c.build(Buffer.from(JSON.stringify(rename('Early'))));
  // allowHalfOpen: this end closes only its own half, so `end` is the server ending the other
  const s = net.connect({ port: B.port, host: '127.0.0.1', allowHalfOpen: true });
  s.on('error', () => {});
  const ended = new Promise((r) => s.once('end', r));
  s.resume();
  s.write(Buffer.concat([Buffer.from(`GET /canvas?slug=early HTTP/1.1\r\nHost: 127.0.0.1:${B.port}\r\nOrigin: ${B.url}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`), early]));
  try {
    assert.equal((await c.next((m) => m.t === 'ops', WAIT)).ops[0].value, 'Early', 'the edit sent with the handshake');
    s.end();
    await within(ended, 'the server\'s half ended');
  } finally { s.destroy(); }
});

check('through the gateway a View person\'s edit is refused by the headers it sets, whatever the browser sends', async (t) => {
  const B = await board();
  B.canvas('gated');
  delete process.env.DEVTEAM_CLAIM_TOKEN;
  const G = await import(pathToFileURL(path.join(testDir, '..', 'cloud', 'gateway.mjs')).href);
  const dir = path.join(B.F.base, 'gateway');
  const iso = new Date().toISOString();
  const key = (id) => ({ userId: 'u', jwk: {}, alg: -7, signCount: 0, rp: 'box.localhost', id });
  const hash = (b) => crypto.createHash('sha256').update(b).digest('base64url');
  const row = (id, name, role, level) => ({ id, name, role, level, methods: role === 'owner' ? [] : [{ id: `m-${id}`, type: 'passkey', key: id, label: 'passkey 1', added_at: iso, last_used: null, data: key(id) }], pushSubs: [], added_at: iso, last_seen: null, notices: [], rev: 1 });
  const tokens = { ana: crypto.randomBytes(32), jo: crypto.randomBytes(32) };
  write(path.join(dir, 'state.json'), JSON.stringify({ passkeys: [{ ...key('k-owner'), name: 'passkey 1', createdAt: iso }], claimHash: null, sessions: [], invites: [], peopleStamp: hash('devteam-people-stamp-v1\nk-owner'),
    people: [row('p-owner', 'Owner', 'owner', 'full'), row('p-ana', 'Ana', 'member', 'view'), row('p-jo', 'Jo', 'member', 'full')],
    peopleSessions: Object.entries(tokens).map(([k, v]) => ({ hash: hash(v), person: `p-${k}`, method: `m-p-${k}`, at: Date.now(), expires: Date.now() + 3600e3 })) }));
  write(path.join(dir, 'ttyd.html'), 'ttyd');
  fs.mkdirSync(path.join(dir, 'uploads'));
  const listed = { hub: 1, instances: [{ devteam: 1, root: '/srv/alpha', port: B.port, name: 'alpha', previews: [] }] };
  const hub = http.createServer((q, r) => { q.resume(); r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(listed)); });
  const port = PORTS + 40;
  const g = G.createGateway({ publicUrl: `http://box.localhost:${port}`, dir, ttydPort: 1, ttydPage: path.join(dir, 'ttyd.html'), uploadsDir: path.join(dir, 'uploads'), hubPage: path.join(testDir, '..', 'docs/devteam/dashboard/hub.html'), log: () => {} });
  const socks = new Set();
  for (const [srv, p] of [[hub, PORTS], [g.server, port]]) {
    srv.on('connection', (c) => { socks.add(c); c.on('close', () => socks.delete(c)); });
    await new Promise((ok, no) => { srv.once('error', no); srv.listen(p, '127.0.0.1', ok); });
    t.after(() => { for (const c of socks) c.destroy(); return new Promise((r) => srv.close(r)); });
  }
  const up = (who) => join(`http://127.0.0.1:${port}`, 'gated', { cookie: `devteam_session=${tokens[who].toString('base64url')}`, 'x-devteam-person': 'p-owner;name=Boss', 'x-devteam-level': 'full' }, { host: `alpha.box.localhost:${port}` });
  const [ana, jo] = [await up('ana'), await up('jo')];
  assert.deepEqual([ana.you.id, jo.you.id], ['p-ana', 'p-jo']);
  ana.send(rename('Ana'));
  assert.equal((await ana.next((m) => m.t === 'refused', WAIT)).why, 'view');
  jo.send(rename('Jo'));
  assert.deepEqual((await ana.next((m) => m.t === 'ops', WAIT)).by, { id: 'p-jo', name: 'Jo', via: 'page' }, 'the only edit applied is Jo\'s');
});

check('two pings unanswered close 1001, as does a hand-over to a new kit; a canvas.mjs that won\'t load is 503 for the canvas alone', async () => {
  const P = project('canvas-pings', PORTS + 61, { DEVTEAM_PRESENCE_PING_MS: '1000', DEVTEAM_KIT_WATCH_MS: '200', DEVTEAM_DASHBOARD_RESTART: 'exit' });
  let dash = null;
  try {
    P.canvas('pings');
    const D = await P.start();
    dash = D.dash;
    const quiet = await join(D.url, 'pings', person('p-quiet'));
    const live = await join(D.url, 'pings', person('p-live'));
    let answered = 0;
    const pong = setInterval(() => { for (const n = live.messages.filter((m) => m.t === 'ping').length; answered < n; answered++) live.send({ t: 'pong' }); }, 50);
    try {
      assert.equal(await code(quiet, 'the silent page'), 1001);
      assert.equal(quiet.messages.filter((m) => m.t === 'ping').length, LIMITS.unansweredPings, 'after two pings');
      await roundTrip(live);
      const scripts = path.join(P.F.old, 'docs/devteam/scripts');
      fs.appendFileSync(path.join(scripts, 'devteam.mjs'), '\n// a new kit\n');
      assert.equal(await within(live.closed, 'the hand-over: closed', 60000), 1001);
      await D.dash.stop();
      dash = null;
      fs.writeFileSync(path.join(scripts, 'canvas.mjs'), "throw new Error('broken');\n");
    } finally { clearInterval(pong); }
    const E = await P.start();
    dash = E.dash;
    assert.deepEqual([(await open(E.url, 'pings')).status, (await get(E.url, 'pings')).status], [503, 503], 'the canvas: 503');
    assert.equal((await open(`${E.url}/presence`)).messages[0]?.presence, 1, 'presence serves on');
  } finally { await dash?.stop(); P.F.done(); }
});
