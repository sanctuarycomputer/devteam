// The parity report's retired list (parity-retired@1, test/split/ledger/retired/README.md) and each
// failure's first error line (kit-1760). Entries, TAP and reports are built here; no test suite runs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILES_PART, compare, firstError, gitOf, isClean, parseTap, readRetired, report, sha256, snapshot, summary, unportedVm } from './split/parity.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-retired-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const DIR = 'test/split/ledger/retired';
const entryPath = (file) => `${DIR}/${file.slice('test/'.length)}.json`;

const A = 'test/a.test.mjs', C = 'test/c.test.mjs', TEXT = 'a\n';
const T = (file, name, status, extra = {}) => ({ file, name, status, ...extra });
// at the source a1 to a4 and c1 pass; in the tree a1 is gone, a2 skipped, a3 fails with E3, a4 and c1 pass
const SRC = { files: [A, C], tests: [T(A, 'a1', 'pass'), T(A, 'a2', 'pass'), T(A, 'a3', 'pass'), T(A, 'a4', 'pass'), T(C, 'c1', 'pass')] };
const TREE = { files: [A, C], tests: [T(A, 'a2', 'skip'), T(A, 'a3', 'fail', { error: 'E3', error_at: 'test/a.test.mjs:9' }), T(A, 'a4', 'pass'), T(C, 'c1', 'pass')] };
const TOOL = { ships_nothing: 'it reads only test/split/split.mjs, which the package leaves out', ci_job: 'kit (24, rest 3/12)' };
const TESTS = () => [
  { name: 'a1', tree: 'absent', why: 'it compares with the old page', covered_by: { file: C, name: 'c1' } },
  { name: 'a2', tree: 'skipped', why: 'it runs the split tool', split_tool: { ...TOOL } },
  { name: 'a3', tree: 'fails', error: 'E3', why: 'it reads the old page', covered_by: { file: C, name: 'c1' } },
];
const entry = (over = {}) => ({ file: A, source_sha256: sha256(TEXT), authors: ['kit-1778-port', 'entry-writer'], reviewer: 'reviewer-b', tests: TESTS(), ...over });

let n = 0;
// a source checkout holding A's text (unless text is null), C's, and A's entry (unless e is undefined)
function judge(e, { source = SRC, tree = TREE, text = TEXT, partial = false } = {}) {
  const root = path.join(tmp, `root-${++n}`);
  if (text !== null) write(path.join(root, A), text);
  write(path.join(root, C), 'c\n');
  if (e !== undefined) write(path.join(root, entryPath(A)), typeof e === 'string' ? e : JSON.stringify(e, null, 2));
  return readRetired({ root, source, tree, failing: compare(source, tree, { partial }), partial });
}
const keys = (rows) => rows.map((x) => `${x.file}|${x.name}`).sort();
const CLEAN = { sha: 'f'.repeat(40), split: { ok: true }, verify: { clean: true, problems: [] }, stale: [], missing_parts: [], failing: [], not_compared: [], differing: [], unported_vm: [], startup: { runs: 1, ratio: 1, tree_ms: 1, source_ms: 1, bound: 1.1, ok: true }, apps: 'no apps yet', pages: 'no apps yet', page_commits: { unacknowledged: [], unported: [] } };

// ---- done-when 1: an entry, one file a test file, and its README ----
test('RT1 a well-formed entry retires each listed test that ends as it says', () => {
  const r = judge(entry());
  assert.deepEqual(r.stale, [], 'nothing stale');
  assert.deepEqual(keys(r.retired), [`${A}|a1`, `${A}|a2`, `${A}|a3`], 'a1, a2 and a3 are retired');
  assert.deepEqual(r.failing, [], 'and nothing is left failing');
  assert.deepEqual(r.retired.find((x) => x.name === 'a3'), { file: A, name: 'a3', tree: 'fails', error: 'E3', why: 'it reads the old page', covered_by: { file: C, name: 'c1' } }, 'a retired row carries its reason and what covers it');
  const r10 = judge(entry(), { source: { ...SRC, tests: [...SRC.tests, T(A, 'a10', 'pass')] } });
  assert.deepEqual(keys(r10.failing), [`${A}|a10`], 'a10, whose name starts with a1, is not a1: it stays failing');
  assert.deepEqual(keys(r10.retired), [`${A}|a1`, `${A}|a2`, `${A}|a3`], 'and is not retired');
});

test('RT2 an entry missing any field the contract asks for is stale and retires nothing', () => {
  const t0 = (f) => { const ts = TESTS(); f(ts[0]); return ts; };
  const cases = [
    ['no file', entry({ file: undefined }), /wants "file"/],
    ['a file that is not its name', entry({ file: 'test/b.test.mjs' }), /wants "file": "test\/a\.test\.mjs"/],
    ['no source sha256', entry({ source_sha256: 'abc' }), /source_sha256/],
    ['no authors', entry({ authors: [] }), /wants "authors"/],
    ['no reviewer', entry({ reviewer: '' }), /wants "reviewer"/],
    ['a reviewer who wrote it', entry({ reviewer: 'entry-writer' }), /its reviewer entry-writer is one of its authors/],
    ['a reviewer who wrote it, in other case and spacing', entry({ reviewer: ' Entry-Writer ' }), /its reviewer  Entry-Writer  is one of its authors/],
    ['an unknown field', entry({ retire_everything: true }), /unknown field "retire_everything"/],
    ['an unknown field in a test', entry({ tests: t0((t) => { t.extra = 1; }) }), /tests\[0\] has an unknown field "extra"/],
    ['an unknown field in covered_by', entry({ tests: t0((t) => { t.covered_by.also = 'x'; }) }), /tests\[0\] wants one of "covered_by"/],
    ['no tests', entry({ tests: [] }), /wants "tests"/],
    ['a test with no name', entry({ tests: t0((t) => { delete t.name; }) }), /tests\[0\] wants "name"/],
    ['a test named twice', entry({ tests: [...TESTS(), TESTS()[0]] }), /names "a1" twice/],
    ['no expected result', entry({ tests: t0((t) => { t.tree = 'passes'; }) }), /tests\[0\] wants "tree"/],
    ['failing with no first error', entry({ tests: TESTS().map((t) => (t.name === 'a3' ? { ...t, error: undefined } : t)) }), /tests\[2\] wants "error"/],
    ['an error on a test not failing', entry({ tests: t0((t) => { t.error = 'E'; }) }), /tests\[0\] wants "error"/],
    ['no reason', entry({ tests: t0((t) => { delete t.why; }) }), /tests\[0\] wants "why"/],
    ['no covering test and not the split tool', entry({ tests: t0((t) => { delete t.covered_by; }) }), /tests\[0\] wants one of "covered_by"/],
    ['both', entry({ tests: t0((t) => { t.split_tool = { ...TOOL }; }) }), /tests\[0\] wants one of "covered_by"/],
    ['a covering test with no name', entry({ tests: t0((t) => { t.covered_by = { file: C }; }) }), /tests\[0\] wants one of "covered_by"/],
    ['the split tool with no CI job', entry({ tests: TESTS().map((t) => (t.name === 'a2' ? { ...t, split_tool: { ships_nothing: 'x' } } : t)) }), /tests\[1\] wants one of "covered_by"/],
    ['not JSON', '{ nope', /not JSON/],
    ['over its size limit', JSON.stringify({ pad: 'x'.repeat(256 * 1024) }), /over 262144 bytes/],
  ];
  for (const [what, e, why] of cases) {
    const r = judge(e);
    assert.equal(r.stale.length, 1, `${what}: stale`);
    assert.match(r.stale[0].why.join('; '), why, `${what}: says why`);
    assert.deepEqual(r.retired, [], `${what}: retires nothing`);
    assert.equal(r.failing.length, 3, `${what}: a1, a2 and a3 stay failing`);
  }
  for (const [what, to] of [['a dangling link', path.join(tmp, 'nowhere.json')], ['a link to a good entry', null]]) {
    const root = path.join(tmp, `root-${++n}`);
    write(path.join(root, A), TEXT);
    write(path.join(root, C), 'c\n');
    const good = path.join(tmp, `good-${n}.json`);
    write(good, JSON.stringify(entry()));
    fs.mkdirSync(path.join(root, DIR), { recursive: true });
    fs.symlinkSync(to ?? good, path.join(root, entryPath(A)));
    const r = readRetired({ root, source: SRC, tree: TREE, failing: compare(SRC, TREE) });
    assert.deepEqual(r.stale.map((s) => s.why.join('; ')), ['not a file'], `${what}: stale, not a file`);
    assert.deepEqual(r.retired, [], `${what}: retires nothing`);
  }
  // the folder, or a folder above it, a link: one stale row for the folder, nothing read through it
  for (const [what, linked] of [['the folder a link', DIR], ['a folder above it a link', 'test/split/ledger']]) {
    const root = path.join(tmp, `root-${++n}`);
    write(path.join(root, A), TEXT);
    write(path.join(root, C), 'c\n');
    const away = path.join(tmp, `away-${n}`);
    write(path.join(away, path.relative(linked, DIR), `${A.slice('test/'.length)}.json`), JSON.stringify(entry()));
    fs.mkdirSync(path.dirname(path.join(root, linked)), { recursive: true });
    fs.symlinkSync(away, path.join(root, linked));
    const r = readRetired({ root, source: SRC, tree: TREE, failing: compare(SRC, TREE) });
    assert.deepEqual(r.stale, [{ entry: DIR, why: [`${linked} is a link, not a folder`] }], `${what}: stale`);
    assert.deepEqual(r.retired, [], `${what}: retires nothing`);
    assert.equal(r.failing.length, 3, `${what}: a1, a2 and a3 stay failing`);
  }
  {
    const root = path.join(tmp, `root-${++n}`);
    write(path.join(root, A), TEXT);
    write(path.join(root, DIR), 'not a folder\n');
    const r = readRetired({ root, source: SRC, tree: TREE, failing: compare(SRC, TREE) });
    assert.deepEqual(r.stale, [{ entry: DIR, why: [`${DIR} is not a folder`] }], 'the folder a file: stale');
  }
  // anything in the folder but README.md and entries is stale, never passed over
  {
    const root = path.join(tmp, `root-${++n}`);
    write(path.join(root, A), TEXT);
    write(path.join(root, C), 'c\n');
    write(path.join(root, entryPath(A)), JSON.stringify(entry()));
    write(path.join(root, DIR, 'README.md'), '# r\n');
    write(path.join(root, DIR, 'b.test.mjs.JSON'), '{}');
    write(path.join(root, DIR, 'notes.txt'), 'n\n');
    write(path.join(root, DIR, 'sub', 'x.test.mjs.json'), '{}');
    const r = readRetired({ root, source: SRC, tree: TREE, failing: compare(SRC, TREE) });
    assert.deepEqual(r.stale.map((s) => `${s.entry}: ${s.why.join('; ')}`), [
      `${DIR}/b.test.mjs.JSON: not an entry: an entry's name ends in .json`,
      `${DIR}/notes.txt: not an entry: an entry's name ends in .json`,
      `${DIR}/sub: not an entry: entries sit in the folder itself, not under it`,
    ], 'each other item is stale, with its name');
    assert.deepEqual(keys(r.retired), [`${A}|a1`, `${A}|a2`, `${A}|a3`], 'and the good entry beside them still retires');
  }
  // README.md is passed over only as a plain file: a link or a folder by that name is stale too
  for (const [what, make, why] of [
    ['README.md a link', (at) => fs.symlinkSync(path.join(tmp, 'nowhere.md'), at), "not an entry: an entry's name ends in .json"],
    ['README.md a folder', (at) => fs.mkdirSync(at), 'not an entry: entries sit in the folder itself, not under it'],
  ]) {
    const root = path.join(tmp, `root-${++n}`);
    write(path.join(root, A), TEXT);
    write(path.join(root, C), 'c\n');
    write(path.join(root, entryPath(A)), JSON.stringify(entry()));
    make(path.join(root, DIR, 'README.md'));
    const r = readRetired({ root, source: SRC, tree: TREE, failing: compare(SRC, TREE) });
    assert.deepEqual(r.stale, [{ entry: `${DIR}/README.md`, why: [why] }], `${what}: stale`);
  }
});

test('RT3 the README gives the contract and the conditions of the design\'s Retired tests', () => {
  const md = fs.readFileSync(new URL(`../${DIR}/README.md`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
  assert.match(md, /parity-retired@1/, 'it names the contract');
  for (const field of ['"file"', '"source_sha256"', '"authors"', '"reviewer"', '"tests"', '"name"', '"tree"', '"absent"', '"skipped"', '"fails"', '"error"', '"why"', '"covered_by"', '"split_tool"', '"ships_nothing"', '"ci_job"']) assert.ok(md.includes(field), `it names ${field}`);
  for (const rule of [/can't run on the package as it is/, /failing, or being slow to fix, is not enough/i, /wrote neither the port nor the entry/, /opens it/, /checks nothing we ship/, /kit CI job where it still runs/, /only the tool's own tests/, /a field the contract doesn't name/, /compared trimmed and in lower case/, /a link, not a folder/, /anything else in the folder/i]) assert.match(md, rule);
});

// ---- done-when 2: counted as retired, listed, "clean except for N retired" ----
test('RT4 with only listed tests left the report reads "clean except for N retired", never clean or 1:1', () => {
  const j = judge(entry());
  const r = { ...CLEAN, failing: j.failing, retired: j.retired, retired_stale: j.stale };
  r.clean = isClean(r);
  assert.equal(r.clean, false, 'isClean is false');
  const md = summary(r);
  assert.match(md, /^# parity@1 at ffffffff: clean except for 3 retired\n/, 'the title');
  assert.ok(md.includes("- Retired tests: 3 (2 covered by another test; 1 about the split tool, which the package doesn't have)\n"), 'the split tool counted apart');
  assert.ok(!md.includes('1:1') && !/^# .*: clean(?! except)/m.test(md), 'never "clean" or "1:1"');
  assert.match(md, /## Retired tests \(3\)\n\n- `test\/a\.test\.mjs`: a1 \(absent in the tree\): it compares with the old page; covered by `test\/c\.test\.mjs`: c1\n- `test\/a\.test\.mjs`: a2 \(skipped in the tree\): it runs the split tool; about the split tool: it reads only test\/split\/split\.mjs, which the package leaves out; still runs in kit \(24, rest 3\/12\)\n- `test\/a\.test\.mjs`: a3 \(fails "E3" in the tree\): it reads the old page; covered by `test\/c\.test\.mjs`: c1\n/, 'every retired test listed with its reason');
  const many = Array.from({ length: 250 }, (_, i) => ({ file: A, name: `r${i}`, tree: 'absent', why: 'w', covered_by: { file: C, name: 'c1' } }));
  const all = summary({ ...CLEAN, retired: many, retired_stale: [], clean: false });
  assert.equal(all.split('\n').filter((l) => l.startsWith('- `test/a.test.mjs`: r')).length, 250, 'all 250 listed, never cut at 200');
  const other = { ...r, failing: [{ file: C, name: 'c2', why: 'fails in the tree' }] };
  other.clean = isClean(other);
  assert.match(summary(other), /^# parity@1 at ffffffff: not clean\n/, 'anything else left: not clean');
});

test('RT5 a file gone from the tree goes from failing only when every test it ran at the source is retired', () => {
  const tree = { files: [C], tests: [T(C, 'c1', 'pass')] };
  const all = TESTS().map((t) => ({ ...t, tree: 'absent', error: undefined })).concat([{ name: 'a4', tree: 'absent', why: 'w', covered_by: { file: C, name: 'c1' } }]);
  const r = judge(entry({ tests: all }), { tree });
  assert.deepEqual(r.stale, []);
  assert.equal(r.retired.length, 4);
  assert.deepEqual(r.failing, [], 'the file\'s "not in the tree" entry goes');
  const some = judge(entry({ tests: all.slice(0, 3) }), { tree });
  assert.deepEqual(some.failing, [{ file: A, name: null, why: 'not in the tree' }], 'with a4 unlisted it stays');
});

// ---- done-when 3: fails at the source still fails; stale entries ----
test('RT6 a listed test that fails at the source still fails the report', () => {
  const source = { ...SRC, tests: SRC.tests.map((t) => (t.name === 'a3' ? { ...t, status: 'fail' } : t)) };
  const r = judge(entry(), { source });
  assert.deepEqual(keys(r.failing), [`${A}|a3`], 'a3 stays failing');
  assert.deepEqual(keys(r.retired), [`${A}|a1`, `${A}|a2`], 'a1 and a2 retire, a3 does not');
});

test('RT13 of twin tests, the retired one takes its own row: its twin failing at the source keeps its why and error', () => {
  const twins = (first, second) => [T(A, 'a3', first[0], first[1]), T(A, 'a3', second[0], second[1])];
  const source = { files: [A, C], tests: [...twins(['fail'], ['pass']), T(C, 'c1', 'pass')] };
  const tree = { files: [A, C], tests: [...twins(['fail', { error: 'E5' }], ['fail', { error: 'E3' }]), T(C, 'c1', 'pass')] };
  const r = judge(entry({ tests: [TESTS()[2]] }), { source, tree });
  assert.deepEqual(r.stale, []);
  assert.deepEqual(keys(r.retired), [`${A}|a3`], 'the second retires');
  assert.deepEqual(r.failing.map(({ file, name, why, error }) => ({ file, name, why, error })), [{ file: A, name: 'a3', why: 'fails in the tree; fails at the source too', error: 'E5' }], 'the first stays, with its own why and error');
});

test('RT7 an entry is stale, retiring nothing, when its test is gone, passes, changed at the source, or ends another way', () => {
  const swap = (side, name, change) => ({ ...side, tests: side.tests.map((t) => (t.file === A && t.name === name ? { ...t, ...change } : t)) });
  const cases = [
    ['a test gone at the source', { source: { ...SRC, tests: SRC.tests.filter((t) => t.name !== 'a1') } }, /"a1" is gone at the source/],
    ['a test passing in the tree', { tree: swap(TREE, 'a2', { status: 'pass' }) }, /"a2" passes in the tree/],
    ['the source text changed', { text: 'a, changed\n' }, /test\/a\.test\.mjs has changed at the source since its review/],
    ['the test file gone at the source', { text: null }, /test\/a\.test\.mjs is gone at the source/],
    ['absent expected, skipped found', { tree: { ...TREE, tests: [T(A, 'a1', 'skip'), ...TREE.tests] } }, /"a1" ends skipped in the tree; the entry expects absent/],
    ['another first error', { tree: swap(TREE, 'a3', { error: 'E4' }) }, /"a3" fails in the tree with "E4"; the entry expects "E3"/],
    ['skipped at the source', { source: swap(SRC, 'a2', { status: 'skip' }) }, /"a2" doesn't run at the source/],
    ['failing at the source and passing in the tree', { source: swap(SRC, 'a2', { status: 'fail' }), tree: swap(TREE, 'a2', { status: 'pass' }) }, /"a2" passes in the tree/],
    ['its covering test failing in the tree', { tree: { ...TREE, tests: TREE.tests.map((t) => (t.file === C ? { ...t, status: 'fail' } : t)) } }, /its covering test test\/c\.test\.mjs > c1 doesn't pass in the tree/],
    ['its covering test passing with a failing twin', { tree: { ...TREE, tests: [...TREE.tests, T(C, 'c1', 'fail')] } }, /its covering test test\/c\.test\.mjs > c1 doesn't pass in the tree/],
  ];
  for (const [what, o, why] of cases) {
    const r = judge(entry(), o);
    assert.equal(r.stale.length, 1, `${what}: stale`);
    assert.match(r.stale[0].why.join('; '), why, `${what}: says why`);
    assert.deepEqual(r.retired, [], `${what}: retires nothing`);
  }
});

test('RT8 a stale entry keeps the report from being clean, and the report lists it', () => {
  const r = { ...CLEAN, retired: [], retired_stale: [{ entry: entryPath(A), file: A, why: ['"a2" passes in the tree'] }] };
  assert.equal(isClean(r), false, 'not clean with nothing else left');
  r.clean = false;
  const md = summary(r);
  assert.match(md, /^# parity@1 at ffffffff: not clean\n/);
  assert.match(md, /- Stale retired entries: 1\n/);
  assert.match(md, /## Stale retired entries \(1\)\n\n- `test\/split\/ledger\/retired\/a\.test\.mjs\.json`: "a2" passes in the tree\n/);
});

// ---- done-when 4: the first error line, cut, and the report's size ----
const FAIL_TAP = (dir, long = 'x') => [
  '# test/x.test.mjs',
  'TAP version 13',
  '# Subtest: outer',
  '    # Subtest: inner fails',
  '    not ok 1 - inner fails',
  '      ---',
  '      duration_ms: 3.1',
  `      location: '${dir}/test/x.test.mjs:4:11'`,
  "      failureType: 'testCodeFailure'",
  '      error: |-',
  '        one is not two',
  '        second line',
  "      code: 'ERR_ASSERTION'",
  '      stack: |-',
  `        TestContext.<anonymous> (${dir}/test/x.test.mjs:5:46)`,
  '        Test.runInAsyncScope (node:async_hooks:203:9)',
  '      ...',
  '    1..1',
  'not ok 1 - outer',
  '  ---',
  `  location: '${dir}/test/x.test.mjs:3:1'`,
  "  failureType: 'subtestsFailed'",
  "  error: '1 subtest failed'",
  '  ...',
  '# Subtest: throws',
  'not ok 2 - throws',
  '  ---',
  `  location: '${dir}/test/x.test.mjs:7:1'`,
  `  error: 'it''s ${long}'`,
  '  stack: |-',
  `    dep (${dir}/node_modules/p/test/x.test.mjs:99:1)`,
  `    helper (${dir}/test/lib/h.mjs:2:9)`,
  `    TestContext.<anonymous> (${dir}/test/x.test.mjs:8:30)`,
  '  ...',
  '# Subtest: passes',
  'ok 3 - passes',
  '# Subtest: later',
  'not ok 4 - later # TODO not yet',
  '  ---',
  `  location: '${dir}/test/x.test.mjs:11:1'`,
  "  error: 'todo boom'",
  '  ...',
  '1..4',
].join('\n');

test('RT9 each failing test holds its error\'s first line and the line of its file that raised it', () => {
  const tests = parseTap(FAIL_TAP('file:///w/tree')).tests;
  assert.deepEqual(tests, [
    { file: 'test/x.test.mjs', name: 'outer > inner fails', status: 'fail', error: 'one is not two', error_at: 'test/x.test.mjs:5' },
    { file: 'test/x.test.mjs', name: 'outer', status: 'fail', error: '1 subtest failed', error_at: 'test/x.test.mjs:3' },
    { file: 'test/x.test.mjs', name: 'throws', status: 'fail', error: "it's x", error_at: 'test/x.test.mjs:8' },
    { file: 'test/x.test.mjs', name: 'passes', status: 'pass' },
    { file: 'test/x.test.mjs', name: 'later', status: 'fail', error: 'todo boom', error_at: 'test/x.test.mjs:11' },
  ], 'a failing # TODO test, which parseTap counts as failing, keeps its first error too');
  const source = parseTap(FAIL_TAP('/w/source').replace(/not ok/g, 'ok'));
  const row = compare(source, parseTap(FAIL_TAP('/w/tree'))).find((f) => f.name === 'throws');
  assert.deepEqual(row, { file: 'test/x.test.mjs', name: 'throws', why: 'fails in the tree', error: "it's x", error_at: 'test/x.test.mjs:8' }, 'the failing entry keeps them');
  const md = summary({ ...CLEAN, failing: [row], clean: false });
  assert.ok(md.includes('- `test/x.test.mjs`: throws (fails in the tree; first error "it\'s x" at test/x.test.mjs:8)\n'), 'the report shows them');
  assert.equal(firstError(['  duration_ms: 1'], 'test/x.test.mjs'), null, 'a block with neither gives null');
  const long = ['  error: |-', ...Array(200000).fill('    x'), "  location: '/w/test/x.test.mjs:7:1'"];
  assert.deepEqual(firstError(long, 'test/x.test.mjs'), { error: 'x', error_at: 'test/x.test.mjs:7' }, 'a block of 200,000 lines gives its first error');
});

test('RT12 a test with no YAML block keeps today\'s shape: no error fields', () => {
  assert.deepEqual(parseTap('# test/y.test.mjs\nTAP version 13\n# Subtest: n\nnot ok 1 - n\n').tests, [{ file: 'test/y.test.mjs', name: 'n', status: 'fail' }], 'a failure with no block keeps today\'s shape');
  assert.deepEqual(parseTap('# test/y.test.mjs\nTAP version 13\n# Subtest: p\nok 1 - p\n').tests, [{ file: 'test/y.test.mjs', name: 'p', status: 'pass' }], 'nor a passing one');
});

test('RT10 a first error past 200 characters is cut with a mark, and the report stays under its size limit', () => {
  const t = parseTap(FAIL_TAP('/w/tree', 'y'.repeat(5000))).tests.find((x) => x.name === 'throws');
  assert.equal(t.error, `it's ${'y'.repeat(195)} …[cut]`, 'cut at 200 with its mark');
  const emoji = String.fromCodePoint(0x1f600);
  const e = parseTap(FAIL_TAP('/w/tree', `${'y'.repeat(194)}${emoji}${'z'.repeat(50)}`)).tests.find((x) => x.name === 'throws').error;
  assert.equal(e, `it's ${'y'.repeat(194)}${emoji} …[cut]`, 'a character across 200 is kept whole: the cut counts characters');
  assert.equal(Buffer.from(e, 'utf8').toString('utf8'), e, 'and it reads back the same from UTF-8');
  const failing = Array.from({ length: 400 }, (_, i) => ({ file: 'test/x.test.mjs', name: `${i} ${'n'.repeat(4000)}`, why: 'fails in the tree', error: t.error, error_at: 'test/x.test.mjs:8' }));
  const md = summary({ ...CLEAN, failing, clean: false });
  assert.ok(Buffer.byteLength(md) <= 512 * 1024, `parity.md is ${Buffer.byteLength(md)} bytes`);
  assert.ok(md.endsWith('- … cut at 524288 bytes: parity.json has the whole report\n'), 'and says it was cut');
  const rows = md.split('\n').filter((l) => l.startsWith('- `test/x.test.mjs`: '));
  assert.ok(rows.length > 0 && rows.every((l) => l.endsWith(' at test/x.test.mjs:8)')), 'cut at a line\'s end: every row kept is whole');
});

// ---- done-when 5 and end to end: report() lists the left-out helpers and the retired tests ----
test('RT11 report() lists differing\'s leftOut files with their why, never under passed or failed, and the retired tests', async () => {
  const repo = path.join(tmp, 'repo');
  write(path.join(repo, 'test/split/parity.mjs'), '');
  snapshot(repo, 'baseline');
  const sha = gitOf(repo)(['rev-parse', 'HEAD']).trim();
  const work = path.join(tmp, 'work');
  const tap = (dir, bad) => [
    `# ${A}`, 'TAP version 13',
    '# Subtest: a1', `${bad ? 'not ' : ''}ok 1 - a1`, ...(bad ? ['  ---', `  location: '${dir}/${A}:2:1'`, "  error: 'E1'", '  ...'] : []),
    '# Subtest: a2', 'ok 2 - a2',
    `# ${C}`, 'TAP version 13', '# Subtest: c1', 'ok 1 - c1', '',
  ].join('\n');
  for (const side of ['source', 'tree']) { write(path.join(work, side, A), TEXT); write(path.join(work, side, C), 'c\n'); }
  write(path.join(work, 'tree', 'test/lib/cli-source.mjs'), 'helper\n');
  write(path.join(work, 'source', entryPath(A)), JSON.stringify(entry({ tests: [{ name: 'a1', tree: 'fails', error: 'E1', why: 'it reads the old page', covered_by: { file: C, name: 'c1' } }] })));
  write(path.join(work, 'build.json'), JSON.stringify({ sha, files: [A, C], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: CLEAN.startup }));
  write(path.join(work, 'parts', `${FILES_PART.key}.json`), JSON.stringify({ part: 'files', source: parseTap(tap(`${work}/source`, false)), tree: parseTap(tap(`${work}/tree`, true)) }));
  const r = await report({ sha, repo, work, mainRef: 'main' });
  const md = fs.readFileSync(path.join(work, 'parity.md'), 'utf8');
  assert.deepEqual(r.left_out, [{ file: 'test/lib/cli-source.mjs', why: "the split's helper, written by the tests area's rules" }], 'parity.json lists it');
  assert.equal(r.counts.left_out, 1);
  assert.ok(!r.failing.some((f) => f.file === 'test/lib/cli-source.mjs') && !r.differing.some((d) => d.file === 'test/lib/cli-source.mjs'), 'never failing or differing');
  assert.match(md, /## Left out of the comparison \(1\)\n\n- `test\/lib\/cli-source\.mjs`: the split's helper, written by the tests area's rules\n/, 'parity.md lists it with its why');
  assert.equal(md.split('cli-source.mjs').length, 2, 'and nowhere else');
  assert.deepEqual(keys(r.retired), [`${A}|a1`], 'a1 retired through report()');
  assert.equal(r.counts.retired, 1);
  assert.equal(r.clean, false);
  assert.match(md, /^# parity@1 at [0-9a-f]{8}: clean except for 1 retired\n/);
});

// ---- kit-1950: a retired test's own read of an old page doesn't keep its file among the unported ----
const PAGE_TEST = (name) => `test(${JSON.stringify(name)}, { skip: false }, () => {\n  // ) an odd one\n  const page = fs.readFileSync('docs/devteam/dashboard/index.html', 'utf8');\n  vm.runInNewContext(page);\n});\n`;
const VM = "import vm from 'node:vm';\n";
const R = (...names) => names.map((name) => ({ file: A, name }));

test('RT13 unportedVm passes over only the calls of the retired tests', () => {
  const list = (text, retired, ran = []) => {
    const root = path.join(tmp, `vm-${++n}`);
    for (const side of ['source', 'tree']) write(path.join(root, side, A), text);
    return unportedVm({ source: path.join(root, 'source'), tree: path.join(root, 'tree'), ...(retired ? { retired, ran } : {}) });
  };
  const one = VM + PAGE_TEST("the page's") + "test('live', () => {});\n";
  assert.deepEqual(list(one), [A], 'nothing retired: listed');
  assert.deepEqual(list(one, R("the page's")), [], 'its only page-reading test retired: not listed');
  assert.deepEqual(list(one, [{ file: C, name: "the page's" }]), [A], "another file's retired test: listed");
  for (const [what, text, names, ran] of [
    ['a live test reads it too', VM + PAGE_TEST('old') + PAGE_TEST('live'), ['old']],
    ['a helper outside the retired test reads it', `${VM}const page = () => fs.readFileSync('docs/devteam/dashboard/index.html', 'utf8');\ntest('old', () => page());\ntest('live', () => page());\n`, ['old']],
    ['a live test nested in another has the retired name', `${VM}test('old', () => {});\ntest('live', async (t) => {\n  test('old', () => fs.readFileSync('docs/devteam/dashboard/index.html', 'utf8'));\n});\n`, ['old', 'old']],
    ['two tests of one name, one of them retired', VM + PAGE_TEST('old') + PAGE_TEST('old'), ['old']],
    ['a name that only starts the same', VM + PAGE_TEST('old one'), ['old']],
    ['a live subtest inside the retired test reads it', `${VM}test('old', async (t) => {\n  const { it } = start(t);\n  await it('live', () => fs.readFileSync('docs/devteam/dashboard/index.html', 'utf8'));\n});\n`, ['old'], R('old', 'old > live')],
    ['a helper of another name, which may register more than one test', VM + PAGE_TEST('old').replace('test(', 'twoTest('), ['old']],
    ['a call that never closes', `${VM}test('old', () => {\n  fs.readFileSync('docs/devteam/dashboard/index.html', 'utf8');\n`, ['old']],
  ]) assert.deepEqual(list(text, R(...names), ran), [A], `${what}: listed`);
  assert.deepEqual(list(VM + PAGE_TEST('old') + PAGE_TEST('old'), R('old', 'old')), [], 'both tests of one name retired: not listed');
});

test('RT14 report() lists a file until every page-reading test in it is retired by an entry that holds', async () => {
  const repo = path.join(tmp, 'repo-vm'), work = path.join(tmp, 'work-vm');
  write(path.join(repo, 'test/split/parity.mjs'), '');
  snapshot(repo, 'baseline');
  const sha = gitOf(repo)(['rev-parse', 'HEAD']).trim();
  const FILES = { 'test/held.test.mjs': ['old'], 'test/stale.test.mjs': ['old'], 'test/some.test.mjs': ['old', 'live'], 'test/sub.test.mjs': ['old', 'old > live'] };
  const side = (skip) => ({ files: [...Object.keys(FILES), C], tests: [...Object.entries(FILES).flatMap(([f, names]) => names.map((name) => T(f, name, skip && name === 'old' ? 'skip' : 'pass'))), T(C, 'c1', 'pass')], timed_out: [] });
  for (const [f, names] of Object.entries(FILES)) {
    const text = VM + names.filter((x) => !x.includes(' > ')).map(PAGE_TEST).join('');
    for (const s of ['source', 'tree']) write(path.join(work, s, f), text);
    write(path.join(work, 'source', entryPath(f)), JSON.stringify(entry({ file: f, source_sha256: sha256(f === 'test/stale.test.mjs' ? 'an older text' : text), tests: [{ name: 'old', tree: 'skipped', why: 'it compares with the old page', covered_by: { file: C, name: 'c1' } }] })));
  }
  for (const s of ['source', 'tree']) write(path.join(work, s, C), 'c\n');
  write(path.join(work, 'build.json'), JSON.stringify({ sha, files: [...Object.keys(FILES), C], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: CLEAN.startup }));
  write(path.join(work, 'parts', `${FILES_PART.key}.json`), JSON.stringify({ part: 'files', source: side(false), tree: side(true) }));
  const r = await report({ sha, repo, work, mainRef: 'main' });
  assert.deepEqual(r.retired.map((x) => x.file), ['test/held.test.mjs', 'test/some.test.mjs', 'test/sub.test.mjs'], 'the entries that hold');
  assert.deepEqual(r.retired_stale.map((x) => x.file), ['test/stale.test.mjs'], 'the stale one');
  assert.deepEqual(r.unported_vm, ['test/some.test.mjs', 'test/stale.test.mjs', 'test/sub.test.mjs'], 'a stale entry, or one covering only some page-reading tests or subtests, hides nothing');
});
