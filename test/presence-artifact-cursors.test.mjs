// Cursors inside an artifact open in the viewer (kit-637; presence@1 §6, §10): the lens's pointer said to the others
// as a move with the stage's artifact as its art, at most 15 a second, a leave of the frame the viewer's own; others on
// the same artifact and version drawn in the stage's own layer, each placed by the lens's place. A real dashboard and
// its relay, a landed artifact in its frame, people beside it as relay clients, a real mouse; the artifact's own
// script answers { ask } probes, since an opaque-origin frame is out of the test's reach.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write, dashboardOnFreePort, threadsFixture } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { openPresence } from './lib/presence-fake.mjs';

const SKIPPED = 'needs Chrome and a Node with WebSocket';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  let err = null;
  for (;;) {
    let v;
    try { v = await fn(); err = null; } catch (e) { v = false; err = e; }
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}${err ? `; last: ${err.message}` : ''}`);
    await sleep(25);
  }
}

// The artifact's own script: it keeps every lens message the frame hears (type and anchors), and answers
// { ask, seq } with parent.postMessage({ own: 1, ask, seq, ... }):
//   heard          -> { heard }, the lens messages heard so far ({ type, anchors })
//   rect { sel }   -> { rect }, the element's getBoundingClientRect rounded
//   move { n }     -> { frames: n }, once #mover has moved 1 px a frame for n frames
//   flood { n }    -> { sent: n }, after n pointer messages to the parent, x = i / 100 over #box: one every 10 ms, the
//                     last two in one task (so the last always comes inside the gap the one before it opened)
const OWN_SCRIPT = [
  '(function () {',
  '  var heard = [];',
  '  var say = function (d, o) { var m = { own: 1, ask: d.ask, seq: d.seq }; for (var k in o) m[k] = o[k]; parent.postMessage(m, "*"); };',
  '  var round = function (r) { return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };',
  '  addEventListener("message", function (e) {',
  '    var d = e.data;',
  '    if (d && d.lens === 1) heard.push({ type: d.type, anchors: d.anchors === undefined ? null : d.anchors });',
  '    if (!d || typeof d.ask !== "string") return;',
  '    if (d.ask === "heard") say(d, { heard: heard });',
  '    else if (d.ask === "rect") { var el = document.querySelector(d.sel); say(d, { rect: el ? round(el.getBoundingClientRect()) : null }); }',
  '    else if (d.ask === "move") {',
  '      var mover = document.getElementById("mover"), left = parseFloat(mover.style.left) || 0, done = 0, n = d.n;',
  '      var step = function () { if (done >= n) { say(d, { frames: n }); return; } left += 1; mover.style.left = left + "px"; done++; requestAnimationFrame(step); };',
  '      requestAnimationFrame(step);',
  '    }',
  '    else if (d.ask === "flood") {',
  '      var i = 0, post = function () { i++; parent.postMessage({ lens: 1, type: "pointer", k: "#box", x: i / 100, y: 0.5 }, "*"); };',
  '      var tick = function () { post(); if (i < d.n - 1) return void setTimeout(tick, 10); post(); say(d, { sent: i }); };',
  '      tick();',
  '    }',
  '  });',
  '})();',
].join('\n');
const at = (x, y, w, h) => `position:absolute;margin:0;left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
const MOCK = {
  'artifact.json': JSON.stringify({ v: 1, title: 'Cursor mock', summary: 'A page to point at, with others beside', by: 'supervisor', for: [] }),
  'index.html': '<!doctype html><html><head><title>Cursor mock</title><style>body { margin: 0; height: 500px }</style><script>' + OWN_SCRIPT + '</script></head><body>'
    + `<div id="box" style="${at(100, 100, 200, 100)}"></div>`
    + `<div id="mover" style="${at(100, 300, 50, 20)}"></div>`
    + '</body></html>',
};

// An artifact landed on main in a threads fixture, as a merged PR puts it there: its tree id.
function landArtifact(F, slug, files) {
  const dir = path.join(F.old, 'docs/devteam/project/artifacts', slug);
  for (const [rel, text] of Object.entries(files)) write(path.join(dir, rel), text);
  F.g(['add', '-A', dir], F.old);
  F.g(['commit', '-qm', `artifact: ${slug}`], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  return F.g(['rev-parse', `HEAD:docs/devteam/project/artifacts/${slug}`], F.old).trim();
}

// one project, one dashboard (and its relay), one Chrome, for the file
let fixture = null;
before(async () => {
  if (!canDrive) return;
  const F = threadsFixture(`presence-art-cursors-${process.pid}`);
  const tree = landArtifact(F, 'cursor-mock', MOCK);
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({}));
  const chrome = await openChrome();
  fixture = { F, tree, dash, port, chrome };
}, { timeout: 240000 });
after(async () => {
  if (!fixture) return;
  await fixture.chrome.close();
  await fixture.dash.stop();
  fixture.F.done();
});

const NONE = { page: null, tab: null, peek: null, art: null, thread: null };
// A person beside the page: a relay client with a person header, here at `where`, answering every ping.
async function person(t, { id, name }, where) {
  const c = await openPresence(`http://127.0.0.1:${fixture.port}`, { headers: { 'x-devteam-person': `${id};name=${encodeURIComponent(name)}` } });
  assert.equal(c.status, 101, `${name} connected to the relay`);
  c.say = (a) => c.send({ t: 'here', at: { ...NONE, ...a }, visible: true });
  c.say(where);
  let answered = 0;
  const pong = setInterval(() => { const n = c.messages.filter((m) => m.t === 'ping').length; for (; answered < n; answered++) c.send({ t: 'pong' }); }, 250);
  pong.unref();
  t.after(() => { clearInterval(pong); c.close(); });
  await c.next((m) => m.t === 'people', 5000);
  return c;
}
const moves = (c, from = 0) => c.messages.slice(from).filter((m) => m.t === 'move');
// the viewer on the artifact at `ver` (a head's version: main, tree/<id>), its lens ready, here on the relay
async function viewer(t, ver) {
  const p = await fixture.chrome.newPage();
  t.after(async () => { try { await p.send('Page.navigate', { url: 'about:blank' }); } catch {} p.close(); });
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // what the frame posts to this page: the artifact's own answers
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__own = []; addEventListener('message', (e) => { if (e.data && e.data.own === 1) window.__own.push(e.data); });" });
  await p.send('Page.navigate', { url: `http://127.0.0.1:${fixture.port}/#library?p=${encodeURIComponent(`artifact/${ver}/cursor-mock`)}` });
  await until(() => p.ev("typeof TS === 'object' && TS.ready && TS.kind === 'artifact' && !document.getElementById('artifact-view').hidden"), 'the viewer open, its lens ready', 60000);
  await until(() => p.ev('presence.live()'), 'the page on the relay', 30000);
  let asked = 0;
  const own = async (q) => {
    const n = ++asked;
    await p.ev(`(document.getElementById('av-frame').contentWindow.postMessage(${JSON.stringify({ ...q, seq: n })}, '*'), true)`);
    return until(() => p.ev(`window.__own.find((m) => m.ask === ${JSON.stringify(q.ask)} && m.seq === ${n}) || null`), `the frame's answer to ${q.ask}`);
  };
  // the frame's box on the page, and its layer's
  const frame = () => p.ev("(() => { const r = document.getElementById('av-frame').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()");
  return { p, own, frame };
}
// the cursors drawn in the stage's layers (under #av-stage), and in the page's own layer: each name and tip, in the
// page's coordinates
const CURSORS = (sel) => `[...document.querySelectorAll(${JSON.stringify(`${sel} [data-cursor]`)})].map((e) => { const m = new DOMMatrix(e.style.transform), l = e.parentElement.getBoundingClientRect(); return { name: e.textContent.trim(), x: l.left + m.e, y: l.top + m.f }; })`;
const near = (a, b) => Math.abs(a - b) <= 1.5;

test('presence A24: in the viewer, the lens\'s pointer is a move with the art at its version; a person on the same artifact and version is placed by the lens, in the stage\'s own layer; on another version, nothing', { skip: canDrive ? false : SKIPPED, timeout: 240000 }, async (t) => {
  const { tree } = fixture;
  const ART = `cursor-mock@tree/${tree}`;
  const ann = await person(t, { id: 'ann', name: 'Ann Lee' }, { page: 'library', art: ART });
  const bo = await person(t, { id: 'bo', name: 'Bo Park' }, { page: 'library', art: 'cursor-mock@main' });
  const { p, own, frame } = await viewer(t, `tree/${tree}`);
  const f = await frame();
  const fromA = ann.messages.length, fromB = bo.messages.length;
  // A24a: a real mouse over #box (200x100 at 100,100 in the frame): the lens's pointer, said as this page's move
  await until(async () => { await p.move(f.x + 150, f.y + 125); return [...moves(ann, fromA), ...moves(bo, fromB)].some((m) => m.a); }, 'the pointer said as a move', 15000);
  // A24e: both beside it move on #box; Bo, on another version, hears none of the owner's moves and is never drawn
  ann.send({ t: 'move', a: { k: '#box', x: 0.5, y: 0.5 } });
  bo.send({ t: 'move', a: { k: '#box', x: 0.5, y: 0.5 } });
  await sleep(600);
  assert.deepEqual(moves(bo, fromB), [], 'nothing said to the person on another version');
  assert.equal((await p.ev(CURSORS('#av-stage'))).some((c) => c.name === 'Bo'), false, 'the person on another version: not drawn');
  // A24a: Ann, on this version, heard the lens's selector and fraction from the owner, its art at its version
  const m = moves(ann, fromA).find((x) => x.a);
  assert.equal(m.id, 'owner');
  assert.deepEqual(m.a, { k: '#box', x: 0.25, y: 0.25 }, "the lens's selector and fraction, as the move");
  const owner = ann.messages.filter((x) => x.t === 'people').at(-1).people.find((x) => x.id === 'owner');
  assert.deepEqual(owner.conns.map((c) => c.at.art), [ART], 'the art at its version (tree/<id>)');
  // A24b, A24c: Ann's cursor in the stage's own layer, at the lens's rect for #box, never looked up in this document
  await p.ev("(() => { window.__looked = []; for (const P of [Document.prototype, Element.prototype]) for (const n of ['querySelector', 'querySelectorAll', 'matches', 'closest']) { const q = P[n]; P[n] = function (s) { if (/#box|#mover/.test(String(s))) window.__looked.push(s); return q.call(this, s); }; } })()");
  ann.send({ t: 'move', a: { k: '#box', x: 0.5, y: 0.5 } });
  const want = { x: f.x + 100 + 0.5 * 200, y: f.y + 100 + 0.5 * 100 };
  await until(async () => { const c = await p.ev(CURSORS('#av-stage')); return c.length === 1 && c[0].name === 'Ann' && near(c[0].x, want.x) && near(c[0].y, want.y); }, `Ann drawn at ${JSON.stringify(want)} in the stage's layer`, 8000);
  assert.deepEqual(await p.ev(CURSORS('.pres-layer')), [], "none in the page's own layer");
  const placed = (await own({ ask: 'heard' })).heard.filter((x) => x.type === 'place');
  assert.deepEqual(placed.at(-1).anchors.map((x) => x.k), ['#box'], 'the lens asked to place her anchor');
  const annConn = placed.at(-1).anchors[0].id;
  assert.equal(typeof annConn, 'string');
  assert.deepEqual(await p.ev('window.__looked'), [], "her selector never looked up in the dashboard's document");
  // A24b: with the frame offset in the stage, she lands on the lens's rect shifted by the frame's place in the layer
  await p.ev("(document.getElementById('av-frame').style.translate = '40px 30px', true)");
  const fo = await frame();
  ann.send({ t: 'move', a: { k: '#box', x: 0.25, y: 0.75 } });
  const wantO = { x: fo.x + 100 + 0.25 * 200, y: fo.y + 100 + 0.75 * 100 };
  await until(async () => { const c = await p.ev(CURSORS('#av-stage')); return c.length === 1 && near(c[0].x, wantO.x) && near(c[0].y, wantO.y); }, `Ann drawn at ${JSON.stringify(wantO)} with the frame offset in the stage`, 8000);
  await p.ev("(document.getElementById('av-frame').style.translate = '', true)");
  // A24d: she follows her element as the frame's own script moves it
  ann.send({ t: 'move', a: { k: '#mover', x: 0.5, y: 0.5 } });
  await own({ ask: 'move', n: 40 });
  const r = (await own({ ask: 'rect', sel: '#mover' })).rect;
  await until(async () => { const c = await p.ev(CURSORS('#av-stage')); return c.length === 1 && near(c[0].x, f.x + r.x + 25) && near(c[0].y, f.y + r.y + 10); }, `Ann follows #mover to ${JSON.stringify(r)}`, 8000);
  // A24g: a page that floods pointer (100 in about 1 s): at most 15 a second said, the last word kept
  const fromF = ann.messages.length, t0 = Date.now();
  await own({ ask: 'flood', n: 100 });
  const t1 = Date.now();
  await sleep(500);
  const said = moves(ann, fromF).length, secs = (t1 - t0 + 67) / 1000;
  assert.ok(said <= 15 * secs + 2, `${said} moves in ${secs.toFixed(3)} s is more than 15 a second (+2)`);
  await until(() => moves(ann, fromF).at(-1)?.a?.x === 1, "the flood's last pointer said", 5000);
  // A24h: the viewer's own mouseleave on the frame is a leave: null
  const fromL = ann.messages.length;
  await p.ev("document.getElementById('av-frame').dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }))");
  await until(() => moves(ann, fromL).some((x) => x.a === null), "the viewer's mouseleave on the frame said as null", 5000);
  // heard from the viewer's frame only: a pointer from another window (this page's own) is not said; the frame's, after it, is
  // (each 150 ms past the gate's 67, so the gate can't fold one into the next)
  const fromW = ann.messages.length;
  await sleep(150);
  await p.ev("(window.postMessage({ lens: 1, type: 'pointer', k: '#box', x: 0.9, y: 0.9 }, '*'), true)");
  await sleep(150);
  await own({ ask: 'flood', n: 2 });
  await until(() => moves(ann, fromW).at(-1)?.a?.x === 0.02, "the frame's pointer said", 5000);
  assert.deepEqual(moves(ann, fromW).filter((x) => x.a && x.a.x === 0.9), [], 'a pointer from another window: not said');
  // A24i: at phone width: a real mouse over the frame says no position, and Ann's move draws nothing here
  await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  await until(() => p.ev("matchMedia('(max-width: 700px)').matches"), 'at 390 px', 5000);
  const g = await frame();
  const fromN = ann.messages.length;
  for (const [dx, dy] of [[150, 125], [160, 130], [170, 135]]) { await p.move(g.x + dx, g.y + dy); await sleep(150); }
  ann.send({ t: 'move', a: { k: '#box', x: 0.5, y: 0.5 } });
  await sleep(600);
  assert.deepEqual(moves(ann, fromN).filter((x) => x.a), [], 'at phone width, no position said');
  assert.deepEqual(await p.ev(CURSORS('#av-stage')), [], 'and no cursor drawn');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // A24f: Ann goes to another version: her cursor goes, and the lens is told to place nobody; only Ann was ever asked about
  ann.say({ page: 'library', art: 'cursor-mock@main' });
  await until(async () => (await p.ev(CURSORS('#av-stage'))).length === 0, 'Ann on another version: gone', 8000);
  await until(async () => { const h = (await own({ ask: 'heard' })).heard.filter((x) => x.type === 'place'); return h.length && h.at(-1).anchors.length === 0; }, 'the lens told to place nobody', 8000);
  const asked = (await own({ ask: 'heard' })).heard.filter((x) => x.type === 'place').flatMap((x) => x.anchors);
  assert.deepEqual([...new Set(asked.map((x) => x.id))], [annConn], 'only Ann was ever asked about');
});

test('presence A25: with a person\'s cursor moving in the viewer, a Shift+click still pins what the lens says is there', { skip: canDrive ? false : SKIPPED, timeout: 240000 }, async (t) => {
  const ann = await person(t, { id: 'ann', name: 'Ann Lee' }, { page: 'library', art: 'cursor-mock@main' });
  const { p, frame } = await viewer(t, 'main');
  const f = await frame();
  // Ann moving over #box all the while, her cursor drawn there
  let i = 0;
  const wiggle = setInterval(() => { i++; ann.send({ t: 'move', a: { k: '#box', x: 0.4 + (i % 10) / 100, y: 0.5 } }); }, 70);
  t.after(() => clearInterval(wiggle));
  await until(async () => (await p.ev(CURSORS('#av-stage'))).length === 1, "Ann's cursor drawn", 8000);
  // the owner's Shift+click right where her cursor is: the lens's anchor there starts the thread
  const x = f.x + 100 + 0.45 * 200, y = f.y + 150;
  await p.hold('Shift', true);
  await until(() => p.ev("!document.getElementById('av-over').hidden"), 'the overlay raised', 5000);
  await p.ev('TS.waitMs = 2000');
  await p.clickAt(x, y, 8);
  await p.hold('Shift', false);
  await until(() => p.ev("TL.draft && TL.draft.subject && TL.draft.subject.anchor && TL.draft.subject.anchor.selector === '#box'"), 'a thread about to start on #box', 8000);
  assert.equal(await p.ev("document.getElementById('tl-card').hidden"), false, 'its card open');
  assert.equal(await p.ev("[...document.querySelectorAll('#av-stage [data-cursor]')].every((e) => getComputedStyle(e.parentElement).pointerEvents === 'none')"), true, 'the layer never takes the pointer');
});
