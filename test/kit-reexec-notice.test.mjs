// A worktree whose kit differs from the main checkout's hands the run to main's, and says so in one line on
// stderr, naming both files and DEVTEAM_OWN_KIT=1; stdout and the exit status stay main's. Two routes hand over:
// the launcher (docs/devteam/scripts/devteam.mjs) in its own process, and cli.mjs's guard, run directly.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bareProject } from './lib/kit.mjs';

const SCRIPTS = 'docs/devteam/scripts';
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-reexec-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
const HOME = path.join(base, 'home');
fs.mkdirSync(HOME);
const env0 = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX)/.test(k))), HOME, DEVTEAM_HUB_PORT: '1' };
const main = bareProject(base, 'reexec');
const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, env: env0, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
g(main, 'add', '-A');
g(main, 'commit', '-qm', 'init');
const wt = path.join(base, 'old-branch');
const same = path.join(base, 'same-branch');
g(main, 'worktree', 'add', '-q', '-b', 'old', wt);
g(main, 'worktree', 'add', '-q', '-b', 'same', same);
// one module of the worktree's kit differs, and its help says so when it is the one that runs
const HELP = 'devteam <command>';
const mark = (dir, word) => { const f = path.join(dir, SCRIPTS, 'lib/state.mjs'); const t = fs.readFileSync(f, 'utf8'); assert.ok(t.includes(HELP), 'state.mjs holds the help'); fs.writeFileSync(f, t.replace(HELP, `devteam-${word} <command>`)); };
mark(wt, 'WT');

const file = (dir, name) => path.join(dir, SCRIPTS, name);
const run = (script, args, extra = {}) => { const r = spawnSync(process.execPath, [script, ...args], { cwd: path.resolve(path.dirname(script), '../../..'), env: { ...env0, ...extra }, encoding: 'utf8', timeout: 60000 }); return { status: r.status, out: r.stdout, err: r.stderr }; };
const notices = (err) => err.split('\n').filter((l) => l.includes('DEVTEAM_OWN_KIT=1'));
// the route's file, and the file of main's it names as the one it starts; the worktree's is its cli.mjs, which
// DEVTEAM_OWN_KIT=1 runs
const ROUTES = [['the launcher', 'devteam.mjs', 'cli.mjs'], ["cli.mjs's guard", 'cli.mjs', 'devteam.mjs']];

for (const [route, name, runs] of ROUTES) {
  test(`${route}: a differing worktree's command says main's kit runs, first and once; stdout and the exit status are main's`, () => {
    for (const args of [['help'], ['no-such-command']]) {
      const direct = run(file(main, name), args);
      assert.deepEqual(notices(direct.err), [], `${args}: main's own command says nothing`);
      assert.equal(direct.status, args[0] === 'help' ? 0 : 1);
      const r = run(file(wt, name), args);
      assert.equal(r.out, direct.out, `${args}: stdout is main's`);
      assert.equal(r.status, direct.status, `${args}: the exit status is main's`);
      const lines = notices(r.err);
      assert.equal(lines.length, 1, `${args}: one notice line on stderr: ${JSON.stringify(r.err)}`);
      assert.ok(lines[0].includes(`(${file(wt, 'cli.mjs')})`) && lines[0].includes(`(${file(main, runs)})`), `${args}: it names both files: ${lines[0]}`);
      assert.equal(r.err, `${lines[0]}\n${direct.err}`, `${args}: the notice comes first, and the rest is main's stderr`);
    }
  });

  test(`${route}: DEVTEAM_OWN_KIT=1 runs the worktree's own kit, with no notice`, () => {
    const r = run(file(wt, name), ['help'], { DEVTEAM_OWN_KIT: '1' });
    assert.match(r.out, /devteam-WT <command>/, "the worktree's copy ran");
    assert.deepEqual(notices(r.err), []);
  });

  test(`${route}: a worktree whose kit equals main's says nothing`, () => {
    const r = run(file(same, name), ['help']);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(notices(r.err), []);
  });
}

test('the launcher: a checkout with no cli.mjs of its own has no kit to offer, so it says nothing', () => {
  const f = file(wt, 'cli.mjs');
  fs.renameSync(f, `${f}.away`);
  try {
    const r = run(file(wt, 'devteam.mjs'), ['help']);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(notices(r.err), []);
  } finally { fs.renameSync(`${f}.away`, f); }
});

test("the launcher: main's kit still the single file (an older kit) is announced, by its devteam.mjs", () => {
  const f = file(main, 'devteam.mjs'), was = fs.readFileSync(f);
  try {
    fs.writeFileSync(f, "#!/usr/bin/env node\nconsole.log('the single file ran');\n");
    const r = run(file(wt, 'devteam.mjs'), ['help']);
    assert.equal(r.out, 'the single file ran\n', r.err);
    assert.equal(notices(r.err).length, 1, `one notice line on stderr: ${JSON.stringify(r.err)}`);
    assert.ok(notices(r.err)[0].includes(`(${f})`), `it names main's devteam.mjs: ${r.err}`);
  } finally { fs.writeFileSync(f, was); }
});

test("the launcher: main's kit refused is announced by the refusal alone", () => {
  const f = file(main, 'cli.mjs'), was = fs.readFileSync(f);
  try {
    fs.writeFileSync(f, fs.readFileSync(file(main, 'devteam.mjs')));
    const r = run(file(wt, 'devteam.mjs'), ['help']);
    assert.equal(r.status, 1);
    assert.match(r.err, /refused to run/);
    assert.deepEqual(notices(r.err), []);
  } finally { fs.writeFileSync(f, was); }
});

test("cli.mjs's guard: main's kit run twice for a load error is announced once", () => {
  const f = file(main, 'lib/base.mjs');
  fs.renameSync(f, `${f}.away`);
  try {
    const r = run(file(wt, 'cli.mjs'), ['help']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /Cannot find module/, "main's load error shows");
    assert.equal(notices(r.err).length, 1, r.err);
  } finally { fs.renameSync(`${f}.away`, f); }
});

test("main pins a package: the launcher compares with, and names, the install that runs; main's own checkout says nothing", () => {
  const NAME = '@sanctuarycomputer/devteam', V = '1.0.0';
  const dt = path.join(main, 'docs/devteam');
  const integrity = `sha512-${crypto.createHash('sha512').update('kit-343').digest('base64')}`;
  const dir = path.join(dt, '.kit', `${V}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}`);
  const pkg = path.join(dir, 'node_modules', ...NAME.split('/'));
  const json = (f, v) => fs.writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
  const kit = path.join(same, 'docs/devteam');
  fs.cpSync(kit, path.join(pkg, 'docs/devteam'), { recursive: true, filter: (f) => !['project', 'run'].includes(path.relative(kit, f).split(path.sep)[0]) });
  json(path.join(pkg, 'package.json'), { name: NAME, version: V, devteam: { layout: 2 } });
  json(path.join(dir, 'verified.json'), { v: 1, name: NAME, version: V, layout: 2, integrity, integrity_ok: true, provenance_ok: true });
  fs.symlinkSync(path.basename(dir), path.join(dt, '.kit/current'));
  json(path.join(dt, 'package.json'), { name: 'devteam-instance', private: true, dependencies: { [NAME]: V }, devteam: { layout: 2 } });
  json(path.join(dt, 'package-lock.json'), { name: 'devteam-instance', lockfileVersion: 3, packages: { [`node_modules/${NAME}`]: { version: V, integrity } } });
  g(main, 'add', '-f', 'docs/devteam/package.json', 'docs/devteam/package-lock.json');
  g(main, 'commit', '-qm', 'pin');
  const quiet = run(file(same, 'devteam.mjs'), ['help']);
  assert.equal(quiet.status, 0, quiet.err);
  assert.deepEqual(notices(quiet.err), [], 'the install equals the worktree: nothing to say');
  assert.deepEqual(notices(run(file(same, 'cli.mjs'), ['help']).err), [], "the guard hands an equal copy over for the pin, with nothing to say");
  mark(pkg, 'INSTALL');
  const r = run(file(same, 'devteam.mjs'), ['help']);
  assert.match(r.out, /devteam-INSTALL <command>/, "main's install ran");
  assert.equal(notices(r.err).length, 1, r.err);
  assert.ok(notices(r.err)[0].includes(file(pkg, 'cli.mjs')), `it names the install: ${r.err}`);
  const own = run(file(main, 'devteam.mjs'), ['help']);
  assert.match(own.out, /devteam-INSTALL <command>/);
  assert.deepEqual(notices(own.err), [], "main's own checkout is no worktree");
  // the install is missing: the launcher installs it first (main's cli.mjs, here a stand-in that only switches current)
  const current = path.join(dt, '.kit/current'), cli = file(main, 'cli.mjs'), was = fs.readFileSync(cli);
  fs.rmSync(current);
  try {
    fs.writeFileSync(cli, `import fs from 'node:fs';\nfs.symlinkSync(${JSON.stringify(path.basename(dir))}, ${JSON.stringify(current)});\n`);
    const late = run(file(same, 'devteam.mjs'), ['help']);
    assert.match(late.out, /devteam-INSTALL <command>/, late.err);
    assert.equal(notices(late.err).length, 1, `after an install too: ${late.err}`);
  } finally { fs.writeFileSync(cli, was); }
});

test('the launcher and the guard compare two kits by one text', () => {
  const part = (name) => { const t = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', SCRIPTS, name), 'utf8'); const L = t.split('\n').map((l) => l.trim()); const i = L.findIndex((l) => l.startsWith('const scriptFiles = ')), j = L.indexOf('};', L.findIndex((l) => l.startsWith('const sameScripts = '))); assert.ok(i >= 0 && j > i, `${name} holds both helpers`); return L.slice(i, j + 1).join('\n'); };
  assert.equal(part('devteam.mjs'), part('cli.mjs'));
});
