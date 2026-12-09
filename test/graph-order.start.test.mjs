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
  assert.match(r.err, /c-03-behind waits its turn for src\/b\.js behind c-02-head \(ahead of it in ready order\): that one waits on c-01-run, still running: start them once that merges/);
  // parked, it keeps nothing: the head can start, and the one behind waits only for it
  P.phase('c-01-run', 'build', 'parked', 500);
  assert.match(P.raw(['worker', 'c-03-behind']).err, /behind c-02-head \(ahead of it in ready order\): start that one first/);
});

test('a parked or held ticket keeps no parts; its resume is a start, checked against running tickets', async (t) => {
  const P = orderProject('parked');
  P.ticket('r-01-park', 'lo', ['src/p.js']);
  P.ticket('r-02-other', 'hi', ['src/p.js']);
  P.ticket('r-05-run', 'hi', ['src/r.js']);
  P.ticket('r-06-parked', 'hi', ['src/r.js']);
  P.run('r-01-park');
  P.run('r-06-parked');
  P.phase('r-06-parked', 'build', 'parked', 900);
  P.run('r-05-run');
  await t.test('an owner\'s goal park: the parked worker keeps nothing, and its resume is the owner\'s call', () => {
    P.F.owner(['goal', 'hold', P.G.lo, 'park', '--reason', 'the owner wants a look first', '--owner']);
    P.phase('r-01-park', 'build', 'parked', 800);
    assert.equal(P.row('r-02-other').overlaps_active, undefined);
    assert.equal(P.move('r-02-other').move, 'start-worker');
    assert.ok(!P.metrics().findings.some((x) => x.kind === 'parts-reserved'));
    const r = P.raw(['worker', 'r-01-park', '--resume']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /The owner paused it: running it again is their call, so ask them/);
    assert.doesNotMatch(r.err, /--force/);
    // and so while a running ticket shares its parts: never a --force past the owner's park
    P.run('r-02-other');
    const r2 = P.raw(['worker', 'r-01-park', '--resume']);
    assert.match(r2.err, /The owner paused it: running it again is their call/);
    assert.doesNotMatch(r2.err, /--force/);
  });
  await t.test('a resume beside a running ticket on its part is refused, naming it, --if-gone or not; validate says one is running', () => {
    for (const args of [['worker', 'r-06-parked', '--resume'], ['worker', 'r-06-parked', '--resume', '--if-gone']]) {
      const r = P.raw(args);
      assert.notEqual(r.status, 0);
      assert.match(r.err, /r-06-parked's touches overlap r-05-run, still running: resume it once that merges/, args.join(' '));
    }
    const v = P.raw(['validate']);
    assert.match(`${v.out}\n${v.err}`, /r-0[56]-[a-z]+ and r-0[56]-[a-z]+ share "src\/r\.js" \/ "src\/r\.js": r-05-run is running, so the other waits for it to merge/);
  });
});

test('L1: a relaunch of a worker that was running is never kept back by another running one on its part', () => {
  const P = orderProject('relaunch');
  P.ticket('l-01-one', 'hi', ['src/a.js']);
  P.ticket('l-02-two', 'lo', ['src/a.js']);
  P.run('l-01-one');
  P.run('l-02-two');
  for (const args of [['worker', 'l-01-one', '--resume', '--if-gone'], ['worker', 'l-02-two', '--resume', '--if-gone'], ['worker', 'l-01-one', '--resume']]) {
    const r = P.raw(args);
    assert.doesNotMatch(r.err, /touches overlap/, `${args.join(' ')}: ${r.err}`);
  }
  // held, it is no relaunch: --if-gone or not, its resume is checked like a start
  P.sup(['ticket', 'hold', 'l-01-one', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
  for (const args of [['worker', 'l-01-one', '--resume', '--if-gone'], ['worker', 'l-01-one', '--resume']]) assert.match(P.raw(args).err, /l-01-one's touches overlap l-02-two, still running/, args.join(' '));
});

test('a plain start of a parked or held ticket is checked too', () => {
  const P = orderProject('start-paths');
  P.ticket('p-01-run', 'hi', ['src/a.js']);
  P.ticket('p-02-parked', 'lo', ['src/a.js']);
  P.ticket('p-03-held', 'lo', ['src/a.js']);
  P.run('p-02-parked');
  P.phase('p-02-parked', 'build', 'parked', 500);
  P.sup(['ticket', 'hold', 'p-03-held', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
  P.run('p-01-run');
  for (const id of ['p-02-parked', 'p-03-held']) {
    const r = P.raw(['worker', id]);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`${id}'s touches overlap p-01-run, still running`));
  }
});

test('O F1: a ticket and its own dependency never keep each other back (plan-ahead), either way round', () => {
  const P = orderProject('closure');
  P.ticket('o-01-a', 'hi', ['src/p.js']);
  P.ticket('o-02-b', 'hi', ['src/p.js'], { depends_on: ['o-01-a'] });
  // b started ahead (plan-ahead): a still starts
  P.run('o-02-b');
  assert.equal(P.row('o-01-a').overlaps_active, undefined);
  assert.doesNotMatch(P.raw(['worker', 'o-01-a']).err, /touches overlap|waits its turn/);
  const v = P.raw(['validate']);
  assert.doesNotMatch(`${v.out}\n${v.err}`, /o-01-a and o-02-b/);
  // and a running, b (plan-ahead) starts too
  const Q = orderProject('closure2');
  Q.ticket('o-01-a', 'hi', ['src/p.js']);
  Q.ticket('o-02-b', 'hi', ['src/p.js'], { depends_on: ['o-01-a'] });
  Q.run('o-01-a');
  assert.doesNotMatch(Q.raw(['worker', 'o-02-b']).err, /touches overlap|waits its turn/);
});

test('P F2: an incident fix is never refused for a running or held build ticket on its parts', () => {
  const P = orderProject('fix-start');
  P.ticket('c-01-held', 'lo', ['src/a.js']);
  P.ticket('c-02-run', 'lo', ['src/b.js']);
  P.run('c-01-held');
  P.run('c-02-run');
  P.sup(['ticket', 'hold', 'c-01-held', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
  const HR = 3600000;
  const at = (ago, pfx, by) => `${pfx}-${new Date(Date.now() - ago).toISOString().slice(0, 23).replace(/[-:]/g, '').replace('T', '-').replace('.', '')}-${by}`;
  const hand = (by, o, ago) => P.F.hand(by, { id: o.type === 'ticket' ? o.id : at(ago, { problem: 'p', knowledge: 'k', decision: 'd' }[o.type], by), ...o }, ago);
  const inc = hand('supervisor', { type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 0.9 * HR);
  const rule = hand('owner', { type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 0.95 * HR);
  hand('supervisor', { type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment errors', authority: 'standing-rule', approved_by: rule, refs: [inc, 'c-05-fix'] }, 0.98 * HR);
  hand('supervisor', { type: 'ticket', id: 'c-05-fix', title: 'payment errors', feature: 'f-hi', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/a.js', 'src/b.js'], done_when: ['no errors'] }, 0.5 * HR);
  const r = P.raw(['worker', 'c-05-fix']);
  assert.doesNotMatch(r.err, /touches overlap|waits its turn|has waited 24 h/, r.err);
});
