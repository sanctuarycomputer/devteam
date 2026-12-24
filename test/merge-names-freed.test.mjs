// merge names the tickets it freed (freedBy, freedLines): ready's build rows that depend on the merged
// ticket, with their start command; a plan-ahead row, or a row that doesn't depend on it, is not named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freedBy, freedLines } from '../docs/devteam/scripts/lib/holds.mjs';

test('freedBy picks the build rows that depend on the merged ticket, and freedLines says how to start each', () => {
  const ts = new Map([
    ['a-02', { id: 'a-02', depends_on: ['a-01'] }],
    ['a-03', { id: 'a-03', depends_on: ['a-01', 'a-02'] }],
    ['a-04', { id: 'a-04', depends_on: [] }],
    ['a-05', { id: 'a-05', depends_on: ['a-01'] }],
  ]);
  const rows = [
    { id: 'a-02', mode: 'build' },
    { id: 'a-03', mode: 'plan-ahead' },
    { id: 'a-04', mode: 'build' },
    { id: 'a-05', mode: 'build', overlaps_active: ['a-09'] },
  ];
  const freed = freedBy('a-01', { ts, rows });
  assert.deepEqual(freed.map((r) => r.id), ['a-02', 'a-05']);
  assert.deepEqual(freedLines(freed), [
    'now ready: a-02 (start it: worker a-02)',
    'now ready: a-05 (start it: worker a-05, once a-09 merges: their touches overlap)',
  ]);
  assert.deepEqual(freedBy('a-99', { ts, rows }), []);
});
