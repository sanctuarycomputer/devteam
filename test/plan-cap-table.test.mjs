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
    assert.match(r.why, /^graph-3\.md line 9's GC2 has the severity "[^]*", which is none of Critical, Important, Minor, Suggestion or Owner(: write [A-Za-z ]+)?$/, `${what}: ${r.why}`);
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
  // DZ X-2: a Severity column with no Disposition, and a Disposition column with no Severity, each named as itself
  assert.ok(why(record([['GC1', 'Important']], { head: '| Id | Severity | Rule | Where | Finding |\n|---|---|---|---|---|\n' })).startsWith("graph-3.md line 6 starts a table with a Severity column and no Disposition column, which the kit doesn't read as findings: add a Disposition column; line 8 has finding GC1 outside"));
  assert.equal(why(record([['GC1', 'Important']], { head: '| Id | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|\n' })), 'graph-3.md line 6 starts a findings table (it has a Disposition column) with no Severity column: add one');
  for (const [id, label] of [['F-1', 'F-1'], ['1', 'a bare number'], ['gc1', 'lower case'], ['GС1', 'a Cyrillic С'], ['[GC1](#)', 'a link'], ['GC1 GC2', 'two ids']]) {
    assert.match(why(record([['GC1', 'Important'], [id, 'Minor']])), /line 9's row "[^"]*" has no finding id \(a capital prefix and a number: GC1, F4-1\)/, label);
  }
  // a finding outside the findings table: a second table with no Disposition column
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Note |\n|---|---|\n| GC9 | Critical, see above |\n\nVerdict:')), /line 12 has finding GC9 outside a findings table \(a header row with Severity and Disposition columns\)/);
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

test('another scale\'s severity slips, saying which word to write', () => {
  const said = (sev) => route(record([['GC1', sev]]))?.why;
  for (const [sev, instead] of [['Major', 'Critical or Important'], ['major', 'Critical or Important'], ['High', 'Critical or Important'], ['Blocker', 'Critical'], ['Medium', 'Minor or Suggestion'], ['low', 'Minor or Suggestion'], ['Nit', 'Minor or Suggestion'], ['**Nit**', 'Minor or Suggestion']]) {
    assert.equal(said(sev), `graph-3.md line 8's GC1 has the severity ${JSON.stringify(sev)}, which is none of Critical, Important, Minor, Suggestion or Owner: write ${instead}`, sev);
  }
  // a look-alike gets no suggestion: it isn't another scale's word
  assert.doesNotMatch(said('Mаjor'), /: write/);
});

// DZ X-1: GitHub renders a row with no leading |, a table with no leading pipes, and an HTML table;
// each is read as a row (so its Critical blocks and its Owner goes to the owner) or slips
test('rows GitHub renders are read or slip: no leading pipe, a pipe-less table, an HTML table, a stray id', () => {
  const base = record([['GC1', 'Important']]);
  const after = (extra) => base.replace(`${row('GC1', 'Important')}\n`, `${row('GC1', 'Important')}\n${extra}\n`);
  const at = (extra) => base.replace('\nVerdict:', `\n${extra}\n\nVerdict:`);
  const bare = (id, sev) => `${id} | ${sev} | planning.md D4 | tickets | defect: a gap |`;
  // a row under the header with no leading | (GFM example 202's row shape)
  assert.deepEqual(route(after(bare('GC2', 'Critical'))), { kind: 'blocked', ids: ['GC2'], why: 'graph-3.md has a Critical row (GC2)' });
  assert.equal(kind(after(bare('GC2', 'Owner'))), 'owner');
  assert.equal(kind(after(bare('GC2', 'Minor'))), null);
  // a line with no | in the table is a one-cell row (GFM example 202): no Severity cell, so it says
  // no severity, and the rows after it are still read; a lone finding id there slips
  assert.equal(kind(after('GC2 loses data, Critical')), null);
  assert.equal(kind(after(`a note under the table\n${bare('GC3', 'Critical')}`)), 'blocked');
  assert.match(route(after('**GC2**'))?.why ?? '', /line 9's GC2 has the severity "", which is none/);
  // another block ends the table: a finding id after it is outside a findings table, never a row
  assert.match(route(after(`- a note\n${bare('GC2', 'Owner')}`))?.why ?? '', /line 10 has finding GC2 outside a findings table/);
  // the Verdict line under the table with no blank line is a one-cell row with no severity
  assert.equal(route(base.replace('\n\nVerdict:', '\nVerdict:')), null);
  // a blank line, or another block (a heading, a list, a quote, a fence, a rule), ends the table
  for (const end of ['', '## Next', '- a note', '1. a note', '> a quote', '```', '---', '***']) assert.equal(kind(after(`${end}\nGC2 loses data, Critical`)), null, JSON.stringify(end));
  // a second table with no leading pipes: read as a findings table
  const pipeless = (sev) => at(`Id | Severity | Rule | Where | Finding | Disposition\n---|---|---|---|---|---\n${bare('GC9', sev)}`);
  assert.deepEqual(route(pipeless('Critical')), { kind: 'blocked', ids: ['GC9'], why: 'graph-3.md has a Critical row (GC9)' });
  assert.equal(kind(pipeless('Owner')), 'owner');
  assert.match(route(pipeless('Major'))?.why ?? '', /line 12's GC9 has the severity "Major"/);
  // one with no Disposition column: its finding id is outside a findings table
  assert.match(route(at(`Id | Note\n---|---\n${bare('GC9', 'Owner')}`))?.why ?? '', /line 12 has finding GC9 outside a findings table/);
  // a finding id leading a line of prose with a |, with or without a leading |, or in a quote
  for (const [line, what] of [[bare('GC9', 'Critical'), 'prose'], [`**GC9** | Owner |`, 'marked'], [`| GC9 | Owner |`, 'a lone row']]) assert.match(route(at(`Some prose.\n\n${line}`))?.why ?? '', /line 12 has finding GC9 outside a findings table|line 12 starts a table/, what);
  assert.match(route(at(`> ${bare('GC9', 'Critical')}`))?.why ?? '', /line 10 is a table row in a blockquote/);
  // an HTML table, whatever it holds: a slip, never read
  for (const sev of ['Critical', 'Owner', 'Minor']) {
    const r = route(at(`<table><tr><th>Id</th><th>Severity</th><th>Disposition</th></tr><tr><td>GC9</td><td>${sev}</td><td></td></tr></table>`));
    assert.equal(r?.kind, 'slip', sev);
    assert.match(r.why, /line 10 has an HTML <table>, which the kit doesn't read: write the findings as a markdown table/);
  }
  assert.equal(kind(at('<TABLE>\n<tr><td>GC9</td></tr>\n</TABLE>')), 'slip', 'any case');
  // a <table> in a code span is text, as GitHub shows it: a finding may name one
  assert.equal(route(record([['GC1', 'Important']]).replace('defect: a gap', 'rows keyed `backfill:<table>:<row id>`')), null);
  // an id-like word that isn't the first cell is no finding
  assert.equal(kind(at('See GC1 | it is fixed')), null);
});

// ED1: a table in a list item is read one column off by a naive split (the marker is a cell); the
// kit slips it, and a finding id leading a list item. Hidden tables (a comment, indented code, a
// fence) are no tables and set no columns for a visible one
test('a table in a list item slips; a hidden table is none and ends one', () => {
  const head = '| Id | Severity | Was | Disposition |';
  const lrow = (id, sev) => `| ${id} | ${sev} | Minor | |`;
  for (const m of ['-', '*', '+', '1.', '1)', '12.']) {
    for (const sev of ['Owner', 'Critical']) {
      const text = `- Reviewer: r\n\n${m} ${head}\n  |---|---|---|---|\n  ${lrow('GC1', sev)}\n\n${HEAD}${row('GC2', 'Minor')}\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
      const r = route(text);
      assert.equal(r?.kind, 'slip', `${m} ${sev}: ${JSON.stringify(r)}`);
      assert.match(r.why, /line 3 starts a table in a list item, which the kit doesn't read: write the findings table at a line's start/, `${m} ${sev}`);
      assert.match(r.why, /line 5 has finding GC1 outside a findings table/, `${m} ${sev}`);
    }
  }
  // the rows as list items too
  assert.match(route(`- Reviewer: r\n\n- ${head}\n- |---|---|---|---|\n- ${lrow('GC1', 'Owner')}\n\nVerdict: CHANGES x\n`)?.why ?? '', /line 5 has finding GC1 outside a findings table/);
  // a lone list-item row with a finding id right after a table: an outside id
  const base = record([['GC1', 'Important']]);
  const after = (extra) => base.replace(`${row('GC1', 'Important')}\n`, `${row('GC1', 'Important')}\n${extra}\n`);
  for (const m of ['-', '1.']) assert.match(route(after(`${m} GC2 | Owner | x | y | z |`))?.why ?? '', /line 9 has finding GC2 outside a findings table/, m);
  // a list item with a | and no id or header is prose
  assert.equal(route(after('- see a | b')), null);
  // a hidden header can't set the columns: Severity is the third column in the hidden one
  const hidden = (wrap) => `- Reviewer: r\n\n${wrap('| Id | Was | Severity | Disposition |\n|---|---|---|---|')}\n${HEAD}${row('GC1', 'Owner')}\n${row('GC2', 'Critical')}\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
  for (const [what, wrap] of [
    ['a comment', (t) => `<!--\n${t}\n-->`],
    ['a one-line comment then the table', (t) => `<!-- ${t.split('\n')[0]} -->`],
    ['indented code', (t) => t.split('\n').map((l) => `    ${l}`).join('\n')],
    ['a backtick fence', (t) => `\`\`\`\n${t}\n\`\`\``],
    ['a tilde fence', (t) => `~~~md\n${t}\n~~~`],
  ]) {
    assert.deepEqual(route(hidden(wrap)), { kind: 'blocked', ids: ['GC2'], why: 'graph-3.md has a Critical row (GC2)' }, what);
    assert.deepEqual(capTable(hidden(wrap)).rows.map((r) => r.severity), ['owner', 'critical'], what);
  }
  // a fence, a comment or indented code under a table ends it: what is inside is not read
  for (const hide of ['```\n| GC9 | Critical | x | y | z | |\n```', '<!--\n| GC9 | Critical | x | y | z | |\n-->', '    not a row']) assert.equal(route(after(hide)), null, hide);
  // but an indented line with a | right under a table might be its row to GitHub: a slip
  assert.match(route(after('    | GC9 | Critical | x | y | z | |'))?.why ?? '', /line 9 is an indented table row, which the kit doesn't read/);
  // an unclosed fence hides the rest, as GitHub does
  assert.equal(route(after('```\n| GC9 | Critical | x | y | z | |')), null);
});

test('two Severity columns slip', () => {
  assert.match(route(record([['GC1', 'Minor']], { head: '| Id | Severity | Rule | Severity | Finding | Disposition |\n|---|---|---|---|---|---|\n' }))?.why ?? '', /line 6 starts a table with two Severity columns: keep one/);
});
