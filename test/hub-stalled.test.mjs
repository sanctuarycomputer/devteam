// The hub, for next moves (kit-292): a fleet whose only work is a goal's move the supervisor owes, or
// one no known case fits, reads stalled, not idle, with the attention line "<goal>: <words>, owed for
// <age>" and the top goal's move as pulse.next. hello reads run/cache/next-moves.json (next-move@1's
// fourth place, which metrics writes), once, and never works the moves out itself; the cache counts
// until a line is written after its at that isn't an observation, a spend line or a liveness ping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { json, kit, line, until } from './lib/kit.mjs';
import { project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const helloOf = (P) => json(P.F.ok(P.F.old, ['hello', '--json', '--no-kit'], { DEVTEAM_ROLE: '' })).pulse;
const cacheFile = (P) => path.join(P.F.old, 'docs/devteam/run/cache/next-moves.json');
const readCache = (P) => JSON.parse(cliRead(fs.readFileSync, fs, cacheFile(P), 'utf8'));
// the cache as the test writes it: at just now, unless told
const writeCache = (P, moves, at = new Date().toISOString()) => { fs.mkdirSync(path.dirname(cacheFile(P)), { recursive: true }); fs.writeFileSync(cacheFile(P), JSON.stringify({ next_move: 1, at, moves })); };
// a goal's move, shaped as next-move@1 has it
const goalMove = (G, title, o) => ({ subject: `goal:${G}`, move: 'ask-goal-met', words: 'Ask you whether it is met', holder: 'supervisor', ref: null, title, since: ago(120), command: null, covered_by: [], quiet: null, via: null, flag: 'owed', rung: 1, ...o });
// a line of the test's own, written as the kit writes one (logFileFor): in its writer's own file
// under run/log (the owner's and the supervisor's by month), after every line before it, and a few
// milliseconds on, so it is newer than the cache's at; it returns the line, read back by the kit
let seq = 0;
function append(P, by, o) {
  const at = new Date(Date.now() + 5).toISOString();
  const ym = at.slice(0, 7).replace('-', '');
  const file = ['owner', 'supervisor'].includes(by) ? `${by}-${at.slice(0, 7)}.jsonl` : `${by}.jsonl`;
  // a new line's id: its type's prefix (schema x-id), the day, a sequence and its writer
  const pre = { phase: 'h', observation: 'o', spend: 's' }[o.type];
  const l = { id: `${pre}-${ym}01-${String(++seq).padStart(9, '0')}-${by}`, op: 'new', at, by, ...o };
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', file), line(l));
  const end = Date.now() + 10;
  while (Date.now() < end);
  return l;
}
const owedLine = (title, words) => new RegExp(`^${title}: ${words}, owed for \\d+ (min|h|days)$`);

// a goal all merged, owner-read: the supervisor owes the goal-met question (the trigger case), and
// with next_move_owed_minutes 0 it is owed at once
function triggerCase(name) {
  const P = project(name, { next_move_owed_minutes: 0 });
  const G = P.ready('Owner reads it');
  P.feature('ownerread', G);
  P.ticket('ch-61-one', 'ownerread');
  P.merge('ch-61-one');
  return { P, G };
}

test('next-moves A15: a fresh cache naming an owed move, and no other work: hello reads stalled, with the goal\'s words, and pulse.next is that move', () => {
  const { P, G } = triggerCase('a15-owed');
  fs.rmSync(cacheFile(P), { force: true });
  let p = helloOf(P);
  assert.equal(p.state, 'idle', 'no cache: as today, every ticket merged and nothing planned is idle');
  assert.equal(p.next ?? null, null, 'no cache: no next move');
  P.sup(['observe-metrics']);
  const c = readCache(P);
  const mv = c.moves.find((m) => m.subject === `goal:${G}`);
  assert.equal(mv?.flag, 'owed', `the tick cached the goal's move as owed: ${JSON.stringify(c)}`);
  p = helloOf(P);
  assert.equal(p.state, 'stalled', `an owed move and nothing else open is stalled, not idle: ${JSON.stringify(p.attention)}`);
  assert.match(p.attention[0] ?? '', owedLine('Owner reads it', 'ask you whether it is met'), JSON.stringify(p.attention));
  assert.ok(!p.attention.some((x) => /nothing has moved/.test(x)), `not the open-work line: ${JSON.stringify(p.attention)}`);
  assert.deepEqual(p.next, mv, 'pulse.next is the cached move, as it is');
});

test('next-moves A15: the cache counts through observations, spend lines and pings; a reading, an owner line or a phase change ends it', () => {
  const { P, G } = triggerCase('a15-lines');
  P.sup(['observe-metrics']);
  const stalled = (why) => { const p = helloOf(P); assert.equal(p.state, 'stalled', `${why}: ${JSON.stringify(p)}`); assert.match(p.attention[0] ?? '', owedLine('Owner reads it', 'ask you whether it is met')); };
  const today = (why) => { const p = helloOf(P); assert.equal(p.state, 'idle', `${why}: reads as today`); assert.equal(p.next ?? null, null, `${why}: no next move`); assert.ok(!p.attention.some((x) => /owed for/.test(x)), `${why}: no owed line`); };
  stalled('fresh');
  P.sup(['observe', '--subject', 'fleet', '--kind', 'note', '--detail', 'a tick\'s bookkeeping']);
  stalled('after an observation');
  append(P, 'supervisor', { type: 'spend', who: 'supervisor', role: 'supervisor', phase: 'supervisor', through: new Date().toISOString(), usd: 0.01, input_tokens: 1, output_tokens: 1, cache_read_tokens: 0, cache_write_tokens: 0, by_model: {} });
  stalled('after a spend line');
  append(P, 'ch-61-one', { type: 'phase', from: 'build', to: 'build' });
  stalled('after a worker\'s liveness ping');
  append(P, 'supervisor', { type: 'phase', from: 'supervisor', to: 'supervisor', usd: 1 });
  stalled('after the supervisor\'s ping');
  append(P, 'supervisor', { type: 'observation', source: 'owner', subject: G, kind: 'reading', detail: 'the owner said yes', measure: { value: 1, unit: 'attested' }, refs: [G] });
  today('after a reading');
  P.sup(['observe-metrics']);
  stalled('a new tick');
  append(P, 'owner', { id: G, type: 'goal', op: 'set', status: 'ready', channel: 'cli' });
  today('after an owner line');
  P.sup(['observe-metrics']);
  stalled('a tick after it');
  append(P, 'owner', { type: 'observation', source: 'owner', subject: 'project', kind: 'note', detail: 'the owner noted something', channel: 'cli' });
  today('after an owner\'s observation');
  P.sup(['observe-metrics']);
  stalled('another tick');
  append(P, 'ch-61-one', { type: 'phase', from: 'build', to: 'verify' });
  today('after a phase change');
});

test('next-moves A15: a draft goal whose move is owed, or one flagged none, makes an otherwise idle fleet stalled; a stalled flag or a parked goal does not', () => {
  const P = project('a15-draft', { next_move_owed_minutes: 0 });
  const D = P.defined('Draft one');
  P.sup(['observe-metrics']);
  const dm = readCache(P).moves.find((m) => m.subject === `goal:${D}`);
  assert.equal(dm?.flag, 'owed', `the draft goal's move is owed: ${JSON.stringify(dm)}`);
  let p = helloOf(P);
  assert.equal(p.state, 'stalled', `a draft goal's owed move: ${JSON.stringify(p)}`);
  assert.match(p.attention[0] ?? '', owedLine('Draft one', dm.words.charAt(0).toLowerCase() + dm.words.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  // the cache's flag is the one read, never worked out again: none, which no row gives this goal
  writeCache(P, [goalMove(D, 'Draft one', { move: 'no-next-move', words: 'Nothing known moves it', holder: 'nobody', flag: 'none', rung: 0, since: ago(5) })]);
  p = helloOf(P);
  assert.equal(p.state, 'stalled', 'flagged none');
  assert.match(p.attention[0] ?? '', owedLine('Draft one', 'nothing known moves it'));
  // stalled (the owner's move, past a day) is the owner's to make: the fleet is not stalled, and
  // pulse.next still carries it
  writeCache(P, [goalMove(D, 'Draft one', { holder: 'owner', flag: 'stalled', rung: 2, since: ago(2000) })]);
  p = helloOf(P);
  assert.equal(p.state, 'idle', 'a stalled owner move: idle');
  assert.ok(!p.attention.some((x) => /owed for/.test(x)), JSON.stringify(p.attention));
  assert.equal(p.next?.flag, 'stalled');
  // goalMoveCounts, given hello's one read, counts as it does for fleet status, which reads the file itself
  const counts = { stalled: 1, waiting: 0, roots: [] };
  assert.deepEqual(p.goal_moves, counts, 'hello');
  assert.deepEqual(json(P.F.ok(P.F.old, ['fleet', 'status', '--json', '--no-fetch'], SUP)).goal_moves, counts, 'fleet status');
  // a goal the log has parked, or one it doesn't hold, is not a running goal, whatever the cache says
  writeCache(P, [goalMove('g-nosuch', 'Not a goal')]);
  assert.equal(helloOf(P).state, 'idle', 'a goal the log does not hold');
  P.owner(['goal', 'hold', D, 'park', '--reason', 'later', '--owner']);
  writeCache(P, [goalMove(D, 'Draft one')]);
  p = helloOf(P);
  assert.notEqual(p.state, 'stalled', 'a parked goal');
  assert.equal(p.next ?? null, null, 'a parked goal is no next move');
});

test('next-moves A15: a building fleet stays building, with the owed line; pulse.next is the top flagged goal\'s move, else the top priority\'s', () => {
  const { P, G } = triggerCase('a15-building');
  const H = P.ready('Second goal');
  P.feature('second', H);
  P.ticket('ch-62-two', 'second');
  append(P, 'ch-62-two', { type: 'phase', from: null, to: 'build' });
  P.sup(['observe-metrics']);
  const p = helloOf(P);
  assert.equal(p.state, 'building', JSON.stringify(p));
  assert.ok(p.attention.some((x) => owedLine('Owner reads it', 'ask you whether it is met').test(x)), JSON.stringify(p.attention));
  assert.equal(p.next?.subject, `goal:${G}`, 'the flagged goal\'s move comes first');
  // none flagged: the top priority's. The second goal goes first (priority 0), so its priority, not
  // its id (made later) or the cache's order, puts it on top
  append(P, 'owner', { id: H, type: 'goal', op: 'set', priority: 0, channel: 'cli' });
  writeCache(P, [goalMove(G, 'Owner reads it', { flag: null, rung: 0 }), goalMove(H, 'Second goal', { flag: null, rung: 0 })]);
  assert.equal(helloOf(P).next?.subject, `goal:${H}`, 'by priority');
  writeCache(P, [goalMove(H, 'Second goal', { flag: null, rung: 0 }), goalMove(G, 'Owner reads it', { flag: 'owed' })]);
  assert.equal(helloOf(P).next?.subject, `goal:${G}`, 'flagged before priority');
});

// every fs.readFileSync of next-moves.json, in a hello process and any it starts (NODE_OPTIONS reaches
// them), one line per process with its count: readJson reads through fs.readFileSync, and the kit's
// default import of node:fs is the object this changes
const READS_PROBE = `const fs = require('node:fs');
const read = fs.readFileSync;
let n = 0;
fs.readFileSync = function (f, ...a) { if (String(f?.href ?? f).endsWith('next-moves.json')) n++; return read.call(this, f, ...a); };
process.on('exit', () => fs.appendFileSync(process.env.KIT292_READS, n + '\\n'));
`;
function helloReads(P, dir, name) {
  const out = path.join(dir, `${name}.txt`);
  const probe = path.join(dir, 'reads.cjs');
  fs.writeFileSync(probe, READS_PROBE);
  // a process of its own: the kit fixture's runner is already started, so it reads no NODE_OPTIONS
  const r = spawnSync(process.execPath, [path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs'), 'hello', '--json', '--no-kit'], { cwd: P.F.old, env: { ...P.F.env({ DEVTEAM_ROLE: '' }), NODE_OPTIONS: `--require "${probe}"`, KIT292_READS: out }, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, `hello: ${r.stderr}`);
  const p = JSON.parse(r.stdout).pulse;
  const counts = cliRead(fs.readFileSync, fs, out, 'utf8').split('\n').filter(Boolean).map(Number);
  return { p, reads: counts.reduce((a, b) => a + b, 0), counts };
}

test('next-moves A15: hello reads the cache with one file read and never calls nextMoves()', (t) => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
  const fn = (name) => { const i = src.indexOf(`\nfunction ${name}(`); assert.ok(i >= 0, name); const j = src.indexOf('\n}\n', i); return src.slice(i, j + 3); };
  const region = (name) => { const i = src.indexOf(`/* ${name} start */`); const j = src.indexOf(`/* ${name} end */`); assert.ok(i >= 0 && j > i, `region ${name}`); return src.slice(i, j); };
  const hub = [fn('helloPulse'), region('next-moves-cache'), fn('goalMoveCounts')].join('\n');
  for (const call of [/\bnextMoves\(/, /\bgoalMovesNow\(/, /\bticketMoves\(/, /\bplannerMove\b/, /\bwriteMovesCache\(/]) assert.doesNotMatch(hub, call, `hello's path never works the moves out: ${call}`);
  // one read, counted as hello runs: with no cache, then with the tick's (final-2 F1). The supervisor
  // watchdog's own read (quietSupervisor) waits for a check two ticks old, which this fleet never has.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit292-reads-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { P } = triggerCase('a15-reads');
  fs.rmSync(cacheFile(P), { force: true });
  const none = helloReads(P, dir, 'none');
  assert.equal(none.reads, 1, `no cache: hello tries the file once: ${JSON.stringify(none.counts)}`);
  P.sup(['observe-metrics']);
  const cached = helloReads(P, dir, 'cached');
  assert.equal(cached.p.state, 'stalled', 'the probe leaves hello as it is');
  assert.equal(cached.reads, 1, `a cache: hello reads it once: ${JSON.stringify(cached.counts)}`);
});

// ----- the hub's card, on hellos the test writes ---------------------------------------------------
const HUB_APP = path.join(kit, 'apps', 'hub');
const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(HUB_APP, 'index.html'), 'utf8');
// The built hub's other files, as the gateway's asset hook serves the export (kit-1021): a regular
// file under dir, no '..' or NUL, by a type from its extension; else false, and the caller answers.
const BUILD_TYPES = Object.assign(Object.create(null), { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', webp: 'image/webp', woff2: 'font/woff2' });
function serveBuild(s, dir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return false; }
  const type = BUILD_TYPES[path.extname(rel).slice(1)];
  if (!type || rel.includes('\0') || rel.split('/').includes('..')) return false;
  const file = path.join(dir, rel);
  try { if (!fs.lstatSync(file).isFile()) return false; } catch { return false; }
  s.writeHead(200, { 'content-type': type });
  s.end(cliRead(fs.readFileSync, fs, file));
  return true;
}
function hello(name, port, pulse = {}) {
  return {
    devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.57.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 },
    pulse: { state: 'moving', blocking: null, working: 1, last_activity: new Date().toISOString(), activity: Array(84).fill(0), activity_of: 'commits', attention: [], open_tickets: 2, done_tickets: 1, blocked_tickets: 0, goals_open: 1, goal: { title: `${name}'s goal`, done: 1, total: 3 }, ...pulse },
  };
}
async function listenOn(later, srv) {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  later(() => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
async function fixtureHub(later, n) {
  const F = { list: [], ports: [] };
  for (let i = 0; i < n; i++) F.ports.push(await listenOn(later, http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<!doctype html><title>stand-in</title>'); })));
  const hub = await listenOn(later, http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(hubHtml()); }
    if (u.pathname === '/instances.json') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ hub: 1, kit: 'v0.57.0', instances: F.list })); }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    s.writeHead(404, { 'content-type': 'application/json' });
    s.end('{}');
  }));
  F.url = `http://127.0.0.1:${hub}/`;
  return F;
}
async function hubPage(later, url) {
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  return p;
}
const cardOf = (name) => `[...document.querySelectorAll('.ov-card')].find((c) => c.querySelector('.ov-name')?.textContent === ${JSON.stringify(name)})`;
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };

test('next-moves A15: the hub row shows pulse.next, who holds it, its goal when it isn\'t the card\'s, and for how long, and the owed line in red; a stalled fleet reads Stalled', CHROME, async (t) => {
  const later = cleanup(t);
  const F = await fixtureHub(later, 3);
  const owed = 'Owner reads it: ask you whether it is met, owed for 2 h';
  const long = `Owner reads it, ${'and a long title '.repeat(9)}to the end`; // past the 120 characters pulse.goal.title keeps
  const next = goalMove('g-1', 'Owner reads it');
  F.list = [
    hello('proposals', F.ports[0], { state: 'stalled', attention: [owed], next, open_tickets: 0, working: 0, goal: { title: 'Owner reads it', done: 1, total: 1 } }),
    hello('invoices', F.ports[1], { state: 'building', next: goalMove('g-2', 'Invoices', { words: 'ch-9 is building', holder: 'worker', flag: null, rung: 0, since: ago(30) }) }),
    hello('longgoal', F.ports[2], { state: 'stalled', attention: [], next: goalMove('g-3', long), open_tickets: 0, working: 0, goal: { title: long.slice(0, 120), done: 1, total: 1 } }),
  ];
  const p = await hubPage(later, F.url);
  await p.until('two cards', "document.querySelectorAll('.ov-card').length === 3");
  const read = (name) => p.ev(`(() => { const c = ${cardOf(name)}; const pill = c.querySelector('.card-head .pill:not(.shrink)'); const nx = c.querySelector('.hub-next'); const t = nx?.querySelector('.t'); return { pill: pill?.textContent, tone: pill?.className, next: nx?.textContent ?? null, red: t ? t.style.color.includes('--red-fg') : null, lis: [...c.querySelectorAll('.ov-att li')].map((l) => ({ t: l.textContent, red: l.classList.contains('red') })) }; })()`);
  const a = await read('proposals');
  assert.equal(a.pill, 'Stalled');
  assert.match(a.tone, /\bred\b/);
  assert.equal(a.next, 'NextSupervisorAsk you whether it is metowed for 2 h', 'the card\'s own goal: no title');
  assert.equal(a.red, true, 'an owed move is red');
  assert.deepEqual(a.lis, [{ t: owed, red: true }]);
  const b = await read('invoices');
  assert.equal(b.pill, 'Building');
  assert.equal(b.next, 'NextWorkerInvoices: ch-9 is buildingfor 30 min', 'another goal\'s move names it');
  assert.equal(b.red, false, 'an unflagged move is not red');
  const c = await read('longgoal');
  assert.equal(c.next, 'NextSupervisorAsk you whether it is metowed for 2 h', 'its own goal past 120 characters: no title');
});
