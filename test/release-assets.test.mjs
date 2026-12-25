// kit-1051: test/release/release-assets.mjs, the script release.yml's assets job (and, with --npm, its npm
// job) runs. It is driven against a fake gh on PATH whose attestation verify passes only when one line of
// the bundle names the file's sha256 and every identity flag carries the bundle's own value. Checks are
// numbered as in the ticket's spec (A1 to A10; N1 to N6 for --npm, with a fake npm).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(REPO, 'test', 'release', 'release-assets.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-release-assets-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };

const R = 'sanctuarycomputer/devteam';
const T = 'v1.2.3';
const C = 'a'.repeat(40);
const PACK = 'sanctuarycomputer-devteam-1.2.3.tgz';
const BUNDLE = `${PACK}.sigstore.json`;
const MT = 'application/vnd.dev.sigstore.bundle.v0.3+json';
const TAIL = '(a minor needs its release-prep PR first, a patch none); a released tag is never moved';
const RECOVER = `recover: delete ${PACK} and ${BUNDLE} from the release and re-run the failed jobs, or delete the release and cut the next version ${TAIL}`;
const RECOVER_TAG = `recover: re-running this run can't help, since it keeps its old commit; delete the release and cut the next version ${TAIL}`;
const RECOVER_RERUN = 'recover: gh failed, so nothing is known to be wrong yet; re-run the failed jobs';
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// ---- the fake gh ---------------------------------------------------------------------------------
// State in FAKE_GH_STATE: release (a file: the release exists), assets/<name>, tag-type, tag-sha and
// tag-commit, api.fail, view.fail, download.fail and upload.fail (that call exits 1 with an HTTP 502),
// verify.killed and verify.neterr (a verify of a downloaded pair is killed, or fails with a network line),
// verify.killed.own (a verify of this run's own pair is killed), and log.jsonl, one
// { argv, code, exists } per call (exists: an upload met a name already there). A success prints a warning
// on stderr. Every release call must carry --repo FAKE_REPO, and an api path must name it.
const FAKE_GH = `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const S = process.env.FAKE_GH_STATE;
const argv = process.argv.slice(2);
const at = (f) => path.join(S, f);
const get = (f, d) => (fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8').trim() : d);
const done = (code, out, err, exists) => {
  fs.appendFileSync(at('log.jsonl'), JSON.stringify({ argv, code, exists: !!exists }) + '\\n');
  if (out) process.stdout.write(out);
  process.stderr.write(err ?? (code === 0 ? 'warning: a notice gh prints on success\\n' : ''));
  process.exit(code);
};
// positionals, and --flag value pairs (each flag counted)
const pos = [], flags = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { (flags[argv[i]] ??= []).push(argv[i + 1]); i++; } else pos.push(argv[i]);
}
const one = (f) => (flags[f]?.length === 1 ? flags[f][0] : undefined);
const release = fs.existsSync(at('release'));
const assets = () => (fs.existsSync(at('assets')) ? fs.readdirSync(at('assets')).sort() : []);
const cmd = pos.slice(0, 2).join(' ');
if (pos[0] === 'release' && one('--repo') !== process.env.FAKE_REPO) done(1, '', 'HTTP 404: Not Found (no --repo ' + process.env.FAKE_REPO + ')\\n');
if (pos[0] === 'api') {
  if (fs.existsSync(at('api.fail'))) done(1, '', 'gh: Bad Gateway (HTTP 502)\\n');
  const m = /^repos\\/([^/]+\\/[^/]+)\\/git\\/(ref\\/tags|tags)\\/(.+)$/.exec(pos[1] ?? '');
  if (!m || m[1] !== process.env.FAKE_REPO) done(1, '', 'gh: Not Found (HTTP 404)\\n');
  if (m[2] === 'ref/tags') done(0, JSON.stringify({ ref: 'refs/tags/' + m[3], object: { type: get('tag-type', 'commit'), sha: get('tag-sha', process.env.FAKE_COMMIT) } }));
  if (m[3] !== get('tag-sha', '')) done(1, '', 'gh: Not Found (HTTP 404)\\n');
  done(0, JSON.stringify({ object: { type: 'commit', sha: get('tag-commit', process.env.FAKE_COMMIT) } }));
}
if (cmd === 'release view') {
  if (fs.existsSync(at('view.fail'))) done(1, '', 'HTTP 502: Bad Gateway (https://api.github.com/repos/x/releases/tags/v)\\n');
  if (!release) done(1, '', 'release not found\\n');
  done(0, JSON.stringify({ assets: assets().map((name) => ({ name })) }));
}
if (cmd === 'release download') {
  const name = one('--pattern'), dir = one('--dir');
  if (!release) done(1, '', 'release not found\\n');
  if (fs.existsSync(at('download.fail'))) done(1, '', 'HTTP 502: Bad Gateway (https://github.com/x/releases/download)\\n');
  if (!assets().includes(name)) done(1, '', 'no assets match the file pattern\\n');
  if (fs.existsSync(path.join(dir, name)) && !flags['--clobber']) done(1, '', 'already exists: ' + path.join(dir, name) + '\\n');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(at('assets/' + name), path.join(dir, name));
  done(0);
}
if (cmd === 'release upload') {
  const file = pos[3], name = path.basename(file);
  if (!release) done(1, '', 'release not found\\n');
  if (assets().includes(name) && !flags['--clobber']) done(1, '', 'HTTP 422: Validation Failed (https://api.github.com/repos/x/releases/1/assets)\\nReleaseAsset.name already_exists\\n', true);
  if (fs.existsSync(at('upload.fail'))) done(1, '', 'HTTP 502: Bad Gateway (https://uploads.github.com/repos/x/releases/1/assets)\\n');
  if (!process.env.FAKE_GH_UPLOAD_DROPS) { fs.mkdirSync(at('assets'), { recursive: true }); fs.copyFileSync(file, at('assets/' + name)); }
  done(0);
}
if (cmd === 'attestation verify') {
  const file = pos[2], b = one('--bundle');
  // verify killed before it finishes (a downloaded pair, or with verify.killed.own this run's), or a downloaded
  // pair's verify failing on the network
  const downloaded = path.basename(path.dirname(file)).startsWith('dl-');
  if ((downloaded ? fs.existsSync(at('verify.killed')) : fs.existsSync(at('verify.killed.own')))) { fs.appendFileSync(at('log.jsonl'), JSON.stringify({ argv, code: null }) + '\\n'); process.kill(process.pid, 'SIGKILL'); }
  if (downloaded && fs.existsSync(at('verify.neterr'))) done(1, '', 'Error: failed to fetch trust root: Get "https://tuf-repo-cdn.sigstore.dev/timestamp.json": dial tcp: i/o timeout\\n');
  const want = { repo: one('--repo'), workflow: one('--signer-workflow'), ref: one('--source-ref'), commit: one('--source-digest') };
  if (!b || Object.values(want).some((v) => v === undefined)) done(1, '', 'Error: verifying with issuer "sigstore.dev": a flag is missing or given twice\\n');
  const sum = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const ok = fs.readFileSync(b, 'utf8').split('\\n').filter(Boolean).some((l) => {
    let j; try { j = JSON.parse(l); } catch { return false; }
    return j.sha256 === sum && j.repo === want.repo && j.workflow === want.workflow && j.ref === want.ref && j.commit === want.commit;
  });
  done(ok ? 0 : 1, ok ? 'Loaded digest sha256:' + sum + '\\n' : '', ok ? undefined : 'Error: verifying with issuer "sigstore.dev": no attestation matched\\n');
}
done(1, '', 'fake gh: unknown command ' + argv.join(' ') + '\\n');
`;

// ---- the fake npm --------------------------------------------------------------------------------
// --version prints FAKE_NPM_VERSION (default 11.6.0); view prints state/npm-view.out and exits with
// state/npm-view.code; publish copies its file to state/published.tgz and exits with state/publish.code
// (printing state/publish.err). Each call logs { argv, npm_config, configs } to npm-log.jsonl: every
// npm_config_* it was given, and the contents of the user and global config files those name.
const FAKE_NPM = `#!/usr/bin/env node
const fs = require('fs'), path = require('path');
const S = process.env.FAKE_GH_STATE;
const argv = process.argv.slice(2);
const at = (f) => path.join(S, f);
const get = (f, d) => (fs.existsSync(at(f)) ? fs.readFileSync(at(f), 'utf8') : d);
const npm_config = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^npm_config_/i.test(k)));
const content = (f) => (f && fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
fs.appendFileSync(at('npm-log.jsonl'), JSON.stringify({ argv, cwd: process.cwd(), npm_config, configs: { user: content(process.env.npm_config_userconfig), global: content(process.env.npm_config_globalconfig) } }) + '\\n');
if (argv[0] === '--version') { process.stdout.write((process.env.FAKE_NPM_VERSION || '11.6.0') + '\\n'); process.exit(0); }
if (argv[0] === 'view') { process.stdout.write(get('npm-view.out', '')); process.exit(Number(get('npm-view.code', '0'))); }
if (argv[0] === 'publish') {
  fs.copyFileSync(argv[1], at('published.tgz'));
  process.stderr.write(get('publish.err', ''));
  process.exit(Number(get('publish.code', '0')));
}
process.stderr.write('fake npm: unknown ' + argv.join(' ') + '\\n');
process.exit(1);
`;

// one bundle line: what a real bundle's verify would check, for the fake
const bundleLine = (bytes, { commit = C, repo = R, tag = T } = {}) => JSON.stringify({ mediaType: MT, sha256: sha256(bytes), repo, workflow: `${repo}/.github/workflows/release.yml`, ref: `refs/tags/${tag}`, commit });
// a pack and its bundle in a folder
function pairFor(dir, { bytes = 'run 1', commit = C, repo = R, tag = T, bundle } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, PACK), bytes);
  fs.writeFileSync(path.join(dir, BUNDLE), bundle ?? bundleLine(bytes, { commit, repo, tag }));
}

const worlds = [];
// a checkout, a fake gh, this run's pair in signed/, and a release (with notes.txt) unless release: false
function world({ release = true, name = '@sanctuarycomputer/devteam' } = {}) {
  const d = scratch('world');
  const bin = path.join(d, 'bin');
  const state = path.join(d, 'state');
  const cwd = path.join(d, 'checkout');
  for (const x of [bin, state, cwd]) fs.mkdirSync(x, { recursive: true });
  fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'npm'), FAKE_NPM, { mode: 0o755 });
  fs.writeFileSync(path.join(cwd, 'package.json'), JSON.stringify({ name, version: '0.0.0' }));
  pairFor(path.join(d, 'signed'));
  if (release) {
    fs.writeFileSync(path.join(state, 'release'), '');
    fs.mkdirSync(path.join(state, 'assets'));
    fs.writeFileSync(path.join(state, 'assets', 'notes.txt'), 'release notes');
  }
  worlds.push(state);
  const w = {
    d, state, cwd, dir: path.join(d, 'signed'),
    asset: (n, bytes) => fs.writeFileSync(path.join(state, 'assets', n), bytes),
    has: (n) => fs.existsSync(path.join(state, 'assets', n)),
    read: (n) => cliRead(fs.readFileSync, fs, path.join(state, 'assets', n), 'utf8'),
    set: (f, v) => fs.writeFileSync(path.join(state, f), v),
    log: () => (fs.existsSync(path.join(state, 'log.jsonl')) ? cliRead(fs.readFileSync, fs, path.join(state, 'log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
    run: (extra = [], env = {}) => {
      const home = path.join(d, 'home');
      fs.mkdirSync(home, { recursive: true });
      const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DEVTEAM_') && k !== 'TMUX' && k !== 'GH_TOKEN'));
      const a = extra.args ?? ['--tag', T, '--repo', R, '--commit', C, '--dir', path.join(d, 'signed')];
      const r = spawnSync(process.execPath, [SCRIPT, ...a], { cwd, encoding: 'utf8', env: { ...base, HOME: home, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_GH_STATE: state, FAKE_COMMIT: C, FAKE_REPO: R, ...env } });
      return { code: r.status, out: r.stdout, err: r.stderr, all: `${r.stdout}${r.stderr}` };
    },
  };
  w.calls = (sub) => w.log().filter((x) => x.argv.slice(0, sub.length).join(' ') === sub.join(' '));
  w.uploads = () => w.calls(['release', 'upload']).map((x) => path.basename(x.argv[3]));
  w.releaseCalls = () => w.calls(['release']);
  w.npmLog = () => (fs.existsSync(path.join(state, 'npm-log.jsonl')) ? cliRead(fs.readFileSync, fs, path.join(state, 'npm-log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  w.npmCalls = (sub) => w.npmLog().filter((x) => x.argv[0] === sub);
  // --npm, with this run's pair already on the release
  w.npm = (env = {}) => w.run({ args: ['--npm', '--tag', T, '--repo', R, '--commit', C, '--min-npm', '11.5.1'] }, { npm_config_registry: 'https://example.invalid/', ...env });
  w.released = () => { w.asset(PACK, 'run 1'); w.asset(BUNDLE, bundleLine('run 1')); };
  return w;
}
const lines = (s) => s.split('\n');
const has = (r, line, msg) => assert.ok(lines(r.err).includes(line), `${msg}: ${JSON.stringify(r.all)}`);

test('A1 neither asset there: this run\'s good pair is uploaded, bundle then pack; every verify carries the five identity flags; other assets are left alone', () => {
  const w = world();
  const r = w.run();
  assert.equal(r.code, 0, `A1 exit 0: ${r.all}`);
  assert.deepEqual(w.uploads(), [BUNDLE, PACK], 'A1 the bundle, then the pack');
  assert.equal(w.read(PACK), 'run 1', 'A1 the pack is this run\'s');
  assert.equal(w.read(BUNDLE), bundleLine('run 1'), 'A1 the bundle is this run\'s');
  assert.equal(w.read('notes.txt'), 'release notes', 'A1 notes.txt untouched');
  const verifies = w.calls(['attestation', 'verify']);
  assert.ok(verifies.length >= 2, 'A1 this run\'s pair and the end pair are verified');
  for (const v of verifies) {
    const a = v.argv;
    const flag = (f) => { const i = a.indexOf(f); return i >= 0 && a.indexOf(f, i + 1) < 0 ? a[i + 1] : undefined; };
    assert.match(flag('--bundle') ?? '', /\.sigstore\.json$/, 'A1 verify carries --bundle');
    assert.equal(flag('--repo'), R, 'A1 verify carries --repo');
    assert.equal(flag('--signer-workflow'), `${R}/.github/workflows/release.yml`, 'A1 verify carries --signer-workflow');
    assert.equal(flag('--source-ref'), `refs/tags/${T}`, 'A1 verify carries --source-ref');
    assert.equal(flag('--source-digest'), C, 'A1 verify carries --source-digest');
  }
  assert.match(r.out, new RegExp(`^ok: ${T} holds ${PACK} and ${BUNDLE}, verified for ${C}$`, 'm'), 'A1 says ok');
});

test('A2 this run\'s pair that doesn\'t verify (a bundle for other bytes; for another commit) refuses before any release call; no upload', () => {
  for (const [label, bundle] of [['other bytes', bundleLine('other bytes')], ['another commit', bundleLine('run 1', { commit: 'c'.repeat(40) })]]) {
    const w = world();
    fs.writeFileSync(path.join(w.dir, BUNDLE), bundle);
    const r = w.run();
    assert.equal(r.code, 1, `A2 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, /^release-assets: refusing: this run's pair doesn't verify: gh attestation verify failed \(exit 1\): Error: verifying/m, `A2 ${label}: says so`);
    assert.deepEqual(w.releaseCalls(), [], `A2 ${label}: refused before any release call`);
  }
  const w = world();
  fs.writeFileSync(path.join(w.dir, BUNDLE), bundleLine('other bytes'));
  w.set('tag-sha', 'b'.repeat(40));
  const r = w.run();
  assert.match(r.err, /^release-assets: refusing: this run's pair doesn't verify/m, 'A2 this run\'s pair is checked before the tag\'s commit');
  assert.deepEqual(w.calls(['api']), [], 'A2 no tag read before this run\'s pair verifies');
});

test('A3 a good pair for this commit already there: nothing uploaded, kept, even when this run\'s bytes differ', () => {
  const w = world();
  w.asset(PACK, 'run 1');
  w.asset(BUNDLE, bundleLine('run 1'));
  pairFor(w.dir, { bytes: 'run 2' });
  const r = w.run();
  assert.equal(r.code, 0, `A3 exit 0: ${r.all}`);
  assert.deepEqual(w.uploads(), [], 'A3 nothing uploaded');
  assert.match(r.out, new RegExp(`^kept: the release's pair verifies for ${C}$`, 'm'), 'A3 kept');
  assert.equal(w.read(PACK), 'run 1', 'A3 the release\'s pack unchanged');
});

test('A4 one asset there that is this run\'s byte for byte (the pack; the bundle): the other is uploaded, and the end pair verifies', () => {
  for (const [there, other] of [[PACK, BUNDLE], [BUNDLE, PACK]]) {
    const w = world();
    w.asset(there, cliRead(fs.readFileSync, fs, path.join(w.dir, there)));
    const r = w.run();
    assert.equal(r.code, 0, `A4 ${there} there: exit 0 (${r.all})`);
    assert.deepEqual(w.uploads(), [other], `A4 ${there} there: only ${other} is uploaded`);
    assert.ok(w.has(PACK) && w.has(BUNDLE), `A4 ${there} there: the release holds the pair`);
    assert.ok(w.calls(['attestation', 'verify']).length >= 2, `A4 ${there} there: the end pair is verified`);
  }
});

test('A5 a pair on the release from another commit refuses with the recovery; no upload', () => {
  const w = world();
  const other = 'c'.repeat(40);
  w.asset(PACK, 'old build');
  w.asset(BUNDLE, bundleLine('old build', { commit: other }));
  const r = w.run();
  assert.equal(r.code, 1, `A5 exit 1: ${r.all}`);
  assert.match(r.err, new RegExp(`^release-assets: refusing: the release's pair doesn't verify for ${C}: gh attestation verify failed`, 'm'), 'A5 says so');
  has(r, RECOVER, 'A5 names the recovery');
  assert.deepEqual(w.uploads(), [], 'A5 no upload');
  assert.equal(w.read(PACK), 'old build', 'A5 nothing replaced');
});

test('A6 a planted pair (a bundle that fails verify for its pack) refuses with the recovery; no upload', () => {
  const w = world();
  w.asset(PACK, 'planted');
  w.asset(BUNDLE, bundleLine('run 1'));
  const r = w.run();
  assert.equal(r.code, 1, `A6 exit 1: ${r.all}`);
  has(r, RECOVER, 'A6 names the recovery');
  assert.deepEqual(w.uploads(), [], 'A6 no upload');
});

test('A7 anything else refuses: one asset that isn\'t this run\'s, a two-line or oversized bundle, no release, a bad --dir, a bad name, and bad usage (exit 2)', () => {
  const refused = (label, w, r, why, recover = RECOVER) => {
    assert.equal(r.code, 1, `A7 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, why, `A7 ${label}: its reason`);
    if (recover) has(r, recover, `A7 ${label}: names the recovery`);
    if (recover === RECOVER_RERUN) assert.doesNotMatch(r.err, /delete/, `A7 ${label}: advises deleting nothing`);
    assert.deepEqual(w.uploads(), [], `A7 ${label}: no release upload`);
  };
  {
    const w = world();
    w.asset(PACK, 'another build');
    refused('one pack whose bytes differ', w, w.run(), /isn't this run's byte for byte/);
  }
  {
    const w = world();
    w.asset(BUNDLE, bundleLine('another build'));
    refused('one bundle whose bytes differ', w, w.run(), /isn't this run's byte for byte/);
  }
  {
    const w = world();
    w.asset(PACK, 'run 1');
    w.asset(BUNDLE, `${bundleLine('run 1')}\n${bundleLine('planted')}\n`);
    refused('two-line bundle', w, w.run(), /isn't one bundle/);
  }
  {
    const w = world();
    w.asset(PACK, 'run 1');
    w.asset(BUNDLE, '');
    fs.truncateSync(path.join(w.state, 'assets', BUNDLE), 1024 * 1024 + 1);
    refused('bundle over 1 MiB', w, w.run(), /is over 1 MiB/);
  }
  {
    const w = world();
    fs.truncateSync(path.join(w.dir, PACK), 64 * 1024 * 1024 + 1);
    const r = w.run();
    refused('this run\'s pack over 64 MiB', w, r, /this run's pair doesn't verify: .* is over 64 MiB/, false);
    assert.deepEqual(w.releaseCalls(), [], 'A7 this run\'s pack over 64 MiB: refused before any release call');
  }
  {
    const w = world({ release: false });
    refused('no release', w, w.run(), /can't read the release v1\.2\.3/, RECOVER_RERUN);
  }
  {
    const w = world();
    w.set('upload.fail', '');
    const r = w.run();
    assert.equal(r.code, 1, `A7 a failed upload: exit 1 (${r.all})`);
    assert.match(r.err, /can't upload .* \(exit 1\): HTTP 502/, 'A7 a failed upload: its reason');
    has(r, RECOVER_RERUN, 'A7 a failed upload: the gh-failed recovery');
    assert.doesNotMatch(r.err, /delete/, 'A7 a failed upload: advises deleting nothing');
  }
  {
    const w = world();
    fs.writeFileSync(path.join(w.dir, 'extra.txt'), 'x');
    refused('a third file in --dir', w, w.run(), /--dir .* not exactly the regular files/, false);
  }
  {
    const w = world();
    fs.renameSync(path.join(w.dir, PACK), path.join(w.dir, 'sanctuarycomputer-devteam-9.9.9.tgz'));
    refused('--dir with another version\'s pack', w, w.run(), /--dir .* not exactly the regular files/, false);
  }
  {
    const w = world({ name: '../x' });
    refused('package.json name ../x', w, w.run(), /package\.json's name "\.\.\/x" isn't an npm package name/, false);
  }
  for (const [label, a] of [['--npm with --dir', ['--npm', '--tag', T, '--repo', R, '--commit', C, '--min-npm', '11.5.1', '--dir', 'x']], ['--npm without --min-npm', ['--npm', '--tag', T, '--repo', R, '--commit', C]], ['--min-npm 11.5', ['--npm', '--tag', T, '--repo', R, '--commit', C, '--min-npm', '11.5']], ['--min-npm without --npm', ['--tag', T, '--repo', R, '--commit', C, '--dir', 'x', '--min-npm', '11.5.1']]]) {
    const w = world();
    const r = w.run({ args: a });
    assert.equal(r.code, 2, `A7 ${label}: usage, exit 2 (task-3 T3-4) (${r.all})`);
    assert.deepEqual(w.log(), [], `A7 ${label}: no gh call`);
  }
  for (const [label, a] of [['--tag 1.2.3', ['--tag', '1.2.3']], ['--tag v01.2.3', ['--tag', 'v01.2.3']], ['--repo a', ['--repo', 'a']], ['--repo ../x', ['--repo', '../x']], ['--commit abc', ['--commit', 'abc']]]) {
    const w = world();
    const o = { '--tag': T, '--repo': R, '--commit': C, '--dir': w.dir, [a[0]]: a[1] };
    const r = w.run({ args: Object.entries(o).flat() });
    assert.equal(r.code, 2, `A7 ${label}: usage, exit 2 (${r.all})`);
    assert.deepEqual(w.log(), [], `A7 ${label}: no gh call`);
  }
});

test('A11 a verify of the release\'s pair that doesn\'t finish gets the re-run recovery; one that fails on a network line names that line and says to re-run first (ruling m-20261128-154509206)', () => {
  {
    const w = world();
    w.released();
    w.set('verify.killed', '');
    const r = w.run();
    assert.equal(r.code, 1, `A11 killed verify: exit 1 (${r.all})`);
    assert.match(r.err, /gh attestation verify failed \(it did not finish\)/, 'A11 killed verify: says it did not finish');
    has(r, RECOVER_RERUN, 'A11 killed verify: the gh-failed recovery');
    assert.doesNotMatch(r.err, /delete/, 'A11 killed verify: advises deleting nothing');
  }
  {
    const w = world();
    w.released();
    w.set('verify.neterr', '');
    const r = w.run();
    assert.equal(r.code, 1, `A11 network line: exit 1 (${r.all})`);
    assert.match(r.err, /gh attestation verify failed \(exit 1\): Error: failed to fetch trust root: .*i\/o timeout \(if that line is a network or API error, re-run the failed jobs first\)/, 'A11 network line: gh\'s line, and re-run first');
    has(r, RECOVER, 'A11 network line: a rejection, so the pair\'s recovery');
  }
});

test('A12 upload mode: a failed download, a killed verify of this run\'s pair, and a killed verify after the upload each get the re-run recovery and no delete advice (task-2-fix TF-1, TF-2)', () => {
  const rerun = (label, w, r, why) => {
    assert.equal(r.code, 1, `A12 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, why, `A12 ${label}: its reason`);
    has(r, RECOVER_RERUN, `A12 ${label}: the gh-failed recovery`);
    assert.doesNotMatch(r.err, /delete/, `A12 ${label}: advises deleting nothing`);
  };
  {
    const w = world();
    w.released();
    w.set('download.fail', '');
    rerun('a failed download', w, w.run(), /can't download \S+ from the release v1\.2\.3 \(exit 1\): HTTP 502/);
  }
  {
    const w = world();
    w.set('verify.killed.own', '');
    const r = w.run();
    rerun('this run\'s verify killed', w, r, /this run's pair doesn't verify: gh attestation verify failed \(it did not finish\)/);
    assert.deepEqual(w.releaseCalls(), [], 'A12 this run\'s verify killed: no release call');
  }
  {
    const w = world();
    w.set('verify.killed', '');
    const r = w.run();
    rerun('the verify after the upload killed', w, r, /after the upload the release's pair doesn't verify for a{40}: gh attestation verify failed \(it did not finish\)/);
    assert.deepEqual(w.uploads(), [BUNDLE, PACK], 'A12 the verify after the upload killed: the pair was uploaded');
  }
});

test('A9 the tag naming another commit (lightweight; annotated) refuses before any release call with its own recovery; an annotated tag naming this commit passes', () => {
  const B = 'b'.repeat(40);
  {
    const w = world();
    w.set('tag-sha', B);
    const r = w.run();
    assert.equal(r.code, 1, `A9 lightweight: exit 1 (${r.all})`);
    has(r, `release-assets: refusing: ${T} now names ${B}, not this run's ${C}`, 'A9 lightweight: says so');
    has(r, RECOVER_TAG, 'A9 lightweight: its own recovery');
    assert.deepEqual(w.releaseCalls(), [], 'A9 lightweight: refused before any release call');
  }
  {
    const w = world();
    w.set('tag-type', 'tag');
    w.set('tag-sha', 'd'.repeat(40));
    w.set('tag-commit', B);
    const r = w.run();
    assert.equal(r.code, 1, `A9 annotated: exit 1 (${r.all})`);
    has(r, `release-assets: refusing: ${T} now names ${B}, not this run's ${C}`, 'A9 annotated: says so');
    has(r, RECOVER_TAG, 'A9 annotated: its own recovery');
    assert.deepEqual(w.releaseCalls(), [], 'A9 annotated: refused before any release call');
  }
  {
    const w = world();
    w.set('tag-type', 'tag');
    w.set('tag-sha', 'd'.repeat(40));
    w.set('tag-commit', C);
    const r = w.run();
    assert.equal(r.code, 0, `A9 annotated tag naming this commit passes (${r.all})`);
    assert.deepEqual(w.uploads(), [BUNDLE, PACK], 'A9 annotated tag naming this commit: the pair is uploaded');
  }
  {
    const w = world();
    w.set('api.fail', '');
    const r = w.run();
    assert.equal(r.code, 1, `A9 a failed tag read: exit 1 (${r.all})`);
    assert.match(r.err, /^release-assets: refusing: can't read repos\/sanctuarycomputer\/devteam\/git\/ref\/tags\/v1\.2\.3 \(exit 1\): gh: Bad Gateway/m, 'A9 a failed tag read: says so');
    has(r, RECOVER_RERUN, 'A9 a failed tag read: the gh-failed recovery, not the tag\'s');
    assert.doesNotMatch(r.err, /delete/, 'A9 a failed tag read: advises deleting nothing');
    assert.deepEqual(w.releaseCalls(), [], 'A9 a failed tag read: no release call');
  }
});

test('A10 an upload that exits 0 but stores nothing refuses at the end-state check, naming the missing asset', () => {
  const w = world();
  const r = w.run({}, { FAKE_GH_UPLOAD_DROPS: '1' });
  assert.equal(r.code, 1, `A10 exit 1: ${r.all}`);
  has(r, `release-assets: refusing: after the upload the release lacks ${PACK}`, 'A10 names the missing asset');
  has(r, RECOVER, 'A10 names the recovery');
});

// ---- N1 to N6: --npm -----------------------------------------------------------------------------
const INTEGRITY = `sha512-${crypto.createHash('sha512').update('run 1').digest('base64')}`;
const PUBLISH_ARGV = (f) => ['publish', f, '--access', 'public', '--provenance', '--ignore-scripts', '--registry=https://registry.npmjs.org/'];

test('N1 --npm with a good release pair and npm already at the pack\'s integrity: no npm publish, exit 0', () => {
  const w = world();
  w.released();
  w.set('npm-view.out', `${JSON.stringify(INTEGRITY)}\n`);
  const r = w.npm();
  assert.equal(r.code, 0, `N1 exit 0: ${r.all}`);
  assert.deepEqual(w.npmCalls('publish'), [], 'N1 no npm publish');
  assert.match(r.out, /^ok: npm already has @sanctuarycomputer\/devteam@1\.2\.3 at the pack's integrity$/m, 'N1 says so');
  const v = w.npmCalls('view');
  assert.deepEqual(v.map((x) => x.argv), [['view', '@sanctuarycomputer/devteam@1.2.3', 'dist.integrity', '--json', '--registry=https://registry.npmjs.org/']], 'N1 the view argv');
});

test('N2 --npm, the version not on npm (empty view; E404): npm publish of the release\'s pack, exactly, under empty npm config', () => {
  for (const [label, out, code] of [['empty view', '', '0'], ['E404', '{"error":{"code":"E404","summary":"Not Found"}}\n', '1']]) {
    const w = world();
    w.released();
    w.set('npm-view.out', out);
    w.set('npm-view.code', code);
    const r = w.npm();
    assert.equal(r.code, 0, `N2 ${label}: exit 0 (${r.all})`);
    const p = w.npmCalls('publish');
    assert.equal(p.length, 1, `N2 ${label}: one npm publish`);
    assert.deepEqual(p[0].argv, PUBLISH_ARGV(p[0].argv[1]), `N2 ${label}: the publish argv`);
    assert.equal(path.basename(p[0].argv[1]), PACK, `N2 ${label}: it publishes the pack by its name`);
    assert.equal(cliRead(fs.readFileSync, fs, path.join(w.state, 'published.tgz'), 'utf8'), 'run 1', `N2 ${label}: the release's bytes`);
    for (const x of w.npmLog()) {
      assert.deepEqual(Object.keys(x.npm_config).sort(), ['npm_config_globalconfig', 'npm_config_userconfig'], `N2 ${label}: npm ${x.argv[0]} has no other npm_config_*`);
      assert.deepEqual(x.configs, { user: '', global: '' }, `N2 ${label}: npm ${x.argv[0]} reads two empty config files`);
      assert.notEqual(x.cwd, fs.realpathSync(w.cwd), `N2 ${label}: npm ${x.argv[0]} runs outside the checkout, so no .npmrc there applies (task-3 T3-5)`);
    }
    assert.match(r.out, /^ok: published @sanctuarycomputer\/devteam@1\.2\.3 to npm$/m, `N2 ${label}: says so`);
  }
});

test('N3 --npm with a release pair from another commit, a planted pair, or the pack missing refuses before any npm view or publish', () => {
  const cases = [
    ['another commit', (w) => { w.asset(PACK, 'run 1'); w.asset(BUNDLE, bundleLine('run 1', { commit: 'c'.repeat(40) })); }, /the release's pair doesn't verify for a{40}/],
    ['planted', (w) => { w.asset(PACK, 'planted'); w.asset(BUNDLE, bundleLine('run 1')); }, /the release's pair doesn't verify for a{40}/],
    ['the pack missing', (w) => { w.asset(BUNDLE, bundleLine('run 1')); }, /the release lacks sanctuarycomputer-devteam-1\.2\.3\.tgz/],
  ];
  for (const [label, setup, why] of cases) {
    const w = world();
    setup(w);
    const r = w.npm();
    assert.equal(r.code, 1, `N3 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, why, `N3 ${label}: its reason`);
    assert.deepEqual([...w.npmCalls('view'), ...w.npmCalls('publish')], [], `N3 ${label}: no view and no publish`);
    has(r, RECOVER.replace('re-run the failed jobs', 're-run all jobs'), `N3 ${label}: re-run all jobs, since the assets job that passed isn't a failed one (task-3 T3-6)`);
  }
});

test('N4 --npm refuses npm at another integrity, an npm older than --min-npm, a view error other than E404, and an answer that isn\'t one string', () => {
  const cases = [
    ['another integrity', { 'npm-view.out': `${JSON.stringify(`sha512-${'B'.repeat(86)}==`)}\n` }, {}, /npm has @sanctuarycomputer\/devteam@1\.2\.3 at another integrity/],
    ['older than 11.5.1', {}, { FAKE_NPM_VERSION: '11.5.0' }, /npm 11\.5\.0 is older than 11\.5\.1/],
    ['10.99.99 older than 11.5.1', {}, { FAKE_NPM_VERSION: '10.99.99' }, /npm 10\.99\.99 is older than 11\.5\.1/],
    ['ETIMEDOUT refuses', { 'npm-view.out': '{"error":{"code":"ETIMEDOUT"}}\n', 'npm-view.code': '1' }, {}, /can't read npm/],
    ['an array refuses', { 'npm-view.out': `${JSON.stringify([INTEGRITY, `sha512-${'B'.repeat(86)}==`])}\n` }, {}, /can't read npm/],
  ];
  for (const [label, files, env, why] of cases) {
    const w = world();
    w.released();
    for (const [f, v] of Object.entries(files)) w.set(f, v);
    const r = w.npm(env);
    assert.equal(r.code, 1, `N4 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, why, `N4 ${label}: its reason`);
    assert.deepEqual(w.npmCalls('publish'), [], `N4 ${label}: no publish`);
  }
  const w = world();
  w.released();
  const r = w.npm({ FAKE_NPM_VERSION: '11.10.0' });
  assert.equal(r.code, 0, `N4 npm 11.10.0 is newer than 11.5.1, by number (task-3 T3-3): ${r.all}`);
});

test('N5 --npm, the version not on npm, and npm publish exits 1: exit 1, npm publish failed, no ok line', () => {
  const w = world();
  w.released();
  w.set('publish.code', '1');
  w.set('publish.err', 'npm error code E403\nnpm error 403 Forbidden - PUT https://registry.npmjs.org/@sanctuarycomputer%2fdevteam\nnpm error A complete log of this run can be found in: /home/runner/.npm/_logs/x-debug-0.log\n');
  const r = w.npm();
  assert.equal(r.code, 1, `N5 exit 1: ${r.all}`);
  assert.match(r.err, /^release-assets: refusing: npm publish failed \(exit 1\): npm error 403 Forbidden/m, 'N5 npm publish failed (exit 1)');
  assert.doesNotMatch(r.out, /^ok:/m, 'N5 no ok line');
});

test('N6 --npm with the tag naming another commit refuses before any download, view or publish, with the tag\'s own recovery', () => {
  const w = world();
  w.released();
  w.set('tag-sha', 'b'.repeat(40));
  const r = w.npm();
  assert.equal(r.code, 1, `N6 exit 1: ${r.all}`);
  has(r, `release-assets: refusing: ${T} now names ${'b'.repeat(40)}, not this run's ${C}`, 'N6 says so');
  has(r, RECOVER_TAG, 'N6 the tag\'s own recovery');
  assert.deepEqual(w.calls(['release', 'download']), [], 'N6 no release download');
  assert.deepEqual([...w.npmCalls('view'), ...w.npmCalls('publish')], [], 'N6 no view and no publish');
});

test('N7 --npm: a failed release view, a failed download and a killed verify each get the re-run recovery, no delete advice, and no npm view or publish (task-2-fix TF-1)', () => {
  for (const [label, flag, why] of [
    ['a failed release view', 'view.fail', /can't read the release v1\.2\.3 in sanctuarycomputer\/devteam \(exit 1\): HTTP 502/],
    ['a failed download', 'download.fail', /can't download \S+ from the release v1\.2\.3 \(exit 1\): HTTP 502/],
    ['a killed verify', 'verify.killed', /the release's pair doesn't verify for a{40}: gh attestation verify failed \(it did not finish\)/],
  ]) {
    const w = world();
    w.released();
    w.set(flag, '');
    const r = w.npm();
    assert.equal(r.code, 1, `N7 ${label}: exit 1 (${r.all})`);
    assert.match(r.err, why, `N7 ${label}: its reason`);
    has(r, RECOVER_RERUN, `N7 ${label}: the gh-failed recovery`);
    assert.doesNotMatch(r.err, /delete/, `N7 ${label}: advises deleting nothing`);
    assert.deepEqual([...w.npmCalls('view'), ...w.npmCalls('publish')], [], `N7 ${label}: no view and no publish`);
  }
});

test('A8 across every case above (the N cases too), no gh call carries --clobber and no upload met a name already there', () => {
  const all = worlds.flatMap((s) => (fs.existsSync(path.join(s, 'log.jsonl')) ? cliRead(fs.readFileSync, fs, path.join(s, 'log.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []));
  assert.ok(all.length > 0, 'A8 the cases above left logs');
  assert.deepEqual(all.filter((x) => x.argv.includes('--clobber')), [], 'A8 no --clobber');
  assert.deepEqual(all.filter((x) => x.argv[0] === 'release' && x.argv[1] === 'upload' && x.exists), [], 'A8 no upload met a name already there');
  assert.deepEqual(all.filter((x) => x.argv[0] === 'release' && !(x.argv.includes('--repo') && x.argv[x.argv.indexOf('--repo') + 1] === R)), [], 'A8 every release call names --repo');
});
