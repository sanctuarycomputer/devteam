// Speed without a different answer: the batched git reader, reads at a commit, the store of git
// facts that never change, and how many git processes a refresh and an answer start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitReadFns, gitFactFns, bareProject, startDashboard, freePort, until, write, fleetFixture, gitShim } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

// One cleanup, in order: what a test started is stopped before its folders go. Node runs after hooks
// in the order they were added and stops at the first that throws, so the steps live in one hook (or
// finally) and each runs whatever the one before did; the first error is thrown at the end.
const cleanup = async (...steps) => { let err = null; for (const s of steps) { try { await s(); } catch (e) { err ??= e; } } if (err) throw err; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const tmpRepo = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-speed-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const g = (args, cwd = dir) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  g(['init', '-q', '-b', 'main']);
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't']]) g(['config', k, v]);
  return { dir, g };
};

test('the batched reader: each file reads back exactly as git show gives it', (t) => {
  const { dir, g } = tmpRepo(t);
  const files = {
    'log/multi.jsonl': '{"detail":"naïve — em dash ✓ 日本"}\n{"b":2}\n',
    'log/no-newline.jsonl': '{"a":1}',
    'log/empty.jsonl': '',
    'log/two-newlines.jsonl': 'x\n\n',
    'a dir/with space.md': '# spaced\n',
  };
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.join(dir, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); }
  const bin = crypto.randomBytes(5000);
  fs.writeFileSync(path.join(dir, 'blob.bin'), bin);
  g(['add', '-A']);
  g(['commit', '-qm', 'files']);
  const sha = g(['rev-parse', 'HEAD']);
  const R = gitReadFns(dir);
  const all = [...Object.keys(files), 'blob.bin', 'log/missing.jsonl'];
  R.prefetchAt(sha, all);
  for (const f of all) assert.equal(R.showAt(sha, f), R.git(['show', `${sha}:${f}`]), `${f} reads as git show gives it`);
  const batch = R.gitBatch([`${sha}:blob.bin`, `${sha}:nope`]);
  assert.ok(Buffer.compare(batch.get(`${sha}:blob.bin`).bytes, bin) === 0, 'bytes come back whole');
  assert.equal(batch.get(`${sha}:nope`), null, 'a missing path is null');
  assert.equal(R.gitBatch([`${sha}:a\nb`]).get(`${sha}:a\nb`), null, 'a spec with a newline is never sent');
  // a ref name isn't kept: it can move
  assert.equal(R.showAt('main', 'log/multi.jsonl'), R.git(['show', 'main:log/multi.jsonl']));
  assert.equal([...R.atCommit.keys()].some((k) => k.includes('\0main\0')), false, 'a ref name never enters the memo');
});

test('the batched reader: output cut short leaves the rest missing, never a slice of the next object', (t) => {
  const { dir, g } = tmpRepo(t);
  fs.writeFileSync(path.join(dir, 'a'), 'aaaa\n');
  fs.writeFileSync(path.join(dir, 'b'), 'bbbb\n');
  g(['add', '-A']);
  g(['commit', '-qm', 'ab']);
  const sha = g(['rev-parse', 'HEAD']);
  const R = gitReadFns(dir);
  const specs = [`${sha}:a`, `${sha}:b`];
  const full = execFileSync('git', ['cat-file', '--batch'], { cwd: dir, input: `${specs.join('\n')}\n` });
  for (let cut = 0; cut < full.length; cut++) {
    const got = R.parseBatch(full.subarray(0, cut), specs);
    for (const s of specs) { const o = got.get(s); if (o) assert.equal(o.bytes.toString(), s.endsWith(':a') ? 'aaaa\n' : 'bbbb\n', `cut at ${cut}`); }
  }
  const whole = R.parseBatch(full, specs);
  assert.equal(whole.get(specs[1]).bytes.toString(), 'bbbb\n');
});

test('git facts: kept only when definite, and asked again when what they depend on moves', (t) => {
  const { dir, g } = tmpRepo(t);
  const run = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-facts-'));
  t.after(() => fs.rmSync(run, { recursive: true, force: true }));
  const commit = (f) => { fs.writeFileSync(path.join(dir, f), f); g(['add', '-A']); g(['commit', '-qm', f]); return g(['rev-parse', 'HEAD']); };
  const a = commit('a');
  const b = commit('b');
  const F = () => gitFactFns(dir, run);
  const store = () => JSON.parse(cliRead(fs.readFileSync, fs, path.join(run, 'cache', 'git-facts.json'), 'utf8')).e;

  // a commit's date, and ancestry both ways, are kept and read back without git
  let f = F();
  assert.equal(f.commitDateOf(a), Date.parse(g(['show', '-s', '--format=%cI', a])));
  assert.equal(f.ancestorOf(a, b), true);
  assert.equal(f.ancestorOf(b, a), false);
  f.exit();
  assert.equal(Object.keys(store()).length, 3, 'a date and two ancestry answers');

  // releases: none yet, then a tag, then a release candidate beside it, then the tag deleted
  f = F();
  assert.equal(f.releasedInAt(a), null);
  f.exit();
  g(['tag', 'v2.0.0', b]);
  assert.equal(F().releasedInAt(a), 'v2.0.0', 'a new tag changes the tag list, so the answer is asked again');
  g(['tag', 'v1.9.0-rc1', b]);
  assert.equal(F().releasedInAt(a), 'v2.0.0', 'a release candidate never counts');
  g(['tag', '-d', 'v2.0.0']);
  assert.equal(F().releasedInAt(a), null, 'a deleted tag is noticed');

  // an object that isn't here: no answer, nothing kept; once it arrives, the real one
  const other = tmpRepo(t);
  fs.writeFileSync(path.join(other.dir, 'x'), 'x');
  other.g(['add', '-A']);
  other.g(['commit', '-qm', 'x']);
  const x = other.g(['rev-parse', 'HEAD']);
  f = F();
  assert.equal(f.ancestorOf(x, b), null);
  assert.ok(Number.isNaN(f.commitDateOf(x)));
  f.exit();
  assert.equal(Object.keys(store()).some((k) => k.includes(x)), false, 'an error is never kept');
  g(['fetch', '-q', other.dir, 'main:refs/heads/other']);
  assert.equal(F().ancestorOf(x, 'refs/heads/other'), true);

  // a store that doesn't parse is ignored and written fresh
  fs.writeFileSync(path.join(run, 'cache', 'git-facts.json'), '{ not json');
  f = F();
  assert.equal(f.ancestorOf(a, b), true);
  f.exit();
  assert.equal(store()[Object.keys(store())[0]] !== undefined, true);

  // two processes writing at once: the file parses and holds what each added
  const p1 = F();
  const p2 = F();
  p1.commitDateOf(a);
  p2.commitDateOf(b);
  p1.exit();
  p2.exit();
  const keys = Object.keys(store());
  assert.ok(keys.some((k) => k.endsWith(a)) && keys.some((k) => k.endsWith(b)), 'the second writer reads the first one\'s additions');
});

test('git facts: a shallow clone deepened gets new ancestry answers', (t) => {
  const { dir, g } = tmpRepo(t);
  const run = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-facts-'));
  t.after(() => fs.rmSync(run, { recursive: true, force: true }));
  for (const f of ['a', 'b', 'c']) { fs.writeFileSync(path.join(dir, f), f); g(['add', '-A']); g(['commit', '-qm', f]); }
  const first = g(['rev-list', '--max-parents=0', 'HEAD']);
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-shallow-'));
  t.after(() => fs.rmSync(clone, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${dir}`, clone]);
  let f = gitFactFns(clone, run);
  assert.notEqual(f.ancestorOf(first, 'HEAD'), true, 'not provable in a shallow clone');
  f.exit();
  execFileSync('git', ['fetch', '-q', '--unshallow'], { cwd: clone });
  f = gitFactFns(clone, run);
  assert.equal(f.ancestorOf(first, 'HEAD'), true, 'deepened: asked again');
});

test('git facts: a "no" the clone\'s cut gave is asked again after a deepen that leaves it shallow', (t) => {
  const { dir, g } = tmpRepo(t);
  const run = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-facts-'));
  t.after(() => fs.rmSync(run, { recursive: true, force: true }));
  for (let i = 0; i < 10; i++) { fs.writeFileSync(path.join(dir, `f${i}`), `${i}`); g(['add', '-A']); g(['commit', '-qm', `c${i}`]); }
  g(['branch', 'old', 'HEAD~4']);
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-shallow-'));
  t.after(() => fs.rmSync(clone, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${dir}`, clone]);
  execFileSync('git', ['fetch', '-q', '--depth', '1', 'origin', 'old:refs/heads/old'], { cwd: clone });
  let f = gitFactFns(clone, run);
  assert.equal(f.ancestorOf('refs/heads/old', 'HEAD'), false, 'both commits here, the history between them cut');
  f.exit();
  execFileSync('git', ['fetch', '-q', '--deepen', '5', 'origin', 'main'], { cwd: clone });
  assert.equal(execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: clone, encoding: 'utf8' }).trim(), 'true', 'still shallow');
  f = gitFactFns(clone, run);
  assert.equal(f.ancestorOf('refs/heads/old', 'HEAD'), true, 'deepened: the cut moved, so it is asked again');
});

test('an answer from the dashboard: the reply comes before the supervisor is typed to', { timeout: 120000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-reply-'));
  const release = path.join(base, 'release');
  let dash = null;
  // the typing let go, the dashboard and its group stopped, and only then the folder removed
  t.after(() => cleanup(() => fs.writeFileSync(release, ''), () => dash?.stop(), () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })));
  const root = bareProject(base, 'reply');
  // a stand-in tmux: the supervisor's pane runs an agent, and typing into it waits for a release
  // file; each send-keys writes its pid first, so the test can tell one still waiting from one ended
  const fake = path.join(base, 'fake-tmux');
  const calls = path.join(base, 'tmux-calls.log');
  const typing = path.join(base, 'send-keys.pids');
  write(path.join(fake, 'tmux'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${calls}"\ncase "$1" in\n  send-keys) echo $$ >> "${typing}"; while [ ! -f "${release}" ]; do sleep 0.1; done ;;\n  display-message) echo "0 claude" ;;\nesac\nexit 0\n`);
  fs.chmodSync(path.join(fake, 'tmux'), 0o755);
  for (const n of ['supervisor-pane', 'supervisor-pane-role']) write(path.join(root, 'docs/devteam/run', n), '%1');
  const env = { ...process.env, PATH: `${fake}${path.delimiter}${process.env.PATH}`, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'TMUX', 'TMUX_PANE']) delete env[k];
  const dt = (args, role = {}) => execFileSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, ...role }, encoding: 'utf8' }).trim();
  const qid = dt(['ask', '--question', 'Left or right?'], { DEVTEAM_ROLE: 'supervisor' });
  const port = await freePort();
  dash = startDashboard(root, env, ['--port', String(port)]);
  await until(() => /dashboard on http/.test(dash.out()), 'the dashboard');
  const r = await fetch(`http://127.0.0.1:${port}/api/answer`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ id: qid, answer: 'Left' }), signal: AbortSignal.timeout(60000) });
  const body = await r.json();
  // every send-keys begun so far is still waiting: a reply that waited for the typing comes only
  // after tmux's own 30 s limit has killed the send-keys, whose pid is then gone
  const held = fs.existsSync(typing) ? cliRead(fs.readFileSync, fs, typing, 'utf8').split('\n').filter(Boolean).map(Number) : [];
  assert.ok(held.every(alive), `replied with send-keys ${held.filter((p) => !alive(p)).join(', ')} already ended, of ${held.join(', ')}`);
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.match(body.out, new RegExp(`answered ${qid}`));
  assert.equal(fs.existsSync(release), false, 'replied while typing into the pane was still held');
  assert.match(dt(['questions', '--id', qid]), /answered/, 'the answer is in the log');
  fs.writeFileSync(release, '');
  await until(() => fs.existsSync(calls) && cliRead(fs.readFileSync, fs, calls, 'utf8').includes(`[devteam answer ${qid} from owner]`), 'the supervisor told, after the reply');
});

// A project with n tickets, each with a log file of its own, b of them on a branch with two review
// files; then how many git processes a refresh and an answer start.
function spawnFixture(n, b, made) {
  const F = fleetFixture(`spawns-${n}`);
  made.push(F); // cleaned up by the test even if what follows throws
  const { old, ok, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  for (let i = 0; i < n; i++) {
    const id = `sp-${String(i).padStart(2, '0')}-t`;
    ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'sp', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`sp/${i}/**`], done_when: ["the chore check passes"], notes: "a chore" })], SUP);
    ok(old, ['phase', 'build', '--task', 'T1'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    if (i < b) {
      const w = path.join(old, '.worktrees', id);
      g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
      for (const f of ['spec-1.md', 'plan-1.md']) write(path.join(w, `docs/devteam/project/tickets/${id}/reviews/${f}`), `- Reviewer: r\n\nVerdict: APPROVE ${'0'.repeat(40)}\n`);
      g(['add', '-A'], w);
      g(['commit', '-qm', `${id}: reviews`], w);
    }
  }
  const q = ok(old, ['ask', '--question', 'Which way?'], SUP).trim();
  F.land();
  return { F, q };
}
const spawns = (F, args, env = {}) => {
  const spy = gitShim(F);
  F.ok(F.old, args, { ...spy.env, ...env });
  spy.reset();
  F.ok(F.old, args, { ...spy.env, ...env });
  return spy.calls().split('\n').filter(Boolean).length;
};

test('git processes: a refresh and an answer start as many with 24 tickets as with 12, plus two per ticket branch', { timeout: 600000 }, async () => {
  const made = [];
  try {
    const small = spawnFixture(12, 4, made);
    const big = spawnFixture(24, 8, made);
    const refresh = [spawns(small.F, ['dashboard-data']), spawns(big.F, ['dashboard-data'])];
    assert.ok(refresh[1] - refresh[0] <= 2 * 4, `dashboard-data: ${refresh.join(' then ')} git processes; at most two more per added ticket branch`);
    const peek = [spawns(small.F, ['peek', 'ticket', 'sp-00-t']), spawns(big.F, ['peek', 'ticket', 'sp-00-t'])];
    // peek works out every ticket's stage, so it reads each ticket branch's reviews too
    assert.ok(peek[1] - peek[0] <= 2 * 4, `peek ticket: ${peek.join(' then ')} git processes; at most two more per added ticket branch`);
    // an answer reads the whole log: one git call for every log file on main, however many there are
    const answer = (x) => { const spy = gitShim(x.F); spy.reset(); x.F.ok(x.F.old, ['answer', x.q, 'Left'], spy.env); return spy.calls().split('\n').filter(Boolean); };
    // in the package devteam.mjs is the launcher (a cli.mjs is beside it): before the kit starts it asks git for
    // its checkout and reads main's pin. Those two, by name, are counted apart; any other is the answer's
    const LAUNCHER = ['rev-parse --path-format=absolute --git-common-dir --show-toplevel', 'cat-file --batch'];
    const own = (x) => {
      const calls = answer(x);
      if (!fs.existsSync(path.join(x.F.old, 'docs', 'devteam', 'scripts', 'cli.mjs'))) return calls.length;
      assert.deepEqual(calls.slice(0, 2), LAUNCHER, "the launcher's own git processes");
      return calls.length - 2;
    };
    const a = [own(small), own(big)];
    assert.equal(a[0], a[1], `answer: ${a.join(' then ')} git processes`);
    assert.ok(a[0] <= 12, `answer: ${a[0]} git processes`);
  } finally {
    // each fixture's done() stops its tmux server, then removes its folder; one failing can't skip the other
    await cleanup(...made.map((F) => () => F.done()));
  }
});

test('git facts: at the cap, what nobody asked for longest goes first', (t) => {
  const { dir, g } = tmpRepo(t);
  const run = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-facts-'));
  t.after(() => fs.rmSync(run, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a'), 'a'); g(['add', '-A']); g(['commit', '-qm', 'a']);
  const a = g(['rev-parse', 'HEAD']);
  const file = path.join(run, 'cache', 'git-facts.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // a full store: 20,000 answers about commits nobody asks about
  const e = Object.fromEntries(Array.from({ length: 20000 }, (_, i) => [`d\0x\0${String(i).padStart(40, '0')}`, i]));
  fs.writeFileSync(file, JSON.stringify({ v: 1, e }));
  const f = gitFactFns(dir, run);
  assert.equal(f.factGet(`d\0x\0${'1'.padStart(40, '0')}`), 1, 'one old answer used again');
  f.commitDateOf(a);
  f.exit();
  const after = JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8')).e;
  assert.equal(Object.keys(after).length, 20000, 'held at the cap');
  assert.equal(Object.hasOwn(after, `d\0x\0${'0'.padStart(40, '0')}`), false, 'the least recently used dropped');
  assert.equal(after[`d\0x\0${'1'.padStart(40, '0')}`], 1, 'the one used again kept');
  assert.ok(Object.keys(after).some((k) => k.endsWith(a)), 'the new answer kept');
});
