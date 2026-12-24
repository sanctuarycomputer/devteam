// responder draft's check of each worktree takes no index lock (kit-1832). artifactChangedIn asks
// every session's worktree whether it changed a slug's folder since it left main; its git diff
// refreshed a stale index and wrote it back under index.lock (git 2.39, optional locks off or not),
// so a session's own add or commit there could fail on "index.lock: File exists". The function is
// loaded by itself from devteam.mjs with its real git runner, and run on scratch worktrees: it must
// take no index.lock (watched on the worktree's git dir), leave the index as it was, answer as before
// in every case, and leave a lock another process holds as it was.
// Run: env -u TMUX node --test test/responder-draft-no-lock.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { kit } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ARTS = 'docs/devteam/project/artifacts';
const FOLDER = `${ARTS}/demo`;

// artifactChangedIn and what it calls, taken from the source as they are
function declarations() {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const line = (start) => { const i = src.indexOf(`\n${start}`); assert.ok(i >= 0, `${start} in devteam.mjs`); return src.slice(i + 1, src.indexOf('\n', i + 1)); };
  const i = src.indexOf('\nfunction artifactChangedIn(');
  const j = src.indexOf('\n}\n', i);
  assert.ok(i >= 0 && j > i, 'artifactChangedIn in devteam.mjs');
  return `${line('const realPath =')}\n${line('const RESPONDER_GIT =')}\n${line('const responderGit =')}\n${src.slice(i + 1, j + 2)}`;
}
function load(tmpdir) {
  // runDir is the test's own folder, so what the function leaves behind there can be seen
  const ctx = vm.createContext({ fs, path, spawnSync, process, runDir: tmpdir, ARTIFACTS_REL: ARTS });
  vm.runInContext(`${declarations()}\nthis.artifactChangedIn = artifactChangedIn;`, ctx);
  return ctx.artifactChangedIn;
}

const g = (args, cwd) => { const r = spawnSync('git', args, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
const ID = ['-c', 'user.email=t@t', '-c', 'user.name=t'];

// a home checkout whose main holds the demo artifact, and a worktree per case cut from origin/main
function fixture() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'draft-no-lock-')));
  const tmp = path.join(base, 'tmp');
  fs.mkdirSync(tmp);
  const org = path.join(base, 'org.git');
  g(['init', '-q', '--bare', '-b', 'main', org], base);
  const seed = path.join(base, 'seed');
  g(['clone', '-q', org, seed], base);
  fs.mkdirSync(path.join(seed, FOLDER), { recursive: true });
  fs.writeFileSync(path.join(seed, FOLDER, 'index.html'), '<p>demo</p>\n');
  fs.writeFileSync(path.join(seed, FOLDER, 'site.css'), 'p {}\n');
  fs.writeFileSync(path.join(seed, 'README.md'), 'readme\n');
  g(['add', '-A'], seed);
  g([...ID, 'commit', '-qm', 'seed'], seed);
  g(['push', '-q', 'origin', 'HEAD:main'], seed);
  const home = path.join(base, 'home');
  g(['clone', '-q', org, home], base);
  let n = 0;
  const worktree = () => {
    const w = path.join(home, '.worktrees', `web-0${++n}-x`);
    g(['worktree', 'add', '-q', '-b', `ticket/web-0${n}-x`, w, 'origin/main'], home);
    return w;
  };
  return { base, tmp, org, home, worktree, done: () => fs.rmSync(base, { recursive: true, force: true }) };
}
// a file whose stat no longer matches the index, content unchanged: git diff refreshes for it
const staleStat = (f) => { const t = new Date(Date.now() + 60000); fs.utimesSync(f, t, t); };
const gitDir = (w) => path.resolve(w, g(['rev-parse', '--git-dir'], w));

// runs it with the worktree's git dir watched: its answer, every index.lock event there, and the
// index's mtime and inode before and after
async function watched(changedIn, w) {
  const gd = gitDir(w);
  const idx = path.join(gd, 'index');
  const before = fs.statSync(idx);
  const seen = [];
  const watcher = fs.watch(gd, (ev, f) => seen.push(String(f)));
  try {
    await new Promise((r) => setTimeout(r, 50));
    const answer = changedIn(w, 'demo', 'main');
    // a mark after the call: every event of the call arrives before its own
    fs.writeFileSync(path.join(gd, 'test-mark'), 'x');
    for (let i = 0; i < 500 && !seen.includes('test-mark'); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(seen.includes('test-mark'), 'the watch saw the mark');
    fs.rmSync(path.join(gd, 'test-mark'));
    const after = fs.statSync(idx);
    return { answer, locks: seen.filter((f) => f.startsWith('index.lock')).length, rewritten: before.ino !== after.ino || before.mtimeMs !== after.mtimeMs };
  } finally { watcher.close(); }
}

const F = fixture();
after(() => F.done());
const changedIn = load(F.tmp);

// stale: the index no longer matches the files' stat, though their content does, so git diff wants
// to refresh it and write it back
const STALE = [
  ['a file in the folder touched, content as committed', (w) => staleStat(path.join(w, FOLDER, 'index.html'))],
  ['a change staged then undone in the worktree', (w) => { const f = path.join(w, FOLDER, 'index.html'); const t = cliRead(fs.readFileSync, fs, f); fs.appendFileSync(f, 'x\n'); g(['add', '-A'], w); fs.writeFileSync(f, t); }],
];
for (const [name, make] of STALE) {
  test(`stale index, ${name}: answers false`, async () => {
    const w = F.worktree(); make(w);
    assert.equal((await watched(changedIn, w)).answer, false, `${name}: no change in the folder`);
  });
  test(`stale index, ${name}: no index.lock while it reads`, async () => {
    const w = F.worktree(); make(w);
    assert.equal((await watched(changedIn, w)).locks, 0, `${name}: index.lock created in the worktree's git dir while it read`);
  });
  test(`stale index, ${name}: the index left as it was`, async () => {
    const w = F.worktree(); make(w);
    // watched() reads the mtime and inode; the lock events are another test's
    assert.equal((await watched(changedIn, w)).rewritten, false, `${name}: the worktree's index was rewritten`);
  });
}

// a worktree on split index, with a stale stat in the folder. Its own fixture sets
// splitIndex.maxPercentChange to 0, so every index git writes there writes a new shared index too:
// the copy's write must stay a single file, so no new sharedindex.* (or its temp file) appears in
// the worktree's git dir
const FS = fixture();
after(() => FS.done());
g(['config', 'splitIndex.maxPercentChange', '0'], FS.home);
const splitIn = load(FS.tmp);
const splitStale = () => { const w = FS.worktree(); g(['update-index', '--split-index'], w); staleStat(path.join(w, FOLDER, 'index.html')); return w; };
test('split index, stale stat: answers false', async () => {
  assert.equal((await watched(splitIn, splitStale())).answer, false, 'split index: no change in the folder');
});
test('split index, stale stat: no index.lock while it reads', async () => {
  assert.equal((await watched(splitIn, splitStale())).locks, 0, "split index: index.lock created in the worktree's git dir while it read");
});
test('split index, stale stat: no new file in the git dir', () => {
  const w = splitStale();
  const gd = gitDir(w);
  const before = fs.readdirSync(gd).sort();
  splitIn(w, 'demo', 'main');
  assert.deepEqual(fs.readdirSync(gd).sort(), before, "split index: the files in the worktree's git dir after it read");
});

// a racy entry: a same-size edit whose mtime is the index file's own, so git can't trust the stat
// and reads the file. ctime is left out (core.trustctime false, as a filesystem without a usable
// ctime has it), so the stat alone would say unchanged: only the index's own mtime makes git look
test("a racy entry (a same-size edit in the index's own timestamp): answers true, as git does on the worktree's index", () => {
  const R = fixture();
  try {
    g(['config', 'core.trustctime', 'false'], R.home);
    const racyIn = load(R.tmp);
    const w = R.worktree();
    const f = path.join(w, FOLDER, 'index.html');
    const X = new Date(Math.floor(Date.now() / 1000) * 1000 - 100000);
    fs.utimesSync(f, X, X);
    g(['update-index', '-q', '--refresh'], w);
    fs.writeFileSync(f, '<p>DEMO</p>\n');
    fs.utimesSync(f, X, X);
    fs.utimesSync(path.join(gitDir(w), 'index'), X, X);
    assert.equal(racyIn(w, 'demo', 'main'), true, 'a racy same-size edit');
  } finally { R.done(); }
});

// another process holds index.lock: a lock it made and keeps open, as a session's git add would
const HELD = [
  ['a tracked change', (w) => fs.appendFileSync(path.join(w, FOLDER, 'index.html'), '<!-- edit -->\n'), true],
  ['an untracked file', (w) => fs.writeFileSync(path.join(w, FOLDER, 'new.js'), 'n\n'), true],
  ['no change (a stale stat only)', (w) => staleStat(path.join(w, FOLDER, 'index.html')), false],
];
const held = (make) => {
  const w = F.worktree(); make(w);
  const lock = path.join(gitDir(w), 'index.lock');
  fs.writeFileSync(lock, 'held by another\n');
  const fd = fs.openSync(lock, 'r');
  const st = fs.statSync(lock);
  try {
    const answer = changedIn(w, 'demo', 'main');
    let now = null;
    try { now = fs.statSync(lock); } catch {}
    return { answer, before: [st.ino, st.mtimeMs, 'held by another\n'], after: now && [now.ino, now.mtimeMs, cliRead(fs.readFileSync, fs, lock, 'utf8')] };
  } finally { fs.closeSync(fd); }
};
for (const [name, make, want] of HELD) {
  test(`index.lock held, ${name}: answers ${want}`, () => {
    assert.equal(held(make).answer, want, `${name}: the answer with the lock held`);
  });
  test(`index.lock held, ${name}: the lock left as it was`, () => {
    const r = held(make);
    assert.deepEqual(r.after, r.before, `${name}: the held lock (inode, mtime, bytes) after it read`);
  });
}

// every answer it gives today, lock or no lock
const ANSWERS = [
  ['nothing changed', () => {}, false],
  ['a tracked edit', (w) => fs.appendFileSync(path.join(w, FOLDER, 'index.html'), 'x\n'), true],
  ['a staged edit', (w) => { fs.appendFileSync(path.join(w, FOLDER, 'index.html'), 'x\n'); g(['add', '-A'], w); }, true],
  ['a committed edit', (w) => { fs.appendFileSync(path.join(w, FOLDER, 'index.html'), 'x\n'); g([...ID, 'commit', '-qam', 'e'], w); }, true],
  ['a deleted file', (w) => fs.rmSync(path.join(w, FOLDER, 'site.css')), true],
  ['a mode change', (w) => fs.chmodSync(path.join(w, FOLDER, 'site.css'), 0o755), true],
  ['an untracked file', (w) => fs.writeFileSync(path.join(w, FOLDER, 'new.js'), 'n\n'), true],
  ['an ignored file only', (w) => { const ex = path.resolve(w, g(['rev-parse', '--git-path', 'info/exclude'], w)); fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.writeFileSync(ex, '*.tmp\n'); fs.writeFileSync(path.join(w, FOLDER, 'ignored.tmp'), 'i\n'); }, false],
  ['a change outside the folder only', (w) => fs.appendFileSync(path.join(w, 'README.md'), 'x\n'), false],
  ['no index file at all', (w) => fs.rmSync(path.join(gitDir(w), 'index')), true],
  ["no merge-base with origin's main", (w) => { g(['checkout', '-q', '--orphan', 'loose'], w); g([...ID, 'commit', '-qm', 'loose'], w); }, 'unreadable'],
  ["an index git can't read", (w) => fs.chmodSync(path.join(gitDir(w), 'index'), 0o000), 'unreadable', process.platform === 'win32' || process.getuid?.() === 0 ? 'chmod 000 bars no one here' : false],
];
for (const [name, make, want, skip = false] of ANSWERS) {
  test(`answers ${want}: ${name}`, { skip }, () => {
    const w = F.worktree(); make(w);
    try { assert.equal(changedIn(w, 'demo', 'main'), want, name); } finally { try { fs.chmodSync(path.join(gitDir(w), 'index'), 0o644); } catch {} }
  });
}
test('answers false: a copy older than main\'s, unchanged since the worktree was cut', () => {
  const w = F.worktree();
  const c = path.join(F.base, 'elsewhere');
  g(['clone', '-q', F.org, c], F.base);
  fs.appendFileSync(path.join(c, FOLDER, 'index.html'), '<!-- landed later -->\n');
  g([...ID, 'commit', '-qam', 'later'], c);
  g(['push', '-q', 'origin', 'HEAD:main'], c);
  g(['fetch', '-q', 'origin'], F.home);
  assert.equal(changedIn(w, 'demo', 'main'), false, 'an older copy, unchanged');
});
// a fifo planted at the index's path: it answers unreadable at once, and never waits on the fifo.
// Run in a child with a bound, so a wait fails this test instead of hanging the file; afterwards a
// writer opened and closed on the fifo frees any reader still waiting on it (a git the bound left)
test("an index that is a fifo: answers unreadable without waiting on it", { skip: process.platform === 'win32' ? 'no fifo' : false }, () => {
  const w = F.worktree();
  const idx = path.join(gitDir(w), 'index');
  fs.rmSync(idx);
  assert.equal(spawnSync('mkfifo', [idx]).status, 0, 'mkfifo');
  const code = `const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');\nconst runDir = ${JSON.stringify(F.tmp)}, ARTIFACTS_REL = ${JSON.stringify(ARTS)};\n${declarations()}\nprocess.stdout.write(JSON.stringify(artifactChangedIn(${JSON.stringify(w)}, 'demo', 'main')));`;
  try {
    const r = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
    assert.equal(r.stdout, '"unreadable"', `the answer within 20 s (${r.error?.code ?? `exit ${r.status}`}: ${r.stderr.trim().slice(0, 300)})`);
  } finally {
    try { fs.closeSync(fs.openSync(idx, fs.constants.O_WRONLY | fs.constants.O_NONBLOCK)); } catch {}
  }
});

// last, after every other run: what it made in the run folder, it removed
test('nothing it made is left in the run folder', () => {
  const w = F.worktree(); staleStat(path.join(w, FOLDER, 'index.html'));
  changedIn(w, 'demo', 'main');
  const left = fs.existsSync(path.join(F.tmp, 'agent')) ? fs.readdirSync(path.join(F.tmp, 'agent')) : [];
  assert.deepEqual(left, [], 'left in the run folder');
});
