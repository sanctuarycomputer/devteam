// Where footprints could still collide once the order is worked out (graph-order): a start by hand
// (worker <id>) and the release of a held worker are checked against running tickets only (the order is
// advisory, never a refusal); --force --reason overrides each, and the act says so. Never checked: an
// incident fix, a plan-ahead start, a relaunch of a worker that was running. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasTmux } from './lib/kit.mjs';
import { orderProject, autoStart } from './lib/graph-order.mjs';

test('worker <id> refuses only a start that overlaps a running ticket, never one waiting its turn', async (t) => {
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
  await t.test('--force alone is not enough: it needs a reason', () => {
    const r = P.raw(['worker', 's-02-overlaps', '--force']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /touches overlap s-01-running/);
  });
  await t.test('behind a ready ticket ahead of it: ready says it waits its turn, and worker never refuses it for that', () => {
    assert.deepEqual(P.row('s-04-behind').waits_turn, { behind: 's-03-ahead', parts: ['src/c.js'] });
    const r = P.raw(['worker', 's-04-behind']);
    assert.doesNotMatch(r.err, /waits its turn|overlap|--force/, r.err);
  });
  await t.test('a disjoint ticket is not refused for its footprint', () => {
    const r = P.raw(['worker', 's-05-apart']);
    assert.doesNotMatch(r.err, /overlap|waits its turn/);
  });
  await t.test('--force --reason starts it past the overlap, and its act says why', { skip: !hasTmux && 'needs tmux' }, () => {
    const r = P.raw(['worker', 's-02-overlaps', '--force', '--reason', 'the owner wants it today']);
    assert.equal(r.status, 0, r.err);
    const act = P.lines().filter((l) => l.type === 'act' && l.class === 'worker-slots' && (l.refs ?? []).includes('s-02-overlaps')).pop();
    assert.match(act?.what ?? '', /overlapping running s-01-running, with --force: the owner wants it today/);
  });
});

test('a ticket ahead in ready order that can\'t start now holds nobody back', () => {
  const P = orderProject('start-chain');
  P.ticket('c-01-run', 'lo', ['src/a.js']);
  P.ticket('c-02-head', 'hi', ['src/a.js', 'src/b.js']);
  P.ticket('c-03-behind', 'lo', ['src/b.js']);
  P.run('c-01-run');
  const r = P.row('c-03-behind');
  assert.equal(r.waits_turn, undefined);
  assert.equal(r.overlaps_active, undefined);
  assert.equal(P.move('c-03-behind').move, 'start-worker');
  assert.doesNotMatch(P.raw(['worker', 'c-03-behind']).err, /waits its turn|overlap/);
  // parked, the running one keeps nothing: the head can start, and the one behind now waits its turn
  const Q = orderProject('start-chain2');
  Q.ticket('c-01-run', 'lo', ['src/a.js']);
  Q.ticket('c-02-head', 'hi', ['src/a.js', 'src/b.js']);
  Q.ticket('c-03-behind', 'lo', ['src/b.js']);
  Q.run('c-01-run');
  Q.phase('c-01-run', 'build', 'parked', 500);
  assert.deepEqual(Q.row('c-03-behind').waits_turn, { behind: 'c-02-head', parts: ['src/b.js'] });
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

test('P F2 / R F2: an incident fix overlapping running work is startable on every surface; a p5 behind it waits its turn, alike everywhere', async (t) => {
  const P = orderProject('fix-start');
  P.ticket('c-01-held', 'lo', ['src/a.js']);
  P.ticket('c-02-run', 'lo', ['src/b.js']);
  P.ticket('c-06-lo', 'lo', ['src/c.js']);
  P.run('c-01-held');
  P.run('c-02-run');
  P.sup(['ticket', 'hold', 'c-01-held', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
  const HR = 3600000;
  const at = (ago, pfx, by) => `${pfx}-${new Date(Date.now() - ago).toISOString().slice(0, 23).replace(/[-:]/g, '').replace('T', '-').replace('.', '')}-${by}`;
  const hand = (by, o, ago) => P.F.hand(by, { id: o.type === 'ticket' ? o.id : at(ago, { problem: 'p', knowledge: 'k', decision: 'd' }[o.type], by), ...o }, ago);
  const inc = hand('supervisor', { type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 0.9 * HR);
  const rule = hand('owner', { type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 0.95 * HR);
  hand('supervisor', { type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment errors', authority: 'standing-rule', approved_by: rule, refs: [inc, 'c-05-fix'] }, 0.98 * HR);
  hand('supervisor', { type: 'ticket', id: 'c-05-fix', title: 'payment errors', feature: 'f-hi', component: 'web', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/a.js', 'src/b.js', 'src/c.js'], done_when: ['no errors'] }, 0.5 * HR);
  await t.test('the fix: ready, moves, auto-start and idle-capacity list it startable', () => {
    const r = P.ready();
    const fix = r.ready.find((x) => x.id === 'c-05-fix');
    assert.equal(fix.overlaps_active, undefined);
    assert.equal(fix.waits_turn, undefined);
    assert.doesNotMatch(P.raw(['ready']).out.split('\n').filter((l) => / c-05-fix /.test(l)).join('\n'), /overlap|waits its turn/);
    assert.equal(P.move('c-05-fix').move, 'start-worker');
    assert.equal(autoStart(r).start, 'c-05-fix');
    const m = P.metrics();
    if (!m.findings.some((f) => f.kind === 'memory-full')) assert.match(m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject))?.suggestion ?? '', /c-05-fix/);
  });
  await t.test('the p5 behind it: waits its turn on ready, ready --json, moves, auto-start and idle-capacity; worker never refuses it for that', () => {
    const r = P.ready();
    assert.deepEqual(r.ready.find((x) => x.id === 'c-06-lo').waits_turn, { behind: 'c-05-fix', parts: ['src/c.js'] });
    assert.match(P.raw(['ready']).out, /c-06-lo .*waits its turn for src\/c\.js behind c-05-fix/);
    assert.match(P.move('c-06-lo').words, /^Waits its turn for src\/c\.js behind c-05-fix$/);
    assert.match(autoStart(r).refusal('c-06-lo'), /^c-06-lo waits its turn for src\/c\.js behind c-05-fix$/);
    const m = P.metrics();
    if (!m.findings.some((f) => f.kind === 'memory-full')) assert.doesNotMatch(m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject))?.suggestion ?? '', /c-06-lo/);
    assert.doesNotMatch(P.raw(['worker', 'c-06-lo']).err, /touches overlap|waits its turn|--force/);
  });
  await t.test('worker c-05-fix is never refused', () => {
    const r = P.raw(['worker', 'c-05-fix']);
    assert.doesNotMatch(r.err, /touches overlap|waits its turn|--force/, r.err);
  });
});

// Q F1 and F2: A [x, y] (p1, older), D [y], and R [x], which depends on D and runs plan-ahead. A can't
// start (R runs on x outside its closure), so it holds nobody back: D starts, at once and 50 h on, and
// every surface says so.
test('Q F1/F2: a ticket ahead that can\'t start holds nobody back; every surface agrees, at +0 h and +50 h', async (t) => {
  const P = orderProject('q-three');
  P.ticket('q-01-a', 'hi', ['src/x.js', 'src/y.js']);
  P.ticket('q-02-d', 'lo', ['src/y.js']);
  P.ticket('q-03-r', 'lo', ['src/x.js'], { depends_on: ['q-02-d'] });
  P.run('q-03-r', 'spec');
  for (const hours of [0, 50]) {
    await t.test(`at +${hours} h`, () => {
      const r = P.ready(hours);
      const a = r.ready.find((x) => x.id === 'q-01-a'), d = r.ready.find((x) => x.id === 'q-02-d');
      assert.deepEqual(a.overlaps_active, ['q-03-r']);
      assert.equal(d.overlaps_active, undefined, 'its own dependent running is in its closure');
      assert.equal(d.waits_turn, undefined, 'A can\'t start, so it holds nobody back');
      assert.doesNotMatch(P.raw(['ready'], { hours }).out.split('\n').find((l) => / q-02-d /.test(l)) ?? '', /waits its turn|overlap/);
      assert.equal(P.move('q-02-d', hours).move, 'start-worker');
      const as = autoStart(r);
      assert.equal(as.start, 'q-02-d');
      assert.equal(as.refusal('q-02-d'), null);
      const m = P.metrics(hours);
      if (!m.findings.some((f) => f.kind === 'memory-full')) {
        const idle = m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
        assert.match(idle?.suggestion ?? '', /make workers for: q-02-d/);
        assert.doesNotMatch(idle.suggestion, /q-01-a/);
      }
      assert.ok(!m.findings.some((f) => f.kind === 'priority-inversion' && /q-02-d/.test(`${f.detail} ${f.suggestion}`)), 'nothing calls it stuck');
      const v = P.raw(['validate'], { hours });
      const said = `${v.out}\n${v.err}`;
      assert.ok(!said.split('\n').some((l) => /^error/.test(l) && /D4|share|concurrently/.test(l)), said);
      assert.match(said, /warning: q-01-a and q-02-d share "src\/y\.js" \/ "src\/y\.js": they take turns/);
    });
  }
  await t.test('worker q-02-d is not refused', () => {
    assert.doesNotMatch(P.raw(['worker', 'q-02-d'], { hours: 50 }).err, /overlap|waits its turn|--force/);
  });
});

// Q F3 and R F1: a held worker comes back on its release, so the release is the check.
test('Q F3 / R F1: releasing a held worker refused while a running ticket overlaps it, naming that ticket', () => {
  const P = orderProject('release');
  const until = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  P.ticket('h-01-x', 'hi', ['src/p.js']);
  P.ticket('h-02-y', 'lo', ['src/p.js']);
  P.ticket('h-03-new', 'lo', ['src/p.js']);
  P.run('h-01-x');
  P.sup(['ticket', 'hold', 'h-01-x', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', until]);
  P.run('h-02-y');
  const r = P.raw(['ticket', 'release', 'h-01-x']);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /h-01-x's touches overlap h-02-y, still running: release h-01-x once h-02-y merges/);
  assert.ok(P.lines().some((l) => l.type === 'ticket' && l.id === 'h-01-x' && l.held), 'still held');
  assert.notEqual(P.raw(['ticket', 'release', 'h-01-x', '--force']).status, 0, '--force needs a reason');
  // a held ticket that never started has no worker to bring back: its release is free, its start checked
  P.sup(['ticket', 'hold', 'h-03-new', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', until]);
  assert.equal(P.raw(['ticket', 'release', 'h-03-new']).status, 0);
  const f = P.raw(['ticket', 'release', 'h-01-x', '--force', '--reason', 'the owner wants both now']);
  assert.equal(f.status, 0, f.err);
  const act = P.lines().filter((l) => l.type === 'act' && (l.refs ?? []).includes('h-01-x')).pop();
  assert.match(act.what, /released ticket h-01-x: the owner wants both now, overlapping running h-02-y, with --force/);
});

// R F3: a plan-ahead start builds nothing yet, so it is never checked for overlap (as on main).
test('R F3: a plan-ahead start overlapping an unrelated running ticket starts', () => {
  const P = orderProject('plan-ahead-start');
  P.ticket('e-01-dep', 'hi', ['src/d.js']);
  P.ticket('e-02-plan', 'hi', ['src/p.js'], { depends_on: ['e-01-dep'] });
  P.ticket('e-03-run', 'lo', ['src/p.js']);
  P.run('e-03-run');
  const r = P.raw(['worker', 'e-02-plan']);
  assert.doesNotMatch(r.err, /touches overlap|waits its turn|--force/, r.err);
});
