// What test/kit-facts-without-code.test.mjs and test/kit-facts-launcher.test.mjs share (kit-1751): a project whose
// history holds none of the kit's code, an upstream of releases of this kit, and merge run on a PR there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, kit, write } from './kit.mjs';
import { runNode } from './cli.mjs';
import { ask as askWith, chore, editSettings, onMain } from './kit-1205-owner-default-drift.mjs';
import { editKit, kitEntry, singleScript } from './kit-line.mjs';
import { cliRead } from './cli-source.mjs';

export const NAME = '@sanctuarycomputer/devteam';
export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const SCRIPTS = 'docs/devteam/scripts';
export const PIN = 'docs/devteam/package.json';
export const LAUNCHER = '#!/usr/bin/env node\n// devteam-launcher: kit-package@1\nprocess.exit(97);\n';
// a later release's launcher
export const LAUNCHER2 = LAUNCHER.replace('kit-package@1', 'kit-package@2');
export const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();

// the pin pair of a version, as package pin writes it
export const pin = (dir, version, layout = 2) => {
  const dependencies = { [NAME]: version };
  const text = (o) => `${JSON.stringify(o, null, 2)}\n`;
  write(path.join(dir, PIN), text({ name: 'devteam-instance', private: true, dependencies, devteam: { layout } }));
  write(path.join(dir, 'docs/devteam/package-lock.json'), text({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${NAME}`]: { version, resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${version}.tgz`, integrity: `sha512-${'A'.repeat(86)}==` } } }));
};

// A project of one root commit on main that tracks the launcher and no other script (code: the kit's, copied);
// run() runs the kit under test from outside its history. at(h, …) is git with its commit dated h hours ago.
export function project(name, { rootPin = null, code = false } = {}) {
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
export const failing = (P, pattern, fn) => {
  const shim = path.join(P.base, 'bin/git');
  write(shim, `#!/bin/sh\ncase "$*" in ${pattern}) exit 128;; esac\nPATH="\${PATH#*:}" exec git "$@"\n`);
  fs.chmodSync(shim, 0o755);
  try { return fn(); } finally { fs.rmSync(shim); }
};
// main's history names none of the kit's code
export const noCode = (P) => assert.deepEqual(P.g(['log', '--format=', '--name-only', 'main', '--', SCRIPTS], P.old).split('\n').filter(Boolean).filter((f, i, l) => l.indexOf(f) === i), [`${SCRIPTS}/devteam.mjs`]);

// An upstream of releases of this kit: v1.0.0 as the instance runs it, v1.1.0 moving a default that is the
// supervisor's, v1.2.0 also the owner's alpha, v1.4.0 with alpha no longer the owner's. v1.1.1 and v1.2.1 are
// v1.1.0 and v1.2.0 with a later launcher. main pins v1.0.0 and leaves alpha unset.
export function releases(P) {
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
export const copyCode = (P, dir) => {
  const to = path.join(dir, SCRIPTS);
  fs.cpSync(path.join(P.inst, 'scripts'), to, { recursive: true });
  if (!fs.existsSync(path.join(to, 'cli.mjs'))) fs.renameSync(path.join(to, 'devteam.mjs'), path.join(to, 'cli.mjs'));
  write(path.join(to, 'devteam.mjs'), LAUNCHER);
};
export const merge = (P, slug, ...extra) => { const r = P.run(P.old, ['merge', '--chore', slug, '--dry-run', ...extra], SUP); return `${r.out}\n${r.err}`; };
export const MOVED = /changes owner settings: alpha's default changes from true to false, and settings\.md leaves it unset \(governance-edit\); the owner's answer is needed/;

// the kit under test with alpha's default moved, written into a checkout as devteam.mjs (the single file, or the
// script that starts the package's) and marked as the launcher on its second line; returns the script that holds it
export const ownKit = (P, dir, { mark = true, move = true } = {}) => {
  const K = path.join(dir, 'docs/devteam'), f = path.join(K, 'scripts/devteam.mjs');
  fs.rmSync(path.join(K, 'scripts'), { recursive: true });
  fs.cpSync(path.join(P.inst, 'scripts'), path.join(K, 'scripts'), { recursive: true });
  singleScript(K);
  const holds = path.resolve(K, editKit(K, '\n  alpha: true,\n', move ? '\n  alpha: false,\n' : '\n  alpha: true, // as released\n'));
  if (mark) fs.writeFileSync(f, cliRead(fs.readFileSync, fs, f, 'utf8').replace('\n', '\n// devteam-launcher: kit-package@1\n'));
  return holds;
};
// merge refuses the chore, whose files a gate-change answer covers, until a governance-edit answer covers this
export const asked = (P, slug, what) => {
  P.q ??= askWith(P, 'gate-change');
  const out = merge(P, slug, '--approved', P.q);
  assert.match(out, new RegExp(`${what}.* needs an answered`));
  assert.doesNotMatch(out, /would merge/);
};
export const FAKE = (v = '1.0.0') => `devteam\\.mjs at the head isn't the launcher of its pinned release v${v.replaceAll('.', '\\.')}`;
