// quality.md §3, Passes: past pass 3 the kit reads only a design or graph review's findings table
// for a ruling, fail-closed (capTable), and routes the record from it (capRoute): a Critical row is
// blocked, a malformed table a slip, an Owner row the owner's, else a ruling may stand. The
// plan-cap-table region runs here alone, with the two names it reads from the rest of devteam.mjs
// (tableCells, FINDING_ID) cut from the same source, so these run in-process in well under a second.
// The landings, refusals and moves end to end are in plan-cap-ruling.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SCRIPT, regionOf } from './fixtures/box-health/contract/check.mjs';

const src = fs.readFileSync(SCRIPT, 'utf8');
const line = (name) => { const m = src.match(new RegExp(`^const ${name} = .*$`, 'm')); assert.ok(m, `const ${name} in devteam.mjs`); return m[0]; };
const { capTable, capRoute } = new Function(`'use strict';\n${line('tableCells')}\n${line('FINDING_ID')}\n${regionOf('plan-cap-table', src)}\nreturn { capTable, capRoute };`)();

const HEAD = '| Id | Severity | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n';
const row = (id, sev) => `| ${id} | ${sev} | planning.md D4 | tickets | defect: a gap | |`;
// a pass-3 record: prose, its findings table from rows, the verdict
const record = (rows, { prose = '', head = HEAD } = {}) => `# Graph review, pass 3\n\n- Reviewer: reviewer-c\n- Date: 2026-12-11T10:00Z\n\n${prose}${head}${rows.map(([id, sev]) => row(id, sev)).join('\n')}\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
const route = (text) => capRoute('graph-3.md', text);
const kind = (text) => route(text)?.kind ?? null;

test('every severity in the allowlist reads as itself, any case, markers stripped', () => {
  const t = capTable(record([['GC1', 'Critical'], ['GC2', 'important'], ['GC3', 'MINOR'], ['GC4', '**Suggestion**'], ['GC5', '`Owner`'], ['GC6', '_Important_']]));
  assert.deepEqual(t.bad, []);
  assert.deepEqual(t.rows.map((r) => [r.id, r.severity]), [['GC1', 'critical'], ['GC2', 'important'], ['GC3', 'minor'], ['GC4', 'suggestion'], ['GC5', 'owner'], ['GC6', 'important']]);
  assert.equal(t.rows[0].line, 8, 'each row knows its line');
});

test('the routes: Critical blocked, Owner the owner\'s, Important, Minor and Suggestion a ruling may stand on', () => {
  assert.equal(route(record([['GC1', 'Important'], ['GC2', 'Minor'], ['GC3', 'Suggestion']])), null);
  assert.deepEqual(route(record([['GC1', 'Important'], ['GC2', 'Critical'], ['GC3', 'critical']])), { kind: 'blocked', ids: ['GC2', 'GC3'], why: 'graph-3.md has a Critical row (GC2, GC3)' });
  assert.deepEqual(route(record([['GC1', 'Important'], ['GC2', 'Owner'], ['GC3', 'OWNER']])), { kind: 'owner', ids: ['GC2', 'GC3'], why: 'graph-3.md has an Owner row (GC2, GC3), a matter only the owner settles' });
  // a Critical never reaches the owner: Critical beside Owner is blocked
  assert.equal(kind(record([['GC1', 'Owner'], ['GC2', 'Critical']])), 'blocked');
  // a malformed cell might be a Critical: beside an Owner row it is a slip, never the owner
  assert.equal(kind(record([['GC1', 'Owner'], ['GC2', 'Major']])), 'slip');
  // but an exact Critical row blocks whatever else is malformed
  assert.equal(kind(record([['GC1', 'Critical'], ['GC2', 'Major']])), 'blocked');
  // an empty table: CHANGES with no finding, a ruling may stand
  assert.equal(route(record([])), null);
});

// DT R-1: each look-alike letter in a severity cell, and other words, slip with the row and the cell named
test('anything else in a severity cell slips, naming the line, the row and the cell', () => {
  const cells = {
    'lunate sigma ϲ (U+03F2)': 'ϲritical',
    'capital lunate sigma Ϲ (U+03F9)': 'Ϲritical',
    'latin iota ɩ (U+0269)': 'Critɩcal',
    'latin alpha ɑ (U+0251)': 'Criticɑl',
    'small capital ᴏ (U+1D0F)': 'ᴏwner',
    'Coptic Ⲟ (U+2C9E)': 'Ⲟwner',
    'Lisu ꓳ (U+A4F3)': 'ꓳwner',
    'Armenian օ (U+0585)': 'օwner',
    'Cherokee Ꮯ Ꭱ (U+13DF, U+13A1)': 'ᏟᎡitical',
    'Cyrillic і (U+0456)': 'Critіcal',
    'Greek Ο (U+039F)': 'Οwner',
    'full width': 'Ｃｒｉｔｉｃａｌ',
    'dotless ı': 'Crıtical',
    'a digit for l': 'Critica1',
    'a link': '[Critical](#x)',
    'a link on Minor': '[Minor](https://example.com)',
    'a reference link': '[Minor][1]',
    'a tag': '<b>Critical</b>',
    'a tag inside the word': 'Crit<a>ical</a>',
    'a void tag': 'Min<wbr>or',
    'a named entity': 'Crit&shy;ical',
    'a numeric entity': '&#67;ritical',
    'a hex entity': '&#x43;ritical',
    'a zero-width space': 'Mi​nor',
    'a soft hyphen': 'Mi­nor',
    'a zero-width joiner': 'Minor‍',
    'strikethrough': '~~Critical~~ Minor',
    'an HTML comment': 'Minor<!-- Critical -->',
    'a second word': 'Critical (data loss)',
    'a qualifier': 'Important (maybe Critical)',
    'a trailing period': 'Minor.',
    'Major': 'Major',
    'High': 'High',
    'empty': '',
    'a backslash escape': '\\Critical',
  };
  for (const [what, cell] of Object.entries(cells)) {
    const r = route(record([['GC1', 'Important'], ['GC2', cell]]));
    assert.equal(r?.kind, 'slip', `${what}: ${JSON.stringify(r)}`);
    assert.match(r.why, /^graph-3\.md line 9's GC2 has the severity "[^]*", which is none of Critical, Important, Minor, Suggestion or Owner$/, `${what}: ${r.why}`);
  }
});

// DT R-2: a link or a tag in the cell is no severity, whatever its text; in the prose it is not read
test('prose is not read: a record says Critical or the owner in prose, lands on its table', () => {
  const prose = "- Critical: G3-2 loses data\n- Owner's alone: GC2\n\nGC2 is the owner's one-way door to decide. <b>Critical</b> [Crit](#)[ical](#) Crit&shy;ical.\n\n";
  assert.equal(route(record([['GC1', 'Important']], { prose })), null, 'the old declaration lines and words are not read');
});

test('a malformed table slips, saying how', () => {
  const why = (text) => route(text)?.why ?? 'lands';
  assert.match(why('- Reviewer: x\n\nNo table here.\n\nVerdict: CHANGES ' + 'a'.repeat(40)), /^graph-3\.md has no findings table \(a header row with Severity and Disposition columns\)$/);
  assert.match(why(record([['GC1', 'Important']], { head: '| Id | Severity | Rule | Where | Finding |\n|---|---|---|---|---|\n' })), /has no findings table[^]*line 6 starts a table with a Severity column and no Disposition column/);
  assert.match(why(record([['GC1', 'Important']], { head: '| Id | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|\n' })), /line 6 starts a findings table with no Severity column/);
  for (const [id, label] of [['F-1', 'F-1'], ['1', 'a bare number'], ['gc1', 'lower case'], ['GС1', 'a Cyrillic С'], ['[GC1](#)', 'a link'], ['GC1 GC2', 'two ids']]) {
    assert.match(why(record([['GC1', 'Important'], [id, 'Minor']])), /line 9's row "[^"]*" has no finding id \(a capital prefix and a number: GC1, F4-1\)/, label);
  }
  // a finding outside the findings table: a second table with no Disposition column
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Note |\n|---|---|\n| GC9 | Critical, see above |\n\nVerdict:')), /line \d+ has finding GC9 in a table with no Disposition column/);
  // a second table with a Severity column and no Disposition column
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Severity |\n|---|---|\n| GC9 | Critical |\n\nVerdict:')), /starts a table with a Severity column and no Disposition column/);
  // a table row in a blockquote
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n> | GC9 | Critical |\n\nVerdict:')), /line \d+ is a table row in a blockquote, which the kit doesn't read/);
  // a second findings table is read too: its Critical blocks
  assert.equal(kind(record([['GC1', 'Important']]).replace('\nVerdict:', `\n${HEAD}${row('GC9', 'Critical')}\n\nVerdict:`)), 'blocked');
  // more than three problems: the first three, and a count
  assert.match(why(record([['GC1', 'Major'], ['GC2', 'High'], ['GC3', 'Low'], ['GC4', 'Big'], ['GC5', 'x']])), /; and 2 more$/);
});

test('line ends: CRLF and CR read as LF', () => {
  const t = record([['GC1', 'Important'], ['GC2', 'Owner']]);
  assert.deepEqual(route(t.replace(/\n/g, '\r\n')), route(t));
  assert.deepEqual(route(t.replace(/\n/g, '\r')), route(t));
});
