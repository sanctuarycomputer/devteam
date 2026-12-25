// A draft's caches and its worktree check (kit-1532). diskOid keeps a draft file's blob id in
// run/cache/artifact-oids.json by path, size and mtime, so a refresh hashes only what changed; the
// file and the dashboard process's copy of it stop at a cap, dropping the oldest written first.
// draftWorktree, which says whether .worktrees/<name> is a session's own checkout a draft may come
// from, judges the folder the name resolves to: a link in .worktrees never reaches a reviewer's
// (review-*), a scratch (tmp-*) or the responder's worktree.
// Each case is a fleet fixture read through dashboard-data, as the dashboard reads it.
// Run: env -u TMUX node --test test/draft-cache-bounds.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ARTS = 'docs/devteam/project/artifacts';
// the cap, as diskOid holds it
const OID_CACHE_MAX = 10000;

// A fleet fixture with a draft of demo in the plain folder .worktrees/<dir>, as a session's
// worktree holds one; the dashboard's data, parsed.
function fixture(name, dir) {
  const F = fleetFixture(name);
  const env = (role) => { const e = F.env(role); delete e.TMUX; delete e.TMUX_PANE; delete e.DEVTEAM_SUPERVISOR; for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_CHANNEL']) if (!(k in role)) delete e[k]; return e; };
  const ok = (args, role = SUP) => { const r = F.run(F.old, args, env(role)); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const wt = path.join(F.old, '.worktrees', dir);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${dir}`, wt, 'main'], F.old);
  const r = F.run(wt, ['artifact', 'new', 'demo', '--title', 'Demo', '--summary', 'a draft'], env(SUP));
  assert.equal(r.status, 0, r.err);
  const data = () => JSON.parse(ok(['dashboard-data']));
  return { F, wt, data, cache: path.join(F.old, 'docs/devteam/run/cache/artifact-oids.json') };
}

test('C1: diskOid\'s cache stops at its cap, dropping the oldest entries, and keeps what it just hashed', () => {
  const { F, wt, data, cache } = fixture('oid-cap', 'web-01-a');
  try {
    // a cache an older kit grew past the cap: every entry for a file long gone
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    const old = Object.fromEntries(Array.from({ length: OID_CACHE_MAX + 500 }, (_, i) => [`/gone/${i}.html\u00000\u00000`, '0'.repeat(40)]));
    fs.writeFileSync(cache, JSON.stringify(old));
    assert.ok(data().library.artifacts.some((a) => a.slug === 'demo' && a.at === 'web-01-a'), 'the draft is listed');
    const kept = JSON.parse(cliRead(fs.readFileSync, fs, cache, 'utf8'));
    const keys = Object.keys(kept);
    assert.ok(keys.length <= OID_CACHE_MAX, `at most ${OID_CACHE_MAX} entries, not ${keys.length}`);
    const mine = path.join(fs.realpathSync(wt), ARTS, 'demo', 'index.html');
    assert.ok(keys.some((k) => k.startsWith(`${mine}\u0000`)), 'the draft\'s file is kept');
    assert.ok(!('/gone/0.html\u00000\u00000' in kept), 'the oldest entry went first');
    assert.ok(`/gone/${OID_CACHE_MAX + 499}.html\u00000\u00000` in kept, 'the newest old entry stays');
  } finally { F.done(); }
});

// one test per folder, so each is seen red on its own; the last two are the names in other case,
// which a case-blind disk would open as the folders themselves
for (const dir of ['review-web-01-a', 'tmp-x', 'responder', 'Review-x', 'RESPONDER']) {
  test(`C2 ${dir}: neither the folder nor a link in .worktrees to it is a draft worktree`, () => {
    const { F, data } = fixture(`draft-alias-${dir.toLowerCase()}`, dir);
    try {
      fs.symlinkSync(path.join(F.old, '.worktrees', dir), path.join(F.old, '.worktrees', 'web-09-z'));
      const drafts = data().library.artifacts.filter((a) => a.slug === 'demo').map((a) => a.at);
      assert.deepEqual(drafts, [], `${dir}: no draft from it, by its name or through the link web-09-z`);
    } finally { F.done(); }
  });
}

test('C3: a session\'s own worktree is still a draft worktree', () => {
  const { F, data } = fixture('draft-own', 'web-01-a');
  try {
    assert.deepEqual(data().library.artifacts.filter((a) => a.slug === 'demo').map((a) => a.at), ['web-01-a']);
  } finally { F.done(); }
});
