// Stacked tickets (the owner, 2026-12-03: build on work that hasn't passed their check), from the
// finals at abf66679: a deferral is not a decline (the stack waits on the owner), a move begins at the
// change that made it and gives way once acted on, and each new state has one honest move, every one
// read as next-move@1 and every command run as its holder would. Run with TMUX unset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleet, shaped, runMove } from './lib/stack-fleet.mjs';
import { lander } from './lib/done-elsewhere.mjs';

const B = 'b-01-base';
const T = 's-02-stacked';
const C = 'c-03-other';
const H = 3600000;
const LATER = "Can't right now";

// a ticket finished at awaiting-word with an open owner check: a base anything can stack on
function finished(S, id, files) {
  const head = S.branch(id, 'origin/main', files);
  S.phase(id, null, 'starting'); S.phase(id, 'starting', 'build'); S.phase(id, 'build', 'awaiting-word');
  S.approve(id);
  return { head, q: S.ask(id) };
}
// T stacked on base b, approved, its worker at phase `to`
function stacked(S, b, to = 'awaiting-word') {
  S.madeStacked(T, B, b.head);
  S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
  S.approve(T);
  S.phase(T, null, 'starting'); S.phase(T, 'starting', 'build'); S.phase(T, 'build', to);
}
const moveOf = (F, id = T) => shaped(F).find((m) => m.subject === `ticket:${id}`);
const recent = (m) => Date.now() - Date.parse(m.since) < H;
const blockedFindings = (F, id = T) => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.subject === id && /^blocked/.test(f.kind)).map((f) => f.kind);

test('a deferral is not a decline: the stack waits on the owner, with no unstack, flag or own-commits step; asked again, it follows the new question', () => {
  const S = fleet('stack-defer');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    // started stacked as worker <id> starts it, so a resume writes its prompt
    const mainSha = F.g(['rev-parse', 'origin/main'], F.old);
    F.g(['push', '-q', 'origin', `${mainSha}:refs/heads/ticket/${T}`], F.old);
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['update-ref', `refs/heads/ticket/${T}`, mainSha], F.old);
    const started = F.run(F.old, ['worker', T], S.SUP);
    assert.equal(started.status, 0, S.said(started));
    S.phase(T, 'starting', 'build'); S.phase(T, 'build', 'awaiting-word');
    const prompt = () => fs.readFileSync(path.join(F.old, `docs/devteam/run/prompts/${T}.txt`), 'utf8');
    // the owner can't check it right now
    S.pick(b.q, LATER);
    assert.equal(S.statusRow(T).stacked_on.state, 'deferred');
    const dd = JSON.parse(F.sup(['dashboard-data']));
    assert.equal(dd.progress.tickets.find((t) => t.id === T)?.stacked_on?.pill, 'stacked on b-01-base, waiting on the owner (deferred)');
    assert.deepEqual(S.findings(T), [], 'no rejected flag');
    let m = moveOf(F);
    assert.deepEqual([m.move, m.holder, m.command], ['waits-for-base', 'owner', null]);
    assert.match(m.words, /Waits for b-01-base to merge: stacked on it, waiting on the owner \(deferred\)/);
    const u = F.run(F.old, ['unstack', T, '--answer', b.q], S.SUP);
    assert.notEqual(u.status, 0);
    assert.match(S.said(u), /is the owner's "Can't right now": a deferral, not a no, so it ends no stack/);
    F.sup(['worker', T, '--resume', '--force']);
    assert.doesNotMatch(prompt(), /own commits alone|Now: stacked-base/);
    assert.match(prompt(), /waits only on the owner's check/);
    // asked again: it follows the open question
    const q2 = S.ask(B);
    assert.equal(S.statusRow(T).stacked_on.state, 'awaiting');
    // the dashboard's own words for a deferral (its apostrophe curled, a note after a dash) defer too
    S.words(q2, 'Can’t right now — on a train');
    assert.equal(S.statusRow(T).stacked_on.state, 'deferred');
    assert.deepEqual(S.findings(T), []);
    // the owner's pass after a deferral passes
    S.pass(S.ask(B));
    assert.equal(S.statusRow(T).stacked_on.state, 'passed');
    // an explicit no declines; a deferral after it never undoes it
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    assert.equal(S.statusRow(T).stacked_on.state, 'declined');
    S.pick(S.ask(B), LATER);
    assert.equal(S.statusRow(T).stacked_on.state, 'declined');
    assert.deepEqual(S.findings(T), ['stacked-base-rejected']);
    m = moveOf(F);
    assert.deepEqual([m.move, m.command], ['unstack', `unstack ${T} --answer ${no}`]);
    runMove(S, m);
    assert.equal(S.statusRow(T).stacked_on, undefined);
  } finally { F.done(); }
});

test('a move begins at the change that made it: blocked for 29 h, its base merging now is a fresh move; once its step is sent, its worker holds it', () => {
  const S = fleet('stack-since');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    S.madeStacked(T, B, b.head);
    S.branch(T, b.head, { 'web/s/y.js': 'y\n' });
    S.approve(T);
    // its worker blocked, waiting for the base, since 29 hours ago
    const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
    for (const [from, to, ago] of [[null, 'starting', 30], ['starting', 'build', 29.5], ['build', 'blocked', 29]]) F.hand(T, { id: `h-${stamp(new Date(Date.now() - ago * H))}-${T}`, type: 'phase', from, to }, ago * H, `${T}.jsonl`);
    let m = moveOf(F);
    assert.equal(m.move, 'waits-for-base');
    assert.ok(recent(m), `it began when the base was asked, not 29 h ago: ${m.since}`);
    assert.notEqual(m.flag, 'stalled');
    // the owner passes it: a fresh wait, now for its merge
    S.pass(b.q);
    m = moveOf(F);
    assert.deepEqual([m.move, m.holder], ['waits-for-base', 'supervisor']);
    assert.ok(recent(m));
    // the base merges now: the step is the supervisor's to send, begun at that merge
    F.sup(['merge', B, '--no-gates']);
    m = moveOf(F);
    assert.equal(m.move, 'send-next-step');
    assert.match(m.command, new RegExp(`^send ${T} "merge main into ticket/${T}, then run its reviews again at the new head" --kind ruling$`));
    assert.ok(recent(m), `it began at the merge: ${m.since}`);
    assert.notEqual(m.flag, 'stalled');
    assert.deepEqual(blockedFindings(F), [], 'its step is its move, not a blocked finding');
    // a ruling that is not the step itself sends nothing
    F.sup(['send', T, 'keep going', '--kind', 'ruling']);
    assert.equal(moveOf(F).move, 'send-next-step', 'another ruling is not the step');
    runMove(S, m);
    // sent: the worker's to do, since the send
    m = moveOf(F);
    assert.deepEqual([m.move, m.holder, m.command, m.ref?.kind], ['stack-step', 'worker', null, 'm']);
    assert.match(m.words, /merge main into ticket\/s-02-stacked/);
    assert.ok(recent(m));
  } finally { F.done(); }
});

test('one honest move in each new state: a held stack whose base passed waits for its merge; after unstack or a base done elsewhere, the owed step, never "Answer its message"', () => {
  const S = fleet('stack-honest');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    stacked(S, b, 'blocked');
    // re-pointed at C while on B: held; the owner is asked about B, so it waits on them
    finished(S, C, { 'lib/c/z.js': 'z\n' });
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [C] })]);
    let m = moveOf(F);
    assert.deepEqual([m.move, m.holder, m.ref?.id], ['waits-for-base', 'owner', B]);
    // the owner passes B: it waits for B's merge, nothing to ask
    S.pass(b.q);
    m = moveOf(F);
    assert.deepEqual([m.move, m.holder, m.command], ['waits-for-base', 'supervisor', null]);
    assert.match(m.words, /Waits for b-01-base to merge: the owner passed it/);
    // declined after all, and unstacked: its owed step is its own commits alone, sent by the supervisor
    const no = S.ask(B);
    S.pick(no, 'Still broken');
    m = moveOf(F);
    assert.equal(m.move, 'unstack');
    runMove(S, m);
    F.sup(['ticket', 'set', T, '--json', JSON.stringify({ depends_on: [] })]);
    // unstacked: what is owed is the fresh Stack-check review, sent by the supervisor
    m = moveOf(F);
    assert.equal(m.move, 'send-next-step');
    assert.match(m.words, /- Stack check: b-01-base/);
    assert.notEqual(m.move, 'answer-message');
    assert.deepEqual(blockedFindings(F), [], 'no blocked-without-question');
    runMove(S, m);
    assert.deepEqual([moveOf(F).move, moveOf(F).holder], ['stack-step', 'worker']);
    assert.deepEqual(S.findings(T), [], 'an ended stack flags nothing on a read');
    assert.deepEqual(blockedFindings(F), []);
  } finally { F.done(); }
});

test('a base closed done elsewhere: the stacked ticket\'s move is unstack, then its owed step, sent by the supervisor', () => {
  const S = fleet('stack-honest-elsewhere');
  const { F } = S;
  const land = lander(F);
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    stacked(S, b, 'blocked');
    S.phase(B, 'awaiting-word', 'done');
    F.sup(['ticket', 'done-elsewhere', B, '--commit', land('built elsewhere', 'web/a/z.js'), '--reason', 'a chore built it']);
    // its branch never lands: unstack, with no answer, then the Stack-check review is sent
    let m = moveOf(F);
    assert.deepEqual([m.move, m.command], ['unstack', `unstack ${T}`]);
    assert.match(m.words, /b-01-base was closed done elsewhere/);
    assert.ok(recent(m));
    assert.deepEqual(blockedFindings(F), []);
    runMove(S, m);
    m = moveOf(F);
    assert.equal(m.move, 'send-next-step');
    assert.match(m.words, /- Stack check: b-01-base/);
    runMove(S, m);
    assert.equal(moveOf(F).move, 'stack-step');
  } finally { F.done(); }
});

test('every state\'s move reads as next-move@1, waits name the state, and the one command is accepted', () => {
  const S = fleet('stack-every-state');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    stacked(S, b);
    const look = (state, holder) => {
      assert.equal(S.statusRow(T).stacked_on?.state, state);
      const m = moveOf(F);
      assert.deepEqual([m.move, m.holder, m.command], ['waits-for-base', holder, null], state);
      assert.ok(m.words.includes(STATE_WORDS[state]), `${state}: ${m.words}`);
      assert.deepEqual(m.ref, { kind: 'ticket', id: B });
    };
    look('awaiting', 'owner');
    S.pass(b.q);
    look('passed', 'supervisor');
    // finished again at a head the owner hasn't been asked about
    const again = S.finalReview(B, 'APPROVE', 2);
    look('reworked', 'supervisor');
    S.phase(B, 'awaiting-word', 'build');
    look('sent-back', 'supervisor');
    S.phase(B, 'build', 'awaiting-word');
    S.pick(S.ask(B), LATER);
    look('deferred', 'owner');
    // asked again at its new head (a deferral is no no): it moved, and its worker is sent that head
    const no = S.ask(B);
    assert.equal(S.statusRow(T).stacked_on?.state, 'awaiting');
    let m = moveOf(F);
    assert.equal(m.move, 'send-next-step');
    assert.match(m.command, new RegExp(`^send ${T} "merge ticket/${B} at ${again.slice(0, 8)} into ticket/${T}`));
    runMove(S, m);
    S.pick(no, 'Still broken');
    m = moveOf(F);
    assert.deepEqual([m.move, m.holder, m.command], ['unstack', 'supervisor', `unstack ${T} --answer ${no}`]);
    runMove(S, m);
    assert.equal(S.statusRow(T).stacked_on, undefined);
  } finally { F.done(); }
});
const STATE_WORDS = { awaiting: "awaiting the owner's check", deferred: 'waiting on the owner (deferred)', passed: 'base passed, waiting to merge', reworked: 'base reworked: owner not asked yet', 'sent-back': 'base sent back' };

// Every way the dashboard's cards send "Can't right now", read from index.html itself: the owner-action
// card's pick with and without a note (qSentWords: "<pick> — <note>"), a secrets card's note
// ("Can’t right now: <note>") and its Can't right now button with no note, and the pick alone.
function dashboardDeferrals() {
  const html = fs.readFileSync(new URL('../docs/devteam/dashboard/index.html', import.meta.url), 'utf8');
  const fn = (name) => { const i = html.indexOf(`function ${name}(`); assert.ok(i >= 0, name); let d = 0; for (let j = html.indexOf('{', i); ; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) return html.slice(i, j + 1); } };
  const label = /const doneCant = \[\{ label: 'Done'[^\]]*\{ label: '([^']+)'/.exec(html)[1];
  const cant = /const answer = (cant\.dataset\.dontuse !== undefined \?[^;]+);/.exec(html)[1];
  // eslint-disable-next-line no-new-func
  const sent = new Function('choicesOf', 'qApart', `${fn('qSentWords')}; return qSentWords;`)((q) => q.choices || [], () => false);
  const button = new Function('cant', 'note', `return ${cant};`);
  const oa = { kind: 'owner-action', choices: [{ label: 'Done' }, { label }] };
  const sec = { kind: 'owner-action', secrets: [{ name: 'API_KEY' }] };
  return [sent(oa, '', label), sent(oa, 'on a train', label), sent(sec, 'no laptop here', ''), button({ dataset: { cant: 'q' } }, ''), button({ dataset: { cant: 'q' } }, 'away till Monday'), "Can't right now", "can't right now. back at 5", 'Can’t right now:later'];
}

test('every dashboard card\'s "Can\'t right now", with any separator and any note, is a deferral', () => {
  const S = fleet('stack-defer-cards');
  const { F } = S;
  try {
    const b = finished(S, B, { 'web/a/x.js': 'base work\n' });
    stacked(S, b);
    const all = dashboardDeferrals();
    assert.ok(all.includes('Can’t right now — on a train') && all.includes('Can’t right now: no laptop here') && all.includes('Can’t right now'), JSON.stringify(all));
    let q = b.q;
    for (const text of all) {
      S.words(q, text);
      assert.equal(S.statusRow(T).stacked_on.state, 'deferred', text);
      q = S.ask(B);
    }
    // not a deferral: the owner's own words that only start alike
    S.words(q, "Can't right nowhere near it: still broken");
    assert.equal(S.statusRow(T).stacked_on.state, 'declined');
  } finally { F.done(); }
});
