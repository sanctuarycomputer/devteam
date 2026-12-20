// The hooks contract (kit-1618; lifecycle-events@1, hook@1 and hook-run@1): devteam.mjs's hooks region
// (the event table, hookProblems, fireEvent as a stub with its trace and block seams, hookRecord), its
// hook-queue region (the queue's stubs), and the hook-run@1 kinds in DOMAIN_OF_KIND and
// BOOKKEEPING_KINDS. Each region is loaded by itself, over the fs and the process.env a test gives it;
// the records are checked by the kit's own log-check on a project of their own. The hook@1 fixtures are
// test/fixtures/hooks/ (its README says what each folder holds).
// Each test is named by its check in the spec; no tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/hooks-contract.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { bareProject, kit, testDir } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
const FIX = path.join(testDir, 'fixtures', 'hooks');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-contract-'));
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

// a region's text, from its start line to its end line: each marker once, at column 0
const region = (name) => {
  const start = `\n// ${name} start\n`, end = `\n// ${name} end\n`;
  const i = SRC.indexOf(start), j = SRC.indexOf(end);
  assert.ok(i >= 0 && j > i, `devteam.mjs has a ${name} region (// ${name} start … // ${name} end)`);
  assert.equal(SRC.split(start).length, 2, `one // ${name} start`);
  assert.equal(SRC.split(end).length, 2, `one // ${name} end`);
  return SRC.slice(i + 1, j + end.length);
};
// a region run by itself, over this env and fs (the real one unless given); names, read back out of it
const load = (name, names, { env = {}, fsys = fs } = {}) => vm.runInContext(`${region(name)}\n;({ ${names.join(', ')} })`, vm.createContext({ fs: fsys, process: { env } }));
const HOOKS = ['HOOK_EVENTS', 'HOOK_KINDS', 'HOOK_EVENT_BUDGET_MS', 'HOOK_TIMEOUT_MS', 'HOOK_RETRIES', 'hookProblems', 'fireEvent', 'hookRecord', 'hookDedupeKey', 'hookDuplicate'];
const QUEUE = ['hookEnqueue', 'hookTally', 'hookTallies', 'hookRunDue', 'hookDrainStart'];
// a value out of the region's own realm, as plain JSON (deepEqual compares prototypes)
const plain = (x) => JSON.parse(JSON.stringify(x));
// a fresh file for the trace seam, not there yet
let traces = 0;
const traceFile = () => path.join(base, `trace-${++traces}.jsonl`);
const traced = (f) => (fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : null);
// an fs whose every use is recorded: what the stub touched when it should touch nothing
const spyFs = () => { const used = []; return { used, fsys: new Proxy({}, { get: (_, k) => { used.push(String(k)); return () => {}; } }) }; };

const EVENTS = ['session-start', 'before-stop', 'subagent-stop', 'before-review-request', 'spec-ready', 'plan-ready', 'build-done', 'before-merge', 'after-merge', 'goal-proposed', 'goal-approved', 'goal-judged', 'work-start', 'observation-recorded', 'before-ask', 'pr-opened'];
const BLOCKING = ['before-stop', 'subagent-stop', 'before-review-request', 'before-merge'];

test('hooks C1: the hooks region\'s HOOK_EVENTS names exactly the sixteen events, in order', () => {
  const { HOOK_EVENTS } = load('hooks', HOOKS);
  assert.deepEqual(Object.keys(HOOK_EVENTS), EVENTS);
});

test('hooks C2: only before-stop, subagent-stop, before-review-request and before-merge may block; before-ask runs inline but cannot block; pr-opened is reserved', () => {
  const { HOOK_EVENTS } = load('hooks', HOOKS);
  assert.deepEqual(Object.keys(HOOK_EVENTS).filter((e) => HOOK_EVENTS[e].block === true), BLOCKING, 'the events that may block');
  for (const e of EVENTS) assert.equal(typeof HOOK_EVENTS[e].block, 'boolean', `${e} says whether it may block`);
  assert.deepEqual(Object.keys(HOOK_EVENTS).filter((e) => HOOK_EVENTS[e].inline === true), [...BLOCKING, 'before-ask'], 'the events that run inline: the four that may block, and before-ask');
  assert.equal(HOOK_EVENTS['before-ask'].block, false, 'before-ask warns at most');
  assert.deepEqual(Object.keys(HOOK_EVENTS).filter((e) => HOOK_EVENTS[e].reserved), ['pr-opened'], 'pr-opened is reserved');
});

test('hooks C3: hookProblems accepts each hook@1 fixture under test/fixtures/hooks/ok/', () => {
  const { hookProblems } = load('hooks', HOOKS);
  const files = fs.readdirSync(path.join(FIX, 'ok')).filter((f) => f.endsWith('.json')).sort();
  assert.ok(files.length >= 8, `the ok fixtures: ${files.join(', ')}`);
  for (const f of files) assert.deepEqual(plain(hookProblems(JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, 'ok', f), 'utf8')))), [], `${f} is a good hook`);
  // a vendored check may be a function in devteam.mjs rather than a command
  assert.deepEqual(plain(hookProblems({ name: 'phase-line-current', on: 'before-stop', do: { check: () => true }, else: 'Log a phase line.', effect: 'block', retries: null })), [], 'a check that is a function');
});

test('hooks C4: hookProblems refuses each fixture under test/fixtures/hooks/bad/ with its one named problem', () => {
  const { hookProblems } = load('hooks', HOOKS);
  const want = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, 'problems.json'), 'utf8'));
  const files = fs.readdirSync(path.join(FIX, 'bad')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual(files, Object.keys(want).sort(), 'problems.json names every bad fixture, and only those');
  // the done-when's seven refusals are among them
  for (const k of ['unknown-event', 'effect-other', 'block-cannot-block', 'timeout-over-budget', 'name-not-slug', 'retries-negative', 'do-none']) assert.ok(files.includes(k), `a bad fixture ${k}`);
  for (const f of files) {
    const p = plain(hookProblems(JSON.parse(cliRead(fs.readFileSync, fs, path.join(FIX, 'bad', `${f}.json`), 'utf8'))));
    assert.equal(p.length, 1, `${f}: one problem, not ${JSON.stringify(p)}`);
    assert.ok(p[0].includes(want[f]), `${f}: "${p[0]}" names "${want[f]}"`);
  }
  // not an object at all
  for (const v of [null, undefined, 'before-stop', 3]) assert.match(plain(hookProblems(v))[0], /^a hook is an object/, `${v} is no hook`);
  // it never throws: a vendored definition is JavaScript, and may hold a BigInt or a circular value
  const loop = { name: 'loop', on: 'build-done', do: { check: 'true' } }; loop.when = { self: loop };
  assert.match(plain(hookProblems({ name: 'big', on: 'build-done', do: { check: 'true' }, timeout_ms: 5000n })).join('\n'), /^timeout_ms 5000 is not a whole number/);
  assert.match(plain(hookProblems(loop)).join('\n'), /^when\.self is not a condition/);
});

test('hooks C5: fireEvent returns { blocked: false } and does nothing else by default', () => {
  const t = traceFile();
  // no DEVTEAM_TEST: the seams' variables are ignored, and no file or other process global is touched
  const { used, fsys } = spyFs();
  const { fireEvent } = load('hooks', HOOKS, { env: { DEVTEAM_TEST_HOOK_TRACE: t, DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:no' }, fsys });
  for (const e of EVENTS) assert.deepEqual(plain(fireEvent(e, { ticket: 'kit-1' })), { blocked: false }, e);
  assert.deepEqual(plain(fireEvent('before-stop')), { blocked: false }, 'ctx defaults to {}');
  assert.deepEqual(plain(fireEvent('before-stop', null)), { blocked: false }, 'a null ctx is {}');
  assert.deepEqual(used, [], 'fs untouched');
  assert.equal(traced(t), null, 'no trace written');
});

test('hooks C6: while DEVTEAM_TEST is set, DEVTEAM_TEST_HOOK_TRACE gets one JSON line { event, ctx } per call', () => {
  const t = traceFile();
  const { fireEvent } = load('hooks', HOOKS, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: t } });
  assert.deepEqual(plain(fireEvent('spec-ready', { ticket: 'kit-1', stage: 'spec', message: 'm-1' })), { blocked: false });
  assert.deepEqual(plain(fireEvent('before-stop', { role: 'worker' })), { blocked: false });
  fireEvent('goal-proposed');
  fireEvent('work-start', null);
  assert.deepEqual(traced(t), [{ event: 'spec-ready', ctx: { ticket: 'kit-1', stage: 'spec', message: 'm-1' } }, { event: 'before-stop', ctx: { role: 'worker' } }, { event: 'goal-proposed', ctx: {} }, { event: 'work-start', ctx: {} }]);
});

test('hooks C7: while DEVTEAM_TEST is set, DEVTEAM_TEST_HOOK_BLOCK=<event>:<message> blocks that event only', () => {
  const { fireEvent } = load('hooks', HOOKS, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:Update the api docs: they are stale.' } });
  assert.deepEqual(plain(fireEvent('before-merge', { ticket: 'kit-1' })), { blocked: true, message: 'Update the api docs: they are stale.' });
  for (const e of EVENTS.filter((x) => x !== 'before-merge')) assert.deepEqual(plain(fireEvent(e, {})), { blocked: false }, `${e} is not blocked`);
  // a value not in the form blocks nothing
  for (const v of ['before-merge', 'before-merge:', '', ':no']) assert.deepEqual(plain(load('hooks', HOOKS, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_BLOCK: v } }).fireEvent('before-merge', {})), { blocked: false }, `DEVTEAM_TEST_HOOK_BLOCK=${v}`);
});

test('hooks C8: with DEVTEAM_HOOK_DEPTH=1 fireEvent records nothing and blocks nothing', () => {
  const t = traceFile();
  const { fireEvent } = load('hooks', HOOKS, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: t, DEVTEAM_TEST_HOOK_BLOCK: 'before-stop:no', DEVTEAM_HOOK_DEPTH: '1' } });
  assert.deepEqual(plain(fireEvent('before-stop', { role: 'worker' })), { blocked: false });
  assert.deepEqual(plain(fireEvent('observation-recorded', { observation: 'o-1' })), { blocked: false });
  assert.equal(traced(t), null, 'no trace written');
});

test('hooks C9: fireEvent throws on an event the table doesn\'t name', () => {
  const t = traceFile();
  const { fireEvent } = load('hooks', HOOKS, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: t } });
  for (const e of ['before-lunch', 'Before-stop', '', undefined, 'toString', '__proto__']) assert.throws(() => fireEvent(e, {}), /unknown event/, `${e} is unknown`);
  // also inside a hook: an unknown name is the caller's bug wherever it runs
  assert.throws(() => load('hooks', HOOKS, { env: { DEVTEAM_HOOK_DEPTH: '1' } }).fireEvent('before-lunch', {}), /unknown event/);
  assert.throws(() => fireEvent('before-stop', 'worker'), /ctx is an object/, 'a ctx that is no object');
  assert.equal(traced(t), null, 'nothing traced for a call that threw');
});

test('hooks C10: HOOK_KINDS lists the six kinds; DOMAIN_OF_KIND maps the five failures to process and hook-tally to telemetry; BOOKKEEPING_KINDS includes hook-tally', () => {
  const KINDS = ['hook-failed', 'hook-warned', 'hook-blocked', 'hook-error', 'hook-capped', 'hook-tally'];
  assert.deepEqual(plain(load('hooks', HOOKS).HOOK_KINDS), KINDS);
  const i = SRC.indexOf('\nconst DOMAIN_OF_KIND = {');
  assert.ok(i >= 0, 'one DOMAIN_OF_KIND');
  const table = vm.runInNewContext(`(${SRC.slice(SRC.indexOf('{', i), SRC.indexOf('\n};', i) + 2)})`);
  for (const k of KINDS.slice(0, 5)) assert.equal(table[k], 'process', `${k} is process`);
  assert.equal(table['hook-tally'], 'telemetry', 'hook-tally is telemetry');
  const decl = SRC.match(/\nconst BOOKKEEPING_KINDS = (\[[^\]]*\]);/);
  assert.ok(decl, 'one top-level const BOOKKEEPING_KINDS');
  const book = vm.runInNewContext(decl[1]);
  assert.ok(book.includes('hook-tally'), 'BOOKKEEPING_KINDS holds hook-tally');
  for (const k of KINDS.slice(0, 5)) assert.ok(!book.includes(k), `${k} is a signal, not bookkeeping`);
});

// hookRecord's lines, each as its writer appends it, for log-check on a project of its own
const root = bareProject(base, 'hooks');
const logDir = path.join(root, 'docs/devteam/run/log');
const home = path.join(base, 'home');
fs.mkdirSync(home);
// the kit runs as a stranger to this machine: its own HOME, no DEVTEAM_* and no tmux
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX')), HOME: home };
let n = 0;
const lineOf = (body, by) => {
  n += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 10) + n * 1000).toISOString();
  return { v: 1, id: `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}`, type: 'observation', op: 'new', ...body, at, by };
};

test('hooks C11: an observation hookRecord builds for each kind has hook-run@1\'s fields and passes log-check, as the supervisor\'s line and a worker\'s', () => {
  const { hookRecord, HOOK_KINDS } = load('hooks', HOOKS);
  const fail = { name: 'phase-line-current', event: 'before-stop', ref: 'kit-1618-hook-event-contract', ms: 1234.6, detail: 'Log a phase line before you stop. (blocked)' };
  const tally = { name: 'phase-line-current', event: 'before-stop', day: '2026-11-30', n: 12, unit: 'fires' };
  const records = HOOK_KINDS.map((k) => plain(hookRecord(k, k === 'hook-tally' ? tally : fail)));
  for (const r of records) {
    assert.equal(r.source, 'hook', `${r.kind}: source`);
    assert.equal(r.subject, 'hook:phase-line-current', `${r.kind}: subject`);
    assert.equal(r.detector, 'hook:before-stop', `${r.kind}: detector`);
    assert.ok(typeof r.detail === 'string' && r.detail, `${r.kind}: detail`);
    assert.ok(Array.isArray(r.refs), `${r.kind}: refs`);
    assert.equal(r.domain, undefined, `${r.kind}: no domain written (the table's)`);
  }
  for (const r of records.slice(0, 5)) {
    assert.equal(r.source_ref, fail.ref);
    assert.deepEqual(r.refs, [fail.ref]);
    assert.deepEqual(r.measure, { value: 1235, unit: 'ms' });
    assert.equal(r.detail, fail.detail);
    assert.equal(r.source_key, `hook:phase-line-current:${r.kind}`, 'one key per hook and kind: its signal key');
  }
  const t = records[5];
  assert.deepEqual([t.kind, t.source_ref, t.refs, t.measure, t.detail, t.source_key], ['hook-tally', '2026-11-30', [], { value: 12, unit: 'fires' }, 'phase-line-current: 12 fires on 2026-11-30', 'hook:phase-line-current:hook-tally:fires:2026-11-30']);
  // the log's own check, at the schema as it is: nothing refused, nothing set aside as a newer kit's
  fs.rmSync(logDir, { recursive: true, force: true });
  fs.mkdirSync(logDir, { recursive: true });
  const worker = 'kit-1618-hook-event-contract';
  fs.writeFileSync(path.join(logDir, 'supervisor-2026-12.jsonl'), records.map((r) => `${JSON.stringify(lineOf(r, 'supervisor'))}\n`).join(''));
  fs.writeFileSync(path.join(logDir, `${worker}.jsonl`), records.slice(0, 5).map((r) => `${JSON.stringify(lineOf(r, worker))}\n`).join(''));
  const r = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'log-check'], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 });
  const said = `${r.stdout}\n${r.stderr}`;
  assert.equal(r.status, 0, said);
  assert.doesNotMatch(said, /newer kit/i, said);
  assert.doesNotMatch(said, /^ignored:/m, said);
});

test('hooks C12: hookRecord throws on a kind it doesn\'t have or a missing field, and caps a long detail', () => {
  const { hookRecord } = load('hooks', HOOKS);
  const fail = { name: 'h', event: 'before-stop', ref: 'kit-1', ms: 5, detail: 'x' };
  assert.throws(() => hookRecord('hook-passed', fail), /not one of/);
  for (const k of ['name', 'event', 'ref', 'ms', 'detail']) assert.throws(() => hookRecord('hook-failed', { ...fail, [k]: undefined }), new RegExp(`${k} .*missing or bad`), `no ${k}`);
  assert.throws(() => hookRecord('hook-failed', { ...fail, ms: -1 }), /ms -1 is missing or bad/);
  assert.throws(() => hookRecord('hook-failed', { ...fail, name: 'Phase Line' }), /name "Phase Line" is missing or bad/, 'a name that is not a slug');
  assert.throws(() => hookRecord('hook-failed', { ...fail, event: 'before-stpo' }), /event "before-stpo" is missing or bad/, 'an event the table lacks');
  assert.throws(() => hookRecord('hook-tally', { name: 'h', event: 'spec-ready,plan-redy', day: '2026-12-01', n: 1, unit: 'fires' }), /event .*missing or bad/, 'a tally event list with one the table lacks');
  assert.equal(plain(hookRecord('hook-tally', { name: 'h', event: 'spec-ready,plan-ready', day: '2026-12-01', n: 1, unit: 'fires' })).detector, 'hook:spec-ready,plan-ready');
  assert.throws(() => hookRecord('hook-tally', { name: 'h', event: 'before-stop', day: '2026-12-1', n: 3, unit: 'fires' }), /day .*missing or bad/);
  assert.throws(() => hookRecord('hook-tally', { name: 'h', event: 'before-stop', day: '2026-12-01', n: 3, unit: 'runs' }), /unit .*missing or bad/);
  assert.throws(() => hookRecord('hook-tally', { name: 'h', event: 'before-stop', day: '2026-12-01', n: -1, unit: 'fires' }), /n -1 is missing or bad/);
  const long = plain(hookRecord('hook-warned', { ...fail, detail: 'w'.repeat(5000) }));
  assert.equal(long.detail.length, 1000, 'detail capped at 1,000 characters');
  assert.ok(long.detail.endsWith('…'));
  // never cutting a surrogate pair: a cut that would end on half of one drops it
  const pair = plain(hookRecord('hook-warned', { ...fail, detail: `${'w'.repeat(998)}\u{1F600}${'w'.repeat(10)}` }));
  assert.equal(pair.detail, `${'w'.repeat(998)}…`, 'the half pair is dropped');
});

test('hooks C13: the hook-queue region holds the queue\'s stubs; while DEVTEAM_TEST is set, the trace file gets { stub: "enqueue", event } and { stub: "drain" }, and otherwise each does nothing', () => {
  const t = traceFile();
  const q = load('hook-queue', QUEUE, { env: { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: t } });
  for (const k of QUEUE) assert.equal(typeof q[k], 'function', `${k} is a function`);
  assert.equal(q.hookEnqueue('after-merge', { ticket: 'kit-1' }), undefined);
  assert.equal(q.hookDrainStart(), undefined);
  assert.equal(q.hookTally('phase-line-current', 'pass'), undefined);
  assert.deepEqual(plain(q.hookTallies(7)), {});
  assert.equal(q.hookRunDue(), undefined);
  assert.deepEqual(traced(t), [{ stub: 'enqueue', event: 'after-merge' }, { stub: 'drain' }]);
  // without DEVTEAM_TEST, or with no trace file named: nothing at all
  for (const e of [{ DEVTEAM_TEST_HOOK_TRACE: traceFile() }, { DEVTEAM_TEST: '1' }]) {
    const { used, fsys } = spyFs();
    const s = load('hook-queue', QUEUE, { env: e, fsys });
    s.hookEnqueue('after-merge', {}); s.hookDrainStart(); s.hookTally('x', 'fail'); s.hookTallies(7); s.hookRunDue();
    assert.deepEqual(used, [], `fs untouched with ${JSON.stringify(e)}`);
    if (e.DEVTEAM_TEST_HOOK_TRACE) assert.equal(traced(e.DEVTEAM_TEST_HOOK_TRACE), null);
  }
});

test('hooks C14: hook@1\'s defaults and the event budget: timeout_ms 10000, retries 2, the budget 20000', () => {
  const { HOOK_TIMEOUT_MS, HOOK_RETRIES, HOOK_EVENT_BUDGET_MS } = load('hooks', HOOKS);
  assert.deepEqual([HOOK_TIMEOUT_MS, HOOK_RETRIES, HOOK_EVENT_BUDGET_MS], [10000, 2, 20000]);
});

// the line a writer appends for a record, at a time: raw (by, at), as the log file holds it
const written = (rec, by, at) => ({ v: 1, id: `o-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-${by}`, type: 'observation', op: 'new', ...rec, at, by });

test('hooks C15: a second failure the same day for the same hook, kind, ref and writer writes no line (hookDuplicate); another ref, writer, kind or day does', () => {
  const { hookRecord, hookDuplicate, hookDedupeKey } = load('hooks', HOOKS);
  const f = { name: 'api-docs', event: 'before-review-request', ref: 'kit-7', ms: 40, detail: 'Update the api docs.' };
  const first = plain(hookRecord('hook-blocked', f));
  const log = [written(first, 'kit-7', '2026-12-01T10:00:00.000Z')];
  assert.equal(hookDuplicate(plain(hookRecord('hook-blocked', f)), 'kit-7', '2026-12-01', log), true, 'the same hook, kind, ref and writer that day: a repeat');
  // folded lines (created_by, created_at), as logObjects gives them, read the same
  assert.equal(hookDuplicate(first, 'kit-7', '2026-12-01', [{ ...first, created_by: 'kit-7', created_at: '2026-12-01T23:59:59.000Z' }]), true, 'a folded line');
  assert.equal(hookDuplicate(plain(hookRecord('hook-blocked', { ...f, ref: 'kit-8' })), 'kit-7', '2026-12-01', log), false, 'another ref');
  assert.equal(hookDuplicate(first, 'supervisor', '2026-12-01', log), false, 'another writer');
  assert.equal(hookDuplicate(plain(hookRecord('hook-warned', f)), 'kit-7', '2026-12-01', log), false, 'another kind');
  assert.equal(hookDuplicate(first, 'kit-7', '2026-12-02', log), false, 'the next day');
  assert.equal(hookDuplicate(first, 'kit-7', '2026-12-01', [{ ...log[0], type: 'act' }]), false, 'a line that is no observation');
  assert.equal(hookDuplicate(first, 'kit-7', '2026-12-01', null), false, 'no lines');
  assert.equal(hookDedupeKey(first, 'kit-7', '2026-12-01'), ['hook:api-docs:hook-blocked', 'kit-7', 'kit-7', '2026-12-01'].join('\n'), 'the written.json key: source_key, source_ref, writer, day');
});

test('hooks C16: one hook failing on three days recurs as one signal (recurringGroups, signalKeyOf), whatever ref each failure names', () => {
  const { hookRecord } = load('hooks', HOOKS);
  // the kit's own readers, run by themselves: signalKeyOf, BOOKKEEPING_KINDS and recurringGroups, over
  // these lines folded as logObjects folds them (created_by, created_at); no sensor, no correction
  const decl = (start, end) => { const i = SRC.indexOf(start); assert.ok(i >= 0, `${start.trim()} in devteam.mjs`); return SRC.slice(i, SRC.indexOf(end, i) + end.length); };
  const readers = [decl('\nconst signalKeyOf = ', ';\n'), decl('\nconst BOOKKEEPING_KINDS = ', ';\n'), decl('\nfunction recurringGroups() {', '\n}\n')].join('');
  const groupsOf = (lines) => vm.runInContext(`${readers}\n;[...recurringGroups().values()]`, vm.createContext({
    logObjects: (type) => (type === 'observation' ? lines.map(({ by, at, ...o }) => ({ ...o, created_by: by, created_at: at })) : []),
    calls: () => [], correctionOf: () => null, dateOnly: (s) => String(s).slice(0, 10), fromSensor: () => false, TRIAGE_KINDS: [], fpIdOfObservation: () => null,
  }));
  const f = (ref) => plain(hookRecord('hook-blocked', { name: 'api-docs', event: 'before-review-request', ref, ms: 40, detail: 'Update the api docs.' }));
  const lines = [written(f('kit-7'), 'kit-7', '2026-12-01T10:00:00.000Z'), written(f('kit-7'), 'kit-7', '2026-12-02T10:00:00.000Z'), written(f('kit-9'), 'kit-9', '2026-12-03T10:00:00.000Z')];
  const groups = plain(groupsOf(lines));
  assert.deepEqual(groups.map((g) => [g.key, g.items.length]), [['hook:api-docs:hook-blocked', 3]], 'one group on the hook\'s key');
  assert.equal(groups[0].formed_at, '2026-12-03T10:00:00.000Z', 'it recurs from its third failure');
  // two failures are no recurring signal yet, and tallies never are (bookkeeping)
  assert.equal(plain(groupsOf(lines.slice(0, 2)))[0].formed_at, null, 'two failures: not yet');
  const tally = (d) => written(plain(hookRecord('hook-tally', { name: 'api-docs', event: 'before-review-request', day: d, n: 4, unit: 'fires' })), 'supervisor', `${d}T23:00:00.000Z`);
  assert.deepEqual(plain(groupsOf([tally('2026-12-01'), tally('2026-12-02'), tally('2026-12-03')])), [], 'tallies form no signal');
});
