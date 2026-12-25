// The canvas web export (docs/devteam/scripts/canvas.mjs `exportWeb`, kit-1488): one HTML file per page
// and canvas.css, by canvas-doc@1 §11, held here to the contract's words, to goldens and, in headless
// Chrome, to the hand-written reference render ref-export.html (A9). Names start `canvas export web:`,
// but A9's; this file obeys contract §13's skip rule.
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
const exported = (doc) => {
  const r = canvas.exportWeb(doc);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r;
};
const fileOf = (r, name) => r.files.find((f) => f.name === name).text;
// canvas.css's rules as selector → declarations, the :root block and the reset aside
const rulesOf = (css) => new Map(css.split('\n').slice(2).filter(Boolean).map((l) => { const i = l.indexOf('{'); return [l.slice(0, i), l.slice(i + 1, -1)]; }));
// The document's nodes in document order: pages in order, each tree depth first, children in order.
const inOrder = (doc) => {
  const out = [];
  for (const pg of doc.pages) {
    const walk = (ids) => { for (const id of ids) { out.push({ id, page: pg.id }); walk(doc.nodes[id].children ?? []); } };
    walk(pg.children);
  }
  return out;
};
const clone = (x) => JSON.parse(JSON.stringify(x));
// A page's file without its <template>s: a template's content is not part of the page (§11), so its pairs
// don't count there (canvas-export-components.test.mjs holds the templates).
const withoutTemplates = (html) => html.replace(/ *<template data-component="[^"]*">\n[\s\S]*?<\/template>\n/g, '');

// Every start tag of a page's file, from `<main` on, as { tag, attrs: Map }: the files hold no comment,
// script or raw text there, and every attribute value is double-quoted.
function tagsOf(html) {
  const body = html.slice(html.indexOf('<main'));
  const out = [];
  for (const m of body.matchAll(/<([a-z]+)((?:\s+[a-z-]+="[^"]*")*)\s*>/g)) {
    out.push({ tag: m[1], attrs: new Map([...m[2].matchAll(/([a-z-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])) });
  }
  return out;
}

test('canvas export web: one <page>.html per page in page order, then canvas.css', () => {
  const doc = readFix('doc-every-type.json');
  const r = exported(doc);
  assert.deepEqual(r.files.map((f) => f.name), ['checkout.html', 'parts.html', 'canvas.css']);
  r.files.slice(0, -1).forEach((f, i) => assert.ok(f.text.includes(`<main data-page="${doc.pages[i].id}">`), `${f.name} holds page ${doc.pages[i].id}`));
  // pages named alike, or with nothing a name keeps, are numbered and named by the sanitiser, in page order
  const three = clone(doc);
  three.pages = [{ ...three.pages[0] }, { ...three.pages[1], name: 'Checkout' }, { id: 'p3', name: '!!', children: [] }];
  const r3 = exported(three);
  assert.deepEqual(r3.files.map((f) => f.name), ['checkout.html', 'checkout-2.html', 'page.html', 'canvas.css']);
  // a page whose name keeps nothing is still titled by its name, and one with no name by its id
  assert.ok(fileOf(r3, 'page.html').includes('<title>!!</title>'), 'the title is the name, escaped');
  const four = clone(three);
  four.pages[2].name = '';
  assert.ok(fileOf(exported(four), 'page.html').includes('<title>p3</title>'), 'an empty name: the id');
  for (const f of r.files) assert.ok(f.text.endsWith('\n') && !f.text.endsWith('\n\n'), `${f.name} ends with one line feed`);
});

test('canvas export web: every element has data-node and a class, and no style attribute', () => {
  for (const name of ['doc-export.json', 'doc-every-type.json', 'hostile.json']) {
    const doc = readFix(name);
    const r = exported(doc);
    let n = 0;
    for (const f of r.files.slice(0, -1)) {
      // a template's tags too hold no style, handler or script
      for (const { tag, attrs } of tagsOf(f.text)) {
        assert.ok(!['script', 'style', 'link', 'iframe'].includes(tag) && ![...attrs.keys()].some((a) => a === 'style' || a.startsWith('on')), `${name} ${f.name}: nothing run or styled inline, templates included`);
      }
      const text = withoutTemplates(f.text);
      const tags = tagsOf(text);
      const body = text.slice(text.indexOf('<main'));
      assert.equal(body.split('<').length - 1, tags.length + [...body.matchAll(/<\/[a-z]+>/g)].length, `${name} ${f.name}: every < is a tag the scanner read`);
      const pairs = new Set();
      for (const { tag, attrs } of tags) {
        assert.ok(!['script', 'style', 'link', 'iframe'].includes(tag), `${name} ${f.name}: no <${tag}> in the page`);
        assert.ok(![...attrs.keys()].some((a) => a === 'style' || a.startsWith('on')), `${name} ${f.name}: no style or handler attribute`);
        if (tag === 'main') continue;
        if (tag === 'path') { assert.ok(!attrs.has('data-node') && !attrs.has('class'), `${name}: a path carries no pair`); continue; }
        assert.ok(attrs.has('data-node'), `${name} ${f.name}: <${tag}> has data-node`);
        assert.match(attrs.get('class') ?? '', /^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*)*$/, `${name} ${f.name}: <${tag} data-node=${attrs.get('data-node')}> has a class`);
        const pair = `${attrs.get('data-in') ?? ''} ${attrs.get('data-node')}`;
        assert.ok(!pairs.has(pair), `${name} ${f.name}: the pair ${pair} once`);
        pairs.add(pair);
        n++;
      }
    }
    assert.ok(n >= Object.keys(doc.nodes).length, `${name}: every node written (${n})`);
  }
});

test('canvas export web: canvas.css opens with the :root token block and writes every $ref as var(--…)', () => {
  const doc = readFix('doc-export.json');
  const css = fileOf(exported(doc), 'canvas.css');
  const [root, reset] = css.split('\n');
  assert.equal(root, canvas.tokenVars(doc));
  assert.equal(reset, '*{box-sizing:border-box;margin:0;padding:0}img,svg{display:block}');
  // the token block: each token by its path's name, in key order, its value as §11 writes it
  assert.equal(root, ':root{--color-brand:rgb(51 102 204 / 1);--color-ink:rgb(17 17 51 / 1);--color-surface:rgb(255 255 255 / 1);--color-line:rgb(0 0 0 / 0.2);'
    + '--space-s:8px;--space-m:16px;--family-display:serif;--weight-bold:700;--ratio-tight:1.25;--type-heading-font-family:serif;--type-heading-font-size:24px;'
    + '--type-heading-font-weight:700;--type-heading-line-height:1.25;--type-heading-letter-spacing:0.5px}');
  const rules = rulesOf(css);
  // each node's own $refs, by the property they sit in, are var()s in its rule (a vector's paint in its path's)
  const refs = [];
  const walk = (o, at) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object' && '$ref' in v) refs.push([at ? `${at}.${k}` : k, v.$ref]); else if (v && typeof v === 'object') walk(v, at ? `${at}.${k}` : k); } };
  const names = { summary: 'summary', heading: 'heading', rule: 'rule', dot: 'dot', leaf: 'leaf', note: 'note', actions: 'actions', plans: 'plans', 'plan-b': 'plan-b', 'plan-c': 'plan-c', 'plan-e': 'plan-e', badge: 'badge', button: 'button', 'button-face': 'face', 'button-label': 'label' };
  let checked = 0;
  for (const [id, n] of Object.entries(doc.nodes)) {
    refs.length = 0;
    walk(n, '');
    for (const [prop, ref] of refs) {
      if (prop.startsWith('variants.') || prop.startsWith('overrides.')) continue;
      const sel = n.type === 'vector' && (prop === 'fill' || prop === 'stroke') ? `.${names[id]} path` : `.${names[id]}`;
      const want = ref === 'type.heading' ? 'var(--type-heading-font-family)' : `var(--${ref.replace('.', '-')})`;
      assert.ok(rules.get(sel)?.includes(want), `${id}'s ${prop} is ${want} in ${sel}: ${rules.get(sel)}`);
      checked++;
    }
  }
  assert.ok(checked >= 20, `every $ref checked (${checked})`);
  // and no token's value is written outside the block: no rgb(), and each var() names a variable the block defines
  const after = css.slice(root.length);
  assert.ok(!after.includes('rgb('), 'no colour token written as its value');
  const defined = new Set([...root.matchAll(/--([a-z0-9-]+):/g)].map((m) => m[1]));
  for (const m of after.matchAll(/var\(--([a-z0-9-]+)\)/g)) assert.ok(defined.has(m[1]), `--${m[1]} is defined`);
  // a vector with no fill: its path's rule says fill:none, its stroke beside it
  const every = readFix('doc-every-type.json');
  assert.equal(every.nodes.icon.fill, null);
  assert.equal(rulesOf(fileOf(exported(every), 'canvas.css')).get('.check path'), 'fill:none;stroke:#111111ff;stroke-width:2px');
});

test('canvas export web: a text whose font is a typography token sets its five properties by its variables', () => {
  const doc = readFix('doc-export.json');
  const rule = rulesOf(fileOf(exported(doc), 'canvas.css')).get('.heading');
  for (const p of ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing']) {
    assert.ok(rule.split(';').includes(`${p}:var(--type-heading-${p})`), `${p} by var(--type-heading-${p}): ${rule}`);
  }
});

test('canvas export web: names come from the sanitiser, claimed in document order', () => {
  const doc = readFix('doc-export.json');
  const d = clone(doc);
  d.nodes.summary.name = 'Pay now!';
  d.nodes.heading.name = '2 up';
  d.nodes.rule.name = '日本';
  d.nodes.photo.name = 'Pay  now';
  d.nodes.plans.name = 'Button-at';
  d.tokens.Type = { Heading: d.tokens.type.heading };
  const n = canvas.cssName(d);
  assert.deepEqual([n.node.get('summary'), n.node.get('heading'), n.node.get('rule'), n.node.get('photo')], ['pay-now', 'n2-up', 'rect', 'pay-now-2']);
  // the component claims button and button-at together, after plans took button-at
  assert.deepEqual([n.node.get('plans'), n.node.get('button')], ['button-at', 'button-2']);
  // a typography token claims its five variables, so a second one of the same name is numbered
  assert.deepEqual([n.token.get('type.heading'), n.token.get('Type.Heading')], ['type-heading', 'type-heading-2']);
  assert.ok(canvas.tokenVars(d).includes('--type-heading-2-letter-spacing:0.5px'));
  // a dimension whose name is one of the five: after the typography token it is numbered; before it, the
  // typography token is, all five together
  const dim = { $type: 'dimension', $value: { value: 3, unit: 'px' } };
  const after = clone(doc);
  after.tokens.type = { heading: doc.tokens.type.heading, 'heading-font-size': dim };
  const na = canvas.cssName(after);
  assert.deepEqual([na.token.get('type.heading'), na.token.get('type.heading-font-size')], ['type-heading', 'type-heading-font-size-2']);
  const before = clone(doc);
  before.tokens.type = { 'heading-font-size': dim, heading: doc.tokens.type.heading };
  const nb = canvas.cssName(before);
  assert.deepEqual([nb.token.get('type.heading-font-size'), nb.token.get('type.heading')], ['type-heading-font-size', 'type-heading-2']);
  for (const x of [after, before]) {
    const vars = [...canvas.tokenVars(x).matchAll(/--([a-z0-9-]+):/g)].map((m) => m[1]);
    assert.equal(new Set(vars).size, vars.length, `no variable twice: ${vars}`);
  }
});

test('canvas export web: the same document gives the same bytes, equal to the goldens, and is left alone', () => {
  const doc = readFix('doc-export.json');
  const before = JSON.stringify(doc);
  const a = exported(doc);
  const b = exported(readFix('doc-export.json'));
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(doc), before, 'the document is unchanged');
  assert.equal(fileOf(a, 'checkout.html'), cliRead(fs.readFileSync, fs, path.join(FIX, 'golden-web-export.html'), 'utf8'));
  assert.equal(fileOf(a, 'canvas.css'), cliRead(fs.readFileSync, fs, path.join(FIX, 'golden-web-export.css'), 'utf8'));
});

test('canvas export web: the report lists loose nodes and images in document order', () => {
  const doc = readFix('doc-export.json');
  assert.deepEqual(exported(doc).report, { loose: [{ id: 'badge', page: 'checkout', parent: 'board' }], cut: [], images: ['429be16d0a91e377.png'] });
  // more of them: a column made a none frame, a frame left at its default mode, a component with a none
  // layer; an image in the component, its src overridden in an instance, and a second page
  const d = clone(doc);
  d.nodes.summary.layout.mode = 'none';
  delete d.nodes.line.layout;
  d.nodes['button-tag'] = { type: 'image', parent: 'button-face', name: 'Tag', src: 'images/0123456789abcdef.png' };
  d.nodes['button-face'].children.push('button-tag');
  d.nodes.pay.overrides['button-tag'] = { src: 'images/fedcba9876543210.png' };
  d.pages.push({ id: 'second', name: 'Second', children: ['loose-frame'] });
  d.nodes['loose-frame'] = { type: 'frame', parent: 'second', name: 'Free', children: ['loose-kid'] };
  d.nodes['loose-kid'] = { type: 'rect', parent: 'loose-frame', name: 'Kid' };
  d.pages[1].children.push('free-comp');
  d.nodes['free-comp'] = { type: 'component', parent: 'second', name: 'Free part', children: ['free-kid'] };
  d.nodes['free-kid'] = { type: 'rect', parent: 'free-comp', name: 'Part kid' };
  const r = exported(d);
  const modeOf = (id) => d.nodes[id]?.layout?.mode ?? 'none';
  const want = inOrder(d).filter(({ id }) => d.nodes[d.nodes[id].parent] && modeOf(d.nodes[id].parent) === 'none').map(({ id, page }) => ({ id, page, parent: d.nodes[id].parent }));
  assert.deepEqual(r.report.loose, want);
  assert.deepEqual(want.map((x) => x.id), ['heading', 'rule', 'photo', 'line', 'dot', 'leaf', 'note', 'actions', 'badge', 'loose-kid', 'free-kid']);
  assert.ok(r.report.loose.every(({ id }) => !d.pages.some((pg) => pg.children.includes(id))), 'no page top-level node is loose');
  // images, each once, as the pages first write them: the photo, then Later's copy of the tag, then Pay's
  // overridden one (the component's own tag is the first's again)
  assert.deepEqual(r.report.images, ['429be16d0a91e377.png', '0123456789abcdef.png', 'fedcba9876543210.png']);
});

test('canvas export web: past EXPORT_MAX_CHARS later instances are cut and listed', { timeout: 120000 }, () => {
  assert.equal(canvas.EXPORT_MAX_CHARS, 16000000);
  // a component of one 10000-character text, each `<` written as &lt;, and 450 instances of it: about
  // 40000 characters each, so the cap is reached at about the 400th
  const text = '<'.repeat(10000);
  const nodes = { comp: { type: 'component', parent: 'p', name: 'Big', children: ['comp-t'] }, 'comp-t': { type: 'text', parent: 'comp', text } };
  const ids = [];
  for (let i = 0; i < 450; i++) { nodes[`i${i}`] = { type: 'instance', parent: 'p', component: 'comp', name: `I${i}` }; ids.push(`i${i}`); }
  const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: ['comp', ...ids] }], nodes };
  const r = exported(doc);
  const html = fileOf(r, 'p.html');
  const cutIds = [...html.matchAll(/data-node="(i[0-9]+)" data-cut="true"/g)].map((m) => m[1]);
  assert.ok(cutIds.length > 10 && cutIds.length < 100, `some instances cut (${cutIds.length})`);
  assert.deepEqual(cutIds, ids.slice(ids.length - cutIds.length), 'the later ones, every one after the first cut');
  // then the component's template, which the cap stops too (ruling m-20261214-072813709)
  assert.deepEqual(r.report.cut, [...cutIds.map((id) => ({ id, page: 'p' })), { id: 'comp', page: 'p' }]);
  const total = r.files.reduce((s, f) => s + f.text.length, 0);
  const firstCut = html.indexOf(`data-node="${cutIds[0]}"`);
  assert.ok(html.slice(0, firstCut).length + (total - html.length) < canvas.EXPORT_MAX_CHARS + 50000, 'the cut starts once the cap is reached');
  assert.ok(total >= canvas.EXPORT_MAX_CHARS, `what was written reached the cap (${total})`);
  for (const id of cutIds) assert.ok(!html.includes(`data-in="${id}"`), `${id} writes no copy`);
});

test('canvas export web: an export whose text outside instances passes EXPORT_MAX_CHARS is refused limit', { timeout: 120000 }, () => {
  // 410 texts of 10000 `<`, about 4.1 MB of canvas.json and 16.4 M characters written
  const nodes = {};
  const kids = [];
  for (let i = 0; i < 410; i++) { nodes[`t${i}`] = { type: 'text', parent: 'p', text: '<'.repeat(10000) }; kids.push(`t${i}`); }
  const doc = { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: kids }], nodes };
  assert.deepEqual(canvas.validate(doc, { images: null }), [], 'the document is valid');
  const r = canvas.exportWeb(doc);
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 1);
  assert.deepEqual([r.errors[0].rule, r.errors[0].code], ['limits', 'limit']);
  // just under it, it exports
  doc.pages[0].children = kids.slice(0, 390);
  for (const id of kids.slice(390)) delete doc.nodes[id];
  assert.equal(canvas.exportWeb(doc).ok, true);
});

// What an export wrote outside instances, read from its files: every line of a page but those of an
// instance's copy (they carry data-in), and every rule of canvas.css but an instance's rules for its layers
// (`.<instance> .<node>…`). Fits documents whose copies hold no frame (no copy closes a tag of its own).
const outsideOf = (r) => r.files.reduce((sum, f) => sum + f.text.split('\n').map((l, i, all) => (i < all.length - 1 ? `${l}\n` : l))
  .filter((l) => (f.name.endsWith('.css') ? !/^\.[a-z0-9-]+ \.[a-z0-9-]+/.test(l) : !l.includes(' data-in="'))).reduce((a, l) => a + l.length, 0), 0);
const total = (r) => r.files.reduce((s, f) => s + f.text.length, 0);

test('canvas export web: past the cap a nested instance is cut too, each (id, page) listed once', { timeout: 120000 }, () => {
  // n instances of Big (one 10000-`<` text) fill the page up to near the cap; then K, an instance of D (two
  // such texts, then J, an instance of Small), then D itself, Big and Small. With the cap reached inside K's
  // copy after its texts, J is cut there, and again in D's own tree: one (j, p) in the report
  const lt = '<'.repeat(10000);
  const docOf = (n) => {
    const nodes = {
      big: { type: 'component', parent: 'p', name: 'Big', children: ['big-t'] }, 'big-t': { type: 'text', parent: 'big', text: lt },
      small: { type: 'component', parent: 'p', name: 'Small', children: ['small-r'] }, 'small-r': { type: 'rect', parent: 'small', fill: '#111111' },
      d: { type: 'component', parent: 'p', name: 'D', children: ['d-t1', 'd-t2', 'j'] },
      'd-t1': { type: 'text', parent: 'd', text: lt }, 'd-t2': { type: 'text', parent: 'd', text: lt },
      j: { type: 'instance', parent: 'd', name: 'J', component: 'small' },
      k: { type: 'instance', parent: 'p', name: 'K', component: 'd' },
    };
    const fill = [];
    for (let i = 0; i < n; i++) { nodes[`f${i}`] = { type: 'instance', parent: 'p', name: `F${i}`, component: 'big' }; fill.push(`f${i}`); }
    return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: [...fill, 'k', 'd', 'big', 'small'] }], nodes };
  };
  // each filler adds `step`; K's copy writes about 80000 before J, so one n in a few lands the cap there
  const [l1, l2] = [1, 2].map((n) => total(exported(docOf(n))));
  const step = l2 - l1;
  const n0 = Math.floor((canvas.EXPORT_MAX_CHARS - l1) / step);
  let found = null;
  // (what comes after K, about 200000, puts the right n a few above n0)
  for (let n = n0; n <= n0 + 12 && !found; n++) {
    const r = exported(docOf(n));
    const html = fileOf(r, 'p.html');
    if (html.includes('data-in="k" data-node="j" data-cut="true"')) found = { n, r, html };
  }
  assert.ok(found, `the cap lands inside K's copy for one n near ${n0}`);
  assert.ok(!found.html.includes('data-node="k" data-cut'), 'K itself was written out');
  assert.match(found.html, /<div class="j small" data-node="j" data-cut="true"><\/div>/, "J cut again in D's own tree");
  assert.deepEqual(found.r.report.cut.filter((c) => c.id === 'j'), [{ id: 'j', page: 'p' }], 'J listed once');
  const cutIds = found.r.report.cut.map((c) => c.id);
  assert.equal(new Set(cutIds).size, cutIds.length, 'every (id, page) once');
});

test('canvas export web: an instance\'s rules count as inside it, never toward the text outside instances', { timeout: 120000 }, () => {
  // 300 instances in a row, each overriding its rect (a rule of about 60 characters each), then texts
  // sized so the text outside instances ends just under the cap: the export is not refused, though the
  // instances' rules and that text together pass it
  const docOf = (texts, extra) => {
    const nodes = {
      c: { type: 'component', parent: 'p', name: 'C', children: ['c-r'] }, 'c-r': { type: 'rect', parent: 'c', name: 'R', fill: '#111111' },
      row: { type: 'frame', parent: 'p', name: 'Row', layout: { mode: 'row' }, children: [] },
    };
    for (let i = 0; i < 300; i++) { nodes[`i${i}`] = { type: 'instance', parent: 'row', name: `I${i}`, component: 'c', overrides: { 'c-r': { fill: '#222222', radius: 3, opacity: 0.5 } } }; nodes.row.children.push(`i${i}`); }
    const kids = ['row'];
    for (let i = 0; i < texts; i++) { nodes[`t${i}`] = { type: 'text', parent: 'p', text: '<'.repeat(10000) }; kids.push(`t${i}`); }
    // the extra text in pieces of at most 10000 (a text's limit)
    for (let k = 0, left = extra; left > 0; k++, left -= 10000) { nodes[`tx${k}`] = { type: 'text', parent: 'p', text: '<'.repeat(Math.min(10000, left)) }; kids.push(`tx${k}`); }
    kids.push('c');
    return { canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p', name: 'P', children: kids }], nodes };
  };
  const first = exported(docOf(396, 0));
  const rules = fileOf(first, 'canvas.css').split('\n').filter((l) => /^\.[a-z0-9-]+ \.[a-z0-9-]+/.test(l)).reduce((a, l) => a + l.length + 1, 0);
  assert.ok(rules > 15000, `the instances' rules (${rules})`);
  // the extra text writes 4 characters a `<` and about 40 around it; aim at the cap less half the rules
  const extra = Math.floor((canvas.EXPORT_MAX_CHARS - rules / 2 - outsideOf(first) - 40) / 4);
  const r = canvas.exportWeb(docOf(396, extra));
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const outside = outsideOf(r);
  assert.ok(outside <= canvas.EXPORT_MAX_CHARS && outside + rules > canvas.EXPORT_MAX_CHARS, `outside ${outside}, rules ${rules}: only the rules take it past the cap`);
  assert.deepEqual(r.report.cut.filter(({ id }) => docOf(0, 0).nodes[id]?.type === 'instance'), [], 'no instance cut: they come before the texts');
});

// A component C (a hidden text, a none frame holding a rect), a component D holding instance J of C, and
// instance K of D: J overrides C's text and shows it, and turns the frame into a row; K overrides J's opacity.
const nestedDoc = () => ({
  canvas: 1, rev: 0, tokens: {},
  pages: [{ id: 'p', name: 'P', children: ['c', 'd', 'k'] }],
  nodes: {
    c: { type: 'component', parent: 'p', name: 'Card', layout: { mode: 'column' }, children: ['c-t', 'c-f'] },
    'c-t': { type: 'text', parent: 'c', name: 'Text', text: 'C', visible: false },
    'c-f': { type: 'frame', parent: 'c', name: 'Free', size: { w: 40, h: 40 }, children: ['c-q'] },
    'c-q': { type: 'rect', parent: 'c-f', name: 'Q', x: 5, y: 6, size: { w: 10, h: 10 }, fill: '#111111' },
    d: { type: 'component', parent: 'p', name: 'Deck', layout: { mode: 'row' }, children: ['j'] },
    j: { type: 'instance', parent: 'd', name: 'Inner', component: 'c', overrides: { 'c-t': { text: 'J', visible: true, color: '#222222' }, 'c-f': { 'layout.mode': 'row' } } },
    k: { type: 'instance', parent: 'p', name: 'Outer', component: 'd', overrides: { j: { opacity: 0.5 } } },
  },
});

test('canvas export web: a nested instance is known by its outer and inner ids, with its own rules and what they set back', () => {
  const doc = nestedDoc();
  assert.deepEqual(canvas.validate(doc, { images: null }), []);
  const r = exported(doc);
  const html = fileOf(r, 'p.html');
  const pairs = tagsOf(withoutTemplates(html)).filter((t) => t.attrs.has('data-node')).map((t) => `${t.attrs.get('data-in') ?? ''} ${t.attrs.get('data-node')}`);
  assert.equal(new Set(pairs).size, pairs.length, 'no pair twice');
  // the outermost first, joined by /
  for (const p of [' k', 'k j', 'k/j c-t', 'k/j c-f', 'k/j c-q', ' d', ' j', 'j c-t', 'j c-q']) assert.ok(pairs.includes(p), `the pair ${p}: ${pairs}`);
  assert.ok(html.includes('<div class="text" data-in="k/j" data-node="c-t">J</div>'), "the inner copy's text is J's");
  const rules = rulesOf(fileOf(r, 'canvas.css'));
  // K's rule for J (where J sits, its opacity), J's for C's layers: the text shown again (display back to
  // block) in J's colour, the rect placed by the row now (its absolute placing set back)
  assert.equal(rules.get('.outer .inner'), 'opacity:0.5');
  assert.equal(rules.get('.inner .text'), 'white-space:pre-wrap;font-family:sans-serif;font-size:16px;font-weight:400;line-height:1.4;color:#222222;text-align:left;display:block');
  assert.equal(rules.get('.text'), 'display:none;white-space:pre-wrap;font-family:sans-serif;font-size:16px;font-weight:400;line-height:1.4;color:#000000;text-align:left');
  assert.equal(rules.get('.inner .q'), 'width:10px;height:10px;background-color:#111111;position:revert;left:revert;top:revert');
  assert.ok(!rules.has('.outer .text'), 'K sets nothing of C\'s layers itself');
});

test('canvas export web: a document that is not valid gives validate\'s list', () => {
  const doc = readFix('doc-export.json');
  doc.nodes.dot.fill = 'red';
  assert.deepEqual(canvas.exportWeb(doc), { ok: false, errors: canvas.validate(doc, { images: null }) });
});

// ---- A9: the export in Chrome against the reference ----

// Each element by its (data-in, data-node) pair: its box and the computed styles A9 compares.
const DRAWN = `[...document.querySelectorAll('[data-node]')].map((e) => {
  const r = e.getBoundingClientRect();
  const s = getComputedStyle(e);
  const p = e.querySelector(':scope > path');
  const ps = p && getComputedStyle(p);
  const sides = ['Top', 'Right', 'Bottom', 'Left'];
  return { pair: (e.dataset.in ?? '') + ' ' + e.dataset.node, box: [r.left, r.top, r.width, r.height],
    style: { backgroundColor: s.backgroundColor, color: s.color,
      border: sides.map((x) => s['border' + x + 'Width'] + ' ' + s['border' + x + 'Style'] + ' ' + s['border' + x + 'Color']).join(', '),
      radius: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((x) => s['border' + x + 'Radius']).join(' '),
      fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight, lineHeight: s.lineHeight, opacity: s.opacity, display: s.display,
      svg: ps ? ps.fill + ' / ' + ps.stroke : null } };
})`;
// What differs between two drawings, pair by pair: a pair on one side only, a box edge more than 2 px
// apart, a style not equal.
function differences(got, want) {
  const out = [];
  const a = new Map(got.map((e) => [e.pair, e]));
  const b = new Map(want.map((e) => [e.pair, e]));
  for (const p of a.keys()) if (!b.has(p)) out.push(`${p}: only in the export`);
  for (const [p, w] of b) {
    const g = a.get(p);
    if (!g) { out.push(`${p}: only in the reference`); continue; }
    ['left', 'top', 'width', 'height'].forEach((k, i) => { if (Math.abs(g.box[i] - w.box[i]) > 2) out.push(`${p}: ${k} ${g.box[i]}, the reference ${w.box[i]}`); });
    for (const k of Object.keys(w.style)) if (g.style[k] !== w.style[k]) out.push(`${p}: ${k} ${g.style[k]}, the reference ${w.style[k]}`);
  }
  return out;
}

test('canvas A9: doc-export.json\'s web export draws as ref-export.html, node by node, in headless Chrome', { skip: canDrive ? false : 'no Chrome to drive here', timeout: 120000 }, async () => {
  const doc = readFix('doc-export.json');
  const r = exported(doc);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-a9-'));
  const chrome = await openChrome();
  try {
    for (const f of r.files) fs.writeFileSync(path.join(dir, f.name), f.text);
    fs.mkdirSync(path.join(dir, 'images'));
    for (const img of r.report.images) fs.copyFileSync(path.join(FIX, 'images', img), path.join(dir, 'images', img));
    const ref = cliRead(fs.readFileSync, fs, path.join(FIX, 'ref-export.html'), 'utf8');
    // two copies of the reference, each with one thing changed, which A9 must tell apart
    const swap = (from, to) => { assert.ok(ref.includes(from), `the reference holds ${from}`); return ref.replace(from, to); };
    fs.writeFileSync(path.join(dir, 'ref.html'), ref);
    fs.writeFileSync(path.join(dir, 'ref-moved.html'), swap('.ribbon { position: absolute; top: -12px;', '.ribbon { position: absolute; top: -9px;'));
    fs.writeFileSync(path.join(dir, 'ref-colour.html'), swap('.mint { background: #bbf7d0;', '.mint { background: #bbf7d1;'));
    const page = await chrome.newPage();
    await page.send('Page.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false });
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
    const want = await drawn('ref.html');
    const got = await drawn('checkout.html');
    assert.equal(got.length, Object.keys(doc.nodes).length + 6, 'every node, and the two instances\' three copied layers each');
    assert.deepEqual(differences(got, want), [], 'the export draws as the reference');
    const moved = differences(got, await drawn('ref-moved.html'));
    assert.ok(moved.length > 0 && moved.every((d) => d.startsWith(' badge: top')), `a node moved 3 px is seen: ${moved}`);
    const coloured = differences(got, await drawn('ref-colour.html'));
    assert.deepEqual(coloured, [' plan-b: backgroundColor rgb(187, 247, 208), the reference rgb(187, 247, 209)'], 'a colour changed is seen');
  } finally {
    await chrome.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
