// What the package_source tests share (kit-1975): package-source-default.test.mjs and
// package-source-default.refusals.test.mjs. setupSource() makes the instances of
// kit-1204-merge-pin-check-github.mjs and the rows run through every reader; npm and GitHub are the fake
// registry's, on loopback.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { setup } from './kit-1204-merge-pin-check-github.mjs';
import { cliRead } from './cli-source.mjs';

export async function setupSource() {
  const base = await setup();
  const { instance, sync, scratch, pairOf, ghPairOf } = base;
  const V = '0.101.0', TAG = `v${V}`;
  // spread: packagePinPair runs in a vm context of its own, whose objects have another prototype
  const GH = { ...ghPairOf(V) }, NPM = { ...pairOf(V) };
  const LOCK = 'package-lock.json';

  // PATH with an npm that has no release of the package (E404 for every view), else the fake's own
  const noRelease = (I) => {
    const bin = scratch('no-release');
    fs.writeFileSync(path.join(bin, 'npm'), `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a[0] === 'view') { process.stderr.write('npm error code E404\\nnpm error 404 Not Found\\n'); process.exit(1); }\nconst r = require('node:child_process').spawnSync(${JSON.stringify(path.join(I.reg.bin, 'npm'))}, a, { stdio: 'inherit' });\nprocess.exit(r.status ?? 1);\n`, { mode: 0o755 });
    return { PATH: `${bin}${path.delimiter}${I.env.PATH}` };
  };
  // the env of a command whose packageSourceAt has its git reads of main's settings.md logged, and failed
  // as a transient git failure would be: `which` is none, show (the file's text) or all. Found by the
  // caller's name in the stack, so no other read of that file fails. reads() is what it asked git for.
  const sourceReads = (I, which) => {
    const dir = scratch('source-reads'), log = path.join(dir, 'reads'), hook = path.join(dir, 'hook.cjs');
    fs.writeFileSync(log, '');
    fs.writeFileSync(hook, `const cp = require('node:child_process'), real = cp.execFileSync;
cp.execFileSync = function (cmd, args, ...rest) {
  if (cmd === 'git' && args?.some((a) => String(a).endsWith('project/settings.md')) && new Error().stack.includes('packageSourceAt')) {
    require('node:fs').appendFileSync(${JSON.stringify(log)}, args[0] + ' ');
    if (${JSON.stringify(which)} === 'all' || args[0] === ${JSON.stringify(which)}) throw new Error('a git read failed');
  }
  return real.call(this, cmd, args, ...rest);
};
require('node:module').syncBuiltinESMExports();
`);
    return { env: { NODE_OPTIONS: `--require=${hook}` }, reads: () => cliRead(fs.readFileSync, fs, log, 'utf8').trim() };
  };
  const pairIn = (w) => Object.fromEntries(Object.keys(NPM).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(w, 'docs/devteam', f), 'utf8')]));
  const sourceOf = (lock) => (lock === GH[LOCK] ? 'github' : lock === NPM[LOCK] ? 'npm' : lock);
  // a sync PR of v0.101.0 whose pin `package pin` itself wrote in the sync's worktree
  const pinned = (I, env) => {
    let said;
    const S = sync(I, TAG, { pin: undefined, edit: (w) => {
      const r = spawnSync(process.execPath, [path.join(w, 'docs/devteam/scripts/devteam.mjs'), 'package', 'pin', TAG], { cwd: w, env: { ...I.env, ...env }, encoding: 'utf8', timeout: 300000 });
      said = { status: r.status, out: `${r.stdout}${r.stderr}` };
    } });
    return { ...S, said, pair: pairIn(S.w) };
  };
  const into = (I, env) => {
    const dir = path.join(scratch('into'), 'kit');
    const r = I.dt(['package', 'install', '--version', V, '--into', dir], env);
    return { ...r, source: fs.existsSync(dir) ? sourceOf(cliRead(fs.readFileSync, fs, path.join(dir, LOCK), 'utf8')) : null };
  };
  const kinds = (I) => JSON.parse(I.ok(['metrics', '--json']).stdout).findings.filter((x) => x.kind.startsWith('package-')).map((x) => `${x.severity} ${x.kind} ${x.subject}`);

  // one row: pin, merge the sync for real, install main's pin, then --into, each naming `want`
  const throughEveryReader = (I, env, want, what) => {
    const S = pinned(I, env);
    assert.equal(S.said.status, 0, `${what}: package pin exits 0 (${S.said.out})`);
    assert.deepEqual(S.pair, want === 'github' ? GH : NPM, `${what}: package pin wrote the ${want} form (${S.said.out})`);
    const m = I.dt(S.args, env);
    assert.equal(m.status, 0, `${what}: merge takes the ${want} pin (${m.out})`);
    assert.match(m.out, /pin: @sanctuarycomputer\/devteam@0\.101\.0 \(layout 1\) is the registry's, with its provenance/, `${what}: merge verified the pin`);
    I.tip();
    const i = I.dt(['package', 'install'], env);
    assert.equal(i.status, 0, `${what}: package install (${i.out})`);
    const st = JSON.parse(I.dt(['package', 'status', '--json'], env).stdout);
    assert.equal(st.pin_source?.source, want, `${what}: main's pin is ${want}'s`);
    assert.equal(st.kit.installs.find((x) => x.folder === st.kit.current && x.record.version === V)?.source?.source, want, `${what}: package install installed main's pin from ${want}`);
    const t = into(I, env);
    assert.equal(t.status, 0, `${what}: --into (${t.out})`);
    assert.equal(t.source, want, `${what}: --into with no --source installs from ${want}`);
  };
  return { ...base, V, TAG, GH, NPM, LOCK, noRelease, sourceReads, pinned, into, kinds, throughEveryReader };
}
