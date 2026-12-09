// GET /api/recent (kit-815): the project's latest ten events, read from the log by the dashboard
// itself. One real dashboard on a project of its own; each test writes the log files it needs and asks
// over HTTP. A preload in the dashboard notes what the route does: the bytes it reads from a log file,
// and any child process it starts (by the route's name on the stack, so its own timers don't count).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const PROBE = `
const fs = require('node:fs');
const cp = require('node:child_process');
const note = fs.appendFileSync, out = process.env.RECENT_PROBE;
const mine = () => { const n = Error.stackTraceLimit; Error.stackTraceLimit = 60; const s = new Error().stack; Error.stackTraceLimit = n; return s.includes('dashRoutesReads'); };
const say = (o) => note(out, JSON.stringify(o) + '\\n');
const fds = new Map();
const { openSync, readSync, readFileSync } = fs;
fs.openSync = (p, ...a) => { const fd = openSync(p, ...a); fds.set(fd, String(p)); return fd; };
fs.readSync = (fd, ...a) => { const n = readSync(fd, ...a); if (mine()) say({ read: fds.get(fd), n }); return n; };
fs.readFileSync = (p, ...a) => { const r = readFileSync(p, ...a); if (mine()) say({ read: String(p), n: Buffer.byteLength(r) }); return r; };
for (const k of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) { const f = cp[k]; cp[k] = Object.assign((...a) => { if (mine()) say({ child: k }); return f(...a); }, f); }
require('node:module').syncBuiltinESMExports();
`;

let base, root, live, main, probe, dash, at;
before(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-recent-'));
  probe = path.join(base, 'probe.jsonl');
  fs.writeFileSync(path.join(base, 'probe.cjs'), PROBE);
  const env = { ...process.env, HOME: base, CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') || ['TMUX', 'TMUX_PANE'].includes(k)) delete env[k];
  // the hub's port is named as an image hub's, so this dashboard starts none
  Object.assign(env, { DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_IMAGE_HUB: String(PORTS + 2), DEVTEAM_PORT_BASE: String(PORTS + 3), RECENT_PROBE: probe, NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require ${path.join(base, 'probe.cjs')}`].filter(Boolean).join(' ') });
  root = bareProject(base, 'recent');
  // a main branch, so a read that asked git for main's copy would have one to ask for
  for (const a of [['add', '-A'], ['commit', '-q', '-m', 'init']]) execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: root });
  live = path.join(root, 'docs/devteam/run/log');
  main = path.join(root, 'docs/devteam/project/log');
  const d = await dashboardOnFreePort(root, env);
  dash = d.dash;
  at = `http://127.0.0.1:${d.port}`;
});
after(async () => { await dash?.stop(); if (base) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
beforeEach(async () => {
  for (const d of [live, main]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
  await clear();
  fs.writeFileSync(probe, '');
});

const get = (headers = {}, o = {}) => fetch(`${at}/api/recent`, { headers, ...o });
const recent = async () => { const r = await get(); const b = await r.text(); assert.equal(r.status, 200, b); return JSON.parse(b).events; };
// no log file, and the reader has seen so: one made again at once could pass for the old one grown
const clear = async () => { for (const d of [live, main]) for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f)); assert.deepEqual(await recent(), [], 'files that went give nothing'); };
// each event in short: its kind, and its subject
const short = (events) => events.map((e) => `${e.kind} ${e.ref.id ?? e.ref.url}`);
// what the route did since the last call, and the bytes it read
const did = () => { const l = cliRead(fs.readFileSync, fs, probe, 'utf8').split('\n').filter(Boolean).map((x) => JSON.parse(x)); fs.writeFileSync(probe, ''); return l; };
const bytes = (l, f = '') => l.filter((x) => x.read?.endsWith(f)).reduce((n, x) => n + x.n, 0);

const T0 = Date.parse('2026-11-20T10:00:00.000Z');
const iso = (min) => new Date(T0 + min * 60000).toISOString();
const idAt = (prefix, time, by) => `${prefix}-${time.slice(0, 10).replace(/-/g, '')}-${time.slice(11, 23).replace(/[:.]/g, '')}-${by}`;
const PREFIX = { act: 'a', goal: 'g', phase: 'h' };
const line = (type, by, when, body) => {
  const time = typeof when === 'number' ? iso(when) : when;
  return { v: 1, id: idAt(PREFIX[type], typeof when === 'number' ? time : iso(0), by), type, op: 'new', at: time, by, ...(by === 'owner' ? { channel: 'dashboard' } : {}), ...body };
};
const act = (min, cls, what, refs, more = {}) => line('act', 'supervisor', min, { class: cls, what, refs, reversible: true, ...more });
const phase = (min, from, to, by = 'app-12-login') => line('phase', by, min, { from, to });
const GOAL = 'g-20261101-090000000-supervisor';
const goalSet = (min, body, by = 'owner') => line('goal', by, min, { id: GOAL, op: 'set', ...body });
const merged = (min, id = 'app-12-login') => act(min, 'merge-word', `merged ticket/${id} at abc`, [id]);
const PR = 'https://github.com/acme/app/pull/289';
const prAct = (min, u = PR) => act(min, 'merge-word', 'merged acme/app#289 at abc', ['pr:app#289', u, `${u}#issuecomment-1`]);
const TAG = 'https://github.com/acme/app/releases/tag/v1.2.0';
const SUP = 'supervisor-2026-11.jsonl';
const text = (lines) => lines.map((l) => `${JSON.stringify(l)}\n`).join('');
const put = (f, lines, dir = live) => fs.writeFileSync(path.join(dir, f), typeof lines === 'string' ? lines : text(lines));
const append = (f, lines) => fs.appendFileSync(path.join(live, f), typeof lines === 'string' ? lines : text(lines));
const fileOf = (l) => (['supervisor', 'owner'].includes(l.by) ? `${l.by}-2026-11.jsonl` : `${l.by}.jsonl`);

test('recent A1: each kind comes from its line, and no excluded shape gives one', async () => {
  const T = { type: 'ticket', id: 'app-12-login' }, G = { type: 'goal', id: GOAL };
  const newGoal = line('goal', 'supervisor', 1, { title: 'Sign in', kind: 'feature' });
  const yes = [
    ['merged', merged(1), T],
    ['pr', prAct(1), { type: 'url', url: PR }, '#289'],
    ['release', act(1, 'merge-word', 'released v1.2.0 at abc', [TAG]), { type: 'url', url: TAG }, 'v1.2.0'],
    ['release', act(1, 'release-production', 'released app-12-login to production by merging ticket/app-12-login at abc (release: merge)', ['app-12-login', 'a-20261120-100000000-supervisor']), T],
    ['met', goalSet(1, { status: 'met', decision: { verdict: 'met' } }), G],
    ['approved', goalSet(1, { status: 'ready', decision: { verdict: 'approve' } }), G],
    ['goal', newGoal, { type: 'goal', id: newGoal.id }],
    ['letgo', goalSet(1, { status: 'abandoned' }), G],
    ['planning', act(1, 'worker-slots', 'made planner plan-login', [GOAL], { id_block: { feature: 'login', from: 10, to: 20 } }), G],
    ['planned', act(1, 'approve-feature-plan', 'merged plan/login at abc', ['login']), { type: 'feature', id: 'login' }],
    ['started', phase(1, null, 'starting'), T],
    ['blocked', phase(1, 'build', 'blocked'), T],
    ['unblocked', phase(1, 'blocked', 'build'), T],
    // components named as the kit names a thread's session and a chore
    ...['session-12-expiry', 'chore-12-list'].flatMap((id) => [['started', phase(1, null, 'starting', id), { type: 'ticket', id }], ['merged', merged(1, id), { type: 'ticket', id }]]),
  ];
  for (const [kind, l, ref, words] of yes) {
    await clear();
    put(fileOf(l), [l]);
    const id = l.op === 'set' ? `${l.id}@${l.at}` : l.id;
    assert.deepEqual(await recent(), [{ id, at: l.at, kind, ref, ...(words ? { text: words } : {}) }], `${kind} from ${l.what ?? l.type}`);
  }
  const no = {
    'a chore merge': act(1, 'merge-chore', 'merged chore-log at abc', ['chore-log']),
    'a chore named like a ticket': act(1, 'merge-word', 'merged chore-retro-2026-12 at abc', ['chore-retro-2026-12']),
    'a session named like a ticket': act(1, 'merge-word', 'merged it', ['session-t-20261120-100000000-owner']),
    "a comment's URL": act(1, 'merge-word', 'merged acme/app#289', [`${PR}#issuecomment-1`]),
    'a plan landing with no ref': act(1, 'approve-feature-plan', 'merged plan/login at abc', []),
    'an approval with no status': goalSet(1, { decision: { verdict: 'approve' } }),
    'a merge act with no ref': act(1, 'merge-word', "merged home's ticket/app-12-login at abc: the records", []),
    'a merge act whose ref is a goal': act(1, 'merge-word', 'merged it', [GOAL]),
    'a PR with a ticket ref after it': act(1, 'merge-word', 'merged acme/app#289', [PR, 'app-12-login']),
    'a merge-word act that merged nothing': act(1, 'merge-word', 'updated the branch', ['app-12-login']),
    'a PR url that is not https': prAct(1, 'http://github.com/acme/app/pull/289'),
    "Upkeep's goal line": line('goal', 'supervisor', 1, { title: 'Upkeep', kind: 'upkeep' }),
    "a chore's release-production": act(1, 'release-production', 'released chore-fix-12-x to production by merging chore-fix-12-x at abc', ['chore-fix-12-x']),
    "a plan's release-production": act(1, 'release-production', 'released web-2026-site to production by merging plan/web-2026-site at abc', ['web-2026-site']),
    "a release-production whose ref is an act's": act(1, 'release-production', 'released it', ['a-20261120-100000000-supervisor']),
    'a ticket let out of a hold': act(1, 'replan-within-feature', 'released ticket app-12-login', ['app-12-login']),
    'a worker made': act(1, 'worker-slots', 'made worker app-12-login', ['app-12-login']),
    'a worker resumed for a goal': act(1, 'worker-slots', 'resumed planner plan-login', [GOAL]),
    'a planner with no goal': act(1, 'worker-slots', 'made planner plan-login', ['login'], { id_block: { feature: 'login', from: 10, to: 20 } }),
    "a supervisor's status met": goalSet(1, { status: 'met' }, 'supervisor'),
    'a status set on no goal': goalSet(1, { id: 'login', status: 'met' }),
    'a goal sent back': goalSet(1, { status: 'ready', decision: { verdict: 'refine' } }),
    'blocked to done': phase(1, 'blocked', 'done'),
    'blocked to parked': phase(1, 'blocked', 'parked'),
    'blocked to blocked': phase(1, 'blocked', 'blocked'),
    'begun parked': phase(1, null, 'parked'),
    'a step between phases': phase(1, 'spec', 'plan'),
    "a planner's phase": phase(1, null, 'starting', 'plan-login'),
    'refs that are not a list': act(1, 'merge-word', 'merged x', 'app-12-login'),
  };
  for (const [name, l] of Object.entries(no)) {
    await clear();
    // beside a line that does give one, so an empty answer isn't a file never read
    const by = l.by.startsWith('plan-') ? `${l.by}-2026-11.jsonl` : fileOf(l);
    put(by, [l]);
    put('web-10-seen.jsonl', [phase(0, null, 'starting', 'web-10-seen')]);
    assert.deepEqual(short(await recent()), ['started web-10-seen'], name);
  }
  // a feature's plan shows once, at its first landing
  await clear();
  put(SUP, [act(1, 'approve-feature-plan', 'merged plan/login at abc', ['login']), act(500, 'approve-feature-plan', 'merged plan/login at def', ['login'])]);
  assert.deepEqual((await recent()).filter((e) => e.kind === 'planned').map((e) => e.at), [iso(1)], 'a re-plan gives none');
});

test('recent A2: once per subject at its earliest line, bad times dropped, ten at most, newest first', async () => {
  put(SUP, [prAct(10), prAct(23), merged(30), act(40, 'release-production', 'released app-12-login to production', ['app-12-login'])]);
  assert.deepEqual((await recent()).map((e) => `${e.kind} ${e.at}`), [`release ${iso(40)}`, `merged ${iso(30)}`, `pr ${iso(10)}`]);

  const ahead = (ms) => new Date(Date.now() + ms).toISOString();
  const bad = { 'not a timestamp': '2026-11-01', 'no such month': '2026-00-10T10:00:00.000Z', 'two minutes ahead': ahead(120000) };
  for (const [name, when] of Object.entries(bad)) {
    await clear();
    put(SUP, [{ ...merged(1), at: when }, { ...line('goal', 'supervisor', 1, { title: 'A' }), at: when }]);
    assert.deepEqual(await recent(), [], `${name}: dropped`);
    append(SUP, [merged(5)]);
    assert.deepEqual((await recent()).map((e) => e.at), [iso(5)], `${name}: dropped, and the subject is the next line's`);
  }
  await clear();
  const soon = ahead(20000);
  put(SUP, [merged(soon)]);
  assert.deepEqual((await recent()).map((e) => e.at), [soon], 'under a minute ahead is kept');

  await clear();
  // 12 merges and 12 starts, the merges again later: a repeat takes no place and moves nothing
  const ids = Array.from({ length: 12 }, (_, i) => `app-${20 + i}-x`);
  put(SUP, [...ids.map((id, i) => merged(100 + i, id)), ...ids.map((id, i) => merged(300 + i, id))]);
  ids.forEach((id, i) => put(`${id}.jsonl`, [phase(105.5 + i, null, 'starting', id)]));
  const want = [...ids.map((id, i) => [105.5 + i, `started ${id}`]), ...ids.map((id, i) => [100 + i, `merged ${id}`])].sort((a, b) => b[0] - a[0]).slice(0, 10).map((x) => x[1]);
  assert.deepEqual(short(await recent()), want);
  // one file's thirteen events that aren't once-only: the newest ten, the same time by id
  await clear();
  const goals = Array.from({ length: 13 }, (_, i) => line('goal', 'supervisor', i, { title: `Goal ${i}` }));
  put(SUP, goals.map((g) => ({ ...g, at: iso(60) })));
  assert.deepEqual((await recent()).map((e) => e.id), goals.map((g) => g.id).reverse().slice(0, 10));
});

test('recent A3: a later read takes only the appended bytes', async () => {
  put(SUP, [merged(1), merged(2, 'app-13-out')]);
  put('app-12-login.jsonl', [phase(3, null, 'starting')]);
  assert.equal((await recent()).length, 3);
  assert.ok(bytes(did()) > 0, 'the first read reads the files');
  await recent();
  assert.equal(bytes(did()), 0, 'nothing changed: nothing read');
  const more = text([merged(4, 'app-14-more')]);
  append(SUP, more);
  assert.deepEqual(short(await recent())[0], 'merged app-14-more');
  let l = did();
  assert.equal(bytes(l), Buffer.byteLength(more), 'only the appended bytes');
  assert.equal(bytes(l, SUP), Buffer.byteLength(more), "of that file's live copy");

  // a half-written last line, cut inside a character
  const b = Buffer.from(text([line('goal', 'supervisor', 5, { title: 'Café' })]));
  const half = b.indexOf(0xc3) + 1;
  fs.appendFileSync(path.join(live, SUP), b.subarray(0, half));
  assert.equal((await recent())[0].kind, 'merged', 'a half-written line waits');
  fs.appendFileSync(path.join(live, SUP), b.subarray(half));
  assert.equal((await recent())[0].kind, 'goal', 'and shows with its newline');
  assert.equal((await recent()).length, 5, 'nothing was lost or doubled');

  // a half-written line the next writer cut (appendLog does), its own line as long: the size is the same
  const [cut, whole] = [merged(6, 'app-15-cut'), merged(7, 'app-16-own')].map((l) => text([l]));
  append(SUP, `${cut.slice(0, -1)} `);
  assert.equal((await recent()).length, 5);
  await new Promise((r) => setTimeout(r, 50));
  const full = cliRead(fs.readFileSync, fs, path.join(live, SUP), 'utf8');
  put(SUP, full.slice(0, full.lastIndexOf('\n') + 1) + whole);
  assert.equal(fs.statSync(path.join(live, SUP)).size, Buffer.byteLength(full));
  assert.equal(short(await recent())[0], 'merged app-16-own', 'a cut line and one as long in its place');
});

test('recent A3: a file that shrank, was replaced or went is dropped and read again', async () => {
  put(SUP, [merged(1), merged(2, 'app-13-out')]);
  put('app-12-login.jsonl', [phase(3, null, 'starting')]);
  assert.equal((await recent()).length, 3);
  put(SUP, [merged(6, 'app-15-new')]);
  assert.deepEqual(short(await recent()), ['merged app-15-new', 'started app-12-login'], 'shrank');
  // longer than before, under a new inode
  put('next', [merged(7, 'app-16-next'), merged(8, 'app-17-next'), merged(9, 'app-18-next')]);
  fs.renameSync(path.join(live, 'next'), path.join(live, SUP));
  assert.deepEqual(short(await recent()), ['merged app-18-next', 'merged app-17-next', 'merged app-16-next', 'started app-12-login'], 'replaced');
  // deleted and made again between two asks, longer: it can have the old inode
  await new Promise((r) => setTimeout(r, 50));
  fs.rmSync(path.join(live, SUP));
  put(SUP, Array.from({ length: 4 }, (_, i) => merged(20 + i, `app-${20 + i}-again`)));
  assert.deepEqual(short(await recent()), ['merged app-23-again', 'merged app-22-again', 'merged app-21-again', 'merged app-20-again', 'started app-12-login'], 'deleted and made again');
  fs.rmSync(path.join(live, SUP));
  assert.deepEqual(short(await recent()), ['started app-12-login'], 'went');
});

test("recent A3: main's copy fills in, and a line its file's writer didn't write is refused", async () => {
  put(SUP, [merged(1), merged(2, 'app-13-out')], main);
  put('plan-login.jsonl', [phase(3, null, 'starting', 'plan-login')], main);
  fs.rmSync(live, { recursive: true });
  assert.deepEqual(short(await recent()), ['merged app-13-out', 'merged app-12-login'], 'run/log gone');
  assert.equal(bytes(did(), 'plan-login.jsonl'), 0, 'a plan file is not read');
  fs.mkdirSync(live);
  assert.equal((await recent()).length, 2, 'run/log empty');
  // the live file begun again with main's lines caught up, then one more: each line once
  put(SUP, [merged(1), merged(2, 'app-13-out'), line('goal', 'supervisor', 4, { title: 'A' })]);
  assert.deepEqual((await recent()).map((e) => e.kind), ['goal', 'merged', 'merged']);

  const forged = goalSet(5, { status: 'met' });
  append(SUP, [forged]);
  assert.equal((await recent()).some((e) => e.kind === 'met'), false, "an owner line in the supervisor's file");
  put('owner-2026-11.jsonl', [forged]);
  assert.equal((await recent())[0].kind, 'met', "the same line in the owner's own");
});

test('recent A4: the route over HTTP', async () => {
  put(SUP, [prAct(1), merged(2)]);
  // a file no test before this one had: the kit keeps what git said of one it has asked about
  put('web-77-fresh.jsonl', [phase(1, 'spec', 'plan', 'web-77-fresh')]);
  let r = await get();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^application\/json/);
  const tag = r.headers.get('etag');
  assert.match(tag, /^"[0-9a-f]{20}"$/);
  assert.deepEqual(await r.json(), { recent: 1, events: [
    { id: merged(2).id, at: iso(2), kind: 'merged', ref: { type: 'ticket', id: 'app-12-login' } },
    { id: prAct(1).id, at: iso(1), kind: 'pr', ref: { type: 'url', url: PR }, text: '#289' },
  ] });
  r = await get({ 'if-none-match': tag });
  assert.equal(r.status, 304);
  assert.equal(await r.text(), '');
  for (const site of ['cross-site', 'same-site', 'none']) {
    r = await get({ 'sec-fetch-site': site });
    assert.equal(r.status, 403, site);
    assert.equal((await r.text()).includes('app-12'), false);
  }
  r = await get({ 'sec-fetch-site': 'same-origin' });
  assert.equal(r.status, 200);
  await r.text();
  r = await get({ origin: at, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, { method: 'POST', body: '{}' });
  assert.ok([403, 404, 405].includes(r.status), `a POST got ${r.status}`);
  assert.equal((await r.text()).includes('"recent"'), false);
  append(SUP, [merged(3, 'app-13-out')]);
  r = await get({ 'if-none-match': tag });
  assert.equal(r.status, 200, 'an appended line changes the tag');
  assert.deepEqual(short((await r.json()).events), ['merged app-13-out', 'merged app-12-login', `pr ${PR}`]);
  const l = did();
  assert.ok(l.some((x) => x.read), 'the probe sees the route');
  assert.deepEqual(l.filter((x) => x.child), [], 'no child process');
});

test("recent A5: a throw is a 500, text is cut, main's copy changed is read whole, one event over two files", async () => {
  put(SUP, [merged(1)]);
  assert.equal((await recent()).length, 1);
  fs.rmSync(live, { recursive: true });
  fs.writeFileSync(live, '');
  let r = await get();
  assert.equal(r.status, 500);
  assert.match((await r.json()).error, /ENOTDIR/);
  fs.rmSync(live);
  fs.mkdirSync(live);

  const tags = { 'v1.2.0': 'v1.2.0', 'web%2Fv2': 'web/v2', 'v%E2%80%AE1': 'v%E2%80%AE1', 'v%zz': 'v%zz', [`v${'9'.repeat(100)}`]: `v${'9'.repeat(79)}`, [encodeURIComponent('🚀'.repeat(90))]: '🚀'.repeat(80) };
  for (const [tag, want] of Object.entries(tags)) {
    put(SUP, [act(1, 'merge-word', 'released it', [`https://github.com/acme/app/releases/tag/${tag}`])]);
    assert.deepEqual((await recent()).map((e) => e.text), [want], tag);
    await clear();
  }
  const n = '8'.repeat(100);
  put(SUP, [prAct(1, `https://github.com/acme/app/pull/${n}`)]);
  assert.deepEqual((await recent()).map((e) => e.text), [`#${n.slice(0, 79)}`]);
  await clear();

  put(SUP, [merged(1)]);
  put(SUP, [merged(1)], main);
  put('app-12-login.jsonl', [phase(2, null, 'starting')]);
  await recent();
  did();
  // main's copy has a line the live file lacks
  put(SUP, [merged(1), merged(5, 'app-13-out')], main);
  assert.deepEqual(short(await recent()), ['merged app-13-out', 'started app-12-login', 'merged app-12-login']);
  const size = (d) => fs.statSync(path.join(d, SUP)).size;
  assert.equal(bytes(did()), size(live) + size(main), 'both copies of that file whole, and no other');

  await clear();
  put('supervisor-2026-12.jsonl', [prAct(20)]);
  put(SUP, [prAct(10)]);
  assert.deepEqual((await recent()).map((e) => e.at), [iso(10)]);
});
