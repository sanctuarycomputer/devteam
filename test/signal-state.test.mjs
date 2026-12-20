// Salience (kit-1310, salience-settings@1): what each signal key is worth (salienceOf), how its items
// add up and fade, what it is owed and what answers that (signalState), and the commands signals and
// signal explain. Each test is named by its check in the spec. Every check reads the kit's own output
// (signals --json --at <time>) over a log written here with fixed times, so no test reads a clock; the
// two that run writing commands say so. No tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-state.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const F = fleetFixture('signal-state');
after(() => F.done());
const SETTINGS = path.join(F.old, 'docs/devteam/project/settings.md');
const settingsText = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8');
// settings.md with these keys over init's block, landed on main for the calls fn makes, and init's put
// back the same way after: salience applies as main has it, never from the checkout (kit-1707)
const landSettings = (text) => { fs.writeFileSync(SETTINGS, text); F.g(['commit', '-q', '--allow-empty', '-m', 'settings', '--', SETTINGS], F.old); F.g(['push', '-q', 'origin', 'main'], F.old); };
const withSettings = (o, fn) => {
  const block = settingsText.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  landSettings(settingsText.replace(block[1], () => JSON.stringify({ ...JSON.parse(block[1]), ...o }, null, 2)));
  try { return fn(); } finally { landSettings(settingsText); }
};

const T = Date.parse('2026-03-02T12:00:00.000Z'); // noon, so an hour either way is the same UTC day
const HOUR = 3600000, DAY = 24 * HOUR;
const iso = (t) => new Date(t).toISOString();
const two = (x) => Number(x.toFixed(2));
// a log of its own (DEVTEAM_RUN): put writes a line as its writer's file holds it, and state reads the keys
let nth = 0;
function world(name) {
  const run = path.join(F.old, '.runs', name); // a run folder must sit in the kit's home
  const W = {
    run,
    env: { ...SUP, DEVTEAM_RUN: run },
    put(by, type, body, t = T, op = 'new') {
      nth += 1;
      const d = iso(t);
      const letter = { observation: 'o', turn: 'u', thread: 't', act: 'a', decision: 'd', question: 'q', problem: 'p', knowledge: 'k' }[type];
      // the id's clock only keeps ids apart; at is the line's time
      const id = body.id ?? `${letter}-${d.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
      const monthly = ['supervisor', 'owner'].includes(by) || by.startsWith('plan-');
      const file = path.join(run, 'log', `${by}${monthly ? `-${d.slice(0, 7)}` : ''}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, line({ id, type, op, ...(by === 'owner' ? { channel: 'cli' } : {}), ...body, at: d, by }));
      return id;
    },
    note: (by, key, o = {}, t = T) => W.put(by, 'observation', { source: 'worker', subject: 'app', kind: 'note', detail: 'the page looks odd', source_key: key, ...o }, t),
    sensor: (key, o = {}, t = T) => W.put('supervisor', 'observation', { source: 'web', subject: 'sensor:web', kind: 'down', detector: 'sensor', detail: 'web is down', severity: 4, source_key: key, trust: 'production', confirmed: true, ...o }, t),
    finding: (key, o = {}, t = T) => W.put('supervisor', 'observation', { source: 'metrics', subject: 'x', kind: 'slow-gate', detector: 'metrics', detail: 'a gate is slow', severity: 2, source_key: key, ...o }, t),
    all: (t = T, ...flags) => JSON.parse(F.ok(F.old, ['signals', '--json', '--at', iso(t), ...flags], W.env)),
    // every key's entry at a time, those under the bar too
    state: (t = T) => new Map(W.all(t, '--all').signals.map((k) => [k.key, k])),
  };
  return W;
}
const KIT1 = 'kit-101-x', KIT2 = 'kit-102-y', KIT3 = 'kit-103-z';
const TICKET = { title: 'x', feature: 'shop', component: 'web', kind: 'build', size: 'S', risk: 'normal', uncertainty: 'low', serves: ['SHOP-S1'], depends_on: [], touches: ['src/**'], done_when: ['the page works'] };
// the fixture is a log the kit takes whole: nothing in it refused or ignored but what why names
const valid = (W, why = []) => { const said = F.run(F.old, ['log-check'], W.env).out.split('\n').filter((l) => /^(fail|ignored):/.test(l)); assert.deepEqual(said.filter((l) => !why.some((re) => re.test(l))), []); assert.equal(said.length >= why.length, true, 'each refusal named is there'); };

test('salience A1: the design\'s worked numbers', () => {
  const W = world('a1');
  const turn = W.put('owner', 'thread', { title: 'The form', subject: { kind: 'page', view: '#overview', quote: 'The form' } }, T - HOUR);
  W.put('owner', 'turn', { thread: turn, text: 'Make the form one page' });
  W.note('owner', 'ask', { kind: 'ask', source: 'owner' });
  W.note('supervisor', 'relayed', { kind: 'relayed-ask', source: 'supervisor' });
  W.note(KIT1, 'vague');
  for (const by of [KIT1, KIT2]) W.note(by, 'agents', { clarity: 1, stake: 3, urgency: 3 });
  W.note(KIT1, 'joined');
  W.finding('joined');
  W.sensor('marked');
  W.sensor('unmarked', { trust: 'unmarked' });
  W.sensor('stale', { trust: 'stale' }); // marked once, its check changed since
  const s = W.state();
  const got = Object.fromEntries(['ask', `thread:${turn}`, 'relayed', 'vague', 'agents', 'joined', 'marked', 'unmarked', 'stale'].map((k) => [k === `thread:${turn}` ? 'turn' : k, [two(s.get(k)?.s ?? NaN), s.get(k)?.capped]]));
  assert.deepEqual(got, {
    ask: [0.67, false], turn: [0.53, false], relayed: [0.44, true], vague: [0.15, false], agents: [0.44, true], joined: [0.32, false], marked: [0.36, false], unmarked: [0.18, false], stale: [0.18, false],
  });
  // the relayed ask is worth 0.50 by itself: the cap holds it under the bar, not its weight
  assert.equal(two(s.get('relayed').inputs[0].s), 0.5);
  // a set weight is the one read
  assert.equal(withSettings({ salience: { authority: { agent: 0.2 } } }, () => two(W.state().get('vague').s)), 0.06);
});

test('salience A2: who wrote the line decides its class, never what it claims', () => {
  const W = world('a2');
  const thread = W.put('owner', 'thread', { title: 'The form', subject: { kind: 'page', view: '#overview', quote: 'The form' } }, T - HOUR);
  const said = W.put('owner', 'turn', { thread, text: 'Make the form one page' }, T - HOUR);
  W.put('supervisor', 'turn', { thread, text: 'It is one page now' }, T - 1);
  const answered = W.put('supervisor', 'question', { question: 'Which form?', recommendation: 'one page', kind: 'owner-decision' }, T - HOUR);
  W.put('owner', 'question', { id: answered, answer: 'one page' }, T - 1, 'set');
  const claims = { trust: 'production', confirmed: true, severity: 4 };
  const cases = {
    owner: ['owner', 'owner', { source: 'owner' }],
    'owner, severity and all': ['owner', 'owner', { source: 'owner', ...claims }],
    'owner-thread, ref holds': ['supervisor', 'relayed', { source: 'owner-thread', source_ref: said }],
    'owner-chat, ref holds': ['supervisor', 'relayed', { source: 'owner-chat', source_ref: said }],
    'owner-answer, ref holds': ['supervisor', 'relayed', { source: 'owner-answer', source_ref: answered }],
    'owner-thread, ref is no owner record': ['supervisor', 'agent', { source: 'owner-thread', source_ref: 'u-20200101-000000000-owner' }],
    'owner-thread, no ref': ['supervisor', 'agent', { source: 'owner-thread' }],
    'relayed-ask': ['supervisor', 'relayed', { kind: 'relayed-ask', source: 'supervisor' }],
    'a worker\'s relayed-ask': [KIT1, 'agent', { kind: 'relayed-ask' }],
    'a worker claiming owner-thread': [KIT1, 'agent', { source: 'owner-thread', source_ref: said }],
    'the owner\'s follow-up, a bookkeeping kind': ['owner', 'owner', { kind: 'follow-up', source: 'owner' }],
    operator: ['supervisor', 'agent', { source: 'operator' }],
    responder: ['responder', 'agent', { source: 'responder' }],
    planner: ['plan-shop', 'agent', { source: 'planner' }],
    'a worker\'s forged sensor line': [KIT1, 'agent', { kind: 'down', detector: 'sensor', source: 'web', ...claims }],
    'a worker\'s forged finding': [KIT1, 'agent', { kind: 'slow-gate', detector: 'metrics', source: 'metrics', ...claims }],
    'a supervisor\'s note with a sensor\'s trust': ['supervisor', 'agent', { source: 'supervisor', ...claims }],
    sensor: ['supervisor', 'sensor', { kind: 'down', detector: 'sensor', source: 'web', ...claims }],
    check: ['supervisor', 'check', { kind: 'slow-gate', detector: 'metrics', source: 'metrics', severity: 2 }],
    spend: ['supervisor', 'check', { kind: 'cost-hotspot', detector: 'metrics', source: 'metrics', severity: 2 }],
  };
  for (const [k, [by, , o]] of Object.entries(cases)) W.note(by, k, o);
  // housekeeping and the loop's own bookkeeping are no signals, whoever writes them
  const none = {
    'telemetry domain': ['owner', { source: 'owner', domain: 'telemetry' }],
    'a pane reflex': ['supervisor', { kind: 'resent-enter', detector: 'pane', source: 'pane', severity: 4 }],
    'an ack': ['owner', { kind: 'finding-ack', source: 'ack' }],
    'a demoted kind': [KIT1, { kind: 'chatter' }],
    'a goal reading': ['owner', { kind: 'reading', source: 'owner' }],
    'a link': [KIT1, { kind: 'link' }],
    'a worker\'s follow-up': [KIT1, { kind: 'follow-up' }],
  };
  for (const [k, [by, o]] of Object.entries(none)) W.note(by, k, o);
  const s = withSettings({ telemetry_kinds: ['chatter'] }, () => W.state());
  assert.deepEqual(Object.fromEntries(Object.keys(cases).map((k) => [k, s.get(k)?.inputs[0].cls])), Object.fromEntries(Object.entries(cases).map(([k, [, cls]]) => [k, cls])));
  assert.deepEqual(Object.keys(none).filter((k) => s.has(k)), [], 'none of these is scored');
  assert.equal(s.get(`thread:${thread}`).inputs.map((i) => `${i.id} ${i.cls}`).join(), `${said} owner`, 'the owner\'s turn is the thread\'s only item');
  // what a line claims moves no authority: a forged down is worth what any worker's note is
  assert.equal(two(s.get('a worker\'s forged sensor line').s), 0.15);
  // an unconfirmed down counts as severity 3 (0.75), and a value off its range reads as the table's
  W.sensor('unconfirmed', { confirmed: false });
  W.sensor('no severity', { severity: undefined });
  W.note(KIT1, 'off range', { clarity: 9, stake: 40, urgency: -3 });
  W.note(KIT1, 'own values', { clarity: 0.5, stake: 3, urgency: 3 });
  const s2 = W.state();
  assert.deepEqual(['unconfirmed', 'no severity', 'off range', 'own values'].map((k) => two(s2.get(k).s)), [0.3, 0.06, 0.15, 0.25]);
});

test('salience A3: one item per source per UTC day, fading by the half-life; only agents\' notes are capped', () => {
  const W = world('a3');
  // one writer, one day: the highest counts, once
  W.note(KIT1, 'repeats', {}, T - 2 * HOUR);
  const top = W.note(KIT1, 'repeats', { clarity: 1 }, T - HOUR);
  for (let i = 0; i < 5; i++) W.note(KIT1, 'repeats');
  // the same writer either side of midnight UTC, and two writers on one day
  const mid = Date.parse('2026-03-02T00:00:00.000Z');
  W.note(KIT1, 'days', {}, mid - 1);
  W.note(KIT1, 'days', {}, mid);
  for (const by of [KIT1, KIT2]) W.note(by, 'writers');
  // two sensors on one key, one day
  for (const source of ['web', 'api']) W.sensor('sensors', { source, subject: `sensor:${source}` });
  W.sensor('fades');
  const s = W.state();
  assert.deepEqual(s.get('repeats').inputs.map((i) => i.id), [top]);
  assert.equal(two(s.get('repeats').s), 0.25);
  assert.deepEqual(['days', 'writers', 'sensors'].map((k) => s.get(k).inputs.length), [2, 2, 2]);
  assert.equal(two(s.get('writers').s), 0.28); // 1 − 0.85²
  assert.equal(two(s.get('sensors').s), 0.59); // 1 − 0.64²
  // half of it 7 days on, by the setting; a quarter at 14 days
  assert.deepEqual([7, 14].map((d) => Number(W.state(T + d * DAY).get('fades').s.toFixed(3))), [0.18, 0.09]);
  assert.equal(withSettings({ salience: { half_life_days: 14 } }, () => Number(W.state(T + 14 * DAY).get('fades').s.toFixed(3))), 0.18);
  // a line after the time asked about isn't there yet
  assert.equal(W.state(T - 1).has('fades'), false);

  // ten sure notes from the supervisor's agents, and its relayed asks, stay under the bar
  const crowd = (key) => { for (let i = 0; i < 10; i++) W.note(`kit-${i + 110}-a`, key, { clarity: 1, stake: 3, urgency: 3 }); W.note('supervisor', key, { kind: 'relayed-ask' }); };
  for (const k of ['alone', 'with owner', 'with sensor', 'with check']) crowd(k);
  W.note('owner', 'with owner', { source: 'owner' });
  W.sensor('with sensor', { severity: 1 });
  W.finding('with check', { severity: 1 });
  const c = W.state();
  assert.deepEqual([two(c.get('alone').s), c.get('alone').capped, c.get('alone').latch.answer.owed], [0.44, true, false]);
  for (const k of ['with owner', 'with sensor', 'with check']) assert.deepEqual([c.get(k).s > 0.99, c.get(k).capped, c.get(k).latch.answer.owed], [true, false, true], k);
  // the cap follows the act bar
  assert.equal(withSettings({ salience: { act: 0.4 } }, () => two(W.state().get('alone').s)), 0.39);
});

test('salience A6: an owner turn is an item on its thread, and a later reply by its route, or the owner\'s resolve, answers it', () => {
  const W = world('a6');
  // a thread the supervisor started, on a goal: a resolve it writes there by hand is the only kind the fold keeps
  const started = () => W.put('supervisor', 'thread', { title: 'A thread', subject: { kind: 'item', ref: 'goal:g-20260101-000000000-owner' } }, T - HOUR);
  const thread = (subject = { kind: 'page', view: '#overview', quote: 'The form' }) => W.put('owner', 'thread', { title: 'A thread', subject }, T - HOUR);
  // turn: the owner turn's route (routed_to, routed_session), or a function of the thread giving it
  const put = (name, reply, subject, turn = {}) => { const t = subject === 'supervisor' ? started() : thread(subject); W.put('owner', 'turn', { thread: t, text: 'Please fix it', ...(typeof turn === 'function' ? turn(t) : turn) }); reply(t); return [name, t]; };
  const SUP_ROUTE = { routed_to: 'supervisor' }, RESP = { routed_to: 'responder' }, TO = (s) => ({ routed_to: 'session', routed_session: s });
  const say = (by, o = {}, at = T + HOUR) => (t) => W.put(by === 'own session' ? `session-${t}` : by, 'turn', { thread: t, text: 'Done', ...o }, at);
  W.put('supervisor', 'ticket', { ...TICKET, id: KIT1 }, T - 2 * HOUR);
  // the kit's route (answersTurn, as owedIn reads it): routed to the supervisor, only it; to the
  // responder, it or the supervisor; to a session, that session or the supervisor; with no route (an
  // older kit's), any non-owner but a worker or planner. A reply answers once no owner turn is owed.
  const answered = Object.fromEntries([
    put('the supervisor, on a turn routed to it', say('supervisor'), undefined, SUP_ROUTE),
    put('the supervisor, on a turn routed to a session', say('supervisor'), undefined, TO(KIT2)),
    put('the responder, on a turn routed to it', say('responder'), undefined, RESP),
    put('the session its turn went to', say(KIT2), undefined, TO(KIT2)),
    put('its own session', say('own session'), undefined, (t) => TO(`session-${t}`)),
    put('the responder, on an older kit\'s turn', say('responder')),
    put('the owner\'s resolve', (t) => W.put('owner', 'thread', { id: t, status: 'resolved' }, T + HOUR, 'set'), undefined, SUP_ROUTE),
  ]);
  const owed = Object.fromEntries([
    put('no reply', () => {}, undefined, SUP_ROUTE),
    put('a reply before it', say('supervisor', {}, T - 1), undefined, SUP_ROUTE),
    put('the responder, on a turn routed to the supervisor', say('responder'), undefined, SUP_ROUTE),
    put('the responder, on a turn routed to a session', say('responder'), undefined, TO(KIT2)),
    put('a worker it isn\'t routed to', say(KIT3), undefined, TO(KIT2)),
    put('the ticket it is about, on an older kit\'s turn', say(KIT1), { kind: 'item', ref: `ticket:${KIT1}` }),
    put('a reply that leaves an earlier turn owed', (t) => { W.put('owner', 'turn', { thread: t, text: 'And this', ...TO(KIT2) }, T + 1); say(KIT2)(t); }, undefined, SUP_ROUTE),
    put('the supervisor\'s news', say('supervisor', { news: true }), undefined, SUP_ROUTE),
    put('a session notice', say('supervisor', { no_ask: 'a notice' }), undefined, SUP_ROUTE),
    put('the owner again', say('owner', {}, T + 1), undefined, SUP_ROUTE),
    put('a resolve the supervisor wrote', (t) => W.put('supervisor', 'thread', { id: t, status: 'resolved' }, T + HOUR, 'set'), 'supervisor', SUP_ROUTE),
  ]);
  valid(W, [/supervisor may not set thread.status/]);
  const before = W.state(), s = W.state(T + HOUR);
  const latch = (m, t) => { const { explain, answer } = m.get(`thread:${t}`).latch; return [explain.owed, answer.owed]; };
  for (const [name, t] of Object.entries(answered)) { assert.deepEqual(latch(before, t), [true, true], `${name}: owed until then`); assert.deepEqual(latch(s, t), [false, false], `${name} answers it`); }
  for (const [name, t] of Object.entries(owed)) assert.deepEqual(latch(s, t), [true, true], `${name}: still owed`);
  // a reply at the turn's own millisecond answers it (as owedIn has it), whichever log file is read first
  const tie = thread();
  W.put('owner', 'turn', { thread: tie, text: 'Please fix it', ...TO(KIT2) });
  say(KIT2, {}, T)(tie);
  assert.deepEqual(latch(W.state(), tie), [false, false], 'a reply at the same moment answers it');
  assert.equal(JSON.parse(F.ok(F.old, ['thread', 'show', tie, '--json'], W.env)).waiting, 'owner', 'as owedIn has that too');
  // a resolve answers what was owed when it was written, and a turn on a later day is owed from its own
  // time, then answered by its own route alone: the turn the resolve left behind asks for nothing more
  const DAY3 = T + 3 * DAY;
  const reopened = thread(), key = `thread:${reopened}`;
  W.put('owner', 'turn', { thread: reopened, text: 'Please fix it', ...SUP_ROUTE });
  W.put('owner', 'thread', { id: reopened, status: 'resolved' }, T + HOUR, 'set');
  W.put('owner', 'thread', { id: reopened, status: 'open' }, DAY3 - HOUR, 'set');
  W.put('owner', 'turn', { thread: reopened, text: 'It is back', ...RESP }, DAY3);
  say('responder', {}, DAY3 + HOUR)(reopened);
  const back = W.state(DAY3), done = W.state(DAY3 + HOUR);
  assert.deepEqual([latch(W.state(DAY3 - 1), reopened), latch(back, reopened), back.get(key).latch.answer.since], [[false, false], [true, true], iso(DAY3)], 'owed again from the new turn, not from before the resolve');
  assert.deepEqual(latch(done, reopened), [false, false], 'the new turn\'s own route answers it');
  assert.equal(JSON.parse(F.ok(F.old, ['thread', 'show', reopened, '--json'], W.env)).waiting, 'owner', 'as owedIn has it');
  // ruled (d-20261214-002127208): an owner turn the same UTC day as an answered one shares its slot, so
  // the latch isn't owed again; the thread's own reckoning (owedIn: thread show's waiting) still is
  const same = thread();
  W.put('owner', 'turn', { thread: same, text: 'Please fix it', ...SUP_ROUTE });
  say('supervisor')(same);
  W.put('owner', 'turn', { thread: same, text: 'One more thing', ...SUP_ROUTE }, T + 2 * HOUR);
  const closed = thread();
  W.put('owner', 'turn', { thread: closed, text: 'Please fix it', ...SUP_ROUTE });
  W.put('owner', 'thread', { id: closed, status: 'resolved' }, T + HOUR, 'set');
  W.put('owner', 'thread', { id: closed, status: 'open' }, T + 2 * HOUR, 'set');
  W.put('owner', 'turn', { thread: closed, text: 'One more thing', ...SUP_ROUTE }, T + 2 * HOUR);
  const later = W.state(T + 3 * HOUR);
  assert.deepEqual(latch(later, closed), [false, false], 'nor does one the same day as a resolve');
  assert.equal(JSON.parse(F.ok(F.old, ['thread', 'show', closed, '--json'], W.env)).waiting, 'supervisor', 'owedIn still owes that one a reply too');
  assert.deepEqual([later.get(`thread:${same}`).inputs.length, latch(later, same)], [1, [false, false]], 'the same-day turn adds no item and owes nothing on the latch');
  assert.equal(JSON.parse(F.ok(F.old, ['thread', 'show', same, '--json'], W.env)).waiting, 'supervisor', 'owedIn still owes it a reply');
  // and wait still wakes on it (it returns at once here: the fixture's findings are open)
  const woke = F.ok(F.old, ['wait', '--minutes', '1'], { ...W.env, DEVTEAM_TEST_WAIT_CYCLE_MS: '300' });
  for (const [id, what] of [[same, 'a same-day turn after a reply'], [closed, 'one after a resolve']]) assert.ok(woke.includes(`reply-to-owner:${id}:`), `wait still carries ${what}`);
  assert.equal(two(before.get(`thread:${owed['no reply']}`).s), 0.53);
});

test('salience A4: a key over a bar stays owed until a record answers it, S falling or not, and is owed again only for a 0.2 rise', () => {
  const W = world('a4');
  const J = (route) => ({ class: 'signal-judgment', what: 'judged', authority: 'constitution', confidence: 0.8, judgment: { action: 'x', class: 'add-ticket', target: 'y', undoable: true, route, s: 0.67, inputs: [] } });
  const D = (o) => ({ class: 'replan-within-feature', what: 'decided', authority: 'constitution', ...o });
  const problem = { title: 'the form', severity: 2, realized: true, status: 'open' };
  const ask = { question: 'Which?', recommendation: 'one', kind: 'owner-decision' };
  // [what answers it, the record's writer, type and body, given the key and its item's id]: [explanation still owed, answer still owed]
  const cases = {
    'an act naming the key': [[false, false], (k) => ['act', { class: 'add-ticket', what: 'did', signals: [k] }]],
    'an act naming an item': [[false, false], (k, o) => ['act', { class: 'add-ticket', what: 'did', signals: [o] }]],
    'a question': [[false, false], (k) => ['question', { ...ask, signals: [k] }]],
    'a problem': [[false, false], (k) => ['problem', { ...problem, signals: [k] }]],
    'a judgment to wait': [[false, false], (k) => ['decision', { ...J('wait'), signals: [k] }]],
    'a judgment it is covered': [[false, false], (k) => ['decision', { ...J('covered by kit-101-x'), signals: [k] }]],
    'signal explain --no-action': [[false, false], (k) => ['decision', D({ class: 'signal-explain', scope: 'no-action', signals: [k] })]],
    'a judgment to act': [[false, true], (k) => ['decision', { ...J('act'), signals: [k] }]],
    'a judgment to ask': [[false, true], (k) => ['decision', { ...J('ask'), signals: [k] }]],
    'signal explain --reason': [[false, true], (k) => ['decision', D({ class: 'signal-explain', scope: 'reason', signals: [k] })]],
    'signal explain --deferred': [[false, true], (k) => ['decision', D({ class: 'signal-explain', scope: 'deferred', signals: [k] })]],
    'another decision': [[false, true], (k) => ['decision', D({ signals: [k] })]],
    'knowledge it is evidence of': [[false, true], (k, o) => ['knowledge', { kind: 'lesson', statement: 'x', scope: 'project', status: 'candidate', evidence: [o] }]],
    'a ticket made from it': [[false, true], (k, o) => ['ticket', { ...TICKET, id: 'shop-101-from', from: [o] }]],
    'a record about something else': [[true, true], () => ['act', { class: 'add-ticket', what: 'did', signals: ['other'] }]],
    'a decision whose refs alone name it': [[true, true], (k, o) => ['decision', D({ refs: [k, o] })]],
    'a corrected act': [[true, true], (k) => ['act', { class: 'add-ticket', what: 'did', signals: [k] }, { corrected: { reason: 'no' } }]],
    'a corrected decision': [[true, true], (k) => ['decision', D({ class: 'signal-explain', scope: 'no-action', signals: [k] }), { corrected: { reason: 'no' } }]],
    'a decision with authority it doesn\'t have': [[true, true], (k) => ['decision', D({ class: 'one-way-door', signals: [k] })]],
    nothing: [[true, true], null],
  };
  for (const [k, [, rec]] of Object.entries(cases)) {
    const o = W.note('owner', k, { kind: 'ask', source: 'owner' });
    if (!rec) continue;
    const [type, body, set] = rec(k, o);
    const id = W.put('supervisor', type, body, T + HOUR);
    if (set) W.put('owner', type, { id, ...set }, T + 2 * HOUR, 'set');
  }
  // a later from on the ticket takes nothing back: the line that named the item did
  const o2 = W.note('owner', 'a ticket set since', { kind: 'ask', source: 'owner' });
  W.put('supervisor', 'ticket', { ...TICKET, id: 'shop-102-from', from: [o2] }, T + HOUR);
  W.put('supervisor', 'ticket', { id: 'shop-102-from', from: ['o-20200101-000000000-supervisor'] }, T + 2 * HOUR, 'set');
  // a marked down (0.36) is owed an explanation and no answer; a vague note neither
  W.sensor('marked');
  W.note(KIT1, 'vague');
  const owed = (m, k) => [m.get(k).latch.explain.owed, m.get(k).latch.answer.owed];
  valid(W);
  const before = W.state(), s = W.state(T + 3 * HOUR);
  for (const k of Object.keys(cases)) assert.deepEqual(owed(before, k), [true, true], `${k}: owed at first`);
  assert.deepEqual(Object.fromEntries(Object.keys(cases).map((k) => [k, owed(s, k)])), Object.fromEntries(Object.entries(cases).map(([k, [want]]) => [k, want])));
  assert.deepEqual(owed(s, 'a ticket set since'), [false, true]);
  assert.deepEqual([owed(s, 'marked'), owed(s, 'vague')], [[true, false], [false, false]]);
  // S falling releases nothing: 60 days on it is worth nothing and is owed as much
  const late = W.state(T + 60 * DAY);
  assert.deepEqual([late.get('nothing').s < 0.01, owed(late, 'nothing')], [true, [true, true]]);
  assert.ok(W.all(T + 60 * DAY).signals.some((k) => k.key === 'nothing'), 'and signals still lists it');

  // again: answered at 0.53, a source that adds under 0.2 opens nothing, and one that takes it past 0.2 does
  const again = (key, then, at = T + 2 * HOUR) => { W.note('owner', key, { source: 'owner' }); W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [key] }, T + HOUR); then(key, at); return key; };
  const small = again('a small rise', (k, at) => W.sensor(k, {}, at)); // 0.53 → 0.70
  const big = again('a rise', (k, at) => { W.sensor(k, {}, at); W.finding(k, { severity: 4 }, at); }); // → 0.81
  const r = W.state(T + 3 * HOUR);
  assert.deepEqual([two(r.get(small).s), owed(r, small)], [0.7, [false, false]]);
  assert.deepEqual([two(r.get(big).s), owed(r, big), r.get(big).latch.answer.since], [0.81, [true, true], iso(T + 2 * HOUR)]);
  // the level is S at the answer, the design's own, and at that moment the rise is measured from it
  const atAnswer = W.state(T + HOUR);
  assert.equal(r.get(small).latch.answer.level, atAnswer.get(small).s);
  for (const [k, sev, want] of [['just under 0.2', 2, false], ['just over 0.2', 3, true]]) {
    W.note('owner', k, { source: 'owner' });
    W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [k] });
    // on 0.5333, a finding of s lifts S by 0.4667 s: 0.42 gives 0.196, 0.45 gives 0.210
    W.finding(k, { severity: 4, clarity: sev === 2 ? 0.7 : 0.75, stake: 2, urgency: 2 }, T + 1);
    assert.equal(W.state(T + 2).get(k).latch.answer.owed, want, k);
  }
  // the level fades as what it covered does: answered at 0.96, the key is owed again months on
  const loud = 'a loud key';
  for (let i = 0; i < 4; i++) W.note('owner', loud, { source: 'owner' }, T - i * DAY);
  W.sensor(loud, { stake: 3, urgency: 3 });
  W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [loud] }, T + HOUR);
  W.note('owner', loud, { source: 'owner' }, T + 60 * DAY);
  const l1 = W.state(T + 2 * HOUR), l2 = W.state(T + 60 * DAY);
  assert.deepEqual([l1.get(loud).latch.answer.level > 0.8, owed(l1, loud)], [true, [false, false]]);
  assert.deepEqual([two(l2.get(loud).s), owed(l2, loud)], [0.54, [true, true]]);
});

test('salience A7: an incident\'s fingerprints and refs name their signals, on its first line and on one sensor incident --add writes', () => {
  const W = world('a7');
  // the signal a sensor raises on a fingerprint goes by the fingerprint's id
  const raise = (fp, o = {}) => W.sensor(`sensor:${fp}`, { kind: 'exception', detail: 'NoMethodError', stake: 3, urgency: 3, ...o });
  const [FP1, FP2, FP3] = ['web:exception:E1', 'web:exception:E2', 'web:exception:E3'];
  for (const fp of [FP1, FP2, FP3]) raise(fp);
  const o = W.note('owner', 'seen by the owner', { source: 'owner' });
  const body = { title: 'card errors', severity: 4, realized: true, status: 'open' };
  const p = W.put('supervisor', 'problem', { ...body, fingerprints: [FP1, 'web:exception:never-seen'], refs: [o] }, T + HOUR);
  W.put('supervisor', 'problem', { id: p, fingerprints: [FP1, 'web:exception:never-seen', FP2], refs: [o] }, T + 2 * HOUR, 'set');
  // a problem that is no incident names only what its signals do
  const other = W.note('owner', 'in plain refs', { source: 'owner' });
  W.put('supervisor', 'problem', { ...body, refs: [other] }, T + HOUR);
  const owed = (m, k) => [m.get(k).latch.explain.owed, m.get(k).latch.answer.owed];
  valid(W);
  const at = (h) => { const m = W.state(T + h * HOUR); return [FP1, FP2, FP3, 'seen by the owner', 'in plain refs'].map((k) => owed(m, k)[1]); };
  assert.deepEqual([at(0), at(1), at(2)], [[true, true, true, true, true], [false, true, true, false, true], [false, false, true, false, true]]);
  const end = W.state(T + 2 * HOUR);
  // FP1's last answer is the set line, which names it again (kit-1742: the last record that named it, owed or not)
  assert.deepEqual([FP1, FP2].map((k) => [owed(end, k), end.get(k).latch.answer.answered_by, end.get(k).latch.answer.answered_at]), [[[false, false], p, iso(T + 2 * HOUR)], [[false, false], p, iso(T + 2 * HOUR)]]);
  assert.equal(end.has('web:exception:never-seen'), false, 'a fingerprint that is no signal key answers nothing');

  // and as the commands write them (these write at the real time, so the signals are raised just before it)
  const R = world('a7-cli');
  const now = Date.now();
  for (const fp of [FP1, FP2]) R.sensor(`sensor:${fp}`, { kind: 'exception', stake: 3, urgency: 3 }, now - 10 * 60000);
  write(path.join(R.run, 'sensors/web/fingerprints.json'), JSON.stringify({ 'exception:E1': { kind: 'exception' }, 'exception:E2': { kind: 'exception' } }));
  const inc = F.ok(F.old, ['sensor', 'incident', FP1, '--title', 'card errors'], R.env).split(':')[0];
  const one = R.state(now + DAY);
  F.ok(F.old, ['sensor', 'incident', inc, '--add', FP2], R.env);
  const both = R.state(now + DAY);
  assert.deepEqual([one, both].map((m) => [FP1, FP2].map((k) => owed(m, k))), [[[false, false], [true, true]], [[false, false], [false, false]]]);
});

test('salience A5: signals lists the keys over the bar with what they owe, signal explain records a look, and scoring 20,000 notes stays linear', () => {
  const W = world('a5');
  // written just before the real time, since signal explain writes at it
  const now = Date.now() - 10 * 60000;
  const key = 'checkout: slow "form"';
  const first = W.note('owner', key, { kind: 'ask', source: 'owner' }, now);
  W.sensor('marked', {}, now);
  W.note(KIT1, 'vague', {}, now);
  const later = now + HOUR;
  const got = W.all(later);
  assert.deepEqual([got.at, got.orient, got.act], [iso(later), 0.3, 0.45]);
  assert.deepEqual(got.signals.map((k) => [k.key, two(k.s), k.owes, k.deadline]), [[key, 0.66, 'answer', iso(now + HOUR)], ['marked', 0.36, 'explanation', iso(now + DAY)]]);
  assert.deepEqual(got.signals[0].inputs.map((i) => [i.id, i.cls, i.at]), [[first, 'owner', iso(now)]]);
  assert.deepEqual(got.signals[0].latch.answer, { owed: true, since: iso(now) });
  // the same in words: the key quoted, as data
  const text = F.ok(F.old, ['signals', '--at', iso(later)], W.env).split('\n');
  assert.equal(text.length, 2);
  assert.match(text[0], new RegExp(`^0\\.66 .*"checkout: slow \\\\"form\\\\"".*owed an answer by ${iso(now + HOUR)}.*${first} owner 0\\.66`));
  assert.equal(F.ok(F.old, ['signals', '--at', iso(now - DAY)], W.env).trim(), 'no signals over the bar, and none owed');

  // both owed: the deadline is the earlier, the explanation's here, and the words give each its own time
  const B2 = world('a5-both');
  B2.sensor('old and new', {}, T);
  B2.note('owner', 'old and new', { source: 'owner' }, T + 5 * DAY);
  const t5 = T + 5 * DAY + HOUR / 2;
  assert.deepEqual(B2.all(t5).signals.map((k) => [k.owes, k.deadline]), [['answer', iso(T + DAY)]], 'the earlier of the two');
  assert.ok(F.ok(F.old, ['signals', '--at', iso(t5)], B2.env).includes(`owed an answer by ${iso(T + 5 * DAY + HOUR)}, an explanation by ${iso(T + DAY)}`), 'each time is its own');

  // a hand-written line whose fields aren't the kit's shapes hides no other key: a key that is no string,
  // tied at S 0 with a key long faded, and an incident's refs that are no list
  const H = world('a5-odd');
  H.note('owner', 'a live ask', { kind: 'ask', source: 'owner' });
  H.note(KIT1, 'faded', {}, T - 200 * DAY);
  H.note(KIT1, 7, { clarity: 0 });
  H.note(KIT2, { toString: 1 }, { clarity: 0 }); // String() throws on this one
  const listed = F.run(F.old, ['signals', '--json', '--all', '--at', iso(T)], H.env);
  assert.equal(listed.status, 0, `a key that is no string stops nothing: ${listed.err}`);
  assert.deepEqual(JSON.parse(listed.out).signals.map((k) => k.key).sort(), ['7', 'a live ask', 'faded', '{"toString":1}']);
  H.put('supervisor', 'problem', { title: 'x', severity: 4, realized: true, status: 'open', fingerprints: ['web:exception:E1'], refs: 5 });
  const odd = F.run(F.old, ['signals', '--at', iso(T)], H.env);
  assert.equal(odd.status, 0, `refs that are no list stop nothing: ${odd.err}`);
  assert.match(odd.out, /"a live ask" {2}owed an answer/);
  // nor does a field of the wrong type that a reader takes for a word: a mistyped one, or an object no
  // string can be made of
  const C = { toString: 1 };
  const judged = { class: 'signal-judgment', what: 'judged', authority: 'constitution', signals: ['a live ask'], judgment: { route: 'act' } };
  const stopped = Object.entries({
    'a session\'s turn, its thread': (O) => O.put(KIT1, 'turn', { thread: C, text: 'x' }),
    'the owner\'s turn, its thread': (O) => O.put('owner', 'turn', { thread: C, text: 'x' }),
    'a sensor line, its source': (O) => O.sensor('down', { source: C }),
    'a judgment, its route': (O) => O.put('supervisor', 'decision', { ...judged, judgment: { route: C } }),
    'a decision, its class': (O) => O.put('supervisor', 'decision', { ...judged, class: C }),
    'a decision, its approved_by a number': (O) => O.put('supervisor', 'decision', { ...judged, authority: 'owner', approved_by: 7 }),
    'a decision, its approved_by a list': (O) => O.put('supervisor', 'decision', { ...judged, authority: 'owner', approved_by: ['q-1'] }),
    'a note with no key, its kind': (O) => O.note(KIT1, undefined, { kind: C }),
    'a decision, its authority': (O) => O.put('supervisor', 'decision', { ...judged, authority: C }),
  }).filter(([name, write]) => {
    const O = world(`a5-${name.replace(/\W+/g, '-')}`);
    O.note('owner', 'a live ask', { kind: 'ask', source: 'owner' });
    write(O);
    return !F.run(F.old, ['signals', '--at', iso(T)], O.env).out.includes('"a live ask"  owed an answer');
  }).map(([name]) => name);
  assert.deepEqual(stopped, [], 'none of these hides the ask');

  const log = () => fs.readdirSync(path.join(W.run, 'log')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(W.run, 'log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const explain = (...args) => { const said = F.ok(F.old, ['signal', 'explain', ...args], W.env); return [said, log().find((l) => l.id === said.split(':')[0])]; };
  const owed = (k) => { const { explain: e, answer: a } = W.state(later).get(k).latch; return [e.owed, a.owed]; };
  const of = (d) => [d.type, d.class, d.scope, d.signals, d.rationale];
  const [said, d1] = explain(key, '--reason', 'the new form is slow');
  assert.deepEqual(of(d1), ['decision', 'signal-explain', 'reason', [key], 'the new form is slow']);
  assert.match(said, /still owes an answer/);
  assert.deepEqual(owed(key), [false, true]);
  // by an item's id it names the key, and a deferral needs no words
  const [, d2] = explain(first, '--deferred');
  assert.deepEqual(of(d2), ['decision', 'signal-explain', 'deferred', [key], undefined]);
  assert.deepEqual(owed(key), [false, true], 'a deferral leaves the answer owed');
  const [done, d3] = explain(key, '--no-action', 'a one-off');
  assert.deepEqual(of(d3), ['decision', 'signal-explain', 'no-action', [key], 'a one-off']);
  assert.doesNotMatch(done, /still owes/);
  assert.deepEqual(owed(key), [false, false]);
  // refused, with nothing written
  const before = log().length;
  for (const [name, args, re, env = W.env] of [
    ['a key no signal goes by', ['explain', 'nope', '--reason', 'x'], /no signal goes by that key/],
    ['no key', ['explain', '--reason', 'x'], /usage: signal explain/],
    ['none of the three', ['explain', key], /takes one of/],
    ['two of the three', ['explain', key, '--reason', 'x', '--deferred'], /takes one of/],
    ['a reason with no words', ['explain', key, '--reason'], /--reason says why/],
    ['no action with no words', ['explain', key, '--no-action', ' '], /--no-action says why/],
    ['another verb', ['weigh', key], /usage: signal explain/],
    ['a worker', ['explain', key, '--reason', 'x'], /the supervisor does this/, { DEVTEAM_RUN: W.run, DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: KIT1 }],
  ]) {
    const r = F.run(F.old, ['signal', ...args], env);
    assert.notEqual(r.status, 0, `${name} is refused`);
    assert.match(r.err, re, name);
  }
  assert.notEqual(F.run(F.old, ['signals', '--at', 'soon'], W.env).status, 0, '--at takes a time');
  assert.equal(log().length, before, 'a refusal writes nothing');

  // a long history: 20 keys, one note a day each, for 500 and then 1,000 days (20,000 notes). Each note
  // meets only the items of its key still worth a millionth (20 half-lives of 7 days: 141 at most),
  // so scoring takes at most 150 steps a note, counted by the kit, not timed, and twice the history
  // costs twice the steps, never four times (comparing each with all before it is 500 a note at 1,000 days)
  const history = (name, days) => {
    const B = world(name);
    const rows = [];
    for (let d = 0; d < days; d++) for (let k = 0; k < 20; k++) {
      const at = iso(T + d * DAY + k * 1000);
      rows.push(line({ id: `o-${at.slice(0, 10).replace(/-/g, '')}-${String(d * 20 + k).padStart(9, '0')}-${KIT1}`, type: 'observation', op: 'new', source: 'worker', subject: 'app', kind: 'note', detail: 'x', source_key: `k:${k}`, at, by: KIT1 }));
    }
    write(path.join(B.run, 'log', `${KIT1}.jsonl`), rows.join(''));
    return B.all(T + days * DAY, '--all');
  };
  const half = history('a5-half', 500), big = history('a5-big', 1000);
  const N = 20000;
  assert.equal(big.signals.length, 20, 'every key is scored');
  assert.ok(big.ops >= N && big.ops <= 150 * N, `${big.ops} steps for ${N} notes`);
  assert.ok(big.ops <= 2.2 * half.ops, `${big.ops} steps for 1,000 days, ${half.ops} for 500`);
});

test('salience A5: help lists signals and signal explain with their flags', () => {
  const help = F.ok(F.old, ['help']);
  const section = help.slice(help.indexOf('Observe and orient'), help.indexOf('Goals and retros'));
  assert.match(section, /^ {2}signals \[--json\] \[--all\] \[--at <iso>\] /m);
  assert.match(section, /^ {2}signal explain <key\|o-id> --reason "…" \| --no-action "…" \| --deferred \["…"\] /m);
});

// ----- kit-1742: every line of the owner's is owed an answer until something acts on it -----
const FREEZE = `--import=${new URL('./lib/freeze-clock.mjs', import.meta.url).href}`;
const ASK = { kind: 'ask', source: 'owner' };
const ACT = (k) => ({ class: 'add-ticket', what: 'did', signals: [k] });
const latchOf = (m, k) => { const { explain, answer } = m.get(k).latch; return { explain: explain.owed, answer: answer.owed, since: answer.since }; };

// four owner asks on one key, a day apart, the first three acted on an hour later
const fourAsks = (W, key) => { const asks = [0, 1, 2, 3].map((d) => { const t = T + d * DAY; W.note('owner', key, ASK, t); return t; }); for (const t of asks.slice(0, 3)) W.put('supervisor', 'act', ACT(key), t + HOUR); return asks; };
test('salience O1: four default asks on one key a day apart, each acted on an hour later, are each owed an answer', () => {
  const W = world('o1');
  const key = 'shop:checkout';
  const asks = fourAsks(W, key);
  valid(W);
  assert.deepEqual(asks.map((t) => { const l = latchOf(W.state(t + HOUR / 2), key); return [l.answer, l.since]; }), asks.map((t) => [true, iso(t)]), 'owed from each ask');
  assert.deepEqual(asks.slice(0, 3).map((t) => latchOf(W.state(t + 2 * HOUR), key).answer), [false, false, false], 'and answered by each act');
});
test('salience O1: kit-1311 counts the fourth ask as a key owing an answer', () => {
  const W = world('o1-count');
  const asks = fourAsks(W, 'shop:checkout');
  // kit-1311's count: the fourth, unanswered past answer_minutes, is one key owing an answer
  const f = JSON.parse(F.ok(F.old, ['metrics', '--json'], { ...W.env, NODE_OPTIONS: FREEZE, DEVTEAM_TEST_FREEZE_AT: iso(asks[3] + 61 * 60000) })).findings.find((x) => x.kind === 'salient-unanswered');
  assert.match(f?.detail ?? 'none', new RegExp(`^1 signal key owes an answer past answer_minutes \\(60\\), the oldest since ${iso(asks[3])}: "shop:checkout"`));
});

test('salience O1: an owner\'s turns on a thread, a day apart, each replied to, are each owed an answer', () => {
  const W = world('o1-thread');
  const t = W.put('owner', 'thread', { title: 'The form', subject: { kind: 'page', view: '#overview', quote: 'The form' } }, T - HOUR);
  const turns = [0, 1, 2, 3].map((d) => { const at = T + d * DAY; W.put('owner', 'turn', { thread: t, text: 'Make the form one page', routed_to: 'supervisor' }, at); W.put('supervisor', 'turn', { thread: t, text: 'Done' }, at + HOUR); return at; });
  valid(W);
  const key = `thread:${t}`;
  assert.deepEqual(turns.map((at) => { const l = latchOf(W.state(at + HOUR / 2), key); return [l.answer, l.since]; }), turns.map((at) => [true, iso(at)]), 'owed from each turn');
  assert.deepEqual(turns.map((at) => latchOf(W.state(at + 2 * HOUR), key).answer), [false, false, false, false], 'and answered by each reply');
});

test('salience O1: a stronger line of the owner\'s the same day as an answered one is owed too', () => {
  const W = world('o1-stronger');
  const key = 'stronger';
  W.note('owner', key, { source: 'owner' }); // 0.53
  W.put('supervisor', 'act', ACT(key), T + HOUR);
  W.note('owner', key, ASK, T + 2 * HOUR); // 0.67, the same UTC day: it takes the day's slot
  valid(W);
  assert.deepEqual(latchOf(W.state(T + 3 * HOUR), key), { explain: false, answer: true, since: iso(T + 2 * HOUR) });
});

test('salience O2: no line but the owner\'s opens the answer latch without the rise, nor closes it by claiming to answer', () => {
  const W = world('o2');
  // each on a key of its own: the owner's ask, an act an hour on, then a day on a line that claims to be
  // the owner's answer, worth under a 0.2 rise. Only the owner's own line opens the latch
  const claims = {
    'the supervisor, as the owner\'s answer': (k, ask) => W.note('supervisor', k, { source: 'owner-answer', source_ref: ask, kind: 'answer' }, T + DAY),
    'the supervisor, relaying an ask': (k) => W.note('supervisor', k, { kind: 'relayed-ask', source: 'supervisor', clarity: 0.5 }, T + DAY),
    'a worker, as the owner': (k) => W.note(KIT1, k, { source: 'owner', kind: 'ask', answers: k }, T + DAY),
    'a sensor': (k) => W.sensor(k, { severity: 1 }, T + DAY),
    'the owner': (k) => W.note('owner', k, ASK, T + DAY),
  };
  for (const [k, put] of Object.entries(claims)) { const ask = W.note('owner', k, ASK); W.put('supervisor', 'act', ACT(k), T + HOUR); put(k, ask); }
  const s = W.state(T + DAY + HOUR);
  assert.deepEqual(Object.fromEntries(Object.keys(claims).map((k) => [k, latchOf(s, k).answer])), Object.fromEntries(Object.keys(claims).map((k) => [k, k === 'the owner'])));
  // and by the rise rule they still open it: a production down and a severe finding take it 0.2 over
  const key = 'a sensor';
  W.sensor(key, {}, T + DAY + HOUR);
  W.finding(key, { severity: 4 }, T + DAY + HOUR);
  assert.deepEqual(latchOf(W.state(T + DAY + 2 * HOUR), key), { explain: true, answer: true, since: iso(T + DAY + HOUR) }, 'a rise of 0.2 opens it');
  valid(W);
});

test('salience O2: while the owner\'s line is owed, no line from the supervisor, a worker or a sensor closes it, whatever it claims', () => {
  const W = world('o2-close');
  const k2 = 'owed';
  const a2 = W.note('owner', k2, ASK, T + 2 * DAY);
  W.note('supervisor', k2, { source: 'owner-answer', source_ref: a2, kind: 'answer', signals: [k2] }, T + 2 * DAY + 1);
  W.note(KIT1, k2, { kind: 'answer', signals: [k2], answers: k2 }, T + 2 * DAY + 2);
  W.sensor(k2, { kind: 'resolved', severity: 0, signals: [k2] }, T + 2 * DAY + 3);
  valid(W);
  assert.deepEqual(latchOf(W.state(T + 2 * DAY + HOUR), k2), { explain: true, answer: true, since: iso(T + 2 * DAY) }, 'no claim closes it');
});

test('salience O3: an act naming the key closes it; a second ask before the act leaves one latch, dated from the first', () => {
  const W = world('o3');
  const key = 'twice';
  W.note('owner', key, ASK);
  W.note('owner', key, ASK, T + DAY);
  const both = W.state(T + DAY + HOUR / 2);
  assert.deepEqual(latchOf(both, key), { explain: true, answer: true, since: iso(T) }, 'one latch, from the first ask');
  const act = W.put('supervisor', 'act', ACT(key), T + DAY + HOUR);
  const done = W.state(T + DAY + 2 * HOUR).get(key).latch.answer;
  assert.deepEqual([done.owed, done.answered_by], [false, act]);
  W.note('owner', key, ASK, T + 2 * DAY);
  assert.deepEqual(latchOf(W.state(T + 2 * DAY + HOUR / 2), key).since, iso(T + 2 * DAY), 'the next ask opens it again');
});

test('salience O4: a record that named a key while nothing was owed is its last answer', () => {
  const W = world('o4');
  const key = 'quiet';
  W.note(KIT1, key, {}, T - 2 * DAY); // 0.15, under both bars
  const act = W.put('supervisor', 'act', ACT(key), T - 2 * DAY + HOUR);
  W.note('owner', key, ASK);
  const l = W.state(T + HOUR / 2).get(key).latch.answer;
  assert.deepEqual([l.owed, l.since, l.answered_by, l.answered_at], [true, iso(T), act, iso(T - 2 * DAY + HOUR)]);
  // a record from before the key's first line named nothing that was there: no answer
  const k2 = 'named early';
  W.put('supervisor', 'act', ACT(k2), T - HOUR);
  W.note('owner', k2, ASK);
  assert.equal(W.state(T + HOUR / 2).get(k2).latch.answer.answered_by, undefined);
});

test('salience O5: an owner\'s line whose own items rise 0.2 opens the explanation latch as well as the answer\'s', () => {
  const W = world('o5');
  const key = 'risen';
  // two workers' sure notes beside the first ask keep the key's whole S from rising 0.2 on the next:
  // only the owner's own items do, 0.26 on the second day and 0.12 on the third
  W.note('owner', key, ASK);
  for (const by of [KIT1, KIT2]) W.note(by, key, { clarity: 1, stake: 3, urgency: 3 });
  W.put('supervisor', 'act', ACT(key), T + HOUR);
  W.note('owner', key, ASK, T + DAY);
  W.put('supervisor', 'act', ACT(key), T + DAY + HOUR);
  W.note('owner', key, ASK, T + 2 * DAY);
  assert.deepEqual([1, 2].map((d) => latchOf(W.state(T + d * DAY + HOUR / 2), key)), [
    { explain: true, answer: true, since: iso(T + DAY) },
    { explain: false, answer: true, since: iso(T + 2 * DAY) },
  ]);
});

test('salience O6: wait\'s payload takes the last answer and the first line after it from that record', () => {
  // written just before the real time, since wait reads it
  const R = world('o6');
  const now = Date.now();
  const key = 'quiet-wake';
  const old = R.put('supervisor', 'act', { class: 'release-production', what: 'released v1' }, now - 3 * DAY - HOUR);
  R.note(KIT1, key, {}, now - 3 * DAY);
  const act = R.put('supervisor', 'act', ACT(key), now - 3 * DAY + HOUR);
  R.note('owner', key, ASK, now - 10 * 60000);
  const out = F.ok(F.old, ['wait', '--minutes', '1'], { ...R.env, DEVTEAM_TEST_WAIT_CYCLE_MS: '300' }).split('\n');
  const at = out.findIndex((l) => l.startsWith(`  "${key}"  S `));
  assert.ok(at >= 0, out.join('\n'));
  const payload = out.slice(at + 1, out.findIndex((l, n) => n > at && !l.startsWith('    ')));
  assert.equal(payload.find((l) => /answered/.test(l))?.replace(/ at \S+:.*/, ''), `    last answered by ${act}`, payload.join('\n'));
  assert.equal(payload.some((l) => l.includes(old)), false, 'a release before the line the act answered is no suspect');
});

test('salience O7: an owner line under the act bar opens no answer latch, however often the owner wrote', () => {
  const W = world('o7');
  const key = 'faint';
  const FAINT = { source: 'owner', clarity: 0.01 };
  W.note('owner', key, FAINT);
  W.put('supervisor', 'act', ACT(key), T + HOUR);
  W.note('owner', key, FAINT, T + DAY);
  valid(W);
  const s = W.state(T + DAY + HOUR);
  assert.ok(s.get(key).s < 0.45, `S ${s.get(key).s} stays under the act bar`);
  assert.deepEqual([latchOf(W.state(T + HOUR / 2), key).answer, latchOf(s, key).answer], [false, false], 'an owner line under the bar is owed nothing');
});

test('salience O8: a record that closed nothing moves no bar, and keeps the level it found', () => {
  const W = world('o8');
  const key = 'sub-bar';
  W.note(KIT1, key, { clarity: 0.8, stake: 3, urgency: 3 }); // 0.40: over orient, under act
  W.put('supervisor', 'act', ACT(key), T + HOUR); // closes the explanation; the answer latch was owed nothing
  const at1 = W.state(T + HOUR).get(key).s;
  W.note(KIT2, key, { clarity: 0.3 }, T + 90 * 60000); // S up a little, still under act
  const act2 = W.put('supervisor', 'act', ACT(key), T + 100 * 60000); // closes nothing
  W.finding(key, { severity: 1 }, T + 2 * HOUR); // S over act, under what the first act saw + 0.2
  valid(W);
  const m = W.state(T + 3 * HOUR).get(key);
  assert.ok(m.s >= 0.45 && m.s < at1 + 0.2 && W.state(T + 100 * 60000).get(key).s > at1 + 0.005, `S ${at1} at the first act, ${W.state(T + 100 * 60000).get(key).s} at the second, ${m.s} after the finding`);
  const l = m.latch.answer;
  assert.deepEqual([l.owed, l.since, l.answered_by], [true, iso(T + 2 * HOUR), act2], 'owed from the finding: no record that closed nothing raised its bar');
  assert.equal(two(l.level), two(at1), 'level is S at the first record that named it, since none closed the answer latch');
});
