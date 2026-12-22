// The canvas tokens export (docs/devteam/scripts/canvas.mjs `exportTokens`, kit-1490): tokens.json and
// tokens.css, by canvas-doc@1 §11, held here to the contract's words, to the web export that uses the
// same variables (A11) and to goldens. Names start `canvas export tokens:`, but A11's; this file obeys
// contract §13's skip rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as canvas from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'canvas');
const readText = (name) => cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8');
const readFix = (name) => JSON.parse(readText(name));
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r.errors)); return r; };
const fileOf = (r, name) => r.files.find((f) => f.name === name).text;
// tokens.css's variables in order, [name, value]
const varsOf = (css) => {
  const m = /^:root\{(.*)\}\n$/.exec(css);
  assert.ok(m, `one :root block and a line feed: ${css}`);
  return m[1] === '' ? [] : m[1].split(';').map((d) => { const i = d.indexOf(':'); return [d.slice(0, i), d.slice(i + 1)]; });
};
// every `$ref` a node holds, wherever it sits (a variant's and an override's too)
const refsOf = (o) => Object.entries(o).flatMap(([k, v]) => (k === '$ref' ? [v] : v && typeof v === 'object' ? refsOf(v) : []));
// every token of the document, [path, token]
const tokensOf = (group, at = '') => Object.entries(group).flatMap(([k, v]) => ('$type' in v ? [[at + k, v]] : tokensOf(v, `${at}${k}.`)));
// the same token with every part of its value another one
const other = {
  color: (v) => { v.components = v.components.map((c) => (c > 0.5 ? c - 0.31 : c + 0.31)); delete v.hex; },
  dimension: (v) => { v.value += 1; },
  fontFamily: () => 'mono',
  fontWeight: () => 300,
  number: (v) => v + 0.25,
  typography: (v) => { v.fontFamily = 'mono'; v.fontSize.value += 1; v.fontWeight = 300; v.lineHeight += 0.25; v.letterSpacing.value += 1; },
};

test('canvas A11: tokens.json is the document\'s tokens, tokens.css the block canvas.css opens with, and every $ref of the web export a var() it defines', () => {
  const doc = readFix('doc-export.json');
  const r = ok(canvas.exportTokens(doc));
  assert.deepEqual(r.files.map((f) => f.name), ['tokens.json', 'tokens.css']);
  assert.equal(fileOf(r, 'tokens.json'), `${JSON.stringify(doc.tokens, null, 2)}\n`, 'the tokens as stored');
  const web = ok(canvas.exportWeb(doc));
  const css = fileOf(web, 'canvas.css');
  const root = fileOf(r, 'tokens.css');
  assert.equal(css.slice(0, css.indexOf('\n') + 1), root, 'canvas.css\'s first line, byte for byte');
  const defined = new Set(varsOf(root).map(([name]) => name));
  const rest = css.slice(root.length);
  const used = new Set([...rest.matchAll(/var\(([^)]*)\)/g)].map((m) => m[1]));
  for (const v of used) assert.ok(defined.has(v), `${v} is a variable of tokens.css`);
  // every token a node names is used by its variable
  const byPath = new Map(tokensOf(doc.tokens));
  const names = canvas.cssName(doc).token;
  const refs = new Set(refsOf(doc.nodes));
  assert.ok(refs.size >= 10, `the fixture names tokens (${refs.size})`);
  for (const ref of refs) {
    const own = byPath.get(ref).$type === 'typography' ? ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'].map((p) => `-${p}`) : [''];
    for (const end of own) assert.ok(used.has(`--${names.get(ref)}${end}`), `${ref} is var(--${names.get(ref)}${end})`);
  }
  // and never by its value: with every token's value another one, only the token block changes
  const changed = readFix('doc-export.json');
  for (const [, t] of tokensOf(changed.tokens)) t.$value = other[t.$type](t.$value) ?? t.$value;
  const web2 = ok(canvas.exportWeb(changed));
  const css2 = fileOf(web2, 'canvas.css');
  const root2 = fileOf(ok(canvas.exportTokens(changed)), 'tokens.css');
  const was = new Map(varsOf(root));
  for (const [name, x] of varsOf(root2)) assert.notEqual(x, was.get(name), `${name} is another value`);
  assert.ok(css2.startsWith(root2));
  assert.equal(css2.slice(root2.length), rest, 'no rule of canvas.css holds a token\'s value');
  assert.deepEqual(web2.files.slice(0, -1), web.files.slice(0, -1), 'nor a page');
});

test('canvas export tokens: a typography token is its five variables, in order, where it is claimed', () => {
  const doc = readFix('doc-export.json');
  const five = [['--type-heading-font-family', 'serif'], ['--type-heading-font-size', '24px'], ['--type-heading-font-weight', '700'],
    ['--type-heading-line-height', '1.25'], ['--type-heading-letter-spacing', '0.5px']];
  const vars = varsOf(fileOf(ok(canvas.exportTokens(doc)), 'tokens.css'));
  assert.deepEqual(vars.filter(([name]) => name.startsWith('--type-heading')), five);
  // a token after it whose name is one of the five is numbered, so no variable is written twice
  doc.tokens.type['heading-font-size'] = { $type: 'dimension', $value: { value: 3, unit: 'px' } };
  const more = varsOf(fileOf(ok(canvas.exportTokens(doc)), 'tokens.css'));
  assert.deepEqual(more.filter(([name]) => name.startsWith('--type-heading')), [...five, ['--type-heading-font-size-2', '3px']]);
});

test('canvas export tokens: the same document gives the same bytes, equal to the goldens, and is left alone', () => {
  const doc = readFix('doc-export.json');
  const before = JSON.stringify(doc);
  const a = canvas.exportTokens(doc);
  assert.deepEqual(canvas.exportTokens(doc), a, 'twice from one document');
  assert.deepEqual(canvas.exportTokens(readFix('doc-export.json')), a, 'and from a fresh copy');
  assert.equal(JSON.stringify(doc), before, 'the document is unchanged');
  assert.equal(fileOf(a, 'tokens.json'), readText('golden-tokens-export.json'));
  assert.equal(fileOf(a, 'tokens.css'), readText('golden-tokens-export.css'));
});

test('canvas export tokens: a document with no token gives {} and :root{}', () => {
  const r = ok(canvas.exportTokens(readFix('doc-minimal.json')));
  assert.deepEqual(r.files, [{ name: 'tokens.json', text: '{}\n' }, { name: 'tokens.css', text: ':root{}\n' }]);
  assert.deepEqual(r.report, { loose: [], cut: [], images: [] });
});

test('canvas export tokens: the report is the web export\'s, loose, cut and images', { timeout: 120000 }, () => {
  for (const name of ['doc-export.json', 'doc-every-type.json', 'hostile.json']) {
    const doc = readFix(name);
    assert.deepEqual(ok(canvas.exportTokens(doc)).report, ok(canvas.exportWeb(doc)).report, name);
  }
  assert.deepEqual(canvas.exportTokens(readFix('doc-export.json')).report, { loose: [{ id: 'badge', page: 'checkout', parent: 'board' }], cut: [], images: ['429be16d0a91e377.png'] });
  // 450 instances of a 10000-`<` text: the web export cuts the last ones
  const nodes = { comp: { type: 'component', parent: 'p', name: 'Big', children: ['comp-t'] }, 'comp-t': { type: 'text', parent: 'comp', text: '<'.repeat(10000) } };
  const ids = Array.from({ length: 450 }, (_, i) => `i${i}`);
  for (const id of ids) nodes[id] = { type: 'instance', parent: 'p', component: 'comp', name: id };
  const big = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: ['comp', ...ids] }], nodes };
  const { report } = ok(canvas.exportTokens(big));
  assert.ok(report.cut.length > 0, 'instances are cut');
  assert.deepEqual(report, ok(canvas.exportWeb(big)).report);
});

test('canvas export tokens: a canvas too large for the web export still gives its tokens, its loose nodes listed and no cut or image', { timeout: 120000 }, () => {
  // 410 texts of 10000 `<` in a frame that places them by hand: 16.4 M characters of page outside instances
  const doc = readFix('doc-export.json');
  const kids = Array.from({ length: 410 }, (_, i) => `t${i}`);
  doc.nodes.wall = { type: 'frame', parent: 'checkout', name: 'Wall', children: kids };
  for (const id of kids) doc.nodes[id] = { type: 'text', parent: 'wall', text: '<'.repeat(10000) };
  doc.pages[0].children.push('wall');
  const web = canvas.exportWeb(doc);
  assert.deepEqual([web.ok, web.errors?.length, web.errors?.[0].code, web.errors?.[0].where], [false, 1, 'limit', 'export'], 'the web export is refused');
  const r = ok(canvas.exportTokens(doc));
  assert.equal(fileOf(r, 'tokens.css'), readText('golden-tokens-export.css'));
  assert.deepEqual(r.report, { loose: [{ id: 'badge', page: 'checkout', parent: 'board' }, ...kids.map((id) => ({ id, page: 'checkout', parent: 'wall' }))], cut: [], images: [] });
});

test('canvas export tokens: a document that is not valid gives validate\'s list', () => {
  const doc = readFix('doc-export.json');
  doc.tokens.space.s.$value.unit = 'rem';
  const errors = canvas.validate(doc, { images: null });
  assert.ok(errors.length > 0);
  assert.deepEqual(canvas.exportTokens(doc), { ok: false, errors });
});

test('canvas export tokens: no valid document\'s tokens can pass EXPORT_MAX_CHARS', () => {
  // why exportTokens has no cap check: tokens.json is part of canvas.json, never longer than it, and
  // tokens.css at most `tokens` times five variables, each a path's characters and under 100 more
  const L = canvas.LIMITS;
  const css = L.tokens * 5 * (L.tokenDepth * (L.tokenSegmentChars + 1) + 100);
  assert.ok(L.docBytes + css < canvas.EXPORT_MAX_CHARS, `${L.docBytes} + ${css}`);
});
