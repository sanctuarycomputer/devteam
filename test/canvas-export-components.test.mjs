// Components in the canvas web export (docs/devteam/scripts/canvas.mjs `exportWeb` and `componentRules`,
// kit-1489), by canvas-doc@1 §11 "Components are classes": a component's rules once, each variant a
// modifier, its markup as a <template> in each page that uses it, and each instance a copy with only its own
// overrides and prop values; and, in headless Chrome, an instance drawn as resolve() gives it (staticPage,
// which expands every instance by resolve, is that drawing). This file obeys contract §13's skip rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as canvas from '../docs/devteam/scripts/canvas.mjs';
import { openChrome, canDrive } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, 'fixtures', 'canvas');
const readFix = (name) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
const exported = (doc) => {
  const r = canvas.exportWeb(doc);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r;
};
const fileOf = (r, name) => r.files.find((f) => f.name === name).text;
// canvas.css's rules in order, as [selector, declarations], the :root block and the reset aside
const ruleList = (r) => fileOf(r, 'canvas.css').split('\n').slice(2).filter(Boolean).map((l) => { const i = l.indexOf('{'); return [l.slice(0, i), l.slice(i + 1, -1)]; });
const rulesOf = (r) => new Map(ruleList(r));
// the lines of a page's file from its <main> to its </main>, both left out
const mainOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>')).split('\n').slice(1, -1);

test('canvas A10: doc-export.json\'s component writes its rules once, each variant as a modifier, its markup as a template, and each instance as a copy with only its own overrides', () => {
  const doc = readFix('doc-export.json');
  const r = exported(doc);
  const list = ruleList(r);
  const rules = rulesOf(r);
  const sels = list.map(([s]) => s);
  // the component's rules, once: its box as .button, where the definition sits as .button-at
  assert.equal(sels.filter((s) => s === '.button').length, 1, '.button once');
  assert.equal(rules.get('.button'), 'display:flex;flex-direction:row;gap:0px;padding:0px 0px 0px 0px;align-items:flex-start;justify-content:flex-start;border:1px solid var(--color-ink);border-radius:6px;overflow:hidden');
  assert.equal(rules.get('.button-at'), 'position:absolute;left:440px;top:380px');
  assert.equal(sels.indexOf('.button-at'), sels.indexOf('.button') + 1, '.button-at right after .button');
  for (const [sel, decls] of [['.face', 'display:flex;flex-direction:row;gap:8px;padding:8px 16px 8px 16px;align-items:center;justify-content:flex-start;background-color:var(--color-surface)'],
    ['.mark', 'width:10px;height:10px;background-color:#f59e0b;border-radius:50%'],
    ['.label', 'white-space:pre-wrap;font-family:sans-serif;font-size:14px;font-weight:700;line-height:1.5;color:var(--color-ink);text-align:left']]) {
    assert.equal(sels.filter((s) => s === sel).length, 1, `${sel} once`);
    assert.equal(rules.get(sel), decls, `${sel}: its base values`);
  }
  // the variant: a modifier rule for each layer it changes, whole, no prop default in it (Mark stays shown)
  const variant = list.filter(([s]) => s.includes('--'));
  assert.deepEqual(variant, [
    ['.button--primary .face', 'display:flex;flex-direction:row;gap:8px;padding:8px 16px 8px 16px;align-items:center;justify-content:flex-start;background-color:var(--color-brand)'],
    ['.button--primary .label', 'white-space:pre-wrap;font-family:sans-serif;font-size:14px;font-weight:700;line-height:1.5;color:#ffffff;text-align:left'],
  ]);
  // the order: base rules, then the variant's, then the instances', each instance's own class first
  const at = (s) => sels.indexOf(s);
  assert.ok(Math.max(...['.button', '.button-at', '.face', '.mark', '.label', '.badge'].map(at)) < at('.button--primary .face'), 'base rules before the variant\'s');
  assert.deepEqual(sels.slice(at('.button--primary .label') + 1), ['.later', '.later .mark', '.pay', '.pay .face', '.pay .label'], 'then the instances\', only their own');
  // the instances' rules: Later's mark hidden by the prop's default; Pay's own gap and colour over its variant
  assert.equal(rules.get('.later'), '');
  assert.equal(rules.get('.later .mark'), 'width:10px;height:10px;display:none;background-color:#f59e0b;border-radius:50%');
  assert.equal(rules.get('.pay'), '');
  assert.equal(rules.get('.pay .face'), 'display:flex;flex-direction:row;gap:12px;padding:8px 16px 8px 16px;align-items:center;justify-content:flex-start;background-color:var(--color-brand)');
  assert.equal(rules.get('.pay .label'), 'white-space:pre-wrap;font-family:sans-serif;font-size:14px;font-weight:700;line-height:1.5;color:#fef3c7;text-align:left');
  // the markup: the definition's root has both classes, each instance's its own, the component's and its
  // variant's; each copied layer its base class; the copied text the resolved one
  const html = fileOf(r, 'checkout.html');
  assert.ok(html.includes('<div class="button button-at" data-node="button">'), 'the definition: .button and .button-at');
  assert.ok(html.includes('<div class="later button" data-node="later">'), 'Later: its class and .button');
  assert.ok(html.includes('<div class="pay button button--primary" data-node="pay">'), 'Pay: its class, .button and .button--primary');
  for (const inst of ['later', 'pay']) {
    for (const [node, c] of [['button-face', 'face'], ['button-mark', 'mark'], ['button-label', 'label']]) {
      assert.match(html, new RegExp(`<div class="${c}" data-in="${inst}" data-node="${node}">`), `${inst}'s copy of ${node}: its base class alone`);
    }
  }
  assert.ok(html.includes('data-in="later" data-node="button-label">Later</div>'), "Later's text: the prop's default");
  assert.ok(html.includes('data-in="pay" data-node="button-label">Pay now</div>'), "Pay's text: its prop value");
  // the template: once, at the end of <main>, the definition's markup with its root's class alone
  const lines = mainOf(html);
  assert.equal(html.split('<template').length - 1, 1, 'one template');
  const t = lines.indexOf('  <template data-component="button">');
  assert.ok(t > 0, 'the template is there');
  assert.equal(lines.at(-1), '  </template>', 'it ends <main>');
  const def = lines.findIndex((l) => l === '  <div class="button button-at" data-node="button">');
  const defEnd = lines.indexOf('  </div>', def);
  const want = lines.slice(def, defEnd + 1).map((l) => `  ${l}`);
  want[0] = '    <div class="button" data-node="button">';
  assert.deepEqual(lines.slice(t + 1, -1), want, 'the definition\'s markup, its root .button alone');
  // only its own: with Pay's overrides gone, its copy is the variant's, and Pay writes no rule for a layer
  const bare = clone(doc);
  delete bare.nodes.pay.overrides;
  assert.deepEqual(ruleList(exported(bare)).map(([s]) => s).filter((s) => s.startsWith('.pay')), ['.pay'], 'no rule for what the variant already gives');
});

test('canvas export components: a variant writes a rule for each layer whose declarations change, its parent\'s layout among their causes', () => {
  // a variant that turns Face into a column: Label, filling the width, was flex:1 1 0 in the row and is
  // align-self:stretch in the column, so it gets a rule though the variant doesn't name it
  const d = readFix('doc-export.json');
  d.nodes['button-label'].size = { w: 'fill' };
  d.nodes.button.variants.stack = { 'button-face': { 'layout.mode': 'column' } };
  const rules = rulesOf(exported(d));
  assert.equal(rules.get('.label'), 'flex:1 1 0;white-space:pre-wrap;font-family:sans-serif;font-size:14px;font-weight:700;line-height:1.5;color:var(--color-ink);text-align:left');
  assert.equal(rules.get('.button--stack .face'), 'display:flex;flex-direction:column;gap:8px;padding:8px 16px 8px 16px;align-items:center;justify-content:flex-start;background-color:var(--color-surface)');
  assert.equal(rules.get('.button--stack .label'), 'align-self:stretch;white-space:pre-wrap;font-family:sans-serif;font-size:14px;font-weight:700;line-height:1.5;color:var(--color-ink);text-align:left;flex:revert');
  assert.ok(!rules.has('.button--stack .mark'), 'Mark, fixed in both, gets none');
});

test('canvas export components: variant names are sanitised and numbered among their component\'s variants, in key order', () => {
  const d = readFix('doc-export.json');
  d.nodes.button.variants = { Big_one: { 'button-label': { color: '#000000' } }, big_One: { 'button-label': { color: '#111111' } }, primary: d.nodes.button.variants.primary };
  const names = canvas.cssName(d);
  assert.deepEqual([...names.variant.get('button')], [['Big_one', 'big-one'], ['big_One', 'big-one-2'], ['primary', 'primary']]);
  const rules = rulesOf(exported(d));
  assert.equal(rules.get('.button--big-one .label')?.includes('color:#000000'), true);
  assert.equal(rules.get('.button--big-one-2 .label')?.includes('color:#111111'), true);
  // the variant section: the component's variants in key order
  const order = [...rules.keys()].filter((k) => k.startsWith('.button--'));
  assert.deepEqual(order, ['.button--big-one .label', '.button--big-one-2 .label', '.button--primary .face', '.button--primary .label'], 'variants in key order');
});

test('canvas export components: a template is in each page that holds the component or an instance of it, at any depth, in document order', () => {
  // doc-every-type.json: Buy, on the first page, is an instance of Button, defined on the second; then a
  // page of one rect; a page defining C and D (D holding J, an instance of C); and a page of K, D's instance
  const d = readFix('doc-every-type.json');
  d.pages.push({ id: 'p-three', name: 'Three', children: ['plain', 'c', 'dd'] }, { id: 'p-four', name: 'Four', children: ['k'] });
  Object.assign(d.nodes, {
    plain: { type: 'rect', parent: 'p-three', name: 'Plain' },
    c: { type: 'component', parent: 'p-three', name: 'C', children: ['c-r'] }, 'c-r': { type: 'rect', parent: 'c', name: 'R' },
    dd: { type: 'component', parent: 'p-three', name: 'D', children: ['j'] }, j: { type: 'instance', parent: 'dd', name: 'J', component: 'c' },
    k: { type: 'instance', parent: 'p-four', name: 'K', component: 'dd' },
  });
  d.pages.splice(2, 0, { id: 'p-none', name: 'None', children: ['lone'] });
  d.nodes.lone = { type: 'rect', parent: 'p-none', name: 'Lone' };
  assert.deepEqual(canvas.validate(d, { images: null }), []);
  const r = exported(d);
  const templates = (name) => [...fileOf(r, name).matchAll(/<template data-component="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(templates('checkout.html'), ['button'], 'the page of an instance whose component is on a later page');
  assert.deepEqual(templates('parts.html'), ['button'], "the component's own page");
  assert.deepEqual(templates('none.html'), [], 'a page with no component and no instance: none');
  assert.deepEqual(templates('three.html'), ['c', 'dd'], 'C and D, defined there, in document order (D holds J, of C)');
  assert.deepEqual(templates('four.html'), ['c', 'dd'], "K's page: D, and C, whose instance J is in K's copy");
  // the template's content is not part of the page's pairs, and holds its own copy of J
  const four = fileOf(r, 'four.html');
  const tpl = four.slice(four.indexOf('<template data-component="dd">'));
  assert.ok(tpl.includes('<div class="d" data-node="dd">') && tpl.includes('<div class="j c" data-node="j">') && tpl.includes('<div class="r" data-in="j" data-node="c-r">'), tpl);
});

test('canvas export components: a vector in a component: its variant\'s path rule, and an instance\'s path rule against it', () => {
  // V holds a vector; its variant alt fills it another colour and strokes it; I1 in alt takes the stroke
  // away again, I2 in alt sets nothing
  const doc = {
    canvas: 1, rev: 0, tokens: {},
    pages: [{ id: 'p', name: 'P', children: ['v', 'i1', 'i2'] }],
    nodes: {
      v: { type: 'component', parent: 'p', name: 'V', layout: { mode: 'row' }, children: ['v-icon'], variants: { alt: { 'v-icon': { fill: '#222222', stroke: '#333333', strokeWidth: 2 } } } },
      'v-icon': { type: 'vector', parent: 'v', name: 'Icon', size: { w: 16, h: 16 }, path: 'M0 0 L16 16', fill: '#111111' },
      i1: { type: 'instance', parent: 'p', name: 'I1', component: 'v', variant: 'alt', overrides: { 'v-icon': { stroke: null } } },
      i2: { type: 'instance', parent: 'p', name: 'I2', component: 'v', variant: 'alt' },
    },
  };
  assert.deepEqual(canvas.validate(doc, { images: null }), []);
  const rules = rulesOf(exported(doc));
  assert.equal(rules.get('.icon path'), 'fill:#111111');
  assert.equal(rules.get('.v--alt .icon path'), 'fill:#222222;stroke:#333333;stroke-width:2px');
  assert.equal(rules.get('.i1 .icon path'), 'fill:#222222;stroke:revert;stroke-width:revert', "I1: the variant's stroke set back");
  assert.ok(!rules.has('.i2 .icon path'), 'I2: the variant already gives its path');
});

test('canvas export components: a hidden instance\'s own class hides it, after its component\'s box', () => {
  const d = readFix('doc-export.json');
  d.nodes.later.visible = false;
  const list = ruleList(exported(d));
  const sels = list.map(([x]) => x);
  assert.equal(new Map(list).get('.later'), 'display:none');
  assert.ok(sels.indexOf('.later') > sels.indexOf('.button'), '.later comes after .button, so its display wins');
});

test('canvas export components: a template\'s text counts as inside instances, so templates never make an export refused', { timeout: 180000 }, () => {
  // 99 pages each holding an instance of Big (one 10000-`<` text) and its template, then a page of texts
  // sized so the text outside instances ends just under the cap: the templates and copies take the whole
  // past it, the export is not refused, and every template was written
  const lt = '<'.repeat(10000);
  const docOf = (chunks) => {
    const nodes = { big: { type: 'component', parent: 'q0', name: 'Big', children: ['big-t'] }, 'big-t': { type: 'text', parent: 'big', text: lt } };
    const pages = [];
    for (let i = 0; i < 99; i++) {
      nodes[`z${i}`] = { type: 'instance', parent: `q${i}`, name: `Z${i}`, component: 'big' };
      pages.push({ id: `q${i}`, name: `Q${i}`, children: i === 0 ? ['big', `z${i}`] : [`z${i}`] });
    }
    // ids and names of one width, so each chunk adds the same characters around its text
    const kids = chunks.map((n, i) => { const id = `t${String(i).padStart(4, '0')}`; nodes[id] = { type: 'text', parent: 'last', name: id, text: '<'.repeat(n) }; return id; });
    pages.push({ id: 'last', name: 'Last', children: kids });
    return { canvas: 1, rev: 0, tokens: {}, pages, nodes };
  };
  // what an export wrote outside instances, read from its files: a page's lines but its templates' and its
  // copies' (they carry data-in), and every rule (these documents have no rule for a copy's layer)
  const outside = (r) => r.files.reduce((sum, f) => {
    if (f.name.endsWith('.css')) return sum + f.text.length;
    const bare = f.text.replace(/ *<template data-component="[^"]*">\n[\s\S]*?<\/template>\n/g, '');
    return sum + bare.split('\n').map((l, i, all) => (i < all.length - 1 ? `${l}\n` : l)).filter((l) => !l.includes(' data-in="')).reduce((a, l) => a + l.length, 0);
  }, 0);
  const tags = (r) => r.files.reduce((sum, f) => sum + [...f.text.matchAll(/ *<template data-component="[^"]*">\n| *<\/template>\n/g)].reduce((a, m) => a + m[0].length, 0), 0);
  const first = exported(docOf([10000]));
  const perChunk = outside(exported(docOf([10000, 10000]))) - outside(first);
  // aim the text outside instances at the cap less 1000: whole chunks of 10000, then one sized to fit
  let left = canvas.EXPORT_MAX_CHARS - 1000 - outside(first) + perChunk;
  const chunks = [];
  while (left >= perChunk) { chunks.push(10000); left -= perChunk; }
  if (left > 100) chunks.push(Math.floor((left - (perChunk - 40000)) / 4));
  const doc = docOf(chunks);
  assert.deepEqual(canvas.validate(doc, { images: null }), [], 'the document is valid');
  const r = canvas.exportWeb(doc);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const out = outside(r);
  const total = r.files.reduce((a, f) => a + f.text.length, 0);
  assert.ok(out <= canvas.EXPORT_MAX_CHARS && out + tags(r) > canvas.EXPORT_MAX_CHARS, `outside ${out}, the template tags ${tags(r)}: only they would take it past`);
  assert.ok(total > canvas.EXPORT_MAX_CHARS, `the whole is past the cap (${total})`);
  for (let i = 0; i < 99; i++) assert.ok(fileOf(r, `q${i}.html`).includes('<template data-component="big">'), `Q${i}'s template`);
  assert.deepEqual(r.report.cut, [], 'nothing cut: the templates come before the texts');
});

test('canvas export components: the variants\' rules count toward the cap, as text outside instances', { timeout: 120000 }, () => {
  // a component of 100 rects and 32 variants, each recolouring every rect (3200 rules), and texts that leave
  // less room under the cap than those rules take: with the variants the export is refused, without them not
  const docOf = (withVariants) => {
    const nodes = { c: { type: 'component', parent: 'p', name: 'C', children: [] } };
    const recolour = {};
    for (let i = 0; i < 100; i++) { nodes[`r${i}`] = { type: 'rect', parent: 'c', fill: '#111111' }; nodes.c.children.push(`r${i}`); recolour[`r${i}`] = { fill: '#222222' }; }
    if (withVariants) nodes.c.variants = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`v${i}`, clone(recolour)]));
    const kids = ['c'];
    for (let i = 0; i < 394; i++) { nodes[`t${i}`] = { type: 'text', parent: 'p', text: '<'.repeat(10000) }; kids.push(`t${i}`); }
    return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: kids }], nodes };
  };
  assert.deepEqual(canvas.validate(docOf(true), { images: null }), [], 'the document is valid');
  const bare = exported(docOf(false));
  const outside = bare.files.reduce((a, f) => a + f.text.length, 0);
  assert.ok(outside < canvas.EXPORT_MAX_CHARS, `without variants, under the cap (${outside})`);
  const r = canvas.exportWeb(docOf(true));
  assert.equal(r.ok, false, 'with them, past it: refused');
  assert.deepEqual(r.errors.map((e) => [e.rule, e.code]), [['limits', 'limit']]);
});

test('canvas export components: past the cap a template is not written, and is listed in the report\'s cut', { timeout: 120000 }, () => {
  // 450 instances of Big (one 10000-`<` text) on P reach the cap; Q then holds one more instance of Big
  const text = '<'.repeat(10000);
  const nodes = { big: { type: 'component', parent: 'p', name: 'Big', children: ['big-t'] }, 'big-t': { type: 'text', parent: 'big', text }, z: { type: 'instance', parent: 'q', name: 'Z', component: 'big' } };
  const ids = [];
  for (let i = 0; i < 450; i++) { nodes[`i${i}`] = { type: 'instance', parent: 'p', component: 'big', name: `I${i}` }; ids.push(`i${i}`); }
  const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: ['big', ...ids] }, { id: 'q', name: 'Q', children: ['z'] }], nodes };
  const r = exported(doc);
  for (const name of ['p.html', 'q.html']) assert.ok(!fileOf(r, name).includes('<template'), `${name}: no template past the cap`);
  const cutIds = r.report.cut.map((c) => `${c.page} ${c.id}`);
  assert.deepEqual(cutIds.slice(-3), ['p big', 'q z', 'q big'], 'each template not written named after the instances cut before it on its page');
  assert.ok(cutIds.length > 13, `instances cut on P too (${cutIds.length})`);
  // under the cap, the same component's template is written and nothing is cut
  const small = { ...doc, pages: [{ id: 'p', name: 'P', children: ['big', ...ids.slice(0, 3)] }, doc.pages[1]], nodes: Object.fromEntries(Object.entries(nodes).filter(([k]) => !/^i([3-9]|[0-9]{2,})/.test(k))) };
  const rs = exported(small);
  assert.deepEqual(rs.report.cut, []);
  for (const name of ['p.html', 'q.html']) assert.ok(fileOf(rs, name).includes('<template data-component="big">'), `${name}: its template under the cap`);
});

test('canvas export components: a template the cap stops is listed even when only a cut instance reaches it', { timeout: 120000 }, () => {
  // C holds a 10000-`<` text; D holds an instance of C; E holds, in a frame, an instance of D. P has the
  // three and n instances of D; Q has K, of D; R has M, of E
  const docOf = (n) => {
    const nodes = {
      c: { type: 'component', parent: 'p', name: 'C', children: ['c-t'] }, 'c-t': { type: 'text', parent: 'c', text: '<'.repeat(10000) },
      d: { type: 'component', parent: 'p', name: 'D', children: ['j'] }, j: { type: 'instance', parent: 'd', name: 'J', component: 'c' },
      e: { type: 'component', parent: 'p', name: 'E', children: ['e-f'] }, 'e-f': { type: 'frame', parent: 'e', name: 'F', children: ['l'] }, l: { type: 'instance', parent: 'e-f', name: 'L', component: 'd' },
      k: { type: 'instance', parent: 'q', name: 'K', component: 'd' }, m: { type: 'instance', parent: 'r', name: 'M', component: 'e' },
    };
    const ids = Array.from({ length: n }, (_, i) => `i${i}`);
    for (const id of ids) nodes[id] = { type: 'instance', parent: 'p', name: id, component: 'd' };
    return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: ['c', 'd', 'e', ...ids] }, { id: 'q', name: 'Q', children: ['k'] }, { id: 'r', name: 'R', children: ['m'] }], nodes };
  };
  const templates = (r, name) => [...fileOf(r, name).matchAll(/<template data-component="([^"]*)">/g)].map((m) => m[1]);
  const cutOn = (r, page) => r.report.cut.filter((x) => x.page === page).map((x) => x.id);
  const small = exported(docOf(2));
  assert.deepEqual([templates(small, 'q.html'), templates(small, 'r.html'), small.report.cut], [['c', 'd'], ['c', 'd', 'e'], []], 'under the cap, every template');
  const big = exported(docOf(450));
  assert.deepEqual([templates(big, 'q.html'), templates(big, 'r.html')], [[], []], 'past it, none');
  assert.deepEqual(cutOn(big, 'q'), ['k', 'c', 'd'], 'Q: K, then each template left out');
  assert.deepEqual(cutOn(big, 'r'), ['m', 'c', 'd', 'e'], 'R: M, then each template left out, at any depth');
});

test('canvas export components: variant rules stop being built once they are sure to pass the cap', { timeout: 120000 }, () => {
  // a frame of 10000 rects in a component, and 32 variants that each turn the frame into a row, so each has
  // a rule for the frame and for every rect: far more than the cap holds
  const ids = Array.from({ length: 10000 }, (_, i) => `r${i}`);
  const nodes = { c: { type: 'component', parent: 'p', name: 'C', children: ['f'], variants: {} }, f: { type: 'frame', parent: 'c', name: 'F', children: ids } };
  for (const id of ids) nodes[id] = { type: 'rect', parent: 'f' };
  for (let i = 0; i < 32; i++) nodes.c.variants[`v${i}`] = { f: { 'layout.mode': 'row' } };
  const r = canvas.exportWeb({ canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: ['c'] }], nodes });
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map((e) => [e.rule, e.code, e.where]), [['limits', 'limit', 'export']]);
  const m = /^the export outside instances is at least ([0-9]+) characters, past 16000000 \(stopped after ([0-9]+) variant rules\)$/.exec(r.errors[0].message);
  assert.ok(m, r.errors[0].message);
  const [size, built] = [Number(m[1]), Number(m[2])];
  assert.ok(size > canvas.EXPORT_MAX_CHARS && size < canvas.EXPORT_MAX_CHARS + 1000, `stopped at the rule that passed the cap (${size})`);
  assert.ok(built > 0 && built < 32 * 10001, `${built} rules built of ${32 * 10001}`);
});

test('canvas export components: a nested instance\'s rules set back to its component\'s box, and none repeats it', () => {
  // C is a row; D holds J, an instance of C, hidden by D's variant v; K, an instance of D in v, shows J again
  const doc = {
    canvas: 1, rev: 0, tokens: {},
    pages: [{ id: 'p', name: 'P', children: ['c', 'd', 'k'] }],
    nodes: {
      c: { type: 'component', parent: 'p', name: 'C', layout: { mode: 'row', gap: 4 }, children: ['c-r'] },
      'c-r': { type: 'rect', parent: 'c', name: 'R', size: { w: 8, h: 8 }, fill: '#111111' },
      d: { type: 'component', parent: 'p', name: 'D', layout: { mode: 'column' }, children: ['j'], variants: { v: { j: { visible: false } } } },
      j: { type: 'instance', parent: 'd', name: 'J', component: 'c' },
      k: { type: 'instance', parent: 'p', name: 'K', component: 'd', variant: 'v', overrides: { j: { visible: true } } },
    },
  };
  assert.deepEqual(canvas.validate(doc, { images: null }), []);
  const rules = rulesOf(exported(doc));
  assert.equal(rules.get('.c'), 'display:flex;flex-direction:row;gap:4px;padding:0px 0px 0px 0px;align-items:flex-start;justify-content:flex-start');
  assert.equal(rules.get('.j'), '', "J's own class: where it sits, nothing of C's box");
  assert.equal(rules.get('.d--v .j'), 'display:none');
  assert.equal(rules.get('.k .j'), 'display:flex', "shown again: C's box gives its display back");
  assert.equal(rules.get('.k'), 'position:absolute;left:0px;top:0px');
  // and a variant that shows J, hidden in D's base: C's box gives the display back there too
  const shown = clone(doc);
  shown.nodes.j.visible = false;
  shown.nodes.d.variants = { w: { j: { visible: true } } };
  delete shown.nodes.k.variant;
  delete shown.nodes.k.overrides;
  assert.equal(rulesOf(exported(shown)).get('.d--w .j'), 'display:flex', "the variant shows J: C's box gives its display back");
});

// ---- in Chrome: an instance as resolve() gives it ----

// Each element by its pair: box, the styles A9 compares, and a leaf's text.
const DRAWN = `[...document.querySelectorAll('[data-node]')].map((e) => {
  const r = e.getBoundingClientRect();
  const s = getComputedStyle(e);
  const p = e.querySelector(':scope > path');
  const ps = p && getComputedStyle(p);
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  return { node: e.dataset.node, in: e.dataset.in ?? '', inside: e.parentElement.closest('[data-node]')?.dataset.node ?? null,
    box: [r.left, r.top, r.width, r.height], text: e.children.length || e.textContent.trim() === '' ? null : e.textContent,
    style: { backgroundColor: s.backgroundColor, color: s.color,
      border: sides.map((x) => s['border' + x + 'Width'] + ' ' + s['border' + x + 'Style'] + ' ' + s['border' + x + 'Color']).join(', '),
      radius: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((x) => s['border' + x + 'Radius']).join(' '),
      fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight, opacity: s.opacity, display: s.display,
      position: s.position, svg: ps ? ps.fill + ' / ' + ps.stroke : null } };
})`;
// An instance's elements as one drawing lists them, by `<in> <node>`: in the export, those whose data-in
// starts with it, and its own element; in staticPage's page (no data-in), its element and those inside it.
function instanceOf(drawn, id, exported) {
  if (exported) return new Map(drawn.filter((e) => (e.in === '' && e.node === id) || e.in === id || e.in.startsWith(`${id}/`)).map((e) => [`${e.in} ${e.node}`, e]));
  const out = new Map();
  const inside = new Set();
  for (const e of drawn) {
    if (e.node === id) { out.set(` ${id}`, e); inside.add(id); } else if (e.inside !== null && inside.has(e.inside)) { inside.add(e.node); out.set(`${id} ${e.node}`, e); }
  }
  return out;
}
// What differs between the export's and staticPage's drawing of one instance: a pair on one side only, a
// box edge more than 2 px apart, a style or a text not equal.
function differences(got, want) {
  const out = [];
  for (const p of got.keys()) if (!want.has(p)) out.push(`${p}: only in the export`);
  for (const [p, w] of want) {
    const g = got.get(p);
    if (!g) { out.push(`${p}: only in staticPage`); continue; }
    ['left', 'top', 'width', 'height'].forEach((k, i) => { if (Math.abs(g.box[i] - w.box[i]) > 2) out.push(`${p}: ${k} ${g.box[i]}, staticPage ${w.box[i]}`); });
    // a font is compared where a text is drawn: elsewhere it is only inherited, from a body staticPage styles
    const fonts = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight'];
    for (const k of Object.keys(w.style)) if (g.style[k] !== w.style[k] && (w.text !== null || !fonts.includes(k))) out.push(`${p}: ${k} ${g.style[k]}, staticPage ${w.style[k]}`);
    if (g.text !== w.text) out.push(`${p}: text ${JSON.stringify(g.text)}, staticPage ${JSON.stringify(w.text)}`);
  }
  return out;
}

// doc-every-type.json at each of the five levels of its conflict on button-label's text (§2, the contract's
// own resolve test): each a copy with what lies above that level taken away.
const LEVELS = [
  ['the instance\'s prop value', 'Buy now', () => {}],
  ['the instance\'s override', 'Override label', (d) => { delete d.nodes.buy.props.label; }],
  ['the variant\'s override', 'Variant label', (d) => { delete d.nodes.buy.overrides['button-label'].text; }],
  ['the prop\'s default', 'Default label', (d) => { delete d.nodes.button.variants.primary['button-label'].text; }],
  ['the base', 'Base label', (d) => { delete d.nodes.button.props.label; }],
];

test('canvas export components: an instance draws in headless Chrome as resolve() gives it, at all five levels of doc-every-type.json\'s conflict, its root its component\'s own box', { skip: canDrive ? false : 'no Chrome to drive here', timeout: 180000 }, async () => {
  const base = readFix('doc-every-type.json');
  // the instance's page comes before its component's
  assert.deepEqual([base.pages[0].children.includes('card'), base.pages[1].children], [true, ['button']]);
  assert.equal(base.nodes.buy.component, 'button');
  const cases = [];
  let d = clone(base);
  for (const [level, text, strip] of LEVELS) {
    strip(d);
    d = clone(d);
    cases.push({ name: level, doc: clone(d), text });
  }
  // a bool prop's default shows a layer the base hides: Background hidden in the base, Buy setting no value
  const shown = clone(base);
  shown.nodes['button-bg'].visible = false;
  delete shown.nodes.buy.props.enabled;
  cases.push({ name: 'a prop default showing a hidden layer', doc: shown, text: 'Buy now', display: ['button-bg', 'flex'] });
  // the definition sits elsewhere, faded and sized: none of it reaches the instance's root
  const placed = clone(base);
  Object.assign(placed.nodes.button, { x: 300, y: 200, opacity: 0.5, size: { w: 260, h: 90 } });
  cases.push({ name: 'a definition placed, faded and sized', doc: placed, text: 'Buy now', at: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-a10-'));
  const chrome = await openChrome();
  try {
    fs.mkdirSync(path.join(dir, 'images'));
    for (const f of fs.readdirSync(path.join(FIX, 'images'))) fs.copyFileSync(path.join(FIX, 'images', f), path.join(dir, 'images', f));
    const page = await chrome.newPage();
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
    const drawn = async (file) => {
      const url = pathToFileURL(path.join(dir, file)).href;
      await page.send('Page.navigate', { url });
      const end = Date.now() + 20000;
      while (!(await page.ev(`location.href === ${JSON.stringify(url)} && document.readyState === 'complete' && [...document.images].every((i) => i.complete && i.naturalWidth > 0)`))) {
        if (Date.now() > end) assert.fail(`${file} did not load within 20 s`);
        await new Promise((ok) => setTimeout(ok, 20));
      }
      return page.ev(DRAWN);
    };
    // every case's problems are gathered, then asserted together, so each break shows in the case it breaks
    const problems = [];
    const check = (ok, what) => { if (!ok) problems.push(what); };
    for (const [i, c] of cases.entries()) {
      assert.deepEqual(canvas.validate(c.doc, { images: null }), [], `${c.name}: valid`);
      assert.equal(canvas.resolve(c.doc, 'buy')['button-label'].text, c.text, `${c.name}: resolve gives ${c.text}`);
      const r = exported(c.doc);
      for (const f of r.files) fs.writeFileSync(path.join(dir, `${i}-${f.name}`), f.name === 'canvas.css' ? f.text : f.text.replace('href="canvas.css"', `href="${i}-canvas.css"`));
      const st = canvas.staticPage(c.doc);
      assert.equal(st.ok, true);
      fs.writeFileSync(path.join(dir, `${i}-static.html`), st.html);
      const got = instanceOf(await drawn(`${i}-checkout.html`), 'buy', true);
      const want = instanceOf(await drawn(`${i}-static.html`), 'buy', false);
      assert.deepEqual([...want.keys()], [' buy', 'buy button-bg', 'buy button-label'], `${c.name}: staticPage's Buy`);
      for (const d of differences(got, want)) problems.push(`${c.name}: ${d}`);
      check(got.get('buy button-label')?.text === c.text, `${c.name}: the text is ${JSON.stringify(got.get('buy button-label')?.text)}, not ${c.text}`);
      // the root is the component's own box: no rule aims at .button's root beyond .button itself
      check(!ruleList(r).some(([s]) => /^\.button[.]/.test(s) || s === '.buy.button'), `${c.name}: a root rule`);
      if (c.display) {
        const shownAs = got.get(`buy ${c.display[0]}`)?.style.display;
        check(shownAs === c.display[1], `${c.name}: ${c.display[0]} shown as ${shownAs}, not ${c.display[1]}`);
      }
      if (c.at) {
        // the definition, on its own page, does sit there; Buy's root takes none of it
        const def = (await drawn(`${i}-parts.html`)).find((e) => e.node === 'button' && e.in === '');
        const at = [def.box[0], def.box[1], def.box[2], def.style.opacity, def.style.position];
        check(JSON.stringify(at) === JSON.stringify([300, 200, 260, '0.5', 'absolute']), `${c.name}: the definition at ${JSON.stringify(at)}`);
        const root = got.get(' buy');
        check(root && root.style.opacity === '1' && root.style.position === 'static', `${c.name}: Buy's root opacity ${root?.style.opacity}, position ${root?.style.position}`);
      }
    }
    assert.deepEqual(problems, [], 'each instance draws as resolve() gives it');
  } finally {
    await chrome.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
