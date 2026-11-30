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
import { threadsFixture, write, review, until } from './lib/kit.mjs';
import { startWait } from './lib/wait-trace.mjs';

const TDIR = (wt, id) => path.join(wt, 'docs/devteam/project/tickets', id);
const PLAN = '# plan\n\n## TL;DR\n\n- add the page and its test\n\n## Tasks\n\n- T1 page\n';
const finding = (sev, disp) => `| F1 | ${sev} | spec §2 | spec.md | defect: the edge is missing | ${disp} |\n`;
const NO_PANE = 'no-such-session:0';

function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'stand', '--json', JSON.stringify({ title: 'Stand', goals: [F.goal], stories: [{ id: 'ST-S1', text: 'approvals stand', release: 'v1.0.0' }] })]);
  const add = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'stand', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['ST-S1'], depends_on: [], touches: [`src/${id}/**`], done_when: ['its test passes in CI'], ...extra })]);
  // a ticket's branch in its own worktree, and a commit there
  const branch = (id) => { const wt = path.join(F.base, `wt-${id}`); F.g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], F.old); return wt; };
  const commit = (wt, msg) => { F.g(['add', '-A'], wt); F.g(['commit', '-qm', msg], wt); return F.g(['rev-parse', 'HEAD'], wt); };
  // a review record of a stage at a commit: its findings (body), its verdict, lines above the verdict (extra)
  const record = (id, wt, stage, at, { pass = 1, body = '', reviewer = 'reviewer-a', verdict = 'APPROVE', extra = '' } = {}) => {
    const text = review(reviewer, at).replace('|---|---|---|---|---|---|\n', `|---|---|---|---|---|---|\n${body}`).replace('Verdict: APPROVE', `${extra}Verdict: ${verdict}`);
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
  // the worker's send, as its own process makes it: what it printed, and the message id
  const send = (id, text, kind = 'review-request', pane = NO_PANE) => { const r = F.run(F.old, ['send', 'supervisor', text, '--kind', kind], { DEVTEAM_TICKET: id, DEVTEAM_SUPERVISOR: pane }); assert.equal(r.status, 0, r.err); return { id: r.out.trim(), err: r.err }; };
  const ask = (id, pane = NO_PANE) => send(id, `${id}: reviewed, please approve`, 'review-request', pane).id;
  const sweep = (env = {}) => JSON.parse(F.sup(['standing-approvals', '--json'], env));
  const acts = (id, cls) => JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((a) => a.class === cls && (a.refs ?? [])[0] === id);
  const open = () => JSON.parse(F.sup(['messages', '--open', '--to', 'supervisor', '--json']));
  const stamp = () => { const at = new Date(Date.now() - 60000).toISOString(); return `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`; };
  return { F, add, branch, commit, record, reviewed, send, ask, sweep, acts, open, stamp };
}

test('a risk normal ticket: the kit logs approve-spec, then approve-plan, as the standing approval, once each', () => {
  const S = setup('standing-normal');
  try {
    const id = 'web-01-page';
    S.add(id);
    const wt = S.branch(id);
    // pass 1 raised an Important finding the author marks fixed: not the kit's to settle, whatever the cell says
    S.reviewed(id, wt, 'spec', { body: finding('Important', 'fixed in the next commit') });
    const first = S.ask(id);
    const r1 = S.sweep();
    assert.deepEqual(r1.approved, [], JSON.stringify(r1));
    assert.match(r1.left.find((l) => l.message === first)?.why ?? '', /spec-1\.md raised Important F1: a fresh pass decides it/);
    // the author fixes the spec, and pass 2, the cold confirm, approves at the new head with nothing blocking
    write(path.join(TDIR(wt, id), 'spec.md'), `# spec\n\n${id}\n\nthe edge, handled\n`);
    const fixed = S.commit(wt, `${id}: spec fix`);
    S.record(id, wt, 'spec', fixed, { pass: 2, reviewer: 'reviewer-b', body: '| F1 | Minor | spec §3 | spec.md | other: a word | wont-fix |\n' });
    // the request the kit left is the supervisor's now: no later sweep judges it again
    assert.deepEqual(S.sweep(), { approved: [], left: [] }, 'a left request is judged once');
    const req = S.ask(id);
    const r = S.sweep();
    // the new request is answered, and its approval settles the first too
    assert.deepEqual(r.approved.map((a) => `${a.ticket} ${a.class} ${a.message}`), [`${id} approve-spec ${req}`], JSON.stringify(r));
    const [a] = S.acts(id, 'approve-spec');
    assert.equal(a.standing, true, 'the act says it is the standing approval');
    assert.equal(a.created_by, 'supervisor', "it is the supervisor's approval");
    assert.ok(!S.open().some((m) => m.id === req || m.id === first), 'both requests are answered');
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
  } finally { S.F.done(); }
});

test('each guard leaves the request for the supervisor, and one failed check leaves the sweep going', () => {
  const S = setup('standing-left');
  try {
    const door = '- Goal-level door: q-20260101-000000000-supervisor covers this plan\n\n';
    // [ticket, ticket fields, its spec review, what it asks first (setup), why it is left]
    const cases = [
      ['web-11-high', { risk: 'high' }, {}, null, /risk high/],
      ['web-12-door', { one_way_doors: ['drops the old table'] }, {}, null, /one-way doors/],
      ['web-13-contract', { contracts: { provides: ['page-api'] } }, {}, null, /contract/],
      ['web-14-finding', {}, { body: finding('Important', '') }, null, /raised Important F1/],
      ['web-15-stale', {}, { stale: true }, null, /does not hold/],
      ['web-16-unsure', { size: 'M' }, {}, null, /uncertainty high/],
      ['web-17-changes', {}, { verdict: 'CHANGES' }, null, /spec-1\.md is no named APPROVE/],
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
      // the author overruled pass 1's Important finding, and pass 2 approved with nothing blocking: still the supervisor's read
      ['web-32-overruled', {}, { body: finding('Important', 'wrong: the reviewer misread §2') }, (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' }), /spec-1\.md F1 is wrong: the author overruled a blocking finding/],
    ];
    for (const [id, extra, how, before] of cases) {
      S.add(id, extra);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      // the spec changed after its review: the verdict is no longer at this head
      if (how.stale) { write(path.join(TDIR(wt, id), 'spec.md'), '# spec\n\nchanged after the review\n'); S.commit(wt, `${id}: spec edit`); }
      before?.(id, wt);
      if (id === 'web-24-page') S.send(id, `review ready: docs/devteam/project/tickets/${id}/page.html at ticket/${id}; which layout`);
      else S.ask(id);
    }
    // a plan asked for before the spec is approved: the kit judges the spec, and approves no plan
    const early = 'web-28-plan-first';
    S.add(early);
    const wtEarly = S.branch(early);
    S.reviewed(early, wtEarly, 'spec', { none: true });
    S.reviewed(early, wtEarly, 'plan');
    S.ask(early);
    // a plan with no TL;DR, its spec approved by the supervisor
    const bare = 'web-29-no-tldr';
    S.add(bare);
    const wtBare = S.branch(bare);
    S.reviewed(bare, wtBare, 'spec');
    S.F.sup(['act', '--class', 'approve-spec', '--refs', bare, '--', 'read the whole spec']);
    S.reviewed(bare, wtBare, 'plan', { text: '# plan\n\n## Tasks\n\n- T1 page\n' });
    S.ask(bare);
    // and an eligible ticket asked after the one whose check dies is still approved
    const after = 'web-30-after';
    S.add(after);
    S.reviewed(after, S.branch(after), 'spec');
    S.ask(after);
    const r = S.sweep({ DEVTEAM_TEST_STANDING_DIE: 'web-27-dies' });
    // every case's outcome, so a broken guard names its case (and a mutation check names each one)
    const wrong = [];
    for (const [id, , , , why] of [...cases, [early, , , , /no spec review/], [bare, , , , /the plan .*TL;DR/]]) {
      const said = r.left.find((l) => l.ticket === id)?.why ?? '(not judged)';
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
    S.ask(id);
    const r = S.sweep();
    assert.deepEqual(r.approved, []);
    assert.match(r.left.find((l) => l.ticket === id)?.why ?? '', /approve-spec is on the ladder/);
    // the ladder back as it was, and the ticket's goal parked: still the supervisor's
    fs.writeFileSync(c, text);
    S.F.ok(S.F.old, ['goal', 'hold', S.F.goal, 'park', '--owner', '--reason', 'later']);
    const parked = 'web-42-parked';
    S.add(parked);
    S.reviewed(parked, S.branch(parked), 'spec');
    S.ask(parked);
    const r2 = S.sweep();
    assert.deepEqual(r2.approved, []);
    assert.match(r2.left.find((l) => l.ticket === parked)?.why ?? '', /its goal or the fleet is parked/);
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
  const w = startWait({ F: S.F, DT: path.join(S.F.old, 'docs/devteam/scripts/devteam.mjs') }, { DEVTEAM_SUPERVISOR: pane.target, DEVTEAM_TEST_STANDING_DIE: 'web-23-later' }, 3);
  try {
    await until(() => w.lines().length > 0 || w.child.exitCode !== null, 'a first snapshot');
    const sent = S.send(id, `${id}: reviewed, please approve`, 'review-request', pane.target);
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
    const quiet = S.send(later, `${later}: reviewed, please approve`, 'review-request', pane.target);
    assert.match(quiet.err, /not typed into its pane/);
    await until(() => w.out().includes(quiet.id) || w.child.exitCode !== null, 'the left request reported');
    if (w.child.exitCode !== null) await w.done;
    assert.match(w.out(), new RegExp(quiet.id), `wait reports the request the kit left: ${w.out()}${w.err()}`);
    assert.equal(S.acts(later, 'approve-spec').length, 0);
  } finally { w.kill(); }
});
