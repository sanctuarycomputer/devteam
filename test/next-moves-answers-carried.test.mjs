// Answers carried out (kit-298): an owner's goal-change answered with its recommendation that
// nobody has applied is the supervisor's move (G4b), and an owner's goal-met yes whose measure's
// check failed leaves an owner-action-failed observation that makes the goal's move the
// supervisor's (G4c) until a reading by the check is taken; then the same open question is the
// owner's again (G4). Fixture projects drive the real CLI; every move they print is held to
// next-move@1's shape (the checker is kit-287's, copied from test/next-moves.test.mjs, which
// exports nothing).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, write } from './lib/kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

/* the next-move@1 checker, as test/next-moves.test.mjs has it */
// The contract's closed lists, as the checker knows them.
const FIELDS = ['subject', 'move', 'words', 'holder', 'ref', 'title', 'since', 'command', 'covered_by', 'quiet', 'via', 'flag', 'rung', 'chore', 'wait', 'chain', 'parts'];
// next-move@1 as kit-287 landed it, and the waits goal's additions (kit-570)
const FIRST_SUBJECT_KINDS = ['goal:', 'ticket:', 'planner:', 'chore:'];
const SUBJECT_KINDS = [...FIRST_SUBJECT_KINDS, 'follow-up:', 'thread:', 'answer:', 'duty:', 'record:'];
const HOLDERS = ['owner', 'supervisor', 'planner', 'worker', 'nobody'];
const FIRST_REF_KINDS = ['q', 'm', 'ticket', 'goal', 'chore', 'pr'];
const REF_KINDS = [...FIRST_REF_KINDS, 'o', 't', 'a'];
const QUIET = [null, 'hold', 'drain', 'queue'];
const VIA_KINDS = [null, 'ticket:', 'planner:', 'goal:', 'chore:'];
const FLAGS = [null, 'owed', 'stalled', 'none', 'waiting'];
const RUNGS = [0, 1, 2];
const CHORE_KEYS = ['branch', 'ahead', 'pr', 'for'];
const WAIT_STATES = ['open', 'resolved', 'failed'];
const ALWAYS = FIELDS.filter((f) => f !== 'chore' && f !== 'wait' && f !== 'chain' && f !== 'parts');
const LISTS = { fields: FIELDS, subject: SUBJECT_KINDS, holder: HOLDERS, 'ref.kind': REF_KINDS, quiet: QUIET, via: VIA_KINDS, flag: FLAGS, rung: RUNGS, chore: CHORE_KEYS, 'wait.state': WAIT_STATES, 'parts.by': ['holder', 'turn'] };

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const isIso = (s) => typeof s === 'string' && ISO.test(s) && !Number.isNaN(Date.parse(s));
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const kindOf = (s) => (typeof s === 'string' ? (s.match(/^(goal|ticket|planner|chore|follow-up|thread|answer|duty|record):\S+$/)?.[1] ?? null) : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (s) => typeof s === 'string' && s.trim() !== '';

// The problems with one move, each "<rule>: <detail>".
function moveErrors(m) {
  const e = [];
  const no = (rule, detail) => e.push(`${rule}: ${detail}`);
  if (!isObj(m)) return ['field-missing: not an object'];
  for (const f of ALWAYS) if (!(f in m)) no('field-missing', f);
  for (const f of Object.keys(m)) if (!FIELDS.includes(f)) no('field-unknown', f);
  const kind = kindOf(m.subject);
  if ('subject' in m && !kind) no('subject', String(m.subject));
  if ('move' in m && !(typeof m.move === 'string' && KEBAB.test(m.move))) no('move', String(m.move));
  if ('words' in m && !nonEmpty(m.words)) no('words', 'empty');
  if ('holder' in m && !HOLDERS.includes(m.holder)) no('holder', String(m.holder));
  if ('ref' in m && m.ref !== null) {
    if (!isObj(m.ref)) no('ref', 'not an object or null');
    else {
      if (!REF_KINDS.includes(m.ref.kind)) no('ref-kind', String(m.ref.kind));
      if (m.ref.kind === 'pr') {
        if (!(Number.isInteger(m.ref.id) && m.ref.id > 0)) no('ref-id', `a pr ref's id is the PR number: ${JSON.stringify(m.ref.id)}`);
        if (!nonEmpty(m.ref.url)) no('ref-url', 'a pr ref has no url');
      } else {
        if (!nonEmpty(m.ref.id)) no('ref-id', JSON.stringify(m.ref.id));
        if ('url' in m.ref) no('ref-url', `a ${m.ref.kind} ref has a url`);
      }
      for (const k of Object.keys(m.ref)) if (!['kind', 'id', 'url'].includes(k)) no('ref', `unknown key ${k}`);
    }
  }
  if ('title' in m && !nonEmpty(m.title)) no('title', 'empty');
  if ('since' in m && !isIso(m.since)) no('since', String(m.since));
  if ('command' in m && !(m.command === null || nonEmpty(m.command))) no('command', JSON.stringify(m.command));
  if ('covered_by' in m) {
    if (!Array.isArray(m.covered_by)) no('covered-by', 'not an array');
    else for (const c of m.covered_by) if (!isObj(c) || !nonEmpty(c.kind) || !nonEmpty(c.subject) || Object.keys(c).length !== 2) no('covered-by', JSON.stringify(c));
  }
  if ('quiet' in m && !QUIET.includes(m.quiet)) no('quiet', String(m.quiet));
  if ('via' in m && m.via !== null && !VIA_KINDS.includes(`${kindOf(m.via)}:`)) no('via', String(m.via));
  if ('flag' in m && !FLAGS.includes(m.flag)) no('flag', String(m.flag));
  if ('rung' in m && !RUNGS.includes(m.rung)) no('rung', JSON.stringify(m.rung));
  // parts: on a wait for parts only (waits-for-slot): { behind: [ids], by: holder | turn, parts: [entries], stuck }
  if ('parts' in m) {
    const p = m.parts;
    if (m.move !== 'waits-for-slot') no('parts-extra', `a ${m.move} move carries no parts`);
    if (!isObj(p) || Object.keys(p).sort().join() !== 'behind,by,parts,stuck') no('parts', JSON.stringify(p));
    else {
      if (!Array.isArray(p.behind) || !p.behind.length || !p.behind.every(nonEmpty)) no('parts-behind', JSON.stringify(p.behind));
      if (!['holder', 'turn'].includes(p.by)) no('parts-by', String(p.by));
      if (!Array.isArray(p.parts) || !p.parts.length || !p.parts.every(nonEmpty)) no('parts-parts', JSON.stringify(p.parts));
      if (typeof p.stuck !== 'boolean') no('parts-stuck', JSON.stringify(p.stuck));
    }
  }
  const c4 = kind === 'chore' && isObj(m.chore) && m.chore.pr === null;
  if (m.quiet && m.flag !== null) no('quiet-flag', `a quiet move is never flagged (${m.flag})`);
  if (m.quiet && m.rung !== 0) no('quiet-rung', `a quiet move stays at rung 0 (${m.rung})`);
  if (m.flag === 'owed' && m.holder !== 'supervisor') no('owed-holder', `owed is the supervisor's (${m.holder})`);
  if (m.flag === 'owed' && ![1, 2].includes(m.rung)) no('owed-rung', `an owed move is at rung 1 or 2 (${m.rung})`);
  if (m.flag === 'owed' && c4) no('owed-c4', 'a chore with no PR (C4) is never owed');
  if (m.flag === 'stalled' && m.rung !== 2) no('stalled-rung', `a stalled move is at rung 2 (${m.rung})`);
  if (m.flag === 'none' && m.holder !== 'nobody') no('none-holder', `no next move is nobody's (${m.holder})`);
  if (kind === 'chore' && !('chore' in m)) no('chore-missing', 'a chore move carries chore');
  if (kind && kind !== 'chore' && 'chore' in m) no('chore-extra', `a ${kind} move carries no chore`);
  if ('wait' in m && kind !== 'ticket') no('wait-extra', `a ${kind} move carries no wait`);
  if ('wait' in m && kind === 'ticket') {
    const w = m.wait;
    if (!isObj(w) || Object.keys(w).sort().join() !== 'causes,until' || !Array.isArray(w.causes) || !w.causes.length || !(w.until === null || (typeof w.until === 'string' && DATE.test(w.until)))) no('wait-shape', JSON.stringify(w));
    else for (const c of w.causes) if (!isObj(c) || Object.keys(c).sort().join() !== 'ref,state,words' || !nonEmpty(c.ref) || !nonEmpty(c.words) || !WAIT_STATES.includes(c.state)) no('wait-cause', JSON.stringify(c));
  }
  if (kind === 'chore' && 'chore' in m) {
    const c = m.chore;
    if (!isObj(c) || Object.keys(c).sort().join() !== [...CHORE_KEYS].sort().join()) no('chore-keys', JSON.stringify(c));
    if (isObj(c)) {
      if (c.branch !== `chore-${m.subject.slice('chore:'.length)}`) no('chore-branch', `${c.branch} for ${m.subject}`);
      if (!(Number.isInteger(c.ahead) && c.ahead >= 0)) no('chore-ahead', JSON.stringify(c.ahead));
      if (!(c.pr === null || (isObj(c.pr) && Number.isInteger(c.pr.number) && c.pr.number > 0 && nonEmpty(c.pr.url) && Object.keys(c.pr).length === 2))) no('chore-pr', JSON.stringify(c.pr));
      if (!(Array.isArray(c.for) && c.for.every(nonEmpty))) no('chore-for', JSON.stringify(c.for));
    }
  }
  return e;
}
/* end of the checker */

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

// A fixture project and the steps the tests take on it through the CLI.
function project(name) {
  const F = fleetFixture(`nm-${name}`);
  const { old, ok, run, g } = F;
  const sup = (args) => ok(old, args, SUP);
  const owner = (args) => ok(old, args);
  // where the goals came from: goal add asks for --from
  const from = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']));
  let prio = 0;
  const P = {
    F, sup, owner,
    // a fully defined draft goal: owner-read by default, or repo or prod with its check and a baseline reading
    defined: (title, { source = 'owner', check = 'cat gaps.txt', target = 0 } = {}) => {
      const measure = source === 'owner' ? ['--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`]
        : ['--measure', 'gaps', '--target', String(target), '--unit', 'gaps', '--direction', 'down', '--source', source, '--check', check];
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, ...measure, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', String(++prio), '--from', from]));
      if (source !== 'owner') sup(['goal', 'reading', G, '--run']);
      return G;
    },
    // approved by the owner, with its milestones
    ready: (title, opts = {}) => {
      const G = P.defined(title, opts);
      const ms = opts.source && opts.source !== 'owner' ? [{ title: 'all of it', target: opts.target ?? 0, preconditions: [1, 2], tickets: 2 }] : [{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }];
      sup(['goal', 'set', G, '--milestones', JSON.stringify(ms)]);
      owner(['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    onMain: (file, text) => { write(path.join(old, file), text); g(['add', '-A'], old); g(['commit', '-qm', file], old); g(['push', '-q', 'origin', 'main'], old); },
    gone: (file) => { g(['rm', '-q', file], old); g(['commit', '-qm', `rm ${file}`], old); g(['push', '-q', 'origin', 'main'], old); },
    ask: (args) => first(sup(['ask', ...args])),
    // a goal-change question on G proposing change, and the owner's answer to it
    change: (G, change, question, answer = 'Yes') => { const C = P.ask(['--class', 'goal-change', '--goal', G, '--change', JSON.stringify(change), '--question', question, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'another change of it']); owner(['answer', C, answer]); return C; },
    question: (Q) => json(ok(old, ['questions', '--id', Q, '--json']))[0],
    goalMet: (G) => json(ok(old, ['questions', '--json'])).filter((q) => q.class === 'goal-met' && q.goal === G),
    failed: () => json(ok(old, ['log', '--json'])).filter((o) => o.type === 'observation' && o.kind === 'owner-action-failed'),
    run: (args, role) => run(old, args, role),
    move: (G) => {
      const out = json(ok(old, ['moves', '--json']));
      for (const m of out.moves) assert.deepEqual(moveErrors(m), [], `${m.subject} fits next-move@1: ${JSON.stringify(m)}`);
      return out.moves.find((m) => m.subject === `goal:${G}`) ?? assert.fail(`goal:${G} has a move`);
    },
  };
  projects.push(P);
  return P;
}

test('next-moves A24: an owner\'s goal-change answer nobody applied is the supervisor\'s to apply (G4b)', async (t) => {
  const P = project('a24-change');
  const G = P.ready('Carry me');
  let C;
  let Q;
  await t.test('answered with its recommendation and not applied: apply it, in the question\'s own words, never a new question', () => {
    C = P.change(G, { horizon: '2027-06-30' }, 'Set its horizon to 30 June 2027?');
    const m = P.move(G);
    assert.equal(m.move, 'apply-answer');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, 'Apply your answer: Set its horizon to 30 June 2027?');
    assert.equal(m.command, `goal set ${G} --approved ${C}`);
    assert.deepEqual(m.ref, { kind: 'q', id: C });
    assert.equal(m.since, P.question(C).answered_at);
  });
  await t.test('ahead of an open goal-met question (G4); once applied, the next row', () => {
    Q = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
    assert.equal(P.move(G).move, 'apply-answer', 'G4b comes before G4');
    P.sup(['goal', 'set', G, '--approved', C]);
    const m = P.move(G);
    assert.equal(m.move, 'answer-goal-met', 'applied: the next row, G4');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
  });
  await t.test('a No matches no G4b, and a later No on the same field replaces nothing', () => {
    const Ca = P.change(G, { horizon: '2027-09-30' }, 'Set its horizon to 30 September 2027?');
    const Cb = P.change(G, { horizon: '2027-10-15' }, 'Set its horizon to 15 October 2027?', 'No');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: Ca }, `${Ca}'s yes stands after ${Cb}'s No`);
    P.sup(['goal', 'set', G, '--approved', Ca]);
    assert.equal(P.move(G).move, 'answer-goal-met', `${Cb}, a No, is no G4b`);
  });
  await t.test('a later answered goal-change setting the same field replaces it; one setting another field does not', () => {
    const C3 = P.change(G, { horizon: '2027-07-31' }, 'Set its horizon to 31 July 2027?');
    const C4 = P.change(G, { horizon: '2027-08-31' }, 'Set its horizon to 31 August 2027?');
    const C6 = P.change(G, { outcome: 'Carry me holds, and says so' }, 'Say that it says so?');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: C4 }, `${C3} is replaced by ${C4}; ${C4} was answered before ${C6}`);
    P.sup(['goal', 'set', G, '--approved', C4]);
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: C6 }, `${C6} sets another field, so ${C4} replaced it not`);
    P.sup(['goal', 'set', G, '--approved', C6]);
    assert.equal(P.move(G).move, 'answer-goal-met', `${C3}, replaced, never comes back`);
  });
  await t.test('a later yes setting only some of its fields replaces it not: both, the first answered first', () => {
    const Cp = P.change(G, { horizon: '2027-12-31', outcome: 'Carry me holds, partly' }, 'Set its horizon to 31 December 2027 and say it holds partly?');
    const Cq = P.change(G, { horizon: '2028-02-28' }, 'Set its horizon to 28 February 2028?');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: Cp }, `${Cq} sets only some of ${Cp}'s fields`);
    P.sup(['goal', 'set', G, '--approved', Cp]);
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: Cq });
    P.sup(['goal', 'set', G, '--approved', Cq]);
    assert.equal(P.move(G).move, 'answer-goal-met');
  });
  await t.test('the owner\'s own change to a field after their yes replaces it', () => {
    const Co = P.change(G, { horizon: '2028-03-31' }, 'Set its horizon to 31 March 2028?');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: Co });
    P.owner(['goal', 'set', G, '--outcome', 'Carry me holds, as the owner says', '--owner']);
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: Co }, 'an owner edit of another field leaves it standing');
    P.owner(['goal', 'set', G, '--horizon', '2028-04-30', '--owner']);
    assert.equal(P.move(G).move, 'answer-goal-met', `the owner set the horizon after ${Co}`);
  });
  await t.test('one an act cites (approved_by) matches no G4b', () => {
    const C5 = P.change(G, { horizon: '2027-10-31' }, 'Set its horizon to 31 October 2027?');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: C5 });
    P.sup(['act', '--class', 'goal-change', '--approved', C5, '--refs', G, '--', `applied ${C5} by hand`]);
    assert.equal(P.move(G).move, 'answer-goal-met');
  });
  await t.test('one a decision cites (approved_by) matches no G4b', () => {
    const C7 = P.change(G, { horizon: '2027-11-30' }, 'Set its horizon to 30 November 2027?');
    assert.deepEqual(P.move(G).ref, { kind: 'q', id: C7 });
    P.sup(['decide', '--class', 'goal-change', '--approved', C7, '--refs', G, '--', `apply ${C7} by hand`]);
    assert.equal(P.move(G).move, 'answer-goal-met');
  });
});

test('next-moves A24: an owner\'s goal-met yes whose check failed is the supervisor\'s to fix (G4c), then the owner\'s again (G4)', async (t) => {
  const P = project('a24-check');
  P.onMain('gaps.txt', '0\n');
  const G = P.ready('Check me', { source: 'repo' });
  const Q = P.ask(['--class', 'goal-met', '--goal', G, '--recommendation', 'yes']);
  let o;
  await t.test('the yes whose check fails: an owner-action-failed observation naming the question and the error\'s last lines, and the question stays open', () => {
    P.gone('gaps.txt');
    const r = P.run(['answer', Q, 'Yes']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /check failed/);
    const fs1 = P.failed();
    assert.equal(fs1.length, 1, 'one observation, written before the error ended the answer');
    o = fs1[0];
    assert.equal(o.subject, G);
    assert.ok(o.refs.includes(Q), `it names ${Q}: ${JSON.stringify(o.refs)}`);
    assert.match(o.detail, new RegExp(Q));
    assert.match(o.detail, /No such file or directory/, 'the error\'s last lines');
    assert.equal(P.question(Q).status, 'open');
  });
  await t.test('G4c: the goal\'s move is the supervisor\'s, fix the measure\'s check, ahead of G4', () => {
    const m = P.move(G);
    assert.equal(m.move, 'fix-measure-check');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.words, "Fix the measure's check");
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(m.since, o.created_at);
    assert.equal(m.command, `goal reading ${G} --run`);
  });
  await t.test('a reading by the check after it: G4 on the same open question, and no new question', () => {
    const asked = P.goalMet(G).length;
    P.onMain('gaps.txt', '0\n');
    P.sup(['goal', 'reading', G, '--run']);
    const m = P.move(G);
    assert.equal(m.move, 'answer-goal-met');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(P.goalMet(G).length, asked, 'no goal-met question was asked');
  });
  let H;
  let QH;
  await t.test('goal status met from the card, whose check prints no number: the same observation, naming the open question', () => {
    P.onMain('gaps2.txt', '0\n');
    H = P.ready('Card me', { source: 'repo', check: 'cat gaps2.txt' });
    QH = P.ask(['--class', 'goal-met', '--goal', H, '--recommendation', 'yes']);
    P.onMain('gaps2.txt', 'nope\n');
    const r = P.run(['goal', 'status', H, 'met']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /not a number/);
    const mine = P.failed().filter((x) => x.refs.includes(QH));
    assert.equal(mine.length, 1);
    assert.match(mine[0].detail, /nope/);
    assert.equal(P.question(QH).status, 'open');
    assert.equal(P.move(H).move, 'fix-measure-check');
  });
  await t.test('a supervisor\'s reading that fails is no owner action: no observation', () => {
    const n = P.failed().length;
    const r = P.run(['goal', 'reading', H, '--run'], SUP);
    assert.notEqual(r.status, 0);
    assert.equal(P.failed().length, n);
  });
  await t.test('a prod goal: its failed yes is G4c until a prod reading, then G4 on the same question', () => {
    P.onMain('gaps3.txt', '0\n');
    const K = P.ready('Prod me', { source: 'prod', check: 'cat gaps3.txt' });
    const QK = P.ask(['--class', 'goal-met', '--goal', K, '--recommendation', 'yes']);
    P.gone('gaps3.txt');
    const r = P.run(['answer', QK, 'Yes']);
    assert.notEqual(r.status, 0);
    assert.equal(P.failed().filter((x) => x.refs.includes(QK)).length, 1);
    assert.equal(P.move(K).move, 'fix-measure-check');
    P.onMain('gaps3.txt', '0\n');
    P.sup(['goal', 'reading', K, '--run']);
    const m = P.move(K);
    assert.equal(m.move, 'answer-goal-met', 'a prod reading after it clears G4c');
    assert.deepEqual(m.ref, { kind: 'q', id: QK });
  });
});

test('next-moves: each check this file names is a real test of its own, and no fixture or comment names one', () => {
  const name = new RegExp(`next-moves ${'A'}\\d+:`);
  const lines = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
  const named = lines.filter((l) => name.test(l));
  assert.equal(named.length, 2, `${named.length} lines name a check`);
  for (const l of named) assert.match(l, new RegExp(`^test\\('next-moves ${'A'}24: .+', (async )?\\(t?\\) => \\{$`), `a check is named only as a test's own name, never skipped: ${l}`);
  // every fixture file, walking real directories only (a fixture may hold links and sockets)
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.isFile() ? [path.join(d, e.name)] : []));
  for (const f of walk(path.join(here, 'fixtures'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), new RegExp(`next-moves ${'A'}24:`), `${path.relative(here, f)} names no check`);
});
