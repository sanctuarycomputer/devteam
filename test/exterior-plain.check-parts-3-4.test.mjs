// kit-863 P2: exterior check on every world2 exterior case, parts 3 and 4 of 4.
import { test } from 'node:test';
import { CASES, p2Cases, withProject } from './lib/kit-1202-exterior-plain.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P2 exterior check gives each world2 exterior case the reference\'s result (3 of 4)', withProject('x-cases-3', {}, async (W, check) => {
  await p2Cases(W, check, slice(CASES, 3, 4));
}));

test('P2 exterior check gives each world2 exterior case the reference\'s result (4 of 4)', withProject('x-cases-4', {}, async (W, check) => {
  await p2Cases(W, check, slice(CASES, 4, 4));
}));
