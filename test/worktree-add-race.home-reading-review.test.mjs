// Every git worktree add, and the fetches a start carries on past, over a sibling's half-made entry
// (kit-874; kit-857's chore start is in chore-worktree-race.test.mjs). A git on PATH empties a
// sibling's .git/worktrees/<name>/commondir just before the first call it is armed for, so the real
// git fails as it does when another worktree add stands between making that file and filling it; the
// shim fills it again a moment later, or never, or stands in for the call with a failure of its own.
// This part: home, a goal reading and a review checkout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { SUP } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-worktree-add-race.mjs';

const { race, addCase } = await setup();

test('home: every other add outlives a sibling\'s half-made entry (a goal reading and a review checkout)', async (t) => {
  const F = fleetFixture('wt-rest-home');
  const { old, g, ok, run } = F;
  try {
    const R = race(F, old);
    const sha = g(['rev-parse', 'main'], old);
    const wt = (n) => path.join(old, '.worktrees', n);
    const ticket = (id) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'] })], SUP);
    for (const id of ['ch-01-a', 'ch-02-b', 'ch-03-c', 'ch-04-d']) ticket(id);
    const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
    const G = ok(old, ['goal', 'add', '--title', 'G', '--outcome', 'o', '--measure', 'm', '--target', '0', '--unit', 'u', '--direction', 'down', '--source', 'repo', '--check', 'echo 7', '--non-goals', 'none', '--preconditions', 'a', '--from', O], SUP).trim();
    const ADD = 'git -c core\\.useReplaceRefs=false worktree add --quiet --detach \\S+ [0-9a-f]{40} failed: fatal: a cause of its own\\s*$';

    await addCase(t, R, { name: 'detachedWorktree', match: [' worktree add ', 'tmp-reading-'], go: () => run(old, ['goal', 'reading', G, '--run'], R.env), made: (r) => assert.match(r.out, /^recorded 7 for /), says: new RegExp(`devteam: ${ADD}`) });
    await addCase(t, R, { name: 'review-worktree', match: [' worktree add ', 'review-ch-01'], go: (n) => run(old, ['review-worktree', 'ch-01-a', sha, '--name', `n${n}`], R.env), made: (r) => assert.equal(g(['rev-parse', 'HEAD'], r.out.split('\n')[0]), sha), says: new RegExp(`devteam: ${ADD}`) });
  } finally { F.done(); }
});
