// The goal rows and the planner rows of the next-move table (kit-288): for every running goal one
// move, the first row that matches (G1 to G20), and for every planner its own (P1 to P4); a goal
// whose planner holds its move copies it (via), and so does a goal waiting on another's design. Each
// move's flag comes from its holder and age alone (next_move_owed_minutes, next_move_stall_hours).
// Fixture projects drive the real CLI; every move they print is held to next-move@1's shape (the
// checker is kit-287's, copied from test/next-moves.test.mjs, which exports nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, here, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { hasTmux, json } from './lib/kit.mjs';
import { familyText } from './lib/kit-1202-shared.mjs';

const planner = (f) => ({ DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: f });
test('next-moves A1: definition: a draft goal with gaps is the supervisor\'s to ask, then the owner\'s to answer', async (t) => {
  const P = project('a1');
  const G = P.gappy('Define me');
  await t.test('gaps and no question: the supervisor asks (G6), since the goal\'s last change', () => {
    const m = goalMove(P, G);
    assert.equal(m.move, 'ask-definition');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, P.lastChange(G));
    assert.equal(m.title, 'Define me');
    assert.match(m.command, new RegExp(`ask --kind goal-definition --goal ${G}`));
  });
  await t.test('a goal-definition question open: the owner answers it (G5), since it was asked', () => {
    const Q = P.ask(['--kind', 'goal-definition', '--goal', G, '--question', 'What is Define me for?']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(m.since, P.question(Q).asked_at);
    assert.deepEqual(m.covered_by, [{ kind: 'owner-question-waiting', subject: Q }]);
    assert.match(m.words, /^Answer: What is Define me for\?/);
  });
});

test('next-moves A2: planning: start a planner, the planner\'s own move, the planner waiting, plan_after and refine', async (t) => {
  const P = project('a2', { next_move_owed_minutes: 0 });
  await t.test('a defined draft with no planner: the supervisor starts one (G11), covered while idle-planning is raised', () => {
    const G = P.defined('Plan me');
    const m = goalMove(P, G);
    assert.equal(m.move, 'start-planner');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.quiet, null);
    assert.deepEqual(m.covered_by, [{ kind: 'idle-planning', subject: '*' }, { kind: 'memory-full', subject: '*' }]);
    const kinds = json(P.F.ok(P.F.old, ['metrics', '--json'])).findings.map((f) => f.kind);
    assert.ok(kinds.includes('idle-planning'), `idle-planning is raised: ${kinds.join(' ')}`);
  });
  await t.test('a planner in flight: the goal takes its move (G9), via the planner', () => {
    const G = P.defined('Being planned');
    P.planner('beingplanned', G);
    const m = goalMove(P, G);
    const p = P.need('planner:beingplanned');
    assert.equal(p.move, 'planning');
    assert.equal(p.holder, 'planner');
    assert.equal(p.title, 'Feature beingplanned');
    assert.equal(m.via, 'planner:beingplanned');
    assert.equal(m.move, 'planning');
    assert.equal(m.holder, 'planner');
    assert.equal(m.since, p.since);
    assert.equal(m.title, 'Being planned');
  });
  await t.test('its review request unanswered: the supervisor answers the planner (G8), via the planner', () => {
    const G = P.defined('Design waiting');
    P.planner('designwaiting', G);
    P.F.ok(P.F.old, ['send', 'supervisor', 'design ready for review', '--kind', 'review-request'], planner('designwaiting'));
    const msgs = json(P.F.ok(P.F.old, ['dashboard-data'])).planners.find((x) => x.feature === 'designwaiting').waiting_on_supervisor;
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-planner');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.via, 'planner:designwaiting');
    assert.deepEqual(m.ref, { kind: 'm', id: msgs[0].id });
    assert.match(m.words, /^Answer the planner: review-request$/);
  });
  await t.test('plan_after a draft goal: that goal\'s move, via it, with its flag (G10)', () => {
    const A = P.gappy('Ahead of it');
    const B = P.defined('Behind it');
    P.sup(['goal', 'set', B, '--plan-after', A, '--reason', 'its design builds on the other']);
    const a = goalMove(P, A);
    const b = goalMove(P, B);
    assert.equal(a.flag, 'owed', 'the goal ahead owes a move past next_move_owed_minutes (0 here)');
    assert.equal(b.move, 'waits-for-goal');
    assert.equal(b.via, `goal:${A}`);
    assert.deepEqual(b.ref, { kind: 'goal', id: A });
    assert.equal(b.words, "Waits for Ahead of it's design");
    for (const k of ['holder', 'since', 'flag', 'rung']) assert.equal(b[k], a[k], `the copy carries its source's ${k}`);
  });
  await t.test('a plan_after loop: the supervisor breaks it', () => {
    const A = P.defined('Loop one');
    const B = P.defined('Loop two');
    P.sup(['goal', 'set', A, '--plan-after', B, '--reason', 'one waits on two']);
    P.sup(['goal', 'set', B, '--plan-after', A, '--reason', 'two waits on one']);
    for (const G of [A, B]) {
      const m = goalMove(P, G);
      assert.equal(m.move, 'break-plan-after-loop');
      assert.equal(m.holder, 'supervisor');
      assert.equal(m.via, null);
    }
  });
  await t.test('a refine verdict and no planner: the supervisor reworks the design (G7), since the verdict', () => {
    const G = P.defined('Refine me');
    P.owner(['goal', 'decide', G, 'refine', '--notes', 'a tighter measure']);
    const m = goalMove(P, G);
    assert.equal(m.move, 'rework-design');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, P.lastChange(G));
  });
});

test('next-moves A3: approval: the owner\'s open approval question, else the planner\'s unanswered request', async (t) => {
  const P = project('a3');
  const G = P.defined('Approve me');
  P.planner('approveme', G);
  await t.test('no goal-approval question asked, the planner\'s review request unanswered: the supervisor (G8)', () => {
    P.F.ok(P.F.old, ['send', 'supervisor', 'design ready: please ask the owner', '--kind', 'review-request'], planner('approveme'));
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-planner');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.via, 'planner:approveme');
  });
  await t.test('an open goal-approval question: the owner (G5)', () => {
    P.onMain('docs/devteam/project/designs/approve-me.md', '# Approve me\n');
    P.sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
    const Q = P.ask(['--kind', 'goal-approval', '--goal', G, '--question', 'Approve the design for Approve me?', '--recommendation', 'Approve', '--links', JSON.stringify([{ title: 'the design', path: 'docs/devteam/project/designs/approve-me.md' }])]);
    const m = goalMove(P, G);
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(m.via, null);
  });
});

test('next-moves A4: next features: unplanned preconditions and featureless tickets come before the lead ticket', async (t) => {
  const P = project('a4');
  const G = P.ready('Grow it', { milestones: [{ title: 'first', target: 0.5, preconditions: [1], tickets: 1 }, { title: 'then', target: 1, preconditions: [2], tickets: 1 }] });
  // its current milestone (the first) needs precondition 1; the later one's precondition 2 is planned already
  P.feature('later', G, [2]);
  P.ticket('ch-41-later', 'later');
  await t.test('a precondition of the current milestone no feature covers: plan the next features (G14), while a ticket is in flight', () => {
    const m = goalMove(P, G);
    assert.equal(m.move, 'plan-next-features');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Plan the next features');
    assert.equal(m.since, P.goal(G).updates.filter((u) => u.decision?.verdict === 'approve').at(-1).at, 'since the approval');
    assert.deepEqual(m.covered_by, [{ kind: 'idle-planning', subject: '*' }, { kind: 'memory-full', subject: '*' }]);
    const kinds = json(P.F.ok(P.F.old, ['metrics', '--json'])).findings.map((f) => f.kind);
    assert.ok(kinds.includes('idle-planning'), `idle-planning is raised for it: ${kinds.join(' ')}`);
  });
  await t.test('a feature of it with no tickets: plan its tickets (G15), while a ticket is in flight', () => {
    P.feature('first', G, [1]);
    const m = goalMove(P, G);
    assert.equal(m.move, 'plan-tickets');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Plan the tickets for Feature first');
  });
  await t.test('once every feature has tickets: the lead ticket\'s move (G16)', () => {
    P.ticket('ch-42-first', 'first');
    const m = goalMove(P, G);
    assert.equal(m.via, 'ticket:ch-41-later');
    assert.equal(m.move, 'start-worker');
  });
});

test('next-moves: plan branches with no window fill no planner slot: idle-planning still speaks, the goal is not queued', { skip: hasTmux ? false : 'needs tmux: a session that is up, with the planners\' windows gone' }, () => {
  // two plan branches left behind, their windows gone, at a cap of 2: counted, they filled the cap
  // and turned every unplanned goal into a quiet queue with no finding
  const P = project('deadslots', { max_active_planners: 2 });
  P.planner('deadone', P.defined('Dead one'));
  P.planner('deadtwo', P.defined('Dead two'));
  const G = P.defined('Nobody plans me');
  // after a reboot the whole session is missing: every planner is windowless until recovery
  // relaunches it, and each still holds its slot
  assert.equal(goalMove(P, G).quiet, 'queue', 'no tmux session: the branches hold their slots');
  // the session is up and their windows alone are gone: dead branches
  P.window('supervisor');
  const m = goalMove(P, G);
  assert.equal(m.move, 'start-planner');
  assert.equal(m.quiet, null, 'not queued behind dead branches');
  const f = json(P.F.ok(P.F.old, ['metrics', '--json'])).findings.find((x) => x.kind === 'idle-planning');
  assert.ok(f, 'idle-planning is raised');
  assert.match(f.detail, /^0\/2 planners active; nobody is planning .*"Nobody plans me"/);
  assert.ok(f.suggestion.includes(G), f.suggestion);
});

test('next-moves: idle-planning names a ready goal\'s features that name none of its preconditions, not "nobody is planning"', () => {
  const P = project('bare');
  const G = P.ready('Planned bare');
  P.feature('barefeat', G, []);
  const idle = () => json(P.F.ok(P.F.old, ['metrics', '--json'])).findings.find((x) => x.kind === 'idle-planning');
  const f = idle();
  assert.ok(f, 'idle-planning is raised: its preconditions read as unplanned');
  assert.doesNotMatch(f.detail, /nobody is planning/);
  assert.ok(f.detail.includes(`"Planned bare"'s feature barefeat names none of its preconditions: feature set barefeat --json '{"preconditions":["${G}#<n>", …]}'`), f.detail);
  // the suggestion agrees: name them (or drop the goal), not start a planner
  assert.equal(f.suggestion, `name the preconditions of ${G} each of barefeat makes true (feature set barefeat --json '{"preconditions":["${G}#<n>", …]}'), or drop ${G} from the goals of one that makes none true`);
  // a goal nobody plans beside it keeps its planner move, in the detail and the suggestion
  const Gn = P.ready('Nobody plans');
  const both = idle();
  assert.match(both.detail, /nobody is planning "Nobody plans"; "Planned bare"'s feature barefeat names none/);
  assert.match(both.suggestion, new RegExp(`^start a planner for each .*: ${Gn}; name the preconditions of ${G} `));
  assert.ok(!both.suggestion.split('; name')[0].includes(G), 'the bare goal is not one to start a planner for');
  // naming one of them: the rest are a planner's again
  P.sup(['feature', 'set', 'barefeat', '--json', JSON.stringify({ preconditions: [`${G}#1`] })]);
  const after = idle();
  assert.match(after?.detail ?? '', /nobody is planning .*"Planned bare"/);
  assert.ok((after?.suggestion ?? '').includes(G), 'a planner for what is left');
});

test('next-moves: planner rows: the owner\'s question, the supervisor\'s answer, parked, and planning', async (t) => {
  const P = project('planners');
  await t.test('planning, since its last sign of life (P4)', () => {
    P.planner('pfour', P.defined('Four'));
    const p = P.need('planner:pfour');
    const seen = json(P.F.ok(P.F.old, ['dashboard-data'])).planners.find((x) => x.feature === 'pfour').last_seen;
    assert.equal(p.move, 'planning');
    assert.equal(p.holder, 'planner');
    assert.equal(p.since, seen);
    assert.deepEqual(p.covered_by.map((c) => c.kind), ['stale-planner', 'planner-gone', 'agent-exited', 'blocked-prompt', 'other-account']);
    assert.ok(p.covered_by.every((c) => c.subject === 'plan-pfour'));
  });
  await t.test('a message to the supervisor unanswered: the supervisor answers (P2)', () => {
    P.planner('ptwo', P.defined('Two'));
    P.F.ok(P.F.old, ['send', 'supervisor', 'design ready for review', '--kind', 'review-request'], planner('ptwo'));
    const p = P.need('planner:ptwo');
    assert.equal(p.move, 'answer-planner');
    assert.equal(p.holder, 'supervisor');
    assert.equal(p.ref.kind, 'm');
    // its --re closes the message the answer relays (DA-7)
    assert.equal(p.command, `send plan-ptwo "…" --kind ruling --re ${p.ref.id}`);
  });
  await t.test('waiting on an owner question: the owner (P1)', () => {
    const G = P.defined('One');
    P.planner('pone', G);
    const Q = P.ask(['--kind', 'goal-definition', '--goal', G, '--question', 'Which users first?']);
    const p = P.need('planner:pone');
    assert.equal(p.move, 'answer-question');
    assert.equal(p.holder, 'owner');
    assert.deepEqual(p.ref, { kind: 'q', id: Q });
  });
  await t.test('parked: quiet (P3)', () => {
    P.planner('pthree', P.defined('Three'));
    P.F.ok(P.F.old, ['phase', 'parked', '--note', 'parked'], planner('pthree'));
    const p = P.need('planner:pthree');
    assert.equal(p.move, 'parked');
    assert.equal(p.quiet, 'hold');
    assert.equal(p.flag, null);
  });
});

test('next-moves: each check this file names is a real test of its own, and no fixture or comment names one', () => {
  const name = new RegExp(`next-moves ${'A'}\\d+:`);
  const own = familyText(import.meta.url, ['trigger', 'holds', 'readings']);
  const lines = own.split('\n');
  const named = lines.filter((l) => name.test(l));
  assert.ok(named.length >= 6, `${named.length} lines name a check`);
  for (const l of named) assert.match(l, new RegExp(`^test\\('next-moves ${'A'}\\d+: .+', (async )?\\(t?\\) => \\{$`), `a check is named only as a test's own name, never skipped: ${l}`);
  const fix = path.join(here, 'fixtures', 'next-moves-goal-rows');
  for (const f of fs.existsSync(fix) ? fs.readdirSync(fix, { recursive: true }) : []) {
    const p = path.join(fix, String(f));
    if (fs.statSync(p).isFile()) assert.doesNotMatch(fs.readFileSync(p, 'utf8'), name, `${f} names no check`);
  }
});
