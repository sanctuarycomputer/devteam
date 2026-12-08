// What changes in the findings once the order is worked out (graph-order): priority-inversion sees a
// lower-priority blocker that is running or in review, not only one nobody has started; and validate
// lists a footprint shared by tickets that can run at once as a warning, never an error, so planners
// still see it while no edge is demanded. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderProject } from './lib/graph-order.mjs';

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
});

test('validate warns of a shared footprint between tickets that can run at once, never an error', () => {
  const P = orderProject('validate');
  P.ticket('v-01-a', 'hi', ['src/same.js']);
  P.ticket('v-02-b', 'lo', ['src/same.js']);
  P.ticket('v-03-c', 'lo', ['src/c.js']);
  P.ticket('v-04-d', 'hi', ['src/c.js']);
  P.run('v-03-c');
  P.run('v-04-d');
  // this fixture's plan has errors of its own (no design, no graph review): none may be about footprints
  const r = P.raw(['validate']);
  const said = `${r.out}\n${r.err}`;
  assert.ok(!said.split('\n').some((l) => /^error:/.test(l) && /v-0[1-4]-[a-d] and |src\/same\.js|src\/c\.js|concurrently/.test(l)), said);
  assert.match(said, /warning: v-01-a and v-02-b share "src\/same\.js" \/ "src\/same\.js": they take turns \(ready order decides who goes first; D4\)/);
  assert.match(said, /warning: v-03-c and v-04-d are both running and share "src\/c\.js" \/ "src\/c\.js"/);
  assert.doesNotMatch(said, /can run concurrently/);
});
