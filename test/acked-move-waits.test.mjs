// A move set aside with a reason and a date reads as waiting, with the reason, not as stalled (kit-1756;
// PR #1230's section 2, lifted alone). A move owed or stalled by age alone whose own finding of the kind
// it is in now (move-owed while owed, move-stalled while stalled) the supervisor or the owner set aside
// since the move began reads waiting at rung 0, its words naming the until and the reason, while that ack
// lives: a stalled one only by a dated ack (ack --next --by), at most 7 days. Never a worker's
// or a planner's ack, an ack from before the move, a broken graph, or a move whose acks spent the budget.
// Its finding is still raised and listed under acknowledged with its ack, the Overview's stuck work still
// names it, the ack can be renewed, and a goal's copy of it raises no long-chain. Fixture fleets drive
// the real CLI; every move is held to next-move@1's checker, which takes no new field.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const H = 3600000;
const DAY = 24 * H;
const iso = (ms) => new Date(ms).toISOString();
const LOG = (P) => path.join(P.F.old, 'docs/devteam/run/log');
const append = (P, file, o) => fs.appendFileSync(path.join(LOG(P), file), `${JSON.stringify({ v: 1, ...o })}\n`);
const supFile = (P) => fs.readdirSync(LOG(P)).find((f) => f.startsWith('supervisor'));
let seq = 0;
const idAt = (at, who) => { const d = at.replace(/\D/g, ''); return `${who === 'supervisor' ? 'o' : 'h'}-${d.slice(0, 8)}-${d.slice(8, 14)}${String(++seq % 1000).padStart(3, '0')}-${who}`; };
// a worker's phase line, written at a time of the test's choosing
const phase = (P, id, at, from, to) => append(P, `${id}.jsonl`, { id: idAt(at, id), type: 'phase', op: 'new', at, by: id, from, to });
// a finding-ack as cmdAck writes one (source ack; next and until when dated), at a time and by a writer of
// the test's choosing: one from the past, or a worker's or a planner's, can't be written through the CLI
const ackLine = (P, kind, subject, { at = iso(Date.now()), until, reason = 'looked at it', by = 'supervisor', source = 'ack' }) => {
  const o = { id: idAt(at, by), type: 'observation', op: 'new', at, by, source, kind: 'finding-ack', subject: `${kind} ${subject}`, detail: reason, source_ref: `metrics:${kind}:${subject}`, ...(until ? { next: 'look again', until } : {}), refs: [] };
  if (by !== 'supervisor') o.id = `o-${o.id.slice(2)}`;
  append(P, by === 'supervisor' ? supFile(P) : `${by}.jsonl`, o);
};
// the log line the kit wrote whose JSON matches pick, rewritten by edit, in place
const rewriteLine = (P, pick, edit) => {
  for (const f of fs.readdirSync(LOG(P))) {
    const file = path.join(LOG(P), f);
    const lines = cliRead(fs.readFileSync, fs, file, 'utf8').split('\n');
    const i = lines.findIndex((l) => { try { return l && pick(JSON.parse(l)); } catch { return false; } });
    if (i < 0) continue;
    lines[i] = JSON.stringify(edit(JSON.parse(lines[i])));
    fs.writeFileSync(file, lines.join('\n'));
    return;
  }
  assert.fail('no log line matched');
};
const metrics = (P) => json(P.sup(['metrics', '--json']));
// the move findings raised on these subjects, as [kind, subject]
const raisedOn = (P, ...on) => metrics(P).findings.filter((x) => /^move-|^no-next-move$/.test(x.kind) && on.some((s) => x.subject.startsWith(`${s} `))).map((x) => [x.kind, x.subject]);
// the move findings set aside on one subject, with their acks (metrics' acknowledged)
const setAside = (P, subject) => metrics(P).acknowledged.filter((x) => /^move-/.test(x.kind) && x.subject === subject).map((x) => [x.kind, x.ack.until, x.ack.reason]);
// the line under the goal in status: its next move
const statusNext = (P, G) => { const L = P.sup(['status']).split('\n'); const i = L.findIndex((l) => l.includes(G)); assert.ok(i >= 0, `status names ${G}`); return L[i + 1]; };
const flagOf = (P, s) => P.need(s).flag;

test('a stalled give-word set aside with a dated ack reads waiting, with its reason and until, in moves, goal show and status; stalled again once the until has passed', async (t) => {
  const P = project('am-word');
  const G = P.ready('The word');
  P.feature('word', G);
  P.ticket('ch-01-word', 'word');
  const began = iso(Date.now() - 7 * DAY);
  phase(P, 'ch-01-word', began, null, 'awaiting-word');
  const own = 'ticket:ch-01-word give-word:';
  const by = iso(Date.now() + 22 * H);
  const reason = 'the owner said go after the cutoff; promote tomorrow';

  await t.test('C0 unacked: stalled since the word was asked, the goal copying it', () => {
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.move, tm.since, tm.flag, tm.rung], ['give-word', began, 'stalled', 2]);
    assert.deepEqual([goalMove(P, G).via, goalMove(P, G).flag], ['ticket:ch-01-word', 'stalled']);
  });

  await t.test('C1 acked with --next --by and a reason: the ticket, its goal (moves --json, goal show) and status read waiting, naming the until and the reason', () => {
    P.sup(['ack', 'move-stalled', own, '--reason', reason, '--next', 'run the promote step', '--by', by]);
    const words = `Give the word, or merge; set aside until ${by.slice(0, 16)}Z: ${reason}`;
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.flag, tm.rung, tm.since, tm.words], ['waiting', 0, began, words]);
    const gm = goalMove(P, G);
    assert.deepEqual([gm.via, gm.flag, gm.rung, gm.since, gm.words], ['ticket:ch-01-word', 'waiting', 0, began, words]);
    assert.deepEqual(P.goal(G).next_move, gm, 'goal show\'s next_move is the same move');
    const next = statusNext(P, G);
    assert.ok(next.includes(`set aside until ${by.slice(0, 16)}Z: ${reason}`) && /waiting$/.test(next) && !/stalled/.test(next), `status: ${next}`);
  });

  await t.test('C8 nothing is hidden: the finding is listed under acknowledged with its ack, not raised as open', () => {
    assert.deepEqual(setAside(P, own), [['move-stalled', by, reason]]);
    assert.deepEqual(raisedOn(P, 'ticket:ch-01-word', `goal:${G}`), []);
  });

  await t.test('C9 the Overview\'s stuck work still names it: the supervisor\'s ack never quiets it', () => {
    const d = json(P.sup(['dashboard-data']));
    assert.deepEqual((d.stuck_work ?? []).map((x) => [x.subject, x.words]), [['ticket:ch-01-word', 'Give the word, or merge']]);
    // the goal's own copy is read as raised too (copiedMove keeps setAside): the goal still waits on it
    assert.match(d.stuck_work[0].root, /a goal waits on it: "The word"/);
  });

  await t.test('C10 a goal\'s own copy of the set-aside move, 7 days on, raises no long-chain', () => {
    assert.deepEqual(metrics(P).findings.filter((f) => f.kind === 'long-chain' && f.subject === G), []);
  });

  await t.test('C11 its cover (waiting-on-supervisor) still belongs to a stuck move: ack refuses it without --next and --by', () => {
    const covers = metrics(P).findings.filter((f) => f.kind === 'waiting-on-supervisor' && String(f.subject) === 'ch-01-word');
    assert.equal(covers.length, 1, `the cover is raised: ${JSON.stringify(covers)}`);
    const r = P.F.run(P.F.old, ['ack', 'waiting-on-supervisor', 'ch-01-word', '--reason', 'plain'], { DEVTEAM_ROLE: 'supervisor' });
    assert.notEqual(r.status, 0, 'a plain ack of the cover is refused');
    assert.match(r.err, /belongs to a stuck move/);
  });

  await t.test('C2 once its ack\'s until has passed: stalled again, in its own words', () => {
    const past = iso(Date.now() - 60000);
    rewriteLine(P, (o) => o.kind === 'finding-ack' && o.subject === `move-stalled ${own}` && o.until === by, (o) => ({ ...o, until: past }));
    const tm = P.need('ticket:ch-01-word');
    assert.deepEqual([tm.flag, tm.rung, tm.words], ['stalled', 2, 'Give the word, or merge']);
    assert.equal(goalMove(P, G).flag, 'stalled');
  });
});

test('what sets a move aside, and what never does', async (t) => {
  const P = project('am-acks');
  const G = P.ready('Acks');
  P.feature('acks', G);
  for (const id of ['ch-21-owed', 'ch-23-spent', 'ch-24-cap', 'ch-25-since', 'ch-26-worker', 'ch-27-planner', 'ch-28-plain', 'ch-29-inbox', 'ch-30-blank', 'ch-31-question']) P.ticket(id, 'acks');
  P.sup(['ticket', 'add', 'ch-22-bad', '--json', JSON.stringify({ title: 'Ticket ch-22-bad', feature: 'acks', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: ['ch-99-missing'], touches: ['ch-22-bad/**'], done_when: ['its check passes in CI'] })]);
  const own = (id, ref = '') => `ticket:${id} give-word:${ref}`;
  const later = iso(Date.now() + 3 * DAY);
  const stalledFor = (id) => phase(P, id, iso(Date.now() - 2 * DAY), null, 'awaiting-word');

  await t.test('C3 an ack written before the move began is an earlier move\'s: stalled', () => {
    stalledFor('ch-25-since');
    ackLine(P, 'move-stalled', own('ch-25-since'), { at: iso(Date.now() - 3 * DAY), until: iso(Date.now() + 2 * DAY) });
    assert.equal(flagOf(P, 'ticket:ch-25-since'), 'stalled');
  });

  await t.test('C4 a worker\'s dated ack sets nothing aside', () => {
    stalledFor('ch-26-worker');
    ackLine(P, 'move-stalled', own('ch-26-worker'), { until: later, by: 'ch-26-worker', reason: 'I am on it' });
    assert.equal(flagOf(P, 'ticket:ch-26-worker'), 'stalled');
  });

  await t.test('C5 a planner\'s dated ack sets nothing aside', () => {
    stalledFor('ch-27-planner');
    // a planner's lines are read from its durable log on main (project/log/plan-<feature>.jsonl), never
    // from run/log: landed there, as its plan's merge lands it
    const at = iso(Date.now());
    const line = { v: 1, id: `o-${idAt(at, 'plan-acks').slice(2)}`, type: 'observation', op: 'new', at, by: 'plan-acks', source: 'ack', kind: 'finding-ack', subject: `move-stalled ${own('ch-27-planner')}`, detail: 'the plan covers it', source_ref: `metrics:move-stalled:${own('ch-27-planner')}`, next: 'look again', until: later, refs: [] };
    P.onMain('docs/devteam/project/log/plan-acks.jsonl', `${JSON.stringify(line)}\n`);
    assert.ok(metrics(P).acknowledged.some((x) => x.kind === 'move-stalled' && x.subject === own('ch-27-planner') && x.ack.by === 'plan-acks'), 'the planner\'s ack is read (metrics lists it)');
    assert.equal(flagOf(P, 'ticket:ch-27-planner'), 'stalled');
  });

  await t.test('C6 a stalled move is set aside only by a dated ack: a plain one leaves it stalled', () => {
    stalledFor('ch-28-plain');
    ackLine(P, 'move-stalled', own('ch-28-plain'), { reason: 'plain' });
    assert.equal(flagOf(P, 'ticket:ch-28-plain'), 'stalled');
  });

  await t.test('C17 an ack that is not the ack command\'s (an Inbox answer, source question) sets nothing aside', () => {
    stalledFor('ch-31-question');
    ackLine(P, 'move-stalled', own('ch-31-question'), { until: later, reason: 'Yes', source: 'question' });
    assert.equal(flagOf(P, 'ticket:ch-31-question'), 'stalled');
  });

  await t.test('C18 a dated ack with a blank reason sets nothing aside', () => {
    stalledFor('ch-30-blank');
    ackLine(P, 'move-stalled', own('ch-30-blank'), { until: later, reason: '  ' });
    assert.equal(flagOf(P, 'ticket:ch-30-blank'), 'stalled');
  });

  const owedAt = iso(Date.now() - 2 * H);
  await t.test('C7 owed and acked move-owed while owed: waiting', () => {
    phase(P, 'ch-21-owed', owedAt, null, 'awaiting-word');
    assert.equal(flagOf(P, 'ticket:ch-21-owed'), 'owed');
    ackLine(P, 'move-owed', own('ch-21-owed'), { reason: 'the soak runs till Friday' });
    assert.equal(flagOf(P, 'ticket:ch-21-owed'), 'waiting', 'owed, acked move-owed: waiting');
  });

  await t.test('C15 set aside while owed: its cover stays at its base severity (no rung-1 raise), and its move-owed is listed under acknowledged', () => {
    const m = metrics(P);
    assert.deepEqual(m.findings.filter((f) => String(f.subject) === 'ch-21-owed').map((f) => [f.kind, f.severity]), [['waiting-on-supervisor', 'medium']]);
    assert.deepEqual(m.acknowledged.filter((x) => x.subject === own('ch-21-owed')).map((x) => [x.kind, x.ack.reason]), [['move-owed', 'the soak runs till Friday']]);
  });

  await t.test('C7b a day on: stalled, the move-owed ack carries nothing over, and metrics raises move-stalled', () => {
    rewriteLine(P, (o) => o.type === 'phase' && o.at === owedAt, (o) => ({ ...o, at: iso(Date.now() - 25 * H) }));
    assert.equal(flagOf(P, 'ticket:ch-21-owed'), 'stalled', 'stalled: the move-owed ack doesn\'t carry over');
    assert.deepEqual(raisedOn(P, 'ticket:ch-21-owed').map((x) => x[0]), ['move-stalled']);
  });

  await t.test('C12 a broken graph (fix-dependency, stuck at once) stays stalled, acked or not', () => {
    const m = P.need('ticket:ch-22-bad');
    assert.equal(m.move, 'fix-dependency');
    ackLine(P, 'move-stalled', `ticket:ch-22-bad fix-dependency:${m.ref.id}`, { until: later });
    assert.equal(flagOf(P, 'ticket:ch-22-bad'), 'stalled');
  });

  await t.test('C13 a move whose acks spent the budget (ack_budget, 3) stays stalled', () => {
    phase(P, 'ch-23-spent', iso(Date.now() - 3 * DAY), null, 'awaiting-word');
    for (let i = 3; i >= 1; i--) ackLine(P, 'move-stalled', own('ch-23-spent'), { at: iso(Date.now() - i * H), until: later });
    assert.equal(flagOf(P, 'ticket:ch-23-spent'), 'stalled');
  });

  await t.test('C14 the owner\'s own dated ack (ack --owner --next --by) sets a stalled move aside, naming its reason', () => {
    stalledFor('ch-29-inbox');
    const by = iso(Date.now() + 2 * DAY);
    P.owner(['ack', 'move-stalled', own('ch-29-inbox'), '--owner', '--reason', 'I will decide on Friday', '--next', 'decide it', '--by', by]);
    const m = P.need('ticket:ch-29-inbox');
    assert.deepEqual([m.flag, m.rung, m.words], ['waiting', 0, `Give the word, or merge; set aside until ${by.slice(0, 16)}Z: I will decide on Friday`]);
  });

  await t.test('C16 a dated ack lives at most 7 days from when it was written, whatever its until says', () => {
    phase(P, 'ch-24-cap', iso(Date.now() - 10 * DAY), null, 'awaiting-word');
    ackLine(P, 'move-stalled', own('ch-24-cap'), { at: iso(Date.now() - 8 * DAY), until: iso(Date.now() + 2 * DAY) });
    assert.equal(flagOf(P, 'ticket:ch-24-cap'), 'stalled');
  });
});

test('a goal held by a chore started --for it (G16): set aside with the chore, and still named in its stuck root', async (t) => {
  const P = project('am-chore');
  const { F } = P;
  const G = P.ready('Chore goal', { source: 'none' });
  P.feature('choregoal', G);
  P.ticket('ch-41-one', 'choregoal');
  P.merge('ch-41-one');
  // chore-c1, one commit made 12 days ago, adopted --for the goal: its ask-idle move (idle since some days
  // after that commit) has stalled for more than the 7 days a long-chain needs
  const dir = path.join(F.base, 'mk-c1');
  F.g(['worktree', 'add', '-q', '-b', 'chore-c1', dir, 'main'], F.old);
  fs.writeFileSync(path.join(dir, 'c1.md'), 'c1\n');
  F.g(['add', '-A'], dir);
  const at = iso(Date.now() - 12 * DAY);
  execFileSync('git', ['commit', '-qm', 'c1'], { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
  F.g(['worktree', 'remove', '--force', dir], F.old);
  P.sup(['chore', 'adopt', 'c1', '--what', 'Tidy the README', '--for', `goal:${G}`]);
  P.sup(['observe-metrics']);
  const cm = P.need('chore:c1');
  const own = `chore:c1 ${cm.move}:${cm.ref?.id ?? ''}`;
  const by = iso(Date.now() + 2 * DAY);

  await t.test('C19 before: the chore is stalled, the goal copies it, and the stuck root names the goal', () => {
    assert.deepEqual([cm.flag, goalMove(P, G).via, goalMove(P, G).flag], ['stalled', 'chore:c1', 'stalled']);
    const d = json(P.sup(['dashboard-data']));
    assert.match(d.stuck_work.find((x) => x.subject === 'chore:c1').root, /a goal waits on it: "Chore goal"/);
  });

  await t.test('C20 set aside with a dated ack: the chore and the goal read waiting, the goal raises no long-chain, and the chore\'s stuck root still names the goal', () => {
    P.sup(['ack', 'move-stalled', own, '--reason', 'the README waits on the rename', '--next', 'open its PR', '--by', by]);
    assert.equal(flagOf(P, 'chore:c1'), 'waiting');
    assert.equal(goalMove(P, G).flag, 'waiting');
    assert.ok(Date.now() - Date.parse(cm.since) > 7 * DAY, 'the wait is past long-chain\'s 7 days');
    assert.deepEqual(metrics(P).findings.filter((f) => f.kind === 'long-chain' && f.subject === G), []);
    assert.deepEqual(setAside(P, own), [['move-stalled', by, 'the README waits on the rename']]);
    const d = json(P.sup(['dashboard-data']));
    assert.match(d.stuck_work.find((x) => x.subject === 'chore:c1').root, /a goal waits on it: "Chore goal"/);
  });
});
