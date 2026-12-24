// kit-1204: the module-level code of test/package-sync-e2e.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own temp folder, upstream, registry, home and after() cleanup. `let D = null;`
// stays in each part, since a test body assigns it.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, kit, bareProject, freePort } from './kit.mjs';
import { editKit, singleScript } from './kit-line.mjs';
import { cliRead } from './cli-source.mjs';

export async function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-sync-e2e-'));
  let reg = null;
  const ends = [];
  after(async () => {
    for (const e of ends) await e();
    // an install a watcher or merge left running (a red run with .kit/.lock held) is ended, found by its
    // cwd under this file's folder (Linux; elsewhere there is none to find)
    try {
      for (const pid of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
        try { if (fs.readlinkSync(`/proc/${pid}/cwd`).startsWith(fs.realpathSync(tmp)) && cliRead(fs.readFileSync, fs, `/proc/${pid}/cmdline`, 'utf8').includes('package\0install')) process.kill(Number(pid), 'SIGKILL'); } catch {}
      }
    } catch {}
    if (reg) await reg.close();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 }).trim();
  async function within(f, what, ms = 60000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = await f(); if (v) return v; await sleep(200); }
    assert.fail(`timed out waiting for ${what}`);
  }
  const MARK = '// devteam-launcher: kit-package@1';
  const REPO = 'sanctuarycomputer/devteam';
  const NAME = '@sanctuarycomputer/devteam';
  const VERSIONS = ['1.0.0', '1.0.1', '1.0.2', '1.0.3', '1.0.4', '1.0.5'];
  const LAYOUT = Object.fromEntries(VERSIONS.map((v) => [v, v === '1.0.5' ? 2 : 1]));
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  // packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
  const packagePinPair = (() => {
    const a = SRC.indexOf('\nfunction packagePinPair(');
    return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  })();

  // upstream: the kit at v1.0.0, then a release per tag on its main (the header says what each changes)
  function upstream() {
    const u = path.join(scratch('upstream'), 'devteam');
    fs.mkdirSync(u);
    g(['init', '-q', '-b', 'main'], u);
    fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
    // 1.0.0 to 1.0.4 are layout 1, from before the launcher (1.0.5's devteam.mjs brings it)
    const uk = path.join(u, 'docs/devteam');
    singleScript(uk);
    g(['add', '-A'], u);
    g(['commit', '-qm', 'v1.0.0'], u);
    g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
    const script = path.join(u, 'docs/devteam/scripts/devteam.mjs');
    for (const v of VERSIONS.slice(1)) {
      fs.appendFileSync(path.join(u, 'docs/devteam/governance/quality.md'), `\nA rule of v${v}.\n`);
      if (v === '1.0.2') editKit(uk, 'started on http://', 'started (kit 1.0.2) on http://');
      if (v === '1.0.5') {
        const lines = cliRead(fs.readFileSync, fs, script, 'utf8').split('\n');
        lines[1] = MARK;
        fs.writeFileSync(script, lines.join('\n'));
      }
      g(['commit', '-qam', `v${v}`], u);
      g(['tag', '-a', `v${v}`, '-m', v], u);
    }
    return { dir: u, commits: Object.fromEntries(VERSIONS.map((v) => [v, g(['rev-parse', `v${v}^{commit}`], u)])) };
  }
  const UP = upstream();

  // anything run from an install appends its argv here: nothing may, before R
  const RAN = path.join(tmp, 'ran-an-install');
  const ranInstall = () => { try { return cliRead(fs.readFileSync, fs, RAN, 'utf8'); } catch { return null; } };
  // the registry: test/lib/fake-registry.mjs copied beside a fixture folder of this file's own, which it
  // reads as its own (FIXTURES is resolved from the module's path): 1.0.0 to 1.0.5, each a tarball of
  // package/package.json and a devteam.mjs (1.0.5 also its cli.mjs and bin, as the fixture's 1.0.0 is)
  const regRoot = scratch('registry');
  fs.mkdirSync(path.join(regRoot, 'test', 'lib'), { recursive: true });
  // and the helper it imports where there is one (the package's tests read the kit's code through cli-source.mjs)
  for (const f of ['fake-registry.mjs', 'cli-source.mjs']) {
    const from = path.join(path.dirname(fileURLToPath(import.meta.url)), f);
    if (f === 'fake-registry.mjs' || fs.existsSync(from)) fs.copyFileSync(from, path.join(regRoot, 'test', 'lib', f));
  }
  const regDir = path.join(regRoot, 'test', 'fixtures', 'kit-install', 'registry');
  fs.mkdirSync(regDir, { recursive: true });
  for (const v of VERSIONS) {
    const stage = scratch(`package-${v}`);
    const p = path.join(stage, 'package');
    fs.mkdirSync(path.join(p, 'docs', 'devteam', 'scripts'), { recursive: true });
    const two = LAYOUT[v] === 2;
    fs.writeFileSync(path.join(p, 'package.json'), `${JSON.stringify({ name: NAME, version: v, description: 'devteam (a package of test/package-sync-e2e.test.mjs)', license: 'MIT', ...(two ? { bin: { devteam: 'docs/devteam/scripts/cli.mjs' } } : {}), devteam: { layout: LAYOUT[v] } }, null, 2)}\n`);
    const said = (f) => `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(RAN)}, \`${v} ${f} \${process.argv.slice(2).join(' ')}\\n\`);\nprocess.exit(3);\n`;
    fs.writeFileSync(path.join(p, 'docs', 'devteam', 'scripts', 'devteam.mjs'), `#!/usr/bin/env node\n${two ? `${MARK}\n` : ''}// devteam ${v}, a package of this test's own: it only says it ran\n${said('devteam.mjs')}`);
    if (two) fs.writeFileSync(path.join(p, 'docs', 'devteam', 'scripts', 'cli.mjs'), `#!/usr/bin/env node\n${said('cli.mjs')}`);
    execFileSync('tar', ['--format=ustar', '-czf', path.join(regDir, `devteam-${v}.tgz`), 'package'], { cwd: stage });
  }
  fs.writeFileSync(path.join(regDir, 'provenance.json'), `${JSON.stringify(Object.fromEntries(VERSIONS.map((v) => [v, { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: UP.commits[v] }])), null, 2)}\n`);
  const { startFakeRegistry } = await import(pathToFileURL(path.join(regRoot, 'test', 'lib', 'fake-registry.mjs')).href);
  const integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(regDir, `devteam-${v}.tgz`))).digest('base64')}`;
  const folderOf = (v, integrity = integrityOf(v)) => `${v}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}`;
  // (spread: an object made in the vm's context has another prototype, which deepEqual tells apart)
  const pairOf = (v, integrity = integrityOf(v)) => ({ ...packagePinPair({ name: NAME, version: v, integrity, resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${v}.tgz`, layout: LAYOUT[v] }) });

  // ---- the home ---------------------------------------------------------------------------------
  const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k) && !/^TMUX(_PANE)?$/.test(k)));
  const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
  const editSettings = (root, fn) => {
    const f = settingsFile(root);
    const t = cliRead(fs.readFileSync, fs, f, 'utf8');
    const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
    fs.writeFileSync(f, t.replace(m[1], JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
  };
  const H = await (async () => {
    const base = scratch('home');
    const origin = path.join(base, 'origin.git');
    const root = bareProject(base, 'synced');
    singleScript(path.join(root, 'docs/devteam'));
    editSettings(root, (s) => ({ ...s, forge: 'git', upstream_base: 'v1.0.0', package_source: 'npm' }));
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    g(['remote', 'add', 'origin', origin], root);
    g(['add', '-A'], root);
    g(['commit', '-qm', 'init at v1.0.0, no pin'], root);
    g(['push', '-q', 'origin', 'main'], root);
    reg = await startFakeRegistry();
    fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
    const env = { ...reg.env(clean()), DEVTEAM_HUB_PORT: String(PORTS + 41), DEVTEAM_PORT_BASE: String(PORTS + 42), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
    const script = path.join(root, 'docs/devteam/scripts/devteam.mjs');
    const dt = (args, { cwd = root, extra = {} } = {}) => {
      const r = spawnSync(process.execPath, [script, ...args], { cwd, env: { ...env, DEVTEAM_ROLE: 'supervisor', ...extra }, encoding: 'utf8', timeout: 120000 });
      return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
    };
    const ok = (args, o) => { const r = dt(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.out}`); return r; };
    const body = path.join(base, 'body.md');
    fs.writeFileSync(body, 'A kit sync.\n\n## One-way doors\n\nNone.\n');
    const kitTree = path.join(root, 'docs/devteam/.kit');
    return {
      base, root, env, dt, ok, kitTree,
      tip: () => { g(['fetch', '-q', 'origin'], root); return g(['rev-parse', 'origin/main'], root); },
      // the main checkout brought up to main after a landing (merge lands on origin and leaves its files
      // as they were), as the supervisor's checkout follows main: what its dashboard then runs
      catchUp: () => { g(['fetch', '-q', 'origin'], root); g(['merge', '-q', '--ff-only', 'origin/main'], root); },
      atMain: (f) => { g(['fetch', '-q', 'origin'], root); try { return g(['show', `origin/main:docs/devteam/${f}`], root); } catch { return null; } },
      current: () => { try { return fs.readlinkSync(path.join(kitTree, 'current')); } catch { return null; } },
      record: (folder) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(kitTree, folder, 'verified.json'), 'utf8')),
      acts: () => JSON.parse(ok(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'merge-chore'),
      findings: () => JSON.parse(ok(['metrics', '--json']).stdout).findings.filter((x) => x.kind === 'package-pin-skipped'),
      // an owner's governance-edit answer, for --approved
      answered: () => {
        const q = ok(['ask', '--question', `Land it? ${crypto.randomBytes(3).toString('hex')}`, '--class', 'governance-edit', '--reasons', 'owner-only', '--recommendation', 'yes']).stdout.trim();
        ok(['answer', q, 'yes', '--from-chat', '--said', 'yes, land it']);
        return q;
      },
      mergeArgs: (tag) => ['merge', '--chore', `devteam-sync-${tag}`, '--title', `chore-devteam-sync-${tag}: sync the kit to ${tag}`, '--body-file', body],
    };
  })();
  const strip = (t) => t.replace(/\n$/, '');
  const pairAt = (dir) => Object.fromEntries(['package.json', 'package-lock.json'].map((f) => { try { return [f, cliRead(fs.readFileSync, fs, path.join(dir, 'docs/devteam', f), 'utf8')]; } catch { return [f, null]; } }));
  const kitFile = (p) => !/^docs\/devteam\/(project|run)\//.test(p) && p.startsWith('docs/devteam/');
  // The copy: every kit file upstream changed since main's upstream_base, byte for byte from the tag
  // ('changed'), or the tag's whole kit over the worktree's ('whole': every tracked kit file the tag
  // lacks is deleted, the pin pair among them, as a copy that replaces docs/devteam/ does); then
  // upstream_base set to the tag.
  function copyKit(w, tag, how = 'changed') {
    const baseTag = JSON.parse(/```json devteam\n([\s\S]*?)\n```/.exec(cliRead(fs.readFileSync, fs, settingsFile(w), 'utf8'))[1]).upstream_base;
    const ls = (args) => g(args, UP.dir).split('\n').filter(Boolean);
    const files = how === 'whole' ? ls(['ls-tree', '-r', '--name-only', tag, '--', 'docs/devteam']).filter(kitFile) : ls(['diff', '--name-only', baseTag, tag, '--', 'docs/devteam']).filter(kitFile);
    if (how === 'whole') {
      const theirs = new Set(files);
      for (const f of g(['ls-files', 'docs/devteam'], w).split('\n').filter(Boolean).filter(kitFile)) if (!theirs.has(f)) g(['rm', '-q', '-f', f], w);
    }
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true });
      fs.writeFileSync(path.join(w, f), execFileSync('git', ['show', `${tag}:${f}`], { cwd: UP.dir, maxBuffer: 256 * 1024 * 1024 }));
    }
    editSettings(w, (s) => ({ ...s, upstream_base: tag }));
  }
  // chore start devteam-sync-<tag>: its worktree, and what the pin said
  function start(tag) {
    const r = H.ok(['chore', 'start', `devteam-sync-${tag}`]);
    const w = r.stdout.trim().split('\n').at(-1);
    assert.ok(fs.existsSync(path.join(w, 'docs/devteam')), `chore start made its worktree (${r.out})`);
    return { w, said: r.stderr };
  }
  const pr = (tag) => H.ok(['chore', 'pr', `devteam-sync-${tag}`, '--title', `sync the kit to ${tag}`]);

  // ---- the dashboard (E2 to E4): under a while loop, as the box runs it (kitHandOver: exit), in a
  // process group of its own that a watcher ends when this test process goes
  const KILLER = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
  const hello = async (port, ms = 5000) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };
  async function dashboard() {
    const port = await freePort();
    const script = path.join(H.root, 'docs/devteam/scripts/devteam.mjs');
    const loop = `while kill -0 ${process.pid} 2>/dev/null && [ -d '${H.root}' ]; do '${process.execPath}' '${script}' dashboard --port ${port}; sleep 1; done`;
    const env = { ...H.env, DEVTEAM_KIT_WATCH_MS: '500', DEVTEAM_TEST: '1', DEVTEAM_MEMORY_RECORD: 'off' };
    const p = spawn('sh', ['-c', loop], { cwd: H.root, env, stdio: 'ignore', detached: true });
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
    const log = () => { try { return cliRead(fs.readFileSync, fs, path.join(H.root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
    const starts = () => log().split('\n').filter((l) => / started (\(kit [\w.]+\) )?on http/.test(l)).map((l) => ({ pid: Number(l.match(/\[(\d+)\]/)?.[1]), line: l }));
    // an install's script run, or a crash (the loop would start it again), is said at once, not left
    // to a timeout or hidden by the next start
    const up = async (what, ms) => within(async () => {
      const r = ranInstall();
      if (r) assert.fail(`${what}: a process ran an install's script (${r.trim()})`);
      const c = /^.*crashed.*$/m.exec(log());
      if (c) assert.fail(`${what}: the dashboard crashed (${c[0].slice(0, 300)})`);
      return (await hello(port))?.kit;
    }, what, ms);
    await up('the looped dashboard with its kit', 120000);
    // what each process the loop started runs: its script and cwd, read while it lives
    const seen = new Map();
    const look = () => { for (const s of starts()) if (!seen.has(s.pid)) { try { seen.set(s.pid, { argv: cliRead(fs.readFileSync, fs, `/proc/${s.pid}/cmdline`, 'utf8').split('\0').filter(Boolean), line: s.line }); } catch {} } };
    const timer = setInterval(look, 100);
    timer.unref();
    return { port, log, starts, seen, look, up, end: async () => { clearInterval(timer); await end(); } };
  }
  return { tmp, reg, ends, scratch, sleep, g, within, MARK, REPO, NAME, VERSIONS, LAYOUT, SRC, packagePinPair, upstream, UP, RAN, ranInstall, regRoot, regDir, startFakeRegistry, integrityOf, folderOf, pairOf, clean, settingsFile, editSettings, H, strip, pairAt, kitFile, copyKit, start, pr, KILLER, hello, dashboard };
}
