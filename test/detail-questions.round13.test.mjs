// Detail questions (ask --detail), PR #961 round 13 (finals Y and Z), inside round 11's model:
// - Y1 (as round 14 has it): only the owner's own pick takes a dropped option back, and free words never
//   change their pick: after Store's follow-up merged and Save was picked, "Save, not Store" leaves Store
//   live; "No, Save, not Store", "I don't want Store anymore, go back to Save" and a bare "I don't want
//   Store" beside the pick Store leave the pick Store (nothing dropped: their words are read); and the
//   supervisor's recorded label is a proposal, which takes nothing back until the owner confirms it.
// - Y2: validate judges an act by the words recorded before it (log position), not said before it: a
//   thread turn said before an agreeing reading and recorded after it never fails validate --strict;
//   the reader still owes the answer again.
// - Z1: a change of mind is a new answer ("Change my answer"), never a correction of anyone's call: it
//   adds no correction to the decisions, the learning totals or the misread count.
// - Y minors: a no-op ticket set, another writer's message and another writer's ticket change (round
//   14, AB F5) are no re-scope evidence (a planner's edit is refused by writer, untested here: its plan
//   file is read from git only). Round 14 (AA1) drops the chore-restart rule: a restart never hides a
//   merge (detail-questions.round14).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line as logLine, multiFixture } from './lib/kit.mjs';
import { DAY, MIN, SUP, kit, ready } from './lib/detail-round11.mjs';
import { stamp } from './lib/wait-trace.mjs';

test('detail questions, round 13 (Y1): a mention of a dropped option never takes it back; only a pick does', () => {
  const F = multiFixture('detail-round13-mention', { home: true });
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const qs = Array.from({ length: 6 }, () => k.saveStore(TM));
    sup(['merge', TM]);
    // Store picked, its follow-up named and merged: Store is on main
    const shipStore = (q, FU) => {
      owner(['answer', q, '--choice', 'Store']);
      ready(F, FU);
      const a = sup(['detail', q, '--follow-up', FU]).trim();
      sup(['merge', FU]);
      return a;
    };
    const live = (FU) => new RegExp(`${FU} merged their earlier "Store", which the owner has since dropped, so it is live now`);
    const stillLive = (q, FU, what) => {
      const o = outcome(q);
      assert.deepEqual(o.stale_merged, [{ name: FU, pick: 'Store' }], `${what}: Store is still live (${JSON.stringify(o)})`);
      assert.notEqual(o.state, 'logged', `${what}: nothing settled`);
      refused(dq(q, ['--agrees', '--read', 'Store was rejected in the words; the owner wants Save']), live(FU), `${what}: --agrees`);
      refused(dq(q, ['--no-change', 'Store was rejected in the words; the owner wants Save']), live(FU), `${what}: --no-change`);
    };

    // A1: the bare pick of Save, then "Save, not Store"
    const [q1, q2, q3, q4, q5, q6] = qs;
    shipStore(q1, 'console-31-a1-fu');
    owner(['answer', q1, '--choice', 'Save']);
    owner(['answer', q1, 'Save, not Store']);
    stillLive(q1, 'console-31-a1-fu', 'A1');
    // round 14: words alone never change the pick; they are read, the pick Store standing
    const pickStands = (q, what) => {
      const o = outcome(q);
      assert.equal(o.pick, 'Store', `${what}: their pick stands (${JSON.stringify(o)})`);
      assert.deepEqual([o.dropped, o.stale_merged], [[], []], `${what}: nothing dropped by words`);
      assert.equal(o.state, 'follow-up', `${what}: their words are read`);
    };
    // A2: straight to "No, Save, not Store"
    shipStore(q2, 'console-32-a2-fu');
    owner(['answer', q2, 'No, Save, not Store']);
    pickStands(q2, 'A2');
    // A3: the owner corrects the follow-up's act
    const a3 = shipStore(q3, 'console-33-a3-fu');
    owner(['correct', a3, '--reason', "I don't want Store anymore, go back to Save"]);
    pickStands(q3, 'A3');
    // a bare "I don't want Store"
    shipStore(q4, 'console-34-a4-fu');
    owner(['answer', q4, "I don't want Store"]);
    pickStands(q4, 'bare');
    // the supervisor's label Store for words that also name the recommendation: no pick of Store
    shipStore(q5, 'console-35-a5-fu');
    owner(['answer', q5, '--choice', 'Save']);
    sup(['answer', q5, 'Store', '--from-chat', '--said', 'Save, not Store']);
    stillLive(q5, 'console-35-a5-fu', 'a recorded label beside the recommendation');
    // round 14: and a recorded re-answer that is Store ("Store after all", label Store) is a proposal too:
    // Store stays live until the owner confirms it (detail-questions.round14)
    shipStore(q6, 'console-36-a6-fu');
    owner(['answer', q6, '--choice', 'Save']);
    assert.equal(outcome(q6).stale_merged.length, 1, 'dropped');
    sup(['answer', q6, 'Store', '--from-chat', '--said', 'Store after all']);
    stillLive(q6, 'console-36-a6-fu', 'a recorded re-answer of Store, unconfirmed');
    assert.equal(outcome(q6).proposed?.pick, 'Store', 'shown to confirm');
  } finally { F.done(); }
});

test('detail questions, round 13 (Y2): validate judges an act by what was recorded before it, so a turn recorded late never fails it', () => {
  const F = multiFixture('detail-round13-written', { home: true });
  const { old, runIn } = F;
  try {
    const k = kit(F);
    const { owner } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q = k.saveStore(TM);
    owner(['answer', q, 'Yes, Save is fine']);
    // "Actually, Store" in a thread on the question; the supervisor reads the answer before seeing it
    const T = k.thread(q, 'The save button');
    const u = k.say(T, 'Actually, Store');
    const a = k.okAt(MIN, ['detail', q, '--agrees', '--read', 'they say Save is fine']).trim();
    const mine = (r) => `${r.out}\n${r.err}`.split('\n').filter((l) => l.includes(q) || l.includes(a)).join('\n');
    const v1 = k.at(2 * MIN, ['validate', '--strict'], SUP);
    assert.equal(mine(v1), '', `validate takes the reading: ${mine(v1)}`);
    // then the turn, said before the reading, is recorded after it
    k.okAt(3 * MIN, ['answer', q, 'Store', '--from-turn', u]);
    const v2 = k.at(4 * MIN, ['validate', '--strict'], SUP);
    assert.equal(mine(v2), '', `an act validate took never fails later: ${mine(v2)}`);
    assert.equal(v2.status, v1.status, `validate --strict exits as before (${v2.err})`);
    // the reader owes the answer again: the turn came before the reading the supervisor wrote
    const o = k.outcomeIn(k.dataAt(4 * MIN), q);
    assert.notEqual(o.state, 'logged', `the reading settles nothing now (${JSON.stringify(o)})`);
    assert.equal(o.fresh, 'Actually, Store');
    // a reading written on purpose after the recorded turn, by hand, still fails validate
    const v = k.view(q);
    const d = new Date(Date.now() + 5 * MIN);
    const hand = `a-${stamp(d)}-supervisor`;
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'act', class: 'carry-answer', what: 'a hand agrees', refs: [q, TM], reversible: true, detail: { q, answered_at: v.answered_at, reading: 'agrees', read: 'they say Save is fine' }, id: hand, at: d.toISOString(), by: 'supervisor' }));
    const v3 = k.at(6 * MIN, ['validate'], SUP);
    assert.match(`${v3.out}\n${v3.err}`, new RegExp(`${hand}: reads ${q}'s answer as agreeing`), 'one written after the turn was recorded is judged by it');
    assert.ok(runIn(old, ['questions', '--all', '--json'], SUP).status === 0);
  } finally { F.done(); }
});

test('detail questions, round 13 (Z1): a change of mind is a new answer, never a correction of anyone\'s call', () => {
  const F = multiFixture('detail-round13-mind', { home: true });
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q1 = k.saveStore(TM);
    const q2 = k.saveStore(TM);
    sup(['merge', TM]);
    const corrections = () => ({
      total: ((d) => (d.ooda ?? d).learning_totals.corrections)(k.dataAt(0)),
      rows: json(F.okIn(old, ['decisions', '--json'], SUP)).filter((r) => r.kind === 'correction').length,
      misread: json(F.okIn(old, ['metrics', '--json'], SUP)).efficiency?.detail_readings?.corrected ?? 0,
    });
    // the bare pick: the kit records it; then the owner changes their mind from the card's box
    owner(['answer', q1, '--choice', 'Save']);
    sup(['observe-metrics']);
    const m1 = outcome(q1);
    assert.equal(m1.matched, true);
    assert.ok(m1.act, 'the kit wrote its act');
    // the supervisor's reading of words; then the owner changes their mind
    owner(['answer', q2, 'Save works for me']);
    const r2 = sup(['detail', q2, '--agrees', '--read', 'they agree with Save']).trim();
    const before = corrections();
    owner(['answer', q1, 'Store, I changed my mind']);
    owner(['answer', q2, 'Store, I changed my mind']);
    assert.deepEqual(corrections(), before, 'no correction anywhere');
    for (const [q, act] of [[q1, m1.act], [q2, r2]]) {
      const o = outcome(q);
      assert.equal(o.fresh, 'Store, I changed my mind', `${q}: the answer now`);
      assert.equal(o.fresh_via, 'question', `${q}: a new answer, not a correction of ${act}`);
      assert.equal(o.state, 'follow-up', `${q}: owed`);
    }
    // a misreading is still the owner's to correct, and counts as one
    const q3 = k.saveStore(TM);
    owner(['answer', q3, 'Save? hmm']);
    const r3 = sup(['detail', q3, '--agrees', '--read', 'they agree with Save']).trim();
    const was = corrections();
    owner(['correct', r3, '--reason', 'That was a doubt, not a yes']);
    const now = corrections();
    assert.equal(now.total, was.total + 1, 'a misread reading corrected counts');
    assert.equal(now.misread, was.misread + 1);
  } finally { F.done(); }
});

test('detail questions, round 13 (Y minors): only real re-scope evidence counts (round 14: a chore restart never hides a merge: detail-questions.round14)', () => {
  const F = multiFixture('detail-round13-evidence', { home: true });
  const { old } = F;
  try {
    const k = kit(F);
    const { owner, sup, dq, refused, outcome } = k;
    const TM = 'console-02-merged';
    ready(F, TM);
    const q1 = k.saveStore(TM);
    sup(['merge', TM]);
    const FS = 'console-41-ev-fu';
    owner(['answer', q1, '--choice', 'Store']);
    F.ticket(FS);
    const a1 = sup(['detail', q1, '--follow-up', FS]).trim();
    owner(['correct', a1, '--reason', 'Actually Save']);
    owner(['answer', q1, 'keep Save, but call it Keep', '--choice', 'Save']);
    assert.deepEqual(outcome(q1).stale, [{ name: FS, pick: 'Store' }]);
    const alone = new RegExp(`${FS} still carries their earlier "Store", which they dropped since: naming it again doesn't change what it builds`);
    // a ticket set that changes nothing
    sup(['ticket', 'set', FS, '--json', JSON.stringify({ title: FS })]);
    refused(dq(q1, ['--follow-up', FS]), alone, 'a no-op ticket set');
    // another writer's message to it (the owner's, by hand)
    const d = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `owner-${d.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'new', type: 'message', to: FS, kind: 'info', text: 'call it Keep', id: `m-${stamp(d)}-owner`, at: d.toISOString(), by: 'owner' }));
    refused(dq(q1, ['--follow-up', FS]), alone, "another writer's message");
    // round 14 (AB F5, mutant MI): another writer's change to the ticket (the owner's, by hand)
    const d2 = new Date();
    fs.appendFileSync(path.join(old, 'docs/devteam/run/log', `owner-${d2.toISOString().slice(0, 7)}.jsonl`), logLine({ op: 'set', type: 'ticket', id: FS, size: 'M', at: d2.toISOString(), by: 'owner' }));
    refused(dq(q1, ['--follow-up', FS]), alone, "another writer's ticket change");
    // a real change by the supervisor is
    sup(['ticket', 'set', FS, '--json', JSON.stringify({ notes: 'the owner now wants Keep' })]);
    sup(['detail', q1, '--follow-up', FS]);
    assert.equal(outcome(q1).state, 'pending', 're-scoped by a real change');
    assert.deepEqual(outcome(q1).stale, []);

  } finally { F.done(); }
});

test('detail questions, round 13 (Z3): a let-go goal is let go on the card\'s data, not parked', () => {
  const F = multiFixture('detail-round13-letgo', { home: true });
  try {
    const k = kit(F);
    const TL = 'console-50-letgo';
    const G = k.parkable('Dropped', 'dropped', TL);
    const qA = k.saveStore(TL);
    const qU = k.saveStore(TL);
    k.owner(['answer', qA, '--choice', 'Store']);
    k.owner(['goal', 'decide', G, 'let-go', '--owner']);
    const d = k.dataAt(2 * DAY);
    const a = d.ooda.answered.find((x) => x.id === qA)?.detail_outcome;
    assert.equal(a?.parked, true, `held, as parked is (${JSON.stringify(a)})`);
    assert.equal(a.let_go, true, 'and said to be let go');
    const u = d.ooda.answered.find((x) => x.id === qU);
    assert.equal(u?.detail_closed?.from, 'parked', `closed while let go (${JSON.stringify(u?.detail_closed)})`);
    assert.equal(u.detail_closed.let_go, true);
  } finally { F.done(); }
});
