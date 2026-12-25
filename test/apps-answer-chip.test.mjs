// kit-1762: the tests page-parts@1 and thread-parts@1 ask of the port that fills views/thread-parts/answer-chip.ts (its
// cards' "same markup" cases in test/apps-page-seam.test.mjs and test/apps-thread-seam.test.mjs skip once it is filled).
// What its parts draw and what its four listeners change, as index.html had them when it was ported (#830,
// planner-asks-1's fix 16 to round 28), and the two lines of it outside the part: Talk to the planner on a planner's
// peek, and Wasn't my answer among a view-only tab's writes.
// The part runs alone in node:vm, its types taken off as Node does and its imports given by the test: esc as the
// app's (lib/shell-page.ts), tLine cutting to its limit, qlink as Q(<id>), press, tlEl and tlRefresh recorded, and the
// app's state objects (shell, threadsPanelState, threadsCoreState) over plain values. It reads only the app's files,
// so it runs the same in the checkout and in the generated tree. A Node that strips no types (before 22.18) skips.
import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_TYPES = process.features?.typescript ? false : 'this Node strips no TypeScript types (22.18+, 23.6+)';
const test = (name, fn) => nodeTest(name, { skip: NO_TYPES }, fn);
const DASH = 'apps/dashboard/src/';
const read = (f) => cliRead(fs.readFileSync, fs, path.join(ROOT, DASH, f), 'utf8');
// a module's text to run in a vm: types off, its import lines gone (the context gives those names), `export ` dropped
const js = (f) => module.stripTypeScriptTypes(read(f)).replace(/^import [^\n]*;$/gm, '').replace(/^export /gm, '');
// (in a function: a Node without stripTypeScriptTypes skips each case, and must load the file)
const ESC = () => module.stripTypeScriptTypes(/^export const esc = [^\n]*$/m.exec(read('lib/shell-page.ts'))[0].replace(/^export /, ''));

const NAMES = ['UNFILLED', 'THREAD_UNFILLED', 'talkPlanner', 'tNaming', 'tChipKey', 'tServerTurns', 'tlChipRaw', 'tlChip', 'tlChipMove', 'tlChipHeld', 'tlChipBack', 'tlChipSent', 'tAnswering', 'plannerAsked', 'plannerOfQ', 'tlAnswersHtml', 'tlChipDraw', 'bootAnswerChip'];
// the part, with a fresh TL and DATA, a chip element and a document that keeps its listeners
function part({ DATA = {}, open = null, threads = [], noChip = false } = {}) {
  const TL = { chipFor: null, chipOff: new Set(), chipSeen: new Map(), chipHold: new Map(), chipPick: new Map(), threads, open };
  const chipEl = { dataset: {}, innerHTML: '' };
  const composer = { focused: null, scrolled: null, focus(o) { this.focused = o; }, scrollIntoView(o) { this.scrolled = o; } };
  const listeners = [], presses = [], refreshed = [];
  const ctx = vm.createContext({
    shell: { DATA }, threadsPanelState: { TL }, threadsCoreState: { T_TITLE_MAX: 20 },
    tLine: (s, n) => String(s ?? '').slice(0, n), qlink: (id) => `Q(${id})`,
    tlEl: (id) => (id === 'tl-c-chip' && !noChip ? chipEl : id === 'tl-c-text' ? composer : null), CSS: { escape: (x) => x }, tlRefresh: () => refreshed.push(1),
    press: (key, o) => presses.push({ key, o }),
    document: { addEventListener: (type, fn) => listeners.push({ type, fn }), querySelector: () => null },
  });
  vm.runInContext(`${ESC()}\n${js('views/thread-parts/answer-chip.ts')}\n;globalThis.api = { ${NAMES.join(', ')} };`, ctx);
  return { ...ctx.api, TL, chipEl, composer, listeners, presses, refreshed };
}
// an event on an element that answers closest() for the selectors it matches
const el = (attrs, parent = null) => ({
  dataset: attrs.dataset ?? {}, value: attrs.value, disabled: false, selectedOptions: attrs.option ? [attrs.option] : [],
  closest(sel) { return (attrs.matches ?? []).includes(sel) ? this : parent?.closest(sel) ?? null; },
});
const fire = (p, type, target) => { for (const l of p.listeners) if (l.type === type) l.fn({ target }); };
const thread = (answering, extra = {}) => ({ id: 't-1', subject: { ref: 'planner:pricing' }, turns: [], answering, ...extra });
const ASK = { id: 'q-1', hash: 'h1', question: 'Ship <it>?', naming: 'u-9' };

test('the part is filled: both stub lists are empty, and every name the seams list is its own', () => {
  const p = part();
  assert.deepEqual([...p.UNFILLED], []);
  assert.deepEqual([...p.THREAD_UNFILLED], []);
  for (const n of NAMES.slice(2)) assert.equal(typeof p[n], 'function', n);
});

test("a planner's question on its card: who asked it, where the answer goes, and Talk to the planner", () => {
  const p = part({ DATA: { planners: [{ feature: 'pricing', title: 'Pricing page for the store' }] } });
  const q = { id: 'q-1', asked_by: 'plan-pricing' };
  assert.equal(p.plannerOfQ(q).feature, 'pricing');
  assert.equal(p.plannerAsked(q), '<div class="meta">The planner of pricing asked this. Your answer is typed to it at once.</div>');
  assert.equal(p.plannerOfQ({ asked_by: 'plan-other' }), null);
  assert.equal(p.plannerAsked({ asked_by: 'plan-other' }), "<div class=\"meta\">The planner of other asked this. It isn&#39;t at work now: the supervisor relays your answer when it runs again.</div>");
  assert.equal(p.plannerAsked({ asked_by: 'supervisor' }), '');
  assert.equal(p.plannerOfQ({ asked_by: 'supervisor' }), null);
  const pl = p.plannerOfQ(q);
  assert.equal(p.talkPlanner(pl, 'q-1'), '<button type="button" class="ghost" data-thread-on="planner:pricing" data-answering="q-1" data-title="Planning Pricing pag">Talk to the planner</button>');
  assert.equal(p.talkPlanner({ feature: 'a"b' }), '<button type="button" class="ghost" data-thread-on="planner:a&quot;b" data-title="Planning a&quot;b">Talk to the planner</button>');
  assert.equal(p.talkPlanner(null, 'q-1'), '');
});

test("what an owner's turn sent with a chip says under it: open, answered (and Wasn't my answer), not linked, not used", () => {
  const p = part();
  assert.equal(p.tlAnswersHtml({ by: 'planner', answers: 'q-1' }), '');
  assert.equal(p.tlAnswersHtml({ by: 'owner' }), '');
  assert.equal(p.tlAnswersHtml({ by: 'owner', answers: 'q-1' }), '<div class="meta tl-answers">sent while Q(q-1) was open (the supervisor decides if it answers it)</div>');
  assert.equal(p.tlAnswersHtml({ by: 'owner', answers: 'q-1', answered: true }), '<div class="meta tl-answers">answered Q(q-1)</div>');
  assert.equal(p.tlAnswersHtml({ by: 'owner', answers: 'q-2', answered: true, sent_for: 'q-1' }), '<div class="meta tl-answers">answered Q(q-2) (sent while answering Q(q-1)) <button type="button" class="ghost mini" data-tl-unrebind="q-2" title="The supervisor recorded these words as your answer to it: say they weren\'t, and it is open again">Wasn\'t my answer</button></div>');
  assert.equal(p.tlAnswersHtml({ by: 'owner', unlinked: 'q-1' }), '<div class="meta tl-answers">not linked: the question changed or a newer turn arrived (Q(q-1))</div>');
  assert.equal(p.tlAnswersHtml({ by: 'owner', unlinked: 'q-1', unlinked_why: 'overflow' }), '<div class="meta tl-answers">not linked: too long to link; the supervisor will read it (Q(q-1))</div>');
  assert.equal(p.tlAnswersHtml({ by: 'owner', unused: 'q-1' }), '<div class="meta tl-answers">not used for Q(q-1): it was recorded from another turn or closed, and nothing was recorded from this one</div>');
});

const CHIP = '<div class="tl-chip small" data-chip="q-1"><span class="muted">Answering</span> <b>Ship &lt;it&gt;?</b>  <button type="button" class="ghost mini" data-tl-chip-off aria-label="Dismiss: your words won\'t answer this question" title="Dismiss: your words won\'t answer this question">×</button></div>';
test('the Answering chip over the reply box: the question, its choices, changed words, none', () => {
  const t = thread(ASK);
  const p = part({ threads: [t], open: 't-1' });
  p.tlChipDraw(t);
  assert.equal(p.chipEl.innerHTML, CHIP);
  assert.deepEqual({ ...p.tAnswering(p.tlChip(t)) }, { answering: 'q-1:h1' });
  // the words changed since it showed: it keeps the first, says so, and sends none
  const t2 = thread({ ...ASK, hash: 'h2', question: 'Ship it now?' });
  p.tlChipDraw(t2);
  assert.equal(p.chipEl.innerHTML, '<div class="tl-chip small" data-chip="q-1"><span class="muted">Answering</span> <b>Ship &lt;it&gt;?</b> <button type="button" class="ghost mini" data-tl-chip-reread title="The question\'s words changed since this chip showed them: your words won\'t answer it until you read it again">changed, re-read</button>  <button type="button" class="ghost mini" data-tl-chip-off aria-label="Dismiss: your words won\'t answer this question" title="Dismiss: your words won\'t answer this question">×</button></div>');
  assert.deepEqual({ ...p.tAnswering(p.tlChip(t2)) }, {});
  // two open questions named: a choice, newest first, the server's picked
  const B = { id: 'q-2', hash: 'h3', question: 'And B?', naming: 'u-8' };
  const p2 = part();
  const t3 = thread({ ...ASK, choices: [ASK, B] });
  p2.tlChipDraw(t3);
  assert.equal(p2.chipEl.innerHTML, '<div class="tl-chip small" data-chip="q-1"><span class="muted">Answering</span> <select class="mini" data-tl-chip-pick="t-1|u-9" aria-label="The question your words answer"><option value="q-1" data-naming="u-9" selected>Ship &lt;it&gt;?</option><option value="q-2" data-naming="u-8">And B?</option></select>  <button type="button" class="ghost mini" data-tl-chip-off aria-label="Dismiss: your words won\'t answer this question" title="Dismiss: your words won\'t answer this question">×</button></div>');
  // no question named, or not a planner's or a question's thread: no chip
  const p3 = part();
  p3.tlChipDraw(thread(null));
  assert.equal(p3.chipEl.innerHTML, '');
  p3.tlChipDraw({ id: 't-2', subject: { ref: 'ticket:x' }, turns: [], answering: ASK });
  assert.equal(p3.chipEl.innerHTML, '');
});

test('the four listeners: × dismisses at its naming, a pick answers that one, re-read takes the new words, Wasn\'t my answer presses', () => {
  const t = thread(ASK);
  const p = part({ threads: [t], open: 't-1' });
  p.bootAnswerChip();
  assert.deepEqual(p.listeners.map((l) => l.type), ['click', 'click', 'change', 'click']);
  p.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' };
  p.tlChipDraw(t);
  // ×: kept for the naming it was made on; the button's chip spent; the chip gone
  fire(p, 'click', el({ matches: ['[data-tl-chip-off]'] }, el({ matches: ['[data-chip]'], dataset: { chip: 'q-1' } })));
  assert.deepEqual([...p.TL.chipOff], ['t-1|q-1|u-9']);
  assert.equal(p.TL.chipFor, null);
  assert.equal(p.TL.chipSeen.has('t-1|q-1'), false, 'the words it showed are forgotten');
  assert.equal(p.chipEl.innerHTML, '');
  // a pick between two: recorded under its key, its dismissal at that naming undone, the chip back on it
  const B = { id: 'q-2', hash: 'h3', question: 'And B?', naming: 'u-8' };
  const t2 = thread({ ...ASK, choices: [ASK, B] });
  const p2 = part({ threads: [t2], open: 't-1' });
  p2.bootAnswerChip();
  p2.TL.chipOff.add('t-1|q-2|u-8');
  fire(p2, 'change', el({ matches: ['[data-tl-chip-pick]'], dataset: { tlChipPick: 't-1|u-9' }, value: 'q-2', option: { dataset: { naming: 'u-8' } } }));
  assert.equal(p2.TL.chipPick.get('t-1|u-9'), 'q-2');
  assert.deepEqual([...p2.TL.chipOff], []);
  assert.match(p2.chipEl.innerHTML, /^<div class="tl-chip small" data-chip="q-2">/);
  // re-read: the words seen first forgotten, so the chip shows and sends the new ones
  const p3 = part({ threads: [], open: 't-1' });
  p3.bootAnswerChip();
  p3.tlChipDraw(thread(ASK));
  const t3 = thread({ ...ASK, hash: 'h2', question: 'Ship it now?' });
  p3.TL.threads.push(t3);
  p3.tlChipDraw(t3);
  assert.match(p3.chipEl.innerHTML, /data-tl-chip-reread/);
  fire(p3, 'click', el({ matches: ['[data-tl-chip-reread]'] }, el({ matches: ['[data-chip]'], dataset: { chip: 'q-1' } })));
  assert.equal(p3.chipEl.innerHTML, '<div class="tl-chip small" data-chip="q-1"><span class="muted">Answering</span> <b>Ship it now?</b>  <button type="button" class="ghost mini" data-tl-chip-off aria-label="Dismiss: your words won\'t answer this question" title="Dismiss: your words won\'t answer this question">×</button></div>');
  // Wasn't my answer: one press, answer-unrebind with the question's id; the button held while it runs
  const b = el({ matches: ['[data-tl-unrebind]'], dataset: { tlUnrebind: 'q-2' } });
  fire(p, 'click', b);
  assert.equal(p.presses.length, 1);
  const { key, o } = p.presses[0];
  assert.equal(key, 'unrebind:q-2');
  assert.deepEqual(JSON.parse(JSON.stringify(o.build())), { action: 'answer-unrebind', body: { id: 'q-2' } });
  assert.equal(o.errId, 'tl');
  assert.equal(o.saved, false, 'no Saved flash: the card shows the answer unlinked');
  o.apply();
  assert.equal(b.disabled, true);
  fire(p, 'click', b);
  assert.equal(p.presses.length, 1, 'a held button presses nothing');
  o.restore();
  assert.equal(b.disabled, false);
  o.onOk();
  assert.equal(p.refreshed.length, 1);
});

test('the chip through a Send: held in flight, given back on a refusal, the button\'s spent once the server took it', () => {
  const t = thread(ASK);
  const p = part({ threads: [t], open: 't-1' });
  p.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' };
  const c = p.tlChip(t);
  p.tlChipHeld(t, c);
  assert.equal(p.tlChip(t), null, 'none while the Send is in flight');
  p.tlChipBack('t-1');
  assert.equal(p.tlChip(t).id, 'q-1', 'a refusal gives it back');
  p.tlChipHeld(t, c);
  p.tlChipSent('t-1', { ...c, button: true });
  assert.equal(p.TL.chipFor, null, "the button's chip is spent");
  assert.equal(p.tlChip(t), null, "and none until the server's read shows the turn");
  assert.equal(p.tlChip({ ...t, turns: [{ id: 'u-10', by: 'owner' }] }).id, 'q-1', "then the server's chip again");
  // a new thread's chip state moves to the id the server gives it
  p.TL.chipOff.add('new|q-1|u-9');
  p.tlChipMove('new', 't-5');
  assert.deepEqual([...p.TL.chipOff], ['t-5|q-1|u-9']);
});

test("the two lines outside the part: Talk to the planner on a planner's peek, and Wasn't my answer among a view-only tab's writes", () => {
  assert.match(read('views/peek-kinds/messages.ts'), /\] \}\)\}\n\s*<div class="row-inline">\$\{talkPlanner\(pl\)\}<\/div>\n\s*\$\{designBlock\(p\?\.design, 'Its design'\)\}/);
  assert.match(read('views/peek-kinds/messages.ts'), /^import \{ talkPlanner \} from '\.\.\/thread-parts\/answer-chip';$/m);
  const ctx = vm.createContext({});
  vm.runInContext(`${js('lib/shell-view-only.ts')}\n;globalThis.w = VIEW_WRITES;`, ctx);
  assert.ok(ctx.w.split(', ').includes('[data-tl-unrebind]'), 'VIEW_WRITES');
  assert.match(read('views/shell/view-only.css'), /\[data-tl-reopen\], \[data-tl-unrebind\], /);
});

const OFF_CHOICES = '<div class="tl-chip small" data-chip="q-1"><span class="muted">Answering</span> <select class="mini" data-tl-chip-pick="t-1|u-9" aria-label="The question your words answer"><option value="" selected>none (pick one to answer it)</option><option value="q-1" data-naming="u-9">Ship &lt;it&gt;?</option><option value="q-2" data-naming="u-8">And B?</option></select> </div>';
test('a chip dismissed among two choices: the choice stays with none picked, no × and no re-read, and it sends and holds nothing', () => {
  const B = { id: 'q-2', hash: 'h3', question: 'And B?', naming: 'u-8' };
  const t = thread({ ...ASK, choices: [ASK, B] });
  const p = part({ threads: [t], open: 't-1' });
  p.TL.chipOff.add('t-1|q-1|u-9');
  const c = p.tlChip(t);
  assert.equal(c.off, true);
  p.tlChipDraw(t);
  assert.equal(p.chipEl.innerHTML, OFF_CHOICES);
  assert.deepEqual({ ...p.tAnswering(c) }, {}, 'it answers none');
  p.tlChipHeld(t, c);
  assert.equal(p.TL.chipHold.size, 0, 'a Send with it holds nothing');
  // alone, without choices, a dismissed chip is no chip
  const p2 = part();
  p2.TL.chipOff.add('t-1|q-1|u-9');
  assert.equal(p2.tlChip(thread(ASK)), null);
});

test("Talk to the planner's chip: the pressed question while it is open and its words hashed, until a newer naming or the Send that spends it", () => {
  const open = { id: 'q-1', status: 'open', answering_hash: 'h1', question: 'Ship <it>?' };
  const t = thread(null, { turns: [{ id: 'u-1', by: 'owner', refs: ['question:q-9'] }] });
  const made = (q, turns = t.turns) => { const p = part({ DATA: { questions: [q] }, threads: [t], open: 't-1' }); p.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' }; return [p, p.tlChip({ ...t, turns })]; };
  const [p, c] = made(open);
  // an owner's turn naming a question is no naming: the button's chip stays
  assert.deepEqual({ ...c }, { id: 'q-1', hash: 'h1', question: 'Ship <it>?', naming: '', button: true });
  p.tlChipDraw(t);
  assert.equal(p.chipEl.innerHTML, CHIP);
  assert.equal(made({ ...open, status: 'closed' })[1], null, 'not once it is closed');
  assert.equal(made({ ...open, answering_hash: undefined })[1], null, 'not without its words hashed');
  // a newer naming in the thread than when it was pressed: the server's naming wins, the button's is dropped
  assert.equal(p.tlChip({ ...t, turns: [...t.turns, { id: 'u-2', by: 'planner', question: 'q-1' }] }), null);
  assert.equal(p.TL.chipFor, null);
  // the Send: held in flight even when the read already shows a new turn of the owner's, then spent once taken
  const [p2, c2] = made(open);
  p2.tlChipHeld(t, c2);
  assert.equal(p2.tlChip({ ...t, turns: [...t.turns, { id: 'u-3', by: 'owner' }] }), null, 'in flight');
  p2.tlChipSent('t-1', c2);
  assert.equal(p2.TL.chipFor, null, 'the button\'s chip is spent');
});

test("a new thread's chip state moves to the id the server gives it: its dismissals, the words it showed, its pick and its hold", () => {
  const p = part();
  p.TL.chipOff.add('new|q-1|u-9'); p.TL.chipOff.add('t-9|q-1|u-9');
  p.TL.chipSeen.set('new|q-1', { hash: 'h1' }); p.TL.chipSeen.set('t-9|q-1', { hash: 'h9' });
  p.TL.chipPick.set('new|u-9', 'q-2');
  const hold = { ids: new Set(), flight: true };
  p.TL.chipHold.set('new', hold);
  p.tlChipMove('new', 't-5');
  assert.deepEqual([...p.TL.chipOff].sort(), ['t-5|q-1|u-9', 't-9|q-1|u-9']);
  assert.deepEqual([...p.TL.chipSeen.keys()].sort(), ['t-5|q-1', 't-9|q-1']);
  assert.equal(p.TL.chipSeen.get('t-5|q-1').hash, 'h1');
  assert.deepEqual([...p.TL.chipPick], [['t-5|u-9', 'q-2']]);
  assert.deepEqual([...p.TL.chipHold.keys()], ['t-5']);
  assert.equal(p.TL.chipHold.get('t-5'), hold);
});

test("the chip's rules one by one: which turn names, which threads have a chip, which chips hold, spend and draw", () => {
  const open = { id: 'q-1', status: 'open', answering_hash: 'h1', question: 'Ship <it>?' };
  const B = { id: 'q-2', hash: 'h3', question: 'And B?', naming: 'u-8' };
  // the newest naming turn, by a question or a question: ref, never the owner's
  const p = part();
  const turns = [{ id: 'u-1', by: 'planner', question: 'q-1' }, { id: 'u-2', by: 'planner', refs: ['question:q-2'] }, { id: 'u-3', by: 'owner', refs: ['question:q-3'] }];
  assert.equal(p.tNaming({ turns }), 'u-2');
  assert.deepEqual([...p.tServerTurns({ turns: [{ id: 'u-1' }, { id: 'p-2' }, { id: 5 }] })], ['u-1'], "the server's turns only");
  // a question's thread has a chip as a planner's does; a new thread\'s comes from the draft's subject
  assert.equal(part().tlChip({ id: 't-3', subject: { ref: 'question:q-1' }, turns: [], answering: ASK }).id, 'q-1');
  const pd = part({ DATA: { questions: [open] } });
  pd.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' };
  assert.equal(pd.tlChipRaw(undefined), null, 'no draft, no chip');
  pd.TL.draft = { subject: { ref: 'planner:pricing' } };
  assert.equal(pd.tlChipRaw(undefined).id, 'q-1', "a new thread's chip, from its draft");
  // the button's chip is its planner's thread\'s only, and keeps the naming it was pressed at
  const pr = part({ DATA: { questions: [open] } });
  pr.TL.chipFor = { ref: 'planner:other', id: 'q-1' };
  assert.equal(pr.tlChip(thread(null)), null, "another planner's thread has none of it");
  const pn = part({ DATA: { questions: [open] } });
  pn.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' };
  assert.equal(pn.tlChip(thread(null, { turns: [{ id: 'u-2', by: 'planner', question: 'q-1' }] })).naming, 'u-2');
  // the server's chip needs its words hashed; a choice without them is not offered
  assert.equal(part().tlChip(thread({ id: 'q-1', question: 'x' })), null);
  const pc = part();
  pc.tlChipDraw(thread({ ...ASK, choices: [ASK, B, { id: 'q-3', question: 'unhashed' }] }));
  assert.doesNotMatch(pc.chipEl.innerHTML, /q-3/);
  // a choice shows the words the owner first saw of it
  const t2 = thread({ ...ASK, choices: [ASK, { ...B, hash: 'h4', question: 'And B, now?' }] });
  pc.tlChipDraw(t2);
  assert.match(pc.chipEl.innerHTML, /<option value="q-2" data-naming="u-8">And B\?<\/option>/);
  // after a Send is taken, the chip waits for the server's read of an owner's turn: not a planner's, not a pending one
  const t = thread(ASK);
  const ph = part({ threads: [t], open: 't-1' });
  ph.tlChipHeld(t, ph.tlChip(t));
  ph.tlChipSent('t-1', null);
  assert.equal(ph.tlChip({ ...t, turns: [{ id: 'u-11', by: 'planner' }] }), null);
  assert.equal(ph.tlChip({ ...t, turns: [{ id: 'p-12', by: 'owner' }] }), null);
  // a Send with no chip holds nothing; a changed chip, or another question\'s, spends no button
  const p0 = part();
  p0.tlChipHeld(t, null);
  assert.equal(p0.TL.chipHold.size, 0);
  p0.TL.chipFor = { ref: 'planner:pricing', id: 'q-1' };
  p0.tlChipSent('t-1', { id: 'q-1', button: true, changed: true });
  p0.tlChipSent('t-1', { id: 'q-2', button: true });
  assert.equal(p0.TL.chipFor.id, 'q-1');
  // drawn once per change: the same chip leaves the element alone; and no element, no draw
  const pw = part();
  pw.tlChipDraw(t);
  pw.chipEl.innerHTML = 'left alone';
  pw.tlChipDraw(t);
  assert.equal(pw.chipEl.innerHTML, 'left alone');
  assert.doesNotThrow(() => part({ noChip: true }).tlChipDraw(t));
});

test("the listeners' edges: other changes and clicks pass by, × spends only its own button, its redraw is the thread's, Open finds the composer", () => {
  const B = { id: 'q-2', hash: 'h3', question: 'And B?', naming: 'u-8' };
  const t = thread({ ...ASK, choices: [ASK, B] });
  const p = part({ threads: [t], open: 't-1' });
  p.bootAnswerChip();
  assert.doesNotThrow(() => fire(p, 'change', el({ matches: [] })), 'a change elsewhere');
  p.TL.chipFor = { ref: 'planner:pricing', id: 'q-2' };
  p.tlChipDraw(t);
  // × with no chip around it changes nothing
  fire(p, 'click', el({ matches: ['[data-tl-chip-off]'] }));
  assert.equal(p.TL.chipOff.size, 0);
  // × on q-1: the button's chip, q-2's, stays; the choice is drawn again, the thread's own, with none picked
  fire(p, 'click', el({ matches: ['[data-tl-chip-off]'] }, el({ matches: ['[data-chip]'], dataset: { chip: 'q-1' } })));
  assert.equal(p.TL.chipFor.id, 'q-2');
  assert.equal(p.chipEl.innerHTML, OFF_CHOICES);
  // Wasn't my answer's Open: its own button gone, the composer, scrolled to and focused
  fire(p, 'click', el({ matches: ['[data-tl-unrebind]'], dataset: { tlUnrebind: 'q-2' } }));
  p.presses[0].o.open();
  assert.deepEqual({ ...p.composer.scrolled }, { block: 'center' });
  assert.deepEqual({ ...p.composer.focused }, { preventScroll: true });
});
