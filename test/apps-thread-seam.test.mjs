// kit-1758: the thread seam (thread-parts@1). The app's thread card, Threads panel and Inbox feed call the parts several
// ports need; a part not yet ported is a stub.
//   stubs        each stub still unfilled does nothing, or what the app did before the seam where nothing would have
//                broken that; the names still unfilled are printed. A port that fills one takes its name out of its
//                file's UNFILLED (THREAD_UNFILLED in the two files page-parts@1 made), keeps it exported with the same
//                parameters, and brings its own tests.
//   same markup  with the stubs unfilled, the thread card's parts are the ones drawn before the seam (BEFORE, from main at
//                9a0fe64b8) but for EDITS, the page's own changes to them, each with its PR. A case whose stub is filled by
//                now skips, saying which.
//   behaviour    what the page's lines do that a drawn string doesn't show: #941, #1244, #830, #967, #1295.
// A part is loaded by test/lib/load-part.mjs, its imports replaced; a part that fails to load fails its own case.
// The .ts files are read or imported as they are, so a Node that strips no TypeScript types (before 22.18) skips.
//   node test/apps-thread-seam.test.mjs --print-before   prints the strings BEFORE holds, from the code as it is
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPart as sharedLoadPart } from './lib/load-part.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_TYPES = process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)';
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const DASH = 'apps/dashboard/src/', PARTS = `${DASH}views/thread-parts/`;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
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
const turns = (t, ...a) => { const c = world(); return run(c, cut('views/thread/thread.ts', 'tlQuestion', 'tlDone', 'tlTurnBody', 'tlTurns'), 'tlTurns').tlTurns(t, ...a); };
// the card's body over elements that record what is written: each one's HTML, words and hidden
function body(t) {
  const c = world();
  c.els.set('tl-card', Object.assign(new El('tl-card'), { parentElement: new El() }));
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
  const seen = [...c.els].filter(([id]) => id.startsWith('tl-') && id !== 'tl-card' && !['tl-c-qa', 'tl-c-qaback'].includes(id)).sort(([a], [b]) => a.localeCompare(b));
  return [`<bar ${[...bar.cls].sort().join(' ')}>${bar.added.join('')}${head.added.join('')}</bar>`, ...seen.map(([id, e]) => `<el id="${id}"${e.hidden ? ' hidden' : ''}>${e.html || esc(e.textContent)}</el>`)].join('');
}
const ask = (q) => { const c = world({ askShown: () => q }); return run(c, cut('views/thread/thread.ts', 'askHtml'), 'askHtml').askHtml(); };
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
  'the body': [[...TURNS, 'sjCard', 'qaOf'], () => body(THREAD)],
  'the body, an outcome proposed': [[...TURNS, 'sjCard', 'qaOf'], () => body({ ...THREAD, ready: { at: LATER, outcome: 'Done' } })],
  'the body, resolved': [[...TURNS, 'sjCard', 'qaOf'], () => body({ ...THREAD, status: 'resolved', outcome: 'Done' })],
  pins: [['liveIs'], () => pins()],
  "the terminal's question": [[], () => ask({ kind: 'menu', digest: 'd1', token: 'k', question: 'Go?', hint: 'Esc to cancel', options: [{ n: 1, label: 'Yes' }] })],
  "the terminal's limit": [[], () => ask({ kind: 'limit', text: 'stopped' })],
};
// what main (9a0fe64b8) draws for each, before the seam
const BEFORE = {
  "turns": "<div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "turns, with questions folded": "<div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "a pending thread's turns": "<div class=\"tl-turn owner\"><div class=\"tl-text\">hi</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div>",
  "the body": "<bar ></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-resolve>Resolve</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\" hidden></el><el id=\"tl-c-state\"></el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "the body, an outcome proposed": "<bar res></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-resolve>Resolve</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\"></el><el id=\"tl-c-ready\">[resolve]</el><el id=\"tl-c-state\"></el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "the body, resolved": "<bar ></bar><el id=\"tl-c-acts\"><button type=\"button\" class=\"ghost\" data-tl-reopen>Reopen</button></el><el id=\"tl-c-bar\"></el><el id=\"tl-c-ctx\"><details class=\"tl-ctx\"><summary><i class=\"icon-mouse-pointer-click\" aria-hidden=\"true\"></i><b>A &lt;thread&gt;</b><span class=\"muted small\">Goals · not on the page now</span></summary><div class=\"kv\"><span>ref</span><code>goal:g-1</code><span>quote</span><code>Goal</code></div></details></el><el id=\"tl-c-note\"></el><el id=\"tl-c-prop\" hidden></el><el id=\"tl-c-state\">Resolved: Done. Writing reopens it.</el><el id=\"tl-c-text\"></el><el id=\"tl-c-title\">A &lt;thread&gt;</el><el id=\"tl-c-turns\"><div class=\"tl-turn owner\"><div class=\"tl-text\">one &lt;b&gt;</div><div class=\"meta\">You · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">two</div><div class=\"tl-refs\"><span class=\"tl-ref\">goal:g-1</span></div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn owner\"><div class=\"tl-text\"></div><div class=\"chips\">1</div><div class=\"meta\">Pat via a laptop · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"card small tl-q\"><div>Which?</div><div class=\"meta\">answered </div></div><div class=\"meta\">The agent on kit-1-a · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div><div class=\"tl-turn supervisor\"><div class=\"tl-text ctx\">five</div><div class=\"meta\">Supervisor · <span data-age=\"2026-01-01T00:00:00Z\" title=\"WHEN 2026-01-01T00:00:00Z\">3 h</span></div></div></el>",
  "pins": "[{\"id\":\"t-1\",\"cls\":\"tl-pin\",\"left\":\"100px\",\"top\":\"10px\",\"label\":\"Thread 1\",\"html\":\"1\"}]",
  "the terminal's question": "<div class=\"card ask\" data-ask=\"d1\"><div><i class=\"icon-triangle-alert\" aria-hidden=\"true\"></i> <b>The supervisor's terminal is asking</b></div>\n    <pre class=\"ask-q\">Go?</pre>\n    <div class=\"ask-opts\"><button type=\"button\" class=\"ghost\" data-ask-option=\"1\">1. Yes</button><button type=\"button\" class=\"ghost\" data-ask-esc>Esc</button></div>\n    <div class=\"small muted ask-hint\">Esc to cancel</div>\n    <div class=\"small muted\">Your click sends that option's number, or Esc, to the terminal and nothing else. Words in a thread never answer it; they wait until it is answered.</div><div class=\"err small\"></div></div>",
  "the terminal's limit": "<div class=\"card ask\" data-ask-kind=\"limit\"><div><i class=\"icon-triangle-alert\" aria-hidden=\"true\"></i> <b>The supervisor is stopped at a usage limit</b></div>\n    <pre class=\"ask-q\">stopped</pre>\n    <div class=\"small muted\">Nothing to click here. With account rotation set up, the dashboard restarts it once an account has room; otherwise answer it in the terminal. Messages for the supervisor wait until it is answered; words in a thread never answer it.</div><div class=\"err small\"></div></div>",
};
// the page's own changes to what is drawn, each with its PR: from main's string to the seam's. Nothing else may differ
const QA = '<div id="tl-c-qa"></div>', QA_BACK = '<button type="button" class="ghost" id="tl-c-qaback" data-qa-back hidden><i class="icon-arrow-left" aria-hidden="true"></i>Back</button>';
const IDS = THREAD.turns.map((u) => u.id);
const EDITS = {
  "a turn's id (#1155)": (s, name) => { let i = 0; return name.startsWith('a pending') ? s : s.replace(/<div class="tl-turn (?:owner|supervisor)"/g, (m) => `${m} data-u="${IDS[i++]}"`); },
  "the bar's question slot (#926)": (s) => s.replace('</bar>', `${QA}$&`),
  'Back to the question (#926)': (s) => s.replace('</bar>', `${QA_BACK}$&`),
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
