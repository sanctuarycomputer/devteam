// planner-asks-1: a planner asks the owner a clarification about its own feature itself, and the
// owner's answer (in the Inbox, or recorded by the supervisor from the question's thread) is typed
// into the planner's pane, not relayed through the supervisor; no default applies over it. Anything decision-shaped from a planner is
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
  F.sup(['feature', 'add', 'other', '--json', JSON.stringify({ title: 'Other', goals: [F.goal], stories: [{ id: 'OT-S1', text: 'a story', release: 'v1.0.0' }] })]);
  const ticket = (id, feature) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: [feature === FEAT ? 'PR-S1' : 'OT-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  ticket('web-01-price', FEAT);
  ticket('web-02-else', 'other');
  // a planner asks about its own goal (planner-asks-1 requires --goal or --ticket)
  const pask = (q, more = []) => F.run(F.old, CLARIFY(q, ['--goal', F.goal, ...more]), PLANNER);
  // the question's deadline, moved into the past in whichever file holds it, with its asking two
  // days back (a planner's deadline is at least an hour after it asked, on read)
  const past = (qid) => {
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 2 * 86400000).toISOString(), deadline: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
    }
  };
  return { ...F, pane, kill, lineOf, pask, past };
}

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
  await t.test("A4: a planner's clarification about another goal is refused", () => {
    const r = F.run(F.old, CLARIFY('Which plan names?', ['--goal', 'g-20260101-000000000-supervisor']), PLANNER);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /only about your own feature's goals/);
  });
  await t.test("A5: log-check refuses a planner's question that is not a clarification, or has a class", () => {
    const G = { goal: F.goal };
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
    const C = { type: 'question', kind: 'clarification', question: 'Which?', options: [], goal: F.goal };
    const soon = new Date().toISOString();
    for (const [extra, why] of [
      [{ owner_said: 'yes, ship it' }, /carries no owner_said/], [{ scope: 'web' }, /carries no scope/], [{ sensor: 'stripe' }, /carries no sensor/],
      [{ evidence: ['k-1'] }, /carries no evidence/], [{ thread: 't-20261110-100000000-owner' }, /carries no thread/], [{ no_default: 'because' }, /carries no no_default/],
      [{ remediation_entries: [{ name: 'x' }] }, /carries no remediation_entries/],
      [{ choices: [{ label: 'Yes', approves: true }, { label: 'No' }] }, /a planner's choices approve nothing/],
      [{ default: 'monthly', deadline: soon }, /a deadline only with a default, at least an hour after it was asked/],
      [{ deadline: new Date(Date.now() + 2 * 86400000).toISOString() }, /a deadline only with a default/],
      [{ goal: undefined, ticket: 'web-02-else' }, /a planner asks only about its own feature: web-02-else is no ticket of pricing/],
      [{ blocks: ['web-02-else'] }, /a planner asks only about its own feature: web-02-else is no ticket of pricing/],
      [{ goal: 'g-20260101-000000000-supervisor' }, /a planner asks only about its own feature: g-20260101-000000000-supervisor is no goal pricing serves/],
    ]) {
      const r = F.checkWith([P, { ...C, ...extra }]);
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.said, why, JSON.stringify(extra));
    }
    const ok = F.checkWith([P, { ...C, ticket: 'web-01-price', blocks: ['web-01-price'], default: 'monthly', deadline: new Date(Date.now() + 86400000).toISOString() }]);
    assert.equal(ok.status, 0, ok.said);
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
});

test("planner-asks-1 e2e: the owner's answer and thread turns reach the planner's pane", { skip: !hasTmux && 'no tmux', timeout: 300000 }, async (t) => {
  const F = fixture('planner-asks-e2e');
  t.after(() => F.done());
  const sup = F.standIn();
  const OWN = { DEVTEAM_SUPERVISOR: sup.target };
  const pp = F.pane(P);
  F.pane('responder');
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const qid = ask('Two things about the plans before I design the page:');
  let planT = null;
  const typedIn = (p, s) => { for (let i = 0; i < 50 && !p.typed().includes(s); i++) sleep(100); return p.typed().includes(s); };
  await t.test("E2: the owner's answer in a thread about the planner's open question goes to the supervisor, which records it; no default applies over it", () => {
    const T = F.owner(['thread', 'new', '--title', 'about it', '--subject', item(`question:${qid}`), '--', 'Yearly, and flat'], OWN).split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.equal(F.lineOf(U).routed_to, 'supervisor');
    assert.ok(typedIn(sup, T) && !pp.typed().includes(T), sup.typed().slice(-400));
    // the planner doesn't reply there: the thread isn't bound to it
    assert.notEqual(F.run(F.old, ['thread', 'reply', T, 'Yearly and flat it is'], PLANNER).status, 0);
    // past its deadline (moved before the answer, which records the question as it then stood)
    F.past(qid);
    // the owner opened it on the question's card: their turn binds to it with no reply first
    assert.match(F.sup(['answer', qid, 'Yearly, flat', '--from-turn', U]), new RegExp(`answered ${qid} \\(from ${U};`));
    const q = JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0];
    assert.deepEqual([q.status, q.answered_by, q.turn], ['answered', 'owner', U]);
    assert.ok(typedIn(pp, `[devteam answer ${qid} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
    const d = F.run(F.old, ['answer', qid, '--defaulted'], F.SUP);
    assert.notEqual(d.status, 0, 'the default never overrides the answer');
    assert.equal(JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0].status, 'answered');
    assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
  });
  await t.test("E3: the owner's Inbox answer is typed into the planner's pane, not the supervisor's", () => {
    const q3 = ask('Should annual plans renew automatically?');
    F.owner(['answer', q3, 'Yes'], OWN);
    for (let i = 0; i < 50 && !pp.typed().includes(`[devteam answer ${q3} from owner]`); i++) sleep(100);
    assert.ok(pp.typed().includes(`[devteam answer ${q3} from owner]`), pp.typed().slice(-400));
    assert.ok(!sup.typed().includes(q3), "not the supervisor's pane");
  });
  await t.test('E5: a default applied reaches the planner, and the supervisor is told it did', () => {
    const q = ask('Should invoices show tax lines?');
    F.past(q);
    const out = F.sup(['answer', q, '--defaulted']);
    assert.match(out, new RegExp(`typed into ${P}'s pane`));
    assert.ok(typedIn(pp, `[devteam answer ${q} defaulted]`), pp.typed().slice(-400));
  });
  await t.test("E1 (after E5, whose default no turn in the plan's thread may hold): a planner-bound thread's turn is typed into the planner's pane", () => {
    const T = (planT = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers'], OWN).split('\n')[0]);
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.deepEqual([F.lineOf(U).routed_to, F.lineOf(U).routed_session], ['session', P]);
    assert.match(pp.typed(), new RegExp(`\\[devteam thread ${T} from owner on planner`));
    assert.ok(!sup.typed().includes(T), "not the supervisor's pane");
  });
  await t.test("E9: a default waits while the owner's words since the question sit unrecorded in the planner's thread", () => {
    const q = ask('Should the price page show a currency picker?');
    const T = planT;
    const U = F.owner(['thread', 'say', T, 'No picker, show dollars'], OWN).split('\n')[0];
    F.past(q);
    const d = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(d.status, 0);
    assert.match(d.err, new RegExp(`the owner wrote in ${T} \\(${U}\\) since ${q} was asked, and it may be their answer`));
    // read, and not an answer: the default applies
    assert.match(F.sup(['answer', q, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q}`));
  });
  await t.test('E6: an answer the supervisor records from chat reaches the planner', () => {
    const q = ask('Should the free plan have a seat cap?');
    const out = F.sup(['answer', q, 'No cap', '--from-chat', '--said', 'no cap on the free plan']);
    assert.match(out, new RegExp(`typed into ${P}'s pane`));
    assert.ok(typedIn(pp, `[devteam answer ${q} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
  });
  await t.test('E7: a withdrawal reaches the planner', () => {
    const q = ask('Should coupons stack?');
    F.sup(['withdraw', q, '--reason', 'the design settled it']);
    assert.ok(typedIn(pp, `[devteam question ${q} withdrawn by the supervisor]`), pp.typed().slice(-400));
  });
  await t.test('E8: what an answer settles goes to the supervisor, which withdraws; the planner gets only the answer', () => {
    const a = ask('Should we offer a yearly plan at all?');
    const b = ask('If yearly, what discount?');
    F.sup(['rate', a, '--stake', '3', '--settles', b, '--settles-if', 'No']);
    F.owner(['answer', a, 'No'], OWN);
    assert.ok(typedIn(sup, `[devteam answer ${a} from owner, typed to ${P}] it settles`), sup.typed().slice(-400));
    assert.ok(typedIn(pp, `[devteam answer ${a} from owner]`) && !pp.typed().includes('withdraw each'), pp.typed().slice(-400));
    F.sup(['withdraw', b, '--reason', 'settled']);
  });
  await t.test("E4: a planner that isn't live: its answer goes to the supervisor, as before, and a withdrawal says to relay", () => {
    const q2 = ask('Should the trial be 14 or 30 days?');
    const q3 = ask('Should the trial need a card?');
    F.kill(P);
    assert.match(F.sup(['withdraw', q3, '--reason', 'test']), new RegExp(`${P} isn't at work: relay this to it when it runs again`));
    F.owner(['answer', q2, '14 days'], OWN);
    for (let i = 0; i < 50 && !sup.typed().includes(q2); i++) sleep(100);
    assert.ok(sup.typed().includes(`[devteam answer ${q2} from owner]`), sup.typed().slice(-400));
  });
});
