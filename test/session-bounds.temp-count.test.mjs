// Each session's temp files (kit-2217, boundsTemp in lib/hub/bounds.mjs): the watch counts what is in a session's own temp
// folder and its share of /tmp. Real processes and folders of the test's own; /tmp is a stand-in.
//   C1, C2      two projects, against du; the peaks
//   F1 to F8    files by their open descriptors
//   W1 to W8    the walks: cut off, longer next time, never waited for, in turn, one that fails, what they cost, links,
//               none that holds up an end
//   T1 to T7    whose an entry of /tmp is
//   B1          the box's boot cleanup
//   N1          nothing that is no job is signalled
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit } from './lib/kit.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const { sessionBounds: B } = boundsFile;
const T = () => { assert.ok(boundsFile.boundsTemp, 'lib/hub/bounds.mjs has no boundsTemp'); return boundsFile.boundsTemp; };
// no test here waits 10 seconds between two walks; W4 has the real rest
const REST = boundsFile.boundsTemp?.REST_MS; if (boundsFile.boundsTemp) boundsFile.boundsTemp.REST_MS = 0;
const PROC = fs.existsSync('/proc/self/stat'), skip = PROC ? false : 'needs /proc';
// a temp folder's path is 60 characters at most, so this one is short
const scratch = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tc-')));
after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
// a walk doesn't hold this process, so a test that waits for one alone needs something that does
const held = setInterval(() => {}, 1000); after(() => clearInterval(held));
let made = 0;
const folder = (name) => { const d = path.join(scratch, `${name}${++made}`); fs.mkdirSync(d, { recursive: true }); return d; };
const MB = 2 ** 20, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 45000) => { for (const end = performance.now() + ms; ;) { const v = await f(); if (v) return v; if (performance.now() > end) assert.fail(`timed out waiting for ${what}`); await wait(20); } };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const fill = (file, mb) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.alloc(mb * MB, 1)); };
const du = (...paths) => { const r = spawnSync('du', ['-sck', ...paths], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return Number(/(\d+)\s+total/.exec(r.stdout)[1]) * 1024; };
const near = (got, want, what) => assert.ok(Math.abs(got - want) <= 0.1 * want, `${what}: ${got} is within 10% of ${want}`);
const startOf = (pid) => { const s = text(`/proc/${pid}/stat`); return Number(s.slice(s.lastIndexOf(')') + 2).split(' ')[19]); };

// a process that does what it is told, line by line, and says when it has
const HAND = `const fs = require('fs'), open = {}; let b = '';
process.stdin.on('data', (d) => { b += d; for (let i; (i = b.indexOf('\\n')) >= 0;) { const [op, f, n] = JSON.parse(b.slice(0, i)); b = b.slice(i + 1);
  if (op === 'write') { open[f] ??= fs.openSync(f, 'a'); for (let k = 0; k < n; k++) fs.writeSync(open[f], Buffer.alloc(2 ** 20, 1)); }
  if (op === 'read') open['r' + f] = fs.openSync(f, 'r');
  if (op === 'close') { fs.closeSync(open[f]); delete open[f]; }
  if (op === 'cd') process.chdir(f);
  console.log('done'); } });
process.stdin.on('end', () => process.exit(0));`;
const hand = async (t, env = {}) => {
  const c = spawn(process.execPath, ['-e', HAND], { stdio: ['pipe', 'pipe', 'inherit'], cwd: '/', env: { ...process.env, ...env } });
  let said = 0; c.stdout.on('data', (d) => { said += String(d).split('done').length - 1; });
  const end = () => new Promise((r) => { if (c.exitCode !== null || c.signalCode !== null) return r(); c.once('exit', r); c.stdin.end(); });
  t.after(end);
  let asked = 0; const tell = async (...a) => { const n = ++asked; c.stdin.write(`${JSON.stringify(a)}\n`); await until(() => said >= n || c.exitCode !== null, a[0]); assert.equal(c.exitCode, null); };
  await until(() => startOf(c.pid), 'the process');
  return { pid: c.pid, start: startOf(c.pid), tell, end };
};
// ----- boundsTemp alone: whose each process is comes from the test, and so do the clock and, where given, the walk -----
const of = (t, { walk, ...more } = {}) => {
  T();
  const temp = folder('t'), tmp = folder('m'), clock = { t: 0 }, said = [], rows = new Map(), sessions = new Map(), walks = [];
  const mine = walk && ((paths, limit) => { const w = { paths, limit, stopped: false }; walks.push(w); w.done = new Promise((r, j) => { w.give = async (o) => { r({ bytes: 0, big: [], whole: true, cut: false, ...o }); await wait(0); }; w.fail = async (e) => { j(e); await wait(0); }; }); return { done: w.done, used: () => w.used ?? 0, stop: () => { w.stopped = true; } }; });
  const s = T().start((m) => { if (!said.includes(m)) said.push(m); }, { temp, tmp, clock: () => clock.t, ...(mine ? { walk: mine } : {}), ...more });
  t.after(() => s.stop());
  const session = (name) => { const id = B.id('worker', '/r', name); sessions.set(id, { id }); return id; };
  const look = ({ roots = [], used } = {}) => { const procs = [...rows.values()].map((r) => ({ pid: r.pid, start: r.start, cwd: fs.readlinkSync(`/proc/${r.pid}/cwd`) })); return s.look(procs, new Map([...rows.values()].map((r) => [r.pid, { start: r.start, id: r.id }])), sessions, roots, used); };
  const has = (id, h) => rows.set(h.pid, { pid: h.pid, start: h.start, id });
  return { temp, tmp, clock, said, walks, look, session, has, sessions, gone: (h) => rows.delete(h.pid), walked: s.walked, raw: (procs, id) => s.look(procs, new Map(procs.map((p) => [p.pid, { start: p.start, id }])), sessions, []), own: (id) => { const d = B.tempFolder(temp, id); assert.ok(d, 'the test\'s temp folder is short enough'); fs.mkdirSync(d, { recursive: true }); return d; }, stop: s.stop };
};

test('C1 the last look and the hour\'s peaks have each session\'s temp folder and its share of /tmp, as du has them, in two projects', { skip }, async (t) => {
  const W = boundsFile.boundsWatch; T();
  const temp = folder('t'), tmp = folder('m'), dir = folder('d'), clock = { t: Date.parse('2026-12-31T10:20:00Z') };
  const roots = ['one', 'two'].map((name) => ({ root: folder(name), name })), at = [];
  for (const [i, { root }] of roots.entries()) {
    const id = B.id('worker', root, `kit-${i}-a`), own = B.tempFolder(temp, id), h = await hand(t), entry = path.join(tmp, `e${i}`);
    fill(path.join(own, 'a/b/one'), 5 + 9 * i); for (let n = 0; n < 300; n++) fill(path.join(own, `many/${n % 7}/${n}`), 0.004);
    fs.linkSync(path.join(own, 'a/b/one'), path.join(own, 'again')); fs.symlinkSync('/usr', path.join(own, 'link'));
    fill(path.join(entry, 'x/two'), 3 + 4 * i); fs.truncateSync(path.join(entry, 'x/two'), 90 * MB);
    await h.tell('cd', entry);
    at.push({ id, own, entry, h, row: { pid: h.pid, ppid: 1, sid: h.pid, start: h.start, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: `kit-${i}-a` }, cwd: entry, memory: MB } });
  }
  // no one's
  fill(path.join(tmp, 'other/big'), 40);
  const said = [], w = W.start((m) => said.push(m), async () => roots, { dir, now: () => clock.t, every: 20, temp, tmp, read: async () => at.map((x) => ({ ...x.row })) });
  t.after(() => w.stop());
  const looks = () => { clock.t += 1000; const l = text(path.join(dir, 'bounds-look.json')); return l ? JSON.parse(l) : null; };
  const last = await until(() => { const l = looks(); return l?.sessions.length === 2 && l.sessions.every((s) => s.temp && s.tmp && !s.unmeasured) && l; }, 'both measured');
  for (const [i, x] of at.entries()) {
    const s = last.sessions.find((y) => y.session === x.id), p = last.peaks.find((y) => y.session === x.id);
    assert.equal(s.project, roots[i].name);
    near(s.temp, du(x.own), 'its folder'); near(s.tmp, du(x.entry), 'its share of /tmp');
    assert.deepEqual([p.temp, p.tmp], [s.temp, s.tmp], 'the peaks');
    assert.equal(s.share, Math.max(s.tmp / (512 * MB), s.temp / (12288 * MB), 1 / 600), 'the most of a bound');
  }
  // the hour's line has them
  clock.t = Date.parse('2026-12-31T11:59:00Z');
  const peaks = await until(() => { const l = B.read(text(path.join(dir, 'bounds.jsonl'))).lines; return l.length >= 2 && l; }, 'the hour\'s lines');
  for (const x of at) assert.ok(peaks.some((l) => l.type === 'peak' && l.session === x.id && l.temp > 5 * MB && l.tmp > 2 * MB), 'in the hour\'s line');
  assert.deepEqual(said, []);
});

test('C2 the peak is the most there was, also after the files are gone', { skip }, async (t) => {
  const W = boundsFile.boundsWatch; T();
  const temp = folder('t'), dir = folder('d'), root = folder('p'), id = B.id('worker', root, 'kit-1-a'), own = B.tempFolder(temp, id), h = await hand(t), file = path.join(own, 'f');
  fs.mkdirSync(own, { recursive: true });
  let n = Date.parse('2026-12-31T10:00:00Z');
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, now: () => (n += 1000), every: 20, temp, tmp: folder('m'), read: async () => [{ pid: h.pid, ppid: 1, sid: 1, start: h.start, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: '/', memory: 1 }] });
  t.after(() => w.stop());
  const look = () => { const l = text(path.join(dir, 'bounds-look.json')); return l ? JSON.parse(l) : null; };
  await h.tell('write', file, 70);
  await until(() => look()?.sessions[0]?.temp >= 70 * MB, 'the file');
  await h.tell('close', file); fs.unlinkSync(file);
  await until(() => look().sessions[0].temp < MB, 'gone'); near(look().peaks[0].temp, 70 * MB, 'the peak');
});

test('F1 a file growing by over 64 MB is in the next look, before any folder is walked', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  const a = path.join(x.own(id), 'a'), b = path.join(x.tmp, 'e', 'b'); fs.mkdirSync(path.dirname(b));
  assert.deepEqual(x.look().get(id), { part: [] }, 'nothing is known yet');
  await h.tell('write', a, 70); near(x.look().get(id).temp, 70 * MB, 'the next look');
  await h.tell('write', a, 65); await h.tell('write', b, 66);
  const o = x.look().get(id); near(o.temp, 135 * MB, 'and the next'); near(o.tmp, 66 * MB, 'in /tmp');
  assert.deepEqual(o.part, ['temp', 'tmp'], 'a lower bound');
  assert.equal(x.walks.length, 1); assert.equal(x.walks[0].limit, 20000, 'the walk is still out');
});

test('F2 a file the walk has counted is not counted twice, and what it grew by since is added', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  const a = path.join(x.own(id), 'a');
  await h.tell('write', a, 40); x.look();
  const s = fs.statSync(a); await x.walks[0].give({ bytes: 100 * MB, big: [[`${s.dev}:${s.ino}`, s.blocks * 512, a]] });
  assert.deepEqual(x.look().get(id), { temp: 100 * MB, part: [] });
  await h.tell('write', a, 65); near(x.look().get(id).temp, 165 * MB, 'grown');
  // one that was small when the walk came by, and has grown since, counts once too
  const small = path.join(x.own(id), 'small'); await h.tell('write', small, 5); x.clock.t += 900000; x.look(); const y = fs.statSync(small), z = fs.statSync(a);
  await x.walks[1].give({ bytes: 165 * MB, big: [[`${z.dev}:${z.ino}`, z.blocks * 512, a], [`${y.dev}:${y.ino}`, y.blocks * 512, small]] });
  await h.tell('write', small, 45); near(x.look().get(id).temp, 210 * MB, 'the small one grown'); await h.tell('close', small); fs.unlinkSync(small); near(x.look().get(id).temp, 160 * MB, 'and gone');
  x.clock.t += 900000; x.look(); await x.walks[2].give({ bytes: 165 * MB, big: [[`${z.dev}:${z.ino}`, z.blocks * 512, a]] });
  // closed, it stays as big; gone, it is taken off
  await h.tell('close', a); near(x.look().get(id).temp, 165 * MB, 'closed');
  fs.unlinkSync(a); near(x.look().get(id).temp, 60 * MB, 'gone');
  // one that a walk found and nobody has open: what becomes of it shows at the next look too, also when it went under the walk
  const b = path.join(x.own(id), 'b'), c = path.join(x.own(id), 'c'); fill(b, 30); fill(c, 20);
  const big = [b, c].map((f) => { const y = fs.statSync(f); return [`${y.dev}:${y.ino}`, y.blocks * 512, f]; });
  x.clock.t += 900000; x.look(); fs.unlinkSync(c); await x.walks[3].give({ bytes: 50 * MB, big });
  near(x.look().get(id).temp, 30 * MB, 'gone while it was walked'); fs.unlinkSync(b); assert.equal(x.look().get(id).temp, 0);
});

test('F3 what is open for reading, or of a process that is no session\'s, or whose id is another\'s by now, counts for no one', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t), other = await hand(t), old = await hand(t);
  x.has(id, h); x.has(null, other); x.has(id, { pid: old.pid, start: old.start - 1 });
  const f = path.join(x.tmp, 'read'); fill(f, 70);
  await h.tell('read', f); await h.tell('write', path.join(scratch, 'elsewhere'), 5);
  await other.tell('write', path.join(x.tmp, 'others'), 70); await old.tell('write', path.join(x.tmp, 'olds'), 70);
  assert.deepEqual(x.look().get(id), { part: [] });
});

test('F4 only what used the processor is asked, and with more writers than one look takes the rest are next', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), was = T().SCANS, hs = [await hand(t), await hand(t)];
  t.after(() => { boundsFile.boundsTemp.SCANS = was; }); boundsFile.boundsTemp.SCANS = 1;
  hs.forEach((h) => x.has(id, h)); x.look({ used: () => 1 });
  for (const [i, h] of hs.entries()) { await h.tell('write', path.join(x.own(id), `f${i}`), 20 + 20 * i); }
  assert.deepEqual(x.look({ used: () => 1 }).get(id), { part: [] }, 'none ran');
  near(x.look({ used: () => 2 }).get(id).temp, 40 * MB, 'the one that wrote most');
  near(x.look({ used: () => 2 }).get(id).temp, 60 * MB, 'the other at the next look');
});

test('F5 one that goes on writing is asked less and less often, but always once it wrote 64 MB more; what is followed is seen without', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t), away = path.join(scratch, 'away'); x.has(id, h);
  await h.tell('write', away, 1); x.look();
  await h.tell('write', path.join(x.tmp, 'e'), 2); x.look(); assert.equal(x.walks.length, 0, 'after 4 MB now');
  await h.tell('write', path.join(x.tmp, 'e'), 2); x.look(); assert.equal(x.walks.length, 1, 'its entry is known');
  await h.tell('write', path.join(x.tmp, 'g'), 15); assert.equal(x.look().get(id).tmp, undefined, 'after 16 MB now');
  await h.tell('write', path.join(x.tmp, 'g'), 1); near(x.look().get(id).tmp, 16 * MB, 'the large one'); await x.walks[0].give(); x.clock.t = 60000; x.look();
  assert.deepEqual(x.walks[1].paths.map((f) => path.basename(f)).sort(), ['e', 'g']);
  for (const f of ['e', 'g']) await h.tell('close', path.join(x.tmp, f));
  for (const n of [1, 4, 16, 64]) { await h.tell('write', away, n); x.look(); }
  await h.tell('write', path.join(x.tmp, 'e'), 65); near(x.look().get(id).tmp, 85 * MB, 'the next look');
  // one that is followed and grows has its folder walked after a minute, though its writer isn't asked
  await x.walks[1].give(); x.clock.t = 120000; x.look(); await x.walks[2].give(); x.look(); await h.tell('write', path.join(x.tmp, 'e'), 2); x.look(); x.clock.t = 180000; x.look(); assert.equal(x.walks.length, 4);
});

test('F6 what is held open of a process is let go when it is gone or the watch ends, and an id used again is read afresh', { skip }, async (t) => {
  // a made-up /proc, with this process's own descriptors to count what is open in it
  const proc = folder('proc'), real = fs.readSync, dead = new Set(), at = new Map(), was = [T().HELD, fs.openSync];
  t.after(() => { fs.readSync = real; fs.openSync = was[1]; boundsFile.boundsTemp.HELD = was[0]; });
  const put = (pid, start, bytes) => { fs.mkdirSync(path.join(proc, String(pid), 'fd'), { recursive: true }); fs.writeFileSync(path.join(proc, String(pid), 'io'), `rchar: 1\nwchar: ${bytes}\nwrite_bytes: 0\n`); const f = Array(50).fill(0); f[0] = 'S'; f[19] = start; fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (x) ${f.join(' ')}\n`); };
  const kept = () => fs.readdirSync('/proc/self/fd').filter((n) => { try { return fs.readlinkSync(`/proc/self/fd/${n}`).startsWith(`${proc}/`); } catch { return false; } }).length;
  const x = of(t, { walk: true, proc }), id = x.session('kit-1-a'), row = (pid, start = 5) => ({ pid, start, cwd: '/' });
  const look = (...rows) => x.raw(rows, id);
  for (const n of [10, 11, 12]) put(n, 5, 10);
  look(row(10), row(11), row(12)); assert.equal(kept(), 3); look(row(10), row(11)); assert.equal(kept(), 2, 'one is gone');
  // as the kernel does: what is open of a process that has ended reads no more
  fs.openSync = (f, ...a) => { const fd = was[1](f, ...a); at.set(fd, f); return fd; };
  put(13, 5, 10); look(row(10), row(13)); for (const [fd, f] of at) if (f.endsWith('/13/io')) dead.add(fd);
  fs.readSync = (fd, ...a) => { if (dead.delete(fd)) throw Object.assign(new Error('ESRCH'), { code: 'ESRCH' }); return real(fd, ...a); };
  put(13, 9, 5 * MB); fs.symlinkSync(path.join(x.tmp, 'n'), path.join(proc, '13/fd/3')); fill(path.join(x.tmp, 'n'), 20); fs.mkdirSync(path.join(proc, '13/fdinfo')); fs.writeFileSync(path.join(proc, '13/fdinfo/3'), 'pos: 0\nflags: 0100001\n');
  near(look(row(10), row(13, 9)).get(id).tmp, 20 * MB, 'the new one with the old id');
  boundsFile.boundsTemp.HELD = 2; for (const n of [14, 15]) put(n, 5, 10); look(row(10), row(13, 9), row(14), row(15)); assert.equal(kept(), 2, 'up to a limit');
  x.stop(); assert.equal(kept(), 0);
});

test('F7 through the watch\'s own reader: a file that grew is in a look that follows, also when a table read in between was thrown away', { skip }, async (t) => {
  const W = boundsFile.boundsWatch, temp = folder('t'), root = folder('p'), id = B.id('worker', root, 'kit-1-a'), own = B.tempFolder(temp, id), dir = folder('d'), f = path.join(own, 'f'); fs.mkdirSync(own, { recursive: true });
  const h = await hand(t, { DEVTEAM_HOME: root, DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-1-a', DEVTEAM_THREAD: '', DEVTEAM_RECURRING: '' });
  // a /proc of links to this process and the other alone: the box's own is not this test's
  const proc = folder('proc'); for (const n of ['self', String(h.pid)]) fs.symlinkSync(`/proc/${n}`, path.join(proc, n));
  const read = W.reader(proc), s = T().start(() => {}, { proc, temp, tmp: folder('m'), walk: () => ({ done: new Promise(() => {}), stop() {}, used: () => 0 }) }); t.after(() => { s.stop(); read.end(); });
  const at = async () => { const p = await read(), o = B.owner(p, { roots: [{ root, name: 'p' }] }); return s.look(p, o, B.sessions(p, o), [], read.used).get(id); };
  assert.deepEqual(await at(), { part: [] }); await h.tell('write', f, 70); near((await at()).temp, 70 * MB, 'the next look');
  // the look file has it, at a watch of its own
  let n = Date.parse('2026-12-31T10:00:00Z'); const w = W.start(() => {}, async () => [{ root, name: 'p' }], { proc, dir, now: () => (n += 1000), every: 50, temp, tmp: folder('m'), walk: () => ({ done: new Promise(() => {}), stop() {}, used: () => 0 }) }); t.after(() => w.stop());
  const there = (mb) => until(() => { const l = text(path.join(dir, 'bounds-look.json')); return l && JSON.parse(l).sessions[0]?.temp >= mb * MB; }, `${mb} MB in the watch's look`);
  await there(70); await h.tell('write', path.join(own, 'new'), 70); await there(140);
  // written, read twice with no look in between, and idle since
  await h.tell('close', f); const g = path.join(own, 'g'); await h.tell('write', g, 80); await read(); await read(); near((await at()).temp, 220 * MB, 'what no look had asked for');
});

test('F8 a large file that gets another name is not taken for gone: not fully measured, and walked again after a minute', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), a = path.join(x.own(id), 'a'); fill(a, 30); x.look();
  const s = fs.statSync(a); await x.walks[0].give({ bytes: 31 * MB, big: [[`${s.dev}:${s.ino}`, s.blocks * 512, a]] }); assert.deepEqual(x.look().get(id).part, []);
  fs.renameSync(a, `${a}2`); assert.deepEqual(x.look().get(id).part, ['temp']); x.clock.t = 60000; x.look(); assert.equal(x.walks.length, 2);
});

test('W1 a walk that is cut off gives a lower bound, is not fully measured, and has twice the time next turn', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'); x.own(id);
  x.look(); assert.equal(x.walks[0].limit, 20000);
  await x.walks[0].give({ bytes: 7 * MB, whole: false, cut: true });
  assert.deepEqual(x.look().get(id), { temp: 7 * MB, part: ['temp'] });
  for (const limit of [40000, 80000, 160000, 320000, 600000, 600000]) { x.clock.t += 900000; x.look(); assert.equal(x.walks.at(-1).limit, limit); await x.walks.at(-1).give({ whole: false, cut: true }); }
  // the real one, cut at once and then not
  const d = folder('w'); for (let n = 0; n < 500; n++) fill(path.join(d, `${n % 9}/${n}`), 0.01);
  const two = path.join(d, '4/two'); fill(two, 2);
  const cut = await T().walk([d], 0).done, all = await T().walk([d], 60000).done;
  assert.deepEqual([cut.cut, cut.whole, all.cut, all.whole], [true, false, false, true]);
  assert.ok(cut.bytes > 0 && cut.bytes < all.bytes, `${cut.bytes} is less than ${all.bytes}`); assert.equal(all.bytes, du(d));
  const s = fs.statSync(two); assert.deepEqual(all.big, [[`${s.dev}:${s.ino}`, s.blocks * 512, two]], 'it names each file from 1 MB on');
  if (process.getuid() !== 0) { fs.chmodSync(path.join(d, '3'), 0); t.after(() => fs.chmodSync(path.join(d, '3'), 0o700)); const part = await T().walk([d], 60000).done; assert.deepEqual([part.whole, part.cut], [false, false], 'a folder that can\'t be read'); }
});

test('W2 a lower bound over the bound counts; under it, the look says that it is not fully measured', { skip }, async (t) => {
  const W = boundsFile.boundsWatch; T();
  const temp = folder('t'), root = folder('p'), ids = ['kit-1-a', 'kit-2-b'].map((n) => B.id('worker', root, n)), h = await hand(t), dir = folder('d');
  for (const id of ids) fs.mkdirSync(B.tempFolder(temp, id), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, temp: 100 * MB }));
  let n = Date.parse('2026-12-31T10:00:00Z');
  const walk = (paths) => ({ done: Promise.resolve({ bytes: (paths[0].endsWith(ids[0]) ? 150 : 50) * MB, big: [], whole: false, cut: true }), stop() {} });
  const row = (i) => ({ pid: h.pid + i, ppid: 1, sid: 1, start: h.start, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: ['kit-1-a', 'kit-2-b'][i] }, cwd: '/', memory: 1 });
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, now: () => (n += 1000), every: 20, temp, tmp: folder('m'), walk, tell: { add() {}, once() {}, look: async () => {} }, read: async () => [row(0), row(1)] });
  t.after(() => w.stop());
  const s = await until(() => { const l = text(path.join(dir, 'bounds-look.json')); const o = l && JSON.parse(l).sessions; return o?.length === 2 && o.every((y) => y.temp) && o; }, 'both');
  assert.deepEqual(s.map((y) => [y.temp / MB, y.unmeasured, y.share]), [[150, undefined, 1.5], [50, ['temp'], 0.5]]);
});

test('W3 no look waits for a walk, and there is one at a time; one that never ends is said', { skip }, async (t) => {
  const x = of(t, { walk: true }), ids = ['kit-1-a', 'kit-2-b'].map(x.session); ids.forEach(x.own);
  for (let i = 0; i < 5; i++) { const o = x.look(); assert.ok(!(o instanceof Promise)); assert.equal(o.size, 2); x.clock.t += 2000; }
  assert.equal(x.walks.length, 1); assert.deepEqual(x.said, []);
  x.clock.t = 80001; x.look(); assert.deepEqual(x.said, ['the watch: a walk of a temp folder does not end, so none is measured again until it does']);
  assert.equal(x.walks.length, 1);
  x.stop(); assert.equal(x.walks[0].stopped, true, 'the watch\'s end is the walk\'s');
  // the real one leaves this thread free
  const d = folder('w'); for (let n = 0; n < 3000; n++) fs.writeFileSync(path.join(d, String(n)), 'x');
  let turns = 0; const beat = setInterval(() => { turns++; }, 1), c = performance.eventLoopUtilization(); await T().walk([d], 60000).done; clearInterval(beat);
  assert.ok(turns > 0); assert.ok(performance.eventLoopUtilization(c).utilization < 0.9);
});

test('W4 the walks go in turn: one with an open file after a minute, the rest after 15, each after a rest as long as the last took, 10 seconds at least', { skip }, async (t) => {
  T().REST_MS = REST; t.after(() => { boundsFile.boundsTemp.REST_MS = 0; });
  const x = of(t, { walk: true }), [a, b] = ['kit-1-a', 'kit-2-b'].map(x.session), h = await hand(t); x.own(a); const own = x.own(b); x.has(b, h);
  const whose = () => path.basename(x.walks.at(-1).paths[0]);
  await h.tell('write', path.join(own, 'f'), 2);
  x.look(); assert.equal(whose(), b, 'the one with an open file first');
  x.clock.t = 12000; await x.walks[0].give(); x.look(); assert.equal(x.walks.length, 1, 'a rest');
  x.clock.t = 23999; x.look(); assert.equal(x.walks.length, 1); x.clock.t = 24000; x.look(); assert.equal(whose(), a); await x.walks[1].give();
  const c = x.session('kit-3-c'); x.own(c); x.clock.t = 33999; x.look(); assert.equal(x.walks.length, 2, 'also after a short one'); x.clock.t = 34000; x.look(); assert.equal(whose(), c); await x.walks[2].give();
  await h.tell('write', path.join(own, 'f'), 4); x.look();
  x.clock.t = 71999; x.look(); assert.equal(x.walks.length, 3); x.clock.t = 72000; x.look(); assert.equal(x.walks.length, 4); assert.equal(whose(), b); await x.walks[3].give();
  x.clock.t = 923999; x.look(); assert.equal(x.walks.length, 4); x.clock.t = 924000; x.look(); assert.equal(x.walks.length, 5); assert.equal(whose(), a); await x.walks[4].give();
});

test('W5 a walk that fails is said, keeps what was known, and is tried again', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'); x.own(id);
  x.look(); await x.walks[0].give({ bytes: MB }); x.clock.t += 900000; x.look(); await x.walks[1].fail(Object.assign(new Error('EIO: /a/path'), { code: 'EIO' }));
  assert.deepEqual(x.look().get(id), { temp: MB, part: [] }); assert.deepEqual(x.said, ['the watch: a temp folder could not be measured: EIO']);
  x.clock.t += 900000; x.look(); assert.equal(x.walks.length, 3);
  // what a failed one cost is known; and a file that got another name meanwhile still has its folder walked again soon
  const z = of(t, { walk: true }), one = z.session('kit-2-b'), f = path.join(z.own(one), 'f'); fill(f, 20); const i = fs.statSync(f), big = () => [[`${i.dev}:${i.ino}`, i.blocks * 512, f]];
  z.look(); await z.walks[0].give({ bytes: 20 * MB, big: big() }); z.clock.t = 900000; z.look(); fs.renameSync(f, `${f}2`); z.look();
  z.walks[1].used = 7; await z.walks[1].fail(new Error('x')); assert.equal(z.walked(), 7); assert.deepEqual(z.look().get(one).part, ['temp']); z.clock.t = 960000; z.look(); assert.equal(z.walks.length, 3);
  // a session with no folder of its own has no number, and costs no walk
  const y = of(t, { walk: true }), none = y.session('kit-9-z'); y.look(); assert.deepEqual([y.look().get(none), y.walks.length], [{ part: [] }, 0]);
});

test('W6 the processor time of a walk is known, and no part of what a look is said to cost', { skip }, async (t) => {
  const d = folder('w'); for (let n = 0; n < 3000; n++) fs.writeFileSync(path.join(d, String(n)), 'x');
  const c = process.cpuUsage(), r = await T().walk([d], 60000).done, u = process.cpuUsage(c);
  assert.ok(r.used > 1 && r.used <= (u.user + u.system) / 1000 + 5, `${r.used} of ${(u.user + u.system) / 1000} ms`);
  const x = of(t, { walk: true }); x.own(x.session('kit-1-a')); x.look(); await x.walks[0].give({ used: 40 }); assert.equal(x.walked(), 40);
  // while a real one is under way, and still after it has ended
  const w0 = T().walk(Array(60).fill(d), 60000); let over = false, during = 0; w0.done.then(() => { over = true; });
  while (!over) { if (!over) during = w0.used(); await wait(2); } assert.ok(during > 5, `${during} ms while it ran`); await wait(50); assert.ok(w0.used() >= during);
  // the watch: a reader that works 66 ms at each look, all of it by the walk's word its own; and the same with no walk
  const W = boundsFile.boundsWatch, root = folder('p'), temp = folder('t'), id = B.id('worker', root, 'kit-1-a'), cpu = () => { const y = process.cpuUsage(); return (y.user + y.system) / 1000; };
  const go = (mine) => { const said = [], w = W.start((m) => said.push(m), async () => [{ root, name: 'p' }], { dir: folder('d'), temp, tmp: folder('m'), every: 50, paceMs: 1500, walk: () => ({ done: new Promise(() => {}), stop() {}, used: mine ? cpu : () => 0 }),
    read: async (spent) => { spent(() => { const s = cpu(); while (cpu() - s < 66); }); return [{ pid: 9, ppid: 1, sid: 9, start: 9, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: '/', memory: 1 }]; } }); t.after(() => w.stop()); return { said, w }; };
  fs.mkdirSync(B.tempFolder(temp, id), { recursive: true });
  const one = go(true); await wait(4500); one.w.stop(); assert.deepEqual(one.said, []);
  const two = go(false); await until(() => two.said.some((m) => /ms of processor time, over 50/.test(m)), 'its own work counts');
});

test('W7 a walk has the lowest priority; a name it can\'t read leaves it not whole; temp folders reached by a link are found', { skip }, async (t) => {
  const was = T().walker, d = folder('w'); fill(path.join(d, 'f'), 1); t.after(() => { boundsFile.boundsTemp.walker = was; });
  boundsFile.boundsTemp.walker = was.replace('cut, used }', "cut, used, nice: fs.readFileSync('/proc/thread-self/stat', 'utf8').split(') ').pop().split(' ')[16] }"); assert.notEqual(boundsFile.boundsTemp.walker, was);
  const r = await T().walk([d], 60000).done; assert.deepEqual([r.nice, r.whole], ['19', true]); assert.equal(os.getPriority(), Number(text('/proc/self/stat').split(') ').pop().split(' ')[16]), 'this one keeps its own');
  fs.writeFileSync(Buffer.concat([Buffer.from(`${d}/`), Buffer.from([0xff, 0xfe])]), 'x'); assert.equal((await T().walk([d], 60000).done).whole, false);
  const real = [folder('t'), folder('m')], link = real.map((f) => { fs.symlinkSync(f, `${f}l`); return `${f}l`; });
  const x = of(t, { walk: true, temp: link[0], tmp: link[1] }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h); fs.mkdirSync(B.tempFolder(link[0], id), { recursive: true });
  await h.tell('write', path.join(real[0], 'dt', id, 'f'), 20); await h.tell('write', path.join(real[1], 'g'), 20);
  const o = x.look().get(id); near(o.temp, 20 * MB, 'its folder'); near(o.tmp, 20 * MB, '/tmp');
});

test('W8 a walk ends with the watch, and holds up no process that ends without a word', { skip }, async (t) => {
  const root = folder('p'), temp = folder('t'), dir = folder('d'); let out = 0, stopped = 0; T();
  fs.mkdirSync(B.tempFolder(temp, B.id('worker', root, 'kit-1-a')), { recursive: true });
  const w = boundsFile.boundsWatch.start(() => {}, async () => [{ root, name: 'p' }], { dir, every: 20, temp, tmp: folder('m'), walk: () => { out++; return { done: new Promise(() => {}), used: () => 0, stop: () => { stopped++; } }; },
    read: async () => [{ pid: 9, ppid: 1, sid: 9, start: 9, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: '/', memory: 1 }] }); t.after(() => w.stop());
  await until(() => out === 1, 'a walk'); w.stop(); assert.equal(stopped, 1, 'it ends with the watch');
  // a walk that takes 30 seconds, in a process that has nothing else to do
  const code = `const { boundsTemp: T } = await import(${JSON.stringify(new URL('../docs/devteam/scripts/lib/hub/bounds.mjs', import.meta.url).href)}); T.walker = "require('node:worker_threads').parentPort.postMessage({ tid: 0 }); setTimeout(() => {}, 30000)"; T.walk([], 1); setTimeout(() => {}, 1000);`;
  const from = performance.now(), r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 25000 });
  assert.equal(r.status, 0, `it ends by itself: ${r.signal ?? r.stderr}, after ${Math.round(performance.now() - from)} ms`);
});

test('T1 an entry of /tmp stays the session\'s that was seen writing it, after the writer has ended and when another writes there', { skip }, async (t) => {
  const x = of(t), [a, b] = ['kit-1-a', 'kit-2-b'].map(x.session), h = await hand(t), g = await hand(t); x.has(a, h);
  const e = path.join(x.tmp, 'e'); fs.mkdirSync(e); fill(path.join(e, 'small'), 1);
  await h.tell('write', path.join(e, 'f'), 5); x.look();
  await h.end(); x.gone(h); x.has(b, g); await g.tell('write', path.join(e, 'g'), 2); await g.tell('cd', e);
  const o = await until(() => { x.clock.t += 60000; const l = x.look(); return l.get(a).tmp >= 8 * MB && l; }, 'measured after its end');
  near(o.get(a).tmp, du(e), 'all of it'); assert.equal(o.get(b).tmp, undefined);
});

test('T2 an entry that nobody was seen writing belongs to no session, nor does one that holds a project or the sessions\' own folders', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  fill(path.join(x.tmp, 'nobody/f'), 30);
  const root = path.join(x.tmp, 'code/p'); fs.mkdirSync(root, { recursive: true });
  await h.tell('write', path.join(root, 'f'), 20); await h.tell('cd', root);
  for (let i = 0; i < 20; i++) { x.clock.t += 60000; assert.deepEqual(x.look({ roots: [{ root, name: 'p' }] }).get(id), { part: [] }); }
  assert.equal(x.walks.length, 0);
  // where the temp folder is /tmp itself, as on a plain Linux machine
  const y = of(t, { walk: true, tmp: x.temp, temp: x.temp }), own = B.tempFolder(x.temp, id); fs.mkdirSync(own, { recursive: true });
  y.session('kit-1-a'); y.has(id, h); await h.tell('write', path.join(own, 'f'), 20);
  const o = y.look().get(id); near(o.temp, 20 * MB, 'in its own folder'); assert.equal(o.tmp, undefined, 'and not in /tmp as well');
});

test('T3 a process that works in an entry of /tmp has it when no one else does, and a new entry of an old name is no one\'s', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  const e = path.join(x.tmp, 'e'); fill(path.join(e, 'f'), 1); await h.tell('cd', e);
  x.look(); assert.deepEqual(x.walks[0].paths, [e]); await x.walks[0].give({ bytes: MB }); assert.equal(x.look().get(id).tmp, MB);
  await h.tell('cd', '/'); fs.renameSync(e, `${e}-old`); fs.mkdirSync(e);
  // at once, also while the thread rests from the last walk
  let o = null; for (let i = 0; i < 15; i++) o = x.look();
  assert.equal(o.get(id).tmp, undefined);
});

test('T4 a file that is deleted while it is written still counts to its writer', { skip }, async (t) => {
  const x = of(t, { walk: true }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  const f = path.join(x.tmp, 'f'); await h.tell('write', f, 1); fs.unlinkSync(f); await h.tell('write', f, 65);
  near(x.look().get(id).tmp, 66 * MB, 'the space it holds'); await h.tell('close', f); assert.equal(x.look().get(id).tmp, undefined);
});

test('T5 a session that a look missed keeps what was known; a minute after one ended, an entry of its is that of the next to write there', { skip }, async (t) => {
  const x = of(t, { walk: true }), [a, b] = ['kit-1-a', 'kit-2-b'].map(x.session), h = await hand(t), g = await hand(t), e = path.join(x.tmp, 'e'), f = path.join(e, 'f'); fs.mkdirSync(e); x.has(a, h); x.has(b, g);
  await h.tell('write', f, 2); x.look(); await x.walks[0].give({ bytes: 2 * MB, whole: false, cut: true }); await h.end(); x.gone(h);
  const s = x.sessions.get(a); x.sessions.delete(a); x.clock.t = 2000; x.look(); x.sessions.set(a, s); assert.equal(x.look().get(a).tmp, 2 * MB);
  x.sessions.delete(a); x.clock.t = 50000; for (const n of [2, 4, 16, 18]) { await g.tell('write', f, n); assert.equal(x.look().get(b).tmp, undefined, 'its owner may come back'); }
  x.clock.t = 62001; near(x.look().get(b).tmp, 42 * MB, 'the next that wrote there, also when it is idle since');
});

test('T6 a session whose temp path is too long for a folder of its own: its temp is unknown, its share of /tmp is counted', { skip }, async (t) => {
  const temp = path.join(folder('t'), 'x'.repeat(50)), x = of(t, { walk: true, temp }), id = x.session('kit-1-a'), h = await hand(t); x.has(id, h);
  assert.equal(B.tempFolder(temp, id), null); fill(path.join(temp, 'dt', id, 'f'), 5);
  await h.tell('write', path.join(x.tmp, 'g'), 20);
  for (let n = 0; n < 4; n++) { x.clock.t += 900000; x.look(); for (const w of x.walks) await w.give({ bytes: 20 * MB }); }
  const o = x.look().get(id); assert.equal(o.temp, undefined); assert.ok(o.tmp >= 20 * MB);
  assert.deepEqual([...new Set(x.walks.flatMap((w) => w.paths))], [path.join(x.tmp, 'g')]);
});

test('T7 what is known of a session is let go a minute after it ended', { skip }, async (t) => {
  const was = T().FILES; boundsFile.boundsTemp.FILES = 1; t.after(() => { boundsFile.boundsTemp.FILES = was; });
  const x = of(t, { walk: true }), [a, b] = ['kit-1-a', 'kit-2-b'].map(x.session), h = await hand(t), g = await hand(t); x.has(a, h); x.has(b, g);
  await h.tell('write', path.join(x.own(a), 'f'), 20); near(x.look().get(a).temp, 20 * MB, 'the one file that is followed'); await x.walks[0].give({ bytes: 20 * MB });
  const s = x.sessions.get(a); x.sessions.delete(a); x.gone(h); x.look(); x.clock.t = 60001; x.look();
  await g.tell('write', path.join(x.own(b), 'f'), 20); near(x.look().get(b).temp, 20 * MB, 'there is room for another\'s');
  x.sessions.set(a, s); assert.equal(x.look().get(a).temp, undefined, 'one of its name begins anew');
});

test('B1 the box\'s boot cleanup leaves the sessions\' folders where the hub ran within the last day', { skip }, async (t) => {
  const line = /^find "\$HOME\/tmp" .*$/m.exec(fs.readFileSync(path.join(kit, '..', '..', 'cloud', 'Dockerfile'), 'utf8'))?.[0]; assert.ok(line, 'the Dockerfile\'s own line');
  const home = folder('h'), tmp = path.join(home, 'tmp'), dt = path.join(tmp, 'dt'), DAY = 86400000;
  const age = (d, ms) => { const at = new Date(Date.now() - ms); fs.utimesSync(d, at, at); };
  fs.mkdirSync(path.join(dt, 'aaaaaaaa'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'other')); fs.writeFileSync(path.join(dt, 'aaaaaaaa', 'work'), 'x');
  for (const d of [path.join(dt, 'aaaaaaaa'), dt, path.join(tmp, 'other')]) age(d, 10 * DAY);
  const x = of(t, { temp: tmp, walk: true });
  x.look(); await until(() => Date.now() - fs.statSync(dt).mtimeMs < DAY, 'the hub keeps it new', 5000);
  // again within the hour's end and no sooner
  age(dt, 10 * DAY); x.clock.t += 3599000; x.look(); await wait(100); assert.ok(Date.now() - fs.statSync(dt).mtimeMs > DAY);
  x.clock.t += 1000; x.look(); await until(() => Date.now() - fs.statSync(dt).mtimeMs < DAY, 'an hour later', 5000);
  // the hub's last hour was a day ago
  age(dt, DAY + 3600000);
  const r = spawnSync('sh', ['-c', line], { env: { PATH: process.env.PATH, HOME: home }, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  assert.equal(text(path.join(dt, 'aaaaaaaa', 'work')), 'x'); assert.equal(fs.existsSync(path.join(tmp, 'other')), false, 'the line does clean up');
  assert.deepEqual(x.said, []);
  // one that can't be set is said, with no path
  const lutimes = fs.promises.lutimes; t.after(() => { fs.promises.lutimes = lutimes; }); fs.promises.lutimes = async () => { throw Object.assign(new Error(`EPERM: ${dt}`), { code: 'EPERM' }); };
  x.clock.t += 3600000; x.look(); await wait(20); assert.deepEqual(x.said, ['the watch: the temp folder\'s time could not be set: EPERM']);
});

test('N1 what is not known to be a job is not signalled: a session far over both bounds runs on and has no line but its peak, and the code can signal nothing', { skip }, async (t) => {
  const W = boundsFile.boundsWatch, code = [...Object.values(T()), ...Object.values(W)].filter((v) => typeof v === 'function' || (typeof v === 'string' && v.includes('\n'))).map(String).join('\n');
  assert.ok(code.includes('opendirSync') && code.includes('realpathSync'));
  assert.doesNotMatch(code, /\bkill|SIG[A-Z]{3}|\bspawn|\bfork\b|\bexec(File|Sync)|process\[|unlink\(p|\brm(Sync|dir)?\(/);
  const temp = folder('t'), tmp = folder('m'), dir = folder('d'), root = folder('p'), id = B.id('worker', root, 'kit-1-a'), own = B.tempFolder(temp, id), h = await hand(t);
  fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(dir, 'bounds.json'), JSON.stringify({ v: 1, temp: MB, tmp: MB }));
  await h.tell('write', path.join(own, 'a'), 20); await h.tell('write', path.join(tmp, 'b'), 20);
  let n = Date.parse('2026-12-31T10:00:00Z');
  const w = W.start(() => {}, async () => [{ root, name: 'p' }], { dir, now: () => (n += 1000), every: 20, temp, tmp, tell: { add() {}, once() {}, look: async () => {} }, read: async () => [{ pid: h.pid, ppid: 1, sid: 1, start: h.start, words: ['node'], env: { HOME: root, ROLE: 'worker', TICKET: 'kit-1-a' }, cwd: '/', memory: 1 }] });
  t.after(() => w.stop());
  await until(() => { const l = text(path.join(dir, 'bounds-look.json')); return l && JSON.parse(l).sessions[0]?.share >= 20; }, 'far over'); await wait(300);
  await h.tell('write', path.join(own, 'a'), 1);
  assert.deepEqual(B.read(text(path.join(dir, 'bounds.jsonl'))).lines.filter((l) => l.type === 'stop'), []);
  assert.deepEqual([fs.existsSync(path.join(own, 'a')), fs.existsSync(path.join(tmp, 'b'))], [true, true]);
});
