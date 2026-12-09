// The ticket rows of the next-move table (kit-289): for every active, unmerged ticket one move, the
// first row that matches (T1 to T14, T2b after T3); a ticket waiting on a dependency copies its move
// (via); a ready goal with open tickets copies its lead ticket's (G16), flag and all. moves prints
// them grouped by holder, status under each running goal. Fixture projects drive the real CLI; every
// move is held to next-move@1's shape (the checker is kit-287's, as kit-288's goal-rows test copies it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addTicket, goalMove, phase, project, readyGoal, ticketMove } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json, write } from './lib/kit.mjs';
import { familyText } from './lib/kit-1202-shared.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

const DT = path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');

const SRC = cliRead(fs.readFileSync, fs, DT, 'utf8');

const planner = (f) => ({ DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: f });

// the supervisor's hold on a ticket, for a cause the kit can't follow, looked at again in a week
const hold = (P, id, reason) => P.sup(['ticket', 'hold', id, '--reason', reason, '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]);
test('next-moves A13: ticket rows: waits, start, the owner, merge, resume, blocked on a dependency, can\'t start, and held', async (t) => {
  const P = project('a13', { max_active_tickets: 5, next_move_owed_minutes: 0 });
  readyGoal(P, 'Rows', 'rows');
  await t.test('waiting on an unmerged dependency: waits for it (T9), via its move, since the ticket line', () => {
    addTicket(P, 'ch-01-first', 'rows');
    addTicket(P, 'ch-02-after', 'rows', { depends_on: ['ch-01-first'] });
    const dep = ticketMove(P, 'ch-01-first');
    const m = ticketMove(P, 'ch-02-after');
    assert.equal(m.move, 'waits-for-ticket');
    // next_move_owed_minutes is 0 here: the start is owed at once, but owed only is not stuck: the
    // line waits (the root's own move-owed names it) until the root stalls
    assert.equal(m.words, 'Waiting in line: 1 ticket ahead, root ch-01-first (start a worker)');
    assert.deepEqual([m.flag, m.rung, m.chain.ahead, m.chain.depth, m.chain.roots.map((r) => [r.id, r.stuck])], ['waiting', 0, 1, 1, [['ch-01-first', false]]]);
    assert.equal(m.via, 'ticket:ch-01-first');
    assert.deepEqual(m.ref, { kind: 'ticket', id: 'ch-01-first' });
    assert.equal(m.holder, dep.holder);
    assert.equal(m.title, 'Ticket ch-02-after');
    assert.equal(m.since, json(P.F.ok(P.F.old, ['ticket', 'show', 'ch-02-after'])).created_at);
  });
  await t.test('ready, with a free slot: start a worker (T13), covered by idle-capacity', () => {
    const m = ticketMove(P, 'ch-01-first');
    assert.equal(m.move, 'start-worker');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Start a worker');
    assert.equal(m.command, 'worker ch-01-first');
    assert.deepEqual(m.covered_by, [{ kind: 'idle-capacity', subject: '*' }]);
  });
  await t.test('named in an open question\'s blocks: the owner\'s (T3)', () => {
    addTicket(P, 'ch-03-asked', 'rows');
    const Q = P.ask(['--blocks', 'ch-03-asked', '--question', 'Which way for ch-03?', '--recommendation', 'left']);
    const m = ticketMove(P, 'ch-03-asked');
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.deepEqual(m.covered_by, [{ kind: 'blocked-on-owner', subject: 'ch-03-asked' }, { kind: 'owner-question-waiting', subject: Q }]);
  });
  await t.test('held, no open question naming it: the supervisor\'s (T2b), never owed; with one open, the owner\'s (T3 first)', () => {
    addTicket(P, 'ch-04-held', 'rows');
    hold(P, 'ch-04-held', 'waits for the vendor');
    const m = P.raw('ticket:ch-04-held');
    assert.equal(m.move, 'held');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Held: waits for the vendor. Release it, or ask');
    assert.equal(m.command, 'ticket release ch-04-held --reason "…"');
    assert.deepEqual([m.flag, m.rung], ['waiting', 0], 'a hold is a valid wait: waiting, never owed, even past next_move_owed_minutes (0 here)');
    // its wait: what it waits on, and its --until, which moveFindings reads to tell a lapsed hold
    assert.deepEqual(m.wait, { causes: [{ ref: 'external:the-vendor', words: 'the-vendor', state: 'open' }], until: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) });
    const Q = P.ask(['--blocks', 'ch-04-held', '--question', 'Still wanted?', '--recommendation', 'yes']);
    const o = ticketMove(P, 'ch-04-held');
    assert.equal(o.move, 'answer-question');
    assert.equal(o.holder, 'owner');
    assert.deepEqual(o.ref, { kind: 'q', id: Q });
  });
  await t.test('done and unmerged: merge it (T4)', () => {
    addTicket(P, 'ch-05-done', 'rows');
    phase(P, 'ch-05-done', 'done');
    const m = ticketMove(P, 'ch-05-done');
    assert.equal(m.move, 'merge-it');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.command, 'merge ch-05-done');
  });
  await t.test('parked under a running goal: resume it (T7), covered by parked-under-run', () => {
    addTicket(P, 'ch-06-parked', 'rows');
    phase(P, 'ch-06-parked', 'build');
    phase(P, 'ch-06-parked', 'parked', ['--note', 'parked']);
    const m = ticketMove(P, 'ch-06-parked');
    assert.equal(m.move, 'resume');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.command, 'worker ch-06-parked --resume');
    assert.deepEqual(m.covered_by, [{ kind: 'parked-under-run', subject: 'ch-06-parked' }]);
  });
  await t.test('parked under a draining goal: resume it too (T7), covered by parked-under-run', () => {
    const D = readyGoal(P, 'Draining', 'drained');
    addTicket(P, 'ch-16-drained', 'drained');
    phase(P, 'ch-16-drained', 'build');
    phase(P, 'ch-16-drained', 'parked', ['--note', 'parked']);
    P.owner(['goal', 'hold', D, 'drain', '--owner', '--reason', 'finishing up']);
    const m = ticketMove(P, 'ch-16-drained');
    assert.equal(m.move, 'resume');
    assert.equal(m.command, 'worker ch-16-drained --resume');
    assert.deepEqual(m.covered_by, [{ kind: 'parked-under-run', subject: 'ch-16-drained' }]);
  });
  await t.test('blocked with only an unmerged dependency and no message: waits for it (T9), not T6', () => {
    addTicket(P, 'ch-07-blocked', 'rows', { depends_on: ['ch-01-first'] });
    phase(P, 'ch-07-blocked', 'blocked');
    const m = ticketMove(P, 'ch-07-blocked');
    assert.equal(m.move, 'waits-for-ticket');
    assert.equal(m.via, 'ticket:ch-01-first');
  });
  await t.test('blocked with its message unanswered: answer its message (T6)', () => {
    P.F.ok(P.F.old, ['send', 'supervisor', 'which file?', '--kind', 'blocked'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-07-blocked' });
    const m = ticketMove(P, 'ch-07-blocked');
    assert.equal(m.move, 'answer-message');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.ref.kind, 'm');
    assert.ok(m.covered_by.some((c) => c.kind === 'unanswered-message' && c.subject === m.ref.id));
  });
  await t.test('not schedulable (a final review on its branch): can\'t start (T10)', () => {
    addTicket(P, 'ch-08-review', 'rows');
    const { g, old } = P.F;
    g(['checkout', '-q', '-b', 'ticket/ch-08-review'], old);
    write(path.join(old, 'docs/devteam/project/tickets/ch-08-review/reviews/final-1.md'), '# final\n\n- Reviewer: r\n- Date: 2026-11-23\n\nVerdict: APPROVE 0000000000000000000000000000000000000000\n');
    g(['add', '-A', 'docs/devteam/project/tickets'], old);
    g(['commit', '-qm', 'ch-08-review: final'], old);
    g(['checkout', '-q', 'main'], old);
    const m = ticketMove(P, 'ch-08-review');
    assert.equal(m.move, 'cant-start');
    assert.equal(m.words, "Can't start: in review");
    assert.equal(m.holder, 'supervisor');
    // covered only by a finding about its own repo, for its own reason: none says "in review"
    assert.deepEqual(m.covered_by, []);
  });
});

test('next-moves A5: the lead ticket: a goal takes its move, via it, flag and all; awaiting the word beats building', async (t) => {
  const P = project('a5', { next_move_owed_minutes: 0, max_active_tickets: 5 });
  const G = readyGoal(P, 'Lead', 'lead');
  addTicket(P, 'ch-11-build', 'lead');
  addTicket(P, 'ch-12-word', 'lead');
  phase(P, 'ch-11-build', 'build');
  phase(P, 'ch-12-word', 'spec');
  await t.test('both in flight: the furthest along leads (build before spec)', () => {
    const m = goalMove(P, G);
    assert.equal(m.via, 'ticket:ch-11-build');
    assert.equal(m.move, 'build');
    assert.equal(m.holder, 'worker');
    assert.equal(m.title, 'Lead', 'the goal keeps its own title');
  });
  await t.test('one awaiting the word: it leads (the supervisor owes it), and the goal carries its flag', () => {
    phase(P, 'ch-12-word', 'awaiting-word');
    const tk = ticketMove(P, 'ch-12-word');
    const m = goalMove(P, G);
    assert.equal(m.via, 'ticket:ch-12-word');
    assert.equal(m.move, 'give-word');
    assert.equal(tk.flag, 'owed', 'owed past next_move_owed_minutes (0 here)');
    for (const k of ['holder', 'since', 'flag', 'rung', 'words']) assert.equal(m[k], tk[k], `the goal's move carries the ticket's ${k}`);
  });
  await t.test('an Upkeep chore ticket\'s T13 and T8 moves list recurring-stuck on its job; another ticket\'s don\'t', () => {
    P.sup(['ticket', 'add', 'ch-13-recurring-tidy', '--json', JSON.stringify({ title: 'Tidy', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['tidy/**'], done_when: ['the tidy job runs clean'] })]);
    const stuck = { kind: 'recurring-stuck', subject: 'recurring:tidy' };
    const ready = ticketMove(P, 'ch-13-recurring-tidy');
    assert.equal(ready.move, 'start-worker');
    assert.deepEqual(ready.covered_by, [{ kind: 'idle-capacity', subject: '*' }, stuck]);
    phase(P, 'ch-13-recurring-tidy', 'build');
    const built = ticketMove(P, 'ch-13-recurring-tidy');
    assert.equal(built.move, 'build');
    assert.ok(built.covered_by.some((c) => c.kind === stuck.kind && c.subject === stuck.subject), JSON.stringify(built.covered_by));
    assert.ok(!ticketMove(P, 'ch-11-build').covered_by.some((c) => c.kind === 'recurring-stuck'), 'a ticket that runs no job lists none');
  });
});

test('next-moves: a held ticket is waiting past next_move_stall_hours, never stalled or owed', () => {
  const P = project('held-stall', { next_move_owed_minutes: 0, next_move_stall_hours: 0 });
  readyGoal(P, 'Held long', 'heldlong');
  addTicket(P, 'ch-21-held', 'heldlong');
  hold(P, 'ch-21-held', 'waits');
  const m = ticketMove(P, 'ch-21-held');
  assert.equal(m.move, 'held');
  assert.equal(m.flag, 'waiting');
  assert.equal(m.rung, 0);
});

test('next-moves: every ticket and planner move carries its title', () => {
  const P = project('titles');
  const G = readyGoal(P, 'Titled', 'titled');
  addTicket(P, 'ch-31-titled', 'titled', { title: 'A ticket with a title' });
  P.planner('later', G);
  assert.equal(ticketMove(P, 'ch-31-titled').title, 'A ticket with a title');
  assert.equal(P.need('planner:later').title, 'Feature later');
});

test('next-moves: each check this file names is a real test of its own, and no fixture or comment names one', () => {
  const name = new RegExp(`next-moves ${'A'}\\d+:`);
  const own = familyText(import.meta.url, ['holds', 'output']);
  const named = own.split('\n').filter((l) => name.test(l));
  assert.equal(named.length, 2, named.join('\n'));
  for (const l of named) assert.match(l, new RegExp(`^test\\('next-moves ${'A'}\\d+: .+', (async )?\\(t?\\) => \\{$`), `a check is named only as a test's own name, never skipped: ${l}`);
  const fix = path.join(here, 'fixtures', 'next-moves-ticket-rows');
  for (const f of fs.existsSync(fix) ? fs.readdirSync(fix, { recursive: true }) : []) {
    const p = path.join(fix, String(f));
    if (fs.statSync(p).isFile()) assert.doesNotMatch(cliRead(fs.readFileSync, fs, p, 'utf8'), name, `${f} names no check`);
  }
});
