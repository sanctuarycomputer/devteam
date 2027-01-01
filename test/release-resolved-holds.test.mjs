// kit-1691: observe-metrics releases a hold the supervisor placed once every cause it names has
// resolved (wait-class@1's resolved-hold), as ticket release does, with one clear-wait act; before
// observeFindings, so a hold released at a tick is never counted. Every other hold, and every other
// line, is left as it was, and no read writes.
// The clock is frozen at a time read from the fixture (lib/freeze-clock.mjs), never slept to. HOME is a
// folder of its own; nothing here starts a hub, a dashboard or a tmux session; every run has a timeout.
// Run: env -u TMUX node --test --test-concurrency=2 test/release-resolved-holds.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PORTS, testDir } from './lib/kit.mjs';
import { H, orderProject } from './lib/graph-order.mjs';
import { cliRead } from './lib/cli-source.mjs';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'rrh-home-'));
process.env.HOME = HOME; // the fixture's runs take it from here
process.env.DEVTEAM_HUB_PORT = String(PORTS + 2); // names ~/.devteam/repos-<port>; nothing listens on it
after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const FREEZE = `--import=${pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs'))}`;
const YN = JSON.stringify([{ label: 'Yes' }, { label: 'No' }]);
const RATE = ['--stake', '1', '--urgency', '1'];
const DONE = 'waits on what it names';
const firstId = (s) => s.split('\n')[0].trim();
// a hand-written act's id, as appendLog stamps one agoMs back
const actId = (agoMs) => { const d = new Date(Date.now() - agoMs).toISOString(); return `a-${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 23).replace(/[:.]/g, '')}-supervisor`; };
const until = () => new Date(Date.now() + 7 * 24 * H).toISOString().slice(0, 10);

let P, F, DT, T;
// one run of the fixture's kit as the supervisor, its clock pinned at ms when given
const run = (args, { at = null } = {}) => {
  const e = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }), ...(at === null ? {} : { NODE_OPTIONS: FREEZE, DEVTEAM_TEST_FREEZE_AT: new Date(at).toISOString() }) };
  delete e.DEVTEAM_SUPERVISOR;
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: F.old, env: e, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  assert.equal(r.error, undefined, `${args.join(' ')}: ${r.error?.message}`);
  return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
};
const ok = (args, o) => { const r = run(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
const add = (id, depends_on = []) => P.ticket(id, 'hi', [`src/${id}.js`], { serves: ['HI-S1'], depends_on });
const hold = (id, causes, more = []) => P.sup(['ticket', 'hold', id, '--reason', DONE, '--for', ...causes, ...more]);
const show = (id) => JSON.parse(ok(['ticket', 'show', id]));
// the live log, file by file
const logFiles = () => { const d = path.join(F.old, 'docs/devteam/run/log'); return Object.fromEntries(fs.readdirSync(d).sort().map((f) => [f, cliRead(fs.readFileSync, fs, path.join(d, f), 'utf8')])); };
// the lines added to the log since a logFiles() read (each file only grows: checked in C4)
const added = (was, now) => Object.entries(now).flatMap(([f, text]) => text.slice((was[f] ?? '').length).split('\n').filter(Boolean).map((l) => ({ file: f, raw: l, ...JSON.parse(l) })));

const RELEASED = ['rh-10-one', 'rh-11-two', 'rh-12-reopen-sup'];
const LEFT = {
  'rh-20-owner': "the owner's hold",
  'rh-21-qyes': 'a question answered Yes',
  'rh-22-qno': 'a question answered No',
  'rh-23-qdef': 'a question defaulted',
  'rh-24-open': 'its one cause still open',
  'rh-25-mixed': 'one cause resolved, one open',
  'rh-26-failed': 'its cause failed (superseded)',
  'rh-27-ext': 'an external: cause',
  'rh-28-none': 'no held_for',
  'rh-29-planner': "a planner's hold",
  'rh-30-chore': 'a chore: cause, merged',
  'rh-31-reopen': "a planner's hold put back by a reopen",
};
let before0, reads, control, ran, first, second, depsBefore;

before(() => {
  P = orderProject('rrh', { hi: 1, lo: 5 });
  F = P.F;
  DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  for (const id of ['rh-01-base', 'rh-02-also', 'rh-03-open', 'rh-04-super', 'rh-05-new']) add(id);
  // released: one cause; two causes, a date, and a dependency of its own that stays
  add('rh-10-one');
  hold('rh-10-one', ['rh-01-base']);
  add('rh-11-two', ['rh-02-also']);
  hold('rh-11-two', ['rh-01-base', 'rh-02-also'], ['--until', until()]);
  // the supervisor's own hold, closed done elsewhere and reopened: put back, still the supervisor's (final-2b F2)
  add('rh-12-reopen-sup');
  hold('rh-12-reopen-sup', ['rh-01-base']);
  F.hand('supervisor', { type: 'ticket', op: 'set', id: 'rh-12-reopen-sup', done_elsewhere: { commit: 'c'.repeat(40), pr: null, why: 'built by another ticket', landed_at: new Date().toISOString(), held_before: { held: DONE, held_for: ['rh-01-base'], held_until: null } }, held: null, held_for: null, held_until: null }, 0);
  P.sup(['ticket', 'set', 'rh-12-reopen-sup', '--json', JSON.stringify({ done_elsewhere: null })]);
  assert.deepEqual([show('rh-12-reopen-sup').held, show('rh-12-reopen-sup').held_for], [DONE, ['rh-01-base']], 'the reopen put the supervisor\'s hold back');
  // left alone
  add('rh-20-owner');
  F.hand('owner', { type: 'ticket', op: 'set', id: 'rh-20-owner', held: DONE, held_for: ['rh-01-base'] }, 0);
  const ask = (q, more = []) => firstId(P.sup(['ask', '--reasons', 'missing-info', '--question', q, '--choices', YN, '--recommendation', 'Yes', ...more, ...RATE]));
  const qYes = ask('Go on with the first?');
  const qNo = ask('Go on with the second?');
  const qDef = ask('Go on with the third?', ['--default', 'Yes']);
  for (const [id, q] of [['rh-21-qyes', qYes], ['rh-22-qno', qNo], ['rh-23-qdef', qDef]]) { add(id); hold(id, [q], ['--whole', 'it all waits on the answer']); }
  F.owner(['answer', qYes, 'Yes']);
  F.owner(['answer', qNo, 'No']);
  F.hand('supervisor', { type: 'question', op: 'set', id: qDef, status: 'defaulted' }, 0);
  add('rh-24-open');
  hold('rh-24-open', ['rh-03-open']);
  add('rh-25-mixed');
  hold('rh-25-mixed', ['rh-01-base', 'rh-03-open']);
  add('rh-26-failed');
  hold('rh-26-failed', ['rh-04-super']);
  P.sup(['ticket', 'set', 'rh-04-super', '--json', JSON.stringify({ superseded_by: 'rh-05-new' })]);
  add('rh-27-ext');
  hold('rh-27-ext', ['external:the vendor'], ['--until', until()]);
  add('rh-28-none');
  F.hand('supervisor', { type: 'ticket', op: 'set', id: 'rh-28-none', held: DONE }, 0);
  add('rh-29-planner');
  const ph = P.planner('hi', ['ticket', 'hold', 'rh-29-planner', '--reason', DONE, '--for', 'rh-01-base']);
  assert.equal(ph.status, 0, ph.err);
  add('rh-30-chore');
  // an earlier run of the chore, so the hold can name it (as wait-classes does)
  F.hand('supervisor', { type: 'act', id: actId(60000), class: 'merge-chore', what: `merged chore-tidy at ${'a'.repeat(40)}`, refs: ['chore-tidy'], reversible: false }, 60000);
  hold('rh-30-chore', ['chore:tidy']);
  F.hand('supervisor', { type: 'act', id: actId(-1000), class: 'merge-chore', what: `merged chore-tidy at ${'b'.repeat(40)}`, refs: ['chore-tidy'], reversible: false }, -1000);
  // a planner's hold, closed done elsewhere by the supervisor (the close keeps it in held_before), then
  // reopened: the reopen writes the hold back in the supervisor's line, still the planner's (final-1b F2)
  add('rh-31-reopen');
  const pr = P.planner('hi', ['ticket', 'hold', 'rh-31-reopen', '--reason', DONE, '--for', 'rh-01-base']);
  assert.equal(pr.status, 0, pr.err);
  // twice: the hold the second close keeps was put back by the first reopen, still the planner's (task-1-5 F1)
  for (let i = 0; i < 2; i++) {
    F.hand('supervisor', { type: 'ticket', op: 'set', id: 'rh-31-reopen', done_elsewhere: { commit: 'c'.repeat(40), pr: null, why: 'built by another ticket', landed_at: new Date().toISOString(), held_before: { held: DONE, held_for: ['rh-01-base'], held_until: null } }, held: null, held_for: null, held_until: null }, 0);
    P.sup(['ticket', 'set', 'rh-31-reopen', '--json', JSON.stringify({ done_elsewhere: null })]);
  }
  assert.deepEqual([show('rh-31-reopen').held, show('rh-31-reopen').held_for], [DONE, ['rh-01-base']], 'the reopen put the planner\'s hold back');
  // a goal drained by the supervisor on a cause that resolves: a goal hold, never the kit's to release
  P.sup(['goal', 'hold', P.G.lo, 'drain', '--reason', DONE, '--for', 'rh-01-base']);
  // the causes resolve
  P.land('rh-01-base');
  P.land('rh-02-also');
  // past the 6 h grace from the latest line, so a resolved hold still standing would be counted
  T = Math.max(...P.lines().map((l) => Date.parse(l.at))) + 7 * H;
  depsBefore = Object.fromEntries([...RELEASED, ...Object.keys(LEFT)].map((id) => [id, show(id).depends_on]));
  // C5: the reads, before any tick
  before0 = logFiles();
  for (const args of [['ready', '--json'], ['status'], ['waits', '--json'], ['moves', '--json'], ['metrics', '--json']]) ok(args, { at: T });
  reads = logFiles();
  // C2's control: at T the two holds are artificial waits past the grace
  control = JSON.parse(ok(['metrics', '--json'], { at: T })).findings.filter((x) => x.kind === 'artificial-wait').map((x) => x.subject).sort();
  // the tick, and a second an hour on
  first = logFiles();
  ran = ok(['observe-metrics'], { at: T });
  second = logFiles();
  ok(['observe-metrics'], { at: T + H });
});

test('C1: a supervisor\'s hold whose every cause is done is released by observe-metrics, as ticket release does', () => {
  for (const id of RELEASED) {
    const t = show(id);
    assert.equal(t.held, null, `${id} is released`);
    assert.equal(t.held_for, null, `${id}'s causes are cleared`);
    assert.equal(t.held_until, null, `${id}'s date is cleared`);
  }
  const sets = added(first, second).filter((l) => l.type === 'ticket');
  assert.deepEqual(sets.map((l) => l.id).sort(), RELEASED, 'one release line a released hold');
  for (const l of sets) {
    assert.equal(l.by, 'supervisor');
    assert.deepEqual(Object.keys(l).filter((k) => !['file', 'raw', 'v', 'id', 'type', 'op', 'at', 'by'].includes(k)).sort(), ['held', 'held_for', 'held_until'], `${l.id}: ticket release's fields only`);
    assert.deepEqual([l.op, l.held, l.held_for, l.held_until], ['set', null, null, null]);
  }
  assert.match(ran, /^recorded .*; released 3 hold\(s\) whose causes are done/, 'the tick says what it released');
});

test('C1b: one clear-wait act a release, naming the hold and its causes, reversible; a second tick releases nothing more', () => {
  const acts = added(first, second).filter((l) => l.type === 'act' && l.class === 'clear-wait');
  assert.deepEqual(acts.map((a) => a.refs).sort(), RELEASED.map((id) => [id]), 'one act a release, its refs the ticket');
  const of = (id) => acts.find((a) => a.refs[0] === id);
  assert.match(of('rh-10-one').what, /^released ticket rh-10-one: every cause of its hold is done \(rh-01-base\)$/);
  assert.match(of('rh-11-two').what, /^released ticket rh-11-two: every cause of its hold is done \(rh-01-base, rh-02-also\)$/);
  for (const a of acts) assert.deepEqual([a.by, a.reversible], ['supervisor', true]);
  const order = added(first, second).filter((l) => l.file.startsWith('supervisor-')).map((l) => (l.type === 'act' ? `act ${l.refs?.[0]}` : `${l.type} ${l.id}`));
  for (const id of RELEASED) assert.ok(order.indexOf(`ticket ${id}`) > -1 && order.indexOf(`ticket ${id}`) < order.indexOf(`act ${id}`), `${id}: the release line, then its act: ${order.join(' | ')}`);
  const later = added(second, logFiles());
  assert.deepEqual(later.filter((l) => l.type === 'ticket' || (l.type === 'act' && l.class === 'clear-wait')), [], 'the next tick writes no release and no act');
});

test('C2: the release runs before observeFindings: a hold released at a tick is never counted', () => {
  assert.deepEqual(control, RELEASED, 'at that time, before the tick, both are artificial waits past the grace');
  const observed = added(first, logFiles()).filter((l) => l.type === 'observation' && l.kind === 'artificial-wait');
  assert.deepEqual(observed.map((l) => l.subject), [], 'no artificial-wait observation from either tick');
});

test('C3: every other hold is left alone: the owner\'s, a question\'s (Yes, No, defaulted), an open or failed cause, external:, no cause, a planner\'s, a chore\'s', () => {
  const now = added(first, logFiles());
  // every hold the kit touched, named at once: a wrong release of one never hides another's
  const touched = Object.entries(LEFT).filter(([id]) => typeof show(id).held !== 'string' || now.some((l) => (l.type === 'ticket' && l.id === id) || (l.type === 'act' && (l.refs ?? []).includes(id)))).map(([id, what]) => `${id} (${what})`);
  assert.deepEqual(touched, [], 'every other hold is still held, and no line names it');
});

test('C4: no other line changes: the log only grows, by the releases, their acts and the tick\'s own lines; depends_on, the goal\'s hold and the owner\'s lines are as they were', () => {
  const end = logFiles();
  for (const [f, text] of Object.entries(first)) assert.ok(end[f].startsWith(text), `${f}: every line before the tick is byte-identical`);
  const now = added(first, end);
  assert.deepEqual(now.filter((l) => l.by === 'owner'), [], 'no owner line');
  assert.deepEqual(now.filter((l) => l.type === 'goal'), [], "no goal line: the goal's drain stays");
  assert.deepEqual(now.filter((l) => l.type === 'ticket' && !RELEASED.includes(l.id)), [], 'no other ticket line');
  for (const [id, deps] of Object.entries(depsBefore)) assert.deepEqual(show(id).depends_on, deps, `${id}'s depends_on`);
  const g = JSON.parse(ok(['goal', 'show', P.G.lo]));
  assert.equal(g.hold?.mode, 'drain', 'the goal is still drained');
});

test('C5: no read writes: ready, status, waits, moves and metrics leave the log\'s bytes as they were', () => {
  assert.deepEqual(reads, before0, 'the log after the reads');
  // the setup's lines can lie in two months' parts (one is dated a minute back), so every supervisor part is read
  const sup = Object.entries(before0).filter(([f]) => f.startsWith('supervisor-')).map(([, text]) => text).join('');
  for (const id of RELEASED) assert.ok(sup.includes(`"id":"${id}"`), `${id} was held before the tick`);
});

test('C6: clear-wait has plain words and is the kit\'s own constitutional class', () => {
  const d = JSON.parse(ok(['dashboard-data']));
  assert.equal(d.class_words['clear-wait'], 'Clearing a wait that is not real');
  const r = run(['act', '--class', 'clear-wait', '--refs', 'rh-24-open', '--', 'a probe of the class']);
  assert.equal(r.status, 0, r.err);
  assert.doesNotMatch(r.err, /not in constitution\.md/, 'constitutional: no warning');
});
