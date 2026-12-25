// merge's pin check (kit-957; kit-sync@2's checks, kit-install@1). Checks are numbered as in the
// ticket's spec (M1 to M9). Each test is a fixture instance (the kit copied in, init, main pushed to a
// bare origin, forge "git", upstream_base v0.100.0, main pinned to 0.100.0) merging chore PRs as the
// supervisor, against test/lib/fake-registry.mjs (a loopback registry, a fake npm first on PATH, and
// statements signed by the fake's own test CA) and a fake upstream of this file's: the kit at v0.100.0,
// v0.101.0 (one governance file changed) and v1.0.0 (the launcher's marker as devteam.mjs's second
// line), all on its main, reached through url.insteadOf in the registry's HOME.
// This part: the manifest and npm's answers, and the pair's exemption.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setup } from './lib/kit-1204-merge-pin-check.mjs';

const { scratch, g, instance, sync } = await setup();

test('M2 a pin the registry answers differently is refused, with and without --approved, sync or not (the manifest and npm\'s answers)', async () => {
  const I = await instance('m2-manifest');
  const bin = scratch('view-npm');
  fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}\nconst a = process.argv.slice(2);\nconst r = require('node:child_process').spawnSync(${JSON.stringify(path.join(I.reg.bin, 'npm'))}, a, { encoding: 'utf8' });\nlet out = r.stdout ?? '';\nconst how = process.env.DT_VIEW;\nif (a[0] === 'view' && r.status === 0 && how) {\n  if (/^E[A-Z0-9_]+$/.test(how)) { process.stderr.write('npm error code ' + how + '\\nnpm error request failed\\n'); process.exit(1); }\n  const m = JSON.parse(out);\n  if (how === 'empty') process.exit(0);\n  if (how === 'dependencies') m.dependencies = { 'left-pad': '1.3.0' };\n  if (how === 'name') m.name = '@someone/devteam';\n  if (how === 'no-layout') delete m.devteam;\n  if (how === 'layout-2') m.devteam = { layout: 2 };\n  out = JSON.stringify(m);\n}\nprocess.stdout.write(out); process.stderr.write(r.stderr ?? ''); process.exit(r.status ?? 1);\n`, { mode: 0o755 });
  const q = I.answered();
  for (const [how, why] of [['dependencies', /differs from the registry: the package has dependencies \(dependencies\)/], ['name', /differs from the registry: its manifest names @someone\/devteam@0\.101\.0/], ['no-layout', /differs from the registry: its manifest has no devteam\.layout of 1 or 2/], ['layout-2', /differs from the registry: its manifest says layout 2, but v0\.101\.0 lacks the launcher's marker/], ['E401', /differs from the registry: npm view @sanctuarycomputer\/devteam@0\.101\.0 failed \(E401\)/]]) {
    const C = I.pr(`pin-${how.toLowerCase()}`, { pin: '0.101.0', set: 'v0.101.0' });
    const r = I.dt([...C.args, '--approved', q, '--dry-run'], { PATH: `${bin}${path.delimiter}${I.env.PATH}`, DT_VIEW: how });
    assert.notEqual(r.status, 0, `M2 ${how}: refused (${r.out})`);
    assert.match(r.out, why, `M2 ${how}: refused naming why`);
  }
  // npm view answers nothing for a version the package doesn't list (task-1 T1-5): unpublished, not refused
  const E = I.pr('pin-empty', { pin: '0.101.0', set: 'v0.101.0' });
  const er = I.dt([...E.args, '--approved', q, '--dry-run'], { PATH: `${bin}${path.delimiter}${I.env.PATH}`, DT_VIEW: 'empty' });
  assert.equal(er.status, 0, `M2 empty answer: a layout-1 skip (${er.out})`);
  assert.match(er.stderr, /pin: can't verify @sanctuarycomputer\/devteam@0\.101\.0 \(unpublished\)/, 'M2 empty answer: unpublished');
  assert.equal(g(['for-each-ref', 'refs/devteam-pin'], I.root), '', 'M2 the tag refs are removed after each check');
  // a socket fault npm names (EPROTO, ENETDOWN): no answer came, so a layout-1 pin goes on, never refused
  for (const how of ['EPROTO', 'ENETDOWN']) {
    const C = I.pr(`pin-${how.toLowerCase()}`, { pin: '0.101.0', set: 'v0.101.0' });
    const r = I.dt([...C.args, '--approved', q, '--dry-run'], { PATH: `${bin}${path.delimiter}${I.env.PATH}`, DT_VIEW: how });
    assert.equal(r.status, 0, `M2 ${how}: unreachable, not refused (${r.out})`);
    assert.match(r.stderr, /pin: can't verify @sanctuarycomputer\/devteam@0\.101\.0 \(unreachable\)/, `M2 ${how}: said unreachable`);
  }
});

test('M7 the pair is exempt from the sync checks and only the pair: another change still needs the answer', async () => {
  const I = await instance('m7');
  const S = sync(I, 'v0.101.0', { edit: (w) => fs.appendFileSync(path.join(w, 'docs/devteam/process/worker.md'), '\nNot upstream.\n') });
  const r = I.dt([...S.args, '--dry-run']);
  assert.notEqual(r.status, 0, 'M7 refused');
  assert.match(r.out, /covers only a whole newer release: its kit files aren't exactly what upstream changed from v0\.100\.0 to v0\.101\.0; extra docs\/devteam\/process\/worker\.md\. The owner's answer is needed/, 'M7 the other file is named, the pair is not');
  assert.doesNotMatch(r.out.split('\n').find((l) => l.includes('covers only a whole newer release')), /package(-lock)?\.json/, "M7 the sync check doesn't name the pair");
  // the same files as the release, one of them not upstream's byte for byte: the verbatim check names it, and only it
  const J = await instance('m7-bytes');
  const B = sync(J, 'v0.101.0', { edit: (w) => fs.appendFileSync(path.join(w, 'docs/devteam/governance/quality.md'), 'x') });
  const b = J.dt([...B.args, '--dry-run']);
  assert.notEqual(b.status, 0, 'M7 a changed byte: refused');
  const line = b.out.split('\n').find((l) => l.includes('copied verbatim from upstream')) ?? '';
  assert.match(line, /standing approval covers only files copied verbatim from upstream v0\.101\.0; these differ: docs\/devteam\/governance\/quality\.md\. The owner's answer is needed/, 'M7 a changed byte: the file is named');
  assert.doesNotMatch(line, /package(-lock)?\.json/, "M7 a changed byte: the verbatim check doesn't name the pair");
});
