// What every hub Overview test file shares (kit-226 split test/hub-overview.test.mjs): a test's cleanup. Nothing of Chrome.
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { kit } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// t.after runs hooks in the order they were added and skips the rest once one throws, so a folder's
// removal added before the dashboards writing into it ran first, could fail, and left them running:
// their pipes then held this file open until the job was cancelled. A test's cleanup goes through
// defer instead: the last step added runs first, every step runs, each within ms (a ref'd timer: an
// unref'd one lets Node 22 cancel the hook before it fires), and the first error is the one thrown.
export async function runSteps(steps, ms = 30000) {
  let first = null;
  for (const step of [...steps].reverse()) {
    let timer;
    const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`cleanup step did not settle in ${ms / 1000} s`)), ms); });
    try { await Promise.race([Promise.resolve().then(step), limit]); } catch (e) { first ??= e; } finally { clearTimeout(timer); }
  }
  return first;
}
// A step added while run() runs starts at once and run() waits for it; one added after starts at once
// too, and its error can only be told on stderr: the test has ended.
export function cleanup(ms = 30000) {
  const steps = [];
  const late = [];
  let state = 'open';
  return {
    add(fn) {
      if (state === 'open') return void steps.push(fn);
      const p = runSteps([fn], ms);
      if (state === 'running') late.push(p);
      else p.then((e) => { if (e) process.stderr.write(`cleanup after the test: ${e.message}\n`); });
    },
    async run() {
      state = 'running';
      let first = await runSteps(steps, ms);
      for (let i = 0; i < late.length; i++) { const e = await late[i]; first ??= e; }
      state = 'done';
      if (first) throw first;
    },
  };
}
// One cleanup per test, run by a single t.after. A test's first defer must come before its hooks
// start (a t.after added after that never runs): every test here calls it at its start.
export const cleanups = new WeakMap();
export function defer(t, fn) {
  let c = cleanups.get(t);
  if (!c) { c = cleanup(); cleanups.set(t, c); t.after(() => c.run()); }
  c.add(fn);
}

// ----- the box line: what the box's image is, and who serves its hub ------------------------------
// The Overview's one line on a box, built by a pure block of hub.html from /box.json's image and the
// latest /instances.json, run here as dashboard.test.mjs runs index.html's: no Chrome needed.
export const hubHtml = () => cliRead(fs.readFileSync, fs, path.join(kit, 'dashboard', 'hub.html'), 'utf8');

// ----- the Overview in Chrome, on hellos the test writes (kit-94) ---------------------------------
// A hub of the test's own: one server serves hub.html, an instances.json the test changes as it goes
// and, for a box, a box.json; and on each instance's port a stand-in dashboard that answers the
// hub's Run, Drain and Park asks (once per nonce, after a delay or with an error when told) and says
// what its address's hash is, each time it changes.
export function hello(name, port, over = {}) {
  const { pulse, ...rest } = over;
  return {
    devteam: 1, name, root: `/srv/${name}`, port, kit: 'v0.57.0', viewer: 1, inbox: 0, threads: { you: 0, waiting: 0, ready: 0 }, fleet: { mode: 'run', workers: 1 }, ...rest,
    pulse: pulse === null ? null : { state: 'moving', blocking: null, working: 1, last_activity: new Date().toISOString(), activity: Array(84).fill(0), activity_of: 'commits', attention: [], open_tickets: 2, done_tickets: 1, blocked_tickets: 0, goals_open: 1, goal: { title: `${name}'s goal`, done: 1, total: 3 }, ...(pulse || {}) },
  };
}
