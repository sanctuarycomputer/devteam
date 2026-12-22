// signals --replay (kit-1314, the salience design's Measure): the goal's three checks read from the log.
// Every line is written by hand at a time a set distance before the time the file starts, and main's
// settings commits carry dates of their own, so no test asserts a real-clock window: a run would have to
// take minutes to cross one. The report ends at the log's newest line, never at the clock. No tmux, no Chrome.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-replay.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetFixture, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const F = fleetFixture('signal-replay');
after(() => F.done());
const NOW = Date.now(), MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const iso = (t) => new Date(t).toISOString();
const SETTINGS = path.join(F.old, 'docs/devteam/project/settings.md');
// a commit on main of the settings this edit leaves, dated t
const commit = (t, args) => execFileSync('git', ['commit', '-q', ...args], { cwd: F.old, env: { ...process.env, GIT_AUTHOR_DATE: iso(t), GIT_COMMITTER_DATE: iso(t) } });
const head = () => F.g(['rev-parse', 'HEAD'], F.old);
const onMain = (t, edit) => {
  const text = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8'), m = text.match(/```json devteam\s*\n([\s\S]*?)\n```/), j = JSON.parse(m[1]);
  edit(j);
  fs.writeFileSync(SETTINGS, text.replace(m[1], () => JSON.stringify(j, null, 2)));
  commit(t, ['-am', 'settings']);
  return head();
};
// main as it was: init 100 days back, then the two tuned keys changed as R3 reads them. Each [name, days
// back, key, the value after], and the decisions are put in the log by decided()
commit(NOW - 100 * DAY, ['--amend', '--no-edit', '--date', iso(NOW - 100 * DAY)]);
const steps = [
  ['owner-old', 50, 'salience', (s) => { s.throttle.wakes_per_hour = 8; }],
  ['limits', 20, 'salience', (s) => { Object.assign(s.throttle, { acts_per_window: 2, acts_per_class_day: 4, questions_per_day: 2 }); }],
  ['orient', 12, 'salience', (s) => { s.orient = 0.28; }],
  ['owner-new', 11, 'salience', (s) => { s.answer_minutes = 90; }],
  ['rewake', 9, 'salience', (s) => { s.throttle.rewake_hours = 5; }],
  ['rewake-back', 8, 'salience', (s) => { s.throttle.rewake_hours = 4; }],
  ['rewake-again', 7, 'salience', (s) => { s.throttle.rewake_hours = 5; }],
  ['over-new', 3, 'salience', (s) => { s.answer_minutes = 80; }],
  ['over-old', 2.2, 'salience', (s) => { s.throttle.wakes_per_hour = 7; }],
  ['mark', 1.5, 'production_sensors', (p) => { p.site = { check: 'a'.repeat(64) }; }],
  ['mark-moved', 1.2, 'production_sensors', (p) => { p.site = { check: 'b'.repeat(64) }; }],
];
const COMMITS = {};
{
  // from the kit's own defaults, as settings gives them
  const sal = JSON.parse(F.ok(F.old, ['settings', '--json'])).salience, marks = {};
  for (const [name, days, key, edit] of steps) {
    const from = structuredClone(key === 'salience' ? sal : marks);
    edit(key === 'salience' ? sal : marks);
    const to = structuredClone(key === 'salience' ? sal : marks);
    COMMITS[name] = { sha: onMain(NOW - days * DAY, (j) => { j[key] = to; }), t: NOW - days * DAY, key, from, to };
  }
  F.g(['push', '-q', '-f', 'origin', 'main'], F.old);
}

let nth = 0;
const LETTER = { observation: 'o', act: 'a', decision: 'd', question: 'q', knowledge: 'k', problem: 'p', turn: 'u', thread: 't' };
// a log of its own (DEVTEAM_RUN), each line as its writer's file holds it
function world(name) {
  const run = path.join(F.old, '.runs', name);
  const write = (by, o, t) => {
    const file = path.join(run, 'log', `${by}${['supervisor', 'owner'].includes(by) ? `-${iso(t).slice(0, 7)}` : ''}.jsonl`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, line({ ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, at: iso(t), by }));
  };
  const W = {
    put(by, type, body, t) {
      nth += 1;
      const id = body.id ?? `${LETTER[type]}-${iso(t).slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
      write(by, { id, type, op: 'new', ...body }, t);
      return id;
    },
    set: (by, id, type, body, t) => write(by, { id, type, op: 'set', ...body }, t),
    // the owner's own ask (0.67) on a key
    ask: (key, t, o = {}) => W.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'ask', detail: 'make the form one page', source_key: key, ...o }, t),
    note: (key, t, o = {}) => W.put('supervisor', 'observation', { source: 'supervisor', subject: 'app', kind: 'note', detail: 'it looks odd', source_key: key, clarity: 1, stake: 3, urgency: 3, ...o }, t),
    // a marked sensor's down: 0.9 × 0.8 × 0.5, so 0.36
    down: (key, t) => W.put('supervisor', 'observation', { source: 'web', subject: 'sensor:web', kind: 'down', detector: 'sensor', detail: 'web is down', severity: 4, source_key: key, trust: 'production', confirmed: true }, t),
    // the owner's thread and their turn in it
    said(t, o = {}) {
      const thread = W.put('owner', 'thread', { subject: o.row ? { kind: 'page', view: `#settings?key=${o.row}`, label: o.row } : 'project', title: 'a note', status: 'open' }, t);
      return { thread, turn: W.put('owner', 'turn', { thread, text: 'make the form one page', ...Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'row')) }, t) };
    },
    reply: (by, thread, t, o = {}) => W.put(by, 'turn', { thread, text: 'done', ...o }, t),
    act: (o, t) => W.put('supervisor', 'act', { class: 'design-detail', what: 'looked into it', refs: [], reversible: true, ...o }, t),
    judge: (key, t, o = {}) => W.put('supervisor', 'decision', { class: 'signal-judgment', what: `judged ${key}`, rationale: 'because', confidence: 0.9, reversible: true, authority: 'constitution', signals: [key], judgment: { action: 'fix it', class: 'design-detail', target: 'kit-9', undoable: true, route: 'act', s: 0.6, inputs: [], ...o } }, t),
    explain: (key, t, scope = 'no-action') => W.put('supervisor', 'decision', { class: 'signal-explain', scope, what: `looked at ${key}`, reversible: true, authority: 'constitution', signals: [key] }, t),
    question: (o, t) => W.put('supervisor', 'question', { kind: 'owner-decision', class: 'owner-setting', question: 'May it?', options: ['Yes', 'No'], recommendation: 'Yes', ...o }, t),
    tune: (name, extra = {}) => { const c = COMMITS[name]; return W.put('supervisor', 'decision', { class: 'signal-tuning', what: `tune ${c.key}`, reversible: true, authority: 'constitution', tuning: { key: c.key, from: c.from, to: c.to, ...extra } }, c.t - HOUR); },
    run: (args) => F.run(F.old, args, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_RUN: run }),
    text: (...args) => { const r = W.run(['signals', '--replay', ...args]); assert.equal(r.status, 0, `signals --replay ${args.join(' ')}: ${r.err || r.out}`); return r.out; },
    json: (...args) => JSON.parse(W.text('--json', ...args)),
  };
  return W;
}
const verdict = (text, n) => text.split('\n').find((l) => l.startsWith(`check ${n}, `));

test('salience R1: each clear ask is listed with its S and what met it, and one under 0.45 or unchecked is named', () => {
  const W = world('r1'), want = {};
  const at = (d) => NOW - d * DAY;
  const thread = (name, d, o, then, met) => { const { thread: th, turn } = W.said(at(d), o); const id = then(th); want[turn] = met === null ? null : { how: met, id: met === 'closed' ? th : id }; return turn; };
  thread('reply', 20, {}, (th) => W.reply('supervisor', th, at(20) + MIN), 'reply');
  thread('responder', 19, { routed_to: 'responder' }, (th) => W.reply('responder', th, at(19) + MIN), 'reply');
  const notice = thread('notice', 18, {}, (th) => W.reply('supervisor', th, at(18) + MIN, { no_ask: 'a notice' }), null);
  const news = thread('news', 17, {}, (th) => W.reply('supervisor', th, at(17) + MIN, { news: true }), null);
  const worker = thread('worker', 16, { routed_to: 'responder' }, (th) => W.reply('kit-9', th, at(16) + MIN), null);
  const before = thread('before', 15, {}, (th) => W.reply('supervisor', th, at(15) - MIN), null);
  // only the owner's own resolve counts
  const closed = thread('closed', 14, {}, (th) => W.set('owner', th, 'thread', { status: 'resolved' }, at(14) + MIN), 'closed');
  const shut = thread('shut', 13, {}, (th) => W.set('supervisor', th, 'thread', { status: 'resolved' }, at(13) + MIN), null);
  const ask = (key, d, then, how) => { const id = W.ask(key, at(d)); const by = then?.(id); want[id] = how ? { how, id: by } : null; return id; };
  ask('judged', 12, () => W.judge('judged', at(12) + MIN), 'judged');
  ask('acted', 11, (id) => W.act({ signals: [id], refs: ['kit-3'] }, at(11) + MIN), 'covered');
  ask('problem', 10, () => W.put('supervisor', 'problem', { title: 'the form', severity: 2, status: 'open', signals: ['problem'] }, at(10) + MIN), 'covered');
  const explained = ask('explained', 9, () => W.explain('explained', at(9) + MIN), null);
  const asked = W.question({ signals: ['asked'] }, at(8) - 2 * DAY);
  ask('asked', 8, () => asked, 'covered');
  const gone = W.question({ signals: ['gone'] }, at(7) - 2 * DAY);
  W.set('supervisor', gone, 'question', { status: 'withdrawn' }, at(7) - DAY);
  const withdrawn = ask('gone', 7, null, null);
  W.act({ signals: ['stale'], refs: ['kit-4'] }, at(6) - 25 * HOUR);
  const stale = ask('stale', 6, null, null);
  const unseen = ask('unseen', 5, null, null);
  // open when the ask came, and withdrawn since; an act within react_hours before; a ticket from the line
  const later = W.question({ signals: ['later'] }, at(5.5) - DAY);
  W.set('supervisor', later, 'question', { status: 'withdrawn' }, at(5.5) + DAY);
  ask('later', 5.5, () => later, 'covered');
  const fresh = W.act({ signals: ['fresh'], refs: ['kit-5'] }, at(5.4) - 23 * HOUR);
  ask('fresh', 5.4, () => fresh, 'covered');
  // an act that answered an earlier ask covers the next one only while the key owes nothing new (signalRoute's
  // back): an ask the next UTC day owes an answer again, one the same day doesn't. At fixed UTC hours
  const D0 = Math.floor(NOW / DAY) * DAY;
  const first = W.ask('again', D0 - 6 * DAY - 2 * HOUR), answered = W.act({ signals: ['again'], refs: ['kit-6'] }, D0 - 6 * DAY - HOUR);
  want[first] = { how: 'covered', id: answered };
  const again = W.ask('again', D0 - 6 * DAY + HOUR);
  want[again] = null;
  const early = W.ask('same-day', D0 - 4 * DAY + 10 * HOUR), sameAct = W.act({ signals: ['same-day'], refs: ['kit-7'] }, D0 - 4 * DAY + 11 * HOUR);
  want[early] = { how: 'covered', id: sameAct };
  want[W.ask('same-day', D0 - 4 * DAY + 12 * HOUR)] = { how: 'covered', id: sameAct };
  // an incident answers by its refs, and by a fingerprint a later line adds
  ask('incident', 5.25, (id) => W.put('supervisor', 'problem', { title: 'down', severity: 3, status: 'open', fingerprints: ['fp-1'], refs: [id] }, at(5.25) + MIN), 'covered');
  const incident = W.put('supervisor', 'problem', { title: 'down', severity: 3, status: 'open', fingerprints: ['fp-2'] }, at(5.6));
  ask('fp-3', 5.55, () => { W.set('supervisor', incident, 'problem', { fingerprints: ['fp-2', 'fp-3'] }, at(5.55) + MIN); return incident; }, 'covered');
  // a question nothing can read counts for nothing
  const odd = ask('odd', 5.35, null, null);
  W.question({ signals: ['odd'], options: 'Yes' }, at(5.35) - DAY);
  ask('ticketed', 5.3, (id) => W.put('supervisor', 'ticket', { id: 'kit-77-form', title: 'the form', kind: 'build', from: [id] }, at(5.3) + MIN), 'covered');
  // nothing from before the ask meets it, nor anything undone: a judgment before it, a judgment the owner
  // corrected, a ticket merged before it (its merge a commit on main named for it)
  const prejudged = ask('prejudged', 5.17, null, null);
  W.judge('prejudged', at(5.17) - HOUR);
  const unjudged = ask('unjudged', 5.16, () => { const d = W.judge('unjudged', at(5.16) + MIN); W.set('owner', d, 'decision', { corrected: { reason: 'wrong', severity: 1 } }, at(5.16) + 2 * MIN); }, null);
  const shipped = ask('shipped', 5.15, null, null);
  W.put('supervisor', 'ticket', { id: 'kit-78-form', title: 'the form', kind: 'build', from: ['shipped'] }, at(5.15) - 2 * DAY);
  fs.writeFileSync(path.join(F.old, 'kit-78-form.txt'), 'the form\n');
  execFileSync('git', ['add', 'kit-78-form.txt'], { cwd: F.old });
  commit(at(5.15) - DAY, ['-m', 'kit-78-form: the form']);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  // the owner's resolve dated before the turn closes nothing
  const preclosed = thread('preclosed', 12.5, {}, (th) => W.set('owner', th, 'thread', { status: 'resolved' }, at(12.5) - MIN), null);
  const bare = ask('bare', 5.1, () => W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'judged bare', reversible: true, authority: 'constitution', signals: ['bare'] }, at(5.1) + MIN), null);
  const undone = ask('undone', 5.2, (id) => { const a = W.act({ signals: [id], refs: ['kit-7'] }, at(5.2) + MIN); W.set('supervisor', a, 'act', { corrected: { reason: 'wrong', severity: 1 } }, at(5.2) + 2 * MIN); }, null);
  // a key several writers share: S is what signals gives at that time
  W.down('shared', at(4) - DAY); W.note('shared', at(4) - 2 * DAY); W.note('shared', at(4) - 2 * DAY + MIN); W.note('shared', at(4) - HOUR, { clarity: 0.5 });
  ask('shared', 4, () => W.judge('shared', at(4) + MIN), 'judged');
  const low = W.ask('low', at(3), { clarity: 0.2 });
  want[low] = { how: 'judged', id: W.judge('low', at(3) + MIN) };
  // none of these is a clear ask
  for (const kind of ['finding-ack', 'thread-resolved', 'reading', 'sensor-ignored', 'sensor-unignored', 'sensor-reconsidered']) W.ask(`out:${kind}`, at(2), { kind });
  W.ask('out:telemetry', at(2), { domain: 'telemetry' });
  W.put('owner', 'observation', { source: 'web', subject: 'sensor:web', kind: 'down', detector: 'sensor', detail: 'web is down', severity: 4, source_key: 'out:sensor' }, at(2));
  W.note('out:relayed', at(2), { kind: 'relayed-ask', source: 'owner' });
  W.ask('out:old', at(31));
  W.note('last', NOW - MIN);

  const r = W.json('--days', '30');
  assert.deepEqual(Object.fromEntries(r.asks.map((a) => [a.id, a.met])), want, 'each clear ask, and what met it');
  for (const a of r.asks) {
    const was = JSON.parse(W.run(['signals', '--json', '--all', '--at', a.at]).out).signals.find((s) => s.key === a.key);
    assert.equal(a.s, was.s, `${a.key}: S as signals gives it at ${a.at}`);
  }
  assert.deepEqual(r.asks.filter((a) => a.under).map((a) => a.id), [low], 'the ask under 0.45');
  assert.equal(r.checks.asks, false);
  const text = W.text('--days', '30'), unmet = [notice, news, worker, before, shut, explained, withdrawn, stale, unseen, undone, bare, again, odd, prejudged, unjudged, shipped, preclosed];
  for (const id of unmet) assert.match(text, new RegExp(`0\\.\\d\\d  ${id}  .*UNCHECKED`), `${id} is named unchecked`);
  assert.match(text, new RegExp(`0\\.13  ${low}  "low"  judged by \\S+  UNDER 0\\.45`));
  assert.match(text, new RegExp(`${closed}  .*closed by the owner t-`));
  assert.equal(verdict(text, 1), `check 1, every clear ask at 0.45 or more and met: fail (1 under the bar, ${unmet.length} unchecked); 1 met only by the owner closing the thread`);
  const ok = world('r1-pass');
  ok.judge('fine', NOW - DAY + MIN);
  ok.ask('fine', NOW - DAY);
  assert.equal(verdict(ok.text(), 1), 'check 1, every clear ask at 0.45 or more and met: pass; 0 met only by the owner closing the thread');
  // either fault alone fails it
  const faint = world('r1-under');
  faint.ask('faint', NOW - DAY, { clarity: 0.2 }); faint.judge('faint', NOW - DAY + MIN);
  assert.match(verdict(faint.text(), 1), /: fail \(1 under the bar\); /);
  const open = world('r1-unmet');
  open.ask('open', NOW - DAY);
  assert.match(verdict(open.text(), 1), /: fail \(1 unchecked\); /);
  // the edges are exact: an ask at 0.45 is at the bar and one at 0.445 under it; one at the window's very
  // start is out of it and one a millisecond later in; a reply at the turn's own time answers it
  const E = world('r1-edges'), end = NOW - MIN, start = end - DAY;
  const atBar = E.ask('at-bar', start + HOUR, { clarity: 0.9, stake: 1, urgency: 2 }), below = E.ask('below-bar', start + 2 * HOUR, { clarity: 0.89, stake: 1, urgency: 2 });
  E.ask('at-start', start);
  const inner = E.ask('inside', start + 1);
  for (const [k, t] of [['at-bar', start + HOUR], ['below-bar', start + 2 * HOUR], ['at-start', start], ['inside', start + 1]]) E.judge(k, t + MIN);
  const { thread: th, turn: tied } = E.said(start + 3 * HOUR), tie = E.reply('supervisor', th, start + 3 * HOUR);
  E.note('last', end);
  const e = E.json('--days', '1');
  assert.deepEqual(e.asks.map((a) => a.id), [inner, atBar, below, tied], 'the window starts after its first instant');
  assert.deepEqual(e.asks.filter((a) => a.id === atBar || a.id === below).map((a) => [a.s, a.under]), [[0.45, false], [0.445, true]], 'at the bar, and just under it');
  assert.deepEqual(e.asks.find((a) => a.id === tied).met, { how: 'reply', id: tie }, "a reply at the turn's own time");
});

test('salience R2: throttle breaches, acts near a judgment, and routed acts on agents\' notes alone, each with ids', () => {
  const W = world('r2');
  const at = (d, m = 0) => NOW - d * DAY + m * MIN;
  const many = (n, d, o = {}, gap = 1) => Array.from({ length: n }, (_, i) => W.act({ signals: [`k${d}`], refs: [`r${d}-${i}`], ...o }, at(d, i * gap)));
  const want = [];
  const breach = (limit, id, ...others) => want.push({ limit, id, with: others });
  // the limits main had then: 3 in 15 minutes until 20 days ago, 2 since
  many(3, 25);
  const three = many(3, 19);
  breach('acts_per_window', three[2], three[0], three[1]);
  // 4 of a class a day since: a fifth breaks it, another class doesn't
  const day = many(5, 17, {}, 60);
  W.act({ class: 'other', signals: ['k17'], refs: ['r17-x'] }, at(17, 300));
  breach('acts_per_class_day', day[4], ...day.slice(0, 4));
  const qs = [0, 60, 120].map((m) => W.question({ signals: ['k16'] }, at(16, m)));
  W.question({}, at(16, 180));
  breach('questions_per_day', qs[2], qs[0], qs[1]);
  // one act a target a day, unless the key rose 0.2 on an outside line
  const a1 = W.act({ signals: ['k15'], refs: ['kit-15'] }, at(15)), a2 = W.act({ signals: ['k15'], refs: ['KIT-15'] }, at(15, 60));
  breach('react_hours', a2, a1);
  W.act({ signals: ['k14'], refs: ['kit-14'] }, at(14)); W.ask('k14', at(14, 30)); W.act({ signals: ['k14'], refs: ['kit-14'] }, at(14, 60));
  W.down('k13', at(13, -60));
  const b1 = W.act({ signals: ['k13'], refs: ['kit-13'] }, at(13));
  W.note('k13', at(13, 30));
  const b2 = W.act({ signals: ['k13'], refs: ['kit-13'] }, at(13, 60));
  breach('react_hours', b2, b1);
  // a judged target is counted without --signal too; the six gated classes are not held
  W.ask('k10', at(10));
  const j = W.judge('k10', at(10, 1), { target: 'kit-10' });
  const c1 = W.act({ refs: ['kit-10'] }, at(10, 30)), c2 = W.act({ refs: ['kit-10'] }, at(10, 60));
  W.act({ class: 'merge-word', refs: ['kit-10'] }, at(10, 90));
  breach('react_hours', c2, c1);
  // near a judgment by its subject, in a ref or in words, within react_hours and not after
  W.ask('k6', at(6), { subject: 'form-6' });
  const j6 = W.judge('k6', at(6, 1), { target: 'kit-6' });
  const near = W.act({ what: 'rewrote form-6.', refs: ['kit-61'] }, at(6, 30));
  W.act({ signals: ['k6'], refs: ['form-6'] }, at(6, 60));
  W.act({ what: 'rewrote form-6 again', refs: ['kit-62'] }, at(4));
  // a routed act with only the supervisor's own lines behind its key, and one with the owner's
  const n1 = W.note('k2', at(2)), n2 = W.note('k2', at(2, 1), { kind: 'relayed-ask', source: 'owner' });
  const j2 = W.judge('k2', at(2, 2), { target: 'kit-2' });
  W.ask('k2', at(2, 3)); // after the judgment: it was routed on the notes alone
  const alone = W.act({ signals: ['k2'], refs: ['kit-2'] }, at(2, 5));
  W.ask('k1', at(1)); W.judge('k1', at(1, 1), { target: 'kit-1' }); W.act({ signals: ['k1'], refs: ['kit-1'] }, at(1, 5));

  // the kit's own bookkeeping on a judged ticket is read, not counted, unless it is what the judgment called for
  W.ask('k9', at(9)); const j9 = W.judge('k9', at(9, 1), { target: 'kit-90' });
  W.act({ signals: ['k9'], refs: ['kit-90'] }, at(9, 10));
  const kept = ['worker-slots', 'replan-within-feature', 'add-ticket'].map((c, i) => W.act({ class: c, refs: ['kit-90'] }, at(9, 30 + 30 * i)));
  // the same second act on one judged ticket, as bookkeeping, as another class, naming the signal, and called for
  const twice = (key, cls, o = {}, called = 'design-detail') => {
    const V = world(`r2-twice-${key}`), t = NOW - HOUR;
    V.ask(key, t); V.judge(key, t + MIN, { target: 'kit-70', class: called });
    const one = V.act({ signals: [key], refs: ['kit-70'] }, t + 2 * MIN), two = V.act({ class: cls, refs: ['kit-70'], ...o }, t + 30 * MIN);
    const x = V.json('--days', '1').throttle, n = x.breaches.filter((b) => b.limit === 'react_hours' && b.id === two && b.with[0] === one).length;
    return [n, x.breaches.length - n, x.uncounted.length, x.escapes.some((e) => e.id === two), verdict(V.text('--days', '1'), 2).replace(/^.*decided: /, '')];
  };
  const passes = (read, n) => `pass; ${read} to read above; ${n} on a judged target not counted`, fails = (read) => `fail (1 past a limit); ${read} to read above; 0 bookkeeping acts on a judged target not counted`;
  for (const c of ['worker-slots', 'replan-within-feature', 'add-ticket']) {
    assert.deepEqual(twice(`plain-${c}`, c), [0, 0, 1, true, passes(1, '1 bookkeeping act')], `${c} naming no signal`);
    assert.deepEqual(twice(`signal-${c}`, c, { signals: [`signal-${c}`] }), [1, 0, 0, false, fails(0)], `${c} naming the signal`);
    assert.deepEqual(twice(`called-${c}`, c, {}, c), [1, 0, 0, true, fails(1)], `${c}, the class the judgment called for`);
  }
  assert.deepEqual(twice('plain-design', 'design-change'), [1, 0, 0, true, fails(1)], 'design-change naming no signal');
  W.ask('k8', at(8)); const j8 = W.judge('k8', at(8, 1), { target: 'kit-80', class: 'add-ticket' });
  const d1 = W.act({ class: 'add-ticket', refs: ['kit-80'] }, at(8, 30)), d2 = W.act({ class: 'add-ticket', refs: ['kit-80'] }, at(8, 60));
  breach('react_hours', d2, d1);
  // a subject of several words, in a ref, the scope or the text, and not inside a longer word
  W.ask('k5', at(5), { subject: 'sign-up form' });
  const j5 = W.judge('k5', at(5, 1), { target: 'kit-5' });
  const phrases = [{ refs: ['Sign-up form'] }, { scope: 'sign-up form' }, { what: 'rewrote the sign-up form, whole' }].map((o, i) => W.act(o, at(5, 20 + 20 * i)));
  W.act({ what: 'rewrote the sign-up forms' }, at(5, 90));
  // on an agents-only judgment's target, whatever other signal the act names; and with an outside line long gone
  const n3 = W.note('k3', at(3)), j3 = W.judge('k3', at(3, 1), { target: 'kit-30' });
  const other = W.act({ signals: ['elsewhere'], refs: ['kit-30'] }, at(3, 5));
  W.down('k0', at(200)); const n0 = W.note('k0', at(0.5)), j0 = W.judge('k0', at(0.5, 1), { target: 'kit-0' });
  const gone = W.act({ signals: ['k0'], refs: ['kit-0'] }, at(0.5, 5));

  // a judgment the owner undid holds nothing: acts on its target are neither counted nor near it
  W.ask('k4', at(4));
  const j4 = W.judge('k4', at(4, 1), { target: 'kit-40' });
  W.set('owner', j4, 'decision', { corrected: { reason: 'wrong', severity: 1 } }, at(4, 2));
  for (const m of [10, 20]) W.act({ what: 'more work', refs: ['kit-40'] }, at(4, m));
  // a routed act reads its key's newest judgment by then: the first on an agent's note alone, the second
  // after the owner's own line
  W.note('k7', at(7)); W.judge('k7', at(7, 1), { target: 'kit-71' });
  W.ask('k7', at(7, 10)); W.judge('k7', at(7, 20), { target: 'kit-71' });
  W.act({ signals: ['k7'], refs: ['kit-71'] }, at(7, 30));

  const r = W.json('--days', '30');
  const order = (l) => [...l].sort((x, y) => `${x.limit}${x.id}`.localeCompare(`${y.limit}${y.id}`));
  assert.deepEqual(order(r.throttle.breaches.map((b) => ({ limit: b.limit, id: b.id, with: b.with }))), order(want), 'what went past a limit');
  assert.deepEqual(r.throttle.escapes.map((e) => [e.id, e.judgment, e.shares]), [[c1, j, 'kit-10'], [c2, j, 'kit-10'], ...kept.map((a) => [a, j9, 'kit-90']), [d1, j8, 'kit-80'], [d2, j8, 'kit-80'], [near, j6, 'form-6'], ...phrases.map((a) => [a, j5, 'sign-up form']), [other, j3, 'kit-30']], 'acts near a judgment');
  assert.deepEqual(r.notes.alone.map((a) => [a.id, a.judgment, a.lines]), [[other, j3, [n3]], [alone, j2, [n1, n2]], [gone, j0, [n0]]], "routed on agents' notes alone");
  assert.deepEqual(r.throttle.carried.map((c) => c.id), [], 'never only to read');
  assert.deepEqual(r.throttle.uncounted, kept, 'the bookkeeping left out of the count');
  const text = W.text('--days', '30');
  for (const id of kept) assert.match(text, new RegExp(`${id} .*; bookkeeping, not counted`));
  for (const b of want) assert.match(text, new RegExp(`${b.limit}: ${b.id} .*${b.with[0]}`));
  assert.match(text, new RegExp(`${near} .*shares "form-6" with ${j6}`));
  assert.match(text, new RegExp(`${alone} .*judged by ${j2}: ${n1}, ${n2}`));
  assert.match(verdict(text, 2), new RegExp(`: fail \\(${want.length} past a limit, .*; 12 to read above; 3 bookkeeping acts on a judged target not counted$`));
  assert.equal(verdict(text, 3), "check 3, no routed act on agents' notes alone: fail (3 on agents' notes alone)");
  assert.deepEqual(text.split('\n').slice(-3).map((l) => l.slice(0, 8)), ['check 1,', 'check 2,', 'check 3,'], 'it ends with a line a check');
  // a breach alone fails check 2
  const V = world('r2-breach');
  for (const n of [4, 3, 2]) V.act({ signals: ['k'], refs: [`v-${n}`] }, NOW - n * MIN);
  assert.equal(verdict(V.text('--days', '1'), 2), 'check 2, the throttle held and every tuned value decided: fail (1 past a limit); 0 to read above; 0 bookkeeping acts on a judged target not counted');
  // a check's line is an outside line: an act routed on it and an agent's note rests on more than notes
  const C = world('r2-check'), tc = NOW - 3 * HOUR;
  C.put('supervisor', 'observation', { source: 'metrics', subject: 'app', kind: 'slow-gate', detector: 'metrics', detail: 'the gate is slow', severity: 2, source_key: 'kc' }, tc);
  C.note('kc', tc + MIN); C.judge('kc', tc + 2 * MIN, { target: 'kit-c' }); C.act({ signals: ['kc'], refs: ['kit-c'] }, tc + 3 * MIN);
  C.note('last', NOW - MIN);
  const c = C.json('--days', '1').notes;
  assert.deepEqual([c.routed, c.alone], [1, []], "a check's line is no agent's note");
});

// main's history with every decision that was made for it
const decided = (W) => {
  const turn = (name) => W.said(COMMITS[name].t - 2 * HOUR, { row: 'salience' }).turn;
  const u = { old: turn('owner-old'), new: turn('owner-new') };
  return { u, 'owner-old': W.tune('owner-old', { from_turn: u.old }), limits: W.tune('limits'), 'owner-new': W.tune('owner-new', { from_turn: u.new }), rewake: W.tune('rewake'), 'rewake-back': W.tune('rewake-back'), 'over-new': W.tune('over-new'), 'over-old': W.tune('over-old'), mark: W.tune('mark') };
};

test("salience R3: a tuned setting changed with no decision, or over the owner's own value, is listed with its ids", () => {
  const W = world('r3'), d = decided(W);
  // neither names the orient change whole: one ends elsewhere, one starts elsewhere
  const c = COMMITS.orient, other = { ...c.from, orient: 0.2 };
  for (const [from, to] of [[c.from, other], [other, c.to]]) W.put('supervisor', 'decision', { class: 'signal-tuning', what: 'tune salience', reversible: true, authority: 'constitution', tuning: { key: 'salience', from, to } }, c.t - HOUR);
  W.note('last', NOW - MIN);
  const r = W.json('--days', '30');
  assert.deepEqual(r.throttle.unbound.map((c) => [c.sha, c.paths]), [[COMMITS.orient.sha, ['salience.orient']], [COMMITS['rewake-again'].sha, ['salience.throttle.rewake_hours']], [COMMITS['mark-moved'].sha, ['production_sensors.site']]], 'no decision names these; one decision carries one change');
  assert.deepEqual(r.throttle.over.map((c) => [c.sha, c.path, c.decision, c.turn, c.set_by]), [
    [COMMITS['over-new'].sha, 'salience.answer_minutes', d['over-new'], d.u.new, d['owner-new']],
    [COMMITS['over-old'].sha, 'salience.throttle.wakes_per_hour', d['over-old'], d.u.old, d['owner-old']], // 48 days on: no expiry
  ], "over the owner's value");
  const text = W.text('--days', '30');
  assert.match(text, new RegExp(`${COMMITS.orient.sha.slice(0, 12)} .*"salience\\.orient"`));
  assert.match(text, new RegExp(`"salience\\.answer_minutes" by ${d['over-new']}, which the owner set with ${d.u.new} \\(${d['owner-new']}`));
  assert.equal(verdict(text, 2), "check 2, the throttle held and every tuned value decided: fail (3 with no decision, 2 over the owner's value); 0 to read above; 0 bookkeeping acts on a judged target not counted");
  // a from_turn that isn't the owner's makes nothing theirs
  const V = world('r3-claimed'), mine = V.reply('supervisor', V.said(COMMITS['owner-new'].t - 3 * HOUR, { row: 'salience' }).thread, COMMITS['owner-new'].t - 2 * HOUR);
  V.tune('owner-new', { from_turn: mine }); V.tune('over-new'); V.note('last', NOW - MIN);
  assert.deepEqual(V.json().throttle.over, [], "the supervisor's own turn is no tweak of the owner's");
  // nor does an owner's turn merge would refuse: about something else, over 7 days old, used already, or older than the one behind the value
  const claim = (name, turn) => { const C = world(`r3-${name}`), u = C.said(COMMITS['owner-new'].t - 2 * HOUR, { row: 'salience' }).turn; C.tune('owner-new', { from_turn: u }); const mine = turn(C, u); C.tune('over-new', { from_turn: mine }); C.note('last', NOW - MIN); return C.json('--days', '30').throttle.over.map((c) => c.path); };
  const t3 = COMMITS['over-new'].t;
  assert.deepEqual(claim('newer', (C) => C.said(t3 - 2 * HOUR, { row: 'salience' }).turn), [], "the owner's own newer tweak");
  assert.deepEqual(claim('elsewhere', (C) => C.said(t3 - 2 * HOUR).turn), ['salience.answer_minutes'], 'a turn about something else');
  assert.deepEqual(claim('used', (C, u) => u), ['salience.answer_minutes'], 'a turn another tuning used already');
  const B = world('r3-old-turn'), [v1, v2] = [4, 2].map((h) => B.said(COMMITS.rewake.t - h * HOUR, { row: 'salience' }).turn);
  B.tune('rewake', { from_turn: v2 }); B.tune('rewake-back', { from_turn: v1 }); B.note('last', NOW - MIN);
  assert.deepEqual(B.json().throttle.over.map((c) => [c.sha, c.turn]), [COMMITS['rewake-back'], COMMITS['rewake-again']].map((c) => [c.sha, v2]), 'a turn older than the one behind the value');
  const A = world('r3-older'), [u1, u2] = [4, 2].map((h) => A.said(COMMITS.limits.t - h * HOUR, { row: 'salience' }).turn);
  A.tune('limits', { from_turn: u2 }); A.put('supervisor', 'decision', { class: 'signal-tuning', what: 'tune salience', reversible: true, authority: 'constitution', tuning: { key: 'salience', from: COMMITS.orient.from, to: COMMITS.orient.to, from_turn: u1 } }, COMMITS.orient.t - HOUR);
  A.note('last', NOW - MIN);
  assert.deepEqual(A.json().throttle.over, [], 'another value');
  // a decision corrected before its change landed decides nothing; one corrected after did
  for (const [name, late, n] of [['before', -HOUR / 2, 2], ['after', HOUR / 2, 1]]) {
    const C = world(`r3-corrected-${name}`);
    C.set('owner', C.tune('mark'), 'decision', { corrected: { reason: 'no', severity: 1 } }, COMMITS.mark.t + late);
    C.note('last', NOW - MIN);
    assert.equal(C.json('--days', '2').throttle.unbound.length, n, `corrected ${name} it landed`);
  }
  // made while the key was unset, under a kit with another default
  const K = world('r3-default'), was = structuredClone(COMMITS['owner-old'].from);
  was.act = 0.4;
  was.throttle.acts_per_window = 9;
  const ku = K.said(COMMITS['owner-old'].t - 2 * HOUR, { row: 'salience' }).turn;
  K.put('supervisor', 'decision', { class: 'signal-tuning', what: 'tune salience', reversible: true, authority: 'constitution', tuning: { key: 'salience', from: was, to: COMMITS['owner-old'].to, from_turn: ku } }, COMMITS['owner-old'].t - HOUR);
  K.note('last', NOW - MIN);
  assert.ok(K.json().throttle.over.some((c) => c.path === 'salience.throttle.wakes_per_hour' && c.turn === ku), "the owner's tweak of an unset key is still theirs");
  assert.ok(!K.json().throttle.over.some((c) => c.path === 'salience.throttle.acts_per_window'), 'what the owner set is what their commit moved, not what the decision says it moved');
  // a key set to exactly its default is no key left unset: a decision to another value names nothing
  let z, cleared;
  try {
    cleared = onMain(NOW - DAY, (j) => { j.production_sensors = {}; });
    F.g(['push', '-q', '-f', 'origin', 'main'], F.old);
    const Z = world('r3-set-default');
    decided(Z);
    Z.put('supervisor', 'decision', { class: 'signal-tuning', what: 'tune production_sensors', reversible: true, authority: 'constitution', tuning: { key: 'production_sensors', from: COMMITS['mark-moved'].to, to: { other: { check: 'c'.repeat(64) } } } }, NOW - DAY - HOUR);
    Z.note('last', NOW - MIN);
    z = Z.json('--days', '30').throttle.unbound.filter((c) => c.sha === cleared).map((c) => c.paths);
  } finally {
    F.g(['reset', '-q', '--hard', COMMITS['mark-moved'].sha], F.old);
    F.g(['push', '-q', '-f', 'origin', 'main'], F.old);
  }
  assert.deepEqual(z, [['production_sensors.site']], 'a key set to its default');
  // either fault alone fails check 2
  assert.match(verdict(W.text('--days', '2'), 2), /: fail \(1 with no decision\); /);
  const O = world('r3-over'); decided(O); O.tune('mark-moved'); O.note('last', NOW - MIN);
  assert.match(verdict(O.text('--days', '4'), 2), /: fail \(2 over the owner's value\); /);
  // a window with no change in it
  assert.deepEqual([r.throttle.unbound.length, W.json('--days', '1').throttle.unbound.length], [3, 0]);
});

test('salience R4: an act naming a signal and no refs, and a key the supervisor\'s lines carried over, are to be read', () => {
  const W = world('r4');
  const t = NOW - 5 * HOUR;
  W.ask('plain', t - HOUR);
  const bare = W.act({ signals: ['plain'] }, t);
  const out = W.down('carried', t + MIN), n1 = W.note('carried', t + 2 * MIN), n2 = W.note('carried', t + 3 * MIN, { kind: 'relayed-ask', source: 'owner' });
  const j = W.judge('carried', t + 4 * MIN, { target: 'kit-8' });
  const act = W.act({ signals: ['carried'], refs: ['kit-8'] }, t + 5 * MIN);
  W.note('last', NOW - MIN);
  // the owner's own line is over the bar by itself, whatever joined it
  W.ask('strong', t + 6 * MIN); W.note('strong', t + 7 * MIN); W.judge('strong', t + 8 * MIN);
  const r = W.json('--days', '1');
  assert.deepEqual(r.throttle.refless.map((x) => [x.id, x.keys]), [[bare, ['plain']]]);
  assert.deepEqual(r.throttle.carried.map((c) => [c.id, c.key, c.s.toFixed(2), c.outside, c.carried_by, c.acts]), [[j, 'carried', '0.36', [out], [n1, n2], [act]]]);
  const text = W.text('--days', '1');
  assert.match(text, new RegExp(`${bare} .*"plain"`));
  assert.match(text, new RegExp(`${j} .*on "carried": 0\\.36 without ${n1}, ${n2}, from ${out}; acts ${act}`));
  assert.equal(verdict(text, 2), 'check 2, the throttle held and every tuned value decided: pass; 2 to read above; 0 bookkeeping acts on a judged target not counted');
  assert.match(verdict(text, 3), /: pass$/);
  // a check's line counts as outside: a key it holds up under the bar with the supervisor's note is listed
  const C = world('r4-check'), tc = NOW - 3 * HOUR;
  const seen = C.put('supervisor', 'observation', { source: 'metrics', subject: 'app', kind: 'slow-gate', detector: 'metrics', detail: 'the gate is slow', severity: 2, source_key: 'kc' }, tc);
  const cn = C.note('kc', tc + MIN), cj = C.judge('kc', tc + 2 * MIN, { target: 'kit-c' }), ca = C.act({ signals: ['kc'], refs: ['kit-c'] }, tc + 3 * MIN);
  C.note('last', NOW - MIN);
  assert.deepEqual(C.json('--days', '1').throttle.carried.map((x) => [x.id, x.outside, x.carried_by, x.acts]), [[cj, [seen], [cn], [ca]]], "a check's line, under the bar by itself");
});

test('salience R5: the same log prints the same report, up to its newest line; a bad flag and an unreadable setting are said', async () => {
  const W = world('r5');
  W.judge('x', NOW - 2 * DAY + MIN); W.ask('x', NOW - 2 * DAY); W.tune('mark'); W.tune('mark-moved'); W.note('last', NOW - DAY);
  const first = W.text();
  await new Promise((go) => setTimeout(go, 20));
  assert.equal(W.text(), first, 'printed twice');
  assert.equal(first.split('\n')[0], `signals --replay: the 30 days up to the log's newest line, ${iso(NOW - 31 * DAY)} to ${iso(NOW - DAY)}`);
  W.ask('ahead', NOW + 400 * DAY);
  assert.equal(W.text(), first, 'a line dated ahead of the clock ends nothing');
  for (const args of [['--days', '0'], ['--days', '1.5'], ['--days', '366'], ['--days'], ['--days', 'x'], ['--at', iso(NOW)], ['--all'], ['now']]) {
    const r = W.run(['signals', '--replay', ...args]);
    assert.equal(r.status, 1, `${args.join(' ')} is refused: ${r.out}`);
    assert.match(r.err, /signals --replay \[--days n\]/);
  }
  const E = world('r5-empty').run(['signals', '--replay']);
  assert.deepEqual([E.status, /the log has no line to read/.test(E.err)], [1, true], `an empty log: ${E.err}`);
  assert.match(W.run(['help']).out, /^ {2}signals --replay \[--days n\]/m);
  // a settings.md on main nothing can read: the check can't pass
  const good = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8');
  fs.writeFileSync(SETTINGS, good.replace('```json devteam', '```json devteam\n{'));
  commit(NOW - DAY - HOUR / 2, ['-am', 'broken']);
  const broken = head();
  fs.writeFileSync(SETTINGS, good);
  commit(NOW - DAY - HOUR / 4, ['-am', 'mended']);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  const r = W.json('--days', '1');
  assert.deepEqual([r.checks.throttle, r.throttle.unbound, r.throttle.over], [false, [], []]);
  assert.deepEqual(r.throttle.unread.map((u) => u.what), [`settings.md can't be read at ${broken.slice(0, 12)}`, `settings.md can't be read before ${head().slice(0, 12)}`]);
  // nor can it pass when main's settings in force from before the window can't be read and no commit lands
  // in it, while the checkout's own file reads
  fs.writeFileSync(SETTINGS, good.replace('```json devteam', '```json devteam\n{'));
  commit(NOW - DAY - HOUR / 8, ['-am', 'broken before']);
  const before = head();
  F.g(['push', '-q', 'origin', 'main'], F.old);
  fs.writeFileSync(SETTINGS, good);
  const B = world('r5-broken-start');
  B.note('last', NOW - MIN);
  const b = B.json('--days', '1');
  assert.deepEqual([b.checks.throttle, b.throttle.unread.map((u) => u.what)], [false, [`settings.md can't be read at ${before.slice(0, 12)}, in force when the window starts`]], 'unreadable from before the window');
  assert.match(verdict(B.text('--days', '1'), 2), /: fail \(1 unreadable\); /);
  // a settings.md with no json devteam block, in force from before the window, is as unreadable: not the kit's defaults
  fs.writeFileSync(SETTINGS, good.replace('```json devteam', '```json'));
  commit(NOW - DAY - HOUR / 16, ['-am', 'no block']);
  const fenceless = head();
  F.g(['push', '-q', 'origin', 'main'], F.old);
  fs.writeFileSync(SETTINGS, good);
  const C = world('r5-fenceless-start');
  C.note('last', NOW - MIN);
  const c = C.json('--days', '1');
  assert.deepEqual([c.checks.throttle, c.throttle.unread.map((u) => u.what)], [false, [`settings.md can't be read at ${fenceless.slice(0, 12)}, in force when the window starts`]], 'no block from before the window');
  // and so is settings.md deleted on main before the window
  F.g(['rm', '-q', '-f', SETTINGS], F.old);
  commit(NOW - DAY - HOUR / 32, ['-m', 'gone']);
  const gone = head();
  F.g(['push', '-q', 'origin', 'main'], F.old);
  fs.writeFileSync(SETTINGS, good);
  const D = world('r5-deleted-start');
  D.note('last', NOW - MIN);
  const d = D.json('--days', '1');
  assert.deepEqual([d.checks.throttle, d.throttle.unread.map((u) => u.what)], [false, [`settings.md can't be read at ${gone.slice(0, 12)}, in force when the window starts`]], 'deleted before the window');
  // put back inside the window, then deleted again inside it: both commits are said
  F.g(['add', SETTINGS], F.old);
  commit(NOW - DAY + HOUR, ['-m', 'back']);
  const back = head();
  F.g(['rm', '-q', '-f', SETTINGS], F.old);
  commit(NOW - DAY + 2 * HOUR, ['-m', 'gone again']);
  const again = head();
  F.g(['push', '-q', 'origin', 'main'], F.old);
  fs.writeFileSync(SETTINGS, good);
  const G = world('r5-deleted-inside');
  G.note('last', NOW - MIN);
  const e = G.json('--days', '1');
  assert.deepEqual([e.checks.throttle, e.throttle.unread.map((u) => u.what)], [false, [`settings.md can't be read before ${back.slice(0, 12)}`, `settings.md can't be read at ${again.slice(0, 12)}`]], 'deleted inside the window');
  // a window that ends before main has any settings.md: no limits were in force, so none can hold
  const H = world('r5-before-main');
  H.note('last', NOW - 101 * DAY);
  const h = H.json('--days', '1');
  assert.deepEqual([h.checks.throttle, h.throttle.unread.map((u) => u.what)], [false, ["settings.md isn't on main by the window's end"]], 'no settings on main yet');
});
