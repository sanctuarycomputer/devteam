// kit-1204: the module-level code of test/package-install.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own temp folder, upstream, registries and instances, and its own after() cleanup.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { kit, bareProject } from './kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, GITHUB_REPO, packName, releaseUrl } from './fake-registry.mjs';
import { cliRead } from './cli-source.mjs';

export async function setup() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-install-'));
  const regs = [];
  const kids = [];
  after(async () => {
    for (const k of kids) { try { k.kill('SIGKILL'); } catch {} }
    for (const r of regs) await r.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const g = (args, cwd) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const integrityOf = (version) => `sha512-${crypto.createHash('sha512').update(cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${version}.tgz`))).digest('base64')}`;
  const folderOf = (version) => `${version}-${Buffer.from(integrityOf(version).slice(7), 'base64').toString('hex').slice(0, 12)}`;
  const L1 = '0.101.0', L2 = '1.0.0';
  const F1 = folderOf(L1), F2 = folderOf(L2);
  const REPO = 'sanctuarycomputer/devteam';
  const PROBE = `  if (process.env.DT_FS_LOG) {
    const log = fs.openSync(process.env.DT_FS_LOG, 'a');
    for (const op of ['mkdirSync', 'writeFileSync', 'renameSync', 'symlinkSync', 'unlinkSync', 'rmSync', 'rmdirSync']) {
      const was = fs[op];
      fs[op] = (...a) => {
        const r = was.apply(fs, a);
        fs.writeSync(log, JSON.stringify({ op, a: a.slice(0, op === 'renameSync' || op === 'symlinkSync' ? 2 : 1).map((x) => (typeof x === 'string' ? x : null)), ...(op === 'writeFileSync' && String(a[0]).endsWith('package-lock.json') ? { text: String(a[1]) } : {}) }) + '\\n');
        if (op === 'renameSync' && process.env.DT_CRASH_AFTER_PLACE && path.basename(String(a[0])).startsWith('.new-')) process.kill(process.pid, 'SIGKILL');
        if (op === 'writeFileSync' && process.env.DT_TAMPER === 'nopack' && String(a[0]).endsWith('.npm/package-lock.json')) for (const n of fs.readdirSync(path.dirname(String(a[0])))) if (n.endsWith('.tgz')) fs.unlinkSync(path.join(path.dirname(String(a[0])), n));
        // DT_TAMPER: what npm installed is changed as it moves out of the GitHub form's scratch folder
        if (op === 'renameSync' && process.env.DT_TAMPER && path.basename(String(a[0])) === 'node_modules' && String(a[0]).endsWith('.npm/node_modules')) {
          const pkg = path.join(String(a[1]), '@sanctuarycomputer', 'devteam');
          const t = process.env.DT_TAMPER;
          if (t === 'add') fs.writeFileSync(path.join(pkg, 'extra.mjs'), 'x\\n');
          else if (t === 'drop') fs.unlinkSync(path.join(pkg, 'docs', 'devteam', 'scripts', 'devteam.mjs'));
          else if (t === 'change') fs.appendFileSync(path.join(pkg, 'docs', 'devteam', 'scripts', 'devteam.mjs'), '// x\\n');
          else if (t === 'manifest') fs.appendFileSync(path.join(pkg, 'package.json'), ' ');
          else if (t === 'link') fs.symlinkSync('/etc/passwd', path.join(pkg, 'docs', 'link'));
          else if (t === 'beside') fs.mkdirSync(path.join(String(a[1]), 'left-pad'));
          else if (t === 'dir') fs.mkdirSync(path.join(pkg, 'docs', 'empty'));
          else if (t === 'bin') { fs.mkdirSync(path.join(String(a[1]), '.bin')); fs.symlinkSync('../left-pad/x.js', path.join(String(a[1]), '.bin', 'devteam')); }
          else if (t === 'scope') fs.mkdirSync(path.join(String(a[1]), '@sanctuarycomputer', 'other'));
          else if (t === 'lockdir') { fs.rmSync(path.join(String(a[1]), '.package-lock.json'), { force: true }); fs.mkdirSync(path.join(String(a[1]), '.package-lock.json')); }
          else if (t === 'binfile') fs.writeFileSync(path.join(String(a[1]), '.bin'), 'x\\n');
          else if (t === 'nmlink') { fs.renameSync(String(a[1]), String(a[1]) + '.real'); fs.symlinkSync(String(a[1]) + '.real', String(a[1])); }
          else if (t === 'name') fs.writeFileSync(Buffer.concat([Buffer.from(pkg + '/'), Buffer.from([0x78, 0xff])]), 'x\\n');
          else if (t === 'bin-ok') { fs.mkdirSync(path.join(String(a[1]), '.bin')); fs.symlinkSync('../@sanctuarycomputer/devteam/docs/devteam/scripts/cli.mjs', path.join(String(a[1]), '.bin', 'devteam')); }
        }
        return r;
      };
    }
  }
`;

  // upstream: v0.101.0 and v1.0.0 tagged on its main; the registry's statements name their commits
  function upstream() {
    const u = path.join(scratch('upstream'), 'devteam');
    fs.mkdirSync(u);
    g(['init', '-q', '-b', 'main'], u);
    g(['commit', '-q', '--allow-empty', '-m', 'one'], u);
    g(['tag', '-a', `v${L1}`, '-m', L1], u);
    g(['commit', '-q', '--allow-empty', '-m', 'two'], u);
    g(['tag', '-a', `v${L2}`, '-m', L2], u);
    g(['commit', '-q', '--allow-empty', '-m', 'three'], u);
    const sha = (r) => g(['rev-parse', `${r}^{commit}`], u);
    return { dir: u, commits: { [L1]: sha(`v${L1}`), [L2]: sha(`v${L2}`) } };
  }
  const UP = upstream();
  // a registry of its own per instance, whose HOME's git reaches upstream
  async function registry() {
    const reg = await startFakeRegistry({ commits: UP.commits });
    regs.push(reg);
    fs.writeFileSync(path.join(reg.home, '.gitconfig'), `[url "${UP.dir}"]\n\tinsteadOf = https://github.com/${REPO}.git\n`);
    return reg;
  }
  const clean = () => {
    const e = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && !/^GIT_/.test(k) && !/^npm_config_/i.test(k)));
    e.DEVTEAM_HUB_PORT = '4999';
    return e;
  };
  // A fixture instance: the kit copied in with the probe, init run, main pushed to a bare origin, and
  // main pinned to { pin } (package pin, committed and pushed).
  async function instance(name, { pin = L1, source = null, settings = null } = {}) {
    const base = scratch(name);
    const origin = path.join(base, 'origin.git');
    const root = bareProject(base, 'pkg');
    const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
    const src = cliRead(fs.readFileSync, fs, f, 'utf8');
    const at = 'function cmdPackage() {\n';
    assert.equal(src.split(at).length, 2, 'the kit declares cmdPackage once');
    fs.writeFileSync(f, src.replace(at, () => `${at}${PROBE}`));
    if (source || settings) {
      const sf = path.join(root, 'docs', 'devteam', 'project', 'settings.md');
      const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
      const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const j = JSON.parse(m[1]);
      if (source) j.package_source = source;
      Object.assign(j, settings ?? {});
      fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    }
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    g(['remote', 'add', 'origin', origin], root);
    g(['add', '-A'], root);
    g(['commit', '-qm', 'init'], root);
    g(['push', '-q', 'origin', 'main'], root);
    const reg = await registry();
    const env = reg.env(clean());
    const fsLog = path.join(base, 'fs.jsonl');
    const dt = (args, extra = {}) => {
      fs.writeFileSync(fsLog, '');
      const r = spawnSync(process.execPath, [f, ...args], { cwd: root, env: { ...env, DT_FS_LOG: fsLog, ...extra }, encoding: 'utf8', timeout: 300000 });
      return { status: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '', fs: cliRead(fs.readFileSync, fs, fsLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
    };
    const pinTo = (version) => {
      const r = dt(['package', 'pin', `v${version}`]);
      assert.equal(r.status, 0, `package pin v${version}: ${r.stderr}`);
      g(['add', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], root);
      g(['commit', '-qm', `pin ${version}`], root);
      g(['push', '-q', 'origin', 'HEAD:main'], root);
    };
    if (pin) pinTo(pin);
    const kitTree = path.join(root, 'docs', 'devteam', '.kit');
    const hubTree = path.join(reg.home, '.devteam', 'hub');
    return { root, f, reg, env, dt, pinTo, kitTree, hubTree };
  }
  const current = (tree) => { try { return fs.readlinkSync(path.join(tree, 'current')); } catch { return null; } };
  const listing = (tree) => (fs.existsSync(tree) ? fs.readdirSync(tree).sort() : []);
  const record = (dir) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(dir, 'verified.json'), 'utf8'));
  // a fixture folder copied into a tree under a name of the test's
  const seed = (tree, from, as = path.basename(from)) => { fs.mkdirSync(tree, { recursive: true }); fs.cpSync(from, path.join(tree, as), { recursive: true }); };
  const seedCurrent = (tree, name) => fs.symlinkSync(name, path.join(tree, 'current'));
  // packagePinPair, loaded alone (as test/package-pin.test.mjs loads it)
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const packagePinPair = (() => {
    const a = SRC.indexOf('\nfunction packagePinPair(');
    return vm.runInContext(`${SRC.slice(a, SRC.indexOf('\n}\n', a) + 2)}\npackagePinPair`, vm.createContext({}));
  })();
  // a verified install made by the test: version (and name) with an integrity of its own, or { integrity }
  // given; its folder is <version>-<that integrity's 12 hex>, its pair packagePinPair's, its record whole
  function verifiedInstall(tree, version, { name = NAME, integrity = `sha512-${crypto.randomBytes(64).toString('base64')}`, layout = 2 } = {}) {
    const folder = `${version}-${Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12)}`;
    const dir = path.join(tree, folder);
    fs.mkdirSync(dir, { recursive: true });
    const pair = packagePinPair({ name, version, integrity, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`, layout });
    for (const f of Object.keys(pair)) fs.writeFileSync(path.join(dir, f), pair[f]);
    fs.writeFileSync(path.join(dir, 'verified.json'), `${JSON.stringify({ v: 1, name, version, layout, integrity, integrity_ok: true, provenance_ok: true, provenance: { repo: REPO, workflow: '.github/workflows/release.yml', ref: `refs/tags/v${version}`, commit: '0'.repeat(40) }, at: '2026-11-27T00:00:00.000Z' }, null, 2)}\n`);
    return folder;
  }















  // ---- kit-1054: the GitHub form (kit-install@2) ----------------------------------------------------
  // A GitHub-form pin (main's package_source github, pinned by package pin from the fake GitHub): the step
  // fetches the pack itself through githubAsset, holds it to the pin's integrity and packageProvenance's
  // GitHub form, and has npm ci install that file through a scratch file: pair beside the staged folder;
  // then the installed tree is held to packManifest's files. Checks are numbered as in the ticket's spec
  // (G1 to G14).
  // the fake's requests: each pack download (at the stand-in, after the redirect), each bundle, and any
  // tarball asked of the registry
  const asked = (reg) => {
    const q = reg.requests().map((x) => x.url.replace(/[?#].*$/, ''));
    return { packs: q.filter((u) => u.startsWith('/-/githubusercontent/') && u.endsWith('.tgz')), bundles: q.filter((u) => u.endsWith('.sigstore.json') && u.startsWith('/-/githubusercontent/')), github: q.filter((u) => u.includes('/releases/download/') || u.startsWith('/-/githubusercontent/')), tarballs: q.filter((u) => /\/-\/devteam-[^/]*\.tgz$/.test(u)) };
  };
  const ghPair = (version, layout, repo = GITHUB_REPO) => ({ ...packagePinPair({ name: NAME, version, integrity: integrityOf(version), resolved: releaseUrl(repo, version, packName(NAME, version)), layout }) });
  // main's pair replaced by these bytes, committed and pushed
  const pinPair = (t, pair) => {
    for (const [f, b] of Object.entries(pair)) fs.writeFileSync(path.join(t.root, 'docs', 'devteam', f), b);
    g(['add', 'docs/devteam/package.json', 'docs/devteam/package-lock.json'], t.root);
    g(['commit', '-qm', 'hand pin'], t.root);
    g(['push', '-q', 'origin', 'HEAD:main'], t.root);
  };
  const ciCalls = (t) => t.reg.calls().filter((c) => c.argv[0] === 'ci');









  // --into's --source (the box's case): a copy of the kit outside any repo, as the box has it
  async function box(name, { githubFail = null, fail = null } = {}) {
    const base = scratch(name);
    const opt = path.join(base, 'opt', 'kit');
    fs.cpSync(kit, opt, { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
    const kf = path.join(opt, 'scripts', 'devteam.mjs');
    fs.writeFileSync(kf, cliRead(fs.readFileSync, fs, kf, 'utf8').replace('function cmdPackage() {\n', () => `function cmdPackage() {\n${PROBE}`));
    const cwd = path.join(base, 'cwd');
    fs.mkdirSync(cwd);
    const reg = await registry();
    if (githubFail) await reg.githubFail(githubFail);
    if (fail) await reg.fail(fail);
    const fsLog = path.join(base, 'fs.jsonl');
    const run = (args, env = reg.env(clean())) => {
      fs.writeFileSync(fsLog, '');
      const r = spawnSync(process.execPath, [kf, 'package', 'install', ...args], { cwd, env: { ...env, DT_FS_LOG: fsLog }, encoding: 'utf8', timeout: 300000 });
      return { status: r.status, out: `${r.stdout}${r.stderr}`, fs: cliRead(fs.readFileSync, fs, fsLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) };
    };
    return { base, reg, run, into: path.join(base, 'alpha') };
  }




  // real npm, when PATH has one of 9.5 or newer (the fake's bin left off PATH). It never reaches the network:
  // its registry is a closed loopback port and every proxy a dead one
  const DEAD = { HTTP_PROXY: 'http://127.0.0.1:9/', HTTPS_PROXY: 'http://127.0.0.1:9/', http_proxy: 'http://127.0.0.1:9/', https_proxy: 'http://127.0.0.1:9/', NO_PROXY: '', no_proxy: '' };
  const realNpm = (() => {
    const r = spawnSync('npm', ['--version'], { encoding: 'utf8', env: { ...clean(), npm_config_update_notifier: 'false' } });
    const m = /^(\d+)\.(\d+)\./.exec(r.stdout?.trim() ?? '');
    if (r.error || !m) return { skip: 'no npm on PATH' };
    if (Number(m[1]) < 9 || (Number(m[1]) === 9 && Number(m[2]) < 5)) return { skip: `npm ${r.stdout.trim()} is older than 9.5` };
    return { version: r.stdout.trim() };
  })();


  // A pack packManifest reads one way and npm's own reader unpacks another, built as npm pack writes its
  // headers: only real npm shows it, so this runs real npm as G12 does, against the fake alone
  const tarHeader = (name, size, type = '0') => {
    const h = Buffer.alloc(512);
    h.write(name, 0, 100, 'utf8');
    h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
    h.write(`${size.toString(8).padStart(11, '0')}\0`, 124);
    h.write('00000000000\0', 136);
    h.write(type, 156, 1, 'latin1');
    h.write('ustar\u000000', 257, 8, 'latin1');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'latin1');
    return h;
  };
  const tarEntry = (name, body, type = '0') => Buffer.concat([tarHeader(name, body.length, type), body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
  const paxRecord = (k, v) => { const r = ` ${k}=${v}\n`; let n = Buffer.byteLength(r); n += String(n + String(n).length).length; return `${n}${r}`; };
  function unpackedOtherwise() {
    const pj = Buffer.from(JSON.stringify({ name: NAME, version: L1, devteam: { layout: 1 } }));
    const named = `package/d/${'a'.repeat(240)}/${'b'.repeat(240)}/${'é'.repeat(100)}`;
    return zlib.gzipSync(Buffer.concat([
      tarEntry('package/package.json', pj),
      tarEntry('package/x.js', Buffer.alloc(15360 - 1024 - 512, 120)),
      tarEntry('PaxHeader/x', Buffer.from(paxRecord('path', named)), 'x'),
      tarEntry('package/other.txt', Buffer.from('other\n')),
      Buffer.alloc(1024),
    ]));
  }
  return { tmp, regs, kids, scratch, g, integrityOf, folderOf, L1, L2, F1, F2, REPO, PROBE, upstream, UP, registry, clean, instance, current, listing, record, seed, seedCurrent, SRC, packagePinPair, verifiedInstall, asked, ghPair, pinPair, ciCalls, box, DEAD, realNpm, tarHeader, tarEntry, paxRecord, unpackedOtherwise };
}
