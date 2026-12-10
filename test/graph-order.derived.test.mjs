// Footprints are kept apart when a worker starts, not by stored edges (planning.md D4): worker <id>
// refuses a ticket whose touches overlap a running one's, ready says which part it waits for behind
// which ticket, and two tickets that could run at once and share a footprint are a note in validate,
// never an error. graph --order lists every open edge, real or ordering-only, and --apply removes only
// the ordering-only edges a planner wrote, never one the supervisor added by hand. Through the real
// CLI, with the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';

// a run of the kit with only git on PATH: a start that gets past every refusal stops at "tmux not
// found", before it makes anything, so the test sees which refusal (if any) stopped it
const noTmux = (P, args) => {
  const bin = path.join(P.F.base, 'git-only-bin');
  if (!fs.existsSync(bin)) {
    fs.mkdirSync(bin, { recursive: true });
    const git = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    fs.symlinkSync(git, path.join(bin, 'git'));
  }
  const r = spawnSync(process.execPath, [path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: P.F.old, env: { ...P.F.env(P.F.SUP), PATH: bin }, encoding: 'utf8' });
  return { status: r.status, said: `${r.stdout}\n${r.stderr}` };
};
const validate = (P, env = {}) => ({ out: spawnSync(process.execPath, [path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), 'validate'], { cwd: P.F.old, env: { ...P.F.env(P.F.SUP), ...env }, encoding: 'utf8' }).stdout });

test('a shared footprint is a note, not an error; worker <id> refuses a start that overlaps a running ticket, and ready names the part and the ticket', () => {
  const P = orderProject('derived');
  P.ticket('k-01-run', 'hi', ['src/a.js', 'src/c.js']);
  P.ticket('k-02-lo', 'lo', ['src/a.js']);
  P.ticket('k-03-apart', 'lo', ['src/b.js']);
  P.ticket('k-04-hi', 'hi', ['src/b.js']);
  // nothing running: two pairs share a footprint, a note for each and no error (the fixture's
  // features have errors of their own: no design, no graph review)
  let v = validate(P);
  assert.match(v.out, /^note: k-01-run and k-02-lo can run concurrently and both touch "src\/a.js" \/ "src\/a.js": they take turns/m);
  assert.match(v.out, /^note: k-03-apart and k-04-hi can run concurrently/m);
  assert.doesNotMatch(v.out, /^(error|warning): .*(both touch|D4)/m);
  // a ticket's own gate notes only its own pairs
  v = validate(P, { DEVTEAM_GATE_TICKET: 'k-03-apart' });
  assert.doesNotMatch(v.out, /k-01-run and k-02-lo/);
  assert.match(v.out, /note: k-03-apart and k-04-hi/);
  // two merely ready tickets that share a part: either may start (ready's order says which first)
  assert.match(noTmux(P, ['worker', 'k-04-hi']).said, /tmux not found/);
  // one running: the other waits behind it, for the part they share, and worker <id> refuses it
  P.run('k-01-run');
  const row = P.row('k-02-lo');
  assert.deepEqual(row.waits_behind, [{ id: 'k-01-run', parts: ['src/a.js'] }]);
  assert.deepEqual(row.overlaps_active, ['k-01-run']);
  assert.match(P.sup(['ready']), /k-02-lo .*\(waits behind k-01-run for src\/a\.js: their touches overlap; start it once that merges\)/);
  assert.equal(P.row('k-03-apart').waits_behind, undefined);
  const before = P.logBytes();
  const no = noTmux(P, ['worker', 'k-02-lo']);
  assert.notEqual(no.status, 0);
  assert.match(no.said, /k-02-lo waits behind k-01-run for src\/a\.js: their touches overlap, so it starts once that merges\. To start it anyway, add --force/);
  assert.doesNotMatch(no.said, /tmux not found/);
  assert.equal(P.logBytes(), before, 'a refused start writes nothing');
  // --force gets past it (and on to the next step, here a machine with no tmux)
  assert.match(noTmux(P, ['worker', 'k-02-lo', '--force']).said, /tmux not found/);
  // a ticket that shares nothing with the running one starts
  assert.match(noTmux(P, ['worker', 'k-03-apart']).said, /tmux not found/);
  // two running tickets that overlap (touches widened after a start, or a forced start): a warning
  P.run('k-02-lo');
  v = validate(P);
  assert.doesNotMatch(v.out, /^error: .*(both touch|D4)/m);
  assert.match(v.out, /^warning: k-01-run and k-02-lo are both running and both touch "src\/a.js"/m);
});

test('graph --order: every open edge with its kind; --apply removes only the ordering-only edges a planner wrote, never one added by hand', () => {
  const P = orderProject('migrate', { hi: 1, lo: 5, pk: 7 });
  const plan = (goal, args, hours) => { const r = P.planner(goal, args, hours); assert.equal(r.status, 0, r.err); };
  const sup = (args, hours) => { const r = P.raw(args, { hours }); assert.equal(r.status, 0, r.err); };
  const body = (goal, touches, o = {}) => JSON.stringify({ title: 't', feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'], ...o });
  // the hi goal's tickets, planned first
  P.ticket('h-01-x', 'hi', ['src/x.js']);
  P.ticket('h-02-y', 'hi', ['src/y.js']);
  P.ticket('h-03-z', 'hi', ['src/z.js']);
  P.ticket('h-04-contract', 'hi', ['src/w.js'], { kind: 'contract' });
  P.ticket('h-05-v', 'hi', ['src/v.js']);
  P.ticket('h-06-merged', 'hi', ['src/u.js']);
  // 1. a planner's re-plan points its ticket at another feature's to keep a shared file apart: removed
  plan('lo', ['ticket', 'add', 'l-01-replan', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-01-replan', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  // 2. a planner's first line points at a ticket planned after its own: removed
  plan('lo', ['ticket', 'add', 'l-02-later', '--json', body('lo', ['src/t.js'], { depends_on: ['h-07-later'] })], 1);
  sup(['ticket', 'add', 'h-07-later', '--json', body('hi', ['src/t.js'])], 2);
  // 3. the supervisor added it by hand, to a ticket planned after: listed to check, never removed
  plan('lo', ['ticket', 'add', 'l-03-hand', '--json', body('lo', ['src/s.js'])], 1);
  sup(['ticket', 'add', 'h-08-hand', '--json', body('hi', ['src/s.js'])], 2);
  sup(['ticket', 'set', 'l-03-hand', '--json', JSON.stringify({ depends_on: ['h-08-hand'] })], 3);
  // 4. a planner removed it, then the supervisor put it back by hand: the hand is what counts
  plan('lo', ['ticket', 'add', 'l-04-back', '--json', body('lo', ['src/y.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: ['h-02-y'] })], 2);
  plan('lo', ['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: [] })], 3);
  sup(['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: ['h-02-y'] })], 4);
  // 5. on a planner's first line, to a ticket that already existed: listed to check
  plan('lo', ['ticket', 'add', 'l-05-first', '--json', body('lo', ['src/z.js'], { depends_on: ['h-03-z'] })], 1);
  // 6. real: the dependency is a contract ticket, shared file or not; and one sharing no footprint
  plan('lo', ['ticket', 'add', 'l-06-real', '--json', body('lo', ['src/w.js', 'src/r.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-06-real', '--json', JSON.stringify({ depends_on: ['h-04-contract', 'h-05-v'] })], 2);
  // 7. one feature: the planner's own order, kept
  plan('lo', ['ticket', 'add', 'l-07-first', '--json', body('lo', ['src/q.js'])], 1);
  plan('lo', ['ticket', 'add', 'l-08-second', '--json', body('lo', ['src/q.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-08-second', '--json', JSON.stringify({ depends_on: ['l-07-first'] })], 2);
  // 8. a dependency already merged: not an open edge
  plan('lo', ['ticket', 'add', 'l-09-closed', '--json', body('lo', ['src/u.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-09-closed', '--json', JSON.stringify({ depends_on: ['h-06-merged'] })], 2);
  P.land('h-06-merged', 3);
  // 9. removed, but the ticket frees nothing: it is held, or its goal is parked
  plan('lo', ['ticket', 'add', 'l-10-held', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-10-held', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  sup(['ticket', 'hold', 'l-10-held', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)], 3);
  plan('pk', ['ticket', 'add', 'p-11-parked', '--json', body('pk', ['src/x.js'])], 1);
  plan('pk', ['ticket', 'set', 'p-11-parked', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  P.F.owner(['goal', 'hold', P.G.pk, 'park', '--owner', '--reason', 'later']);
  const read = () => { const r = P.raw(['graph', '--order', '--json'], { hours: 5 }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); };
  const before = P.logBytes();
  const o = read();
  assert.equal(P.logBytes(), before, 'graph --order only reads');
  const of = (from, to) => o.edges.find((e) => e.from === from && e.to === to);
  const want = {
    'l-01-replan>h-01-x': ['ordering-only', 'remove'],
    'l-02-later>h-07-later': ['ordering-only', 'remove'],
    'l-03-hand>h-08-hand': ['ordering-only', 'check'],
    'l-04-back>h-02-y': ['ordering-only', 'check'],
    'l-05-first>h-03-z': ['ordering-only', 'check'],
    'l-06-real>h-04-contract': ['real', 'keep'],
    'l-06-real>h-05-v': ['real', 'keep'],
    'l-08-second>l-07-first': ['ordering-only', 'keep'],
    'l-10-held>h-01-x': ['ordering-only', 'remove'],
    'p-11-parked>h-01-x': ['ordering-only', 'remove'],
  };
  assert.deepEqual(Object.fromEntries(o.edges.map((e) => [`${e.from}>${e.to}`, [e.kind, e.proposal]])), want);
  assert.equal(of('l-09-closed', 'h-06-merged'), undefined, 'a merged dependency is no open edge');
  assert.deepEqual([o.remove, o.check, o.keep], [4, 3, 3]);
  assert.match(of('l-03-hand', 'h-08-hand').why, /added by hand \(supervisor/);
  assert.deepEqual(of('l-01-replan', 'h-01-x').files, ['src/x.js']);
  assert.deepEqual(o.freed, ['l-01-replan', 'l-02-later']);
  const text = P.raw(['graph', '--order'], { hours: 5 }).out;
  assert.match(text, /^remove l-01-replan on h-01-x {2}ordering-only \(shares src\/x\.js\): a planner's re-plan added it \(plan-f-lo\)$/m);
  assert.match(text, /^check {2}l-03-hand on h-08-hand /m);
  assert.match(text, /^the migration \(graph --order --apply\) removes 4, lists 3 to check by hand, keeps 3; it frees 2 tickets: l-01-replan, l-02-later$/m);
  // only the supervisor applies it
  const asOperator = P.raw(['graph', '--order', '--apply'], { hours: 5, role: { DEVTEAM_ROLE: 'operator' } });
  assert.notEqual(asOperator.status, 0);
  assert.equal(P.logBytes(), before);
  const asWorker = P.raw(['graph', '--order', '--apply'], { hours: 5, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'l-01-replan' } });
  assert.notEqual(asWorker.status, 0);
  assert.equal(P.logBytes(), before);
  const ap = P.raw(['graph', '--order', '--apply'], { hours: 5 });
  assert.equal(ap.status, 0, ap.err);
  assert.match(ap.out, /removed 4 edges from 4 tickets/);
  const deps = (id) => JSON.parse(P.sup(['ticket', 'show', id])).depends_on;
  assert.deepEqual(deps('l-01-replan'), []);
  assert.deepEqual(deps('l-02-later'), []);
  // every edge added by hand, or kept, is as it was
  assert.deepEqual(deps('l-03-hand'), ['h-08-hand']);
  assert.deepEqual(deps('l-04-back'), ['h-02-y']);
  assert.deepEqual(deps('l-05-first'), ['h-03-z']);
  assert.deepEqual(deps('l-06-real'), ['h-04-contract', 'h-05-v']);
  assert.deepEqual(deps('l-08-second'), ['l-07-first']);
  assert.deepEqual(deps('l-09-closed'), ['h-06-merged']);
  // one act, reversible, naming each edge removed
  const acts = P.lines().filter((l) => l.type === 'act' && /graph --order --apply/.test(l.what ?? ''));
  assert.equal(acts.length, 1);
  assert.equal(acts[0].class, 'replan-within-feature');
  assert.equal(acts[0].reversible, true);
  assert.deepEqual([...acts[0].refs].sort(), ['l-01-replan', 'l-02-later', 'l-10-held', 'p-11-parked']);
  assert.match(acts[0].what, /removed 4 ordering-only edges a planner wrote, from 4 tickets .*l-01-replan on h-01-x; l-02-later on h-07-later; l-10-held on h-01-x; p-11-parked on h-01-x/);
  // the two freed tickets are ready now; a second run has nothing to remove and writes nothing
  const ready = P.ready(5).ready.map((r) => r.id);
  assert.ok(ready.includes('l-01-replan') && ready.includes('l-02-later'), ready.join(', '));
  const after1 = P.logBytes();
  const again = P.raw(['graph', '--order', '--apply'], { hours: 6 });
  assert.equal(again.status, 0, again.err);
  assert.match(again.out, /no edge to remove; nothing was written/);
  assert.equal(P.logBytes(), after1);
  assert.notEqual(P.raw(['graph', '--apply'], { hours: 6 }).status, 0, '--apply goes with --order');
});
