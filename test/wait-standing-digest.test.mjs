// The rung above the supervisor (cause G). wait returns at once only on a high finding no wait has
// woken on in standing_high_hours (run/wait-high, by kind and whole subject), so one left standing stops short-circuiting every
// call; a metrics run that worked prunes the entries of findings no longer open, a failed one keeps
// them, and an entry dated ahead of the clock wakes. (Stuck work past twice next_move_stall_hours
// is the dashboard's, never a question: stuck-work-dashboard.test.mjs.) Fixture projects drive the
// real CLI. Time moves by hand-dated log lines and by runs whose Date.now is
// shifted forward, never by sleeping, so a loaded runner can't miss a window.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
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
    // a gate that failed with `name` failing, then passed at the same commit: a flaky-test finding
    flaky: (name) => {
      const x = path.join(path.dirname(old), 'junit.xml');
      fs.writeFileSync(x, `<testsuites><testsuite name="s"><testcase name="${name}" time="0.01"><failure message="no"/></testcase></testsuite></testsuites>`);
      for (const code of [1, 0]) F.run(old, ['gate', 'unit', ...(code ? ['--junit', x] : []), '--', process.execPath, '-e', `process.exit(${code})`], SUP);
    },
    wait: (minutes, opts) => { const t = Date.now(); const r = P.raw(['wait', '--minutes', String(minutes)], opts); assert.equal(r.status, 0, r.err); return { out: r.out, ms: Date.now() - t }; },
    woke: () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/wait-high'), 'utf8')); } catch { return {}; } },
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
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
