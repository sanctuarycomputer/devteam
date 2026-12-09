// What a canvas edit costs, and that the cheaper judgement is the same judgement: `apply` on a document
// it returned itself checks only what the edit can break, and must give what whole validation gives.
// The reference is the contract's fake (test/lib/canvas-fake.mjs), which copies and validates the whole
// document for every edit. Names start `canvas edit cost:`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as fake from './lib/canvas-fake.mjs';
import { apply, validate, LIMITS } from '../docs/devteam/scripts/canvas.mjs';
import { cliRead } from './lib/cli-source.mjs';

const everyType = () => JSON.parse(cliRead(fs.readFileSync, fs, new URL('./fixtures/canvas/doc-every-type.json', import.meta.url), 'utf8'));
const IMAGES = new Set(fs.readdirSync(new URL('./fixtures/canvas/images/', import.meta.url)));
const written = (d) => Buffer.byteLength(`${JSON.stringify(d, null, 2)}\n`);
const set = (id, prop, value) => ({ op: 'set', id, prop, value });
const add = (id, type, parent, more = {}) => ({ op: 'add', node: { id, type, parent, ...more }, after: null });
const del = (id) => ({ op: 'del', id });
const move = (id, parent, after = null) => ({ op: 'move', id, parent, after });
const token = (path, value) => ({ op: 'token', path, value });
const px = (value) => ({ $type: 'dimension', $value: { value, unit: 'px' } });

// A document as `apply` returns it, so the next edit on it takes the cheap way: a rename that changes nothing.
function known(doc, opts = {}) {
  const r = apply(doc, [set(doc.pages[0].id, 'name', doc.pages[0].name)], opts);
  assert.equal(r.why, null, 'the document is valid');
  return r.doc;
}

// One edit judged both ways: the same code or the same text, and a refused edit leaves the document as it was.
// An applied edit is also refused with the folder one byte too full, so the byte count is exact.
function same(doc, ops, opts, label) {
  const before = JSON.stringify(doc);
  const want = fake.applyEdit(JSON.parse(before), ops, opts);
  if (want.why === null) {
    const room = LIMITS.folderBytes - written(want.doc);
    const over = apply(doc, ops, { ...opts, folderBytes: room + 1 });
    assert.equal(over.why, 'limit', `${label}: one byte over the folder's limit`);
    assert.equal(over.doc, doc, `${label}: refused, the very document`);
    assert.equal(JSON.stringify(doc), before, `${label}: refused, the document as it was`);
    opts = { ...opts, folderBytes: room };
  }
  const got = apply(doc, ops, opts);
  assert.equal(got.why, want.why, `${label}: the same code`);
  assert.equal(JSON.stringify(doc), before, `${label}: the document it was given as it was`);
  if (want.why === null) assert.equal(JSON.stringify(got.doc), JSON.stringify(want.doc), `${label}: the same document`);
  else assert.equal(got.doc, doc, `${label}: the very document`);
  return got;
}

// ---- a seeded random run ----

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
// Few ids, so edits keep meeting each other: the same id deleted and made again as another type, targets
// and components going away under the instances that name them.
const IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'k', '7', '42', '__proto__', 'constructor'];
const IMAGE = [...IMAGES][0];
function generator(rnd) {
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const often = (x, y) => (rnd() < 0.85 ? x() : y());
  const tokenPath = () => pick(['t.ink', 't.gap', 't.lead', 'u']);
  const ref = () => ({ $ref: tokenPath() });
  const value = {
    x: () => often(() => pick([0, 12.5, -3, ref()]), () => pick([1e9, 'left'])),
    opacity: () => often(rnd, () => 2),
    name: () => often(() => pick(['', 'Card', 'é😀"\\\n']), () => pick(['a\u0000', 7])),
    visible: () => often(() => rnd() < 0.5, () => null),
    text: () => often(() => pick(['Buy', '']), () => 5),
    color: () => often(() => pick(['#123456', ref()]), () => 'red'),
    font: () => ({ family: 'sans', size: pick([16, ref()]), weight: 400, lineHeight: pick([1.4, ref()]) }),
    fill: () => often(() => pick([null, '#fff', ref()]), () => 3),
    src: () => `images/${often(() => IMAGE, () => '0000000000000000.png')}`,
    component: () => pick(IDS),
    variant: () => pick([null, 'big', 'small']),
    'layout.gap': () => often(() => pick([0, 8, ref()]), () => -1),
    'size.w': () => pick(['hug', 'fill', 40, ref()]),
  };
  const prop = () => pick(Object.keys(value));
  const overrides = () => { const o = {}; for (let i = Math.floor(rnd() * 3); i > 0; i--) { const p = prop(); o[pick(IDS.slice(0, 11))] = { [p]: value[p]() }; } return o; };
  const propDef = () => (rnd() < 0.5 ? { type: 'text', default: 'Go', target: { id: pick(IDS), prop: 'text' } } : { type: 'bool', default: true, target: { id: pick(IDS), prop: 'visible' } });
  return (doc) => {
    const ids = Object.keys(doc.nodes);
    const ofType = (...types) => ids.filter((id) => types.includes(doc.nodes[id].type));
    const any = () => (ids.length && rnd() < 0.9 ? pick(ids) : pick(IDS));
    const pages = doc.pages.map((pg) => pg.id);
    const holder = () => (rnd() < 0.95 ? pick([...pages, ...ofType('frame', 'component'), ...ofType('component')]) : pick([...IDS, null]));
    const inside = (comp) => ids.filter((id) => { for (let p = doc.nodes[id].parent; Object.hasOwn(doc.nodes, p); p = doc.nodes[p].parent) if (p === comp) return true; return false; });
    const newNode = () => {
      const type = pick(['frame', 'text', 'rect', 'image', 'component', 'component', 'instance', 'instance', 'vector']);
      const more = type === 'image' ? { src: value.src() } : type === 'vector' ? { path: 'M0 0' } : type === 'instance' ? { component: pick([...ofType('component'), any()]) } : {};
      const free = IDS.filter((id) => !ids.includes(id));
      return add(free.length && rnd() < 0.9 ? pick(free) : any(), type, holder(), more);
    };
    const wire = () => {
      const comp = pick(ofType('component'));
      const inst = pick(ofType('instance'));
      const target = (c) => pick([...inside(c), ...inside(c), any()]);
      const way = rnd();
      if (way < 0.25 && comp) { const id = target(comp); const isText = doc.nodes[id]?.type === 'text'; return set(comp, `props.${pick(['p', 'q'])}`, pick([null, propDef(), isText ? { type: 'text', default: 'Go', target: { id, prop: 'text' } } : { type: 'bool', default: true, target: { id, prop: 'visible' } }])); }
      if (way < 0.45 && comp) return pick([set(comp, `variants.${pick(['big', 'small'])}`, pick([null, {}])), set(comp, `variants.big.${target(comp)}.opacity`, 0.5), set(comp, 'variants', { big: overrides() })]);
      if (!inst) return newNode();
      const of = doc.nodes[inst].component;
      if (way < 0.7) { const p = prop(); return set(inst, `overrides.${target(of)}.${p}`, pick([null, value[p](), value[p]()])); }
      if (way < 0.8) return set(inst, 'variant', pick([null, ...Object.keys(doc.nodes[of]?.variants ?? {}), 'big']));
      if (way < 0.9) return set(inst, `props.${pick(['p', 'q'])}`, pick([null, true, 'Go']));
      return set(inst, 'component', pick([...ofType('component'), any()]));
    };
    const one = () => {
      const r = rnd();
      if (r < 0.3) { const p = prop(); return set(any(), p, value[p]()); }
      if (r < 0.5) return newNode();
      if (r < 0.6) return del(any());
      if (r < 0.72) return move(any(), holder(), pick([null, any()]));
      if (r < 0.9) return wire();
      if (r < 0.96) return token(tokenPath(), pick([null, px(8), px(-8), { $type: 'number', $value: 2 }, { $type: 'fontFamily', $value: 'mono' }, { $type: 'color', $value: { colorSpace: 'srgb', components: [0, 0, 1] } }, { $type: 'color' }]));
      return pick([() => set(pick(pages), 'name', value.name()), () => add(pick(['p2', 'p3']), 'page', null, { name: 'P' }), () => del(pick(['p2', 'p3'])), () => move(pick(pages), null, pick([null, ...pages])), () => ({ op: 'spin' })])();
    };
    // made again: deleted, or its children set aside first, then added as any type
    const again = () => {
      const id = any();
      const n = doc.nodes[id];
      if (!n) return [one()];
      const kids = (n.children ?? []).slice(0, rnd() < 0.7 ? 9 : 0);
      const op = newNode();
      op.node = { ...op.node, id, parent: rnd() < 0.7 ? n.parent : op.node.parent };
      return [...kids.map((k) => move(k, pages[0])), del(id), op, ...kids.map((k) => move(k, id))];
    };
    if (rnd() < 0.12) return again();
    return Array.from({ length: rnd() < 0.7 ? 1 : 1 + Math.floor(rnd() * 4) }, one);
  };
}

test('canvas edit cost: a seeded random run of edits gives what whole validation gives', (t) => {
  const applied = Object.fromEntries(fake.OPS.map((k) => [k, 0]));
  const refused = {};
  for (let seed = 1; seed <= 24; seed++) {
    const rnd = lcg(seed * 7919);
    const next = generator(rnd);
    let doc = known(seed % 4 ? { canvas: 1, rev: 0, tokens: { t: { gap: px(8) } }, pages: [{ id: 'p1', name: 'One', children: [] }], nodes: {} } : everyType(), { images: IMAGES });
    for (let i = 0; i < 400; i++) {
      const ops = next(doc);
      // now and then the folder has lost its images
      const opts = { images: rnd() < 0.03 ? new Set() : IMAGES };
      const r = same(doc, ops, opts, `seed ${seed}, edit ${i}: ${JSON.stringify(ops)}`);
      if (r.why) refused[r.why] = (refused[r.why] ?? 0) + 1;
      else for (const op of ops) applied[op.op] += 1;
      doc = r.doc;
    }
  }
  t.diagnostic(`applied ${JSON.stringify(applied)}; refused ${JSON.stringify(refused)}`);
  for (const k of fake.OPS) assert.ok(applied[k] >= 200, `${k}: at least 200 applied (${applied[k]})`);
  for (const k of ['shape', 'prop', 'value', 'missing', 'parent', 'exists', 'cycle', 'ref']) assert.ok(refused[k] >= 20, `${k}: at least 20 refused (${refused[k]})`);
});

// ---- what an edit can break away from the nodes it names ----

const page = (nodes, more = {}) => ({ canvas: 1, rev: 0, tokens: {}, pages: [{ id: 'p1', name: 'One', children: Object.keys(nodes).filter((id) => nodes[id].parent === 'p1') }], nodes, ...more });
const chain = (n, parent = 'p1', tag = 'c') => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${tag}${i}`, { type: 'frame', parent: i ? `${tag}${i - 1}` : parent, children: i < n - 1 ? [`${tag}${i + 1}`] : [] }]));
const button = () => ({
  btn: { type: 'component', parent: 'p1', children: ['label'], props: { say: { type: 'text', default: 'Go', target: { id: 'label', prop: 'text' } } }, variants: { big: { label: { opacity: 0.5 } } } },
  label: { type: 'text', parent: 'btn' },
  use: { type: 'instance', parent: 'p1', component: 'btn', variant: 'big', props: { say: 'Buy' }, overrides: { label: { color: '#123456' } } },
});
const flat = (n) => page(Object.fromEntries(Array.from({ length: n }, (_, i) => [`n${i}`, { type: 'rect', parent: 'p1', name: `Rect ${i}`, x: i, y: i, size: { w: 10, h: 20 }, fill: '#ff0000' }])));
const CASES = {
  'a target deleted': [page(button()), [del('label')], 'ref'],
  'a target moved out of its component': [page(button()), [move('label', 'p1')], 'ref'],
  'a target made again as another type': [page(button()), [del('label'), add('label', 'rect', 'btn')], 'prop'],
  'a component deleted under its instance': [page(button()), [del('btn')], 'ref'],
  "a variant an instance names, removed": [page(button()), [set('btn', 'variants.big', null)], 'ref'],
  'a prop an instance sets, removed': [page(button()), [set('btn', 'props.say', null)], 'ref'],
  'a prop an instance sets, made another type': [page(button()), [set('btn', 'props.say', { type: 'bool', default: true, target: { id: 'label', prop: 'visible' } })], 'ref'],
  'a required property left out': [page({}), [add('v', 'vector', 'p1')], 'shape'],
  'an override out of range, set before its target is made': [page(button()), [set('use', 'overrides.new.opacity', 5), add('new', 'rect', 'btn')], 'value'],
  'an override never allowed on its target, set before it is made': [page(button()), [set('use', 'overrides.new.text', 'x'), add('new', 'rect', 'btn')], 'prop'],
  'over 5 MB as written': [page(Object.fromEntries(Array.from({ length: 519 }, (_, i) => [`t${i}`, { type: 'text', parent: 'p1', text: 'x'.repeat(10000) }]))), [1, 2].map((i) => add(`more${i}`, 'text', 'p1', { text: 'x'.repeat(10000) })), 'limit'],
  'a component inside another, by its frame': [page({ ...button(), box: { type: 'frame', parent: 'p1', children: ['in'] }, in: { type: 'component', parent: 'box', children: [] } }), [move('box', 'btn')], 'parent'],
  'a component inside a frame made again as one': [page({ box: { type: 'frame', parent: 'p1', children: ['mid'] }, mid: { type: 'frame', parent: 'box', children: ['in'] }, in: { type: 'component', parent: 'mid', children: [] } }), [move('mid', 'p1'), del('box'), add('box', 'component', 'p1'), move('mid', 'box')], 'parent'],
  'an instance inside its component, by its frame': [page({ ...button(), box: { type: 'frame', parent: 'p1', children: ['in'] }, in: { type: 'instance', parent: 'box', component: 'btn' } }), [move('box', 'btn')], 'cycle'],
  'an instance pointed at the component it is in': [page({ ...button(), two: { type: 'component', parent: 'p1', children: ['in'] }, in: { type: 'instance', parent: 'two', component: 'btn' } }), [set('in', 'component', 'two')], 'cycle'],
  'a token deleted under a node': [page({ r: { type: 'rect', parent: 'p1', x: { $ref: 'gap' } } }, { tokens: { gap: px(8) } }), [token('gap', null)], 'ref'],
  'a token out of range for a node': [page({ r: { type: 'rect', parent: 'p1', radius: { $ref: 'gap' } } }, { tokens: { gap: px(8) } }), [token('gap', px(-1))], 'ref'],
  'the 101st level, by a move': [page({ ...chain(60), ...chain(41, 'p1', 'd') }), [move('d0', 'c59')], 'limit'],
  'the 100th level, by a move': [page({ ...chain(60), ...chain(40, 'p1', 'd') }), [move('d0', 'c59')], null],
  'the 20,001st node': [flat(LIMITS.nodes), [add('more', 'rect', 'p1')], 'limit'],
  'the 101st page': [{ ...page({}), pages: Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, name: '', children: [] })) }, [add('more', 'page', null, { name: '' })], 'limit'],
  'the last page deleted': [page({}), [del('p1')], 'limit'],
  'the last node deleted': [page({ r: { type: 'rect', parent: 'p1' } }), [del('r')], null],
  'the first node added': [page({}), [add('r', 'rect', 'p1')], null],
  'the 1,001st token': [page({}, { tokens: Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`t${i}`, px(1)])) }), [token('more', px(1))], 'limit'],
  'a token 9 deep': [page({}), [token('a.b.c.d.e.f.g.h.i', px(1))], 'limit'],
  'the 33rd prop': [page({ c: { type: 'component', parent: 'p1', children: ['r'], props: Object.fromEntries(Array.from({ length: 32 }, (_, i) => [`p${i}`, { type: 'bool', default: true, target: { id: 'r', prop: 'visible' } }])) }, r: { type: 'rect', parent: 'c' } }), [set('c', 'props.more', { type: 'bool', default: true, target: { id: 'r', prop: 'visible' } })], 'limit'],
  'the last rev': [{ ...page({}), rev: Number.MAX_SAFE_INTEGER - 1 }, [set('p1', 'name', 'x')], 'shape'],
};
test('canvas edit cost: an edit that breaks a rule elsewhere is refused as whole validation refuses it', () => {
  for (const [name, [doc, ops, why]] of Object.entries(CASES)) {
    const from = known(doc);
    assert.equal(same(from, ops, {}, name).why, why, name);
  }
  // the image a node shows has left the folder: an edit to another node is refused too
  const doc = known(page({ pic: { type: 'image', parent: 'p1', src: `images/${IMAGE}` }, r: { type: 'rect', parent: 'p1' } }), { images: IMAGES });
  assert.equal(same(doc, [set('r', 'x', 1)], { images: new Set() }, 'an image gone').why, 'ref');
});

test('canvas edit cost: what apply remembers about a document it returned cannot go out of date', () => {
  const first = known(everyType(), { images: IMAGES });
  const id = Object.keys(first.nodes).find((x) => first.nodes[x].type === 'frame');
  const second = apply(first, [set(id, 'x', 41), token('fresh', px(1))], { images: IMAGES }).doc;
  for (const d of [first, second]) {
    const stack = ['tokens', 'pages', 'nodes'].map((k) => [k, d[k]]);
    while (stack.length) {
      const [at, v] = stack.pop();
      assert.ok(Object.isFrozen(v), `${at} is frozen`);
      for (const k of Object.keys(v)) if (v[k] !== null && typeof v[k] === 'object') stack.push([`${at}.${k}`, v[k]]);
    }
  }
  same(first, [set(id, 'x', 42)], { images: IMAGES }, 'the older document');
  same(second, [set(id, 'x', 43)], { images: IMAGES }, 'the newer document');
  // the caller's own document is neither frozen nor kept: changed by hand, it is judged as it now is
  const mine = page({ r: { type: 'rect', parent: 'p1' } });
  assert.equal(apply(mine, [set('r', 'x', 1)]).why, null);
  assert.ok(!Object.isFrozen(mine) && !Object.isFrozen(mine.nodes.r), 'the document given is not frozen');
  mine.nodes.r.opacity = 2;
  assert.equal(apply(mine, [set('p1', 'name', 'x')]).why, 'value');
  // one object held in two places (never read from JSON): a write to one shows in both, as in a whole copy
  const size = { w: 10 };
  const twice = page({ r: { type: 'rect', parent: 'p1', size }, s: { type: 'rect', parent: 'p1', size } });
  const [got, want] = [apply, fake.applyEdit].map((f) => [1, 2].reduce((d, w) => f(d, [set('r', 'size.w', w)]).doc, twice));
  assert.equal(JSON.stringify(got), JSON.stringify(want), 'a document holding one object twice');
  // a returned document's own keys can be written: what they hold now is what is judged
  const changed = {
    rev: (d) => { d.rev = 7; }, 'a broken rev': (d) => { d.rev = -1; }, canvas: (d) => { d.canvas = 2; }, 'an extra key': (d) => { d.more = 1; },
    tokens: (d) => { d.tokens = { bad: 5 }; }, pages: (d) => { d.pages = []; }, nodes: (d) => { d.nodes = { r: { type: 'rect', parent: 'p1', opacity: 2 } }; },
  };
  const why = {};
  for (const [name, change] of Object.entries(changed)) {
    const d = known(page({ r: { type: 'rect', parent: 'p1' } }));
    change(d);
    const r = apply(d, [set('r', 'x', 1)]);
    why[name] = r.why ?? r.doc.rev;
  }
  assert.deepEqual(why, { rev: 8, 'a broken rev': 'shape', canvas: 'shape', 'an extra key': 'shape', tokens: 'value', pages: 'parent', nodes: 'value' });
});

// ---- the cost ----

// CPU time, the least of many runs taken in turn, so a busy machine slows both alike; six short edits to
// each long whole run, so each has its chance of a quiet moment. `whole` is less than
// an edit cost before: the copy and the validation every edit made, without its shape pass or its ops.
test('canvas edit cost: moving one node on a flat 5,000-node page costs at most a tenth of judging it whole', (t) => {
  const cpu = (f) => { const a = process.cpuUsage(); f(); const b = process.cpuUsage(a); return (b.user + b.system) / 1000; };
  const least = { whole: Infinity, drag: Infinity, restack: Infinity };
  const plain = flat(5000);
  let doc = known(plain);
  const edit = (ops) => { const r = apply(doc, ops); assert.equal(r.why, null); doc = r.doc; };
  for (let i = 0; i < 25; i++) {
    const runs = {
      whole: () => assert.deepEqual(validate(structuredClone(plain)), []),
      drag: (n) => edit([set('n2500', 'x', i + n), set('n2500', 'y', i)]),
      restack: (n) => edit([move('n2500', 'p1', n % 2 ? 'n10' : 'n4000')]),
    };
    for (const [k, f] of Object.entries(runs)) for (let n = k === 'whole' ? 1 : 6; n > 0; n--) least[k] = Math.min(least[k], cpu(() => f(n)));
  }
  t.diagnostic(`CPU ms: ${JSON.stringify(least)}`);
  for (const k of ['drag', 'restack']) assert.ok(least[k] <= least.whole / 10, `${k}: ${least[k]} ms, over a tenth of ${least.whole} ms`);
});
