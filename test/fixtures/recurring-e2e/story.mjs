// kit-167: the throwaway project test/recurring-e2e.test.mjs tells its story in, and the few things the
// story needs that no kit command does for a test: a clock (the kit has none to set, so the log is moved
// back in time instead), the log read as lines, and the jobs it registers.
// The project is test/fixtures/recurring-registry/shared.mjs's: a monoFixture with a bare origin and
// forge "git", every step a real kit command (the owner's with no role, the supervisor's with
// DEVTEAM_ROLE=supervisor).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { json, write } from '../../lib/kit.mjs';
import { SUP, QID, setup } from '../recurring-registry/shared.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

export const HOUR = 3600000;
export const DAY = 86400000;
const LOG = 'docs/devteam/run/log';
export const PROJ = 'docs/devteam/project';
const OWNER = {};
const iso = (ms) => new Date(ms).toISOString();

// The jobs the story registers (RECURRING_ENTRY_SHAPE@1). The check passes while the file its
// environment names exists: the test makes it fail or pass by removing or writing that file, and the
// check itself (an unseeded checkout of main, run by the kit) is untouched.
export const CHECK = { kind: 'check', title: 'CI on main', what: 'the build on main stays green', every: '1h', run: 'test -f "$RECUR_E2E_PASS"' };
export const WORKER_CHORE = { kind: 'chore', title: 'Bump the pins', what: 'the pinned tools are current', every: '1w', by: 'worker', component: 'ops', touches: ['ops/**'], done_when: ['the pins in ops/ are current'], prompt: 'Bump the pins in ops/.' };
export const SUP_CHORE = { kind: 'chore', title: 'Tidy branches', what: 'merged branches are gone', every: '1w', by: 'supervisor', prompt: 'Delete merged branches.\nSay what you removed.' };
// a job a recurring signal suggests (kit-165's helpers draw it the same way)
export const DISK = { kind: 'check', title: 'The disk has room', what: 'the box disk stays under 90 percent', every: '6h', run: 'make check-disk' };

// Every kit call the story makes is a process of its own with a time limit, unlike the shared warm
// runner (test/lib/cli.mjs runNode), which waits for its answer without one: a stuck command fails its
// step inside the file's timeout rather than holding the file until CI's watchdog (final-1 F2). The
// environment is runNode's: the fixture's, with no machine to read.
const KIT_LIMIT = 60000;
const NOWHERE = path.join(os.tmpdir(), 'dt-no-such-machine');

export function story() {
  const T = setup('e2e');
  const pass = path.join(T.base, 'check-passes');
  // the supervisor's environment, with the check's file named in it (wait, and the runner it starts, inherit it)
  const SUPE = { ...SUP, RECUR_E2E_PASS: pass };
  const kit = (args, role) => {
    const r = spawnSync(process.execPath, [path.join(T.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: T.old, env: { DEVTEAM_CGROUP: NOWHERE, DEVTEAM_MEMINFO: NOWHERE, ...T.env(role) }, encoding: 'utf8', timeout: KIT_LIMIT, killSignal: 'SIGKILL' });
    if (r.error) assert.fail(`devteam.mjs ${args.join(' ')}: ${r.error.code ?? r.error.message} (limit ${KIT_LIMIT / 1000} s)`);
    const out = r.stdout.trim();
    const err = r.stderr.trim();
    return { status: r.status, out, err, text: `${out}\n${err}` };
  };
  const sup = (args) => kit(args, SUPE);
  const supOk = (args) => { const r = sup(args); assert.equal(r.status, 0, `${args.join(' ')}: ${r.text}`); return r.out; };
  const owner = (args) => kit(args, OWNER);
  const ownerOk = (args) => { const r = owner(args); assert.equal(r.status, 0, `${args.join(' ')}: ${r.text}`); return r.out; };
  const qidOf = (r) => (QID.exec(r.out) ?? [null])[0];
  const setPass = (on) => { if (on) write(pass, 'yes\n'); else fs.rmSync(pass, { force: true }); };

  const logDir = path.join(T.old, LOG);
  const files = () => (fs.existsSync(logDir) ? fs.readdirSync(logDir) : []).filter((f) => f.endsWith('.jsonl'));
  const lines = () => files().flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
  const observations = (kind, name) => lines().filter((l) => l.type === 'observation' && l.kind === kind && l.subject === `recurring:${name}`).sort((a, b) => a.at.localeCompare(b.at));
  const runs = (name) => observations('recurring-run', name);
  const metrics = () => json(supOk(['metrics', '--json'])).findings;
  const finding = (kind, name) => metrics().filter((f) => f.kind === kind && f.subject === `recurring:${name}`);
  const data = () => json(supOk(['dashboard-data']));
  const peek = (name) => json(supOk(['peek', 'recurring', name, '--json']));
  const list = () => json(supOk(['recurring', 'list', '--json']));

  // The clock: every log line's time (and a run's slot) moved back by ms, as if all of it had happened
  // that much earlier. A dated writer file (supervisor-YYYY-MM.jsonl, owner-…) is written again by the
  // month of each moved line, in order, so a move across a month's start leaves every line in its
  // month's file. Main's commits keep their times: a job's landing is read from its merge-chore act in
  // the log (recurringRunDue.landings), which moves with the rest.
  const age = (ms) => {
    const out = new Map();
    for (const f of files()) {
      const m = /^([a-z][a-z0-9-]*)-(\d{4}-\d{2})\.jsonl$/.exec(f);
      const moved = cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => {
        const o = JSON.parse(l);
        if (typeof o.at === 'string') o.at = iso(Date.parse(o.at) - ms);
        if (o.run && typeof o.run.slot === 'string') o.run.slot = iso(Date.parse(o.run.slot) - ms);
        return o;
      });
      fs.rmSync(path.join(logDir, f));
      for (const o of moved) {
        const name = m && ['supervisor', 'owner'].includes(m[1]) ? `${m[1]}-${o.at.slice(0, 7)}.jsonl` : f;
        if (!out.has(name)) out.set(name, []);
        out.get(name).push(o);
      }
    }
    // each file in time order: lines moved into an earlier month's file land among that file's own
    for (const [f, os] of out) fs.writeFileSync(path.join(logDir, f), `${os.sort((x, y) => x.at.localeCompare(y.at)).map((o) => JSON.stringify(o)).join('\n')}\n`);
    fs.rmSync(path.join(T.old, 'docs/devteam/run/cache'), { recursive: true, force: true });
  };

  // An owner-answered job change, landed the way the supervisor lands one: chore start recurring,
  // recurring apply, chore pr, merge --chore recurring --approved. Returns the qid.
  const register = (change, words = 'Yes') => {
    const r = sup(['ask', '--class', 'recurring-edit', '--question', 'Should I add these jobs?', '--recommendation', 'Yes', '--change', JSON.stringify({ recurring: change })]);
    assert.equal(r.status, 0, r.text);
    const q = qidOf(r);
    ownerOk(['answer', q, words]);
    return q;
  };
  const g = T.g;
  const removeChoreWorktree = (slug) => {
    const wt = path.join(T.old, '.worktrees', `chore-${slug}`);
    if (fs.existsSync(wt)) g(['worktree', 'remove', '--force', wt]);
    try { g(['branch', '-D', `chore-${slug}`]); } catch {}
  };

  return { T, pass, SUPE, sup, supOk, owner, ownerOk, qidOf, setPass, lines, observations, runs, metrics, finding, data, peek, list, age, register, removeChoreWorktree, g };
}

// ===== The dashboard on the story's project, in headless Chrome =====
// No data is injected: /api/data and /api/peek are the project's own (dashboard-data, peek recurring).

const AT_REST = "getComputedStyle(document.getElementById('drawer')).transform === 'none'";
const sectOf = (head) => `[...document.querySelectorAll('#drawer-body > .card.psect')].find((c) => { const h = c.querySelector(':scope > .card-head')?.cloneNode(true); for (const a of h?.querySelectorAll('a') ?? []) a.remove(); return h?.textContent.trim() === ${JSON.stringify(head)}; })`;
export const PEEK = {
  sect: sectOf,
  heads: "[...document.querySelectorAll('#drawer-body > .card.psect')].map((c) => { const h = c.querySelector(':scope > .card-head')?.cloneNode(true); for (const a of h?.querySelectorAll('a') ?? []) a.remove(); return h?.textContent.trim(); })",
};
export const PAGE = {
  on: "!!document.querySelector('main.page > section#jobs[data-page=\"jobs\"].on')",
  card: (jp) => `document.querySelector('#jobs .card[data-jp="${jp}"]')`,
};
// a table's data rows, each its cells' text
export const rows = (el) => `[...(${el})?.querySelectorAll('table.db-t tbody tr[data-row]') ?? []].map((tr) => [...tr.cells].map((td) => td.textContent.trim()))`;
export const upkeepReady = `DRAWER.kind === 'goal' && !document.getElementById('drawer').hidden && ${AT_REST} && !!${sectOf('Jobs')}`;
export const jobReady = (name) => `DRAWER.kind === 'recurring' && DRAWER.id === ${JSON.stringify(name)} && !document.getElementById('drawer').hidden && ${AT_REST} && !!${sectOf('Recent runs')} && !${sectOf('Recent runs')}.querySelector('.loading')`;

// The dashboard on the project and a Chrome page on it: { p, soon, go }; later(fn) registers teardown.
export async function openDashboard(S, later, { dashboardOnFreePort, openChrome, PORTS }) {
  const { T } = S;
  const home = path.join(T.base, 'dash-home');
  fs.mkdirSync(home, { recursive: true });
  const env = { ...T.env({}), HOME: home, DEVTEAM_HUB_PORT: String(PORTS + 74), DEVTEAM_PORT_BASE: String(PORTS + 75) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const { dash, port } = await dashboardOnFreePort(T.old, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  // the page's CDN stylesheets block its own script until they answer: a slow CDN is not what is tested (kit-855)
  await p.send('Network.enable');
  await p.send('Network.setBlockedURLs', { urls: ['https://fonts.googleapis.com/*', 'https://cdn.jsdelivr.net/npm/lucide-static*'] });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  // every page error
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "(() => { window.__errors = []; window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error || e))); window.addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason && e.reason.message || e.reason))); })();" });
  const soon = async (expr, what, ms = 60000) => {
    const end = Date.now() + ms;
    for (;;) {
      let v, err = null;
      try { v = await p.ev(expr); } catch (e) { err = e; }
      if (v) return v;
      if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const go = async (hash) => {
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'about:blank');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await soon("!document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA", 'the page with its data');
  };
  return { p, soon, go };
}
