// The canvas spec export (docs/devteam/scripts/canvas.mjs `exportSpec` and `mdCode`, kit-1491): spec.md,
// the Markdown a planner reads, by canvas-doc@1 §11, held to the contract's words, to its golden and to a
// reader of its own (`read`, below). Names start `canvas export spec:`; this file obeys contract §13's
// skip rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as canvas from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'canvas');
const readFix = (name) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, name), 'utf8'));
const TREE = '0123456789abcdef0123456789abcdef01234567';
const exported = (doc, opts = { slug: 'checkout', tree: TREE }) => {
  const r = canvas.exportSpec(doc, opts);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  return r;
};
const textOf = (doc, opts) => exported(doc, opts).files[0].text;
const clone = (x) => JSON.parse(JSON.stringify(x));

// spec.md read back, line by line: { head: the lines before the first section, sections: name → items },
// an item { depth, words, block } (`block` the text of the fenced block under it, else null). A line that
// is no heading, list item, blank or line of a fenced block the item above opened fails the test.
function read(text) {
  assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'), 'ends with one line feed');
  assert.ok(!text.includes('\r'), 'no carriage return');
  const lines = text.slice(0, -1).split('\n');
  const head = [];
  const sections = {};
  let items = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const h = /^## (Pages|Components|Tokens|Loose layers|Cut layers)$/.exec(l);
    if (h) { items = sections[h[1]] = []; continue; }
    if (!items) { head.push(l); continue; }
    if (l === '') continue;
    const m = /^((?:  )*)- (\S.*)$/.exec(l);
    assert.ok(m, `line ${i + 1} is the exporter's: ${JSON.stringify(l.slice(0, 80))}`);
    const item = { depth: m[1].length / 2, words: m[2], block: null };
    items.push(item);
    const pad = `${m[1]}  `;
    const f = new RegExp(`^${pad}(\`{3,})$`).exec(lines[i + 1] ?? '');
    if (!f) continue;
    assert.ok(item.words.endsWith(':'), `a block's item ends in a colon: ${item.words}`);
    const end = lines.indexOf(`${pad}${f[1]}`, i + 2);
    assert.ok(end > 0, 'the fence closes');
    const body = lines.slice(i + 2, end);
    for (const b of body) {
      assert.ok(b.startsWith(pad), `indented to the item: ${JSON.stringify(b.slice(0, 40))}`);
      for (const run of b.match(/`+/g) || []) assert.ok(run.length < f[1].length, 'the fence is longer than any run in it');
    }
    item.block = body.map((b) => b.slice(pad.length)).join('\n');
    i = end;
  }
  return { head, sections };
}
const wordsIn = (items) => items.map((x) => x.words);
// The one item whose words start so.
const itemOf = (items, start) => {
  const hit = items.filter((x) => x.words.startsWith(start));
  assert.equal(hit.length, 1, `one item starts ${start}`);
  return hit[0];
};

test('canvas export spec: spec.md of doc-export.json is the golden, the same every run, the document left alone', () => {
  const doc = readFix('doc-export.json');
  const before = JSON.stringify(doc);
  const a = exported(doc);
  assert.deepEqual(a.files.map((f) => f.name), ['spec.md']);
  assert.deepEqual(exported(doc), a);
  assert.equal(JSON.stringify(doc), before, 'the document is unchanged');
  assert.equal(a.files[0].text, cliRead(fs.readFileSync, fs, path.join(FIX, 'golden-spec-export.md'), 'utf8'));
  const { head, sections } = read(a.files[0].text);
  assert.deepEqual(head, ['# checkout', '', `Cite a node as \`canvas:checkout@tree:${TREE}#<node id>\``, '']);
  assert.deepEqual(Object.keys(sections), ['Pages', 'Components', 'Tokens', 'Loose layers', 'Cut layers']);
});

test('canvas export spec: without a tree it says the canvas is not on main yet, and names no citation', () => {
  const doc = readFix('doc-export.json');
  for (const opts of [{ slug: 'checkout' }, { slug: 'checkout', tree: null }]) {
    const text = textOf(doc, opts);
    assert.deepEqual(read(text).head, ['# checkout', '', 'Not on main yet: cite it once it lands', '']);
    assert.ok(!text.includes('canvas:') && !text.includes('@tree'), 'no citation');
  }
});

test('canvas export spec: each page is its tree, every node once at its depth with its id, name and type', () => {
  for (const name of ['doc-export.json', 'doc-every-type.json']) {
    const doc = readFix(name);
    const want = [];
    const walk = (ids, depth) => {
      for (const id of ids) {
        const n = doc.nodes[id];
        want.push([depth, `\`${id}\` \` ${n.name} \`, ${n.type}: `]);
        walk(n.children ?? [], depth + 1);
      }
    };
    for (const pg of doc.pages) { want.push([0, `\`${pg.id}\` \` ${pg.name} \`, page`]); walk(pg.children, 1); }
    const heads = read(textOf(doc)).sections.Pages.filter((x) => /^`[^ `]+` ` [^`]* `, /.test(x.words));
    assert.equal(heads.length, want.length, `${name}: every page and node, once`);
    want.forEach(([depth, start], i) => {
      assert.equal(heads[i].depth, depth, `${name}: the depth of ${start}`);
      assert.ok(heads[i].words.startsWith(start), `${name}: ${heads[i].words} starts ${start}`);
    });
  }
});

// A page `p` holding these nodes: { id: node }, a parent of `p` unless the node says another.
const docOf = (nodes, tokens = {}) => {
  const all = {};
  for (const [id, n] of Object.entries(nodes)) all[id] = { parent: 'p', ...n };
  return { canvas: 1, rev: 0, tokens, pages: [{ id: 'p', name: 'P', children: Object.keys(all).filter((id) => all[id].parent === 'p') }], nodes: all };
};
const dim = (value) => ({ $type: 'dimension', $value: { value, unit: 'px' } });

test('canvas export spec: layout, size, place and paint in words', () => {
  const frame = (layout, more = {}) => ({ type: 'frame', name: 'F', layout, children: [], ...more });
  const ref = { $ref: 'space.m' };
  const none = 'hugs the width, hugs the height; at 0 px, 0 px';
  const cases = [
    [{ type: 'frame', name: 'F', children: [] }, `no layout, its layers placed by hand; ${none}`],
    [frame({ mode: 'row' }), `a row, children at the start, packed at the start; ${none}`],
    [frame({ mode: 'row', wrap: true, gap: ref, align: 'center', justify: 'center' }), `a wrapping row, \`space.m\` apart, children centered, packed at the center; ${none}`],
    [frame({ mode: 'column', wrap: true }), `a wrapping column, children at the start, packed at the start; ${none}`],
    [frame({ mode: 'column', gap: 12, padding: [16, 16, 16, 16], align: 'stretch', justify: 'between' }), `a column, 12 px apart, 16 px in, children stretched, spread out; ${none}`],
    [frame({ mode: 'column', padding: [4, ref, 4, ref], align: 'end', justify: 'end' }), `a column, 4 px in above and below, \`space.m\` in at the sides, children at the end, packed at the end; ${none}`],
    [frame({ mode: 'row', padding: [1, 2, 3, 0] }), `a row, 1 px in above, 2 px right, 3 px below, 0 px left, children at the start, packed at the start; ${none}`],
    [frame({ mode: 'row', padding: [1, 2, 1, 3] }), `a row, 1 px in above, 2 px right, 1 px below, 3 px left, children at the start, packed at the start; ${none}`],
    [frame({ mode: 'row', padding: [2, 2, 2, 5] }), `a row, 2 px in above, 2 px right, 2 px below, 5 px left, children at the start, packed at the start; ${none}`],
    [frame({ mode: 'grid', gap: 4, padding: [ref, ref, ref, ref], columns: [120, '1fr'], rows: ['auto', 48] }), `a grid, columns 120 px, 1fr, rows auto, 48 px, 4 px apart, \`space.m\` in; ${none}`],
    [frame({ mode: 'grid' }), `a grid; ${none}`],
    [frame({ mode: 'grid' }, { size: { w: 'fill', h: 40 }, x: 7, y: ref, fill: '#123', stroke: { $ref: 'c' }, strokeWidth: 2, radius: ref, clip: true, opacity: 0.5, visible: false }),
      'a grid; fills the width, 40 px high; at 7 px, `space.m`; fill `#123`; stroke `c`, 2 px; corners `space.m`; clips its layers; opacity 0.5; hidden'],
    [{ type: 'rect', name: 'F', size: { w: ref, h: 'fill' }, stroke: '#123456' }, '`space.m` wide, fills the height; at 0 px, 0 px'], // a stroke of no width draws nothing
    // by a token: a width or radius above 0 is said by its path; one of 0 draws nothing, as its value does
    [{ type: 'rect', name: 'F', stroke: '#123', strokeWidth: ref, radius: ref, opacity: 0 }, `${none}; stroke \`#123\`, \`space.m\`; corners \`space.m\`; opacity 0`],
    [{ type: 'rect', name: 'F', stroke: '#123', strokeWidth: { $ref: 'space.no' }, radius: { $ref: 'space.no' } }, none],
    [{ type: 'text', name: 'F', text: 'Hi' }, `${none}; font sans 16 px, weight 400, line height 1.4; color \`#000000\`; aligned left`],
    [{ type: 'image', name: 'F', src: 'images/429be16d0a91e377.png', fit: 'contain' }, `\`images/429be16d0a91e377.png\`, contain; ${none}`],
  ];
  for (const [node, words] of cases) {
    const doc = docOf({ f: node }, { space: { m: dim(16), no: dim(0) }, c: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 0] } } });
    assert.equal(itemOf(read(textOf(doc)).sections.Pages, '`f`').words, `\`f\` \` F \`, ${node.type}: ${words}`);
  }
  // a layer's place is said where it counts: on a page and in a frame with no layout, never in a row
  const placed = read(textOf(docOf({
    r: { type: 'frame', layout: { mode: 'row' }, children: ['a'] }, a: { type: 'rect', parent: 'r', x: 5, y: 6 },
    n: { type: 'frame', children: ['b'] }, b: { type: 'rect', parent: 'n', x: 5, y: 6 },
  }))).sections.Pages;
  assert.equal(itemOf(placed, '`a`').words, '`a`, rect, name empty: hugs the width, hugs the height');
  assert.equal(itemOf(placed, '`b`').words, '`b`, rect, name empty: hugs the width, hugs the height; at 5 px, 6 px');
});

// A component C with a layer of most types, a variant `all` that changes a property of every class, an
// instance `i` that does the same, and two props.
const partsDoc = () => {
  const changes = {
    f: { fill: null, 'layout.gap': 3, 'layout.padding': [1, 2, 3, { $ref: 's' }], 'layout.columns': [10, '1fr', 'auto'], 'layout.rows': [], 'layout.mode': 'grid', clip: true, 'size.w': 'fill', 'size.h': 9, x: -4 },
    t: { text: 'Hey', font: { family: 'mono', size: { $ref: 's' }, weight: 700, lineHeight: 2 }, color: { $ref: 'c' }, opacity: 0.25 },
    v: { path: 'M0 0\nL1 1' },
    m: { src: 'images/0123456789abcdef.png', visible: false },
  };
  return docOf({
    k: {
      type: 'component', name: 'Card', layout: { mode: 'column' }, children: ['f', 't', 'v', 'm'],
      props: { title: { type: 'text', default: 'Base', target: { id: 't', prop: 'text' } }, shown: { type: 'bool', default: true, target: { id: 'm', prop: 'visible' } } },
      variants: { all: changes, quiet: { t: { color: '#999' } } },
    },
    f: { type: 'frame', parent: 'k', name: 'Box', children: [] },
    t: { type: 'text', parent: 'k', name: 'Title', text: 'Base' },
    v: { type: 'vector', parent: 'k', name: '', path: 'M0 0 L9 9' },
    m: { type: 'image', parent: 'k', name: 'Two\nlines', src: 'images/429be16d0a91e377.png' },
    i: { type: 'instance', name: 'One', component: 'k', variant: 'quiet', props: { title: 'Mine', shown: false }, overrides: changes },
    j: { type: 'instance', name: 'Two', component: 'k' },
  }, { s: dim(8), c: { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0.5, 1], alpha: 0.5 } } });
};
// Two pages: a component `z` on the first; a component `a` and a frame `f` with no layout, holding `l`, on the second.
const twoPages = () => {
  const doc = docOf({ z: { type: 'component', name: 'Zed', layout: { mode: 'row' }, children: [] } });
  doc.pages.push({ id: 'q', name: 'Q', children: ['a', 'f'] });
  doc.nodes.a = { type: 'component', parent: 'q', name: 'Ay', layout: { mode: 'row' }, children: [] };
  doc.nodes.f = { type: 'frame', parent: 'q', children: ['l'] };
  doc.nodes.l = { type: 'rect', parent: 'f', name: 'El' };
  return doc;
};
// what `changes` reads as, a layer whose name isn't one short line by its id alone
const CHANGES = [
  '`f` ` Box `: `fill` none', '`f` ` Box `: `layout.gap` 3 px', '`f` ` Box `: `layout.padding` 1 px, 2 px, 3 px, `s`', '`f` ` Box `: `layout.columns` 10 px, 1fr, auto',
  '`f` ` Box `: `layout.rows` none', '`f` ` Box `: `layout.mode` grid', '`f` ` Box `: `clip` yes', '`f` ` Box `: `size.w` fill', '`f` ` Box `: `size.h` 9 px', '`f` ` Box `: `x` -4 px',
  '`t` ` Title `: `text` ` Hey `', '`t` ` Title `: `font` mono `s`, weight 700, line height 2', '`t` ` Title `: `color` `c`', '`t` ` Title `: `opacity` 0.25',
  '`v`: `path` another path, in the web export', '`m`: `src` `images/0123456789abcdef.png`', '`m`: `visible` no',
];

test('canvas export spec: an instance has its component, variant, prop values and overrides', () => {
  const pages = read(textOf(partsDoc())).sections.Pages;
  const at = pages.indexOf(itemOf(pages, '`i`'));
  assert.equal(pages[at].words, '`i` ` One `, instance: of `k` ` Card `, variant `quiet`; hugs the width, hugs the height; at 0 px, 0 px');
  const under = pages.slice(at + 1, pages.indexOf(itemOf(pages, '`j`')));
  assert.deepEqual(wordsIn(under), ['prop `title` ` Mine `', 'prop `shown` no', ...CHANGES]);
  assert.ok(under.every((x) => x.depth === pages[at].depth + 1), 'each under the instance');
  assert.equal(itemOf(pages, '`j`').words, '`j` ` Two `, instance: of `k` ` Card `; hugs the width, hugs the height; at 0 px, 0 px');
});

test('canvas export spec: the components with their props and variants, and the tokens', () => {
  const { Components, Tokens } = read(textOf(partsDoc())).sections;
  assert.deepEqual(Components.map((x) => [x.depth, x.words]), [
    [0, '`k` ` Card `'],
    [1, 'prop `title`, a text, sets `t` ` Title ` `text`, default ` Base `'],
    [1, 'prop `shown`, yes or no, sets `m` `visible`, default yes'],
    [1, 'variant `all`'], ...CHANGES.map((w) => [2, w]),
    [1, 'variant `quiet`'], [2, '`t` ` Title `: `color` `#999`'],
  ]);
  assert.deepEqual(wordsIn(Tokens), ['`s`, dimension: 8 px', '`c`, color: `rgb(0 128 255 / 0.5)`']);
  assert.deepEqual(wordsIn(read(textOf(readFix('doc-export.json'))).sections.Tokens), [
    '`color.brand`, color: `rgb(51 102 204 / 1)`', '`color.ink`, color: `rgb(17 17 51 / 1)`', '`color.surface`, color: `rgb(255 255 255 / 1)`', '`color.line`, color: `rgb(0 0 0 / 0.2)`',
    '`space.s`, dimension: 8 px', '`space.m`, dimension: 16 px', '`family.display`, fontFamily: serif', '`weight.bold`, fontWeight: 700', '`ratio.tight`, number: 1.25',
    '`type.heading`, typography: serif 24 px, weight 700, line height 1.25, letter spacing 0.5 px',
  ]);
  // two components, each on a page of its own: in document order
  const two = twoPages();
  assert.deepEqual(wordsIn(read(textOf(two)).sections.Components), ['`z` ` Zed `', '`a` ` Ay `']);
  // nothing of a kind is said so
  const bare = read(textOf(docOf({ r: { type: 'rect' } }))).sections;
  assert.deepEqual([bare.Components, bare.Tokens].map(wordsIn), [['None'], ['None']]);
});

test('canvas export spec: a free text is a code span, or a fenced block under its item', () => {
  const x200 = 'x'.repeat(200);
  const cases = [ // [text, its span], or [text, null, its fence]
    ['Pay', '` Pay `'], ['', 'empty'], ['a`b', '`` a`b ``'], ['`', '`` ` ``'], ['``` # <b>', '```` ``` # <b> ````'], ['- [x](y)', '` - [x](y) `'], ['a\tb', '` a\tb `'],
    ['a`b``c', '``` a`b``c ```'], ['`a`\n````\n``', null, '`````'], // the longest run not the first
    [x200, `\` ${x200} \``], ['😀'.repeat(200), `\` ${'😀'.repeat(200)} \``], // 200 characters, 400 of `length`
    [`${x200}x`, null, '```'], ['a\nb', null, '```'], ['a\rb', null, '```'], ['# a\r\n\r\n- b\n', null, '```'], ['````\n`', null, '`````'], ['\n', null, '```'],
    ['  ```\n## Pages\n- `x`', null, '````'],
  ];
  // every field a free text can fill, each with the words its item starts with
  const fields = [
    ['page name', (d, s) => { d.pages[0].name = s; }, 'Pages', (b) => (b ? 'name' : '`p`')],
    ['node name', (d, s) => { d.nodes.j.name = s; }, 'Pages', (b) => (b ? 'name' : '`j`')],
    ['component name', (d, s) => { d.nodes.k.name = s; }, 'Components', (b) => (b ? 'name' : '`k`')],
    ['text', (d, s) => { d.nodes.t.text = s; }, 'Pages', () => 'text'],
    ['prop default', (d, s) => { d.nodes.k.props.title.default = s; }, 'Components', () => 'prop `title`, a text, sets `t` ` Title ` `text`, default'],
    ['prop value', (d, s) => { d.nodes.i.props.title = s; }, 'Pages', () => 'prop `title`'],
    ['variant text', (d, s) => { d.nodes.k.variants.all.t.text = s; }, 'Components', () => '`t` ` Title `: `text`'],
    ['override text', (d, s) => { d.nodes.i.overrides.t.text = s; }, 'Pages', () => '`t` ` Title `: `text`'],
  ];
  const plain = partsDoc();
  plain.nodes.m.name = 'Pic'; // so the one item `name:` is the case's own
  for (const [text, span, fence] of cases) {
    assert.equal(canvas.mdCode(text, '  '), span ?? `\n  ${fence}\n${text.split(/\r\n|\r|\n/).map((l) => `  ${l}\n`).join('')}  ${fence}`);
    for (const [field, put, section, words] of fields) {
      if (field.endsWith('name') && [...text].length > 200) continue; // a name is 200 characters at most
      const doc = clone(plain);
      put(doc, text);
      const items = read(textOf(doc)).sections[section];
      const start = words(span === null);
      const what = `${field} ${JSON.stringify(text.slice(0, 20))}`;
      if (span === null) {
        const item = itemOf(items, `${start}:`);
        assert.equal(item.words, `${start}:`, what);
        assert.equal(item.block, text.replace(/\r\n?/g, '\n'), what);
      } else if (field.endsWith('name')) {
        const item = itemOf(items, start);
        if (text === '') assert.match(item.words, /^`[pjk]`(, (page|instance))?, name empty/, what);
        else assert.ok(item.words.startsWith(`${start} ${span}`), `${what}: ${item.words.slice(0, 80)}`);
      } else assert.equal(itemOf(items, start).words, `${start} ${span}`, what);
    }
  }
  // a name in a block is said to be below, and is never repeated where the layer is only named
  const doc = partsDoc();
  const pages = read(textOf(doc)).sections.Pages;
  const at = pages.indexOf(itemOf(pages, '`m`, image, name below: '));
  assert.deepEqual([pages[at + 1].words, pages[at + 1].block, pages[at + 1].depth], ['name:', 'Two\nlines', pages[at].depth + 1]);
});

test('canvas export spec: the report is the web export\'s, and its loose and cut nodes are in words', { timeout: 120000 }, () => {
  for (const name of ['doc-export.json', 'doc-every-type.json', 'hostile.json']) {
    const doc = readFix(name);
    assert.deepEqual(exported(doc).report, canvas.exportWeb(doc).report, name);
  }
  const loose = 'placed by hand, so the code places it absolutely';
  const s = read(textOf(readFix('doc-export.json'))).sections;
  assert.deepEqual(wordsIn(s['Loose layers']), [`\`badge\` \` Badge \` in \`board\` \` Board \`, page \`checkout\`: ${loose}`]);
  assert.deepEqual(wordsIn(s['Cut layers']), ['None: the web export writes every layer whole']);
  assert.deepEqual(wordsIn(read(textOf(docOf({ r: { type: 'rect' } }))).sections['Loose layers']), ['None: no layer in a frame or component is placed by hand']);
  // a loose layer on the second page, where its page is the one named
  assert.deepEqual(wordsIn(read(textOf(twoPages())).sections['Loose layers']), [`\`l\` \` El \` in \`f\`, page \`q\`: ${loose}`]);
  // 450 instances of a 10000-`<` text pass the web export's cap, so it cuts the later ones
  const nodes = { c: { type: 'component', name: 'Big', layout: { mode: 'row' }, children: ['t'] }, t: { type: 'text', parent: 'c', text: '<'.repeat(10000) } };
  for (let i = 0; i < 450; i++) nodes[`i${i}`] = { type: 'instance', name: `I${i}`, component: 'c' };
  const big = docOf(nodes);
  big.pages.push({ id: 'q', name: 'Q', children: ['last'] });
  big.nodes.last = { type: 'instance', parent: 'q', name: 'Last', component: 'c' };
  const r = exported(big);
  assert.deepEqual(r.report, canvas.exportWeb(big).report);
  assert.ok(r.report.cut.some((c) => c.page === 'q'), 'one cut on the second page');
  assert.ok(r.report.cut.length > 10, `some cut (${r.report.cut.length})`);
  assert.deepEqual(wordsIn(read(r.files[0].text).sections['Cut layers']), r.report.cut.map(({ id, page }) => `\`${id}\` \` ${big.nodes[id].name} \`, page \`${page}\`: not written whole in the web export, which had reached its length limit`));
});

test('canvas export spec: a canvas whose pages alone pass the web export\'s cap still has its spec', { timeout: 120000 }, () => {
  // 410 texts of 10000 `<`, four characters each in HTML and one here; one of them in a frame with no layout
  const nodes = { f: { type: 'frame', children: ['t0'] }, t0: { type: 'text', parent: 'f', text: '<'.repeat(10000) } };
  for (let i = 1; i < 410; i++) nodes[`t${i}`] = { type: 'text', text: '<'.repeat(10000) };
  const doc = docOf(nodes);
  assert.equal(canvas.exportWeb(doc).ok, false, 'the web export is refused');
  const r = exported(doc);
  assert.deepEqual(r.report, { loose: [{ id: 't0', page: 'p', parent: 'f' }], cut: [], images: [] });
  const s = read(r.files[0].text).sections;
  assert.equal(s['Loose layers'].length, 1);
  assert.deepEqual(wordsIn(s['Cut layers']), ['None: the canvas is too long for the web export']);
});

test('canvas export spec: a spec past EXPORT_MAX_CHARS is refused limit, before it is all written', { timeout: 120000 }, () => {
  // texts of 10000 line feeds, each line indented to its item, 90 frames deep: about 1.9 million characters a text
  const docWith = (texts, more = []) => {
    const nodes = {};
    for (let i = 0; i < 90; i++) nodes[`f${i}`] = { type: 'frame', ...(i ? { parent: `f${i - 1}` } : {}), layout: { mode: 'row' }, children: [`f${i + 1}`] };
    nodes.f89.children = [];
    for (let i = 0; i < texts; i++) { nodes[`t${i}`] = { type: 'text', parent: 'f89', text: '\n'.repeat(10000) }; nodes.f89.children.push(`t${i}`); }
    more.forEach((text, i) => { nodes[`m${i}`] = { type: 'text', parent: 'f89', text }; nodes.f89.children.push(`m${i}`); });
    return docOf(nodes);
  };
  assert.ok(textOf(docWith(8)).length < canvas.EXPORT_MAX_CHARS, 'under it, it exports');
  for (const texts of [9, 240]) { // 240 would be about 440 million characters, near the most a string holds
    const r = canvas.exportSpec(docWith(texts), { slug: 'checkout' });
    assert.equal(r.ok, false, `${texts} texts`);
    assert.deepEqual(r.errors.map((e) => [e.rule, e.code, e.where]), [['limits', 'limit', 'export']]);
    const written = Number(/^the spec is ([0-9]+) characters or more, past 16000000$/.exec(r.errors[0].message)?.[1]);
    assert.ok(written > canvas.EXPORT_MAX_CHARS && written < canvas.EXPORT_MAX_CHARS + 2500000, `it stops at the item that passes the cap (${written})`);
  }
  // at the cap itself it goes out, and a character more is refused; so is one that is at the cap with its last
  // item still to write. Line feeds (a whole indented line each), then `x`s, bring it to a length exactly
  const sized = (length) => {
    const at = (feeds, xs) => docWith(8, ['\n'.repeat(feeds), 'x'.repeat(xs)]);
    const [base, next] = [1, 2].map((feeds) => textOf(at(feeds, 300)).length);
    const need = length - base;
    return at(1 + Math.floor(need / (next - base)), 300 + (need % (next - base)));
  };
  const full = textOf(sized(canvas.EXPORT_MAX_CHARS));
  assert.equal(full.length, canvas.EXPORT_MAX_CHARS, 'exactly the cap');
  const last = full.length - full.lastIndexOf('\n', full.length - 2) - 1;
  for (const over of [1, last]) assert.equal(canvas.exportSpec(sized(canvas.EXPORT_MAX_CHARS + over), { slug: 'checkout', tree: TREE }).ok, false, `${over} past the cap`);
});

test('canvas export spec: an invalid document gets validate\'s list, and a slug or tree of another form throws', () => {
  const doc = readFix('doc-export.json');
  doc.nodes.summary.fill = 'red';
  const want = canvas.validate(doc, { images: null });
  assert.ok(want.length > 0);
  assert.deepEqual(canvas.exportSpec(doc, { slug: 'checkout' }), { ok: false, errors: want });
  const good = readFix('doc-export.json');
  for (const slug of [undefined, null, '', 'Checkout', 'a b', 'a--b', 'x\n# y', ['checkout']]) assert.throws(() => canvas.exportSpec(good, { slug }), /exportSpec: slug/, JSON.stringify(slug));
  for (const tree of ['', 'main', TREE.toUpperCase(), `${TREE}0`, `${TREE}\n`, [TREE], 7]) assert.throws(() => canvas.exportSpec(good, { slug: 'checkout', tree }), /exportSpec: tree/, JSON.stringify(tree));
  assert.throws(() => canvas.exportSpec(good), /exportSpec: slug/);
});
