// kit-863 P4: chore pr on every world2 exterior case, parts 5 and 6 of 8.
import { test } from 'node:test';
import { CASES, p4Cases } from './lib/kit-1202-exterior-plain-chore.mjs';
import { slice } from './lib/kit-1202-shared.mjs';
import { fixture } from './lib/next-step-fixture.mjs';

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (5 of 8)', async () => {
  const F = fixture('x-chore-5');
  try {
    p4Cases(F, slice(CASES, 5, 8));
  } finally { F.done(); }
});

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (6 of 8)', async () => {
  const F = fixture('x-chore-6');
  try {
    p4Cases(F, slice(CASES, 6, 8));
  } finally { F.done(); }
});
