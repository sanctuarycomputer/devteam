// test-proof (worker.md §6, Test proofs): a local test run kept as evidence a reviewer can cite
// instead of rerunning the suite. With no command it runs the settings' test gate (a full proof); a
// named command is a partial one. The proof records the gate, the command as run, the commit it ran
// at (or a hash of the uncommitted change), Node's version, the times, the exit code and the TAP
// counts, beside the output whole, and the run is logged as a gate line carrying the sha256 of the
// whole record. verify judges each committed proof at a head: current, stale, dirty or broken;
// passed, failed or inconclusive; full or partial; the newest of a command decides. A proof
// committed after a final verdict leaves it holding only when well formed; a changed one voids it;
// a final record cites a proof by file and sha256, and check-ticket holds the cite to verify's rule.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, review, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('test-proof');
after(() => F.done());
const ID = 'kit-01-proof';
const WORKER = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: ID };
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const T = `docs/devteam/project/tickets/${ID}`;
const proofs = path.join(F.old, `${T}/reviews/proofs`);
const head = () => F.g(['rev-parse', 'HEAD'], F.old);
const commit = (msg) => { F.g(['add', '-A'], F.old); F.g(['commit', '-qm', msg], F.old); return head(); };
// env -u: the runner's own NODE_TEST_CONTEXT would turn the inner node --test's TAP into its child protocol
const SUITE = `env -u NODE_TEST_CONTEXT '${process.execPath}' --test --test-reporter=tap src/a.test.mjs`;
const tapRun = ['--', 'env', '-u', 'NODE_TEST_CONTEXT', process.execPath, '--test', '--test-reporter=tap', 'src/a.test.mjs'];
const prove = (env = {}) => F.run(F.old, ['test-proof'], { ...WORKER, ...env });
const provePartial = (cmd = tapRun) => F.run(F.old, ['test-proof', ...cmd], WORKER);
const verify = (...a) => F.run(F.old, ['test-proof', 'verify', ID, ...a], WORKER);
const verifyJson = (...a) => { const r = verify(...a, '--json'); return { status: r.status, ...JSON.parse(r.out) }; };
const newest = (ext) => path.join(proofs, fs.readdirSync(proofs).filter((f) => f.endsWith(ext)).sort().pop());
const readJson = (f) => JSON.parse(cliRead(fs.readFileSync, fs, f, 'utf8'));
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
const tests = (body) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`;
// PROOF_FAIL fails a test without changing a byte of the code: the same code, a different result
const PASSING = tests("test('one', () => assert.ok(!process.env.PROOF_FAIL));\ntest('two', () => assert.ok(true));\ntest('later', { skip: 'not yet' }, () => {});");
const byFile = (v, f) => v.proofs.find((x) => x.file === path.basename(f));
// on main, the settings' gates: what a full proof runs, and is held to
const setGates = (gates) => {
  F.g(['checkout', '-q', 'main'], F.old);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace(/"gates": \{[^}]*\}/, `"gates": ${JSON.stringify(gates)}`));
  F.g(['commit', '-qam', 'gates'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
  F.g(['checkout', '-q', `ticket/${ID}`], F.old);
};

{
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"gates": {}', `"gates": ${JSON.stringify({ test: SUITE })}`));
  F.g(['commit', '-qam', 'gates'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
}
F.ok(F.old, ['ticket', 'add', ID, '--json', JSON.stringify({ title: ID, feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['src/**'], done_when: ['its tests pass'] })], SUP);
F.g(['checkout', '-qb', `ticket/${ID}`], F.old);
write(path.join(F.old, 'src/a.test.mjs'), PASSING);
write(path.join(F.old, 'src/a.mjs'), 'export const a = 1;\n');
const tested = commit('the work');

test('a full run keeps the gate, the command as run, sha, Node, times, exit code, TAP counts and output hash, bound into its log line', () => {
  // an uncommitted review record beside it is not code: the run is clean, as verify reads it
  write(path.join(F.old, `${T}/reviews/final-9.md`), 'draft\n');
  const r = prove();
  fs.rmSync(path.join(F.old, `${T}/reviews/final-9.md`));
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /^ok 1 - one$/m, 'the output still reaches the terminal');
  assert.match(r.err, /full test proof/);
  const p = readJson(newest('.json'));
  const tap = cliRead(fs.readFileSync, fs, newest('.tap'));
  assert.equal(p.ticket, ID);
  assert.equal(p.gate, 'test');
  assert.equal(p.scope, 'full');
  assert.deepEqual(p.command, ['sh', '-c', SUITE], 'the gate\'s own command, as run');
  assert.equal(p.cwd, '.', 'at the checkout\'s root, as merge runs it');
  assert.equal(p.sha, tested, 'the commit it ran at');
  assert.equal(p.tree, F.g(['rev-parse', 'HEAD^{tree}'], F.old));
  assert.equal(p.dirty, false, 'a review record beside it is not code');
  assert.equal(p.node, process.version);
  assert.ok(Date.parse(p.started) <= Date.parse(p.ended), `${p.started} .. ${p.ended}`);
  assert.equal(p.exit_code, 0);
  assert.deepEqual(p.counts, { tests: 3, pass: 2, fail: 0, skip: 1, todo: 0, cancelled: 0, from: 'summary' });
  assert.equal(p.output_sha256, hash(tap));
  assert.equal(path.basename(newest('.json')), `${path.basename(newest('.tap'), '.tap')}.json`);
  assert.match(path.basename(newest('.json')), new RegExp(`^\\d{8}T\\d{9}Z-${tested.slice(0, 12)}\\.json$`));
  const gates = JSON.parse(F.ok(F.old, ['log', '--type', 'gate', '--json'], WORKER));
  const g = gates.find((l) => l.id === p.log);
  assert.ok(g, `the log has the run ${p.log}`);
  const { log, ...bound } = p;
  assert.equal(g.proof, hash(canon(bound)), 'the line carries the sha256 of the whole record but its own id');
  assert.equal(g.sha, tested);
  assert.equal(g.ok, true);
  assert.equal(g.created_by ?? g.by, p.by);
  assert.equal(g.proof_cmd, hash(canon({ command: p.command, cwd: '.' })), 'the line names the command and folder, so an uncommitted run of it still counts');
  assert.equal(g.proof_passed, true);
  assert.equal(F.run(F.old, ['log-check'], WORKER).status, 0, 'the gate line with its proof field passes the schema');
});

test('verify: nothing until committed; current at its commit and after only review records, with the line to cite it by; stale once the code changes', () => {
  const none = verify();
  assert.equal(none.status, 1, 'an uncommitted proof is not evidence');
  assert.match(none.out, /no test proof/);
  commit('test proof');
  let v = verifyJson();
  assert.equal(v.status, 0, JSON.stringify(v));
  assert.equal(v.ok, true);
  assert.equal(v.proofs.length, 1);
  assert.equal(v.proofs[0].status, 'current');
  assert.equal(v.proofs[0].result, 'passed');
  assert.equal(v.proofs[0].scope, 'full');
  assert.equal(v.proofs[0].sha, tested);
  assert.equal(v.proofs[0].json_sha256, hash(cliRead(fs.readFileSync, fs, newest('.json'))));
  assert.deepEqual(v.cite, [`- Test proof: ${path.basename(newest('.json'))} sha256:${v.proofs[0].json_sha256} (gate test: \`sh -c ${SUITE}\`) current at ${head()}`]);
  const text = verify().out;
  assert.match(text, /current passed full 2 pass 0 fail 1 skip/);
  assert.match(text, /still runs at least one test command itself/);
  write(path.join(F.old, `${T}/reviews/final-1.md`), review('reviewer-b', tested));
  commit('final review');
  v = verifyJson();
  assert.equal(v.proofs[0].status, 'current', 'only review records changed since');
  assert.equal(verifyJson('--sha', tested).proofs.length, 0, 'the proof is not committed at the commit it tested');
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 2;\n');
  const changed = commit('more work');
  v = verifyJson();
  assert.equal(v.status, 1);
  assert.equal(v.ok, false);
  assert.equal(v.proofs[0].status, 'stale');
  assert.match(v.proofs[0].why, /code changed/);
  assert.match(verify().out, /no citable proof/);
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  assert.notEqual(head(), changed);
});

test('broken: an edited output, a recount, a hand-written proof, any field of the record edited, a renamed file, another ticket\'s', () => {
  const tapFile = newest('.tap');
  const jsonFile = newest('.json');
  const keep = [cliRead(fs.readFileSync, fs, tapFile), cliRead(fs.readFileSync, fs, jsonFile)];
  const p = JSON.parse(keep[1].toString());
  const broken = (why) => { const v = verifyJson(); const x = v.proofs.find((y) => y.status === 'broken'); assert.ok(x, JSON.stringify(v)); assert.match(x.why, why); assert.equal(v.ok, false); return v; };
  const writeJson = (o) => fs.writeFileSync(jsonFile, `${JSON.stringify(o, null, 2)}\n`);
  try {
    // the output edited: its hash no longer matches
    fs.writeFileSync(tapFile, keep[0].toString().replace('# fail 0', '# fail 0 '));
    commit('edit the output');
    broken(/changed after the run/);
    // the output and its hash both rewritten, counts left: the recount differs
    const forged = keep[0].toString().replace(/^# pass 2$/m, '# pass 3');
    fs.writeFileSync(tapFile, forged);
    writeJson({ ...p, output_sha256: hash(Buffer.from(forged)) });
    commit('rewrite the output and hash');
    broken(/counts don't match/);
    // all consistent, written by hand: no gate line binds that record
    writeJson({ ...p, output_sha256: hash(Buffer.from(forged)), counts: { ...p.counts, pass: 3 } });
    commit('a hand-written proof');
    broken(/records a different run/);
    writeJson({ ...p, output_sha256: hash(Buffer.from(forged)), counts: { ...p.counts, pass: 3 }, log: 'g-20990101-000000000-nobody' });
    commit('a hand-written proof naming no run');
    broken(/not in the log/);
    fs.writeFileSync(tapFile, keep[0]);
    // each field the log line binds, edited alone: the command relabelled, Node, the tree, the end, the writer, the gate, the scope
    for (const edit of [{ command: ['sh', '-c', 'pnpm test --everything'] }, { node: 'v99.0.0' }, { tree: '0'.repeat(40) }, { ended: '2099-01-01T00:00:00.000Z' }, { by: 'someone-else' }, { gate: 'lint' }, { scope: 'partial' }, { dirty: true }]) {
      writeJson({ ...p, ...edit });
      commit(`edit ${Object.keys(edit)[0]}`);
      broken(/records a different run/);
    }
    // the start moved: the file's stamp no longer matches it
    writeJson({ ...p, started: '2020-01-01T00:00:00.000Z' });
    commit('edit started');
    broken(/start time does not match its file name/);
    // another ticket's proof
    writeJson({ ...p, ticket: 'kit-99-other' });
    commit('another ticket\'s');
    broken(/it is kit-99-other's proof, not kit-01-proof's/);
    // the file renamed to another commit's sha12
    writeJson(p);
    const renamed = path.join(proofs, path.basename(jsonFile).replace(/-[0-9a-f]{12}\.json$/, `-${'a'.repeat(12)}.json`));
    fs.renameSync(jsonFile, renamed);
    commit('renamed');
    broken(/its sha does not match its file name/);
    fs.renameSync(renamed, jsonFile);
  } finally {
    fs.writeFileSync(tapFile, keep[0]);
    fs.writeFileSync(jsonFile, keep[1]);
    commit('put the proof back');
  }
  assert.equal(verifyJson().proofs[0].status, 'current');
  assert.equal(verifyJson().ok, true);
});

test('passed needs exit 0, TAP, no failure or cancellation and a pass: an exit swallowed, no TAP, a cancelled test and nothing passing are no pass', () => {
  const result = (cmd) => {
    provePartial(['--', 'sh', '-c', cmd]);
    const f = newest('.json');
    commit(`proof of ${cmd}`);
    return byFile(verifyJson(), f);
  };
  const swallowed = result("printf 'ok 1 - a\\nnot ok 2 - b\\n# tests 2\\n# pass 1\\n# fail 1\\n'; exit 0");
  assert.equal(swallowed.exit_code, 0);
  assert.equal(swallowed.counts.fail, 1);
  assert.equal(swallowed.result, 'failed', 'its own TAP says a test failed');
  assert.equal(result('true').result, 'inconclusive', 'exit 0 with no TAP proves no test ran');
  assert.equal(result("printf '# tests 1\\n# pass 1\\n# fail 0\\n# cancelled 1\\n'").result, 'failed', 'a cancelled test is no pass');
  assert.equal(result("printf 'ok 1 - a # SKIP\\n'").result, 'inconclusive', 'nothing passed');
  // a test that prints "pass 5" shows as a lone "# pass 5" under the TAP reporter: not a summary block
  const lone = result("printf '# pass 5\\nok 1 - a\\n# tests 1\\n# pass 1\\n# fail 0\\n'");
  assert.equal(lone.counts.pass, 1, 'a lone "# pass N" line adds nothing');
  assert.equal(lone.counts.tests, 1);
  const fine = result("printf 'ok 1 - a\\n# tests 1\\n# pass 1\\n# fail 0\\n'");
  assert.equal(fine.result, 'passed');
  assert.equal(fine.scope, 'partial', 'a named command is partial, however its output reads');
  assert.equal(fine.citable, false, 'a partial proof is never cited as the suite');
  const v = verifyJson();
  assert.equal(v.ok, true, 'the full proof still stands');
  assert.equal(v.proofs.filter((x) => x.citable).length, 1);
});

test('the newest current proof of a command decides: a pass under a newer failure counts for nothing, a newer pass over an old failure does', () => {
  assert.equal(prove({ PROOF_FAIL: '1' }).status, 1, 'the same code, failing now');
  const failing = newest('.json');
  commit('a failing run of the same code');
  let v = verifyJson();
  assert.equal(byFile(v, failing).result, 'failed');
  const older = v.proofs.find((x) => x.scope === 'full' && x.result === 'passed');
  assert.equal(older.superseded_by, path.basename(failing));
  assert.equal(older.citable, false);
  assert.equal(v.ok, false, 'the newer failure wins');
  assert.match(verify().out, /superseded by the newer/);
  assert.equal(prove().status, 0);
  const passing = newest('.json');
  commit('passing again');
  v = verifyJson();
  assert.equal(byFile(v, passing).citable, true);
  assert.equal(byFile(v, failing).superseded_by, path.basename(passing));
  assert.equal(v.ok, true);
});

test('a full proof is held to the gate on main: once its command changes there, the proof is partial', () => {
  setGates({ test: `${SUITE} --test-name-pattern=one` });
  try {
    const v = verifyJson();
    assert.equal(v.ok, false);
    const p = v.proofs.find((x) => x.command[0] === 'sh' && x.command[1] === '-c' && x.command[2] === SUITE && !x.superseded_by);
    assert.equal(p.scope, 'partial');
    assert.match(p.scope_why, /gate's command on main is now/);
  } finally { setGates({ test: SUITE }); }
  assert.equal(verifyJson().ok, true);
});

test('a dirty run, and one whose tree or HEAD changed while it ran, is never current', () => {
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 3;\n');
  assert.equal(prove().status, 0);
  const d = readJson(newest('.json'));
  assert.equal(d.dirty, true);
  assert.match(d.diff_sha256, /^[0-9a-f]{64}$/);
  F.g(['add', '-A', proofs], F.old); F.g(['commit', '-qm', 'dirty proof'], F.old);
  assert.equal(byFile(verifyJson(), newest('.json')).status, 'dirty');
  F.g(['checkout', '-q', '--', 'src/a.mjs'], F.old);
  // clean before and after, but the tree left changed by the run
  provePartial(['--', 'sh', '-c', `${SUITE}; echo '// touched' >> src/a.mjs`]);
  const t = readJson(newest('.json'));
  assert.equal(t.dirty, true);
  assert.equal(t.changed_during_run, true);
  assert.equal(t.diff_sha256, undefined, 'clean when it started');
  F.g(['add', '-A', proofs], F.old); F.g(['commit', '-qm', 'tree changed during the run'], F.old);
  const x = byFile(verifyJson(), newest('.json'));
  assert.equal(x.status, 'dirty');
  assert.match(x.why, /changed while it ran/);
  F.g(['checkout', '-q', '--', 'src/a.mjs'], F.old);
  // HEAD moved by the run
  provePartial(['--', 'sh', '-c', `${SUITE}; git commit -q --allow-empty -m moved`]);
  const m = readJson(newest('.json'));
  assert.equal(m.changed_during_run, true);
  assert.equal(m.dirty, true);
  F.g(['add', '-A', proofs], F.old); F.g(['commit', '-qm', 'HEAD moved during the run'], F.old);
  assert.equal(verifyJson().ok, true, 'the clean full proof still stands');
  // a lasting edit hidden from git status by an index flag (B-N1): the run is dirty all the same
  for (const flag of ['skip-worktree', 'assume-unchanged']) {
    F.g(['update-index', `--${flag}`, 'src/a.mjs'], F.old);
    write(path.join(F.old, 'src/a.mjs'), 'export const a = 4;\n');
    assert.equal(F.g(['status', '--porcelain'], F.old), '', `${flag}: git status sees nothing`);
    provePartial();
    const h = readJson(newest('.json'));
    assert.equal(h.dirty, true, `${flag}: a marked file makes the run dirty`);
    for (const f of [newest('.json'), newest('.tap')]) fs.rmSync(f);
    F.g(['update-index', `--no-${flag}`, 'src/a.mjs'], F.old);
    F.g(['checkout', '-q', '--', 'src/a.mjs'], F.old);
  }
  assert.equal(F.g(['status', '--porcelain'], F.old), '');
});

test('test-proof refuses an unknown ticket, and a missing suite', () => {
  const r = F.run(F.old, ['test-proof', '--ticket', 'kit-77-nope'], WORKER);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /no ticket kit-77-nope/);
  assert.ok(!fs.existsSync(path.join(F.old, 'docs/devteam/project/tickets/kit-77-nope')), 'nothing written for it');
  const g = F.run(F.old, ['test-proof', '--gate', 'lint'], WORKER);
  assert.notEqual(g.status, 0);
  assert.match(g.err, /no lint gate in settings on main/);
});

test('verdicts: an added proof keeps one only when well formed; any edit voids; a cite names its proof by sha256 and is held to verify\'s rule', () => {
  write(path.join(F.old, 'src/a.test.mjs'), PASSING);
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 5;\n');
  const v = commit('the code reviewed');
  const holdsMsg = /final-2\.md: its verdict is at .* which does not hold/;
  const ct = () => { const r = F.run(F.old, ['check-ticket', ID], SUP); return `${r.out}\n${r.err}`; };
  write(path.join(F.old, `${T}/reviews/final-2.md`), review('reviewer-b', v));
  commit('final review 2');
  assert.equal(prove().status, 0);
  const json = newest('.json');
  commit('proof after the verdict');
  const before = ct();
  assert.doesNotMatch(before, holdsMsg, 'a newly added, well-formed proof is like a newly added record');
  assert.match(before, /final-2\.md|spec\.md/, `check-ticket judged the ticket: ${before}`);
  const keep = cliRead(fs.readFileSync, fs, json, 'utf8');
  // a blank line added: a record may lose or gain those (fillInOnly); a proof may not
  fs.writeFileSync(json, `${keep}\n`);
  commit('a blank line in a committed proof');
  assert.match(ct(), holdsMsg, 'a changed proof voids the verdict');
  fs.writeFileSync(json, keep);
  commit('put it back');
  assert.doesNotMatch(ct(), holdsMsg, 'an edit and its exact revert change nothing');
  // a hand-written proof added after the verdict is no record
  const fake = path.join(proofs, `20990101T000000000Z-${v.slice(0, 12)}.json`);
  fs.writeFileSync(fake, keep.replace(/"started": "[^"]*"/, '"started": "2099-01-01T00:00:00.000Z"'));
  commit('a broken proof after the verdict');
  assert.match(ct(), holdsMsg, 'a broken proof added after the verdict voids it');
  fs.rmSync(fake);
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  fs.rmSync(path.join(F.old, `${T}/reviews/final-2.md`));
  commit('drop final-2');

  // the cite: the proof the record names, by its bytes' sha256, current at the commit reviewed
  assert.equal(provePartial().status, 0);
  const w = commit('a partial proof too');
  const vj = verifyJson('--sha', w);
  assert.equal(vj.ok, true, JSON.stringify(vj));
  const cited = vj.proofs.find((x) => x.citable);
  const final3 = (line) => { write(path.join(F.old, `${T}/reviews/final-3.md`), `${line}\n${review('reviewer-c', w)}`); commit('final review 3'); const out = ct(); F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old); return out; };
  assert.doesNotMatch(final3(vj.cite[0]), /test proof/i, 'the line verify prints is a good cite');
  assert.match(final3(`- Test proof: ${cited.file} sha256:${'0'.repeat(64)}`), new RegExp(`its test proof ${cited.file} isn't the one it names`));
  assert.match(final3(`- Test proof: ${cited.file}`), /doesn't name a proof by file and sha256/);
  assert.match(final3(`- Test proof: 20990101T000000000Z-${'b'.repeat(12)}.json sha256:${'0'.repeat(64)}`), /is not committed at this head/);
  const partial = vj.proofs.find((x) => x.scope === 'partial' && x.status === 'current' && x.result === 'passed' && !x.superseded_by);
  assert.match(final3(`- Test proof: ${partial.file} sha256:${partial.json_sha256}`), /is no evidence at .*partial/);
  const stale = vj.proofs.find((x) => x.status === 'stale');
  assert.match(final3(`- Test proof: ${stale.file} sha256:${stale.json_sha256}`), /is no evidence at .*stale/);
});
