// kit-1758: the thread seam (thread-parts@1). The app's thread card, Threads panel and Inbox feed call the parts several
// ports need; a part not yet ported is a stub.
//   stubs        each stub still unfilled does nothing, or what the app did before the seam where nothing would have
//                broken that; the names still unfilled are printed. A port that fills one takes its name out of its
//                file's UNFILLED (THREAD_UNFILLED in the two files page-parts@1 made), keeps it exported with the same
//                parameters, and brings its own tests.
// A part is loaded by test/lib/load-part.mjs, its imports replaced; a part that fails to load fails its own case.
// The .ts files are read or imported as they are, so a Node that strips no TypeScript types (before 22.18) skips.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPart as sharedLoadPart } from './lib/load-part.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_TYPES = process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)';
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const DASH = 'apps/dashboard/src/', PARTS = `${DASH}views/thread-parts/`;
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const loadPart = (f) => sharedLoadPart(ROOT, f);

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

for (const [n, [ticket, list, stubs]] of Object.entries(STUBS)) {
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
test('stubs: one that gives something else while still listed as unfilled fails', () => {
  const names = Object.values(STUBS).flatMap(([, , s]) => Object.keys(s)).filter((n) => unfilled.has(n));
  for (const n of names) {
    const was = parts[n];
    parts[n] = n === 'MARK' ? { id: 'u-1' } : () => 'x';
    try { assert.throws(() => gives(n), assert.AssertionError, n); } finally { parts[n] = was; }
  }
});
