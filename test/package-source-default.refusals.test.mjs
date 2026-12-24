// The effective package_source (kit-1975; kit-install@2): what no reader may take. An npm release that
// isn't GitHub's, at both layouts, a setting that is neither source, and a change of the setting with no
// answer from the owner. The sources themselves are in package-source-default.test.mjs. Checks are
// numbered as in the ticket's spec.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupSource } from './lib/kit-1975-package-source.mjs';

const { instance, sync, editSettings, g, TAG, GH, NPM, ghPairOf, scratch, noRelease, sourceReads, pinned, into, kinds } = await setupSource();

test('D5 package_source unset and npm\'s integrity differs: no reader switches, and merge refuses an npm pin', { timeout: 280000 }, async () => {
  const I = await instance('d5');
  // a hand-made npm pin, which npm itself vouches for, held to a GitHub release of other bytes
  const S = sync(I, TAG);
  await I.reg.githubFail('replaced');
  const m = I.dt([...S.args, '--dry-run']);
  assert.notEqual(m.status, 0, `D5 merge refuses the npm pin (${m.out})`);
  assert.match(m.out, /its GitHub release \(\S+\) is sha512-.*, not npm's sha512-.*, so npm is not the source/, 'D5 naming the difference');
  const p = I.dt(['package', 'pin', TAG]);
  assert.match(p.out, /pinned \S+ \(layout 1, sha512-\S+\) from https:\/\/github\.com\//, 'D5 package pin stays with GitHub');
  assert.deepEqual(kinds(I), [`medium package-source-differs ${TAG}`], 'D5 the difference is a finding');
  const t = into(I, {});
  assert.equal(t.status, 0, `D5 --into (${t.out})`);
  assert.match(t.source, /releases\/download/, 'D5 --into stays with GitHub');
  // GitHub gives no release to compare, or no answer: npm isn't shown to be the source
  for (const [gf, cause] of [['no-asset', 'unpublished'], ['rate-limited', 'unreachable']]) {
    await I.reg.githubFail(gf);
    const x = I.dt([...S.args, '--dry-run']);
    assert.match(x.out, new RegExp(`can't verify \\S+ \\(${cause}\\): main sets no package_source, so an npm pin is held to its GitHub release`), `D5 ${gf}: not verified (${x.out})`);
    assert.doesNotMatch(x.out, /is the registry's, with its provenance/, `D5 ${gf}: never called verified`);
  }
  // the fetch itself refused is no missing answer: the pin is refused at layout 1 too (kit-1976)
  await I.reg.githubFail('forbidden');
  const f = I.dt([...S.args, '--dry-run']);
  assert.notEqual(f.status, 0, `D5 forbidden: refused (${f.out})`);
  assert.match(f.out, /the fetch of its GitHub release was refused \(\S+\): .*; it is never merged/, 'D5 forbidden: says why');
  assert.doesNotMatch(f.out, /is the registry's, with its provenance/, 'D5 forbidden: never called verified');
});

test('D10 the same at layout 2, where merge installs the pin before it lands: an npm pin whose GitHub release differs, is missing or gives no answer is refused', { timeout: 280000 }, async () => {
  const I = await instance('d10');
  const S = sync(I, 'v1.0.0');
  const ok = I.dt([...S.args, '--dry-run']);
  assert.match(ok.out, /pin: \S+ \(layout 2\) is the registry's, with its provenance; it installs before the merge/, `D10 the same bytes: the npm pin is verified (${ok.out})`);
  for (const [gf, why] of [['replaced', /its GitHub release \(\S+\) is sha512-.*, not npm's sha512-.*, so npm is not the source/], ['no-asset', /can't verify the layout-2 pin/], ['rate-limited', /can't verify the layout-2 pin/], ['forbidden', /the fetch of its GitHub release was refused \(\S+\): .*; it is never merged/]]) {
    await I.reg.githubFail(gf);
    const m = I.dt([...S.args, '--dry-run']);
    assert.notEqual(m.status, 0, `D10 ${gf}: refused (${m.out})`);
    assert.match(m.out, why, `D10 ${gf}: says why`);
    assert.doesNotMatch(m.out, /is the registry's, with its provenance/, `D10 ${gf}: never called verified`);
  }
});

test('D6 package_source set to neither github nor npm, null included, is refused by every reader', { timeout: 280000 }, async () => {
  const I = await instance('d6', { source: 'gitlab' });
  const G = I.pr('gh-pin', { pin: GH, set: TAG });
  const q = I.answered();
  for (const bad of ['gitlab', null]) {
    editSettings(I.root, (s) => ({ ...s, package_source: bad }));
    if (bad === null) { g(['commit', '-qam', 'package_source null'], I.root); g(['push', '-q', 'origin', 'main'], I.root); }
    const named = new RegExp(`main's package_source is ${JSON.stringify(bad)}, not github or npm`);
    const p = I.dt(['package', 'pin', TAG]);
    assert.equal(p.status, 1, `D6 ${bad}: package pin exits 1 (${p.out})`);
    assert.match(p.out, named, `D6 ${bad}: package pin names it`);
    const t = into(I, {});
    assert.equal(t.status, 1, `D6 ${bad}: --into exits 1 (${t.out})`);
    assert.match(t.out, named, `D6 ${bad}: --into names it`);
    assert.equal(t.source, null, `D6 ${bad}: --into installs nothing`);
    const m = I.dt([...G.args, '--approved', q, '--dry-run']);
    assert.notEqual(m.status, 0, `D6 ${bad}: merge refuses the changed pin (${m.out})`);
    assert.match(m.out, named, `D6 ${bad}: merge names it`);
  }
});

test('D7 a GitHub pin made before npm had the release still merges after it does', { timeout: 280000 }, async () => {
  const I = await instance('d7');
  const S = pinned(I, noRelease(I));
  assert.deepEqual(S.pair, GH, 'D7 pinned from GitHub');
  const m = I.dt([...S.args, '--dry-run']);
  assert.equal(m.status, 0, `D7 npm is ready now, and the pin still merges (${m.out})`);
  assert.match(m.out, /is the registry's, with its provenance/, 'D7 verified in full');
});

test('D8 writing package_source github in, or taking it out, is the owner\'s to answer, though the default is github too', { timeout: 280000 }, async () => {
  for (const [name, source, edit] of [['in', null, (s) => ({ ...s, package_source: 'github' })], ['out', 'github', ({ package_source: _, ...s }) => s]]) {
    const I = await instance(`d8-${name}`, { source });
    const C = I.pr(`source-${name}`, { edit: (w) => editSettings(w, edit) });
    const no = I.dt([...C.args, '--dry-run']);
    assert.notEqual(no.status, 0, `D8 ${name}: refused with no answer (${no.out})`);
    assert.match(no.out, /changes owner settings: package_source \(governance-edit\)/, `D8 ${name}: named as the owner's`);
    const yes = I.dt([...C.args, '--approved', I.answered(), '--dry-run']);
    assert.equal(yes.status, 0, `D8 ${name}: the owner's answer lands it (${yes.out})`);
  }
});

test('D11 main\'s package_source is read once, and a read that fails is named, never taken for an unset one', { timeout: 280000 }, async () => {
  const named = /can't read package_source from main's settings \((origin\/)?main\)/;
  for (const source of ['github', 'npm']) {
    const I = await instance(`d11-${source}`, { source });
    const ok = sourceReads(I, 'none');
    assert.equal(into(I, ok.env).source, source, `D11 ${source}: --into with nothing failing uses it`);
    assert.equal(ok.reads(), 'show', `D11 ${source}: one read, for whether it is set and for its value`);
    // the file's text unreadable, then git answering nothing at all
    for (const which of ['show', 'all']) {
      const t = into(I, sourceReads(I, which).env);
      assert.equal(t.source, null, `D11 ${source}, ${which}: --into installs nothing (${t.out})`);
      assert.match(t.out, named, `D11 ${source}, ${which}: --into names the read`);
      assert.equal(t.status, 1, `D11 ${source}, ${which}: --into exits 1`);
    }
    const S = pinned(I, sourceReads(I, 'show').env);
    assert.match(S.said.out, named, `D11 ${source}: package pin names the read`);
    assert.equal(S.said.status, 1, `D11 ${source}: package pin exits 1`);
    const other = I.pr('other-pin', { pin: source === 'npm' ? GH : NPM, set: TAG });
    const m = I.dt([...other.args, '--dry-run'], sourceReads(I, 'show').env);
    assert.notEqual(m.status, 0, `D11 ${source}: merge refuses the other source's pin (${m.out})`);
    assert.match(m.out, named, `D11 ${source}: merge names the read`);
  }
});

test('D12 a main with no settings.md at all still reads as unset', { timeout: 280000 }, async () => {
  const I = await instance('d12');
  g(['rm', '-q', '--cached', 'docs/devteam/project/settings.md'], I.root);
  g(['commit', '-qm', 'no settings.md'], I.root);
  g(['push', '-q', 'origin', 'main'], I.root);
  const t = into(I, {});
  assert.equal(t.status, 0, `D12 --into (${t.out})`);
  assert.equal(t.source, 'npm', 'D12 --into works the source out, as for an unset one');
});

test('D13 a project folder outside the repo, which no commit holds, still reads as unset', { timeout: 280000 }, async () => {
  const I = await instance('d13');
  const outside = path.join(scratch('outside'), 'project');
  fs.cpSync(path.join(I.root, 'docs/devteam/project'), outside, { recursive: true });
  const t = into(I, { DEVTEAM_PROJECT: outside });
  assert.equal(t.status, 0, `D13 --into (${t.out})`);
  assert.equal(t.source, 'npm', 'D13 --into works the source out, as for an unset one');
});

test('D14 a launcher sync with main\'s own pin needs no package_source, so it merges though that read fails', { timeout: 280000 }, async () => {
  const I = await instance('d14', { source: 'npm', mainPin: ghPairOf('1.0.0'), mainBase: 'v0.101.0' });
  const S = sync(I, 'v1.0.0', { pin: undefined });
  const failing = sourceReads(I, 'show');
  const m = I.dt([...S.args, '--approved', I.answered(), '--dry-run'], failing.env);
  assert.equal(m.status, 0, `D14 checked by its own form (${m.out})`);
  assert.match(m.out, /pin: \S+ \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'D14 verified in full');
  assert.match(failing.reads(), /^show/, 'D14 the read did fail');
});
