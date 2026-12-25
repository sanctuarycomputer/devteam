// kit-863 P4: chore pr on every world2 exterior case, parts 7 and 8 of 8.
import { test } from 'node:test';
import { CASES, p4Cases } from './lib/kit-1202-exterior-plain-chore.mjs';
import { slice } from './lib/kit-1202-shared.mjs';
import { fixture } from './lib/next-step-fixture.mjs';

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (7 of 8)', async () => {
  const F = fixture('x-chore-7');
  try {
    p4Cases(F, slice(CASES, 7, 8));
  } finally { F.done(); }
});

test('P4 chore pr refuses or pushes each world2 exterior case as the reference says (8 of 8)', async () => {
  const F = fixture('x-chore-8');
  try {
    p4Cases(F, slice(CASES, 8, 8));
  } finally { F.done(); }
});
