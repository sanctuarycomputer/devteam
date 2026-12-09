import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { SCRIPT, SUP, ask, chore, kitEdit, merge, swap, upstream } from './lib/kit-1205-owner-default-drift.mjs';
import { cliRead } from './lib/cli-source.mjs';

// SETTINGS_DEFAULTS moved out of the script into scripts/lib/settings.mjs as `export const`, as the
// cutover's modules hold their declarations (cli-modules@1), with this edit to the moved text
const toModule = (edit = (s) => s) => (w) => {
  const f = path.join(w, SCRIPT);
  const s = cliRead(fs.readFileSync, fs, f, 'utf8');
  const at = s.indexOf('\nconst SETTINGS_DEFAULTS = {\n');
  const end = s.indexOf('\n};\n', at);
  assert.ok(at > 0 && end > at, 'the kit declares SETTINGS_DEFAULTS');
  write(path.join(w, 'docs/devteam/scripts/lib/settings.mjs'), `export ${edit(s.slice(at + 1, end + 3))}\n`);
  fs.writeFileSync(f, `${s.slice(0, at)}\n// SETTINGS_DEFAULTS is in lib/settings.mjs${s.slice(end + 3)}`);
};

test('the base side is the base commit\'s kit, not the running one: a branch from before main moved a default changes nothing', () => {
  const F = fleetFixture('drift-base');
  const { old, g } = F;
  try {
    const before = g(['rev-parse', 'HEAD'], old);
    // main moves alpha's default (the running kit is now this one)
    const f = path.join(old, SCRIPT);
    fs.writeFileSync(f, swap(cliRead(fs.readFileSync, fs, f, 'utf8'), '\n  alpha: true,\n', '\n  alpha: false,\n'));
    g(['commit', '-qam', 'main moves a default'], old);
    g(['push', '-q', 'origin', 'main'], old);
    // a branch cut before that, changing only a comment in the script
    chore(F, 'kit-older', (w) => fs.appendFileSync(path.join(w, SCRIPT), '\n// a note\n'), before);
    const r = merge(F, 'kit-older', '--approved', ask(F, 'gate-change'));
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings/);
  } finally { F.done(); }
});

test('a head OWNER_SETTINGS that does not read as literal data is refused without a governance-edit answer', () => {
  const F = fleetFixture('drift-owner-unread');
  try {
    chore(F, 'kit-ownerunread', kitEdit('\nconst OWNER_SETTINGS = {\n', '\nconst OWNER_SETTINGS = { ...{},\n'));
    const r = merge(F, 'kit-ownerunread', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /OWNER_SETTINGS in docs\/devteam\/scripts\/ does not read at the head/);
  } finally { F.done(); }
});

test('defaults moved into a module as export const are read there: the move alone changes nothing, a moved default is refused', () => {
  const F = fleetFixture('drift-module');
  try {
    const gc = ask(F, 'gate-change');
    chore(F, 'kit-module', toModule());
    const moved = merge(F, 'kit-module', '--approved', gc);
    assert.equal(moved.status, 0, moved.text);
    assert.doesNotMatch(moved.text, /owner settings/);
    chore(F, 'kit-module-alpha', toModule((s) => swap(s, '\n  alpha: true,\n', '\n  alpha: false,\n')));
    const r = merge(F, 'kit-module-alpha', '--approved', gc);
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /alpha's default changes from true to false, and settings\.md leaves it unset/);
  } finally { F.done(); }
});

test('a kit script that assigns into SETTINGS_DEFAULTS is unreadable: refused without a governance-edit answer', () => {
  const F = fleetFixture('drift-assign');
  try {
    chore(F, 'kit-assign', (w) => fs.appendFileSync(path.join(w, SCRIPT), '\nSETTINGS_DEFAULTS.alpha = false;\n'));
    const r = merge(F, 'kit-assign', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /SETTINGS_DEFAULTS in docs\/devteam\/scripts\/ does not read at the head/);
  } finally { F.done(); }
});

test('merge run from a subdirectory of the checkout reads the kit from the repo\'s top: the same sync is refused', () => {
  const F = fleetFixture('drift-subdir');
  try {
    const sync = upstream(F);
    sync('v0.3.0');
    const sub = path.join(F.old, 'docs');
    const r = runNode(path.join(F.old, SCRIPT), ['merge', '--chore', 'devteam-sync-v0.3.0', '--dry-run'], { cwd: sub, env: F.env(SUP) });
    const text = `${r.stdout}\n${r.stderr}`;
    assert.notEqual(r.status, 0, `refused from ${sub}: ${text}`);
    assert.match(text, /alpha's default changes from true to false, and settings\.md leaves it unset/);
  } finally { F.done(); }
});

test('a compound assignment into SETTINGS_DEFAULTS is a write; a comment that names one is not', () => {
  const F = fleetFixture('drift-writes');
  try {
    const gc = ask(F, 'gate-change');
    chore(F, 'kit-qq', (w) => fs.appendFileSync(path.join(w, SCRIPT), "\nSETTINGS_DEFAULTS.responder_command ??= 'x';\n"));
    const r = merge(F, 'kit-qq', '--approved', gc);
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /SETTINGS_DEFAULTS in docs\/devteam\/scripts\/ does not read at the head/);
    chore(F, 'kit-note', (w) => fs.appendFileSync(path.join(w, SCRIPT), '\n// never write SETTINGS_DEFAULTS.alpha = false here\nconst X_SETTINGS_DEFAULTS = {}; X_SETTINGS_DEFAULTS.y = 1;\n'));
    const n = merge(F, 'kit-note', '--approved', gc);
    assert.equal(n.status, 0, n.text);
    assert.doesNotMatch(n.text, /owner settings/);
  } finally { F.done(); }
});
