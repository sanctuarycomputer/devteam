// An owner turn whose routed_session isn't text (kit-1712). A hand-written or damaged line stopped every
// command that reads the log: integrity (lib/log.mjs) gave the value to writerClass, whose regex test
// throws on an object no string can be made of ({"toString":1}). Any other shape was refused, so the
// owner's words were dropped and nobody owed them a reply. Readers now take such a turn as the
// supervisor's; log-check still refuses the line. No tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/routed-session-shape.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line } from './lib/kit.mjs';

const F = fleetFixture('routed-session-shape', { home: true });
after(() => F.done());
const NOW = Date.now();
const iso = (minAgo) => new Date(NOW - minAgo * 60000).toISOString();
const MONTH = iso(40).slice(0, 7); // one file a writer, whenever the test runs: R4 counts lines
const KIT = 'kit-9-x';
const NO_STRING = { toString: 1, valueOf: 1 }; // String() of it throws
const SHAPES = {
  'an object no string can be made of': NO_STRING,
  'an array holding one': [NO_STRING],
  'a plain object': {},
  'an array of a session': [KIT],
  'an empty array': [],
  'a number': 7,
  'zero': 0,
  'true': true,
  'null': null,
};

let nth = 0;
// a log of its own (DEVTEAM_RUN), each line written as its writer's file holds it
function world(name) {
  const run = path.join(F.old, '.runs', name); // a run folder must sit in the kit's home
  const env = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_RUN: run };
  fs.mkdirSync(path.join(run, 'log'), { recursive: true });
  const put = (by, type, body, minAgo, op = 'new') => {
    nth += 1;
    const at = iso(minAgo);
    const id = body.id ?? `${{ turn: 'u', thread: 't' }[type]}-${at.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
    const file = path.join(run, 'log', `${by}${by === KIT ? '' : `-${MONTH}`}.jsonl`);
    fs.appendFileSync(file, line({ id, type, op, ...(by === 'owner' ? { channel: 'cli' } : {}), ...body, at, by }));
    return id;
  };
  const thread = (title) => put('owner', 'thread', { title, subject: { kind: 'page', view: '#overview', quote: 'The form' } }, 40);
  return {
    env, put, thread,
    asks: (title, route) => { const t = thread(title); const u = put('owner', 'turn', { thread: t, text: `${title}: please look`, ...route }, 30); return { t, u }; },
    cli: (...args) => F.run(F.old, args, env),
    ok: (...args) => F.ok(F.old, args, env),
  };
}
const routed = (v) => ({ routed_to: 'session', routed_session: v });
// read with no role: as the supervisor, show also marks the turn picked up, a walk of the process tree
const show = (W, t) => JSON.parse(F.ok(F.old, ['thread', 'show', t, '--json'], { ...W.env, DEVTEAM_ROLE: '' }));

test('R1: orient and signals give every other line beside an owner turn no string can be made of (integrity threw, in writerClass)', () => {
  const W = world('r1');
  const good = W.asks('A good thread', { routed_to: 'supervisor' });
  const bad = W.asks('A bad thread', routed(NO_STRING));
  const o = W.cli('orient'), s = W.cli('signals', '--json', '--all');
  assert.deepEqual([o.status, s.status], [0, 0], `integrity (lib/log.mjs) threw: ${o.err} ${s.err}`);
  assert.ok(o.out.includes(good.t), 'orient names the good thread');
  const keys = JSON.parse(s.out).signals.map((k) => k.key);
  for (const x of [good, bad]) assert.ok(keys.includes(`thread:${x.t}`), `signals has ${x.t}`);
});

test('R2: whatever the shape, the turn reaches the supervisor as owed, its words whole', () => {
  const W = world('r2');
  const made = Object.entries(SHAPES).map(([name, v]) => [name, W.asks(name, routed(v))]);
  // routed elsewhere too, with the responder's delivered: still the supervisor's
  made.push(['a number on a turn sent to the responder', W.asks('responder', { routed_to: 'responder', delivered: 'typed', routed_session: 7 })]);
  const orient = W.ok('orient');
  const owedOn = new Map(JSON.parse(W.ok('signals', '--json', '--all')).signals.map((k) => [k.key, k.latch.answer.owed]));
  const waiting = W.ok('thread', 'list', '--waiting');
  for (const [name, { t }] of made) {
    assert.ok(orient.includes(t), `${name}: orient names it`);
    assert.equal(owedOn.get(`thread:${t}`), true, `${name}: signals has it owed an answer`);
    assert.ok(waiting.includes(t), `${name}: thread list --waiting has it`);
  }
  const views = new Map(JSON.parse(W.ok('thread', 'list', '--json')).map((v) => [v.id, v]));
  for (const [name, { t, u }] of made) {
    const v = views.get(t);
    assert.deepEqual([v.waiting, v.turns.map((x) => [x.id, x.text, x.routed_to, x.routed_session])], ['supervisor', [[u, `${/sent to the responder/.test(name) ? 'responder' : name}: please look`, 'supervisor', undefined]]], name);
  }
});

test('R3: the supervisor\'s reply answers it, and a worker\'s doesn\'t', () => {
  const W = world('r3');
  const a = W.asks('Answered', routed(NO_STRING)), b = W.asks('Not answered', routed([KIT]));
  W.put('supervisor', 'turn', { thread: a.t, text: 'Done' }, 10);
  W.put(KIT, 'turn', { thread: b.t, text: 'Done' }, 10);
  assert.deepEqual([show(W, a.t).waiting, show(W, b.t).waiting], ['owner', 'supervisor']);
});

test('R4: log-check still refuses each line by number, validate warns of each, and a turn routed in text goes where it says', () => {
  const W = world('r4');
  for (const [name, v] of Object.entries(SHAPES)) W.asks(name, routed(v));
  const text = W.asks('In text', routed(KIT));
  const r = W.cli('log-check'), warned = W.cli('validate');
  assert.equal(r.status, 1, r.err);
  const fails = `${r.out}\n${r.err}`.split('\n').filter((l) => /^fail:/.test(l));
  assert.deepEqual(fails.map((l) => Number(/\.jsonl:(\d+):/.exec(l)?.[1])), Object.keys(SHAPES).map((_, i) => 2 * i + 2), fails.join('\n'));
  for (const l of fails) assert.match(l, /turn\.routed_session must be string; routed_session is a ticket, a planner/, 'the strict check\'s own words');
  const said = `${warned.out}\n${warned.err}`.split('\n').filter((l) => /turn\.routed_session must be string/.test(l));
  assert.deepEqual(said.map((l) => Number(/\.jsonl:(\d+):/.exec(l)?.[1])), Object.keys(SHAPES).map((_, i) => 2 * i + 2), `validate names each line: ${warned.out} ${warned.err}`);
  const v = show(W, text.t);
  assert.deepEqual([v.waiting, v.with, v.turns[0].routed_session], ['session', KIT, KIT]);
});

test('R5: only the owner\'s own new turn is taken so: a worker\'s turn or a later set line with one is left out', () => {
  const W = world('r5');
  const t = W.thread('Others'), good = W.asks('A good thread', { routed_to: 'supervisor' });
  W.put(KIT, 'turn', { thread: t, text: 'mine', ...routed(NO_STRING) }, 20);
  W.put('owner', 'turn', { id: good.u, ...routed(NO_STRING) }, 15, 'set');
  assert.deepEqual([show(W, t).turns.length, show(W, good.t).waiting, show(W, good.t).turns[0].routed_to], [0, 'supervisor', 'supervisor']);
});
