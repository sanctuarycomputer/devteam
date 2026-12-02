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
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { laptop, LAPTOP, logLineCount, SUP, upload } from './lib/attachments-fixture.mjs';
import { dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { FRAMES, soonIn } from './lib/dashboard-page.mjs';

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
  const lines = () => ['run/log', 'project/log'].flatMap((d) => { const dir = path.join(L.root, 'docs/devteam', d); return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))) : []; });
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

// --- done-when 1: the commands -------------------------------------------------------------------------------------
test('posts carry files: goal decide, a review\'s verdict and send-back, knowledge set and correct keep the files on the lines they write', LAPTOP, async (t) => {
  const L = await laptop(t);
  const K = kitOf(L);
  const a = await K.drop('Shot 1.png');
  const b = await K.drop('notes.pdf', crypto.randomBytes(2500));
  const files = J([a.given, b.given]);
  const want = [a.want, b.want];

  // C1: goal decide approve|refine|let-go --files: on the goal-approval question's answer line
  for (const verdict of ['approve', 'refine', 'let-go']) {
    const { g, q } = K.approval();
    K.own(['goal', 'decide', g, verdict, ...(verdict === 'refine' ? ['--notes', 'smaller first'] : []), '--files', files]);
    const line = K.answerOf(q);
    assert.deepEqual(line.files, want, `goal decide ${verdict}: the answer line has the files`);
    assert.equal(line.by, 'owner');
    assert.equal(K.setsOf(g).pop().files, undefined, `goal decide ${verdict}: the goal's own line holds none`);
  }

  // C2: a review's verdict and its send-back, with --files
  const R1 = K.review('Verdict with files?');
  const res = path.join(L.base, 'result.json');
  fs.writeFileSync(res, J(R1.result));
  K.own(['answer', R1.qid, '--review-result', res, '--files', files]);
  assert.deepEqual(K.answerOf(R1.qid).files, want, 'answer --review-result: the answer line has the files');
  assert.ok(K.answerOf(R1.qid).result, 'and the result');
  const R2 = K.review('Send back with files?');
  K.own(['answer', R2.qid, 'the header is wrong', '--decline', '--files', J([a.given])]);
  assert.deepEqual([K.answerOf(R2.qid).declined, K.answerOf(R2.qid).files], [true, [a.want]], 'answer --decline: the sent-back line has the files');

  // C3: knowledge set --files --owner: on the set line; prompts get the note's text only; Retire leaves them
  const k = K.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  K.own(['knowledge', 'set', k, '--status', 'accepted', '--note', 'and make test runs it', '--files', files, '--owner']);
  const kept = K.setsOf(k).pop();
  assert.deepEqual([kept.by, kept.status, kept.owner_note, kept.files], ['owner', 'accepted', 'and make test runs it', want], 'knowledge set: the set line has the files');
  const block = K.own(['knowledge', '--for', 'kit']);
  assert.match(block, /The build uses make The owner adds: and make test runs it/, 'the prompt has the note');
  assert.doesNotMatch(block, /Shot 1|notes\.pdf|uploads/, 'and no file');
  K.own(['knowledge', 'set', k, '--status', 'retired', '--owner']);
  assert.deepEqual(K.setsOf(k).map((l) => l.files ?? null), [want, null], 'Retire leaves the files on the earlier line');
  assert.deepEqual(JSON.parse(K.own(['log', '--type', 'knowledge', '--json'])).find((x) => x.id === k).updates.filter((u) => u.files).map((u) => u.files), [want], "the lesson's record shows them");

  // C4: correct --files: a top-level files beside corrected, on a decision and on an act; the reason one line
  const G = K.approval().g;
  K.sup(['goal', 'impact', G, '3', '--rationale', 'It moves revenue.']);
  const D = JSON.parse(K.sup(['goal', 'show', G])).impact.decision;
  K.own(['correct', D, '--reason', 'It is\nhousekeeping,\r\n  really', '--impact', '1', '--files', files]);
  const cd = K.setsOf(D).pop();
  assert.deepEqual([cd.by, cd.files, cd.corrected.files], ['owner', want, undefined], 'correct on a decision: files beside corrected, never inside it');
  assert.equal(cd.corrected.reason, 'It is housekeeping, really', "the reason's newlines flattened to one line");
  const A = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots']).split('\n')[0];
  K.own(['correct', A, '--reason', 'too early', '--files', J([b.given])]);
  assert.deepEqual(K.setsOf(A).pop().files, [b.want], 'correct on an act: files beside corrected');

  // C5: every line is valid: log-check and validate pass on a log holding each new line with files
  const lc = K.own(['log-check']);
  assert.doesNotMatch(lc, /newer kit/, 'this kit knows every field');
  const val = L.dt(['validate']);
  assert.equal(val.status, 0, val.stdout + val.stderr);
  assert.doesNotMatch(val.stdout + val.stderr, /\blog\b.*files/, 'validate warns of no line with files');
});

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
  // R5: a line too long with its files (ten of the longest name): FILES_TOO_LONG on each command, nothing written,
  // and goal decide's goal line no more than its answer line
  const long = await K.drop(`${'n'.repeat(196)}.png`);
  const ten = J(Array.from({ length: 10 }, () => long.given));
  for (const [name, args] of cmds) K.refused(args(ten), /That is too long with its files; shorten it or attach fewer\./, {}, `${name}, too long with its files`);
  assert.deepEqual(K.setsOf(A3.g).filter((l) => l.decision), [], 'goal decide, too long: no goal line with a decision');
});

test('posts carry files: the schema holds the lines to the owner and to a correction; an older kit warns of the new field and errs on nothing', LAPTOP, async (t) => {
  const L = await laptop(t);
  const K = kitOf(L);
  const a = await K.drop('a.png');
  const one = J([a.given]);
  const k = K.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  K.own(['knowledge', 'set', k, '--status', 'accepted', '--files', one, '--owner']);
  const A = K.sup(['act', '--class', 'worker-slots', '--', 'tidied the slots']).split('\n')[0];
  K.own(['correct', A, '--reason', 'too early', '--files', one]);
  const G = K.approval();
  K.own(['goal', 'decide', G.g, 'let-go', '--files', one]);
  const GI = K.approval().g;
  K.sup(['goal', 'impact', GI, '3', '--rationale', 'It moves revenue.']);
  K.own(['correct', JSON.parse(K.sup(['goal', 'show', GI])).impact.decision, '--reason', 'housekeeping', '--impact', '1', '--files', one]);
  assert.equal(L.dt(['log-check']).status, 0, 'the log as written is valid');
  // S1: a forged line is refused by log-check, naming why: files without corrected, inside corrected, from a thread
  // or chat, the supervisor's, on a new knowledge line
  const dir = path.join(L.root, 'docs/devteam/run/log');
  const month = new Date().toISOString().slice(0, 7);
  const kept = new Map(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]));
  const restore = () => { for (const f of fs.readdirSync(dir)) if (!kept.has(f)) fs.rmSync(path.join(dir, f)); for (const [f, s] of kept) fs.writeFileSync(path.join(dir, f), s); };
  const corrLine = K.setsOf(A).pop();
  const knowLine = K.setsOf(k).pop();
  let ms = 0;
  const stamp = (by) => { const at = new Date(Date.now() + 60000 + ++ms).toISOString(); return { at, id: `${by === 'owner' ? 'x' : 'y'}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}` }; };
  const forge = (file, o) => fs.appendFileSync(path.join(dir, `${file}-${month}.jsonl`), `${J(o)}\n`);
  const cases = [
    ['files on an act set line without corrected', 'owner', { ...corrLine, at: stamp('owner').at, corrected: undefined }, /files on a act go with the owner's correction, on the line that sets corrected/],
    ['files inside corrected', 'owner', { ...corrLine, at: stamp('owner').at, files: undefined, corrected: { ...corrLine.corrected, files: corrLine.files } }, /corrected\.files is not a field here/],
    ['files on a correction recorded from a thread', 'owner', { ...corrLine, at: stamp('owner').at, channel: 'thread', corrected: { reason: 'too early', said: 'too early', said_at: [0, 9], turn: 'u-20261117-000000000-owner' } }, /files are on the owner's own post, never one recorded from thread/],
    ['files on a lesson recorded from chat', 'owner', { ...knowLine, at: stamp('owner').at, channel: 'chat' }, /files are on the owner's own post, never one recorded from chat/],
    ["the supervisor's files on a knowledge set", 'supervisor', { ...knowLine, at: stamp('supervisor').at, by: 'supervisor', channel: undefined }, /supervisor may not set knowledge\.files/],
    ["the supervisor's files beside its retro correction", 'supervisor', { ...corrLine, at: stamp('supervisor').at, by: 'supervisor', channel: undefined }, /supervisor may not set act\.files/],
    ['files on a new knowledge line', 'owner', { v: knowLine.v, type: 'knowledge', op: 'new', ...stamp('owner'), id: `k-${stamp('owner').id.slice(2)}`, by: 'owner', channel: knowLine.channel, kind: 'fact', statement: 's', scope: 'project', status: 'accepted', files: knowLine.files }, /knowledge\.files is set later, not at creation/],
  ];
  for (const [what, file, line, re] of cases) {
    const o = JSON.parse(J(line));
    if (o.op === 'set') delete o.person;
    forge(file, o);
    const r = L.dt(['log-check']);
    assert.notEqual(r.status, 0, `${what}: log-check passed`);
    assert.match(r.stdout + r.stderr, re, what);
    restore();
  }
  assert.equal(L.dt(['log-check']).status, 0, 'restored');
  // S2: an older kit (this kit's schema without the new fields: parseLines sets an unknown top-level field aside
  // before checkLine) warns of the field and reports no error; the question's answer line was already known
  const schema = path.join(L.root, 'docs/devteam/schema/log.schema.json');
  const now = fs.readFileSync(schema, 'utf8');
  const s = JSON.parse(now);
  for (const ty of ['knowledge', 'decision', 'act']) delete s.$defs.types[ty].properties.files;
  fs.writeFileSync(schema, J(s, null, 2));
  const old = L.dt(['log-check']);
  assert.equal(old.status, 0, `an older kit errs: ${old.stdout}${old.stderr}`);
  assert.match(old.stdout, /a newer kit's line, or a mistyped name: upgrade, or check \S+: knowledge\.files/, 'it warns of the knowledge line');
  assert.match(old.stdout, /a newer kit's line, or a mistyped name: upgrade, or check \S+: act\.files/, 'and of the correction');
  assert.match(old.stdout, /a newer kit's line, or a mistyped name: upgrade, or check \S+: decision\.files/, "and of a decision's correction");
  fs.writeFileSync(schema, now);
});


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
