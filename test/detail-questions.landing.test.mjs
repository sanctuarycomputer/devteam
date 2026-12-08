// Detail questions (ask --detail): when named work counts as having applied the owner's answer (PR
// #961 round 4). E F1: the question's own ticket applies it only when a carry-answer act named it
// before it merged; a hand act written after the merge clears nothing. F (the 60 s margin): the
// answer's time is the owner's own (their thread turn's); a merge of the question's own ticket, before
// or after they answered, never lets detail --agrees read a differing answer as agreeing (round 6: the
// old exception for a merge after is gone, detail-questions.round6.test.mjs). E N3 and F: a follow-up still
// on its way, or lost, is high three days after the answer, as an unread one is. E N2: an owner
// correct of a follow-up act frees its ticket for another question. F: ask --detail refuses each flag
// that would make it approve, settle, ack or hold anything. The owner's dashboard data carries each
// answered detail question's outcome (detail_outcome), which the card and the feed read
// (detail-questions.cards.test.mjs draws them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { json, multiFixture, review, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const MIN = 60000;
const DAY = 24 * 60 * MIN;

// A console ticket ready to merge, as detail-questions.test.mjs builds one.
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

// A fake clock: a process started with it runs DT_TEST_CLOCK_MS ahead (detail-questions.waits.test.mjs).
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

test('detail questions: the work named counts only when it can carry the owner\'s answer, and says so', () => {
  const F = multiFixture('detail-landing', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const at = clocked(F);
    const okAt = (ms, args, role = SUP, extra = {}) => { const r = at(ms, args, role, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
    const ask = (args) => { const r = runIn(old, ['ask', ...RATE, ...args], SUP); assert.equal(r.status, 0, r.err); return r.out.trim(); };
    const owner = (args) => okIn(old, args);
    const sup = (args) => okIn(old, args, SUP);
    const findingsAt = (ms) => json(okAt(ms, ['metrics', '--json'])).findings;
    const fuAt = (ms, q) => findingsAt(ms).find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const fu = (q) => fuAt(0, q);
    const line = (id) => json(okIn(old, ['log', '--id', id, '--json']))[0];
    const view = (q) => json(okIn(old, ['questions', '--all', '--json'], SUP)).find((x) => x.id === q);
    const outcome = (q) => json(okIn(old, ['dashboard-data'])).ooda.answered.find((x) => x.id === q)?.detail_outcome;
    const mergeAt = (id, iso, ms = 0) => okAt(ms, ['merge', id], SUP, { GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso });
    const plus = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

    // a hand act naming the question's own ticket before it merges counts: pending, then applied
    const PB = 'console-02-pb';
    ready(F, PB);
    const qb = ask(['--detail', '--ticket', PB, '--question', 'Should the cancel button read "Cancel"?', '--recommendation', 'Cancel']);
    owner(['answer', qb, 'Back']);
    const early = sup(['act', '--class', 'carry-answer', '--refs', qb, PB, '--', 'its worker applies the owner answer']);
    assert.equal(fu(qb)?.severity, 'low', 'named before the merge: on its way');
    assert.equal(outcome(qb)?.state, 'pending');
    mergeAt(PB, plus(view(qb).answered_at, 5 * MIN));
    assert.equal(fu(qb), undefined, 'named before it merged, then merged: applied');
    assert.deepEqual(outcome(qb), { pick: null, pick_owner: false, picked: false, proposed: null, dropped: [], options: ['Cancel'], state: 'logged', act: early, target: PB, why: null, agreed: false, matched: false, read: null, no_change: null, shown_by: null, fresh: null, fresh_via: null, fresh_from: null, stale: [], stale_merged: [], undone: [], parked: false, let_go: false });

    // a fast merge of the question's own ticket after detail --applied-in (inside the clocks' margin):
    // lost, and a follow-up is the way out; never --agrees on what shipped (round 6)
    const PF = 'console-05-fast';
    ready(F, PF);
    const qf = ask(['--detail', '--ticket', PF, '--question', 'Should the title be bold?', '--recommendation', 'No']);
    owner(['answer', qf, 'Yes']);
    sup(['detail', qf, '--applied-in', PF]);
    mergeAt(PF, plus(view(qf).answered_at, 10000));
    assert.equal(fu(qf)?.severity, 'medium', 'merged within a minute: not read as applied');
    assert.doesNotMatch(fu(qf).suggestion, /--agrees/, 'no reading of what shipped is offered');
    assert.match(runIn(old, ['detail', qf, '--agrees'], SUP).err, new RegExp(`--agrees: ${qf} is already read as differing`));
    const PFU = 'console-09-fast-fu';
    F.ticket(PFU);
    sup(['detail', qf, '--follow-up', PFU]);
    assert.equal(fu(qf)?.severity, 'low', 'its follow-up named');

    const M = 'console-06-merged';
    ready(F, M);
    sup(['merge', M]);
    // E N2: an owner correct of a follow-up act frees its ticket for another question
    const qx = ask(['--detail', '--ticket', M, '--question', 'Should the header be sticky?', '--recommendation', 'No']);
    const qy = ask(['--detail', '--ticket', M, '--question', 'Should the footer be sticky?', '--recommendation', 'No']);
    owner(['answer', qx, 'Yes']);
    owner(['answer', qy, 'Yes']);
    const SH = 'console-10-sticky';
    F.ticket(SH);
    const ax = sup(['detail', qx, '--follow-up', SH]);
    assert.match(runIn(old, ['detail', qy, '--follow-up', SH], SUP).err, new RegExp(`${SH} is already the follow-up for ${qx}`));
    owner(['correct', ax, '--reason', 'Wrong ticket: the header is its own change']);
    assert.equal(fu(qx)?.severity, 'medium', 'corrected: the first question is owed again');
    assert.match(sup(['detail', qy, '--follow-up', SH]), /^a-/, 'the ticket is free for the other question');
    assert.equal(fu(qy)?.severity, 'low');

    // F: every flag ask --detail refuses. --link-change and --remediations are refused first by their
    // own rule (each goes with --class governance-edit), and any --class by --detail's (detail-questions.test.mjs)
    F.ticket('console-11-other');
    const base = ['--detail', '--ticket', M, '--question', 'Should the badge read "New"?', '--recommendation', 'New'];
    const refusals = [
      ['approves', ['--approves', M, 'console-11-other'], /--detail: not with --approves/],
      ['change', ['--change', '{"field":"title","value":"x"}'], /--detail: not with --change/],
      ['link-change', ['--link-change', '{"link":"console","field":"title","value":"x"}'], /--link-change goes with --class/],
      ['remediations', ['--remediations', '[]'], /--remediations goes with --class/],
      ['acks', ['--acks', '{"kind":"x","subject":"y","days":3}', '--recommendation', 'Yes'], /--detail: not with --acks/],
      ['settles', ['--settles', 'q-20261207-000000000-zz'], /--detail: not with --settles/],
      ['no-default', ['--no-default', 'because it cannot go ahead'], /--detail takes no --default or --no-default/],
      ['owner-said', ['--owner-said', 'please ask me about this one'], /--detail: this is a question only the owner's answer can settle/],
      ['secrets', ['--kind', 'owner-action', '--secrets', '[{"name":"K","kind":"string","sink":"file:config/dev.key"}]'], /--detail/],
    ];
    for (const [k, extra, why] of refusals) {
      const r = runIn(old, ['ask', ...RATE, ...base, ...extra], SUP);
      assert.notEqual(r.status, 0, `--detail with ${k} is refused`);
      assert.match(r.err, why, `${k}: ${r.err}`);
    }
    // Each writer's log lines keep their times in order, so a line written ahead on the fake clock moves
    // every later line of that writer after it: the cases on the real clock come first, those on the
    // fake clock after them, each further ahead than the last, and the ones read days ahead at the end.
    // E F1 (probe PA): the owner answers differently while the ticket is in flight; it merges with the
    // recommendation; a hand act naming it, written after the merge, clears nothing
    const PA = 'console-01-pa';
    ready(F, PA);
    const qa = ask(['--detail', '--ticket', PA, '--question', 'Should the save button read "Save" or "Store"?', '--recommendation', 'Save', '--options', 'Save', 'Store']);
    owner(['answer', qa, 'Store']);
    mergeAt(PA, plus(view(qa).answered_at, 5 * MIN));
    assert.equal(fu(qa)?.severity, 'medium', 'merged with the recommendation: the follow-up is owed');
    assert.match(runIn(old, ['detail', qa, '--applied-in', PA], SUP).err, new RegExp(`--applied-in ${PA}: ${PA} merged with the recommendation`));
    // ten minutes on (after the merge's five): the act is written after the ticket merged
    const late = okAt(10 * MIN, ['act', '--class', 'carry-answer', '--refs', qa, PA, '--', 'noted the owner answer']);
    assert.equal(fu(qa)?.severity, 'medium', 'a hand act naming the own ticket after it merged: still owed');
    assert.match(fu(qa).detail, new RegExp(`${PA} had already merged with the recommendation when ${late} named it`));
    assert.deepEqual(outcome(qa), { pick: 'Store', pick_owner: true, picked: true, proposed: null, dropped: [], options: ['Save', 'Store'], state: 'lost', act: late, target: PA, why: `${PA} had already merged with the recommendation when ${late} named it (or merged within 60 seconds after)`, agreed: false, matched: false, read: null, no_change: null, shown_by: null, fresh: null, fresh_via: null, fresh_from: null, stale: [], stale_merged: [], undone: [], parked: false, let_go: false }, 'the dashboard reads it as lost');
    // F (the margin): a thread answer is the owner's at their turn's time. The ticket merged after their
    // turn and before the supervisor recorded it: what shipped is the recommendation, and --agrees reads
    // nothing of it (round 6): their words differ, so a follow-up is owed
    const PT = 'console-03-turn';
    ready(F, PT);
    const qt = okAt(20 * MIN, ['ask', ...RATE, '--detail', '--ticket', PT, '--question', 'Should the toast read "Saved"?', '--recommendation', 'Saved']);
    const T = okAt(20 * MIN, ['thread', 'new', 'About the toast', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qt}` })], {}).split('\n')[0];
    okAt(20 * MIN, ['thread', 'reply', T, 'It reads "Saved" for now. Keep it?', '--refs', `question:${qt}`]);
    const U = okAt(20 * MIN, ['thread', 'say', T, 'Make it "Saved just now"'], {}).split('\n')[0];
    const turnAt = line(U).created_at;
    mergeAt(PT, plus(turnAt, 2 * MIN), 21 * MIN);
    okAt(30 * MIN, ['answer', qt, 'Saved just now', '--from-turn', U]);
    assert.ok(view(qt).answered_at > plus(turnAt, 2 * MIN), 'recorded after the merge');
    assert.equal(fuAt(31 * MIN, qt)?.severity, 'medium', 'merged: owed until read');
    const inT = at(31 * MIN, ['detail', qt, '--applied-in', PT], SUP);
    assert.match(inT.err, new RegExp(`--applied-in ${PT}: ${PT} merged with the recommendation`), inT.err);
    assert.doesNotMatch(inT.err, /--agrees/, 'no reading of what shipped is offered');
    const ag = at(31 * MIN, ['detail', qt, '--agrees'], SUP);
    assert.notEqual(ag.status, 0);
    assert.match(ag.err, /--agrees: the owner's words "Make it "Saved just now"" are yours to read, not the kit's: --agrees needs --read/, ag.err);
    assert.equal(fuAt(31 * MIN, qt)?.severity, 'medium', 'still owed');
    // the same through the Inbox, given after the merge: what shipped is the recommendation, and an
    // own-ticket act after the merge is lost; --agrees on that differing reading is refused
    const PI = 'console-04-inbox';
    ready(F, PI);
    const qi = okAt(40 * MIN, ['ask', ...RATE, '--detail', '--ticket', PI, '--question', 'Should the menu read "Menu"?', '--recommendation', 'Menu']);
    mergeAt(PI, plus(new Date().toISOString(), 42 * MIN), 41 * MIN);
    okAt(50 * MIN, ['answer', qi, 'More'], {});
    assert.doesNotMatch(at(51 * MIN, ['detail', qi, '--applied-in', PI], SUP).err, /--agrees/, 'merged before the owner answered: no --agrees way out offered');
    okAt(51 * MIN, ['act', '--class', 'carry-answer', '--refs', qi, PI, '--', 'noted the owner answer']);
    assert.match(fuAt(52 * MIN, qi)?.detail ?? '', new RegExp(`${PI} merged before the owner answered`));
    const refused = at(52 * MIN, ['detail', qi, '--agrees'], SUP);
    assert.notEqual(refused.status, 0);
    assert.match(refused.err, new RegExp(`--agrees: ${qi} is already read as differing .*what ${PI} shipped is "Menu", which can't carry an answer given after it merged; name what applies it now`), refused.err);
    // last: metrics read days ahead write the supervisor's lines there, which moves every later line of
    // the supervisor's after them
    // E N3 and F: still on its way, or lost, three days after the answer: high
    const qp = okAt(60 * MIN, ['ask', ...RATE, '--detail', '--ticket', M, '--question', 'Should the list be dense?', '--recommendation', 'No']);
    const ql = okAt(60 * MIN, ['ask', ...RATE, '--detail', '--ticket', M, '--question', 'Should the grid be dense?', '--recommendation', 'No']);
    okAt(60 * MIN, ['answer', qp, 'Yes'], {});
    okAt(60 * MIN, ['answer', ql, 'Yes'], {});
    const [FP, FL, FL2] = ['console-07-fu-pending', 'console-08-fu-lost', 'console-09-fu-next'];
    for (const t of [FP, FL, FL2]) okAt(61 * MIN, ['ticket', 'add', t, '--json', JSON.stringify({ title: t, feature: 'chores', component: 'console', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its suite passes in CI'], notes: 'n' })]);
    okAt(61 * MIN, ['detail', qp, '--follow-up', FP]);
    okAt(61 * MIN, ['detail', ql, '--follow-up', FL]);
    okAt(61 * MIN, ['ticket', 'set', FL, '--json', JSON.stringify({ superseded_by: FL2 })]);
    assert.equal(fu(qp)?.severity, 'low', 'on its way: low');
    assert.equal(fu(ql)?.severity, 'medium', 'lost: medium');
    assert.equal(fuAt(2 * DAY, qp)?.severity, 'low', 'two days on: still low');
    assert.equal(fuAt(2 * DAY, ql)?.severity, 'medium', 'two days on: still medium');
    const later = findingsAt(3.5 * DAY);
    const f = (q) => later.find((x) => x.kind === 'detail-follow-up' && x.subject === q);
    assert.equal(f(qp)?.severity, 'high', 'still on its way three days after the answer: high');
    assert.match(f(qp).detail, /\(answered over 3 days ago and still not applied\)/);
    assert.equal(f(ql)?.severity, 'high', 'lost three days after the answer: high');
    assert.match(f(ql).detail, new RegExp(`${FL} was superseded: nothing applies the answer \\(answered over 3 days ago and still not applied\\)`));

  } finally { F.done(); }
});
