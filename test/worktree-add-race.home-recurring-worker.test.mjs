// Every git worktree add, and the fetches a start carries on past, over a sibling's half-made entry
// (kit-874; kit-857's chore start is in chore-worktree-race.test.mjs). A git on PATH empties a
// sibling's .git/worktrees/<name>/commondir just before the first call it is armed for, so the real
// git fails as it does when another worktree add stands between making that file and filling it; the
// shim fills it again a moment later, or never, or stands in for the call with a failure of its own.
// This part: home, a recurring check, the responder and a worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, write } from './lib/kit.mjs';
import { SUP } from './lib/multirepo-home-fixture.mjs';
import { setup } from './lib/kit-1204-worktree-add-race.mjs';

const { race, branchOf, addCase } = await setup();

test('home: every other add outlives a sibling\'s half-made entry (a recurring check, the responder and a worker)', async (t) => {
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

    write(path.join(old, 'docs/devteam/project/recurring.json'), `${JSON.stringify({ nr: { kind: 'check', title: 'M', what: 'w', every: '1d', run: 'echo here' } }, null, 2)}\n`);
    await addCase(t, R, { name: 'a recurring check', match: [' worktree add ', 'tmp-recurring-'], go: () => run(old, ['recurring', 'run', 'nr', '--draft'], R.env), made: (r) => assert.match(r.out, /^excerpt: .*\bhere\b/m), says: /the checkout could not be made: fatal: a cause of its own\s*$/m, note: /sibling\/commondir: \w+; still half made at the limit\s*$/m });
    await addCase(t, R, { name: 'the responder', match: [' worktree add ', '.worktrees/responder'], go: (n) => { if (n > 1) { run(old, ['responder', '--stop'], SUP); if (fs.existsSync(wt('responder'))) g(['worktree', 'remove', '--force', wt('responder')], old); } return run(old, ['responder'], R.env); }, made: () => assert.equal(g(['rev-parse', 'HEAD'], wt('responder')), sha), says: /could not add it at [0-9a-f]{8}: fatal: a cause of its own\s*$/ });
    await addCase(t, R, { name: 'a worker', match: [' worktree add ', '.worktrees/ch-0'], go: (n) => run(old, ['worker', ['', 'ch-02-b', 'ch-03-c', 'ch-04-d'][n]], R.env), made: () => assert.equal(branchOf(g, wt('ch-02-b')), 'ticket/ch-02-b'), says: /git worktree add ticket\/ch-03-c failed: a cause of its own; nothing was started\s*$/ });
  } finally { F.done(); }
});
