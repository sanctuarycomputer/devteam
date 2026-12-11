// The fleet the stacked-ticket tests share (test/stack-on-owner-check*.test.mjs): a base ticket, a
// dependent that can stack on it, and tickets that never can; branch, review, phase and owner helpers.
import path from 'node:path';
import assert from 'node:assert/strict';
import { threadsFixture, write, review } from './kit.mjs';

const VERIF = '| Done-when | Command | Result |\n|---|---|---|\n| s | t | pass |\n';
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A fleet with a base ticket, a dependent that can stack on it, and three that never can: two
// unmerged dependencies, a dependency on the stacked one (depth 2), and a base in another state.
export function fleet(name) {
  const F = threadsFixture(name);
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  // each hand line at the time it is written, as the worker would (an owner's answer before it is earlier)
  const pause = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
  // a phase line carries the worker's head, as phase writes it
  const wts = {};
  const phase = (id, from, to) => { const sha = wts[id] ? F.g(['rev-parse', 'HEAD'], wts[id]) : undefined; pause(); const now = new Date(); pause(); return F.hand(id, { id: `h-${stamp(now)}-${id}`, type: 'phase', from, to, ...(sha ? { sha } : {}) }, Date.now() - now.getTime(), `${id}.jsonl`); };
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
  // check: the base a fresh full review checked none of whose declined content is carried
  const finalReview = (id, verdict = 'APPROVE', pass = 1, check = null) => {
    const w = wts[id];
    const head = F.g(['rev-parse', 'HEAD'], w);
    const text = (check ? `- Stack check: ${check}\n` : '') + (verdict === 'APPROVE' ? review('reviewer-b', head) : `- Reviewer: reviewer-b\n\n| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n| F1 | Important | r | w | broken | fixed in the next commit |\n\nVerdict: CHANGES ${head}\n`);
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
  const approve = (id) => { for (const c of ['approve-spec', 'approve-plan']) F.sup(['act', '--class', c, '--refs', id, '--no-selfcheck', 'a test fixture: no worker draft to check', '--', 'ok']); write(path.join(F.old, `docs/devteam/run/pr/ticket/${id}.md`), `# ${id}: work\n\n## One-way doors\n\nNone.\n`); };
  // the supervisor's hand launch line, as act writes one: no stack fields
  const madeByHand = (id) => F.sup(['act', '--class', 'worker-slots', '--refs', id, '--', `made worker ${id} in s:${id}`]);
  const unstack = (id, q) => F.sup(['unstack', id, '--answer', q]);
  const merge = (id, ...more) => F.run(F.old, ['merge', id, '--no-gates', ...more], SUP);
  const said = (r) => `${r.out}\n${r.err}`;
  // a file's text on origin/main, null when absent
  const onMain = (f) => { F.g(['fetch', '-q', 'origin'], F.old); try { return F.g(['show', `origin/main:${f}`], F.old); } catch { return null; } };
  return { F, SUP, add, phase, branch, finalReview, commit, wts, ready, row, statusRow, findings, ask, pass, pick, words, madeStacked, madeByHand, unstack, merge, said, onMain, approve };
}

// every move as next-move@1 has it: each field present, holder one of five, covered_by a list
const FIELDS = ['subject', 'move', 'words', 'holder', 'ref', 'title', 'since', 'command', 'covered_by', 'quiet', 'via', 'flag', 'rung'];
export function shaped(F) {
  const all = JSON.parse(F.sup(['moves', '--json']));
  assert.equal(all.next_move, 1);
  for (const m of all.moves) {
    for (const k of FIELDS) assert.ok(k in m, `${m.subject} ${m.move}: ${k} missing`);
    assert.ok(['owner', 'supervisor', 'planner', 'worker', 'nobody'].includes(m.holder), `${m.subject}: holder ${m.holder}`);
    assert.ok(Array.isArray(m.covered_by));
    assert.ok(m.since === null || !Number.isNaN(Date.parse(m.since)), `${m.subject}: since ${m.since}`);
    assert.ok(m.command === null || typeof m.command === 'string');
    assert.ok(m.ref === null || (typeof m.ref === 'object' && ['q', 'm', 'ticket', 'goal', 'chore', 'pr', 'o', 't', 'a'].includes(m.ref.kind)), `${m.subject}: ref ${JSON.stringify(m.ref)}`);
  }
  return all.moves;
}
// a move's command, run as its holder (the supervisor) runs it: accepted, or the test fails
export function runMove(S, m) {
  assert.equal(m.holder, 'supervisor', `${m.move}: a command is the supervisor's`);
  const args = [...m.command.matchAll(/"([^"]*)"|(\S+)/g)].map((x) => x[1] ?? x[2]);
  const r = S.F.run(S.F.old, args, S.SUP);
  assert.equal(r.status, 0, `${m.command}: ${S.said(r)}`);
  return r;
}
