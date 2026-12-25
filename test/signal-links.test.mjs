// Records name the signals they answer (kit-1309, observation-signal@1): act, decide, ask and problem
// add take --signal <key|o-id>, repeatable, and write it as signals; sensor incident and remediate
// write theirs by themselves, the sensor's key first and then the observations they act on, cut to what
// the log line holds with the cut counted on the line and printed. Each test is named by its check in the spec; no tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-links.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const MAX = 20;

// one fleet for the file; every line the kit writes in it is at T0 or later
const T0 = Date.now();
const F = fleetFixture('signal-links');
after(() => F.done());
const { old, run, ok, g } = F;
const logDir = path.join(old, 'docs/devteam/run/log');
const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const lineOf = (id) => lines().find((l) => l.id === id && l.op === 'new');
// a note in the log, to name by its id or its key
const note = (key) => ok(old, ['observe', '--subject', 'app', '--kind', 'note', '--detail', `saw ${key.slice(0, 60)}`, '--key', key], SUP).split(/[:\s]/)[0];
const KEY = 'web:down';
const SPACED = 'key with: spaces';
const MANY = Array.from({ length: MAX }, (_, i) => `k:${i}`);
for (const k of [KEY, SPACED, 'one:more', ...MANY]) note(k);
// a corrected call is a signal on its class and scope, and a thread one on its id
const wrong = ok(old, ['act', '--class', 'design-detail', '--scope', 'docs', '--', 'chose a font'], SUP);
ok(old, ['correct', wrong, '--reason', 'the wrong font']);
const THREAD = `thread:${ok(old, ['thread', 'new', 'How is checkout?']).match(/t-\d{8}-\d{9}-\w+/)[0]}`;

// the four commands that take --signal, each ending in its flags; every one prints its new record's id
const COMMANDS = {
  act: (...f) => ['act', '--class', 'design-detail', ...f, '--', 'looked into it'],
  decision: (...f) => ['decide', '--class', 'design-detail', ...f, '--', 'look into it'],
  question: (...f) => ['ask', '--question', 'Should the form keep its one page?', '--recommendation', 'Keep one page', '--default', 'Keep one page', '--stake', '1', '--urgency', '1', '--new-because', 'a test asks it again', ...f],
  problem: (...f) => ['problem', 'add', '--title', 'checkout is down', '--severity', '2', ...f],
};

for (const [type, cmd] of Object.entries(COMMANDS)) {
  test(`salience L1: ${type} writes the signals --signal names, every use of it, each once`, () => {
    const id = note(`seen:${type}`);
    const rec = lineOf(ok(old, cmd('--signal', KEY, id, '--signal', 'correction:design-detail:docs', KEY, THREAD, `--signal=${SPACED}`), SUP));
    assert.equal(rec.type, type);
    assert.deepEqual(rec.signals, [KEY, id, 'correction:design-detail:docs', THREAD, SPACED]);
    // left out, the line carries none
    assert.equal(Object.hasOwn(lineOf(ok(old, cmd(), SUP)), 'signals'), false, 'no --signal, no signals');
  });

  test(`salience L1: ${type} refuses, before anything is written, an unknown o- id or key, another record's id, an empty --signal and more than 20`, () => {
    const gone = 'o-20200101-000000000-supervisor';
    const other = ok(old, ['problem', 'add', '--title', `other ${type}`, '--severity', '1'], SUP);
    const before = lines().length;
    for (const [name, words, re] of [
      ['an o- id not in the log', ['--signal', KEY, gone], /--signal o-20200101-000000000-supervisor: no observation .* in the log/],
      ['a cut-off o- id', ['--signal', 'o-2020'], /--signal o-2020: no observation/],
      ['a key no signal goes by', ['--signal', KEY, 'web:dwon'], /--signal web:dwon: no signal in the log goes by that key/],
      ['a class never corrected', ['--signal', 'correction:docs:any'], /--signal correction:docs:any: no signal/],
      ['another record', ['--signal', other], new RegExp(`--signal ${other}: that is a problem; a signal is`)],
      ['no word', ['--signal'], /--signal names the signals this answers/],
      ['a blank word', ['--signal', KEY, ' '], /--signal names the signals this answers/],
      ['21, over two uses', ['--signal', ...MANY, '--signal', 'one:more'], /--signal takes at most 20 signals, not 21/],
    ]) {
      const r = run(old, cmd(...words), SUP);
      assert.notEqual(r.status, 0, `${name} is refused`);
      assert.match(r.err, re, name);
    }
    assert.equal(lines().length, before, 'a refusal writes nothing');
    // a signal named twice counts once
    assert.deepEqual(lineOf(ok(old, cmd('--signal', ...MANY, 'k:0'), SUP)).signals, MANY);
  });
}

test('salience L1: decide keeps --on and --refs apart from --signal', () => {
  const p = ok(old, ['problem', 'add', '--title', 'slow pages', '--severity', '1'], SUP);
  const d = lineOf(ok(old, COMMANDS.decision('--refs', 'checkout', '--on', p, '--signal', KEY), SUP));
  assert.deepEqual([d.refs, d.knowledge, d.signals], [['checkout'], [p], [KEY]]);
});

// ---- what the kit writes by itself ----
// a probe that raises two fingerprints, and a remediation that writes a file, on main
const PROJ = path.join(old, 'docs/devteam/project');
const ran = path.join(F.base, 'ran');
fs.writeFileSync(ran, '');
write(path.join(PROJ, 'sensors/errs.mjs'), `const out = (o) => console.log(JSON.stringify(o));
out({ kind: 'exception', fingerprint: 'E1', class: 'NoMethodError', level: 'error', count: 1 });
out({ kind: 'exception', fingerprint: 'F1', class: 'OutOfMemory', level: 'fatal', count: 1 });
out({ cursor: 'x' });
`);
write(path.join(PROJ, 'remediations/restart.mjs'), `import fs from 'node:fs';\nfs.appendFileSync(JSON.parse(process.env.DEVTEAM_PARAMS).out, 'ran\\n');\n`);
g(['add', '-A', 'docs/devteam/project'], old);
g(['commit', '-qm', 'probe and remediation'], old);
const sha = g(['rev-parse', 'HEAD:docs/devteam/project/remediations/restart.mjs'], old);
const SETTINGS = path.join(PROJ, 'settings.md');
fs.writeFileSync(SETTINGS, cliRead(fs.readFileSync, fs, SETTINGS, 'utf8').replace('"gates": {}', () => `"gates": {}, "sensors": { "errs": { "kind": "probe", "probe": "project/sensors/errs.mjs" } }, "remediations": { "restart-web": { "kind": "restart", "script": "project/remediations/restart.mjs", "sha": "${sha}", "params": { "out": ${JSON.stringify(ran)} } }, "restart-long": { "kind": "restart", "script": "project/remediations/restart.mjs", "sha": "${sha}", "params": { "out": ${JSON.stringify(ran)} }, "undo": "${'u'.repeat(1200)}" } }`));
g(['commit', '-qam', 'settings'], old);
g(['push', '-q', 'origin', 'HEAD:main'], old);
g(['fetch', '-q', 'origin'], old);
ok(old, ['sensor', 'poll', '--name', 'errs'], SUP);

const E1 = 'errs:exception:E1';
const F1 = 'errs:exception:F1';
const raised = (fp) => lines().filter((l) => l.type === 'observation' && l.source_key === `sensor:${fp}`).map((l) => l.id);
// n more lines the sensor raised on E1, written as the kit's poll writes them, oldest first. They are
// dated before the fleet's first line, so none shares an id with a line the kit writes (kit-1665: dated
// from the file's load, one took the id of an L1 note a fast runner wrote 90 ms later)
let at = T0 - 1000;
const raise = (n) => {
  const like = lineOf(raised(E1)[0]);
  const ids = [];
  const taken = new Set(lines().map((l) => l.id));
  for (let i = 0; i < n; i++) {
    at += 1;
    const iso = new Date(at).toISOString();
    const id = `o-${iso.slice(0, 10).replace(/-/g, '')}-${iso.slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
    assert.ok(at < T0 && !taken.has(id), `raise: ${id} is not before the fleet's first line, or is in the log already`);
    fs.appendFileSync(path.join(logDir, `supervisor-${iso.slice(0, 7)}.jsonl`), line({ ...like, id, at: iso }));
    ids.push(id);
  }
  return ids;
};
// an owner's yes to the remediation, and the supervisor's decision to run it, naming refs too
const decided = (refs, extra = [], action = 'restart-web') => {
  const q = ok(old, ['ask', '--class', 'production-remediation', '--blocks', `remediation:${action}`, '--question', `Run ${action}?`, '--recommendation', 'restart it', '--no-default', 'the test waits for the owner', '--reasons', 'below-rung', '--stake', '1', '--urgency', '1', '--new-because', 'a test asks it again'], SUP);
  ok(old, ['answer', q, 'restart it']);
  return ok(old, ['decide', '--class', 'production-remediation', '--approved', q, '--refs', `remediation:${action}`, ...refs, ...extra, '--', `run ${action}`], SUP);
};
const remediated = (d, action = 'restart-web') => {
  const said = ok(old, ['remediate', action, '--decision', d], SUP);
  return { said, act: lines().find((l) => l.type === 'act' && l.decision === d) };
};
// an incident opened on these fingerprints, and one resolved, so the next test may open its own
const opened = (...args) => ok(old, ['sensor', 'incident', ...args], SUP);
const resolved = (id) => ok(old, ['problem', 'set', id, '--status', 'resolved'], SUP);
// how many signals a line says it left out, and of how many
const leftOut = (text) => (/signals left out: (\d+) of (\d+)/.exec(text ?? '') ?? []).slice(1).map(Number);

test('salience L2: sensor incident --add after a new incident writes its fingerprints and refs whole, and leaves its signals as they were', () => {
  const [e1] = raised(E1);
  const [f1] = raised(F1);
  const id = opened(E1, '--title', 'card errors').split(':')[0];
  ok(old, ['sensor', 'incident', id, '--add', F1], SUP);
  // signals are a problem's first line's only (observation-signal@1): the set carries none
  const set = lines().filter((l) => l.id === id && l.op === 'set').at(-1);
  const p = JSON.parse(ok(old, ['problem', '--json'])).find((x) => x.id === id);
  resolved(id);
  assert.deepEqual([set.fingerprints, set.refs, Object.hasOwn(set, 'signals')], [[E1, F1], [e1, f1], false]);
  assert.deepEqual([p.fingerprints, p.refs, p.signals], [[E1, F1], [e1, f1], [E1, e1]]);
});

test('salience L2: sensor incident writes each fingerprint it opens on and the observations that raised it', () => {
  const [e1] = raised(E1);
  const [f1] = raised(F1);
  assert.ok(e1 && f1, 'the sensor raised both');
  const p = lineOf(opened(E1, F1, '--title', 'checkout failing').split(':')[0]);
  resolved(p.id);
  assert.deepEqual(p.signals.slice(0, 2), [E1, F1]);
  assert.deepEqual(p.signals.slice(2).sort(), [e1, f1].sort());
  assert.equal(p.detail, undefined, 'nothing was left out');
});

test('salience L2: remediate writes the keys and observations its decision is about: an incident\'s, an observation\'s, a problem\'s and the decision\'s own', () => {
  const [e1] = raised(E1);
  const [f1] = raised(F1);
  const pid = opened(E1, F1, '--title', 'checkout failing').split(':')[0];
  const inc = remediated(decided([pid])).act;
  resolved(pid);
  assert.deepEqual(inc.signals.slice(0, 2), [E1, F1]);
  assert.deepEqual(inc.signals.slice(2).sort(), [e1, f1].sort());
  assert.deepEqual(remediated(decided([e1])).act.signals, [E1, e1]);
  const p = ok(old, ['problem', 'add', '--title', 'web is down', '--severity', '3', '--signal', SPACED], SUP);
  assert.deepEqual(remediated(decided([p], ['--signal', KEY])).act.signals, [KEY, SPACED]);
  const none = remediated(decided([]));
  assert.equal(Object.hasOwn(none.act, 'signals'), false, 'a decision that names none');
  assert.doesNotMatch(none.act.what + none.said, /left out/);
});

test('salience L2: more than 20 signals are cut to the key and the newest observations, the cut counted on the line and printed', () => {
  const ids = raise(30);
  const r = remediated(decided(ids));
  assert.deepEqual(r.act.signals, [E1, ...ids.slice(-(MAX - 1)).reverse()], 'the key, then the 19 newest');
  assert.deepEqual(r.act.refs, ['remediation:restart-web', ...ids], 'refs are whole');
  assert.deepEqual([leftOut(r.act.what), leftOut(r.said)], [[11, 31], [11, 31]]);
  // an incident the same: its count is at the end of its detail
  const said = opened(E1, '--title', 'checkout failing again', '--detail', 'cards only');
  const p = lineOf(said.split(':')[0]);
  resolved(p.id);
  assert.equal(p.signals.length, MAX);
  assert.equal(p.signals[0], E1);
  assert.match(p.detail, /^cards only; signals left out: 12 of 32$/);
  assert.deepEqual(leftOut(said), [12, 32]);
});

test('salience L2: a remediation that ran always logs its act, whatever its signals and refs take of the line', () => {
  const runs = () => cliRead(fs.readFileSync, fs, ran, 'utf8').split('\n').length;
  const before = runs();
  // two keys too long to share a line with each other: the newest is kept, the other cut, the short one kept
  const [a, b, c] = ['a', 'b', 'short'].map((k) => note(k === 'short' ? 'short:key' : `${k.repeat(2400)}`));
  const long = remediated(decided([a, b, c]));
  assert.ok(long.act, 'the act is logged');
  assert.deepEqual(long.act.signals, ['short:key', 'b'.repeat(2400), c, b, a]);
  assert.deepEqual([leftOut(long.act.what), leftOut(long.said)], [[1, 6], [1, 6]]);
  // refs that fill the decision's line, on a remediation whose undo makes its act's text longer than the
  // decision's: the act keeps the remediation, says how many refs it left out, and lands
  const full = raise(96);
  const r = remediated(decided(full, [], 'restart-long'), 'restart-long');
  assert.ok(r.act, 'the act is logged');
  assert.equal(r.act.refs[0], 'remediation:restart-long');
  assert.match(r.act.what, /; refs left out: [1-9]\d* \(d-\S+ has them\)/);
  assert.match(r.said, /refs left out of the act: [1-9]\d* \(d-\S+ has them\)/);
  assert.deepEqual(r.act.refs.slice(1), full.slice(0, r.act.refs.length - 1), 'the refs kept are the first');
  const [n, of] = leftOut(r.act.what);
  assert.equal(of, full.length + 1);
  assert.equal(n, of - (r.act.signals ?? []).length);
  assert.deepEqual(leftOut(r.said), [n, of]);
  assert.equal(runs(), before + 2, 'both ran');
});

test('salience L1: help lists --signal on act, decide, ask and problem add', () => {
  const help = ok(old, ['help']);
  for (const start of ['  act --decision', '  act --class', '  decide --class', '  ask … --stake', '  problem [--all] | problem add']) {
    const l = help.split('\n').find((x) => x.startsWith(start));
    assert.match(l ?? '', /\[--signal <key\|o-id>…\]/, start.trim());
  }
});
