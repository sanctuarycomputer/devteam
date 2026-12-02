// A recommendation longer than a short label is still a choice the owner can press: the card draws it
// as a choice (choicesOf), the press posts it as the pick, and POST /api/answer takes it up to the
// recommendation's own length and the log's question.choice holds it, so the answer is recorded as the
// owner picking the recommendation (the terminal's answer --choice too). A long label the question doesn't offer is still refused by the answer command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP, TEXTS, YN } from './lib/answer-words-fixture.mjs';
import { freePort, startDashboard, threadsFixture, until } from './lib/kit.mjs';

test('the owner presses a recommendation of 400+ characters on the dashboard, and the answer records that pick', async (t) => {
  const F = threadsFixture('long-rec');
  t.after(() => F.done());
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.at.localeCompare(b.at));
  const answerLine = (q) => lines().filter((l) => l.id === q && l.op === 'set' && l.by === 'owner' && l.answer !== undefined).pop();
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];

  const rec = `Define the goal as the checkout funnel converting at least four percent of visitors, measured weekly from the analytics export, ${'with the pricing page, the cart and the payment step all counted as one funnel, and refunds within a week taken out of the count, '.repeat(3)}so the number the goal reads is the one the team already reports.`;
  assert.ok(rec.length > 400 && rec.length <= 4000, `the recommendation is ${rec.length} characters`);
  const Q = firstId(F.sup(['ask', '--question', TEXTS[0], '--choices', YN, '--recommendation', rec, ...RATE]));
  assert.equal(view(Q).labels[0], rec, 'the recommendation is a choice the answer may pick');
  const Qx = firstId(F.sup(['ask', '--question', TEXTS[1], '--choices', YN, '--recommendation', rec, ...RATE]));

  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  t.after(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (body) => fetch(`${B}/api/answer`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });

  // the body the card's press sends for a pick with no note: the words apart (empty), the pick as its label
  const r = await post({ id: Q, answer: '', choice: rec, seen: view(Q).hash });
  assert.equal(r.status, 200, await r.clone().text());
  const a = answerLine(Q);
  assert.ok(a, `${Q} has the owner's answer`);
  assert.deepEqual([a.choice, a.answer, a.channel], [rec, rec, 'dashboard']);
  const v = view(Q);
  assert.deepEqual([v.status, v.matched, v.label, v.in_words, v.agreed_by_owner], ['answered', true, rec, false, true], 'recorded as the owner picking the recommendation');

  // the terminal's pick of it is recorded the same way (answer --choice), the log taking the label whole
  const Qc = firstId(F.sup(['ask', '--question', TEXTS[2], '--choices', YN, '--recommendation', rec, ...RATE]));
  F.owner(['answer', Qc, 'from the terminal', `--choice=${rec}`]);
  assert.deepEqual([answerLine(Qc).choice, answerLine(Qc).answer], [rec, `${rec} — from the terminal`]);
  assert.deepEqual([view(Qc).matched, view(Qc).label], [true, rec]);

  // a long label the question doesn't offer is still no answer
  const other = `${rec} (and something else)`;
  const rx = await post({ id: Qx, answer: '', choice: other });
  assert.notEqual(rx.status, 200, 'a label that is not one of the choices is refused');
  assert.match(await rx.text(), /not one of .*choices/);
  assert.equal(answerLine(Qx), undefined, `${Qx} stays unanswered`);
  // and nothing past the recommendation's own limit reaches the command
  const huge = await post({ id: Qx, answer: '', choice: 'x'.repeat(4001) });
  assert.notEqual(huge.status, 200);
  assert.equal(answerLine(Qx), undefined, `${Qx} stays unanswered`);
});
