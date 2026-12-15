// mis-rated (supervisor.md §9, Ratings checked against results) counts a merged ticket's rejected final
// reviews, never its passes: an approval, a second track of one pass and the re-check a branch update
// brings are no fault of the rating. Once its finding is answered it stays quiet, since a merged ticket's
// results can't change, until a new escaped defect names it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from './lib/kit.mjs';

const H = 3600000;
const KEY = (id) => `metrics:mis-rated:${id}`;

// A fleet with one merged S, normal-risk ticket per entry of finals: { <id>: { '1': 'CHANGES', '1b': 'CHANGES (F1)', … } },
// a bare word given a sha, anything else written as it is. Each reported $1 of spend, or what usd gives it.
function fleet(name, finals, usd = {}) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'eff', '--json', JSON.stringify({ title: 'Eff', goals: [F.goal], stories: [{ id: 'EF-S1', text: 'ratings read right', release: 'v1.0.0' }] })]);
  for (const [id, passes] of Object.entries(finals)) {
    F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'eff', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['EF-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'] })]);
    F.hand(id, { id: `h-20260101-000000000-${id}`, type: 'phase', from: null, to: 'build', usd: usd[id] ?? 1 }, 3 * H, `${id}.jsonl`);
    const dir = path.join(F.old, 'docs/devteam/project/tickets', id, 'reviews');
    fs.mkdirSync(dir, { recursive: true });
    for (const [pass, verdict] of Object.entries(passes)) fs.writeFileSync(path.join(dir, `final-${pass}.md`), `- Reviewer: r\n\nNo findings.\n\nVerdict: ${/^[A-Z]+$/.test(verdict) ? `${verdict} 0000000` : verdict}\n`);
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', `${id}: done`, '--allow-empty'], F.old);
  }
  F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  // each mis-rated ticket's reasons, the same in metrics' list and in its findings
  const misRated = () => {
    const m = JSON.parse(F.sup(['metrics', '--json']));
    assert.deepEqual(m.findings.filter((f) => f.kind === 'mis-rated').map((f) => f.subject).sort(), m.mis_rated.map((x) => x.id).sort(), 'each one listed is a finding, and no other is');
    return Object.fromEntries(m.mis_rated.map((x) => [x.id, x.why]));
  };
  return { F, misRated };
}

test('a ticket is mis-rated on two or more rejected final reviews, never on approvals, b pairs or re-checks', async (t) => {
  const C = 'CHANGES', A = 'APPROVE';
  const two = ['2 rejected final reviews'];
  // each its own subtest, read from one metrics run: [ticket, its finals, its reasons, what that shows]
  const cases = [
    ['r-01-two', { 1: C, 2: C }, two, 'two rejected count, whatever the passes'],
    ['r-02-approvals', { 1: A, 2: A, 3: A }, undefined, 'three approvals are no rejection'],
    ['r-03-pair', { 1: C, '1b': C, 2: A, '2b': A, 3: A, '3b': A }, undefined, 'a pass both tracks rejected is one rejection'],
    ['r-04-recheck', { 1: C, 2: A, 3: A }, undefined, 're-checks that approve at an updated head are no rejection'],
    ['r-05-late', { 1: A, 2: C, 3: C, 4: A }, two, 'a rejection after an approval counts'],
    ['r-06-b-track', { 1: A, '1b': C, 2: A, '2b': C, 3: A, '3b': A }, two, 'a pass only its second track rejected counts'],
    ['r-07-loose', { 1: 'CHANGES (F1, F2)', 2: 'CHANGES 0000000 (F1)', 3: A }, two, 'a rejection whose verdict line has words after it counts'],
    ['r-08-cost', { 1: A }, ['cost 10.0x the median per point'], 'the cost rule is as it was'],
  ];
  const { F, misRated } = fleet('mis-rated-count', Object.fromEntries(cases.map(([id, finals]) => [id, finals])), { 'r-08-cost': 10 });
  try {
    const got = misRated();
    for (const [id, , why, shows] of cases) await t.test(`${id}: ${shows}`, () => assert.deepEqual(got[id], why));
  } finally { F.done(); }
});

test('an answered mis-rated ticket stays quiet until a new escaped defect names it', () => {
  const rejected = { 1: 'CHANGES', 2: 'CHANGES', 3: 'APPROVE' };
  const ids = ['a-01-key', 'a-02-line', 'a-03-explained', 'a-04-none'];
  const { F, misRated } = fleet('mis-rated-once', Object.fromEntries(ids.map((id) => [id, rejected])));
  try {
    const why = ['2 rejected final reviews'];
    assert.deepEqual(misRated(), Object.fromEntries(ids.map((id) => [id, why])));
    // the finding's daily lines, as observe-metrics writes them
    const lines = Object.fromEntries(ids.map((id, n) => [id, F.hand('supervisor', { type: 'observation', source: 'metrics', detector: 'metrics', subject: id, kind: 'mis-rated', detail: 'rated S', severity: 1, valence: -1, source_key: KEY(id) }, (2 * H) - n * 1000)]));
    const said = (o) => o.match(/\b[a-z]-\d{8}-\d{9}-supervisor/)[0];
    // answered by its key, and by one of its lines; an explanation alone is no answer
    const byKey = said(F.sup(['signal', 'explain', KEY('a-01-key'), '--no-action', 'the planner was told']));
    F.sup(['signal', 'explain', lines['a-02-line'], '--no-action', 'the planner was told']);
    F.sup(['signal', 'explain', KEY('a-03-explained'), '--reason', 'a new area']);
    assert.deepEqual(misRated(), { 'a-03-explained': why, 'a-04-none': why });
    // a corrected answer is none
    F.owner(['correct', byKey, '--reason', 'it was rated too light']);
    assert.deepEqual(misRated()['a-01-key'], why);
    // a defect traced to it after the answer raises it again, with all its results; answered, it is quiet again
    const defect = [...why, 'an escaped defect traced to it'];
    F.sup(['observe', '--subject', 'a-02-line', '--kind', 'escaped-defect', '--detail', 'found after merge', '--severity', '3', '--valence', '-1']);
    assert.deepEqual(misRated()['a-02-line'], defect);
    F.sup(['signal', 'explain', KEY('a-02-line'), '--no-action', 'the fix and its lesson are in']);
    assert.equal(misRated()['a-02-line'], undefined);
  } finally { F.done(); }
});

// What answers a finding is what answers its signal (signalState): an act, question or problem that names
// it, and a judgment to wait or that something already covers it; a judgment to ask or act is none yet.
test('an act, a question, a problem and a judgment to wait answer a mis-rated ticket; a judgment to ask does not', () => {
  const rejected = { 1: 'CHANGES', 2: 'CHANGES' };
  const ids = ['b-01-act', 'b-02-undone', 'b-03-question', 'b-04-problem', 'b-05-wait', 'b-06-covered', 'b-07-ask', 'b-08-line', 'b-09-unapproved', 'b-10-malformed', 'b-11-no-time', 'b-12-future', 'b-13-route-list'];
  const { F, misRated } = fleet('mis-rated-answers', Object.fromEntries(ids.map((id) => [id, rejected])));
  try {
    const answer = (n, letter, o, signal = KEY(ids[n - 1])) => F.hand('supervisor', { id: `${letter}-20260101-00000000${n}-supervisor`, ...o, signals: [signal] }, H - n * 1000);
    const act = { type: 'act', class: 'orient-note', what: 'told the planner', refs: [], reversible: true };
    const judged = (route) => ({ type: 'decision', class: 'signal-judgment', what: 'judged it', rationale: 'r', reversible: true, authority: 'constitution', judgment: { action: 'tell the planner', class: 'none', target: 'x', undoable: true, route, s: 0.5, inputs: [] } });
    answer(1, 'a', act);
    F.owner(['correct', answer(2, 'a', act), '--reason', 'it was rated too light']);
    answer(3, 'q', { type: 'question', class: 'detail', question: 'Rate these higher?', recommendation: 'yes' });
    answer(4, 'p', { type: 'problem', title: 'Rated too light', severity: 1, realized: true, status: 'open' });
    answer(5, 'd', judged('wait: no class fits: nothing to do'));
    answer(6, 'd', judged('covered by a-20260101-000000001-supervisor'));
    answer(7, 'd', judged('ask'));
    // an act may name one of the finding's daily lines instead of its key
    answer(8, 'a', act, F.hand('supervisor', { type: 'observation', source: 'metrics', detector: 'metrics', subject: 'b-08-line', kind: 'mis-rated', detail: 'rated S', severity: 1, valence: -1, source_key: KEY('b-08-line') }, 2 * H));
    // no answer: a decision citing an owner's answer that isn't there, and hand-written lines signalState
    // ignores, which stop nothing either: an approved_by or a route of the wrong type, a time that can't be read or is to come
    const explain = (approved_by) => ({ type: 'decision', class: 'signal-explain', scope: 'no-action', what: 'no action', rationale: 'r', reversible: true, authority: 'answer', approved_by });
    const month = (ago) => path.join(F.old, 'docs/devteam/run/log', `supervisor-${new Date(Date.now() - ago).toISOString().slice(0, 7)}.jsonl`);
    F.hand('supervisor', { id: 'd-20260101-000000009-supervisor', ...explain('q-20260101-000000099-supervisor'), signals: [KEY('b-09-unapproved')] }, H / 2);
    F.hand('supervisor', { id: 'd-20260101-000000010-supervisor', ...explain(5), signals: [KEY('b-10-malformed')] }, H / 2);
    fs.appendFileSync(month(0), `${JSON.stringify({ v: 1, op: 'new', ...act, id: 'a-20260101-000000011-supervisor', at: 'soon', by: 'supervisor', signals: [KEY('b-11-no-time')] })}\n`);
    F.hand('supervisor', { id: 'a-20260101-000000012-supervisor', ...act, signals: [KEY('b-12-future')] }, -48 * H, path.basename(month(0)));
    F.hand('supervisor', { id: 'd-20260101-000000013-supervisor', ...judged(['wait: no class fits']), signals: [KEY('b-13-route-list')] }, H / 2);
    const why = ['2 rejected final reviews'];
    assert.deepEqual(misRated(), Object.fromEntries(['b-02-undone', 'b-07-ask', 'b-09-unapproved', 'b-10-malformed', 'b-11-no-time', 'b-12-future', 'b-13-route-list'].map((id) => [id, why])));
  } finally { F.done(); }
});
