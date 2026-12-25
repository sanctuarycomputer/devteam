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
import { kitFileOf } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const body = (name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, `${name} is in devteam.mjs`); return src.slice(i, src.indexOf('\n}\n', i)); };
  for (const name of ['collectMetrics', 'cmdWaits']) assert.match(body(name), /\bartificialPast\(now\)/, `${name} reads artificialPast`);
});

test('C3: DOMAIN_OF_KIND lists both kinds', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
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
  // and observed in one line, they are still two, open or cleared
  ok(['observe-metrics'], { at: bothAt });
  assert.ok(observed().some((l) => l.source_key === 'metrics:artificial-wait:web-31-both:order-edge+superseded-edge'), 'one observation names both kinds');
  assert.equal(count(bothAt), '5', 'open and observed, two kinds are two waits');
  set('web-31-both', { depends_on: [] });
  assert.equal(count(bothAt), '5', 'cleared, the one observation still counts as two waits');
});

// A stand-in fleet on the machine's list: its kit runs body, after writing what it was given
let n = 0;
const fleet = (body) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(HOME, `fleet-${++n}-`)));
  const dir = path.join(root, 'docs/devteam/scripts');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'devteam.mjs'), `import fs from 'node:fs';\nfs.writeFileSync(new URL('./ran.json', import.meta.url), JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), ours: Object.keys(process.env).filter((k) => k.startsWith('DEVTEAM_') || k.startsWith('GIT_') || k === 'TMUX_PANE') }));\n${body}\n`);
  return root;
};
const list = (...roots) => {
  fs.rmSync(REPOS, { recursive: true, force: true });
  fs.mkdirSync(REPOS, { recursive: true });
  roots.forEach((r, i) => fs.writeFileSync(path.join(REPOS, `${i}.json`), typeof r === 'string' ? JSON.stringify({ root: r, at: new Date().toISOString() }) : r.raw));
};
const BOX = ['waits', '--artificial', '--count', '--days', '7', '--box'];
const refused = (names, env) => {
  const r = run(BOX, { env });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.out, '', 'no number on stdout');
  for (const x of names) assert.ok(r.err.includes(x), `${x} is named: ${r.err}`);
  return r.err;
};

test('C7: --box asks each listed fleet\'s own kit, at its root with no DEVTEAM_* of ours, and prints the sum', () => {
  const a = fleet('console.log("a line before\\n2");'), b = fleet('console.log(3);');
  list(a, b);
  assert.equal(ok(BOX, { env: { TMUX_PANE: '%99', GIT_DIR: path.join(F.old, '.git'), GIT_WORK_TREE: F.old } }), '5');
  for (const root of [a, b]) assert.deepEqual(JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/scripts/ran.json'), 'utf8')), { args: ['waits', '--artificial', '--count', '--days', '7'], cwd: root, ours: [] });
  list(a, b, a);
  assert.equal(ok(BOX), '5', 'two records of one project count once');
  const link = path.join(HOME, 'a-by-another-path');
  fs.symlinkSync(a, link);
  list(a, b, link);
  assert.equal(ok(BOX), '5', 'one project by two paths counts once');
  // a stray (a root in a scratchpad), which only the machine's own list has: no DEVTEAM_HUB_PORT
  const own = path.join(HOME, '.devteam', 'repos-4320');
  const stray = path.join(HOME, 'scratchpad', 'x');
  fs.cpSync(a, stray, { recursive: true });
  fs.mkdirSync(own, { recursive: true });
  [a, b, stray].forEach((root, i) => fs.writeFileSync(path.join(own, `${i}.json`), JSON.stringify({ root })));
  assert.equal(ok(BOX, { env: { DEVTEAM_HUB_PORT: undefined } }), '5', 'a stray is no project');
});

test('C8: a fleet that can\'t be counted is named on stderr, with exit 1 and no number', () => {
  const good = fleet('console.log(3);');
  const fails = fleet('console.log(3); console.error("it broke"); process.exitCode = 1;');
  const lacks = fleet('console.error(\'devteam: unknown command "waits"\'); process.exit(1);');
  const older = fleet('console.log("web-1  artificial\\n  artificial order-edge web-2 since 2026-12-13T10:00:00.000Z: words");'); // kit-1684's waits, which ignores the flags
  const gone = path.join(HOME, 'no-such-fleet');
  list(good, fails);
  assert.ok(!refused([fails, 'it broke']).includes(good), 'the one that answered is not named');
  list(good, lacks);
  refused([lacks]);
  list(good, older);
  refused([older, 'no count']);
  for (const digits of [26, 400]) {
    const huge = fleet(`console.log('${'9'.repeat(digits)}');`);
    list(good, huge);
    refused([huge, 'no count']);
  }
  list(good, gone);
  refused([`${gone}: the folder is gone`]);
  const bare = fs.realpathSync(fs.mkdtempSync(path.join(HOME, 'bare-')));
  list(good, bare);
  refused([`${bare}: has no kit at docs/devteam/scripts/devteam.mjs`]);
  const crashes = fleet('throw new TypeError("a bad log line");');
  list(good, crashes);
  refused([`${crashes}: its kit failed (exit 1): TypeError: a bad log line`]);
  list(good, { raw: '{ half' });
  refused(['1.json']);
  list();
  refused([REPOS]);
});

test('C9: a fleet whose kit hangs is cut off, named, and there is no number', () => {
  const hang = () => fleet('setTimeout(() => {}, 150000);'); // ends by itself, should nothing cut it off
  const one = hang();
  list(one);
  refused([one, "didn't answer"], { DEVTEAM_WAITS_BOX_TIMEOUT_MS: '3000' });
  // all of them together have 2.8 times one's limit: the last is not asked, and still named
  const four = [hang(), hang(), hang(), hang()];
  list(...four);
  refused([...four, `${[...four].sort().at(-1)}: not asked`], { DEVTEAM_WAITS_BOX_TIMEOUT_MS: '2000' });
});

test('C10: goal reading --run records the box count when it is the goal\'s check', () => {
  list(fleet('console.log(2);'), fleet('console.log(3);'));
  P.sup(['goal', 'set', F.goal, '--check', `'${process.execPath}' docs/devteam/scripts/devteam.mjs ${BOX.join(' ')}`]);
  assert.match(ok(['goal', 'reading', F.goal, '--run']), /^recorded 5 for /);
  const r = P.lines().filter((l) => l.type === 'observation' && l.kind === 'reading' && l.subject === F.goal).at(-1);
  assert.equal(r.measure.value, 5);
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

test('C15: waits reads git once a question, as ready does: fewer git runs, the same words, and nothing written', () => {
  const bin = path.join(HOME, 'bin');
  const calls = path.join(HOME, 'git-calls.txt');
  const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8', timeout: 10000 }).stdout.trim();
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'git'), `#!/bin/sh\necho x >> '${calls}'\nexec '${real}' "$@"\n`, { mode: 0o755 });
  const at = order + 6 * H;
  const reads = [['waits'], ['waits', '--json'], ['waits', '--artificial'], ['waits', '--artificial', '--count'], ['waits', 'web-12-mixed']];
  // every read's words and git runs, with the caches warm (the first read fills run/cache)
  const readAll = () => {
    ok(['waits'], { at });
    fs.writeFileSync(calls, '');
    const said = reads.map((a) => run(a, { at, env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, DEVTEAM_TEST_READ_CACHE_TRACE: '1' } }));
    return { said, git: cliRead(fs.readFileSync, fs, calls, 'utf8').length / 2 };
  };
  // everything the project holds but git's own files and the kit's read cache; with its time, as a file
  // written again with the same words is written too
  const tree = () => {
    const files = [];
    const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.name === '.git' || p.endsWith('docs/devteam/run/cache')) continue; if (e.isDirectory()) walk(p); else files.push([path.relative(F.old, p), fs.statSync(p).mtimeMs, cliRead(fs.readFileSync, fs, p, 'utf8')]); } };
    walk(F.old);
    return files.sort((x, y) => x[0].localeCompare(y[0]));
  };
  const before = tree();
  const now = readAll();
  assert.deepEqual(tree(), before, 'no file of the project changed');
  for (const r of now.said) { assert.equal(r.status, 0, r.err); assert.doesNotMatch(r.err, /log write/); }
  // the same kit with waits out of GIT_READ_ONLY, asking git afresh each time
  // in the script of the kit that declares GIT_READ_ONLY (kit-line@1: devteam.mjs at the source, a module in the package)
  const kf = kitFileOf(path.join(F.old, 'docs/devteam'), 'const GIT_READ_ONLY = new Set([');
  const src = cliRead(fs.readFileSync, fs, kf, 'utf8');
  const out = src.replace(/^((?:export )?const GIT_READ_ONLY = new Set\(\[.*?), 'waits'/m, '$1');
  assert.notEqual(out, src, 'waits is in GIT_READ_ONLY');
  let live;
  try {
    fs.writeFileSync(kf, out);
    live = readAll();
  } finally { fs.writeFileSync(kf, src); }
  assert.deepEqual(now.said.map((r) => r.out), live.said.map((r) => r.out), 'the same words either way');
  assert.ok(now.git < live.git, `fewer git runs: ${now.git}, not under ${live.git}`);
});
