// kit-973: `devteam.mjs help` lists the package command group under Checks and merging, and no
// other help line changes. P1 reads this checkout's help; P2 compares the rest of it with main's help
// (the merge base of HEAD and origin/main, else main fetched at depth 1 into a private temp repo), and
// skips once main already lists the group, so it never holds a later ticket's help edit.
// Every kit command runs with its own HOME and cwd, DEVTEAM_* and TMUX unset.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(testDir, '..');
const HEAD_SCRIPT = path.join(repo, 'docs', 'devteam', 'scripts', 'devteam.mjs');

// the group's four lines, as help prints them: the usage line, then one plain line per subcommand
const PKG = [
  '  package pin <tag> | install [--version v] [--into dir] | status [--json]   the kit as an npm package, pinned on main',
  "                                  pin <tag>: write the pin pair for that release (docs/devteam/package.json and package-lock.json) into this checkout, one of home's; it is main's pin once it lands",
  "                                  install: install main's pin into docs/devteam/.kit (and the hub, for a layout-2 kit), checked against the pin; --version v --into dir (--source github|npm): that version into an empty folder, no project needed",
  "                                  status: main's pin and each install, verified or not (--json: the same as JSON)",
];
const HEADING = 'Checks and merging (quality.md)';

const tmps = [];
after(() => { for (const d of tmps) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `devteam-package-help-${name}-`)); tmps.push(d); return d; };

function help(script) {
  const base = tmp('run');
  fs.mkdirSync(path.join(base, 'home'));
  fs.mkdirSync(path.join(base, 'cwd'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX'));
  env.HOME = path.join(base, 'home');
  const r = spawnSync(process.execPath, [script, 'help'], { cwd: path.join(base, 'cwd'), env, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(r.status, 0, `help exits 0: ${r.stderr}`);
  return r.stdout.split('\n');
}

// main's kit: docs/devteam at the merge base of HEAD and origin/main, else at main fetched into a temp
// repo; { skip } when neither can be read
function mainKit() {
  const g = (args, cwd) => spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] });
  const dir = tmp('main');
  let from = null, rev = null;
  const mb = g(['merge-base', 'HEAD', 'origin/main'], repo);
  if (mb.status === 0 && /^[0-9a-f]{40}$/.test(mb.stdout.trim())) { from = repo; rev = mb.stdout.trim(); }
  else {
    const url = g(['remote', 'get-url', 'origin'], repo).stdout?.trim();
    const r = path.join(dir, 'r');
    if (url && g(['init', '-q', r], dir).status === 0 && g(['fetch', '-q', '--depth=1', '--no-tags', url, 'refs/heads/main'], r).status === 0) { from = r; rev = 'FETCH_HEAD'; }
  }
  if (!from) return { skip: 'main not readable: no merge base with origin/main here, and main could not be fetched' };
  const tar = path.join(dir, 'main.tar');
  const x = path.join(dir, 'x');
  fs.mkdirSync(x);
  if (g(['archive', '--format=tar', '-o', tar, rev, 'docs/devteam'], from).status !== 0) return { skip: `main not readable: git archive ${rev} failed` };
  if (spawnSync('tar', ['-xf', tar, '-C', x], { stdio: 'ignore', timeout: 90000 }).status !== 0) return { skip: 'main not readable: tar failed' };
  return { script: path.join(x, 'docs', 'devteam', 'scripts', 'devteam.mjs') };
}

test('P1: help lists the package group, a usage line and one plain line per subcommand, under Checks and merging', () => {
  const lines = help(HEAD_SCRIPT);
  const h = lines.indexOf(HEADING);
  assert.ok(h >= 0, 'help has the Checks and merging heading');
  const end = lines.indexOf('', h);
  const section = lines.slice(h + 1, end);
  const at = section.indexOf(PKG[0]);
  assert.deepEqual(at < 0 ? [] : section.slice(at, at + PKG.length), PKG, 'the package group is four lines in order under Checks and merging');
  assert.equal(lines.filter((l) => PKG.includes(l)).length, PKG.length, 'help prints each package line once');
});

test("P2: every other help line is main's", (t) => {
  const M = mainKit();
  if (M.skip) return t.skip(M.skip);
  const was = help(M.script);
  if (was.includes(PKG[0])) return t.skip('main already lists the package group');
  const now = help(HEAD_SCRIPT).filter((l) => !PKG.includes(l));
  assert.deepEqual(now, was, "help without the package lines is main's help");
});
