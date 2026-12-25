// A chore's kit files land only under an owner answer of their own class (kit-1534): governance/
// is governance-edit, process/ is process-edit; the kit's other files take any kit class, as before.
// The settings side (one answer, one class of owner keys) is kit-1442's, in owner-settings-landing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { oldLayout } from './lib/old-layout.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const GOV = 'docs/devteam/governance/quality.md';
const PROC = 'docs/devteam/process/worker.md';
const CODE = 'docs/devteam/scripts/kit-1534-note.txt'; // a new kit file of no class (replacing devteam.mjs trips the owner-defaults check)

// A chore PR off main with these files (and upstream_base set, for a sync that adopts a release);
// call the result to dry-run its merge.
function choreOf(F, slug, files, { upstreamBase } = {}) {
  const { old, g, run } = F;
  const w = path.join(old, '.worktrees', `chore-${slug}`);
  g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], old);
  for (const f of files) write(path.join(w, f), `${slug} changed this.\n`);
  if (upstreamBase) {
    const sf = path.join(w, 'docs/devteam/project/settings.md');
    const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
    const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), upstream_base: upstreamBase }, null, 2)));
  }
  g(['add', '-A'], w);
  g(['commit', '-qm', slug], w);
  g(['push', '-q', 'origin', `chore-${slug}`], w);
  write(path.join(old, `docs/devteam/run/pr/chore-${slug}.md`), `# chore-${slug}: x\n\n## One-way doors\n\nNone.\n`);
  return (...extra) => { const r = run(old, ['merge', '--chore', slug, '--dry-run', ...extra], SUP); return { status: r.status, text: r.out + r.err }; };
}
let n = 0;
// one fleet for the file (a fixture costs ~10 s): each test makes its own chores, slugs apart, and answers
let F;
// in the split tree the kit is the launcher, and every sync here would be a launcher sync that must pin its tag:
// the fleet's main gets an old-layout kit, as these tests mean (kit-1859); at the source nothing changes
before(() => {
  F = fleetFixture('kit-classes');
  if (oldLayout(F.old) !== null) {
    F.g(['commit', '-qam', 'an old-layout kit'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
  }
});
after(() => F?.done());
const answer = (F, cls) => { const q = F.ok(F.old, ['ask', '--question', `Land it? (${++n})`, '--recommendation', 'yes', '--class', cls, '--reasons', 'owner-only'], SUP); F.ok(F.old, ['answer', q, 'yes']); return q; };

test('S1: a gate-change answer does not land a governance/ file; a governance-edit answer does', () => {
  const merge = choreOf(F, 'gov', [GOV]);
  const r = merge('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'a gate-change answer approves no governance/ file');
  assert.match(r.text, /docs\/devteam\/governance\/quality\.md \(governance-edit\).*needs the owner's answer in a governance-edit question, and q-\S+ is gate-change/s);
  assert.equal(merge('--approved', answer(F, 'governance-edit')).status, 0, 'its own class lands it');
});

test('S2: a governance-edit answer does not land a process/ file; a process-edit answer does', () => {
  const merge = choreOf(F, 'proc', [PROC]);
  const r = merge('--approved', answer(F, 'governance-edit'));
  assert.notEqual(r.status, 0, 'a governance-edit answer approves no process/ file');
  assert.match(r.text, /docs\/devteam\/process\/worker\.md \(process-edit\).*needs the owner's answer in a process-edit question, and q-\S+ is governance-edit/s);
  assert.equal(merge('--approved', answer(F, 'process-edit')).status, 0, 'its own class lands it');
});

test('S3: a chore changing governance/ and process/ files is told to split, under an answer of either class', () => {
  const merge = choreOf(F, 'both', [GOV, PROC]);
  for (const cls of ['governance-edit', 'process-edit']) {
    const r = merge('--approved', answer(F, cls));
    assert.notEqual(r.status, 0, `a ${cls} answer does not cover both classes`);
    assert.match(r.text, /changes kit files of two or more classes: .*one answer covers one class, so split this into one PR per class \(governance-edit, process-edit\)/s);
  }
});

test('S4: the kit\'s other files take any kit-class answer, as before', () => {
  const merge = choreOf(F, 'code', [CODE]);
  for (const cls of ['governance-edit', 'process-edit', 'gate-change']) assert.equal(merge('--approved', answer(F, cls)).status, 0, `a ${cls} answer lands a scripts/ file`);
});

test('S5: beside a governance/ file, a scripts/ file lands under governance-edit and not under gate-change', () => {
  const mixed = choreOf(F, 'mixed', [GOV, CODE]);
  const r = mixed('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'a gate-change answer does not land the governance/ file beside it');
  assert.match(r.text, /docs\/devteam\/governance\/quality\.md \(governance-edit\).*needs the owner's answer in a governance-edit question/s);
  assert.equal(mixed('--approved', answer(F, 'governance-edit')).status, 0, 'its own class lands both');
});

test('S6: an upstream sync keeps one answer of any kit class for all its kit files (ruling m-20261212-024200299)', () => {
  const sync = choreOf(F, 'devteam-sync-v9-0-0', [GOV, PROC, CODE], { upstreamBase: 'v9.0.0' });
  for (const cls of ['gate-change', 'process-edit']) { const r = sync('--approved', answer(F, cls)); assert.equal(r.status, 0, `a ${cls} answer lands a whole sync: ${r.text.slice(-600)}`); }
});

test('S7: a chore named devteam-sync- that adopts no release (upstream_base where it was) is held to its files\' classes', () => {
  const named = choreOf(F, 'devteam-sync-v9-1-0', [GOV]);
  const r = named('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'the name alone is no sync: a gate-change answer does not land its governance/ file');
  assert.match(r.text, /docs\/devteam\/governance\/quality\.md \(governance-edit\).*needs the owner's answer in a governance-edit question, and q-\S+ is gate-change/s);
  assert.equal(named('--approved', answer(F, 'governance-edit')).status, 0, 'its own class lands it');
});

test('S8: a chore named devteam-sync- that keeps the upstream_base main already names adopts nothing, and is held to its files\' classes', () => {
  // main names a release first (last in the file: the chores above read main without one)
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), upstream_base: 'v9.2.0' }, null, 2)));
  F.g(['commit', '-qam', 'main names v9.2.0'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const kept = choreOf(F, 'devteam-sync-v9-2-0', [GOV], { upstreamBase: 'v9.2.0' });
  const r = kept('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'upstream_base set to what main has is no adoption: a gate-change answer does not land its governance/ file');
  assert.match(r.text, /docs\/devteam\/governance\/quality\.md \(governance-edit\).*needs the owner's answer in a governance-edit question, and q-\S+ is gate-change/s);
  assert.equal(kept('--approved', answer(F, 'governance-edit')).status, 0, 'its own class lands it');
});

test('S9: a kit adoption is judged by what it does, whatever its slug: a chore that moves upstream_base lands every class under one kit-class answer (ruling m-20261212-044354870)', () => {
  // after S8, main names v9.2.0; this chore, named as no sync (a revert or a swap of the kit), adopts v9.3.0
  const adopt = choreOf(F, 'revert-the-kit', [GOV, PROC, CODE], { upstreamBase: 'v9.3.0' });
  for (const cls of ['gate-change', 'governance-edit']) { const r = adopt('--approved', answer(F, cls)); assert.equal(r.status, 0, `a ${cls} answer lands a kit adoption under any slug: ${r.text.slice(-600)}`); }
  // and the same files in a chore that leaves upstream_base alone are held to their classes (as S3)
  const mixed = choreOf(F, 'not-an-adoption', [GOV, PROC]);
  const r = mixed('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'a chore that moves no upstream_base is not an adoption');
  assert.match(r.text, /changes kit files of two or more classes: .*one answer covers one class, so split this into one PR per class \(governance-edit, process-edit\)/s);
});

test('S10: an upstream_base that is no release adopts nothing: mixed classes are refused under one answer; a release with a suffix adopts (ruling m-20261212-060444467)', () => {
  const odd = choreOf(F, 'odd-base', [GOV, PROC], { upstreamBase: 'latest' });
  const r = odd('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'upstream_base "latest" is no release: the chore is held to its files\' classes');
  assert.match(r.text, /changes kit files of two or more classes: .*one answer covers one class, so split this into one PR per class \(governance-edit, process-edit\)/s);
  const rc = choreOf(F, 'rc-base', [GOV, PROC], { upstreamBase: 'v9.4.0-rc.1' });
  const ok = rc('--approved', answer(F, 'gate-change'));
  assert.equal(ok.status, 0, `a release with a suffix is an adoption: ${ok.text.slice(-600)}`);
});

test('S11: a governance/ or process/ folder named in another case is still classed: a case-folding checkout puts it in the real folder (final-1 F1)', () => {
  const gov = choreOf(F, 'gov-case', ['docs/devteam/Governance/kit-1534-case.md']);
  const r = gov('--approved', answer(F, 'gate-change'));
  assert.notEqual(r.status, 0, 'a gate-change answer approves no Governance/ file');
  assert.match(r.text, /docs\/devteam\/Governance\/kit-1534-case\.md \(governance-edit\).*needs the owner's answer in a governance-edit question, and q-\S+ is gate-change/s);
  assert.equal(gov('--approved', answer(F, 'governance-edit')).status, 0, 'its own class lands it');
  const proc = choreOf(F, 'proc-case', ['docs/devteam/PROCESS/kit-1534-case.md']);
  const p = proc('--approved', answer(F, 'governance-edit'));
  assert.notEqual(p.status, 0, 'a governance-edit answer approves no PROCESS/ file');
  assert.match(p.text, /docs\/devteam\/PROCESS\/kit-1534-case\.md \(process-edit\)/);
});
