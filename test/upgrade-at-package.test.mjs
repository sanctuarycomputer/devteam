// When a merge finding began, in the package (kit-1745): the kit's code is in cli.mjs and lib/ there, and
// devteam.mjs is only the launcher, so upgradeAt reads the history of all of scripts/. The tree is the split
// tool's at this checkout's HEAD, or this checkout when it is already split (the parity run's tree). Each
// project below is made from it, with the kit landed two hours ago; DEVTEAM_* unset, a HOME of its own.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = 'docs/devteam/scripts';
const KINDS = ['merged-out-of-order', 'merged-without-merge'];
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'upgrade-at-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX)/.test(k))), HOME };
const run = (cwd, cmd, args, o = {}) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 28, ...o });
  assert.equal(r.status, 0, `${cmd} ${args.join(' ')}: ${r.error ?? ''}${r.stderr}`);
  return r.stdout;
};
const tree = (() => {
  if (fs.existsSync(path.join(root, SCRIPTS, 'cli.mjs'))) return root;
  const out = path.join(tmp, 'tree');
  run(tmp, process.execPath, [path.join(root, 'test/split/split.mjs'), '--at', run(root, 'git', ['rev-parse', 'HEAD']).trim(), '--out', out, '--json']);
  return out;
})();
const kit = path.join(tree, 'docs/devteam');
const git = (P, hoursAgo, ...args) => {
  const d = new Date(Date.now() - hoursAgo * 3600e3).toISOString();
  return run(P, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { env: { ...env, GIT_COMMITTER_DATE: d, GIT_AUTHOR_DATE: d } }).trim();
};
// untracked: the kit's scripts stay out of the project's history, as an installed package's do
const project = (name, { untracked = false } = {}) => {
  const P = path.join(tmp, name);
  fs.mkdirSync(P);
  git(P, 4, 'init', '-q', '-b', 'main');
  git(P, 4, 'commit', '-q', '--allow-empty', '-m', 'the project');
  fs.cpSync(kit, path.join(P, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run|node_modules)([\\/]|$)/.test(p.slice(kit.length)) });
  run(P, process.execPath, [path.join(P, SCRIPTS, 'devteam.mjs'), 'init', '--name', name]);
  if (untracked) fs.appendFileSync(path.join(P, '.git/info/exclude'), `${SCRIPTS}/\n`);
  return P;
};
const land = (P) => { git(P, 2, 'add', '-A'); git(P, 2, 'commit', '-qm', 'the kit'); };
// a merge made by hand, with no merge act; its subject in the finding
const mergeByHand = (P, hoursAgo, branch) => {
  git(P, hoursAgo, 'checkout', '-qb', branch);
  git(P, hoursAgo, 'commit', '-q', '--allow-empty', '-m', branch);
  git(P, hoursAgo, 'checkout', '-q', 'main');
  git(P, hoursAgo, 'merge', '-q', '--no-ff', '-m', `by hand: ${branch}`, branch);
  return `home:${git(P, hoursAgo, 'rev-parse', 'HEAD').slice(0, 12)}`;
};
const found = (P) => JSON.parse(run(P, process.execPath, [path.join(P, SCRIPTS, 'devteam.mjs'), 'metrics', '--json'])).findings.filter((f) => KINDS.includes(f.kind));
const names = (fs_) => fs_.map((f) => `${f.kind} ${f.subject}`).sort();
const ticket = (P, id, depends_on = []) => run(P, process.execPath, [path.join(P, SCRIPTS, 'devteam.mjs'), 'ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on, touches: [`${id}/**`], done_when: ['its suite passes in CI'], notes: 'n' })], { env: { ...env, DEVTEAM_ROLE: 'supervisor' } });

test('A1: in the split tree the names are in modules, not in devteam.mjs', () => {
  // asked of grep: in the split tree a test's own read of devteam.mjs is answered with the whole CLI's source
  for (const k of KINDS) {
    const files = run(kit, 'grep', ['-rlF', '--', k, 'scripts']).trim().split('\n');
    assert.ok(!files.includes('scripts/devteam.mjs'), `${k} is not in the launcher`);
    assert.ok(files.includes('scripts/lib/metrics-collect.mjs'), `${k} is in lib/metrics-collect.mjs`);
  }
});

test('A2: with a date both findings are raised as before, and a merge from before the kit landed raises nothing', () => {
  const P = project('landed');
  ticket(P, 'ch-01-a');
  ticket(P, 'ch-02-b', ['ch-01-a']);
  mergeByHand(P, 3, 'before');
  land(P);
  const after = mergeByHand(P, 1, 'after');
  mergeByHand(P, 1, 'ticket/ch-02-b');
  assert.deepEqual(names(found(P)), ['merged-out-of-order ch-02-b', 'merged-without-merge ch-02-b', `merged-without-merge ${after}`]);
});

test('A3: a name in any one file of scripts/ gives the start date', () => {
  const P = project('any-file', { untracked: true });
  fs.mkdirSync(path.join(P, SCRIPTS, 'lib/deep'), { recursive: true });
  fs.writeFileSync(path.join(P, SCRIPTS, 'lib/deep/names.mjs'), `// ${KINDS.join(' ')}\n`);
  git(P, 2, 'add', '-f', `${SCRIPTS}/lib/deep/names.mjs`);
  land(P);
  const after = mergeByHand(P, 1, 'after');
  assert.deepEqual(names(found(P)), [`merged-without-merge ${after}`]);
});

test("B1: with no start date and a merge on main, exactly one finding says both checks can't judge", () => {
  const P = project('no-date', { untracked: true });
  land(P);
  mergeByHand(P, 1, 'after');
  const f = found(P);
  assert.deepEqual(names(f), ['merged-without-merge start-date']);
  assert.equal(f[0].severity, 'medium');
  assert.match(f[0].detail, /^can't judge merged-out-of-order or merged-without-merge: .*when they began is unknown and no merge is checked for them$/);
});

test('B3: a ticket landed as one commit, with no merge commit on main, is a merge to judge too', () => {
  const P = project('squashed', { untracked: true });
  ticket(P, 'ch-01-a');
  land(P);
  git(P, 1, 'commit', '-q', '--allow-empty', '-m', 'ch-01-a: its work');
  assert.deepEqual(names(found(P)), ['merged-without-merge start-date']);
});

test('B4: with a date for one check only, that check runs and the finding names the other alone', () => {
  const P = project('one-date', { untracked: true });
  // directly in scripts/, as A3's is deep under lib/: a search of lib/ alone finds no date here
  fs.writeFileSync(path.join(P, SCRIPTS, 'one-name.mjs'), '// merged-without-merge\n');
  git(P, 2, 'add', '-f', `${SCRIPTS}/one-name.mjs`);
  land(P);
  const after = mergeByHand(P, 1, 'after');
  const f = found(P);
  assert.deepEqual(names(f), [`merged-without-merge ${after}`, 'merged-without-merge start-date']);
  assert.match(f.find((x) => x.subject === 'start-date').detail, /^can't judge merged-out-of-order: .*when it began is unknown and no merge is checked for it$/);
});

test('B2: with no start date and no merge on main, there is nothing to judge and nothing is said', () => {
  const P = project('no-merge', { untracked: true });
  land(P);
  assert.deepEqual(names(found(P)), []);
});
