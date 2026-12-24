// The effective package_source, through every reader (kit-1975; kit-install@2). Main's package_source,
// when set, is the source. Unset, the source of a version is GitHub's release until npm has that version
// with the release's integrity, then npm, with no one changing a setting. The readers: `package pin`,
// merge's check of a changed pin (pinCheck), `package install` of main's pin, `package install --into`
// with no --source, and the package-source-npm-ready finding. What is refused, and the owner's gate, are
// in package-source-default.refusals.test.mjs. Checks are numbered as in the ticket's spec.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupSource } from './lib/kit-1975-package-source.mjs';
import { cliRead } from './lib/cli-source.mjs';

const { instance, kit, TAG, GH, noRelease, pinned, into, kinds, throughEveryReader } = await setupSource();

test('D1 package_source unset and no npm release: pin, merge, install and --into all use GitHub, with no finding', { timeout: 280000 }, async () => {
  const I = await instance('d1');
  throughEveryReader(I, noRelease(I), 'github', 'D1');
  assert.deepEqual(kinds(I), [], 'D1 nothing for anyone to do');
});

test('D2 package_source unset and npm has the release with GitHub\'s integrity: every reader uses npm, with no owner step', { timeout: 280000 }, async () => {
  const I = await instance('d2');
  throughEveryReader(I, {}, 'npm', 'D2');
  assert.deepEqual(kinds(I), [], 'D2 nothing asks the owner to switch');
});

test('D3 package_source github set on main wins though npm is ready', { timeout: 280000 }, async () => {
  const I = await instance('d3', { source: 'github' });
  throughEveryReader(I, {}, 'github', 'D3');
  assert.deepEqual(kinds(I), [`low package-source-npm-ready ${TAG}`], 'D3 a set github is the owner\'s to switch, as before');
});

test('D4 package_source npm set on main wins though npm has no release: nothing falls back to GitHub', { timeout: 280000 }, async () => {
  const I = await instance('d4', { source: 'npm' });
  const env = noRelease(I);
  const S = pinned(I, env);
  assert.match(S.said.out, /skipped \(never-published\)/, 'D4 package pin asks npm only');
  assert.equal(into(I, env).source, null, 'D4 --into installs nothing');
  const G = I.pr('gh-pin', { pin: GH, set: TAG });
  const m = I.dt([...G.args, '--approved', I.answered(), '--dry-run'], env);
  assert.notEqual(m.status, 0, `D4 merge refuses a GitHub pin (${m.out})`);
  assert.match(m.out, /from GitHub, but main's package_source is "npm"/, 'D4 naming the setting');
});

test('D9 the setting\'s words and README Setup step 4 say the default', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const words = /^ {2}package_source: \['Upstream and releases', .*$/m.exec(src)?.[0] ?? '';
  assert.match(words, /unset: GitHub\\'s release files until npm has the same release, then npm by itself/, 'D9 the description');
  const contract = src.replace(/\n\/\/ */g, ' ');
  assert.doesNotMatch(contract, /default is npm,? and (?:it )?never changes/, 'D9 no comment says the default never changes');
  const readme = path.resolve(kit, '..', '..', 'README.md');
  const step4 = /^4\. Fill `project\/settings\.md`.*$/m.exec(cliRead(fs.readFileSync, fs, readme, 'utf8'))?.[0] ?? '';
  assert.match(step4, /Leave `package_source` unset: by default the kit's package comes from this repo's GitHub releases until npm has the same release, then from npm by itself/, 'D9 README step 4');
  assert.doesNotMatch(step4, /"package_source": "github"/, 'D9 README step 4 asks for no setting');
});
