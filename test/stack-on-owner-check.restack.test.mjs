// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check), from the
// finals at 643a8928: an open stack is never ended by re-stacking, unstack reads only the base's own
// check's pass as a pass and needs no answer for a base that never lands, and a declined base is never
// "moved" (no flag tells a worker to merge it back in). Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleet } from './lib/stack-fleet.mjs';

const FIX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures/box-health/pool-record');
const MEM = { DEVTEAM_MEMINFO: path.join(FIX, 'meminfo'), DEVTEAM_CGROUP: path.join(FIX, 'no-cgroup') };

const B = 'b-01-base';
const T = 's-02-stacked';
const C = 'c-03-other';
const R8 = 'r-08-replace';

// a ticket finished at awaiting-word with an open owner check: a base anything can stack on
function finished(S, id, files) {
  const head = S.branch(id, 'origin/main', files);
  S.phase(id, null, 'starting'); S.phase(id, 'starting', 'build'); S.phase(id, 'build', 'awaiting-word');
  S.approve(id);
  return { head, q: S.ask(id) };
}
const moveOf = (F, id) => JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === `ticket:${id}` || m.subject === id);

test('an open stack is never ended by re-stacking: a new dependency neither stacks it nor lets it merge', () => {
  const S = fleet('stack-restack');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    // C finished and waiting on the owner too: T is re-pointed at it while B is still pending
    const c = finished(S, C, { 'lib/c/z.js': 'z\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    assert.equal(S.row(T), null, 'never re-stacked on C while its stack on B is open');
    const why = JSON.parse(F.sup(['ready', '--json'])).waiting.find((w) => w.id === T)?.why ?? '';
    assert.match(why, /still stacked on b-01-base, which hasn't landed and is no longer its one unmerged dependency: .*until the supervisor runs unstack s-02-stacked --answer/);
    // a launch line on C (as a hand start could write) ends nothing: still on B
    S.madeStacked(T, C, c.head);
    assert.equal(S.statusRow(T).stacked_on.ticket, B);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /it is still stacked on b-01-base, which hasn't landed/);
    // the move says it too, worker <id> refuses to start it, and the Board shows the stack
    assert.match(moveOf(F, T)?.words ?? '', /still stacked on b-01-base/);
    const wr = F.run(F.old, ['worker', T], S.SUP);
    assert.notEqual(wr.status, 0);
    assert.match(S.said(wr), /s-02-stacked is still stacked on b-01-base, which hasn't landed .*until the supervisor runs unstack s-02-stacked.*; nothing was started/);
    // the Board's cards read progress's rows: the pill's stacked_on is there
    const dd = JSON.parse(F.sup(['dashboard-data']));
    assert.equal(dd.tickets.find((t) => t.id === T)?.stacked_on?.ticket, B);
    assert.equal(dd.progress.tickets.find((t) => t.id === T)?.stacked_on?.ticket, B, 'the Board card shows the stack');
    // its branch gone too (no commits of its own left to say it isn't stackable): its move still doesn't stack it on C
    const tw = S.wts[T];
    const pool = () => { F.sup(['metrics', '--json'], MEM); return JSON.parse(fs.readFileSync(path.join(F.old, 'docs/devteam/run/cache/pool.json'), 'utf8')).ready; };
    const counted = pool();
    F.g(['checkout', '-q', '--detach'], tw); F.g(['branch', '-D', `ticket/${T}`], tw); F.g(['push', '-q', 'origin', '--delete', `ticket/${T}`], tw);
    assert.equal(moveOf(F, T)?.move, 'unstack', 'its move is the supervisor\'s unstack; it is not a start on C');
    assert.equal(pool(), counted, 'the pool never counts it as ready to stack on C');
    // C merges: T has no unmerged dependency, and still doesn't build or merge while on B
    F.sup(['merge', C, '--no-gates']);
    assert.match(JSON.parse(F.sup(['ready', '--json'])).waiting.find((w) => w.id === T)?.why ?? '', /still stacked on b-01-base/);
    assert.notEqual(S.merge(T, '--dry-run').status, 0);
  } finally { F.done(); }
});

test('unstack: any owner answer but the pass of the base\'s own check ends it, and a base that never lands needs none', () => {
  const S = fleet('stack-unstack-pass');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    // the base's own check, passed: keeps the base
    const pass = S.ask(B);
    S.pass(pass);
    // its own commits rebased onto main, then the base moves: it no longer holds what it stacked on, so
    // the base hasn't "moved" for it
    const w = S.wts[T];
    const had = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', had, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w);
    F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.commit(B, 'web/a/x.js', 'base work, more\n');
    assert.ok(!(S.statusRow(T).stacked_on?.flags ?? []).includes('stacked-base-moved'), 'not "moved" for a branch that left the base');
    const no = F.run(F.old, ['unstack', T, '--answer', pass], S.SUP);
    assert.notEqual(no.status, 0);
    assert.match(S.said(no), /is the owner's pass of b-01-base's own check: it keeps the base/);
    // an open question is no answer, nor is an answer about another ticket, nor none at all
    const other = F.sup(['ask', '--kind', 'owner-action', '--ticket', C, '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Does the C screen load on your phone?']).split('\n')[0].trim();
    assert.match(S.said(F.run(F.old, ['unstack', T, '--answer', other], S.SUP)), /has no answer from the owner/);
    S.pick(other, 'Still broken');
    assert.match(S.said(F.run(F.old, ['unstack', T, '--answer', other], S.SUP)), /is not about b-01-base or s-02-stacked/);
    assert.match(S.said(F.run(F.old, ['unstack', T], S.SUP)), /b-01-base is still active: a stack on it ends only on the owner's answer about it that is not their pass: unstack s-02-stacked --answer <q-id>/);
    // a question about the ticket itself, answered with its recommended pick: not the base's pass
    const about = F.sup(['ask', '--kind', 'owner-action', '--ticket', T, '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Start over on main' }, { label: 'Keep it' }]), '--recommendation', 'Start over on main', '--question', 'Should s-02 start over on main instead?']).split('\n')[0].trim();
    F.owner(['answer', about, '--choice', 'Start over on main']);
    const said = F.sup(['unstack', T, '--answer', about]);
    assert.match(said, /stands on main again \(b-01-base is out of its depends_on\)/);
    assert.equal(S.statusRow(T).stacked_on, undefined);
    assert.deepEqual(S.statusRow(T).depends_on, [], 'the base dropped from depends_on');
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.unstacked_from === B).pop();
    assert.match(act.what, new RegExp(`unstacked ${T} from ticket/${B} on the owner's answer ${about}, and dropped ${B} from its depends_on`));
  } finally { F.done(); }
});

test('unstack needs no answer for a superseded base, and a declined base is never "moved" or merged back in', () => {
  const S = fleet('stack-unstack-gone');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // the base moves, finished and asking again at its new head, then the owner declines it: finished at
    // a head the ticket doesn't hold, and still rejected alone, never moved
    S.commit(B, 'web/a/x.js', 'base work, again\n'); S.finalReview(B, 'APPROVE', 2);
    S.phase(B, 'awaiting-word', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.pick(b.q, 'Still broken');
    const flags = () => S.statusRow(T).stacked_on?.flags ?? [];
    assert.deepEqual(flags(), ['stacked-base-rejected'], 'declined while finished at a new head: rejected alone, never moved');
    // its worker reworks and pushes a new head
    S.phase(B, 'awaiting-word', 'build');
    S.commit(B, 'web/a/x.js', 'base work, reworked\n');
    assert.deepEqual(flags(), ['stacked-base-rejected'], 'declined: rejected alone, never moved');
    // the ticket follows the step: its own commits alone on main
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    const had = F.g(['rev-parse', 'HEAD'], w);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    F.g(['checkout', had, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w);
    F.g(['commit', '-qm', `${T}: its own work`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    assert.deepEqual(flags(), ['stacked-base-rejected'], 'its own commits on main: still no "moved"');
    // no flag, move or status ever tells it to take the declined base back in
    const all = () => [JSON.stringify(S.statusRow(T)), moveOf(F, T)?.words ?? '', S.said(S.merge(T, '--dry-run'))].join('\n');
    assert.doesNotMatch(all(), /merge ticket\/b-01-base/);
    // one move: the supervisor's unstack, on the owner's answer that declined it
    const mv = moveOf(F, T);
    assert.equal(mv.move, 'unstack');
    assert.equal(mv.holder, 'supervisor');
    assert.equal(mv.command, `unstack ${T} --answer ${b.q}`);
    assert.deepEqual(mv.covered_by, [{ kind: 'stacked-base-rejected', subject: T }]);
    // superseded: unstack needs no answer, and says why
    F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/r/**'], done_when: ['its test passes in CI'] })]);
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
    assert.deepEqual(flags(), ['stacked-base-rejected']);
    assert.doesNotMatch(all(), /merge ticket\/b-01-base/);
    assert.equal(moveOf(F, T).command, `unstack ${T}`, 'superseded: no answer needed');
    const said = F.sup(['unstack', T]);
    assert.match(said, /stands on main again/);
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.unstacked_from === B).pop();
    assert.match(act.what, /unstacked s-02-stacked from ticket\/b-01-base on b-01-base was superseded by r-08-replace: its work never lands as it is \(if it is active again, so is the stack\), and dropped b-01-base from its depends_on/);
    assert.equal(act.approved_by, undefined);
    // the fresh Stack-check review is still owed
    S.finalReview(T, 'APPROVE', 2);
    assert.match(S.said(S.merge(T, '--dry-run')), /"- Stack check: b-01-base"/);
  } finally { F.done(); }
});

// every move as next-move@1 has it: each field present, holder one of five, covered_by a list
const FIELDS = ['subject', 'move', 'words', 'holder', 'ref', 'title', 'since', 'command', 'covered_by', 'quiet', 'via', 'flag', 'rung'];
function shaped(F) {
  const all = JSON.parse(F.sup(['moves', '--json']));
  assert.equal(all.next_move, 1);
  for (const m of all.moves) {
    for (const k of FIELDS) assert.ok(k in m, `${m.subject} ${m.move}: ${k} missing`);
    assert.ok(['owner', 'supervisor', 'planner', 'worker', 'nobody'].includes(m.holder), `${m.subject}: holder ${m.holder}`);
    assert.ok(Array.isArray(m.covered_by));
  }
  return all.moves;
}
// a move's command, run as its holder (the supervisor) runs it: accepted, or the test fails
function runMove(S, m) {
  const args = [...m.command.matchAll(/"([^"]*)"|(\S+)/g)].map((x) => x[1] ?? x[2]);
  const r = S.F.run(S.F.old, args, S.SUP);
  assert.equal(r.status, 0, `${m.command}: ${S.said(r)}`);
  return r;
}

test('a stacked ticket\'s moves: it waits for its base once approved, its worker is sent a moved base\'s step, and a declined base\'s move is the supervisor\'s unstack, each command accepted', () => {
  const S = fleet('stack-moves');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.phase(T, null, 'starting'); S.phase(T, 'starting', 'build'); S.phase(T, 'build', 'awaiting-word');
    // approved, at awaiting-word, its base unmerged: it waits for that base, never merge-it
    let m = shaped(F).find((x) => x.subject === `ticket:${T}`);
    assert.equal(m.move, 'waits-for-base');
    assert.equal(m.command, null);
    assert.equal(m.holder, 'owner', 'its base waits for the owner\'s check');
    assert.match(m.words, /Waits for b-01-base to merge: stacked on it, awaiting the owner's check/);
    // the base moves and is finished there: its worker is sent the step, by a send that is accepted
    const moved = S.finalReview(B, 'APPROVE', 2);
    m = shaped(F).find((x) => x.subject === `ticket:${T}`);
    assert.equal(m.move, 'send-next-step');
    assert.match(m.command, new RegExp(`^send ${T} ".*merge ticket/b-01-base at ${moved.slice(0, 8)} into ticket/${T}.*" --kind ruling$`));
    runMove(S, m);
    // declined: one move, the supervisor's unstack with the owner's answer, accepted; nothing says merge it
    S.pick(b.q, 'Still broken');
    m = shaped(F).find((x) => x.subject === `ticket:${T}`);
    assert.equal(m.move, 'unstack');
    assert.equal(m.command, `unstack ${T} --answer ${b.q}`);
    assert.doesNotMatch(JSON.stringify(shaped(F).filter((x) => x.subject === `ticket:${T}` || x.via === `ticket:${T}`)), /merge ticket\/b-01-base|merge b-01-base/);
    runMove(S, m);
    assert.equal(S.statusRow(T).stacked_on, undefined, 'unstacked');
  } finally { F.done(); }
});
