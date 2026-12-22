// Pins per page (kit-142): inside an artifact, a note's pin shows only on the page or view it was placed
// on. The artifact lens reports each move of its page (nav: a #hash, pushState, replaceState, popstate, or
// its 500 ms check), counts a match it finds but that isn't shown as not found, and takes a go order to a
// #hash; the viewer keeps the page's hash (TS.hash), records it in a note placed on empty page, compares it
// for such notes only, and counts each move for the close. The lens is checked in vm against a stand-in
// page (C4 to C7), the kit's subject rules against today's and earlier releases (C8), the guidance (C9),
// and the viewer in headless Chrome against a real dashboard on the shared harness
// (fixtures/artifact-viewer/harness.mjs), with this ticket's own artifact `pages` landed beside its
// (C1 to C4), skipped where Chrome can't be driven, as the kit's other Chrome tests are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { kit, threadsFixture } from './lib/kit.mjs';
import { canDrive, cleanup } from './lib/chrome.mjs';
import { harness, J, FRAMES, VIEWER_UP } from './fixtures/artifact-viewer/harness.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(kit, '..', '..');
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
const LENS = /const ARTIFACT_LENS = String\.raw`([^`]*)`;/.exec(SRC)[1];
const ANCESTOR = 'http://127.0.0.1:4321';

// --- the lens in vm ---------------------------------------------------------------------------------
// A stand-in element: a box, whether it is shown (checkVisibility, or for a browser without it, client
// rects and the computed visibility), and the calls it got.
function el(tag, { text = '', rect = { x: 10, y: 10, w: 100, h: 20 }, display = true, visibility = 'visible', noCheck = false } = {}) {
  const e = {
    nodeType: 1, localName: tag, textContent: text, scrolled: 0, _vis: visibility,
    getBoundingClientRect: () => ({ left: rect.x, top: rect.y, width: rect.w, height: rect.h }),
    getClientRects: () => (display ? [rect] : []),
    scrollIntoView() { this.scrolled += 1; },
  };
  // (an older browser knows the option as checkVisibilityCSS only: task-1 T1-3)
  if (!noCheck) e.checkVisibility = (o) => display && !(o && (o.visibilityProperty || o.checkVisibilityCSS) && /^(hidden|collapse)$/.test(visibility));
  return e;
}
// The lens's script, run against a stand-in window: a location and a history it moves (pushState and
// replaceState take a path or a #hash), its listeners, its intervals and animation frames run when the test
// says, and what it posts to its parent. by: { '#sel': element } for querySelector, tags: { tag: [elements] }.
function lens({ pathname = '/artifact/main/viewer-mock/index.html', hash = '', by = {}, tags = {}, history = true } = {}) {
  const listeners = {};
  const posted = [];
  const frames = [];
  const intervals = [];
  const parent = { postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))) };
  const location = { pathname, hash, ancestorOrigins: [ANCESTOR] };
  const moveTo = (url) => {
    if (url === undefined || url === null) return;
    const u = String(url), i = u.indexOf('#');
    const p = i === -1 ? u : u.slice(0, i);
    if (p) location.pathname = p;
    location.hash = i === -1 || i === u.length - 1 ? '' : u.slice(i);
  };
  // a real History's methods throw when called on anything but it (task-1 T1-1: the lens's wrapper keeps this)
  const hist = { pushState(s, t, u) { if (this !== hist) throw new TypeError('Illegal invocation'); moveTo(u); }, replaceState(s, t, u) { if (this !== hist) throw new TypeError('Illegal invocation'); moveTo(u); } };
  const doc = { title: 'A mock', documentElement: {}, body: {}, activeElement: null, elementFromPoint: () => null, querySelectorAll: (s) => (by[s] ? [by[s]] : []), querySelector: (s) => by[s] ?? null, getElementsByTagName: (t) => tags[t] ?? [], getElementById: () => null };
  const win = {
    document: doc, parent, location, innerWidth: 800, innerHeight: 600,
    addEventListener: (type, f) => { (listeners[type] ??= []).push(f); },
    setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, setTimeout: () => 0, clearTimeout: () => {},
    requestAnimationFrame: (f) => { frames.push(f); return frames.length; },
    getComputedStyle: (e) => ({ visibility: e._vis ?? 'visible', overflowX: '', overflowY: '' }),
    MutationObserver: class { observe() {} }, TextEncoder, CSS: { escape: (s) => s },
  };
  if (history) win.history = hist;
  win.window = win;
  vm.runInNewContext(LENS, win);
  const fire = (type, ev = {}) => { for (const f of listeners[type] ?? []) f({ type, ...ev }); };
  const hear = (m) => fire('message', { data: { lens: 1, ...m }, source: parent, isTrusted: true, origin: ANCESTOR });
  // every animation frame asked for so far, and those they ask for, once
  const frame = () => { const now = frames.splice(0); for (const f of now) f(0); };
  const tick = (ms) => { for (const i of intervals) if (i.ms === ms) i.f(); };
  const navs = () => posted.filter((m) => m.type === 'nav').map(({ path: p, hash: h }) => ({ path: p, hash: h }));
  return { win, location, posted, hear, fire, frame, tick, navs, hist };
}
const P = '/artifact/main/viewer-mock/';

test('C4: the lens tells each move of its page as nav {path, hash}, once a frame, and nothing when nothing moved', () => {
  const L = lens();
  L.hear({ type: 'hello' });
  assert.equal(L.posted[0].type, 'ready');
  // a hash move
  L.location.hash = '#tab2';
  L.fire('hashchange');
  L.frame();
  assert.deepEqual(L.navs(), [{ path: `${P}index.html`, hash: '#tab2' }], 'nav after hashchange');
  // the same event again, nothing moved: nothing
  L.fire('hashchange');
  L.frame();
  assert.equal(L.navs().length, 1, 'no nav when neither path nor hash changed');
  // popstate (a back in the page's own history)
  L.location.hash = '';
  L.fire('popstate');
  L.frame();
  assert.deepEqual(L.navs()[1], { path: `${P}index.html`, hash: '' }, 'nav after popstate');
  // pushState and replaceState, through the page's own history object
  L.win.history.pushState({}, '', `${P}other.html`);
  L.frame();
  assert.deepEqual(L.navs()[2], { path: `${P}other.html`, hash: '' }, 'nav after pushState');
  L.win.history.replaceState({}, '', '#annual');
  L.frame();
  assert.deepEqual(L.navs()[3], { path: `${P}other.html`, hash: '#annual' }, 'nav after replaceState');
  assert.equal(L.location.hash, '#annual', 'the wrapped replaceState still did what the page asked');
  // two moves in one frame: one nav, the latest
  L.win.history.pushState({}, '', '#one');
  L.win.history.pushState({}, '', '#two');
  L.frame();
  assert.deepEqual(L.navs().slice(4), [{ path: `${P}other.html`, hash: '#two' }], 'at most one nav a frame');
  // the 500 ms check, with nothing moved: nothing
  L.tick(500);
  L.frame();
  assert.equal(L.navs().length, 5, 'the check sends nothing when nothing moved');
  // a page that replaced history.pushState with its own, which never calls the lens's: the check sees it
  L.win.history.pushState = (s, t, u) => { L.location.hash = String(u); };
  L.win.history.pushState({}, '', '#mine');
  L.frame();
  assert.equal(L.navs().length, 5, 'its own pushState tells nothing by itself');
  L.tick(500);
  L.frame();
  assert.deepEqual(L.navs()[5], { path: `${P}other.html`, hash: '#mine' }, 'the 500 ms check tells it');
  // before the viewer's hello, nothing is told
  const Q = lens();
  Q.location.hash = '#x';
  Q.fire('hashchange');
  Q.tick(500);
  Q.frame();
  assert.deepEqual(Q.posted, [], 'no nav before hello');
  // a page with no history object still has a lens: it answers hello and its check still runs
  const N = lens({ history: false });
  N.hear({ type: 'hello' });
  assert.equal(N.posted[0]?.type, 'ready', 'no history: the lens still answers');
  N.location.hash = '#y';
  N.tick(500);
  N.frame();
  assert.deepEqual(N.navs(), [{ path: `${P}index.html`, hash: '#y' }], 'no history: the check tells a move');
});

test('C5: the lens counts a match that is not shown as not found, and prefers a shown one by tag and text', () => {
  const shown = el('button', { text: 'Buy', rect: { x: 10, y: 10, w: 100, h: 20 } });
  const none = el('button', { text: 'Buy', display: false });
  const hidden = el('button', { text: 'Buy', visibility: 'hidden', noCheck: true });
  const empty = el('button', { text: 'Buy', rect: { x: 5, y: 5, w: 0, h: 0 } });
  // a wide box with no height (a collapsed container) is still shown: only a box with no size at all is hidden
  const flat = el('div', { text: 'Buy', rect: { x: 5, y: 5, w: 200, h: 0 } });
  const L = lens({ by: { '#shown': shown, '#none': none, '#hidden': hidden, '#empty': empty, '#flat': flat } });
  L.hear({ type: 'hello' });
  const anchor = (selector) => ({ selector, tag: 'button', text: 'Buy', rect: { x: 10, y: 10, w: 100, h: 20 } });
  L.hear({ type: 'resolve', id: 'r1', anchors: ['#shown', '#none', '#hidden', '#empty', '#flat', '#absent'].map((s) => ({ key: s, anchor: anchor(s) })) });
  const said = Object.fromEntries(L.posted.find((m) => m.type === 'rects' && m.id === 'r1').rects.map((r) => [r.key, r]));
  const rects = Object.fromEntries(Object.entries(said).map(([k, r]) => [k, r.rect]));
  // find's mark, on the wire: hidden for a match not shown, never for no match (kit-147's shooter tells them apart)
  for (const k of ['#none', '#hidden', '#empty']) assert.equal(said[k].hidden, true, `${k}: marked hidden`);
  for (const k of ['#shown', '#flat', '#absent']) assert.equal(said[k].hidden, undefined, `${k}: not marked hidden`);
  assert.equal(rects['#absent'], null, 'no match: rect null');
  assert.deepEqual(rects['#flat'], { x: 5, y: 5, w: 200, h: 0 }, 'a 200x0 box is shown');
  assert.deepEqual(rects['#shown'], { x: 10, y: 10, w: 100, h: 20 }, 'a shown element: its rect');
  assert.equal(rects['#none'], null, 'display:none: rect null');
  assert.equal(rects['#hidden'], null, 'visibility:hidden (no checkVisibility): rect null');
  assert.equal(rects['#empty'], null, 'a zero-size box: rect null');
  // find still returns it: scroll-to reaches the element
  L.hear({ type: 'scroll-to', anchor: anchor('#none') });
  assert.equal(none.scrolled, 1, 'find returned the hidden element (marked, not dropped)');
  // by tag and text: a hidden match where it was, a shown one far away: the shown one
  const near = el('button', { text: 'Pay', rect: { x: 0, y: 0, w: 80, h: 20 }, display: false });
  const far = el('button', { text: 'Pay', rect: { x: 500, y: 400, w: 80, h: 20 } });
  const M = lens({ tags: { button: [near, far] } });
  M.hear({ type: 'hello' });
  M.hear({ type: 'resolve', id: 'r2', anchors: [{ key: 'k', anchor: { selector: '#gone', tag: 'button', text: 'Pay', rect: { x: 0, y: 0, w: 80, h: 20 } } }] });
  assert.deepEqual(M.posted.find((m) => m.id === 'r2').rects[0].rect, { x: 500, y: 400, w: 80, h: 20 }, 'the nearest shown match wins over a nearer hidden one');
  // only a hidden one: it is found but reported as not shown
  const O = lens({ tags: { button: [near] } });
  O.hear({ type: 'hello' });
  O.hear({ type: 'resolve', id: 'r3', anchors: [{ key: 'k', anchor: { selector: '#gone', tag: 'button', text: 'Pay', rect: { x: 0, y: 0, w: 80, h: 20 } } }] });
  assert.deepEqual(O.posted.find((m) => m.id === 'r3').rects[0], { key: 'k', rect: null, hidden: true }, 'a hidden match alone: rect null, marked hidden');
});

test('C6: the lens\'s go order sets location.hash to a #hash of at most 200 bytes, and ignores anything else', () => {
  const L = lens();
  L.hear({ type: 'hello' });
  L.hear({ type: 'go', hash: '#tab2' });
  assert.equal(L.location.hash, '#tab2', 'go #tab2 sets the hash');
  for (const bad of ['tab2', 'javascript:x', `#${'x'.repeat(200)}`, 7, null, undefined]) {
    L.hear({ type: 'go', hash: bad });
    assert.equal(L.location.hash, '#tab2', `ignored: ${J(bad)?.slice(0, 20)}`);
  }
  L.hear({ type: 'go' });
  assert.equal(L.location.hash, '#tab2', 'ignored: no hash');
  const max = `#${'y'.repeat(199)}`;
  L.hear({ type: 'go', hash: max });
  assert.equal(L.location.hash, max, 'a 200-byte hash is set');
});

test('C7: a box capability in the hash is cut from ready and nav, as from the path; the hash is cut to 200 bytes', () => {
  // the existing unCap fixture's capability (test/dashboard.artifacts.test.mjs's), in the frame's own address
  const pathname = '/c/1.abc.def/artifact/main/viewer-mock/index.html';
  const L = lens({ pathname, hash: '#see/c/1.abc.def/artifact/main/x' });
  L.hear({ type: 'hello' });
  assert.equal(L.posted[0].type, 'ready');
  assert.equal(L.posted[0].hash, '#see/artifact/main/x', 'ready carries the hash, the token cut');
  assert.equal(L.posted[0].path, '/artifact/main/viewer-mock/index.html');
  L.location.hash = '#to%2Fc%2F1.abc.def%2Fartifact';
  L.fire('hashchange');
  L.frame();
  assert.deepEqual(L.navs(), [{ path: '/artifact/main/viewer-mock/index.html', hash: '#to%2Fartifact' }], 'nav: the token cut, percent-encoded too');
  assert.ok(L.posted.every((m) => !/abc(\.|%2e)def/i.test(J(m))), 'no message carries the token');
  // over 200 bytes: cut, never half a character
  L.location.hash = `#${'é'.repeat(150)}`;
  L.fire('hashchange');
  L.frame();
  const h = L.navs()[1].hash;
  assert.ok(Buffer.byteLength(h) <= 200 && Buffer.byteLength(h) >= 199 && h === `#${'é'.repeat(99)}`, `cut to 200 bytes: ${Buffer.byteLength(h)}`);
  // a browser's hash is percent-encoded: a cut inside an escape drops the rest of it (task-1 T1-2)
  L.location.hash = `#${'a'.repeat(197)}%C3%A9`;
  L.fire('hashchange');
  L.frame();
  assert.equal(L.navs()[2].hash, `#${'a'.repeat(197)}`, 'no half escape at the cut');
  // a page with no hash: ready as it always was
  const N = lens();
  N.hear({ type: 'hello' });
  assert.deepEqual(N.posted[0], { lens: 1, type: 'ready', path: '/artifact/main/viewer-mock/index.html', title: 'A mock', viewport: { w: 800, h: 600 } }, 'no hash: ready unchanged');
});

// --- the kit's subject rules, today's and the releases' ----------------------------------------------
// subjectProblem as a release's kit has it: its own source, from SUBJECT_TYPES to threadLineProblems, with
// the one-line constants it reads, run in vm.
function subjectProblemOf(src) {
  const from = src.indexOf('\nconst SUBJECT_TYPES = '), to = src.indexOf('\nfunction threadLineProblems(');
  assert.ok(from > 0 && to > from, 'the subject rules found in the source');
  const one = (name) => { const m = new RegExp(`^const ${name} = .*$`, 'm').exec(src); assert.ok(m, `${name} found`); return m[0]; };
  const head = ['isObj', 'SUBJECT_MAX', 'ARTIFACT_AT', 'UNSAFE_TEXT', 'LINK_ID', 'PREVIEW_NAME'].map(one).join('\n');
  const ctx = { Buffer };
  vm.runInNewContext(`${head}\n${src.slice(from, to)}\n;globalThis.subjectProblem = subjectProblem;`, ctx);
  return ctx.subjectProblem;
}
// A release's kit source, from its tag; null when it can't be had: its devteam.mjs, or, from v0.127.0 on, where
// that is the package's launcher, cli.mjs and the modules in lib/, each `export` the split put before a
// declaration taken off, so the rules read as they did in the single file. A shallow CI checkout has no tags, so the
// one needed is fetched from origin into a private repo of its own, never into the checkout's .git: two
// files fetching into one shallow clone at once fail on its shallow file (kit-220).
function sourceAt(tag) {
  const scripts = 'docs/devteam/scripts';
  const show = (cwd) => {
    const git = (...args) => {
      const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      return r.status === 0 ? r.stdout : null;
    };
    const split = git('ls-tree', '-r', '--name-only', tag, `${scripts}/cli.mjs`, `${scripts}/lib/`);
    if (split === null) return null;
    const files = split.split('\n').filter((f) => f.endsWith('.mjs'));
    if (!files.includes(`${scripts}/cli.mjs`)) return git('show', `${tag}:${scripts}/devteam.mjs`);
    return git('show', ...files.map((f) => `${tag}:${f}`))?.replace(/^export /gm, '') ?? null;
  };
  if (spawnSync('git', ['rev-parse', '--verify', '-q', `${tag}^{commit}`], { cwd: REPO }).status === 0) return show(REPO);
  const url = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: REPO, encoding: 'utf8' }).stdout?.trim();
  if (!url) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-release-'));
  try {
    if (spawnSync('git', ['init', '-q', dir], { stdio: 'ignore' }).status !== 0) return null;
    const got = spawnSync('git', ['fetch', '-q', '--depth=1', '--no-tags', url, `refs/tags/${tag}:refs/tags/${tag}`], { cwd: dir, stdio: 'ignore', timeout: 60000 });
    return got.status === 0 ? show(dir) : null;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// the newest vX.Y.Z tag on origin
function newestRelease() {
  const r = spawnSync('git', ['ls-remote', '--tags', '--refs', 'origin', 'v*'], { cwd: REPO, encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) return null;
  const tags = r.stdout.split('\n').map((l) => /refs\/tags\/(v\d+\.\d+\.\d+)$/.exec(l)?.[1]).filter(Boolean);
  const n = (t) => t.slice(1).split('.').map(Number);
  tags.sort((a, b) => { const x = n(a), y = n(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  return tags.pop() ?? null;
}
// what this kit's viewer writes (tsSubject): a note on empty page of a view, and one on an element
const WRITTEN = [
  { kind: 'artifact', slug: 'pages', at: 'main', fp: 'abcdef012345', path: 'a.html#tab2', point: { x: 600, y: 60 } },
  { kind: 'artifact', slug: 'pages', at: 'main', path: 'a.html', anchor: { selector: '#only-tab1', tag: 'button', role: 'button', text: 'Plan A', name: 'Plan A', html: '<button id="only-tab1">Plan A</button>', rect: { x: 40, y: 200, w: 160, h: 40 }, point: { x: 10, y: 10 } }, point: { x: 50, y: 210 } },
];

test('C8: a path with a #hash is a subject this kit and earlier releases accept; one over 300 bytes is refused', (t) => {
  const F = threadsFixture('artifact-pages-subject');
  cleanup(t)(() => F.done());
  const id = F.owner(['thread', 'new', 'On the second view', '--subject', J(WRITTEN[0])]).split('\n')[0].trim();
  assert.equal(JSON.parse(F.owner(['thread', 'show', id, '--json'])).subject.path, 'a.html#tab2', 'thread new keeps the hash in the path');
  const said = F.fails(['thread', 'new', 'Too long', '--subject', J({ ...WRITTEN[0], path: `a.html#${'x'.repeat(294)}` })]);
  assert.match(said, /path is 301 bytes; at most 300/, 'a 301-byte path is refused as today');
  // today's kit, by the same extraction: the extraction itself works
  for (const s of WRITTEN) assert.equal(subjectProblemOf(SRC)(s), null, `today's kit: ${s.path}`);
  const tags = ['v0.51.0', 'v0.52.0'];
  const newest = newestRelease();
  if (newest) tags.push(newest);
  else if (process.env.CI) assert.fail('the newest release tag could not be listed from origin');
  for (const tag of tags) {
    const src = sourceAt(tag);
    if (!src) {
      if (process.env.CI) assert.fail(`${tag} could not be fetched`);
      t.diagnostic(`${tag} not available here: skipped`);
      continue;
    }
    const problem = subjectProblemOf(src);
    for (const s of WRITTEN) assert.equal(problem(s), null, `${tag} accepts ${s.path}`);
    assert.match(problem({ ...WRITTEN[0], path: 'x'.repeat(301) }) ?? '', /at most 300/, `${tag} still refuses 301 bytes (the extraction is its real rule)`);
  }
});

test('C9: supervisor.md §9 Artifacts asks for a file or a #hash per view', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(kit, 'process/supervisor.md'), 'utf8');
  const sec = /\n### Artifacts: pages that show an idea\n([\s\S]*?)\n## /.exec(doc)?.[1] ?? '';
  assert.ok(sec, 'the section found');
  assert.ok(sec.includes('A page with more than one view gives each its own file or `#hash`, so pins follow it.'), 'the line on views');
});

// --- the viewer, in Chrome --------------------------------------------------------------------------
// This ticket's artifact, landed on main beside the harness's, and its threads in today's shape.
function landPages(F) {
  fs.cpSync(path.join(HERE, 'fixtures/artifact-pages/pages'), path.join(F.old, 'docs/devteam/project/artifacts/pages'), { recursive: true });
  F.g(['add', '-A', 'docs'], F.old);
  F.g(['commit', '-qm', 'artifacts: pages'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const note = (title, subject) => F.owner(['thread', 'new', title, '--subject', J({ kind: 'artifact', slug: 'pages', at: 'main', ...subject })]).split('\n')[0].trim();
  return {
    // on an element of a.html's first view
    TE: note('Plan A', { path: 'a.html', anchor: { selector: '#only-tab1', tag: 'button', text: 'Plan A', point: { x: 20, y: 10 } } }),
    // on an element of a.html in both views (an old element note follows its element)
    TAL: note('Pricing', { path: 'a.html', anchor: { selector: '#always', tag: 'h2', text: 'Pricing', point: { x: 20, y: 10 } } }),
    // on empty page of a.html, placed on #tab2
    TP2: note('Empty, second view', { path: 'a.html#tab2', point: { x: 600, y: 60 } }),
    // on empty page of a.html, an old one with no hash
    TP: note('Empty, old', { path: 'a.html', point: { x: 600, y: 160 } }),
    // on empty page of the index, placed on its #tab2 (C12: a one-page artifact's own views)
    TI2: note('Empty, index second view', { path: 'index.html#tab2', point: { x: 600, y: 260 } }),
    // on an element of b.html
    TB: note('Section one', { path: 'b.html', anchor: { selector: '#b-el', tag: 'button', text: 'Section one', point: { x: 20, y: 10 } } }),
  };
}
const PINS = "[...document.querySelectorAll('#av-pins [data-tl-pin]')].map((b) => b.dataset.tlPin).sort()";
const AV_P = '#artifact/main/pages';

test('the viewer: pins per page and view, the close after a move inside the frame, one redraw a frame', { skip: SKIP, timeout: 1500000 }, async (t) => {
  const { F, visit, sub } = await harness(t, 'artifact-pages');
  const N = landPages(F);
  // the stage's pins are exactly these, within ms (the lens's answers take a moment)
  const pinsAre = async (V, ids, what) => {
    const want = J([...ids].sort());
    const ok = await V.settle(`JSON.stringify(${PINS}) === ${J(want)}`, 8000);
    assert.ok(ok, `${what}: the pins are ${await V.p.ev(`JSON.stringify(${PINS})`)}, not ${want}`);
  };

  await sub('C1, C3: a.html: an element note hides with its view, a note placed on #tab2 shows only there, old notes stay', async () => {
    const V = await visit('#library');
    await V.open(AV_P);
    await V.frameClick('to-a', 'pages/a.html');
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'on a.html');
    await V.frameClick('go-tab2', 'pages/a.html', { hash: '#tab2', load: false });
    await pinsAre(V, [N.TAL, N.TP, N.TP2], 'on a.html#tab2 (TP2 shows on #tab2; TE hides with its view)');
    // where a new note's hash lives: on empty page, or an anchor with no selector, the path holds it
    const paths = await V.p.ev("[tsSubject(null, 10, 10).path, tsSubject({ tag: 'p', text: 'x', rect: { x: 0, y: 0, w: 5, h: 5 } }, 1, 1).path, tsSubject({ selector: '#only-tab2', tag: 'button', text: 'Plan B', rect: { x: 40, y: 280, w: 160, h: 40 } }, 50, 290).path]");
    assert.deepEqual(paths, ['a.html#tab2', 'a.html#tab2', 'a.html'], 'tsSubject on #tab2: empty page and no selector keep the hash; an element, the plain path');
    // a file#hash past the path cap keeps the plain file, never a cut hash (Review focus 4)
    assert.equal(await V.p.ev("(() => { const h = TS.hash; TS.hash = '#' + 'h'.repeat(299); const p = tsSubject(null, 1, 1).path; TS.hash = h; return p; })()"), 'a.html', 'tsSubject: a.html plus a 300-byte hash is past the cap, so the plain file');
    // back to the first view: as on a.html
    await V.frameClick('go-tab1', 'pages/a.html', { hash: '#tab1', load: false });
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'on a.html#tab1');
  });

  await sub('C4b: the viewer takes nav, and no kind outside T_LENS_SAYS', async () => {
    const V = await visit('#library');
    await V.open(AV_P);
    await V.frameClick('to-a', 'pages/a.html');
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'on a.html');
    // C4b (ruling m-20261120-191501324): nav is a kind the viewer takes because T_LENS_SAYS lists it, and
    // nothing outside that list gets through
    const kinds = await V.p.ev("(() => { const w = tsFrame().contentWindow; return Object.fromEntries(['nav', 'go', 'hello', 'resolve', 'place', 'Nav', 'navs', 'constructor'].map((k) => [k, tLensMessage({ data: { lens: 1, type: k, hash: '#x', path: '/x' }, source: w }, w, new Map())?.type ?? null])); })()");
    assert.deepEqual(kinds, { nav: 'nav', go: null, hello: null, resolve: null, place: null, Nav: null, navs: null, constructor: null }, 'tLensMessage takes nav and no kind outside T_LENS_SAYS');
    assert.deepEqual(await V.p.ev('T_LENS_SAYS'), ['ready', 'route', 'hit-reply', 'rects', 'key', 'errors', 'nav'], "T_LENS_SAYS: today's kinds and nav");
  });

  await sub('C4: a page that floods nav costs one redraw a frame, and the same nav again is no move', async () => {
    const V = await visit('#library');
    await V.open(AV_P);
    await V.frameClick('to-a', 'pages/a.html');
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'on a.html');
    // C4: a page that floods nav costs one redraw a frame (TS.draws, the test hook) and counts each move once.
    // Dispatched to the dashboard's window as the frame's (source: its window) in one task: posted from the frame,
    // 100 messages arrive as 100 tasks, not reliably inside one frame. The viewer checks source, never isTrusted.
    const flood = await V.p.ev(`(() => { const d = TS.draws, n = AV_NAVS, w = tsFrame().contentWindow; const say = (h) => dispatchEvent(new MessageEvent('message', { data: { lens: 1, type: 'nav', path: '/artifact/main/pages/a.html', hash: h }, source: w })); for (let i = 0; i < 100; i++) say('#f' + i); return new Promise((r) => requestAnimationFrame(() => { const one = [TS.draws - d, AV_NAVS - n]; const m = AV_NAVS; for (let i = 0; i < 50; i++) say('#f99'); r([...one, AV_NAVS - m]); })); })()`);
    assert.equal(flood[0], 1, '100 navs in one task: one redraw by the next frame');
    assert.equal(flood[1], 100, 'each a move');
    assert.equal(flood[2], 0, 'the same nav again is no move');
  });

  await sub("C11: the viewer's own guards on nav", async () => {
    const V = await visit('#library');
    await V.open(AV_P);
    await V.frameClick('to-a', 'pages/a.html');
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'on a.html');
    // C11: the viewer's own guards on nav (a page's scripts can post it without the lens)
    const g = await V.p.ev(`(() => { const w = tsFrame().contentWindow, m = (x) => tLensMessage({ data: { lens: 1, type: 'nav', path: '/artifact/main/pages/a.html', ...x }, source: w }, w, new Map()); const cap = '/c/1767225600000.abcdefghijklmnop.abcdefghijklmnopqrstuv'; return { bidi: m({ hash: '#a\u202eb\u0007c' }).hash, cap: m({ hash: '#go' + cap + '/artifact/x' }).hash, long: m({ hash: '#' + 'z'.repeat(299) }).hash, plain: m({ hash: 'tab2' }).hash, num: m({ hash: 7 }).hash, nopath: tLensMessage({ data: { lens: 1, type: 'nav', hash: '#q' }, source: w }, w, new Map()).path }; })()`);
    assert.equal(g.bidi, '#abc', 'no bidi override or control character');
    assert.equal(g.cap, '#go[link removed]/artifact/x', 'the capability cut');
    assert.equal(g.long, '#' + 'z'.repeat(199), 'cut to 200 bytes');
    assert.equal(g.plain, '', 'a hash without # is none');
    assert.equal(g.num, '', 'a number is none');
    assert.equal(g.nopath, null, 'no path: null');
    // ready's hash is cleaned as nav's is (final-1 F1); a ready with no hash has none
    const r = await V.p.ev(`(() => { const w = tsFrame().contentWindow, m = (x) => tLensMessage({ data: { lens: 1, type: 'ready', path: '/artifact/main/pages/a.html', title: 't', ...x }, source: w }, w, new Map()); const cap = '/c/1767225600000.abcdefghijklmnop.abcdefghijklmnopqrstuv'; return { bidi: m({ hash: '#a\u202eb\u0007c' }).hash, cap: m({ hash: '#go' + cap + '/artifact/x' }).hash, long: m({ hash: '#' + 'z'.repeat(299) }).hash, plain: m({ hash: 'tab2' }).hash, num: 'hash' in m({ hash: 7 }), none: 'hash' in m({}) }; })()`);
    assert.deepEqual(r, { bidi: '#abc', cap: '#go[link removed]/artifact/x', long: '#' + 'z'.repeat(199), plain: '', num: false, none: false }, "ready's hash: cleaned as nav's; none when it is no string or there is none");
    // a preview's stage ignores nav, even from its own frame and origin (final-1 F2)
    const pv = await V.p.ev(`(() => { const k = TS.kind, o = TS.origin, before = [TS.path, TS.hash, AV_NAVS]; TS.kind = 'preview'; TS.origin = 'null'; try { dispatchEvent(new MessageEvent('message', { data: { lens: 1, type: 'nav', path: '/artifact/main/pages/b.html', hash: '#pv' }, origin: 'null', source: tsFrame().contentWindow })); } finally { TS.kind = k; TS.origin = o; } return JSON.stringify([TS.path, TS.hash, AV_NAVS]) === JSON.stringify(before); })()`);
    assert.equal(pv, true, "a preview's stage takes no nav: path, hash and AV_NAVS unchanged");
    const held = await V.p.ev(`(() => { const w = tsFrame().contentWindow, say = (h) => dispatchEvent(new MessageEvent('message', { data: { lens: 1, type: 'nav', path: '/artifact/main/pages/a.html', hash: h }, source: w })); const n = AV_NAVS, h0 = TS.hash; TS.ready = false; say('#before-ready'); const dropped = [AV_NAVS - n, TS.hash === h0]; TS.ready = true; const m = AV_NAVS; say('#twice'); say('#twice'); return [...dropped, AV_NAVS - m]; })()`);
    assert.deepEqual(held, [0, true, 1], 'a nav before ready is dropped; the same nav twice counts once');
    // a changed nav lets go of where the last view's anchors were, at once (task-2 T2-4)
    assert.equal(await V.p.ev(`(() => { const w = tsFrame().contentWindow; TS.rects.set('x', { rect: { x: 1, y: 1, w: 1, h: 1 } }); dispatchEvent(new MessageEvent('message', { data: { lens: 1, type: 'nav', path: '/artifact/main/pages/a.html', hash: '#cleared' }, source: w })); return TS.rects.size; })()`), 0, 'a changed nav clears the rects');
    // which notes a view shows (tFrameOn): a bare trailing # is no hash (T2-1); a path that is only a hash is the index's (T2-2)
    const on = await V.p.ev(`(() => { const n = (path) => ({ kind: 'artifact', slug: 'pages', at: 'main', path }), st = (path, hash) => ({ kind: 'artifact', slug: 'pages', path, hash }); return [tFrameOn(n('a.html#'), st('a.html', '#tab2')), tFrameOn(n('#tab2'), st('index.html', '#tab2')), tFrameOn(n('#tab2'), st('index.html', '')), tFrameOn(n('a.html#tab2'), st('a.html', '#tab2')), tFrameOn(n('a.html#tab2'), st('b.html', '#tab2'))]; })()`);
    assert.deepEqual(on, [true, true, false, true, false], "tFrameOn: 'a.html#' on every hash; '#tab2' the index's #tab2; a hash note on its file and hash only");
    // a point note's path at exactly the 300-byte cap keeps its hash; one byte over keeps the plain file (T2-3)
    const caps = await V.p.ev(`(() => { const h = TS.hash, p = TS.path; TS.path = 'a.html'; TS.hash = '#' + 'h'.repeat(293); const at = tsSubject(null, 1, 1).path; TS.hash = '#' + 'h'.repeat(294); const over = tsSubject(null, 1, 1).path; TS.hash = h; TS.path = p; return [at.length, over]; })()`);
    assert.deepEqual(caps, [300, 'a.html'], 'a 300-byte path keeps its hash; 301 bytes keeps the file');
  });

  await sub('C1: b.html: an element note shows with and without #section-2', async () => {
    const V = await visit('#library');
    await V.open(AV_P);
    await V.frameClick('to-b', 'pages/b.html');
    await pinsAre(V, [N.TB], 'on b.html');
    await V.frameClick('to-section-2', 'pages/b.html', { hash: '#section-2', load: false });
    await V.soon("TS.hash === '#section-2'", 'the viewer heard the move to #section-2');
    await V.p.ev(FRAMES);
    await pinsAre(V, [N.TB], 'on b.html#section-2');
  });

  // C12: a draft's live reload keeps the in-frame view (final-1b F1, the supervisor's ruling): moved to
  // a.html#tab2 in the frame, a save reloads it at a.html#tab2, its ready names #tab2 (final-1b F2), the
  // #tab2 pins stay, and the reload is no move for the close. The draft is the fixture copied into a
  // worktree's artifacts; the fingerprint route is faked in the page, so the test says when it "changed".
  await sub('C12: a live reload of a draft keeps the #hash the owner moved to', async () => {
    const WT = 'kit142-views';
    fs.cpSync(path.join(HERE, 'fixtures/artifact-pages/pages'), path.join(F.old, `.worktrees/${WT}/docs/devteam/project/artifacts/pages`), { recursive: true });
    const V = await visit('#library');
    await V.p.ev(`(() => { window.__fp = null; const f = window.fetch; window.fetch = (u, o) => { const s = u instanceof Request ? u.url : String(u); if (new URL(s, location.href).pathname === '/api/artifact-fp') return Promise.resolve(new Response(JSON.stringify({ fp: window.__fp ?? (TS.fp || 'a'.repeat(64)) }), { status: 200, headers: { 'content-type': 'application/json' } })); return f(u, o); }; })()`);
    await V.p.ev(`location.hash = ${J(`#artifact/wt/${WT}/pages`)}; void 0`);
    await V.soon(`${VIEWER_UP} && TS.kind === 'artifact' && TS.at === ${J(WT)} && TS.ready && !!TS.fp`, 'setup: the draft on the stage, its fingerprint known');
    // a save: the fingerprint changed at the fake, then the new frame's own ready, counted as the viewer
    // takes it (its listener runs first): until then the stage still reads as the last frame left it
    // (ready, its path and hash), so only that ready says anything. Gives the new frame's src and the
    // hashes its readies named; a reload counts no move for the close (kit-141).
    let fp = 0;
    const save = async (path, what) => {
      const navs = await V.p.ev('AV_NAVS');
      await V.p.ev(`(window.__kit142Old = tsFrame(), window.__kit142Ready = [], window.__kit142On || (window.__kit142On = addEventListener('message', (e) => { const f = tsFrame(); if (f !== window.__kit142Old && e.source === f.contentWindow && e.data?.lens === 1 && e.data.type === 'ready') window.__kit142Ready.push(TS.hash); }) || 1), window.__fp = ${J(String(++fp).repeat(64).slice(0, 64))}, true)`);
      const back = await V.settle(`!window.__kit142Old.isConnected && window.__kit142Ready.length > 0 && TS.ready && TS.path === ${J(path)}`, 15000);
      assert.ok(back, `${what}: reloaded in a fresh frame, its lens ready: ${await V.p.ev('JSON.stringify({ fp: TS.fp, fpNow: TS.fpNow, gone: TS.fpGone, vis: document.visibilityState, old: window.__kit142Old.isConnected, src: tsFrame().getAttribute("src"), ready: TS.ready, path: TS.path, hash: TS.hash, at: TS.at })')}`);
      assert.equal(await V.p.ev('AV_NAVS'), navs, `${what}: a reload is no move for the close`);
      return V.p.ev('({ src: tsFrame().getAttribute("src"), readies: window.__kit142Ready })');
    };
    // the common case (final-2b F1): the owner stays on the page the src opened and moves to a view of it
    await V.frameClick('to-tab2', 'pages/index.html', { hash: '#tab2', load: false });
    await V.soon("TS.hash === '#tab2' && TS.path === 'index.html'", 'setup: the viewer heard the move to #tab2 on the index');
    await pinsAre(V, [N.TI2], 'setup: on index.html#tab2');
    const zero = await save('index.html', 'a save on the page the src opened');
    assert.match(zero.src, /\/pages\/index\.html#tab2$/, 'reloaded at index.html#tab2');
    assert.deepEqual(zero.readies, ['#tab2'], "the reload's ready names #tab2, once");
    await pinsAre(V, [N.TI2], 'after the reload, still the index #tab2 pin');
    await V.frameClick('to-a', 'pages/a.html');
    await V.frameClick('go-tab2', 'pages/a.html', { hash: '#tab2', load: false });
    await V.soon("TS.hash === '#tab2'", 'setup: the viewer heard the move to #tab2');
    await pinsAre(V, [N.TAL, N.TP, N.TP2], 'setup: on a.html#tab2');
    const one = await save('a.html', 'a save after a move to another page and its view');
    assert.match(one.src, /\/a\.html#tab2$/, 'reloaded at a.html#tab2');
    assert.deepEqual(one.readies, ['#tab2'], "the reload's ready names #tab2, once");
    await pinsAre(V, [N.TAL, N.TP, N.TP2], 'after the reload, still the #tab2 pins');
    // a second save after another move: the hash the last reload put in the src is no anchor of the
    // page's own (final-2 F1), so the frame comes back at the view the owner is on now
    await V.frameClick('go-tab1', 'pages/a.html', { hash: '#tab1', load: false });
    await V.soon("TS.hash === '#tab1'", 'setup: the viewer heard the move to #tab1');
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'setup: on a.html#tab1');
    const two = await save('a.html', 'the second save');
    assert.match(two.src, /\/a\.html#tab1$/, 'the second save reloads at a.html#tab1, not the #tab2 the last reload added');
    assert.deepEqual(two.readies, ['#tab1'], "the second reload's ready names #tab1");
    await pinsAre(V, [N.TE, N.TAL, N.TP], 'after the second reload, the #tab1 pins');
    // opened at an anchor of its own (a viewer tab's own hash, which it opens the stage with: kit-106),
    // a save keeps that anchor whatever view the owner moved to on that page (the ruling; final-2 F2)
    await V.p.ev(`(window.__kit142Old = tsFrame(), showArtifact('pages', ${J(WT)}, { anchor: '#pushed' }), true)`);
    await V.soon(`!window.__kit142Old.isConnected && TS.ready && TS.path === 'index.html' && TS.hash === '#pushed'`, 'setup: the stage opened at index.html#pushed');
    await V.frameClick('to-tab2', 'pages/index.html', { hash: '#tab2', load: false });
    await V.soon("TS.hash === '#tab2'", 'setup: the viewer heard the move to #tab2 on the index');
    const three = await save('index.html', 'a save of a stage opened at an anchor');
    assert.match(three.src, /\/pages\/#pushed$/, 'reloaded at its own anchor, #pushed, not at the #tab2 moved to');
    assert.deepEqual(three.readies, ['#pushed'], "that reload's ready names #pushed");
    // and moved to another page and a view of it, the page without the view: no #hash is added to a src
    // opened at an anchor of its own (the ruling)
    await V.frameClick('to-a', 'pages/a.html');
    await V.frameClick('go-tab2', 'pages/a.html', { hash: '#tab2', load: false });
    await V.soon("TS.hash === '#tab2' && TS.path === 'a.html'", 'setup: on a.html#tab2 from the anchored stage');
    const four = await save('a.html', 'a save of an anchored stage moved to another page');
    assert.match(four.src, /\/pages\/a\.html$/, 'reloaded at a.html, with no #hash added');
    assert.deepEqual(four.readies, [''], "that reload's ready names no hash");
  });

  // C2: a move inside the frame with no load, then each closer: closed, on the head it was opened over. The pages'
  // notes aren't handed over, so each closer asks first and the ask's I'll come back closes (kit-937).
  const ASK = "(() => { const d = document.getElementById('av-ask'); return !!d && !d.hidden && d.getBoundingClientRect().height > 0; })()";
  const MOVES = {
    '#hash link': (V) => V.frameClick('to-tab2', 'pages/index.html', { hash: '#tab2', load: false }),
    pushState: (V) => V.frameClick('push', 'pages/index.html', { hash: '#pushed', load: false }),
  };
  for (const [move, run] of Object.entries(MOVES)) {
    for (const kind of ['x', 'escape-dash', 'escape-frame', 'scrim']) {
      await sub(`C2: ${kind} after a ${move} (no frame load)`, async () => {
        const V = await visit('#library');
        await V.open(AV_P);
        await run(V);
        // (the lens's word comes a frame after the page's own: given a moment, then read)
        await V.settle('AV_NAVS === 1', 3000);
        const navs = await V.p.ev('AV_NAVS');
        assert.equal(await V.p.ev(VIEWER_UP), true, 'setup: the viewer is still up');
        await V.close(kind);
        assert.ok(await V.settle(ASK, 3000), `${kind} after the ${move}: #av-ask is shown`);
        await V.p.ev(FRAMES);
        const r = await V.p.ev("(() => { const r = document.getElementById('av-ask-later').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
        await V.press(r.x, r.y, 'av-ask-later');
        await V.closedOn('#library', `${kind} after the ${move}`);
        assert.equal(navs, 1, 'the move counted toward AV_NAVS');
      });
    }
  }
});
