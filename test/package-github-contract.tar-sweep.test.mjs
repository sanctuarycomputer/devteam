// kit-install@2 (kit-1050): the GitHub source's contract. githubAsset (the release asset fetcher),
// packManifest (the pack's own package.json), the fake GitHub in test/lib/fake-registry.mjs and its
// signed bundles, and the shape of a real actions/attest-build-provenance bundle
// (test/fixtures/github-attestation/). The contract is the comment above packagePinPair in
// docs/devteam/scripts/devteam.mjs. Checks are numbered as in the ticket's spec.
// This part: M6 on packs of its own: the header sweep and the split packs, against npm's own tar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { setup } from './lib/kit-1204-package-github-contract.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { mtmp, manifests, sumFix, header, file, paxEntry, END, tgz, MA, MB, PJ, fourOf, treeOf } = await setup();

test('M6 wherever packManifest reads a pack, npm\'s own tar installs that manifest and exactly those files (the header sweep)', async () => {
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
  // the sweep: header bytes set to each value in turn
  const hidden = file(PJ, MB);
  const base = Buffer.concat([file(PJ, MA), paxEntry({ path: 'package/zz.txt' }), header({ name: 'package/R.md', size: hidden.length }), hidden, END]);
  const FIELDS = [[0, 100], [100, 108], [108, 116], [116, 124], [124, 136], [136, 148], [156, 157], [157, 257], [257, 263], [263, 265], [265, 297], [297, 329], [329, 337], [337, 345], [345, 500], [500, 512]];
  const at = [...new Set(FIELDS.flatMap(([a, b]) => [a, b - 1]).concat(475))];
  const swept = [];
  for (const st of [0, 1024, 2048]) for (const i of at) for (const v of [0x00, 0x20, 0x30, 0x37, 0x0a, 0x2f, 0xff]) {
    if (base[st + i] === v) continue;
    const t = Buffer.from(base);
    t[st + i] = v;
    sumFix(t.subarray(st, st + 512));
    swept.push([`header ${st / 512} byte ${i} set to ${v}`, zlib.gzipSync(t)]);
  }
  const sres = manifests(swept.map(([, b]) => b));
  let sread = 0;
  for (let i = 0; i < swept.length; i++) if (sres[i].ok) { sread++; await agree(`the sweep, ${swept[i][0]}`, swept[i][1], sres[i]); }
  assert.ok(sread > 0 && sread < swept.length, `M6 the sweep reads some packs and refuses others (${sread} of ${swept.length})`);
});

test('M6 wherever packManifest reads a pack, npm\'s own tar installs that manifest and exactly those files (the split packs)', async () => {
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
  // a pax name npm's tar may drop
  const split = [];
  for (const ch of ['\u00e9', '\u20ac', '\u{1f600}']) for (const lead of [0, 1, 2, 3]) for (const ustar of [PJ, 'package/other.txt', 'package/x.js']) {
    const p = `package/d/${'a'.repeat(240)}/${'b'.repeat(240)}/${'c'.repeat(lead)}${ch.repeat(Math.floor(200 / Buffer.byteLength(ch)))}`;
    const filler = file('package/x.js', Buffer.alloc(15360 - 1024 - 512, 120));
    split.push([`the split pack (${Buffer.byteLength(ch)}-byte, ${lead}, ${ustar.slice(8)})`, tgz(file(PJ, MA), filler, paxEntry({ path: p }), file(ustar, MB)), { split: true, alt: { [p.slice(8)]: ustar.slice(8) } }]);
  }
  const xres = manifests(split.map(([, b]) => b));
  let xread = 0;
  for (let i = 0; i < split.length; i++) {
    if (split[i][2].alt && Object.values(split[i][2].alt)[0] !== 'other.txt') assert.equal(xres[i].ok, false, `M6 ${split[i][0]} is refused`);
    if (xres[i].ok) { xread++; await agree(split[i][0], split[i][1], xres[i], split[i][2]); }
  }
  assert.equal(xread, 12, 'M6 every split pack to another file is read');
});
