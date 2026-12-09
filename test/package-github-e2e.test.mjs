// An instance whose package_source is github syncs from the kit's GitHub releases, end to end (kit-1056;
// DIST-S6, design kit-package-dist revision 4; kit-install@2 and kit-sync@2 as kit-1050 to kit-1055 built
// them). test/package-sync-e2e.test.mjs is the npm case; this file is its GitHub twin. One fixture home
// lives through the whole file, so its tests run in order and each starts where the one before left it (a
// red one leaves the rest red too; read the first). Checks are numbered as in the tickets' specs (G1 to G5,
// kit-1056; G6 and G7, kit-1426: merge's install before the landing takes the pin's own source).
//   the home   bareProject, pushed to a bare origin, forge "git", upstream_base v1.0.0, package_source
//              github in its settings.md, no pin yet; every command runs its own kit as the supervisor,
//              as the supervisor runs a sync: chore start devteam-sync-<tag> (which pins), the copy,
//              chore pr, merge --chore
//   npm-home   G7's second home, the same but package_source npm, sharing the fake registry and its HOME
//              (so its hub, which G6 left at 1.0.5)
//   the box    a second clone of the home's origin, where a dashboard runs: its watcher is the only
//              installer in that checkout (merge installs into the supervisor's), and it sees main move
//              when the test fetches there, as a box's checkout follows main
//   upstream   the kit at v1.0.0 to v1.0.5, each tag on its main, reached through url.insteadOf in the
//              registry's HOME: v1.0.1 to v1.0.4 change governance/quality.md, and v1.0.5 carries the
//              launcher's marker as devteam.mjs's second line
//   GitHub     test/lib/fake-registry.mjs's fake GitHub (on the fake registry's port), copied with a
//              fixture folder of this file's own beside it (its registry/ holds 1.0.0 to 1.0.5, 1.0.5
//              layout 2, each statement naming upstream's commit for its tag), so each release v<version>
//              has its pack and its .sigstore.json bundle, signed by the fake's own test CA
// Ports: +43/44 the box dashboard's hub and base
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS, kit, bareProject, freePort } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-github-e2e-'));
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
  g(['add', '-A'], u);
  g(['commit', '-qm', 'v1.0.0'], u);
  g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
  const script = path.join(u, 'docs/devteam/scripts/devteam.mjs');
  for (const v of VERSIONS.slice(1)) {
    fs.appendFileSync(path.join(u, 'docs/devteam/governance/quality.md'), `\nA rule of v${v}.\n`);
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
// GitHub's releases: test/lib/fake-registry.mjs copied beside a fixture folder of this file's own, which
// it reads as its own (FIXTURES is resolved from the module's path): 1.0.0 to 1.0.5, each a tarball of
// package/package.json and a devteam.mjs (1.0.5 also its cli.mjs and bin), served by its fake GitHub as
// each release's pack, with a bundle signed for it
const regRoot = scratch('registry');
fs.mkdirSync(path.join(regRoot, 'test', 'lib'), { recursive: true });
fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'fake-registry.mjs'), path.join(regRoot, 'test', 'lib', 'fake-registry.mjs'));
const regDir = path.join(regRoot, 'test', 'fixtures', 'kit-install', 'registry');
fs.mkdirSync(regDir, { recursive: true });
for (const v of VERSIONS) {
  const stage = scratch(`package-${v}`);
  const p = path.join(stage, 'package');
  fs.mkdirSync(path.join(p, 'docs', 'devteam', 'scripts'), { recursive: true });
  const two = LAYOUT[v] === 2;
  fs.writeFileSync(path.join(p, 'package.json'), `${JSON.stringify({ name: NAME, version: v, description: 'devteam (a package of test/package-github-e2e.test.mjs)', license: 'MIT', ...(two ? { bin: { devteam: 'docs/devteam/scripts/cli.mjs' } } : {}), devteam: { layout: LAYOUT[v] } }, null, 2)}\n`);
  const said = (f) => `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(RAN)}, \`${v} ${f} \${process.argv.slice(2).join(' ')}\\n\`);\nprocess.exit(3);\n`;
  fs.writeFileSync(path.join(p, 'docs', 'devteam', 'scripts', 'devteam.mjs'), `#!/usr/bin/env node\n${two ? `${MARK}\n` : ''}// devteam ${v}, a package of this test's own: it only says it ran\n${said('devteam.mjs')}`);
  if (two) fs.writeFileSync(path.join(p, 'docs', 'devteam', 'scripts', 'cli.mjs'), `#!/usr/bin/env node\n${said('cli.mjs')}`);
  execFileSync('tar', ['--format=ustar', '-czf', path.join(regDir, `devteam-${v}.tgz`), 'package'], { cwd: stage });
}
fs.writeFileSync(path.join(regDir, 'provenance.json'), `${JSON.stringify(Object.fromEntries(VERSIONS.map((v) => [v, { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${v}`, commit: UP.commits[v] }])), null, 2)}\n`);
const { startFakeRegistry } = await import(pathToFileURL(path.join(regRoot, 'test', 'lib', 'fake-registry.mjs')).href);
const integrityOf = (v) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(regDir, `devteam-${v}.tgz`))).digest('base64')}`;
const folderOf = (v) => `${v}-${Buffer.from(integrityOf(v).slice(7), 'base64').toString('hex').slice(0, 12)}`;
const PACK = (v) => `sanctuarycomputer-devteam-${v}.tgz`;
const URL_OF = (v) => `https://github.com/${REPO}/releases/download/v${v}/${PACK(v)}`;
// the GitHub form of the pin (kit-install@2); spread: an object made in the vm's context has another
// prototype, which deepEqual tells apart
const pairOf = (v) => ({ ...packagePinPair({ name: NAME, version: v, integrity: integrityOf(v), resolved: URL_OF(v), layout: LAYOUT[v] }) });

// ---- the home ---------------------------------------------------------------------------------
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k) && !/^TMUX(_PANE)?$/.test(k)));
const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
const editSettings = (root, fn) => {
  const f = settingsFile(root);
  const t = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
  fs.writeFileSync(f, t.replace(m[1], JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
};
reg = await startFakeRegistry();
fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
// a home whose main has the given package_source (G1 to G6's is github; G7's, a second home, npm)
function home(label, source) {
  const base = scratch(label);
  const origin = path.join(base, 'origin.git');
  const root = bareProject(base, 'synced');
  editSettings(root, (s) => ({ ...s, forge: 'git', upstream_base: 'v1.0.0', package_source: source }));
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  g(['remote', 'add', 'origin', origin], root);
  g(['add', '-A'], root);
  g(['commit', '-qm', `init at v1.0.0, package_source ${source}, no pin`], root);
  g(['push', '-q', 'origin', 'main'], root);
  const env = { ...reg.env(clean()), DEVTEAM_HUB_PORT: String(PORTS + 43), DEVTEAM_PORT_BASE: String(PORTS + 44), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  const run = (cwd, args, extra = {}) => {
    const r = spawnSync(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env: { ...env, DEVTEAM_ROLE: 'supervisor', ...extra }, encoding: 'utf8', timeout: 120000 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
  };
  const dt = (args, { cwd = root, extra = {} } = {}) => run(cwd, args, extra);
  const ok = (args, o) => { const r = dt(args, o); assert.equal(r.status, 0, `${args.join(' ')}: ${r.out}`); return r; };
  const body = path.join(base, 'body.md');
  fs.writeFileSync(body, 'A kit sync.\n\n## One-way doors\n\nNone.\n');
  // the box: a second clone of origin, where the dashboard runs
  const box = path.join(base, 'box');
  g(['clone', '-q', origin, box], base);
  const tree = (r) => path.join(r, 'docs/devteam/.kit');
  const kitAt = (r) => ({
    current: () => { try { return fs.readlinkSync(path.join(tree(r), 'current')); } catch { return null; } },
    folders: () => { try { return fs.readdirSync(tree(r)).filter((x) => /^\d+\.\d+\.\d+-[0-9a-f]{12}$/.test(x)).sort(); } catch { return []; } },
    record: (folder) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(tree(r), folder, 'verified.json'), 'utf8')),
    status: () => { const s = run(r, ['package', 'status', '--json']); assert.equal(s.status, 0, `package status in ${r}: ${s.out}`); return JSON.parse(s.stdout); },
    statusText: () => run(r, ['package', 'status']).stdout,
  });
  return {
    base, root, box, env, dt, ok, sup: kitAt(root), boxKit: kitAt(box),
    tip: () => { g(['fetch', '-q', 'origin'], root); return g(['rev-parse', 'origin/main'], root); },
    // the main checkout brought up to main after a landing, as the supervisor's checkout follows main
    catchUp: () => { g(['fetch', '-q', 'origin'], root); g(['merge', '-q', '--ff-only', 'origin/main'], root); },
    // the box's checkout learns of main's move (its origin/main, which its watcher reads)
    boxFetch: () => g(['fetch', '-q', 'origin'], box),
    atMain: (f) => { g(['fetch', '-q', 'origin'], root); try { return g(['show', `origin/main:docs/devteam/${f}`], root); } catch { return null; } },
    acts: () => JSON.parse(ok(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'merge-chore'),
    findings: () => JSON.parse(ok(['metrics', '--json']).stdout).findings.filter((x) => x.kind === 'package-pin-skipped'),
    observations: () => JSON.parse(ok(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'package-pin-skipped'),
    mergeArgs: (tag) => ['merge', '--chore', `devteam-sync-${tag}`, '--title', `chore-devteam-sync-${tag}: sync the kit to ${tag}`, '--body-file', body],
  };
}
const H = home('home', 'github');
const strip = (t) => t.replace(/\n$/, '');
const pairAt = (dir) => Object.fromEntries(['package.json', 'package-lock.json'].map((f) => { try { return [f, cliRead(fs.readFileSync, fs, path.join(dir, 'docs/devteam', f), 'utf8')]; } catch { return [f, null]; } }));
const kitFile = (p) => !/^docs\/devteam\/(project|run)\//.test(p) && p.startsWith('docs/devteam/');
// The copy: every kit file upstream changed since the worktree's upstream_base, byte for byte from the
// tag; then upstream_base set to the tag
function copyKit(w, tag) {
  const baseTag = JSON.parse(/```json devteam\n([\s\S]*?)\n```/.exec(cliRead(fs.readFileSync, fs, settingsFile(w), 'utf8'))[1]).upstream_base;
  const files = g(['diff', '--name-only', baseTag, tag, '--', 'docs/devteam'], UP.dir).split('\n').filter(Boolean).filter(kitFile);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(w, f)), { recursive: true });
    fs.writeFileSync(path.join(w, f), execFileSync('git', ['show', `${tag}:${f}`], { cwd: UP.dir, maxBuffer: 256 * 1024 * 1024 }));
  }
  editSettings(w, (s) => ({ ...s, upstream_base: tag }));
}
// chore start devteam-sync-<tag>: its worktree, and what the pin said
function start(tag, h = H) {
  const r = h.ok(['chore', 'start', `devteam-sync-${tag}`]);
  const w = r.stdout.trim().split('\n').at(-1);
  assert.ok(fs.existsSync(path.join(w, 'docs/devteam')), `chore start made its worktree (${r.out})`);
  return { w, said: r.stderr };
}
const pr = (tag, h = H) => h.ok(['chore', 'pr', `devteam-sync-${tag}`, '--title', `sync the kit to ${tag}`]);
// a sync started, its pin written from GitHub, copied and put up as a PR
function pinnedSync(tag) {
  const S = start(tag);
  assert.match(S.said, new RegExp(`package pin ${tag.replace(/\./g, '\\.')}: pinned @sanctuarycomputer/devteam@${tag.slice(1).replace(/\./g, '\\.')} \\(layout ${LAYOUT[tag.slice(1)]}, sha512-[^\\n]* from ${URL_OF(tag.slice(1)).replace(/[./]/g, '\\$&')}`), `${tag} chore start pinned it from its GitHub release`);
  assert.deepEqual(pairAt(S.w), pairOf(tag.slice(1)), `${tag} the worktree's pair is the GitHub form for ${tag}`);
  copyKit(S.w, tag);
  pr(tag);
  return S;
}
// the release downloads asked of the fake GitHub (github.com's path, each fetch's first request) since a
// count of its requests
const ghAsked = (from = 0) => reg.requests().slice(from).map((q) => q.url).filter((u) => u.startsWith(`/${REPO}/releases/download/`));

// ---- the box's dashboard: in a process group of its own that a watcher ends when this test process goes
const KILLER = `const g = Number(process.argv[1]); const end = () => { try { process.kill(-g, 'SIGKILL'); } catch {} process.exit(0); };
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
const hello = async (port, ms = 5000) => { try { const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(ms) }); return r.ok ? await r.json() : null; } catch { return null; } };
let D = null;
async function dashboard(root) {
  const port = await freePort();
  const env = { ...H.env, DEVTEAM_KIT_WATCH_MS: '500', DEVTEAM_TEST: '1' };
  const p = spawn(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'dashboard', '--port', String(port)], { cwd: root, env, stdio: 'ignore', detached: true });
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
  const log = () => { try { return cliRead(fs.readFileSync, fs, path.join(root, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
  const up = async (what, ms) => within(async () => {
    const c = /^.*crashed.*$/m.exec(log());
    if (c) assert.fail(`${what}: the dashboard crashed (${c[0].slice(0, 300)})`);
    return (await hello(port))?.kit;
  }, what, ms);
  await up("the box's dashboard with its kit", 120000);
  return { port, log, up, end };
}

test("G1 v1.0.1: chore start pins it from GitHub, merge verifies and lands it, the box's watcher installs it with a verified.json, and package status names GitHub", { timeout: 240000 }, async () => {
  D = await dashboard(H.box);
  pinnedSync('v1.0.1');
  const asked = reg.requests().length;
  // kit-1057: chore start's pin asked npm only view of the version it pinned, once
  const calls = reg.calls().length;
  assert.deepEqual(reg.calls().map((c) => c.argv.slice(0, 3).join(' ')), [`view ${NAME}@1.0.1 --json`], `G1 before the merge npm ran only the pin's check, view ${NAME}@1.0.1, once`);
  const r = H.dt(H.mergeArgs('v1.0.1'));
  assert.equal(r.status, 0, `G1 the sync merges: ${r.out}`);
  H.catchUp();
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.1 \(layout 1\) is the registry's, with its provenance; it installs after the merge/, 'G1 merge verified the pin');
  assert.equal(H.atMain('package.json'), strip(pairOf('1.0.1')['package.json']), "G1 the pin landed: main's package.json");
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.1')['package-lock.json']), "G1 the pin landed: main's package-lock.json, GitHub's form");
  // it all came from GitHub: during the merge, the pack and its bundle asked for twice each (merge's check,
  // then its install after the landing), and npm never asked for a manifest
  const got = ghAsked(asked);
  const count = (f) => got.filter((u) => u === `/${REPO}/releases/download/v1.0.1/${f}`).length;
  assert.deepEqual([count(PACK('1.0.1')), count(`${PACK('1.0.1')}.sigstore.json`)], [2, 2], `G1 merge fetched the release's pack and bundle for its check and its install (${got.join(' ')})`);
  assert.ok(!reg.calls().slice(calls).some((c) => c.argv.includes('view')), `G1 npm view was never run during the merge (${reg.calls().slice(calls).map((c) => c.argv.join(' ')).join(' | ')})`);
  assert.equal(H.sup.current(), folderOf('1.0.1'), "G1 the supervisor's checkout: merge installed it");
  // the box: nothing until it sees main move, then its watcher installs main's pin
  assert.deepEqual(H.boxKit.folders(), [], "G1 the box has no install before it sees main's pin");
  H.boxFetch();
  await within(() => H.boxKit.current() === folderOf('1.0.1'), "G1 the box's .kit/current names 1.0.1", 90000).catch((e) => { throw new Error(`${e.message}; its log ends:\n${D.log().slice(-2000)}`); });
  assert.match(D.log(), /kit watch: installing main's pin @sanctuarycomputer\/devteam@1\.0\.1 \(package install\)/, "G1 the box's watcher ran the install");
  await within(() => /kit watch: package install: installed @sanctuarycomputer\/devteam@1\.0\.1 \(layout 1\) in docs\/devteam\/\.kit\/1\.0\.1-[0-9a-f]{12}, verified; current was nothing/.test(D.log()), "G1 the box's watcher said it installed and verified it", 30000);
  const rec = H.boxKit.record(folderOf('1.0.1'));
  assert.deepEqual([rec.version, rec.layout, rec.integrity, rec.integrity_ok, rec.provenance_ok, rec.provenance.repo, rec.provenance.ref, rec.provenance.commit], ['1.0.1', 1, integrityOf('1.0.1'), true, true, REPO, 'refs/tags/v1.0.1', UP.commits['1.0.1']], "G1 the box's verified.json");
  for (const [where, k] of [['supervisor', H.sup], ['box', H.boxKit]]) {
    const st = k.status();
    assert.equal(st.pin?.version, '1.0.1', `G1 package status (${where}): the pin`);
    assert.deepEqual(st.pin_source, { source: 'github', repo: REPO }, `G1 package status (${where}): the pin's source is GitHub`);
    assert.equal(st.kit.current, folderOf('1.0.1'), `G1 package status (${where}): current`);
    const i = st.kit.installs.find((x) => x.folder === folderOf('1.0.1'));
    assert.ok(i?.verified, `G1 package status (${where}): verified`);
    assert.deepEqual(i.source, { source: 'github', repo: REPO }, `G1 package status (${where}): the install's source is GitHub`);
    assert.match(k.statusText(), /pin: @sanctuarycomputer\/devteam@1\.0\.1 \(layout 1, sha512-[^\n]*\), from GitHub's release of sanctuarycomputer\/devteam\n[\s\S]*1\.0\.1-[0-9a-f]{12}: verified [^\n]*, from GitHub's release of sanctuarycomputer\/devteam/, `G1 package status (${where}) says GitHub in words`);
  }
  assert.ok(H.acts().at(-1)?.what.includes(`; pin ${NAME}@1.0.1 ${integrityOf('1.0.1')}`), 'G1 the merge act holds the version and integrity');
  assert.equal(ranInstall(), null, "G1 nothing ran an install's script");
});

test('G2 v1.0.2 against a replaced asset (another sha512, its own valid bundle) is refused at merge, naming the sha512; current stays', { timeout: 240000 }, async () => {
  const before = H.tip();
  pinnedSync('v1.0.2');
  await reg.githubFail('replaced');
  let r;
  try { r = H.dt(H.mergeArgs('v1.0.2')); } finally { await reg.githubFail(null); }
  // what was installed first, so a merge that went on is still caught installing the replaced bytes
  assert.equal(H.sup.current(), folderOf('1.0.1'), "G2 the supervisor's current still names 1.0.1");
  assert.deepEqual(H.sup.folders(), [folderOf('1.0.1')], 'G2 nothing installed in the supervisor checkout');
  assert.notEqual(r.status, 0, `G2 refused: ${r.out}`);
  assert.match(r.out, /the pin @sanctuarycomputer\/devteam@1\.0\.2 differs from its GitHub release \(https:\/\/github\.com\/sanctuarycomputer\/devteam\/releases\/download\/v1\.0\.2\/sanctuarycomputer-devteam-1\.0\.2\.tgz\): its sha512 is sha512-\S+, not the pin's sha512-\S+; it is never merged \(a tampering signal\)/, 'G2 refused, naming the sha512');
  assert.equal(H.tip(), before, 'G2 nothing landed');
});

// GitHub unreachable two ways: the whole port down (FAILURES' unreachable: every connection reset, npm's
// registry too), and GitHub alone answering 429 (rate-limited, the design's unreachable) while npm's
// registry answers, so an install that fell back to npm would be seen installing
test('G3 v1.0.3 with GitHub unreachable: chore start goes on unpinned; pinned once it answers, the layout-1 sync merges while it is unreachable with a package-pin-skipped finding, and nothing is installed, by merge or by the box', { timeout: 240000 }, async () => {
  const sup = H.sup.folders(), box = H.boxKit.folders();
  await reg.fail('unreachable');
  let S;
  try { S = start('v1.0.3'); } finally { await reg.fail(null); }
  assert.match(S.said, /package pin v1\.0\.3: skipped \(unreachable\): [^\n]*left as they were/, 'G3 chore start: the pin skipped as unreachable, the chore started');
  assert.deepEqual(pairAt(S.w), pairOf('1.0.1'), "G3 the worktree keeps main's pin");
  const f = H.findings().find((x) => JSON.stringify(x).includes('v1.0.3'));
  assert.ok(f && /unreachable/.test(JSON.stringify(f)), `G3 a package-pin-skipped finding names v1.0.3 and why (${JSON.stringify(H.findings())})`);
  // the fix the finding names, once GitHub answers
  H.ok(['package', 'pin', 'v1.0.3'], { cwd: S.w });
  assert.deepEqual(pairAt(S.w), pairOf('1.0.3'), 'G3 package pin wrote the GitHub form for 1.0.3');
  copyKit(S.w, 'v1.0.3');
  pr('v1.0.3');
  const lines = D.log().split('\n').length;
  await reg.githubFail('rate-limited');
  try {
    const r = H.dt(H.mergeArgs('v1.0.3'));
    H.catchUp();
    // nothing installed first, so a merge refused by a mutation is still caught installing
    assert.deepEqual([H.sup.current(), H.sup.folders()], [folderOf('1.0.1'), sup], 'G3 nothing installed in the supervisor checkout');
    assert.equal(r.status, 0, `G3 an unreachable GitHub never blocks a layout-1 sync: ${r.out}`);
    assert.match(r.stderr, /pin: can't verify @sanctuarycomputer\/devteam@1\.0\.3 \(unreachable\)/, 'G3 merge: a skip named unreachable');
    assert.match(r.stdout, /merged chore-devteam-sync-v1\.0\.3/, 'G3 merged');
    assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.3')['package-lock.json']), 'G3 main pins 1.0.3, unverified');
    assert.ok(H.observations().some((o) => o.subject === 'package:v1.0.3' && /the pin check of @sanctuarycomputer\/devteam@1\.0\.3 was skipped \(unreachable\)/.test(o.detail)), "G3 merge's package-pin-skipped observation names the skipped check");
    // the box, GitHub still unreachable: its watcher tries main's new pin, and installs nothing
    H.boxFetch();
    await within(() => /kit watch: package install failed for @sanctuarycomputer\/devteam@1\.0\.3 \([^\n]*unreachable/.test(D.log().split('\n').slice(lines - 1).join('\n')), "G3 the box's watcher tried main's new pin and found GitHub unreachable", 60000).catch((e) => { throw new Error(`${e.message}; its log ends:\n${D.log().slice(-2000)}`); });
    assert.deepEqual([H.boxKit.current(), H.boxKit.folders()], [folderOf('1.0.1'), box], 'G3 nothing installed on the box');
  } finally { await reg.githubFail(null); }
  await D.up("G3 the box's dashboard answers", 30000);
  assert.doesNotMatch(D.log(), /crashed/, "G3 the box's dashboard never crashed");
  await D.end();
});

test("G4 v1.0.4 (layout 1) whose bundle is gone at merge: a skip (unpublished), so the sync merges with a finding, and the install after it installs nothing", { timeout: 240000 }, async () => {
  const sup = H.sup.folders();
  pinnedSync('v1.0.4');
  await reg.githubFail('no-bundle');
  let r;
  try { r = H.dt(H.mergeArgs('v1.0.4')); } finally { await reg.githubFail(null); }
  assert.deepEqual([H.sup.current(), H.sup.folders()], [folderOf('1.0.1'), sup], 'G4 nothing installed: current still names 1.0.1');
  assert.equal(r.status, 0, `G4 a layout-1 pin with no bundle merges (kit-1055 H6): ${r.out}`);
  assert.match(r.stderr, /pin: can't verify @sanctuarycomputer\/devteam@1\.0\.4 \(unpublished\): the pack's bundle is not on the release/, 'G4 a skip named unpublished, naming the bundle');
  assert.match(r.stderr, /merged, but the install of @sanctuarycomputer\/devteam@1\.0\.4 after the merge did not finish/, 'G4 the install after the merge did not finish');
  H.catchUp();
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.4')['package-lock.json']), 'G4 main pins 1.0.4');
  assert.ok(H.observations().some((o) => o.subject === 'package:v1.0.4' && /the pin check of @sanctuarycomputer\/devteam@1\.0\.4 was skipped \(unpublished\)/.test(o.detail)), "G4 merge's package-pin-skipped observation names the skipped check");
});

test('G5 v1.0.5 (layout 2) whose bundle is gone at merge is refused, naming unpublished and the bundle; current and the hub stay as they were', { timeout: 240000 }, async () => {
  const before = H.tip();
  const sup = H.sup.folders();
  pinnedSync('v1.0.5');
  await reg.githubFail('no-bundle');
  let r;
  try { r = H.dt(H.mergeArgs('v1.0.5')); } finally { await reg.githubFail(null); }
  assert.deepEqual([H.sup.current(), H.sup.folders()], [folderOf('1.0.1'), sup], 'G5 nothing installed: current still names 1.0.1');
  assert.equal(fs.existsSync(path.join(reg.home, '.devteam', 'hub', 'current')), false, "G5 the hub has no current");
  assert.notEqual(r.status, 0, `G5 refused: ${r.out}`);
  assert.match(r.out, /can't verify the layout-2 pin @sanctuarycomputer\/devteam@1\.0\.5 \(unpublished\): the pack's bundle is not on the release[^\n]*; from layout 2 a pin merges only verified/, 'G5 refused, naming unpublished and the bundle');
  assert.equal(H.tip(), before, 'G5 nothing landed');
  assert.equal(ranInstall(), null, "G5 nothing ran an install's script");
});

// kit-1426: merge's install of a layout-2 pin before the landing takes its source from the pin's own
// resolved (a GitHub release asset: github; else npm), so a GitHub-sourced instance never asks npm
// npm's registry paths: a manifest or tarball (/@scope…) or an attestation (/-/npm/…); GitHub's are /<repo>/…
const npmAsked = (from = 0) => reg.requests().slice(from).map((q) => q.url).filter((u) => u.startsWith('/@') || u.startsWith('/-/npm/'));
const installedLine = (v, root) => new RegExp(`package install: installed @sanctuarycomputer/devteam@${v.replace(/\./g, '\\.')} into ${path.join(fs.realpathSync(root), 'docs/devteam/.kit').replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}/${v.replace(/\./g, '\\.')}-[0-9a-f]{12} \\(layout 2\\), verified`);

test('G6 v1.0.5 (layout 2) merges once its bundle is back: the install before the merge asks only GitHub, never npm, and the kit it installs is GitHub-sourced', { timeout: 240000 }, async () => {
  const asked = reg.requests().length, calls = reg.calls().length;
  const r = H.dt(H.mergeArgs('v1.0.5'));
  assert.equal(r.status, 0, `G6 the sync merges: ${r.out}`);
  H.catchUp();
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.5 \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'G6 merge verified the strict pin, to install before the merge');
  assert.deepEqual(npmAsked(asked), [], 'G6 the merge, its install before the landing included, asked npm\'s registry nothing (no manifest, tarball or attestation)');
  assert.deepEqual(reg.calls().slice(calls).filter((c) => c.argv[0] === 'view').map((c) => c.argv.join(' ')), [], 'G6 npm view was never run during the merge');
  assert.match(r.stdout, installedLine('1.0.5', H.root), 'G6 merge installed 1.0.5 into its folder before the landing');
  assert.equal(H.atMain('package-lock.json'), strip(pairOf('1.0.5')['package-lock.json']), "G6 the pin landed: main's package-lock.json, GitHub's form");
  assert.equal(H.sup.current(), folderOf('1.0.5'), "G6 the supervisor's current names 1.0.5");
  const i = H.sup.status().kit.installs.find((x) => x.folder === folderOf('1.0.5'));
  assert.ok(i?.verified, 'G6 the install is verified');
  assert.deepEqual(i.source, { source: 'github', repo: REPO }, "G6 the install's source is GitHub");
  assert.equal(ranInstall(), null, "G6 nothing ran an install's script");
});

test('G7 a second home on package_source npm: its v1.0.5 sync (layout 2, npm-form pin) still installs from npm before the merge, and asks GitHub for no release', { timeout: 240000 }, async () => {
  const N = home('npm-home', 'npm');
  const NPM_URL = `https://registry.npmjs.org/${NAME}/-/devteam-1.0.5.tgz`;
  const S = start('v1.0.5', N);
  assert.match(S.said, /package pin v1\.0\.5: pinned @sanctuarycomputer\/devteam@1\.0\.5 \(layout 2, sha512-/, 'G7 chore start pinned 1.0.5');
  assert.deepEqual(pairAt(S.w), { ...packagePinPair({ name: NAME, version: '1.0.5', integrity: integrityOf('1.0.5'), resolved: NPM_URL, layout: 2 }) }, "G7 the worktree's pair is npm's form for 1.0.5");
  copyKit(S.w, 'v1.0.5');
  pr('v1.0.5', N);
  const asked = reg.requests().length;
  const r = N.dt(N.mergeArgs('v1.0.5'));
  assert.equal(r.status, 0, `G7 the sync merges: ${r.out}`);
  N.catchUp();
  assert.match(r.stdout, /pin: @sanctuarycomputer\/devteam@1\.0\.5 \(layout 2\) is the registry's, with its provenance; it installs before the merge/, 'G7 merge verified the strict pin, to install before the merge');
  assert.deepEqual(ghAsked(asked), [], 'G7 the merge, its install before the landing included, asked GitHub for no release file');
  assert.ok(npmAsked(asked).includes(`/${NAME}/-/devteam-1.0.5.tgz`), `G7 the install fetched npm's tarball (${npmAsked(asked).join(' ')})`);
  assert.match(r.stdout, installedLine('1.0.5', N.root), 'G7 merge installed 1.0.5 into its folder before the landing');
  assert.equal(N.sup.current(), folderOf('1.0.5'), "G7 the home's current names 1.0.5");
  const i = N.sup.status().kit.installs.find((x) => x.folder === folderOf('1.0.5'));
  assert.ok(i?.verified, 'G7 the install is verified');
  assert.deepEqual(i.source, { source: 'npm' }, "G7 the install's source is npm");
  assert.equal(ranInstall(), null, "G7 nothing ran an install's script");
});
