// kit-2384: a command takes back the folded log an earlier one kept (run/cache/fold-state.json) and folds only the
// lines appended since. Every check here compares whole states with a full fold made in the same process, hidden
// properties and undefined keys included, and counts what was parsed and loaded, so a full fold can't hide a
// kept state that is wrong, nor a kept state one that was never used. Checks are named as in the ticket's spec.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { bareProject, write, line, REAL_GIT } from './lib/kit.mjs';

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fold-cache-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));

// Text with key order, undefined values, Maps and every hidden property at every depth, which JSON leaves out.
// The driver has the same function: its source is written there.
function dump(v) {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (v instanceof Map) return `Map(${[...v].map(([k, x]) => `${JSON.stringify(k)}=>${dump(x)}`).join(',\n')})`;
  const own = Object.entries(Object.getOwnPropertyDescriptors(v)).filter(([k]) => !(Array.isArray(v) && k === 'length'));
  const all = own.map(([k, d]) => `${d.enumerable ? '' : '#'}${k}:${'value' in d ? dump(d.value) : 'getter'}`).join(',');
  return Array.isArray(v) ? `[${v.length}|${all}]` : `{${all}}`;
}

// ---- what runs in the fixture's process ----

// Loaded with node --import, before any kit module: counts the log lines parsed, the store's opens, loads and
// writes, and the reads of the kit's own modules. COUNTS names a file to write them to as the process exits.
const COUNTS_MJS = `
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const real = { open: fs.openSync, read: fs.readSync, file: fs.readFileSync, rename: fs.renameSync, close: fs.closeSync, write: fs.writeFileSync };
const isStore = (p) => typeof p === 'string' && p.endsWith('/run/cache/fold-state.json');
const fds = new Map();
const c = { parsed: 0, opens: 0, bytes: 0, head: 0, writes: 0, lib: [] };
export const counts = { real, isStore, afterOpen: null,
  reset() { Object.assign(c, { parsed: 0, opens: 0, bytes: 0, head: 0, writes: 0, lib: [] }); },
  get() { return { ...c, lib: [...c.lib], stateLoaded: c.bytes > c.head + 65536 }; } };
globalThis.__counts = counts;
const parse = JSON.parse;
JSON.parse = function (text, ...rest) { if (typeof text === 'string' && text.startsWith('{"v":1,"id"')) c.parsed++; return parse(text, ...rest); };
// Node's readFileSync opens its file through fs.openSync, so these calls are made with the counting off
let off = false;
const plainFile = (...a) => { const was = off; off = true; try { return real.file(...a); } finally { off = was; } };
const headOf = (p) => { try { return plainFile(p).indexOf(10) + 1; } catch { return 0; } };
fs.openSync = function (p, ...rest) {
  const fd = real.open(p, ...rest);
  fds.delete(fd);
  if (off) return fd;
  if (isStore(p)) { c.opens++; c.head = headOf(p); fds.set(fd, p); }
  counts.afterOpen?.(p, fd);
  return fd;
};
fs.closeSync = function (fd) { fds.delete(fd); return real.close(fd); };
fs.readSync = function (fd, ...rest) { const n = real.read(fd, ...rest); if (fds.has(fd)) c.bytes += n; return n; };
fs.readFileSync = function (p, ...rest) {
  const b = plainFile(p, ...rest);
  if (off) return b;
  if (isStore(p)) { c.opens++; c.head = headOf(p); }
  if (isStore(p) || fds.has(p)) c.bytes += b.length;
  if (typeof p === 'string' && /\\/docs\\/devteam\\/scripts\\/lib\\/.*\\.mjs$/.test(p)) c.lib.push(p.split('/scripts/')[1]);
  return b;
};
fs.renameSync = function (a, b) { const r = real.rename(a, b); if (isStore(b)) c.writes++; return r; };
syncBuiltinESMExports();
if (process.env.COUNTS) process.on('exit', () => real.write(process.env.COUNTS, JSON.stringify(counts.get())));
`;

// node --import counts.mjs driver.mjs <steps.json> <out.json>, in the project's folder: runs each step in one process.
const DRIVER_MJS = `
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const { counts } = globalThis.__counts ? { counts: globalThis.__counts } : {};
const [, , stepsFile, outFile] = process.argv;
const scripts = path.join(process.cwd(), 'docs/devteam/scripts');
process.argv = [process.argv[0], path.join(scripts, 'cli.mjs'), 'questions'];
const lib = (f) => import(pathToFileURL(path.join(scripts, 'lib', f)));
const state = await lib('state.mjs');
await state.init();
const sync = await lib('log-sync.mjs'), panes = await lib('panes.mjs'), log = await lib('log.mjs');
const setMain = [state, sync, panes, log].map((m) => m.setMainRefCache).find(Boolean);
(await lib('base.mjs')).setDieThrows(true);
${dump.toString()}
const PARTS = ['objects', 'ignored', 'holdLines', 'errors', 'unknown', 'tails', 'span', 'byType'];
const shown = (r) => dump(Object.fromEntries(PARTS.map((k) => [k, r[k]])));
const fresh = () => { sync.dropLogCache(); setMain(undefined); counts.reset(); return sync.readLog(); };
let last = null;
const realNow = Date.now;
const steps = {
  read() { last = fresh(); const c = counts.get(); return { state: shown(last), counts: c }; },
  lines() { try { return { lines: dump(last.lines), counts: counts.get() }; } catch (e) { return { stopped: String(e.message ?? e) }; } },
  full(s) {
    const aside = s.store + '.aside', had = fs.existsSync(s.store), role = process.env.DEVTEAM_ROLE;
    if (had) counts.real.rename(s.store, aside);
    process.env.DEVTEAM_ROLE = 'operator';
    try { const r = fresh(); return { state: shown(r), lines: dump(r.lines), counts: counts.get() }; }
    finally { if (role === undefined) delete process.env.DEVTEAM_ROLE; else process.env.DEVTEAM_ROLE = role; if (had) counts.real.rename(aside, s.store); }
  },
  // the whole log in two halves, the last n lines folded onto the rest's state, beside one fold of every line
  fold(s) {
    const lines = () => fs.readdirSync(s.dir).sort().flatMap((f) => log.parseLines(fs.readFileSync(path.join(s.dir, f), 'utf8'), f, { validate: false }).lines)
      .sort((a, b) => a.at.localeCompare(b.at) || a.__file.localeCompare(b.__file) || a.__line - b.__line);
    const a = log.fold(lines().slice(0, -s.last), null), k = a.keep ?? {};
    const from = { objects: a.objects, ignoredNew: a.ignored.slice(0, k.ignoredNew), ignoredSet: a.ignored.slice(k.ignoredNew), holdLines: a.holdLines, span: a.span, ranks: k.ranks, aliases: k.aliases };
    const on = log.fold(lines().slice(-s.last), from), full = log.fold(lines());
    return { kept: k.clock, on: dump(on), full: dump(full), clock: [on.keep?.clock, full.keep?.clock] };
  },
  async codeKey() { return { code: (await lib('fold-cache.mjs')).codeKey() }; },
  append(s) { fs.mkdirSync(path.dirname(s.file), { recursive: true }); fs.appendFileSync(s.file, s.text); return {}; },
  write(s) { fs.writeFileSync(s.file, s.text); return {}; },
  now(s) { const at = Date.parse(s.at); Date.now = s.at ? () => at : realNow; return {}; },
  // once the store is next opened, another process's store takes its place
  swapAfterHead(s) { counts.afterOpen = (p) => { if (!counts.isStore(p)) return; counts.afterOpen = null; fs.copyFileSync(s.from, s.from + '.now'); counts.real.rename(s.from + '.now', s.store); }; return {}; },
  // once a file was looked at (is it a file?), it is gone before it is opened, as in a checkout being updated
  goneOnLook(s) {
    const stat = fs.statSync;
    fs.statSync = (p, o) => { const r = stat(p, o); if (p === s.file && !o?.bigint) { fs.statSync = stat; counts.real.rename(p, p + '.gone'); } return r; };
    return {};
  },
  // once a file is next opened, and before it is read, another process appends to it
  growOnOpen(s) { counts.afterOpen = (p) => { if (p !== s.file) return; counts.afterOpen = null; fs.appendFileSync(p, s.text); }; return {}; },
  // once the writer has made its temp file, another process's takes its place
  swapTemp(s) { counts.afterOpen = (p) => { if (p !== s.store + '.tmp') return; counts.afterOpen = null; fs.unlinkSync(p); fs.writeFileSync(p, 'another writer'); }; return {}; },
};
const out = [];
for (const s of JSON.parse(fs.readFileSync(stepsFile, 'utf8'))) out.push(await steps[s.do](s));
counts.real.write(outFile, JSON.stringify(out));
process.exit(0);
`;
const countsFile = path.join(base, 'counts.mjs'), driverFile = path.join(base, 'driver.mjs');
write(countsFile, COUNTS_MJS);
write(driverFile, DRIVER_MJS);

// ---- processes: at most two at once, each with a limit that stops everything it started ----

let running = 0;
const waiting = [];
async function start(file, args, { cwd, env, limit = 60000 }) {
  if (running >= 2) await new Promise((go) => waiting.push(go));
  running++;
  try {
    return await new Promise((resolve, reject) => {
      const p = spawn(file, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '', stderr = '', late = false;
      const stop = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} };
      const timer = setTimeout(() => { late = true; stop(); }, limit);
      p.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
      p.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
      p.on('error', (e) => { clearTimeout(timer); reject(e); });
      p.on('close', (status) => { clearTimeout(timer); stop(); if (late) reject(new Error(`no exit in ${limit} ms: ${args.join(' ').slice(0, 200)}\n${stderr}`)); else resolve({ status, stdout, stderr }); });
    });
  } finally { running--; waiting.shift()?.(); }
}

// ---- the project ----

const T0 = Date.parse('2026-12-20T00:00:00.000Z');
const at = (min, ms = 0) => new Date(T0 + min * 60000 + ms).toISOString();
let serial = 0;
const id = (prefix, by) => `${prefix}-20261220-${String(++serial).padStart(9, '0')}-${by}`;
const UP = id('g', 'supervisor'), G1 = id('g', 'supervisor'), G2 = id('g', 'supervisor'), Q1 = id('q', 'supervisor'), QP = id('q', 'plan-feat-one'), TH = id('t', 'owner');
const FILE = { supervisor: 'supervisor-2026-12.jsonl', owner: 'owner-2026-12.jsonl', 'plan-feat-one': 'plan-feat-one-2026-12.jsonl' };
const obs = (when, text = 'x', by = 'supervisor') => ({ id: id('o', by), type: 'observation', op: 'new', at: when, by, kind: 'note', detail: text });
const ask = (when, more = {}) => ({ id: id('q', 'supervisor'), type: 'question', op: 'new', at: when, by: 'supervisor', kind: 'clarification', question: 'Which one?', ...more });
const plannerAsk = (when, more = {}) => ({ id: id('q', 'plan-feat-one'), type: 'question', op: 'new', at: when, by: 'plan-feat-one', kind: 'clarification', question: 'Whose is it?', ticket: 'feat-two-01-other', default: 'Ours', deadline: new Date(Date.parse(when) + 3600000).toISOString(), ...more });
const goalSet = (when, goal, more, by = 'supervisor') => ({ id: goal, type: 'goal', op: 'set', at: when, by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), ...more });
const move = (op, mode = 'park') => ({ hold: { mode, fleet: op, move: true, prior: { mode: 'run' } } });
const LAST = 720 + 400; // the minute of the kept part's last line

// The kept part: everything JSON or a careless rule could lose is in it.
function keptLines() {
  const op = id('a', 'supervisor'), alone = id('a', 'supervisor');
  const s = (o) => ({ ...o, by: 'supervisor' });
  return [
    s({ id: UP, type: 'goal', op: 'new', at: at(1), title: 'Upkeep', kind: 'upkeep' }),
    s({ id: G1, type: 'goal', op: 'new', at: at(1, 1), title: 'One' }),
    s({ id: G2, type: 'goal', op: 'new', at: at(1, 2), title: 'Two' }),
    s({ id: 'feat-one', type: 'feature', op: 'new', at: at(1, 3), title: 'One' }),
    s({ id: 'feat-two', type: 'feature', op: 'new', at: at(1, 4), title: 'Two' }),
    s({ id: 'feat-two-01-other', type: 'ticket', op: 'new', at: at(1, 5), title: 'Another feature\'s', feature: 'feat-two' }),
    { id: TH, type: 'thread', op: 'new', at: at(1, 6), by: 'owner', channel: 'dashboard', title: 'A thread' },
    { id: id('u', 'owner'), type: 'turn', op: 'new', at: at(1, 7), by: 'owner', channel: 'dashboard', thread: TH, text: 'First words' },
    // asked unrated, rated after: __asked keeps an undefined
    ask(at(2), { id: Q1 }),
    s({ id: Q1, type: 'question', op: 'set', at: at(2, 1), stake: 1 }),
    // a fleet move, undone past its six hours, with a goal line between
    goalSet(at(3), G1, move(op)), goalSet(at(3, 1), G2, move(op)), goalSet(at(3, 2), UP, move(op)),
    goalSet(at(500), G1, { title: 'One, renamed' }),
    ...[G1, G2, UP].map((g, i) => goalSet(at(603, i), g, { hold: { mode: 'run', undoes: op } })),
    // a move line on Upkeep alone, settled by the goal line after it
    goalSet(at(610), UP, move(alone)),
    goalSet(at(611), G2, { title: 'Two, renamed' }),
    // a planner's question about another feature's ticket
    plannerAsk(at(612), { id: QP }),
    ...Array.from({ length: 400 }, (_, i) => obs(at(720 + i + 1), i === 250 ? `é and 日本 ${'x'.repeat(780)}` : `${i} ${'x'.repeat(790)}`)),
  ];
}

const git = (cwd, ...args) => execFileSync(REAL_GIT, ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let made = null;
// One project is made for the file, with its log landed up to the 300th observation and live to the last; each test has a copy.
function template() {
  if (made) return made;
  const root = bareProject(base, 'template');
  const texts = {};
  let n = 0;
  for (const o of keptLines()) {
    const f = FILE[o.by];
    texts[f] ??= { live: '', landed: '' };
    texts[f].live += line(o);
    if (++n <= 320) texts[f].landed += line(o);
  }
  for (const [f, t] of Object.entries(texts)) {
    write(path.join(root, 'docs/devteam/run/log', f), t.live);
    write(path.join(root, 'docs/devteam/project/log', f), t.landed);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'the project');
  git(base, 'clone', '-q', '--bare', root, path.join(base, 'origin.git'));
  git(root, 'remote', 'add', 'origin', path.join(base, 'origin.git'));
  git(root, 'fetch', '-q', 'origin');
  return (made = root);
}
let copies = 0;
function project(t, { remote = true, main = true } = {}) {
  const dir = path.join(base, `p${++copies}`);
  const root = path.join(dir, 'repo');
  fs.cpSync(template(), root, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  if (!remote) git(root, 'remote', 'remove', 'origin');
  if (!main) git(root, 'branch', '-m', 'main', 'work');
  const P = {
    root, dir, live: path.join(root, 'docs/devteam/run/log'), landed: path.join(root, 'docs/devteam/project/log'), cache: path.join(root, 'docs/devteam/run/cache'),
    store: path.join(root, 'docs/devteam/run/cache/fold-state.json'), home: path.join(dir, 'home'),
    // the next second's time, after every line so far
    next: () => at(LAST, 1000 * ++P.tick), tick: 0,
    file: (o) => path.join(P.live, FILE[o.by] ?? `${o.by}.jsonl`),
    put: (o, { file } = {}) => { fs.appendFileSync(file ?? P.file(o), line(o)); return o; },
    env: (more = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX|XDG_|NODE_OPTIONS|NODE_TEST)/.test(k))), HOME: P.home, DEVTEAM_HUB_PORT: '4999', ...more }),
    run: async (steps, { env = {}, cwd = root, node = process.execPath } = {}) => {
      const k = `${path.join(dir, 'run')}-${++P.runs}`;
      write(`${k}.json`, JSON.stringify(steps.map((s) => ({ store: P.store, ...(typeof s === 'string' ? { do: s } : s) }))));
      const r = await start(node, ['--import', countsFile, driverFile, `${k}.json`, `${k}.out`], { cwd, env: P.env(env) });
      assert.equal(r.status, 0, `the driver failed: ${r.stderr.slice(0, 3000)}`);
      return JSON.parse(fs.readFileSync(`${k}.out`, 'utf8'));
    },
    runs: 0,
    // a real kit command, with its counts
    command: async (args, { env = {}, node = process.execPath, imports = [] } = {}) => {
      const k = `${path.join(dir, 'cmd')}-${++P.runs}`;
      const r = await start(node, [...[countsFile, ...imports].flatMap((f) => ['--import', f]), path.join(root, 'docs/devteam/scripts/cli.mjs'), ...args], { cwd: root, env: P.env({ COUNTS: k, ...env }) });
      return { ...r, counts: JSON.parse(fs.readFileSync(k, 'utf8')) };
    },
  };
  fs.mkdirSync(P.home, { recursive: true });
  return P;
}

// Two states as text: equal, or the first place they differ.
function same(a, b, what) {
  if (a === b) return;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  assert.fail(`${what}: differs from a full fold at ${i} of ${a.length} and ${b.length}:\n  this ${a.slice(Math.max(0, i - 120), i + 160)}\n  full ${b.slice(Math.max(0, i - 120), i + 160)}`);
}
// A read, its lines and a full fold of the same log, in one process: the three agree, and the read's counts.
async function readSame(P, what, { before = [], ...o } = {}) {
  const [read, lines, full] = (await P.run([...before, 'read', 'lines', 'full'], o)).slice(before.length);
  same(read.state, full.state, what);
  assert.equal(lines.stopped, undefined, what);
  same(lines.lines, full.lines, `${what}, its raw lines`);
  return read.counts;
}
const bytesOf = (f) => (fs.existsSync(f) ? fs.readFileSync(f) : null);

// The shared start: a first read, which shows the kept part holds what it should.
let shownOnce = false;
async function started(t, o) {
  const P = project(t, o);
  const [full] = shownOnce ? [null] : await P.run(['full']);
  if (full) {
    const errors = full.state.slice(full.state.indexOf(',errors:['), full.state.indexOf(',byType:')).slice(0, 600);
    for (const [what, text] of Object.entries({ 'a hold with a hidden heldUntil': '#heldUntil:1', 'a question rated after it was asked': '__asked:{stake:undefined', 'a refused planner\'s question': 'a planner asks only about its own feature' })) assert.ok(full.state.includes(text), `the kept part has ${what}${errors}`);
    shownOnce = true;
  }
  P.first = await readSame(P, 'the first read');
  assert.ok(fs.existsSync(P.store), 'the first read leaves a store');
  return P;
}

// ---- the checks ----

test('the comparison sees what JSON leaves out', () => {
  const a = () => { const o = { x: 1, u: { k: undefined, z: 2 }, list: [{ h: 1 }] }; Object.defineProperty(o.list[0], 'heldUntil', { value: 5 }); return o; };
  assert.equal(dump(a()), dump(a()));
  const hidden = a(); hidden.list[0] = { h: 1 };
  const undef = a(); delete undef.u.k;
  const order = a(); order.u = { z: 2, k: undefined };
  for (const [what, v] of Object.entries({ hidden, undef, order })) assert.notEqual(dump(v), dump(a()), what);
});

test('the counters see a store opened, its head read, its state read, and one renamed into place', async () => {
  const dir = path.join(base, 'counted/run/cache'), store = path.join(dir, 'fold-state.json'), out = path.join(base, 'counted/out.json');
  write(store, `{"head":1}\n${'x'.repeat(400 * 1024)}\nend\n`);
  write(path.join(base, 'counted/go.mjs'), `
import fs from 'node:fs';
const [store, out] = process.argv.slice(2), c = globalThis.__counts, seen = {};
const look = (k, go) => { c.reset(); go(); const { opens, writes, stateLoaded } = c.get(); seen[k] = [opens, writes, stateLoaded]; };
const open = (n) => { const fd = fs.openSync(store, 'r'), b = Buffer.alloc(65536); for (let i = 0; i < n; i++) fs.readSync(fd, b, 0, b.length, null); fs.closeSync(fd); };
look('head', () => open(1));
look('state', () => open(7));
look('whole', () => fs.readFileSync(store));
look('renamed', () => { fs.copyFileSync(store, store + '.tmp'); fs.renameSync(store + '.tmp', store); });
fs.writeFileSync(out, JSON.stringify(seen));
`);
  const r = await start(process.execPath, ['--import', countsFile, path.join(base, 'counted/go.mjs'), store, out], { cwd: base, env: process.env });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { head: [1, 0, false], state: [1, 0, true], whole: [1, 0, true], renamed: [0, 1, false] });
});

test('fold goes on from a kept state, as one fold of every line', async (t) => {
  const P = project(t);
  const feature = (by, title) => P.put({ id: 'feat-one', type: 'feature', op: 'set', at: P.next(), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), title });
  feature('owner', 'The owner\'s title');
  const twice = P.put(obs(P.next(), 'once'));
  // the last 50: a new line set aside, a set line set aside by a kept rank, and a set on a kept object among them
  P.put({ ...twice, at: P.next(), detail: 'the same id again' });
  feature('supervisor', 'overridden');
  P.put({ id: Q1, type: 'question', op: 'set', at: P.next(), by: 'supervisor', stake: 3 });
  for (let i = 0; i < 47; i++) P.put(obs(P.next(), `more ${i}`));
  const [r] = await P.run([{ do: 'fold', dir: P.live, last: 50 }]);
  for (const why of ['duplicate id', 'overridden by a higher-ranked writer']) assert.ok(r.full.includes(why), `the log has a line set aside: ${why}`);
  same(r.on, r.full, 'folded in two halves');
  assert.deepEqual([r.kept, ...r.clock], [false, false, false], 'nothing in this log depends on the clock');
});

for (const [what, o] of Object.entries({ 'a remote': {}, 'no remote': { remote: false }, 'no main': { remote: false, main: false } })) {
  test(`A1 appends: only the new lines are parsed, in a project with ${what}`, async (t) => {
    const P = await started(t, o);
    const rounds = [
      () => { P.put(obs(P.next(), 'é and 日本')); fs.appendFileSync(P.file({ by: 'supervisor' }), 'not a line\n'); return 1; },
      () => { P.put({ id: id('u', 'owner'), type: 'turn', op: 'new', at: P.next(), by: 'owner', channel: 'dashboard', thread: TH, text: 'More' }); fs.appendFileSync(P.file({ by: 'owner' }), 'nor this\n'); return 1; },
      // a new month's file, of a writer that has one already
      () => { P.put(obs(P.next(), 'the new month'), { file: path.join(P.live, 'supervisor-2027-01.jsonl') }); P.put({ id: Q1, type: 'question', op: 'set', at: P.next(), by: 'supervisor', stake: 3 }); return 2; },
    ];
    let appended = 0;
    for (const [i, go] of rounds.entries()) {
      appended += go();
      const c = await readSame(P, `append ${i + 1}`);
      assert.equal(c.parsed, appended, `append ${i + 1}: only the lines appended since the store was written are parsed`);
      assert.equal(c.stateLoaded, true, `append ${i + 1}: the kept state was used`);
    }
  });
}

// A read that had to start over: the full fold's state, and the kept state never loaded.
async function startsOver(P, what, o) {
  const c = await readSame(P, what, o);
  assert.equal(c.stateLoaded, false, `${what}: the kept state is not loaded (${JSON.stringify(c)})`);
  return c;
}
const pin = (when) => ({ before: [{ do: 'now', at: when }] });
const headOf = (P) => JSON.parse(fs.readFileSync(P.store, 'utf8').split('\n', 1)[0]);
function setHead(P, change) {
  assert.ok(fs.existsSync(P.store), 'this check needs a kept store');
  const b = fs.readFileSync(P.store), head = headOf(P);
  change(head);
  fs.writeFileSync(P.store, Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), b.subarray(b.indexOf(10) + 1)]));
}
const edit = (file, from, to) => { const s = fs.readFileSync(file, 'utf8'); assert.ok(s.includes(from), `${file} has ${from}`); fs.writeFileSync(file, s.replace(from, to)); };
const SUP = (P) => path.join(P.live, FILE.supervisor);
const sameStore = (P, was, what) => assert.ok(was === null ? !fs.existsSync(P.store) : bytesOf(P.store)?.equals(was), `${what}: the store is as it was`);

test('A2 goal lines: a supervisor releases a drain it set in the kept part', async (t) => {
  const P = await started(t);
  P.put(goalSet(P.next(), G1, { hold: { mode: 'drain' } }));
  await startsOver(P, 'the drain');
  P.put(goalSet(P.next(), G1, { hold: { mode: 'run' } }));
  await startsOver(P, 'its release');
});
test('A2 goal lines: a fleet move', async (t) => {
  const P = await started(t);
  const op = id('a', 'supervisor');
  for (const g of [G1, G2, UP]) P.put(goalSet(P.next(), g, move(op)));
  await startsOver(P, 'a fleet move');
});
test('A2 goal lines: an order answer applied', async (t) => {
  const P = await started(t);
  const q = P.put(ask(P.next(), { kind: 'owner-decision', class: 'goal-change', change: { order: [G2, G1] } }));
  P.put({ id: q.id, type: 'question', op: 'set', at: P.next(), by: 'owner', channel: 'dashboard', answer: 'Yes', choice: 'Yes' });
  P.put({ id: id('a', 'supervisor'), type: 'act', op: 'new', at: P.next(), by: 'supervisor', class: 'goal-change', approved_by: q.id });
  await readSame(P, 'the answer');
  P.put(goalSet(P.next(), G2, { priority: 1, approved: q.id }));
  await startsOver(P, 'the goal\'s place');
});

test('A3 rewrite: a line changed in place, its file the same size', async (t) => {
  const P = await started(t);
  edit(SUP(P), '"detail":"350 x', '"detail":"350 y');
  await startsOver(P, 'a rewrite with a new time');
});
test('A3 rewrite: a young file whose kept stat equals the edited file\'s', async (t) => {
  const P = project(t);
  fs.utimesSync(SUP(P), new Date(), new Date());
  await readSame(P, 'a read of a file just written', pin(new Date(fs.statSync(SUP(P)).mtimeMs + 500).toISOString()));
  edit(SUP(P), '"detail":"350 x', '"detail":"350 y');
  const st = fs.statSync(SUP(P), { bigint: true });
  setHead(P, (h) => { h.files[FILE.supervisor].l = `${st.size}:${st.mtimeNs}:${st.ctimeNs}:${st.ino}`; });
  await startsOver(P, 'a young file');
});

test('A4 truncation: a file cut to half its lines', async (t) => {
  const P = await started(t);
  const ls = fs.readFileSync(SUP(P), 'utf8').split('\n');
  fs.writeFileSync(SUP(P), `${ls.slice(0, ls.length >> 1).join('\n')}\n`);
  await startsOver(P, 'a file cut short');
});
test('A4 truncation: a file removed', async (t) => {
  const P = project(t);
  const f = path.join(P.live, 'supervisor-2027-01.jsonl');
  P.put(obs(P.next(), 'in the file that goes'), { file: f });
  await readSame(P, 'the first read');
  fs.rmSync(f);
  await startsOver(P, 'a file removed');
});

const kitFile = (P, f) => path.join(P.root, 'docs/devteam', f);
for (const [what, go] of Object.entries({
  'a changed module': (P) => fs.appendFileSync(kitFile(P, 'scripts/lib/log.mjs'), '// a comment\n'),
  'a changed schema': (P) => edit(kitFile(P, 'schema/log.schema.json'), '"description": "', '"description": "Changed. '),
  'a class more in owner_only': (P) => edit(kitFile(P, 'governance/constitution.md'), '"owner_only": [', '"owner_only": ["probe-class", '),
})) test(`A5 kit change: ${what}`, async (t) => {
  const P = await started(t);
  go(P);
  await startsOver(P, what);
});
test('A5 kit change: a constitution that can\'t be read', async (t) => {
  const P = await started(t);
  edit(kitFile(P, 'governance/constitution.md'), '"owner_only": [', '"owner_only": [,');
  P.put(ask(P.next(), { question: 'Asked after the slip?' }));
  const was = bytesOf(P.store);
  const a = await P.command(['questions']);
  sameStore(P, was, 'after the slip');
  fs.rmSync(P.store, { force: true });
  const b = await P.command(['questions']);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.match(a.stdout, /Asked after the slip/);
  assert.equal(a.stdout, b.stdout);
  assert.equal(a.counts.stateLoaded, false);
  sameStore(P, null, 'with no store');
});

test('A6 order and ids: a line dated earlier than the last', async (t) => {
  const P = await started(t);
  P.put(obs(at(700), 'late to arrive'));
  await startsOver(P, 'an earlier line');
});
test('A6 order and ids: a line of the last one\'s time, in a file that sorts before it', async (t) => {
  const P = await started(t);
  P.put({ id: id('u', 'owner'), type: 'turn', op: 'new', at: at(LAST), by: 'owner', channel: 'dashboard', thread: TH, text: 'At the same time' });
  await startsOver(P, 'a line of the same time');
});
test('A6 order and ids: an id set before it was made', async (t) => {
  const P = project(t);
  const q = id('q', 'supervisor');
  P.put({ id: q, type: 'question', op: 'set', at: P.next(), by: 'supervisor', stake: 2 });
  await readSame(P, 'the set on an unknown id');
  P.put(ask(P.next(), { id: q }));
  await readSame(P, 'the question made after it');
});
test('A6 order and ids: an id named in approved before it existed', async (t) => {
  const P = project(t);
  const q = id('q', 'supervisor');
  P.put(goalSet(P.next(), G1, { priority: 3, approved: q }));
  await readSame(P, 'the goal line');
  P.put(ask(P.next(), { id: q, kind: 'owner-decision', class: 'goal-change', change: { order: [G1, G2] } }));
  await readSame(P, 'the question made after it');
});
test('A6 order and ids: the owner\'s words in parts, the line that names them in the tail', async (t) => {
  const P = project(t);
  const q = P.put(ask(P.next()));
  const words = ['the first half, ', 'and the second'], sum = createHash('sha256').update(words.join('')).digest('hex');
  const owner = (o) => ({ id: q.id, type: 'question', op: 'set', at: P.next(), by: 'owner', channel: 'dashboard', ...o });
  words.forEach((text, i) => P.put(owner({ words_part: { sha256: sum, n: i + 1, of: 2, text } })));
  await readSame(P, 'the parts');
  P.put(owner({ answer: 'the first…', words_whole: { field: 'answer', sha256: sum, bytes: Buffer.byteLength(words.join('')), parts: 2 } }));
  await startsOver(P, 'the line that names them');
  const [full] = await P.run(['full']);
  assert.ok(full.state.includes('the first half, and the second'), 'the words are whole');
});
test('A6 order and ids: a planner\'s question outside its feature', async (t) => {
  const P = await started(t);
  P.put(plannerAsk(P.next()));
  P.put(obs(P.next()));
  const c = await readSame(P, 'a second refused question');
  assert.equal(c.parsed, 2, 'the kept one is refused again without its raw line being parsed');
});

// git as the kit finds it on PATH, failing for one kind of call
function brokenGit(P, call) {
  const dir = path.join(P.dir, `git-${call}`);
  // with no text from cat-file the kit asks git show, so the one that gives none fails there too
  const show = call === 'batch' ? '|"show "*' : '';
  write(path.join(dir, 'git'), `#!/bin/sh\ncase "$1 $2" in "cat-file --${call}"|"cat-file --${call}="*${show}) exit 1 ;; esac\nexec "${REAL_GIT}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  return { PATH: `${dir}${path.delimiter}${process.env.PATH}` };
}
const PLAN = 'plan-feat-one.jsonl';
const planned = (when) => ({ id: id('o', 'plan-feat-one'), type: 'observation', op: 'new', at: when, by: 'plan-feat-one', kind: 'note', detail: 'planned' });
// a clock some minutes on: no file is young then, and a young one has its text checked, which would hide a rule left out
const inMinutes = (n) => pin(new Date(Date.now() + n * 60000).toISOString());
// the plan's file, landed: in this checkout and on main
function landPlan(P) {
  write(path.join(P.landed, PLAN), line(planned(at(620))));
  git(P.root, 'add', '-A');
  git(P.root, 'commit', '-q', '-m', 'the plan');
  git(P.root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
}
// main gains a later line of it by a fetch; nothing in this checkout is touched
function mainMovesOn(P) {
  const other = path.join(P.dir, 'other');
  git(P.dir, 'clone', '-q', P.root, other);
  fs.appendFileSync(path.join(other, 'docs/devteam/project/log', PLAN), line(planned(P.next())));
  git(other, 'add', '-A');
  git(other, 'commit', '-q', '-m', 'more');
  git(P.root, 'fetch', '-q', other, 'HEAD');
  git(P.root, 'update-ref', 'refs/remotes/origin/main', 'FETCH_HEAD');
}
test('A7 failed reads: main moved on, git gives no text of it, and the appends pass 256 KB', async (t) => {
  const P = project(t);
  landPlan(P);
  await readSame(P, 'the first read', inMinutes(1));
  mainMovesOn(P);
  filler(P)(257 * 1024);
  const was = bytesOf(P.store);
  assert.ok(was, 'the first read leaves a store');
  const [, r] = await P.run([...inMinutes(12).before, 'read'], { env: brokenGit(P, 'batch') });
  assert.equal(r.counts.writes, 0, 'a read that missed main\'s text writes nothing');
  sameStore(P, was, 'a read that missed main\'s text');
  assert.equal((await readSame(P, 'git works again', inMinutes(13))).writes, 1, 'with git working the same read writes one');
});
test('A7 failed reads: a landed copy that grows after its text was read is not kept under its new id', async (t) => {
  const P = project(t, { main: false });
  const file = path.join(P.landed, FILE.supervisor);
  const [, r] = await P.run([{ do: 'growOnOpen', file, text: line(obs(P.next(), 'meanwhile')) }, 'read']);
  assert.match(fs.readFileSync(file, 'utf8'), /meanwhile/, 'the copy grew during the read');
  assert.equal(r.counts.writes, 0, 'nothing is written');
  sameStore(P, null, 'a copy that grew');
  assert.equal((await readSame(P, 'the next read')).writes, 1);
});
for (const [what, call] of Object.entries({ 'git gives no text of main\'s copy': 'batch', 'git can\'t list main\'s files': 'batch-check' })) {
  test(`A7 failed reads: ${what}`, async (t) => {
    const P = project(t);
    // this checkout is a line behind main, so main's text is needed
    const landed = path.join(P.landed, FILE.supervisor), ls = fs.readFileSync(landed, 'utf8').split('\n');
    fs.writeFileSync(landed, `${ls.slice(0, -2).join('\n')}\n`);
    await readSame(P, 'the first read');
    const was = bytesOf(P.store), env = brokenGit(P, call);
    // with nothing appended no other rule keeps the state from being used: only that git can't say what main has
    if (call === 'batch-check') await startsOver(P, `${what}, nothing appended`, { env });
    sameStore(P, was, `${what}, nothing appended`);
    P.put(goalSet(P.next(), G1, { title: 'Renamed again' }));
    await startsOver(P, what, { env });
    sameStore(P, was, what);
    fs.rmSync(P.store, { force: true });
    await readSame(P, `${what}, with no store`, { env });
    sameStore(P, null, `${what}, with no store`);
    // the same read with git whole keeps one, so the checks above saw the failure and not a store never made
    const c = await readSame(P, 'git works again');
    assert.equal(c.writes, 1, 'with git working the store is written');
  });
}

test('A8 store cut short: at half its length, and without its end mark', async (t) => {
  const P = await started(t);
  const whole = bytesOf(P.store);
  assert.ok(whole, 'a store was kept');
  for (const [what, n] of [['half a store', whole.length >> 1], ['a store with no end mark', whole.length - 4]]) {
    fs.writeFileSync(P.store, whole.subarray(0, n));
    const c = await readSame(P, what);
    assert.equal(c.writes, 1, `${what} is replaced`);
  }
});
test('A8 store cut short: a killed writer\'s temp file is replaced, a fresh one left alone', async (t) => {
  const P = await started(t);
  const tmp = `${P.store}.tmp`, old = new Date(Date.now() - 3 * 60000);
  write(tmp, 'a killed writer');
  fs.utimesSync(tmp, old, old);
  P.put(goalSet(P.next(), G1, { title: 'Again' }));
  assert.equal((await readSame(P, 'an old temp file')).writes, 1);
  assert.ok(!fs.existsSync(tmp), 'the old temp file is gone');
  write(tmp, 'a writer at work');
  const was = bytesOf(P.store);
  P.put(goalSet(P.next(), G1, { title: 'And again' }));
  assert.equal((await readSame(P, 'a fresh temp file')).writes, 0);
  assert.equal(fs.readFileSync(tmp, 'utf8'), 'a writer at work');
  sameStore(P, was, 'while another writes');
});
test('A8 store cut short: a writer whose temp file was replaced gives up', async (t) => {
  const P = await started(t);
  const was = bytesOf(P.store);
  P.put(goalSet(P.next(), G1, { title: 'Again' }));
  const c = await readSame(P, 'a temp file swapped', { before: ['swapTemp'] });
  assert.equal(c.writes, 0);
  assert.equal(bytesOf(`${P.store}.tmp`)?.toString(), 'another writer', 'the other writer\'s file is left');
  sameStore(P, was, 'after the swap');
});
test('A8 store cut short: a cache folder that can\'t be written', { skip: process.getuid?.() === 0 ? 'root writes anywhere' : false }, async (t) => {
  const P = project(t);
  fs.mkdirSync(P.cache, { recursive: true });
  const had = fs.readdirSync(P.cache);
  fs.chmodSync(P.cache, 0o555);
  try { await readSame(P, 'no store can be made'); } finally { fs.chmodSync(P.cache, 0o755); }
  assert.deepEqual(fs.readdirSync(P.cache), had);
});

const noteOf = (P) => { const d = path.join(P.home, '.cache/devteam/one'); const f = fs.readdirSync(d).find((x) => /^kit-[0-9a-f]{16}$/.test(x)); return fs.readFileSync(path.join(d, f), 'utf8').trim().split(' '); };
test('A9 kit key: a second command reads no module to make it, and the note\'s hash is the one made without it', async (t) => {
  const P = project(t);
  for (const args of [['hello', '--no-kit'], ['thread', 'show', TH]]) {
    for (const turn of ['first', 'second']) {
      const r = await P.command(args);
      assert.equal(r.status, 0, `${args[0]}, ${turn}: ${r.stderr}`);
      if (turn === 'second') assert.deepEqual(r.counts.lib, [], `a second ${args[0]} reads no module`);
    }
  }
  const note = noteOf(P);
  assert.equal(note.length, 3, 'the note has the signature, the code\'s hash and the key');
  const [{ code }] = await P.run(['codeKey']);
  assert.equal(note[1], code);
});
test('A9 kit key: the same on Node 18', { skip: process.env.DEVTEAM_TEST_NODE18 ? false : 'DEVTEAM_TEST_NODE18 names no Node 18' }, async (t) => {
  const P = project(t);
  await P.command(['hello', '--no-kit']);
  const here = noteOf(P);
  const r = await P.command(['hello', '--no-kit'], { node: process.env.DEVTEAM_TEST_NODE18 });
  assert.equal(r.status, 0, r.stderr);
  const there = noteOf(P);
  assert.equal(here.length, 3);
  assert.notEqual(there[2], here[2], 'Node 18 made the note again');
  assert.equal(there[1], here[1]);
});

test('A9 kit key: a module replaced while a command joins the kit: what it keeps is not taken for the new code\'s', async (t) => {
  for (const nth of [1, 2]) {
    const P = project(t), log = path.join(P.root, 'docs/devteam/scripts/lib/log.mjs'), hook = path.join(base, `replace-${nth}.mjs`);
    // the module changes just after its nth read, as a pull that lands while the command starts would change it
    write(hook, `
import fs from 'node:fs';
const real = fs.readFileSync;
let reads = 0;
fs.readFileSync = (p, ...more) => {
  const b = real(p, ...more);
  if (String(p) === ${JSON.stringify(log)} && ++reads === ${nth}) fs.writeFileSync(p, real(p, 'utf8') + '// changed\\n');
  return b;
};
`);
    const r = await P.command(['messages'], { imports: [hook] });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(fs.readFileSync(log, 'utf8').endsWith('// changed\n'), 'the module was replaced');
    assert.ok(fs.existsSync(P.store), 'the command kept a store');
    await startsOver(P, `the new code, replaced after read ${nth}`);
  }
});
test('A9 kit key: a module nobody can read is left out, and the kit still starts from its one file', { skip: process.getuid() === 0 ? 'root reads every file' : false }, async (t) => {
  const P = project(t), locked = path.join(P.root, 'docs/devteam/scripts/lib/nobody-reads.mjs');
  write(locked, '// imported by nothing\n');
  fs.chmodSync(locked, 0o000);
  const r = await P.command(['hello', '--no-kit']);
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stderr, /one-file start failed/);
  const [{ code }] = await P.run(['codeKey']);
  assert.equal(noteOf(P)[1], code);
});

test('A10 hello: after an append it parses the new line alone, and says what a full fold\'s hello says', async (t) => {
  const P = project(t);
  const o = { env: { DEVTEAM_TEST_FREEZE_AT: at(LAST + 60) }, imports: [new URL('./lib/freeze-clock.mjs', import.meta.url).href] };
  const hello = async () => { const r = await P.command(['hello', '--json', '--no-kit'], o); assert.equal(r.status, 0, r.stderr); return r; };
  await hello();
  P.put(obs(P.next(), 'after the first hello'));
  const a = await hello();
  fs.rmSync(P.store, { force: true });
  fs.rmSync(path.join(P.cache, 'hello-log.json'), { force: true });
  const b = await hello();
  assert.equal(a.stdout, b.stdout);
  assert.equal(a.counts.parsed, 1, 'only the appended line is parsed');
});

test('A11 where: the store is under run/cache, and nothing is made in the temp folder', async (t) => {
  const P = project(t);
  const tmp = path.join(P.dir, 'tmp');
  fs.mkdirSync(tmp);
  await readSame(P, 'the first read', { env: { TMPDIR: tmp } });
  assert.deepEqual(fs.readdirSync(tmp), []);
  assert.deepEqual(fs.existsSync(P.cache) ? fs.readdirSync(P.cache).filter((f) => f.startsWith('fold-state')) : [], ['fold-state.json']);
});

for (const [what, ready] of Object.entries({
  'a store that fits': () => {}, 'no store': (P) => fs.rmSync(P.store, { force: true }), 'another kit\'s store': (P) => setHead(P, (h) => { h.kit = '0'.repeat(64); }),
})) test(`A13 half a line: from ${what}`, async (t) => {
  const P = await started(t);
  ready(P);
  const was = bytesOf(P.store), q = ask(P.next(), { question: 'Whole in the end?' }), text = line(q);
  fs.appendFileSync(SUP(P), text.slice(0, 60));
  const c = await startsOver(P, 'half a line');
  assert.equal(c.writes, 0);
  sameStore(P, was, 'half a line');
  fs.appendFileSync(SUP(P), text.slice(60));
  await readSame(P, 'the line whole');
  const [read] = await P.run(['read']);
  assert.ok(read.state.includes('Whole in the end?'), 'the record is there');
});

// A log whose fold depends on more than its lines: no store is written for it, with one there or without.
async function neverKept(P, what, o) {
  const was = bytesOf(P.store);
  assert.equal((await startsOver(P, what, o)).writes, 0, `${what}: nothing is written`);
  sameStore(P, was, what);
  fs.rmSync(P.store, { force: true });
  assert.equal((await readSame(P, `${what}, with no store`, o)).writes, 0);
  sameStore(P, null, `${what}, with no store`);
}
test('A14 not written: a fleet move in force, and the same move past its six hours', async (t) => {
  const P = await started(t);
  const op = id('a', 'supervisor');
  for (const g of [G1, G2, UP]) P.put(goalSet(P.next(), g, move(op)));
  await neverKept(P, 'a move in force', pin(at(LAST + 60)));
  const [, five] = await P.run([pin(at(LAST + 300)).before[0], 'read']), [, seven] = await P.run([pin(at(LAST + 420)).before[0], 'read']);
  assert.notEqual(five.state, seven.state, 'the clock alone changes this fold');
  await readSame(P, 'at 5 hours', pin(at(LAST + 300)));
  await readSame(P, 'at 7 hours', pin(at(LAST + 420)));
});
test('A14 not written: a goal line ahead of the clock', async (t) => {
  const P = await started(t);
  P.put(goalSet(at(LAST + 120), G1, { title: 'From the future' }));
  await neverKept(P, 'a goal line an hour ahead', pin(at(LAST + 60)));
});
test('A14 not written: a planner\'s question written twice', async (t) => {
  const P = await started(t);
  const q = plannerAsk(P.next(), { ticket: 'feat-one-01-own' });
  P.put(q);
  P.put({ ...q, at: P.next(), question: 'Asked again?' });
  P.put(goalSet(P.next(), G1, { title: 'A goal line, so the fold starts over' }));
  await neverKept(P, 'a question written twice');
});
test('A14 not written: a move line on Upkeep alone', async (t) => {
  const P = await started(t);
  P.put(goalSet(P.next(), UP, move(id('a', 'supervisor'))));
  await neverKept(P, 'a move on Upkeep alone', pin(at(LAST + 60)));
  P.put({ id: 'feat-one-99-none', type: 'ticket', op: 'set', at: P.next(), by: 'supervisor', title: 'x' });
  assert.equal((await readSame(P, 'a set on an unknown id after it', pin(at(LAST + 61)))).writes, 0);
  assert.equal((await readSame(P, 'seven hours on', pin(at(LAST + 420)))).writes, 0);
});

test('A15 lines agree: a line appended after the fold is in neither', async (t) => {
  const P = await started(t);
  P.put(obs(P.next(), 'before the fold'));
  const [full, read, , lines] = await P.run(['full', 'read', { do: 'append', file: SUP(P), text: line(obs(P.next(), 'after the fold')) }, 'lines']);
  same(read.state, full.state, 'the fold');
  same(lines.lines ?? lines.stopped, full.lines, 'the lines');
});
test('A15 lines agree: a file rewritten after the fold stops the command', async (t) => {
  const P = await started(t);
  P.put(obs(P.next(), 'before the fold'));
  const text = fs.readFileSync(SUP(P), 'utf8').replace('"detail":"350 x', '"detail":"350 y');
  const [, , lines] = await P.run(['read', { do: 'write', file: SUP(P), text }, 'lines']);
  assert.match(lines.stopped ?? 'it went on', /supervisor-2026-12\.jsonl/);
});

// appends observations of this many bytes in all
const filler = (P) => (bytes) => { for (let left = bytes; left > 0;) { const o = obs(P.next(), ''), n = Math.min(left, left - 1000 < 400 ? left : 1000); o.detail = 'x'.repeat(n - Buffer.byteLength(line(o))); P.put(o); left -= n; } };
test('A16 writes: who set each field, and the ids named before they existed, last from one store to the next', async (t) => {
  const P = project(t), q = id('q', 'supervisor');
  const title = (by, x) => P.put({ id: 'feat-one', type: 'feature', op: 'set', at: P.next(), by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), title: x });
  title('owner', 'The owner\'s');
  P.put(goalSet(P.next(), G1, { priority: 3, approved: q }));
  assert.equal((await readSame(P, 'the first read')).writes, 1);
  // a supervisor's title doesn't replace the owner's: only the kept ranks say the owner set it
  title('supervisor', 'Mine');
  assert.equal((await readSame(P, 'a lower rank\'s title')).stateLoaded, true);
  filler(P)(257 * 1024);
  assert.equal((await readSame(P, 'past 256 KB')).writes, 1);
  title('supervisor', 'Mine again');
  assert.equal((await readSame(P, 'a lower rank\'s title on the second store')).stateLoaded, true);
  P.put(ask(P.next(), { id: q, kind: 'owner-decision', class: 'goal-change', change: { order: [G1, G2] } }));
  // ruled out only once the state is loaded, so what shows it is every line parsed
  assert.ok((await readSame(P, 'the question named in the first store')).parsed > 400, 'every line is folded again');
});
test('A16 writes: appends are kept with the state once they pass 256 KB', async (t) => {
  const P = await started(t);
  const fill = filler(P);
  fill(255 * 1024);
  assert.equal((await readSame(P, '255 KB of appends')).writes, 0);
  fill(2 * 1024);
  assert.equal((await readSame(P, '257 KB of appends')).writes, 1);
  assert.equal((await readSame(P, 'and after the write')).parsed, 0);
});
test('A16 writes: starting over by time order alone writes once in ten minutes', async (t) => {
  const P = project(t);
  const now = Date.now(), m = (min, s = 0) => pin(new Date(now + min * 60000 + s * 1000).toISOString());
  assert.equal((await readSame(P, 'the first read', m(0))).writes, 1);
  const wrote = [];
  for (const [min, s] of [[11, 0], [12, 0], [21, 1]]) { P.put(obs(at(700), `arrived ${min}`)); wrote.push((await startsOver(P, `an earlier line at ${min} minutes`, m(min, s))).writes); }
  assert.deepEqual(wrote, [1, 0, 1]);
});

// Another checkout of the project: its own landed log, the main checkout's live one.
function worktree(P) { const w = path.join(P.dir, 'wt'); git(P.root, 'worktree', 'add', '-q', '-b', 'other', w, 'HEAD'); return { cwd: w, landed: path.join(w, 'docs/devteam/project/log') }; }
async function both(P, W, what, { loaded, parsed, o = {} }) {
  for (const turn of [1, 2]) {
    const w = await readSame(P, `${what}, the worktree, turn ${turn}`, { cwd: W.cwd, ...o });
    assert.equal(w.writes, 0, `${what}: a worktree writes nothing`);
    assert.equal(w.stateLoaded, loaded, `${what}: the kept state ${loaded ? 'is used' : 'is not loaded'}`);
    if (loaded) assert.equal(w.parsed, parsed, `${what}: lines parsed`);
    const m = await readSame(P, `${what}, the main checkout, turn ${turn}`, o);
    assert.deepEqual([m.stateLoaded, m.parsed], [true, 0], `${what}: the main checkout goes on from its store`);
  }
}
test('A17 checkouts: (a) a worktree that lacks a log file', async (t) => {
  const P = project(t);
  const W = worktree(P);
  write(path.join(P.landed, 'supervisor-2026-11.jsonl'), line(obs('2026-11-20T00:00:00.000Z', 'landed here alone')));
  await readSame(P, 'the first read');
  await both(P, W, 'a file short', { loaded: false });
});
test('A17 checkouts: (b) a worktree with the same files', async (t) => {
  const P = await started(t);
  await both(P, worktree(P), 'the same files', { loaded: true, parsed: 0 });
});
test('A17 checkouts: (c) a worktree whose own landed file is ahead, with older dates', async (t) => {
  const P = project(t);
  landPlan(P);
  const W = worktree(P);
  fs.appendFileSync(path.join(W.landed, PLAN), line(planned(at(630))));
  await readSame(P, 'the first read', inMinutes(1));
  await both(P, W, 'its own file ahead', { loaded: false, o: inMinutes(12) });
});
test('A17 checkouts: main moves on by a fetch, and this checkout\'s files stay as they were', async (t) => {
  const P = project(t);
  landPlan(P);
  await readSame(P, 'the first read', inMinutes(1));
  mainMovesOn(P);
  const c = await readSame(P, 'main moved on', inMinutes(12));
  assert.deepEqual([c.stateLoaded, c.parsed], [true, 1], 'the state is used, and main\'s new line folded onto it');
});
test('A17 checkouts: a landed copy that goes between the look and the read ends no command', async (t) => {
  const P = project(t);
  landPlan(P);
  const W = worktree(P), file = path.join(W.landed, PLAN);
  await readSame(P, 'the first read', inMinutes(1));
  // against a full fold made while the copy was there: main holds the same text
  const [, full, , read] = await P.run([...inMinutes(12).before, 'full', { do: 'goneOnLook', file }, 'read'], { cwd: W.cwd });
  same(read.state, full.state, 'the copy goes during the read');
  assert.ok(fs.existsSync(`${file}.gone`) && !fs.existsSync(file), 'the copy went during the read');
});
test('A17 checkouts: (d) a worktree with a new file of later lines', async (t) => {
  const P = await started(t);
  const W = worktree(P);
  write(path.join(W.landed, 'supervisor-2027-01.jsonl'), line(obs(P.next(), 'this checkout alone')));
  await both(P, W, 'a file more', { loaded: true, parsed: 1 });
});

test('A18 head decides: nothing of the state is loaded before it is ruled out', async (t) => {
  const P = await started(t);
  for (const [what, go] of Object.entries({
    'a goal line': () => P.put(goalSet(P.next(), G1, { title: 'Once more' })),
    'a rewrite': () => edit(SUP(P), '"detail":"350 x', '"detail":"350 y'),
    'another kit\'s key': () => setHead(P, (h) => { h.kit = '0'.repeat(64); }),
    'an earlier line': () => P.put(obs(at(700), 'late')),
  })) { go(); await startsOver(P, what); }
});

test('A19 store replaced: a read goes on with the store it opened', async (t) => {
  const P = await started(t);
  const first = path.join(P.dir, 'first.json'), second = path.join(P.dir, 'second.json');
  assert.ok(fs.existsSync(P.store), 'this check needs a kept store');
  fs.copyFileSync(P.store, first);
  P.put({ id: Q1, type: 'question', op: 'set', at: P.next(), by: 'supervisor', stake: 3 });
  fs.rmSync(P.store);
  await readSame(P, 'the store that holds the new line');
  fs.copyFileSync(P.store, second);
  fs.copyFileSync(first, P.store);
  const c = await readSame(P, 'a store replaced during the read', { before: [{ do: 'swapAfterHead', from: second }] });
  assert.equal(c.parsed, 1, 'the new line was folded onto the first store, not hidden by a full fold');
});
