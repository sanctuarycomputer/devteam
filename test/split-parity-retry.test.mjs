// The parity report and run.mjs's retries (kit-1744): a file run.mjs runs again is printed a second
// time, under a header ending "(retry: …)". Its tests are that file's, and the last run is the one
// that counts. The text is cut from the output of a parity run's rest 9/12; nothing is run here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rowFor } from './run.mjs';
import { parseTap } from './split/parity.mjs';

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
