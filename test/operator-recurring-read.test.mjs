// The box's operator reads the recurring registry (kit-331): `recurring list` and `recurring show`
// are in OPERATOR_READS, and every other recurring verb (`apply`, the one write) stays refused.
// It reads a repo's owner and supervisor threads too (thread show, thread list), writing nothing,
// and every thread verb that writes stays refused.
// Run with TMUX unset: nothing here starts tmux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-op-recurring-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
// its own HOME, and no DEVTEAM_* or tmux from the shell that runs the test
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX)/.test(k)));
Object.assign(env, { HOME: path.join(tmp, 'home'), DEVTEAM_HUB_PORT: '1' });
fs.mkdirSync(env.HOME);

const JOB = { kind: 'check', title: 'CI on main', what: 'the kit CI on main is green', every: '6h', run: 'gh run list --limit 1' };
const r = path.join(tmp, 'proj');
const git = (args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: r, encoding: 'utf8', env });
const dt = (args, role) => spawnSync(process.execPath, [path.join(r, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: r, encoding: 'utf8', env: role ? { ...env, DEVTEAM_ROLE: role } : env, timeout: 60000 });

fs.mkdirSync(r);
git(['init', '-q', '-b', 'main']);
fs.cpSync(kit, path.join(r, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
const init = dt(['init', '--name', 'proj'], 'supervisor');
assert.equal(init.status, 0, init.stderr);
fs.writeFileSync(path.join(r, 'docs/devteam/project/recurring.json'), `${JSON.stringify({ 'ci-main': JOB }, null, 2)}\n`);
git(['add', '-A']);
git(['commit', '-qm', 'init, with one job']);

test('the operator reads recurring list and recurring show', () => {
  const head = git(['rev-parse', 'HEAD']);
  for (const args of [['recurring', 'list'], ['recurring', 'list', '--json'], ['recurring', 'show', 'ci-main'], ['recurring', 'show', 'ci-main', '--json']]) {
    const x = dt(args, 'operator');
    assert.equal(x.status, 0, `${args.join(' ')}: ${x.stderr}`);
    assert.doesNotMatch(x.stderr, /only reads/, args.join(' '));
    assert.match(x.stdout, /ci-main/, args.join(' '));
  }
  assert.equal(JSON.parse(dt(['recurring', 'show', 'ci-main', '--json'], 'operator').stdout).entry.title, 'CI on main');
  // reads write nothing: the worktree is clean and main hasn't moved
  assert.equal(git(['status', '--porcelain']), '');
  assert.equal(git(['rev-parse', 'HEAD']), head);
});

// operator.md's list of the kit reads the operator may run names both, flags after the verb, and each
// form it names runs for the operator (a doc that names a read the gate refuses would mislead the box)
test('operator.md tells the operator it may read the recurring jobs, in forms the gate lets through', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(kit, 'process', 'operator.md'), 'utf8');
  const reads = doc.split('\n').find((l) => l.startsWith('Kit reads you can run in a repo'));
  assert.ok(reads, 'operator.md has its "Kit reads you can run" paragraph');
  const named = [...reads.matchAll(/`(recurring [^`]*)`/g)].map((m) => m[1]);
  assert.deepEqual(named, ['recurring list [--json]', 'recurring show <name> [--json]']);
  for (const form of named) {
    for (const args of [form.replace(' [--json]', ''), form.replace('[--json]', '--json')].map((s) => s.replace('<name>', 'ci-main').split(' '))) {
      const x = dt(args, 'operator');
      assert.equal(x.status, 0, `${args.join(' ')}: ${x.stderr}`);
    }
  }
});

test('the operator is refused every other recurring verb, apply (the write) included', () => {
  for (const args of [['recurring', 'apply', 'q-1'], ['recurring'], ['recurring', 'stop', 'ci-main']]) {
    const x = dt(args, 'operator');
    assert.notEqual(x.status, 0, args.join(' '));
    assert.match(x.stderr, /recurring: the operator only reads/, args.join(' '));
  }
  // the refusal is the operator's: the supervisor's apply gets past the gate to apply's own checks
  assert.doesNotMatch(dt(['recurring', 'apply', 'q-1'], 'supervisor').stderr, /only reads/);
});

// a file tree as path -> size and mtime, .git included, so any write the reads made shows
const snapshot = (dir) => {
  const m = new Map();
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); const st = fs.lstatSync(p); m.set(p, e.isDirectory() ? 'dir' : `${st.size}:${st.mtimeMs}`); if (e.isDirectory()) walk(p); } };
  walk(dir);
  return m;
};
const changed = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));

test('the operator reads thread show and thread list, and they write nothing', () => {
  // the owner's thread (no DEVTEAM_ROLE), and the supervisor's reply, so there is a turn of each
  const made = dt(['thread', 'new', 'Is the CI job still needed?', '--title', 'CI job'], null);
  assert.equal(made.status, 0, made.stderr);
  const tid = /\b(t-\d{8}-\d{9}-[0-9a-z]+)\b/.exec(made.stdout + made.stderr)?.[1];
  assert.ok(tid, `thread new names its thread: ${made.stdout}${made.stderr}`);
  const replied = dt(['thread', 'reply', tid, 'Yes, it guards main.'], 'supervisor');
  assert.equal(replied.status, 0, replied.stderr);
  const said = dt(['thread', 'say', tid, 'Thanks, one more question then.'], null);
  assert.equal(said.status, 0, said.stderr);
  // an artifact note on a draft (a worktree's copy): thread show fingerprints the draft's files, whose
  // blob ids the kit keeps in run/cache (artifact-oids.json) for every role but the operator
  git(['worktree', 'add', '-q', '-b', 'draft1', path.join(r, '.worktrees', 'draft1'), 'main']);
  fs.mkdirSync(path.join(r, '.worktrees/draft1/docs/devteam/project/artifacts/demo'), { recursive: true });
  fs.writeFileSync(path.join(r, '.worktrees/draft1/docs/devteam/project/artifacts/demo/index.html'), '<!doctype html><title>demo</title><h1>Demo</h1>\n');
  // and a planner's plan thread with a turn of the planner's: its show stamps the supervisor's first sight
  // (planner-questions-seen.json) for the supervisor alone (trustedReader)
  const logDir = path.join(r, 'docs/devteam/run/log');
  const month = new Date().toISOString().slice(0, 7);
  const idAt = (pre, by, ago) => { const d = new Date(Date.now() - ago); return [`${pre}-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`, d.toISOString()]; };
  // dated an hour back, before any line the kit wrote here, so none shares its id
  const hand = (by, o, ago) => { const [id, at] = idAt({ thread: 't', turn: 'u' }[o.type], by, ago + 3600000); const f = path.join(logDir, `${by}-${month}.jsonl`); assert.ok(!fs.existsSync(f) || !cliRead(fs.readFileSync, fs, f, 'utf8').includes(`"id":"${id}"`), `${id}, written by hand, shares its id with another line`); fs.appendFileSync(f, `${JSON.stringify({ v: 1, op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at, by })}\n`); return id; };
  const art = hand('owner', { type: 'thread', title: 'The heading', subject: { kind: 'artifact', slug: 'demo', at: 'draft1', path: 'index.html', point: { x: 10, y: 10 }, fp: 'f'.repeat(16) } }, 5000);
  hand('owner', { type: 'turn', thread: art, text: 'Make the heading smaller' }, 4900);
  const plan = hand('owner', { type: 'thread', title: 'the plan', subject: { kind: 'item', ref: 'planner:pricing' } }, 4000);
  hand('owner', { type: 'turn', thread: plan, text: 'Keep it to two tiers' }, 3900);
  hand('plan-pricing', { type: 'turn', thread: plan, text: 'Two tiers it is' }, 3000);
  const listed = dt(['thread', 'list'], 'operator').stdout;
  for (const id of [art, plan]) assert.ok(listed.includes(id), `thread list names ${id}: ${listed}`);
  const before = snapshot(tmp);
  const reads = [['thread', 'show', tid], ['thread', 'show', tid, '--json'], ['thread', 'show', art], ['thread', 'show', art, '--json'], ['thread', 'show', plan], ['thread', 'show', plan, '--json'], ['thread', 'list'], ['thread', 'list', '--json'], ['thread', 'list', '--waiting'], ['thread', 'list', '--waiting', '--json'], ['thread', 'list', '--open'], ['thread', 'list', '--all', '--json'], ['thread', 'list', '--with', 'supervisor'], ['thread', 'list', '--waiting', '--responder']];
  for (const args of reads) {
    const x = dt(args, 'operator');
    assert.equal(x.status, 0, `${args.join(' ')}: ${x.stderr}`);
    assert.doesNotMatch(x.stderr, /only reads/, args.join(' '));
  }
  assert.match(dt(['thread', 'show', tid], 'operator').stdout, /guards main/);
  assert.match(dt(['thread', 'list', '--waiting'], 'operator').stdout, new RegExp(tid));
  assert.equal(JSON.parse(dt(['thread', 'show', tid, '--json'], 'operator').stdout).id, tid);
  assert.match(dt(['thread', 'show', art], 'operator').stdout, /Make the heading smaller/);
  assert.match(dt(['thread', 'show', plan], 'operator').stdout, /Two tiers it is/);
  // nothing written anywhere: no seen or picked-up mark, no log line, no cache, no undelivered entry
  assert.deepEqual(changed(before, snapshot(tmp)), []);
  // --shot keeps a picture under run/spots, so the operator is refused it
  const shot = dt(['thread', 'show', tid, '--shot', '1'], 'operator');
  assert.notEqual(shot.status, 0);
  assert.match(shot.stderr, /--shot: the operator only reads/);
  assert.deepEqual(changed(before, snapshot(tmp)), []);
});

test('the operator is refused every thread verb that writes', () => {
  const before = snapshot(tmp);
  for (const args of [['thread'], ['thread', 'new', 'hello'], ['thread', 'say', 't-20261212-000000000-abcdef', 'hi'], ['thread', 'reply', 't-20261212-000000000-abcdef', 'hi'], ['thread', 'ask', 't-20261212-000000000-abcdef', 'q?'], ['thread', 'resolve', 't-20261212-000000000-abcdef'], ['thread', 'reopen', 't-20261212-000000000-abcdef'], ['thread', 'ready', 't-20261212-000000000-abcdef', 'done'], ['thread', 'unready', 't-20261212-000000000-abcdef'], ['thread', 'working', 't-20261212-000000000-abcdef']]) {
    const x = dt(args, 'operator');
    assert.notEqual(x.status, 0, args.join(' '));
    assert.match(x.stderr, /thread: the operator only reads/, args.join(' '));
  }
  assert.deepEqual(changed(before, snapshot(tmp)), []);
  // operator-thread, the operator's own threads with the owner, is untouched by this: still past the gate
  assert.doesNotMatch(dt(['operator-thread', 'list'], 'operator').stderr, /only reads/);
});
