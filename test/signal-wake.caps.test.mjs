// Salience wakes (kit-1312, wake tier a), K4 to K6 (signal-wake.test.mjs has K1 to K3): wait ends when a key newly crosses the act bar or its answer is
// overdue, with a payload; a key is quiet for rewake_hours after, at most wakes_per_hour keys wake an hour,
// and every wait's report and orient print the keys still owed. Also the owner-line rise rule and the cost
// of a key many writers share, both in signalState. Each wait here is the real command. Time moves by
// hand-dated log lines and by runs whose Date.now is shifted forward, never by sleeping, so a loaded
// runner can't miss a window; a shifted run may also find other things open (a worker gone quiet), so the
// checks after the first read which keys a report carried, not why it returned.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-wake.caps.test.mjs
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line, write } from './lib/kit.mjs';
import { fixture } from './lib/wait-trace.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const iso = (t) => new Date(t).toISOString();
const KIT1 = 'kit-101-x', KIT2 = 'kit-102-y';
const LETTER = { observation: 'o', turn: 'u', thread: 't', act: 'a', decision: 'd', question: 'q', problem: 'p' };
let nth = 0;
// a line as its writer's log file holds it, at time t; returns its id
function put(logDir, by, type, body, t, op = 'new') {
  nth += 1;
  const d = iso(t);
  const id = body.id ?? `${LETTER[type]}-${d.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
  fs.mkdirSync(logDir, { recursive: true });
  fs.appendFileSync(path.join(logDir, `${by}${['supervisor', 'owner'].includes(by) ? `-${d.slice(0, 7)}` : ''}.jsonl`), line({ id, type, op, ...(by === 'owner' ? { channel: 'cli' } : {}), ...body, at: d, by }));
  return id;
}

// a project whose waits are quiet, and what a test does with it; each has its own log
function project(name) {
  const X = fixture(name);
  after(() => X.F.done());
  const run = path.join(X.F.old, 'docs/devteam/run');
  const P = {
    X, run,
    file: path.join(run, 'wait-signals.json'),
    put: (by, type, body, ago = 0, op = 'new') => put(path.join(run, 'log'), by, type, body, Date.now() - ago, op),
    // the kit's own finding (a check), a sensor's line, and a note: the three classes a wake weighs
    finding: (key, o = {}, ago = 0) => P.put('supervisor', 'observation', { source: 'metrics', subject: 'x', kind: 'slow-gate', detector: 'metrics', detail: `a gate is slow (${key})`, severity: 4, stake: 3, urgency: 3, source_key: key, ...o }, ago),
    sensor: (key, o = {}, ago = 0) => P.put('supervisor', 'observation', { source: 'web', subject: 'sensor:web', kind: 'exception', detector: 'sensor', detail: 'NoMethodError', severity: 3, stake: 3, urgency: 3, trust: 'production', source_key: key, ...o }, ago),
    note: (by, key, o = {}, ago = 0) => P.put(by, 'observation', { source: 'worker', subject: 'app', kind: 'note', detail: 'the page looks odd', source_key: key, ...o }, ago),
    // a wait of a second, `ahead` ms from now: what it said, which keys it carried a payload for, its digest
    wait: (ahead = 0, env = {}) => read(spawnSync(process.execPath, [X.DT, 'wait', '--minutes', '0.02'], { cwd: X.F.old, env: shifted({ ...X.F.env({ DEVTEAM_ROLE: 'supervisor' }), DEVTEAM_TEST_WAIT_CYCLE_MS: '200', ...env }, ahead), encoding: 'utf8', timeout: 120000 })),
    orient: () => X.F.sup(['orient']),
    // the wait before: a report of its own, `ago` ms back
    waited: (ago) => write(path.join(run, 'wait-since'), `${Date.now() - ago}\n`),
    fresh: () => fs.rmSync(P.file, { force: true }),
    // what an owner's line written here leaves open (owner-unread, a repair owed), set aside, as fixture() does
    quiet: () => { for (const f of JSON.parse(X.F.sup(['metrics', '--json'])).findings.filter((x) => x.severity === 'high')) X.F.sup(['ack', f.kind, f.subject, '--reason', 'test']); },
  };
  return P;
}
const shifted = (env, ahead) => { const e = { ...env }; delete e.DEVTEAM_TICKET; if (ahead) e.NODE_OPTIONS = `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${ahead};`)}`; return e; };
const DIGEST = /^ {4}(\d\.\d\d) {2}("(?:[^"\\]|\\.)*") {2}owed (.*)$/;
function read(r) {
  assert.equal(r.status, 0, `wait: ${r.stderr}`);
  const lines = r.stdout.split('\n');
  return {
    out: r.stdout, lines,
    woke: lines.map((l) => /^ {2}("(?:[^"\\]|\\.)*") {2}S \d/.exec(l)).filter(Boolean).map((m) => JSON.parse(m[1])),
    digest: new Map(lines.map((l) => DIGEST.exec(l)).filter(Boolean).map((m) => [JSON.parse(m[2]), m[3]])),
  };
}

describe('salience wakes', { concurrency: false }, () => {
  test('salience K4: losing run/wait-signals.json costs at most one more wake a key', () => {
    const P = project('sw-k4');
    for (const k of ['one', 'two']) P.sensor(k, { severity: 4 }, 10 * MIN);
    assert.deepEqual(P.wait().woke.sort(), ['one', 'two']);
    assert.deepEqual(P.wait().woke, []);
    for (const [what, break_] of Object.entries({
      lost: () => P.fresh(),
      'not JSON': () => write(P.file, '{"keys":'),
      'another shape': () => write(P.file, JSON.stringify({ keys: { one: 5, two: null }, woke: 'x', deferred: 7 })),
      ...Object.fromEntries(['at', 'from', 'newest'].map((f) => [`its ${f} dated ahead of the clock`, () => write(P.file, JSON.stringify(JSON.parse(cliRead(fs.readFileSync, fs, P.file, 'utf8')), (k, v) => (k === f ? v + DAY : k === 'woke' ? [] : v)))])),
      ...(process.getuid?.() === 0 ? {} : { 'neither readable nor writable': () => fs.chmodSync(P.file, 0) }), // root reads it anyway
    })) {
      break_();
      assert.deepEqual([P.wait().woke.sort(), P.wait().woke], [['one', 'two'], []], what);
    }
    // where the marks can't be kept at all no signal wakes a wait, which would never stop; each report says so
    P.fresh();
    fs.mkdirSync(P.file);
    for (const r of [P.wait(), P.wait()]) {
      assert.deepEqual([r.woke, [...r.digest.keys()].sort()], [[], ['one', 'two']], r.out);
      assert.match(r.lines[0], /^nothing new in /);
      assert.match(r.out, /^the signals' wake marks can't be kept \("(?:[^"\\]|\\.)*"\): none wakes a wait until run\/wait-signals\.json can be written$/m);
    }
    fs.rmdirSync(P.file);
    // a wait that dies once wait-since has moved, before it said a key, leaves that key due
    const Q = project('sw-k4b');
    Q.finding('in the outage', {}, 2 * DAY);
    Q.waited(3 * DAY);
    const dies = `--import=data:text/javascript,${encodeURIComponent("import fs from 'node:fs'; const w = fs.writeFileSync; fs.writeFileSync = (p, ...a) => { w(p, ...a); if (String(p).endsWith('wait-since')) process.exit(0); };")}`;
    assert.deepEqual([Q.wait(0, { NODE_OPTIONS: dies }).out, Q.wait().woke, Q.wait().woke], ['', ['in the outage'], []], 'died halfway');
    // a record nothing can be read from takes away context, never the mark
    P.fresh();
    // well before the keys' lines (10 min before the test began), however long the waits above took
    P.put('supervisor', 'act', { class: 'release-production', what: { toString: 1 } }, HOUR);
    const cant = P.wait();
    assert.deepEqual([cant.woke.sort(), P.wait().woke], [['one', 'two'], []], 'a record that cannot be read');
    const said = cant.lines.filter((l) => l.includes("its context couldn't be read: "));
    assert.ok(said.length === 2 && said.every((l) => /its context couldn't be read: "(?:[^"\\]|\\.)*"\)$/.test(l)), cant.out);
  });

  test('salience K5: a key owed an answer past answer_minutes wakes once, and again inside rewake_hours only for a new item', () => {
    const P = project('sw-k5');
    P.waited(3 * HOUR);
    P.sensor('slow', { severity: 4 }, 2 * HOUR);
    P.sensor('recent', { severity: 4 }, 10 * MIN);
    const a = P.wait();
    assert.deepEqual(a.woke.sort(), ['recent', 'slow']);
    const due = (r, k) => r.lines.slice(r.lines.findIndex((l) => l.startsWith(`  "${k}"  S`))).find((l) => l.includes('answer due'));
    assert.deepEqual([/, overdue$/.test(due(a, 'slow')), /, overdue$/.test(due(a, 'recent'))], [true, false]);
    assert.deepEqual(P.wait().woke, []);
    // a new item under the 0.2 rise: the overdue key wakes, the one not due yet doesn't
    for (const k of ['slow', 'recent']) P.note(KIT1, k);
    assert.deepEqual(P.wait().woke, ['slow']);
    assert.deepEqual(P.wait().woke, [], 'once for that item');
    // overdue alone, inside rewake_hours of the wake at its crossing, is not enough
    P.fresh();
    P.sensor('crossed', { severity: 4 });
    assert.ok(P.wait().woke.includes('crossed'));
    assert.deepEqual(P.wait(2 * HOUR).woke, []);
  });

  test('salience K5: a machine\'s finding wakes for a day, or once if it crossed while no wait ran; the owner\'s line and a production sensor\'s down never age out; none is ever dropped from the digest', () => {
    const P = project('sw-k5b');
    const ages = { young: 23 * HOUR, old: 30 * HOUR };
    P.waited(HOUR); // a wait reported an hour ago
    for (const [k, ago] of Object.entries(ages)) P.finding(k, {}, ago);
    P.sensor('an event', { severity: 3 }, 30 * HOUR); // a sensor's line, but not the floor's
    P.sensor('a down', { kind: 'down', severity: 3, clarity: 1, detail: 'web is down' }, 30 * HOUR);
    P.sensor('an unmarked down', { kind: 'down', severity: 3, trust: 'unmarked', clarity: 1, detail: 'web is down' }, 30 * HOUR); // not the production floor
    P.finding('an unmarked down', {}, 30 * HOUR);
    P.finding('a down', {}, 30 * HOUR);
    P.sensor('an uncorroborated down', { kind: 'down', severity: 3, confirmed: false, clarity: 1, detail: 'web is down' }, 30 * HOUR); // production's all the same
    P.finding('an uncorroborated down', {}, 30 * HOUR);
    P.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'ask', detail: 'fix it', source_key: 'the owner\'s' }, 30 * HOUR);
    // the owner's line was answered, and a finding opened the key again: that crossing is a machine's
    P.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'note', detail: 'x', source_key: 'answered' }, 40 * HOUR);
    P.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: ['answered'] }, 39 * HOUR);
    P.finding('answered', {}, 30 * HOUR);
    const a = P.wait();
    assert.deepEqual(a.woke.sort(), ['a down', 'an uncorroborated down', 'the owner\'s', 'young']);
    assert.ok(['old', 'an event', 'an unmarked down', 'answered'].every((k) => /^an answer by/.test(a.digest.get(k) ?? '')), a.out);
    // four hours on the three that never age out come back, and the finding that was let go doesn't
    assert.deepEqual(P.wait(4 * HOUR + 2 * MIN).woke.filter((k) => k !== 'young').sort(), ['a down', 'an uncorroborated down', 'the owner\'s']);
    // five days on, the same; every key is still owed, though S has faded
    const b = P.wait(5 * DAY);
    assert.deepEqual(b.woke.filter((k) => !k.startsWith('metrics:')).sort(), ['a down', 'an uncorroborated down', 'the owner\'s']);
    assert.ok([...Object.keys(ages), 'an event', 'a down', 'an unmarked down', 'an uncorroborated down', 'the owner\'s', 'answered'].every((k) => b.digest.has(k)), b.out);
    // an old one whose S rises 0.2 over its last wake wakes again; here it crossed while no wait ran
    const Q = project('sw-k5c');
    Q.finding('in the outage', { clarity: 0.6 }, 2 * DAY);
    Q.waited(3 * DAY);
    assert.deepEqual([Q.wait().woke, Q.wait().woke], [['in the outage'], []], 'once');
    assert.deepEqual(Q.wait(25 * HOUR).woke.includes('in the outage'), false, 'and not a day after');
    Q.finding('in the outage');
    assert.deepEqual(Q.wait().woke, ['in the outage']);
    // its day runs from its first wake, not from the crossing two days back: past rewake_hours it wakes again
    const Q2 = project('sw-k5e');
    Q2.finding('in the outage', { clarity: 0.6 }, 2 * DAY);
    Q2.waited(3 * DAY);
    assert.deepEqual([Q2.wait().woke, Q2.wait(4 * HOUR + 2 * MIN).woke], [['in the outage'], ['in the outage']], 'again past rewake_hours');
    // one the cap held back keeps its turn, however old it gets
    const R = project('sw-k5d');
    R.waited(3 * DAY);
    for (let i = 0; i < 8; i++) R.finding(`f${i}`, { clarity: 0.8 - i * 0.02 }, 2 * DAY);
    assert.deepEqual([R.wait().woke.length, R.wait(HOUR + 2 * MIN).woke], [6, ['f6', 'f7']]);
  });
});

// ----- signalState: read by signals --json --at, over a log with fixed times -----
const S = fleetFixture('signal-wake-state');
after(() => S.done());
const T = Date.parse('2026-03-02T12:00:00.000Z');
const world = (name) => {
  const run = path.join(S.old, '.runs', name);
  const env = { DEVTEAM_ROLE: 'supervisor', DEVTEAM_RUN: run };
  return { run, env, put: (by, type, body, t) => put(path.join(run, 'log'), by, type, body, t), at: (t) => JSON.parse(S.ok(S.old, ['signals', '--json', '--all', '--at', iso(t)], env)) };
};
const keyAt = (W, key, t) => W.at(t).signals.find((k) => k.key === key);

test('salience K6: an owner\'s line opens its latch whatever lower writers wrote on the key', () => {
  const W = world('rise');
  const loud = { source: 'worker', subject: 'app', kind: 'note', detail: 'x', clarity: 1, stake: 3, urgency: 3 };
  // final-1 F1 and final-1b F1 of kit-1310: an owner's turn, a worker's sure note on its thread, the
  // supervisor's reply, then the owner again a day or two on; and the same on two asks and an ordinary key
  const thread = (n, days, noted) => {
    const t = W.put('owner', 'thread', { title: n, subject: { kind: 'page', view: '#overview', quote: n } }, T);
    W.put('owner', 'turn', { thread: t, text: 'Make it one page' }, T + 1);
    if (noted) W.put(KIT1, 'observation', { ...loud, source_key: `thread:${t}` }, T + 2);
    W.put('supervisor', 'turn', { thread: t, text: 'Done' }, T + HOUR);
    W.put('owner', 'turn', { thread: t, text: 'Not quite' }, T + days * DAY);
    return [`thread:${t}`, days];
  };
  const asks = (key, days, noted) => {
    const ask = { source: 'owner', subject: 'app', kind: 'ask', detail: 'x', source_key: key };
    W.put('owner', 'observation', ask, T);
    if (noted) W.put(KIT1, 'observation', { ...loud, source_key: key }, T + 1);
    W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [key] }, T + HOUR);
    W.put('owner', 'observation', ask, T + days * DAY);
    return [key, days];
  };
  const cases = { 'a thread, a day on': thread('a', 1, true), 'a thread, two days on': thread('b', 2, true), 'two asks': asks('asks', 2, true), 'a thread nobody noted': thread('c', 2, false), 'two asks nobody noted': asks('quiet asks', 2, false) };
  for (const [what, [key, days]] of Object.entries(cases)) {
    assert.equal(keyAt(W, key, T + 2 * HOUR).latch.answer.owed, false, `${what}: answered`);
    const l = keyAt(W, key, T + days * DAY).latch.answer;
    assert.deepEqual([l.owed, l.since], [true, iso(T + days * DAY)], what);
  }
  // a lower writer's own later line still needs the whole key to rise 0.2: the rule is the owner's alone
  const k = 'a worker\'s rise';
  W.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'ask', detail: 'x', source_key: k }, T);
  W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [k] }, T + HOUR);
  W.put(KIT1, 'observation', { ...loud, clarity: 0.6, source_key: k }, T + 2 * HOUR);
  assert.equal(keyAt(W, k, T + 3 * HOUR).latch.answer.owed, false);
  // nor does it ride on an owner's rise that opened nothing: the owner's items alone are 0.2 up by the
  // eighth day, since what the act answered has faded, and a faint note then is still only a faint note
  const r = 'a rise left behind';
  const ask = { source: 'owner', subject: 'app', kind: 'ask', detail: 'x', clarity: 1, stake: 3, urgency: 3, source_key: r };
  W.put('owner', 'observation', ask, T);
  for (const by of [KIT1, KIT2]) W.put(by, 'observation', { ...loud, source_key: r }, T + 1);
  W.put('supervisor', 'act', { class: 'add-ticket', what: 'did', signals: [r] }, T + HOUR);
  W.put('owner', 'observation', ask, T + DAY);
  W.put(KIT1, 'observation', { ...loud, clarity: 0.01, source_key: r }, T + 8 * DAY);
  // the owner's line is owed an answer (kit-1742), but its own items rose under 0.2 that day, so it opened
  // no explanation; the faint note on the eighth day opens none either
  const l = keyAt(W, r, T + 8 * DAY).latch;
  assert.deepEqual([l.answer.owed, l.answer.since, l.explain.owed], [true, iso(T + DAY), false], 'a faint note after an owner line that opened no explanation');
});

test('salience K6: weighing S only where a latch may open hides none: agents\' notes answered, then a finding', () => {
  const W = world('skip');
  const sure = { source: 'worker', subject: 'app', kind: 'note', detail: 'x', clarity: 1, stake: 3, urgency: 3, source_key: 'agents' };
  W.put(KIT1, 'observation', sure, T); // 0.5, capped 0.44: owed an explanation
  W.put(KIT2, 'observation', sure, T + 1); // 0.75 whole, still 0.44
  W.put('supervisor', 'decision', { class: 'signal-explain', scope: 'reason', what: 'x', authority: 'constitution', signals: ['agents'] }, T + HOUR);
  // a faint finding lifts the cap: S 0.77, over the answered 0.44 by 0.2 (and not over 0.75 by 0.2)
  W.put('supervisor', 'observation', { source: 'metrics', subject: 'x', kind: 'slow-gate', detector: 'metrics', detail: 'slow', severity: 1, source_key: 'agents' }, T + 2 * HOUR);
  const k = keyAt(W, 'agents', T + 3 * HOUR);
  assert.deepEqual([Number(k.s.toFixed(2)), k.latch.explain.owed, k.latch.explain.since], [0.77, true, iso(T + 2 * HOUR)]);
  // the answer covered two sure notes and a finding 128.7 days old, worth just over a millionth (so not capped);
  // a day on that finding is dropped and the covered notes are capped again, so a new finding that lifts S to
  // 0.82 opens the explanation (0.82 over 0.44 + 0.2), though it is under the uncapped 0.68 + 0.2
  const K = 'nearly dropped';
  W.put('supervisor', 'observation', { source: 'metrics', subject: 'x', kind: 'slow-gate', detector: 'metrics', detail: 'slow', severity: 4, source_key: K }, T + HOUR - 128.7 * DAY);
  for (const by of [KIT1, KIT2]) W.put(by, 'observation', { ...sure, source_key: K }, T);
  W.put('supervisor', 'decision', { class: 'signal-explain', scope: 'reason', what: 'x', authority: 'constitution', signals: [K] }, T + HOUR);
  W.put('supervisor', 'observation', { source: 'metrics', subject: 'y', kind: 'slow-gate', detector: 'metrics', detail: 'slow', severity: 3, stake: 3, urgency: 1, source_key: K }, T + DAY);
  const n = keyAt(W, K, T + DAY + HOUR);
  assert.deepEqual([Number(n.s.toFixed(2)), n.latch.explain.owed, n.latch.explain.since], [0.82, true, iso(T + DAY)]);
});

test('salience K6: a key many writers share costs a few steps a line, not one for each line still alive', () => {
  // 60 writers on 4 keys, a line each a day for 60 days, with a finding each week and an answer each ten
  // days: 14,400 notes. Counted by the kit, not timed
  const W = world('busy');
  const files = new Map();
  const add = (by, o, t) => { nth += 1; const d = iso(t); const f = `${by}${by === 'supervisor' ? `-${d.slice(0, 7)}` : ''}.jsonl`; files.set(f, (files.get(f) ?? '') + line({ id: `${LETTER[o.type]}-${d.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`, op: 'new', ...o, at: d, by })); };
  let notes = 0;
  for (let d = 0; d < 60; d++) for (let k = 0; k < 4; k++) {
    const t = T + d * DAY + k * 1000;
    for (let n = 0; n < 60; n++) { add(`kit-${200 + n}-w`, { type: 'observation', source: 'worker', subject: 'app', kind: 'note', detail: 'x', source_key: `busy ${k}` }, t + n); notes++; }
    if (d % 7 === 0) add('supervisor', { type: 'observation', source: 'metrics', subject: 'x', kind: 'slow-gate', detector: 'metrics', detail: 'slow', severity: 3, source_key: `busy ${k}` }, t + 100);
    if (d % 10 === 5) add('supervisor', { type: 'act', class: 'add-ticket', what: 'did', signals: [`busy ${k}`] }, t + 200);
  }
  for (const [f, text] of files) write(path.join(W.run, 'log', f), text);
  const r = W.at(T + 60 * DAY);
  assert.equal(r.signals.filter((k) => k.key.startsWith('busy')).length, 4);
  assert.ok(r.ops >= notes && r.ops <= 150 * notes, `${r.ops} steps for ${notes} notes`);
});
