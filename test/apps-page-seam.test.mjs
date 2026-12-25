// kit-1759: the page seam (page-parts@1). The app's shared words, render pass and page boot call the parts several
// ports need; a part not yet ported is a stub.
//   stubs        each stub still unfilled draws nothing, or what the app drew before the seam where nothing would have
//                taken that away; the names still unfilled are printed. A port that fills one takes its name out of
//                its file's UNFILLED, keeps it exported with the same parameters, and brings its own tests.
//   same markup  with the stubs unfilled, the cards the seam's lines draw are the ones drawn before it (BEFORE, from
//                main at 0fb882088). A case whose stub is filled by now skips, saying which: the port's own test has it.
// The .ts files are imported as they are, so a Node that strips no TypeScript types (before 22.18) skips, saying so.
//   node test/apps-page-seam.test.mjs --print-before   prints the strings BEFORE holds, from the code as it is
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPart } from './lib/load-part.mjs';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// kit-1926: a Node with no module.registerHooks skips first, as test/split-start-up.test.mjs does: loadPart needs it
const hooked = !!module.registerHooks;
const NO_TYPES = (hooked ? false : 'this Node has no module.registerHooks') || (process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)');
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const DASH = 'apps/dashboard/src/', HUB = 'apps/hub/src/';
const read = (f) => cliRead(fs.readFileSync, fs, path.join(ROOT, f), 'utf8');
const load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);

// ---- the stubs: each file, the ticket that fills it, its stubs with how many parameters each takes (an object: its
// members'; null: a value) ----
const STUBS = {
  [`${DASH}views/thread-parts/subject-card.ts`]: ['kit-1761', { sjCard: 3, qHasSubject: 1 }],
  [`${DASH}views/thread-parts/answer-chip.ts`]: ['kit-1762', { plannerAsked: 1, plannerOfQ: 1, talkPlanner: 2 }],
  [`${DASH}lib/copy-link.ts`]: ['kit-1773', { copyLinkButton: 2, permalinkPrefixes: 0, permalinkHead: 1 }],
  [`${DASH}lib/question-detail.ts`]: ['kit-1763', { qSentWords: 4, qCountPaint: 1, qApart: 1 }],
  [`${DASH}views/data/hub-counts.ts`]: ['kit-1768', { hubCountsPost: 0 }],
  [`${DASH}views/board/changelog.ts`]: ['kit-1770', { pageClock: { RENDER_MARK: null, READ_OK: null, SERVER_SKEW: null } }],
  [`${DASH}views/loop/loop-bar.ts`]: ['kit-1772', { loopBar: 0 }],
  [`${DASH}shared/presence/index.ts`]: ['kit-1764', { presence: { you: 0, live: 0 }, presenceFaces: { face: 3 } }],
  [`${HUB}views/hub-shell/counts.ts`]: ['kit-1768', { countsOf: 1 }],
};
// kit-1758 (d-20261216-225702741): a part is loaded with its imports replaced (test/lib/load-part.mjs); one that fails
// to load is kept, and its own "stubs" case fails with why
const parts = {}, unfilled = new Set(), broken = {};
if (!NO_TYPES) {
  for (const f of Object.keys(STUBS)) {
    let m;
    try { m = await loadPart(ROOT, f); } catch (e) { broken[f] = e; continue; }
    Object.assign(parts, m);
    for (const n of m.UNFILLED) unfilled.add(n);
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const GOALS = [{ id: 'g-1', title: 'Goal <one>' }];
const DATA = { tickets: [{ id: 'kit-1-a', title: 'Ticket one' }], questions: [], planners: [{ feature: 'alpha', title: 'Alpha' }], ooda: { goals: GOALS, answered: [] } };

// a document with one element, for the parts that look one up
function withEl(id, fn) {
  const el = { textContent: 'unset' }, was = globalThis.document;
  globalThis.document = { getElementById: (x) => (x === id ? el : null) };
  try { fn(el); } finally { if (was === undefined) delete globalThis.document; else globalThis.document = was; }
  return el.textContent;
}

// ---- the stubs, unfilled ----
// what each gives for no argument, null and a value of the wrong type
const ODD = [[], [null], [7], ['x', 'y'], [{}, null, {}]];
const each = (name, want) => () => { for (const a of ODD) assert.deepEqual(parts[name](...a), want, `${name}(${JSON.stringify(a).slice(1, -1)})`); };
const UNFILLED_GIVES = {
  sjCard() {
    parts.wireSubjectCard?.({ esc, tlink: (id) => `[t ${id}]`, data: () => DATA });
    each('sjCard', '')();
    const line = (ref) => parts.sjCard({ kind: 'item', ref }, null, { cls: 'qv-subject', step: 'Next best step 1 of 2' });
    assert.equal(line('goal:g-1'), '<div class="meta qv-subject"><a class="linkish" href="#goal/g-1">Goal &lt;one&gt;</a></div>');
    assert.equal(line('ticket:kit-1-a'), '<div class="meta qv-subject">[t kit-1-a]</div>');
    assert.equal(line('goal:g-2'), '', 'a goal not on the page');
  },
  qHasSubject: each('qHasSubject', false),
  plannerAsked: each('plannerAsked', ''),
  plannerOfQ: each('plannerOfQ', null),
  talkPlanner: each('talkPlanner', ''),
  copyLinkButton: each('copyLinkButton', ''),
  permalinkPrefixes: each('permalinkPrefixes', []),
  permalinkHead: each('permalinkHead', null),
  qSentWords: each('qSentWords', ''),
  qCountPaint: each('qCountPaint', undefined),
  qApart() {
    const two = [{ label: 'A' }, { label: 'B' }];
    parts.wireQuestionDetail?.({ choicesOf: (q) => q.list ?? [] });
    each('qApart', false)();
    assert.equal(parts.qApart({ kind: 'owner-decision', list: two }), true, 'a card with choices');
    assert.equal(parts.qApart({ kind: 'owner-decision', list: two, secrets: [] }), true, 'and no secrets');
    assert.equal(parts.qApart({ kind: 'owner-decision', list: [] }), false, 'no choices');
    assert.equal(parts.qApart({ kind: 'owner-decision', list: two, secrets: [{ name: 'K' }] }), false, 'a secrets card');
    for (const kind of ['goal-approval', 'owner-action', 'review']) assert.equal(parts.qApart({ kind, list: two }), false, kind);
  },
  hubCountsPost: each('hubCountsPost', undefined),
  pageClock() { assert.deepEqual(parts.pageClock, { RENDER_MARK: null, READ_OK: true, SERVER_SKEW: 0 }); },
  loopBar() {
    const was = parts.LOOP_N.orient;
    try {
      for (const [n, text] of [['', ''], [3, '3']]) assert.equal(withEl('n-orient', () => { parts.LOOP_N.orient = n; parts.loopBar(); }), text);
      assert.equal(withEl('another', () => parts.loopBar()), 'unset', 'with no #n-orient, nothing is written');
    } finally { parts.LOOP_N.orient = was; }
  },
  presence() { assert.equal(parts.presence.you(), null); assert.equal(parts.presence.live(), false); },
  presenceFaces() { for (const a of ODD) assert.equal(parts.presenceFaces.face(...a), ''); },
  countsOf() {
    const x = { inbox: 2 };
    assert.equal(parts.countsOf({ x, fc: { inbox: 9, at: Date.now() }, frame: {} }), x, "the list's own counts");
    for (const a of ODD) assert.equal(parts.countsOf(...a), undefined);
  },
};

// how many parameters a function declares: fn.length stops at the first default, which a port may add. Its source
// with comments and strings blanked, in one pass so neither hides the other; a bare arrow takes one; else the commas
// at the top of its first list, a trailing one not counted.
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
// a stub, filled or not, is exported with the parameters the ports build on
function signature(name, part, want) {
  if (want === null) return;
  if (typeof want === 'object') {
    // an object, or a function holding the members (kit-1764: the page's presenceFaces is its faces function with them)
    assert.ok(part && (typeof part === 'object' || typeof part === 'function'), `${name} is exported, an object`);
    for (const [k, w] of Object.entries(want)) { assert.ok(k in part, `${name}.${k} is there`); signature(`${name}.${k}`, part[k], w); }
    return;
  }
  assert.equal(typeof part, 'function', `${name} is exported, a function`);
  assert.equal(params(part), want, `${name}'s parameters`);
}

for (const [f, [ticket, stubs]] of Object.entries(STUBS)) {
  test(`stubs: ${f.replace(/^apps\//, '')} (${ticket})`, async (t) => {
    if (broken[f]) throw broken[f];
    const m = await loadPart(ROOT, f);
    assert.match(read(f).split('\n').filter((l) => l.startsWith('//')).join('\n'), new RegExp(`page-parts@1[^]*\\b${ticket}\\b`), 'its header names the ticket that fills it');
    for (const [n, want] of Object.entries(stubs)) signature(n, m[n], want);
    assert.deepEqual(m.UNFILLED.filter((n) => !(n in stubs)), [], 'UNFILLED names only its stubs');
    for (const n of m.UNFILLED) UNFILLED_GIVES[n]();
    t.diagnostic(m.UNFILLED.length ? `unfilled: ${m.UNFILLED.join(', ')}` : 'filled');
  });
}

test('stubs: one that draws something while still listed as unfilled fails', () => {
  const other = { pageClock: { RENDER_MARK: null, READ_OK: false, SERVER_SKEW: 0 }, presence: { you: () => ({ id: 'p-1' }), live: () => true }, presenceFaces: { face: () => 'x' }, loopBar: () => {} };
  for (const n of unfilled) {
    if (!UNFILLED_GIVES[n]) continue; // its file's own test says it is not a stub
    const was = parts[n];
    parts[n] = other[n] ?? (() => 'x');
    try { assert.throws(() => UNFILLED_GIVES[n](), assert.AssertionError, n); } finally { parts[n] = was; }
  }
});
test('stubs: a name no longer exported, or with other parameters, fails', () => {
  assert.throws(() => signature('a', undefined, 1), /a is exported/);
  assert.throws(() => signature('a', (_x, _y) => '', 1), /a's parameters/);
  assert.throws(() => signature('a', { b() {} }, { b: 1 }), /a\.b's parameters/);
  assert.throws(() => signature('a', {}, { b: 1 }), /a\.b is there/);
  assert.throws(() => signature('a', Object.assign(() => '', { c() {} }), { b: 1 }), /a\.b is there/, 'a function missing a member');
  assert.doesNotThrow(() => signature('a', Object.assign(() => '', { b(_x) {} }), { b: 1 }), 'a function holding the member');
  signature('a', (kind, { icon = false, data = {} } = {}) => `${kind}${icon}${data}`, 2);
  signature('a', { b(person, cls = '(,', attrs = '') { return `${person}${cls}${attrs}`; } }, { b: 3 });
  signature('a', (s, _t, { note = '', cls = { a: [1, 2] } } = {}) => `${s}${note}${cls}`, 3);
  signature('a', (q) => q, 1);
  signature('a', q => q, 1); // eslint-disable-line arrow-parens
  signature('a', async (x /* one, */, y) => x + y, 2);
  signature('a', function f(x, // the first, (
    y) { return x + y; }, 2);
  signature('a', () => '', 0);
  signature('a', (x = `a,(${1}`, y) => x + y, 2);
  signature('a', (x = 'http://x', y = 'it\'s, (') => x + y, 2);
  signature('a', async q => q, 1); // eslint-disable-line arrow-parens
  signature('a', q => Math.max(q, 1), 1); // eslint-disable-line arrow-parens
  signature('a', function g(a, b,) { return a + b; }, 2); // eslint-disable-line comma-dangle
});

// ---- same markup ----
// The one thing set aside is whitespace alone between two tags: an empty part leaves its line's.
const norm = (x) => x.replace(/>\s+</g, '><');
const same = (a, b) => norm(a) === norm(b);

test('same markup: only whitespace alone between two tags is set aside', () => {
  assert.equal(same('<a>x</a>\n  <b>y</b>', '<a>x</a><b>y</b>'), true);
  assert.equal(same('<a>one word</a>', '<a>one other</a>'), false, 'a changed word');
  assert.equal(same('<a class="a">x</a>', '<a class="b">x</a>'), false, 'a changed attribute');
  assert.equal(same('<a>one word</a>', '<a>one  word</a>'), false, 'whitespace inside a text node');
});

// The shared words, wired as views/words/wire.ts wires them: fakes for the other views, the real parts
const AT = '2026-01-01T00:00:00Z';
async function wordsApi() {
  const W = await load(`${DASH}lib/words-plain.ts`);
  const { wordsState } = await load(`${DASH}views/words/state.ts`);
  const fake = (n) => () => `[${n}]`;
  W.wireWords({
    shell: { DATA, drafts: {}, PREVIEWS: new Map() }, wordsState, attachmentsState: { REFUSED: new Map() }, dataState: { PRESSES: new Map() },
    esc, subj: (kind, id, words) => ` data-subj="${esc(`${kind} ${id} ${words}`)}"`, ownerLesson: fake('ownerLesson'), dropBox: fake('dropBox'),
    compoundBox: ({ key = '', field, button = '', files = true }) => `<div class="cbox" data-key="${esc(key)}" data-files="${files}">${field}<span class="cb-hint"></span>${button}</div>`,
    chipsHtml: fake('chips'), isFilled: () => false, qcardOf: () => null, previewHere: () => null, previewLinkHtml: fake('preview'),
    focusMark: () => null, focusBack: () => null, peekOf: () => null, reviewCard: fake('review'), NEXT_ID: () => 'q-none',
    artViewer: fake('art'), pvViewer: fake('pv'), qvAskWords: () => 'Ask about this', thAgo: () => '3 h',
    ...Object.fromEntries(['sjCard', 'qHasSubject', 'plannerAsked', 'plannerOfQ', 'talkPlanner', 'copyLinkButton', 'permalinkPrefixes', 'permalinkHead'].map((n) => [n, parts[n]])),
  });
  // a stub's own wiring may go with its port: the port's wiring is its own
  parts.wireSubjectCard?.({ esc, tlink: W.tlink, data: () => DATA });
  // a time reads in the machine's own zone and locale
  const still = (html) => html.replaceAll(esc(W.when(AT)), 'WHEN').replaceAll(W.when(AT), 'WHEN');
  return { W, still };
}
const Q = { status: 'open', kind: 'owner-decision', class: 'design', asked_at: AT, options: [], choices: [], links: [] };
const TWO = [{ label: 'A', detail: 'The first' }, { label: 'B' }];
const QUESTIONS = {
  goal: { ...Q, id: 'q-1', question: 'Which one for kit-1-a?', goal: 'g-1', choices: TWO, recommendation: 'A', context: 'Some context.' },
  ticket: { ...Q, id: 'q-2', question: 'Ship it?', ticket: 'kit-1-a', options: ['Yes', 'No'], recommendation: 'Yes' },
  'top rank': { ...Q, id: 'q-3', question: 'The first of three?', goal: 'g-1', ticket: 'kit-1-a', choices: TWO, recommendation: 'A', rank: { top: true, position: 1, of: 3, chips: ['holds up two tickets'], parts: { rated: true }, sum: 'urgent' } },
  plain: { ...Q, id: 'q-4', question: 'A plain question?', no_default: 'it is yours to say' },
  "a planner's": { ...Q, id: 'q-5', question: 'Split it?', asked_by: 'plan-alpha', choices: TWO, recommendation: 'A' },
  'an owner action': { ...Q, id: 'q-6', question: 'Press the button', kind: 'owner-action', default: 'skip it', pending_turn: { id: 'u-1', text: 'on it', own_thread: true, at: AT, thread: 'th-1' } },
};
const ANSWERED = { ...Q, id: 'q-7', question: 'Done?', status: 'answered', answer: 'Yes', answered_at: AT, channel: 'dashboard' };

// The hub's card, run from its source with a document that writes what it is given
class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.kids = []; this.dataset = {}; this.style = {}; this.className = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...k) { this.kids.push(...k.filter((x) => x !== null && x !== undefined)); }
  set textContent(t) { this.kids = [{ text: String(t) }]; }
  get textContent() { return this.kids.map((k) => k.text ?? k.textContent).join(''); }
  set innerHTML(html) { this.kids = html ? [{ html }] : []; }
  get childElementCount() { return this.kids.filter((k) => k instanceof El || k.html).length; }
  get outerHTML() {
    const a = { ...(this.className ? { class: this.className } : {}), ...Object.fromEntries(Object.entries(this.dataset).map(([k, v]) => [`data-${k}`, v])), ...this.attrs };
    for (const k of ['type', 'title', 'href']) if (this[k] !== undefined) a[k] = this[k];
    if (Object.keys(this.style).length) a.style = Object.entries(this.style).map(([k, v]) => `${k}: ${v}`).join('; ');
    return `<${this.tag}${Object.entries(a).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${this.kids.map((k) => k.html ?? (k instanceof El ? k.outerHTML : esc(k.text))).join('')}</${this.tag}>`;
  }
}
const js = (ts) => module.stripTypeScriptTypes(ts);
const fnText = (src, name) => { const i = src.indexOf(`export function ${name}(`), j = src.indexOf('\n}\n', i); assert.ok(i >= 0 && j > i, `${name} is in its file`); return src.slice(i + 'export '.length, j + 2); };
async function hubCard(it) {
  const src = read(`${HUB}views/hub-overview/cards.ts`);
  const document = { createElement: (t) => new El(t), createElementNS: (_ns, t) => new El(t), createTextNode: (t) => ({ text: String(t) }) };
  const el = (tag, cls, text) => { const e = new El(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const ctx = vm.createContext({
    document, el, plural, esc, escHtml: esc, pinOn: (e, part, says) => { e.dataset.pin = part; e.dataset.says = String(says); return e; },
    stateOf: () => 'working', STATES: { working: { tone: 'green', label: 'Working' } }, heldPill: () => null, relNums: () => [1, 2, 3], relCmp: () => 0,
    agoText: () => '5 min ago', ownAlert: () => '', tLine: (t) => t, steerable: () => false, mosaic: () => el('div', 'ov-mosaic'),
    tabCounts: (q, th) => ({ q, th: th?.ready ? { tone: 'good', n: th.ready, title: plural(th.ready, 'ready thread') } : null }),
    select() {}, openAt() {}, cardMenu() {}, modeOf: () => 'run', switchEl: () => el('div', 'sw'),
    countsOf: parts.countsOf, presence: parts.presence, presenceFaces: parts.presenceFaces,
  });
  vm.runInContext(js(`${fnText(src, 'countsEl')}\n${fnText(src, 'overviewCard')}`), ctx);
  return ctx.overviewCard(it, [1, 2, 3]).outerHTML;
}
const PULSE = { working: 1, last_activity: AT, goal: { title: 'Goal one' }, goals_open: 2, done_tickets: 1, open_tickets: 2, blocked_tickets: 1, attention: ['Fully blocked: kit-1-a'] };

// The Orient count: render's own lines for it, up to navCounts
function orient(rows) {
  const src = read(`${DASH}views/data/render.ts`);
  const from = src.indexOf('\n', src.indexOf("count('n-knowledge'")), to = src.indexOf('navCounts(d);', from);
  assert.ok(from > 0 && to > from, "render's lines for the Orient count");
  const was = parts.LOOP_N.orient;
  try {
    return withEl('n-orient', (el) => {
      const LOOP_ROWS = { orient: () => rows };
      vm.runInNewContext(js(src.slice(from, to)), { $: (id) => (id === 'n-orient' ? el : null), o: {}, loopState: { LOOP_ROWS }, LOOP_N: parts.LOOP_N, loopBar: parts.loopBar });
      el.textContent = String(el.textContent);
    });
  } finally { parts.LOOP_N.orient = was; }
}

// each case: the stubs it draws through, and what draws it
const CARD = ['sjCard', 'qHasSubject', 'plannerAsked', 'plannerOfQ', 'talkPlanner', 'copyLinkButton', 'permalinkPrefixes'];
const CASES = {
  ...Object.fromEntries(Object.entries(QUESTIONS).map(([k, q]) => [`question card, ${k}`, [CARD, async () => { const { W, still } = await wordsApi(); return still(W.questionCard(q, {}, {})); }]])),
  'answered card': [['copyLinkButton', 'permalinkPrefixes'], async () => { const { W, still } = await wordsApi(); return still(W.answeredCard(ANSWERED)); }],
  'answered card, in a peek': [['copyLinkButton', 'permalinkPrefixes'], async () => { const { W, still } = await wordsApi(); return still(W.answeredCard(ANSWERED, { inPeek: true })); }],
  'a menu': [['copyLinkButton'], async () => { const { W } = await wordsApi(); return W.menuOf('q-1', [['Asked', 'today']], 'question/q-1'); }],
  "the hub's card, with counts": [['countsOf', 'presence', 'presenceFaces'], () => hubCard({ x: { root: '/a', name: 'A & B', kit: '1.2.3', inbox: 2, threads: { ready: 1 }, pulse: PULSE, present: [{ id: 'p-1', name: 'P', level: 'full' }] } })],
  "the hub's card, without counts": [['presence', 'presenceFaces'], () => hubCard({ x: { root: '/b', name: 'B', kit: '1.2.3', pulse: { working: 0 } } })],
  'the Orient count': [['loopBar'], () => orient([1, 2, 3])],
};

// what main (0fb882088) draws for each, before the seam
const BEFORE = {
  "question card, goal": "\n    <div class=\"card qcard \" id=\"q-q-1\" data-qcard=\"q-1\" data-subj=\"question q-1 Which one for kit-1-a?\">\n      <div class=\"qv-ctx\">\n      <div class=\"meta qv-subject\"><a class=\"linkish\" href=\"#goal/g-1\">Goal &lt;one&gt;</a></div>\n      <div class=\"card-head\"><i class=\"icon-scale\" aria-hidden=\"true\"></i><span class=\"badge medium\">Your decision</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\"></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-1</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span></div><button class=\"ghost\" data-copy=\"q-1\">Copy ID</button></div></details></div>\n      \n      \n      \n      \n      \n      <h4>Which one for <a class=\"linkish\" href=\"#ticket/kit-1-a\">Ticket one</a>?</h4>\n      <div class=\"ctx\"><p>Some context.</p></div>\n      \n      \n      \n      \n      \n      \n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-1\" data-qcard=\"q-1\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-1\">Ask about this</button></div><div class=\"qv-body\"><div class=\"choices\" role=\"radiogroup\" aria-label=\"Choices\">\n      <label class=\"choice rec picked\">\n        <input type=\"radio\" name=\"pick-q-1\" value=\"A\" data-pick=\"q-1\" checked>\n        <span><b>A</b><span class=\"tag\">Recommended</span><div class=\"d\"><p>The first</p></div></span>\n      </label>\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-1\" value=\"B\" data-pick=\"q-1\" >\n        <span><b>B</b></span>\n      </label>\n      <label class=\"choice\"><input type=\"radio\" name=\"pick-q-1\" value=\"__other\" data-pick=\"q-1\" ><span><b>Something else</b><div class=\"d\">Write your own answer in the box below.</div></span></label></div><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-1\" data-files=\"true\"><textarea data-q=\"q-1\" rows=\"1\" placeholder=\"Add a note (optional), or your own answer\"></textarea><label class=\"rulebox\" title=\"Keep this answer as a standing rule for the whole project\"><input type=\"checkbox\" data-rulebox=\"q-1\"><span>Keep this answer as a standing rule for the whole project</span></label><span class=\"cb-hint\"></span><button data-answer=\"q-1\" >Answer</button></div><span class=\"err\" id=\"e-q-1\"></span></div></div>\n    </div>",
  "question card, ticket": "\n    <div class=\"card qcard \" id=\"q-q-2\" data-qcard=\"q-2\" data-subj=\"question q-2 Ship it?\">\n      <div class=\"qv-ctx\">\n      <div class=\"meta qv-subject\"><a class=\"linkish\" href=\"#ticket/kit-1-a\">Ticket one</a></div>\n      <div class=\"card-head\"><i class=\"icon-scale\" aria-hidden=\"true\"></i><span class=\"badge medium\">Your decision</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\">about <a class=\"linkish\" href=\"#ticket/kit-1-a\">Ticket one</a></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-2</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span></div><button class=\"ghost\" data-copy=\"q-2\">Copy ID</button></div></details></div>\n      \n      \n      \n      \n      \n      <h4>Ship it?</h4>\n      \n      \n      \n      \n      \n      \n      \n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-2\" data-qcard=\"q-2\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-2\">Ask about this</button></div><div class=\"qv-body\"><div class=\"choices\" role=\"radiogroup\" aria-label=\"Choices\">\n      <label class=\"choice rec picked\">\n        <input type=\"radio\" name=\"pick-q-2\" value=\"Yes\" data-pick=\"q-2\" checked>\n        <span><b>Yes</b><span class=\"tag\">Recommended</span></span>\n      </label>\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-2\" value=\"No\" data-pick=\"q-2\" >\n        <span><b>No</b></span>\n      </label>\n      <label class=\"choice\"><input type=\"radio\" name=\"pick-q-2\" value=\"__other\" data-pick=\"q-2\" ><span><b>Something else</b><div class=\"d\">Write your own answer in the box below.</div></span></label></div><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-2\" data-files=\"true\"><textarea data-q=\"q-2\" rows=\"1\" placeholder=\"Add a note (optional), or your own answer\"></textarea><label class=\"rulebox\" title=\"Keep this answer as a standing rule for the whole project\"><input type=\"checkbox\" data-rulebox=\"q-2\"><span>Keep this answer as a standing rule for the whole project</span></label><span class=\"cb-hint\"></span><button data-answer=\"q-2\" >Answer</button></div><span class=\"err\" id=\"e-q-2\"></span></div></div>\n    </div>",
  "question card, top rank": "\n    <div class=\"card qcard  top\" id=\"q-q-3\" data-qcard=\"q-3\" data-subj=\"question q-3 The first of three?\">\n      <div class=\"qv-ctx\">\n      <div class=\"meta qv-subject\"><a class=\"linkish\" href=\"#goal/g-1\">Goal &lt;one&gt;</a></div>\n      <div class=\"card-head\"><i class=\"icon-scale\" aria-hidden=\"true\"></i><span class=\"badge medium\">Your decision</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\">about <a class=\"linkish\" href=\"#ticket/kit-1-a\">Ticket one</a></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-3</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span><span>Order</span><span>1 of 3. Urgent</span></div><button class=\"ghost\" data-copy=\"q-3\">Copy ID</button></div></details></div>\n      \n      <p class=\"top-why\"><b>Next best step.</b> Holds up two tickets.</p>\n      \n      \n      \n      <h4>The first of three?</h4>\n      \n      \n      \n      \n      \n      \n      \n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-3\" data-qcard=\"q-3\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-3\">Ask about this</button></div><div class=\"qv-body\"><div class=\"choices\" role=\"radiogroup\" aria-label=\"Choices\">\n      <label class=\"choice rec picked\">\n        <input type=\"radio\" name=\"pick-q-3\" value=\"A\" data-pick=\"q-3\" checked>\n        <span><b>A</b><span class=\"tag\">Recommended</span><div class=\"d\"><p>The first</p></div></span>\n      </label>\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-3\" value=\"B\" data-pick=\"q-3\" >\n        <span><b>B</b></span>\n      </label>\n      <label class=\"choice\"><input type=\"radio\" name=\"pick-q-3\" value=\"__other\" data-pick=\"q-3\" ><span><b>Something else</b><div class=\"d\">Write your own answer in the box below.</div></span></label></div><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-3\" data-files=\"true\"><textarea data-q=\"q-3\" rows=\"1\" placeholder=\"Add a note (optional), or your own answer\"></textarea><label class=\"rulebox\" title=\"Keep this answer as a standing rule for the whole project\"><input type=\"checkbox\" data-rulebox=\"q-3\"><span>Keep this answer as a standing rule for the whole project</span></label><span class=\"cb-hint\"></span><button data-answer=\"q-3\" >Answer</button></div><span class=\"err\" id=\"e-q-3\"></span></div></div>\n    </div>",
  "question card, plain": "\n    <div class=\"card qcard \" id=\"q-q-4\" data-qcard=\"q-4\" data-subj=\"question q-4 A plain question?\">\n      <div class=\"qv-ctx\">\n      \n      <div class=\"card-head\"><i class=\"icon-scale\" aria-hidden=\"true\"></i><span class=\"badge medium\">Your decision</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\"></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-4</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span></div><button class=\"ghost\" data-copy=\"q-4\">Copy ID</button></div></details></div>\n      \n      \n      \n      \n      \n      <h4>A plain question?</h4>\n      \n      \n      \n      \n      \n      \n      \n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-4\" data-qcard=\"q-4\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-4\">Ask about this</button></div><div class=\"qv-body\"><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p><p class=\"meta qv-default\"><b>No default, because:</b> it is yours to say</p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-4\" data-files=\"true\"><textarea data-q=\"q-4\" rows=\"1\" placeholder=\"Your answer\"></textarea><label class=\"rulebox\" title=\"Keep this answer as a standing rule for the whole project\"><input type=\"checkbox\" data-rulebox=\"q-4\"><span>Keep this answer as a standing rule for the whole project</span></label><span class=\"cb-hint\"></span><button data-answer=\"q-4\" >Answer</button></div><span class=\"err\" id=\"e-q-4\"></span></div></div>\n    </div>",
  "question card, a planner's": "\n    <div class=\"card qcard \" id=\"q-q-5\" data-qcard=\"q-5\" data-subj=\"question q-5 Split it?\">\n      <div class=\"qv-ctx\">\n      \n      <div class=\"card-head\"><i class=\"icon-scale\" aria-hidden=\"true\"></i><span class=\"badge medium\">Your decision</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\"></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-5</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span></div><button class=\"ghost\" data-copy=\"q-5\">Copy ID</button></div></details></div>\n      \n      \n      \n      \n      \n      <h4>Split it?</h4>\n      \n      \n      \n      \n      \n      \n      \n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-5\" data-qcard=\"q-5\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-5\">Ask about this</button></div><div class=\"qv-body\"><div class=\"choices\" role=\"radiogroup\" aria-label=\"Choices\">\n      <label class=\"choice rec picked\">\n        <input type=\"radio\" name=\"pick-q-5\" value=\"A\" data-pick=\"q-5\" checked>\n        <span><b>A</b><span class=\"tag\">Recommended</span><div class=\"d\"><p>The first</p></div></span>\n      </label>\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-5\" value=\"B\" data-pick=\"q-5\" >\n        <span><b>B</b></span>\n      </label>\n      <label class=\"choice\"><input type=\"radio\" name=\"pick-q-5\" value=\"__other\" data-pick=\"q-5\" ><span><b>Something else</b><div class=\"d\">Write your own answer in the box below.</div></span></label></div><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-5\" data-files=\"true\"><textarea data-q=\"q-5\" rows=\"1\" placeholder=\"Add a note (optional), or your own answer\"></textarea><label class=\"rulebox\" title=\"Keep this answer as a standing rule for the whole project\"><input type=\"checkbox\" data-rulebox=\"q-5\"><span>Keep this answer as a standing rule for the whole project</span></label><span class=\"cb-hint\"></span><button data-answer=\"q-5\" >Answer</button></div><span class=\"err\" id=\"e-q-5\"></span></div></div>\n    </div>",
  "question card, an owner action": "\n    <div class=\"card qcard \" id=\"q-q-6\" data-qcard=\"q-6\" data-subj=\"question q-6 Press the button\">\n      <div class=\"qv-ctx\">\n      \n      <div class=\"card-head\"><i class=\"icon-zap\" aria-hidden=\"true\"></i><span class=\"badge low\">Needs you to do something</span><span class=\"qv-age\">asked 3 h ago</span><span class=\"grow\"></span><details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-6</code><span>Asked</span><span>WHEN</span><span>Kind</span><span>design</span></div><button class=\"ghost\" data-copy=\"q-6\">Copy ID</button></div></details></div>\n      \n      \n      \n      \n      \n      <h4>Press the button</h4>\n      \n      \n      \n      \n      <div class=\"oa-recs\" data-oa-recs></div>\n      \n      <div class=\"meta qv-pending\" data-pending-turn=\"u-1\">You wrote in <a class=\"linkish\" href=\"#talk/th-1\">this question's thread</a> with this question picked: <b>“on it”</b> (sent WHEN). The supervisor reads it and records it if it answers this; you can answer here too.</div>\n      </div>\n      <div class=\"qv-chat-slot\"></div>\n      <div class=\"qv-bar\" id=\"qa-q-6\" data-qcard=\"q-6\"><div class=\"qv-head\"><b>Your answer</b><button type=\"button\" class=\"ghost\" data-qv-ask=\"q-6\">Ask about this</button></div><div class=\"qv-body\"><div class=\"choices\" role=\"radiogroup\" aria-label=\"Choices\">\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-6\" value=\"Done\" data-pick=\"q-6\" >\n        <span><b>Done</b><div class=\"d\"><p>I did it; carry on.</p></div></span>\n      </label>\n      <label class=\"choice\">\n        <input type=\"radio\" name=\"pick-q-6\" value=\"Can’t right now\" data-pick=\"q-6\" >\n        <span><b>Can’t right now</b><div class=\"d\"><p>Say why in the note, and what would help.</p></div></span>\n      </label></div><p class=\"qv-door\"><b>Two-way door.</b> You can change it later.</p><p class=\"meta qv-default\" data-default-waits>If you don’t answer, the supervisor goes with: <b>skip it</b>, and not before it has read what you wrote in this question's thread</p><p data-oa-anyway hidden></p></div><div class=\"qv-row\"><div class=\"cbox\" data-key=\"q:q-6\" data-files=\"true\"><textarea data-q=\"q-6\" rows=\"1\" placeholder=\"Add a note (optional), or your own answer\"></textarea><span class=\"cb-hint\"></span><button data-answer=\"q-6\" >Send</button></div><span class=\"err\" id=\"e-q-6\"></span></div></div>\n    </div>",
  "answered card": "<div class=\"card small\" id=\"a-q-7\" data-subj=\"question q-7 Done?\">\n    <div><a class=\"linkish\" href=\"#q/q-7\">Done?</a></div>\n    <div><b>Yes</b></div>\n    [chips]\n    \n    \n    \n    \n    \n    <div class=\"meta\">answered on the dashboard · WHEN</div>\n    \n  </div>",
  "answered card, in a peek": "<div class=\"card small\" data-subj=\"question q-7 Done?\">\n    <div><a class=\"linkish\" href=\"#q/q-7\">Done?</a></div>\n    <div><b>Yes</b></div>\n    [chips]\n    \n    \n    \n    \n    \n    <div class=\"meta\">answered on the dashboard · WHEN</div>\n    \n  </div>",
  "a menu": "<details class=\"menu\"><summary aria-label=\"Details\"><i class=\"icon-ellipsis\" aria-hidden=\"true\"></i></summary><div class=\"pop\"><div class=\"kv\"><span>ID</span><code>q-1</code><span>Asked</span><span>today</span></div><button class=\"ghost\" data-copy=\"q-1\">Copy ID</button><button type=\"button\" class=\"ghost\" data-menu-open=\"question/q-1\">Open in side peek</button></div></details>",
  "the hub's card, with counts": "<article class=\"c6 card ov-card click\" data-root=\"/a\" data-pin=\"card\" data-says=\"A &amp; B: Working\"><div class=\"card-head\"><button class=\"ov-name grow\" data-k=\"/a:name\" data-pin=\"name\" data-says=\"A &amp; B\" type=\"button\" title=\"Open A &amp; B&#39;s dashboard\">A &amp; B</button><span class=\"pill green\" data-pin=\"state\" data-says=\"Working\">Working</span><button class=\"end menu-btn\" data-k=\"/a:menu\" aria-label=\"More\" aria-haspopup=\"menu\" type=\"button\"><svg viewBox=\"0 0 16 16\" aria-hidden=\"true\"><circle cx=\"3\" cy=\"8\" r=\"1.5\"></circle><circle cx=\"8\" cy=\"8\" r=\"1.5\"></circle><circle cx=\"13\" cy=\"8\" r=\"1.5\"></circle></svg></button></div><div class=\"hub-body\"><div class=\"ov-stats\"><div class=\"ov-stat\" data-pin=\"kit\" data-says=\"Kit 1.2.3\"><span class=\"k\">Kit</span><span class=\"v\">1.2.3</span></div><div class=\"ov-stat\" data-pin=\"inbox\" data-says=\"Inbox 2·1\"><span class=\"k\">Inbox</span><button class=\"v\" data-k=\"/a:inbox\" type=\"button\" title=\"Open A &amp; B&#39;s Inbox\"><span class=\"tab-counts\" role=\"img\" aria-label=\"2 open questions, 1 ready thread\"><span class=\"n q\" title=\"2 open questions\">2</span><span class=\"dim\">·</span><span class=\"n th good\" title=\"1 ready thread\">1</span></span></button></div><div class=\"ov-stat\" data-pin=\"working\" data-says=\"Working 1\"><span class=\"k\">Working</span><span class=\"v\">1</span></div><div class=\"ov-stat\" data-pin=\"moved\" data-says=\"Last moved 5 min ago\"><span class=\"k\">Last moved</span><span class=\"v\">5 min ago</span></div></div></div><div class=\"hub-goal\"><span class=\"gt\" data-pin=\"goal\" data-says=\"Goal: Goal one\" title=\"Goal one\nthe approved goal first in priority\"><span class=\"t\">Goal one</span><span class=\"dim\">+1 more</span></span><span class=\"gp\" data-pin=\"progress\" data-says=\"1 of 3 merged · 1 waiting on you\"><span class=\"ov-bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"3\" aria-valuenow=\"1\"><span style=\"width: 33.33333333333333%\"></span><span class=\"held\" title=\"1 ticket waiting on your answers\" style=\"width: 33.33333333333333%\"></span></span><span class=\"w\">1 of 3 merged · 1 waiting on you</span></span></div><ul class=\"ov-att\"><li class=\"red\" data-pin=\"attention\" data-says=\"Fully blocked: kit-1-a\">Fully blocked: kit-1-a</li></ul><div class=\"foot\"></div></article>",
  "the hub's card, without counts": "<article class=\"c6 card ov-card click\" data-root=\"/b\" data-pin=\"card\" data-says=\"B: Working\"><div class=\"card-head\"><button class=\"ov-name grow\" data-k=\"/b:name\" data-pin=\"name\" data-says=\"B\" type=\"button\" title=\"Open B&#39;s dashboard\">B</button><span class=\"pill green\" data-pin=\"state\" data-says=\"Working\">Working</span><button class=\"end menu-btn\" data-k=\"/b:menu\" aria-label=\"More\" aria-haspopup=\"menu\" type=\"button\"><svg viewBox=\"0 0 16 16\" aria-hidden=\"true\"><circle cx=\"3\" cy=\"8\" r=\"1.5\"></circle><circle cx=\"8\" cy=\"8\" r=\"1.5\"></circle><circle cx=\"13\" cy=\"8\" r=\"1.5\"></circle></svg></button></div><div class=\"hub-body\"><div class=\"ov-stats\"><div class=\"ov-stat\" data-pin=\"kit\" data-says=\"Kit 1.2.3\"><span class=\"k\">Kit</span><span class=\"v\">1.2.3</span></div><div class=\"ov-stat\" data-pin=\"inbox\" data-says=\"Inbox –\"><span class=\"k\">Inbox</span><button class=\"v\" data-k=\"/b:inbox\" type=\"button\" title=\"Open B&#39;s Inbox\">–</button></div><div class=\"ov-stat\" data-pin=\"working\" data-says=\"Working 0\"><span class=\"k\">Working</span><span class=\"v\">0</span></div><div class=\"ov-stat\" data-pin=\"moved\" data-says=\"Last moved 5 min ago\"><span class=\"k\">Last moved</span><span class=\"v\">5 min ago</span></div></div></div><div class=\"hub-goal\"><span class=\"gt\" data-pin=\"goal\" data-says=\"No goal approved yet\"><span class=\"t\">No goal approved yet</span></span><span class=\"gp\" data-pin=\"progress\" data-says=\"No tickets planned yet\"><span class=\"ov-bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"0\" aria-valuenow=\"0\"><span style=\"width: 0%\"></span></span><span class=\"w\">No tickets planned yet</span></span></div><div class=\"foot\"></div></article>",
  "the Orient count": "3",
};

if (process.argv.includes('--print-before')) {
  for (const [name, [, draw]] of Object.entries(CASES)) console.log(`  ${JSON.stringify(name)}: ${JSON.stringify(await draw())},`);
  process.exit(0);
}

for (const [name, [stubs, draw]] of Object.entries(CASES)) {
  test(`same markup: ${name}`, async (t) => {
    const filled = stubs.filter((n) => !unfilled.has(n));
    if (filled.length) { t.skip(`filled by now: ${filled.join(', ')}; its port's own tests have this card`); return; }
    const html = await draw();
    if (!same(html, BEFORE[name])) assert.equal(norm(html), norm(BEFORE[name]), `${name} differs from before the seam`);
  });
}

// ---- pageTabGo: a page's tab choice, in the address and drawn at once ----
// The file's own lines, its imports replaced: the head rules are the app's (shared/shell/shell.ts, thHead), the
// router and the history are recorders. A head is as the app writes it: headFor puts the keys in its own order.
async function tabGo(hash, state = null) {
  const file = `${DASH}views/shell/page-tab.ts`;
  assert.ok(fs.existsSync(path.join(ROOT, file)), 'page-tab.ts is in the tree');
  const { parseHead, headFor, withPage } = await load(`${DASH}shared/shell/shell.ts`);
  const { SHELL_ROUTES } = await load(`${DASH}lib/shell-routes.ts`);
  const did = [], dataState = { HERE: 'before' };
  const location = { hash, get href() { return `http://page/${this.hash}`; } }, history = { state };
  const ctx = vm.createContext({
    parseHead, headFor, withPage, SHELL_ROUTES, location, history, dataState,
    goHead: (h) => { did.push(['goHead', h]); location.hash = h; },
    replaceEntry: (s, _unused, url) => { did.push(['replace', s, url]); history.state = s; if (String(url).startsWith('#')) location.hash = url; },
    showHead: (p) => did.push(['show', headFor(p)]),
  });
  const src = js(`${fnText(read(`${DASH}views/threads-panel/panel.ts`), 'thHead')}\n${read(file)}`);
  vm.runInContext(src.replace(/^import .*$/gm, '').replace(/^export /gm, ''), ctx);
  return { go: (...a) => { ctx.pageTabGo(...a); return JSON.parse(JSON.stringify(did)); }, dataState, history };
}
const tabCase = (name, fn) => test(`pageTabGo: ${name}`, fn);
tabCase('a choice is a new entry, drawn at once', async () => {
  const t = await tabGo('#loop?th=inbox');
  assert.deepEqual(t.go('loop', 'lt', 'decide', 'observe'), [['goHead', '#loop/decide?th=inbox'], ['show', '#loop/decide?th=inbox']]);
  assert.equal(t.dataState.HERE, 'before', "a new entry's place is the router's to set");
});
tabCase('the default drops the key', async () => {
  const t = await tabGo('#loop/decide');
  assert.deepEqual(t.go('loop', 'lt', 'observe', 'observe'), [['goHead', '#loop'], ['show', '#loop']]);
});
tabCase('leaving Orient drops its Kind and Needs orienting, and only then', async () => {
  const at = '#loop/orient?kind=incident&orient=1';
  const { parseHead, headFor } = await load(`${DASH}shared/shell/shell.ts`), { SHELL_ROUTES } = await load(`${DASH}lib/shell-routes.ts`);
  const head = headFor(parseHead(at, SHELL_ROUTES));
  assert.ok(head.includes('kind=incident') && head.includes('orient=1'), 'the head holds both');
  assert.deepEqual((await tabGo(head)).go('loop', 'lt', 'act', 'observe')[0], ['goHead', '#loop/act']);
  assert.deepEqual((await tabGo(head)).go('loop', 'lt', 'orient', 'observe'), [], 'Orient again: the same head, nothing done');
});
tabCase('from another page, its state stays behind', async () => {
  // th is a key every page keeps: only pageTabGo's own choice of state drops it
  assert.deepEqual((await tabGo('#board?goal=g-1&th=inbox')).go('loop', 'lt', 'act', 'observe')[0], ['goHead', '#loop/act']);
});
tabCase('the same head does nothing', async () => {
  const t = await tabGo('#loop/act');
  assert.deepEqual(t.go('loop', 'lt', 'act', 'observe'), []);
  assert.equal(t.dataState.HERE, 'before');
});
// a link head (talk/, a kind no peek has) and a legacy head (a peek's own link, #act/<id>): parseHead tells them apart
for (const [kind, head] of [['a link head', '#talk/th-1'], ['a legacy head', '#act/a-1']]) {
  tabCase(`over ${kind}, the page under it is changed in place`, async () => {
    const t = await tabGo(head, { page: '#loop/orient', depth: 2 });
    const stamp = { page: '#loop/act', depth: 2 };
    assert.deepEqual(t.go('loop', 'lt', 'act', 'observe'), [['replace', stamp, `http://page/${head}`], ['show', '#loop/act']]);
    assert.equal(t.dataState.HERE, t.history.state);
  });
}
tabCase('over a p head, the entry is replaced and keeps its p, last', async () => {
  const t = await tabGo('#loop/orient?p=act%2Fa-1', { page: '#loop/orient', depth: 1 });
  const [first, shown, ...more] = t.go('loop', 'lt', 'act', 'observe');
  assert.equal(first[0], 'replace');
  // (written last by headFor, whose order puts p after every page key)
  assert.equal(first[2], '#loop/act?p=act%2Fa-1');
  assert.equal(first[1].depth, 1);
  assert.equal(shown[0], 'show');
  assert.deepEqual(more, []);
  assert.equal(t.dataState.HERE, t.history.state);
});
tabCase("over a p head on another page, the p is put back on the new page's head", async () => {
  // the page's head carries p, so only a choice for another page, whose state starts empty, can lose it
  const t = await tabGo('#board?goal=g-1&p=act%2Fa-1', { page: '#board?goal=g-1', depth: 1 });
  const [first] = t.go('loop', 'lt', 'act', 'observe');
  assert.deepEqual([first[0], first[2]], ['replace', '#loop/act?p=act%2Fa-1']);
  assert.equal(first[1].page, '#loop/act', "the stamp's page has no p");
});

// ---- the hub route: framed by the hub, the page says where it is, to the hub's origin alone ----
// A window of its own each time: its parent records what is posted, and its History is its own class, whose
// prototype's replaceState is the one replaceEntry (lib/shell-pop.ts) writes through.
const PAGE = 'http://page.test:4400', HUB_AT = 'http://hub.test:4401';
function hubWin({ framed = true, underTop = true, hash = '#overview' } = {}) {
  const posts = [], listeners = {};
  const parent = { postMessage: (m, origin) => posts.push([m.head, origin, m.devteam]) };
  class History { replaceState(s, _u, url) { this.state = s; if (url !== undefined && url !== null) win.location.hash = new URL(String(url), `${PAGE}/`).hash; return 'original'; } }
  const win = {
    location: { origin: PAGE, hash }, History, history: new History(),
    addEventListener: (type, fn) => (listeners[type] ??= []).push(fn),
  };
  win.parent = framed ? parent : win;
  win.top = underTop ? win.parent : {};
  win.self = win;
  const fire = (type, ev = {}) => { for (const fn of listeners[type] ?? []) fn(ev); };
  return {
    win, posts, listeners,
    // data, when given (null too), in place of a hub-base carrying base
    base: (base, o = {}) => fire('message', { source: 'source' in o ? o.source : win.parent, origin: o.origin ?? HUB_AT, data: 'data' in o ? o.data : { devteam: 'hub-base', base } }),
    go: (hash) => { win.location.hash = hash; fire('hashchange'); },
    write: (...a) => win.History.prototype.replaceState.call(win.history, ...a),
  };
}
async function hubRoute(opts, start = {}) {
  const file = `${DASH}lib/hub-route.ts`;
  assert.ok(fs.existsSync(path.join(ROOT, file)), 'lib/hub-route.ts is in the tree');
  // a fresh module each time: its state is the page's, one per page
  const m = await import(`${pathToFileURL(path.join(ROOT, file)).href}?${Math.random()}`);
  const h = hubWin(opts);
  m.hubRouteStart(h.win, { viewer: false, ...start });
  return { ...h, m };
}
const hubCase = (name, fn) => test(`hub route: ${name}`, fn);
hubCase('the first base posts the head at once, to its origin alone; a later base posts nothing more', async () => {
  const h = await hubRoute();
  assert.deepEqual(h.posts, [], 'nothing before a base');
  h.base(`${HUB_AT}/p/one`);
  assert.deepEqual(h.posts, [['#overview', HUB_AT, 'hub-route']]);
  assert.equal(h.m.hubRoute.HUB_BASE, `${HUB_AT}/p/one`);
  h.base(`${HUB_AT}/p/two`);
  assert.equal(h.posts.length, 1);
  assert.equal(h.m.hubRoute.HUB_BASE, `${HUB_AT}/p/two`, 'the last good base is kept');
});
hubCase('each guard, in the page\'s order, refuses and leaves the last base', async () => {
  const h = await hubRoute();
  h.base(`${HUB_AT}/good`);
  const refused = [
    ['not from the parent', { source: {} }],
    ["from the page's own origin", { origin: PAGE }],
    ["from origin 'null'", { origin: 'null' }],
    ['not an object', { data: 'hub-base' }],
    ['null', { data: null }],
    ['another message', { data: { devteam: 'hub-route', base: `${HUB_AT}/x` } }],
    // (an object that reads as a URL, so only the string test refuses it)
    ['a base that is not a string', { data: { devteam: 'hub-base', base: { length: 1, toString: () => `${HUB_AT}/obj` } } }],
    ['a base over 2,048', { data: { devteam: 'hub-base', base: `${HUB_AT}/${'x'.repeat(2048)}` } }],
    ['not a URL', { data: { devteam: 'hub-base', base: 'not a url' } }],
    ['not http(s)', { data: { devteam: 'hub-base', base: 'javascript:alert(1)' } }],
    ['a user name', { data: { devteam: 'hub-base', base: 'http://me@hub.test:4401/' } }],
    ['a password', { data: { devteam: 'hub-base', base: 'http://:pw@hub.test:4401/' } }],
  ];
  // each refused message is good but for its one fault: a later guard can't refuse it in a dropped one's place
  for (const [why, o] of refused) {
    h.base(`${HUB_AT}/new`, o);
    assert.equal(h.m.hubRoute.HUB_BASE, `${HUB_AT}/good`, why);
    assert.equal(h.m.hubRoute.HUB_ORIGIN, HUB_AT, why);
  }
  h.base(`https://hub.example/${'x'.repeat(2048 - 'https://hub.example/'.length)}`, { origin: 'https://hub.example' });
  assert.equal(h.m.hubRoute.HUB_ORIGIN, 'https://hub.example', 'a base of 2,048 exactly, https, is taken');
});
hubCase('a refused first base posts nothing and sets nothing', async () => {
  const h = await hubRoute();
  h.base('ftp://hub.test/');
  assert.deepEqual([h.posts, h.m.hubRoute.HUB_BASE, h.m.hubRoute.HUB_ORIGIN], [[], null, null]);
});
hubCase('a hash change posts; the same head is sent once; an empty hash posts nothing', async () => {
  const h = await hubRoute();
  h.base(`${HUB_AT}/`);
  h.go('#board');
  h.go('#board');
  h.go('');
  h.go('#goals');
  assert.deepEqual(h.posts.map((p) => p[0]), ['#overview', '#board', '#goals']);
  assert.ok(h.posts.every((p) => p[1] === HUB_AT), "every post to the hub's origin");
});
hubCase('a head over 2,048 posts null', async () => {
  const h = await hubRoute();
  h.base(`${HUB_AT}/`);
  h.go(`#file?path=${'a'.repeat(2048)}`);
  assert.deepEqual(h.posts.at(-1), [null, HUB_AT, 'hub-route']);
  h.go(`#${'b'.repeat(2047)}`);
  assert.equal(h.posts.at(-1)[0], `#${'b'.repeat(2047)}`, '2,048 exactly is sent');
});
hubCase("a history write through History.prototype posts when it passes a URL, and returns the original's value", async () => {
  const h = await hubRoute();
  h.base(`${HUB_AT}/`);
  assert.equal(h.write({ page: '#loop' }, '', '#loop?lt=act'), 'original');
  assert.equal(h.posts.at(-1)[0], '#loop?lt=act', 'three arguments, as replaceEntry writes: posted');
  h.win.location.hash = '#progress';
  assert.equal(h.write({ page: '#progress' }, ''), 'original');
  assert.equal(h.posts.at(-1)[0], '#loop?lt=act', 'two arguments: nothing posted, though the head is new');
  assert.equal(h.write({}, '', undefined), 'original');
  assert.equal(h.posts.at(-1)[0], '#progress', "three, the URL undefined: posted, as the page's args.length > 2");
});
hubCase('a base that first comes after the start is taken and posts', async () => {
  const h = await hubRoute({ hash: '#board?goal=g-1' });
  h.go('#board?goal=g-2');
  assert.deepEqual(h.posts, [], 'no base yet: nothing');
  h.base(`${HUB_AT}/`);
  assert.deepEqual(h.posts, [['#board?goal=g-2', HUB_AT, 'hub-route']]);
});
hubCase('in the viewer, unframed, or not straight under the top window: nothing is installed or posted', async () => {
  for (const [why, opts, start] of [['the viewer', {}, { viewer: true }], ['unframed', { framed: false }, {}], ['not under the top window', { underTop: false }, {}]]) {
    const h = await hubRoute(opts, start);
    assert.deepEqual(Object.keys(h.listeners), [], why);
    const before = h.win.History.prototype.replaceState;
    h.base(`${HUB_AT}/`);
    h.write({}, '', '#x');
    assert.deepEqual(h.posts, [], why);
    assert.equal(h.win.History.prototype.replaceState, before, `${why}: no wrapper`);
  }
});
hubCase("boot starts it once, after the router's hashchange listener", () => {
  const src = read(`${DASH}views/data/boot.ts`);
  const body = src.slice(src.indexOf('export function bootData('));
  const router = body.indexOf("window.addEventListener('hashchange'"), start = body.indexOf('hubRouteStart(');
  assert.ok(router >= 0, "bootData adds the router's hashchange listener");
  assert.ok(start > router, "hubRouteStart( comes after it");
  assert.equal(body.split('hubRouteStart(').length, 2, 'once');
  assert.match(body.slice(start), /^hubRouteStart\(window, \{ viewer: !!viewer\(\) \}\)/);
});

// ---- #1275: the review's head and its Close from the start, while /api/review loads ----
async function openReviewHead(raw) {
  const m = await import(`${pathToFileURL(path.join(ROOT, `${DASH}lib/review-page.ts`)).href}?${Math.random()}`);
  const els = Object.fromEntries(['scrim', 'rv-head', 'rv-frame-wrap', 'rv-panel', 'drawer', 'review-view'].map((id) => [id, { id, hidden: true, innerHTML: '' }]));
  const cls = { add() {}, remove() {} }, fetched = [], was = { document: globalThis.document, fetch: globalThis.fetch };
  globalThis.document = { querySelector: (s) => (s === 'main' ? { classList: cls } : null), body: { classList: cls, style: {} } };
  globalThis.fetch = (u) => { fetched.push(String(u)); return new Promise(() => {}); };
  try {
    m.wireReview({ $: (id) => els[id], esc, reviewState: { RV: null }, peeksState: {}, viewerState: {}, peekHide() {} });
    let threw = null;
    m.openReview(raw).catch((e) => { threw = e; });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(threw, null, 'openReview throws nothing');
    assert.equal(fetched.length, 1, 'its fetch is made, and waits');
    return { head: els['rv-head'].innerHTML, RV_CLOSE: m.RV_CLOSE };
  } finally {
    for (const [k, v] of Object.entries(was)) { if (v === undefined) delete globalThis[k]; else globalThis[k] = v; }
  }
}
for (const [raw, title] of [['review/q-1', 'q-1'], ['review-preview?path=docs%2Fx.md&data=docs%2Fx.data.json', 'docs/x.md']]) {
  test(`openReview's Close while it loads: ${raw.split('?')[0]}`, async () => {
    const { head, RV_CLOSE } = await openReviewHead(raw);
    assert.match(RV_CLOSE, /data-rv-close/);
    assert.equal(head, `<div class="rv-top"><h4>${title}</h4>${RV_CLOSE}</div><p class="loading">Loading the review…</p>`);
  });
}

// ---- a caller that wires only the old seams draws as before (question-doc-link wires shell, wordsState and esc) ----
test('linkify with only shell, wordsState and esc wired gives what it gave', async () => {
  const W = await import(`${pathToFileURL(path.join(ROOT, `${DASH}lib/words-plain.ts`)).href}?${Math.random()}`);
  const { wordsState } = await load(`${DASH}views/words/state.ts`);
  W.wireWords({ shell: { DATA: { tickets: [], library: { links: [] } }, drafts: {}, PREVIEWS: new Map() }, wordsState, esc });
  assert.equal(W.linkify('See http://example.test/#goal/g-1 and sanctuarycomputer/devteam#12.'),
    'See http://example.test/#goal/g-1 and <a class="linkish" href="https://github.com/sanctuarycomputer/devteam/pull/12" target="_blank" rel="noopener noreferrer">devteam #12</a>.');
});

// ---- #967's limits, real in lib/question-detail.ts (ruling): a rule over 600 gets the page's own words ----
test("limits: the answer's and the rule's, and what a 601-character rule is told", async () => {
  const D = await load(`${DASH}lib/question-detail.ts`);
  assert.equal(D.Q_WORDS_MAX, 50000);
  assert.equal(D.Q_RULE_MAX, 600);
  const said = `${D.qTooLong('A standing rule', 601, D.Q_RULE_MAX)} Or untick the rule: the answer itself holds up to ${D.qNum(D.Q_WORDS_MAX)}.`;
  assert.equal(said, 'A standing rule is 601 characters, and the most it holds is 600: shorten it by 1 character. Your text is still in the box; nothing was sent. Or untick the rule: the answer itself holds up to 50,000.');
  // well over: the plural, and the cut with its thousands separated
  assert.equal(D.qTooLong('That answer', 50001, D.Q_RULE_MAX), 'That answer is 50,001 characters, and the most it holds is 600: shorten it by 49,401 characters. Your text is still in the box; nothing was sent.');
});
// the same words as the page's own qNum and qTooLong, taken from index.html by name (the cutover tree has no page)
nodeTest("limits: the page's qNum and qTooLong say the same", { skip: NO_TYPES || (fs.existsSync(path.join(ROOT, 'docs/devteam/dashboard/index.html')) ? false : 'no index.html here (the cutover tree deletes the old pages): checked in the checkout') }, async () => {
  const D = await load(`${DASH}lib/question-detail.ts`);
  const page = read('docs/devteam/dashboard/index.html');
  const line = (name) => { const m = new RegExp(`^const ${name} = .*$`, 'm').exec(page); assert.ok(m, `index.html's ${name}`); return m[0]; };
  const P = vm.runInNewContext(`${line('Q_WORDS_MAX')}\n${line('qNum')}\n${line('qTooLong')}\n({ Q_WORDS_MAX, Q_RULE_MAX, qNum, qTooLong })`);
  const said = (X) => `${X.qTooLong('A standing rule', 601, X.Q_RULE_MAX)} Or untick the rule: the answer itself holds up to ${X.qNum(X.Q_WORDS_MAX)}.`;
  assert.equal(said(D), said(P));
  for (const n of [601, 50001, 123456]) assert.equal(D.qTooLong('That answer', n, 600), P.qTooLong('That answer', n, 600), String(n));
});
