// kit-799 (QT-S7; kit-797 final-1 F1): `thread reply <t> --after-parts` takes the session's parts off the
// working record, then writes the turn. When that write fails after the take (here: the log lock held past
// withLock's 15 s), the parts are gone and no turn is written, and the error says so and how to post the
// reply again. A reply with no parts fails as it always did, and so does one whose take itself fails (kit-1454:
// the working record's own lock held, so the take times out): its parts stay, and it never says they were taken.
// Each case waits out the 15 s, so they sit here, apart from thread-streaming.test.mjs (d-20261210-130025800-supervisor).
// Run: /usr/local/bin/node --test --test-concurrency=1 test/thread-streaming.lost-write.test.mjs
// kit-1209: split from test/thread-streaming.lost-write.test.mjs (L1, L2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };


test('reply streams lost write: a failed log write after --after-parts took the parts: L1', async (t) => {
  const F = threadsFixture('lost-write');
  t.after(() => F.done());
  const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
  const rec = () => (fs.existsSync(file) ? JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8')) : {});
  const thread = (title) => F.owner(['thread', 'new', `First words on ${title}`, '--title', title]).split('\n')[0];
  const turns = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns;
  // the supervisor's live log file held by a lock a helper keeps fresh (withLock takes one over 10 s old as
  // stale), so the turn's write times out after 15 s, once every guard passed; the lock goes after. With
  // `${file}.lock` (the working record's), the take is what times out, before the write
  const held = (args, lock = path.join(F.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl.lock`)) => {
    fs.mkdirSync(lock);
    const keep = spawn(process.execPath, ['-e', 'const fs = require("fs"); const l = process.argv[1]; setInterval(() => { try { const n = new Date(); fs.utimesSync(l, n, n); } catch {} }, 500); setTimeout(() => process.exit(0), 60000);', lock], { stdio: 'ignore' });
    try { return F.fails(args, SUP); } finally { keep.kill(); fs.rmSync(lock, { recursive: true, force: true }); }
  };

  await t.test('L1 the parts taken and the write failed: it says the parts were taken, no turn was written, and to post the reply again', () => {
    const T = thread('Lost write');
    F.owner(['thread', 'reply', T, '--part', '1', 'p1'], SUP);
    assert.equal(rec()[T]?.partial, 'p1', 'part 1 is on the working record');
    const before = turns(T).length;
    const said = held(['thread', 'reply', T, '--after-parts', 'last']);
    assert.match(said, /timed out waiting for/, `the log write is what failed: ${said}`);
    assert.match(said, new RegExp(`your parts in ${T} were taken and no turn was written`), `it says the parts were taken: ${said}`);
    assert.match(said, new RegExp(`post the reply again, all of it, with thread reply ${T} "<words>"`), `it says to post it again with a plain reply: ${said}`);
    assert.equal(rec()[T]?.partial, undefined, 'the parts were taken');
    assert.equal(turns(T).length, before, 'no turn was logged');
  });

});

test('reply streams lost write: a failed log write after --after-parts took the parts: L2', async (t) => {
  const F = threadsFixture('lost-write');
  t.after(() => F.done());
  const file = path.join(F.old, 'docs/devteam/run/thread-working.json');
  const rec = () => (fs.existsSync(file) ? JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8')) : {});
  const thread = (title) => F.owner(['thread', 'new', `First words on ${title}`, '--title', title]).split('\n')[0];
  const turns = (T) => JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns;
  // the supervisor's live log file held by a lock a helper keeps fresh (withLock takes one over 10 s old as
  // stale), so the turn's write times out after 15 s, once every guard passed; the lock goes after. With
  // `${file}.lock` (the working record's), the take is what times out, before the write
  const held = (args, lock = path.join(F.logDir, `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl.lock`)) => {
    fs.mkdirSync(lock);
    const keep = spawn(process.execPath, ['-e', 'const fs = require("fs"); const l = process.argv[1]; setInterval(() => { try { const n = new Date(); fs.utimesSync(l, n, n); } catch {} }, 500); setTimeout(() => process.exit(0), 60000);', lock], { stdio: 'ignore' });
    try { return F.fails(args, SUP); } finally { keep.kill(); fs.rmSync(lock, { recursive: true, force: true }); }
  };

  await t.test('L2 a reply with no parts whose write fails says only the failure, never that parts were taken', () => {
    const T = thread('Plain write');
    const before = turns(T).length;
    const said = held(['thread', 'reply', T, 'plain words']);
    assert.match(said, /timed out waiting for/, `the log write is what failed: ${said}`);
    assert.doesNotMatch(said, /parts|post the reply again/, `a reply with no parts claims none: ${said}`);
    assert.equal(turns(T).length, before, 'no turn was logged');
  });

});
