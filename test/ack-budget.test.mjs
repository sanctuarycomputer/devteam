// The ack budget: a finding set aside ack_budget times (default 3) in its current run is spent. The
// supervisor's next ack is refused, only the owner's passes, and metrics raises it high with
// ack_spent. A move finding's run starts at its move's since; any other's at the first sign of it
// after a gap (ackCount, run on its own under node:vm, as test/next-moves-findings.test.mjs runs
// moveFindings). Fixture projects drive the real CLI.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = cliRead(fs.readFileSync, fs, path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const H = 3600000;
const DAY = 24 * H;
const fixtures = [];
after(() => { for (const F of fixtures) F.done(); });

// A definition's own text from devteam.mjs: a function up to its closing brace, a const to its end
const fnText = (name) => { const i = SRC.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf('\n}\n', i) + 2); };
const constText = (name, end) => { const i = SRC.indexOf(`\nconst ${name} = `); assert.ok(i >= 0, `devteam.mjs defines ${name}`); return SRC.slice(i, SRC.indexOf(end, i) + end.length); };
// ackCount, ackSpent and moveAcked, alone, over the observations given, with ack_budget at budget
function load(observations, budget = 3) {
  const ctx = vm.createContext({ DAY: 864e5, memo: (k, fn) => fn(), logObjects: (type) => (type === 'observation' ? observations : []), moveSetting: (k) => (k === 'ack_budget' ? budget : assert.fail(k)) });
  return vm.runInContext(`${constText('ackIndex', '\n});\n')}${constText('ackSpent', ';\n')}${fnText('ackCount')}${fnText('moveAcked')}\n;({ ackCount, ackSpent, moveAcked })`, ctx);
}
const loadAckCount = (observations) => load(observations).ackCount;
const now = Date.parse('2026-11-20T12:00:00Z');
const at = (ago) => new Date(now - ago).toISOString();
const ack = (subject, ago) => ({ kind: 'finding-ack', subject, source_ref: `metrics:${subject.replace(' ', ':')}`, created_at: at(ago), created_by: 'supervisor' });
const seen = (kind, subject, ago) => ({ kind, subject, detector: 'metrics', source_key: `metrics:${kind}:${subject}`, created_at: at(ago), created_by: 'supervisor' });

test('ack budget: ackCount counts a finding\'s acks in its current run only', async (t) => {
  const x = { kind: 'stale-worker', subject: 'ch-1' };
  await t.test('three daily acks in a row count three', () => {
    const count = loadAckCount([ack('stale-worker ch-1', 50 * H), ack('stale-worker ch-1', 25 * H), ack('stale-worker ch-1', 1 * H)]);
    assert.equal(count(x, [], DAY, now), 3);
  });
  await t.test('a different subject has its own budget', () => {
    const count = loadAckCount([ack('stale-worker ch-1', 50 * H), ack('stale-worker ch-1', 25 * H), ack('stale-worker ch-1', 1 * H), ack('stale-worker ch-2', 2 * H)]);
    assert.equal(count({ kind: 'stale-worker', subject: 'ch-2' }, [], DAY, now), 1);
    assert.equal(count({ kind: 'stale-worker', subject: 'ch-1' }, [], DAY, now), 3);
  });
  await t.test('after the finding went away and came back, the count starts fresh', () => {
    // three acks a week ago, then nothing for days: it came back now
    const old = [ack('stale-worker ch-1', 8 * DAY), ack('stale-worker ch-1', 7 * DAY), ack('stale-worker ch-1', 6 * DAY)];
    assert.equal(loadAckCount(old)(x, [], DAY, now), 0);
    assert.equal(loadAckCount([...old, ack('stale-worker ch-1', 1 * H)])(x, [], DAY, now), 1);
  });
  await t.test('its metrics observations bridge a late re-ack: it never went away', () => {
    // acked, lapsed, seen every day for three days, then acked again: one run
    const obs = [ack('stale-worker ch-1', 6 * DAY), ack('stale-worker ch-1', 5 * DAY), ...[4, 3, 2, 1].map((d) => seen('stale-worker', 'ch-1', d * DAY)), ack('stale-worker ch-1', 1 * H)];
    assert.equal(loadAckCount(obs)(x, [], DAY, now), 3);
  });
  await t.test('a move finding counts from its move\'s since', () => {
    const s = 'ticket:ch-1 build:';
    const moves = [{ subject: 'ticket:ch-1', move: 'build', ref: null, since: at(2 * H) }];
    const count = loadAckCount([ack(`move-stalled ${s}`, 3 * H), ack(`move-stalled ${s}`, 1 * H)]);
    assert.equal(count({ kind: 'move-stalled', subject: s }, moves, DAY, now), 1);
  });
});

test('ack budget: a finding never set aside is never spent, whatever the budget', () => {
  const { ackSpent } = load([]);
  assert.equal(ackSpent(0, 3), false);
  assert.equal(ackSpent(2, 3), false);
  assert.equal(ackSpent(3, 3), true);
  assert.equal(ackSpent(0, 0), false, 'a budget of 0 spends no finding nobody acked');
  assert.equal(ackSpent(1, 0), true, 'a budget of 0 spends one acked once');
});

test('ack budget: an owed move acked through the budget is at rung 2 (moveAcked)', () => {
  const own = 'ticket:ch-1 answer-message:m-1';
  const m = { subject: 'ticket:ch-1', move: 'answer-message', ref: { kind: 'm', id: 'm-1' }, since: at(30 * H), covered_by: [{ kind: 'unanswered-message', subject: 'm-1' }, { kind: 'idle-capacity', subject: '*' }] };
  assert.equal(load([ack(`move-owed ${own}`, 3 * H), ack(`move-owed ${own}`, 2 * H)]).moveAcked(m), false, 'twice is under the budget');
  assert.equal(load([1, 2, 3].map((h) => ack(`move-owed ${own}`, h * H))).moveAcked(m), true, 'its own finding, three times');
  assert.equal(load([1, 2, 3].map((h) => ack('unanswered-message m-1', h * H))).moveAcked(m), true, 'a covering finding on its own subject, three times');
  assert.equal(load([1, 2, 3].map((h) => ack('idle-capacity x', h * H))).moveAcked(m), false, 'a wildcard cover is not the move\'s');
  assert.equal(load([31, 32, 33].map((h) => ack(`move-owed ${own}`, h * H))).moveAcked(m), false, 'acks before the move began');
  assert.equal(load([ack(`move-owed ${own}`, H)], 0).moveAcked(m), true, 'a budget of 0: once');
});

test('ack budget: the supervisor\'s fourth ack is refused, the owner\'s passes, a new run starts fresh', async (t) => {
  // stalled after nine seconds; an ack lapses after about eleven, room for a dozen slow CLI calls
  const F = fleetFixture('ack-budget');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const fails = (args, role) => { const r = run(old, args, role); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "git", "next_move_stall_hours": 0.0025, "finding_ack_hours": 0.003'));
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  const sup = (args) => ok(old, args, SUP);
  const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
  const G = sup(['goal', 'add', '--title', 'Building', '--outcome', 'Building holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', O]).split('\n')[0].trim();
  sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  ok(old, ['goal', 'decide', G, 'approve', '--force']);
  sup(['feature', 'add', 'building', '--json', JSON.stringify({ title: 'Feature building', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'B-S1', text: 'it works', release: 'v1.0.0' }] })]);
  const phase = (id, to) => ok(old, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  for (const id of ['ch-01-one', 'ch-02-two']) {
    sup(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'building', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
    phase(id, 'build');
  }
  sleep(9500);
  const one = 'ticket:ch-01-one build:';
  const two = 'ticket:ch-02-two build:';
  const open = (s) => json(ok(old, ['metrics', '--json'])).findings.find((x) => x.kind === 'move-stalled' && x.subject === s);
  // until its ack has lapsed, however slow the runner
  const back = (s) => { const end = Date.now() + 60000; while (!open(s)) { assert.ok(Date.now() < end, `${s} back within a minute`); sleep(1000); } };
  await t.test('three supervisor acks pass; the fourth is refused, and metrics marks it spent', () => {
    for (let i = 0; i < 3; i++) {
      assert.ok(open(one), `ack ${i + 1}: the finding is open`);
      assert.ok(!open(one).ack_spent, `ack ${i + 1}: not spent yet`);
      sup(['ack', 'move-stalled', one, '--reason', `looked at, ${i + 1}`]);
      assert.ok(!open(one), `ack ${i + 1} sets it aside`);
      back(one);
    }
    const f = open(one);
    assert.ok(f, 'back once the third ack lapsed');
    assert.equal(f.ack_spent, true);
    assert.equal(f.severity, 'high');
    const err = fails(['ack', 'move-stalled', one, '--reason', 'still looking'], SUP);
    assert.match(err, /set aside 3 time\(s\) already \(ack_budget\)/);
    assert.match(err, /ack --owner/);
    assert.match(err, /ticket hold ch-01-one /, 'a ticket\'s finding: its hold');
    assert.ok(open(one), 'still open');
  });
  await t.test('a different subject has its own budget', () => {
    assert.ok(open(two) && !open(two).ack_spent, 'the other ticket\'s finding is not spent');
    sup(['ack', 'move-stalled', two, '--reason', 'its own']);
    assert.ok(!open(two), 'set aside');
  });
  await t.test('wait wakes on a past-budget finding once, not on every call', () => {
    const env = { ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '300' };
    // the fixture's own standing high finding, set aside so only the spent one is open
    for (const x of json(ok(old, ['metrics', '--json'])).findings.filter((f) => f.severity === 'high' && f.subject !== one)) sup(['ack', x.kind, String(x.subject), '--reason', 'the fixture\'s']);
    const w1 = ok(old, ['wait', '--minutes', '1'], env);
    assert.match(w1, /^high findings are open/m);
    assert.ok(w1.includes(`move-stalled ${one}:`), w1);
    // the second call waits: it wakes when the other ticket's ack lapses, or at the end of the minute
    const t0 = Date.now();
    const w2 = ok(old, ['wait', '--minutes', '1'], env);
    assert.ok(!w2.includes(`move-stalled ${one}:`), `not again: ${w2}`);
    assert.doesNotMatch(w2, /^high findings are open/m, w2);
    assert.ok(Date.now() - t0 > 2000, `it waited: ${w2}`);
  });
  await t.test('the owner\'s ack passes', () => {
    ok(old, ['ack', 'move-stalled', one, '--reason', 'the owner says it can wait', '--owner']);
    const m = json(ok(old, ['metrics', '--json']));
    const a = m.acknowledged.find((x) => x.kind === 'move-stalled' && x.subject === one);
    assert.ok(a, 'set aside');
    assert.equal(a.ack.by, 'owner');
  });
  await t.test('after the move goes away and comes back, the count starts fresh', () => {
    phase('ch-01-one', 'verify');
    phase('ch-01-one', 'build');
    sleep(9500);
    // stalled again in a new build run, once the owner's ack has lapsed
    back(one);
    const f = open(one);
    assert.ok(!f.ack_spent, 'not spent');
    sup(['ack', 'move-stalled', one, '--reason', 'a new run']);
    assert.ok(!open(one), 'set aside');
  });
});

test('ack budget: 0 makes every set-aside the owner\'s and raises nothing nobody acked', async (t) => {
  const F = fleetFixture('ack-budget-0');
  fixtures.push(F);
  const { old, ok, g, run } = F;
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "git", "ack_budget": 0'));
  g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  // a running goal with a ticket nobody starts: its own findings, none of them acked
  const sup = (args) => ok(old, args, SUP);
  const O = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from']).split('\n')[0].trim();
  const G = sup(['goal', 'add', '--title', 'Idle', '--outcome', 'Idle holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', O]).split('\n')[0].trim();
  sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
  ok(old, ['goal', 'decide', G, 'approve', '--force']);
  sup(['feature', 'add', 'idle', '--json', JSON.stringify({ title: 'Feature idle', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'I-S1', text: 'it works', release: 'v1.0.0' }] })]);
  sup(['ticket', 'add', 'ch-03-idle', '--json', JSON.stringify({ title: 'Ticket idle', feature: 'idle', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch-03-idle/**'], done_when: ['its check passes in CI'] })]);
  const all = () => json(ok(old, ['metrics', '--json']));
  let target;
  await t.test('no finding is spent or raised to high by the budget alone', () => {
    const m = all();
    assert.ok(m.findings.some((x) => x.severity !== 'high'), `the fixture raises a medium or low finding: ${JSON.stringify(m.findings.map((x) => [x.severity, x.kind]))}`);
    assert.deepEqual(m.findings.filter((x) => x.ack_spent).map((x) => x.kind), []);
    // one no ticket hold ends: a goal's, the fleet's
    target = m.findings.find((x) => x.severity !== 'high' && !/^ticket:|^ch-/.test(String(x.subject)));
    assert.ok(target, `a medium or low finding that isn't a ticket's: ${JSON.stringify(m.findings.map((x) => [x.kind, x.subject]))}`);
  });
  await t.test('the supervisor\'s first ack is refused; the owner\'s passes', () => {
    const r = run(old, ['ack', target.kind, String(target.subject), '--reason', 'r'], SUP);
    assert.notEqual(r.status, 0, r.out);
    assert.match(`${r.err}${r.out}`, /set aside 0 time\(s\) already \(ack_budget\)/);
    assert.doesNotMatch(`${r.err}${r.out}`, /ticket hold/, 'no hold is offered where none covers the finding');
    ok(old, ['ack', target.kind, String(target.subject), '--reason', 'the owner\'s', '--owner']);
    assert.ok(all().acknowledged.some((x) => x.kind === target.kind && x.subject === target.subject), 'set aside');
  });
});
