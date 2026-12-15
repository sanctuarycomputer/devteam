// kit-line@1 (kit-1779): a test's edit of the kit's own code, wherever the kit keeps it. The kit is one script
// (scripts/devteam.mjs) at the source, and a launcher, an entry (scripts/cli.mjs) and modules (scripts/lib/) in
// the package, so a test that changes the kit by a line of its text names the text, never the file. kitDir is a
// kit folder (a fixture's docs/devteam, or a copy of one).
//   kitCode(kitDir)             every script of the kit, by its path under kitDir, in name order
//   kitFileOf(kitDir, text)     the one script that holds text, once (its path); fails when none does, when two
//                               do, or when one holds it twice: an edit must never land on the wrong line, nor
//                               a test pass on a kit that no longer has the line it means to change
//   editKit(kitDir, from, to)   from swapped for to in that script; returns its path
//   editKitAll(kitDir, pairs)   each [from, to] in turn, each found as kitFileOf finds it in the text the pairs before it
//                               left; every file is written only once all pairs are found, so a refusal writes nothing
//   kitNames(kitDir, re)        whether any script matches re
//   singleScript(kitDir)        a kit as a release from before the launcher has it, where devteam.mjs is the launcher:
//                               devteam.mjs becomes a file that only imports cli.mjs, so it runs this kit itself and
//                               carries no launcher's marker (a sync to a release with the marker must pin a package;
//                               cli.mjs runs as itself, so its guard knows it as main's kit). Returns whether it
//                               changed anything. The single file at the source is left as it is, and so is a
//                               launcher with no cli.mjs beside it (there is nothing to import)
//   kitEntry(kitDir)            the script that is the kit's own command: cli.mjs where devteam.mjs is the launcher
//                               (which may run another version: main's pinned install), else devteam.mjs
//   kitScript(kitDir, file)     whether file (a process's argv[1]) is the kit's command in kitDir, started as
//                               devteam.mjs or, by the launcher, as cli.mjs
// Every write stays in the copy under test: a symbolic link under scripts/ is no script of the kit, a script whose
// real path is outside kitDir is refused, and so are one with a second hard link (its other name may be outside)
// and the checkout's own kit (this file's ../../docs/devteam).
// Text is matched as written, so name a declaration without the line break before it (in the package it has
// `export ` there), and put new lines after it, not before.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LAUNCHER = '// devteam-launcher: kit-package@1';
const scripts = (kitDir) => path.join(kitDir, 'scripts');
const CHECKOUT_KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'devteam');
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
// kitDir's real path, once it is known not to be the checkout's own kit
function copyOf(kitDir) {
  const at = real(kitDir);
  assert.ok(at !== real(CHECKOUT_KIT), `kit-line: ${kitDir} is the checkout's own kit; edit a copy`);
  return at;
}
// refuses rel (a path under kitDir) when a write to it could leave the copy: its real path is outside root, kitDir's
// real path, or the file has another hard link
function inside(root, kitDir, rel) {
  const at = real(path.join(kitDir, rel));
  assert.ok(at.startsWith(root + path.sep), `kit-line: ${rel} is outside the kit (${at})`);
  const links = fs.statSync(at).nlink;
  assert.ok(links === 1, `kit-line: ${rel} has ${links} hard links, so a write would change its other name too`);
}
export const SINGLE = "#!/usr/bin/env node\n// devteam's command, as a release from before the launcher has it (kit-line@1's singleScript): this kit's own entry\nimport './cli.mjs';\n";

export function kitCode(kitDir) {
  const under = (rel) => fs.readdirSync(path.join(kitDir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = path.posix.join(rel, e.name);
    if (e.isSymbolicLink()) return [];
    if (e.isDirectory()) return e.name.startsWith('.') || e.name === 'node_modules' ? [] : under(r);
    return e.name.endsWith('.mjs') ? [r] : [];
  });
  return under('scripts').sort();
}

// the one file of texts (path -> text) that holds text, once
function holder(texts, text) {
  assert.ok(typeof text === 'string' && text.trim(), 'kit-line: the text to find is not empty');
  const held = [...texts].map(([f, t]) => [f, t.split(text).length - 1]).filter(([, n]) => n);
  const what = JSON.stringify(text.trim().slice(0, 100));
  assert.ok(held.length, `the kit has ${what}`);
  assert.ok(held.length === 1 && held[0][1] === 1, `the kit has ${what} once, not in ${held.map(([f, n]) => `${f} (${n})`).join(', ')}`);
  return held[0][0];
}
const texts = (kitDir) => new Map(kitCode(kitDir).map((f) => [f, fs.readFileSync(path.join(kitDir, f), 'utf8')]));

export const kitFileOf = (kitDir, text) => path.join(kitDir, holder(texts(kitDir), text));

export function editKitAll(kitDir, pairs) {
  const root = copyOf(kitDir), t = texts(kitDir), changed = [];
  for (const [from, to] of pairs) {
    const f = holder(t, from);
    t.set(f, t.get(f).replace(from, () => to));
    inside(root, kitDir, f);
    changed.push(f);
  }
  for (const f of new Set(changed)) fs.writeFileSync(path.join(kitDir, f), t.get(f));
  return changed.map((f) => path.join(kitDir, f));
}

export const editKit = (kitDir, from, to) => editKitAll(kitDir, [[from, to]])[0];

export const kitNames = (kitDir, re) => kitCode(kitDir).some((f) => fs.readFileSync(path.join(kitDir, f), 'utf8').search(re) >= 0);

export function singleScript(kitDir) {
  const root = copyOf(kitDir);
  const f = path.join(scripts(kitDir), 'devteam.mjs');
  if (fs.readFileSync(f, 'utf8').split('\n')[1] !== LAUNCHER || !fs.existsSync(path.join(scripts(kitDir), 'cli.mjs'))) return false;
  inside(root, kitDir, 'scripts/devteam.mjs');
  fs.writeFileSync(f, SINGLE);
  return true;
}

export function kitEntry(kitDir) {
  const f = path.join(scripts(kitDir), 'devteam.mjs');
  return fs.readFileSync(f, 'utf8').split('\n')[1] === LAUNCHER ? path.join(scripts(kitDir), 'cli.mjs') : f;
}

export function kitScript(kitDir, file) {
  const real = (p) => { try { return fs.realpathSync(p); } catch { return null; } };
  const at = typeof file === 'string' ? real(file) : null;
  return at !== null && ['devteam.mjs', 'cli.mjs'].some((n) => real(path.join(scripts(kitDir), n)) === at);
}
