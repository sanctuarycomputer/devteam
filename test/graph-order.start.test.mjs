// The two places footprints could still collide once the order is worked out (graph-order): a start
// by hand (worker <id>) is checked against running tickets and the turn, and widening a running
// ticket's touches onto another running ticket's parts is refused; --force --reason overrides each,
// and the act says so. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasTmux } from './lib/kit.mjs';
import { orderProject } from './lib/graph-order.mjs';

test('worker <id> refuses a start that overlaps a running ticket or waits its turn', async (t) => {
  const P = orderProject('start');
  P.ticket('s-01-running', 'lo', ['src/a.js']);
  P.ticket('s-02-overlaps', 'hi', ['src/a.js', 'src/b.js']);
  P.ticket('s-03-ahead', 'hi', ['src/c.js']);
  P.ticket('s-04-behind', 'lo', ['src/c.js']);
  P.ticket('s-05-apart', 'lo', ['lib/x.js']);
  P.run('s-01-running');
  await t.test('overlapping a running ticket: refused, naming it', () => {
    const r = P.raw(['worker', 's-02-overlaps']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /s-02-overlaps's touches overlap s-01-running, still running: start it once that merges/);
    assert.match(r.err, /--force --reason/);
  });
  await t.test('behind a ready ticket ahead of it: refused, naming the part and the ticket', () => {
    const r = P.raw(['worker', 's-04-behind']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /s-04-behind waits its turn for src\/c\.js behind s-03-ahead/);
  });
  await t.test('--force alone is not enough: it needs a reason', () => {
    const r = P.raw(['worker', 's-04-behind', '--force']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /waits its turn/);
  });
  await t.test('--force --reason starts it past the check, and its act says why', { skip: !hasTmux && 'needs tmux' }, () => {
    const r = P.raw(['worker', 's-04-behind', '--force', '--reason', 'the owner wants it today']);
    assert.doesNotMatch(r.err, /waits its turn/);
    assert.equal(r.status, 0, r.err);
    const act = P.lines().filter((l) => l.type === 'act' && l.class === 'worker-slots' && (l.refs ?? []).includes('s-04-behind')).pop();
    assert.match(act?.what ?? '', /past its turn behind s-03-ahead, with --force: the owner wants it today/);
  });
  await t.test('a disjoint ticket is not refused for its footprint', () => {
    const r = P.raw(['worker', 's-05-apart']);
    assert.doesNotMatch(r.err, /overlap|waits its turn/);
  });
});

test('widening a running ticket\'s touches onto another running ticket\'s parts is refused', () => {
  const P = orderProject('widen');
  P.ticket('t-01-one', 'hi', ['src/one.js']);
  P.ticket('t-02-two', 'lo', ['src/two.js']);
  P.ticket('t-03-idle', 'lo', ['src/three.js']);
  P.run('t-01-one');
  P.run('t-02-two');
  const set = (id, touches, extra = []) => P.raw(['ticket', 'set', id, '--json', JSON.stringify({ touches }), ...extra]);
  const r = set('t-01-one', ['src/one.js', 'src/two.js']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /t-01-one is running, and the touches this adds overlap t-02-two, also running: wait for t-02-two to merge/);
  assert.ok(!P.lines().some((l) => l.type === 'ticket' && l.id === 't-01-one' && (l.touches ?? []).includes('src/two.js')), 'nothing written');
  // widening that overlaps no running ticket is fine, and so is widening a ticket that isn't running
  assert.equal(set('t-01-one', ['src/one.js', 'src/four.js']).status, 0);
  assert.equal(set('t-03-idle', ['src/three.js', 'src/two.js']).status, 0, 'ready orders an unstarted ticket');
  // --force alone is refused; --force --reason writes it, and the act says so
  assert.notEqual(set('t-01-one', ['src/one.js', 'src/two.js'], ['--force']).status, 0);
  const f = set('t-01-one', ['src/one.js', 'src/two.js'], ['--force', '--reason', 'the shared helper moved into two.js']);
  assert.equal(f.status, 0, f.err);
  const act = P.lines().filter((l) => l.type === 'act' && (l.refs ?? []).includes('t-01-one')).pop();
  assert.match(act.what, /overlapping running t-02-two, with --force: the shared helper moved into two\.js/);
});

test('a planner widening its running ticket with --force --reason leaves the reason in the log, for the supervisor', () => {
  const P = orderProject('widen-planner');
  const add = P.planner('lo', ['ticket', 'add', 'u-01-mine', '--json', JSON.stringify({ title: 'u-01-mine', feature: 'f-lo', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/mine.js'], done_when: ['its test passes in CI'] })]);
  assert.equal(add.status, 0, add.err);
  P.ticket('u-02-other', 'hi', ['src/other.js']);
  P.run('u-01-mine');
  P.run('u-02-other');
  const r = P.planner('lo', ['ticket', 'set', 'u-01-mine', '--json', JSON.stringify({ touches: ['src/mine.js', 'src/other.js'] }), '--force', '--reason', 'the route moved into other.js']);
  assert.equal(r.status, 0, r.err);
  const m = P.lines().filter((l) => l.type === 'message' && l.by === 'plan-f-lo' && l.ticket === 'u-01-mine').pop();
  assert.equal(m?.to, 'supervisor');
  assert.match(m.text, /^widened u-01-mine's touches, overlapping running u-02-other, with --force: the route moved into other\.js$/);
});

test('worker <id> behind a ticket that waits on a running one names the running ticket', () => {
  const P = orderProject('start-chain');
  P.ticket('c-01-run', 'lo', ['src/a.js']);
  P.ticket('c-02-head', 'hi', ['src/a.js', 'src/b.js']);
  P.ticket('c-03-behind', 'lo', ['src/b.js']);
  P.run('c-01-run');
  const r = P.raw(['worker', 'c-03-behind']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /c-03-behind waits its turn for src\/b\.js behind c-02-head \(ahead of it in ready order\): that one waits on c-01-run, still running: start them once it merges/);
});
