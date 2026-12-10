// next-moves (kit-290): move-owed past the hour, and move-stalled past next_move_stall_hours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadMoveFindings, move, MOVE_KINDS, project, SRC } from './lib/kit-1202-next-moves-findings.mjs';
import { elapse } from './lib/kit-1202-shared.mjs';

test('next-moves A9: move-owed: a supervisor move past the hour, unless covered, never the owner\'s or a copied one', async (t) => {
  const P = project('a9', { next_move_owed_minutes: 0, max_active_tickets: 5 });
  let gappy;
  await t.test('a supervisor-held move past next_move_owed_minutes raises it, high, with the move\'s command', () => {
    const G = (gappy = P.gappy('Has gaps'));
    const m = P.move(`goal:${G}`);
    assert.equal(m.move, 'ask-definition');
    const f = P.on(`goal:${G}`);
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.equal(f[0].kind, 'move-owed');
    assert.equal(f[0].severity, 'high');
    assert.equal(f[0].subject, `goal:${G} ask-definition:`);
    assert.equal(f[0].suggestion, m.command);
    assert.match(f[0].detail, /Ask you what's missing from its definition/);
  });
  await t.test('it is high, so wait returns on it, naming it', () => {
    const G = gappy;
    const out = P.sup(['wait', '--minutes', '1']);
    assert.match(out, /^high findings are open/m);
    assert.ok(out.split('\n').some((l) => l.includes(`move-owed goal:${G} ask-definition:`)), out);
  });
  await t.test('past next_move_owed_minutes a medium finding on its subject is raised high and covers it: goal-at-target on the goal id, no move-owed', () => {
    P.onMain('gaps.txt', '0\n');
    const G = P.ready('At target', { source: 'repo' });
    const m = P.move(`goal:${G}`);
    assert.equal(m.move, 'ask-goal-met');
    assert.equal(m.flag, 'owed');
    const all = P.metrics().findings;
    assert.ok(all.some((x) => x.kind === 'goal-at-target' && x.subject === G && x.severity === 'high'), 'goal-at-target is raised high (rung 1)');
    // wait wakes on the raised cover: high, so no move-owed is needed beside it
    assert.deepEqual(P.on(`goal:${G}`).filter((x) => x.kind === 'move-owed'), [], 'no move-owed beside it');
  });
  await t.test('quiet while its covering finding is raised: idle-capacity on a count', () => {
    const G = P.ready('Has a ready ticket');
    P.feature('readyone', G);
    P.ticket('ch-11-ready', 'readyone');
    assert.equal(P.move('ticket:ch-11-ready').move, 'start-worker');
    assert.equal(P.move('ticket:ch-11-ready').flag, 'owed');
    assert.ok(P.metrics().findings.some((x) => x.kind === 'idle-capacity' && /ready/.test(x.subject)), 'idle-capacity is raised on a count');
    assert.deepEqual(P.on('ticket:ch-11-ready'), []);
    assert.deepEqual(P.on(`goal:${G}`), [], 'the goal copies the ticket\'s move (via), so it raises nothing either');
  });
  await t.test('an acked cover covers nothing: idle-capacity set aside, the ticket\'s move-owed is raised', () => {
    const cover = P.metrics().findings.find((x) => x.kind === 'idle-capacity' && /ready/.test(x.subject)) ?? assert.fail('idle-capacity is raised');
    P.sup(['ack', 'idle-capacity', cover.subject, '--reason', 'starting them after the deploy']);
    const m = P.metrics();
    assert.ok(m.acknowledged.some((x) => x.kind === 'idle-capacity' && x.subject === cover.subject), 'the cover is set aside');
    // the ack is on the cover, not on the move
    assert.deepEqual(P.on('ticket:ch-11-ready', [...m.findings, ...m.acknowledged]).map((x) => [x.kind, x.subject]), [['move-owed', 'ticket:ch-11-ready start-worker:']]);
  });
  await t.test('quiet for an owner-held move: a goal-met question open (G4), and a measure change asked (G17b)', () => {
    const G = P.ready('Asked');
    const Q = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
    assert.equal(P.move(`goal:${G}`).holder, 'owner');
    assert.deepEqual(P.on(`goal:${G}`), []);
    // read short of its target, so it isn't asked whether it is met (G12)
    const R = P.ready('Repo, change asked', { source: 'repo', check: 'echo 1' });
    P.feature('changed', R);
    P.ticket('ch-12-changed', 'changed');
    P.merge('ch-12-changed');
    P.sup(['goal', 'reading', R, '--run']);
    const C = P.ask(['--class', 'goal-change', '--goal', R, '--change', JSON.stringify({ measure: { ...JSON.parse(P.sup(['goal', 'show', R, '--json'])).measure, description: 'gaps in the docs too' } }), '--question', 'Count the docs gaps too?', '--recommendation', 'Yes']);
    const m = P.move(`goal:${R}`);
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: C });
    assert.deepEqual(P.on(`goal:${R}`), [], 'G17b is the owner\'s');
    assert.ok(Q);
  });
  await t.test('a copied move raises nothing of its own: the ticket owes it, the goal that copies it doesn\'t', () => {
    const G = P.ready('Lead owes');
    P.feature('leadowes', G);
    P.ticket('ch-13-done', 'leadowes');
    P.phase('ch-13-done', 'build');
    P.phase('ch-13-done', 'done');
    const gm = P.move(`goal:${G}`);
    assert.equal(gm.via, 'ticket:ch-13-done');
    assert.equal(gm.flag, 'owed', 'the goal carries the ticket\'s flag');
    const all = P.raised();
    assert.deepEqual(P.on(`goal:${G}`, all), []);
    assert.deepEqual(P.on('ticket:ch-13-done', all).map((x) => [x.kind, x.subject]), [['move-owed', 'ticket:ch-13-done merge-it:']]);
  });
  await t.test('the trigger case: an owner-read goal all merged raises move-owed alone, while no kit raises goal-work-merged', () => {
    const G = P.ready('Owner reads it');
    P.feature('ownerread', G);
    P.ticket('ch-14-one', 'ownerread');
    P.merge('ch-14-one');
    const m = P.move(`goal:${G}`);
    assert.equal(m.move, 'ask-goal-met');
    assert.deepEqual(m.covered_by, [{ kind: 'goal-work-merged', subject: G }]);
    // the trigger's findings: the move's own, and the one that would cover it; exactly one, and
    // while no kit raises goal-work-merged (S6), it is move-owed
    const about = P.metrics().findings.filter((x) => [...MOVE_KINDS, 'goal-work-merged'].includes(x.kind) && (String(x.subject) === G || String(x.subject).startsWith(`goal:${G} `)));
    assert.equal(about.length, 1, `one finding: ${JSON.stringify(about)}`);
    const own = about[0].kind === 'goal-work-merged' ? [['goal-work-merged', G]] : [['move-owed', `goal:${G} ask-goal-met:`]];
    assert.deepEqual(about.map((x) => [x.kind, x.subject]), own);
  });
  await t.test('alone: the trigger case with goal-work-merged raised high on the goal id raises nothing; medium, or none raised, move-owed alone', () => {
    const moveFindings = loadMoveFindings();
    const g = move({ covered_by: [{ kind: 'goal-work-merged', subject: 'g-1' }] });
    assert.deepEqual(moveFindings([g], [{ severity: 'high', kind: 'goal-work-merged', subject: 'g-1' }]), []);
    assert.deepEqual(moveFindings([g], [{ severity: 'high', kind: 'goal-work-merged', subject: 'g-2' }]).map((x) => x.kind), ['move-owed'], 'raised on another goal, it covers nothing');
    assert.deepEqual(moveFindings([g], [{ severity: 'medium', kind: 'goal-work-merged', subject: 'g-1' }]).map((x) => x.kind), ['move-owed'], 'medium, it covers nothing');
    const out = moveFindings([g], []);
    assert.deepEqual(out.map((x) => [x.severity, x.kind, x.subject, x.suggestion]), [['high', 'move-owed', 'goal:g-1 ask-goal-met:', g.command]]);
  });
  await t.test('alone: blocked (high) on the ticket covers its owed move; on another ticket it doesn\'t; unanswered-message (medium) on its m-id doesn\'t', () => {
    const moveFindings = loadMoveFindings();
    const m = move({ subject: 'ticket:ch-1', move: 'answer-message', ref: { kind: 'm', id: 'm-1' }, covered_by: [{ kind: 'blocked', subject: 'ch-1' }, { kind: 'unanswered-message', subject: 'm-1' }] });
    assert.deepEqual(moveFindings([m], [{ severity: 'high', kind: 'blocked', subject: 'ch-1' }]), [], 'a high cover on its subject, at rung 1: quiet');
    assert.deepEqual(moveFindings([m], [{ severity: 'high', kind: 'blocked', subject: 'ch-2' }]).map((x) => x.subject), ['ticket:ch-1 answer-message:m-1']);
    assert.deepEqual(moveFindings([m], [{ severity: 'medium', kind: 'unanswered-message', subject: 'm-1' }]).map((x) => [x.kind, x.subject]), [['move-owed', 'ticket:ch-1 answer-message:m-1']], 'wait would wake on the message once, never on the move');
    assert.deepEqual(moveFindings([move({ via: 'ticket:ch-1' })], []), [], 'a copied move, alone, raises nothing');
  });
  await t.test('alone: a wildcard cover holds an owed move at rung 1, medium as it is: one idle-capacity stands for every ready ticket', () => {
    const moveFindings = loadMoveFindings();
    const m = move({ subject: 'ticket:ch-1', move: 'start-worker', command: 'worker ch-1', covered_by: [{ kind: 'idle-capacity', subject: '*' }] });
    assert.deepEqual(moveFindings([m], [{ severity: 'medium', kind: 'idle-capacity', subject: '3 ready' }]), []);
  });
});

test('next-moves A10: move-stalled: any move unchanged past next_move_stall_hours, through pings; an ack quiets it, a new ref brings it back', async (t) => {
  // nine seconds: well past what a subtest's own commands take on a loaded runner
  const P = project('a10', { next_move_stall_hours: 0.0025 });
  const G = P.ready('Building');
  P.feature('building', G);
  P.ticket('ch-21-build', 'building');
  P.phase('ch-21-build', 'build');
  await t.test('under the threshold: nothing', () => {
    assert.deepEqual(P.on('ticket:ch-21-build'), []);
  });
  await t.test('a worker whose phase run is past it raises it, high, though it pinged since', () => {
    elapse(P.F.old, 9500);
    // a liveness ping: the same phase again, with a note, so it writes a line
    assert.doesNotMatch(P.phase('ch-21-build', 'build', ['--note', 'still building']), /unchanged/);
    const m = P.move('ticket:ch-21-build');
    assert.equal(m.flag, 'stalled');
    const f = P.on('ticket:ch-21-build');
    assert.deepEqual(f.map((x) => [x.severity, x.kind, x.subject]), [['high', 'move-stalled', 'ticket:ch-21-build build:']]);
    assert.match(f[0].suggestion, /pane/);
  });
  await t.test('ack with a reason quiets it', () => {
    P.sup(['ack', 'move-stalled', 'ticket:ch-21-build build:', '--reason', 'a long build, looked at', '--next', 'see the build through', '--by', new Date(Date.now() + 864e5).toISOString()]);
    const m = P.metrics();
    assert.ok(!m.findings.some((x) => x.kind === 'move-stalled' && x.subject === 'ticket:ch-21-build build:'), 'not in findings');
    assert.ok(m.acknowledged.some((x) => x.kind === 'move-stalled' && x.subject === 'ticket:ch-21-build build:'), 'set aside');
  });
  await t.test('the same move with a new ref is a new finding', () => {
    const ask = (text) => P.F.ok(P.F.old, ['send', 'supervisor', text, '--kind', 'design-change'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-21-build' });
    const open = () => P.metrics().findings.filter((x) => x.kind === 'move-stalled' && String(x.subject).startsWith('ticket:ch-21-build answer-message:'));
    ask('which file?');
    elapse(P.F.old, 9500);
    const m1 = P.move('ticket:ch-21-build');
    assert.equal(m1.move, 'answer-message');
    const [f1] = open();
    assert.ok(f1, 'its answer-message move is stalled');
    P.sup(['ack', 'move-stalled', f1.subject, '--reason', 'answering it', '--next', 'answer the message', '--by', new Date(Date.now() + 864e5).toISOString()]);
    assert.deepEqual(open(), [], 'set aside');
    P.sup(['send', 'ch-21-build', 'the README', '--kind', 'ruling', '--re', m1.ref.id]);
    ask('and which test?');
    elapse(P.F.old, 9500);
    const m2 = P.move('ticket:ch-21-build');
    assert.equal(m2.move, 'answer-message');
    assert.notEqual(m2.ref.id, m1.ref.id, 'a new ref');
    assert.deepEqual(open().map((x) => x.subject), [`ticket:ch-21-build answer-message:${m2.ref.id}`], 'the new ref is raised again');
  });
  // A medium cover never silences a move, and a wildcard one only until it stalls: past
  // next_move_stall_hours it raises move-stalled (a worker waited 80 h for the word under
  // waiting-on-supervisor). A high cover on its subject wakes wait itself, so it holds at any rung.
  const stalled = (o) => move({ since: new Date(Date.now() - 25 * 3600000).toISOString(), flag: 'stalled', rung: 2, ...o });
  await t.test('alone: a T5 give-word move 25 h old with waiting-on-supervisor (medium) raised: move-stalled', () => {
    const moveFindings = loadMoveFindings();
    const m = stalled({ subject: 'ticket:ch-1', move: 'give-word', words: 'Give the word, or merge', command: 'send ch-1 "…" --kind ruling', covered_by: [{ kind: 'waiting-on-supervisor', subject: 'ch-1' }] });
    assert.deepEqual(moveFindings([m], [{ severity: 'medium', kind: 'waiting-on-supervisor', subject: 'ch-1' }]).map((x) => [x.severity, x.kind, x.subject]), [['high', 'move-stalled', 'ticket:ch-1 give-word:']]);
  });
  await t.test('alone: a T7 resume move 25 h old with parked-under-run raised: move-stalled', () => {
    const moveFindings = loadMoveFindings();
    const m = stalled({ subject: 'ticket:ch-1', move: 'resume', words: 'Resume it', command: 'worker ch-1 --resume', covered_by: [{ kind: 'parked-under-run', subject: 'ch-1' }] });
    assert.deepEqual(moveFindings([m], [{ severity: 'medium', kind: 'parked-under-run', subject: 'ch-1' }]).map((x) => [x.severity, x.kind, x.subject]), [['high', 'move-stalled', 'ticket:ch-1 resume:']]);
  });
  await t.test('alone: a P4 planner move 25 h old with planner-gone raised: move-stalled', () => {
    const moveFindings = loadMoveFindings();
    const m = stalled({ subject: 'planner:pfour', move: 'planning', words: 'Planning', holder: 'planner', command: null, covered_by: ['stale-planner', 'planner-gone', 'agent-exited', 'blocked-prompt'].map((kind) => ({ kind, subject: 'plan-pfour' })) });
    const out = moveFindings([m], [{ severity: 'medium', kind: 'planner-gone', subject: 'plan-pfour' }]);
    assert.deepEqual(out.map((x) => [x.severity, x.kind, x.subject]), [['high', 'move-stalled', 'planner:pfour planning:']]);
    assert.match(out[0].suggestion, /pane/);
  });
  await t.test('alone: a wildcard cover holds an owed move, not a stalled one: idle-capacity on a T13 start-worker 25 h old', () => {
    const moveFindings = loadMoveFindings();
    const cover = [{ kind: 'idle-capacity', subject: '*' }];
    const raised = [{ severity: 'medium', kind: 'idle-capacity', subject: '2 ready' }];
    assert.deepEqual(moveFindings([move({ subject: 'ticket:ch-1', move: 'start-worker', covered_by: cover })], raised), [], 'owed: quiet');
    assert.deepEqual(moveFindings([stalled({ subject: 'ticket:ch-1', move: 'start-worker', covered_by: cover })], raised).map((x) => [x.kind, x.subject]), [['move-stalled', 'ticket:ch-1 start-worker:']]);
  });
  await t.test('alone: a high cover on its subject holds it at either rung, so one owner question past 24 h raises no move-stalled beside owner-question-waiting', () => {
    const moveFindings = loadMoveFindings();
    const raised = [{ severity: 'high', kind: 'owner-question-waiting', subject: 'q-1' }, { severity: 'high', kind: 'link-unreachable', subject: 'api' }];
    // the T3 rows of three tickets it blocks, and their goal's G4, all the owner's and stalled
    const asked = (subject) => stalled({ subject, move: 'answer-question', holder: 'owner', ref: { kind: 'q', id: 'q-1' }, covered_by: [{ kind: 'owner-question-waiting', subject: 'q-1' }] });
    assert.deepEqual(moveFindings(['ticket:ch-1', 'ticket:ch-2', 'ticket:ch-3', 'goal:g-1'].map(asked), raised), []);
    // and three tickets in a repo that can't be read, under the one link-unreachable on it
    const cant = (subject) => stalled({ subject, move: 'cant-start', covered_by: [{ kind: 'link-unreachable', subject: 'api' }] });
    assert.deepEqual(moveFindings(['ticket:ch-4', 'ticket:ch-5', 'ticket:ch-6'].map(cant), raised), []);
    assert.deepEqual(moveFindings([move({ subject: 'ticket:ch-1', move: 'answer-message', covered_by: [{ kind: 'blocked', subject: 'ch-1' }] })], [{ severity: 'high', kind: 'blocked', subject: 'ch-1' }]), [], 'owed, under a high cover on its subject: quiet');
    // acked, it isn't raised (collectMetrics passes the un-acked findings only), so it covers nothing
    assert.deepEqual(moveFindings([asked('ticket:ch-1')], []).map((x) => x.kind), ['move-stalled']);
  });
  await t.test('alone: a ticket that can\'t start is covered by its own repo\'s finding, for its own reason, and by no other repo\'s', () => {
    const i = SRC.indexOf('\nfunction cantStartCover(');
    assert.ok(i >= 0, 'devteam.mjs defines cantStartCover');
    const j = SRC.indexOf('\n}\n', i);
    // its repo, from the ticket's component, stubbed: the ticket's own repo field here
    const fn = vm.runInContext(`${SRC.slice(i, j + 2)}\n;cantStartCover`, vm.createContext({ repoOfTicketLink: (t) => t.repo }));
    const cantStartCover = (...a) => JSON.parse(JSON.stringify(fn(...a)));
    assert.deepEqual(cantStartCover({ repo: 'api' }, 'repo unreachable'), [{ kind: 'link-unreachable', subject: 'api' }]);
    assert.deepEqual(cantStartCover({ repo: 'home' }, 'unowned files'), [{ kind: 'unowned-files', subject: 'home' }]);
    assert.deepEqual(cantStartCover({ repo: 'api' }, 'in review'), []);
    const moveFindings = loadMoveFindings();
    const m = move({ subject: 'ticket:api-1', move: 'cant-start', covered_by: cantStartCover({ repo: 'api' }, 'repo unreachable') });
    assert.deepEqual(moveFindings([m], [{ severity: 'high', kind: 'link-unreachable', subject: 'api' }]), []);
    assert.deepEqual(moveFindings([m], [{ severity: 'high', kind: 'link-unreachable', subject: 'web' }]).map((x) => x.kind), ['move-owed'], 'another repo\'s link covers nothing');
    const u = move({ subject: 'ticket:api-2', move: 'cant-start', covered_by: cantStartCover({ repo: 'api' }, 'unowned files') });
    assert.deepEqual(moveFindings([u], [{ severity: 'high', kind: 'unowned-files', subject: 'home' }]).map((x) => x.kind), ['move-owed'], 'a gap in another repo covers nothing');
  });
});
