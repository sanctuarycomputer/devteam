// kit-722: every owner post with a note can carry files (design question-threads.md, "Files on every post"; owner
// E1 "Paperclip everywhere", q-20261121-005711549). goal decide, a review's verdict (answer --review-result) and
// send-back (answer --decline), knowledge set and correct take --files with kit-171's attachedFiles checks, and keep
// the files on the line each writes: the goal-approval or review question's answer line, the knowledge set line, and
// a top-level files beside corrected on the decision or act set line correct writes. Their dashboard actions pass
// files as /api/answer does, and their boxes on the page get the paperclip.
// The commands and actions run over a real dashboard on a throwaway HOME (attachments-fixture, DEVTEAM_BOX=off, so
// POST /upload is the laptop's route); the boxes in real headless Chrome over a threads fixture.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/posts-carry-files.test.mjs (Node 22: on 18 the Chrome
// tests skip), with a throwaway HOME and every DEVTEAM_* unset.
// kit-1206: split from test/posts-carry-files.test.mjs (whole tests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { laptop, LAPTOP, logLineCount, SUP, upload } from './lib/attachments-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';


const J = JSON.stringify;
const RATE = ['--stake', '1', '--urgency', '1'];
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>Check it</title></head><body><p>Look.</p></body></html>\n';

// What a test does in the laptop's project: commands as the supervisor or the owner, a refusal that writes nothing,
// every log line, a goal up for approval, a review question, and a file dropped through POST /upload (with what the
// log should say of it: the real path, the real size).
function kitOf(L) {
  const sup = (args) => { const r = L.dt(args, SUP); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const own = (args) => { const r = L.dt(args); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const refused = (args, re, env = {}, what = args.join(' ').slice(0, 160)) => {
    const before = logLineCount(L);
    const r = L.dt(args, env);
    assert.notEqual(r.status, 0, `${what}: taken (${r.stdout})`);
    assert.match(r.stderr, re, what);
    assert.equal(logLineCount(L), before, `${what}: nothing written`);
    return r.stderr;
  };
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: L.root, stdio: 'pipe' });
  const lines = () => ['run/log', 'project/log'].flatMap((d) => { const dir = path.join(L.root, 'docs/devteam', d); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; });
  const setsOf = (id) => lines().filter((l) => l.id === id && l.op === 'set');
  const answerOf = (qid) => setsOf(qid).filter((l) => l.answer !== undefined).pop();
  const origin = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0];
  let n = 0;
  // a draft goal, fully defined and read, with milestones, and its goal-approval question (kit.mjs's approval)
  const approval = () => {
    n++;
    const g = sup(['goal', 'add', '--title', `Goal ${n}`, '--outcome', 'admins pay alone', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', 'prices defined', '--priority', String(n), '--from', origin]).split('\n')[0];
    sup(['goal', 'reading', g, '--run']);
    sup(['goal', 'set', g, '--milestones', J([{ title: 'Cards on file', target: 40, by: '2027-01-31', preconditions: [1], tickets: 4 }, { title: 'Self-serve prices', target: 80, preconditions: [2], tickets: 6 }])]);
    const q = sup(['ask', '--kind', 'goal-approval', '--goal', g, '--question', `Approve goal ${n}, built as the design describes?`, '--links', J([{ title: 'The approach', path: 'docs/devteam/project/designs/goal.md', ref: 'main' }])]).split('\n')[0];
    return { g, q };
  };
  // a review question on a page committed to main, and the result its preview would post
  let paged = false;
  const review = (q = 'Does the page look right?') => {
    if (!paged) { fs.mkdirSync(path.join(L.root, 'review'), { recursive: true }); fs.writeFileSync(path.join(L.root, 'review/page.html'), PAGE); git('add', 'review/page.html'); git('commit', '-qm', 'a review page'); paged = true; }
    const qid = sup(['ask', '--kind', 'review', '--question', q, '--ref', 'main', '--page', 'review/page.html', ...RATE]).split('\n')[0];
    const v = JSON.parse(own(['questions', '--id', qid, '--json']))[0];
    return { qid, result: { v: 1, question: qid, review_sha256: v.review.page.sha256 } };
  };
  const drop = async (name = 'Shot 1.png', bytes = crypto.randomBytes(1500)) => {
    const p = await upload(L, name, bytes);
    // the page's size is wrong on purpose: the log says the real one
    return { given: { name, path: p, bytes: 1 }, want: { name, path: fs.realpathSync(p), bytes: bytes.length } };
  };
  return { sup, own, refused, git, lines, setsOf, answerOf, approval, review, drop };
}


// --- done-when 2: the actions --------------------------------------------------------------------------------------
test('posts carry files actions: goal-decide, knowledge, correct and review-answer (verdict and send-back) take files as answer does, and pass them on', LAPTOP, async (t) => {
  const L = await laptop(t);
  const K = kitOf(L);
  const a = await K.drop('Shot 1.png');
  const want = [a.want];
  const ok = async (name, body, what) => { const r = await L.api(name, body); assert.equal(r.status, 200, `${what}: ${r.text}`); return r; };
  const no = async (name, body, what) => { const before = logLineCount(L); const r = await L.api(name, body); assert.equal(r.status, 400, `${what}: ${r.text}`); assert.ok(r.json?.error, `${what}: a reason`); assert.equal(logLineCount(L), before, `${what}: nothing written`); };
  // P1: goal-decide, with notes and with files alone (notes are optional but to refine)
  const G1 = K.approval();
  await ok('goal-decide', { id: G1.g, verdict: 'refine', notes: 'smaller first', files: [a.given] }, 'goal-decide refine');
  assert.deepEqual(K.answerOf(G1.q).files, want, 'goal-decide: the answer line has the files');
  const G2 = K.approval();
  await ok('goal-decide', { id: G2.g, verdict: 'let-go', files: [a.given] }, 'goal-decide with files and no notes');
  assert.deepEqual([K.answerOf(G2.q).answer, K.answerOf(G2.q).files], ['Let go', want]);
  // P2: knowledge, with files and no note
  const k = K.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  await ok('knowledge', { id: k, status: 'accepted', files: [a.given] }, 'knowledge with files and no note');
  assert.deepEqual(K.setsOf(k).pop().files, want, 'knowledge: the set line has the files');
  // P3: correct
  const A = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots']).split('\n')[0];
  await ok('correct', { id: A, reason: 'too early\nreally', files: [a.given] }, 'correct');
  assert.deepEqual([K.setsOf(A).pop().files, K.setsOf(A).pop().corrected.reason], [want, 'too early really'], 'correct: files beside corrected');
  // P4: review-answer's verdict, and the send-back (POST /api/answer with decline, which the review page sends)
  const R1 = K.review('Verdict?');
  const text = J(R1.result);
  await ok('review-answer', { id: R1.qid, result: R1.result, sha256: crypto.createHash('sha256').update(text).digest('hex'), files: [a.given] }, 'review-answer');
  assert.deepEqual(K.answerOf(R1.qid).files, want, 'review-answer: the answer line has the files');
  const R2 = K.review('Send it back?');
  await ok('answer', { id: R2.qid, answer: 'the header is wrong', decline: true, files: [a.given] }, 'the send-back');
  assert.deepEqual([K.answerOf(R2.qid).declined, K.answerOf(R2.qid).files], [true, want], 'the send-back: the line has the files');
  // P5: no files, or an empty list, is as before; a list of the wrong shape is no action
  const G3 = K.approval();
  const R3 = K.review('Another?');
  // an act not yet corrected: a wrong shape is refused by the action, never by the command's own "already corrected"
  const D3 = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots again']).split('\n')[0];
  for (const [name, body] of [['goal-decide', { id: G3.g, verdict: 'refine', notes: 'n' }], ['knowledge', { id: k, status: 'accepted' }], ['correct', { id: D3, reason: 'r' }], ['review-answer', { id: R3.qid, result: R3.result, sha256: crypto.createHash('sha256').update(J(R3.result)).digest('hex') }], ['answer', { id: R3.qid, answer: 'why', decline: true }]]) {
    for (const [what, files] of [['11 files', Array.from({ length: 11 }, () => a.given)], ['not a list', a.given], ['a string', 'a.png']]) await no(name, { ...body, files }, `${name}: ${what}`);
  }
  await ok('goal-decide', { id: G3.g, verdict: 'refine', notes: 'n', files: [] }, 'goal-decide, files: []');
  assert.equal(K.answerOf(G3.q).files, undefined, 'files: [] is no files');
  await ok('knowledge', { id: k, status: 'accepted', note: 'kept', files: [] }, 'knowledge, files: []');
  assert.deepEqual([K.setsOf(k).pop().owner_note, K.setsOf(k).pop().files], ['kept', undefined], 'knowledge: files: [] is no files');
  await ok('correct', { id: D3, reason: 'r', files: [] }, 'correct, files: []');
  assert.deepEqual([K.setsOf(D3).pop().corrected?.reason, K.setsOf(D3).pop().files], ['r', undefined], 'correct: files: [] is no files');
  // P6: a note or a reason that reads as a flag ("--", "--owner") is the note, and the files still go with it
  const G4 = K.approval();
  await ok('goal-decide', { id: G4.g, verdict: 'refine', notes: '--', files: [a.given] }, 'goal-decide, notes "--"');
  assert.deepEqual([K.answerOf(G4.q).answer, K.answerOf(G4.q).files], ['Refine — --', want], 'goal-decide: a note of "--" keeps its files');
  await ok('knowledge', { id: k, status: 'accepted', note: '--owner', files: [a.given] }, 'knowledge, note "--owner"');
  assert.deepEqual([K.setsOf(k).pop().by, K.setsOf(k).pop().owner_note, K.setsOf(k).pop().files], ['owner', '--owner', want], 'knowledge: a note of "--owner" keeps its files');
  const A4 = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots once more']).split('\n')[0];
  await ok('correct', { id: A4, reason: '--impact', files: [a.given] }, 'correct, reason "--impact"');
  assert.deepEqual([K.setsOf(A4).pop().corrected.reason, K.setsOf(A4).pop().files], ['--impact', want], 'correct: a reason of "--impact" keeps its files');
});
