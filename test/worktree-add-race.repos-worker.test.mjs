// Every git worktree add, and the fetches a start carries on past, over a sibling's half-made entry
// (kit-874; kit-857's chore start is in chore-worktree-race.test.mjs). A git on PATH empties a
// sibling's .git/worktrees/<name>/commondir just before the first call it is armed for, so the real
// git fails as it does when another worktree add stands between making that file and filling it; the
// shim fills it again a moment later, or never, or stands in for the call with a failure of its own.
// This part: several repos, a worker's and each form of the records add, and the chore start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fleetFixture } from './lib/kit.mjs';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-worktree-add-race.mjs';

const { tmux, race, OTHER, NOTE, resetting, addCase, ahead, FETCH_HALF } = await setup();

test('several repos: both review checkouts, a worker\'s and each form of the records add outlive it (a worker\'s and each form of the records add)', tmux, async (t) => {
  const F = recordsFixture('wt-rest-records');
  const { old, g } = F;
  // each its own footprint: worker <id> refuses a ticket whose touches overlap a running one's (D4)
  const ticket = (id, x = {}) => F.ticket(id, { touches: [`src/${id}/**`], ...x });
  try {
    const home = race(F, old), link = race(F, F.console);
    const rec = (id) => path.join(old, '.worktrees', `records-${id}`);
    for (let n = 1; n <= 5; n++) ticket(`console-2${n}-a`);
    const worker = (R, id) => F.run(old, ['worker', `console-2${id}-a`], R.env);
    const main = g(['rev-parse', 'origin/main'], old);
    await addCase(t, link, { name: 'a worker in a link', match: [' worktree add ', '.worktrees/console-25'], go: () => worker(link, 5), made: () => assert.equal(g(['symbolic-ref', '--short', 'HEAD'], path.join(old, '.worktrees', 'console-25-a')), 'ticket/console-25-a'), says: / /, only: true });
    const records = { match: [' worktree add ', '/records-'], says: /devteam: git -c core\.useReplaceRefs=false worktree add --quiet -b ticket\/console-24-a \S+ origin\/main failed: fatal: a cause of its own\s*$/ };
    g(['branch', 'ticket/console-21-a', main], old);
    await addCase(t, home, { ...records, name: 'records on a local branch', go: () => worker(home, 1), made: () => assert.equal(g(['symbolic-ref', '--short', 'HEAD'], rec('console-21-a')), 'ticket/console-21-a'), only: true });
    g(['push', '-q', 'origin', `${main}:refs/heads/ticket/console-22-a`], old);
    await addCase(t, home, { ...records, name: 'records on origin\'s branch', go: () => worker(home, 2), made: () => { assert.equal(g(['symbolic-ref', '--short', 'HEAD'], rec('console-22-a')), 'ticket/console-22-a'); assert.equal(g(['config', 'branch.ticket/console-22-a.merge'], old), 'refs/heads/ticket/console-22-a', 'its upstream is origin\'s branch'); }, only: true });
    await addCase(t, home, { ...records, name: 'records on a new branch', go: (n) => worker(home, n === 1 ? 3 : 4), made: () => assert.equal(g(['rev-parse', 'ticket/console-23-a'], old), main) });
  } finally { F.done(); }
});

test('a chore start\'s fetches outlive it', async (t) => {
  const F = fleetFixture('wt-rest-fetch');
  const { old, g } = F;
  try {
    const R = race(F, old), T = resetting(t, R);
    const wt = (n) => path.join(old, '.worktrees', `chore-${n}`);
    const start = (slug) => F.run(old, ['chore', 'start', slug], R.env);
    const head = (slug) => g(['rev-parse', 'HEAD'], wt(slug));
    const MAIN = [' fetch --quiet origin main '];
    await T.test('main\'s (choreWorktree)', () => {
      const sha = ahead(F, 'main');
      R.arm(MAIN, 'fill');
      const r = start('a');
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), [FETCH_HALF, '0'], 'fetched again');
      assert.equal(head('a'), sha, 'the chore starts from origin\'s main');
    });
    await T.test('the chore\'s own branch (choreBranch)', () => {
      const sha = ahead(F, 'chore-b');
      R.arm([' fetch ', 'refs/heads/chore-b:'], 'fill');
      const r = start('b');
      assert.equal(r.status, 0, r.err);
      assert.doesNotMatch(r.err, /couldn't fetch/, 'the branch was fetched again');
      assert.equal(head('b'), sha, 'the chore carries on from origin\'s branch');
    });
    await T.test('any other failure is passed over at once, as today', () => {
      const was = g(['rev-parse', 'origin/main'], old);
      ahead(F, 'main');
      R.arm(MAIN, { says: OTHER });
      const r = start('c');
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), ['128'], 'one try');
      assert.equal(head('c'), was, 'from main as last fetched');
      R.arm([' fetch ', 'refs/heads/chore-d:'], { says: OTHER });
      ahead(F, 'chore-d');
      const d = start('d');
      assert.equal(d.status, 0, d.err);
      assert.deepEqual(R.codes(), ['128'], 'one try of its own branch\'s');
      assert.match(d.err, /couldn't fetch chore-d from origin \(fatal: a cause of its own\); reading the refs as they are/);
    });
    await T.test('left half made: the fetch ends, and the add names the entry', () => {
      R.arm(MAIN, 'stuck');
      const t0 = Date.now();
      const r = start('e');
      const ms = Date.now() - t0;
      assert.equal(r.status, 1);
      assert.match(r.err, NOTE);
      assert.ok(ms >= 10000 && ms < 40000, `gave up after ${ms} ms`);
    });
  } finally { F.done(); }
});
