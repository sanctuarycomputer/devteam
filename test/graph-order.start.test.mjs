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
  // parked, it is named as such, with the move that takes it on
  P.phase('c-01-run', 'build', 'parked', 500);
  assert.match(P.raw(['worker', 'c-03-behind']).err, /that one waits on c-01-run, reserved by c-01-run \(parked\), not running: start them once c-01-run merges or is ended: resume it \(worker c-01-run --resume\), or end it \(worker c-01-run --end\)/);
});

test('a started ticket keeps its parts while parked or held: nothing overlapping starts or resumes beside a running one', async (t) => {
  const P = orderProject('reserved');
  P.ticket('r-01-park', 'lo', ['src/p.js']);
  P.ticket('r-02-other', 'hi', ['src/p.js']);
  P.ticket('r-03-held', 'hi', ['src/h.js']);
  P.ticket('r-04-next', 'hi', ['src/h.js']);
  P.ticket('r-05-run', 'hi', ['src/r.js']);
  P.ticket('r-06-parked', 'hi', ['src/r.js']);
  P.run('r-01-park');
  P.run('r-03-held');
  P.run('r-06-parked');
  P.phase('r-06-parked', 'build', 'parked', 900);
  P.run('r-05-run');
  await t.test('a goal park: the parked worker\'s parts are not free', () => {
    P.F.owner(['goal', 'hold', P.G.lo, 'park', '--reason', 'the owner wants a look first', '--owner']);
    P.phase('r-01-park', 'build', 'parked', 800);
    assert.deepEqual(P.row('r-02-other').overlaps_active, ['r-01-park']);
    assert.notEqual(P.move('r-02-other').move, 'start-worker');
    const r = P.raw(['worker', 'r-02-other']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /r-02-other's touches overlap r-01-park, reserved by r-01-park \(parked\), not running/);
    assert.match(P.move('r-02-other').words, /^Waits for r-01-park, reserved by r-01-park \(parked\), not running$/);
    const f = P.metrics().findings.find((x) => x.kind === 'parts-reserved' && x.subject === 'r-01-park');
    assert.equal(f?.severity, 'medium');
    assert.match(f.detail, /^parts reserved by r-01-park \(parked\), not running: r-02-other waits on them$/);
    assert.match(f.suggestion, /resume it \(worker r-01-park --resume\), or end it \(worker r-01-park --end, or supersede it\), which frees its parts; or start r-02-other anyway \(worker r-02-other --force --reason "<why>"\); its goal is held/);
    assert.equal(P.metrics(25).findings.find((x) => x.kind === 'parts-reserved' && x.subject === 'r-01-park')?.severity, 'high', 'a p1 has waited on it a day');
  });
  await t.test('a hold on a running ticket: its parts are not free', () => {
    P.sup(['ticket', 'hold', 'r-03-held', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
    assert.deepEqual(P.row('r-04-next').overlaps_active, ['r-03-held']);
    assert.match(P.move('r-04-next').words, /^Waits for r-03-held, reserved by r-03-held \(held until \d{4}-\d{2}-\d{2}\), not running$/);
    assert.ok(!P.metrics().findings.some((x) => x.kind === 'idle-capacity' && /r-04-next/.test(`${x.suggestion}`)), 'idle-capacity does not list it');
    // its own move is the hold's release, never a resume
    assert.match(P.metrics().findings.find((x) => x.kind === 'parts-reserved' && x.subject === 'r-03-held')?.suggestion, /^release it \(ticket release r-03-held\), or end it \(worker r-03-held --end, or supersede it\), which frees its parts/);
    assert.match(P.raw(['worker', 'r-04-next']).err, /r-04-next's touches overlap r-03-held, reserved by r-03-held \(held until [-\d]+\), not running: start it once r-03-held merges or is ended: release it \(ticket release r-03-held\), or end it \(worker r-03-held --end\)/);
  });
  await t.test('an ended session frees its parts: the ticket waiting on it can start', () => {
    const d = new Date(Date.now() - 600000), at = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    P.F.hand('supervisor', { id: `a-${at}-supervisor`, type: 'act', class: 'worker-slots', what: 'made worker r-03-held in s:r-03-held', refs: ['r-03-held'], reversible: true }, 600000);
    const e = P.sup(['worker', 'r-03-held', '--end', '--reason', 'not wanted now']);
    assert.match(String(e?.out ?? e), /ended worker r-03-held/);
    assert.equal(P.row('r-04-next').overlaps_active, undefined);
    assert.equal(P.move('r-04-next').move, 'start-worker');
    assert.ok(!P.metrics().findings.some((x) => x.kind === 'parts-reserved' && x.subject === 'r-03-held'));
  });
  await t.test('a resume beside a running ticket on its part is refused, naming it; validate says the two can collide', () => {
    const r = P.raw(['worker', 'r-06-parked', '--resume']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /r-06-parked's touches overlap r-05-run, still running: resume it once that merges/);
    const v = P.raw(['validate']);
    assert.match(`${v.out}\n${v.err}`, /r-0[56]-[a-z]+ and r-0[56]-[a-z]+ have both started and not merged \(parked or held, a ticket keeps its parts\) and share "src\/r\.js" \/ "src\/r\.js": they can collide/);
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
  // held while it ran, then its window gone: --if-gone still relaunches it, where a plain resume is checked
  P.sup(['ticket', 'hold', 'l-01-one', '--reason', 'waits for the copy', '--for', 'external:the copy', '--until', new Date(Date.now() + 86400000).toISOString().slice(0, 10)]);
  assert.doesNotMatch(P.raw(['worker', 'l-01-one', '--resume', '--if-gone']).err, /touches overlap/);
  assert.match(P.raw(['worker', 'l-01-one', '--resume']).err, /l-01-one's touches overlap l-02-two, still running/);
  // ended, its parts are free and it is never relaunched: started again, it is checked as a new start
  P.sup(['ticket', 'release', 'l-01-one']);
  const d = new Date(Date.now() - 600000), at = `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  P.F.hand('supervisor', { id: `a-${at}-supervisor`, type: 'act', class: 'worker-slots', what: 'made worker l-01-one in s:l-01-one', refs: ['l-01-one'], reversible: true }, 600000);
  P.sup(['worker', 'l-01-one', '--end', '--reason', 'not wanted now']);
  assert.match(P.raw(['worker', 'l-01-one', '--resume']).err, /l-01-one's touches overlap l-02-two, still running: start it once that merges/);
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
