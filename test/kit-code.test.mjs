// kit-code@1 (kit-1781): test/lib/kit-code.mjs takes the kit's code by name from the script that holds it, at the
// source (one devteam.mjs) and in the package (a launcher, cli.mjs and modules), and copies a module with its imports.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { kit } from './lib/kit.mjs';
import { copyWithImports, declIn, innerDecl, kitDecl, kitDecls, kitFns, kitInner, kitProbe, textFns } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dtr-kit-code-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const put = (files, dir = path.join(tmp, `k${++n}`)) => {
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  return dir;
};
const DISPATCH = "if (!command || command === 'help' || command === '--help') out(HELP);";
const GREET = 'function greet(who) {\n  const words = (w) => `hello ${w}`;\n  return words(who);\n}\n';
const BASE = "const command = process.argv[2];\nconst HELP = 'the help';\nconst out = (s) => console.log(s);\n";
// the same small kit, as the source has it and as the package does
const source = (more = '', dir) => put({ 'scripts/devteam.mjs': `#!/usr/bin/env node\nimport fs from 'node:fs';\n${BASE}${GREET}${more}${DISPATCH}\nelse out('a command');\n` }, dir);
const pack = (more = '') => put({
  'scripts/devteam.mjs': "#!/usr/bin/env node\n// devteam-launcher: kit-package@1\nimport './cli.mjs';\n",
  'scripts/cli.mjs': "import { init } from './lib/state.mjs';\nimport { dispatch } from './lib/dispatch.mjs';\nawait init();\ndispatch();\n",
  'scripts/lib/state.mjs': `${BASE.replace(/^const /gm, 'export const ')}export async function init() { globalThis.started = true; }\n`,
  'scripts/lib/words.mjs': `export ${GREET}${more}`,
  'scripts/lib/dispatch.mjs': `import { command, HELP, out } from './state.mjs';\nexport function dispatch() {\n${DISPATCH}\nelse out('a command');\n}\n`,
});

test('D1 declIn: a declaration whole, without its export, whatever it is and wherever it ends', () => {
  const text = `const ONE = 1; // one\nexport const LIST = [\n  'a', // }\n];\n${GREET}async function later() {\n  return 1;\n}\nexport const raw = String.raw\`if (a) {\n}\n(() => {\n  go();\n})();\`;\nlet open;\nconst ONES = 11;\nconst run = (() => {\n  return 2;\n})();\nconst me = path.dirname(import.meta.url);\nconst late =\n  go(1);\n\nfunction after() {\n}\nlet count;\nlet filled;\ncount = 1;\ncount = 2;\nfilled = {\n  go,\n};\nlet inside;\nfunction start() {\n  inside = 1;\n}\nconst deep = { b: 1 }\n  .b;\nconst flat = [1, 2]\n.join('');\nconst gap = { b: 1 }\n\n  .b;\n`;
  assert.equal(declIn(text, 'ONE'), 'const ONE = 1; // one', 'D1 one line; ONES is another name');
  assert.equal(declIn(text, 'LIST'), "const LIST = [\n  'a', // }\n];", 'D1 a list, its export off');
  assert.equal(declIn(text, 'greet'), GREET.trimEnd(), 'D1 a function');
  assert.equal(declIn(text, 'later'), 'async function later() {\n  return 1;\n}', 'D1 async');
  assert.equal(declIn(text, 'raw'), 'const raw = String.raw`if (a) {\n}\n(() => {\n  go();\n})();`;', 'D1 a template, past the closing lines inside it');
  assert.equal(declIn(text, 'open'), 'let open;', 'D1 a let');
  assert.equal(declIn(text, 'run'), 'const run = (() => {\n  return 2;\n})();', 'D1 a called function');
  assert.equal(declIn(text, 'me'), 'const me = path.dirname(import.meta.url);', "D1 a module's import.meta");
  assert.equal(declIn(text, 'late'), 'const late =\n  go(1);', 'D1 one that closes no bracket ends before the next');
  assert.equal(declIn(text, 'deep'), 'const deep = { b: 1 }\n  .b;', 'D1 it goes on at a deeper indent');
  assert.equal(declIn(text, 'filled'), 'let filled = {\n  go,\n};', 'D1 declared bare, given its value in one place');
  assert.equal(declIn(text, 'count'), 'let count;', 'D1 one given several values is as declared');
  assert.equal(declIn(text, 'inside'), 'let inside;', 'D1 one given its value at another indent is as declared');
  assert.equal(declIn(text, 'flat'), "const flat = [1, 2]\n.join('');", 'D1 it goes on at its own indent');
  assert.equal(declIn(text, 'gap'), 'const gap = { b: 1 }\n\n  .b;', 'D1 it goes on past an empty line');
  assert.throws(() => declIn(text, 'words'), /words is declared once in the text, not 0 times/, 'D1 an inner one is not a top-level one');
  assert.throws(() => declIn('const a = 1;\nconst a = 2;\n', 'a'), /a is declared once in the text, not 2 times/, 'D1 twice');
  assert.throws(() => declIn('const a = [\n  1,\n', 'a'), /the end of a is not found/, 'D1 cut short');
  for (const [why, first] of [['a block comment after it', 'const a = 1; /* one */'], ['no semicolon', 'const a = 1'], ['a deeper comment under it', 'const a = 1;\n  // one']]) {
    for (const next of ['const b = 2;', 'export function b() {\n}', 'const { b } = c;']) assert.throws(() => declIn(`${first}\n${next}\n`, 'a'), /the end of a is not found before the next declaration/, `D1 never with the next one: ${why}, ${next}`);
  }
  const page = 'const page = `one;\nconst b = 2;\n`;';
  assert.equal(declIn(`${page}\nconst c = 3;\n`, 'page'), page, 'D1 a declaration inside its template is its own');
});

test('D2 innerDecl: a declaration inside another, ended at its own indent', () => {
  const text = 'function outer() {\n  const T = {\n    a: {\n    },\n    b: 2,\n  };\n  return T;\n}\n';
  assert.equal(innerDecl(text, 'T', 'outer'), 'const T = {\n    a: {\n    },\n    b: 2,\n  };');
  assert.throws(() => innerDecl(text, 'U', 'outer'), /U is declared once in outer, not 0 times/);
  for (const [other, whose] of [['function other() {\n  x = 9;\n}', "another function's"], ['x = 9;', "the top level's"]]) {
    assert.equal(innerDecl(`function one() {\n  let x;\n  return () => x;\n}\n${other}\n`, 'x'), 'let x;', `D2 a bare one never takes ${whose} value`);
  }
  assert.throws(() => innerDecl('function f() {\n  const a = 1\n  const b = 2;\n}\n', 'a'), /the end of a is not found before the next declaration/, 'D2 never with the next one');
});

test('D3 kitDecl and kitInner: from the one script that holds it, at the source and in the package', () => {
  for (const [label, dir, file] of [['source', source(), 'scripts/devteam.mjs'], ['package', pack(), 'scripts/lib/words.mjs']]) {
    assert.deepEqual(kitDecl(dir, 'greet'), { file, text: GREET.trimEnd() }, `D3 ${label}`);
    assert.deepEqual(kitInner(dir, 'words'), { file, text: 'const words = (w) => `hello ${w}`;' }, `D3 ${label}: inside one`);
    assert.throws(() => kitDecl(dir, 'gone'), /no script of the kit declares gone/, `D3 ${label}: none`);
  }
  const two = pack();
  fs.writeFileSync(path.join(two, 'scripts/lib/zz.mjs'), `export ${GREET}`);
  assert.throws(() => kitDecl(two, 'greet'), /declares greet once, not in scripts\/lib\/words\.mjs, scripts\/lib\/zz\.mjs/, 'D3 two: both named');
  assert.throws(() => kitDecls(two, [/^greet$/]), /declares greet once, not in scripts\/lib\/words\.mjs, scripts\/lib\/zz\.mjs/, 'D3 two, by a pattern: both named');
});

test('D4 kitDecls and kitFns: several by name or by a pattern, run with nothing else in scope', () => {
  const more = 'const GREET_A = 1;\nconst GREET_B = 2;\nfunction reach() {\n  return greet(outside);\n}\n';
  for (const dir of [source(more), pack(more.replace(/^(?=const|function)/gm, 'export '))]) {
    assert.equal(kitDecls(dir, [/^GREET_/, 'GREET_A']), 'const GREET_A = 1;\nconst GREET_B = 2;', 'D4 each once');
    assert.throws(() => kitDecls(dir, [/^NONE_/]), /no script of the kit declares a name matching/, 'D4 a pattern that takes none');
    assert.equal(kitFns(dir, ['greet']).greet('you'), 'hello you');
    assert.throws(() => kitFns(dir, ['reach'], {}, ['greet']).reach(), /outside is not defined/, 'D4 what it reaches for is named');
    assert.equal(kitFns(dir, ['reach'], { outside: 'all' }, ['greet']).reach(), 'hello all');
  }
  assert.equal(textFns(GREET, ['greet']).greet('page'), 'hello page', 'D4 from a text');
});

test("D5 kitProbe: the kit started as its command is, then the probe's own statements in the command's place", async () => {
  for (const [label, dir] of [['source', source('globalThis.started = true;\n')], ['package', pack()]]) {
    const at = kitProbe(dir, 'probe.mjs', { names: ['out', 'greet'], body: "const who = process.env.WHO;\nout(`${greet(who)} ${typeof fs.readFileSync} ${globalThis.started}`);" });
    const r = spawnSync(process.execPath, [at], { encoding: 'utf8', env: { ...process.env, WHO: 'probe' }, timeout: 60000 });
    assert.deepEqual([r.status, r.stdout], [0, 'hello probe function true\n'], `D5 ${label}: ${r.stderr}`);
    assert.throws(() => kitProbe(dir, 'probe.mjs', { names: ['out'], body: '' }), /scripts\/probe\.mjs is there already/, `D5 ${label}: never over a script`);
    if (label === 'package') {
      // a module that declares a name and doesn't export it: the probe says so as it runs
      const hidden = pack('const shy = 1;\n');
      const h = spawnSync(process.execPath, [kitProbe(hidden, 'probe.mjs', { names: ['shy'], body: '' })], { encoding: 'utf8', timeout: 60000 });
      assert.notEqual(h.status, 0, 'D5 package: a name not exported');
      assert.match(h.stderr, /scripts\/lib\/words\.mjs does not export shy/, 'D5 package: the module and the name');
    }
    assert.throws(() => kitProbe(dir, 'other.mjs', { names: ['gone'], body: '' }), /no script of the kit declares gone/, `D5 ${label}: a name the kit lacks`);
    assert.ok(!fs.existsSync(path.join(dir, 'scripts/other.mjs')), `D5 ${label}: nothing written`);
  }
  // the checkout's own kit is a copy here: the helper copied with a kit of its own beside it, as the checkout has
  // them, so a refusal that broke would write into the copy and never into docs/devteam
  const own = path.join(tmp, `own${++n}`), ownKit = path.join(own, 'docs/devteam');
  fs.cpSync(path.join(kit, '../../test/lib'), path.join(own, 'test/lib'), { recursive: true });
  fs.cpSync(path.join(kit, 'scripts'), path.join(ownKit, 'scripts'), { recursive: true });
  const { kitProbe: ownProbe } = await import(pathToFileURL(path.join(own, 'test/lib/kit-code.mjs')).href);
  const link = path.join(tmp, `k${++n}`), linked = path.join(tmp, `k${++n}`);
  fs.symlinkSync(ownKit, link);
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(ownKit, 'scripts'), path.join(linked, 'scripts'));
  for (const [dir, why] of [[ownKit, 'itself'], [link, 'a link to it'], [linked, 'a link to its scripts']]) assert.throws(() => ownProbe(dir, 'dtr-probe.mjs', { names: [], body: '' }), /is in the checkout's own kit; probe a copy/, `D5 never in the checkout: ${why}`);
  assert.ok(!fs.existsSync(path.join(ownKit, 'scripts/dtr-probe.mjs')), 'D5 the checkout: nothing written');
  // a kit beside it whose name starts with its name is another kit
  const sibling = source('', `${ownKit}x`);
  assert.ok(fs.existsSync(ownProbe(sibling, 'probe.mjs', { names: ['out'], body: '' })), 'D5 a kit whose name starts with the checkout kit\'s');
  // nor anywhere else outside the kit it is given
  const a = source(), b = put({});
  fs.mkdirSync(b, { recursive: true });
  fs.symlinkSync(path.join(a, 'scripts'), path.join(b, 'scripts'));
  assert.throws(() => kitProbe(b, 'probe.mjs', { names: ['out'], body: '' }), /scripts\/probe\.mjs is outside /, 'D5 scripts linked to another kit');
  assert.throws(() => kitProbe(a, '../../dtr-out.mjs', { names: ['out'], body: '' }), /scripts\/\.\.\/\.\.\/dtr-out\.mjs is outside /, 'D5 a path that leaves the kit');
  fs.symlinkSync(path.join(tmp, 'dtr-gone.mjs'), path.join(a, 'scripts/gone.mjs'));
  assert.throws(() => kitProbe(a, 'gone.mjs', { names: ['out'], body: '' }), /scripts\/gone\.mjs is there already/, 'D5 never through a link at its own path');
  // nor into a folder beside it whose name starts with its name
  fs.mkdirSync(`${a}x`);
  assert.throws(() => kitProbe(a, `../../${path.basename(a)}x/dtr-beside.mjs`, { names: ['out'], body: '' }), /is outside /, 'D5 a folder whose name starts with the kit\'s');
  for (const f of [path.join(a, 'scripts/probe.mjs'), path.join(tmp, 'dtr-out.mjs'), path.join(tmp, 'dtr-gone.mjs'), `${a}x/dtr-beside.mjs`]) assert.ok(!fs.existsSync(f), `D5 nothing written: ${f}`);
  // a kit reached through a link is that kit: probed in its own folder
  const real = source(), via = path.join(tmp, `k${++n}`);
  fs.symlinkSync(real, via);
  const r = spawnSync(process.execPath, [kitProbe(via, 'probe.mjs', { names: ['out'], body: "out('ran');" })], { encoding: 'utf8', timeout: 60000 });
  assert.deepEqual([r.status, r.stdout, fs.existsSync(path.join(real, 'scripts/probe.mjs'))], [0, 'ran\n', true], `D5 through a link to the kit: ${r.stderr}`);
  assert.ok(!fs.existsSync(path.join(kit, 'scripts/dtr-probe.mjs')), 'D5 the checkout: nothing written');
});

test('D6 copyWithImports: a module with all it imports by a relative path; a missing one fails by name', () => {
  const root = put({
    'test/run.mjs': "import fs from 'node:fs';\nimport {\n  a,\n} from './lib/a.mjs';\nexport { b } from './lib/b.mjs';\nexport { d } from './lib/d.mjs';\nimport './lib/e.mjs'; import './lib/f.mjs';\nimport {\n  g, // it's g; the last\n} from './lib/g.mjs';\nexport const HERE = '../docs';\nawait import('./later.mjs');\n",
    ...Object.fromEntries(['d', 'e', 'f', 'g'].map((x) => [`test/lib/${x}.mjs`, `export const ${x} = 1;\n`])),
    'test/lib/a.mjs': "import './b.mjs';\nexport const a = 1;\n", 'test/lib/b.mjs': "import '../run.mjs';\nexport const b = 2;\n", 'test/lib/c.mjs': '',
  });
  const to = path.join(tmp, `to${++n}`);
  assert.deepEqual(copyWithImports(root, 'test/run.mjs', to), ['run', 'lib/a', 'lib/b', 'lib/d', 'lib/e', 'lib/f', 'lib/g'].map((x) => `test/${x}.mjs`), 'D6 what it took, a cycle once');
  for (const f of ['test/run.mjs', 'test/lib/a.mjs', 'test/lib/b.mjs']) assert.deepEqual(cliRead(fs.readFileSync, fs, path.join(to, f)), cliRead(fs.readFileSync, fs, path.join(root, f)), `D6 ${f} byte for byte`);
  assert.ok(!fs.existsSync(path.join(to, 'test/lib/c.mjs')), 'D6 nothing it does not import');
  fs.rmSync(path.join(root, 'test/lib/b.mjs'));
  assert.throws(() => copyWithImports(root, 'test/run.mjs', path.join(tmp, `to${++n}`)), /test\/lib\/a\.mjs imports test\/lib\/b\.mjs, which is not there/, 'D6 the importer and the import');
  const out = put({ 'test/run.mjs': "import '../../out.mjs';\n" });
  assert.throws(() => copyWithImports(out, 'test/run.mjs', path.join(tmp, `to${++n}`)), /test\/run\.mjs imports \.\.\/out\.mjs, outside /, 'D6 never past the root');
});

test("D7 this checkout's own kit: each name is found once, its file read as it is", () => {
  for (const name of ['outsideAllowed', 'threadLog', 'packagePinPair', 'COMMANDS_LOG']) assert.ok(kitDecl(kit, name).text.length > 20, `D7 ${name}`);
});
