// kit-863 P4: chore pr on every world2 exterior case, parts 3 and 4 of 8.
import { test } from 'node:test';
import { CASES, p4Cases } from './lib/kit-1202-exterior-plain-chore.mjs';
import { slice } from './lib/kit-1202-shared.mjs';
import { fixture } from './lib/next-step-fixture.mjs';

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (3 of 8)', async () => {
  const F = fixture('x-chore-3');
  try {
    p4Cases(F, slice(CASES, 3, 8));
  } finally { F.done(); }
});

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (4 of 8)', async () => {
  const F = fixture('x-chore-4');
  try {
    p4Cases(F, slice(CASES, 4, 8));
  } finally { F.done(); }
});
