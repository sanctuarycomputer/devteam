// kit-1685: artificial waits past the 6 h grace: the findings (metrics, observe-metrics), the fleet's
// count (waits --artificial --count) and the machine's (--box), and a goal's check reading it.
// The clock is frozen at times read from the fixture's own log (lib/freeze-clock.mjs), never slept to
// or raced. HOME is a folder of its own; nothing here starts a hub, a dashboard or a tmux session; every
// run this file starts itself has a timeout.
// Run: env -u TMUX node --test --test-concurrency=2 test/artificial-wait-count.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PORTS, kit, testDir } from './lib/kit.mjs';
import { H, orderProject } from './lib/graph-order.mjs';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'awc-home-'));
process.env.HOME = HOME; // the fixture's runs take it from here
process.env.DEVTEAM_HUB_PORT = String(PORTS + 1); // names ~/.devteam/repos-<port>; nothing listens on it
after(() => fs.rmSync(HOME, { recursive: true, force: true }));
const REPOS = path.join(HOME, '.devteam', `repos-${PORTS + 1}`);
const DAY = 24 * H;
const FREEZE = `--import=${pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs'))}`;

let P, F, DT;
// one run of the fixture's kit, its clock pinned at ms when given
const run = (args, { at = null, env = {} } = {}) => {
  const e = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }), ...(at === null ? {} : { NODE_OPTIONS: FREEZE, DEVTEAM_TEST_FREEZE_AT: new Date(at).toISOString() }), ...env };
  delete e.DEVTEAM_SUPERVISOR;
  const r = spawnSync(process.execPath, [DT, ...args], { cwd: F.old, env: e, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' });
  assert.equal(r.error, undefined, `${args.join(' ')}: ${r.error?.message}`);
  return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
};
const ok = (args, o) => { const r = run(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
const add = (id, goal, file, depends_on = []) => P.ticket(id, goal, [`src/${file}.js`], { serves: [`${goal.toUpperCase()}-S1`], depends_on });
const set = (id, body) => P.sup(['ticket', 'set', id, '--json', JSON.stringify(body)]);
const sinceOf = (id, ref) => { const w = JSON.parse(ok(['waits', id, '--json'])).tickets[0].waits.find((x) => x.ref === ref); assert.ok(w, `${id} waits on ${ref}`); return Date.parse(w.since); };
const findings = (at) => JSON.parse(ok(['metrics', '--json'], { at })).findings.filter((x) => x.kind.startsWith('artificial-wait'));
const count = (at, days = 7) => ok(['waits', '--artificial', '--count', '--days', String(days)], { at }).split('\n').pop();
const observed = () => P.lines().filter((l) => l.type === 'observation' && l.kind === 'artificial-wait');

let order, stale; // when web-11's order-edge and web-22's superseded-edge began
before(() => {
  P = orderProject('awc', { hi: 1, lo: 5 });
  F = P.F;
  DT = path.join(F.old, 'docs/devteam/scripts/devteam.mjs');
  add('web-03-open', 'hi', 'open');
  add('web-10-lodep', 'lo', 'o');
  add('web-11-order', 'hi', 'o', ['web-10-lodep']);
  add('web-12-mixed', 'hi', 'o', ['web-10-lodep', 'web-03-open']); // an order-edge and a real dependency
  add('web-20-super', 'hi', 'super');
  add('web-21-new', 'hi', 'new');
  add('web-22-stale', 'hi', 'stale', ['web-20-super']);
  set('web-20-super', { superseded_by: 'web-21-new' });
  order = sinceOf('web-11-order', 'web-10-lodep');
  stale = sinceOf('web-22-stale', 'web-20-super');
  assert.ok(stale > order, 'the superseded edge began later');
});

test('C1: an artificial wait is found at 6 h from its since and not a millisecond before; never on a ticket with a real wait', () => {
  assert.deepEqual(findings(order + 6 * H - 1), [], 'a millisecond under the grace: nothing');
  const one = findings(order + 6 * H);
  const low = one.filter((x) => x.kind === 'artificial-wait');
  assert.deepEqual(low.map((x) => [x.subject, x.key, x.severity]), [['web-11-order', 'order-edge', 'low']]);
  assert.match(low[0].suggestion, /waits web-11-order shows it; the supervisor rules on it/);
  const both = findings(stale + 6 * H);
  assert.deepEqual(both.filter((x) => x.kind === 'artificial-wait').map((x) => [x.subject, x.key]).sort(), [['web-11-order', 'order-edge'], ['web-22-stale', 'superseded-edge']]);
});

test('C2: one medium artificial-waits for the fleet names the count and the oldest, and its fix says where to look and who rules', () => {
  const all = findings(stale + 6 * H).filter((x) => x.kind === 'artificial-waits');
  assert.deepEqual(all.map((x) => [x.subject, x.severity]), [['graph', 'medium']]);
  assert.match(all[0].detail, /^2 artificial waits past the grace on 2 tickets; the oldest: web-11-order on web-10-lodep \(order-edge\) since /);
  assert.ok(all[0].detail.endsWith(new Date(order).toISOString()), all[0].detail);
  assert.match(all[0].suggestion, /devteam\.mjs waits --artificial /);
  assert.match(all[0].suggestion, /the supervisor rules on each/);
});

test('C12: the findings and the count read artificialPast, and agree at every age', () => {
  for (const at of [order + 6 * H - 1, order + 6 * H, stale + 6 * H - 1, stale + 6 * H, stale + 30 * H]) {
    const found = findings(at).filter((x) => x.kind === 'artificial-wait').flatMap((x) => x.key.split('+'));
    assert.equal(count(at), String(found.length), `at ${new Date(at).toISOString()}`);
  }
  const src = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const body = (name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, `${name} is in devteam.mjs`); return src.slice(i, src.indexOf('\n}\n', i)); };
  for (const name of ['collectMetrics', 'cmdWaits']) assert.match(body(name), /\bartificialPast\(now\)/, `${name} reads artificialPast`);
});

test('C3: DOMAIN_OF_KIND lists both kinds', () => {
  const src = fs.readFileSync(path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const table = src.slice(src.indexOf('\nconst DOMAIN_OF_KIND = {'), src.indexOf('\n};', src.indexOf('\nconst DOMAIN_OF_KIND = {')));
  for (const k of ['artificial-wait', 'artificial-waits']) assert.match(table, new RegExp(`[' ]${k}[' ]`), `the table names ${k}`);
});

test('C4: waits --artificial lists only the tickets that wait on nothing real', () => {
  const ids = JSON.parse(ok(['waits', '--artificial', '--json'])).tickets.map((t) => t.id);
  assert.deepEqual(ids, ['web-11-order', 'web-22-stale']);
  assert.match(ok(['waits', '--artificial']), /^web-11-order {2}artificial$/m);
  assert.equal(ok(['waits', 'web-12-mixed', '--artificial']), "web-12-mixed doesn't wait artificially");
});

test('C5, C6: observe-metrics records each ticket\'s finding once a day; two cleared since and one open count 3', () => {
  const T = stale + 6 * H;
  ok(['observe-metrics'], { at: T });
  const keys = () => observed().map((l) => l.source_key).sort();
  const two = ['metrics:artificial-wait:web-11-order:order-edge', 'metrics:artificial-wait:web-22-stale:superseded-edge'];
  assert.deepEqual(keys(), two);
  ok(['observe-metrics'], { at: T + H });
  assert.deepEqual(keys(), two, 'an hour later: none again');
  assert.equal(count(T + H), '2', 'open and observed is one wait, not two');
  // the same finding written by another writer, or by the supervisor by hand, is no observation of metrics'
  const foreign = (by, ticket, o, file) => F.hand(by, { type: 'observation', source: 'metrics', subject: ticket, kind: 'artificial-wait', detail: 'x', severity: 1, source_key: `metrics:artificial-wait:${ticket}:order-edge`, ...o }, 0, file);
  foreign('web-03-open', 'web-03-open', { detector: 'metrics' }, 'web-03-open.jsonl');
  foreign('supervisor', 'web-12-mixed', {});
  assert.equal(count(T + H), '2', 'only what metrics observed counts');
  // both cleared: the edge gets its why, the stale edge goes
  set('web-11-order', { depends_why: { 'web-10-lodep': 'uses its parser' } });
  set('web-22-stale', { depends_on: [] });
  assert.deepEqual(findings(T + H), [], 'nothing waits artificially now');
  assert.equal(ok(['waits', '--artificial']), 'no open ticket waits artificially');
  assert.deepEqual(JSON.parse(ok(['waits', '--artificial', '--json'])), { tickets: [] });
  assert.equal(count(T + H), '2', 'cleared, and still counted in the window');
  // a third, open, never observed
  add('web-30-late', 'hi', 'o', ['web-10-lodep']);
  const late = sinceOf('web-30-late', 'web-10-lodep');
  assert.equal(count(late + 6 * H - 1), '2', 'under the grace: not counted');
  assert.equal(count(late + 6 * H), '3');
  assert.equal(ok(['waits', '--artificial', '--count'], { at: late + 6 * H }).split('\n').pop(), '3', '7 days is the default');
  assert.equal(count(T + 7 * DAY), '3', 'the observations are 7 days old: in the window');
  assert.equal(count(T + 7 * DAY + 1000), '1', 'past it: only the open one');
  assert.equal(count(T + 7 * DAY + 1000, 8), '3', 'a longer window holds them');
  // two kinds on one ticket are two waits
  add('web-31-both', 'hi', 'o', ['web-10-lodep', 'web-20-super']);
  const bothAt = sinceOf('web-31-both', 'web-20-super') + 6 * H;
  assert.equal(findings(bothAt).find((x) => x.subject === 'web-31-both').key, 'order-edge+superseded-edge');
  assert.equal(count(bothAt), '5');
});

test('C11: the flags are refused where they mean nothing', () => {
  for (const [args, why] of [
    [['waits', '--count'], /waits --artificial --count/],
    [['waits', '--artificial', '--box'], /--box goes with --count/],
    [['waits', '--artificial', '--days', '7'], /--days goes with --count/],
    [['waits', '--artificial', 'web-11-order'], /--artificial takes no value/],
    [['waits', 'web-11-order', '--artificial', '--count'], /no ticket id/],
    [['waits', '--artificial', '--count', '--json'], /no --json/],
    [['waits', '--artificial', '--count', 'web-11-order'], /--count takes no value/],
    [['waits', '--artificial', '--count', '--box', 'x'], /--box takes no value/],
    ...['0', '1.5', 'x', '366'].map((d) => [['waits', '--artificial', '--count', '--days', d], /--days is a whole number of days, 1 to 365/]),
    [['waits', '--artificial', '--count', '--days'], /--days is a whole number of days, 1 to 365/],
  ]) {
    const r = run(args);
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.out}`);
    assert.match(r.err, why);
    assert.equal(r.out, '');
  }
});
