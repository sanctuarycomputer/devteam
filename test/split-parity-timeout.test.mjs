// The parity report and test files that ran out of time (kit-1752) or crashed (kit-1753): the tests such a
// file didn't reach can't be compared, so the report names the file and isn't clean. Each case goes through testPart and
// report, with a stand-in for run.mjs that prints a given output. No test suite runs here.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rowFor } from './run.mjs';
import { FILES_PART, PARTS, compare, gitOf, parseTap, isClean, report, snapshot, testPart } from './split/parity.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-timeout-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };

const LATE = 'test/late.test.mjs', FINE = 'test/fine.test.mjs';
const LISTED = ' (retry: it failed once, and test/flaky.json lists it)';
const runner = fs.readFileSync(new URL('./run.mjs', import.meta.url), 'utf8');

// a repository whose one commit adds parity.mjs, the page ledger's baseline: nothing else is unclean
const repo = path.join(tmp, 'repo');
write(path.join(repo, 'test/split/parity.mjs'), '');
snapshot(repo, 'baseline');
const sha = gitOf(repo)(['rev-parse', 'HEAD']).trim();

// a test that starts with ! fails
const tap = (file, suffix, tests) => [`# ${file}${suffix}`, 'TAP version 13', ...tests.map((t) => [t.replace(/^!/, ''), t.startsWith('!')]).flatMap(([t, bad], i) => [`# Subtest: ${t.split(' #')[0]}`, `${bad ? 'not ' : ''}ok ${i + 1} - ${t}`])];
const ALL = ['t1', 't2', 't3'];
// run.mjs's output: FINE passes; LATE's first run, its retry when there is one, and its row
// fine, fineResult: FINE's tests and row
const output = ({ first = ALL, retry = null, result = 'ok', flaky = null, seconds = 300, fine = ['f1'], fineResult = 'ok' } = {}) => [
  ...tap(LATE, '', first), ...tap(FINE, '', fine), ...(retry ? tap(LATE, LISTED, retry) : []),
  '', 'summary: 2 files, concurrency 4',
  rowFor({ file: LATE, run: 1, seconds, result, timeout: 300, repeat: 1, flaky }),
  rowFor({ file: FINE, run: 1, seconds: 1, result: fineResult, timeout: 300, repeat: 1 }), '',
].join('\n');

let n = 0;
// parts: the parts to run, each with its own outputs (the rest of test.yml's are empty); without it, one part
async function parity({ source = output({ seconds: 1 }), tree = output({ seconds: 1 }), parts = null }) {
  const work = path.join(tmp, `work-${++n}`);
  const says = (o) => { for (const [side, text] of Object.entries(o)) write(path.join(work, side, 'out.txt'), text); };
  says({ source, tree });
  for (const side of ['source', 'tree']) {
    for (const f of [LATE, FINE]) write(path.join(work, side, f), '');
    write(path.join(work, side, 'test/run.mjs'), "import fs from 'node:fs';\nprocess.stdout.write(fs.readFileSync('out.txt', 'utf8'));\n");
  }
  write(path.join(work, 'build.json'), JSON.stringify({ sha, files: parts ? null : [LATE, FINE], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: { runs: 1, source_ms: 100, tree_ms: 100, ratio: 1, bound: 1.1, ok: true } }));
  if (!parts) testPart({ work, part: FILES_PART });
  else for (const part of PARTS) {
    const o = parts.find(([p]) => p === part)?.[1];
    if (o) { says({ source: output({ seconds: 1 }), tree: output({ seconds: 1 }), ...o }); testPart({ work, part }); }
    else write(path.join(work, 'parts', `${part.key}.json`), JSON.stringify({ part: part.part, source: { files: [], tests: [] }, tree: { files: [], tests: [] } }));
  }
  const r = await report({ sha, repo, work, mainRef: 'main' });
  return { r, md: fs.readFileSync(path.join(work, 'parity.md'), 'utf8') };
}

// the last run of each ran out of time
const LATE_RUNS = {
  'no retry': { first: ['t1'], result: 'timed out' },
  'a retry that ran out of time too': { first: ['t1'], retry: ['t1'], result: 'timed out, and on its retry timed out' },
  'a failed run, then a retry that ran out of time': { first: ALL, retry: ['t1'], result: 'failed (exit 1), and on its retry timed out', seconds: 1 }, // the row keeps the first run's time: no near timeout
  'a failing test, then out of time': { first: ['t1', '!t2'], result: 'timed out' },
  'out of time before any test finished': { first: [], result: 'timed out' },
};
// the last run of each crashed. Where the file itself fails, Node adds a failing entry named after it
const CRASHES = {
  'killed by a signal': { first: ['t1'], result: 'failed (signal SIGKILL)', seconds: 1 },
  'a failing test, then killed by a signal': { first: ['t1', '!t2'], result: 'failed (signal SIGKILL)', seconds: 1 },
  'exited with an error and no failing test': { first: ['t1'], result: 'failed (exit 7)', seconds: 1 },
  "exited with an error, with Node's entry for the file": { first: ['t1', `!${LATE}`], result: 'failed (exit 1)', seconds: 1 },
  "a failing test, then Node's entry for the file": { first: ['!t1', `!${LATE}`], result: 'failed (exit 1)', seconds: 1 },
  'a failed run, then a retry that crashed': { first: ['t1', '!t2', 't3'], retry: ['t1'], result: 'failed (exit 1), and on its retry failed (signal SIGKILL)', seconds: 1 },
  'out of time, then a retry that crashed': { first: ['t1'], retry: ['t1'], result: 'timed out, and on its retry failed (signal SIGKILL)' },
  'could not start, beside a failing test': { first: ['!t1'], result: 'failed (spawn E2BIG)', seconds: 1 },
  'late in its time limit': { first: ['t1'], result: 'failed (signal SIGKILL)' }, // its row ends near timeout
};

test('L0: run.mjs still writes the results these cases use, and a report with no timeout is clean', async () => {
  for (const s of ["entry.result = 'timed out'", '`${first.result}, and on its retry ${second.result}`', '`${first.result}, then passed on its retry: flaky, not listed in test/flaky.json`', '`failed (exit ${code})` : `failed (signal ${signal})`', LISTED]) assert.ok(runner.includes(s), `run.mjs has ${s}`);
  const { r, md } = await parity({});
  assert.deepEqual(r.not_compared, []);
  assert.equal(r.clean, true, md);
  assert.match(md, /^- Not compared \(ran out of time or crashed\): 0$/m);
});

test('L1: a source file that ran out of time, with or without a retry, is named as not compared, and the report is not clean', async () => {
  for (const [what, run] of Object.entries(LATE_RUNS)) {
    const { r, md } = await parity({ source: output(run) });
    assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['source'] }], what);
    assert.equal(r.counts.not_compared, 1, what);
    assert.deepEqual(r.failing, [], `${what}: nothing else makes the report unclean`);
    assert.equal(r.clean, false, what);
    assert.match(md, /: not clean\n/, what);
    assert.match(md, /^- Not compared \(ran out of time or crashed\): 1$/m, what);
    assert.ok(md.includes(`## Not compared (1)\n\n- \`${LATE}\` (ran out of time at the source)\n`), `${what}: ${md}`);
  }
});

test('L2: a file that ran out of time in the tree is named as not compared, and that alone makes the report not clean', async () => {
  for (const [what, run] of Object.entries(LATE_RUNS)) {
    const { r, md } = await parity({ tree: output(run) });
    assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['tree'] }], what);
    assert.equal(r.clean, false, what);
    assert.equal(isClean({ ...r, failing: [] }), false, `${what}: without its failing entries too`);
    assert.ok(md.includes(`## Not compared (1)\n\n- \`${LATE}\` (ran out of time in the tree)\n`), `${what}: ${md}`);
    assert.ok(r.failing.some((f) => f.file === LATE && f.name === 't2'), `${what}: what it listed as failing before stays listed`);
  }
  const { r, md } = await parity({ source: output(LATE_RUNS['no retry']), tree: output(LATE_RUNS['no retry']) });
  assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['source', 'tree'] }], 'on both sides it is named once');
  assert.ok(md.includes(`- \`${LATE}\` (ran out of time at the source and in the tree)\n`), md);
});

test('L3: a file that ran out of time once and then finished on its retry is compared as usual', async () => {
  const gap = output({ first: ['t1', 't2 # SKIP no tool', 't3'], seconds: 1 });
  const skipped = [{ file: LATE, name: 't2', why: 'runs at the source, skipped in the tree' }];
  for (const run of [
    { first: ['t1'], retry: ALL, result: 'ok', flaky: 'timed out', seconds: 290 }, // its row says near timeout
    { first: ['t1'], retry: ALL, result: 'ok', flaky: 'timed out', seconds: 1 },
    { first: ['t1'], retry: ALL, result: 'timed out, then passed on its retry: flaky, not listed in test/flaky.json' },
    { first: ['t1'], retry: ['t1', '!t2', 't3'], result: 'timed out, and on its retry failed (exit 1)' },
  ]) {
    const what = `${run.result} ${run.flaky ?? ''} ${run.seconds ?? 300}`;
    const same = await parity({ source: output(run) });
    assert.deepEqual(same.r.not_compared, [], what);
    assert.equal(same.r.clean, true, `${what}: ${same.md}`);
    const { r } = await parity({ source: output(run), tree: gap });
    assert.deepEqual(r.failing, skipped, `${what}: its tests are compared`);
    const there = await parity({ tree: output(run) });
    assert.deepEqual(there.r.not_compared, [], `${what}, in the tree`);
    assert.equal(there.r.clean, run.result === 'ok', `${what}, in the tree: ${there.md}`);
  }
});

test('L4: a source file that crashed is named as not compared, and that alone makes the report not clean', async () => {
  for (const [what, run] of Object.entries(CRASHES)) {
    const { r, md } = await parity({ source: output(run) });
    assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['source'], crashed: ['source'] }], what);
    assert.equal(r.counts.not_compared, 1, what);
    assert.equal(r.clean, false, what);
    assert.equal(isClean({ ...r, failing: [] }), false, `${what}: without its failing entries too`);
    assert.match(md, /^- Not compared \(ran out of time or crashed\): 1$/m, what);
    assert.ok(md.includes(`## Not compared (1)\n\n- \`${LATE}\` (crashed at the source)\n`), `${what}: ${md}`);
  }
});

test('L5: a file that crashed in the tree is named too, with what happened on each side', async () => {
  for (const [what, run] of Object.entries(CRASHES)) {
    const { r, md } = await parity({ tree: output(run) });
    assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['tree'], crashed: ['tree'] }], what);
    // compare, unchanged by kit-1753, on the same outputs: the report's failing list is exactly that
    const want = compare(parseTap(output({ seconds: 1 })), parseTap(output(run)));
    assert.ok(want.length > 0, `${what}: the fixture fails in the tree`);
    assert.deepEqual(r.failing, want, `${what}: every failing entry it had stays`);
    assert.equal(r.counts.failing, want.length, `${what}: and the count`);
    assert.ok(md.includes(`- \`${LATE}\` (crashed in the tree)\n`), `${what}: ${md}`);
  }
  const { r, md } = await parity({ source: output(CRASHES['killed by a signal']), tree: output(LATE_RUNS['no retry']) });
  assert.deepEqual(r.not_compared, [{ file: LATE, sides: ['source', 'tree'], crashed: ['source'] }]);
  assert.ok(md.includes(`- \`${LATE}\` (ran out of time in the tree, crashed at the source)\n`), md);
});

test('L6: a file whose tests failed and all ran, or that crashed once and then passed, is compared as usual', async () => {
  for (const run of [
    { first: ['t1', '!t2', 't3'], result: 'failed (exit 1)', seconds: 1 },
    { first: ['t1', '!t2', 't3'], retry: ['t1', '!t2', 't3'], result: 'failed (exit 1), and on its retry failed (exit 1)', seconds: 1 },
    { first: ['t1'], retry: ALL, result: 'ok', flaky: 'failed (signal SIGKILL)', seconds: 1 },
    { first: ['t1'], retry: ALL, result: 'failed (signal SIGKILL), then passed on its retry: flaky, not listed in test/flaky.json', seconds: 1 },
  ]) {
    const what = `${run.result} ${run.flaky ?? ''}`;
    const { r, md } = await parity({ source: output(run) });
    assert.deepEqual(r.not_compared, [], what);
    assert.equal(r.clean, true, `${what}: ${md}`);
  }
  // only a file's own entries are read: another file's crash doesn't make this one's failing test a crash
  const { r } = await parity({ source: output({ first: ['t1', '!t2', 't3'], result: 'failed (exit 1)', seconds: 1, fineResult: 'failed (exit 7)' }) });
  assert.deepEqual(r.not_compared, [{ file: FINE, sides: ['source'], crashed: ['source'] }], 'beside a crashed file');
});

test('L7: files that ran out of time or crashed in different parts are all named', async () => {
  const first = PARTS[0], last = PARTS.at(-1);
  for (const [what, run, row] of [
    ['ran out of time', LATE_RUNS['no retry'], { file: LATE, sides: ['source'] }],
    ['crashed', CRASHES['killed by a signal'], { file: LATE, sides: ['source'], crashed: ['source'] }],
  ]) {
    const { r } = await parity({ parts: [[first, { source: output(run) }], [last, {}]] });
    assert.deepEqual(r.missing_parts, [], what);
    assert.deepEqual(r.not_compared, [row], `${what} in the first part, with a later part that is fine`);
    assert.equal(r.clean, false, what);
    const both = await parity({ parts: [[first, { source: output(run) }], [last, { tree: output(run) }]] });
    assert.deepEqual(both.r.not_compared.map((x) => x.sides), [['source', 'tree']], `${what} in two parts`);
  }
});
