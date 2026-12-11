// Detail questions (ask --detail) on the owner's dashboard, once answered (PR #961, round 25): answeredCard
// draws the owner's answer now, their pick, what shipped (detail_outcome.shipped: the newest merged work and the
// pick its record states) and where their answer stands, as detail <qid> and the finding read it. The feed line of
// a carry-answer record names the work and the pick it records, and follows where that work stands.
// Both copies are checked, index.html and the apps port (words-plain.ts), and must draw the same.
// Pure functions, run in a vm with the helpers they call stubbed: no fixture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const INDEX = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'dashboard', 'index.html'), 'utf8');
const PLAIN = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'lib', 'words-plain.ts'), 'utf8');
const THREAD = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'thread', 'thread.ts'), 'utf8');
const RULES = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'lib', 'thread-rules.ts'), 'utf8');
const FEED = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'threads-panel', 'feed.ts'), 'utf8');

// A top-level function's source, from "function name(" to the closing brace at column 0; the apps
// port's "export" and its type notes (?: Loose, : Loose) taken off, so both run as plain JS.
function fn(src, name) {
  const start = src.search(new RegExp(`^(export )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `${name} is in the file`);
  const end = src.indexOf('\n}\n', start);
  return src.slice(start, end + 2).replace(/^export /, '').replace(/\??: Loose/g, '');
}
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function load(src) {
  const DATA = { ooda: { answered: [], goals: [] } };
  const ctx = {
    DATA, shell: { DATA }, esc, linkify: (t) => esc(t), qlink: (id) => `[${id}]`, subj: () => '', qplain: (t) => t,
    isFilled: () => false, copyLinkButton: () => '', chipsHtml: (l) => l.map((f) => `[file ${f.name}]`).join(''), words: (x) => x, qinline: (t) => esc(t), when: (x) => x, compoundBox: ({ key, button, field }) => `[box ${key}]${button}${field}`,
    RUNG_WORDS: {}, CHANNEL_WORDS: { thread: 'in a thread' }, wordsState: { RUNG_WORDS: {}, CHANNEL_WORDS: { thread: 'in a thread' } },
  };
  vm.createContext(ctx);
  // actView's carry-answer case, the line itself, so the feed is shown to ask detailActView first
  const carry = src.split('\n').find((l) => l.trim().startsWith("case 'carry-answer':")).replace(/\??: Loose/g, '');
  // tlDone (the thread's copy of a question that isn't open): index.html's, or thread.ts's for the port
  // a one-line const (export const in the port), as plain JS: tlDone from thread.ts, round 14's qNowAnswer,
  // qDoneWords and tlOpenWarn from thread-rules.ts
  const line = (from, n) => from.split('\n').find((l) => new RegExp(`^(export )?const ${n} = `).test(l)).replace(/^export /, '').replace(/\??: Loose/g, '').replace(/ as Loose/g, '').replace(/: \(q\) => boolean/, '').replace(/^const /, 'var ');
  const port = src === PLAIN;
  const consts = [line(port ? THREAD : src, 'tlDone'), ...['qOwnPick', 'qNowAnswer', 'qDoneWords', 'tlOpenWarn'].map((n) => line(port ? RULES : src, n))];
  vm.runInContext([...['detailAnswered', 'detailOptions', 'detailChips', 'answeredCard', 'detailActView'].map((n) => fn(src, n)), `function carryLine(a) { switch (a.class) {\n${carry}\n} }`, ...consts].join('\n'), ctx);
  return ctx;
}
const COPIES = { 'index.html': load(INDEX), 'words-plain.ts': load(PLAIN) };
const Q = { id: 'q-20261207-000000000-x', question: 'Should the save button read "Save" or "Store"?', status: 'answered', detail: true, ticket: 'console-01-copy', recommendation: 'Save', labels: ['Store'], answer: 'Store', channel: 'thread', answered_at: '2026-12-07T00:00:00Z' };
const O = { pick: 'Store', picked: true, files: [], act: null, target: null, why: null, shipped: null, building: { name: 'console-01-copy', pick: 'Save' }, works: [], nothing: null, fresh: null, fresh_via: null, fresh_from: null, parked: false, let_go: false };
const line = (html) => (/class="muted qv-detail">([\s\S]*?)<\/div>/.exec(html) ?? [])[1];

test('answeredCard: what shipped is the merged work and the pick its record states; where the answer stands is the state', () => {
  const lines = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (o, extra = {}) => line(c.answeredCard({ ...Q, ...extra, detail_outcome: { ...O, ...o } }));
    const seen = (l) => { (lines[name] ??= []).push(l); return l; };
    // not merged, their pick differs: applied before it merges, or a follow-up
    assert.equal(seen(card({ state: 'apply-in-ticket' })), 'Your pick: <b>Store</b>. console-01-copy is being built with <b>Save</b>. The supervisor applies your answer before console-01-copy merges, or in a small follow-up.', name);
    // merged with Save: the card names it, and says a follow-up is owed
    const SAVE = { name: 'console-01-copy', pick: 'Save', state: 'landed' };
    assert.equal(seen(card({ state: 'follow-up', shipped: SAVE })), 'Your pick: <b>Store</b>. console-01-copy shipped <b>Save</b>. The supervisor applies your answer in a small follow-up.', name);
    // their pick is the recommendation and the own ticket, unmerged, is built with it: nothing for the supervisor to
    // apply (round 27)
    assert.equal(seen(card({ state: 'pending', carried: true, pick: 'Save', target: 'console-01-copy' })), 'Your pick: <b>Save</b>. console-01-copy is being built with <b>Save</b>. That is what it is built with: nothing to change.', name);
    // round 28 (AV2): what it is being built with is what the record naming it states, not the recommendation
    assert.equal(seen(card({ state: 'apply-in-ticket', pick: 'Save', building: { name: 'console-01-copy', pick: 'Store' } })), 'Your pick: <b>Save</b>. console-01-copy is being built with <b>Store</b>. The supervisor applies your answer before console-01-copy merges, or in a small follow-up.', name);
    assert.equal(seen(card({ state: 'apply-in-ticket', building: { name: 'console-01-copy', pick: null } })), 'Your pick: <b>Store</b>. console-01-copy is being built; its record was corrected. The supervisor applies your answer before console-01-copy merges, or in a small follow-up.', name);
    // named work on its way
    assert.equal(seen(card({ state: 'pending', shipped: SAVE, target: 'console-02-fu' })), 'Your pick: <b>Store</b>. console-01-copy shipped <b>Save</b>. The supervisor applies your answer in console-02-fu, on its way.', name);
    // merged: what shipped is the follow-up with Store, never the recommendation
    assert.equal(seen(card({ state: 'logged', shipped: { name: 'console-02-fu', pick: 'Store', state: 'landed' } })), 'Your pick: <b>Store</b>. console-02-fu shipped <b>Store</b>. That is your answer: nothing to change.', name);
    // merged under a record that was since corrected: no pick is claimed for it
    assert.equal(seen(card({ state: 'follow-up', shipped: { name: 'console-02-fu', pick: null, state: 'landed' } })), 'Your pick: <b>Store</b>. console-02-fu merged; its record was corrected. The supervisor applies your answer in a small follow-up.', name);
    // work that won't land: why, and still owed
    assert.equal(seen(card({ state: 'follow-up', shipped: SAVE, why: 'console-02-fu was superseded' })), 'Your pick: <b>Store</b>. console-01-copy shipped <b>Save</b>. console-02-fu was superseded. The supervisor applies your answer in a small follow-up.', name);
    // nothing changed, with the supervisor's reason and evidence
    assert.equal(seen(card({ state: 'logged', pick: null, picked: false, shipped: SAVE, nothing: { why: 'a thank-you', evidence: 'console-03-x' } }, { answer: 'thanks!' })), 'console-01-copy shipped <b>Save</b>. Nothing changed for your answer: a thank-you (see console-03-x).', name);
    // a changed answer, from chat, is marked for the owner to check
    assert.match(seen(card({ state: 'follow-up', fresh: 'Store, in bold', fresh_via: 'question', fresh_from: 'chat' })), /^You changed your answer in chat, as the supervisor recorded it \(check it is what you said\): “Store, in bold”\. /, name);
    // parked and let go
    assert.equal(seen(card({ state: 'apply-in-ticket', parked: true })), 'Your pick: <b>Store</b>. console-01-copy will be built with <b>Save</b> once its goal runs again. Its goal is parked: the supervisor applies your answer once it runs again, before console-01-copy merges, or in a small follow-up.', name);
    assert.equal(seen(card({ state: 'apply-in-ticket', parked: true, let_go: true })), 'Your pick: <b>Store</b>. console-01-copy isn’t being built: its goal was let go. Its goal was let go: nothing is being built with your answer unless the goal comes back.', name);
    // the owner's words in bold, never a supervisor's label for them
    const said = c.answeredCard({ ...Q, answer: 'Store', said: 'Store please', detail_outcome: { ...O, pick: null, picked: false, state: 'follow-up' } });
    assert.doesNotMatch(said, /<div><b>Store<\/b><\/div>/, name);
    assert.equal((said.match(/You said/g) ?? []).length, 1, name);
    // no OK / Not right / Confirm rows any more
    assert.doesNotMatch(said, /data-dq-(ok|no|confirm)/, name);
  }
  assert.deepEqual(lines['words-plain.ts'], lines['index.html'], 'both copies draw the same');
});

test('the feed line of a carry-answer record names its work and pick, and follows where the work stands', () => {
  const heads = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const at = (state) => { c.DATA.ooda.answered = [{ id: Q.id, detail_outcome: { ...O, works: state ? [{ name: 'console-02-fu', pick: 'Store', state }] : [] } }]; };
    const head = (a) => c.carryLine({ class: 'carry-answer', refs: [Q.id, 'console-02-fu'], what: 'w', detail: { q: Q.id, work: 'console-02-fu', pick: 'Store', answer: 'x' }, ...a }).head;
    const got = [];
    for (const s of ['pending', 'landed', 'stopped', null]) { at(s); got.push(head({})); }
    got.push(c.carryLine({ class: 'carry-answer', refs: [Q.id], what: 'nothing changed: fine', detail: { q: Q.id, work: null, pick: 'Save', answer: 'x' } }).head);
    assert.deepEqual(got, [
      `Will ship your answer ([${Q.id}]) in console-02-fu, with “Store”`,
      `Shipped your answer ([${Q.id}]) in console-02-fu, with “Store”`,
      `Won’t ship your answer ([${Q.id}]) in console-02-fu, with “Store”: it won’t land`,
      `Named work to carry your answer ([${Q.id}]) in console-02-fu, with “Store”`,
      `Nothing changed for your answer ([${Q.id}]), the supervisor said`,
    ], name);
    heads[name] = got;
    // a carry-answer act of no detail question keeps its old line
    assert.match(c.carryLine({ class: 'carry-answer', refs: ['q-1'], what: 'applied your earlier answer to x y' }).head, /^Carried your earlier answer forward/, name);
  }
  assert.deepEqual(heads['words-plain.ts'], heads['index.html']);
});

test('the thread and Inbox lines: the answer now, and "nothing changed" with its reason', () => {
  for (const [name, c] of Object.entries(COPIES)) {
    assert.equal(c.qDoneWords({ ...Q, detail_outcome: { ...O, state: 'pending' } }), 'Done: Store', name);
    assert.equal(c.qDoneWords({ ...Q, answer: 'thanks!', detail_outcome: { ...O, picked: false, state: 'logged', nothing: { why: 'a thank-you', evidence: null } } }), 'You said: “thanks!”. Your pick: Store. Nothing changed: a thank-you', name);
    assert.equal(c.qNowAnswer({ ...Q, detail_outcome: { ...O, fresh: 'Store, in bold' } }), 'Store, in bold', name);
    assert.equal(c.qDoneWords({ ...Q, status: 'open', detail_closed: { from: 'merged', went_with: 'Save' } }), 'Closed unanswered: went with Save', name);
  }
});

test('the after-answer text left qAnswer, which draws open questions only', () => {
  for (const [name, src] of [['index.html', INDEX], ['words-plain.ts', PLAIN]]) {
    const body = fn(src, 'qAnswer');
    // it still parses (round 9: a second const closes in it broke the whole page)
    assert.doesNotThrow(() => new vm.Script(body), `${name}: qAnswer parses`);
    assert.doesNotMatch(body, /q\.detail && q\.answer != null/, `${name}: no answered branch in the open card`);
    // the open card's default line is qDefaultHtml's (main's planner-asks-1 round 25 holds the card to it), which
    // draws a detail question's line first (the merge of main into #961)
    assert.match(body, /\n {2}const def = qDefaultHtml\(q\);\n/, `${name}: the card's line is qDefaultHtml's`);
    const at = src.search(/^(export const qDefaultHtml = |function qDefaultHtml\()/m);
    assert.ok(at >= 0, `${name}: qDefaultHtml`);
    const dflt = src.slice(at, at + src.slice(at).search(/\n\};?\n/) + 3);
    assert.match(dflt, /^ {2}if \(q\.detail\) \{$/m, `${name}: a detail question's line comes first`);
    assert.match(dflt, /Won’t block anything\./, `${name}: the open card still says it won't block`);
    // round 9 (Q3/R3): the open card says plainly when it leaves the Inbox, and where to answer after
    assert.match(dflt, /const detailCloses = q\.detail_closes && q\.detail_closes\.at \? `It leaves your Inbox \$\{esc\(when\(q\.detail_closes\.at\)\)\}/, `${name}: when it closes`);
    assert.match(dflt, /hours after \$\{q\.ticket \? esc\(q\.ticket\) : 'its ticket'\} merges; after that, answer it from its card among the answered\./, `${name}: before the merge`);
    assert.match(dflt, /changed later if you differ\. \$\{detailCloses\}<\/p>/, `${name}: on the card`);
    // round 10: a parked goal's ticket is named as such
    assert.match(dflt, /q\.detail_closes\.from === 'parked' \? ' \(its ticket’s goal is parked\)'/, `${name}: parked`);
  }
});

test('the closed card\'s late answer is confirmed as an answer, never "Overruled" (round 10)', () => {
  const BOOT = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'data', 'boot.ts'), 'utf8');
  for (const [name, src] of [['index.html', INDEX], ['boot.ts', BOOT]]) {
    const at = src.indexOf('const id = over.dataset.overruleSend;');
    assert.ok(at > 0, `${name}: the send handler`);
    const body = src.slice(at, src.indexOf('restore:', at));
    assert.match(body, /const late = over\.dataset\.lateAnswer === '1';/, `${name}: knows a late answer`);
    assert.match(body, /\$\{late \? 'Your answer is in' : 'Overruled'\}: (<b>|\$\{)/, `${name}: says so`);
  }
});
