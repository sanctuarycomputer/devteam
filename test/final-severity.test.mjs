// check-ticket reads every final it judges (kit-1734, SETTLE-S1): the latest final in each track must
// be one the kit can read (recordGaps), or the ticket is refused, naming the record, the row and the
// word. A findings table is the rows under a header that names Severity after the id column; its
// severities are Critical, Important, blocking (read as Important), Minor and Suggestion; its ids a
// capital prefix and a number (F1) or a plain number. Other tables hold evidence. A final is unread
// when it has no verdict line, says CHANGES with no finding read, has a findings row with another
// severity or an id that can't be read, or has a Critical, Important or blocking row in a table with
// no Disposition column or in no findings table at all. Each ticket below is one the kit would pass
// but for its finals (K0 shows it passing).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fleetFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/final-severity');
const F = fleetFixture('fsev');
after(() => F.done());
const { old, ok, run, g } = F;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const WORKER = { DEVTEAM_ROLE: 'worker' };
const SKIP = ['--no-selfcheck', 'a test fixture: no worker draft to check'];

const wt = (id) => path.join(old, '.worktrees', id);
const put = (id, rel, text) => { const p = path.join(wt(id), 'docs/devteam/project/tickets', id, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
const commit = (id, msg) => { g(['add', '-A'], wt(id)); g(['commit', '-qm', msg], wt(id)); g(['push', '-q', 'origin', `ticket/${id}`], wt(id)); return g(['rev-parse', 'HEAD'], wt(id)); };
// a fixture record, its verdict at sha
const fixture = (name, sha) => cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8').replaceAll('{{SHA}}', sha);

// a ticket in its own worktree whose code, records and approvals pass check-ticket but for its
// finals: finals maps a record's file name to its fixture, each with its verdict at the code's commit
function ticket(id, finals) {
  ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'kit', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`src/${id}.js`], done_when: ['the ticket works as asked'], notes: 'n' })], SUP);
  g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt(id), 'origin/main'], old);
  fs.mkdirSync(path.join(wt(id), 'src'), { recursive: true });
  fs.writeFileSync(path.join(wt(id), `src/${id}.js`), 'export const x = 1;\n');
  put(id, 'spec.md', '# Spec\n');
  put(id, 'plan.md', '# Plan\n\n## TL;DR\n\n- the work (no task: a fixture)\n');
  put(id, 'verification.md', '| done-when | command | result |\n|---|---|---|\n| the ticket works as asked | x | ok |\n');
  const sha = commit(id, `${id}: work`);
  ok(old, ['act', '--class', 'approve-spec', '--refs', id, ...SKIP, '--', 'spec ok'], SUP);
  ok(old, ['act', '--class', 'approve-plan', '--refs', id, ...SKIP, '--', 'plan ok'], SUP);
  for (const [file, name] of Object.entries(finals)) put(id, `reviews/${file}`, fixture(name, sha));
  commit(id, `${id}: finals`);
  return sha;
}
const checkTicket = (id) => run(old, ['check-ticket', id, '--sha', g(['rev-parse', 'HEAD'], wt(id))], SUP);
const fails = (r) => (r.out + '\n' + r.err).split('\n').filter((l) => /^fail/.test(l.trim()));
const unread = (r, file) => fails(r).filter((l) => l.includes(`${file} can't be read`));
const undisposed = (r, file, id) => fails(r).filter((l) => l.includes(`${file} ${id} (`) && /has no disposition/.test(l));

test('K0: a final the kit reads, with its one Important disposed, passes check-ticket', () => {
  ticket('kit-01-clean', { 'final-1.md': 'clean.md' });
  const r = checkTicket('kit-01-clean');
  assert.equal(r.status, 0, `the fixture ticket passes: ${r.out}\n${r.err}`);
});

test('K1: a findings row whose severity is none of the five words is refused, naming the file, the row and the word', () => {
  ticket('kit-02-word', { 'final-1.md': 'clean.md', 'final-1b.md': 'word-major.md' });
  const r = checkTicket('kit-02-word');
  const l = unread(r, 'final-1b.md');
  assert.equal(l.length, 1, `check-ticket refuses final-1b.md as unread: ${fails(r).join('\n') || 'no fail line'}`);
  assert.match(l[0], /line 9: F2 /, 'the line and the row');
  assert.match(l[0], /"Major"/, 'the word');
  assert.match(l[0], /write Critical or Important/, 'and what to write instead');
  assert.equal(unread(r, 'final-1.md').length, 0, 'the clean track is read');
  assert.notEqual(r.status, 0);
});

test('K2a: a row marked "blocking" counts as Important: with no disposition it is refused', () => {
  ticket('kit-03-blocking', { 'final-1.md': 'blocking-numbered.md' });
  const r = checkTicket('kit-03-blocking');
  assert.equal(undisposed(r, 'final-1.md', 'F3').length, 1, `F3 (blocking) is refused for want of a disposition: ${fails(r).join('\n') || 'no fail line'}`);
});

test('K2b: a findings row whose id is a plain number is read: with no disposition it is refused', () => {
  const r = checkTicket('kit-03-blocking');
  assert.equal(undisposed(r, 'final-1.md', '2').length, 1, `row 2 (Important) is refused for want of a disposition: ${fails(r).join('\n') || 'no fail line'}`);
});

test('K2c: a numbered row in an evidence table is still no finding, and the record is read', () => {
  const r = checkTicket('kit-03-blocking');
  assert.equal(fails(r).filter((l) => l.includes('final-1.md 1 (')).length, 0, `evidence row 1 is no finding: ${fails(r).join('\n')}`);
  assert.equal(unread(r, 'final-1.md').length, 0, `the record is read: ${fails(r).join('\n')}`);
});

test('K2d: dispose fills the blocking row\'s cell and the numbered row\'s, and the ticket then passes', () => {
  const d1 = run(wt('kit-03-blocking'), ['dispose', 'kit-03-blocking', 'final-1.md', 'F3', 'fixed in the next commit'], WORKER);
  assert.equal(d1.status, 0, `dispose F3: ${d1.err}`);
  const d2 = run(wt('kit-03-blocking'), ['dispose', 'kit-03-blocking', 'final-1.md', '2', 'wont-fix the reviewer agreed'], WORKER);
  assert.equal(d2.status, 0, `dispose 2: ${d2.err}`);
  commit('kit-03-blocking', 'dispositions');
  const r = checkTicket('kit-03-blocking');
  assert.equal(r.status, 0, `both cells filled, the ticket passes: ${fails(r).join('\n')}`);
});

const refusedAsUnread = (id, name, why) => {
  ticket(id, { 'final-1.md': name });
  const r = checkTicket(id);
  const l = unread(r, 'final-1.md');
  assert.equal(l.length, 1, `${id}: final-1.md refused as unread: ${fails(r).join('\n') || 'no fail line'}`);
  assert.match(l[0], why);
  assert.notEqual(r.status, 0);
};
test('K3a: a final with no verdict line is refused as unread', () => refusedAsUnread('kit-04-noverdict', 'no-verdict.md', /no verdict line/));
test('K3b: a final that says CHANGES with no finding is refused as unread', () => refusedAsUnread('kit-05-empty-changes', 'changes-empty.md', /says CHANGES and has no finding the kit can read/));
test('K3c: a Critical in a table with no Disposition column is refused as unread', () => refusedAsUnread('kit-06-nodisp', 'critical-no-disposition.md', /line 8: F1 is Critical in a table with no Disposition column/));
test('K3d: a Critical outside the findings table is refused as unread', () => refusedAsUnread('kit-07-outside', 'critical-outside.md', /line 14: F2 is critical outside a findings table/));

test('K4a: a severity word in an evidence table refuses nothing', () => {
  ticket('kit-08-evidence', { 'final-1.md': 'evidence.md' });
  const r = checkTicket('kit-08-evidence');
  assert.equal(r.status, 0, `nothing refused: ${fails(r).join('\n')}`);
});

test('K4b: an APPROVE final\'s rows whose severity is "none", a dash or empty refuse nothing', () => {
  ticket('kit-09-none', { 'final-1.md': 'approve-none.md' });
  const r = checkTicket('kit-09-none');
  assert.equal(r.status, 0, `nothing refused: ${fails(r).join('\n')}`);
});

// recordGaps itself, in process: cut from devteam.mjs with the two names it reads (tableCells,
// FINDING_ID), as #1182's plan-cap-table tests cut capTable
const SRC = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), '../docs/devteam/scripts/devteam.mjs'), 'utf8');
const cut = (re, what) => { const m = SRC.match(re); assert.ok(m, `${what} in devteam.mjs`); return m[0]; };
const gapsOf = () => new Function(`'use strict';\n${cut(/^const tableCells = .*$/m, 'tableCells')}\n${cut(/^const FINDING_ID = .*$/m, 'FINDING_ID')}\n${cut(/^function recordGaps\([^]*?\n\}\n/m, 'function recordGaps')}\nreturn recordGaps;`)();
const HEAD = '| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n';
const table = (rows, verdict = 'APPROVE') => `# Final\n\n${HEAD}${rows.map(([id, sev]) => `| ${id} | ${sev} | quality.md §3 | a.js:1 | defect: x | fixed |`).join('\n')}\n\nVerdict: ${verdict} ${'a'.repeat(40)}\n`;

test('K5a: each of the five severities reads as itself, any case, markup stripped', () => {
  const recordGaps = gapsOf();
  assert.deepEqual(recordGaps(table([['F1', 'Critical'], ['F2', 'important'], ['F3', 'BLOCKING'], ['F4', '**Minor**'], ['F5', '`Suggestion`'], ['F6', '_Important_'], ['7', 'Minor'], ['F4-1', 'Minor'], ['CR3b', 'Minor']]), 'APPROVE'), []);
});

test('K5b: any other severity word is a gap naming its line, its row and the word, and the word to write for another scale', () => {
  const recordGaps = gapsOf();
  const words = { Major: 'Critical or Important', High: 'Critical or Important', Blocker: 'Critical', Medium: 'Minor or Suggestion', Low: 'Minor or Suggestion', Nit: 'Minor or Suggestion', Note: null, Owner: null, 'Critical (data loss)': null, 'Minor.': null, '~~Critical~~ Minor': null };
  for (const [w, instead] of Object.entries(words)) {
    const gaps = recordGaps(table([['F1', 'Minor'], ['F2', w]]), 'APPROVE');
    assert.equal(gaps.length, 1, `${w}: ${gaps}`);
    assert.ok(gaps[0].startsWith('line 6: F2 has the severity '), gaps[0]);
    assert.ok(gaps[0].includes(JSON.stringify(w)), `${w} named: ${gaps[0]}`);
    if (instead) assert.ok(gaps[0].endsWith(`write ${instead}`), gaps[0]); else assert.doesNotMatch(gaps[0], /write/, gaps[0]);
  }
});

test('K5c: a findings row whose id the kit can\'t read is a gap; a row with no id and no severity is none', () => {
  const recordGaps = gapsOf();
  for (const id of ['F1b-1', 'm1', 'F-1', '**F1**', 'T5-2-1']) {
    const gaps = recordGaps(table([[id, 'Minor']]), 'APPROVE');
    assert.equal(gaps.length, 1, `${id}: ${gaps}`);
    assert.ok(gaps[0].startsWith(`line 5: a minor row's id ${JSON.stringify(id)} is no finding id`), gaps[0]);
  }
  assert.deepEqual(recordGaps(table([['(none)', ''], ['\u2014', '\u2014'], ['', 'none']], 'CHANGES'), 'CHANGES'), ['it says CHANGES and has no finding the kit can read'], 'rows with no id and no severity are no findings');
});

test('K5d: a findings table ends at its first line that is no row; the next table has its own header, and a finding row there is outside a findings table', () => {
  const recordGaps = gapsOf();
  const text = `${HEAD}| F1 | Minor | r | w | x | |\nA line of prose.\n| F2 | Critical | the row after the prose is a new table's header |\n| F3 | Critical | and this one its row, with no Severity column above it |\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`;
  const outside = (n, id) => `line ${n}: ${id} is critical outside a findings table (a header with Severity and Disposition columns)`;
  assert.deepEqual(recordGaps(text, 'APPROVE'), [outside(5, 'F2'), outside(6, 'F3')]);
});

test('K5e: a Severity or Disposition header cell with markup is a gap, as is a table with a Disposition column but no Severity after its id column', () => {
  const recordGaps = gapsOf();
  const v = `\n\nVerdict: APPROVE ${'a'.repeat(40)}\n`;
  const marked = (cell) => `line 1: the header cell "${cell}" has markup, which the kit doesn't read in a header: write Severity and Disposition plain`;
  // parseReview and dispose read header words as written: each of these hides F1 from them
  const cases = [
    ['| Id | **Severity** | Where | Finding | **Disposition** |', '| F1 | Major | a.js:1 | defect: x | |', '**Severity**'],
    ['| Id | Where | **Severity** | Finding | Disposition |', '| F1 | a.js:1 | Important | defect: x | |', '**Severity**'],
    ['| Id | Severity | Where | Finding | **Disposition** |', '| F1 | Critical | a.js:1 | defect: x | |', '**Disposition**'],
  ];
  for (const [head, row, cell] of cases) assert.equal(recordGaps(`${head}\n|---|---|---|---|---|\n${row}${v}`, 'APPROVE')[0], marked(cell), head);
  for (const head of ['Sev', 'Priority', 'Severity (C/I/M)']) {
    assert.deepEqual(recordGaps(`| Id | ${head} | Where | Finding | Disposition |\n|---|---|---|---|---|\n| F1 | Major | a.js:1 | defect: x | |${v}`, 'APPROVE'), ['line 1: a table with a Disposition column has no Severity column after its id column'], head);
  }
});

test('K5f: blocking() reads Critical, Important and blocking with markup stripped, any case, and nothing else', () => {
  const blocking = new Function(`'use strict';\n${cut(/^const blocking = .*$/m, 'const blocking')}\nreturn blocking;`)();
  // recordGaps reads **Critical** as known; parseReview keeps the cell raw, so blocking() must strip it too
  for (const sev of ['Critical', 'important', 'BLOCKING', '**Critical**', '`Important`', '_blocking_', ' Critical ']) assert.equal(blocking(sev), true, sev);
  for (const sev of ['Minor', 'Suggestion', '**Minor**', 'Major', '', undefined]) assert.equal(blocking(sev), false, String(sev));
});
