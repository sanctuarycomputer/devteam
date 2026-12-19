// The owner's ack from the Inbox: ask --acks, the owner's Yes, and how long a ruling holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scanTemplates, variants } from './lib/finding-templates.mjs';
import { at, DAY, fixtures, H, loadRuling, now, sleep, SRC, SUP } from './lib/kit-1202-ack-budget.mjs';
import { fleetFixture, json } from './lib/kit.mjs';

const ACKS = { kind: 'production-key-in-worktrees', subject: 'config/master.key', detail: 'copies the key into 3 worktrees', severity: 'medium', sev: 2, days: 7 };

const yesView = (over = {}) => ({ id: 'q-1', status: 'answered', answered_by: 'owner', answered_at: at(2 * H), rewritten: false, in_words: false, choice: 'Yes', answer: 'Yes', acks: ACKS, ...over });

const ownerAck = (over = {}) => ({ kind: 'finding-ack', source: 'question', subject: `${ACKS.kind} ${ACKS.subject}`, refs: ['q-1'], created_at: at(2 * H), created_by: 'owner', ...over });

// Every finding whose detail carries a clock, as its template writes it (asked, then later), and the
// severity it keeps: the owner's Yes holds as the clock ticks. The scan below reads the templates.
const CLOCKS = {
  blocked: ['waiting 1.2h, and no open question', 'waiting 30.5h, and no open question'],
  'blocked-on-owner': ['1.0h on the owner', '49.0h on the owner'],
  'blocked-without-question': ['45 min with no open question', '600 min with no open question'],
  'detail-follow-up': ['not read or followed up (over 3 days now)', 'not read or followed up (over 3 days now)'],
  'held-long': ['parked for 15 days (waiting on the vendor)', 'parked for 40 days (waiting on the vendor)'],
  'lesson-unkept': ['3 candidates unjudged, the oldest for 25 h: k-1, k-2, k-3 (all: k0a1b2c3d4e5f); no prompt carries one until it is accepted', '3 candidates unjudged, the oldest for 22 days: k-1, k-2, k-3 (all: k0a1b2c3d4e5f); no prompt carries one until it is accepted'],
  'link-prs-unread': ['2 PRs unread for 3 h', '2 PRs unread for 70 h'],
  'log-unsynced': ["run/log's newest line is 25 h past origin's chore-log (log through 2026-12-01T10:00:00.000Z): those lines are on this machine's disk alone", "run/log's newest line is 70 h past origin's chore-log (log through 2026-12-01T10:00:00.000Z): those lines are on this machine's disk alone"],
  'observe-metrics-overdue': ['no spend line and no metrics observation for 37 h (the last at 2026-12-01T10:00:00.000Z)', 'no spend line and no metrics observation for 90 h (the last at 2026-12-01T10:00:00.000Z)'],
  'owner-unread': ['unread over 10 minutes, the oldest u-1', 'unread over 10 minutes, the oldest u-1'],
  'park-unsettled': ['parked 3 min ago (cause x)', 'parked 400 min ago (cause x)'],
  'recurring-stale': ['no run in 2 day(s) of grace', 'no run in 2 day(s) of grace'],
  'recurring-stuck': ['stuck past 1 day(s)', 'stuck past 1 day(s)'],
  'release-due': ['waiting 2 h', 'waiting 26 h'],
  'responder-overdue': ['the owner wrote 4 min ago and has no reply', 'the owner wrote 95 min ago and has no reply'],
  'review-unlanded': ['answered 2h ago; the owner\'s result is not on main', 'answered 50h ago; the owner\'s result is not on main'],
  'sensor-failing': ['backing off 5 min', 'backing off 5 min'],
  'session-overdue': ['overdue 12 min with nothing', 'overdue 300 min with nothing'],
  'stale-planner': ['silent for 31 min', 'silent for 400 min'],
  'stale-worker': ['silent for 20 min (phase build)', 'silent for 95 min (phase build)'],
  'thread-undelivered': ['written 3 min ago and no pane took it', 'written 61 min ago and no pane took it'],
  'thread-waiting': ['the owner wrote 5 min ago and has no reply', 'the owner wrote 70 min ago and has no reply'],
  'planner-answer-unrecorded': ["the owner answered it in t-1 12 min ago (u-1, sent with its answering chip), and it isn't recorded", "the owner answered it in t-1 70 min ago (u-1, sent with its answering chip), and it isn't recorded"],
  'unanswered-message': ['m-1 is 12 min old', 'm-1 is 600 min old'],
  'waiting-on-supervisor': ['waiting 0.5h', 'waiting 12.0h'],
  'worktree-orphaned': ['untouched for 30h', 'untouched for 300h'],
  'fleet-idle': ['no worker or planner has run for 1.1h (last sign of life 2026-12-02T10:00:00Z)', 'no worker or planner has run for 1.9h (last sign of life 2026-12-02T10:00:00Z)'],
  'cert-expiring': ['the certificate for a.example expires in 20 day(s)', 'the certificate for a.example expires in 9 day(s)'],
  'review-churn': ['4 final review passes in the last 14 days', '4 final review passes in the last 14 days'],
  'responder-down': ['the responder isn\'t running (for 3 min): no window; the owner\'s turns go to the supervisor meanwhile', 'the responder isn\'t running (for 9 min): no window; the owner\'s turns go to the supervisor meanwhile'],
  'suspended-not-woken': ['suspended, with a line held for it 6 min, and not resumed: not woken yet', 'suspended, with a line held for it 14 min, and not resumed: not woken yet'],
  // the watchdog (kit-295): the age moves alone; a look or a line typed is a new fact
  'supervisor-quiet': ['no wait or tick for 31 min while Answer: answer m-1 is owed, after 3 looks (2 lines typed into its pane, unanswered)', 'no wait or tick for 44 min while Answer: answer m-1 is owed, after 3 looks (2 lines typed into its pane, unanswered)'],
  'dashboard-down': ['the dashboard\'s minute stamp (run/dashboard-tick.json) is 6 min old: it has stopped, so nothing relaunches gone sessions, presses a lost Enter or watches the supervisor (run/dashboard.log says why)', 'the dashboard\'s minute stamp (run/dashboard-tick.json) is 95 min old: it has stopped, so nothing relaunches gone sessions, presses a lost Enter or watches the supervisor (run/dashboard.log says why)'],
  'setup-slot-wait': ['2 gone sessions have waited 4 min for a machine-wide setup slot', '2 gone sessions have waited 25 min for a machine-wide setup slot'],
  // a fleet move past its bound, and the hours moves could hold Upkeep in the last day (past 12 it is high,
  // which ends the ruling anyway)
  'upkeep-move-stale': ['the fleet move f-20261201-000000001 has stood 6 hours and the fleet hasn\'t moved', 'the fleet move f-20261201-000000001 has stood 30 hours and the fleet hasn\'t moved'],
  'upkeep-moves-cycled': ['3 fleet moves in the last day (f-1, f-2, f-3), which could hold Upkeep 1.2 hours of it', '3 fleet moves in the last day (f-1, f-2, f-3), which could hold Upkeep 4.8 hours of it'],
  // moveFindings' ageOf: min, then h, then d
  'move-stalled': ['Build: it builds (held by the worker, 0 min)', 'Build: it builds (held by the worker, 3 d)'],
  'move-owed': ['Answer: answer m-1 (held by the supervisor, 119 min)', 'Answer: answer m-1 (held by the supervisor, 2 h)'],
  'no-next-move': ['Odd: no row (no row knows this state, 5 min)', 'Odd: no row (no row knows this state, 47 h)'],
};

// the ones whose duration is a measurement: a change in it ends the ruling
const MEASURED = { 'slow-gate': ['median 2.0 min over 10 runs', 'median 4.5 min over 10 runs'], 'slow-test': ['a.test: median 30s', 'a.test: median 95s'], 'reply-slow': ['a hand-off to the supervisor waits 2.1 min at the median, over 2 min', 'a hand-off to the supervisor waits 47.5 min at the median, over 2 min'], 'probe-costly': ['mean run 4.2s over its 4s budget', 'mean run 58.0s over its 4s budget'] };

// The reviewers' probe, for every finding the kit writes: each template's clock moved alone reads the
// same (but where its duration is a measurement), and its measurement moved alone reads otherwise.
// A detail built elsewhere (a probe's error, a question's words) carries no clock of the kit's: named here.
const OPAQUE = {
  // the text index (textOf), not findings
  goal: 'index', feature: 'index', ticket: 'index', observation: 'index', knowledge: 'index', problem: 'index', question: 'index', decision: 'index', thread: 'index', phase: 'index',
  'recurring-invalid': 'the registry check\'s problem', 'agent-exited': 'the pane check\'s words', 'owner-question-waiting': 'the question\'s words', 'question-unrated': 'the question\'s words',
  'question-link-changed': 'the moved links', 'link-unreachable': 'the probe\'s problem', 'repo-unreachable': 'git\'s problem', 'link-behind-auth': 'the probe\'s note',
  'package-source-npm-ready': 'the package check\'s words', 'package-source-differs': 'the package check\'s words', 'package-pin-skipped': 'the package check\'s words',
};

const MEASURED_KINDS = ['slow-gate', 'slow-test', 'reply-slow', 'probe-costly'];

// a finding whose subject carries what it measures, so its detail reads the same whatever moves in it:
// escaped-defects' subject is the all-time total, and its detail's window count and retro date move with
// time alone (escaped-defects-window.test.mjs)
const SUBJECT_FACTS = ['escaped-defects'];

test('owner ack from the Inbox: only the owner\'s own Yes counts (ownerSaysYes)', () => {
  const yes = (over) => loadRuling(null).ownerSaysYes(yesView(over));
  assert.equal(yes({}), true, 'a Yes pick');
  assert.equal(yes({ choice: 'Yes', answer: 'Yes — keep it' }), true, 'a Yes pick with a note');
  assert.equal(yes({ in_words: null, choice: null, answer: 'Yes — set it aside', channel: 'cli' }), true, 'no pick recorded, from the owner\'s own terminal: its leading label');
  assert.equal(yes({ in_words: null, choice: null, answer: 'Yes', channel: 'chat', said: 'No, keep it up' }), false, 'from chat: the supervisor typed it');
  assert.equal(yes({ in_words: null, choice: null, answer: 'Yes', channel: 'thread', said: 'Yes' }), false, 'from a thread');
  assert.equal(yes({ choice: 'No', answer: 'No' }), false, 'a No pick');
  assert.equal(yes({ in_words: true, choice: null, answer: 'Yes' }), false, 'words alone, never a reading of them, even a bare Yes');
  assert.equal(yes({ in_words: null, choice: null, answer: 'Yesterday was fine' }), false, 'a leading word that only starts with yes');
  assert.equal(yes({ status: 'defaulted', answered_by: 'supervisor (default)' }), false, 'a default');
  assert.equal(yes({ rewritten: true }), false, 'an answer the question was rewritten after');
  assert.equal(yes({ answered_by: 'supervisor' }), false, 'no one but the owner');
});

test('owner ack from the Inbox: a ruling lasts its days, from the owner\'s line, and cites its question (ownerRuling)', () => {
  const r = (view, ack, t = now) => loadRuling(view).ownerRuling(ack, t);
  const got = r(yesView(), ownerAck());
  assert.ok(got, 'the owner\'s Yes holds');
  assert.equal(got.question, 'q-1');
  assert.deepEqual([got.severity, got.sev], ['medium', 2], 'the severity it was asked at, which a rise ends (rulingHolds)');
  assert.equal(got.until, new Date(now - 2 * H + 7 * DAY).toISOString(), 'seven days from the ack');
  assert.ok(r(yesView(), ownerAck(), now + 7 * DAY - 2 * H - 1), 'a moment before its days are up');
  assert.equal(r(yesView(), ownerAck(), now + 7 * DAY - 2 * H), null, 'its days are up');
  assert.equal(r(yesView({ acks: { ...ACKS, days: 365 } }), ownerAck(), now + 91 * DAY), null, 'a hand-written period is capped at 90 days');
  assert.equal(r(yesView({ choice: 'No', answer: 'No' }), ownerAck()), null, 'a No behind it');
  assert.equal(r(yesView({ rewritten: true }), ownerAck()), null, 'the question rewritten after the answer');
  assert.equal(r(yesView(), ownerAck({ created_by: 'supervisor' })), null, 'the supervisor\'s line');
  assert.equal(r(yesView(), ownerAck({ created_by: 'ticket' })), null, 'a worker\'s line');
  assert.equal(r(yesView(), ownerAck({ source: 'ack' })), null, 'not from a question');
  assert.equal(r(yesView(), ownerAck({ subject: 'production-key-in-worktrees other.key' })), null, 'another finding than the question asked about');
  assert.equal(r(yesView(), ownerAck({ refs: ['q-2'] })), null, 'no such question');
  assert.equal(r(yesView({ answered_at: at(H) }), ownerAck()), null, 'written before the owner answered');
  // only the owner's latest word counts (doorPickUndone's rule): a later question on the same finding undoes it
  const later = (status, over = {}) => ({ type: 'question', id: 'q-2', acks: { ...ACKS, detail: 'copies the key into 9 worktrees' }, created_at: at(H), view: { status }, ...over });
  const r2 = (others) => loadRuling(yesView(), others).ownerRuling(ownerAck(), now);
  assert.equal(r2([later('answered')]), null, 'a later No (to a worse reading) undoes it');
  assert.equal(r2([later('open')]), null, 'a later question still open');
  assert.ok(r2([later('withdrawn')]), 'a later question withdrawn leaves it');
  assert.ok(r2([later('answered', { created_at: at(4 * H) })]), 'an earlier question leaves it');
  assert.ok(r2([later('answered', { acks: { ...ACKS, subject: 'other.key' } })]), 'another finding\'s question leaves it');
});

test('owner ack from the Inbox: a ruling holds while the detail reads the same, but for an age, and the severity has not risen (ackFacts, rulingHolds)', () => {
  const { ackFacts, rulingHolds } = loadRuling(null);
  const asked = (detail, severity, sev) => ({ facts: ackFacts(detail), severity, ...(sev !== undefined ? { sev } : {}) });
  const x = (detail, severity, sev, base) => { const f = { detail, severity, ...(sev !== undefined ? { sev } : {}) }; if (base) Object.defineProperty(f, 'base', { value: base, enumerable: false }); return f; };
  assert.equal(ackFacts('answered 5h ago'), ackFacts('answered 30h ago'), 'an age');
  assert.equal(ackFacts('seen 1 day(s)  ago'), ackFacts('seen 12 days ago'), 'an age in days, and spacing');
  assert.notEqual(ackFacts('median 2.0 min over 10 runs', 'slow-gate'), ackFacts('median 9.5 min over 10 runs', 'slow-gate'), 'a measured duration is a fact');
  assert.notEqual(ackFacts('up 99.5% of 5 runs'), ackFacts('up 12% of 5 runs'), 'a percentage is no clock');
  assert.ok(rulingHolds(asked('answered 5h ago', 'medium'), x('answered 30h ago', 'medium')), 'an age ticking over keeps it');
  assert.ok(rulingHolds(asked('the same', 'high'), x('the same', 'medium')), 'a lower severity keeps it');
  // a cert counting down: its days left are a fact, and it turns high at 3 days or less
  // a cert counting down: its days left tick, and its own threshold (3 days) shows as high
  assert.ok(rulingHolds(asked('the certificate for a.example expires in 20 day(s)', 'medium'), x('the certificate for a.example expires in 14 day(s)', 'medium')), 'a cert: fewer days left, under its threshold');
  assert.ok(!rulingHolds(asked('the certificate for a.example expires in 20 day(s)', 'medium'), x('the certificate for a.example expires in 1 day(s)', 'high')), 'a cert: crossing into high');
  // asked at high already, no threshold is left to show: its days left are a fact then
  const certHigh = (d0, d1) => rulingHolds({ facts: ackFacts(d0, 'cert-expiring', 'high'), severity: 'high' }, { kind: 'cert-expiring', detail: d1, severity: 'high' });
  assert.ok(!certHigh('the certificate for a.example expires in 2 day(s)', 'the certificate for a.example expires in 0 day(s)'), 'a cert asked at high: down to 0');
  assert.ok(certHigh('the certificate for a.example expires in 2 day(s)', 'the certificate for a.example expires in 2 day(s)'), 'a cert asked at high: unchanged');
  // a one-letter unit is lower case: "M" tokens are a count
  assert.notEqual(ackFacts('3 models unpriced (1.2M tokens)'), ackFacts('3 models unpriced (950.0M tokens)'), 'M tokens are no minutes');
  // a sensor's severity, in its words and its sev
  assert.ok(!rulingHolds(asked('severity 3 from the error sensor', 'medium', 3), x('severity 5 from the error sensor', 'medium', 5)), 'a sensor escalating 3 to 5');
  assert.ok(!rulingHolds(asked('the same words', 'medium', 3), x('the same words', 'medium', 5)), 'its sev rising alone');
  assert.ok(!rulingHolds(asked('the same words', 'medium'), x('the same words', 'high')), 'its severity rising alone');
  // a measured value
  assert.ok(!rulingHolds(asked('up 99.5% this week, under its 99.9% objective', 'medium'), x('up 12% this week, under its 99.9% objective', 'medium')), 'uptime falling');
  assert.ok(!rulingHolds(asked('4 final review passes', 'medium'), x('9 final review passes', 'medium')), 'a count');
  assert.ok(!rulingHolds(asked('copies config/master.key into every worktree', 'high'), x('copies config/production.key into every worktree', 'high')), 'a changed word');
  // the ack budget raising a spent finding (counting the owner's own ack) is no rise: the severity as raised counts
  assert.ok(rulingHolds(asked('the same', 'medium', 2), x('the same', 'high', 3, { severity: 'medium', sev: 2 })), 'the budget\'s raise');
  assert.ok(!rulingHolds(null, x('the same', 'low')), 'no ruling');
});

test('owner ack from the Inbox: every finding\'s clock is masked, so the owner\'s Yes holds as it ticks; a measured duration is a fact', async (t) => {
  const { ackFacts, rulingHolds } = loadRuling(null);
  for (const [kind, [d0, d1]] of Object.entries(CLOCKS)) {
    await t.test(kind, () => assert.ok(rulingHolds({ facts: ackFacts(d0, kind), severity: 'medium' }, { kind, detail: d1, severity: 'medium' }), `${kind}: "${d0}" then "${d1}"`));
  }
  for (const [kind, [d0, d1]] of Object.entries(MEASURED)) {
    await t.test(`${kind} (measured)`, () => assert.ok(!rulingHolds({ facts: ackFacts(d0, kind), severity: 'medium' }, { kind, detail: d1, severity: 'medium' }), kind));
  }
  await t.test('every finding template with a clock is in one table or the other', () => {
    // add(<severity>, '<kind>', … `…${…}<time unit>…` …) on one line, as collectMetrics writes them
    const unit = String.raw`\}\s?(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?|w|weeks?|months?)(?:\(s\))?(?![\w%])`;
    const found = new Set();
    for (const line of SRC.split('\n')) {
      const m = /\badd\([^,]+, '([a-z][a-z-]+)'/.exec(line);
      if (m && new RegExp(unit).test(line.slice(m.index))) found.add(m[1]);
    }
    assert.ok(found.size >= 15, `the scan finds the templates: ${[...found]}`);
    const missing = [...found].filter((k) => !CLOCKS[k] && !MEASURED[k]);
    assert.deepEqual(missing, [], 'a finding writes a clock: add it to CLOCKS (masked) or MEASURED (a fact), with its template\'s words');
    assert.ok(SRC.includes("return min < 120 ? `${min} min` : min < 2880 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;"), 'moveFindings\' ageOf writes min, h and d, as CLOCKS has them');
  });
});

test('owner ack from the Inbox: every finding template, clock moved alone and measurement moved alone (the reviewers\' probe)', () => {
  const { ackFacts } = loadRuling(null);
  const calls = scanTemplates(SRC);
  assert.ok(calls.length >= 120, `the scan reads the add( calls: ${calls.length}`);
  // supervisor-quiet's detail is quietWords' (kit-1261): followed into its detail: templates, one a pane (busy,
  // a shell, another agent, the default), each writing its clock where the probe moves it
  const quietTpls = [...(/^function quietWords\([\s\S]*?\n\}$/m.exec(SRC)?.[0] ?? '').matchAll(/^ {4}detail: `((?:[^`\\]|\\.)*)`,$/gm)].map((m) => m[1]);
  assert.equal(quietTpls.length, 4, 'quietWords writes four details, one a pane');
  for (const tpl of quietTpls) assert.ok(variants(tpl).roles.includes('clock'), `a supervisor-quiet detail writes its clock itself: ${tpl.slice(0, 60)}`);
  for (const c of calls) if (c.kind === 'supervisor-quiet' && c.detail === 'w.detail') c.templates = quietTpls;
  const unclassified = calls.filter((c) => !c.templates.length && !c.plain && !OPAQUE[c.kind]).map((c) => `${c.kind} (line ${c.line}): ${c.detail.slice(0, 60)}`);
  assert.deepEqual(unclassified, [], 'a detail built off the add( line: name where its templates are (a list joined into it is followed) or add it to OPAQUE');
  for (const k of ['reply-slow', 'probe-costly']) assert.ok(calls.some((c) => c.kind === k && c.templates.length), `${k}'s why list is followed`);
  let probes = 0;
  const wrong = [];
  for (const c of calls) for (const tpl of c.templates) {
    const v = variants(tpl);
    if (v.roles.some((r) => r !== 'measure')) {
      probes++;
      const same = ackFacts(v.base, c.kind) === ackFacts(v.clock, c.kind);
      if (same === MEASURED_KINDS.includes(c.kind)) wrong.push(`${c.kind}: clock moved, "${v.base}" vs "${v.clock}" read ${same ? 'the same' : 'otherwise'}`);
    }
    for (const m of v.measures) {
      probes++;
      if (SUBJECT_FACTS.includes(c.kind)) { if (ackFacts(v.base, c.kind) !== ackFacts(m, c.kind)) wrong.push(`${c.kind}: its subject carries the facts, yet "${v.base}" vs "${m}" read otherwise`); continue; }
      if (ackFacts(v.base, c.kind) === ackFacts(m, c.kind)) wrong.push(`${c.kind}: one measurement moved, "${v.base}" vs "${m}" read the same`);
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(probes >= 250, `probes: ${probes}`);
  console.log(`# owner-ack probes: ${probes} over ${calls.length} add( calls`);
});

test('owner ack from the Inbox: ask --acks, and the owner\'s Yes sets the finding aside for its days', async (t) => {
  const F = fleetFixture('owner-ack-inbox');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const fails = (args, role) => { const r = run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  // a project's production key copied into every worktree: a standing high finding only the owner ends
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"], "question_default_after_hours": 0.0003'));
  const enc = path.join(old, 'config/credentials.yml.enc');
  fs.writeFileSync(enc, 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const K = 'production-key-in-worktrees';
  const S = 'config/master.key';
  const sup = (args) => ok(old, args, SUP);
  const metrics = () => json(ok(old, ['metrics', '--json']));
  const open = () => metrics().findings.find((x) => x.kind === K && x.subject === S);
  const acked = () => metrics().acknowledged.find((x) => x.kind === K && x.subject === S);
  let n = 0;
  const ask = (...extra) => sup(['ask', '--acks', `${K} ${S}`, '--question', `Keep the production key reminder set aside, round ${++n}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', `round ${n}`, ...extra]).split('\n').pop().trim();
  const view = (q) => json(ok(old, ['questions', '--id', q, '--json']))[0];
  await t.test('ask refuses what a Yes can\'t set aside', () => {
    assert.ok(open(), 'the finding is live');
    assert.match(fails(['ask', '--acks', `${K} other.key`, '--question', 'Set it aside?', '--recommendation', 'Yes'], SUP), /no current finding/);
    assert.match(fails(['ask', '--for-days', '7', '--question', 'Set it aside?'], SUP), /--for-days goes with --acks/);
    for (const d of ['0', '91', '2.5']) assert.match(fails(['ask', '--acks', `${K} ${S}`, '--for-days', d, '--question', 'Set it aside?', '--recommendation', 'Yes'], SUP), /--for-days is a whole number of days, 1 to 90/);
    assert.match(fails(['ask', '--acks', `${K} ${S}`, '--question', 'Set it aside?'], SUP), /--recommendation Yes or No/);
    assert.match(fails(['ask', '--acks', `${K} ${S}`, '--question', 'Set it aside?', '--recommendation', 'Yes', '--options', 'a', 'b'], SUP), /kit writes its choices/);
    assert.match(fails(['ask', '--acks', `${K} ${S}`, '--question', 'Set it aside?', '--recommendation', 'Yes', '--default', 'Yes'], SUP), /never their silence/);
  });
  await t.test('the question shows Yes, the lengths and No and the period; one open question per finding', () => {
    const q = ask('--for-days', '7');
    const v = view(q);
    assert.deepEqual(v.labels, ['Yes', 'Yes for 2 weeks', 'Yes for 30 days', 'Yes for 90 days', 'Yes until it changes', 'No']);
    assert.match(v.context, /If you answer Yes, the reminder "production-key-in-worktrees: config\/master\.key" \(high\) is set aside for 7 days, or until what it says changes or it grows more severe/);
    assert.deepEqual({ ...v.acks, detail: undefined }, { kind: K, subject: S, severity: 'high', days: 7, detail: undefined });
    assert.match(fails(['ask', '--acks', `${K} ${S}`, '--question', 'Set it aside again?', '--recommendation', 'Yes'], SUP), new RegExp(`${q} already asks the owner`));
    // the supervisor answering is no owner's answer; nor is one it records from chat or a thread
    fails(['answer', q, '--choice', 'Yes'], SUP);
    assert.match(fails(['answer', q, 'Yes', '--from-chat', '--said', 'no, keep that reminder up, do not set it aside'], SUP), /never one recorded from chat/);
    assert.match(fails(['answer', q, 'Yes', '--from-chat', '--said', 'Yes, set it aside'], SUP), /never one recorded from chat/, 'not even the owner\'s quoted Yes');
    assert.match(fails(['answer', q, 'Yes', '--from-turn', 'u-20261202-000000000-owner'], SUP), /never one recorded from a thread/);
    assert.equal(view(q).status, 'open');
    assert.ok(open(), 'still up');
    // the owner's No keeps it up
    ok(old, ['answer', q, '--choice', 'No']);
    assert.ok(open() && !acked(), 'a No sets nothing aside');
  });
  await t.test('words alone, or a default, set nothing aside', () => {
    const q1 = ask();
    const said = ok(old, ['answer', q1, 'yes, keep it', '--in-words']);
    assert.match(said, /stays up: only a Yes sets it aside/);
    assert.ok(open() && !acked(), 'words alone');
    const q2 = ask('--default', 'No');
    sleep(1500);
    sup(['answer', q2, '--defaulted']);
    assert.equal(view(q2).status, 'defaulted');
    assert.ok(open() && !acked(), 'a default');
  });
  await t.test('a finding gone by the time the owner says Yes is not set aside', () => {
    const q = ask();
    fs.rmSync(enc);
    const said = ok(old, ['answer', q, '--choice', 'Yes']);
    assert.match(said, /no longer a finding, so nothing was set aside/);
    fs.writeFileSync(enc, 'not real\n');
    assert.ok(open() && !acked(), 'back, and not set aside');
  });
  await t.test('the owner\'s Yes sets it aside for the days asked, citing the question', () => {
    const q = ask('--for-days', '7');
    const t0 = Date.now();
    const said = ok(old, ['answer', q, '--choice', 'Yes', '--', 'keep it']);
    assert.match(said, /set aside for 7 day\(s\)/);
    assert.ok(!open(), 'out of the findings');
    const a = acked();
    assert.ok(a, 'acknowledged');
    assert.equal(a.ack.by, 'owner');
    assert.equal(a.ack.question, q);
    const until = Date.parse(a.ack.until);
    assert.ok(until >= t0 + 7 * DAY - 5000 && until <= Date.now() + 7 * DAY, `seven days on: ${a.ack.until}`);
    // past finding_ack_hours (24h) it still holds: the hub, hello and box-status read the same metrics
    assert.match(fails(['ask', '--acks', `${K} ${S}`, '--question', 'Set it aside once more?', '--recommendation', 'Yes'], SUP), /set aside by the owner's answer to .*--new-because/, 'not asked again while it holds, but with a stated reason');
  });
  await t.test('it comes back once what it says changes', () => {
    // agent-harness files tracked in git: the subject is the first three, the detail lists five
    for (const f of ['.aider.a', '.aider.b', '.aider.c']) fs.writeFileSync(path.join(old, f), 'x\n');
    g(['add', '-f', '.aider.a', '.aider.b', '.aider.c'], old);
    const R = 'tracked-runtime-file';
    const find = (m) => m.find((x) => x.kind === R);
    const before = find(metrics().findings);
    assert.ok(before, 'the finding is live');
    const q = sup(['ask', '--acks', `${R} ${before.subject}`, '--question', 'Leave the tracked harness files as they are?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1']).split('\n').pop().trim();
    ok(old, ['answer', q, '--choice', 'Yes']);
    assert.ok(!find(metrics().findings) && find(metrics().acknowledged), 'set aside');
    // a fourth: the same subject, another word in what it says
    fs.writeFileSync(path.join(old, '.aider.d'), 'x\n');
    g(['add', '-f', '.aider.d'], old);
    const after = find(metrics().findings);
    assert.ok(after, 'back');
    assert.equal(after.subject, before.subject, 'the same subject');
    assert.ok(!find(metrics().acknowledged), 'no longer set aside');
  });
  await t.test('a Yes to what has changed since it was asked sets nothing aside', () => {
    const R = 'tracked-runtime-file';
    const live = metrics().findings.find((x) => x.kind === R);
    const q = sup(['ask', '--acks', `${R} ${live.subject}`, '--question', 'Leave the four tracked harness files as they are?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'a fourth file']).split('\n').pop().trim();
    fs.writeFileSync(path.join(old, '.aider.e'), 'x\n');
    g(['add', '-f', '.aider.e'], old);
    assert.match(ok(old, ['answer', q, '--choice', 'Yes']), /changed since it was asked/);
    assert.ok(metrics().findings.find((x) => x.kind === R), 'still up');
    // no owner line was written for it, so it would not hold however the finding reads later
    const lines = fs.readdirSync(path.join(old, 'docs/devteam/run/log')).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(old, 'docs/devteam/run/log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    assert.ok(!lines.some((l) => l.kind === 'finding-ack' && (l.refs ?? [])[0] === q), 'no ack line cites it');
  });
});
