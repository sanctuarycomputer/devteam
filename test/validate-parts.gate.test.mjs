import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kit, write, json } from './lib/kit.mjs';
import { SUP, partsProject } from './lib/kit-1205-validate-parts.mjs';
import { kitDecl } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';

// The kit's split file these cases name parts of: the script that holds cmdReady, by its path in a project
// (docs/devteam/scripts/devteam.mjs at the source, a module in the package); cmdWaves is a second part of the same file
// on both layouts. GF holds the globs region (the same file at the source)
const RF = `docs/devteam/${kitDecl(kit, 'cmdReady').file}`, GF = `docs/devteam/${kitDecl(kit, 'globsOverlap').file}`;
assert.equal(kitDecl(kit, 'cmdWaves').file, kitDecl(kit, 'cmdReady').file, 'cmdReady and cmdWaves share a file');
const KITF = [...new Set([RF, GF])];
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

test('any file splits: functions of an unlisted .mjs, Markdown headings, a Python region; a whole claim on a big file that orders two tickets warns', () => {
  const F = partsProject('parts-any', []);
  try {
    // a Python file with # regions, and a small .mjs, on main
    const PY = 'app/tool.py', SMALL = 'app/small.mjs';
    write(path.join(F.old, PY), ['import os', '', '# fetch start', 'def fetch():', '    return 1', '# fetch end', '', '# store start', 'def store():', '    return 2', '# store end', ''].join('\n'));
    write(path.join(F.old, SMALL), ['export function a() {}', 'export function b() {}', ''].join('\n'));
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', 'files with parts'], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    const WMD = 'docs/devteam/process/worker.md';
    F.ticket('app-01-a', [`${RF}#cmdReady`, `${WMD}#3-the-rules`, `${PY}#fetch`]);
    F.ticket('app-02-b', [`${RF}#cmdWaves`, `${WMD}#4-the-loop-with-superpowers`, `${PY}#store`]);
    assert.deepEqual(F.d4('app-01-a', 'app-02-b'), [], 'different functions, headings and regions of unlisted files: no D4');
    assert.doesNotMatch(F.validate(), /error: app-0[12]-\S+: touches/, 'every part exists at main');
    const one = (a, b) => { F.touches('app-01-a', a); F.touches('app-02-b', b); return F.d4('app-01-a', 'app-02-b').length; };
    assert.equal(one([`${RF}#cmdReady`], [`${RF}#cmdReady`]), 1, 'the same function: D4');
    assert.equal(one([`${RF}#cmdReady`], [RF]), 1, 'a function and the whole file: D4');
    assert.equal(one([`${WMD}#3-the-rules`], [`${WMD}#3-the-rules`]), 1, 'the same heading: D4');
    assert.equal(one([`${WMD}#3-the-rules`], [WMD]), 1, 'a heading and the whole file: D4');
    assert.equal(one([`${PY}#fetch`], [`${PY}#fetch`]), 1, 'the same region: D4');
    assert.equal(one([`${PY}#fetch`], [PY]), 1, 'a region and the whole file: D4');
    assert.equal(one([`${PY}#fetch`], ['app/*.py']), 1, 'a region and a glob over the file: D4');
    assert.equal(one([`${PY}#fetch`], [`${PY}#store`]), 0, 'two regions: no D4');
    assert.equal(one([`${WMD}#worker`], [`${WMD}#+new-section`]), 1, 'a title heading holds the whole file: a new part overlaps it');
    assert.equal(one([`${WMD}#3-the-rules`], [`${WMD}#+new-section`]), 0, 'a new part and a section: no D4');
    // a missing part is refused, in an unlisted file too
    F.touches('app-01-a', [`${PY}#nope`]);
    assert.match(F.validate(), /error: app-01-a: touches "app\/tool\.py#nope": app\/tool\.py has no part nope at main/);
    // ordered: app-02 depends on app-01, and app-01 claims the big kit script whole
    F.touches('app-01-a', [RF]);
    F.ok(F.old, ['ticket', 'set', 'app-02-b', '--json', JSON.stringify({ touches: [`${RF}#cmdWaves`], depends_on: ['app-01-a'] })], SUP);
    const warn = () => F.validate().split('\n').filter((l) => /whole-file claim on a big file orders/.test(l));
    assert.equal(warn().length, 1, 'a big file claimed whole orders them: a warning');
    assert.match(warn()[0], new RegExp(`^warning: .*app-02-b depends on app-01-a, and they share only ${reEsc(RF)} \\(\\d+ lines\\), claimed whole`));
    assert.doesNotMatch(F.validate(), /^error: .*whole-file claim/m, 'never an error');
    F.touches('app-01-a', [`${RF}#cmdReady`]);
    F.touches('app-02-b', [`${RF}#cmdReady`]);
    assert.deepEqual(warn(), [], 'both name the same part: a real overlap, no warning');
    F.touches('app-01-a', [RF, 'app/other.txt']);
    F.touches('app-02-b', [`${RF}#cmdWaves`, 'app/other.txt']);
    assert.deepEqual(warn(), [], 'they share another file too: no warning');
    F.touches('app-01-a', [SMALL]);
    F.touches('app-02-b', [`${SMALL}#b`]);
    assert.deepEqual(warn(), [], 'a small file claimed whole: no warning');
    F.split([SMALL]);
    assert.equal(warn().length, 1, 'a small file split_files lists: a warning');
  } finally { F.done(); }
});

// A branch ticket/<id> off main in a worktree of its own, with these edits (file -> text -> text),
// committed; check-ticket runs from the main checkout, whose kit is untouched. Its footprint lines.
function branchFootprint(F, id, edits) {
  const w = path.join(F.base, `wt-${id}`);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], F.old);
  for (const [file, fn] of edits) { const f = path.join(w, file); write(f, fn(fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8') : '')); }
  F.g(['add', '-A'], w);
  F.g(['commit', '-qm', `${id}: edits`], w);
  const sha = F.g(['rev-parse', 'HEAD'], w);
  F.g(['worktree', 'remove', '--force', w], F.old);
  const r = F.run(F.old, ['check-ticket', id, '--sha', sha], SUP);
  return `${r.out}\n${r.err}`.split('\n').filter((l) => /outside touches|changes parts of/.test(l)).join('\n');
}
const swap = (a, b) => (text) => { assert.ok(text.includes(a), `the file has ${a}`); return text.replace(a, b); };
const inReady = swap('function cmdReady() {\n  const ts = tickets();', 'function cmdReady() {\n  const ts = tickets(); // edited');
const inWaves = swap("function cmdWaves() {\n  const f = flagStr('feature');", "function cmdWaves() {\n  const f = flagStr('feature'); // edited");
// a new function before cmdWaves, its line whole (the package's has `export `)
const hello = (text) => { const at = /^(?:export )?function cmdWaves\(\) \{$/m; assert.equal(text.split(at).length, 2, 'the file has cmdWaves once'); return text.replace(at, (m) => `// says hello\n${m.replace('cmdWaves', 'cmdPartsProbe')}\n  return 1;\n}\n\n${m}`); };

test('the merge gate: a change to a part the ticket did not name is refused', () => {
  const SUPMD = 'docs/devteam/process/supervisor.md';
  const F = partsProject('parts-gate', [...KITF, SUPMD]);
  try {
    const run = (id, touches, edits) => { F.ticket(id, touches); return branchFootprint(F, id, edits); };
    assert.equal(run('app-41-named', [`${RF}#cmdReady`], [[RF, inReady]]), '', 'only the named part changed');
    const two = run('app-42-two', [`${RF}#cmdReady`], [[RF, (t) => inWaves(inReady(t))]]);
    assert.match(two, new RegExp(`changes parts of ${reEsc(RF)} the ticket doesn't name: cmdWaves \\(`));
    assert.match(two, /a part not named is a design-change to the supervisor/);
    assert.doesNotMatch(two, /cmdReady/);
    assert.match(run('app-43-new', [`${RF}#cmdReady`], [[RF, hello]]), /doesn't name: cmdPartsProbe/, 'a new function needs its #+name');
    assert.equal(run('app-44-plus', [`${RF}#+cmdPartsProbe`], [[RF, hello]]), '', 'named with +');
    assert.equal(run('app-45-whole', [RF], [[RF, (t) => hello(inWaves(inReady(t)))]]), '', 'a whole-file entry takes anything');
    // a line at the file's top, outside every part, on both layouts
    assert.match(run('app-46-rest', [`${RF}#cmdReady`], [[RF, (t) => `// edited\n${t}`]]), /doesn't name: the file's rest/);
    assert.match(run('app-47-del', [`${RF}#cmdReady`], [[RF, (t) => t.replace(/\n(?:export )?function cmdWaves\(\) \{[\s\S]*?\n\}\n/, '\n')]]), /doesn't name: cmdWaves/, 'deleting a part is changing it');
    assert.match(run('app-48-plusold', [`${RF}#+cmdReady`], [[RF, inReady]]), /doesn't name: cmdReady/, '+name never covers a part the base has');
    const inGlobs = swap('function globsOverlap(a, b) {', 'function globsOverlap(a, b) { // edited');
    const addGlobs = swap('/* globs end */', 'function globsNew() {}\n/* globs end */');
    assert.equal(run('app-49-region', [`${GF}#globs`], [[GF, (t) => addGlobs(inGlobs(t))]]), '', 'a named region: edit and add inside it');
    // headings
    const underMon = swap('### Monitoring\n', '### Monitoring\n\nEdited.\n');
    const underDrift = swap('## 4. Fixing drift\n', '## 4. Fixing drift\n\nEdited.\n');
    assert.equal(run('app-51-tick', [`${SUPMD}#3-the-tick`], [[SUPMD, underMon]]), '', 'a sub-heading is its heading\'s');
    assert.match(run('app-52-drift', [`${SUPMD}#3-the-tick`], [[SUPMD, underDrift]]), /changes parts of docs\/devteam\/process\/supervisor\.md the ticket doesn't name: supervisor\/4-fixing-drift/);
    // a file split_files doesn't list is judged by its parts just the same
    const WMD = 'docs/devteam/process/worker.md';
    const inRules = swap('## 3. The rules\n', '## 3. The rules\n\nEdited.\n');
    assert.equal(run('app-53-unlisted', [`${WMD}#3-the-rules`], [[WMD, inRules]]), '', 'an unlisted file: the named heading may change');
    assert.match(run('app-54-unlisted-other', [`${WMD}#3-the-rules`], [[WMD, swap('## 2. Catch up before you act\n', '## 2. Catch up before you act\n\nEdited.\n')]]), /changes parts of docs\/devteam\/process\/worker\.md the ticket doesn't name: worker\/2-catch-up-before-you-act/, 'and another heading is refused');
  } finally { F.done(); }
});

test('planning.md, worker.md, supervisor.md and the schema say the same about parts', () => {
  const doc = (f) => cliRead(fs.readFileSync, fs, path.join(kit, f), 'utf8').replace(/\s+/g, ' ');
  const planning = doc('process/planning.md'), worker = doc('process/worker.md'), supervisor = doc('process/supervisor.md');
  for (const [name, d] of [['planning.md', planning], ['worker.md', worker], ['supervisor.md', supervisor]]) assert.match(d, /`path#name`/, `${name} names the path#name syntax`);
  for (const [name, d] of [['planning.md', planning], ['supervisor.md', supervisor]]) {
    assert.match(d, /`split_files`/, `${name} names split_files`);
    assert.match(d, /1,500 lines/, `${name} names the big-file threshold`);
  }
  assert.match(planning, /Any file may be named by part/);
  assert.match(planning, /`# name start` … `# name end`/);
  assert.doesNotMatch(worker, /split_files/, 'a worker has no setting to read');
  assert.match(planning, /`path#\+name`/);
  assert.match(planning, /validate` checks each named part exists at main/);
  for (const [name, d] of [['worker.md', worker], ['supervisor.md', supervisor]]) {
    assert.match(d, /merges? (`origin\/main`|main) (into your branch )?before each review and before (you ask for the merge|asking for the merge)/, `${name}: merge main before each review and before merge`);
    assert.match(d, /merge conflict in a part another ticket named/, `${name}: a conflict goes back to the worker`);
  }
  assert.match(worker, /one you find you must change is a `design-change`/);
  assert.match(worker, /merge conflict in a part another ticket named is yours to resolve/, 'the worker resolves it');
  assert.match(supervisor, /merge conflict in a part another ticket named goes back to that worker/, 'the supervisor sends it back');
  const schema = json(cliRead(fs.readFileSync, fs, path.join(kit, 'schema/log.schema.json'), 'utf8'));
  const find = (o) => (o && typeof o === 'object' ? (o.touches?.description ?? Object.values(o).map(find).find(Boolean)) : undefined);
  assert.match(find(schema), /path#name names one part/);
});
