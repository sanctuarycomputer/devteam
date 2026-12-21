// kit-665: the Library knows a canvas. Its rows (artifacts --json, /api/data's library.artifacts) say
// canvas; a canvas open for editing is listed at chore-canvas-<slug> while its worktree is there, read
// from its branch's last commit, never from disk, so every reader's fingerprint is the branch tree's
// and the 500 ms writes add nothing to run/cache/artifact-oids.json; a canvas subject says no "changed
// since". One scratch project and one dashboard shared by the file's tests; each test puts the state
// it needs (the canvas only on main, or open for editing).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fleetFixture, dashboardOnFreePort, REAL_GIT } from './lib/kit.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ART = 'docs/devteam/project/artifacts';
const BR = 'chore-canvas-demo';

// a project, the supervisor's commands from its main checkout, and its rows as artifacts --json has them
function project(name) {
  const F = fleetFixture(name);
  const run = (args, role = SUP) => { const r = F.run(F.old, args, role); return { ...r, text: `${r.out}\n${r.err}` }; };
  const ok = (args, role = SUP) => { const r = run(args, role); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r.out; };
  const wt = path.join(F.old, '.worktrees', BR);
  const file = path.join(wt, ART, 'demo', 'canvas.json');
  const landedMark = path.join(F.old, 'docs/devteam/run/canvas/demo.landed');
  const rows = () => JSON.parse(ok(['artifacts', '--json'], {}));
  return { ...F, run, ok, wt, file, landedMark, rows };
}
// canvas new, then a document of two pages (n-card on p-main, n-side on p-two) and its static page,
// committed and pushed on the branch as a session saves it
function seed(P) {
  P.ok(['canvas', 'new', 'demo', '--title', 'Demo canvas', '--summary', 'A canvas to test with']);
  const node = (parent, name, x) => ({ type: 'rect', parent, name, x, y: 0, size: { w: 120, h: 80 }, fill: '#e5e7eb' });
  const doc = { canvas: 1, rev: 1, tokens: {}, pages: [{ id: 'p-main', name: 'Main', children: ['n-card'] }, { id: 'p-two', name: 'Two', children: ['n-side'] }], nodes: { 'n-card': node('p-main', 'Card', 0), 'n-side': node('p-two', 'Side', 40) } };
  fs.writeFileSync(P.file, `${JSON.stringify(doc, null, 2)}\n`);
  fs.writeFileSync(path.join(path.dirname(P.file), 'index.html'), staticPage(doc).html);
  P.g(['commit', '-qam', 'canvas demo: rev 1'], P.wt);
  P.g(['push', '-q', 'origin', BR], P.wt);
}
// main merges the branch, pushes, and the worktree is tidied
function landOnMain(P) {
  P.g(['fetch', '-q', 'origin'], P.old);
  P.g(['merge', '-q', '--no-ff', '-m', `Merge ${BR}`, `origin/${BR}`], P.old);
  P.g(['push', '-q', 'origin', 'main'], P.old);
  P.g(['worktree', 'remove', '--force', P.wt], P.old);
}
const open = (P) => P.ok(['canvas', 'edit', 'demo']);
// the states a test puts: only on main (no worktree), or open for editing with nothing uncommitted
// and not marked landed. Only on main drops the local branch too: a commit a test made there and
// never pushed (S2's) would leave it unmerged, and canvas edit refuses that
function onlyOnMain(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (fs.existsSync(P.wt)) P.g(['worktree', 'remove', '--force', P.wt], P.old);
  if (execFileSync('git', ['branch', '--list', BR], { cwd: P.old, encoding: 'utf8' }).trim()) P.g(['branch', '-q', '-D', BR], P.old);
}
function openClean(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (!fs.existsSync(P.wt)) open(P);
  else P.g(['checkout', '-q', '--', `${ART}/demo`], P.wt);
}
// an uncommitted write of canvas.json, as a session's 500 ms write leaves it
function write(P, n) {
  const d = JSON.parse(cliRead(fs.readFileSync, fs, P.file, 'utf8'));
  d.rev += 1; d.pages[0].name = `Page ${n}`;
  fs.writeFileSync(P.file, `${JSON.stringify(d, null, 2)}\n`);
}
// sha256 of the branch tree's entries of the folder, `<path in the folder>\0<oid>\n` sorted by path
function branchFp(P) {
  const lines = P.g(['ls-tree', '-r', '-z', `refs/heads/${BR}`, '--', `${ART}/demo/`], P.old).split('\0').filter(Boolean).map((l) => {
    const tab = l.indexOf('\t');
    return { p: l.slice(tab + 1).slice(`${ART}/demo/`.length), oid: l.slice(0, tab).split(/\s+/)[2] };
  });
  assert.ok(lines.some((e) => e.p === 'canvas.json'), 'the branch holds canvas.json');
  return crypto.createHash('sha256').update(lines.sort((a, b) => (a.p < b.p ? -1 : a.p > b.p ? 1 : 0)).map((e) => `${e.p}\0${e.oid}\n`).join('')).digest('hex');
}

let P;
let d;
let base;
// a git ahead of the real one on the dashboard's PATH, which its owner children inherit: while the
// file `slow` names exists, a fetch waits 3 s first (R5's two presses at once)
let slow;
before(async () => {
  P = project('k665-lib');
  seed(P);
  landOnMain(P);
  const shim = path.join(P.base, 'git-slow');
  slow = path.join(P.base, 'slow-fetch');
  fs.mkdirSync(shim);
  fs.writeFileSync(path.join(shim, 'git'), `#!/bin/sh\ncase " $* " in *" fetch "*) [ -e "${slow}" ] && sleep 3 ;; esac\nexec "${REAL_GIT}" "$@"\n`, { mode: 0o755 });
  d = await dashboardOnFreePort(P.old, { ...P.env({}), PATH: `${shim}${path.delimiter}${process.env.PATH}` });
  base = `http://127.0.0.1:${d.port}`;
});
after(async () => { await d?.dash.stop(); P?.done(); });

test('S1: a canvas on main is listed as a canvas', () => {
  onlyOnMain(P);
  const rows = P.rows();
  const main = rows.find((a) => a.slug === 'demo' && a.at === 'main');
  assert.ok(main, `demo on main is listed\n${JSON.stringify(rows)}`);
  assert.equal(main.canvas, true, 'S1 the landed row says canvas');
  assert.equal(P.rows().find((a) => a.slug === 'demo' && a.at === 'main')?.canvas, true, 'S1 and again from the landed cache');
});

test('S2: a canvas opened for editing is listed at chore-canvas-demo while its worktree is there, even unchanged from main; canvas_open says whether it is marked landed', () => {
  openClean(P);
  const draft = P.rows().find((a) => a.slug === 'demo' && a.at === BR);
  assert.ok(draft, 'S2 the canvas being edited is listed at chore-canvas-demo, even unchanged from main');
  assert.equal(draft.canvas, true, 'S2 the draft row says canvas');
  assert.equal(draft.canvas_open, true, 'S2 open for editing');
  assert.equal(Date.parse(draft.updated_at), Date.parse(P.g(['log', '-1', '--format=%cI', `refs/heads/${BR}`], P.old)), 'S2 updated_at is the branch\'s last commit time');
  // a later commit that leaves the folder alone still dates the row (task-1 F1): the cache is keyed by tree
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', 'elsewhere on the branch'], { cwd: P.wt, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: '2030-01-02T03:04:05Z', GIT_COMMITTER_DATE: '2030-01-02T03:04:05Z' } });
  assert.equal(P.rows().find((a) => a.slug === 'demo' && a.at === BR)?.updated_at, '2030-01-02T03:04:05.000Z', 'S2 updated_at follows a commit that leaves the folder alone');
  assert.ok(!('head' in P.rows().find((a) => a.slug === 'demo' && a.at === BR)), 'S2 the cache\'s commit stays out of the row');
  fs.mkdirSync(path.dirname(P.landedMark), { recursive: true });
  fs.writeFileSync(P.landedMark, `${JSON.stringify({ at: new Date().toISOString(), head: null })}\n`);
  try {
    const landed = P.rows().find((a) => a.slug === 'demo' && a.at === BR);
    assert.ok(landed, 'S2 still listed while marked landed, its worktree there');
    assert.equal(landed.canvas_open, false, 'S2 marked landed: not open');
  } finally { fs.rmSync(P.landedMark, { force: true }); }
});

test('S3: the open canvas\'s fp is the fingerprint of its branch\'s last commit\'s tree, the same from artifacts --json, /api/artifact-fp and artifact describe, and unchanged by an uncommitted write', async () => {
  openClean(P);
  const want = branchFp(P);
  const fps = async () => {
    const row = P.rows().find((a) => a.slug === 'demo' && a.at === BR);
    assert.ok(row, 'the open canvas is listed');
    const r = await fetch(`${base}/api/artifact-fp?slug=demo&at=${BR}`);
    assert.equal(r.status, 200, '/api/artifact-fp answers');
    const api = (await r.json()).fp;
    const described = JSON.parse(P.ok(['artifact', 'describe', 'demo', `--at=${BR}`, '--json'], {})).fp;
    return { row: row.fp, api, described };
  };
  assert.deepEqual(await fps(), { row: want, api: want, described: want }, 'S3 every reader has the branch tree\'s fingerprint');
  const head = P.g(['rev-parse', 'HEAD'], P.wt);
  write(P, 1);
  assert.notEqual(P.g(['status', '--porcelain'], P.wt), '', 'the write is uncommitted');
  assert.deepEqual(await fps(), { row: want, api: want, described: want }, 'S3 an uncommitted write of canvas.json changes no reader\'s fingerprint');
  assert.equal(P.g(['rev-parse', 'HEAD'], P.wt), head, 'nothing committed meanwhile');
});

test('S4: three writes of canvas.json, each followed by artifacts --json, add nothing to run/cache/artifact-oids.json', () => {
  openClean(P);
  const oids = path.join(P.old, 'docs/devteam/run/cache/artifact-oids.json');
  for (let n = 1; n <= 3; n++) {
    write(P, n);
    assert.ok(P.rows().some((a) => a.slug === 'demo' && a.at === BR), 'the open canvas is listed');
  }
  const after = (() => { try { return cliRead(fs.readFileSync, fs, oids, 'utf8'); } catch { return null; } })();
  const keys = after ? Object.keys(JSON.parse(after)).filter((k) => k.includes(`${BR}/${ART}/demo/`)) : [];
  assert.deepEqual(keys, [], 'S4 no entry for the canvas worktree\'s files');
});

test('S5: thread show of a canvas subject with a stale fp prints no "changed since this thread began"', () => {
  openClean(P);
  const subject = JSON.stringify({ kind: 'artifact', slug: 'demo', at: BR, fp: '0'.repeat(64), anchor: { node: 'n-card' } });
  const id = P.ok(['thread', 'new', 'This layer', '--subject', subject, '--owner'], {}).split('\n')[0].trim();
  const shown = P.ok(['thread', 'show', id], {});
  assert.match(shown, /This layer/, `the thread is shown\n${shown}`);
  assert.doesNotMatch(shown, /changed since this thread began/, 'S5 no changed-since line for a canvas');
});

// ---- POST /api/canvas/edit?slug= (canvas@1 §8): Edit's route form of canvas edit --owner ----
const WORDS = {
  busy: 'Someone is opening this canvas for editing. Try again in a moment.',
  none: "This canvas isn't on main any more.",
  waiting: 'This canvas is waiting to land. It can be edited again once it is on main.',
};
// a request as the page sends it (same-origin JSON {}), headers and body as a test changes them (a header
// given null is not sent); its status and its body, parsed when it is JSON
function ask(route, { method = 'POST', headers = {}, body = '{}' } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: d.port, method, path: route, headers: Object.fromEntries(Object.entries({ Origin: base, 'Content-Type': 'application/json', ...headers }).filter(([, v]) => v !== null)) }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch {} resolve({ status: res.statusCode, json, text }); });
    });
    r.on('error', reject);
    r.end(body ?? undefined);
  });
}
const edit = (slug = 'demo', o = {}) => ask(`/api/canvas/edit?slug=${slug}`, o);
const onBranch = (P) => P.g(['symbolic-ref', 'HEAD'], P.wt) === `refs/heads/${BR}`;

test('E1: a Full, same-origin POST /api/canvas/edit?slug=demo on a canvas only on main opens it: 200 { ok, at }, the worktree on chore-canvas-demo', async () => {
  onlyOnMain(P);
  const r = await edit();
  assert.equal(r.status, 200, `E1 200 (got ${r.status}) ${r.text}`);
  assert.deepEqual(r.json, { ok: true, at: BR }, 'E1 { ok, at }');
  assert.ok(fs.existsSync(P.wt) && onBranch(P), 'E1 .worktrees/chore-canvas-demo is there on its branch');
});

test('R7: after a 200, the next /api/data lists the canvas open, not a build kept from before (task-4 F1)', async () => {
  onlyOnMain(P);
  const draftRow = (j) => (j?.library?.artifacts ?? []).find((a) => a.slug === 'demo' && a.at === BR);
  const before = await ask('/api/data', { method: 'GET', body: null });
  assert.equal(before.status, 200, `R7 /api/data (got ${before.status})`);
  assert.ok(before.json?.library?.artifacts?.some((a) => a.slug === 'demo'), 'R7 control: the canvas is listed on main');
  assert.equal(draftRow(before.json), undefined, 'R7 control: not open before');
  const r = await edit();
  assert.equal(r.status, 200, `R7 the edit 200 (got ${r.status}) ${r.text}`);
  const after = await ask('/api/data', { method: 'GET', body: null });
  assert.ok(draftRow(after.json)?.canvas_open, 'R7 the next /api/data lists it open at chore-canvas-demo');
});

test('R6: a POST while the canvas is open for editing already (canvas edit refuses) is 200, the canvas being open', async () => {
  openClean(P);
  const r = await edit();
  assert.equal(r.status, 200, `R6 200 (got ${r.status}) ${r.text}`);
  assert.deepEqual(r.json, { ok: true, at: BR }, 'R6 { ok, at }');
});

for (const [name, why, headers] of [
  ['E2a', 'cross-origin', { Origin: 'http://127.0.0.1:1' }],
  ['E2b', 'relay mark', { 'x-devteam-relay': '1' }],
  // a well-formed View person, so the refusal is for the level, not a malformed header (task-2 F1)
  ['E2c', 'View', { 'x-devteam-level': 'view', 'x-devteam-person': 'vic;name=Vic' }],
  // the origin rule is 'exact' (final-1b M1): no Origin, a null one, or a cross-site fetch with the right
  // Origin is refused; so is a same-origin Sec-Fetch-Site without the Origin, which 'either' would let in
  ['E2d', 'no Origin', { Origin: null }],
  ['E2e', 'Origin null', { Origin: 'null' }],
  ['E2f', 'the right Origin but Sec-Fetch-Site cross-site', { 'Sec-Fetch-Site': 'cross-site' }],
  ['E2g', 'Sec-Fetch-Site same-origin but no Origin', { Origin: null, 'Sec-Fetch-Site': 'same-origin' }],
]) {
  test(`${name}: a POST with ${why} is 403 and opens nothing`, async () => {
    onlyOnMain(P);
    const r = await edit('demo', { headers });
    assert.equal(r.status, 403, `${name} ${why} (got ${r.status})`);
    assert.ok(!fs.existsSync(P.wt), `${name} ${why}: no worktree`);
  });
}

test('E4: a canvas marked landed, its worktree there, is 409 waiting, the worktree untouched', async () => {
  openClean(P);
  const head = P.g(['rev-parse', 'HEAD'], P.wt);
  fs.mkdirSync(path.dirname(P.landedMark), { recursive: true });
  fs.writeFileSync(P.landedMark, `${JSON.stringify({ at: new Date().toISOString(), head: null })}\n`);
  try {
    const r = await edit();
    assert.equal(r.status, 409, `E4 409 for a landed canvas (got ${r.status}) ${r.text}`);
    assert.deepEqual(r.json, { why: 'waiting', words: WORDS.waiting }, 'E4 waiting, in plain words');
    assert.ok(fs.existsSync(P.wt) && onBranch(P), 'E4 the worktree is still there on its branch');
    assert.equal(P.g(['rev-parse', 'HEAD'], P.wt), head, 'E4 its HEAD unchanged');
  } finally { fs.rmSync(P.landedMark, { force: true }); }
});

test('E3: canvas edit\'s refusal (the branch unmerged) is 409 waiting in plain words, naming no command, branch or sha', async () => {
  P.ok(['canvas', 'new', 'pend', '--title', 'Pending canvas', '--summary', 'Never merged']);
  P.g(['worktree', 'remove', '--force', path.join(P.old, '.worktrees', 'chore-canvas-pend')], P.old);
  const r = await edit('pend');
  assert.equal(r.status, 409, `E3 409 (got ${r.status}) ${r.text}`);
  assert.equal(r.json?.why, 'waiting', 'E3 waiting');
  assert.equal(r.json?.words, WORDS.waiting, 'E3 the plain words');
  assert.doesNotMatch(r.json.words, /canvas edit|chore-|\.worktrees|[0-9a-f]{7,}|--/, 'E3 no command, branch or sha');
  assert.ok(!fs.existsSync(path.join(P.old, '.worktrees', 'chore-canvas-pend')), 'E3 nothing opened');
});

test('R2: any method but POST on /api/canvas/edit is 404', async () => {
  for (const method of ['GET', 'PUT']) {
    const r = await edit('demo', { method, body: method === 'GET' ? null : '{}' });
    assert.equal(r.status, 404, `R2 ${method} 404 (got ${r.status})`);
  }
});

test('R3: a body over 1 KB is 413, one that is not a JSON object 400', async () => {
  onlyOnMain(P);
  const big = await edit('demo', { body: JSON.stringify({ pad: 'x'.repeat(2048) }) });
  assert.equal(big.status, 413, `R3 a 2 KB body 413 (got ${big.status})`);
  for (const body of ['[]', 'not json', '"x"']) {
    const r = await edit('demo', { body });
    assert.equal(r.status, 400, `R3 ${body} 400 (got ${r.status})`);
  }
  assert.ok(!fs.existsSync(P.wt), 'R3 nothing opened');
});

// a body with no length that passes 1 KB and never ends is answered 413 then, not when the client
// stops sending (task-2 F3)
test('R3b: a chunked body past 1 KB, left open, is 413 at once', async () => {
  onlyOnMain(P);
  const status = await new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: d.port, method: 'POST', path: '/api/canvas/edit?slug=demo', headers: { Origin: base, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' } }, (res) => { res.resume(); resolve(res.statusCode); r.destroy(); });
    const t = setTimeout(() => { r.destroy(); resolve('no answer in 5 s'); }, 5000);
    r.on('close', () => clearTimeout(t));
    r.on('error', (e) => (e.code === 'ECONNRESET' ? null : reject(e)));
    r.write(`{"pad":"${'x'.repeat(2048)}`);
  });
  assert.equal(status, 413, `R3b 413 before the body ends (got ${status})`);
  assert.ok(!fs.existsSync(P.wt), 'R3b nothing opened');
});

test('R4: a slug not of the canvas form is 404 before any child runs', async () => {
  // path-shaped ones too (final-1b M1): '%2e%2e' reaches the route as '..'
  for (const slug of ['Bad_slug', '', `a${'b'.repeat(64)}`, '..', 'a/b', '%2e%2e']) {
    const r = await edit(slug);
    assert.equal(r.status, 404, `R4 ${JSON.stringify(slug)} 404 (got ${r.status}) ${r.text}`);
    assert.ok(!(r.json && 'why' in r.json), `R4 ${JSON.stringify(slug)}: no why`);
  }
  const none = await ask('/api/canvas/edit');
  assert.equal(none.status, 404, 'R4 no slug 404');
});

test('R5: two POSTs at once for one slug: one runs (200), the other is 409 busy, one worktree', async () => {
  onlyOnMain(P);
  fs.writeFileSync(slow, '');
  try {
    const rs = await Promise.all([edit(), edit()]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409], `R5 statuses ${rs.map((r) => `${r.status} ${r.text}`).join(' | ')}`);
    assert.deepEqual(rs.find((r) => r.status === 409).json, { why: 'busy', words: WORDS.busy }, 'R5 busy, in plain words');
  } finally { fs.rmSync(slow, { force: true }); }
  const listed = P.g(['worktree', 'list', '--porcelain'], P.old).split('\n').filter((l) => l === `branch refs/heads/${BR}`);
  assert.equal(listed.length, 1, 'R5 one worktree on chore-canvas-demo');
});

test('R6: a slug with no canvas on main is 404 none, in plain words', async () => {
  const r = await edit('nothere');
  assert.equal(r.status, 404, `404 (got ${r.status}) ${r.text}`);
  assert.deepEqual(r.json, { why: 'none', words: WORDS.none }, 'none, in plain words');
});
