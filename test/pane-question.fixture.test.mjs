// What pane-question-fixture.mjs reads of a log folder while a writer is at work in it (kit-1933).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acts, logLines } from './lib/pane-question-fixture.mjs';

const lines = [{ id: 'o-1', type: 'observation' }, { id: 'a-1', type: 'act', class: 'pane-answer' }];
// a log folder of two files, a line in each
const logFolder = (t) => {
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pane-fixture-log-'));
  t.after(() => fs.rmSync(logDir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(logDir, 'owner-2026-12.jsonl'), `${JSON.stringify(lines[0])}\n`);
  fs.writeFileSync(path.join(logDir, 'supervisor-2026-12.jsonl'), `${JSON.stringify(lines[1])}\n`);
  return logDir;
};

test("the log is read past a writer's <file>.lock folder", (t) => {
  const logDir = logFolder(t);
  // the folder withLock makes beside the file for the whole write
  fs.mkdirSync(path.join(logDir, 'supervisor-2026-12.jsonl.lock'));
  assert.deepEqual(logLines({ logDir }), lines);
  assert.deepEqual(acts({ logDir }), [lines[1]]);
});

test('only *.jsonl files are read: the outside/ folder is not', (t) => {
  const logDir = logFolder(t);
  fs.mkdirSync(path.join(logDir, 'outside'));
  assert.deepEqual(logLines({ logDir }), lines);
});
