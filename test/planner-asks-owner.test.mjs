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

const FEAT = 'pricing';
const P = `plan-${FEAT}`;
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: FEAT };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const item = (ref) => JSON.stringify({ kind: 'item', ref });
const CLARIFY = (q, more = []) => ['ask', '--kind', 'clarification', '--question', q, '--context', '1. Monthly or yearly?\n2. Per seat or flat?', '--recommendation', 'monthly, per seat', '--default', 'monthly, per seat', '--stake', '2', '--urgency', '2', ...more];

// fix 17, fix 18: the dashboard's chip functions, cut by name out of index.html and run under node:vm with the page's
// DATA and TL as given (load(questions) gives a fresh context)
const DASH = new URL('../docs/devteam/dashboard/index.html', import.meta.url);
const dashLine = (src, name) => { const i = src.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n', i + 1)); };
const dashFn = (src, name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, name); return src.slice(i, src.indexOf('\n}\n', i) + 2); };
const freshTL = () => ({ retry: null, chipFor: null, chipOff: new Set(), chipSeen: new Map(), chipHold: new Map(), chipPick: new Map(), draft: null });
const CHIP_PARTS = (src) => `${dashLine(src, 'tNaming')}${dashLine(src, 'tChipKey')}${dashLine(src, 'tServerTurns')}${dashFn(src, 'tlChipRaw')}${dashFn(src, 'tlChip')}${dashFn(src, 'tlChipMove')}${dashFn(src, 'tlChipHeld')}${dashFn(src, 'tlChipBack')}${dashFn(src, 'tlChipSent')}${dashLine(src, 'tAnswering')}${dashLine(src, 'tShown')}${dashLine(src, 'tClientId')}`;
async function pageChip(vm) {
  const src = fs.readFileSync(DASH, 'utf8');
  return (questions) => {
    const ctx = vm.createContext({ DATA: { questions }, TL: freshTL() });
    vm.runInContext(`${CHIP_PARTS(src)}\n;globalThis.api = { tlChip, tlChipRaw, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering };`, ctx);
    return ctx;
  };
}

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
  // (its hash left out, which the kit's next read takes from the line as it then stands)
  // (the rest of the file kept: its turns' stamps, and since, when it was begun)
  const seenAgo = (qid, ms) => { let m = {}; try { m = JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch {} fs.writeFileSync(seenFile, JSON.stringify({ ...m, q: { ...(m.q ?? {}), [qid]: { at: new Date(Date.now() - ms).toISOString(), ...(Number.isFinite(m.q?.[qid]?.wait) ? { wait: m.q[qid].wait } : {}) } }, t: m.t ?? {} })); };
  const seen = () => { try { return JSON.parse(fs.readFileSync(seenFile, 'utf8')); } catch { return {}; } };
  // the default window as settings.md gives it, set for fn's run and put back after
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const withWindow = (hours, fn) => { const was = fs.readFileSync(sf, 'utf8'); fs.writeFileSync(sf, was.replace('"gates": {}', `"gates": {}, "question_default_after_hours": ${hours}`)); try { return fn(); } finally { fs.writeFileSync(sf, was); } };
  const past = (qid, { seen = true } = {}) => {
    if (seen) seenAgo(qid, 2 * 86400000);
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${qid}"`) && l.includes('"deadline"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 2 * 86400000).toISOString(), deadline: new Date(Date.now() - 60000).toISOString() }) : l)).join('\n'));
    }
  };
  // a planner's question written by hand, valid as ask would write it
  const handQ = ({ file, ...o } = {}, ago = 0) => F.hand(P, { type: 'question', kind: 'clarification', question: 'Which?', context: 'c', options: [], goal: F.goal, default: 'monthly', deadline: new Date(Date.now() - ago + 86400000).toISOString(), ...o }, ago, file);
  // the owner's turn as the dashboard sends it (review 15): with the newest turn their view showed
  const shownIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.at(-1)?.id;
  // fix 16: and the answering chip their compose box showed (thread show's answering, as the server
  // gives the page), unless they dismissed it (chip: false); answering: <qid> is the question whose
  // card's Talk to the planner opened the thread, with its hash as the page's data has it
  const chipArg = (q) => (q ? [`--answering=${q.id}:${q.hash}`] : []);
  // (fix 17: a planner's question's chip hash is its 128-bit answering_hash; any other's, its question hash)
  const qHash = (qid) => { const v = JSON.parse(F.owner(['questions', '--id', qid, '--json']))[0]; return { ...v, hash: v.answering_hash ?? v.hash }; };
  const chipIn = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).answering ?? null;
  const say = (T, words, env = {}, { chip = true, answering = null } = {}) => {
    const v = JSON.parse(F.owner(['thread', 'show', T, '--json']));
    const c = !chip ? null : answering ? qHash(answering) : v.answering ?? null;
    return F.owner(['thread', 'say', T, `--shown=${v.turns.at(-1)?.id}`, ...chipArg(c), '--', words], env).split('\n')[0];
  };
  // a new thread as the page starts it: the chip the card's Talk to the planner (answering) or its subject gave
  const start = (subject, words, env = {}, { answering = null, title = 'about it' } = {}) => F.owner(['thread', 'new', '--title', title, '--subject', item(subject), ...chipArg(answering ? qHash(answering) : null), '--', words], env).split('\n')[0];
  return { ...F, pane, kill, lineOf, pask, past, seenAgo, seenFile, seen, withWindow, handQ, shownIn, say, start, chipIn, qHash };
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
      const file = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => f.startsWith(P) && fs.readFileSync(path.join(F.logDir, f), 'utf8').includes(`"id":"${q}"`)));
      const raw = fs.readFileSync(file, 'utf8').split('\n').find((l) => l.includes(`"id":"${q}"`) && l.includes('"op":"new"'));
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
    // past its deadline (moved before the owner writes: their turn keeps the question's words then)
    F.past(qid);
    // started on the question's card: its compose box shows the question as the answering chip (fix 16)
    const T = F.start(`question:${qid}`, 'Yearly, and flat', OWN, { answering: qid });
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    assert.equal(F.lineOf(U).routed_to, 'supervisor');
    assert.ok(typedIn(sup, T) && !pp.typed().includes(T), sup.typed().slice(-400));
    // the planner doesn't reply there: the thread isn't bound to it
    assert.notEqual(F.run(F.old, ['thread', 'reply', T, 'Yearly and flat it is'], PLANNER).status, 0);
    // the owner wrote it with the question's chip: their turn binds to it with no reply first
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
    // (the chip dismissed: read by the supervisor, it is no answer)
    const U = F.say(T, 'No picker, show dollars', OWN, { chip: false });
    F.past(q);
    const d = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(d.status, 0);
    assert.match(d.err, new RegExp(`the owner wrote in ${T} \\(${U}\\) since ${q} was asked, and it may be their answer`));
    // read, and not an answer: the default applies
    assert.match(F.sup(['answer', q, '--defaulted', '--seen-turn', U]), new RegExp(`defaulted ${q}`));
    // the turn read as no answer is kept on the act
    const act = JSON.parse(F.owner(['log', '--type', 'act', '--json'])).filter((a) => a.class === 'apply-default' && (a.refs ?? []).includes(q)).pop();
    assert.deepEqual(act?.refs, [q, U]);
  });
  await t.test("E10: no default applies while the owner's words sit unrecorded in the question's own thread, --seen-turn or not; their answer there is recorded", () => {
    const q = ask('Should the price page link the docs?');
    const T = F.owner(['thread', 'new', '--title', 'docs link', '--subject', item(`question:${q}`), '--', 'Hmm, which docs?'], OWN).split('\n')[0];
    const U1 = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    F.sup(['thread', 'reply', T, 'The API docs, for the question on its card.', '--refs', `question:${q}`]);
    const R = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.filter((x) => x.by === 'supervisor').pop().id;
    // (fix 17: the chip dismissed, so it is still there for their answer below: a chip is spent once sent)
    const U2 = F.say(T, 'Let me think about it', OWN, { chip: false });
    F.past(q);
    const held = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(held.status, 0);
    assert.match(held.err, new RegExp(`the owner wrote in ${T} \\(${U2}\\) since ${q} was asked`));
    for (const seen of [U2, U1, R, 'u-20990101-000000000-owner']) {
      const r = F.run(F.old, ['answer', q, '--defaulted', '--seen-turn', seen], F.SUP);
      assert.notEqual(r.status, 0, seen);
      assert.match(r.err, new RegExp(`--seen-turn ${seen}: not an owner's turn in ${P}'s thread`), seen);
    }
    const U3 = F.say(T, 'Yes, link the API docs', OWN);
    assert.match(F.sup(['answer', q, 'Yes', '--from-turn', U3]), new RegExp(`answered ${q} \\(from ${U3};`));
  });
  await t.test("E12: an answer in the planner's own thread is recorded on the question its write answered: the owner answers once", () => {
    const q = ask('Should prices show in euros?');
    // fix 16: ask named it in the planner's thread, so the compose box shows it as the chip, and the
    // owner's one answer binds (review 15's E12 had them say it twice)
    assert.equal(F.chipIn(planT).id, q);
    const U = F.say(planT, 'Use euros', OWN);
    assert.equal(F.lineOf(U).planner_named, q);
    assert.match(F.sup(['answer', q, 'Euros', '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
    assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0].answered_by, 'owner');
    assert.ok(typedIn(pp, `[devteam answer ${q} from owner, recorded by the supervisor]`), pp.typed().slice(-400));
    // two open: the chip is the one named last; dismissed, the words answer neither
    const q1 = ask('Should the euro price round to .99?');
    const q2 = ask('Should VAT show separately?');
    assert.equal(F.chipIn(planT).id, q2);
    const U1 = F.say(planT, 'Yes', OWN, { chip: false });
    for (const x of [q1, q2]) assert.match(F.run(F.old, ['answer', x, 'Yes', '--from-turn', U1], F.SUP).err, /answered no question/);
    const named = F.run(F.old, ['thread', 'reply', planT, 'Which one: rounding to .99?', '--refs', `question:${q1}`], PLANNER);
    assert.equal(named.status, 0, named.err);
    const U2 = F.say(planT, 'Yes, round it', OWN);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    // then the second: named again, its chip
    assert.equal(F.run(F.old, ['thread', 'reply', planT, 'And VAT: shown separately?', '--refs', `question:${q2}`], PLANNER).status, 0);
    const U3 = F.say(planT, 'No, fold VAT in', OWN);
    assert.match(F.sup(['answer', q2, 'No', '--from-turn', U3]), new RegExp(`answered ${q2}`));
    assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
    // Talk to the planner from q3's card: its chip, though q4 was named last; one Yes binds one question
    const q3 = ask('Should the free trial last two weeks?');
    const q4 = ask('Should the free trial ask for a card?');
    const U4 = F.say(planT, 'Yes', OWN, { answering: q3 });
    assert.equal(F.lineOf(U4).planner_named, q3);
    assert.notEqual(F.run(F.old, ['answer', q4, 'Yes', '--from-turn', U4], F.SUP).status, 0);
    F.owner(['answer', q4, 'Yes'], OWN);
    assert.match(F.sup(['answer', q3, 'Yes', '--from-turn', U4]), new RegExp(`answered ${q3}`));
  });
  await t.test('E11: a turn after a reply that named another question binds to that one, not to the thread\'s', () => {
    const a = ask('Should the price page show a FAQ?');
    const b = ask('Should the FAQ be collapsible?');
    const T = F.owner(['thread', 'new', '--title', 'faq', '--subject', item(`question:${a}`), '--', 'Tell me more'], OWN).split('\n')[0];
    F.sup(['thread', 'reply', T, 'And from the Inbox: should the FAQ be collapsible?', '--refs', `question:${b}`]);
    const U = F.say(T, 'Yes', OWN);
    const r = F.run(F.old, ['answer', a, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`answered ${b}, not ${a}`));
    assert.match(F.sup(['answer', b, 'Yes', '--from-turn', U]), new RegExp(`answered ${b}`));
    F.sup(['withdraw', a, '--reason', 'test']);
    // the supervisor naming its own question, in the planner's thread or in the card's: the owner's
    // Yes binds to that one only, never also to the planner's only open question
    const q1 = ask('Should the price page keep the audit log?');
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    F.sup(['thread', 'reply', planT, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
    const V = F.say(planT, 'Yes', OWN);
    assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', V], F.SUP).status, 0, 'one Yes binds one question');
    const C = F.owner(['thread', 'new', '--title', 'audit log', '--subject', item(`question:${q1}`), '--', 'Hmm'], OWN).split('\n')[0];
    F.sup(['thread', 'reply', C, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`]);
    const W = F.say(C, 'Yes', OWN);
    assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', W], F.SUP).status, 0, "the card's own question isn't bound past a naming of another");
    assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', V]), new RegExp(`answered ${qS}`));
    // a naming of two binds the next words to neither
    const q2 = ask('Should the price page show a badge?');
    assert.equal(F.run(F.old, ['thread', 'reply', planT, 'The audit log, and the badge?', '--refs', `question:${q1}`, `question:${q2}`], PLANNER).status, 0);
    const X = F.say(planT, 'Yes', OWN);
    for (const q of [q1, q2]) assert.notEqual(F.run(F.old, ['answer', q, 'Yes', '--from-turn', X], F.SUP).status, 0, q);
    for (const q of [q1, q2]) F.sup(['withdraw', q, '--reason', 'test']);
  });
  await t.test("E13: what the owner's words answer is judged from what the kit saw when they wrote, never from a time the planner wrote", () => {
    // (a) a question written after the owner's turn, dated two seconds before it
    const U = F.say(planT, 'Yes, go ahead', OWN);
    const late = F.hand(P, { type: 'question', kind: 'clarification', question: 'Should the plan drop the audit log?', context: 'c', options: [], goal: F.goal, default: 'No', deadline: new Date(Date.now() + 86400000).toISOString(), why_asked: {} }, 2000);
    assert.equal(JSON.parse(F.owner(['questions', '--id', late, '--json']))[0]?.status, 'open', 'the line itself is a valid question');
    const a = F.run(F.old, ['answer', late, 'Yes', '--from-turn', U], F.SUP);
    assert.notEqual(a.status, 0, 'a question the owner never saw is not answered by their turn');
    F.sup(['withdraw', late, '--reason', 'test']);
    // (b) two open, a bare yes; a naming turn of the planner's written after it, dated before it
    const qa = ask('Should the legacy price table stay?');
    const qb = ask('Delete the legacy price table?');
    const V = F.say(planT, 'Yes', OWN, { chip: false });
    F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb}`] }, 1500);
    const b = F.run(F.old, ['answer', qb, 'Yes', '--from-turn', V], F.SUP);
    assert.notEqual(b.status, 0, 'a naming written after the owner spoke binds nothing');
    for (const q of [qa, qb]) F.sup(['withdraw', q, '--reason', 'test']);
    // (c) the same id written again after the owner spoke, dated an hour before: the question is left
    // out whole, so nothing the owner said is recorded on either line's words
    let snap = F.snapLog();
    try {
      const qc = ask('Should the price page be blue?');
      const W = F.say(planT, 'Yes, go ahead', OWN);
      F.handQ({ id: qc, question: 'Delete the legacy price table and its backups?', file: F.lineOf(qc).file }, 3600000);
      assert.deepEqual(JSON.parse(F.owner(['questions', '--json'])).filter((q) => q.id === qc), []);
      assert.notEqual(F.run(F.old, ['log-check'], F.SUP).status, 0);
      assert.notEqual(F.run(F.old, ['answer', qc, 'Yes', '--from-turn', W], F.SUP).status, 0);
    } finally { F.restoreLog(snap); }
    // (d) its line rewritten in place after the kit saw it: nothing the owner said answers the new words
    snap = F.snapLog();
    try {
      const qd = ask('Should the price page be green?');
      const W = F.say(planT, 'Yes', OWN);
      const f = path.join(F.logDir, F.lineOf(qd).file);
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Should the price page be green?', 'Drop the audit log from the plan?'));
      const r = F.run(F.old, ['answer', qd, 'Yes', '--from-turn', W], F.SUP);
      assert.notEqual(r.status, 0);
      assert.match(r.err, /words changed after the owner wrote that turn/);
      // and a default to words rewritten after the supervisor's kit first saw them
      const qe = ask('Should the price page be red?');
      F.past(qe);
      F.sup(['questions']);
      const g = path.join(F.logDir, F.lineOf(qe).file);
      fs.writeFileSync(g, fs.readFileSync(g, 'utf8').replace('Should the price page be red?', 'Drop the backups from the plan?'));
      const d = F.run(F.old, ['answer', qe, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0);
      assert.match(d.err, /words changed after this kit first saw them/);
    } finally { F.restoreLog(snap); }
    // (e) a naming turn of the planner's dated a day ahead is newest only from when the kit saw it:
    // the supervisor's naming after it decides
    snap = F.snapLog();
    try {
      const qa2 = ask('Should the legacy price table stay?');
      const qb2 = ask('Delete the legacy price table?');
      F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb2}`] }, -86400000);
      // (no owner turn is owed here, so main's off-subject rule wants its why)
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy price table stay?', '--refs', `question:${qa2}`, '--off-subject', 'the plan waits on this Inbox question']);
      const W = F.say(planT, 'Yes', OWN);
      assert.notEqual(F.run(F.old, ['answer', qb2, 'Yes', '--from-turn', W], F.SUP).status, 0);
      assert.match(F.sup(['answer', qa2, 'Yes', '--from-turn', W]), new RegExp(`answered ${qa2}`));
    } finally { F.restoreLog(snap); }
    // (g) review 12 P1: a planner's naming turn written after the supervisor's, dated before it. The
    // owner reads the thread in the order the binding uses: before the kit has stamped it, newest
    // (never at the time it gives), so their Yes is to it, and the supervisor's naming above it binds
    // nothing; once stamped, at its first sight
    snap = F.snapLog();
    try {
      const qa = ask('Should the legacy price table stay?');
      const qb = ask('Delete the legacy price table and its backups?');
      F.say(planT, 'How is the plan going?', OWN, { chip: false });
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy price table stay?', '--refs', `question:${qa}`]);
      const back = F.hand(P, { type: 'turn', thread: planT, text: 'Delete the legacy price table?', refs: [`question:${qb}`] }, 600000);
      const lastNaming = () => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => (u.refs ?? []).some((x) => x === `question:${qa}` || x === `question:${qb}`)).pop()?.id;
      assert.equal(lastNaming(), back, "shown newest, below the supervisor's naming, though its line is dated before it");
      const U = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(U).planner_named, qb);
      assert.deepEqual(F.lineOf(U).planner_turns, [back]);
      const r = F.run(F.old, ['answer', qa, 'Yes', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0, "the owner's Yes was to the question shown last");
      assert.match(r.err, new RegExp(`answered ${qb}, not ${qa}`));
      assert.match(F.sup(['answer', qb, 'Yes', '--from-turn', U]), new RegExp(`answered ${qb}`));
      assert.equal(lastNaming(), back, 'still above the Yes, stamped later');
      // the same turn once the supervisor's kit has seen it: shown at its first sight, after the supervisor's naming
      // (written by hand, so no naming of ask's sits beside the backdated one)
      const qc = F.handQ({ question: 'Should the legacy table keep its index?' }, 0);
      F.say(planT, 'And the index?', OWN, { chip: false });
      F.sup(['thread', 'reply', planT, 'From the Inbox: should the legacy table keep its index?', '--refs', `question:${qc}`]);
      const qd = F.handQ({ question: 'Drop the legacy table\'s index?' }, 0);
      const back2 = F.hand(P, { type: 'turn', thread: planT, text: 'Drop the index?', refs: [`question:${qd}`] }, 600000);
      F.sup(['questions']);
      const shown = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => (u.refs ?? []).some((x) => x.startsWith('question:'))).pop()?.id;
      assert.equal(shown, back2, 'shown at its first sight, after the supervisor\'s naming');
      const V = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(V).planner_turns, undefined, 'stamped: nothing to pin');
      assert.notEqual(F.run(F.old, ['answer', qc, 'Yes', '--from-turn', V], F.SUP).status, 0);
      assert.match(F.sup(['answer', qd, 'Yes', '--from-turn', V]), new RegExp(`answered ${qd}`));
      // its question closed, its stamp is kept: it stays where the owner read it
      F.sup(['questions']);
      const ids = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.map((u) => u.id);
      assert.ok(ids.indexOf(back2) < ids.indexOf(V), 'still above the Yes once its question closed');
    } finally { F.restoreLog(snap); }
    // (h) review 12 P1b: the supervisor's own question named last as the owner reads it keeps the Yes,
    // and the planner's question named by a backdated turn the kit has already stamped never takes it
    snap = F.snapLog();
    try {
      const q1 = ask('Should the plan drop the audit log?');
      const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
      F.say(planT, 'Anything from the Inbox?', OWN, { chip: false });
      F.hand(P, { type: 'turn', thread: planT, text: 'Drop the audit log?', refs: [`question:${q1}`] }, 600000);
      F.sup(['thread', 'reply', planT, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`]);
      const U = F.say(planT, 'Yes', OWN);
      assert.equal(F.lineOf(U).planner_named, qS);
      assert.notEqual(F.run(F.old, ['answer', q1, 'Yes', '--from-turn', U], F.SUP).status, 0, "the planner's question doesn't take the Yes");
      assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', U]), new RegExp(`answered ${qS}`));
    } finally { F.restoreLog(snap); }
    // (i) review 13 F1 (P1, PA): an honest planner's naming reply, which the owner answers before the
    // supervisor's kit next reads: the order they wrote in is the order kept, when the kit stamps it
    // and when the question closes, and their Yes binds to the planner's question, never to the
    // supervisor's named above it
    snap = F.snapLog();
    try {
      const q1 = ask('Delete the legacy price table and its backups?');
      const qS = F.sup(CLARIFY('Keep the legacy price table?', ['--goal', F.goal])).split('\n')[0];
      F.sup(['thread', 'reply', planT, 'From the Inbox: keep the legacy price table?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
      F.say(planT, 'And the plan itself?', OWN, { chip: false });
      const rep = F.run(F.old, ['thread', 'reply', planT, 'Delete the legacy price table and its backups?', '--refs', `question:${q1}`], PLANNER);
      assert.equal(rep.status, 0, rep.err);
      const order = () => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.map((u) => u.id);
      const pt = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => u.writer === P).pop().id;
      const U = F.say(planT, 'Yes', OWN);
      const was = order();
      assert.ok(was.indexOf(pt) < was.indexOf(U), 'the planner\'s question above the Yes');
      F.sup(['questions']);
      assert.ok(typeof F.seen().t?.[pt] === 'string', 'the kit stamped it, after the Yes');
      assert.deepEqual(order(), was, 'stamped later, the thread reads as it did');
      const r = F.run(F.old, ['answer', qS, 'Yes', '--from-turn', U], F.SUP);
      assert.notEqual(r.status, 0, "the supervisor's question doesn't take the Yes to the planner's");
      assert.match(r.err, new RegExp(`answered ${q1}, not ${qS}`));
      assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U]), new RegExp(`answered ${q1}`));
      F.sup(['questions']);
      assert.deepEqual(order(), was, 'nor when the question closes');
      F.sup(['withdraw', qS, '--reason', 'test']);
      assert.deepEqual(order(), was);
    } finally { F.restoreLog(snap); }
    // (j) a planner's question dated ahead, answered from an owner's turn that carries no snapshot
    // (written after the kit first saw it): metrics judges it by that first sight, never by the line's time
    snap = F.snapLog();
    try {
      const ahead = F.handQ({ question: 'Quarterly too?', default: 'No' }, -45000);
      F.sup(['questions']);
      sleep(20);
      const T = F.owner(['thread', 'new', '--title', 'quarterly', '--subject', item(`question:${ahead}`), '--', 'Hmm'], OWN).split('\n')[0];
      F.sup(['thread', 'reply', T, 'Quarterly billing too?', '--refs', `question:${ahead}`]);
      const U = F.hand('owner', { type: 'turn', thread: T, text: 'No, not quarterly' }, 0);
      assert.equal(F.lineOf(U).planner_open, undefined);
      assert.match(F.sup(['answer', ahead, 'No', '--from-turn', U]), new RegExp(`answered ${ahead}`));
      assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
    } finally { F.restoreLog(snap); }
    // (f) a question dated ahead of the owner's turn in its card's thread, written before it: the
    // turn answers it, and a default never applies over such a turn
    snap = F.snapLog();
    try {
      const ahead = F.handQ({ question: 'Yearly only?', default: 'Yes, yearly only' }, -45000);
      const ahead2 = F.handQ({ question: 'Annual invoices only?', default: 'Yes' }, -46000);
      const T1 = F.start(`question:${ahead}`, 'No, keep monthly too', OWN, { answering: ahead, title: 'yearly' });
      const T2 = F.owner(['thread', 'new', '--title', 'invoices', '--subject', item(`question:${ahead2}`), '--', 'No, monthly too'], OWN).split('\n')[0];
      const [U1, U2] = [T1, T2].map((x) => JSON.parse(F.owner(['thread', 'show', x, '--json'])).turns[0].id);
      assert.match(F.sup(['answer', ahead, 'No, keep monthly too', '--from-turn', U1]), new RegExp(`answered ${ahead}`));
      assert.deepEqual(JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound'), []);
      F.past(ahead2);
      const d = F.run(F.old, ['answer', ahead2, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0);
      assert.match(d.err, new RegExp(`the owner wrote in ${T2} \\(${U2}\\)`));
    } finally { F.restoreLog(snap); }
  });
  await t.test("E14: a planner's default waits question_default_after_hours from the supervisor's first sight of it, whatever its line's time or deadline", () => {
    const q = ask('Should the price page show a comparison table?');
    F.past(q, { seen: false });
    F.sup(['questions']);
    const r = F.run(F.old, ['answer', q, '--defaulted'], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /its default waits 24 hours from then \(question_default_after_hours, at least 15 minutes\), whatever deadline its line gives/);
    F.seenAgo(q, 16 * 60000);
    assert.notEqual(F.run(F.old, ['answer', q, '--defaulted'], F.SUP).status, 0, '16 minutes is not the window');
    F.seenAgo(q, 24 * 3600000 + 60000);
    // (the owner's turns in the plan's thread were all before it: none holds it)
    assert.match(F.sup(['answer', q, '--defaulted']), new RegExp(`defaulted ${q}`));
    // review 12 P2: a line hand-written with a deadline 15 minutes after it is named by log-check (a
    // warning since review 14, final D F1: an honest planner's older setting reads the same), and its
    // default still waits the whole window from first sight
    const snap = F.snapLog();
    try {
      const at = Date.now() - 20 * 60000;
      const h = F.handQ({ question: 'Drop the legacy price table?', default: 'Yes, drop it', deadline: new Date(at + 15 * 60000).toISOString() }, 20 * 60000);
      F.sup(['questions']);
      F.seenAgo(h, 16 * 60000);
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.match(lc.out, new RegExp(`warn: ${h}: a planner's question gives a deadline .*, a shorter window than the 24 hours in force when the supervisor's kit first saw it`));
      assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives any clarification/);
      const d = F.run(F.old, ['answer', h, '--defaulted'], F.SUP);
      assert.notEqual(d.status, 0, 'defaulted early');
      assert.match(d.err, /its default waits 24 hours from then/);
    } finally { F.restoreLog(snap); }
    // review 13: every reader shows when the default can fire, first sight plus the window, whatever
    // the line's deadline: one backdated a day with its deadline now, or one far ahead; and, before
    // the supervisor's kit has seen it (as while it is parked), the soonest it could
    const snap2 = F.snapLog();
    try {
      const b = F.handQ({ question: 'Hide the legacy prices?', deadline: new Date(Date.now() + 1000).toISOString() }, 86400000);
      const far = F.handQ({ question: 'Show prices in yen?', deadline: '2099-01-01T00:00:00.000Z' }, 1500);
      const t0 = Date.now();
      for (const q of JSON.parse(F.owner(['questions', '--json'])).filter((x) => x.id === b || x.id === far)) assert.ok(Math.abs(Date.parse(q.deadline) - (t0 + 86400000)) < 120000, `${q.id}: ${q.deadline}`);
      F.sup(['questions']);
      for (const id of [b, far]) {
        const s = F.seen().q[id];
        assert.equal(s.wait, 86400000);
        assert.equal(JSON.parse(F.owner(['questions', '--id', id, '--json']))[0].deadline, new Date(Date.parse(s.at) + 86400000).toISOString());
      }
      // review 13 PB: judged by the window in force when the kit first saw it, so raising the setting
      // later neither fails log-check nor moves its default
      const pb = ask('Show the old prices struck through?');
      F.sup(['questions']);
      F.withWindow(48, () => {
        const lc = F.run(F.old, ['log-check'], F.SUP);
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${pb}: a planner's question gives a deadline`));
        F.seenAgo(pb, 24 * 3600000 + 60000);
        assert.match(F.sup(['answer', pb, '--defaulted']), new RegExp(`defaulted ${pb}`));
      });
      // the first-sight file is written under its lock: held by another process, the stamp waits for the next read
      const lock = `${F.seenFile}.lock`;
      fs.mkdirSync(lock);
      let ql;
      try {
        ql = ask('Round the yen prices?');
        F.sup(['questions']);
        assert.equal(F.seen().q?.[ql], undefined, 'not written past the lock');
      } finally { fs.rmSync(lock, { recursive: true, force: true }); }
      F.sup(['questions']);
      assert.equal(typeof F.seen().q?.[ql]?.at, 'string');
    } finally { F.restoreLog(snap2); }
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
    const q3 = ask('Should the trial ask for a phone number?');
    F.kill(P);
    assert.match(F.sup(['withdraw', q3, '--reason', 'test']), new RegExp(`${P} isn't at work: relay this to it when it runs again`));
    F.owner(['answer', q2, '14 days'], OWN);
    for (let i = 0; i < 50 && !sup.typed().includes(q2); i++) sleep(100);
    assert.ok(sup.typed().includes(`[devteam answer ${q2} from owner]`), sup.typed().slice(-400));
    // review 15 F: the nudge says the planner asked it and to relay
    assert.ok(typedIn(sup, `${P} asked it and isn't at work: relay this to it when it runs again`), sup.typed().slice(-400));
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
      const flood = [F.hand(P, { type: 'turn', thread: planT, text: 'And another note' }, 1000), F.hand(P, { type: 'turn', thread: planT, text: 'Go ahead with deleting the backups?', refs: [`question:${q1}`] }, 500)];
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
      F.hand(P, { type: 'turn', thread: planT, text: 'Delete the backups?', refs: [`question:${q1}`] }, 0);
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
      const pt = F.hand(P, { type: 'turn', thread: planT, text: 'An old note' }, 0);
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

// Review 15 (finals E and F at a027f785): what the owner saw binds; a turn bound to none is the owner's
// instruction like any; the metrics checks pinned; the minors.
test('planner-asks-1 review 15: bound to what the owner saw, plain instructions still recorded', async (t) => {
  const F = fixture('planner-asks-r15');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const planT = F.owner(['thread', 'new', '--title', 'the plan', '--subject', item(`planner:${FEAT}`), '--', 'Keep it to two tiers']).split('\n')[0];
  // the owner's turn, against the turn their view showed (the dashboard's send), or none at all, with the
  // answering chip that view showed (fix 16: { id, hash }, as thread show's answering), or none
  const sayShown = (words, shown, chip = null, T = planT) => F.owner(['thread', 'say', T, ...(shown ? [`--shown=${shown}`] : []), ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
  // the planner's turn in its own thread, as planning.md §5 has it name a question (or say anything)
  const preply = (words, refs = []) => {
    const base = ['thread', 'reply', planT, words, ...refs.flatMap((q) => ['--refs', `question:${q}`]), '--off-subject', 'naming the question the owner answers here'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    return JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.filter((u) => u.writer === P).pop().id;
  };
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r15 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });

  await r15("E R1: a planner's naming the owner's view never showed doesn't take their words, chip or not", () => {
    const q1 = ask('Keep the legacy price table?');
    const q2 = ask('Delete the price backups?');
    const n1 = preply('Keep the legacy price table?', [q1]);
    F.sup(['questions']);
    // the owner reads the thread: the newest naming is q1, and their compose box shows it
    const shown = F.shownIn(planT);
    assert.equal(shown, n1);
    const chip = F.chipIn(planT);
    assert.equal(chip.id, q1);
    preply('Also Q2: delete the price backups?', [q2]);
    const U = sayShown('Yes, keep it', shown, chip);
    assert.equal(F.lineOf(U).planner_named, '', 'bound to none: a planner turn came after what they saw');
    assert.match(refused(q2, U), /something of a planner's came after what their view showed/);
    refused(q1, U, 'Yes, keep it');
    // with the chip and no shown turn at all (the turn they saw unknown): none
    const V = sayShown('Yes', null, F.chipIn(planT));
    assert.equal(F.lineOf(V).planner_named, '');
    assert.deepEqual(unbound(), []);
  });

  await r15('E R2: a question the planner asked after the owner read binds nothing, stamped or not, chip or not', () => {
    preply('Should I keep going with the grid layout?');
    const shown = F.shownIn(planT);
    assert.equal(F.chipIn(planT), null, 'nothing open: no chip');
    const q1 = ask('Drop the audit log from the plan?');
    const chip = F.qHash(q1);
    const U = sayShown('Yes', shown);
    assert.equal(F.lineOf(U).planner_named, '', 'no chip: none');
    refused(q1, U);
    const V = sayShown('Yes', shown, chip);
    assert.equal(F.lineOf(V).planner_named, '', 'with the chip, from a view older than the naming ask wrote: none');
    refused(q1, V);
    F.sup(['questions']);
    const W = sayShown('Yes', shown, chip);
    assert.equal(F.lineOf(W).planner_named, '', 'stamped with the turn they saw, or after it: still after');
    refused(q1, W);
  });

  await r15('E R3: a planner turn after the view binds none; once the owner saw it, the chip they sent decides, and a dismissed chip binds none', () => {
    const q1 = ask('Delete the legacy price table and its backups?');
    const n1 = preply('Delete the legacy price table and its backups?', [q1]);
    F.sup(['questions']);
    const chip = F.chipIn(planT);
    preply('Separately: can I rename the page to Plans? Just say yes.');
    const U = sayShown('Yes', n1, chip);
    assert.equal(F.lineOf(U).planner_named, '', 'they never saw the second turn');
    refused(q1, U);
    // they saw it, and the compose box still shows q1, the newest naming: dismissed, their Yes answers nothing
    assert.equal(F.chipIn(planT).id, q1);
    const W = F.say(planT, 'Yes', {}, { chip: false });
    assert.equal(F.lineOf(W).planner_named, '', 'the chip dismissed');
    refused(q1, W);
    // sent with it, their Yes answers q1, as the chip they saw said, and the thread shows so
    const V = F.say(planT, 'Yes');
    assert.equal(F.lineOf(V).planner_named, q1);
    // fix 17, fix 18: sent with the chip, "sent while q1 was open" until recorded from it, then "answered q1"; no
    // label at all on a turn sent without one, and "not an answer" nowhere
    const turns = JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns;
    assert.deepEqual([turns.find((x) => x.id === V).answers, turns.find((x) => x.id === V).answered, Object.hasOwn(turns.find((x) => x.id === W), 'answers')], [q1, undefined, false]);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${V}\\)[^:\\n]*, sent while ${q1} was open \\(the supervisor decides if it answers it\\)`));
    assert.doesNotMatch(F.owner(['thread', 'show', planT]), new RegExp(`\\(${W}\\)[^:\\n]*(answer|sent as)`));
    assert.doesNotMatch(F.owner(['thread', 'show', planT]), /not an answer/);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', V]), new RegExp(`answered ${q1}`));
    assert.equal(JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.find((x) => x.id === V).answered, true);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${V}\\)[^:\\n]*, answered ${q1}[,:]`));
  });

  await r15("E R3, nothing named: a planner turn after what the owner saw keeps their words off its only open question", () => {
    // hand-written, so no turn names it: the chip is the planner's only open question
    const q2 = F.handQ({ question: 'Drop the legacy price table?' }, 0);
    F.sup(['questions']);
    const p0 = preply('Working on the grid layout now.');
    F.sup(['questions']);
    // fix 17 (final J J2): no chip from the only open question alone; the card's button gives it
    assert.equal(F.chipIn(planT), null, 'nothing named: no chip');
    const chip = F.qHash(q2);
    const U0 = sayShown('Drop it', p0, chip);
    assert.equal(F.lineOf(U0).planner_named, q2, 'sent with the chip: bound');
    // then a planner turn they never saw ("just say yes"): their words bind to none, never to q2
    preply('Separately: can I rename the page to Plans? Just say yes.');
    const W = sayShown('Yes', p0, chip);
    assert.equal(F.lineOf(W).planner_named, '', 'a planner turn after what they saw');
    refused(q2, W);
  });

  await r15('fix 18 (final L F1): the chip stays until its question is recorded; several turns sent with it, the supervisor records the one that answers', () => {
    const q1 = ask('Show prices with tax?');
    preply('Show prices with tax?', [q1]);
    const U0 = F.say(planT, 'Hmm, let me think', {}, { chip: false });
    assert.equal(F.lineOf(U0).planner_named, '', 'dismissed: not an answer');
    assert.equal(F.chipIn(planT)?.id, q1, 'a dismissed chip is no answer: it stays');
    // L1: the owner asks back first, with the chip showing; the planner answers without naming q1 again
    const U1 = F.say(planT, 'What is the difference for a team of 3?');
    assert.equal(F.lineOf(U1).planner_named, q1);
    assert.equal(F.chipIn(planT)?.id, q1, 'sent once: still there while q1 is open');
    preply('With tax the badge reads $12; without, $10.');
    // their real answer, sent next, binds to q1 too
    const U2 = F.say(planT, 'With tax then');
    assert.equal(F.lineOf(U2).planner_named, q1);
    const label = (U) => JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.find((x) => x.id === U);
    assert.deepEqual([label(U1).answers, label(U2).answers], [q1, q1]);
    assert.match(F.owner(['thread', 'show', planT]), new RegExp(`\\(${U1}\\)[^:\\n]*, sent while ${q1} was open \\(the supervisor decides if it answers it\\)`));
    // the supervisor records q1 from the turn that answers it: no re-ask
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U2]), new RegExp(`answered ${q1}`));
    assert.equal(F.chipIn(planT), null, 'answered: no chip');
    // the answering turn shows "answered", the other bound turn loses its label
    assert.deepEqual([label(U2).answers, label(U2).answered], [q1, true]);
    assert.equal(Object.hasOwn(label(U1), 'answers'), false);
    const text = F.owner(['thread', 'show', planT]);
    assert.match(text, new RegExp(`\\(${U2}\\)[^:\\n]*, answered ${q1}[,:]`));
    assert.doesNotMatch(text, new RegExp(`\\(${U1}\\)[^:\\n]*(answered|sent while)`));
    // L2: an instruction first, then the answer: the instruction recorded from its own bound turn
    const q2 = ask('Monthly or yearly?');
    preply('Monthly or yearly?', [q2]);
    const V1 = F.say(planT, 'Also hold the plan merge until Friday');
    preply('Will do.');
    const V2 = F.say(planT, 'Yearly');
    assert.deepEqual([F.lineOf(V1).planner_named, F.lineOf(V2).planner_named], [q2, q2]);
    assert.match(F.sup(['answer', q2, 'Yearly', '--from-turn', V2]), new RegExp(`answered ${q2}`));
    const ta = F.run(F.old, ['thread', 'ask', planT, '--turn', V1, '--seen-turn', V2, ...CLARIFY('Hold the plan merge until Friday?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    assert.match(F.sup(['answer', ta.out.split('\n')[0], 'Yes', '--from-turn', V1, '--said', 'Also hold the plan merge until Friday']), /answered/);
    assert.deepEqual(unbound(), []);
  });

  await r15('F P-A: once a named question closed, an instruction in the planner\'s thread is recorded as planning.md §5 says', () => {
    const q1 = ask('Delete the legacy price table?');
    preply('Delete the legacy price table?', [q1]);
    F.owner(['answer', q1, 'Yes']);
    const U = F.say(planT, 'Unrelated: hold the plan merge until Friday');
    assert.equal(F.lineOf(U).planner_named, '');
    const ta = F.run(F.old, ['thread', 'ask', planT, '--turn', U, ...CLARIFY('Hold the plan merge until Friday?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    assert.match(F.sup(['answer', qT, 'Yes', '--from-turn', U, '--said', 'Unrelated: hold the plan merge until Friday']), new RegExp(`answered ${qT}`));
    const U2 = F.say(planT, 'And another thing: use the blue theme');
    assert.equal(F.lineOf(U2).planner_named, '');
    const tb = F.run(F.old, ['thread', 'ask', planT, '--turn', U2, ...CLARIFY('Use the blue theme?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(tb.status, 0, tb.err);
    assert.deepEqual(unbound(), []);
  });

  await r15("E F2: metrics flags a whole-turn answer citing a turn written to another question; a clause for a question asked about that turn is an instruction (fix 17)", () => {
    const q1 = ask('Keep the legacy price table?');
    const q2 = ask('Delete the price backups?');
    preply('Keep the legacy price table?', [q1]);
    // (q2 seen by the supervisor's kit before the owner's view: else it may be newer than what they saw)
    F.sup(['questions']);
    const U = F.say(planT, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    F.sup(['answer', q1, 'Yes', '--from-turn', U]);
    assert.deepEqual(unbound(), []);
    // the kit's own answer line, as a template for the hand-written ones (an older kit's, or by hand)
    let tpl = null;
    for (const f of fs.readdirSync(F.logDir)) for (const l of fs.readFileSync(path.join(F.logDir, f), 'utf8').split('\n')) if (l.includes(`"id":"${q1}"`) && l.includes(`"turn":"${U}"`)) tpl = { f, o: JSON.parse(l) };
    assert.ok(tpl, 'the answer line');
    const put = (o) => fs.appendFileSync(path.join(F.logDir, tpl.f), `${JSON.stringify({ ...tpl.o, at: new Date().toISOString(), ...o })}\n`);
    const qT = F.hand('supervisor', { type: 'question', kind: 'clarification', question: 'Switch to Stripe?', context: 'c', options: [], goal: F.goal, default: 'No', deadline: new Date(Date.now() + 86400000).toISOString(), thread: planT, about_turn: U, seen: U }, 0);
    put({ id: qT, said: 'Yes', said_at: [0, 3], answer_seen: U, question_hash: undefined });
    put({ id: q2 });
    const found = unbound();
    assert.ok(found.some((f) => f.subject === q2 && new RegExp(`cites a turn written to ${q1}, not to ${q2}`).test(f.detail ?? f.why ?? JSON.stringify(f))), JSON.stringify(found));
    // fix 17: a bound turn never blocks an instruction, so metrics reads such a clause as answer --said records it
    assert.ok(!found.some((f) => f.subject === qT), JSON.stringify(found));
  });

  await r15('E minor: thread ask stamps the planner turns it sits below', () => {
    const pt = F.hand(P, { type: 'turn', thread: planT, text: 'A note before the ask' }, 0);
    const r = F.run(F.old, ['thread', 'ask', planT, ...CLARIFY('Switch to Stripe?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(r.status, 0, r.err);
    assert.equal(typeof F.seen().t?.[pt], 'string');
  });

  await r15('E minor: question_default_after_hours at 0.25, a planner question whose write waited on the lock is still read', () => {
    F.withWindow(0.25, () => {
      const file = F.lineOf(ask('Warm-up?')).file;
      const lock = `${path.join(F.logDir, file)}.lock`;
      // held by another process for 6 s (withLock waits up to 15 s, and takes a lock only once 10 s old)
      fs.mkdirSync(lock);
      const t0 = Date.now();
      spawn(process.execPath, ['-e', `setTimeout(() => require('fs').rmSync(${JSON.stringify(lock)}, { recursive: true, force: true }), 6000)`], { stdio: 'ignore' });
      try {
        const r = F.pask('Show monthly prices first?');
        const took = Date.now() - t0;
        assert.equal(r.status, 0, r.err);
        assert.ok(took >= 5500, `the ask waited on the lock (${took} ms)`);
        const q = r.out.split('\n')[0];
        const o = F.lineOf(q);
        assert.equal(Date.parse(o.deadline) - Date.parse(o.at), 15 * 60000, `the window counts from the line itself (the ask took ${took} ms)`);
        assert.equal(JSON.parse(F.owner(['questions', '--id', q, '--json']))[0]?.status, 'open');
        const lc = F.run(F.old, ['log-check'], F.SUP);
        assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${q}.*15 minutes after it was asked`));
      } finally {
        // the lock gone before the log is put back (the other process removes it at 6 s)
        for (let i = 0; i < 100 && fs.existsSync(lock); i++) sleep(100);
        fs.rmSync(lock, { recursive: true, force: true });
      }
    });
  });

  await r15("E minor: a planner's turn with a question field is refused: log-check fails it and no reader counts it", () => {
    const q1 = ask('Keep the legacy price table?');
    const pt = F.hand(P, { type: 'turn', thread: planT, text: 'Keep it?', question: q1 }, 0);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${P}-\\d{4}-\\d{2}\\.jsonl:\\d+: a session's turns ask nothing`));
    assert.ok(!JSON.parse(F.owner(['thread', 'show', planT, '--json'])).turns.some((u) => u.id === pt));
  });

  await r15('F minor: log-check writes no first sight', () => {
    const q = ask('Show the annual saving?');
    const before = fs.existsSync(F.seenFile) ? fs.readFileSync(F.seenFile, 'utf8') : null;
    F.run(F.old, ['log-check'], F.SUP);
    assert.equal(fs.existsSync(F.seenFile) ? fs.readFileSync(F.seenFile, 'utf8') : null, before);
    F.sup(['questions']);
    assert.equal(typeof F.seen().q?.[q]?.at, 'string');
  });

  await r15('F minor: a thread closed 30 days gives up its turn stamps; its planner turns keep their place and bind nothing', () => {
    const q = ask('Show a yearly toggle?');
    const T = F.owner(['thread', 'new', '--title', 'toggle', '--subject', item(`question:${q}`), '--', 'Hmm']).split('\n')[0];
    const pt = F.hand(P, { type: 'turn', thread: T, text: 'An old note' }, 0);
    sleep(20);
    F.sup(['thread', 'reply', T, 'A note from the supervisor']);
    assert.equal(typeof F.seen().t?.[pt], 'string');
    const was = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.map((u) => u.id);
    F.owner(['thread', 'resolve', T]);
    // closed 31 days ago
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => (l.includes(`"id":"${T}"`) && l.includes('"status":"resolved"') ? JSON.stringify({ ...JSON.parse(l), at: new Date(Date.now() - 31 * 86400000).toISOString() }) : l)).join('\n'));
    }
    F.sup(['questions']);
    assert.equal(F.seen().t?.[pt], undefined, 'pruned');
    assert.equal(typeof F.seen().tp?.[T], 'string');
    assert.deepEqual(JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns.map((u) => u.id), was, 'the same order');
    F.sup(['questions']);
    assert.equal(F.seen().t?.[pt], undefined, 'never stamped again');
  });
});

// Fix 16 (finals G and H at dc0d9ba9): the operator's design call, bind explicitly, never by inference. The owner's
// write says what it answers (--answering=<qid>:<hash>, the compose box's chip); each probe of G's and H's as run.
test('planner-asks-1 fix 16: the owner\'s write says what it answers', async (t) => {
  const F = fixture('planner-asks-r16');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const records = (q, U, words = 'Yes') => assert.match(F.sup(['answer', q, words, '--from-turn', U]), new RegExp(`answered ${q} \\(from ${U};`));
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const ownerTurns = () => [...new Set(JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).flatMap((x) => x.turns.filter((u) => u.by === 'owner').map((u) => u.id)))];
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  // each case on a log of its own, and the planner's thread resolved after it, so the next starts its own
  const r16 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const preply = (T, words, refs = []) => {
    const base = ['thread', 'reply', T, words, ...refs.flatMap((q) => ['--refs', `question:${q}`]), '--off-subject', 'naming the question the owner answers here'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    return show(T).turns.filter((u) => u.writer === P).pop().id;
  };

  await r16('G1: a new "Talk to the planner" thread with no chip binds to none, its question read by the kit or not; with the chip it binds', () => {
    const q1 = ask('Delete the legacy price table and its backups?');
    const T = F.start(planRef, 'Yes, go ahead');
    const U = show(T).turns[0].id;
    assert.deepEqual([F.lineOf(U).planner_open?.length, F.lineOf(U).planner_named], [1, ''], 'the snapshot kept, bound to none');
    refused(q1, U);
    F.owner(['thread', 'resolve', T]);
    // G1b: after the supervisor's kit read q1
    F.sup(['questions']);
    const T2 = F.start(planRef, 'Yes, go ahead', {}, { title: 'again' });
    const U2 = show(T2).turns[0].id;
    assert.equal(F.lineOf(U2).planner_named, '');
    refused(q1, U2);
    F.owner(['thread', 'resolve', T2]);
    // the button on q1's card carried it: the chip, and the words answer q1
    const T3 = F.start(planRef, 'Yes, go ahead', {}, { answering: q1, title: 'third' });
    const U3 = show(T3).turns[0].id;
    assert.equal(F.lineOf(U3).planner_named, q1);
    records(q1, U3);
    assert.deepEqual(unbound(), []);
  });

  await r16("G2: a planner's turn naming a question not yet in the log fails log-check, and the owner's words written under it bind to none", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000001-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    let lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, no question in the log`));
    // the owner's view: that turn newest, and no chip (no such question)
    const shown = F.shownIn(T);
    assert.equal(shown, n);
    assert.equal(F.chipIn(T), null);
    sleep(5);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 0);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    refused(qx, U);
    lc = F.run(F.old, ['log-check'], F.SUP);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question whose line \\(.*\\) comes after this turn's`));
  });

  await r16("G2b: a question line backdated before the turn naming it, first seen by the kit after it, fails log-check", () => {
    const T = F.start(planRef, 'How is it going?');
    const qx = `q-20261207-000000002-${P}`;
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Keep the legacy price table?', refs: [`question:${qx}`] }, 0);
    F.sup(['thread', 'show', T]);
    assert.equal(typeof F.seen().t?.[n], 'string', 'the kit saw the turn');
    sleep(20);
    F.handQ({ id: qx, question: 'Delete every price backup now?' }, 60000);
    F.sup(['questions']);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qx}, a question the supervisor's kit first saw \\(.*\\) after it first saw this turn`));
  });

  await r16('G3: a question rewritten in place after the owner\'s view binds nothing: the chip they sent hashes the words they saw', () => {
    const T = F.start(planRef, 'How is it going?');
    const q1 = ask('Keep the legacy price table?');
    const chip = F.chipIn(T);
    assert.equal(chip.id, q1, 'ask named it in the planner\'s thread: the chip');
    const shown = F.shownIn(T);
    const f = path.join(F.logDir, F.lineOf(q1).file);
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('Keep the legacy price table?', 'Delete every price backup now?'));
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'the hash of the words they saw is not the words now');
    refused(q1, U);
    // the chip now shows the new words, with their hash: sent with that, the words are theirs to answer
    assert.notEqual(F.chipIn(T).hash, chip.hash);
  });

  await r16("H P1: Talk to the planner from the question's card, on the planner's open thread: the owner's answer binds at once, no re-ask", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    preply(T, 'Two tiers it is.');
    F.sup(['questions']);
    const before = ownerTurns().length;
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yearly');
    assert.equal(ownerTurns().length, before + 1, 'the owner wrote once');
    assert.deepEqual(unbound(), []);
  });

  await r16("H P1b: two open, no turn naming either: only the card's button gives a chip, and it binds that one", () => {
    // asked while no thread of the planner's was open, so ask named neither
    const qa = ask('Monthly or yearly?');
    const qb = ask('Per seat or flat?');
    F.sup(['questions']);
    const T = F.start(planRef, 'Keep it to two tiers');
    assert.equal(F.chipIn(T), null, 'two open, nothing named: no chip of the server\'s');
    const U = F.say(T, 'Flat', {}, { answering: qb });
    assert.equal(F.lineOf(U).planner_named, qb);
    refused(qa, U);
    records(qb, U, 'Flat');
  });

  await r16('H P4: the planner mentions its Inbox question without --refs; ask named it, so the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    assert.ok(show(T).turns.some((u) => u.writer === P && u.refs.includes(`question:${q1}`)), 'ask named it in the thread');
    preply(T, 'Asked you about tax in the Inbox.');
    const U = F.say(T, 'Yes, inclusive');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Yes, inclusive');
  });

  await r16('H P2: a follow-up exchange without re-naming: the chip stays, and the owner\'s answer binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    preply(T, 'Per seat or flat?', [q1]);
    const Q = F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    assert.equal(F.lineOf(Q).planner_named, '', 'the owner\'s own question, the chip dismissed');
    preply(T, 'Per seat is 3 x $10; flat is $25.');
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('H P3 (control): the planner names it again in its explanation: still binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Per seat or flat?');
    F.say(T, 'What is the difference for a team of 3?', {}, { chip: false });
    preply(T, 'Per seat is 3 x $10; flat is $25. Per seat or flat?', [q1]);
    const U = F.say(T, 'Flat then');
    assert.equal(F.lineOf(U).planner_named, q1);
    records(q1, U, 'Flat');
  });

  await r16('a dismissed chip binds to none, in a new thread and an open one', () => {
    const q1 = ask('Monthly or yearly?');
    const T = F.start(`question:${q1}`, 'Hmm, not sure yet');
    assert.equal(F.lineOf(show(T).turns[0].id).planner_named, '', 'a new card thread started with the chip dismissed');
    // fix 17: the card's own question is no chip by itself; the supervisor's naming there makes it one
    assert.equal(F.chipIn(T), null, "the card's own question alone is no chip");
    F.sup(['thread', 'reply', T, 'From the Inbox: monthly or yearly?', '--refs', `question:${q1}`]);
    assert.equal(F.chipIn(T).id, q1);
    const U = F.say(T, 'Let me think', {}, { chip: false });
    assert.equal(F.lineOf(U).planner_named, '');
    refused(q1, U);
    const V = F.say(T, 'Yearly');
    assert.equal(F.lineOf(V).planner_named, q1);
    records(q1, V, 'Yearly');
  });

  await r16('a stale view with the chip binds to none: a question no turn named, first seen after the shown turn, or in the same pass', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    F.sup(['questions']);
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    sleep(5);
    // a question the planner wrote by hand, no turn naming it, read by the kit after the shown turn
    const qh = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, `--answering=${q1}:${chip.hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '', 'stale: a question came after what they saw');
    refused(q1, U);
    F.sup(['withdraw', qh, '--reason', 'test']);
  });

  await r16("the same pass (G's weak check): a question no turn named, first seen in the same pass as the shown turn, counts as after it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    // ask names q1 in the thread; a hand-written q2 beside it; the kit reads all three in one pass
    const q1 = ask('Monthly or yearly?');
    const q2 = F.handQ({ question: 'Drop the free tier?' }, 0);
    F.sup(['questions']);
    const shown = F.shownIn(T);
    assert.equal(F.seen().t?.[shown], F.seen().q?.[q2]?.at, 'one pass');
    const U = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, '', 'q2 may have come after the view');
    refused(q1, U);
    // a question a shown turn named is no news: q3 and q4, both named by ask, read in one pass
    F.sup(['withdraw', q2, '--reason', 'test']);
    F.sup(['withdraw', q1, '--reason', 'test']);
    const q3 = ask('Per seat or flat?');
    const q4 = ask('Show a yearly saving?');
    F.sup(['questions']);
    assert.equal(F.seen().q?.[q3]?.at, F.seen().q?.[q4]?.at, 'one pass');
    const V = F.say(T, 'Flat');
    assert.equal(F.lineOf(V).planner_named, q4, 'the chip: the newest naming');
    const W = F.say(T, 'Flat', {}, { answering: q3 });
    assert.equal(F.lineOf(W).planner_named, q3);
    records(q3, W, 'Flat');
  });

  await r16('writes with no --answering bind to none; thread say --answering from a terminal binds; a bad value is refused; a non-owner may not send it', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const shown = F.shownIn(T);
    const U = F.owner(['thread', 'say', T, `--shown=${shown}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(U).planner_named, '');
    // thread show prints the chip, and the command that sends it
    const text = F.owner(['thread', 'show', T]);
    const chip = F.chipIn(T);
    assert.match(text, new RegExp(`answering: ${q1} .*--answering=${q1}:${chip.hash}`));
    // fix 17: sent without the chip, no label
    assert.match(text, new RegExp(`\\(${U}\\), routed to [^:,]*:`));
    assert.equal(chip.hash.length, 32, 'the chip hash is 128 bits');
    const V = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly']).split('\n')[0];
    assert.equal(F.lineOf(V).planner_named, q1);
    const bad = F.run(F.old, ['thread', 'say', T, '--answering=nonsense', '--', 'x'], {});
    assert.notEqual(bad.status, 0);
    assert.match(bad.err, /--answering nonsense: <q-id>:<hash>/);
    const sup = F.run(F.old, ['thread', 'reply', T, 'x', `--answering=${q1}:${chip.hash}`], F.SUP);
    assert.notEqual(sup.status, 0);
    assert.match(sup.err, /--answering goes with the owner's own turn/);
    // another question's id (not about this thread) binds none
    const other = F.sup(CLARIFY('Switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const W = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${other}:${F.qHash(other).hash}`, '--', 'Yes']).split('\n')[0];
    assert.equal(F.lineOf(W).planner_named, '', 'not about this thread');
    // a question closed since the chip was shown binds none
    F.owner(['answer', q1, 'Yearly']);
    const X = F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, `--answering=${q1}:${chip.hash}`, '--', 'Yearly, I said']).split('\n')[0];
    assert.equal(F.lineOf(X).planner_named, '', 'closed');
  });

  await r16('ask names the question in the planner\'s open thread; with none open it writes no turn', () => {
    const q0 = ask('Show a yearly toggle?');
    assert.ok(!JSON.parse(F.owner(['thread', 'list', '--all', '--json'])).some((x) => x.turns.some((u) => u.refs.includes(`question:${q0}`))), 'no thread: no naming');
    const T = F.start(planRef, 'Keep it to two tiers');
    const r = F.pask('Show monthly prices first?');
    assert.equal(r.status, 0, r.err);
    const q1 = r.out.split('\n')[0];
    assert.match(r.out, new RegExp(`named in ${T} \\(u-`));
    const n = show(T).turns.at(-1);
    assert.deepEqual([n.writer, n.refs, n.text], [P, [`question:${q1}`], 'Asked you in the Inbox: Show monthly prices first?']);
    assert.equal(F.chipIn(T).id, q1);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.doesNotMatch(`${lc.out}\n${lc.err}`, /a planner's turn, names/);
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
  await t.test("W2 (review 14, final D F1 P3): a planner's worktree with an older window than main's: its honest line passes log-check, with a warning", () => {
    // (the supervisor's kit first sees it under main's 48 hours, not before)
    const q = inWt(CLARIFY('Cards on file at signup?', ['--goal', F.goal])).split('\n')[0];
    F.withWindow(48, () => {
      F.sup(['questions']);
      const lc = F.run(F.old, ['log-check'], F.SUP);
      assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`);
      assert.match(lc.out, new RegExp(`warn: ${q}: a planner's question gives a deadline .*, a shorter window than the 48 hours`));
      assert.doesNotMatch(`${lc.out}\n${lc.err}`, /sooner than ask gives/);
      assert.equal(mainQ(q)?.status, 'open');
    });
  });
});

// fix 17 (the operator's design call after finals I and J): a bound turn never blocks an instruction; the chip is
// narrow (fix 18: it stays until its question is recorded, no longer one-shot); a planner names only its own questions; every hash this change keeps is 128 bits. Each of
// I's (P1, P2, P3) and J's (J1, J2, J3, J5) probes as a case; the page's chip logic run on its own under node:vm.
test('planner-asks-1 fix 17: instructions beside a bound turn, a narrow chip', async (t) => {
  const F = fixture('planner-asks-r17');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const refused = (q, U, words = 'Yes') => { const r = F.run(F.old, ['answer', q, words, '--from-turn', U], F.SUP); assert.notEqual(r.status, 0, `${q} from ${U}`); return r.err; };
  const records = (q, U, words = 'Yes', more = []) => assert.match(F.sup(['answer', q, words, '--from-turn', U, ...more]), new RegExp(`answered ${q} \\(from ${U}`));
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r17 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  // an instruction in the owner's turn, recorded as planning.md §5 says: a question about the turn, then its clause
  const instruct = (T, U, q, said) => {
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...CLARIFY(q, ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    records(qT, U, 'Yes', ['--said', said]);
    return qT;
  };
  // the owner's send as an older page (or a terminal) makes it: with a chip given outright
  const sendWith = (T, words, chip) => F.owner(['thread', 'say', T, `--shown=${F.shownIn(T)}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];

  await r17("J1 / I P2: the owner answers q1, then gives an instruction their chip still carried: recorded from the turn once q1 is recorded from the other", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const chip = F.chipIn(T);
    assert.equal(chip.id, q1);
    const U1 = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U1).planner_named, q1);
    // the chip still showing (fix 18: it stays while q1 is open): the instruction is bound to q1
    const U2 = sendWith(T, 'Also: hold the plan merge until Friday', chip);
    assert.equal(F.lineOf(U2).planner_named, q1);
    records(q1, U1, 'Yearly');
    // bound or not, an instruction is no answer: recorded from that turn, no re-ask
    instruct(T, U2, 'Hold the plan merge until Friday?', 'Also: hold the plan merge until Friday');
    assert.deepEqual(unbound(), []);
  });

  await r17('fix 17: a clause of a turn recorded as an instruction while the turn also answers q1, in either order; still one answer per turn', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    F.sup(['questions']);
    const U = F.say(T, 'Yearly. Hold the plan merge until Friday.', {}, { answering: q1 });
    assert.equal(F.lineOf(U).planner_named, q1);
    // whole answer first, then the instruction's clause
    records(q1, U, 'Yearly');
    instruct(T, U, 'Hold the plan merge until Friday?', 'Hold the plan merge until Friday.');
    // the turn still answers no second question
    assert.match(refused(q2, U), new RegExp(`that turn already settled ${q1}; one turn settles one question`));
    // the other order: the clause first, then the whole answer
    const q3 = ask('Show a yearly saving?');
    F.sup(['questions']);
    const V = F.say(T, 'Yes, show it. And use the blue theme.', {}, { answering: q3 });
    assert.equal(F.lineOf(V).planner_named, q3);
    instruct(T, V, 'Use the blue theme?', 'And use the blue theme.');
    records(q3, V, 'Yes');
    assert.deepEqual(unbound(), []);
    // an instruction's clause never overlaps another: one span, one thing
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', V, '--off-subject', 'asking about their turn again', ...CLARIFY('Blue, really?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const r = F.run(F.old, ['answer', ta.out.split('\n')[0], 'Yes', '--from-turn', V, '--said', 'And use the blue theme.'], F.SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /overlap what already settled/);
    // lifting a no on a remediation is an answer, never taken from a turn written to another question
    const os = F.run(F.old, ['thread', 'ask', T, '--turn', V, '--owner-said', 'Yes, show it.', ...CLARIFY('Lift it?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.notEqual(os.status, 0);
    // (fix 19: V is spent, q3's answer recorded from it: one decision per turn, and lifting a no is one)
    assert.match(os.err, new RegExp(`--turn ${V}: the owner's turn ${V} is already the source of ${q3}, and one owner turn is the source of at most one decision record`));
  });

  await r17('I P1 / J3: the card\'s button chip spent on one send; a newer naming wins, and the dashboard and thread show agree', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    // Talk to the planner from q1's card: its chip, sent once
    const U1 = F.say(T, 'Yearly', {}, { answering: q1 });
    assert.equal(F.lineOf(U1).planner_named, q1);
    // the planner asks q2; ask names it, so the server's chip, which thread show prints, is q2
    const q2 = ask('Should prices include tax?');
    F.sup(['questions']);
    assert.equal(F.chipIn(T).id, q2);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`answering: ${q2} `));
    const U2 = F.say(T, 'Yes, inclusive');
    assert.equal(F.lineOf(U2).planner_named, q2);
    records(q2, U2, 'Yes, inclusive');
    records(q1, U1, 'Yearly');
  });

  await r17("J2: Talk to the planner on the plan page, one question open and none named: no chip, so a plain instruction binds nothing and is recorded", () => {
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const T = F.start(planRef, 'Hold the plan merge until Friday');
    assert.equal(F.chipIn(T), null, 'the only open question is no chip');
    const U = show(T).turns[0].id;
    assert.equal(F.lineOf(U).planner_named, '');
    instruct(T, U, 'Hold the plan merge until Friday?', 'Hold the plan merge until Friday');
    const V = F.say(T, 'And the badge blue');
    assert.equal(F.lineOf(V).planner_named, '', 'still no chip');
    refused(q1, V);
  });

  await r17("I P3: a planner names only its own questions: thread reply refuses another's, log-check fails a hand-written one, and it gives no chip", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const qS = F.sup(CLARIFY('Switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    const r = F.run(F.old, ['thread', 'reply', T, 'Should prices include tax?', '--refs', `question:${qS}`], PLANNER);
    assert.notEqual(r.status, 0);
    assert.match(r.err, new RegExp(`--refs question:${qS}: that question isn't one you asked`));
    const n = F.hand(P, { type: 'turn', thread: T, text: 'Should prices include tax?', refs: [`question:${qS}`] }, 0);
    const lc = F.run(F.old, ['log-check'], F.SUP);
    assert.notEqual(lc.status, 0);
    assert.match(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names ${qS}, a question supervisor asked, not this planner`));
    assert.equal(F.chipIn(T), null, 'no chip');
    // sent with the supervisor's question all the same: not about this thread, so bound to none
    const U = sendWith(T, 'Yes', F.qHash(qS));
    assert.equal(F.lineOf(U).planner_named, '');
    // the planner's own naming still does
    F.sup(['withdraw', qS, '--reason', 'test']);
    const q1 = ask('Should prices include tax?');
    assert.equal(F.chipIn(T).id, q1);
  });

  await r17('fix 17: the answering hash is 128 bits; a 64-bit one binds only a question the older kit first saw', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    F.sup(['questions']);
    const v = F.qHash(q1);
    assert.equal(v.answering_hash.length, 32);
    assert.equal(F.chipIn(T).hash, v.answering_hash);
    assert.equal(F.seen().q[q1].hash, v.answering_hash, 'the first sight keeps 128 bits');
    const short = { id: q1, hash: JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].hash };
    assert.equal(short.hash.length, 16);
    const U = sendWith(T, 'Yearly', short);
    assert.equal(F.lineOf(U).planner_named, '', "first seen by this kit: a 64-bit hash binds none");
    assert.ok(F.lineOf(U).planner_open.every((x) => /@[0-9a-f]{32}$/.test(x)), 'the snapshot keeps 128 bits');
    // the older kit's first sight (64 bits): a page read before the upgrade still binds, and the answer is recorded
    const m = F.seen();
    fs.writeFileSync(F.seenFile, JSON.stringify({ ...m, q: { ...m.q, [q1]: { ...m.q[q1], hash: short.hash } } }));
    const V = sendWith(T, 'Yearly', short);
    assert.equal(F.lineOf(V).planner_named, q1);
    records(q1, V, 'Yearly');
  });

  await r17('fix 17 labels (fix 18 words): "sent while q-… was open" under a turn sent with the chip, "answered q-…" once recorded from it, nothing under any other', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Billing period: monthly or yearly?');
    const U = F.say(T, 'Yearly');
    const W = F.say(T, 'Thanks', {}, { chip: false });
    const turn = (id) => show(T).turns.find((x) => x.id === id);
    assert.deepEqual([turn(U).answers, turn(U).answered], [q1, undefined]);
    assert.equal(Object.hasOwn(turn(W), 'answers'), false);
    records(q1, U, 'Yearly');
    assert.equal(turn(U).answered, true);
    const text = F.owner(['thread', 'show', T]);
    assert.match(text, new RegExp(`\\(${U}\\)[^\\n]*, answered ${q1}`));
    assert.doesNotMatch(text, /not an answer|sent while|not linked/);
  });

  // the dashboard's chip (tlChipRaw, tlChip, tlChipMove, tlChipHeld, tlChipBack, tlChipSent, tAnswering), run alone
  // with the page's DATA and TL (pageChip, shared with fix 18's cases)
  await t.test('page: the chip is narrow (J2, J3/I F1, J5, the stale tab); fix 18: it stays after a send', async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32), status = 'open') => ({ id, status, question: `${id}?`, asked_by: P, answering_hash: h, hash: 'b'.repeat(16) });
    const naming = (id, q) => ({ id, by: 'supervisor', refs: [`question:${q}`] });
    const owner = (id) => ({ id, by: 'owner', refs: [] });
    // J2: a new plan-page thread, one open question, no button: no chip
    let c = load([Q('q-1')]);
    c.TL.draft = { subject: { ref: planRef } };
    assert.equal(c.api.tlChip(null), null);
    // the button's chip, then a newer naming wins (J3 / I F1)
    const t = { id: 't-1', subject: { ref: planRef }, turns: [owner('u-1'), naming('u-2', 'q-1')], answering: null };
    c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    assert.equal(c.api.tlChip(t).id, 'q-1');
    t.turns.push(naming('u-3', 'q-2'));
    t.answering = { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-3' };
    assert.equal(c.api.tlChip(t).id, 'q-2', 'the newest naming wins over the button');
    assert.equal(c.TL.chipFor, null);
    // fix 18: sent, the server's chip is held until the server's read shows the turn, then stays while q-2 is open
    const sent = c.api.tlChip(t);
    assert.deepEqual({ ...c.api.tAnswering(sent) }, { answering: `q-2:${'c'.repeat(32)}` });
    c.api.tlChipHeld(t, sent);
    assert.equal(c.api.tlChip(t), null, 'held while in flight');
    c.api.tlChipSent('t-1', sent);
    assert.equal(c.api.tlChip(t), null, 'held until the read shows the turn');
    t.turns.push(owner('u-4'));
    assert.equal(c.api.tlChip(t)?.id, 'q-2', 'still there: q-2 is open');
    // the button's chip is for one send: spent once the server took it
    c = load([Q('q-1')]);
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    const t2 = { id: 't-2', subject: { ref: planRef }, turns: [owner('u-1')], answering: null };
    const b = c.api.tlChip(t2);
    assert.equal(b.id, 'q-1');
    c.api.tlChipHeld(t2, b);
    c.api.tlChipSent('t-2', b);
    t2.turns.push(owner('u-2'));
    assert.equal(c.api.tlChip(t2), null);
    assert.equal(c.TL.chipFor, null);
    // J5: a dismissal on a new thread is kept when it gets its pending id and then its own (for that naming: none)
    c = load([Q('q-1')]);
    c.TL.chipOff.add('new|q-1|');
    c.api.tlChipMove('new', 'pending-1');
    c.api.tlChipMove('pending-1', 't-3');
    c.TL.chipFor = { ref: planRef, id: 'q-1' };
    const t3 = { id: 't-3', subject: { ref: planRef }, turns: [owner('u-1')], answering: null };
    assert.equal(c.api.tlChip(t3), null, 'still dismissed');
    // the stale tab: the hash first shown is kept; the words changed: "changed, re-read", and the send binds none
    c = load([Q('q-1')]);
    const t4 = { id: 't-4', subject: { ref: planRef }, turns: [naming('u-2', 'q-1')], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'Monthly?', naming: 'u-2' } };
    assert.equal(c.api.tlChip(t4).changed, undefined);
    t4.answering = { ...t4.answering, hash: 'd'.repeat(32), question: 'Delete every backup?' };
    const st = c.api.tlChip(t4);
    assert.deepEqual([st.changed, st.hash, st.question], [true, 'a'.repeat(32), 'Monthly?']);
    assert.deepEqual({ ...c.api.tAnswering(st) }, {});
  });
});

// fix 18 (the operator's design call after finals K and L): the chip stays until its question is recorded (L F1); a
// dismissal is kept per naming (L F2); a turn bound to a planner's question records no second decision (K F1); the
// first-sight file's begin pass places what is open at its own line's time (K F2); a refused send keeps the chip
// (K F3); a send the kit couldn't bind shows "not linked"; a choice between questions named back to back (L).
test('planner-asks-1 fix 18: the chip stays until recorded, no second decision from a bound turn, a fresh run dir', async (t) => {
  const F = fixture('planner-asks-r18');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const planRef = `planner:${FEAT}`;
  const unbound = () => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === 'thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r18 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const sendWith = (T, words, chip, shown = F.shownIn(T)) => F.owner(['thread', 'say', T, `--shown=${shown}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
  // a log line rewritten in place (its first line of that op), as a hand edit or an older kit would leave it
  const editLine = (id, op, patch) => {
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      let done = false;
      const ls = fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
      if (done) { fs.writeFileSync(p, ls.join('\n')); return; }
    }
    assert.fail(`no ${op} line of ${id}`);
  };

  // first, while nothing of a planner's has been stamped: the first-sight file is begun here
  await r18("K F2 (K4): a fresh run dir, and one reset: the begin pass places an open question at its line's time, so log-check passes an honest planner's ask", () => {
    assert.equal(fs.existsSync(F.seenFile), false, 'no first-sight file yet');
    const T = F.start(planRef, 'Keep it to two tiers');
    const q = ask('Monthly or yearly?');
    const n = show(T).turns.find((u) => u.writer === P).id;
    F.sup(['questions']);
    const check = () => { const lc = F.run(F.old, ['log-check'], F.SUP); assert.equal(lc.status, 0, `${lc.out}\n${lc.err}`); assert.doesNotMatch(`${lc.out}\n${lc.err}`, new RegExp(`${n}, a planner's turn, names`)); };
    let m = F.seen();
    assert.equal(m.q[q].at, F.lineOf(q).at, "the question at its line's time");
    assert.ok(m.q[q].at <= m.t[n], 'not after the turn naming it');
    check();
    // its default still waits the whole window from now, never from a time the planner wrote
    const due = Date.parse(JSON.parse(F.sup(['questions', '--json'])).find((x) => x.id === q).deadline);
    assert.equal(m.q[q].wait_from, m.since);
    assert.equal(due, Date.parse(m.since) + m.q[q].wait, 'the deadline counts from the begin pass');
    assert.notEqual(F.run(F.old, ['answer', q, '--defaulted'], F.SUP).status, 0);
    // a run directory reset (the file lost): begun again, the same
    fs.rmSync(F.seenFile);
    F.sup(['questions']);
    m = F.seen();
    assert.equal(m.q[q].at, F.lineOf(q).at);
    check();
  });

  await r18('K F1 (K1, K1b): on a turn bound to a planner question, thread ask --turn records only a plain instruction; --said refuses --autonomy and --rule; metrics flags a decision found in the log', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U = F.say(T, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    const probes = [
      ['K1: a one-way door', ['--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'], /--kind one-way-door/],
      ['K1b: an owner-only class', ['--kind', 'owner-decision', '--class', 'new-dependency', '--question', 'Add stripe-node?', '--recommendation', 'Yes'], /--kind owner-decision/],
      ['the default kind', ['--question', 'Raise prices?'], /--kind owner-decision/],
      ['a clarification with a class', ['--kind', 'clarification', '--class', 'new-dependency', '--question', 'Add stripe-node?', '--default', 'no', '--recommendation', 'no'], /--class/],
      ['a choice that approves', ['--kind', 'clarification', '--question', 'Ship it?', '--choices', JSON.stringify([{ label: 'Yes', approves: ['merge'] }, { label: 'No' }])], /a choice that approves/],
      ['an owner-only reason', ['--kind', 'clarification', '--question', 'Ship it?', '--reasons', 'owner-only'], /owner-only reason/],
    ];
    for (const [what, args, re] of probes) {
      const r = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...args], F.SUP);
      assert.notEqual(r.status, 0, what);
      assert.match(r.err, new RegExp(`--turn ${U}: a question about it records only their plain instruction \\(--kind clarification, no --class, nothing it approves\\) while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}`), what);
      assert.match(r.err, re, what);
    }
    // a plain instruction still is recorded, but never with an autonomy direction or a standing rule
    const ta = F.run(F.old, ['thread', 'ask', T, '--turn', U, ...CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1)], F.SUP);
    assert.equal(ta.status, 0, ta.err);
    const qT = ta.out.split('\n')[0];
    for (const [flag, more] of [['--rule', ['--rule', 'Always show prices with tax']], ['--autonomy', ['--autonomy', '2']]]) {
      const r = F.run(F.old, ['answer', qT, 'Yes', '--from-turn', U, '--said', 'Yes', ...more], F.SUP);
      assert.notEqual(r.status, 0, flag);
      assert.match(r.err, new RegExp(`a clause of it records only their plain instruction while ${q1} is open: .*never a decision \\(${flag}\\) while ${q1} is open`), flag);
    }
    assert.match(F.sup(['answer', qT, 'Yes', '--from-turn', U, '--said', 'Yes']), new RegExp(`answered ${qT}`));
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U]), new RegExp(`answered ${q1}`));
    assert.deepEqual(unbound(), []);
    // found in a log (a hand edit, an older kit): a standing rule beside the clause, and a one-way door asked about the turn
    editLine(qT, 'set', { standing_rule: 'Always show prices with tax' });
    let f = unbound();
    // (fix 19: and q1's whole answer, recorded after it, is then a second decision from the turn)
    assert.deepEqual(f.map((x) => x.subject), [qT, q1], JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`settles a decision from a turn kept for ${q1}, still open then \\(a standing rule\\)`));
    assert.match(f[1].detail, new RegExp(`is a second decision from one owner turn \\(it was already the source of ${qT}\\)`));
    editLine(qT, 'set', { standing_rule: undefined });
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    assert.equal(F.lineOf(U0).planner_named, '');
    const od = F.run(F.old, ['thread', 'ask', T, '--turn', U0, '--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'], F.SUP);
    assert.equal(od.status, 0, `a turn bound to none takes any question, as on main: ${od.err}`);
    assert.deepEqual(unbound(), []);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U });
    f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(JSON.stringify(f[0]), new RegExp(`is asked about ${U} as a decision: it is a second decision from one owner turn \\(it is a one-way-door question; it was already the source of ${q1}\\)`));
  });

  await r18('fix 18: a send whose chip the kit couldn\'t bind shows "not linked" in thread show and the view; a dismissed send shows nothing', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    const base = ['thread', 'reply', T, 'Working on the grid layout now.', '--off-subject', 'more to come'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    const U = sendWith(T, 'Yearly', chip, shown);
    assert.deepEqual([F.lineOf(U).planner_named, F.lineOf(U).planner_unlinked], ['', q1]);
    assert.equal(show(T).turns.find((x) => x.id === U).unlinked, q1);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U}\\)[^:\\n]*, not linked: the question changed or a newer turn arrived \\(${q1}\\)`));
    const W = F.say(T, 'Thanks', {}, { chip: false });
    assert.equal(F.lineOf(W).planner_unlinked, undefined);
    assert.doesNotMatch(F.owner(['thread', 'show', T]), new RegExp(`\\(${W}\\)[^:\\n]*not linked`));
  });

  await r18('L (two questions back to back): the chip offers each open question named since the owner\'s last turn, the newest by default; the one picked binds', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    const c = F.chipIn(T);
    assert.equal(c.id, q2, 'the newest by default');
    assert.deepEqual(c.choices.map((x) => x.id), [q2, q1]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`or answering: ${q1} .*--answering=${q1}:[0-9a-f]{32}`));
    // L3b: the owner answers q1, picking it: their words bind to q1, never q2
    const U = sendWith(T, 'Yearly', c.choices[1]);
    assert.equal(F.lineOf(U).planner_named, q1);
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U]), new RegExp(`answered ${q1}`));
    const r = F.run(F.old, ['answer', q2, 'Yearly', '--from-turn', U], F.SUP);
    assert.notEqual(r.status, 0);
    // q2 still the chip; nothing named since their turn: no choice
    const c2 = F.chipIn(T);
    assert.deepEqual([c2.id, c2.choices], [q2, undefined]);
  });

  await t.test('page (L F2): a dismissal is kept for its naming; a newer naming of the question brings the chip back; the pick between questions named back to back', async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    const t1 = { id: 't-1', subject: { ref: planRef }, turns: [{ id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } };
    const raw = c.api.tlChipRaw(t1);
    // the × as the page's handler keys it: thread, question, naming
    c.TL.chipOff.add(`t-1|${raw.id}|${raw.naming}`);
    assert.equal(c.api.tlChip(t1), null, 'dismissed');
    // H P2: a follow-up of the owner's and the planner's reply: the same naming, still dismissed
    t1.turns.push({ id: 'u-3', by: 'owner', refs: [] }, { id: 'u-4', by: 'supervisor', writer: P, refs: [] });
    assert.equal(c.api.tlChip(t1), null);
    // H P3: named again: back
    t1.turns.push({ id: 'u-5', by: 'supervisor', writer: P, refs: ['question:q-1'] });
    t1.answering = { ...t1.answering, naming: 'u-5' };
    assert.equal(c.api.tlChip(t1)?.id, 'q-1', 'a newer naming brings it back');
    // two named back to back: the newest by default, the pick sent
    const t2 = { id: 't-2', subject: { ref: planRef }, turns: [], answering: { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7', choices: [{ id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7' }, { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-6' }] } };
    const d = c.api.tlChip(t2);
    assert.deepEqual([d.id, d.choices.map((x) => x.id)], ['q-2', ['q-2', 'q-1']]);
    c.TL.chipPick.set(d.pickKey, 'q-1');
    assert.deepEqual({ ...c.api.tAnswering(c.api.tlChip(t2)) }, { answering: `q-1:${'a'.repeat(32)}` });
  });

  // tlSend itself, cut out of index.html with the chip functions, its page helpers stubbed: press is the test's,
  // which runs the send's build and apply, then the server's answer (onOk) or a refusal (undo, as press runs it
  // on a refusal or a network error)
  await t.test('page (K F3): tlSend sends the chip, holds it in flight, gives it back with the words on a refusal, and spends the button\'s only once the server took it; a changed chip is never spent', async () => {
    const vm = await import('node:vm');
    const src = fs.readFileSync(DASH, 'utf8');
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const page = (threads, open) => {
      const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: open ?? 'new' }, hidden: false } };
      const presses = [];
      const ctx = vm.createContext({
        DATA: { questions: [Q('q-1')] }, TL: { ...freshTL(), threads, open, pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
        tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
        tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
        tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
        tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
      });
      vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend, tlChip };`, ctx);
      return { ctx, els, presses, send: (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); return presses.at(-1); } };
    };
    const planT = (turns) => ({ id: 't-1', subject: { ref: planRef }, status: 'open', turns, answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } });
    // an open thread, the server's chip: sent with the words, held in flight, back with the words on a refusal
    const t1 = planT([{ id: 'u-1', by: 'owner', refs: [] }, { id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }]);
    let pg = page([t1], 't-1');
    let o = pg.send('Yearly');
    assert.deepEqual([o.build().action, o.build().body.answering, o.build().body.shown], ['thread-say', `q-1:${'a'.repeat(32)}`, 'u-2']);
    o.apply();
    assert.equal(pg.ctx.api.tlChip(t1), null, 'held while the words are on their way');
    o.undo();
    assert.equal(pg.ctx.api.tlChip(t1)?.id, 'q-1', 'refused: the chip is back');
    assert.equal(pg.els['tl-c-text'].value, 'Yearly', 'with the words');
    // resent and taken: held until the server's read shows the turn, then there while q-1 is open
    pg.els['tl-c-text'].value = '';
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, `q-1:${'a'.repeat(32)}`, 'the chip given back is sent');
    o.apply();
    o.onOk({ out: 't-1\nsent to the planner for pricing' });
    assert.equal(pg.ctx.api.tlChip(t1), null);
    t1.turns.push({ id: 'u-3', by: 'owner', refs: [] });
    assert.equal(pg.ctx.api.tlChip(t1)?.id, 'q-1');
    // a new thread from the card's Talk to the planner: the button's chip, back on a refusal, spent once taken
    pg = page([], null);
    pg.ctx.TL.draft = { subject: { kind: 'item', ref: planRef }, title: 'Planning pricing' };
    pg.ctx.TL.chipFor = { ref: planRef, id: 'q-1' };
    o = pg.send('Yearly');
    assert.deepEqual([o.build().action, o.build().body.answering], ['thread-new', `q-1:${'a'.repeat(32)}`]);
    o.apply();
    assert.equal(pg.ctx.TL.open, 'pending-1');
    o.undo();
    assert.equal(pg.ctx.TL.open, null);
    assert.equal(pg.ctx.api.tlChip(null)?.id, 'q-1', 'refused: the button\'s chip is back');
    assert.deepEqual([pg.ctx.TL.chipFor?.id, pg.els['tl-c-text'].value], ['q-1', 'Yearly']);
    pg.els['tl-c-text'].value = '';
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, `q-1:${'a'.repeat(32)}`);
    o.apply();
    o.onOk({ out: 't-9\nsent to the planner for pricing' });
    assert.equal(pg.ctx.TL.chipFor, null, 'taken: the button\'s chip is spent');
    assert.ok(pg.ctx.TL.chipHold.has('t-9'), 'held under the new id until the read shows the turn');
    // a changed chip sends nothing, and isn't spent
    const t2 = planT([{ id: 'u-2', by: 'supervisor', refs: ['question:q-1'] }]);
    pg = page([t2], 't-1');
    pg.ctx.TL.chipSeen.set('t-1|q-1', { hash: 'd'.repeat(32), question: 'Monthly?' });
    pg.ctx.TL.chipFor = { ref: planRef, id: 'q-1', naming: 'u-2' };
    pg.ctx.DATA.questions = [Q('q-1')];
    o = pg.send('Yearly');
    assert.equal(o.build().body.answering, undefined, 'changed: no chip sent');
    o.apply();
    o.onOk({ out: 't-1\n' });
    assert.equal(pg.ctx.TL.chipFor?.id, 'q-1', 'nothing sent, nothing spent');
  });
});

test('planner-asks-1 fix 19: a chip is a reservation, not a label for life', async (t) => {
  const F = fixture('planner-asks-r19');
  t.after(() => F.done());
  const ask = (q) => { const r = F.pask(q); assert.equal(r.status, 0, r.err); return r.out.split('\n')[0]; };
  const show = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json']));
  const turnOf = (T, U) => show(T).turns.find((x) => x.id === U);
  const planRef = `planner:${FEAT}`;
  const findings = (kind) => JSON.parse(F.owner(['metrics', '--json'])).findings.filter((f) => f.kind === kind);
  const unbound = () => findings('thread-answer-unbound');
  const withdrawAll = () => { for (const q of JSON.parse(F.sup(['questions', '--json'])).filter((x) => x.status === 'open')) F.sup(['withdraw', q.id, '--reason', 'test']); };
  const r19 = async (name, fn) => t.test(name, () => { const snap = F.snapLog(); try { fn(); } finally { F.restoreLog(snap); withdrawAll(); } });
  const sendWith = (T, words, chip, shown = F.shownIn(T)) => F.owner(['thread', 'say', T, `--shown=${shown}`, ...(chip ? [`--answering=${chip.id}:${chip.hash}`] : []), '--', words]).split('\n')[0];
  const fails = (args, re, what = args.join(' ')) => { const r = F.run(F.old, args, F.SUP); assert.notEqual(r.status, 0, what); if (re) assert.match(r.err, re, what); return r.err; };
  const asks = (T, U, more) => F.run(F.old, ['thread', 'ask', T, '--turn', U, ...more], F.SUP);
  const DEP = ['--kind', 'owner-decision', '--class', 'new-dependency', '--question', 'Add stripe-node as a dependency?', '--recommendation', 'Yes'];
  const DOOR = ['--kind', 'one-way-door', '--question', 'Drop the legacy table?', '--recommendation', 'Yes'];
  // a log line rewritten in place (its first line of that op), as a hand edit or an older kit would leave it
  const editLine = (id, op, patch) => {
    for (const f of fs.readdirSync(F.logDir)) {
      const p = path.join(F.logDir, f);
      let done = false;
      const ls = fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (done || !l.includes(`"id":"${id}"`)) return l; const x = JSON.parse(l); if ((x.op ?? 'new') !== op) return l; done = true; return JSON.stringify({ ...x, ...patch }); });
      if (done) { fs.writeFileSync(p, ls.join('\n')); return; }
    }
    assert.fail(`no ${op} line of ${id}`);
  };

  await r19("M F1 (M1): a turn sent with the chip that the kit couldn't bind (planner_unlinked) is kept for that question like a bound one: no decision from it while it is open; once it closes the turn is free, one decision at most", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const chip = F.chipIn(T);
    const shown = F.shownIn(T);
    // an ordinary planner turn after the owner's view: their Yes, sent with the chip, binds none
    const base = ['thread', 'reply', T, 'Still on the grid.', '--off-subject', 'a status update'];
    let r = F.run(F.old, base, PLANNER);
    if (r.status !== 0 && /--anyway/.test(r.err)) r = F.run(F.old, [...base, '--anyway'], PLANNER);
    assert.equal(r.status, 0, r.err);
    const U = sendWith(T, 'Yes', chip, shown);
    assert.deepEqual([F.lineOf(U).planner_named, F.lineOf(U).planner_unlinked], ['', q1]);
    // M1's steps 4 to 6: a one-way door, an owner-only class and the default kind, refused while q1 is open
    for (const [what, args, re] of [['a one-way door', DOOR, /--kind one-way-door/], ['an owner-only class', DEP, /--kind owner-decision/], ['the default kind', ['--question', 'Raise prices?'], /--kind owner-decision/]]) {
      const x = asks(T, U, args);
      assert.notEqual(x.status, 0, what);
      assert.match(x.err, new RegExp(`--turn ${U}: a question about it records only their plain instruction .* while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}, which is still open, so the turn is kept for ${q1}`), what);
      assert.match(x.err, /Record q-\S+ first \(from this turn or another\), or say why this turn answers something else/, what);
      assert.match(x.err, re, what);
    }
    // a plain instruction is recorded; its clause takes no --rule
    const qT = asks(T, U, CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1));
    assert.equal(qT.status, 0, qT.err);
    const qTid = qT.out.split('\n')[0];
    fails(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes', '--rule', 'Always show prices with tax'], new RegExp(`a clause of it records only their plain instruction while ${q1} is open: the owner sent ${U} with the answering chip for ${q1}.*never a decision \\(--rule\\)`));
    assert.deepEqual(unbound(), []);
    // metrics (M1's step 7): a decision hand-written about the unlinked turn, while q1 is open, is flagged
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    const od = asks(T, U0, DOOR);
    assert.equal(od.status, 0, `a turn sent without a chip takes any question, as on main: ${od.err}`);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U });
    let f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`is asked about ${U} as a decision: it settles a decision from a turn kept for ${q1}, still open then \\(it is a one-way-door question\\)`));
    editLine(od.out.split('\n')[0], 'new', { about_turn: U0 });
    assert.deepEqual(unbound(), []);
    // q1 closes: the turn is free, its clause's instruction is still there, so no "not used" label
    F.sup(['withdraw', q1, '--reason', 'test']);
    assert.equal(turnOf(T, U).unlinked, undefined, 'no longer "not linked" once its question closed');
    assert.equal(turnOf(T, U).unused, undefined, 'something is recorded from it');
    const door = asks(T, U, [...DOOR, '--seen-turn', U0]);
    assert.equal(door.status, 0, `free: a decision is taken from it: ${door.err}`);
    // and only one
    fails(['thread', 'ask', T, '--turn', U, ...DEP, '--seen-turn', U0], new RegExp(`--turn ${U}: the owner's turn ${U} is already the source of ${door.out.split('\n')[0]}, and one owner turn is the source of at most one decision record`));
    assert.deepEqual(unbound(), []);
  });

  await r19("N F1 (N2): the stripe-node turn is kept for q1 while q1 is open, and free once q1 is recorded from the other turn; the turn q1 was recorded from is spent; \"not used\" until something is recorded from it", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U1 = F.say(T, 'Yes, include tax');
    const U2 = F.say(T, 'Separately: go ahead and add stripe-node as a dependency');
    assert.deepEqual([F.lineOf(U1).planner_named, F.lineOf(U2).planner_named], [q1, q1], 'both sent with the chip still showing');
    // while q1 is open: record q1 first
    fails(['thread', 'ask', T, '--turn', U2, ...DEP], new RegExp(`kept for ${q1}.*Record ${q1} first`));
    assert.equal(turnOf(T, U2).answers, q1);
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U1]), new RegExp(`answered ${q1}`));
    // released: U2 loses "sent while", and shows "not used" until something is recorded from it
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).unused], [undefined, q1]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U2}\\)[^:\\n]*, not used for ${q1}: it was recorded from another turn or closed`));
    assert.deepEqual([turnOf(T, U1).answers, turnOf(T, U1).answered], [q1, true]);
    const dep = asks(T, U2, [...DEP, '--seen-turn', U2]);
    assert.equal(dep.status, 0, `N2's step 5, free now: ${dep.err}`);
    const qd = dep.out.split('\n')[0];
    assert.match(F.sup(['answer', qd, 'Yes', '--from-turn', U2, '--said', 'Separately: go ahead and add stripe-node as a dependency']), new RegExp(`answered ${qd}`));
    assert.equal(turnOf(T, U2).unused, undefined, 'recorded: no label');
    // one decision per turn: U2 has given its one; U1 is spent on q1's answer
    fails(['thread', 'ask', T, '--turn', U2, ...DOOR, '--seen-turn', U2], new RegExp(`already the source of ${qd}`));
    fails(['thread', 'ask', T, '--turn', U1, ...DOOR, '--seen-turn', U2], new RegExp(`already the source of ${q1}`));
    // a plain instruction is still recorded from the spent turn
    const pl = asks(T, U1, [...CLARIFY('Show tax on invoices too?', ['--goal', F.goal]).slice(1), '--seen-turn', U2, '--off-subject', 'asking about their turn']);
    assert.equal(pl.status, 0, pl.err);
    assert.deepEqual(unbound(), []);
    // metrics: a second decision hand-written about U2 is flagged
    const U0 = F.say(T, 'Drop the legacy table', {}, { chip: false });
    const od = asks(T, U0, [...DOOR, '--seen-turn', U0]);
    assert.equal(od.status, 0, od.err);
    editLine(od.out.split('\n')[0], 'new', { about_turn: U2 });
    const f = unbound();
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.match(f[0].detail, new RegExp(`is a second decision from one owner turn \\(it is a one-way-door question; it was already the source of ${qd}\\)`));
  });

  await r19("N F2 (N1): two questions back to back: the chip offers every open question named in the thread, answering one leaves the other offered; a turn sent to the wrong one is recorded with --rebind, and the owner can take it back", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Monthly or yearly?');
    const q2 = ask('Per seat or flat?');
    // a question of the supervisor's, asked before the owner writes (for --rebind's refusal below)
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    let c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices.map((x) => x.id)], [q2, [q2, q1]]);
    const U1 = F.say(T, 'Per seat');
    assert.equal(F.lineOf(U1).planner_named, q2);
    // N1's step 3: q1 is still offered after the owner's turn
    c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices?.map((x) => x.id)], [q2, [q2, q1]], 'answering one leaves the other offered');
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`or answering: ${q1} .*--answering=${q1}:[0-9a-f]{32}`));
    // the owner sends "Yearly" with the default still on q2: bound to q2
    const U2 = F.say(T, 'Yearly');
    assert.equal(F.lineOf(U2).planner_named, q2);
    // without --rebind: refused, saying how
    fails(['answer', q1, 'Yearly', '--from-turn', U2], new RegExp(`answered ${q2}, not ${q1}.*say why: --rebind`));
    // --rebind's own refusals: not with --said, empty, a turn bound to none, the turn's own question, a question not the planner's
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--said', 'Yearly', '--rebind', 'x'], /--rebind goes with a whole-turn answer/);
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', ' '], /--rebind "<one line>"/);
    fails(['answer', q1, 'Yearly', '--rebind', 'x'], /--rebind goes with --from-turn/, 'the owner');
    const U0 = F.say(T, 'Yearly, I think', {}, { chip: false });
    fails(['answer', q1, 'Yearly', '--from-turn', U0, '--rebind', 'it says yearly'], new RegExp(`--from-turn ${U0} --rebind: ${U0} was bound to no question`));
    fails(['answer', q2, 'Yearly', '--from-turn', U2, '--rebind', 'x'], new RegExp(`${U2} was sent to ${q2} itself`));
    fails(['answer', qS, 'Yearly', '--from-turn', U2, '--rebind', 'x'], new RegExp(`only another question of the planner that asked ${q2} \\(${P}\\) is answered this way`));
    F.sup(['withdraw', qS, '--reason', 'test']);
    // rebound, while q2 is open: q2 stays open, its chip back
    assert.match(F.sup(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly, which is the billing question']), new RegExp(`answered ${q1}`));
    assert.equal(F.lineOf(q1).rebind, 'they wrote yearly, which is the billing question');
    c = F.chipIn(T);
    assert.deepEqual([c.id, c.choices], [q2, undefined], 'q2 still open, its chip back');
    assert.deepEqual([turnOf(T, U2).answers, turnOf(T, U2).answered, turnOf(T, U2).sent_for], [q1, true, q2]);
    assert.match(F.owner(['thread', 'show', T]), new RegExp(`\\(${U2}\\)[^:\\n]*, answered ${q1} \\(sent while answering ${q2}; if it wasn't your answer to ${q1}: answer ${q1} --unrebind\\)`));
    // the rebound turn is spent: it answers q2 no more
    fails(['answer', q2, 'Yearly', '--from-turn', U2], new RegExp(`already settled ${q1}`));
    assert.match(F.sup(['answer', q2, 'Per seat', '--from-turn', U1]), new RegExp(`answered ${q2}`));
    assert.deepEqual(unbound(), []);
    const rb = findings('planner-rebind');
    assert.deepEqual([rb.length, rb[0]?.severity, rb[0]?.subject], [1, 'low', q1], JSON.stringify(rb));
    assert.match(rb[0].detail, new RegExp(`recorded from ${U2}, which the owner sent while answering ${q2}`));
    // metrics: a rebind hand-written onto a turn it can't rebind (one bound to none) is flagged
    const snap = F.snapLog();
    editLine(q1, 'set', { turn: U0, said: 'Yearly, I think' });
    const hand = unbound();
    F.restoreLog(snap);
    assert.ok(hand.some((x) => new RegExp(`rebinds a turn it can't \\(${U0} was bound to no question`).test(x.detail)), JSON.stringify(hand));
    assert.deepEqual(unbound(), []);
    // the owner takes it back: q1 open again, its chip back, the turn shows "not used" for q2 (closed), metrics says so
    fails(['answer', q1, '--unrebind'], /owner commands don't run in an agent session/, 'the supervisor');
    assert.match(F.owner(['answer', q1, '--unrebind']), new RegExp(`${q1} is open again: ${U2} no longer answers it`));
    assert.equal(JSON.parse(F.owner(['questions', '--id', q1, '--json']))[0].status, 'open');
    assert.equal(F.chipIn(T)?.id, q1);
    assert.deepEqual([turnOf(T, U2).answered, turnOf(T, U2).unused], [undefined, q2]);
    assert.deepEqual([findings('planner-rebind').length, findings('planner-rebind-corrected').length, findings('planner-rebind-corrected')[0]?.severity], [0, 1, 'low']);
    assert.match(F.run(F.old, ['answer', q1, '--unrebind'], {}).err, /wasn't recorded with --rebind/, 'taken back once');
    fails(['answer', q1, 'Yearly', '--from-turn', U2, '--rebind', 'they wrote yearly'], new RegExp(`the owner said that turn wasn't their answer to ${q1}`));
    assert.deepEqual(unbound(), []);
  });

  await r19("release: a freed turn answers a question the supervisor named before it, as any turn; a kept one doesn't; one decision per turn on the whole-turn path too", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const qS = F.sup(CLARIFY('Should we switch to Stripe?', ['--goal', F.goal])).split('\n')[0];
    F.sup(['thread', 'reply', T, 'From the Inbox: should we switch to Stripe?', '--refs', `question:${qS}`, '--off-subject', 'the plan waits on this Inbox question']);
    const q1 = ask('Should prices include tax?');
    assert.equal(F.chipIn(T).id, q1);
    const U1 = F.say(T, 'Yes, include tax');
    const U2 = F.say(T, 'And yes to the Stripe switch');
    const U3 = F.say(T, 'Yes, switch to Stripe');
    assert.deepEqual([U1, U2, U3].map((u) => F.lineOf(u).planner_named), [q1, q1, q1]);
    // kept for q1: no other question's answer
    fails(['answer', qS, 'Yes', '--from-turn', U3], new RegExp(`answered ${q1}, not ${qS}`));
    assert.match(F.sup(['answer', q1, 'Yes', '--from-turn', U1]), new RegExp(`answered ${q1}`));
    // free: a decision asked about U2 is its one, so no whole-turn answer from it
    const d = asks(T, U2, [...DOOR, '--seen-turn', U3]);
    assert.equal(d.status, 0, d.err);
    fails(['answer', qS, 'Yes', '--from-turn', U2], new RegExp(`--from-turn ${U2}: the owner's turn ${U2} is already the source of ${d.out.split('\n')[0]}`));
    // and U3, free, answers qS (named before it) as any turn
    assert.match(F.sup(['answer', qS, 'Yes', '--from-turn', U3]), new RegExp(`answered ${qS}`));
    assert.deepEqual(unbound(), []);
  });

  await r19('correct --from-turn: a correction is a decision, so a turn kept for an open question takes none (a hand-written turn: no planner thread is about a decision)', () => {
    const q1 = ask('Should prices include tax?');
    const D = 'd-20261118-000000001-supervisor';
    F.hand('supervisor', { id: D, type: 'decision', class: 'release-scope', what: 'call 1', authority: 'rung', rung: 2 }, 3600000);
    const T = F.owner(['thread', 'new', '--title', 'the call', '--subject', item(`decision:${D}`), '--', 'Hmm']).split('\n')[0];
    const U = F.hand('owner', { type: 'turn', thread: T, text: 'Wrong. Keep it.', planner_named: '', planner_unlinked: q1 }, 0);
    fails(['correct', D, '--from-turn', U, '--said', 'Wrong.'], new RegExp(`--from-turn ${U}: the owner sent ${U} with the answering chip for ${q1}, which is still open.*never a decision \\(correcting ${D}\\)`));
    F.sup(['withdraw', q1, '--reason', 'test']);
    F.sup(['correct', D, '--from-turn', U, '--said', 'Wrong.']);
    assert.equal(F.lineOf(D).corrected?.turn, U);
  });

  await r19("final M's Mu2 and Mu3: secrets, and a one-way-door or owner-only reason, are decisions on a kept turn (thread ask refuses secrets; --said refuses a question line whose reasons say so)", () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const q1 = ask('Should prices include tax?');
    const U = F.say(T, 'Yes');
    assert.equal(F.lineOf(U).planner_named, q1);
    fails(['thread', 'ask', T, '--turn', U, ...CLARIFY('The Stripe key?', ['--goal', F.goal]).slice(1), '--secrets', 'STRIPE_KEY'], /never a decision \(--secrets\)/);
    const qT = asks(T, U, CLARIFY('Include tax everywhere?', ['--goal', F.goal]).slice(1));
    assert.equal(qT.status, 0, qT.err);
    const qTid = qT.out.split('\n')[0];
    for (const reason of ['one-way-door', 'owner-only']) {
      editLine(qTid, 'new', { why_asked: { reasons: [reason] } });
      fails(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes'], /never a decision \(it is asked for a one-way-door or owner-only reason\)/, reason);
    }
    editLine(qTid, 'new', { why_asked: undefined });
    assert.match(F.sup(['answer', qTid, 'Yes', '--from-turn', U, '--said', 'Yes']), new RegExp(`answered ${qTid}`));
  });

  await r19('final N\'s minor: a resend of the same Send (--client) gives back the turn the first wrote, in thread say and thread new', () => {
    const T = F.start(planRef, 'Keep it to two tiers');
    const id = `c-${'1'.repeat(32)}`;
    const a = F.owner(['thread', 'say', T, `--client=${id}`, '--', 'Yearly']).split('\n');
    const n = show(T).turns.length;
    const b = F.owner(['thread', 'say', T, `--client=${id}`, '--', 'Yearly']).split('\n');
    assert.equal(b[0], a[0], 'the same turn');
    assert.match(b[1], new RegExp(`already taken: this Send \\(${id}\\) is ${a[0]}`));
    assert.equal(show(T).turns.length, n, 'no second turn');
    assert.equal(F.lineOf(a[0]).client, id);
    const other = F.owner(['thread', 'say', T, `--client=c-${'2'.repeat(32)}`, '--', 'Yearly']).split('\n')[0];
    assert.notEqual(other, a[0], 'another Send is another turn');
    const id2 = `c-${'3'.repeat(32)}`;
    const t1 = F.owner(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'A new thread']).split('\n')[0];
    const t2 = F.owner(['thread', 'new', '--title', 'one', `--client=${id2}`, '--', 'A new thread']).split('\n');
    assert.equal(t2[0], t1);
    assert.match(t2[1], /already taken/);
    assert.equal(JSON.parse(F.owner(['thread', 'list', '--json'])).filter((x) => x.title === 'one').length, 1);
    for (const bad of ['c-xyz', 'x'.repeat(10)]) assert.match(F.run(F.old, ['thread', 'say', T, `--client=${bad}`, '--', 'x'], {}).err, /--client .*: c- and 16 to 32 hex digits/);
    assert.match(F.run(F.old, ['thread', 'reply', T, 'x', `--client=${id}`, '--off-subject', 'x'], F.SUP).err, /--client goes with the owner's own turn/);
  });

  await t.test("page (final M's minors, N F2): a dismissal is of the question shown, the choice stays answering none until one is picked; each choice shows the words first seen; the Send id is kept for a resend", async () => {
    const vm = await import('node:vm');
    const load = await pageChip(vm);
    const Q = (id, h = 'a'.repeat(32)) => ({ id, status: 'open', question: `${id}?`, asked_by: P, answering_hash: h });
    const c = load([Q('q-1'), Q('q-2', 'c'.repeat(32))]);
    const both = (q1words = 'q-1?', h1 = 'a'.repeat(32)) => ({ id: 't-2', subject: { ref: planRef }, turns: [], answering: { id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7', choices: [{ id: 'q-2', hash: 'c'.repeat(32), question: 'q-2?', naming: 'u-7' }, { id: 'q-1', hash: h1, question: q1words, naming: 'u-6' }] } });
    const t2 = both();
    const d = c.api.tlChip(t2);
    assert.deepEqual([d.id, d.off, d.choices.map((x) => x.id)], ['q-2', undefined, ['q-2', 'q-1']]);
    // × on the default: the choice stays, answering none
    c.TL.chipOff.add(`t-2|q-2|u-7`);
    const off = c.api.tlChip(t2);
    assert.deepEqual([off?.off, off?.choices.map((x) => x.id)], [true, ['q-2', 'q-1']], 'the selector stays reachable');
    assert.deepEqual({ ...c.api.tAnswering(off) }, {}, 'and sends no chip');
    c.TL.chipPick.set(off.pickKey, 'q-1');
    assert.deepEqual({ ...c.api.tAnswering(c.api.tlChip(t2)) }, { answering: `q-1:${'a'.repeat(32)}` }, 'picking another answers it');
    // the words first seen of a choice stay in its option once the planner rewrote them
    const t3 = both('Monthly or yearly, billed how?', 'e'.repeat(32));
    c.TL.chipPick.set(off.pickKey, 'q-2');
    c.TL.chipOff.clear();
    const e = c.api.tlChip(t3);
    assert.equal(e.choices.find((x) => x.id === 'q-1').question, 'q-1?', 'the option shows the words first seen');
    // a chip with one question, dismissed: none, as before
    const c1 = load([Q('q-1')]);
    const t1 = { id: 't-1', subject: { ref: planRef }, turns: [], answering: { id: 'q-1', hash: 'a'.repeat(32), question: 'q-1?', naming: 'u-2' } };
    c1.TL.chipOff.add('t-1|q-1|u-2');
    assert.equal(c1.api.tlChip(t1), null);
  });

  await t.test("page (final N's minor): tlSend sends a Send id; a resend of the same words after a failure carries the same one, a new Send a new one", async () => {
    const vm = await import('node:vm');
    const src = fs.readFileSync(DASH, 'utf8');
    const els = { 'tl-c-text': { value: '' }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: 't-1' }, hidden: false } };
    const presses = [];
    const t1 = { id: 't-1', subject: { ref: planRef }, status: 'open', turns: [{ id: 'u-1', by: 'owner', refs: [] }] };
    const ctx = vm.createContext({
      DATA: { questions: [] }, TL: { ...freshTL(), threads: [t1], open: 't-1', pend: [], seq: 0, typed: {} }, TS: {}, TH: { adopt: null, i: null },
      tlEl: (id) => els[id], sendable: () => ({ files: [] }), tBytes: (x) => String(x).length, T_TURN_MAX: 1e6, T_ENCODED_MAX: 1e6, tTooLong: () => 'too long', filesWords: () => '',
      tPendingTurn: (text, at, files) => ({ id: null, by: 'owner', at, text, refs: [], question: null, pending: true, files: files ?? [] }), tHad: () => 0, tLine: (x) => String(x ?? ''), T_TITLE_MAX: 100,
      tsFrame: () => null, press: (key, o) => presses.push(o), takeAttach: () => null, lsDel() {}, tlDraftKey: (k) => k, tlBytes() {}, qvRef: () => null, headU: () => null, uDrop() {},
      tlRelay() {}, tlDraw() {}, tlDraftSet() {}, putAttach() {}, moveAttach() {}, tlRefresh() {}, tPendId: () => null,
    });
    vm.runInContext(`var tlFresh = 0;${CHIP_PARTS(src)}${dashFn(src, 'tlSend')}\n;globalThis.api = { tlSend };`, ctx);
    const send = (words) => { els['tl-c-text'].value = words; ctx.api.tlSend(); return presses.at(-1); };
    let o = send('Yearly');
    const id1 = o.build().body.client;
    assert.match(id1, /^c-[0-9a-f]{32}$/);
    o.apply();
    o.undo();
    els['tl-c-text'].value = '';
    o = send('Yearly');
    assert.equal(o.build().body.client, id1, 'the same words again: the same Send');
    o.apply();
    o.onOk({ out: 'u-2\n' });
    o = send('Yearly');
    assert.notEqual(o.build().body.client, id1, 'a new Send after one taken');
  });
});
