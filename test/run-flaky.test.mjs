// test/run.mjs's one retry of a known flaky file (test/flaky.json): only a listed file is retried,
// once; a retried pass passes and says FLAKY; a file that fails every time still fails the run.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const R = await import('./run.mjs');
const fresh = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `dtr-flaky-${name}-`));

// A file that fails on its first run and passes after (a marker file in the scratch root, not its
// TMPDIR, which run.mjs makes afresh for each run), one that always fails, and one that passes.
const ONCE = (mark) => `import { test } from 'node:test';\nimport fs from 'node:fs';\ntest('once', () => { if (!fs.existsSync(${JSON.stringify(mark)})) { fs.writeFileSync(${JSON.stringify(mark)}, ''); throw new Error('the first run fails'); } });\n`;
const ALWAYS = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('always', () => { assert.equal(1 + 1, 3, 'a real failure'); });\n";
const PASS = "import { test } from 'node:test';\ntest('pass', () => {});\n";
const entry = (o = {}) => ({ reason: 'seen flaky', cause: 'a race', until: '2999-01-01', ...o });

// A root of its own: run.mjs copied in (its ROOT is the copy's parent), the files, and its flaky.json.
function root(t, files, flaky) {
  const dir = fresh('root');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'test'));
  fs.copyFileSync(path.join(testDir, 'run.mjs'), path.join(dir, 'test', 'run.mjs'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'test', `${name}.test.mjs`), typeof text === 'function' ? text(path.join(dir, `${name}.ran`)) : text);
  if (flaky !== undefined) fs.writeFileSync(path.join(dir, 'test', 'flaky.json'), JSON.stringify(flaky));
  return dir;
}
const env = () => { const e = { ...process.env }; for (const k of ['NODE_TEST_CONTEXT', 'GITHUB_ACTIONS', 'DEVTEAM_TEST_FIT_TIMEOUTS']) delete e[k]; return e; };
const run = (dir, args = []) => spawnSync(process.execPath, [path.join(dir, 'test', 'run.mjs'), '--concurrency', '1', ...args], { cwd: dir, encoding: 'utf8', timeout: 60000, env: env() });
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

test('a file not in the list is never retried', (t) => {
  const dir = root(t, { flake: ONCE, other: ONCE }, { files: { [L('other')]: entry() } });
  const r = run(dir, [L('flake')].map((f) => path.join(dir, f)));
  assert.equal(r.status, 1, r.stdout);
  assert.equal(headers(r.stdout, 'flake').length, 1);
  assert.doesNotMatch(r.stdout, /FLAKY|retry/);
});

test('no list, an entry past its day or missing a field, a list over 20, and --repeat retry nothing', (t) => {
  const cases = [
    ['no list', undefined, []],
    ['past its day', { files: { [L('flake')]: entry({ until: '2020-01-01' }) } }, [/^test\/flake\.test\.mjs: its test\/flaky\.json entry ran out on 2020-01-01: not retried$/m]],
    ['no cause', { files: { [L('flake')]: entry({ cause: ' ' }) } }, [/^test\/flake\.test\.mjs: its test\/flaky\.json entry needs reason, cause and until/m]],
    ['no reason', { files: { [L('flake')]: entry({ reason: undefined }) } }, [/needs reason, cause and until/]],
    ['a bad day', { files: { [L('flake')]: entry({ until: 'soon' }) } }, [/needs reason, cause and until/]],
    ['over 20', { files: Object.fromEntries([L('flake'), ...Array.from({ length: 20 }, (_, k) => L(`x${k}`))].map((f) => [f, entry()])) }, [/^test\/flaky\.json lists 21 files, over 20: no file is retried$/m]],
  ];
  for (const [what, flaky, says] of cases) {
    const dir = root(t, { flake: ONCE }, flaky);
    const r = run(dir);
    assert.equal(r.status, 1, `${what}: ${r.stdout}`);
    assert.equal(headers(r.stdout, 'flake').length, 1, `${what}: ran once`);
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

// The kit's own list: at most 20, every file there, every entry whole (the retry skips one that isn't).
test('test/flaky.json: at most 20 files, each a test file here, with a reason, a cause and a day', () => {
  const json = JSON.parse(fs.readFileSync(path.join(testDir, 'flaky.json'), 'utf8'));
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
  // every entry well formed: nothing of the list is skipped for its shape (past its day is fine)
  assert.deepEqual(R.flakyList(json, '2000-01-01').skipped, []);
});
