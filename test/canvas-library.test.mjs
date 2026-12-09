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
import { execFileSync } from 'node:child_process';
import { fleetFixture, dashboardOnFreePort } from './lib/kit.mjs';
import { staticPage } from '../docs/devteam/scripts/canvas.mjs';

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
// and not marked landed
function onlyOnMain(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (fs.existsSync(P.wt)) P.g(['worktree', 'remove', '--force', P.wt], P.old);
}
function openClean(P) {
  fs.rmSync(P.landedMark, { force: true });
  if (!fs.existsSync(P.wt)) open(P);
  else P.g(['checkout', '-q', '--', `${ART}/demo`], P.wt);
}
// an uncommitted write of canvas.json, as a session's 500 ms write leaves it
function write(P, n) {
  const d = JSON.parse(fs.readFileSync(P.file, 'utf8'));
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
before(async () => {
  P = project('k665-lib');
  seed(P);
  landOnMain(P);
  d = await dashboardOnFreePort(P.old, P.env({}));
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
  const after = (() => { try { return fs.readFileSync(oids, 'utf8'); } catch { return null; } })();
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
