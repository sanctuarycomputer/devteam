// test-proof (worker.md §6, Test proofs): a local test run kept as evidence a reviewer can cite
// instead of rerunning it. The proof records the command, the commit it ran at (or a hash of the
// uncommitted change), Node's version, the times, the exit code and the TAP counts, beside the
// output whole and its sha256, and the run is logged as a gate line carrying that hash. verify
// judges each committed proof at a head: current, stale, dirty or broken. A proof committed after a
// final verdict leaves the verdict holding, as a new review record does; a changed one voids it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, review, write } from './lib/kit.mjs';

const F = fleetFixture('test-proof');
after(() => F.done());
const ID = 'kit-01-proof';
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ID };
const proofs = path.join(F.old, `docs/devteam/project/tickets/${ID}/reviews/proofs`);
const head = () => F.g(['rev-parse', 'HEAD'], F.old);
const commit = (msg) => { F.g(['add', '-A'], F.old); F.g(['commit', '-qm', msg], F.old); return head(); };
// env -u: the runner's own NODE_TEST_CONTEXT would turn the inner node --test's TAP into its child protocol
const tapRun = ['--', 'env', '-u', 'NODE_TEST_CONTEXT', process.execPath, '--test', '--test-reporter=tap', 'src/a.test.mjs'];
const prove = () => F.run(F.old, ['test-proof', ...tapRun], WORKER);
const verify = (...a) => F.run(F.old, ['test-proof', 'verify', ID, ...a], WORKER);
const verifyJson = (...a) => { const r = verify(...a, '--json'); return { status: r.status, ...JSON.parse(r.out) }; };
const newest = (ext) => path.join(proofs, fs.readdirSync(proofs).filter((f) => f.endsWith(ext)).sort().pop());
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const tests = (body) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`;
const PASSING = tests("test('one', () => assert.ok(true));\ntest('two', () => assert.ok(true));\ntest('later', { skip: 'not yet' }, () => {});");

F.ok(F.old, ['ticket', 'add', ID, '--json', JSON.stringify({ title: ID, feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its tests pass'] })], { DEVTEAM_ROLE: 'supervisor' });
F.g(['checkout', '-qb', `ticket/${ID}`], F.old);
write(path.join(F.old, 'src/a.test.mjs'), PASSING);
write(path.join(F.old, 'src/a.mjs'), 'export const a = 1;\n');
const tested = commit('the work');

test('a passing run keeps its command, sha, Node, times, exit code, TAP counts and output hash', () => {
  const r = prove();
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /^ok 1 - one$/m, 'the output still reaches the terminal');
  const p = JSON.parse(fs.readFileSync(newest('.json'), 'utf8'));
  const tap = fs.readFileSync(newest('.tap'));
  assert.equal(p.ticket, ID);
  assert.deepEqual(p.command, tapRun.slice(1));
  assert.equal(p.sha, tested, 'the commit it ran at');
  assert.equal(p.tree, F.g(['rev-parse', 'HEAD^{tree}'], F.old));
  assert.equal(p.dirty, false);
  assert.equal(p.node, process.version);
  assert.ok(Date.parse(p.started) <= Date.parse(p.ended), `${p.started} .. ${p.ended}`);
  assert.equal(p.exit_code, 0);
  assert.deepEqual(p.counts, { tests: 3, pass: 2, fail: 0, skip: 1, todo: 0, cancelled: 0, from: 'summary' });
  assert.equal(p.output_sha256, hash(tap));
  assert.equal(path.basename(newest('.json')), `${path.basename(newest('.tap'), '.tap')}.json`);
  assert.match(path.basename(newest('.json')), new RegExp(`^\\d{8}T\\d{9}Z-${tested.slice(0, 12)}\\.json$`));
  // the run is a gate line too, carrying the output's hash
  const gates = JSON.parse(F.ok(F.old, ['log', '--type', 'gate', '--json'], WORKER));
  const g = gates.find((l) => l.id === p.log);
  assert.ok(g, `the log has the run ${p.log}`);
  assert.equal(g.proof, p.output_sha256);
  assert.equal(g.sha, tested);
  assert.equal(g.ok, true);
  assert.equal(F.run(F.old, ['log-check'], WORKER).status, 0, 'the gate line with its proof field passes the schema');
});

test('verify: nothing until committed; current at its commit and after only review records; stale once the code changes', () => {
  const none = verify();
  assert.equal(none.status, 1, 'an uncommitted proof is not evidence');
  assert.match(none.out, /no test proof/);
  commit('test proof');
  let v = verifyJson();
  assert.equal(v.status, 0, JSON.stringify(v));
  assert.equal(v.ok, true);
  assert.equal(v.proofs.length, 1);
  assert.equal(v.proofs[0].status, 'current');
  assert.equal(v.proofs[0].sha, tested);
  assert.match(verify().out, /current passed 2 pass 0 fail 1 skip/);
  write(path.join(F.old, `docs/devteam/project/tickets/${ID}/reviews/final-1.md`), review('reviewer-b', tested));
  commit('final review');
  v = verifyJson();
  assert.equal(v.proofs[0].status, 'current', 'only review records changed since');
  // --sha judges an earlier head too
  assert.equal(verifyJson('--sha', tested).proofs.length, 0, 'the proof is not committed at the commit it tested');
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 2;\n');
  const changed = commit('more work');
  v = verifyJson();
  assert.equal(v.status, 1);
  assert.equal(v.ok, false);
  assert.equal(v.proofs[0].status, 'stale');
  assert.match(v.proofs[0].why, /code changed/);
  assert.match(verify().out, /no current passing proof/);
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  assert.notEqual(head(), changed);
});

test('broken: an edited output, a recount that differs, and a hand-written proof the log never saw', () => {
  const tapFile = newest('.tap');
  const jsonFile = newest('.json');
  const keep = [fs.readFileSync(tapFile), fs.readFileSync(jsonFile)];
  try {
    // the output edited: its hash no longer matches
    fs.writeFileSync(tapFile, keep[0].toString().replace('# fail 0', '# fail 0 '));
    commit('edit the output');
    let v = verifyJson();
    assert.equal(v.proofs[0].status, 'broken');
    assert.match(v.proofs[0].why, /changed after the run/);
    assert.equal(v.ok, false);
    // the output and its hash both rewritten, counts left: the recount differs
    const forged = keep[0].toString().replace(/^# pass 2$/m, '# pass 3');
    const p = JSON.parse(keep[1].toString());
    fs.writeFileSync(tapFile, forged);
    fs.writeFileSync(jsonFile, JSON.stringify({ ...p, output_sha256: hash(Buffer.from(forged)) }));
    commit('rewrite the output and hash');
    v = verifyJson();
    assert.equal(v.proofs[0].status, 'broken');
    assert.match(v.proofs[0].why, /counts don't match/);
    // all consistent, written by hand: no gate line has that hash
    fs.writeFileSync(jsonFile, JSON.stringify({ ...p, output_sha256: hash(Buffer.from(forged)), counts: { ...p.counts, pass: 3 } }));
    commit('a hand-written proof');
    v = verifyJson();
    assert.equal(v.proofs[0].status, 'broken');
    assert.match(v.proofs[0].why, /records a different run/);
    fs.writeFileSync(jsonFile, JSON.stringify({ ...p, output_sha256: hash(Buffer.from(forged)), counts: { ...p.counts, pass: 3 }, log: 'g-20990101-000000000-nobody' }));
    commit('a hand-written proof naming no run');
    v = verifyJson();
    assert.match(v.proofs[0].why, /not in the log/);
  } finally {
    fs.writeFileSync(tapFile, keep[0]);
    fs.writeFileSync(jsonFile, keep[1]);
    commit('put the proof back');
  }
  assert.equal(verifyJson().proofs[0].status, 'current');
});

test('a failing run is recorded as failed, and a dirty run is never current', () => {
  write(path.join(F.old, 'src/a.test.mjs'), tests("test('one', () => assert.ok(true));\ntest('broken', () => assert.equal(1, 2));"));
  commit('a failing test');
  const r = prove();
  assert.equal(r.status, 1, 'the command\'s failure passes through');
  const p = JSON.parse(fs.readFileSync(newest('.json'), 'utf8'));
  assert.notEqual(p.exit_code, 0);
  assert.equal(p.counts.fail, 1);
  assert.equal(p.counts.pass, 1);
  commit('failing proof');
  let v = verifyJson();
  const latest = v.proofs.find((x) => x.sha === p.sha);
  assert.equal(latest.status, 'current');
  assert.notEqual(latest.exit_code, 0);
  assert.equal(v.ok, false, 'a current proof that failed is no pass');
  assert.match(verify().out, /FAILED \(exit/);
  // back to passing, run with an uncommitted change
  write(path.join(F.old, 'src/a.test.mjs'), PASSING);
  assert.equal(prove().status, 0);
  const d = JSON.parse(fs.readFileSync(newest('.json'), 'utf8'));
  assert.equal(d.dirty, true);
  assert.match(d.diff_sha256, /^[0-9a-f]{64}$/);
  F.g(['add', '-A', proofs], F.old); F.g(['commit', '-qm', 'dirty proof'], F.old);
  v = verifyJson();
  assert.equal(v.proofs.find((x) => x.file === path.basename(newest('.json'))).status, 'dirty');
  assert.equal(v.ok, false, 'a dirty proof is evidence of nothing at a commit');
  F.g(['checkout', '-q', '--', 'src/a.test.mjs'], F.old);
});

test('a proof committed after a final verdict keeps it holding; editing a committed proof voids it', () => {
  write(path.join(F.old, 'src/a.test.mjs'), PASSING);
  const v = commit('passing again');
  write(path.join(F.old, `docs/devteam/project/tickets/${ID}/reviews/final-2.md`), review('reviewer-b', v));
  commit('final review 2');
  assert.equal(prove().status, 0);
  commit('proof after the verdict');
  const holdsMsg = /final-2\.md: its verdict is at .* which does not hold/;
  const ct = () => F.run(F.old, ['check-ticket', ID], { DEVTEAM_ROLE: 'supervisor' });
  const before = ct();
  assert.doesNotMatch(`${before.out}\n${before.err}`, holdsMsg, 'a newly added proof is like a newly added record');
  assert.match(`${before.out}\n${before.err}`, /final-2\.md|spec\.md/, `check-ticket judged the ticket: ${before.out}`);
  const f = newest('.json');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"exit_code": 0', '"exit_code": 0 '));
  commit('edit a committed proof');
  const after2 = ct();
  assert.match(`${after2.out}\n${after2.err}`, holdsMsg, 'a changed proof voids the verdict');
});
