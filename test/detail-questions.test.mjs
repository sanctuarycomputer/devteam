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
  const F = multiFixture('detail-questions');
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
    // a rung-2 class would need a default; a detail question needs none
    const qd = asked(['--detail', '--class', 'release-scope', '--ticket', T, ...label, '--recommendation', 'Save', '--context', 'If you prefer "Store", it is a one-line follow-up.'], 'a detail question in a rung-2 class, no default');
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

    // 4. the owner differs after the merge: a follow-up is owed, named, and logged
    okIn(old, ['answer', qm, 'No items']);
    const findings = () => json(okIn(old, ['metrics', '--json'], SUP)).findings;
    const fu = findings().find((f) => f.kind === 'detail-follow-up' && f.subject === qm);
    assert.ok(fu, 'a different answer after the merge raises detail-follow-up');
    assert.equal(fu.severity, 'medium');
    const alone = runIn(old, ['detail', qm], SUP);
    assert.notEqual(alone.status, 0, 'a different answer needs what applies it');
    assert.match(alone.err, /name what applies it/);
    assert.match(runIn(old, ['detail', qm, '--applied-in', M], SUP).err, /merged with the recommendation/, 'too late to apply it in the merged ticket');
    const FU = 'console-03-copy-follow-up';
    F.ticket(FU);
    const act = okIn(old, ['detail', qm, '--follow-up', FU], SUP);
    const a = json(okIn(old, ['log', '--id', act, '--json']))[0];
    assert.equal(a.class, 'carry-answer');
    assert.deepEqual(a.refs, [qm, M, FU], 'the act links the question, the merged ticket and the follow-up');
    assert.ok(!findings().some((f) => f.kind === 'detail-follow-up' && f.subject === qm), 'logged: the finding goes');
    assert.match(runIn(old, ['detail', qm, '--chore', 'again'], SUP).err, /already logged/);

    // 5. the owner agrees: nothing to change, no follow-up taken, and logged
    const q2 = asked(['--detail', '--ticket', M, '--question', 'Should the list sort newest first?', '--recommendation', 'Newest first'], 'a second detail question');
    okIn(old, ['answer', q2, 'Newest first']);
    assert.ok(!findings().some((f) => f.kind === 'detail-follow-up' && f.subject === q2), 'a matching answer owes no follow-up');
    assert.equal(findings().find((f) => f.subject === q2 && f.kind === 'detail-answer')?.severity, 'low', 'only the log line is owed');
    for (const extra of [['--follow-up', FU], ['--chore', 'sort'], ['--applied-in', M]]) assert.match(runIn(old, ['detail', q2, ...extra], SUP).err, /no follow-up is owed/, `a matching answer refuses ${extra[0]}`);
    const same = json(okIn(old, ['log', '--id', okIn(old, ['detail', q2], SUP), '--json']))[0];
    assert.match(same.what, /nothing to change/);
    assert.deepEqual(same.refs, [q2, M]);

    // 6. the owner differs before the merge: its worker applies it in the PR
    const q3 = asked(['--detail', '--ticket', T, '--question', 'Should the label be bold?', '--recommendation', 'No'], 'a detail question on an unmerged ticket');
    okIn(old, ['answer', q3, 'Yes']);
    assert.match(findings().find((f) => f.kind === 'detail-follow-up' && f.subject === q3)?.suggestion ?? '', /before it merges/);
    assert.match(json(okIn(old, ['log', '--id', okIn(old, ['detail', q3, '--applied-in', T], SUP), '--json']))[0].what, new RegExp(`applied in ${T} before it merged`));
  } finally { F.done(); }
});
