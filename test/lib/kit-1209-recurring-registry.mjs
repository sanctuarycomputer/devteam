// kit-1209: test/recurring-registry.test.mjs's shared code, for its files (test/recurring-registry.test.mjs, test/recurring-registry.hold.test.mjs, test/recurring-registry.files.test.mjs, test/recurring-registry.apply.test.mjs, test/recurring-registry.a15-a.test.mjs, test/recurring-registry.a15-b.test.mjs, test/recurring-registry.a15-c.test.mjs).
// Moved from that file byte for byte but for the edits tools/build-layout.json lists: its listed chunks, exported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { write } from './kit.mjs';
import { PROJ, JOBS, GIT_TIMEOUT, check, setup } from '../fixtures/recurring-registry/shared.mjs';

export const HOWS = ['merge', 'squash', 'rebase'];

// the spec's refusals, verbatim
// (the advice follows merge_method: under rebase, the branch is rebased onto main, never merged; final-10 F7)
export const CATCH_UP = (how = 'merge') => (how === 'rebase' ? 'rebase it onto main' : 'merge main into the branch first');
export const BEHIND = (how) => new RegExp(`recurring\\.json: this branch doesn't contain main's tip, and it or main changed a recurring\\.json since they parted; ${CATCH_UP(how)}`);
export const MULTI_BASES = (how) => new RegExp(`recurring\\.json: this branch doesn't contain main's tip and has \\d+ merge bases with it; ${CATCH_UP(how)}`);
export const NOT_REGULAR = /recurring\.json (at [0-9a-f]{12}|in this checkout) is not a regular file/;
export const NOT_DIR = /recurring\.json (at [0-9a-f]{12}|in this checkout): \S+ is not a directory/;
export const NOT_JSON = /recurring\.json (at [0-9a-f]{12}|in this checkout): not a JSON object/;

export const FIVE = () => Object.fromEntries(['aa', 'bb', 'cc', 'dd', 'ee'].map((n) => [n, check({ title: `${n} job`, run: `echo ${n}` })]));

// What plain git lands for origin/<branch> onto origin/main, in a scratch clone of the fixture's
// origin: a merge commit, a squash, or the branch rebased onto main; with renames, git's
// merge.directoryRenames=true, as a user's config may set it. Returns the entry that lands at the jobs
// file and at its parent dir, and the file's text when it is a blob.
export let plainN = 0;
export function plainLand(T, branch, how, { renames = false } = {}) {
  const dir = path.join(T.base, `plain-${++plainN}`);
  execFileSync('git', ['clone', '-q', T.org, dir], { stdio: ['ignore', 'pipe', 'pipe'], timeout: GIT_TIMEOUT });
  const g = (args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...(renames ? ['-c', 'merge.directoryRenames=true'] : []), ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: GIT_TIMEOUT }).trim();
  try {
    if (how === 'rebase') { g(['checkout', '-q', '-b', 'land', `origin/${branch}`]); g(['rebase', '-q', 'origin/main']); }
    else if (how === 'squash') { g(['checkout', '-q', 'main']); g(['merge', '-q', '--squash', `origin/${branch}`]); g(['commit', '-q', '--allow-empty', '-m', 'squash']); }
    else { g(['checkout', '-q', 'main']); g(['merge', '-q', '--no-ff', '--no-edit', `origin/${branch}`]); }
  } catch (e) { return { conflict: true, why: `${e.stdout ?? ''}${e.stderr ?? ''}` }; }
  const entry = (rel) => { const l = g(['ls-tree', 'HEAD', '--', rel]); return l ? { mode: l.split(' ')[0], type: l.split(' ')[1] } : null; };
  const at = entry(JOBS);
  return { conflict: false, entry: at, parent: entry(PROJ), text: at?.type === 'blob' ? g(['show', `HEAD:${JOBS}`]) : null, has: (rel) => entry(rel) !== null };
}
// plain git lands the branch cleanly, and the jobs file it lands names the job
export const reaches = (pl, name) => {
  assert.equal(pl.conflict, false, `plain git lands it cleanly: ${pl.why}`);
  assert.ok(pl.text?.includes(`"${name}"`), `plain git lands ${name} in ${JOBS}: ${JSON.stringify(pl)}`);
};


// ---- A15: what lands is what was judged, under every merge method ----
// One test per history and method; merge_method is set on main before the branch parts from it.
export let histN = 0;
export const history = (title, body, hows = HOWS) => {
  const n = ++histN;
  for (const how of hows) {
    test(`A15 ${title} (${how})`, () => {
      const T = setup(`a15-${n}-${how}`);
      try {
        if (how !== 'merge') T.onSettings((j) => { j.merge_method = how; }, `main: merge_method ${how}`);
        body(T, how);
      } finally { T.done(); }
    });
  }
};
// a directory of two files, distinct from each other and from anything in project/
export const twoFiles = (cwd, dir) => { write(path.join(cwd, dir, 'alpha.md'), 'alpha one\nalpha two\nalpha three\nalpha four\n'); write(path.join(cwd, dir, 'beta.md'), 'beta one\nbeta two\nbeta three\nbeta four\n'); };
export const moveTwo = (T, cwd, from, to) => { for (const f of ['alpha.md', 'beta.md']) T.g(['mv', `${from}/${f}`, `${to}/${f}`], cwd); };


