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
  // days back (a planner's deadline is at least 15 minutes after it asked, on read)
  // and the supervisor's kit's first sight of it two days back too (its default counts from there)
  const seenFile = path.join(F.old, 'docs/devteam/run/planner-questions-seen.json');
  const seenAgo = (qid, ms) => { let m = {}; try { m = JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch {} fs.writeFileSync(seenFile, JSON.stringify({ ...m, [qid]: new Date(Date.now() - ms).toISOString() })); };
  const past = (qid, { seen = true } = {}) => {
    if (seen) seenAgo(qid, 2 * 86400000);
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 2 * 86400000).toISOString(), deadline: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
    }
  };
  return { ...F, pane, kill, lineOf, pask, past, seenAgo };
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
    ]) {
      const r = checkNow({ ...C, ...extra });
      assert.notEqual(r.status, 0, JSON.stringify(extra));
      assert.match(r.said, why, JSON.stringify(extra));
    }
    const ok = checkNow({ ...C, ticket: 'web-01-price', blocks: ['web-01-price'], default: 'monthly', deadline: new Date(Date.now() + 86400000).toISOString() });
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
  await t.test("E10: a default waits while the owner's words sit unrecorded in the question's own thread; --seen-turn names the owner's newest turn there, nothing else", () => {
    const q = ask('Should the price page link the docs?');
    const T = F.owner(['thread', 'new', '--title', 'docs link', '--subject', item(`question:${q}`), '--', 'Hmm, which docs?'], OWN).split('\n')[0];
    const U1 = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    F.sup(['thread', 'reply', T, 'The API docs, for the question on its card.', '--refs', `question:${q}`]);
    const R = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.filter((x) => x.by === 'supervisor').pop().id;
    const U2 = F.owner(['thread', 'say', T, 'Let me think about it'], OWN).split('\n')[0];
    F.past(q);
    const held = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(held.status, 0);
    assert.match(held.err, new RegExp(`the owner wrote in ${T} \\(${U2}\\) since ${q} was asked`));
    assert.match(F.run(F.old, ['answer', q, '--defaulted', '--seen-turn', R], F.SUP).err, /not an owner's turn since/);
    assert.match(F.run(F.old, ['answer', q, '--defaulted', '--seen-turn', U1], F.SUP).err, new RegExp(`the owner wrote again since \\(${U2} in ${T}\\)`));
    assert.match(F.run(F.old, ['answer', q, '--defaulted', '--seen-turn', 'u-20990101-000000000-owner'], F.SUP).err, /not an owner's turn since/);
    assert.match(F.sup(['answer', q, '--defaulted', '--seen-turn', U2]), new RegExp(`defaulted ${q}`));
    // the turn read as no answer is kept on the act
    const act = JSON.parse(F.owner(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'apply-default' && (a.refs ?? []).includes(q)).pop();
    assert.deepEqual(act?.refs, [q, U2]);
  });
  await t.test("E12: an answer in the planner's own thread is recorded on its open question: its only one, or the one a turn there named", () => {
    const q = ask('Should prices show in euros?');
    const U = F.owner(['thread', 'say', planT, 'Use euros'], OWN).split('\n')[0];
    assert.match(F.sup(['answer', q, 'Euros', '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
    assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].answered_by, 'owner');
    assert.ok(typedIn(pp, `[devteam answer ${q} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
    // two open: a turn binds only after one there named the question
    const q1 = ask('Should the euro price round to .99?');
    const q2 = ask('Should VAT show separately?');
    const U1 = F.owner(['thread', 'say', planT, 'Yes'], OWN).split('\n')[0];
    const r = F.run(F.old, ['answer', q1, 'Yes', '--from-turn', U1], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /no reply of yours .* named it before that turn/);
    const named = F.run(F.old, ['thread', 'reply', planT, 'Which one: rounding to .99?', '--refs', `question:${q1}`], PLANNER);
    assert.equal(named.status, 0, named.err);
    const U2 = F.owner(['thread', 'say', planT, 'Yes, round it'], OWN).split('\n')[0];
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    // then the second: the newest naming before the owner's turn decides
    assert.equal(F.run(F.old, ['thread', 'reply', planT, 'And VAT: shown separately?', '--refs', `question:${q2}`], PLANNER).status, 0);
    const U3 = F.owner(['thread', 'say', planT, 'No, fold VAT in'], OWN).split('\n')[0];
    assert.match(F.sup(['answer', q2, 'No', '--from-turn', U3]), new RegExp(`answered ${q2}`));
    assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
    // "only open question" is judged as of the owner's turn: two were open then, so a later answer
    // to the other doesn't make the bare turn this one's
    const q3 = ask('Should the trial be 14 days?');
    const q4 = ask('Should the trial need a card?');
    const U4 = F.owner(['thread', 'say', planT, 'Yes'], OWN).split('\n')[0];
    assert.notEqual(F.run(F.old, ['answer', q3, 'Yes', '--from-turn', U4], F.SUP).status, 0);
    F.owner(['answer', q4, 'Yes'], OWN);
    const late = F.run(F.old, ['answer', q3, 'Yes', '--from-turn', U4], F.SUP);
    assert.notEqual(late.status, 0, 'still ambiguous as of the turn');
    F.sup(['withdraw', q3, '--reason', 'test']);
  });
  await t.test('E11: a turn after a reply that named another question binds to that one, not to the thread\'s', () => {
    const a = ask('Should the price page show a FAQ?');
    const b = ask('Should the FAQ be collapsible?');
    const T = F.owner(['thread', 'new', '--title', 'faq', '--subject', item(`question:${a}`), '--', 'Tell me more'], OWN).split('\n')[0];
    F.sup(['thread', 'reply', T, 'And from the Inbox: should the FAQ be collapsible?', '--refs', `question:${b}`]);
    const U = F.owner(['thread', 'say', T, 'Yes'], OWN).split('\n')[0];
    const r = F.run(F.old, ['answer', a, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /no reply of yours .* named it before that turn/);
    assert.match(F.sup(['answer', b, 'Yes', '--from-turn', U]), new RegExp(`answered ${b}`));
    F.sup(['withdraw', a, '--reason', 'test']);
  });
  await t.test("E13: what the owner's words answer is judged from what the kit saw when they wrote, never from a time the planner wrote", () => {
    // (a) a question written after the owner's turn, dated two seconds before it
    const U = F.owner(['thread', 'say', planT, 'Yes, go ahead'], OWN).split('\n')[0];
    const late = F.hand(P, { type: 'question', kind: 'clarification', question: 'Should the plan drop the audit log?', context: 'c', options: [], goal: F.goal, default: 'No', deadline: new Date(Date.now() + 86400000).toISOString(), why_asked: {} }, 2000);
    assert.equal(JSON.parse(F.owner(['questions', '--id', late, '--json']))[0]?.status, 'open', 'the line itself is a valid question');
    const a = F.run(F.old, ['answer', late, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(a.status, 0, 'a question the owner never saw is not answered by their turn');
    F.sup(['withdraw', late, '--reason', 'test']);
    // (b) two open, a bare yes; a naming turn of the planner's written after it, dated before it
    const qa = ask('Should the legacy price table stay?');
    const qb = ask('Delete the legacy price table?');
    const V = F.owner(['thread', 'say', planT, 'Yes'], OWN).split('\n')[0];
    F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb}`] }, 1500);
    const b = F.run(F.old, ['answer', qb, 'Yes', '--from-turn', V], F.SUP);
    assert.notEqual(b.status, 0, 'a naming written after the owner spoke binds nothing');
    for (const q of [qa, qb]) F.sup(['withdraw', q, '--reason', 'test']);
  });
  await t.test("E14: a planner's default waits 15 minutes from the supervisor's first sight of it, not from its line's time", () => {
    const q = ask('Should the price page show a comparison table?');
    F.past(q, { seen: false });
    F.sup(['questions']);
    const r = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /its default waits 15 minutes from then, whatever time its line gives/);
    F.seenAgo(q, 16 * 60000);
    // (the owner's turns in the plan's thread, read: none answers it)
    const newest = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((x) => x.by === 'owner').pop().id;
    assert.match(F.sup(['answer', q, '--defaulted', '--seen-turn', newest]), new RegExp(`defaulted ${q}`));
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

test('planner-asks-1 from its own worktree: a question about a ticket or goal drafted only on its branch reaches the Inbox', async (t) => {
  const F = fixture('planner-asks-wt');
  t.after(() => F.done());
  const B = 'billing';
  const root = path.join(F.old, '.worktrees', `plan-${B}`);
  F.g(['worktree', 'add', '-q', '-b', `plan/${B}`, root, 'main'], F.old);
  const PL = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: B };
  const inWt = (args) => { const r = F.run(root, args, PL); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
  // its feature line and ticket, written in its worktree: only on its branch
  inWt(['feature', 'add', B, '--json', JSON.stringify({ title: 'Billing', goals: [F.goal], stories: [{ id: 'BI-S1', text: 'a story', release: 'v1.0.0' }] })]);
  inWt(['ticket', 'add', 'bill-01-card', '--json', JSON.stringify({ title: 'card', feature: B, component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['BI-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const mainQ = (id) => JSON.parse(F.sup(['questions', '--id', id, '--json']))[0];
  await t.test('W1: main has no ticket of it, and still lists the question, which log-check passes', () => {
    assert.equal(JSON.parse(F.sup(['dashboard-data'])).planners.find((p) => p.feature === B) !== undefined, true);
    const qt = inWt(CLARIFY('Cards only, or invoices too?', ['--ticket', 'bill-01-card'])).split('\n')[0];
    const qg = inWt(CLARIFY('Which currencies at launch?', ['--goal', F.goal])).split('\n')[0];
    for (const q of [qt, qg]) assert.equal(mainQ(q)?.status, 'open', q);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
    F.owner(['answer', qt, 'Cards only']);
    assert.equal(mainQ(qt)?.status, 'answered');
  });
});
