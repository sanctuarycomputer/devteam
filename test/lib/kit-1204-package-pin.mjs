// kit-1204: the module-level code of test/package-pin.test.mjs, moved as written into setup(): each part
// calls it, so each gets its own temp folder and its own after() cleanup.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import http from 'node:http';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { spawn } from 'node:child_process';
import { kit, bareProject } from './kit.mjs';
import { startFakeRegistry, FIXTURES, NAME, PUBLIC } from './fake-registry.mjs';
import { GITHUB_REPO, packName, releaseUrl } from './fake-registry.mjs';
import { cliRead } from './cli-source.mjs';

export async function setup() {
  const SRC = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-package-pin-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  let n = 0;
  const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
  const PAIR = ['package.json', 'package-lock.json'];
  const GIT = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();

  // packagePinPair, loaded alone (as test/package-contract.test.mjs loads it)
  function pinPairFn() {
    const a = SRC.indexOf('\nfunction packagePinPair(');
    assert.ok(a >= 0, 'devteam.mjs declares function packagePinPair');
    const b = SRC.indexOf('\n}\n', a);
    return vm.runInContext(`${SRC.slice(a, b + 2)}\npackagePinPair`, vm.createContext({}));
  }
  const packagePinPair = pinPairFn();

  // A fixture instance: the kit copied in, init run, main pushed to a bare origin of its own.
  // { syncOn }: a fixture whose kit has chore start's pin on, as the kit ships it since kit-957 (SYNC_PINS
  // true; kit-955 shipped it false)
  function instance(name, { syncOn = false } = {}) {
    const base = scratch(name);
    const origin = path.join(base, 'origin.git');
    const root = bareProject(base, 'pkg');
    if (syncOn) {
      const f = path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs');
      assert.equal(cliRead(fs.readFileSync, fs, f, 'utf8').split('const SYNC_PINS = true;').length, 2, 'the kit declares SYNC_PINS true, once');
    }
    const g = (args, cwd = root) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    g(['remote', 'add', 'origin', origin]);
    g(['add', '-A']);
    g(['commit', '-qm', 'init']);
    g(['push', '-q', 'origin', 'main']);
    const kitDir = path.join(root, 'docs', 'devteam');
    // the environment a command runs with: no DEVTEAM_* of the machine's, a hub port of its own
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') || /^DEVTEAM_(TEST_.*|CGROUP|MEMINFO)$/.test(k)));
    // a HOME of its own (the fake registry's env() gives each run the registry's), a hub port of its own
    clean.HOME = path.join(base, 'home');
    fs.mkdirSync(clean.HOME);
    clean.DEVTEAM_HUB_PORT = '4999';
    const dt = (args, env, cwd = root) => {
      const r = spawnSync(process.execPath, [path.join(kitDir, 'scripts', 'devteam.mjs'), ...args], { cwd, env, encoding: 'utf8', timeout: 300000 });
      return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
    };
    const pair = (dir = kitDir) => Object.fromEntries(PAIR.map((f) => [f, fs.existsSync(path.join(dir, f)) ? cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8') : null]));
    const observations = () => {
      const dir = path.join(kitDir, 'run', 'log');
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'observation');
    };
    const findings = (env) => {
      const r = dt(['metrics', '--json'], env);
      assert.equal(r.status, 0, `metrics --json: ${r.stderr}`);
      return JSON.parse(r.stdout).findings.filter((f) => f.kind === 'package-pin-skipped');
    };
    // main's settings with one key set, committed and pushed
    const settle = (key, value) => {
      const f = path.join(root, 'docs/devteam/project/settings.md');
      const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
      const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
      const j = JSON.parse(m[1]);
      j[key] = value;
      fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
    };
    return { base, root, kitDir, g, clean, dt, pair, observations, findings, settle };
  }
  // the pair packagePinPair makes from the registry's manifest of NAME@version
  async function expected(reg, version) {
    const r = await fetch(`${reg.url}${NAME.replace('/', '%2f')}/${version}`);
    assert.equal(r.status, 200, `the fake registry serves ${NAME}@${version}`);
    const m = await r.json();
    // spread: the function runs in a vm context of its own, whose objects have another prototype
    return { pair: { ...packagePinPair({ name: m.name, version: m.version, integrity: m.dist.integrity, resolved: m.dist.tarball, layout: m.devteam.layout }) }, layout: m.devteam.layout };
  }

  // ---- kit-1053: the GitHub form (kit-install@2) ---------------------------------------------------
  // With main's package_source github, package pin fetches <pack> from main's upstream_repo's release
  // v<version> through githubAsset, reads it with packManifest, and writes packagePinPair's GitHub form.
  // Checks are numbered as in the ticket's spec (G1 to G8).
  const sri = (b) => `sha512-${crypto.createHash('sha512').update(b).digest('base64')}`;
  const tgzOf = (v) => cliRead(fs.readFileSync, fs, path.join(FIXTURES, 'registry', `devteam-${v}.tgz`));
  const assetPath = (version, repo = GITHUB_REPO) => `/${repo}/releases/download/v${version}/${packName(NAME, version)}`;
  // the pair a GitHub-form pin of these bytes is
  const ghPair = (version, bytes, layout, repo = GITHUB_REPO) => ({ ...packagePinPair({ name: NAME, version, integrity: sri(bytes), resolved: releaseUrl(repo, version, packName(NAME, version)), layout }) });
  // main's settings with these keys set, committed and pushed
  const onMain = (I, kv) => {
    for (const [k, v] of Object.entries(kv)) I.settle(k, v);
    I.g(['commit', '-qam', `settings ${Object.keys(kv).join(' ')}`]);
    I.g(['push', '-q', 'origin', 'main']);
  };
  // a github instance: main's package_source is github
  const ghInstance = (name, extra = {}) => { const I = instance(name); onMain(I, { package_source: 'github', ...extra }); return I; };
  const ghAsked = (reg) => reg.requests().filter((q) => q.url.includes('/releases/download/') || q.url.startsWith('/-/githubusercontent/'));
  // the kit run without blocking this process, for a server of the test's own in it
  const dtAsync = (I, args, env) => new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(I.kitDir, 'scripts', 'devteam.mjs'), ...args], { cwd: I.root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    c.stdout.on('data', (d) => { stdout += d; });
    c.stderr.on('data', (d) => { stderr += d; });
    const t = setTimeout(() => c.kill('SIGKILL'), 300000);
    c.on('close', (status) => { clearTimeout(t); resolve({ status, stdout, stderr }); });
  });
  // a fixture pack (0.101.0's) whose package/package.json is edit(its manifest), its description dropped
  // and the JSON padded with spaces to the entry's own size, so every tar header stays node-tar's own
  function craft(edit) {
    const tar = Buffer.from(zlib.gunzipSync(tgzOf('0.101.0')));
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
  // a loopback "github.com" of the test's own: path -> bytes, 200 at once, else 404
  async function packServer() {
    const packs = new Map();
    const asked = [];
    const s = http.createServer((req, res) => {
      asked.push({ url: req.url, authorization: req.headers.authorization ?? null });
      const b = packs.get(req.url);
      if (!b) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not Found'); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': b.length });
      res.end(b);
    });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    return { url: `http://127.0.0.1:${s.address().port}/`, packs, asked, close: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
  }
  const SENTINEL = { 'package.json': '{"sentinel":"package.json"}\n', 'package-lock.json': '{"sentinel":"lock"}\n' };
  const plant = (I) => { for (const f of PAIR) fs.writeFileSync(path.join(I.kitDir, f), SENTINEL[f]); };
  return { SRC, tmp, scratch, PAIR, GIT, packagePinPair, instance, expected, sri, tgzOf, assetPath, ghPair, onMain, ghInstance, ghAsked, dtAsync, craft, packServer, SENTINEL, plant };
}
