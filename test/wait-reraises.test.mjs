// wait re-raises what the supervisor still owes. A message or handoff to it wakes wait once as new;
// one left open wakes it again every owed_message_minutes (30 by default), said as "still owed" apart
// from the findings, until a reply citing it, its landing or the supervisor's turn in its thread
// settles it. An ack of its unanswered-message finding quiets it while the ack holds. Kept in
// run/wait-owed by id. Time moves by hand-dated log lines and by runs whose Date.now is shifted
// forward, never by sleeping.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const MIN = 60000;
const F = threadsFixture('wait-reraises');
after(() => F.done());
const DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
// a run of its own, its Date.now `minutes` ahead (the wait's metrics and messages children inherit it)
const raw = (args, minutes = 0) => {
  const env = { ...F.env(SUP), DEVTEAM_TEST_WAIT_CYCLE_MS: '1000', ...(minutes ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${minutes * MIN};`)}` } : {}) };
  delete env.DEVTEAM_SUPERVISOR;
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: F.old, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
// when the last wait ran, by its own clock, and when each message is dated, each as [earliest, latest]
let ran = [0, 0];
const dated = {};
const wait = (minutes = 0, length = '0.05') => {
  const from = Date.now();
  const out = raw(['wait', '--minutes', length], minutes);
  ran = [from, Date.now()].map((ms) => ms + minutes * MIN);
  return out;
};
// a message to the supervisor as the kit writes it, dated agoMs back
const message = (by, o, agoMs, file) => {
  const d = new Date(Date.now() - agoMs);
  const id = `m-${stamp(d)}-${by}`;
  F.hand(by, { type: 'message', to: 'supervisor', re: null, sha: null, ticket: null, ...o, id }, agoMs, file);
  dated[id] = [d.getTime(), Date.now() - agoMs];
  return id;
};
// text names id as still owed, at an age (whole minutes, rounded as wait does) that the message's date
// and the last wait's measured start and end allow: one value, or more when the run crosses a half
// minute. A slow machine moves the age (kit-1709).
const agedIn = (text, id, rest = '') => {
  const [min, max] = [ran[0] - dated[id][1], ran[1] - dated[id][0]].map((ms) => Math.round(ms / MIN));
  for (let n = min; n <= max; n++) if (text.includes(`still owed: ${id}, ${n} min${rest}`)) return true;
  return false;
};
const owedOf = (out) => out.split('\n').filter((l) => /^\s+still owed: /.test(l));
const named = () => { try { return JSON.parse(cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/wait-owed'), 'utf8')); } catch { return {}; } };

test('wait: a message or handoff left open wakes it again every owed_message_minutes until settled', async (t) => {
  const T = F.owner(['thread', 'new', '--title', 'Hand this over', '--', 'please file a ticket for this']).split('\n')[0].trim();
  const H = message('responder', { kind: 'handoff', text: 'the owner wants a ticket', thread: T }, 40 * MIN, 'responder.jsonl');
  const W = message('tk-9', { kind: 'blocked', text: 'which table do I write to?' }, 41 * MIN, 'tk-9.jsonl');
  const A = message('tk-8', { kind: 'design-change', text: 'may I split the module?' }, 42 * MIN, 'tk-8.jsonl');
  await t.test('an ack of its unanswered-message finding quiets one', () => {
    F.sup(['ack', 'unanswered-message', A, '--reason', 'waiting on the owner\'s answer first']);
  });
  await t.test('past 30 min, open and never named, each comes back as still owed, with its age', () => {
    const out = wait();
    const lines = owedOf(out);
    assert.equal(lines.length, 2, out);
    assert.ok(lines.some((l) => agedIn(l, H, ' (handoff from responder')), out);
    assert.ok(lines.some((l) => agedIn(l, W, ' (blocked from tk-9')), out);
    assert.ok(!out.includes(A), `the acked one is quiet: ${out}`);
    assert.ok(named()[H] > 0 && named()[W] > 0, 'kept as named');
  });
  await t.test('named in the last 30 min, it waits out the tick', () => {
    const out = wait();
    assert.deepEqual(owedOf(out), [], out);
    assert.match(out, /^nothing new|^high findings/m, out);
  });
  await t.test('30 min on, still open, it wakes again', () => {
    const out = wait(31);
    assert.equal(owedOf(out).length, 2, out);
    assert.ok(agedIn(out, H), out);
  });
  await t.test('once settled (a reply citing it, the supervisor\'s turn in its thread), it never wakes again, and its entry goes', () => {
    F.sup(['send', 'tk-9', 'the orders table', '--kind', 'ruling', '--re', W]);
    F.sup(['thread', 'reply', T, '--', 'ticket filed']);
    const out = wait(62);
    assert.deepEqual(owedOf(out), [], out);
    assert.deepEqual(Object.keys(named()).filter((k) => [H, W].includes(k)), [], 'pruned once no longer open');
  });
  await t.test('one that comes due while wait runs wakes it then, not at the tick', () => {
    // 62 min ahead, as the run's clock is: 30 min old 3 s into a 2 min wait
    const L = message('tk-7', { kind: 'blocked', text: 'the build is red on main' }, (30 - 62) * MIN - 3000, 'tk-7.jsonl');
    const t0 = Date.now();
    const out = wait(62, '2');
    assert.match(out, /^something needs you:/m, out);
    assert.deepEqual(owedOf(out).map((l) => l.trim().split(',')[0]), [`still owed: ${L}`], out);
    assert.ok(Date.now() - t0 < 90000, `it woke before the tick (${Date.now() - t0} ms)`);
  });
});
