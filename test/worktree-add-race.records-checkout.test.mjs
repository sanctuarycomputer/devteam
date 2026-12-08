// Every git worktree add, and the fetches a start carries on past, over a sibling's half-made entry
// (kit-874; kit-857's chore start is in chore-worktree-race.test.mjs). A git on PATH empties a
// sibling's .git/worktrees/<name>/commondir just before the first call it is armed for, so the real
// git fails as it does when another worktree add stands between making that file and filling it; the
// shim fills it again a moment later, or never, or stands in for the call with a failure of its own.
// This part: the records checkout's fetches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-worktree-add-race.mjs';

const { tmux, race, OTHER, NOTE, resetting, ahead, FETCH_HALF } = await setup();

test('the records checkout\'s fetches outlive it', tmux, async (t) => {
  const F = recordsFixture('wt-rest-records-fetch');
  const { old, g } = F;
  // each its own footprint: worker <id> refuses a ticket whose touches overlap a running one's (D4)
  const ticket = (id, x = {}) => F.ticket(id, { touches: [`src/${id}/**`], ...x });
  try {
    const R = race(F, old), T = resetting(t, R);
    for (let n = 1; n <= 5; n++) ticket(`console-3${n}-a`);
    const worker = (n) => F.run(old, ['worker', `console-3${n}-a`], R.env);
    const tip = (n) => g(['rev-parse', 'HEAD'], path.join(old, '.worktrees', `records-console-3${n}-a`));
    await T.test('home\'s main', () => {
      R.arm([' fetch --quiet origin main '], 'fill');
      const r = worker(1);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), [FETCH_HALF, '0'], 'fetched again');
    });
    await T.test('home\'s ticket branch', () => {
      const sha = ahead(F, 'ticket/console-32-a');
      R.arm([' fetch --quiet origin ', 'refs/heads/ticket/console-32-a:'], 'fill');
      const r = worker(2);
      assert.equal(r.status, 0, r.err);
      assert.equal(tip(2), sha, 'the records start from origin\'s ticket branch');
    });
    await T.test('any other failure is passed over at once, as today', () => {
      R.arm([' fetch --quiet origin ', 'refs/heads/ticket/console-33-a:'], { says: OTHER });
      const r = worker(3);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(R.codes(), ['128'], 'one try of the ticket branch\'s');
      R.arm([' fetch --quiet origin main '], { says: OTHER });
      const m = worker(4);
      assert.equal(m.status, 0, m.err);
      assert.deepEqual(R.codes(), ['128'], 'one try of main\'s');
    });
    await T.test('left half made: the two fetches share one 5 s, and the add names the entry', () => {
      ahead(F, 'ticket/console-35-a');
      R.arm([' fetch --quiet origin '], 'stuck');
      const r = worker(5);
      assert.notEqual(r.status, 0);
      assert.match(r.err, NOTE);
      assert.deepEqual(R.codes(), [FETCH_HALF, FETCH_HALF], 'each fetch tried once');
      const s = R.stamps();
      const at = (re) => s.findIndex((c) => re.test(c.args));
      const main = at(/^fetch --quiet origin main$/), branch = at(/^fetch --quiet origin \+refs\/heads\/ticket\/console-35-a:/);
      assert.ok(main >= 0 && branch > main && branch + 1 < s.length, s.map((c) => c.args).join('\n'));
      assert.ok(s[main + 1].ms - s[main].ms >= 4900, 'main\'s fetch waited out the 5 s');
      const after = s[branch + 1].ms - s[branch].ms;
      assert.ok(after < 2500, `the ticket branch's fetch had no 5 s of its own: the next git started ${Math.round(after)} ms after it`);
    });
  } finally { F.done(); }
});
