// kit-1758: the thread seam (thread-parts@1). The app's thread card, Threads panel and Inbox feed call the parts several
// ports need; a part not yet ported is a stub.
//   stubs        each stub still unfilled does nothing, or what the app did before the seam where nothing would have
//                broken that; the names still unfilled are printed. A port that fills one takes its name out of its
//                file's UNFILLED (THREAD_UNFILLED in the two files page-parts@1 made), keeps it exported with the same
//                parameters, and brings its own tests.
//   same markup  with the stubs unfilled, the thread card's parts are the ones drawn before the seam (BEFORE, from main at
//                9a0fe64b8) but for EDITS, the page's own changes to them, each with its PR. A case whose stub is filled by
//                now skips, saying which.
//   behaviour    what the page's lines do that a drawn string doesn't show: #941, #1062, #1244, #1216, #830, #967, #1295.
// A part is loaded by test/lib/load-part.mjs, its imports replaced; a part that fails to load fails its own case.
// The .ts files are read or imported as they are, so a Node that strips no TypeScript types (before 22.18) skips.
//   node test/apps-thread-seam.test.mjs --print-before   prints the strings BEFORE holds, from the code as it is
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPart as sharedLoadPart } from './lib/load-part.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// kit-1926: a Node with no module.registerHooks skips first, as test/split-start-up.test.mjs does: loadPart needs it
const hooked = !!module.registerHooks;
const NO_TYPES = (hooked ? false : 'this Node has no module.registerHooks') || (process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)');
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const DASH = 'apps/dashboard/src/', PARTS = `${DASH}views/thread-parts/`;
const read = (f) => cliRead(fs.readFileSync, fs, path.join(ROOT, f), 'utf8');
const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const loadPart = (f) => sharedLoadPart(ROOT, f);
const PRINT = process.argv.includes('--print-before');

// ---- the stubs: each file, the ticket that fills it, its stubs with how many parameters each takes (null: a value) ----
const STUBS = {
  'question-turns': ['kit-1761', 'UNFILLED', { qaOf: 1, qaTurn: 2, qaHead: 2, qaBar: 2, bootQuestionTurns: 0 }],
  'subject-card': ['kit-1761', 'THREAD_UNFILLED', { sjPeek: 2, bootSubjectCard: 0 }],
  crop: ['kit-1761', 'UNFILLED', { bootCrop: 0 }],
  'answer-chip': ['kit-1762', 'THREAD_UNFILLED', { tlChip: 1, tAnswering: 1, tlAnswersHtml: 1, tlChipDraw: 1, tlChipMove: 2, tlChipHeld: 2, tlChipBack: 1, tlChipSent: 2, bootAnswerChip: 0 }],
  live: ['kit-1765', 'UNFILLED', { liveIs: 1, liveSettle: 0, liveFlashSoon: 0, bootLive: 0 }],
  'session-line': ['kit-1769', 'UNFILLED', { tlSessions: 1, tlSessionDraw: 1, tlDot: 1, bootSessionLine: 0 }],
  links: ['kit-1773', 'UNFILLED', { headU: 0, uDrop: 0, tlMarkU: 0, inboxMark: 0, MARK: null, bootLinks: 0 }],
};
// what a stub gives while unfilled, for no argument, null and a value of the wrong type; nothing unless named here
const GIVES = {
  qaOf: null, qaTurn: null, qaHead: '', qaBar: '', sjPeek: null, tlChip: null, tAnswering: {}, tlAnswersHtml: '', liveIs: false, tlSessions: null, headU: null,
};
const ODD = [[], [null], [7], ['x', 'y'], [{}, null], [{ id: 't-1', turns: [] }, { id: 'u-1' }]];
const parts = {}, unfilled = new Set(), broken = {};
if (!NO_TYPES) {
  for (const [n, [, list]] of Object.entries(STUBS)) {
    const f = `${PARTS}${n}.ts`;
    if (!fs.existsSync(path.join(ROOT, f))) continue; // its own test says so
    let m;
    try { m = await loadPart(f); } catch (e) { broken[f] = e; continue; }
    Object.assign(parts, m);
    for (const x of [...(m.UNFILLED ?? []), ...(m[list] ?? [])]) unfilled.add(x);
  }
  // kit-1773: filled, these two read the page's address through imports faked here: no turn is named
  if (parts.headU && !unfilled.has('headU')) Object.assign(parts, { headU: () => null, tlMarkU: () => {} });
  // page-parts@1's copy-link button, which the turns draw
  const copy = await loadPart(`${DASH}lib/copy-link.ts`);
  parts.copyLinkButton = copy.copyLinkButton;
  for (const x of copy.UNFILLED) unfilled.add(x);
}
// what a stub gives while it is listed as unfilled
function gives(n) {
  if (n === 'MARK') { assert.deepEqual(parts.MARK, { id: null, el: null, seen: false, scrolled: null }); return; }
  if (n === 'tlDot') {
    // the typing dot, as before the seam: shown while tlTyping draws something
    parts.wireSessionLine({ tlTyping: (t) => t?.typing ?? '' });
    assert.equal(parts.tlDot({ typing: '<i>x</i>' }), true);
    assert.equal(parts.tlDot({ typing: '' }), false);
    assert.equal(parts.tlDot(null), false);
    return;
  }
  for (const a of ODD) assert.deepEqual(parts[n](...a), GIVES[n], `${n}(${JSON.stringify(a).slice(1, -1)})`);
}
// how many parameters a function declares (apps-page-seam.test.mjs has the same)
function params(fn) {
  const src = fn.toString().replace(/\/\*[^]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, (m) => (m[0] === '/' ? ' ' : "''")).replace(/,\s*\)/, ')');
  if (/^(async\s+)?[\w$]+\s*=>/.test(src)) return 1;
  let depth = 0, n = 0, any = false;
  for (const c of src.slice(src.indexOf('('))) {
    if (')]}'.includes(c) && --depth === 0) break;
    if (c === ',' && depth === 1) n += 1;
    else if (depth && /\S/.test(c)) any = true;
    if ('([{'.includes(c)) depth += 1;
  }
  return any ? n + 1 : 0;
}

for (const [n, [ticket, list, stubs]] of PRINT ? [] : Object.entries(STUBS)) {
  test(`stubs: thread-parts/${n}.ts (${ticket})`, async (t) => {
    const f = `${PARTS}${n}.ts`;
    assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} is there`);
    if (broken[f]) throw broken[f];
    const m = await loadPart(f);
    assert.match(read(f).split('\n').filter((l) => l.startsWith('//')).join('\n'), new RegExp(`thread-parts@1[^]*\\b${ticket}\\b`), 'its header names the ticket that fills it');
    for (const [x, want] of Object.entries(stubs)) {
      assert.ok(x in m, `${x} is exported`);
      if (want !== null) { assert.equal(typeof m[x], 'function', `${x} is a function`); assert.equal(params(m[x]), want, `${x}'s parameters`); }
    }
    assert.ok(Array.isArray(m[list]), `${list} lists its unfilled names`);
    assert.deepEqual(m[list].filter((x) => !(x in stubs)), [], `${list} names only its stubs`);
    for (const x of m[list]) gives(x);
    t.diagnostic(m[list].length ? `unfilled: ${m[list].join(', ')}` : 'filled');
  });
}
if (!PRINT) test('stubs: one that gives something else while still listed as unfilled fails', () => {
  const names = Object.values(STUBS).flatMap(([, , s]) => Object.keys(s)).filter((n) => unfilled.has(n));
  for (const n of names) {
    const was = parts[n];
    parts[n] = n === 'MARK' ? { id: 'u-1' } : () => 'x';
    try { assert.throws(() => gives(n), assert.AssertionError, n); } finally { parts[n] = was; }
  }
});

// ---- the loader (contract-1, d-20261217-001642126): parts written to a folder of the test's own, each loaded alone ----
async function partsIn(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-1758-part-'));
  try {
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), text);
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
if (!PRINT) test('loadPart: a part that reads an import at load fails; one that reads it in a function loads', () => partsIn({
  'at-load.ts': "import { esc } from '../shell';\nexport const A: string = esc('a');\n",
  'in-function.ts': "import { esc } from '../shell';\nexport function f(): string { return esc('a'); }\n",
  'indented.ts': "  import { esc } from 'node:no-such-module';\nexport function f() { return esc; }\n",
}, async (dir) => {
  await assert.rejects(sharedLoadPart(dir, 'at-load.ts'), /esc read at load \(at-load\.ts\)/);
  const m = await sharedLoadPart(dir, 'in-function.ts');
  assert.equal(m.f(), undefined, 'a fake called once loaded gives undefined');
  assert.equal(typeof (await sharedLoadPart(dir, 'indented.ts')).f(), 'function', 'an indented import is faked, not run');
}));
if (!PRINT) test("loadPart: a part's exports are its own: a lost export is missing, and an import passed on fails", () => partsIn({
  'lost.ts': "import { qaOf } from './other';\nexport function qaTurn() { return qaOf; }\n",
  'passed.ts': "import { qaOf } from './other';\nexport { qaOf };\n",
  'passed-const.ts': "import { qaOf } from './other';\nexport const qaHead = qaOf;\n",
}, async (dir) => {
  const m = await sharedLoadPart(dir, 'lost.ts');
  assert.ok(!('qaOf' in m), 'an import is not an export');
  await assert.rejects(sharedLoadPart(dir, 'passed.ts'), /passed\.ts exports qaOf, which it imports/);
  await assert.rejects(sharedLoadPart(dir, 'passed-const.ts'), /passed-const\.ts exports qaHead, which it imports/);
}));
if (!PRINT) test('loadPart: an import it cannot fake fails the load, and what it names never runs', () => partsIn({
  'side.mjs': "globalThis[Symbol.for('kit-1758 side ran')] = true;\n",
  'from.ts': "export { qaOf } from './other';\n",
  'star.ts': "export * from './other';\n",
}, async (dir) => {
  const side = pathToFileURL(path.join(dir, 'side.mjs')).href;
  fs.writeFileSync(path.join(dir, 'after-code.ts'), `export const x = 1; import '${side}';\n`);
  fs.writeFileSync(path.join(dir, 'after-comment.ts'), `/* a part */ import '${side}';\nexport const y = 2;\n`);
  for (const f of ['from.ts', 'star.ts']) await assert.rejects(sharedLoadPart(dir, f), /imports '\.\/other' in a way loadPart can't fake/, f);
  for (const f of ['after-code.ts', 'after-comment.ts']) await assert.rejects(sharedLoadPart(dir, f), /in a way loadPart can't fake/, f);
  assert.equal(globalThis[Symbol.for('kit-1758 side ran')], undefined, 'the module it names never ran');
}));
// kit-1926: on a Node with no module.registerHooks (18, 20, 22 before 22.15) both seam files load, skip saying why, and
// exit 0; here the hook is taken away by a preload. The child gets KIT_1926_NO_HOOKS_CHILD, and with it this test is
// not declared at all, so it never runs itself whatever the skip says.
if (!PRINT && !process.env.KIT_1926_NO_HOOKS_CHILD) test('no module.registerHooks: both seam files skip, saying why, and exit 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-1926-'));
  try {
    const pre = path.join(dir, 'no-hooks.cjs');
    fs.writeFileSync(pre, "delete require('node:module').registerHooks;\n");
    const env = { ...process.env, KIT_1926_NO_HOOKS_CHILD: '1' };
    delete env.NODE_TEST_CONTEXT;
    for (const f of ['apps-page-seam.test.mjs', 'apps-thread-seam.test.mjs']) {
      const r = spawnSync(process.execPath, ['--require', pre, '--test-reporter=tap', path.join(ROOT, 'test', f)], { cwd: ROOT, env, encoding: 'utf8', timeout: 120_000 });
      const said = `${f}:\n${r.stdout}\n${r.stderr}`;
      assert.doesNotMatch(`${r.stdout}${r.stderr}`, /registerHooks is not a function/, said);
      assert.equal(r.status, 0, said);
      assert.match(r.stdout, /# SKIP this Node has no module\.registerHooks/, said);
      assert.match(r.stdout, /^# skip(?:ped)? [1-9]/m, said);
      assert.match(r.stdout, /^# pass 0$/m, said);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

if (!PRINT) test("stubs: each part's boot hook is run once by thread's client, after bootThread", () => {
  const src = read(`${DASH}views/thread/client.tsx`);
  const body = src.slice(src.indexOf('useEffect(() =>'));
  for (const [, , s] of Object.values(STUBS)) for (const n of Object.keys(s)) if (n.startsWith('boot')) {
    assert.equal(body.split(new RegExp(`\\b${n}\\b`)).length, 2, `${n}, once`);
    assert.ok(body.indexOf(n) > body.indexOf('bootThread()'), `${n} comes after bootThread()`);
  }
});

// ---- the app's functions, cut from their files by name and run with the types taken off ----
const js = (ts) => module.stripTypeScriptTypes(ts);
function cut(file, ...names) {
  const L = read(`${DASH}${file}`).split('\n');
  return js(names.map((name) => {
    const i = L.findIndex((l) => new RegExp(`^(?:export )?(?:async )?(?:function|const|let) ${name}\\b`).test(l));
    assert.ok(i >= 0, `${file} holds ${name}`);
    let j = i + 1;
    while (j < L.length && !/^[^\s})\]`]/.test(L[j])) j++;
    return L.slice(i, j).join('\n').replace(/^export /, '');
  }).join('\n'));
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const AT = '2026-01-01T00:00:00Z', LATER = '2026-01-01T01:00:00Z';
class El {
  constructor(id = '') { this.id = id; this.html = ''; this.textContent = ''; this.hidden = false; this.dataset = {}; this.style = {}; this.said = undefined; this.added = []; this.children = []; this.parentElement = null; this.isConnected = true; this.value = ''; this.scrollHeight = 0; this.offsetWidth = 360; this.offsetHeight = 420; const set = new Set(); this.cls = set; this.classList = { contains: (c) => set.has(c), add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), toggle: (c, on = !set.has(c)) => { if (on) set.add(c); else set.delete(c); return on; } }; }
  set innerHTML(h) { this.html = h; }
  get innerHTML() { return this.html; }
  contains() { return false; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  insertAdjacentHTML(where, html) { this.added.push(html); this.onAdd?.(html); }
  getBoundingClientRect() { return { left: 900, right: 1000, top: 100, bottom: 140, width: 100, height: 40 }; }
  focus() {}
  addEventListener() {}
}
const CORE = NO_TYPES ? {} : await load(`${DASH}lib/threads-core-rules.ts`);
const { threadsCoreState } = NO_TYPES ? {} : await load(`${DASH}views/threads-core/state.ts`);
const { threadsPanelState } = NO_TYPES ? {} : await load(`${DASH}views/threads-panel/state.ts`);
const { threadState } = NO_TYPES ? {} : await load(`${DASH}views/thread/state.ts`);
if (!NO_TYPES) CORE.wireThreadsCore({ threadsCoreState });
const TL0 = NO_TYPES ? null : { ...threadsPanelState.TL };
const words = (k) => String(k).replace(/_/g, ' ');

// what the cut functions read from the other views: fakes that name themselves, the real rules and the real parts
function world(over = {}) {
  const els = new Map();
  const el = (id) => { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); };
  Object.assign(threadsPanelState.TL, { ...TL0, threads: [], raw: [], pend: [], typed: {}, open: null, draft: null });
  if (threadsPanelState.TL.chipOff) threadsPanelState.TL.chipOff = new Set();
  Object.assign(threadState.TH, { th: 'inbox', t: null, i: null });
  const fake = (n) => (...a) => `[${n}${a.length && typeof a[0] === 'string' ? ` ${esc(a[0])}` : ''}]`;
  const nothing = () => {};
  parts.wireSubjectHead?.({ esc, words, tWhere: CORE.tWhere });
  parts.wireSessionLine?.({ tlTyping: (t) => (t?.working ? '<div class="tl-typing">…</div>' : '') });
  const ctx = {
    ...CORE, ...parts, threadsCoreState, threadsPanelState, threadState, esc, words, console, JSON, setTimeout, clearInterval, setInterval: () => 1, Date, CSS: { escape: (s) => s },
    els, tlEl: el, $: el, shell: { DATA: { questions: [], ooda: { goals: [{ id: 'g-1', title: 'Goal' }], reasons: [] } } }, viewer: () => null,
    attachmentsState: { ANSWERED: new Map(), REFUSED: new Map() }, viewerState: { AV: null, TS: { kind: null } }, wordsState: { CHANNEL_WORDS: {} },
    document: { getElementById: el, activeElement: null, visibilityState: 'visible', createElement: () => new El(), querySelector: () => null, querySelectorAll: () => [] },
    scrollX: 0, scrollY: 0, innerWidth: 1440, innerHeight: 900, location: { hash: '#overview' }, getComputedStyle: () => ({ maxHeight: '600', paddingBottom: '0', borderBottomWidth: '0' }),
    who: (w) => `the agent on ${w}`, ticketMap: () => new Map([['kit-1-a', {}]]), when: (a) => `WHEN ${a}`, thAgo: () => '3 h', isFilled: (t, f) => !!(f?.length && t === '1 file dropped'),
    chipsHtml: (f) => (f.length ? `<div class="chips">${f.length}</div>` : ''), linkify: esc, qblock: esc, qinline: esc, tlRef: (r) => `<span class="tl-ref">${esc(r)}</span>`, tlTyping: (t) => (t?.working ? '<div class="tl-typing">…</div>' : ''),
    dataAnswered: () => null, qNowAnswer: () => null, questionCard: fake('questionCard'), compoundBox: ({ key, field, button }) => `<div class="cbox" data-key="${esc(key)}">${field}${button}</div>`,
    nrKey: () => null, nrOf: () => null, NR_NONE: '', tNoteState: () => null, tState: (t) => (t.waiting === 'owner' ? 'you' : 'wait'), TH_MARK: { you: ['y', 'Your move'], wait: ['w', 'Waiting'] }, avShowMe: { to: () => false }, tShot: fake('shot'), thGone: () => false,
    thCurrent: () => null, presence: { live: () => false }, askShown: () => null, askArmed: () => true, askEscCancels: () => true, tlProposal: (t) => t?.ready ?? null, tlBarBtn: nothing, tlBarWatch: nothing, tlResolveForm: fake('resolve'), tlOpenWarn: () => '',
    avStep: { off: null, unseen: () => false, watch: nothing, stays: () => false }, tlSeen: nothing, oaSig: () => null, tlHome: () => null, tlSuggOf: () => null, tlRowOf: () => null, tArtFpNow: () => null, threadHeld: null,
    tlDraw: nothing, tlHide: nothing, tlDraftPrune: nothing, tlOpen: nothing, tlRelay: nothing, thRoute: nothing, thAdopt: nothing, inboxTitle: nothing, hubCountsPost: nothing, askSet: nothing, thWidth: () => 400, inInbox: () => false, tlInboxHome: () => false, tlVisible: () => true, tlTargetRect: () => null,
    AbortSignal: { timeout: () => null }, threadsTabs: {}, TERM: {}, feedAsks: (t) => (t.questions || []).filter((q) => q.status === 'open'),
    flash: nothing, unflash: nothing, toast: nothing, ...over,
  };
  ctx.window = ctx.window ?? ctx;
  ctx.els = els;
  return vm.createContext(ctx);
}
// every name a file imports that the world has no fake of: a function that does nothing
const imported = (file) => [...read(`${DASH}${file}`).matchAll(/^import \{([^}]*)\} from/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim().split(/\s+as\s+/).pop()).filter(Boolean));
const run = (ctx, code, ...names) => vm.runInContext(`${code}\n;({ ${names.join(', ')} })`, ctx);

// ---- same markup ----
const TURN = { refs: [], files: [], at: AT };
const THREAD = {
  id: 't-1', title: 'A <thread>', status: 'open', waiting: 'owner', activity_at: AT, subject: { kind: 'item', ref: 'goal:g-1', quote: 'Goal' },
  questions: [{ id: 'q-1', status: 'answered', question: 'Which?', links: [] }],
  turns: [
    { ...TURN, id: 'u-1', by: 'owner', text: 'one <b>' },
    { ...TURN, id: 'u-2', by: 'supervisor', text: 'two', refs: ['goal:g-1'] },
    { ...TURN, id: 'u-3', by: 'owner', text: '1 file dropped', files: [{ name: 'a' }], person: { name: 'Pat' }, via_label: 'a laptop' },
    { ...TURN, id: 'u-4', by: 'supervisor', writer: 'kit-1-a', text: '', question: 'q-1' },
    { ...TURN, id: 'u-5', by: 'supervisor', text: 'five' },
  ],
};
const PAGE_AT = { kind: 'page', view: '#board', at: { x: 1, y: 2 }, quote: 'Board' }, ART = { kind: 'artifact', slug: 'mock', at: 'main', fp: 'f1' };
const CTXS = { 'an item': THREAD.subject, 'a page': PAGE_AT, 'an artifact': ART, 'no subject': null };
const turns = (t, ...a) => { const c = world(); return run(c, cut('views/thread/thread.ts', 'tlQuestion', 'tlDone', 'tlTurnBody', 'tlTurns'), 'tlTurns').tlTurns(t, ...a); };
const ctxHead = (s, note) => { const c = world(); return run(c, cut('views/threads-panel/panel.ts', 'tlCtx'), 'tlCtx').tlCtx(s, 'A <thread>', note); };
// the card's body over elements that record what is written: each one's HTML, words and hidden
// o.qv: the card is in a question's view; o.expanded: its head is a <details> the owner opened before this draw, and
// o.seen gets the context after it
function body(t, o = {}) {
  const c = world();
  c.els.set('tl-card', Object.assign(new El('tl-card'), { parentElement: new El() }));
  if (o.qv) c.els.get('tl-card').parentElement.classList.add('qv-chat-slot');
  if (o.expanded) {
    const head = c.tlEl('tl-c-ctx');
    head.html = '<details open><summary>A thread</summary></details>';
    head.querySelector = (s) => (s === 'details' && /<details/.test(head.html) ? { get open() { return true; }, set open(v) { head.reopened = v; } } : null);
  }
  const bar = new El('tl-c-bar'), absent = new Set(['tl-c-qa', 'tl-c-qaback', 'tl-outcome', 'tl-c-nr']);
  const note = Object.assign(new El('tl-c-note'), { children: [new El(), new El()] });
  c.els.set('tl-c-bar', bar); c.els.set('tl-c-note', note);
  const el = c.tlEl;
  c.tlEl = (id) => (absent.has(id) ? null : el(id));
  const head = new El('tl-bar-h');
  bar.querySelector = (s) => (s.includes('.tl-bar-h') ? head : null);
  bar.onAdd = head.onAdd = (html) => { const id = /id="([^"]+)"/.exec(html)?.[1]; absent.delete(id); el(id).hidden = / hidden/.test(html); };
  const code = cut('views/thread/thread.ts', 'tlQuestion', 'tlDone', 'tlTurnBody', 'tlTurns', 'tlCardBody') + cut('views/threads-panel/panel.ts', 'tlCtx');
  run(c, code, 'tlCardBody').tlCardBody(t);
  o.seen?.(c);
  const seen = [...c.els].filter(([id]) => id.startsWith('tl-') && id !== 'tl-card' && !['tl-c-qa', 'tl-c-qaback'].includes(id)).sort(([a], [b]) => a.localeCompare(b));
  return [`<bar ${[...bar.cls].sort().join(' ')}>${bar.added.join('')}${head.added.join('')}</bar>`, ...seen.map(([id, e]) => `<el id="${id}"${e.hidden ? ' hidden' : ''}>${e.html || esc(e.textContent)}</el>`)].join('');
}
const ask = (q) => { const c = world({ askShown: () => q }); return run(c, cut('views/thread/thread.ts', 'askHtml'), 'askHtml').askHtml(); };
const rowCode = () => cut('views/threads-panel/panel.ts', 'thRow', 'thListHtml') + cut('views/threads-panel/feed.ts', 'feedThread', 'feedRowHtml');
const rows = (f, over) => { const c = world(over); return f(run(c, rowCode(), 'thRow', 'thListHtml', 'feedThread', 'feedRowHtml')); };
function pins() {
  let got = null;
  const c = world({ tlTargetRect: () => ({ left: 10, right: 110, top: 20, bottom: 60 }), tlHeld: () => false, tlPinsInto: (_b, p) => { got = p; }, tsWatch() {}, tsPins() {} });
  threadsPanelState.TL.threads = [THREAD];
  run(c, cut('views/thread/thread.ts', 'tlPins'), 'tlPins').tlPins();
  return JSON.stringify(got);
}
// each case: the stubs it goes through, and what it draws
const TURNS = ['qaTurn', 'liveIs', 'tlAnswersHtml', 'copyLinkButton'];
const CASES = {
  turns: [TURNS, () => turns(THREAD)],
  'turns, with questions folded': [TURNS, () => turns(THREAD, true)],
  "a pending thread's turns": [TURNS, () => turns({ ...THREAD, id: 'pending-1', questions: [], turns: [{ ...TURN, by: 'owner', text: 'hi', pending: true }] }, true)],
  'the frame': [[], () => run(world(), cut('views/threads-panel/panel.ts', 'tlCardFrame'), 'tlCardFrame').tlCardFrame()],
  ...Object.fromEntries(Object.entries(CTXS).flatMap(([k, s]) => [[`the head, ${k}`, [['sjCard'], () => ctxHead(s, '')]], [`the head, ${k}, with a note`, [['sjCard'], () => ctxHead(s, 'changed since')]]])),
  'the body': [[...TURNS, 'sjCard', 'qaOf'], () => body(THREAD)],
  'the body, an outcome proposed': [[...TURNS, 'sjCard', 'qaOf'], () => body({ ...THREAD, ready: { at: LATER, outcome: 'Done' } })],
  'the body, resolved': [[...TURNS, 'sjCard', 'qaOf'], () => body({ ...THREAD, status: 'resolved', outcome: 'Done' })],
  'a row': [['sjPeek'], () => rows(({ thRow }) => thRow(THREAD, new Map([['t-1', 1]])))],
  "the feed's row": [['sjPeek', 'tlDot'], () => rows(({ feedThread }) => feedThread(THREAD, new Map()).html)],
  "the feed's row, replying": [['sjPeek', 'tlDot'], () => rows(({ feedThread }) => feedThread({ ...THREAD, working: true }, new Map()).html)],
  "the feed's question row": [[], () => rows(({ feedRowHtml }) => ['#goal/g-1', null].map((chipHref) => feedRowHtml({ key: 'q:q-1', el: 'q-q-1', k: 'Question', chip: 'A <goal>', chipHref, at: AT, title: 'Which?', last: 'one', ask: true, st: 'you' })).join('\n'))],
  'the back row': [['copyLinkButton'], () => rows(({ thListHtml }) => thListHtml(), { thCurrent: () => THREAD })],
  pins: [['liveIs'], () => pins()],
  "the terminal's question": [[], () => ask({ kind: 'menu', digest: 'd1', token: 'k', question: 'Go?', hint: 'Esc to cancel', options: [{ n: 1, label: 'Yes' }] })],
  "the terminal's limit": [[], () => ask({ kind: 'limit', text: 'stopped' })],
};
// what main (9a0fe64b8) draws for each, before the seam
const BEFORE = {
  "turns": "<div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "turns, with questions folded": "<div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "a pending thread's turns": "<div class=\"tl-turn owner\"><div class=\"tl-text\">hi</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "the frame": "<div class=\"tl-head\"><button type=\"button\" class=\"linkish\" id=\"tl-c-nr\" hidden></button><span class=\"tl-title\" id=\"tl-c-title\"></span><span class=\"grow\"></span><button type=\"button\" class=\"ghost\" data-tl-close aria-label=\"Close\">×</button></div>\n  <div id=\"tl-c-ask\"></div><div id=\"tl-c-ctx\"></div><div class=\"tl-turns\" id=\"tl-c-turns\"></div>\n  <div class=\"tl-compose tl-bar\" id=\"tl-c-bar\"><div class=\"tl-bar-h\"><div class=\"tl-st small muted\"><span id=\"tl-c-state\" role=\"status\" aria-live=\"polite\"></span></div><span id=\"tl-c-prop\" class=\"tl-prop\" hidden>An outcome is proposed</span><span id=\"tl-c-acts\"></span></div><div id=\"tl-c-ready\"></div><div class=\"tl-reply\"><div class=\"cbox\" data-key=\"\"><textarea id=\"tl-c-text\" rows=\"1\" placeholder=\"Message\"></textarea><button type=\"button\" data-tl-send>Send</button></div></div><div class=\"row-inline\"><span class=\"small dim\" id=\"tl-c-bytes\"></span><span class=\"grow\"></span><span class=\"err\" id=\"e-tl\"></span></div></div>",
  "the head, an item": "<details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details>",
  "the head, an item, with a note": "<details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · changed since</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details>",
  "the head, a page": "<details class=\"tl-ctx\"><summary><i class=\"icon-map-pin\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Board</span></summary><div class=\"kv\"><span>view</span><code>#board</code><span>at</span><code>{&quot;x&quot;:1,&quot;y&quot;:2}</code><span>quote</span><code>Board</code></div></details>",
  "the head, a page, with a note": "<details class=\"tl-ctx\"><summary><i class=\"icon-map-pin\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Board · changed since</span></summary><div class=\"kv\"><span>view</span><code>#board</code><span>at</span><code>{&quot;x&quot;:1,&quot;y&quot;:2}</code><span>quote</span><code>Board</code></div></details>",
  "the head, an artifact": "<details class=\"tl-ctx\"><summary><i class=\"icon-map-pin\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">mock</span></summary><div class=\"kv\"><span>slug</span><code>mock</code><span>at</span><code>main</code><span>fp</span><code>f1</code></div></details>",
  "the head, an artifact, with a note": "<details class=\"tl-ctx\"><summary><i class=\"icon-map-pin\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">mock · changed since</span></summary><div class=\"kv\"><span>slug</span><code>mock</code><span>at</span><code>main</code><span>fp</span><code>f1</code></div></details>",
  "the head, no subject": "<details class=\"tl-ctx\"><summary><i class=\"icon-message-circle\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">no subject</span></summary></details>",
  "the head, no subject, with a note": "<details class=\"tl-ctx\"><summary><i class=\"icon-message-circle\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">no subject · changed since</span></summary></details>",
  "the body": "<bar ></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-resolve>Resolve</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\" hidden></el><el id=\"tl-c-state\"></el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "the body, an outcome proposed": "<bar res></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-resolve>Resolve</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\"></el><el id=\"tl-c-ready\">[resolve]</el><el id=\"tl-c-state\"></el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "the body, resolved": "<bar ></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-reopen>Reopen</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\" hidden></el><el id=\"tl-c-state\">Resolved: Done. Writing reopens it.</el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "a row": "<li><button type=\"button\" class=\"th-row st-you\" data-tl-open=\"t-1\"><span class=\"th-st y\" role=\"img\" aria-label=\"Your move\" title=\"Your move\"></span><span class=\"th-s\"><span class=\"pinchip\">1</span><span class=\"th-where\">Goals</span></span><span class=\"th-tm\">3 h</span><span class=\"th-w\">A &lt;thread&gt;</span></button></li>",
  "the feed's row": "<li><button type=\"button\" class=\"th-row st-you\" data-feed=\"thread:t-1\" data-tl-open=\"t-1\"><span class=\"th-st y\" role=\"img\" aria-label=\"Your move\" title=\"Your move\"></span><span class=\"th-s\"><span class=\"k k-thread\">Thread</span><span class=\"th-where sj-chip\">Goals</span></span><span class=\"th-tm\">3 h</span><span class=\"th-w\">A &lt;thread&gt;</span><span class=\"th-last\">Supervisor: five</span></button></li>",
  "the feed's row, replying": "<li><button type=\"button\" class=\"th-row st-you\" data-feed=\"thread:t-1\" data-tl-open=\"t-1\"><span class=\"th-st y\" role=\"img\" aria-label=\"Your move\" title=\"Your move\"></span><span class=\"th-s\"><span class=\"k k-thread\">Thread</span><span class=\"th-where sj-chip\">Goals</span></span><span class=\"th-tm\">3 h</span><span class=\"th-w\">A &lt;thread&gt;</span><span class=\"th-last\">Supervisor is replying…</span></button></li>",
  "the feed's question row": "<li><button type=\"button\" class=\"th-row st-you\" data-feed=\"q:q-1\" data-feed-el=\"q-q-1\"><span class=\"th-s\"><span class=\"k\">Question</span><span class=\"sj-chip\">A &lt;goal&gt;</span></span><span class=\"th-tm\">3 h</span><span class=\"th-w\">Which?</span><span class=\"th-last ask\">one</span></button></li>\n<li><button type=\"button\" class=\"th-row st-you\" data-feed=\"q:q-1\" data-feed-el=\"q-q-1\"><span class=\"th-s\"><span class=\"k\">Question</span><span class=\"sj-chip\">A &lt;goal&gt;</span></span><span class=\"th-tm\">3 h</span><span class=\"th-w\">Which?</span><span class=\"th-last ask\">one</span></button></li>",
  "the back row": "<div class=\"th-back\"><button type=\"button\" class=\"ghost icon-btn\" data-tl-back aria-label=\"Back to the threads\" title=\"Back to the threads\"><i class=\"icon-arrow-left\" aria-hidden=\"true\"></i></button><span class=\"th-bt\">A &lt;thread&gt;</span></div>",
  "pins": "[{\"id\":\"t-1\",\"cls\":\"tl-pin\",\"left\":\"100px\",\"top\":\"10px\",\"label\":\"Thread 1\",\"html\":\"1\"}]",
  "the terminal's question": "<div class=\"card ask\" data-ask=\"d1\"><div><i class=\"icon-triangle-alert\" aria-hidden=\"true\"></i> <b>The supervisor's terminal is asking</b></div>\n    <pre class=\"ask-q\">Go?</pre>\n    <div class=\"ask-opts\"><button type=\"button\" class=\"ghost\" data-ask-option=\"1\">1. Yes</button><button type=\"button\" class=\"ghost\" data-ask-esc>Esc</button></div>\n    <div class=\"small muted ask-hint\">Esc to cancel</div>\n    <div class=\"small muted\">Your click sends that option's number, or Esc, to the terminal and nothing else. Words in a thread never answer it; they wait until it is answered.</div><div class=\"err small\"></div></div>",
  "the terminal's limit": "<div class=\"card ask\" data-ask-kind=\"limit\"><div><i class=\"icon-triangle-alert\" aria-hidden=\"true\"></i> <b>The supervisor is stopped at a usage limit</b></div>\n    <pre class=\"ask-q\">stopped</pre>\n    <div class=\"small muted\">Nothing to click here. With account rotation set up, the dashboard restarts it once an account has room; otherwise answer it in the terminal. Messages for the supervisor wait until it is answered; words in a thread never answer it.</div><div class=\"err small\"></div></div>",
};
// the page's own changes to what is drawn, each with its PR: from main's string to the seam's. Nothing else may differ
const QA = '<div id="tl-c-qa"></div>', QA_BACK = '<button type="button" class="ghost" id="tl-c-qaback" data-qa-back hidden><i class="icon-arrow-left" aria-hidden="true"></i>Back</button>';
const IDS = THREAD.turns.map((u) => u.id);
const EDITS = {
  "a turn's id (#1155)": (s, name) => { let i = 0; return name.startsWith('a pending') ? s : s.replace(/<div class="tl-turn (?:owner|supervisor)"/g, (m) => `${m} data-u="${IDS[i++]}"`); },
  "the session's badge (#1216)": (s) => s.replace('id="tl-c-title"></span>', '$&<span class="tl-badge small" id="tl-c-badge" hidden></span>'),
  'the Terminal button (#1216)': (s) => s.replace('<button type="button" class="ghost" data-tl-close', '<button type="button" class="ghost mini" data-tl-term hidden title="This thread\'s agent, in its own terminal">Terminal</button>$&'),
  'the spot slot (#1216)': (s) => s.replace('<div class="tl-reply">', '<div id="tl-c-spot"></div>$&'),
  'the chip slot (#830)': (s) => s.replace('<div class="tl-reply">', '<div id="tl-c-chip"></div>$&'),
  "the bar's question slot (#926)": (s) => s.replace('</bar>', `${QA}$&`),
  'Back to the question (#926)': (s) => s.replace('</bar>', `${QA_BACK}$&`),
  'one line for no subject (#925)': (s) => s.replace(/<details class="tl-ctx"><summary>(<i class="icon-message-circle"[^]*?)<\/summary><\/details>/, '<div class="tl-ctx tl-ctx-line">$1</div>'),
  "the goal chip's link (#925)": (s, name) => (name === "the feed's question row" ? s.replace('<span class="sj-chip">', '<span class="sj-chip" data-sj-peek="#goal/g-1">') : s),
  "the question's error line gone (#1244)": (s) => s.replace('<div class="err small"></div>', ''),
};
const edited = (name, without = null) => Object.entries(EDITS).reduce((s, [n, f]) => (n === without ? s : f(s, name)), BEFORE[name]);
// The one thing set aside is whitespace alone between two tags: an empty part leaves its line's.
const norm = (x) => x.replace(/>\s+</g, '><');
if (PRINT) {
  for (const [name, [, draw]] of Object.entries(CASES)) console.log(`  ${JSON.stringify(name)}: ${JSON.stringify(draw())},`);
  process.exit(0);
}
for (const [name, [through, draw]] of Object.entries(CASES)) {
  const filled = () => through.filter((n) => !unfilled.has(n));
  test(`same markup: ${name}`, (t) => {
    if (fs.existsSync(path.join(ROOT, `${PARTS}live.ts`)) && filled().length) return void t.skip(`filled: ${filled().join(', ')}`);
    assert.equal(norm(draw()), norm(edited(name)));
  });
}
test('same markup: every named edit is in some case, and leaving it out, a changed word or a changed attribute is seen', () => {
  for (const n of Object.keys(EDITS)) assert.ok(Object.keys(CASES).some((c) => norm(edited(c, n)) !== norm(edited(c))), n);
  assert.notEqual(norm('<a>one word</a>'), norm('<a>one other</a>'));
  assert.notEqual(norm('<a class="a">x</a>'), norm('<a class="b">x</a>'));
  assert.notEqual(norm('<a>one word</a>'), norm('<a>one  word</a>'));
  assert.equal(norm('<a>x</a>\n  <b>y</b>'), '<a>x</a><b>y</b>');
});

// ---- behaviour ----
test('feedDraw and thBack are on the page, once each', () => {
  const all = fs.readdirSync(path.join(ROOT, DASH), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => read(`${DASH}${f}`)).join('\n');
  for (const n of ['feedDraw', 'thBack']) assert.equal(all.split(`expose('${n}', ${n})`).length, 2, n);
});
test("a published tree's artifact keeps its tree in the address (#1062)", async () => {
  const { artHref } = await load(`${DASH}lib/words-plain.ts`);
  assert.equal(artHref('mock', 'tree:abc'), '#artifact/tree/abc/mock');
  assert.equal(artHref('mock', 'main'), '#artifact/main/mock');
  assert.equal(artHref('mock', 'kit-1-a'), '#artifact/wt/kit-1-a/mock');
  const go = (AV) => {
    const c = world({ artHref, viewerState: { AV, TS: {} } });
    run(c, cut('views/threads-panel/panel.ts', 'tlGoTo'), 'tlGoTo').tlGoTo({ kind: 'artifact', slug: 'mock', at: 'tree:abc' });
    return c.location.hash;
  };
  assert.equal(go(null), '#artifact/tree/abc/mock', 'the version the thread is on');
  assert.equal(go({ slug: 'mock', at: 'main' }), '#artifact/tree/abc/mock', 'another version is up');
  assert.equal(go({ slug: 'mock', at: 'tree:abc' }), '#overview', 'it is up already');
});
test("a draft finds its Inbox card again after a redraw, only among the Inbox's own (#941)", () => {
  const draw = (here) => {
    const c = world();
    const gone = Object.assign(new El('k-1'), { isConnected: false }), again = new El('k-1'), planted = new El('k-1');
    c.els.set('k-1', planted); // a copy of the id elsewhere on the page
    for (const id of ['questions', 'answered']) c.els.set(id, Object.assign(new El(id), { querySelector: (s) => (id === here && s === ':scope > [id="k-1"]' ? again : null) }));
    threadsPanelState.TL.draft = { subject: { kind: 'item', ref: 'lesson:l-1' }, el: gone, px: 5, py: 5 };
    run(c, cut('views/thread/thread.ts', 'tlPlaceCard'), 'tlPlaceCard').tlPlaceCard(null);
    const el = threadsPanelState.TL.draft.el;
    return el === again ? 'again' : el === gone ? 'gone' : 'planted';
  };
  assert.equal(draw('questions'), 'again');
  assert.equal(draw('answered'), 'again');
  assert.equal(draw('nowhere'), 'gone');
});
test("a refused answer to the terminal's question is shown, and a taken one said (#1244)", async () => {
  const answer = async (fetch) => {
    const said = [], on = {}, q = { kind: 'menu', digest: 'd1', token: 'k', options: [{ n: 1, label: 'Yes' }] };
    const c = world({ askShown: () => q, askDraw() {}, tlRefresh() {}, fetch, setTimeout() {}, ASK_NOTE_MS: 1, flash: (o) => said.push(['flash', o.key, o.tone, o.text, o.at]), toast: (t, o) => said.push(['toast', t, o?.mono]), win: () => c });
    for (const n of imported('views/thread/boot.ts')) if (!(n in c)) c[n] = () => {};
    c.document.addEventListener = (type, f) => { on[type] ??= f; };
    c.window.addEventListener = () => {};
    Object.assign(threadState.ASK, { busy: false });
    run(c, cut('views/thread/boot.ts', 'bootThread'), 'bootThread').bootThread();
    const b = { disabled: false, dataset: { askOption: '1' }, closest: (s) => (s === '[data-ask]' ? { dataset: { ask: 'd1' } } : s === '#threads' ? {} : null) };
    await on.click({ target: { closest: (s) => (s.includes('data-ask-option') ? b : null) } });
    assert.equal(threadState.ASK.busy, false, 'the buttons are back');
    return said;
  };
  assert.deepEqual(await answer(async () => ({ ok: false, status: 409, json: async () => ({ error: 'another question now' }) })), [['flash', 'ask', 'error', 'another question now', 'threads']]);
  assert.deepEqual(await answer(async () => { throw new Error('down'); }), [['flash', 'ask', 'error', 'The dashboard did not answer; look at the terminal before trying again.', 'threads']]);
  assert.deepEqual(await answer(async () => ({ ok: true, json: async () => ({ out: 'answered: 1. Yes' }) })), [['toast', "Sent to the supervisor's terminal", '1. Yes']]);
});
test("Not yet and Reopen send the turn shown with them (#830)", async () => {
  const acts = [], on = [];
  const c = world({ tlAct: (...a) => acts.push(a), tShown: (t) => ({ shown: t.turns.at(-1).id }), askDraw() {} });
  for (const n of imported('views/thread/boot.ts')) if (!(n in c)) c[n] = () => {};
  c.document.addEventListener = (type, f) => { if (type === 'click') on.push(f); };
  c.window.addEventListener = () => {};
  threadsPanelState.TL.threads = [THREAD];
  threadsPanelState.TL.open = 't-1';
  run(c, cut('views/thread/boot.ts', 'bootThread'), 'bootThread').bootThread();
  const press = async (attr) => { for (const f of on) await f({ target: { closest: (s) => (s === `[${attr}]` ? {} : null) }, preventDefault() {} }); };
  await press('data-tl-notyet');
  await press('data-tl-reopen');
  assert.deepEqual(JSON.parse(JSON.stringify(acts)), [['thread-say', { id: 't-1', text: 'Not yet', shown: 'u-5' }], ['thread-reopen', { id: 't-1', shown: 'u-5' }]]);
});
test('a Shift-click with a thread open starts a new thread until kit-1769 draws the spot (#1216)', async (t) => {
  if (parts.tlSessions && !unfilled.has('tlSessions')) return void t.skip('filled: tlSessions');
  const hitOn = async (over = {}) => {
    const c = world({ fetch: async () => ({ ok: true, json: async () => ({ threads: [THREAD], supervisor: {}, sessions: { 't-1': { state: 'working' } } }) }), parseSettingView: () => null, parseSuggView: () => null, ...over });
    const f = run(c, cut('views/threads-panel/panel.ts', 'tlRefresh', 'tlStart'), 'tlRefresh', 'tlStart');
    threadsPanelState.TL.threads = [THREAD];
    threadsPanelState.TL.have = 0;
    threadsPanelState.TL.open = 't-1';
    await f.tlRefresh();
    threadsPanelState.TL.open = 't-1';
    f.tlStart({ subject: { kind: 'artifact', slug: 'mock', at: 'main', path: 'index.html', point: { x: 1, y: 2 } }, title: 'A spot', x: 3, y: 4 });
    return threadsPanelState.TL;
  };
  const TL = await hitOn();
  assert.equal(TL.draft?.subject?.slug, 'mock', 'a new thread is started');
  assert.equal(TL.spot ?? null, null, 'no spot is set');
  // the sessions given through, the same click would set a spot nothing shows
  if (parts.tlSessions) assert.equal((await hitOn({ tlSessions: (m) => m })).draft, null);
});

// the Send, its module imported alone and wired with fakes
let seq = 0;
async function send({ text = 'hello', thread = THREAD, els = {} } = {}) {
  const m = await import(`${pathToFileURL(path.join(ROOT, `${DASH}lib/thread-send.ts`)).href}?${++seq}`);
  const notes = cut('views/viewer/notes/index.ts', 'tShown', 'tClientId', 'tTooLong');
  const N = run(world({ tBytes: CORE.tBytes, Uint8Array, Math, globalThis: { crypto: globalThis.crypto } }), notes, 'tShown', 'tClientId', 'tTooLong');
  const pressed = [];
  const el = { 'tl-c-text': { value: text }, 'e-tl': { textContent: '' }, 'tl-card': { dataset: { key: thread.id }, hidden: false }, ...els };
  const TL = threadsPanelState.TL;
  Object.assign(TL, { ...TL0, threads: [thread], pend: [], open: thread.id, draft: null, retry: null, spot: null, typed: {} });
  const nothing = () => {};
  const wires = {
    ...N, threadsPanelState, threadState, threadsCoreState, viewerState: { TS: {} }, tlEl: (id) => el[id] ?? null, sendable: () => ({ files: [] }), tBytes: CORE.tBytes, tLine: CORE.tLine, tPendingTurn: CORE.tPendingTurn, tPendId: CORE.tPendId,
    press: (key, o) => pressed.push({ key, ...o }), tHad: () => 0, filesWords: () => '', tsFrame: () => null, qvRef: () => null, tlDraftKey: (k) => k,
    ...Object.fromEntries(['lsDel', 'moveAttach', 'putAttach', 'takeAttach', 'tlBytes', 'tlDraftSet', 'tlDraw', 'tlRefresh', 'tlRelay'].map((n) => [n, nothing])),
    ...Object.fromEntries(['tlChip', 'tAnswering', 'tlChipHeld', 'tlChipMove', 'tlChipBack', 'tlChipSent', 'headU', 'uDrop'].filter((n) => parts[n]).map((n) => [n, parts[n]])),
  };
  for (const [k, v] of Object.entries(wires)) { try { m.wireThreadSend({ [k]: v }); } catch {} } // a name the module doesn't take yet
  return { el, TL, pressed, go: (words) => { el['tl-c-text'].value = words; m.tlSend(); return pressed[pressed.length - 1]; } };
}

test('the same words sent again after a failure carry the same Send id, and the turn shown (#830)', async () => {
  const s = await send();
  const first = s.go('hello'), body1 = first.build().body;
  assert.match(String(body1.client), /^c-[0-9a-f]{32}$/);
  assert.equal(body1.shown, 'u-5', 'the newest turn shown');
  first.apply(); first.undo();
  const again = s.go('hello');
  assert.equal(again.build().body.client, body1.client, 'the same words');
  again.apply(); again.undo();
  const other = s.go('hello there');
  assert.notEqual(other.build().body.client, body1.client, 'other words');
  other.apply(); other.undo(); other.onError('this Send id was already used for other words');
  assert.notEqual(s.go('hello there').build().body.client, other.build().body.client, 'an id the server refused');
});
test("a message too long to keep is refused in the page's words (#967)", async () => {
  const s = await send();
  for (const words of ['x'.repeat(threadsCoreState.T_TURN_MAX + 10), '"'.repeat(threadsCoreState.T_TURN_MAX - 1)]) {
    s.el['e-tl'].textContent = '';
    s.go(words);
    assert.match(s.el['e-tl'].textContent, /^That message is too long to send: shorten it by about \d+ characters .*nothing was sent\.$/);
  }
  assert.equal(s.pressed.length, 0);
  assert.equal(CORE.tRoom?.('"'.repeat(1900)), threadsCoreState.T_TURN_MAX, 'the count reaches its limit where the Send is refused');
});
test('a Send on its way past 5 seconds says how long, until the server answers (#1295)', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const s = await send();
  const p = s.go('hello'), err = s.el['e-tl'];
  p.apply();
  t.mock.timers.tick(4000);
  assert.equal(err.textContent, '');
  t.mock.timers.tick(3000);
  assert.equal(err.textContent, "Still sending: 7 s so far. The server hasn't answered yet.");
  globalThis.window = { unflash() {} };
  try { p.onOk({ out: 't-1\n' }); } finally { delete globalThis.window; }
  assert.equal(err.textContent, '');
  t.mock.timers.tick(5000);
  assert.equal(err.textContent, '', 'and stays gone');
});

// final-1 F1: until kit-1761 fills sjCard, the head is today's <details>; tlCtx gives '' in a question's view, so a head
// expanded before the view opened has no <details> after the redraw, and the page's line, unguarded, throws there
test("a question's view opened on a thread whose head was expanded draws its turns (final-1 F1)", () => {
  let ctx = null;
  const out = body(THREAD, { qv: true, expanded: true, seen: (c) => { ctx = c; } });
  assert.equal(ctx.els.get('tl-c-ctx').html, '', "in a question's view the head is empty");
  assert.match(out, /<el id="tl-c-turns">.*u-1.*<\/el>/, 'the turns are drawn, after the head');
  // outside a view the expanded head is opened again, as the page does
  if (!unfilled.has('sjCard')) return;
  body(THREAD, { expanded: true, seen: (c) => { ctx = c; } });
  assert.equal(ctx.els.get('tl-c-ctx').reopened, true, 'the head opened again after the redraw');
});

// final-1 F2: today's thread head and the feed's "replying" rest on these two calls; the seam test makes its own, so it
// reads that the app makes them, at the top level of views/thread/wire.ts, with what today's output needs
test('thread/wire.ts gives the subject card and the session line what today draws with', () => {
  const src = read(`${DASH}views/thread/wire.ts`);
  assert.match(src, /^wireSessionLine\(\{ tlTyping: \(\.\.\.a: Loose\[\]\) => \(tlTyping as Loose\)\(\.\.\.a\) \}\);$/m, 'wireSessionLine({ tlTyping })');
  const head = /^wireSubjectHead\(\{\n([\s\S]*?)\n\}\);$/m.exec(src);
  assert.ok(head, 'wireSubjectHead({ … }) at the top level');
  for (const n of ['esc', 'words', 'tWhere']) assert.match(head[1], new RegExp(`^  ${n}: \\(\\.\\.\\.a: Loose\\[\\]\\) => \\(${n} as Loose\\)\\(\\.\\.\\.a\\),$`, 'm'), `wireSubjectHead gives ${n}`);
});
