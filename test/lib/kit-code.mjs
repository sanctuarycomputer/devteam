// kit-code@1 (kit-1781): the kit's own code, taken by name from the script that holds it. The kit is one script
// (scripts/devteam.mjs) at the source, and a launcher, an entry (scripts/cli.mjs) and modules (scripts/lib/) in
// the package, so a test that runs or reads a piece of the kit names the declaration, never its file, a section
// comment or its place. kitDir is a kit folder (the checkout's docs/devteam, a fixture's, or a copy of one).
//   declIn(text, name)            the declaration of name in text, at column 0: from its first line to its last, as
//                                 written but for a leading `export `. Fails when text declares it never or twice
//   innerDecl(text, name)         the same for a declaration inside another (indented), with its own indent
//   kitDecl(kitDir, name)         declIn over every script of the kit: { file, text }, file under kitDir. Fails when no
//                                 script declares name, or two do, naming them
//   kitDecls(kitDir, names)       the texts of several, joined in the order given; a RegExp in names takes every
//                                 declaration it matches, in their order, and fails when it matches none or a name two scripts declare
//   kitFns(kitDir, names, scope)  those declarations run in a fresh vm context holding scope alone, returned by name:
//                                 a piece that reaches for anything else throws, naming it. also: more to declare
//                                 for them, not returned
//   kitInner(kitDir, name)        innerDecl over every script of the kit: { file, text }
//   textFns(text, names, scope, also)  kitFns over one text (a page's script) instead of a kit
//   kitProbe(kitDir, file, { names, body })
//                                 writes scripts/<file>: a script that starts the kit as its command does, then runs
//                                 body (statements) in place of the command, with names, fs and path in scope. One probe a kit:
//                                 at the source it is a second copy of the script, which every later look-up would find.
//                                 Refuses a script that is there, and a path that, past every link, is in the checkout's
//                                 own kit or outside kitDir
//   copyWithImports(root, rel, to)  copies root/rel to to/rel with every file it imports by a relative path, and what
//                                 those import; fails naming the importer and the import when one is missing. Not followed:
//                                 a dynamic import, one after a comment on its line, one with a comment before its `from`,
//                                 and a list whose comment holds a `}`
// A declaration ends at the first line that ends in `;` or `}` (a comment may follow), where the next line with
// text is indented no deeper than the declaration, and the text so far parses. One that would run on into the next
// declaration is refused: a block comment after it, no `;`, or a deeper comment under it. Two limits: it is cut at a `}`
// whose statement goes on with `.x` on the next line at its own indent, and one with an `await` of its own never parses
// as a script, so it is refused, after a slow read of all the text under it. Not refused, and taken as one: a second
// declaration on the declaration's own last line, one at a deeper indent, and a statement that is not a declaration
// after one with no `;`. A statement that declares several
// (`const A = 1, B = 2;`) is found by its first name, and holds them all. One declared bare (`let A;`) at column 0 and given
// its value by one statement there is `let A = …;`: the package fills some names in at its start.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { kitCode, kitEntry, kitFileOf } from './kit-line.mjs';

const OWN = fileURLToPath(new URL('../../docs/devteam', import.meta.url));
const KEYWORD = '(?:async )?(?:function\\*?|const|let|class)';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// import.meta is a module's alone: a script with it doesn't parse, whole or not
const parses = (text) => { try { new vm.Script(text.replaceAll('import.meta', 'importMeta')); return true; } catch { return false; } };

// the statement that starts at line i, whole, its first line given as first
function statement(lines, i, first, indent, name) {
  const ends = (j) => {
    let k = j + 1;
    while (k < lines.length && !lines[k].trim()) k++;
    return /[;}]\s*(?:\/\/.*)?$/.test(j === i ? first : lines[j]) && (k >= lines.length || /^[ \t]*/.exec(lines[k])[0].length <= indent.length);
  };
  const upTo = (j) => [first, ...lines.slice(i + 1, j + 1)].join('\n');
  const next = new RegExp(`^${indent}(?:export )?${KEYWORD}(?![\\w$])`);
  let end = i, body = first;
  while (!(ends(end) && parses(body = upTo(end)))) {
    assert.ok(++end < lines.length, `kit-code: the end of ${name} is not found`);
    // whole before this line, so this one is not inside it: two declarations, not one
    assert.ok(!(next.test(lines[end]) && parses(upTo(end - 1))), `kit-code: the end of ${name} is not found before the next declaration`);
  }
  return body;
}
// every declaration at an indent the pattern takes, whose name want takes: [{ name, text }], in their order
function declsIn(text, name, indent, want = () => true) {
  const lines = text.split('\n');
  const head = new RegExp(`^(${indent})(?:export )?(${KEYWORD}) (${name})(?![\\w$])`);
  const out = [];
  lines.forEach((l, i) => {
    const m = head.exec(l);
    if (!m || !want(m[3])) return;
    const first = l.slice(m[1].length).replace(/^export /, '');
    // the package declares what its start fills in as `export let X;`, and gives it its value in one place
    const given = !m[1] && first === `let ${m[3]};` ? lines.flatMap((x, j) => (x.startsWith(`${m[3]} = `) ? [j] : [])) : [];
    const at = given.length === 1 ? given[0] : i;
    out.push({ name: m[3], text: statement(lines, at, at === i ? first : `let ${lines[at]}`, m[1], m[3]) });
  });
  return out;
}
const once = (found, name, where) => { assert.equal(found.length, 1, `kit-code: ${name} is declared once in ${where}, not ${found.length} times`); return found[0].text; };

export const declIn = (text, name, where = 'the text') => once(declsIn(text, esc(name), ''), name, where);
export const innerDecl = (text, name, where = 'the text') => once(declsIn(text, esc(name), '[ \\t]+'), name, where);

const scripts = (kitDir) => kitCode(kitDir).map((file) => ({ file, text: fs.readFileSync(path.join(kitDir, file), 'utf8') }));
function holderOf(all, name, indent = '') {
  const held = all.flatMap(({ file, text }) => (text.includes(name) ? declsIn(text, esc(name), indent).map((d) => ({ file, text: d.text })) : []));
  assert.ok(held.length, `kit-code: no script of the kit declares ${name}`);
  assert.equal(held.length, 1, `kit-code: the kit declares ${name} once, not in ${held.map((h) => h.file).join(', ')}`);
  return held[0];
}
export const kitDecl = (kitDir, name) => holderOf(scripts(kitDir), name);
export const kitInner = (kitDir, name) => holderOf(scripts(kitDir), name, '[ \\t]+');

export const kitDecls = (kitDir, names) => declsOf(scripts(kitDir), names);
function declsOf(all, names) {
  const seen = new Set();
  return names.flatMap((n) => {
    if (typeof n === 'string') return [{ name: n, text: holderOf(all, n).text }];
    const got = all.flatMap(({ file, text }) => declsIn(text, '[A-Za-z_$][\\w$]*', '', (d) => n.test(d)).map((d) => ({ ...d, file })));
    for (const d of got) {
      const held = got.filter((x) => x.name === d.name);
      assert.equal(held.length, 1, `kit-code: the kit declares ${d.name} once, not in ${held.map((h) => h.file).join(', ')}`);
    }
    assert.ok(got.length, `kit-code: no script of the kit declares a name matching ${n}`);
    return got;
  }).filter((d) => !seen.has(d.name) && seen.add(d.name)).map((d) => d.text).join('\n');
}

export function kitFns(kitDir, names, scope = {}, also = []) {
  return fnsOf(scripts(kitDir), names, scope, also);
}
export const textFns = (text, names, scope = {}, also = []) => fnsOf([{ file: 'the text', text }], names, scope, also);
const fnsOf = (all, names, scope, also) => vm.runInContext(`${declsOf(all, [...also, ...names])}\n;({ ${names.join(', ')} })`, vm.createContext(scope));

// the first statement of the kit's dispatch: the command given, or help
const DISPATCH = "if (!command || command === 'help' || command === '--help') out(HELP);";
const within = (dir, p) => p.startsWith(dir + path.sep);
export function kitProbe(kitDir, file, { names, body }) {
  const at = path.join(kitDir, 'scripts', file);
  // where the write lands, past every link
  const real = path.join(fs.realpathSync(path.dirname(at)), path.basename(at));
  assert.ok(!within(fs.realpathSync(OWN), real), `kit-code: scripts/${file} of ${kitDir} is in the checkout's own kit; probe a copy`);
  assert.ok(within(fs.realpathSync(kitDir), real), `kit-code: scripts/${file} is outside ${kitDir}`);
  assert.ok(!fs.lstatSync(at, { throwIfNoEntry: false }), `kit-code: scripts/${file} is there already`);
  const all = scripts(kitDir);
  const held = names.map((n) => [n, holderOf(all, n).file]);
  if (path.basename(kitEntry(kitDir)) === 'cli.mjs') {
    // the package: what cli.mjs starts, then each name from the module that exports it
    const from = (n, f) => `const { ${n} } = await import('./${path.posix.relative('scripts', f)}');\nif (${n} === undefined) throw new Error('${f} does not export ${n}');`;
    fs.writeFileSync(at, `import fs from 'node:fs';\nimport path from 'node:path';\nconst { init } = await import('./lib/state.mjs');\nawait init();\n${held.map(([n, f]) => from(n, f)).join('\n')}\n{\n${body}\n}\n`);
  } else {
    const text = fs.readFileSync(kitFileOf(kitDir, DISPATCH), 'utf8');
    fs.writeFileSync(at, text.replace(DISPATCH, () => `if (true) {\n${body}\n} else ${DISPATCH}`));
  }
  return at;
}

// a static import or re-export of a relative path: `import './a.mjs'`, or a list of names, `from` and the path
const IMPORTS = /(?:^|;)[ \t]*(?:import\s*|(?:import|export)\b(?:[\w$*\s,]|\{[^}]*\})+?\bfrom\s*)(['"])(\.{1,2}\/[^'"]+)\1/gm;
export function copyWithImports(root, rel, to) {
  const copied = [];
  const take = (f, by) => {
    if (copied.includes(f)) return;
    const src = path.join(root, f), dst = path.join(to, f);
    assert.ok(!f.startsWith('..'), `kit-code: ${by} imports ${f}, outside ${root}`);
    assert.ok(fs.existsSync(src), `kit-code: ${by} imports ${f}, which is not there`);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    copied.push(f);
    if (!/\.m?js$/.test(f)) return;
    for (const m of fs.readFileSync(src, 'utf8').matchAll(IMPORTS)) take(path.posix.join(path.posix.dirname(f), m[2]), f);
  };
  take(rel, 'the test');
  return copied;
}
