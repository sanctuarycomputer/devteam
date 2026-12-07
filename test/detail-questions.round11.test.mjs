// Detail questions (ask --detail), PR #961 round 11 (finals U and V). Rounds 9 to 11 kept finding
// change-of-mind paths the patched rules missed, so round 11 reads the answer through one model:
// - The owner's latest word on the question is the current answer, whichever path it came by: their
//   answer, a correction of an act on it, or a re-answer of the question itself (answer on an answered
//   detail question: the card's box, their terminal, or answer --from-turn|--from-chat), with or
//   without an act in between (U1).
// - The current answer has an origin and the options the owner dropped along the way, kept through
//   any later word that doesn't take them up again (U2), free words read as differing included (V4).
//   Every settling reading (--agrees, --no-change) names each, and gets the second look.
// - Work named to carry an option the owner since dropped is stale: still on its way, nothing settles
//   the answer until it is stopped (held, superseded) or re-scoped (send, then named again); merged,
//   a reading names it and why it is acceptable, or a follow-up puts the answer now back (V1, V3).
// - Nothing ages while the question's goal is parked or let go; its clock starts again when the goal
//   runs (V2). The parked close says it is set aside, not gone ahead (N2), counted from the newest hold
//   (U's minor).
// The second test is the property the design rests on: every finding state these rounds reach has an
// accepted, honest command that clears it (no detail finding above low is left on the question).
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

// What every scenario here uses: the fixture's commands, findings and outcomes, and a few questions.
function kit(F) {
  const { old, okIn, runIn } = F;
  const at = clocked(F);
  const okAt = (ms, args, role = SUP) => { const r = at(ms, args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const k = {
    at, okAt,
    owner: (args) => okIn(old, args),
    sup: (args) => okIn(old, args, SUP),
    dq: (q, args = []) => runIn(old, ['detail', q, ...args], SUP),
    dqAt: (ms, q, args = []) => at(ms, ['detail', q, ...args], SUP),
    findingsAt: (ms = 0) => json(okAt(ms, ['metrics', '--json'])).findings,
    dataAt: (ms = 0) => json(okAt(ms, ['dashboard-data'], {})),
    view: (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q),
    refused: (r, re, what) => { assert.notEqual(r.status, 0, `${what}: refused`); assert.match(r.err, re, `${what}: ${r.err}`); },
    thread: (q, title) => okIn(old, ['thread', 'new', title, '--subject', JSON.stringify({ kind: 'item', ref: `question:${q}` })]).split('\n')[0],
    say: (t, words) => okIn(old, ['thread', 'say', t, words]).split('\n')[0],
  };
  k.findings = () => k.findingsAt(0);
  k.fu = (q, fs2 = k.findings()) => fs2.find((f) => f.kind === 'detail-follow-up' && f.subject === q);
  k.look = (q, fs2 = k.findings()) => fs2.find((f) => f.kind === 'detail-reading-check' && f.subject === q);
  // every detail finding on q above low: what "cleared" means here (a low one is observed once, or
  // clears itself: the second look, and work on its way)
  k.above = (q, fs2 = k.findings()) => fs2.filter((f) => ['detail-follow-up', 'detail-reading-check', 'owner-question-waiting'].includes(f.kind) && f.subject === q && f.severity !== 'low');
  k.outcomeIn = (d, q) => d.ooda.answered.find((x) => x.id === q)?.detail_outcome;
  k.outcome = (q) => k.outcomeIn(k.dataAt(0), q);
  let n = 0;
  k.saveStore = (t, ms = null) => {
    const args = ['ask', ...RATE, '--detail', '--ticket', t, '--question', `Should save button ${n++} read "Save" or "Store"?`, '--recommendation', 'Save', '--options', 'Save', 'Store'];
    return ms == null ? k.sup(args).trim() : okAt(ms, args).trim();
  };
  k.saved = (t) => k.sup(['ask', ...RATE, '--detail', '--ticket', t, '--question', `Can toast ${n++} read "Saved"?`, '--recommendation', 'Saved']).trim();
  // a goal the owner can park, with a feature and a ticket on it
  k.parkable = (title, feature, ticket) => {
    const O = k.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', `where ${title} came from`]).split('\n')[0].trim();
    const G = k.sup(['goal', 'add', '--title', title, '--outcome', 'it works', '--priority', '1', '--from', O]).trim();
    k.sup(['feature', 'add', feature, '--json', JSON.stringify({ title: feature, goals: [G], stories: [{ id: `${feature.toUpperCase()}-S1`, text: 'x', release: 'v1.0.0' }] })]);
    k.sup(['ticket', 'add', ticket, '--json', JSON.stringify({ title: ticket, feature, component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: [`${feature.toUpperCase()}-S1`], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    return G;
  };
  // a hold that stops a stale carrier (round 11: "stop it"), on the kit's own clock
  k.hold = (t, ms = 0) => okAt(ms, ['ticket', 'hold', t, '--reason', 'the owner dropped Store', '--for', 'external:the owner dropped what it carries', '--until', new Date(Date.now() + ms + 7 * DAY).toISOString().slice(0, 10)]);
  return k;
}

test('detail questions, round 11: the owner\'s latest word is the answer, what they dropped stays dropped, stale work is stopped or re-scoped, and a parked goal holds the clock', () => {
  const F = multiFixture('detail-round11', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, fu, look, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qU1 = k.saveStore(TM);
    const qU1b = k.saveStore(TM);
    const qP1 = k.saveStore(TM);
    const qP2 = k.saveStore(TM);
    const qA = k.saveStore(TM);
    const qA2 = k.saveStore(TM);
    const qB = k.saveStore(TM);
    const qV4 = k.saved(TM);
    const qN = k.saved(TM);
    sup(['merge', TM]);

    // ---- U1 (probe 2): Store picked on the card, then "never mind, keep Save" in a thread on the
    // question, before any act. The supervisor records it as their new answer (answer --from-turn)
    owner(['answer', qU1, '--choice', 'Store']);
    assert.equal(outcome(qU1).state, 'follow-up');
    const TU = k.thread(qU1, 'The save button');
    const uU = k.say(TU, 'Never mind, keep Save as it shipped');
    sup(['answer', qU1, 'Save', '--from-turn', uU]);
    const oU = outcome(qU1);
    assert.equal(oU.fresh, 'Never mind, keep Save as it shipped', 'their latest word is the answer now');
    assert.equal(oU.fresh_via, 'question', 'a new answer, with no act to correct');
    assert.equal(oU.state, 'follow-up');
    assert.doesNotMatch(fu(qU1).suggestion, /can't be agreement/, 'Store is no longer demanded');
    assert.match(fu(qU1).detail, /the owner answered again \("Never mind, keep Save as it shipped"\): that is their answer now/);
    refused(dq(qU1, ['--agrees', '--read', 'they keep Save']), /the owner answered again since their earlier answer "Store": --read must say why "Store" no longer stands, naming it/, 'U1: the drop is named');
    sup(['detail', qU1, '--agrees', '--read', 'the owner dropped Store and keeps Save']);
    assert.equal(fu(qU1), undefined, 'U1: cleared honestly');
    assert.match(look(qU1)?.detail ?? '', /they answered again since their earlier "Store"/, 'U1: and given the second look');
    // the same turn can't be recorded twice
    refused(runIn(old, ['answer', qU1, 'Save', '--from-turn', uU], SUP), /already corrected|already settled|one span settles one thing/, 'U1: one turn, one binding');
    // and the owner's own new answer, from their terminal, works the same with no act
    owner(['answer', qU1b, '--choice', 'Store']);
    owner(['answer', qU1b, 'Actually keep Save']);
    assert.equal(outcome(qU1b).fresh, 'Actually keep Save');
    refused(dq(qU1b, ['--no-change', 'what shipped is fine']), /naming it/, 'U1 terminal: the drop is named');
    sup(['detail', qU1b, '--no-change', 'the owner dropped Store: Save as shipped']);
    assert.equal(outcome(qU1b).state, 'logged');

    // ---- U2, P1: Store, then its follow-up FU1 named; "never mind" corrects FU1's act; that reading is
    // corrected in turn ("No, I did not drop it"). Store stays dropped through the second correction
    owner(['answer', qP1, '--choice', 'Store']);
    const FU1 = 'console-11-p1-fu';
    F.ticket(FU1);
    const aP1 = sup(['detail', qP1, '--follow-up', FU1]).trim();
    owner(['correct', aP1, '--reason', 'Never mind, keep Save']);
    assert.equal(outcome(qP1).state, 'stale', 'FU1 still carries Store');
    k.hold(FU1);
    assert.equal(outcome(qP1).state, 'follow-up', 'held: stopped');
    const rP1 = sup(['detail', qP1, '--agrees', '--read', 'the owner dropped Store and keeps Save']).trim();
    owner(['correct', rP1, '--reason', 'No, I did not drop it. Go ahead as I first said.']);
    const oP1 = outcome(qP1);
    assert.equal(oP1.fresh, 'No, I did not drop it. Go ahead as I first said.');
    assert.equal(oP1.state, 'follow-up');
    refused(dq(qP1, ['--agrees', '--read', 'they are happy with what shipped']), new RegExp(`the owner corrected ${aP1}, which applied their earlier answer "Store": --read must say why "Store" no longer stands, naming it`), 'U2 P1: the guard holds through a second correction');
    assert.match(fu(qP1).suggestion, /they dropped their earlier "Store"/, 'U2 P1: and the finding says so');
    // honest: they want Store after all; FU1 is released and named again for their answer now
    sup(['ticket', 'release', FU1]);
    sup(['detail', qP1, '--follow-up', FU1]);
    assert.equal(outcome(qP1).state, 'pending', 'U2 P1: re-scoped, FU1 carries their answer now');
    // U2, P2: the same with --no-change
    owner(['answer', qP2, '--choice', 'Store']);
    owner(['answer', qP2, 'never mind, keep Save']);
    const nP2 = sup(['detail', qP2, '--no-change', 'the owner dropped Store']).trim();
    owner(['correct', nP2, '--reason', 'That is wrong, I want what I first chose']);
    refused(dq(qP2, ['--no-change', 'Save is what shipped']), /--no-change must say why "Store" no longer stands, naming it/, 'U2 P2');

    // ---- V1, probe A: Store's follow-up merged, then "never mind, keep Save". Store is live; closing it
    // must name the merged work, or a follow-up puts Save back
    owner(['answer', qA, '--choice', 'Store']);
    const FUA = 'console-12-a-fu';
    ready(F, FUA);
    const aA = sup(['detail', qA, '--follow-up', FUA]).trim();
    sup(['merge', FUA]);
    owner(['correct', aA, '--reason', 'Never mind, keep Save as it shipped']);
    const oA = outcome(qA);
    assert.deepEqual(oA.stale_merged, [{ name: FUA, pick: 'Store' }], 'Store is live');
    assert.equal(oA.state, 'follow-up');
    refused(dq(qA, ['--no-change', 'the owner dropped Store: Save as shipped']), new RegExp(`${FUA} merged their earlier "Store", which the owner has since dropped, so it is live now: --no-change must name ${FUA}`), 'V1 A');
    assert.match(fu(qA).suggestion, new RegExp(`${FUA} merged their dropped "Store", so it is live: put their answer now back in a follow-up`), 'V1 A: the finding says Store is live');
    // the honest exit: a follow-up made for their answer now, which puts Save back
    const FUR = 'console-13-a-restore';
    ready(F, FUR);
    sup(['detail', qA, '--follow-up', FUR]);
    assert.equal(outcome(qA).state, 'pending');
    sup(['merge', FUR]);
    assert.equal(outcome(qA).state, 'logged', 'V1 A: Save is back');
    assert.equal(outcome(qA).target, FUR);

    // V1 A, by a pick: the owner picks the recommendation itself after Store went out. What is live is
    // Store, so the bare pick no longer settles itself: it is read (naming the merged work) or followed up
    owner(['answer', qA2, '--choice', 'Store']);
    const FUA2 = 'console-16-a2-fu';
    ready(F, FUA2);
    sup(['detail', qA2, '--follow-up', FUA2]);
    sup(['merge', FUA2]);
    owner(['answer', qA2, '--choice', 'Save']);
    const oA2 = outcome(qA2);
    assert.equal(oA2.matched, false, 'V1 A by a pick: not the kit\'s to settle while Store is live');
    assert.equal(oA2.state, 'follow-up');
    assert.deepEqual(oA2.stale_merged, [{ name: FUA2, pick: 'Store' }]);

    // ---- V1, probe B: Store's follow-up still on its way. Nothing settles until it is stopped or re-scoped
    owner(['answer', qB, '--choice', 'Store']);
    const FUB = 'console-14-b-fu';
    F.ticket(FUB);
    const aB = sup(['detail', qB, '--follow-up', FUB]).trim();
    owner(['correct', aB, '--reason', 'Never mind, keep Save as it shipped']);
    assert.equal(outcome(qB).state, 'stale');
    assert.deepEqual(outcome(qB).stale, [{ name: FUB, pick: 'Store' }]);
    const fB = fu(qB);
    assert.match(fB.detail, new RegExp(`${FUB} still carries their earlier "Store", which they dropped since, and can still merge`));
    assert.match(fB.suggestion, new RegExp(`stop ${FUB} \\(ticket hold ${FUB} .*or re-scope it: tell its worker their answer now \\(send ${FUB} "…"\\), then name it again for their answer now \\(detail ${qB} --follow-up ${FUB}\\)`), fB.suggestion);
    refused(dq(qB, ['--no-change', 'the owner dropped Store: Save as shipped']), new RegExp(`--no-change: ${FUB} still carries their earlier "Store"`), 'V1 B: --no-change');
    refused(dq(qB, ['--agrees', '--read', 'the owner dropped Store']), new RegExp(`--agrees: ${FUB} still carries`), 'V1 B: --agrees');
    k.hold(FUB);
    const nB = sup(['detail', qB, '--no-change', 'the owner dropped Store: Save as shipped']).trim();
    assert.equal(outcome(qB).state, 'logged');
    assert.equal(outcome(qB).act, nB);
    // released, FUB could merge Store again: stale again, whatever was read
    sup(['ticket', 'release', FUB]);
    assert.equal(outcome(qB).state, 'stale', 'V1 B: released, it carries Store again');
    k.hold(FUB);

    // ---- V4: no other options. "Make it Done" is read as differing (FUV named); then back to the
    // recommendation. The reading names what was dropped, or the work that carried it
    owner(['answer', qV4, 'Make it Done']);
    const FUV = 'console-15-v4-fu';
    F.ticket(FUV);
    const aV = sup(['detail', qV4, '--follow-up', FUV]).trim();
    owner(['correct', aV, '--reason', 'never mind, Saved is fine']);
    assert.equal(outcome(qV4).state, 'stale', 'V4: FUV carries what they dropped');
    k.hold(FUV);
    refused(dq(qV4, ['--agrees', '--read', 'fine']), /must say why "Make it Done" no longer stands, naming it.*or naming console-15-v4-fu/, 'V4');
    sup(['detail', qV4, '--agrees', '--read', 'the owner dropped Make it Done']);
    assert.ok(look(qV4), 'V4: the second look');

    // ---- validate takes the new-answer lines, and refuses one on a question it can't be on
    const vOk = runIn(old, ['validate'], SUP);
    for (const q of [qU1, qU1b, qP2]) assert.doesNotMatch(`${vOk.out}\n${vOk.err}`, new RegExp(`${q}: a new answer`), `validate takes ${q}'s new answer`);
    const at = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `owner-${at.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'set', type: 'question', id: qN, corrected: { reason: 'Store' }, channel: 'terminal', at: at.toISOString(), by: 'owner' }));
    const vBad = runIn(old, ['validate'], SUP);
    assert.match(`${vBad.out}\n${vBad.err}`, new RegExp(`${qN}: a new answer \\(corrected, .*\\) is only for an answered detail question, after its answer`), 'validate refuses a new answer on an open question');
  } finally { F.done(); }
});

test('detail questions, round 11: a parked goal holds the clock, the parked close says what is true and counts from the newest hold', () => {
  const F = multiFixture('detail-round11-parked', { home: true });
  try {
    const k = kit(F);
    const { owner, sup, refused } = k;
    const TP = 'console-20-parked';
    const G = k.parkable('Later', 'later', TP);
    const TQ = 'console-21-pinned';
    const G2 = k.parkable('Pinned', 'pinned', TQ);
    const qV2 = k.saveStore(TP);
    const qV2b = k.saveStore(TP);
    const qPin = k.saved(TQ);

    // ---- V2: the goal is parked, and the owner answers Store while it is: recorded, never refused
    k.okAt(HOUR, ['goal', 'hold', G, 'park', '--owner'], {});
    k.okAt(2 * HOUR, ['answer', qV2, '--choice', 'Store'], {});
    k.okAt(2 * HOUR, ['answer', qV2b, '--choice', 'Store'], {});
    const f0 = k.fu(qV2, k.findingsAt(3 * HOUR));
    assert.equal(f0?.severity, 'low', 'parked: low');
    assert.match(f0.detail, new RegExp(`${TP}'s goal is parked or let go, so nothing ages while it is`));
    assert.match(f0.suggestion, new RegExp(`tell its worker \\(send ${TP} "…"\\): it applies it before it merges, once its goal runs again`));
    assert.equal(k.fu(qV2, k.findingsAt(4 * DAY))?.severity, 'low', 'four days on, still low: nothing ages while parked');
    // the honest exit while parked: name its own ticket, which applies it once the goal runs
    k.okAt(4 * DAY, ['detail', qV2, '--applied-in', TP]);
    const oV2 = k.outcomeIn(k.dataAt(4 * DAY + MIN), qV2);
    assert.equal(oV2.state, 'pending');
    assert.equal(oV2.parked, true);
    // the goal runs again at 5 days: the clock starts again from then, not from the answer
    k.okAt(5 * DAY, ['goal', 'hold', G, 'run', '--owner'], {});
    assert.equal(k.fu(qV2b, k.findingsAt(6 * DAY))?.severity, 'medium', 'running: owed, aged from when it ran again');
    assert.equal(k.fu(qV2, k.findingsAt(6 * DAY))?.severity, 'low', 'its own ticket on its way');
    assert.equal(k.fu(qV2b, k.findingsAt(8 * DAY + HOUR))?.severity, 'high', 'three days after it ran again');
    assert.equal(k.fu(qV2, k.findingsAt(8 * DAY + HOUR))?.severity, 'high', 'and still not applied');
    // the parked branch of the outcome only while parked
    assert.equal(k.outcomeIn(k.dataAt(8 * DAY + HOUR), qV2).parked, false);

    // ---- U's minor: the parked close counts from the newest hold. Parked, run again, parked again
    k.okAt(9 * DAY, ['goal', 'hold', G2, 'park', '--owner'], {});
    k.okAt(10 * DAY, ['goal', 'hold', G2, 'run', '--owner'], {});
    k.okAt(12 * DAY, ['goal', 'hold', G2, 'park', '--owner'], {});
    const parks = (JSON.parse(F.okIn(F.old, ['log', '--id', G2, '--json']))[0]?.updates ?? []).filter((u) => u.hold?.mode === 'park').map((u) => u.at).sort();
    assert.equal(parks.length, 2, 'two parks');
    const closes = k.dataAt(12 * DAY + MIN).questions.find((x) => x.id === qPin)?.detail_closes;
    assert.equal(closes?.from, 'parked');
    assert.equal(closes.at, new Date(Date.parse(parks[1]) + DAY).toISOString(), 'a day after the newest park, not the first');
    // N2: the card's words are in detail-questions.cards (round 11): "Set aside while its goal is parked"
    const closed = k.dataAt(13 * DAY + 5 * MIN).ooda.answered.find((x) => x.id === qPin);
    assert.equal(closed?.detail_closed?.from, 'parked');
    refused(k.at(13 * DAY + 6 * MIN, ['detail', qPin, '--no-change', 'x'], SUP), /still open/, 'nothing to read: it was never answered');
    assert.ok(owner && sup);
  } finally { F.done(); }
});

test('detail questions, round 11: every detail finding state has an honest command that clears it', () => {
  const F = multiFixture('detail-round11-exits', { home: true });
  try {
    const k = kit(F);
    const { owner, sup, above } = k;
    const TM = 'console-30-merged';
    ready(F, TM);
    const TOWN = 'console-31-own';
    F.ticket(TOWN);
    const TP = 'console-32-parked';
    const G = k.parkable('Held', 'held', TP);
    const q = {};
    for (const s of ['words', 'pick', 'lost', 'stale', 'live', 'late', 'look']) q[s] = k.saveStore(TM);
    q.own = k.saveStore(TOWN);
    q.parked = k.saveStore(TP);
    q.reply = k.saveStore(TOWN);
    sup(['merge', TM]);
    // the state each question is put in, checked before its exit
    const rows = [];
    const exit = (name, qid, kind, sev, cmd) => rows.push({ name, qid, kind, sev, cmd });

    owner(['answer', q.words, 'Make it Save, it is fine']);
    exit('follow-up: free words, after the merge', q.words, 'detail-follow-up', 'medium', () => sup(['detail', q.words, '--agrees', '--read', 'they keep Save']));
    owner(['answer', q.pick, '--choice', 'Store']);
    const FP = 'console-33-pick-fu';
    F.ticket(FP);
    exit('follow-up: another option picked', q.pick, 'detail-follow-up', 'medium', () => sup(['detail', q.pick, '--follow-up', FP]));
    owner(['answer', q.own, '--choice', 'Store']);
    exit('apply-in-ticket: its own ticket unmerged', q.own, 'detail-follow-up', 'medium', () => sup(['detail', q.own, '--applied-in', TOWN]));
    owner(['answer', q.lost, '--choice', 'Store']);
    const FL = 'console-34-lost-fu';
    const FL2 = 'console-35-lost-fu2';
    F.ticket(FL);
    F.ticket(FL2);
    sup(['detail', q.lost, '--follow-up', FL]);
    sup(['ticket', 'set', FL, '--json', JSON.stringify({ superseded_by: FL2 })]);
    const FL3 = 'console-36-lost-fu3';
    F.ticket(FL3);
    exit('lost: the follow-up was superseded', q.lost, 'detail-follow-up', 'medium', () => sup(['detail', q.lost, '--follow-up', FL3]));
    owner(['answer', q.stale, '--choice', 'Store']);
    const FS = 'console-37-stale-fu';
    F.ticket(FS);
    const aS = sup(['detail', q.stale, '--follow-up', FS]).trim();
    owner(['correct', aS, '--reason', 'Actually call it Keep']);
    // re-scoped: its worker told, then named again for the answer now (one command clears it)
    exit('stale: work still carrying a dropped option', q.stale, 'detail-follow-up', 'medium', () => sup(['detail', q.stale, '--follow-up', FS]));
    owner(['answer', q.live, '--choice', 'Store']);
    const FV = 'console-38-live-fu';
    ready(F, FV);
    const aV = sup(['detail', q.live, '--follow-up', FV]).trim();
    sup(['merge', FV]);
    owner(['correct', aV, '--reason', 'Never mind, keep Save']);
    exit('follow-up with stale_merged: a dropped option is live', q.live, 'detail-follow-up', 'medium', () => sup(['detail', q.live, '--no-change', `the owner dropped Store; ${FV} shipped it and Store reads fine to them now`]));
    owner(['answer', q.look, 'Save is fine, not Store']);
    sup(['detail', q.look, '--agrees', '--read', 'Store was rejected in the words']);
    owner(['answer', q.parked, '--choice', 'Store']);
    k.okAt(0, ['goal', 'hold', G, 'park', '--owner'], {});
    exit('parked: low, nothing ages', q.parked, 'detail-follow-up', 'low', () => sup(['detail', q.parked, '--applied-in', TP]));
    const TR = k.thread(q.reply, 'The save button');
    const uR = k.say(TR, 'Store, I think');

    const before = k.findings();
    for (const r of rows) {
      const f = before.find((x) => x.kind === r.kind && x.subject === r.qid);
      assert.equal(f?.severity, r.sev, `${r.name}: ${JSON.stringify(f)}`);
      r.cmd();
    }
    const after = k.findings();
    for (const r of rows) assert.deepEqual(above(r.qid, after), [], `${r.name}: cleared`);
    // an unrecorded reply (shown once the question's day in the Inbox is over): recorded, it is cleared
    const wait = (fs2) => fs2.find((x) => x.kind === 'owner-question-waiting' && x.subject === q.reply);
    assert.equal(wait(k.findingsAt(DAY + HOUR))?.severity, 'medium', 'an unrecorded reply');
    sup(['answer', q.reply, 'Store', '--from-turn', uR]);
    assert.equal(wait(k.findingsAt(DAY + HOUR)), undefined, 'the reply: cleared by recording it');
    // the second look clears by itself, a day after the reading
    assert.equal(k.look(q.look, after)?.severity, 'low');
    assert.equal(k.look(q.look, k.findingsAt(DAY + HOUR)), undefined, 'the second look: cleared by itself');
    // pending past three days is high; its honest exit is the merge (or --no-change, where shipped)
    owner(['answer', q.late, '--choice', 'Store']);
    const FT = 'console-39-late-fu';
    ready(F, FT);
    sup(['detail', q.late, '--follow-up', FT]);
    assert.equal(k.fu(q.late, k.findingsAt(4 * DAY))?.severity, 'high', 'pending, late: high');
    k.okAt(4 * DAY, ['merge', FT]);
    assert.deepEqual(above(q.late, k.findingsAt(4 * DAY + MIN)), [], 'pending, late: cleared by the merge');
  } finally { F.done(); }
});
