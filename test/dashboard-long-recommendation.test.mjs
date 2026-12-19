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

// The fixture, and one cleanup for it: every dashboard the test started is stopped (it and what it runs
// write into the fixture, its tmux folder among it, until they are gone), and only then is the fixture
// removed. Hooks run in the order they are registered and a failing one skips those after it, so a
// removal registered before a stop would leave the dashboard running and the file waiting out its watchdog.
function fixture(t, name) {
  const F = threadsFixture(name);
  const stops = [];
  t.after(async () => {
    for (const stop of stops.splice(0).reverse()) await stop();
    F.done();
  });
  // a dashboard on the fixture, stopped before the fixture is removed
  const start = (args) => { const d = startDashboard(F.old, F.env({}), args); stops.push(() => d.stop()); return d; };
  return { F, start };
}

test('the owner presses a recommendation of 400+ characters on the dashboard, and the answer records that pick', async (t) => {
  const { F, start } = fixture(t, 'long-rec');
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
  const d = start(['--port', String(port)]);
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
  // and the action refuses a label past 4000 characters itself, before the command reads the question
  const huge = await post({ id: Qx, answer: '', choice: 'x'.repeat(4001) });
  assert.equal(huge.status, 400);
  assert.deepEqual(await huge.json(), { error: 'missing or invalid fields: choice' }, 'refused by the action, not the command, naming the field');
  assert.equal(answerLine(Qx), undefined, `${Qx} stays unanswered`);
  // a rule the action can't take refuses the answer: never the answer saved without the rule the owner ticked
  const longRule = await post({ id: Qx, answer: '', choice: rec, rule: 'r'.repeat(601) });
  assert.equal(longRule.status, 400);
  assert.equal(answerLine(Qx), undefined, `${Qx} stays unanswered, with no rule lost`);
});

// The real bound: the answer line holds a pick twice and is at most 4096 bytes, so ask takes a recommendation drawn as
// a choice only when its pick fits with a 1000-byte note and a 600-byte rule. At that bound, in ASCII and in
// multibyte text, the owner's press with such a note and rule is recorded; one byte over, ask refuses it; and a note
// past the room left is kept whole beside the pick, in parts.
test('any recommendation ask takes can be picked with a note: the bound, in ASCII and multibyte text, and a note past it', async (t) => {
  const { F, start } = fixture(t, 'long-rec-bound');
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.at.localeCompare(b.at));
  const answerLine = (q) => lines().filter((l) => l.id === q && l.op === 'set' && l.by === 'owner' && l.answer !== undefined).pop();
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  let n = 3;
  const ask = (rec) => F.run(F.old, ['ask', '--question', TEXTS[n++], '--choices', YN, '--recommendation', rec, ...RATE], SUP);
  const sentence = 'Move the invoices to the new ledger after the audit closes, and keep the old ledger readable for a year. ';
  const ascii = (bytes) => sentence.repeat(Math.ceil(bytes / sentence.length)).slice(0, bytes).trimEnd().padEnd(bytes, '.');
  // the bound, as ask says it
  const over = ask(ascii(5000));
  assert.notEqual(over.status, 0, 'a 5000-byte recommendation is refused');
  const max = Number(/keep it to (\d+) bytes or less/.exec(`${over.err}\n${over.out}`)?.[1]);
  assert.ok(max > 900 && max < 1300, `the bound: ${max} bytes (${over.err})`);
  // one byte over: refused, in ASCII and in multibyte text
  assert.notEqual(ask(ascii(max + 1)).status, 0, `${max + 1} ASCII bytes refused`);
  assert.notEqual(ask('漢'.repeat(Math.floor(max / 3) + 1)).status, 0, 'one CJK character over refused');

  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = start(['--port', String(port)]);
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (body) => fetch(`${B}/api/answer`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  const picks = async (rec, note, rule) => {
    const r = ask(rec);
    assert.equal(r.status, 0, r.err);
    const q = firstId(r.out);
    const res = await post({ id: q, answer: note, choice: rec, rule, seen: view(q).hash });
    assert.equal(res.status, 200, await res.clone().text());
    assert.deepEqual([answerLine(q).choice, answerLine(q).answer, answerLine(q).standing_rule], [rec, `${rec} — ${note}`, rule]);
    assert.deepEqual([view(q).matched, view(q).agreed_by_owner], [true, true], 'the owner picking the recommendation');
  };
  // at the bound, with a 1000-byte note and a 600-byte rule
  await picks(ascii(max), 'n'.repeat(1000), 'r'.repeat(600));
  // multibyte: three bytes a character, the note and rule too
  await picks('漢'.repeat(Math.floor(max / 3)), '語'.repeat(333), '則'.repeat(200));

  // a note past the room the line has left is kept whole beside the pick, in parts (long owner answers): never refused
  const r = ask(ascii(max));
  const Q = firstId(r.out);
  const long = await post({ id: Q, answer: 'n'.repeat(2500), choice: ascii(max), seen: view(Q).hash });
  assert.equal(long.status, 200, await long.clone().text());
  assert.deepEqual([view(Q).answer, view(Q).label, view(Q).matched], [`${ascii(max)} — ${'n'.repeat(2500)}`, ascii(max), true]);
});
