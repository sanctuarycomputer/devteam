// Fast threads end to end (kit-107; stories FT-S1 to FT-S6): every story of the feature through the
// kit's own commands, with a stub agent (test/fixtures/fast-threads/stub-agent.mjs) as the owner's
// responder_command, started by `devteam.mjs responder` on the fixture's private tmux server, and the
// same stub as a live worker in a ticket's window. The owner's turns go through the kit's routing and
// typing; the stub answers what is typed into its pane with the kit's own thread reply and send …
// --kind handoff, as the responder (or the worker); the supervisor's wait, messages, metrics, thread
// ask, answer and correct see the result. A clock shim (test/fixtures/fast-threads/clock.mjs, loaded
// into every node process the test starts) moves "now" forward past the kit's thresholds (3 minutes
// for responder-overdue) without waiting them out; the machine's clock never moves.
// kit-1208: the one test is split into parts (test/fast-threads-e2e[.<part>].test.mjs), each with a
// fixture of its own. This module holds what they share: the clock (set on import, so before any
// fixture and its tmux server start), the helpers (start), E0, and the history a measure needs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SUP, NO_TMUX, sleep, fixture } from './responder-routing.mjs';
import { cliRead } from './cli-source.mjs';

export { SUP, NO_TMUX, sleep };

export const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'fast-threads');
export const STUB = path.join(FIX, 'stub-agent.mjs');
export const MEASURE = path.join(FIX, 'measure.sh');
// The clock, set before the fixture (and its tmux server) starts, so every node process it starts
// inherits it: the kit's commands, the responder's shell and the stub, and the stub's own commands
const CLOCK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-clock-'));
const CLOCK = path.join(CLOCK_DIR, 'offset');
fs.writeFileSync(CLOCK, '0\n');
process.env.DT_CLOCK_FILE = CLOCK;
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --import=${pathToFileURL(path.join(FIX, 'clock.mjs')).href}`.trim();
process.on('exit', () => fs.rmSync(CLOCK_DIR, { recursive: true, force: true }));

export const MIN = 60000;
export const offset = () => Number(cliRead(fs.readFileSync, fs, CLOCK, 'utf8')) || 0;
// "now" as the kit reads it
export const kitNow = () => Date.now() + offset();
// the kit's clock moved forward by ms; the shim reads the file again within 200 ms
export const ahead = (ms) => { fs.writeFileSync(CLOCK, `${offset() + ms}\n`); sleep(400); };
export const TICKET = 'web-07-checkout-copy';

// A part's fixture and helpers, on its top-level test t; name names the fixture
export function start(t, name) {
  const F = fixture(name);
  t.after(() => F.done());
  // probes only: FT_ONLY=<regex> runs E0 and the cases it matches
  const only = process.env.FT_ONLY ? new RegExp(process.env.FT_ONLY) : null;
  const it = (name, opts, fn) => (fn ? t.test(name, only && !/^E0 /.test(name) && !only.test(name) ? { ...opts, skip: 'FT_ONLY' } : opts, fn) : it(name, {}, opts));
  const run = path.join(F.old, 'docs/devteam/run');
  const supPane = () => F.tmux(['capture-pane', '-p', '-t', F.P.target]).stdout ?? '';
  const stubLog = (name = 'responder') => { try { return cliRead(fs.readFileSync, fs, path.join(run, `stub-${name}.log`), 'utf8'); } catch { return ''; } };
  // a line typed into the stub's pane, as the test steers it ("stub: …"), and read by it
  const steer = (words, target = F.target, name = 'responder') => {
    const before = stubLog(name).length;
    assert.equal(F.tmux(['send-keys', '-t', target, '-l', `stub: ${words}`]).status, 0);
    assert.equal(F.tmux(['send-keys', '-t', target, 'Enter']).status, 0);
    for (let i = 0; i < 100 && !stubLog(name).slice(before).includes(`read stub: ${words}`); i++) sleep(100);
    assert.ok(stubLog(name).slice(before).includes(`read stub: ${words}`), `the stub read "stub: ${words}":\n${stubLog(name).slice(before)}`);
    return () => stubLog(name).slice(before);
  };
  // the first turn after the owner's turn U in thread T by writer (responder by default), waited for up to ms
  const replyTo = (T, U, ms, writer = 'responder') => {
    const end = Date.now() + ms;
    for (;;) {
      const ts = F.show(T).turns;
      const at = ts.find((u) => u.id === U)?.at;
      const r = at && ts.find((u) => u.writer === writer && u.at > at);
      if (r || Date.now() > end) return r ? { ...r, ms: Date.parse(r.at) - Date.parse(at) } : null;
      sleep(100);
    }
  };
  const answered = (T, words) => {
    const s = F.say(T, words);
    const r = replyTo(T, s.U, 45000);
    assert.ok(r, `the stub replied to ${s.U} (${words}); stub log:\n${stubLog()}`);
    return { ...s, reply: r };
  };
  const opened = (title, subject) => {
    const n = F.thread(title, subject);
    const r = replyTo(n.T, n.U, 20000);
    assert.ok(r, `the stub replied to ${n.T}'s first turn; stub log:\n${stubLog()}`);
    return n;
  };
  const sup = (args) => F.run(args, SUP);
  const routed = (U) => F.turn(U).routed_to;
  const owedToSup = (T) => F.run(['thread', 'list', '--waiting'], SUP).out.split('\n').filter((l) => l.includes(T));
  const queue = () => JSON.parse(F.run(['thread', 'list', '--waiting', '--responder', '--json'], { DEVTEAM_ROLE: 'responder' }).out || '[]');
  const measure = () => { const r = spawnSync('sh', [MEASURE], { cwd: F.old, env: F.env(), encoding: 'utf8', timeout: 60000 }); return { status: r.status, lines: r.stdout.trim().split('\n'), err: r.stderr }; };
  // a supervisor's answer to whatever it owes in T, so no case leaves a turn waiting on it
  const settle = (T) => { const r = sup(['thread', 'reply', T, '--', 'Done here.']); assert.equal(r.status, 0, r.err); };
  // a running wait (cycle 1 s, with its trace); started once its loop has looked twice
  const waiting = async () => {
    // a tick first deals with the owner's lines: with the clock moved on, one left unread for over
    // 10 minutes would wake wait by itself (owner-unread)
    const refs = JSON.parse(F.sup(['unread', '--json'])).unread.map((l) => l.ref);
    if (refs.length) F.sup(['unread', 'ack', ...refs]);
    fs.writeFileSync(path.join(run, 'wait-since'), `${kitNow()}\n`);
    const trace = path.join(F.base, `wait-trace-${Date.now()}.jsonl`);
    const looks = () => { try { return cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).length; } catch { return 0; } };
    const w = { out: '' };
    const c = spawn(process.execPath, [F.DT, 'wait', '--minutes', '30'], { cwd: F.old, detached: true, env: F.env(F.withSup({ ...SUP, DEVTEAM_TEST_WAIT_CYCLE_MS: '1000', DEVTEAM_TEST_WAIT_TRACE: trace })) });
    c.stdout.on('data', (d) => { w.out += d; });
    w.exited = new Promise((resolve) => c.on('exit', () => resolve(true)));
    w.stop = () => { try { process.kill(-c.pid, 'SIGKILL'); } catch {} };
    for (let i = 0; i < 300 && looks() < 2 && c.exitCode === null; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    const up = looks() >= 2 && c.exitCode === null;
    if (!up) w.stop();
    assert.ok(up, `wait is in its loop (${looks()} looks): ${w.out}`);
    // woken within ms of real time, or false; its timer is cleared, or it would hold the file open after the last case
    w.woke = (ms) => new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), ms);
      w.exited.then(() => { clearTimeout(timer); resolve(true); });
    });
    return w;
  };
  return { F, it, run, supPane, stubLog, steer, replyTo, answered, opened, sup, routed, owedToSup, queue, measure, settle, waiting };
}

// E0, which every part runs first: the stub is up as the owner's responder_command and the clock moves
export const E0 = ({ F, it, stubLog }) => it('E0 the stub is the owner\'s responder_command, on a private tmux, and the kit reads the test\'s clock', () => {
  const e = F.env();
  assert.ok(/[\\/]dt-tmux-[^\\/]+$/.test(e.TMUX_TMPDIR ?? '') && !('TMUX' in e) && !('TMUX_PANE' in e), `a private TMUX_TMPDIR (${e.TMUX_TMPDIR}) and no TMUX (${e.TMUX})`);
  const sf = path.join(F.old, 'docs/devteam/project/settings.md');
  const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const block = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
  // stale_after_minutes stretched: the fixture's hand-written lines start an hour back and no
  // worker or planner runs, so fleet-idle (high past twice the threshold) would wake every wait
  // these cases start; an idle fleet is fleet-idle.test.mjs's
  fs.writeFileSync(sf, text.replace(block[1], JSON.stringify({ ...JSON.parse(block[1]), responder_command: `${process.execPath} ${STUB}`, stale_after_minutes: 600 }, null, 2)));
  F.g(['commit', '-qam', 'settings: responder_command'], F.old);
  F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
  assert.equal(F.tmux(['new-session', '-d', '-x', '220', '-y', '50', '-s', F.session, '-n', 'hold', `${process.execPath} -e "setInterval(()=>{},1000)"`]).status, 0);
  const r = F.run(['responder'], SUP);
  assert.equal(r.status, 0, r.err || r.out);
  for (let i = 0; i < 300 && !F.capture().includes('stub responder up'); i++) sleep(100);
  assert.ok(F.capture().includes('stub responder up'), `the stub is up in the responder's window:\n${F.capture()}`);
  assert.match(stubLog(), /up in .*\.worktrees\/responder as responder /, 'it runs in the responder\'s worktree, as the responder');
  // the shim: a kit process started now reads the offset the test writes
  const probe = () => Number(spawnSync(process.execPath, ['-e', 'process.stdout.write(String(Date.now()))'], { env: F.env(), encoding: 'utf8' }).stdout);
  const off = offset();
  ahead(5000);
  const seen = probe() - Date.now();
  assert.ok(seen >= off + 4000 && seen <= off + 7000, `a node process the fixture starts is ${seen} ms ahead (want about ${off + 5000})`);
  // and reads a file's times by the same offset, so a lock it just made is new (the kit's locks
  // compare a file's mtime with Date.now())
  const age = Number(spawnSync(process.execPath, ['-e', "const fs = require('fs'); const f = process.argv[1]; fs.writeFileSync(f, 'x'); process.stdout.write(String(Date.now() - fs.statSync(f).mtimeMs))", path.join(F.base, 'clock-stat')], { env: F.env(), encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(age) < 2000, `a file it just wrote is ${age} ms old by its clock (want about 0)`);
  // and a time it stamps on a file (as the kit stamps a held lock: utimesSync with new Date()) reads back as that time
  const stamped = Number(spawnSync(process.execPath, ['-e', "const fs = require('fs'); const f = process.argv[1]; const t = new Date(); fs.utimesSync(f, t, t); process.stdout.write(String(fs.statSync(f).mtimeMs - t.getTime()))", path.join(F.base, 'clock-stat')], { env: F.env(), encoding: 'utf8' }).stdout);
  assert.ok(Math.abs(stamped) < 2000, `a time it stamped on a file reads ${stamped} ms off (want about 0)`);
});

// Setup, no assertion: the owner turns a measure needs, written by hand as the kit writes them, in a
// thread of their own and before anything the part does live. The thread's first owner turn, then the
// responder's first turn (so the opener is before it, and not counted), then n owner turns, each
// answered by the responder 500 ms later (so none is slow). measure.sh counts owner turns from the
// responder's first turn on and needs 20; at the base E3, E10 and E14 got them from the cases before them.
export function history(F, n) {
  const step = 1000;
  const from = (n + 2) * step;
  const T = F.hand('owner', { type: 'thread', title: 'Earlier questions' }, from + step);
  const turn = (ago, i) => F.hand('owner', { type: 'turn', thread: T, text: `an earlier question (${i})`, routed_to: 'responder', delivered: 'typed' }, ago);
  const reply = (ago, i) => F.hand('responder', { type: 'turn', thread: T, text: `an earlier answer (${i})` }, ago, 'responder.jsonl');
  turn(from, 0);
  reply(from - step / 2, 0);
  for (let i = 1; i <= n; i++) {
    turn(from - i * step, i);
    reply(from - i * step - step / 2, i);
  }
  return T;
}

// what lib/chrome.mjs's cleanup does, for a part that drives no Chrome (importing chrome.mjs would put
// it in the chrome group): fns run after the test, last first, and the first error is thrown
export function cleanup(t) {
  const fns = [];
  t.after(async () => {
    let first = null;
    for (const f of fns.reverse()) { try { await f(); } catch (e) { first ??= e; } }
    if (first) throw first;
  });
  return (f) => { fns.push(f); };
}
