// Follow-ups as records (kit-574; design every-wait-names-its-cause-and-every-put, "Follow-ups", A13 to
// A15): anything noticed and put off is an observation of kind follow-up, checked when it is written,
// left out of Orient and the Awareness Score through one constant of bookkeeping kinds, cited by a
// ticket's from, a chore's --for or a question's --evidence, and the supervisor's move (F2) until one
// of those takes it (F1, its move via it) and lands (F0), or a noise ruling ends it.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addTicket, moveErrors, project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, kit, testDir } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HOUR = 3600000, DAY = 24 * HOUR;
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
const WORKER = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const first = (s) => s.split('\n')[0].trim();
const idOf = (at, writer) => { const d = at.replace(/[-:TZ.]/g, ''); return `${d.slice(0, 8)}-${d.slice(8, 17)}-${writer}`; };

// An observation written by hand at a time the test picks (the CLI stamps now), as the supervisor's
// line: returns its id.
function handObservation(P, body, at) {
  sleep(3);
  const id = `o-${idOf(at, 'supervisor')}`;
  const line = { v: 1, op: 'new', type: 'observation', id, source: 'supervisor', ...body, at, by: 'supervisor' };
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify(line)}\n`);
  return id;
}
const observe = (P, args, role = SUP) => P.F.run(P.F.old, ['observe', ...args], role);
const followUp = (P, subject, detail, role = SUP) => first(P.F.ok(P.F.old, ['observe', '--kind', 'follow-up', '--subject', subject, '--detail', detail], role));
const followUpMove = (P, o) => json(P.F.ok(P.F.old, ['moves', '--json'])).moves.find((m) => m.subject === `follow-up:${o}`) ?? null;
// a read with the wall clock pinned ahead (test/lib/freeze-clock.mjs), in a cold process: a follow-up
// written now is then as old as the test needs, and never dated before the kit's cut-off
const FREEZE = pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs')).href;
function at(P, ms, args) {
  const r = spawnSync(process.execPath, ['--import', FREEZE, path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: P.F.old, env: P.F.env({ ...SUP, DEVTEAM_TEST_FREEZE_AT: new Date(ms).toISOString() }), encoding: 'utf8', input: '' });
  assert.equal(r.status, 0, `${args.join(' ')} at ${new Date(ms).toISOString()}: ${r.stderr}`);
  return json(r.stdout);
}
const moveAt = (P, o, ms) => at(P, ms, ['moves', '--json']).moves.find((m) => m.subject === `follow-up:${o}`) ?? null;
const createdAt = (P, o) => json(P.F.ok(P.F.old, ['log', '--json', '--type', 'observation'])).find((x) => x.id === o).created_at;
const refused = (r, why, what) => { assert.notEqual(r.status, 0, `${what}: refused\n${r.out}\n${r.err}`); assert.match(r.err, why, `${what}: says why`); };
// the body of a top-level function in the kit's source, from its line to the next top-level line
const bodyOf = (name) => { const m = SRC.match(new RegExp(`\\nfunction ${name}\\([^]*?\\n\\}\\n`)); assert.ok(m, `devteam.mjs has function ${name}`); return m[0]; };
// three sightings on one subject, a day apart in last week's Monday to Wednesday, from two writers
function lastWeek(n) { const now = new Date(); const mon = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - ((now.getUTCDay() + 6) % 7) * DAY - 7 * DAY; return new Date(mon + n * DAY + 12 * HOUR).toISOString(); }

test('waits A13: a follow-up is checked when it is written and never feeds Orient or the Awareness Score', async (t) => {
  const P = project('fu-a13');
  readyGoal(P, 'Follow-ups written', 'fuwritten');
  addTicket(P, 'fu-01-board', 'fuwritten');

  await t.test('a worker records one on its ticket; the supervisor on a goal or a feature', () => {
    const o = followUp(P, 'fu-01-board', 'the empty state was left for later', WORKER('fu-01-board'));
    const line = json(P.F.ok(P.F.old, ['log', '--json', '--type', 'observation'])).find((x) => x.id === o);
    assert.equal(line?.kind, 'follow-up', `the line is written: ${JSON.stringify(line)}`);
    assert.equal(line.created_by, 'fu-01-board', "it is the worker's");
    const G = json(P.F.ok(P.F.old, ['goal', 'list', '--json'])).find((g) => g.title === 'Follow-ups written').id;
    followUp(P, G, 'the second milestone was left out');
    followUp(P, 'fuwritten', 'the feature\'s second story was left out');
    followUp(P, 'plan-fuwritten', 'the plan left a question open');
  });

  await t.test('a component in settings is a subject too', () => {
    const C = project('fu-a13-component', { components: { ch: ['ch/**'] } });
    followUp(C, 'ch', 'the component\'s docs were left for later');
    refused(observe(C, ['--kind', 'follow-up', '--subject', 'nowhere', '--detail', 'left for later']), /follow-up.*subject|subject.*follow-up/i, 'a component not in settings');
  });

  await t.test('a chore is a subject once it has started (final-1 F1)', () => {
    P.sup(['chore', 'start', 'fu-subject']);
    followUp(P, 'chore-fu-subject', 'the chore left the docs for later');
  });

  await t.test('an unknown subject is refused, and nothing is written', () => {
    const before = P.F.ok(P.F.old, ['log', '--json', '--type', 'observation']);
    for (const s of ['fu-99-nowhere', 'project', 'chore-nowhere', 'g-20990101-000000000-supervisor', 'plan-nowhere', 't-20990101-000000000-owner']) {
      refused(observe(P, ['--kind', 'follow-up', '--subject', s, '--detail', 'left for later']), /follow-up.*subject|subject.*follow-up/i, `subject ${s}`);
    }
    assert.equal(P.F.ok(P.F.old, ['log', '--json', '--type', 'observation']), before, 'no observation was written');
  });

  await t.test('an empty detail is refused', () => {
    for (const d of ['', '   ']) refused(observe(P, ['--kind', 'follow-up', '--subject', 'fu-01-board', '--detail', d]), /detail/i, `detail ${JSON.stringify(d)}`);
  });

  await t.test('three follow-ups on one ticket, from two writers on three days, make no Orient signal group; three notes do', () => {
    const Q = project('fu-a13-orient');
    readyGoal(Q, 'Orient', 'fuorient');
    addTicket(Q, 'fu-02-orient', 'fuorient');
    addTicket(Q, 'fu-03-control', 'fuorient');
    for (const n of [0, 1, 2]) handObservation(Q, { kind: 'follow-up', subject: 'fu-02-orient', detail: `left for later ${n}` }, lastWeek(n));
    followUp(Q, 'fu-02-orient', 'and one more', WORKER('fu-02-orient'));
    for (const n of [0, 1, 2]) handObservation(Q, { kind: 'note', subject: 'fu-03-control', detail: `noted ${n}` }, lastWeek(n + 0.1));
    const keys = json(Q.F.ok(Q.F.old, ['orient', '--json'])).map((c) => c.key);
    assert.ok(keys.includes('note:fu-03-control'), `the control's three notes are a signal: ${keys}`);
    assert.ok(!keys.some((k) => String(k).startsWith('follow-up:')), `no follow-up signal: ${keys}`);
  });

  await t.test('and no Awareness suggestion and no change to the Awareness Score', () => {
    const base = project('fu-a13-base');
    const withFu = project('fu-a13-score');
    const control = project('fu-a13-control');
    for (const X of [base, withFu, control]) { readyGoal(X, 'Score', 'fuscore'); addTicket(X, 'fu-04-score', 'fuscore'); }
    // the log's first line is its earliest: each project gets one last Monday, so the weeks read alike
    for (const X of [base, withFu, control]) handObservation(X, { kind: 'reading', subject: 'project', detail: 'the log starts' }, lastWeek(-0.4));
    for (const n of [0, 1, 2]) handObservation(withFu, { kind: 'follow-up', subject: 'fu-04-score', detail: `left for later ${n}` }, lastWeek(n));
    for (const n of [0, 1, 2]) handObservation(control, { kind: 'note', subject: 'fu-04-score', detail: `noted ${n}` }, lastWeek(n));
    const aw = (X) => json(X.F.ok(X.F.old, ['dashboard-data'])).awareness;
    const [b, f, c] = [aw(base), aw(withFu), aw(control)];
    const signals = (a) => a.weeks.map((w) => w.parts.signals);
    assert.notDeepEqual(signals(c), signals(b), 'the control: three notes count against the signals part');
    assert.deepEqual(signals(f), signals(b), 'three follow-ups leave the signals part as it was');
    assert.deepEqual(f.weeks.map((w) => w.score), b.weeks.map((w) => w.score), 'and every week\'s score');
    assert.deepEqual(f.suggestions.filter((s) => s.kind === 'signal'), [], 'no suggestion about a follow-up');
  });

  await t.test('signalGroups, recurringGroups and lessonEfficacy read one constant of bookkeeping kinds', () => {
    const decl = SRC.match(/\nconst BOOKKEEPING_KINDS = (\[[^\]]*\]);/);
    assert.ok(decl, 'one top-level const BOOKKEEPING_KINDS');
    assert.equal(SRC.split('\nconst BOOKKEEPING_KINDS = ').length, 2, 'declared once');
    const kinds = JSON.parse(decl[1].replace(/'/g, '"'));
    for (const k of ['reading', 'retro', 'outcome', 'link', 'learning', 'recurring-run', 'recurring-recovered', 'hand-check', 'hand-check-dropped', 'follow-up']) assert.ok(kinds.includes(k), `it holds ${k}`);
    for (const f of ['signalGroups', 'recurringGroups', 'lessonEfficacy']) {
      const body = bodyOf(f);
      assert.match(body, /BOOKKEEPING_KINDS/, `${f} reads it`);
      assert.doesNotMatch(body, /'retro', 'outcome', 'link'/, `${f} keeps no copy of its own`);
    }
  });
});

test('waits A14: a ticket\'s from, a chore\'s --for and a question\'s --evidence take a follow-up and refuse an id that is not one', async (t) => {
  const P = project('fu-a14');
  readyGoal(P, 'Citing', 'fucite');
  addTicket(P, 'fu-10-found', 'fucite');
  const o = followUp(P, 'fu-10-found', 'the export button was left for later');
  const note = first(P.sup(['observe', '--kind', 'note', '--subject', 'fu-10-found', '--detail', 'a plain note']));
  const ghost = 'o-20990101-000000000-supervisor';

  await t.test('ticket add and ticket set: from', () => {
    const add = (id, from) => P.F.run(P.F.old, ['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'fucite', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'], from })], SUP);
    const r = add('fu-11-from', [o]);
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(json(P.F.ok(P.F.old, ['ticket', 'show', 'fu-11-from'])).from, [o]);
    for (const [bad, what] of [[note, 'an observation of another kind'], [ghost, 'an id not in the log']]) {
      refused(add(`fu-12-${what.length}`, [bad]), new RegExp(`${bad}.*follow-up`), `ticket add, ${what}`);
      refused(P.F.run(P.F.old, ['ticket', 'set', 'fu-11-from', '--json', JSON.stringify({ from: [o, bad] })], SUP), new RegExp(`${bad}.*follow-up`), `ticket set, ${what}`);
    }
    assert.deepEqual(json(P.F.ok(P.F.old, ['ticket', 'show', 'fu-11-from'])).from, [o], 'from is as it was');
  });

  await t.test('chore start --for', () => {
    const r = P.F.run(P.F.old, ['chore', 'start', 'fu-chore-ok', '--for', o], SUP);
    assert.equal(r.status, 0, r.err);
    for (const [bad, what] of [[note, 'another kind'], [ghost, 'not in the log']]) refused(P.F.run(P.F.old, ['chore', 'start', `fu-chore-${what.split(' ')[0]}`, '--for', bad], SUP), new RegExp(`${bad}.*follow-up`), `chore start, ${what}`);
  });

  await t.test('chore adopt --for', () => {
    const r = P.F.run(P.F.old, ['chore', 'adopt', 'fu-chore-ok', '--for', o], SUP);
    assert.equal(r.status, 0, r.err);
    for (const [bad, what] of [[note, 'another kind'], [ghost, 'not in the log']]) refused(P.F.run(P.F.old, ['chore', 'adopt', 'fu-chore-ok', '--for', bad], SUP), new RegExp(`${bad}.*follow-up`), `chore adopt, ${what}`);
  });

  await t.test('ask --evidence', () => {
    const r = P.F.run(P.F.old, ['ask', '--question', 'Ship the export button now?', '--recommendation', 'yes', '--evidence', o], SUP);
    assert.equal(r.status, 0, r.err);
    refused(P.F.run(P.F.old, ['ask', '--question', 'Ship it later?', '--recommendation', 'yes', '--evidence', ghost], SUP), new RegExp(ghost), 'ask, an o- id not in the log');
  });
});

test('waits A15: an uncited follow-up is the supervisor\'s (F2), never owed; cited by an open ticket it takes its move (F1); it ends when the ticket merges or a noise ruling names it (F0)', async (t) => {
  const P = project('fu-a15');
  readyGoal(P, 'Rows', 'furows');
  addTicket(P, 'fu-20-found', 'furows');

  await t.test('F2: uncited, the supervisor\'s, ref the follow-up, since it was written; not owed past the owed wait', () => {
    const o = followUp(P, 'fu-20-found', 'the drawer\'s empty state was left for later');
    const when = createdAt(P, o);
    const m = moveAt(P, o, Date.parse(when) + 2 * HOUR);
    assert.ok(m, 'it has a move');
    assert.deepEqual(moveErrors(m), [], 'it fits next-move@1');
    assert.equal(m.move, 'ticket-ask-or-rule-out');
    assert.equal(m.words, 'Ticket it, ask, or rule it out: the drawer\'s empty state was left for later');
    assert.equal(m.holder, 'supervisor');
    assert.deepEqual(m.ref, { kind: 'o', id: o });
    assert.equal(m.since, when);
    assert.equal(m.via, null);
    assert.equal(m.flag, null, 'two hours old, past the owed wait (60 min), and still not owed');
    assert.ok(!at(P, Date.parse(when) + 2 * HOUR, ['metrics', '--json']).findings.some((f) => f.kind === 'move-owed' && f.subject.startsWith(`follow-up:${o}`)), 'no move-owed');
  });

  await t.test('F2 past 24 hours: stalled, rung 2, raising move-stalled', () => {
    const o = followUp(P, 'fu-20-found', 'the second chart was left for later');
    const later = Date.parse(createdAt(P, o)) + 25 * HOUR;
    const m = moveAt(P, o, later);
    assert.equal(m?.flag, 'stalled', JSON.stringify(m));
    assert.equal(m.rung, 2);
    assert.ok(at(P, later, ['metrics', '--json']).findings.some((f) => f.kind === 'move-stalled' && f.subject === `follow-up:${o} ticket-ask-or-rule-out:${o}`), 'move-stalled on it');
  });

  await t.test('F1: cited by an open ticket, it shows that ticket\'s move via it; F0 when it merges', () => {
    const o = followUp(P, 'fu-20-found', 'the import page was left for later');
    addTicket(P, 'fu-21-import', 'furows', { from: [o] });
    const tm = json(P.F.ok(P.F.old, ['moves', '--json'])).moves.find((x) => x.subject === 'ticket:fu-21-import');
    const m = followUpMove(P, o);
    assert.equal(m?.via, 'ticket:fu-21-import', JSON.stringify(m));
    for (const k of ['move', 'words', 'holder', 'since', 'flag']) assert.deepEqual(m[k], tm[k], `${k} is the ticket's`);
    assert.deepEqual(moveErrors(m), []);
    P.merge('fu-21-import');
    assert.equal(followUpMove(P, o), null, 'merged: no move');
  });

  await t.test('superseded instead: F2 again, since the ticket was superseded', () => {
    const o = followUp(P, 'fu-20-found', 'the export page was left for later');
    addTicket(P, 'fu-22-export', 'furows', { from: [o] });
    addTicket(P, 'fu-23-instead', 'furows');
    assert.equal(followUpMove(P, o)?.via, 'ticket:fu-22-export');
    P.sup(['ticket', 'set', 'fu-22-export', '--json', JSON.stringify({ superseded_by: 'fu-23-instead' })]);
    const at = json(P.F.ok(P.F.old, ['ticket', 'show', 'fu-22-export'])).updates.filter((u) => u.superseded_by).at(-1).at;
    const m = followUpMove(P, o);
    assert.equal(m?.move, 'ticket-ask-or-rule-out', JSON.stringify(m));
    assert.equal(m.via, null);
    assert.equal(m.since, at, 'since the supersede');
  });

  await t.test('cited by an open question: the owner\'s answer; answered, it ends', () => {
    const o = followUp(P, 'fu-20-found', 'the dark theme was left for later');
    const Q = P.ask(['--question', 'Build the dark theme now?', '--recommendation', 'yes', '--evidence', o]);
    const m = followUpMove(P, o);
    assert.equal(m?.holder, 'owner', JSON.stringify(m));
    assert.equal(m.words, 'Answer: Build the dark theme now?');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    P.owner(['answer', Q, '--choice', 'yes']);
    assert.equal(followUpMove(P, o), null, 'answered: no move');
  });

  await t.test('cited by an open chore: its move, not the supervisor\'s F2; dropped, F2 again since the drop', () => {
    const o = followUp(P, 'fu-20-found', 'the release notes were left for later');
    P.sup(['chore', 'start', 'fu-notes', '--for', o]);
    const m = followUpMove(P, o);
    assert.ok(m && m.move !== 'ticket-ask-or-rule-out', `the chore carries it: ${JSON.stringify(m)}`);
    assert.ok(m.via === 'chore:fu-notes' || (m.ref?.kind === 'chore' && m.ref.id === 'chore-fu-notes'), 'via the chore, or its ref the chore');
    assert.notEqual(m.flag, 'waiting', 'never a wait that cannot age');
    P.sup(['chore', 'drop', 'fu-notes', '--reason', 'not needed']);
    const d = json(P.F.ok(P.F.old, ['log', '--json', '--type', 'decision'])).filter((x) => x.class === 'chore-drop').at(-1);
    const f2 = followUpMove(P, o);
    assert.equal(f2?.move, 'ticket-ask-or-rule-out', JSON.stringify(f2));
    assert.equal(f2.since, d.created_at, 'since the drop');
  });

  await t.test('a follow-up written before the kit\'s cut-off has no row; one at it has', () => {
    const decl = SRC.match(/\nconst FOLLOW_UPS_FROM = '([^']+)';/);
    assert.ok(decl, 'one top-level const FOLLOW_UPS_FROM');
    const cut = Date.parse(decl[1]);
    assert.ok(Number.isFinite(cut) && cut <= Date.now(), `a date in the past: ${decl[1]}`);
    const old = handObservation(P, { kind: 'follow-up', subject: 'fu-20-found', detail: 'left before the cut-off' }, new Date(cut - 1).toISOString());
    const onIt = handObservation(P, { kind: 'follow-up', subject: 'fu-20-found', detail: 'left at the cut-off' }, new Date(cut).toISOString());
    assert.equal(followUpMove(P, old), null, 'before the cut-off: no row');
    assert.equal(followUpMove(P, onIt)?.move, 'ticket-ask-or-rule-out', 'at the cut-off: F2');
  });

  await t.test('a live orient-noise decision naming it ends it', () => {
    const o = followUp(P, 'fu-20-found', 'the tooltip copy was left for later');
    assert.ok(followUpMove(P, o), 'a move before the ruling');
    P.sup(['decide', '--class', 'orient-noise', '--refs', o, '--', 'not worth doing']);
    assert.equal(followUpMove(P, o), null, 'ruled out: no move');
  });
});
