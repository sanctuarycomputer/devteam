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
  P.ticket('k-05-free', 'lo', ['src/e.js']);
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
  // two merely ready tickets that share a part: the first in ready's order may start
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
  // a ticket that shares nothing with the running one, but a part with a better ready one, waits its turn
  assert.match(noTmux(P, ['worker', 'k-03-apart']).said, /k-03-apart waits its turn behind k-04-hi for src\/b\.js/);
  // one that shares nothing with anything starts
  assert.match(noTmux(P, ['worker', 'k-05-free']).said, /tmux not found/);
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
  // 5. on a planner's first line, to a ticket that already existed, naming neither: removed
  plan('lo', ['ticket', 'add', 'l-05-first', '--json', body('lo', ['src/z.js'], { depends_on: ['h-03-z'] })], 1);
  // 6. real: the dependency is a contract ticket, shared file or not; and one sharing no footprint
  plan('lo', ['ticket', 'add', 'l-06-real', '--json', body('lo', ['src/w.js', 'src/r.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-06-real', '--json', JSON.stringify({ depends_on: ['h-04-contract', 'h-05-v'] })], 2);
  // 7. one feature: the order its planner chose may be real, so it is listed
  plan('lo', ['ticket', 'add', 'l-07-first', '--json', body('lo', ['src/q.js'])], 1);
  plan('lo', ['ticket', 'add', 'l-08-second', '--json', body('lo', ['src/q.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-08-second', '--json', JSON.stringify({ depends_on: ['l-07-first'] })], 2);
  // 8. a dependency already merged: not an open edge
  plan('lo', ['ticket', 'add', 'l-09-closed', '--json', body('lo', ['src/u.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-09-closed', '--json', JSON.stringify({ depends_on: ['h-06-merged'] })], 2);
  P.land('h-06-merged', 3);
  // 9. removed, but the ticket frees nothing: it is held, its goal is parked, or its worker is parked
  plan('lo', ['ticket', 'add', 'l-10-held', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-10-held', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  sup(['ticket', 'hold', 'l-10-held', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)], 3);
  plan('pk', ['ticket', 'add', 'p-11-parked', '--json', body('pk', ['src/x.js'])], 1);
  plan('pk', ['ticket', 'set', 'p-11-parked', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  P.F.owner(['goal', 'hold', P.G.pk, 'park', '--owner', '--reason', 'later']);
  plan('lo', ['ticket', 'add', 'l-16-parkedworker', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-16-parkedworker', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  P.phase('l-16-parkedworker', null, 'starting', 3000);
  P.phase('l-16-parkedworker', 'starting', 'parked', 2000);
  // 10. a planner wrote it, across features, but one ticket names the other: listed, never removed.
  // By its <component>-<NN> in notes, by its slug in a title, the other way round, and in a spec
  P.ticket('h-09-salience-state', 'hi', ['src/p.js']);
  P.ticket('h-11-rev-dep', 'hi', ['src/o.js'], { notes: 'l-14 builds its screen on this' });
  plan('lo', ['ticket', 'add', 'l-12-named', '--json', body('lo', ['src/x.js'], { notes: "needs h-01's parser" })], 1);
  plan('lo', ['ticket', 'set', 'l-12-named', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  plan('lo', ['ticket', 'add', 'l-13-slug', '--json', body('lo', ['src/p.js'], { title: 'Show the salience state on the card' })], 1);
  plan('lo', ['ticket', 'set', 'l-13-slug', '--json', JSON.stringify({ depends_on: ['h-09-salience-state'] })], 2);
  plan('lo', ['ticket', 'add', 'l-14-rev', '--json', body('lo', ['src/o.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-14-rev', '--json', JSON.stringify({ depends_on: ['h-11-rev-dep'] })], 2);
  plan('lo', ['ticket', 'add', 'l-17-spec', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-17-spec', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  const wt = path.join(P.F.base, 'l-17-spec-wt');
  P.F.g(['worktree', 'add', '-q', '-b', 'ticket/l-17-spec', wt, 'origin/main'], P.F.old);
  fs.mkdirSync(path.join(wt, 'docs/devteam/project/tickets/l-17-spec'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'docs/devteam/project/tickets/l-17-spec/spec.md'), '# Spec\n\nIt reads the parser H-01-X lands.\n');
  P.F.g(['add', '-A'], wt);
  P.F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'spec'], wt);
  // 11. a planner's edge the supervisor kept in a later set (adding another): still the planner's
  plan('lo', ['ticket', 'add', 'l-15-kept', '--json', body('lo', ['src/x.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-15-kept', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  sup(['ticket', 'set', 'l-15-kept', '--json', JSON.stringify({ depends_on: ['h-01-x', 'h-05-v'] })], 3);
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
    'l-05-first>h-03-z': ['ordering-only', 'remove'],
    'l-06-real>h-04-contract': ['real', 'keep'],
    'l-06-real>h-05-v': ['real', 'keep'],
    'l-08-second>l-07-first': ['ordering-only', 'check'],
    'l-10-held>h-01-x': ['ordering-only', 'remove'],
    'l-12-named>h-01-x': ['ordering-only', 'check'],
    'l-13-slug>h-09-salience-state': ['ordering-only', 'check'],
    'l-14-rev>h-11-rev-dep': ['ordering-only', 'check'],
    'l-15-kept>h-01-x': ['ordering-only', 'remove'],
    'l-15-kept>h-05-v': ['real', 'keep'],
    'l-16-parkedworker>h-01-x': ['ordering-only', 'remove'],
    'l-17-spec>h-01-x': ['ordering-only', 'check'],
    'p-11-parked>h-01-x': ['ordering-only', 'remove'],
  };
  assert.deepEqual(Object.fromEntries(o.edges.map((e) => [`${e.from}>${e.to}`, [e.kind, e.proposal]])), want);
  assert.equal(of('l-09-closed', 'h-06-merged'), undefined, 'a merged dependency is no open edge');
  assert.deepEqual([o.remove, o.check, o.keep], [7, 7, 3]);
  assert.deepEqual(o.unreadable_links, []);
  assert.match(of('l-03-hand', 'h-08-hand').why, /added by hand \(supervisor/);
  assert.match(of('l-12-named', 'h-01-x').why, /l-12-named names h-01-x/);
  assert.match(of('l-14-rev', 'h-11-rev-dep').why, /h-11-rev-dep names l-14-rev/);
  assert.deepEqual(of('l-01-replan', 'h-01-x').files, ['src/x.js']);
  assert.deepEqual(o.freed, ['l-01-replan', 'l-02-later', 'l-05-first']);
  const text = P.raw(['graph', '--order'], { hours: 5 }).out;
  assert.match(text, /^remove l-01-replan on h-01-x {2}ordering-only \(shares src\/x\.js\): a planner \(plan-f-lo\) wrote it, across features, and neither ticket names the other$/m);
  assert.match(text, /^check {2}l-03-hand on h-08-hand /m);
  assert.match(text, /^the migration \(graph --order --apply\) removes 7, lists 7 to check by hand, keeps 3; it frees 3 tickets: l-01-replan, l-02-later, l-05-first$/m);
  assert.doesNotMatch(text, /WARNING/);
  // only the supervisor applies it
  const asOperator = P.raw(['graph', '--order', '--apply'], { hours: 5, role: { DEVTEAM_ROLE: 'operator' } });
  assert.notEqual(asOperator.status, 0);
  assert.equal(P.logBytes(), before);
  const asWorker = P.raw(['graph', '--order', '--apply'], { hours: 5, role: { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'l-01-replan' } });
  assert.notEqual(asWorker.status, 0);
  assert.equal(P.logBytes(), before);
  const ap = P.raw(['graph', '--order', '--apply'], { hours: 5 });
  assert.equal(ap.status, 0, ap.err);
  assert.match(ap.out, /removed 7 edges from 7 tickets/);
  const deps = (id) => JSON.parse(P.sup(['ticket', 'show', id])).depends_on;
  for (const id of ['l-01-replan', 'l-02-later', 'l-05-first', 'l-10-held', 'p-11-parked', 'l-16-parkedworker']) assert.deepEqual(deps(id), [], id);
  assert.deepEqual(deps('l-15-kept'), ['h-05-v']);
  // every edge added by hand, named, of one feature or real, is as it was
  assert.deepEqual(deps('l-03-hand'), ['h-08-hand']);
  assert.deepEqual(deps('l-04-back'), ['h-02-y']);
  assert.deepEqual(deps('l-06-real'), ['h-04-contract', 'h-05-v']);
  assert.deepEqual(deps('l-08-second'), ['l-07-first']);
  assert.deepEqual(deps('l-09-closed'), ['h-06-merged']);
  assert.deepEqual(deps('l-12-named'), ['h-01-x']);
  assert.deepEqual(deps('l-13-slug'), ['h-09-salience-state']);
  assert.deepEqual(deps('l-14-rev'), ['h-11-rev-dep']);
  assert.deepEqual(deps('l-17-spec'), ['h-01-x']);
  // one act, reversible, naming each edge removed, written before the sets it names
  const lines = P.lines();
  const acts = lines.filter((l) => l.type === 'act' && /graph --order --apply/.test(l.what ?? ''));
  assert.equal(acts.length, 1);
  assert.equal(acts[0].class, 'replan-within-feature');
  assert.equal(acts[0].reversible, true);
  assert.deepEqual([...acts[0].refs].sort(), ['l-01-replan', 'l-02-later', 'l-05-first', 'l-10-held', 'l-15-kept', 'l-16-parkedworker', 'p-11-parked']);
  assert.match(acts[0].what, /removed 7 ordering-only edges a planner wrote, from 7 tickets .*l-01-replan on h-01-x; l-02-later on h-07-later; l-05-first on h-03-z/);
  const actAt = lines.indexOf(acts[0]);
  const sets = lines.filter((l) => l.type === 'ticket' && l.op === 'set' && l.by === 'supervisor' && acts[0].refs.includes(l.id) && l.at >= acts[0].at);
  assert.equal(sets.length, 7);
  for (const l of sets) assert.ok(lines.indexOf(l) > actAt, `${l.id}: its set comes after the act`);
  // the freed tickets are ready now; a second run has nothing to remove and writes nothing
  const ready = P.ready(5).ready.map((r) => r.id);
  for (const id of ['l-01-replan', 'l-02-later', 'l-05-first']) assert.ok(ready.includes(id), `${id}: ${ready.join(', ')}`);
  const after1 = P.logBytes();
  const again = P.raw(['graph', '--order', '--apply'], { hours: 6 });
  assert.equal(again.status, 0, again.err);
  assert.match(again.out, /no edge to remove; nothing was written/);
  assert.equal(P.logBytes(), after1);
  // a repo link this machine can't read: its merged tickets would count as open, so graph --order says
  // so loudly, and --apply refuses
  P.F.g(['pull', '-q', '--ff-only', 'origin', 'main'], P.F.old);
  P.settings({ components: { web: { owns: ['src/**'] }, ghost: { link: 'ghost' } }, links: { ghost: { kind: 'repo', title: 'Ghost', remote: path.join(P.F.base, 'ghost.git'), path: '../ghost-missing' } } });
  const blind = P.raw(['graph', '--order', '--json'], { hours: 6 });
  assert.equal(blind.status, 0, blind.err);
  assert.deepEqual(JSON.parse(blind.out).unreadable_links, ['ghost']);
  assert.match(blind.err, /WARNING: 1 repo link can't be read here \(ghost\): its merged tickets count as open, so these counts are unreliable/);
  assert.match(P.raw(['graph', '--order'], { hours: 6 }).out, /^WARNING: 1 repo link can't be read here \(ghost\)/m);
  const blindApply = P.raw(['graph', '--order', '--apply'], { hours: 6 });
  assert.notEqual(blindApply.status, 0);
  assert.match(blindApply.err, /graph --order --apply: WARNING/);
  assert.equal(P.logBytes(), after1);
  assert.notEqual(P.raw(['graph', '--apply'], { hours: 6 }).status, 0, '--apply goes with --order');
});

test('every start and resume is checked: a parked, stopped or held worker frees its parts, and coming back past a ticket that took them is refused; a start in flight holds its parts', () => {
  const P = orderProject('resume');
  P.ticket('r-01-a', 'hi', ['src/a.js']);
  P.ticket('r-02-b', 'lo', ['src/a.js']);
  P.ticket('r-03-c', 'hi', ['src/c.js']);
  P.ticket('r-04-d', 'lo', ['src/c.js']);
  P.ticket('r-05-e', 'hi', ['src/e.js']);
  P.ticket('r-06-f', 'lo', ['src/e.js']);
  P.ticket('r-07-g', 'hi', ['src/g.js']);
  P.ticket('r-08-h', 'lo', ['src/g.js']);
  // park then resume: r-01-a's worker parked, r-02-b started on its part; r-01-a may not come back
  P.phase('r-01-a', null, 'starting', 60000);
  P.phase('r-01-a', 'starting', 'parked', 30000);
  P.run('r-02-b');
  for (const args of [['worker', 'r-01-a', '--resume'], ['worker', 'r-01-a']]) {
    const no = noTmux(P, args);
    assert.notEqual(no.status, 0, args.join(' '));
    assert.match(no.said, /r-01-a waits behind r-02-b for src\/a\.js: their touches overlap/, args.join(' '));
  }
  assert.match(noTmux(P, ['worker', 'r-01-a', '--resume', '--force']).said, /tmux not found/);
  // a relaunch of a worker that never stopped (accounts-tick's --replace-agent, --if-gone) holds its
  // parts already: not checked, even beside a ticket it overlaps (here r-01-a, forced, runs beside r-02-b)
  P.run('r-01-a');
  for (const flag of ['--replace-agent', '--if-gone']) assert.doesNotMatch(noTmux(P, ['worker', 'r-01-a', '--resume', flag]).said, /waits behind/, flag);
  assert.match(noTmux(P, ['worker', 'r-01-a', '--resume']).said, /r-01-a waits behind r-02-b/);
  // stopped then started again: r-03-c's worker ran and stopped (done, its PR in review), r-04-d
  // started on its part; a new start of r-03-c (review fixes) is refused
  P.run('r-03-c');
  P.phase('r-03-c', 'build', 'done', 500);
  P.run('r-04-d');
  assert.match(noTmux(P, ['worker', 'r-03-c']).said, /r-03-c waits behind r-04-d for src\/c\.js/);
  // release a held ticket whose worker is still alive while another took its part: refused, --force logged
  P.run('r-05-e');
  const hold = P.raw(['ticket', 'hold', 'r-05-e', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
  assert.equal(hold.status, 0, hold.err);
  P.run('r-06-f');
  const before = P.logBytes();
  const rel = P.raw(['ticket', 'release', 'r-05-e']);
  assert.notEqual(rel.status, 0);
  assert.match(rel.err, /r-05-e's worker is still alive, and r-06-f for src\/e\.js started on its parts while it was held/);
  assert.equal(P.logBytes(), before, 'a refused release writes nothing');
  const forced = P.raw(['ticket', 'release', 'r-05-e', '--force']);
  assert.equal(forced.status, 0, forced.err);
  assert.ok(P.lines().some((l) => l.type === 'act' && /released ticket r-05-e, with --force while its touches overlap r-06-f, running/.test(l.what ?? '')));
  // a held ticket whose worker never started holds nothing to give back: it releases (worker <id> checks its start)
  const hold2 = P.raw(['ticket', 'hold', 'r-07-g', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
  assert.equal(hold2.status, 0, hold2.err);
  P.run('r-08-h');
  const rel2 = P.raw(['ticket', 'release', 'r-07-g']);
  assert.equal(rel2.status, 0, rel2.err);
});

test('a start in flight holds its parts; a ready ticket waits its turn behind a better one on the same part, and the order never deadlocks', () => {
  const P = orderProject('turn');
  P.ticket('t-01-hi', 'hi', ['src/a.js']);
  P.ticket('t-02-lo', 'lo', ['src/a.js', 'src/b.js']);
  P.ticket('t-03-lo', 'lo', ['src/b.js']);
  P.ticket('t-04-x', 'hi', ['src/x.js']);
  P.ticket('t-05-y', 'lo', ['src/x.js']);
  // a start in flight (another process making t-04-x's worker now) holds its parts: t-05-y waits behind it
  const dir = path.join(P.F.old, 'docs/devteam/run/starting');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `t-04-x.${process.pid}.json`), JSON.stringify({ name: 't-04-x', role: 'worker', id: 't-04-x', by: 'supervisor', at: new Date().toISOString(), pid: process.pid }));
  assert.match(noTmux(P, ['worker', 't-05-y']).said, /t-05-y waits behind t-04-x for src\/x\.js/);
  fs.rmSync(path.join(dir, `t-04-x.${process.pid}.json`));
  // t-01-hi is first on src/a.js; t-02-lo waits its turn; t-03-lo shares only src/b.js with t-02-lo,
  // which is ahead of it, so it waits too: a row keeps its place whether or not it can start
  let r = P.ready();
  const row = (id) => r.ready.find((x) => x.id === id);
  assert.equal(row('t-01-hi').waits_turn, undefined);
  assert.deepEqual(row('t-02-lo').waits_turn, { behind: 't-01-hi', parts: ['src/a.js'] });
  assert.deepEqual(row('t-03-lo').waits_turn, { behind: 't-02-lo', parts: ['src/b.js'] });
  assert.match(P.sup(['ready']), /t-02-lo .*\(waits its turn behind t-01-hi for src\/a\.js: ahead of it in ready's order; start that one first\)/);
  assert.match(P.move('t-02-lo').words, /^Waits its turn behind t-01-hi for src\/a\.js$/);
  assert.equal(P.move('t-01-hi').move, 'start-worker');
  assert.match(P.sup(['status']), /^waiting +t-02-lo +\[waits its turn behind t-01-hi for src\/a\.js\]/m);
  const before = P.logBytes();
  const no = noTmux(P, ['worker', 't-02-lo']);
  assert.notEqual(no.status, 0);
  assert.match(no.said, /t-02-lo waits its turn behind t-01-hi for src\/a\.js: that ticket is ahead of it in ready's order/);
  assert.equal(P.logBytes(), before);
  assert.match(noTmux(P, ['worker', 't-02-lo', '--force']).said, /tmux not found/);
  assert.match(noTmux(P, ['worker', 't-01-hi']).said, /tmux not found/);
  // no deadlock: each step the first on every part can start, and the queue drains in order
  P.run('t-01-hi');
  r = P.ready();
  assert.deepEqual(row('t-02-lo').overlaps_active, ['t-01-hi']);
  assert.deepEqual(row('t-03-lo').waits_turn, { behind: 't-02-lo', parts: ['src/b.js'] });
  P.land('t-01-hi', 1);
  r = P.ready(1);
  assert.equal(row('t-02-lo').waits_turn, undefined);
  assert.equal(row('t-02-lo').overlaps_active, undefined);
  P.run('t-02-lo', 'build', 1);
  P.land('t-02-lo', 2);
  r = P.ready(2);
  assert.equal(row('t-03-lo').waits_turn, undefined);
  assert.equal(row('t-03-lo').overlaps_active, undefined);
});
