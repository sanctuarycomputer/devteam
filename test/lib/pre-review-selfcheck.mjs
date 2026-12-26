// The fixture the pre-review self-check's tests share (worker.md §4): a spec and a plan that pass every
// check, and a threads fixture with a feature, a ticket maker, a commit onto ticket/<id>, and selfcheck.
// kit PR #1087: split out of test/pre-review-selfcheck.test.mjs with its A8 and A10.
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, json } from './kit.mjs';

export const SPEC = `# Spec

## Today (sources)

| claim | source |
|---|---|
| send logs a message | docs/devteam/scripts/devteam.mjs:1 |

## Acceptance

| check | done-when | fails when | red seen |
|---|---|---|---|
| C1 | it works | the call is removed | node test/x.mjs → AssertionError: expected 1 (evidence/red-1.txt) |
| C2 | it lasts | the write is dropped | deferred: plan task 2 |

## Refusals and edges

- interrupted halfway: n/a, because it writes one line
`;
// the red run behind SPEC's C1 (worker.md §4): its mutation adds a file main doesn't have, so it applies
// to any main; its output holds C1's quoted line
export const RED_1 = `## Mutation

\`\`\`diff
--- /dev/null
+++ b/src/selfcheck-mutant.mjs
@@ -0,0 +1 @@
+export const broken = true;
\`\`\`

## Command

node test/x.mjs

## Output

\`\`\`
not ok 1 - it works
  AssertionError: expected 1
\`\`\`
`;
export const PLAN = `# Plan

## TL;DR

- Add the check to send (Task 1)
- Test it with a fixture (Task 2)
- Nothing else changes (no task: context)

## Tasks

### Task 1: the check

**Files:** src/a.mjs
Model: fast

### Task 2: the test

**Files:** test/a.test.mjs
- Model: \`strong\`
`;

export function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'selfc', '--json', JSON.stringify({ title: 'Sc', goals: [F.goal], stories: [{ id: 'SC-S1', text: 'checked', release: 'v1.0.0' }] })]);
  const add = (id) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'selfc', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SC-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  // commit files onto ticket/<id> in the main checkout, as a worker's branch has them; returns the head
  const commit = (id, files) => {
    const branches = F.g(['branch', '--list', `ticket/${id}`], F.old);
    F.g(branches ? ['checkout', '-q', `ticket/${id}`] : ['checkout', '-q', '-b', `ticket/${id}`, 'main'], F.old);
    // a spec carries its red runs' evidence, as a worker commits it beside the spec (kept unless a test names its own)
    if (files['spec.md'] !== undefined && !('evidence/red-1.txt' in files)) files = { ...files, 'evidence/red-1.txt': RED_1 };
    for (const [f, t] of Object.entries(files)) if (t === null) fs.rmSync(path.join(F.old, `docs/devteam/project/tickets/${id}/${f}`), { force: true }); else write(path.join(F.old, `docs/devteam/project/tickets/${id}/${f}`), t);
    F.g(['add', '-A', `docs/devteam/project/tickets/${id}`], F.old);
    F.g(['commit', '-qm', `${id} records`], F.old);
    const sha = F.g(['rev-parse', 'HEAD'], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
    return sha;
  };
  const W = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
  const sc = (id, args) => { const r = F.run(F.old, ['selfcheck', ...args, '--json'], W(id)); return { status: r.status, out: r.out ? json(r.out) : null, err: r.err }; };
  const failed = (o) => o.checks.filter((c) => !c.ok).map((c) => c.check);
  return { F, add, commit, W, sc, failed };
}
