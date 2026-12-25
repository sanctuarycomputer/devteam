// The ready-to-act step and the throttle (kit-1313, the salience design's "The ready-to-act step" and
// "Throttle"): signal judge records a judgment of a key over the act bar and prints its route by the
// ladder; act and ask refuse past the throttle's limits, and an act on a judged target must name the
// signal. Each test is named by its check in the spec. Lines are written with times a set distance
// before the time the file starts (after it for a clock that was ahead), minutes inside or outside
// each window, or at the time they are written (J4's later sensor lines), so no test asserts a
// real-clock window: a run would have to take minutes to cross one. No tmux, no Chrome.
// Run: env -u TMUX node --test --test-concurrency=2 test/signal-judge.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fleetFixture, line } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const F = fleetFixture('signal-judge');
after(() => F.done());
const NOW = Date.now();
const MIN = 60000, HOUR = 60 * MIN;
const iso = (t) => new Date(t).toISOString();
const SETTINGS = path.join(F.old, 'docs/devteam/project/settings.md');
const settingsText = cliRead(fs.readFileSync, fs, SETTINGS, 'utf8');
// settings.md with these keys over init's block, landed on main for the calls fn makes, and init's put
// back the same way after: salience applies as main has it, never from the checkout (kit-1707)
const landSettings = (text) => { fs.writeFileSync(SETTINGS, text); F.g(['commit', '-q', '--allow-empty', '-m', 'settings', '--', SETTINGS], F.old); F.g(['push', '-q', 'origin', 'main'], F.old); };
const withSettings = (o, fn) => {
  const block = settingsText.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  landSettings(settingsText.replace(block[1], () => JSON.stringify({ ...JSON.parse(block[1]), ...o }, null, 2)));
  try { return fn(); } finally { landSettings(settingsText); }
};
// constitution.md's table with an edit of the project's own, for the calls fn makes
const withConstitution = (change, fn) => {
  const text = cliRead(fs.readFileSync, fs, CONST, 'utf8'), b = text.match(/```json devteam\s*\n([\s\S]*?)\n```/)[1], t = JSON.parse(b);
  change(t);
  fs.writeFileSync(CONST, text.replace(b, () => JSON.stringify(t, null, 2)));
  try { return fn(); } finally { fs.writeFileSync(CONST, text); }
};
const THROTTLE = { window_minutes: 15, acts_per_window: 3, acts_per_class_day: 10, questions_per_day: 5, rewake_hours: 4, wakes_per_hour: 6, react_hours: 24 };
const throttle = (o, fn) => withSettings({ salience: { throttle: { ...THROTTLE, ...o } } }, fn);

// the fixture's constitution gains three ladder classes, one on each rung, so a route can be read on each
const CONST = path.join(F.old, 'docs/devteam/governance/constitution.md');
fs.writeFileSync(CONST, cliRead(fs.readFileSync, fs, CONST, 'utf8').replace('"classes": {\n', '"classes": {\n    "rung-three": { "ceiling": 3, "start": 3, "about": "a test class on rung 3" },\n    "rung-two": { "ceiling": 3, "start": 2, "about": "a test class on rung 2" },\n    "rung-one": { "ceiling": 3, "start": 1, "about": "a test class on rung 1" },\n'));
const block = JSON.parse(cliRead(fs.readFileSync, fs, CONST, 'utf8').match(/```json devteam\s*\n([\s\S]*?)\n```/)[1]);
// every class the owner keeps: CLASS_WORDS, read from the kit under test, less the ladder's and the
// supervisor's own, with the constitution's owner-only list; a class added later is walked too
// the kit beside this test, as the fixture copied it: in the split tree the helper gives its source whole
const SRC = cliRead(fs.readFileSync, fs, path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam/scripts/devteam.mjs'), 'utf8');
const WORDS = [...SRC.match(/const CLASS_WORDS = Object\.freeze\(\{([\s\S]*?)\n\}\);/)[1].matchAll(/^ {2}'?([a-z][a-z0-9-]*)'?:/gm)].map((m) => m[1]);
// the kit's own act classes are constitutional unless the constitution places them (KIT_ACT_CLASSES)
const KIT_ACTS = [...SRC.match(/const KIT_ACT_CLASSES = Object\.freeze\(\[([^\]]*)\]\)/)[1].matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
const OWNER_KEPT = [...new Set([...WORDS, ...block.owner_only])].filter((c) => !Object.hasOwn(block.classes, c) && !block.constitutional.includes(c) && !(KIT_ACTS.includes(c) && !block.owner_only.includes(c))).sort();

let nth = 0;
// a log of its own (DEVTEAM_RUN), its lines put as their writers' files hold them, minutes before NOW
function world(name) {
  const run = path.join(F.old, '.runs', name);
  const W = {
    env: { ...SUP, DEVTEAM_RUN: run },
    put(by, type, body, t) {
      nth += 1;
      const d = iso(t);
      const letter = { observation: 'o', act: 'a', decision: 'd', question: 'q', ticket: 't', knowledge: 'k', goal: 'g' }[type];
      const id = body.id ?? `${letter}-${d.slice(0, 10).replace(/-/g, '')}-${String(nth).padStart(9, '0')}-${by}`;
      const monthly = ['supervisor', 'owner'].includes(by);
      const file = path.join(run, 'log', `${by}${monthly ? `-${d.slice(0, 7)}` : ''}.jsonl`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, line({ id, type, op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...body, at: d, by }));
      return id;
    },
    // the owner's own ask: 1.0 × 1.0 × (2 + urgency) / 6, so 0.67 at urgency 2
    ask: (key, o = {}, t = NOW - MIN) => W.put('owner', 'observation', { source: 'owner', subject: 'app', kind: 'ask', detail: 'make the form one page', source_key: key, ...o }, t),
    // (a minute ago by default: S fades by under a thousandth in that time)
    note: (by, key, o = {}, t = NOW - MIN) => W.put(by, 'observation', { source: 'worker', subject: 'app', kind: 'note', detail: 'the page looks odd', source_key: key, ...o }, t),
    sensor: (key, t = NOW - MIN, o = {}) => W.put('supervisor', 'observation', { source: 'web', subject: 'sensor:web', kind: 'down', detector: 'sensor', detail: 'web is down', severity: 4, source_key: key, trust: 'production', confirmed: true, ...o }, t),
    check: (key, t = NOW - MIN, o = {}) => W.put('supervisor', 'observation', { source: 'gates', subject: 'gates', kind: 'slow-gate', detector: 'metrics', detail: 'the gate is slow', severity: 4, source_key: key, clarity: 1, stake: 3, urgency: 3, ...o }, t),
    act: (o, t) => W.put('supervisor', 'act', { class: 'design-detail', what: 'looked into it', refs: [], reversible: true, ...o }, t),
    run: (args) => F.run(F.old, args, W.env),
    ok: (args) => F.ok(F.old, args, W.env),
    lines: () => fs.readdirSync(path.join(run, 'log')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(run, 'log', f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))),
    // signal judge, printing "<d-id>: <key> at <S>: <route>"; the route and the decision it wrote
    judge(key, o = {}) {
      const f = { action: 'fix the form', class: 'rung-three', target: 'kit-9', p: '0.9', undoable: 'yes', ...o };
      const r = W.run(['signal', 'judge', key, ...Object.entries(f).filter(([, v]) => v !== null).flatMap(([k, v]) => (String(v).startsWith('--') ? [`--${k}=${v}`] : [`--${k}`, v]))]);
      assert.equal(r.status, 0, `signal judge ${key}: ${r.err || r.out}`);
      const id = r.out.match(/^d-\S+?(?=:)/)[0];
      return { ...r, id, route: W.lines().find((l) => l.id === id).judgment.route, d: W.lines().find((l) => l.id === id) };
    },
  };
  return W;
}
const refused = (r, re, what) => { assert.notEqual(r.status, 0, `${what}: not refused: ${r.out}`); assert.match(r.err, re, what); };
const act = (cls, refs, ...f) => ['act', '--class', cls, ...(refs ? ['--refs', refs] : []), ...f, '--', 'did it'];
const ASK = (...f) => ['ask', '--question', 'Should the form keep its one page?', '--recommendation', 'Keep one page', '--stake', '1', '--urgency', '1', ...f];

// the arguments a shell gives the printed command: what a paste of it would run with
const argsOf = (out) => spawnSync('sh', ['-c', `set -- ${out.split('\n  next: ')[1]}; for a; do printf '%s\\0' "$a"; done`], { encoding: 'utf8', cwd: F.old }).stdout.split('\0').slice(0, -1);

test('salience J1: signal judge writes a signal-judgment decision; the class is constitutional, and authorise takes it with no warning', () => {
  const W = world('j1');
  const o = W.ask('form');
  const n = W.note('kit-101-x', 'form', {}, NOW - 2 * MIN);
  const r = W.judge('form', { class: 'add-ticket', target: 'kit-9', p: '0.8' });
  assert.match(r.out, /: "form" at 0\.\d\d: act\n {2}next: act --class 'add-ticket' --refs 'kit-9' --signal 'form' -- 'fix the form'$/);
  const { d } = r;
  assert.deepEqual([d.type, d.class, d.signals, d.confidence, d.authority], ['decision', 'signal-judgment', ['form'], 0.8, 'constitution']);
  assert.deepEqual({ ...d.judgment, s: Number(d.judgment.s.toFixed(2)) }, { action: 'fix the form', class: 'add-ticket', target: 'kit-9', undoable: true, route: 'act', s: 0.72, inputs: [o, n] });
  assert.doesNotMatch(r.err, /not in constitution\.md/, 'authorise takes it with no warning');
  assert.ok(block.constitutional.includes('signal-judgment'), 'constitutional in the class table');
  assert.equal(W.run(['log-check']).out.split('\n').filter((l) => /^(fail|ignored):/.test(l)).length, 0, 'the log takes it');
  // the printed command pasted in a shell gives back each value as it was: nothing in a key or an action runs
  const [key, action, target] = ["web:$(touch PWNED) `touch PWNED` $HOME 'x' \"y\"", "--fix the `form` $(touch PWNED) 'now'", 'kit-$(id)'];
  W.ask(key);
  assert.deepEqual(argsOf(W.judge(key, { class: 'add-ticket', action, target }).out), ['act', '--class', 'add-ticket', '--refs', target, '--signal', key, '--', action], 'act, as typed');
  W.ask(`${key}2`);
  assert.deepEqual(argsOf(W.judge(`${key}2`, { class: 'rung-one', action, target }).out), ['ask', '--class', 'rung-one', '--signal', `${key}2`, '--question', '<…>', `--recommendation=${action}`, '--reasons', 'below-rung'], 'ask, as typed');
  W.ask(`${key}3`);
  const two = W.judge(`${key}3`, { class: 'rung-two', action, target }).out;
  assert.deepEqual(argsOf(two), ['ask', '--class', 'rung-two', '--signal', `${key}3`, '--question', '<…>', `--recommendation=${action}`, `--default=${action}`, '--deadline', '24h', '--reasons', 'below-rung'], 'ask with a default, as typed');
  assert.match(two, /next: ask --class 'rung-two' .* --question '<…>' .* --deadline '24h' --reasons 'below-rung'$/, "the kit's own words are quoted too");
  // a control character runs at a prompt, quoted or not: no command is printed for an action or target with one
  for (const [n, [k, o]] of [['ctl-action', { action: 'fix\x1b[201~touch PWNED\r' }], ['ctl-line', { action: 'fix\ntouch PWNED' }], ['ctl-target', { target: 'kit\x039' }]].entries()) {
    W.ask(k);
    const { out } = W.judge(k, { class: 'add-ticket', ...o });
    assert.doesNotMatch(out, /[\x00-\x09\x0b-\x1f\x7f-\x9f]|next:|\ntouch/, `control character ${n}`);
    assert.match(out, /\n {2}no command printed: the action or target holds a control character/, `said why ${n}`);
  }
  // a route with no command to give says nothing of it
  for (const o of [{ class: 'none', reason: 'no class fits' }, { class: 'drain' }]) {
    W.ask(`ctl-${o.class}`);
    assert.doesNotMatch(W.judge(`ctl-${o.class}`, { action: 'fix\x1b[201~it', ...o }).out, /no command printed|next:/, o.class);
  }
  // and a key with one, or one spelt like an id, goes by an o- id of its own, which act and ask take as the key
  for (const [k, cls] of [['web:\x15touch PWNED\r', 'add-ticket'], ["web:\n  next: act --class 'release-production'", 'add-ticket'], ['web:\x9bctl-ask', 'rung-one'], ['o-form', 'add-ticket']]) {
    const id = W.ask(k);
    const { out } = W.judge(k, { class: cls });
    assert.doesNotMatch(out, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/, 'no control character');
    assert.equal(out.split('\n').length, 2, 'one line for the judgment, one for the command');
    const typed = argsOf(out);
    assert.equal(typed[typed.indexOf('--signal') + 1], id, 'the key by its o- id');
  }
  // refused before anything is written: each flag, the key, the writer, on a key not judged yet
  W.ask('fresh');
  const before = W.lines().length;
  for (const [what, args, re] of [
    ['no --action', ['--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'yes'], /signal judge needs --action/],
    ['no --class', ['--action', 'a', '--target', 'x', '--p', '1', '--undoable', 'yes'], /signal judge needs --class/],
    ['an action over 500', ['--action', 'a'.repeat(501), '--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'yes'], /--action is at most 500 characters/],
    ['a target over 200', ['--action', 'a', '--class', 'add-ticket', '--target', 'x'.repeat(201), '--p', '1', '--undoable', 'yes'], /--target at most 200/],
    ['a target of two refs', ['--action', 'a', '--class', 'add-ticket', '--target', 'kit-1,kit-2', '--p', '1', '--undoable', 'yes'], /--target names one ref, with no comma or space/],
    ['a target with a space', ['--action', 'a', '--class', 'add-ticket', '--target', 'kit-1 kit-2', '--p', '1', '--undoable', 'yes'], /--target names one ref, with no comma or space/],
    ['no --target', ['--action', 'a', '--class', 'add-ticket', '--p', '1', '--undoable', 'yes'], /signal judge needs --target/],
    ['p over 1', ['--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '1.5', '--undoable', 'yes'], /--p is how sure/],
    ['undoable maybe', ['--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'maybe'], /--undoable yes\|no/],
    ['an unknown class', ['--action', 'a', '--class', 'made-up', '--target', 'x', '--p', '1', '--undoable', 'yes'], /--class made-up: no class/],
    ['a blank p', ['--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '', '--undoable', 'yes'], /--p is how sure you are/],
    ['a p of spaces', ['--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', ' ', '--undoable', 'yes'], /--p is how sure you are/],
    ['none with no reason', ['--action', 'a', '--class', 'none', '--target', 'x', '--p', '1', '--undoable', 'yes'], /--class none: say why/],
  ]) refused(W.run(['signal', 'judge', 'fresh', ...args]), re, what);
  refused(W.run(['signal', 'judge', 'fresh', 'more', '--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'yes']), /usage: signal judge/, 'two keys');
  refused(W.run(['signal', 'judge', 'no-such-key', '--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'yes']), /no signal goes by that key/, 'an unknown key');
  refused(F.run(F.old, ['signal', 'judge', 'fresh', '--action', 'a', '--class', 'add-ticket', '--target', 'x', '--p', '1', '--undoable', 'yes'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-101-x', DEVTEAM_RUN: path.join(F.old, '.runs', 'j1') }), /the supervisor does this/, 'a worker');
  assert.equal(W.lines().length, before, 'nothing written by a refusal');
});

test('salience J2: one case per row of the routing table', () => {
  const W = world('j2');
  const route = (key, o, item = {}) => { W.ask(key, item); return W.judge(key, o).route; };
  // the owner's: every class neither on the ladder nor the supervisor's own asks, at p 1 and undoable
  assert.ok(OWNER_KEPT.length >= 20 && OWNER_KEPT.includes('one-way-door') && OWNER_KEPT.includes('governance-edit') && OWNER_KEPT.includes('owner-setting'), OWNER_KEPT.join(' '));
  const owners = Object.fromEntries(OWNER_KEPT.map((c) => [c, route(`own:${c}`, { class: c, p: '1' }, { urgency: 3 })]));
  assert.deepEqual(owners, Object.fromEntries(OWNER_KEPT.map((c) => [c, 'ask'])), 'the owner keeps these');
  // owner_only wins over every other list a project's constitution names the class in
  const both = {
    'governance-edit': (t) => t.constitutional.push('governance-edit'),
    'gate-change': (t) => { t.classes['gate-change'] = { ceiling: 3, start: 3, about: 'x' }; },
    'one-way-door': (t) => { t.classes['one-way-door'] = { ceiling: 3, start: 2, about: 'x' }; },
    'add-ticket': (t) => t.owner_only.push('add-ticket'),
    'rung-three': (t) => t.owner_only.push('rung-three'),
    'rung-two': (t) => t.owner_only.push('rung-two'),
  };
  const kept = Object.fromEntries(Object.entries(both).map(([c, change]) => [c, withConstitution(change, () => route(`both:${c}`, { class: c, p: '1' }, { urgency: 3 }))]));
  assert.deepEqual(kept, Object.fromEntries(Object.keys(both).map((c) => [c, 'ask'])), 'owner-only and in another list');
  // and validate names such a class, where the kit's own table has none
  const warned = (change) => withConstitution(change, () => F.run(F.old, ['validate'], W.env)).out.split('\n').filter((l) => /is in owner_only and also/.test(l)).map((l) => l.replace(/^.*constitution\.md: /, '').replace(/, so it is the owner's.*$/, ''));
  assert.deepEqual([() => {}, both['governance-edit'], both['gate-change']].map(warned), [[], ['"governance-edit" is in owner_only and also in constitutional: owner_only wins'], ['"gate-change" is in owner_only and also in classes: owner_only wins']]);
  // a ladder class: rung 3 acts, rung 2 asks with a default by urgency, rung 1 or p under 0.7 asks
  assert.equal(route('r3', { class: 'rung-three', p: '0.7' }), 'act');
  assert.deepEqual([3, 2, 1].map((u) => route(`r2:${u}`, { class: 'rung-two' }, { urgency: u })), ['ask with a default, deadline 24h', 'ask with a default, deadline 24h', 'ask with a default, deadline 72h']);
  // an incident's fix may wait an hour; every other class waits what the settings say, or longer
  assert.equal(route('r2:incident', { class: 'incident-fix' }, { urgency: 3 }), 'ask with a default, deadline 1h');
  withSettings({ question_default_after_hours: 48 }, () => assert.deepEqual([3, 2, 1].map((u) => route(`r2:48:${u}`, { class: 'rung-two' }, { urgency: u })), ['ask with a default, deadline 48h', 'ask with a default, deadline 48h', 'ask with a default, deadline 72h'], 'a raised wait'));
  // the printed command, its question written and rated, is one ask takes, with the deadline routed
  W.ask('r2:run', { urgency: 1 });
  const typed = argsOf(W.judge('r2:run', { class: 'rung-two' }).out).map((x) => (x === '<…>' ? 'Should the form keep its one page?' : x));
  const asked = W.ok([...typed, '--stake', '1', '--urgency', '1']).match(/q-\d{8}-\d{9}-supervisor/)[0];
  const line72 = W.lines().find((l) => l.id === asked && l.op === 'new');
  assert.deepEqual([line72.class, line72.signals, line72.default, Math.round((Date.parse(line72.deadline) - Date.parse(line72.at)) / HOUR)], ['rung-two', ['r2:run'], 'fix the form', 72]);
  // ask: a deadline gives no default, and one under the settings' wait is an incident's alone
  const questions = () => W.lines().filter((l) => l.type === 'question').length;
  const had = questions();
  const D = (cls, ...f) => W.run(['ask', '--class', cls, '--question', 'Should the list keep its order?', '--recommendation', 'Keep it', '--stake', '1', '--urgency', '1', '--reasons', 'below-rung', ...f]);
  refused(D('rung-two', '--deadline', '24h'), /--deadline goes with --default/, 'a deadline with no default');
  refused(D('rung-two', '--default', 'Keep it', '--deadline', '23h'), /--deadline is for an incident-fix or production-remediation question when it is under question_default_after_hours \(24 h\)/, 'under the wait');
  withSettings({ question_default_after_hours: 48 }, () => refused(D('rung-two', '--default', 'Keep it', '--deadline', '24h'), /under question_default_after_hours \(48 h\)/, 'under a raised wait'));
  // a setting that is no number, or under 0, is read as the kit's 24 hours, by the route and by ask; a number in quotes is that number
  for (const [odd, h] of [['48h', 24], [null, 24], ['', 24], [true, 24], [-5, 24], ['48', 48]]) withSettings({ question_default_after_hours: odd }, () => {
    const what = `the setting ${JSON.stringify(odd)}`;
    assert.equal(route(`r2:odd:${JSON.stringify(odd)}`, { class: 'rung-two' }, { urgency: 3 }), `ask with a default, deadline ${h}h`, what);
    refused(D('rung-two', '--default', 'Keep it', '--deadline', '1h'), new RegExp(`under question_default_after_hours \\(${h} h\\)`), what);
  });
  assert.equal(questions(), had, 'no question written');
  W.ask('r2:agent', { urgency: 1 });
  W.note('supervisor', 'r2:agent', { urgency: 3 });
  W.note('kit-101-x', 'r2:agent', { urgency: 3 });
  assert.equal(W.judge('r2:agent', { class: 'rung-two' }).route, 'ask with a default, deadline 72h', "the supervisor's or a worker's urgency");
  W.ask('r2:relayed', { urgency: 1 });
  W.put('supervisor', 'observation', { source: 'owner', subject: 'app', kind: 'relayed-ask', detail: 'the owner asked again', source_key: 'r2:relayed', urgency: 3 }, NOW - MIN);
  assert.equal(W.judge('r2:relayed', { class: 'rung-two' }).route, 'ask with a default, deadline 72h', "a relayed line's urgency");
  assert.equal(route('r1', { class: 'rung-one', p: '1' }), 'ask');
  assert.equal(route('r3-unsure', { class: 'rung-three', p: '0.69' }), 'ask');
  assert.equal(route('r2-unsure', { class: 'rung-two', p: '0.69' }), 'ask', 'no default when unsure');
  // can't be undone: asks, on the ladder and off it, unless the owner's standing answer covers the class
  assert.equal(route('undo3', { class: 'rung-three', undoable: 'no' }), 'ask');
  assert.equal(route('undo-own', { class: 'add-ticket', undoable: 'no' }), 'ask');
  W.put('owner', 'knowledge', { kind: 'preference', status: 'accepted', scope: 'class:rung-three', text: 'Yes: go ahead on these' }, NOW - 3 * HOUR);
  W.ask('undo3-ruled');
  const ruled = W.judge('undo3-ruled', { class: 'rung-three', undoable: 'no', target: 'kit-77' });
  assert.equal(ruled.route, 'act');
  // the printed act says it can't be undone, and the act it writes does too; one that can says nothing
  const actId = W.ok(argsOf(ruled.out)).match(/a-\d{8}-\d{9}-supervisor/)[0];
  assert.equal(W.lines().find((l) => l.id === actId).reversible, false, 'the act can\'t be undone');
  W.ask('undo3-yes');
  assert.doesNotMatch(W.judge('undo3-yes', { class: 'rung-three' }).out, /--irreversible/);
  // a standing answer never covers production-remediation, as authorise has it: no default, a one-way door
  W.put('owner', 'knowledge', { kind: 'preference', status: 'accepted', scope: 'class:production-remediation', text: 'Yes: go ahead on these' }, NOW - 3 * HOUR);
  W.ask('undo-prod', { urgency: 3 });
  const prod = W.judge('undo-prod', { class: 'production-remediation', p: '1', undoable: 'no' });
  assert.equal(prod.route, 'ask', 'production, not to be undone');
  assert.match(prod.out, /--recommendation 'fix the form' --reasons 'one-way-door'$/);
  // ask takes no such question, so no command is printed for it
  for (const c of ['drain', 'stuck-work', 'goal-approval', 'browser-handover']) { W.ask(`none:${c}`); assert.doesNotMatch(W.judge(`none:${c}`, { class: c }).out, /next:/, c); }
  // the supervisor's own class: p 0.7 or more acts, under it waits, never the owner
  assert.equal(route('own-sure', { class: 'add-ticket', p: '0.7' }), 'act');
  assert.match(route('own-unsure', { class: 'add-ticket', p: '0.5' }), /^wait: p 0\.5 is under 0\.7$/);
  // no class fits: waits, with the reason
  W.ask('none');
  const none = W.judge('none', { class: 'none', reason: 'nothing to do yet' });
  assert.deepEqual([none.route, none.d.rationale], ['wait: no class fits: nothing to do yet', 'nothing to do yet']);
  // covered: an open question, a ticket not merged, or an act in react_hours names the key or an item
  W.ask('cov-q');
  W.ok(ASK('--signal', 'cov-q'));
  assert.match(W.judge('cov-q').route, /^covered by q-/);
  const tk = W.ask('cov-t');
  W.put('supervisor', 'ticket', { id: 'shop-101-from', title: 'x', feature: 'shop', component: 'web', kind: 'build', size: 'S', risk: 'normal', uncertainty: 'low', serves: ['SHOP-S1'], depends_on: [], touches: ['src/**'], done_when: ['the page works'], from: [tk] }, NOW - 10 * MIN);
  assert.equal(W.judge('cov-t').route, 'covered by shop-101-from');
  // any line of the key covers it, not only the day's strongest; a superseded ticket covers nothing
  W.ask('cov-second', {}, NOW - 2 * MIN);
  const second = W.ask('cov-second');
  const viaSecond = W.act({ signals: [second] }, NOW - 2 * HOUR);
  const first = W.ask('cov-first', {}, NOW - 2 * MIN);
  W.ask('cov-first');
  const viaFirst = W.act({ signals: [first] }, NOW - 2 * HOUR);
  assert.deepEqual([W.judge('cov-second').route, W.judge('cov-first').route], [`covered by ${viaSecond}`, `covered by ${viaFirst}`]);
  const old = W.ask('cov-old-ticket');
  const ticket = { title: 'x', feature: 'shop', component: 'web', kind: 'build', size: 'S', risk: 'normal', uncertainty: 'low', serves: ['SHOP-S1'], depends_on: [], touches: ['src/**'], done_when: ['the page works'] };
  W.put('supervisor', 'ticket', { id: 'shop-102-new', ...ticket }, NOW - 10 * MIN);
  W.put('supervisor', 'ticket', { id: 'shop-103-old', ...ticket, from: [old], superseded_by: 'shop-102-new' }, NOW - 10 * MIN);
  assert.equal(W.judge('cov-old-ticket').route, 'act', 'a superseded ticket covers nothing');
  W.ask('cov-a');
  const a = W.act({ signals: ['cov-a'] }, NOW - 2 * HOUR);
  assert.equal(W.judge('cov-a').route, `covered by ${a}`);
  // a record may name more than one signal: whichever of them the key is, it covers it
  W.ask('cov-named-first');
  W.ask('cov-named-second');
  const viaPair = W.act({ signals: ['cov-named-first', 'cov-named-second'] }, NOW - 2 * HOUR);
  assert.equal(W.judge('cov-named-first').route, `covered by ${viaPair}`, 'an act that names it first');
  assert.equal(W.judge('cov-named-second').route, `covered by ${viaPair}`, 'an act that names it second');
  W.ask('cov-ahead');
  const ahead = W.act({ signals: ['cov-ahead'] }, NOW + 2 * HOUR);
  assert.equal(W.judge('cov-ahead').route, `covered by ${ahead}`, 'an act dated ahead of the clock');
  W.ask('cov-old');
  W.act({ signals: ['cov-old'] }, NOW - 25 * HOUR);
  assert.equal(W.judge('cov-old').route, 'act', 'an act past react_hours covers nothing');
  // nor does a record that no longer stands: each key is judged as a class the owner keeps, so one that
  // covered it would close the owner's line with no ask (final-3b F1)
  const ownerKept = (key) => W.judge(key, { class: 'governance-edit', p: '1' }).route;
  const askedOn = (key, ...f) => { W.ask(key); return W.ok(ASK('--signal', key, '--new-because', 'asked again', ...f)).match(/q-\d{8}-\d{9}-supervisor/)[0]; };
  W.ok(['withdraw', askedOn('cov-withdrawn'), '--reason', 'moot']);
  assert.equal(ownerKept('cov-withdrawn'), 'ask', 'a withdrawn question covers nothing');
  F.ok(F.old, ['answer', askedOn('cov-answered'), 'Keep one page'], { DEVTEAM_RUN: W.env.DEVTEAM_RUN });
  assert.equal(ownerKept('cov-answered'), 'ask', 'an answered question covers nothing');
  W.put('supervisor', 'question', { op: 'set', id: askedOn('cov-defaulted', '--class', 'rung-two', '--default', 'Keep one page', '--deadline', '24h', '--reasons', 'below-rung'), status: 'defaulted' }, Date.now());
  assert.equal(ownerKept('cov-defaulted'), 'ask', 'a question closed by its default covers nothing');
  const mergedLine = W.ask('cov-merged');
  W.put('supervisor', 'ticket', { id: 'shop-104-merged', ...ticket, from: [mergedLine] }, NOW - 10 * MIN);
  F.g(['commit', '-q', '--allow-empty', '-m', 'shop-104-merged: the form'], F.old);
  F.g(['push', '-q', 'origin', 'main'], F.old);
  assert.equal(ownerKept('cov-merged'), 'ask', 'a merged ticket covers nothing');
  const elsewhereLine = W.ask('cov-elsewhere');
  W.put('supervisor', 'ticket', { id: 'shop-105-elsewhere', ...ticket, from: [elsewhereLine], done_elsewhere: { commit: F.g(['rev-parse', 'origin/main'], F.old), pr: null, why: 'another ticket did it', landed_at: iso(NOW - 10 * MIN) } }, NOW - 10 * MIN);
  assert.equal(ownerKept('cov-elsewhere'), 'ask', 'a ticket done elsewhere covers nothing');
  W.ask('cov-corrected');
  const wrong = W.act({ signals: ['cov-corrected'] }, NOW - 2 * HOUR);
  F.ok(F.old, ['correct', wrong, '--reason', 'not this'], { DEVTEAM_RUN: W.env.DEVTEAM_RUN });
  assert.equal(ownerKept('cov-corrected'), 'ask', 'a corrected act covers nothing');
  W.ask('cov-retro');
  W.ok(['correct', W.act({ signals: ['cov-retro'] }, NOW - 2 * HOUR), '--retro', '--reason', 'done in haste']);
  assert.equal(ownerKept('cov-retro'), 'ask', 'an act the supervisor corrected covers nothing');
  // a key owed an answer again after an act answered it: that act, from before, covers nothing (final-2b
  // F1), so an owner's line or a production alert that came back is routed by its class. The first
  // line is on the day before (30 hours back, under a react_hours of 48), so the new one has a slot of
  // its own and S rises 0.2 over what the act answered
  const owed = (key) => JSON.parse(W.ok(['signals', '--json', '--all'])).signals.find((x) => x.key === key)?.latch.answer;
  const reowed = (key, first, again, o) => {
    first(NOW - 30 * HOUR);
    const was = W.act({ signals: [key] }, NOW - 29 * HOUR);
    again(NOW - MIN);
    assert.deepEqual([owed(key).owed, owed(key).answered_by], [true, was], `${key} is owed again after ${was}`);
    return throttle({ react_hours: 48 }, () => W.judge(key, o).route);
  };
  assert.equal(reowed('cov-reowned', (t) => W.ask('cov-reowned', {}, t), (t) => W.ask('cov-reowned', {}, t), { class: 'governance-edit', p: '1' }), 'ask', "an owner's line again");
  const alarm = (key) => (t) => W.sensor(key, t, { stake: 3, urgency: 3 });
  W.sensor('cov-down-fresh', NOW - MIN, { stake: 3, urgency: 3 });
  const fresh = W.judge('cov-down-fresh', { class: 'production-remediation', p: '1' }).route;
  assert.doesNotMatch(fresh, /^covered/);
  assert.equal(reowed('cov-down-again', alarm('cov-down-again'), alarm('cov-down-again'), { class: 'production-remediation', p: '1' }), fresh, 'a production alert again');
  // nor does an act after the answer but before the key was owed again
  W.ask('cov-between', {}, NOW - 30 * HOUR);
  W.act({ signals: ['cov-between'] }, NOW - 29 * HOUR);
  W.act({ signals: ['cov-between'] }, NOW - 28 * HOUR);
  W.ask('cov-between', {}, NOW - MIN);
  assert.equal(owed('cov-between').owed, true);
  assert.equal(throttle({ react_hours: 48 }, () => W.judge('cov-between', { class: 'governance-edit', p: '1' }).route), 'ask', 'an act between the answer and the line that came back');
  // nor when a weak line came before that act: it makes nothing owed, so the act still answered nothing
  W.ask('cov-noted', {}, NOW - 30 * HOUR);
  W.act({ signals: ['cov-noted'] }, NOW - 29 * HOUR);
  W.note('kit-101-x', 'cov-noted', {}, NOW - 28.5 * HOUR);
  W.act({ signals: ['cov-noted'] }, NOW - 28 * HOUR);
  W.ask('cov-noted', {}, NOW - MIN);
  assert.equal(owed('cov-noted').owed, true);
  assert.equal(throttle({ react_hours: 48 }, () => W.judge('cov-noted', { class: 'governance-edit', p: '1' }).route), 'ask', 'an act after a weak line, before the line that came back');
  // an act since it was owed again still covers it
  W.ask('cov-reacted', {}, NOW - 30 * HOUR);
  W.act({ signals: ['cov-reacted'] }, NOW - 29 * HOUR);
  W.ask('cov-reacted', {}, NOW - 2 * MIN);
  const since = W.act({ signals: ['cov-reacted'] }, NOW - MIN);
  assert.equal(throttle({ react_hours: 48 }, () => W.judge('cov-reacted').route), `covered by ${since}`, 'an act after it was owed again');
  // owed nothing now, an explanation having answered it since, the row stands as designed: an act in react_hours covers
  W.ask('cov-explained', {}, NOW - 30 * HOUR);
  const before = W.act({ signals: ['cov-explained'] }, NOW - 29 * HOUR);
  W.ask('cov-explained', {}, NOW - 2 * MIN);
  W.ok(['signal', 'explain', 'cov-explained', '--no-action', 'nothing to do yet']);
  assert.equal(owed('cov-explained').owed, false, 'answered by the explanation');
  assert.equal(throttle({ react_hours: 48 }, () => W.judge('cov-explained').route), `covered by ${before}`, 'owed nothing now');
  // explained but still owed an answer, the act from before covers nothing: it is the answer that is read
  W.ask('cov-explained-owed', {}, NOW - 30 * HOUR);
  W.act({ signals: ['cov-explained-owed'] }, NOW - 29 * HOUR);
  W.ask('cov-explained-owed', {}, NOW - 2 * MIN);
  W.ok(['signal', 'explain', 'cov-explained-owed', '--reason', 'the form came back']);
  assert.equal(owed('cov-explained-owed').owed, true, 'the explanation answers nothing');
  assert.equal(throttle({ react_hours: 48 }, () => ownerKept('cov-explained-owed')), 'ask', 'explained, and still owed an answer');
});

test('salience J3: act and ask naming a signal are refused past each limit, naming it; an act on a judged target names its signal', () => {
  // acts_per_window: three in the last 15 minutes hold the fourth; three 20 minutes ago don't
  let W = world('j3-window');
  W.ask('w');
  for (let i = 0; i < 3; i++) W.act({ signals: ['w'], refs: [`x-${i}`] }, NOW - 5 * MIN);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-1', '--signal', 'w')), /act refused by the throttle[\s\S]*acts_per_window: 3 acts naming a signal in the last 15 minutes, and the limit is 3/, 'the window'));
  throttle({}, () => W.ok(act('design-detail', 'kit-1'))); // an act naming no signal isn't held
  W = world('j3-window-past');
  W.ask('w');
  for (let i = 0; i < 3; i++) W.act({ signals: ['w'], refs: [`x-${i}`] }, NOW - 20 * MIN);
  throttle({}, () => W.ok(act('design-detail', 'kit-1', '--signal', 'w')));
  // the window is the setting's: at 30 minutes they do
  throttle({ window_minutes: 30 }, () => refused(W.run(act('design-detail', 'kit-2', '--signal', 'w')), /acts_per_window: 4 acts naming a signal in the last 30 minutes/, 'a window of 30 minutes'));
  // nor does an act naming no signal count, toward the window or the class's day
  W = world('j3-unsignalled');
  W.ask('w');
  for (let i = 0; i < 3; i++) W.act({ refs: [`x-${i}`] }, NOW - 5 * MIN);
  throttle({ acts_per_class_day: 3 }, () => W.ok(act('design-detail', 'kit-1', '--signal', 'w')));
  // each limit lets go once its time has passed: the act, the question and the hold 25 hours back
  W = world('j3-past');
  W.ask('p', {}, NOW - 26 * HOUR);
  W.act({ signals: ['p'], refs: ['kit-9'] }, NOW - 25 * HOUR);
  throttle({ acts_per_class_day: 1 }, () => W.ok(act('design-detail', 'kit-1', '--signal', 'p')));
  throttle({}, () => W.ok(act('design-detail', 'kit-9', '--signal', 'p')));
  W = world('j3-react-setting');
  W.ask('p', {}, NOW - 4 * HOUR);
  W.act({ signals: ['p'], refs: ['kit-9'] }, NOW - 3 * HOUR);
  throttle({ react_hours: 2 }, () => W.ok(act('design-detail', 'kit-9', '--signal', 'p'))); // the setting's hours, not always 24
  W = world('j3-questions-past');
  W.ask('p');
  const { id: _id, at: _at, by: _by, ...asked } = (world('j3-questions-line').ask('other'), world('j3-questions-line').ok(ASK('--signal', 'other')), world('j3-questions-line').lines().find((l) => l.type === 'question'));
  W.put('supervisor', 'question', { ...asked, signals: ['p'] }, NOW - 25 * HOUR);
  throttle({ questions_per_day: 1 }, () => {
    W.ok(ASK('--new-because', 'asked again')); // nor does a question naming no signal count
    W.ok(ASK('--signal', 'p', '--new-because', 'asked again'));
  });
  // acts_per_class_day: two of the class in the last 24 hours hold a third of it, not another class
  W = world('j3-class');
  W.ask('c');
  for (let i = 0; i < 2; i++) W.act({ signals: ['c'], refs: [`x-${i}`] }, NOW - 2 * HOUR);
  throttle({ acts_per_class_day: 2 }, () => {
    refused(W.run(act('design-detail', 'kit-1', '--signal', 'c')), /acts_per_class_day: 2 design-detail acts naming a signal in the last 24 hours, and the limit is 2/, 'the class day');
    W.ok(act('other-detail', 'kit-1', '--signal', 'c'));
  });
  // react_hours: one act per target, unless the key's S rose 0.2 since that act
  W = world('j3-target');
  W.ask('flat', {}, NOW - 3 * HOUR);
  W.act({ signals: ['flat'], refs: ['kit-9'] }, NOW - 2 * HOUR);
  W.note('kit-101-x', 'rise', {}, NOW - 3 * HOUR);
  // newer than the act on kit-9, so the newest on either ref is this one
  W.act({ signals: ['rise'], refs: ['kit-8'] }, NOW - 90 * MIN);
  // and one held on kit-10, newer than both
  W.act({ signals: ['flat'], refs: ['kit-10'] }, NOW - 30 * MIN);
  W.ask('rise', {}, NOW - HOUR);
  // the owner's note at 0.53 and an act on it 2 hours back: the supervisor's own line would lift it 0.24
  W.note('owner', 'pump', {}, NOW - 3 * HOUR);
  W.act({ signals: ['pump'], refs: ['kit-11'] }, NOW - 2 * HOUR);
  // S high on the supervisor's line before the act: a sensor's line then lifts the outside S 0.21, the whole only 0.11
  W.note('owner', 'full', {}, NOW - 3 * HOUR);
  W.note('supervisor', 'full', { clarity: 1, stake: 3, urgency: 3 }, NOW - 3 * HOUR);
  W.act({ signals: ['full'], refs: ['kit-12'] }, NOW - 2 * HOUR);
  W.sensor('full', NOW - MIN, { clarity: 0.5, stake: 3, urgency: 3 });
  throttle({}, () => {
    refused(W.run(act('design-detail', 'kit-9', '--signal', 'flat')), /react_hours: a-\S+ acted on "kit-9" 12\d minutes ago; one act per target per 24 hours, unless its signal's S rises 0\.2 on a line the supervisor didn't write/, 'the target');
    // the supervisor's own line lifting the shared key past 0.2 lifts nothing
    W.note('supervisor', 'pump', { clarity: 1, stake: 3, urgency: 3 });
    refused(W.run(act('design-detail', 'kit-11', '--signal', 'pump')), /react_hours: a-\S+ acted on "kit-11"/, "the supervisor's own rise");
    // nor with a sensor's faint line beside it
    W.sensor('pump', NOW - MIN, { severity: 1, clarity: 0.1 });
    refused(W.run(act('design-detail', 'kit-11', '--signal', 'pump')), /react_hours: a-\S+ acted on "kit-11"/, "the supervisor's rise beside a faint line");
    refused(W.run(act('design-detail', 'kit-12', '--signal', 'full')), /react_hours: a-\S+ acted on "kit-12"/, 'a rise of the outside lines alone');
    // nor does a ref hidden in a space-separated list
    refused(W.run(act('design-detail', 'kit-4 kit-9', '--signal', 'flat')), /react_hours: a-\S+ acted on "kit-9"/, 'refs in one space-separated word');
    // a risen key the act on kit-9 never named lifts nothing
    refused(W.run(act('design-detail', 'kit-9', '--signal', 'flat', '--signal', 'rise')), /react_hours: a-\S+ acted on "kit-9" 12\d minutes ago/, 'a risen key the first act never named');
    // nor does a newer act on a second ref, its key risen, hide the hold on the first
    refused(W.run(act('design-detail', 'kit-9,kit-8', '--signal', 'flat', '--signal', 'rise')), /react_hours: a-\S+ acted on "kit-9"/, 'a hold beside a second ref');
    refused(W.run(act('design-detail', 'kit-8,kit-10', '--signal', 'flat', '--signal', 'rise')), /react_hours: a-\S+ acted on "kit-10"/, 'a newer hold beside an older ref');
    W.ok(act('design-detail', 'kit-7', '--signal', 'flat'));
    W.ok(act('design-detail', 'kit-8', '--signal', 'rise'));
  });
  // a sensor's or a check's strong line since the act lifts the hold, as the owner's does
  for (const by of ['sensor', 'check']) {
    W = world(`j3-${by}`);
    W.note('owner', 'up', {}, NOW - 3 * HOUR);
    W.act({ signals: ['up'], refs: ['kit-13'] }, NOW - 2 * HOUR);
    if (by === 'sensor') W.sensor('up', NOW - MIN, { clarity: 1, stake: 3, urgency: 3 });
    else W.check('up');
    throttle({}, () => W.ok(act('design-detail', 'kit-13', '--signal', 'up')));
  }
  // lines dated ahead of the clock count toward every limit: a wrong clock can only refuse
  W = world('j3-ahead');
  W.ask('a');
  for (let i = 0; i < 3; i++) W.act({ signals: ['a'], refs: [`x-${i}`] }, NOW + 2 * HOUR);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-1', '--signal', 'a')), /acts_per_window: 3 acts/, 'the window, ahead'));
  throttle({ acts_per_window: 10, acts_per_class_day: 3 }, () => refused(W.run(act('design-detail', 'kit-1', '--signal', 'a')), /acts_per_class_day: 3 design-detail acts/, 'the class day, ahead'));
  // the act far enough ahead that its signal would have faded by then: the hold is read as of now
  W = world('j3-ahead-target');
  W.ask('a');
  W.act({ signals: ['a'], refs: ['kit-9'] }, NOW + 60 * 24 * HOUR);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-9', '--signal', 'a')), /react_hours: a-\S+ acted on "kit-9" \d+ minutes ahead of the clock/, 'the target, ahead'));
  W = world('j3-ahead-judged');
  W.ask('a');
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'judged a: fix it; act', authority: 'constitution', reversible: true, confidence: 0.9, signals: ['a'], judgment: { action: 'fix it', class: 'rung-three', target: 'kit-9', undoable: true, route: 'act', s: 0.67, inputs: [] } }, NOW + 2 * HOUR);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-9')), /judged: d-\S+ judged "a" for "kit-9" \d+ minutes ahead of the clock/, 'the judged target, ahead'));
  // one supervisor line ahead, and the log stamps the questions after it ahead too
  W = world('j3-ahead-questions');
  W.ask('a');
  W.note('supervisor', 'other', {}, NOW + 2 * HOUR);
  throttle({ questions_per_day: 1 }, () => {
    const q = W.ok(ASK('--signal', 'a')).match(/q-\d{8}-\d{9}-supervisor/)[0];
    assert.ok(Date.parse(W.lines().find((l) => l.id === q && l.op === 'new').at) > NOW + HOUR, 'the question is dated ahead');
    refused(W.run(ASK('--signal', 'a', '--new-because', 'asked again')), /questions_per_day: 1 questions/, 'the questions, ahead');
  });
  // hand-written lines no reader can use hold nothing and stop nothing
  W = world('j3-odd');
  W.ask('odd');
  W.act({ signals: ['odd'], refs: 'kit-14' }, NOW - 2 * HOUR);
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'by hand', authority: 'constitution', reversible: true, judgment: { target: 'kit-14' } }, NOW - HOUR);
  throttle({}, () => W.ok(act('design-detail', 'kit-14', '--signal', 'odd')));
  // one naming an observation holds for its key, and the flag it prints is quoted for a shell
  const hostile = 'odd:$(touch PWNED)';
  const byId = W.ask(hostile);
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'by hand', authority: 'constitution', reversible: true, signals: [byId], judgment: { target: 'kit-15' } }, NOW - HOUR);
  throttle({}, () => {
    refused(W.run(act('design-detail', 'kit-15')), /judged: [^\n]* names the signal: --signal 'odd:\$\(touch PWNED\)'/, 'the flag as a shell takes it');
    W.ok(act('design-detail', 'kit-15', '--signal', hostile));
  });
  // a key with a control character is never printed as a flag
  const ctl = W.ask('odd:\x15touch PWNED\r');
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'by hand', authority: 'constitution', reversible: true, signals: [ctl], judgment: { target: 'kit-16' } }, NOW - HOUR);
  throttle({}, () => {
    const r = W.run(act('design-detail', 'kit-16'));
    refused(r, new RegExp(`judged: [^\\n]* names the signal: --signal '${ctl}'`), 'a key with a control character, by its o- id');
    assert.doesNotMatch(r.err, /[\x00-\x09\x0b-\x1f\x7f-\x9f]/, 'none printed raw');
    W.ok(act('design-detail', 'kit-16', '--signal', ctl));
  });
  // as is a key spelt like an id, which --signal would look up
  const like = W.ask('o-odd');
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'by hand', authority: 'constitution', reversible: true, signals: ['o-odd'], judgment: { target: 'kit-17' } }, NOW - HOUR);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-17')), new RegExp(`names the signal: --signal '${like}'`), 'a key spelt like an id'));
  // questions_per_day: one naming a signal holds the next; one naming none is not counted
  W = world('j3-questions');
  W.ask('q');
  throttle({ questions_per_day: 1 }, () => {
    W.ok(ASK('--signal', 'q'));
    refused(W.run(ASK('--signal', 'q', '--new-because', 'asked again')), /ask refused by the throttle[\s\S]*questions_per_day: 1 questions naming a signal in the last 24 hours, and the limit is 1/, 'the questions');
    W.ok(ASK('--new-because', 'asked again'));
  });
  // a judged target: an act on it within react_hours names the judged key or an item of it
  W = world('j3-judged');
  const item = W.ask('j');
  W.ask('other');
  W.judge('j', { target: 'kit-9' });
  throttle({}, () => {
    refused(W.run(act('design-detail', 'kit-9')), /judged: d-\S+ judged "j" for "kit-9" \d+ minutes ago; an act on that target within react_hours \(24 h\) names the signal: --signal 'j'/, 'no --signal');
    refused(W.run(act('design-detail', 'kit-9', '--signal', 'other')), /judged: d-\S+ judged "j"/, 'another signal');
    refused(W.run(act('design-detail', ' KIT-9')), /judged: d-\S+ judged "j"/, 'the target spelt another way');
    W.ok(act('design-detail', 'kit-6'));
    W.ok(act('design-detail', 'kit-9', '--signal', item));
  });
  // departure 12: a ticket's gated steps and session recovery are held by neither the judged rule nor
  // react_hours; every other class of the constitution's tables and the kit's own is, by both. Each act
  // carries out a decision, so it reaches the throttle whatever its class, and breaks both rules: its
  // target was judged by "g" and acted on 2 hours back, and it names "h"
  const GATED = ['approve-spec', 'approve-plan', 'approve-design-change', 'contract-ruling', 'merge-word', 'recovery'];
  const E = world('j3-gated'), T = 'shop-101-gated';
  for (const k of ['g', 'g2', 'h']) E.ask(k, {}, NOW - 3 * HOUR);
  E.put('supervisor', 'ticket', { id: T, title: 'x', feature: 'shop', component: 'web', kind: 'build', size: 'S', risk: 'normal', uncertainty: 'low', serves: ['SHOP-S1'], depends_on: [], touches: ['src/**'], done_when: ['the page works'] }, NOW - 3 * HOUR);
  // its drafts, committed on its branch: an approval reads them before the throttle is asked
  const git = (args, o = {}) => execFileSync('git', args, { cwd: F.old, encoding: 'utf8', ...o }).trim();
  const index = { env: { ...process.env, GIT_INDEX_FILE: path.join(F.old, '.runs', 'j3-index') } };
  for (const d of ['spec', 'plan']) git(['update-index', '--add', '--cacheinfo', `100644,${git(['hash-object', '-w', '--stdin'], { input: '# x\n\n## TL;DR\n\n- one page\n' })},docs/devteam/project/tickets/${T}/${d}.md`], index);
  git(['update-ref', `refs/heads/ticket/${T}`, git(['commit-tree', git(['write-tree'], index), '-m', 'x'])]);
  // (goal-readiness takes one goal, nothing else)
  const goal = E.put('supervisor', 'goal', { title: 'Faster imports', status: 'draft' }, NOW - 3 * HOUR);
  E.judge('g', { target: T });
  E.judge('g2', { target: goal });
  E.act({ signals: ['h'], refs: [T, goal] }, NOW - 2 * HOUR);
  const said = (cls) => {
    const d = E.put('supervisor', 'decision', { class: cls, what: 'x', refs: [cls === 'goal-readiness' ? goal : T], options: [], confidence: 0.9, reversible: true, authority: 'constitution' }, NOW - MIN);
    const r = E.run(['act', '--decision', d, '--signal', 'h', ...(/^approve-(spec|plan)$/.test(cls) ? ['--no-selfcheck', 'a test ticket no worker checked'] : []), '--', 'did it']);
    return r.status === 0 ? 'done' : [...r.err.matchAll(/^ {2}- ([a-z_]+): /gm)].map((m) => m[1]).join(' and ') || r.err.replace(/^devteam: /, '').slice(0, 27);
  };
  const every = [...new Set([...Object.keys(block.classes), ...block.constitutional, ...block.owner_only, ...KIT_ACTS, ...OWNER_KEPT])];
  // (act takes neither of these at all: remediate writes the first, counted and never refused; drain is retired)
  const OWN = { 'production-remediation': 'a remediation is run by rem', drain: 'act --class drain: class dr' };
  // the fixture's table gives the supervisor each of them for this walk, so only the class's name tells them apart
  const all = (c) => Object.assign(c, { classes: {}, constitutional: every, owner_only: [], owner_rules: [] });
  withConstitution(all, () => throttle({ acts_per_window: 10 }, () => assert.deepEqual(Object.fromEntries(every.map((c) => [c, said(c)])), Object.fromEntries(every.map((c) => [c, GATED.includes(c) ? 'done' : OWN[c] ?? 'judged and react_hours'])), 'class by class')));
  // nor does an act of the six hold a target for another class, or stand in for the act that does: one naming
  // "late" an hour back neither hides the hold "early" placed (late has risen since, which would lift its own)
  // nor takes away the lift early's own rise gives
  const six = (name, signal) => {
    const N = world(name);
    N.note('kit-101-x', 'early', {}, NOW - 4 * HOUR);
    const first = N.act({ signals: ['early'], refs: ['kit-9'] }, NOW - 3 * HOUR);
    if (signal === 'early') N.sensor('early', NOW - 2 * HOUR);
    N.act({ class: 'recovery', signals: [signal], refs: ['kit-9'] }, NOW - HOUR);
    if (signal === 'late') N.sensor('late', NOW - MIN);
    return { ...N.run(act('design-detail', 'kit-9', '--signal', signal)), first };
  };
  throttle({}, () => {
    const hides = six('j3-six-hides', 'late');
    refused(hides, new RegExp(`react_hours: ${hides.first} acted on "kit-9"`), 'the hold behind one of the six');
    assert.equal(six('j3-six-holds', 'early').status, 0, "the first act's own signal rose since");
  });
  // the window still counts and holds them
  throttle({ acts_per_window: 1 }, () => assert.match(said('recovery'), /^acts_per_window$/, 'the window holds recovery'));
  // and so does the class's day, each of the six having its one act from the walk above
  throttle({ acts_per_window: 10, acts_per_class_day: 1 }, () => assert.deepEqual(GATED.map(said), GATED.map(() => 'acts_per_class_day'), 'the day holds each of the six'));
  // the supervisor's own retro correction of the judgment lifts nothing; the owner's does
  const held = W.judge('other', { target: 'kit-3' }).id;
  W.ok(['correct', held, '--retro', '--reason', 'judged in haste']);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-3')), /judged: d-\S+ judged "other" for "kit-3"/, "the supervisor's own correction"));
  F.ok(F.old, ['correct', held, '--reason', 'not this'], { DEVTEAM_RUN: W.env.DEVTEAM_RUN });
  throttle({}, () => W.ok(act('design-detail', 'kit-3')));
  // nor do the owner's words the supervisor recorded from chat
  W.ask('chat');
  const chat = W.judge('chat', { target: 'kit-2' }).id;
  W.ok(['correct', chat, '--from-chat', '--said', 'drop that one']);
  throttle({}, () => refused(W.run(act('design-detail', 'kit-2')), /judged: d-\S+ judged "chat" for "kit-2"/, 'a correction recorded from chat'));
  // a judgment older than react_hours holds its target no longer
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'judged j: fix it; act', authority: 'constitution', reversible: true, confidence: 0.9, signals: ['j'], judgment: { action: 'fix it', class: 'rung-three', target: 'kit-4', undoable: true, route: 'act', s: 0.67, inputs: [item] } }, NOW - 25 * HOUR);
  throttle({}, () => W.ok(act('design-detail', 'kit-4')));
});

test('salience J4: a key is judged again only once S rises 0.1; a judgment grants nothing; tick_minutes moves no window', () => {
  const W = world('j4');
  W.ask('again');
  const first = W.judge('again');
  refused(W.run(['signal', 'judge', 'again', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"again" was judged at 0\.67 \(d-\S+\); it is judged again once its S rises 0\.1, to 0\.77 \(it is 0\.67\)/, 'no rise');
  // the supervisor's own correction of the judgment doesn't free the key from the rise; the owner's does
  W.ok(['correct', first.id, '--retro', '--reason', 'judged in haste']);
  refused(W.run(['signal', 'judge', 'again', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"again" was judged at 0\.67/, "after the supervisor's own correction");
  W.ok(['correct', first.id, '--from-chat', '--said', 'judge that again']);
  refused(W.run(['signal', 'judge', 'again', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"again" was judged at 0\.67/, 'after a correction recorded from chat');
  // a signal-judgment decide writes carries no S, and frees nothing
  W.ok(['decide', '--class', 'signal-judgment', '--signal', 'again', '--', 'judged again by hand']);
  refused(W.run(['signal', 'judge', 'again', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"again" was judged at 0\.67/, 'after a decide with no S');
  W.ask('owner-undo');
  const undone = W.judge('owner-undo').id;
  F.ok(F.old, ['correct', undone, '--reason', 'not this'], { DEVTEAM_RUN: W.env.DEVTEAM_RUN });
  assert.notEqual(W.judge('owner-undo').id, undone, "judged again after the owner's correction");
  W.ask('lift');
  W.judge('lift');
  W.note('supervisor', 'lift', { clarity: 1, stake: 3, urgency: 3 });
  refused(W.run(['signal', 'judge', 'lift', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"lift" was judged at 0\.67 \(d-\S+\); its S rose to 0\.8\d, but not by 0\.1 on the owner's, sensors' and checks' lines alone/, "the supervisor's own rise");
  W.sensor('lift', Date.now(), { severity: 1, clarity: 0.1 });
  refused(W.run(['signal', 'judge', 'lift', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /but not by 0\.1 on the owner's, sensors' and checks' lines alone/, "the supervisor's rise beside a faint line");
  // the outside lines up 0.15 and the whole only 0.07: S itself has to rise 0.1
  W.ask('full');
  W.note('supervisor', 'full', { clarity: 1, stake: 3, urgency: 3 });
  W.judge('full');
  W.sensor('full', Date.now(), { clarity: 0.5, stake: 3, urgency: 3 });
  refused(W.run(['signal', 'judge', 'full', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"full" was judged at 0\.83 \(d-\S+\); it is judged again once its S rises 0\.1/, 'a rise of the outside lines alone');
  // a sensor's line after the judgment (written when it is, a moment past NOW) lifts it 0.12
  W.sensor('again', Date.now());
  assert.notEqual(W.judge('again').id, first.id, 'judged again after a rise of 0.1');
  W.ask('checked');
  const before = W.judge('checked').id;
  W.check('checked', Date.now());
  assert.notEqual(W.judge('checked').id, before, "judged again after a check's line");
  // a judgment dated so far ahead that its signal would have faded by then frees nothing
  W.ask('ahead');
  W.put('supervisor', 'decision', { class: 'signal-judgment', what: 'judged ahead: fix it; act', authority: 'constitution', reversible: true, confidence: 0.9, signals: ['ahead'], judgment: { action: 'fix it', class: 'rung-three', target: 'kit-9', undoable: true, route: 'act', s: 0.67, inputs: [] } }, NOW + 60 * 24 * HOUR);
  W.note('supervisor', 'ahead', { clarity: 1, stake: 3, urgency: 3 });
  refused(W.run(['signal', 'judge', 'ahead', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"ahead" was judged at 0\.67 [^\n]*but not by 0\.1 on the owner's, sensors' and checks' lines alone/, 'a judgment dated ahead');
  // a key under the act bar is not judged
  W.note('kit-101-x', 'weak');
  refused(W.run(['signal', 'judge', 'weak', '--action', 'a', '--class', 'rung-three', '--target', 'kit-9', '--p', '1', '--undoable', 'yes']), /"weak" is at 0\.15, under the act bar \(0\.45\)/, 'under the bar');
  // the judgment grants nothing: the act it routes still runs the ladder
  W.ask('grant');
  const j = W.judge('grant', { class: 'rung-one', target: 'kit-5' });
  assert.equal(j.route, 'ask');
  const r = W.run(act('rung-one', 'kit-5', '--signal', 'grant'));
  assert.equal(r.status, 3, `below rung 3 without an answer: ${r.err}`);
  assert.match(r.err, /rung-one is on rung 1 \(ask\); ask first/);
  refused(W.run(act('rung-one', 'kit-5', '--signal', 'grant', '--approved', j.id)), /is not an answered question/, 'a judgment is no approval');
  // tick_minutes is not the window: three acts 5 minutes ago hold the fourth at any tick, 20 minutes ago never
  const V = world('j4-tick');
  V.ask('t');
  for (let i = 0; i < 3; i++) V.act({ signals: ['t'], refs: [`x-${i}`] }, NOW - 5 * MIN);
  for (const tick of [1, 60]) withSettings({ tick_minutes: tick, salience: { throttle: THROTTLE } }, () => refused(V.run(act('design-detail', 'kit-1', '--signal', 't')), /acts_per_window/, `tick_minutes ${tick}`));
  const U = world('j4-tick-past');
  U.ask('t');
  for (let i = 0; i < 3; i++) U.act({ signals: ['t'], refs: [`x-${i}`] }, NOW - 20 * MIN);
  for (const tick of [1, 60]) withSettings({ tick_minutes: tick, salience: { throttle: THROTTLE } }, () => U.ok(act('design-detail', `kit-${tick}`, '--signal', 't')));
});

test('salience J5: help lists signal judge with its flags; CLASS_WORDS names signal-judgment, so the dashboard says it in words', () => {
  const help = F.ok(F.old, ['help']);
  assert.match(help, /^ {2}signal judge <key\|o-id> --action "…" --class <class\|none> --target <ref> --p <0\.\.1> --undoable yes\|no \[--reason "…"\] {3}\S/m);
  assert.match(SRC, /\n {2}'signal-judgment': '[^'\n]+',\n/, 'a CLASS_WORDS row');
  const words = JSON.parse(F.ok(F.old, ['dashboard-data'])).class_words;
  assert.equal(words['signal-judgment'], 'Judging what a strong signal calls for');
});

// an act that named a key while nothing was owed on it answers what was there then, not what crosses later
// (kit-1742): a line of the owner's, a sensor's or a check's that then crosses the act bar is owed an answer,
// and its key is routed by the judgment's class.
// Each weak line is under both bars, so nothing was ever owed; every time is inside react_hours
test('salience J6: an act on a key owed nothing covers no later crossing, for an owner, a sensor and a finding key', () => {
  const W = world('j6');
  const weak = { severity: 2, clarity: 0.8, stake: 2, urgency: 1 };
  const loud = { stake: 3, urgency: 3 };
  const keys = {
    'uncov-owner': { line: (o, t) => W.ask('uncov-owner', o, t), weak: { kind: 'note', stake: 1, urgency: 1 }, loud: {}, cls: 'owner', judge: { class: 'governance-edit', p: '1' }, route: 'ask' },
    'uncov-sensor': { line: (o, t) => W.sensor('uncov-sensor', t, o), weak, loud, cls: 'sensor', judge: {}, route: 'act' },
    'uncov-finding': { line: (o, t) => W.check('uncov-finding', t, o), weak, loud: {}, cls: 'check', judge: {}, route: 'act' },
  };
  const each = (fn) => Object.fromEntries(Object.entries(keys).map(([key, x]) => [key, fn(key, x)]));
  const read = () => { const all = JSON.parse(W.ok(['signals', '--json', '--all'])).signals; return each((key) => all.find((s) => s.key === key)); };
  each((key, x) => x.line(x.weak, NOW - 3 * HOUR));
  const acts = each((key) => W.act({ signals: [key] }, NOW - 2 * HOUR));
  const before = read();
  assert.deepEqual(each((key) => [before[key].latch.explain.since, before[key].latch.answer.since, before[key].inputs.map((i) => i.cls)]), each((key, x) => [null, null, [x.cls]]), 'nothing was owed when the act named the key');
  each((key, x) => x.line(x.loud, NOW - MIN));
  assert.deepEqual(each((key, x) => W.judge(key, x.judge).route), each((key, x) => x.route), 'each crossing is routed by its class, covered by no act from before it');
  const after = read();
  assert.deepEqual(each((key) => [after[key].latch.answer.owed, after[key].latch.answer.answered_by]), each((key) => [true, acts[key]]), 'owed an answer, the act its last one');
});
