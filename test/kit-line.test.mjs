// kit-line@1 (kit-1779): a test edits the kit by a line of its text, in the one script that holds it, wherever
// the kit keeps it: the single devteam.mjs at the source, the modules under scripts/lib/ in the package.
// K1 to K13, as in the ticket's spec (K10 to K13: final-1 F1 and final-2 F1, a write never leaves the copy under test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SINGLE, editKit, editKitAll, kitCode, kitEntry, kitFileOf, kitNames, kitScript, singleScript } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const LAUNCHER = '// devteam-launcher: kit-package@1';
// A kit folder of the test's own: scripts/<file> for each entry, text as given.
function kitOf(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-kit-line-'));
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, 'scripts', f)), { recursive: true }); fs.writeFileSync(path.join(d, 'scripts', f), t); }
  return d;
}
const gone = (d) => fs.rmSync(d, { recursive: true, force: true });
const read = (d, f) => cliRead(fs.readFileSync, fs, path.join(d, 'scripts', f), 'utf8');

test('K1 the kit\'s scripts are every .mjs under scripts/, by path, in name order; no dot folder, no node_modules, no other file', () => {
  const d = kitOf({ 'devteam.mjs': '', 'cli.mjs': '', 'lib/b.mjs': '', 'lib/a/c.mjs': '', 'lib/x.json': '', '.kit/y.mjs': '', 'node_modules/z.mjs': '' });
  try { assert.deepEqual(kitCode(d), ['scripts/cli.mjs', 'scripts/devteam.mjs', 'scripts/lib/a/c.mjs', 'scripts/lib/b.mjs']); } finally { gone(d); }
});

test('K2 the one script that holds the text is edited, at the source (devteam.mjs) and in the package (a module)', () => {
  for (const [name, files, at] of [
    ['the source', { 'devteam.mjs': '#!/usr/bin/env node\nconst A = 1;\nfunction cmdPackage() {\n  go();\n}\n' }, 'devteam.mjs'],
    ['the package', { 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\n`, 'cli.mjs': 'import "./lib/package.mjs";\n', 'lib/package.mjs': 'export function cmdPackage() {\n  go();\n}\n', 'lib/state.mjs': 'export const A = 1;\n' }, 'lib/package.mjs'],
  ]) {
    const d = kitOf(files);
    try {
      const before = Object.fromEntries(Object.keys(files).map((f) => [f, read(d, f)]));
      assert.equal(kitFileOf(d, 'function cmdPackage() {\n'), path.join(d, 'scripts', at), `K2 ${name}: found in ${at}`);
      assert.equal(editKit(d, 'function cmdPackage() {\n', 'function cmdPackage() {\n  probe();\n'), path.join(d, 'scripts', at), `K2 ${name}: edited ${at}`);
      assert.equal(read(d, at), before[at].replace('function cmdPackage() {\n', 'function cmdPackage() {\n  probe();\n'), `K2 ${name}: only that text changed`);
      for (const f of Object.keys(files).filter((f) => f !== at)) assert.equal(read(d, f), before[f], `K2 ${name}: ${f} untouched`);
      // a replacement is taken as written: no $& or $1 patterns
      editKit(d, '  go();\n', '  go("$&$1$$");\n');
      assert.match(read(d, at), /go\("\$&\$1\$\$"\);/, `K2 ${name}: the new text as written`);
    } finally { gone(d); }
  }
});

test('K3 no script holds the text: it fails naming the text, and nothing is written', () => {
  const d = kitOf({ 'devteam.mjs': 'const A = 1;\n', 'lib/a.mjs': 'const B = 2;\n' });
  try {
    assert.throws(() => editKit(d, 'const C = 3;', 'x'), (e) => e instanceof assert.AssertionError && /the kit has "const C = 3;"/.test(e.message), 'K3 fails, naming the text');
    assert.deepEqual([read(d, 'devteam.mjs'), read(d, 'lib/a.mjs')], ['const A = 1;\n', 'const B = 2;\n'], 'K3 nothing written');
  } finally { gone(d); }
});

test('K4 two scripts hold the text, or one holds it twice: it fails naming each, and nothing is written', () => {
  const d = kitOf({ 'devteam.mjs': 'alpha: true,\n', 'lib/state.mjs': 'alpha: true,\n', 'lib/twice.mjs': 'beta: 1,\nbeta: 1,\n' });
  try {
    assert.throws(() => editKit(d, 'alpha: true,', 'alpha: false,'), (e) => e instanceof assert.AssertionError && /once, not in scripts\/devteam\.mjs \(1\), scripts\/lib\/state\.mjs \(1\)/.test(e.message), 'K4 two files: both named');
    assert.throws(() => editKit(d, 'beta: 1,', 'beta: 2,'), (e) => e instanceof assert.AssertionError && /once, not in scripts\/lib\/twice\.mjs \(2\)/.test(e.message), 'K4 one file, twice: named with its count');
    assert.deepEqual([read(d, 'devteam.mjs'), read(d, 'lib/state.mjs'), read(d, 'lib/twice.mjs')], ['alpha: true,\n', 'alpha: true,\n', 'beta: 1,\nbeta: 1,\n'], 'K4 nothing written');
    assert.throws(() => kitFileOf(d, '   '), /not empty/, 'K4 an empty text is refused');
    const long = `alpha: true,${'x'.repeat(200)}`;
    assert.throws(() => kitFileOf(d, long), (e) => e.message === `the kit has ${JSON.stringify(long.slice(0, 100))}`, 'K4 the text in a message is cut to 100 characters');
  } finally { gone(d); }
});

test('K5 kitNames reads every script: a name in a module counts, a name in no script does not', () => {
  const d = kitOf({ 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\n`, 'lib/hub.mjs': 'on = s?.alpha !== false;\n' });
  try {
    assert.equal(kitNames(d, /\balpha\b/), true, 'K5 found in a module');
    assert.equal(kitNames(d, /\bfresh_knob\b/), false, 'K5 not named anywhere');
  } finally { gone(d); }
});

test('K6 singleScript makes a launcher kit\'s devteam.mjs a file that only imports cli.mjs, with no marker, and leaves any other kit alone', () => {
  const pkg = kitOf({ 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n`, 'cli.mjs': '#!/usr/bin/env node\nimport "./lib/a.mjs";\n', 'lib/a.mjs': '' });
  const src = kitOf({ 'devteam.mjs': '#!/usr/bin/env node\n// the single file\n' });
  const bare = kitOf({ 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n` });
  try {
    assert.equal(singleScript(bare), false, 'K6 a launcher with no cli.mjs is left');
    assert.equal(read(bare, 'devteam.mjs'), `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n`, 'K6 the bare launcher byte for byte');
    assert.equal(singleScript(src), false, 'K6 the single file is left');
    assert.equal(read(src, 'devteam.mjs'), '#!/usr/bin/env node\n// the single file\n', 'K6 byte for byte');
    assert.equal(singleScript(pkg), true, 'K6 the launcher replaced');
    assert.equal(read(pkg, 'devteam.mjs'), SINGLE, 'K6 devteam.mjs imports cli.mjs');
    assert.match(SINGLE, /^#!\/usr\/bin\/env node\n\/\/ [^\n]*\nimport '\.\/cli\.mjs';\n$/, 'K6 three lines: no marker on line 2');
    assert.notEqual(SINGLE.split('\n')[1], LAUNCHER, 'K6 not the marker');
    assert.equal(read(pkg, 'cli.mjs'), '#!/usr/bin/env node\nimport "./lib/a.mjs";\n', 'K6 cli.mjs untouched');
    assert.equal(singleScript(pkg), false, 'K6 a second call changes nothing');
  } finally { gone(pkg); gone(src); gone(bare); }
});

test('K7 kitScript: a process\'s script is the kit\'s command as devteam.mjs or as cli.mjs, by real path; any other file is not', () => {
  const d = kitOf({ 'devteam.mjs': '', 'cli.mjs': '', 'lib/a.mjs': '' });
  const other = kitOf({ 'devteam.mjs': '' });
  try {
    const link = path.join(d, 'via');
    fs.symlinkSync(path.join(d, 'scripts'), link);
    assert.equal(kitScript(d, path.join(d, 'scripts', 'devteam.mjs')), true, 'K7 devteam.mjs');
    assert.equal(kitScript(d, path.join(d, 'scripts', 'cli.mjs')), true, 'K7 cli.mjs');
    assert.equal(kitScript(d, path.join(link, 'cli.mjs')), true, 'K7 through a link');
    assert.equal(kitScript(d, path.join(d, 'scripts', 'lib', 'a.mjs')), false, 'K7 a module is not the command');
    assert.equal(kitScript(d, path.join(other, 'scripts', 'devteam.mjs')), false, "K7 another kit's devteam.mjs is not");
    assert.equal(kitScript(d, path.join(d, 'scripts', 'gone.mjs')), false, 'K7 a missing file is not');
    assert.equal(kitScript(d, undefined), false, 'K7 no argv[1] is not');
  } finally { gone(d); gone(other); }
});

test('K8 kitEntry: cli.mjs where devteam.mjs is the launcher, else devteam.mjs', () => {
  const pkg = kitOf({ 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\n`, 'cli.mjs': '' });
  const src = kitOf({ 'devteam.mjs': '#!/usr/bin/env node\n// the single file\n', 'cli.mjs': '' });
  try {
    assert.equal(kitEntry(pkg), path.join(pkg, 'scripts', 'cli.mjs'), 'K8 the package: cli.mjs');
    assert.equal(kitEntry(src), path.join(src, 'scripts', 'devteam.mjs'), 'K8 the single file: devteam.mjs');
  } finally { gone(pkg); gone(src); }
});

test('K9 editKitAll: each pair in turn, in the text the pairs before it left; a pair not found writes nothing at all', () => {
  const d = kitOf({ 'devteam.mjs': '#!/usr/bin/env node\n', 'lib/state.mjs': 'export const D = {\n  alpha: true,\n};\n', 'lib/settings.mjs': 'export const O = {\n};\n' });
  try {
    const before = ['devteam.mjs', 'lib/state.mjs', 'lib/settings.mjs'].map((f) => read(d, f));
    assert.throws(() => editKitAll(d, [['  alpha: true,\n', '  alpha: false,\n'], ['no such line', 'x']]), /the kit has "no such line"/, 'K9 the second pair is not found');
    assert.deepEqual(['devteam.mjs', 'lib/state.mjs', 'lib/settings.mjs'].map((f) => read(d, f)), before, 'K9 nothing written, not even the first pair');
    const done = editKitAll(d, [['  alpha: true,\n', '  alpha: true,\n  knob: null,\n'], ['  knob: null,\n', '  knob: 5,\n'], ['export const O = {\n', 'export const O = {\n  knob: 1,\n']]);
    assert.deepEqual(done, [path.join(d, 'scripts/lib/state.mjs'), path.join(d, 'scripts/lib/state.mjs'), path.join(d, 'scripts/lib/settings.mjs')], 'K9 each pair\'s file, in order');
    assert.equal(read(d, 'lib/state.mjs'), 'export const D = {\n  alpha: true,\n  knob: 5,\n};\n', 'K9 a later pair sees what an earlier one wrote');
    assert.equal(read(d, 'lib/settings.mjs'), 'export const O = {\n  knob: 1,\n};\n', 'K9 and two files in one call');
    const after = ['devteam.mjs', 'lib/state.mjs', 'lib/settings.mjs'].map((f) => read(d, f));
    assert.deepEqual(editKitAll(d, []), [], 'K9 no pairs: nothing to return');
    assert.deepEqual(['devteam.mjs', 'lib/state.mjs', 'lib/settings.mjs'].map((f) => read(d, f)), after, 'K9 no pairs: nothing written');
  } finally { gone(d); }
});

test('K10 a symbolic link under scripts/ is no script of the kit: not listed, not edited, and the file it points at is untouched', () => {
  const d = kitOf({ 'devteam.mjs': 'const A = 1;\n' });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-kit-line-out-'));
  try {
    fs.writeFileSync(path.join(out, 'outside.mjs'), 'const OUTSIDE = 1;\n');
    fs.symlinkSync(path.join(out, 'outside.mjs'), path.join(d, 'scripts', 'link.mjs'));
    assert.deepEqual(kitCode(d), ['scripts/devteam.mjs'], 'K10 the link is not listed');
    assert.throws(() => editKit(d, 'const OUTSIDE = 1;', 'const OUTSIDE = 2;'), /the kit has "const OUTSIDE = 1;"/, "K10 its text is not the kit's");
    assert.equal(cliRead(fs.readFileSync, fs, path.join(out, 'outside.mjs'), 'utf8'), 'const OUTSIDE = 1;\n', 'K10 the outside file is untouched');
  } finally { gone(d); gone(out); }
});

test('K11 a script whose real path is outside kitDir (scripts/ itself a link) is refused, and nothing is written', () => {
  const out = kitOf({ 'devteam.mjs': 'const A = 1;\n' });
  const pkg = kitOf({ 'devteam.mjs': `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n`, 'cli.mjs': '' });
  const viaLink = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-kit-line-'));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-kit-line-'));
  try {
    fs.symlinkSync(path.join(out, 'scripts'), path.join(d, 'scripts'));
    assert.throws(() => editKit(d, 'const A = 1;', 'const A = 2;'), (e) => e instanceof assert.AssertionError && /scripts\/devteam\.mjs is outside the kit/.test(e.message), 'K11 refused: outside the kit');
    assert.equal(read(out, 'devteam.mjs'), 'const A = 1;\n', 'K11 nothing written');
    // singleScript too: a launcher kit whose devteam.mjs is a link out of the copy
    fs.mkdirSync(path.join(viaLink, 'scripts'));
    fs.symlinkSync(path.join(pkg, 'scripts', 'devteam.mjs'), path.join(viaLink, 'scripts', 'devteam.mjs'));
    fs.writeFileSync(path.join(viaLink, 'scripts', 'cli.mjs'), '');
    assert.throws(() => singleScript(viaLink), (e) => e instanceof assert.AssertionError && /scripts\/devteam\.mjs is outside the kit/.test(e.message), 'K11 singleScript refused: outside the kit');
    assert.equal(read(pkg, 'devteam.mjs'), `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n`, 'K11 singleScript wrote nothing');
  } finally { gone(d); gone(out); gone(pkg); gone(viaLink); }
});

test("K12 the checkout's own kit is refused by every writer, before anything is read or written", () => {
  // the checkout's kit as kit-line.mjs finds it: ../docs/devteam from test/. The text is one no script holds,
  // so a missing guard fails on the message (the kit has …) and never writes the checkout.
  const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam');
  const refused = (e) => e instanceof assert.AssertionError && /is the checkout's own kit; edit a copy/.test(e.message);
  assert.throws(() => editKit(own, 'kit-line K12: no script holds this', 'x'), refused, 'K12 editKit refuses the checkout');
  assert.throws(() => editKitAll(own, [['kit-line K12: no script holds this', 'x']]), refused, 'K12 editKitAll refuses the checkout');
  // singleScript writes only a launcher kit with cli.mjs (a split tree's), so it is called only where a lost guard
  // could not write: at the source; in a tree the editKit lines above, through the same copyOf, are the check
  const entry = path.join(own, 'scripts', 'devteam.mjs');
  const launcher = fs.existsSync(entry) && cliRead(fs.readFileSync, fs, entry, 'utf8').split('\n')[1] === LAUNCHER;
  if (!launcher) assert.throws(() => singleScript(own), refused, 'K12 singleScript refuses the checkout');
  assert.throws(() => editKit(path.join(own, 'scripts', '..'), 'kit-line K12: no script holds this', 'x'), refused, 'K12 by another spelling of the path');
});

test('K13 a script with a second hard link is refused by every writer, and the file it shares is untouched', () => {
  const pkg = `#!/usr/bin/env node\n${LAUNCHER}\nlaunch();\n`;
  const out = kitOf({ 'hard.mjs': 'const HARD = 1;\n', 'devteam.mjs': pkg });
  const d = kitOf({ 'cli.mjs': 'const A = 1;\n', 'lib/a.mjs': 'const B = 1;\n' });
  const refused = (f) => (e) => e instanceof assert.AssertionError && e.message.startsWith(`kit-line: ${f} has 2 hard links`);
  try {
    fs.linkSync(path.join(out, 'scripts', 'hard.mjs'), path.join(d, 'scripts', 'lib', 'hard.mjs'));
    fs.linkSync(path.join(out, 'scripts', 'devteam.mjs'), path.join(d, 'scripts', 'devteam.mjs'));
    assert.throws(() => editKit(d, 'const HARD = 1;', 'const HARD = 2;'), refused('scripts/lib/hard.mjs'), 'K13 editKit refused: a hard link');
    assert.throws(() => editKitAll(d, [['const A = 1;', 'const A = 2;'], ['const HARD = 1;', 'const HARD = 2;']]), refused('scripts/lib/hard.mjs'), 'K13 editKitAll refused: a hard link');
    assert.equal(read(d, 'cli.mjs'), 'const A = 1;\n', 'K13 the pair before it is not written');
    assert.throws(() => singleScript(d), refused('scripts/devteam.mjs'), 'K13 singleScript refused: a hard link');
    assert.deepEqual([read(out, 'hard.mjs'), read(out, 'devteam.mjs')], ['const HARD = 1;\n', pkg], 'K13 the shared files are untouched');
    editKit(d, 'const B = 1;', 'const B = 2;');
    assert.equal(read(d, 'lib/a.mjs'), 'const B = 2;\n', 'K13 a script of its own beside them is still edited');
  } finally { gone(d); gone(out); }
});
