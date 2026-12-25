// What test/canvas-export-command.test.mjs (canvas export) and test/canvas-export-command.route.test.mjs (GET
// /api/canvas/export) share (kit-1496): the documents, how an export is compared, and a real project with a bare
// remote, its canvases and its canvas.mjs wrapped. The documents are the contract's fixtures (test/fixtures/canvas/)
// and two made here: one whose export takes the exporter seconds (a component of instances, in instances), one
// whose web export passes the cap outside any instance. Each kit command runs with a HOME of its own and the hub's
// port in the test file's block, away from 4320.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { testDir } from './kit.mjs';
import { ART, project } from './canvas-saving-fixture.mjs';
import { cliRead } from './cli-source.mjs';

export const FIX = path.join(testDir, 'fixtures', 'canvas');
export const C = await import(pathToFileURL(path.join(testDir, '..', 'docs', 'devteam', 'scripts', 'canvas.mjs')).href);
const fixture = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, f), 'utf8'));
export const EXPORT_DOC = fixture('doc-export.json');
export const HOSTILE = fixture('hostile.json');
export const IMAGES = fs.readdirSync(path.join(FIX, 'images'));
export const TARGETS = ['web', 'tokens', 'spec'];
export const exportOf = (target, doc, slug, tree = null) => (target === 'web' ? C.exportWeb(doc) : target === 'tokens' ? C.exportTokens(doc) : C.exportSpec(doc, { slug, tree }));
// what the command prints for an export: one file as it is, several each after its ==> line
export const printed = (r) => r.files.map((f) => (r.files.length === 1 ? f.text : `==> ${f.name} <==\n${f.text}`)).join('');
// a folder's files, by path: text, an image as base64
export const filesIn = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).sort().filter((f) => fs.statSync(path.join(dir, f)).isFile())
  .map((f) => [f, cliRead(fs.readFileSync, fs, path.join(dir, f)).toString(f.startsWith('images') ? 'base64' : 'utf8')]));
// an export as the folder --out writes: its files by name, the report's images under images/
export const asFolder = (r) => Object.fromEntries([...r.files.map((f) => [f.name, f.text]), ...r.report.images.map((f) => [`images/${f}`, cliRead(fs.readFileSync, fs, path.join(FIX, 'images', f)).toString('base64')])].sort(([a], [b]) => (a < b ? -1 : 1)));
export const textOf = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

// A component of 100 texts, a component of 100 of its instances, and 200 of those on the page: a document of
// 34 KB whose export takes the exporter seconds, its web export reaching the cap.
export function slowDoc() {
  const nodes = {};
  nodes.leaf = { type: 'component', parent: 'board', name: 'Leaf', layout: { mode: 'column' }, children: [] };
  for (let i = 0; i < 100; i++) { nodes[`t${i}`] = { type: 'text', parent: 'leaf', name: `Text ${i}`, text: `Some words ${i}` }; nodes.leaf.children.push(`t${i}`); }
  nodes.mid = { type: 'component', parent: 'board', name: 'Mid', layout: { mode: 'row' }, children: [] };
  for (let i = 0; i < 100; i++) { nodes[`m${i}`] = { type: 'instance', parent: 'mid', name: `Leaf ${i}`, component: 'leaf' }; nodes.mid.children.push(`m${i}`); }
  nodes.board = { type: 'frame', parent: 'p1', name: 'Board', layout: { mode: 'column' }, children: ['leaf', 'mid'] };
  for (let i = 0; i < 200; i++) { nodes[`i${i}`] = { type: 'instance', parent: 'board', name: `Mid ${i}`, component: 'mid' }; nodes.board.children.push(`i${i}`); }
  return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Page 1', children: ['board'] }], nodes };
}
// doc-export.json with its first page named for one of the wrapper's misbehaviours (below)
export const marked = (mark) => ({ ...EXPORT_DOC, pages: [{ ...EXPORT_DOC.pages[0], name: mark }, ...EXPORT_DOC.pages.slice(1)] });
// The project's canvas.mjs, which the command and the dashboard's export child load from the scripts folder:
// the kit's (moved to canvas-real.mjs, everything re-exported) but for a document whose first page names a
// misbehaviour, so the guards behind the exporter are reached: a file or image name it shouldn't give, a name
// twice, an export that takes 2 s or 120 s (sleeping, no CPU; the marks export-sleeps and -b to -e), a child
// that exits. The last two each add a line, the mark, their pid and how many environment variables they have, to
// the file `starts` names, so the children an export started are counted whenever they ran.
const wrapper = (starts) => `export * from './canvas-real.mjs';
import * as R from './canvas-real.mjs';
import fs from 'node:fs';
const started = (mark) => fs.appendFileSync(${JSON.stringify(starts)}, \`\${mark} \${process.pid} \${Object.keys(process.env).length}\\n\`);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const odd = (doc, r) => {
  const mark = doc?.pages?.[0]?.name;
  if (/^export-sleeps(-[b-e])?$/.test(mark)) { started(mark); pause(120000); }
  if (mark === 'export-sleeps-2s') pause(2000);
  if (mark === 'export-exits') { started(mark); process.exit(3); }
  if (!r.ok) return r;
  if (mark === 'export-bad-file') return { ...r, files: [{ name: '../escaped.html', text: 'x\\n' }, ...r.files] };
  if (mark === 'export-dot-file') return { ...r, files: [{ name: '.hidden.html', text: 'x\\n' }, ...r.files] };
  if (mark === 'export-bad-image') return { ...r, report: { ...r.report, images: ['../escaped.png', ...r.report.images] } };
  if (mark === 'export-image-twice') return { ...r, report: { ...r.report, images: [...r.report.images, r.report.images[0]] } };
  if (mark === 'export-twice') return { ...r, files: [...r.files, r.files[0]] };
  return r;
};
export function exportWeb(doc) { return odd(doc, R.exportWeb(doc)); }
export function exportTokens(doc) { return odd(doc, R.exportTokens(doc)); }
export function exportSpec(doc, o) { return odd(doc, R.exportSpec(doc, o)); }
`;
// 350 texts of 10,000 `&`, each written `&amp;`: a web export past the cap outside any instance
export function overDoc() {
  const d = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Amp', children: [] }], nodes: {} };
  for (let i = 0; i < 350; i++) { d.nodes[`t${i}`] = { type: 'text', parent: 'p1', name: `T${i}`, text: '&'.repeat(10000) }; d.pages[0].children.push(`t${i}`); }
  return d;
}

// A project with the wrapper as its canvas.mjs, and: demo, open for editing (doc-export.json in its worktree, its
// images beside it); shop, on main only, in two versions (hostile.json, then doc-export.json); slow and over, and
// one canvas for each of the wrapper's marks, on main only.
const MARKS = ['export-sleeps', 'export-exits', 'export-bad-file', 'export-dot-file', 'export-bad-image', 'export-image-twice', 'export-twice'];
export async function setup(name, env = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), `${name}-home-`));
  let P = null;
  const done = () => { P?.F.done(); fs.rmSync(home, { recursive: true, force: true }); };
  // a step that throws leaves no folder behind
  try { P = project(name, env); return { ...await filled(P, home), done }; } catch (e) { done(); throw e; }
}
async function filled(P, home) {
  const scripts = path.join(P.F.old, 'docs/devteam/scripts');
  fs.renameSync(path.join(scripts, 'canvas.mjs'), path.join(scripts, 'canvas-real.mjs'));
  const starts = path.join(home, 'export-starts.txt');
  fs.writeFileSync(path.join(scripts, 'canvas.mjs'), wrapper(starts));
  // the pids of the children that began an export of the canvas marked `mark`, in order
  const startsOf = (mark) => (fs.existsSync(starts) ? cliRead(fs.readFileSync, fs, starts, 'utf8') : '').split('\n').filter((l) => l.startsWith(`${mark} `)).map((l) => Number(l.split(' ')[1]));
  const H = { HOME: home };
  const cli = (args) => P.cli(args, H);
  const ok = async (args) => { const r = await cli(args); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r; };
  const err = (r) => r.text.replace(r.out, '');
  await ok(['canvas', 'new', 'demo', '--title', 'Demo', '--summary', 'A canvas']);
  fs.writeFileSync(path.join(P.dir('demo'), 'canvas.json'), textOf(EXPORT_DOC));
  fs.mkdirSync(path.join(P.dir('demo'), 'images'), { recursive: true });
  for (const f of IMAGES) fs.copyFileSync(path.join(FIX, 'images', f), path.join(P.dir('demo'), 'images', f));
  // doc: a document, or canvas.json's own text, or null for a folder without one
  const onMain = (slug, doc) => {
    const dir = path.join(P.F.old, ART, slug);
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'artifact.json'), `${JSON.stringify({ title: slug, summary: 'A canvas on main' }, null, 2)}\n`);
    if (doc !== null) fs.writeFileSync(path.join(dir, 'canvas.json'), typeof doc === 'string' ? doc : textOf(doc));
    for (const f of IMAGES) fs.copyFileSync(path.join(FIX, 'images', f), path.join(dir, 'images', f));
    P.g(['add', '-A', path.join(ART, slug)], P.F.old);
    P.g(['commit', '-qm', `canvas ${slug}`], P.F.old);
    P.g(['push', '-q', 'origin', 'main'], P.F.old);
    P.g(['fetch', '-q', 'origin'], P.F.old);
    return P.g(['rev-parse', `origin/main:${ART}/${slug}`], P.F.old);
  };
  const shopV1 = onMain('shop', HOSTILE);
  const shopV2 = onMain('shop', EXPORT_DOC);
  onMain('slow', slowDoc());
  onMain('over', overDoc());
  for (const mark of MARKS) onMain(mark, marked(mark));
  // linked: on main, its first image a link committed in git (mode 120000), its bytes the link's target
  const linkDir = path.join(P.F.old, ART, 'linked');
  fs.mkdirSync(path.join(linkDir, 'images'), { recursive: true });
  fs.writeFileSync(path.join(linkDir, 'artifact.json'), `${JSON.stringify({ title: 'linked', summary: 'A canvas on main' }, null, 2)}\n`);
  fs.writeFileSync(path.join(linkDir, 'canvas.json'), textOf(EXPORT_DOC));
  const firstImage = C.exportWeb(EXPORT_DOC).report.images[0];
  for (const f of IMAGES) if (f !== firstImage) fs.copyFileSync(path.join(FIX, 'images', f), path.join(linkDir, 'images', f));
  fs.symlinkSync('../artifact.json', path.join(linkDir, 'images', firstImage));
  P.g(['add', '-A', path.join(ART, 'linked')], P.F.old);
  P.g(['commit', '-qm', 'canvas linked'], P.F.old);
  P.g(['push', '-q', 'origin', 'main'], P.F.old);
  P.g(['fetch', '-q', 'origin'], P.F.old);
  const logDir = path.join(P.F.old, 'docs/devteam/run/log');
  const logNow = () => (fs.existsSync(logDir) ? filesIn(logDir) : {});
  return { P, H, cli, ok, err, shopV1, shopV2, onMain, logNow, starts, startsOf };
}
