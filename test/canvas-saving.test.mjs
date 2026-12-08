// kit-657: the canvas saves (canvas@1 §5, §8; the design's "Where a canvas lives, who commits it"), on a real
// dashboard, a real chore worktree and a bare remote. An edit is in canvas.json within 1 s, committed on
// chore-canvas-<slug> with a trailer per editor and pushed within a minute; saving pauses while the branch is
// moved; canvas land and canvas show reach the open session through POST /api/canvas/local. The clock is real:
// waits are for a condition, with a deadline.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, fleetFixture, PORTS, startDashboard, write } from './lib/kit.mjs';
import { LIMITS, openCanvas, request, shapeErrors, startCanvasFake } from './lib/canvas-fake.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const WAIT = 60000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = WAIT) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`${what}: not within ${ms} ms`);
    await sleep(20);
  }
}
const client = () => crypto.randomBytes(8).toString('hex');
const person = (id, name, level) => ({ 'x-devteam-person': `${id};name=${encodeURIComponent(name)}`, ...(level ? { 'x-devteam-level': level } : {}) });

let hubs = 60;
function project(name, env = {}) {
  const F = fleetFixture(name);
  const hub = PORTS + hubs++;
  const wt = (slug) => path.join(F.old, '.worktrees', `chore-canvas-${slug}`);
  const dir = (slug) => path.join(wt(slug), ART, slug);
  const run = (slug) => path.join(F.old, 'docs/devteam/run/canvas', slug);
  // the kit's command, without stopping this process's sockets meanwhile
  const cli = (args, extra = {}) => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: F.env({ ...SUP, ...extra }), stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', out = '';
    p.stdout.on('data', (d) => { out += d; text += d; });
    p.stderr.on('data', (d) => { text += d; });
    p.on('close', (status) => resolve({ status, out, text }));
  });
  const ok = async (args) => { const r = await cli(args); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r; };
  const made = new Map();
  const make = (slug) => { if (!made.has(slug)) made.set(slug, ok(['canvas', 'new', slug, '--title', slug, '--summary', 'A canvas'])); return made.get(slug); };
  // a save's child is done with the worktree's index: it holds the commit's files, and no lock is left
  const settled = (slug) => until(() => !fs.existsSync(path.join(F.old, '.git/worktrees', `chore-canvas-${slug}`, 'index.lock')) && F.g(['diff-index', '--cached', '--name-only', 'HEAD'], wt(slug)) === '', `${slug}: the index follows the commit`);
  const start = async (extra = {}) => { const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_HUB_PORT: String(hub), ...env, ...extra })); return { dash, port, url: `http://127.0.0.1:${port}` }; };
  const text = (slug) => { try { return fs.readFileSync(path.join(dir(slug), 'canvas.json'), 'utf8'); } catch { return ''; } };
  const tip = (slug) => F.g(['rev-parse', `refs/heads/chore-canvas-${slug}`], F.old);
  const orgTip = (slug) => F.g(['rev-parse', `refs/heads/chore-canvas-${slug}`], F.org);
  const body = (sha, cwd = F.old) => F.g(['log', '-1', '--format=%B', sha], cwd);
  const token = () => { try { return fs.readFileSync(path.join(F.old, 'docs/devteam/run/canvas-token'), 'utf8').trim(); } catch { return ''; } };
  return { F, hub, g: F.g, wt, dir, run, cli, ok, make, settled, start, text, tip, orgTip, body, token };
}
// one project and dashboard for the checks that can share it: a commit 1.5 s after the last edit
let shared = null;
const board = () => (shared ??= (async () => { const P = project('canvas-saving', { DEVTEAM_CANVAS_COMMIT_MS: '1500' }); try { return { ...P, ...await P.start() }; } catch (e) { P.F.done(); throw e; } })());
after(async () => { const B = await shared?.catch(() => null); if (B) { await B.dash.stop(); B.F.done(); } });

const clients = new Set();
async function join(url, slug, headers = {}) {
  const c = await openCanvas(url, { slug, headers });
  clients.add(c);
  assert.equal(c.status, 101, `${slug}: upgraded`);
  assert.ok(c.you, `${slug}: welcomed`);
  return c;
}
const closeAll = async () => { const all = [...clients]; clients.clear(); for (const c of all) c.destroy(); await Promise.all(all.map((c) => c.closed)); };
// a page's edit: its first page renamed; resolves with the ops that acks it
async function draw(c, page, value) {
  const as = client();
  c.send({ t: 'edit', client: as, seq: 1, ops: [{ op: 'set', id: page, prop: 'name', value }] });
  const m = await c.next((x) => (x.ack ?? x).client === as, WAIT).catch(() => assert.fail(`${value}: the page got no answer`));
  assert.equal(m.t, 'ops', `${value}: applied`);
  return m;
}
const heard = (c, t, more = () => true) => c.next((m) => m.t === t && more(m), WAIT).catch(() => assert.fail(`no ${t} in ${WAIT} ms`));
const check = (name, fn) => test(`canvas saving: ${name}`, { timeout: 240000 }, async () => { try { await fn(); } finally { await closeAll(); } });

test('canvas A6: an edit is on disk within 1 s and committed and pushed within a minute with each editor\'s name; saving pauses while the branch is moved; canvas land closes the session; a landed, merged and tidied canvas opens again', { timeout: 280000 }, async () => {
  const P = project('canvas-a6');
  let dash = null;
  try {
    await P.make('demo');
    const D = await P.start();
    dash = D.dash;
    const page = JSON.parse(P.text('demo')).pages[0].id;
    const ana = await join(D.url, 'demo', person('p-ana', 'Ana\nEdited-by: Mallory\u0007\u2028x'));
    const ben = await join(D.url, 'demo', person('p-ben', 'Ben'));
    const ben2 = await join(D.url, 'demo', person('p-ben2', 'Ben'));
    const bell = await join(D.url, 'demo', person('p-bell', '\u0007'));
    const view = await join(D.url, 'demo', person('p-vi', 'Vi', 'view'));
    // on disk within 1 s: tried again on a box too loaded to show it, never at a longer bound
    let n = 0;
    const ino = () => fs.statSync(path.join(P.dir('demo'), 'canvas.json')).ino;
    await until(async () => {
      const was = ino();
      const m = await draw(ana, page, `Ana ${++n}`);
      const at = performance.now();
      while (!P.text('demo').includes(`"Ana ${n}"`) && performance.now() - at < 5000) { if (P.text('demo')) JSON.parse(P.text('demo')); await sleep(10); }
      await heard(view, 'saved', (s) => s.rev >= m.rev);
      assert.notEqual(ino(), was, 'a new file renamed over canvas.json, never the old one written in place');
      return performance.now() - at <= 1000;
    }, 'an edit in canvas.json within 1 s');
    assert.deepEqual(fs.readdirSync(P.dir('demo')).sort(), ['artifact.json', 'canvas.json', 'index.html'], 'nothing left beside it');
    const before = P.tip('demo');
    await draw(ben2, page, 'Other Ben');
    await draw(bell, page, 'Bell');
    const last = await draw(ben, page, 'Ben');
    const from = performance.now();
    await until(() => P.tip('demo') !== before && P.g(['show', `${P.tip('demo')}:${ART}/demo/canvas.json`], P.F.old).includes('"Ben"'), 'the commit');
    assert.ok(performance.now() - from > 20000, 'people still drawing are left to it, not committed at each edit');
    assert.ok(performance.now() - from <= 60000, 'committed within a minute');
    const made = P.tip('demo');
    assert.equal(P.body(made), `canvas demo: rev ${last.rev}\n\nEdited-by: Ana Edited-by: Mallory x\nEdited-by: Ben\nEdited-by: p-bell\nEdited-by: Ben`, 'one trailer per editor, control characters removed; none for the View person');
    assert.equal(P.g(['log', '-1', '--format=%an', made], P.F.old), 'devteam canvas');
    await until(() => P.orgTip('demo') === made, 'pushed to the bare remote');
    await P.settled('demo');
    assert.equal(P.g(['status', '--porcelain'], P.wt('demo')), '', 'the worktree is clean at the commit, its page made again');

    // the branch moved: paused, nothing written there, the edits kept; put back: resumed, and written
    P.g(['checkout', '-q', '-b', 'elsewhere'], P.wt('demo'));
    await draw(ana, page, 'While away');
    assert.equal((await heard(ben, 'paused')).why, 'branch-moved');
    await sleep(1200);
    assert.ok(!P.text('demo').includes('While away'), 'nothing written on another branch');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    await heard(ben, 'resumed');
    await heard(ben, 'saved', (m) => m.rev > last.rev);
    assert.ok(P.text('demo').includes('While away'), 'written once the branch is back');

    for (const how of ['merge', 'squash']) {
      const c = how === 'merge' ? ben : await join(D.url, 'demo', person('p-cy', 'Cy'));
      await draw(c, page, `Last, then ${how}`);
      write(path.join(P.dir('demo'), '.canvas-0123456789abcdef.tmp'), 'left by a crash');
      const landed = P.cli(['canvas', 'land', 'demo']);
      assert.equal((await heard(c, 'closed')).why, 'landed', `${how}: the page is told`);
      assert.equal(await c.closed, 1000, `${how}: and closed`);
      const r = await landed;
      assert.equal(r.status, 0, `canvas land\n${r.text}`);
      assert.equal((await openCanvas(D.url, { slug: 'demo' })).status, 404, `${how}: no page opens it`);
      const tip = P.orgTip('demo');
      assert.ok(P.g(['show', `${tip}:${ART}/demo/canvas.json`], P.F.org).includes(`Last, then ${how}`), `${how}: the last edit landed`);
      assert.match(P.body(tip, P.F.org), how === 'merge' ? /^Edited-by: Ben$/m : /^Edited-by: Cy$/m, `${how}: with its editor's name`);
      P.g(['fetch', '-q', 'origin'], P.F.old);
      if (how === 'merge') P.g(['merge', '-q', '--no-ff', '-m', 'Merge', 'origin/chore-canvas-demo'], P.F.old);
      else { P.g(['merge', '-q', '--squash', 'origin/chore-canvas-demo'], P.F.old); P.g(['commit', '-qm', 'squashed'], P.F.old); }
      P.g(['push', '-q', 'origin', 'main'], P.F.old);
      P.g(['worktree', 'remove', '--force', P.wt('demo')], P.F.old);
      await P.ok(['canvas', 'edit', 'demo']);
      const again = await join(D.url, 'demo');
      const m = await draw(again, page, `Open again after a ${how}`);
      await heard(again, 'saved', (s) => s.rev >= m.rev);
      again.close(1000);
      await again.closed;
      await until(() => P.orgTip('demo') === P.tip('demo') && P.body(P.tip('demo')).startsWith(`canvas demo: rev ${m.rev}`), `${how}: the last page leaving commits and pushes`);
    }
  } finally { await closeAll(); await dash?.stop(); P.F.done(); }
});

// a project whose commit timer never fires, so a commit seen is the last page's leaving or a start's
check('the last page leaving commits; a second dashboard takes nothing from the first; a restart reads back the last saved rev under a new session id, and commits what the last one wrote, with its editor\'s name', async () => {
  const P = project('canvas-restart', { DEVTEAM_CANVAS_COMMIT_MS: '3000000' });
  let dash = null, other = null;
  try {
    await P.make('demo');
    const D = await P.start();
    dash = D.dash;
    const page = JSON.parse(P.text('demo')).pages[0].id;
    const leaves = async (value) => {
      const was = P.tip('demo');
      const c = await join(D.url, 'demo', person('p-ana', 'Ana'));
      const m = await draw(c, page, value);
      c.close(1000);
      await until(() => P.tip('demo') !== was, `${value}: the last page leaving commits`);
      assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${m.rev}\n\nEdited-by: Ana`);
      await until(() => !fs.existsSync(`${P.run('demo')}.lock`), `${value}: and lets the canvas go`);
    };
    await leaves('One');
    // a start on the port in use: it exits, and the first goes on committing and answering
    const key = P.token();
    other = startDashboard(P.F.old, P.F.env({ DEVTEAM_HUB_PORT: String(P.hub) }), ['--port', String(D.port)]);
    await until(() => other.p.exitCode !== null, 'a dashboard on a port in use exits');
    assert.match(other.out(), /EADDRINUSE/);
    assert.equal(P.token(), key, 'the token is the one the first dashboard has');
    await leaves('Two');
    const a = await join(D.url, 'demo', person('p-ana', 'Ana'));
    assert.ok(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).session?.id, 'canvas show still reaches it');
    // one on a port of its own: the canvas is the first's while a page is on it
    const E = await P.start();
    other = E.dash;
    assert.equal((await openCanvas(E.url, { slug: 'demo' })).status, 503, 'a second dashboard doesn\'t open what the first holds');
    await other.stop();
    const m = await draw(a, page, 'Saved');
    await heard(a, 'saved', (x) => x.rev === m.rev);
    const was = P.tip('demo');
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    assert.equal(P.tip('demo'), was, 'stopped before its commit');
    // no dashboard running, its lock left behind: canvas show reads the disk, as with none ever started
    assert.ok(fs.existsSync(`${P.run('demo')}.lock`), 'the dead dashboard\'s lock is still there');
    assert.equal(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).session, null, 'canvas show with no dashboard: no session');
    const G = await P.start();
    dash = G.dash;
    const doc = (await request(`${G.url}/api/canvas/doc?slug=demo`)).json;
    const b = await join(G.url, 'demo');
    assert.deepEqual([b.messages[0].rev, doc.rev, doc.doc.pages[0].name], [m.rev, m.rev, 'Saved'], 'the last saved rev and document');
    assert.equal(b.messages[0].session, doc.session, 'GET /api/canvas/doc and welcome carry one session id');
    assert.notEqual(b.messages[0].session, a.messages[0].session, 'a new one');
    await until(() => P.tip('demo') !== was, 'the new dashboard commits it');
    assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${m.rev}\n\nEdited-by: Ana`);

    // paused, the page gone, then a crash: the edits are kept, and written once the branch is back
    await P.settled('demo');
    P.g(['checkout', '-q', '--detach', 'origin/main'], P.wt('demo'));
    const held = await draw(b, page, 'Held over a crash');
    await heard(b, 'paused');
    assert.equal(JSON.parse((await P.ok(['canvas', 'show', 'demo', '--json'])).out).doc.pages[0].name, 'Held over a crash', 'canvas show has it with no canvas in the worktree');
    const late = await join(G.url, 'demo');
    assert.deepEqual([late.messages[0].rev, late.messages[0].paused], [held.rev, { why: 'branch-moved' }], 'and so does a page that opens then');
    await until(() => fs.existsSync(`${P.run('demo')}.held`), 'kept in run/');
    await closeAll();
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    assert.match((await P.cli(['canvas', 'land', 'demo'])).text, /edits kept in .*demo\.held are not in/, 'no landing without them');
    P.g(['checkout', '-q', '--detach', 'origin/main'], P.wt('demo'));
    const H = await P.start();
    dash = H.dash;
    const back = await join(H.url, 'demo');
    assert.equal(back.messages[0].rev, held.rev, 'the next dashboard has them');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    await until(() => P.text('demo').includes('Held over a crash'), 'written once the branch is back');
    // saved and not committed, then thrown away in the worktree, and a crash: not lost
    const thrown = await draw(back, page, 'Saved, then thrown away');
    await heard(back, 'saved', (x) => x.rev === thrown.rev);
    process.kill(dash.p.pid, 'SIGKILL');
    await dash.stop();
    P.g(['checkout', '-q', '--', '.'], P.wt('demo'));
    const I = await P.start();
    dash = I.dash;
    const kept = await join(I.url, 'demo');
    assert.equal(kept.messages[0].rev, thrown.rev, 'the next dashboard has what was saved');
    await until(() => P.text('demo').includes('Saved, then thrown away'), 'and writes it again');
    kept.close(1000);
    await until(() => !fs.existsSync(`${P.run('demo')}.lock`), 'committed and let go');
    assert.ok(!fs.existsSync(`${P.run('demo')}.held`), 'and no longer kept');

    // a canvas isn't opened from another branch's checkout
    P.g(['checkout', '-q', '--detach'], P.wt('demo'));
    assert.equal((await openCanvas(I.url, { slug: 'demo' })).status, 503, 'off its branch: not opened');
    assert.equal((await request(`${I.url}/api/canvas/doc?slug=demo`)).status, 503, 'nor read');
    P.g(['checkout', '-q', 'chore-canvas-demo'], P.wt('demo'));
    assert.equal((await join(I.url, 'demo')).messages[0].rev, thrown.rev, 'back on it: opened');

    // stopped the usual way (SIGTERM) after a save: the next start commits it, with its editor's name
    const last = await join(I.url, 'demo', person('p-ana', 'Ana'));
    const stopped = await draw(last, page, 'Saved, then stopped');
    await heard(last, 'saved', (x) => x.rev === stopped.rev);
    const before = P.tip('demo');
    await dash.stop();
    const J = await P.start();
    dash = J.dash;
    await join(J.url, 'demo');
    await until(() => P.tip('demo') !== before, 'the next start commits what a stopped one saved');
    assert.equal(P.body(P.tip('demo')), `canvas demo: rev ${stopped.rev}\n\nEdited-by: Ana`);
  } finally { await closeAll(); await other?.stop(); await dash?.stop(); P.F.done(); }
});

check('people who never stop drawing are committed all the same', async () => {
  const B = await board();
  await B.make('shown');
  const page = JSON.parse(B.text('shown')).pages[0].id;
  const c = await join(B.url, 'shown', person('p-ana', 'Ana'));
  const was = B.tip('shown');
  let n = 0;
  await until(async () => { await draw(c, page, `On and on ${++n}`); await sleep(200); return B.tip('shown') !== was; }, 'a commit while the edits go on', 20000);
});

check('pages that come and go at once leave the dashboard serving', async () => {
  const B = await board();
  await B.make('local');
  for (let i = 0; i < 20; i++) { (await join(B.url, 'local')).destroy(); await until(() => !fs.existsSync(`${B.run('local')}.lock`), 'let go'); }
  assert.equal(B.dash.p.exitCode, null, 'still running');
  assert.equal((await request(`${B.url}/api/canvas/doc?slug=local`)).status, 200);
});

// POST /api/canvas/local: one test for each thing it refuses, beside the same request taken
const localAsk = (B, headers = {}, over = {}) => request(`${B.url}/api/canvas/local?slug=${over.slug ?? 'local'}`, { method: over.method ?? 'POST', headers: { 'x-devteam-canvas-token': B.token(), 'Content-Type': 'application/json', ...headers }, body: over.body ?? { by: 'supervisor', do: 'show' } });
const localBoard = async () => { const B = await board(); await B.make('local'); await join(B.url, 'local'); return B; };
for (const [what, headers] of [
  ['Origin', (B) => ({ Origin: B.url })],
  ['Sec-Fetch-Site', () => ({ 'Sec-Fetch-Site': 'same-origin' })],
  ['x-devteam-relay', () => ({ 'x-devteam-relay': '1' })],
  ['x-devteam-person', () => ({ 'x-devteam-person': 'p-a;name=A' })],
  ['x-devteam-level', () => ({ 'x-devteam-level': 'full' })],
]) {
  check(`the local route refuses a request carrying ${what}`, async () => {
    const B = await localBoard();
    assert.equal((await localAsk(B)).status, 200, 'without it: taken');
    assert.equal((await localAsk(B, headers(B))).status, 403, `with ${what}: 403`);
    assert.equal((await localAsk(B, { [what]: '' })).status, 403, `with an empty ${what}: 403`);
  });
}
check('the local route refuses a request without the token in run/canvas-token, which only its owner can read', async () => {
  const B = await localBoard();
  assert.equal((await localAsk(B)).status, 200, 'with it: taken');
  assert.equal(fs.statSync(path.join(B.F.old, 'docs/devteam/run/canvas-token')).mode & 0o777, 0o600);
  for (const t of [null, '', 'x', `${B.token()}0`, [B.token(), B.token()]]) assert.equal((await localAsk(B, { 'x-devteam-canvas-token': t })).status, 403, `${JSON.stringify(t)?.length}: 403`);
});
check('the local route takes POST alone, and its other statuses are the contract\'s', async () => {
  const B = await localBoard();
  for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await localAsk(B, {}, { method })).status, 404, method);
  await B.make('quiet');
  const none = await localAsk(B, {}, { slug: 'quiet' });
  assert.deepEqual([none.status, none.json], [503, { why: 'no-session' }], 'no page open');
  assert.equal((await localAsk(B, {}, { slug: 'nosuch' })).status, 404);
  assert.equal((await localAsk(B, {}, { slug: '..%2Flocal' })).status, 404);
  write(`${B.run('gone')}.held`, '{}');
  assert.match((await B.cli(['canvas', 'new', 'gone', '--title', 'G', '--summary', 'S'])).text, /edits to an earlier canvas gone are kept/);
  fs.rmSync(`${B.run('gone')}.held`);
  write(`${B.run('quiet')}.landed`, '{}\n');
  const closed = await localAsk(B, {}, { slug: 'quiet' });
  assert.deepEqual([closed.status, closed.json], [423, { why: 'closed' }], 'landed');
  for (const body of ['{', [], { by: 'supervisor' }, { by: 'a b', do: 'show' }, { by: 'supervisor', do: 'delete' }, { by: 'supervisor', do: 'show', x: 1 }]) assert.equal((await localAsk(B, {}, { body })).status, 400, JSON.stringify(body));
  assert.equal((await request(`${B.url}/api/canvas/local?slug=local`, { method: 'POST', headers: { 'x-devteam-canvas-token': B.token() }, body: '', contentLength: LIMITS.localBodyBytes + 1 })).status, 413);
});

check('canvas show --json reaches the open session: its rev, document, people and whether saving is paused', async () => {
  const B = await board();
  await B.make('shown');
  const page = JSON.parse(B.text('shown')).pages[0].id;
  assert.equal(JSON.parse((await B.ok(['canvas', 'show', 'shown', '--json'])).out).session, null, 'no page open');
  const c = await join(B.url, 'shown', person('p-ana', 'Ana'));
  B.g(['checkout', '-q', '--detach'], B.wt('shown'));
  const m = await draw(c, page, 'Held in memory');
  await heard(c, 'paused');
  const r = JSON.parse((await B.ok(['canvas', 'show', 'shown', '--json'])).out);
  assert.deepEqual([r.rev, r.doc.pages[0].name, r.session?.id, r.session?.paused, r.session?.saved < m.rev], [m.rev, 'Held in memory', c.messages[0].session, { why: 'branch-moved' }, true]);
  assert.deepEqual(r.session.people, [{ id: 'p-ana', name: 'Ana', ids: [] }]);
  assert.match((await B.ok(['canvas', 'show', 'shown'])).out, /1 person on it, .*saving is paused/);
  // land refuses rather than leave the edit behind
  const land = await B.cli(['canvas', 'land', 'shown']);
  assert.notEqual(land.status, 0);
  assert.match(land.text, /saving is paused/);
  B.g(['checkout', '-q', 'chore-canvas-shown'], B.wt('shown'));
  await heard(c, 'resumed');
});

check('canvas land refused by its own checks leaves the pages open', async () => {
  const B = await board();
  await B.make('refused');
  const page = JSON.parse(B.text('refused')).pages[0].id;
  const c = await join(B.url, 'refused', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  write(path.join(B.wt('refused'), 'stray.txt'), 'not the canvas\n');
  const r = await B.cli(['canvas', 'land', 'refused']);
  assert.notEqual(r.status, 0);
  assert.match(r.text, /has changes outside .*stray\.txt/);
  fs.rmSync(path.join(B.wt('refused'), 'stray.txt'));
  const m = await draw(c, page, 'After');
  await heard(c, 'saved', (s) => s.rev >= m.rev);
  assert.ok(!c.messages.some((x) => x.t === 'closed'), 'no page was closed');
});

check('canvas land checks again once the session is closed: a file put outside the folder meanwhile is refused, and the canvas opens again', async () => {
  const B = await board();
  await B.make('late');
  const page = JSON.parse(B.text('late')).pages[0].id;
  const c = await join(B.url, 'late', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  // land's own git, which puts the file there once the canvas is marked landed
  const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
  const bin = path.join(B.F.base, 'late-bin');
  write(path.join(bin, 'git'), `#!/bin/sh\n[ -e '${B.run('late')}.landed' ] && : > '${B.wt('late')}/late.txt'\nexec '${real}' "$@"\n`);
  fs.chmodSync(path.join(bin, 'git'), 0o755);
  const r = await B.cli(['canvas', 'land', 'late'], { PATH: `${bin}${path.delimiter}${process.env.PATH}` });
  assert.notEqual(r.status, 0, r.text);
  assert.match(r.text, /has changes outside .*late\.txt.*Nothing landed/);
  assert.equal((await heard(c, 'closed')).why, 'landed', 'the session was closed by then');
  assert.ok(!fs.existsSync(`${B.run('late')}.landed`), 'the mark is taken away');
  assert.ok(!B.g(['log', '--format=%s', 'refs/heads/chore-canvas-late'], B.F.org).includes('chore-canvas-late:'), 'no landing reached origin');
  fs.rmSync(path.join(B.wt('late'), 'late.txt'));
  const again = await join(B.url, 'late');
  assert.equal(again.messages[0].rev, JSON.parse(B.text('late')).rev, 'a page opens it again, nothing lost');
});

check('saving pauses, and welcome says so, while something else is staged, the worktree is gone or canvas.json is someone else\'s; the edits outlive the last page', async () => {
  const B = await board();
  await B.make('waits');
  const page = JSON.parse(B.text('waits')).pages[0].id;
  const wt = B.wt('waits');
  const file = path.join(B.dir('waits'), 'canvas.json');
  let c = await join(B.url, 'waits', person('p-ana', 'Ana'));
  assert.ok(!c.messages[0].paused, 'welcome while saving: no paused');
  // another git at work for a moment (a checkout midway): nothing is written, and nobody is told of a pause
  const busy = path.join(B.F.old, '.git/worktrees/chore-canvas-waits/index.lock');
  write(busy, '');
  const brief = await draw(c, page, 'Meanwhile');
  await sleep(1000);
  assert.ok(!B.text('waits').includes('Meanwhile'), 'nothing written while a git holds the index');
  fs.rmSync(busy);
  await heard(c, 'saved', (s) => s.rev === brief.rev);
  assert.ok(!c.messages.some((m) => m.t === 'paused'), 'no pause for a moment\'s wait');
  const cases = [
    ['index-dirty', () => write(busy, ''), async () => { assert.match((await B.ok(['canvas', 'show', 'waits'])).out, /index\.lock .*left by one that stopped; delete \.git\/worktrees\/chore-canvas-waits\/index\.lock/, 'show names the lock, and the way out'); fs.rmSync(busy); }],
    ['index-dirty', () => { B.g(['config', 'remote.planted.promisor', 'true'], B.F.old); fs.utimesSync(path.join(path.dirname(busy), 'index'), new Date(), new Date()); }, () => B.g(['config', '--unset', 'remote.planted.promisor'], B.F.old)],
    ['index-dirty', () => { write(path.join(wt, 'other.txt'), 'x\n'); B.g(['add', 'other.txt'], wt); }, () => { B.g(['reset', '-q', '--', 'other.txt'], wt); fs.rmSync(path.join(wt, 'other.txt')); }],
    ['index-dirty', () => write(path.join(B.F.old, '.git/worktrees/chore-canvas-waits/MERGE_HEAD'), `${B.tip('waits')}\n`), () => fs.rmSync(path.join(B.F.old, '.git/worktrees/chore-canvas-waits/MERGE_HEAD'))],
    ['worktree-gone', () => fs.renameSync(wt, `${wt}-aside`), () => fs.renameSync(`${wt}-aside`, wt)],
    ['branch-moved', () => { const d = JSON.parse(B.text('waits')); d.pages[0].name = 'By hand'; fs.writeFileSync(file, JSON.stringify(d)); }, () => B.g(['checkout', '-q', '--', `${ART}/waits/canvas.json`], wt)],
    // committed there by someone else: putting the file back gives their text again, so it is deleted
    ['branch-moved', () => { const d = JSON.parse(B.text('waits')); d.pages[0].name = 'By hand'; fs.writeFileSync(file, JSON.stringify(d)); B.g(['commit', '-qam', 'by hand'], wt); }, () => fs.rmSync(file)],
  ];
  for (const [i, [why, upset, mend]] of cases.entries()) {
    const first = await draw(c, page, `Before ${why} ${i}.`);
    await heard(c, 'saved', (s) => s.rev >= first.rev);
    await until(() => B.body(B.tip('waits')).startsWith(`canvas waits: rev ${first.rev}`), `${why}: committed first`);
    await B.settled('waits');
    upset();
    const m = await draw(c, page, `During ${why} ${i}.`);
    assert.equal((await heard(c, 'paused')).why, why);
    // another canvas goes on saving and committing while this one is paused
    if (i === 3) {
      await B.make('other');
      const o = await join(B.url, 'other', person('p-bo', 'Bo'));
      const om = await draw(o, JSON.parse(B.text('other')).pages[0].id, 'Elsewhere');
      await until(() => B.body(B.tip('other')) === `canvas other: rev ${om.rev}\n\nEdited-by: Bo`, 'another canvas commits while this one is paused');
      o.close(1000);
      await o.closed;
    }
    assert.ok(!B.text('waits').includes(`During ${why} ${i}.`), `${why}: not written`);
    if (why === 'branch-moved') assert.equal(JSON.parse(B.text('waits')).pages[0].name, 'By hand', 'someone else\'s canvas.json is not written over');
    // the last page leaves, and another opens: the edit is still there, and welcome says saving is paused
    c.close(1000);
    await c.closed;
    await sleep(300);
    c = await join(B.url, 'waits', person('p-ana', 'Ana'));
    assert.deepEqual([c.messages[0].rev, c.messages[0].paused], [m.rev, { why }], `${why}: welcome`);
    assert.deepEqual(shapeErrors('welcome', c.messages[0]), []);
    await mend();
    await heard(c, 'resumed');
    await until(() => B.text('waits').includes(`During ${why} ${i}.`), `${why}: written once it is put right`);
    await until(() => B.body(B.tip('waits')) === `canvas waits: rev ${m.rev}\n\nEdited-by: Ana`, `${why}: and committed`);
    assert.ok(!(await join(B.url, 'waits')).messages[0].paused, `${why}: a page that connects now isn't told paused`);
  }
});

check('only the canvas reaches origin: no commit or file outside it, no hook or push url of the repository\'s; a push that failed is tried again', async () => {
  const B = await board();
  await B.make('pushes');
  const page = JSON.parse(B.text('pushes')).pages[0].id;
  const wt = B.wt('pushes');
  const ran = path.join(B.F.base, 'hook-ran');
  for (const h of ['pre-commit', 'post-commit', 'pre-push', 'reference-transaction', 'post-index-change']) { write(path.join(B.F.old, '.git/hooks', h), `#!/bin/sh\necho ${h} >> '${ran}'\n`); fs.chmodSync(path.join(B.F.old, '.git/hooks', h), 0o755); }
  write(path.join(B.dir('pushes'), 'notes.txt'), 'not the canvas\'s\n');
  const c = await join(B.url, 'pushes', person('p-ana', 'Ana'));
  const committed = async (value) => { const m = await draw(c, page, value); await until(() => B.body(B.tip('pushes')).startsWith(`canvas pushes: rev ${m.rev}`), `${value}: committed`); return B.tip('pushes'); };
  const one = await committed('One');
  await until(() => B.orgTip('pushes') === one, 'pushed');
  assert.ok(!fs.existsSync(ran), 'no hook ran');
  assert.ok(!B.g(['ls-tree', '-r', '--name-only', one, '--', `${ART}/pushes/`], B.F.old).includes('notes.txt'), 'a file the canvas doesn\'t know is not committed');
  for (const h of fs.readdirSync(path.join(B.F.old, '.git/hooks'))) if (!h.endsWith('.sample')) fs.rmSync(path.join(B.F.old, '.git/hooks', h));
  // another push url: committed, not pushed to either, said by show; taken away, pushed
  const evil = path.join(B.F.base, 'evil.git');
  B.g(['init', '-q', '--bare', evil], B.F.base);
  B.g(['config', 'remote.origin.pushurl', evil], B.F.old);
  const two = await committed('Two');
  const failed = () => B.ok(['canvas', 'show', 'pushes', '--json']).then((r) => JSON.parse(r.out).session.commit.error);
  await until(async () => /pushurl/.test(await failed() ?? ''), 'show says why it isn\'t pushed');
  assert.deepEqual([B.orgTip('pushes'), B.g(['for-each-ref'], evil)], [one, ''], 'pushed nowhere');
  B.g(['config', '--unset', 'remote.origin.pushurl'], B.F.old);
  await until(() => B.orgTip('pushes') === two, 'pushed later, with no new edit');
  // a commit on origin's branch that this one lacks
  const theirs = B.g(['-c', 'user.name=x', '-c', 'user.email=x@example.com', 'commit-tree', `${two}^{tree}`, '-p', two, '-m', 'theirs'], B.F.org);
  B.g(['update-ref', 'refs/heads/chore-canvas-pushes', theirs], B.F.org);
  await committed('Over theirs');
  await until(async () => /which .* lacks/.test(await failed() ?? ''), 'show says origin has more');
  assert.equal(B.orgTip('pushes'), theirs, 'a commit on origin is never pushed over');
  B.g(['update-ref', 'refs/heads/chore-canvas-pushes', two], B.F.org);
  const three = B.tip('pushes');
  await until(() => B.orgTip('pushes') === three, 'pushed once it is gone');
  // a session's own commit on the branch, outside the folder
  await B.settled('pushes');
  write(path.join(wt, 'secret.txt'), 'x\n');
  B.g(['add', 'secret.txt'], wt);
  B.g(['commit', '-qm', 'not the canvas'], wt);
  await committed('Three');
  await until(async () => /outside .*secret\.txt/.test(await failed() ?? ''), 'show says what stops the push');
  assert.equal(B.orgTip('pushes'), three, 'the commit outside the folder never reaches origin');
});

check('a page within its rate stays open when the server stood still; one over it is closed', async () => {
  const B = await board();
  await B.make('stall');
  const page = JSON.parse(B.text('stall')).pages[0].id;
  const c = await join(B.url, 'stall', person('p-ana', 'Ana'));
  await draw(c, page, 'Before');
  const as = client();
  // 10 edits a second for 4 s, while the dashboard is stopped
  process.kill(B.dash.p.pid, 'SIGSTOP');
  try { for (let seq = 1; seq <= 40; seq++) { c.send({ t: 'edit', client: as, seq, ops: [{ op: 'set', id: page, prop: 'name', value: `Drag ${seq}` }] }); await sleep(100); } } finally { process.kill(B.dash.p.pid, 'SIGCONT'); }
  const end = await Promise.race([c.next((m) => m.ack?.client === as && m.ack.seq === 40, WAIT), c.closed]);
  assert.equal(end?.ack?.seq, 40, `every edit applied, the page still open (${JSON.stringify(end)})`);
  await sleep(6500); // what the stall allowed has run out
  c.raw(Buffer.concat(Array.from({ length: 120 }, () => c.build(Buffer.from('{"t":"x"}')))));
  assert.equal(await c.closed, 1008, '120 at once, with no stall');
  // a stall with the page silent: what it allowed is spent by a burst, and not given again the next second
  const d = await join(B.url, 'stall', person('p-ana', 'Ana'));
  process.kill(B.dash.p.pid, 'SIGSTOP');
  try { await sleep(4000); } finally { process.kill(B.dash.p.pid, 'SIGCONT'); }
  const burst = (n) => d.raw(Buffer.concat(Array.from({ length: n }, () => d.build(Buffer.from('{"t":"x"}')))));
  burst(110);
  assert.equal(await Promise.race([d.closed, sleep(1200).then(() => 'open')]), 'open', '110 at once, just after the stall');
  burst(120);
  assert.equal(await d.closed, 1008, '120 more a second later: the stall\'s share was spent');
});

check('a git that never answers holds up no page\'s document', async () => {
  const F = project('canvas-slow-git', { DEVTEAM_GH_TIMEOUT_MS: '1000' });
  let dash = null;
  try {
    await F.make('demo');
    const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
    write(path.join(F.F.base, 'bin', 'git'), `#!/bin/sh\n[ "$1 $2 $3" = "config --get remote.origin.url" ] && [ -e '${F.F.base}/hang' ] && exec sleep 100\nexec '${real}' "$@"\n`);
    fs.chmodSync(path.join(F.F.base, 'bin', 'git'), 0o755);
    const D = await F.start({ PATH: `${path.join(F.F.base, 'bin')}${path.delimiter}${process.env.PATH}` });
    dash = D.dash;
    write(path.join(F.F.base, 'hang'), '');
    const got = await Promise.race([request(`${D.url}/api/canvas/doc?slug=demo`), sleep(30000)]);
    assert.deepEqual([got?.status, got?.json?.repo], [200, { name: null, public: null }]);
  } finally { await dash?.stop(); F.F.done(); }
});

check('a long name is one trailer, whole', async () => {
  const B = await board();
  await B.make('named');
  const c = await join(B.url, 'named', person('p-long', '\u270f'.repeat(40)));
  const m = await draw(c, JSON.parse(B.text('named')).pages[0].id, 'Named');
  await until(() => B.body(B.tip('named')).startsWith(`canvas named: rev ${m.rev}`), 'committed');
  // 80 bytes of JSON, as the session cuts a name: one line, no character split
  assert.equal(B.body(B.tip('named')), `canvas named: rev ${m.rev}\n\nEdited-by: ${'\u270f'.repeat(26)}`);
});

check('the fake says welcome.paused as the server does', async () => {
  const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Page 1', children: [] }], nodes: {} };
  const fake = await startCanvasFake({ canvases: { demo: doc } });
  try {
    assert.ok(!('paused' in (await join(fake.url, 'demo')).messages[0]), 'saving: no key');
    fake.pause('demo', 'index-dirty');
    const w = (await join(fake.url, 'demo')).messages[0];
    assert.deepEqual([w.paused, shapeErrors('welcome', w)], [{ why: 'index-dirty' }, []]);
    assert.notDeepEqual(shapeErrors('welcome', { ...w, paused: { why: 'tired' } }), [], 'a why the contract doesn\'t have');
    assert.deepEqual(shapeErrors('welcome', { ...w, paused: null }), [], 'null reads as not paused');
    fake.resume('demo');
    assert.ok(!('paused' in (await join(fake.url, 'demo')).messages[0]), 'resumed: no key');
  } finally { await closeAll(); await fake.close(); }
});
