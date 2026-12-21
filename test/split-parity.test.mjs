// The parity run (kit-895): test/split/parity.mjs builds the cutover tree, runs the kit's tests in it
// beside the same tests at the commit, and reports what isn't at 1:1 (parity@1). The P tests run it on
// this checkout's HEAD with two fast files; the L tests check the ledgers on a fixture repo with merge
// commits; the A and W tests build a fixture app and weigh and time fixture pages; the Y tests read
// the workflows. Nothing here runs the whole suite: that is the parity job's, on GitHub's runners.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canDrive, openChrome } from './lib/chrome.mjs';
import {
  PARTS, buildApps, childEnv, compare, differing, firstData, history, gitOf, isClean, judgeStartup, judgeTest as judgeTestOf, mainlineOf,
  pageCommits, pageServer, parseArgs, parseTap, readEntry, sha256, summary, testEntryPath, unportedVm, readsOldPage, weigh, report, build, runPart, FILES_PART, testPart } from './split/parity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'parity.mjs');
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-parity-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

// ---- P: the run on this checkout's HEAD ----
const FAST = ['test/goal-approval-choices.test.mjs', 'test/world-contract.test.mjs'];
const pHome = path.join(tmp, 'p-home');
fs.mkdirSync(pHome);
const pWork = path.join(tmp, 'p-work');
// P judges the parity run alone: a split dir with every manifest*.json and no overlay, as
// split-tool's H tests do. An overlay area may change what FAST reads (pages-docs empties the
// dashboard page goal-approval-choices reads); each area's own test judges that area.
const pSplit = path.join(tmp, 'p-split');
fs.mkdirSync(pSplit);
for (const m of fs.readdirSync(path.join(root, 'test', 'split')).filter((f) => /^manifest.*\.json$/.test(f))) fs.copyFileSync(path.join(root, 'test', 'split', m), path.join(pSplit, m));
// P's run is a plain process, as test-stress runs the tool, and its stdout the JSON alone (kit-1880). In the tree,
// pages() imports the tree's test/lib/chrome.mjs (the apps-tests copy), whose top-level afterEach starts node's test
// runner, which writes to stdout as the run ends: its summary, or, with NODE_TEST_CONTEXT (node --test gives each
// file one), its stream to a parent that isn't there. Without that variable and with the flags, it goes to stderr.
// At the source nothing loads node:test, and neither changes anything.
const pEnv = { ...env, HOME: pHome, DEVTEAM_TEST_CONCURRENCY: '2' };
delete pEnv.NODE_TEST_CONTEXT;
const P = run(process.execPath, ['--test-reporter=tap', '--test-reporter-destination=stderr', tool, '--at', 'HEAD', '--repo', root, '--split-dir', pSplit, '--work', pWork, '--files', FAST.join(','), '--startup-runs', '3', '--json'], { cwd: tmp, env: pEnv, timeout: 240000 });
const pr = (() => { try { return JSON.parse(P.stdout); } catch { return null; } })();
// In a built tree (the kit in modules: package.json's devteam.layout is 2), P's run takes the tree as its
// source, and a tree is not a split source (its gateway.mjs is already split), so P2 and C28 skip there,
// saying why, and run unchanged at the source (layout 1). Ruling m-20261130-120918394-supervisor.
const inTree = (dir) => {
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch { return false; }
  return pkg?.devteam?.layout === 2 ? 'a tree is not a split source; P2/C28 run at source' : false;
};
const TREE = inTree(root);

test('P1: --at HEAD writes parity.json and parity.md with every field the summary names', () => {
  // the first line names what stdout ended with: a report keeps only a failure's first line
  assert.ok(pr, `no JSON (exit ${P.status}${P.signal ? `, ${P.signal}` : ''}${P.error ? `, ${P.error.code ?? P.error.message}` : ''}); stdout ends ${JSON.stringify((P.stdout ?? '').slice(-120))}\nstderr: ${(P.stderr ?? '').slice(-2000)}`);
  assert.equal(pr.parity, 1);
  assert.match(pr.sha, /^[0-9a-f]{40}$/);
  // the split works at the source and in the tree (kit-1775): a tree not built is a failure, never an early pass
  assert.ok(pr.split.ok, `the tree was built: ${pr.split.error}`);
  assert.equal(typeof pr.verify.clean, 'boolean');
  assert.ok(Array.isArray(pr.stale));
  assert.ok(Array.isArray(pr.failing));
  assert.ok(Array.isArray(pr.unported_vm));
  assert.equal(typeof pr.startup.ratio, 'number');
  assert.ok(fs.existsSync(path.join(root, 'apps')) ? Array.isArray(pr.pages) : pr.pages === 'no apps yet', `pages: ${JSON.stringify(pr.pages)?.slice(0, 200)}`);
  assert.ok(Array.isArray(pr.page_commits.unacknowledged) || pr.page_commits.why);
  const md = fs.readFileSync(path.join(pWork, 'parity.md'), 'utf8');
  for (const line of ['- Source: ', '- Verify: ', '- Stale items: ', '- Failing tests: ', '- Unported node:vm tests: ', '- Start-up (whoami, 3 runs each): ', '- Unacknowledged page commits: ']) assert.ok(md.includes(line), `parity.md lacks "${line}"`);
  assert.ok(md.includes('- Pages: no apps yet') || md.includes('- Page '), 'parity.md names the pages');
  assert.ok(md.includes('- Start-up with a compile cache (information only, 3 runs each): ') || md.includes('- Start-up with a compile cache (information only): not measured ('), 'parity.md gives start-up with a compile cache');
  assert.ok(md.includes('- Slower in the tree (over 1.5 times and over 10 s more; information only): '), 'parity.md counts the files slower in the tree');
});

test('P2: both sides ran the named files, test by test, in the tree and at the source', { skip: TREE }, () => {
  assert.ok(pr?.split.ok, `the tree was built: ${pr ? pr.split.error : `no JSON (exit ${P.status}): ${P.stderr.slice(-2000)}`}`);
  const part = JSON.parse(fs.readFileSync(path.join(pWork, 'parts', 'files.json'), 'utf8'));
  for (const side of ['source', 'tree']) {
    assert.deepEqual(part[side].files, FAST, side);
    assert.ok(part[side].tests.filter((t) => t.status === 'pass').length >= 2, `${side} ran tests`);
    assert.deepEqual(Object.keys(part[side].seconds ?? {}).sort(), FAST, `${side} has each file's seconds`);
    for (const f of FAST) assert.ok(part[side].seconds[f] >= 0, `${side}: ${f} took ${part[side].seconds[f]} s`);
  }
  assert.deepEqual(pr.failing, []);
});

test('C28: the source and the tree are git repositories of one commit, so tests that ask git about the kit work', { skip: TREE }, () => {
  assert.ok(pr?.split.ok, `the tree was built: ${pr ? pr.split.error : `no JSON (exit ${P.status}): ${P.stderr.slice(-2000)}`}`);
  for (const [side, want] of [['source', 'test/run.mjs'], ['tree', 'docs/devteam/scripts/cli.mjs']]) {
    const r = run('git', ['-C', path.join(pWork, side), 'ls-files', '--', want]);
    assert.equal(r.status, 0, `git ls-files in ${side}: ${r.stderr}`);
    assert.equal(r.stdout.trim(), want, side);
  }
  // the kit checkout's origin, as test.yml's checkout has it
  const o = run('git', ['-C', root, 'remote', 'get-url', 'origin']);
  for (const side of ['source', 'tree']) {
    const r = run('git', ['-C', path.join(pWork, side), 'remote', 'get-url', 'origin']);
    if (o.status === 0) assert.equal(r.stdout.trim(), o.stdout.trim(), `origin in ${side}`);
    else assert.notEqual(r.status, 0, `no origin in ${side}`);
  }
});

test('P4: P2 and C28 skip only in a built tree: package.json devteam.layout 2, not 1 and not none', () => {
  const at = (pkg) => { const d = fs.mkdtempSync(path.join(tmp, 'layout-')); if (pkg !== undefined) write(path.join(d, 'package.json'), JSON.stringify(pkg)); return inTree(d); };
  assert.equal(at({ devteam: { layout: 1 } }), false, 'the source runs P2 and C28');
  assert.equal(at({ name: 'x' }), false, 'no layout: P2 and C28 run');
  assert.equal(at(undefined), false, 'no package.json: P2 and C28 run');
  assert.equal(at({ devteam: { layout: 2 } }), 'a tree is not a split source; P2/C28 run at source');
  assert.equal(TREE, JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).devteam?.layout === 2 ? 'a tree is not a split source; P2/C28 run at source' : false, 'this checkout');
});

test('C29: start-up takes 50 runs a side unless told otherwise', () => {
  assert.equal(parseArgs(['--at', 'x']).startupRuns, 50);
  assert.equal(parseArgs(['--at', 'x', '--startup-runs', '3']).startupRuns, 3);
});

test('P3: refusals: no --at, a bad --at, a non-empty --work, an unknown part, an unknown option; nothing written', () => {
  // bounded, so a refusal that broke can never start a real run: two fast files, one start-up run, 60 s
  const safe = ['--files', FAST[0], '--startup-runs', '1'];
  const r = (...a) => run(process.execPath, [tool, ...a, ...safe], { cwd: tmp, env: { ...env, HOME: pHome }, timeout: 60000 });
  assert.equal(r().status, 2, 'no --at');
  assert.match(r('--at', 'nope-not-a-sha', '--repo', root).stderr, /is not a commit/);
  const full = path.join(tmp, 'full');
  write(path.join(full, 'x'), 'x');
  const s = r('--at', 'HEAD', '--repo', root, '--work', full);
  assert.match(s.stderr, /not an empty folder/);
  assert.equal(s.status, 2);
  assert.deepEqual(fs.readdirSync(full), ['x']);
  assert.match(r('--at', 'HEAD', '--bogus').stderr, /unknown option --bogus/);
  assert.match(r('test', '--work', pWork, '--part', 'rest 9/9').stderr, /--part wants one of|no build.json/);
  assert.match(r('--at', 'HEAD', '--repo', root, '--work', path.join(root, 'x-parity')).stderr, /inside the git repository/);
});

// ---- the comparison and the bounds ----
const TAP = [
  '# test/a.test.mjs',
  'TAP version 13',
  '# Subtest: outer',
  '    # Subtest: inner one',
  '    ok 1 - inner one',
  '    # Subtest: inner \\# two',
  '    not ok 2 - inner \\# two',
  '    1..2',
  'not ok 1 - outer',
  '# Subtest: skipped',
  'ok 2 - skipped # SKIP no Chrome',
  '# Subtest: later',
  'ok 3 - later # TODO not yet',
  '# test/b.test.mjs',
  'TAP version 13',
  '',
  'summary: 2 files, concurrency 2',
  '',
  'test/a.test.mjs  1.0  failed (exit 1)',
  'test/b.test.mjs  300.0  failed (timed out after 300 s)',
].join('\n');

test('C4: TAP gives each test its joined name and its status; a failed file with no failing test is one failure', () => {
  const { files, tests } = parseTap(TAP);
  assert.deepEqual(files, ['test/a.test.mjs', 'test/b.test.mjs']);
  assert.deepEqual(tests, [
    { file: 'test/a.test.mjs', name: 'outer > inner one', status: 'pass' },
    { file: 'test/a.test.mjs', name: 'outer > inner # two', status: 'fail' },
    { file: 'test/a.test.mjs', name: 'outer', status: 'fail' },
    { file: 'test/a.test.mjs', name: 'skipped', status: 'skip' },
    { file: 'test/a.test.mjs', name: 'later', status: 'todo' },
    { file: 'test/b.test.mjs', name: null, status: 'fail', why: 'failed (timed out after 300 s)' },
  ]);
});

test('C33: two run.mjs outputs joined (rest 1/5: alone, then the shard) are both read; a skip in the second\'s tree is failing', () => {
  const out = (file, line) => [`# ${file}`, 'TAP version 13', '# Subtest: t', line, '', 'summary: 1 file, concurrency 2', '', `${file}  1.0  ok`].join('\n');
  const joined = (line) => `${out('test/alone.test.mjs', 'ok 1 - t')}\n${out('test/shard.test.mjs', line)}\n`;
  const src = parseTap(joined('ok 1 - t')), tr = parseTap(joined('ok 1 - t # SKIP no tool'));
  assert.deepEqual(src.tests.map((x) => x.file), ['test/alone.test.mjs', 'test/shard.test.mjs'], 'the second output\'s tests are read');
  assert.deepEqual(compare(src, tr), [{ file: 'test/shard.test.mjs', name: 't', why: 'runs at the source, skipped in the tree' }]);
});

test('C37: a test name a file repeats is matched by occurrence: a skipped twin behind a passing one is failing', () => {
  const side = (second) => ({ files: ['test/r.test.mjs'], tests: [{ file: 'test/r.test.mjs', name: 'same', status: 'pass' }, { file: 'test/r.test.mjs', name: 'same', status: second }] });
  assert.deepEqual(compare(side('pass'), side('skip')), [{ file: 'test/r.test.mjs', name: 'same', why: 'runs at the source, skipped in the tree' }]);
  assert.deepEqual(compare(side('pass'), side('pass')), []);
});

test('C6: runs at the source and skipped in the tree is failing; skipped on both is not; absent or failing in the tree is', () => {
  const t = (name, status, file = 'test/a.test.mjs') => ({ file, name, status });
  const source = { files: ['test/a.test.mjs', 'test/gone.test.mjs'], tests: [t('runs', 'pass'), t('both skip', 'skip'), t('vanishes', 'pass'), t('breaks', 'pass'), t('was skipped', 'skip')] };
  const tree = { files: ['test/a.test.mjs'], tests: [t('runs', 'skip'), t('both skip', 'skip'), t('breaks', 'fail'), t('was skipped', 'pass')] };
  const f = compare(source, tree).map((x) => `${x.file}|${x.name}|${x.why}`).sort();
  assert.deepEqual(f, [
    'test/a.test.mjs|breaks|fails in the tree',
    'test/a.test.mjs|runs|runs at the source, skipped in the tree',
    'test/a.test.mjs|vanishes|runs at the source, absent in the tree',
    'test/gone.test.mjs|null|not in the tree',
  ]);
  // a part missing: a file the tree side never ran isn't counted (the report names the missing part)
  assert.ok(!compare(source, tree, { partial: true }).some((x) => x.why === 'not in the tree'), 'partial: no "not in the tree"');
});

const base = { split: { ok: true }, verify: { clean: true }, stale: [], missing_parts: [], failing: [], differing: [], unported_vm: [], apps: 'no apps yet', page_commits: { unacknowledged: [], unported: [] } };
test('C5: start-up over 10% slower makes the report not clean; 5% does not', () => {
  const slow = judgeStartup({ runs: 50, source_ms: 100, tree_ms: 120 });
  const fine = judgeStartup({ runs: 50, source_ms: 100, tree_ms: 105 });
  assert.equal(slow.ratio, 1.2);
  assert.equal(isClean({ ...base, startup: slow }), false);
  assert.equal(isClean({ ...base, startup: fine }), true);
});

test('C34: each of a stale item, a missing part, an unported node:vm test and an unaccepted differing test alone makes the report not clean; the summary lists a stale item', () => {
  const ok = { ...base, sha: 'a'.repeat(40), pages: 'no apps yet', startup: judgeStartup({ runs: 50, source_ms: 100, tree_ms: 100 }) };
  assert.equal(isClean(ok), true, 'the base is clean');
  assert.equal(isClean({ ...ok, stale: [{ area: 'tests', kind: 'hash conflict', name: 'x' }] }), false, 'a stale item');
  assert.equal(isClean({ ...ok, missing_parts: ['chrome 4/4'] }), false, 'a missing part');
  assert.equal(isClean({ ...ok, unported_vm: ['test/v.test.mjs'] }), false, 'an unported node:vm test');
  assert.equal(isClean({ ...ok, differing: [{ file: 'test/d.test.mjs', change: 'changed', accepted: false, why: 'no ledger entry' }] }), false, 'an unaccepted differing test');
  assert.equal(isClean({ ...ok, differing: [{ file: 'test/d.test.mjs', change: 'changed', accepted: true, ticket: 'kit-7-test' }] }), true, 'an accepted one is fine');
  const r = { ...ok, stale: [{ area: 'tests', kind: 'hash conflict', name: 'x' }] };
  r.clean = isClean(r);
  assert.match(summary(r), /- Stale items: 1\n/);
  assert.match(summary(r), /## Stale items \(1\)\n\n- \{"area":"tests","kind":"hash conflict","name":"x"\}/);
});

test('C16: a page three times today\'s weight and time is printed and leaves the report clean', () => {
  const r = { ...base, sha: 'a'.repeat(40), startup: judgeStartup({ runs: 50, source_ms: 100, tree_ms: 100 }), page_commits: { ...base.page_commits },
    pages: [{ page: 'hub', weight: { today: 70000, own: 210000, runtime: 135000, own_ratio: 3, whole_ratio: 4.9 }, time: { today_ms: 100, app_ms: 300, ratio: 3 } }] };
  r.clean = isClean(r);
  assert.equal(r.clean, true);
  assert.match(summary(r), /- Page hub: own 210\.0 KB vs today 70\.0 KB \(3\.00×\), runtime 135\.0 KB, whole 4\.90×; first data 300 ms vs today 100 ms \(3\.00×\) \(reported, never failing\)/);
});

// ---- L: the ledgers, on a fixture repo with merge commits ----
const L = path.join(tmp, 'ledger');
const lg = (...a) => { const r = run('git', ['-C', L, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]); assert.equal(r.status, 0, `${a.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const merges = {};
function mergeTicket(id, files) {
  lg('checkout', '-q', '-b', `ticket/${id}`, 'main');
  for (const [f, text] of Object.entries(files)) write(path.join(L, f), typeof text === 'function' ? text() : text);
  lg('add', '-A');
  lg('commit', '-qm', id);
  lg('checkout', '-q', 'main');
  lg('merge', '-q', '--no-ff', '-m', `Merge pull request #${Object.keys(merges).length + 1} from someone/ticket/${id}`, `ticket/${id}`);
  merges[id] = lg('rev-parse', 'HEAD');
}
fs.mkdirSync(L);
lg('init', '-q', '-b', 'main');
write(path.join(L, 'docs/devteam/dashboard/index.html'), '<p>1</p>');
write(path.join(L, 'docs/devteam/dashboard/hub.html'), '<p>1</p>');
write(path.join(L, 'test/a.test.mjs'), 'a');
lg('add', '-A');
lg('commit', '-qm', 'start');
mergeTicket('kit-2-before', { 'docs/devteam/dashboard/index.html': '<p>2</p>' });
mergeTicket('kit-895-parity-run', { 'test/split/parity.mjs': '// parity' });
mergeTicket('kit-3-page', { 'docs/devteam/dashboard/index.html': '<p>3</p>' });
mergeTicket('kit-4-page', { 'docs/devteam/dashboard/hub.html': '<p>4</p>', 'docs/devteam/dashboard/index.html': '<p>4</p>' });
mergeTicket('kit-5-ledger', { [`test/split/ledger/pages/${merges['kit-4-page']}.json`]: () => JSON.stringify({ commit: merges['kit-4-page'], pages: { 'docs/devteam/dashboard/hub.html': 'kit-4-page', 'docs/devteam/dashboard/index.html': 'kit-6-later' } }) });
mergeTicket('kit-7-test', { 'test/a.test.mjs': 'a2' });
mergeTicket('kit-8-overlay', { 'test/split/overlay/apps-tests/files/test/b.test.mjs': 'b2' });
mergeTicket('kit-9-patch', { 'test/split/overlay/apps-tests/patches/c.test.mjs.patch': 'p' });
mergeTicket('kit-10-other', { 'README.md': 'r' });
mergeTicket('kit-13-wrong-patch', { 'test/split/overlay/apps-tests/patches/sub/d.test.mjs.patch': 'p' });
mergeTicket('kit-14-page-late', { 'docs/devteam/dashboard/index.html': '<p>14</p>' });
const LSHA = lg('rev-parse', 'HEAD');
// a PR's head: branched before kit-7, it takes main in by a merge of main (second parent), then commits
lg('checkout', '-q', '-b', 'ticket/kit-12-branch', merges['kit-5-ledger']);
write(path.join(L, 'x.txt'), 'x');
lg('add', '-A');
lg('commit', '-qm', 'kit-12 work');
lg('merge', '-q', '--no-ff', '-m', "Merge branch 'main' into ticket/kit-12-branch", 'main');
write(path.join(L, 'y.txt'), 'y');
lg('add', '-A');
lg('commit', '-qm', 'kit-12 more');
const BRANCH = lg('rev-parse', 'HEAD');
lg('checkout', '-q', 'main');
const lgit = gitOf(L);
const hist = history(lgit, LSHA);
const entries = new Map();
const read = (rel) => (entries.has(rel) ? { entry: entries.get(rel) } : fs.existsSync(path.join(L, rel)) ? { entry: JSON.parse(fs.readFileSync(path.join(L, rel), 'utf8')) } : { none: true });
// entries are written against the source text 'orig' unless said; judgeTest reads that source unless said
const entry = (file, ticket, text, src = 'orig') => entries.set(testEntryPath(file), { file, ticket, sha256: sha256(text), source_sha256: src === null ? null : sha256(src) });
const judgeTest = (o) => judgeTestOf({ sourceText: 'orig', ...o });

test('C7: a differing test is accepted with a matching hash, a merged ticket and a PR diff that touches it', () => {
  entry('test/a.test.mjs', 'kit-7-test', 'a in the tree');
  assert.deepEqual(judgeTest({ file: 'test/a.test.mjs', treeText: 'a in the tree', read, hist }), { accepted: true, ticket: 'kit-7-test' });
});

test('C8: a wrong hash, an unmerged ticket, or a merged PR that didn\'t touch the test: not accepted, the rule named', () => {
  const judged = () => judgeTest({ file: 'test/a.test.mjs', treeText: 'a in the tree', read, hist });
  entry('test/a.test.mjs', 'kit-7-test', 'other text');
  assert.match(String(judged().why), /the tree's text has sha256/, 'a wrong hash is named');
  entry('test/a.test.mjs', 'kit-11-unmerged', 'a in the tree');
  assert.match(String(judged().why), /kit-11-unmerged is not merged/, 'an unmerged ticket is named');
  entry('test/a.test.mjs', 'kit-10-other', 'a in the tree');
  assert.match(String(judged().why), /doesn't touch test\/a\.test\.mjs/, 'a PR that didn\'t touch the test is named');
  assert.match(judgeTest({ file: 'test/none.test.mjs', treeText: 'x', read, hist }).why, /no ledger entry test\/split\/ledger\/tests\/none\.test\.mjs\.json/);
});

test('C18: the hash is of the tree\'s text, never the source\'s', () => {
  const src = path.join(tmp, 'c18-src'), tr = path.join(tmp, 'c18-tree');
  write(path.join(src, 'test/a.test.mjs'), 'a2');
  write(path.join(tr, 'test/a.test.mjs'), 'a2, rewritten in the tree');
  write(path.join(src, 'test/same.test.mjs'), 's');
  write(path.join(tr, 'test/same.test.mjs'), 's');
  assert.deepEqual(differing({ source: src, tree: tr }), [{ file: 'test/a.test.mjs', change: 'changed', treeText: 'a2, rewritten in the tree', sourceText: 'a2' }]);
  entry('test/a.test.mjs', 'kit-7-test', 'a2');
  assert.equal(judgeTest({ file: 'test/a.test.mjs', treeText: 'a2, rewritten in the tree', read, hist }).accepted, false);
  entry('test/a.test.mjs', 'kit-7-test', 'a2, rewritten in the tree');
  assert.equal(judgeTest({ file: 'test/a.test.mjs', treeText: 'a2, rewritten in the tree', read, hist }).accepted, true);
});

test('C19: a PR diff that touches only the overlay path making the test counts: files/test/<f> or patches/<f>.patch', () => {
  entry('test/b.test.mjs', 'kit-8-overlay', 'b2');
  assert.equal(judgeTest({ file: 'test/b.test.mjs', treeText: 'b2', read, hist }).accepted, true);
  entry('test/c.test.mjs', 'kit-9-patch', 'c2');
  assert.equal(judgeTest({ file: 'test/c.test.mjs', treeText: 'c2', read, hist }).accepted, true);
  // a patch counts only at its own path: patches/sub/d.test.mjs.patch is not test/d.test.mjs's
  entry('test/d.test.mjs', 'kit-13-wrong-patch', 'd2');
  assert.match(String(judgeTest({ file: 'test/d.test.mjs', treeText: 'd2', read, hist }).why), /doesn't touch test\/d\.test\.mjs/);
});

test('C21: on a PR head that took main in, merged tickets and page commits come from main\'s first-parent line', () => {
  const mainline = mainlineOf(lgit, BRANCH, 'main');
  assert.equal(mainline, LSHA, 'the latest main commit the branch holds');
  assert.equal(history(lgit, BRANCH).merged('kit-10-other'), false, 'the head\'s own first-parent line misses it (why main\'s is read)');
  assert.equal(history(lgit, mainline).merged('kit-10-other'), true);
  assert.equal(mainlineOf(lgit, BRANCH, 'no-such-ref'), BRANCH, 'no main ref: the sha itself');
});

test('C30: report() at a PR head that took main in reads main\'s line: a ticket and a page commit merged after the branch point count', async () => {
  const work = path.join(tmp, 'c30-work');
  write(path.join(work, 'build.json'), JSON.stringify({ parity: 1, sha: BRANCH, files: ['test/a.test.mjs'], split: { ok: true, stale: [] }, verify: { clean: true, problems: [] } }));
  write(path.join(work, 'parts/files.json'), JSON.stringify({ part: 'files', source: { files: [], tests: [] }, tree: { files: [], tests: [] } }));
  write(path.join(work, 'source/test/a.test.mjs'), 'orig');
  write(path.join(work, 'tree/test/a.test.mjs'), 'a in the tree');
  write(path.join(work, 'source', testEntryPath('test/a.test.mjs')), JSON.stringify({ file: 'test/a.test.mjs', ticket: 'kit-7-test', sha256: sha256('a in the tree'), source_sha256: sha256('orig') }));
  assert.equal(history(lgit, BRANCH).merged('kit-7-test'), false, 'the head\'s own line misses kit-7');
  const r = await report({ sha: BRANCH, repo: L, work, mainRef: 'main' });
  assert.equal(r.main, LSHA, 'report names mainline');
  assert.deepEqual(r.differing.map((d) => [d.file, d.accepted]), [['test/a.test.mjs', true]], 'kit-7, merged on main after the branch point, accepts the entry');
  assert.ok(r.page_commits.unacknowledged.some((c) => c.commit === merges['kit-14-page-late']), 'a page commit on main after the branch point is listed');
});

test('C24: an entry is void once the test changed on main since it was written (source_sha256)', () => {
  entry('test/a.test.mjs', 'kit-7-test', 'a in the tree', 'orig');
  const r = judgeTest({ file: 'test/a.test.mjs', treeText: 'a in the tree', sourceText: 'orig, and a new case on main', read, hist });
  assert.equal(r.accepted, false, 'a change on main voids the entry');
  assert.match(r.why, /changed on main since/);
  entry('test/new.test.mjs', 'kit-7-test', 'added in the tree', null);
  assert.match(String(judgeTest({ file: 'test/new.test.mjs', treeText: 'added in the tree', sourceText: null, read, hist }).why), /doesn't touch|not merged/, 'an added file pins source_sha256 null');
});

test('C25: a node:vm page test stays unported while its tree text still evaluates a page, rewritten or not', () => {
  const src = path.join(tmp, 'c25-src'), tr = path.join(tmp, 'c25-tree');
  const vm = "import vm from 'node:vm';\nconst page = read('docs/devteam/dashboard/index.html');\nconst cli = read('docs/devteam/scripts/devteam.mjs');\n";
  for (const f of ['same', 'rewritten', 'ported']) write(path.join(src, `test/${f}.test.mjs`), vm);
  write(path.join(src, 'test/plain.test.mjs'), "const x = 'index.html';\n");
  write(path.join(tr, 'test/same.test.mjs'), vm);
  write(path.join(tr, 'test/rewritten.test.mjs'), vm.replace("read('docs/devteam/scripts/devteam.mjs')", 'cliSource()'));
  write(path.join(tr, 'test/ported.test.mjs'), "import { x } from '../apps/dashboard/lib-dist/x.js';\n");
  write(path.join(tr, 'test/plain.test.mjs'), "const x = 'index.html';\n");
  assert.deepEqual(unportedVm({ source: src, tree: tr }), ['test/rewritten.test.mjs', 'test/same.test.mjs']);
});

test('A4: unportedVm counts a read of an old page, not a mention', () => {
  const src = path.join(tmp, 'a4-src'), tr = path.join(tmp, 'a4-tree');
  const files = {
    'a-reads': "import vm from 'node:vm';\nconst page = fs.readFileSync(path.join(kit, 'docs/devteam/dashboard/index.html'), 'utf8');\n",
    'b-comment': "import vm from 'node:vm';\n// the same rule as index.html's\nconst x = 1;\n",
    'c-data': "import vm from 'node:vm';\nconst subject = { kind: 'artifact', path: 'index.html' };\n",
    'd-writes': "import vm from 'node:vm';\nfs.writeFileSync(path.join(dir, 'docs/devteam/dashboard/index.html'), '<p>1</p>');\n",
  };
  for (const [f, text] of Object.entries(files)) for (const side of [src, tr]) write(path.join(side, `test/${f}.test.mjs`), text);
  assert.deepEqual(unportedVm({ source: src, tree: tr }), ['test/a-reads.test.mjs']);
});

test('A4: readsOldPage is a page path given to a read call, outside comments and data', () => {
  for (const text of [
    'const html = fs.readFileSync(new URL(`../docs/devteam/dashboard/${p}`, import.meta.url), \'utf8\');',
    "const hub = fs.readFileSync(path.join(x, 'dashboard', 'hub.html'), 'utf8');",
    "const c = await cliRead('docs/devteam/dashboard/canvas.html');",
    "const b = fs.readFileSync(path.join(kit, 'dashboard/browser.html'));",
  ]) assert.equal(readsOldPage(text), true, text);
  for (const text of [
    '// see index.html',
    "const s = { path: 'index.html' };",
    "// fs.readFileSync(path.join(kit, 'dashboard', 'index.html'))",
    "/* fs.readFileSync('docs/devteam/dashboard/index.html') */",
    "fs.writeFileSync(path.join(L, 'docs/devteam/dashboard/index.html'), '<p>1</p>');",
    'const a = fs.readFileSync(path.join(root, `apps/dashboard/${f}`));',
    "const a = fs.readFileSync(path.join(root, 'apps', 'dashboard', 'index.html'));",
    "const u = 'http://x/'; const i = fs.readFileSync('index.html');",
  ]) assert.equal(readsOldPage(text), false, text);
});

test('C26: a ledger entry that is not JSON, too big, short of a field, or for another file is a bad entry', () => {
  const dir = path.join(tmp, 'c26');
  const put = (f, text) => write(path.join(dir, testEntryPath(f)), text);
  put('test/j.test.mjs', '{ not json');
  put('test/big.test.mjs', JSON.stringify({ file: 'test/big.test.mjs', pad: 'x'.repeat(70000) }));
  put('test/short.test.mjs', JSON.stringify({ file: 'test/short.test.mjs', ticket: 'kit-7-test' }));
  put('test/other.test.mjs', JSON.stringify({ file: 'test/else.test.mjs', ticket: 'kit-7-test', sha256: sha256('t'), source_sha256: null }));
  const why = (f) => judgeTest({ file: f, treeText: 't', read: (rel) => readEntry(dir, rel), hist }).why;
  assert.match(why('test/j.test.mjs'), /bad entry .*not JSON/);
  assert.match(why('test/big.test.mjs'), /bad entry .*over 65536 bytes/);
  assert.match(why('test/short.test.mjs'), /bad entry .*wants/);
  assert.match(why('test/other.test.mjs'), /bad entry .*wants \{ "file": "test\/other\.test\.mjs"/);
});

test('C2: a split that refuses gives a report that says the tree wasn\'t built, and isn\'t clean', () => {
  const sd = path.join(tmp, 'c2-split');
  write(path.join(sd, 'manifest.json'), JSON.stringify({ source: 'src/tool.mjs', dir: 'src/lib', entry: 'src/cli.mjs', cap: 2000, modules: [{ name: 'one', from: { line: 1 } }], place: {} }));
  const home = path.join(tmp, 'c2-home');
  fs.mkdirSync(home);
  const r = run(process.execPath, [tool, '--at', LSHA, '--repo', L, '--split-dir', sd, '--work', path.join(tmp, 'c2-work'), '--files', 'test/a.test.mjs', '--startup-runs', '1', '--json'], { cwd: tmp, env: { ...env, HOME: home }, timeout: 120000 });
  assert.equal(r.status, 1, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.split.ok, false);
  assert.match(j.split.error, /src\/tool\.mjs is not in/);
  assert.equal(j.clean, false);
  assert.match(fs.readFileSync(path.join(tmp, 'c2-work', 'parity.md'), 'utf8'), /- Verify: tree not built: split: manifest\.json: src\/tool\.mjs is not in/);
});

test('C35: build carries split\'s --json stale items into build.json and still tests the stale tree', async () => {
  const stub = path.join(tmp, 'c35-split.mjs');
  write(stub, `import fs from 'node:fs';
const a = process.argv.slice(2);
if (a.includes('--verify')) { console.log(JSON.stringify({ clean: true, report: [] })); process.exit(0); }
const out = a[a.indexOf('--out') + 1];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/README.md', 'tree');
console.log(JSON.stringify({ stale: [{ area: 'tests', kind: 'hash conflict', name: 'x' }] }));
`);
  const work = path.join(tmp, 'c35-work');
  const b = await build({ sha: LSHA, repo: L, work, startupRuns: 1, files: ['test/a.test.mjs'], split: stub });
  assert.equal(b.split.ok, true, 'a stale tree is built');
  assert.deepEqual(b.split.stale, [{ area: 'tests', kind: 'hash conflict', name: 'x' }]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'build.json'), 'utf8')).split.stale, b.split.stale);
});

// a split stand-in like C35's that also logs each call's argv, one JSON line each, to <stub>.argv;
// it reports two stale items, an object and a string (the summary prints each kind its own way)
const STALE = [{ area: 'tests', kind: 'hash conflict', name: 'x' }, 'a stale string'];
function argvStub(name) {
  const stub = path.join(tmp, `${name}-split.mjs`);
  write(stub, `import fs from 'node:fs';
const a = process.argv.slice(2);
fs.appendFileSync(process.argv[1] + '.argv', JSON.stringify(a) + '\\n');
if (a.includes('--verify')) { console.log(JSON.stringify({ clean: true, report: [] })); process.exit(0); }
const out = a[a.indexOf('--out') + 1];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + '/README.md', 'tree');
console.log(JSON.stringify({ stale: ${JSON.stringify(STALE)} }));
`);
  return { stub, calls: () => fs.readFileSync(`${stub}.argv`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

test('C39: split\'s stale items reach the report end to end: parity.json lists them, the summary counts them, not clean', async () => {
  const { stub } = argvStub('c39');
  const work = path.join(tmp, 'c39-work');
  await build({ sha: LSHA, repo: L, work, startupRuns: 1, files: ['test/a.test.mjs'], split: stub });
  // the files part as a test stage writes it, with no tests either side, so no part is missing
  write(path.join(work, 'parts/files.json'), JSON.stringify({ part: 'files', source: { files: [], tests: [] }, tree: { files: [], tests: [] } }));
  const r = await report({ sha: LSHA, repo: L, work, mainRef: 'main' });
  assert.deepEqual(r.stale, STALE, 'the report carries split\'s stale items');
  assert.equal(r.counts.stale, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'parity.json'), 'utf8')).stale, STALE);
  const md = fs.readFileSync(path.join(work, 'parity.md'), 'utf8');
  assert.ok(md.includes('- Stale items: 2\n'), 'parity.md counts the stale items');
  assert.ok(md.includes(`## Stale items (2)\n\n- ${JSON.stringify(STALE[0])}\n- a stale string\n`), 'parity.md lists the stale items');
  assert.equal(r.clean, false);
});

test('C40: build() given no split dir calls split with no --split-dir; given one, passes it', async () => {
  const none = argvStub('c40-none');
  await build({ sha: LSHA, repo: L, work: path.join(tmp, 'c40-none-work'), startupRuns: 1, files: ['test/a.test.mjs'], split: none.stub });
  const calls = none.calls();
  assert.equal(calls.length, 2, 'split ran to build and to verify');
  for (const a of calls) assert.ok(!a.includes('--split-dir'), `split got --split-dir with none given: ${JSON.stringify(a)}`);
  const sd = path.join(tmp, 'c40-dir');
  const given = argvStub('c40-given');
  await build({ sha: LSHA, repo: L, splitDir: sd, work: path.join(tmp, 'c40-given-work'), startupRuns: 1, files: ['test/a.test.mjs'], split: given.stub });
  assert.equal(given.calls().length, 2, 'split ran to build and to verify');
  for (const a of given.calls()) assert.equal(a[a.indexOf('--split-dir') + 1], sd, `split got the dir given: ${JSON.stringify(a)}`);
});

test('C41: the build stage given no --split-dir (test-stress\'s command) leaves split on its own manifests, test/split\'s', () => {
  // the fixture holds none of the kit's sources, so split refuses on the first manifest it reads, and names it
  const work = path.join(tmp, 'c41-work');
  const home = path.join(tmp, 'c41-home');
  fs.mkdirSync(home);
  const r = run(process.execPath, [tool, 'build', '--at', LSHA, '--repo', L, '--work', work, '--startup-runs', '1'], { cwd: tmp, env: { ...env, HOME: home }, timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  const b = JSON.parse(fs.readFileSync(path.join(work, 'build.json'), 'utf8'));
  assert.equal(b.split.ok, false);
  const m = /^split: (manifest[^:/]*\.json): /.exec(b.split.error ?? '');
  assert.ok(m, `split read no manifest of its own dir: ${b.split.error}`);
  assert.ok(fs.existsSync(path.join(root, 'test', 'split', m[1])), `${m[1]} is test/split's`);
});

test('C9: page commits after the baseline need a ledger entry; one names its tickets; before the baseline none count', () => {
  const pc = pageCommits({ git: lgit, mainline: LSHA, read, hist });
  assert.equal(pc.baseline, merges['kit-895-parity-run']);
  assert.deepEqual(pc.unacknowledged.map((c) => c.commit), [merges['kit-3-page'], merges['kit-14-page-late']]);
  assert.deepEqual(pc.unported, [{ commit: merges['kit-4-page'], open: [{ page: 'docs/devteam/dashboard/index.html', ticket: 'kit-6-later' }] }]);
  assert.ok(!JSON.stringify(pc).includes(merges['kit-2-before']), 'a page commit before the baseline is not listed');
});

// ---- A and W: apps, weight and time ----
function demoApp(dir) {
  write(path.join(dir, 'apps/demo/package.json'), JSON.stringify({ name: 'demo', version: '1.0.0', private: true, scripts: { build: 'node build.mjs' } }));
  write(path.join(dir, 'apps/demo/package-lock.json'), JSON.stringify({ name: 'demo', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'demo', version: '1.0.0' } } }));
  write(path.join(dir, 'apps/demo/.npmrc'), 'audit=false\nfund=false\nupdate-notifier=false\n');
  write(path.join(dir, 'apps/demo/build.mjs'), `import fs from 'node:fs';
fs.mkdirSync('out', { recursive: true }); fs.mkdirSync('lib-dist', { recursive: true });
fs.writeFileSync('out/index.html', '<p>demo</p>');
fs.writeFileSync('out/base-path.txt', JSON.stringify(process.env.DEVTEAM_BASE_PATH ?? null));
fs.writeFileSync('lib-dist/x.js', 'export const x = 1;');
`);
}
test('C13: on Node 24 each app builds with an empty base path, out/ lands in docs/devteam/apps/<app>/, lib-dist/ stays', () => {
  const tree = path.join(tmp, 'apps-tree');
  demoApp(tree);
  const home = path.join(tmp, 'apps-home');
  fs.mkdirSync(home);
  const [a] = buildApps({ tree, home, major: 24 });
  assert.equal(a.ok, true, a.why);
  assert.equal(fs.readFileSync(path.join(tree, 'docs/devteam/apps/demo/index.html'), 'utf8'), '<p>demo</p>');
  assert.equal(fs.readFileSync(path.join(tree, 'docs/devteam/apps/demo/base-path.txt'), 'utf8'), '""');
  assert.ok(fs.existsSync(path.join(tree, 'apps/demo/lib-dist/x.js')));
  const other = path.join(tmp, 'apps-tree-22');
  demoApp(other);
  assert.deepEqual(buildApps({ tree: other, home, major: 22 }), [{ app: 'demo', ok: false, why: 'apps build on Node 24 only (this is Node 22)' }]);
  assert.equal(buildApps({ tree: path.join(tmp, 'no-apps'), home }), 'no apps yet');
});

const OUT = path.join(tmp, 'out');
write(path.join(OUT, 'index.html'), '<html><script src="/_next/static/chunks/rt.js"></script><script src="/_next/static/chunks/home.js"></script><script nomodule src="/_next/static/chunks/poly.js"></script><link rel="stylesheet" href="/_next/static/css/a.css"></html>');
write(path.join(OUT, 'view/canvas/index.html'), '<html><script src="/_next/static/chunks/rt.js"></script><script src="/_next/static/chunks/canvas.js"></script><link rel="stylesheet" href="/_next/static/css/a.css"></html>');
write(path.join(OUT, '404.html'), '<html><script src="/_next/static/chunks/rt.js"></script></html>');
write(path.join(OUT, '_next/static/chunks/rt.js'), 'r'.repeat(5000) + Math.random());
write(path.join(OUT, '_next/static/chunks/home.js'), 'fetch("/api/x").then((r) => r.json()).then(() => { document.body.dataset.data = "1"; });');
write(path.join(OUT, '_next/static/chunks/canvas.js'), 'c'.repeat(100));
write(path.join(OUT, '_next/static/chunks/poly.js'), 'p'.repeat(100000) + Math.random());
write(path.join(OUT, '_next/static/css/a.css'), 'body{}');

test('C14: the runtime is the files every exported page names; own is the rest plus the page; nomodule is not counted', async () => {
  const zlib = await import('node:zlib');
  const g = (f) => zlib.gzipSync(fs.readFileSync(path.join(OUT, f)), { level: 6 }).length;
  const w = weigh({ out: OUT, route: '/', oldHtml: Buffer.from('<p>today</p>') });
  assert.equal(w.runtime, g('_next/static/chunks/rt.js'));
  assert.equal(w.own, g('index.html') + g('_next/static/chunks/home.js') + g('_next/static/css/a.css'));
  assert.equal(w.today, zlib.gzipSync(Buffer.from('<p>today</p>'), { level: 6 }).length);
});

test('C15: time to first data, today and in the app; a page that asks for no data is not measured', { skip: canDrive ? false : 'needs Chrome and Node 22+ (lib/chrome.mjs canDrive)' }, async (t) => {
  const chrome = await openChrome();
  t.after(() => chrome.close());
  const today = await pageServer({ route: '/', html: '<script>fetch("/api/data").then((r) => r.json())</script>' });
  t.after(() => today.close());
  const app = await pageServer({ route: '/', html: fs.readFileSync(path.join(OUT, 'index.html')), out: OUT });
  t.after(() => app.close());
  const quiet = await pageServer({ route: '/', html: '<p>no data</p>' });
  t.after(() => quiet.close());
  assert.equal(typeof await firstData(chrome, `${today.origin}/`, { loads: 2 }), 'number');
  assert.equal(typeof await firstData(chrome, `${app.origin}/`, { loads: 2 }), 'number');
  assert.equal(await firstData(chrome, `${quiet.origin}/`, { loads: 1, wait: 1500 }), null);
});

// a stand-in for lib/chrome.mjs: each newPage() is a tab that records what it was sent. As in lib/chrome.mjs,
// the page's close() only drops its socket (socketClosed); the tab ends only once it was sent Page.close.
function fakeChrome({ navigate = () => {} } = {}) {
  const tabs = [];
  return {
    tabs,
    async newPage() {
      const tab = { sent: [], socketClosed: false };
      tabs.push(tab);
      return {
        async send(method, params) {
          if (tab.socketClosed) throw new Error('socket closed');
          tab.sent.push([method, params?.url]);
          if (method === 'Page.navigate') await navigate(tabs.length, params.url);
          return {};
        },
        async ev() { return 100 + tabs.length; },
        close() { tab.socketClosed = true; },
      };
    },
  };
}
const pageClosed = (tab) => tab.sent.some(([m]) => m === 'Page.close');
test('C42: first data opens a tab per load, navigates it to the page once, and ends every tab with Page.close, even when a load throws', async () => {
  const chrome = fakeChrome();
  assert.equal(await firstData(chrome, 'http://127.0.0.1:1/', { loads: 3 }), 102);
  assert.equal(chrome.tabs.length, 3, 'one tab per load');
  for (const tab of chrome.tabs) {
    assert.deepEqual(tab.sent.filter(([m]) => m === 'Page.navigate'), [['Page.navigate', 'http://127.0.0.1:1/']], 'one navigate, to the page, with no about:blank');
    assert.ok(pageClosed(tab), 'each tab is sent Page.close before its socket drops');
    assert.ok(tab.socketClosed, 'each socket is closed');
  }
  const failing = fakeChrome({ navigate: (n) => { if (n === 2) throw new Error('Page.navigate: no answer from Chrome in 30 s'); } });
  await assert.rejects(firstData(failing, 'http://127.0.0.1:1/', { loads: 3 }), /no answer from Chrome/);
  assert.equal(failing.tabs.length, 2, 'no load after the one that threw');
  assert.ok(failing.tabs.every((tab) => pageClosed(tab) && tab.socketClosed), 'the tab that threw is sent Page.close too');
});

test('C43: today\'s dashboard, which leaves a second load in one tab unanswered, is measured over two loads, and no tab of it is left', { skip: canDrive ? false : 'needs Chrome and Node 22+ (lib/chrome.mjs canDrive)' }, async (t) => {
  const chrome = await openChrome();
  t.after(() => chrome.close());
  // in the tree, today's dashboard is the app's exported page, served with its files as parity's pages() serves it (kit-1007-dashboard-e2e, cause C)
  const appOut = path.join(root, 'docs/devteam/apps/dashboard');
  const today = await pageServer({ route: '/', html: fs.readFileSync(path.join(appOut, 'index.html')), out: appOut });
  t.after(() => today.close());
  // Page.close is answered before Chrome drops the tab from its list (on the box it is still listed up to
  // 91 ms after the answer, kit-1452), so one read of the list races the tab's own close. The query tab
  // opens before the loads, and the list is read until no tab at the page's origin is in it, for at most
  // 5 s: a tab really left open is still listed then.
  const q = await chrome.newPage();
  const atOrigin = async () => (await q.send('Target.getTargets')).targetInfos.filter((x) => x.type === 'page' && x.url.startsWith(today.origin)).map((x) => x.url);
  let left;
  try {
    assert.equal(typeof await firstData(chrome, `${today.origin}/`, { loads: 2 }), 'number');
    const end = Date.now() + 5000;
    for (left = await atOrigin(); left.length && Date.now() < end; left = await atOrigin()) await new Promise((r) => setTimeout(r, 50));
  } finally { await q.send('Page.close').catch(() => {}); q.close(); }
  assert.deepEqual(left, [], 'no tab at the page\'s origin is left');
});

test('C44: the source run and the tree run of a part each get a fresh HOME of their own, under the work folder, removed after', () => {
  const work = path.join(tmp, 'c44-work');
  const seen = path.join(tmp, 'c44-homes.txt');
  // the same test both sides: it asserts nothing is under HOME yet, then writes there, and logs its HOME
  const t = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
test('HOME is fresh', () => {
  fs.appendFileSync(${JSON.stringify(seen)}, process.env.HOME + '\\n');
  const mark = path.join(process.env.HOME, 'mark');
  assert.equal(fs.existsSync(mark), false, 'a file an earlier run wrote is under this HOME');
  fs.writeFileSync(mark, 'written');
});
`;
  // run.mjs with what it imports: in the tree it reads through test/lib/cli-source.mjs (the tests area's cliRead)
  const runFiles = ['test/run.mjs', 'test/lib/cli-source.mjs'].filter((f) => fs.existsSync(path.join(root, f)));
  for (const side of ['source', 'tree']) { write(path.join(work, side, 'test/home.test.mjs'), t); for (const f of runFiles) { fs.mkdirSync(path.dirname(path.join(work, side, f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(work, side, f)); } }
  fs.mkdirSync(path.join(work, 'home'), { recursive: true }); // as build() makes it
  write(path.join(work, 'build.json'), JSON.stringify({ sha: 'a'.repeat(40), split: { ok: true }, files: ['test/home.test.mjs'] }));
  const res = testPart({ work, part: FILES_PART });
  for (const side of ['source', 'tree']) assert.deepEqual(res[side].tests.map((x) => [x.name, x.status]), [['HOME is fresh', 'pass']], `${side}: ${JSON.stringify(res[side])}`);
  const homes = fs.readFileSync(seen, 'utf8').trim().split('\n');
  assert.equal(homes.length, 2);
  assert.notEqual(homes[0], homes[1], 'the two runs had one HOME');
  for (const h of homes) {
    assert.equal(path.dirname(h), work, `${h} is not in the work folder`);
    assert.equal(fs.existsSync(h), false, `${h} was left behind`);
  }
});

// ---- Y: the workflows ----
const stress = fs.readFileSync(path.join(root, '.github/workflows/test-stress.yml'), 'utf8');
const testYml = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
test('C3: PARTS are test.yml\'s Node 24 parts, in order, with alone first in rest 1/5', () => {
  const rows = [...testYml.matchAll(/^\s*- \{ node: 24, part: ([^,]+), key: ([^,]+), groups: ([^,]+), shard: '?([^,'} ]*)'?(, alone: true)?/gm)];
  assert.ok(rows.length >= 2, 'test.yml has Node 24 rows');
  assert.deepEqual(PARTS.map((p) => [p.part, p.key, p.groups, p.shard, !!p.alone]), rows.map((m) => [m[1], m[2], m[3], m[4], !!m[5]]));
});

test('C36: test-stress\'s parity-test matrix is PARTS, part for part and key for key', () => {
  const m = /^  parity-test:\n((?:    .*\n|\s*\n)*)/m.exec(stress)?.[1] ?? '';
  const rows = [...m.matchAll(/^\s*- \{ part: ([^,]+), key: ([^,}]+)/gm)].map((x) => [x[1], x[2].trim()]);
  assert.deepEqual(rows, PARTS.map((p) => [p.part, p.key]));
});

test('C31: the report step writes parity.md to the job summary and exits as the report, under GitHub\'s bash -e', () => {
  const step = /^      - name: report\n        run: \|\n((?: {10}.*\n)+)/m.exec(job('parity-report') ?? '')?.[1]?.replace(/^ {10}/gm, '');
  assert.ok(step, 'parity-report has a report step');
  const d = path.join(tmp, 'c31'), bin = path.join(d, 'bin'), rt = path.join(d, 'rt');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(rt, 'parity'), { recursive: true });
  // a stand-in for node: writes the report files and exits 1, as a report that isn't clean does
  write(path.join(bin, 'node'), '#!/bin/bash\necho "# parity@1: not clean" > "$RUNNER_TEMP/parity/parity.md"\necho summary\nexit 1\n');
  fs.chmodSync(path.join(bin, 'node'), 0o755);
  assert.equal(run('tar', ['-C', rt, '-cf', path.join(rt, 'parity-work.tar'), 'parity']).status, 0);
  write(path.join(d, 'step.sh'), step);
  const sum = path.join(d, 'summary.md');
  write(sum, '');
  const r = run('bash', ['--noprofile', '--norc', '-eo', 'pipefail', path.join(d, 'step.sh')], { cwd: d, env: { ...env, PATH: `${bin}:${env.PATH}`, RUNNER_TEMP: rt, GITHUB_STEP_SUMMARY: sum, SHA: 'a'.repeat(40) } });
  assert.equal(r.status, 1, `the step exits as the report: ${r.stderr}`);
  assert.match(fs.readFileSync(sum, 'utf8'), /# parity@1: not clean/, 'parity.md reaches the job summary');
});

test('C32: each part runs test.yml\'s commands for it: alone first where test.yml has it, then its group and shard', () => {
  const d = path.join(tmp, 'c32');
  const log = path.join(d, 'calls.jsonl');
  write(path.join(d, 'test/run.mjs'), `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(process.argv.slice(2)) + '\\n');\nconsole.log('TAP version 13');\n`);
  const rows = [...testYml.matchAll(/^\s*- \{ node: 24, part: ([^,]+), key: [^,]+, groups: ([^,]+), shard: '?([^,'} ]*)'?(, alone: true)?/gm)];
  assert.ok(rows.length >= 2, 'test.yml has Node 24 rows');
  // RUN_ARGS's --carry-alone: what test.yml adds to the shards of a group set with rest in it
  const carry = /^ {6}RUN_ARGS: .*\$\{\{ contains\(matrix\.groups, 'rest'\) && ' --carry-alone (\d+)' \|\| '' \}\}$/m.exec(testYml)?.[1];
  assert.ok(carry, 'test.yml\'s RUN_ARGS passes --carry-alone to the rest shards');
  for (const [, part, groups, shard, alone] of rows) {
    fs.rmSync(log, { force: true });
    runPart({ root: d, part: PARTS.find((p) => p.part === part), files: null, tmp: d, concurrency: 1 });
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).filter((a, i, all) => a !== '--concurrency' && all[i - 1] !== '--concurrency'));
    const want = [...(alone ? [['--group', 'alone']] : []), ['--group', groups, ...(shard ? ['--shard', shard] : []), ...(shard && groups.split(',').includes('rest') ? ['--carry-alone', carry] : [])]];
    assert.deepEqual(calls, want, part);
  }
});

test('C27: the parity parts get test.yml\'s tools and switches: the same pinned installs, the same rest parts, DEVTEAM_TEST_* passed through', () => {
  const blocks = (y) => [...y.matchAll(/^ *- if: matrix\.gitleaks\n *run: \|\n((?: {10}.*\n)+)/gm)].map((m) => m[1].replace(/^ +/gm, ''));
  assert.equal(blocks(testYml).length, 2, 'test.yml installs gitleaks, then sops and age');
  // the parity parts and the release check (kit-1201) each install them as test.yml does
  assert.deepEqual(blocks(job('parity-test') ?? ''), blocks(testYml), 'parity-test');
  assert.deepEqual(blocks(job('release') ?? ''), blocks(testYml), 'release');
  const gl = (y, re) => [...y.matchAll(re)].map((m) => m[1]);
  assert.deepEqual(gl(stress, /^\s*- \{ part: ([^,]+), key: [^,}]+, gitleaks: true \}/gm), gl(testYml, /^\s*- \{ node: 24, part: ([^,]+),.*gitleaks: true/gm));
  assert.match(stress, /DEVTEAM_TEST_GITLEAKS: \$\{\{ matrix\.gitleaks && '1' \|\| '' \}\}/);
  assert.match(stress, /DEVTEAM_TEST_SOPS: \$\{\{ matrix\.gitleaks && '1' \|\| '' \}\}/);
  const e = childEnv('/h', {}, { DEVTEAM_TEST_GITLEAKS: '1', DEVTEAM_TEST_SOPS: '1', DEVTEAM_ROLE: 'worker', DEVTEAM_RUN: '/x' });
  assert.equal(e.DEVTEAM_TEST_GITLEAKS, '1');
  assert.equal(e.DEVTEAM_TEST_SOPS, '1');
  assert.equal(e.DEVTEAM_ROLE, undefined);
  assert.equal(e.DEVTEAM_RUN, undefined);
  assert.equal(e.DEVTEAM_HUB_PORT, '4987', 'the hub port is off 4320');
  assert.match(e.DEVTEAM_CGROUP, /^\/nonexistent\//, 'the cgroup points nowhere');
  assert.match(e.DEVTEAM_MEMINFO, /^\/nonexistent\//, 'meminfo points nowhere');
  assert.equal(e.HOME, '/h');
});

const job = (name) => { const m = new RegExp(`^  ${name}:\\n((?:    .*\\n|\\s*\\n)*)`, 'm').exec(stress); return m ? m[1] : null; };
test('C10: test-stress runs parity daily and on PRs touching test/split, apps, package.json, devteam.mjs or an old page; stress never on a PR; test.yml has no parity', () => {
  const on = /^on:\n((?:  .*\n)+)/m.exec(stress)?.[1] ?? '';
  assert.match(on, /^  pull_request:\n    paths: \['test\/split\/\*\*', 'apps\/\*\*', 'package\.json', 'docs\/devteam\/scripts\/devteam\.mjs', 'docs\/devteam\/dashboard\/index\.html', 'docs\/devteam\/dashboard\/hub\.html', 'docs\/devteam\/dashboard\/canvas\.html', 'docs\/devteam\/dashboard\/browser\.html', 'docs\/devteam\/dashboard\/devteam-ui\.js', 'docs\/devteam\/dashboard\/devteam-ui\.css'\]\n/m);
  assert.match(on, /^  schedule:/m);
  // what each event starts, from the jobs' own conditions (parity-test and parity-report need parity-build)
  const starts = (event_name, inputs = {}) => ['stress', 'release', 'parity-build', 'rehearsal'].filter((j) => new Function('github', 'inputs', `return !!(${/^    if: (.*)$/m.exec(job(j))[1]})`)({ event_name }, inputs));
  assert.deepEqual(starts('schedule'), ['stress', 'parity-build'], 'the daily schedule');
  assert.deepEqual(starts('pull_request'), ['parity-build'], 'a pull request');
  assert.deepEqual(starts('push'), ['rehearsal'], 'a push to main');
  assert.deepEqual(starts('workflow_dispatch'), ['stress'], 'a plain dispatch');
  assert.deepEqual(starts('workflow_dispatch', { rehearsal: true }), ['rehearsal'], 'a rehearsal\'s dispatch');
  assert.deepEqual(starts('workflow_dispatch', { release_nodes: true }), ['release'], 'a release check\'s dispatch');
  assert.deepEqual(starts('workflow_dispatch', { release_nodes: true, rehearsal: true }), ['release'], 'a release check\'s dispatch, whatever else it asks');
  // the whole cutover rehearsal (kit-1860): on a push to main that changes what it runs, every case, with a time limit
  assert.match(on, /^  push:\n    branches: \[main\]\n    paths: \['test\/split\/\*\*', 'test\/lib\/entry-trace\.mjs'\]\n/m);
  assert.match(job('rehearsal') ?? '', /^    timeout-minutes: \d+$/m);
  assert.match(job('rehearsal'), /^        run: node test\/split\/rehearsal\.mjs --at "\$AT" --work "\$RUNNER_TEMP\/rehearsal"$/m, 'the whole rehearsal: no --cases');
  assert.match(stress, /^  group: test-stress-.*\(github\.event_name == 'push' \|\| inputs\.rehearsal\) && '-rehearsal'/m, 'a push or a rehearsal\'s dispatch has a concurrency group of its own');
  const rin = /^      rehearsal:\n((?:        .*\n)+)/m.exec(stress)?.[1] ?? '';
  assert.match(rin, /^        type: boolean$/m, 'rehearsal is a boolean input');
  assert.match(rin, /^        default: false$/m, 'rehearsal is false by default');
  // never on a release check's dispatch (kit-1201), a push or a rehearsal's dispatch (kit-1860)
  assert.match(job('stress') ?? '', /^    if: github\.event_name != 'pull_request' && github\.event_name != 'push' && !inputs\.release_nodes && !inputs\.rehearsal$/m);
  for (const j of ['parity-build', 'parity-test', 'parity-report']) assert.ok(job(j), `job ${j}`);
  assert.match(job('parity-build'), /^    if: github\.event_name != 'workflow_dispatch' && github\.event_name != 'push'$/m);
  assert.match(job('parity-report'), /name: parity-report\n/);
  assert.doesNotMatch(testYml, /parity/);
});

test('C11: the header no longer says the workflow is never a pull_request check, and says when parity runs on one', () => {
  const header = stress.slice(0, stress.indexOf('\non:'));
  assert.doesNotMatch(header, /Never a pull_request check/);
  assert.match(header, /pull request/i);
  assert.match(header, /test\/split\/, apps\/ or the root package\.json/);
  assert.match(header, /never required/i);
});

test('C38: parity-report never fails the run: the job and its report step carry continue-on-error, and the report artifact still uploads', () => {
  const j = job('parity-report') ?? '';
  assert.match(j, /^    continue-on-error: true$/m, 'the job carries continue-on-error');
  const step = /^      - name: report\n((?: {8,}.*\n)+)/m.exec(j)?.[1] ?? '';
  assert.match(step, /^        continue-on-error: true$/m, 'the report step carries continue-on-error, so the job\'s check is green while the step is red');
  assert.match(j, /^      - if: always\(\)\n        uses: actions\/upload-artifact@v4\n        with:\n          name: parity-report$/m, 'the report artifact uploads after a red step');
});

// ---- kit-1201: every push runs Node 24; Node 18, 20 and 22 run in the release check ----
// a job's text in a workflow; its matrix rows; a named step's run block, unindented; a top-level YAML block
const ymlJob = (y, name) => { const m = new RegExp(`^  ${name}:\\n((?:    .*\\n|\\s*\\n)*)`, 'm').exec(y); return m ? m[1] : null; };
const rowsOf = (j) => [...(j ?? '').matchAll(/^\s*- \{ node: (\d+), part: ([^,]+), key: ([^,]+), groups: ('[^']*'|[^,]+), shard: '?([^,'} ]*)'?(, alone: true)?(, gitleaks: true)?/gm)]
  .map((m) => ({ node: m[1], part: m[2], key: m[3], groups: m[4].replace(/'/g, ''), shard: m[5], alone: !!m[6], gitleaks: !!m[7] }));
// every item under a job's matrix include:, whatever its shape, so a row rowsOf can't read is counted, not skipped
const includeItems = (j) => { const m = /^(\s*)include:\n((?:\1 .*\n|\s*\n)*)/m.exec(j ?? ''); if (!m) return 0; const first = /^(\s*)- /m.exec(m[2]); return first ? m[2].split('\n').filter((l) => l.startsWith(`${first[1]}- `)).length : 0; };
// a job's rows, each one read: every include item is a one-line row of the known shape, and a chain row has no shard
const readRows = (j, what) => {
  // the matrix is its include list alone: another key (node: [22]) would add jobs no row names (task-2-2 F1)
  const mx = /^(\s*)matrix:\n((?:\1 .*\n|\s*\n)*)/m.exec(j ?? '');
  assert.ok(mx, `${what}: has a matrix`);
  const keyIndent = /^(\s*)\S/m.exec(mx[2])?.[1] ?? '';
  const keys = mx[2].split('\n').filter((l) => l.startsWith(keyIndent) && /^\S/.test(l.slice(keyIndent.length)) && !/^[#-]/.test(l.slice(keyIndent.length))).map((l) => l.slice(keyIndent.length).split(':')[0]);
  assert.deepEqual(keys, ['include'], `${what}: the matrix has no key but include`);
  const rows = rowsOf(j);
  assert.equal(rows.length, includeItems(j), `${what}: every include item is a row of the known shape`);
  for (const r of rows.filter((x) => x.groups === 'chain')) assert.equal(r.shard, '', `${what}: Node ${r.node}'s chain row has no shard`);
  return rows;
};
const runOf = (j, name) => { const m = new RegExp(`^      - name: ${name}\\n(?: {8}(?!run:).*\\n)*? {8}run: \\|\\n((?: {10}.*\\n|\\s*\\n)+)`, 'm').exec(j ?? ''); return m ? m[1].replace(/^ {10}/gm, '').replace(/\n+$/, '\n') : null; };
// runs a step's script in dir under GitHub's bash -e, with env
const runStep = (dir, script, extra = {}) => { write(path.join(dir, 'step.sh'), script); return run('bash', ['--noprofile', '--norc', '-e', path.join(dir, 'step.sh')], { cwd: dir, env: { ...env, ...extra } }); };
// a scratch checkout of three test files, and the jobs' list artifacts as the download step lays them out
const FILES3 = ['test/a.test.mjs', 'test/b.test.mjs', 'test/c.test.mjs'];
const listsDir = (name, lists) => {
  const d = path.join(tmp, name);
  fs.rmSync(d, { recursive: true, force: true });
  for (const f of FILES3) write(path.join(d, f), '');
  for (const [art, files] of Object.entries(lists)) write(path.join(d, 'lists', art, 'list.txt'), files.map((f) => `${f}  rest  300 s\n`).join(''));
  return d;
};
const whole = (major) => ({ [`list-${major}-chain`]: ['test/a.test.mjs'], [`list-${major}-rest-1`]: ['test/b.test.mjs', 'test/c.test.mjs'] });

test('C45: test.yml\'s kit jobs are Node 24 only, at most 30, and its tests job checks that 24 runs every file once', () => {
  const rows = readRows(ymlJob(testYml, 'kit'), 'test.yml kit');
  assert.ok(rows.length >= 2, 'test.yml has kit rows');
  assert.deepEqual([...new Set(rows.map((r) => r.node))], ['24'], 'every kit row is Node 24');
  assert.ok(rows.length <= 30, `${rows.length} kit jobs, over 30`);
  const cov = runOf(ymlJob(testYml, 'tests'), 'coverage');
  assert.ok(cov, 'the tests job has a coverage step');
  let r = runStep(listsDir('c45', whole(24)), cov);
  assert.equal(r.status, 0, `Node 24's lists name every file once, and nothing else is asked for: ${r.stdout}${r.stderr}`);
  r = runStep(listsDir('c45', { ...whole(24), 'list-24-rest-1': ['test/b.test.mjs'] }), cov);
  assert.equal(r.status, 1, `a file in no 24 list fails: ${r.stdout}`);
  r = runStep(listsDir('c45', { ...whole(24), 'list-24-rest-2': ['test/a.test.mjs'] }), cov);
  assert.equal(r.status, 1, `a file in two 24 lists fails: ${r.stdout}`);
  r = runStep(listsDir('c45', {}), cov);
  assert.equal(r.status, 1, `no 24 lists fails: ${r.stdout}`);
});

test('C46: the release check runs only on a dispatch with release_nodes (a boolean, false by default), in a concurrency group of its own, never on a schedule or a PR, and that dispatch runs no stress', () => {
  const inputs = /^  workflow_dispatch:\n    inputs:\n((?:      .*\n)+)/m.exec(stress)?.[1] ?? '';
  const ri = /^      release_nodes:\n((?:        .*\n)+)/m.exec(inputs)?.[1] ?? '';
  assert.match(ri, /^        type: boolean$/m, 'release_nodes is a boolean input');
  assert.match(ri, /^        default: false$/m, 'release_nodes is false by default');
  for (const j of ['release', 'release-check']) assert.ok(job(j), `job ${j}`);
  assert.match(job('release'), /^    if: github\.event_name == 'workflow_dispatch' && inputs\.release_nodes$/m);
  assert.match(job('release-check'), /^    needs: release$/m);
  assert.match(job('release-check'), /^    if: always\(\) && github\.event_name == 'workflow_dispatch' && inputs\.release_nodes$/m);
  assert.match(job('stress'), /^    if: .* && !inputs\.release_nodes(?: |$)/m);
  assert.match(stress, /^  group: test-stress-.*inputs\.release_nodes && '-release'/m, 'a release dispatch has a concurrency group of its own');
});

test('C47: the release jobs are Node 18, 20 and 22, each group whole in at most 16 shards, alone and gitleaks where test.yml has them, and run test.yml\'s kit commands and settings', () => {
  const rel = job('release') ?? '';
  const rows = readRows(rel, 'release');
  assert.deepEqual([...new Set(rows.map((r) => r.node))], ['18', '20', '22'], 'the release rows are Node 18, 20 and 22');
  for (const node of ['18', '20', '22']) {
    const mine = rows.filter((r) => r.node === node);
    assert.equal(mine.filter((r) => r.groups === 'chain').length, 1, `Node ${node}: one chain`);
    for (const g of new Set(mine.filter((r) => r.groups !== 'chain').map((r) => r.groups))) {
      const shards = mine.filter((r) => r.groups === g);
      const n = Number(shards[0].shard.split('/')[1]);
      assert.ok(n >= 1 && n <= 16, `Node ${node} ${g}: ${n} shards, run.mjs takes 1 to 16`);
      assert.deepEqual(shards.map((r) => r.shard), Array.from({ length: n }, (_, k) => `${k + 1}/${n}`), `Node ${node} ${g}: shards 1/${n} to ${n}/${n}, each once`);
      const rest = g.split(',').includes('rest');
      assert.deepEqual(shards.map((r) => r.alone), shards.map((_, k) => rest && k === 0), `Node ${node} ${g}: alone in the first rest shard alone`);
      assert.deepEqual(shards.map((r) => r.gitleaks), shards.map(() => rest), `Node ${node} ${g}: gitleaks in every rest shard`);
    }
    // before 22 the chrome files ride in the rest shards; from 22 they are a group of their own
    assert.deepEqual([...new Set(mine.map((r) => r.groups))].sort(), node === '22' ? ['chain', 'chrome', 'rest'] : ['chain', 'rest,chrome'], `Node ${node}'s groups`);
  }
  const kit = ymlJob(testYml, 'kit') ?? '';
  for (const step of ['list', 'test']) {
    assert.ok(runOf(kit, step), `test.yml's kit job has a ${step} step`);
    assert.equal(runOf(rel, step), runOf(kit, step), `the ${step} step's commands are test.yml's`);
  }
  // the checkout and the tmux install steps whole (their if, with, env), as test.yml's kit job has them, comments aside
  const stepAt = (j, re) => { const ls = j.split('\n'); const i = ls.findIndex((l) => re.test(l)); if (i < 0) return null; const out = [ls[i]]; for (const l of ls.slice(i + 1)) { if (/^ {6}- /.test(l) || !/^ {7,}\S|^\s*$/.test(l)) break; out.push(l); } return out.filter((l) => !/^\s*#/.test(l) && l.trim()).join('\n'); };
  for (const re of [/^ {6}- uses: actions\/checkout@/, /^ {6}- run: command -v tmux /]) {
    assert.ok(stepAt(kit, re), `test.yml's kit job has ${re}`);
    assert.equal(stepAt(rel, re), stepAt(kit, re), `the release job's ${re} step is test.yml's`);
  }
  // the alone and test steps whole (their if, their env: DEVTEAM_TEST_GITLEAKS and _SOPS, their command), timeouts aside
  const stepOf = (j, head) => { const at = j.indexOf(head); if (at < 0) return null; const end = j.indexOf('\n      - ', at + 1); return j.slice(at, end < 0 ? undefined : end).split('\n').filter((l) => !/^\s*timeout-minutes:/.test(l)).join('\n'); };
  for (const head of ['      - if: matrix.alone\n', '      - name: test\n']) {
    assert.ok(stepOf(kit, head), `test.yml has ${head.trim()}`);
    assert.equal(stepOf(rel, head), stepOf(kit, head), `${head.trim()}: the release step is test.yml's, timeouts aside`);
  }
  const envOf = (j) => (/^    env:\n((?: {6}.*\n)+)/m.exec(j)?.[1] ?? '').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.ok(envOf(kit).includes('CONCURRENCY_HALVES:'), 'test.yml sets CONCURRENCY_HALVES');
  assert.equal(envOf(rel), envOf(kit), 'the release jobs\' env is test.yml\'s kit env (halves, fitted timeouts, RUN_ARGS, the stand-in machine)');
  assert.match(rel, /^          node-version: \$\{\{ matrix\.node \}\}$/m, 'each job runs on its row\'s Node');
  assert.match(rel, /^          name: list-\$\{\{ matrix\.node \}\}-\$\{\{ matrix\.key \}\}$/m, 'each job uploads its list');
});

test('C48: release-check fails unless every release job succeeded and Node 18, 20 and 22 each ran every file once', () => {
  const rc = job('release-check') ?? '';
  const needs = /^      - name: needs\n {8}env:\n {10}NEEDS: \$\{\{ toJSON\(needs\) \}\}\n {8}run: \|\n((?: {10}.*\n)+)/m.exec(rc)?.[1]?.replace(/^ {10}/gm, '');
  assert.ok(needs, 'release-check has a needs step over toJSON(needs)');
  const d = path.join(tmp, 'c48n');
  fs.mkdirSync(d, { recursive: true });
  const N = (result) => JSON.stringify({ release: { result, outputs: {} } });
  assert.equal(runStep(d, needs, { NEEDS: N('success') }).status, 0, 'every release job succeeded');
  for (const result of ['failure', 'cancelled', 'skipped']) assert.equal(runStep(d, needs, { NEEDS: N(result) }).status, 1, `release ${result} fails`);
  assert.equal(runStep(d, needs, { NEEDS: '{}' }).status, 1, 'no needs fails');
  assert.match(rc, /^          pattern: list-\*$/m, 'it downloads every job\'s list');
  const cov = runOf(rc, 'coverage');
  assert.ok(cov, 'release-check has a coverage step');
  const all = { ...whole(18), ...whole(20), ...whole(22) };
  let r = runStep(listsDir('c48', all), cov);
  assert.equal(r.status, 0, `18, 20 and 22 each name every file once: ${r.stdout}${r.stderr}`);
  r = runStep(listsDir('c48', { ...whole(18), ...whole(22) }), cov);
  assert.equal(r.status, 1, `no lists for 20 fails: ${r.stdout}`);
  r = runStep(listsDir('c48', { ...all, 'list-22-rest-1': ['test/b.test.mjs'] }), cov);
  assert.equal(r.status, 1, `a file in no 22 list fails: ${r.stdout}`);
  r = runStep(listsDir('c48', { ...all, 'list-18-rest-2': ['test/c.test.mjs'] }), cov);
  assert.equal(r.status, 1, `a file in two 18 lists fails: ${r.stdout}`);
  r = runStep(listsDir('c48', { ...all, 'list-24-chain': ['test/a.test.mjs'] }), cov);
  assert.equal(r.status, 0, `a 24 list beside them is not 18, 20 or 22's: ${r.stdout}${r.stderr}`);
});

// ---- kit-1874: each file's seconds, the files slower in the tree, start-up with a compile cache ----
test('C49: the summary rows give each file\'s seconds; a row whose time is a timed-out run\'s, or no row, gives none', () => {
  const text = ['# test/a.test.mjs', 'ok 1 - a', '# test/b.test.mjs', 'ok 1 - b', '# test/c.test.mjs', 'not ok 1 - c', '# test/d.test.mjs', 'not ok 1 - d', '# test/e.test.mjs', 'ok 1 - e', '# test/f.test.mjs', 'ok 1 - f', '# test/h.test.mjs', 'not ok 1 - h', '# test/i.test.mjs', 'ok 1 - i', '# test/j.test.mjs', 'ok 1 - j',
    'summary: 8 files, concurrency 2',
    'test/a.test.mjs  12.3  ok', 'test/b.test.mjs  301.0  timed out', 'test/c.test.mjs  4.0  failed (exit 1), and on its retry timed out', 'test/d.test.mjs  0.5  failed (exit 1)', 'test/e.test.mjs  2.0  ok, FLAKY (first run failed (exit 1)), near timeout',
    // a row's time is its first run's, unless a listed flake's retry passed (run.mjs): h and i carry the watchdog's, j its retry's
    'test/h.test.mjs  300.2  timed out, and on its retry failed (exit 1)', 'test/i.test.mjs  120.0  timed out, then passed on its retry: flaky, not listed in test/flaky.json', 'test/j.test.mjs  3.0  ok, FLAKY (first run timed out)',
    // a second run.mjs output joined on (rest 1/n: alone, then the shard), with d run again
    '# test/g.test.mjs', 'ok 1 - g', '# test/d.test.mjs', 'ok 1 - d', 'summary: 2 files, concurrency 2', 'test/g.test.mjs  1.5  ok', 'test/d.test.mjs  0.7  ok', ''].join('\n');
  assert.deepEqual(parseTap(text).seconds, { 'test/a.test.mjs': 12.3, 'test/d.test.mjs': 0.7, 'test/e.test.mjs': 2, 'test/g.test.mjs': 1.5, 'test/j.test.mjs': 3 }, 'a file run again keeps its last row\'s time (d: 0.5, then 0.7)');
});

test('C50: report() keeps each side\'s seconds in parity.json, and parity.md lists, slowest first, the files over 1.5 times and over 10 s more in the tree; the list changes no verdict', async () => {
  const { stub } = argvStub('c50');
  const work = path.join(tmp, 'c50-work');
  await build({ sha: LSHA, repo: L, work, startupRuns: 1, files: ['test/a.test.mjs'], split: stub });
  const source = { 'test/slow.test.mjs': 20, 'test/slower.test.mjs': 40, 'test/ratio.test.mjs': 10, 'test/more.test.mjs': 30, 'test/ten.test.mjs': 10, 'test/zero.test.mjs': 0, 'test/gone.test.mjs': 5, 'test/fast.test.mjs': 50 };
  const tree = { 'test/slow.test.mjs': 30.2, 'test/slower.test.mjs': 100, 'test/ratio.test.mjs': 19.9, 'test/more.test.mjs': 45, 'test/ten.test.mjs': 20, 'test/zero.test.mjs': 10.5, 'test/new.test.mjs': 99, 'test/fast.test.mjs': 20 };
  write(path.join(work, 'parts/files.json'), JSON.stringify({ part: 'files', source: { files: [], tests: [], seconds: source }, tree: { files: [], tests: [], seconds: tree } }));
  const r = await report({ sha: LSHA, repo: L, work, mainRef: 'main' });
  const want = [
    { file: 'test/slower.test.mjs', source_s: 40, tree_s: 100, ratio: 2.5 },
    { file: 'test/slow.test.mjs', source_s: 20, tree_s: 30.2, ratio: 30.2 / 20 },
    { file: 'test/zero.test.mjs', source_s: 0, tree_s: 10.5, ratio: null },
  ];
  assert.deepEqual(r.seconds, { source, tree }, 'each side\'s seconds');
  assert.deepEqual(r.slow, want, 'over 1.5 times and over 10 s more, slowest in the tree first; 1.5 times or 10 s more exactly is not over');
  const j = JSON.parse(fs.readFileSync(path.join(work, 'parity.json'), 'utf8'));
  assert.deepEqual([j.seconds, j.slow], [{ source, tree }, want], 'parity.json has both');
  const md = fs.readFileSync(path.join(work, 'parity.md'), 'utf8');
  assert.ok(md.includes('- Slower in the tree (over 1.5 times and over 10 s more; information only): 3\n'), `parity.md lacks the count line:\n${md}`);
  assert.ok(md.includes('## Slower in the tree, information only (3)\n\n- `test/slower.test.mjs`: 100.0 s in the tree, 40.0 s at the source (2.50×)\n- `test/slow.test.mjs`: 30.2 s in the tree, 20.0 s at the source (1.51×)\n- `test/zero.test.mjs`: 10.5 s in the tree, 0.0 s at the source\n'), `parity.md lacks the section:\n${md}`);
  assert.equal(r.clean, isClean({ ...r, slow: [] }), 'the list changes no verdict');
  const ok = { ...base, sha: 'a'.repeat(40), pages: 'no apps yet', startup: judgeStartup({ runs: 50, source_ms: 100, tree_ms: 100 }), slow: want };
  assert.equal(isClean(ok), true, 'a clean report with slower files stays clean');
  assert.match(summary({ ...ok, clean: isClean(ok) }), /^# parity@1 at aaaaaaaa: clean \(1:1\)$/m);
});

test('C51: start-up with a compile cache: each first start has an empty HOME of its own, the later starts one HOME a start filled; NODE_COMPILE_CACHE, NODE_DISABLE_COMPILE_CACHE and XDG_CACHE_HOME are not passed on', async () => {
  const parity = await import('./split/parity.mjs');
  assert.equal(typeof parity.startupCache, 'function', 'parity.mjs measures start-up with a compile cache');
  const d = path.join(tmp, 'c51'), log = path.join(d, 'log.jsonl');
  // a stand-in devteam.mjs: it logs its side, HOME, whether a cache was there, and the cache switches it got; the tree's keeps a
  // cache, the source's makes only the empty folder (as kit-1754 does before Node writes into it)
  const fake = (keeps) => `import fs from 'node:fs';
import path from 'node:path';
const c = path.join(process.env.HOME, '.cache', 'devteam', 'compile', 'k');
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ side: path.basename(process.cwd()), home: process.env.HOME, had: fs.existsSync(path.join(c, 'x')), env: [process.env.NODE_COMPILE_CACHE, process.env.NODE_DISABLE_COMPILE_CACHE, process.env.XDG_CACHE_HOME] }) + '\\n');
fs.mkdirSync(c, { recursive: true });
${keeps ? "fs.writeFileSync(path.join(c, 'x'), 'code');\n" : ''}`;
  for (const [side, keeps] of [['source', false], ['tree', true]]) write(path.join(d, side, 'docs/devteam/scripts/devteam.mjs'), fake(keeps));
  const work = path.join(d, 'work');
  fs.mkdirSync(work);
  const c = parity.startupCache({ source: path.join(d, 'source'), tree: path.join(d, 'tree'), runs: 3, tmp: work, from: { ...process.env, NODE_COMPILE_CACHE: path.join(d, 'nc'), NODE_DISABLE_COMPILE_CACHE: '1', XDG_CACHE_HOME: path.join(d, 'xdg') } });
  assert.equal(c.runs, 3);
  assert.equal(c.failed, undefined, JSON.stringify(c));
  assert.deepEqual([c.source.kept, c.tree.kept], [false, true], 'the tree kept a compile cache, the source none (an empty folder is none)');
  for (const s of ['source', 'tree']) for (const k of ['first_ms', 'later_ms']) assert.ok(c[s][k] > 0, `${s} ${k}`);
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  for (const side of ['source', 'tree']) {
    const mine = lines.filter((l) => l.side === side);
    assert.equal(mine.length, 7, `${side}: 3 first starts, one that fills the cache, 3 later starts`);
    const homes = Map.groupBy ? Map.groupBy(mine, (l) => l.home) : mine.reduce((m, l) => m.set(l.home, [...(m.get(l.home) ?? []), l]), new Map());
    assert.deepEqual([...homes.values()].map((x) => x.length).sort(), [1, 1, 1, 4], `${side}: a HOME for each first start, one for the rest`);
    for (const [, x] of homes) if (x.length === 1) assert.equal(x[0].had, false, `${side}: a first start found a cache`);
    const later = [...homes.values()].find((x) => x.length === 4);
    assert.deepEqual(later.map((x) => x.had), side === 'tree' ? [false, true, true, true] : [false, false, false, false], `${side}: the later starts ran on the cache the first of them kept`);
    for (const l of mine) assert.deepEqual(l.env, [null, null, null], `${side}: a cache switch reached the start`); // undefined, through JSON
    for (const h of homes.keys()) {
      assert.equal(path.dirname(h), work, `${h} is not in the work folder`);
      assert.equal(fs.existsSync(h), false, `${h} was left behind`);
    }
  }
  // a side that fails is not measured, and says why
  write(path.join(d, 'tree', 'docs/devteam/scripts/devteam.mjs'), 'process.stderr.write("boom\\n"); process.exit(3);\n');
  const f = parity.startupCache({ source: path.join(d, 'source'), tree: path.join(d, 'tree'), runs: 2, tmp: work });
  assert.match(f.failed?.tree ?? '', /^exit 3: boom/);
});

test('C52: parity.md gives the package\'s first and later start beside the single script\'s, as information only, and says whether each kept a compile cache', () => {
  const cache = { runs: 10, source: { first_ms: 101, later_ms: 99, kept: false }, tree: { first_ms: 900, later_ms: 150, kept: true } };
  const ok = { ...base, sha: 'a'.repeat(40), pages: 'no apps yet', startup: { ...judgeStartup({ runs: 50, source_ms: 100, tree_ms: 100 }), cache } };
  assert.equal(isClean(ok), true, 'a first start nine times the script\'s changes no verdict');
  const line = (r) => summary({ ...r, clean: isClean(r) }).split('\n').find((l) => l.startsWith('- Start-up with a compile cache')) ?? '';
  assert.equal(line(ok), '- Start-up with a compile cache (information only, 10 runs each): the package 900 ms at its first start (an empty compile cache), 150 ms later (a warm one); the single script 101 ms first, 99 ms later, and it keeps no compile cache');
  const none = { ...ok, startup: { ...ok.startup, cache: { ...cache, tree: { first_ms: 120, later_ms: 118, kept: false } } } };
  assert.equal(line(none), '- Start-up with a compile cache (information only, 10 runs each): the package 120 ms at its first start (an empty compile cache), 118 ms later (a warm one); the single script 101 ms first, 99 ms later, and it keeps no compile cache; the package kept none either');
  const both = { ...ok, startup: { ...ok.startup, cache: { ...cache, source: { ...cache.source, kept: true } } } };
  assert.match(line(both), /; the single script 101 ms first, 99 ms later, and it kept a compile cache too$/);
  const failed = { ...ok, startup: { ...ok.startup, cache: { runs: 10, failed: { tree: 'exit 3: boom' } } } };
  assert.equal(isClean(failed), true, 'not measured changes no verdict either');
  assert.equal(line(failed), '- Start-up with a compile cache (information only): not measured (tree: exit 3: boom)');
});
