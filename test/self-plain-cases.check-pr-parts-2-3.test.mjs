// kit-862 P2: check-pr on every world2 self case, parts 2 and 3 of 7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selfCheckPr, selfOracle, SURFACE, withProject } from './lib/kit-1202-self-plain-cases.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (2 of 7: check-pr, quarter 1)', withProject('p-cases-2', {}, async (W, check) => {
  assert.deepEqual([1, 2, 3, 4].flatMap((i) => slice(SURFACE, i, 4)).map((c) => c.name).sort(), SURFACE.map((c) => c.name).sort(), 'the slices are the list, each once');
  await selfCheckPr(W, check, selfOracle(W), slice(SURFACE, 1, 4));
}));

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (3 of 7: check-pr, quarter 2)', withProject('p-cases-3', {}, async (W, check) => {
  await selfCheckPr(W, check, selfOracle(W), slice(SURFACE, 2, 4));
}));
