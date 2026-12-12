// A release that only adds a setting needs no owner answer (the kit-978 drift rule, narrowed). In a
// kit sync whose files are the release's, a key the base's kit never named (no default, no owner
// class, no read), with a null default (unset: off, none), was nothing the owner set, so a sync that
// leaves it unset in settings.md, or writes in that null, changes no owner setting. A non-null
// default, any other value written in, a change to a value the owner set, a moved default of a key
// the old kit had, a dropped owner key settings.md sets, and governance text that isn't the
// release's, still need the owner's answer as before. Here a release, v0.3.0, adds an owner key
// "fresh_knob" to a kit that has never named it, under settings.upstream_sync "adopt".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { ask, editSettings, merge, onMain, SCRIPT, swap } from './lib/kit-1205-owner-default-drift.mjs';
import { CONSTITUTION, release, renameAlpha } from './lib/owner-default-new-key.mjs';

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

test('N2: the new key written into settings.md as null, its default, is no change either', () => {
  const F = fleetFixture('newkey-default-null');
  try {
    release(F)((w) => editSettings(w, (j) => { j.fresh_knob = null; }));
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings|fresh_knob/);
  } finally { F.done(); }
});

test('N2b: a new key with a non-null default is the owner\'s, unset or written in at that default', () => {
  for (const write of [false, true]) {
    const F = fleetFixture(`newkey-nonnull-${write}`);
    try {
      release(F, 5)((w) => { if (write) editSettings(w, (j) => { j.fresh_knob = 5; }); });
      const r = merge(F, 'devteam-sync-v0.3.0');
      assert.notEqual(r.status, 0, `refused (${write ? 'written in' : 'unset'}): ${r.text}`);
      assert.match(r.text, write ? /changes owner settings: fresh_knob \(governance-edit\)/ : /fresh_knob's default changes from none to 5, and settings\.md leaves it unset \(governance-edit\)/);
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
    // the kit files aren't the release's, so the new key gets no relief either
    assert.match(r.text, /fresh_knob's default changes from none to null/);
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

test('N8: outside a kit sync, a chore that brings the same new key is compared as before: the owner\'s', () => {
  const F = fleetFixture('newkey-notsync');
  try {
    release(F)(() => {}, 'kit-newknob');
    const r = merge(F, 'kit-newknob', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

test('N9: a release that renames an owner key settings.md sets (alpha_v2, Alpha, alpha-v2) is the owner\'s, naming the dropped key', () => {
  for (const name of ['alpha_v2', 'Alpha', 'alpha-v2']) {
    const F = fleetFixture(`newkey-rename-${name.replace(/_/g, '-').toLowerCase()}`);
    try {
      // the base kit never names the new name, so only the dropped-key guard keeps it the owner's
      assert.ok(!new RegExp(`(^|[^\\w-])${name}([^\\w-]|$)`).test(fs.readFileSync(path.join(F.old, SCRIPT), 'utf8')), `the kit never names ${name}`);
      const sync = release(F, null, renameAlpha(name));
      onMain(F, (j) => { j.alpha = false; });
      sync();
      const r = merge(F, 'devteam-sync-v0.3.0');
      assert.notEqual(r.status, 0, `${name}: refused: ${r.text}`);
      assert.match(r.text, /changes owner settings: settings\.md sets alpha, which this kit no longer has as an owner setting \(governance-edit\)/, name);
      assert.match(r.text, new RegExp(`${name.replace(/[-_]/g, '[-_]')}'s default changes from none to true`), name);
    } finally { F.done(); }
  }
});

test('N9b: a rename to a null-default name is still the owner\'s: the dropped key holds the new one back', () => {
  // without the dropped-key gate the new name (null, never named) would pass as new
  const F = fleetFixture('newkey-rename-null');
  try {
    const sync = release(F, null, renameAlpha('alpha_v2', null));
    onMain(F, (j) => { j.alpha = false; });
    sync();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /settings\.md sets alpha, which this kit no longer has as an owner setting \(governance-edit\)/);
    assert.match(r.text, /alpha_v2's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

