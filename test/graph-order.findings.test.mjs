// What changes in the findings once the order is worked out (graph-order): priority-inversion sees a
// lower-priority blocker that is running or in review, not only one nobody has started; and validate
// lists a footprint shared by tickets that can run at once as a warning, never an error, so planners
// still see it while no edge is demanded. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderProject } from './lib/graph-order.mjs';
import { spawnSync } from 'node:child_process';

test('priority-inversion names a lower-priority blocker that is in review or running', () => {
  const P = orderProject('inversion', { hi: 1, lo: 5 });
  P.ticket('i-01-review', 'lo', ['src/r.js']);
  P.ticket('i-02-built', 'lo', ['src/b.js']);
  P.ticket('i-03-waits', 'hi', ['src/w.js'], { depends_on: ['i-01-review', 'i-02-built'] });
  P.run('i-01-review', 'awaiting-word');
  P.run('i-02-built', 'build');
  const f = P.metrics().findings.find((x) => x.kind === 'priority-inversion' && x.subject === P.G.hi);
  assert.ok(f, 'raised while the blockers are started');
  assert.match(f.detail, /i-01-review \(p5, in review\)/);
  assert.match(f.detail, /i-02-built \(p5, running\)/);
  assert.match(f.suggestion, /review and merge/);
  // a blocker still being built, alone: nothing to act on yet, so no finding
  const Q = orderProject('inversion-build', { hi: 1, lo: 5 });
  Q.ticket('j-01-built', 'lo', ['src/b.js']);
  Q.ticket('j-02-waits', 'hi', ['src/w.js'], { depends_on: ['j-01-built'] });
  Q.run('j-01-built', 'build');
  assert.ok(!Q.metrics().findings.some((x) => x.kind === 'priority-inversion'), 'quiet while it builds');
});

test('validate warns of a shared footprint between tickets that can run at once, never an error', () => {
  const P = orderProject('validate');
  P.ticket('v-01-a', 'hi', ['src/same.js']);
  P.ticket('v-02-b', 'lo', ['src/same.js']);
  P.ticket('v-03-c', 'lo', ['src/c.js']);
  P.ticket('v-04-d', 'hi', ['src/c.js']);
  P.ticket('v-05-e', 'hi', ['src/e.js']);
  P.ticket('v-06-f', 'lo', ['src/e.js']);
  P.run('v-03-c');
  P.run('v-06-f');
  P.run('v-04-d');
  // this fixture's plan has errors of its own (no design, no graph review): none may be about footprints
  const r = P.raw(['validate']);
  const said = `${r.out}\n${r.err}`;
  assert.ok(!said.split('\n').some((l) => /^error:/.test(l) && /v-0[1-6]-[a-f] and |src\/same\.js|src\/c\.js|concurrently/.test(l)), said);
  assert.match(said, /warning: v-01-a and v-02-b share "src\/same\.js" \/ "src\/same\.js": they take turns \(ready order decides who goes first; D4\)/);
  assert.match(said, /warning: v-05-e and v-06-f share "src\/e\.js" \/ "src\/e\.js": v-06-f has started, so the other waits for it to merge \(D4\)/);
  assert.match(said, /warning: v-03-c and v-04-d are both running and share "src\/c\.js" \/ "src\/c\.js"/);
  assert.doesNotMatch(said, /can run concurrently/);
});

test('a plan branch on a kit from before graph-order: its gate\'s D4 error says to merge main, not to add a dependency', () => {
  const P = orderProject('older-kit-gate');
  const F = P.F;
  const git = (args) => { const r = spawnSync('git', args, { cwd: F.old, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git(['fetch', '-q', 'origin']);
  // the head's kit: an older kit's validate, as far as this check reads it (its D4 error, and a failure)
  const stub = `console.log('error: D4: k-01-a and k-02-b can run concurrently and share "src/x.js"'); process.exit(1);\n`;
  const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: F.old, input: stub, encoding: 'utf8' }).stdout.trim();
  git(['read-tree', 'origin/main']);
  git(['update-index', '--cacheinfo', `100644,${blob},docs/devteam/scripts/devteam.mjs`]);
  const tree = git(['write-tree']);
  git(['read-tree', 'HEAD']);
  const sha = spawnSync('git', ['commit-tree', tree, '-p', 'origin/main', '-m', 'plan-f-lo: an older plan'], { cwd: F.old, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).stdout.trim();
  const r = P.raw(['check-pr', '--head-ref', 'plan/f-lo', '--sha', sha, '--title', 'plan-f-lo: an older plan']);
  const said = `${r.out}\n${r.err}`;
  assert.match(said, /validate --strict fails at/);
  assert.match(said, /this branch's kit is older than main's: two tickets sharing a footprint take turns now, so merge main into the branch; don't add a dependency to keep them apart/);
});
