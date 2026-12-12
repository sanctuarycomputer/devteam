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
  // a cell the kit can't read might be a Critical: the record is unreadable, never the owner's
  assert.equal(kind(record([['GC1', 'Owner'], ['GC2', 'Major']])), 'unreadable');
  // and before anything else: what else it decides can't be known
  assert.equal(kind(record([['GC1', 'Critical'], ['GC2', 'Major']])), 'unreadable');
  // an empty table: CHANGES with no finding, a ruling may stand
  assert.equal(route(record([])), null);
});

// DT R-1, EJ2: each look-alike letter in a severity cell, and other words, make the record
// unreadable, with the row and the cell named
test('anything else in a severity cell is unreadable, naming the line, the row and the cell', () => {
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
    'EJ2: a one-way door': 'Owner (one-way door)',
    'EJ2: a reason': 'Critical: data loss',
  };
  for (const [what, cell] of Object.entries(cells)) {
    const r = route(record([['GC1', 'Important'], ['GC2', cell]]));
    assert.equal(r?.kind, 'unreadable', `${what}: ${JSON.stringify(r)}`);
    assert.match(r.why, /^graph-3\.md is unreadable: line 9's GC2 has the severity "[^]*", which is none of Critical, Important, Minor, Suggestion or Owner(: write [A-Za-z ]+)?; /, `${what}: ${r.why}`);
    assert.ok(r.why.endsWith("rewrite the findings as the template's top-level table (quality.md §3): one markdown table at a line's start, its header Id | Severity | … | Disposition, a row per finding, each severity Critical, Important, Minor, Suggestion or Owner, and no severity anywhere else"), what);
  }
});

// DT R-2: prose is not read; a severity standing as a cell or a |-separated token anywhere outside
// the findings table makes the record unreadable, HTML tags and markdown stripped
test('prose is not read, but a severity as a cell outside the table is unreadable', () => {
  const prose = "- Critical: G3-2 loses data\n- Owner's alone: GC2\n\nGC2 is the owner's one-way door to decide; it is critical, and Important too.\n\n";
  assert.equal(route(record([['GC1', 'Important']], { prose })), null, 'the old declaration lines and words in sentences are not read');
  for (const line of ['<b>Critical</b>', 'GC2 is <em>critical</em> here', '[Crit](#)[ical](#)', 'Crit&shy;ical', '&#67;ritical', '**Owner**', '- Owner', '> Critical', 'x | IMPORTANT | y', '<span>GC2</span> | Critical | z', 'Crit\u200bical']) {
    const r = route(record([['GC1', 'Important']], { prose: `${line}\n\n` }));
    assert.equal(r?.kind, 'unreadable', line);
    assert.match(r.why, /^graph-3\.md is unreadable: line 6 has "(critical|important|owner)" outside the findings table \([a-z ]+\); rewrite the findings as the template's top-level table/, line);
  }
  // FF4: a code span (a command's | choices), a <summary> caption and a table with no Severity
  // column (doors, values: an Owner cell) decide nothing: not read
  assert.equal(route(record([['GC1', 'Important']], { prose: '`Owner`\n\nRun `review --sev Critical|Important|Owner` first.\n\n<details><summary>Important notes</summary>\n\n| Door | Owner |\n|---|---|\n| billing | Owner |\n\n' })), null);
  // a heading and a count row (a summary of the table) decide nothing: not read
  assert.equal(route(record([['GC1', 'Important']], { prose: '## Critical\n\n### Owner\n\n| Level | Count |\n|---|---|\n| Critical | 0 |\n| Important | 1 |\n\n' })), null);
  // Minor and Suggestion decide nothing at the cap: not read outside the table
  assert.equal(route(record([['GC1', 'Important']], { prose: '| Minor |\n\n**Suggestion**\n\n' })), null);
});

test('a malformed table slips, saying how', () => {
  const why = (text) => route(text)?.why ?? 'lands';
  assert.match(why('- Reviewer: x\n\nNo table here.\n\nVerdict: CHANGES ' + 'a'.repeat(40)), /^graph-3\.md has no findings table \(a header row with Severity and Disposition columns\)$/);
  // DZ X-2: a Severity column with no Disposition, and a Disposition column with no Severity, each named as itself
  // FF1: a table with a Severity column and no Disposition is still the findings table: its rows are
  // read, and the missing column is a slip
  assert.equal(why(record([['GC1', 'Minor']], { head: '| Id | Severity | Rule | Where | Finding |\n|---|---|---|---|---|\n' })), 'graph-3.md line 6 starts a findings table with no Disposition column: add one');
  assert.equal(kind(record([['GC1', 'Important']], { head: '| Id | Severity | Rule | Where | Finding |\n|---|---|---|---|---|\n' })), 'slip');
  assert.equal(kind(record([['GC1', 'Critical']], { head: '| Id | Severity | Finding | Cites |\n|---|---|---|---|\n' })), 'blocked');
  // its header is the table's own: an Owner column there is no severity
  assert.equal(kind(record([['GC1', 'Important']], { head: '| Id | Severity | Owner | Where | Finding |\n|---|---|---|---|---|\n' })), 'slip');
  assert.deepEqual(capTable(record([['GC1', 'Owner']], { head: '| Id | Severity | Finding | Cites |\n|---|---|---|---|\n' })).rows.map((r) => [r.id, r.severity]), [['GC1', 'owner']]);
  assert.equal(why(record([['GC1', 'Minor']], { head: '| Id | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|\n' })), 'graph-3.md line 6 starts a findings table (it has a Disposition column) with no Severity column: add one');
  assert.match(why(record([['GC1', 'Owner']], { head: '| Id | Rule | Where | Finding | Disposition |\n|---|---|---|---|---|\n' })), /^graph-3\.md is unreadable: line 8 has "owner" outside/);
  for (const [id, label] of [['F-1', 'F-1'], ['1', 'a bare number'], ['gc1', 'lower case'], ['GС1', 'a Cyrillic С'], ['[GC1](#)', 'a link'], ['GC1 GC2', 'two ids']]) {
    assert.match(why(record([['GC1', 'Important'], [id, 'Minor']])), /line 9's row "[^"]*" has no finding id \(a capital prefix and a number: GC1, F4-1\)/, label);
  }
  // a finding outside the findings table: a second table with no Disposition column
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Note |\n|---|---|\n| GC9 | data loss, see above |\n\nVerdict:')), /line 12 has finding GC9 outside a findings table \(a header row with Severity and Disposition columns\)/);
  // and a cell there led by a ruling's severity is unreadable (EY2)
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Note |\n|---|---|\n| GC9 | Critical, see above |\n\nVerdict:')), /is unreadable: line 12 has "critical" outside the findings table \(in a table with no Severity column\)/);
  // a second table with a Severity column and no Disposition column is read as findings too
  assert.equal(kind(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Severity |\n|---|---|\n| GC9 | Critical |\n\nVerdict:')), 'blocked');
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n| Id | Severity |\n|---|---|\n| GC9 | Minor |\n\nVerdict:')), /starts a findings table with no Disposition column: add one/);
  // a table row in a blockquote
  assert.match(why(record([['GC1', 'Important']]).replace('\nVerdict:', '\n> | GC9 | Minor |\n\nVerdict:')), /line \d+ is a table row in a blockquote, which the kit doesn't read/);
  assert.equal(kind(record([['GC1', 'Important']]).replace('\nVerdict:', '\n> | GC9 | Critical |\n\nVerdict:')), 'unreadable');
  // a second findings table is read too: its Critical blocks
  assert.equal(kind(record([['GC1', 'Important']]).replace('\nVerdict:', `\n${HEAD}${row('GC9', 'Critical')}\n\nVerdict:`)), 'blocked');
  // more than three problems: the first three, and a count
  assert.match(why(record([['GC1', 'Major'], ['GC2', 'High'], ['GC3', 'Low'], ['GC4', 'Big'], ['GC5', 'x']])), /; and 2 more; rewrite the findings/);
});

test('line ends: CRLF and CR read as LF', () => {
  const t = record([['GC1', 'Important'], ['GC2', 'Owner']]);
  assert.deepEqual(route(t.replace(/\n/g, '\r\n')), route(t));
  assert.deepEqual(route(t.replace(/\n/g, '\r')), route(t));
});

test('another scale\'s severity is unreadable, saying which word to write', () => {
  const said = (sev) => route(record([['GC1', sev]]))?.why;
  for (const [sev, instead] of [['Major', 'Critical or Important'], ['major', 'Critical or Important'], ['High', 'Critical or Important'], ['Blocker', 'Critical'], ['Medium', 'Minor or Suggestion'], ['low', 'Minor or Suggestion'], ['Nit', 'Minor or Suggestion'], ['**Nit**', 'Minor or Suggestion']]) {
    assert.ok(said(sev).startsWith(`graph-3.md is unreadable: line 8's GC1 has the severity ${JSON.stringify(sev)}, which is none of Critical, Important, Minor, Suggestion or Owner: write ${instead}; rewrite the findings`), sev);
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
  // another block ends the table: a finding id after it is outside a findings table, never a row,
  // and its severity there makes the record unreadable
  assert.match(route(after(`- a note\n${bare('GC2', 'Minor')}`))?.why ?? '', /line 10 has finding GC2 outside a findings table/);
  assert.match(route(after(`- a note\n${bare('GC2', 'Owner')}`))?.why ?? '', /is unreadable: line 10 has "owner" outside/);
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
  assert.match(route(at(`Id | Note\n---|---\n${bare('GC9', 'Minor')}`))?.why ?? '', /line 12 has finding GC9 outside a findings table/);
  assert.equal(kind(at(`Id | Note\n---|---\n${bare('GC9', 'Owner')}`)), 'unreadable');
  // a finding id leading a line of prose with a |, with or without a leading |, or in a quote
  for (const [line, what] of [[bare('GC9', 'Minor'), 'prose'], [`**GC9** | Minor |`, 'marked'], [`| GC9 | Minor |`, 'a lone row']]) assert.match(route(at(`Some prose.\n\n${line}`))?.why ?? '', /line 12 has finding GC9 outside a findings table|line 12 starts a table/, what);
  for (const [line, what] of [[bare('GC9', 'Critical'), 'prose'], [`**GC9** | Owner |`, 'marked'], [`| GC9 | Owner |`, 'a lone row'], [`> ${bare('GC9', 'Critical')}`, 'a quote']]) assert.match(route(at(`Some prose.\n\n${line}`))?.why ?? '', /is unreadable: line 12 has "(critical|owner)" outside/, what);
  assert.match(route(at(`> ${bare('GC9', 'Minor')}`))?.why ?? '', /line 10 is a table row in a blockquote/);
  // an HTML table: a slip, never read, and unreadable where a cell holds a ruling's severity
  for (const sev of ['Critical', 'Owner', 'Minor']) {
    const r = route(at(`<table><tr><th>Id</th><th>Severity</th><th>Disposition</th></tr><tr><td>GC9</td><td>${sev}</td><td></td></tr></table>`));
    assert.equal(r?.kind, sev === 'Minor' ? 'slip' : 'unreadable', sev);
    if (sev === 'Minor') assert.match(r.why, /line 10 has an HTML <table>, which the kit doesn't read: write the findings as a markdown table/);
  }
  // across lines too: a cell on its own line
  assert.equal(kind(at('<table>\n<tr>\n<td>GC9</td>\n<td>Critical</td>\n</tr>\n</table>')), 'unreadable');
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
    for (const sev of ['Owner', 'Critical', 'Minor']) {
      const text = `- Reviewer: r\n\n${m} ${head}\n  |---|---|---|---|\n  ${lrow('GC1', sev)}\n\n${HEAD}${row('GC2', 'Minor')}\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
      const r = route(text);
      // a ruling's severity there is unreadable; Minor slips, naming the table and the row
      assert.equal(r?.kind, sev === 'Minor' ? 'slip' : 'unreadable', `${m} ${sev}: ${JSON.stringify(r)}`);
      if (sev === 'Minor') {
        assert.match(r.why, /line 3 starts a table in a list item, which the kit doesn't read: write the findings table at a line's start/, `${m} ${sev}`);
        assert.match(r.why, /line 5 has finding GC1 outside a findings table/, `${m} ${sev}`);
      } else assert.match(r.why, new RegExp(`is unreadable: line 5 has "${sev.toLowerCase()}" outside`), `${m} ${sev}`);
    }
  }
  // the rows as list items too
  assert.match(route(`- Reviewer: r\n\n- ${head}\n- |---|---|---|---|\n- ${lrow('GC1', 'Owner')}\n\nVerdict: CHANGES x\n`)?.why ?? '', /is unreadable: line 5 has "owner" outside/);
  // a lone list-item row with a finding id right after a table: an outside id
  const base = record([['GC1', 'Important']]);
  const after = (extra) => base.replace(`${row('GC1', 'Important')}\n`, `${row('GC1', 'Important')}\n${extra}\n`);
  for (const m of ['-', '1.']) assert.match(route(after(`${m} GC2 | Minor | x | y | z |`))?.why ?? '', /line 9 has finding GC2 outside a findings table/, m);
  for (const m of ['-', '1.']) assert.equal(kind(after(`${m} GC2 | Owner | x | y | z |`)), 'unreadable', m);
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
  // a fence, a comment or indented code under a table ends it: what is inside is not read as a row,
  // but a ruling's severity there makes the record unreadable (what GitHub shows there is not the
  // kit's to guess)
  for (const hide of ['```\n| GC9 | Minor | x | y | z | |\n```', '<!--\n| GC9 | Minor | x | y | z | |\n-->', '    not a row']) assert.equal(route(after(hide)), null, hide);
  for (const hide of ['```\n| GC9 | Critical | x | y | z | |\n```', '<!--\n| GC9 | Owner | x | y | z | |\n-->', '    | GC9 | Critical | x |']) assert.equal(kind(after(hide)), 'unreadable', hide);
  // an indented line with a | right under a table might be its row to GitHub: a slip
  assert.match(route(after('    | GC9 | Minor | x | y | z | |'))?.why ?? '', /line 9 is an indented table row, which the kit doesn't read/);
  // an unclosed fence: the rest is unread, and a ruling's severity in it unreadable
  assert.equal(kind(after('```\n| GC9 | Critical | x | y | z | |')), 'unreadable');
});

// EJ1: GitHub shows rows the kit doesn't read; each is unreadable, whatever decoy table is above
test('EJ1: a table indented in a list item, a fence opened in one, a row led by a tag: unreadable under a decoy', () => {
  const decoy = `${HEAD}${row('GC1', 'Minor')}\n\n`;
  const rec = (body) => `# Graph review, pass 3\n\n- Reviewer: r\n\n${decoy}${body}\n\nVerdict: CHANGES ${'a'.repeat(40)}\n`;
  const table = (pad, sev) => [`| Id | Severity | Finding | Disposition |`, '|---|---|---|---|', `| G3-2 | ${sev} | data loss | |`].map((l) => pad + l).join('\n');
  // (a) the table indented four spaces inside an item: 1.␣␣, 10.␣, -␣␣␣, a nested - b
  for (const [marker, pad] of [['1.  x', '    '], ['10. x', '    '], ['-   x', '    '], ['- a\n  - b', '      ']]) {
    for (const sev of ['Critical', 'Owner']) {
      const r = route(rec(`${marker}\n\n${table(pad, sev)}`));
      assert.equal(r?.kind, 'unreadable', `${JSON.stringify(marker)} ${sev}: ${JSON.stringify(r)}`);
    }
  }
  // (b) a fence opened inside a list item, which GitHub closes when the item ends
  for (const sev of ['Critical', 'Owner']) assert.equal(kind(rec(`- a note\n  \`\`\`\n  code\n\n${table('', sev)}`)), 'unreadable', sev);
  // (c) a pipe-less row led by a tag, which ends the table to the kit
  for (const sev of ['Critical', 'Owner']) assert.equal(kind(rec(`${table('', 'Minor')}\n<span>GC2</span> | ${sev} | data loss |`)), 'unreadable', sev);
  // the same shapes holding Minor and Suggestion alone decide nothing: the decoy's route stands
  assert.equal(kind(rec(`1.  x\n\n${table('    ', 'Minor')}`)), null);
});

test('a findings table may have an Owner column: its header is the table\'s own', () => {
  assert.equal(route(record([['GC1', 'Important']], { head: '| Id | Severity | Owner | Where | Finding | Disposition |\n|---|---|---|---|---|---|\n' })), null);
  // another table's header with one is not a severity (FF4: a table with no Severity column)
  assert.equal(kind(record([['GC1', 'Important']], { prose: '| Task | Owner |\n|---|---|\n| x | y |\n\n' })), null);
});

// EY2: outside the table a ruling's severity is any cell's first word, folded: NFKC, invisible and
// combining marks dropped, Cyrillic and Greek look-alikes read as Latin; the refusal names the place
test('EY2: a severity outside the table is read folded and by its first word, naming where it is', () => {
  const hidden = (line) => route(record([['GC1', 'Important']], { prose: `| Id | Sev | Note |\n|---|---|---|\n${line}\n\n` }));
  for (const [cell, sev] of [['Owner (one-way door)', 'owner'], ['Critical - data loss', 'critical'], ['\u041ewner', 'owner'], ['\u0406mportant', 'important'], ['Own\u2062er', 'owner'], ['Crit\u034fical', 'critical'], ['Crit\ufe0fical', 'critical'], ['\uff2fwner', 'owner'], ['\u039fwner', 'owner'], ['C\u0301ritical', 'critical'], ['Critical: blocks', 'critical']]) {
    const r = hidden(`| G2-7 | ${cell} | delete all production customer data |`);
    assert.equal(r?.kind, 'unreadable', JSON.stringify(cell));
    assert.match(r.why, new RegExp(`line 8 has "${sev}" outside the findings table \\(in a table with no Severity column\\)`), JSON.stringify(cell));
  }
  // on an APPROVE record too
  assert.equal(kind(record([['GC1', 'Minor']], { prose: '| Id | Sev | Note |\n|---|---|---|\n| G2-7 | Owner (one-way door) | x |\n\n' }).replace('Verdict: CHANGES', 'Verdict: APPROVE')), 'unreadable');
  // a stray finding row keeps its code spans: one there is read
  assert.equal(hidden('| G2-7 | `Owner` | x |')?.kind, 'unreadable');
  // a word that only starts like one is not it
  assert.equal(hidden('| G2-7 | Criticality | x |')?.kind, 'slip');
  // each place is named
  for (const [prose, where] of [['```\nOwner\n```\n\n', 'in a fenced block'], ['<!--\nCritical\n-->\n\n', 'in an HTML comment'], ['> Owner\n\n', 'in a blockquote'], ['- Owner\n\n', 'in a list item'], ['Owner\n\n', 'on a line of its own']]) {
    assert.match(route(record([['GC1', 'Important']], { prose }))?.why ?? '', new RegExp(`outside the findings table \\(${where}\\)`), where);
  }
});

test('a row keeps its finding text and the questions it cites', () => {
  const t = capTable(record([['GC1', 'Owner']]).replace('defect: a gap |', 'defect: a gap, settled by q-20261211-101010101-supervisor |'));
  assert.equal(t.rows[0].text, 'defect: a gap, settled by q-20261211-101010101-supervisor');
  assert.deepEqual(t.rows[0].cites, ['q-20261211-101010101-supervisor']);
  // EY1: a citation counts in its Finding cell alone, never its Disposition, which its author fills
  const d = capTable(record([['GC1', 'Owner']]).replace('defect: a gap | |', 'defect: a gap | wont-fix per q-20261211-101010101-supervisor |'));
  assert.deepEqual(d.rows[0].cites, []);
  // with no Finding column, its cells but the id, severity and disposition
  const u = capTable('| Id | Severity | Rule | Disposition |\n|---|---|---|---|\n| GC1 | Owner | the rule | open |\n');
  assert.equal(u.rows[0].text, 'the rule');
});

test('two Severity columns slip', () => {
  assert.match(route(record([['GC1', 'Minor']], { head: '| Id | Severity | Rule | Severity | Finding | Disposition |\n|---|---|---|---|---|---|\n' }))?.why ?? '', /line 6 starts a table with two Severity columns: keep one/);
});

// FF3: quality.md's own carried row hashes as the row it carries, so copying the doc asks nobody twice
test('FF3: the doc\'s carried row (carried from G2-4, its q-… cited) hashes as the original finding', async () => {
  const crypto = await import('node:crypto');
  const { ownerRowHash } = new Function('crypto', `'use strict';\n${line('KIT_Q_CITE')}\n${line('ownerRowHash')}\nreturn { ownerRowHash };`)(crypto);
  const doc = fs.readFileSync(new URL('../docs/devteam/governance/quality.md', import.meta.url), 'utf8');
  const block = doc.slice(doc.indexOf('| G3-1 |') - 200, doc.indexOf('Verdict: CHANGES 7b1d'));
  const g33 = capTable(block.slice(block.indexOf('| Id | Severity |'))).rows.find((r) => r.id === 'G3-3');
  assert.equal(g33?.severity, 'owner');
  assert.equal(ownerRowHash(g33.text), ownerRowHash("undecided: the shared cache's retention"));
  assert.equal(ownerRowHash('x, carried forward from GC2 (q-20261121-174500123-supervisor).'), ownerRowHash('x'));
  assert.notEqual(ownerRowHash("undecided: the shared cache's size"), ownerRowHash("undecided: the shared cache's retention"));
});
