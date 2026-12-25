// kit-863 P3: every world2 exterior case through check-pr, at its own commit, giving the reference
// checker's result (cases.json's visibility through a fake gh; its dates moved by as many days as
// today is past cases.json's today, so a date's place before or after today is the case's). Apart
// from exterior-plain.test.mjs for time: one commit and one check-pr per case.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, oracle, p3Cases, withProject } from './lib/kit-1202-exterior-plain-cases.mjs';
import { slice } from './lib/kit-1202-shared.mjs';

test('the cases as the fixture reads them keep cases.json\'s result', () => {
  assert.equal(CASES.length, 105);
  for (const c of CASES) {
    const o = oracle(c);
    for (const k of ['errors', 'warnings']) assert.equal(o[k].length, c.expect[k].length, `${c.file} ${k}`);
    for (const k of ['refused', 'held', 'hosts']) assert.deepEqual(o[k], c.expect[k], `${c.file} ${k}`);
  }
});

test('P3 check-pr gives each world2 exterior case the reference\'s result (1 of 4)', withProject('x-cases-1', async (W, check) => {
  assert.deepEqual([1, 2, 3, 4].flatMap((i) => slice(CASES, i, 4)).map((c) => c.file).sort(), CASES.map((c) => c.file).sort(), 'the slices are the list, each once');
  await p3Cases(W, check, slice(CASES, 1, 4));
}));
