// A release that only adds a setting needs no owner answer (the kit-978 drift rule, narrowed). A key
// the base's kit never had (no default, no owner class, never named in its scripts) was nothing the
// owner set, so a sync that leaves it unset in settings.md, or writes it in at the new kit's own
// default, changes no owner setting. Any other value written in, a change to a value the owner set,
// a moved default of a key the old kit had, and governance text that isn't the release's, still need
// the owner's answer as before. Here a release, v0.3.0, adds an owner key "fresh_knob" (default null)
// to a kit that has never named it, under settings.upstream_sync "adopt".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture } from './lib/kit.mjs';
import { chore, editSettings, merge, onMain, SCRIPT, swap } from './lib/kit-1205-owner-default-drift.mjs';

const CONSTITUTION = 'docs/devteam/governance/constitution.md';

// An upstream whose v0.2.0 is this instance's kit and whose v0.3.0 adds fresh_knob, the owner's, with
// default `value`; main on v0.2.0 under "adopt". Returns sync(edit): a chore-devteam-sync-v0.3.0 that
// copies the tag's script verbatim, bumps upstream_base, then runs edit (settings, other files).
function release(F, value = null) {
  const up = path.join(F.base, 'upstream');
  const g = (args) => F.g(args, up);
  fs.mkdirSync(up);
  g(['init', '-q', '-b', 'main']);
  g(['config', 'user.email', 't@t']);
  g(['config', 'user.name', 't']);
  const kit = path.join(F.old, 'docs/devteam');
  fs.cpSync(kit, path.join(up, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  g(['add', '-A']);
  g(['commit', '-qm', 'the release this instance is on']);
  g(['tag', 'v0.2.0']);
  const script = path.join(up, SCRIPT);
  let s = fs.readFileSync(script, 'utf8');
  s = swap(s, '\n  alpha: true,\n', `\n  alpha: true,\n  fresh_knob: ${JSON.stringify(value)},\n`);
  s = swap(s, '\nconst OWNER_SETTINGS = {\n', '\nconst OWNER_SETTINGS = {\n  fresh_knob: \'governance-edit\',\n');
  fs.writeFileSync(script, s);
  g(['commit', '-qam', 'a new owner setting']);
  g(['tag', 'v0.3.0']);
  onMain(F, (j) => { j.upstream_repo = up; j.upstream_base = 'v0.2.0'; j.upstream_sync = 'adopt'; });
  return (edit = () => {}) => chore(F, 'devteam-sync-v0.3.0', (w) => {
    fs.writeFileSync(path.join(w, SCRIPT), execFileSync('git', ['show', `v0.3.0:${SCRIPT}`], { cwd: up, maxBuffer: 64 * 1024 * 1024 }));
    editSettings(w, (j) => { j.upstream_base = 'v0.3.0'; });
    edit(w);
  });
}

test('N1: a sync that adds a new owner key and leaves it unset merges under "adopt" with no answer', () => {
  const F = fleetFixture('newkey-unset');
  try {
    assert.doesNotMatch(fs.readFileSync(path.join(F.old, SCRIPT), 'utf8'), /\bfresh_knob\b/, 'the kit has never named the new key');
    release(F)();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.equal(r.status, 0, r.text);
    assert.match(r.text, /approved by settings\.upstream_sync "adopt"/);
    assert.doesNotMatch(r.text, /owner settings|fresh_knob/);
  } finally { F.done(); }
});

test('N2: the new key written into settings.md at its default (null, or a non-null default) is no change either', () => {
  for (const value of [null, 5]) {
    const F = fleetFixture(`newkey-default-${value}`);
    try {
      release(F, value)((w) => editSettings(w, (j) => { j.fresh_knob = value; }));
      const r = merge(F, 'devteam-sync-v0.3.0');
      assert.equal(r.status, 0, `${value}: ${r.text}`);
      assert.doesNotMatch(r.text, /owner settings|fresh_knob/);
    } finally { F.done(); }
  }
});

test('N3: the new key written in at another value than its default is the owner\'s', () => {
  const F = fleetFixture('newkey-value');
  try {
    release(F)((w) => editSettings(w, (j) => { j.fresh_knob = 7; }));
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /changes owner settings: fresh_knob \(governance-edit\); the owner's answer is needed/);
  } finally { F.done(); }
});

test('N4: a sync that also changes a value the owner set still needs the owner\'s answer, naming only that key', () => {
  const F = fleetFixture('newkey-ownerset');
  try {
    const sync = release(F);
    onMain(F, (j) => { j.alpha = true; });
    sync((w) => editSettings(w, (j) => { j.alpha = false; }));
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /changes owner settings: alpha \(governance-edit\); the owner's answer is needed/);
    assert.doesNotMatch(r.text, /fresh_knob/);
  } finally { F.done(); }
});

test('N5: a sync that also changes governance text the release does not have still needs the owner\'s answer', () => {
  const F = fleetFixture('newkey-governance');
  try {
    release(F)((w) => fs.appendFileSync(path.join(w, CONSTITUTION), '\n- **A local rule.** Not the release\'s.\n'));
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.doesNotMatch(r.text, /approved by settings\.upstream_sync "adopt"/);
    assert.match(r.text, /constitution\.md/);
    assert.doesNotMatch(r.text, /fresh_knob/);
  } finally { F.done(); }
});

test('N6: a key the base kit already names is not new: gaining a default there is still the owner\'s', () => {
  // the base's kit names fresh_knob in a comment only (no default, no owner class): the head's
  // default for it may change what that kit did, so it stays the owner's answer (fail closed)
  const F = fleetFixture('newkey-named');
  try {
    const { old, g } = F;
    fs.writeFileSync(path.join(old, SCRIPT), swap(fs.readFileSync(path.join(old, SCRIPT), 'utf8'), '\nconst OWNER_SETTINGS = {\n', '\n// fresh_knob: reserved\nconst OWNER_SETTINGS = {\n'));
    g(['commit', '-qam', 'the kit names fresh_knob'], old);
    g(['push', '-q', 'origin', 'main'], old);
    release(F)();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

test('N7: a new key the project had already set, which the sync puts back to the default, is the owner\'s', () => {
  const F = fleetFixture('newkey-wasset');
  try {
    const sync = release(F);
    onMain(F, (j) => { j.fresh_knob = 7; });
    sync((w) => editSettings(w, (j) => { j.fresh_knob = null; }));
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /changes owner settings: fresh_knob \(governance-edit\); the owner's answer is needed/);
  } finally { F.done(); }
});
