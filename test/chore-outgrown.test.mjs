// The chore/ticket line (kit-179; designs/recurring-checks-and-chores-under-upkeep.md, "The chore/ticket
// line"): an open chore that is not record-keeping raises chore-outgrown (medium) on chore:<slug> on
// either rule alone: it changes a file outside project/ (tests included), or its changes under
// project/, leaving out project/artifacts/ and the log, are over chore_max_lines (default 400)
// changed lines. A kit sync (chore-devteam-sync-*) is left out by name. observe-metrics reads the diff
// with the chore facts (run/cache/chores.json); metrics only reads that file, so the setting's tests
// need no second tick. One fixture project with real chore branches and one tick, under a git spy:
// a fixture and a tick cost tens of seconds on the box, and the file stays well inside CI's 300 s.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, gitShim, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const PROJECT = 'docs/devteam/project';
const kitSrc = (rel) => cliRead(fs.readFileSync, fs, new URL(`../docs/devteam/${rel}`, import.meta.url), 'utf8');

// the chores the fixture holds: { slug: { relative path: line count } }
const CHORES = {
  big: { [`${PROJECT}/designs/big.md`]: 500 },
  bigger: { [`${PROJECT}/designs/bigger.md`]: 700 },
  small: { [`${PROJECT}/designs/small.md`]: 300 },
  edge: { [`${PROJECT}/designs/edge.md`]: 400 },
  over: { [`${PROJECT}/designs/over.md`]: 401 },
  mock: { [`${PROJECT}/artifacts/m/index.html`]: 2000 },
  logs: { [`${PROJECT}/log/extra.jsonl`]: 600 },
  code: { 'src/app.js': 10 },
  tests: { 'test/app.test.mjs': 10 },
  notes: { [`${PROJECT}/settings-notes.md`]: 10 },
  'devteam-sync-next': { 'docs/devteam/scripts/extra.mjs': 10 },
  'fleet-handoff': { 'src/handoff.js': 10 },
  'secret-20261206-1': { 'src/secret.js': 10 },
  landed: { 'src/landed.js': 10 },
  // a folder beside the project folder whose name starts with it is a product folder
  sibling: { 'docs/devteam/project-x/notes.md': 10 },
  'ci-fix-x': { '.github/workflows/x.yml': 10 },
  'devteam-workflow-y': { '.github/workflows/y.yml': 10 },
  'gitleaks-z': { '.gitleaksignore': 10 },
};

let F;
let spy;
let tickCalls = '';
const run = (args, extra = {}) => F.run(F.old, args, { ...SUP, ...extra });
const outgrown = (extra = {}) => { const r = run(['metrics', '--json'], extra); assert.equal(r.status, 0, r.err); return json(r.out).findings.filter((f) => f.kind === 'chore-outgrown'); };
// metrics at the default settings, read once for the tests that only look at it
let atDefault = null;
const base = () => (atDefault ??= outgrown());
const on = (slug, all) => all.filter((f) => f.subject === `chore:${slug}`);
// a setting on main's settings.md (metrics reads it there), or the key taken out with undefined
function setting(key, value) {
  const sf = path.join(F.old, PROJECT, 'settings.md');
  const text = cliRead(fs.readFileSync, fs, sf, 'utf8').replace(new RegExp(`, ${JSON.stringify(key)}: [^,}\\n]*`), '');
  fs.writeFileSync(sf, value === undefined ? text : text.replace('"forge": "git"', `"forge": "git", ${JSON.stringify(key)}: ${JSON.stringify(value)}`));
  F.g(['commit', '-qam', `settings: ${key}`], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
}

before(() => {
  F = fleetFixture('chore-outgrown');
  const { old, g } = F;
  for (const [slug, files] of Object.entries(CHORES)) {
    const dir = path.join(F.base, `mk-${slug}`);
    g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
    for (const [rel, n] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), `${Array.from({ length: n }, (_, i) => `${slug} line ${i}`).join('\n')}\n`);
    }
    g(['add', '-A'], dir);
    g(['commit', '-qm', `chore-${slug}: work`], dir);
    g(['push', '-q', 'origin', `chore-${slug}`], dir);
    g(['worktree', 'remove', '--force', dir], old);
  }
  // one chore already landed on main
  g(['merge', '-q', '--no-ff', '-m', 'land chore-landed', 'chore-landed'], old);
  g(['push', '-q', 'origin', 'main'], old);
  spy = gitShim(F);
  const r = run(['observe-metrics'], spy.env);
  assert.equal(r.status, 0, `observe-metrics: ${r.err || r.out}`);
  tickCalls = spy.calls();
  spy.reset();
});
after(() => F?.done());

test('size: over chore_max_lines under project/ raises; at or under, the mocks and the log do not', () => {
  const all = base();
  const big = on('big', all);
  assert.equal(big.length, 1, `500 lines in project/designs/ raises chore-outgrown: ${JSON.stringify(all)}`);
  assert.equal(big[0].severity, 'medium');
  assert.match(big[0].detail, /500 changed lines/);
  assert.match(big[0].suggestion, /ticket add/);
  assert.match(big[0].suggestion, /chore drop big --reason "became <ticket id>"/);
  assert.deepEqual(on('small', all), [], '300 lines does not raise');
  assert.deepEqual(on('edge', all), [], 'exactly chore_max_lines (400) does not raise');
  assert.equal(on('over', all).length, 1, '401 lines, one over chore_max_lines, raises');
  assert.deepEqual(on('mock', all), [], 'a 2,000-line rebuild under project/artifacts/ does not raise');
  assert.deepEqual(on('logs', all), [], 'lines in the log do not count');
});

test('product: a 10-line change outside project/ raises alone, tests included; a small project change, a sync and record-keeping do not', () => {
  const all = base();
  const code = on('code', all);
  assert.equal(code.length, 1, `a 10-line product-file change raises chore-outgrown: ${JSON.stringify(all)}`);
  assert.match(code[0].detail, /src\/app\.js/);
  assert.equal(on('tests', all).length, 1, 'a change under test/ is a product change');
  assert.equal(on('sibling', all).length, 1, 'a folder beside the project folder sharing its name\'s start is a product folder');
  assert.deepEqual(on('notes', all), [], 'a small change under project/ does not raise');
  assert.deepEqual(on('devteam-sync-next', all), [], 'a kit sync is left out by name');
  assert.deepEqual(on('fleet-handoff', all), [], 'a record-keeping chore is left out');
  assert.deepEqual(on('secret-20261206-1', all), [], 'a record-keeping chore is left out');
  for (const slug of ['ci-fix-x', 'devteam-workflow-y', 'gitleaks-z']) assert.deepEqual(on(slug, all), [], `${slug}: a chore a standing rule lands is left out by name`);
});

test('a chore merged into main raises nothing', () => {
  assert.deepEqual(on('landed', base()), [], 'a merged chore is not open');
});

test('the diff is read by observe-metrics with the chore facts, never by metrics', () => {
  assert.match(tickCalls, /^diff .*--numstat/m, 'observe-metrics reads the chore diff');
  const facts = JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/cache/chores.json'), 'utf8'));
  const code = facts.open.find((x) => x.slug === 'code');
  assert.ok(code && code.changes, `the chore facts carry the diff: ${JSON.stringify(code)}`);
  spy.reset();
  assert.equal(on('code', outgrown(spy.env)).length, 1, 'metrics raises from the cache');
  assert.doesNotMatch(spy.calls(), /^diff /m, 'metrics runs no git diff');
  // the source: the numstat read sits in the chore-facts region, and choreOutgrown runs no git
  const src = kitSrc('scripts/devteam.mjs');
  const region = src.slice(src.indexOf('// chore-facts start'), src.indexOf('// chore-facts end'));
  assert.match(region, /--numstat/, 'the chore facts read the numstat');
  const body = (name) => { const at = src.indexOf(`\nfunction ${name}(`); return at < 0 ? '' : src.slice(at, src.indexOf('\n}\n', at)); };
  assert.ok(body('choreOutgrown').length > 30, 'choreOutgrown is a top-level function');
  assert.doesNotMatch(body('choreOutgrown'), /\bgit(Run)?\(|hostNet\(|spawnSync|execFileSync/, 'choreOutgrown runs no git');
  assert.doesNotMatch(body('collectMetrics'), /--numstat|readChoreFacts\(/, 'collectMetrics reads no diff');
  // every caller, so no page view or route can read the diff: readChoreFacts only from observe-metrics,
  // choreChanges only from readChoreFacts, and the numstat nowhere else in the kit
  const callers = (name) => [...src.matchAll(new RegExp(`\\b${name}\\(`, 'g'))].map((m) => { const before = src.slice(0, m.index); const fn = [...before.matchAll(/\n(?:async )?function ([A-Za-z0-9_]+)\(/g)].at(-1)?.[1]; return src.slice(m.index - 9, m.index) === 'function ' ? `def` : fn; });
  assert.deepEqual([...new Set(callers('readChoreFacts'))].sort(), ['cmdObserveMetrics', 'def'], 'readChoreFacts is called from observe-metrics alone');
  assert.deepEqual([...new Set(callers('choreChanges'))].sort(), ['def', 'readChoreFacts'], 'choreChanges is called from readChoreFacts alone');
  assert.equal(src.split("'--numstat'").length - 1, 1, 'one numstat read in the kit');
});

test('supervisor.md states the line in the answer\'s words, and chore start\'s help names it', () => {
  const doc = kitSrc('process/supervisor.md');
  const topo = doc.slice(doc.indexOf('## 2. Topology'), doc.indexOf('\n## 3.'));
  for (const words of ['kit bookkeeping', 'the log', 'a kit sync', 'a setting you already approved', 'a sensor', 'a mock revision for a thread', 'code, design or content', 'anything bigger than an hour or two', 'anything a goal depends on', 'A chore that grows past that line becomes a ticket', 'q-20261117-161851911-supervisor', 'chore-outgrown', 'chore_max_lines', 'judgement', 'ci-fix-*', 'devteam-workflow*', 'gitleaks-*']) {
    assert.ok(topo.includes(words), `supervisor.md §2 says "${words}"`);
  }
  const r = run(['help']);
  assert.equal(r.status, 0, r.err);
  const line = r.out.split('\n').find((l) => l.includes('chore start <slug>'));
  assert.ok(line, 'help has the chore start line');
  assert.match(line, /becomes a ticket/, 'chore start\'s help names the line');
});

// the setting's tests change main's settings.md, so they run last
test('chore_max_lines is a setting', () => {
  setting('chore_max_lines', 600);
  const all = outgrown();
  assert.deepEqual(on('big', all), [], '500 lines is under a chore_max_lines of 600');
  assert.equal(on('bigger', all).length, 1, `700 lines is over 600: ${JSON.stringify(all)}`);
  const r = run(['settings', '--get', 'chore_max_lines']);
  assert.equal(r.status, 0, r.err);
  assert.equal(r.out.trim(), '600');
});

test('a chore_max_lines off its shape reads as 400; a cache without changes raises nothing', () => {
  setting('chore_max_lines', 'lots');
  assert.equal(on('big', outgrown()).length, 1, '"lots" reads as 400, so 500 lines raises');
  setting('chore_max_lines', -5);
  assert.deepEqual(on('notes', outgrown()), [], 'a negative value reads as 400, so 10 lines under project/ does not raise');
  // a cache an older kit wrote: no changes on its entries
  const f = path.join(F.old, 'docs/devteam/run/cache/chores.json');
  const facts = JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8'));
  for (const x of facts.open) delete x.changes;
  fs.writeFileSync(f, JSON.stringify(facts));
  assert.deepEqual(outgrown(), [], 'no changes, no finding');
});
