// kit-1496: a canvas's export (canvas-doc@1 §11) out of the kit, on a real project with a bare remote: `canvas
// export` on the command line, and GET /api/canvas/export on a real dashboard (canvas@1 §8), whose exporter runs
// in a child process with a time limit. The documents are the contract's fixtures (test/fixtures/canvas/) and
// two made here: one whose export takes the exporter seconds (a component of instances, in instances), one whose
// web export passes the cap outside any instance. Each kit command runs with a HOME of its own and the hub's port
// in this file's block, away from 4320. The clock is real: every wait is for a condition, with a deadline. One
// check reads a time, the route's 30 s limit, and gives it 29 to 50 s; one needs an export of seconds (slow) to
// outlast a single request for another document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { testDir } from './lib/kit.mjs';
import { request, shapeErrors } from './lib/canvas-fake.mjs';
import { ART, closeAll, draw, heard, join, person, project, sleep, until } from './lib/canvas-saving-fixture.mjs';

const FIX = path.join(testDir, 'fixtures', 'canvas');
const C = await import(pathToFileURL(path.join(testDir, '..', 'docs', 'devteam', 'scripts', 'canvas.mjs')).href);
const fixture = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
const EXPORT_DOC = fixture('doc-export.json');
const HOSTILE = fixture('hostile.json');
const IMAGES = fs.readdirSync(path.join(FIX, 'images'));
const TARGETS = ['web', 'tokens', 'spec'];
const exportOf = (target, doc, slug, tree = null) => (target === 'web' ? C.exportWeb(doc) : target === 'tokens' ? C.exportTokens(doc) : C.exportSpec(doc, { slug, tree }));
// what the command prints for an export: one file as it is, several each after its ==> line
const printed = (r) => r.files.map((f) => (r.files.length === 1 ? f.text : `==> ${f.name} <==\n${f.text}`)).join('');
// a folder's files, by path: text, an image as base64
const filesIn = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).map(String).sort().filter((f) => fs.statSync(path.join(dir, f)).isFile())
  .map((f) => [f, fs.readFileSync(path.join(dir, f)).toString(f.startsWith('images') ? 'base64' : 'utf8')]));
// an export as the folder --out writes: its files by name, the report's images under images/
const asFolder = (r) => Object.fromEntries([...r.files.map((f) => [f.name, f.text]), ...r.report.images.map((f) => [`images/${f}`, fs.readFileSync(path.join(FIX, 'images', f)).toString('base64')])].sort(([a], [b]) => (a < b ? -1 : 1)));
const textOf = (doc) => `${JSON.stringify(doc, null, 2)}\n`;

// A component of 100 texts, a component of 100 of its instances, and 200 of those on the page: a document of
// 34 KB whose export takes the exporter seconds, its web export reaching the cap.
function slowDoc() {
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
const marked = (mark) => ({ ...EXPORT_DOC, pages: [{ ...EXPORT_DOC.pages[0], name: mark }, ...EXPORT_DOC.pages.slice(1)] });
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
function overDoc() {
  const d = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Amp', children: [] }], nodes: {} };
  for (let i = 0; i < 350; i++) { d.nodes[`t${i}`] = { type: 'text', parent: 'p1', name: `T${i}`, text: '&'.repeat(10000) }; d.pages[0].children.push(`t${i}`); }
  return d;
}

// A project with the wrapper as its canvas.mjs, and: demo, open for editing (doc-export.json in its worktree, its
// images beside it); shop, on main only, in two versions (hostile.json, then doc-export.json); slow and over, and
// one canvas for each of the wrapper's marks, on main only.
const MARKS = ['export-sleeps', 'export-exits', 'export-bad-file', 'export-dot-file', 'export-bad-image', 'export-image-twice', 'export-twice'];
async function setup(name, env = {}) {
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
  const startsOf = (mark) => (fs.existsSync(starts) ? fs.readFileSync(starts, 'utf8') : '').split('\n').filter((l) => l.startsWith(`${mark} `)).map((l) => Number(l.split(' ')[1]));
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

test('canvas export: the command prints a canvas\'s export from its worktree, main or a version on main, writes it with --out into an empty folder with its images, and writes nothing else', { timeout: 280000 }, async () => {
  const S = await setup('canvas-export-cli');
  try {
    const { P, cli, ok, err } = S;
    // on main: a document that is no canvas and breaks a rule whose code is the export cap's too, text that is
    // not JSON, and a canvas whose folder had no canvas.json in its first version
    const INVALID = { canvas: 1 };
    assert.ok(C.exportWeb(INVALID).errors.some((e) => e.code === 'limit' && e.where !== 'export'), 'the invalid document breaks a limit, not the export\'s cap');
    S.onMain('invalid', INVALID);
    S.onMain('not-json', '{"canvas": 1,\n');
    // and one with 500 errors, more than a message lists
    const MANY = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'Page 1', children: [] }], nodes: {} };
    for (let i = 0; i < 500; i++) { MANY.nodes[`t${i}`] = { type: 'text', parent: 'p1', name: `T${i}`, text: 'x', bogus: 1 }; MANY.pages[0].children.push(`t${i}`); }
    const manyErrors = C.exportWeb(MANY).errors;
    assert.ok(manyErrors.length >= 500, `a document of ${manyErrors.length} errors`);
    S.onMain('many', MANY);
    const earlyV1 = S.onMain('early', null);
    S.onMain('early', EXPORT_DOC);
    const before = { log: S.logNow(), demo: filesIn(P.dir('demo')), wt: P.g(['status', '--porcelain'], P.wt('demo')), main: P.g(['status', '--porcelain'], P.F.old) };
    // no session: the worktree's file, each target printed, the report on stderr alone
    for (const target of TARGETS) {
      const r = await ok(['canvas', 'export', 'demo', `--${target}`]);
      assert.equal(r.out, printed(exportOf(target, EXPORT_DOC, 'demo')), `demo --${target}: the worktree's document, printed`);
    }
    const report = C.exportWeb(EXPORT_DOC).report;
    assert.ok(report.loose.length && report.images.length, 'doc-export.json has loose layers and images');
    const web = await ok(['canvas', 'export', 'demo', '--web']);
    for (const x of [...report.loose.map((l) => l.id), ...report.images]) assert.ok(err(web).includes(x), `the report on stderr names ${x}\n${err(web)}`);
    assert.match(err(web), /loose layer/, 'the report in words');
    // the first line on stderr: the document used
    const source = (r) => err(r).split('\n')[0];
    assert.equal(source(web), 'document: the worktree\'s file, .worktrees/chore-canvas-demo', 'the document used: the worktree\'s file');
    for (const [label, args, tree] of [['main\'s, nothing open', ['shop', '--web'], S.shopV2], ['--at main', ['shop', '--web', '--at', 'main'], S.shopV2], ['--at tree:', ['shop', '--web', '--at', `tree:${S.shopV1}`], S.shopV1]]) {
      assert.equal(source(await ok(['canvas', 'export', ...args])), `document: main's, tree ${tree}`, `the document used: ${label}`);
    }
    assert.doesNotMatch(web.out, /loose layer/, 'the report is not on stdout');
    // held by a session that doesn't answer (its lock, a live process's, and no dashboard): what it holds may be
    // ahead of the file, so nothing is exported, file there or not; main's, asked for, still is (shop's)
    const lock = path.join(P.F.old, 'docs/devteam/run/canvas/demo.lock');
    const file = path.join(P.dir('demo'), 'canvas.json');
    fs.mkdirSync(path.dirname(lock), { recursive: true });
    fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, id: 'f00d' }));
    for (const label of ['a held canvas', 'a held canvas with no file']) {
      if (label.endsWith('no file')) fs.renameSync(file, `${file}.aside`);
      const h = await cli(['canvas', 'export', 'demo', '--web']);
      assert.equal(h.status, 1, `${label}: refused\n${h.text}`);
      assert.match(h.text, /canvas demo: a dashboard \(process \d+\) has it open and didn't answer; nothing exported/, `${label}: says why`);
      assert.equal(h.out, '', `${label}: prints no export`);
    }
    fs.renameSync(`${file}.aside`, file);
    fs.renameSync(lock, path.join(path.dirname(lock), 'shop.lock'));
    assert.equal((await ok(['canvas', 'export', 'shop', '--web', '--at', 'main'])).out, printed(C.exportWeb(EXPORT_DOC)), 'a held canvas, --at main: main\'s');
    fs.rmSync(path.join(path.dirname(lock), 'shop.lock'));
    // no session, and edits a stopped dashboard kept: refused while the file hasn't them, the file's once it has
    const kept = path.join(path.dirname(lock), 'demo.held');
    for (const [label, text] of [['kept edits', JSON.stringify({ doc: marked('Kept') })], ['kept edits that can\'t be read', '{']]) {
      fs.writeFileSync(kept, text);
      const h = await cli(['canvas', 'export', 'demo', '--web']);
      assert.equal(h.status, 1, `${label}: refused\n${h.text}`);
      assert.match(h.text, /canvas demo: edits kept in run\/canvas\/demo\.held are not in \.worktrees\/chore-canvas-demo yet: start the dashboard, which writes them, then export again; nothing exported/, `${label}: says why`);
      assert.equal(h.out, '', `${label}: prints no export`);
    }
    fs.writeFileSync(kept, JSON.stringify({ doc: EXPORT_DOC }));
    assert.equal((await ok(['canvas', 'export', 'demo', '--web'])).out, printed(C.exportWeb(EXPORT_DOC)), 'kept edits the file has: exported');
    fs.rmSync(kept);
    // instances cut at the cap: named on stderr
    const slowCut = C.exportWeb(slowDoc()).report.cut.map((x) => x.id);
    assert.ok(slowCut.length, 'slow\'s web export cuts instances');
    assert.ok(err(await ok(['canvas', 'export', 'slow', '--web'])).includes(`${slowCut.length} instance${slowCut.length === 1 ? '' : 's'} cut, written as empty boxes, past the export's ${C.EXPORT_MAX_CHARS} characters: ${slowCut.join(', ')}\n`), 'the cut instances, named on stderr');
    // main's: the canvas show finds (no worktree), --at main, and a version of the folder on main by its tree
    const shopSpec = (doc, tree) => printed(C.exportSpec(doc, { slug: 'shop', tree }));
    assert.equal((await ok(['canvas', 'export', 'shop', '--spec'])).out, shopSpec(EXPORT_DOC, S.shopV2), 'shop: main\'s, cited at main\'s tree');
    assert.equal((await ok(['canvas', 'export', 'shop', '--spec', '--at', 'main'])).out, shopSpec(EXPORT_DOC, S.shopV2), '--at main');
    assert.equal((await ok(['canvas', 'export', 'shop', '--spec', '--at', `tree:${S.shopV1}`])).out, shopSpec(HOSTILE, S.shopV1), '--at tree: the first version');
    assert.equal((await ok(['canvas', 'export', 'shop', '--web', '--at', `tree:${S.shopV1}`])).out, printed(C.exportWeb(HOSTILE)), '--at tree: its web export');
    // refusals, each with its exit
    const slowTree = P.g(['rev-parse', `origin/main:${ART}/slow`], P.F.old);
    for (const [label, args, status, words] of [
      ['no target', ['canvas', 'export', 'demo'], 1, /one of --web, --tokens or --spec/],
      ['two targets', ['canvas', 'export', 'demo', '--web', '--spec'], 1, /one of --web, --tokens or --spec/],
      ['another --at', ['canvas', 'export', 'shop', '--web', '--at', 'HEAD'], 1, /--at is main or tree:/],
      ['a short tree', ['canvas', 'export', 'shop', '--web', '--at', 'tree:abc'], 1, /--at is main or tree:/],
      ['a canvas neither in a worktree nor on main', ['canvas', 'export', 'nope', '--web'], 3, /no canvas nope/],
      ['--at main for one only in its worktree', ['canvas', 'export', 'demo', '--web', '--at', 'main'], 3, /not on main/],
      ['a tree not in the repository', ['canvas', 'export', 'shop', '--web', '--at', `tree:${'0'.repeat(40)}`], 3, /not a version of its folder on main/],
      ['another canvas\'s tree', ['canvas', 'export', 'shop', '--web', '--at', `tree:${slowTree}`], 3, /not a version of its folder on main/],
      ['a version from before its canvas.json', ['canvas', 'export', 'early', '--web', '--at', `tree:${earlyV1}`], 3, /canvas early: tree [0-9a-f]{40} has no canvas\.json/],
      ['a canvas.json that is not JSON', ['canvas', 'export', 'not-json', '--web'], 1, /canvas not-json: canvas\.json is not JSON; nothing exported/],
      ['a document that is no canvas', ['canvas', 'export', 'invalid', '--web'], 1, /canvas invalid: canvas\.json isn't a valid canvas; nothing exported/],
      ['an export past the cap', ['canvas', 'export', 'over', '--web'], 1, /passes 16000000 characters/],
    ]) {
      const r = await cli(args);
      assert.equal(r.status, status, `${label}: exit ${status}\n${r.text}`);
      assert.match(r.text, words, `${label}: says why`);
      assert.equal(r.out, '', `${label}: prints no export`);
    }
    const overSpec = printed(C.exportSpec(overDoc(), { slug: 'over', tree: P.g(['rev-parse', `origin/main:${ART}/over`], P.F.old) }));
    assert.ok(overSpec.length > 1000000, `a spec of ${overSpec.length} characters, more than a pipe holds`);
    assert.ok((await ok(['canvas', 'export', 'over', '--spec'])).out === overSpec, 'the same canvas\'s spec goes out, whole');
    // a long list of errors: the reason first, then 20 and the count of the rest, so none is lost on a pipe
    const m = await cli(['canvas', 'export', 'many', '--web']);
    assert.equal(m.status, 1, `500 errors: exit 1\n${m.text.slice(0, 2000)}`);
    const said = err(m).trimEnd().split('\n');
    assert.match(said[0], /canvas many: canvas\.json isn't a valid canvas; nothing exported/, '500 errors: the reason first');
    assert.deepEqual(said.slice(1), [...manyErrors.slice(0, 20).map((e) => `  ${e.rule} at ${e.where}: ${e.message}`), `  (+${manyErrors.length - 20} more)`], '500 errors: 20 of them and a count');
    // --out: an absent folder made, the exporter's names and the report's images, nothing else
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-export-out-'));
    try {
      for (const target of TARGETS) {
        const out = path.join(scratch, `new-${target}`, 'deeper');
        const r = await ok(['canvas', 'export', 'demo', `--${target}`, '--out', out]);
        assert.deepEqual(filesIn(out), asFolder(exportOf(target, EXPORT_DOC, 'demo')), `--out ${target}: its files and images, nothing else`);
        assert.match(r.out, /written to/, `--out ${target}: says where`);
      }
      const empty = path.join(scratch, 'empty');
      fs.mkdirSync(empty);
      await ok(['canvas', 'export', 'shop', '--web', '--at', `tree:${S.shopV1}`, '--out', empty]);
      assert.deepEqual(filesIn(empty), asFolder(C.exportWeb(HOSTILE)), '--out into an empty folder, from a version\'s tree, its images from that tree');
      const full = path.join(scratch, 'full');
      fs.mkdirSync(full);
      fs.writeFileSync(path.join(full, 'keep.txt'), 'mine\n');
      const plain = path.join(scratch, 'plain.txt');
      fs.writeFileSync(plain, 'a file\n');
      for (const [label, at] of [['a folder with a file in it', full], ['a file', plain]]) {
        const r = await cli(['canvas', 'export', 'demo', '--web', '--out', at]);
        assert.equal(r.status, 1, `${label}: refused\n${r.text}`);
        assert.match(r.text, /not an empty folder; nothing written/, `${label}: says why`);
      }
      assert.deepEqual(filesIn(full), { 'keep.txt': 'mine\n' }, 'a folder with a file in it: nothing written there');
      assert.equal(fs.readFileSync(plain, 'utf8'), 'a file\n', 'a file: left as it was');
      // an image the report names that the folder doesn't hold: refused before anything is written
      const lost = path.join(scratch, 'lost');
      fs.renameSync(path.join(P.dir('demo'), 'images', report.images[0]), path.join(scratch, 'aside'));
      const r = await cli(['canvas', 'export', 'demo', '--web', '--out', lost]);
      fs.renameSync(path.join(scratch, 'aside'), path.join(P.dir('demo'), 'images', report.images[0]));
      assert.equal(r.status, 1, `a missing image: refused\n${r.text}`);
      assert.match(r.text, /is not in the canvas's folder; nothing written/);
      assert.ok(!fs.existsSync(lost), 'a missing image: no folder made');
      // an image in the folder that is a link (to a file outside it): never read through, refused the same way
      const shown = path.join(P.dir('demo'), 'images', report.images[0]);
      const outside = path.join(scratch, 'outside.png');
      fs.writeFileSync(outside, 'not the canvas\'s\n');
      fs.renameSync(shown, path.join(scratch, 'aside'));
      fs.symlinkSync(outside, shown);
      const linked = path.join(scratch, 'linked');
      const l = await cli(['canvas', 'export', 'demo', '--web', '--out', linked]);
      fs.rmSync(shown);
      fs.renameSync(path.join(scratch, 'aside'), shown);
      assert.equal(l.status, 1, `an image that is a link: refused\n${l.text}`);
      assert.match(l.text, /is not in the canvas's folder; nothing written/, 'an image that is a link: says why');
      assert.ok(!fs.existsSync(linked), 'an image that is a link: no folder made');
      // the folder's images/ itself a link (to a folder holding the same images): never read through
      const imagesDir = path.join(P.dir('demo'), 'images');
      fs.renameSync(imagesDir, path.join(scratch, 'images-aside'));
      fs.symlinkSync(path.join(scratch, 'images-aside'), imagesDir);
      const viaLink = path.join(scratch, 'via-link');
      const v = await cli(['canvas', 'export', 'demo', '--web', '--out', viaLink]);
      fs.rmSync(imagesDir);
      fs.renameSync(path.join(scratch, 'images-aside'), imagesDir);
      assert.equal(v.status, 1, `images/ a link: refused\n${v.text}`);
      assert.match(v.text, /is not in the canvas's folder; nothing written/, 'images/ a link: says why');
      assert.ok(!fs.existsSync(viaLink), 'images/ a link: no folder made');
      // an image that is not a regular file (a FIFO, which opens and reads as empty): refused the same way
      fs.renameSync(shown, path.join(scratch, 'aside'));
      assert.equal(spawnSync('mkfifo', [shown]).status, 0, 'mkfifo');
      const fifo = path.join(scratch, 'fifo');
      const q = await cli(['canvas', 'export', 'demo', '--web', '--out', fifo]);
      fs.rmSync(shown);
      fs.renameSync(path.join(scratch, 'aside'), shown);
      assert.equal(q.status, 1, `an image that is a FIFO: refused\n${q.text}`);
      assert.match(q.text, /is not in the canvas's folder; nothing written/, 'an image that is a FIFO: says why');
      assert.ok(!fs.existsSync(fifo), 'an image that is a FIFO: no folder made');
      // an image on main that is a link committed in git: not an image, refused the same way
      const fromLink = path.join(scratch, 'from-link');
      const g = await cli(['canvas', 'export', 'linked', '--web', '--at', 'main', '--out', fromLink]);
      assert.equal(g.status, 1, `an image committed as a link: refused\n${g.text}`);
      assert.match(g.text, /images\/[0-9a-f]{16}\.\w+ is not in the canvas's folder; nothing written/, 'an image committed as a link: says why');
      assert.ok(!fs.existsSync(fromLink), 'an image committed as a link: no folder made');
      // a link to an empty folder: not written through
      const elsewhere = path.join(scratch, 'elsewhere');
      fs.mkdirSync(elsewhere);
      fs.symlinkSync(elsewhere, path.join(scratch, 'link'));
      for (const [label, at] of [['a link to an empty folder', 'link'], ['a link to an empty folder, with a slash', 'link/'], ['a link to an empty folder, with a slash and a dot', 'link/.']]) {
        const k = await cli(['canvas', 'export', 'demo', '--web', '--out', `${scratch}/${at}`]);
        assert.equal(k.status, 1, `${label}: refused\n${k.text}`);
        assert.match(k.text, /not an empty folder; nothing written/, `${label}: says why`);
        assert.deepEqual(fs.readdirSync(elsewhere), [], `${label}: nothing written where it points`);
      }
      // a folder that can't be made, and one that can't be written: each said as it is
      fs.symlinkSync(path.join(scratch, 'nowhere'), path.join(scratch, 'dangling'));
      const un = await cli(['canvas', 'export', 'demo', '--web', '--out', path.join(scratch, 'dangling', 'sub')]);
      assert.equal(un.status, 1, `a folder that can't be made: refused\n${un.text}`);
      assert.match(un.text, /canvas export: \S+ can't be made \(E[A-Z]+\); nothing written/, 'a folder that can\'t be made: says why');
      if (process.getuid() !== 0) { // root writes into any folder
        const shut = path.join(scratch, 'shut');
        fs.mkdirSync(shut, { mode: 0o555 });
        const sh = await cli(['canvas', 'export', 'demo', '--web', '--out', shut]);
        assert.equal(sh.status, 1, `a folder that can't be written: refused\n${sh.text}`);
        assert.match(sh.text, /canvas export: \S+ can't be written \(EACCES\); nothing written/, 'a folder that can\'t be written: says why');
        fs.chmodSync(shut, 0o000);
        const un2 = await cli(['canvas', 'export', 'demo', '--web', '--out', shut]);
        fs.chmodSync(shut, 0o755);
        assert.equal(un2.status, 1, `a folder that can't be read: refused\n${un2.text}`);
        assert.match(un2.text, /canvas export: \S+: EACCES; nothing written/, 'a folder that can\'t be read: says why');
      }
      // the names the exporter gives, checked before anything is written: a path out, a hidden file, an image's path
      for (const [mark, words] of [
        ['export-bad-file', /the exporter named a file "\.\.\/escaped\.html", not one it writes; nothing written/],
        ['export-dot-file', /the exporter named a file "\.hidden\.html", not one it writes; nothing written/],
        ['export-bad-image', /the report names an image "\.\.\/escaped\.png"; nothing written/],
      ]) {
        const at = path.join(scratch, mark);
        const r = await cli(['canvas', 'export', mark, '--web', '--out', at]);
        assert.equal(r.status, 1, `${mark}: refused\n${r.text}`);
        assert.match(r.text, words, `${mark}: says why`);
        assert.ok(!fs.existsSync(at), `${mark}: no folder made`);
        assert.ok(!fs.existsSync(path.join(scratch, 'escaped.html')) && !fs.existsSync(path.join(scratch, 'escaped.png')), `${mark}: nothing written outside it`);
      }
      // a file the exporter names twice: never written over, the export stops and says so
      const twice = path.join(scratch, 'twice');
      const t = await cli(['canvas', 'export', 'export-twice', '--web', '--out', twice]);
      assert.equal(t.status, 1, `a name twice: refused\n${t.text}`);
      assert.match(t.text, /changed while it was written \(EEXIST\); what is there is partial/, 'a name twice: never written over');
      const again = await cli(['canvas', 'export', 'export-image-twice', '--web', '--out', path.join(scratch, 'image-twice')]);
      assert.equal(again.status, 1, `an image twice: refused\n${again.text}`);
      assert.match(again.text, /changed while it was written \(EEXIST\); what is there is partial/, 'an image twice: never written over');
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    // no log line, and nothing changed in the canvas's folder, its worktree or the main checkout
    assert.deepEqual(S.logNow(), before.log, 'exporting writes no log line');
    assert.deepEqual(filesIn(P.dir('demo')), before.demo, 'the canvas\'s folder as it was');
    assert.equal(P.g(['status', '--porcelain'], P.wt('demo')), before.wt, 'its worktree as it was');
    assert.equal(P.g(['status', '--porcelain'], P.F.old), before.main, 'the main checkout as it was');
  } finally {
    S.done();
  }
});

// the export children of this project's dashboard, by their command line (the canvas.mjs each loads is this
// project's): their pids
const exportChildren = (P) => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).filter((d) => {
  try { const a = fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').split('\0'); return a.includes('--input-type=module') && a.includes(path.join(P.F.old, 'docs/devteam/scripts/canvas.mjs')); } catch { return false; }
});
const alive = (pid) => fs.existsSync(`/proc/${pid}`);

test('canvas export: GET /api/canvas/export answers the open canvas\'s export and main\'s, in §8\'s order, the same files as the command, from a child the dashboard answers around and stops past its limit', { timeout: 280000 }, async () => {
  const S = await setup('canvas-export-route', { DEVTEAM_CANVAS_COMMIT_MS: '1500' });
  let D = null;
  try {
    const { P, ok } = S;
    // on main: a document that is no canvas, and one whose export takes 2 s; and one open for editing whose
    // worktree is on another branch, with no session
    S.onMain('invalid', { canvas: 1 });
    S.onMain('pair', marked('export-sleeps-2s'));
    for (const x of ['b', 'c', 'd', 'e']) S.onMain(`export-sleeps-${x}`, marked(`export-sleeps-${x}`));
    await ok(['canvas', 'new', 'strayed', '--title', 'Strayed', '--summary', 'A canvas']);
    P.g(['switch', '-q', '-c', 'elsewhere'], P.wt('strayed'));
    D = await P.start(S.H);
    const get = (q, headers = {}) => request(`${D.url}/api/canvas/export?${q}`, { headers });
    // exports that would take 120 s, under the route's own limit: two asks of one, which share a child, and three
    // more fill the 4 children a dashboard runs at once. A fifth waits its turn; each is answered past 30 s
    const t0 = performance.now();
    // (a failure: kept, so a check that fails first is the one reported, not these asks' close)
    const sleeper = (slug) => { const from = performance.now(); return get(`slug=${slug}&target=web&at=main`).then((r) => ({ r, ms: performance.now() - from }), (e) => ({ r: { status: e.message }, ms: performance.now() - from })); };
    const FOUR = ['export-sleeps', 'export-sleeps-b', 'export-sleeps-c', 'export-sleeps-d'];
    const sleepers = ['export-sleeps', ...FOUR].map(sleeper);
    await until(() => FOUR.every((m) => S.startsOf(m).length > 0), 'four sleeping exports\' children', 60000);
    sleepers.push(sleeper('export-sleeps-e'));
    await sleep(2000);
    assert.ok(S.startsOf('export-sleeps-e').length === 0 || performance.now() - t0 > 29000, 'a fifth export waits its turn while four run');
    // the open canvas: a page on it, saving paused (another file staged in its worktree), an edit drawn, so the
    // session's document is ahead of its file: the export is the session's, at its rev
    const ana = await join(D.url, 'demo', person('p-ana', 'Ana'));
    fs.writeFileSync(path.join(P.wt('demo'), 'other.txt'), 'x\n');
    P.g(['add', 'other.txt'], P.wt('demo'));
    await draw(ana, EXPORT_DOC.pages[0].id, 'Drawn in the session');
    assert.equal((await heard(ana, 'paused')).why, 'index-dirty');
    const session = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
    assert.equal(session.pages[0].name, 'Drawn in the session');
    assert.ok(!P.text('demo').includes('Drawn in the session'), 'the file is behind the session');
    // a quick export asked while the four still run (15 s in, so it has that long after they are stopped): it
    // waits for a place, then is answered
    await sleep(Math.max(0, t0 + 15000 - performance.now()));
    const turn = await get('slug=shop&target=web&at=main');
    assert.equal(turn.status, 200, 'an export that waited its turn');
    assert.ok(performance.now() - t0 > 29000, 'it waited for one of the four to end');
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-export-route-'));
    const logBefore = S.logNow();
    let last = session;
    try {
      for (const target of TARGETS) {
        const r = await get(`slug=demo&target=${target}`);
        assert.equal(r.status, 200, `demo ${target}`);
        // the command's files for the same document: the same
        const out = path.join(scratch, `demo-${target}`);
        assert.equal(S.err(await ok(['canvas', 'export', 'demo', `--${target}`, '--out', out])).split('\n')[0], 'document: the open session\'s', `demo ${target}: the document used`);
        assert.deepEqual(Object.fromEntries(r.json.files.map((f) => [f.name, f.text])), Object.fromEntries(Object.entries(filesIn(out)).filter(([f]) => !f.startsWith('images/'))), `demo ${target}: the route's files are the command's`);
        assert.deepEqual(shapeErrors('export-response', r.json), [], `demo ${target}: an export-response`);
        const want = exportOf(target, session, 'demo');
        assert.deepEqual(r.json, { target, rev: session.rev, tree: null, files: want.files, report: want.report }, `demo ${target}: the session's document, tree null`);
        // main's, its tree the folder's on main
        const m = await get(`slug=shop&target=${target}&at=main`);
        const mout = path.join(scratch, `shop-${target}`);
        await ok(['canvas', 'export', 'shop', `--${target}`, '--at', 'main', '--out', mout]);
        assert.deepEqual(Object.fromEntries(m.json.files.map((f) => [f.name, f.text])), Object.fromEntries(Object.entries(filesIn(mout)).filter(([f]) => !f.startsWith('images/'))), `shop ${target}: the route's files are the command's`);
        const mainWant = exportOf(target, EXPORT_DOC, 'shop', S.shopV2);
        assert.deepEqual(m.json, { target, rev: EXPORT_DOC.rev, tree: S.shopV2, files: mainWant.files, report: mainWant.report }, `shop ${target} at main: main's document, tree set`);
      }
      // the document as it was asked for: an edit drawn while its export runs (2 s) is in neither its files nor rev
      await draw(ana, EXPORT_DOC.pages[0].id, 'export-sleeps-2s');
      const asked = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
      const now = exportChildren(P);
      const pending = get('slug=demo&target=spec');
      await until(() => exportChildren(P).some((pid) => !now.includes(pid)), 'the export\'s child', 60000);
      await draw(ana, EXPORT_DOC.pages[0].id, 'Drawn while it ran');
      last = JSON.parse((await ok(['canvas', 'show', 'demo', '--json'])).out).doc;
      assert.equal(last.rev, asked.rev + 1, 'an edit made while the export ran');
      const p = await pending;
      const spec = C.exportSpec(asked, { slug: 'demo', tree: null });
      assert.deepEqual([p.status, p.json?.rev, p.json?.files], [200, asked.rev, spec.files], 'the export is of the document as asked, at its rev');
      // neither the route's nor the command's export of the session's document wrote a log line
      assert.deepEqual(S.logNow(), logBefore, 'exporting the open canvas writes no log line');
    } finally { fs.rmSync(scratch, { recursive: true, force: true }); }
    P.g(['reset', '-q', '--', 'other.txt'], P.wt('demo'));
    fs.rmSync(path.join(P.wt('demo'), 'other.txt'));
    await heard(ana, 'resumed');
    await until(() => P.body(P.tip('demo')).startsWith(`canvas demo: rev ${last.rev}`), 'the session\'s edits committed');
    // §8's order: the guards, the target, the canvas, the cap; a View person reads it
    await P.settled('demo');
    const settled = { log: S.logNow(), demo: filesIn(P.dir('demo')) };
    assert.equal((await get('slug=demo&target=web', person('p-vi', 'Vi', 'view'))).status, 200, 'a View person reads exports');
    for (const [status, label, q, headers, body] of [
      [403, 'a foreign host, before a bad target', 'slug=nope&target=swiftui', { Host: `evil.example:${D.port}` }],
      [403, 'the relay mark, before a bad target', 'slug=nope&target=swiftui', { 'x-devteam-relay': '1' }],
      [400, 'no target', 'slug=demo', {}, { why: 'target' }],
      [400, 'swiftui', 'slug=demo&target=swiftui', {}, { why: 'target' }],
      [400, 'another word', 'slug=demo&target=Web', {}, { why: 'target' }],
      [400, 'the target before an unknown slug', 'slug=nope&target=html', {}, { why: 'target' }],
      [404, 'a slug neither open nor on main', 'slug=nope&target=web'],
      [404, 'a slug neither open nor on main, at main', 'slug=nope&target=web&at=main'],
      [404, 'a slug only on main, without at', 'slug=shop&target=web'],
      [404, 'another at', 'slug=demo&target=web&at=HEAD'],
      [413, 'an export past the cap', 'slug=over&target=web&at=main', {}, { why: 'limit' }],
      [200, 'that canvas\'s spec', 'slug=over&target=spec&at=main'],
      [503, 'a canvas whose worktree is on another branch, with no session', 'slug=strayed&target=web'],
      [500, 'a document on main that is no canvas', 'slug=invalid&target=web&at=main'],
      [500, 'a child that fails', 'slug=export-exits&target=web&at=main'],
    ]) {
      const r = await get(q, headers);
      assert.equal(r.status, status, label);
      if (body) assert.deepEqual([r.json, shapeErrors('error-response', r.json)], [body, []], `${label}: its body`);
      else if (status !== 200) assert.equal(r.json, undefined, `${label}: no body`);
    }
    // a run that ended is not kept: the failing export asked again starts a child of its own, and fails again
    assert.equal((await get('slug=export-exits&target=web&at=main')).status, 500, 'a child that fails, asked again');
    assert.equal(S.startsOf('export-exits').length, 2, 'an ended run is not kept: asked again, a new child');
    await until(() => D.dash.out().split('\n').filter((l) => l.includes('canvas export export-exits (web): its child failed (3)')).length === 2, 'why each child failed, in the dashboard\'s log', 10000);
    // two targets of one document asked together: a child each, and each its own files
    const pair = await Promise.all(['web', 'tokens'].map((t) => get(`slug=pair&target=${t}&at=main`)));
    assert.deepEqual(pair.map((r) => [r.status, r.json?.target, r.json?.files]), ['web', 'tokens'].map((t) => [200, t, exportOf(t, marked('export-sleeps-2s'), 'pair').files]), 'two targets asked together: each its own files');
    const post = await request(`${D.url}/api/canvas/export?slug=demo&target=web`, { method: 'POST', headers: { Origin: D.url, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(post.status, 404, 'a POST past the owner-action guards: 404');
    // a large export runs in a child: the dashboard answers another request while it runs
    let answered = null;
    const slow = get('slug=slow&target=tokens&at=main').then((r) => { answered = r; return r; });
    await until(() => exportChildren(P).length > 0, 'the export\'s child process', 60000);
    const child = exportChildren(P)[0];
    const doc = await request(`${D.url}/api/canvas/doc?slug=shop&at=main`);
    assert.equal(doc.status, 200, 'another request, answered');
    assert.equal(answered, null, 'while the export had not answered');
    assert.ok(alive(child), 'and its child still ran');
    const big = await slow;
    assert.equal(big.status, 200, 'the large export');
    assert.ok(big.json.report.cut.length > 0, 'its web export reached the cap');
    assert.deepEqual(S.logNow(), settled.log, 'exporting writes no log line');
    assert.deepEqual(filesIn(P.dir('demo')), settled.demo, 'nor anything in the canvas\'s folder');
    // past its limit, 30 s from the ask, each sleeping export's child is stopped, 90 s before it would have ended:
    // 503 to every ask, the one that waited first too
    for (const { r, ms } of await Promise.all(sleepers)) {
      assert.equal(r.status, 503, 'the child past its limit: 503');
      assert.equal(r.json, undefined, 'with no body');
      assert.ok(ms > 29000 && ms < 50000, `at its limit, 30 s (${Math.round(ms)} ms)`);
    }
    // whenever each ran, the two asks began one child between them, and it is stopped
    const pids = S.startsOf('export-sleeps');
    for (const m of [...FOUR, 'export-sleeps-e']) assert.ok(S.startsOf(m).every((pid) => !alive(pid)), `${m}: its child is stopped`);
    assert.equal(pids.length, 1, 'two asks of one export, one child');
    assert.match(fs.readFileSync(S.starts, 'utf8'), /^export-sleeps \d+ 0$/m, 'the child has no environment');
    assert.ok(!alive(pids[0]), 'the child past its limit is stopped');
  } finally {
    await closeAll();
    await D?.dash.stop();
    S.done();
  }
});
