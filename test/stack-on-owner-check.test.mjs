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
import { threadsFixture, hasTmux, write, review } from './lib/kit.mjs';
import { readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';

const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A fleet with a base ticket, a dependent that can stack on it, and three that never can: two
// unmerged dependencies, a dependency on the stacked one (depth 2), and a base in another state.
function fleet(name) {
  const F = threadsFixture(name);
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  // each hand line at the time it is written, as the worker would (an owner's answer before it is earlier)
  const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  const phase = (id, from, to) => { pause(); const now = new Date(); pause(); return F.hand(id, { id: `h-${stamp(now)}-${id}`, type: 'phase', from, to }, Date.now() - now.getTime(), `${id}.jsonl`); };
  F.sup(['feature', 'add', 'stk', '--json', JSON.stringify({ title: 'Stacks', goals: [F.goal], stories: [{ id: 'SK-S1', text: 'build on what waits on the owner', release: 'v1.0.0' }] })]);
  const add = (id, touches, depends_on = []) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on, touches, done_when: ['its test passes in CI'] })]);
  add('b-01-base', ['web/a/**']);
  add('s-02-stacked', ['web/a/y.js', 'web/s/**'], ['b-01-base']);
  add('c-03-other', ['lib/c/**']);
  add('x-04-two', ['web/x/**'], ['b-01-base', 'c-03-other']);
  add('d-05-deep', ['web/d/**'], ['s-02-stacked']);
  // a base that is finished and waits on the owner, but stands on an unmerged ticket itself
  add('g-06-mid', ['web/g/**'], ['c-03-other']);
  add('h-07-top', ['web/h/**'], ['g-06-mid']);
  // a ticket branch, its records and a final review at its head, pushed; returns its worktree and head
  const wts = {};
  const branch = (id, from, files, verdict = 'APPROVE') => {
    const w = path.join(F.base, `wt-${id}`);
    F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, from], F.old);
    wts[id] = w;
    const tdir = path.join(w, `docs/devteam/project/tickets/${id}`);
    write(path.join(tdir, 'spec.md'), '# spec\n');
    write(path.join(tdir, 'plan.md'), '# plan\n\n## TL;DR\n\n- x\n');
    write(path.join(tdir, 'verification.md'), VERIF);
    for (const [f, text] of Object.entries(files)) write(path.join(w, f), text);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: work`], w);
    return finalReview(id, verdict);
  };
  const finalReview = (id, verdict = 'APPROVE', pass = 1) => {
    const w = wts[id];
    const head = F.g(['rev-parse', 'HEAD'], w);
    const text = verdict === 'APPROVE' ? review('reviewer-b', head) : `- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Important | r | w | broken | fixed in the next commit |\n\nVerdict: CHANGES ${head}\n`;
    write(path.join(w, `docs/devteam/project/tickets/${id}/reviews/final-${pass}.md`), text);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${pass}`], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w);
    return F.g(['rev-parse', 'HEAD'], w);
  };
  const commit = (id, file, text) => { const w = wts[id]; write(path.join(w, file), text); F.g(['add', '-A'], w); F.g(['commit', '-qm', `${id}: more`], w); F.g(['push', '-q', 'origin', `ticket/${id}`], w); return F.g(['rev-parse', 'HEAD'], w); };
  const ready = () => JSON.parse(F.sup(['ready', '--json']));
  const row = (id) => ready().ready.find((x) => x.id === id) ?? null;
  const statusRow = (id) => JSON.parse(F.sup(['status', '--json'])).tickets.find((r) => r.id === id);
  const findings = (id) => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.subject === id && /^stacked-base-/.test(f.kind)).map((f) => f.kind).sort();
  let asked = 0;
  const ASKS = ['Play a song with the screen locked on your phone: does the mini player keep going?', 'Try the fixed mini player on your phone once more, with the screen locked'];
  // a later round of the same check says why it is asked again, as the supervisor would
  // the check asked as supervisor.md §5 says: its pass is a choice and the recommendation
  const CHECK = ['--choices', JSON.stringify([{ label: 'Done' }, { label: 'Still broken' }, { label: "Can't right now" }]), '--recommendation', 'Done'];
  const ask = (id) => { const n = asked++; return F.sup(['ask', '--kind', 'owner-action', '--ticket', id, '--stake', '2', '--urgency', '2', ...CHECK, '--question', ASKS[n] ?? `Round ${n + 1} of the lock-screen check: play a song on your phone and lock it`, ...(n >= 2 ? ['--new-because', `the fix of round ${n} is in`] : [])]).split('\n')[0].trim(); };
  // the owner's answers: the pass (their pick of Done), another pick, or their own words
  const pass = (q) => F.owner(['answer', q, '--choice', 'Done']);
  const pick = (q, label) => F.owner(['answer', q, '--choice', label]);
  const words = (q, text) => F.owner(['answer', q, text, '--in-words']);
  // the supervisor's launch act, as worker <id> writes it for a stacked start (no tmux needed)
  const madeStacked = (id, on, base) => { pause(); const now = new Date(); pause(); return F.hand('supervisor', { id: `a-${stamp(now)}-supervisor`, type: 'act', class: 'worker-slots', what: `made worker ${id} in s:${id}, stacked on ticket/${on}`, refs: [id], reversible: true, stacked_on: on, stack_base: base }, Date.now() - now.getTime(), `supervisor-${now.toISOString().slice(0, 7)}.jsonl`); };
  const approve = (id) => { F.sup(['act', '--class', 'approve-spec', '--refs', id, '--', 'ok']); F.sup(['act', '--class', 'approve-plan', '--refs', id, '--', 'ok']); write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`); };
  return { F, SUP, phase, branch, finalReview, commit, wts, ready, row, statusRow, findings, ask, pass, pick, words, madeStacked, approve };
}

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
    assert.equal(S.row('x-04-two'), null, 'two unmerged dependencies: never stacked (one base per worktree)');
    assert.equal(S.row('d-05-deep'), null, 'behind the stacked ticket: depth 1, never a stack on a stack');
    S.branch('g-06-mid', 'origin/main', { 'web/g/z.js': 'z\n' });
    S.approve('g-06-mid');
    S.phase('g-06-mid', null, 'starting'); S.phase('g-06-mid', 'starting', 'build'); S.phase('g-06-mid', 'build', 'awaiting-word');
    F.sup(['ask', '--kind', 'owner-action', '--ticket', 'g-06-mid', '--stake', '2', '--urgency', '2', '--question', 'Open the settings screen on your tablet: do the new toggles show?']);
    assert.equal(S.row('h-07-top'), null, 'a finished base waiting on the owner, itself on an unmerged ticket: past STACK_DEPTH 1');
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
    assert.deepEqual(st.stacked_on, { ticket: 'b-01-base', base, flags: [] });
    assert.equal(st.stage, 'in-review');
    assert.match(F.sup(['status']).split('\n').find((l) => / s-02-stacked /.test(l)), /\[stacked on b-01-base\]/);
    assert.equal(S.statusRow('b-01-base').stacked_on, undefined, 'the key only on a stacked row');
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // it can't merge before its base: refused, nothing lands
    const m = F.run(F.old, ['merge', 's-02-stacked', '--no-gates'], S.SUP);
    assert.notEqual(m.status, 0);
    assert.match(`${m.out}\n${m.err}`, /depends on b-01-base, which is not merged/);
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
    // the base is sent back to build: still rejected; reworked, re-asked and finished again, the old
    // no is spent, and only the move is left to take in
    S.phase('b-01-base', 'awaiting-word', 'build');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-rejected']);
    S.commit('b-01-base', 'web/a/x.js', 'fixed\n');
    const fixed = S.finalReview('b-01-base', 'APPROVE', 3);
    S.phase('b-01-base', 'build', 'awaiting-word');
    const q2 = S.ask('b-01-base');
    assert.deepEqual(S.findings('s-02-stacked'), ['stacked-base-moved']);
    assert.match(said(F.run(F.old, ['merge', 's-02-stacked', '--dry-run', '--no-gates'], S.SUP)), /stacked on b-01-base: stacked-base-moved/);
    F.g(['merge', '-q', '--no-edit', fixed], S.wts['s-02-stacked']);
    S.finalReview('s-02-stacked', 'APPROVE', 3);
    assert.deepEqual(S.findings('s-02-stacked'), []);
    // the owner's pass: the base merges, and the stacked one must hold that merge before it can
    S.pass(q2);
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
    assert.equal(S.statusRow('s-02-stacked').stacked_on.flags.length, 0);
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
    const said = F.sup(['worker', 's-02-stacked']);
    assert.match(said, /made worker s-02-stacked/);
    const wt = path.join(F.old, '.worktrees', 's-02-stacked');
    assert.equal(F.g(['rev-parse', 'HEAD'], wt), base, 'its worktree starts at the base\'s head');
    const act = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'worker-slots' && /^made worker s-02-stacked /.test(a.what)).pop();
    assert.equal(act.stacked_on, 'b-01-base');
    assert.equal(act.stack_base, base);
    assert.match(act.what, new RegExp(`stacked on ticket/b-01-base at ${base.slice(0, 8)} \\(waits only on the owner: ${q}\\)`));
    assert.match(fs.readFileSync(path.join(F.old, 'docs/devteam/run/prompts/s-02-stacked.txt'), 'utf8'), /Stacked: this ticket's branch starts from ticket\/b-01-base/);
    assert.equal(S.statusRow('s-02-stacked').stacked_on.ticket, 'b-01-base');
    // an unstacked ticket still starts from main
    F.sup(['worker', 'c-03-other']);
    assert.equal(F.g(['rev-parse', 'HEAD'], path.join(F.old, '.worktrees', 'c-03-other')), F.g(['rev-parse', 'origin/main'], F.old));
  } finally { F.done(); }
});

// Fail closed: every answer but the owner's pass flags the stacked ticket; and a declined base that
// is superseded, with the stacked ticket re-pointed at its replacement, never lands through it: merge
// refuses its commits until a rebase drops them, even with touches that cover them.
test('every answer but the pass flags; a declined, superseded base\'s commits never land through the re-pointed ticket', () => {
  const S = fleet('stack-declined');
  const { F } = S;
  const B = 'b-01-base';
  const T = 's-02-stacked';
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'declined\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // each non-pass, asked and answered in turn: words of a failure, another pick, a defer, even "Done"
    // in words. A re-ask doesn't clear one: only the owner's pass does
    let first = true;
    for (const answer of [(q) => S.words(q, 'Failed: it stops'), (q) => S.pick(q, 'Still broken'), (q) => S.pick(q, "Can't right now"), (q) => S.words(q, 'Done'), (q) => F.owner(['answer', q, 'it works, mostly', '--choice', 'Done'])]) {
      const q = S.ask(B);
      assert.deepEqual(S.findings(T), first ? [] : ['stacked-base-rejected'], first ? 'open: nothing yet' : 'asked again: the last answer still stands');
      first = false;
      answer(q);
      assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'a non-pass flags it');
    }
    const q = S.ask(B);
    S.pass(q);
    assert.deepEqual(S.findings(T), [], 'the latest answer is the owner\'s pass');
    // declined after all; the base is superseded by a replacement, the stacked ticket re-pointed at it
    S.words(S.ask(B), 'No, drop this approach');
    F.sup(['ticket', 'add', 'r-08-replace', '--json', JSON.stringify({ title: 'r-08-replace', feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/a/**'], done_when: ['its test passes in CI'] })]);
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: 'r-08-replace' })]);
    // touches that cover the old base's files and records: only the stack rule stands in the way
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: ['r-08-replace'], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
    S.branch('r-08-replace', 'origin/main', { 'web/a/x.js': 'replacement\n' });
    S.approve('r-08-replace');
    F.sup(['merge', 'r-08-replace', '--no-gates']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', '-X', 'theirs', 'origin/main'], w);
    S.finalReview(T, 'APPROVE', 2);
    assert.deepEqual(S.findings(T), ['stacked-base-rejected'], 'superseded');
    const r = F.run(F.old, ['merge', T, '--no-gates'], S.SUP);
    assert.notEqual(r.status, 0, 'refused');
    assert.match(`${r.out}\n${r.err}`, new RegExp(`holds ${base.slice(0, 12)} from ${B}, its stack base, which never landed`));
    const onMain = () => { try { F.g(['merge-base', '--is-ancestor', base, 'origin/main'], F.old); return true; } catch { return false; } };
    F.g(['fetch', '-q', 'origin'], F.old);
    assert.equal(onMain(), false);
    // the worker rebases its own commits onto main, dropping the old base's: it lands, and they don't
    const mine = F.g(['rev-list', '--reverse', '--no-merges', `${base}..HEAD`], w).split('\n').filter(Boolean);
    F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
    for (const c of mine) { try { F.g(['cherry-pick', '-X', 'theirs', '--allow-empty', c], w); } catch { F.g(['cherry-pick', '--skip'], w); } }
    F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
    S.finalReview(T, 'APPROVE', 3);
    assert.deepEqual(S.findings(T), [], 'rebased off its base: stacked no more');
    F.sup(['merge', T, '--no-gates']);
    F.g(['fetch', '-q', 'origin'], F.old);
    assert.ok(S.statusRow(T).merge_sha, 'it lands');
    assert.equal(onMain(), false, 'the declined base\'s commit never reached main');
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

// A replacement built on the declined base carries its commits to main with its own pass and merge:
// the re-pointed ticket holding them is then not refused for them.
test('a replacement that lands the old base\'s commits itself frees the re-pointed ticket', () => {
  const S = fleet('stack-replaced-on-top');
  const { F } = S;
  const B = 'b-01-base';
  const T = 's-02-stacked';
  try {
    const base = S.branch(B, 'origin/main', { 'web/a/x.js': 'first\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    S.madeStacked(T, B, base);
    S.branch(T, base, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.pick(S.ask(B), 'Still broken');
    // the old base pushes on past what was stacked on, so it never counts as merged by ancestry
    S.commit(B, 'web/a/x.js', 'second try\n');
    F.sup(['ticket', 'add', 'r-08-replace', '--json', JSON.stringify({ title: 'r-08-replace', feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/a/**', 'docs/devteam/project/tickets/**'], done_when: ['its test passes in CI'] })]);
    F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: 'r-08-replace' })]);
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: ['r-08-replace'] })]);
    // the replacement starts from the old base and fixes it; it merges with its own word
    S.branch('r-08-replace', base, { 'web/a/x.js': 'fixed\n' });
    S.approve('r-08-replace');
    F.sup(['merge', 'r-08-replace', '--no-gates']);
    const w = S.wts[T];
    F.g(['fetch', '-q', 'origin'], w);
    F.g(['merge', '-q', '--no-edit', 'origin/main'], w);
    S.finalReview(T, 'APPROVE', 2);
    const r = F.run(F.old, ['merge', T, '--no-gates', '--dry-run'], S.SUP);
    assert.doesNotMatch(`${r.out}\n${r.err}`, /never landed/, 'its base commits are on main, by the replacement\'s merge');
    assert.deepEqual(S.findings(T), [], 'tied to the old base by nothing main lacks: stacked no more');
    assert.equal(r.status, 0, `${r.out}\n${r.err}`);
  } finally { F.done(); }
});

// The adversarial probe: random sequences of the owner's pass, a no in free words, a no by pick and a
// defer; the base's pushes, rework, review-only pushes, a high-risk base with one or two reviewers;
// supersede and re-point; the stacked ticket taking its base in or rebasing off it; and merges of
// all three; against a model. After every step: the stacked ticket never merges before its base (or,
// re-pointed, its replacement); no commit of a base the owner didn't pass reaches main; every
// answer but the pass flags it; and ready never offers to stack on a base check-ticket refuses.
// Seeded; DEVTEAM_TEST_STACK_PROBES sets how many runs, DEVTEAM_TEST_STACK_PROBE_FROM the first seed.
test('probe: owner passes, noes and defers, pushes, risk, supersede and merges never land a stacked ticket early or a declined base at all', () => {
  const runs = Number(process.env.DEVTEAM_TEST_STACK_PROBES ?? 2);
  // by default seeds 7 and 8: both stack, take the base in, see the owner's pass, merge the base, then the stacked one
  const from = Number(process.env.DEVTEAM_TEST_STACK_PROBE_FROM ?? 7);
  const STEPS = 24;
  let steps = 0;
  for (let run = from; run < from + runs; run++) {
    // mulberry32, in 32-bit integer math
    let seed = 7919 * (run + 1);
    const rnd = (n) => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; };
    const S = fleet(`stack-probe-${run}`);
    const { F } = S;
    const B = 'b-01-base';
    const T = 's-02-stacked';
    const R8 = 'r-08-replace';
    const git = (args) => { try { return F.g(args, F.old); } catch { return null; } };
    const holds = (sha, tip) => !!sha && git(['merge-base', '--is-ancestor', sha, tip]) !== null;
    const head = (id) => git(['rev-parse', `ticket/${id}`]);
    const mainHead = () => { F.g(['fetch', '-q', 'origin'], F.old); return F.g(['rev-parse', 'origin/main'], F.old); };
    // the model: the base's phase, code version and the version each review track approved, its risk,
    // the open question, a non-pass since it last asked or the stack started, the owner's latest pass,
    // the heads the owner didn't pass, supersede, the stack and every merge
    const m = { phase: 'awaiting-word', code: 1, tracks: { '': 1 }, risk: 'normal', q: null, np: false, passed: false, declined: new Set(), superseded: false, started: false, stackBase: null, repointed: false, baseMerged: null, r8Merged: false, stackedMerged: false };
    const pass = { [B]: 1, [T]: 0 };
    const reviewAs = (id, track) => { const w = S.wts[id]; const h = F.g(['rev-parse', 'HEAD'], w); const n = ++pass[id]; write(path.join(w, `docs/devteam/project/tickets/${id}/reviews/final-${n}${track}.md`), review(track ? 'reviewer-c' : 'reviewer-b', h)); F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${n}${track}`], w); F.g(['push', '-q', '-f', 'origin', `ticket/${id}`], w); };
    const reviewsOk = () => Object.values(m.tracks).every((v) => v === m.code) && (m.risk === 'normal' || Object.keys(m.tracks).length >= 2);
    const finished = () => !m.superseded && !m.baseMerged && m.phase === 'awaiting-word' && reviewsOk();
    S.branch(B, 'origin/main', { 'web/a/x.js': 'x\n' });
    S.phase(B, null, 'starting'); S.phase(B, 'starting', 'build'); S.phase(B, 'build', 'awaiting-word');
    S.approve(B);
    const answer = (fn, ok) => { if (!m.q) return false; fn(m.q); m.q = null; if (ok) { m.np = false; m.passed = true; const h = head(B); for (const d of [...m.declined]) if (holds(d, h)) m.declined.delete(d); } else { m.np = true; m.passed = false; m.declined.add(head(B)); } return true; };
    const live = () => !m.superseded && !m.baseMerged;
    const acts = {
      ask: () => { if (!live() || m.q || m.phase !== 'awaiting-word') return false; m.q = S.ask(B); return true; },
      pass: () => answer(S.pass, true),
      noWords: () => answer((q) => S.words(q, ['The audio still drops when I lock the phone, please fix it', 'Failed: it stops'][rnd(2)]), false),
      noPick: () => answer((q) => S.pick(q, 'Still broken'), false),
      defer: () => answer((q) => S.pick(q, "Can't right now"), false),
      sendBack: () => { if (!live() || m.phase !== 'awaiting-word') return false; S.phase(B, 'awaiting-word', 'build'); m.phase = 'build'; return true; },
      pushCode: () => { if (!live()) return false; S.commit(B, 'web/a/x.js', `x ${steps}\n`); m.code++; m.passed = false; return true; },
      reworked: () => { if (!live() || m.phase !== 'build') return false; reviewAs(B, ''); m.tracks[''] = m.code; if (m.tracks.b !== undefined) { reviewAs(B, 'b'); m.tracks.b = m.code; } S.phase(B, 'build', 'awaiting-word'); m.phase = 'awaiting-word'; m.np = false; return true; },
      reviewOnly: () => { if (!live() || m.tracks[''] !== m.code) return false; reviewAs(B, ''); return true; },
      highRisk: () => { if (!live() || m.risk === 'high') return false; F.sup(['ticket', 'set', B, '--json', JSON.stringify({ risk: 'high' })]); m.risk = 'high'; return true; },
      secondReviewer: () => { if (!live() || m.tracks.b === m.code) return false; reviewAs(B, 'b'); m.tracks.b = m.code; return true; },
      start: () => {
        if (m.started) return false;
        const r = S.row(T);
        if (r?.mode !== 'stacked') return false;
        S.madeStacked(T, B, r.base);
        S.branch(T, r.base, { 'web/s/y.js': 'y\n' });
        S.approve(T);
        pass[T] = 1;
        Object.assign(m, { started: true, stackBase: r.base, np: false });
        return true;
      },
      takeBase: () => {
        if (!m.started || m.stackedMerged || m.repointed) return false;
        const w = S.wts[T];
        F.g(['fetch', '-q', 'origin'], w);
        F.g(['merge', '-q', '--no-edit', '-X', 'theirs', m.baseMerged ? 'origin/main' : head(B)], w);
        reviewAs(T, '');
        return true;
      },
      mergeBase: () => {
        if (!finished() || !m.passed || m.q) return false;
        F.sup(['merge', B, '--no-gates']);
        m.baseMerged = S.statusRow(B).merge_sha;
        assert.ok(m.baseMerged, 'the base merged on the owner\'s pass');
        return true;
      },
      supersede: () => {
        if (!live() || !m.started) return false;
        F.sup(['ticket', 'add', R8, '--json', JSON.stringify({ title: R8, feature: 'stk', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SK-S1'], depends_on: [], touches: ['web/a/**'], done_when: ['its test passes in CI'] })]);
        F.sup(['ticket', 'set', B, '--json', JSON.stringify({ superseded_by: R8 })]);
        if (m.q) { F.sup(['withdraw', m.q, '--reason', 'superseded']); m.q = null; }
        F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [R8], touches: ['web/a/**', 'web/s/**', 'docs/devteam/project/tickets/**'] })]);
        m.superseded = true; m.repointed = true;
        if (!m.passed) m.declined.add(head(B));
        return true;
      },
      mergeReplacement: () => {
        if (!m.superseded || m.r8Merged) return false;
        S.branch(R8, 'origin/main', { 'web/a/x.js': 'replacement\n' });
        S.approve(R8);
        F.sup(['merge', R8, '--no-gates']);
        m.r8Merged = true;
        return true;
      },
      rebaseOff: () => {
        if (!m.started || !m.repointed || !m.r8Merged || m.stackedMerged) return false;
        const w = S.wts[T];
        F.g(['fetch', '-q', 'origin'], w);
        const mine = F.g(['rev-list', '--reverse', '--no-merges', `${m.stackBase}..HEAD`, '--', 'web/s', `docs/devteam/project/tickets/${T}`], w).split('\n').filter(Boolean);
        F.g(['checkout', '-q', '-B', `ticket/${T}`, 'origin/main'], w);
        for (const c of mine) { try { F.g(['cherry-pick', '-X', 'theirs', '--allow-empty', c], w); } catch { F.g(['cherry-pick', '--skip'], w); } }
        F.g(['push', '-q', '-f', 'origin', `ticket/${T}`], w);
        reviewAs(T, '');
        return true;
      },
      mergeStacked: () => {
        if (!m.started || m.stackedMerged) return false;
        const flagsBefore = S.findings(T);
        const r = F.run(F.old, ['merge', T, '--no-gates'], S.SUP);
        if (r.status === 0) { m.stackedMerged = true; assert.deepEqual(flagsBefore, [], 'merged with no flag open'); }
        // what may merge, it does: a base that landed and is held, or a replacement and a rebase off the old base
        const clear = !flagsBefore.length && ((m.baseMerged && holds(m.baseMerged, `ticket/${T}`)) || (m.repointed && m.r8Merged && !holds(m.stackBase, `ticket/${T}`)));
        if (clear) assert.equal(r.status, 0, `a clear stacked ticket merges: ${r.out}\n${r.err}`);
        return true;
      },
    };
    // the owner's check and a stacked start drawn more often, so most runs reach a stack
    const names = [...Object.keys(acts), 'ask', 'ask', 'start', 'start', 'start', 'pass', 'pass', 'mergeBase', 'mergeBase', 'takeBase'];
    const trace = [];
    try {
      // two runs in three open with the owner's check and a stacked start, so the stacked phase is explored
      const opening = rnd(3) ? ['ask', 'start'] : [];
      for (let i = 0, done = 0; i < 200 && done < STEPS && !m.stackedMerged; i++) {
        const name = opening[i] ?? names[rnd(names.length)];
        if (!acts[name]()) continue;
        done++; steps++;
        trace.push(name);
        const at = `run ${run}, after ${trace.join(' > ')}`;
        const main = mainHead();
        // never early: the stacked ticket lands only after its base, or its replacement once re-pointed
        if (S.statusRow(T).merge_sha) assert.ok(m.baseMerged || (m.repointed && m.r8Merged), `${at}: the stacked ticket merged early`);
        // no commit of a base the owner didn't pass reaches main
        for (const d of m.declined) assert.ok(!holds(d, main), `${at}: ${d.slice(0, 8)}, which the owner didn't pass, is on main`);
        if (m.stackedMerged) break;
        // ready offers to stack only on what check-ticket passes, and only as the model allows
        const r = S.row(T);
        if (r?.mode === 'stacked') {
          const ct = F.run(F.old, ['check-ticket', B, '--sha', r.base], S.SUP);
          assert.equal(ct.status, 0, `${at}: ready stacks on a base check-ticket refuses: ${ct.out} ${ct.err}`);
          assert.ok(!m.started && finished() && !!m.q && !m.np, `${at}: ready stacks where the model says no`);
        } else assert.ok(m.started || !(finished() && m.q && !m.np), `${at}: ready withholds a stack the model allows (${r ? r.mode : 'nothing'})`);
        if (!m.started) continue;
        const T_ = `ticket/${T}`;
        const tied = (c) => holds(c, T_) && !holds(c, main);
        const dissolved = !m.baseMerged && !tied(m.stackBase) && !tied(head(B));
        const want = [];
        if (m.baseMerged) { if (!holds(m.baseMerged, T_)) want.push('stacked-base-landed'); }
        else if (!dissolved) {
          if (!holds(head(B), T_)) want.push('stacked-base-moved');
          if (!finished() || m.np) want.push('stacked-base-rejected');
        }
        assert.deepEqual(S.findings(T), want.sort(), `${at}: the flags`);
      }
    } catch (e) { e.message = `run ${run}, after ${trace.join(' > ')}: ${e.message}`; throw e; } finally { F.done(); }
    console.log(`# stack probe run ${run}: ${trace.join(' > ')}`);
  }
  console.log(`# stack probe: ${steps} steps over ${runs} runs`);
  assert.ok(steps >= runs * 6, `steps: ${steps}`);
});
