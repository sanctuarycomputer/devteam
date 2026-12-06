import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { DT, SUP, partsProject } from './lib/kit-1205-validate-parts.mjs';

test('validate: a mostly serial graph warns, and names the links that only serialize whole-file touches of a split file', () => {
  const F = partsProject('parts-serial', [DT]);
  try {
    const serial = () => F.validate().split('\n').filter((l) => l.includes('mostly serial'));
    const ids = Array.from({ length: 9 }, (_, i) => `app-${String(i + 41)}-step`);
    ids.forEach((id, i) => F.ticket(id, [DT], { depends_on: i ? [ids[i - 1]] : [] }));
    let w = serial();
    assert.equal(w.length, 1, w.join(' | '));
    assert.match(w[0], /^warning: the unmerged ticket graph is mostly serial: its longest dependency chain is 9 tickets deep \(app-41-step … app-49-step\)/);
    assert.match(w[0], /8 of its 8 links only serialize whole-file touches of a file split_files lists, e\.g\. app-42-step on app-41-step \(docs\/devteam\/scripts\/devteam\.mjs\); app-43-step on app-42-step/);
    assert.match(w[0], /name the parts each changes \(path#name\) and drop the dependencies that only serialize/);
    assert.doesNotMatch(F.validate(), /^error: .*mostly serial/m, 'a warning, never an error');
    // the same chain over a file split_files doesn't list: still serial, with no parts hint
    for (const id of ids) F.touches(id, ['app/shared.txt']);
    w = serial();
    assert.equal(w.length, 1);
    assert.doesNotMatch(w[0], /split_files/);
    assert.match(w[0], /find dependencies a contract ticket or a split could break/);
    // named parts and no serializing dependencies: wide, so no warning
    ids.forEach((id) => F.ok(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ touches: [`${DT}#+part${id.replace(/-/g, '')}`], depends_on: [] })], SUP));
    assert.deepEqual(serial(), []);
    // a short chain is not serial
    ids.slice(1, 5).forEach((id, i) => F.ok(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ depends_on: [ids[i]] })], SUP));
    assert.deepEqual(serial(), []);
  } finally { F.done(); }
});

test('validate: a deep chain beside enough ready tickets is not serial, and named parts that really overlap are not a serializing link', () => {
  const F = partsProject('parts-serial-wide', [DT]);
  try {
    const serial = () => F.validate().split('\n').filter((l) => l.includes('mostly serial'));
    const ids = Array.from({ length: 9 }, (_, i) => `app-${String(i + 41)}-step`);
    ids.forEach((id, i) => F.ticket(id, [DT], { depends_on: i ? [ids[i - 1]] : [] }));
    // 9 deep, 2 ready (app-41 and one free ticket): 9 >= 4 x 2, still serial
    F.ticket('app-61-free', ['app/free-1.txt']);
    let w = serial();
    assert.equal(w.length, 1, w.join(' | '));
    assert.match(w[0], /9 tickets deep .* while 2 of 10 are ready/);
    // 3 ready: 9 < 4 x 3, wide enough, no warning
    F.ticket('app-62-free', ['app/free-2.txt']);
    assert.deepEqual(serial(), []);
    // a dependency that has merged, or been superseded, doesn't hold a ticket back: the three are still ready
    F.ticket('app-30-merged', ['app/merged.txt']);
    F.g(['commit', '-q', '--allow-empty', '-m', 'app-30-merged: work'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    F.ticket('app-31-old', ['app/old.txt'], { superseded_by: 'app-30-merged' });
    for (const id of ['app-41-step', 'app-61-free', 'app-62-free']) F.ok(F.old, ['ticket', 'set', id, '--json', JSON.stringify({ depends_on: ['app-30-merged', 'app-31-old'] })], SUP);
    assert.deepEqual(serial(), [], 'merged and superseded dependencies leave the width at 3');
    F.ok(F.old, ['ticket', 'set', 'app-62-free', '--json', JSON.stringify({ depends_on: ['app-61-free'] })], SUP);
    assert.equal(serial().length, 1, 'back to 2 ready: serial again');
    // every link names the same part on both sides: they really overlap, so none only serializes
    for (const id of ids) F.touches(id, [`${DT}#cmdReady`]);
    w = serial();
    assert.equal(w.length, 1, w.join(' | '));
    assert.doesNotMatch(w[0], /only serialize/);
    assert.match(w[0], /find dependencies a contract ticket or a split could break/);
  } finally { F.done(); }
});

test('validate --plan: a done-when quoting text a test at main asserts warns when the test is outside the ticket\'s touches', () => {
  const F = partsProject('parts-tests-outside', []);
  try {
    fs.mkdirSync(path.join(F.old, 'test'), { recursive: true });
    fs.mkdirSync(path.join(F.old, 'app'), { recursive: true });
    fs.writeFileSync(path.join(F.old, 'app/banner.txt'), 'Saving changes\n');
    // the command line sits in a test file too, so only the command exclusion keeps it out; and text
    // a regex or a leading - would misread, for the fixed-string grep
    fs.writeFileSync(path.join(F.old, 'test/banner.test.mjs'), "assert.match(page, /Saving changes/);\n// run: node test/run.mjs test/banner.test.mjs\nassert.ok(page.includes('Saved (1) [ok]*'));\nassert.ok(argv.includes('--keep-draft'));\nassert.ok(toast === 'Saved it');\n");
    fs.writeFileSync(path.join(F.old, 'docs-note.md'), 'The banner says Saving changes.\n');
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'banner and its test'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    F.ticket('app-51-banner', ['app/banner.txt'], { done_when: ['the banner no longer says "Saving changes" (`node test/run.mjs test/banner.test.mjs` passes)'] });
    const warns = (args = ['--plan', 'chores']) => { const r = F.run(F.old, ['validate', ...args], SUP); return `${r.out}\n${r.err}`.split('\n').filter((l) => l.includes('app-51-banner: its done-whens quote')); };
    const w = warns();
    assert.equal(w.length, 1, w.join(' | '));
    assert.match(w[0], /^warning: app-51-banner: its done-whens quote text that tests at main assert, in files its touches don't cover: "Saving changes" in test\/banner\.test\.mjs\. If the ticket changes that text, add those tests to its touches \(D4\)$/);
    assert.doesNotMatch(w[0], /docs-note\.md/, 'only test files count');
    assert.doesNotMatch(w[0], /node test\/run/, 'a command line is not a quote');
    assert.deepEqual(warns([]), [], 'off a plan branch and without --plan: not checked');
    // a short quote can't pair with the next one's opening mark; regex characters and a leading -
    // are matched as text; and from a subdirectory the grep still searches the whole repo
    F.ok(F.old, ['ticket', 'set', 'app-51-banner', '--json', JSON.stringify({ done_when: ['the page reads "OK" and the toast says "Saved it"', 'the badge shows `Saved (1) [ok]*`', 'the flag `--keep-draft` is gone'] })], SUP);
    const sub = (() => { const r = spawnSync(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'validate', '--plan', 'chores'], { cwd: path.join(F.old, 'docs/devteam'), env: F.env(SUP), encoding: 'utf8' }); return `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.includes('app-51-banner: its done-whens quote')); })();
    assert.equal(sub.length, 1, sub.join(' | '));
    assert.match(sub[0], /"Saved it" in test\/banner\.test\.mjs/);
    assert.match(sub[0], /"Saved \(1\) \[ok\]\*" in test\/banner\.test\.mjs/);
    assert.match(sub[0], /"--keep-draft" in test\/banner\.test\.mjs/);
    assert.doesNotMatch(sub[0], /"and the toast says"/, 'quotes pair as written');
    F.ok(F.old, ['ticket', 'set', 'app-51-banner', '--json', JSON.stringify({ done_when: ['the banner no longer says "Saving changes" (`node test/run.mjs test/banner.test.mjs` passes)'] })], SUP);
    F.touches('app-51-banner', ['app/banner.txt', 'test/banner.test.mjs']);
    assert.deepEqual(warns(), [], 'the test in its touches: no warning');
    F.touches('app-51-banner', ['app/banner.txt', 'test/']);
    assert.deepEqual(warns(), [], 'a folder covering the test: no warning');
  } finally { F.done(); }
});
