// The load-time overlay (test/split/overlay/load-time/): nothing cross-module runs while the CLI's
// modules load, and no module writes another's let but through its setter. L1-L5 run the overlay's
// checks on fixture modules, L5b the shared-state check on the entry, L6-L7 the setters rule, and L8
// the rule and the check when node's acorn can't load or the writes child fails. L9 runs the init rule on
// fixture modules for SETTINGS_DEFAULTS, which it keeps as `export const` literal data (kit-1123), and L12 on
// one with the module of its own the manifest gives it (kit-1842). L10 and
// L11 check the split tool's own speed-ups keep its answers (kit-1203). The tests on the kit's tree are in
// split-load-time.tree.test.mjs (T1-T5, T7-T12) and split-load-time.verify.test.mjs (T6) (kit-1203).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
// In the split tree (package.json devteam.layout 2, kit-1776) L11, the split's read of a commit, skips: retired by name
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
const TOOL_ONLY = "the split tool's own check: it judges what the split writes or reports, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split";
const RULES = path.join(root, 'test', 'split', 'overlay', 'load-time', 'rules.mjs');
const { checks, rules, LIB, NAMED, ENTRY_FILE, ACORN } = await import(pathToFileURL(RULES).href);
const { items } = await import(pathToFileURL(path.join(root, 'test', 'split', 'lib', 'js.mjs')).href);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-load-time-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// ---- L: the check on fixture modules ----
// The check as the tool runs it: over a view of the given modules.
// a view of fixture modules under LIB; the key '(entry)' is the entry, cli.mjs
const view = (mods) => ({ modules: () => Object.keys(mods).filter((f) => f !== '(entry)').map((f) => ({ file: `${LIB}/${f}`, source: 'x' })), read: (f) => (f === ENTRY_FILE ? mods['(entry)'] ?? null : mods[f.slice(LIB.length + 1)] ?? null), write: (f, text) => { mods[f === ENTRY_FILE ? '(entry)' : f.slice(LIB.length + 1)] = text; } });
const checkOn = async (mods, name = 'load-time') => (await checks.find((x) => x.name === name).run(view(mods))).refused;
const mod = (imports, body) => `/* imports start */\n${imports.join('\n')}\n/* imports end */\n${body}`;
const A = mod([], "export function f() { return 1; }\nexport const K = 2;\nexport function g() { return K; }\nexport class C {}\n");

test('L1: the check refuses a module whose top-level initializer calls an imported function', async () => {
  const refused = await checkOn({ 'a.mjs': A, 'b.mjs': mod(["import { f } from './a.mjs';"], 'export const X = f();\n') });
  assert.deepEqual(refused.map((r) => r.site), [`${LIB}/b.mjs X`]);
  assert.match(refused[0].why, /calls f, imported from docs\/devteam\/scripts\/lib\/a\.mjs/);
});

test('L2: the check refuses one that reads an imported const through a function of its own it calls', async () => {
  const refused = await checkOn({ 'a.mjs': A, 'c.mjs': mod(["import { K } from './a.mjs';"], 'function h() { return K + 1; }\nexport const Y = h();\n') });
  assert.deepEqual(refused.map((r) => r.site), [`${LIB}/c.mjs Y`]);
  assert.match(refused[0].why, /reads const K, imported from docs\/devteam\/scripts\/lib\/a\.mjs \(through h\)/);
});

test('L3: the check accepts a module that only references imported function declarations, as the COMMANDS tables do', async () => {
  const refused = await checkOn({ 'a.mjs': A, 'd.mjs': mod(["import { K } from './a.mjs';", "import { f } from './a.mjs';", "import { g } from './a.mjs';"], "export const TABLE = { one: f, two: g };\nexport const later = () => K + f();\nexport function now() { return g(); }\n") });
  assert.deepEqual(refused, []);
});

test('L4: the check refuses a module that spawns, writes, prints or reads process.argv while it loads, itself or through its own function', async () => {
  const refused = await checkOn({ 'e.mjs': mod(["import fs from 'node:fs';"], "const w = () => fs.writeFileSync('x', '');\nexport const A = process.argv[2];\nexport const B = w();\nexport const C = () => console.log('later');\n") });
  assert.deepEqual(refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/e.mjs A: does what only init may: process.argv`, `${LIB}/e.mjs B: does what only init may: fs.writeFileSync( (through w)`]);
});

// lets a module owns, and one that writes them in every form, and names them only locally
const LETS = mod([], 'export let X = 0;\nexport let Y = 0;\nexport let Z = null;\nexport let S = \'\';\nexport let W = null;\nexport const K = 1;\n');
// renamed imports of names that are lets elsewhere, from modules that don't own them: k.mjs's const X (a.mjs
// owns the let X) and node:path's join (j.mjs owns a let join)
const OTHER_SOURCE = () => ({ 'a.mjs': LETS, 'j.mjs': mod([], 'export let join = 0;\n'), 'k.mjs': mod([], 'export const X = 5;\n'), 'h.mjs': mod(["import { X as Q } from './k.mjs';", "import { join as J } from 'node:path';"], 'export function w() { Q = 1; J = 2; }\n') });

test("L5: the shared-state check refuses each form of write to another module's let, and no write to a local of that name", async () => {
  const refused = await checkOn({ 'a.mjs': LETS, 'b.mjs': mod(["import { X, Y } from './a.mjs';"], [
    'export function w1() { X = 1; }', 'export function w2() { X += 1; }', 'export function w3() { Y ??= 2; }', 'export function w4() { X++; }',
    'export function w5(o) { ({ X, Y } = o); }', 'export function w6(o) { [X] = o; }', 'export function w7(o) { for (X of o); }',
    'export function w8(o) { let a; [a, ...X] = o; return a; }', 'export function w9(o) { let a; ({ X: a, b: X } = o); return a; }', 'export function w10(o) { let k; for ([k, X] of o); return k; }',
    'export function ok1(X) { X = 3; return X; }', 'export function ok2({ Y = 1 } = {}) { return Y; }',
    'export function ok3() { const k = 1, X = 2; return k + X; }', 'export const ok4 = (o) => (o.X = 1);',
    'export function ok5(a = Math.max(1, 2), X) { X = 3; return a + X; }', 'export function ok6() { try { return 0; } catch ({ m: X }) { X = 1; return X; } }',
    'export class ok7 { X = 1; }', 'export function w11(f = () => { X = 1; }) { let X = 0; return [f, X]; }', 'export class w12 { static { var X; } m() { X = 1; } }', '',
  ].join('\n')) }, 'shared-state');
  assert.deepEqual(refused.map((r) => r.why.match(/^writes (\w+) \((\w+)\)/)?.slice(1).join(' ')), ['X assign', 'X compound', 'Y logical', 'X update', 'X pattern', 'Y pattern', 'X pattern', 'X for', 'X pattern', 'X pattern', 'X for', 'X assign', 'X assign']);
  assert.ok(refused.every((r) => r.site.startsWith(`${LIB}/b.mjs:`)), refused.map((r) => r.site).join(', '));
  // a write through a renamed import is a write to the let it imports, named by both names
  const renamed = await checkOn({ 'a.mjs': LETS, 'c.mjs': mod(["import { X as Q } from './a.mjs';"], 'export function w() { Q = 1; }\n') }, 'shared-state');
  assert.deepEqual(renamed.map((r) => `${r.site}: ${r.why}`), [`${LIB}/c.mjs:4 Q: writes Q (assign), the let X of ${LIB}/a.mjs: an import can't be assigned`]);
  // a renamed import from a module that is not the let's owner (a same-named const of a third module, a builtin
  // whose export shares a let's name) is no write to that let
  assert.deepEqual(await checkOn(OTHER_SOURCE(), 'shared-state'), []);
  // an imports region that doesn't parse: the module is refused, at that region's own line
  const broken = await checkOn({ 'a.mjs': LETS, 'g.mjs': mod(["import { K } from './a.mjs';", "import { X from './a.mjs';"], 'export function w() { X = 1; }\n') }, 'shared-state');
  assert.deepEqual(broken.map((r) => `${r.site}: ${r.why}`), [`${LIB}/g.mjs:3 : its imports do not parse: Unexpected token (2:11)`]);
});

test("L5b: the shared-state check reads the entry too, whose imports are in its body: a write there to another module's let is refused", async () => {
  const refused = await checkOn({ 'a.mjs': LETS, '(entry)': "import { X } from './lib/a.mjs';\nimport { K } from './lib/a.mjs';\nX = 2;\nexport const k = K;\n" }, 'shared-state');
  assert.deepEqual(refused.map((r) => `${r.site}: ${r.why}`), [`${ENTRY_FILE}:3 X: writes X (assign), a let of ${LIB}/a.mjs: an import can't be assigned`]);
});

// the setters rule over a view, its modules written to a folder and run
const settersOn = async (mods) => {
  const r = await rules.find((x) => x.name === 'setters').apply(view(mods));
  const dir = fs.mkdtempSync(path.join(tmp, 'setters-'));
  for (const [f, text] of Object.entries(mods)) fs.writeFileSync(path.join(dir, f), text);
  return { ...r, dir };
};

test('L6: the setters rule rewrites every form of write to another module\'s let into its setter, and the writes take effect', async () => {
  const { changed, refused, dir } = await settersOn({ 'a.mjs': LETS, 'b.mjs': mod(["import { X, Y, Z, S, W, setX, setY, setZ, setS, setW } from './a.mjs';"], [
    'export function run(o) {', '  X = 1;', '  X += 2;', '  ({ Y, Z } = o);', "  S ||= 'set';", '  Z = Y = Z + 1;',
    '  let a;', '  [a, ...W] = [0, 1, 2];', '  ({ X: a, b: X = 4 } = { X: 9 });', '  S = `pre', '${S}`;', '  void a', '  Z ??= 0', '  Y = (Y, Y + 1);', '  return [X, Y, Z, S, W, a];', '}', '',
  ].join('\n')) });
  assert.deepEqual(refused, []);
  assert.deepEqual(changed.filter((c) => c.file.endsWith('a.mjs')).map((c) => c.decl).sort(), ['setS', 'setW', 'setX', 'setY', 'setZ']);
  const b = await import(pathToFileURL(path.join(dir, 'b.mjs')).href);
  const want = [4, 9, 8, 'pre\nset', [1, 2], 9];
  assert.deepEqual(b.run({ Y: 5, Z: 7 }), want);
  const a = await import(pathToFileURL(path.join(dir, 'a.mjs')).href);
  assert.deepEqual([a.X, a.Y, a.Z, a.S, a.W], want.slice(0, 5));
});

test('L7: the setters rule refuses a write it can\'t rewrite (++, a pattern used as a value, a for-of target, a local setter, a self-reading default, a setter name already taken, a renamed import), naming it', async () => {
  const { refused } = await settersOn({ 'a.mjs': LETS, 'c.mjs': mod(["import { X, Y, S } from './a.mjs';"], 'export function up() { X++; }\nexport function pat(o) { return ({ a: Y } = o); }\nexport function each(o) { for (S of o); }\nexport function sh() { const setX = () => 0; X = 1; return setX; }\nexport function dflt(o) { [X, Y = X] = o; }\n') });
  assert.deepEqual(refused.map((r) => r.site.replace(/:\d+/, '')), [`${LIB}/c.mjs X, Y`, `${LIB}/c.mjs X`, `${LIB}/c.mjs S`, `${LIB}/c.mjs Y`, `${LIB}/c.mjs X`]);
  assert.deepEqual(refused.map((r) => r.why.split(/ to another|: the rule/)[0]), ['a destructuring whose default or computed key reads a name it writes', 'a local named setX where it writes X, so the setter would not be reached', 'a for-in/of loop writing it', 'a destructuring write used as a value', 'a ++ or -- write']);
  // a let whose setter's name is a global (setTimeout): refused, never shadowing the timer
  const gm = { 'a.mjs': mod([], 'export let timeout = 0;\n'), 'd.mjs': mod(["import { timeout } from './a.mjs';"], 'export function w() { timeout = 5; }\n') };
  const g = await settersOn(gm);
  assert.deepEqual(g.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/d.mjs:4 timeout: setTimeout is already a name (a global), so its writes stay as written: the rule can't rewrite it`]);
  assert.deepEqual([g.changed, gm['d.mjs'].includes('timeout = 5;') && !gm['a.mjs'].includes('setTimeout')], [[], true], 'no setter, and the write left as written');
  // a let whose setter's name is already a top-level function of the split: refused, never calling that function
  const om = { 'a.mjs': mod([], 'export let x = 0;\nexport function setX(v) { return v * 2; }\n'), 'd.mjs': mod(["import { x } from './a.mjs';"], 'export function w() { x = 1; }\n') };
  const o = await settersOn(om);
  assert.deepEqual(o.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/d.mjs:4 x: setX is already a name, so its writes stay as written: the rule can't rewrite it`]);
  assert.deepEqual([o.changed, om['d.mjs'].includes('x = 1;') && !om['d.mjs'].includes('setX')], [[], true], 'no setter, and the write left as written');
  // a write through a renamed import: refused at the write and left as written, no setter made
  const rm = { 'a.mjs': LETS, 'e.mjs': mod(["import { X as Q } from './a.mjs';"], 'export function w() { Q = 1; }\n') };
  const r = await settersOn(rm);
  assert.deepEqual(r.refused.map((x) => `${x.site}: ${x.why}`), [`${LIB}/e.mjs:4 Q: Q is a renamed import of the let X of ${LIB}/a.mjs: the rule can't rewrite it`]);
  assert.deepEqual([r.changed, rm['e.mjs'].includes('Q = 1;') && !rm['a.mjs'].includes('setX')], [[], true], 'no setter, and the write left as written');
  // a renamed import from a module that is not the owner: no let's write, so nothing refused or rewritten
  const om2 = OTHER_SOURCE();
  const before = { ...om2 };
  const n = await settersOn(om2);
  assert.deepEqual([n.refused, n.changed, om2], [[], [], before]);
});

test('L8: when node\'s acorn can\'t load, or the writes child fails otherwise, the setters rule and the shared-state check are refused as a whole, naming which', async () => {
  const was = ACORN.path;
  const fixture = () => ({ 'a.mjs': LETS, 'b.mjs': mod(["import { X } from './a.mjs';"], 'export function w() { X = 1; }\n') });
  try {
    ACORN.path = 'internal/deps/acorn/missing';
    const want = [{ site: LIB, why: "node's acorn (--expose-internals) failed: Error: Cannot find module 'internal/deps/acorn/missing'" }];
    assert.deepEqual(await checkOn(fixture(), 'shared-state'), want);
    const { refused, changed } = await settersOn(fixture());
    assert.deepEqual([refused, changed], [want, []]);
    // a module that loads but is no parser: the child itself fails, and is named so, not as acorn
    ACORN.path = 'node:os';
    const other = [{ site: LIB, why: 'the writes child failed: TypeError: acorn.parse is not a function' }];
    assert.deepEqual(await checkOn(fixture(), 'shared-state'), other);
    const o = await settersOn(fixture());
    assert.deepEqual([o.refused, o.changed], [other, []]);
  } finally { ACORN.path = was; }
});

// the init rule over a view: a state module declaring every value the design names (argv through flagNum one
// run) and UP, a literal const of its own; and a settings module with this body
const STATE_FIXTURE = mod(["import { fileURLToPath } from 'node:url';"], [
  'export const argv = process.argv.slice(2);', 'export const command = argv[0];', 'export const flags = {};', 'export const positional = [];', 'export const rest = [];', 'export const flagNum = () => 0;',
  ...NAMED.filter((n) => !['argv', 'command', 'flags', 'positional', 'rest'].includes(n)).map((n) => `export const ${n} = 0;`),
  "export const UP = 'up';", '',
].join('\n'));
// (the view lists modules in key order: settingsFirst puts settings before state); other.mjs is a third module
const initOn = async (settings, settingsFirst = false) => {
  const s = mod(["import { ENTRY } from './state.mjs';", "import { O } from './other.mjs';", "import { f } from './other.mjs';", "import { UP } from './state.mjs';", "import { runDir } from './state.mjs';"], settings);
  const other = mod([], 'export const O = 1;\nexport function f() { return 1; }\n');
  const mods = settingsFirst ? { 'settings.mjs': s, 'state.mjs': STATE_FIXTURE, 'other.mjs': other } : { 'state.mjs': STATE_FIXTURE, 'settings.mjs': s, 'other.mjs': other };
  const r = await rules.find((x) => x.name === 'init').apply(view(mods));
  return { ...r, mods };
};

test("L9: the init rule keeps SETTINGS_DEFAULTS that reads another module's const as export const in state, where its let would stand, never a let init assigns; one that can't be kept is refused, naming why", async () => {
  const defaults = '// the defaults\nexport const SETTINGS_DEFAULTS = {\n  a: 1,\n  up: UP,\n};\n';
  const { refused, changed, mods } = await initOn(defaults);
  assert.deepEqual(refused, []);
  const state = mods['state.mjs'];
  assert.doesNotMatch(state, /^export let (?:[\w$]+, )*SETTINGS_DEFAULTS[,;]|^\s*SETTINGS_DEFAULTS = /m, 'no let, no assignment in init()');
  const at = state.indexOf('// the defaults\nexport const SETTINGS_DEFAULTS = {\n  a: 1,\n  up: UP,\n};\n');
  assert.ok(at > state.indexOf("export const UP = 'up';") && at < state.indexOf('export const ENTRY'), `kept as written, after UP and before ENTRY:\n${state}`);
  assert.doesNotMatch(mods['settings.mjs'], /SETTINGS_DEFAULTS/, 'gone from settings');
  assert.ok(changed.some((c) => c.decl === 'SETTINGS_DEFAULTS' && /export const SETTINGS_DEFAULTS, kept as declared/.test(c.site)), 'the report lists it');
  // the state module loads, and holds the value before init() runs
  const dir = fs.mkdtempSync(path.join(tmp, 'init-'));
  for (const [f, text] of Object.entries(mods)) fs.writeFileSync(path.join(dir, f), text);
  const s = await import(pathToFileURL(path.join(dir, 'state.mjs')).href);
  assert.deepEqual(s.SETTINGS_DEFAULTS, { a: 1, up: 'up' });
  // one that reads nothing of another module stays where it is, as it was
  const still = await initOn("export const SETTINGS_DEFAULTS = { a: 1 };\n");
  assert.deepEqual([still.refused, /^export const SETTINGS_DEFAULTS = \{ a: 1 \};$/m.test(still.mods['settings.mjs']), /SETTINGS_DEFAULTS/.test(still.mods['state.mjs'])], [[], true, false]);
  // init's unit count leaves the kept one out: the same as when it never moves
  const units = (r) => r.changed.find((c) => c.decl === 'init')?.site.match(/^(\d+) load-time units/)?.[1];
  assert.ok(units(still), 'the init site counts its units');
  assert.equal(units({ changed }), units(still), "init's unit count leaves out the kept declaration");
  // refused: one that reads a value only init assigns (runDir, a value the design names), one declared above what it
  // reads, and one that is no const
  const late = await initOn('export const SETTINGS_DEFAULTS = { a: runDir };\n');
  assert.deepEqual(late.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads runDir, which only init assigns`]);
  const early = await initOn(defaults, true);
  assert.deepEqual(early.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads UP, which state declares after it`]);
  const entry = await initOn('export const SETTINGS_DEFAULTS = { up: UP, e: ENTRY };\n');
  assert.deepEqual(entry.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads ENTRY, which state declares after it`]);
  const fn = await initOn('export const SETTINGS_DEFAULTS = { up: UP, i: init };\n');
  assert.deepEqual(fn.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads init, which state declares after it`]);
  const third = await initOn('export const SETTINGS_DEFAULTS = { up: UP, o: O };\n');
  assert.deepEqual(third.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads const O, imported from ${LIB}/other.mjs`]);
  const ref = await initOn('export const SETTINGS_DEFAULTS = { up: UP, g: f };\n');
  assert.deepEqual(ref.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads f, a binding of ${LIB}/other.mjs`]);
  const work = await initOn('export const SETTINGS_DEFAULTS = { up: UP, w: console.log(1) };\n');
  assert.deepEqual(work.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it does what only init may: console.`]);
  const destructured = await initOn('export const { SETTINGS_DEFAULTS } = { SETTINGS_DEFAULTS: { up: UP } };\n');
  assert.deepEqual(destructured.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and this declaration is no const of one name`]);
  const two = await initOn('export const SETTINGS_DEFAULTS = { up: UP }, B = 2;\n');
  assert.deepEqual(two.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS,B: SETTINGS_DEFAULTS,B is read as literal data, as \`export const\` (kit-978), and this declaration is no const of one name`]);
  const asLet = await initOn('export let SETTINGS_DEFAULTS = { up: UP };\n');
  assert.deepEqual(asLet.refused.map((r) => `${r.site}: ${r.why}`), [`${LIB}/settings.mjs SETTINGS_DEFAULTS: SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and this declaration is no const of one name`]);
});

test("L12: SETTINGS_DEFAULTS in lib/settings-defaults.mjs stays there with the literal const of state's it reads, in a module that imports nothing; one that reads anything else goes to state with its literal left there", async () => {
  const on = async (body, state = STATE_FIXTURE) => {
    const mods = { 'state.mjs': state, 'settings-defaults.mjs': mod(["import { UP } from './state.mjs';"], body), 'other.mjs': mod([], 'export const O = 1;\n') };
    const r = await rules.find((x) => x.name === 'init').apply(view(mods));
    return { ...r, mods };
  };
  const defaults = '// the defaults\nexport const SETTINGS_DEFAULTS = {\n  a: 1,\n  up: UP,\n};\n';
  const { refused, changed, mods } = await on(defaults);
  assert.deepEqual(refused, []);
  assert.ok(mods['settings-defaults.mjs'].endsWith(`/* imports end */\nexport const UP = 'up';\n${defaults}`), mods['settings-defaults.mjs']);
  assert.doesNotMatch(mods['state.mjs'], /const UP\b|SETTINGS_DEFAULTS/, 'neither is in state');
  assert.deepEqual(changed.filter((c) => c.file.endsWith('settings-defaults.mjs')), [{ file: `${LIB}/settings-defaults.mjs`, decl: 'UP', site: `from ${LIB}/state.mjs, unchanged: a literal SETTINGS_DEFAULTS reads` }]);
  // a const that is no literal, and a read of a third module beside the literal: the kept-in-state path, whole
  const call = await on(defaults, STATE_FIXTURE.replace("export const UP = 'up';", 'export const UP = String(1);'));
  assert.deepEqual([call.refused, /^export const SETTINGS_DEFAULTS = \{$/m.test(call.mods['state.mjs']), /SETTINGS_DEFAULTS|const UP/.test(call.mods['settings-defaults.mjs'])], [[], true, false]);
  // two literals come in the source's order, each with the comment above it, whatever order they are read in
  const TWO = "// first\nexport const UP = 'up';\n// second\nexport const N = 2;\n";
  const two = await on('export const SETTINGS_DEFAULTS = { n: N, up: UP };\n', STATE_FIXTURE.replace("export const UP = 'up';\n", TWO));
  assert.ok(two.mods['settings-defaults.mjs'].endsWith(`/* imports end */\n${TWO}export const SETTINGS_DEFAULTS = { n: N, up: UP };\n`), two.mods['settings-defaults.mjs']);
  assert.doesNotMatch(two.mods['state.mjs'], /\/\/ first|\/\/ second/, 'their comments are gone from state');
  // a literal with a statement after it stays in state: the statement is load-time work of state's own
  const tail = await on(defaults, STATE_FIXTURE.replace("export const UP = 'up';\n", "export const UP = 'up';\nflags.up = UP;\n"));
  assert.deepEqual([tail.refused, /^export const UP = 'up';$/m.test(tail.mods['state.mjs']), /const UP/.test(tail.mods['settings-defaults.mjs'])], [[], true, false]);
  // and so does one with a statement on its own line
  const beside = await on(defaults, STATE_FIXTURE.replace("export const UP = 'up';", "export const UP = 'up'; globalThis.x = 1;"));
  assert.deepEqual([beside.refused, /^export const UP = 'up'; globalThis\.x = 1;$/m.test(beside.mods['state.mjs']), /const UP|globalThis/.test(beside.mods['settings-defaults.mjs'])], [[], true, false]);
  const noted = await on(defaults, STATE_FIXTURE.replace("export const UP = 'up';", "export const UP = 'up'; // a note"));
  assert.ok(noted.mods['settings-defaults.mjs'].includes("\nexport const UP = 'up'; // a note\n"), 'a comment after the literal comes along');
  // nothing moves beside a read of ENTRY or init, a let, or work only init may do: each is refused by name, as L9's are
  for (const [body, why] of [['const SETTINGS_DEFAULTS = { up: UP, e: ENTRY }', /reads ENTRY, which state declares after it$/], ['const SETTINGS_DEFAULTS = { up: UP, i: init }', /reads init, which state declares after it$/], ['let SETTINGS_DEFAULTS = { up: UP }', /this declaration is no const of one name$/], ['const SETTINGS_DEFAULTS = { up: UP, w: console.log(1) }', /kept in state it does what only init may: console\.$/]]) {
    const x = await on(`export ${body};\n`);
    assert.equal(x.refused.length, 1, body);
    assert.match(x.refused[0].why, why);
    assert.match(x.mods['state.mjs'], /^export const UP = 'up';$/m, `${body}: the literal stays in state`);
  }
  // when the init rule refuses for a reason of its own, the literal is back where it was: no module changed
  const noHome = STATE_FIXTURE.replace(/\bhomeAt\b/g, 'homeThere');
  const none = await on(defaults, noHome);
  assert.deepEqual([none.refused.map((r) => r.site), none.changed], [['homeAt'], []]);
  assert.equal(none.mods['state.mjs'], noHome, 'state is as it was');
  assert.equal(none.mods['settings-defaults.mjs'], mod(["import { UP } from './state.mjs';"], defaults), 'the defaults are as they were');
  const third = await on('export const SETTINGS_DEFAULTS = { up: UP, o: O };\n');
  assert.deepEqual([third.refused.map((r) => r.why), /^export const UP = 'up';$/m.test(third.mods['state.mjs'])], [[`SETTINGS_DEFAULTS is read as literal data, as \`export const\` (kit-978), and kept in state it reads const O, imported from ${LIB}/other.mjs`], true]);
});

// ---- L10, L11: the tool's own speed-ups keep its answers (kit-1203) ----
test('L10: functions() remembers each text for the process, and a caller that sorts or edits what it got changes no later answer', async () => {
  const { functions } = await import(pathToFileURL(RULES).href);
  const unit = 'const a = (x) => x + 1;\nfunction b(y) { return y; }\nconst o = { m(z) { return z; }, async n() {} };\n';
  const first = functions(unit);
  const want = JSON.parse(JSON.stringify(first));
  first.sort((x, y) => y.start - x.start); first[0].start = -1; first.push({ start: 0, end: 0, body: 0 });
  assert.deepEqual(functions(unit), want, 'a second call is unchanged by what the caller did to the first');
  assert.ok(functions.memo instanceof Map && functions.memo.has(unit), 'functions() remembers the text it was asked about');
  const again = functions(unit);
  assert.notEqual(again, functions(unit), 'each answer is a fresh array');
  assert.notEqual(again[0], functions.memo.get(unit)[0], 'each answer holds fresh objects');
});

test("L11: a rule reading through the view gets what git show gives: null for a missing path, the listing for a folder", { skip: SPLIT_TREE && TOOL_ONLY }, () => {
  const sd = path.join(tmp, 'l11-split');
  fs.mkdirSync(path.join(sd, 'overlay', 'read-probe'), { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'split', 'manifest-gateway.json'), path.join(sd, 'manifest-gateway.json'));
  fs.cpSync(path.join(root, 'test', 'split', 'lib'), path.join(sd, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(sd, 'overlay', 'read-probe', 'rules.mjs'), `export const rules = [{ name: 'read-probe', apply(t) {
  const got = { missing: t.read('no/such/file'), folder: t.read('cloud') };
  t.write('kit-1203-show.json', JSON.stringify(got, (k, v) => (v === undefined ? '<undefined>' : v)));
  return { changed: [{ file: 'kit-1203-show.json' }], refused: [] };
} }];
export const checks = [];
`);
  // the commit by its sha, as the tool asks git for it: git show's listing names the revision it was given
  const at = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
  const out = path.join(tmp, 'l11-tree');
  const r = run(process.execPath, [tool, '--repo', root, '--split-dir', sd, '--at', at, '--out', out, '--json'], { cwd: tmp });
  assert.equal(r.status, 0, r.stderr.slice(-2000));
  const got = JSON.parse(fs.readFileSync(path.join(out, 'kit-1203-show.json'), 'utf8'));
  assert.equal(got.missing, null, 'a missing path reads as null');
  assert.equal(got.folder, run('git', ['-C', root, 'show', `${at}:cloud`]).stdout, "a folder reads as git show's listing");
});
