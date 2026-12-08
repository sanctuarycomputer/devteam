// Detail questions (ask --detail), PR #961 round 10 (finals S and T). The design stays: the kit checks
// mechanical facts, the supervisor records its reading, the owner sees it and can correct it, and the
// owner's choice is never silently overridden nor asked for twice.
// - S1: --no-change is held to the same words check as --agrees: owner's words naming another option
//   need a why naming it (detailNoChangeRefused, so the CLI, validate and the reader follow). Words that
//   are exactly another option's label (case and spaces aside) are a pick of it. S's probes A-D.
// - T1: the owner's correction of any act the kit or detail wrote on their answer, one that named work
//   to apply a differing answer included (pending or merged), is a fresh answer: "never mind, keep
//   Save" is honoured, cleared by --no-change or --agrees naming the option dropped, aged from the
//   correction, and shown on the card; from the terminal or a thread turn recorded with --from-turn.
//   Round 14: their correction's words are read but pick nothing; Store is dropped by their own pick of
//   Save (on the card, after the supervisor proposes its reading of a thread turn, or from the terminal).
// - Minors: metrics' open count leaves out a closed-unanswered detail question; a ticket on a parked
//   goal closes its question as a superseded one does; the ticket that replaced a superseded one can
//   carry the answer.
// - Mutants that survived round 9: the superseded close counted from the ticket's creation (Mut-1/M5),
//   the 60 s margin on "has shipped" (Mut-3), and the reader taking a no-change written before the
//   merge (M4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { json, line as logLine, multiFixture, review, write } from './lib/kit.mjs';
import { seenIn } from './lib/detail-seen.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A console ticket ready to merge (detail-questions.round8.test.mjs).
function ready(F, id) {
  F.ticket(id);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, `src/${id}.js`), `${id}\n`);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n\n## Details\n\nA detail.\n`);
}

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (or behind, when negative).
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
  return (ms, args0, role = {}) => {
    const args = F.seen ? F.seen(F.old, args0, role) : args0;
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 10: --no-change reads words as --agrees does, a change of mind is a fresh answer, parked and superseded close honestly', () => {
  const F = seenIn(multiFixture('detail-round10', { home: true }));
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const dqAt = (ms, q, args = []) => at(ms, ['detail', q, ...args], SUP);
    const metrics = () => json(okIn(old, ['metrics', '--json'], SUP));
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fu = (q, fs2 = metrics().findings) => fs2.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const look = (q, fs2 = metrics().findings) => fs2.find((f) => f.kind === 'detail-reading-check' && f.subject === q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const data = () => json(okIn(old, ['dashboard-data']));
    const dataAt = (ms) => json(okAt(ms, ['dashboard-data'], {}));
    const outcomeIn = (d, q) => d.ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const outcome = (q) => outcomeIn(data(), q);
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const refused = (r, re, what) => { assert.notEqual(r.status, 0, `${what}: refused`); assert.match(r.err, re, `${what}: ${r.err}`); };
    let k = 0;
    const saveStore = (t, ms = null) => {
      const args = ['ask', ...RATE, '--detail', '--ticket', t, '--question', `Should save button ${k++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store'];
      return ms == null ? sup(args).trim() : okAt(ms, args).trim();
    };
    const saved = (t) => sup(['ask', ...RATE, '--detail', '--ticket', t, '--question', `Can toast ${k++} read "Saved"?`, '--recommendation', 'Saved']).trim();
    const thread = (q, title) => owner(['thread', 'new', title, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0];

    // Tickets: TM merges before the owners answer; T3 and T4 merge late (the mutants); TSUP is superseded
    // a day after it was added; TP's goal is parked; TR is superseded by TR2 before the answer
    const TM = 'console-02-merged';
    ready(F, TM);
    const T3 = 'console-03-margin';
    ready(F, T3);
    const T4 = 'console-04-early';
    ready(F, T4);
    const TSUP = 'console-05-old';
    F.ticket(TSUP);
    const TSUP2 = 'console-06-new';
    F.ticket(TSUP2);
    const TR = 'console-07-replaced';
    F.ticket(TR);
    const TR2 = 'console-08-replacement';
    F.ticket(TR2);
    const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the parked goal came from']).split('\n')[0].trim();
    const G = sup(['goal', 'add', '--title', 'Later', '--outcome', 'it works', '--priority', '1', '--from', O]).trim();
    sup(['feature', 'add', 'later', '--json', JSON.stringify({ title: 'later', goals: [G], stories: [{ id: 'LT-S1', text: 'x', release: 'v1.0.0' }] })]);
    const TP = 'console-09-parked';
    sup(['ticket', 'add', TP, '--json', JSON.stringify({ title: TP, feature: 'later', component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: ['LT-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);

    const qA = saveStore(TM);
    const qC = saveStore(TM);
    const qC2 = saveStore(TM);
    const qD = saveStore(TM);
    const qT1 = saveStore(TM);
    const qT2 = saveStore(TM);
    const qStale = saved(TM);
    const qSup = saved(TSUP);
    const qP = saved(TP);
    const qR = saveStore(TR);
    sup(['merge', TM]);

    // ---- S1, probe A: words that name another option. --agrees and --no-change alike need it named
    owner(['answer', qA, 'Make it Store please']);
    refused(dq(qA, ['--agrees', '--read', 'fine']), /--read: the owner's words name "Store", another option: say why .*naming "Store"/, 'A: --agrees');
    refused(dq(qA, ['--no-change', 'what shipped is fine']), /--no-change: the owner's words name "Store", another option: say why what ships \("Save"\) is still their choice, naming "Store"/, 'A: --no-change');
    assert.equal(outcome(qA).state, 'follow-up', 'A: still owed');
    const ncA = sup(['detail', qA, '--no-change', 'Store was a passing thought: they keep the Save that shipped']).trim();
    assert.equal(outcome(qA).no_change, 'Store was a passing thought: they keep the Save that shipped', 'A: a why naming Store is taken');
    assert.ok(look(qA), 'A: and given the second look');

    // probe B: the owner corrects that no-change, "No, I want Store": a fresh answer, held the same way
    owner(['correct', ncA, '--reason', 'No, I want Store']);
    assert.equal(outcome(qA).fresh, 'No, I want Store');
    assert.equal(outcome(qA).state, 'follow-up');
    refused(dq(qA, ['--no-change', 'still fine']), /naming "Store"/, 'B: --no-change');
    refused(dq(qA, ['--agrees', '--read', 'fine']), /naming "Store"/, 'B: --agrees');

    // probe C: words that are exactly another option's label (the closed card's box sends --in-words):
    // a pick of it, never agreement or no change, whatever the case and spaces
    owner(['answer', qC, '--in-words', '--', 'Store']);
    owner(['answer', qC2, '--in-words', '--', '  store ']);
    for (const q of [qC, qC2]) {
      refused(dq(q, ['--no-change', 'fine']), /they picked "Store", not the recommendation/, `C ${q}: --no-change`);
      refused(dq(q, ['--agrees', '--read', 'Store was dropped, fine']), /they picked "Store"/, `C ${q}: --agrees`);
    }

    // probe D: a pick of Save with words naming Store beside it: the why must name Store
    owner(['answer', qD, 'but Store reads better', '--choice', 'Save']);
    refused(dq(qD, ['--no-change', 'fine']), /naming "Store"/, 'D: --no-change');
    // ---- T1 (landed, from a thread): the owner picks Store, its follow-up merges, then they change
    // their mind in a thread on the question; the supervisor records it with correct --from-turn
    owner(['answer', qT2, '--choice', 'Store']);
    const FU2 = 'console-10-store-fu';
    ready(F, FU2);
    const aT2 = sup(['detail', qT2, '--follow-up', FU2]).trim();
    sup(['merge', FU2]);
    assert.equal(outcome(qT2).state, 'logged', 'applied in the follow-up');
    const TT = thread(qT2, 'The save button');
    const uMind = owner(['thread', 'say', TT, 'Never mind, keep Save as it shipped']).split('\n')[0];
    sup(['correct', aT2, '--from-turn', uMind, '--said', 'Never mind, keep Save as it shipped']);
    const o2w = outcome(qT2);
    assert.equal(o2w.fresh, 'Never mind, keep Save as it shipped', 'their words are the answer now');
    assert.equal(o2w.pick, 'Store', 'round 14: their words pick nothing');
    // round 14: the supervisor reads them as Save and proposes it; the owner picks Save on the card
    sup(['detail', qT2, '--proposes', 'Save']);
    owner(['answer', qT2, 'keep it as it shipped', '--choice', 'Save']);
    const o2 = outcome(qT2);
    assert.equal(o2.fresh, 'Save — keep it as it shipped', 'their change of mind is the answer now');
    assert.equal(o2.state, 'follow-up', 'read again');
    // round 11 (V1, probe A): FU2 merged Store, so Store is live: nothing merged does what they ask now, so
    // only a follow-up made for their answer now puts Save back
    assert.doesNotMatch(dq(qT2).out, /^ {2}detail \S+ --(no-change|agrees)/m, 'no reading is offered');
    refused(dq(qT2, ['--agrees', '--read', 'they keep Save']), new RegExp(`--agrees: ${FU2} was named for an earlier answer`), 'T1: no reading');
    refused(dq(qT2, ['--no-change', 'Save is fine; Store dropped', '--evidence', TM]), new RegExp(`${FU2} merged after ${TM}`), 'what FU2 replaced');
    refused(dq(qT2, ['--no-change', 'Save is fine; Store dropped', '--evidence', FU2]), new RegExp(`${FU2} carries "Store", and their pick is "Save"`), 'V1 A: the merged work itself');
    const FUR = 'console-12-restore';
    ready(F, FUR);
    sup(['detail', qT2, '--follow-up', FUR]);
    assert.equal(outcome(qT2).state, 'pending', 'a follow-up made for their answer now');
    assert.equal(fu(qT2)?.severity, 'low', 'on its way');
    assert.equal(outcome(qT2).fresh, 'Save — keep it as it shipped', 'the card shows the fresh answer');

    // T1 (pending, from the terminal) setup: Store picked, its follow-up named and not merged
    owner(['answer', qT1, '--choice', 'Store']);
    const FU1 = 'console-11-store-fu';
    F.ticket(FU1);
    const aT1 = sup(['detail', qT1, '--follow-up', FU1]).trim();
    assert.equal(outcome(qT1).state, 'pending');

    // ---- N4: the ticket that replaced a superseded one can carry the answer, named before it merges
    sup(['ticket', 'set', TR, '--json', JSON.stringify({ superseded_by: TR2 })]);
    owner(['answer', qR, '--choice', 'Store']);
    // round 11 (V3): the replacement was added before the answer, so its worker is told first
    refused(dq(qR, ['--follow-up', TR2]), new RegExp(`tell its worker the owner's answer first \\(send ${TR2} `), 'N4');
    sup(['send', TR2, 'the owner picked Store']);
    sup(['detail', qR, '--follow-up', TR2]);
    assert.equal(outcome(qR).state, 'pending', 'the replacement applies it');
    assert.equal(outcome(qR).target, TR2);

    // ---- Minor: metrics' open count is what the Inbox lists; qStale is in both now
    const openNow = (ms) => { const d = dataAt(ms); const m = json(okAt(ms, ['metrics', '--json'])); return { open: m.owner_questions.open, inbox: d.questions.filter((x) => x.status === 'open' && !x.goal_hold).length, listed: d.questions.some((x) => x.id === qStale), ids: d.questions.map((x) => [x.id, x.status, x.kind, x.goal_hold ?? null, x.detail ?? null, x.goal ?? null]) }; };
    const o0 = openNow(0);
    assert.equal(o0.listed, true);
    assert.equal(o0.open, o0.inbox, 'counted as listed');

    // ---- fake-clock cases, further ahead than every line above
    // Mut-1/M5: TSUP was added a day before it was superseded: its question closes 24 h after the supersede
    okAt(DAY, ['ticket', 'set', TSUP, '--json', JSON.stringify({ superseded_by: TSUP2 })]);
    const supAt = (line(TSUP)?.updates ?? []).find((u) => u.superseded_by)?.at
      ?? json(okIn(old, ['ticket', 'show', TSUP, '--json'], SUP)).updates?.find((u) => u.superseded_by)?.at;
    const closesSup = dataAt(DAY + MIN).questions.find((x) => x.id === qSup)?.detail_closes;
    assert.equal(closesSup?.from, 'superseded');
    assert.ok(supAt, 'the supersede is in the log');
    assert.equal(closesSup.at, new Date(Date.parse(supAt) + DAY).toISOString(), 'counted from the supersede, not from when the ticket was added');

    // parked: TP's goal parked by the owner; its question closes 24 h after the park, as a superseded
    // one's does, and leaves the Inbox
    okAt(2 * DAY, ['goal', 'hold', G, 'park', '--owner'], {});
    const closesP = dataAt(2 * DAY + MIN).questions.find((x) => x.id === qP)?.detail_closes;
    assert.equal(closesP?.from, 'parked', JSON.stringify(closesP));
    assert.ok(Date.parse(closesP.at) >= Date.now() + 2 * DAY + 23 * HOUR, 'a day after the park');
    const dP = dataAt(3 * DAY + 5 * MIN);
    assert.ok(!dP.questions.some((x) => x.id === qP), 'left the Inbox');
    assert.equal(dP.ooda.answered.find((x) => x.id === qP)?.detail_closed?.from, 'parked');

    // Minor: a closed-unanswered detail question isn't counted open, nor in the oldest open's age
    const o3 = openNow(3 * DAY + 6 * MIN);
    assert.equal(o3.listed, false, 'qStale closed unanswered');
    assert.equal(o3.open, o3.inbox, `the open count is what the Inbox lists (its goals running): ${JSON.stringify(o3.ids)}`);
    assert.ok(o3.open < o0.open, 'fewer open than before');

    // T1 (pending): days after the answer, the owner changes their mind from the terminal
    okAt(4 * DAY, ['correct', aT1, '--reason', 'Never mind, keep Save as it shipped'], {});
    // round 14: and picks Save (their words alone pick nothing)
    okAt(4 * DAY, ['answer', qT1, 'Never mind, keep it as it shipped', '--choice', 'Save'], {});
    const f1 = findingsAt(4 * DAY + MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qT1);
    assert.equal(f1?.severity, 'high', 'aged from the oldest answer still owed, four days back');
    assert.match(f1.detail, /owed: .*Never mind, keep it as it shipped/);
    const o1 = outcomeIn(dataAt(4 * DAY + MIN), qT1);
    assert.equal(o1.fresh, 'Save — Never mind, keep it as it shipped');
    // round 11 (V1, probe B): FU1 still carries Store and can merge, so the answer is stale until FU1
    // is stopped or re-scoped (round 10 read it as plain follow-up and let --no-change close it)
    assert.equal(o1.state, 'follow-up');
    assert.deepEqual(o1.stale, [{ name: FU1, pick: 'Store' }], 'FU1 still carries Store');
    const close = ['--no-change', 'the owner dropped Store: Save as shipped', '--evidence', TM];
    refused(dqAt(4 * DAY + 2 * MIN, qT1, close), new RegExp(`--no-change: ${FU1} can still merge and change it`), 'V1 B: not while FU1 can merge Store');
    const until = new Date(Date.now() + 4 * DAY + 7 * DAY).toISOString().slice(0, 10);
    okAt(4 * DAY + 2 * MIN, ['ticket', 'hold', FU1, '--reason', 'the owner dropped Store', '--for', 'external:the owner dropped Store', '--until', until]);
    const nc1 = okAt(4 * DAY + 3 * MIN, ['detail', qT1, ...close]).trim();
    assert.equal(findingsAt(4 * DAY + 4 * MIN).find((f) => f.kind === 'detail-follow-up' && f.subject === qT1), undefined, 'cleared');
    const c1 = outcomeIn(dataAt(4 * DAY + 4 * MIN), qT1);
    assert.equal(c1.state, 'logged');
    assert.equal(c1.act, nc1);
    assert.equal(c1.no_change, 'the owner dropped Store: Save as shipped');
    assert.equal(c1.fresh, 'Save — Never mind, keep it as it shipped', 'the card shows the fresh answer');
    // validate takes the act: it names Store
    const v1 = at(4 * DAY + 5 * MIN, ['validate'], SUP);
    assert.doesNotMatch(`${v1.out}\n${v1.err}`, new RegExp(nc1), 'validate takes it');
  } finally { F.done(); }
});
