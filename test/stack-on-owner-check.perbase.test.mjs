// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check): one base per
// ticket, records per (ticket, base) only as far as CF's repro needs (a base merged, then a new
// dependency), whoever changes depends_on records what a branch shows, merge --plan records before a
// planner's lines land, a stacked ticket's merge says what it waits for, and the content a branch
// carries of a base is evidence its fresh Stack-check review must quote. Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fleet } from './lib/stack-fleet.mjs';
import { write, review } from './lib/kit.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const C = 'c-03-other';
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'stk' };

// a ticket finished at awaiting-word with an open owner check: a base anything can stack on
function finished(S, id, files) {
  const head = S.branch(id, 'origin/main', files);
  S.phase(id, null, 'starting'); S.phase(id, 'starting', 'build'); S.phase(id, 'build', 'awaiting-word');
  S.approve(id);
  return { head, q: S.ask(id) };
}
const acts = (F) => JSON.parse(F.sup(['log', '--type', 'act', '--json']));
const onB = (F) => acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T);
// T's worktree: fetch, then git there
const inT = (S, ...args) => { const w = S.wts[T]; S.F.g(['fetch', '-q', 'origin'], w); return S.F.g(args, w); };
const checkPr = (S, head) => {
  const body = path.join(S.F.base, 'pr-body.md');
  write(body, 'x\n');
  S.F.g(['fetch', '-q', 'origin'], S.F.old);
  return S.F.run(S.F.old, ['check-pr', '--head-ref', `ticket/${T}`, '--sha', head, '--title', `${T}: x`, '--body-file', body]);
};
// a final review at T's head whose record says the stack check on B and quotes these lines
let pass = 2;
const stackReview = (S, lines, check = true) => {
  const w = S.wts[T];
  const head = S.F.g(['rev-parse', 'HEAD'], w);
  write(path.join(w, `docs/devteam/project/tickets/${T}/reviews/final-${pass}.md`), `${check ? `- Stack check: ${B}\n` : ''}${lines.map((l) => `- Carried: ${l} (the ticket's own)\n`).join('')}${review('reviewer-b', head)}`);
  S.F.g(['add', '-A'], w); S.F.g(['commit', '-qm', `review ${pass}`], w); S.F.g(['push', '-q', '--force', 'origin', `ticket/${T}`], w);
  pass++;
};

// CF's repro: stacked on C, C merges, depends_on [C, B], B merged into T by hand with no record of it, B
// declined, depends_on back to [C], by the supervisor or by a planner. Merge must refuse, and once
// unstacked list B's content for a fresh Stack-check review to quote.
function cfRepro(name, setBack) {
  const S = fleet(name);
  const { F } = S;
  try {
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    const c = finished(S, C, { 'lib/c/z.js': 'z\n' });
    S.madeStacked(T, C, c.head);
    S.branch(T, c.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // C passes and merges: its own stack ends on that merge, and T takes main in
    S.pass(c.q);
    F.sup(['merge', C, '--no-gates']);
    inT(S, 'merge', '-q', '--no-edit', 'origin/main');
    inT(S, 'push', '-q', 'origin', `ticket/${T}`);
    assert.equal(S.statusRow(T).stacked_on, undefined, 'its stack on C ended with C\'s merge, which it holds');
    // B finished and waiting on the owner; T depends on it too, and takes it in by hand (no record)
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C, B] })]);
    inT(S, 'merge', '-q', '--no-edit', `origin/ticket/${B}`);
    inT(S, 'push', '-q', 'origin', `ticket/${T}`);
    assert.equal(onB(F).length, 0, 'no record of a stack on B');
    // the forge's check fails closed on B, though a stack (on C) is on record
    const head = F.g(['rev-parse', `origin/ticket/${T}`], F.old);
    const ct = checkPr(S, head);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), new RegExp(`${head.slice(0, 12)} holds commits of b-01-base that main lacks, but no stack on b-01-base is on record`));
    // B declined; T re-pointed at C alone: the stack on B is recorded before the change
    S.pick(b.q, 'Still broken');
    setBack(S);
    assert.equal(onB(F).length, 1, 'the stack on B is on record');
    assert.match(onB(F)[0].what, /a stacked start found from its branch$/);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    let r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, 'merge refuses');
    assert.match(S.said(r), new RegExp(`it is stacked on b-01-base, which the owner declined \\(${b.q}\\), so b-01-base never merges as it is: the supervisor runs unstack ${T} --answer ${b.q}`));
    assert.doesNotMatch(S.said(r), /merge it first|waits for b-01-base to merge/, 'a declined base is never waited for');
    // unstacked: B's content is listed, and the fresh Stack-check review is owed
    S.unstack(T, b.q);
    r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /stack: s-02-stacked carries \d+ lines of b-01-base, a base it was stacked on, that main never got \(its Stack-check review must quote each\): .*web\/a\/x\.js: \+"base work"/);
    assert.match(S.said(r), /needs a fresh full final review .* "- Stack check: b-01-base"/);
  } finally { F.done(); }
}

test('CF\'s repro, one base: the stack on C ended with its merge, so B is recorded when the supervisor re-points it', () => {
  cfRepro('stack-perbase-sup', (S) => S.F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]));
});

test('a planner\'s depends_on change records the stack a branch shows too', () => {
  cfRepro('stack-perbase-plan', (S) => {
    const r = S.F.run(S.F.old, ['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })], PLANNER);
    assert.equal(r.status, 0, S.said(r));
  });
});

test('one base: while a stack on C is open, a branch holding B is never recorded on B too: the re-point is refused, merge fails closed on B, and unstack takes no --from', () => {
  const S = fleet('stack-perbase-open');
  const { F } = S;
  try {
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    const c = finished(S, C, { 'lib/c/z.js': 'z\n' });
    S.madeStacked(T, C, c.head);
    S.branch(T, c.head, { 'web/s/y.js': 'y\n' });
    finished(S, B, { 'web/a/x.js': 'base work\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C, B] })]);
    inT(S, 'merge', '-q', '--no-edit', `origin/ticket/${B}`);
    const head = inT(S, 'rev-parse', 'HEAD');
    inT(S, 'push', '-q', 'origin', `ticket/${T}`);
    const set = F.run(F.old, ['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })], S.SUP);
    assert.notEqual(set.status, 0, 'B would drop out unrecorded: refused');
    assert.match(S.said(set), /s-02-stacked's branch holds commits of b-01-base that main lacks while it is stacked on c-03-other: a ticket stands on one base/);
    assert.equal(onB(F).length, 0, 'no second open stack');
    assert.equal(S.statusRow(T).stacked_on?.ticket, C);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /stands on one base/, 'merge refuses the second base');
    const ct = checkPr(S, head);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), new RegExp(`${head.slice(0, 12)} holds commits of b-01-base that main lacks, but no stack on b-01-base is on record`), 'check-pr fails closed');
    assert.equal(onB(F).length, 0, 'still no second open stack');
    const u = F.run(F.old, ['unstack', T, '--from', B], S.SUP);
    assert.notEqual(u.status, 0, 'no --from');
  } finally { F.done(); }
});

test('the supervisor\'s depends_on change records a stack the branch already shows on the new dependency, after the change', () => {
  const S = fleet('stack-perbase-after');
  const { F } = S;
  try {
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [] })]);
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.equal(onB(F).length, 0);
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [B] })]);
    assert.equal(onB(F).length, 1, 'recorded once the dependency names it');
  } finally { F.done(); }
});

test('merge --plan records the stack a branch shows before a planner\'s depends_on lands, whatever the merge says after', () => {
  const S = fleet('stack-perbase-planhook');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    // the planner drops B from T's depends_on in its plan, before T's branch holds B's commits
    const r = F.run(F.old, ['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [] })], PLANNER);
    assert.equal(r.status, 0, S.said(r));
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.equal(onB(F).length, 0, 'nothing has recorded it yet');
    F.run(F.old, ['merge', '--plan', 'stk'], S.SUP);
    assert.equal(onB(F).length, 1, 'recorded before the plan\'s lines land');
  } finally { F.done(); }
});

test('a stacked ticket\'s merge, check-pr and status say it waits for its base to merge, not its touches, the log or WAITING TO MERGE', () => {
  const S = fleet('stack-perbase-words');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    const head = S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.phase(T, null, 'starting'); S.phase(T, 'starting', 'build'); S.phase(T, 'build', 'awaiting-word');
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /holds b-01-base's changes \(.*web\/a\/x\.js.*\): it is stacked on b-01-base, which hasn't merged: it waits for b-01-base to merge/);
    assert.doesNotMatch(S.said(r), /outside touches|log-sync|merge it first/);
    const ct = checkPr(S, head);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), /it waits for b-01-base to merge/);
    assert.doesNotMatch(S.said(ct), /outside touches|log-sync|merge it first/);
    // its finals approve its head, at awaiting-word, the base passed and its files inside its touches (so
    // check-ticket passes): still in no merge line, as merge refuses while the base is unmerged
    S.pass(b.q);
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ touches: ['web/s/**', 'web/a/**', `docs/devteam/project/tickets/${B}/**`] })]);
    const ck = F.run(F.old, ['check-ticket', T], S.SUP);
    assert.equal(ck.status, 0, S.said(ck));
    assert.doesNotMatch(F.sup(['status']), /s-02-stacked.*WAITING (TO|ON SUPERVISOR TO) MERGE/);
    assert.match(S.said(S.merge(T, '--dry-run')), /it waits for b-01-base to merge/);
    assert.notEqual(JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === `ticket:${T}`).move, 'merge-it');
  } finally { F.done(); }
});

test('the lines a branch carries of a base are evidence: merge lists them, and only a fresh Stack-check review that quotes each lets it land', () => {
  const S = fleet('stack-perbase-evidence');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\nmore base\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    S.pick(b.q, 'Still broken');
    S.unstack(T, b.q);
    // its own commits alone on main, and a file that copies both of B's lines
    inT(S, 'rebase', '-q', '--onto', 'origin/main', b.head, `ticket/${T}`);
    inT(S, 'push', '-q', '--force', 'origin', `ticket/${T}`);
    S.commit(T, 'web/s/copy.js', 'base work\nmore base\n');
    const hits = ['web/s/copy.js: +"base work"', 'web/s/copy.js: +"more base"'];
    const said = () => S.said(S.merge(T, '--dry-run'));
    // no Stack-check review: refused, with every line listed
    let out = said();
    for (const h of hits) assert.ok(out.includes(h), `merge lists ${h}: ${out}`);
    assert.match(out, /needs a fresh full final review/);
    // a review quoting one line: the other is still owed
    stackReview(S, [hits[0]]);
    out = said();
    assert.match(out, new RegExp(`its Stack-check review of b-01-base \\(final-\\d+\\.md\\) doesn't quote 1 of the lines it carries of b-01-base: ${hits[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    // a review quoting both, but no Stack check line: not the stack check
    stackReview(S, hits, false);
    assert.match(said(), /needs a fresh full final review/);
    // both quoted in the stack check: it lands as far as stacking goes, the lines still listed
    stackReview(S, hits);
    out = said();
    assert.match(out, /stack: s-02-stacked carries 2 lines of b-01-base/);
    assert.doesNotMatch(out, /doesn't quote|needs a fresh full final review/);
  } finally { F.done(); }
});

test('a planned-ahead ticket, its spec and plan approved on its own branch, stacks: its start merges the base\'s head into that branch', () => {
  const S = fleet('stack-perbase-planahead');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    // planned ahead: its branch holds only its records (spec, plan, verification, a review), pushed
    S.branch(T, 'origin/main', {});
    // planned ahead, never built: no final review yet (one would read as in review)
    F.g(['rm', '-q', `docs/devteam/project/tickets/${T}/reviews/final-1.md`], S.wts[T]);
    F.g(['commit', '-qm', `${T}: spec and plan`], S.wts[T]); F.g(['push', '-q', 'origin', `ticket/${T}`], S.wts[T]);
    const recs = F.g(['rev-parse', 'HEAD'], S.wts[T]);
    F.g(['worktree', 'remove', '--force', S.wts[T]], F.old);
    S.approve(T);
    assert.equal(S.row(T)?.mode, 'stacked', 'only its own records past main: no work to continue from');
    const started = F.run(F.old, ['worker', T], S.SUP);
    assert.equal(started.status, 0, S.said(started));
    const head = F.g(['rev-parse', 'HEAD'], path.join(F.old, '.worktrees', T));
    assert.deepEqual(F.g(['rev-list', '--parents', '-n1', head], F.old).split(' ').slice(1), [recs, b.head], 'its records, with the base\'s head merged in');
    assert.ok(acts(F).some((a) => a.stacked_on === B && a.stack_base === b.head && a.refs?.[0] === T), 'the stack is on record');
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
  } finally { F.done(); }
});
