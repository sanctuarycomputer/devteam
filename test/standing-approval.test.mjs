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
import { write, until } from './lib/kit.mjs';
import { setup, TDIR, finding, NO_PANE, SPEC } from './lib/standing-fixture.mjs';
import { startWait } from './lib/wait-trace.mjs';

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
    write(path.join(TDIR(wt1, one), 'spec.md'), SPEC(one, '- the edge: handled, because §2 now names it\n'));
    const fixone = S.commit(wt1, `${one}: spec fix`);
    S.checked(one, 'spec');
    S.record(one, wt1, 'spec', fixone, { pass: 2, reviewer: 'reviewer-b' });
    assert.match(S.send(one, `${one}: fixed, please approve`).why ?? '', new RegExp(`its request ${sent.id} is open with you`));
    assert.deepEqual(S.sweep(), { approved: [], left: [] }, 'a typed request is never judged, nor one beside it');
    assert.equal(S.acts(one, 'approve-spec').length, 0);
    // the same history with the fix and the cold confirm before the request: the kit's
    const id = 'web-02-page';
    S.add(id);
    const wt = S.branch(id);
    S.reviewed(id, wt, 'spec', { body: finding('Important', 'fixed') });
    write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- the edge: handled, because §2 now names it\n'));
    const fixid = S.commit(wt, `${id}: spec fix`);
    S.checked(id, 'spec');
    S.record(id, wt, 'spec', fixid, { pass: 2, reviewer: 'reviewer-b', body: '| F1 | Minor | spec §3 | spec.md | other: a word | wont-fix |\n' });
    const req = S.ask(id);
    const r = S.sweep();
    assert.deepEqual(r.approved.map((a) => `${a.ticket} ${a.class} ${a.message}`), [`${id} approve-spec ${req}`], JSON.stringify(r));
    assert.equal(JSON.parse(S.F.sup(['log', '--type', 'message', '--json'])).find((m) => m.id === req)?.standing, true, 'the quiet request carries the mark');
    const [a] = S.acts(id, 'approve-spec');
    assert.equal(a.standing, true, 'the act says it is the standing approval');
    assert.equal(a.created_by, 'supervisor', "it is the supervisor's approval");
    // and the self-checked draft it approved, as the supervisor's own act records it (metrics: checked)
    assert.deepEqual(a.selfcheck, { draft: S.F.g(['rev-parse', `ticket/${id}:docs/devteam/project/tickets/${id}/spec.md`], wt) });
    // and the commit its records were read at: the branch's head when the kit read them (final review H)
    assert.equal(a.records_at, S.F.g(['rev-parse', `ticket/${id}`], wt));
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
    // a standing approval always names the self-checked draft, and never skips the check
    for (const sc of [undefined, { draft: a.selfcheck.draft, skipped: 'approved with no self-check at all' }]) {
      const no = S.F.checkWith(['supervisor', { type: 'act', class: 'approve-spec', what: 'x', refs: [id], standing: true, selfcheck: sc, id: `a-${S.stamp()}-supervisor` }, null]);
      assert.notEqual(no.status, 0, JSON.stringify(sc));
      assert.match(no.said, /a standing approval names the self-checked draft it approved/, no.said);
    }
    // a standing act names the commit its records were read at, and no other act carries one
    const noAt = { type: 'act', class: 'approve-spec', what: 'x', refs: [id], standing: true, selfcheck: a.selfcheck, id: `a-${S.stamp()}-supervisor` };
    for (const [o, said] of [[noAt, /a standing approval names the commit its records were read at/], [{ ...noAt, records_at: 'abc1234' }, /a standing approval names the commit its records were read at/], [{ type: 'act', class: 'approve-spec', what: 'x', refs: [id], records_at: a.records_at, id: `a-${S.stamp()}-supervisor` }, /records_at is on a standing approval only/]]) {
      const no = S.F.checkWith(['supervisor', o, null]);
      assert.notEqual(no.status, 0, JSON.stringify(o));
      assert.match(no.said, said, no.said);
    }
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
    // [ticket, ticket fields, its spec review, what it asks first (setup), why it is left]
    const cases = [
      ['web-11-high', { risk: 'high' }, {}, null, /risk high/],
      ['web-12-door', { one_way_doors: ['drops the old table'] }, {}, null, /one-way doors/],
      ['web-13-contract', { contracts: { provides: ['page-api'] } }, {}, null, /contract/],
      ['web-14-finding', {}, { body: finding('Important', '') }, null, /raised F1 \(Important\)/],
      ['web-34-bold', {}, { body: finding('**Important**', '') }, null, /line \d+ rates F1 "\*\*Important\*\*"/],
      ['web-33-no-door-line', {}, { doors: '' }, null, /spec-1\.md has no "- One-way doors: none beyond the ticket's" line/],
      ['web-15-stale', {}, { stale: true }, null, /does not hold/],
      ['web-16-unsure', { size: 'M' }, {}, null, /uncertainty high/],
      ['web-17-changes', {}, { verdict: 'CHANGES', body: finding('Minor', '') }, null, /spec-1\.md is no named APPROVE/],
      // a template's "<name>" left in: read as HTML, so the record is not in the format
      ['web-18-unnamed', {}, { reviewer: '<name>' }, null, /spec-1\.md is not in the kit's review format .*: line 3 holds HTML/],
      ['web-19-held', {}, {}, (id) => S.F.sup(['ticket', 'hold', id, '--reason', 'waits on the vendor', '--for', 'external:the-vendor', '--until', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)]), /superseded, merged or held/],
      ['web-20-superseded', { superseded_by: 'web-11-high' }, {}, null, /superseded, merged or held/],
      ['web-21-trial', {}, {}, (id) => S.F.hand('supervisor', { type: 'act', class: 'improvement-trial', what: `lighter review depth: ${id}`, refs: [id], reversible: true, id: `a-${S.stamp()}-supervisor` }, 60000), /a trial's ticket/],
      ['web-22-cites-door', {}, { extra: door }, null, /spec-1\.md is not in the kit's review format .*: line \d+ names "door" outside the findings table/],
      ['web-23-unreviewed', {}, { none: true }, null, /no spec review/],
      ['web-24-page', {}, {}, null, /owner review page/],
      ['web-25-blocked', {}, {}, (id) => S.send(id, 'blocked on the vendor key', 'blocked'), /its blocked message m-\S+ is open/],
      ['web-26-asked', {}, {}, (id) => S.F.sup(['ask', '--question', 'Should the page ship before the billing page?', '--ticket', id, '--recommendation', 'yes']), /the owner's question q-\S+ about it is open/],
      ['web-27-dies', {}, {}, null, /the check failed: the check died \(test, web-27-dies\)/],
      ['web-31-self', {}, { reviewer: 'web-31-self' }, null, /reviewer \(web-31-self\) is the ticket itself or its author/],
      // a reviewer that names the ticket inside more words, or calls itself the author
      ['web-40-self-review', {}, { reviewer: 'web-40-self-review (self-review)' }, null, /reviewer \(.*\) is the ticket itself or its author/],
      ['web-41-author', {}, { reviewer: 'the author' }, null, /reviewer \(the author\) is the ticket itself or its author/],
      // a request that asks the supervisor something besides the approval
      ['web-39-asks-more', {}, {}, null, /its text says more than the ask \("also"\)/],
      // words smuggled in a path before the record's, or as a hex-looking word
      ['web-56-ask-path', {}, {}, null, /its text says more than the ask \("ask-the-owner\/reviews\/spec-1\.md"\)/],
      ['web-57-ask-hex', {}, {}, null, /its text says more than the ask \("defaced"\)/],
      // the author overruled pass 1's Important finding, and pass 2 approved with nothing blocking: still the supervisor's read
      // main's pre-review self-check gate (worker.md §4) holds for the standing approval as for the
      // supervisor's own act: no passing selfcheck, or one that read an earlier draft, leaves the request
      ['web-58-unchecked', {}, { unchecked: true }, null, /web-58-unchecked's spec has no passing self-check/],
      ['web-59-checked-before', {}, {}, (id, wt) => { write(path.join(TDIR(wt, id), 'spec.md'), SPEC(id, '- a second edge: refused, because the page is read-only\n')); S.record(id, wt, 'spec', S.commit(wt, `${id}: spec edit`), { pass: 2, reviewer: 'reviewer-b' }); }, /web-59-checked-before's spec is not the draft its last passing self-check read/],
      ['web-32-overruled', {}, { body: finding('Important', 'wrong: the reviewer misread §2') }, (id, wt) => S.record(id, wt, 'spec', S.F.g(['rev-parse', 'HEAD'], wt), { pass: 2, reviewer: 'reviewer-b' }), /spec-1\.md F1's disposition is "wrong: the reviewer misread §2", not exactly fixed, fixed at <sha> or fixed in <sha>: a blocking finding the author may have overruled is yours to read/],
    ];
    const sent = new Map(); // each request as send saw it: why it typed it, or none (left to the wait)
    for (const [id, extra, how, before] of cases) {
      S.add(id, extra);
      const wt = S.branch(id);
      S.reviewed(id, wt, 'spec', how);
      // the spec changed after its review: the verdict is no longer at this head
      if (how.stale) { write(path.join(TDIR(wt, id), 'spec.md'), '# spec\n\nchanged after the review\n'); S.commit(wt, `${id}: spec edit`); }
      before?.(id, wt);
      const asks = { 'web-24-page': `review ready: docs/devteam/project/tickets/${id}/page.html at ticket/${id}; which layout`, 'web-39-asks-more': `${id}: spec reviewed, please approve; also the reviewer wondered about a door, your call`, 'web-56-ask-path': `${id}: spec reviewed (ask-the-owner/reviews/spec-1.md), please approve`, 'web-57-ask-hex': `${id}: spec defaced, please approve` };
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
    // the self-check gate speaks at send, as the supervisor's own act would refuse: typed, never quiet
    for (const id of ['web-58-unchecked', 'web-59-checked-before']) if (!/self-check/.test(sent.get(id)?.why ?? '')) wrong.push(`${id}: send left it quiet (${sent.get(id)?.why})`);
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
    write(path.join(TDIR(wtC, c), 'spec.md'), SPEC(c, '- the edge: handled, because §2 now names it\n'));
    const fixc = S.commit(wtC, `${c}: spec fix`);
    S.checked(c, 'spec');
    S.record(c, wtC, 'spec', fixc, { pass: 2, reviewer: 'reviewer-b' });
    assert.match(S.send(c, `${c}: fixed, please approve`).why ?? '', new RegExp(`you answered its request ${first} without approving`));
    assert.deepEqual(S.sweep(), { approved: [], left: [] });
    // a send-back that quotes the kit's words is still one: the kit's own reply is known by its act's
    // for (the request it answered), never by its text
    const q = 'web-55-quoted';
    S.add(q);
    S.reviewed(q, S.branch(q), 'spec');
    const firstQ = S.send(q, `${q}: reviewed, please approve`, 'review-request', NO_PANE, { wait: false }).id;
    S.F.sup(['send', q, 'no standing approval (yet): name the edge in §2 and ask again', '--kind', 'ruling', '--re', firstQ], { DEVTEAM_SUPERVISOR: NO_PANE });
    assert.match(S.send(q, `${q}: reviewed, please approve`).why ?? '', new RegExp(`you answered its request ${firstQ} without approving`));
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
    assert.match(S.send(f, `${f}: plan reviewed, please approve`).why ?? '', new RegExp(`its approve-spec ${act.act} \\(standing\\) was corrected: its approvals are yours`));
    // (G) the supervisor approved the spec itself and said so with --re: the plan request is still the kit's
    const g = 'web-63-by-hand';
    S.add(g);
    const wtG = S.branch(g);
    S.reviewed(g, wtG, 'spec');
    const specReq = S.send(g, `${g}: reviewed, please approve; one question on the layout`);
    assert.match(specReq.why ?? '', /says more than the ask/);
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
    // and when it returns it names the standing approval it logged, so the supervisor hears of it without reading the log
    assert.match(w.out(), new RegExp(`standing approvals logged while waiting .*${id} approve-spec a-\\S+ \\(re ${sent.id}\\)`), w.out());
    // and named it on stderr when it logged it, so a wait its caller kills has said it too
    assert.match(w.err(), new RegExp(`standing approval logged: ${id} approve-spec a-\\S+ \\(re ${sent.id}\\)`), w.err());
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
