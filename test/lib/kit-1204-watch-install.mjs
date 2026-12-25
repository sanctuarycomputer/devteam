// kit-1204: the module-level code of test/watch-install.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own temp folder, upstream, dashboards to end and its own after() cleanup.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync, spawn } from 'node:child_process';
import { PORTS, kit, bareProject, freePort } from './kit.mjs';
import { startFakeRegistry, FIXTURES, NAME } from './fake-registry.mjs';
import { kitEntry, kitFileOf } from './kit-line.mjs';
import { cliRead } from './cli-source.mjs';

// the dashboard's start line, which kitAs marks
const START = 'started on http://';

export function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-watch-install-'));
  const regs = [];
  const ends = [];
  after(async () => {
    for (const e of ends) await e();
    // a watcher's install runs detached: one still waiting (a test that failed with .kit/.lock held) is ended
    // here, found by its cwd under this file's folder (Linux; elsewhere there is none to find)
    try {
      for (const pid of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
        try { if (fs.readlinkSync(`/proc/${pid}/cwd`).startsWith(fs.realpathSync(tmp)) && cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').includes('package\0install')) process.kill(Number(pid), 'SIGKILL'); } catch {}
      }
    } catch {}
    // kit-1204 (ruling a-20261204-144554830): a part can end while that install still works on: W2 ends as
    // current switches, before its layout-2 hub step, whose npm runs in the registry's HOME. Every process
    // whose cwd (from /proc) is under this file's own folders (tmp, each registry's) is ended, and none left
    // is waited for, up to 15 s, before the registries are removed
    const real = (d) => { try { return fs.realpathSync(d); } catch { return d; } };
    const mine = [tmp, ...regs.map((r) => r.dir)].flatMap((d) => [d, real(d)]);
    for (const end = Date.now() + 15000; Date.now() < end; await sleep(100)) {
      let left = 0;
      try {
        for (const pid of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x) && Number(x) !== process.pid)) {
          try {
            const cwd = fs.readlinkSync(`/proc/${pid}/cwd`);
            if (!mine.some((d) => cwd === d || cwd.startsWith(`${d}${path.sep}`))) continue;
            left++;
            process.kill(Number(pid), 'SIGKILL');
          } catch {}
        }
      } catch {}
      if (!left) break;
    }
    for (const r of regs) await r.close();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  // until, with a budget of its own: a red run fails in a minute, not two
  async function within(f, what, ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = await f(); if (v) return v; await sleep(100); }
    assert.fail(`timed out waiting for ${what}`);
  }
  const integrityOf = (version) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))).digest('base64')}`;
  const folderOf = (integrity, version) => `${version}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const L1 = '0.101.0', L2 = '1.0.0';
  const LAYOUT = { [L1]: 1, [L2]: 2 };
  const F1 = folderOf(integrityOf(L1), L1), F2 = folderOf(integrityOf(L2), L2);
  const REPO = 'sanctuarycomputer/devteam';
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  // packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
  const packagePinPair = (() => {
    const a = SRC.indexOf('\nfunction packagePinPair(');
    return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  })();
  const pairOf = (version, integrity = integrityOf(version), layout = LAYOUT[version]) => packagePinPair({ name: NAME, version, integrity, resolved: `https://registry.npmjs.org/${NAME}/-/${NAME.slice(NAME.indexOf('/') + 1)}-${version}.tgz`, layout });

  // upstream: v0.101.0 and v1.0.0 tagged on its main; the registry's statements name their commits
  function upstream() {
    const u = path.join(scratch('upstream'), 'devteam');
    fs.mkdirSync(u);
    g(['init', '-q', '-b', 'main'], u);
    g(['commit', '-q', '--allow-empty', '-m', 'one'], u);
    g(['tag', '-a', `v${L1}`, '-m', L1], u);
    g(['commit', '-q', '--allow-empty', '-m', 'two'], u);
    g(['tag', '-a', `v${L2}`, '-m', L2], u);
    const sha = (r) => g(['rev-parse', `${r}^{commit}`], u);
    return { dir: u, commits: { [L1]: sha(`v${L1}`), [L2]: sha(`v${L2}`) } };
  }
  const UP = upstream();

  // A fixture instance on main, pushed to a bare origin (its main is origin/main), with a registry of its
  // own whose HOME's git reaches upstream; pinned to { pin } (the generated pair, committed and pushed:
  // no registry needed to write it).
  async function instance(name, { pin = null } = {}) {
    const base = scratch(name);
    const origin = path.join(base, 'origin.git');
    const root = bareProject(base, 'wi');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    g(['remote', 'add', 'origin', origin], root);
    g(['add', '-A'], root);
    g(['commit', '-qm', 'init'], root);
    g(['push', '-q', 'origin', 'main'], root);
    const reg = await startFakeRegistry({ commits: UP.commits });
    regs.push(reg);
    fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
    const clock = path.join(base, 'clock');
    fs.writeFileSync(clock, '0\n');
    const env = reg.env({ ...process.env, DEVTEAM_HUB_PORT: String(PORTS + 41), DEVTEAM_PORT_BASE: String(PORTS + 42), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex'), DEVTEAM_KIT_WATCH_MS: '200', DEVTEAM_TEST: '1', DEVTEAM_TEST_KIT_WATCH_CLOCK: clock });
    for (const k of Object.keys(env)) if (/^npm_config_/i.test(k) || /^GIT_/.test(k)) delete env[k];
    delete env.DEVTEAM_DASHBOARD_RESTART;
    // the kit's own command (kit-line@1's kitEntry): devteam.mjs at the source; in the package cli.mjs, as the
    // launcher would run main's pinned install (a fixture's) once main pins layout 2, not this instance's code
    const dt = kitEntry(path.join(root, 'docs', 'devteam'));
    const pinTo = (version) => {
      const pair = pairOf(version);
      for (const f of Object.keys(pair)) fs.writeFileSync(path.join(root, 'docs', 'devteam', f), pair[f]);
      g(['add', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], root);
      g(['commit', '-qm', `pin ${version}`], root);
      g(['push', '-q', 'origin', 'HEAD:main'], root);
    };
    if (pin) pinTo(pin);
    const kitTree = path.join(root, 'docs', 'devteam', '.kit');
    // dt is the command the dashboard runs (above); kf the script of the kit that holds its start line (kit-line@1:
    // devteam.mjs at the source, a module in the package), orig its text, which a test changes in place
    const kf = kitFileOf(path.join(root, 'docs', 'devteam'), START);
    return { base, root, dt, kf, orig: cliRead(fs.readFileSync, fs, kf, 'utf8'), reg, env, pinTo, kitTree, clock, setClock: (ms) => fs.writeFileSync(clock, `${ms}\n`) };
  }
  // a verified install the test makes in .kit (its pair packagePinPair's, its record whole), and current
  // switched to a folder by renaming a new symlink over it, as the install step does
  function verifiedInstall(t, version, { integrity = integrityOf(version), layout = LAYOUT[version] } = {}) {
    const folder = folderOf(integrity, version);
    const dir = path.join(t.kitTree, folder);
    fs.mkdirSync(dir, { recursive: true });
    const pair = pairOf(version, integrity, layout);
    for (const f of Object.keys(pair)) fs.writeFileSync(path.join(dir, f), pair[f]);
    fs.writeFileSync(path.join(dir, 'verified.json'), `${JSON.stringify({ v: 1, name: NAME, version, layout, integrity, integrity_ok: true, provenance_ok: true, provenance: { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${version}`, commit: '0'.repeat(40) }, at: '2026-11-27T00:00:00.000Z' }, null, 2)}\n`);
    return folder;
  }
  function switchCurrent(t, folder) {
    const tmpLink = path.join(t.kitTree, `.current-test-${crypto.randomBytes(3).toString('hex')}`);
    fs.symlinkSync(folder, tmpLink);
    fs.renameSync(tmpLink, path.join(t.kitTree, 'current'));
  }
  const current = (t) => { try { return fs.readlinkSync(path.join(t.kitTree, 'current')); } catch { return null; } };
  // the kit, changed: the script that holds its start line, that line marked with a letter
  const kitAs = (t, mark) => { const s = t.orig.replace(START, `started (kit ${mark}) on http://`); assert.notEqual(s, t.orig); fs.writeFileSync(t.kf, s); };

  // A dashboard under a while loop, as the box runs it (kitHandOver: exit), in a process group of its
  // own that a watcher ends when this test process goes; resolved once /api/hello answers with a kit.
  const KILLER = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
  const hello = async (port, ms = 5000) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };
  async function dashboard(t, extra = {}) {
    const port = await freePort();
    const loop = `while kill -0 ${process.pid} 2>/dev/null && [ -d '${t.root}' ]; do '${process.execPath}' '${t.dt}' dashboard --port ${port}; sleep 1; done`;
    const p = spawn('sh', ['-c', loop], { cwd: t.root, env: { ...t.env, ...extra }, stdio: 'ignore', detached: true });
    p.on('error', () => {});
    const w = spawn(process.execPath, ['-e', KILLER, String(p.pid)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
    w.on('error', () => {});
    w.stdin.on('error', () => {});
    w.unref();
    w.stdin.unref();
    p.unref();
    const end = async () => {
      try { w.kill('SIGKILL'); } catch {}
      w.stdin.destroy();
      for (let i = 0; i < 200; i++) { try { process.kill(-p.pid, 'SIGKILL'); } catch { break; } await sleep(50); }
    };
    ends.push(end);
    const log = () => { try { return cliRead(fs.readFileSync, fs, path.join(t.root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
    const starts = () => log().split('\n').filter((l) => / started (\(kit \w\) )?on http/.test(l)).map((l) => ({ pid: Number(l.match(/\[(\d+)\]/)?.[1]), line: l }));
    await within(async () => (await hello(port))?.kit, 'the looped dashboard with its kit', 120000);
    return { port, log, starts, end, count: (re) => (log().match(new RegExp(re.source, 'g')) ?? []).length };
  }
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  // npm ci runs for .kit (in .kit/.new-*); with layout 2 the install then does the hub too, after current
  // switched: only .kit's count, so a check made once current switched doesn't race the hub's
  const ci = (t) => t.reg.calls().filter((c) => c.argv[0] === 'ci' && path.dirname(c.cwd) === fs.realpathSync(t.kitTree)).length;
  return { tmp, regs, ends, scratch, sleep, g, within, integrityOf, folderOf, L1, L2, LAYOUT, F1, F2, REPO, SRC, packagePinPair, pairOf, upstream, UP, instance, verifiedInstall, switchCurrent, current, kitAs, KILLER, hello, dashboard, alive, ci };
}
