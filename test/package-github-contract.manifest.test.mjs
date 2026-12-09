// kit-install@2 (kit-1050): the GitHub source's contract. githubAsset (the release asset fetcher),
// packManifest (the pack's own package.json), the fake GitHub in test/lib/fake-registry.mjs and its
// signed bundles, and the shape of a real actions/attest-build-provenance bundle
// (test/fixtures/github-attestation/). The contract is the comment above packagePinPair in
// docs/devteam/scripts/devteam.mjs. Checks are numbered as in the ticket's spec.
// This part: packManifest (M1 to M5), then M6 on every pack M1 to M5 read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { NAME } from './lib/fake-registry.mjs';
import { setup } from './lib/kit-1204-package-github-contract.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { VERSIONS, sha256, GH_INST, probe, mtmp, packFile, header, rec, paxOf, entry, file, paxEntry, END, tgz, PKG, MA, MB, PJ, SHEBANG, fourOf, treeOf, BUILT, read, FIX } = await setup();

test('M1 packManifest reads the pack\'s own package.json: name, version, layout, every dependency kind, its files and its bins', () => {
  const fx = VERSIONS.map((v) => [v, cliRead(fs.readFileSync, fs, FIX(v))]);
  const res = read('fixture', fx);
  fx.forEach(([v], i) => {
    const r = res[i];
    assert.equal(r.ok, true, `M1 the fixture ${v} is read (${JSON.stringify(r).slice(0, 200)})`);
    const j = JSON.parse(execFileSync('tar', ['-xOzf', FIX(v), PJ]));
    assert.deepEqual(r.manifest, { name: NAME, version: v, layout: j.devteam?.layout ?? null, dependencies: {} }, `M1 the fixture ${v}'s manifest`);
    const d = path.join(mtmp, `tar-${v}`);
    fs.mkdirSync(d);
    execFileSync('tar', ['-xzf', FIX(v), '-C', d]);
    const listed = execFileSync('tar', ['-tzf', FIX(v)], { encoding: 'utf8' }).split('\n').filter((n) => n.startsWith('package/') && !n.endsWith('/')).map((n) => n.slice(8)).sort();
    assert.deepEqual(r.files.map((f) => f.path), listed, `M1 the fixture ${v}'s files are tar's list`);
    assert.deepEqual(r.files, treeOf(path.join(d, 'package')), 'M1 files are tar\'s list with sizes and sha256');
    assert.deepEqual(r.bins, j.devteam?.layout === 2 ? { devteam: 'docs/devteam/scripts/cli.mjs' } : {}, j.devteam?.layout === 2 ? 'M1 the layout-2 fixture is read' : `M1 the fixture ${v} has no bins`);
  });
  assert.ok(res.some((r) => r.manifest?.layout === 2), 'M1 the layout-2 fixture is read');
  const all = { dependencies: { a: '1' }, devDependencies: { b: '2' }, optionalDependencies: { c: '3' }, peerDependencies: { d: '4' }, bundleDependencies: ['a'], bundledDependencies: ['a'] };
  const [kinds, none, paxed, pathBin, objBin] = read('M1', [
    ['kinds', tgz(file(PJ, PKG({ ...all, scripts: { x: 'y' }, other: 1 })))],
    ['no layout', tgz(file(PJ, PKG({ devteam: undefined })))],
    ['pax-named', tgz(file(PJ, MA), paxEntry({ path: `package/${'d'.repeat(120)}/f.js` }), file('package/short.js', 'long'))],
    ['path bin', tgz(file(PJ, PKG({ bin: './cli.mjs' })), file('package/cli.mjs', SHEBANG))],
    ['object bin', tgz(file(PJ, PKG({ bin: { dt: 'cli.mjs', other: './lib/o.js' } })), file('package/cli.mjs', SHEBANG), file('package/lib/o.js', SHEBANG))],
  ]);
  assert.deepEqual(kinds.manifest?.dependencies, all, 'M1 every dependency kind, each with its value, and nothing else');
  assert.equal(none.manifest?.layout, null, 'M1 a manifest without a layout reads null');
  assert.deepEqual(paxed.files?.map((f) => f.path), [`${'d'.repeat(120)}/f.js`, 'package.json'], 'M1 a pax-named file is listed by its path');
  assert.deepEqual(paxed.files?.[0], { path: `${'d'.repeat(120)}/f.js`, size: 4, sha256: sha256(Buffer.from('long')) }, 'M1 files are tar\'s list with sizes and sha256');
  assert.deepEqual(pathBin.bins, { devteam: 'cli.mjs' }, 'M1 a path bin is keyed by the name after its scope');
  assert.deepEqual(objBin.bins, { dt: 'cli.mjs', other: 'lib/o.js' }, 'M1 an object of bins is read as npm links them');
});

test('M2 a pack without package/package.json, or with a bin npm would not link as it is, is refused', () => {
  const cases = [
    ['no manifest', tgz(file('package/other.json', MA), file('package/x.js', 'x')), 'no-manifest'],
    ['a manifest at another path', tgz(file('package/PACKAGE.json', MA)), 'manifest-path'],
    ['a manifest outside package/', tgz(file('x/package.json', MA)), 'name'],
    ['a bin naming no file', tgz(file(PJ, PKG({ bin: { devteam: 'nope.mjs' } }))), 'bin'],
    ['a bin npm would rewrite', tgz(file(PJ, PKG({ bin: { devteam: 'cli.mjs' } })), file('package/cli.mjs', '#!/usr/bin/env node\r\nx\n')), 'bin'],
    ['a bin key that is not a plain name', tgz(file(PJ, PKG({ bin: { '../x': 'cli.mjs' } })), file('package/cli.mjs', SHEBANG)), 'bin'],
    ['two bin keys but for case', tgz(file(PJ, PKG({ bin: { Dev: 'cli.mjs', dev: 'cli.mjs' } })), file('package/cli.mjs', SHEBANG)), 'bin'],
    ['a bin folder', tgz(file(PJ, PKG({ directories: { bin: 'b' } })), file('package/b/x', SHEBANG)), 'bin'],
  ];
  const res = read('M2', cases);
  cases.forEach(([label, , want], i) => assert.equal(res[i].refused, want, `M2 ${label} is refused (${JSON.stringify(res[i]).slice(0, 160)})`));
  assert.equal(res[0].refused, 'no-manifest', 'M2 no manifest is refused');
  assert.equal(res[4].refused, 'bin', 'M2 a bin npm would rewrite is refused');
});

test('M3 each way npm\'s tar would install another package.json, or read the archive otherwise, is refused', () => {
  const cover = (o) => Buffer.concat([header({ name: 'package/R.md', size: 1024, ...o }), file(PJ, MB)]);
  const nfc = 'package/d/\u00e9.js', nfd = 'package/d/e\u0301.js';
  const classes = {
    // another package.json over the manifest
    'another manifest': [[tgz(file(PJ, MA), file(PJ, MB)), 'two-manifests'], [tgz(file(PJ, MA), paxEntry({ path: PJ }), file('package/o.txt', MB)), 'two-manifests'],
      [tgz(file(PJ, MA), entry({ name: 'package.json', prefix: 'package', body: MB })), 'two-manifests'], [tgz(file(PJ, MA), file('package/PACKAGE.json', MB)), 'two-manifests'],
      [tgz(file(PJ, MA), paxEntry({ path: 'package/o.txt' }), file(PJ, MB)), 'two-manifests']],
    // a name npm's tar reads as another path
    'a name read another way': ['x/package.json', 'package/./package.json', '//package.json', '///package.json', 'c:package.json', '//?/C:/package.json', 'package\\package.json', 'package/c:package.json', 'package']
      .map((n) => [tgz(file(PJ, MA), file(n, MB)), 'name']).concat([[tgz(file(PJ, MA), Buffer.concat([header({ name: '', size: 1024 }), file(PJ, MB)])), 'name']]),
    // a pax-named entry's ustar name, held to the name rule too
    'a pax-named entry\'s other name': [[tgz(file(PJ, MA), paxEntry({ path: 'package/o.txt' }), file('x/package.json', MB)), 'name'],
      [tgz(file(PJ, MA), paxEntry({ path: 'package/p.txt' }), file('package/node_modules/a/package.json', MB)), 'name']],
    // a header type npm pack does not write
    'an entry type npm pack does not write': [[tgz(file(PJ, MA), entry({ name: '././@LongLink', type: 'L', body: Buffer.from(`${PJ}\0`) }), file('package/zzz', MB)), 'entry-type'],
      [tgz(file(PJ, MA), entry({ name: '././@LongLink', type: 'K', body: Buffer.from('x\0') }), cover()), 'entry-type'],
      [tgz(file(PJ, MA), paxEntry({ path: PJ }, 'X'), file('package/o.txt', MB)), 'entry-type'], [tgz(paxEntry({ comment: 'c' }, 'g'), file(PJ, MA)), 'entry-type']],
    'a link': [[tgz(file(PJ, MA), cover({ linkname: 'x' })), 'link'], [tgz(file(PJ, MA), paxEntry({ linkpath: 'x' }), cover()), 'link']],
    // a header npm's tar skips, or an archive it reads past
    'a header npm skips or reads past': [[tgz(file(PJ, MA), cover({ cks: 'bad' })), 'tar'], [tgz(file(PJ, MA), cover({ type: '5', name: 'package/d/' })), 'tar'],
      [zlib.gzipSync(Buffer.concat([file(PJ, MA), Buffer.alloc(512), file(PJ, MB), END])), 'tar'], [zlib.gzipSync(Buffer.concat([file(PJ, MA), Buffer.alloc(512)])), 'tar'],
      [zlib.gzipSync(file(PJ, MA)), 'tar'], [zlib.gzipSync(Buffer.concat([file(PJ, MA), END, file(PJ, MB), END])), 'tar'], [tgz(entry({ name: PJ, body: MA, magic: 'ustar  \0' })), 'tar']],
    // a header field npm's tar decodes another way
    'a field npm decodes another way': [
      [tgz(file(PJ, MA), paxEntry(Buffer.from(rec('path', 'package/x\n.js'))), file(PJ, MB)), 'tar'],
      [tgz(file(PJ, MA), paxEntry(Buffer.from(rec('comment', `c\n${(() => { const r = ' path=package/package.json'; let k = Buffer.byteLength(r) + 1; k += String(k).length; return `${k}${r}`; })()}`))), file('package/o.txt', MB)), 'tar'],
      [tgz(file(PJ, MA), paxEntry((() => { const r = Buffer.concat([Buffer.from(' path=package/x'), Buffer.from([0xff]), Buffer.from('.js\n')]); return Buffer.concat([Buffer.from(String(r.length + String(r.length + 2).length)), r]); })()), file(PJ, MB)), 'tar'],
      [tgz(file(PJ, MA), cover({ cks: '8' })), 'tar'], [tgz(entry({ name: PJ, body: MA, cks: '8' })), 'tar'],
      [tgz(file(PJ, MA), cover({ linkraw: Buffer.from('\0\nx') })), 'link'],
      [tgz(file(PJ, MA), entry({ name: '', type: 'x', body: paxOf({ mtime: '1' }) }), file('package/z.txt', 'z')), 'tar'],
      [tgz(file(PJ, MA), paxEntry({ size: '512' }), paxEntry({ mtime: '1' }), file('package/z.txt', Buffer.alloc(512, 120))), 'tar'],
      [tgz(paxEntry({ size: '0' }), cover(), file('package/z.txt', '')), 'tar'],
      [tgz(entry({ name: PJ, body: MA, b475: 0x31 })), 'tar']],
    // a name npm pack does not write
    'a name npm pack does not write': [[tgz(file(PJ, MA), file('package/\u00e9.js', 'x')), 'name'], [tgz(file(PJ, MA), file('package/.gitignore', 'x')), 'name'],
      [tgz(file(PJ, MA), file('package/d/.npmignore', 'x')), 'name'], [tgz(file(PJ, MA), file('package/a\\b.js', 'x')), 'name'], [tgz(file(PJ, MA), file('package/d/node_modules/a/package.json', MB)), 'name']],
    'a duplicate': [[tgz(file(PJ, MA), file('package/a.js', 'x'), file('package/a.js', 'y')), 'duplicate'], [tgz(file(PJ, MA), file('package/a.js', 'x'), file('package/A.js', 'y')), 'duplicate'],
      [tgz(file(PJ, MA), file(nfc, 'x'), file(nfd, 'y')), 'duplicate'], [tgz(file(PJ, MA), file('package/a', 'x'), file('package/a/b', 'y')), 'duplicate'],
      [tgz(file(PJ, MA), file('package/a.js', 'x'), paxEntry({ path: 'package/b.js' }), file('package/a.js', 'y')), 'duplicate'],
      [tgz(file(PJ, MA), file('package/a/b', 'x'), paxEntry({ path: 'package/c.js' }), file('package/a', 'y')), 'duplicate']],
  };
  const flat = Object.entries(classes).flatMap(([cls, list]) => list.map(([b, want], i) => [`${cls} (${i + 1})`, b, want, cls]));
  const res = read('M3', flat);
  flat.forEach(([label, , want, cls], i) => assert.equal(res[i].refused, want, `M3 ${cls} is refused: ${label} (${JSON.stringify(res[i]).slice(0, 160)})`));
  // a pax size over bytes that look like a header is one entry, as npm reads it
  const hidden = file(PJ, MB);
  const [one] = read('M3', [['a pax size over a header', tgz(file(PJ, MA), paxEntry({ size: String(hidden.length) }), entry({ name: 'package/R.md', body: hidden }))]]);
  assert.deepEqual([one.ok, one.manifest?.version, one.files?.map((f) => f.path)], [true, '1.2.3', ['R.md', 'package.json']], 'M3 a pax size over bytes that look like a header is one entry');
});

test('M4 package/package.json that is not a regular file is refused', () => {
  const cases = [['a symlink manifest', '2', 'entry-type'], ['a hard-link manifest', '1', 'entry-type'], ['a FIFO manifest', '6', 'entry-type'], ['a type-7 manifest', '7', 'entry-type'], ['a NUL-type manifest', '\0', 'entry-type']];
  const res = read('M4', cases.map(([l, type]) => [l, tgz(entry({ name: PJ, type, body: type === '2' || type === '1' ? undefined : MA, linkname: type === '2' || type === '1' ? 'x' : '' }))]));
  cases.forEach(([l, , want], i) => assert.equal(res[i].refused, want, `M4 ${l} is refused`));
  const [dir, reg] = read('M4', [['a folder manifest', tgz(entry({ name: `${PJ}/`, type: '5' }))], ['a regular manifest', tgz(entry({ name: 'package/', type: '5' }), file(PJ, MA))]]);
  assert.equal(dir.refused, 'manifest-path', 'M4 a folder manifest is refused manifest-path');
  assert.equal(reg.ok, true, 'M4 a regular manifest is read');
});

test('M5 each bound: the pack, what it unzips to, the manifest, a pax record; one gzip member; a whole archive; a JSON object', async () => {
  const MIB = 1024 * 1024;
  // the bomb: over 256 MiB of zeros, streamed through gzip, never held
  const bomb = path.join(mtmp, 'bomb.tgz');
  await new Promise((resolve, reject) => {
    const z = zlib.createGzip();
    const w = fs.createWriteStream(bomb);
    z.pipe(w);
    w.on('finish', resolve);
    w.on('error', reject);
    const chunk = Buffer.alloc(MIB);
    let left = 257;
    const more = () => { while (left > 0) { left--; if (!z.write(chunk)) return z.once('drain', more); } z.end(); };
    more();
  });
  const big = path.join(mtmp, 'big.tgz');
  fs.writeFileSync(big, Buffer.alloc(64 * MIB + 1));
  const [over, unzipped] = probe([{ manifest: big }, { manifest: bomb }], GH_INST.clean).res;
  assert.equal(over.refused, 'too-big', 'M5 a pack over 64 MiB is refused too-big');
  assert.equal(unzipped.refused, 'too-big', 'M5 a pack that unzips past 256 MiB is refused too-big');
  const t1 = Buffer.concat([file(PJ, MA), END]);
  const g1 = zlib.gzipSync(t1);
  const isize = Buffer.alloc(4);
  isize.writeUInt32LE(t1.length);
  const at64 = Buffer.concat([g1, Buffer.alloc(64 * 1024 - g1.length)]);
  const cases = [
    ['a manifest over 1 MiB', tgz(file(PJ, PKG({ x: 'a'.repeat(MIB) }))), 'too-big'],
    ['a pax record over 1 MiB', tgz(file(PJ, MA), paxEntry({ path: `package/${'a'.repeat(MIB)}` }), file('package/a', 'x')), 'too-big'],
    ['not gzip', Buffer.concat([file(PJ, MA), END]), 'gzip'],
    ['bytes after the gzip data', Buffer.concat([g1, Buffer.alloc(1024)]), 'gzip'],
    ['bytes after the gzip data, ending as one member would', Buffer.concat([g1, Buffer.alloc(1020), isize]), 'gzip'],
    ['a second member after padding', Buffer.concat([at64, zlib.gzipSync(Buffer.concat([file(PJ, MB), END]))]), 'gzip'],
    ['two members', Buffer.concat([zlib.gzipSync(file(PJ, MA)), zlib.gzipSync(Buffer.concat([file('package/x.js', 'x'), END]))]), 'gzip'],
    ['a bad checksum', tgz(entry({ name: PJ, body: MA, cks: 'bad' })), 'tar'],
    ['a base-256 size', tgz(entry({ name: PJ, body: MA, base256: true })), 'tar'],
    ['a cut archive', zlib.gzipSync(Buffer.concat([file(PJ, MA)]).subarray(0, 700)), 'tar'],
    ['a bad pax record', tgz(paxEntry(Buffer.from('garbage\n')), file(PJ, MA)), 'tar'],
    ['not JSON', tgz(file(PJ, '{"name":')), 'json'],
    ['a JSON array', tgz(file(PJ, '[1]')), 'json'],
  ];
  const res = read('M5', cases);
  cases.forEach(([l, , want], i) => assert.equal(res[i].refused, want, `M5 ${l} is refused ${want} (${JSON.stringify(res[i]).slice(0, 160)})`));
  const [empty] = probe([{ manifest: packFile(Buffer.alloc(0)) }], GH_INST.clean).res;
  assert.equal(empty.refused, 'input', 'M5 no bytes is refused input');
});

test('M6 wherever packManifest reads a pack, npm\'s own tar installs that manifest and exactly those files (the packs M1 to M5 read)', async () => {
  const ntar = createRequire(import.meta.url)(path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'node_modules', 'tar'));
  // pacote's options: strip 1, no chmod or mtime, links dropped, only files written
  const PACOTE = { strip: 1, noChmod: true, noMtime: true, filter: (n, e) => { if (/Link$/.test(e.type)) return false; e.mode = (e.mode | (/Directory|GNUDumpDir/.test(e.type) ? 0o777 : /File$/.test(e.type) ? 0o666 : 0)) | 0o600; return /File$/.test(e.type); } };
  let xn = 0;
  const installs = async (gz, chunk = 0) => {
    const d = path.join(mtmp, `npm-${++xn}`);
    fs.mkdirSync(d);
    if (!chunk) { const f = `${d}.tgz`; fs.writeFileSync(f, gz); try { ntar.x({ ...PACOTE, sync: true, cwd: d, file: f }); } catch {} }
    else await new Promise((res) => { const x = ntar.x({ ...PACOTE, cwd: d }); x.on('close', res); x.on('error', res); for (let i = 0; i < gz.length; i += chunk) x.write(gz.subarray(i, i + chunk)); x.end(); });
    let j = null;
    try { j = JSON.parse(cliRead(fs.readFileSync, fs, path.join(d, 'package.json'), 'utf8')); } catch {}
    const out = { manifest: fourOf(j), tree: treeOf(d) };
    fs.rmSync(d, { recursive: true, force: true });
    return out;
  };
  // a split pack's tree may differ only by pax-named files written at their ustar names
  const agree = async (label, gz, r, { split = false, alt = {} } = {}) => {
    for (const chunk of split ? [0, 16384] : [0]) {
      const npm = await installs(gz, chunk);
      const how = `${label}${chunk ? ', fed in 16 KiB chunks' : ''}`;
      assert.deepEqual(npm.manifest, r.manifest, `M6 packManifest reads what npm installs: ${how}`);
      let want = r.files;
      if (split) want = r.files.map((f) => (alt[f.path] && npm.tree.some((t) => t.path === alt[f.path]) && !npm.tree.some((t) => t.path === f.path) ? { ...f, path: alt[f.path] } : f)).sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
      assert.deepEqual(npm.tree, want, `M6 npm's tar writes exactly packManifest's files: ${how}`);
    }
  };
  let n = 0;
  for (const [label, gz, r, o] of BUILT) {
    if (/^fixture /.test(label)) assert.equal(r.ok, true, `M6 ${label} is read`);
    if (r.ok) { n++; await agree(label, gz, r, o); }
  }
  assert.ok(n >= 11, `M6 the packs M1 to M5 read were checked (${n})`);
  // M5's second member: npm's tar installs the first member's manifest, fed whole or from the second member on
  const [, gz2, r2] = BUILT.find(([l]) => l === 'M5 a second member after padding');
  assert.equal(r2.refused, 'gzip', 'M6 the pack with a second member is refused');
  for (const chunk of [0, 64 * 1024]) assert.deepEqual((await installs(gz2, chunk)).manifest, fourOf(JSON.parse(MA)), `M6 npm installs the first member's manifest${chunk ? ', fed from the second member on' : ''}`);
});
