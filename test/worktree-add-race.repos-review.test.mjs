// Every git worktree add, and the fetches a start carries on past, over a sibling's half-made entry
// (kit-874; kit-857's chore start is in chore-worktree-race.test.mjs). A git on PATH empties a
// sibling's .git/worktrees/<name>/commondir just before the first call it is armed for, so the real
// git fails as it does when another worktree add stands between making that file and filling it; the
// shim fills it again a moment later, or never, or stands in for the call with a failure of its own.
// This part: several repos, both review checkouts, and the repo measure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { readyInHome, recordsFixture, SUP } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-worktree-add-race.mjs';

const { tmux, race, OTHER, resetting, addCase, ahead, FETCH_HALF } = await setup();

test('several repos: both review checkouts, a worker\'s and each form of the records add outlive it (both review checkouts)', tmux, async (t) => {
  const F = recordsFixture('wt-rest-records');
  const { old, g, ticket } = F;
  try {
    const done = readyInHome(F, 'console-14-d');
    const home = race(F, old), link = race(F, F.console);
    const rec = (id) => path.join(old, '.worktrees', `records-${id}`);
    const review = (R) => (n) => F.run(old, ['review-worktree', 'console-14-d', done.code, '--name', `${R === home ? 'h' : 'l'}${n}`], R.env);
    const ADD = /devteam: git -c core\.useReplaceRefs=false worktree add --quiet --detach \S+ [0-9a-f]{40} failed: fatal: a cause of its own\s*$/;
    await addCase(t, link, { name: 'review-worktree in a link', match: [' worktree add ', 'review-console-14', done.code], go: review(link), made: (r) => assert.equal(g(['rev-parse', 'HEAD'], r.out.split('\n')[0]), done.code), says: ADD });
    await addCase(t, home, { name: 'review-worktree\'s records checkout', match: [' worktree add ', '-records '], go: review(home), made: (r) => assert.match(r.out, new RegExp(`^records: \\S+ \\(${done.head}\\)$`, 'm')), says: ADD });
  } finally { F.done(); }
});

test('a repo measure\'s fetch outlives it: the reading is of origin\'s main (runMeasureCheck)', async (t) => {
  const F = fleetFixture('wt-rest-measure');
  const { old, ok } = F;
  try {
    const R = race(F, old), T = resetting(t, R);
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
    const G = ok(old, ['goal', 'add', '--title', 'C', '--outcome', 'o', '--measure', 'commits', '--target', '0', '--unit', 'commits', '--direction', 'down', '--source', 'repo', '--check', 'git rev-list --count HEAD', '--non-goals', 'none', '--preconditions', 'a', '--from', O], SUP).trim();
    const count = () => F.g([`--git-dir=${F.org}`, 'rev-list', '--count', 'main'], old);
    const FETCH = [' fetch --quiet origin '];
    await T.test('waits for the entry', () => {
      ahead(F, 'main');
      R.arm(FETCH, 'fill');
      const r = F.run(old, ['goal', 'reading', G, '--run'], R.env);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), [FETCH_HALF, '0'], 'fetched again');
      assert.match(r.out, new RegExp(`^recorded ${count()} for `), 'read on origin\'s main');
    });
    await T.test('any other failure is passed over at once, as today', () => {
      R.arm(FETCH, { says: OTHER });
      const r = F.run(old, ['goal', 'reading', G, '--run'], R.env);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), ['128'], 'one try');
    });
  } finally { F.done(); }
});
