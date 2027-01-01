// The spec sections worker.md §4 asks every author for, from kit-330's Proposals 1–3: a
// `## Today (sources)` table, a `red seen` cell per acceptance check (re-run by the spec reviewer,
// quality.md §3, Re-runs a red check), and `## Refusals and edges` in every spec; and the worker prompt names all
// three. One test per check, so each red is that check's own assertion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { kit, threadsFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const read = (f) => cliRead(fs.readFileSync, fs, path.join(kit, f), 'utf8');
// a doc's `## <n>.` section, up to the next `## `
const section = (md, head) => {
  const i = md.indexOf(`\n${head}`);
  assert.ok(i >= 0, `${head} is a section`);
  const j = md.indexOf('\n## ', i + head.length + 1);
  return md.slice(i, j < 0 ? undefined : j);
};
const lineOf = (text, start) => text.split('\n').find((l) => l.startsWith(start)) ?? '';
const worker4 = () => section(read('process/worker.md'), '## 4. ');
const specRow = () => lineOf(worker4(), '| spec |');
const checksBullet = () => lineOf(worker4(), '- **Every done-when is shown by acceptance checks');
const sourcesBullet = () => lineOf(worker4(), '- **Every claim about existing code or a tool cites its source');
const redCheck = () => lineOf(section(read('governance/quality.md'), '## 3. '), '- **Re-runs a red check (spec reviewer).**');

test('A1: worker.md §4 asks every spec for a Today (sources) table, and the sources bullet points at it', () => {
  assert.match(specRow(), /`## Today \(sources\)` table: each claim about today's code or tools with its `file:line`, or the command run and the line it printed/, specRow());
  assert.match(sourcesBullet(), /in the spec's `## Today \(sources\)` table/, sourcesBullet());
  assert.match(sourcesBullet(), /run where its check will run \(a scratch HOME and cwd, `DEVTEAM_\*` unset\)/, sourcesBullet());
  assert.match(sourcesBullet(), /The reviewer reads only that table for code facts; a claim in the body that isn't in it is a finding/, sourcesBullet());
});

// A first-pass rejection study: the largest share of findings a draft could have avoided was a change
// that left another caller, reader or test of what it changed unmentioned.
test('A1b: the sources bullet asks for every other caller, reader and test of what the ticket changes, listed in Today', () => {
  const b = sourcesBullet();
  // scoped: functions and fields changed or removed, files removed or moved, lines another file reads
  assert.match(b, /For each function or field the ticket changes or removes, file it removes, renames or moves, and line it changes that another file quotes, greps or parses,/, b);
  // recorded as facts: where each reader is, what it depends on, and the search, empty ones included
  assert.match(b, /list there every other caller, reader and test as `path:line` and what it depends on, with the search command you ran, or `none: <command>` when empty\./, b);
  assert.doesNotMatch(b, /afterwards/, 'Today holds facts; the effect of the change belongs in the body');
});

test('A2: worker.md §4 gives the acceptance table a red seen cell per check, deferred only to a plan task, each red its own', () => {
  const b = checksBullet();
  assert.match(b, /`check \| done-when \| fails when \| red seen`/, b);
  assert.match(b, /`command → the failing line`/, b);
  assert.match(b, /empty only as `deferred: plan task N`/, b);
  assert.match(b, /`## Mutation`, the change that broke the behaviour as a unified diff against main/, b);
  assert.match(b, /that check's own assertion, never one shadowed by an earlier failure in the same test/, b);
  assert.match(b, /the mutation removes only that behaviour, so another check doesn't catch it first/, b);
  assert.match(b, /Every done-when has at least one row/, b);
  assert.match(specRow(), /a `red seen` cell per check/, specRow());
});

test('A3: quality.md §3 has the spec reviewer re-run a red seen cell and treat an empty one as weak-check', () => {
  assert.match(redCheck(), /Re-run at least one `red seen` cell and see its line fail\./, redCheck());
  assert.match(redCheck(), /An empty cell \(not `deferred: plan task N`\) is a `weak-check` finding/, redCheck());
});

test('A4: worker.md §4 asks every spec for Refusals and edges; a non-contract spec answers the four questions', () => {
  const r = specRow();
  assert.match(r, /edge cases \(every spec has a `## Refusals and edges` section: a spec that provides a contract lists,/, r);
  assert.match(r, /any other spec answers four questions, each in a line or `n\/a, because …`/, r);
  assert.match(r, /interrupted halfway \(a signal, a crash, a stop between two writes\)/, r);
  assert.match(r, /an older or newer kit running alongside \(shared caches, run files, worktrees\)/, r);
  assert.match(r, /a second actor at the same time/, r);
  assert.match(r, /existing records, tickets or touches that name what changes\); out of scope/, r);
});

test('A5: a contract spec keeps its per-input Refusals and edges rows', () => {
  assert.match(specRow(), /for each input, what bad input, a missing or null field and a value over a size limit get, and the order the guards run/, specRow());
});

test('A6: the worker prompt names all three spec sections in its first-pass checks', () => {
  const F = threadsFixture('spec-sections-prompt');
  try {
    F.sup(['feature', 'add', 'sprompt', '--json', JSON.stringify({ title: 'Sp', goals: [F.goal], stories: [{ id: 'SP-S1', text: 'prompt', release: 'v1.0.0' }] })]);
    F.sup(['ticket', 'add', 's-01-one', '--json', JSON.stringify({ title: 's', feature: 'sprompt', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SP-S1'], depends_on: [], touches: ['src/s/**'], done_when: ['its test passes in CI'] })]);
    const p = F.sup(['prompt', 'worker', 's-01-one']);
    const first = p.split('\n').find((l) => l.includes('first-pass checks in worker.md §4')) ?? '';
    assert.match(first, /the acceptance table's red seen cell/, first);
    assert.match(first, /in the spec's Today \(sources\) table/, first);
    assert.match(first, /a Refusals and edges section in every spec/, first);
  } finally { F.done(); }
});

// The plan TL;DR's task citations (quality.md §6, worker.md §4): the rule and its severity stay together.
test('A9: worker.md §4 asks each plan TL;DR bullet to cite its task, and quality.md §6 makes only a wrong citation or a missing step block', () => {
  const row = lineOf(worker4(), '| plan |');
  assert.match(row, /each bullet ending with the task or tasks that do it \(`\(Task 3\)` or `\(no task: <why>\)`\)/, row);
  const b = lineOf(worker4(), "- **The plan's TL;DR says the approach and matches the plan.**");
  assert.match(b, /open the task it cites, and confirm that task does exactly what the bullet says/, b);
  const sev = /Among citation problems, only a citation naming a task that doesn't do what the bullet says, or a claimed step no task does, is the §6 finding and blocks; a missing citation, or one in another form \(`\(T3\)`, several tasks, a citation on a nested bullet\), is Minor/;
  assert.match(b, sev, b);
  assert.match(b, /the final review, opening the PR, cleanup or scratch teardown/, b);
  const q = section(read('governance/quality.md'), '## 6. ');
  assert.match(q, /the reviewer checks the citations\./, q);
  assert.match(q, /Only the first row blocks:\n\n[^\n]*\n[^\n]*\n\| a citation naming a task that doesn't do what the bullet says, or a claimed step no task does \| the §6 finding, and blocks \|\n\| a missing citation, or one in another form \(`\(T3\)`, several tasks, a citation on a nested bullet\) \| Minor \|/, q);
  assert.match(q, /\*\*In the review,\*\* a plan drafted before the citation rule isn't marked down for lacking citations/, q);
});
