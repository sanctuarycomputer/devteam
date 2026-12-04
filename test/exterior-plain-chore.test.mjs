// kit-863 P4: every world2 exterior case through chore pr, each pushed case's remote branch removed
// after the push so each case is the only version read; apart from exterior-plain.test.mjs for time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, p4Cases } from './lib/kit-1202-exterior-plain-chore.mjs';
import { slice } from './lib/kit-1202-shared.mjs';
import { fixture } from './lib/next-step-fixture.mjs';

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (1 of 8)', async () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => slice(CASES, i, 8)).map((c) => c.file).sort(), CASES.map((c) => c.file).sort(), 'the slices are the list, each once');
  const F = fixture('x-chore-1');
  try {
    p4Cases(F, slice(CASES, 1, 8));
  } finally { F.done(); }
});

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (2 of 8)', async () => {
  const F = fixture('x-chore-2');
  try {
    p4Cases(F, slice(CASES, 2, 8));
  } finally { F.done(); }
});
