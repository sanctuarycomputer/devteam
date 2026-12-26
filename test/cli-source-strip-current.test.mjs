// Every entry of STRIP in test/lib/cli-source.mjs is a line its module still has. An entry whose line
// changed takes nothing off: cliSource() then hands that line over with its `export `, and a test that
// looks for `function X(` at the start of a line doesn't find it, or reads past it (kit-2011).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODULES, STRIP, moduleBody } from './lib/cli-source.mjs';

test('every STRIP entry is a line of the module it names', () => {
  assert.equal(STRIP.length, MODULES.length, 'STRIP has one list per module, in the order of MODULES');
  const stale = MODULES.flatMap((file, i) => {
    const has = new Set(moduleBody(file));
    return STRIP[i].filter((entry) => !has.has(entry)).map((entry) => `${file} has no line: ${entry}`);
  });
  assert.deepEqual(stale, [], 'stale STRIP entries in test/lib/cli-source.mjs: write each as its module has the line now, or drop it if the module no longer exports it');
});
