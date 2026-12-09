// Detail questions (ask --detail) on the owner's dashboard, once answered (PR #961 round 4, F FF1
// and FF2, E N1): an answered question is drawn by answeredCard (questionCard draws open ones only),
// so the detail line is there: the owner's own words (said, never the supervisor's label for them),
// what the work shipped with (detail_shipped), and whether their answer differs and where it stands
// (detail_outcome). And the feed line of a carry-answer act that names work to apply the answer
// follows where that work stands: "will apply it" while it is on its way, "applied" once it merged,
// "not applied" when it won't land or other work replaced it; never "carried forward" before then.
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
    isFilled: () => false, chipsHtml: (l) => l.map((f) => `[file ${f.name}]`).join(''), words: (x) => x, qinline: (t) => esc(t), when: (x) => x, compoundBox: ({ key, button, field }) => `[box ${key}]${button}${field}`,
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
  const consts = [line(port ? THREAD : src, 'tlDone'), ...['qOwnPick', 'qNowAnswer', 'qConfirmWords', 'detailWaits', 'qShut', 'qNothing', 'detailQuiet', 'qDoneWords', 'tlOpenWarn'].map((n) => line(port ? RULES : src, n))];
  vm.runInContext([...['detailAnswered', 'detailOptions', 'detailChips', 'answeredCard', 'detailActView'].map((n) => fn(src, n)), `function carryLine(a) { switch (a.class) {\n${carry}\n} }`, ...consts].join('\n'), ctx);
  return ctx;
}
const COPIES = { 'index.html': load(INDEX), 'words-plain.ts': load(PLAIN) };
const Q = { id: 'q-20261207-000000000-x', question: 'Should the save button read "Save" or "Store"?', status: 'answered', detail: true, ticket: 'console-01-copy', recommendation: 'Save', answer: 'Save', channel: 'thread', answered_at: '2026-12-07T00:00:00Z' };

test('answeredCard draws an answered detail question: the owner\'s words, what shipped, and where their answer stands', () => {
  const html = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (q) => c.answeredCard(q);
    // FF1 + E N1: a thread answer: the owner's own words, never the label in bold; not merged yet
    const thread = card({ ...Q, said: 'honestly I would rather it said Keep', detail_shipped: false, detail_outcome: { state: 'apply-in-ticket', act: null, target: null, why: null } });
    assert.match(thread, /class="muted qv-detail">You said: “honestly I would rather it said Keep”\. console-01-copy is being built with <b>Save<\/b>\. Your answer differs from it or adds to it: the supervisor reads your words and applies them before it merges, or in a small follow-up\./, `${name}: ${thread}`);
    assert.doesNotMatch(thread, /<div><b>Save<\/b><\/div>/, `${name}: the label the supervisor recorded is not shown as the owner's answer`);
    assert.equal((thread.match(/You said/g) ?? []).length, 1, `${name}: the owner's words once`);
    // merged: went ahead
    const shipped = card({ ...Q, answer: 'Store', detail_shipped: true, detail_outcome: { state: 'follow-up', act: null, target: null, why: null } });
    assert.match(shipped, /<div><b>Store<\/b><\/div>/, `${name}: an Inbox answer is the owner's own words`);
    assert.match(shipped, /console-01-copy went ahead with <b>Save<\/b>\. Your answer differs from it or adds to it: the supervisor reads your words and applies them in a small follow-up\./);
    // each state the outcome can be in
    const st = (o, extra = {}) => card({ ...Q, answer: 'Store', detail_shipped: true, detail_outcome: { act: 'a-1', target: null, why: null, ...o }, ...extra });
    assert.match(st({ state: 'matched', act: null }, { answer: 'Save' }), /went ahead with <b>Save<\/b>\. That is your pick: nothing to change\./);
    assert.match(st({ state: 'logged' }, { answer: 'Save' }), /That is your pick: nothing to change\./);
    // round 17: closed with nothing changed: the supervisor's reason, and the owner's OK or Not right
    const shut = { state: 'logged', closed: [{ answers: ['ok!'], act: 'a-1', why: 'they say Save is right', evidence: 'console-20-x', ok: false }] };
    const agreed = st(shut, { answer: 'Save is right, keep it' });
    assert.match(agreed, /<div><b>Save is right, keep it<\/b><\/div>/);
    assert.match(agreed, /went ahead with <b>Save<\/b>\. <\/div><div class="muted qv-detail dq-nothing">Nothing changed for “ok!”: they say Save is right \(see console-20-x\)<\/div><div class="row-inline dq-confirm-row"><button data-dq-ok="a-1">OK<\/button><button class="ghost" data-dq-no="a-1">Not right<\/button>/, `${name}: ${agreed}`);
    const peek = c.answeredCard({ ...Q, detail_shipped: true, detail_outcome: { act: 'a-1', ...shut } }, { inPeek: true });
    assert.match(peek, /Nothing changed for “ok!”: they say Save is right/);
    assert.doesNotMatch(peek, /data-dq-(ok|no)/, `${name}: a peek is read-only`);
    // OK'd: said for as long as it stands, and still theirs to call wrong; gone once later work applies an answer
    const nc = st({ state: 'logged', closed: [{ answers: ['ok!'], act: 'a-1', why: 'fine', evidence: null, ok: true }] }, { answer: 'Approved' });
    assert.match(nc, /Nothing changed for “ok!”: fine<\/div><div class="row-inline dq-confirm-row"><button class="ghost" data-dq-no="a-1">/, `${name}: ${nc}`);
    const two = (ok) => st({ state: 'pending', act: 'a-2', target: 'console-02-fu', closed: [{ answers: ['ok!'], act: 'a-1', why: 'fine', evidence: null, ok }] });
    assert.match(two(false), /will apply it in console-02-fu\..*Nothing changed for “ok!”: fine.*data-dq-ok="a-1"/s, `${name}: an earlier one waits for its OK whatever came after`);
    assert.doesNotMatch(two(true), /Nothing changed/);
    // round 8: the bare pick, recorded by the kit; round 13 (Z1): no supervisor reading to misread, so a
    // misclick or a change of mind is "Change my answer", never a correction of the kit's record
    const mt = st({ state: 'logged', matched: true }, { answer: 'Save' });
    assert.match(mt, /That is your pick: nothing to change\.<\/div>/);
    assert.doesNotMatch(mt, /data-correct/, `${name}: no correction under the bare pick`);
    assert.match(mt, /data-overrule-send="[^"]+" data-late-answer="1">Change my answer</, `${name}: the bare pick: change it`);
    assert.doesNotMatch(st({ state: 'logged', matched: true, act: null }, { answer: 'Save' }), /data-correct/, 'no act yet: nothing to correct');
    // round 8: a correction is the answer now
    // round 12 (X F5): their answer now is read, never "differs" before it is
    assert.match(st({ state: 'follow-up', act: null, fresh: 'No, I misclicked: Store' }, { answer: 'Save' }), /went ahead with <b>Save<\/b>\. You corrected it: “No, I misclicked: Store”\. The supervisor reads your answer now and, where it differs from <b>Save<\/b>, applies it in a small follow-up\./);
    // round 8: nobody answered, and its work merged long enough ago: closed unanswered
    const closed = card({ ...Q, status: 'open', answer: null, answered_at: null, detail_shipped: true, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z' }, detail_outcome: { state: 'open' } });
    assert.match(closed, /<div class="muted qv-detail">Closed unanswered: went with <b>Save<\/b>\. console-01-copy merged with it, and nothing waited on your answer\. If you differ, answer below: the supervisor follows it up\.<\/div>/, `${name}: ${closed}`);
    assert.match(closed, /<div class="meta">closed unanswered · 2026-12-08T00:00:00Z<\/div>/, `${name}: ${closed}`);
    // round 9 (Q3/R3): it keeps an answer box, as a defaulted question keeps Overrule; a late answer
    // posts answer <qid> on the question, still open in the log
    // round 10: nothing was decided over the owner, so the button says Answer, never Overrule
    assert.match(closed, new RegExp(`\\[box ov:${Q.id}\\]<button class="ghost" data-overrule-send="${Q.id}" data-late-answer="1">Answer</button>`), `${name}: the answer box`);
    assert.doesNotMatch(closed, /Overrule/, `${name}: no Overrule on a detail question`);
    assert.doesNotMatch(c.answeredCard({ ...Q, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z' }, detail_outcome: { state: 'open' } }, { inPeek: true }), /data-overrule/, `${name}: a peek is read-only`);
    // a superseded ticket closes the same way
    assert.match(card({ ...Q, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z', from: 'superseded' }, detail_outcome: { state: 'open' } }), /console-01-copy was superseded, and nothing waited on your answer\. If you differ, answer below/);
    // round 10: a ticket on a parked goal closes the same way; round 11 (N2): it says what is true,
    // that nothing has shipped: set aside, going ahead with the recommendation if the goal runs again
    const parked = card({ ...Q, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z', from: 'parked' }, detail_outcome: { state: 'open' } });
    assert.match(parked, /Set aside while its goal is parked: console-01-copy goes ahead with <b>Save<\/b> if the goal runs again, and nothing waits on your answer\. If you differ, answer below/, `${name}: ${parked}`);
    assert.doesNotMatch(parked, /went with|went ahead/, `${name}: nothing went anywhere`);
    // a defaulted question keeps Overrule
    assert.match(card({ ...Q, detail: undefined, status: 'defaulted' }), new RegExp(`data-overrule-send="${Q.id}">Overrule</button>`), `${name}: a defaulted card keeps Overrule`);
    // round 11 (U1): an answered detail card keeps a box for the owner's answer now; round 12 (X F4):
    // one control for one act; round 13 (Z1): the reading's misread control and the question's
    // "Change my answer" are two acts, so a card with a reading shows both
    assert.match(shipped, new RegExp(`\\[box ov:${Q.id}\\]<button class="ghost" data-overrule-send="${Q.id}" data-late-answer="1">Change my answer</button>`), `${name}: answered: a box to change it`);
    assert.match(agreed, /data-overrule-send="[^"]+" data-late-answer="1">Change my answer</, `${name}: a change of mind beside the reading`);
    assert.doesNotMatch(agreed, /Overrule/, `${name}: never Overrule`);
    assert.doesNotMatch(card({ ...Q, detail: undefined, status: 'answered' }), /data-overrule/, `${name}: a plain answered card has no box`);
    assert.match(st({ state: 'pending', target: 'console-02-fu' }), /Your answer differs from it: the supervisor will apply it in console-02-fu\./);
    assert.match(st({ state: 'logged', target: 'console-02-fu' }), /Your answer differs from it: applied in console-02-fu\./);
    assert.match(st({ state: 'lost', target: 'console-02-fu', why: 'console-02-fu was superseded' }), /Your answer differs from it and isn’t applied yet: console-02-fu was superseded\. The supervisor names other work for it\./);
    // a question that isn't a detail one keeps its card as it was
    const plain = card({ ...Q, detail: undefined, said: 'Store, please' });
    assert.match(plain, /<div><b>Save<\/b><\/div>/);
    assert.match(plain, /<div class="muted">You said: “Store, please”<\/div>/);
    assert.doesNotMatch(plain, /qv-detail/);
    html[name] = [thread, shipped, agreed, nc, closed];
  }
  assert.deepEqual(html['words-plain.ts'], html['index.html'], 'the apps port draws the same card');
});

test('the feed line of a carry-answer act on a detail question follows where its work stands', () => {
  const lines = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const at = (outcome, a) => { c.DATA.ooda.answered = outcome === undefined ? [] : [{ ...Q, detail_outcome: outcome }]; const v = c.detailActView(a, Q.id); assert.equal(JSON.stringify(c.carryLine(a)), JSON.stringify(v ?? c.carryLine({ ...a, detail: { reading: 'no-change' } })), `${name}: the feed's carry-answer line reads it`); return v; };
    const named = { id: 'a-2', class: 'carry-answer', refs: [Q.id, 'console-01-copy', 'console-02-fu'], what: `the owner answered detail question ${Q.id} "Store", not just the "Save" console-01-copy was built with: will apply it in follow-up ticket console-02-fu`, detail: { q: Q.id, answered_at: Q.answered_at, reading: 'applies' } };
    const pending = at({ state: 'pending', act: 'a-2', target: 'console-02-fu', why: null }, named);
    assert.equal(pending.head, `Will apply your answer ([${Q.id}]) in console-02-fu`, `${name}: named, not merged: will apply`);
    assert.doesNotMatch(`${pending.head} ${pending.detail}`, /Carried|applied it in/);
    const done = at({ state: 'logged', act: 'a-2', target: 'console-02-fu', why: null }, named);
    assert.equal(done.head, `Applied your answer ([${Q.id}]) in console-02-fu`, `${name}: merged: applied`);
    assert.match(done.detail, /: applied it in follow-up ticket console-02-fu$/);
    const lost = at({ state: 'lost', act: 'a-2', target: 'console-02-fu', why: 'console-02-fu was superseded' }, named);
    assert.equal(lost.head, `Your answer ([${Q.id}]) was not applied in console-02-fu`, `${name}: superseded: not applied`);
    assert.match(lost.detail, /^console-02-fu was superseded\. It said: /);
    // replaced by a later act (or corrected): this one's work was not where it was applied
    const old = at({ state: 'pending', act: 'a-9', target: 'console-03-fu', why: null }, named);
    assert.equal(old.head, `Your answer ([${Q.id}]) was not applied in console-02-fu`);
    // after the owner corrected it, the supervisor closed it with nothing changed: not "not applied"
    const agreed = at({ state: 'logged', act: 'a-9', target: null, why: null, closed: [{ answers: ['ok!'], act: 'a-9', why: 'x', ok: false }] }, named);
    assert.equal(agreed.head, `Your answer ([${Q.id}]) needed nothing applied: nothing changed, the supervisor said since`);
    assert.doesNotMatch(`${agreed.head} ${agreed.detail}`, /not applied/);
    // a hand act the kit reads the same way (no detail field), on its own ticket
    const hand = { id: 'a-3', class: 'carry-answer', refs: [Q.id, 'console-01-copy'], what: 'carried the answer' };
    assert.equal(at({ state: 'pending', act: 'a-3', target: 'console-01-copy', why: null }, hand).head, `Will apply your answer ([${Q.id}]) in console-01-copy`);
    assert.equal(at({ state: 'lost', act: 'a-3', target: 'console-01-copy', why: 'console-01-copy had already merged when a-3 named it' }, hand).head, `Your answer ([${Q.id}]) was not applied in console-01-copy`);
    // the question past the 80 newest answered: nothing known, so nothing claimed
    assert.equal(at(undefined, named).head, `Named work to apply your answer ([${Q.id}]) in console-02-fu`);
    // done when written (a match, nothing changed), or no detail question at all: the usual line
    assert.equal(at({ state: 'logged', act: 'a-4', target: null, why: null, closed: [] }, { ...named, id: 'a-4', detail: { ...named.detail, reading: 'no-change' } }), null);
    assert.equal(at({ state: 'logged', act: 'a-5', target: null, why: null }, { ...named, id: 'a-5', detail: { ...named.detail, reading: 'matched' } }), null);
    c.DATA.ooda.answered = [{ ...Q, detail: undefined }];
    assert.equal(c.detailActView(hand, Q.id), null, `${name}: an ordinary question's act keeps its line`);
    lines[name] = [pending, done, lost, agreed];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port says the same');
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
    assert.match(body, /\$\{late \? 'Your answer is in' : 'Overruled'\}: <b>/, `${name}: says so`);
  }
});

test('round 11: the card says how the answer now came, and names work still carrying what the owner dropped', () => {
  const lines = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (o, extra = {}) => c.answeredCard({ ...Q, answer: 'Store', detail_shipped: true, detail_outcome: { act: null, target: null, why: null, ...o }, ...extra });
    // U1: a new answer, with no act to correct
    const again = card({ state: 'follow-up', fresh: 'Never mind, keep Save', fresh_via: 'question' });
    assert.match(again, /went ahead with <b>Save<\/b>\. You changed your answer: “Never mind, keep Save”\. The supervisor reads your answer now/, `${name}: ${again}`);
    assert.doesNotMatch(again, /differs from it/, `${name}: round 12 (X F5)`);
    // V1 B: work still on its way with what they dropped
    const stale = card({ state: 'follow-up', fresh: 'Never mind, keep Save', fresh_via: 'act', stale: [{ name: 'console-11-fu', pick: 'Store' }] });
    assert.match(stale, /You corrected it: “Never mind, keep Save”\. console-11-fu \(“Store”\) still carries what you dropped\. /, `${name}: ${stale}`);
    assert.match(card({ state: 'pending', target: 'console-12-fu', stale: [{ name: 'console-11-fu', pick: 'Store' }] }), /console-11-fu \(“Store”\) still carries what you dropped\. /, `${name}: beside work on its way`);
    assert.doesNotMatch(stale, /will apply|applied in/, `${name}: never says it will apply it`);
    // V1 A: shipped already: said, whatever was read
    const live = card({ state: 'logged', act: 'a-2', closed: [{ answers: ['ok!'], act: 'a-2', why: 'they accept it', ok: false }], fresh: 'Never mind, keep Save', fresh_via: 'act', stale_merged: [{ name: 'console-10-fu', pick: 'Store' }] });
    assert.match(live, /console-10-fu \(“Store”\) already shipped what you dropped since\. <\/div><div class="muted qv-detail dq-nothing">Nothing changed for “ok!”: they accept it/, `${name}: ${live}`);
    // V2: parked
    assert.match(card({ state: 'apply-in-ticket', parked: true }, { detail_shipped: false }), /Its goal is parked: the supervisor reads your words and applies them once it runs again, before console-01-copy merges, or in a small follow-up\./, `${name}: parked`);
    // the feed: the follow-up that shipped what they dropped, and one still carrying it
    c.DATA.ooda.answered = [{ ...Q, detail_outcome: { state: 'logged', closed: [], act: 'a-9', target: null, stale_merged: [{ name: 'console-10-fu', pick: 'Store' }], stale: [] } }];
    const shipped = c.detailActView({ id: 'a-1', class: 'carry-answer', refs: [Q.id, 'console-01-copy', 'console-10-fu'], what: 'will apply it in follow-up ticket console-10-fu', detail: { reading: 'applies' } }, Q.id);
    assert.match(shipped.head, /^Applied your earlier answer \(\[q-[^\]]+\]\) in console-10-fu; you changed it since$/, `${name}: ${shipped.head}`);
    assert.doesNotMatch(shipped.head, /needed nothing applied/, `${name}: never "nothing applied" when it shipped`);
    c.DATA.ooda.answered = [{ ...Q, detail_outcome: { state: 'follow-up', act: null, target: null, stale_merged: [], stale: [{ name: 'console-11-fu', pick: 'Store' }] } }];
    const onWay = c.detailActView({ id: 'a-3', class: 'carry-answer', refs: [Q.id, 'console-01-copy', 'console-11-fu'], what: 'will apply it in follow-up ticket console-11-fu', detail: { reading: 'applies' } }, Q.id);
    assert.match(onWay.head, /^Was to apply your earlier answer \(\[q-[^\]]+\]\) in console-11-fu; you changed it since, so the supervisor stops it or changes it$/, `${name}: ${onWay.head}`);
    lines[name] = [again, stale, live, shipped, onWay];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port says the same');
});

test('round 12: the parked card says what is true, one control per act, the answer now is read, and a chat record is marked', () => {
  const lines = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (o, extra = {}) => c.answeredCard({ ...Q, answer: 'Store', detail_shipped: false, detail_outcome: { act: null, target: null, why: null, ...o }, ...extra });
    // X F2: an answered question on a parked goal isn't being built
    const parked = card({ state: 'apply-in-ticket', parked: true });
    assert.match(parked, /console-01-copy will be built with <b>Save<\/b> once its goal runs again\./, `${name}: ${parked}`);
    assert.doesNotMatch(parked, /is being built/, `${name}: not while parked`);
    // X F3: closed while parked: set aside, on the meta line and in the thread, never "went with"
    const closed = { ...Q, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z', from: 'parked' }, detail_outcome: { state: 'open' } };
    const pc = c.answeredCard(closed);
    assert.match(pc, /<div class="meta">set aside while its goal is parked · 2026-12-08T00:00:00Z<\/div>/, `${name}: ${pc}`);
    assert.doesNotMatch(pc, /closed unanswered|went with/, `${name}: nothing went anywhere`);
    const tl = c.tlDone(closed, closed);
    assert.match(tl, /<div class="meta">set aside while its goal is parked<\/div>/, `${name}: ${tl}`);
    assert.doesNotMatch(tl, /went with/, `${name}: the thread too`);
    assert.match(c.tlDone(Q, { ...closed, detail_closed: { went_with: 'Save', at: 'x', from: 'merged' } }), /closed unanswered: went with Save/, `${name}: a merged close still went with it`);
    // X F4: short placeholders; every answered card has one "Change my answer" (Z1)
    for (const o of [{ state: 'logged', closed: [{ answers: ['ok!'], act: 'a-1', why: 'fine', ok: false }], act: 'a-1' }, { state: 'logged', matched: true, act: 'a-1' }]) {
      const h = card(o, { detail_shipped: true });
      assert.equal((h.match(/data-overrule-send=/g) ?? []).length, 1, `${name}: one Change my answer: ${h}`);
      // round 14: the box's words go beside the owner's pick (its chips)
      assert.match(h, /data-overrule="[^"]+" rows="1" placeholder="Your words \(optional\)"/, `${name}: the box's placeholder`);
    }
    const box = card({ state: 'follow-up' }, { detail_shipped: true });
    assert.equal((box.match(/data-correct=|data-overrule-send=/g) ?? []).length, 1, `${name}: one control: ${box}`);
    assert.match(box, /placeholder="Your words \(optional\)"/);
    // X F5: after a re-answer, read, not "differs"
    const again = card({ state: 'apply-in-ticket', fresh: 'Actually keep Save', fresh_via: 'question' });
    assert.match(again, /You changed your answer: “Actually keep Save”\. The supervisor reads your answer now and, where it differs from <b>Save<\/b>, applies it before it merges, or in a small follow-up\./, `${name}: ${again}`);
    assert.doesNotMatch(again, /Your answer differs/);
    // W minor: a new answer the supervisor recorded from chat is marked, for the owner to check
    const chat = card({ state: 'follow-up', fresh: 'never mind, Save is fine', fresh_via: 'question', fresh_from: 'chat' }, { detail_shipped: true });
    assert.match(chat, /You changed your answer in chat, as the supervisor recorded it \(check it is what you said\): “never mind, Save is fine”\./, `${name}: ${chat}`);
    assert.match(card({ state: 'follow-up', fresh: 'keep Save', fresh_via: 'act', fresh_from: 'chat' }), /You corrected it in chat, as the supervisor recorded it \(check it is what you said\): “keep Save”/);
    lines[name] = [parked, pc, tl, box, again, chat];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port says the same');
});

test('round 13: the bold line is the answer now, merged dropped work owes its restore, and a let-go goal is let go', () => {
  const lines = {};
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (o, extra = {}) => c.answeredCard({ ...Q, answer: 'Store', detail_shipped: true, detail_outcome: { act: null, target: null, why: null, ...o }, ...extra });
    // Z2: "keep Save" after the follow-up shipped Store: the answer now in bold, and a restore owed
    const live = card({ state: 'follow-up', fresh: 'Never mind, keep Save', fresh_via: 'question', stale_merged: [{ name: 'console-32-fu', pick: 'Store' }] });
    assert.match(live, /<div><b>Never mind, keep Save<\/b><\/div>/, `${name}: the answer now in bold: ${live}`);
    assert.doesNotMatch(live, /<div><b>Store<\/b><\/div>/, `${name}: not the dropped answer`);
    assert.match(live, /console-32-fu \(“Store”\) already shipped what you dropped since\. The supervisor puts your answer now back in a small follow-up\./, `${name}: ${live}`);
    assert.doesNotMatch(live, /where it differs from/, `${name}: never "where it differs"`);
    // Z3: let go, not parked, and no work promised
    const lg = card({ state: 'apply-in-ticket', parked: true, let_go: true }, { detail_shipped: false });
    assert.match(lg, /console-01-copy isn’t being built: its goal was let go\. Its goal was let go: nothing is being built with your answer unless the goal comes back\./, `${name}: ${lg}`);
    assert.doesNotMatch(lg, /parked|will be built|once it runs again/, `${name}: let go is not parked: ${lg}`);
    const closed = { ...Q, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z', from: 'parked', let_go: true }, detail_outcome: { state: 'open' } };
    const lc = c.answeredCard(closed);
    assert.match(lc, /Set aside: its goal was let go, so console-01-copy isn’t being built, and nothing waits on your answer\. You can still answer below\./, `${name}: ${lc}`);
    assert.match(lc, /<div class="meta">set aside: its goal was let go · 2026-12-08T00:00:00Z<\/div>/, `${name}: ${lc}`);
    assert.doesNotMatch(lc, /parked|goes ahead|follows it up/, `${name}: ${lc}`);
    const tl = c.tlDone(closed, closed);
    assert.match(tl, /<div class="meta">set aside: its goal was let go<\/div>/, `${name}: ${tl}`);
    lines[name] = [live, lg, lc, tl];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port says the same');
});

test('round 14: the card shows the owner\'s pick, a reading of their later words waits for their one-click Confirm, and the boxes carry chips', () => {
  const lines = {};
  const QS = { ...Q, labels: ['Save', 'Store'] };
  for (const [name, c] of Object.entries(COPIES)) {
    const card = (o, extra = {}, opts = {}) => c.answeredCard({ ...QS, answer: 'Store', detail_shipped: true, detail_outcome: { act: null, target: null, why: null, ...o }, ...extra }, opts);
    // the pick line: the owner's own, or the supervisor's reading when they never picked, said as such
    const mine = card({ state: 'pending', target: 'console-02-fu', pick: 'Store', pick_owner: true });
    assert.match(mine, /went ahead with <b>Save<\/b>\. Your pick: <b>Store<\/b>\. Your answer differs from it: the supervisor will apply it in console-02-fu\./, `${name}: ${mine}`);
    const read = card({ state: 'pending', target: 'console-02-fu', pick: 'Store', pick_owner: false }, { said: 'go with store' });
    assert.match(read, /The supervisor read your words as <b>Store<\/b>; you haven’t picked\./, `${name}: ${read}`);
    assert.doesNotMatch(read, /Your pick:/, `${name}: never the owner's pick when it is a reading`);
    // the bare pick: said once
    const bare = card({ state: 'logged', matched: true, pick: 'Save', pick_owner: true }, { answer: 'Save' });
    assert.match(bare, /Your pick: <b>Save<\/b>\. There is nothing to change\./, `${name}: ${bare}`);
    // what they moved off
    const moved = card({ state: 'follow-up', pick: 'Save', pick_owner: true, dropped: ['Store'], fresh: 'Save', fresh_via: 'question' });
    assert.match(moved, /You moved off “Store”\./);
    // a later answer that is only the pick isn't said twice ("Your pick: Save. You changed your answer: “Save”.")
    assert.doesNotMatch(moved, /You changed your answer/, `${name}: ${moved}`);
    assert.match(card({ state: 'follow-up', pick: 'Save', pick_owner: true, dropped: ['Store'], fresh: 'Save — call it Keep', fresh_via: 'question' }), /You changed your answer: “Save — call it Keep”\./);
    // a proposal: shown, not applied; Confirm and Change, one click each; none in a peek
    const o = { state: 'logged', matched: true, act: 'a-1', pick: 'Save', pick_owner: true, proposed: [{ pick: 'Store', words: 'never mind, Store', from: 'chat' }] };
    const prop = card(o, { answer: 'Save' });
    assert.match(prop, /<div class="muted qv-detail dq-proposed">The supervisor reads your words as: <b>Store<\/b>\. Not confirmed yet: “never mind, Store” \(in chat\); until you confirm, your pick stays <b>Save<\/b>\.<\/div>/, `${name}: ${prop}`);
    assert.match(prop, new RegExp(`<button data-dq-confirm="${QS.id}" data-dq-pick="Store">Confirm</button><button class="ghost" data-dq-change="${QS.id}">Change</button>`), `${name}: one click`);
    // round 16: a second reading hides none, each with its Confirm; and every file given shows
    const two = card({ ...o, proposed: [...o.proposed, { pick: 'Keep', words: 'or Keep', from: null }], files: [{ name: 'late.png', path: '/x/late.png', bytes: 3 }] }, { answer: 'Save' });
    assert.deepEqual([...two.matchAll(/data-dq-pick="([^"]+)">Confirm/g)].map((m) => m[1]), ['Store', 'Keep'], `${name}: ${two}`);
    assert.match(two, /late\.png/, `${name}: a file sent with a later answer`);
    const peek = card(o, { answer: 'Save' }, { inPeek: true });
    assert.match(peek, /reads your words as: <b>Store<\/b>/, `${name}: a peek shows it`);
    assert.doesNotMatch(peek, /data-dq-confirm|data-dq-change|data-dq-chip/, `${name}: a peek is read-only`);
    assert.doesNotMatch(card({ ...o, proposed: [] }, { answer: 'Save' }), /dq-proposed|data-dq-confirm/, `${name}: no proposal, no Confirm`);
    // chips in "Change my answer": every option, none preselected (round 15, AC4)
    const chips = (h) => [...h.matchAll(/<input type="radio" name="dq-[^"]+" value="([^"]+)" data-dq-chip="[^"]+"( checked)?>/g)].map((m) => `${m[1]}${m[2] ? '*' : ''}`);
    assert.deepEqual(chips(mine), ['Save', 'Store'], `${name}: only a chip the owner chooses is their pick`);
    assert.deepEqual(chips(read), ['Save', 'Store'], `${name}: nor the supervisor's reading`);
    assert.doesNotMatch(`${mine}${read}${bare}`, /choice[^"]* picked/, `${name}: nor drawn as picked`);
    assert.deepEqual(chips(bare), ['Save', 'Store'], `${name}: ${bare}`);
    assert.match(mine, /<div class="choices dq-chips"[^>]*>.*<\/div><div class="row-inline">\[box ov:/s, `${name}: chips above the box`);
    // the recommendation is a chip even when the options leave it out
    assert.deepEqual(chips(c.answeredCard({ ...Q, detail_shipped: true, detail_outcome: { state: 'logged', matched: true, pick: 'Save', pick_owner: true } })), ['Save'], `${name}: the recommendation alone`);
    // a card closed unanswered: the same chips, none preselected
    const closed = c.answeredCard({ ...QS, status: 'open', answer: null, answered_at: null, detail_closed: { went_with: 'Save', at: '2026-12-08T00:00:00Z' }, detail_outcome: null });
    assert.deepEqual(chips(closed), ['Save', 'Store'], `${name}: ${closed}`);
    // AB F3, F2: as listed (the Resolved feed, the thread's copy): the answer now, or closed unanswered said so
    const now = { ...QS, answer: 'Store', detail_outcome: { fresh: 'Never mind, keep Save', pick: 'Store', pick_owner: true, picked: false } };
    assert.equal(c.qDoneWords(now), 'You said: “Never mind, keep Save”. Your pick: Store', `${name}: the answer now`);
    assert.equal(c.qDoneWords({ ...QS, answer: 'Store' }), 'Done: Store');
    assert.equal(c.qDoneWords({ ...QS, status: 'open', answer: null, detail_closed: { went_with: 'Save' } }), 'Closed unanswered: went with Save');
    assert.equal(c.qDoneWords({ ...QS, status: 'open', answer: null, detail_closed: { went_with: 'Save', from: 'parked' } }), 'Set aside while its goal is parked');
    assert.equal(c.qDoneWords({ ...QS, status: 'open', answer: null, detail_closed: { went_with: 'Save', from: 'parked', let_go: true } }), 'Set aside: its goal was let go');
    assert.equal(c.qDoneWords({ ...QS, status: 'withdrawn' }), 'Withdrawn');
    assert.match(c.tlDone(QS, now), /<div><b>You said: “Never mind, keep Save”\. Your pick: Store<\/b><\/div>/, `${name}: the thread's copy shows the answer now`);
    assert.doesNotMatch(c.tlDone(QS, { ...QS, status: 'open', answer: null, detail_closed: { went_with: 'Save' } }), /<b>/, `${name}: no empty answer`);
    // AB F2: the resolve bar counts only questions still in the Inbox
    const t = { questions: [{ id: 'q-a', status: 'open' }, { id: 'q-b', status: 'open' }, { id: 'q-c', status: 'answered' }] };
    assert.match(c.tlOpenWarn(t, () => false), /2 questions asked here are still open/);
    assert.match(c.tlOpenWarn(t, (q) => q.id === 'q-b'), /1 question asked here is still open/);
    assert.equal(c.tlOpenWarn(t, () => true), '', `${name}: closed ones left out`);
    lines[name] = [mine, read, bare, prop, peek, closed, c.tlDone(QS, now)];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port draws the same');
});

test('round 14: the open detail card takes a pick, the box sends it, Confirm sends the reading as the owner\'s pick, and the thread never shows an empty pick', () => {
  const BOOT = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'data', 'boot.ts'), 'utf8');
  for (const [name, src] of [['index.html', INDEX], ['words-plain.ts', PLAIN]]) {
    assert.match(fn(src, 'qAnswer'), /list\.length && !\['owner-action', 'goal-approval'\]\.includes\(q\.kind\) \? `\s*<label class="choice[^`]*Something else/, `${name}: "Something else" on a detail card too (round 15)`);
    assert.match(fn(src, 'questionCard'), /icks\[q\.id\] === undefined && q\.kind !== 'owner-action' && !q\.detail\)/, `${name}: an open detail card preselects nothing (round 15, AC4)`);
  }
  for (const [name, src] of [['index.html', INDEX], ['boot.ts', BOOT]]) {
    assert.doesNotMatch(src, /qv\?\.detail && radios\.length/, `${name}: words alone are an answer (round 15)`);
    const at = src.indexOf('const id = over.dataset.overruleSend;');
    const body = src.slice(at, src.indexOf('restore:', at));
    assert.match(body, /if \(chips\.length && !chip && !answer\.trim\(\) && !files\.length\) \{/, `${name}: the box needs a chip, words or a file`);
    assert.match(body, /body: \{ id, answer, choice: chip \|\| null,/, `${name}: the chip is the pick`);
    const cf = src.slice(src.indexOf("closest('[data-dq-confirm]')"), src.indexOf("closest('[data-dq-change]')"));
    assert.match(cf, /choice = dqConfirm\.dataset\.dqPick/, `${name}: Confirm`);
    assert.match(cf, /build: \(\) => \(\{ action: 'answer', body: \{ id, answer: '', choice, \.\.\.\(seen \? \{ seen \} : \{\}\) \} \}\)/, `${name}: posts the reading as the owner's pick, no words`);
  }
  // AB F2: a detail question closed unanswered, still open in the thread's read, is no "You picked" bubble
  const qa = fn(INDEX, 'qaTurn');
  assert.match(qa, /if \(page\?\.detail_closed && !ANSWERED\.has\(q\.id\)\) return null;/);
  assert.match(qa, /ANSWERED\.get\(q\.id\) \?\? \(page\?\.detail \? qNowAnswer\(page\) : q\.detail \? qNowAnswer\(q\) : null\) \?\? q\.answer/);
  // the Resolved row, both copies
  for (const [name, src] of [['index.html', INDEX], ['feed.ts', FEED]]) assert.match(src, /title: qplain\(q\.question, q\.links\), last: qDoneWords\(q\) \}\)\),/, `${name}: the Resolved row`);
  for (const [name, src] of [['index.html', INDEX], ['thread.ts', THREAD]]) assert.equal((src.match(/tlOpenWarn\(t, \(q(: Loose)?\) => !!dataAnswered\(q\.id\)\)/g) ?? []).length, 2, `${name}: both resolve bars`);
});

test('round 15: a reading is never shown as the owner\'s pick, a waiting one has its row, work says what it did, and hostile text stays text', () => {
  const lines = {};
  const HOSTILE = `"><img src=x onerror='alert(1)'><script>`;
  const raw = /<img|<script|"">/;
  for (const [name, c] of Object.entries(COPIES)) {
    const QS = { ...Q, labels: ['Save', 'Store'] };
    const card = (o, extra = {}) => c.answeredCard({ ...QS, answer: 'Save', detail_shipped: true, detail_outcome: { act: null, target: null, why: null, pick: 'Save', pick_owner: true, picked: true, ...o }, ...extra });
    // AD3: "never Store", labelled Store by the supervisor
    const never = { ...QS, answer: 'Store', said: 'never Store', detail_outcome: { pick: 'Store', pick_owner: false, picked: false } };
    assert.equal(c.qOwnPick(never), false);
    assert.equal(c.qDoneWords(never), 'You said: “never Store”. The supervisor read it as Store');
    // the thread's own copy, with no outcome beside it
    assert.equal(c.qNowAnswer({ ...QS, answer: 'Store', said: 'never Store' }), 'You said: “never Store”');
    assert.equal(c.qOwnPick({ ...QS, answer: 'Store', detail_outcome: { pick: 'Store', pick_owner: true, picked: true } }), true);
    assert.equal(c.qDoneWords({ ...QS, answer: 'Call it Keep', detail_outcome: { pick: null, picked: false } }), 'You said: “Call it Keep”');
    assert.equal(c.qDoneWords({ ...QS, detail: undefined, answer: 'Store', said: 'go with Store' }), 'Done: Store', `${name}: other questions as before`);
    // AD5
    const waits = { ...QS, detail_outcome: { pick: 'Save', pick_owner: true, picked: true, proposed: [{ pick: 'Store', words: 'Store', from: 'chat' }] } };
    assert.equal(c.qDoneWords(waits), 'Confirm or change: Store, as the supervisor reads your words');
    assert.deepEqual([...c.detailWaits({ ooda: { answered: [never, waits] } })].map((q) => q.detail_outcome.pick), ['Save']);
    assert.equal(c.detailWaits(null).length, 0);
    // two readings as the same option are said once (round 17)
    assert.equal(c.qDoneWords({ ...QS, detail_outcome: { ...waits.detail_outcome, proposed: ['Store', 'Store', 'Keep'].map((pick) => ({ pick })) } }), 'Confirm or change: Store or Keep, as the supervisor reads your words');
    // round 17: the quiet row, until the owner's OK; a waiting reading's own row shows the card instead
    const quiet = (closed, o = {}) => ({ ...QS, detail_outcome: { pick: 'Save', pick_owner: true, picked: true, act: 'a-1', closed, ...o } });
    const shut = quiet([{ answers: ['Store', 'ok!'], act: 'a-1', why: 'it is live', ok: false }]);
    const okd = quiet([{ answers: ['Store', 'ok!'], act: 'a-1', why: 'it is live', ok: true }]);
    assert.deepEqual([...c.detailQuiet({ ooda: { answered: [never, okd, shut, quiet(shut.detail_outcome.closed, { proposed: waits.detail_outcome.proposed })] } })], [shut], `${name}: the quiet rows`);
    assert.equal(c.detailWaits({ ooda: { answered: [shut] } }).length, 0, `${name}: in no count`);
    for (const q of [shut, okd]) assert.match(c.qDoneWords(q), /Nothing changed for “Store”, “ok!”: it is live/, `${name}: among the answered`);
    // AD6: the recommendation put back, or words beside it, never "differs from it"
    const back = card({ state: 'logged', target: 'console-24-back', undone: [{ name: 'console-23-store', pick: 'Store' }], dropped: ['Store'] });
    assert.match(back, /You moved off “Store”\. Put back in console-24-back\./, `${name}: ${back}`);
    const will = card({ state: 'pending', target: 'console-24-back', stale_merged: [{ name: 'console-23-store', pick: 'Store' }] });
    assert.match(will, /console-23-store \(“Store”\) already shipped what you dropped since\. The supervisor will put it back in console-24-back\./, `${name}: ${will}`);
    const beside = card({ state: 'logged', target: 'console-25-caps', fresh: 'Save — in capitals' });
    assert.match(beside, /Your answer is applied in console-25-caps\./);
    assert.doesNotMatch(`${back}${will}${beside}`, /differs from it|already shipped what you dropped since\. Put back/, `${name}: true after a put-back`);
    const none = card({ state: 'logged', act: 'a-1', closed: [{ answers: ['ok!'], act: 'a-1', why: 'Store is live', evidence: 'console-20-store', ok: false }], pick: 'Store' });
    // the feed line of work since undone
    c.DATA.ooda.answered = [{ ...Q, detail_outcome: { state: 'logged', act: 'a-9', target: 'console-24-back', undone: [{ name: 'console-23-store', pick: 'Store' }] } }];
    const feed = c.detailActView({ id: 'a-1', class: 'carry-answer', refs: [Q.id, 'console-23-store'], what: 'will apply it', detail: { reading: 'applies' } }, Q.id);
    assert.match(feed.head, /; you changed it, and it was put back since$/);
    // AD7: hostile options and words, in the proposal line, its button, the chips, the reading and the thread
    const bad = card({ state: 'logged', matched: true, proposed: [{ pick: HOSTILE, words: HOSTILE, from: 'chat' }] }, { labels: ['Save', HOSTILE] });
    assert.doesNotMatch(bad, raw, `${name}: ${bad}`);
    assert.equal(bad.split(esc(HOSTILE)).length - 1, 5, `${name}: the proposal's pick, words and button, the chip's value and label: ${bad}`);
    const bad2 = card({ state: 'logged', act: HOSTILE, closed: [{ answers: [HOSTILE], act: HOSTILE, why: HOSTILE, evidence: HOSTILE, ok: false }], pick: HOSTILE, pick_owner: false, dropped: [HOSTILE], undone: [{ name: HOSTILE, pick: HOSTILE }], fresh: `${HOSTILE} x` });
    assert.doesNotMatch(bad2, raw, `${name}: ${bad2}`);
    assert.doesNotMatch(c.tlDone(QS, { ...never, said: HOSTILE, detail_outcome: { pick: HOSTILE } }), raw, `${name}: the thread's copy`);
    lines[name] = [back, will, beside, none, feed, bad, bad2];
  }
  assert.equal(JSON.stringify(lines['words-plain.ts']), JSON.stringify(lines['index.html']), 'the apps port draws the same');
  // the thread's bubble, and the counts and rows in both copies
  assert.match(fn(INDEX, 'qaTurn'), /esc\(own \? `You picked: \$\{answer\}` : ANSWERED\.has\(q\.id\) \? `You said: “\$\{answer\}”` : answer\)/);
  const at = (p) => fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', p), 'utf8');
  for (const [name, count, panel, feed] of [['index.html', INDEX, INDEX, INDEX], ['the port', at('data/boot.ts'), at('threads-panel/panel.ts'), FEED]]) {
    assert.match(count, /\.length \+ detailWaits\(d\)\.length \+ \(d\.ooda/, `${name}: the Inbox's number`);
    assert.match(panel, /TL\.threads, promptCount\(\) \+ detailWaits\(d\)\.length\)/, `${name}: the panel's count`);
    assert.match(feed, /qRows\.push\(\.\.\.detailWaits\(d\)\.map\(.*key: `confirm:\$\{q\.id\}`, el: `a-\$\{q\.id\}`.*last: qConfirmWords\(q\)/, `${name}: its row`);
    // round 17: the quiet rows come after every question and every thread whose move is the owner's
    assert.match(feed, /k: 'For your OK'/, name);
    assert.match(feed, /return \[\.\.\.qRows, \.\.\.tRows\.filter\(.*asking\), \.\.\.quiet\];/, `${name}: last among the questions`);
    assert.match(feed, /return \[\.\.\.qRows, \.\.\.lessons, \.\.\.tRows\.slice\(0, asks\), \.\.\.quiet, \.\.\.tRows\.slice\(asks\)\];/, `${name}: below what asks them`);
    // the fold past the third quiet row (round 18): the two lines, run with stand-ins
    const two = feed.split('\n').filter((l) => /^ {2}const (oks|quiet)\b/.test(l)).map((l) => l.replace(/: Loose(\[\])?/g, '')).join('\n');
    const fold = (n) => vm.runInNewContext(`${two}; quiet`, { detailQuiet: () => Array.from({ length: n }, (_, i) => ({ id: `q${i}` })), qplain: (t) => t, qNothing: () => 'x', feedRowHtml: (r) => `<li>${r.key}</li>`, d: {} });
    assert.deepEqual([...fold(3)].map((r) => r.key), ['quiet:q0', 'quiet:q1', 'quiet:q2'], `${name}: three are not folded`);
    const four = fold(5);
    assert.deepEqual([...four].map((r) => r.key), ['quiet:q0', 'quiet:q1', 'quiet:q2', 'quiet-more'], `${name}: past the third, one fold`);
    assert.match(four[3].html, /<summary>2 more for your OK<\/summary><ul class="qt-feed"><li>quiet:q3<\/li><li>quiet:q4<\/li><\/ul>/, name);
    assert.doesNotMatch(`${count}${panel}`, /detailQuiet\([^)]*\)\.length/, `${name}: in no count`);
    // and what each click posts
    assert.match(count, /build: \(\) => \(\{ action: 'correct', body: ok \? \{ id, ok: true \} : \{ id, reason: 'Not right' \} \}\)/, `${name}: OK and Not right`);
  }
  // round 17 (AH2): someone who may only look can press none of them, in both copies
  const css = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'shell', 'view-only.css'), 'utf8');
  const js = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'lib', 'shell-view-only.ts'), 'utf8');
  for (const [name, list] of [['index.html js', INDEX.match(/const VIEW_WRITES = .*/)[0]], ['index.html css', INDEX.match(/body\.view-only :is\(\[data-answer\].*/)[0]], ['port js', js.match(/const VIEW_WRITES = .*/)[0]], ['port css', css.match(/body\.view-only :is\(\[data-answer\].*/)[0]]]) {
    for (const b of ['[data-dq-confirm]', '[data-dq-ok]', '[data-dq-no]']) assert.ok(list.includes(b), `${name}: ${b}`);
  }
});
