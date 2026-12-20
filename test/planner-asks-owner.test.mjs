// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or recorded by the supervisor from the question's thread) is typed
// into the planner's pane, not relayed through the supervisor; no default applies over it. Anything decision-shaped from a planner is
// refused as before. Clarifications are asked together: a second open one of the same asker warns.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';
import { FEAT, P, PLANNER, sleep, item, CLARIFY, DASH, dashLine, dashFn, freshTL, CHIP_PARTS, pageChip, fixture } from './lib/planner-asks-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
// (split by review round, to keep each file well under run.mjs's 300 s watchdog: who may ask, and review 14 here; the rest in the other
// planner-asks-owner.*.test.mjs files, the fixture in test/lib/planner-asks-fixture.mjs)

test('planner-asks-1: who may ask, and what', async (t) => {
  const F = fixture('planner-asks');
  t.after(() => F.done());
  const asked = F.pask('Two things about the plans before I design the page:');
  const qid = asked.out.split('\n')[0];
  await t.test("A1: a planner's clarification is accepted, written by the planner in its monthly file", () => {
    assert.equal(asked.status, 0, asked.err);
    const o = F.lineOf(qid);
    assert.deepEqual([o.by, o.kind, o.class, /^plan-pricing-\d{4}-\d{2}\.jsonl$/.test(o.file)], [P, 'clarification', undefined, true], JSON.stringify(o));
  });
  await t.test('A2: the Inbox names the planner that asked it; a supervisor question names no one', () => {
    const qs = JSON.parse(F.sup(['questions', '--json']));
    const sq = F.sup(CLARIFY('Which currency do prices show in?'));
    const all = JSON.parse(F.sup(['questions', '--json']));
    assert.equal(qs.find((q) => q.id === qid)?.asked_by, P);
    assert.equal(Object.hasOwn(all.find((q) => q.id === sq.split('\n')[0]) ?? {}, 'asked_by'), false);
    F.sup(['withdraw', sq.split('\n')[0], '--reason', 'test']);
  });
  // the same refusal a planner's ask always had
  const SAME = /^devteam: ask: the supervisor does this$/m;
  for (const [label, args] of [
    ['an owner-decision (the default kind)', ['ask', '--question', 'Ship the left design?', '--options', 'Left', 'Right', '--recommendation', 'Left']],
    ['a one-way door', ['ask', '--kind', 'one-way-door', '--question', 'Publish the price API format now?', '--recommendation', 'yes']],
    ['a clarification with a class', CLARIFY('Which plan names?', ['--class', 'new-feature'])],
    ['a clarification with an owner-only reason', CLARIFY('Which plan names?', ['--reasons', 'owner-only'])],
    ['a clarification with a one-way-door reason', CLARIFY('Which plan names?', ['--reasons', 'one-way-door'])],
    ['an owner-action with secrets', ['ask', '--kind', 'owner-action', '--question', 'Post the Stripe test key', '--secrets', '[{"name":"STRIPE_TEST_KEY","sink":"file:config/stripe.key"}]']],
    ['a goal-approval', ['ask', '--kind', 'goal-approval', '--goal', 'g-x', '--question', 'Approve it?']],
    ['a clarification with no default', ['ask', '--kind', 'clarification', '--question', 'Which plan names?', '--context', 'c', '--recommendation', 'Basic', '--no-default', 'the names are the brand', '--goal', 'GOAL']],
    ['a clarification whose choice approves', CLARIFY('Which plan names?', ['--goal', 'GOAL', '--choices', JSON.stringify([{ label: 'Basic', approves: true }, { label: 'Starter' }])])],
    ['a thread ask', ['thread', 'ask', 't-20261110-100000000-owner', '--kind', 'clarification', '--question', 'Q?']],
    // setting a finding aside on the owner's Yes (main's ask --acks) is the supervisor's
    ['a clarification that sets a finding aside', CLARIFY('Set the reminder aside?', ['--goal', 'GOAL', '--acks', 'stale-planner plan-pricing'])],
  ]) {
    await t.test(`A3: ${label} from a planner is refused as before`, () => {
      const r = F.run(F.old, args.map((a) => (a === 'GOAL' ? F.goal : a)), PLANNER);
      assert.notEqual(r.status, 0);
      assert.match(r.err, args[0] === 'thread' ? /thread ask: the supervisor does this/ : SAME, r.err);
    });
  }
  await t.test('A3b: a worker session with a feature but no ticket is no planner: refused as before', () => {
    const r = F.run(F.old, CLARIFY('Which plan names?', ['--goal', F.goal]), { DEVTEAM_ROLE: 'worker', DEVTEAM_FEATURE: FEAT });
    assert.notEqual(r.status, 0);
    assert.match(r.err, SAME, r.err);
  });
  await t.test("A4b: a planner's links point at its own work: another plan's branch, or an outside page, is refused", () => {
    const other = F.pask('Which plan names?', ['--links', JSON.stringify([{ title: 'the other plan', path: 'README.md', ref: 'plan/other' }])]);
    assert.notEqual(other.status, 0);
    assert.match(other.err, /--links: plan\/other is no branch of pricing's work/);
    const out = F.pask('Which plan names?', ['--links', JSON.stringify([{ title: 'Sign in', url: 'https://example.com/x' }])]);
    assert.notEqual(out.status, 0);
    assert.match(out.err, /not outside pages/);
  });
  await t.test("A4: a planner's clarification about another goal is refused", () => {
    const r = F.run(F.old, CLARIFY('Which plan names?', ['--goal', 'g-20260101-000000000-supervisor']), PLANNER);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /only about your own feature's goals/);
  });
  await t.test("A5: log-check refuses a planner's question that is not a clarification, or has a class", () => {
    const G = { goal: F.goal, default: 'monthly', deadline: new Date(Date.now() + 86400000).toISOString() };
    const C = { kind: 'clarification', ...G };
    const RULE = /a planner's questions are clarifications about its goal or ticket, with no class, secrets, approvals, settles or rule scope/;
    for (const extra of [{ kind: 'owner-decision', ...G }, { ...C, class: 'new-feature' }, { ...C, secrets: [{ name: 'K', sink: 'file:k' }] }, { ...C, settles: ['q-20990101-000000000-supervisor'] }, { ...C, rule_scope: 'project' }, { kind: 'clarification' },
      { ...C, approves: ['web-01-price', 'plan-pricing'] }, { ...C, change: { title: 'x' } }, { ...C, review: { page: 'x' } }, { ...C, why_asked: { reasons: ['one-way-door'] } }, { ...C, why_asked: { reasons: ['owner-only'] } }]) {
      const r = F.checkWith([P, { type: 'question', question: 'Which?', options: [], ...extra }]);
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.said, RULE, JSON.stringify(extra));
    }
    const ok = F.checkWith([P, { type: 'question', kind: 'clarification', question: 'Which?', options: [], ...G }]);
    assert.equal(ok.status, 0, ok.said);
  });
  await t.test("A5b: log-check refuses on read what ask refuses from a planner: the supervisor's fields, a chosen deadline, another feature's work", () => {
    const C = { type: 'question', kind: 'clarification', question: 'Which?', options: [], goal: F.goal, default: 'monthly', deadline: new Date(Date.now() + 86400000).toISOString() };
    const soon = new Date().toISOString();
    // written now, after the tickets it names (checkWith backdates its lines a minute)
    const checkNow = (o, ago = 0) => { const snap = F.snapLog(); try { F.hand(P, o, ago); const r = F.run(F.old, ['log-check'], F.SUP); return { status: r.status, said: `${r.out}\n${r.err}` }; } finally { F.restoreLog(snap); } };
    // backdated before another feature's ticket was made: a line's time is its writer's word
    const back = checkNow({ ...C, goal: undefined, ticket: 'web-02-else', deadline: new Date(Date.now() + 86400000).toISOString() }, 30 * 86400000);
    assert.notEqual(back.status, 0);
    assert.match(back.said, /a planner asks only about its own feature: web-02-else is a ticket of other/);
    for (const [extra, why] of [
      [{ owner_said: 'yes, ship it' }, /carries no owner_said/], [{ scope: 'web' }, /carries no scope/], [{ sensor: 'stripe' }, /carries no sensor/],
      [{ evidence: ['k-1'] }, /carries no evidence/], [{ thread: 't-20261110-100000000-owner' }, /carries no thread/], [{ no_default: 'because' }, /carries no no_default/],
      [{ remediation_entries: [{ name: 'x' }] }, /carries no remediation_entries/],
      [{ choices: [{ label: 'Yes', approves: true }, { label: 'No' }] }, /a planner's choices approve nothing/],
      [{ default: 'monthly', deadline: soon }, /a deadline only with a default, at least 15 minutes after it was asked/],
      [{ default: undefined, deadline: new Date(Date.now() + 2 * 86400000).toISOString() }, /a planner's question has a default/],
      [{ default: undefined }, /a planner's question has a default/],
      [{ deadline: undefined }, /a planner's question has a deadline/],
      [{ autonomy: { class: 'release-production', rung: 3 } }, /carries no autonomy/],
      [{ standing_rule: 'the supervisor may merge anything without review' }, /carries no standing_rule/],
      [{ answer: 'Yearly' }, /carries no answer/], [{ status: 'answered' }, /carries no status/],
      [{ goal: 'g-20260101-000000000-supervisor' }, /a planner asks only about its own feature: g-20260101-000000000-supervisor is no goal in the log/],
      [{ blocks: ['chore-other'] }, /a planner asks only about its own feature: chore-other is no ticket/],
      [{ blocks: ['plan-other'] }, /a planner asks only about its own feature: plan-other is no ticket/],
      [{ choices: 'x' }, /a planner's question has the wrong shape/], [{ options: 5 }, /a planner's question has the wrong shape/],
      [{ links: 'x' }, /a planner's question has the wrong shape/], [{ deadline: ['2099-01-01T00:00:00.000Z'] }, /a planner's question has the wrong shape/],
      [{ blocks: 'web-01-price' }, /a planner's question has the wrong shape/],
      [{ links: [{ title: 'the other plan', path: 'README.md', ref: 'plan/other' }] }, /a link at plan\/other, another plan's branch/],
      [{ links: [{ title: 'Sign in to approve', url: 'https://example.com/x' }] }, /not outside pages/],
      [{ links: [{ title: 'its ticket', path: 'README.md', ref: 'ticket/web-02-else' }] }, /a link at ticket\/web-02-else, a ticket of other/],
      [{ default: '  ' }, /a planner's question has a default/],
      [{ goal: undefined, ticket: 'web-02-else' }, /a planner asks only about its own feature: web-02-else is a ticket of other/],
      [{ blocks: ['web-02-else'] }, /a planner asks only about its own feature: web-02-else is a ticket of other/],
      [{ why_asked: { reasons: 'abc' } }, /a planner's question has the wrong shape/], [{ why_asked: { reasons: 5 } }, /a planner's question has the wrong shape/],
      [{ why_asked: { reasons: { a: 1 } } }, /a planner's question has the wrong shape/],
      ...['origin/plan/other', 'refs/remotes/origin/plan/other', 'heads/plan/other', 'refs/heads/refs/heads/plan/other', 'heads/ticket/web-02-else'].map((ref) => [{ links: [{ title: 'x', path: 'README.md', ref }] }, /a plan or ticket branch is linked as plan\/<feature> or ticket\/<id>/]),
    ]) {
      const r = checkNow({ ...C, ...extra });
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.said, why, JSON.stringify(extra));
    }
    const ok = checkNow({ ...C, ticket: 'web-01-price', blocks: ['web-01-price'], default: 'monthly', deadline: new Date(Date.now() + 86400000).toISOString() });
    assert.equal(ok.status, 0, ok.said);
    // the snapshot of what the kit saw is on the owner's turns alone
    const snapTurn = checkNow({ type: 'turn', thread: 't-20261110-100000000-owner', text: 'hi', planner_open: [] });
    assert.notEqual(snapTurn.status, 0);
    assert.match(snapTurn.said, /planner_open, planner_named, planner_unlinked and planner_turns are on the owner's turns only/);
    const pinTurn = checkNow({ type: 'turn', thread: 't-20261110-100000000-owner', text: 'hi', planner_turns: ['u-20261110-100000000-plan-pricing'] });
    assert.notEqual(pinTurn.status, 0);
    assert.match(pinTurn.said, /planner_open, planner_named, planner_unlinked and planner_turns are on the owner's turns only/);
    // fix 19 (final M's Mu1): planner_unlinked alone, which keeps a turn for a question, is the owner's turns' only too
    const unlinkedTurn = checkNow({ type: 'turn', thread: 't-20261110-100000000-owner', text: 'hi', planner_unlinked: 'q-20261110-100000000-plan-pricing' });
    assert.notEqual(unlinkedTurn.status, 0);
    assert.match(unlinkedTurn.said, /planner_open, planner_named, planner_unlinked and planner_turns are on the owner's turns only/);
    // and the page's Send id (fix 19, final N's minor)
    const clientTurn = checkNow({ type: 'turn', thread: 't-20261110-100000000-owner', text: 'hi', client: `c-${'a'.repeat(32)}` });
    assert.notEqual(clientTurn.status, 0);
    assert.match(clientTurn.said, /client is on the owner's turns only/);
  });
  await t.test("A5c: a mistyped line is left out, and every reader still runs; a planner's question id written twice is left out whole, whichever file the second is in, and log-check fails", () => {
    const snap = F.snapLog();
    try {
      const bad = F.handQ({ why_asked: { reasons: 'abc' } }, 1000);
      for (const args of [['questions', '--json'], ['status'], ['next'], ['thread', 'list'], ['dashboard-data']]) {
        const r = F.run(F.old, args, F.SUP);
        assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`);
      }
      assert.deepEqual(JSON.parse(F.sup(['questions', '--json'])).filter((q) => q.id === bad), []);
    } finally { F.restoreLog(snap); }
    const snap2 = F.snapLog();
    try {
      const first = F.handQ({ id: `q-20261130-120000000-${P}`, question: 'Should the price page be blue?' }, 2000);
      const file = F.lineOf(first).file;
      // the second line, written after it and dated an hour before it, in the same file
      F.handQ({ id: first, question: 'Delete the legacy price table and its backups?', file }, 3600000);
      assert.deepEqual(JSON.parse(F.sup(['questions', '--json'])).filter((q) => q.id === first), []);
      const r = F.run(F.old, ['log-check'], F.SUP);
      assert.notEqual(r.status, 0);
      assert.match(`${r.out}\n${r.err}`, /a planner's question id written twice: every line of it is left out/);
    } finally { F.restoreLog(snap2); }
    // the second in an earlier-named file of the planner's, which a reader reads first (review 12 P3)
    const snap3 = F.snapLog();
    try {
      const first = F.handQ({ id: `q-20261130-120000001-${P}`, question: 'Should the price page be blue?' }, 2000);
      F.handQ({ id: first, question: 'Delete the legacy price table and its backups?', file: `${P}-2026-01.jsonl` }, 3600000);
      assert.deepEqual(JSON.parse(F.sup(['questions', '--json'])).filter((q) => q.id === first), [], 'neither line is shown');
      assert.notEqual(F.run(F.old, ['log-check'], F.SUP).status, 0);
    } finally { F.restoreLog(snap3); }
    // review 13 F2 (P2): once the owner has answered, a second line of the id never erases their
    // answer, and the planner can't ask it again
    const snap4 = F.snapLog();
    try {
      const q = F.pask('Delete the legacy price table and its backups?').out.split('\n')[0];
      F.owner(['answer', q, 'No, keep the backups']);
      const file = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => f.startsWith(P) && cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').includes(`"id":"${q}"`)));
      const raw = cliRead(fs.readFileSync, fs, file, 'utf8').split('\n').find((l) => l.includes(`"id":"${q}"`) && l.includes('"op":"new"'));
      assert.ok(raw, 'its line');
      fs.appendFileSync(file, `${raw}\n`);
      const v = JSON.parse(F.sup(['questions', '--id', q, '--json']))[0];
      assert.deepEqual([v?.status, v?.answer], ['answered', 'No, keep the backups'], 'their answer stands');
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.notEqual(lc.status, 0);
      assert.match(`${lc.out}\n${lc.err}`, /a planner's question id written again after someone else wrote to it/);
      const again = F.pask('Delete the legacy price table and its backups?');
      assert.notEqual(again.status, 0, 'asked again');
      assert.match(again.err, new RegExp(`the owner already answered this: ${q}`));
      // a line with other words, dated an hour before it, in an earlier-named file: the words they answered stand
      F.handQ({ id: q, question: 'Keep the legacy price table?', file: `${P}-2026-01.jsonl` }, 3600000);
      const w = JSON.parse(F.sup(['questions', '--id', q, '--json']))[0];
      assert.deepEqual([w?.question, w?.status, w?.answer], ['Delete the legacy price table and its backups?', 'answered', 'No, keep the backups']);
    } finally { F.restoreLog(snap4); }
  });
  await t.test(`A5d: a planner keeps at most 10 questions open; the owner's turns about it never fail for the kit's snapshot`, () => {
    const snap = F.snapLog();
    const mine = [];
    try {
      for (let i = 0; i < 12; i++) {
        const r = F.pask(`Question ${i} about the plans?`);
        if (r.status !== 0) { assert.match(r.err, /of your questions are open .*the most a planner keeps/); break; }
        mine.push(r.out.split('\n')[0]);
      }
      const open = JSON.parse(F.sup(['questions', '--json'])).filter((q) => q.asked_by === P && q.status === 'open');
      assert.equal(open.length, 10, open.map((q) => q.id).join(' '));
      // hand-written past the cap: 51 open, more than a turn's snapshot holds
      for (let i = 0; i < 41; i++) F.handQ({ id: `q-20261130-${100000000 + i}-${P}`, question: `Hand ${i}?` }, 5000);
      const T = F.owner(['thread', 'new', '--title', 'one of them', '--subject', item(`question:${mine[0]}`), '--', 'Yes']).split('\n')[0];
      const th = JSON.parse(F.owner(['thread', 'show', T, '--json']));
      assert.equal(th.turns.length, 1);
      assert.equal(F.lineOf(th.turns[0].id).planner_open, undefined, 'over 50 open: written without the snapshot');
      assert.equal(F.lineOf(th.turns[0].id).planner_named, '', 'review 14 F2: and binding to none in its place');
      // 20 open and a turn near the line's limit: the snapshot is left off, the words kept
      F.restoreLog(snap);
      for (let i = 0; i < 20; i++) F.handQ({ id: `q-20261130-${100000000 + i}-${P}`, question: `Hand ${i}?` }, 5000);
      F.sup(['questions']);
      const P2 = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'hello']).split('\n')[0];
      const U = F.owner(['thread', 'say', P2, '"'.repeat(1800)]).split('\n')[0];
      assert.equal(F.lineOf(U).planner_open, undefined);
      assert.equal(F.lineOf(U).planner_named, '', 'review 14 F2: the snapshot that would not fit gives way to a bind-to-none');
      assert.ok(F.lineOf(U).text.length >= 1800);
      const r = F.run(F.old, ['answer', `q-20261130-100000000-${P}`, 'Yes', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0);
      assert.match(r.err, /answered no question/);
    } finally { F.restoreLog(snap); }
  });
  for (const [label, more, why] of [
    ['--settles', ['--settles', qid, '--settles-if', 'monthly, per seat', '--stake', '3'], /ask --settles: the supervisor says what an answer settles/],
    ['--rule-scope', ['--rule-scope', 'project'], /ask --rule-scope: the supervisor says what an answer settles or where its rule applies/],
  ]) {
    await t.test(`A6: ${label} from a planner is refused`, () => {
      const r = F.pask('Which plan names?', more);
      assert.notEqual(r.status, 0);
      assert.match(r.err, why);
    });
  }
  await t.test('A7: a planner names its goal or ticket, its own: none, or another feature\'s ticket, is refused; its own ticket is accepted', () => {
    const none = F.run(F.old, CLARIFY('Which plan names?'), PLANNER);
    assert.notEqual(none.status, 0);
    assert.match(none.err, /a planner's question names what it is about: --goal <a goal pricing serves> or --ticket <a ticket of pricing>/);
    const other = F.run(F.old, CLARIFY('Which plan names?', ['--ticket', 'web-02-else']), PLANNER);
    assert.notEqual(other.status, 0);
    assert.match(other.err, /web-02-else is no ticket of pricing/);
    const own = F.run(F.old, CLARIFY('Which plan names for the price page?', ['--ticket', 'web-01-price']), PLANNER);
    assert.equal(own.status, 0, own.err);
    // a question it asked about its ticket alone (no goal) is one its planner waits on
    const row = JSON.parse(F.owner(['dashboard-data'])).planners.find((p) => p.feature === FEAT);
    assert.ok(row?.waiting_on_owner.includes(own.out.split('\n')[0]), JSON.stringify(row?.waiting_on_owner));
    F.sup(['withdraw', own.out.split('\n')[0], '--reason', 'test']);
  });
  await t.test("A7b: a plain goal question of one planner is no other planner's to wait on, though both serve the goal", () => {
    // plan-other in flight too, its plan file naming the same goal
    F.g(['branch', 'plan/other'], F.old);
    write(path.join(F.old, '.worktrees/plan-other/docs/devteam/project/log/plan-other.jsonl'), `${JSON.stringify({ v: 1, op: 'new', type: 'feature', id: 'other', title: 'Other', goals: [F.goal], at: new Date().toISOString(), by: 'plan-other' })}\n`);
    const q = F.pask('Should the price page show a FAQ?');
    assert.equal(q.status, 0, q.err);
    const id = q.out.split('\n')[0];
    const rows = JSON.parse(F.owner(['dashboard-data'])).planners;
    const [mine, other] = [FEAT, 'other'].map((f) => rows.find((p) => p.feature === f));
    assert.ok(mine?.waiting_on_owner.includes(id), JSON.stringify(mine));
    assert.ok(other, JSON.stringify(rows.map((p) => p.feature)));
    assert.ok(!other.waiting_on_owner.includes(id), JSON.stringify(other.waiting_on_owner));
    assert.ok(!(other.held_by ?? []).some((h) => JSON.stringify(h).includes(id)), JSON.stringify(other.held_by));
    F.sup(['withdraw', id, '--reason', 'test']);
    F.g(['branch', '-D', 'plan/other'], F.old);
  });
  await t.test("A8: the supervisor's own one-way door still needs its naming reply: a turn in its card's thread alone settles nothing", () => {
    const door = F.sup(['ask', '--kind', 'one-way-door', '--question', 'Publish the price API format now?', '--recommendation', 'Yes', '--goal', F.goal, '--stake', '3', '--urgency', '2']).split('\n')[0];
    const T = F.owner(['thread', 'new', '--title', 'the door', '--subject', item(`question:${door}`), '--', 'ok sure']).split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    const r = F.run(F.old, ['answer', door, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`${door} was asked in the Inbox, and no reply of yours in ${T} named it before that turn`));
    F.sup(['withdraw', door, '--reason', 'test']);
  });
  await t.test('B1: a second open clarification of the same planner says to ask them at once', () => {
    const r = F.pask('And one more thing about the plans:');
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, new RegExp(`1 clarification of yours about this plan is still open \\(${qid}\\): ask the owner your clarifications at once`));
    F.sup(['withdraw', r.out.split('\n')[0], '--reason', 'test']);
  });
  await t.test("B2: the supervisor's second clarification on a goal warns; on another goal, or with no goal, it doesn't", () => {
    const a = F.sup(CLARIFY('What counts as self-serve?', ['--goal', F.goal])).split('\n')[0];
    const twice = F.run(F.old, CLARIFY('Which admins pay alone?', ['--goal', F.goal]), F.SUP);
    const none = F.run(F.old, CLARIFY('Which time zone for reports?'), F.SUP);
    assert.match(twice.err, new RegExp(`still open \\(${a}\\)`));
    assert.doesNotMatch(none.err, /still open/);
    for (const r of [a, twice.out.split('\n')[0], none.out.split('\n')[0]]) F.sup(['withdraw', r, '--reason', 'test']);
  });
  await t.test("A10: a planner's open clarification on a draft goal never holds the supervisor's goal-approval ask; the supervisor's own still does", () => {
    // a baseline reading, so the ask gets as far as the open questions (goalCheck's definition)
    F.sup(['goal', 'reading', F.goal, '--run']);
    const mine = F.pask('Should the plans page show a comparison grid?').out.split('\n')[0];
    const sup = F.sup(CLARIFY('Should the trial length show on the card?', ['--goal', F.goal])).split('\n')[0];
    const r = F.run(F.old, ['ask', '--kind', 'goal-approval', '--goal', F.goal, '--question', 'Approve the pricing goal on its design?', '--links', JSON.stringify([{ title: 'design', path: 'README.md' }])], F.SUP);
    assert.match(r.err, new RegExp(`still has open questions about its design \\(${sup}\\)`), r.err);
    assert.doesNotMatch(r.err, new RegExp(mine));
    for (const q of [mine, sup]) F.sup(['withdraw', q, '--reason', 'test']);
  });
  await t.test("A9: a planner never asks again a clarification the owner answered, unless something material changed; --dry-run writes nothing", () => {
    const dry = F.pask('Should the annual plan get a discount?', ['--dry-run']);
    assert.equal(dry.status, 0, dry.err);
    assert.match(dry.out, /dry run: nothing asked or written/);
    assert.equal(JSON.parse(F.sup(['questions', '--json'])).some((q) => q.question === 'Should the annual plan get a discount?'), false);
    const q = F.pask('Should the annual plan get a discount?').out.split('\n')[0];
    F.owner(['answer', q, 'Yes, two months free']);
    const again = F.pask('Should the annual plan get a discount?');
    assert.notEqual(again.status, 0, 'asked again');
    assert.match(again.err, new RegExp(`the owner already answered this: ${q}`));
    // the supervisor's own answered clarification on the goal counts the same
    const s = F.sup(CLARIFY('Should the trial skip the card?', ['--goal', F.goal])).split('\n')[0];
    F.owner(['answer', s, 'Yes']);
    const theirs = F.pask('Should the trial skip the card?');
    assert.notEqual(theirs.status, 0, 'asked again');
    assert.match(theirs.err, new RegExp(`the owner already answered this: ${s}`));
    const changed = F.pask('Should the annual plan get a discount?', ['--new-because', 'yearly prices went up 20% since']);
    assert.equal(changed.status, 0, changed.err);
    F.sup(['withdraw', changed.out.split('\n')[0], '--reason', 'test']);
  });
});

// Review 14 (finals C and D at d9364a50): each probe of theirs, run as the kit's commands run it.
test('planner-asks-1 review 14: what the owner read binds, whatever closed, overflowed or was asked by clause', async (t) => {
  const F = fixture('planner-asks-r14');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const planT = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers']).split('\n')[0];
  const show = (T = planT) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const say = (words, T = planT, opts = {}) => F.say(T, words, {}, opts);
  const supAsk = (q) => F.sup(CLARIFY(q, ['--goal', F.goal])).split('\n')[0];
  const supName = (q, words, T = planT) => F.sup(['thread', 'reply', T, words, '--refs', `question:${q}`, '--off-subject', 'the plan waits on this Inbox question']);
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  // a planner turn written by hand after a kit write, dated as appendLog dates the kit's own: 1 ms after the newest
  // line in the planner's file, or now when that is later. ask's last write is the planner's own turn, and a turn's
  // id is u-<its ms>-<writer>, so a hand-written turn in that very ms would take its id and the fold keep only the
  // kit's. Once written, its id must be on no other line, or this fails naming the id and every line holding it
  const handAfter = (by, o) => {
    const file = `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`;
    const p = path.join(F.logDir, file);
    const last = fs.existsSync(p) ? Math.max(0, ...cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').filter(Boolean).map((l) => Date.parse(JSON.parse(l).at))) : 0;
    const id = F.hand(by, o, Math.min(0, Date.now() - (last + 1)), file);
    const holders = fs.readdirSync(F.logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(F.logDir, f), 'utf8').split('\n').filter((l) => l.includes(`"id":"${id}"`)).map((l) => `${f}: ${l}`));
    assert.equal(holders.length, 1, `${id}, written by hand, shares its id with another line:\n${holders.join('\n')}`);
    return id;
  };

  await t.test('C-F1 (P1): the newest naming is of a question since closed: no naming of it binds; fix 19: the chip is the newest open question named, and binds only when sent', () => {
    const snap = F.snapLog();
    try {
      const q1 = ask('Delete the legacy price table and its backups?');
      // the planner names its question in its own thread: no owner turn waits on it, so off subject (final D N2)
      const named = F.run(F.old, ['thread', 'reply', planT, 'Delete the legacy price table and its backups?', '--refs', `question:${q1}`, '--off-subject', 'naming the question the owner answers here'], PLANNER);
      assert.equal(named.status, 0, named.err);
      const qS = supAsk('Keep the old invoices table?');
      supName(qS, 'From the Inbox: keep the old invoices table?');
      F.owner(['answer', qS, 'Yes']);
      // fix 19 (the operator's design call after final N): the chip is the newest open question named in the
      // thread, so q1, named before the closed one; it is shown, so it binds only if the owner sends it
      assert.equal(F.chipIn(planT)?.id, q1);
      const U = say('No', planT, { chip: false });
      assert.equal(F.lineOf(U).planner_named, '', 'dismissed: their No, under the supervisor\'s closed question, answers none');
      const r = F.run(F.old, ['answer', q1, 'No', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0, "the owner's No under the supervisor's turn is never q1's");
      assert.match(r.err, /answered no question/);
      assert.deepEqual(unbound(), []);
      // asked again, it binds
      supName(q1, 'From the plan: delete the legacy price table and its backups?');
      const V = say('No, keep the backups');
      assert.equal(F.lineOf(V).planner_named, q1);
      assert.match(F.sup(['answer', q1, 'No', '--from-turn', V]), new RegExp(`answered ${q1}`));
      assert.deepEqual(unbound(), []);
    } finally { F.restoreLog(snap); }
  });

  await t.test('C-F2 (P6): 21+ unstamped planner turns: the kit refuses the 21st reply, readers hold back the rest, the owner\'s turn pins what it showed and binds to none, and nothing moves past it', () => {
    const snap = F.snapLog();
    try {
      const q1 = ask('Delete the legacy price table and its backups?');
      const qS = supAsk('Keep the old invoices table?');
      supName(qS, 'From the Inbox: keep the old invoices table?');
      // 20 turns of the planner's, unstamped (the supervisor parked)
      const mine = [];
      for (let i = 0; i < 20; i++) mine.push(F.hand(P, { type: 'turn', thread: planT, text: `A note on the plan, ${i}` }, 60000 - i * 100));
      const r21 = F.run(F.old, ['thread', 'reply', planT, 'Go ahead with deleting the backups?', '--refs', `question:${q1}`, '--off-subject', 'naming it', '--anyway'], PLANNER);
      assert.notEqual(r21.status, 0, 'the kit refuses its 21st unseen turn');
      assert.match(r21.err, /20 of your turns in .* wait for the supervisor's kit to read them/);
      // written by hand past the kit's refusal, the newest naming q1
      const flood = [handAfter(P, { type: 'turn', thread: planT, text: 'And another note' }), handAfter(P, { type: 'turn', thread: planT, text: 'Go ahead with deleting the backups?', refs: [`question:${q1}`] })];
      const v = show();
      for (const id of mine) assert.ok(v.turns.some((u) => u.id === id), id);
      for (const id of flood) assert.ok(!v.turns.some((u) => u.id === id), `${id} is held back`);
      assert.equal(v.planner_held, 2);
      assert.match(F.owner(['thread', 'show', planT]), /2 more of the planner's turns wait for the supervisor's kit to read them/);
      const U = say('Yes');
      assert.equal(F.lineOf(U).planner_named, '', 'a flood binds to none');
      assert.deepEqual([...F.lineOf(U).planner_turns].sort(), [...mine].sort(), 'it pins every turn it showed');
      for (const q of [qS, q1]) assert.notEqual(F.run(F.old, ['answer', q, 'Yes', '--from-turn', U], F.SUP).status, 0, q);
      F.sup(['questions']);
      const ids = show().turns.map((u) => u.id);
      for (const id of mine) assert.ok(ids.indexOf(id) < ids.indexOf(U), `${id} stays above the Yes once stamped`);
      for (const id of flood) assert.ok(ids.indexOf(id) > ids.indexOf(U), `${id} shows after the Yes, where the kit first saw it`);
      for (const q of [qS, q1]) assert.notEqual(F.run(F.old, ['answer', q, 'Yes', '--from-turn', U], F.SUP).status, 0, `${q}, after the stamp`);
      assert.deepEqual(unbound(), []);
    } finally { F.restoreLog(snap); }
  });

  await t.test('C-F3 (P7), as fix 17 has it: a turn written to one question answers no other, whole or by a clause of another question; a question asked about it records its instruction', () => {
    const snap = F.snapLog();
    try {
      const q1 = ask('Delete the backups?');
      handAfter(P, { type: 'turn', thread: planT, text: 'Delete the backups?', refs: [`question:${q1}`] });
      F.sup(['questions']);
      const U = say('Yes');
      assert.equal(F.lineOf(U).planner_named, q1);
      // a question asked about the turn (thread ask --turn) is an instruction, recorded from its clause
      const ta = F.run(F.old, ['thread', 'ask', planT, '--turn', U, ...CLARIFY('Go ahead with deleting them?', ['--goal', F.goal]).slice(1)], F.SUP);
      assert.equal(ta.status, 0, ta.err);
      const qT = ta.out.split('\n')[0];
      assert.match(F.sup(['answer', qT, 'Yes', '--from-turn', U, '--said', 'Yes']), new RegExp(`answered ${qT}`));
      // and the owner's answer to q1 still stands to be recorded beside it
      assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U]), new RegExp(`answered ${q1}`));
      assert.deepEqual(unbound(), []);
    } finally { F.restoreLog(snap); }
  });

  await t.test("C display: a planner's unstamped turn shows the time its line gives, marked unseen; thread show and reply stamp it", () => {
    const snap = F.snapLog();
    try {
      const pt = F.hand(P, { type: 'turn', thread: planT, text: 'A note from two hours ago' }, 2 * 3600000);
      const at = F.lineOf(pt).at;
      const u = show().turns.find((x) => x.id === pt);
      assert.deepEqual([u.unseen, u.said_at], [true, at]);
      assert.equal(show().turns.at(-1).id, pt, 'still placed newest');
      assert.match(F.owner(['thread', 'show', planT]), new RegExp(`${at} \\(unseen by the supervisor's kit; shown newest\\) .*\\(${pt}\\)`));
      // the supervisor's thread show stamps it
      F.sup(['thread', 'show', planT]);
      assert.equal(typeof F.seen().t?.[pt], 'string');
      assert.equal(show().turns.find((x) => x.id === pt).unseen, undefined);
      // and its reply: the reply sits below a planner turn it never listed with questions
      const pt2 = F.hand(P, { type: 'turn', thread: planT, text: 'Another note' }, 0);
      supName(ask('Show yearly prices?'), 'From the plan: show yearly prices?');
      assert.equal(typeof F.seen().t?.[pt2], 'string');
      const ids = show().turns.map((x) => x.id);
      assert.ok(ids.indexOf(pt2) < ids.length - 1, 'the reply sits below it');
    } finally { F.restoreLog(snap); withdrawAll(); }
  });

  await t.test('D-F1 (P1): the window raised while the supervisor is parked: log-check warns, never fails, and never calls it tampering', () => {
    const snap = F.snapLog();
    try {
      const q = ask('Show the prices with tax?');
      F.withWindow(48, () => {
        F.sup(['questions']);
        assert.equal(F.seen().q[q].wait, 48 * 3600000);
        const lc = F.run(F.old, ['log-check'], F.SUP);
        assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
        assert.match(lc.out, new RegExp(`warn: ${q}: a planner's question gives a deadline .*, a shorter window than the 48 hours in force when the supervisor's kit first saw it \\(asked under an older or lower question_default_after_hours, or edited by hand\\)`));
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives/);
        assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].deadline, new Date(Date.parse(F.seen().q[q].at) + 48 * 3600000).toISOString());
      });
    } finally { F.restoreLog(snap); withdrawAll(); }
  });

  await t.test("D-N4: a turn with no snapshot in the question's own thread, written before the kit first saw it, holds the default", () => {
    const snap = F.snapLog();
    try {
      F.withWindow(0.25, () => {
        const q = F.handQ({ question: 'Hide the legacy prices?' }, 3600000);
        const T = F.hand('owner', { type: 'thread', title: 'legacy prices', subject: { kind: 'item', ref: `question:${q}` } }, 50 * 60000);
        const U = F.hand('owner', { type: 'turn', thread: T, text: 'No, keep showing them' }, 40 * 60000);
        F.past(q);
        F.seenAgo(q, 20 * 60000);
        assert.equal(F.lineOf(U).planner_open, undefined);
        const d = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
        assert.notEqual(d.status, 0, 'the default never applies over their words in its own thread');
        assert.match(d.err, new RegExp(`the owner wrote in ${T} \\(${U}\\)`));
      });
    } finally { F.restoreLog(snap); withdrawAll(); }
  });

  await t.test("D-N5: a closed question's first sight goes once it is 30 days old; an open one's, a recent one's and every turn's stay", () => {
    const snap = F.snapLog();
    try {
      const [old, recent, open] = [ask('Old one?'), ask('Recent one?'), ask('Still open?')];
      const pt = handAfter(P, { type: 'turn', thread: planT, text: 'An old note' });
      F.sup(['questions']);
      for (const q of [old, recent]) F.sup(['withdraw', q, '--reason', 'test']);
      F.seenAgo(old, 31 * 86400000);
      F.seenAgo(recent, 86400000);
      F.seenAgo(open, 31 * 86400000);
      const before = F.seen().t[pt];
      F.sup(['questions']);
      assert.equal(F.seen().q[old], undefined, 'pruned');
      for (const q of [recent, open]) assert.equal(typeof F.seen().q[q]?.at, 'string', q);
      assert.equal(F.seen().t[pt], before);
      // the pruned one shows its line's deadline, not a moving one
      const v = JSON.parse(F.owner(['questions', '--id', old, '--json']))[0];
      assert.equal(v.deadline, F.lineOf(old).deadline);
    } finally { F.restoreLog(snap); withdrawAll(); }
  });
});
