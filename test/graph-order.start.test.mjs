// Where footprints could still collide once the order is worked out (graph-order): a start by hand
// (worker <id>) and the release of a held worker are checked against running tickets only (the order is
// advisory, never a refusal); --force --reason overrides each, and the act says so. Never checked: an
// incident fix, a plan-ahead start, a relaunch of a worker that was running. Through the real CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
  await t.test('validate never tells an incident fix to wait for the running ticket on its parts (S F4)', () => {
    const v = P.raw(['validate']);
    assert.match(`${v.out}\n${v.err}`, /c-02-run is running, so c-05-fix, an incident fix, can still start beside it \(they can collide\) \(D4\)/);
    assert.doesNotMatch(`${v.out}\n${v.err}`, /c-0[25]-[a-z]+ and c-0[25]-[a-z]+ share [^\n]*waits for it to merge/);
  });
  await t.test('worker c-05-fix is never refused', () => {
    const r = P.raw(['worker', 'c-05-fix']);
    assert.doesNotMatch(r.err, /touches overlap|waits its turn|--force/, r.err);
  });
});

// Q F1 and F2: A [x, y] (p1, older), D [y], and R [x], which depends on D and runs plan-ahead. R builds
// nothing yet, so it holds no parts (S F1): A can start, D waits its turn behind it (advisory: worker D
// is never refused), at once and 50 h on, and every surface says so.
test('Q F1/F2: a plan-ahead worker holds no parts; the order is advisory; every surface agrees, at +0 h and +50 h', async (t) => {
  const P = orderProject('q-three');
  P.ticket('q-01-a', 'hi', ['src/x.js', 'src/y.js']);
  P.ticket('q-02-d', 'lo', ['src/y.js']);
  P.ticket('q-03-r', 'lo', ['src/x.js'], { depends_on: ['q-02-d'] });
  P.run('q-03-r', 'spec');
  for (const hours of [0, 50]) {
    await t.test(`at +${hours} h`, () => {
      const r = P.ready(hours);
      const a = r.ready.find((x) => x.id === 'q-01-a'), d = r.ready.find((x) => x.id === 'q-02-d');
      assert.equal(a.overlaps_active, undefined, 'R plans ahead: it holds no parts');
      assert.equal(a.waits_turn, undefined);
      assert.equal(d.overlaps_active, undefined);
      assert.deepEqual(d.waits_turn, { behind: 'q-01-a', parts: ['src/y.js'] });
      assert.equal(P.move('q-01-a', hours).move, 'start-worker');
      assert.match(P.move('q-02-d', hours).words, /^Waits its turn for src\/y\.js behind q-01-a$/);
      const as = autoStart(r);
      assert.equal(as.start, 'q-01-a');
      assert.match(as.refusal('q-02-d'), /waits its turn for src\/y\.js behind q-01-a/);
      const m = P.metrics(hours);
      if (!m.findings.some((f) => f.kind === 'memory-full')) {
        const idle = m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
        assert.match(idle?.suggestion ?? '', /make workers for: q-01-a/);
        assert.doesNotMatch(idle.suggestion, /q-02-d/);
      }
      const v = P.raw(['validate'], { hours });
      const said = `${v.out}\n${v.err}`;
      assert.ok(!said.split('\n').some((l) => /^error/.test(l) && /D4|share|concurrently/.test(l)), said);
      assert.match(said, /warning: q-01-a and q-03-r share "src\/x\.js" \/ "src\/x\.js": they take turns/, 'R plans ahead: not "is running"');
    });
  }
  await t.test('worker q-02-d is not refused: the order never is', () => {
    assert.doesNotMatch(P.raw(['worker', 'q-02-d'], { hours: 50 }).err, /overlap|waits its turn|--force/);
  });
});

// S F1: D [y], E [x], R [x] depends on D, S [y] depends on E; R and S run plan-ahead. Neither builds, so
// neither holds parts: D and E both start (on main too), and no two refusals point at each other.
test('S F1: two plan-ahead workers across each other\'s dependencies hold no parts: D and E start, every surface agrees', async (t) => {
  const P = orderProject('s-cross');
  P.ticket('x-01-d', 'hi', ['src/y.js']);
  P.ticket('x-02-e', 'hi', ['src/x.js']);
  P.ticket('x-03-r', 'hi', ['src/x.js'], { depends_on: ['x-01-d'] });
  P.ticket('x-04-s', 'hi', ['src/y.js'], { depends_on: ['x-02-e'] });
  P.run('x-03-r', 'spec');
  P.run('x-04-s', 'spec');
  await t.test('ready, moves, auto-start, idle-capacity and validate', () => {
    const r = P.ready();
    for (const id of ['x-01-d', 'x-02-e']) {
      const row = r.ready.find((x) => x.id === id);
      assert.equal(row.overlaps_active, undefined, id);
      assert.equal(row.waits_turn, undefined, id);
      assert.doesNotMatch(P.raw(['ready']).out.split('\n').filter((l) => l.includes(` ${id} `)).join('\n'), /overlap|waits its turn/);
      assert.equal(P.move(id).move, 'start-worker', id);
    }
    const as = autoStart(r);
    assert.ok(['x-01-d', 'x-02-e'].includes(as.start), as.start);
    assert.equal(as.refusal('x-01-d'), null);
    assert.equal(as.refusal('x-02-e'), null);
    const m = P.metrics();
    if (!m.findings.some((f) => f.kind === 'memory-full')) assert.match(m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject))?.suggestion ?? '', /make workers for: (x-01-d, x-02-e|x-02-e, x-01-d)/);
    const v = P.raw(['validate']);
    assert.doesNotMatch(`${v.out}\n${v.err}`, /x-0[34]-[rs] is running/);
  });
  await t.test('worker D and worker E are not refused', () => {
    for (const id of ['x-01-d', 'x-02-e']) assert.doesNotMatch(P.raw(['worker', id]).err, /touches overlap|waits its turn|--force/, id);
  });
});

// T F1: a ticket ahead that can't start for its component's cap holds nobody back.
test('T F1: a ticket ahead held back by its component\'s cap holds nobody back', () => {
  const P = orderProject('t-cap');
  P.settings({ max_active_per_component: 1 });
  P.ticket('m-01-run', 'lo', ['src/z.js'], { component: 'api' });
  P.ticket('m-02-hi', 'hi', ['src/x.js'], { component: 'api' });
  P.ticket('m-03-lo', 'lo', ['src/x.js'], { component: 'web' });
  P.run('m-01-run');
  const r = P.ready();
  assert.equal(r.ready.find((x) => x.id === 'm-03-lo').waits_turn, undefined, 'm-02-hi can\'t start: api is full');
  assert.equal(P.move('m-03-lo').move, 'start-worker');
  assert.equal(P.move('m-02-hi').words, 'Waits for a worker slot');
  assert.equal(autoStart(r).refusal('m-03-lo'), null);
  const m = P.metrics();
  if (!m.findings.some((f) => f.kind === 'memory-full')) {
    const idle = m.findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
    assert.match(idle?.suggestion ?? '', /m-03-lo/);
    assert.doesNotMatch(idle.suggestion, /m-02-hi/);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready, 1);
});

// S F2 (Q F3, R F1): the release is never refused; the released worker's comeback is a start, so while a
// running ticket overlaps it, it waits for that one to merge, and no move owes what would be refused.
test('S F2: a release always goes through; the comeback waits for the running ticket on its part, and no move owes a refused start', async (t) => {
  const P = orderProject('release');
  const until = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  P.ticket('h-01-x', 'hi', ['src/p.js']);
  P.ticket('h-02-y', 'lo', ['src/p.js']);
  P.run('h-01-x');
  P.sup(['ticket', 'hold', 'h-01-x', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', until]);
  P.run('h-02-y');
  await t.test('the release goes through, and says what the worker waits for', () => {
    const r = P.raw(['ticket', 'release', 'h-01-x']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /^released h-01-x; its worker waits for h-02-y to merge, then worker h-01-x --resume$/m);
    assert.ok(!P.lines().filter((l) => l.type === 'ticket' && l.id === 'h-01-x' && 'held' in l).pop()?.held, 'released');
  });
  await t.test('ready and moves: released; waits for h-02-y to merge (never a resume the worker check refuses)', () => {
    const r = P.ready();
    assert.deepEqual(r.waiting.find((w) => w.id === 'h-01-x'), { id: 'h-01-x', why: 'released', waits_for: ['h-02-y'] });
    assert.match(P.raw(['ready']).out, /released\s+h-01-x  \(released; waits for h-02-y to merge, then worker h-01-x --resume\)/);
    const mv = P.move('h-01-x');
    assert.equal(mv.words, 'Released; waits for h-02-y to merge');
    assert.notEqual(mv.move, 'resume-worker');
    // h-01-x holds no parts until it is back: h-02-y's own row says nothing of it
    const v = P.raw(['validate']);
    assert.match(`${v.out}\n${v.err}`, /h-02-y is running, so the other waits for it to merge/);
  });
  await t.test('its comeback is refused naming h-02-y, --if-gone or not', () => {
    for (const args of [['worker', 'h-01-x', '--resume'], ['worker', 'h-01-x', '--resume', '--if-gone']]) {
      const r = P.raw(args);
      assert.notEqual(r.status, 0, args.join(' '));
      assert.match(r.err, /h-01-x's touches overlap h-02-y, still running: resume it once that merges/, args.join(' '));
    }
  });
  await t.test('once h-02-y merges, its move is a resume again, and the resume is not refused', () => {
    P.land('h-02-y');
    assert.equal(P.ready().waiting.find((w) => w.id === 'h-01-x'), undefined);
    assert.notEqual(P.move('h-01-x').words, 'Released; waits for h-02-y to merge');
    assert.doesNotMatch(P.raw(['worker', 'h-01-x', '--resume']).err, /touches overlap|--force/);
  });
});

test('a parked worker\'s resume move waits while a running ticket overlaps it, as the resume is refused', () => {
  const P = orderProject('parked-move');
  P.ticket('k-01-park', 'hi', ['src/p.js']);
  P.ticket('k-02-run', 'lo', ['src/p.js']);
  P.run('k-01-park');
  P.phase('k-01-park', 'build', 'parked', 500);
  P.run('k-02-run');
  assert.equal(P.move('k-01-park').words, 'Parked; waits for k-02-run to merge');
  assert.match(P.raw(['worker', 'k-01-park', '--resume']).err, /k-01-park's touches overlap k-02-run, still running/);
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
