// ticket done-elsewhere, round 5 of PR #1084's finals (review G F1, F3, F4; review H F1-F3 and minors):
// the readers that asked "merged?" and mean "landed" or "closed". The evidence is older than the close
// wherever the two dates could be mixed up. Each assertion here is one a mutant of its reader turned red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line, write } from './lib/kit.mjs';
import { lander, mergeAct } from './lib/done-elsewhere.mjs';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { DAY as RDAY, iso, NOW, setup, wchore } from './lib/kit-1202-recurring-chores.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const DAY = 24 * HOUR;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

function fleet(name) {
  const F = fleetFixture(name);
  const { old, g } = F;
  const logDir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  F.land = lander(F);
  F.sup = (args) => F.ok(old, args, SUP);
  F.hand = (o, agoMs, by = 'supervisor') => {
    const d = new Date(Date.now() - agoMs + (n++ % 100));
    const id = o.id ?? `${{ problem: 'p', decision: 'd', knowledge: 'k', phase: 'h', act: 'a', observation: 'o', spend: 's' }[o.type]}-${stamp(d)}-${by}`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, ['supervisor', 'owner'].includes(by) ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  F.ticket = (id, agoMs = 0, extra = {}) => F.hand({ type: 'ticket', id, title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['x'], notes: 'upkeep', ...extra }, agoMs);
  F.phase = (id, to, agoMs, extra = {}) => F.hand({ type: 'phase', to, ...extra }, agoMs, id);
  F.launched = (id, agoMs) => F.hand({ type: 'act', class: 'worker-slots', what: `made worker ${id} in .worktrees/${id}`, refs: [id], reversible: true }, agoMs);
  // closed agoMs ago, as ticket done-elsewhere writes it
  F.closed = (id, commit, agoMs) => F.hand({ type: 'ticket', op: 'set', id, done_elsewhere: { commit, pr: null, why: 'landed by hand', landed_at: new Date(g(['show', '-s', '--format=%cI', commit], old)).toISOString() } }, agoMs);
  F.close = (id, commit) => { const r = F.run(old, ['ticket', 'done-elsewhere', id, '--commit', commit, '--reason', 'landed by hand'], SUP); assert.equal(r.status, 0, r.err); return r; };
  F.spend = (id, usd, agoMs) => F.hand({ type: 'spend', who: id, role: 'worker', phase: 'build', through: ago(agoMs), usd, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, by_model: { 'claude-opus-5-5': { usd, output_tokens: 0 } } }, agoMs);
  F.findings = () => json(F.sup(['metrics', '--json'])).findings;
  return F;
}

test('done-elsewhere: a worker\'s recurring chore closed so is done at the close, and runs again', () => {
  const T = setup('de-worker', { pins: wchore({ every: '1d' }), bump: wchore({ every: '1d' }) });
  const old = T.g(['rev-parse', 'HEAD']);
  const tk = (id) => T.hand('supervisor', { type: 'ticket', feature: 'chores', id, title: 'Recurring: A worker chore', component: 'ops', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ops/**'], done_when: ['the chore is done'] }, NOW - 3 * RDAY);
  const close = (id, ms) => T.hand('supervisor', { type: 'ticket', op: 'set', id, done_elsewhere: { commit: old, pr: null, why: 'x', landed_at: iso(NOW - 10 * RDAY) } }, ms);
  tk('ops-01-recurring-pins');
  T.addLine('pins', { slot: iso(NOW - 10 * RDAY), ref: 'ops-01-recurring-pins', at: NOW - 3 * RDAY });
  assert.equal(T.peek('pins').runs[0].status, 'started');
  close('ops-01-recurring-pins', NOW - 2 * RDAY);
  const run = T.peek('pins').runs[0];
  assert.equal(run.status, 'done');
  T.ok(['recurring', 'start', 'pins']);
  assert.equal(T.ticketsOf('pins').length, 2, 'a new ticket for the next run');
  // a ticket a cut-short start left, closed since, is not taken up again
  tk('ops-05-recurring-bump');
  close('ops-05-recurring-bump', NOW - 2 * RDAY);
  T.ok(['recurring', 'start', 'bump']);
  assert.equal(T.ticketsOf('bump').length, 2, 'a ticket of its own, not the closed one');
});

test('done-elsewhere: a goal whose last ticket closes on evidence older than the owner\'s No is asked again', () => {
  const P = project('de-no');
  const { F, sup, owner } = P;
  const G = P.ready('Asked again');
  P.feature('fno', G);
  P.ticket('n-01-first', 'fno');
  P.merge('n-01-first');
  const sha = lander(F)('n-02 work, landed before the No', 'n-02-missing/a.txt', ago(2 * HOUR));
  const Q = /q-\S+/.exec(sup(['ask', '--class', 'goal-met', '--goal', G, '--recommendation', 'yes']))[0];
  owner(['answer', Q, 'No']);
  P.ticket('n-02-missing', 'fno');
  sup(['ticket', 'set', 'n-02-missing', '--json', JSON.stringify({ notes: `The fix for ${Q}` })]);
  const before = Date.now();
  sup(['ticket', 'done-elsewhere', 'n-02-missing', '--commit', sha, '--reason', 'it was there']);
  const m = goalMove(P, G);
  assert.equal(m.move, 'ask-goal-met', JSON.stringify(m));
  assert.ok(Date.parse(m.since) >= before, 'since the close');
});

test('done-elsewhere: metrics, the roadmap and the duties read a closed ticket as landed, at its close', () => {
  const F = fleet('de-readers');
  const { old, g } = F;
  try {
    const aged = F.land('work landed long ago', 'ch/aged.txt', ago(20 * DAY));

    // a feature's last ticket closed after the last retro, its evidence before it: the retro is due
    F.hand({ type: 'observation', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'r' }, 2 * DAY);
    F.hand({ type: 'feature', id: 'ffin', title: 'Finished', goals: [], stories: [] }, 30 * DAY);
    F.ticket('ch-40-fin', 30 * DAY, { feature: 'ffin', kind: 'build' });
    F.closed('ch-40-fin', aged, DAY);

    // a research spike closed so: the research is as old as its commit
    F.ticket('ch-41-research-x', 30 * DAY, { kind: 'spike' });
    F.closed('ch-41-research-x', aged, DAY);

    // three final passes, then closed; the same, open
    for (const id of ['ch-42-churn', 'ch-43-churn-open']) {
      F.ticket(id, 10 * DAY);
      g(['checkout', '-qb', `ticket/${id}`], old);
      for (const n of [1, 2, 3]) write(path.join(old, `docs/devteam/project/tickets/${id}/reviews/final-${n}.md`), `- Reviewer: sub\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n\nVerdict: CHANGES ${aged}\n`);
      write(path.join(old, `docs/devteam/project/tickets/${id}/spec.md`), `# ${id}\n`);
      g(['add', '-A', 'docs/devteam/project/tickets'], old);
      g(['commit', '-qm', 'reviews'], old);
      g(['checkout', '-q', 'main'], old);
      // and its spec approved with no self-check, with a worker at work
      F.phase(id, 'spec', 3 * HOUR);
      F.hand({ type: 'act', class: 'approve-spec', what: 'spec ok', refs: [id], reversible: true, selfcheck: { skipped: 'the owner wrote it' } }, 2 * HOUR);
      F.phase(id, 'parked', HOUR);
    }
    F.close('ch-42-churn', aged);

    // a session ended in its build: it can be closed, and is over from the close
    F.ticket('ch-44-ended', 12 * DAY);
    F.launched('ch-44-ended', 11 * DAY);
    F.phase('ch-44-ended', 'build', 10 * DAY);
    const live = F.run(old, ['ticket', 'done-elsewhere', 'ch-44-ended', '--commit', aged, '--reason', 'x'], SUP);
    assert.match(live.err, /ch-44-ended has a worker in flight: end it first/);
    assert.ok(F.findings().some((f) => f.subject === 'ch-44-ended' && ['stale-worker', 'agent-exited'].includes(f.kind)), 'silent at work');
    F.hand({ type: 'act', class: 'worker-slots', what: 'ended worker ch-44-ended: done elsewhere', refs: ['ch-44-ended'], reversible: true }, 9 * DAY);
    F.close('ch-44-ended', aged);
    F.sup(['ticket', 'set', 'ch-44-ended', '--json', '{"done_elsewhere": null}']);
    F.closed('ch-44-ended', aged, -1000);

    // costs: five merged tickets at $5, and one closed eight days ago at $90
    for (let i = 0; i < 5; i++) {
      const id = `ch-5${i}-paid`;
      F.ticket(id, 12 * DAY);
      F.phase(id, 'build', 11 * DAY);
      F.spend(id, 5, 10.5 * DAY);
      F.land(`${id}: build it`, `ch/${id}/a.txt`, ago(10 * DAY));
    }
    F.ticket('ch-56-costly', 12 * DAY);
    F.launched('ch-56-costly', 11 * DAY);
    F.phase('ch-56-costly', 'plan', 9 * DAY);
    F.spend('ch-56-costly', 90, 8.9 * DAY);
    F.hand({ type: 'act', class: 'worker-slots', what: 'ended worker ch-56-costly', refs: ['ch-56-costly'], reversible: true }, 8.5 * DAY);

    // an incident mitigating, its fix closed on a commit after it, two days ago, and no deploy since
    const p = F.hand({ type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'mitigating', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 4 * DAY);
    const rule = F.hand({ type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 3.9 * DAY, 'owner');
    F.hand({ type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix it', authority: 'standing-rule', approved_by: rule, refs: [p, 'ch-60-fix'] }, 3.8 * DAY);
    F.ticket('ch-60-fix', 3.7 * DAY, { kind: 'fix' });
    const fix = F.land('the payment fix', 'ch/ch-60-fix/a.txt', ago(3 * DAY));
    F.close('ch-60-fix', fix);

    assert.ok(F.findings().some((f) => f.kind === 'costly-ticket' && f.subject === 'ch-56-costly'), 'open and costly');
    F.closed('ch-56-costly', aged, 8 * DAY);
    const M = json(F.sup(['metrics', '--json']));
    const has = (kind, id) => M.findings.some((f) => f.kind === kind && f.subject === id);
    assert.ok(has('review-churn', 'ch-43-churn-open') && !has('review-churn', 'ch-42-churn'), 'review-churn ends with the close');
    const unchecked = M.findings.filter((f) => f.kind === 'approval-unchecked').map((f) => `${f.subject} ${f.detail}`).join('\n');
    assert.match(unchecked, /ch-43-churn-open/);
    assert.doesNotMatch(unchecked, /ch-42-churn/, 'its approval is history');
    assert.ok(!M.findings.some((f) => f.subject === 'ch-44-ended' && ['stale-worker', 'agent-exited'].includes(f.kind)), 'no resume is asked for a closed ticket');
    assert.ok(!has('costly-ticket', 'ch-56-costly'), 'closed over a week ago');
    assert.ok(M.phase_hours.plan < 30, `its last phase ends at the close, a day on: ${M.phase_hours.plan}`);
    assert.match(M.findings.find((f) => f.kind === 'fix-unverified' && f.subject === p)?.detail ?? '', /^ch-60-fix merged /);

    const d = json(F.ok(old, ['dashboard-data'], SUP));
    assert.ok(d.ooda.retro.reasons.some((x) => x.startsWith('feature ffin finished ')), JSON.stringify(d.ooda.retro.reasons));
    assert.equal(Date.parse(d.upkeep.recurring.builtin.find((b) => b.name === 'research').last_at), Date.parse(g(['show', '-s', '--format=%cI', aged], old)));

    // a hold on a ticket closed since is owed its release from the close
    F.ticket('ch-61-cause', 3 * DAY);
    F.ticket('ch-62-held', 3 * DAY);
    F.hand({ type: 'ticket', op: 'set', id: 'ch-62-held', held: 'after it', held_for: ['ch-61-cause'], held_until: null }, 2.9 * DAY);
    const rate = () => json(F.sup(['roadmap', '--json'])).rate_points_per_day;
    const was = rate();
    const recent = F.land('Merge pull request #90 from org/operator/recent', 'ch/ch-61-cause/a.txt', ago(30 * HOUR));
    const before = Date.now();
    F.close('ch-61-cause', recent);
    const mv = json(F.sup(['moves', '--json'])).moves.find((x) => x.subject === 'ticket:ch-62-held');
    assert.ok(Date.parse(mv.since) >= before, JSON.stringify(mv));
    // the changelog keeps the row of the PR that did the work
    assert.deepEqual(json(F.ok(old, ['dashboard-data'], SUP)).progress.changelog.chores.filter((c) => c.pr === 90).map((c) => c.id), ['operator/recent']);
    assert.equal(rate(), was, 'work the fleet did not build is no throughput');
  } finally { F.done(); }
});

test('done-elsewhere: no worker starts on a closed ticket; only the supervisor reopens, and a newer hold stays; an empty commit is warned of', () => {
  const F = fleet('de-closed');
  const { old, g } = F;
  try {
    F.ticket('ch-01-x');
    F.sup(['ticket', 'hold', 'ch-01-x', '--for', 'external:vendor', '--until', new Date(Date.now() + 5 * DAY).toISOString().slice(0, 10), '--reason', 'the old hold']);
    const c = F.land('its work', 'ch/ch-01-x/a.txt');
    F.close('ch-01-x', c);
    const w = F.run(old, ['worker', 'ch-01-x'], SUP);
    assert.notEqual(w.status, 0);
    assert.match(w.err, /ch-01-x is closed as done elsewhere, at \w{12} \(landed by hand\): .*reopen it first: ticket set ch-01-x/);
    const plan = F.run(old, ['ticket', 'set', 'ch-01-x', '--json', '{"done_elsewhere": null}'], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'fx' });
    assert.notEqual(plan.status, 0);
    assert.match(plan.err, /only the supervisor reopens a ticket closed as done elsewhere/);

    // its commit leaves main, it is held anew, then reopened: the new hold stays
    g(['reset', '-q', '--hard', `${c}^`], old);
    g(['push', '-q', '--force', 'origin', 'main'], old);
    F.sup(['ticket', 'hold', 'ch-01-x', '--for', 'external:vendor', '--until', new Date(Date.now() + 6 * DAY).toISOString().slice(0, 10), '--reason', 'the new hold']);
    F.sup(['ticket', 'set', 'ch-01-x', '--json', '{"done_elsewhere": null}']);
    assert.equal(json(F.sup(['ticket', 'show', 'ch-01-x'])).held, 'the new hold');

    // a landing that changed no files is warned of
    F.ticket('ch-02-empty');
    g(['checkout', '-qb', 'chore-empty'], old);
    g(['commit', '-q', '--allow-empty', '-m', 'nothing'], old);
    const head = g(['rev-parse', 'HEAD'], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '-m', `x\n\nMerged chore-empty at ${head}`, 'chore-empty'], old);
    g(['push', '-q', 'origin', 'main'], old);
    mergeAct(old, 'chore-empty', head);
    assert.match(F.close('ch-02-empty', g(['rev-parse', 'HEAD'], old)).err, /ch-02-empty: \w{12} changed no files, so none of its touches \(ch\/ch-02-empty\/\*\*\)/);
  } finally { F.done(); }
});
