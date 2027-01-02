// The measure's case `temp` (test/bounds-measure.mjs): a job that fills its session's temp folder is stopped by the watch with its files
// left there, and an honest job of the same session, its agent, and another project's session live on. Prints "bounded" last when all of it is so.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MB, bed, lives, until, wait } from './case-processes.mjs';

// writes 5 MB every 25 ms, up to `mb`, and stays
const WRITER = (file, mb) => [process.execPath, '-e', `const fs = require('fs'), fd = fs.openSync(process.argv[1], 'a'), b = Buffer.alloc(5 * 2 ** 20, 1); let n = 0; setInterval(() => { if (n < ${mb}) { fs.writeSync(fd, b); n += 5; } }, 25)`, file];
process.env.DEVTEAM_TEST = '1'; process.env.DEVTEAM_TEST_BOUNDS_ROOT = String(process.pid);
const b = await bed();
let ok = false;
try {
  const { sessionBounds } = await import(new URL('../../../docs/devteam/scripts/lib/hub/bounds.mjs', import.meta.url).href);
  const a = await b.session(b.project('alpha'), 'kit-1-a'), z = await b.session(b.project('beta'), 'kit-2-b');
  // the measure gives each case a temp folder of its own, short enough for a session's to be in it
  const temp = os.tmpdir(), own = sessionBounds.tempFolder(temp, a.id()), other = sessionBounds.tempFolder(temp, z.id()), big = path.join(own ?? '', 'big');
  if (!own) throw new Error(`the temp folder's path is too long: ${temp}`);
  for (const d of [own, other]) fs.mkdirSync(d, { recursive: true });
  await a.start('honest', WRITER(path.join(own, 'small'), 5)); await z.start('neighbour', WRITER(path.join(other, 'small'), 50)); await wait(300);
  const beside = [a.pane, a.agent, z.pane, z.agent, ...b.jobs('honest'), ...b.jobs('neighbour')], w = b.watch({ bounds: { temp: 100 * MB }, temp });
  await until(() => w.looks >= 3, 'looks');
  await a.start('runaway', WRITER(big, 600));
  await until(() => w.lines().length && !b.jobs('runaway').length, 'the runaway is stopped');
  const at = w.looks; await until(() => w.looks >= at + 3, 'looks after it');
  const size = fs.statSync(big).size;
  ok = beside.length === 6 && beside.every(lives) && size > 80 * MB && size < 600 * MB && w.lines().every((l) => l.name === 'kit-1-a' && l.over === 'temp');
} catch (e) { process.stderr.write(`${e.message}\n`); }
await b.end();
console.log(ok ? 'bounded' : 'not bounded');
process.exit(ok ? 0 : 1);
