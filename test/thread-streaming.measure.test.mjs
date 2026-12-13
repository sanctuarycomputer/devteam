// kit-797 (QT-S7; dev-710's W1): a reply handed over a paragraph at a time. The replier hands
// over each paragraph but the last with `thread reply <t> --part <n> "<words>"`, then writes the turn
// with `thread reply <t> --after-parts "<last words>"`. The parts sit on the thread's working record
// (run/thread-working.json, markThreadWorking), never as a log line; /api/threads serves them
// (threadWorking). kit-718 adds the page's cases (qt-stream).
// kit-1209: split from test/thread-streaming.test.mjs (C9-C13)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ago, streaming } from './lib/kit-1209-thread-streaming.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MEASURE = path.join(here, 'fixtures', 'responder-e2e', 'measure.sh');

test('reply streams checks: who, order, size, the writer, and when parts stop: C9-C13', async (t) => {
  const S = await streaming('streams-checks');
  t.after(() => S.done());
  await t.test('C9 a new owner turn starts a fresh partial', () => {
    const { T } = S.thread('New owner turn');
    S.part(T, 1, 'p1');
    S.part(T, 2, 'p2');
    S.F.owner(['thread', 'say', T, 'one more thing']);
    assert.match(S.refused(T, 3, 'p3'), /expected 1/);
    S.part(T, 1, 'again');
    assert.equal(S.rec()[T]?.partial, 'again');
  });

  await t.test('C10 thread working and thread show mid-stream keep the partial', () => {
    const { T } = S.thread('Keeps');
    S.part(T, 1, 'p1');
    S.F.sup(['thread', 'working', T]);
    assert.equal(S.rec()[T]?.partial, 'p1', 'working keeps the partial');
    S.F.sup(['thread', 'show', T]);
    assert.equal(S.rec()[T]?.partial, 'p1', 'show keeps the partial');
    assert.equal(S.rec()[T].parts, 1);
    S.after(T);
    assert.equal(S.turns(T).at(-1).text, 'p1', '--after-parts with no last words writes the parts alone');
  });

  await t.test('C13 a partial left 10 minutes, or whose pid is gone, is dropped and deleted from the file', async () => {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    // each read right after its record went stale, so the read that finds it is the one served
    for (const [why, change] of [['stale', (e) => ({ ...e, beat: ago(11 * 60000) })], ['dead', (e) => ({ ...e, pid: dead })]]) {
      const { T } = S.thread(`Dropped ${why}`);
      S.part(T, 1, `old words ${why}`);
      S.setRec(T, change);
      const w = await S.served(T);
      assert.equal(w?.partial, undefined, `${why}: no partial served`);
      assert.equal(w?.stage, 'unfinished', `${why}: the mark is served: ${JSON.stringify(w)}`);
      assert.equal(S.rec()[T]?.partial, undefined, `the ${why} partial is deleted from the file: ${S.rec()[T]?.partial}`);
      assert.equal(S.rec()[T]?.stage, 'unfinished', `${why}: the file keeps the mark: ${JSON.stringify(S.rec()[T])}`);
      assert.equal(S.rec()[T].pid, null, `${why}: the mark names no holder`);
      assert.equal((await S.served(T))?.stage, 'unfinished', `${why}: a later read still serves the mark`);
    }
    const { T } = S.thread('Dropped a day ago');
    S.part(T, 1, 'old words');
    S.setRec(T, (e) => ({ by: e.by, stage: 'unfinished', turn: e.turn, at: e.at, beat: ago(25 * 3600000), pid: null }));
    assert.equal(await S.served(T), undefined, 'a mark over a day old is not served');
  });
});

test('reply streams measure: the goal\'s measure reads the same with and without streaming', async (t) => {
  // Twin fixtures, each given an owner turn 20 s old at the same moment: one is replied to in parts,
  // the other not yet. The parts come inside the measure's 30 s and every read after it, so a part
  // written as a turn would be a first reply under 30 s, and the streamed twin would read 0, not 1.
  const OLD = 20000;
  const a = await streaming('streams-measure');
  const b = await streaming('streams-measure-twin');
  t.after(async () => { await a.done(); await b.done(); });
  const owe = (S) => {
    const T = S.F.hand('owner', { type: 'thread', title: 'Old turn' }, OLD);
    S.F.hand('owner', { type: 'turn', thread: T, text: 'still waiting' }, OLD);
    return T;
  };
  const measure = (S) => {
    const r = spawnSync('sh', [MEASURE], { cwd: S.F.old, env: S.F.env({}), encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim().split('\n').at(-1);
  };
  const at = Date.now() - OLD;
  const Ta = owe(a);
  const Tb = owe(b);
  a.part(Ta, 1, 'p1');
  a.part(Ta, 2, 'p2');
  const took = Date.now() - at;
  await new Promise((r) => setTimeout(r, Math.max(0, 31000 - (Date.now() - at))));
  // the mid-stream read tells a part from a turn only while the parts came inside 30 s
  if (took < 29000) assert.equal(measure(a), measure(b), 'mid-stream reads as no reply: no part is a turn');
  else t.diagnostic(`the parts took ${took} ms on this machine; the mid-stream read can't tell, and is skipped`);
  assert.equal(measure(b), '1', 'the owner turn, 31 s old with no reply, counts');
  a.after(Ta, 'end');
  b.F.sup(['thread', 'reply', Tb, 'p1\n\np2\n\nend']);
  assert.equal(measure(a), measure(b), 'after the turn, the same as a plain reply');
});
