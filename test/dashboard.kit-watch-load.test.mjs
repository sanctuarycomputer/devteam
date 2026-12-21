// Kit watch, the load window (kit-1432): a pull that lands after Node read the dashboard's script and
// before cmdDashboard printed its files restarts it onto the new code; a start with no pull in that
// window restarts nothing.
// Ports: +91/92 each test's hub and base (kwEnv; serial)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { PORTS, freePort, bareProject, until } from './lib/kit.mjs';
import { cleanup } from './lib/dashboard-page.mjs';
import { kitEntry, kitFileOf } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

const KW_WATCH = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
const kwSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kwAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const KW_GIT = ['-c', 'user.name=t', '-c', 'user.email=t@t'];
const kwHello = async (port) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`); return r.ok ? await r.json() : null; } catch { return null; } };
const kwLogOf = (root) => () => { try { return cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
const kwStartsOf = (log) => () => log().split('\n').filter((l) => / started (\(kit B\) )?on http/.test(l)).map((l) => ({ pid: Number(l.match(/\[(\d+)\]/)?.[1]), b: l.includes('started (kit B) on'), line: l }));
function kwEnv(base, extra = {}) {
  const env = { ...process.env, HOME: path.join(base, 'home'), DEVTEAM_HUB_PORT: String(PORTS + 91), DEVTEAM_PORT_BASE: String(PORTS + 92), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex'), DEVTEAM_KIT_WATCH_MS: '200', ...extra };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_DASHBOARD_RESTART', 'TMUX', 'TMUX_PANE']) if (!(k in extra)) delete env[k];
  fs.mkdirSync(env.HOME, { recursive: true });
  return env;
}
// A project of its own on release v0.0.1, its whole tree committed, and a clone of it one commit on:
// kit B, the same script with a marker in its start line, on release v0.0.2. A pull from the clone
// moves the files and main in one step, as a sync does.
function kwFixture(t, name) {
  const later = cleanup(t);
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `devteam-kwl-${name}-`)));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = bareProject(base, name);
  const sf = path.join(root, 'docs/devteam/project/settings.md');
  const s = cliRead(fs.readFileSync, fs, sf, 'utf8');
  assert.match(s, /"upstream_base": null/);
  fs.writeFileSync(sf, s.replace('"upstream_base": null', '"upstream_base": "v0.0.1"'));
  execFileSync('git', ['add', '-A'], { cwd: root });
  execFileSync('git', [...KW_GIT, 'commit', '-qm', 'v0.0.1'], { cwd: root });
  // dt is the command a dashboard runs; kf the script of the kit that holds its start line (kit-line@1: devteam.mjs
  // at the source, a module in the package), the file kit B marks and the hook watches Node read
  // the kit's entry, run as the kit runs itself (scripts/devteam.mjs at the source, scripts/cli.mjs in the package):
  // the launcher in front of it reads main's pin through git first, seconds inside the load window kwlsec stages
  const dt = kitEntry(path.join(root, 'docs/devteam'));
  const kf = kitFileOf(path.join(root, 'docs/devteam'), 'started on http://');
  const orig = cliRead(fs.readFileSync, fs, kf, 'utf8');
  const b = orig.replace('started on http://', 'started (kit B) on http://');
  assert.notEqual(b, orig, 'the start line is marked');
  const clone = path.join(base, 'b');
  execFileSync('git', ['clone', '-q', root, clone]);
  fs.writeFileSync(path.join(clone, path.relative(root, kf)), b);
  const cf = path.join(clone, 'docs/devteam/project/settings.md');
  fs.writeFileSync(cf, cliRead(fs.readFileSync, fs, cf, 'utf8').replace('"upstream_base": "v0.0.1"', '"upstream_base": "v0.0.2"'));
  execFileSync('git', [...KW_GIT, 'commit', '-qam', 'v0.0.2'], { cwd: clone });
  // The window, staged: a loader hook (--import) lets Node read the script, then pulls kit B (once,
  // KWL_MARK), then hands Node the bytes it read, so the process compiles and runs kit A while the
  // files on disk, which cmdDashboard prints next, are kit B's. In the package the entry may load the modules joined into
  // one file under HOME's cache (devteam/one/<sha256>.mjs, kit-1960): Node reading that file is the same window.
  const mark = path.join(base, 'pulled');
  write(path.join(base, 'hook/loader.mjs'), `import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function load(url, context, next) {
  const r = await next(url, context);
  const p = url.startsWith('file:') ? fs.realpathSync(fileURLToPath(url)) : null;
  const joined = !!p && p.startsWith(fs.realpathSync(process.env.HOME) + '/') && p.includes('/devteam/one/') && p.endsWith('.mjs');
  if ((process.env.KWL_FROM || process.env.KWL_WRITE) && p && (p === process.env.KWL_SCRIPT || joined)) {
    let first = false;
    try { fs.writeFileSync(process.env.KWL_MARK, '', { flag: 'wx' }); first = true; } catch {}
    if (first && process.env.KWL_WRITE) {
      fs.writeFileSync(process.env.KWL_SCRIPT, fs.readFileSync(process.env.KWL_WRITE));
      fs.appendFileSync(process.env.KWL_MARK, 'wrote while loading at ' + Date.now() + '\\n');
    } else if (first) {
      execFileSync('git', ['pull', '-q', '--ff-only', process.env.KWL_FROM, 'main'], { cwd: process.env.KWL_ROOT, stdio: 'ignore', timeout: 20000 });
      fs.appendFileSync(process.env.KWL_MARK, 'pulled while loading ' + (typeof r.source === 'string' ? r.source.length : r.source.byteLength) + ' bytes\\n');
    }
  }
  return r;
}
`);
  // a start held until just after the next 2 s boundary, the time it aimed at appended to the file named
  write(path.join(base, 'hook/align.cjs'), `const fs = require('fs');
const t = Math.ceil((Date.now() + 50) / 2000) * 2000 + 20;
fs.appendFileSync(process.argv[2], t + '\\n');
const w = t - Date.now();
if (w > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, w);
`);
  write(path.join(base, 'hook/preload.mjs'), `import { register } from 'node:module';\nregister('./loader.mjs', import.meta.url);\n`);
  return { base, root, dt, kf, clone, mark, preload: path.join(base, 'hook/preload.mjs'), env: kwEnv(base, { KWL_SCRIPT: kf, KWL_MARK: mark, KWL_ROOT: root }), later };
}
function write(f, s) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); }
// A dashboard under a while loop, as the box runs it, each start through the hook: a process group of
// its own, ended when the test is done (or by the watcher when the test process dies any way at all).
async function loopedDashboard(F, port, extra = {}) {
  const env = { ...F.env, ...extra };
  const align = env.KWL_AIM ? `'${process.execPath}' '${path.join(F.base, 'hook/align.cjs')}' '${env.KWL_AIM}' && ` : '';
  const loop = `while kill -0 ${process.pid} 2>/dev/null && [ -d '${F.root}' ]; do ${align}'${process.execPath}' --import '${F.preload}' '${F.dt}' dashboard --port ${port}; sleep 1; done`;
  const p = spawn('sh', ['-c', loop], { cwd: F.root, env, stdio: 'ignore', detached: true });
  p.on('error', () => {});
  const w = spawn(process.execPath, ['-e', KW_WATCH, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  w.on('error', () => {});
  w.stdin.on('error', () => {});
  w.unref();
  w.stdin.unref();
  p.unref();
  kwGroups.push(p.pid);
  F.later(async () => {
    try { w.kill('SIGKILL'); } catch {}
    w.stdin.destroy();
    for (let i = 0; i < 200; i++) { try { process.kill(-p.pid, 'SIGKILL'); } catch { break; } await kwSleep(50); }
  });
  const log = kwLogOf(F.root);
  const starts = kwStartsOf(log);
  await until(async () => starts().length && (await kwHello(port))?.kit, 'the looped dashboard with its kit');
  return { log, starts };
}
// The whole file is bounded (ruling d-20261211-022530157): past 290 s, under CI's 300 s watchdog, every
// process group it started is killed and it exits non-zero, so nothing it spawned outlives it.
const kwGroups = [];
setTimeout(() => {
  for (const g of kwGroups) { try { process.kill(-g, 'SIGKILL'); } catch {} }
  process.stderr.write('dashboard.kit-watch-load: the file ran past 290 s; its process groups are killed\n');
  process.exit(1);
}, 290000).unref();
const noHooks = typeof module.register === 'function' ? false : 'this Node has no module.register to stage the window';

test('kit watch: a pull between the script\'s load and its files print restarts the dashboard onto the new code', { skip: noHooks, timeout: 180000 }, async (t) => {
  const F = kwFixture(t, 'kwlpull');
  const port = await freePort();
  const d = await loopedDashboard(F, port, { KWL_FROM: F.clone });
  // the window was staged: the pull landed while the first process loaded, and it runs kit A
  assert.match(cliRead(fs.readFileSync, fs, F.mark, 'utf8'), /pulled while loading \d+ bytes/);
  const first = d.starts()[0];
  assert.equal(first.b, false, `the first process runs kit A: ${first.line}`);
  assert.match(cliRead(fs.readFileSync, fs, F.kf, 'utf8'), /started \(kit B\) on http:\/\//, 'the files on disk are kit B');
  // what it serves turns to kit B: a process started on kit B's code answers at the address
  for (let i = 0; ; i++) {
    const b = d.starts().find((s) => s.b);
    if (b && kwAlive(b.pid) && (await kwHello(port))) break;
    if (i >= 300) assert.fail(`no process on kit B's code within 30 s; the dashboard still runs kit A. Its log:\n${d.log().slice(-1500)}`);
    await kwSleep(100);
  }
  assert.equal(kwAlive(first.pid), false, 'the kit A process is gone');
  // and it stays there: no restart after kit B's, two starts in all, kit B still answering
  await kwSleep(3000);
  assert.equal(d.starts().length, 2, `kit A's start and kit B's, no more: ${d.starts().map((s) => s.line).join(' | ')}`);
  const b = d.starts()[1];
  assert.ok(b.b && kwAlive(b.pid) && (await kwHello(port)), 'the kit B process still answers');
});

test('kit watch: a start with no pull in the load window restarts nothing', { skip: noHooks, timeout: 180000 }, async (t) => {
  const F = kwFixture(t, 'kwlstill');
  // kit B lands before the dashboard starts: it loads kit B and its print is kit B's
  execFileSync('git', ['pull', '-q', '--ff-only', F.clone, 'main'], { cwd: F.root });
  const port = await freePort();
  const d = await loopedDashboard(F, port);
  const first = d.starts()[0];
  assert.equal(first.b, true, `the process runs kit B: ${first.line}`);
  assert.equal(fs.existsSync(F.mark), false, 'the hook pulled nothing');
  // A change the watch must see, a page: its restart's line names that page alone. A start taken for a
  // change in the load window would have restarted for scripts/devteam.mjs first, or named it here.
  // the dashboard's page where the kit watches it: dashboard/index.html at the source; apps/dashboard/index.html in
  // the package, where a fixture has no copy of the apps, so it is made
  const page = fs.existsSync(path.join(F.root, 'docs/devteam/dashboard/index.html')) ? 'dashboard/index.html' : 'apps/dashboard/index.html';
  fs.mkdirSync(path.dirname(path.join(F.root, 'docs/devteam', page)), { recursive: true });
  fs.appendFileSync(path.join(F.root, 'docs/devteam', page), '<!-- c3 -->\n');
  await until(() => /restarting: /.test(d.log()), 'the restart for the page');
  const lines = d.log().split('\n').filter((l) => /restarting: |older code than its files/.test(l));
  assert.ok(lines[0]?.includes(`restarting: kit files changed (${page}) from `), `the first restart is the page's alone: ${lines[0]}`);
  assert.equal(d.starts()[0].pid, first.pid, 'the first start is the one that ran until the page changed');
});

test('kit watch: on a filesystem with whole-second ctimes, a pull in the window still restarts the dashboard', { skip: noHooks, timeout: 180000 }, async (t) => {
  const F = kwFixture(t, 'kwlsec');
  const bText = path.join(F.base, 'kit-b.mjs');
  fs.writeFileSync(bText, execFileSync('git', ['show', `HEAD:${path.relative(F.root, F.kf).split(path.sep).join('/')}`], { cwd: F.clone, maxBuffer: 64 << 20 }));
  const aim = path.join(F.base, 'aim');
  const port = await freePort();
  // ctimes cut to the second (DEVTEAM_TEST_CTIME_GRAIN_MS), the first start held until just after a 2 s
  // boundary, and kit B written over the script once Node has read it. In the package that script is a module
  // Node reads a second or more after the start, so ctimes are cut to 2 s there (a FAT filesystem's): the write
  // still cuts to the boundary, before the start, which only the kit's hold against the 2 s boundary catches
  const grain = F.kf === F.dt ? 1000 : 2000;
  const d = await loopedDashboard(F, port, { KWL_WRITE: bText, KWL_AIM: aim, DEVTEAM_TEST: '1', DEVTEAM_TEST_CTIME_GRAIN_MS: String(grain) });
  const wrote = Number(cliRead(fs.readFileSync, fs, F.mark, 'utf8').match(/wrote while loading at (\d+)/)?.[1]);
  const boundary = Number(cliRead(fs.readFileSync, fs, aim, 'utf8').split('\n')[0]) - 20;
  // staged: the write landed in the second the first process began in, so its ctime, cut to the second,
  // reads as before the process began
  assert.ok(wrote >= boundary && wrote < boundary + grain, `the write landed in the start's second: wrote at ${wrote}, the start at ${boundary + 20}`);
  const first = d.starts()[0];
  assert.equal(first.b, false, `the first process runs kit A: ${first.line}`);
  for (let i = 0; ; i++) {
    const b = d.starts().find((s) => s.b);
    if (b && kwAlive(b.pid) && (await kwHello(port))) break;
    if (i >= 300) assert.fail(`no process on kit B's code within 30 s; the dashboard still runs kit A. Its log:\n${d.log().slice(-1500)}`);
    await kwSleep(100);
  }
  assert.equal(kwAlive(first.pid), false, 'the kit A process is gone');
});
