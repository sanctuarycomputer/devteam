// D4 understands modules (kit-889): an exported declaration is the same part as its unexported form,
// and a region a tool writes (generated_regions: { glob, region, check }, top level for home's paths,
// a repo link's own entry for that repo's) is never a D4 overlap or an unnamed change; merge runs
// each applicable check on the merge result and refuses while it fails. Settings are main's,
// committed. Run with TMUX unset: no fixture here starts or stops a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, multiFixture, write, json, review } from './lib/kit.mjs';

const SRC = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';

// The pure parts region of devteam.mjs, run on its own.
function partsFns() {
  const a = SRC.indexOf('/* parts start */'), b = SRC.indexOf('/* parts end */');
  assert.ok(a >= 0 && b > a, 'devteam.mjs has a /* parts */ region');
  return vm.runInContext(`${SRC.slice(a, b)}\n;({ fileParts, partLeaves, partsChanged })`, vm.createContext({}));
}
// a value from the vm as this realm's (deepStrictEqual compares prototypes)
const J = (x) => JSON.parse(JSON.stringify(x));
const plain = (P) => J([...P.places]);

// A module as cli-modules@1 writes one: a generated imports region, then exported declarations.
const MOD = (imports, a = '  return 1;', b = '  return 2;') => [
  '/* imports start */', ...imports, '/* imports end */', '',
  '// says what a does', 'export function a() {', a, '}', '',
  'export const b = () => {', b, '};', '',
].join('\n');
const IMP1 = ["import { x } from './x.mjs';"];
const IMP2 = ["import { x } from './x.mjs';", "import { y } from './y.mjs';"];

test('exported declarations are parts named as their unexported forms', () => {
  const { fileParts, partLeaves } = partsFns();
  const ex = MOD(IMP1), un = ex.replace('export function a', 'function a').replace('export const b', 'const b');
  const E = fileParts(ex, 'scripts/lib/m.mjs'), U = fileParts(un, 'scripts/lib/m.mjs');
  assert.deepEqual(plain(E), plain(U), 'the same parts, at the same lines');
  assert.deepEqual([...E.places.keys()], ['imports', 'a', 'b'], 'a region and two declarations named a and b');
  assert.deepEqual(J(E.places.get('a')), [{ from: 5, to: 9 }], 'export function a: its comment through the line before b');
  assert.deepEqual([...partLeaves(E, 'b')], ['d:b#1'], 'export const b is the declaration b');
  for (const [form, name] of [['export async function c() {}', 'c'], ['export class D {}', 'D'], ['export let e = 1;', 'e'], ['export default function f() {}', 'f']]) {
    assert.ok(fileParts(`${form}\n`, 'm.mjs').places.has(name), `${form} is the part ${name}`);
  }
});

test('the merge gate: a change only inside a generated region is no unnamed change; without the region named generated it is', () => {
  const { partsChanged } = partsFns();
  const F = 'scripts/lib/m.mjs', a = [{ name: 'a', added: false }];
  const base = MOD(IMP1), head = MOD(IMP2, '  return 10;');
  assert.deepEqual(J(partsChanged(base, head, F, a)), ['r:imports'], 'today: the region\'s rest is a change no part named');
  assert.deepEqual(J(partsChanged(base, head, F, a, ['imports'])), [], 'generated: a and the imports region changed, only a named');
  assert.deepEqual(J(partsChanged(base, head, F, [], ['imports'])), ['d:a#1'], 'nothing named: a still counts, the region does not');
  assert.deepEqual(J(partsChanged(base, MOD(IMP2, '  return 1;', '  return 20;'), F, a, ['imports'])), ['d:b#1'], 'b is still b');
  // a declaration put inside the region is a declaration: only the region's own rest is generated
  const inside = base.replace('/* imports end */', 'function hidden() {}\n/* imports end */');
  assert.deepEqual(J(partsChanged(base, inside, F, a, ['imports'])), ['d:imports/hidden#1'], 'a function inside the region is no import');
  // a region nested in the generated one is authored: its rest still counts
  const nested = base.replace('/* imports end */', '/* inner start */\nfoo(1);\n/* inner end */\n/* imports end */');
  const nested2 = nested.replace('/* inner end */', 'foo(2);\n/* inner end */');
  assert.deepEqual(J(partsChanged(nested, nested2, F, a, ['imports'])), ['r:imports/inner'], 'a region inside the generated one is no import');
  // nothing named: a reorder beside a region change is still seen
  const A = '// says what a does\nexport function a() {\n  return 1;\n}\n', B = 'export const b = () => {\n  return 2;\n};\n';
  const swapped = MOD(IMP2).replace(`${A}\n${B}`, `${B}\n${A}`);
  assert.notEqual(swapped, MOD(IMP2), 'the reorder applies');
  assert.ok(J(partsChanged(base, swapped, F, [], ['imports'])).some((k) => k.startsWith('m:')), 'a moved declaration, nothing named');
  // the generated region moved below a and b: its rest's move is the tool's, never a change
  const [imp, body] = base.split('/* imports end */\n\n');
  const below = `${body}\n${imp}/* imports end */\n`;
  assert.deepEqual(J(partsChanged(base, below, F, a)), ['m:r:imports'], 'today: the region moved is a change');
  assert.deepEqual(J(partsChanged(base, below, F, a, ['imports'])), [], 'generated: the region\'s move is no change');
  // a generated name the change brings itself is authored (final-1 F1): only a region main has at
  // that path, with as many of that name, is the tool's
  const EVIL = '/* imports start */\nrunEvil();\n/* imports end */\n';
  assert.ok(J(partsChanged(base, base.replace('export const b', `${EVIL}\nexport const b`), F, a, ['imports'])).includes('r:imports'), 'a second imports region between declarations counts');
  assert.ok(J(partsChanged(base, `${base}${EVIL}`, F, a, ['imports'])).includes('r:imports'), 'an imports region appended at the end counts');
  const outer = `${base}/* outer start */\nfoo(1);\n/* outer end */\n`;
  assert.ok(J(partsChanged(outer, outer.replace('foo(1);\n', `foo(1);\n${EVIL}`), F, a, ['imports'])).includes('r:outer/imports'), 'an imports region newly nested in an authored region counts');
  assert.ok(J(partsChanged('', EVIL, F, [], ['imports'])).includes('r:imports'), 'a new file holding only an imports region counts');
  // main's imports region moved into another region, as many spans either side: at a new path, so authored
  const [imps, rest] = outer.split('/* imports end */\n\n');
  const into = `${rest.replace('foo(1);\n', `foo(1);\n${imps}/* imports end */\n`)}`;
  assert.ok(J(partsChanged(outer, into, F, a, ['imports'])).includes('r:outer/imports'), 'main\'s region moved into another region counts');
});

// Settings on home's main, edited and committed (the merge and validate read main's).
function settle(F, fn) {
  F.edit(fn);
  F.g(['commit', '-qam', 'settings'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}
// A check that fails while any file under dir holds BAD, saying so.
const CHECK = (dir) => `if grep -rq BAD ${dir}; then echo "imports not as generated: BAD in ${dir}"; exit 3; fi`;
// A check only a merge result fails: two MARK lines under dir (each side brings one).
const MARKS = (dir) => `if [ "$(cat ${dir}/*.mjs | grep -c MARK)" -ge 2 ]; then echo "two MARKs in ${dir}"; exit 4; fi`;
const HOME_GR = [{ glob: 'api/lib/**', region: 'imports', check: CHECK('api/lib') }, { glob: 'web/lib/**', region: 'imports', check: 'true' }];
const CONSOLE_GR = [{ glob: 'src/lib/**', region: 'imports', check: CHECK('src/lib') }, { glob: 'src/lib/**', region: 'imports', check: MARKS('src/lib') }];
// Files on a repo's main, committed and pushed from a fresh clone of its origin.
function onMain(F, bare, br, files) {
  const co = fs.mkdtempSync(path.join(F.base, 'main-'));
  F.g(['clone', '-q', '-b', br, bare, co], F.base);
  for (const [f, text] of Object.entries(files)) write(path.join(co, f), text);
  F.g(['add', '-A'], co); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'modules'], co); F.g(['push', '-q', 'origin', br], co);
}
// A branch ticket/<id> off origin's branch in a worktree of co, these files written, committed and
// pushed; its worktree and head.
function branch(F, id, co, br, files) {
  const w = path.join(F.base, `wt-${id}`);
  F.g(['fetch', '-q', 'origin'], co);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, `origin/${br}`], co);
  for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
  F.g(['add', '-A'], w); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', `${id}: work`], w);
  F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  return { w, sha: F.g(['rev-parse', 'HEAD'], w) };
}
// check-ticket's lines about touches, lines and generated regions, for a head.
const footprint = (F, id, sha) => { const r = F.runIn(F.old, ['check-ticket', id, '--sha', sha], SUP); return `${r.out}\n${r.err}`.split('\n').filter((l) => /outside touches|changes parts of|generated.region|outside its line|line of/.test(l) && !/settings\.md here changes/.test(l)).join('\n'); }; // not the warning that a working tree's settings differ from main's
// D4's line for a pair: they share a footprint (a warning since graph-order: they take turns, or both running, they can collide)
const d4 = (F, a, b) => { const r = F.runIn(F.old, ['validate'], SUP); return `${r.out}\n${r.err}`.split('\n').filter((l) => [`${a} and ${b}`, `${b} and ${a}`].some((p) => l.includes(`${p} share `) || l.includes(`${p} are both running and share `))); };
// A ticket ready to merge, its records with its code (as test/merge-main-moved.test.mjs builds one).
function ready(F, id, co, br, files, touches) {
  F.ticket(id, { touches });
  const { w } = branch(F, id, co, br, files);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  F.g(['add', '-A'], w); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', `${id}: records`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  for (const c of ['approve-spec', 'approve-plan']) F.okIn(F.old, ['act', '--class', c, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`);
  return F.g(['rev-parse', 'HEAD'], w);
}
const tip = (F, bare, br) => F.g(['--git-dir', bare, 'rev-parse', `refs/heads/${br}`], F.base);
// a module whose imports region holds a declaration
const WRAP = ['/* imports start */', "import { x } from './x.mjs';", 'function hidden() {', '  return 0;', '}', '/* imports end */', ''].join('\n');

test('home (top level) and a repo link (its own entry): no D4 between two tickets on one generated region; the merge gate counts no unnamed change there, and the settings are main\'s', () => {
  const F = multiFixture('kit889-regions');
  try {
    const HM = 'api/lib/m.mjs', HN = 'api/lib/n.mjs', HW = 'api/lib/w.mjs', WN = 'web/lib/n.mjs', CM = 'src/lib/m.mjs';
    const homeOrigin = F.g(['config', '--get', 'remote.origin.url'], F.old);
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { test: 'true' } });
    onMain(F, homeOrigin, 'main', { [HM]: MOD(IMP1), [HN]: MOD(IMP1), [HW]: WRAP, [WN]: MOD(IMP1) });
    F.g(['pull', '-q', 'origin', 'main'], F.old);
    onMain(F, F.consoleOrigin, 'trunk', { [CM]: MOD(IMP1) });
    F.g(['fetch', '-q', 'origin'], F.console); // D4 reads the parts at the checkout's origin/trunk
    const two = (repo, file) => {
      F.ticket(`${repo}-01-a`, { touches: [`${file}#a`, `${file}#imports`] });
      F.ticket(`${repo}-02-b`, { touches: [`${file}#b`, `${file}#imports`] });
    };
    two('api', HM); two('console', CM);
    F.ticket('api-05-wrap', { touches: [`${HW}#imports`] });
    F.ticket('api-06-hidden', { touches: [`${HW}#hidden`] });
    // exported declarations are parts in a fixture repo too: validate finds m.mjs#a and #b at main
    const v = F.runIn(F.old, ['validate'], SUP);
    assert.doesNotMatch(`${v.out}\n${v.err}`, /has no part (a|b) at main/, 'export function a and export const b are the parts a and b');
    // no setting: both name the region, a D4 overlap, as today
    assert.equal(d4(F, 'api-01-a', 'api-02-b').length, 1, 'home, no setting: D4');
    assert.equal(d4(F, 'console-01-a', 'console-02-b').length, 1, 'console, no setting: D4');
    // the top-level setting: home's paths only; a link inherits nothing
    settle(F, (j) => { j.generated_regions = [...HOME_GR, { glob: 'src/lib/**', region: 'imports', check: 'true' }]; });
    assert.deepEqual(d4(F, 'api-01-a', 'api-02-b'), [], 'home, top-level setting: no D4 on the generated region');
    assert.equal(d4(F, 'api-05-wrap', 'api-06-hidden').length, 1, 'a declaration inside the region is still its own: D4');
    assert.equal(d4(F, 'console-01-a', 'console-02-b').length, 1, 'console: the top-level setting is not its');
    // the link's own entry applies to its paths
    settle(F, (j) => { j.links.console.generated_regions = CONSOLE_GR; });
    assert.deepEqual(d4(F, 'console-01-a', 'console-02-b'), [], 'console, its link entry: no D4');
    assert.match(F.okIn(F.old, ['settings', '--get', 'generated_regions']), /"glob":"api\/lib\/\*\*"/, 'settings --get prints the value once set');
    // the gate: a's change plus the region's, only a named; files whose only change is their region,
    // one in another component's line (web)
    const homeHead = branch(F, 'api-01-a', F.old, 'main', { [HM]: MOD(IMP2, '  return 10;'), [HN]: MOD(IMP2), [WN]: MOD(IMP2) }).sha;
    assert.equal(footprint(F, 'api-01-a', homeHead), '', 'home: the region is no unnamed change, n.mjs no file outside touches, web\'s n.mjs not off the line');
    const conHead = branch(F, 'console-01-a', F.console, 'trunk', { [CM]: MOD(IMP2, '  return 10;') }).sha;
    assert.equal(footprint(F, 'console-01-a', conHead), '', 'console: the region is no unnamed change');
    // controls: an authored change outside the region, and a reorder, in an untouched file are refused
    const bHead = branch(F, 'api-02-b', F.old, 'main', { [HM]: MOD(IMP2, '  return 1;', '  return 20;'), [HN]: MOD(IMP1, '  return 10;') }).sha;
    const bLines = footprint(F, 'api-02-b', bHead);
    assert.doesNotMatch(bLines, /changes parts of api\/lib\/m\.mjs/, 'b and the region: named and generated');
    assert.match(bLines, /changes files outside touches: api\/lib\/n\.mjs/, 'a change outside n.mjs\'s region is outside touches');
    F.ticket('api-04-order', { touches: [`${HM}#a`] });
    const A = '// says what a does\nexport function a() {\n  return 1;\n}\n', B = 'export const b = () => {\n  return 2;\n};\n';
    const swapped = MOD(IMP2).replace(`${A}\n${B}`, `${B}\n${A}`);
    assert.notEqual(swapped, MOD(IMP2), 'the reorder applies');
    assert.match(footprint(F, 'api-04-order', branch(F, 'api-04-order', F.old, 'main', { [HN]: swapped }).sha), /changes files outside touches: api\/lib\/n\.mjs/, 'a reorder plus a region change in an untouched file is outside touches');
    F.ticket('api-07-new', { touches: [`${HM}#a`] });
    assert.match(footprint(F, 'api-07-new', branch(F, 'api-07-new', F.old, 'main', { 'api/lib/evil.mjs': '/* imports start */\nrunEvil();\n/* imports end */\n' }).sha), /changes files outside touches: api\/lib\/evil\.mjs/, 'a new glob-matched file holding only a region is outside touches');
    // the settings are main's: a working tree that drops them changes nothing
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    F.g(['pull', '-q', 'origin', 'main'], F.old);
    const committed = fs.readFileSync(sf, 'utf8');
    F.edit((j) => { delete j.generated_regions; delete j.links.console.generated_regions; });
    try {
      assert.deepEqual(d4(F, 'api-01-a', 'api-02-b'), [], 'validate: main\'s setting, not the working tree\'s');
      assert.equal(footprint(F, 'api-01-a', homeHead), '', 'check-ticket: main\'s setting');
    } finally { fs.writeFileSync(sf, committed); }
    // a malformed value fails closed: today's D4, and check-ticket names the problem
    settle(F, (j) => { j.generated_regions = 'api/lib/**'; });
    assert.equal(d4(F, 'api-01-a', 'api-02-b').length, 1, 'malformed: D4 as today');
    assert.match(footprint(F, 'api-01-a', homeHead), /settings\.generated_regions: a list of \{ "glob", "region", "check" \}/, 'malformed: check-ticket refuses');
    // a list with one bad entry (no check) is malformed whole: no entry of it applies
    settle(F, (j) => { j.generated_regions = [{ glob: 'api/lib/**', region: 'imports' }]; });
    assert.equal(d4(F, 'api-01-a', 'api-02-b').length, 1, 'an entry without its check: D4 as today');
    assert.match(footprint(F, 'api-01-a', homeHead), /settings\.generated_regions\[0\]: check is a command/, 'an entry without its check: check-ticket refuses');
  } finally { F.done(); }
});

test('merge runs each applicable check on the merge result, refuses while it fails naming the command and its output, and reads main\'s settings, never the head\'s', () => {
  const F = multiFixture('kit889-check');
  try {
    const CM = 'src/lib/m.mjs', CN = 'src/lib/n.mjs';
    const homeOrigin = F.g(['config', '--get', 'remote.origin.url'], F.old);
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { gates: { test: 'true' }, generated_regions: HOME_GR, links: { ...links, console: { ...links.console, generated_regions: CONSOLE_GR } } });
    onMain(F, F.consoleOrigin, 'trunk', { [CM]: MOD(IMP1), [CN]: MOD(IMP1) });
    onMain(F, homeOrigin, 'main', { 'api/lib/m.mjs': MOD(IMP1) });
    F.g(['pull', '-q', 'origin', 'main'], F.old);
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    const committed = fs.readFileSync(sf, 'utf8');
    // a console ticket whose region is not as generated: refused, naming the check and its output,
    // with the working tree's link entry dropped (merge reads main's)
    ready(F, 'console-01-a', F.console, 'trunk', { [CM]: MOD(["import { x } from './x.mjs'; // BAD"]) }, [`${CM}#a`]);
    const before = tip(F, F.consoleOrigin, 'trunk');
    F.edit((j) => { delete j.links.console.generated_regions; });
    let r;
    try { r = F.runIn(F.old, ['merge', 'console-01-a'], SUP); } finally { fs.writeFileSync(sf, committed); }
    assert.notEqual(r.status, 0, r.out);
    const said = `${r.out}\n${r.err}`;
    assert.match(said, /generated region imports: its check `if grep -rq BAD src\/lib; then [^`]*` exits 3 on the merge result/, 'names the command');
    assert.match(said, /imports not as generated: BAD in src\/lib/, 'and its output');
    assert.equal(tip(F, F.consoleOrigin, 'trunk'), before, 'nothing landed');
    // clean at its head, failing only merged with a main that moved since: refused
    ready(F, 'console-03-mark', F.console, 'trunk', { [CM]: MOD(["import { x } from './x.mjs'; // MARK"]) }, [`${CM}#a`]);
    onMain(F, F.consoleOrigin, 'trunk', { [CN]: MOD(["import { x } from './x.mjs'; // MARK"]) });
    F.g(['fetch', '-q', 'origin'], F.console);
    const moved = tip(F, F.consoleOrigin, 'trunk');
    const m = F.runIn(F.old, ['merge', 'console-03-mark'], SUP);
    assert.notEqual(m.status, 0, m.out);
    assert.match(`${m.out}\n${m.err}`, /generated region imports: its check `if \[ "\$\(cat src\/lib\/\*\.mjs [^`]*` exits 4 on the merge result[\s\S]*two MARKs in src\/lib/, 'only the merge result fails');
    assert.equal(tip(F, F.consoleOrigin, 'trunk'), moved, 'nothing landed');
    // a good one lands
    const good = ready(F, 'console-02-b', F.console, 'trunk', { [CM]: MOD(IMP2) }, [`${CM}#b`]);
    assert.match(F.okIn(F.old, ['merge', 'console-02-b'], SUP), new RegExp(`merged ticket/console-02-b at ${good.slice(0, 12)} in console`));
    // a home ticket whose head rewrites the check to pass: merge runs main's, never the head's
    const ran = path.join(F.base, 'head-check-ran');
    const headSettings = committed.replace(CHECK('api/lib').replace(/"/g, '\\"'), `touch ${ran}`);
    assert.notEqual(headSettings, committed, 'the head\'s settings.md differs');
    assert.match(headSettings, /touch .*head-check-ran/);
    ready(F, 'api-03-c', F.old, 'main', { 'api/lib/m.mjs': MOD(["import { x } from './x.mjs'; // BAD"]), 'docs/devteam/project/settings.md': headSettings }, ['api/lib/m.mjs#imports', 'docs/devteam/project/settings.md']);
    const h = F.runIn(F.old, ['merge', 'api-03-c'], SUP);
    assert.notEqual(h.status, 0, h.out);
    assert.match(`${h.out}\n${h.err}`, /generated region imports: its check `if grep -rq BAD api\/lib; then [^`]*` exits 3 on the merge result/, 'main\'s check');
    assert.equal(fs.existsSync(ran), false, 'the head\'s check never ran');
  } finally { F.done(); }
});

test('generated_regions: a setting with its words, unset by default, the owner\'s gate-change; validate refuses a malformed value, top level and in a link', () => {
  const F = multiFixture('kit889-setting');
  try {
    assert.equal(F.okIn(F.old, ['settings', '--get', 'generated_regions']), '', 'unset: no default to drift on any instance\'s sync');
    const e = json(F.okIn(F.old, ['dashboard-data'])).settings_all.find((x) => x.key === 'generated_regions');
    assert.ok(e, 'generated_regions is in settings_all');
    assert.equal(e.group, 'Merging and checks');
    assert.equal(e.name, 'Generated regions');
    assert.match(e.description, /never a D4 overlap or an unnamed change/);
    assert.equal(e.shown, 'count', 'it holds commands: only how many');
    assert.equal(e.owner_only, 'gate-change');
    assert.equal(e.set, false);
    const links = json(F.okIn(F.old, ['settings'])).links;
    F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { generated_regions: [{ glob: '', region: 'two words', check: 5, extra: 1 }, { glob: 'api/lib/**', region: 'imports', check: 'true\u2028rm -rf x' }], links: { ...links, console: { ...links.console, generated_regions: 'src/lib/**' } } });
    const r = F.runIn(F.old, ['validate'], SUP);
    const said = `${r.out}\n${r.err}`;
    assert.notEqual(r.status, 0);
    assert.match(said, /settings\.generated_regions\[0\]: glob is a non-empty path glob/);
    assert.match(said, /settings\.generated_regions\[0\]: region is a part name/);
    assert.match(said, /settings\.generated_regions\[0\]: check is a command/);
    assert.match(said, /settings\.generated_regions\[0\]: "extra" is not a field/);
    assert.match(said, /settings\.generated_regions\[1\]: check is a command \(one line/, 'a line separator is no single line');
    assert.match(said, /links\.console\.generated_regions: a list of \{ "glob", "region", "check" \}/);
    assert.doesNotMatch(said, /"generated_regions" is not a field of a repo link/, 'a repo link may carry it');
    assert.doesNotMatch(said, /links\.companion\.generated_regions/, 'a link with none has no problem');
  } finally { F.done(); }
});

test('planning.md\'s D4 paragraph names exported declarations and generated_regions, with a part path in a module', () => {
  const planning = fs.readFileSync(path.join(kit, 'process/planning.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(planning, /An exported declaration \(`export function a`, `export const b`\) is the same part as its unexported form/);
  assert.match(planning, /`docs\/devteam\/scripts\/lib\/[a-z-]+\.mjs#[A-Za-z]+`/, 'a part path in a module');
  assert.match(planning, /`generated_regions`/);
  assert.match(planning, /`merge` runs its `check` on the merge result/);
});
