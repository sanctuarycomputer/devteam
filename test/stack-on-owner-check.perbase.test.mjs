// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check), from the
// finals at abf66679: a stack is per dependency (a stack on one base never stops another base being
// recorded or checked, and a base's merge ends its own stack), whoever changes depends_on records what
// a branch shows, a stacked ticket's merge says it waits for its base, and the content rule lists its
// lines and clears only those a fresh Stack-check review names as intended. Run with TMUX unset.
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
// T's worktree: fetch, then git there
const inT = (S, ...args) => { const w = S.wts[T]; S.F.g(['fetch', '-q', 'origin'], w); return S.F.g(args, w); };

// CF's repro: stacked on C, C merges, depends_on [C, B], B merged into T by hand with no record of it, B
// declined, depends_on back to [C], by the supervisor or by a planner. Merge must refuse B's content.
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
    assert.ok(!acts(F).some((a) => a.stacked_on === B), 'no record of a stack on B');
    // the forge's check fails closed on B, though a stack (on C) is on record
    const body = path.join(F.base, 'pr-body.md');
    write(body, 'x\n');
    F.g(['fetch', '-q', 'origin'], F.old);
    const head = F.g(['rev-parse', `origin/ticket/${T}`], F.old);
    const ct = F.run(F.old, ['check-pr', '--head-ref', `ticket/${T}`, '--sha', head, '--title', `${T}: x`, '--body-file', body]);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), new RegExp(`${head.slice(0, 12)} holds commits of b-01-base that main lacks, but no stack on b-01-base is on record`));
    // B declined; T re-pointed at C alone
    S.pick(b.q, 'Still broken');
    setBack(S);
    // the stack on B is recorded before the change, though a stack on C was on record
    const rec = acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T);
    assert.equal(rec.length, 1, 'the stack on B is on record');
    assert.match(rec[0].what, /a stacked start found from its branch$/);
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0, 'merge refuses');
    assert.match(S.said(r), /it would land what b-01-base, a base it was stacked on, changed and main never got \(.*web\/a\/x\.js: \+"base work"/);
    assert.doesNotMatch(S.said(r), /waits for its base to merge/, 'a declined base is never waited for');
  } finally { F.done(); }
}

test('a stack is per dependency: a stack on C, merged, never stops B being recorded and checked (the supervisor re-points it)', () => {
  cfRepro('stack-perbase-sup', (S) => S.F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]));
});

test('an open stack on C never stops a stack on B being recorded: it stands on both, and unstack names the base', () => {
  const S = fleet('stack-perbase-open');
  const { F } = S;
  try {
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    const c = finished(S, C, { 'lib/c/z.js': 'z\n' });
    S.madeStacked(T, C, c.head);
    S.branch(T, c.head, { 'web/s/y.js': 'y\n' });
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C, B] })]);
    inT(S, 'merge', '-q', '--no-edit', `origin/ticket/${B}`);
    inT(S, 'push', '-q', 'origin', `ticket/${T}`);
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    assert.equal(acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T).length, 1, 'recorded while the stack on C is open');
    // B is held against it (no longer its one unmerged dependency); declined, unstack names it
    assert.equal(S.statusRow(T).stacked_on?.ticket, B);
    S.pick(b.q, 'Still broken');
    const u = F.run(F.old, ['unstack', T, '--answer', b.q], S.SUP);
    assert.notEqual(u.status, 0);
    assert.match(S.said(u), /is stacked on c-03-other and b-01-base: name the base, unstack s-02-stacked --from <base>/);
    const moves = JSON.parse(F.sup(['moves', '--json'])).moves.find((m) => m.subject === `ticket:${T}`);
    assert.equal(moves.command, `unstack ${T} --from ${B} --answer ${b.q}`);
    F.sup(['unstack', T, '--from', B, '--answer', b.q]);
    assert.equal(S.statusRow(T).stacked_on?.ticket, C, 'still stacked on C');
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /it would land what b-01-base, a base it was stacked on, changed and main never got \(.*web\/a\/x\.js: \+"base work"/);
  } finally { F.done(); }
});

test('a planner\'s depends_on change records the stacks a branch shows too', () => {
  cfRepro('stack-perbase-plan', (S) => {
    const r = S.F.run(S.F.old, ['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })], PLANNER);
    assert.equal(r.status, 0, S.said(r));
  });
});

test('the supervisor\'s depends_on change records a stack the branch already shows on the new dependency, after the change', () => {
  const S = fleet('stack-perbase-after');
  const { F } = S;
  try {
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [] })]);
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    assert.ok(!acts(F).some((a) => a.stacked_on === B));
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [B] })]);
    assert.equal(acts(F).filter((a) => a.stacked_on === B && a.refs?.[0] === T).length, 1, 'recorded once the dependency names it');
  } finally { F.done(); }
});

test('a stacked ticket\'s merge and check-pr say it waits for its base to merge, not its touches or the log', () => {
  const S = fleet('stack-perbase-words');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    const head = S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    const r = S.merge(T, '--dry-run');
    assert.notEqual(r.status, 0);
    assert.match(S.said(r), /holds b-01-base's changes \(.*web\/a\/x\.js.*\): it is stacked on b-01-base, so it waits for its base to merge/);
    assert.doesNotMatch(S.said(r), /outside touches|log-sync/);
    const body = path.join(F.base, 'pr-body.md');
    write(body, 'x\n');
    F.g(['fetch', '-q', 'origin'], F.old);
    const ct = F.run(F.old, ['check-pr', '--head-ref', `ticket/${T}`, '--sha', head, '--title', `${T}: x`, '--body-file', body]);
    assert.notEqual(ct.status, 0);
    assert.match(S.said(ct), /it is stacked on b-01-base, so it waits for its base to merge/);
    assert.doesNotMatch(S.said(ct), /outside touches|log-sync/);
  } finally { F.done(); }
});

test('the content rule lists the lines it refuses; a fresh Stack-check review that names a line as intended clears that line alone', () => {
  const S = fleet('stack-perbase-intended');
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
    const refusal = () => S.said(S.merge(T, '--dry-run'));
    // a final review at the head whose record says the stack check, naming these lines as intended
    let pass = 2;
    const intended = (lines) => {
      const w = S.wts[T];
      const head = F.g(['rev-parse', 'HEAD'], w);
      write(path.join(w, `docs/devteam/project/tickets/${T}/reviews/final-${pass}.md`), `- Stack check: ${B}\n${lines.map((l) => `- Intended: ${l}\n`).join('')}${review('reviewer-b', head)}`);
      F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${pass}`], w); F.g(['push', '-q', '--force', 'origin', `ticket/${T}`], w);
      pass++;
    };
    intended([]);
    let said = refusal();
    for (const h of hits) assert.ok(said.includes(h), `the refusal lists ${h}: ${said}`);
    assert.match(said, /or, for a line it means to carry, have a fresh final review at its head say "- Stack check: b-01-base" and name it, as listed here, on a line "- Intended: <the line>"/);
    // one named: only the other is refused
    intended([hits[0]]);
    said = refusal();
    assert.ok(!said.includes(hits[0]), 'the line named as intended is cleared');
    assert.ok(said.includes(hits[1]), 'the other is still refused');
    // a review that names it but is not the stack check clears nothing
    const w = S.wts[T];
    const head = F.g(['rev-parse', 'HEAD'], w);
    write(path.join(w, `docs/devteam/project/tickets/${T}/reviews/final-${pass}.md`), `- Intended: ${hits[1]}\n${review('reviewer-b', head)}`);
    F.g(['add', '-A'], w); F.g(['commit', '-qm', `review ${pass}`], w); F.g(['push', '-q', '--force', 'origin', `ticket/${T}`], w);
    pass++;
    assert.ok(refusal().includes(hits[1]), 'no Stack check line: nothing is cleared');
    // both named: the content rule is satisfied
    intended(hits);
    said = refusal();
    assert.doesNotMatch(said, /it would land what b-01-base/);
  } finally { F.done(); }
});
