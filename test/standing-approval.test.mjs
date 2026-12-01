// The supervisor's standing approval (constitution.md §1, quality.md §3): on a risk normal ticket
// with no one-way door and no contract, the kit logs approve-spec and approve-plan itself, from the
// supervisor's wait, once the worker asks and the latest review of that stage approves at the head
// and raised no blocking finding. Supervisors were spending a turn on each of about 570 such
// requests a week, approving from the same verdict the kit can read, so send logs such a request
// without typing it into the supervisor's pane. Anything else (high risk, a door, a contract, a
// blocking finding no fresh pass settled, a verdict that no longer holds, a held or trial ticket, a
// class on the ladder, an owner page, another open ask) stays the supervisor's, and reaches it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture, write, review, until } from './lib/kit.mjs';
import { startWait } from './lib/wait-trace.mjs';

const TDIR = (wt, id) => path.join(wt, 'docs/devteam/project/tickets', id);
const PLAN = '# plan\n\n## TL;DR\n\n- add the page and its test\n\n## Tasks\n\n- T1 page\n';
const finding = (sev, disp) => `| F1 | ${sev} | spec §2 | spec.md | defect: the edge is missing | ${disp} |\n`;
const NO_PANE = 'no-such-session:0';
// the spec and plan reviewer's word that it found no one-way door the ticket doesn't list (quality.md §3)
const DOORS = "- One-way doors: none beyond the ticket's\n\n";

function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'stand', '--json', JSON.stringify({ title: 'Stand', goals: [F.goal], stories: [{ id: 'ST-S1', text: 'approvals stand', release: 'v1.0.0' }] })]);
  const add = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stand', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['ST-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...extra })]);
  // a ticket's branch in its own worktree, and a commit there
  const branch = (id) => { const wt = path.join(F.base, `wt-${id}`); F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], F.old); return wt; };
  const commit = (wt, msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
  // a review record of a stage at a commit: its findings (body), its verdict, lines above the verdict (extra)
  const record = (id, wt, stage, at, { pass = 1, body = '', reviewer = 'reviewer-a', verdict = 'APPROVE', extra = '', doors = DOORS } = {}) => {
    const text = review(reviewer, at).replace('|---|---|---|---|---|---|\n', `|---|---|---|---|---|---|\n${body}`).replace('Verdict: APPROVE', `${doors}${extra}Verdict: ${verdict}`);
    write(path.join(TDIR(wt, id), `reviews/${stage}-${pass}.md`), text);
    commit(wt, `${id}: ${stage} review ${pass}`);
  };
  // the spec (or plan) written and committed, then its review at that commit (none: no review)
  const reviewed = (id, wt, stage, { text = stage === 'plan' ? PLAN : `# spec\n\n${id}\n`, none = false, ...how } = {}) => {
    write(path.join(TDIR(wt, id), `${stage}.md`), text);
    const at = commit(wt, `${id}: ${stage}`);
    if (!none) record(id, wt, stage, at, how);
    return at;
  };
  // a wait is running (it marks run/standing-wait with its live pid each cycle; this test's own pid
  // stands in), so send may leave a request to it
  const waitRan = () => write(path.join(F.old, 'docs/devteam/run/standing-wait'), `${process.pid}\n`);
  // the worker's send, as its own process makes it: what it printed, and the message id
  const send = (id, text, kind = 'review-request', pane = NO_PANE, { wait = true } = {}) => { if (wait) waitRan(); const r = F.run(F.old, ['send', 'supervisor', text, '--kind', kind], { DEVTEAM_TICKET: id, DEVTEAM_SUPERVISOR: pane }); assert.equal(r.status, 0, r.err); return { id: r.out.trim(), err: r.err, why: r.err.match(/not the standing approval's: (.*)$/m)?.[1] ?? null }; };
  const ask = (id, pane = NO_PANE) => send(id, `${id}: reviewed, please approve`, 'review-request', pane).id;
  const sweep = (env = {}) => JSON.parse(F.sup(['standing-approvals', '--json'], env));
  const acts = (id, cls) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === cls && (a.refs ?? [])[0] === id);
  const open = () => JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json']));
  const stamp = () => { const at = new Date(Date.now() - 60000).toISOString(); return `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`; };
  return { F, add, branch, commit, record, reviewed, send, ask, sweep, acts, open, stamp, waitRan };
}

test('a risk normal ticket: the kit logs approve-spec, then approve-plan, as the standing approval, once each', () => {
  const S = setup('standing-normal');
  try {
    const one = 'web-01-page';
    S.add(one);
    const wt1 = S.branch(one);
    // pass 1 raised an Important finding the author marks fixed: not the kit's to settle, whatever the cell says
    S.reviewed(one, wt1, 'spec', { body: finding('Important', 'fixed in the next commit') });
    const sent = S.send(one, `${one}: reviewed, please approve`);
    // send says so, and types it into the supervisor's pane: the supervisor's, never the sweep's
    assert.match(sent.why ?? '', /spec-1\.md raised F1 \(Important\): a fresh pass decides it/, sent.err);
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
    // the author fixes the spec and pass 2 approves, but the typed request is still in the
    // supervisor's pane: the stage is the supervisor's, so the next request goes there too
    write(path.join(TDIR(wt1, one), 'spec.md'), `# spec\n\n${one}\n\nthe edge, handled\n`);
    S.record(one, wt1, 'spec', S.commit(wt1, `${one}: spec fix`), { pass: 2, reviewer: 'reviewer-b' });
    assert.match(S.send(one, `${one}: fixed, please approve`).why ?? '', new RegExp(`its request ${sent.id} is open with you`));
    assert.deepEqual(S.sweep(), { approved: [], left: [] }, 'a typed request is never judged, nor one beside it');
    assert.equal(S.acts(one, 'approve-spec').length, 0);
    // the same history with the fix and the cold confirm before the request: the kit's
    const id = 'web-02-page';
    S.add(id);
    const wt = S.branch(id);
    S.reviewed(id, wt, 'spec', { body: finding('Important', 'fixed') });
    write(path.join(TDIR(wt, id), 'spec.md'), `# spec\n\n${id}\n\nthe edge, handled\n`);
    S.record(id, wt, 'spec', S.commit(wt, `${id}: spec fix`), { pass: 2, reviewer: 'reviewer-b', body: '| F1 | Minor | spec §3 | spec.md | other: a word | wont-fix |\n' });
    const req = S.ask(id);
    const r = S.sweep();
    assert.deepEqual(r.approved.map((a) => `${a.ticket} ${a.class} ${a.message}`), [`${id} approve-spec ${req}`], JSON.stringify(r));
    assert.equal(JSON.parse(S.F.sup(['log', '--type', 'message', '--json'])).find((m) => m.id === req)?.standing, true, 'the quiet request carries the mark');
    const [a] = S.acts(id, 'approve-spec');
    assert.equal(a.standing, true, 'the act says it is the standing approval');
    assert.equal(a.created_by, 'supervisor', "it is the supervisor's approval");
    assert.ok(!S.open().some((m) => m.id === req), 'the request is answered');
    const told = JSON.parse(S.F.sup(['messages', '--to', id, '--json'])).find((m) => m.re === req);
    assert.match(told?.text ?? '', /standing approval/, 'the worker is told, citing its request');
    // idempotent: nothing more on a second sweep, and approve-plan waits for its own request and review
    assert.deepEqual(S.sweep().approved, []);
    assert.equal(S.acts(id, 'approve-spec').length, 1);
    assert.equal(S.acts(id, 'approve-plan').length, 0);
    S.reviewed(id, wt, 'plan');
    S.ask(id);
    assert.deepEqual(S.sweep().approved.map((x) => x.class), ['approve-plan']);
    assert.equal(S.acts(id, 'approve-plan')[0].standing, true);
    assert.deepEqual(S.sweep().approved, [], 'once');
    // check-ticket counts the standing approvals as approvals
    const fails = S.F.run(S.F.old, ['check-ticket', id, '--sha', S.F.g(['rev-parse', 'HEAD'], wt)], S.F.SUP);
    assert.doesNotMatch(`${fails.out}\n${fails.err}`, /spec not approved|plan not approved/);
    // log-check takes the lines; a standing mark on another class is refused
    S.F.ok(S.F.old, ['log-check']);
    const bad = S.F.checkWith(['supervisor', { type: 'act', class: 'merge-word', what: 'x', refs: [id], standing: true, id: `a-${S.stamp()}-supervisor` }, null]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.said, /standing is on the supervisor's approve-spec and approve-plan/);
    // and the quiet mark only on a ticket's own review-request to the supervisor: not on its info, nor on the supervisor's line
    for (const [by, o] of [[id, { type: 'message', to: 'supervisor', kind: 'info', text: 'x', standing: true }], ['supervisor', { type: 'message', to: id, kind: 'ruling', text: 'x', standing: true }]]) {
      // a session's lines are in a file of its own name (log/<ticket>.jsonl); the supervisor's by month
      const no = S.F.checkWith([by, { ...o, id: `m-${S.stamp()}-${by}` }, by === 'supervisor' ? null : `${by}.jsonl`]);
      assert.notEqual(no.status, 0, JSON.stringify(o));
      assert.match(no.said, /standing is send's mark on a ticket's review-request to the supervisor/, no.said);
    }
  } finally { S.F.done(); }
});

test('each guard leaves the request for the supervisor, and one failed check leaves the sweep going', () => {
  const S = setup('standing-left');
  try {
    const door = '- Goal-level door: q-20260101-000000000-supervisor covers this plan\n\n';
    // a spec record written by hand (its findings part given), at the spec's commit
    const own = (findings) => (id, wt) => { const at = S.F.g(['rev-parse', 'HEAD'], wt); write(path.join(TDIR(wt, id), 'reviews/spec-1.md'), `- Reviewer: reviewer-a\n\n${DOORS}${findings}\nVerdict: APPROVE ${at}\n`); S.commit(wt, `${id}: spec review`); };
    // a clean second pass after the first
    const again = (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' });
    // [ticket, ticket fields, its spec review, what it asks first (setup), why it is left]
    const cases = [
      ['web-11-high', { risk: 'high' }, {}, null, /risk high/],
      ['web-12-door', { one_way_doors: ['drops the old table'] }, {}, null, /one-way doors/],
      ['web-13-contract', { contracts: { provides: ['page-api'] } }, {}, null, /contract/],
      ['web-14-finding', {}, { body: finding('Important', '') }, null, /raised F1 \(Important\)/],
      ['web-34-bold', {}, { body: finding('**Important**', '') }, null, /raised F1 \(\*\*Important\*\*\)/],
      ['web-33-no-door-line', {}, { doors: '' }, null, /spec-1\.md has no "- One-way doors: none beyond the ticket's" line/],
      ['web-15-stale', {}, { stale: true }, null, /does not hold/],
      ['web-16-unsure', { size: 'M' }, {}, null, /uncertainty high/],
      ['web-17-changes', {}, { verdict: 'CHANGES', body: finding('Minor', '') }, null, /spec-1\.md is no named APPROVE/],
      ['web-18-unnamed', {}, { reviewer: '<name>' }, null, /spec-1\.md is no named APPROVE/],
      ['web-19-held', {}, {}, (id) => S.F.sup(['ticket', 'hold', id, '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]), /superseded, merged or held/],
      ['web-20-superseded', { superseded_by: 'web-11-high' }, {}, null, /superseded, merged or held/],
      ['web-21-trial', {}, {}, (id) => S.F.hand('supervisor', { type: 'act', class: 'improvement-trial', what: `lighter review depth: ${id}`, refs: [id], reversible: true, id: `a-${S.stamp()}-supervisor` }, 60000), /a trial's ticket/],
      ['web-22-cites-door', {}, { extra: door }, null, /cites a one-way door/],
      ['web-23-unreviewed', {}, { none: true }, null, /no spec review/],
      ['web-24-page', {}, {}, null, /owner review page/],
      ['web-25-blocked', {}, {}, (id) => S.send(id, 'blocked on the vendor key', 'blocked'), /its blocked message m-\S+ is open/],
      ['web-26-asked', {}, {}, (id) => S.F.sup(['ask', '--question', 'Should the page ship before the billing page?', '--ticket', id, '--recommendation', 'yes']), /the owner's question q-\S+ about it is open/],
      ['web-27-dies', {}, {}, null, /the check failed: the check died \(test, web-27-dies\)/],
      ['web-31-self', {}, { reviewer: 'web-31-self' }, null, /reviewer is the ticket itself/],
      ['web-36-odd-id', {}, { body: '| F-1 | Important | spec §2 | spec.md | defect: the edge is missing | |\n' }, null, /spec-1\.md is not in the kit's review format \(quality\.md §3\): it has a findings row the kit can't read \(id F-1, line \d+\)/],
      // an earlier pass's dissent under an id the parser can't read, then a clean pass: still unread, so the supervisor's
      ['web-37-earlier-odd', {}, { verdict: 'CHANGES', body: '| F-1 | Critical | spec §2 | spec.md | defect: the edge is missing | wrong |\n' }, (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' }), /spec-1\.md is not in the kit's review format .*: it has a findings row the kit can't read \(id F-1, line \d+\)/],
      // a table with no Disposition column and a bold id
      ['web-38-no-disposition', {}, { none: true }, own('| Id | Severity | Finding |\n|---|---|---|\n| **F1** | Critical | defect: the edge is missing |\n'), /spec-1\.md is not in the kit's review format .*: its table's header is not \| Id \| Severity/],
      // Only the kit's own record format is read (quality.md §3); any other shape is the supervisor's, however harmless.
      // An earlier CHANGES pass's Critical as a bullet, overruled, then a clean pass
      ['web-91-bullet', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: '- F1 (Critical, spec §2): the spec deletes the users table. Disposition: wrong, the reviewer misread.\n\n' }, again, /spec-1\.md is not in the kit's review format .*: line \d+ says "Critical" outside a finding row/],
      // a numbered-list Important in an approving record, its table empty
      ['web-92-numbered', {}, { extra: '1. **Important** (spec §2): no test for the edge.\n\n' }, null, /spec-1\.md is not in the kit's review format .*: line \d+ says "Important" outside a finding row/],
      // a table without leading pipes (GitHub renders it), in the latest record
      ['web-93-pipeless', {}, { none: true }, own('Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\nF1 | Critical | spec §2 | spec.md | defect: drops data | wrong\n'), /spec-1\.md is not in the kit's review format .*: it has no findings table/],
      // the same beside an empty canonical table, in an earlier CHANGES pass
      ['web-94-pipeless-earlier', {}, { verdict: 'CHANGES', body: finding('Minor', 'fixed'), extra: 'Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\nF1 | Critical | spec §2 | spec.md | defect: drops data | wrong: misread\n\n' }, again, /spec-1\.md is not in the kit's review format .*: line \d+ looks like a table row outside the findings table/],
      // no Disposition column, Severity in column 2 holding Critical while column 1 says Minor (parseReview reads column 1)
      ['web-95-severity-column', {}, { none: true }, own('| Id | Was | Severity | Finding |\n|---|---|---|---|\n| F1 | Minor | Critical | defect: drops data |\n'), /spec-1\.md is not in the kit's review format .*: its table's header is not \| Id \| Severity/],
      // a blank line inside the table: the overruled Critical after it is a second table, never a finding row
      ['web-96-blank-in-table', {}, { verdict: 'CHANGES', body: `${finding('Minor', 'fixed')}\n| F-1 | Critical | spec §2 | spec.md | defect: drops data | wrong: misread |\n` }, again, /spec-1\.md is not in the kit's review format .*: it has 2 tables/],
      // a header with no separator row under it: its first row is no header to skip
      ['web-97-no-separator', {}, { none: true }, own('| Id | Severity | Rule | Where | Finding | Disposition |\n| F1 | Critical | spec §2 | spec.md | defect: drops data | wrong |\n'), /spec-1\.md is not in the kit's review format .*: its table has no separator row under the header/],
      // an earlier CHANGES pass with no finding row: what it objected to is written some other way
      ['web-98-changes-empty', {}, { verdict: 'CHANGES', extra: 'The edge case is missing; see my notes.\n\n' }, again, /spec-1\.md is not in the kit's review format .*: it is CHANGES with no finding row/],
      // a request that asks the supervisor something besides the approval
      ['web-39-asks-more', {}, {}, null, /its text says more than the ask \("also"\)/],
      // the author overruled pass 1's Important finding, and pass 2 approved with nothing blocking: still the supervisor's read
      ['web-32-overruled', {}, { body: finding('Important', 'wrong: the reviewer misread §2') }, (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' }), /spec-1\.md F1 is wrong: the author overruled a blocking finding/],
    ];
    const sent = new Map(); // each request as send saw it: why it typed it, or none (left to the wait)
    for (const [id, extra, how, before] of cases) {
      S.add(id, extra);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      // the spec changed after its review: the verdict is no longer at this head
      if (how.stale) { write(path.join(TDIR(wt, id), 'spec.md'), '# spec\n\nchanged after the review\n'); S.commit(wt, `${id}: spec edit`); }
      before?.(id, wt);
      const asks = { 'web-24-page': `review ready: docs/devteam/project/tickets/${id}/page.html at ticket/${id}; which layout`, 'web-39-asks-more': `${id}: spec reviewed, please approve; also the reviewer wondered about a door, your call` };
      sent.set(id, S.send(id, asks[id] ?? `${id}: reviewed, please approve`));
    }
    // a plan asked for before the spec is approved: the kit judges the spec, and approves no plan
    const early = 'web-28-plan-first';
    S.add(early);
    const wtEarly = S.branch(early);
    S.reviewed(early, wtEarly, 'spec', { none: true });
    S.reviewed(early, wtEarly, 'plan');
    sent.set(early, S.send(early, `${early}: reviewed, please approve`));
    // a plan with no TL;DR, its spec approved by the supervisor
    const bare = 'web-29-no-tldr';
    S.add(bare);
    const wtBare = S.branch(bare);
    S.reviewed(bare, wtBare, 'spec');
    S.F.sup(['act', '--class', 'approve-spec', '--refs', bare, '--', 'read the whole spec']);
    S.reviewed(bare, wtBare, 'plan', { text: '# plan\n\n## Tasks\n\n- T1 page\n' });
    sent.set(bare, S.send(bare, `${bare}: reviewed, please approve`));
    // an eligible ticket whose request was sent with no wait running: typed into the pane, so the supervisor's, never judged
    const nowait = 'web-35-nowait';
    S.add(nowait);
    S.reviewed(nowait, S.branch(nowait), 'spec');
    fs.rmSync(path.join(S.F.old, 'docs/devteam/run/standing-wait'), { force: true });
    const typed = S.send(nowait, `${nowait}: reviewed, please approve`, 'review-request', NO_PANE, { wait: false });
    assert.match(typed.why ?? '', /no wait is running to judge it/, 'with no wait running, send types it');
    // and an eligible ticket asked after the one whose check dies is still approved
    const after = 'web-30-after';
    S.add(after);
    const atAfter = S.reviewed(after, S.branch(after), 'spec');
    // the ask's own words, its record and the commit among them, are still the kit's
    assert.equal(S.send(after, `${after}: spec reviewed (reviews/spec-1.md at ${atAfter.slice(0, 7)}), please approve.`).why, null, 'the ask alone is quiet');
    const r = S.sweep({ DEVTEAM_TEST: '1', DEVTEAM_TEST_STANDING_DIE: 'web-27-dies' });
    assert.ok(!r.left.some((l) => l.ticket === nowait) && !r.approved.some((a) => a.ticket === nowait), `a typed request is not judged: ${JSON.stringify(r)}`);
    assert.ok(S.open().some((m) => m.id === typed.id), 'it stays open for the supervisor');
    // every case's outcome, so a broken guard names its case (and a mutation check names each one)
    const wrong = [];
    for (const [id, , , , why] of [...cases, [early, , , , /no spec review/], [bare, , , , /the plan .*TL;DR/]]) {
      // the guard speaks at send (the request typed, and never judged after) or, for one that passed
      // then and failed in the sweep (the check that dies), in the sweep's left
      const said = sent.get(id)?.why ?? r.left.find((l) => l.ticket === id)?.why ?? '(not judged)';
      if (!why.test(said)) wrong.push(`${id}: left for "${said}", expected ${why}`);
      if (S.acts(id, 'approve-spec').length + S.acts(id, 'approve-plan').length !== (id === bare ? 1 : 0)) wrong.push(`${id}: approved`);
      if (!S.open().some((m) => m.created_by === id && m.kind === 'review-request')) wrong.push(`${id}: its request is not open for the supervisor`);
    }
    assert.deepEqual(wrong, []);
    assert.deepEqual(r.approved.map((a) => `${a.ticket} ${a.class}`), [`${after} approve-spec`], JSON.stringify(r.approved));
    // the supervisor's own approval is unchanged
    S.F.sup(['act', '--class', 'approve-spec', '--refs', 'web-11-high', '--', 'read the whole spec']);
    assert.equal(S.acts('web-11-high', 'approve-spec')[0].standing, undefined, "the supervisor's own approval carries no standing mark");
  } finally { S.F.done(); }
});

test('a class the owner put on the ladder, and a parked goal, are left for the supervisor', () => {
  const S = setup('standing-ladder');
  try {
    const c = path.join(S.F.old, 'docs/devteam/governance/constitution.md');
    const text = fs.readFileSync(c, 'utf8');
    const [block, body] = text.match(/```json devteam\s*\n([\s\S]*?)\n```/);
    const L = JSON.parse(body);
    fs.writeFileSync(c, text.replace(block, `\`\`\`json devteam\n${JSON.stringify({ ...L, owner_only: [...(L.owner_only ?? []), 'approve-spec'] }, null, 2)}\n\`\`\``));
    const id = 'web-41-ladder';
    S.add(id);
    S.reviewed(id, S.branch(id), 'spec');
    assert.match(S.send(id, `${id}: reviewed, please approve`).why ?? '', /approve-spec is on the ladder/);
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
    // the ladder back as it was, and the ticket's goal parked: still the supervisor's
    fs.writeFileSync(c, text);
    S.F.ok(S.F.old, ['goal', 'hold', S.F.goal, 'park', '--owner', '--reason', 'later']);
    const parked = 'web-42-parked';
    S.add(parked);
    S.reviewed(parked, S.branch(parked), 'spec');
    assert.match(S.send(parked, `${parked}: reviewed, please approve`).why ?? '', /its goal or the fleet is parked/);
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
  } finally { S.F.done(); }
});

test("a request the supervisor holds stays its: typed, sent back, or under the owner's rule", () => {
  const S = setup('standing-held');
  try {
    // (A) a blocked message open, then the request: typed into the pane, so the supervisor's; once
    // the supervisor answers the blocked message, the sweep still doesn't approve under it
    const a = 'web-51-blocked';
    S.add(a);
    S.reviewed(a, S.branch(a), 'spec');
    const blocked = S.send(a, 'blocked on the vendor key', 'blocked');
    const reqA = S.send(a, `${a}: reviewed, please approve`);
    assert.match(reqA.why ?? '', /its blocked message m-\S+ is open/, 'typed while its blocked message is open');
    S.F.sup(['send', a, 'use the test key', '--kind', 'ruling', '--re', blocked.id], { DEVTEAM_SUPERVISOR: NO_PANE });
    // (B) a request sent before its review is committed is typed; the record lands after
    const b = 'web-52-early';
    S.add(b);
    const wtB = S.branch(b);
    const at = S.reviewed(b, wtB, 'spec', { none: true });
    const reqB = S.send(b, `${b}: reviewed, please approve`);
    assert.match(reqB.why ?? '', /no spec review/, 'typed while it has no review');
    S.record(b, wtB, 'spec', at);
    const r = S.sweep();
    assert.deepEqual(r, { approved: [], left: [] }, 'a typed request is never judged');
    assert.equal(S.acts(a, 'approve-spec').length + S.acts(b, 'approve-spec').length, 0);
    // the worker's own note on its typed request (--re) answers nothing: only the supervisor's reply does
    assert.equal(S.F.run(S.F.old, ['send', 'supervisor', 'record committed', '--kind', 'info', '--re', reqB.id], { DEVTEAM_TICKET: b, DEVTEAM_SUPERVISOR: NO_PANE }).status, 0);
    // a new request while the typed one is unanswered is the supervisor's too: it is reading that one
    assert.match(S.send(b, `${b}: committed, please approve`).why ?? '', new RegExp(`its request ${reqB.id} is open with you`));
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
    // (C) the supervisor sent the spec back: the next request is its, to see whether its objection was met
    const c = 'web-53-sent-back';
    S.add(c);
    const wtC = S.branch(c);
    S.reviewed(c, wtC, 'spec', { body: finding('Important', '') });
    const first = S.ask(c);
    S.F.sup(['send', c, 'the edge in §2 is missing; send it back after a fresh pass', '--kind', 'ruling', '--re', first], { DEVTEAM_SUPERVISOR: NO_PANE });
    write(path.join(TDIR(wtC, c), 'spec.md'), `# spec\n\n${c}\n\nthe edge, handled\n`);
    S.record(c, wtC, 'spec', S.commit(wtC, `${c}: spec fix`), { pass: 2, reviewer: 'reviewer-b' });
    assert.match(S.send(c, `${c}: fixed, please approve`).why ?? '', new RegExp(`you answered its request ${first} without approving`));
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
    // (D) an owner's standing rule scoped to the class: the supervisor's to apply
    S.F.ok(S.F.old, ['knowledge', 'add', '--kind', 'preference', '--statement', 'Read every spec yourself', '--scope', 'class:approve-spec', '--owner']);
    const d = 'web-54-rule';
    S.add(d);
    S.reviewed(d, S.branch(d), 'spec');
    assert.match(S.send(d, `${d}: reviewed, please approve`).why ?? '', /the owner's rule k-\S+ speaks to approve-spec/);
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
  } finally { S.F.done(); }
});

test('escalated, corrected, approved by hand, a held lock and the test hook', () => {
  const S = setup('standing-more');
  try {
    // (E) the supervisor escalated the ticket's design change to the owner with ask --re only
    const e = 'web-61-escalated';
    S.add(e);
    S.reviewed(e, S.branch(e), 'spec');
    const dc = S.send(e, 'design change: split the page in two', 'design-change');
    S.F.sup(['ask', '--re', dc.id, '--goal', S.F.goal, '--question', 'Split the page in two?', '--recommendation', 'yes']);
    assert.match(S.send(e, `${e}: reviewed, please approve`).why ?? '', /the owner's question q-\S+ about it is open/);
    // (F) a standing approve-spec the supervisor corrected: the plan is the supervisor's
    const f = 'web-62-corrected';
    S.add(f);
    const wtF = S.branch(f);
    S.reviewed(f, wtF, 'spec');
    S.ask(f);
    const [act] = S.sweep().approved;
    assert.equal(act?.ticket, f);
    S.F.sup(['correct', act.act, '--reason', 'the spec misses the empty state', '--retro']);
    S.reviewed(f, wtF, 'plan');
    assert.match(S.send(f, `${f}: plan reviewed, please approve`).why ?? '', new RegExp(`you corrected the standing approval ${act.act}`));
    // (G) the supervisor approved the spec itself and said so with --re: the plan request is still the kit's
    const g = 'web-63-by-hand';
    S.add(g);
    const wtG = S.branch(g);
    S.reviewed(g, wtG, 'spec', { doors: '' });
    const specReq = S.send(g, `${g}: reviewed, please approve`);
    assert.match(specReq.why ?? '', /no "- One-way doors/);
    S.F.sup(['act', '--class', 'approve-spec', '--refs', g, '--', 'read the whole spec']);
    S.F.sup(['send', g, 'spec approved, go on', '--kind', 'ruling', '--re', specReq.id], { DEVTEAM_SUPERVISOR: NO_PANE });
    S.reviewed(g, wtG, 'plan');
    assert.equal(S.send(g, `${g}: plan reviewed, please approve`).why, null, 'quiet');
    // a sweep while another holds the lock waits, then fails, and approves nothing
    const lock = path.join(S.F.old, 'docs/devteam/run/standing-sweep.lock');
    fs.mkdirSync(lock, { recursive: true });
    const blocked = S.F.run(S.F.old, ['standing-approvals', '--json'], S.F.SUP);
    assert.notEqual(blocked.status, 0, `a held lock stops the sweep: ${blocked.out}`);
    assert.equal(S.acts(g, 'approve-plan').length, 0);
    fs.rmSync(lock, { recursive: true, force: true });
    // the test hook does nothing outside a test run (DEVTEAM_TEST unset): the plan is approved
    assert.deepEqual(S.sweep({ DEVTEAM_TEST: '', DEVTEAM_TEST_STANDING_DIE: g }).approved.map((x) => `${x.ticket} ${x.class}`), [`${g} approve-plan`]);
  } finally { S.F.done(); }
});

test("send keeps a request the kit can approve out of the supervisor's pane, and the wait answers it; one it can't is typed, or reported", async (t) => {
  const S = setup('standing-wait');
  t.after(() => S.F.done());
  const pane = S.F.standIn();
  const id = 'web-21-wait';
  S.add(id);
  const wt = S.branch(id);
  S.reviewed(id, wt, 'spec');
  // one it can't approve (high risk) is typed into the pane at send time, as every message is
  const high = 'web-22-high';
  S.add(high, { risk: 'high' });
  S.reviewed(high, S.branch(high), 'spec');
  const typedReq = S.ask(high, pane.target);
  await until(() => pane.typed().includes(typedReq), 'the high-risk request typed into the pane');
  // a worker at work and no high finding open, so nothing else wakes the wait
  S.F.ok(S.F.old, ['phase', 'spec'], { DEVTEAM_TICKET: id, DEVTEAM_SUPERVISOR: NO_PANE });
  const highs = () => JSON.parse(S.F.sup(['metrics', '--json'])).findings.filter((f) => f.severity === 'high');
  for (const f of highs()) S.F.sup(['ack', f.kind, f.subject, '--reason', 'test']);
  // the supervisor answers the typed one (here: holds it for its own read), so it wakes no wait below
  S.F.sup(['send', high, 'I read the whole spec first', '--kind', 'ruling', '--re', typedReq], { DEVTEAM_SUPERVISOR: NO_PANE });
  // no mark but the wait's own from here: the sends below rely on the running wait's
  fs.rmSync(path.join(S.F.old, 'docs/devteam/run/standing-wait'), { force: true });
  const w = startWait({ F: S.F, DT: path.join(S.F.old, 'docs/devteam/scripts/devteam.mjs') }, { DEVTEAM_SUPERVISOR: pane.target, DEVTEAM_TEST: '1', DEVTEAM_TEST_STANDING_DIE: 'web-23-later' }, 3);
  try {
    await until(() => w.lines().length > 0 || w.child.exitCode !== null, 'a first snapshot');
    const sent = S.send(id, `${id}: reviewed, please approve`, 'review-request', pane.target, { wait: false });
    assert.match(sent.err, /logged for the supervisor's wait, not typed into its pane/, 'send says it did not type it');
    await until(() => S.acts(id, 'approve-spec').length > 0 || w.child.exitCode !== null, 'the standing approval');
    assert.equal(S.acts(id, 'approve-spec')[0]?.standing, true, `${w.out()}${w.err()}`);
    // and the request never reaches the supervisor: a few cycles on, wait has not reported it, nor the pane shown it
    const n = w.lines().length;
    await until(() => w.lines().length >= n + 3 || w.child.exitCode !== null, 'three more cycles');
    if (w.child.exitCode !== null) await w.done;
    assert.doesNotMatch(w.out(), new RegExp(sent.id), 'the answered request is not reported');
    assert.ok(!pane.typed().includes(sent.id), 'nor typed into the pane');
    assert.ok(!S.open().some((m) => m.id === sent.id), 'and is not open');
    // a request send kept out of the pane that the kit then leaves (here its check fails in the
    // wait's sweep) is reported by the same wait: the supervisor still hears of it in that cycle
    const later = 'web-23-later';
    S.add(later);
    S.reviewed(later, S.branch(later), 'spec');
    const quiet = S.send(later, `${later}: reviewed, please approve`, 'review-request', pane.target, { wait: false });
    assert.match(quiet.err, /not typed into its pane/);
    await until(() => w.out().includes(quiet.id) || w.child.exitCode !== null, 'the left request reported');
    if (w.child.exitCode !== null) await w.done;
    assert.match(w.out(), new RegExp(quiet.id), `wait reports the request the kit left: ${w.out()}${w.err()}`);
    assert.equal(S.acts(later, 'approve-spec').length, 0);
  } finally { w.kill(); }
  // the wait returned when it reported that request, and took its mark with it
  const mark = path.join(S.F.old, 'docs/devteam/run/standing-wait');
  assert.ok(!fs.existsSync(mark), 'a wait that returns removes its mark');
  // a mark a dead wait left (killed, so no exit ran): its pid is gone, so send types even a settleable request
  write(mark, `${spawnSync(process.execPath, ['-e', '']).pid}\n`);
  const after = 'web-24-after';
  S.add(after);
  const wtAfter = S.branch(after);
  S.reviewed(after, wtAfter, 'spec');
  const gone = S.send(after, `${after}: reviewed, please approve`, 'review-request', pane.target, { wait: false });
  assert.match(gone.why ?? '', /no wait is running to judge it/, gone.err);
  fs.rmSync(mark, { force: true });
  await until(() => pane.typed().includes(gone.id), 'the request typed with no wait running');
  // the supervisor answers what is open, so the next wait has nothing to wake on but what it is sent
  for (const m of S.open()) S.F.sup(['send', m.created_by, 'read it, going on', '--kind', 'ruling', '--re', m.id], { DEVTEAM_SUPERVISOR: NO_PANE });
  // a wait whose sweep fails keeps the requests it judged as the supervisor's: it reports them, and
  // no later sweep approves under the supervisor reading them
  const fails = 'web-25-sweep-fails';
  S.add(fails);
  S.reviewed(fails, S.branch(fails), 'spec');
  const w3 = startWait({ F: S.F, DT: path.join(S.F.old, 'docs/devteam/scripts/devteam.mjs') }, { DEVTEAM_SUPERVISOR: pane.target, DEVTEAM_TEST: '1', DEVTEAM_TEST_STANDING_SWEEP_FAIL: '1' }, 3);
  try {
    await until(() => w3.lines().length > 0 || w3.child.exitCode !== null, 'a first snapshot');
    const q3 = S.send(fails, `${fails}: reviewed, please approve`, 'review-request', pane.target, { wait: false });
    assert.equal(q3.why, null, `quiet while the wait runs: ${q3.err}`);
    await until(() => w3.out().includes(q3.id) || w3.child.exitCode !== null, 'the request reported after the failed sweep');
    if (w3.child.exitCode !== null) await w3.done;
    assert.match(w3.out(), new RegExp(q3.id), `${w3.out()}${w3.err()}`);
  } finally { w3.kill(); }
  assert.deepEqual(S.sweep(), { approved: [], left: [] }, 'the failed sweep kept it as the supervisor\'s');
  assert.equal(S.acts(fails, 'approve-spec').length, 0);
});
