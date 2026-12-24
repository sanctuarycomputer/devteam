// The hub's Overview opens with the box strip (kit-847): from the hub's /box-health.json (box-health@1),
// in place of the memory line, a lead line (room for workers and what limits it), four tiles (CPU, Memory,
// Disk, Disk waits) that each open a panel, and the box line at the foot; the Memory tile's panel holds the
// 24-hour memory line. A hub without the route keeps the memory line. Its rules are a pure module of
// the hub app (hub-overview-box-health), run here over every answer of the contract's fake
// (test/fixtures/box-health/contract/answer.mjs); the page runs in headless Chrome against a fixture hub
// serving the built hub (docs/devteam/apps/hub/) and the fake's respond(). The words below are the mock's (project/artifacts/box-health-mock in
// devteam-dev), with the differences the spec names ("Full:" for "No room", the just-restarted lead).
// Run: env -u TMUX HOME="$(mktemp -d)" /usr/local/bin/node --test --test-concurrency=2 test/box-health-page.test.mjs
// (Node 22: on 18 the Chrome tests skip).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { freePort, kit, testDir, until } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { answer, respond, STATES, MORE, NOW, CLAUDE_WHY, CLAUDE_WHY_OTHER } from './fixtures/box-health/contract/answer.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
// the hub app's source, for what only its text shows (A16)
const appText = (f) => cliRead(fs.readFileSync, fs, path.join(testDir, '..', 'apps', 'hub', 'src', f), 'utf8');
// the strip's rules: the hub app's own module (apps/hub/src/lib/hub-overview-box-health.ts, compiled by its build)
const BOX_HEALTH = path.join(testDir, '..', 'apps', 'hub', 'lib-dist', 'lib', 'hub-overview-box-health.js');
const RULES = fs.existsSync(BOX_HEALTH) ? await import(pathToFileURL(BOX_HEALTH).href) : null;
const plain = (v) => JSON.parse(JSON.stringify(v)); // out of the vm's realm, for deepEqual
function strip() {
  assert.ok(RULES, 'build apps/hub first (npm run build): no lib-dist/lib/hub-overview-box-health.js');
  // the module's one copied line is the memory module's text (ruling m-20261129-043157380: a lib imports no other)
  const lineOf = (m) => /^(?:export )?(const memoryMap = .*)$/m.exec(appText(`lib/${m}.ts`))?.[1];
  assert.ok(lineOf('hub-overview-box-health'));
  assert.equal(lineOf('hub-overview-box-health'), lineOf('hub-overview-memory'), "memoryMap is the memory module's");
  return RULES;
}
const view = (a, failed = false) => plain(strip().boxHealthView(a, failed));
const tiles = (v) => v.tiles.map((t) => [t.name, t.value, t.unit, t.sub, t.amber]);

// A1: each state's lead, tiles and foot, written out
const HOST = "The box may use 12 of these; other machines share the rest, so the bars are the host's.";
const SAY = {
  normal: {
    lead: ['Room for 7 more workers', false, 'Memory limits it: 7 fit by memory, 9 by CPU; 12 by Claude capacity; 11 tickets are ready.'],
    tiles: [['CPU', '6.4', 'of 12 cores', 'waiting for CPU 4% of the last minute', ''], ['Memory', '25.1', 'of 48 GB', '13.3 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'shrinking 0.6 GB an hour, full in about 3 days', ''], ['Disk waits', '2', '% of the last minute', 'every task waiting 0%', '']],
    foot: ['Restarted 9 hours ago', 'Out-of-memory kills since 0', 'GitHub 3,120 of 5,000 left, resets 18:40 UTC', 'Box kit v0.89.0, the latest'],
  },
  'cpu-full': {
    lead: ['Full: no room for more workers', true, 'CPU limits it: 11.8 of 12 cores in use, tasks waited for CPU 52% of the last minute. Memory has room for 4.'],
    tiles: [['CPU', '11.8', 'of 12 cores', 'waiting for CPU 52% of the last minute', 'full'], ['Memory', '30.3', 'of 48 GB', '8.1 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'steady over the last hour', ''], ['Disk waits', '4', '% of the last minute', 'every task waiting 0%', '']],
  },
  'claude-runs-out': {
    lead: ['Full: no room for more workers', true, 'Claude capacity limits it: at this rate every account is used up about 31 hours from now, before the next reset. By memory 7 fit, by CPU 9.'],
    tiles: [['CPU', '7.1', 'of 12 cores', 'waiting for CPU 6% of the last minute', ''], ['Memory', '26', 'of 48 GB', '12.4 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'steady over the last hour', ''], ['Disk waits', '2', '% of the last minute', 'every task waiting 0%', '']],
  },
  'few-ready': {
    lead: ['Room for 7 more workers', false, 'Ready tickets limit it: 2 can start now; memory has room for 7, CPU for 9.'],
    tiles: [['CPU', '4', 'of 12 cores', 'waiting for CPU 1% of the last minute', ''], ['Memory', '21.2', 'of 48 GB', '17.2 GB below the ceiling', ''], ['Disk', '45', 'GB free of 246', 'steady over the last hour', ''], ['Disk waits', '1', '% of the last minute', 'every task waiting 0%', '']],
  },
  'no-cswap': {
    lead: ['Room for 7 more workers', false, 'Memory limits it: 7 fit by memory, 9 by CPU; 11 tickets are ready.'],
    tiles: [['CPU', '6.4', 'of 12 cores', 'waiting for CPU 4% of the last minute', ''], ['Memory', '25.1', 'of 48 GB', '13.3 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'steady over the last hour', ''], ['Disk waits', '2', '% of the last minute', 'every task waiting 0%', '']],
  },
  'just-restarted': {
    lead: ['Room for 9 more workers', false, "Memory limits it: 9 fit by memory, 12 by CPU; 10 tickets are ready. website isn't counted: its count isn't known. The token forecast needs more readings."],
    tiles: [['CPU', '3.2', 'of 12 cores', 'waiting for CPU 2% of the last minute', ''], ['Memory', '9.8', 'of 48 GB', '28.6 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'measuring', ''], ['Disk waits', '6', '% of the last minute', 'every task waiting 0%', '']],
    foot: ['Restarted 12 minutes ago', 'Out-of-memory kills since 0', 'GitHub 3,120 of 5,000 left, resets 18:40 UTC', 'Box kit v0.89.0, the latest'],
  },
  laptop: {
    lead: [null, false, "Room for workers isn't measured on this machine."],
    tiles: [['CPU', '2.1', 'of 8 cores', 'load 2.4', ''], ['Memory', '11.2', 'of 16 GB', '4.8 GB available', ''], ['Disk', '210', 'GB free of 494', 'steady over the last hour', ''], ['Disk waits', '—', 'not read here', '', '']],
    foot: ['Up 6 days', 'GitHub 4,812 of 5,000 left, resets 19:10 UTC', 'Kit v0.89.0, the latest'],
  },
};
// A2: each state's panels, written out: [cpu, mem, disk, io]
const cpuPanel = (used, some, held) => ({ title: "Each of the host's 32 cores", note: HOST, cores: 32, caption: 'CPU now', rows: [['In use', `${used} of 12 cores`], ['Host load over 1, 5 and 15 minutes', '15.4 30.8 30.3'], ['Tasks waiting for CPU, last minute', `${some}%`], ['Held at the 12-core limit, last minute', `${held}%`]] });
const memPanel = (used, avail) => ({ title: 'Last 24 hours', caption: 'Memory now', rows: [['In use', `${used} of 48 GB`], ['Available', `${avail} GB`], ['New work waits at (the ceiling)', '38.4 GB'], ['Swap', 'none on this box'], ['Tasks waiting for memory, last minute', '0%']] });
const diskPanel = (free, trend) => ({ tables: [{ caption: 'Where worktrees live', rows: [['Free', `${free} of 246 GB`], ['Inodes free', '7 of 16.4 million'], ['Over the last hour', trend]] }] });
const ioPanel = (n) => ({ caption: 'Disk waits', rows: [['Some tasks waiting, last 10 s', `${n}%`], ['Some tasks waiting, last minute', `${n}%`], ['Every task waiting, last minute', '0%']], line: null });
const PANELS = {
  normal: [cpuPanel('6.4', 4, 3), memPanel('25.1', '22.9'), diskPanel('44', 'shrinking 0.6 GB an hour, full in about 3 days'), ioPanel(2)],
  'cpu-full': [cpuPanel('11.8', 52, 88), memPanel('30.3', '17.7'), diskPanel('44', 'steady over the last hour'), ioPanel(4)],
  'claude-runs-out': [cpuPanel('7.1', 6, 3), memPanel('26', '22'), diskPanel('44', 'steady over the last hour'), ioPanel(2)],
  'few-ready': [cpuPanel('4', 1, 3), memPanel('21.2', '26.8'), diskPanel('45', 'steady over the last hour'), ioPanel(1)],
  'no-cswap': [cpuPanel('6.4', 4, 3), memPanel('25.1', '22.9'), diskPanel('44', 'steady over the last hour'), ioPanel(2)],
  'just-restarted': [cpuPanel('3.2', 2, 3), memPanel('9.8', '38.2'), diskPanel('44', 'measuring'), ioPanel(6)],
  laptop: [
    { title: 'Each core', note: null, cores: 8, caption: 'CPU now', rows: [['In use', '2.1 of 8 cores'], ['Load over 1, 5 and 15 minutes', '2.4 2.2 2.1']] },
    { title: 'Last 24 hours', caption: 'Memory now', rows: [['In use', '11.2 of 16 GB'], ['Available', '4.8 GB']] },
    { tables: [{ caption: 'Where worktrees live', rows: [['Free', '210 of 494 GB'], ['Over the last hour', 'steady over the last hour']] }] },
    { caption: 'Disk waits', rows: [], line: "Disk waits aren't read on this machine." },
  ],
};
const panelsOf = (v) => {
  const p = v.panels;
  return [{ title: p.cpu.title, note: p.cpu.note, cores: p.cpu.cores.length, caption: p.cpu.caption, rows: p.cpu.rows }, { title: p.mem.title, caption: p.mem.caption, rows: p.mem.rows }, { tables: p.disk.tables }, { caption: p.io.caption, rows: p.io.rows, line: p.io.line }];
};

test('A1: each state of the mock gives its lead, tiles and foot', () => {
  for (const state of STATES) {
    const v = view(answer(state));
    const want = SAY[state];
    assert.deepEqual([v.lead.big, v.lead.amber, v.lead.words], want.lead, `${state}: the lead`);
    assert.equal(v.lead.asOf, null, `${state}: no "as of" while answers come`);
    assert.deepEqual(tiles(v), want.tiles, `${state}: the tiles`);
    if (want.foot) assert.deepEqual(v.foot, want.foot, `${state}: the foot`);
    else assert.deepEqual(v.foot, SAY.normal.foot, `${state}: the foot`);
  }
});

test('A2: each state of the mock gives its opened panels', () => {
  for (const state of STATES) assert.deepEqual(panelsOf(view(answer(state))), PANELS[state], `${state}: the panels`);
  // the bars are the host's cores, each its share as a percent
  const v = view(answer('normal'));
  assert.deepEqual(v.panels.cpu.cores.slice(0, 3), [35, 57, 5]);
});

test('A3: an absent field is left out, never 0, NaN or undefined', () => {
  const a = answer('normal');
  delete a.now.io; delete a.now.disks[0].bytes_per_hour; delete a.now.cpu.some60; delete a.box.github; delete a.headroom.memory;
  const v = view(a);
  assert.deepEqual(tiles(v), [['CPU', '6.4', 'of 12 cores', 'load 15.4', ''], ['Memory', '25.1', 'of 48 GB', '13.3 GB below the ceiling', ''], ['Disk', '44', 'GB free of 246', 'measuring', ''], ['Disk waits', '—', 'not read here', '', '']]);
  assert.equal(v.lead.words, 'Memory limits it: 9 by CPU; 12 by Claude capacity; 11 tickets are ready.');
  assert.deepEqual(v.panels.cpu.rows.map((r) => r[0]), ['In use', 'Host load over 1, 5 and 15 minutes', 'Held at the 12-core limit, last minute']);
  assert.equal(v.panels.io.line, "Disk waits aren't read on this machine.");
  assert.deepEqual(v.foot, ['Restarted 9 hours ago', 'Out-of-memory kills since 0', 'Box kit v0.89.0, the latest']);
  // no answer of the fake gives a word that came from a missing number
  for (const state of [...STATES, ...MORE]) {
    const text = JSON.stringify(view(answer(state)));
    for (const bad of ['NaN', 'undefined', 'null of', 'Infinity', 'of null']) assert.ok(!text.includes(bad), `${state}: no ${bad} in ${text.slice(0, 200)}`);
  }
  // a whole answer missing, or one that isn't an object, draws nothing
  assert.equal(view(null), null);
  assert.equal(view({ v: 1 }), null);
});

test('A4: the extra answers: a past run-out, an unknown reason, and the contract\'s sentences', () => {
  assert.equal(view(answer('park-no-rate')).lead.words, 'Claude capacity limits it: every account is used up now. By memory 7 fit, by CPU 9.');
  const ends = (state, s) => { const w = view(answer(state)).lead.words; assert.ok(w.endsWith(` ${s}`), `${state}: ${w}`); };
  ends('why-unknown', CLAUDE_WHY_OTHER);
  ends('top-step-lasts', "Claude capacity doesn't limit it.");
  // the machine's last prune, beside the disk figure and in its panel
  const rc = view(answer('top-step-lasts'));
  assert.match(rc.tiles[2].sub, / · reclaimable: 41 GB, 3 processes$/);
  assert.ok(rc.panels.disk.tables[0].rows.some((r) => r[0] === 'Reclaimable (machine prune)' && r[1] === '41 GB, 3 processes'), JSON.stringify(rc.panels.disk.tables[0].rows));
  assert.ok(!JSON.stringify(view(answer('normal')).tiles).includes('reclaimable'), 'no prune: no words');
  ends('no-claude-use', CLAUDE_WHY['no-claude-use']);
  ends('none-by-workers', CLAUDE_WHY['none-by-workers']);
  ends('no-projection', CLAUDE_WHY['no-projection']);
  assert.equal(CLAUDE_WHY['no-claude-use'], 'No Claude use was measured on this machine in the last hour.');
  assert.equal(CLAUDE_WHY['none-by-workers'], "None of the last hour's measured Claude use is by a worker.");
  // one room, one ready, two unknown fleets
  const a = answer('normal');
  Object.assign(a.headroom, { room: 1, ready: 1, ready_unknown: ['alpha', 'beta'] });
  assert.equal(view(a).lead.big, 'Room for 1 more worker');
  assert.equal(view(a).lead.words, "Memory limits it: 7 fit by memory, 9 by CPU; 12 by Claude capacity; 1 ticket is ready. alpha, beta aren't counted: their counts aren't known.");
});

test('A1, A3: the edges of each rule', () => {
  const with_ = (f) => { const a = answer('normal'); f(a); return view(a); };
  // CPU is full at 40% of the last minute waiting, not below
  assert.equal(with_((a) => { a.now.cpu.some60 = 40; }).tiles[0].amber, 'full');
  assert.equal(with_((a) => { a.now.cpu.some60 = 39.4; }).tiles[0].amber, '');
  // memory at the ceiling: amber, and new work waits; just under it, the GB below
  const at = with_((a) => { a.now.memory.used = 0.8 * 48e9; }).tiles[1];
  assert.deepEqual([at.value, at.sub, at.amber], ['38.4', 'new work waits for room', 'at the ceiling']);
  assert.deepEqual(with_((a) => { a.now.memory.used = 0.8 * 48e9 - 1e8; }).tiles[1].sub, '0.1 GB below the ceiling');
  assert.equal(with_((a) => { a.now.memory.used = 0.8 * 48e9 - 1e8; }).tiles[1].amber, '');
  // the disk: growing, steady under 0.05 GB an hour, full in hours under 48, else days
  const disk = (bph) => with_((a) => { a.now.disks[0].bytes_per_hour = bph; }).tiles[2].sub;
  assert.equal(disk(1.2e9), 'growing 1.2 GB an hour');
  assert.equal(disk(0.049e9), 'steady over the last hour');
  assert.equal(disk(-0.049e9), 'steady over the last hour');
  assert.equal(disk(-0.05e9), 'shrinking 0.1 GB an hour, full in about 37 days');
  assert.equal(disk(-1e9), 'shrinking 1 GB an hour, full in about 44 hours');
  assert.equal(disk(-0.92e9), 'shrinking 0.9 GB an hour, full in about 48 hours');
  assert.equal(disk(-0.9e9), 'shrinking 0.9 GB an hour, full in about 2 days');
  // the lead by binds: none or unknown, cpu with nothing read, ready with no starts, memory with nothing
  assert.equal(with_((a) => { delete a.headroom.binds; }).lead.words, '7 fit by memory, 9 by CPU.');
  assert.equal(with_((a) => { a.headroom.binds = 'something-new'; }).lead.words, '7 fit by memory, 9 by CPU.');
  assert.equal(with_((a) => { a.headroom.binds = 'cpu'; delete a.now.cpu.used; delete a.now.cpu.some60; }).lead.words, 'CPU limits it. Memory has room for 7.');
  assert.equal(with_((a) => { a.headroom.binds = 'ready'; delete a.headroom.starts; }).lead.words, 'Ready tickets limit it; memory has room for 7, CPU for 9.');
  assert.equal(with_((a) => { for (const k of ['memory', 'cpu', 'claude', 'ready']) delete a.headroom[k]; }).lead.words, 'Memory limits it.');
  assert.equal(with_((a) => { a.headroom.binds = 'claude'; delete a.claude.projection; }).lead.words, 'Claude capacity limits it. By memory 7 fit, by CPU 9.');
  // a run-out after the next reset doesn't say "before the next reset"
  assert.equal(view((() => { const a = answer('claude-runs-out'); a.claude.projection.next_reset_at = a.claude.projection.runs_out_at; return a; })()).lead.words, 'Claude capacity limits it: at this rate every account is used up about 31 hours from now. By memory 7 fit, by CPU 9.');
  // one up an hour, and over 48 hours, in days
  assert.equal(with_((a) => { a.box.started_at = '2026-11-24T17:39:00Z'; }).foot[0], 'Restarted 1 hour ago');
  assert.equal(with_((a) => { a.box.started_at = '2026-11-22T18:00:00Z'; a.box.latest = 'v0.90.0'; }).foot.join(' · '), 'Restarted 2 days ago · Out-of-memory kills since 0 · GitHub 3,120 of 5,000 left, resets 18:40 UTC · Box kit v0.89.0, v0.90.0 is out');
});

test('A5: the tiles\' sparks follow the samples across the hour', () => {
  const xy = (d) => d.trim().split(/[ML]/).filter(Boolean).map((p) => p.split(',').map(Number));
  const normal = xy(view(answer('normal')).tiles[0].spark);
  assert.equal(normal.length, 720);
  assert.ok(normal[0][0] < 1, `starts at the hour's start: ${normal[0]}`);
  assert.equal(normal.at(-1)[0], 240);
  assert.ok(Math.abs(normal.at(-1)[1] - (26 - 24 * 6.4 / 12)) < 0.1, `the last y: ${normal.at(-1)}`);
  const first = answer('normal').samples[0];
  assert.ok(Math.abs(normal[0][1] - (26 - 24 * first.cpu / 12)) < 0.1, 'the first y');
  const restarted = xy(view(answer('just-restarted')).tiles[0].spark);
  assert.ok(restarted[0][0] >= 190, `a hub up 12 minutes draws the hour's last fifth: ${restarted[0]}`);
  // memory of the max, disk used of the total, waits of 100
  const [, mem, disk, io] = view(answer('normal')).tiles.map((t) => xy(t.spark).at(-1)[1]);
  assert.ok(Math.abs(mem - (26 - 24 * 25.1 / 48)) < 0.1);
  assert.ok(Math.abs(disk - (26 - 24 * (246 - 44) / 246)) < 0.1);
  assert.ok(Math.abs(io - (26 - 24 * 0.02)) < 0.1);
  assert.equal(view(answer('laptop')).tiles[3].spark, '', 'no waits read, no line');
  assert.equal(view(answer('cpu-full')).tiles[0].amber, 'full');
});

test('A6: when to ask, and what an answer does', () => {
  const { boxHealthPlan: plan, boxHealthAnswer: take } = strip();
  const t0 = Date.parse(NOW);
  const fresh = { answer: null, failed: false, route: null, whole: false, askedAt: 0, inFlight: false };
  assert.equal(plan(fresh, t0), 'box-health.json?reclaim=1', 'the whole answer first');
  assert.equal(plan({ ...fresh, inFlight: true }, t0), null, 'never while a request is out');
  const whole = answer('normal');
  let s = take({ ...fresh, askedAt: t0 }, 'box-health.json?reclaim=1', 200, whole, t0);
  assert.equal(s.route, true);
  assert.equal(s.answer.samples.length, 720);
  assert.equal(plan(s, t0 + 3000), null, 'not before 5 s');
  assert.equal(plan(s, t0 + 4500), `box-health.json?reclaim=1&after=${encodeURIComponent(NOW)}`, 'then only what is newer');
  // three new samples, one of them at a held instant: the union, one per instant, the new one kept, cut to the hour
  const at = (ms) => new Date(t0 + ms).toISOString().replace('.000Z', 'Z');
  const next = answer('cpu-full', { after: NOW });
  next.at = at(10000);
  next.samples = [{ ...whole.samples.at(-1), cpu: 9.9 }, { ...whole.samples.at(-1), at: at(5000), cpu: 1 }, { ...whole.samples.at(-1), at: at(10000), cpu: 2 }];
  next.claude.points = [{ at: at(5000), room: 1.5 }];
  const url = `box-health.json?reclaim=1&after=${encodeURIComponent(NOW)}`;
  s = take({ ...s, askedAt: t0 + 5000 }, url, 200, next, t0 + 5000);
  assert.equal(s.answer.samples.length, 720 - 1 + 2, 'the oldest sample left the hour, two came');
  assert.equal(s.answer.samples.filter((x) => x.at === NOW).length, 1);
  assert.equal(s.answer.samples.find((x) => x.at === NOW).cpu, 9.9, 'the new one kept');
  assert.equal(s.answer.samples.at(-1).cpu, 2);
  assert.ok(s.answer.samples.every((x, i, l) => !i || Date.parse(l[i - 1].at) < Date.parse(x.at)), 'oldest first');
  assert.equal(s.answer.claude.points.at(-1).room, 1.5);
  assert.equal(s.answer.claude.points.length, whole.claude.points.length + 1, 'claude.points merged');
  assert.deepEqual(plain(s.answer.headroom), plain(next.headroom), 'the rest is the new answer');
  // claude.points keep six hours, the hub's own ring (ruling m-20261210-184856321): one held from 5 hours
  // back stays, one from 7 hours back goes; samples keep the hour (above)
  const old = { ...s, answer: { ...s.answer, claude: { ...s.answer.claude, points: [{ at: at(-7 * 3600e3), room: 4 }, { at: at(-5 * 3600e3 - 1000), room: 3.9 }, ...s.answer.claude.points] } } };
  const kept = take(old, url, 200, { ...next, claude: { ...next.claude, points: [] } }, t0 + 5000);
  assert.equal(kept.answer.claude.points.length, s.answer.claude.points.length + 1, 'the 5-hour point kept, the 7-hour one gone');
  assert.equal(kept.answer.claude.points.filter((x) => x.at === at(-5 * 3600e3 - 1000)).length, 1, 'the 5-hour point is there');
  assert.equal(kept.answer.claude.points.filter((x) => x.at === at(-7 * 3600e3)).length, 0, 'the 7-hour point is not');
  assert.ok(Date.parse(kept.answer.claude.points[0].at) >= t0 + 10000 - 6 * 3600e3);
  // a 502 keeps it, failed, and asks after= again in 5 s
  let f = take({ ...s, askedAt: t0 + 10000 }, url, 502, { error: 'x' }, t0 + 10000);
  assert.equal(f.failed, true);
  assert.equal(f.answer.samples.length, s.answer.samples.length);
  assert.match(plan(f, t0 + 14500), /after=/);
  for (const [status, body] of [[500, { error: 'x' }], [0, null], [401, {}], [200, 'not json'], [200, { v: 2, now: {}, samples: [] }]]) assert.equal(take(s, url, status, body, t0).failed, true, `${status} ${JSON.stringify(body)}`);
  // and a good answer clears it
  assert.equal(take(f, url, 200, next, t0 + 15000).failed, false);
  // a 404: no route, nothing held, asked again only after a minute
  const gone = take({ ...s, askedAt: t0 }, url, 404, {}, t0);
  assert.equal(gone.route, false);
  assert.equal(gone.answer, null);
  assert.equal(plan(gone, t0 + 30000), null);
  assert.equal(plan(gone, t0 + 59500), 'box-health.json?reclaim=1');
  // a 400 to an after=: the strip stays, and the next ask is whole, at once
  const refused = take({ ...s, askedAt: t0 }, url, 400, { error: 'after' }, t0);
  assert.ok(refused.answer);
  assert.equal(plan(refused, t0 + 1), 'box-health.json?reclaim=1');
  // an older gateway refuses reclaim=1 itself: asked without it from then on, at once; refused again, it failed
  const older = take({ ...refused, askedAt: t0 }, 'box-health.json?reclaim=1', 400, {}, t0);
  assert.equal(plan(older, t0 + 1), 'box-health.json');
  assert.equal(plan({ ...take({ ...older, askedAt: t0 }, 'box-health.json', 200, whole, t0), askedAt: t0 }, t0 + 4500), `box-health.json?after=${encodeURIComponent(NOW)}`);
  assert.equal(take({ ...older, askedAt: t0 }, 'box-health.json', 400, {}, t0).failed, true);
  // whole again: replaces what was held
  const again = take({ ...refused, askedAt: t0 }, 'box-health.json?reclaim=1', 200, answer('just-restarted'), t0);
  assert.equal(again.answer.samples.length, 144);
  assert.equal(again.whole, false);
});

test('A6: "as of" its time when the last ask failed', () => {
  assert.equal(view(answer('normal'), true).lead.asOf, 'as of 18:40 UTC');
});

test('A16: the three stub regions sit inside box-memory and box-memory-css', () => {
  // in the app: the functions' regions in the strip's own module, the CSS ones in the Overview's stylesheet
  const js = appText('views/hub-overview/box-health.ts'), css = appText('views/hub-overview/hub-overview.css');
  const span = (text, name) => {
    const a = text.indexOf(`/* ${name} start */`), b = text.indexOf(`/* ${name} end */`);
    assert.ok(a >= 0 && b > a, `${name} is a region`);
    assert.equal(text.indexOf(`/* ${name} start */`, a + 1), -1, `${name} once`);
    return [a, b];
  };
  const [c, d] = span(css, 'box-memory-css');
  for (const [part, fn] of [['claude', 'boxHealthClaudeEl'], ['pool', 'boxHealthPoolEl'], ['whatif', 'boxHealthWhatIfEl']]) {
    const [a, b] = span(js, `box-health-${part}`);
    const region = js.slice(a, b);
    assert.match(region, new RegExp(`function ${fn}\\(answer: Loose\\): Loose \\{`), `${fn} is in its region`);
    const [x, y] = span(css, `box-health-${part}-css`);
    assert.ok(c < x && y < d, `box-health-${part}-css inside box-memory-css`);
    const f = new Function(`${region.replaceAll(': Loose', '').replaceAll('export ', '')}; return ${fn};`)();
    assert.equal(f(answer('normal')), null, 'empty until its ticket');
  }
});

// ----- the page, in headless Chrome ---------------------------------------------------------------
const READINGS = cliRead(fs.readFileSync, fs, path.join(testDir, 'fixtures', 'box-memory', 'readings.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
function defer(t, fn) { t.after(fn); }
async function listenOn(t, srv) {
  await new Promise((r, j) => { srv.once('error', j); srv.listen(0, '127.0.0.1', r); });
  defer(t, () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(() => r()); }));
  return srv.address().port;
}
// the memory day moved so its last reading is a minute old
const shifted = (readings, lastAgo = 60000) => { const by = Date.now() - lastAgo - Date.parse(readings.at(-1).at); return readings.map((r) => ({ ...r, at: new Date(Date.parse(r.at) + by).toISOString().replace('.000Z', 'Z') })); };
function hello(name, port) {
  return { devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.64.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, pulse: { state: 'moving', blocking: null, working: 1, last_activity: new Date().toISOString(), activity: Array(84).fill(0), activity_of: 'commits', attention: [], open_tickets: 2, done_tickets: 1, blocked_tickets: 0, goals_open: 1, goal: { title: `${name}'s goal`, done: 1, total: 3 } } };
}
// A hub serving the built hub (its index.html at /, its other files beside it), instances.json, /memory.json (the fixture day) and /box-health.json from the
// fake's respond(F.state, url), or F.mode: ok, 404, 502, 500, drop (the socket destroyed); F.patch
// changes a 200's answer; F.hold keeps each /box-health.json answer back that many ms (its mode read as
// the ask arrives); F.asks holds each /box-health.json query, F.memAsks each /memory.json one, F.listAsks
// the time of each /instances.json ask (the page's 10 s repaint starts with one)
async function stripHub(t, { state = 'normal', mode = 'ok', projects = ['alpha'] } = {}) {
  const F = { state, mode, patch: null, hold: 0, asks: [], times: [], memAsks: [], listAsks: [], list: [], readings: shifted(READINGS) };
  for (const name of projects) {
    const port = await listenOn(t, http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<!doctype html><title>stand-in</title>'); }));
    F.list.push(hello(name, port));
  }
  const hubPort = await listenOn(t, http.createServer((q, s) => {
    const u = new URL(q.url, 'http://x');
    const send = (code, body, type = 'application/json') => { s.writeHead(code, { 'content-type': type }); s.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (u.pathname === '/') return send(200, hubHtml(), 'text/html');
    if (u.pathname === '/instances.json') { F.listAsks.push(Date.now()); return send(200, { hub: 1, kit: 'v0.64.0', instances: F.list }); }
    if (u.pathname === '/memory.json') { F.memAsks.push(u.search.slice(1)); return send(200, { v: 1, readings: F.readings }); }
    if (u.pathname === '/box-health.json') {
      F.asks.push(u.search.slice(1));
      F.times.push(Date.now());
      const mode = F.mode;
      const answer = () => {
        if (mode === 'drop') return q.socket.destroy();
        if (mode !== 'ok') return send(Number(mode), { error: 'the hub isn\'t answering' });
        const r = respond(F.state, q.url);
        if (r.status !== 200 || !F.patch) return send(r.status, r.body);
        const a = JSON.parse(r.body);
        F.patch(a);
        return send(200, a);
      };
      return F.hold ? setTimeout(answer, F.hold) : answer();
    }
    if (q.method === 'GET' && serveBuild(s, HUB_APP, u.pathname)) return;
    send(404, {});
  }));
  F.url = `http://127.0.0.1:${hubPort}/#overview`;
  return F;
}
// Chrome on the hub, at a size and in a theme, with the page's errors kept in window.__errs
async function hubPage(t, url, { width = 1440, height = 900, scheme = 'light', cookie = null } = {}) {
  const chrome = await openChrome();
  defer(t, () => chrome.close());
  const p = await chrome.newPage();
  defer(t, () => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  if (cookie) { await p.send('Network.enable'); await p.send('Network.setCookie', { name: 'devteam_session', value: cookie, url, httpOnly: true }); }
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errs = []; addEventListener("error", (e) => __errs.push(String(e.message))); addEventListener("unhandledrejection", (e) => __errs.push(String(e.reason)));' });
  await p.send('Page.navigate', { url });
  p.until = (what, expr) => until(() => p.ev(expr).catch(() => false), what);
  return p;
}
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };
const tokenColor = (prop, token) => `(() => { const d = document.createElement('div'); d.style.${prop} = 'var(${token})'; document.body.append(d); const c = getComputedStyle(d).${prop}; d.remove(); return c; })()`;
// one ask now, whatever the timer: the whole answer when fresh is set. The page asks nothing while its own
// ask is out (boxHealthPlan), so this waits for that one to land first: at most 8 s (the fixture answers at
// once, or after its hold), so the wait and the ask stay inside Chrome's 30 s for one call (test/lib/chrome.mjs)
const tick = (p, fresh = false) => p.ev(`(async () => { const end = Date.now() + 8000; while (BH.inFlight) { if (Date.now() > end) throw new Error('tick: the page ask is still out after 8 s'); await new Promise((r) => setTimeout(r, 20)); } ${fresh ? 'BH.answer = null; BH.whole = false;' : ''} BH.askedAt = 0; await boxHealthTick(); return true; })()`);
// just after one of the page's 10 s repaints, which end in paintOverview (and closed an open ⋯ menu before kit-1584): what
// follows has most of 10 s before the next one. The hub notes the repaint's instances.json ask, and the page
// the time of each paint: the app's modules call paintOverview directly, so a wrap of the global sees none of
// them; each paint puts a new .ov-head in #ov-body, and the strip's own ticks don't, so that is watched, once
async function afterRepaint(F, p) {
  await p.ev(`window.__paintAt ??= (() => { new MutationObserver((ms) => { if (ms.some((m) => [...m.addedNodes].some((n) => n.classList?.contains('ov-head')))) window.__paintAt = Date.now(); }).observe(document.getElementById('ov-body'), { childList: true }); return 0; })()`);
  const n = F.listAsks.length;
  await until(() => F.listAsks.length > n, 'the next 10 s repaint');
  await p.until('its paint', `window.__paintAt >= ${F.listAsks[n]}`);
}
// what the strip shows, read from the page
const SHOWN = `(() => {
  const s = document.querySelector('#ov-body > .bh');
  if (!s) return null;
  const big = s.querySelector('.bh-big');
  return {
    big: big ? big.textContent.trim() : null, amber: !!big?.classList.contains('amber'), words: s.querySelector('.bh-words > .dim').textContent,
    tiles: [...s.querySelectorAll('.bh-tile')].map((b) => [b.querySelector('.bh-k').firstChild.textContent, b.querySelector('.bh-v').firstChild.textContent, b.querySelector('.bh-v small').textContent, b.querySelector('.bh-s').textContent, (b.querySelector('.bh-k .amber')?.textContent ?? '').trim()]),
    foot: [...s.querySelectorAll('.bh-foot span')].map((x) => x.textContent),
  };
})()`;

test('A7: each state on the Overview: the lead, the tiles, the foot; the Memory tile holds the 24 hours', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip and the card', `!!document.querySelector('#ov-body > .bh') && document.querySelectorAll('.ov-card').length === 1`);
  assert.deepEqual(await p.ev('[...document.querySelector("#ov-body").children].map((c) => c.className.split(" ")[0])'), ['ov-head', 'bh', 'g12'], 'under the head, before the cards');
  for (const state of STATES) {
    F.state = state;
    await tick(p, true);
    const want = SAY[state];
    assert.deepEqual(await p.ev(SHOWN), { big: want.lead[0], amber: want.lead[1], words: want.lead[2], tiles: want.tiles, foot: want.foot ?? SAY.normal.foot }, state);
  }
  F.state = 'normal';
  await tick(p, true);
  await p.click('.bh-tile[data-tile="mem"]');
  await p.until('the Memory panel', `!!document.querySelector('#bh-open .mem-spark path')`);
  const m = await p.ev(`[document.querySelector('#bh-open h3').textContent, document.querySelector('#bh-open .mem-spark path').getAttribute('d'), memoryView(MEM.day, Date.now()).spark.d, document.querySelector('#bh-open caption').textContent, document.querySelector('.bh-tile[data-tile="mem"]').getAttribute('aria-expanded')]`);
  assert.equal(m[0], 'Last 24 hours');
  // the same points as the memory line draws them (x moves with the clock between the two reads; y doesn't)
  const ys = (d) => d.trim().split(/[ML]/).filter(Boolean).map((q) => q.trim().split(',')[1]);
  assert.ok(m[1].length > 100, 'a 24-hour path');
  assert.deepEqual(ys(m[1]), ys(m[2]), 'the memory line\'s own 24-hour path');
  assert.deepEqual(m.slice(3), ['Memory now', 'true']);
  // each other tile opens its own panel, and a second press closes it
  for (const [k, head] of [['cpu', "Each of the host's 32 cores"], ['disk', 'Where worktrees live'], ['io', 'Disk waits']]) {
    await p.click(`.bh-tile[data-tile="${k}"]`);
    await p.until(k, `document.querySelector('.bh-tile[data-tile="${k}"]').getAttribute('aria-expanded') === 'true'`);
    assert.equal(await p.ev(`(document.querySelector('#bh-open h3') ?? document.querySelector('#bh-open caption')).textContent`), head);
  }
  await p.click('.bh-tile[data-tile="io"]');
  await p.until('closed', `!document.getElementById('bh-open')`);
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A8: amber is the amber colour, with the mark and a word', CHROME, async (t) => {
  const F = await stripHub(t, { state: 'cpu-full' });
  const p = await hubPage(t, F.url);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  const amberFg = await p.ev(tokenColor('color', '--amber-fg'));
  const read = `[...document.querySelectorAll('#ov-body > .bh .amber')].map((a) => [getComputedStyle(a).color, !!a.querySelector('svg[aria-hidden="true"]'), a.textContent.trim()])`;
  for (const [state, words] of [['cpu-full', ['Full: no room for more workers', 'full']], ['claude-runs-out', ['Full: no room for more workers']]]) {
    F.state = state;
    await tick(p, true);
    assert.deepEqual(await p.ev(read), words.map((w) => [amberFg, true, w]), state);
  }
  assert.equal(await p.ev(`getComputedStyle(document.querySelector('.bh-tile[data-tile="cpu"] path.ln')).stroke`) === await p.ev(tokenColor('color', '--amber')), false, 'claude-runs-out\'s CPU is not amber');
  F.state = 'cpu-full';
  await tick(p, true);
  assert.equal(await p.ev(`getComputedStyle(document.querySelector('.bh-tile[data-tile="cpu"] path.ln')).stroke`), await p.ev(tokenColor('color', '--amber')), 'the full tile\'s line is amber');
  F.state = 'normal';
  await tick(p, true);
  assert.deepEqual(await p.ev(read), [], 'none in normal');
});

test('A9: it asks every 5 s while the Overview is shown, then only with after=', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  const from = F.asks.length;
  await new Promise((r) => setTimeout(r, 12000));
  const asked = F.asks.slice(from);
  assert.ok(asked.length >= 2 && asked.length <= 4, `2 to 4 asks in 12 s: ${asked.length}`);
  assert.equal(F.asks[0], 'reclaim=1', 'the first ask is whole');
  assert.ok(F.asks.slice(1).every((q) => /^reclaim=1&after=/.test(q)), `then after=: ${F.asks.join(' | ')}`);
  // hidden: nothing
  let n = F.asks.length;
  await p.ev(`(async () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); BH.askedAt = 0; await boxHealthTick(); delete document.hidden; })()`);
  assert.equal(F.asks.length, n, 'nothing while hidden');
  // off the Overview: nothing
  await p.ev('select(SETTINGS)');
  await p.ev('(async () => { BH.askedAt = 0; await boxHealthTick(); })()');
  assert.equal(F.asks.length, n, 'nothing on Settings');
  // back on the Overview, marked asked in the same call, so a fire of the page's timer before the tick asks
  // nothing: one ask, the tick's
  await p.ev('select(OVERVIEW); BH.askedAt = Date.now()');
  await tick(p);
  assert.equal(F.asks.length, n + 1, 'and again on the Overview');
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A10: an open tile and the keyboard stay across the repaints, and so does a card\'s menu', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip and the card', `!!document.querySelector('#ov-body > .bh') && document.querySelectorAll('.ov-card').length === 1`);
  await p.ev('MEM.askedAt = Date.now()');
  await p.click('.bh-tile[data-tile="disk"]');
  await p.until('open', `!!document.getElementById('bh-open')`);
  const state = `[document.querySelector('.bh-tile[data-tile="disk"]').getAttribute('aria-expanded'), !!document.getElementById('bh-open'), document.activeElement?.dataset.k]`;
  assert.deepEqual(await p.ev(state), ['true', true, 'overview:bh:disk']);
  for (let k = 0; k < 5; k++) await p.ev('draw()');
  await p.ev('paintOverview()');
  assert.deepEqual(await p.ev(state), ['true', true, 'overview:bh:disk'], 'across the 10 s repaint');
  await tick(p);
  await tick(p);
  assert.deepEqual(await p.ev(state), ['true', true, 'overview:bh:disk'], 'across the strip\'s ticks');
  // Escape closes it, the keyboard on its tile
  await p.key('Escape');
  await p.until('closed by Escape', `!document.getElementById('bh-open')`);
  assert.equal(await p.ev('document.activeElement?.dataset.k'), 'overview:bh:disk');
  // a card's ⋯ menu open: two ticks leave it open (from just after a 10 s repaint, as before kit-1584)
  await afterRepaint(F, p);
  await p.click('.ov-card .menu-btn');
  await p.until('the menu', `!!document.querySelector('.menu-pop')`);
  await tick(p);
  await tick(p);
  assert.equal(await p.ev(`!!document.querySelector('.menu-pop')`), true, 'the menu stays open');
  // with the route failing and no strip, the ticks leave it open too
  const G = await stripHub(t, { mode: '502' });
  const q = await hubPage(t, G.url);
  await q.until('the card', `document.querySelectorAll('.ov-card').length === 1 && ${0} === 0`);
  await until(() => G.asks.length >= 1, 'the first ask');
  await q.ev('MEM.askedAt = Date.now()');
  await afterRepaint(G, q);
  await q.click('.ov-card .menu-btn');
  await q.until('the menu', `!!document.querySelector('.menu-pop')`);
  await tick(q);
  await tick(q);
  assert.equal(await q.ev(`!!document.querySelector('.menu-pop')`), true, 'the menu stays open with no strip');
  assert.ok(G.asks.length >= 3);
  assert.deepEqual(await p.ev('window.__errs'), []);
  assert.deepEqual(await q.ev('window.__errs'), []);
});

test('A11: names holding markup are text', CHROME, async (t) => {
  const bad = '<img src=x onerror="window.__xss=1">';
  const F = await stripHub(t);
  F.patch = (a) => { a.headroom.ready_unknown = [bad]; a.box.kit = bad; a.box.latest = bad; };
  const p = await hubPage(t, F.url);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  const seen = await p.ev(`[document.querySelectorAll('#ov-body > .bh img').length, window.__xss ?? null, document.querySelector('.bh-words > .dim').textContent, [...document.querySelectorAll('.bh-foot span')].at(-1).textContent]`);
  assert.deepEqual(seen, [0, null, `Memory limits it: 7 fit by memory, 9 by CPU; 12 by Claude capacity; 11 tickets are ready. ${bad} isn't counted: its count isn't known.`, `Box kit ${bad}, the latest`]);
});

test('A16: the strip calls each stub', () => {
  const js = appText('views/hub-overview/box-health.ts');
  const body = js.slice(js.indexOf('function boxHealthEl(): Loose {'), js.indexOf('/* box-health-whatif start */'));
  for (const fn of ['boxHealthWhatIfEl(BH.answer)', 'boxHealthClaudeEl(BH.answer)', 'boxHealthPoolEl(BH.answer)']) assert.ok(body.includes(fn), `boxHealthEl calls ${fn}`);
});

// ----- no route, failures, and the memory line beside the strip (Task 3) -----------------------------
// the gateway, imported once and only by the test that needs it, after lib/kit.mjs set DEVTEAM_HUB_PORT
let gw = null;
const gateway = () => (gw ??= (delete process.env.DEVTEAM_CLAIM_TOKEN, import(pathToFileURL(path.join(testDir, '..', 'cloud', 'gateway.mjs')).href)));
// the memory line as memoryView words it, read in the page
const MEM_WORDS = `(() => { const v = memoryView(MEM.day, Date.now()); return v.line + (v.tail ? ' · ' + v.tail.text : ''); })()`;
const KIDS = '[...document.querySelector("#ov-body").children].map((c) => c.className.split(" ")[0])';

test('A12: no route (the hub\'s 404): the memory line, as today', CHROME, async (t) => {
  const F = await stripHub(t, { mode: '404' });
  const p = await hubPage(t, F.url);
  await p.until('the memory line and the card', `!!document.querySelector('#ov-body > .mem .mem-words') && document.querySelectorAll('.ov-card').length === 1`);
  await until(() => F.asks.length >= 1, 'the first ask');
  await tick(p);
  // and after the Overview's own repaint (every 10 s), which draws memoryEl's choice afresh
  await p.ev('paintOverview()');
  assert.deepEqual(await p.ev(KIDS), ['ov-head', 'mem', 'g12']);
  assert.equal(await p.ev(`document.querySelector('#ov-body > .mem .mem-words').textContent`), await p.ev(MEM_WORDS));
  assert.equal(await p.ev('BH.route'), false, 'the route is known to be missing');
  // asked again only once a minute: a direct tick within the minute asks nothing
  const n = F.asks.length;
  await p.ev('(async () => { await boxHealthTick(); })()');
  assert.equal(F.asks.length, n, 'not again within the minute');
  await p.ev('(async () => { BH.askedAt = Date.now() - 61000; await boxHealthTick(); })()');
  assert.equal(F.asks.length, n + 1, 'again after it');
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A12: no route through a real gateway in front of a hub without it', CHROME, async (t) => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-box-health-gw-')));
  defer(t, () => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const readings = shifted(READINGS);
  const asks = [];
  const hub = http.createServer((q, s) => {
    const send = (code, body) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)); };
    if (q.url.startsWith('/box-health.json')) { asks.push(q.url); return send(404, { error: 'no such route' }); }
    if (q.url.startsWith('/memory.json')) return send(200, { v: 1, readings });
    if (q.url.startsWith('/operator/')) return send(200, { threads: [], operator: { state: 'missing', can_start: false, box: true } });
    send(200, { hub: 1, kit: 'v0.64.0', instances: [] });
  });
  await new Promise((r, j) => { hub.once('error', j); hub.listen(Number(process.env.DEVTEAM_HUB_PORT), '127.0.0.1', r); });
  defer(t, () => new Promise((r) => { hub.closeAllConnections?.(); hub.close(r); }));
  const dir = path.join(base, 'gw');
  fs.mkdirSync(dir);
  const now = Date.now();
  const token = crypto.randomBytes(32);
  const sha = (b) => crypto.createHash('sha256').update(b).digest();
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
    passkeys: [{ id: 'k-owner', userId: 'u', jwk: {}, alg: -7, signCount: 0, name: 'passkey 1', rp: 'box.localhost', createdAt: new Date(now).toISOString() }], claimHash: null,
    sessions: [{ hash: sha(token).toString('base64url'), method: 'k-owner', at: now, expires: now + 3600e3 }],
  }));
  const uploads = path.join(base, 'uploads');
  fs.mkdirSync(uploads, { mode: 0o750 });
  const ttydPage = path.join(base, 'ttyd.html');
  fs.writeFileSync(ttydPage, 'ttyd');
  const port = await freePort();
  const G = await gateway();
  const g = G.createGateway({ publicUrl: `http://box.localhost:${port}`, dir, ttydPort: await freePort(), ttydPage, uploadsDir: uploads, hubApp: HUB_APP, uploadMax: 1024 * 1024, log: () => {} });
  await new Promise((r, j) => { g.server.once('error', j); g.server.listen(port, '127.0.0.1', r); });
  defer(t, () => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); }));
  const p = await hubPage(t, `http://box.localhost:${port}/#overview`, { cookie: token.toString('base64url') });
  await p.until('the memory line', `!!document.querySelector('#ov-body > .mem .mem-words')`);
  await until(() => asks.length >= 1, 'the ask, through the gateway');
  assert.equal(await p.ev(`fetch('/box-health.json').then((r) => r.status)`), 404, 'the gateway answers 404');
  await tick(p);
  await p.ev('paintOverview()');
  assert.deepEqual((await p.ev(KIDS)).slice(0, 2), ['ov-head', 'mem']);
  assert.equal(await p.ev('!!document.querySelector("#ov-body > .bh")'), false);
  assert.equal(await p.ev(`document.querySelector('#ov-body > .mem .mem-words').textContent`), await p.ev(MEM_WORDS));
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A12: a tick made while the page\'s own ask is out waits for it, then the minute holds', CHROME, async (t) => {
  // the page's first ask, answered 404 (no route) 2 s late
  const F = await stripHub(t, { mode: '404' });
  F.hold = 2000;
  const p = await hubPage(t, F.url);
  await until(() => F.asks.length >= 1, 'the first ask, held');
  assert.equal(await p.ev('BH.inFlight'), true, 'the page\'s own ask is out');
  await tick(p);
  await p.until('the page\'s own ask landed', '!BH.inFlight');
  // the tick asked after the 404 landed, so the minute counts from its ask
  const n = F.asks.length;
  await p.ev('(async () => { await boxHealthTick(); })()');
  assert.equal(F.asks.length, n, 'not again within the minute');
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A13: a failure keeps the strip, says when it was read, and asks again', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  await p.ev('MEM.askedAt = Date.now()');
  const shown = await p.ev(SHOWN);
  for (const mode of ['502', '500', 'drop']) {
    F.mode = mode;
    await tick(p);
    const now = await p.ev(SHOWN);
    assert.deepEqual({ ...now, words: null }, { ...shown, words: null }, `${mode}: the same strip`);
    assert.equal(await p.ev(`document.querySelector('#ov-body > .bh .bh-asof')?.textContent`), 'as of 18:40 UTC', mode);
  }
  // one real gap, the page's own: an ask its timer makes is refused with a 502, and the next comes 4 to 7 s
  // after it (measured at the hub, between two asks of the page's timer, never from a tick driven here)
  F.mode = '502';
  const n0 = F.asks.length;
  await until(() => F.asks.length > n0, 'an ask of the page\'s timer, refused', 12000);
  const n = F.asks.length;
  await until(() => F.asks.length > n, 'the next ask', 12000);
  const gap = F.times[n] - F.times[n - 1];
  assert.ok(gap >= 4000 - 50 && gap <= 7000, `the next ask ${gap} ms later`);
  // and an answer again: no "as of"
  F.mode = 'ok';
  await tick(p);
  assert.equal(await p.ev(`!!document.querySelector('#ov-body > .bh .bh-asof')`), false);
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A13: a tick made while the page\'s own ask is out waits for it, then asks', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  // the page's timer asks; the hub refuses it, 2 s late
  F.mode = '502';
  F.hold = 2000;
  const n = F.asks.length;
  await until(() => F.asks.length > n, 'an ask of the page\'s timer, held');
  assert.equal(await p.ev('BH.inFlight'), true, 'the page\'s own ask is out');
  F.mode = 'ok';
  await tick(p);
  await p.until('the page\'s own ask landed', '!BH.inFlight');
  // the refusal landed first, then the tick's own ask, answered: no "as of"
  assert.equal(await p.ev(`!!document.querySelector('#ov-body > .bh .bh-asof')`), false, 'the tick\'s answer is the last');
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A13: a first failure, with no strip yet, shows the memory line', CHROME, async (t) => {
  const F = await stripHub(t, { mode: '502' });
  const p = await hubPage(t, F.url);
  await p.until('the memory line', `!!document.querySelector('#ov-body > .mem .mem-words')`);
  await until(() => F.asks.length >= 1, 'the first ask');
  await tick(p);
  await p.ev('paintOverview()');
  assert.equal(await p.ev('!!document.querySelector("#ov-body > .bh")'), false);
  assert.equal(await p.ev(`document.querySelector('#ov-body > .mem .mem-words').textContent`), await p.ev(MEM_WORDS));
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A14: with the strip, the memory line\'s "What holds it" is gone', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip and the readings', `!!document.querySelector('#ov-body > .bh') && !!memoryView(MEM.day, Date.now())?.kinds`);
  await p.ev('paintOverview()');
  assert.deepEqual(await p.ev(`[document.querySelectorAll('.mem-open').length, document.querySelectorAll('#mem-holds').length, document.querySelectorAll('#ov-body > .mem').length]`), [0, 0, 0]);
});

test('A10: Escape with a card\'s ⋯ menu open closes the menu, not the panel', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url);
  await p.until('the strip and the card', `!!document.querySelector('#ov-body > .bh') && document.querySelectorAll('.ov-card').length === 1`);
  await p.ev('MEM.askedAt = Date.now()');
  await p.click('.bh-tile[data-tile="cpu"]');
  await p.until('open', `!!document.getElementById('bh-open')`);
  await p.click('.ov-card .menu-btn');
  await p.until('the menu', `!!document.querySelector('.menu-pop')`);
  await p.key('Escape');
  await p.until('the menu closed', `!document.querySelector('.menu-pop')`);
  assert.equal(await p.ev(`!!document.getElementById('bh-open')`), true, 'the panel stays open');
  // the keyboard on the card's ⋯ (not the strip): Escape again leaves the panel open
  await p.ev(`document.querySelector('.ov-card .menu-btn').focus()`);
  await p.key('Escape');
  assert.equal(await p.ev(`!!document.getElementById('bh-open')`), true, 'not from outside the strip');
  assert.deepEqual(await p.ev('window.__errs'), []);
});

test('A17: at 390 px each opened tile leaves no sideways scroll; the strip takes the theme\'s colours in both', CHROME, async (t) => {
  const F = await stripHub(t);
  const p = await hubPage(t, F.url, { width: 390, height: 844, scheme: 'light' });
  await p.until('the strip', `!!document.querySelector('#ov-body > .bh')`);
  await p.ev('MEM.askedAt = Date.now()');
  for (const k of ['cpu', 'mem', 'disk', 'io']) {
    await p.click(`.bh-tile[data-tile="${k}"]`);
    await p.until(`${k} open`, `!!document.getElementById('bh-open')`);
    // two tiles to a row (the phone rule), each wide enough to hold its own text, and the opened panel one column
    assert.deepEqual(await p.ev(`(() => { const r = [...document.querySelectorAll('.bh-tile')].map((b) => b.getBoundingClientRect()); const o = document.getElementById('bh-open'); return [new Set(r.map((q) => Math.round(q.left))).size, r[2].top > r[0].top, r.every((q, i) => q.width >= 150 && document.querySelectorAll('.bh-tile')[i].scrollWidth <= Math.ceil(q.width)), getComputedStyle(o).gridTemplateColumns.split(' ').length]; })()`), [2, true, true, 1], `${k}: two to a row, none clipped, one panel column`);
    assert.deepEqual(await p.ev(`(() => { const o = document.getElementById('overview'), s = document.querySelector('#ov-body > .bh'); return [o.scrollWidth <= o.clientWidth, s.getBoundingClientRect().right <= innerWidth, [...s.querySelectorAll('.bh-tile')].every((b) => b.getBoundingClientRect().right <= innerWidth), document.documentElement.scrollWidth <= innerWidth]; })()`), [true, true, true, true], `${k}: nothing past the window`);
  }
  const colours = async () => p.ev(`(() => { const c = getComputedStyle(document.querySelector('#ov-body > .bh')); return [c.backgroundColor, c.color, ${tokenColor('backgroundColor', '--surface')}, ${tokenColor('color', '--fg')}]; })()`);
  const light = await colours();
  assert.equal(light[0], light[2], 'light: the surface');
  assert.equal(light[1], light[3], 'light: the text');
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await p.until('dark', `matchMedia('(prefers-color-scheme: dark)').matches`);
  const dark = await colours();
  assert.equal(dark[0], dark[2], 'dark: the surface');
  assert.equal(dark[1], dark[3], 'dark: the text');
  assert.notEqual(dark[0], light[0], 'the surface differs between themes');
  assert.notEqual(dark[1], light[1], 'the text differs between themes');
  assert.deepEqual(await p.ev('window.__errs'), []);
});
