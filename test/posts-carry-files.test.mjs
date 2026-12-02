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

// The page's fetch, recorded: each POST to /api/ with its body, and each upload's answer.
const INIT = `(() => {
  window.__posts = [];
  window.__thrown = [];
  addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
  const f0 = window.fetch;
  window.fetch = (u, o) => { if (o?.method === 'POST' && String(u).startsWith('/api/')) window.__posts.push({ url: String(u), body: JSON.parse(o.body) }); return f0(u, o); };
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
})();`;

// The threads fixture, with a page that can open each box: a goal approval, a review (its card and its page), a
// lesson for the owner, and a goal with the supervisor's impact.
function boxesFixture(t, later) {
  const F = threadsFixture('posts-files');
  later(() => F.done());
  fs.mkdirSync(path.join(F.old, 'review'), { recursive: true });
  fs.writeFileSync(path.join(F.old, 'review/page.html'), PAGE);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: F.old, stdio: 'pipe' });
  git('add', 'review/page.html');
  git('commit', '-qm', 'a review page');
  const review = () => F.sup(['ask', '--kind', 'review', '--question', 'Does it look right?', '--ref', 'main', '--page', 'review/page.html', ...RATE]).split('\n')[0];
  const X = { F, goal: F.approval(), review: review(), review2: review(), review3: review() };
  X.K = F.sup(['knowledge', 'add', '--kind', 'fact', '--statement', 'The build uses make', '--for-owner', '--plain', 'The project is built with one standard tool.']).match(/k-\S+/)[0];
  F.sup(['goal', 'impact', F.goal, '3', '--rationale', 'It moves revenue.']);
  X.D = JSON.parse(F.sup(['goal', 'show', F.goal])).impact.decision;
  const lines = () => fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  X.setsOf = (id) => lines().filter((l) => l.id === id && l.op === 'set');
  return X;
}
async function boxesPage(t, later, X) {
  const { dash, port } = await dashboardOnFreePort(X.F.old, X.F.env({}));
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview?th=inbox` });
  const soon = soonIn(p, 30000, () => dash.out());
  await soon(`document.readyState === 'complete' && !!document.querySelector('#th-inbox [data-qcard]')`, 'the Inbox drawn');
  const go = async (hash, ready, what) => { await p.ev(`void (location.hash = ${J(hash)})`); await soon(ready, what); await p.ev(FRAMES); };
  // the box holding a field: its paperclip, its chooser and its pills (a box that takes files is .dropbox[data-drop])
  const boxOf = (field) => `document.querySelector(${J(field)})?.closest('.cbox')`;
  const shape = (field) => p.ev(`(() => { const b = ${boxOf(field)}; return b ? { clip: !!b.querySelector(':scope > .cbar [data-cb-clip]'), chooser: !!b.querySelector(':scope > .cbar input[data-cb-file][multiple]'), pills: !!b.querySelector(':scope > .pills'), key: b.dataset.drop ?? null } : null; })()`);
  // a file chosen through the box's own chooser (the paperclip's input), as the change a real choice fires: it
  // uploads through POST /upload and is a pill, taken (ok)
  const choose = async (field, name) => {
    await p.ev(`(() => { const i = ${boxOf(field)}.querySelector('input[data-cb-file]'); const dt = new DataTransfer(); dt.items.add(new File(['file for ' + ${J(name)}], ${J(name)}, { type: 'text/plain' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await soon(`[...(${boxOf(field)}?.querySelectorAll('.att-pill') ?? [])].some((x) => x.dataset.pillState === 'ok' && x.textContent.includes(${J(name)}))`, `${name}: a pill, uploaded`);
  };
  const posted = (url) => p.ev(`window.__posts.filter((x) => x.url === ${J(url)}).map((x) => x.body)`);
  return { p, soon, go, shape, choose, posted };
}
const ON = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 300000 };
const FILE_OF = (body) => (body?.files ?? []).map((f) => f.name);

// --- done-when 3: the boxes ----------------------------------------------------------------------------------------
test('posts carry files boxes: the goal approval\'s notes, a review card\'s "What should change?", a lesson\'s note and the impact correction\'s reason have the paperclip and pills, and a file added there posts with the press', ON, async (t) => {
  const later = cleanup(t);
  const X = boxesFixture(t, later);
  const P = await boxesPage(t, later, X);
  const want = { clip: true, chooser: true, pills: true };
  const shown = (sel) => `(() => { const e = document.querySelector(${J(sel)}); return !!e && e.getClientRects().length > 0; })()`;

  // B1: the goal approval's notes (kit-715's view): Refine with a note and a file posts goal-decide with it
  const gq = X.goal.question;
  const gField = `#th-inbox [id="q-${gq}"] textarea[data-q]`;
  await P.go(`#overview?th=inbox&i=${gq}`, shown(gField), "the goal approval's view");
  assert.deepEqual(await P.shape(gField), { ...want, key: `q:${gq}` }, "the goal approval's notes: paperclip, chooser, pills");
  await P.choose(gField, 'plan.txt');
  await P.p.ev(`(() => { const c = document.querySelector('#th-inbox [id="q-${gq}"]'); [...c.querySelectorAll('input[data-pick]')].find((r) => r.value === 'Refine').click(); c.querySelector('textarea[data-q]').value = 'smaller first'; c.querySelector('[data-answer]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/goal-decide')`, 'goal-decide posted');
  const gd = (await P.posted('/api/goal-decide'))[0];
  assert.deepEqual([gd.verdict, gd.notes, FILE_OF(gd)], ['refine', 'smaller first', ['plan.txt']], 'the verdict posts the file');
  await (async () => { const end = Date.now() + 20000; while (Date.now() < end && !X.setsOf(gq).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100)); })();
  assert.deepEqual(X.setsOf(gq).filter((l) => l.answer !== undefined).pop()?.files?.map((f) => f.name), ['plan.txt'], "the goal approval's answer line has it");

  // B2: a review card's "What should change?" (kit-715's view): Send it back posts the file with the reason
  const rq = X.review;
  const rField = `#th-inbox [id="q-${rq}"] textarea[data-q]`;
  await P.go(`#overview?th=inbox&i=${rq}`, shown(`[data-decline-open="${rq}"]`), "the review's view");
  await P.p.ev(`document.querySelector('[data-decline-form="${rq}"]').hidden && document.querySelector('[data-decline-open="${rq}"]').click()`);
  await P.soon(shown(rField), 'the send-back box');
  assert.deepEqual(await P.shape(rField), { ...want, key: `q:${rq}` }, "a review card's send-back box: paperclip, chooser, pills");
  await P.choose(rField, 'header.txt');
  // a file in the box, no words yet: a redraw keeps the form open, the file in sight
  await P.p.ev('redrawNow()');
  assert.equal(await P.p.ev(`document.querySelector('[data-decline-form="${rq}"]').hidden`), false, 'a file in the send-back box keeps it open across a redraw');
  await P.p.ev(`(() => { document.querySelector(${J(rField)}).value = 'the header is wrong'; document.querySelector('[data-decline="${rq}"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.decline === true)`, 'the send-back posted');
  const sb = (await P.posted('/api/answer')).find((b) => b.decline === true);
  assert.deepEqual([sb.answer, FILE_OF(sb)], ['the header is wrong', ['header.txt']], 'the send-back posts the file');

  // B3: a lesson's note (the feed's lesson card): Keep it posts the file with the note
  const kField = `textarea[data-know-note="${X.K}"]`;
  // opened from its row in the feed, as the owner opens it
  await P.go('#overview?th=inbox', `!!document.querySelector('#tl-list [data-feed="lesson:${X.K}"]')`, "the lesson's row");
  await P.p.ev(`document.querySelector('#tl-list [data-feed="lesson:${X.K}"]').click()`);
  await P.soon(shown(kField), "the lesson's card");
  assert.deepEqual(await P.shape(kField), { ...want, key: `know:${X.K}` }, "a lesson's note: paperclip, chooser, pills");
  await P.choose(kField, 'why.txt');
  await P.p.ev(`(() => { document.querySelector(${J(kField)}).value = 'and make test'; document.querySelector('[data-know="${X.K}"][data-status="accepted"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/knowledge')`, 'the knowledge set posted');
  const kn = (await P.posted('/api/knowledge'))[0];
  assert.deepEqual([kn.status, kn.note, FILE_OF(kn)], ['accepted', 'and make test', ['why.txt']], 'Keep it posts the file');

  // B4: the impact correction's reason (impactBlock, the goal's peek): Send posts the file with the correction
  const cField = `textarea[data-reason="imp:${X.D}"]`;
  await P.go(`#goal/${X.F.goal}`, `!!document.querySelector('[data-correct="imp:${X.D}"]') && !document.querySelector('#drawer-body .loading')`, "the goal's peek");
  await P.p.ev(`document.querySelector('[data-correct="imp:${X.D}"]').click()`);
  await P.soon(shown(cField), 'the correction form');
  assert.deepEqual(await P.shape(cField), { ...want, key: `c:imp:${X.D}` }, "the impact correction's reason: paperclip, chooser, pills");
  await P.choose(cField, 'impact.txt');
  await P.p.ev(`(() => { document.querySelector(${J(cField)}).value = 'housekeeping'; document.querySelector('[data-correct-send="imp:${X.D}"]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/correct')`, 'the correction posted');
  const co = (await P.posted('/api/correct'))[0];
  assert.deepEqual([co.reason, FILE_OF(co)], ['housekeeping', ['impact.txt']], 'the correction posts the file');
  const end = Date.now() + 20000;
  while (Date.now() < end && !X.setsOf(X.D).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(X.setsOf(X.D).pop()?.files?.map((f) => f.name), ['impact.txt'], "the correction's line has it");
  assert.deepEqual(await P.p.ev('window.__thrown'), [], 'no error on the page');
});

test('posts carry files actions: the review page\'s send-back box (renderReviewActions) has the paperclip and posts its files', ON, async (t) => {
  const later = cleanup(t);
  const X = boxesFixture(t, later);
  const P = await boxesPage(t, later, X);
  // A8: a send-back with no files posts exactly as today: { id, answer, decline, seen } (d-20261202-062506512)
  const bare = X.review3;
  await P.go(`#review/${encodeURIComponent(bare)}`, `!!document.querySelector('[data-rv-decline-open]') && !document.querySelector('[data-rv-decline-open]').disabled`, 'the bare review page');
  await P.p.ev(`document.getElementById('rv-decline-form').hidden && document.querySelector('[data-rv-decline-open]').click()`);
  await P.soon(`!document.getElementById('rv-decline-form').hidden`, 'its send-back box');
  await P.p.ev(`(() => { document.getElementById('rv-decline-note').value = 'just words'; document.querySelector('[data-rv-decline]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.id === ${J(bare)})`, 'the bare send-back posted');
  const plain = (await P.posted('/api/answer')).find((b) => b.id === bare);
  assert.deepEqual(Object.keys(plain).sort(), ['answer', 'decline', 'id', 'seen'], 'a send-back with no files posts exactly as today');
  assert.deepEqual([plain.answer, plain.decline], ['just words', true]);
  const rq = X.review2;
  await P.go(`#review/${encodeURIComponent(rq)}`, `!!document.querySelector('[data-rv-decline-open]') && !document.querySelector('[data-rv-decline-open]').disabled`, 'the review page');
  await P.p.ev(`document.getElementById('rv-decline-form').hidden && document.querySelector('[data-rv-decline-open]').click()`);
  await P.soon(`!document.getElementById('rv-decline-form').hidden`, 'the send-back box');
  assert.deepEqual(await P.shape('#rv-decline-note'), { clip: true, chooser: true, pills: true, key: `q:${rq}` }, "the review page's send-back box: paperclip, chooser, pills");
  await P.choose('#rv-decline-note', 'shot.txt');
  await P.p.ev(`(() => { document.getElementById('rv-decline-note').value = 'the footer too'; document.querySelector('[data-rv-decline]').click(); })()`);
  await P.soon(`window.__posts.some((x) => x.url === '/api/answer' && x.body.id === ${J(rq)})`, 'the send-back posted');
  const sb = (await P.posted('/api/answer')).find((b) => b.id === rq);
  assert.deepEqual([sb.id, sb.answer, FILE_OF(sb)], [rq, 'the footer too', ['shot.txt']], 'the send-back posts the file');
  const end = Date.now() + 20000;
  while (Date.now() < end && !X.setsOf(rq).some((l) => l.files)) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(X.setsOf(rq).filter((l) => l.declined).pop()?.files?.map((f) => f.name), ['shot.txt'], 'the sent-back line has it');
  assert.deepEqual(await P.p.ev('window.__thrown'), [], 'no error on the page');
});
