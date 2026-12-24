// The parity report and run.mjs's retries (kit-1744): a file run.mjs runs again is printed a second
// time, under a header ending "(retry: …)". Its tests are that file's, and the last run is the one
// that counts. The text is cut from the output of a parity run's rest 9/12; no test file is run here. R5 and R6
// (kit-1953): a file that passed only on its retry is named in the report, and changes no verdict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rowFor } from './run.mjs';
import { judgeStartup, parseTap, report } from './split/parity.mjs';

const LISTED = ' (retry: it failed once, and test/flaky.json lists it)';
const DETECT = ' (retry: it failed once and test/flaky.json does not list it; this retry only tells a flake from a real failure, the run fails either way)';
const UNLISTED = 'failed (exit 1), then passed on its retry: flaky, not listed in test/flaky.json';
const runner = fs.readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');
const BEARER = 'test/gateway-bearer.test.mjs', POINTER = 'test/split-hub-pointer.test.mjs';

const output = (suffix, { h1 = 'not ok', p1 = 'not ok', row = 'failed (exit 1), and on its retry failed (exit 1)', flaky = null, seconds = 0.8 } = {}) => [
  `# ${POINTER}`,
  'TAP version 13',
  '# Subtest: H1: the whole overlay applies',
  'not ok 1 - H1: the whole overlay applies',
  '# Subtest: P1: the hub runs from the install',
  'not ok 2 - P1: the hub runs from the install',
  '# Subtest: P2: the hub stays up',
  'ok 3 - P2: the hub stays up',
  '1..3',
  `# ${BEARER}`,
  'TAP version 13',
  '# Subtest: B15: a grant reads',
  'ok 1 - B15: a grant reads',
  '# Subtest: B16: a grant says',
  'ok 2 - B16: a grant says',
  '1..2',
  `# ${POINTER}${suffix}`,
  'TAP version 13',
  '# Subtest: H1: the whole overlay applies',
  `${h1} 1 - H1: the whole overlay applies`,
  '# Subtest: P1: the hub runs from the install',
  `${p1} 2 - P1: the hub runs from the install`,
  '# Subtest: P2: the hub stays up',
  'ok 3 - P2: the hub stays up',
  '1..3',
  '',
  'summary: 2 files, concurrency 4',
  rowFor({ file: POINTER, run: 1, seconds, result: row, timeout: 300, repeat: 1, flaky }),
  rowFor({ file: BEARER, run: 1, seconds: 4.2, result: 'ok', timeout: 300, repeat: 1 }),
].join('\n');
const of = (r, file) => r.tests.filter((t) => t.file === file).map((t) => `${t.name}: ${t.status}`);

test('R1: the tests after a "(retry: …)" header are credited to the retried file, not to the file printed before it', () => {
  for (const suffix of [LISTED, DETECT]) {
    assert.ok(runner.includes(`'${suffix}'`), `run.mjs still prints${suffix}`);
    const r = parseTap(output(suffix));
    assert.deepEqual(of(r, BEARER), ['B15: a grant reads: pass', 'B16: a grant says: pass'], 'the file before the retry keeps its own tests alone');
    assert.deepEqual(of(r, POINTER).slice(-3), ['H1: the whole overlay applies: fail', 'P1: the hub runs from the install: fail', 'P2: the hub stays up: pass']);
    assert.deepEqual(r.files, [BEARER, POINTER]);
  }
});

test('R2: a retry drops that file\'s first run, so each test counts once, with its last result', () => {
  const r = parseTap(output(LISTED, { p1: 'ok' }));
  assert.deepEqual(of(r, POINTER), ['H1: the whole overlay applies: fail', 'P1: the hub runs from the install: pass', 'P2: the hub stays up: pass']);
  assert.deepEqual(of(r, BEARER), ['B15: a grant reads: pass', 'B16: a grant says: pass'], 'another file\'s tests stay');
  assert.equal(of(parseTap(output('')), POINTER).length, 6, 'only a retry\'s header drops them: a plain one that comes twice keeps both runs');
});

test('R3: a listed file that passes on its retry has no failure', () => {
  for (const seconds of [0.8, 290]) { // 290: its row also says near timeout
    const text = output(LISTED, { h1: 'ok', p1: 'ok', row: 'ok', flaky: 'failed (exit 1)', seconds });
    assert.match(text, seconds === 290 ? /ok, FLAKY \(first run failed \(exit 1\)\), near timeout$/m : /ok, FLAKY \(first run failed \(exit 1\)\)$/m);
    assert.deepEqual(parseTap(text).tests.filter((t) => t.status === 'fail'), [], `no failure at ${seconds} s`);
  }
});

test('R4: an unlisted file that passes on its retry stays one failure, with its row as the reason', () => {
  assert.ok(runner.includes(UNLISTED.replace('failed (exit 1)', '${first.result}')), 'run.mjs still writes that row');
  const r = parseTap(output(DETECT, { h1: 'ok', p1: 'ok', row: UNLISTED }));
  assert.deepEqual(r.tests.filter((t) => t.status === 'fail'), [{ file: POINTER, name: null, status: 'fail', why: UNLISTED }]);
});

const FIRST = ['H1: the whole overlay applies', 'P1: the hub runs from the install'];
test('R5: parseTap names each file that passed only on its retry, with how its first run ended, the tests that failed in it and whether flaky.json lists it', () => {
  const listed = { file: POINTER, first: 'failed (exit 1)', tests: FIRST, listed: true };
  for (const seconds of [0.8, 290]) assert.deepEqual(parseTap(output(LISTED, { h1: 'ok', p1: 'ok', row: 'ok', flaky: 'failed (exit 1)', seconds })).retried, [listed], `listed, at ${seconds} s`);
  for (const seconds of [0.8, 290]) assert.deepEqual(parseTap(output(DETECT, { h1: 'ok', p1: 'ok', row: UNLISTED, seconds })).retried, [{ ...listed, listed: false }], `not listed, at ${seconds} s`);
  assert.deepEqual(parseTap(output(LISTED)).retried, [], 'a file that failed its retry too did not pass on it');
  const hung = [`# ${BEARER}`, 'ok 1 - a', `# ${BEARER}${LISTED}`, 'ok 1 - a', 'ok 2 - b', 'summary: 1 files, concurrency 1', rowFor({ file: BEARER, run: 1, seconds: 1, result: 'ok', timeout: 300, repeat: 1, flaky: 'timed out' })].join('\n');
  assert.deepEqual(parseTap(hung).retried, [{ file: BEARER, first: 'timed out', tests: [], listed: true }], 'a first run that ran out of time, with no failing test');
  const nested = [`# ${BEARER}`, '# Subtest: suite', '    # Subtest: leaf', '    not ok 1 - leaf', 'not ok 1 - suite', `not ok 2 - ${BEARER}`, `# ${BEARER}${LISTED}`, 'ok 1 - suite', 'summary: 1 files, concurrency 1', rowFor({ file: BEARER, run: 1, seconds: 1, result: 'ok', timeout: 300, repeat: 1, flaky: 'failed (exit 1)' })].join('\n');
  assert.deepEqual(parseTap(nested).retried.map((x) => x.tests), [['suite > leaf']], 'a nested test by its path, without its parent or the entry named after the file');
});

test('R6: report() lists them per side in parity.json and parity.md, and failing, not_compared and clean are what they are without the list', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-retry-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const repo = path.join(d, 'repo'), work = path.join(d, 'work');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const git = (...a) => { const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  // the page commits are counted from the commit that adds parity.mjs
  fs.mkdirSync(path.join(repo, 'test/split'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'test/split/parity.mjs'), '');
  git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-q', '-m', 'the parity run');
  const sha = git('rev-parse', 'HEAD');
  for (const f of ['source', 'tree', 'parts']) fs.mkdirSync(path.join(work, f), { recursive: true });
  fs.writeFileSync(path.join(work, 'build.json'), JSON.stringify({ sha, files: [POINTER, BEARER], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: judgeStartup({ runs: 50, source_ms: 100, tree_ms: 100 }) }));
  const made = async (source, tree) => {
    fs.writeFileSync(path.join(work, 'parts/files.json'), JSON.stringify({ part: 'files', source, tree }));
    await report({ sha, repo, work, mainRef: 'main' });
    return { r: JSON.parse(fs.readFileSync(path.join(work, 'parity.json'), 'utf8')), md: fs.readFileSync(path.join(work, 'parity.md'), 'utf8') };
  };
  const passed = parseTap(output(LISTED, { h1: 'ok', p1: 'ok', row: 'ok', flaky: 'failed (exit 1)' }));
  const unlisted = parseTap(output(DETECT, { h1: 'ok', p1: 'ok', row: UNLISTED }));
  const row = { file: POINTER, first: 'failed (exit 1)', tests: FIRST };
  const line = (where, tail = '') => `- \`${POINTER}\` ${where}: first run failed (exit 1): ${FIRST.join('; ')}${tail}\n`;

  const { r, md } = await made(unlisted, passed);
  assert.deepEqual(r.retried, { source: [{ ...row, listed: false }], tree: [{ ...row, listed: true }] });
  assert.ok(md.includes('- Passed only on a retry (information only): 1 in the tree, 1 at the source\n'), `parity.md lacks the count line:\n${md}`);
  assert.ok(md.includes(`## Passed only on a retry, information only (2)\n\n${line('in the tree')}${line('at the source', ' (not listed for it in test/flaky.json)')}`), `parity.md lacks the section:\n${md}`);
  assert.deepEqual([r.clean, r.failing, r.not_compared], [true, [], []], 'a listed retry in the tree leaves the report clean');

  // an unlisted one in the tree still fails; and a part written before the list existed reads as none
  const without = ({ retried, ...x }) => x;
  const verdict = ({ r: x }) => [x.clean, x.failing, x.not_compared, x.counts];
  const red = await made(passed, unlisted), old = await made(without(passed), without(unlisted));
  assert.deepEqual(red.r.failing, [{ file: POINTER, name: null, why: `fails in the tree (${UNLISTED})` }]);
  assert.equal(red.r.clean, false);
  assert.deepEqual(verdict(old), verdict(red), 'the list changes no verdict');
  assert.deepEqual(old.r.retried, { source: [], tree: [] });
  assert.ok(old.md.includes('- Passed only on a retry (information only): 0 in the tree, 0 at the source\n') && !old.md.includes('## Passed only on a retry'), old.md);
});
