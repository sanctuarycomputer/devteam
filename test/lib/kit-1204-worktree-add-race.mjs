// kit-1204: the module-level code of test/worktree-add-race.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own shims and helpers.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux } from './kit.mjs';
import { SUP } from './multirepo-home-fixture.mjs';
import { cliRead } from './cli-source.mjs';

export function setup() {
  const realGit = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const tmux = { skip: hasTmux ? false : 'no tmux' };
  const q = (s) => JSON.stringify(s);

  // race.arm(match, how): the next git call whose arguments hold every string of match, in order; how:
  // 'fill' (empty, filled 0.4 s after the call failed), 'stuck' (empty, left so), or { says } (that
  // call, and each one after it that matches, prints says and exits 128). codes(): each matching call's
  // exit. stamps(): every git call, matched or not, as { ms, args } when it started. Disarmed and made
  // whole by reset().
  function race(F, cwd) {
    const sib = path.join(fs.mkdtempSync(path.join(F.base, 'sib-')), 'sibling');
    F.g(['worktree', 'add', '-q', '--detach', sib, 'HEAD'], cwd);
    const common = path.join(fs.realpathSync(cwd), '.git', 'worktrees', 'sibling', 'commondir');
    const bin = fs.mkdtempSync(path.join(F.base, 'shims-'));
    const at = (n) => path.join(bin, n);
    fs.copyFileSync(common, at('whole'));
    const shim = (match, how) => `#!/bin/sh
echo "$(date +%s%N) $*" >> ${q(at('stamps'))}
case " $* " in ${match.map((m) => `*${q(m)}`).join('')}*) ;; *) exec ${q(realGit)} "$@" ;; esac
${how.says ? `echo ${q(how.says)} >&2; echo 128 >> ${q(at('codes'))}; exit 128` : `first=; if [ ! -e ${q(at('met'))} ]; then first=1; : > ${q(at('met'))}; : > ${q(common)}; fi
${q(realGit)} "$@"
code=$?
echo "$code" >> ${q(at('codes'))}
${how === 'fill' ? `if [ -n "$first" ]; then (sleep 0.4; cp ${q(at('whole'))} ${q(common)}) </dev/null >/dev/null 2>&1 & fi` : ''}
exit $code`}
`;
    const reset = () => { for (const n of ['codes', 'met', 'git', 'stamps']) fs.rmSync(at(n), { force: true }); fs.copyFileSync(at('whole'), common); };
    return {
      env: { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
      arm: (match, how) => { reset(); fs.writeFileSync(at('git'), shim(match, how), { mode: 0o755 }); },
      reset,
      codes: () => (fs.existsSync(at('codes')) ? cliRead(fs.readFileSync, fs, at('codes'), 'utf8').trim().split('\n') : []),
      stamps: () => (fs.existsSync(at('stamps')) ? cliRead(fs.readFileSync, fs, at('stamps'), 'utf8').trim().split('\n') : []).map((l) => ({ ms: Number(l.slice(0, l.indexOf(' '))) / 1e6, args: l.slice(l.indexOf(' ') + 1) })),
    };
  }
  const OTHER = 'fatal: a cause of its own';
  const NOTE = /the entry sibling in \S+worktrees was still half made after 5 s \(its commondir is empty\)/;
  const branchOf = (g, at) => g(['symbolic-ref', '--short', 'HEAD'], at);

  // a subtest that leaves the entry whole and the shim gone, passed or not
  const resetting = (t, R) => ({ test: (name, fn) => t.test(name, async () => { try { await fn(); } finally { R.reset(); } }) });

  // One add: outlived once filled; given up on, named, at the limit; any other failure at once, as it
  // was worded. go(n) runs the command for the nth time and answers { status, out, err }.
  async function addCase(t0, R, { name, match, go, made, says, note = NOTE, only = false }) {
    const t = resetting(t0, R);
    await t.test(`${name}: waits for the entry`, () => {
      R.arm(match, 'fill');
      const r = go(1);
      assert.equal(r.status, 0, `${name} outlives the half-made entry: ${r.err}`);
      assert.deepEqual(R.codes(), ['128', '0'], `${name} tried again, once`);
      made(r, 1);
    });
    if (only) return;
    await t.test(`${name}: any other failure, at once, in its words`, () => {
      R.arm(match, { says: OTHER });
      const r = go(2);
      assert.deepEqual(R.codes(), ['128'], `${name}: one try`);
      assert.match(`${r.out}\n${r.err}`, says, `${name}: the words it has today, and no more`);
    });
    await t.test(`${name}: left half made, names the entry at the limit`, () => {
      R.arm(match, 'stuck');
      const t0 = Date.now();
      const r = go(3);
      const ms = Date.now() - t0;
      assert.match(`${r.out}\n${r.err}`, note, `${name}: the entry and the limit are named`);
      assert.ok(ms >= 5000 && ms < 30000, `${name}: gave up after ${ms} ms`);
    });
  }

  // A commit on a branch of the fixture's origin that the checkout doesn't have, made in origin itself.
  function ahead(F, branch, from = 'main') {
    const at = `--git-dir=${F.org}`;
    const sha = F.g([at, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit-tree', `${from}^{tree}`, '-p', from, '-m', 'ahead'], F.old);
    F.g([at, 'update-ref', `refs/heads/${branch}`, sha], F.old);
    return sha;
  }
  const FETCH_HALF = '1';
  return { realGit, tmux, q, race, OTHER, NOTE, branchOf, resetting, addCase, ahead, FETCH_HALF };
}
