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

const plan = ({ tldr, tasks = 2, body = '' }) => `# Plan\n\n## TL;DR\n\n${tldr}\n\n## Plan\n\n${body}\n${Array.from({ length: tasks }, (_, n) => `### Task ${n + 1}: x\n\nFiles: \`src/a.js\`, \`test/a.test.mjs\`\n`).join('\n')}`;

test('B1: a TL;DR that matches its plan has no gaps', () => {
  assert.deepEqual(planSummaryGaps(plan({ tldr: '- Change `src/a.js` in two tasks, tested by `test/a.test.mjs`.' })), []);
});

test('B2: a file the TL;DR names and the plan never does', () => {
  const g = planSummaryGaps(plan({ tldr: '- Rewrite `src/gone.js` and `src/a.js`.' }));
  assert.equal(g.length, 1);
  assert.match(g[0], /src\/gone\.js/);
});

test('B3: a task count that is not the plan\'s, in digits or words', () => {
  assert.match(planSummaryGaps(plan({ tldr: '- Done in 3 tasks.', tasks: 2 }))[0], /3 tasks.*2 task headings/);
  assert.match(planSummaryGaps(plan({ tldr: '- Done in three tasks.', tasks: 4 }))[0], /three tasks.*4 task/);
  assert.deepEqual(planSummaryGaps(plan({ tldr: '- Done in two tasks.', tasks: 2 })), []);
});

test('B4: no task headings in the plan, no count to compare', () => {
  assert.deepEqual(planSummaryGaps(plan({ tldr: '- Done in 5 tasks.', tasks: 0 })), []);
});

test('B5: a ticket the TL;DR names and the plan never does', () => {
  const p = plan({ tldr: '- Also wires up kit-9 and kit-10.', body: 'Needs kit-10.' });
  assert.deepEqual(planSummaryGaps(p, { ticketIds: ['kit-9', 'kit-10', 'kit-1'] }).map((x) => x.match(/kit-\d+/)[0]), ['kit-9']);
});

test('B6: URLs, flags, commands and a bare word are not files; a basename match is enough', () => {
  const tldr = '- Run `node test/run.mjs`, `--flag`, `https://x.dev/a.js`, `foo` and `lib/a.js`.';
  assert.deepEqual(planSummaryGaps(plan({ tldr, body: 'node test/run.mjs' })), [], 'a.js is in the plan as src/a.js');
});

test('B7: a plan with no TL;DR is tldrGap\'s to refuse, not this one\'s', () => {
  assert.deepEqual(planSummaryGaps('# Plan\n\nno summary'), []);
});
