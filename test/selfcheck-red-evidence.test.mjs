// The spec self-check reads the red runs and citations against files (worker.md §4): each acceptance
// row that isn't deferred names a committed evidence file (the mutation, the command, its output), its
// quoted line is in that output and says more than "failed", and the mutation applies to main; every
// Today (sources) path:line of a file main has is a line it has. Until RED_EVIDENCE_FROM a gap warns, so
// drafts in flight at the release still pass. One assertion per behaviour, each with its mutant named
// in the PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { selfCheckEvidence, quotedRedLine, evidenceSections, noMutation, RED_EVIDENCE_FROM } from '../docs/devteam/scripts/lib/reviews.mjs';
import { SPEC, RED_1, setup } from './lib/pre-review-selfcheck.mjs';
import { write } from './lib/kit.mjs';

const AFTER = Date.parse(`${RED_EVIDENCE_FROM}T00:00:00Z`) + 1000;
const BEFORE = Date.parse(`${RED_EVIDENCE_FROM}T00:00:00Z`) - 1000;
const FILES = { 'evidence/red-1.txt': RED_1 };
const MAIN = { 'docs/devteam/scripts/devteam.mjs': 400, 'src/a.mjs': 10 };
const io = (o = {}) => ({ dir: o.dir, read: (f) => (o.files ?? FILES)[f] ?? null, applies: () => o.applies ?? true, lineCount: (p) => (o.main ?? MAIN)[p] ?? null });
const why = (res, check) => res.find((c) => c.check === check);
const run = (text, o, now = AFTER) => selfCheckEvidence(text, io(o), { now });

test('E1: the fixture spec, with its evidence, passes both checks', () => {
  const res = run(SPEC);
  assert.deepEqual(res.map((c) => [c.check, c.ok]), [['red-evidence', true], ['citations', true]], JSON.stringify(res));
});

test('E2: a red run that names no evidence file fails red-evidence', () => {
  const r = why(run(SPEC.replace(' (evidence/red-1.txt)', '')), 'red-evidence');
  assert.equal(r.ok, false);
  assert.match(r.why, /row 1 \(C1\) names no evidence file/);
});

test('E3: an evidence file not committed beside the spec fails', () => {
  const r = why(run(SPEC, { files: {} }), 'red-evidence');
  assert.match(r.why, /evidence\/red-1\.txt isn't committed beside the spec/);
});

test('E4: evidence missing its mutation, command or output fails, naming the section', () => {
  const r = why(run(SPEC, { files: { 'evidence/red-1.txt': RED_1.replace('## Command', '## Notes') } }), 'red-evidence');
  assert.match(r.why, /has no ## Command/);
});

test('E5: a quoted line not in the output fails', () => {
  const r = why(run(SPEC, { files: { 'evidence/red-1.txt': RED_1.replace('AssertionError: expected 1', 'TypeError: x is undefined') } }), 'red-evidence');
  assert.match(r.why, /its quoted line isn't in evidence\/red-1\.txt's output/);
});

test('E6: a quoted line that only says it failed fails, whatever the output', () => {
  for (const bare of ['fails', 'FAIL', 'error', 'not ok', '1 failing', 'exit 1', 'red']) {
    const text = SPEC.replace('AssertionError: expected 1 (evidence', `${bare} (evidence`);
    const r = why(run(text, { files: { 'evidence/red-1.txt': RED_1.replace('not ok 1', `${bare}\nnot ok 1`) } }), 'red-evidence');
    assert.match(r.why ?? '', /says only that it failed/, `"${bare}"`);
  }
});

test('E7: a mutation that does not apply to main fails; one the check cannot judge does not', () => {
  assert.match(why(run(SPEC, { applies: false }), 'red-evidence').why, /mutation doesn't apply to main/);
  assert.equal(why(run(SPEC, { applies: null }), 'red-evidence').ok, true);
});

test('E8: a deferred row and a row with no red run are left to red-seen', () => {
  const text = SPEC.replace('node test/x.mjs → AssertionError: expected 1 (evidence/red-1.txt)', 'deferred: plan task 1');
  assert.equal(why(run(text, { files: {} }), 'red-evidence').ok, true);
});

test('E9: a Today citation past the end of a file main has fails citations; one of a file main lacks (a gem, a new file) does not', () => {
  assert.equal(why(run(SPEC, { main: { 'src/a.mjs': 10 } }), 'citations').ok, true);
  assert.match(why(run(SPEC.replace('devteam.mjs:1 |', 'devteam.mjs:900-905 |')), 'citations').why, /has 400 lines at main/);
});

test('E10: a backticked path:line outside Today is left to the reviewer (a pointer to where a test goes is no claim)', () => {
  const text = SPEC.replace('## Refusals and edges', 'The test goes at `src/a.mjs:3`.\n\n## Refusals and edges');
  assert.equal(why(run(text), 'citations').ok, true);
});

test('E11: before RED_EVIDENCE_FROM a gap is a warning, not a failure', () => {
  const r = why(run(SPEC.replace(' (evidence/red-1.txt)', ''), {}, BEFORE), 'red-evidence');
  assert.equal(r.ok, true);
  assert.match(r.warn, new RegExp(`names no evidence file .*a warning until ${RED_EVIDENCE_FROM}, then it fails`));
});

test('E12: the quoted line is what follows the arrow, less its evidence file and quotes', () => {
  assert.equal(quotedRedLine('npm test → `AssertionError: expected 1` (evidence/red-2.txt)'), 'AssertionError: expected 1');
  assert.equal(quotedRedLine('npm test -> evidence/red-2.txt "x is 3"'), 'x is 3');
  assert.equal(quotedRedLine('rspec -e "a -> b" → expected: 1 (evidence/red-1.txt)'), 'expected: 1', 'a -> in the command is not the arrow when the cell has a →');
});

test('E14: a section runs to the next ## heading outside a fence: # lines in a diff or in test output stay in it', () => {
  const diff = 'diff --git a/x.sh b/x.sh\n--- a/x.sh\n+++ b/x.sh\n@@ -1,4 +1,4 @@\n # a comment\n-echo ok\n+echo broken\n## not a heading in a diff\n \n';
  const out = 'TAP version 13\n# Subtest: it works\nnot ok 1 - it works\n     # ./spec/user_spec.rb:3\n  expected: 1';
  const ev = `## Mutation\n\n\`\`\`diff\n${diff}\`\`\`\n\n## Command\n\nnode test/x.mjs\n\n## Output\n\n\`\`\`\n${out}\n\`\`\`\n`;
  const s = evidenceSections(ev);
  assert.equal(s.mutation, diff.replace(/\n$/, ''), 'the diff whole, its trailing " " context line kept');
  assert.equal(s.output, out);
  assert.equal(s.command, 'node test/x.mjs');
  const text = SPEC.replace('AssertionError: expected 1 (evidence', 'expected: 1 (evidence');
  assert.equal(why(run(text, { files: { 'evidence/red-1.txt': ev } }), 'red-evidence').ok, true);
});

test('E15: a mutation of "none: <why>" (new behaviour, red on main) is not applied', () => {
  let asked = false;
  const ev = RED_1.replace(/## Mutation[\s\S]*?## Command/, '## Mutation\n\nnone: new behaviour, the test was seen red on main as it is\n\n## Command');
  const res = selfCheckEvidence(SPEC, { read: () => ev, applies: () => { asked = true; return false; }, lineCount: () => 400 }, { now: AFTER });
  assert.equal(why(res, 'red-evidence').ok, true);
  assert.equal(asked, false);
});

test('E16: ./path and .dotfolder paths are cited; ../ and line 0 are judged as they should be', () => {
  const main = { ...MAIN, '.github/ci.yml': 30 };
  assert.match(why(run(SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', '.github/ci.yml:31 |'), { main }), 'citations').why, /\.github\/ci\.yml has 30 lines/);
  assert.match(why(run(SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', './src/a.mjs:11 |'), { main }), 'citations').why, /src\/a\.mjs has 10 lines/);
  assert.match(why(run(SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', 'src/a.mjs:0 |'), { main }), 'citations').why, /src\/a\.mjs:0/);
  assert.equal(why(run(SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', '../src/a.mjs:99 |'), { main }), 'citations').ok, true);
});

test('E13: selfcheck spec reads the committed evidence and applies the mutation to main with git', () => {
  const { F, add, commit, sc } = setup('selfcheck-red-evidence');
  try {
    add('sre-01-ev');
    commit('sre-01-ev', { 'spec.md': SPEC });
    const ok = sc('sre-01-ev', ['spec']).out.checks;
    assert.deepEqual(ok.filter((c) => /red-evidence|citations/.test(c.check)).map((c) => [c.check, c.ok, c.warn ?? null]), [['red-evidence', true, null], ['citations', true, null]], JSON.stringify(ok));
    // a path from a component's folder is matched by its end; a line past that file's end fails
    commit('sre-01-ev', { 'spec.md': SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', 'scripts/devteam.mjs:2 |') });
    assert.equal(sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'citations').ok, true);
    commit('sre-01-ev', { 'spec.md': SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', 'scripts/devteam.mjs:99999 |') });
    const past = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'citations');
    assert.match(past.why ?? past.warn, /Today cites scripts\/devteam\.mjs:99999, but scripts\/devteam\.mjs has \d+ lines at main/);
    // a bare file name is matched whole only: devteam.mjs is no claim about scripts/devteam.mjs
    commit('sre-01-ev', { 'spec.md': SPEC.replace('docs/devteam/scripts/devteam.mjs:1 |', 'devteam.mjs:99999 |') });
    assert.equal(sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'citations').ok, true);
    assert.equal(sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'citations').warn, undefined, 'no warning for a bare name');
    commit('sre-01-ev', { 'spec.md': SPEC });
    // a real git diff of a file whose hunk holds a # line and ends on a blank context line applies
    write(path.join(F.old, 'src/m.sh'), '#!/bin/sh\n# check it\necho ok\n\necho done\n');
    F.g(['add', 'src/m.sh'], F.old); F.g(['commit', '-qm', 'm.sh'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
    write(path.join(F.old, 'src/m.sh'), '#!/bin/sh\n# check it\necho broken\n\necho done\n');
    const diff = F.g(['diff', '--', 'src/m.sh'], F.old);
    F.g(['checkout', '--', 'src/m.sh'], F.old);
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${diff}\n\`\`\``) });
    // the check reads main into an index of its own: the checkout's index and files are as they were
    const index = path.join(F.old, '.git', 'index');
    const before = [fs.readFileSync(index).toString('hex'), F.g(['status', '--porcelain'], F.old)];
    const real = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.deepEqual([real.ok, real.warn ?? null], [true, null], JSON.stringify(real));
    assert.deepEqual([fs.readFileSync(index).toString('hex'), F.g(['status', '--porcelain'], F.old)], before, 'the real index and tree are untouched');
    // hunk counts off by one (a trimmed diff) still apply: git recounts them
    const miscounted = diff.replace(/^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/m, (_, a, b, c, d) => `@@ -${a},${Number(b) + 1} +${c},${Number(d) + 1} @@`);
    assert.notEqual(miscounted, diff);
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${miscounted}\n\`\`\``) });
    const recount = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.deepEqual([recount.ok, recount.warn ?? null], [true, null], JSON.stringify(recount));
    // a plain diff of two files (no diff --git lines), and two per-file diffs with a blank line
    // between them, apply as written: --recount, which misreads both, is only a second try
    write(path.join(F.old, 'src/n.sh'), 'one\ntwo\n');
    F.g(['add', 'src/n.sh'], F.old); F.g(['commit', '-qm', 'n.sh'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
    write(path.join(F.old, 'src/m.sh'), '#!/bin/sh\n# check it\necho broken\n\necho done\n');
    write(path.join(F.old, 'src/n.sh'), 'one\nthree\n');
    const dm = F.g(['diff', '--', 'src/m.sh'], F.old), dn = F.g(['diff', '--', 'src/n.sh'], F.old);
    F.g(['checkout', '--', 'src/m.sh', 'src/n.sh'], F.old);
    const plain = `${dm}\n${dn}\n`.split('\n').filter((l) => !/^(diff --git|index) /.test(l)).join('\n');
    for (const [name, m] of [['plain two-file diff', plain], ['two diffs, a blank line between', `${dm}\n\n${dn}`]]) {
      commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${m}\n\`\`\``) });
      const two = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
      assert.deepEqual([two.ok, two.warn ?? null], [true, null], `${name}: ${JSON.stringify(two)}`);
    }
    // an evidence file saved with CRLF ends throughout still reads and applies
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${diff}\n\`\`\``).replace(/\n/g, '\r\n') });
    const crlf = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.deepEqual([crlf.ok, crlf.warn ?? null], [true, null], JSON.stringify(crlf));
    // a CRLF file on main, and an evidence file saved with CRLF: the mutation keeps its \r and applies
    write(path.join(F.old, 'src/w.txt'), 'one\r\ntwo\r\n');
    F.g(['add', 'src/w.txt'], F.old); F.g(['commit', '-qm', 'w.txt'], F.old); F.g(['push', '-q', 'origin', 'main'], F.old);
    write(path.join(F.old, 'src/w.txt'), 'one\r\nTWO\r\n');
    const dw = F.g(['diff', '--', 'src/w.txt'], F.old);
    F.g(['checkout', '--', 'src/w.txt'], F.old);
    assert.match(dw, /\r\n/, 'the diff holds the file\'s CRLF ends');
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${dw}\n\`\`\``).replace(/\r?\n/g, '\r\n') });
    const crlfMain = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.deepEqual([crlfMain.ok, crlfMain.warn ?? null], [true, null], JSON.stringify(crlfMain));
    // KNOWN LIMIT: a hand-trimmed diff of two files, its hunk counts off and a blank line between the
    // files, applies neither as written nor recounted (--recount reads the blank line as context)
    const off = (d) => d.replace(/^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/m, (_, a, b, c, e) => `@@ -${a},${Number(b) + 1} +${c},${Number(e) + 1} @@`);
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace(/```diff\n[\s\S]*?```/, `\`\`\`diff\n${off(dm)}\n\n${off(dn)}\n\`\`\``) });
    const trimmed = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.match(trimmed.why ?? trimmed.warn ?? '', /mutation doesn't apply to main/, `known limit, pinned: ${JSON.stringify(trimmed)}`);
    // run from a folder below the top: a patch of a file main lacks still doesn't apply
    const bogus = RED_1.replace('--- /dev/null\n+++ b/src/selfcheck-mutant.mjs\n@@ -0,0 +1 @@\n', 'diff --git a/zz.sh b/zz.sh\n--- a/zz.sh\n+++ b/zz.sh\n@@ -1 +1 @@\n-x\n');
    commit('sre-01-ev', { 'evidence/red-1.txt': bogus });
    const env = { ...F.env({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'sre-01-ev' }) };
    delete env.DEVTEAM_SUPERVISOR;
    const below = spawnSync(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'selfcheck', 'spec', '--json'], { cwd: path.join(F.old, 'docs'), env, encoding: 'utf8' });
    const sub = JSON.parse(below.stdout).checks.find((c) => c.check === 'red-evidence');
    assert.match(sub.why ?? sub.warn ?? '', /mutation doesn't apply to main/, JSON.stringify(sub));
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1 });
    // a mutation whose context main doesn't have: git apply --check refuses it
    commit('sre-01-ev', { 'evidence/red-1.txt': RED_1.replace('--- /dev/null\n+++ b/src/selfcheck-mutant.mjs\n@@ -0,0 +1 @@\n', '--- a/src/absent.mjs\n+++ b/src/absent.mjs\n@@ -1 +1 @@\n-export const ok = true;\n') });
    const bad = sc('sre-01-ev', ['spec']).out.checks.find((c) => c.check === 'red-evidence');
    assert.equal(bad.ok, Date.now() < Date.parse(`${RED_EVIDENCE_FROM}T00:00:00Z`), JSON.stringify(bad));
    assert.match(bad.why ?? bad.warn, /mutation doesn't apply to main/);
  } finally { F.done(); }
});

test('E17: a fence closes only on its own character, at least as long: a ``` inside a ```` fence or a ~~~ inside a ``` one stays in the body', () => {
  const inner = '```js\nconst x = 1;\n```';
  const s = evidenceSections(`## Mutation\n\nnone: new behaviour\n\n## Command\n\nnode t.mjs\n\n## Output\n\n\`\`\`\`\n${inner}\n## not a section\n\`\`\`\`\n`);
  assert.equal(s.output, `${inner}\n## not a section`);
  const t = evidenceSections('## Mutation\n\nnone: new\n\n## Command\n\nnode t.mjs\n\n## Output\n\n```\n~~~\n## Output still\n```\n');
  assert.equal(t.output, '~~~\n## Output still');
});

test('E19: "none:" in backticks, bold or italics is still no mutation', () => {
  for (const m of ['`none: new behaviour`', '**none:** new behaviour', '_none: new behaviour_']) assert.equal(noMutation(m), true, m);
  assert.equal(noMutation('none'), false);
});

test('E20: a cell may name its evidence by the full path in this ticket\'s folder; another ticket\'s evidence fails', () => {
  const dir = 'docs/devteam/project/tickets/sc-1';
  const full = SPEC.replace('(evidence/red-1.txt)', `(${dir}/evidence/red-1.txt)`);
  assert.equal(quotedRedLine(`node test/x.mjs → AssertionError: expected 1 (${dir}/evidence/red-1.txt)`), 'AssertionError: expected 1');
  assert.equal(why(run(full, { dir }), 'red-evidence').ok, true);
  const other = SPEC.replace('(evidence/red-1.txt)', '(docs/devteam/project/tickets/sc-2/evidence/red-1.txt)');
  assert.match(why(run(other, { dir }), 'red-evidence').why, /names docs\/devteam\/project\/tickets\/sc-2\/evidence\/red-1\.txt, which isn't beside this spec/);
});

test('E21: CRLF: the command and output read as LF; the mutation keeps each line\'s own end', () => {
  const s = evidenceSections('## Mutation\r\n\r\n```diff\r\n-a\r\n+b\r\n```\r\n\r\n## Command\r\n\r\nnode t.mjs\r\n\r\n## Output\r\n\r\nexpected: 1\r\n');
  assert.deepEqual([s.command, s.output], ['node t.mjs', 'expected: 1']);
  assert.equal(s.mutation, '-a\r\n+b\r');
});

test('E23: an evidence path with ./ or an absolute path to this ticket\'s folder counts; a folder that only ends like it, or myevidence/, does not', () => {
  const dir = 'docs/devteam/project/tickets/sc-1';
  const cell = (ref) => SPEC.replace('(evidence/red-1.txt)', `(${ref})`);
  assert.equal(why(run(cell('./evidence/red-1.txt'), { dir }), 'red-evidence').ok, true);
  assert.equal(why(run(cell(`/data/x/${dir}/evidence/red-1.txt`), { dir }), 'red-evidence').ok, true);
  assert.equal(quotedRedLine(`node t → AssertionError: expected 1 (/data/x/${dir}/evidence/red-1.txt)`), 'AssertionError: expected 1');
  assert.match(why(run(cell('c-1/evidence/red-1.txt'), { dir }), 'red-evidence').why, /names c-1\/evidence\/red-1\.txt, which isn't beside this spec/);
  assert.match(why(run(cell('myevidence/red-1.txt'), { dir }), 'red-evidence').why, /names no evidence file/);
});

test('E26: the evidence file the quote names goes whole: backticks, brackets and a ~/ or absolute path around it leave nothing behind', () => {
  for (const ref of ['(`evidence/red-1.txt`)', '(~/x/evidence/red-1.txt)', '`evidence/red-1.txt`', '(/abs/t/evidence/red-1.txt)', '(../t/evidence/red-1.txt)'])
    assert.equal(quotedRedLine(`node t → AssertionError: expected 1 ${ref}`), 'AssertionError: expected 1', ref);
});

test('E26b: a path in the assertion itself stays: only a whole evidence/ segment is cut, never one inside myevidence/ or red_evidence/', () => {
  assert.equal(quotedRedLine('node t → expected myevidence/a.txt to exist (evidence/red-1.txt)'), 'expected myevidence/a.txt to exist');
  assert.equal(quotedRedLine('node t → expected red_evidence/x.txt to exist (evidence/red-1.txt)'), 'expected red_evidence/x.txt to exist');
  assert.equal(quotedRedLine('node t → expected x-evidence/x.txt and a.evidence/y.txt (evidence/red-1.txt)'), 'expected x-evidence/x.txt and a.evidence/y.txt');
});

test('E27: the evidence file is the last evidence/ segment of the path: a folder named myevidence before it is no cut', () => {
  const dir = 'x/myevidence/y';
  const cell = SPEC.replace('(evidence/red-1.txt)', `(${dir}/evidence/red-1.txt)`);
  assert.equal(why(run(cell, { dir }), 'red-evidence').ok, true, 'reads evidence/red-1.txt beside the spec');
  assert.match(why(run(cell, { dir: 'docs/t/sc-1' }), 'red-evidence').why, /names x\/myevidence\/y\/evidence\/red-1\.txt, which isn't beside this spec/);
});

test('E25: ../<this ticket>/evidence/… resolves to this spec\'s folder; ../<another>/evidence/… does not', () => {
  const dir = 'docs/devteam/project/tickets/sc-1';
  const cell = (ref) => SPEC.replace('(evidence/red-1.txt)', `(${ref})`);
  assert.equal(why(run(cell('../sc-1/evidence/red-1.txt'), { dir }), 'red-evidence').ok, true);
  assert.match(why(run(cell('../sc-2/evidence/red-1.txt'), { dir }), 'red-evidence').why, /tickets\/sc-2\/evidence\/red-1\.txt, which isn't beside this spec/);
});
