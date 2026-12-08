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
  return (ms, args, role = {}) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 10: --no-change reads words as --agrees does, a change of mind is a fresh answer, parked and superseded close honestly', () => {
  const F = multiFixture('detail-round10', { home: true });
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
    // a carry-answer act written by hand (or by an older kit), dated d
    const forge = (d, q, ticket, detail) => {
      const id = `a-${stamp(d)}-supervisor`;
      fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: 'by hand', refs: [q, ticket], reversible: true, detail: { q, answered_at: view(q).answered_at, ...detail }, id, at: d.toISOString(), by: 'supervisor' }));
      return id;
    };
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

    // M4 and Mut-3: asked and answered half an hour back, so an act can be dated between the answer and
    // the merge, more than the minute's margin before it
    const qEarly = saveStore(T4, -40 * MIN);
    okAt(-30 * MIN, ['answer', qEarly, '--in-words', '--', 'Fine as is'], {});
    const qMargin = saveStore(T3, -40 * MIN);
    okAt(-30 * MIN, ['answer', qMargin, '--in-words', '--', 'Fine as is'], {});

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
    refused(dq(qA, ['--agrees', '--read', 'fine']), /--read must say why they still agree with "Save", naming "Store"/, 'A: --agrees');
    refused(dq(qA, ['--no-change', 'what shipped is fine']), /--no-change: the owner's words "Make it Store please" name "Store", another option: --no-change must say why what shipped \("Save"\) is still their choice, naming "Store"/, 'A: --no-change');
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
      refused(dq(q, ['--no-change', 'fine']), /picks "Store", another option than "Save", which is what ships: a pick of another option is never closed with no change/, `C ${q}: --no-change`);
      refused(dq(q, ['--agrees', '--read', 'Store was dropped, fine']), /a pick of another option is never agreement/, `C ${q}: --agrees`);
      assert.doesNotMatch(fu(q).suggestion, /--no-change|--agrees/, `C ${q}: never offered`);
    }

    // probe D: a pick of Save with words naming Store beside it: the why must name Store
    owner(['answer', qD, 'but Store reads better', '--choice', 'Save']);
    refused(dq(qD, ['--no-change', 'fine']), /naming "Store"/, 'D: --no-change');
    // a hand no-change that doesn't name it: validate fails it, and the reader takes nothing from it
    const handD = forge(new Date(), qD, TM, { reading: 'no-change', why: 'fine' });
    const vD = runIn(old, ['validate'], SUP);
    assert.match(`${vD.out}\n${vD.err}`, new RegExp(`${handD}: closes ${qD}'s answer with no change \\(detail.reading no-change\\), which detail --no-change refuses: the owner's words "Save — but Store reads better" name "Store"`), 'validate');
    assert.equal(outcome(qD).state, 'follow-up', 'the reader takes nothing from it');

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
    const f2 = fu(qT2);
    assert.match(f2.detail, /the owner answered again \("Save — keep it as it shipped"\): that is their answer now/, f2.detail);
    // Store is no longer demanded: their pick of it is dropped
    assert.doesNotMatch(f2.suggestion, /picks "Store"/, 'Store is no longer demanded');
    // round 11 (V1, probe A): FU2 merged Store, so Store is live; round 12 (W1): no reading settles it
    // (round 10 took one naming the drop, round 11 one naming FU2 too, each closing with Store on main):
    // only a follow-up made for their answer now puts Save back
    assert.match(f2.suggestion, new RegExp(`it can't be agreement \\(${FU2} merged their earlier "Store", which the owner has since dropped, so it is live now`), f2.suggestion);
    assert.doesNotMatch(f2.suggestion, /--no-change|--agrees/, 'no reading is offered');
    refused(dq(qT2, ['--agrees', '--read', 'they keep Save']), new RegExp(`--agrees: ${FU2} merged their earlier "Store", which the owner has since dropped, so it is live now: no reading settles their answer while it is`), 'T1: no reading');
    refused(dq(qT2, ['--agrees', '--read', `they dropped Store and keep Save; ${FU2} shipped Store and they accept it as it is`]), /so it is live now: no reading settles/, 'V1 A: naming the merged work too');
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
    // round 11 (V3): the replacement was added before the answer, so the offer tells its worker first
    assert.match(fu(qR).suggestion, new RegExp(`or in ${TR2}, which replaced ${TR}, before it merges: tell its worker \\(send ${TR2} "…"\\), then detail ${qR} --follow-up ${TR2}`));
    sup(['detail', qR, '--follow-up', TR2]);
    assert.equal(outcome(qR).state, 'pending', 'the replacement applies it');
    assert.equal(outcome(qR).target, TR2);

    // ---- Minor: metrics' open count is what the Inbox lists; qStale is in both now
    const openNow = (ms) => { const d = dataAt(ms); const m = json(okAt(ms, ['metrics', '--json'])); return { open: m.owner_questions.open, inbox: d.questions.filter((x) => x.status === 'open' && !x.goal_hold).length, listed: d.questions.some((x) => x.id === qStale), ids: d.questions.map((x) => [x.id, x.status, x.kind, x.goal_hold ?? null, x.detail ?? null, x.goal ?? null]) }; };
    const o0 = openNow(0);
    assert.equal(o0.listed, true);
    assert.equal(o0.open, o0.inbox, 'counted as listed');

    // M4: a no-change written by hand before its ticket merged reads nothing once it merges
    const handEarly = forge(new Date(Date.now() - 20 * MIN), qEarly, T4, { reading: 'no-change', why: 'Save stays' });
    sup(['merge', T4]);
    const oe = outcome(qEarly);
    assert.equal(oe.state, 'follow-up', 'a no-change before the merge settles nothing');
    assert.equal(oe.act ?? null, null);
    assert.ok(handEarly);
    // Mut-3: one written within the minute's margin before the merge is taken (the clocks can't tell)
    const handMargin = forge(new Date(Date.now() - 5000), qMargin, T3, { reading: 'no-change', why: 'Save stays' });
    sup(['merge', T3]);
    const om = outcome(qMargin);
    assert.equal(om.state, 'logged', 'within the margin: taken');
    assert.equal(om.act, handMargin);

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
    assert.equal(f1?.severity, 'medium', 'aged from the fresh answer, not the first one four days back');
    assert.match(f1.detail, /that is their answer now/);
    const o1 = outcomeIn(dataAt(4 * DAY + MIN), qT1);
    assert.equal(o1.fresh, 'Save — Never mind, keep it as it shipped');
    // round 11 (V1, probe B): FU1 still carries Store and can merge, so the answer is stale until FU1
    // is stopped or re-scoped (round 10 read it as plain follow-up and let --no-change close it)
    assert.equal(o1.state, 'stale', 'Store is no longer demanded, and FU1 still carries it');
    refused(dqAt(4 * DAY + 2 * MIN, qT1, ['--no-change', 'the owner dropped Store: Save as shipped']), new RegExp(`--no-change: ${FU1} still carries their earlier "Store", which they dropped since, and can still merge: stop ${FU1}`), 'V1 B: not while FU1 can merge Store');
    const until = new Date(Date.now() + 4 * DAY + 7 * DAY).toISOString().slice(0, 10);
    okAt(4 * DAY + 2 * MIN, ['ticket', 'hold', FU1, '--reason', 'the owner dropped Store', '--for', 'external:the owner dropped Store', '--until', until]);
    refused(dqAt(4 * DAY + 2 * MIN, qT1, ['--no-change', 'the owner keeps Save']), /--no-change must say why "Store" no longer stands, naming it/, 'T1: --no-change names what was dropped');
    const nc1 = okAt(4 * DAY + 3 * MIN, ['detail', qT1, '--no-change', 'the owner dropped Store: Save as shipped']).trim();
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
