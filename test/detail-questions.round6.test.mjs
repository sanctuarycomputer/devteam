// Detail questions (ask --detail), PR #961 round 6 (finals K and L):
// - K1, L1, K2: no exception for what the question's own ticket shipped. The owner's bare pick of another
//   option is never read as agreeing, before the ticket merges or after (K's probe: a merge about 20 s
//   after the pick, and one well past the clocks' margin), and the finding never offers it.
// - L2: a pick of the recommendation with a file dropped beside it is no match: it is read first, and
//   the finding names the file.
// - No options: --agrees takes the supervisor's reading of the owner's words (round 8; round8.test.mjs).
// - H1: a cut quote stays whole graphemes (a combining accent, a joined emoji) and at most its bytes
//   (mostly 3-byte characters), and a thread answer's cut names its thread for thread show.
// - L: ask --detail refuses --re (it answers no worker's message, so the worker is told to go ahead);
//   rate refuses --settles on a detail question.
// - K3 (round 7, N2): an unrecorded thread reply is the owner's first turn after the supervisor's newest
//   showing, at medium; a re-ask starts the window again.
// - H3: log-check and validate refuse a detail question with a goal, approves, acks, settles or re (a
//   settles set later fails validate too), and an agreeing reading of another option stays refused
//   after the ticket merged.
// - HOME: the fixture's commands run with HOME in the fixture, so a dropped file lands there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { json, line as logLine, multiFixture, review, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const MIN = 60000;
const DAY = 24 * 60 * MIN;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const jsonBytes = (s) => Buffer.byteLength(JSON.stringify(s)) - 2;

// A console ticket ready to merge (detail-questions.landing.test.mjs).
function ready(F, id) {
  F.ticket(id);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, `src/${id}.js`), `${id}\n`);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n\n## Details\n\nA detail.\n`);
}

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (detail-questions.landing.test.mjs).
function clocked(F) {
  const clock = path.join(F.base, 'clock.mjs');
  write(clock, `const off = Number(process.env.DT_TEST_CLOCK_MS) || 0;
if (off) {
  const Real = Date;
  globalThis.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
    static now() { return Real.now() + off; }
  };
}
`);
  return (ms, args, role = {}, extra = {}) => {
    const r = spawnSync(process.execPath, ['--import', pathToFileURL(clock).href, F.kitDT, ...args], { cwd: F.old, env: { ...F.env(role), ...extra, DT_TEST_CLOCK_MS: String(ms) }, encoding: 'utf8' });
    return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
  };
}

test('detail questions, round 6: no reading of what shipped, files, no options, cuts, re-asks and the log checks', () => {
  const F = multiFixture('detail-round6', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP, extra = {}) => { const r = at(ms, args, role, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const dq = (q, args = []) => runIn(old, ['detail', q, ...args], SUP);
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fuAt = (ms, q) => findingsAt(ms).find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const fu = (q) => fuAt(0, q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const outcome = (q) => json(okIn(old, ['dashboard-data'])).ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const mergeAt = (id, iso) => okIn(old, ['merge', id], SUP, { GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso });
    const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
    const logDir = path.join(old, 'docs/devteam/run/log');
    let n = 0;
    const hand = (by, o, ms = 0) => {
      const d = new Date(Date.now() + ms + (n++ % 1000));
      const id = o.id ?? `${{ act: 'a', question: 'q' }[o.type]}-${stamp(d)}-${by}`;
      const file = `${by}-${d.toISOString().slice(0, 7)}.jsonl`;
      fs.appendFileSync(path.join(logDir, file), logLine({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    };
    const T = 'console-01-copy';
    F.ticket(T);
    const saveStore = (ticket) => ask(['--detail', '--ticket', ticket, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save', '--options', 'Save', 'Store']);

    // K1 (K's probe P1): the owner taps "Store", the other option, and the question's own ticket merges
    // about 20 s later. --agrees is refused before the merge and after it, never offered, and the
    // dashboard never reads it as agreeing
    const TK = 'console-02-probe';
    ready(F, TK);
    const qk = saveStore(TK);
    owner(['answer', qk, '--choice', 'Store']);
    const refusedBefore = dq(qk, ['--agrees']);
    assert.notEqual(refusedBefore.status, 0, 'before the merge: refused');
    assert.match(refusedBefore.err, /--agrees: the owner's answer "Store" picks "Store", another option than the recommendation "Save"/);
    mergeAt(TK, plus(view(qk).answered_at, 20000));
    const refusedAfter = dq(qk, ['--agrees']);
    assert.notEqual(refusedAfter.status, 0, 'K1: merged about 20 s after the pick: --agrees still refused');
    assert.match(refusedAfter.err, /--agrees: the owner's answer "Store" picks "Store", another option/);
    assert.doesNotMatch(fu(qk).suggestion, /--agrees/, 'the finding never offers it');
    assert.match(fu(qk).suggestion, /it can't be agreement \(the owner's answer "Store" picks "Store", another option/);
    assert.deepEqual(outcome(qk), { pick: 'Store', pick_owner: true, picked: true, proposed: null, dropped: [], options: ['Save', 'Store'], state: 'follow-up', act: null, target: null, why: null, agreed: false, matched: false, read: null, no_change: null, shown_by: null, fresh: null, fresh_via: null, fresh_from: null, stale: [], stale_merged: [], undone: [], parked: false, let_go: false }, 'the card: a follow-up is owed, never agreeing');
    // and a merge well past the clocks' margin: no reading of what shipped stands in for their pick either
    const TK2 = 'console-03-later';
    ready(F, TK2);
    const qk2 = saveStore(TK2);
    owner(['answer', qk2, '--choice', 'Store']);
    mergeAt(TK2, plus(view(qk2).answered_at, 5 * MIN));
    assert.match(dq(qk2, ['--agrees', '--read', 'yes']).err, /--agrees: the owner's answer "Store" picks "Store", another option/, 'merged five minutes after: still refused, with a reading too');
    assert.match(dq(qk2, ['--applied-in', TK2]).err, new RegExp(`--applied-in ${TK2}: ${TK2} merged with the recommendation; apply the answer in a follow-up \\(--follow-up <ticket-id> or --chore <slug>\\)$`), 'no --agrees way out named');

    // L2: the pick of the recommendation with a file dropped beside it is no match. The file is dropped
    // on this laptop's dashboard: the project's own folder under HOME, the fixture's (HOME)
    const real = fs.realpathSync(old);
    const root = path.join(F.home, '.devteam', 'uploads', `${path.basename(real).replace(/[^A-Za-z0-9-]+/g, '-').slice(0, 40)}-${crypto.createHash('sha256').update(real).digest('hex').slice(0, 8)}`);
    const folder = path.join(root, `2026-12-07-${'a1'.repeat(12)}`);
    write(path.join(folder, 'markup.png'), 'png');
    const qf = saveStore(T);
    owner(['answer', qf, '--choice', 'Save', '--files', JSON.stringify([{ name: 'markup.png', path: path.join(folder, 'markup.png'), bytes: 3 }])]);
    assert.equal(view(qf).files?.length, 1, 'the file is kept with the answer');
    assert.equal(view(qf).answer, 'Save');
    assert.equal(json(okIn(old, ['metrics', '--json'], SUP)).findings.find((f) => f.kind === 'detail-answer' && f.subject === qf), undefined, 'L2: a pick with a file is no match');
    assert.equal(fu(qf)?.severity, 'medium');
    // a file is never agreement (round 8: mechanical), so --agrees is neither offered nor taken
    assert.match(fu(qf).suggestion, new RegExp(`it can't be agreement \\(the owner dropped 1 file with their answer "Save": an answer with a file is never agreement\\), so apply it \\(read their words and the 1 file they dropped with it \\(questions --id ${qf}\\)\\)`));
    assert.doesNotMatch(fu(qf).suggestion, /--agrees/);
    assert.equal(outcome(qf).state, 'apply-in-ticket');
    assert.match(dq(qf).err, /"Save" with 1 file they dropped beside it .*It can't be agreement \(the owner dropped 1 file with their answer "Save": an answer with a file is never agreement\); read their words and files/, 'detail alone is refused: read the file');
    assert.match(dq(qf, ['--agrees', '--read', 'yes to Save']).err, /--agrees: the owner dropped 1 file with their answer "Save": an answer with a file is never agreement/);
    const af = line(sup(['detail', qf, '--follow-up', (F.ticket('console-04-markup'), 'console-04-markup')]));
    assert.match(af.what, /"Save" with 1 file they dropped beside it/, 'the act says a file came with it');

    // No options: words are the supervisor's to read (round 8): without a reading --agrees is refused,
    // quoting the owner's words; with one it is taken
    const qn = ask(['--detail', '--ticket', T, '--question', 'Can the toast read "Saved"?', '--recommendation', 'Saved']);
    owner(['answer', qn, 'Saved just now']);
    assert.match(fu(qn).suggestion, new RegExp(`detail ${qn} --agrees --read "<your one-line reading of them>"`), 'words: the reading is offered');
    const rn = dq(qn, ['--agrees']);
    assert.notEqual(rn.status, 0, 'no reading: refused');
    assert.match(rn.err, /--agrees: the owner's words "Saved just now" are yours to read, not the kit's: --agrees needs --read/);
    // chat words the supervisor recorded: read as agreeing, with its reading
    const qn2 = ask(['--detail', '--ticket', T, '--question', 'Can the banner read "Saved"?', '--recommendation', 'Saved']);
    sup(['answer', qn2, 'Saved', '--from-chat', '--said', 'Saved works for me']);
    assert.match(sup(['detail', qn2, '--agrees', '--read', 'Saved works for them: yes']), /^a-/, '--agrees taken with a reading');

    // H1: cut between graphemes, and by bytes: a combining accent and a joined emoji at the cut are left
    // out whole; an answer of 3-byte characters is cut at 800 bytes, not 800 characters
    const cutOf = (q) => {
      const what = line(sup(['detail', q, '--applied-in', T])).what;
      const m = what.match(new RegExp(`detail question ${q} "([\\s\\S]*?)… \\[cut here: the whole is in ([^\\]]*)\\]`));
      assert.ok(m, `cut: ${what.slice(0, 300)}`);
      return { quote: m[1], where: m[2] };
    };
    const longQ = (what) => ask(['--detail', '--ticket', T, '--question', `Should the ${what} read "Hi"?`, '--recommendation', 'Hi']);
    const qa = longQ('accent');
    owner(['answer', qa, `${'a'.repeat(799)}é${' and then more words'.repeat(20)}`]);
    assert.equal(cutOf(qa).quote, 'a'.repeat(799), 'an accent\'s combining mark is never split from its letter');
    const qz = longQ('emoji');
    owner(['answer', qz, `${'b'.repeat(796)}\u{1F469}‍\u{1F4BB}${' and then more words'.repeat(20)}`]);
    assert.equal(cutOf(qz).quote, 'b'.repeat(796), 'a joined emoji is never split');
    const qm = longQ('script');
    owner(['answer', qm, '語'.repeat(1400)]);
    const cm = cutOf(qm);
    assert.ok(jsonBytes(cm.quote) <= 800, `at most 800 bytes: ${jsonBytes(cm.quote)}`);
    assert.equal(cm.quote, '語'.repeat(266), 'cut by bytes, not characters');
    // a thread answer's cut names its thread, which thread show takes
    const qt = longQ('thread');
    const TH = owner(['thread', 'new', 'About the hello', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qt}` })]).split('\n')[0];
    sup(['thread', 'reply', TH, 'It reads "Hi" for now. Keep it?', '--refs', `question:${qt}`]);
    const UT = owner(['thread', 'say', TH, `Hello there. ${'Make it warmer, please, and friendly. '.repeat(30)}`]).split('\n')[0];
    sup(['answer', qt, 'Hello there', '--from-turn', UT]);
    const tAct = line(sup(['detail', qt, '--applied-in', T]));
    assert.match(tAct.what, new RegExp(`… \\[cut here: the whole is in turn ${UT} of thread ${TH} \\(thread show ${TH}\\)\\]`), 'the thread and the turn');
    assert.match(okIn(old, ['thread', 'show', TH], SUP), /Make it warmer/, 'thread show finds the whole');

    // L: ask --detail refuses --re; the worker is told to go ahead
    const m = okIn(old, ['send', 'supervisor', 'which label should the save button have?', '--kind', 'blocked'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: T });
    // (a question asked nowhere else, so only --re can refuse it)
    const rr = runIn(old, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the cancel link read "Back"?', '--recommendation', 'Back', '--re', m], SUP);
    assert.notEqual(rr.status, 0, '--detail --re is refused');
    assert.match(rr.err, new RegExp(`--detail: not with --re; .*send \\S+ "Go ahead with Back: .*" --kind ruling --re ${m}\\), then ask --detail without --re`), rr.err);
    // rate refuses --settles on a detail question (an open one: rate takes only those), rated as one the
    // work turns on (--stake 3), which settles another open question on its ticket
    const qo = ask(['--detail', '--ticket', T, '--question', 'Should the tab read "Home"?', '--recommendation', 'Home']);
    const qo2 = ask(['--ticket', T, '--question', 'Should the side tab ship in this release?', '--recommendation', 'Yes', '--default', 'Yes']);
    const rs = runIn(old, ['rate', qo, '--stake', '3', '--settles', qo2, '--settles-if', 'Home'], SUP);
    assert.notEqual(rs.status, 0);
    assert.match(rs.err, new RegExp(`--settles: ${qo} is a detail question, which settles nothing`), rs.err);

    // Fake-clock cases, each further ahead than the last (each writer's lines keep their times in order)
    // K3 (round 7, N2): the owner says "let me think about it"; past the grace it is medium and named. A
    // re-ask starts the window again: no turn after it, low. Then the owner writes twice: only the first
    // turn after the showing can be a reply, so it is the one named
    const q3 = okAt(60 * MIN, ['ask', ...RATE, '--detail', '--ticket', T, '--question', 'Should the inbox be called "Inbox"?', '--recommendation', 'Inbox']);
    const T3 = okAt(60 * MIN, ['thread', 'new', 'The inbox name', '--subject', JSON.stringify({ kind: 'item', ref: `question:${q3}` })], {}).split('\n')[0];
    okAt(60 * MIN, ['thread', 'reply', T3, 'It is "Inbox" for now. Keep it?', '--refs', `question:${q3}`]);
    const u1 = okAt(61 * MIN, ['thread', 'say', T3, 'Let me think about it'], {}).split('\n')[0];
    const waiting = (ms) => findingsAt(ms).find((f) => f.kind === 'owner-question-waiting' && f.subject === q3);
    const w1 = waiting(3 * DAY);
    assert.equal(w1?.severity, 'medium', 'replied to and unrecorded: medium');
    assert.match(w1.suggestion, new RegExp(`from ${u1} on`));
    okAt(3 * DAY + MIN, ['thread', 'reply', T3, 'Any thoughts on "Inbox"?', '--refs', `question:${q3}`]);
    assert.equal(waiting(3 * DAY + 2 * MIN)?.severity, 'low', 'K3: asked again: the reply before it is no answer, so it clears');
    const uh = okAt(3 * DAY + 3 * MIN, ['thread', 'say', T3, 'Hmm, one second'], {}).split('\n')[0];
    const u2 = okAt(3 * DAY + 4 * MIN, ['thread', 'say', T3, 'Call it "Mail"'], {}).split('\n')[0];
    const w2 = waiting(3 * DAY + 5 * MIN);
    assert.equal(w2?.severity, 'medium');
    assert.doesNotMatch(w2.suggestion, new RegExp(u2), 'round 7: a later turn is never named');
    assert.match(w2.suggestion, new RegExp(`read the owner's turns in that thread from ${uh} on \\(thread show ${T3}\\); record the answer with answer ${q3} "<their answer>" --from-turn <the turn that gives it>`), 'round 8: read on from the first turn after the showing');
    assert.doesNotMatch(w2.suggestion, /ask again/);
    okAt(3 * DAY + 6 * MIN, ['answer', q3, 'Mail', '--from-turn', u2]);
    assert.equal(waiting(3 * DAY + 7 * MIN), undefined, 'recorded: no longer waiting');

    // H3: what log-check and validate refuse. Lines by hand, dated after every line above.
    const AHEAD = 4 * DAY;
    const before = at(AHEAD, ['validate'], SUP);
    assert.doesNotMatch(`${before.out}\n${before.err}`, /a detail question \(detail: true\)|detail\.reading agrees/, 'nothing about detail questions yet');
    const base = { type: 'question', kind: 'owner-decision', ticket: T, recommendation: 'Go', detail: true };
    const shapes = [
      ['a goal', { goal: 'g-20261207-000000000-supervisor' }, /this one has a goal \(g-20261207-000000000-supervisor\)/],
      ['approves', { approves: [T] }, /this one has approves/],
      ['acks', { acks: { kind: 'idle-capacity', subject: 'project', days: 3 } }, /this one has acks/],
      ['settles', { settles: [qk] }, /this one has settles/],
      ['re', { re: m }, new RegExp(`this one has a worker's message it answers \\(re ${m}\\)`)],
    ];
    const bad = shapes.map(([what, extra], i) => hand('supervisor', { ...base, question: `Bad detail ${i}: ${what}?`, ...extra }, AHEAD));
    // a settles set on a detail question after it was asked (rate refuses it)
    hand('supervisor', { type: 'question', op: 'set', id: qo, settles: [qk] }, AHEAD);
    // an agreeing reading of probe A's other pick, written after its ticket merged: still refused
    const forged = hand('supervisor', { type: 'act', class: 'carry-answer', what: 'read as agreeing', refs: [qk, TK], reversible: true, detail: { q: qk, answered_at: view(qk).answered_at, reading: 'agrees' } }, AHEAD);
    const v = at(AHEAD + MIN, ['validate'], SUP);
    const said = `${v.out}\n${v.err}`;
    assert.notEqual(v.status, 0, 'validate fails');
    for (const [i, [what, , why]] of shapes.entries()) assert.match(said, new RegExp(`${bad[i]}: a detail question \\(detail: true\\) blocks nothing.*${why.source}`), `validate: ${what}`);
    assert.match(said, new RegExp(`${qo}: a detail question \\(detail: true\\) blocks nothing.*this one has settles`), 'validate: settles set later');
    assert.match(said, new RegExp(`${forged}: reads ${qk}'s answer as agreeing \\(detail.reading agrees\\), which detail --agrees refuses: the owner's answer "Store" picks "Store", another option`), 'validate: an agreeing reading after the merge');
    const lc = at(AHEAD + MIN, ['log-check'], SUP);
    const checked = `${lc.out}\n${lc.err}`;
    assert.notEqual(lc.status, 0, 'log-check fails');
    for (const [what, , why] of shapes) assert.match(checked, why, `log-check: ${what}`);
    // the readers: a line that can't be a detail question is a plain one, and the refused reading reads nothing
    for (const q of [...bad, qo]) assert.equal(view(q).detail, undefined, `${q} reads as a plain question`);
    assert.equal(fuAt(AHEAD + MIN, qk)?.severity, 'high', 'the forged agreeing reading after the merge clears nothing');
  } finally { F.done(); }
});
