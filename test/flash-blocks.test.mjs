// The flash bar and the toast (flash@1, test/contracts/flash.md): the two blocks are one each per
// page and byte-identical in index.html and hub.html; the JS block runs in node:vm with no DOM or
// page global, and its store, queue and markup do what the contract says, on a fake clock; the
// contract states what it must; and index.html's regions this ticket lays down are in their place.
//
// Ported to the apps (kit-1450): "the page" is now the apps' sources and builds. The CSS block is read from
// apps/dashboard/src/shared/flash/flash.css; the JS block from apps/dashboard/lib-dist/shared/flash/flash.js (flash.ts
// compiled, its types gone), sliced at its markers, each top-level `export ` taken off, and run in node:vm as the
// page's was. A1's "byte-identical in index.html and hub.html" reads as both apps importing the one file (flash.css and
// flash.ts), and its "no page declares its names outside it" reads each app's src/** (.ts, .tsx) but flash.ts. The
// "flash regions" case is page-only and skipped: it runs devteam.mjs's part reader over index.html's column-0 regions,
// which the apps have no counterpart of (the ledger entry says so).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test as nodeTest } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const KIT = path.join(here, '..', 'docs', 'devteam');
const ROOT = path.join(here, '..');
const FLASH = path.join(ROOT, 'apps', 'dashboard', 'src', 'shared', 'flash');
const LIB_JS = path.join(ROOT, 'apps', 'dashboard', 'lib-dist', 'shared', 'flash', 'flash.js');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB_JS) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
// the two blocks' files: flash.css, and flash.ts as compiled, each top-level `export ` off (the page's text, untyped)
const FILES = {
  'flash.css': fs.readFileSync(path.join(FLASH, 'flash.css'), 'utf8'),
  'flash.js': UNBUILT ? '/* devteam-flash-js start *//* devteam-flash-js end */' : fs.readFileSync(LIB_JS, 'utf8').replace(/^export /gm, ''),
};
// each app's sources (.ts, .tsx, .css), path and text
const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
const SRC = Object.fromEntries(['dashboard', 'hub'].map((app) => [app, walk(path.join(ROOT, 'apps', app, 'src')).filter((f) => /\.(?:ts|tsx|css)$/.test(f)).sort().map((f) => ({ file: path.relative(ROOT, f).split(path.sep).join('/'), text: fs.readFileSync(f, 'utf8') }))]));
const CONTRACT = fs.readFileSync(path.join(here, 'contracts', 'flash.md'), 'utf8');
const count = (src, s) => src.split(s).length - 1;
// a value out of the vm's realm, as plain data (its arrays aren't this realm's, so deepEqual would refuse them)
const plain = (v) => JSON.parse(JSON.stringify(v));
const block = (src, name) => {
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`);
  assert.ok(a >= 0 && b > a, `the ${name} block is in the page`);
  return src.slice(a, b + `/* ${name} end */`.length);
};
const JS = block(FILES['flash.js'], 'devteam-flash-js');
// the block in a context of its own, nothing in it but what a test hands it
const load = (ctx = {}) => { const c = vm.createContext({ ...ctx }); vm.runInContext(JS, c); return c; };
const EXPORTS = 'flash, unflash, toast, bindFlash, bindToasts, flashOrder, flashSummary, toastQueue, flashStore, flashHtml, toastHtml';
const api = (ctx) => { const c = load(ctx); return vm.runInContext(`({ ${EXPORTS} })`, c); };
// a clock the test turns by hand: later() fires only when advance() passes its time
function fakeClock() {
  let t = 0, id = 0;
  const timers = new Map();
  return {
    now: () => t,
    later: (f, ms) => { timers.set(++id, { at: t + ms, f }); return id; },
    cancel: (i) => { timers.delete(i); },
    advance(ms) {
      const end = t + ms;
      for (;;) {
        const due = [...timers].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        t = due[1].at;
        due[1].f();
      }
      t = end;
    },
  };
}

test('flash A1: one of each block per page, byte-identical across the pages; the JS runs in vm with no DOM or page global; no page declares its names outside it', () => {
  // kit-1450: one of each block, in its file; both apps import the one file (the page's byte-identical copies)
  for (const [name, f] of [['devteam-flash-css', 'flash.css'], ['devteam-flash-js', 'flash.js']]) {
    assert.equal(count(FILES[f], `/* ${name} start */`), 1, `${f}: one ${name} start marker`);
    assert.equal(count(FILES[f], `/* ${name} end */`), 1, `${f}: one ${name} end marker`);
  }
  for (const app of ['dashboard', 'hub']) {
    const code = SRC[app].filter((x) => !x.file.startsWith('apps/dashboard/src/shared/flash/'));
    assert.ok(code.some((x) => /(?:@import\s+|import\s+)["'](?:@shared|[./]+shared)\/flash\/flash\.css["']/.test(x.text)), `the ${app} app imports flash.css`);
    // a value import, not `import type` (which brings no code in)
    assert.ok(code.some((x) => /^import\s+(?!type\b)[^;]*?\bfrom\s+["'](?:@shared|[./]+shared)\/flash\/flash["']/m.test(x.text)), `the ${app} app imports flash.ts`);
  }
  // no window, no document, no page function: evaluating it reads none
  assert.doesNotThrow(() => vm.runInContext(JS, vm.createContext({})));
  const a = api();
  for (const n of EXPORTS.split(', ')) assert.equal(typeof a[n], 'function', `${n} is a function of the block`);
  // every name the block declares at its top level, declared nowhere else on either page
  const names = [...JS.matchAll(/^(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  assert.ok(names.includes('flash') && names.includes('toast') && names.length >= 20, `the block's names: ${names.join(', ')}`);
  // kit-1450: each app's code but flash.ts is the rest of the page
  for (const app of ['dashboard', 'hub']) {
    const f = `the ${app} app`;
    const rest = SRC[app].filter((x) => /\.tsx?$/.test(x.file) && x.file !== 'apps/dashboard/src/shared/flash/flash.ts').map((x) => x.text).join('\n');
    for (const n of names) {
      const re = new RegExp(`(?:\\bfunction\\*?\\s+|\\b(?:const|let|var|class)\\s+)${n.replace(/\$/g, '\\$')}(?![\\w$])`);
      assert.doesNotMatch(rest, re, `${f} declares ${n} outside devteam-flash-js`);
    }
  }
});

test('flash A2: order, the summary\'s words and tone, a key replacing itself, × hiding a key until unflash, and unflash of a prefix', () => {
  const { flashOrder, flashSummary, flashStore, flashHtml } = api();
  const m = (tone, seq) => ({ key: `${tone}${seq}`, tone, seq });
  const order = plain(flashOrder([m('success', 1), m('info', 2), m('error', 3), m('warning', 4), m('error', 5), m('info', 6)]).map((x) => x.key));
  assert.deepEqual(order, ['error5', 'error3', 'warning4', 'info6', 'info2', 'success1'], 'errors, warnings, info, success; newest first in a tone');
  const s1 = flashSummary([m('error', 1), m('error', 2), m('info', 3), m('success', 4)]);
  assert.equal(s1.text, '4 messages · 2 errors, 1 note');
  assert.equal(s1.tone, 'error');
  const s2 = flashSummary([m('warning', 1), m('info', 2)]);
  assert.equal(s2.text, '2 messages · 1 warning, 1 note');
  assert.equal(s2.tone, 'warning');
  // the summary bar shows those words, in that tone
  const html = flashHtml([m('error', 1), m('error', 2), m('info', 3), m('success', 4)].map((x) => ({ ...x, text: 't', detail: '', more: '', action: null, clears: 'sticky' })));
  assert.match(html, /^<div class="flash sum error/);
  assert.match(html, /<b>4 messages<\/b> <span class="fl-d">· 2 errors, 1 note<\/span>/);

  const clock = fakeClock();
  const st = flashStore(clock);
  st.flash({ key: 'a', tone: 'error', text: 'first' });
  st.flash({ key: 'b', tone: 'info', text: 'other' });
  st.flash({ key: 'a', tone: 'error', text: 'again' });
  assert.deepEqual(plain(st.list().map((e) => `${e.key}:${e.text}`)), ['a:again', 'b:other'], 'a shown key flashed again replaces itself, no second bar');
  // × on a warning (and on every tone): the bar has it, and its key stays away until unflash
  const w = { key: 'w', tone: 'warning', text: 'stale' };
  st.flash(w);
  for (const tone of ['error', 'warning', 'info', 'success']) assert.match(flashHtml([{ key: 'k', tone, seq: 1, text: 'x', detail: '', more: '', action: null, clears: 'fix' }]), /data-fl="x"/, `a ${tone} bar has ×`);
  st.dismiss('w');
  assert.equal(st.list().some((e) => e.key === 'w'), false, '× hides it');
  st.flash(w);
  assert.equal(st.list().some((e) => e.key === 'w'), false, 'flashing a dismissed key is ignored');
  st.unflash('w');
  st.flash(w);
  assert.equal(st.list().some((e) => e.key === 'w'), true, 'after unflash it shows again');
  // Dismiss all: every key shown is dismissed
  st.dismissAll();
  assert.equal(st.list().length, 0);
  st.flash({ key: 'a', tone: 'error', text: 'x' });
  assert.equal(st.list().length, 0, 'a key Dismiss all hid stays hidden');
  // unflash('x*') clears every x key, and only those
  st.unflash('a');
  for (const k of ['x1', 'x2', 'xy', 'y1']) st.flash({ key: k, tone: 'info', text: k });
  st.unflash('x*');
  assert.deepEqual(plain(st.list().map((e) => e.key)), ['y1']);
});

test('flash A3: the clocks (8 s success, 4 s toast, hover pausing both), the toast queue, Undo and Retry\'s busy label', async () => {
  const { flashStore, toastQueue, flashHtml } = api();
  const clock = fakeClock();
  const st = flashStore(clock);
  st.flash({ key: 's', tone: 'success', text: 'Upgraded' });
  clock.advance(7999);
  assert.equal(st.list().length, 1, 'a success is there at 7.999 s');
  clock.advance(1);
  assert.equal(st.list().length, 0, 'and gone at 8 s');
  st.flash({ key: 's', tone: 'success', text: 'Upgraded' });
  clock.advance(5000);
  st.hover('s', true);
  clock.advance(60000);
  assert.equal(st.list().length, 1, 'hover holds a success');
  st.hover('s', false);
  clock.advance(2999);
  assert.equal(st.list().length, 1, 'off it, the 3 s it had left go on');
  clock.advance(1);
  assert.equal(st.list().length, 0);
  // flashed again, a key keeps its place in the order and its clock restarts
  st.flash({ key: 'p', tone: 'success', text: 'first' });
  st.flash({ key: 'q', tone: 'success', text: 'second' });
  clock.advance(5000);
  st.flash({ key: 'p', tone: 'success', text: 'again' });
  assert.deepEqual(plain(st.list().map((e) => e.key)), ['q', 'p'], 'p keeps its place behind the newer q');
  assert.match(flashHtml(st.list().filter((e) => e.key === 'p')), /animation-duration:8000ms;animation-delay:0ms/, "the timer line starts over for p");
  assert.match(flashHtml(st.list().filter((e) => e.key === 'q')), /animation-duration:8000ms;animation-delay:-5000ms/, "q's timer line is drawn from the 3 s it has left");
  clock.advance(3000);
  assert.deepEqual(plain(st.list().map((e) => e.key)), ['p'], 'q went at its 8 s');
  clock.advance(4999);
  assert.equal(st.list().length, 1, 'p is there 7.999 s after it was flashed again');
  clock.advance(1);
  assert.equal(st.list().length, 0);
  // an error, a warning and an info don't clear by themselves
  for (const tone of ['error', 'warning', 'info']) st.flash({ key: tone, tone, text: tone });
  clock.advance(600000);
  assert.equal(st.list().length, 3, 'only success clears itself');

  const q = toastQueue(clock);
  q.show('Copied', { mono: 'kit-352' });
  clock.advance(3999);
  assert.equal(q.current()?.text, 'Copied', 'a toast is there at 3.999 s');
  clock.advance(1);
  assert.equal(q.current(), null, 'and gone at 4 s');
  q.show('Saved');
  clock.advance(2000);
  q.hover(true);
  clock.advance(60000);
  assert.equal(q.current()?.text, 'Saved', 'hover holds a toast');
  q.hover(false);
  clock.advance(1999);
  assert.equal(q.current()?.text, 'Saved');
  clock.advance(1);
  assert.equal(q.current(), null);
  // one at a time, three wait, a fourth is dropped
  for (const t of ['A', 'B', 'C', 'D']) assert.equal(q.show(t), true, `${t} shown or waiting`);
  assert.equal(q.show('E'), false, 'a fourth waiting is dropped');
  assert.equal(q.current().text, 'A');
  assert.deepEqual(plain(q.waiting().map((t) => t.text)), ['B', 'C', 'D']);
  clock.advance(4000);
  assert.equal(q.current().text, 'B', 'the next waits its turn');
  // the same toast again restarts its clock
  clock.advance(3000);
  q.show('B');
  clock.advance(3999);
  assert.equal(q.current().text, 'B', 'restarted: still there 3.999 s after the second');
  clock.advance(1);
  assert.equal(q.current().text, 'C');
  clock.advance(8000);
  assert.equal(q.current(), null);
  // Undo runs and the toast leaves at once
  let undone = 0;
  q.show('Thread resolved', { undo: { run: () => { undone++; } } });
  assert.equal(q.current().undo.label, 'Undo');
  q.undo();
  assert.equal(undone, 1, 'Undo ran');
  assert.equal(q.current(), null, 'the toast left');
  // Retry's busy label, while its run is pending; another action's is its label and …
  let finish;
  st.flash({ key: 'r', tone: 'error', text: 'Could not load', action: { label: 'Retry', run: () => new Promise((r) => { finish = r; }) } });
  const p = st.run('r');
  const e = st.list().find((x) => x.key === 'r');
  assert.equal(e.busy, true);
  assert.match(flashHtml([e]), /data-fl="run" data-key="r" disabled>Retrying…<\/button>/);
  // flashed again while its Retry is pending, it stays busy
  st.flash({ key: 'r', tone: 'error', text: 'Could not load', action: { label: 'Retry', run: () => new Promise(() => {}) } });
  assert.match(flashHtml([st.list().find((x) => x.key === 'r')]), /disabled>Retrying…<\/button>/, 'a re-flash keeps a pending Retry busy');
  finish();
  await p;
  assert.match(flashHtml([st.list().find((x) => x.key === 'r')]), /data-fl="run" data-key="r">Retry<\/button>/);
  st.flash({ key: 'o', tone: 'error', text: 'x', action: { label: 'Open', run: () => new Promise(() => {}) } });
  st.run('o');
  assert.match(flashHtml([st.list().find((x) => x.key === 'o')]), />Open…<\/button>/);
});

test('flash A4: text, detail, more, labels, keys and toast text holding markup render as text', () => {
  const { flashStore, flashHtml, toastHtml, toastQueue } = api();
  const bad = '<img src=x onerror=alert(1)>';
  const st = flashStore(fakeClock());
  st.flash({ key: `k${bad}`, tone: 'error', text: bad, detail: bad, more: bad, action: { label: bad, busy: bad, run: () => {} } });
  const html = [flashHtml(st.list(), { more: [`k${bad}`] }), flashHtml([...st.list(), { key: 'z', tone: 'info', seq: 9, text: bad, detail: bad, more: '', action: null, clears: 'sticky' }], { open: true, more: [`k${bad}`] })].join('');
  // the busy label, drawn while the action is pending
  st.flash({ key: 'b', tone: 'error', text: 'x', action: { label: 'Retry', busy: bad, run: () => new Promise(() => {}) } });
  st.run('b');
  const busy = flashHtml(st.list().filter((x) => x.key === 'b'));
  assert.doesNotMatch(busy, /<img/i, 'the busy label is no element');
  assert.ok(busy.includes(` disabled>&lt;img src=x onerror=alert(1)&gt;</button>`), 'the busy label shows as text');
  const q = toastQueue(fakeClock());
  q.show(bad, { mono: bad, undo: { label: bad, run: () => {} } });
  const t = toastHtml(q.current());
  for (const h of [html, t]) {
    assert.doesNotMatch(h, /<img/i, 'no element from the text');
    assert.match(h, /&lt;img src=x onerror=alert\(1\)&gt;/);
  }
  // each field shows, escaped: text, detail, the Details pane, the action's label, the toast's text, mono and Undo
  const e = '&lt;img src=x onerror=alert(1)&gt;';
  for (const [what, s] of [['text', `<b>${e}</b>`], ['detail', `<span class="fl-d">${e}</span>`], ['label', `>${e}</button>`], ['more', `<pre class="fl-more">${e}</pre>`], ['key', `data-key="k${e}"`]]) assert.ok(html.includes(s), `the ${what} shows as text`);
  // a raw entry's tone, given to flashHtml straight, is one of the four whatever it holds: an unknown one
  // draws as info, on a bar and on the summary (final-1 F1)
  const tb = '"><img src=x onerror=alert(1)>';
  const one = flashHtml([{ key: 't', tone: tb, seq: 1, text: 'x' }]);
  const two = flashHtml([{ key: 't', tone: tb, seq: 1, text: 'x' }, { key: 'u', tone: tb, seq: 2, text: 'y' }], { open: true });
  for (const h of [one, two]) assert.doesNotMatch(h, /<img|onerror|undefined/i, 'a markup tone is no element, no attribute and no missing icon');
  assert.ok(one.startsWith('<div class="flash info" role="status"'), 'an unknown tone draws as info');
  assert.ok(two.startsWith('<div class="flash sum info'), 'a summary of unknown tones draws as info');
  for (const [what, s] of [['text', `<span class="tt">${e}`], ['mono', `<span class="tt-mono">${e}</span>`], ['Undo label', `data-toast="undo">${e}</button>`]]) assert.ok(t.includes(s), `the toast's ${what} shows as text`);
});

test('flash contract: test/contracts/flash.md states flash@2, the Which goes where rule and the alignment rule', () => {
  assert.match(CONTRACT, /^# flash@2\b/m);
  for (const fn of EXPORTS.split(', ')) assert.match(CONTRACT, new RegExp(`\`${fn}\\(`), `names ${fn}()`);
  for (const field of ['key', 'tone', 'text', 'detail', 'more', 'action', 'clears', 'at', 'label', 'busy', 'run', 'mono', 'undo', 'align']) assert.match(CONTRACT, new RegExp(`\`${field}\``), `names the field ${field}`);
  assert.match(CONTRACT, /error `sticky`, warning `fix`, info `sticky` and success `auto`/, 'the tone defaults');
  assert.match(CONTRACT, /Retrying…/);
  assert.match(CONTRACT, /4 messages · 2 errors, 1 note/, 'the summary wording');
  assert.match(CONTRACT, /Dismiss all/);
  assert.match(CONTRACT, /until .*`unflash/, '× hides a key until unflash');
  assert.match(CONTRACT, /at most 3/, 'the toast queue');
  assert.match(CONTRACT, /^## Which goes where/m);
  assert.match(CONTRACT, /^## Lined up with the header/m);
});

// devteam.mjs's part reader, run on its own (as test/components.test.mjs does)
function fileParts() {
  const src = fs.readFileSync(path.join(KIT, 'scripts', 'devteam.mjs'), 'utf8');
  const a = src.indexOf('/* parts start */'), b = src.indexOf('/* parts end */');
  return vm.runInContext(`${src.slice(a, b)}\n;({ fileParts })`, vm.createContext({})).fileParts;
}
test('flash regions: index.html\'s banners, reload listener and click handler sit in column-0 regions, so inboxTitle\'s part ends before them', { skip: 'page-only: devteam.mjs\'s part reader over index.html\'s column-0 regions; the apps have no index.html' }, () => {
  const P = fileParts()(fs.readFileSync(path.join(KIT, 'dashboard', 'index.html'), 'utf8'), 'index.html');
  const L = P.lines;
  const one = (name) => { const pl = P.places.get(name); assert.equal(pl?.length, 1, `${name}: one place`); return pl[0]; };
  const marks = { 'html-flash': (w) => `<!-- html-flash ${w} -->`, 'html-banners': (w) => `<!-- html-banners ${w} -->`, 'reload-wiring': (w) => `/* reload-wiring ${w} */`, 'click-actions': (w) => `/* click-actions ${w} */` };
  const R = {};
  for (const [name, mark] of Object.entries(marks)) {
    R[name] = one(name);
    assert.equal(L[R[name].from - 1], mark('start'), `${name}: its start marker at column 0`);
    assert.equal(L[R[name].to - 1], mark('end'), `${name}: its end marker at column 0`);
  }
  const inside = (name) => plain(L.slice(R[name].from, R[name].to - 1));
  assert.deepEqual(inside('html-flash'), ['<div id="flashes" class="flashes"></div>']);
  assert.equal(L[R['html-flash'].from - 2], '<!-- html-pagebar end -->', 'the zone right after the page bar');
  // kit-731: the banners and the Reload listener are flashes now; the markers stay, so no other part moves
  assert.deepEqual(inside('html-banners'), ['  <!-- the page\'s load, draw, stale, updated and held messages are flashes in #flashes (kit-731) -->']);
  // kit-1537: after kit-731's line, the tab's own reload on an updated page, one block
  const rw = inside('reload-wiring');
  assert.equal(rw[0], '// Reload is the page-updated flash\'s action (loadNow). An updated page also reloads a tab with nothing');
  assert.equal(rw[rw.length - 1], '})();');
  const c = inside('click-actions');
  assert.equal(c[0], "document.addEventListener('click', async (ev) => {");
  assert.match(c[1], /closest\('\[data-hold-id\]'\)/);
  assert.equal(c[c.length - 1], '});');
  const it = one('inboxTitle');
  assert.ok(it.to < R['reload-wiring'].from, `inboxTitle's part (${it.from}-${it.to}) ends before reload-wiring (${R['reload-wiring'].from})`);
});

// kit-1675: the apps' counterpart of the regions case's reload-wiring asserts (kit-1537), which run over index.html
// only: views/data/boot.ts's reload-wiring region (inside bootData, so indented) holds the same wiring, its comment
// first and its block last, as index.html's does. It reads the app's sources, so it needs no build.
nodeTest('flash regions (apps): views/data/boot.ts\'s reload-wiring region holds kit-1537\'s wiring, its comment first and its block last', () => {
  const L = fs.readFileSync(path.join(ROOT, 'apps', 'dashboard', 'src', 'views', 'data', 'boot.ts'), 'utf8').split('\n');
  const a = L.indexOf('  /* reload-wiring start */'), b = L.indexOf('  /* reload-wiring end */');
  assert.ok(a >= 0 && b > a, 'the region, its start before its end');
  assert.equal(L.lastIndexOf('  /* reload-wiring start */'), a, 'one start marker');
  assert.equal(L.lastIndexOf('  /* reload-wiring end */'), b, 'one end marker');
  const rw = L.slice(a + 1, b).map((l) => l.trim());
  assert.equal(rw[0], '// Reload is the page-updated flash\'s action (loadNow). An updated page also reloads a tab with nothing');
  assert.equal(rw[rw.length - 1], '})();');
  assert.ok(rw.includes('setInterval(check, RELOAD_CHECK_MS);'), 'the 1 s check');
});
