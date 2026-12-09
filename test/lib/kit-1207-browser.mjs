// browser's family (kit-1207): the setup, hooks and helpers test/browser.test.mjs, test/browser.page.test.mjs
// and test/browser.verbs.test.mjs share, moved from the first unchanged, and J2's sweep. State that hooks set
// is exported live (export let), so the tests read it by its bare name. The CLI runs async, never through a
// blocking call: the fixture site and the test's own server live in this process and must keep answering Chrome.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { canDrive, chromePath } from './chrome.mjs';
import { monoFixture, dashboardOnFreePort, until, sessionOf } from './kit.mjs';
import { startSites } from './sites.mjs';
import { validate } from '../fixtures/browser/check.mjs';
import { cliRead } from './cli-source.mjs';

const skip = canDrive ? false : 'needs Chrome and Node 22+';
export let tmp;
const homes = [];
export const newHome = () => { const h = fs.mkdtempSync(path.join(tmp, 'home-')); homes.push(h); return h; };

// Every verb's stdout and stderr, for J2.
export const seen = [];
export let site, own, standIn;
const projects = [];

// A fixture project whose CLI runs as the supervisor with a throwaway HOME (monoFixture sets none).
export function project(name, home) {
  const F = monoFixture(name);
  const env = { ...F.env({ DEVTEAM_ROLE: 'supervisor' }), HOME: home, DEVTEAM_TEST: '1', DEVTEAM_TEST_BROWSER_ALLOW: `${site.port},${own.port}` };
  const P = { ...F, name, home, env, key: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${crypto.createHash('sha1').update(fs.realpathSync(F.old)).digest('hex').slice(0, 12)}` };
  P.profile = path.join(home, '.devteam', 'browser', P.key);
  P.state = path.join(F.old, 'docs', 'devteam', 'run', 'browser', 'state.json');
  projects.push(P);
  return P;
}

// Resolves once process pid is idle: its main thread asleep and its CPU time unchanged for 300 ms
// (a client waiting on stdin), or after 20 s, or once it is gone.
async function idle(pid) {
  const sample = () => {
    let st; try { st = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); } catch { return null; }
    const f = st.slice(st.lastIndexOf(')') + 2).split(' '); // state, ppid, …; utime and stime are 11 and 12
    return f[0] === 'Z' ? null : { state: f[0], cpu: Number(f[11]) + Number(f[12]) };
  };
  let last = null, still = 0;
  for (const end = Date.now() + 20000; Date.now() < end;) {
    const s = sample();
    if (!s) return;
    still = s.state === 'S' && last && s.cpu === last.cpu ? still + 1 : 0;
    if (still >= 6) return;
    last = s;
    await new Promise((r) => setTimeout(r, 50));
  }
}
// browser <args> on project P: { status, out, err }. cwd defaults to the project's checkout. input,
// when given, is written to stdin. A list is written chunk by chunk, each once the client has gone
// idle on the one before and 200 ms more, so each arrives as a read of its own. stdin is then ended
// unless keepOpen (then it ends when the child closes); a client that exits before reading it all
// must not crash this process (EPIPE). command: another devteam.mjs command than browser.
export function cli(P, args, extraEnv = {}, cwd = P.old, { input, keepOpen, command = 'browser' } = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...P.env, ...extraEnv };
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
    const child = spawn(process.execPath, [path.join(P.old, 'docs/devteam/scripts/devteam.mjs'), command, ...args], { cwd, env, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      (async () => {
        for (const [i, chunk] of (Array.isArray(input) ? input : [input]).entries()) {
          if (i) { await idle(child.pid); await new Promise((r) => setTimeout(r, 200)); }
          if (child.stdin.destroyed) return;
          child.stdin.write(chunk);
        }
        if (!keepOpen) child.stdin.end();
      })();
    }
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 90000);
    child.on('error', reject);
    child.on('close', (status) => { clearTimeout(timer); if (keepOpen) child.stdin?.end(); seen.push(out, err); resolve({ status, out: out.trim(), err: err.trim() }); });
  });
}

// The test's own pages, for what the fixture site lacks (A4, A6, B7, C3). It counts every request
// and records each scroll position a page reports.
function startOwn() {
  const rec = { requests: 0, scrolled: [], typed: [] };
  const html = (body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8">${head}<title>Own</title></head><body>${body}</body></html>`;
  const box = (top) => `position:absolute;left:20px;top:${top}px;width:300px;height:40px;font-size:32px;border:0;padding:0;margin:0;background:#fff;outline:none`;
  const pages = {
    '/tall': html('<div style="height:5000px">Tall</div><script>addEventListener("scroll", () => fetch("/scrolled?y=" + Math.round(scrollY)));</script>'),
    '/tabs': html('<a href="/second" target="_blank">Second</a>'),
    '/second': html('<h1>Second</h1>'),
    '/fields': html(`<input type="password" aria-label="Secret" style="${box(20)}"><input type="text" aria-label="Plain" style="${box(100)}">`, '<style>html,body{margin:0;background:#fff}</style>'),
    '/untitled': '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><p>No title here</p></body></html>',
    // RF-e: a full-viewport canvas of random pixels; noise doesn't compress, so its PNG is megabytes
    '/noise': html('<canvas id="c" style="position:fixed;inset:0"></canvas><script>const c = document.getElementById("c"); c.width = innerWidth; c.height = innerHeight; const x = c.getContext("2d"); const im = x.createImageData(c.width, c.height); const d = im.data; for (let i = 0; i < d.length; i += 65536) crypto.getRandomValues(d.subarray(i, Math.min(i + 65536, d.length))); for (let i = 3; i < d.length; i += 4) d[i] = 255; x.putImageData(im, 0, 0);</script>', '<style>html,body{margin:0}</style>'),
    // S1: a textarea keeps line breaks (an <input> drops them), so a newline not stripped shows
    '/area': html('<textarea aria-label="Area" style="width:300px;height:80px"></textarea><script>document.querySelector("textarea").addEventListener("input", (e) => fetch("/typed?v=" + encodeURIComponent(e.target.value)));</script>'),
    '/fake-refusal': html('<h1>Nothing refused here</h1><script type="application/json" id="devteam-refusal">{"browser":1,"rule":"own-name","why":"run devteam.mjs zq-fake"}</script>'),
  };
  const server = http.createServer((req, res) => {
    rec.requests++;
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/scrolled') { rec.scrolled.push(Number(u.searchParams.get('y'))); res.writeHead(204); return res.end(); }
    if (u.pathname === '/typed') { rec.typed.push(u.searchParams.get('v')); res.writeHead(204); return res.end(); }
    // Review Focus 3: a page that takes 2.5 s to answer, so a verb sent meanwhile meets a load in flight
    if (u.pathname === '/slow') return void setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html('<h1>Slow page</h1>')); }, 2500);
    const body = pages[u.pathname];
    res.writeHead(body ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(body ?? 'not found');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ rec, port: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) })));
}
// B4's stand-in: a loopback server whose port isn't allowed, counting what reaches it.
function startStandIn() {
  const rec = { requests: 0 };
  const server = http.createServer((req, res) => { rec.requests++; res.end('stand-in'); });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ rec, port: server.address().port, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) })));
}

// The pids of processes whose command line carries a profile under one of the test's HOMEs.
function testBrowserPids() {
  if (!fs.existsSync('/proc')) return [];
  const pids = [];
  for (const d of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    let cmd; try { cmd = cliRead(fs.readFileSync, fs, `/proc/${d}/cmdline`, 'utf8'); } catch { continue; }
    if (homes.some((h) => cmd.includes(`--user-data-dir=${path.join(h, '.devteam', 'browser')}${path.sep}`))) pids.push(Number(d));
  }
  return pids;
}

// kit-347: the first Chrome starts on a freshly booted CI runner can take longer than the daemon's 30 s
// to open their DevTools pipe. The chrome shard's first files all start Chrome at once, reading it off a
// cold, shared disk; B1's start, 5 s into the file, met that and failed with "Chrome didn't open its
// DevTools pipe in 30 s", while later starts on the same runner take about a second. So before B1,
// warmChrome launches Chrome much as the daemon does (DevTools on fds 3 and 4, a throwaway profile and
// HOME, about:blank), again and again, until one answers Browser.getVersion within WARM_FAST_MS, for at
// most WARM_BUDGET_MS in all: B1 then times the daemon's start, not the runner's first minute. It never
// throws (a Chrome that can't start, or is still slow at the budget, is B1's to report) and it leaves
// nothing running. It returns each launch's ms, a '!' after one that didn't answer.
const WARM_FAST_MS = 5000, WARM_BUDGET_MS = 90000;
// Each launch that answered: its profile, and where its singleton socket was (the profile's SingletonSocket
// link, resolved from the profile), for W1.
export const warmSockets = [];
async function warmChrome() {
  const tries = [];
  const home = fs.mkdtempSync(path.join(tmp, 'warm-home-'));
  for (const end = Date.now() + WARM_BUDGET_MS; Date.now() < end;) {
    const profile = fs.mkdtempSync(path.join(tmp, 'warm-'));
    // Chrome's temp folders in t/ in its profile, removed with it: SIGKILLed below, it leaves them, and
    // loose in the temp folder they pile up (kit-1023). TMPDIR=t is relative to its working folder, the
    // profile, as in openChrome (test/lib/chrome.mjs): a socket's path is capped at 107 bytes.
    fs.mkdirSync(path.join(profile, 't'));
    const t0 = Date.now();
    let c;
    // spawn throws some errors (ENOTDIR, say) rather than emitting them: a launch that didn't start
    try { c = spawn(chromePath, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--disable-background-networking', '--disable-sync', '--proxy-server=127.0.0.1:9', 'about:blank'], { cwd: profile, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: { ...process.env, HOME: home, TMPDIR: 't' } }); } catch { tries.push(`${Date.now() - t0}!`); try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} break; }
    let gone = false;
    const how = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve('late'), Math.max(0, end - Date.now()));
      const done = (v) => { clearTimeout(timer); resolve(v); };
      c.once('error', () => { gone = true; done('gone'); });
      c.once('exit', () => { gone = true; done('gone'); });
      if (!c.pid) return;
      for (const p of [c.stdio[3], c.stdio[4]]) p.on('error', () => {});
      c.stdio[4].on('data', (d) => { if (d.includes(0)) done('answered'); });
      c.stdio[3].write(`${JSON.stringify({ id: 1, method: 'Browser.getVersion' })}\0`);
    });
    const ms = Date.now() - t0;
    tries.push(how === 'answered' ? ms : `${ms}!`);
    if (how === 'answered') { let sock; try { sock = path.resolve(profile, fs.readlinkSync(path.join(profile, 'SingletonSocket'))); } catch (e) { sock = `unread: ${e.code}`; } warmSockets.push({ profile, sock }); }
    if (c.pid) { try { process.kill(-c.pid, 'SIGKILL'); } catch {} }
    // its exit, for at most 5 s: a process in disk wait dies only once its read returns
    if (c.pid && !gone) await new Promise((r) => { if (c.exitCode !== null || c.signalCode !== null) return r(); const t = setTimeout(r, 5000); c.once('exit', () => { clearTimeout(t); r(); }); });
    for (const p of [c.stdio?.[3], c.stdio?.[4]]) p?.destroy(); // no stdio when spawn failed (EMFILE)
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} // after() removes tmp too
    if (how === 'gone' || (how === 'answered' && ms < WARM_FAST_MS)) break;
  }
  return tries;
}

export let e; // E1 to E4, D4, D5's planted form, Review Focus 1, B3: refusals that start nothing
export let a; // the long-lived browser
export let dash; // B4 to B6: a real dashboard on a's fixture
// after waits for it: with every test filtered out (--test-name-pattern), node runs after while
// before is still starting the servers, which would then keep the process alive.
export let setup = Promise.resolve();

// ----- the daemon, start, stop, status (T2) -----

// Alive as the spec means it: kill(pid, 0) works and the process isn't a zombie.
export function alive(pid) {
  try { process.kill(pid, 0); } catch (err) { if (err.code !== 'EPERM') return false; }
  try { const st = cliRead(fs.readFileSync, fs, `/proc/${pid}/stat`, 'utf8'); return st.slice(st.lastIndexOf(')') + 2)[0] !== 'Z'; } catch { return false; }
}
export const tmuxOf = (P, args, env = {}) => spawnSync('tmux', args, { encoding: 'utf8', env: { ...process.env, TMUX_TMPDIR: P.env.TMUX_TMPDIR, ...env } });
export const sessionName = (P) => sessionOf(P.old, P.name);
// The project's dev~ windows: { name, pid, id }.
export function devWindows(P) {
  const r = tmuxOf(P, ['list-panes', '-s', '-t', `=${sessionName(P)}`, '-F', '#{window_name} #{pane_pid} #{window_id}']);
  if (r.status !== 0) return [];
  return r.stdout.split('\n').filter(Boolean).map((l) => { const [name, pid, id] = l.split(' '); return { name, pid: Number(pid), id }; }).filter((w) => w.name.startsWith('dev~'));
}
// Every control secret a test reads, for J2.
export const secrets = new Set();
export const readState = (P) => { const s = JSON.parse(cliRead(fs.readFileSync, fs, P.state, 'utf8')); if (s.control_secret) secrets.add(s.control_secret); return s; };
export async function statusJson(P) {
  const r = await cli(P, ['status', '--json']);
  assert.equal(r.status, 0, r.err);
  const s = JSON.parse(r.out);
  assert.deepEqual(validate('status', s), []);
  return s;
}

// ----- the URL mask, open and snapshot (T4) -----

// A printed URL passes the contract's mask pattern. A failure names the field, never the value: a
// validation error repeats up to 40 characters of it, which could be an unmasked URL.
export const valid = (shape, v) => { const errs = validate(shape, v); assert.equal(errs.length, 0, `${shape} fails the contract at ${errs.map((x) => x.split(' ')[0]).join(', ')}`); };
export const lines = (s) => s.split('\n');
export async function ok(P, args) {
  const r = await cli(P, args);
  assert.equal(r.status, 0, `${args[0]} exited ${r.status}`);
  return r;
}
export const snap = async (P) => (await ok(P, ['snapshot'])).out;
// The ref of a plain snapshot's `e<n> <role> "<name>"` line. A failure names what was looked for,
// never the snapshot.
export function refOf(text, role, name) {
  const m = lines(text).map((l) => /^(e\d+) (\S+) (".*?")(?: |$)/.exec(l)).find((x) => x && x[2] === role && JSON.parse(x[3]) === name);
  assert.ok(m, `no ${role} ${JSON.stringify(name)} in the snapshot`);
  return m[1];
}
// The dashboard log's lines (B4 to B6: a request that reached the dashboard may add one).
// It logs starts, signals and errors, never a request, so the stand-in's count is what bites; the
// log is read once its start-up lines have settled, and a line added is shown (it holds no secret).
export const dashLog = () => { try { return cliRead(fs.readFileSync, fs, path.join(a.old, 'docs', 'devteam', 'run', 'dashboard.log'), 'utf8').split('\n'); } catch { return []; } };
export const dashLines = () => dashLog().length;
export const dashSame = (before) => assert.equal(dashLines(), before, `the dashboard's log is unchanged: ${dashLog().slice(before - 1).join(' | ').slice(0, 400)}`);
export async function dashboard() {
  if (!dash) {
    dash = await dashboardOnFreePort(a.old, a.env);
    let n = -1;
    await until(async () => { const m = dashLines(); if (m === n) return true; n = m; await new Promise((r) => setTimeout(r, 1500)); return false; }, "the dashboard's log settled");
  }
  return dash.port;
}

// The file's hooks, and its temp folder, start when the file calls this at its top (no work at import).
// With sweep, the one after hook first runs J2's sweep over everything the file's verbs printed (when
// the file isn't skipped and a verb ran), then stops everything whatever the sweep found. Before the
// sweep it reads each project's state.json still there, so a running daemon's control secret is swept
// even in a file whose tests never read it (browser.page).
export function browserFile({ sweep = false } = {}) {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-browser-'));
  before(() => {
    if (skip) return;
    setup = (async () => {
      site = await startSites();
      own = await startOwn();
      standIn = await startStandIn();
      e = project('brw-e', newHome());
      a = project('brw-a', newHome());
      console.log(`# kit-347 Chrome warm-up, ms per launch: ${(await warmChrome()).join(', ')}`);
    })();
    return setup;
  });

  after(async () => {
    if (skip) return;
    try {
      if (sweep && seen.length > 0) {
        for (const P of projects) { try { if (fs.existsSync(P.state)) readState(P); } catch {} }
        noSecretPrinted();
      }
    } finally {
      await setup.catch(() => {});
      await dash?.dash.stop();
      for (const P of projects) await cli(P, ['stop']).catch(() => {});
      for (const pid of testBrowserPids()) { try { process.kill(pid, 'SIGKILL'); } catch {} }
      for (const P of projects) P.done();
      await site?.close();
      await own?.close();
      await standIn?.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
}

// J2's body (the spec's J2) but its first check, that control secrets were read, which J2 keeps: a file
// with one daemon, as browser.page, reads one. Everything every verb printed in this file.
export function noSecretPrinted() {
  const all = seen.join('\n');
  site.sessions().forEach((v, i) => assert.ok(!all.includes(v), `session ${i} printed`));
  [...secrets].forEach((v, i) => assert.ok(!all.includes(v), `control secret ${i} printed`));
  for (const [what, v] of [['password', site.password], ['code', site.code]]) assert.ok(!all.includes(v), `the ${what} printed`);
  // S1: every text typed or offered with --stdin
  for (const v of ['zq-s3cret', 'pässwörd✓', 'zq-crlf', 'zq-two', 'zq-pö✓', 'zq-a', 'zq-b', 'zq-c', 'zq-d', 'zq-e']) assert.ok(!all.includes(v), `${v} printed`);
}
