// kit-797 (QT-S7; dev-710's W1): a reply handed over a paragraph at a time. The replier hands
// over each paragraph but the last with `thread reply <t> --part <n> "<words>"`, then writes the turn
// with `thread reply <t> --after-parts "<last words>"`. The parts sit on the thread's working record
// (run/thread-working.json, markThreadWorking), never as a log line; /api/threads serves them
// (threadWorking). kit-718 adds the page's cases (qt-stream).
// kit-1209: split from test/thread-streaming.test.mjs (C1-C5b, C6-C8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { threadsFixture } from './lib/kit.mjs';
import { SUP, RESPONDER, ago, streaming } from './lib/kit-1209-thread-streaming.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-9' };
const PLANNER = { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'checkout' };
const DASH = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_CHANNEL: 'dashboard' };
const CAP = '/c/1700000000000.abcdefghijklmnop.abcdefghijklmnopqrstuv';

test('reply streams: the parts on the working record, then one turn', async (t) => {
  const S = await streaming('streams');
  t.after(() => S.done());

  await t.test('S1 each part is served on the thread\'s working record and is never a log line', async () => {
    const { T } = S.thread('Streams');
    const before = S.turns(T).length;
    const lines = S.logLines();
    S.part(T, 1, 'p1');
    let w = await S.served(T);
    assert.equal(w?.partial, 'p1', `part 1 served: ${JSON.stringify(w)}`);
    assert.equal(w.parts, 1);
    S.part(T, 2, 'p2');
    w = await S.served(T);
    assert.equal(w?.partial, 'p1\n\np2', `part 2 served after part 1: ${JSON.stringify(w)}`);
    assert.equal(w.parts, 2);
    assert.equal(w.stage, 'responding');
    assert.equal(S.turns(T).length, before, 'no part is a turn line');
    assert.equal(S.logLines(), lines, 'no part writes a log line of any type');
  });

  await t.test('S2 --after-parts writes one turn, the parts and the last words joined, and clears the record', async () => {
    const { T } = S.thread('Streams whole');
    S.part(T, 1, 'p1');
    S.part(T, 2, 'p2');
    const before = S.turns(T).length;
    const said = S.after(T, 'last');
    const ts = S.turns(T);
    assert.equal(ts.length, before + 1, 'exactly one turn line');
    assert.equal(ts.at(-1).text, 'p1\n\np2\n\nlast', 'the parts and the last words, joined');
    assert.equal(said.split('\n')[0], ts.at(-1).id, 'it prints the turn\'s id first');
    assert.equal(await S.served(T), undefined, 'the record is gone with the turn');
    assert.equal(S.rec()[T], undefined, 'and gone from the file');
  });
});

test('reply streams checks: who, order, size, the writer, and when parts stop: C1-C5b', async (t) => {
  const S = await streaming('streams-checks');
  t.after(() => S.done());

  await t.test('C1 a part past TURN_MAX or TURN_ENCODED_MAX is refused and the partial is unchanged', () => {
    const { T } = S.thread('Caps');
    S.part(T, 1, 'a'.repeat(1500));
    assert.match(S.refused(T, 2, 'b'.repeat(600)), /at most 2000 bytes/, 'a part past TURN_MAX is refused');
    assert.equal(S.rec()[T]?.partial, 'a'.repeat(1500), 'the partial is as it was');
    const { T: T2 } = S.thread('Encoded cap');
    S.part(T2, 1, 'x');
    assert.match(S.refused(T2, 2, '"'.repeat(1899)), /too many quotation marks/, 'a part past TURN_ENCODED_MAX is refused');
    assert.equal(S.rec()[T2]?.partial, 'x', 'the partial is as it was');
  });

  await t.test('C2 a box capability in a part is cut in the served partial', async () => {
    const { T } = S.thread('Capability');
    S.part(T, 1, `see ${CAP} here`);
    const w = await S.served(T);
    assert.equal(w?.partial, 'see [link removed] here', `the capability is cut in the served partial: ${w?.partial}`);
    assert.equal(S.rec()[T]?.partial, `see ${CAP} here`, 'the file keeps the words as given');
  });

  await t.test('C4 a part from a worker, a planner, the owner\'s terminal or the dashboard is refused, and so is one on a resolved thread', () => {
    const { T } = S.thread('Who');
    for (const [who, role] of [['a worker', WORKER], ['a planner', PLANNER], ["the owner's terminal", {}], ['the dashboard', DASH]]) {
      assert.match(S.refused(T, 1, 'p1', role), /agent session|the supervisor does this|DEVTEAM_ROLE/, `${who} is refused`);
      assert.equal(S.rec()[T]?.partial, undefined, `${who} wrote nothing`);
    }
    S.F.owner(['thread', 'resolve', T]);
    assert.match(S.refused(T, 1, 'p1'), /resolved/, 'a resolved thread is refused');
  });

  await t.test('C4c n is a whole number 1 to 999, and the owner\'s say takes neither flag', () => {
    const { T } = S.thread('Range');
    for (const n of ['0', '1000', '1.5']) assert.match(S.refused(T, n, 'p'), /at most 999/, `--part ${n} is refused`);
    assert.equal(S.rec()[T]?.partial, undefined, 'nothing taken');
    assert.match(S.F.fails(['thread', 'say', T, '--part', '1', 'x']), /go with a reply/, 'thread say --part is refused');
    assert.match(S.F.fails(['thread', 'say', T, '--after-parts', 'x']), /go with a reply/, 'thread say --after-parts is refused');
  });

  await t.test('C5 --after-parts with no partial of its own is refused and writes no turn', () => {
    const { T } = S.thread('No parts');
    const before = S.turns(T).length;
    assert.match(S.F.fails(['thread', 'reply', T, '--after-parts', 'last'], SUP), /no parts of yours/);
    assert.equal(S.turns(T).length, before, 'no turn written');
  });

  await t.test('C4b words after n and after the thread id are refused, never joined', () => {
    const { T } = S.thread('Words twice');
    assert.match(S.F.fails(['thread', 'reply', T, 'a', '--part', '1', 'b'], SUP), /the words once/);
    assert.equal(S.rec()[T]?.partial, undefined, 'nothing taken');
  });

  await t.test('C5b --after-parts refused by a reply guard keeps the partial, and a corrected rerun writes it', () => {
    const { T } = S.thread('Guarded');
    S.F.sup(['thread', 'reply', T, 'first']);
    S.part(T, 1, 'more');
    assert.match(S.F.fails(['thread', 'reply', T, '--after-parts', 'x'], SUP), /nothing in .* is waiting on you/);
    assert.equal(S.rec()[T]?.partial, 'more', 'the partial stays');
    S.F.sup(['thread', 'reply', T, '--after-parts', 'x', '--off-subject', 'a follow-on to my reply']);
    assert.equal(S.turns(T).at(-1).text, 'more\n\nx');
  });

});

test('reply streams checks: who, order, size, the writer, and when parts stop: C6-C8', async (t) => {
  const S = await streaming('streams-checks');
  t.after(() => S.done());
  await t.test('C6 order: a gap is refused, a repeat with the same words is a no-op, with other words refused', () => {
    const { T } = S.thread('Order');
    S.part(T, 1, 'p1');
    assert.match(S.refused(T, 3, 'p3'), /part 3: expected 2/);
    S.part(T, 2, 'p2');
    assert.match(S.part(T, 2, 'p2'), /already taken/, 'the same part again is a no-op');
    assert.match(S.refused(T, 2, 'other'), /part 2/, 'part 2 with other words is refused');
    assert.equal(S.rec()[T]?.partial, 'p1\n\np2');
    S.after(T, 'end');
    assert.equal(S.turns(T).at(-1).text, 'p1\n\np2\n\nend', 'each part once, in order of n');
  });

  await t.test('C7 the writer: with the supervisor\'s partial live, the responder\'s part is refused', () => {
    const { T } = S.thread('Writer');
    S.part(T, 1, 'p1');
    assert.match(S.refused(T, 1, 'mine', RESPONDER), /supervisor is replying in this thread/);
    assert.equal(S.rec()[T]?.partial, 'p1');
  });

  await t.test('C8 a dead or stale holder\'s partial is never inherited', () => {
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    for (const [why, change] of [['a dead pid', (e) => ({ ...e, pid: dead })], ['a beat 11 minutes old', (e) => ({ ...e, beat: ago(11 * 60000) })]]) {
      const { T } = S.thread(`Dead ${why}`);
      S.part(T, 1, 'old words');
      S.setRec(T, change);
      let took = '';
      try { S.part(T, 1, 'fresh'); } catch (e) { took = e.message; }
      assert.equal(S.rec()[T]?.partial, 'fresh', `a fresh partial after ${why}: ${took || S.rec()[T]?.partial}`);
      S.after(T, 'end');
      assert.equal(S.turns(T).at(-1).text, 'fresh\n\nend', `none of the old words after ${why}`);
    }
  });

});

test('reply streams help: the usage and help name --part and --after-parts', () => {
  const F = threadsFixture('streams-help');
  try {
    const help = F.owner(['help']);
    assert.equal(/thread reply <t-id> --part <n>/.test(help) && /--after-parts/.test(help), true, 'help names --part and --after-parts');
    const usage = F.fails(['thread']);
    assert.equal(/--part <n>/.test(usage) && /--after-parts/.test(usage), true, 'the usage line names them');
  } finally { F.done(); }
});

// kit-718: the supervisor is told to hand a long reply over in parts
test('reply streams doc: supervisor.md\'s Reply first bullet names --part and --after-parts', () => {
  const md = cliRead(fs.readFileSync, fs, path.join(here, '..', 'docs', 'devteam', 'process', 'supervisor.md'), 'utf8');
  const line = md.split('\n').find((l) => l.startsWith('- **Reply first.**')) ?? '';
  assert.equal(/thread reply <t-id> --part <n>/.test(line) && /--after-parts/.test(line), true, "supervisor.md's Reply first bullet");
});
