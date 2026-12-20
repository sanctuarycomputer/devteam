// test/run.mjs's one retry of a known flaky file (test/flaky.json): a listed file is retried once,
// and a retried pass passes and says FLAKY; a few unlisted failing files are retried once too, to
// find flakes, and fail the run either way, printing the entry they would need; an entry's "tests"
// narrow it to those tests; a file that fails every time still fails the run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { copyWithImports } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const R = await import('./run.mjs');
const fresh = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `dtr-flaky-${name}-`));

// A file that fails on its first run and passes after (a marker file in the scratch root, not its
// TMPDIR, which run.mjs makes afresh for each run), one that always fails, and one that passes.
const ONCE = (mark) => `import { test } from 'node:test';\nimport fs from 'node:fs';\ntest('once', () => { if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); throw new Error('the first run fails'); } });\n`;
const ALWAYS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('always', () => { assert.equal(1 + 1, 3, 'a real failure'); });\n";
const PASS = "import { test } from 'node:test';\ntest('pass', () => {});\n";
const TODAY = new Date().toISOString().slice(0, 10);
const entry = (o = {}) => ({ reason: 'seen flaky', cause: 'a race', until: R.addDays(TODAY, 10), ...o });
// two tests, one of which (named) fails on the file's first run only
const TWO = (flaky, steady = 'steady') => (mark) => `import { test } from 'node:test';\nimport fs from 'node:fs';\ntest(${JSON.stringify(steady)}, () => {});\ntest(${JSON.stringify(flaky)}, () => { if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); throw new Error('the first run fails'); } });\n`;

// A root of its own: run.mjs copied in (its ROOT is the copy's parent), the files, and its flaky.json.
function root(t, files, flaky) {
  const dir = fresh('root');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'test'));
  copyWithImports(path.dirname(testDir), 'test/run.mjs', dir);
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'test', `${name}.test.mjs`), typeof text === 'function' ? text(path.join(dir, `${name}.ran`)) : text);
  if (flaky !== undefined) fs.writeFileSync(path.join(dir, 'test', 'flaky.json'), JSON.stringify(flaky));
  return dir;
}
// none of CI's own GITHUB_* either: a child run would write into this job's step summary
const env = () => { const e = { ...process.env }; for (const k of Object.keys(e)) if (k.startsWith('GITHUB_') || ['NODE_TEST_CONTEXT', 'DEVTEAM_TEST_FIT_TIMEOUTS'].includes(k)) delete e[k]; return e; };
const run = (dir, args = [], extra = {}) => spawnSync(process.execPath, [path.join(dir, 'test', 'run.mjs'), '--concurrency', '1', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000, env: { ...env(), ...extra } });
const L = (name) => `test/${name}.test.mjs`;
const headers = (out, name) => out.split('\n').filter((l) => l.startsWith(`# ${L(name)}`));

test('a listed file that fails once passes on its retry, and the run says FLAKY', (t) => {
  const dir = root(t, { flake: ONCE, ok: PASS }, { files: { [L('flake')]: entry() } });
  const r = run(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(headers(r.stdout, 'flake').length, 2, 'ran twice');
  assert.match(r.stdout, /^# test\/flake\.test\.mjs \(retry: it failed once, and test\/flaky\.json lists it\)$/m);
  assert.match(r.stdout, /^test\/flake\.test\.mjs\s+[\d.]+\s+ok, FLAKY \(first run failed \(exit 1\)\)$/m);
  assert.match(r.stdout, /^FLAKY: test\/flake\.test\.mjs failed \(exit 1\), then passed on its one retry \(test\/flaky\.json: seen flaky\)$/m);
  assert.equal(headers(r.stdout, 'ok').length, 1, 'a file that passed is not run again');
});

test('a listed file that fails every time fails the run: the retry never turns a real failure green', (t) => {
  const dir = root(t, { broken: ALWAYS }, { files: { [L('broken')]: entry() } });
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.equal(headers(r.stdout, 'broken').length, 2, 'retried once, not more');
  assert.match(r.stdout, /^failed: test\/broken\.test\.mjs \(failed \(exit 1\), and on its retry failed \(exit 1\)\)$/m);
  assert.doesNotMatch(r.stdout, /^FLAKY/m);
});

test('an unlisted file that fails once is retried, fails the run all the same, and prints the entry it needs', (t) => {
  const dir = root(t, { flake: ONCE, other: ONCE }, { files: { [L('other')]: entry() } });
  const r = run(dir, [path.join(dir, L('flake'))]);
  assert.equal(r.status, 1, r.stdout);
  assert.equal(headers(r.stdout, 'flake').length, 2, 'ran twice');
  assert.match(r.stdout, /^# test\/flake\.test\.mjs \(retry: it failed once and test\/flaky\.json does not list it;/m);
  assert.match(r.stdout, /^failed: test\/flake\.test\.mjs \(failed \(exit 1\), then passed on its retry: flaky, not listed in test\/flaky\.json\)$/m);
  assert.match(r.stdout, /^NOT LISTED FLAKY: test\/flake\.test\.mjs failed \(exit 1\), then passed on its retry; test\/flaky\.json does not list it, so the run fails\./m);
  assert.doesNotMatch(r.stdout, /^FLAKY:/m);
  // the ready-made entry parses, and is whole: flakyList takes it once its cause is filled in
  const m = /^("test\/flake\.test\.mjs": \{[\s\S]*?\n\})$/m.exec(r.stdout);
  assert.ok(m, r.stdout);
  const e = JSON.parse(`{${m[1]}}`)['test/flake.test.mjs'];
  assert.deepEqual(e.tests, ['once']);
  assert.equal(e.until, R.addDays(TODAY, R.FLAKY_NEW_DAYS));
  assert.match(e.reason, /^a local run on Node \d+, commit unknown: failed \(exit 1\) in "once", then passed on its retry$/);
  assert.match(e.cause, /^TODO: /);
  // pasted unfilled, it is refused: an entry needs what is known and the fix's owner
  const raw = R.flakyList({ files: { 'test/flake.test.mjs': e } }, TODAY);
  assert.equal(raw.retry.size, 0);
  assert.deepEqual(raw.skipped, ['test/flake.test.mjs: its test/flaky.json entry\'s reason or cause still starts with TODO (fill in what is known and who owns the fix): not retried']);
  assert.equal(R.flakyList({ files: { 'test/flake.test.mjs': { ...e, cause: 'a race on the marker; fix owned by kit-1' } } }, TODAY).retry.size, 1, 'filled in, it is taken');
});

test('on GitHub a ready-made entry names the run, the job and the commit, and goes to the step summary', (t) => {
  const dir = root(t, { flake: ONCE });
  const sum = path.join(dir, 'summary.md');
  const r = run(dir, [], { GITHUB_ACTIONS: 'true', GITHUB_RUN_ID: '4242', GITHUB_RUN_ATTEMPT: '2', GITHUB_JOB: 'kit', GITHUB_SHA: 'abcdef0123456789', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'o/r', GITHUB_STEP_SUMMARY: sum });
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /"reason": "run 4242 attempt 2 https:\/\/github\.com\/o\/r\/actions\/runs\/4242, job kit on Node \d+, commit abcdef01: failed \(exit 1\) in \\"once\\", then passed on its retry"/);
  assert.match(r.stdout, /^::warning title=NOT LISTED FLAKY::NOT LISTED FLAKY: test\/flake\.test\.mjs/m);
  const md = cliRead(fs.readFileSync, fs, sum, 'utf8');
  assert.match(md, /^### Flaky tests \(test\/run\.mjs\)$/m);
  assert.match(md, /NOT LISTED FLAKY: test\/flake\.test\.mjs[\s\S]*```json\n"test\/flake\.test\.mjs": \{/);
});

test('an unlisted file that fails twice fails, with no flake line; over 3 unlisted failures retry none', (t) => {
  const dir = root(t, { broken: ALWAYS });
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.equal(headers(r.stdout, 'broken').length, 2, 'retried once, not more');
  assert.match(r.stdout, /^failed: test\/broken\.test\.mjs \(failed \(exit 1\), and on its retry failed \(exit 1\)\)$/m);
  assert.doesNotMatch(r.stdout, /FLAKY/);
  const many = root(t, { a: ONCE, b: ONCE, c: ONCE, e: ONCE, d: ONCE }, { files: { [L('d')]: entry() } });
  const r2 = run(many);
  assert.equal(R.DETECT_MAX, 3);
  assert.equal(r2.status, 1, r2.stdout);
  for (const n of ['a', 'b', 'c', 'e']) assert.equal(headers(r2.stdout, n).length, 1, `${n}: four unlisted failures are a broken change, not flakes: ran once`);
  assert.doesNotMatch(r2.stdout, /NOT LISTED/);
  assert.equal(headers(r2.stdout, 'd').length, 2, 'a listed file is retried whatever else failed');
  assert.match(r2.stdout, /^FLAKY: test\/d\.test\.mjs/m);
});

test('an entry with tests passes a flake of those tests only', (t) => {
  const dir = root(t, { named: TWO('flaky one'), other: TWO('another') }, { files: { [L('named')]: entry({ tests: ['flaky one'] }), [L('other')]: entry({ tests: ['flaky one'] }) } });
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /^FLAKY: test\/named\.test\.mjs failed \(exit 1\), then passed/m);
  assert.match(r.stdout, /^test\/named\.test\.mjs\s+[\d.]+\s+ok, FLAKY/m);
  // other's failing test isn't one its entry names: retried as an unlisted file's, and the run fails
  assert.match(r.stdout, /^# test\/other\.test\.mjs \(retry: it failed once and test\/flaky\.json does not list it;/m);
  assert.match(r.stdout, /^NOT LISTED FLAKY: test\/other\.test\.mjs failed \(exit 1\), then passed on its retry; test\/flaky\.json lists it for named tests only/m);
  assert.match(r.stdout, /^failed: test\/other\.test\.mjs /m);
  const m = /^("test\/other\.test\.mjs": \{[\s\S]*?\n\})$/m.exec(r.stdout);
  const e = JSON.parse(`{${m[1]}}`)['test/other.test.mjs'];
  assert.deepEqual(e.tests, ['flaky one', 'another'], 'its ready entry joins the tests');
  assert.equal(e.cause, 'a race', 'and keeps the entry\'s cause');
  assert.match(e.reason, /^seen flaky; a local run/);
});

// A file that exits 1 on its first run with no test failing (a crash), or whose before hook throws.
const CRASH = (mark) => `import { test } from 'node:test';\nimport fs from 'node:fs';\ntest('steady', () => {});\nif (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); process.exitCode = 1; }\n`;
const HOOK = (mark) => `import { describe, it, before } from 'node:test';\nimport fs from 'node:fs';\ndescribe('suite', () => { before(() => { if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); throw new Error('the first run fails'); } }); it('leaf', () => {}); });\n`;

test('a flake with no failing test (a crash, a hook) prints no ready entry: none could stay per-test', (t) => {
  const dir = root(t, { crash: CRASH, hook: HOOK, free: CRASH }, { files: { [L('crash')]: entry({ tests: ['steady'] }), [L('hook')]: entry({ tests: ['suite > leaf'] }) } });
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  for (const n of ['crash', 'hook', 'free']) {
    assert.equal(headers(r.stdout, n).length, 2, `${n}: retried`);
    assert.match(r.stdout, new RegExp(`^NOT LISTED FLAKY: test/${n}\\.test\\.mjs `, 'm'), n);
    assert.match(r.stdout, new RegExp(`^No ready entry for test/${n}\\.test\\.mjs: no test failed in its first run \\(a crash, a timeout or a hook\\), and an entry without "tests" would let any failure of the file pass\\.`, 'm'), n);
    assert.doesNotMatch(r.stdout, new RegExp(`^"test/${n}\\.test\\.mjs": \\{`, 'm'), `${n}: no entry to paste`);
  }
  assert.doesNotMatch(r.stdout, /^FLAKY:/m);
  // readyEntry itself: never an entry without tests, and a listed entry's tests are kept
  assert.equal(R.readyEntry({ file: 'test/x.test.mjs', first: 'failed (exit 1)', tests: [], ref: 'r', today: TODAY, listed: entry({ tests: ['a'] }) }), null);
  assert.equal(R.readyEntry({ file: 'test/x.test.mjs', first: 'failed (exit 1)', tests: [], ref: 'r', today: TODAY }), null);
  const joined = JSON.parse(`{${R.readyEntry({ file: 'test/x.test.mjs', first: 'failed (exit 1)', tests: ['b'], ref: 'r', today: TODAY, listed: entry({ tests: ['a'] }) })}}`)['test/x.test.mjs'];
  assert.deepEqual(joined.tests, ['a', 'b']);
});

// a nested test that fails on the first run only
const NESTED = (mark) => `import { describe, it } from 'node:test';\nimport fs from 'node:fs';\ndescribe('outer', () => { it('inner', () => { if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); throw new Error('the first run fails'); } }); });\n`;
test('tests name a test by its path: the leaf alone does not cover a nested test, the path does', (t) => {
  const dir = root(t, { leaf: NESTED, whole: NESTED }, { files: { [L('leaf')]: entry({ tests: ['inner'] }), [L('whole')]: entry({ tests: ['outer > inner'] }) } });
  const r = run(dir);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stdout, /^FLAKY: test\/whole\.test\.mjs /m);
  assert.match(r.stdout, /^NOT LISTED FLAKY: test\/leaf\.test\.mjs /m);
  assert.match(r.stdout, /"outer > inner"/, 'its ready entry names the path');
});

test('no list, an entry past its day, too far ahead or missing a field, and a list over 20 let no retry pass; --repeat retries nothing', (t) => {
  const cases = [
    ['no list', undefined, []],
    ['past its day', { files: { [L('flake')]: entry({ until: '2020-01-01' }) } }, [/^test\/flake\.test\.mjs: its test\/flaky\.json entry ran out on 2020-01-01: not retried$/m]],
    ['no cause', { files: { [L('flake')]: entry({ cause: ' ' }) } }, [/^test\/flake\.test\.mjs: its test\/flaky\.json entry needs reason, cause and until/m]],
    ['no reason', { files: { [L('flake')]: entry({ reason: undefined }) } }, [/needs reason, cause and until/]],
    ['a bad day', { files: { [L('flake')]: entry({ until: 'soon' }) } }, [/needs reason, cause and until/]],
    ['too far ahead', { files: { [L('flake')]: entry({ until: R.addDays(TODAY, 32) }) } }, [new RegExp(`^test/flake\\.test\\.mjs: its test/flaky\\.json entry's until ${R.addDays(TODAY, 32)} is more than 31 days ahead \\(at most ${R.addDays(TODAY, 31)}\\): not retried$`, 'm')]],
    ['tests not a list', { files: { [L('flake')]: entry({ tests: 'once' }) } }, [/entry's tests must be a list of test names: not retried/]],
    ['cause TODO', { files: { [L('flake')]: entry({ cause: 'TODO: who owns it' }) } }, [/^test\/flake\.test\.mjs: its test\/flaky\.json entry's reason or cause still starts with TODO/m]],
    ['reason todo', { files: { [L('flake')]: entry({ reason: ' todo later' }) } }, [/still starts with TODO/]],
    ['tests empty', { files: { [L('flake')]: entry({ tests: [] }) } }, [/entry's tests must be a list of test names/]],
    ['over 20', { files: Object.fromEntries([L('flake'), ...Array.from({ length: 20 }, (_, k) => L(`x${k}`))].map((f) => [f, entry()])) }, [/^test\/flaky\.json lists 21 files, over 20: no file is retried$/m]],
  ];
  for (const [what, flaky, says] of cases) {
    const dir = root(t, { flake: ONCE }, flaky);
    const r = run(dir);
    assert.equal(r.status, 1, `${what}: ${r.stdout}`);
    assert.equal(headers(r.stdout, 'flake').length, 2, `${what}: retried as an unlisted file is`);
    assert.doesNotMatch(r.stdout, /^FLAKY:/m, what);
    assert.match(r.stdout, /^NOT LISTED FLAKY: test\/flake\.test\.mjs/m, what);
    for (const re of says) assert.match(r.stdout, re, what);
  }
  const dir = root(t, { flake: ONCE }, { files: { [L('flake')]: entry() } });
  const r = run(dir, ['--repeat', '2']);
  assert.equal(r.status, 1, '--repeat looks for flakes: the first run\'s failure stands');
  assert.equal(headers(r.stdout, 'flake').length, 2, 'its two runs, no retry');
  assert.doesNotMatch(r.stdout, /FLAKY|\(retry/);
});

test('a retried pass on GitHub is also a warning', (t) => {
  const dir = root(t, { flake: ONCE }, { files: { [L('flake')]: entry() } });
  const r = spawnSync(process.execPath, [path.join(dir, 'test', 'run.mjs'), '--concurrency', '1'], { cwd: dir, encoding: 'utf8', timeout: 60000, env: { ...env(), GITHUB_ACTIONS: 'true' } });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /^::warning title=FLAKY::FLAKY: test\/flake\.test\.mjs failed \(exit 1\), then passed/m);
});

test('flakyList', () => {
  const today = '2026-12-03';
  const { retry, skipped } = R.flakyList({ files: { a: entry({ until: today }), b: entry({ until: '2026-12-02' }), c: { reason: 'r' } } }, today);
  assert.deepEqual([...retry.keys()], ['a'], 'an entry counts through its own day');
  assert.equal(skipped.length, 2);
  for (const bad of [null, [], 'x', { files: [] }, { files: 'x' }, {}]) assert.equal(R.flakyList(bad, today).retry.size, 0, JSON.stringify(bad));
});

test('failedTests: the failing tests at any depth by path, never a parent failed by its subtest, a TODO, a cancelled one, a hook or the file', () => {
  const tap = [
    '# Subtest: parent',
    '    # Subtest: child \\# x',
    '    not ok 1 - child \\# x',
    '      ---',
    "      failureType: 'testCodeFailure'",
    '      ...',
    '    # Subtest: later',
    '    not ok 2 - later',
    '      ---',
    "      failureType: 'cancelledByParent'",
    '      ...',
    'not ok 1 - parent',
    '  ---',
    "  failureType: 'subtestsFailed'",
    '  ...',
    'not ok 2 - todo # TODO',
    "  failureType: 'testCodeFailure'",
    'ok 3 - fine',
    'not ok 4 - flat',
    '  ---',
    "  failureType: 'testCodeFailure'",
    '  ...',
    'not ok 5 - flat',
    'not ok 6 - /abs/test/x.test.mjs',
    "  failureType: 'testCodeFailure'",
    '# Subtest: suite',
    '    # Subtest: leaf',
    '    not ok 1 - leaf',
    '      ---',
    "      failureType: 'cancelledByParent'",
    '      ...',
    'not ok 7 - suite',
    '  ---',
    "  failureType: 'hookFailed'",
    '  ...',
    '# Subtest: /abs/test/x.test.mjs',
    '    # Subtest: wrapped',
    '    not ok 1 - wrapped',
    '      ---',
    "      failureType: 'testCodeFailure'",
    '      ...',
  ].join('\n');
  assert.deepEqual(R.failedTests(tap, 'test/x.test.mjs'), ['parent > child # x', 'flat', 'wrapped']);
  assert.deepEqual(R.failedTests('', 'test/x.test.mjs'), []);
});

test('covers: an entry without tests covers any failure; with tests, only failures all among them', () => {
  assert.equal(R.covers(null, ['a']), false);
  assert.equal(R.covers({}, []), true, 'a timeout of a whole-file entry');
  assert.equal(R.covers({ tests: ['a', 'b'] }, ['a']), true);
  assert.equal(R.covers({ tests: ['a'] }, ['a', 'c']), false);
  assert.equal(R.covers({ tests: ['a'] }, []), false, 'no failing test (a timeout): not the named flake');
});

test('pickDetect: at most 3 unlisted failures, never the chain, their first runs within 150 s together', () => {
  const f = (file, seconds) => ({ file, seconds });
  const names = (rs) => R.pickDetect(rs).map((r) => r.file);
  assert.deepEqual(names([f('a', 10), f('b', 20)]), ['a', 'b']);
  assert.deepEqual(names([f('a', 1), f('b', 1), f('c', 1), f('d', 1)]), [], 'four: a broken change');
  assert.deepEqual(names([f('test/kit.test.mjs', 5), f('a', 5)]), ['a']);
  assert.deepEqual(names([f('a', 100), f('b', 60), f('c', 50)]), ['a', 'c'], 'b would pass the budget; c still fits');
  assert.deepEqual(names([f('a', 151)]), []);
  assert.deepEqual(names([f('a', 150)]), ['a']);
});

test('flakyList: until at most 31 days ahead, through its own day', () => {
  const today = '2026-12-03';
  const { retry, skipped } = R.flakyList({ files: { a: entry({ until: '2027-01-03' }), b: entry({ until: '2027-01-04' }) } }, today);
  assert.deepEqual([...retry.keys()], ['a']);
  assert.match(skipped[0], /^b: its test\/flaky\.json entry's until 2027-01-04 is more than 31 days ahead \(at most 2027-01-03\): not retried$/);
  assert.equal(R.addDays('2026-12-31', 1), '2027-01-01');
});

// The kit's own list: at most 20, every file there, every entry whole (the retry skips one that isn't).
test('test/flaky.json: at most 20 files, each a test file here, with a reason, a cause and a day', () => {
  const json = JSON.parse(cliRead(fs.readFileSync, fs, path.join(testDir, 'flaky.json'), 'utf8'));
  const names = Object.keys(json.files);
  assert.ok(names.length <= R.FLAKY_MAX, `${names.length} files`);
  assert.equal(R.FLAKY_MAX, 20);
  for (const f of names) {
    assert.match(f, /^test\/[^/]+\.test\.mjs$/, f);
    assert.ok(fs.existsSync(path.join(testDir, '..', f)), `${f} exists`);
    assert.notEqual(f, 'test/kit.test.mjs', 'not the chain: its retry would outrun the job');
    const e = json.files[f];
    for (const k of ['reason', 'cause']) assert.ok(typeof e[k] === 'string' && e[k].trim().length >= 10, `${f}: ${k}`);
    assert.match(e.until, /^\d{4}-\d{2}-\d{2}$/, `${f}: until`);
  }
  // every entry well formed: nothing of the list is skipped for its shape (past its day is fine), and
  // none further ahead than FLAKY_DAYS from today (time passing only brings them closer)
  assert.deepEqual(R.flakyList(json, TODAY).skipped.filter((w) => !/ran out on/.test(w)), []);
  for (const f of names) if (json.files[f].tests) assert.ok(json.files[f].tests.every((n) => typeof n === 'string' && n.trim()), `${f}: tests`);
});
