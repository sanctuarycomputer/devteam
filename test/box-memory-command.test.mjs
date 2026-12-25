// machine memory, machine status's most: and metrics' memory (kit-592), over kit-590's readings
// (machine-memory@1) and kit-591's file and /memory.json. The pure parts are cut from devteam.mjs's
// box-memory region and run under node:vm, as test/box-memory.test.mjs runs its check; each test
// takes only the names it needs, so a missing one fails only that test. The fixture day,
// test/fixtures/box-memory/readings.jsonl, is read and never written.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { PORTS, until, bareProject } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = cliRead(fs.readFileSync, fs, path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `${a} … ${b} marks a block in devteam.mjs`); return src.slice(i, j); };
const region = () => cut('/* box-memory start */', '/* box-memory end */');
const fns = (...names) => vm.runInContext(`${region()}\n;({ ${names.join(', ')} })`, vm.createContext({ fs, Buffer }));

const GIB = 2 ** 30;
const fixture = path.join(root, 'test', 'fixtures', 'box-memory', 'readings.jsonl');
const dayLines = () => cliRead(fs.readFileSync, fs, fixture, 'utf8').split('\n').filter((l) => l !== '');
const day = () => dayLines().map((l) => JSON.parse(l));
// The day the CLI reads: without its first 10 readings (1-4 sessions each).
const keptDay = () => day().slice(10);
const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kit-592-'));

// The measure, written here on its own: the minutes with 5 or more sessions, the top tenth of them
// by working set (highest first, the earlier of equals first), the median of working set per session.
function measure(readings) {
  const q = readings.filter((r) => typeof r.sessions === 'number' && r.sessions >= 5);
  const sorted = q.map((r, i) => [r, i]).sort((a, b) => b[0].working_set - a[0].working_set || a[1] - b[1]).map(([r]) => r);
  const top = sorted.slice(0, Math.ceil(q.length / 10)).map((r) => r.working_set / r.sessions).sort((a, b) => a - b);
  const mid = top.length / 2;
  const med = top.length % 2 ? top[Math.floor(mid)] : (top[mid - 1] + top[mid]) / 2;
  return { gb: (med / GIB).toFixed(2), minutes: q.length, top: top.length };
}

// A reading at minute i of 2026-11-17 (i may pass 1440: the day runs on).
const atMin = (i) => new Date(Date.UTC(2026, 10, 17) + i * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
const plain = (i, ws, sessions) => ({ v: 1, at: atMin(i), working_set: ws, max: 512 * GIB, source: 'cgroup', ...(sessions === undefined ? {} : { sessions }) });

test('memorySince: 1-3 digits then h or d, more than 0, at most 8 days; else words naming --since', () => {
  const { memorySince } = fns('memorySince');
  assert.deepEqual({ ...memorySince('24h') }, { since: '24h', ms: 24 * 3600000 });
  assert.deepEqual({ ...memorySince('8d') }, { since: '8d', ms: 8 * 86400000 });
  assert.deepEqual({ ...memorySince('192h') }, { since: '192h', ms: 192 * 3600000 });
  for (const bad of ['0h', '9d', '193h', '1w', '', '1000h', '24', true, undefined]) {
    const r = memorySince(bad);
    assert.ok(r.error, `${String(bad)} is refused`);
    assert.match(r.error, /--since/, `${String(bad)}: the words name --since`);
  }
});

test('memoryPerTicket over the fixture day: 1.24 from 979 minutes, the top 98, and the test\'s own count', () => {
  const { memoryPerTicket } = fns('memoryPerTicket');
  const own = measure(day());
  assert.deepEqual(own, { gb: '1.24', minutes: 979, top: 98 });
  const r = memoryPerTicket(day());
  assert.deepEqual({ ...r }, { gb: 1.24, minutes: 979, top: 98 });
  assert.equal(r.gb.toFixed(2), own.gb);
  // the kept day (the CLI's) gives the same
  assert.deepEqual({ ...memoryPerTicket(keptDay()) }, { gb: 1.24, minutes: 979, top: 98 });
});

// C1b: a hand-built window where each wrong reading of the measure gives a different number.
function handWindow() {
  const rs = [];
  // the busiest qualifying eight (ws GiB, sessions): per session 20, 11, 14, 19.4, 12, 15.83, 9.4, 18.6
  const top = [[100, 5], [99, 9], [98, 7], [97, 5], [96, 8], [95, 6], [94, 10], [93, 5]];
  // 4-session minutes busier than all of them: in the top tenth of all readings, never qualifying
  const busy4 = [105, 104, 103, 102, 101];
  let i = 0;
  for (let k = 0; k < 67; k++) rs.push(plain(i++, (10 + k) * GIB, 6 + (k % 7)));
  for (const ws of busy4) rs.push(plain(i++, ws * GIB, 4));
  for (const [ws, s] of top) rs.push(plain(i++, ws * GIB, s));
  return rs;
}

test('C1b: the measure\'s parts told apart: ceil, the median of an even count, >= 5, the top tenth of the qualifying minutes', () => {
  const { memoryPerTicket } = fns('memoryPerTicket');
  const rs = handWindow();
  const LITERAL = '14.92'; // (14 + 95/6) / 2, worked out by hand
  assert.equal(memoryPerTicket(rs).gb.toFixed(2), LITERAL);
  assert.equal(measure(rs).gb, LITERAL);
  assert.equal(memoryPerTicket(rs).minutes, 75);
  assert.equal(memoryPerTicket(rs).top, 8);
  // each wrong variant, computed here, gives another number
  const per = (r) => r.working_set / r.sessions / GIB;
  const byWs = (xs) => xs.map((r, k) => [r, k]).sort((a, b) => b[0].working_set - a[0].working_set || a[1] - b[1]).map(([r]) => r);
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };
  const q = rs.filter((r) => r.sessions >= 5);
  const variants = {
    floor: med(byWs(q).slice(0, Math.floor(q.length / 10)).map(per)),
    mean: byWs(q).slice(0, Math.ceil(q.length / 10)).map(per).reduce((a, b) => a + b, 0) / Math.ceil(q.length / 10),
    lower: [...byWs(q).slice(0, 8).map(per)].sort((a, b) => a - b)[3],
    upper: [...byWs(q).slice(0, 8).map(per)].sort((a, b) => a - b)[4],
    'over 5': (() => { const q5 = rs.filter((r) => r.sessions > 5); return med(byWs(q5).slice(0, Math.ceil(q5.length / 10)).map(per)); })(),
    'top tenth of all': med(byWs(rs).slice(0, Math.ceil(rs.length / 10)).filter((r) => r.sessions >= 5).map(per)),
  };
  for (const [name, v] of Object.entries(variants)) assert.notEqual(v.toFixed(2), LITERAL, `${name} gives ${v.toFixed(2)}, not the literal`);
});

test('memoryPerTicket: 59 qualifying minutes are not enough, 60 are; no sessions anywhere is the macOS words', () => {
  const { memoryPerTicket } = fns('memoryPerTicket');
  const mk = (n) => [...Array.from({ length: 30 }, (_, i) => plain(i, 50 * GIB, 4)), ...Array.from({ length: n }, (_, i) => plain(100 + i, (10 + i) * GIB, 5))];
  assert.deepEqual({ ...memoryPerTicket(mk(59)) }, { error: 'not enough readings (59 minutes with 5 or more sessions)' });
  const r = memoryPerTicket(mk(60));
  assert.equal(r.error, undefined);
  assert.equal(r.minutes, 60);
  assert.equal(r.top, 6);
  assert.equal(r.gb.toFixed(2), measure(mk(60)).gb);
  const mac = Array.from({ length: 100 }, (_, i) => ({ v: 1, at: atMin(i), working_set: 8 * GIB, max: 16 * GIB, source: 'os' }));
  assert.deepEqual({ ...memoryPerTicket(mac) }, { error: "per-process memory isn't read on this machine" });
  assert.deepEqual({ ...memoryPerTicket([]) }, { error: "per-process memory isn't read on this machine" });
});

test('memorySummary over the fixture day: now from the newest, the peak at 14:18 with its kinds and projects largest first', () => {
  const { memorySummary } = fns('memorySummary');
  const rs = day();
  const s = JSON.parse(JSON.stringify(memorySummary(rs)));
  const last = rs.at(-1);
  assert.deepEqual(s.now, { at: last.at, working_set: last.working_set, max: last.max, ceiling: last.ceiling, sessions: last.sessions, per_session: Number((last.working_set / last.sessions / GIB).toFixed(2)) });
  const peak = rs.find((r) => r.at === '2026-11-17T14:18:00Z');
  assert.equal(s.peak.at, '2026-11-17T14:18:00Z');
  assert.equal(s.peak.working_set, 44343552549);
  assert.equal(s.peak.sessions, 33);
  assert.equal(s.peak.per_session, 1.25);
  assert.deepEqual(s.peak.kinds, Object.entries(peak.kinds).sort((a, b) => b[1].rss - a[1].rss).map(([kind, v]) => ({ kind, n: v.n, rss: v.rss })));
  assert.deepEqual(s.peak.kinds.map((k) => k.kind), ['agent', 'devteam', 'node', 'other', 'browser', 'install']);
  assert.deepEqual(s.peak.projects, [{ name: 'mothership', rss: 12212635399, sessions: 18 }, { name: 'devteam-dev', rss: 8723310999, sessions: 15 }]);
  assert.equal(s.per_process, true);
});

test('memorySummary ties: the earlier peak, kinds in MEMORY_KINDS order, projects by name; a reading with none of them', () => {
  const { memorySummary } = fns('memorySummary');
  const k = (rss) => ({ n: 1, rss });
  const a = { ...plain(0, 10 * GIB, 6), kinds: { other: k(5), node: k(5), agent: k(5), browser: k(9) }, projects: { zeta: { rss: 7, sessions: 3 }, alpha: { rss: 7, sessions: 3 }, mid: { rss: 8 } } };
  const b = { ...plain(1, 10 * GIB, 7) };
  const s = JSON.parse(JSON.stringify(memorySummary([a, b])));
  assert.equal(s.peak.at, a.at, 'the earlier of equal working sets');
  assert.deepEqual(s.peak.kinds.map((x) => x.kind), ['browser', 'agent', 'node', 'other']);
  assert.deepEqual(s.peak.projects, [{ name: 'mid', rss: 8, sessions: 0 }, { name: 'alpha', rss: 7, sessions: 3 }, { name: 'zeta', rss: 7, sessions: 3 }]);
  const lone = JSON.parse(JSON.stringify(memorySummary([b])));
  assert.deepEqual(lone.peak.kinds, []);
  assert.deepEqual(lone.peak.projects, []);
  assert.equal(lone.now.per_session, Number((10 / 7).toFixed(2)));
  const mac = JSON.parse(JSON.stringify(memorySummary([{ v: 1, at: atMin(0), working_set: 8 * GIB, source: 'os' }])));
  assert.equal(mac.per_process, false);
  assert.deepEqual(mac.now, { at: atMin(0), working_set: 8 * GIB });
});

test('memoryLines: the summary as words, GB to one decimal, per session to two', () => {
  const { memorySummary, memoryLines } = fns('memorySummary', 'memoryLines');
  const rs = day();
  const lines = Array.from(memoryLines(memorySummary(rs), { readings: rs.length, from: Date.parse('2026-11-17T00:00:00Z'), source: '/x/memory.jsonl', skipped: 2 }));
  const last = rs.at(-1);
  const g1 = (b) => (b / GIB).toFixed(1);
  assert.deepEqual(lines, [
    `now (2026-11-17 23:59 UTC): ${g1(last.working_set)} GB in use of 48.0 GB (${Math.round(last.working_set * 100 / last.max)}%), ceiling 80%; 3 sessions, ${(last.working_set / 3 / GIB).toFixed(2)} GB per session`,
    'peak (2026-11-17 14:18 UTC): 41.3 GB in use (86%), 33 sessions, 1.25 GB per session',
    'at the peak, by kind: agents 24.0 GB, devteam 6.3 GB, node 4.1 GB, other 2.9 GB, browsers 2.8 GB, installs 0.4 GB',
    'at the peak, by project: mothership 11.4 GB (18 sessions), devteam-dev 8.1 GB (15 sessions)',
    '1400 readings since 2026-11-17 00:00 UTC from /x/memory.jsonl; 2 lines skipped',
  ]);
  const mac = [{ v: 1, at: atMin(5), working_set: 8 * GIB, max: 16 * GIB, source: 'os' }];
  assert.deepEqual(Array.from(memoryLines(memorySummary(mac), { readings: 1, from: Date.parse(atMin(0)), source: 'the hub on 4320', skipped: 0 })), [
    'now (2026-11-17 00:05 UTC): 8.0 GB in use of 16.0 GB (50%)',
    'peak (2026-11-17 00:05 UTC): 8.0 GB in use (50%)',
    "per-process memory isn't read on this machine",
    '1 reading since 2026-11-17 00:00 UTC from the hub on 4320',
  ]);
  const bare = [{ ...plain(0, 4 * GIB, 6) }];
  assert.deepEqual(Array.from(memoryLines(memorySummary(bare), { readings: 1, from: Date.parse(atMin(0)), source: 'f', skipped: 0 })).slice(2, 4), ['at the peak, by kind: none', 'at the peak, by project: none']);
});

test('memoryMost: the three largest kinds, plural, a kind with nothing left out; nothing without kinds', () => {
  const { memoryMost } = fns('memoryMost');
  const k = (gb) => ({ n: 1, rss: Math.round(gb * GIB) });
  assert.equal(memoryMost({ kinds: { agent: k(15.1), devteam: k(4.2), browser: k(1.8), node: k(1.0), other: k(0.2) } }), 'agents 15.1 GB, devteam 4.2 GB, browsers 1.8 GB');
  assert.equal(memoryMost({ kinds: { install: k(2), agent: { n: 0, rss: 0 } } }), 'installs 2.0 GB');
  assert.equal(memoryMost({ kinds: {} }), '');
  assert.equal(memoryMost({ v: 1 }), '');
  assert.equal(memoryMost(null), '');
});

// Ten readings a minute apart ending at now, proj's devteam total in each from totals.
const projDay = (now, totals, extra = {}) => totals.map((tot, i) => ({
  v: 1, at: new Date(now - (totals.length - 1 - i) * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z'), working_set: 20 * GIB, sessions: 8,
  projects: { proj: { rss: 9 * GIB, sessions: 5, devteam: { hello: Math.floor(tot / 3), dashboard: tot - Math.floor(tot / 3) } }, other: { rss: 3 * GIB, devteam: { dashboard: 5 * GIB } }, ...extra },
}));

test('memoryOfProject: memory from the newest reading\'s own entry; null when none, stale or without projects', () => {
  const { memoryOfProject } = fns('memoryOfProject');
  const now = Date.UTC(2026, 11, 7, 12, 0, 30);
  const rs = projDay(now, Array(10).fill(GIB / 2));
  const m = JSON.parse(JSON.stringify(memoryOfProject(rs, 'proj', now)));
  assert.deepEqual(m.memory, { at: rs.at(-1).at, project: { rss: 9 * GIB, sessions: 5 }, devteam: { hello: Math.floor(GIB / 6), dashboard: GIB / 2 - Math.floor(GIB / 6) } });
  assert.equal(m.finding, null);
  const absent = JSON.parse(JSON.stringify(memoryOfProject(rs, 'nobody', now)));
  assert.deepEqual(absent.memory, { at: rs.at(-1).at, project: { rss: 0, sessions: 0 }, devteam: {} });
  const bare = rs.map((r) => ({ ...r, projects: { proj: { rss: 4 } } }));
  assert.deepEqual(JSON.parse(JSON.stringify(memoryOfProject(bare, 'proj', now))).memory, { at: rs.at(-1).at, project: { rss: 4, sessions: 0 }, devteam: {} });
  assert.equal(memoryOfProject([], 'proj', now).memory, null);
  assert.equal(memoryOfProject(rs, 'proj', now + 15 * 60000 + 31000).memory, null, 'over 15 minutes old');
  assert.notEqual(memoryOfProject(rs, 'proj', now + 15 * 60000).memory, null, '15 minutes old is still now');
  assert.equal(memoryOfProject(rs.map(({ projects, ...r }) => r), 'proj', now).memory, null, 'no projects');
});

test('memoryOfProject: kit-memory only on 10 fresh readings each over 1 GiB, its words naming each subcommand and size', () => {
  const { memoryOfProject } = fns('memoryOfProject');
  const now = Date.UTC(2026, 11, 7, 12, 0, 30);
  const over = GIB + 3 * 2 ** 20;
  const f = memoryOfProject(projDay(now, Array(10).fill(over)), 'proj', now).finding;
  assert.ok(f, 'raised');
  assert.equal(f.subject, 'proj');
  const hello = Math.floor(over / 3), dash = over - hello;
  assert.equal(f.sizes, `dashboard ${(dash / GIB).toFixed(1)} GB, hello ${(hello / GIB).toFixed(1)} GB`, 'the newest reading\'s subcommands and sizes, largest first');
  assert.match(f.suggestion, /machine memory/);
  assert.match(f.suggestion, /memory\.devteam/);
  assert.equal(memoryOfProject(projDay(now, [...Array(9).fill(over), GIB]), 'proj', now).finding, null, 'one at exactly 1 GiB');
  assert.equal(memoryOfProject(projDay(now, [GIB, ...Array(9).fill(over)]), 'proj', now).finding, null, 'the oldest at exactly 1 GiB');
  assert.equal(memoryOfProject(projDay(now, Array(9).fill(over)), 'proj', now).finding, null, 'nine readings');
  assert.equal(memoryOfProject(projDay(now, Array(10).fill(over)), 'proj', now + 20 * 60000).finding, null, 'the newest 20 minutes old');
  assert.equal(memoryOfProject(projDay(now, Array(10).fill(GIB / 2)), 'proj', now).finding, null, 'another project\'s 5 GiB is not this one\'s');
  assert.equal(memoryOfProject(projDay(now, Array(10).fill(GIB / 2)), 'other', now).finding.subject, 'other', 'each name reads its own entry');
  // more than ten: the last ten count
  assert.ok(memoryOfProject(projDay(now, [GIB, ...Array(10).fill(over)]), 'proj', now).finding, 'an older reading under 1 GiB is past the ten');
});

// The kept day with three lines skipped inside the window and two before it, in one file.
function talliedFile(dir) {
  const lines = dayLines();
  const torn = (l) => l.slice(0, Math.floor(l.length / 2));
  const v2 = (l) => l.replace('"v":1', '"v":2');
  const out = [
    ...lines.slice(0, 5), torn(lines[4]), v2(lines[4]), ...lines.slice(5, 10), // before the window: not counted
    ...lines.slice(10, 500), torn(lines[500]), v2(lines[500]), ...lines.slice(500, 900), torn(lines[900]), ...lines.slice(900),
  ];
  const file = path.join(dir, 'memory.jsonl');
  fs.writeFileSync(file, `${out.join('\n')}\n`);
  return file;
}

test('C8 memoryWindow: a tally counts the torn and refused lines in the window, never those before it', async () => {
  const { memoryWindow } = fns('memoryWindow');
  const dir = scratch();
  try {
    const file = talliedFile(dir);
    const from = Date.parse(keptDay()[0].at);
    const tally = { skipped: 0 };
    const got = await memoryWindow(file, from, tally);
    assert.equal(got.length, 1390);
    assert.deepEqual(Array.from(got, (r) => r.at), keptDay().map((r) => r.at));
    assert.equal(tally.skipped, 3);
    const two = await memoryWindow(file, from);
    assert.deepEqual(Array.from(two, (r) => r.at), Array.from(got, (r) => r.at), 'two arguments: the same readings');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('memoryTail: the last n lines the check passes, oldest first, read from the end; none for a missing file', () => {
  const { memoryTail } = fns('memoryTail');
  const dir = scratch();
  try {
    const file = talliedFile(dir);
    const last = keptDay().slice(-10).map((r) => r.at);
    assert.deepEqual(Array.from(memoryTail(file, 10), (r) => r.at), last);
    assert.deepEqual(Array.from(memoryTail(file, 1), (r) => r.at), [last.at(-1)]);
    fs.appendFileSync(file, `${dayLines().at(-1).replace('"v":1', '"v":2')}\n{"torn`);
    assert.deepEqual(Array.from(memoryTail(file, 2), (r) => r.at), last.slice(-2), 'a refused line and a torn tail are passed over');
    assert.equal(memoryTail(file, 5000).length, 1390 + 10, 'the whole file when it has fewer');
    assert.deepEqual(Array.from(memoryTail(path.join(dir, 'none.jsonl'), 3)), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('task-1 F1: a torn line at the head of a file wholly in the window is counted', async () => {
  const { memoryWindow } = fns('memoryWindow');
  const dir = scratch();
  try {
    const lines = dayLines().slice(10, 20);
    const file = path.join(dir, 'memory.jsonl');
    fs.writeFileSync(file, `{"torn\n${lines.join('\n')}\n`);
    const tally = { skipped: 0 };
    const got = await memoryWindow(file, Date.parse(JSON.parse(lines[0]).at), tally);
    assert.equal(got.length, 10);
    assert.equal(tally.skipped, 1);
    // with an older dated line before it outside the window, it isn't
    fs.writeFileSync(file, `${dayLines()[0]}\n{"torn\n${lines.join('\n')}\n`);
    const t2 = { skipped: 0 };
    await memoryWindow(file, Date.parse(JSON.parse(lines[0]).at), t2);
    assert.equal(t2.skipped, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('task-1 F3: a multi-byte character across the 256 KB chunk boundary reads whole in memoryTail and memoryWindow', async () => {
  const { memoryTail, memoryWindow } = fns('memoryTail', 'memoryWindow');
  const dir = scratch();
  try {
    const file = path.join(dir, 'memory.jsonl');
    const name = (k) => `${'é'.repeat(2000)}-proj${'a'.repeat(k)}`;
    const mk = (i, k = 0) => JSON.stringify({ v: 1, at: atMin(i), working_set: GIB, sessions: 5, projects: { [name(k)]: { rss: 1 } } });
    // pad the newest line, a byte at a time, until the byte 256 KB from the end is inside an é
    let text;
    for (let pad = 0; ; pad++) {
      assert.ok(pad < 8, 'a boundary inside a character within a few bytes');
      text = `${[...Array.from({ length: 80 }, (_, i) => mk(i)), mk(80, pad)].join('\n')}\n`;
      const bytes = Buffer.from(text);
      const at = bytes.length - 262144;
      if (at > 0 && bytes[at] >= 0x80 && bytes[at] <= 0xbf) break;
    }
    fs.writeFileSync(file, text);
    const tail = Array.from(memoryTail(file, 1000), (r) => Object.keys(r.projects)[0]);
    assert.equal(tail.length, 81);
    assert.equal(tail.filter((n) => n === name(0)).length, 80);
    assert.ok(tail.every((n) => !n.includes('�')), 'no character cut in two');
    const tally = { skipped: 0 };
    const win = Array.from(await memoryWindow(file, 0, tally), (r) => Object.keys(r.projects)[0]);
    assert.deepEqual(win, tail);
    assert.equal(tally.skipped, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- machine memory, the command (T2). Ports: the CLI's folder +5, the hub +6 (its base +50, nothing
// listens there), a decoy folder +7, metrics' project +8, a counting server that answers 404 +9, a
// stand-in hub +10.
const devteam = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
const P = { cli: PORTS + 5, hub: PORTS + 6, decoy: PORTS + 7, metrics: PORTS + 8, none: PORTS + 9, stub: PORTS + 10, base: PORTS + 50 };
const stamp = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
// The kept day moved by whole minutes so its newest reading is this minute: the oldest is 1429
// minutes back, so a 24 h window holds all 1390 for 10 minutes whatever second it runs.
function shiftedDay() {
  const rs = keptDay();
  const shift = Math.floor(Date.now() / 60000) * 60000 - Date.parse(rs.at(-1).at);
  return { shift, readings: rs.map((r) => ({ ...r, at: stamp(Date.parse(r.at) + shift) })) };
}
const shiftedAt = (at, shift) => stamp(Date.parse(at) + shift);
const jsonl = (rs) => rs.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';
// A scratch HOME of its own holding lines at .devteam/machine-<port>/memory.jsonl.
function homeWith(port, rs, h = scratch()) {
  const d = path.join(h, '.devteam', `machine-${port}`);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'memory.jsonl'), jsonl(rs));
  return h;
}
function cli(args, { home, port }) {
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_MEMORY_RECORD'].includes(k)) delete env[k];
  delete env.TMUX;
  delete env.TMUX_PANE;
  const r = spawnSync(process.execPath, [devteam, 'machine', 'memory', ...args], { cwd: home, env, encoding: 'utf8', timeout: 60000 });
  const lines = (r.stdout ?? '').split('\n').filter(Boolean);
  return { code: r.status, stdout: r.stdout, stderr: r.stderr, lines, last: lines.at(-1) };
}
const GB1 = (b) => (b / GIB).toFixed(1);

test('C1: machine memory --per-ticket --since 24h ends with the measure, 1.24, as the test works it out', () => {
  const { readings } = shiftedDay();
  const home = homeWith(P.cli, readings);
  const r = cli(['--per-ticket', '--since', '24h'], { home, port: P.cli });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.last, /^\d+\.\d\d$/);
  assert.equal(r.last, measure(readings).gb);
  assert.equal(r.last, '1.24');
  // the default window is 24 h
  assert.equal(cli(['--per-ticket'], { home, port: P.cli }).last, '1.24');
});

test('C2: 59 minutes with 5 or more sessions are not enough readings (exit 1); 60 give a number', () => {
  const { readings } = shiftedDay();
  const only = (n) => { let k = 0; return readings.map((r) => (r.sessions >= 5 && k++ >= n ? { ...r, sessions: 4 } : r)); };
  const r59 = cli(['--per-ticket'], { home: homeWith(P.cli, only(59)), port: P.cli });
  assert.equal(r59.code, 1);
  assert.match(r59.stderr, /not enough readings \(59 minutes with 5 or more sessions\)/);
  assert.doesNotMatch(r59.last ?? '', /^\d+\.\d\d$/, 'no number last');
  const r60 = cli(['--per-ticket'], { home: homeWith(P.cli, only(60)), port: P.cli });
  assert.equal(r60.code, 0, r60.stderr);
  assert.match(r60.last, /^\d+\.\d\d$/);
  assert.equal(r60.last, measure(only(60)).gb);
});

test('C3: readings with no sessions (macOS): --per-ticket exits 1 with the words; the summary says it in place of the kinds', () => {
  const now = Math.floor(Date.now() / 60000) * 60000;
  const mac = Array.from({ length: 100 }, (_, i) => ({ v: 1, at: stamp(now - (99 - i) * 60000), working_set: (8 + (i % 3)) * GIB, max: 16 * GIB, source: 'os' }));
  const home = homeWith(P.cli, mac);
  const per = cli(['--per-ticket'], { home, port: P.cli });
  assert.equal(per.code, 1);
  assert.match(per.stderr, /per-process memory isn't read on this machine/);
  assert.doesNotMatch(per.stderr, /not enough readings/);
  const plainRun = cli([], { home, port: P.cli });
  assert.equal(plainRun.code, 0, plainRun.stderr);
  assert.match(plainRun.lines[0], /^now \(.*\): \d+\.\d GB in use of 16\.0 GB \(\d+%\)$/);
  assert.ok(plainRun.lines.includes("per-process memory isn't read on this machine"));
  assert.ok(!plainRun.lines.some((l) => l.startsWith('at the peak')), 'no kinds or projects lines');
});

test('C4: machine memory prints now, the peak and what held it largest first, and the readings it read', () => {
  const { readings, shift } = shiftedDay();
  const home = homeWith(P.cli, readings);
  const r = cli([], { home, port: P.cli });
  assert.equal(r.code, 0, r.stderr);
  const last = readings.at(-1);
  const when = (at) => `${at.slice(0, 10)} ${at.slice(11, 16)} UTC`;
  assert.equal(r.lines[0], `now (${when(last.at)}): ${GB1(last.working_set)} GB in use of 48.0 GB (${Math.round(last.working_set * 100 / last.max)}%), ceiling 80%; ${last.sessions} sessions, ${(last.working_set / last.sessions / GIB).toFixed(2)} GB per session`);
  assert.equal(r.lines[1], `peak (${when(shiftedAt('2026-11-17T14:18:00Z', shift))}): 41.3 GB in use (86%), 33 sessions, 1.25 GB per session`);
  assert.equal(r.lines[2], 'at the peak, by kind: agents 24.0 GB, devteam 6.3 GB, node 4.1 GB, other 2.9 GB, browsers 2.8 GB, installs 0.4 GB');
  assert.equal(r.lines[3], 'at the peak, by project: mothership 11.4 GB (18 sessions), devteam-dev 8.1 GB (15 sessions)');
  assert.match(r.lines[4], new RegExp(`^1390 readings since \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC from ${home.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\.devteam/machine-${P.cli}/memory\\.jsonl$`));
  assert.equal(r.lines.length, 5);
});

test('C5: --json gives the same as fields; --per-ticket --json adds per_ticket', () => {
  const { readings, shift } = shiftedDay();
  const home = homeWith(P.cli, readings);
  const r = cli(['--json'], { home, port: P.cli });
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.v, 1);
  assert.equal(j.since, '24h');
  assert.equal(j.from, 'file');
  assert.equal(j.path, path.join(home, '.devteam', `machine-${P.cli}`, 'memory.jsonl'));
  assert.equal(j.readings, 1390);
  assert.equal(j.skipped, 0);
  assert.equal(j.now.working_set, readings.at(-1).working_set);
  assert.equal(j.now.at, readings.at(-1).at);
  assert.equal(j.peak.at, shiftedAt('2026-11-17T14:18:00Z', shift));
  assert.equal(j.peak.working_set, 44343552549);
  assert.deepEqual(j.peak.kinds.map((k) => k.kind), ['agent', 'devteam', 'node', 'other', 'browser', 'install']);
  assert.deepEqual(j.peak.projects.map((p) => p.name), ['mothership', 'devteam-dev']);
  assert.equal(j.per_process, true);
  assert.equal(j.per_ticket, undefined);
  const p = cli(['--per-ticket', '--json'], { home, port: P.cli });
  assert.equal(p.code, 0, p.stderr);
  assert.deepEqual(JSON.parse(p.stdout).per_ticket, { gb: 1.24, minutes: 979, top: 98 });
});

test('C6: DEVTEAM_HUB_PORT names the folder it reads; another port\'s folder in the same HOME is not read', () => {
  const { readings } = shiftedDay();
  const doubled = readings.map((r) => ({ ...r, working_set: r.working_set * 2 }));
  const home = homeWith(P.cli, readings);
  homeWith(4320, doubled, home);
  homeWith(P.decoy, doubled, home);
  const r = cli([], { home, port: P.cli });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.lines[1], /: 41\.3 GB in use \(86%\)/, 'the port\'s own peak');
  const d = cli([], { home, port: P.decoy });
  assert.match(d.lines[1], /: 82\.6 GB in use/, 'the decoy port reads its own');
});

// A server on P.none, in a process of its own (spawnSync stops this one's event loop), that answers
// 404 to everything and writes a line to a file for each request it is asked.
const askedFile = path.join(scratch(), 'asked');
fs.writeFileSync(askedFile, '');
const asked = () => cliRead(fs.readFileSync, fs, askedFile, 'utf8').length;
const NOT_HUB = `const fs = require('node:fs'); require('node:http').createServer((req, res) => { fs.appendFileSync(process.argv[2], 'x'); res.writeHead(404); res.end('no'); }).listen(Number(process.argv[1]), '127.0.0.1', () => console.log('up'));`;
const notHub = spawn(process.execPath, ['-e', NOT_HUB, String(P.none), askedFile], { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r, j) => { notHub.stdout.once('data', r); notHub.once('exit', () => j(new Error('the 404 server exited'))); });
notHub.removeAllListeners('exit');
after(() => { notHub.kill('SIGKILL'); });

// The hub, on P.hub, with HOME A holding the shifted day and its recorder off; a watcher holding a
// pipe from this process ends the hub's group if this process dies first (as box-memory-e2e's).
const HUB_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
let stopHub = () => {};
after(() => stopHub());
async function startHub(home) {
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(P.hub), DEVTEAM_PORT_BASE: String(P.base), DEVTEAM_MEMORY_RECORD: 'off' };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_HOME', 'DEVTEAM_IMAGE_HUB', 'TMUX', 'TMUX_PANE']) delete env[k];
  const p = spawn(process.execPath, [devteam, 'hub'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const w = spawn(process.execPath, ['-e', HUB_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  p.stderr.on('data', (b) => { out += b; });
  stopHub = () => { try { w.kill('SIGKILL'); } catch {} if (p.exitCode === null && p.signalCode === null) return new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }); };
  const up = () => new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: P.hub, path: '/instances.json', headers: { host: `127.0.0.1:${P.hub}` }, timeout: 5000 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    r.on('timeout', () => r.destroy());
    r.on('error', () => resolve(p.exitCode !== null));
  });
  await until(up, `the hub on ${P.hub}`);
  assert.equal(p.exitCode, null, `the hub runs (${out})`);
}

test('C7: with no folder for its port, it reads the hub\'s /memory.json, unthinned for 24 h: the same measure', async () => {
  const { readings } = shiftedDay();
  const a = homeWith(P.hub, readings);
  const b = scratch();
  await startHub(a);
  const fromFile = cli(['--per-ticket'], { home: a, port: P.hub });
  assert.equal(fromFile.code, 0, fromFile.stderr);
  assert.equal(fromFile.last, '1.24');
  const fromHub = cli(['--per-ticket'], { home: b, port: P.hub });
  assert.equal(fromHub.code, 0, fromHub.stderr);
  assert.equal(fromHub.last, fromFile.last);
  assert.match(fromHub.stdout, new RegExp(`from the hub on ${P.hub}`));
  const j = JSON.parse(cli(['--json'], { home: b, port: P.hub }).stdout);
  assert.equal(j.from, 'hub');
  assert.equal(j.port, P.hub);
  assert.equal(j.path, undefined);
  assert.equal(j.readings, 1390, 'unthinned: every minute');
  // over 24 h the hub thins: said so, and far fewer readings
  const wide = cli(['--since', '2d'], { home: b, port: P.hub });
  assert.equal(wide.code, 0, wide.stderr);
  assert.match(wide.lines.at(-1), /thinned/);
  assert.ok(Number(/^(\d+) readings/.exec(wide.lines.at(-1))[1]) < 1390);
  await stopHub();
});

test('C7: --per-ticket over 24 h from the hub refuses before asking; no hub answering is no readings', () => {
  const b = scratch();
  const before = asked();
  const wide = cli(['--per-ticket', '--since', '2d'], { home: b, port: P.none });
  assert.equal(wide.code, 1);
  assert.match(wide.stderr, /--per-ticket reads unthinned readings: the hub gives those only for 24 hours or less; use --since 24h, or run it where the file is/);
  assert.equal(asked(), before, 'the hub was not asked');
  const none = cli([], { home: b, port: P.none });
  assert.equal(none.code, 1);
  assert.match(none.stderr, new RegExp(`no readings: no ${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\.devteam/machine-${P.none}, and no hub answers on 127\\.0\\.0\\.1:${P.none}`));
  assert.equal(asked(), before + 1, 'asked once');
  assert.equal(none.stdout, '');
  // a folder with no file, or no reading in the window, is no readings since
  const empty = scratch();
  fs.mkdirSync(path.join(empty, '.devteam', `machine-${P.cli}`), { recursive: true });
  const e = cli([], { home: empty, port: P.cli });
  assert.equal(e.code, 1);
  assert.match(e.stderr, /no readings since \d{4}-\d\d-\d\d \d\d:\d\d UTC \(.*memory\.jsonl\)/);
});

test('C8: lines it skips in the window are counted and said; lines before it are not', () => {
  const { readings } = shiftedDay();
  const now = Math.floor(Date.now() / 60000) * 60000;
  const lines = readings.map((r) => JSON.stringify(r));
  const old = keptDay().slice(0, 4).map((r, i) => JSON.stringify({ ...r, at: stamp(now - 30 * 3600000 + i * 60000) }));
  const torn = (l) => l.slice(0, Math.floor(l.length / 2));
  const v2 = (l) => l.replace('"v":1', '"v":2');
  const file = [...old.slice(0, 2), torn(old[2]), v2(old[2]), ...old.slice(2), ...lines.slice(0, 400), torn(lines[400]), v2(lines[400]), ...lines.slice(400, 800), torn(lines[800]), ...lines.slice(800)];
  const home = homeWith(P.cli, file);
  const r = cli(['--per-ticket'], { home, port: P.cli });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.lines.at(-2), /^1390 readings since .*; 3 lines skipped$/);
  assert.equal(r.last, '1.24');
  assert.equal(JSON.parse(cli(['--json'], { home, port: P.cli }).stdout).skipped, 3);
});

test('C16: a bad --since is a usage error (exit 2) naming --since, with or without --json, and prints nothing', () => {
  const home = homeWith(P.cli, shiftedDay().readings);
  for (const args of [['--since', '9d'], ['--since', '0h'], ['--since', '1w'], ['--since']]) {
    for (const extra of [[], ['--json']]) {
      const r = cli([...extra, ...args], { home, port: P.cli });
      assert.equal(r.code, 2, `${[...extra, ...args].join(' ')}: ${r.stderr}`);
      assert.match(r.stderr, /--since/);
      assert.equal(r.stdout, '');
    }
  }
});

test('task-2 F1, F4: a per-ticket error comes after the summary: in --json as per_ticket.error, exit 1', () => {
  const { readings } = shiftedDay();
  let k = 0;
  const few = readings.map((r) => (r.sessions >= 5 && k++ >= 59 ? { ...r, sessions: 4 } : r));
  const home = homeWith(P.cli, few);
  const words = 'not enough readings (59 minutes with 5 or more sessions)';
  const text = cli(['--per-ticket'], { home, port: P.cli });
  assert.equal(text.code, 1);
  assert.match(text.lines[0], /^now \(/, 'the summary first');
  assert.match(text.last, /^1390 readings since /, 'the summary whole, and no number after it');
  assert.match(text.stderr, /not enough readings \(59 minutes/);
  const j = cli(['--per-ticket', '--json'], { home, port: P.cli });
  assert.equal(j.code, 1);
  const o = JSON.parse(j.stdout);
  assert.deepEqual(o.per_ticket, { error: words });
  assert.equal(o.readings, 1390);
  const now = Math.floor(Date.now() / 60000) * 60000;
  const mac = Array.from({ length: 100 }, (_, i) => ({ v: 1, at: stamp(now - (99 - i) * 60000), working_set: 8 * GIB, max: 16 * GIB, source: 'os' }));
  const m = cli(['--per-ticket', '--json'], { home: homeWith(P.cli, mac), port: P.cli });
  assert.equal(m.code, 1);
  assert.deepEqual(JSON.parse(m.stdout).per_ticket, { error: "per-process memory isn't read on this machine" });
  assert.equal(JSON.parse(m.stdout).per_process, false);
});

// A stand-in hub on P.stub, in a process of its own, whose /memory.json answers as the mode file says:
// hang (never answers), notjson, shape ({ v: 2 }), big (33 MB), or good (the body file as it is).
const stubDir = scratch();
const modeFile = path.join(stubDir, 'mode');
const bodyFile = path.join(stubDir, 'body');
const STUB = `const fs = require('node:fs'); const [port, mode, body] = process.argv.slice(1);
require('node:http').createServer((req, res) => {
  const m = fs.readFileSync(mode, 'utf8');
  if (m === 'hang') return;
  res.writeHead(200, { 'content-type': 'application/json' });
  if (m === 'notjson') return res.end('not json');
  if (m === 'shape') return res.end(JSON.stringify({ v: 2, readings: [] }));
  if (m === 'big') { const pad = ' '.repeat(1048576); res.write('{"v":1,"readings":[]'); let n = 0; const more = () => { while (n < 33) { n++; if (!res.write(pad)) return res.once('drain', more); } res.end('}'); }; return more(); }
  res.end(fs.readFileSync(body));
}).listen(Number(port), '127.0.0.1', () => console.log('up'));`;
fs.writeFileSync(modeFile, 'good');
const stub = spawn(process.execPath, ['-e', STUB, String(P.stub), modeFile, bodyFile], { stdio: ['ignore', 'pipe', 'ignore'] });
await new Promise((r, j) => { stub.stdout.once('data', r); stub.once('exit', () => j(new Error('the stand-in hub exited'))); });
stub.removeAllListeners('exit');
after(() => { stub.kill('SIGKILL'); });

test('task-2 F2: a hub that hangs, answers with no JSON, the wrong shape or over 32 MB is no hub', () => {
  const b = scratch();
  const words = new RegExp(`no readings: no .*machine-${P.stub}, and no hub answers on 127\\.0\\.0\\.1:${P.stub}`);
  for (const mode of ['notjson', 'shape', 'big', 'hang']) {
    fs.writeFileSync(modeFile, mode);
    const t0 = Date.now();
    const r = cli([], { home: b, port: P.stub });
    assert.equal(r.code, 1, `${mode}: ${r.stderr}`);
    assert.match(r.stderr, words, mode);
    assert.equal(r.stdout, '', mode);
    if (mode === 'hang') assert.ok(Date.now() - t0 < 30000, 'given up within its 10 s');
  }
});

test('task-2 F3: each reading the hub gives is checked again: a refused one is skipped and counted', () => {
  const b = scratch();
  const good = shiftedDay().readings.slice(-3);
  fs.writeFileSync(bodyFile, JSON.stringify({ v: 1, readings: [good[0], { ...good[1], v: 2 }, { ...good[1], working_set: -1 }, good[2]] }));
  fs.writeFileSync(modeFile, 'good');
  const r = cli([], { home: b, port: P.stub });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.last, new RegExp(`^2 readings since .* from the hub on ${P.stub}; 2 lines skipped$`));
  const j = JSON.parse(cli(['--json'], { home: b, port: P.stub }).stdout);
  assert.equal(j.readings, 2);
  assert.equal(j.skipped, 2);
});

// T4: metrics' memory and kit-memory (C11, C12), in a project of its own and a HOME of its own.
const metricsBase = scratch();
const metricsHome = path.join(metricsBase, 'home');
const metricsProj = bareProject(metricsBase, 'proj');
function metricsRun(rs) {
  const d = path.join(metricsHome, '.devteam', `machine-${P.metrics}`);
  fs.rmSync(path.join(d, 'memory.jsonl'), { force: true });
  if (rs) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'memory.jsonl'), jsonl(rs)); }
  const env = { ...process.env, HOME: metricsHome, DEVTEAM_HUB_PORT: String(P.metrics) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_MEMORY_RECORD'].includes(k)) delete env[k];
  delete env.TMUX;
  delete env.TMUX_PANE;
  fs.mkdirSync(metricsHome, { recursive: true });
  const r = spawnSync(process.execPath, [path.join(metricsProj, 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'metrics', '--json'], { cwd: metricsProj, env, encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
// n readings a minute apart, the newest ageMin minutes old, each with proj's entry from mk(i) and a decoy
function memReadings(n, mk, ageMin = 0) {
  const newest = Math.floor(Date.now() / 60000) * 60000 - ageMin * 60000;
  return Array.from({ length: n }, (_, i) => ({
    v: 1, at: stamp(newest - (n - 1 - i) * 60000), working_set: 8 * GIB, max: 512 * GIB, source: 'cgroup', sessions: 3,
    projects: { proj: mk(i), other: { rss: 77 * GIB, sessions: 9, devteam: { dashboard: 77 * GIB } } },
  }));
}
const heavy = () => ({ rss: 3 * GIB, sessions: 2, devteam: { dashboard: 1.5 * GIB, wait: 0.75 * GIB, hello: 2 ** 30 } });
const kitMem = (j) => j.findings.filter((x) => x.kind === 'kit-memory');

test('C11: metrics --json memory is the newest reading of this project\'s entry, and null with no file', () => {
  const rs = memReadings(10, (i) => ({ rss: (i + 1) * GIB, sessions: i + 1, devteam: { dashboard: 1000 + i, wait: 50 + i } }));
  const j = metricsRun(rs);
  const last = rs.at(-1).projects.proj;
  assert.deepEqual(j.memory, { at: rs.at(-1).at, project: { rss: last.rss, sessions: last.sessions }, devteam: last.devteam });
  assert.equal(metricsRun(null).memory, null);
});

test('C12: kit-memory only for 10 fresh readings each over 1 GiB in the project\'s devteam processes', () => {
  const j = metricsRun(memReadings(10, heavy));
  const fs_ = kitMem(j);
  assert.equal(fs_.length, 1);
  assert.equal(fs_[0].severity, 'low');
  assert.equal(fs_[0].subject, 'proj');
  assert.equal(fs_[0].detail, 'this project\'s devteam processes held over 1 GB in each of the last 10 readings; the newest: dashboard 1.5 GB, hello 1.0 GB, wait 0.8 GB');
  const atEdge = memReadings(10, (i) => (i === 4 ? { rss: GIB, sessions: 1, devteam: { dashboard: 2 ** 30 } } : heavy()));
  assert.equal(kitMem(metricsRun(atEdge)).length, 0, 'one reading at exactly 1 GiB');
  assert.equal(kitMem(metricsRun(memReadings(9, heavy))).length, 0, '9 readings');
  assert.equal(kitMem(metricsRun(memReadings(10, heavy, 20))).length, 0, 'newest 20 minutes old');
});

test('C13: supervisor.md section 4 names machine memory and a kit-memory row to stop or restart the helper', () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(root, 'docs', 'devteam', 'process', 'supervisor.md'), 'utf8');
  const i = doc.indexOf('## 4. Fixing drift'), j = doc.indexOf('## 5.', i);
  assert.ok(i >= 0 && j > i, 'section 4 is in supervisor.md');
  const sec = doc.slice(i, j);
  assert.ok(sec.includes('machine memory'), 'machine memory not found in section 4');
  assert.ok(sec.includes('kit-memory'), 'kit-memory not found in section 4');
  const row = sec.split('\n').find((l) => l.startsWith('|') && l.includes('kit-memory'));
  assert.ok(row, 'a table row names kit-memory');
  assert.match(row, /stop or restart/);
});

test('task-4 F1: a readings file that can\'t be read (a folder in its place) leaves memory null and never stops metrics', () => {
  const file = path.join(metricsHome, '.devteam', `machine-${P.metrics}`, 'memory.jsonl');
  fs.rmSync(file, { recursive: true, force: true });
  fs.mkdirSync(file, { recursive: true });
  try {
    const env = { ...process.env, HOME: metricsHome, DEVTEAM_HUB_PORT: String(P.metrics) };
    for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_MEMORY_RECORD'].includes(k)) delete env[k];
    delete env.TMUX;
    delete env.TMUX_PANE;
    const r = spawnSync(process.execPath, [path.join(metricsProj, 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'metrics', '--json'], { cwd: metricsProj, env, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout);
    assert.equal(j.memory, null);
    assert.equal(kitMem(j).length, 0);
  } finally { fs.rmSync(file, { recursive: true, force: true }); }
});
