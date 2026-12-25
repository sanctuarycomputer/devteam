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


test('posts carry files: refused before anything is written: the supervisor\'s records of the owner\'s words, no question to hold them, a list that fails attachedFiles', LAPTOP, async (t) => {
  const L = await laptop(t);
  const K = kitOf(L);
  const a = await K.drop('a.png');
  const one = J([a.given]);
  // R1: goal decide --files with no open goal-approval question: none asked, or one already answered
  const bare = K.sup(['goal', 'add', '--title', 'No approval yet', '--outcome', 'o', '--measure', 'm', '--target', '1', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 1', '--horizon', '2027-03-31', '--from', K.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'x']).split('\n')[0]]).split('\n')[0];
  K.refused(['goal', 'decide', bare, 'let-go', '--files', one], /goal decide --files: \S+ has no open goal-approval question, so no line would hold the files/);
  const { g, q } = K.approval();
  K.own(['goal', 'decide', g, 'refine', '--notes', 'later']);
  K.refused(['goal', 'decide', g, 'let-go', '--files', one], /has no open goal-approval question/);
  K.refused(['goal', 'decide', g, 'let-go', '--question', q, '--files', one], /has no open goal-approval question/, {}, '--question naming the answered one');
  K.own(['goal', 'decide', g, 'let-go']);
  K.refused(['goal', 'decide', g, 'restore', '--files', one], /goal decide restore answers no question, so no line would hold the files/);
  // R2: the supervisor's records of the owner's words carry none: goal decide and correct from chat or a turn, correct --retro
  const A2 = K.approval();
  const T = K.own(['thread', 'new', '--title', 'About it', '--', 'approve it']).split('\n')[0];
  const U = JSON.parse(K.own(['thread', 'show', T, '--json'])).turns[0].id;
  K.refused(['goal', 'decide', A2.g, 'approve', '--from-chat', '--said', 'approve it', '--files', one], /--files go with the owner's own answer: goal decide --from-chat or --from-turn records the owner's words/, SUP);
  K.refused(['goal', 'decide', A2.g, 'approve', '--from-turn', U, '--files', one], /--files go with the owner's own answer/, SUP);
  const A = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots']).split('\n')[0];
  K.refused(['correct', A, '--from-turn', U, '--said', 'approve it', '--files', one], /correct --files goes with the owner's own correction: --from-turn writes the supervisor's record of the owner's words/, SUP);
  K.refused(['correct', A, '--from-chat', '--said', 'wrong', '--files', one], /correct --files goes with the owner's own correction: --from-chat/, SUP);
  K.refused(['correct', A, '--retro', '--reason', 'wrong', '--files', one], /correct --files goes with the owner's own correction: --retro/, SUP);
  // R3: a lesson's files are the owner's: knowledge set --files without --owner
  const k = K.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  K.refused(['knowledge', 'set', k, '--status', 'retired', '--files', one], /--files go with the owner's own post on a lesson: only the owner adds them/, SUP);
  // R4: a list that fails attachedFiles, on each command, refused as answer --files refuses it, nothing written
  const R = K.review();
  const res = path.join(L.base, 'r.json');
  fs.writeFileSync(res, J(R.result));
  const D = JSON.parse(K.sup(['goal', 'show', (() => { const x = K.approval().g; K.sup(['goal', 'impact', x, '3', '--rationale', 'r']); return x; })()])).impact.decision;
  const A3 = K.approval();
  const cmds = [
    ['goal decide', (f) => ['goal', 'decide', A3.g, 'refine', '--notes', 'n', '--files', f]],
    ['answer --review-result', (f) => ['answer', R.qid, '--review-result', res, '--files', f]],
    ['answer --decline', (f) => ['answer', R.qid, 'why', '--decline', '--files', f]],
    ['knowledge set', (f) => ['knowledge', 'set', k, '--status', 'accepted', '--files', f, '--owner']],
    ['correct', (f) => ['correct', D, '--reason', 'no', '--files', f]],
  ];
  const bad = [
    ['11 files', J(Array.from({ length: 11 }, () => a.given)), /--files is a JSON array of 1 to 10 dropped files/],
    ['an extra key', J([{ ...a.given, extra: 1 }]), /--files is a JSON array of 1 to 10 dropped files/],
    ['not JSON', '[nope', /--files is a JSON array of 1 to 10 dropped files/],
    ['a path outside the folder', J([{ name: 'h', path: '/etc/hosts', bytes: 1 }]), /refused: \/etc\/hosts is not a dropped file in this machine's folder/],
  ];
  for (const [name, args] of cmds) for (const [what, f, re] of bad) K.refused(args(f), re, {}, `${name}, ${what}`);
  // R5: a line too long with its files (ten of the longest name): refused on each command, nothing written, and goal
  // decide's goal line no more than its answer line. An answer's and a decision's own words are kept in parts however
  // long (long owner answers), so there the files are named as what to cut; elsewhere FILES_TOO_LONG
  const long = await K.drop(`${'n'.repeat(196)}.png`);
  const ten = J(Array.from({ length: 10 }, () => long.given));
  for (const [name, args] of cmds) K.refused(args(ten), /That is too long with its files; shorten it or attach fewer\.|That has too many files, or files with names too long, to keep with one (answer|decision): attach fewer files/, {}, `${name}, too long with its files`);
  assert.deepEqual(K.setsOf(A3.g).filter((l) => l.decision), [], 'goal decide, too long: no goal line with a decision');
});
