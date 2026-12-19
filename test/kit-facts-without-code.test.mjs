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
import { fleetFixture, kit, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { ask as askWith, chore, editSettings, onMain } from './lib/kit-1205-owner-default-drift.mjs';
import { editKit, kitCode, kitEntry, singleScript } from './lib/kit-line.mjs';

const NAME = '@sanctuarycomputer/devteam';
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const SCRIPTS = 'docs/devteam/scripts';
const PIN = 'docs/devteam/package.json';
const LAUNCHER = '#!/usr/bin/env node\n// devteam-launcher: kit-package@1\nprocess.exit(97);\n';
// a later release's launcher
const LAUNCHER2 = LAUNCHER.replace('kit-package@1', 'kit-package@2');
const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

// the pin pair of a version, as package pin writes it
const pin = (dir, version, layout = 2) => {
  const dependencies = { [NAME]: version };
  const text = (o) => `${JSON.stringify(o, null, 2)}\n`;
  write(path.join(dir, PIN), text({ name: 'devteam-instance', private: true, dependencies, devteam: { layout } }));
  write(path.join(dir, 'docs/devteam/package-lock.json'), text({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${NAME}`]: { version, resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${version}.tgz`, integrity: `sha512-${'A'.repeat(86)}==` } } }));
};

// A project of one root commit on main that tracks the launcher and no other script (code: the kit's, copied);
// run() runs the kit under test from outside its history. at(h, …) is git with its commit dated h hours ago.
function project(name, { rootPin = null, code = false } = {}) {
  const F = fleetFixture(name);
  const at = (h, ...args) => {
    const keep = { ...process.env };
    Object.assign(process.env, { GIT_COMMITTER_DATE: ago(h), GIT_AUTHOR_DATE: ago(h) });
    try { return F.g(args, F.old); } finally { for (const k of ['GIT_COMMITTER_DATE', 'GIT_AUTHOR_DATE']) if (k in keep) process.env[k] = keep[k]; else delete process.env[k]; }
  };
  const packaged = fs.existsSync(path.join(kit, 'scripts/cli.mjs'));
  const inst = path.join(packaged ? path.join(F.old, 'docs/devteam/.kit') : F.base, '9.9.9-000000000000/node_modules', NAME, 'docs/devteam');
  fs.cpSync(kit, inst, { recursive: true, filter: (p) => !/[\\/](project|run|\.kit)([\\/]|$)/.test(p.slice(kit.length)) });
  fs.rmSync(path.join(F.old, SCRIPTS), { recursive: true });
  write(path.join(F.old, SCRIPTS, 'devteam.mjs'), LAUNCHER);
  if (rootPin) pin(F.old, rootPin);
  if (code) copyCode({ inst }, F.old);
  at(9, 'checkout', '-q', '--orphan', 'fresh');
  at(9, 'add', '-A');
  at(9, 'commit', '-qm', 'the project, with none of the kit\'s code');
  at(9, 'branch', '-qM', 'main');
  at(9, 'push', '-qf', 'origin', 'main');
  // an npm too old to check a pin: merge refuses the pin at once, with no registry asked, and says the rest too
  write(path.join(F.base, 'bin/npm'), '#!/bin/sh\necho 8.0.0\n');
  fs.chmodSync(path.join(F.base, 'bin/npm'), 0o755);
  const entry = kitEntry(inst);
  F.run = (cwd, args, role = {}) => { const r = runNode(entry, args, { cold: true, cwd, env: F.env({ ...(packaged ? { DEVTEAM_LAUNCHED: entry } : { DEVTEAM_OWN_KIT: '1', DEVTEAM_HOME: F.old }), PATH: `${path.join(F.base, 'bin')}${path.delimiter}${process.env.PATH}`, ...role }) }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
  F.ok = (cwd, args, role) => { const r = F.run(cwd, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const push = () => F.g(['push', '-q', 'origin', 'main'], F.old);
  return { ...F, at, inst, push };
}
// runs fn with a git that fails the calls a shell pattern names
const failing = (P, pattern, fn) => {
  const shim = path.join(P.base, 'bin/git');
  write(shim, `#!/bin/sh\ncase "$*" in ${pattern}) exit 128;; esac\nPATH="\${PATH#*:}" exec git "$@"\n`);
  fs.chmodSync(shim, 0o755);
  try { return fn(); } finally { fs.rmSync(shim); }
};
// main's history names none of the kit's code
const noCode = (P) => assert.deepEqual(P.g(['log', '--format=', '--name-only', 'main', '--', SCRIPTS], P.old).split('\n').filter(Boolean).filter((f, i, l) => l.indexOf(f) === i), [`${SCRIPTS}/devteam.mjs`]);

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
    const cache = () => { const d = path.join(P.old, 'docs/devteam/run/cache'); return fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, f)).filter((f) => fs.statSync(f).isFile() && fs.readFileSync(f, 'utf8').includes('merged-without-merge')); };
    P.g(['config', 'log.showRoot', 'false'], P.old);
    const after = byHand(P, 'after', 6, 6);
    assert.deepEqual(found(P), [after]);
    const kept = cache();
    assert.ok(kept.length, 'the date is kept');
    // as that kit kept it: its key, with no date
    for (const f of kept) {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      const old = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => (/^u\d*\0/.test(k) ? [k.split('\0').slice(0, 6).join('\0').replace(/^u\d*/, 'u'), null] : [k, v && typeof v === 'object' && !Array.isArray(v) ? old(v) : v])));
      fs.writeFileSync(f, JSON.stringify(old(j)));
    }
    assert.deepEqual(found(P), [after]);
  } finally { P.done(); }
});

test('A4: every check upgradeAt is asked about names the first release that has it', () => {
  const code = kitCode(kit).map((f) => fs.readFileSync(path.join(kit, f), 'utf8')).join('\n');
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

// An upstream of releases of this kit: v1.0.0 as the instance runs it, v1.1.0 moving a default that is the
// supervisor's, v1.2.0 also the owner's alpha, v1.4.0 with alpha no longer the owner's. v1.1.1 and v1.2.1 are
// v1.1.0 and v1.2.0 with a later launcher. main pins v1.0.0 and leaves alpha unset.
function releases(P) {
  const up = path.join(P.base, 'upstream');
  const g = (...args) => P.g(args, up);
  fs.mkdirSync(up);
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t');
  g('config', 'user.name', 't');
  const K = path.join(up, 'docs/devteam');
  copyCode(P, up);
  const release = (tag) => { g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', tag); g('tag', tag); };
  release('v1.0.0');
  editKit(K, '\n  stale_after_minutes: 30,\n', '\n  stale_after_minutes: 31,\n');
  release('v1.1.0');
  editKit(K, '\n  alpha: true,\n', '\n  alpha: false,\n');
  release('v1.2.0');
  editKit(K, " alpha: 'governance-edit',", '');
  release('v1.4.0');
  for (const [from, tag] of [['v1.1.0', 'v1.1.1'], ['v1.2.0', 'v1.2.1']]) {
    g('checkout', '-q', from);
    write(path.join(K, 'scripts/devteam.mjs'), LAUNCHER2);
    release(tag);
  }
  pin(P.old, '1.0.0');
  P.g(['add', '-A'], P.old);
  onMain(P, (j) => { j.upstream_repo = up; j.upstream_base = 'v1.0.0'; j.upstream_sync = 'adopt'; delete j.alpha; });
  noCode(P);
  return { up, g, copy: (tag, w) => { g('checkout', '-q', tag); fs.rmSync(path.join(w, SCRIPTS), { recursive: true, force: true }); fs.cpSync(path.join(up, SCRIPTS), path.join(w, SCRIPTS), { recursive: true }); }, sync: (v, edit = () => {}) => chore(P, `devteam-sync-v${v}`, (w) => { pin(w, v); editSettings(w, (j) => { j.upstream_base = `v${v}`; edit(j); }); }) };
}
// the kit's code copied into a checkout beside the launcher (at the source, the single file stands as cli.mjs)
const copyCode = (P, dir) => {
  const to = path.join(dir, SCRIPTS);
  fs.cpSync(path.join(P.inst, 'scripts'), to, { recursive: true });
  if (!fs.existsSync(path.join(to, 'cli.mjs'))) fs.renameSync(path.join(to, 'devteam.mjs'), path.join(to, 'cli.mjs'));
  write(path.join(to, 'devteam.mjs'), LAUNCHER);
};
const merge = (P, slug, ...extra) => { const r = P.run(P.old, ['merge', '--chore', slug, '--dry-run', ...extra], SUP); return `${r.out}\n${r.err}`; };
const MOVED = /changes owner settings: alpha's default changes from true to false, and settings\.md leaves it unset \(governance-edit\); the owner's answer is needed/;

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

// the kit under test with alpha's default moved, written into a checkout as devteam.mjs (the single file, or the
// script that starts the package's) and marked as the launcher on its second line; returns the script that holds it
const ownKit = (P, dir, { mark = true, move = true } = {}) => {
  const K = path.join(dir, 'docs/devteam'), f = path.join(K, 'scripts/devteam.mjs');
  fs.rmSync(path.join(K, 'scripts'), { recursive: true });
  fs.cpSync(path.join(P.inst, 'scripts'), path.join(K, 'scripts'), { recursive: true });
  singleScript(K);
  const holds = path.resolve(K, editKit(K, '\n  alpha: true,\n', move ? '\n  alpha: false,\n' : '\n  alpha: true, // as released\n'));
  if (mark) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('\n', '\n// devteam-launcher: kit-package@1\n'));
  return holds;
};
// merge refuses the chore, whose files a gate-change answer covers, until a governance-edit answer covers this
const asked = (P, slug, what) => {
  P.q ??= askWith(P, 'gate-change');
  const out = merge(P, slug, '--approved', P.q);
  assert.match(out, new RegExp(`${what}.* needs an answered`));
  assert.doesNotMatch(out, /would merge/);
};
const FAKE = (v = '1.0.0') => `devteam\\.mjs at the head isn't the launcher of its pinned release v${v.replaceAll('.', '\\.')}`;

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

test('B8: marking the copied kit as the launcher doesn\'t hide an owner default it moves', () => {
  const P = project('facts-copied');
  try {
    releases(P);
    // main holds the kit's code, copied, and a layout-1 pin
    ownKit(P, P.old, { mark: false, move: false });
    pin(P.old, '1.0.0', 1);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'fix-marked', (w) => ownKit(P, w));
    asked(P, 'fix-marked', "alpha's default changes from true to false");
    // nor does a kit bigger than git's output may be
    chore(P, 'fix-big', (w) => fs.appendFileSync(ownKit(P, w, { mark: false }), `//${' '.repeat(65 * 1024 * 1024)}\n`));
    asked(P, 'fix-big', 'git show failed while reading the owner\'s settings');
    // whether a side holds a kit at all is a read that can fail too
    chore(P, 'fix-moved', (w) => ownKit(P, w, { mark: false }));
    failing(P, '"ls-tree -r --full-tree --name-only "*"-- docs/devteam/scripts/"', () => asked(P, 'fix-moved', 'git ls-tree failed while reading the owner\'s settings'));
  } finally { P.done(); }
});

test('B9: a git read that fails asks the owner: it is never nothing there, or nothing changed', () => {
  const P = project('facts-failing');
  try {
    releases(P);
    chore(P, 'fix-whole', (w) => ownKit(P, w, { mark: false }));
    for (const [call, pattern] of [
      ['diff', '"diff --ignore-submodules=none --name-only "*"-- :(top)docs/devteam/scripts"'],
      ['ls-tree', '"ls-tree --full-tree "*"-- docs/devteam/scripts/devteam.mjs"'],
      ['ls-tree', '"ls-tree --full-tree --name-only "*"-- docs/devteam/package.json"'],
      ['ls-tree', '"ls-tree --full-tree --name-only "*"/settings.md"'],
      ['grep', '"grep -h -E "*'],
    ]) failing(P, pattern, () => asked(P, 'fix-whole', `git [a-z, -]*${call}[a-z, -]* failed while reading the owner's settings`));
  } finally { P.done(); }
});

test('B10: the pin decides what a side runs, never a line or a layout the PR writes', () => {
  const P = project('facts-unmarked');
  try {
    releases(P);
    const at = (w, ...p) => path.join(w, SCRIPTS, ...p);
    // the launcher with its marker altered by one space: it still runs the pinned release
    const ALTERED = LAUNCHER.replace('launcher: ', 'launcher:');
    const to = (w, v, layout) => { pin(w, v, layout); editSettings(w, (j) => { j.upstream_base = `v${v}`; }); };
    // an edited kit outside scripts/ that an unmarked script loads, with an unedited copy in scripts/ to be read
    const decoy = (w) => {
      ownKit(P, w, { mark: false });
      fs.renameSync(at(w), path.join(w, 'docs/devteam/kit2'));
      copyCode(P, w);
      write(at(w, 'devteam.mjs'), "#!/usr/bin/env node\nimport '../kit2/devteam.mjs';\n");
    };
    // each is tried before any fails, so a red run names them all
    const open = [];
    const asks = (slug, what) => { try { asked(P, slug, what); } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; open.push(slug); } };
    // main holds only the launcher
    chore(P, 'decoy', decoy);
    asks('decoy', FAKE());
    chore(P, 'decoy-renamed', (w) => { decoy(w); fs.renameSync(at(w, 'cli.mjs'), at(w, 'decoy.mjs')); });
    asks('decoy-renamed', FAKE());
    // the launcher as it is, and beside it a loader of an edited kit whose name differs from it only in case
    const twin = (name) => (w) => {
      ownKit(P, w, { mark: false });
      fs.renameSync(at(w), path.join(w, 'docs/devteam/kit2'));
      fs.mkdirSync(at(w));
      write(at(w, 'devteam.mjs'), LAUNCHER);
      write(at(w, name), "import '../kit2/devteam.mjs';\n");
    };
    const TWIN = "at the head differs from the launcher's name only in case";
    chore(P, 'twin', twin('DEVTEAM.mjs'));
    asks('twin', `DEVTEAM\\.mjs ${TWIN}`);
    chore(P, 'twin-extension', twin('devteam.MJS'));
    asks('twin-extension', `devteam\\.MJS ${TWIN}`);
    // a long s is an s in another case too
    chore(P, 'twin-long-s', twin('devteam.mj\u017f'));
    asks('twin-long-s', TWIN);
    chore(P, 'twin-behind', twin('devteam.MJS'));
    write(path.join(P.old, 'later.txt'), 'main moved on\n');
    P.g(['add', 'later.txt'], P.old);
    P.g(['commit', '-qm', 'later'], P.old);
    P.push();
    asks('twin-behind', `devteam\\.MJS ${TWIN}`);
    // a submodule in that place, where main's .gitmodules says git diff leaves its changes out
    write(path.join(P.old, '.gitmodules'), '[submodule "kit2"]\n\tpath = docs/devteam/scripts/devteam.MJS\n\turl = ./kit2\n\tignore = all\n');
    P.g(['add', '.gitmodules'], P.old);
    P.g(['commit', '-qm', 'a submodule to come'], P.old);
    P.push();
    chore(P, 'twin-submodule', (w) => {
      fs.mkdirSync(at(w, 'devteam.MJS'));
      P.g(['init', '-q'], at(w, 'devteam.MJS'));
      P.g(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'kit2'], at(w, 'devteam.MJS'));
    });
    assert.match(P.g(['ls-tree', 'origin/chore-twin-submodule', `${SCRIPTS}/`], P.old), /^160000 commit .*devteam\.MJS$/m, 'the PR adds a submodule');
    asks('twin-submodule', `devteam\\.MJS ${TWIN}`);
    chore(P, 'altered', (w) => { copyCode(P, w); write(at(w, 'devteam.mjs'), ALTERED); to(w, '1.2.0'); });
    asks('altered', FAKE('1.2.0'));
    chore(P, 'layout-1', (w) => { decoy(w); pin(w, '1.0.0', 1); });
    asks('layout-1', 'docs/devteam/package\\.json at the head no longer pins a layout-2 release');
    chore(P, 'no-pin', (w) => { decoy(w); fs.rmSync(path.join(w, PIN)); });
    asks('no-pin', 'docs/devteam/package\\.json at the head no longer pins a layout-2 release');
    // main holds the code copied beside the launcher, as the first sync to a package leaves it
    copyCode(P, P.old);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'altered-beside', (w) => { write(at(w, 'devteam.mjs'), ALTERED); to(w, '1.2.0'); });
    asks('altered-beside', FAKE('1.2.0'));
    chore(P, 'link-beside', (w) => { fs.renameSync(at(w, 'devteam.mjs'), at(w, 'launcher.mjs')); fs.symlinkSync('launcher.mjs', at(w, 'devteam.mjs')); to(w, '1.2.0'); });
    asks('link-beside', FAKE('1.2.0'));
    assert.deepEqual(open, [], 'each asks the owner, and says why');
  } finally { P.done(); }
});

test('B11: a main that pins layout 2 before it has the launcher is read at its own code', () => {
  const P = project('facts-ahead');
  try {
    const R = releases(P);
    copyCode(P, P.old);
    write(path.join(P.old, SCRIPTS, 'devteam.mjs'), "#!/usr/bin/env node\nimport './cli.mjs';\n");
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied, with the next pin'], P.old);
    P.push();
    const launch = (w) => write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER);
    // the sync that brings the launcher asks nothing when no owner default moves, and asks when one does
    chore(P, 'launcher', launch);
    P.q = askWith(P, 'gate-change');
    assert.match(merge(P, 'launcher', '--approved', P.q), /would merge/);
    chore(P, 'launcher-moved', (w) => { launch(w); pin(w, '1.2.0'); editSettings(w, (j) => { j.upstream_base = 'v1.2.0'; }); });
    assert.match(merge(P, 'launcher-moved'), MOVED);
    // the release main pins already is the one that moves it
    const land = (msg) => { P.g(['add', '-A'], P.old); P.g(['commit', '-qm', msg], P.old); P.push(); };
    pin(P.old, '1.2.0');
    land('main pins v1.2.0, and still runs the copied v1.0.0');
    chore(P, 'launcher-only', launch);
    assert.match(merge(P, 'launcher-only'), MOVED);
    // another release's launcher runs the pinned release, not the code beside it
    write(path.join(P.old, SCRIPTS, 'devteam.mjs'), LAUNCHER);
    pin(P.old, '1.2.1');
    land('main pins v1.2.1, with an older launcher');
    chore(P, 'from-older', (w) => { write(path.join(w, SCRIPTS, 'devteam.mjs'), LAUNCHER2); pin(w, '1.1.1'); editSettings(w, (j) => { j.upstream_base = 'v1.1.1'; }); });
    asked(P, 'from-older', FAKE('1.2.1').replace('at the head', 'at the base'));
    // a main whose script can't be read, or isn't a regular file, is not guessed at
    const own = path.join(P.old, SCRIPTS);
    fs.renameSync(path.join(own, 'devteam.mjs'), path.join(own, 'start.mjs'));
    fs.symlinkSync('start.mjs', path.join(own, 'devteam.mjs'));
    land('a link');
    chore(P, 'from-link', (w) => { fs.rmSync(path.join(w, SCRIPTS, 'devteam.mjs')); launch(w); pin(w, '1.1.0'); editSettings(w, (j) => { j.upstream_base = 'v1.1.0'; }); });
    asked(P, 'from-link', FAKE('1.2.1').replace('at the head', 'at the base'));
    fs.rmSync(own, { recursive: true });
    write(path.join(own, 'devteam.mjs'), "#!/usr/bin/env node\nimport '../elsewhere.mjs';\n");
    pin(P.old, '1.2.0');
    land('a script that declares nothing');
    chore(P, 'from-unread', launch);
    asked(P, 'from-unread', 'SETTINGS_DEFAULTS in docs/devteam/scripts/ does not read at the base as literal data');
    assert.ok(R.up);
  } finally { P.done(); }
});

test('B12: the copy of the kit beside the launcher, which still runs in places, is the pinned release\'s where a PR adds or changes it', () => {
  const P = project('facts-copy');
  try {
    const R = releases(P);
    const at = (w, ...p) => path.join(w, SCRIPTS, ...p);
    const edit = (w) => editKit(path.join(w, 'docs/devteam'), '\n  alpha: true,\n', '\n  alpha: false,\n');
    const NOT = (f) => `docs/devteam/scripts/${f} at the head isn't its pinned release v1\\.0\\.0's`;
    const EDITED = '(cli|lib/[a-z-]+)\\.mjs'; // where the kit declares alpha: the single file, or its module
    // each is tried before any fails, so a red run names them all
    const open = [];
    const asks = (slug, what) => { try { asked(P, slug, what); } catch (e) { if (e.code !== 'ERR_ASSERTION') throw e; open.push(slug); } };
    const free = (slug) => { const out = merge(P, slug, '--approved', P.q); if (/owner settings|governance-edit/.test(out)) open.push(`${slug} asks`); return out; };
    // main holds only the launcher
    chore(P, 'copy-edited', (w) => { copyCode(P, w); edit(w); });
    asks('copy-edited', NOT(EDITED));
    chore(P, 'cli-alone', (w) => write(at(w, 'cli.mjs'), "import '../../../kit2.mjs';\n"));
    asks('cli-alone', NOT('cli\\.mjs'));
    chore(P, 'cli-case', (w) => write(at(w, 'CLI.MJS'), "import '../../../kit2.mjs';\n"));
    asks('cli-case', NOT('CLI\\.MJS'));
    chore(P, 'copy-exact', (w) => copyCode(P, w));
    assert.match(free('copy-exact'), /would merge/);
    // main holds the release's copy
    copyCode(P, P.old);
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'the kit, copied'], P.old);
    P.push();
    chore(P, 'beside-edited', edit);
    asks('beside-edited', NOT(EDITED));
    chore(P, 'beside-lib', (w) => write(at(w, 'lib/more.mjs'), '// not the release\'s\n'));
    asks('beside-lib', NOT('lib/more\\.mjs'));
    // a sync that copies its release asks nothing, nor does one that only moves the pin and leaves the old copy
    const to = (w, v) => { pin(w, v); editSettings(w, (j) => { j.upstream_base = `v${v}`; }); };
    chore(P, 'devteam-sync-v1.1.0', (w) => { R.copy('v1.1.0', w); to(w, '1.1.0'); });
    assert.match(free('devteam-sync-v1.1.0'), /can't verify the layout-2 pin/);
    chore(P, 'pin-only', (w) => to(w, '1.1.0'));
    assert.match(free('pin-only'), /can't verify the layout-2 pin/);
    // some of the copy taken away leaves a mix; all of it, or a file the new release doesn't have, doesn't
    write(at(P.old, 'lib/gone.mjs'), '// in no release\n');
    P.g(['add', '-A'], P.old);
    P.g(['commit', '-qm', 'a module of an older copy'], P.old);
    P.push();
    chore(P, 'cut-some', (w) => fs.rmSync(at(w, 'cli.mjs')));
    asks('cut-some', "docs/devteam/scripts/cli\\.mjs is gone at the head, and the rest of the kit's copy there isn't its pinned release v1\\.0\\.0's");
    chore(P, 'cut-all', (w) => { fs.rmSync(at(w, 'cli.mjs')); fs.rmSync(at(w, 'lib'), { recursive: true }); });
    assert.match(free('cut-all'), /would merge/);
    chore(P, 'cut-to-release', (w) => { R.copy('v1.1.0', w); to(w, '1.1.0'); });
    assert.match(free('cut-to-release'), /can't verify the layout-2 pin/);
    chore(P, 'readme', (w) => write(at(w, 'README.md'), 'a note\n'));
    assert.match(free('readme'), /would merge/);
    assert.deepEqual(open, [], 'each edited or cut copy asks the owner and says why, and the rest ask nothing');
  } finally { P.done(); }
});
