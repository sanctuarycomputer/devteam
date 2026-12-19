// kit-1811: an --acks question offers lengths the owner picks as they answer (Yes for the days asked,
// Yes for 2 weeks, Yes for 30 or 90 days, Yes until it changes, No), and the pick sets the finding aside
// for that long; Yes until it changes has no end date, past OWNER_ACK_DAYS_MAX, and ends only when what
// the finding says changes or it grows more severe (rulingHolds).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { at, constText, DAY, fnText, H, now, SRC, SUP } from './lib/kit-1202-ack-budget.mjs';
import { fleetFixture, json } from './lib/kit.mjs';

const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

const ACKS = { kind: 'production-key-in-worktrees', subject: 'config/master.key', detail: 'copies the key into 3 worktrees', severity: 'medium', sev: 2, days: 7 };
const LABELS = ['Yes', 'Yes for 2 weeks', 'Yes for 30 days', 'Yes for 90 days', 'Yes until it changes', 'No'];
const pick = (choice, over = {}) => ({ id: 'q-1', status: 'answered', answered_by: 'owner', answered_at: at(2 * H), rewritten: false, in_words: false, labels: LABELS, choice, answer: choice, acks: ACKS, ...over });
const ack = (ago) => ({ kind: 'finding-ack', source: 'question', subject: `${ACKS.kind} ${ACKS.subject}`, refs: ['q-1'], created_at: at(ago), created_by: 'owner' });

// The ruling's definitions alone, as ack-budget's loadRuling loads them, with the lengths where the kit has them
function load(view, observations = []) {
  const asked = { type: 'question', id: view.id, acks: view.acks, created_at: new Date(Date.parse(view.answered_at) - H).toISOString() };
  const ctx = vm.createContext({
    DAY: 864e5, isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), writerClass: (by) => by,
    logGet: (id) => (id === view.id ? asked : null), questionView: (q) => (q.id === view.id ? view : q.view),
    logObjects: (type) => (type === 'question' ? [asked] : observations),
    plural: (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`,
  });
  const has = (n) => SRC.includes(`\nconst ${n} = `);
  const lengths = `${has('ACK_LENGTHS') ? constText('ACK_LENGTHS', '];\n') : ''}${has('ownerAckDays') ? constText('ownerAckDays', '\n};\n') : ''}`;
  return vm.runInContext(`${constText('OWNER_ACK_DAYS', ';\n')}${constText('OWNER_ACK_DAYS_MAX', ';\n')}${constText('sameAnswer', '};\n')}${constText('MEASURED_DURATION', ';\n')}${constText('COUNTDOWN', ';\n')}${constText('ackFacts', ';\n')}${constText('SEV_RANK', ';\n')}${constText('rulingHolds', '\n};\n')}${constText('ownerSaysYes', '\n};\n')}${constText('acksList', ';\n')}${constText('ackCanChange', ';\n')}${lengths}${fnText('ownerRuling')}\n${fnText('ackChoices')}\n;({ ackFacts, rulingHolds, ownerSaysYes, ownerRuling, ackChoices })`, ctx);
}
// The ruling for a pick, the owner's ack written `ago` before now, read at now
const ruling = (view, ago) => load({ ...view, answered_at: at(ago) }).ownerRuling(ack(ago), now);
const finding = (detail = ACKS.detail, severity = ACKS.severity) => ({ kind: ACKS.kind, subject: ACKS.subject, detail, severity, sev: 2 });

test('C1: Yes until it changes holds at day 91 with the same facts, and a changed fact ends it', () => {
  const v = pick('Yes until it changes');
  const r = ruling(v, 91 * DAY);
  assert.ok(r, 'Yes until it changes still holds at day 91');
  assert.equal(r.until, null, 'no end date');
  const { rulingHolds } = load(v);
  assert.equal(rulingHolds(r, finding()), true, 'the same facts: still set aside');
  assert.equal(rulingHolds(r, finding('copies the key into 4 worktrees')), false, 'a changed fact: raised again');
  assert.equal(rulingHolds(r, finding(ACKS.detail, 'high')), false, 'a higher severity: raised again');
});

test('C1: an ending the tick recorded ends that set-aside alone, and a wait is never set aside with no end', () => {
  const v = pick('Yes until it changes');
  const mine = { ...ack(DAY), id: 'o-1' };
  const ended = (over = {}) => ({ kind: 'set-aside-ended', detector: 'metrics', created_by: 'supervisor', refs: ['o-1', 'q-1'], ...over });
  const r = (obs, view = v) => load({ ...view, answered_at: at(DAY) }, obs).ownerRuling(mine, now);
  assert.ok(r([]), 'positive control: it holds');
  assert.equal(r([ended()]), null, 'the tick ended it');
  assert.ok(r([ended({ refs: ['o-2', 'q-1'] })]), 'another set-aside ended: this one holds');
  assert.ok(r([ended({ created_by: 'worker' })]), 'a worker\'s line ends nothing');
  assert.ok(r([ended()], pick('Yes for 90 days')), 'a dated pick ends on its day, as today');
  assert.equal(r([], pick('Yes until it changes', { acks: { ...ACKS, kind: 'production-key-in-worktrees', detail: 'silent for 20 min (phase build)' } })), null, 'no end on a wait, though the question offered it');
});

// The tick's end of a no-end set-aside (observeFindings), with its readers stood in: each run is given the
// findings, what git can't read, and what the misses file held; the endings it writes are kept.
test('C10: a run that read only part ends nothing; a rise ends it at once; a bad misses file reads as none', () => {
  const D = '3 files are tracked';
  const it = (over = {}) => ({ kind: 'tracked-runtime-file', subject: 'a', detail: D, severity: 'medium', sev: 2, ...over });
  const world = () => {
    const w = { misses: {}, lines: [], bad: '', refuse: false };
    const o = { id: 'o-1', kind: 'finding-ack', source: 'question', subject: 'tracked-runtime-file a' };
    const ctx = vm.createContext({
      DAY: 864e5, SEV: { high: 3, medium: 2, low: 1 }, dieThrows: false, path, mainRoot: '/x', runPath: (p) => p, mainRef: () => 'origin/main', nowIso: () => now, warn: () => {},
      logObjects: () => [o], fitObservation: (x) => x, jsonOr: (_f, d) => w.misses ?? d, writeJsonAtomic: (_f, v) => { w.misses = JSON.parse(JSON.stringify(v)); },
      gitStatus: (args) => ({ status: args[0] === w.bad ? 128 : 0 }),
      appendLog: (l) => { if (l.kind !== 'set-aside-ended') return; if (w.refuse) throw new Error('refused'); w.lines.push(l); },
    });
    const observe = vm.runInContext(`${constText('MEASURED_DURATION', ';\n')}${constText('COUNTDOWN', ';\n')}${constText('ackFacts', ';\n')}${constText('SEV_RANK', ';\n')}${constText('rulingHolds', '\n};\n')}${fnText('observeFindings')}\n;globalThis.ackFacts = ackFacts;({ observeFindings })`, ctx).observeFindings;
    const r = { facts: ctx.ackFacts(D, 'tracked-runtime-file', 'medium'), severity: 'medium', sev: 2, question: 'q-1', until: null };
    ctx.ownerRuling = () => (w.lines.length ? null : r);
    w.run = (findings = [], acknowledged = []) => { observe({ findings, acknowledged }); return w.lines.length; };
    return w;
  };
  let w = world();
  assert.deepEqual([w.run(), w.run(), w.run()], [0, 1, 1], 'positive control: the second miss ends it, once');
  for (const [why, set, extra] of [
    ['the checkout', (x) => { x.bad = 'ls-files'; }, []],
    ['main', (x) => { x.bad = 'rev-parse'; }, []],
    ['a link', () => {}, [{ kind: 'link-unreachable', subject: 'l', detail: 'x', severity: 'high' }]],
    ['a repo', () => {}, [{ kind: 'repo-unreachable', subject: 'r', detail: 'x', severity: 'high' }]],
  ]) {
    w = world();
    w.run();
    set(w);
    assert.deepEqual([w.run(extra), w.run([], extra)], [0, 0], `${why} out of reach: no second miss`);
    w.bad = '';
    assert.equal(w.run(), 1, `${why} out of reach: the first miss is kept`);
  }
  w = world();
  assert.equal(w.run([it({ severity: 'high', sev: 3 })]), 1, 'more severe: ended at once');
  w = world();
  assert.equal(w.run([], [it({ ack: {} })]), 0, 'set aside, the same words: it holds');
  assert.deepEqual(w.misses, {}, 'and it is no miss');
  w.misses = null;
  assert.deepEqual([w.run(), w.run()], [0, 1], 'a misses file that reads as nothing: the next miss is a first one');
  w = world();
  w.run();
  w.refuse = true;
  w.run();
  w.refuse = false;
  assert.equal(w.run(), 1, 'an ending the log refused is written at the next run');
});

test('C6: the reply says a wait stays up, when an older question still offered it no end', () => {
  const wait = { kind: 'blocked-prompt', subject: 'kit-1', detail: 'a prompt is open in its pane', severity: 'medium', sev: 2, days: 30 };
  const reply = (a) => {
    const wrote = [];
    const ctx = vm.createContext({
      DAY: 864e5, isObj: (x) => !!x && typeof x === 'object' && !Array.isArray(x), dropLogCache: () => {}, logGet: () => ({}), questionView: () => pick('Yes until it changes', { acks: a }),
      collectMetrics: () => ({ findings: [a], acknowledged: [] }), appendLog: (l) => { wrote.push(l); return { id: 'o-1', at: now }; }, fitRefs: () => [], findingObsRefs: () => [], dropUnattended: () => {},
    });
    const said = vm.runInContext(`${constText('OWNER_ACK_DAYS', ';\n')}${constText('OWNER_ACK_DAYS_MAX', ';\n')}${constText('sameAnswer', '};\n')}${constText('MEASURED_DURATION', ';\n')}${constText('COUNTDOWN', ';\n')}${constText('ackFacts', ';\n')}${constText('SEV_RANK', ';\n')}${constText('rulingHolds', '\n};\n')}${constText('ACK_LENGTHS', '];\n')}${constText('ownerSaysYes', '\n};\n')}${constText('ownerAckDays', '\n};\n')}${constText('acksList', ';\n')}${constText('ackCanChange', ';\n')}${fnText('ackFromAnswer')}\n;ackFromAnswer('q-1', 'owner')`, ctx);
    return { said, wrote: wrote.length };
  };
  const no = reply(wait);
  assert.match(no.said, /^blocked-prompt kit-1 stays up: .*picks a length in days$/, 'the reply says it stays up');
  assert.equal(no.wrote, 0, 'and nothing is written');
  const yes = reply(ACKS);
  assert.match(yes.said, /set aside until what it says changes/);
  assert.equal(yes.wrote, 1, 'positive control: a kind that may have no end is set aside');
});

test('C2: a pick that names days ends then, as a plain Yes ends at the days asked', () => {
  for (const [choice, days] of [['Yes', 7], ['Yes for 2 weeks', 14], ['Yes for 30 days', 30], ['Yes for 90 days', 90]]) {
    const v = pick(choice);
    assert.ok(ruling(v, (days - 1) * DAY), `${choice}: holds on day ${days - 1}`);
    assert.equal(ruling(v, (days + 1) * DAY), null, `${choice}: over by day ${days + 1}`);
  }
});

test('C3: who may answer is unchanged, for every length, and ownerSaysYes means Yes alone', () => {
  for (const choice of ['Yes', 'Yes until it changes', 'Yes for 2 weeks']) {
    assert.equal(ruling(pick(choice, { channel: 'chat' }), H), null, `${choice} from chat`);
    assert.equal(ruling(pick(choice, { channel: 'thread' }), H), null, `${choice} from a thread`);
    assert.equal(ruling(pick(choice, { answered_by: 'supervisor' }), H), null, `${choice} by the supervisor`);
    assert.equal(ruling(pick(choice, { rewritten: true }), H), null, `${choice} on a rewritten question`);
    assert.equal(ruling(pick(null, { in_words: true, choice: null, answer: choice, words: choice }), H), null, `${choice} in words`);
  }
  // a reading of their words is the supervisor's, never the owner's pick
  assert.equal(ruling(pick(null, { in_words: true, choice: null, words: 'yes for two weeks', answer: 'yes for two weeks', reading: { choice: 'Yes for 2 weeks' }, label: 'Yes for 2 weeks', read_by: 'supervisor' }), H), null, 'a reading of yes for two weeks');
  // a length the question didn't offer (asked before lengths were) is no pick, even typed in the terminal
  assert.equal(ruling(pick(null, { in_words: null, choice: null, labels: ['Yes', 'No'], answer: 'Yes until it changes' }), H), null, 'a length not offered');
  const { ownerSaysYes } = load(pick('Yes'));
  assert.equal(ownerSaysYes(pick('Yes')), true, 'Yes is Yes');
  for (const c of ['Yes until it changes', 'Yes for 2 weeks', 'No']) assert.equal(ownerSaysYes(pick(c)), false, `ownerSaysYes(${c}) stays false for its other callers`);
});

// A finding as askAcks records it, asked for `days`
const asked = (kind, subject, detail, severity = 'medium', days = 30) => ({ kind, subject, detail, severity, days });
const prodKey = asked('production-key-in-worktrees', 'config/master.key', "settings.worktree_files copies config/master.key, which decrypts production's credentials, into every worker's worktree", 'high');
const runtime = asked('tracked-runtime-file', '.aider.a', '3 agent-harness runtime file(s) are tracked in git (.aider.a, .aider.b, .aider.c): they change as the harness runs');
const cert = asked('cert-expiring', 'example.test', 'expires in 2 days', 'high');
const staleWorker = asked('stale-worker', 'kit-1', 'silent for 20 min (phase build)');
const recurringStale = asked('recurring-stale', 'nightly', 'no run in 2 day(s) of grace');
// waits worded as the date they began: the same words however long they last (each as its template writes it)
const SINCE = '2026-12-01T10:00:00.000Z';
const sinceDate = [
  asked('sensor-down', 'sensor:site', `https://a.example down since ${SINCE}: 503`),
  asked('sensor-stale', 'sensor:errors', `not polled since ${SINCE}, while the supervisor runs`),
  asked('incident-unowned', 'p-1', `severity 3, open since ${SINCE}, no incident-fix decision`),
  asked('fix-unverified', 'p-1', `kit-1 merged ${SINCE}: no deploy observed since`),
  asked('artificial-wait', 'kit-1', `waits on kit-2 (touches, since ${SINCE})`, 'low'),
  asked('artificial-waits', 'graph', `2 artificial waits past the grace on 1 ticket; the oldest: kit-1 on kit-2 (touches) since ${SINCE}`),
  asked('sensor-discovery-due', 'sensors', 'production was last looked over on 2026-12-01', 'low'),
];
// waits worded with neither a clock nor a date: a session, question, goal, account, repo, document or free slot left waiting, or a kind ackCanChange doesn't name
const standingWaits = [
  asked('account-needs-login', 'a-1', 'cswap can no longer refresh this account'),
  asked('accounts-exhausted', 'cswap', 'every cswap account is at a usage limit', 'high'),
  asked('agent-exited', 'kit-1', 'no agent is running in devteam:kit-1 (it is at a bash prompt)', 'high'),
  asked('blocked-by-goal-hold', 'kit-1', 'waits on kit-2 (its goal is parked)'),
  asked('blocked-prompt', 'kit-1', 'waiting on a prompt in its pane: "Do you want to proceed?"', 'high'),
  asked('blocked-without-question', 'kit-1', 'blocked with no open owner question naming it', 'high'),
  asked('detail-follow-up', 'q-1', 'detail question q-1: blue stands; the owner\'s answer now is "green"; no work that carries it has merged'),
  asked('goal-drained', 'g-1', '"Faster ticks" has finished its in-flight work'),
  asked('goal-unjudged', 'g-1', '"Faster ticks" has no impact, so its questions are ordered as if it were worth having (2)', 'low'),
  asked('idle-capacity', 'workers', '1/4 workers active'),
  asked('idle-planning', 'planners', '0/2 planners active; nobody is planning "Faster ticks"'),
  asked('question-unrated', 'q-1', 'May I publish the release?', 'low'),
  asked('records-without-code', 'kit-1', 'kit-1: its records are on main and its code is not', 'high'),
  asked('strategy-unwritten', 'strategy', '2 goals running and no strategy on main'),
  asked('self-missing', 'self.md', 'the strategy is written and main has no self.md', 'high'),
  asked('exterior-missing', 'exterior.md', 'main has self.md and a strategy linking it, and no exterior.md', 'high'),
  asked('untracked-work', 'question:q-1', 'question q-1 is open, and every name it waits on has ended'),
  asked('a-kind-added-later', 'x', 'the reviewer has not looked at it yet'),
  asked('held-done-elsewhere', 'kit-1', 'held as done elsewhere ("done in #12"), and 1 open ticket waits on it for good: kit-2'),
  asked('link-unreachable', 'docs', 'HTTP 503', 'high'),
  asked('other-account', 'kit-1', 'stopped at Claude Code\'s "This session belongs to another account" dialog: "Continue?"', 'high'),
  asked('owner-question-waiting', 'q-1', 'May I publish the release?'),
  asked('owner-setting-unlanded', 'tick_minutes', 'the owner asked for tick_minutes 10 (a-1); main has 15'),
  asked('park-unsent', 'kit-1', 'its goal is parked (it was told to park), and it hasn\'t been told', 'high'),
  asked('parked-under-run', 'kit-1', 'parked, and its goal is running again'),
  asked('planner-gone', 'plan-x', 'plan/x isn\'t on main and its window is gone (no window)'),
  asked('priority-inversion', 'g-1', 'p1 "Faster ticks": 1 ticket waits on lower-priority work nobody has started: kit-2'),
  asked('repo-unreachable', 'kit', 'could not read from remote repository', 'high'),
  asked('responder-down', 'responder', 'the responder isn\'t running: no window; the owner\'s turns go to the supervisor meanwhile'),
  asked('responder-stuck', 'responder', 'the responder\'s pane is waiting on a prompt: "Continue?"; the owner\'s turns go to the supervisor meanwhile', 'high'),
  asked('sensor-credential-ready', 'sensor:errors', 'the errors token was posted (q-1)'),
  asked('settled-not-withdrawn', 'q-1', 'the owner answered "Yes", which settles q-2; it is still in the Inbox'),
  asked('supervisor-at-limit', 'supervisor', 'the supervisor stopped at a usage limit: "limit reached"', 'high'),
];

test('C9: Yes until it changes is offered only where what the reminder says can change', () => {
  const { ackChoices: inVm } = load(pick('Yes'));
  // the vm's arrays, as this realm's (deepEqual compares prototypes)
  const ackChoices = (acks) => Array.from(inVm(acks), (c) => ({ ...c }));
  const labels = (acks) => ackChoices(acks).map((c) => c.label);
  assert.deepEqual(labels([prodKey]), ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes', 'No'], 'the production key, asked for 30 days');
  assert.ok(labels([runtime]).includes('Yes until it changes'), 'tracked-runtime-file: offered');
  assert.ok(labels([cert]).includes('Yes until it changes'), 'cert-expiring asked high: its clock is a fact, offered');
  assert.ok(!labels([staleWorker]).includes('Yes until it changes'), 'stale-worker: no Yes until it changes');
  assert.ok(!labels([recurringStale]).includes('Yes until it changes'), 'recurring-stale: no Yes until it changes');
  for (const a of sinceDate) assert.deepEqual(labels([a]), ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'No'], `${a.kind}, a wait worded as its start date: the dated lengths, no Yes until it changes`);
  // a kind that may offer it, worded as a wait: its words decide
  assert.ok(!labels([{ ...prodKey, detail: `copied since ${SINCE}` }]).includes('Yes until it changes'), 'a named kind whose words give a start date: no Yes until it changes');
  assert.ok(!labels([{ ...prodKey, detail: 'copied 20 min ago' }]).includes('Yes until it changes'), 'a named kind whose words give a clock: no Yes until it changes');
  for (const a of standingWaits) assert.deepEqual(labels([a]), ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'No'], `${a.kind}, a wait with no clock or date in its words: the dated lengths, no Yes until it changes`);
  assert.ok(!labels([prodKey, sinceDate[0]]).includes('Yes until it changes'), 'one finding with a start date: none for the question');
  assert.ok(!labels([prodKey, staleWorker]).includes('Yes until it changes'), 'one finding with a clock: none for the question');
  assert.deepEqual(labels([{ ...prodKey, days: 14 }]), ['Yes', 'Yes for 30 days', 'Yes for 90 days', 'Yes until it changes', 'No'], 'asked for 14 days: Yes is the 2 weeks, offered once');
  const one = ackChoices([prodKey]);
  assert.deepEqual(one.map((c) => c.detail), [
    'Set the reminder aside for 30 days, or until what it says changes.',
    'Set it aside for 2 weeks, or until what it says changes.',
    'Set it aside for 90 days, or until what it says changes.',
    'Set it aside with no end date: it comes back only when what it says changes or it grows more severe. If it goes away and returns later, you hear of it again, unless it is back within two checks (usually about half an hour).',
    'Keep it up: the fleet acts on it.',
  ]);
  const both = ackChoices([prodKey, runtime]);
  assert.deepEqual(both.map((c) => c.label), ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes', 'No']);
  assert.deepEqual(both.slice(1).map((c) => c.detail), [
    'Set them all aside for 2 weeks, each until what it says changes.',
    'Set them all aside for 90 days, each until what it says changes.',
    'Set them all aside with no end date, each until what it says changes or grows more severe. If one goes away and returns later, you hear of it again, unless it is back within two checks (usually about half an hour).',
    'Keep them all up: the fleet acts on each.',
  ]);
  for (const c of both.slice(1, -1)) for (const a of [prodKey, runtime]) assert.ok(!c.detail.includes(a.subject), `${c.label}: the list stays on Yes alone`);
  assert.ok(both[0].detail.includes(`${prodKey.kind}: ${prodKey.subject}`) && both[0].detail.includes(`${runtime.kind}: ${runtime.subject}`), 'Yes names both, as today');
});

test('C4, C6: the question offers the lengths, and words name the lengths', async (t) => {
  const F = fleetFixture('owner-ack-until-changed');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"worktree_files": ["config/dev.key"]', '"worktree_files": ["config/dev.key", "config/master.key"]'));
  fs.writeFileSync(path.join(old, 'config/credentials.yml.enc'), 'not real\n');
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const K = 'production-key-in-worktrees';
  const S = 'config/master.key';
  const sup = (args) => ok(old, args, SUP);
  const metrics = () => json(ok(old, ['metrics', '--json']));
  const acked = (k = K, s = S) => metrics().acknowledged.find((x) => x.kind === k && x.subject === s);
  const open = (k = K, s = S) => metrics().findings.find((x) => x.kind === k && x.subject === s);
  let n = 0;
  const ask = (k = K, s = S, ...extra) => sup(['ask', '--acks', `${k} ${s}`, '--question', `Set the reminder aside, round ${++n}?`, '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', `round ${n}`, ...extra]).split('\n').pop().trim();
  const view = (q) => json(ok(old, ['questions', '--id', q, '--json']))[0];

  await t.test('C4: the question offers Yes for the days asked, the other lengths, and No', () => {
    const q = ask(K, S, '--for-days', '7');
    const v = view(q);
    ok(old, ['answer', q, '--choice', 'No']);
    assert.ok(open() && !acked(), 'No keeps it up');
    const q30 = ask();
    const v30 = view(q30);
    ok(old, ['answer', q30, '--choice', 'No']);
    assert.deepEqual(v.labels, LABELS);
    assert.match(v.context, / Or pick how long: Yes for 2 weeks, Yes for 30 days, Yes for 90 days, or Yes until it changes \(no end date\)\. No, or no answer, keeps it up\.$/);
    assert.match(v30.context, / Or pick how long: Yes for 2 weeks, Yes for 90 days, or Yes until it changes \(no end date\)\. No, or no answer, keeps it up\.$/);
    assert.deepEqual(v30.labels, ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes', 'No'], 'asked for 30 days: Yes is the 30, offered once');
  });

  await t.test('C6: words set nothing aside, and the reply names the lengths on offer; chat still refused', () => {
    const q = ask();
    const said = ok(old, ['answer', q, 'check back again in 2 weeks instead of 30 days', '--in-words']);
    assert.match(said, /stays up: only a Yes sets it aside/);
    assert.match(said, /ask again/);
    for (const l of ['Yes (30 days)', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes']) assert.ok(said.includes(l), `the reply names ${l}: ${said}`);
    assert.ok(!acked(), 'words alone');
    // asked again for the words, the owner's next answer is one pick
    const q2 = sup(['ask', '--acks', `${K} ${S}`, '--question', 'Leave the production key reminder for two weeks?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'the owner said: check back again in 2 weeks instead of 30 days']).split('\n').pop().trim();
    assert.deepEqual(view(q2).labels, ['Yes', 'Yes for 2 weeks', 'Yes for 90 days', 'Yes until it changes', 'No']);
    assert.equal(view(q2).new_because, 'the owner said: check back again in 2 weeks instead of 30 days', 'the owner reads why they are asked again');
    // a pick from chat is refused and leaves the question open
    const r = run(old, ['answer', q2, 'Yes until it changes', '--from-chat', '--said', 'yes, forever'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(`${r.err}\n${r.out}`, /never one recorded from chat/);
    assert.ok(!acked(), 'nothing set aside from chat');
    assert.match(ok(old, ['answer', q2, '--choice', 'Yes for 2 weeks']), /set aside for 14 day\(s\)/);
    assert.ok(acked() && !open(), 'the owner\'s pick sets it aside');
    // a reason to ask again is kept only for a finding the owner answered about
    fs.writeFileSync(path.join(old, '.aider.a'), 'x\n');
    g(['add', '-f', '.aider.a'], old);
    const q3 = sup(['ask', '--acks', 'tracked-runtime-file .aider.a', '--question', 'Leave that harness file tracked in git?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'no one asked before']).split('\n').pop().trim();
    assert.equal(view(q3).new_because ?? null, null, 'never answered about: nothing to ask again');
    assert.doesNotMatch(view(q3).context, /earlier answer/, 'nothing was set aside, so the card says nothing of it');
    // set aside when it was worse (the question's own line, edited by hand before the answer): the card shows both severities
    const dir = path.join(old, 'docs/devteam/run/log');
    let edited = 0;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
      const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').map((l) => (l.includes(`"id":"${q3}"`) && l.includes('"acks":') ? (edited++, l.replace('"severity":"medium"', '"severity":  "high"')) : l));
      fs.writeFileSync(path.join(dir, f), lines.join('\n'));
    }
    assert.equal(edited, 1);
    ok(old, ['answer', q3, '--choice', 'Yes until it changes']);
    const q4 = ask('tracked-runtime-file', '.aider.a');
    assert.match(view(q4).context, /"tracked-runtime-file: \.aider\.a" \(high when you set it aside, medium now\)/);
    assert.match(view(q4).context, /Your earlier answer set this aside; this question ends that/);
    sup(['withdraw', q4, '--reason', 'asked about both instead']);
    const q5 = sup(['ask', '--acks', `${K} ${S}`, '--acks', 'tracked-runtime-file .aider.a', '--question', 'Leave both reminders set aside?', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--new-because', 'both at once']).split('\n').pop().trim();
    assert.match(view(q5).context, /Your earlier answers set 2 of these aside; this question ends that, and no answer leaves it ended\./);
  });
});
