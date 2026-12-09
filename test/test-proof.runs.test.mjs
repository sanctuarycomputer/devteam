// test-proof's runs (worker.md §6): a gate runs at the checkout's root with merge's env; only the
// test gate is the full suite; a newer run of the same command at the same code that disagrees
// supersedes a proof, counted from the log's gate lines whether or not its files were committed; a
// newer run that agrees supersedes nothing; a cite is judged at the verdict's commit; on a forge's CI
// a proof whose run hasn't landed is unverifiable, not broken; a forged record is still judged.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fleetFixture, review, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('test-proof-runs');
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
const prove = (env = {}) => F.run(F.old, ['test-proof'], { ...WORKER, ...env });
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
commit('the work');

// From a subfolder, as a worker in src/ would: the gate still runs at the checkout's root, with the
// env merge gives a ticket's gates
const proveIn = (cwd, args, env = {}) => { const r = runNode(path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), args, { cwd, env: F.env({ ...WORKER, ...env }) }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
const ENVCHECK = `test "$DEVTEAM_GATE_TICKET" = "${ID}" && test "$(pwd -P)" = "$(git rev-parse --show-toplevel)" && printf 'ok 1 - env\\n# tests 1\\n# pass 1\\n# fail 0\\n'`;

// the pattern before the file: Node 18 and 20 pass what follows a file to the test, not to node
test('a gate runs at the checkout\'s root with merge\'s env, from any folder; only the test gate is the full suite', () => {
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 6;\n');
  commit('code for the root run');
  // SUITE names src/a.test.mjs from the root: run in src/, it would find no file
  const r = proveIn(path.join(F.old, 'src'), ['test-proof']);
  assert.equal(r.status, 0, r.err);
  const p = readJson(newest('.json'));
  assert.equal(p.cwd, '.');
  assert.equal(p.scope, 'full');
  assert.equal(p.counts.pass, 2);
  setGates({ test: SUITE, envcheck: ENVCHECK, smoke: SUITE.replace('--test-reporter=tap', '--test-reporter=tap --test-name-pattern=two') });
  try {
    const e = proveIn(path.join(F.old, 'src'), ['test-proof', '--gate', 'envcheck']);
    assert.equal(e.status, 0, `merge's env and folder: ${e.out}\n${e.err}`);
    const pe = readJson(newest('.json'));
    assert.equal(pe.gate, 'envcheck');
    assert.equal(pe.scope, 'partial', 'another gate is not the full suite');
    // a named command runs where it is named, and records the folder
    const n = proveIn(path.join(F.old, 'src'), ['test-proof', '--', 'sh', '-c', "printf 'ok 1 - a\\n# tests 1\\n# pass 1\\n# fail 0\\n'"]);
    assert.equal(n.status, 0, n.err);
    assert.equal(readJson(newest('.json')).cwd, 'src');
    commit('proofs from src/');
    // A-I3: a smoke pass, then the test gate failing at the same code: nothing citable
    write(path.join(F.old, 'src/a.mjs'), 'export const a = 7;\n');
    commit('code for the smoke run');
    assert.equal(prove().status, 0);
    commit('a test-gate pass');
    assert.equal(F.run(F.old, ['test-proof', '--gate', 'smoke'], WORKER).status, 0);
    const smoke = newest('.json');
    assert.equal(readJson(smoke).scope, 'partial', 'recorded partial: only the test gate is the full suite');
    commit('a smoke pass');
    assert.equal(prove({ PROOF_FAIL: '1' }).status, 1);
    commit('the test gate failing');
    const v = verifyJson();
    const s = byFile(v, smoke);
    assert.equal(s.gate, 'smoke');
    assert.equal(s.result, 'passed');
    assert.equal(s.scope, 'partial');
    assert.equal(s.citable, false, 'a smoke pass is never cited as the suite');
    assert.equal(v.ok, false, `the test gate failed at this code: ${JSON.stringify(v.proofs.map((x) => [x.gate, x.result, x.superseded_by]))}`);
    assert.equal(v.cite, undefined);
  } finally { setGates({ test: SUITE }); }
});

test('a newer failing run at the same code supersedes a pass though its proof was thrown away or deleted; a newer pass that agrees does not', () => {
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 8;\n');
  commit('code for the log runs');
  assert.equal(prove().status, 0);
  const p1 = newest('.json');
  commit('a pass');
  assert.equal(verifyJson().ok, true);
  // agreeing: a second pass of the same command supersedes nothing
  assert.equal(prove().status, 0);
  const p2 = newest('.json');
  commit('another pass');
  let v = verifyJson();
  assert.equal(byFile(v, p1).citable, true, 'a newer pass that agrees leaves the older citable');
  assert.equal(byFile(v, p2).citable, true);
  // a failing run whose files are thrown away: its gate line is in the log
  assert.equal(prove({ PROOF_FAIL: '1' }).status, 1);
  const gone = [newest('.json'), newest('.tap')];
  for (const f of gone) fs.rmSync(f);
  v = verifyJson();
  assert.equal(v.ok, false, 'a thrown-away failure still counts');
  assert.match(byFile(v, p2).superseded_by, /^run [a-z]+-\S+ \(in the log/);
  assert.match(verify().out, /superseded by the newer run [a-z]+-/);
  // passing again
  assert.equal(prove().status, 0);
  const p3 = newest('.json');
  commit('passing again');
  v = verifyJson();
  assert.equal(byFile(v, p3).citable, true, JSON.stringify(v.proofs.map((x) => [x.file, x.status, x.result, x.scope, x.ended, x.superseded_by])));
  assert.equal(byFile(v, p1).citable, false);
  // a failure committed, then git rm'd: still in the log
  assert.equal(prove({ PROOF_FAIL: '1' }).status, 1);
  const f = [newest('.json'), newest('.tap')];
  commit('a failure');
  assert.equal(byFile(verifyJson(), p3).superseded_by, path.basename(f[0]));
  F.g(['rm', '-q', ...f], F.old);
  commit('the failure deleted');
  v = verifyJson();
  assert.equal(v.ok, false, 'deleting the failing proof does not hide its run');
  assert.match(byFile(v, p3).superseded_by, /^run [a-z]+-/);
  // a failure on a dirty tree tested no commit: it supersedes nothing
  assert.equal(prove().status, 0);
  commit('passing once more');
  assert.equal(verifyJson().ok, true);
  write(path.join(F.old, 'src/scratch.txt'), 'x\n');
  assert.equal(prove({ PROOF_FAIL: '1' }).status, 1);
  for (const x of [newest('.json'), newest('.tap'), path.join(F.old, 'src/scratch.txt')]) fs.rmSync(x);
  assert.equal(verifyJson().ok, true, 'a dirty failing run counts for nothing');
});

test('a cite: judged at the verdict\'s commit, kept by a newer agreeing proof (a second reviewer\'s, a worker\'s rerun), voided by a newer disagreeing run; on a forge\'s CI an unlanded run is unverifiable, not broken', () => {
  const ct = () => { const r = F.run(F.old, ['check-ticket', ID], SUP); return `${r.out}\n${r.err}`; };
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 9;\n');
  commit('code for the cite');
  assert.equal(prove().status, 0);
  const w = commit('the proof');
  const vj = verifyJson();
  assert.equal(vj.ok, true, JSON.stringify(vj));
  write(path.join(F.old, `${T}/reviews/final-3.md`), `${vj.cite[0]}\n${review('reviewer-c', w)}`);
  commit('final review 3, citing');
  const holds = /final-3\w?\.md: its verdict is at .* which does not hold/;
  let out = ct();
  assert.doesNotMatch(out, /test proof/i, out);
  assert.doesNotMatch(out, holds);
  // a second reviewer's own proof, committed beside its record: agrees
  assert.equal(prove().status, 0);
  write(path.join(F.old, `${T}/reviews/final-3b.md`), review('reviewer-d', w));
  commit('final review 3b with its own proof');
  out = ct();
  assert.doesNotMatch(out, /test proof/i, `a newer agreeing proof leaves the cite standing: ${out}`);
  assert.doesNotMatch(out, holds);
  // a worker's rerun, committed alone: agrees
  assert.equal(prove().status, 0);
  commit('a worker rerun');
  out = ct();
  assert.doesNotMatch(out, /test proof/i, out);
  assert.doesNotMatch(out, holds);

  // a forge's CI reads only the landed log: the worker's live log set aside, as check-pr sees it there
  const live = path.join(F.old, `docs/devteam/run/log/${ID}.jsonl`);
  const aside = `${live}.aside`;
  const body = path.join(F.base, 'pr-body.md');
  fs.writeFileSync(body, 'Summary.\n\n## One-way doors\n\nNone.\n');
  const checkPr = () => { const r = F.run(F.old, ['check-pr', '--head-ref', `ticket/${ID}`, '--sha', head(), '--title', `${ID}: ${ID}`, '--body-file', body], SUP); return `${r.out}\n${r.err}`; };
  const onBox = checkPr();
  assert.doesNotMatch(onBox, /test proof|unverifiable/i, onBox);
  fs.renameSync(live, aside);
  try {
    const ci = checkPr();
    assert.doesNotMatch(ci, /does not hold/, `an added proof whose run has not landed keeps the verdict on CI: ${ci}`);
    assert.doesNotMatch(ci, /is no evidence|broken|by hand/, ci);
    assert.match(ci, /final-3\.md: its test proof \S+: its run \([a-z]+-\S+\) is not in the landed log[^\n]*unverifiable there until the log lands/, ci);
    const box = verifyJson().proofs.find((x) => x.status === 'broken');
    assert.match(box?.why ?? '', /is not in the log this checkout reads/, 'on the box, reading the log, a proof is still held to its line');
    assert.doesNotMatch(box.why, /by hand/, 'a missing line is not called hand-written');
  } finally { fs.renameSync(aside, live); }

  // main merged in after the verdict, with a code change: the cite is judged at the verdict's commit
  const before = head();
  F.g(['checkout', '-q', 'main'], F.old);
  write(path.join(F.old, 'lib/main-only.mjs'), 'export const m = 1;\n');
  F.g(['add', '-A'], F.old); F.g(['commit', '-qm', 'main moves on'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
  F.g(['checkout', '-q', `ticket/${ID}`], F.old);
  F.g(['merge', '-q', '--no-edit', 'main'], F.old);
  out = ct();
  assert.doesNotMatch(out, holds, out);
  assert.doesNotMatch(out, /test proof/i, `the cite holds at the verdict's commit: ${out}`);
  assert.equal(byFile(verifyJson(), path.join(proofs, vj.proofs.find((x) => x.citable).file)).status, 'stale', 'verify at the merged head calls it stale');
  F.g(['reset', '-q', '--hard', before], F.old);

  // a worker's rerun that fails at the same code: the cite is voided, and stays so once the proof is dropped
  assert.equal(prove({ PROOF_FAIL: '1' }).status, 1);
  commit('a failing rerun');
  assert.match(ct(), /final-3\.md: its test proof \S+ is no evidence at .*superseded by the newer \d{8}T/);
  F.g(['reset', '-q', '--hard', 'HEAD~1'], F.old);
  assert.match(ct(), /final-3\.md: its test proof \S+ is no evidence at .*superseded by the newer run [a-z]+-/, 'the log still holds the failing run');
});

// worker.md §6: a proof is evidence a run happened, not a signature. A session that appends to its
// own log can forge one; what verify still holds a forged one to is the rule: only a test-gate run at
// the checkout's root is the full suite.
test('a record forged with a log line of its own is still judged: another gate, or another folder, is partial', () => {
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 10;\n');
  commit('code for the forgery');
  assert.equal(prove().status, 0);
  const real = readJson(newest('.json'));
  const tapBytes = cliRead(fs.readFileSync, fs, newest('.tap'));
  commit('a real full proof');
  const live = path.join(F.old, `docs/devteam/run/log/${ID}.jsonl`);
  const line = cliRead(fs.readFileSync, fs, live, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === real.log);
  assert.ok(line, 'the real run\'s line');
  const forge = (edit, n) => {
    const started = new Date(Date.parse(real.started) + n).toISOString();
    const base = `${started.replace(/[-:]/g, '').replace('.', '')}-${real.sha.slice(0, 12)}`;
    const rec = { ...real, ...edit, started, output: `${base}.tap` };
    delete rec.log;
    const at = new Date(Date.parse(line.at) + n).toISOString();
    // an id as appendLog writes one: <prefix>-<date>-<time with ms>-<writer>, from its at
    const id = real.log.replace(/-\d{8}-\d{9}-/, `-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-`);
    fs.appendFileSync(live, `${JSON.stringify({ ...line, id, at, gate: rec.gate, proof: hash(canon(rec)), proof_cmd: hash(canon({ command: rec.command, cwd: rec.cwd })) })}\n`);
    fs.writeFileSync(path.join(proofs, `${base}.tap`), tapBytes);
    fs.writeFileSync(path.join(proofs, `${base}.json`), `${JSON.stringify({ ...rec, log: id }, null, 2)}\n`);
    return `${base}.json`;
  };
  const otherGate = forge({ gate: 'smoke' }, 7);
  const otherFolder = forge({ cwd: 'src' }, 9);
  commit('forged proofs');
  const v = verifyJson();
  const g = byFile(v, path.join(proofs, otherGate));
  assert.equal(g.status, 'current', `the forgery reads as a real run: ${JSON.stringify(g)}`);
  assert.equal(g.scope, 'partial');
  assert.match(g.scope_why, /smoke gate is not the full suite/);
  const f = byFile(v, path.join(proofs, otherFolder));
  assert.equal(f.status, 'current', JSON.stringify(f));
  assert.equal(f.scope, 'partial');
  assert.match(f.scope_why, /run in src, not at the checkout's root/);
});

// B-F1: the log keeps every proof run of every ticket, ever. verify asks git only about recent runs
// of a command a current proof ran (newer than the oldest such proof), once a commit, so its cost is
// bounded by those, not by the log's age. And a newer failing run at other code supersedes nothing.
test('old log runs and other commands\' runs cost no git; a newer failing run at other code leaves a pass citable', () => {
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 11;\n');
  const other = commit('code a failing run elsewhere tested');
  write(path.join(F.old, 'src/a.mjs'), 'export const a = 12;\n');
  commit('code for the cost run');
  assert.equal(prove().status, 0);
  const real = readJson(newest('.json'));
  commit('a pass');
  const live = path.join(F.old, `docs/devteam/run/log/${ID}.jsonl`);
  const line = cliRead(fs.readFileSync, fs, live, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === real.log);
  assert.ok(line, 'the real run\'s line');
  const at0 = Date.parse(real.started) - 90 * 86400000;
  const fake = (i) => crypto.createHash('sha1').update(`old-${i}`).digest('hex');
  const lineAt = (at, edit) => ({ ...line, id: line.id.replace(/-\d{8}-\d{9}-/, `-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-`), at, ...edit });
  // 400 old runs: half of this very command, half of other tickets' commands, each at its own commit, all failing
  const old = [];
  for (let i = 0; i < 400; i++) {
    const at = new Date(at0 + i * 1000).toISOString();
    old.push(JSON.stringify(lineAt(at, { sha: fake(i), ok: false, proof_passed: false, proof: hash(`p${i}`), ...(i % 2 ? { proof_cmd: hash(`cmd${i}`) } : {}) })));
  }
  // and a newer failing run of the same command at other code (another ticket's, or before main came in)
  // (two of them: git is asked about their commit once)
  const newer = [1000, 2000].map((d) => JSON.stringify(lineAt(new Date(Date.now() + d).toISOString(), { sha: other, ok: false, proof_passed: false, proof: hash(`newer${d}`) })));
  fs.appendFileSync(live, `${[...old, ...newer].join('\n')}\n`);
  const r = F.run(F.old, ['test-proof', 'verify', ID, '--json'], { ...WORKER, DEVTEAM_TEST_PROOF_TRACE: '1' });
  const v = JSON.parse(r.out);
  const p = byFile(v, path.join(proofs, path.basename(newest('.json'))));
  assert.equal(p.citable, true, `a failing run at other code supersedes nothing: ${p.superseded_by}`);
  assert.equal(v.ok, true);
  const probes = r.err.split('\n').filter((l) => l.startsWith('proof code probe ')).map((l) => l.slice(17));
  const fakes = new Set(old.map((o) => JSON.parse(o).sha));
  assert.equal(probes.filter((s) => fakes.has(s)).length, 0, 'no git for a run older than every current proof, or of another command');
  assert.equal(probes.filter((s) => s === other).length, 1, 'the newer run of the command, at other code, is asked about once');
  assert.equal(new Set(probes).size, probes.length, 'each commit is asked about once');
  // the committed proofs at earlier commits, each once, and the newer run: nothing that grows with the log
  const committed = new Set(v.proofs.map((x) => x.sha).filter((s) => s !== v.head));
  assert.ok(probes.length <= committed.size + 1, `${probes.length} probes for ${committed.size} earlier proof commits`);
});

// b4 N1: every ticket's full proof runs the same command (the test gate at the root), so other
// tickets' runs made after this ticket's proof pass the cheap filter. Their commits are asked about
// together, in a fixed number of git calls however many there are, not a call or two each; and the
// answer is the one asking one by one would give.
test('hundreds of newer runs of the same command by other tickets cost a fixed number of git calls', () => {
  assert.equal(prove().status, 0);
  const real = readJson(newest('.json'));
  const at = head();
  commit('a pass for the fleet run');
  const live = path.join(F.old, `docs/devteam/run/log/${ID}.jsonl`);
  const line = cliRead(fs.readFileSync, fs, live, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((l) => l.id === real.log);
  assert.ok(line, 'the real run\'s line');
  // 200 real commits of other code, in one fast-import, and 200 not in this clone
  const n = 200;
  let fi = '';
  for (let i = 0; i < n; i++) {
    const body = `export const a = ${1000 + i};\n`;
    fi += `commit refs/test/fleet\nmark :${i + 1}\ncommitter t <t@t> ${1700000000 + i} +0000\ndata 1\nx\n${i ? `from :${i}` : `from ${at}`}\nM 100644 inline src/a.mjs\ndata ${Buffer.byteLength(body)}\n${body}\n`;
  }
  const imp = spawnSync('git', ['fast-import', '--quiet', `--export-marks=${path.join(F.old, '.git', 'fleet-marks')}`], { cwd: F.old, input: fi, encoding: 'utf8' });
  assert.equal(imp.status, 0, imp.stderr);
  const real200 = cliRead(fs.readFileSync, fs, path.join(F.old, '.git', 'fleet-marks'), 'utf8').trim().split('\n').map((l) => l.split(' ')[1]);
  assert.equal(real200.length, n);
  const gone = Array.from({ length: n }, (_, i) => crypto.createHash('sha1').update(`gone-${i}`).digest('hex'));
  // written by another ticket, in its own log file, each newer than the pass and failing
  const OTHER = 'kit-02-other';
  const t0 = Date.now() + 1000;
  const otherLine = (sha, a, proof) => JSON.stringify({ ...line, id: line.id.replace(/-\d{8}-\d{9}-.*$/, `-${a.slice(0, 10).replace(/-/g, '')}-${a.slice(11, 23).replace(/[:.]/g, '')}-${OTHER}`), at: a, by: OTHER, ...('created_by' in line ? { created_by: OTHER } : {}), sha, ok: false, proof_passed: false, proof: hash(proof) });
  const lines = [...real200, ...gone].map((sha, i) => otherLine(sha, new Date(t0 + i).toISOString(), `fleet${i}`));
  fs.writeFileSync(path.join(F.old, `docs/devteam/run/log/${OTHER}.jsonl`), `${lines.join('\n')}\n`);
  const r = F.run(F.old, ['test-proof', 'verify', ID, '--json'], { ...WORKER, DEVTEAM_TEST_PROOF_TRACE: '1' });
  const v = JSON.parse(r.out);
  const p = byFile(v, path.join(proofs, path.basename(newest('.json'))));
  assert.equal(p.citable, true, `failing runs at other code supersede nothing: ${p.superseded_by}`);
  assert.equal(v.ok, true);
  const probes = new Set(r.err.split('\n').filter((l) => l.startsWith('proof code probe ')).map((l) => l.slice(17)));
  assert.ok([...real200, ...gone].every((s) => probes.has(s)), 'the other tickets\' runs pass the cheap filter: their commits are asked about');
  const calls = r.err.split('\n').filter((l) => l.startsWith('proof code git '));
  const one = calls.filter((l) => l === 'proof code git one').length;
  const batched = calls.filter((l) => l !== 'proof code git one');
  // one call per earlier committed proof's commit (judged one by one), and two for the log's runs
  const committed = new Set(v.proofs.map((x) => x.sha).filter((s) => s !== v.head));
  assert.ok(one <= committed.size, `${one} single probes for ${committed.size} earlier proof commits: the log's runs were asked about one by one`);
  // (two calls, each for at least these runs' commits: earlier tests' runs may be recent enough too)
  assert.equal(batched.length, 2, `the log's runs, in two calls: ${batched.slice(0, 5).join('; ')}`);
  const [, catN] = batched[0].match(/^proof code git cat-file (\d+)$/) ?? [];
  const [, diffN] = batched[1].match(/^proof code git diff-tree (\d+)$/) ?? [];
  assert.ok(Number(catN) >= 2 * n && Number(diffN) >= n && Number(diffN) < Number(catN), batched.join('; '));
  // the batch answers as one by one would: another ticket's failing run at another commit with this
  // very code (an empty commit on the head) supersedes the pass
  const same = spawnSync('git', ['commit-tree', `${v.head}^{tree}`, '-p', v.head, '-m', 'same code'], { cwd: F.old, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).stdout.trim();
  assert.match(same, /^[0-9a-f]{40}$/);
  fs.appendFileSync(path.join(F.old, `docs/devteam/run/log/${OTHER}.jsonl`), `${otherLine(same, new Date(t0 + 5000).toISOString(), 'fleet-same')}\n`);
  const w = verifyJson();
  assert.equal(byFile(w, path.join(proofs, path.basename(newest('.json')))).citable, false, 'another ticket\'s failing run at this code supersedes the pass');
  assert.equal(w.ok, false);
});
