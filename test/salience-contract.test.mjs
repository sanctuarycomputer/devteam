// The observation-signal contract (kit-1302, log.schema.json@observation-signal@1): what salience reads
// from the log. On an observation: domain, the kit's sensor fields (trust, confirmed, fail_kind, lag_ms)
// and the judged inputs (clarity, stake, urgency); on act, decision, question and problem: signals; on a
// decision: tuning (class signal-tuning) and judgment (class signal-judgment). Every field is optional,
// so an older line stays valid. Each check runs the kit's own log-check on a project of its own, with
// the lines it names as the whole log. The fake is test/fixtures/salience/ (its README says what each
// line is), for the tickets that read these fields to start from.
// Each test is named by its check in the spec; no tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/salience-contract.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { bareProject, testDir } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const FAKE = path.join(testDir, 'fixtures', 'salience', 'log');
const SCHEMA = JSON.parse(cliRead(fs.readFileSync, fs, path.join(testDir, '..', 'docs', 'devteam', 'schema', 'log.schema.json'), 'utf8'));

// one project for the file; each check replaces its whole live log
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'salience-contract-'));
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const root = bareProject(base, 'salience');
const logDir = path.join(root, 'docs/devteam/run/log');
const home = path.join(base, 'home');
fs.mkdirSync(home);
// the kit runs as a stranger to this machine: its own HOME, no DEVTEAM_* and no tmux
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX')), HOME: home };

// log-check on a log of exactly these files ({ name: [line, …] }, or a folder's files)
const logCheck = (files) => {
  fs.rmSync(logDir, { recursive: true, force: true });
  fs.mkdirSync(logDir, { recursive: true });
  for (const [name, lines] of Object.entries(files)) fs.writeFileSync(path.join(logDir, name), typeof lines === 'string' ? lines : lines.map((l) => `${JSON.stringify({ v: 1, ...l })}\n`).join(''));
  const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'log-check'], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
  return { status: r.status, said: `${r.stdout}\n${r.stderr}` };
};
// accepted, with nothing set aside as a newer kit's or left out by a reader
const passes = (files) => {
  const r = logCheck(files);
  assert.equal(r.status, 0, r.said);
  assert.doesNotMatch(r.said, /newer kit/i, r.said);
  assert.doesNotMatch(r.said, /^ignored:/m, r.said);
};
// refused, naming the field
const refused = (files, re) => {
  const r = logCheck(files);
  assert.equal(r.status, 1, `log-check should refuse it: ${r.said}`);
  assert.match(r.said, re);
};

// the supervisor's lines, each a second after the last, from 2026-12-01 10:00 UTC
let n = 0;
const PREFIX = { observation: 'o', act: 'a', decision: 'd', question: 'q', problem: 'p' };
const sup = (type, body) => {
  n += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 10) + n * 1000).toISOString();
  return { id: `${PREFIX[type]}-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, type, op: 'new', ...body, at, by: 'supervisor' };
};
const S = (...lines) => ({ 'supervisor-2026-12.jsonl': lines });
const sensorDown = (extra = {}) => sup('observation', { source: 'site', subject: 'sensor:site', detector: 'sensor', kind: 'down', detail: 'site is down', severity: 4, valence: -2, source_key: 'sensor:site:down:x', ...extra });
const note = (extra = {}) => sup('observation', { subject: 'checkout', kind: 'note', detail: 'checkout fails', ...extra });
const FULL = { domain: 'production', trust: 'production', confirmed: true, fail_kind: 'mismatch', lag_ms: 12, clarity: 0.8, stake: 2, urgency: 3 };
const O = 'o-20261201-090000000-owner';
const U = 'u-20261201-090000000-owner';
const act = (extra = {}) => sup('act', { class: 'add-ticket', what: 'filed a ticket', ...extra });
const decision = (extra = {}) => sup('decision', { class: 'add-ticket', what: 'file a ticket', authority: 'constitution', ...extra });
const question = (extra = {}) => sup('question', { kind: 'clarification', question: 'Should checkout keep one page?', ...extra });
const problem = (extra = {}) => sup('problem', { title: 'Checkout errors', realized: true, severity: 2, status: 'open', ...extra });
const MAKERS = { act, decision, question, problem };
const TUNING = { key: 'production_sensors', from: {}, to: { site: { check: 'sha256:00' } }, evidence: [O] };
const tuning = (t) => decision({ class: 'signal-tuning', what: 'mark site', tuning: t });
const JUDGMENT = { action: 'file a ticket', class: 'add-ticket', target: 'component:web', undoable: true, route: 'act', s: 0.71, inputs: [O] };
const judgment = (j, extra = {}) => decision({ class: 'signal-judgment', what: 'judge checkout-errors', confidence: 0.8, signals: ['checkout-errors'], judgment: j, ...extra });
// a key as long as a real source_key can be: observe-link keys are link:<url>, observe --key takes any text
const LONG_KEY = `link:https://example.com/${'a'.repeat(600)}`;
const keys = (k) => Array.from({ length: k }, (_, i) => `key-${i}`);

// ---- C1: the observation's inputs ----
test('salience C1: an observation with domain, trust, confirmed, fail_kind, lag_ms, clarity, stake and urgency passes', () => {
  passes(S(sensorDown(FULL)));
});
test('salience C1: every trust (production, unmarked, stale), every fail_kind (mismatch among them) and every domain passes', () => {
  const lines = [];
  for (const trust of ['production', 'unmarked', 'stale']) lines.push(sensorDown({ trust, confirmed: false }));
  for (const fail_kind of ['http-5xx', 'refused', 'timeout', 'mismatch', 'dns', 'tls', 'degraded']) lines.push(sensorDown({ fail_kind, lag_ms: 0 }));
  for (const domain of ['production', 'business', 'users', 'security', 'engineering', 'process', 'telemetry']) lines.push(note({ domain, clarity: 0, stake: 1, urgency: 1 }));
  lines.push(note({ clarity: 1, stake: 3, urgency: 3 }));
  passes(S(...lines));
});
test('salience C1: an observation without any of them still passes', () => {
  passes(S(sensorDown(), note()));
});
for (const [name, extra, re] of [
  ["domain 'other'", { domain: 'other' }, /observation\.domain must be one of/],
  ["trust 'trial'", { trust: 'trial' }, /observation\.trust must be one of/],
  ['clarity 1.5', { clarity: 1.5 }, /observation\.clarity must be at most 1/],
  ['stake 4', { stake: 4 }, /observation\.stake must be at most 3/],
  // edges (spec, Refusals and edges)
  ['clarity -0.1', { clarity: -0.1 }, /observation\.clarity must be at least 0/],
  ['stake 0', { stake: 0 }, /observation\.stake must be at least 1/],
  ['stake 2.5', { stake: 2.5 }, /observation\.stake must be integer/],
  ['urgency 4', { urgency: 4 }, /observation\.urgency must be at most 3/],
  ['urgency 0', { urgency: 0 }, /observation\.urgency must be at least 1/],
  ["fail_kind 'slow'", { fail_kind: 'slow' }, /observation\.fail_kind must be one of/],
  ['lag_ms -1', { lag_ms: -1 }, /observation\.lag_ms must be at least 0/],
  ['lag_ms 1.5', { lag_ms: 1.5 }, /observation\.lag_ms must be integer/],
  ["confirmed 'yes'", { confirmed: 'yes' }, /observation\.confirmed must be boolean/],
  ['trust null', { trust: null }, /observation\.trust must be one of/],
  ["clarity 'high'", { clarity: 'high' }, /observation\.clarity must be number/],
  ['urgency 1.5', { urgency: 1.5 }, /observation\.urgency must be integer/],
]) test(`salience C1: an observation with ${name} is refused`, () => refused(S(sensorDown(extra)), re));

// ---- C2: signals, and the signal-judgment ----
test('salience C2: act, decision, question and problem lines with signals (keys of any length and o- ids, 20 of them) pass', () => {
  passes(S(...Object.values(MAKERS).flatMap((make) => [make({ signals: ['checkout-errors', O] }), make({ signals: [...keys(19), O] }), make({ signals: [] }), make({ signals: [LONG_KEY] })])));
});
for (const [type, make] of Object.entries(MAKERS)) {
  test(`salience C2: ${type === "act" ? "an" : "a"} ${type} with 21 signals is refused`, () => refused(S(make({ signals: [...keys(20), O] })), new RegExp(`${type}\\.signals has more than 20 items`)));
  test(`salience C2: ${type === "act" ? "an" : "a"} ${type} with a non-string signal is refused`, () => refused(S(make({ signals: ['checkout-errors', 7] })), new RegExp(`${type}\\.signals\\[1\\] must be string`)));
}
// edges (spec, Refusals and edges), on every type
for (const [type, make] of Object.entries(MAKERS)) {
  for (const [name, sig, re] of [
    ['an empty signal', [''], `${type}\\.signals\\[0\\] must be at least 1 characters`],
    ['signals that are not a list', 'checkout-errors', `${type}\\.signals must be array`],
  ]) test(`salience C2: ${type === 'act' ? 'an' : 'a'} ${type} with ${name} is refused`, () => refused(S(make({ signals: sig })), new RegExp(re)));
}
test('salience C2: a decision of class signal-judgment with judgment { action, class, target, undoable, route, s, inputs } passes', () => {
  passes(S(judgment(JUDGMENT), judgment({ ...JUDGMENT, undoable: false, route: 'covered by a-20261201-090000000-supervisor', s: 1, inputs: [] }), judgment({ ...JUDGMENT, route: 'wait', s: 0 }), judgment({ ...JUDGMENT, inputs: Array(40).fill(O) })));
});
for (const [name, j, re] of [
  ...['action', 'class', 'target', 'undoable', 'route', 's', 'inputs'].map((k) => [`no ${k}`, Object.fromEntries(Object.entries(JUDGMENT).filter(([x]) => x !== k)), new RegExp(`decision\\.judgment\\.${k} is required`)]),
  ['s 1.2', { ...JUDGMENT, s: 1.2 }, /decision\.judgment\.s must be at most 1/],
  ["undoable 'no'", { ...JUDGMENT, undoable: 'no' }, /decision\.judgment\.undoable must be boolean/],
  ['an input that is not an id', { ...JUDGMENT, inputs: ['checkout-errors'] }, /decision\.judgment\.inputs\[0\] "checkout-errors" does not match/],
  ['an empty action', { ...JUDGMENT, action: '' }, /decision\.judgment\.action must be at least 1 characters/],
  ['a field it does not have', { ...JUDGMENT, why: 'x' }, /decision\.judgment\.why is not a field here/],
  ...[['action', 500], ['class', 100], ['target', 200], ['route', 200]].flatMap(([k, max]) => [
    [`a ${k} that is not a string`, { ...JUDGMENT, [k]: 7 }, new RegExp(`decision\\.judgment\\.${k} must be string`)],
    [`an empty ${k}`, { ...JUDGMENT, [k]: '' }, new RegExp(`decision\\.judgment\\.${k} must be at least 1 characters`)],
    [`a ${k} over ${max} characters`, { ...JUDGMENT, [k]: 'x'.repeat(max + 1) }, new RegExp(`decision\\.judgment\\.${k} must be at most ${max} characters`)],
  ]).filter(([n]) => n !== 'an empty action'),
  ["s 'high'", { ...JUDGMENT, s: 'high' }, /decision\.judgment\.s must be number/],
  ['s -0.1', { ...JUDGMENT, s: -0.1 }, /decision\.judgment\.s must be at least 0/],
  ['inputs that are not a list', { ...JUDGMENT, inputs: O }, /decision\.judgment\.inputs must be array/],
  ['an input that is not a string', { ...JUDGMENT, inputs: [7] }, /decision\.judgment\.inputs\[0\] must be string/],
]) test(`salience C2: a signal-judgment whose judgment has ${name} is refused`, () => refused(S(judgment(j)), re));

test('salience C2: a signal-judgment whose judgment is not an object is refused', () => refused(S(judgment([])), /decision\.judgment must be object/));

// ---- C3: the signal-tuning decision ----
test('salience C3: a decision of class signal-tuning with tuning { key, from, to, evidence, from_turn } passes', () => {
  passes(S(
    tuning(TUNING),
    tuning({ key: 'salience', from: { act: 0.45 }, to: { act: 0.4 }, evidence: [O, U], from_turn: U }),
    tuning({ key: 'salience', from: {}, to: { orient: 0.25 } }),
    tuning({ ...TUNING, evidence: [] }),
    tuning({ ...TUNING, evidence: Array(40).fill(O) }),
  ));
});
for (const [name, t, re] of [
  ["key 'remediations'", { ...TUNING, key: 'remediations' }, /decision\.tuning\.key must be one of production_sensors, salience/],
  ['no from', { key: 'salience', to: {} }, /decision\.tuning\.from is required/],
  ['no to', { key: 'salience', from: {} }, /decision\.tuning\.to is required/],
  // edges (spec, Refusals and edges)
  ['no key', { from: {}, to: {} }, /decision\.tuning\.key is required/],
  ['from that is not an object', { ...TUNING, from: 0.45 }, /decision\.tuning\.from must be object/],
  ['to null', { ...TUNING, to: null }, /decision\.tuning\.to must be object/],
  ['evidence that is not an id', { ...TUNING, evidence: ['because'] }, /decision\.tuning\.evidence\[0\] "because" does not match/],
  ['evidence that is not a list', { ...TUNING, evidence: O }, /decision\.tuning\.evidence must be array/],
  ['from_turn a thread id', { ...TUNING, from_turn: 't-20261201-090000000-owner' }, /decision\.tuning\.from_turn "t-20261201-090000000-owner" does not match/],
  ['a field it does not have', { ...TUNING, reason: 'x' }, /decision\.tuning\.reason is not a field here/],
  ['evidence that is not a string', { ...TUNING, evidence: [7] }, /decision\.tuning\.evidence\[0\] must be string/],
  ['from_turn that is not a string', { ...TUNING, from_turn: 7 }, /decision\.tuning\.from_turn must be string/],
]) test(`salience C3: a tuning with ${name} is refused`, () => refused(S(tuning(t)), re));

test('salience C3: a tuning that is not an object is refused', () => refused(S(tuning('production_sensors')), /decision\.tuning must be object/));

// ---- C4: the fake ----
const fake = () => Object.fromEntries(fs.readdirSync(FAKE).filter((f) => f.endsWith('.jsonl')).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(FAKE, f), 'utf8')]));
const fakeLines = () => Object.values(fake()).flatMap((t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l)));
test('salience C4: log-check accepts the fake log in test/fixtures/salience/, setting nothing aside', () => {
  passes(fake());
});
test('salience C4: the fake holds every line the done-when names', () => {
  const L = fakeLines();
  const has = (what, f) => assert.ok(L.some(f), `the fake has ${what}`);
  has('an owner turn', (l) => l.type === 'turn' && l.by === 'owner');
  has('an owner-written observation', (l) => l.type === 'observation' && l.by === 'owner');
  has("a supervisor's relayed-ask", (l) => l.type === 'observation' && l.by === 'supervisor' && l.kind === 'relayed-ask');
  has("a supervisor's line with source owner-thread", (l) => l.type === 'observation' && l.by === 'supervisor' && l.source === 'owner-thread');
  for (const trust of ['production', 'unmarked', 'stale']) has(`a sensor line with trust ${trust}`, (l) => l.type === 'observation' && l.detector === 'sensor' && l.trust === trust);
  for (const fk of ['http-5xx', 'timeout', 'mismatch']) has(`a sensor down with fail_kind ${fk}`, (l) => l.type === 'observation' && l.detector === 'sensor' && l.kind === 'down' && l.fail_kind === fk);
  has('a metrics note', (l) => l.type === 'observation' && l.detector === 'metrics');
  has('a pane note in domain telemetry', (l) => l.type === 'observation' && l.detector === 'pane' && l.domain === 'telemetry');
  has("an agent's note", (l) => l.type === 'observation' && /-\d{2,}-/.test(l.by));
  has('a signal-judgment', (l) => l.type === 'decision' && l.class === 'signal-judgment' && l.judgment && l.signals?.length === 1);
  assert.ok(L.filter((l) => l.type === 'act' && l.signals?.length > 0).length >= 2, 'the fake has two acts with signals');
  has('a signal-tuning decision without from_turn', (l) => l.type === 'decision' && l.class === 'signal-tuning' && l.tuning && !('from_turn' in l.tuning));
  has('a signal-tuning decision with from_turn', (l) => l.type === 'decision' && l.class === 'signal-tuning' && l.tuning?.from_turn);
  // the owner's tweak: its turn is the owner's, in a thread about the Settings row salience (tSubjectAt), and says only the tweak
  const tweak = L.find((l) => l.type === 'decision' && l.tuning?.from_turn);
  const turn = L.find((l) => l.id === tweak.tuning.from_turn);
  assert.ok(turn && turn.type === 'turn' && turn.by === 'owner', 'from_turn is an owner turn of the fake');
  const thread = L.find((l) => l.type === 'thread' && l.id === turn.thread);
  assert.deepEqual([thread?.subject?.kind, thread?.subject?.view], ['page', '#settings?key=salience'], "the tweak's thread is about the Settings row salience");
  assert.ok(!L.some((l) => l.type === 'turn' && l.thread === turn.thread && l.id !== turn.id), 'the tweak is the only turn in its thread');
  // every id a fake line names is a line in the fake
  const ids = new Set(L.map((l) => l.id));
  for (const l of L) for (const id of [l.from, l.thread, ...(l.refs ?? []), ...(l.signals ?? []), ...(l.judgment?.inputs ?? []), ...(l.tuning?.evidence ?? []), l.tuning?.from_turn].filter((x) => typeof x === 'string' && /^[a-z]-\d{8}-/.test(x))) assert.ok(ids.has(id), `${l.id} names ${id}, a line of the fake`);
});

// ---- C5: the schema's words ----
test("salience C5: the observation's schema comment names observation-signal@1 and says trust is written only by the kit's sensor writers", () => {
  const o = SCHEMA.$defs.types.observation;
  assert.match(o.description, /observation-signal@1/);
  assert.match(o.description, /trust is written only by the kit's sensor writers/);
  assert.match(o.properties.trust.description, /Written only by the kit's sensor writers/);
});
