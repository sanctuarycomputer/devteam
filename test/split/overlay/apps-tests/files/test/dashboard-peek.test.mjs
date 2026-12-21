// The side peek (kit-88, spec docs/devteam-dev/tickets/kit-88-side-peek/spec.md): the shell's peek
// frame that slides, its header and the shared scrim, the top-right button beside it, and the peeks
// drawn in it. Headless Chrome against a real dashboard on a project of its own.
import { before, test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import module from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { kit, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { warmChrome } from './lib/chrome-warm.mjs';
import { peekPage, frameSeed, RECORD, drawerTransform, isOpen, atRest, isClosed } from './lib/dashboard-peek-fixture.mjs';
// kit-1958: a case that reads the app's .ts through node:module's stripTypeScriptTypes skips on Node 18 and 20,
// which lack it, as test/apps-data-later.test.mjs does; on 22 and later a missing one fails the case
const NO_STRIP = Number(process.versions.node.split('.')[0]) < 22 ? 'Node 18 and 20 have no node:module stripTypeScriptTypes to read the app\'s .ts with' : false;

// apps-tests (kit-997): the dashboard's code is the app's now (apps/dashboard), not one page. The three dashboard tests
// drive the dashboard the kit serves, unchanged. The shell-fixture case fills the fixture as dashboard-shell's port does
// (kit-988): the tokens and layout blocks from src/shared/layout/layout.css, the JS from lib-dist/shared/shell/shell.js
// with its exports dropped. The KEY_TIPS case reads KEY_TIPS from lib-dist/views/peeks/state.js and the labels from the
// app's .ts sources with their types stripped (node:module's stripTypeScriptTypes, and the blanks it leaves before a )
// or , dropped): peeks' props.ts, autonomy's module that holds openSensor from there on, and peek-kinds' modules.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP_SRC = path.join(ROOT, 'apps', 'dashboard', 'src');
const LIB = path.join(ROOT, 'apps', 'dashboard', 'lib-dist');
// with no lib-dist/, every test skips locally; under CI the file fails
const UNBUILT = fs.existsSync(LIB) ? false : 'build apps/dashboard first (npm run build)';
if (UNBUILT && process.env.CI) throw new Error(UNBUILT);
const test = (name, o, fn) => { if (typeof o === 'function') { fn = o; o = {}; } return nodeTest(name, UNBUILT ? { ...o, skip: UNBUILT } : o, fn); };
const stripped = (f) => module.stripTypeScriptTypes(fs.readFileSync(f, 'utf8')).replace(/ +(?=[),])/g, '');
const tsIn = (d) => (fs.existsSync(d) ? fs.readdirSync(d).filter((n) => n.endsWith('.ts') && !n.endsWith('.d.ts')).sort().map((n) => path.join(d, n)) : []);

const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
// this file can start among a chrome shard's first (run.mjs deals by test/timings.json): Chrome's cold first
// start on a fresh runner is paid here, not by its first test (lib/chrome-warm.mjs)
before(async () => { if (canDrive) console.log(`# Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`); });
const TX = (m) => { const v = /^matrix\(([^)]+)\)$/.exec(m); return v ? Number(v[1].split(',')[4]) : NaN; };

// The binder's half of dbTable rows (spec §2.5, AC6): on the shell fixture, filled as
// dashboard-shell.test.mjs fills it, a table bound with an onOpen that opens its row's record in the
// fixture's drawer opens it on a click and on Enter.
test('rows and cards: a dbTable row opens its record on the shell fixture', { skip: SKIP, timeout: 120000 }, async (t) => {
  const LAYOUT_CSS = fs.readFileSync(path.join(APP_SRC, 'shared', 'layout', 'layout.css'), 'utf8');
  const block = (name) => { const a = LAYOUT_CSS.indexOf(`/* ${name} start */`), b = LAYOUT_CSS.indexOf(`/* ${name} end */`); assert.ok(a >= 0 && b > a, name); return LAYOUT_CSS.slice(a, b + `/* ${name} end */`.length); };
  const filled = fs.readFileSync(new URL('./fixtures/dashboard-shell.html', import.meta.url), 'utf8')
    .replace('/* slot: devteam-ui tokens */', () => block('devteam-ui tokens'))
    .replace('/* slot: devteam-layout */', () => block('devteam-layout'))
    .replace('/* slot: devteam-shell-js */', () => fs.readFileSync(path.join(LIB, 'shared', 'shell', 'shell.js'), 'utf8').replace(/^export /gm, ''));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dbrows-'));
  const later = cleanup(t);
  later(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'dashboard-shell.html');
  fs.writeFileSync(file, filled);
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Page.navigate', { url: `file://${file}` });
  await until(() => p.ev('window.__ready === true').catch(() => false), 'the fixture drawn');
  await p.ev(`document.body.classList.remove('peek-open');
    bindDbTable(document.getElementById('table-card'), { onOpen: (i) => { document.querySelector('#drawer h2').textContent = ROWS[i][0]; document.body.classList.add('peek-open'); } }); void 0`);
  const peek = () => p.ev("[document.body.classList.contains('peek-open'), document.querySelector('#drawer h2').textContent]");
  await p.ev("document.querySelector('#table-card tr[data-row=\"1\"] td').click(); void 0");
  assert.deepEqual(await peek(), [true, 'kit-2'], 'a click on a row opens its record');
  await p.ev("document.body.classList.remove('peek-open'); void 0");
  assert.equal(await p.ev(`(() => { const tr = document.querySelector('#table-card tr[data-row="0"]'); tr.focus(); if (document.activeElement !== tr) return false;
    tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); return true; })()`), true, 'the row takes focus');
  assert.deepEqual(await peek(), [true, 'kit-10'], 'Enter on a focused row opens its record');
});

// Every label an opener draws has a tooltip (spec §2.2): the row labels the openers and ATTR pass, in
// the app's sources (props.ts, autonomy's and peek-kinds' modules, stripped), each in KEY_TIPS (peeks' state). A label with no
// entry would draw a key with no title, which the peek test above also catches on the fixture's peeks.
test('every opener label has a tip in KEY_TIPS', { skip: NO_STRIP }, async () => {
  const KEY_TIPS = (await import(pathToFileURL(path.join(LIB, 'views', 'peeks', 'state.js')).href)).peeksState.KEY_TIPS;
  // the sources the two cuts read: props.ts (ATTR_COMMON to the peeks block's comment), then autonomy's module that
  // holds openSensor, from there on, and peek-kinds' modules in path order but the one holding the Mermaid comment, which
  // goes last (to that comment), as the comment came after every peek kind in index.html: in path order files.ts, which
  // holds it, comes first, and the cut stopped there (kit-1007)
  const sensor = tsIn(path.join(APP_SRC, 'views', 'autonomy')).map(stripped).find((t) => t.includes('function openSensor('));
  const kinds = tsIn(path.join(APP_SRC, 'views', 'peek-kinds')).map(stripped);
  const html = [stripped(path.join(APP_SRC, 'views', 'peeks', 'props.ts')), sensor ? sensor.slice(sensor.indexOf('function openSensor(')) : '', ...kinds.filter((t) => !t.includes('// Mermaid fenced blocks')), ...kinds.filter((t) => t.includes('// Mermaid fenced blocks'))].join('\n');
  const cut = (from, to) => { const a = html.indexOf(from), b = html.indexOf(to, a); assert.ok(a >= 0 && b > a, `${from} … ${to}`); return html.slice(a, b); };
  const src = cut('const ATTR_COMMON = {', '// ---- peeks: one fetch per object') + cut('function openSensor(', '// Mermaid fenced blocks');
  const labels = new Set();
  // [label, value, tip] rows and attrRow(label, …); a value that is a string or array literal is a
  // learning figure's table row or chart group, not a key
  for (const m of src.matchAll(/(?:\[|attrRow\()\s*'([A-Z][^'\n]*)',(?!\s*['[])/g)) labels.add(m[1]);
  for (const m of src.matchAll(/label: \{([^}]*)\}/g)) for (const v of m[1].matchAll(/:\s*'([^']+)'/g)) labels.add(v[1]);
  for (const l of ['ID', 'How it changes', 'Created', 'Last changed', 'Record', 'Status', 'Under', 'Stage', 'Fix']) assert.ok(labels.has(l), `the scan finds ${l}`);
  assert.ok(labels.size > 60, `labels found: ${labels.size}`);
  assert.deepEqual([...labels].filter((l) => !KEY_TIPS[l]), [], 'labels with no tip');
});

test('the frame (part 1 of 2: the slide, the header, the scrim, a scrim click and Escape)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const { p, ids, size, soon, load } = await peekPage(t, { seed: frameSeed, name: 'frame' });
  const T = ids.ticket;
  await size(1440, 900);
  await load('#board');
  await soon(`!!document.querySelector('#board [data-ticket="${T}"]')`, 'the ticket on Board');
  const openPeek = async (hash) => {
    await p.ev(`location.hash = ${JSON.stringify(hash)}`);
    await soon(atRest, `${hash} open`);
  };
  const closePeek = async () => {
    await p.ev("document.getElementById('drawer-close').click()");
    await soon(isClosed, 'the peek closed');
  };

  await t.test('it slides in and out on the shell frame', async () => {
    await p.ev(RECORD);
    // opening: the running transition on transform, caught as it runs
    const run = await p.ev(`new Promise((resolve) => {
      const d = document.getElementById('drawer'), t0 = performance.now();
      location.hash = '#ticket/${T}';
      (function poll() {
        const a = d.getAnimations().find((x) => x.transitionProperty === 'transform');
        if (a) { const tm = a.effect.getTiming(); return resolve({ duration: tm.duration, easing: tm.easing, kf: a.effect.getKeyframes().map((k) => k.easing) }); }
        if (performance.now() - t0 > 5000) return resolve(null);
        requestAnimationFrame(poll);
      })();
    })`);
    const closed = await p.ev('window.__closed');
    assert.ok(closed, 'peek-open was added');
    assert.equal(closed.hidden, false, 'the drawer was unhidden before peek-open');
    assert.ok(TX(closed.transform) >= closed.width, `closed, the drawer sits off-screen: ${closed.transform} (width ${closed.width})`);
    assert.ok(run, 'a transform transition runs on the drawer');
    assert.equal(run.duration, 280, '--dur');
    assert.equal(run.easing, 'cubic-bezier(0.32, 0.72, 0, 1)', '--ease');
    await soon("window.__tr.some((x) => x.type === 'transitionend')", 'the slide in ended');
    assert.equal(await p.ev(drawerTransform), 'none', 'open: no transform');
    assert.ok(await p.ev(isOpen));
    // closing: the reverse slide runs while the drawer is still shown; hidden only after it ends
    await p.ev('window.__tr.length = 0');
    await p.ev("document.getElementById('drawer-close').click()");
    await soon("window.__tr.some((x) => x.type === 'transitionrun')", 'the slide out runs');
    const runOut = await p.ev("window.__tr.find((x) => x.type === 'transitionrun')");
    assert.equal(runOut.hidden, false, 'the drawer is shown while it slides out');
    assert.equal(runOut.scrim, false, 'and the scrim');
    await soon("window.__tr.some((x) => x.type === 'transitionend')", 'the slide out ended');
    await soon(isClosed, 'hidden once the slide ends');
    assert.equal(await p.ev("document.getElementById('scrim').hidden"), true);
  });

  await t.test('a closing peek lets clicks through', async () => {
    await openPeek(`#ticket/${T}`);
    // close, and in the same task (the slide out just begun, the drawer still shown) ask what is under a point on it
    const m = await p.ev(`(() => {
      const d = document.getElementById('drawer'), r = d.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const before = !!document.elementFromPoint(x, y)?.closest('#drawer');
      document.getElementById('drawer-close').click();
      const e = document.elementFromPoint(x, y);
      return { before, hidden: d.hidden, open: document.body.classList.contains('peek-open'), inDrawer: !!e?.closest('#drawer'), seen: getComputedStyle(d).visibility };
    })()`);
    assert.ok(m.before, 'open: the point is on the drawer');
    assert.equal(m.hidden, false, 'still shown, sliding out');
    assert.equal(m.seen, 'visible', 'still visible');
    assert.equal(m.open, false);
    assert.equal(m.inDrawer, false, 'a click there reaches the page, not the drawer');
    await soon(isClosed, 'closed');
  });

  await t.test('reopen during close stays open', async () => {
    await openPeek(`#ticket/${T}`);
    await p.ev(`document.getElementById('drawer-close').click(); setTimeout(() => { location.hash = '#ticket/${T}'; }, 100); void 0`);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await p.ev("document.getElementById('drawer').hidden"), false, 'the pending hide was cancelled');
    assert.equal(await p.ev(drawerTransform), 'none', 'the drawer ends open');
    assert.ok(await p.ev("document.body.classList.contains('peek-open')"));
    await closePeek();
  });

  await t.test('a redraw does not re-slide', async () => {
    await openPeek(`#ticket/${T}`);
    await p.ev(RECORD);
    await p.ev("window.__drop = 0; window.__mo = new MutationObserver(() => { if (!document.body.classList.contains('peek-open')) window.__drop++; }); window.__mo.observe(document.body, { attributes: true, attributeFilter: ['class'] }); void 0");
    await p.ev('refreshDrawer(); LAST_HTML = ""; redraw(); void 0');
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(await p.ev('window.__drop'), 0, 'peek-open stays set throughout');
    assert.equal(await p.ev("window.__tr.filter((x) => x.type === 'transitionrun').length"), 0, 'no slide ran');
    assert.equal(await p.ev(drawerTransform), 'none');
    await p.ev('window.__mo.disconnect(); void 0');
    await closePeek();
  });

  await t.test('reduced motion: nothing slides, and close hides at once', async () => {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    try {
      await openPeek(`#ticket/${T}`);
      const durs = await p.ev("getComputedStyle(document.getElementById('drawer')).transitionDuration");
      assert.ok(durs.split(',').every((x) => x.trim() === '0s'), `no transition: ${durs}`);
      const hidden = await p.ev("new Promise((resolve) => { document.getElementById('drawer-close').click(); setTimeout(() => resolve([document.getElementById('drawer').hidden, document.getElementById('scrim').hidden]), 0); })");
      assert.deepEqual(hidden, [true, true], 'hidden within one task');
    } finally {
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    }
  });

  await t.test('the header and the page bar are level; the × is --panel-pad in', async () => {
    await openPeek(`#ticket/${T}`);
    const m = await p.ev(`(() => {
      const cs = getComputedStyle(document.documentElement);
      const head = document.querySelector('#drawer .drawer-head').getBoundingClientRect(), bar = document.querySelector('.pagebar').getBoundingClientRect(), x = document.getElementById('drawer-close').getBoundingClientRect();
      return { barH: parseFloat(cs.getPropertyValue('--bar-h')), pad: parseFloat(cs.getPropertyValue('--panel-pad')), headH: head.height, headBottom: head.bottom, headRight: head.right, barHeight: bar.height, barBottom: bar.bottom, xRight: x.right,
        inHead: !!document.querySelector('#drawer .drawer-head #drawer-bar-title') && !!document.querySelector('#drawer .drawer-head .end #drawer-close'), body: document.getElementById('drawer-body').classList.contains('drawer-body'), old: !!document.querySelector('.drawer-bar') };
    })()`);
    assert.ok(m.inHead, 'the title and the × are in .drawer-head, the × in .end');
    assert.ok(m.body, '#drawer-body is .drawer-body');
    assert.equal(m.old, false, 'no .drawer-bar');
    assert.equal(m.headH, m.barH, '.drawer-head is --bar-h tall');
    assert.equal(m.barHeight, m.barH, '.pagebar is --bar-h tall');
    assert.ok(Math.abs(m.headBottom - m.barBottom) <= 1, `bottoms level: ${m.headBottom} vs ${m.barBottom}`);
    assert.ok(Math.abs(m.headRight - m.pad - m.xRight) <= 1, `the × ends --panel-pad from the header's right: ${m.xRight} vs ${m.headRight} - ${m.pad}`);
    await closePeek();
  });

  await t.test('a long title stays on one line in the header', async () => {
    await openPeek(`#q/${ids.long}`);
    const m = await p.ev(`(() => {
      const cs = getComputedStyle(document.documentElement), head = document.querySelector('#drawer .drawer-head'), dt = head.querySelector('.dtitle');
      const c = getComputedStyle(dt), one = document.createElement('span');
      one.textContent = 'x'; dt.appendChild(one); const lineH = one.getBoundingClientRect().height; one.remove();
      return { barH: parseFloat(cs.getPropertyValue('--bar-h')), headH: head.getBoundingClientRect().height, h: dt.getBoundingClientRect().height, lineH, ws: c.whiteSpace, to: c.textOverflow, ov: c.overflow, title: dt.getAttribute('title'), text: dt.textContent, cut: dt.scrollWidth > dt.clientWidth };
    })()`);
    assert.equal(m.headH, m.barH, 'the header stays --bar-h');
    assert.ok(m.h < 2 * m.lineH, `one line: ${m.h} (a line of text is ${m.lineH})`);
    assert.ok(m.cut, 'too long for the header: cut with an ellipsis');
    assert.equal(m.ws, 'nowrap');
    assert.equal(m.to, 'ellipsis');
    assert.equal(m.ov, 'hidden');
    assert.equal(m.title, m.text, 'its full text as its title');
    assert.ok(m.text.startsWith('Should the checkout keep the card form'));
    await closePeek();
  });

  await t.test('the header names the kind: its icon, then its type chip', async () => {
    const hashes = { ticket: `#ticket/${T}`, goal: `#goal/${ids.goal}`, feature: '#feature/pay', story: '#story/PAY-S1', release: '#release/v0.2.0', wave: '#wave/pay/wave-1', milestone: `#milestone/${ids.goal}/M1`,
      act: '#act/a-none', decision: '#decision/d-none', retro: '#retro/r-none', lesson: '#lesson/k-none', problem: '#problem/p-none', thread: '#thread/m-none', planner: '#planner/pay',
      q: `#q/${ids.long}`, file: '#file?path=docs%2Fdevteam%2FREADME.md', sensor: '#sensor/none', observation: '#observation/o-none', signal: '#signal/none', learning: '#learning/l-none', lib: '#lib/artifact%3Aframe-mock', class: '#class/new-feature', recurring: '#recurring/none', builtin: '#builtin/none', chore: '#chore/none' };
    const kinds = await p.ev('Object.keys(TYPE_META)');
    assert.deepEqual([...kinds].sort(), Object.keys(hashes).sort(), 'every TYPE_META kind has a hash here');
    for (const k of kinds) {
      await p.ev("location.hash = '#board'");
      await soon("!document.body.classList.contains('peek-open')", 'back on Board');
      await p.ev(`location.hash = ${JSON.stringify(hashes[k])}`);
      await soon(`!document.getElementById('drawer').hidden && DRAWER.kind === ${JSON.stringify(k)} && !!document.querySelector('#drawer-bar-title .dtype')`, `the ${k} peek`);
      const m = await p.ev(`(() => { const i = document.querySelector('#drawer-bar-title .dtype i'), b = document.querySelector('#drawer-bar-title .dtype .badge');
        return { cls: i?.className, label: b?.textContent, before: !!(i && b && (i.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)), meta: TYPE_META[${JSON.stringify(k)}] }; })()`);
      assert.ok(m.cls?.split(' ').includes(`icon-${m.meta[0]}`), `${k}: icon-${m.meta[0]} (${m.cls})`);
      assert.equal(m.label, m.meta[1], `${k}: its type chip`);
      assert.ok(m.before, `${k}: the icon precedes the chip`);
    }
    await p.ev("location.hash = '#board'");
    await soon(isClosed, 'closed');
  });

  await t.test('the scrim is the block\'s backdrop', async () => {
    await openPeek(`#ticket/${T}`);
    const s = await p.ev("(() => { const c = getComputedStyle(document.getElementById('scrim')); return { bg: c.backgroundColor, bf: c.backdropFilter, op: c.opacity }; })()");
    assert.equal(s.bg, 'rgba(0, 0, 0, 0.7)');
    assert.equal(s.bf, 'blur(4px)');
    await soon("getComputedStyle(document.getElementById('scrim')).opacity === '1'", 'the scrim shown');
    await closePeek();
  });

  await t.test('inner regions not yet ported read as on their pages', async () => {
    const PROPS = ['background-color', 'font-size', 'padding', 'border-radius'];
    const style = (sel) => p.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const c = getComputedStyle(e); return Object.fromEntries(${JSON.stringify(PROPS)}.map((k) => [k, c.getPropertyValue(k)])); })()`);
    await p.ev("location.hash = '#board'");
    const pillSel = `[data-ticket="${T}"] .pill`;
    await soon(`!!document.querySelector('#board ${pillSel}')`, 'a pill on Board');
    const boardPill = await style(`#board ${pillSel}`);
    await p.ev("location.hash = '#goals'");
    const card = `#goals-list [data-subject="goal:${ids.goal}"]`;
    await soon(`!!document.querySelector('${card} ol.steps li.now')`, 'the goal card\'s steps');
    const cardStep = await style(`${card} ol.steps li.now`);
    const cardStep0 = await style(`${card} ol.steps li`);
    await openPeek(`#goal/${ids.goal}`);
    await soon(`!!document.querySelector('#drawer-body ${pillSel}') && !!document.querySelector('#drawer-body ol.steps li.now')`, 'the goal peek\'s progress and steps');
    assert.deepEqual(await style(`#drawer-body ${pillSel}`), boardPill, 'a ticket pill in the peek is styled as on Board');
    assert.deepEqual(await style('#drawer-body ol.steps li.now'), cardStep, 'the current step as on the goal card');
    assert.deepEqual(await style('#drawer-body ol.steps li'), cardStep0, 'the first step as on the goal card');
    // the step bar is the shell's goalSteps on the card and in the peek alike (kit-90): not fenced
    assert.ok(await p.ev("!document.querySelector('#drawer-body ol.steps').closest('.no-shell')"), 'the stepper is the shell\'s, not fenced');
    assert.ok(await p.ev(`!!document.querySelector('#drawer-body ${pillSel}').closest('.no-shell')`), 'the progress block is fenced');
    await closePeek();
  });

  await t.test('a scrim click and Escape close the peek: it slides out, then hides', async () => {
    for (const how of ['scrim', 'Escape']) {
      await openPeek(`#ticket/${T}`);
      await p.ev(RECORD);
      if (how === 'scrim') {
        assert.equal(await p.ev("(() => { const e = document.elementFromPoint(6, 450); return e && e.id; })()"), 'scrim', 'the scrim takes the click');
        await p.clickAt(6, 450);
      } else await p.key('Escape');
      await soon('!!window.__out', `${how}: peek-open removed`);
      const out = await p.ev('window.__out');
      assert.equal(out.sliding, true, `${how}: the slide out begins as peek-open goes`);
      assert.equal(out.hidden, false, `${how}: shown while it slides out`);
      assert.equal(out.scrim, false, `${how}: and the scrim`);
      await soon("window.__tr.some((x) => x.type === 'transitionrun')", `${how}: the slide out runs`);
      assert.equal(await p.ev("window.__tr.find((x) => x.type === 'transitionrun').hidden"), false, `${how}: still shown when its transitionrun arrives`);
      await soon("window.__tr.some((x) => x.type === 'transitionend')", `${how}: the slide out ended`);
      await soon('window.__endHidden !== null', `${how}: the slide out's own end heard`);
      assert.equal(await p.ev('window.__endHidden'), true, `${how}: hidden by the slide's own end`);
      await soon(isClosed, `${how}: hidden once the slide ends`);
    }
  });
});
