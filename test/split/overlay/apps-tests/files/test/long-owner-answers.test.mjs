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
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { firstId, RATE, SUP, TEXTS, YN } from './lib/answer-words-fixture.mjs';
import { cleanup } from './lib/dashboard-page.mjs';
import { freePort, kit, startDashboard, threadsFixture, until } from './lib/kit.mjs';
import { kitDecl } from './lib/kit-code.mjs';
import { kitEntry } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
  // last registered, first run: the dashboard is stopped before the fixture it writes into is removed
  const later = cleanup(t);
  later(() => F.done());
  fs.mkdirSync(path.join(F.old, 'docs/devteam/project'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'docs/devteam/project/strategy.md'), '# Strategy\n');
  const from = F.goal.split('\n')[0].trim();
  let n = 0;
  // an open question in strategy-change with no choices, as the owner's report had it (asked as a clarification: one
  // asked as an owner-decision there now needs a recommendation)
  const askOpen = () => firstId(F.sup(['ask', '--class', 'strategy-change', '--kind', 'clarification', '--from', from, '--links', JSON.stringify([{ title: 'The strategy', path: 'docs/devteam/project/strategy.md', ref: 'main' }]), '--question', TEXTS[n++], ...RATE]));
  const askYN = () => firstId(F.sup(['ask', '--question', TEXTS[n++], '--choices', YN, ...RATE]));
  const view = (q) => JSON.parse(F.owner(['questions', '--id', q, '--json']))[0];
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean));
  return { F, later, askOpen, askYN, view, lines };
}

async function dashboard(later, F) {
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  later(() => d.stop());
  await until(() => new RegExp(`dashboard on http://127\\.0\\.0\\.1:${port}\\b`).test(d.out()), 'the dashboard');
  const post = (action, body) => fetch(`${B}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: B, 'sec-fetch-site': 'same-origin' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { B, post };
}

test('a 5,000- and a 20,000-character answer on a no-choice question are kept whole, and every reader sees them whole', async (t) => {
  const { F, later, askOpen, view, lines } = setup(t, 'long-answers');
  const { B, post } = await dashboard(later, F);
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
  const { F, later, askYN, view } = setup(t, 'long-answers-read');
  const { post } = await dashboard(later, F);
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
  const { F, later, view } = setup(t, 'long-answers-goal');
  const { post } = await dashboard(later, F);
  const { goal, question } = F.approval();
  const notes = wordsOf(20000, 'heronbasket');
  const r = await post('goal-decide', { id: goal, verdict: 'refine', notes });
  assert.equal(r.status, 200, await r.clone().text());
  const g = JSON.parse(F.owner(['goal', 'show', goal, '--json']));
  assert.equal((g.goal ?? g).decision?.notes, notes.trim(), "the goal's decision holds the whole notes");
  assert.equal(view(question).answer, `Refine — ${notes.trim()}`, 'and the approval question its whole answer');
});

test("where a limit still applies, the owner reads what to shorten and by how much; a missing part shows the start", async (t) => {
  const { F, later, askOpen, askYN, view, lines } = setup(t, 'long-answers-limits');
  const { post } = await dashboard(later, F);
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
  const file = fs.readdirSync(F.logDir).find((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').includes('"words_part"'));
  const kept = cliRead(fs.readFileSync, fs, path.join(F.logDir, file), 'utf8').split('\n').filter((l) => !(l.includes(`"id":"${P}"`) && l.includes('"n":2,')));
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
  const { F, later, askOpen, view } = setup(t, 'long-answers-cjk');
  const port = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const d = startDashboard(F.old, F.env({}), ['--port', String(port)]);
  later(() => d.stop());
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

// A box's claim link carries its token after the fragment (/auth/claim#<token>); the log keeps the link's shape and
// never the token (redactClaimLinks). Long words are redacted whole before they are hashed and cut into parts: a link
// across a part boundary would otherwise match in neither part and be written whole, and one inside a part would be
// redacted after the hash, so the joined parts would no longer match it and every reader would fall back to the
// start. The token here is an obvious fake.
const FAKE = 'FAKE-NOT-A-SECRET-test-token-0123456789-abcdef';
const FAKE_PIECES = ['FAKE-NOT-A', 'SECRET-test', 'token-0123', '456789-abcdef'];
const LINK = 'https://box.example/auth/claim#';
// n characters of plain letters, a claim link whose cut (in the unredacted words, 2,400 bytes a part) falls cutAt
// characters after its "#" (0: between "#" and the token), then more words and a tail word
const withLink = (cutAt, tail, n = 9000) => {
  const head = 'a'.repeat(2400 - LINK.length - cutAt);
  return `${head}${LINK}${FAKE} ${wordsOf(n - head.length - LINK.length - FAKE.length - 1, tail)}`;
};

test('a claim link in long words never leaves its token in the log or any reader, and the words stay whole', async (t) => {
  const { F, later, askOpen, view, lines } = setup(t, 'long-answers-claim');
  const { B } = await dashboard(later, F);
  const noToken = (s, where) => { for (const p of FAKE_PIECES) assert.ok(!s.includes(p), `${where}: holds the token's "${p}"`); };
  const cases = [
    ['across a part boundary, cut right after "#"', withLink(0, 'plovercairn'), 'plovercairn'],
    ['across a part boundary, cut inside the token', withLink(12, 'avocetcrag'), 'avocetcrag'],
    ['inside one part', `${'a'.repeat(300)} ${LINK}${FAKE} ${wordsOf(8000, 'godwitfen')}`, 'godwitfen'],
    // a query holding %23 before the fragment: one pass of the rule leaves "?x%23y#…", which a second pass still
    // matches; the words are redacted to the rule's fixed point, so appendLog's pass changes no part
    ['inside one part, a query with %23', `${'a'.repeat(300)} https://box.example/auth/claim?x%23y#${FAKE} ${wordsOf(8000, 'stintmarsh')}`, 'stintmarsh', ['?x%23y#' + FAKE, '?x%23……']],
  ];
  for (const [what, words, tail, [from, to] = [FAKE, '…']] of cases) {
    const Q = askOpen();
    const r = F.run(F.old, ['answer', Q, '--words-stdin'], {}, words);
    assert.equal(r.status, 0, `${what}: ${r.err}`);
    const v = view(Q);
    // the whole words, the token gone and nothing else: the parts joined match the stored hash
    assert.ok(v.answer.includes(tail) && !v.answer.endsWith('…'), `${what}: the answer reads whole, not its start (${v.answer.length} characters)`);
    assert.equal(v.answer, words.trim().replace(from, to), `${what}: the answer is the words with only the token gone`);
    noToken(v.answer, `${what}: questions --json`);
    noToken(F.owner(['questions', '--id', Q]), `${what}: questions`);
    noToken(F.owner(['search', tail, '--type', 'question']), `${what}: search`);
    const raw = lines();
    noToken(raw.join('\n'), `${what}: the raw log`);
    const mine = raw.map((l) => JSON.parse(l)).filter((l) => l.id === Q && l.by === 'owner');
    assert.ok(mine.find((l) => l.answer !== undefined)?.words_whole?.parts > 1, `${what}: kept in parts`);
  }
  // a goal's decision notes and a restore's notes, the link across a boundary
  const { goal, question } = F.approval();
  const notes = withLink(0, 'curlewbank');
  const d = F.run(F.old, ['goal', 'decide', goal, 'refine', '--words-stdin'], {}, notes);
  assert.equal(d.status, 0, d.err);
  const shown = () => (({ goal: g, ...o }) => g ?? o)(JSON.parse(F.owner(['goal', 'show', goal, '--json'])));
  assert.ok(shown().decision.notes.includes('curlewbank'), "the goal's notes read whole");
  noToken(JSON.stringify(shown()), 'goal show');
  noToken(view(question).answer, "the approval's answer");
  noToken(lines().join('\n'), 'the raw log, after the notes');
  await until(async () => (await (await fetch(`${B}/api/data`)).text()).includes('curlewbank'), "the dashboard's data with the end of the notes");
  noToken(await (await fetch(`${B}/api/data`)).text(), "the dashboard's data");
});

// goal decide restore keeps notes of any length the way the other verdicts do; a later short decision leaves no
// stale words_whole on the goal (a question's answer, once given, is not given again: answer refuses)
test('restore keeps long notes whole; a short decision after long notes leaves no words_whole behind', (t) => {
  const { F } = setup(t, 'long-answers-restore');
  const { goal } = F.approval();
  const shown = () => (({ goal: g, ...o }) => g ?? o)(JSON.parse(F.owner(['goal', 'show', goal, '--json'])));
  const long = wordsOf(9000, 'whimbrelshore');
  F.run(F.old, ['goal', 'decide', goal, 'refine', '--words-stdin'], {}, long);
  assert.ok(shown().words_whole, 'the long notes are named on the goal');
  F.owner(['goal', 'decide', goal, 'let-go', '--notes', 'not now']);
  assert.equal(shown().words_whole, undefined, 'a short decision after long notes clears words_whole');
  const r = F.run(F.old, ['goal', 'decide', goal, 'restore', '--words-stdin'], {}, long);
  assert.equal(r.status, 0, `restore with 9,000 characters of notes: ${r.err}`);
  assert.equal(shown().decision.notes, long.trim(), "restore's notes are kept whole");
  assert.equal(shown().decision.verdict, 'restore');
});

test('--notes with --words-stdin, and --words-stdin=<value>, are refused and save nothing', (t) => {
  const { F, askOpen, view } = setup(t, 'long-answers-refusals');
  const { goal } = F.approval();
  const g = F.run(F.old, ['goal', 'decide', goal, 'refine', '--notes', 'typed', '--words-stdin'], {}, 'and piped');
  assert.notEqual(g.status, 0);
  assert.match(g.err, /goal decide: --notes or --words-stdin, not both/);
  assert.equal((({ goal: x, ...o }) => x ?? o)(JSON.parse(F.owner(['goal', 'show', goal, '--json']))).decision, undefined, 'nothing was saved');
  const Q = askOpen();
  const a = F.run(F.old, ['answer', Q, '--words-stdin=yes please'], {}, 'piped');
  assert.notEqual(a.status, 0);
  assert.match(a.err, /--words-stdin takes no value: the words come on stdin/);
  assert.equal(view(Q).status, 'open', 'nothing was saved');
});

// runOwnerAction's spawn guard on its own: a child that can't start (here a real E2BIG, one argument over Linux's
// 128 KiB, and a real ERR_INVALID_ARG_VALUE, a NUL in an argument) resolves as that action's failure, never a throw
// out of the dashboard's request. The function is taken from the kit's source and run with the real spawn; it names the kit's
// command by its own file at the source, and by ENTRY in the package.
test("runOwnerAction: a child that can't start is the action's failure, nothing thrown", async () => {
  const fn = kitDecl(kit, 'runOwnerAction').text.replaceAll('import.meta.url', 'selfUrl');
  const entry = path.basename(kitEntry(kit)) === 'cli.mjs' ? { ENTRY: '/nowhere/cli.mjs' } : {};
  const run = vm.runInNewContext(`${fn}\nrunOwnerAction`, { spawn, trackChild: (c) => c, fileURLToPath, selfUrl: 'file:///nowhere/devteam.mjs', ...entry, process, mainRoot: process.cwd(), Promise, setTimeout, clearTimeout, JSON });
  for (const [what, args, code] of [['an argument over 128 KiB', ['answer', 'q-1', '--', 'x'.repeat(200000)], 'E2BIG'], ['a NUL in an argument', ['answer', 'q-1', '--', 'a\0b'], 'ERR_INVALID_ARG_VALUE']]) {
    const r = await run(args, { env: {} });
    assert.deepEqual([r.ok, r.code], [false, 1], `${what}: the action failed`);
    assert.equal(r.stderr, `devteam: answer q-1 could not start (${code}); nothing was saved`, what);
  }
});

// A claim link with "%23" nested in its query takes one more pass of the rule for each one (?a%23b#<token> takes two),
// and each pass rescans the whole text: crafted text could run for minutes in a dashboard child with no timeout. The
// passes are bounded at eight, as resolveQuestionThreads' are; text still changing after them is refused at once, in
// the owner's terms, and nothing is saved. One within the bound is kept whole.
test('long words whose claim link needs more than eight passes are refused at once and save nothing; fewer are kept', (t) => {
  const { F, askOpen, view, lines } = setup(t, 'long-answers-claim-cap');
  const nested = (k) => `https://box.example/auth/claim?${Array.from({ length: k }, (_, i) => `s${i}`).join('%23')}#${FAKE}`;
  const Q = askOpen();
  const t0 = Date.now();
  const r = F.run(F.old, ['answer', Q, '--words-stdin'], {}, `${nested(12)} ${wordsOf(9000, 'snipebrook')}`);
  const took = Date.now() - t0;
  assert.notEqual(r.status, 0, 'refused');
  assert.match(r.err, /claim link .*more encoded # signs.*nothing was saved/);
  for (const p of FAKE_PIECES) assert.ok(!r.err.includes(p), `the refusal holds the token's "${p}"`);
  assert.ok(took < 60000, `refused in ${took} ms`);
  assert.equal(view(Q).status, 'open', 'nothing was saved');
  assert.ok(!lines().map((l) => JSON.parse(l)).some((l) => l.id === Q && l.by === 'owner'), 'no part and no answer line was written');
  // five segments: five passes, within the bound
  const K = askOpen();
  const ok = F.run(F.old, ['answer', K, '--words-stdin'], {}, `${nested(5)} ${wordsOf(9000, 'ruffpool')}`);
  assert.equal(ok.status, 0, ok.err);
  assert.ok(view(K).answer.includes('ruffpool') && !view(K).answer.includes(FAKE_PIECES[0]), 'kept whole, the token gone');
});

// Everything on the line is redacted before it is sized, not the words alone: a standing rule's claim links
// (/auth/claim#a, two bytes longer as /auth/claim#…) once made appendLog refuse the answer line after its parts were
// written, while the owner read that nothing was saved.
test("a standing rule with claim links beside long words is sized as it is written, and the answer is kept whole", (t) => {
  const { F, askOpen, view, lines } = setup(t, 'long-answers-rule-links');
  const Q = askOpen();
  const rule = Array.from({ length: 40 }, () => '/auth/claim#a').join(' ');
  const words = wordsOf(9000, 'sanderlingbay');
  const r = F.run(F.old, ['answer', Q, '--rule', rule, '--words-stdin'], {}, words);
  assert.equal(r.status, 0, r.err);
  assert.equal(view(Q).answer, words.trim(), 'the answer reads whole');
  const raw = lines();
  for (const l of raw) assert.ok(Buffer.byteLength(l) + 1 <= 4096, `a line of ${Buffer.byteLength(l)} bytes`);
  const ans = raw.map((l) => JSON.parse(l)).find((l) => l.id === Q && l.by === 'owner' && l.answer !== undefined);
  assert.equal(ans.standing_rule, rule.replaceAll('#a', '#…'), 'the rule as written, redacted');
});

// The fold's two guards on parts: a part whose text no longer hashes to what the line names is never shown as the
// answer (the start is), and parts change nothing on the record themselves.
test('a tampered part shows the start, never its text; part lines never appear on the folded record', (t) => {
  const { F, askOpen, view, lines } = setup(t, 'long-answers-tamper');
  const Q = askOpen();
  const words = wordsOf(9000, 'dunlinreach');
  const r = F.run(F.old, ['answer', Q, '--words-stdin'], {}, words);
  assert.equal(r.status, 0, r.err);
  assert.equal(view(Q).answer, words.trim());
  assert.equal(view(Q).words_part, undefined, 'questions --json carries no words_part');
  const { goal } = F.approval();
  const g = F.run(F.old, ['goal', 'decide', goal, 'refine', '--words-stdin'], {}, wordsOf(9000, 'tattlerspit'));
  assert.equal(g.status, 0, g.err);
  const shown = (({ goal: x, ...o }) => x ?? o)(JSON.parse(F.owner(['goal', 'show', goal, '--json'])));
  assert.ok(shown.decision.notes.includes('tattlerspit'));
  assert.equal(shown.words_part, undefined, 'goal show carries no words_part');
  assert.ok(lines().some((l) => l.includes(`"id":"${Q}"`) && l.includes('"words_part"')), 'the parts are in the log');
  // one letter of the second part changed, the same bytes: its text no longer hashes to the line's sha256
  const file = fs.readdirSync(F.logDir).find((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').includes(`"id":"${Q}"`));
  const text = cliRead(fs.readFileSync, fs, path.join(F.logDir, file), 'utf8').split('\n');
  const at = text.findIndex((l) => l.includes(`"id":"${Q}"`) && l.includes('"n":2,'));
  assert.ok(at >= 0 && text[at].includes('craft'), 'the second part holds "craft"');
  text[at] = text[at].replace('craft', 'grift');
  fs.writeFileSync(path.join(F.logDir, file), text.join('\n'));
  const v = view(Q);
  assert.equal(v.status, 'answered');
  assert.ok(v.answer.endsWith('…') && !v.answer.includes('grift') && !v.answer.includes('dunlinreach') && words.startsWith(v.answer.slice(0, -1).trimEnd()), 'the start of the words, never the changed part');
});

// The card's count counts what its press's length check counts (qSentWords, shared by both): on an owner-action,
// "<pick> — <note>", so it can't read under the limit while Send is refused. Taken from the dashboard app's built lib
// (lib/question-detail.ts, wired as words' wire wires it) and run with a stand-in page.
const LIB = new URL('../apps/dashboard/lib-dist/', import.meta.url);
// with no lib-dist/, the case skips locally; under CI it fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
test("the answer box's count counts what the press checks: an owner-action's pick and note together", { skip: UNBUILT && !process.env.CI ? UNBUILT : false }, async () => {
  const BOOT = cliRead(fs.readFileSync, fs, new URL('../apps/dashboard/src/views/data/boot.ts', import.meta.url), 'utf8');
  assert.match(BOOT, /const sentWords = qSentWords\(qv, note, picked, goalId\);/, "Answer's check counts with qSentWords");
  const { qCount, qSentWords, wireQuestionDetail } = await import(new URL('lib/question-detail.js', LIB).href);
  const radios = [];
  const ctx = { drafts: {}, picks: {}, DATA: { questions: [] } };
  const was = { document: globalThis.document, CSS: globalThis.CSS };
  globalThis.document = { querySelectorAll: (sel) => (sel.startsWith('input[data-pick=') ? radios : []) };
  globalThis.CSS = { escape: (s) => s };
  try {
    wireQuestionDetail({
      choicesOf: (q) => (q.kind === 'owner-action' ? [{ label: 'Done' }, { label: 'Can’t right now' }] : q.choices ?? []),
      shell: { DATA: ctx.DATA, drafts: ctx.drafts }, wordsState: { picks: ctx.picks },
    });
    ctx.DATA.questions.push({ id: 'q-oa', kind: 'owner-action' }, { id: 'q-yn', kind: 'clarification', choices: [{ label: 'Yes' }, { label: 'No' }] }, { id: 'q-g', kind: 'goal-approval', goal: 'g-1' });
    const note = 'n'.repeat(49995);
    for (const id of ['q-oa', 'q-yn', 'q-g']) ctx.drafts[id] = note;
    radios.push({ value: 'Done', checked: true });
    // Done — <49,995>: 50,002 characters, past the limit, as Send's check counts
    assert.equal(qSentWords(ctx.DATA.questions[0], note, 'Done', '').length, 50002);
    assert.deepEqual({ ...qCount('q-oa') }, { text: '50,002 / 50,000 characters', over: true }, "an owner-action counts its pick and note");
    // words apart from their pick, and a goal's notes: the note alone
    assert.equal(qCount('q-yn').over, false);
    assert.equal(qCount('q-g').over, false);
    // "Something else" is no pick
    radios[0].value = '__other';
    assert.equal(qCount('q-oa').over, false);
  } finally {
    globalThis.document = was.document;
    globalThis.CSS = was.CSS;
  }
});
