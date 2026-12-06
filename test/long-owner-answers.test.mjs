// An owner's answer is never refused for its length (long owner answers). One log line holds at most 4,096 bytes, so
// words that won't fit go whole into parts on the question's record (words_part lines), written before the answer
// line, which holds their start and words_whole; the fold puts the whole words back. Every reader sees them whole:
// questions (JSON and text), questionView's reading (answer --read --cite from the end of the words), search, the
// dashboard's data, and a goal's decision notes. Where a limit still applies, the dashboard's answer route says in the
// owner's terms what to shorten and by how much, never "missing or invalid fields" or a dropped connection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { firstId, RATE, SUP, TEXTS, YN } from './lib/answer-words-fixture.mjs';
import { freePort, startDashboard, threadsFixture, until } from './lib/kit.mjs';

// The owner's words, n characters: sentences with quotation marks, line breaks, an apostrophe, a backslash and
// letters outside plain English, ending in a word found nowhere else (tail), so a reader that kept only the start
// can't show it.
const wordsOf = (n, tail) => {
  const s = 'Our north star is "customers who come back" — for every business, every year.\nWe value craft, candour and the café\'s C:\\ habits. ';
  const body = s.repeat(Math.ceil(n / s.length)).slice(0, n - tail.length - 1);
  return `${body} ${tail}`;
};

function setup(t, name) {
  const F = threadsFixture(name);
  t.after(() => F.done());
  fs.mkdirSync(path.join(F.old, 'docs/devteam/project'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'docs/devteam/project/strategy.md'), '# Strategy\n');
  const from = F.goal.split('\n')[0].trim();
  let n = 0;
  // an open question in strategy-change with no choices, as the owner's report had it (asked as a clarification: one
  // asked as an owner-decision there now needs a recommendation)
  const askOpen = () => firstId(F.sup(['ask', '--class', 'strategy-change', '--kind', 'clarification', '--from', from, '--links', JSON.stringify([{ title: 'The strategy', path: 'docs/devteam/project/strategy.md', ref: 'main' }]), '--question', TEXTS[n++], ...RATE]));
  const askYN = () => firstId(F.sup(['ask', '--question', TEXTS[n++], '--choices', YN, ...RATE]));
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean));
  return { F, askOpen, askYN, view, lines };
}

async function dashboard(t, F) {
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  t.after(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (action, body) => fetch(`${B}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { B, post };
}

test('a 5,000- and a 20,000-character answer on a no-choice question are kept whole, and every reader sees them whole', async (t) => {
  const { F, askOpen, view, lines } = setup(t, 'long-answers');
  const { B, post } = await dashboard(t, F);
  for (const [n, tail] of [[5000, 'zanzibarquill'], [20000, 'oxbowlantern']]) {
    const Q = askOpen();
    const words = wordsOf(n, tail);
    assert.equal(words.length, n);
    // the body the card's Answer sends for a question with no choices: the words as typed, no choice key
    const r = await post('answer', { id: Q, answer: words, seen: view(Q).hash });
    assert.equal(r.status, 200, `${n} characters: ${await r.clone().text()}`);
    const v = view(Q);
    assert.equal(v.status, 'answered');
    assert.equal(v.answer, words.trim(), `${n} characters: questions --json holds the whole answer`);
    assert.ok(F.owner(['questions', '--id', Q]).includes(tail), `${n} characters: questions prints the whole answer`);
    // the log: every line within 4,096 bytes, the answer line naming its parts, the parts there
    const raw = lines();
    for (const l of raw) assert.ok(Buffer.byteLength(l) + 1 <= 4096, `a line of ${Buffer.byteLength(l)} bytes`);
    const mine = raw.map((l) => JSON.parse(l)).filter((l) => l.id === Q && l.by === 'owner');
    const ans = mine.find((l) => l.answer !== undefined);
    assert.ok(ans.words_whole && ans.words_whole.field === 'answer' && ans.words_whole.parts > 1, `${n} characters: the answer line names its parts`);
    assert.ok(ans.answer.endsWith('…') && words.startsWith(ans.answer.slice(0, -1).trimEnd()), 'the line holds the start of the words');
    assert.equal(mine.filter((l) => l.words_part).length, ans.words_whole.parts);
    // search finds a word only the end of the answer has
    assert.ok(F.owner(['search', tail, '--type', 'question']).includes(Q), `${n} characters: search finds the end of the answer`);
    // the dashboard's data carries it whole, once a build after the answer is read
    await until(async () => (await (await fetch(`${B}/api/data`)).text()).includes(tail), `${n} characters: the dashboard's data with the end of the answer`);
  }
  const check = F.run(F.old, ['log-check']);
  assert.equal(check.status, 0, `log-check: ${check.err}\n${check.out}`);
});

test('words alone and a pick with a long note are kept whole, and the supervisor reads and cites from their end', async (t) => {
  const { F, askYN, view } = setup(t, 'long-answers-read');
  const { post } = await dashboard(t, F);
  // words alone, 20,000 characters: the reading cites the last sentence
  const Q = askYN();
  const words = wordsOf(20000, 'so yes, go ahead with it');
  const r = await post('answer', { id: Q, answer: words, choice: null, seen: view(Q).hash });
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual([view(Q).in_words, view(Q).answer], [true, words.trim()]);
  F.sup(['answer', Q, '--read', 'Yes', '--cite', 'so yes, go ahead with it', '--class', view(Q).class ?? view(Q).kind]);
  assert.equal(view(Q).label, 'Yes', 'the reading of the end of the words counts');
  // a pick with a 5,000-character note: the answer is "<label> — <note>", whole
  const P = askYN();
  const note = wordsOf(5000, 'pelicanmarsh');
  const rp = await post('answer', { id: P, answer: note, choice: 'No', seen: view(P).hash });
  assert.equal(rp.status, 200, await rp.clone().text());
  assert.deepEqual([view(P).answer, view(P).label], [`No — ${note.trim()}`, 'No']);
  // the terminal's own answer is kept whole too
  const C = askYN();
  F.owner(['answer', C, '--', words]);
  assert.equal(view(C).answer, words.trim());
});

test("a goal's 20,000-character decision notes are kept whole on the goal and on its approval's answer", async (t) => {
  const { F, view } = setup(t, 'long-answers-goal');
  const { post } = await dashboard(t, F);
  const { goal, question } = F.approval();
  const notes = wordsOf(20000, 'heronbasket');
  const r = await post('goal-decide', { id: goal, verdict: 'refine', notes });
  assert.equal(r.status, 200, await r.clone().text());
  const g = JSON.parse(F.owner(['goal', 'show', goal, '--json']));
  assert.equal((g.goal ?? g).decision?.notes, notes.trim(), "the goal's decision holds the whole notes");
  assert.equal(view(question).answer, `Refine — ${notes.trim()}`, 'and the approval question its whole answer');
});

test("where a limit still applies, the owner reads what to shorten and by how much; a missing part shows the start", async (t) => {
  const { F, askOpen, askYN, view, lines } = setup(t, 'long-answers-limits');
  const { post } = await dashboard(t, F);
  const Q = askOpen();
  const plain = async (res, re, what) => {
    const body = await res.text();
    assert.notEqual(res.status, 200, `${what}: refused`);
    assert.doesNotMatch(body, /missing or invalid fields|log line|put detail in a file/, `${what}: no message meant for an agent`);
    assert.match(JSON.parse(body).error, re, what);
  };
  // past the 50,000 characters an answer holds: by how much, and the text still in the box
  await plain(await post('answer', { id: Q, answer: 'a'.repeat(50001), seen: view(Q).hash }), /That answer is 50,001 characters.*shorten it by 1 character\b.*still in the box/, 'an answer of 50,001 characters');
  // a standing rule past 600
  await plain(await post('answer', { id: Q, answer: 'yes', rule: 'r'.repeat(601), seen: view(Q).hash }), /A standing rule is 601 characters.*shorten it by 1 character\b/, 'a rule of 601 characters');
  // a body far past what any answer holds is answered, never cut off
  await plain(await post('answer', JSON.stringify({ id: Q, answer: '"'.repeat(400000) })), /too long to send.*50,000 characters.*still in the box/, 'a body over the cap');
  assert.equal(view(Q).status, 'open', 'nothing was saved');
  // a thread message past what a turn holds
  const tid = F.owner(['thread', 'new', 'a first word']).match(/t-\d{8}-\d{9}-owner/)[0];
  await plain(await post('thread-say', { id: tid, text: 'x'.repeat(2100) }), /That message is 2,100 bytes.*shorten it by 100 bytes/, 'a turn of 2,100 bytes');
  await plain(await post('thread-say', { id: tid, text: '"'.repeat(1950) }), /too many quotation marks, line breaks or backslashes.*shorten it by about 100/, 'a turn of 1,950 quotation marks');
  // the terminal: past 200,000 bytes, said in the same terms
  const big = F.run(F.old, ['answer', Q, '--', 'b'.repeat(200001)], {});
  assert.notEqual(big.status, 0);
  assert.match(big.err, /too long to keep: 200,001 bytes.*Shorten it by about 1 character\b/);
  // a part gone from the log: the answer reads as its start, cut, and nothing breaks
  const P = askYN();
  const words = wordsOf(9000, 'kestrelmoor');
  F.owner(['answer', P, '--', words]);
  const file = fs.readdirSync(F.logDir).find((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').includes('"words_part"'));
  const kept = fs.readFileSync(path.join(F.logDir, file), 'utf8').split('\n').filter((l) => !(l.includes(`"id":"${P}"`) && l.includes('"n":2,')));
  fs.writeFileSync(path.join(F.logDir, file), kept.join('\n'));
  const v = view(P);
  assert.equal(v.status, 'answered');
  assert.ok(v.answer.endsWith('…') && !v.answer.includes('kestrelmoor') && words.startsWith(v.answer.slice(0, -1).trimEnd()), 'the start of the words, cut');
  assert.ok(lines().length > 0);
});

// The words go to the answer's own process on its stdin (--words-stdin), never as one argument: Linux refuses an
// argument over 128 KiB (E2BIG), which a spawn throws, and that once ended the whole dashboard. 45,000 characters of
// Chinese is 135,000 bytes, under the 50,000 characters the page allows. Through the real dashboard and its real
// child process (runOwnerAction's spawn), not the test runner's file-passing helper.
test('a 45,000-character Chinese answer and goal notes are saved through the real dashboard, and it stays up', async (t) => {
  const { F, askOpen, view } = setup(t, 'long-answers-cjk');
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  t.after(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (action, body) => fetch(`${B}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  const up = async (what) => {
    const h = await fetch(`${B}/api/hello`).catch((e) => ({ status: `down (${e.message})` }));
    assert.equal(h.status, 200, `${what}: the dashboard still answers`);
    assert.doesNotMatch(d.out(), /dashboard crashed|E2BIG/, `${what}: the dashboard did not crash`);
  };
  const Q = askOpen();
  const words = `${'漢'.repeat(44990)} 结尾的话鹭鸶`;
  assert.ok(words.length <= 50000 && Buffer.byteLength(words) > 131072, 'over one argument, within what the page allows');
  const r = await post('answer', { id: Q, answer: words, seen: view(Q).hash });
  assert.equal(r.status, 200, `the answer: ${await r.clone().text()}`);
  assert.equal(view(Q).answer, words, 'the answer is saved whole');
  await up('after the answer');
  const { goal, question } = F.approval();
  const notes = `${'語'.repeat(44990)} 结尾的话白鹭`;
  const rg = await post('goal-decide', { id: goal, verdict: 'refine', notes });
  assert.equal(rg.status, 200, `the notes: ${await rg.clone().text()}`);
  const g = JSON.parse(F.owner(['goal', 'show', goal, '--json']));
  assert.equal((g.goal ?? g).decision?.notes, notes, "the goal's notes are saved whole");
  assert.equal(view(question).answer, `Refine — ${notes}`);
  await up('after the notes');
});

test("--words-stdin takes the words whole; a long answer is one unread line; a long answer from chat says why it can't be kept", (t) => {
  const { F, askOpen, askYN, view } = setup(t, 'long-answers-cli');
  // the dashboard's form: the words on stdin, never an argument
  const Q = askOpen();
  const words = wordsOf(20000, 'curlewharbour');
  const r = F.run(F.old, ['answer', Q, '--words-stdin'], {}, words);
  assert.equal(r.status, 0, r.err);
  assert.equal(view(Q).answer, words.trim());
  assert.match(F.run(F.old, ['answer', askOpen(), 'typed', '--words-stdin'], {}, 'and piped').err, /not as arguments as well/);
  // the supervisor's unread list: one line for the answer, not one per part
  const unread = JSON.parse(F.sup(['unread', '--json'])).unread.filter((u) => u.id === Q);
  assert.equal(unread.length, 1, `one unread line for the answer: ${JSON.stringify(unread.map((u) => u.what))}`);
  // from chat, said repeats the words on the line: the reason is said, and where a long answer is kept
  const C = askYN();
  const said = wordsOf(5000, 'ibisquay');
  const c = F.run(F.old, ['answer', C, said, '--from-chat', '--said', said], SUP);
  assert.notEqual(c.status, 0);
  assert.match(c.err, /could not be answered from chat: the owner's words as said \(\d,\d{3} bytes\) go on the answer's line whole.*on the dashboard or in their own terminal/);
  assert.equal(view(C).status, 'open', 'nothing was saved');
});
