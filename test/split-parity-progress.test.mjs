// A parity part says what it is running (kit-1946): each test file as it starts and as it ends, on both sides,
// and, when the part's own time limit passes or it is stopped, the files still running; what it had by then is kept, and a file
// that didn't finish never counts as passing. The files are made up; no test suite runs here.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES_PART, GRACE_S, gitOf, parseTap, report, snapshot, testPart } from './split/parity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tool = path.join(here, 'split', 'parity.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-progress-'));
const kids = new Set();
after(() => { for (const c of kids) c.kill('SIGTERM'); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const write = (p, text) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k) && k !== 'NODE_TEST_CONTEXT'));
const WAIT = 90000;
async function until(what, f) { for (const end = Date.now() + WAIT; ;) { const v = f(); if (v) return v; if (Date.now() > end) assert.fail(`${WAIT / 1000} s without ${typeof what === 'function' ? what() : what}`); await new Promise((r) => setTimeout(r, 50)); } }
const alive = (pid) => { try { process.kill(pid, 0); return !/^\d+ \(.*\) Z/.test(fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8') : ''); } catch { return false; } };

const repo = path.join(tmp, 'repo');
write(path.join(repo, 'test/split/parity.mjs'), '');
snapshot(repo, 'baseline');
const sha = gitOf(repo)(['rev-parse', 'HEAD']).trim();

const FIRST = 'test/first.test.mjs', HANG = 'test/hang.test.mjs', LATER = 'test/later.test.mjs';
const passes = (name) => `import { test } from 'node:test';\ntest('${name} passes', () => {});\n`;
// ends once <side>.go is there, in the work folder
const waits = `import { test } from 'node:test';
import fs from 'node:fs';
test('waits', async () => { while (!fs.existsSync(process.cwd() + '.go')) await new Promise((r) => setTimeout(r, 50)); });
`;
// passes one test, then never ends; its pid and a child's are in <side>.pids
const hangs = `import { test } from 'node:test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
test('before the hang', () => {});
test('hangs', async () => {
  const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  fs.writeFileSync(process.cwd() + '.pids', process.pid + ' ' + c.pid);
  await new Promise(() => setInterval(() => {}, 1000));
});
`;
// a work folder as the build stage leaves it, with the real run.mjs on both sides, or a stand-in for it
let n = 0;
function workOf(files, { runner = null, order = Object.keys(files) } = {}) {
  const work = path.join(tmp, `w${++n}`);
  for (const side of ['source', 'tree']) {
    for (const [f, text] of Object.entries(files)) write(path.join(work, side, f), typeof text === 'string' ? text : text[side]);
    for (const m of ['run.mjs', 'lib/cli-source.mjs']) write(path.join(work, side, 'test', m), m === 'run.mjs' && runner ? runner : fs.readFileSync(path.join(here, m), 'utf8'));
  }
  write(path.join(work, 'build.json'), JSON.stringify({ sha, files: order, split: { ok: true, stale: [] }, verify: { clean: true, problems: [] }, startup: { runs: 1, source_ms: 100, tree_ms: 100, ratio: 1, bound: 1.1, ok: true } }));
  return work;
}
// the command as the workflow runs it; err() is what it has printed to stderr so far
function start(work, args = [], concurrency = 2) {
  const c = spawn(process.execPath, [tool, 'test', '--work', work, '--part', 'files', ...args], { env: { ...env, DEVTEAM_TEST_CONCURRENCY: String(concurrency), COLUMNS: '80' }, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.add(c);
  let err = '', out = '';
  c.stderr.on('data', (b) => { err += b; });
  c.stdout.on('data', (b) => { out += b; });
  const done = new Promise((r) => c.on('close', (code) => { kids.delete(c); r({ code, err, out }); }));
  return { err: () => err, done, kill: () => c.kill('SIGKILL') };
}
const AT = { source: 'at the source', tree: 'in the tree' };
const partOf = (work) => JSON.parse(fs.readFileSync(path.join(work, 'parts/files.json'), 'utf8'));
const reportOf = async (work) => ({ r: await report({ sha, repo, work, mainRef: 'main' }), md: fs.readFileSync(path.join(work, 'parity.md'), 'utf8') });

test('G1: each test file is printed as it starts and as it ends, on both sides, while the part still runs', async () => {
  const work = workOf({ [FIRST]: passes('first'), [LATER]: waits });
  const run = start(work);
  for (const side of ['source', 'tree']) {
    const line = (f, what) => run.err().split('\n').findIndex((l) => l.startsWith(`parity: files, ${AT[side]}: ${f} ${what}`));
    // the waiting file can't end before its start was read here: a line kept to the end would never come
    await until(() => `the start of ${LATER} ${AT[side]}:\n${run.err()}`, () => line(LATER, 'started') >= 0);
    await until(() => `the end of ${FIRST} ${AT[side]}:\n${run.err()}`, () => line(FIRST, 'ended') >= 0);
    assert.ok(line(FIRST, 'started') >= 0 && line(FIRST, 'started') < line(FIRST, 'ended'), run.err());
    assert.equal(line(LATER, 'ended'), -1, `it has not ended yet:\n${run.err()}`);
    write(path.join(work, `${side}.go`), '');
    await until(() => `the end of ${LATER} ${AT[side]}:\n${run.err()}`, () => line(LATER, 'ended') >= 0);
  }
  const { code, err, out } = await run.done;
  assert.equal(code, 0, err);
  assert.equal(out, '', 'stdout is the report\'s alone');
  for (const f of [FIRST, LATER]) for (const side of ['source', 'tree']) for (const what of ['started', 'ended']) assert.equal(err.split(`${AT[side]}: ${f} ${what}`).length - 1, 1, `${f} ${what} once ${AT[side]}:\n${err}`);
  const { r, md } = await reportOf(work);
  assert.equal(r.clean, true, md);
  assert.deepEqual([r.missing_parts, r.cut_parts], [[], []]);
  assert.doesNotMatch(md, /cut short/);
});

// two parts with a file that never ends, one on each side, run at once; the limit leaves the first file time to end
const LIMIT = 0.6;
const hungAtSource = workOf({ [FIRST]: passes('first'), [HANG]: hangs });
const hungInTree = workOf({ [FIRST]: passes('first'), [HANG]: { source: passes('hang'), tree: hangs }, [LATER]: passes('later') });
let hung = null;
const bothHung = () => (hung ??= Promise.all([start(hungAtSource, ['--limit', String(LIMIT)]).done, start(hungInTree, ['--limit', String(LIMIT)], 1).done]));

test('G2: past its limit a part ends what it runs, names the file still running, exits 1 and keeps the results so far', async () => {
  const [{ code, err }] = await bothHung();
  assert.equal(code, 1, err);
  assert.match(err, new RegExp(`^parity: files, at the source: out of time: still running: ${HANG} \\(\\d+ s\\)$`, 'm'));
  assert.doesNotMatch(err, /in the tree/, 'the tree was not begun: there was no time left');
  for (const pid of fs.readFileSync(path.join(hungAtSource, 'source.pids'), 'utf8').split(' ').map(Number)) assert.equal(alive(pid), false, `process ${pid} still runs`);
  const p = partOf(hungAtSource);
  assert.deepEqual(p.cut, { side: 'source', why: 'out of time', running: [HANG] });
  assert.deepEqual(p.source.tests.filter((t) => t.file === FIRST).map((t) => [t.name, t.status]), [['first passes', 'pass']]);
  assert.deepEqual(p.source.timed_out, [HANG], 'the unfinished file is one that ran out of time');
  assert.deepEqual(p.tree, { files: [], tests: [] });
  const { r, md } = await reportOf(hungAtSource);
  assert.equal(r.clean, false);
  assert.deepEqual([r.missing_parts, r.cut_parts], [['files'], [{ part: 'files', side: 'source', why: 'out of time', running: [HANG] }]]);
  assert.deepEqual(r.not_compared, [{ file: HANG, sides: ['source'] }]);
  assert.deepEqual(r.failing, [], 'a side that never began fails nothing');
  assert.ok(md.includes(`- Parts cut short, with only the results so far: files (out of time, at the source): still running \`${HANG}\`\n`), md);
});

test('G3: a file unfinished in the tree counts as not passing, and one never begun is not said to be missing from the tree', async () => {
  const [, { code, err }] = await bothHung();
  assert.equal(code, 1, err);
  assert.match(err, new RegExp(`^parity: files, in the tree: out of time: still running: ${HANG} `, 'm'));
  const p = partOf(hungInTree);
  assert.deepEqual(p.cut, { side: 'tree', why: 'out of time', running: [HANG] });
  assert.deepEqual(p.source.files, [FIRST, HANG, LATER]);
  assert.deepEqual(p.tree.files, [FIRST, HANG]);
  const { r, md } = await reportOf(hungInTree);
  assert.equal(r.clean, false);
  assert.ok(r.failing.some((f) => f.file === HANG), md);
  assert.deepEqual(r.failing.filter((f) => f.file !== HANG), [], 'neither the finished file nor the one never begun');
  assert.deepEqual(r.not_compared, [{ file: HANG, sides: ['tree'] }]);
  assert.ok(md.includes('(missing parts: files)') && md.includes(`files (out of time, in the tree): still running \`${HANG}\``), md);
});

test('G4: a runner that doesn\'t stop when told is killed with what it started, and its files are named all the same', () => {
  // it prints one finished file, starts one that never ends as run.mjs does and a process that is no test, and takes no SIGTERM
  const runner = `import { spawn } from 'node:child_process';
import fs from 'node:fs';
process.on('SIGTERM', () => {});
delete process.env.NODE_TEST_CONTEXT; // as run.mjs does: with it, node --test runs nothing
console.log(['# ${FIRST}', 'TAP version 13', '# Subtest: first passes', 'ok 1 - first passes', '1..1', '# tests 1', '# duration_ms 5.1'].join('\\n'));
const c = spawn(process.execPath, ['--test', '--test-reporter=tap', '${HANG}'], { detached: true, stdio: ['ignore', 'ignore', 'ignore'] });
const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
fs.writeFileSync(process.cwd() + '.runner', process.pid + ' ' + c.pid + ' ' + other.pid);
setInterval(() => {}, 1000);
`;
  const work = workOf({ [FIRST]: passes('first'), [HANG]: hangs }, { runner });
  const res = testPart({ work, part: FILES_PART, limit: 0.2, grace: 1 });
  assert.deepEqual(res.cut, { side: 'source', why: 'out of time', running: [HANG] });
  for (const pid of fs.readFileSync(path.join(work, 'source.runner'), 'utf8').split(' ').map(Number)) assert.equal(alive(pid), false, `process ${pid} still runs`);
  assert.deepEqual(res.source.timed_out, [HANG], 'named though its TAP never came');
  assert.deepEqual(res.source.tests.filter((t) => t.status === 'pass').map((t) => t.file), [FIRST]);
});

test('G5: in a run cut short a file finished only if it wasn\'t running and its TAP has node\'s totals', () => {
  const tap = (f, { total = true, retry = '' } = {}) => [`# ${f}${retry}`, 'TAP version 13', '# Subtest: t', 'ok 1 - t', '1..1', ...(total ? ['# tests 1', '# duration_ms 12.5'] : [])];
  const RETRY = ' (retry: it failed once, and test/flaky.json lists it)';
  const late = (lines, cut) => parseTap(lines.join('\n'), { cut }).timed_out;
  assert.deepEqual(late([...tap(FIRST), ...tap(HANG, { total: false })], []), [HANG], 'no totals: a file stopped between two looks');
  assert.deepEqual(late(tap(FIRST), [HANG]), [HANG], 'running, and nothing printed');
  assert.deepEqual(late(tap(FIRST), [FIRST]), [FIRST], 'its first run ended and its retry was running');
  assert.deepEqual(late([...tap(FIRST), ...tap(FIRST, { total: false, retry: RETRY })], []), [FIRST], 'its retry was stopped');
  assert.deepEqual(late([...tap(LATER, { total: false }), 'summary: 1 files, concurrency 1', `${LATER}  1.0  ok`, ...tap(FIRST)], []), [], 'a row from a step that did end stands');
  const cut = parseTap(tap(HANG, { total: false }).join('\n'), { cut: [HANG] });
  assert.deepEqual(cut.tests.filter((t) => t.status === 'fail'), [{ file: HANG, name: null, status: 'fail', why: 'timed out' }]);
  assert.deepEqual(cut.seconds, {}, 'and it has no time');
  assert.deepEqual(late(tap(FIRST, { total: false }), null), [], 'a run that wasn\'t cut is read as before');
});

test('G6: test-stress gives each part a limit of its own, under its step\'s and the job\'s with time to stop and upload', () => {
  const yml = fs.readFileSync(path.join(here, '../.github/workflows/test-stress.yml'), 'utf8');
  const job = /^  parity-test:\n((?:    .*\n|\s*\n)*)/m.exec(yml)[1];
  const pair = (re) => { const m = re.exec(job); assert.ok(m, `${re} in parity-test`); return [Number(m[1]), Number(m[2])]; };
  const T = "\\$\\{\\{ needs\\.parity-build\\.outputs\\.tells_only == 'true' && (\\d+) \\|\\| (\\d+) \\}\\}";
  const own = pair(new RegExp(`^      LIMIT: ${T}$`, 'm'));
  const step = pair(new RegExp(`^      - name: test\\n(?:        .*\\n)*?        timeout-minutes: ${T}$`, 'm'));
  assert.match(job, /^ {10}node test\/split\/parity\.mjs test --work "\$RUNNER_TEMP\/parity" --part "\$PART" --limit "\$LIMIT"$/m);
  // the job's limit counts its other steps too: the gating run keeps 8 minutes for them, the telling one its step's own
  const whole = Number(/^    timeout-minutes: (\d+)$/m.exec(job)[1]);
  const stop = GRACE_S / 60 + 1;
  assert.ok(own[0] + stop <= step[0], `telling: ${own[0]} + ${stop} is over the step's ${step[0]}`);
  assert.ok(own[1] + stop + 8 <= Math.min(step[1], whole), `gating: ${own[1]} + ${stop} + 8 is over ${Math.min(step[1], whole)}`);
});

test('G7: a part killed from outside leaves no test running', async () => {
  const work = workOf({ [HANG]: hangs });
  const run = start(work), at = path.join(work, 'source.pids');
  await until(() => `the file that never ends:\n${run.err()}`, () => fs.existsSync(at) && /^\d+ \d+$/.test(fs.readFileSync(at, 'utf8')));
  run.kill();
  const pids = fs.readFileSync(at, 'utf8').split(' ').map(Number);
  await until(() => `the end of ${pids.filter(alive)}`, () => !pids.some(alive));
});

test('G8: --limit wants minutes over 0; anything else is refused and nothing is written', async () => {
  const work = workOf({ [FIRST]: passes('first') });
  await Promise.all(['0', 'soon', '-1', '1e9', '1441'].map(async (v) => {
    const { code, err } = await start(work, ['--limit', v]).done;
    assert.equal(code, 2, `${v}: ${err}`);
    assert.match(err, /^parity: --limit wants minutes/, v);
  }));
  assert.equal(fs.existsSync(path.join(work, 'parts')), false);
});

// the test's process, the file's, run.mjs, the watcher: each the parent of the one before
const parentOf = (pid) => Number(spawnSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).stdout);
test('G9: a run stopped by a signal, or whose run.mjs died, is cut short too: its unfinished file never passes, and nothing is left running', async () => {
  await Promise.all([['watcher', 'SIGTERM', 'stopped'], ['runner', 'SIGTERM', 'test/run.mjs ended early (exit 143)'], ['runner', 'SIGKILL', 'test/run.mjs ended early (SIGKILL)']].map(async ([who, signal, why]) => {
    const what = `${signal} to the ${who}`, work = workOf({ [HANG]: { source: hangs, tree: passes('hang') } }), at = path.join(work, 'source.pids');
    const run = start(work);
    await until(() => `${what}: the file that never ends:\n${run.err()}`, () => run.err().includes(`${HANG} started`) && fs.existsSync(at) && /^\d+ \d+$/.test(fs.readFileSync(at, 'utf8')));
    const pids = fs.readFileSync(at, 'utf8').split(' ').map(Number);
    const runner = parentOf(parentOf(pids[0]));
    process.kill(who === 'runner' ? runner : parentOf(runner), signal);
    const { code, err } = await run.done;
    assert.equal(code, 1, `${what}: ${err}`);
    const p = partOf(work);
    // a run.mjs told to stop ends its files before it exits, so a look in between may have seen the file end
    const running = who === 'runner' && signal === 'SIGTERM' ? p.cut?.running.filter((f) => f === HANG) : [HANG];
    assert.deepEqual(p.cut, { side: 'source', why, running }, `${what}: ${err}`);
    assert.ok(err.includes(`parity: files, at the source: ${why}: ${running.length ? `still running: ${HANG} (` : 'no test file was running'}`), `${what}: ${err}`);
    assert.deepEqual(p.source.timed_out, [HANG], `${what}: the unfinished file`);
    assert.deepEqual(p.tree.files, [], `${what}: the tree is not begun`);
    await until(() => `${what}: the end of ${pids.filter(alive)}`, () => !pids.some(alive));
  }));
});

test('G10: a limit that passes between two runs says that no test file was running; a run.mjs that failed with no summary is cut short', async () => {
  const { code, err } = await start(workOf({ [FIRST]: passes('first') }), ['--limit', '0.00001']).done;
  assert.equal(code, 1, err);
  assert.equal(err, 'parity: files, at the source: out of time: no test file was running\n');
  const crash = testPart({ work: workOf({ [FIRST]: passes('first') }, { runner: 'console.log("# ${FIRST}\\nok 1 - t"); process.exit(1);\n'.replace('${FIRST}', FIRST) }), part: FILES_PART });
  assert.deepEqual([crash.cut, crash.source.timed_out], [{ side: 'source', why: 'test/run.mjs ended early (exit 1)', running: [] }, [FIRST]]);
});
