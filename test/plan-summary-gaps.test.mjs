// planSummaryGaps (check-plan): the part of "the TL;DR matches the plan" a script can see, loaded
// from the script by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit } from './lib/kit.mjs';

const src = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const i = src.indexOf('\nfunction planSummaryGaps(');
assert.ok(i >= 0, 'planSummaryGaps is declared in devteam.mjs');
const inVm = vm.runInContext(`${src.slice(i + 1, src.indexOf('\n}\n', i) + 2)}\n;planSummaryGaps`, vm.createContext({}));
// out of the vm's realm, so deepEqual compares plain arrays
const planSummaryGaps = (...a) => [...inVm(...a)];

const fixture = (name) => fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'plan-summary', name), 'utf8');

test('B1: plans that say what stays unchanged, name a gate, window.load, a versioned ref and a branch, and count tasks loosely, get no warning', () => {
  assert.deepEqual(planSummaryGaps(fixture('unchanged-and-gate.md'), { ticketIds: ['widget-14-undo'] }), []);
});

test('B2: a plan in another stack, its header fields under the bullets, gets none', () => {
  assert.deepEqual(planSummaryGaps(fixture('rails-style.md')), []);
});

test('B3: a bullet that changes a file no task names, and one naming a ticket the plan never does', () => {
  const g = planSummaryGaps(fixture('mismatch.md'), { ticketIds: ['widget-14-undo', 'widget-99-x'] });
  assert.equal(g.length, 2);
  assert.match(g[0], /changes src\/lib\/legacy-parse\.ts/);
  assert.match(g[1], /ticket widget-14-undo/);
});

test('B4: the header block is not the TL;DR: a file under **Goal:** is never read', () => {
  const t = '# p\n\n## TL;DR\n\n- One task.\n\n**Goal:** rewrites `src/never.ts`.\n\n## Task 1\n\nFiles: `src/a.ts`\n';
  assert.deepEqual(planSummaryGaps(t), []);
});

test('B5: a changed file the plan names only by its basename or stem is named', () => {
  const t = '# p\n\n## TL;DR\n\n- Edits `src/deep/View.tsx`.\n\n## Task 1\n\nTouch the View component.\n';
  assert.deepEqual(planSummaryGaps(t), []);
});

test('B6: a plan with no TL;DR is tldrGap\'s, not this one\'s', () => {
  assert.deepEqual(planSummaryGaps('# Plan\n\nno summary'), []);
});
