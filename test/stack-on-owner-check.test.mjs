// Building on work that waits only on the owner's check (the owner, 2026-12-03, in the operator's
// terminal: "yes you can should start building off of work that hasnt passed my check yet"). A ticket
// whose one unmerged dependency is finished (its worker at awaiting-word, its final review APPROVE at
// its head) and waits for nothing but an open owner question starts on that dependency's head:
// ready shows it as stacked, status marks it, it can't merge before its base, and a base that moves,
// is sent back, is declined or lands flags it. Run with TMUX unset unless tmux is here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, write, review } from './lib/kit.mjs';
import { fleet } from './lib/stack-fleet.mjs';
import { readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { lander } from './lib/done-elsewhere.mjs';

test('a dependent stacks only on a finished dependency that waits on nothing but an open owner question', () => {
  const S = fleet('stack-ready');
  const { F } = S;
  try {
    const head = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    S.approve('b-01-base');
    assert.equal(S.row('s-02-stacked'), null, 'finished, but nothing of the owner holds it: it waits on the supervisor\'s merge, so no stack');
    const q = S.ask('b-01-base');
    const r = S.row('s-02-stacked');
    assert.ok(r, 'ready lists it once the base waits on the owner');
    assert.equal(r.mode, 'stacked');
    assert.equal(r.stacked_on, 'b-01-base');
    assert.equal(r.base, head, 'on the base\'s approved head');
    assert.deepEqual(r.owner_check, [q]);
    assert.equal(r.overlaps_active, undefined, 'its base\'s overlap never holds it: it starts on the base\'s files');
    assert.match(F.sup(['ready']), new RegExp(`stacked +s-02-stacked .*on ticket/b-01-base at ${head.slice(0, 8)}, which waits only on the owner: ${q}`));
    // a branch of its own: at main (a plan-ahead start that stopped cut it), it still stacks; with work
    // of its own past main (outside its records) it continues from that, never on the base
    const mainSha = F.g(['rev-parse', 'origin/main'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/s-02-stacked', mainSha], F.old);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked', 'a branch at main has nothing to continue from');
    const own = F.g(['commit-tree', `${head}^{tree}`, '-p', mainSha, '-m', 'its own work'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/s-02-stacked', own], F.old);
    assert.notEqual(S.row('s-02-stacked')?.mode, 'stacked', 'work of its own past main: not stacked');
    const empty = F.g(['commit-tree', `${mainSha}^{tree}`, '-p', mainSha, '-m', 'nothing'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/s-02-stacked', empty], F.old);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked', 'a commit that changes nothing is no work of its own');
    F.g(['update-ref', '-d', 'refs/heads/ticket/s-02-stacked'], F.old);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    assert.equal(S.row('x-04-two'), null, 'two unmerged dependencies: never stacked (one base per worktree)');
    assert.equal(S.row('d-05-deep'), null, 'behind the stacked ticket: depth 1, never a stack on a stack');
    S.branch('g-06-mid', 'origin/main', { 'web/g/z.js': 'z\n' });
    S.approve('g-06-mid');
    S.phase('g-06-mid', null, 'starting'); S.phase('g-06-mid', 'starting', 'build'); S.phase('g-06-mid', 'build', 'awaiting-word');
    F.sup(['ask', '--kind', 'owner-action', '--ticket', 'g-06-mid', '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Open the settings screen on your tablet: do the new toggles show?']);
    assert.equal(S.row('h-07-top'), null, 'a finished base waiting on the owner, itself on an unmerged ticket: stacks are one deep');
    // idle capacity offers it, and its next move is a start
    const all = JSON.parse(F.sup(['metrics', '--json'])).findings;
    if (!all.some((f) => f.kind === 'memory-full')) assert.match(all.find((f) => f.kind === 'idle-capacity' && /ready$/.test(f.subject))?.suggestion ?? '', /s-02-stacked/);
    // a held base: an open question qualifies, anything else does not
    const hold = (...causes) => F.sup(['ticket', 'hold', 'b-01-base', '--reason', 'the owner checks it', '--for', ...causes, '--whole', 'the check is of the whole ticket']);
    hold(q);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked', 'held only for the owner\'s open question');
    hold(q, 'c-03-other');
    assert.equal(S.row('s-02-stacked'), null, 'held for a ticket too: not only the owner\'s');
    F.sup(['ticket', 'release', 'b-01-base']);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    // a CHANGES at the head, or a review behind it: not finished
    S.finalReview('b-01-base', 'CHANGES', 2);
    assert.equal(S.row('s-02-stacked'), null, 'a CHANGES final review never qualifies');
    S.finalReview('b-01-base', 'APPROVE', 3);
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    S.commit('b-01-base', 'web/a/x.js', 'changed after its review\n');
    assert.equal(S.row('s-02-stacked'), null, 'a head past its approving review is not finished');
    const h4 = S.finalReview('b-01-base', 'APPROVE', 4);
    assert.equal(S.row('s-02-stacked')?.base, h4);
    // the merge gate's own review rules (checkTicket): what check-ticket refuses never stacks
    const checks = () => F.run(F.old, ['check-ticket', 'b-01-base'], S.SUP).status === 0;
    assert.ok(checks());
    F.sup(['ticket', 'set', 'b-01-base', '--json', JSON.stringify({ risk: 'high' })]);
    assert.ok(!checks());
    assert.equal(S.row('s-02-stacked'), null, 'a high-risk base with one named approver: check-ticket wants two');
    const w = S.wts['b-01-base'];
    write(path.join(w, 'docs/devteam/project/tickets/b-01-base/reviews/final-4b.md'), review('reviewer-c', h4));
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review 4b'], w); F.g(['push', '-q', 'origin', 'ticket/b-01-base'], w);
    assert.ok(checks());
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked', 'two named approvers: it stacks');
    F.sup(['ticket', 'set', 'b-01-base', '--json', JSON.stringify({ risk: 'normal' })]);
    const h5 = F.g(['rev-parse', 'HEAD'], w);
    write(path.join(w, 'docs/devteam/project/tickets/b-01-base/reviews/final-5.md'), `| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n\nVerdict: APPROVE ${h5}\n`);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review 5, unnamed'], w); F.g(['push', '-q', 'origin', 'ticket/b-01-base'], w);
    assert.ok(!checks());
    assert.equal(S.row('s-02-stacked'), null, 'the latest review unnamed: it counts for nothing');
    const h6 = F.g(['rev-parse', 'HEAD'], w);
    write(path.join(w, 'docs/devteam/project/tickets/b-01-base/reviews/final-6.md'), `- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Important | r | w | a real gap | |\n\nVerdict: APPROVE ${h6}\n`);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'review 6, open finding'], w); F.g(['push', '-q', 'origin', 'ticket/b-01-base'], w);
    assert.ok(!checks());
    assert.equal(S.row('s-02-stacked'), null, 'an Important finding with no disposition');
    write(path.join(w, 'docs/devteam/project/tickets/b-01-base/reviews/final-6.md'), fs.readFileSync(path.join(w, 'docs/devteam/project/tickets/b-01-base/reviews/final-6.md'), 'utf8').replace('a real gap | |', 'a real gap | fixed |'));
    F.g(['add', '-A'], w); F.g(['commit', '-qm', 'dispose F1'], w); F.g(['push', '-q', 'origin', 'ticket/b-01-base'], w);
    S.finalReview('b-01-base', 'APPROVE', 7);
    assert.ok(checks());
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    // back to building: not finished
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.equal(S.row('s-02-stacked'), null, 'a base sent back to build never qualifies');
    S.phase('b-01-base', 'build', 'awaiting-word');
    // the owner answers: no open question, so nothing new stacks (it waits on the supervisor's merge)
    S.pass(q);
    assert.equal(S.row('s-02-stacked'), null, 'answered: no longer waiting on the owner');
    // a non-pass since it last asked for the word holds a new stack back, even with a new question open
    const q2 = S.ask('b-01-base');
    assert.equal(S.row('s-02-stacked')?.mode, 'stacked');
    S.words(q2, 'The audio still drops when I lock the phone, please fix it');
    S.ask('b-01-base');
    assert.equal(S.row('s-02-stacked'), null, 'the owner\'s words since it asked: never stacked on');
  } finally { F.done(); }
});

test('a stacked ticket shows in status, can\'t merge before its base, and is flagged when its base moves, is declined, is sent back or lands', () => {
  const S = fleet('stack-flags');
  const { F } = S;
  try {
    const base = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    S.approve('b-01-base');
    const q = S.ask('b-01-base');
    assert.equal(S.row('s-02-stacked')?.base, base);
    // the stacked worker, started on the base's head, finishes its own work
    S.madeStacked('s-02-stacked', 'b-01-base', base);
    S.branch('s-02-stacked', base, { 'web/s/y.js': 'y\n' });
    S.phase('s-02-stacked', null, 'starting'); S.phase('s-02-stacked', 'starting', 'build');
    S.approve('s-02-stacked');
    const st = S.statusRow('s-02-stacked');
    assert.deepEqual(st.stacked_on, { ticket: 'b-01-base', base, state: 'awaiting', flags: [] });
    assert.equal(st.stage, 'in-review');
    assert.match(F.sup(['status']).split('\n').find((l) => / s-02-stacked /.test(l)), /\[stacked on b-01-base, awaiting the owner's check\]/);
    assert.equal(S.statusRow('b-01-base').stacked_on, undefined, 'the key only on a stacked row');
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // it can't merge before its base: refused, nothing lands
    const m = F.run(F.old, ['merge', 's-02-stacked', '--no-gates'], S.SUP);
    assert.notEqual(m.status, 0);
    assert.match(`${m.out}\n${m.err}`, /it is stacked on b-01-base, which hasn't merged: it waits for b-01-base to merge/);
    assert.doesNotMatch(`${m.out}\n${m.err}`, /merge it first/);
    // the base moves (a review record only: still finished), so the stacked one must take it in
    const moved = S.finalReview('b-01-base', 'APPROVE', 2);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-moved']);
    assert.deepEqual(S.statusRow('s-02-stacked').stacked_on.flags, ['stacked-base-moved']);
    F.g(['merge', '-q', '--no-edit', moved], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 2);
    assert.deepEqual(S.findings('s-02-stacked'), [], 'holding the new head clears it');
    // sent back to build with no word from the owner: no longer finished, so flagged; back to the
    // owner unchanged, it is finished again and the flag clears
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    S.phase('b-01-base', 'build', 'awaiting-word');
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // the owner's words that aren't their pass: flagged at once, whatever they say, and merge refuses
    S.words(q, 'The audio still drops when I lock the phone, please fix it');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    const said = (r) => `${r.out}\n${r.err}`;
    assert.match(said(F.run(F.old, ['merge', 's-02-stacked', '--dry-run', '--no-gates'], S.SUP)), /stacked on b-01-base: stacked-base-rejected/);
    // the base asks for the word again with nothing changed: the owner's no still stands
    S.phase('b-01-base', 'awaiting-word', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected'], 'the same head asking again spends no no');
    // the base is sent back to build: still rejected; reworked, re-asked and finished again, the old
    // no is spent, and only the move is left to take in
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    S.commit('b-01-base', 'web/a/x.js', 'fixed\n');
    const fixed = S.finalReview('b-01-base', 'APPROVE', 3);
    S.phase('b-01-base', 'build', 'awaiting-word');
    const q2 = S.ask('b-01-base');
    assert.deepEqual(S.findings('s-02-stacked'), [], 'declined before on this stack: never moved until the owner passes that head');
    S.pass(q2);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-moved']);
    assert.match(said(F.run(F.old, ['merge', 's-02-stacked', '--dry-run', '--no-gates'], S.SUP)), /stacked on b-01-base: stacked-base-moved/);
    F.g(['merge', '-q', '--no-edit', fixed], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 3);
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // the owner's pass (above): the base merges, and the stacked one must hold that merge before it can
    assert.deepEqual(S.findings('s-02-stacked'), [], 'the pass flags nothing');
    F.sup(['merge', 'b-01-base', '--no-gates']);
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-landed']);
    const again = F.run(F.old, ['merge', 's-02-stacked', '--dry-run', '--no-gates'], S.SUP);
    assert.notEqual(again.status, 0);
    assert.match(`${again.out}\n${again.err}`, /stacked on b-01-base, which has merged, and [0-9a-f]{12} doesn't hold that merge/);
    // finished and waiting on the owner, but not holding its own base's merge: nothing stacks on it
    S.phase('s-02-stacked', 'starting', 'awaiting-word');
    F.sup(['ask', '--kind', 'owner-action', '--ticket', 's-02-stacked', '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Open the queue page on your phone: does the new list show?']);
    assert.equal(S.row('d-05-deep'), null, 'a once-stacked base that hasn\'t taken its base\'s merge in is not finished');
    F.g(['fetch', '-q', 'origin'], S.wts['s-02-stacked']);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 4);
    assert.deepEqual(S.findings('s-02-stacked'), []);
    assert.equal(S.row('d-05-deep')?.mode, 'stacked', 'holding it, it is a base like any other');
    assert.equal(S.statusRow('s-02-stacked').stacked_on, undefined, 'its base merged and held: the stack ended');
    F.sup(['merge', 's-02-stacked', '--no-gates']);
    assert.ok(S.statusRow('s-02-stacked').merge_sha, 'it lands after its base');
  } finally { F.done(); }
});

test('worker <id> starts a stacked ticket from its base\'s head, not main, and says so', { skip: !hasTmux && 'no tmux' }, () => {
  const S = fleet('stack-start');
  const { F } = S;
  try {
    const base = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    S.approve('b-01-base');
    const q = S.ask('b-01-base');
    // a plan-ahead start that stopped left its branch at main, pushed: nothing to continue from, so it stacks
    const mainSha = F.g(['rev-parse', 'origin/main'], F.old);
    F.g(['push', '-q', 'origin', `${mainSha}:refs/heads/ticket/s-02-stacked`], F.old);
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/s-02-stacked', mainSha], F.old);
    const started = F.run(F.old, ['worker', 's-02-stacked'], S.SUP);
    assert.equal(started.status, 0, S.said(started));
    const said = S.said(started);
    assert.match(said, new RegExp(`ticket/s-02-stacked here \\(${mainSha.slice(0, 8)}\\) holds nothing ticket/b-01-base's head doesn't, so it starts at that head \\(${base.slice(0, 8)}\\), stacked on b-01-base`), 'the warning names the base\'s head');
    assert.match(said, /made worker s-02-stacked/);
    const wt = path.join(F.old, '.worktrees', 's-02-stacked');
    assert.equal(F.g(['rev-parse', 'HEAD'], wt), base, 'its worktree starts at the base\'s head');
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && /^made worker s-02-stacked /.test(a.what)).pop();
    assert.equal(act.stacked_on, 'b-01-base');
    assert.equal(act.stack_base, base);
    assert.match(act.what, new RegExp(`stacked on ticket/b-01-base at ${base.slice(0, 8)} \\(waits only on the owner: ${q}\\)`));
    assert.match(fs.readFileSync(path.join(F.old, 'docs/devteam/run/prompts/s-02-stacked.txt'), 'utf8'), /Stacked: this ticket's branch starts from ticket\/b-01-base/);
    assert.equal(S.statusRow('s-02-stacked').stacked_on.ticket, 'b-01-base');
    // its worktree removed, a start again says it is still stacked, and keeps its branch
    F.sup(['worker', 's-02-stacked', '--remove', '--force']);
    assert.match(F.sup(['worker', 's-02-stacked']), /s-02-stacked restarts from ticket\/s-02-stacked, still stacked on ticket\/b-01-base \(at [0-9a-f]{8} when it started\)/);
    assert.equal(F.g(['rev-parse', 'HEAD'], wt), base);
    // a ticket on that base whose own branch has commits of its own: worker says why it isn't stacked
    S.add('e-09-own', ['web/e/**'], ['b-01-base']);
    const own9 = F.g(['commit-tree', `${base}^{tree}`, '-p', mainSha, '-m', 'its own work'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/e-09-own', own9], F.old);
    assert.match(S.said(F.run(F.old, ['worker', 'e-09-own'], S.SUP)), /e-09-own starts from ticket\/e-09-own, which has work of its own past main, so it is not stacked on its unmerged dependency/);
    // a fresh start later (--resume) says what holds now, never the first start's words
    const prompt = () => fs.readFileSync(path.join(F.old, 'docs/devteam/run/prompts/s-02-stacked.txt'), 'utf8');
    S.pass(q);
    F.sup(['worker', 's-02-stacked', '--resume', '--force']);
    assert.match(prompt(), /the owner has passed b-01-base and it waits to merge\. Keep building on it/);
    assert.doesNotMatch(prompt(), /waits only on the owner's check/);
    // a base commit before its re-review: sent back, so the prompt says merge none of it in
    S.commit('b-01-base', 'web/a/x.js', 'x, changed after the pass\n');
    F.sup(['worker', 's-02-stacked', '--resume', '--force']);
    assert.match(prompt(), /Now: stacked-base-rejected: b-01-base, its stack base, was sent back.*merge none of them in, until it is finished again/);
    assert.doesNotMatch(prompt(), /merge ticket\/b-01-base/);
    // re-reviewed at that head: finished again, so it moved, and the prompt names the head to merge
    const again = S.finalReview('b-01-base', 'APPROVE', 2);
    // finished again at a head the owner hasn't passed: reworked, nothing to merge yet
    F.sup(['worker', 's-02-stacked', '--resume', '--force']);
    assert.doesNotMatch(prompt(), /merge ticket\/b-01-base/);
    // asked for the word at that head and passed: now it moved
    S.phase('b-01-base', 'awaiting-word', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    S.pass(S.ask('b-01-base'));
    F.sup(['worker', 's-02-stacked', '--resume', '--force']);
    assert.match(prompt(), new RegExp(`Now: stacked-base-moved: ticket/b-01-base is finished again at ${again.slice(0, 8)}, which ticket/s-02-stacked doesn't hold.*; merge ticket/b-01-base at ${again.slice(0, 8)} into ticket/s-02-stacked`));
    assert.doesNotMatch(prompt(), /Build on it|Keep building on it/);
    // unstacked on the owner's no: a fresh start names the carry flag and its step, and the fresh review owed
    const no = S.ask('b-01-base');
    S.pick(no, 'Still broken');
    S.unstack('s-02-stacked', no);
    F.sup(['worker', 's-02-stacked', '--resume', '--force']);
    assert.match(prompt(), /Was stacked: this ticket's branch started from ticket\/b-01-base at [0-9a-f]{8}, not main, and that stack ended\. Now: stack-check: its stack on b-01-base ended without b-01-base merging/);
    // the worker is never told to run unstack (the supervisor's) or to stop
    const words = prompt().slice(prompt().indexOf('Was stacked:'));
    assert.doesNotMatch(words, /\brun unstack\b|\bstop\b/i);
    assert.match(prompt(), /run a fresh full final review of main\.\.\.HEAD at your head, its reviewer told to check none of b-01-base's content that main never got is carried and its record saying "- Stack check: b-01-base" and quoting each line merge lists/);
    // a ticket with commits of its own and an unmerged dependency starts from them, and says it isn't stacked
    const own = F.g(['commit-tree', `${mainSha}^{tree}`, '-p', mainSha, '-m', 'its own plan'], F.old);
    F.g(['update-ref', 'refs/heads/ticket/d-05-deep', own], F.old);
    const d5 = F.run(F.old, ['worker', 'd-05-deep'], S.SUP);
    // its dependency could never be stacked on: nothing to say about stacking
    assert.doesNotMatch(S.said(d5), /not stacked/);
    // an unstacked ticket still starts from main
    F.sup(['worker', 'c-03-other']);
    assert.equal(F.g(['rev-parse', 'HEAD'], path.join(F.old, '.worktrees', 'c-03-other')), F.g(['rev-parse', 'origin/main'], F.old));
  } finally { F.done(); }
});

// A base whose records are in home is refused (its records and its code are two heads): check-ticket
// passes it, and still nothing stacks on it.
test('a base whose records are in home is never stacked on', () => {
  const F = recordsFixture('stack-records-home');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    const id = 'console-01-base';
    readyInHome(F, id);
    F.ticket('console-02-top', { depends_on: [id], touches: ['src/other/**'] });
    const w = path.join(F.old, '.worktrees', id);
    for (const to of ['build', 'awaiting-word']) F.okIn(w, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    F.okIn(F.old, ['ask', '--kind', 'owner-action', '--ticket', id, '--stake', '2', '--urgency', '2', '--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }]), '--recommendation', 'Done', '--question', 'Open the console on your laptop: does the new panel load?'], SUP);
    assert.equal(F.runIn(F.old, ['check-ticket', id], SUP).status, 0, 'check-ticket passes it');
    const r = JSON.parse(F.okIn(F.old, ['ready', '--json'], SUP)).ready.find((x) => x.id === 'console-02-top');
    assert.equal(r, undefined, 'records in home: not a stack base');
  } finally { F.done(); }
});

// main's ready (readyData, shared with auto-start) with --plan-ahead and landedSha: a stacked ticket is
// one row, waits like a build row for any running ticket but its base, and a dependency closed done
// elsewhere counts as landed for stacking, as it does for the dependents.
test('a stacked row is one row under --plan-ahead, waits on an overlapping running ticket, and reads done-elsewhere as landed', () => {
  const S = fleet('stack-main-ready');
  const { F } = S;
  const land = lander(F);
  const ahead = (id) => JSON.parse(F.sup(['ready', '--plan-ahead', '--json'])).ready.filter((r) => r.id === id).map((r) => r.mode);
  const elsewhere = (id, file) => F.sup(['ticket', 'done-elsewhere', id, '--commit', land(`${id} built elsewhere`, file), '--reason', 'a chore built it']);
  try {
    const head = S.branch('b-01-base', 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase('b-01-base', null, 'starting'); S.phase('b-01-base', 'starting', 'build'); S.phase('b-01-base', 'build', 'awaiting-word');
    S.approve('b-01-base');
    assert.deepEqual(ahead('s-02-stacked'), ['plan-ahead'], 'its base waits on no owner: plan-ahead only');
    const q = S.ask('b-01-base');
    assert.deepEqual(ahead('s-02-stacked'), ['stacked'], 'one row, stacked, never also plan-ahead');
    assert.deepEqual(ahead('x-04-two'), ['plan-ahead'], 'two unmerged dependencies: plan-ahead, not stacked');
    // a running ticket other than its base whose touches overlap its own holds it, as for a build row
    F.sup(['ticket', 'set', 'c-03-other', '--json', JSON.stringify({ touches: ['lib/c/**', 'web/s/**'] })]);
    S.phase('c-03-other', null, 'starting'); S.phase('c-03-other', 'starting', 'build');
    assert.deepEqual(S.row('s-02-stacked')?.overlaps_active, ['c-03-other'], 'its base excused, never another running ticket');
    S.phase('c-03-other', 'build', 'done');
    assert.equal(S.row('s-02-stacked')?.overlaps_active, undefined);
    // a dependency closed done elsewhere is landed: one open dependency left, and a base standing on main
    elsewhere('c-03-other', 'lib/c/z.js');
    assert.equal(S.row('x-04-two')?.mode, 'stacked', 'its other dependency landed elsewhere: one base left');
    S.branch('g-06-mid', 'origin/main', { 'web/g/z.js': 'z\n' });
    S.approve('g-06-mid');
    S.phase('g-06-mid', null, 'starting'); S.phase('g-06-mid', 'starting', 'build'); S.phase('g-06-mid', 'build', 'awaiting-word');
    S.ask('g-06-mid');
    assert.equal(S.row('h-07-top')?.stacked_on, 'g-06-mid', 'its base\'s own dependency landed elsewhere: depth 0, so it stacks');
    // a second question on it asked with no recommendation has no pass: any answer to it would flag the
    // stack, so nothing stacks while it is open (a withdrawal is an answer that is not a pass, too)
    F.sup(['ask', '--kind', 'owner-action', '--ticket', 'g-06-mid', '--stake', '2', '--urgency', '2', '--question', 'Open the settings screen on your tablet: do the new toggles show?']);
    assert.equal(S.row('h-07-top'), null, 'an open question with no recommendation beside its check: never stacked on');
    // the base itself closed done elsewhere: landed, so the stacked ticket must hold main's commit
    S.madeStacked('s-02-stacked', 'b-01-base', head);
    S.branch('s-02-stacked', head, { 'web/s/y.js': 'y\n' });
    S.phase('s-02-stacked', null, 'starting'); S.phase('s-02-stacked', 'starting', 'build');
    S.approve('s-02-stacked');
    S.phase('b-01-base', 'awaiting-word', 'done');
    elsewhere('b-01-base', 'web/a/x.js');
    // closed done elsewhere, its own branch never lands: like a superseded base, unstack is owed
    assert.deepEqual(S.statusRow('s-02-stacked').stacked_on.flags, ['stacked-base-rejected']);
    assert.equal(S.statusRow('s-02-stacked').stacked_on.state, 'superseded');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    const m = S.merge('s-02-stacked');
    assert.notEqual(m.status, 0);
    assert.match(S.said(m), /it is stacked on b-01-base, which was closed done elsewhere, so b-01-base never merges as it is: the supervisor runs unstack s-02-stacked,/);
    // closed done elsewhere, its branch never lands: unstack needs no answer, and never says "merge main"
    const u = F.run(F.old, ['unstack', 's-02-stacked'], S.SUP);
    assert.equal(u.status, 0, S.said(u));
    assert.doesNotMatch(S.said(u), /merge main/);
    assert.match(JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.unstacked_from === 'b-01-base').pop().what, /on b-01-base was closed done elsewhere: its work never lands as it is/);
  } finally { F.done(); }
});
