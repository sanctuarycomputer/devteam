// Detail questions (ask --detail): a taste or detail question (copy, a label, a colour, a constant,
// an order, a default value) never blocks. The work is built and merged with the recommendation; a
// different answer after the merge is a small follow-up, logged with detail <qid>; a matching one
// changes nothing and is logged too. The owner, 2026-12-03: "I don't think my response should block
// any work ... You can just do a hot fix for that."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { json, multiFixture, review, write } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RATE = ['--stake', '1', '--urgency', '1'];
const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';

// A console ticket ready to merge (as merge-main-moved.test.mjs builds one): work, spec, plan,
// verification, a final review at the head, the supervisor's approvals and the PR file.
function ready(F, id) {
  F.ticket(id);
  const w = path.join(F.old, '.worktrees', id);
  F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
  const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
  write(path.join(tdir, 'spec.md'), '# spec\n');
  write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
  write(path.join(tdir, 'verification.md'), VERIF);
  write(path.join(w, 'src/main.js'), `${id}\n`);
  F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
  write(path.join(tdir, 'reviews/final-1.md'), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
  F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review'], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
  F.okIn(F.old, ['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  F.okIn(F.old, ['act', '--class', 'approve-plan', '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok'], SUP);
  write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n\n## Details\n\nThe save button reads "Save".\n`);
}

test('detail questions: never a wait, merged with the recommendation, and followed up only when the owner differs', () => {
  const F = multiFixture('detail-questions', { home: true });
  const { old, okIn, runIn } = F;
  try {
    const ask = (args) => runIn(old, ['ask', ...RATE, ...args], SUP);
    const refused = (args, re, why) => { const r = ask(args); assert.notEqual(r.status, 0, `${why}: asked anyway`); assert.match(r.err, re, why); };
    const asked = (args, why) => { const r = ask(args); assert.equal(r.status, 0, `${why}: ${r.err}`); return r.out.trim(); };
    const label = ['--question', 'Should the save button read "Save" or "Store"?'];
    const T = 'console-01-label';
    F.ticket(T);

    // 1. the flag: never with --blocks, never where silence can't be a yes, always with the recommendation
    refused(['--detail', '--blocks', T, '--ticket', T, ...label, '--recommendation', 'Save'], /--detail and --blocks, not both/, '--detail with --blocks');
    refused(['--detail', '--class', 'gate-change', '--reasons', 'owner-only', ...label, '--recommendation', 'Save'], /--detail: .*the owner's alone/, 'an owner-only class');
    refused(['--detail', '--kind', 'one-way-door', ...label, '--recommendation', 'Save'], /--detail: a one-way door/, 'a one-way door');
    refused(['--detail', '--reasons', 'one-way-door', ...label, '--recommendation', 'Save'], /--detail: a one-way door/, 'a one-way-door reason');
    refused(['--detail', '--kind', 'owner-action', ...label, '--recommendation', 'Save'], /--detail is for an owner-decision or a clarification/, 'an owner-action');
    refused(['--detail', '--ticket', T, ...label], /--detail needs --recommendation/, 'no recommendation');
    refused(['--detail', '--ticket', T, ...label, '--recommendation', 'Save', '--default', 'Save'], /--detail takes no --default/, 'a default');
    // only where going ahead is the supervisor's: never on the trust ladder below rung 3 (rung 1 asks
    // and waits, rung 2 asks with a default), never under another class, never for a reason that makes
    // the call the owner's
    const copy = ['--ticket', T, ...label, '--recommendation', 'Save'];
    for (const cls of ['release-production', 'production-migration']) {
      refused(['--detail', '--class', cls, '--reasons', 'below-rung', ...copy], new RegExp(`--detail: ${cls} is on rung 1 \\(ask\\): the supervisor isn't trusted to act on it`), `${cls} at rung 1`);
      refused(['--detail', '--class', cls, ...copy], /is on rung 1 \(ask\)/, `${cls} at rung 1, no reason`);
    }
    refused(['--detail', '--class', 'release-scope', ...copy], /--detail: release-scope is on rung 2 \(ask with a default\)/, 'a rung-2 class');
    refused(['--detail', '--class', 'contract-ruling', ...copy], /so this is yours to decide/, 'a constitutional class: the supervisor decides, no question');
    refused(['--detail', '--class', 'chore-start', ...copy], /--detail: a detail question carries no --class/, 'any other class');
    const m = okIn(old, ['send', 'supervisor', 'which label should the save button have?', '--kind', 'blocked'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: T });
    for (const r of ['below-rung', 'trust-evidence', 'missing-info', 'goals-conflict', 'goal-ambiguity', 'escalated']) refused(['--detail', '--reasons', r, ...(r === 'escalated' ? ['--re', m] : []), ...copy], new RegExp(`--detail: --reasons ${r} makes this the owner's call`), `reason ${r}`);
    refused(['--detail', '--reasons', 'one-way-door', ...copy], /--detail: a one-way door/, 'reason one-way-door');
    refused(['--detail', '--reasons', 'owner-only', ...copy], /--detail: an owner-only call is the owner's alone/, 'reason owner-only');
    refused(['--detail', '--reasons', 'serves-no-goal', '--stake', '3', ...copy], /--detail: this is a question only the owner's answer can settle/, 'reason serves-no-goal');
    refused(['--detail', ...label, '--recommendation', 'Save'], /--detail needs --ticket/, 'no ticket');
    refused(['--detail', '--ticket', 'console-99-none', ...label, '--recommendation', 'Save'], /--detail --ticket console-99-none: no such ticket/, 'a ticket not in the log');
    // a reversible in-code detail (a button's copy), no class: no default needed, low-confidence allowed
    const qd = asked(['--detail', '--reasons', 'low-confidence', '--confidence', '0.6', ...copy, '--context', 'If you prefer "Store", it is a one-line follow-up.'], 'a detail question about copy, no class, no default');
    // a clarification would need a default; a detail clarification needs none
    asked(['--detail', '--kind', 'clarification', '--ticket', T, '--question', 'Should the save button be blue or green?', '--recommendation', 'Blue'], 'a detail clarification, no default');
    const line = json(okIn(old, ['log', '--id', qd, '--json']))[0];
    assert.equal(line.detail, true, 'the question line says detail');
    assert.deepEqual(line.blocks ?? [], [], 'it blocks nothing');
    assert.match(okIn(old, ['questions', '--id', qd], SUP), /detail: blocks nothing/, 'questions says it blocks nothing');

    // 2. no waiting: never a hold's cause, whole or not, and never the ticket's next move
    for (const whole of [[], ['--whole', 'the label is the whole ticket']]) {
      const r = runIn(old, ['ticket', 'hold', T, '--reason', 'the label', '--for', qd, ...whole], SUP);
      assert.notEqual(r.status, 0, `a hold on a detail question ${whole.length ? 'with --whole' : ''}`);
      assert.match(r.err, /is a detail question: nothing waits on it/);
    }
    const moveOf = (id) => json(okIn(old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
    const mv = moveOf(T);
    assert.ok(mv, 'the ticket has a move');
    assert.notEqual(mv.holder, 'owner', `the ticket's move is not the owner's (${mv.move})`);
    assert.ok(!(mv.ref?.kind === 'q' && mv.ref.id === qd), 'the move does not wait on the detail question');
    // the same question asked without --detail is a wait: the contrast the move reads
    const T0 = 'console-00-plain';
    F.ticket(T0);
    const q0 = asked(['--ticket', T0, '--question', 'Should the cancel button read "Cancel" or "Back"?', '--recommendation', 'Cancel'], 'a plain question about a ticket');
    assert.equal(moveOf(T0).holder, 'owner', 'a plain question on a ticket is the owner\'s move');
    assert.equal(moveOf(T0).ref?.id, q0);
    assert.ok(json(okIn(old, ['ready', '--json'], SUP)).ready.some((r) => r.id === T), 'ready lists the ticket with its detail question open');

    // 3. it never gates merge: a ready ticket merges while its detail question is open
    const M = 'console-02-copy';
    ready(F, M);
    const qm = asked(['--detail', '--ticket', M, '--question', 'Should the empty list say "Nothing yet" or "No items"?', '--recommendation', 'Nothing yet'], 'a detail question on a ready ticket');
    assert.equal(runIn(old, ['detail', qm], SUP).status === 0, false, 'detail refuses an open question');
    assert.match(runIn(old, ['detail', qm], SUP).err, /still open: nothing waits on it/);
    assert.match(okIn(old, ['merge', M], SUP), new RegExp(`merged ticket/${M}`), 'merged with the detail question open');

    // 4. the owner differs after the merge: a follow-up is owed, named, checked, and up until it merges
    const OLD = 'console-04-old';
    ready(F, OLD);
    okIn(old, ['merge', OLD], SUP);
    okIn(old, ['answer', qm, 'No items']);
    const findings = () => json(okIn(old, ['metrics', '--json'], SUP)).findings;
    const finding = (q) => findings().find((f) => f.kind === 'detail-follow-up' && f.subject === q);
    const fu = finding(qm);
    assert.ok(fu, 'a different answer after the merge raises detail-follow-up');
    assert.equal(fu.severity, 'medium');
    // the finding shows the owner's words and the commands to record a reading; never answer --read
    assert.match(fu.detail, new RegExp(`the owner answered "No items" to detail question ${qm}; ${M} was built with "Nothing yet", and ${M} merged`));
    // words: the supervisor reads them (round 8): --agrees with its reading, else what applies them, or
    // --no-change after the merge when what shipped already is their choice
    assert.match(fu.suggestion, new RegExp(`read their words, then record one: detail ${qm} --agrees --read "<your one-line reading of them>" if they agree with "Nothing yet"`));
    assert.match(fu.suggestion, new RegExp(`or, if what ${M} shipped already is their choice: detail ${qm} --no-change "<why>"`));
    assert.match(fu.suggestion, new RegExp(`--chore <slug> \\(chore start <slug> --for ${qm} first\\)`));
    assert.doesNotMatch(fu.suggestion, /answer .*--read/);
    const dq = (q, args) => runIn(old, ['detail', q, ...args], SUP);
    const alone = dq(qm, []);
    assert.notEqual(alone.status, 0, 'a different answer needs a reading');
    assert.match(alone.err, /Read their words, then record one: --agrees --read "<your one-line reading>" if they agree with "Nothing yet" .*: --follow-up <ticket-id>/);
    assert.match(dq(qm, ['--applied-in', M]).err, /merged with the recommendation/, 'too late to apply it in the merged ticket');
    // what it names must be real work that can still land after the answer
    assert.match(dq(qm, ['--chore', 'never-made']).err, /--chore never-made: no chore-never-made branch here or on origin/, 'a chore that does not exist');
    assert.match(dq(qm, ['--follow-up', 'console-99-none']).err, /no such ticket/);
    assert.match(dq(qm, ['--follow-up', OLD]).err, new RegExp(`--follow-up ${OLD}: ${OLD} merged before the owner answered`), 'a ticket merged before the answer');
    assert.match(dq(qm, ['--follow-up', T0]).err, new RegExp(`--follow-up ${T0}: ${T0} was added before the owner answered`), 'an unrelated ticket that will merge anyway');
    const FU = 'console-03-copy-follow-up';
    const FU2 = 'console-06-copy-follow-up-2';
    F.ticket(FU);
    ready(F, FU2);
    const GONE = 'console-05-gone';
    F.ticket(GONE);
    okIn(old, ['ticket', 'set', GONE, '--json', JSON.stringify({ superseded_by: FU2 })], SUP);
    assert.match(dq(qm, ['--follow-up', GONE]).err, new RegExp(`--follow-up ${GONE}: ${GONE} was superseded`), 'a superseded ticket');
    // a ticket on a parked goal (only the owner parks one)
    const O = okIn(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the parked goal came from'], SUP).split('\n')[0].trim();
    const G = okIn(old, ['goal', 'add', '--title', 'Later', '--outcome', 'it works', '--priority', '1', '--from', O], SUP);
    okIn(old, ['feature', 'add', 'later', '--json', JSON.stringify({ title: 'later', goals: [G], stories: [{ id: 'LT-S1', text: 'x', release: 'v1.0.0' }] })], SUP);
    const PARKED = 'console-07-parked';
    okIn(old, ['ticket', 'add', PARKED, '--json', JSON.stringify({ title: PARKED, feature: 'later', component: 'console', kind: 'build', size: 'S', risk: 'normal', serves: ['LT-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })], SUP);
    okIn(old, ['goal', 'hold', G, 'park', '--owner']);
    assert.match(dq(qm, ['--follow-up', PARKED]).err, new RegExp(`--follow-up ${PARKED}: ${PARKED} is on a parked goal`), 'a parked ticket');
    const act = okIn(old, ['detail', qm, '--follow-up', FU], SUP);
    const a = json(okIn(old, ['log', '--id', act, '--json']))[0];
    assert.equal(a.class, 'carry-answer');
    assert.deepEqual(a.refs, [qm, M, FU], 'the act links the question, the merged ticket and the follow-up');
    // named, not merged: the finding stays, low, until the follow-up merges
    assert.equal(finding(qm)?.severity, 'low', 'named but not merged: still up, low');
    assert.match(finding(qm).detail, new RegExp(`${FU} applies the answer and hasn't merged`));
    assert.match(dq(qm, ['--chore', 'again']).err, /already logged .*: console-03-copy-follow-up applies it/);
    // the follow-up superseded: it will never land, so the finding is back and another is named
    okIn(old, ['ticket', 'set', FU, '--json', JSON.stringify({ superseded_by: FU2 })], SUP);
    assert.equal(finding(qm)?.severity, 'medium', 'its follow-up superseded: up again');
    assert.match(finding(qm).detail, new RegExp(`${FU} was superseded: nothing applies the answer`));
    assert.match(dq(qm, []).err, new RegExp(`and ${FU} was superseded, so it won't apply it`));
    assert.match(dq(qm, ['--agrees']).err, /already read as differing/, 'read as differing once: no agreeing now');
    okIn(old, ['detail', qm, '--follow-up', FU2], SUP);
    assert.equal(finding(qm)?.severity, 'low');
    assert.match(okIn(old, ['merge', FU2], SUP), new RegExp(`merged ticket/${FU2}`));
    assert.equal(finding(qm), undefined, 'the follow-up merged: the finding goes');
    assert.match(dq(qm, ['--chore', 'again']).err, /already logged/);

    // 4b. a chore applies it: it must be started for this answer (after it, --for the question), so a
    // chore merged or dropped before the answer applies nothing; the finding goes once it merges, and
    // a dropped one is back
    const q4 = asked(['--detail', '--ticket', M, '--question', 'Should the empty list be grey?', '--recommendation', 'Grey'], 'a detail question on a merged ticket');
    for (const c of ['early', 'gone-early', 'relabel', 'recolour']) F.g(['branch', `chore-${c}`, 'HEAD'], old);
    okIn(old, ['act', '--class', 'merge-chore', '--refs', 'chore-early', '--', `merged chore-early at ${F.g(['rev-parse', 'HEAD'], old)}`], SUP);
    okIn(old, ['chore', 'drop', 'gone-early', '--reason', 'not needed'], SUP);
    okIn(old, ['answer', q4, 'Black']);
    assert.match(dq(q4, ['--chore', 'early']).err, /--chore early: chore-early merged before the owner answered, so it doesn't apply it; start it for this answer \(chore start early --fresh --for /, 'a chore merged before the answer');
    assert.match(dq(q4, ['--chore', 'gone-early']).err, /--chore gone-early: chore-gone-early was dropped before the owner answered/, 'a chore dropped before the answer');
    assert.match(dq(q4, ['--chore', 'relabel']).err, /--chore relabel: chore-relabel was not started for this answer/, 'a chore not started for it');
    okIn(old, ['chore', 'adopt', 'relabel', '--for', q4], SUP);
    okIn(old, ['detail', q4, '--chore', 'relabel'], SUP);
    assert.equal(finding(q4)?.severity, 'low', 'a chore named, not merged');
    okIn(old, ['chore', 'drop', 'relabel', '--reason', 'folded into another'], SUP);
    assert.equal(finding(q4)?.severity, 'medium', 'the chore dropped: up again');
    assert.match(finding(q4).detail, /chore-relabel was dropped/);
    assert.match(dq(q4, ['--chore', 'relabel']).err, /--chore relabel: chore-relabel was dropped/, 'a dropped chore is no follow-up');
    okIn(old, ['chore', 'adopt', 'recolour', '--for', q4], SUP);
    okIn(old, ['detail', q4, '--chore', 'recolour'], SUP);
    assert.equal(finding(q4)?.severity, 'low');
    okIn(old, ['act', '--class', 'merge-chore', '--refs', 'chore-recolour', '--', `merged chore-recolour at ${F.g(['rev-parse', 'HEAD'], old)}`], SUP);
    assert.equal(finding(q4), undefined, 'the chore merged: the finding goes');
    // a chore merged before the answer, started again for it: only a merge after that start lands it
    const q7 = asked(['--detail', '--ticket', M, '--question', 'Should the empty list be italic?', '--recommendation', 'No'], 'a detail question for a restarted chore');
    okIn(old, ['answer', q7, 'Yes']);
    okIn(old, ['chore', 'adopt', 'early', '--for', q7], SUP);
    okIn(old, ['detail', q7, '--chore', 'early'], SUP);
    assert.equal(finding(q7)?.severity, 'low', 'its merge before the answer is not this answer landing');

    // 4c. the owner's words beside the pick, or in place of one, are read before anything is settled
    // the pick with a note that changes it: not a match; the reading is a follow-up
    const q5 = asked(['--detail', '--ticket', M, '--question', 'Should the save button read "Save" or "Store"?', '--options', 'Save', 'Store', '--recommendation', 'Save'], 'a detail question with options');
    okIn(old, ['answer', q5, 'Save — but write it as "Save draft"']);
    assert.equal(findings().find((f) => f.kind === 'detail-answer' && f.subject === q5), undefined, 'a pick with a note is no match');
    assert.equal(finding(q5)?.severity, 'medium');
    assert.match(finding(q5).detail, /the owner answered "Save — but write it as "Save draft"" to detail question/);
    assert.match(dq(q5, []).err, /Read their words, then record one: --agrees --read/);
    const FU5 = 'console-08-save-draft';
    F.ticket(FU5);
    okIn(old, ['detail', q5, '--follow-up', FU5], SUP);
    assert.equal(finding(q5)?.severity, 'low', 'its follow-up named');
    // words that agree, recorded from chat: read as agreeing, the words cited and the reading beside
    // them, nothing owed (round 8: the supervisor's reading, detail-questions.round8.test.mjs)
    const q6 = asked(['--detail', '--ticket', M, '--question', 'Can you approve the copy "Saved" on the toast?', '--recommendation', 'Saved'], 'a detail question with no options');
    okIn(old, ['answer', q6, 'Saved', '--from-chat', '--said', 'Yes, Saved is fine'], SUP);
    assert.equal(finding(q6)?.severity, 'medium', 'free words wait for a reading');
    assert.match(finding(q6).suggestion, new RegExp(`detail ${q6} --agrees --read`));
    const ag = json(okIn(old, ['log', '--id', okIn(old, ['detail', q6, '--agrees', '--read', 'they said yes to Saved'], SUP), '--json']))[0];
    assert.match(ag.what, /reads the owner's words for detail question .*, "Saved" \(their words: "Yes, Saved is fine"\), as agreeing with the recommendation "Saved" .*: "they said yes to Saved"; nothing to change/);
    assert.equal(finding(q6), undefined, 'read as agreeing: nothing owed');
    assert.match(dq(q6, ['--agrees', '--read', 'again']).err, /already logged/);

    // 5. the owner agrees: nothing to change, no follow-up taken, and settled by the kit (round 8: no
    // supervisor step; detail alone still writes its act)
    const q2 = asked(['--detail', '--ticket', M, '--question', 'Should the list sort newest first?', '--recommendation', 'Newest first'], 'a second detail question');
    okIn(old, ['answer', q2, 'Newest first']);
    assert.ok(!findings().some((f) => f.kind === 'detail-follow-up' && f.subject === q2), 'a matching answer owes no follow-up');
    assert.ok(!findings().some((f) => f.subject === q2), 'nor a log line: the kit settles it');
    for (const extra of [['--agrees', '--read', 'yes'], ['--no-change', 'same'], ['--follow-up', FU], ['--chore', 'sort'], ['--applied-in', M]]) assert.match(runIn(old, ['detail', q2, ...extra], SUP).err, /no follow-up is owed/, `a matching answer refuses ${extra[0]}`);
    const same = json(okIn(old, ['log', '--id', okIn(old, ['detail', q2], SUP), '--json']))[0];
    assert.match(same.what, /nothing to change/);
    assert.deepEqual(same.refs, [q2, M]);
    assert.ok(!findings().some((f) => f.subject === q2), 'logged: nothing left');

    // 6. the owner differs before the merge: its worker applies it in the PR, up until it merges
    const q3 = asked(['--detail', '--ticket', T, '--question', 'Should the label be bold?', '--recommendation', 'No'], 'a detail question on an unmerged ticket');
    okIn(old, ['answer', q3, 'Yes']);
    assert.match(finding(q3)?.suggestion ?? '', /before it merges/);
    assert.match(json(okIn(old, ['log', '--id', okIn(old, ['detail', q3, '--applied-in', T], SUP), '--json']))[0].what, new RegExp(`will apply it in ${T} before it merges`));
    assert.equal(finding(q3)?.severity, 'low', 'applied in its ticket, not merged: still up, low');
    // its ticket superseded: the answer never lands there; a follow-up applies it instead
    okIn(old, ['ticket', 'set', T, '--json', JSON.stringify({ superseded_by: FU2 })], SUP);
    assert.equal(finding(q3)?.severity, 'medium');
    assert.match(finding(q3).detail, new RegExp(`${T} was superseded`));
    assert.match(dq(q3, ['--applied-in', T]).err, new RegExp(`--applied-in ${T}: ${T} won't merge \\(superseded\\)`));

    // a superseded ticket is no place to apply it: a different answer is a follow-up
    const qGone = asked(['--detail', '--ticket', GONE, '--question', 'Should the title of the settings page be shorter?', '--recommendation', 'No'], `a detail question on ${GONE}`);
    okIn(old, ['answer', qGone, 'Yes']);
    assert.doesNotMatch(finding(qGone)?.suggestion ?? '', /before it merges/, `${GONE}: not applied in a ticket that won't merge`);
    assert.match(finding(qGone).detail, new RegExp(`${GONE} won't merge`));
    assert.match(dq(qGone, ['--applied-in', GONE]).err, new RegExp(`--applied-in ${GONE}: ${GONE} won't merge`));
    // round 11 (V2) changed the parked case: a ticket on a parked goal can still merge once the goal
    // runs, so it waits on the goal (low, nothing ages) and --applied-in takes it; round 4 read it as
    // won't merge, which left a high finding with no honest exit while the goal was parked
    const qPark = asked(['--detail', '--ticket', PARKED, '--question', 'Should the title of the later page be shorter?', '--recommendation', 'No'], `a detail question on ${PARKED}`);
    okIn(old, ['answer', qPark, 'Yes']);
    assert.equal(finding(qPark)?.severity, 'low', `${PARKED}: parked, low`);
    assert.match(finding(qPark).suggestion, /before it merges, once its goal runs again/, `${PARKED}: applied once its goal runs`);
    assert.match(okIn(old, ['detail', qPark, '--applied-in', PARKED], SUP), /^a-/, `${PARKED}: --applied-in taken`);
  } finally { F.done(); }
});
