// test-proof for a records-in-home ticket (worker.md §6, Test proofs): its code is in a repo link,
// its records in home. The proof runs in the link's checkout of ticket/<id> and records that repo's
// commit; its files go to home's checkout of the ticket's records; verify judges them against the
// link's ticket branch. Run from home, it refuses: it would record home's commit, not the code.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { homeRecords, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const GATE = "test -f src/main.js && printf 'ok 1 - main\\n# tests 1\\n# pass 1\\n# fail 0\\n'";
const F = recordsFixture('test-proof-home', { gates: { test: GATE } });
after(() => F.done());
const id = 'console-01-a';
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id };
const { old, g, runIn, ticket } = F;
ticket(id);
const w = path.join(old, '.worktrees', id);
g(['worktree', 'add', '-q', '-b', `ticket/${id}`, w, 'origin/trunk'], F.console);
write(path.join(w, 'src/main.js'), `${id}\n`);
g(['add', '-A'], w); g(['commit', '-qm', `${id}: work`], w);
const code = g(['rev-parse', 'HEAD'], w);
const { rw } = homeRecords(F, id, { 'spec.md': '# spec\n' }, { push: false });
const proofs = path.join(rw, `docs/devteam/project/tickets/${id}/reviews/proofs`);
const verifyJson = (cwd, ...a) => { const r = runIn(cwd, ['test-proof', 'verify', id, ...a, '--json'], WORKER); return { status: r.status, ...JSON.parse(r.out) }; };

test('records in home: run in the link\'s checkout, the proof records the link\'s commit and is kept in home\'s records checkout', () => {
  const r = runIn(w, ['test-proof'], WORKER);
  assert.equal(r.status, 0, r.err);
  const files = fs.readdirSync(proofs);
  assert.equal(files.length, 2, files.join(' '));
  const p = JSON.parse(cliRead(fs.readFileSync, fs, path.join(proofs, files.find((f) => f.endsWith('.json'))), 'utf8'));
  assert.equal(p.repo, 'console');
  assert.equal(p.sha, code, 'the link\'s commit, not home\'s');
  assert.equal(p.tree, g(['rev-parse', 'HEAD^{tree}'], w));
  assert.equal(p.scope, 'full');
  assert.deepEqual(p.command, ['sh', '-c', GATE]);
  assert.equal(p.dirty, false);
  assert.ok(!fs.existsSync(path.join(w, 'docs')), 'nothing of the project lands in the link');
  assert.equal(verifyJson(w).proofs.length, 0, 'uncommitted in home: no evidence yet');
  g(['add', '-A'], rw); g(['commit', '-qm', 'proof'], rw);
  const v = verifyJson(w);
  assert.equal(v.status, 0, JSON.stringify(v));
  assert.equal(v.head, code);
  assert.equal(v.records, g(['rev-parse', 'HEAD'], rw));
  assert.equal(v.proofs[0].status, 'current');
  assert.equal(v.proofs[0].citable, true);
  assert.match(v.cite[0], new RegExp(`current at ${code}$`));
  // from home: verify reads the link's ticket branch; a run refuses
  const fromHome = verifyJson(old);
  assert.equal(fromHome.ok, true);
  assert.equal(fromHome.head, code);
  const refused = runIn(old, ['test-proof', '--ticket', id], WORKER);
  assert.notEqual(refused.status, 0);
  assert.match(refused.err, /code is in console and its records in home: run it in console's checkout/);
  assert.equal(fs.readdirSync(proofs).length, 2, 'nothing written');
});

test('records in home: the link\'s code changing makes the proof stale', () => {
  write(path.join(w, 'src/main.js'), `${id} more\n`);
  g(['add', '-A'], w); g(['commit', '-qm', 'more'], w);
  const v = verifyJson(w);
  assert.equal(v.ok, false);
  assert.equal(v.proofs[0].status, 'stale');
  assert.equal(verifyJson(w, '--sha', code).proofs[0].status, 'current', '--sha names the link commit judged');
});
