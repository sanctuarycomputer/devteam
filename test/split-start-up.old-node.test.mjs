// The tree's start from one file (kit-1960): on every Node the entry joins the CLI's modules into one ES module, keeps
// it in this user's cache named by its content (devteam/one/<sha256>.mjs, line 1 the hash of the rest), and imports
// that; the modules (and the quick-import hook where Node has it) are the fallback on any refusal, which says why once.
// DEVTEAM_ONE_FILE=off loads the modules, silently. J1-J3 the join is taken and changes nothing a start prints; J4-J6
// the cache's refusals (a folder not this user's alone, a hash that doesn't match, a link); J7-J8 the join's refusals and
// a joined file that can't load; J9 the switch; J10 the trim; J11 starts at once; J12 http late; J13 the modes; J14
// every module imports what it uses, by split's rule. The time itself is the parity report's start-up (STARTUP_BOUND).
// The kit's tree is made at this checkout's HEAD; DEVTEAM_TEST_TREE names one already made.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_)/.test(k)));
const run = (args, o = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', env: env0, maxBuffer: 1 << 28, timeout: 240000, ...o });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-one-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const SCRIPTS = 'docs/devteam/scripts';
let TREE = process.env.DEVTEAM_TEST_TREE, made = { status: 0, stderr: '' };
if (!TREE && fs.existsSync(path.join(root, SCRIPTS, 'cli.mjs'))) TREE = root;
if (!TREE) {
  TREE = path.join(tmp, 'tree');
  const sha = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', env: env0 }).stdout.trim();
  made = run([path.join(root, 'test', 'split', 'split.mjs'), '--at', sha, '--out', TREE]);
}
const skip = made.status === 0 ? false : 'the tree was not made (J0)';
// each test is bounded on its own, so one hung start fails its test, not the whole file (final-1 #2)
const TEST_MS = 240000;

// a kit of its own, in no repo, holding the tree's docs/devteam; files: lib/<name> → text, written over it
let k = 0;
const kit = (files = {}) => {
  const dir = path.join(tmp, `kit-${k++}`);
  fs.cpSync(path.join(TREE, 'docs', 'devteam'), path.join(dir, 'docs', 'devteam'), { recursive: true });
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', f), text);
  return dir;
};
let h = 0;
const newHome = () => { const d = path.join(tmp, `home-${h++}`); fs.mkdirSync(d); fs.chmodSync(d, 0o755); return d; };
const ONE = (home) => path.join(home, '.cache', 'devteam', 'one');
const joined = (home) => (fs.existsSync(ONE(home)) ? fs.readdirSync(ONE(home)).filter((f) => /^[0-9a-f]{64}\.mjs$/.test(f)).sort() : []);
// a start, and the path it took (the entry's globalThis[Symbol.for('devteam.start')], told to $TOLD at exit)
const TOLD = "process.on('exit', () => require('node:fs').writeFileSync(process.env.TOLD, String(globalThis[Symbol.for('devteam.start')])));";
// the entry's temp folder: where a refused folder's why note goes; inside tmp, so it goes with it
const sysTmp = path.join(tmp, 'sys-tmp');
fs.mkdirSync(sysTmp);
let n = 0;
const start = (dir, home, { command = ['whoami'], env = {}, preload = '', timeout } = {}) => {
  const told = path.join(tmp, `told-${n++}`), f = path.join(tmp, `preload-${n++}.cjs`);
  fs.writeFileSync(f, TOLD + preload);
  const r = run(['--require', f, path.join(dir, SCRIPTS, 'cli.mjs'), ...command], { cwd: dir, env: { PATH: env0.PATH, HOME: home, TMPDIR: sysTmp, DEVTEAM_HUB_PORT: '4399', TOLD: told, ...env }, ...(timeout ? { timeout } : {}) });
  return { ...r, took: fs.existsSync(told) ? fs.readFileSync(told, 'utf8') : 'not told' };
};
const OFF = { DEVTEAM_ONE_FILE: 'off' };
const WHY = /^devteam: started from the modules, not one file: /;
const whyLines = (s) => s.split('\n').filter((l) => WHY.test(l));
// the same start with the join off: what it prints and its status
const same = (a, b, what) => { assert.equal(a.status, b.status, `${what} status: ${a.stderr}`); assert.equal(a.stdout, b.stdout, `${what} stdout`); };
const hashOf = (text) => createHash('sha256').update(text).digest('hex');
// a kit's note: kit-<16 hex of its scripts folder's real path> in the one-file folder
const noteOf = (home, dir) => path.join(ONE(home), `kit-${hashOf(fs.realpathSync(path.join(dir, SCRIPTS))).slice(0, 16)}`);

test('J0: the tree is made', () => assert.equal(made.status, 0, made.stderr.slice(0, 2000)));

test('J1: a start loads the joined file, and prints and exits as the modules do', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), home = newHome();
  for (const command of [['whoami'], ['help'], ['no-such-command']]) {
    const a = start(dir, home, { command }), b = start(dir, newHome(), { command, env: OFF });
    assert.equal(a.took, 'one', `${command}: ${a.stderr}`);
    assert.equal(b.took, 'modules', command.join(' '));
    same(a, b, command.join(' '));
    assert.equal(a.stderr, b.stderr, `${command} stderr`);
  }
  assert.equal(joined(home).length, 1, 'one joined file');
});

test('J2: kits with the same modules share one file; a changed module makes another, and it is what runs', { skip, timeout: TEST_MS }, () => {
  const home = newHome();
  for (const dir of [kit(), kit()]) assert.equal(start(dir, home).took, 'one');
  assert.equal(joined(home).length, 1, 'shared by content, not path');
  const r = start(kit({ 'dispatch.mjs': "export function dispatch() { console.log('J2 MARK'); }\n" }), home);
  assert.equal(r.took, 'one', r.stderr);
  assert.equal(r.stdout.trim(), 'J2 MARK');
  assert.equal(joined(home).length, 2);
  // the same kit, a module rewritten in place to the same size with its old mtime put back: what runs is the new text
  // (whole seconds, so the time put back is the same to the nanosecond: only the ctime tells)
  const dir = kit({ 'dispatch.mjs': "export function dispatch() { console.log('J2 AAAA'); }\n" }), p = path.join(dir, SCRIPTS, 'lib', 'dispatch.mjs');
  fs.utimesSync(p, 1700000000, 1700000000);
  assert.equal(start(dir, home).stdout.trim(), 'J2 AAAA');
  fs.writeFileSync(p, "export function dispatch() { console.log('J2 BBBB'); }\n");
  fs.utimesSync(p, 1700000000, 1700000000);
  // and the kit's note dated after every module, so the racy rule doesn't decide: only its stat line can
  fs.utimesSync(noteOf(home, dir), 2000000000, 2000000000);
  assert.equal(fs.statSync(p, { bigint: true }).mtimeNs, 1700000000000000000n, 'the mtime is put back exactly');
  const s = start(dir, home);
  assert.equal(s.took, 'one', s.stderr);
  assert.equal(s.stdout.trim(), 'J2 BBBB', 'a rewrite with the same size and mtime is still seen');
  // racy (git's rule): a note no newer than a module is a miss, whatever it says. Control first: the same forged note,
  // newer than every module, is read (the other kit's program runs), so the racy test is what refuses it below.
  const theirs = kit(), mine = kit({ 'dispatch.mjs': "export function dispatch() { console.log('J2 MINE'); }\n" });
  const h2 = newHome(), p2 = forgedNote(h2, theirs, mine);
  const read = start(mine, h2);
  assert.equal(read.took, 'one', read.stderr);
  assert.notEqual(read.stdout.trim(), 'J2 MINE', 'control: a note newer than the modules is read');
  const h3 = newHome(), p3 = forgedNote(h3, theirs, mine);
  fs.utimesSync(p3, 1700000000, 1700000000); // older than the modules' change times: written in their tick or before
  const racy = start(mine, h3);
  assert.equal(racy.took, 'one', racy.stderr);
  assert.equal(racy.stdout.trim(), 'J2 MINE', 'a racy note is a miss: the modules are joined again');
  assert.ok(fs.statSync(p3).mtimeMs > Date.now() - 600000, 'and the note is written again');
  assert.ok(p2);
  // a module dated a day ahead (a skewed clock, an unpacked archive): the racy test reads ctimes, so the next start
  // reads the note rather than joining again and rewriting it (spec-2 F3); an edit to that module, its mtime put back
  // ahead, is still seen (spec-3 F2)
  const one = (w) => `export function dispatch() { console.log('J2 ${w}'); }\n`;
  const ahead = kit({ 'dispatch.mjs': one('AHD1') }), h4 = newHome(), day = Math.floor(Date.now() / 1000) + 86400;
  const pa = path.join(ahead, SCRIPTS, 'lib', 'dispatch.mjs');
  fs.utimesSync(pa, day, day);
  assert.equal(start(ahead, h4).stdout.trim(), 'J2 AHD1');
  const n4 = noteOf(h4, ahead), first = fs.statSync(n4, { bigint: true });
  // dated by its temp file, made before the join reads the modules, then written (spec-4 F1, final-1 #3): a change
  // in between is racy
  assert.ok(first.mtimeNs < first.ctimeNs, `the note is dated before it was written: mtime ${first.mtimeNs}, ctime ${first.ctimeNs}`);
  const again = start(ahead, h4);
  assert.equal(again.took, 'one', again.stderr);
  assert.equal(fs.statSync(n4, { bigint: true }).ino, first.ino, 'a module dated ahead: the next start reads the note, not writing it again');
  fs.writeFileSync(pa, one('AHD2'));
  fs.utimesSync(pa, day, day);
  assert.equal(start(ahead, h4).stdout.trim(), 'J2 AHD2', 'and an edit to it, its mtime put back ahead, is seen');
  // the boundary: a note whose mtime equals the newest module change (ctime) is racy. The forged note (newer: read, the
  // control above) is shown to the start with that mtime by a preload on lstat, so only >= refuses it
  const h5 = newHome(), p5 = forgedNote(h5, theirs, mine);
  const newest = fs.readdirSync(path.join(mine, SCRIPTS, 'lib'), { recursive: true }).filter((f) => f.endsWith('.mjs'))
    .map((f) => fs.statSync(path.join(mine, SCRIPTS, 'lib', f), { bigint: true }).ctimeNs).reduce((x, y) => (y > x ? y : x), 0n);
  const tie = `{ const fs = require('node:fs'), l = fs.lstatSync; fs.lstatSync = function (p, o) { const s = l.apply(this, arguments); if (p === ${JSON.stringify(p5)} && o && o.bigint) s.mtimeNs = ${newest}n; return s; }; }`;
  const edge = start(mine, h5, { preload: tie });
  assert.equal(edge.took, 'one', edge.stderr);
  assert.equal(edge.stdout.trim(), 'J2 MINE', 'a note dated at the newest module change is racy: the modules are joined again');
});

test('J3: ENTRY in a joined start is the kit\'s own cli.mjs, for each kit sharing the file', { skip, timeout: TEST_MS }, () => {
  const home = newHome(), d = "import { ENTRY } from './state.mjs';\nexport function dispatch() { console.log(ENTRY); }\n";
  for (const dir of [kit({ 'dispatch.mjs': d }), kit({ 'dispatch.mjs': d })]) {
    const r = start(dir, home);
    assert.equal(r.took, 'one', r.stderr);
    assert.equal(r.stdout.trim(), fs.realpathSync(path.join(dir, SCRIPTS, 'cli.mjs')));
  }
  assert.equal(joined(home).length, 1);
});

// a preload that says a path is another user's
const other = (where) => `const fs = require('node:fs'); for (const f of ['statSync', 'lstatSync']) { const real = fs[f]; fs[f] = (p, ...a) => { const st = real(p, ...a); if (st && String(p) === ${JSON.stringify(where)}) st.uid += 1; return st; }; }`;

test('J4: a cache folder not this user\'s alone is not used: the modules, the same output, why said once, no file', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), plain = start(dir, newHome(), { env: OFF });
  const cases = {
    'another user\'s': (home) => { fs.mkdirSync(ONE(home), { recursive: true, mode: 0o700 }); return { preload: other(ONE(home)) }; },
    'one/ 0755': (home) => { fs.mkdirSync(ONE(home), { recursive: true, mode: 0o700 }); fs.chmodSync(ONE(home), 0o755); return {}; },
    'HOME group-writable': (home) => { fs.chmodSync(home, 0o775); return {}; },
  };
  for (const [name, setup] of Object.entries(cases)) {
    const home = newHome(), o = setup(home);
    const a = start(dir, home, o), b = start(dir, home, o);
    assert.equal(a.took, 'modules', `${name}: ${a.stderr}`);
    same(a, plain, name);
    assert.equal(whyLines(a.stderr).length, 1, `${name}: ${a.stderr}`);
    assert.match(whyLines(a.stderr)[0], /not this user's alone/, name);
    assert.equal(whyLines(b.stderr).length, 0, `${name}, said once: ${b.stderr}`);
    assert.deepEqual(joined(home), [], name);
    // a HOME not this user's alone is refused before anything is made in it (under sudo with HOME kept, it is root's)
    if (name === 'HOME group-writable') assert.deepEqual(fs.readdirSync(home), [], `${name}: nothing made in it`);
  }
  // the joined file itself: another user's (its uid faked), or group-writable
  const files = {
    'the joined file another user\'s': (p) => ({ preload: other(p) }),
    'the joined file group-writable': (p) => { fs.chmodSync(p, 0o664); return {}; },
  };
  for (const [name, setup] of Object.entries(files)) {
    const home = newHome();
    assert.equal(start(dir, home).took, 'one', name);
    const o = setup(path.join(ONE(home), joined(home)[0]));
    const a = start(dir, home, o), b = start(dir, home, o);
    assert.equal(a.took, 'modules', `${name}: ${a.stderr}`);
    same(a, plain, name);
    assert.match(whyLines(a.stderr)[0] ?? '', /[0-9a-f]{64}\.mjs is not this user's alone/, `${name}: ${a.stderr}`);
    assert.equal(whyLines(b.stderr).length, 0, `${name}, said once: ${b.stderr}`);
  }
  // a kit's note (which joined file its modules are) that is not this user's alone, or a link, naming another kit's
  // file: refused as the joined file is (the modules, why said once), never read
  for (const [name, spoil, why] of [
    ['the kit\'s note group-writable', (p) => fs.chmodSync(p, 0o664), /kit-[0-9a-f]{16} is not this user's alone/],
    ['the kit\'s note a link', (p) => { const real = `${p}.real`; fs.renameSync(p, real); fs.symlinkSync(real, p); }, /kit-[0-9a-f]{16} is a link/],
  ]) {
    const home = newHome(), mine = kit({ 'dispatch.mjs': "export function dispatch() { console.log('J4 MINE'); }\n" });
    const p = forgedNote(home, dir, mine);
    spoil(p);
    const a = start(mine, home), b = start(mine, home);
    assert.equal(a.took, 'modules', `${name}: ${a.stderr}`);
    assert.equal(a.stdout.trim(), 'J4 MINE', `${name}: not read`);
    assert.match(whyLines(a.stderr)[0] ?? '', why, `${name}: ${a.stderr}`);
    assert.equal(whyLines(b.stderr).length, 0, `${name}, said once: ${b.stderr}`);
  }
  { // one/ made group-writable after a joined start: its file and note are not read
    const home = newHome();
    assert.equal(start(dir, home).took, 'one');
    fs.chmodSync(ONE(home), 0o775);
    const a = start(dir, home);
    assert.equal(a.took, 'modules', a.stderr);
    same(a, plain, 'one/ 0775 after a start');
    assert.match(whyLines(a.stderr)[0] ?? '', /the cache folder .*\/one is not this user's alone/, a.stderr);
  }
});

// Two kits joined in one HOME, then `mine`'s note rewritten to name `theirs`'s joined file (its modules' line kept, its
// time far ahead so the racy test passes): a note that would run the other kit's program if read. → the note's path
function forgedNote(home, theirs, mine) {
  assert.equal(start(theirs, home).took, 'one');
  const theirKey = joined(home)[0].slice(0, 64);
  start(mine, home);
  const [name] = fs.readdirSync(ONE(home)).filter((x) => /^kit-[0-9a-f]{16}$/.test(x) && !fs.readFileSync(path.join(ONE(home), x), 'utf8').endsWith(` ${theirKey}\n`));
  const p = path.join(ONE(home), name);
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/ [0-9a-f]{64}\n$/, ` ${theirKey}\n`));
  fs.utimesSync(p, 2000000000, 2000000000);
  return p;
}

test('J5: a joined file whose bytes don\'t match its hash is not run: the modules, why said once, and it is rewritten', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), home = newHome();
  assert.equal(start(dir, home).took, 'one');
  const [f] = joined(home), p = path.join(ONE(home), f);
  const text = fs.readFileSync(p, 'utf8'), nl = text.indexOf('\n');
  assert.match(text.slice(0, nl), /^\/\/ sha256 [0-9a-f]{64}$/);
  assert.equal(text.slice(0, nl).split(' ')[2], hashOf(text.slice(nl + 1)), 'line 1 is the hash of the rest');
  const nl2 = text.indexOf('\n', nl + 1); // after the key line, so only the hash can tell
  fs.writeFileSync(p, `${text.slice(0, nl2 + 1)}console.log('J5 RAN');\n${text.slice(nl2 + 1)}`);
  const a = start(dir, home);
  assert.equal(a.took, 'modules', a.stderr);
  assert.doesNotMatch(a.stdout, /J5 RAN/);
  assert.match(whyLines(a.stderr)[0] ?? '', /does not match its hash/, a.stderr);
  assert.equal(fs.readFileSync(p, 'utf8'), text, 'rewritten');
  const b = start(dir, home);
  assert.equal(b.took, 'one', b.stderr);
  assert.equal(whyLines(b.stderr).length, 0);
  // a whole joined file, its own hash right, under another key's name (line 2 names its key): not run
  const other2 = kit({ 'dispatch.mjs': "export function dispatch() { console.log('J5 B'); }\n" });
  assert.equal(start(other2, home).stdout.trim(), 'J5 B');
  const q = path.join(ONE(home), joined(home).find((x) => x !== f));
  fs.writeFileSync(q, text);
  const c = start(other2, home);
  assert.equal(c.took, 'modules', c.stderr);
  assert.equal(c.stdout.trim(), 'J5 B', 'its own program, not the copied one');
  assert.match(whyLines(c.stderr)[0] ?? '', /does not match its hash/, c.stderr);
});

test('J6: a link is never followed, as the joined file or as its folder: the modules, why said once', { skip, timeout: TEST_MS }, () => {
  const dir = kit();
  { // the file: a link to a file of this user's that would print a mark, with a right line-1 hash
    const home = newHome();
    assert.equal(start(dir, home).took, 'one');
    const [f] = joined(home), p = path.join(ONE(home), f), body = "console.log('J6 LINKED');\nexport async function init() {}\nexport function dispatch() {}\n";
    const target = path.join(home, 'elsewhere.mjs');
    fs.writeFileSync(target, `// sha256 ${hashOf(body)}\n${body}`, { mode: 0o600 });
    fs.rmSync(p);
    fs.symlinkSync(target, p);
    const a = start(dir, home), b = start(dir, home);
    assert.equal(a.took, 'modules', a.stderr);
    assert.doesNotMatch(a.stdout + b.stdout, /J6 LINKED/);
    assert.match(whyLines(a.stderr)[0] ?? '', /is a link/, a.stderr);
    assert.equal(whyLines(b.stderr).length, 0, b.stderr);
  }
  { // the folder: one/ a link to a folder of this user's, 0700
    const home = newHome(), real = path.join(home, 'real-one');
    fs.mkdirSync(path.join(home, '.cache', 'devteam'), { recursive: true, mode: 0o700 });
    fs.chmodSync(path.join(home, '.cache'), 0o700);
    fs.mkdirSync(real, { mode: 0o700 });
    fs.symlinkSync(real, ONE(home));
    const a = start(dir, home), b = start(dir, home);
    assert.equal(a.took, 'modules', a.stderr);
    assert.equal(whyLines(a.stderr).length, 1, a.stderr);
    assert.match(whyLines(a.stderr)[0], /is a link/, a.stderr);
    assert.equal(b.took, 'modules', b.stderr);
    assert.equal(whyLines(b.stderr).length, 0, b.stderr);
    assert.deepEqual(fs.readdirSync(real).filter((x) => x.endsWith('.mjs')), [], 'nothing written through the link');
  }
  { // not a file: a folder where the joined file goes
    const home = newHome();
    assert.equal(start(dir, home).took, 'one');
    const p = path.join(ONE(home), joined(home)[0]);
    fs.rmSync(p);
    fs.mkdirSync(p, { mode: 0o700 });
    const a = start(dir, home);
    assert.equal(a.took, 'modules', a.stderr);
    assert.match(whyLines(a.stderr)[0] ?? '', /[0-9a-f]{64}\.mjs is not a file/, a.stderr);
  }
});

test('J7: what the join can\'t prove safe is not joined: the modules, the same output, why said once', { skip, timeout: TEST_MS }, () => {
  const use = "import { j } from './j7.mjs';\nexport function dispatch() { console.log(String(j)); }\n";
  const cases = {
    'a default import': [{ 'j7.mjs': "import d from './j7b.mjs';\nexport const j = 'J7 ' + d;\n", 'j7b.mjs': 'export default 1;\nexport const k = 1;\n' }, /lib\/j7\.mjs: an import the join doesn't take: import d from '\.\/j7b\.mjs';/],
    'a second import.meta': [{ 'j7.mjs': "export const j = import.meta.url.endsWith('j7.mjs');\n" }, /lib\/j7\.mjs reads import\.meta/],
    'one node: name bound twice': [{ 'j7.mjs': "import { join as fs } from 'node:path';\nexport const j = typeof fs;\n" }, /: fs is node:\w+ \w+ here and node:\w+ \w+ elsewhere/],
    'a module outside lib/': [{ 'j7.mjs': "import { x } from '../j7x.mjs';\nexport const j = x;\n", '../j7x.mjs': "export const x = 'J7 X';\n" }, /scripts\/j7x\.mjs is outside lib\//],
    // joined, './j7d.mjs' would resolve against the cache folder, after the import succeeded (final-1 #1)
    'a relative dynamic import': [{ 'dispatch.mjs': "export async function dispatch() { console.log((await import('./j7d.mjs')).d); }\n", 'j7d.mjs': "export const d = 'J7 DYN';\n" }, /lib\/dispatch\.mjs: a dynamic import the join doesn't take: import\('\.\/j7d\.mjs'\)/],
  };
  for (const [name, [files, why]] of Object.entries(cases)) {
    const dir = kit({ 'dispatch.mjs': use, ...files }), home = newHome();
    const a = start(dir, home), b = start(dir, home), plain = start(dir, newHome(), { env: OFF });
    assert.equal(a.took, 'modules', `${name}: ${a.stderr}`);
    same(a, plain, name);
    assert.equal(whyLines(a.stderr).length, 1, `${name}: ${a.stderr}`);
    assert.match(whyLines(a.stderr)[0], why, name);
    assert.equal(whyLines(b.stderr).length, 0, `${name}, said once`);
    assert.deepEqual(joined(home), [], name);
  }
  // a name imported that its module doesn't export: Node's link error, as with the join off, and why said
  const dir = kit({ 'dispatch.mjs': use, 'j7.mjs': "import { nope } from './j7b.mjs';\nexport const j = nope;\n", 'j7b.mjs': 'export const k = 1;\n' });
  const a = start(dir, newHome()), plain = start(dir, newHome(), { env: OFF });
  assert.notEqual(plain.status, 0);
  assert.equal(a.status, plain.status, a.stderr);
  assert.equal(whyLines(a.stderr).length, 1, a.stderr);
  assert.match(whyLines(a.stderr)[0], /lib\/j7\.mjs imports nope, which lib\/j7b\.mjs does not export/);
  assert.match(a.stderr, /does not provide an export named 'nope'/);
});

test('J8: a joined file that can\'t load falls back to the modules and says why once; a module that can\'t load still fails', { skip, timeout: TEST_MS }, () => {
  const use = "import { j } from './j8.mjs';\nexport function dispatch() { console.log(String(j)); }\n";
  { // two modules declaring one top-level name: fine as modules, a SyntaxError joined
    const dir = kit({ 'dispatch.mjs': use, 'j8.mjs': 'const DAY = 2;\nexport const j = DAY;\n' }), home = newHome();
    const a = start(dir, home), b = start(dir, home), plain = start(dir, newHome(), { env: OFF });
    assert.equal(a.took, 'modules', a.stderr);
    same(a, plain, 'duplicate name');
    assert.equal(a.stdout.trim(), '2');
    assert.equal(whyLines(a.stderr).length, 1, a.stderr);
    assert.match(whyLines(a.stderr)[0], /[0-9a-f]{64}\.mjs did not load \(.*'DAY' has already been declared/);
    assert.equal(whyLines(b.stderr).length, 0, b.stderr);
  }
  { // a joined file that failed once is not imported again: its hash right, it counts its runs, then throws
    const dir = kit(), home = newHome(), mark = path.join(tmp, `j8-mark-${n++}`);
    assert.equal(start(dir, home).took, 'one');
    const [f] = joined(home), key = f.slice(0, 64);
    const rest = `// key ${key}\nimport fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(mark)}, 'x');\nthrow new Error('J8 boom');\n`;
    fs.writeFileSync(path.join(ONE(home), f), `// sha256 ${hashOf(rest)}\n${rest}`);
    const a = start(dir, home), b = start(dir, home), plain = start(dir, newHome(), { env: OFF });
    assert.equal(a.took, 'modules', a.stderr);
    same(a, plain, 'a joined file that throws');
    assert.match(whyLines(a.stderr)[0] ?? '', /did not load \(J8 boom\)/, a.stderr);
    assert.equal(b.took, 'modules', b.stderr);
    assert.equal(fs.readFileSync(mark, 'utf8'), 'x', 'imported once, not on the next start');
    // the file damaged now (one byte more): refused, rewritten from the modules, and the rewrite clears the note
    fs.appendFileSync(path.join(ONE(home), f), ' ');
    const c = start(dir, home), d = start(dir, home);
    assert.match(whyLines(c.stderr)[0] ?? '', /does not match its hash/, c.stderr);
    assert.equal(d.took, 'one', `a rewritten file is tried again: ${d.stderr}`);
  }
  { // the joined file gone between its check and its import (another start's trim): the modules this time, and no
    // fails- note, so the next start joins again and takes it
    const dir = kit(), home = newHome();
    assert.equal(start(dir, home).took, 'one');
    const gone = "const fs = require('node:fs'), read = fs.readFileSync; fs.readFileSync = function (p, ...a) { const r = read.call(this, p, ...a); if (/\\/one\\/[0-9a-f]{64}\\.mjs$/.test(String(p))) fs.unlinkSync(p); return r; };";
    const a = start(dir, home, { preload: gone });
    assert.equal(a.took, 'modules', a.stderr);
    assert.match(whyLines(a.stderr)[0] ?? '', /did not load/, a.stderr);
    assert.deepEqual(fs.readdirSync(ONE(home)).filter((x) => x.startsWith('fails-')), [], 'no fails- note for a file that went');
    const b = start(dir, home);
    assert.equal(b.took, 'one', b.stderr);
  }
  { // a module with a syntax error: as with the join off, the start fails with Node's error
    const dir = kit({ 'dispatch.mjs': use, 'j8.mjs': 'export const j = ;\n' });
    const a = start(dir, newHome()), plain = start(dir, newHome(), { env: OFF });
    assert.notEqual(plain.status, 0);
    assert.equal(a.status, plain.status, a.stderr);
    assert.match(a.stderr, /SyntaxError/);
  }
});

test('J9: DEVTEAM_ONE_FILE=off loads the modules and says nothing, and makes no one/ folder', { skip, timeout: TEST_MS }, () => {
  const home = newHome(), r = start(kit(), home, { env: OFF });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.took, 'modules');
  assert.equal(r.stderr, '');
  assert.equal(fs.existsSync(ONE(home)), false);
});

test('J10: past 8 joined files the ones used longest ago go, and day-old temp files; a use moves the time once it is an hour old, so a file just used is kept', { skip, timeout: TEST_MS }, () => {
  const home = newHome(), dir = kit();
  fs.mkdirSync(ONE(home), { recursive: true, mode: 0o700 });
  for (const d of [path.join(home, '.cache'), path.join(home, '.cache', 'devteam')]) fs.chmodSync(d, 0o700);
  const DAY = 86400, now = Date.now() / 1000;
  const old = Array.from({ length: 10 }, (_, i) => { const f = path.join(ONE(home), `${String(i).repeat(64).slice(0, 64)}.mjs`); fs.writeFileSync(f, 'x', { mode: 0o600 }); fs.utimesSync(f, now - (i + 1) * DAY, now - (i + 1) * DAY); return path.basename(f); });
  const tmpFile = path.join(ONE(home), `.${'a'.repeat(64)}.1.tmp`);
  fs.writeFileSync(tmpFile, 'x'); fs.utimesSync(tmpFile, now - 2 * DAY, now - 2 * DAY);
  const freshTmp = path.join(ONE(home), `.${'b'.repeat(64)}.2.tmp`); // another start, writing now
  fs.writeFileSync(freshTmp, 'x');
  // notes (said-, fails-, kit-) of no kit here: 31 days old go at a write, 29 days old stay
  const notes = (days, c) => ['said', 'fails', 'kit'].map((k) => { const f = path.join(ONE(home), `${k}-${c.repeat(16)}`); fs.writeFileSync(f, '', { mode: 0o600 }); fs.utimesSync(f, now - days * DAY, now - days * DAY); return f; });
  const monthOld = notes(31, 'c'), younger = notes(29, 'd');
  const r = start(dir, home);
  assert.equal(r.took, 'one', r.stderr);
  const left = joined(home);
  assert.equal(left.length, 8, left.join());
  for (const f of old.slice(0, 7)) assert.ok(left.includes(f), `${f} (newer) kept`);
  assert.equal(fs.existsSync(tmpFile), false, 'the day-old temp file went');
  assert.equal(fs.existsSync(freshTmp), true, 'a temp file being written stays');
  for (const f of monthOld) assert.equal(fs.existsSync(f), false, `${path.basename(f)} (31 days) went`);
  for (const f of younger) assert.equal(fs.existsSync(f), true, `${path.basename(f)} (29 days) stays`);
  const mine = left.find((f) => !old.includes(f)), p = path.join(ONE(home), mine);
  fs.utimesSync(p, now - 2 * DAY, now - 2 * DAY);
  start(dir, home);
  assert.ok(fs.statSync(p).mtimeMs / 1000 > now - 60, 'a use sets the time');
  // within the hour a use writes nothing (a command that only reads leaves HOME as it was: d-20261221-144805161)
  fs.utimesSync(p, now - 1800, now - 1800);
  const half = fs.statSync(p, { bigint: true }).mtimeNs;
  assert.equal(start(dir, home).took, 'one');
  assert.equal(fs.statSync(p, { bigint: true }).mtimeNs, half, 'a use within the hour leaves the time as it was');
  // made the oldest of the 8 though used today (12 h ago; the others 1-7 h), then used: the next write (a 9th
  // content) takes another one, not it
  joined(home).filter((f) => f !== mine).forEach((f, i) => fs.utimesSync(path.join(ONE(home), f), now - (i + 1) * 3600, now - (i + 1) * 3600));
  fs.utimesSync(p, now - 12 * 3600, now - 12 * 3600);
  start(dir, home);
  start(kit({ 'dispatch.mjs': "export function dispatch() { console.log('J10 NINTH'); }\n" }), home);
  assert.equal(joined(home).length, 8);
  assert.ok(fs.existsSync(p), 'the file just used outlives the write');
});

test('J11: four first starts at once all work, and leave one joined file and no temp file', { skip, timeout: TEST_MS }, async () => {
  const home = newHome(), dir = kit();
  const one = () => new Promise((ok) => {
    const c = spawn(process.execPath, [path.join(dir, SCRIPTS, 'cli.mjs'), 'whoami'], { cwd: dir, env: { PATH: env0.PATH, HOME: home, TMPDIR: sysTmp, DEVTEAM_HUB_PORT: '4399' }, timeout: 120000 });
    let err = ''; c.stderr.on('data', (d) => { err += d; }); c.on('close', (code) => ok({ code, err }));
  });
  const rs = await Promise.all([one(), one(), one(), one()]);
  for (const r of rs) assert.equal(r.code, 0, r.err);
  assert.equal(joined(home).length, 1);
  assert.deepEqual(fs.readdirSync(ONE(home)).filter((f) => f.endsWith('.tmp')), []);
});

const HTTP_USE = `import http from 'node:http';
const realHttp = process.getBuiltinModule?.('node:http') ?? (await import('node:http')).default;
export async function dispatch() {
  const agent = new http.Agent({ keepAlive: true });
  const server = http.createServer((q, r) => { r.statusCode = 201; r.end(q.method + (q instanceof http.IncomingMessage)); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const got = await new Promise((ok, no) => http.get({ port: server.address().port, host: '127.0.0.1', agent }, (r) => { let b = ''; r.on('data', (d) => { b += d; }).on('end', () => ok([r.statusCode, b, r instanceof http.IncomingMessage])); }).on('error', no));
  agent.destroy(); server.close();
  const was = http.globalAgent; http.globalAgent = agent; const set = realHttp.globalAgent === agent; http.globalAgent = was;
  console.log(JSON.stringify({ got, isAgent: agent instanceof realHttp.Agent && agent instanceof http.Agent, isServer: server instanceof realHttp.Server, codes: http.STATUS_CODES[404], has: 'get' in http && !('nope' in http), set, standIn: http !== realHttp }));
}
`;
const late = !!process.getBuiltinModule;
test('J12: a joined start loads no undici where Node has getBuiltinModule, and http works through it', { skip, timeout: TEST_MS }, () => {
  const u = start(kit({ 'dispatch.mjs': 'export function dispatch() { console.log(process.moduleLoadList.filter((x) => /undici|_http_client/.test(x)).join()); }\n' }), newHome());
  assert.equal(u.took, 'one', u.stderr);
  if (late) assert.equal(u.stdout.trim(), '');
  const r = start(kit({ 'dispatch.mjs': HTTP_USE }), newHome());
  assert.equal(r.took, 'one', r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { got: [201, 'GETtrue', true], isAgent: true, isServer: true, codes: 'Not Found', has: true, set: true, standIn: late });
  if (late) { // one HOME shared with a Node without getBuiltinModule: its start makes and runs its own file, http the real one
    const home = newHome(), dir = kit({ 'dispatch.mjs': HTTP_USE });
    const a = start(dir, home), b = start(dir, home, { preload: 'process.getBuiltinModule = undefined;' });
    assert.equal(a.took, 'one', a.stderr);
    assert.equal(b.took, 'one', b.stderr);
    assert.equal(joined(home).length, 2, 'a file for each');
    assert.equal(JSON.parse(b.stdout).standIn, false, b.stdout);
  }
});

test('J13: every folder the join made is 0700, and the joined file 0600', { skip, timeout: TEST_MS }, () => {
  const home = newHome();
  assert.equal(start(kit(), home).took, 'one');
  for (const p of [path.join(home, '.cache'), path.join(home, '.cache', 'devteam'), ONE(home)]) assert.equal(fs.statSync(p).mode & 0o777, 0o700, p);
  assert.equal(fs.statSync(path.join(ONE(home), joined(home)[0])).mode & 0o777, 0o600);
});

// the split's own scanner, as split reads modules (test/split/lib)
const SPLIT_LIB = path.join(root, 'test', 'split', 'lib');
// Each module's names of another module, or of a node: import some module makes, that it mentions and neither declares
// nor imports: what split's importLines would import for it (test/split/lib/split.mjs). Joined, one scope would let
// such a name work; from the modules it is a ReferenceError. → ['lib/x.mjs: name', …]
async function unimported(lib) {
  const { items } = await import(pathToFileURL(path.join(SPLIT_LIB, 'js.mjs')).href);
  const { mentioned } = await import(pathToFileURL(path.join(SPLIT_LIB, 'split.mjs')).href);
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.mjs')) files.push(p); } };
  walk(lib);
  const owner = new Map(), builtins = new Set(), mods = [];
  for (const f of files) {
    const L = items(fs.readFileSync(f, 'utf8'));
    const own = new Set(L.items.filter((x) => x.kind === 'decl').flatMap((x) => x.names));
    const imported = new Set();
    for (const line of L.lines) {
      const m = line.match(/^import (?:([A-Za-z_$][\w$]*)|\{([^}]*)\}) from '([^']+)';/);
      if (!m) continue;
      const locals = m[1] ? [m[1]] : m[2].split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+as\s+/).pop());
      for (const l of locals) { imported.add(l); if (m[3].startsWith('node:')) builtins.add(l); }
    }
    for (const n of own) owner.set(n, f);
    const code = L.codeLines.filter((_, i) => !/^import /.test(L.lines[i]));
    mods.push({ f, own, imported, used: mentioned(code) });
  }
  const out = [];
  for (const { f, own, imported, used } of mods) for (const u of used) {
    if (own.has(u) || imported.has(u)) continue;
    if ((owner.has(u) && owner.get(u) !== f) || builtins.has(u)) out.push(`${path.relative(path.dirname(lib), f)}: ${u}`);
  }
  return out.sort();
}

test('J14: every module imports each name of another module, or of a node: import, that it uses, as split writes them', { skip, timeout: TEST_MS }, async () => {
  assert.deepEqual(await unimported(path.join(TREE, SCRIPTS, 'lib')), [], 'the tree');
  // the control: a module using os without importing it (fine joined, a ReferenceError from the modules) is found
  const dir = kit({ 'dispatch.mjs': "export function dispatch() { console.log('J14 EOL', os.EOL.length); }\n" });
  assert.deepEqual(await unimported(path.join(dir, SCRIPTS, 'lib')), ['lib/dispatch.mjs: os']);
});

// kit-1967. J15: each legal spelling of a dynamic import, of import.meta and of a re-export that today's check missed
// (kit-1960 final-2 P1, P2, P2b; final-2b dynx), its own test so each fails on its own: not joined, the modules, the
// same output as with the join off, why said
const J15 = {
  'import/**/(': ["export async function dispatch() { console.log((await import/**/('./j15.mjs')).d); }\n", /a dynamic import the join doesn't take: import\('\.\/j15\.mjs'\)/],
  'import /* x */ (': ["export async function dispatch() { console.log((await import /* x */ ('./j15.mjs')).d); }\n", /a dynamic import the join doesn't take/],
  'import // c, then ( on the next line': ["export async function dispatch() { console.log((await import // c\n('./j15.mjs')).d); }\n", /a dynamic import the join doesn't take/],
  '...import( (a spread)': ["Promise.prototype[Symbol.iterator] = function* () { yield this; };\nexport async function dispatch() { const [p] = [...import('./j15.mjs')]; console.log((await p).d); }\n", /a dynamic import the join doesn't take/],
  'import . meta': ["export function dispatch() { console.log(import . meta.url.endsWith('dispatch.mjs')); }\n", /lib\/dispatch\.mjs reads import\.meta/],
  'import/**/.meta': ["export function dispatch() { console.log(import/**/.meta.url.endsWith('dispatch.mjs')); }\n", /lib\/dispatch\.mjs reads import\.meta/],
  'import, then .meta on the next line': ["export function dispatch() { console.log(import\n.meta.url.endsWith('dispatch.mjs')); }\n", /lib\/dispatch\.mjs reads import\.meta/],
  'export { … } from': ["export { d as unused } from './j15.mjs';\nexport function dispatch() { console.log('J15 RE'); }\n", /lib\/dispatch\.mjs: a re-export the join doesn't take: export \{ d as unused \} from/],
  'export * from': ["export * from './j15.mjs';\nexport function dispatch() { console.log('J15 ALL'); }\n", /lib\/dispatch\.mjs: a re-export the join doesn't take: export \* from/],
  // import.source( is a dynamic import on Node 24 (a SyntaxError before): in a comment, so the case runs on every Node
  'import.source( (another import.<name>)': ["// import.source('./j15.mjs') is a dynamic import too\nexport function dispatch() { console.log('J15 SRC'); }\n", /lib\/dispatch\.mjs reads import\.meta or another import\.<name>/],
  // the whole argument is read, not its start (spec-1 F3)
  "import('node:…' && './…')": ["export async function dispatch() { console.log((await import('node:fs' && './j15.mjs')).d); }\n", /a dynamic import the join doesn't take: import\('node:fs' && /],
  'import(pathToFileURL(…).href ? \'./…\' : …)': ["import { pathToFileURL } from 'node:url';\nexport async function dispatch() { console.log((await import(pathToFileURL('/').href ? './j15.mjs' : '')).d); }\n", /a dynamic import the join doesn't take: import\(pathToFileURL/],
  // a comment or a template's ${…} could hide a paren from the count, so either refuses (task-1 F1)
  'import(pathToFileURL(/* ) */ …).href ? \'./…\' : …)': ["import { pathToFileURL } from 'node:url';\nexport async function dispatch() { console.log((await import(pathToFileURL(/* ).href) */ '/').href ? './j15.mjs' : '')).d); }\n", /a dynamic import the join doesn't take: import\(pathToFileURL\(\/\*/],
  'import(pathToFileURL(`${…}`).href ? \'./…\' : …)': ["import { pathToFileURL } from 'node:url';\nexport async function dispatch() { console.log((await import(pathToFileURL(`${`).href)`}`).href ? './j15.mjs' : '')).d); }\n", /a dynamic import the join doesn't take: import\(pathToFileURL\(`/],
};
// a comment holding many `//` after an import is read at once, not in each of its ways (spec-1 F1): the start is
// bounded at 60 s, which the many ways (2^60 of them) would pass
test('J15: an import followed by a line comment holding sixty // is read at once, and joined', { skip, timeout: TEST_MS }, () => {
  const dispatch = `// the import ${Array.from({ length: 60 }, (_, i) => `// ${i}`).join(' ')}\nexport function dispatch() { console.log('J15 SLASHES'); }\n`;
  const a = start(kit({ 'dispatch.mjs': dispatch }), newHome(), { timeout: 60000 });
  assert.equal(a.took, 'one', `${a.error ?? ''} ${a.stderr}`);
  assert.equal(a.stdout.trim(), 'J15 SLASHES');
});
// a pathToFileURL import whose path holds a paren in a string is joined: the call's parentheses are counted past
// quoted strings
test('J15: import(pathToFileURL(… \'j15(.mjs\' …).href) is joined', { skip, timeout: TEST_MS }, () => {
  const dispatch = "import path from 'node:path';\nimport { pathToFileURL } from 'node:url';\nimport { ENTRY } from './state.mjs';\nexport async function dispatch() { console.log((await import(pathToFileURL(path.join(path.dirname(ENTRY), 'lib', 'j15(.mjs')).href)).d); }\n";
  const dir = kit({ 'dispatch.mjs': dispatch, 'j15(.mjs': "export const d = 'J15 PAREN';\n" }), a = start(dir, newHome());
  assert.equal(a.took, 'one', a.stderr);
  assert.equal(a.stdout.trim(), 'J15 PAREN');
});
// and what only looks like them is joined: a name or a property ending in import, called; a local export list
test('J15: a name or a property called import, and a local export list, are joined: the same output', { skip, timeout: TEST_MS }, () => {
  const dispatch = "const o = { import: (x) => x }, $import = (x) => x, reimport = (x) => x;\nconst z = 'J15 Z';\nexport { z };\nexport function dispatch() { console.log(o.import('a'), $import('b'), reimport('c'), o?.import('d'), z); }\n";
  const dir = kit({ 'dispatch.mjs': dispatch }), home = newHome(), a = start(dir, home), plain = start(dir, newHome(), { env: OFF });
  assert.equal(a.took, 'one', a.stderr);
  same(a, plain, 'look-alikes');
  assert.equal(a.stdout.trim(), 'a b c d J15 Z');
  // joined by this check's version, so no file joined before it (JOIN 2) is used
  assert.match(fs.readFileSync(path.join(ONE(home), joined(home)[0]), 'utf8').split('\n')[2], /\(kit-1960, join 3\)/);
});
for (const [name, [dispatch, why]] of Object.entries(J15)) {
  test(`J15: ${name} is not joined: the modules, the same output, why said`, { skip, timeout: TEST_MS }, () => {
    const dir = kit({ 'dispatch.mjs': dispatch, 'j15.mjs': "export const d = 'J15 DYN';\n" }), home = newHome();
    // said once for each reason is J7's; here one start a side
    const a = start(dir, home), plain = start(dir, newHome(), { env: OFF });
    assert.equal(plain.status, 0, plain.stderr);
    assert.equal(a.took, 'modules', `${name}: ${a.stderr}`);
    same(a, plain, name);
    assert.equal(whyLines(a.stderr).length, 1, `${name}: ${a.stderr}`);
    assert.match(whyLines(a.stderr)[0], why, name);
    assert.deepEqual(joined(home), [], name);
  });
}

// J16: a joined file whose import fails with a system error (EMFILE, ENOMEM: an error with a code) writes no fails-
// note, so once the error has passed the next start takes the joined file. The file's own text throws it while a
// marker exists, as the loader would; a throw with no code still marks (J8)
test('J16: a transient import error (an error with a code) leaves no fails- note: the next start takes the joined file', { skip, timeout: TEST_MS }, () => {
  for (const code of ['EMFILE', 'ENOMEM']) {
    const dir = kit(), home = newHome(), marker = path.join(tmp, `j16-${code}-${n++}`);
    assert.equal(start(dir, home).took, 'one');
    const [f] = joined(home), key = f.slice(0, 64), p = path.join(ONE(home), f), was = fs.readFileSync(p, 'utf8');
    const rest = `${was.slice(was.indexOf('\n') + 1).replace(`// key ${key}\n`, `// key ${key}\nif (process.getBuiltinModule?.('node:fs').existsSync(${JSON.stringify(marker)}) ?? (await import('node:fs')).existsSync(${JSON.stringify(marker)})) throw Object.assign(new Error('${code}: J16'), { code: '${code}' });\n`)}`;
    fs.writeFileSync(p, `// sha256 ${hashOf(rest)}\n${rest}`);
    fs.writeFileSync(marker, '');
    const a = start(dir, home);
    assert.equal(a.took, 'modules', `${code}: ${a.stderr}`);
    assert.match(whyLines(a.stderr)[0] ?? '', new RegExp(`did not load \\(${code}: J16\\)`), `${code}: ${a.stderr}`);
    assert.deepEqual(fs.readdirSync(ONE(home)).filter((x) => x.startsWith('fails-')), [], `${code}: no fails- note`);
    fs.rmSync(marker);
    const b = start(dir, home);
    assert.equal(b.took, 'one', `${code}, the error passed: ${b.stderr}`);
  }
});

// J17: a temp file a crash left at the pid this start has (a container starts the CLI at one pid each time) blocks
// neither the joined file's write nor the kit's note: the start's pid is forced by a preload, and each case plants
// the old name, .<name>.<pid>.tmp
const PID = 4242, atPid = `Object.defineProperty(process, 'pid', { value: ${PID} });`;
test('J17: a joined file\'s temp file left by a crash at this pid doesn\'t block its write', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), seen = newHome();
  assert.equal(start(dir, seen).took, 'one');
  const key = joined(seen)[0].slice(0, 64), home = newHome();
  fs.mkdirSync(ONE(home), { recursive: true, mode: 0o700 });
  for (const d of [path.join(home, '.cache'), path.join(home, '.cache', 'devteam')]) fs.chmodSync(d, 0o700);
  fs.writeFileSync(path.join(ONE(home), `.${key}.${PID}.tmp`), 'half', { mode: 0o600 });
  const a = start(dir, home, { preload: atPid });
  assert.equal(a.took, 'one', a.stderr);
  assert.deepEqual(joined(home), [`${key}.mjs`]);
});
test('J17: the kit\'s note\'s temp file left by a crash at this pid doesn\'t block the note', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), home = newHome(), note = noteOf(home, dir);
  fs.mkdirSync(ONE(home), { recursive: true, mode: 0o700 });
  for (const d of [path.join(home, '.cache'), path.join(home, '.cache', 'devteam')]) fs.chmodSync(d, 0o700);
  fs.writeFileSync(path.join(ONE(home), `.${path.basename(note)}.${PID}.tmp`), '', { mode: 0o600 });
  const a = start(dir, home, { preload: atPid });
  assert.equal(a.took, 'one', a.stderr);
  assert.equal(fs.existsSync(note), true, 'the note is written');
});

// J18-J20: the joined start's own path rules, apart from the compile cache's tests (final-2b #4): a relative HOME is
// refused and nothing is made in the working folder; an XDG_CACHE_HOME outside HOME is not used; a ~/.cache that is a
// link outside HOME is refused and nothing is written through it
test('J18: a relative HOME: the modules, the same output, why said once, nothing made in the working folder', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), plain = start(dir, newHome(), { env: OFF }), before = fs.readdirSync(dir).sort();
  const a = start(dir, 'rel-home'), b = start(dir, 'rel-home');
  assert.equal(a.took, 'modules', a.stderr);
  same(a, plain, 'a relative HOME');
  assert.match(whyLines(a.stderr)[0] ?? '', /HOME is not an absolute path/, a.stderr);
  assert.equal(whyLines(b.stderr).length, 0, b.stderr);
  assert.deepEqual(fs.readdirSync(dir).sort(), before, 'nothing made in the working folder');
});
test('J19: an XDG_CACHE_HOME outside HOME is not used: the joined file is under HOME, nothing outside', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), home = newHome(), out = path.join(tmp, `xdg-out-${n++}`);
  fs.mkdirSync(out, { mode: 0o700 });
  const a = start(dir, home, { env: { XDG_CACHE_HOME: out } });
  assert.equal(a.took, 'one', a.stderr);
  assert.equal(joined(home).length, 1, 'the joined file is in ~/.cache');
  assert.deepEqual(fs.readdirSync(out), [], 'nothing outside HOME');
});
test('J20: a ~/.cache that links outside HOME is refused: the modules, why said once, nothing written through it', { skip, timeout: TEST_MS }, () => {
  const dir = kit(), home = newHome(), out = path.join(tmp, `cache-out-${n++}`), plain = start(dir, newHome(), { env: OFF });
  fs.mkdirSync(out, { mode: 0o700 });
  fs.symlinkSync(out, path.join(home, '.cache'));
  const a = start(dir, home), b = start(dir, home);
  assert.equal(a.took, 'modules', a.stderr);
  same(a, plain, '~/.cache a link outside HOME');
  assert.match(whyLines(a.stderr)[0] ?? '', /not this user's alone/, a.stderr);
  assert.equal(whyLines(b.stderr).length, 0, b.stderr);
  assert.deepEqual(fs.readdirSync(out), [], 'nothing written through the link');
});
