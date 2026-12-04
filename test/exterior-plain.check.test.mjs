// kit-863 P2: exterior check on every world2 exterior case, parts 1 and 2 of 4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, p2Cases, withProject } from './lib/kit-1202-exterior-plain.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('P2 exterior check gives each world2 exterior case the reference\'s result (1 of 4)', withProject('x-cases-1', {}, async (W, check) => {
  assert.deepEqual([1, 2, 3, 4].flatMap((i) => slice(CASES, i, 4)).map((c) => c.file).sort(), CASES.map((c) => c.file).sort(), 'the slices are the list, each once');
  await p2Cases(W, check, slice(CASES, 1, 4));
}));

test('P2 exterior check gives each world2 exterior case the reference\'s result (2 of 4)', withProject('x-cases-2', {}, async (W, check) => {
  await p2Cases(W, check, slice(CASES, 2, 4));
}));
