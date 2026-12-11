// The new-key relief's guards on what a sync is (owner-default-new-key.test.mjs has the cases): the
// relief needs a devteam-sync chore whose kit files are the release's, byte for byte, never an
// --approved answer alone (P6); check-pr reads it as merge does (C1); and a git grep that fails,
// rather than finding no match, never shows a key as new (N10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { ask, merge, SCRIPT, SUP, swap } from './lib/kit-1205-owner-default-drift.mjs';
import { release } from './lib/owner-default-new-key.mjs';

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
