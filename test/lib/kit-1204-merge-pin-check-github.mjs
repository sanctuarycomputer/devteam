// kit-1204: the module-level code of test/merge-pin-check-github.test.mjs (its :25 to :174, and craft at :209 to :229), moved as written into setup(): each part
// calls it, so each gets its own temp folder, upstream, registries and shared ghMain() instance.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync, spawnSync, spawn } from 'node:child_process';
import vm from 'node:vm';
import { kit, bareProject } from './kit.mjs';
import { oldLayout } from './old-layout.mjs';
import { startFakeRegistry, FIXTURES, NAME, GITHUB_REPO, packName, releaseUrl } from './fake-registry.mjs';
import { cliRead } from './cli-source.mjs';

export function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-merge-pin-gh-'));
  const regs = [];
  after(async () => {
    for (const r of regs) await r.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const MARK = '// devteam-launcher: kit-package@1';
  const LAYOUT = { '0.99.0': 1, '0.100.0': 1, '0.101.0': 1, '1.0.0': 2 };
  const integrityOf = (version) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))).digest('base64')}`;
  const folderOf = (version) => `${version}-${Buffer.from(integrityOf(version).slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  // packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
  const packagePinPair = (() => {
    const a = SRC.indexOf('\nfunction packagePinPair(');
    return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  })();
  const pairOf = (version, layout = LAYOUT[version]) => packagePinPair({ name: NAME, version, integrity: integrityOf(version), resolved: `https://registry.npmjs.org/${NAME}/-/devteam-${version}.tgz`, layout });
  // the GitHub form of a pin (kit-install@2): the release asset of repo, these bytes' sha512
  const sri = (b) => `sha512-${crypto.createHash('sha512').update(b).digest('base64')}`;
  const ghPairOf = (version, { layout = LAYOUT[version], repo = GITHUB_REPO, bytes = null } = {}) => packagePinPair({ name: NAME, version, integrity: bytes ? sri(bytes) : integrityOf(version), resolved: releaseUrl(repo, version, packName(NAME, version)), layout });

  // upstream: the kit at v0.100.0, v0.101.0 (governance/quality.md changed) and v1.0.0 (the launcher's
  // marker as devteam.mjs's second line, and quality.md again), each tagged on its main
  function upstream() {
    const u = path.join(scratch('upstream'), 'devteam');
    fs.mkdirSync(u);
    g(['init', '-q', '-b', 'main'], u);
    fs.cpSync(kit, path.join(u, 'docs/devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
    // in the split tree the kit copied is the launcher: v0.100.0 and v0.101.0 are layout 1, so their kit is an old-layout one (kit-1859)
    oldLayout(u);
    g(['add', '-A'], u);
    g(['commit', '-qm', 'v0.100.0'], u);
    g(['tag', '-a', 'v0.100.0', '-m', '0.100.0'], u);
    fs.appendFileSync(path.join(u, 'docs/devteam/governance/quality.md'), '\nA rule of v0.101.0.\n');
    g(['commit', '-qam', 'v0.101.0'], u);
    g(['tag', '-a', 'v0.101.0', '-m', '0.101.0'], u);
    const script = path.join(u, 'docs/devteam/scripts/devteam.mjs');
    const lines = cliRead(fs.readFileSync, fs, script, 'utf8').split('\n');
    lines[1] = MARK;
    fs.writeFileSync(script, lines.join('\n'));
    fs.appendFileSync(path.join(u, 'docs/devteam/governance/quality.md'), '\nA rule of v1.0.0.\n');
    g(['commit', '-qam', 'v1.0.0'], u);
    g(['tag', '-a', 'v1.0.0', '-m', '1.0.0'], u);
    const sha = (r) => g(['rev-parse', `${r}^{commit}`], u);
    return { dir: u, commits: { '0.100.0': sha('v0.100.0'), '0.101.0': sha('v0.101.0'), '1.0.0': sha('v1.0.0') } };
  }
  const UP = upstream();
  // an upstream that never answers (git's ext transport, a sleep that holds the pipe) and one that isn't there
  const HANG = path.join(scratch('hang'), 'hang.sh');
  fs.writeFileSync(HANG, '#!/bin/sh\nexec sleep 90 2>/dev/null\n', { mode: 0o755 });
  const upFile = (tag, f) => execFileSync('git', ['show', `${tag}:docs/devteam/${f}`], { cwd: UP.dir, maxBuffer: 256 * 1024 * 1024 });
  const clean = () => {
    const e = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k)));
    e.DEVTEAM_HUB_PORT = '4999';
    return e;
  };
  const settingsFile = (root) => path.join(root, 'docs/devteam/project/settings.md');
  const editSettings = (root, fn) => {
    const f = settingsFile(root);
    const t = cliRead(fs.readFileSync, fs, f, 'utf8');
    const m = /```json devteam\n([\s\S]*?)\n```/.exec(t);
    fs.writeFileSync(f, t.replace(m[1], JSON.stringify(fn(JSON.parse(m[1])), null, 2)));
  };
  const writePair = (dir, pair) => { for (const [f, text] of Object.entries(pair)) fs.writeFileSync(path.join(dir, 'docs/devteam', f), text); };

  // A fixture instance, as the file's header says. dt runs its kit as the supervisor.
  // source sets main's package_source (kit-install@2; null leaves it unset: kit-1975); mainPin is a version (its
  // npm-form pair) or a pair of the test's own.
  async function instance(name, { fail = null, mainPin = '0.100.0', mainBase = 'v0.100.0', upstream = null, source = null } = {}) {
    const base = scratch(name);
    const origin = path.join(base, 'origin.git');
    const root = bareProject(base, 'pkg');
    // main's own kit is the single file, as at the source, whatever mainPin names: in the split tree it is an old-layout one (kit-1859)
    oldLayout(root);
    editSettings(root, (s) => ({ ...s, forge: 'git', upstream_base: mainBase, ...(upstream ? { upstream_repo: upstream } : {}), ...(source !== null ? { package_source: source } : {}) }));
    writePair(root, typeof mainPin === 'string' ? pairOf(mainPin) : mainPin);
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    g(['remote', 'add', 'origin', origin], root);
    g(['add', '-A'], root);
    g(['commit', '-qm', 'init, pinned'], root);
    g(['push', '-q', 'origin', 'main'], root);
    const reg = await startFakeRegistry({ commits: UP.commits });
    regs.push(reg);
    if (fail) await reg.fail(fail);
    fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[user]\n\temail = t@t\n\tname = t\n[commit]\n\tgpgsign = false\n[url "${UP.dir}"]\n\tinsteadOf = https://github.com/sanctuarycomputer/devteam.git\n\tinsteadOf = https://github.com/someone-else/devteam.git\n[url "${path.join(base, 'gone')}"]\n\tinsteadOf = https://github.com/gone/devteam.git\n[protocol "ext"]\n\tallow = always\n[url "ext::${HANG}"]\n\tinsteadOf = https://github.com/slow/devteam.git\n`);
    const env = { ...reg.env(clean()), DEVTEAM_ROLE: 'supervisor' };
    const f = path.join(root, 'docs/devteam/scripts/devteam.mjs');
    const dt = (args, extra = {}) => {
      const r = spawnSync(process.execPath, [f, ...args], { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', timeout: 600000 });
      return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
    };
    const ok = (args, extra) => { const r = dt(args, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.out}`); return r; };
    // dt without blocking this process, for a server of the test's own in it
    const dtAsync = (args, extra = {}) => new Promise((resolve) => {
      const c = spawn(process.execPath, [f, ...args], { cwd: root, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '', stderr = '';
      c.stdout.on('data', (d) => { stdout += d; });
      c.stderr.on('data', (d) => { stderr += d; });
      const t = setTimeout(() => c.kill('SIGKILL'), 280000);
      c.on('close', (status) => { clearTimeout(t); resolve({ status, stdout, stderr, out: `${stdout}${stderr}` }); });
    });
    const body = path.join(base, 'body.md');
    fs.writeFileSync(body, 'A chore.\n\n## One-way doors\n\nNone.\n');
    // a chore PR off main: kit files copied from a tag, upstream_base set, the pin given as a version
    // (its pair), 'delete', or a pair of the test's own; edit(worktree) for anything else; pushed
    const pr = (slug, { tag = null, files = [], set = undefined, pin = undefined, edit = null } = {}) => {
      const w = path.join(base, `wt-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, w, 'origin/main'], root);
      for (const file of files) fs.writeFileSync(path.join(w, 'docs/devteam', file), upFile(tag, file));
      if (set !== undefined) editSettings(w, (s) => ({ ...s, upstream_base: set }));
      if (pin === 'delete') { g(['rm', '-q', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], w); } else if (typeof pin === 'string') writePair(w, pairOf(pin)); else if (pin) writePair(w, pin);
      if (edit) edit(w);
      g(['add', '-A'], w);
      g(['commit', '-qm', slug], w);
      g(['push', '-q', '-f', 'origin', `chore-${slug}`], w);
      return { w, sha: g(['rev-parse', 'HEAD'], w), args: ['merge', '--chore', slug, '--title', `chore-${slug}: ${slug}`, '--body-file', body] };
    };
    // an owner's governance-edit answer, for a chore that changes kit files outside a sync
    const answered = () => {
      const q = ok(['ask', '--question', `Land it? ${crypto.randomBytes(3).toString('hex')}`, '--class', 'governance-edit', '--reasons', 'owner-only', '--recommendation', 'yes']).stdout.trim();
      ok(['answer', q, 'yes', '--from-chat', '--said', 'yes, land it']);
      return q;
    };
    const tip = () => { g(['fetch', '-q', 'origin'], root); return g(['rev-parse', 'origin/main'], root); };
    const acts = () => JSON.parse(ok(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'merge-chore');
    const kitTree = path.join(root, 'docs/devteam/.kit');
    const current = () => { try { return fs.readlinkSync(path.join(kitTree, 'current')); } catch { return null; } };
    const findings = () => JSON.parse(ok(['metrics', '--json']).stdout).findings.filter((x) => x.kind === 'package-pin-skipped');
    return { root, reg, env, dt, dtAsync, ok, pr, answered, tip, acts, kitTree, current, findings };
  }
  const sync = (I, tag, opts = {}) => I.pr(`devteam-sync-${tag}`, { tag, files: ['governance/quality.md', ...(tag === 'v1.0.0' ? ['scripts/devteam.mjs'] : [])], set: tag, pin: tag.slice(1), ...opts });

  const ghPath = (version, file = packName(NAME, version), repo = GITHUB_REPO) => `/${repo}/releases/download/v${version}/${file}`;
  // what a run asked: the pack's and the bundle's github.com URLs, and npm view
  const asked = (I, from = 0) => {
    const q = I.reg.requests().slice(from.q ?? 0).map((x) => x.url);
    return { pack: (v) => q.filter((u) => u === ghPath(v)).length, bundle: (v) => q.filter((u) => u === ghPath(v, `${packName(NAME, v)}.sigstore.json`)).length, github: q.filter((u) => u.includes('/releases/download/') || u.startsWith('/-/githubusercontent/')).length, views: I.reg.calls().slice(from.c ?? 0).filter((c) => c.argv[0] === 'view').length };
  };
  const mark = (I) => ({ q: I.reg.requests().length, c: I.reg.calls().length });
  // one instance of main's package_source github for H1, H3 and H6, made by the first of them to run, and
  // its sync to v0.101.0 with the GitHub-form pin (their other PRs' slugs differ). Each resets the fake's
  // switched failures as it starts. H2 and H4 keep their own: their syncs to v1.0.0 and v0.101.0 pin
  // other pairs on the same branch names.
  let shared = null;
  const ghMain = async () => {
    if (!shared) { const I = await instance('h-gh', { source: 'github' }); shared = { I, S: sync(I, 'v0.101.0', { pin: ghPairOf('0.101.0') }) }; }
    await shared.I.reg.githubFail(null);
    await shared.I.reg.fail(null);
    return shared;
  };
  const ghDiffers = /differs from its GitHub release \(https:\/\/github\.com\/sanctuarycomputer\/devteam\/releases\/download\/v0\.101\.0\/sanctuarycomputer-devteam-0\.101\.0\.tgz\): /;

  // a fixture pack (version's, 0.101.0 unless named) whose package/package.json is edit(its manifest), its description dropped
  // and the JSON padded with spaces to the entry's own size, so every tar header stays node-tar's own
  // (test/package-pin.test.mjs's craft)
  function craft(edit, version = '0.101.0') {
    const tar = Buffer.from(zlib.gunzipSync(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))));
    for (let o = 0; o + 512 <= tar.length;) {
      const h = tar.subarray(o, o + 512);
      if (h.every((b) => b === 0)) break;
      const name = h.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
      const size = parseInt(h.subarray(124, 136).toString('latin1').replace(/\0.*$/s, '').trim() || '0', 8);
      if (name === 'package/package.json') {
        const { description, ...old } = JSON.parse(tar.subarray(o + 512, o + 512 + size).toString('utf8'));
        const next = Buffer.from(JSON.stringify(edit(old)));
        assert.ok(next.length <= size, `craft: the edited manifest fits its entry (${next.length} of ${size} bytes)`);
        Buffer.concat([next, Buffer.alloc(size - next.length, ' ')]).copy(tar, o + 512);
        return zlib.gzipSync(tar);
      }
      o += 512 + Math.ceil(size / 512) * 512;
    }
    throw new Error('craft: no package/package.json in the fixture pack');
  }
  return { tmp, regs, scratch, g, MARK, LAYOUT, integrityOf, folderOf, SRC, packagePinPair, pairOf, sri, ghPairOf, upstream, UP, HANG, upFile, clean, settingsFile, editSettings, writePair, instance, sync, ghPath, asked, mark, ghMain, ghDiffers, craft, NAME, FIXTURES, GITHUB_REPO, packName, releaseUrl, kit };
}
