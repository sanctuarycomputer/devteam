// Footprints are kept apart when a worker starts, not by stored edges (planning.md D4): worker <id>
// refuses a ticket whose touches overlap a running one's, ready says which part it waits for behind
// which ticket, and two tickets that could run at once and share a footprint are a note in validate,
// never an error. A ticket holds its parts exactly while a live worker can write them, and a ready
// ticket yields its turn only to a better one that can start now. graph --order lists every open edge,
// each ordering-only one a candidate with its evidence, and removes nothing. Through the real CLI, with
// the clock moved forward (never slept).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { orderProject } from './lib/graph-order.mjs';
import { multiFixture } from './lib/kit.mjs';

// a run of the kit whose tmux answers every question but -V: a start that gets past every refusal
// stops at "tmux not found", before it makes anything, so the test sees which refusal (if any)
// stopped it, while the windows (which workers are live) still read
const noTmux = (P, args) => {
  const bin = path.join(P.F.base, 'no-start-bin');
  if (!fs.existsSync(bin)) {
    fs.mkdirSync(bin, { recursive: true });
    const which = (x) => spawnSync('sh', ['-c', `command -v ${x}`], { encoding: 'utf8' }).stdout.trim();
    fs.symlinkSync(which('git'), path.join(bin, 'git'));
    fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\n[ "$1" = "-V" ] && exit 1\nexec ${JSON.stringify(which('tmux'))} "$@"\n`, { mode: 0o755 });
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
  assert.match(P.sup(['ready']), /k-02-lo .*\(waits behind k-01-run for src\/a\.js: their touches overlap and its worker is live; start it once that window closes or that ticket merges\)/);
  assert.equal(P.row('k-03-apart').waits_behind, undefined);
  const before = P.logBytes();
  const no = noTmux(P, ['worker', 'k-02-lo']);
  assert.notEqual(no.status, 0);
  assert.match(no.said, /k-02-lo waits behind k-01-run for src\/a\.js: their touches overlap and its worker is live, so it starts once that window closes or that ticket merges\. To start it anyway, add --force/);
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
  assert.match(v.out, /^warning: k-01-run and k-02-lo both hold their parts \(live, in a code phase\) and both touch "src\/a.js"/m);
});

test('graph --order: every open edge with its kind; each ordering-only one a candidate with its evidence (who added it, the parts, the lines naming the other); it removes nothing', () => {
  const P = orderProject('migrate', { hi: 1, lo: 5, pk: 7 });
  const plan = (goal, args, hours) => { const r = P.planner(goal, args, hours); assert.equal(r.status, 0, r.err); };
  const sup = (args, hours) => { const r = P.raw(args, { hours }); assert.equal(r.status, 0, r.err); };
  const body = (goal, touches, o = {}) => JSON.stringify({ title: 't', feature: `f-${goal}`, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches, done_when: ['its test passes in CI'], ...o });
  P.ticket('h-01-x', 'hi', ['src/x.js']);
  P.ticket('h-02-y', 'hi', ['src/y.js']);
  P.ticket('h-04-contract', 'hi', ['src/w.js'], { kind: 'contract' });
  P.ticket('h-05-v', 'hi', ['src/v.js']);
  P.ticket('h-06-merged', 'hi', ['src/u.js']);
  P.ticket('h-09-salience-state', 'hi', ['src/p.js']);
  P.ticket('h-736-hub', 'hi', ['src/h.js']);
  P.ticket('h-11-rev-dep', 'hi', ['src/o.js'], { notes: 'l-14 builds its screen on this' });
  // a planner's edge across features, naming nothing: a clean candidate
  plan('lo', ['ticket', 'add', 'l-01-replan', '--json', body('lo', ['src/x.js'], { notes: 'The h-01-y parser and the salience state are other work.' })], 1);
  plan('lo', ['ticket', 'set', 'l-01-replan', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  // the supervisor's, by hand; and a planner's the supervisor put back by hand (the line that last added it decides)
  plan('lo', ['ticket', 'add', 'l-03-hand', '--json', body('lo', ['src/y.js'])], 1);
  sup(['ticket', 'set', 'l-03-hand', '--json', JSON.stringify({ depends_on: ['h-02-y'] })], 3);
  plan('lo', ['ticket', 'add', 'l-04-back', '--json', body('lo', ['src/y.js'])], 1);
  plan('lo', ['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: ['h-02-y'] })], 2);
  plan('lo', ['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: [] })], 3);
  sup(['ticket', 'set', 'l-04-back', '--json', JSON.stringify({ depends_on: ['h-02-y'] })], 4);
  // a planner's edge the supervisor kept in a later set (adding another): still the planner's (M5)
  plan('lo', ['ticket', 'add', 'l-15-kept', '--json', body('lo', ['src/x.js'], { notes: 'Shares a file.\nAfter h-01-x for order only,\nnothing of it is used.' })], 1);
  plan('lo', ['ticket', 'set', 'l-15-kept', '--json', JSON.stringify({ depends_on: ['h-01-x'] })], 2);
  sup(['ticket', 'set', 'l-15-kept', '--json', JSON.stringify({ depends_on: ['h-01-x', 'h-05-v'] })], 3);
  // real: the dependency is a contract ticket, shared file or not; and one sharing no footprint
  plan('lo', ['ticket', 'add', 'l-06-real', '--json', body('lo', ['src/w.js', 'src/r.js'], { depends_on: ['h-04-contract', 'h-05-v'] })], 1);
  // one feature
  plan('lo', ['ticket', 'add', 'l-07-first', '--json', body('lo', ['src/q.js'])], 1);
  plan('lo', ['ticket', 'add', 'l-08-second', '--json', body('lo', ['src/q.js'], { depends_on: ['l-07-first'] })], 1);
  // a merged dependency: not an open edge
  plan('lo', ['ticket', 'add', 'l-09-closed', '--json', body('lo', ['src/u.js'], { depends_on: ['h-06-merged'] })], 1);
  P.land('h-06-merged', 3);
  // named: by <component>-<NN> in notes, by slug in a title, the other way round, by bare number, in a spec
  plan('lo', ['ticket', 'add', 'l-12-named', '--json', body('lo', ['src/x.js'], { notes: "needs h-01's parser", depends_on: ['h-01-x'] })], 1);
  plan('lo', ['ticket', 'add', 'l-13-slug', '--json', body('lo', ['src/p.js'], { title: 'Show the salience-state on the card', notes: 'The salience state stays as is.', depends_on: ['h-09-salience-state'] })], 1);
  plan('lo', ['ticket', 'add', 'l-14-rev', '--json', body('lo', ['src/o.js'], { depends_on: ['h-11-rev-dep'] })], 1);
  plan('lo', ['ticket', 'add', 'l-18-bare', '--json', body('lo', ['src/h.js'], { notes: 'after 736 lands, reuse its socket', depends_on: ['h-736-hub'] })], 1);
  // whole tokens only: 819 inside 819%, 4,819, 8190 or v2.819 names nothing
  P.ticket('h-819-rows', 'hi', ['src/n.js']);
  plan('lo', ['ticket', 'add', 'l-19-decoy', '--json', body('lo', ['src/n.js'], { notes: 'Up 819% on 4,819 rows, not 8190 nor v2.819.', depends_on: ['h-819-rows'] })], 1);
  plan('lo', ['ticket', 'add', 'l-17-spec', '--json', body('lo', ['src/x.js'], { depends_on: ['h-01-x'] })], 1);
  const wt = path.join(P.F.base, 'l-17-spec-wt');
  P.F.g(['worktree', 'add', '-q', '-b', 'ticket/l-17-spec', wt, 'origin/main'], P.F.old);
  fs.mkdirSync(path.join(wt, 'docs/devteam/project/tickets/l-17-spec'), { recursive: true });
  fs.writeFileSync(path.join(wt, 'docs/devteam/project/tickets/l-17-spec/spec.md'), '# Spec\n\nIt reads the parser H-01-X lands.\n');
  P.F.g(['add', '-A'], wt);
  P.F.g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'spec'], wt);
  // named in its feature's design: "these edges stay"
  sup(['feature', 'add', 'f-de', '--json', JSON.stringify({ title: 'Designed', goals: [P.G.lo], design: 'project/designs/f-de.md', stories: [{ id: 'DE-S1', text: 'it works', release: 'v1.0.0' }] })]);
  fs.mkdirSync(path.join(P.F.old, 'docs/devteam/project/designs'), { recursive: true });
  fs.writeFileSync(path.join(P.F.old, 'docs/devteam/project/designs/f-de.md'), '# Designed\n\nd-01 waits on h-05-v: these edges stay.\n');
  plan('de', ['ticket', 'add', 'd-01-design', '--json', body('de', ['src/v.js'], { feature: 'f-de', depends_on: ['h-05-v'] })], 1);
  // held, a parked goal's, and one whose worker is parked: candidates all the same, freed by nothing
  plan('pk', ['ticket', 'add', 'p-11-parked', '--json', body('pk', ['src/x.js'], { depends_on: ['h-01-x'] })], 1);
  P.F.owner(['goal', 'hold', P.G.pk, 'park', '--owner', '--reason', 'later']);
  plan('lo', ['ticket', 'add', 'l-10-held', '--json', body('lo', ['src/x.js'], { depends_on: ['h-01-x'] })], 1);
  sup(['ticket', 'hold', 'l-10-held', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)], 2);
  plan('lo', ['ticket', 'add', 'l-16-parkedworker', '--json', body('lo', ['src/x.js'], { depends_on: ['h-01-x'] })], 1);
  P.phase('l-16-parkedworker', null, 'starting', 3000);
  P.phase('l-16-parkedworker', 'starting', 'parked', 2000);
  const read = () => { const r = P.raw(['graph', '--order', '--json'], { hours: 5 }); assert.equal(r.status, 0, r.err); return JSON.parse(r.out); };
  const before = P.logBytes();
  const o = read();
  assert.equal(P.logBytes(), before, 'graph --order only reads');
  const of = (from, to) => o.edges.find((e) => e.from === from && e.to === to);
  const want = {
    'd-01-design>h-05-v': 'ordering-only', 'l-01-replan>h-01-x': 'ordering-only', 'l-03-hand>h-02-y': 'ordering-only', 'l-04-back>h-02-y': 'ordering-only',
    'l-10-held>h-01-x': 'ordering-only', 'l-16-parkedworker>h-01-x': 'ordering-only', 'l-06-real>h-04-contract': 'real', 'l-06-real>h-05-v': 'real', 'l-08-second>l-07-first': 'ordering-only', 'l-12-named>h-01-x': 'ordering-only',
    'l-13-slug>h-09-salience-state': 'ordering-only', 'l-14-rev>h-11-rev-dep': 'ordering-only', 'l-15-kept>h-01-x': 'ordering-only', 'l-15-kept>h-05-v': 'real',
    'l-17-spec>h-01-x': 'ordering-only', 'l-18-bare>h-736-hub': 'ordering-only', 'l-19-decoy>h-819-rows': 'ordering-only', 'p-11-parked>h-01-x': 'ordering-only',
  };
  assert.deepEqual(Object.fromEntries(o.edges.map((e) => [`${e.from}>${e.to}`, e.kind])), want);
  assert.equal(of('l-09-closed', 'h-06-merged'), undefined, 'a merged dependency is no open edge');
  // who added it: the line that last added it
  assert.deepEqual([of('l-01-replan', 'h-01-x').added_by, of('l-01-replan', 'h-01-x').by_hand, of('l-01-replan', 'h-01-x').added_on], ['plan-f-lo', false, 'set']);
  assert.deepEqual([of('l-03-hand', 'h-02-y').added_by, of('l-03-hand', 'h-02-y').by_hand], ['supervisor', true]);
  assert.deepEqual([of('l-04-back', 'h-02-y').added_by, of('l-04-back', 'h-02-y').by_hand], ['supervisor', true]);
  assert.deepEqual([of('l-15-kept', 'h-01-x').added_by, of('l-15-kept', 'h-01-x').by_hand], ['plan-f-lo', false]);
  assert.equal(of('l-08-second', 'l-07-first').same_feature, true);
  assert.equal(of('l-01-replan', 'h-01-x').same_feature, false);
  assert.deepEqual(of('l-01-replan', 'h-01-x').files, ['src/x.js']);
  assert.deepEqual(of('l-01-replan', 'h-01-x').mentions, []);
  assert.deepEqual(of('l-19-decoy', 'h-819-rows').mentions, []);
  // the whole sentences that name the other, wherever they are; one that says it is for order only marks it
  assert.deepEqual(of('l-15-kept', 'h-01-x').mentions.map((m) => m.line), ['After h-01-x for order only, nothing of it is used.']);
  assert.deepEqual(o.edges.filter((e) => e.notes_say_ordering_only).map((e) => e.from), ['l-15-kept']);
  const said = (from, to) => of(from, to).mentions.map((m) => `${m.in} ${m.where}: ${m.line}`);
  assert.deepEqual(said('l-12-named', 'h-01-x'), ["l-12-named notes: needs h-01's parser"]);
  assert.deepEqual(said('l-13-slug', 'h-09-salience-state'), ['l-13-slug title: Show the salience-state on the card']);
  assert.deepEqual(said('l-14-rev', 'h-11-rev-dep'), ['h-11-rev-dep notes: l-14 builds its screen on this']);
  assert.deepEqual(said('l-18-bare', 'h-736-hub'), ['l-18-bare notes: after 736 lands, reuse its socket']);
  assert.deepEqual(said('l-17-spec', 'h-01-x'), ['l-17-spec spec.md: It reads the parser H-01-X lands.']);
  assert.deepEqual(said('d-01-design', 'h-05-v'), ['d-01-design design of f-de: d-01 waits on h-05-v: these edges stay.']);
  assert.deepEqual([o.real, o.candidates, o.by_hand, o.same_feature, o.mentioned, o.notes_say_ordering_only, o.clean], [3, 15, 2, 1, 7, 1, 5]);
  assert.deepEqual(o.freed_if_all_removed, ['d-01-design', 'l-01-replan', 'l-03-hand', 'l-04-back', 'l-08-second', 'l-12-named', 'l-13-slug', 'l-14-rev', 'l-17-spec', 'l-18-bare', 'l-19-decoy']);
  assert.deepEqual([o.unreadable_links, o.stale_links], [[], []]);
  const text = P.raw(['graph', '--order'], { hours: 5 }).out;
  assert.match(text, /^candidate l-12-named on h-01-x {2}\(across features; added by plan-f-lo on \d{4}-\d\d-\d\d, first line\)\n {2}shares: src\/x\.js\n {2}l-12-named notes: needs h-01's parser$/m);
  assert.match(text, /^candidate l-03-hand on h-02-y {2}\(across features; added by supervisor on .*, set, by hand\)$/m);
  assert.match(text, /^candidate l-15-kept on h-01-x {2}\(across features; added by plan-f-lo on .*; notes say ordering-only\)$/m);
  assert.match(text, /^18 open edges: 3 real, 15 ordering-only candidates to read \(2 added by hand, 1 within one feature, 7 where one ticket's words name the other, 1 of them saying it is for order only; 5 with none of these\)$/m);
  assert.match(text, /^nothing is removed here: read each candidate, and remove one that nothing needs with ticket set <id>/m);
  assert.doesNotMatch(text, /WARNING/);
  // --apply is gone: refused, nothing written
  const ap = P.raw(['graph', '--order', '--apply'], { hours: 5 });
  assert.notEqual(ap.status, 0);
  assert.match(ap.err, /graph --order only reads: remove an edge by hand/);
  assert.equal(P.logBytes(), before);
  // a repo link this machine can't read: its merged tickets would count as open, said loudly
  P.F.g(['pull', '-q', '--ff-only', 'origin', 'main'], P.F.old);
  P.settings({ components: { web: { owns: ['src/**'] }, ghost: { link: 'ghost' } }, links: { ghost: { kind: 'repo', title: 'Ghost', remote: path.join(P.F.base, 'ghost.git'), path: '../ghost-missing' } } });
  const blind = P.raw(['graph', '--order', '--json'], { hours: 6 });
  assert.equal(blind.status, 0, blind.err);
  assert.deepEqual(JSON.parse(blind.out).unreadable_links, ['ghost']);
  assert.match(blind.err, /WARNING: 1 repo link can't be read here \(ghost\): its merged tickets count as open, so these counts are unreliable/);
  assert.match(P.raw(['graph', '--order'], { hours: 6 }).out, /^WARNING: 1 repo link can't be read here \(ghost\)/m);
});

test('a ticket holds its parts only while a worker can write code now (a code phase, its window open or its build start in flight); only a start that takes parts is checked, so of two down the first in the start order goes; every move offered is accepted', () => {
  const P = orderProject('resume');
  for (const [id, goal, touch, o] of [['r-01-a', 'hi', 'a'], ['r-02-b', 'lo', 'a'], ['r-03-c', 'lo', 'c'], ['r-04-d', 'hi', 'c'], ['r-05-e', 'hi', 'e'], ['r-06-f', 'lo', 'e', { depends_on: ['r-15-dep'] }], ['r-07-g', 'hi', 'g'], ['r-08-h', 'lo', 'g'], ['r-09-i', 'hi', 'i'], ['r-10-j', 'lo', 'i'], ['r-11-k', 'hi', 'k'], ['r-12-l', 'lo', 'k'], ['r-13-m', 'hi', 'm'], ['r-14-n', 'lo', 'm'], ['r-15-dep', 'hi', 'z'], ['r-16-p', 'lo', 'p', { depends_on: ['r-15-dep'] }], ['r-17-q', 'hi', 'p']]) P.ticket(id, goal, [`src/${touch}.js`], o);
  const refused = (args, re) => { const no = noTmux(P, args); assert.notEqual(no.status, 0, args.join(' ')); assert.match(no.said, re, args.join(' ')); assert.doesNotMatch(no.said, /tmux not found/); };
  const starts = (args) => assert.match(noTmux(P, args).said, /tmux not found/, args.join(' '));
  const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
  const act = (what, ago) => P.F.hand('supervisor', { id: `a-${stamp(new Date(Date.now() - ago))}-supervisor`, type: 'act', decision: 'a test', class: 'worker-slots', what, refs: [/ (r-\d+-[a-z]+)/.exec(what)[1]] }, ago);
  const launched = (id, ago) => act(`made worker ${id} in .worktrees/${id} (a test)`, ago);
  const flying = (id, o = {}) => { const dir = path.join(P.F.old, 'docs/devteam/run/starting'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, `${id}.${process.pid}.json`); fs.writeFileSync(f, JSON.stringify({ name: id, role: 'worker', id, by: 'supervisor', at: new Date().toISOString(), pid: process.pid, ...o })); return () => fs.rmSync(f); };
  // a parked build (CH probe A): r-01-a parked, r-02-b building live on its part. Its resume is
  // refused, naming the holder and when it may go; its move says the same, waiting, owed past
  // stale_after_minutes, never quiet
  P.phase('r-01-a', null, 'starting', 90000);
  P.phase('r-01-a', 'starting', 'build', 60000);
  P.phase('r-01-a', 'build', 'parked', 30000);
  P.run('r-02-b');
  for (const args of [['worker', 'r-01-a', '--resume'], ['worker', 'r-01-a'], ['worker', 'r-01-a', '--resume', '--if-gone']]) refused(args, /r-01-a waits behind r-02-b for src\/a\.js: their touches overlap and its worker is live, so it starts once that window closes or that ticket merges/);
  const wait = P.move('r-01-a');
  assert.equal(wait.words, 'Waits behind r-02-b: its touches overlap that ticket, live (src/a.js); resume it once that window closes or that ticket merges');
  assert.deepEqual([wait.quiet, wait.flag], [null, 'waiting']);
  assert.equal(P.move('r-01-a', 0.75).flag, 'owed', 'owed once its holder is stuck: r-02-b silent past stale_after_minutes (30)');
  // the holder's window closes (it stopped, here at a limit): it holds nothing, and r-01-a's resume goes
  P.close('r-02-b');
  assert.equal(P.move('r-01-a').move, 'resume');
  starts(['worker', 'r-01-a', '--resume']);
  // its resume in flight holds its parts (CH-F3): r-02-b's own resume waits behind it
  const land1 = flying('r-01-a');
  refused(['worker', 'r-02-b', '--resume'], /r-02-b waits behind r-01-a for src\/a\.js/);
  land1();
  // both down, overlapping (touches widened, or a forced start; CI's deadlock): neither holds, so the
  // first in the start order (r-04-d, its goal's priority) goes, the other's resume waits its turn
  // behind it, and then behind it live
  P.run('r-03-c', 'build', 0, { window: false });
  P.run('r-04-d', 'build', 0, { window: false });
  refused(['worker', 'r-03-c', '--resume'], /r-03-c waits its turn behind r-04-d for src\/c\.js: that ticket is next in line on those parts/);
  starts(['worker', 'r-04-d', '--resume', '--if-gone']);
  P.window('r-04-d');
  refused(['worker', 'r-03-c', '--resume'], /r-03-c waits behind r-04-d for src\/c\.js: their touches overlap and its worker is live/);
  refused(['worker', 'r-03-c', '--resume', '--if-gone'], /r-03-c waits behind r-04-d/);
  // both live (one forced): a warning, and a relaunch of either whose window is open is not checked
  P.window('r-03-c');
  assert.match(validate(P).out, /^warning: r-03-c and r-04-d both hold their parts \(live, in a code phase\) and both touch/m);
  assert.doesNotMatch(noTmux(P, ['worker', 'r-04-d', '--resume', '--replace-agent']).said, /waits behind/);
  // a plan-ahead ticket speccing (CH probe F): r-06-f, waiting on r-15-dep, writes its spec live; it
  // holds nothing, so r-05-e, ready to build on the same part, starts
  P.run('r-06-f', 'spec');
  assert.equal(P.row('r-05-e').overlaps_active, undefined);
  starts(['worker', 'r-05-e']);
  // r-05-e builds; r-06-f parks: its resume (still plan-ahead) is offered and accepted beside it
  P.run('r-05-e');
  P.phase('r-06-f', 'spec', 'parked', 500);
  P.close('r-06-f');
  assert.equal(P.move('r-06-f').move, 'resume');
  starts(['worker', 'r-06-f', '--resume']);
  // and a plan-ahead start is never refused for overlap (CH-F2): r-16-p beside r-17-q building on its
  // part; idle-capacity's plan-ahead advice is accepted
  const land2 = flying('r-16-p', { build: false });
  starts(['worker', 'r-17-q']);
  land2();
  P.run('r-17-q');
  starts(['worker', 'r-16-p']);
  const idle = P.metrics().findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
  const ahead = /then for plan-ahead tickets, whose spec and plan can start now: (.*)$/.exec(idle?.suggestion ?? '')?.[1]?.split(', ') ?? [];
  assert.ok(ahead.includes('r-16-p'), idle?.suggestion);
  for (const id of ahead) starts(['worker', id]);
  // a hold keeps its parts while its window is open: r-08-h waits; with its window closed it holds
  // nothing (CI-F4), and r-08-h starts
  P.run('r-07-g');
  const until = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  assert.equal(P.raw(['ticket', 'hold', 'r-07-g', '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', until]).status, 0);
  assert.deepEqual(P.row('r-08-h').overlaps_active, ['r-07-g']);
  refused(['worker', 'r-08-h'], /r-08-h waits behind r-07-g for src\/g\.js/);
  assert.equal(P.move('r-08-h').words, 'Waits for r-07-g');
  // forced beside it, releasing the held one is refused, and its move offers the end instead
  P.run('r-08-h');
  const before = P.logBytes();
  const rel = P.raw(['ticket', 'release', 'r-07-g']);
  assert.notEqual(rel.status, 0);
  assert.match(rel.err, /r-07-g's worker is still alive, and r-08-h for src\/g\.js started on its parts while it was held/);
  assert.equal(P.logBytes(), before, 'a refused release writes nothing');
  assert.match(P.move('r-07-g').command, /^worker r-07-g --end/);
  assert.match(P.move('r-07-g').words, /but its worker still runs and r-08-h started on its parts with --force: end its worker first, then release it/);
  P.close('r-07-g');
  P.close('r-08-h');
  assert.equal(P.row('r-08-h'), undefined, 'r-08-h runs (a phase line), so it is no ready row');
  const rel2 = P.raw(['ticket', 'release', 'r-07-g']);
  assert.equal(rel2.status, 0, rel2.err);
  // worker --end frees its parts once its window is gone; an ended line with the window still open
  // frees nothing, and a free-form act can't write one
  P.run('r-09-i');
  launched('r-09-i', 40000);
  refused(['worker', 'r-10-j'], /r-10-j waits behind r-09-i/);
  // blocked mid-build, its window open: it still holds them
  P.phase('r-09-i', 'build', 'blocked', 25000);
  refused(['worker', 'r-10-j'], /r-10-j waits behind r-09-i/);
  const free = P.raw(['act', '--class', 'worker-slots', '--', 'ended worker r-09-i']);
  assert.notEqual(free.status, 0);
  assert.match(free.err, /a free-form act never ends one/);
  act('ended worker r-09-i: a line with the window left open', 20000);
  refused(['worker', 'r-10-j'], /r-10-j waits behind r-09-i/);
  P.close('r-09-i');
  // its window closed, r-09-i holds nothing; down mid-build and first in the start order (its goal's
  // priority), it is next in line on src/i.js, so r-10-j waits its turn behind it (CY-F5)
  refused(['worker', 'r-10-j'], /r-10-j waits its turn behind r-09-i for src\/i\.js/);
  assert.doesNotMatch(noTmux(P, ['worker', 'r-10-j']).said, /live/);
  // and --end itself closes the window: r-12-l starts once r-11-k's worker is ended
  P.run('r-11-k');
  launched('r-11-k', 40000);
  assert.equal(P.raw(['ticket', 'set', 'r-11-k', '--json', JSON.stringify({ superseded_by: 'r-03-c' })]).status, 0);
  refused(['worker', 'r-12-l'], /r-12-l waits behind r-11-k/);
  const end = P.raw(['worker', 'r-11-k', '--end', '--reason', 'superseded']);
  assert.equal(end.status, 0, end.err);
  assert.equal(P.row('r-12-l').overlaps_active, undefined);
  starts(['worker', 'r-12-l']);
  // a superseded ticket that never ran holds nothing
  assert.equal(P.raw(['ticket', 'set', 'r-13-m', '--json', JSON.stringify({ superseded_by: 'r-03-c' })]).status, 0);
  starts(['worker', 'r-14-n']);
  // every move offered here is one its command accepts: each worker start or resume reaches the
  // machine (no tmux here), each release goes through
  const moves = JSON.parse(P.raw(['moves', '--json']).out).moves.filter((m) => m.subject.startsWith('ticket:r-') && m.command);
  const offered = moves.map((m) => m.command).filter((c) => /^(worker \S+( --resume)?|ticket release \S+.*)$/.test(c));
  assert.ok(offered.some((c) => c.startsWith('worker ')), offered.join('; '));
  for (const c of offered.filter((x) => x.startsWith('worker '))) starts(c.split(' '));
  for (const c of offered.filter((x) => x.startsWith('ticket release'))) { const r = P.raw(['ticket', 'release', c.split(' ')[2], '--reason', 'offered']); assert.equal(r.status, 0, `${c}: ${r.err}`); }
});

test('its turn: a ready ticket yields only to a better one on the same part that can start now, so no chain of waits; a start in flight holds its parts', () => {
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
  // a chain of three: t-01-hi is first on src/a.js and can start, so t-02-lo waits its turn; t-02-lo
  // can't start, so it claims nothing, and t-03-lo, sharing only src/b.js with it, can start
  let r = P.ready();
  const row = (id) => r.ready.find((x) => x.id === id);
  assert.equal(row('t-01-hi').waits_turn, undefined);
  assert.deepEqual(row('t-02-lo').waits_turn, { behind: 't-01-hi', parts: ['src/a.js'] });
  assert.equal(row('t-03-lo').waits_turn, undefined, 'no chain: t-02-lo is itself waiting');
  assert.match(P.sup(['ready']), /t-02-lo .*\(waits its turn behind t-01-hi for src\/a\.js: ahead of it in ready's order; start that one first\)/);
  assert.match(P.move('t-02-lo').words, /^Waits its turn behind t-01-hi for src\/a\.js$/);
  assert.equal(P.move('t-01-hi').move, 'start-worker');
  assert.equal(P.move('t-03-lo').move, 'start-worker');
  assert.match(P.sup(['status']), /^waiting +t-02-lo +\[waits its turn behind t-01-hi for src\/a\.js\]/m);
  const st = JSON.parse(P.sup(['status', '--json'])).tickets.find((x) => x.id === 't-02-lo');
  assert.deepEqual([st.stage, st.waits], ['waiting', 'waits its turn behind t-01-hi for src/a.js']);
  const before = P.logBytes();
  const no = noTmux(P, ['worker', 't-02-lo']);
  assert.notEqual(no.status, 0);
  assert.match(no.said, /t-02-lo waits its turn behind t-01-hi for src\/a\.js: that ticket is next in line on those parts/);
  assert.equal(P.logBytes(), before);
  assert.match(noTmux(P, ['worker', 't-02-lo', '--force']).said, /tmux not found/);
  assert.match(noTmux(P, ['worker', 't-03-lo']).said, /tmux not found/);
  assert.match(noTmux(P, ['worker', 't-01-hi']).said, /tmux not found/);
  // idle capacity offers the first and the third, never the second (startableNow reads the same turns)
  const idle = P.metrics().findings.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject));
  if (idle) { assert.match(idle.suggestion, /t-01-hi/); assert.match(idle.suggestion, /t-03-lo/); assert.doesNotMatch(idle.suggestion, /t-02-lo/); }
  // a better ticket that can't start (a running ticket holds one of its parts) takes no turn: t-07-lo,
  // sharing its other part, can start
  P.ticket('t-06-hi', 'hi', ['src/m.js', 'src/n.js']);
  P.ticket('t-07-lo', 'lo', ['src/n.js']);
  P.ticket('t-08-run', 'hi', ['src/m.js']);
  P.run('t-08-run');
  r = P.ready();
  assert.deepEqual(row('t-06-hi').overlaps_active, ['t-08-run']);
  assert.equal(row('t-07-lo').waits_turn, undefined, 'no turn behind a ticket that is itself waiting');
  // nor one its component's cap holds back: with web at its cap, no ready web ticket takes a turn
  P.settings({ max_active_per_component: 1 });
  r = P.ready();
  assert.equal(row('t-02-lo').waits_turn, undefined, 'at the cap nothing can start, so nothing takes a turn');
  P.F.g(['pull', '-q', '--ff-only', 'origin', 'main'], P.F.old);
  P.settings({ max_active_per_component: null });
  // the third runs; then the first: the second waits behind both, running, and nothing waits a turn
  P.run('t-03-lo');
  P.run('t-01-hi');
  r = P.ready();
  assert.deepEqual(row('t-02-lo').overlaps_active, ['t-01-hi', 't-03-lo']);
  assert.equal(row('t-02-lo').waits_turn, undefined);
  P.land('t-01-hi', 1);
  P.land('t-03-lo', 1);
  r = P.ready(1);
  assert.equal(row('t-02-lo').waits_turn, undefined);
  assert.equal(row('t-02-lo').overlaps_active, undefined);
});

test('overlap and turn compare parts only within one repo; a link checkout behind its origin is a loud warning in graph --order', () => {
  const F = multiFixture('order-repos');
  const { old, g, okIn, ticket } = F;
  try {
    ticket('console-01-a', { touches: ['src/x.js'] });
    ticket('companion-01-c', { touches: ['src/x.js'] });
    const r = JSON.parse(okIn(old, ['ready', '--json']));
    const row = (id) => r.ready.find((x) => x.id === id);
    assert.ok(row('console-01-a') && row('companion-01-c'));
    assert.equal(row('console-01-a').waits_turn, undefined);
    assert.equal(row('companion-01-c').waits_turn, undefined, 'the same path in another repo is no turn');
    assert.equal(JSON.parse(okIn(old, ['graph', '--order', '--json'])).stale_links.length, 0);
    // console's origin moves on; its checkout hasn't fetched: graph --order says so
    const other = path.join(F.base, 'console-other');
    g(['clone', '-q', path.join(F.base, 'console.git'), other], F.base);
    fs.writeFileSync(path.join(other, 'later.txt'), 'later\n');
    g(['add', '-A'], other);
    g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'later'], other);
    g(['push', '-q', 'origin', 'HEAD:trunk'], other);
    const o = JSON.parse(okIn(old, ['graph', '--order', '--json']));
    assert.deepEqual(o.stale_links, ['console']);
    const t = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'graph', '--order'], { cwd: old, env: F.env(F.SUP), encoding: 'utf8' });
    assert.match(t.stdout, /^WARNING: a repo link checkout is behind its origin \(console\): merges since count as open/m);
    assert.match(t.stderr, /WARNING: a repo link checkout is behind its origin/);
  } finally { F.done(); }
});
