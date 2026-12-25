// The image turns off Claude Code's "This session belongs to another account" check: cswap switches the
// box's active account whenever one runs low, and with the check on every session begun under the old
// one stops at that dialog. ENV for what the boot starts, and the boot merges it into ~/.claude/settings.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const df = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cloud', 'Dockerfile'), 'utf8');
const block = /# account-dialog start\n([\s\S]*?)# account-dialog end/.exec(df)?.[1];

function box() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'account-dialog-'));
  const settings = path.join(home, '.claude', 'settings.json');
  // the image's node, here this test's own
  const script = `note() { echo "$*" >> "$HOME/notes"; }\n${block.replaceAll('/usr/local/bin/node', process.execPath)}\necho after >> "$HOME/ran"`;
  const boot = () => {
    const r = spawnSync('sh', ['-c', script], { cwd: home, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.existsSync(path.join(home, 'ran')), 'the boot went on past the block');
    fs.rmSync(path.join(home, 'ran'));
  };
  const notes = () => (fs.existsSync(path.join(home, 'notes')) ? cliRead(fs.readFileSync, fs, path.join(home, 'notes'), 'utf8') : '');
  const write = (text, mode = 0o600) => { fs.mkdirSync(path.dirname(settings), { recursive: true }); fs.writeFileSync(settings, text); fs.chmodSync(settings, mode); };
  const read = () => cliRead(fs.readFileSync, fs, settings, 'utf8');
  return { home, settings, boot, notes, write, read, done: () => fs.rmSync(home, { recursive: true, force: true }) };
}

test('the image sets the variable, pins a claude-swap that knows it, and the boot writes it before any session', () => {
  assert.ok(block, 'the account-dialog block');
  assert.match(df, /^ENV CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG=1$/m);
  assert.match(df, /^ARG CLAUDE_SWAP_VERSION=(\d+)\.(\d+)\.\d+$/m);
  const [, major, minor] = /^ARG CLAUDE_SWAP_VERSION=(\d+)\.(\d+)\.\d+$/m.exec(df);
  assert.ok(Number(major) > 1 || (Number(major) === 1 && Number(minor) >= 6), 'claude-swap 1.6.0 or later (claude.disableAccountDialog)');
  const dev = df.indexOf("<<'EOF' /usr/local/bin/devteam-dev");
  assert.ok(dev > 0 && dev < df.indexOf('# account-dialog start'), 'in devteam-dev, run as dev');
  assert.ok(df.indexOf('# account-dialog start') < df.indexOf('\nstart_operator boot'), 'written before the operator starts');
});

test('no settings file: one is made, private, holding only the variable', () => {
  const B = box();
  try {
    B.boot();
    assert.deepEqual(JSON.parse(B.read()), { env: { CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1' } });
    assert.equal(fs.statSync(B.settings).mode & 0o777, 0o600);
    assert.equal(B.notes(), '');
  } finally { B.done(); }
});

test('merged into the owner\'s settings: other keys, other env entries and the mode kept; idempotent', () => {
  const B = box();
  try {
    const mine = { model: 'opus', permissions: { allow: ['Bash(ls:*)'] }, env: { FOO: 'bar', CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '0' }, hooks: { Stop: [] } };
    B.write(JSON.stringify(mine), 0o640);
    B.boot();
    const got = JSON.parse(B.read());
    assert.deepEqual(got, { ...mine, env: { FOO: 'bar', CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1' } });
    assert.deepEqual(Object.keys(got), Object.keys(mine), 'keys keep their order');
    assert.equal(fs.statSync(B.settings).mode & 0o777, 0o640, 'the mode kept');
    const once = B.read();
    const at = fs.statSync(B.settings).mtimeMs;
    const ino = fs.statSync(B.settings).ino;
    B.boot();
    B.boot();
    assert.equal(B.read(), once, 'a second boot changes nothing');
    assert.equal(fs.statSync(B.settings).ino, ino, 'and writes nothing');
    assert.equal(fs.statSync(B.settings).mtimeMs, at);
    assert.deepEqual(fs.readdirSync(path.dirname(B.settings)), ['settings.json'], 'no temporary file left');
    assert.equal(B.notes(), '');
  } finally { B.done(); }
});

test('settings with no env get one; a symlinked file is written through its link', () => {
  const B = box();
  try {
    B.write('{\n  "theme": "dark"\n}\n');
    B.boot();
    assert.deepEqual(JSON.parse(B.read()), { theme: 'dark', env: { CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1' } });
  } finally { B.done(); }
  const L = box();
  try {
    const real = path.join(L.home, 'dotfiles', 'claude-settings.json');
    fs.mkdirSync(path.dirname(real), { recursive: true });
    fs.writeFileSync(real, '{"env":{"A":"1"}}');
    fs.mkdirSync(path.dirname(L.settings), { recursive: true });
    fs.symlinkSync(real, L.settings);
    L.boot();
    assert.ok(fs.lstatSync(L.settings).isSymbolicLink(), 'the link stays a link');
    assert.deepEqual(JSON.parse(cliRead(fs.readFileSync, fs, real, 'utf8')), { env: { A: '1', CLAUDE_CODE_DISABLE_ACCOUNT_DIALOG: '1' } });
  } finally { L.done(); }
});

test('a file that is no JSON object, or whose env is none, is noted and left as it was; the boot goes on', () => {
  for (const text of ['{ "model": "opus", ', '[1, 2]', '"text"', '{"env": ["A=1"]}', '{"env": "A=1"}', '{"env": null}']) {
    const B = box();
    try {
      B.write(text);
      B.boot();
      assert.equal(B.read(), text, `${text}: untouched`);
      assert.match(B.notes(), /could not turn off Claude Code's account dialog in ~\/\.claude\/settings\.json \(left as it was\): \S/, text);
      assert.deepEqual(fs.readdirSync(path.dirname(B.settings)), ['settings.json'], 'no temporary file left');
    } finally { B.done(); }
  }
});
