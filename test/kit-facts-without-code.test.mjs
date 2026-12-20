// A project whose history holds none of the kit's code (kit-1751): the kit runs from the gitignored
// docs/devteam/.kit/, and main tracks the launcher and the pin. Two facts the kit used to read from its own
// code in the project's git still hold there: when a merge finding began (the landing that first pinned a
// release with the check), and an owner setting's default that a release changes (read from the pinned
// releases' tags in upstream_repo). In the package the kit runs from .kit/ as the launcher runs it. The single
// file at the source refuses to run inside another checkout, so there it runs from a folder in no repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kit, write } from './lib/kit.mjs';
import { ask as askWith, chore, editSettings, onMain } from './lib/kit-1205-owner-default-drift.mjs';
import { kitCode } from './lib/kit-line.mjs';
import { SCRIPTS, LAUNCHER, LAUNCHER2, pin, project, failing, noCode, releases, copyCode, merge, MOVED, ownKit, asked, FAKE } from './lib/kit-1751-facts.mjs';
import { cliRead } from './lib/cli-source.mjs';

// a branch of one commit made `made` hours ago, merged by hand `landed` hours ago, with no merge act; its finding
const byHand = (P, branch, made, landed, edit = null) => {
  P.at(made, 'checkout', '-qb', branch);
  if (edit) { edit(P.old); P.at(made, 'add', '-A'); }
  P.at(made, 'commit', '-q', '--allow-empty', '-m', branch);
  P.at(made, 'checkout', '-q', 'main');
  P.at(landed, 'merge', '-q', '--no-ff', '-m', `by hand: ${branch}`, branch);
  return `merged-without-merge home:${P.at(landed, 'rev-parse', 'HEAD').slice(0, 12)}`;
};
const found = (P) => { P.push(); return JSON.parse(P.ok(P.old, ['metrics', '--json'])).findings.filter((f) => ['merged-without-merge', 'merged-out-of-order'].includes(f.kind)).map((f) => `${f.kind} ${f.subject}`).sort(); };

test('A1: the landing that first pins a release with the check is its start date: a merge after it is judged, one before it is not', () => {
  const P = project('facts-date');
  try {
    byHand(P, 'before', 8, 8);
    // made 7 hours ago, landed 4 hours ago: a merge between the two was made before this kit was on main
    P.at(7, 'checkout', '-qb', 'sync');
    pin(P.old, '1.0.0');
    P.at(7, 'add', '-A');
    P.at(7, 'commit', '-qm', 'pin');
    P.at(7, 'checkout', '-q', 'main');
    byHand(P, 'between', 6, 6);
    P.at(4, 'merge', '-q', '--no-ff', '-m', 'sync', 'sync');
    const landing = `merged-without-merge home:${P.at(4, 'rev-parse', 'HEAD').slice(0, 12)}`;
    const after = byHand(P, 'after', 3, 3);
    // git's own settings for how a log shows a merge, or a file, don't reach the read of the pins
    P.g(['config', 'log.diffMerges', 'off'], P.old);
    fs.appendFileSync(path.join(P.old, '.git/info/attributes'), 'package.json -diff\n');
    // a later release keeps the date
    const next = byHand(P, 'next', 2, 2, (d) => pin(d, '1.1.0'));
    noCode(P);
    assert.deepEqual(found(P), [landing, after, next].sort());
  } finally { P.done(); }
});

test('A2: a release from before the check gives no start date; the first one with it does', () => {
  const P = project('facts-older');
  try {
    pin(P.old, '0.19.9');
    P.at(8, 'add', '-A');
    P.at(8, 'commit', '-qm', 'pin 0.19.9');
    byHand(P, 'before', 7, 7);
    assert.deepEqual(found(P), ['merged-without-merge start-date']);
    // 0.100.0 is after 0.20.1 as a version, not as text
    const landing = byHand(P, 'sync', 6, 6, (d) => pin(d, '0.100.0'));
    const after = byHand(P, 'after', 5, 5);
    assert.deepEqual(found(P), [landing, after].sort());
  } finally { P.done(); }
});

test('A3: a pin in main\'s first commit is read too, and an answer kept by a kit that read no pins is not reused', () => {
  const P = project('facts-kept', { rootPin: '1.0.0' });
  try {
    const cache = () => { const d = path.join(P.old, 'docs/devteam/run/cache'); return fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, f)).filter((f) => fs.statSync(f).isFile() && cliRead(fs.readFileSync, fs, f, 'utf8').includes('merged-without-merge')); };
    P.g(['config', 'log.showRoot', 'false'], P.old);
    const after = byHand(P, 'after', 6, 6);
    assert.deepEqual(found(P), [after]);
    const kept = cache();
    assert.ok(kept.length, 'the date is kept');
    // as that kit kept it: its key, with no date
    for (const f of kept) {
      const j = JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8'));
      const old = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => (/^u\d*\0/.test(k) ? [k.split('\0').slice(0, 6).join('\0').replace(/^u\d*/, 'u'), null] : [k, v && typeof v === 'object' && !Array.isArray(v) ? old(v) : v])));
      fs.writeFileSync(f, JSON.stringify(old(j)));
    }
    assert.deepEqual(found(P), [after]);
  } finally { P.done(); }
});

test('A4: every check upgradeAt is asked about names the first release that has it', () => {
  const code = kitCode(kit).map((f) => cliRead(fs.readFileSync, fs, path.join(kit, f), 'utf8')).join('\n');
  const first = /const first = \{(.*)\}\[token\];/.exec(code)?.[1] ?? '';
  const asked = [...new Set([...code.matchAll(/\bupgradeAt\(('[^']+'|[A-Z][A-Z_]+)\)/g)].map((m) => m[1]))];
  assert.ok(asked.length >= 3, `found its callers: ${asked.join(', ')}`);
  const has = (t) => first.includes(t.startsWith("'") ? `${t}: '` : `[${t}]: '`);
  assert.deepEqual(asked.filter((t) => !has(t)), [], 'give each one its release in upgradeAt');
});

test('A5: a push to main is judged from the first release with that check, and a read of the pins that fails is not kept', () => {
  const P = project('facts-push');
  try {
    const direct = (h, name, edit = () => {}) => { edit(P.old); P.at(h, 'add', '-A'); P.at(h, 'commit', '-q', '--allow-empty', '-m', name); return `merged-without-merge home:${P.at(h, 'rev-parse', 'HEAD').slice(0, 12)}`; };
    direct(8, 'pin 0.115.0', (d) => pin(d, '0.115.0'));
    direct(7, 'pushed before');
    direct(6, 'pin 0.116.0', (d) => pin(d, '0.116.0'));
    const after = direct(5, 'pushed after');
    failing(P, '*log.diffMerges=separate*', () => assert.ok(!found(P).includes(after), 'the pins were not read'));
    assert.deepEqual(found(P), [after]);
  } finally { P.done(); }
});

test('A6: the kit\'s code in main\'s first commit is found whatever log.showRoot says, before any pin is read', () => {
  const P = project('facts-root', { code: true });
  try {
    P.g(['config', 'log.showRoot', 'false'], P.old);
    const before = byHand(P, 'before', 8, 8);
    const landing = byHand(P, 'sync', 6, 6, (d) => pin(d, '1.0.0', 1));
    const after = byHand(P, 'after', 5, 5);
    assert.deepEqual(found(P), [before, landing, after].sort());
  } finally { P.done(); }
});

test('B1: a sync that only moves the pin to a release with another owner default needs the owner\'s answer', () => {
  const P = project('facts-owner');
  try {
    const R = releases(P);
    R.sync('1.2.0');
    assert.match(merge(P, 'devteam-sync-v1.2.0'), MOVED);
    assert.match(merge(P, 'devteam-sync-v1.2.0', '--approved', askWith(P, 'gate-change')), /changing alpha's default changes from true to false, and settings\.md leaves it unset \(governance-edit\) needs an answered/);
    // the owner's answer of its class settles it; what is left is the pin, which this test's npm can't check
    const ok = merge(P, 'devteam-sync-v1.2.0', '--approved', askWith(P, 'governance-edit'));
    assert.match(ok, /can't verify the layout-2 pin/);
    assert.doesNotMatch(ok, /alpha/);
    // a release that moves no owner default asks nothing
    R.sync('1.1.0');
    const same = merge(P, 'devteam-sync-v1.1.0');
    assert.match(same, /can't verify the layout-2 pin/);
    assert.doesNotMatch(same, /owner settings|does not read/);
    assert.equal(P.g(['for-each-ref', 'refs/devteam-pin'], P.old), '', 'no fetched ref is left');
  } finally { P.done(); }
});

test('B2: a pinned release that can\'t be read is the owner\'s to answer, and is named; the PR\'s own upstream_repo is never read', () => {
  const P = project('facts-unread');
  try {
    const R = releases(P);
    R.sync('1.3.0');
    assert.match(merge(P, 'devteam-sync-v1.3.0'), /changes owner settings: SETTINGS_DEFAULTS in docs\/devteam\/scripts\/ does not read at the head's pinned release v1\.3\.0 as literal data/);
    // a copy of the code beside the launcher isn't read in its place
    chore(P, 'copy-beside', (w) => { copyCode(P, w); pin(w, '1.3.0'); editSettings(w, (j) => { j.upstream_base = 'v1.3.0'; }); });
    assert.match(merge(P, 'copy-beside'), /does not read at the head's pinned release v1\.3\.0/);
    // a repository only the PR names has that release
    const fork = path.join(P.base, 'fork');
    P.g(['clone', '-q', R.up, fork], P.base);
    P.g(['tag', 'v1.3.0', 'v1.0.0'], fork);
    P.g(['push', '-q', 'origin', '--delete', 'chore-devteam-sync-v1.3.0'], P.old);
    P.g(['branch', '-qD', 'chore-devteam-sync-v1.3.0'], P.old);
    R.sync('1.3.0', (j) => { j.upstream_repo = fork; });
    assert.match(merge(P, 'devteam-sync-v1.3.0'), /does not read at the head's pinned release v1\.3\.0/);
  } finally { P.done(); }
});

test('B3: the sync that stops copying the code compares the copied kit with the pinned release', () => {
  const P = project('facts-stop');
  try {
    const R = releases(P);
    // main as it is before R: the code copied, and a layout-1 pin beside it, which nothing runs
    copyCode(P, P.old);
    pin(P.old, '1.0.0', 1);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'devteam-sync-v1.2.0', (w) => {
      fs.rmSync(path.join(w, SCRIPTS), { recursive: true });
      write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER);
      pin(w, '1.2.0');
      editSettings(w, (j) => { j.upstream_base = 'v1.2.0'; });
    });
    assert.match(merge(P, 'devteam-sync-v1.2.0'), MOVED);
  } finally { P.done(); }
});

test('B4: a branch behind main that changes only the pin is judged on the pin it lands', () => {
  const P = project('facts-behind');
  try {
    const R = releases(P);
    onMain(P, (j) => { j.upstream_base = 'v1.2.0'; });
    chore(P, 'pin', (w) => pin(w, '1.2.0'));
    write(path.join(P.old, 'later.txt'), 'main moved on\n');
    P.g(['add', 'later.txt'], P.old);
    P.g(['commit', '-qm', 'later'], P.old);
    P.push();
    assert.match(merge(P, 'pin'), MOVED);
    assert.ok(R.up);
  } finally { P.done(); }
});

test('B5: with a layout-2 pin the release it names is what runs, whatever code is copied beside the launcher', () => {
  const P = project('facts-beside');
  try {
    const R = releases(P);
    // only the branch holds a copy, its release's own, whose launcher is a later one
    chore(P, 'devteam-sync-v1.2.1', (w) => {
      R.copy('v1.2.1', w);
      pin(w, '1.2.1');
      editSettings(w, (j) => { j.upstream_base = 'v1.2.1'; });
    });
    assert.match(merge(P, 'devteam-sync-v1.2.1'), MOVED);
    // a later launcher with no owner default moved asks nothing about settings
    chore(P, 'devteam-sync-v1.1.1', (w) => {
      write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER2);
      pin(w, '1.1.1');
      editSettings(w, (j) => { j.upstream_base = 'v1.1.1'; });
    });
    const later = merge(P, 'devteam-sync-v1.1.1');
    assert.match(later, /can't verify the layout-2 pin/);
    assert.doesNotMatch(later, /owner settings|does not read|isn't the launcher/);
    // main holds the copy too, and the branch moves only the pin
    copyCode(P, P.old);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'pin-only', (w) => { pin(w, '1.2.0'); editSettings(w, (j) => { j.upstream_base = 'v1.2.0'; }); });
    assert.match(merge(P, 'pin-only'), MOVED);
    assert.ok(R.up);
  } finally { P.done(); }
});

test('B6: a pinned release that drops an owner setting settings.md sets needs the owner\'s answer', () => {
  const P = project('facts-dropped');
  try {
    const R = releases(P);
    onMain(P, (j) => { j.alpha = true; });
    R.sync('1.4.0');
    assert.match(merge(P, 'devteam-sync-v1.4.0'), /settings\.md sets alpha, which this kit no longer has as an owner setting/);
  } finally { P.done(); }
});

test('B7: a script marked as the launcher that isn\'t its pinned release\'s needs the owner\'s answer, the pin unmoved', () => {
  const P = project('facts-marked');
  try {
    releases(P);
    // main holds the launcher and a layout-2 pin; the whole kit takes the launcher's place
    chore(P, 'fix-whole', (w) => ownKit(P, w));
    asked(P, 'fix-whole', FAKE());
    // or a script that loads the kit from another file
    const loads = (w, text = '', mark = '// devteam-launcher: kit-package@1\n') => {
      ownKit(P, w, { mark: false });
      const d = path.join(w, SCRIPTS);
      fs.renameSync(path.join(d, 'devteam.mjs'), path.join(d, 'kit2.mjs'));
      fs.appendFileSync(path.join(d, 'kit2.mjs'), text);
      write(path.join(d, 'devteam.mjs'), `#!/usr/bin/env node\n${mark}import './kit2.mjs';\n`);
    };
    chore(P, 'fix-loads', (w) => loads(w));
    asked(P, 'fix-loads', FAKE());
    // or it comes with a pin that moves to a release with no owner default changed
    chore(P, 'devteam-sync-v1.1.0', (w) => { loads(w); pin(w, '1.1.0'); editSettings(w, (j) => { j.upstream_base = 'v1.1.0'; }); });
    asked(P, 'devteam-sync-v1.1.0', FAKE('1.1.0'));
    // with such a script on main, unmarked, a change to what it loads is asked about too
    loads(P.old, '', '');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'a script of its own on main'], P.old);
    P.push();
    chore(P, 'fix-beside', (w) => loads(w, '// changed\n', ''));
    asked(P, 'fix-beside', FAKE());
  } finally { P.done(); }
});

test('B9: a git read that fails asks the owner: it is never nothing there, or nothing changed', () => {
  const P = project('facts-failing');
  try {
    releases(P);
    chore(P, 'fix-whole', (w) => ownKit(P, w, { mark: false }));
    // the release's own copy, beside its launcher: with no read failing, nothing here is the owner's
    chore(P, 'copy-exact', (w) => copyCode(P, w));
    for (const [call, pattern, slug = 'fix-whole'] of [
      ['diff', '"diff --ignore-submodules=none --name-only "*"-- :(top)docs/devteam/scripts"'],
      ['ls-tree', '"ls-tree --full-tree "*"-- docs/devteam/scripts/devteam.mjs"'],
      ['ls-tree', '"ls-tree --full-tree --name-only "*"-- docs/devteam/package.json"'],
      ['ls-tree', '"ls-tree --full-tree --name-only "*"/settings.md"'],
      ['grep', '"grep -h -E "*'],
      ['ls-tree', '"ls-tree -z --full-tree --name-only "*"-- docs/devteam/scripts/"', 'copy-exact'],
      ['ls-tree', '"ls-tree -r -z --full-tree "*"-- docs/devteam/scripts/"', 'copy-exact'],
    ]) failing(P, pattern, () => asked(P, slug, `git [a-z, -]*${call}[a-z, -]* failed while reading the owner's settings`));
  } finally { P.done(); }
});
