// kit-1496: `canvas export` (canvas-doc@1 §11, canvas@1 §8) on the command line, on a real project with a bare
// remote (test/lib/canvas-export-fixture.mjs). The route's test is test/canvas-export-command.route.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ART } from './lib/canvas-saving-fixture.mjs';
import { C, EXPORT_DOC, HOSTILE, TARGETS, exportOf, printed, filesIn, asFolder, slowDoc, marked, overDoc, setup } from './lib/canvas-export-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
      assert.equal(cliRead(fs.readFileSync, fs, plain, 'utf8'), 'a file\n', 'a file: left as it was');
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
