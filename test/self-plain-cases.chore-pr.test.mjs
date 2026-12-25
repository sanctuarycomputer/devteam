// kit-862 P2: chore pr on every world2 self case, parts 6 and 7 of 7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selfChorePr, selfOracle, SURFACE, withProject } from './lib/kit-1202-self-plain-cases.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (6 of 7: chore pr, half 1)', withProject('p-cases-6', {}, async (W, check) => {
  assert.deepEqual([1, 2].flatMap((i) => slice(SURFACE, i, 2)).map((c) => c.name).sort(), SURFACE.map((c) => c.name).sort(), 'the slices are the list, each once');
  await selfChorePr(W, check, selfOracle(W), slice(SURFACE, 1, 2));
}));

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (7 of 7: chore pr, half 2)', withProject('p-cases-7', {}, async (W, check) => {
  await selfChorePr(W, check, selfOracle(W), slice(SURFACE, 2, 2));
}));
