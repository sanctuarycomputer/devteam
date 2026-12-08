// Detail questions (ask --detail) are never a wait, at every place that reads open questions as one:
// the H map (dashboard-data's held_by), the planner's waiting_on_owner, the owner-absent alert, the
// owner-question-waiting severity, blocked-on-owner (a hold's held_for), stale-worker, fleet-idle's
// onOwner and the suspend wait (sessionWaitsOn). Each case sets a plain question beside the detail
// one, so the wait is shown to be read at all; time passes through a fake clock in a fresh process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, hasTmux, json, line, sessionOf, write } from './lib/kit.mjs';
import { project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { fixture as recoveryFixture } from './lib/recovery-fixture.mjs';
import { IDLE, idleOut, setting, suspended, tick } from './lib/kit-1205-suspend-idle-sessions.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const HOUR = 3600000;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A fake clock: each process started with it reads DT_TEST_CLOCK_MS once and runs that far ahead.
function clocked(F) {
  const clock = path.join(F.base, 'clock.mjs');
  write(clock, `const off = Number(process.env.DT_TEST_CLOCK_MS) || 0;
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  return (ms, args, role = SUP) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, DT, ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
    return r.stdout;
  };
}
// a worker's phase line, as the kit writes it, in its own file
let ms = 0;
function phase(F, id, from, to) {
  // each line its own millisecond, so its id is its own
  const d = new Date(Math.max(Date.now(), ms + 1));
  ms = d.getTime();
  const dir = path.join(F.old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${id}.jsonl`), line({ op: 'new', type: 'phase', id: `h-${stamp(d)}-${id}`, at: d.toISOString(), by: id, from, to }));
}

test('detail questions: no held_by, no planner wait, no owner-absent alert, low owner-question-waiting, no blocked-on-owner, and stale-worker still raised', () => {
  const P = project('detail-waits');
  const { F } = P;
  const at = clocked(F);
  const ask = (args) => P.ask([...RATE, ...args]);
  const G = P.ready('Copy');
  P.feature('copy', G);
  const [T, TP, TH, TS, TSP] = ['ch-01-detail', 'ch-02-plain', 'ch-03-held', 'ch-04-stale', 'ch-05-stale-plain'];
  for (const id of [T, TP, TH, TS, TSP]) P.ticket(id, 'copy');
  // a planner on the goal, with a ticket of its own feature
  P.planner('pcopy', G);
  P.feature('pcopy', G);
  const TPL = 'ch-06-planned';
  P.ticket(TPL, 'pcopy');

  // the detail questions first: the oldest open question on the alert would be one of them
  const qd = ask(['--detail', '--ticket', T, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save']);
  const ql = ask(['--detail', '--ticket', TPL, '--question', 'Should the plan list be sorted by name?', '--recommendation', 'Yes', '--links', JSON.stringify([{ title: 'the design', path: 'docs/devteam/project/log/plan-pcopy.jsonl', ref: 'plan/pcopy' }])]);
  const qh = ask(['--detail', '--ticket', TH, '--question', 'Should the held badge be grey?', '--recommendation', 'Grey']);
  const qs = ask(['--detail', '--ticket', TS, '--question', 'Should the stale badge be amber?', '--recommendation', 'Amber']);
  const detailIds = [qd, ql, qh, qs];
  const qp = ask(['--ticket', TP, '--question', 'Charge per seat or per team?', '--recommendation', 'Per team']);
  const qpg = ask(['--goal', G, '--ticket', TPL, '--question', 'Which users get the plan page first?', '--recommendation', 'Admins']);
  const qsp = ask(['--ticket', TSP, '--question', 'Stripe or Paddle?', '--recommendation', 'Stripe']);
  // one answered with other words, never read or followed up: escalates after three days
  const qe = ask(['--detail', '--ticket', T, '--question', 'Should the cancel button read "Cancel"?', '--recommendation', 'Cancel']);
  P.owner(['answer', qe, 'Back']);
  // and one on a ticket that merged with the recommendation, answered with other words, never read
  const TM = 'ch-07-merged';
  P.ticket(TM, 'copy');
  P.merge(TM);
  const qem = ask(['--detail', '--ticket', TM, '--question', 'Should the merged page say "Done"?', '--recommendation', 'Done']);
  P.owner(['answer', qem, 'Finished']);

  // the H map: held_by names the plain question, never a detail one
  const D = json(F.ok(F.old, ['dashboard-data']));
  const heldBy = (id) => D.tickets.find((r) => r.id === id)?.held_by;
  assert.equal(heldBy(TP), qp, 'a plain question about a ticket holds it');
  assert.equal(heldBy(T), null, 'a detail question holds nothing (heldByMap)');
  assert.equal(heldBy(TS), null);
  // the planner waits on the plain question on its goal, not the detail ones (by goal or by link)
  const pl = D.planners.find((p) => p.feature === 'pcopy');
  assert.ok(pl, 'the planner is listed');
  assert.ok(pl.waiting_on_owner.includes(qpg), `a plain question on its goal is its wait: ${JSON.stringify(pl.waiting_on_owner)}`);
  assert.ok(!pl.waiting_on_owner.includes(ql), 'a detail question linking its plan branch is no wait');

  // a hold whose held_for names a detail question (written before the kit refused one, or by hand):
  // never blocked-on-owner; the plain one is
  const dir = path.join(F.old, 'docs/devteam/run/log');
  const supFile = fs.readdirSync(dir).filter((n) => n.startsWith('supervisor')).sort().pop();
  fs.appendFileSync(path.join(dir, supFile), line({ op: 'set', type: 'ticket', id: TH, held: 'the badge colour', held_for: [qh], held_until: null, at: new Date().toISOString(), by: 'supervisor' }));
  for (const id of [TP, TH]) { phase(F, id, null, 'starting'); phase(F, id, 'starting', 'blocked'); }
  for (const id of [TS, TSP]) { phase(F, id, null, 'starting'); phase(F, id, 'starting', 'build'); }

  const findingsAt = (ms) => json(at(ms, ['metrics', '--json'])).findings;
  const fu = (fs) => fs.find((x) => x.kind === 'detail-follow-up' && x.subject === qe);
  assert.equal(fu(findingsAt(0))?.severity, 'medium', 'a different answer, not yet read: medium');
  assert.equal(fu(findingsAt(2 * 24 * HOUR))?.severity, 'medium', 'two days on: still medium');
  // three and a half days on: past question_default_after_hours, owner_absence_days,
  // stale_after_minutes, and the three days a different answer may go unread
  const later = 3.5 * 24 * HOUR;
  const findings = findingsAt(later);
  const f = (kind, subject) => findings.find((x) => x.kind === kind && x.subject === subject);
  assert.equal(fu(findings)?.severity, 'high', 'unread three days after the answer: high');
  assert.match(fu(findings).detail, /not read or followed up \(over 3 days now\)/);
  // the same for a different answer after its ticket merged (the follow-up state)
  const fm = (fs) => fs.find((x) => x.kind === 'detail-follow-up' && x.subject === qem);
  assert.equal(fm(findingsAt(0))?.severity, 'medium', 'merged, a different answer not yet read: medium');
  assert.match(fm(findingsAt(0)).detail, new RegExp(`${TM} was built with .*not read or followed up$`));
  assert.equal(fm(findingsAt(2 * 24 * HOUR))?.severity, 'medium', 'merged, two days on: still medium');
  assert.equal(fm(findings)?.severity, 'high', 'merged, unread three days after the answer: high');
  assert.match(fm(findings).detail, new RegExp(`${TM} was built with .*not read or followed up \\(over 3 days now\\)`));
  // inbox-stalled counts no detail question: only the plain ones, past their grace
  const all = json(F.ok(F.old, ['questions', '--all', '--json'], SUP));
  const counted = all.filter((q) => !q.detail && q.class !== 'stuck-work' && q.status !== 'withdrawn');
  const answeredN = counted.filter((q) => q.status === 'answered').length;
  const stalled = f('inbox-stalled', 'owner questions');
  if (counted.length >= 4 && answeredN / counted.length < 0.5) assert.match(stalled?.detail ?? '', new RegExp(`^${answeredN} of ${counted.length} answered`));
  else assert.equal(stalled, undefined, `${counted.length} plain questions, ${answeredN} answered: the detail ones don't stall the inbox`);
  assert.ok(f('blocked-on-owner', TP), 'a blocked ticket with a plain question: blocked-on-owner');
  assert.equal(f('blocked-on-owner', TH), undefined, 'a hold naming a detail question is no wait on the owner');
  assert.ok(f('stale-worker', TS), 'a silent worker with only a detail question open is stale');
  assert.equal(f('stale-worker', TSP), undefined, 'one waiting on a plain question is not');
  assert.equal(f('owner-question-waiting', qp)?.severity, 'high', 'a plain question past its grace: high');
  for (const q of detailIds.filter((x) => x !== qe)) {
    const w = f('owner-question-waiting', q);
    assert.equal(w?.severity, 'low', `${q}: a detail question past its grace is low`);
    assert.match(w.suggestion, /no reminder needed/);
  }
  // the owner-absent alert names a plain question, never a detail one
  const alert = json(at(later, ['hello', '--json', '--no-kit'], {})).alert ?? '';
  assert.match(alert, /^A question has waited on you 3 days and blocks /, `the alert: ${alert}`);
  for (const q of detailIds) assert.ok(!alert.includes(q), `${q} is not on the alert: ${alert}`);
  assert.ok([qp, qpg, qsp].some((q) => alert.includes(q)), 'a plain one is');
});

test('detail questions: a worker awaiting the word with only a detail question open keeps the fleet alive (fleet-idle onOwner)', { skip: !hasTmux && 'tmux not installed' }, () => {
  const F = fleetFixture('detail-idle');
  const { old, ok } = F;
  const at = clocked(F);
  const W = 'ch-01-word';
  ok(old, ['ticket', 'add', W, '--json', JSON.stringify({ title: W, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${W}/**`], done_when: ['the tidy check passes in CI'] })], SUP);
  phase(F, W, null, 'starting');
  phase(F, W, 'starting', 'awaiting-word');
  const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
  const s = sessionOf(old, 'detail-idle');
  assert.equal(tmux(['new-session', '-d', '-s', s, '-n', W, 'sleep 600']).status, 0);
  try {
    const idle = () => json(at(2 * HOUR, ['metrics', '--json'])).findings.find((x) => x.kind === 'fleet-idle');
    const qd = ok(old, ['ask', ...RATE, '--detail', '--ticket', W, '--question', 'Should the tidy report be one line?', '--recommendation', 'Yes'], SUP).trim().split(/\s/)[0];
    assert.equal(idle(), undefined, 'awaiting the word, with only a detail question open: it waits on the supervisor, alive');
    const qp = ok(old, ['ask', ...RATE, '--ticket', W, '--question', 'Tidy weekly or daily?', '--recommendation', 'Weekly'], SUP).trim().split(/\s/)[0];
    const g = idle();
    assert.ok(g, 'with a plain question open it waits on the owner, and the fleet is idle');
    // its moves: give an open no-default question a default, the plain one, never the detail one
    assert.ok(g.suggestion.includes(qp), `the plain question is named: ${g.suggestion}`);
    assert.ok(!g.suggestion.includes(qd), 'a detail question needs no default');
  } finally { tmux(['kill-session', '-t', `=${s}`]); F.done(); }
});

test('detail questions: an idle worker with only a detail question open waits on nothing the log names, so it is not suspended (sessionWaitsOn)', { skip: !hasTmux && 'tmux not installed' }, () => {
  const F = recoveryFixture('detail-suspend');
  try {
    setting(F, 60);
    const ask = (args) => { const r = F.run(['ask', ...RATE, ...args]); assert.equal(r.status, 0, r.stderr); return r.stdout.trim().split(/\s/)[0]; };
    for (const id of ['demo-01-detail', 'demo-02-plain']) {
      F.worker(id);
      F.logLine(id, { type: 'phase', from: 'starting', to: 'build' });
      F.agent(id, IDLE);
    }
    ask(['--detail', '--ticket', 'demo-01-detail', '--question', 'Should the demo label be bold?', '--recommendation', 'No']);
    const qp = ask(['--ticket', 'demo-02-plain', '--question', 'Ship the demo to everyone?', '--recommendation', 'Yes']);
    idleOut();
    tick(F);
    const what = suspended(F).map((a) => a.what);
    assert.ok(what.some((w) => w.startsWith('suspended worker demo-02-plain: ') && w.includes(`the owner's answer to ${qp}`)), `the plain question's worker is suspended: ${JSON.stringify(what)}`);
    assert.ok(!what.some((w) => w.startsWith('suspended worker demo-01-detail')), 'a detail question is nothing to wait on');
    assert.ok(F.windows().includes('demo-01-detail'), 'it keeps its window');
  } finally { F.done(); }
});
