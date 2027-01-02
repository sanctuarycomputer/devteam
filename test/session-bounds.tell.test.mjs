// Telling (kit-2207, boundsTell in lib/hub/bounds.mjs): a stopped job's supervisor gets one line in its pane, kept until it is
// delivered.
//   T1          a real stop, machine tell and a real pane
//   T2 and on   when it is tried, by which hub, what is one line, and what is told once
// Port: +2, named and not listened on: the registry that machine tell reads is that port's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PORTS, hasTmux, write } from './lib/kit.mjs';
import { agent, baseEnv, box, home, prompt, repo, shown, tmp } from './lib/machine-fixture.mjs';
import * as boundsFile from '../docs/devteam/scripts/lib/hub/bounds.mjs';
import { FEW, bed, until } from './fixtures/session-bounds/case-processes.mjs';

const T = () => { assert.ok(boundsFile.boundsTell, 'lib/hub/bounds.mjs has no boundsTell'); return boundsFile.boundsTell; };
const HOUR = 3600000, MIN = 60000;
const A = { root: '/p/alpha', name: 'alpha' }, Z = { root: '/p/beta', name: 'beta' };
let n = 0;
// one hub's teller with a clock of the test's and a pane that takes a line only while open() says so
const teller = (file, { open = () => true, clock = { t: 0 } } = {}) => { const got = [], tries = [], said = []; const w = T().start((m) => said.push(m), { file, clock: () => clock.t, send: async (root, text) => { tries.push(root); if (!open(root)) return false; got.push([root, text]); return true; } }); return { ...w, got, tries, said, clock }; };
const fileOf = () => path.join(tmp, `tell-${++n}`, 'bounds-tell.json');
const stop = (k) => T().text({ session: '0a1b2c3d', kind: 'worker', name: `kit-${k}-a` }, { over: 'processes', used: 612, bound: 600 }, 611, { count: k, of: 3 });

test('T1 the supervisor\'s pane gets one line with the session, the count, the bound and the stop\'s number', { skip: !hasTmux || !fs.existsSync('/proc/self/stat') ? 'needs tmux and /proc' : false }, async (t) => {
  T();
  const had = { ...process.env }; t.after(() => { process.env = had; });
  const r = repo('tellable');
  write(path.join(home, '.devteam', `repos-${PORTS + 2}`, 'r.json'), JSON.stringify({ root: r, at: new Date().toISOString() }));
  const sup = agent({ screens: [box(prompt)], cwd: r, window: 'sup-tellable' }); t.after(() => sup.kill()); await shown(sup.pane, 'status');
  // the hub as a worker's session started it, in the supervisor's own pane: none of that may count
  Object.assign(process.env, baseEnv, { DEVTEAM_HUB_PORT: String(PORTS + 2), DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'kit-9-z', DEVTEAM_HOME: '/nowhere', TMUX_PANE: sup.pane, DEVTEAM_TEST: '1', DEVTEAM_TEST_BOUNDS_ROOT: String(process.pid) });
  const b = await bed(); t.after(b.end);
  fs.mkdirSync(path.join(r, 'docs', 'devteam', 'run', 'agent', 'pids'), { recursive: true }); b.roots.push({ root: r, name: 'tellable' });
  const a = await b.session(r, 'kit-1-a'); await a.start('job', FEW(40));
  const w = b.watch({ bounds: { processes: 30 }, tell: undefined });
  await until(() => sup.keys().includes('\r'), 'the line and its Enter', 30000);
  const [l] = w.lines();
  assert.equal(sup.keys(), `From the operator (information, not an owner answer; record nothing as the owner's from this): The machine's hub: stopped a job of worker kit-1-a: ${l.used} processes, bound 30 (${l.processes} ended). Its files are untouched. Stop 1 of 3 in 6 hours.\r`);
  await until(() => JSON.parse(fs.readFileSync(path.join(w.machine, 'bounds-tell.json'), 'utf8')).waiting.length === 0, 'it is off the list', 30000);
  // the watch sees the whole machine: a session of none of these projects may be over this small bound too
  assert.deepEqual(w.said.filter((x) => !/nothing was stopped/.test(x) || x.includes('kit-1-a')), []);
});

test('T2 what isn\'t delivered is tried again each minute until it is, also by the next hub, and then no more', async () => {
  const file = fileOf(), clock = { t: 0 }; let up = false;
  const one = teller(file, { clock, open: () => up }); one.add(A.root, stop(1));
  await one.look([A]); await one.look([A]); assert.equal(one.tries.length, 1, 'at once, and not at the next look');
  clock.t = MIN - 1; await one.look([A]); assert.equal(one.tries.length, 1); clock.t = MIN; await one.look([A]); assert.equal(one.tries.length, 2);
  // killed: the next hub has a clock of its own
  const two = teller(file, { open: () => up }); await two.look([A]); assert.equal(two.tries.length, 1); assert.deepEqual(two.got, []);
  up = true; two.clock.t = MIN; await two.look([A]);
  assert.deepEqual(two.got, [[A.root, `The machine's hub: ${stop(1)}`]]);
  two.clock.t = 3 * MIN; await two.look([A]); assert.equal(two.tries.length, 2, 'told once');
  const three = teller(file); await three.look([A]); assert.deepEqual(three.tries, []);
});

test('T3 several that wait are one line, as many as fit; the rest are the next minute\'s', async () => {
  const w = teller(fileOf()); let up = false; const v = teller(fileOf(), { open: () => up });
  v.add(A.root, stop(1)); await v.look([A]); v.add(A.root, stop(2)); v.add(A.root, stop(3)); up = true; v.clock.t = MIN; await v.look([A]);
  assert.deepEqual(v.got, [[A.root, `The machine's hub: ${stop(1)} ${stop(2)} ${stop(3)}`]]);
  for (let i = 1; i <= 25; i++) w.add(A.root, stop(i));
  await w.look([A]); assert.equal(w.got.length, 1); const first = w.got[0][1]; assert.ok(Buffer.byteLength(first) <= 2000 && first.length > 1700, String(first.length)); assert.ok(first.endsWith('in 6 hours.'));
  for (let i = 1; i < 4; i++) { w.clock.t += MIN; await w.look([A]); }
  assert.equal(w.got.map((x) => x[1].replace("The machine's hub: ", '')).join(' '), Array.from({ length: 25 }, (_, i) => stop(i + 1)).join(' '), 'each once, in order');
});

test('T4 a session that is over and not stopped is told of once, by the next hub too, and again only after an hour without', async () => {
  const file = fileOf(), w = teller(file), say = (x) => x.once(A.root, '0a1b2c3d memory', T().text({ session: '0a1b2c3d', kind: 'owner', name: 't-1' }, { over: 'memory', used: 20 * 2 ** 30, bound: 16 * 2 ** 30, why: 'kind' }));
  for (let i = 0; i < 100; i++) { say(w); await w.look([A]); w.clock.t += 10 * MIN; }
  assert.deepEqual(w.got.map((x) => x[1]), ["The machine's hub: owner t-1 is over its bound and nothing was stopped: 20 GB of memory, bound 16 GB. A session of this kind is only reported."]);
  const v = teller(file); say(v); await v.look([A]); assert.deepEqual(v.got, []);
  v.clock.t = HOUR - 1; await v.look([A]); say(v); v.clock.t += HOUR; await v.look([A]); say(v); v.clock.t += MIN; await v.look([A]); assert.equal(v.got.length, 1);
});

test('T5 one project that can\'t be told holds up no other, and one that isn\'t known now is told when it is; no two tries at once', async () => {
  const w = teller(fileOf(), { open: (r) => r !== A.root }); w.add(A.root, stop(1)); w.add(Z.root, stop(2)); w.add('/p/gone/', stop(3));
  await w.look([A, Z]); assert.deepEqual(w.got.map((x) => x[0]), [Z.root]);
  w.clock.t = MIN; await w.look([A, Z, { root: '/p/gone', name: 'gone' }]); assert.deepEqual(w.got.map((x) => x[0]), [Z.root, '/p/gone']);
  let tries = 0, end = null; const s = T().start(() => {}, { file: fileOf(), clock: () => tries * 10 * MIN, send: () => { tries++; return new Promise((done) => { end = done; }); } });
  s.add(A.root, stop(1)); const first = s.look([A]); await s.look([A]); assert.equal(tries, 1); end(true); await first; await s.look([A]); assert.equal(tries, 1);
});

test('T7 200 wait at most, and the oldest go first', () => {
  const file = fileOf(), w = teller(file, { open: () => false }); for (let i = 1; i <= 203; i++) w.add(A.root, `${stop(1)} number ${i}`);
  const { waiting } = JSON.parse(fs.readFileSync(file, 'utf8')); assert.equal(waiting.length, 200); assert.match(waiting[0].text, / number 4$/); assert.match(waiting.at(-1).text, / number 203$/);
});

test('T6 a damaged list starts afresh, one that can\'t be written is said and still told, and no path is in it', async () => {
  for (const bad of ['', '{"v":1,"wai', 'null', '{"v":1,"waiting":[null,{"to":3}],"over":7}']) { const f = fileOf(); write(f, bad); const w = teller(f); w.add(A.root, stop(1)); await w.look([A]); assert.equal(w.got.length, 1, bad); }
  // what is whole in it is kept
  const h = fileOf(), had = teller(h, { open: () => false }); had.add(A.root, stop(1)); const o = JSON.parse(fs.readFileSync(h, 'utf8')); o.waiting.unshift(null, 7, { to: 3 }); write(h, JSON.stringify(o)); const again = teller(h); await again.look([A]); assert.equal(again.got.length, 1, 'the whole one');
  const f = fileOf(); write(path.dirname(f), 'a file'); const w = teller(f); w.add(A.root, stop(1)); await w.look([A]); assert.equal(w.got.length, 1); assert.match(w.said[0], /can't be written down: E/); assert.ok(!w.said[0].includes(tmp));
  const g = fileOf(), v = teller(g); v.add(A.root, stop(1)); assert.ok(!fs.readFileSync(g, 'utf8').includes('/p/')); assert.equal(fs.readFileSync(g, 'utf8').includes('kit-1-a'), true);
  // a session of no project has nobody to tell: the hub's log has it, once
  const u = teller(fileOf()); for (let i = 0; i < 3; i++) u.once(undefined, '0a1b2c3d memory', 'operator x is over'); assert.deepEqual(u.said, ['the watch: operator x is over']); await u.look([A]); assert.deepEqual(u.tries, []);
});
