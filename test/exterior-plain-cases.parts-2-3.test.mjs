// kit-863 P3: check-pr on every world2 exterior case, parts 2 and 3 of 4.
import { test } from 'node:test';
import { CASES, p3Cases, withProject } from './lib/kit-1202-exterior-plain-cases.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P3 check-pr gives each world2 exterior case the reference\'s result (2 of 4)', withProject('x-cases-2', async (W, check) => {
  await p3Cases(W, check, slice(CASES, 2, 4));
}));

test('P3 check-pr gives each world2 exterior case the reference\'s result (3 of 4)', withProject('x-cases-3', async (W, check) => {
  await p3Cases(W, check, slice(CASES, 3, 4));
}));
