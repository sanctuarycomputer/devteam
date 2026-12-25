// The rehearsal script's own parts (kit-897, C11, C13-C15): its refusals and exit codes, its isolation (an env
// probe case: HOME inside --work, a hub port that isn't 4320, no DEVTEAM_* from the caller), its log line shape
// (the script's blob and the isolation line among the first three), a failing case reading as FAIL with exit 1
// (DEVTEAM_TEST_REHEARSAL_BREAK, honoured only under DEVTEAM_TEST), and --list. The whole rehearsal (minutes: a
// tree, a pack, two instances) runs on a GitHub runner, never here. Each run has a work folder and a HOME of this
// file's own; nothing reads the real ~/.devteam.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'test', 'split', 'rehearsal.mjs');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rehearsal-test-')));
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
const sha = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
let n = 0;
const work = () => path.join(tmp, `work-${++n}`);
// another git repo, for --work inside a repo that isn't the script's
const other = path.join(tmp, 'other-repo');
fs.mkdirSync(other);
spawnSync('git', ['init', '-q', other]);
// the caller's session leaks on purpose: DEVTEAM_* (one a worker's), GIT_DIR, npm config, NODE_OPTIONS, TMUX, and
// what the env allowlist drops or replaces: XDG_*, the Claude and Codex config folders, tokens, the ssh agent, and
// any other variable
const LEAKY = { DEVTEAM_RUN: path.join(tmp, 'live-run'), DEVTEAM_HUB_PORT: '4320', DEVTEAM_LEAK: '1', GIT_DIR: path.join(tmp, 'no-repo'), npm_config_registry: 'http://127.0.0.1:9/', TMUX: '/tmp/tmux-0/default,1,0', TMUX_PANE: '%1', XDG_CONFIG_HOME: path.join(tmp, 'xdg-config'), XDG_DATA_HOME: path.join(tmp, 'xdg-data'), XDG_RUNTIME_DIR: path.join(tmp, 'xdg-run'), CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), CODEX_HOME: path.join(tmp, 'codex'), GH_TOKEN: 'k897-gh', GITHUB_TOKEN: 'k897-github', SSH_AUTH_SOCK: path.join(tmp, 'agent.sock'), K897_CALLER_SECRET: 'x' };
const rehearse = (args, extra = {}) => {
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|GIT_|TMUX)/.test(k) && k !== 'NODE_OPTIONS')), HOME, ...extra };
  const r = spawnSync(process.execPath, [script, ...args], { cwd: tmp, env, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

test('C13 refusals exit 2 and run nothing: no --at, --at not a commit, an unknown case, --work inside the repo or under ~/.devteam, an unknown flag', () => {
  const cases = [
    [['--cases', 'E0'], /--at <sha> is required/],
    [['--at', 'no-such-commit-k897', '--cases', 'E0'], /--at no-such-commit-k897 is not a commit/],
    [['--at', sha, '--cases', 'E0,K99'], /--cases names no case K99/],
    [['--at', sha, '--cases', 'E0', '--work', path.join(root, 'test', 'k897-work')], /is inside the repo/],
    [['--at', sha, '--cases', 'E0', '--work', path.join(HOME, '.devteam', 'rehearsal')], /is under the real ~\/\.devteam/],
    [['--at', sha, '--bogus', 'x'], /unknown argument "--bogus"/],
    [['--at', sha, '--work'], /--work needs a value/],
    [['--at', sha, '--tree-branch', 'k897-x', '--cases', 'E0'], /--tree-branch runs the tree stage only/],
    [['--list', '--at', sha], /--list takes no other argument/],
    // inside another git repo, below a folder that doesn't exist yet
    [['--at', sha, '--cases', 'E0', '--work', path.join(other, 'a', 'b')], /is inside a git repo/],
  ];
  for (const [args, said] of cases) {
    const r = rehearse(args);
    assert.equal(r.status, 2, `${args.join(' ')}: exit 2 (${r.out})`);
    assert.match(r.stderr, said, `${args.join(' ')} says why`);
    assert.doesNotMatch(r.out, /^case /m, `${args.join(' ')} ran no case`);
  }
  assert.equal(fs.existsSync(path.join(root, 'test', 'k897-work')), false, 'nothing made inside the repo');
  assert.equal(fs.existsSync(path.join(HOME, '.devteam')), false, 'nothing made under ~/.devteam');
  assert.equal(fs.existsSync(path.join(other, 'a')), false, 'nothing made inside the other repo');
  // --tree-branch commits a tree it split itself: the test-only reuse switch is refused with it
  const t = rehearse(['--at', sha, '--tree-branch', 'k897-x'], { DEVTEAM_TEST: '1', DEVTEAM_TEST_REHEARSAL_TREE: path.join(tmp, 'a-tree') });
  assert.equal(t.status, 2, t.out);
  assert.match(t.stderr, /--tree-branch splits the tree itself/);
  // --work not empty
  const w = work();
  fs.mkdirSync(w);
  fs.writeFileSync(path.join(w, 'x'), 'x');
  const r = rehearse(['--at', sha, '--cases', 'E0', '--work', w]);
  assert.equal(r.status, 2, r.out);
  assert.match(r.stderr, /is not a new or empty folder/);
});

test('C14 a child the script starts sees HOME inside --work, a hub port that is not 4320, and nothing of the caller\'s DEVTEAM_*, GIT_*, npm_config_*, NODE_OPTIONS or TMUX; its env is an allowlist, XDG_* and the agents\' config inside --work', () => {
  const w = work();
  const r = rehearse(['--at', sha, '--cases', 'E0', '--work', w], { ...LEAKY, NODE_OPTIONS: '--no-warnings' });
  assert.equal(r.status, 0, r.out);
  const e = JSON.parse(/^env-probe: (.*)$/m.exec(r.stdout)?.[1] ?? 'null');
  assert.ok(e, `the probe printed its env (${r.out})`);
  assert.ok(e.home.startsWith(w + path.sep), `HOME ${e.home} is inside --work`);
  assert.notEqual(e.hub, '4320', 'the hub port is not 4320');
  assert.ok(Number(e.hub) >= 20000 && Number(e.hub) < 32000, `the hub port ${e.hub} is in 20000-32000`);
  assert.deepEqual(e.devteam, ['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'], 'only the script\'s own DEVTEAM_* reach the child');
  assert.deepEqual([e.git, e.npm, e.node_options, e.tmux], [['GIT_CONFIG_NOSYSTEM'], [], null, []], 'no GIT_* but the run\'s own GIT_CONFIG_NOSYSTEM, no npm_config_*, NODE_OPTIONS or TMUX');
  // the allowlist: nothing else of the caller's, XDG_* and the agents' config inside --work, no system git config
  for (const k of ['XDG_RUNTIME_DIR', 'GH_TOKEN', 'GITHUB_TOKEN', 'SSH_AUTH_SOCK', 'K897_CALLER_SECRET']) assert.ok(Array.isArray(e.keys) && !e.keys.includes(k), `${k} does not reach the child`);
  for (const k of ['XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'XDG_STATE_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME']) assert.ok(e.dirs?.[k]?.startsWith(w + path.sep), `${k} ${e.dirs?.[k]} is inside --work`);
  assert.equal(e.git_nosystem, '1', 'GIT_CONFIG_NOSYSTEM=1');
  assert.match(r.stdout, /^case E0 env-probe: ok$/m);
  assert.match(r.stdout, /^rehearsal: isolation HOME \S+ hub port \d+ DEVTEAM_\* none$/m, 'the isolation line holds with the caller leaking');
});

test('C13 the log: one line per case, `case <id> <name>: ok`, and the last `rehearsal: <n> cases, <f> failed at <sha12>`; exit 0; the log file under --work holds the same', () => {
  const w = work();
  const r = rehearse(['--at', sha, '--cases', 'E0', '--work', w]);
  assert.equal(r.status, 0, r.out);
  const lines = r.stdout.trim().split('\n');
  // the second line names the script by its git blob, the third the isolation read back from a child
  const blob = spawnSync('git', ['hash-object', script], { encoding: 'utf8' }).stdout.trim();
  assert.equal(lines[1], `rehearsal: script ${fs.realpathSync(script)} blob ${blob}`);
  const iso = /^rehearsal: isolation HOME (\S+) hub port (\d+) DEVTEAM_\* none$/.exec(lines[2]);
  assert.ok(iso, `the third line is the isolation line (${lines[2]})`);
  assert.equal(iso[1], path.join(w, 'home'), 'its HOME is the one inside --work');
  assert.ok(iso[2] !== '4320' && Number(iso[2]) >= 20000 && Number(iso[2]) < 32000, `its hub port ${iso[2]} is in 20000-32000`);
  assert.deepEqual(lines.filter((l) => l.startsWith('case ')), ['case E0 env-probe: ok']);
  assert.equal(lines.at(-1), `rehearsal: 1 cases, 0 failed at ${sha.slice(0, 12)}`);
  assert.equal(fs.readFileSync(path.join(w, 'rehearsal.log'), 'utf8'), r.stdout);
  // --json: the log on stderr, one JSON object on stdout
  const j = rehearse(['--at', sha, '--cases', 'E0', '--work', work(), '--json']);
  assert.equal(j.status, 0, j.out);
  const o = JSON.parse(j.stdout);
  assert.deepEqual([o.sha, o.ok, o.ran, o.expected, o.failed, o.cases.map((c) => [c.id, c.name, c.ok])], [sha, true, 1, 1, 0, [['E0', 'env-probe', true]]]);
  assert.match(j.stderr, /^case E0 env-probe: ok$/m);
});

test('C15 a case that fails is logged FAIL and makes the script exit 1; the switch is honoured only under DEVTEAM_TEST', () => {
  const r = rehearse(['--at', sha, '--cases', 'E0', '--work', work()], { DEVTEAM_TEST: '1', DEVTEAM_TEST_REHEARSAL_BREAK: 'E0' });
  assert.equal(r.status, 1, r.out);
  assert.match(r.stdout, /^case E0 env-probe: FAIL broken on purpose \(DEVTEAM_TEST_REHEARSAL_BREAK=E0\)$/m);
  assert.equal(r.stdout.trim().split('\n').at(-1), `rehearsal: 1 cases, 1 failed at ${sha.slice(0, 12)}`);
  const off = rehearse(['--at', sha, '--cases', 'E0', '--work', work()], { DEVTEAM_TEST_REHEARSAL_BREAK: 'E0' });
  assert.equal(off.status, 0, `without DEVTEAM_TEST the switch does nothing: ${off.out}`);
  // --json says the same as the exit code
  const j = rehearse(['--at', sha, '--cases', 'E0', '--work', work(), '--json'], { DEVTEAM_TEST: '1', DEVTEAM_TEST_REHEARSAL_BREAK: 'E0' });
  assert.equal(j.status, 1, j.out);
  const o = JSON.parse(j.stdout);
  assert.deepEqual([o.ok, o.failed], [false, 1]);
});

test('C15 cleanup ends what the run left running, a detached process group included (a kit watcher\'s package install); the switch is honoured only under DEVTEAM_TEST', () => {
  const w = work();
  const r = rehearse(['--at', sha, '--cases', 'E0', '--work', w], { DEVTEAM_TEST: '1', DEVTEAM_TEST_REHEARSAL_LEFTOVER: '1' });
  assert.equal(r.status, 0, r.out);
  const pid = Number(/^env-probe: left running (\d+)$/m.exec(r.stdout)?.[1]);
  assert.ok(pid > 0, `E0 left a detached process running (${r.out})`);
  let alive = true;
  for (let i = 0; i < 50 && alive; i++) { try { process.kill(pid, 0); spawnSync('sleep', ['0.1']); } catch { alive = false; } }
  if (alive) { try { process.kill(-pid, 'SIGKILL'); } catch {} }
  assert.equal(alive, false, `the detached process ${pid} was ended at cleanup`);
  const off = rehearse(['--at', sha, '--cases', 'E0', '--work', work()], { DEVTEAM_TEST_REHEARSAL_LEFTOVER: '1' });
  assert.doesNotMatch(off.out, /left running/, 'without DEVTEAM_TEST the switch does nothing');
});

// C11: the cases every full run must log, in order, and kit-sync@2's nine "rehearsal tries" each tried by a case
const WANT = [['K1', 'layout1-syncs'], ['K2', 'unreachable'], ['K3', 'approved-pin-checked'], ['K4', 'r-install-fails'], ['K5', 'r-sync'], ['K6', 'pre-branched-worktree'], ['K7', 'pulled-without-merge'], ['K8', 'dashboard-across'], ['K9', 'stale-lib-module'], ['K10', 'revert'], ['K11', 'no-pin'], ['K12', 'no-pin-next-sync'], ['K13', 'bump-after-r'], ['K14', 'branch-in-flight'], ['K15', 'github-only']];
const TRIES_WANT = [
  'several syncs pinning layout-1 versions unused, one with the registry unreachable',
  'an --approved sync, whose pin is still checked',
  "R's sync from its worktree before the merge, from main after it, and with an install that fails before the merge",
  'main pulled to R without merge',
  "a dashboard running the single file across R's merge",
  'an instance without the pin syncing R, then its next sync',
  "the revert of R's sync",
  'a later version-bump sync after R',
  "the hub pointer's first switch",
];
test('C11 --list names exactly K1 to K15 by id and name, in order, and maps each of kit-sync@2\'s nine rehearsal tries to cases it has; it runs nothing', () => {
  const r = rehearse(['--list']);
  assert.equal(r.status, 0, r.out);
  const l = JSON.parse(r.stdout);
  assert.deepEqual(l.cases.map((c) => [c.id, c.name]), WANT, 'the cases, in order');
  assert.equal(l.tries.length, TRIES_WANT.length, 'nine tries items');
  const ids = new Set(l.cases.map((c) => c.id));
  l.tries.forEach((t, i) => {
    assert.ok(t.item.startsWith(TRIES_WANT[i]), `tries item ${i + 1} is "${TRIES_WANT[i]}…" (${t.item})`);
    assert.ok(Array.isArray(t.cases) && t.cases.length >= 1, `tries item ${i + 1} is tried by a case`);
    for (const c of t.cases) assert.ok(ids.has(c), `tries item ${i + 1} names ${c}, a case the script has`);
  });
  assert.doesNotMatch(r.out, /^(case |rehearsal: )/m, 'nothing ran');
});
