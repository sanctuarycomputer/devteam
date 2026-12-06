// Recurring chores (kit-164): recurring start and done, for a supervisor chore and a worker chore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chore, DAY, group, HOUR, NOW, PROJ, setup, wchore, ymd } from './lib/kit-1202-recurring-chores.mjs';
import { write } from './lib/kit.mjs';

// The kit names a supervisor chore's run by its own clock's UTC day when recurring start runs. A UTC midnight
// can fall between that command and a read of the clock here (kit-1258, as kit-1252 found for its file), so
// take the ref the kit logged, and check its day is the day just before or just after the command.
const startRef = (T, name) => {
  const before = Date.now();
  const out = T.ok(['recurring', 'start', name]);
  const after = Date.now();
  const ref = T.runLines(name).at(-1)?.run.ref;
  const want = [...new Set([before, after].map((t) => `chore-recurring-${name}-${ymd(t)}`))];
  assert.ok(want.includes(ref), `${name}: ref ${ref}, expected one of ${want.join(', ')}`);
  return { out, ref };
};

// ===== DW6, DW8 (merge --chore, --nothing): a supervisor chore start to finish =====
const start = group(() => {
  const jobs = { sweep: chore({ every: '1d' }), noop: chore({ every: '1d' }), land: chore({ every: '1d' }), 'deps-02-bump': chore({ every: '1d' }) };
  const T = setup('start', jobs);
  return T;
});

// ===== DW7, DW8 (the ticket's merge), DW12: a worker chore =====
const wstart = group(() => {
  const jobs = { deps: wchore({ every: '1d', touches: ['ops/**', 'web/package.json'], done_when: ['the pins are current', 'the suite passes'] }), wnone: wchore({ every: '1d' }), wdone: wchore({ every: '1d' }), wstray: wchore({ every: '1d' }) };
  const T = setup('wstart', jobs);
  T.hand('supervisor', { type: 'ticket', feature: 'chores', id: 'ops-04-older', title: 'older', component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/x'], done_when: ['x'] }, NOW - 20 * DAY);
  return T;
});
test('C12: recurring start on a by: supervisor chore opens .worktrees/chore-recurring-<name>-<yyyymmdd>, prints the prompt headed with the approving qid, and logs started with that ref', () => {
  const T = start();
  const { out: o, ref } = startRef(T, 'sweep');
  assert.ok(fs.existsSync(path.join(T.old, '.worktrees', ref, '.git')), 'the chore worktree');
  assert.match(o.split('\n')[0], new RegExp(T.q.sweep), 'headed with the approving qid');
  assert.ok(o.indexOf('Tidy the branches.\nSay what you removed.') > o.indexOf(T.q.sweep), 'then the prompt');
  const l = T.runLines('sweep').at(-1);
  assert.deepEqual([l.by, l.detector, l.source, l.run.status, l.run.ref], ['supervisor', 'recurring', 'recurring', 'started', ref]);
  assert.match(l.run.slot, /^\d{4}-\d{2}-\d{2}T/);
});

test('C14: the run reads as done once merge --chore of that slug lands', () => {
  const T = start();
  const { ref } = startRef(T, 'land');
  const wt = path.join(T.old, '.worktrees', ref);
  write(path.join(wt, PROJ, 'notes', 'tidy.md'), 'tidied\n');
  T.ok(['chore', 'pr', ref.replace(/^chore-/, ''), '--title', 'tidied']);
  T.ok(['merge', '--chore', ref.replace(/^chore-/, '')]);
  assert.equal(T.peek('land').runs[0].status, 'done');
  assert.notEqual(T.entryOf('land').state, 'started');
});

test('C16: recurring done <name> --nothing "<why>" logs status nothing and removes an empty worktree', () => {
  const T = start();
  const { ref } = startRef(T, 'noop');
  assert.ok(fs.existsSync(path.join(T.old, '.worktrees', ref)));
  T.ok(['recurring', 'done', 'noop', '--nothing', 'no branch to tidy']);
  const l = T.runLines('noop').at(-1);
  assert.deepEqual([l.run.status, l.detail, l.run.ref], ['nothing', 'no branch to tidy', ref]);
  assert.ok(!fs.existsSync(path.join(T.old, '.worktrees', ref)), 'the empty worktree is removed');
  assert.equal(T.peek('noop').runs[0].status, 'nothing');
});

test('C23: a chore whose name has a digit word (deps-02-bump) still finishes by its merge: its branch is never read as a ticket', () => {
  const T = start();
  const { ref } = startRef(T, 'deps-02-bump');
  T.mergeChore(ref, Date.now() + 1000);
  assert.equal(T.peek('deps-02-bump').runs[0].status, 'done');
});

test('C13: recurring start on a by: worker chore writes a chores ticket <component>-<NN>-recurring-<name> (the next free number) with the entry\'s touches and done_when and the prompt in notes, its add-ticket act, and started with the ticket id', () => {
  const T = wstart();
  const o = T.ok(['recurring', 'start', 'deps']);
  const t = T.ticketsOf('deps');
  assert.equal(t.length, 1);
  assert.equal(t[0].id, 'ops-05-recurring-deps', 'the next free number after ops-04');
  assert.deepEqual([t[0].feature, t[0].component, t[0].touches, t[0].done_when], ['chores', 'ops', ['ops/**', 'web/package.json'], ['the pins are current', 'the suite passes']]);
  assert.match(t[0].notes, /Bump the pins in ops\//);
  assert.match(t[0].notes, new RegExp(T.q.deps));
  assert.match(o, new RegExp(T.q.deps));
  const act = T.allLines().find((l) => l.type === 'act' && l.class === 'add-ticket' && l.refs?.includes('ops-05-recurring-deps'));
  assert.deepEqual(act?.refs, ['ops-05-recurring-deps', 'recurring:deps']);
  const l = T.runLines('deps').at(-1);
  assert.deepEqual([l.by, l.detector, l.run.status, l.run.ref], ['supervisor', 'recurring', 'started', 'ops-05-recurring-deps']);
});

test('C20: recurring done --nothing and --abandoned are refused for a by: worker chore; nothing is logged and no second ticket is written', () => {
  const T = wstart();
  T.ok(['recurring', 'start', 'wnone']);
  const before = T.runLines('wnone').length;
  for (const f of ['--nothing', '--abandoned']) {
    const r = T.dt(['recurring', 'done', 'wnone', f, 'no change']);
    assert.equal(r.status, 1, `${f} refused`);
    assert.match(r.err, /worker's chore: it ends only through its ticket/);
  }
  assert.equal(T.runLines('wnone').length, before, 'no line');
  assert.equal(T.dt(['recurring', 'start', 'wnone']).status, 1, 'still started');
  assert.equal(T.ticketsOf('wnone').length, 1, 'one ticket');
});

test("C15: the run reads as done once the ticket's merge lands", () => {
  const T = wstart();
  T.ok(['recurring', 'start', 'wdone']);
  const id = T.ticketsOf('wdone')[0]?.id;
  assert.ok(id, 'its ticket');
  assert.equal(T.peek('wdone').runs[0].status, 'started', 'live before the merge');
  T.g(['checkout', '-q', '-b', `ticket/${id}`]);
  write(path.join(T.old, 'ops', 'pins.txt'), 'bumped\n');
  T.g(['add', '-A', 'ops']);
  T.g(['commit', '-qm', `${id}: bump`]);
  T.g(['checkout', '-q', 'main']);
  T.g(['merge', '--no-ff', '-q', '-m', `Merge pull request #5 from x/ticket/${id}`, `ticket/${id}`]);
  T.g(['push', '-q', 'origin', 'main']);
  T.g(['fetch', '-q', 'origin']);
  assert.equal(T.peek('wdone').runs[0].status, 'done');
});

test('C24: a start cut short after writing its ticket (no started line) is taken up by the next start, never a second ticket', () => {
  const T = wstart();
  const id = 'ops-09-recurring-wstray';
  T.hand('supervisor', { type: 'ticket', feature: 'chores', id, title: 'Recurring: A worker chore', component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/**'], done_when: ['the chore is done'] }, NOW - HOUR);
  T.hand('supervisor', { type: 'act', class: 'add-ticket', what: `added chore ticket ${id}`, refs: [id, 'recurring:wstray'], reversible: true }, NOW - HOUR);
  T.ok(['recurring', 'start', 'wstray']);
  assert.deepEqual(T.ticketsOf('wstray').map((t) => t.id), [id], 'no second ticket');
  assert.equal(T.runLines('wstray').at(-1)?.run.ref, id, 'started with it');
});
