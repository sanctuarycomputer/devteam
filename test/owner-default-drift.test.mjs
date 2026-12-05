// An owner setting's default can't change under an instance without the owner's answer (kit-978).
// settings.md may leave an owner key unset; the instance then runs the kit's default. A sync PR
// that brings a kit whose SETTINGS_DEFAULTS gives that key another default changes what the
// instance runs, so merge classes it as a change to that owner setting: refused without an
// answered question of its class, naming the key, the old default and the new one. A sync that
// moves no owner default merges as it does today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fleetFixture } from './lib/kit.mjs';
import { ask, chore, kitEdit, merge, onMain, upstream } from './lib/kit-1205-owner-default-drift.mjs';

test('a sync that moves an unset owner key\'s default is refused without a governance-edit answer, naming the key and both defaults', () => {
  const F = fleetFixture('drift-adopt');
  try {
    const sync = upstream(F);
    sync('v0.3.0');
    const none = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(none.status, 0, `refused without --approved, even under "adopt": ${none.text}`);
    assert.match(none.text, /changes owner settings: alpha's default changes from true to false, and settings\.md leaves it unset/);
    const gc = merge(F, 'devteam-sync-v0.3.0', '--approved', ask(F, 'gate-change'));
    assert.notEqual(gc.status, 0, 'a gate-change answer (enough for kit files) does not approve the owner default');
    assert.match(gc.text, /changing alpha's default changes from true to false, and settings\.md leaves it unset \(\S+\) needs an answered/);
    const ok = merge(F, 'devteam-sync-v0.3.0', '--approved', ask(F, 'governance-edit'));
    assert.equal(ok.status, 0, ok.text);
  } finally { F.done(); }
});

test('a sync that moves no owner default merges as today, under "adopt" with no answer', () => {
  const F = fleetFixture('drift-none');
  try {
    const sync = upstream(F);
    sync('v0.2.1');
    const r = merge(F, 'devteam-sync-v0.2.1');
    assert.equal(r.status, 0, r.text);
    assert.match(r.text, /approved by settings\.upstream_sync "adopt"/);
    assert.doesNotMatch(r.text, /owner settings/);
  } finally { F.done(); }
});

test('an owner key settings.md sets keeps its value: the same sync merges under "adopt"', () => {
  const F = fleetFixture('drift-set');
  try {
    const sync = upstream(F);
    onMain(F, (j) => { j.alpha = true; });
    sync('v0.3.0');
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings/);
  } finally { F.done(); }
});

test('a kit whose owner defaults do not read as literals is refused without a governance-edit answer, fail closed', () => {
  const F = fleetFixture('drift-unread');
  try {
    chore(F, 'kit-unread', kitEdit('\n  alpha: true,\n', '\n  alpha: process.env.X === \'1\',\n'));
    const r = merge(F, 'kit-unread', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /SETTINGS_DEFAULTS in docs\/devteam\/scripts\/ does not read at the head/);
    const ok = merge(F, 'kit-unread', '--approved', ask(F, 'governance-edit'));
    assert.equal(ok.status, 0, ok.text);
  } finally { F.done(); }
});

test('a kit change that gives an owner key a default it had none of is the owner\'s too', () => {
  const F = fleetFixture('drift-new');
  try {
    chore(F, 'kit-newdefault', kitEdit('\n  alpha: true,\n', '\n  alpha: true,\n  responder_command: \'x\',\n'));
    const r = merge(F, 'kit-newdefault', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /responder_command's default changes from none to "x", and settings\.md leaves it unset/);
  } finally { F.done(); }
});

test('the head kit\'s OWNER_SETTINGS counts: a key it makes the owner\'s, with a moved default, is refused', () => {
  const F = fleetFixture('drift-head-owner');
  try {
    chore(F, 'kit-headowner', kitEdit('\nconst OWNER_SETTINGS = {\n', '\nconst OWNER_SETTINGS = {\n  stale_after_minutes: \'governance-edit\',\n', '\n  stale_after_minutes: 30,\n', '\n  stale_after_minutes: 31,\n'));
    const r = merge(F, 'kit-headowner', '--approved', ask(F, 'gate-change'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /stale_after_minutes's default changes from 30 to 31, and settings\.md leaves it unset/);
  } finally { F.done(); }
});
