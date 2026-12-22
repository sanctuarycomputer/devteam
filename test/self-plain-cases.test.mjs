// kit-862: every world2 self case (and the two outside cases one folder further out) through the
// kit's draft checks: self check, check-pr and chore pr, each giving the reference checker's errors.
// Its own file, apart from test/self-plain.test.mjs, so neither nears CI's 300 s per file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CASES, selfCheck, selfOracle, SURFACE, withProject } from './lib/kit-1202-self-plain-cases.mjs';
import { cliRead } from './lib/cli-source.mjs';

const world = (f) => cliRead(fs.readFileSync, fs, new URL(`./fixtures/world/${f}`, import.meta.url), 'utf8');
test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (1 of 7: self check)', withProject('p-cases-1', {}, async (W, check) => {
  const oracle = selfOracle(W);
  assert.ok(SURFACE.slice(0, CASES.length).concat(SURFACE.slice(CASES.length + 1)).every((c) => !/^ {0,3}##[ \t][^\n]*world/im.test(c.text)), 'P2 no case text names a world');
  await selfCheck(W, check, oracle, SURFACE);
}));
