// Many small files over a session's temp bound (kit-2398, over in boundsTemp.start in lib/hub/bounds.mjs): who wrote them can't be known, so the
// session's supervisor is told that its folder is over, and no job is stopped for it. What a large open file does is in session-bounds.temp.test.mjs.
// The temp folder is the test's own. In this process DEVTEAM_TEST lets the watch signal only what stands under it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import { MB, bed, lives, until } from './fixtures/session-bounds/case-processes.mjs';

const { sessionBounds: B, boundsTemp: T } = boundsFile;
const skip = fs.existsSync('/proc/self/stat') ? false : 'needs /proc';
const mine = { DEVTEAM_TEST: '1', DEVTEAM_TEST_BOUNDS_ROOT: String(process.pid) };
// no test here waits a minute between two walks of a folder, nor 15 for one where no writer was seen just then
const was = { REST_MS: T.REST_MS, BUSY_MS: T.BUSY_MS, EVERY_MS: T.EVERY_MS };
before(() => { Object.assign(process.env, mine); Object.assign(T, { REST_MS: 0, BUSY_MS: 300, EVERY_MS: 300 }); });
// a temp folder's path is 60 characters at most, so this one is short
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ts-')));
after(() => { Object.assign(T, was); for (const k of Object.keys(mine)) delete process.env[k]; fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const KB = 1024, FILES = 800, EACH = 100 * KB;
// 800 files of 100 KB in the folder it works in, 10 every 20 ms, the last 100 of them still open; then it says so and stays
const MANY = (dir, done) => ['/bin/sh', '-c', 'cd "$0" && exec "$@"', dir, process.execPath, '-e', `const fs = require('fs'), b = Buffer.alloc(${EACH}, 7), held = []; let n = 0;
const t = setInterval(() => { for (let i = 0; i < 10 && n < ${FILES}; i++) { const fd = fs.openSync('f' + n++, 'w'); fs.writeSync(fd, b); if (held.push(fd) > 100) fs.closeSync(held.shift()); } if (n === ${FILES}) { clearInterval(t); fs.writeFileSync(process.argv[1], ''); setInterval(() => {}, 1e6); } }, 20);`, done];
// writes 40 MB elsewhere and has a log in the folder
const HONEST = (log, far) => [process.execPath, '-e', `const fs = require('fs'), [log, far] = process.argv.slice(1).map((f) => fs.openSync(f, 'a')), b = Buffer.alloc(2 ** 20, 7); let n = 0;
setInterval(() => { fs.writeSync(log, 'a line\\n'); if (n++ < 40) fs.writeSync(far, b); }, 50);`, log, far];

test('a job that writes past the bound in many small files is told of against its session, and nothing is stopped for it', { skip }, async (t) => {
  const b = await bed(); t.after(b.end);
  const a = await b.session(b.project('alpha'), 'kit-1-a'), z = await b.session(b.project('beta'), 'kit-2-b'), own = B.tempFolder(scratch, a.id());
  assert.ok(own, "the test's temp folder is short enough");
  const out = path.join(scratch, 'out'), dir = path.join(own, 'many'), done = path.join(out, 'done');
  for (const d of [dir, out]) fs.mkdirSync(d, { recursive: true });
  const told = [], keys = new Set();
  const tell = { add: (root, text) => told.push([path.basename(root), text]), once: (root, key, text) => { if (root && !keys.has(key)) { keys.add(key); told.push([path.basename(root), text]); } }, look: async () => {} };
  const w = b.watch({ bounds: { temp: 30 * MB }, temp: scratch, tmp: path.join(scratch, 'no-tmp'), tell });
  const looked = async (n) => { const at = w.looks; await until(() => w.looks >= at + n, `${n} looks more`); };
  await looked(3);
  await a.start('honest', HONEST(path.join(own, 'log'), path.join(out, 'far')));
  await a.start('many', MANY(dir, done));
  await until(() => told.length, 'it is told or stopped'); await until(() => fs.existsSync(done) || w.lines().length, 'all are written'); await looked(8);
  assert.deepEqual(w.lines().map((l) => `${l.name} was stopped for ${l.over}`), [], 'nothing is stopped');
  assert.equal(told.length, 1, JSON.stringify(told)); assert.equal(told[0][0], 'alpha');
  assert.match(told[0][1], new RegExp(`^worker kit-1-a is over its bound and nothing was stopped: [0-9.]+ MB of temp files in dt/${a.id()} under the temp folder, bound 30 MB\\. No job that runs now is known to have put them there\\.$`));
  assert.deepEqual([b.jobs('many').length, b.jobs('honest').length], [1, 1]); assert.deepEqual([a.pane, a.agent, z.pane, z.agent].filter((p) => !lives(p)), []);
  const files = fs.readdirSync(dir); assert.equal(files.length, FILES); assert.ok(files.every((f) => fs.statSync(path.join(dir, f)).size === EACH), 'every byte is there');
  assert.deepEqual(w.said, []);
});
