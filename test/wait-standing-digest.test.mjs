// The rung above the supervisor (cause G). wait returns at once only on a high finding no wait has
// woken on in standing_high_hours (run/wait-high, by kind and whole subject), so one left standing stops short-circuiting every
// call; a metrics run that worked prunes the entries of findings no longer open, a failed one keeps
// them, and an entry dated ahead of the clock wakes. A move stalled past twice
// next_move_stall_hours, other than one the owner holds, goes to the owner in one kit-kept Inbox
// question, the stuck-work digest: written by a supervisor's metrics run (never the operator's),
// asked again when its list changes (at most every standing_high_hours; work that moved on and stuck
// again counts as a change, a list that only shrank, past the cap too, doesn't), withdrawn when it
// empties, capped, raising no owner-question-waiting, and shown on the hub's alert while open. Fixture
// projects drive the real CLI. Time moves by hand-dated log lines and by runs whose Date.now is
// shifted forward, never by sleeping, so a loaded runner can't miss a window.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

function project(name, settings = {}) {
  const F = fleetFixture(`wsd-${name}`);
  const { old, ok, g } = F;
  if (Object.keys(settings).length) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    g(['add', '-A'], old); g(['commit', '-qm', 'settings'], old); g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => ok(old, args, SUP);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  let prio = 0, O = null;
  const origin = () => (O ??= first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'])));
  const P = {
    F, sup,
    // a run of its own (F.ok's process ignores NODE_OPTIONS), its Date.now `hours` ahead
    raw: (args, { hours = 0, role = SUP, env = {} } = {}) => {
      const e = { ...F.env(role), ...env, ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
      const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: e, encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    },
    gappy: (title) => first(sup(['goal', 'add', '--title', title, '--from', origin()])),
    ready: (title) => {
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', String(++prio), '--from', origin()]));
      sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
      ok(old, ['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    feature: (slug, G) => sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]),
    ticket: (id, feature, title = `Ticket ${id}`) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]),
    phase: (id, to) => ok(old, ['phase', to], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id }),
    // a worker's build phase line as the kit writes it, dated `hoursAgo` back
    builtAgo: (id, hoursAgo) => {
      const d = new Date(Date.now() - hoursAgo * H);
      const dir = path.join(old, 'docs/devteam/run/log');
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, `${id}.jsonl`), line({ id: `h-${stamp(d)}-${id}`, type: 'phase', op: 'new', at: d.toISOString(), by: id, from: 'starting', to: 'build' }));
    },
    // a gate that failed with `name` failing, then passed at the same commit: a flaky-test finding
    flaky: (name) => {
      const x = path.join(path.dirname(old), 'junit.xml');
      fs.writeFileSync(x, `<testsuites><testsuite name="s"><testcase name="${name}" time="0.01"><failure message="no"/></testcase></testsuite></testsuites>`);
      for (const code of [1, 0]) F.run(old, ['gate', 'unit', ...(code ? ['--junit', x] : []), '--', process.execPath, '-e', `process.exit(${code})`], SUP);
    },
    wait: (minutes, opts) => { const t = Date.now(); const r = P.raw(['wait', '--minutes', String(minutes)], opts); assert.equal(r.status, 0, r.err); return { out: r.out, ms: Date.now() - t }; },
    woke: () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/wait-high'), 'utf8')); } catch { return {}; } },
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
    digests: () => json(ok(old, ['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work'),
    open: () => P.digests().filter((q) => q.status === 'open'),
    hello: () => json(ok(old, ['hello', '--json', '--no-kit'])),
  };
  projects.push(P);
  return P;
}

test('wait: a standing high finding does not short-circuit the next wait; a new one does', async (t) => {
  // owed at once: an undefined goal's ask-definition is a high move-owed finding
  const P = project('standing', { next_move_owed_minutes: 0 });
  const A = P.gappy('First gap');
  const keyA = `move-owed goal:${A} ask-definition:`;
  let B, keyB;
  await t.test('the first wait returns at once on it', () => {
    const { out } = P.wait(1);
    assert.match(out, /^high findings are open/m);
    assert.ok(out.includes(keyA), out);
    assert.ok(P.woke()[keyA] > 0, 'kept as woken on');
  });
  await t.test('the second, with it still open, waits out its tick', () => {
    const { out, ms } = P.wait(0.05);
    assert.match(out, /^nothing new in 0\.05 min: the tick is due/m, out);
    assert.ok(ms >= 2500, `it waited (${ms} ms)`);
  });
  await t.test('a new high finding returns at once, naming only the new one', () => {
    B = P.gappy('Second gap');
    keyB = `move-owed goal:${B} ask-definition:`;
    const { out } = P.wait(1);
    assert.match(out, /^high findings are open/m);
    assert.ok(out.includes(keyB), out);
    assert.ok(!out.includes(keyA), `the standing one is not said again: ${out}`);
  });
  await t.test('a failed metrics run keeps every entry', () => {
    const before = P.woke();
    const r = P.raw(['wait', '--minutes', '1'], { env: { DEVTEAM_TEST_WAIT_FAIL_METRICS: '0' } });
    assert.match(r.out, /^metrics failed/m, r.out + r.err);
    assert.deepEqual(P.woke(), before);
  });
  await t.test('after a run that worked, a finding no longer open is pruned, so its return wakes at once', () => {
    P.sup(['ack', 'move-owed', `goal:${A} ask-definition:`, '--reason', 'looked at']);
    const { out } = P.wait(0.05);
    assert.match(out, /^nothing new/m, out);
    assert.deepEqual(Object.keys(P.woke()), [keyB], 'only the open one is kept');
  });
  await t.test('an entry dated ahead of the clock wakes, and is put right', () => {
    const f = path.join(P.F.old, 'docs/devteam/run/wait-high');
    fs.writeFileSync(f, `${JSON.stringify({ [keyB]: Date.now() + H })}\n`);
    const { out } = P.wait(1);
    assert.match(out, /^high findings are open/m);
    assert.ok(out.includes(keyB), out);
    assert.ok(P.woke()[keyB] <= Date.now(), 'its entry is now');
  });
  await t.test('past standing_high_hours (4 by default) a standing one comes back, said as standing', () => {
    const { out } = P.wait(1, { hours: 5 });
    assert.match(out, /^high findings are open/m);
    assert.match(out, new RegExp(`${keyB}.*an earlier wait saw it too`), out);
  });
});

test("wait: a finding is known by its whole subject, ': ' and all", async (t) => {
  const P = project('subject');
  await t.test('the first wait wakes on it and keeps it by kind and whole subject', () => {
    P.flaky('cart: adds an item');
    const { out } = P.wait(1);
    assert.match(out, /^high findings are open/m);
    assert.ok(out.includes('flaky-test cart: adds an item:'), out);
    assert.ok(P.woke()['flaky-test cart: adds an item'] > 0, JSON.stringify(P.woke()));
  });
  await t.test('another whose subject starts the same is new: the wait returns at once on it', () => {
    P.flaky('cart: removes an item');
    const { out } = P.wait(0.05);
    assert.match(out, /^high findings are open/m, out);
    assert.ok(out.includes('flaky-test cart: removes an item:'), out);
    assert.ok(!out.includes('cart: adds an item'), `the standing one is not said again: ${out}`);
  });
});

test('the stuck-work digest: asked once a move is stuck past twice the stall hours, kept to the list, withdrawn when it empties', async (t) => {
  // the default 24 h stall: in the digest past 48 h
  const P = project('digest');
  const G = P.ready('Building');
  P.feature('building', G);
  P.ticket('ch-21-build', 'building', 'Checkout page');
  P.ticket('ch-22-build', 'building', 'Receipt email');
  P.builtAgo('ch-21-build', 50);
  P.builtAgo('ch-22-build', 47);
  // a hold with a review date five days off: a known wait, however long it stays the same
  P.ticket('ch-23-build', 'building', 'Refund flow');
  P.sup(['ticket', 'hold', 'ch-23-build', '--reason', 'waits for the checkout to land', '--for', 'ch-21-build', '--until', new Date(Date.now() + 5 * 24 * H).toISOString().slice(0, 10)]);
  // a draft goal whose definition question waits on the owner: the owner's move, asked now
  const D = P.gappy('Undefined');
  P.sup(['ask', '--kind', 'goal-definition', '--goal', D, '--question', 'What does done look like?', '--stake', '1', '--urgency', '1']);
  await t.test("the operator's metrics run never writes it", () => {
    const r = P.raw(['metrics', '--json'], { role: { DEVTEAM_ROLE: 'operator' } });
    assert.equal(r.status, 0, r.err);
    assert.deepEqual(P.digests(), []);
  });
  let q1;
  await t.test("a supervisor's metrics run asks it: an owner-action naming the item, holder and age in plain words", () => {
    P.metrics();
    const ds = P.digests();
    assert.equal(ds.length, 1, JSON.stringify(ds));
    [q1] = ds;
    assert.equal(q1.status, 'open');
    assert.equal(q1.kind, 'owner-action');
    assert.match(q1.question, /^Stuck work in .+: 1 item waiting more than 48 h$/);
    assert.match(q1.context, /^- Checkout page: .+ \(next move: the \w+'s, unchanged for 2 d\)(?:; .+)?$/m);
    assert.ok(!q1.context.includes('Receipt email'), q1.context);
    assert.doesNotMatch(q1.context, /ticket:|goal:|ch-2\d-build/, 'no raw ids');
    assert.equal(q1.default, null);
    assert.deepEqual(q1.blocks, []);
    assert.match(P.hello().alert ?? '', new RegExp(`Stuck work in .+: 1 item .*${q1.id}`), "on the hub's alert");
  });
  await t.test('the same list again changes nothing', () => {
    P.metrics();
    assert.deepEqual(P.digests().map((q) => [q.id, q.status]), [[q1.id, 'open']]);
  });
  await t.test('the supervisor can neither withdraw it nor ask one', () => {
    assert.match(P.F.run(P.F.old, ['withdraw', q1.id], SUP).err, /the kit's stuck-work digest/);
    assert.match(P.F.run(P.F.old, ['ask', '--kind', 'owner-action', '--class', 'stuck-work', '--question', 'Anything stuck?'], SUP).err, /the kit's own question/);
  });
  await t.test('a second item stuck within standing_high_hours of the last ask: not asked again yet', () => {
    // two hours on: the second ticket is 49 h old, the digest 2 h
    P.metrics(2);
    assert.deepEqual(P.digests().map((q) => [q.id, q.status]), [[q1.id, 'open']]);
  });
  let q2;
  await t.test('past it: the first withdrawn, the list asked again with both', () => {
    P.metrics(5);
    const ds = P.digests();
    assert.equal(ds.find((q) => q.id === q1.id)?.status, 'withdrawn');
    const open = ds.filter((q) => q.status === 'open');
    assert.equal(open.length, 1, JSON.stringify(ds));
    [q2] = open;
    assert.match(q2.question, /: 2 items waiting more than 48 h$/);
    assert.ok(q2.context.includes('Checkout page') && q2.context.includes('Receipt email'), q2.context);
  });
  await t.test("the owner's own stalled move and a hold inside its date are left out; the open digest counts as no owner question", () => {
    const later = 50;
    const moves = json(P.raw(['moves', '--json'], { hours: later }).out).moves;
    const mv = moves.find((m) => m.subject === `goal:${D}`);
    assert.equal(mv?.holder, 'owner', JSON.stringify(mv));
    assert.equal(mv.flag, 'waiting', 'the owner\'s question is a known wait, however old');
    const held = moves.find((m) => m.subject === 'ticket:ch-23-build');
    assert.deepEqual([held?.move, held?.flag], ['held', 'waiting'], JSON.stringify(held));
    const m = P.metrics(later);
    assert.deepEqual(P.open().map((q) => q.id), [q2.id], 'the same two items: nothing asked again');
    assert.doesNotMatch(P.open()[0].context, /Answer:|Refund flow/, P.open()[0].context);
    assert.ok(!m.findings.some((f) => f.kind === 'owner-question-waiting' && f.subject === q2.id), 'the digest blocks nothing');
    assert.ok(m.findings.some((f) => f.kind === 'owner-question-waiting'), 'the owner\'s definition question still does');
    assert.equal(m.owner_questions.open, 1, 'only the definition question counts as open');
  });
  await t.test('acknowledged, then the list only shrinks: not asked again', () => {
    P.F.ok(P.F.old, ['answer', q2.id, 'Seen']);
    P.phase('ch-22-build', 'verify');
    P.metrics();
    assert.deepEqual(P.digests().map((q) => [q.id, q.status]), [[q1.id, 'withdrawn'], [q2.id, 'answered']]);
  });
  await t.test('work in an answered digest that moves on and later sticks again goes to the owner', () => {
    P.phase('ch-21-build', 'verify');
    P.metrics();
    assert.deepEqual(P.open(), [], 'nothing stuck');
    // both back to build after the digest was asked, the same moves with the same words, stuck 54 h on
    P.builtAgo('ch-21-build', -6);
    P.builtAgo('ch-22-build', -6);
    P.metrics(60);
    const [q3] = P.open();
    assert.ok(q3 && q3.id !== q2.id, JSON.stringify(P.digests()));
    assert.match(q3.question, /: 2 items waiting/);
    assert.match(q3.context, /^- Checkout page: .+ \(next move: the \w+'s, unchanged for 2 d\)(?:; .+)?$/m);
    assert.match(q3.context, /^- Receipt email: .+ \(next move: the \w+'s, unchanged for 2 d\)(?:; .+)?$/m);
    assert.match(P.raw(['hello', '--json', '--no-kit'], { hours: 60 }).out, new RegExp(`Stuck work in .+: 2 items .*${q3.id}`));
  });
  await t.test("all moved on: nothing open, and off the hub's alert", () => {
    P.phase('ch-21-build', 'verify');
    P.phase('ch-22-build', 'verify');
    P.metrics();
    assert.deepEqual(P.open(), []);
    assert.doesNotMatch(P.hello().alert ?? '', /Stuck work/);
  });
});

test('the stuck-work digest names ten items and counts the rest, and is withdrawn once they all move', () => {
  const P = project('cap');
  const G = P.ready('Many');
  P.feature('many', G);
  for (let i = 1; i <= 12; i++) {
    const id = `ch-${String(i).padStart(2, '0')}-many`;
    P.ticket(id, 'many', `Part ${i}`);
    P.builtAgo(id, 50);
  }
  P.metrics();
  const [q] = P.open();
  assert.ok(q, 'asked');
  assert.match(q.question, /: 12 items waiting/);
  const lines = q.context.split('\n\n')[0].split('\n');
  assert.equal(lines.length, 11, q.context);
  assert.equal(lines.at(-1), '- +2 more');
  // one of the ten named moves on: the rest, the two counted among them, were all asked; past
  // standing_high_hours still nothing asked again
  P.phase('ch-01-many', 'verify');
  P.metrics(5);
  assert.deepEqual(P.digests().map((x) => [x.id, x.status]), [[q.id, 'open']]);
  // an open digest whose list empties is withdrawn at once
  for (let i = 1; i <= 12; i++) P.phase(`ch-${String(i).padStart(2, '0')}-many`, 'verify');
  P.metrics();
  assert.deepEqual(P.digests().map((x) => [x.id, x.status]), [[q.id, 'withdrawn']]);
});
