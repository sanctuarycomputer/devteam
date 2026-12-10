// A one-way door the owner answered with another branch than the recommendation: the plan built on
// their answer is approved by carrying it out (act --carries "<their words>"), never by asking again
// (constitution.md §4). Only the owner's own answer, their latest on that door, for the ticket's door,
// quoted verbatim, once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP } from './lib/answer-words-fixture.mjs';
import { line, monoFixture, write } from './lib/kit.mjs';

const YN = JSON.stringify([{ label: 'Yes: only my marked sensors count' }, { label: 'No' }]);
const WORDS = "You should aim to detect this, and I'll tweak if necessary via a shift click; be as intelligent and autonomous as possible";
const QUOTE = 'You should aim to detect this';
// distinct words for each door, so ask's re-ask check never takes one for another
const ASKS = ['Should only you decide which sensors watch production, marking each one?', 'Do checkout alerts page the owner before the on-call engineer?', 'Is the billing database moved to the new region in one cutover?', 'Must exported invoices drop the legacy tax column for good?', 'Will archived workspaces be deleted after the retention window?', 'Can the mobile client stop reading the old session cookie?', 'Does the public API remove the deprecated v1 search endpoint?', 'Should customer uploads move to the cold storage bucket permanently?', 'Is the shared login domain retired once the new one is live?'];

test('a door answer that took another branch is carried out once, with the owner\'s own words; nothing else widens', () => {
  const F = monoFixture('door-carries');
  const { old, g } = F;
  let n = 0;
  try {
    const ticket = (id) => {
      F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'api', kind: 'chore', size: 'S', risk: 'high', serves: [], depends_on: [], touches: ['api/**'], done_when: ['its suite passes in CI'], notes: 'n', one_way_doors: ['which sensors watch production'] })], SUP);
      const w = path.join(old, '.worktrees', id);
      g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/main'], old);
      const tdir = path.join(w, 'docs/devteam/project/tickets', id);
      write(path.join(tdir, 'spec.md'), '# spec\n');
      write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- detect the production sensors and let the owner tweak them\n\n## T1\n\n- a step\n');
      g(['add', '-A'], w);
      g(['commit', '-qm', `${id}: plan`], w);
      g(['push', '-q', 'origin', `ticket/${id}`], w);
      F.ok(old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'spec ok'], SUP);
      return id;
    };
    const ask = (id) => firstId(F.ok(old, ['ask', '--kind', 'one-way-door', '--ticket', id, '--question', ASKS[n++], '--choices', YN, '--recommendation', 'Yes: only my marked sensors count', ...RATE], SUP));
    const no = (q) => F.ok(old, ['answer', q, WORDS, '--choice', 'No']);
    const plan = (id, q, ...more) => F.run(old, ['act', '--class', 'approve-plan', '--approved', q, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', ...more, '--', 'plan ok'], SUP);
    // a line as the kit would have written it agoMs ago (as threadsFixture's hand)
    const logDir = path.join(old, 'docs/devteam/run/log');
    const hand = (by, o, agoMs) => {
      const d = new Date(Date.now() - agoMs);
      const id = o.id ?? `q-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-${by}`;
      fs.appendFileSync(path.join(logDir, `${by}-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    };
    const refused = (r, re, why) => { assert.notEqual(r.status, 0, `${why}: ${r.out}`); assert.match(r.err, re, why); };

    // the real case: the owner said No in their own words; the plan built on it, through its decision
    const A = ticket('api-01-sensors');
    const QA = ask(A);
    no(QA);
    refused(plan(A, QA), /nor a choice it marked "approves".*replan to their answer and carry it out: pass --carries/, 'without --carries, the refusal names the new way');
    refused(plan(A, QA, '--carries', 'You should aim to guess this'), /is not in the owner's answer/, 'a quote not in the answer');
    refused(plan(A, QA, '--carries', 'No'), /20 characters or more/, 'a lone No carries nothing');
    const d = firstId(F.ok(old, ['decide', '--class', 'approve-plan', '--approved', QA, '--refs', A, '--', 'approve the plan built on the owner\'s No'], SUP));
    const act = F.run(old, ['act', '--class', 'approve-plan', '--decision', d, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', `  ${QUOTE}  `, '--', 'plan ok'], SUP);
    assert.equal(act.status, 0, act.err);
    const aid = firstId(act.out);
    assert.match(F.ok(old, ['log', '--id', aid]), new RegExp(`carried out the owner's answer: "${QUOTE}"`), 'log shows the quote');
    assert.equal(JSON.parse(F.ok(old, ['log', '--id', aid, '--json']))[0].carries, QUOTE, 'the act records the quote, trimmed');
    const lc = F.run(old, ['log-check']);
    assert.equal(lc.status, 0, `log-check passes with the carried act: ${lc.out}\n${lc.err}`);
    // (d) one answer, one act
    refused(plan(A, QA, '--carries', QUOTE), new RegExp(`${aid} already carried out ${QA}`), 'a second act on the same answer');

    // (c) through a decision as well: a quote not in the answer
    const B = ticket('api-02-sensors');
    const QB = ask(B);
    no(QB);
    const db = firstId(F.ok(old, ['decide', '--class', 'approve-plan', '--approved', QB, '--refs', B, '--', 'approve'], SUP));
    refused(F.run(old, ['act', '--decision', db, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', 'only my marked sensors count', '--', 'ok'], SUP), /is not in the owner's answer/, 'a decision\'s act quotes the answer too');

    // (b) an answer for another ticket's door never covers this one
    const C = ticket('api-03-sensors');
    refused(plan(C, QB, '--carries', QUOTE), new RegExp(`${QB} was asked for ${B}, not ${C}`), 'an answer to another ticket');

    // (a) only the owner's own answer: one recorded from chat, one to an older wording, a default
    const D = ticket('api-04-sensors');
    const chat = ask(D);
    hand('owner', { type: 'question', op: 'set', id: chat, answer: `No — ${WORDS}`, choice: 'No', channel: 'chat', said: WORDS }, 0);
    refused(plan(D, chat, '--carries', QUOTE), /is not the owner's own answer/, 'an answer recorded from chat');
    const E = ticket('api-05-sensors');
    const old2 = ask(E);
    hand('owner', { type: 'question', op: 'set', id: old2, answer: `No — ${WORDS}`, choice: 'No', question_hash: '0'.repeat(64) }, 0);
    refused(plan(E, old2, '--carries', QUOTE), /not an answered question|not answered by the owner/, 'an answer to an older wording');
    const G = ticket('api-06-sensors');
    const dq = ask(G);
    hand('supervisor', { type: 'question', op: 'set', id: dq, status: 'defaulted' }, 0);
    refused(plan(G, dq, '--carries', QUOTE), /not an answered question|never a default/, 'a default');
    const W = ticket('api-07-sensors');
    const wq = ask(W);
    F.ok(old, ['withdraw', wq, '--reason', 'asked in error, the test withdraws it'], SUP);
    refused(plan(W, wq, '--carries', QUOTE), /not an answered question/, 'a withdrawn question');

    // the owner's latest word on the door counts: a door asked again after the answer
    const H = ticket('api-08-sensors');
    const h1 = ask(H);
    no(h1);
    const qtext = JSON.parse(F.ok(old, ['questions', '--id', h1, '--json']))[0].question;
    hand('supervisor', { type: 'question', kind: 'one-way-door', ticket: H, question: `${qtext} `, recommendation: 'Yes: only my marked sensors count', choices: JSON.parse(YN) }, -1000);
    refused(plan(H, h1, '--carries', QUOTE), /asked again after/, 'a re-asked door');

    // --carries is only for an approve-plan citing a door answer
    refused(F.run(old, ['act', '--class', 'approve-spec', '--refs', H, '--no-selfcheck', 'a test fixture: no worker draft to check', '--carries', QUOTE, '--', 'ok'], SUP), /--carries goes with an approve-plan act/, 'carries on another class');

    // unchanged: an answer that took the recommendation approves with no --carries
    const R = ticket('api-09-sensors');
    const QR = ask(R);
    F.ok(old, ['answer', QR, 'go', '--choice', 'Yes: only my marked sensors count']);
    const r = plan(R, QR);
    assert.equal(r.status, 0, r.err);
    assert.equal(JSON.parse(F.ok(old, ['log', '--id', firstId(r.out), '--json']))[0].carries, undefined, 'nothing carried');
  } finally { F.done(); }
});
