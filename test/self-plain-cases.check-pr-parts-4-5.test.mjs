// kit-862 P2: check-pr on every world2 self case, parts 4 and 5 of 7.
import { test } from 'node:test';
import { selfCheckPr, selfOracle, SURFACE, withProject } from './lib/kit-1202-self-plain-cases.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (4 of 7: check-pr, quarter 3)', withProject('p-cases-4', {}, async (W, check) => {
  await selfCheckPr(W, check, selfOracle(W), slice(SURFACE, 3, 4));
}));

test('P2 self check and check-pr give each world2 self case the reference checker\'s errors, and chore pr refuses or pushes as it says (kit-862) (5 of 7: check-pr, quarter 4)', withProject('p-cases-5', {}, async (W, check) => {
  await selfCheckPr(W, check, selfOracle(W), slice(SURFACE, 4, 4));
}));
