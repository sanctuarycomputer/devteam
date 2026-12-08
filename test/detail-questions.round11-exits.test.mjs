// Detail questions (ask --detail), PR #961 round 11, split out of detail-questions.round11 in round 12
// (X F6) so neither file runs near the 600 s timeout: a parked goal holds the clock (V2) and the parked
// close says what is true (N2); and the property the design rests on, that every finding state these
// rounds reach has an accepted, honest command that clears it (no detail finding above low is left).
// Round 14 adds the states its one rule reaches: words beside the pick in force (read; the same work named
// again carries it), and a live dropped option with the owner's later words read as it and waiting for
// their confirm (the supervisor applies the pick that stands; nothing is re-recorded in their name).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { multiFixture } from './lib/kit.mjs';
import { DAY, HOUR, MIN, SUP, kit, ready } from './lib/detail-round11.mjs';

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
    for (const s of ['words', 'pick', 'lost', 'stale', 'live', 'late', 'look', 'restate', 'aa3']) q[s] = k.saveStore(TM);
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
    owner(['answer', q.stale, '--choice', 'Save']);
    // re-scoped: its worker told, then named again for the answer now (round 12: the send is the evidence)
    exit('stale: work still carrying a dropped option', q.stale, 'detail-follow-up', 'medium', () => { sup(['send', FS, 'the owner now wants it called Keep']); sup(['detail', q.stale, '--follow-up', FS]); });
    owner(['answer', q.live, '--choice', 'Store']);
    const FV = 'console-38-live-fu';
    ready(F, FV);
    const aV = sup(['detail', q.live, '--follow-up', FV]).trim();
    sup(['merge', FV]);
    owner(['correct', aV, '--reason', 'Never mind, keep Save']);
    owner(['answer', q.live, '--choice', 'Save']);
    // round 12 (W1): only a follow-up that puts their answer now back clears it
    const FVR = 'console-40-live-restore';
    F.ticket(FVR);
    exit('follow-up with stale_merged: a dropped option is live', q.live, 'detail-follow-up', 'medium', () => sup(['detail', q.live, '--follow-up', FVR]));
    // round 14: words beside the pick in force: read, and the work named for the pick named again
    owner(['answer', q.restate, '--choice', 'Store']);
    const FRS = 'console-41-restate-fu';
    F.ticket(FRS);
    sup(['detail', q.restate, '--follow-up', FRS]);
    owner(['answer', q.restate, 'Store, definitely']);
    exit('follow-up: words beside the pick in force', q.restate, 'detail-follow-up', 'medium', () => sup(['detail', q.restate, '--follow-up', FRS]));
    // round 14 (AA3): Store live, Save picked, then "Store, definitely" read as Store: a proposal waits
    // for the owner; the supervisor applies the pick that stands
    owner(['answer', q.aa3, '--choice', 'Store']);
    const FA = 'console-42-aa3-fu';
    ready(F, FA);
    sup(['detail', q.aa3, '--follow-up', FA]);
    sup(['merge', FA]);
    owner(['answer', q.aa3, '--choice', 'Save']);
    owner(['answer', q.aa3, 'Store, definitely']);
    sup(['detail', q.aa3, '--proposes', 'Store']);
    const FA2 = 'console-43-aa3-fu2';
    F.ticket(FA2);
    exit('follow-up: a dropped option live, a proposal waiting', q.aa3, 'detail-follow-up', 'medium', () => sup(['detail', q.aa3, '--follow-up', FA2]));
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
