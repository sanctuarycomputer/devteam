// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or in a thread about the question or the plan) is typed into the
// planner's pane, not relayed through the supervisor. Anything decision-shaped from a planner is
// refused as before. Clarifications are asked together: a second open one of the same asker warns.
// Run with TMUX unset (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { hasTmux, threadsFixture, write } from './lib/kit.mjs';

const FEAT = 'pricing';
const P = `plan-${FEAT}`;
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const item = (ref) => JSON.stringify({ kind: 'item', ref });
const CLARIFY = (q, more = []) => ['ask', '--kind', 'clarification', '--question', q, '--context', '1. Monthly or yearly?\n2. Per seat or flat?', '--recommendation', 'monthly, per seat', '--default', 'monthly, per seat', '--stake', '2', '--urgency', '2', ...more];

function fixture(name) {
  const F = threadsFixture(name);
  const session = F.sup(['settings', '--get', 'tmux_session']);
  const tmux = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const agentFile = path.join(F.base, 'agent.mjs');
  write(agentFile, "import fs from 'node:fs';\nprocess.stdout.write('stand-in\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(process.argv[2], String(d)));\n");
  // a window in the fleet's session running a stand-in agent that logs what is typed into it
  const pane = (win) => {
    const keys = path.join(F.base, `keys-${win}.txt`);
    const cmd = `${process.execPath} ${agentFile} ${keys}`;
    const up = tmux(['has-session', '-t', `=${session}`]).status === 0;
    const r = up ? tmux(['new-window', '-d', '-t', `=${session}:`, '-n', win, cmd]) : tmux(['new-session', '-d', '-x', '220', '-y', '50', '-s', session, '-n', win, cmd]);
    assert.equal(r.status, 0, r.stderr);
    for (let i = 0; i < 300 && !/stand-in/.test(tmux(['capture-pane', '-p', '-t', `=${session}:${win}`]).stdout ?? ''); i++) sleep(100);
    return { typed: () => (fs.existsSync(keys) ? fs.readFileSync(keys, 'utf8') : '') };
  };
  const kill = (win) => tmux(['kill-window', '-t', `=${session}:${win}`]);
  const lineOf = (id) => {
    let o = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n')) {
      if (!l.trim()) continue;
      const x = JSON.parse(l);
      if (x.id === id) o = { ...(o ?? {}), ...x, file: o?.file ?? f };
    }
    return o ?? {};
  };
  // the planner for FEAT in flight: its branch (planners() lists it), a ticket of its own
  F.g(['branch', `plan/${FEAT}`], F.old);
  F.sup(['feature', 'add', FEAT, '--json', JSON.stringify({ title: 'Pricing', goals: [F.goal], stories: [{ id: 'PR-S1', text: 'a story', release: 'v1.0.0' }] })]);
  return { ...F, pane, kill, lineOf };
}

test('planner-asks-1: who may ask, and what', async (t) => {
  const F = fixture('planner-asks');
  t.after(() => F.done());
  const asked = F.run(F.old, CLARIFY('Two things about the plans before I design the page:'), PLANNER);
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
    ['a thread ask', ['thread', 'ask', 't-20261110-100000000-owner', '--kind', 'clarification', '--question', 'Q?']],
  ]) {
    await t.test(`A3: ${label} from a planner is refused as before`, () => {
      const r = F.run(F.old, args, PLANNER);
      assert.notEqual(r.status, 0);
      assert.match(r.err, args[0] === 'thread' ? /thread ask: the supervisor does this/ : SAME, r.err);
    });
  }
  await t.test("A4: a planner's clarification about another goal is refused", () => {
    const r = F.run(F.old, CLARIFY('Which plan names?', ['--goal', 'g-20260101-000000000-supervisor']), PLANNER);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /only about your own feature's goals/);
  });
  await t.test("A5: log-check refuses a planner's question that is not a clarification, or has a class", () => {
    for (const extra of [{ kind: 'owner-decision' }, { kind: 'clarification', class: 'new-feature' }, { kind: 'clarification', secrets: [{ name: 'K', sink: 'file:k' }] }]) {
      const r = F.checkWith([P, { type: 'question', question: 'Which?', options: [], ...extra }]);
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.said, /a planner's questions are clarifications, with no class, secrets or approvals/);
    }
    const ok = F.checkWith([P, { type: 'question', kind: 'clarification', question: 'Which?', options: [] }]);
    assert.equal(ok.status, 0, ok.said);
  });
  await t.test('B1: a second open clarification of the same planner says to ask them at once', () => {
    const r = F.run(F.old, CLARIFY('And one more thing about the plans:'), PLANNER);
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
});

test("planner-asks-1 e2e: the owner's answer and thread turns reach the planner's pane", { skip: !hasTmux && 'no tmux', timeout: 300000 }, async (t) => {
  const F = fixture('planner-asks-e2e');
  t.after(() => F.done());
  const sup = F.standIn();
  const OWN = { DEVTEAM_SUPERVISOR: sup.target };
  const pp = F.pane(P);
  F.pane('responder');
  const qid = F.ok(F.old, CLARIFY('Two things about the plans before I design the page:'), PLANNER).split('\n')[0];
  await t.test("E1: a planner-bound thread's turn is typed into the planner's pane", () => {
    const T = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers'], OWN).split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', P]);
    assert.match(pp.typed(), new RegExp(`\\[devteam thread ${T} from owner on planner`));
    assert.ok(!sup.typed().includes(T), "not the supervisor's pane");
  });
  await t.test("E2: a thread about the planner's open question goes to the planner, not the supervisor", () => {
    const T = F.owner(['thread', 'new', '--title', 'about it', '--subject', item(`question:${qid}`), '--', 'Yearly, and flat'], OWN).split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', P]);
    assert.ok(pp.typed().includes(T) && !sup.typed().includes(T));
    // and the planner may reply there: the thread is bound to it
    const r = F.run(F.old, ['thread', 'reply', T, 'Yearly and flat it is'], PLANNER);
    assert.equal(r.status, 0, r.err);
  });
  await t.test("E3: the owner's Inbox answer is typed into the planner's pane, not the supervisor's", () => {
    F.owner(['answer', qid, 'Yearly, flat'], OWN);
    for (let i = 0; i < 50 && !pp.typed().includes(`[devteam answer ${qid} from owner]`); i++) sleep(100);
    assert.ok(pp.typed().includes(`[devteam answer ${qid} from owner]`), pp.typed().slice(-400));
    assert.ok(!sup.typed().includes(qid), "not the supervisor's pane");
  });
  await t.test("E4: a planner that isn't live: its answer goes to the supervisor, as before", () => {
    const q2 = F.ok(F.old, CLARIFY('Should the trial be 14 or 30 days?'), PLANNER).split('\n')[0];
    F.kill(P);
    F.owner(['answer', q2, '14 days'], OWN);
    for (let i = 0; i < 50 && !sup.typed().includes(q2); i++) sleep(100);
    assert.ok(sup.typed().includes(`[devteam answer ${q2} from owner]`), sup.typed().slice(-400));
  });
});
