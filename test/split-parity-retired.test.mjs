// The parity report's retired list (parity-retired@1, test/split/ledger/retired/README.md) and each
// failure's first error line (kit-1760). Entries, TAP and reports are built here; no test suite runs.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILES_PART, compare, firstError, gitOf, isClean, parseTap, readRetired, report, sha256, snapshot, summary } from './split/parity.mjs';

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
});

test('RT12 a test with no YAML block keeps today\'s shape: no error fields', () => {
  assert.deepEqual(parseTap('# test/y.test.mjs\nTAP version 13\n# Subtest: n\nnot ok 1 - n\n').tests, [{ file: 'test/y.test.mjs', name: 'n', status: 'fail' }], 'a failure with no block keeps today\'s shape');
  assert.deepEqual(parseTap('# test/y.test.mjs\nTAP version 13\n# Subtest: p\nok 1 - p\n').tests, [{ file: 'test/y.test.mjs', name: 'p', status: 'pass' }], 'nor a passing one');
});

test('RT10 a first error past 200 characters is cut with a mark, and the report stays under its size limit', () => {
  const t = parseTap(FAIL_TAP('/w/tree', 'y'.repeat(5000))).tests.find((x) => x.name === 'throws');
  assert.equal(t.error, `it's ${'y'.repeat(195)} …[cut]`, 'cut at 200 with its mark');
  const failing = Array.from({ length: 400 }, (_, i) => ({ file: 'test/x.test.mjs', name: `${i} ${'n'.repeat(4000)}`, why: 'fails in the tree', error: t.error, error_at: 'test/x.test.mjs:8' }));
  const md = summary({ ...CLEAN, failing, clean: false });
  assert.ok(Buffer.byteLength(md) <= 512 * 1024, `parity.md is ${Buffer.byteLength(md)} bytes`);
  assert.ok(md.endsWith('- … cut at 524288 bytes: parity.json has the whole report\n'), 'and says it was cut');
});
