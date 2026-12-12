// The new-key relief's guards (owner-default-new-key.test.mjs has the cases): the relief needs a
// devteam-sync chore whose kit files are the release's, byte for byte, never an --approved answer
// alone (P6); check-pr reads it as merge does (C1, C2); a git grep that fails, rather than finding no
// match, never shows a key as new (N10); a release that reads an owner key settings.md sets in fewer
// places, or swaps a read of it for a new key's, gets none (R1, and R1c where the key isn't set);
// and one that takes such a key out of OWNER_SETTINGS or moves its class gets none (R2, R2b).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { ask, merge, onMain, SCRIPT, SUP, swap } from './lib/kit-1205-owner-default-drift.mjs';
import { addOwnerKey, release } from './lib/owner-default-new-key.mjs';

// the check-pr command, on a chore head, bare or with extra flags
const checkPr = (F, branch, ...extra) => { const body = path.join(F.old, `docs/devteam/run/pr/${branch}.md`); const r = F.run(F.old, ['check-pr', '--head-ref', branch, '--sha', `origin/${branch}`, '--title', `${branch}: x`, '--body-file', body, ...extra], SUP); return { status: r.status, text: `${r.out}\n${r.err}` }; };

test('P6: a devteam-sync chore whose script is not the release\'s gets no relief, even with a kit-class answer', () => {
  // the supervisor's own edit on top of the release: a second new owner key, null by default; the
  // kit files are no longer the release's, so nothing passes as new, whatever --approved says
  const F = fleetFixture('newkey-p6');
  try {
    release(F)((w) => fs.writeFileSync(path.join(w, SCRIPT), swap(swap(fs.readFileSync(path.join(w, SCRIPT), 'utf8'), '\nconst OWNER_SETTINGS = {\n', '\nconst OWNER_SETTINGS = {\n  other_knob: \'governance-edit\',\n'), '\n  fresh_knob: null,\n', '\n  fresh_knob: null,\n  other_knob: null,\n')));
    const r = merge(F, 'devteam-sync-v0.3.0', '--approved', ask(F, 'process-edit'));
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
    assert.match(r.text, /other_knob's default changes from none to null/);
  } finally { F.done(); }
});

test('C1: check-pr reads it as merge does: relief on a verified chore-devteam-sync head, none on another chore head', () => {
  const F = fleetFixture('newkey-checkpr');
  try {
    const sync = release(F);
    sync();
    sync(() => {}, 'kit-newknob');
    const q = ask(F, 'gate-change');
    const s = checkPr(F, 'chore-devteam-sync-v0.3.0', '--approved', q);
    assert.doesNotMatch(s.text, /fresh_knob/, `no owner change on the sync head: ${s.text}`);
    const o = checkPr(F, 'chore-kit-newknob', '--approved', q);
    assert.notEqual(o.status, 0, `refused on the other head: ${o.text}`);
    assert.match(o.text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

test('N10: a git grep that fails (not "no match") never reads the key as new', () => {
  // a git on PATH that fails the base-names-it grep for fresh_knob (exit 128) and runs everything
  // else: the key can't be shown fresh, so the sync is refused as before
  const F = fleetFixture('newkey-grepfail');
  try {
    release(F)();
    const real = process.env.PATH.split(path.delimiter).map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
    const shim = path.join(F.base, 'shim');
    fs.mkdirSync(shim);
    fs.writeFileSync(path.join(shim, 'git'), `#!/bin/sh\ncase " $* " in *" grep -q -w -F -e fresh_knob "*) exit 128;; esac\nexec ${JSON.stringify(real)} "$@"\n`, { mode: 0o755 });
    const r = F.run(F.old, ['merge', '--chore', 'devteam-sync-v0.3.0', '--dry-run'], { ...SUP, PATH: `${shim}${path.delimiter}${process.env.PATH}` });
    const text = `${r.out}\n${r.err}`;
    assert.notEqual(r.status, 0, `refused: ${text}`);
    assert.match(text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

test('C2: check-pr on a chore-devteam-sync head whose script is not the release\'s shows the new key', () => {
  const F = fleetFixture('newkey-checkpr-unverified');
  try {
    release(F)((w) => fs.writeFileSync(path.join(w, SCRIPT), addOwnerKey('other_knob')(fs.readFileSync(path.join(w, SCRIPT), 'utf8'))));
    const s = checkPr(F, 'chore-devteam-sync-v0.3.0', '--approved', ask(F, 'gate-change'));
    assert.notEqual(s.status, 0, `refused: ${s.text}`);
    assert.match(s.text, /fresh_knob's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/);
  } finally { F.done(); }
});

// The kit's one read of alpha, and the release that moves it onto a new key, live_alpha, keeping
// alpha declared (its default and its owner class) so nothing reads as dropped.
const ALPHA_READ = '      on = s?.alpha !== false;\n';
// mode 'rewrite': the read becomes another line reading live_alpha (alpha read in one place fewer);
// mode 'swap': the same line with the name swapped, and another mention of alpha added, so the
// count of its reads stays the same
const moveAlpha = (mode = 'rewrite') => (s) => {
  let t = addOwnerKey('live_alpha')(swap(s, ALPHA_READ, mode === 'swap' ? '      on = s?.live_alpha !== false;\n' : '      on = !(s?.live_alpha === false);\n'));
  if (mode === 'swap') t = swap(t, '\nconst OWNER_SETTINGS = {\n', '\nconst keepAlpha = (s) => s?.alpha;\nconst OWNER_SETTINGS = {\n');
  return t;
};

test('R1: a release that moves the read of an owner key settings.md sets onto a new key is the owner\'s (fewer reads, or a swapped read)', () => {
  for (const mode of ['rewrite', 'swap']) {
    const F = fleetFixture(`newkey-moveread-${mode}`);
    try {
      assert.ok(fs.readFileSync(path.join(F.old, SCRIPT), 'utf8').includes(ALPHA_READ), 'the kit reads alpha on that line');
      const sync = release(F, null, moveAlpha(mode));
      onMain(F, (j) => { j.alpha = false; });
      sync();
      const r = merge(F, 'devteam-sync-v0.3.0');
      assert.notEqual(r.status, 0, `refused (${mode}): ${r.text}`);
      assert.match(r.text, /live_alpha's default changes from none to null, and settings\.md leaves it unset \(governance-edit\)/, mode);
    } finally { F.done(); }
  }
});

test('R1c: the same release where settings.md does not set alpha keeps the relief: only the owner\'s own keys hold it back', () => {
  const F = fleetFixture('newkey-moveread-unset');
  try {
    release(F, null, moveAlpha())();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.equal(r.status, 0, r.text);
    assert.doesNotMatch(r.text, /owner settings|live_alpha/);
  } finally { F.done(); }
});

test('R2: a release that takes an owner key settings.md sets out of OWNER_SETTINGS, keeping its default, is the owner\'s', () => {
  const F = fleetFixture('newkey-deowned');
  try {
    const sync = release(F, null, (s) => addOwnerKey('fresh_knob')(swap(s, " alpha: 'governance-edit',", '')));
    onMain(F, (j) => { j.alpha = false; });
    sync();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /settings\.md sets alpha, which this kit no longer has as an owner setting \(governance-edit\)/);
    assert.match(r.text, /fresh_knob's default changes from none to null/);
  } finally { F.done(); }
});

test('R2b: a release that moves an owner key settings.md sets to another class is the owner\'s', () => {
  const F = fleetFixture('newkey-reclassed');
  try {
    const sync = release(F, null, (s) => addOwnerKey('fresh_knob')(swap(s, " alpha: 'governance-edit',", " alpha: 'gate-change',")));
    onMain(F, (j) => { j.alpha = false; });
    sync();
    const r = merge(F, 'devteam-sync-v0.3.0');
    assert.notEqual(r.status, 0, `refused: ${r.text}`);
    assert.match(r.text, /settings\.md sets alpha, whose owner class this kit changes from governance-edit to gate-change \(governance-edit\)/);
  } finally { F.done(); }
});

