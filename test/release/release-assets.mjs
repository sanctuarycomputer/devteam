#!/usr/bin/env node
// The script .github/workflows/release.yml's assets job runs to attach a release's pack and its provenance
// bundle to the GitHub release (kit-1051), and with --npm the script its npm job runs to publish that pack.
// Node 18 or later, built-ins only.
//
//   node test/release/release-assets.mjs --tag vX.Y.Z --repo <owner>/<repo> --commit <40-hex> --dir <dir>
//   node test/release/release-assets.mjs --npm --tag vX.Y.Z --repo <owner>/<repo> --commit <40-hex> --min-npm x.y.z
//
// Run from the root of a checkout of the release's commit. <pack> is npm pack's name for package.json's
// name at the tag's version, and its bundle is <pack>.sigstore.json; --dir holds exactly those two files.
// A pair is good when the pack is at most 64 MiB, the bundle is at most 1 MiB and is one Sigstore bundle
// (one JSON object, not JSON lines), and gh attestation verify passes for this repo's release.yml, the
// tag's ref and this commit. In order, refusing at the first problem:
//  1. This run's pair is good.
//  1b. The tag still names this commit (the tag's commit check; an annotated tag is read through to its
//      commit). A released tag is never moved, so this only guards a lifted ruleset.
//  2. The release's assets are read; others than the pair are left alone.
//  3. Neither of the pair there: the bundle, then the pack, are uploaded. Both there: they are kept when
//     they are a good pair for this commit, even when this run's bytes differ. One there: when it is this
//     run's file byte for byte, the other is uploaded. Anything else refuses.
//  4. After any upload the release's pair is read again and must be good.
// Nothing is ever replaced: no upload passes --clobber. gh reads GH_TOKEN itself; this reads no token.
// With --npm: the npm on PATH is at least --min-npm; the tag's commit check; the release's pair is
// downloaded and must be good; then npm view of <name>@<version> decides. npm at the pack's integrity:
// nothing to do. Not on npm (no output, or E404): npm publish of the downloaded pack, with provenance,
// which must exit 0. Another integrity, or any other answer: refused. npm runs with no user or global
// config and no npm_config_* variable, against registry.npmjs.org; its OIDC variables pass through.
// It prints what it did and ends "ok: …"; exit 0. A refusal prints "release-assets: refusing: <why>" on
// stderr, with the recovery after it for a refusal about the release: for a gh call that failed, re-run;
// for what was read and found wrong, delete the pair or the release; exit 1. Bad usage, 2.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from '../lib/cli-source.mjs';

export const PACK_MAX = 64 * 1024 * 1024;
export const BUNDLE_MAX = 1024 * 1024;
const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const TAG = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const REPO = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;
const SHA = /^[0-9a-f]{40}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const REGISTRY = '--registry=https://registry.npmjs.org/';
const VERIFY_TIMEOUT = 300_000;
const GH_TIMEOUT = 120_000;

class Refusal extends Error {
  constructor(why, recover) { super(why); this.recover = recover; }
}
const refuse = (why, recover) => { throw new Refusal(why, recover); };
const TAIL = '(a minor needs its release-prep PR first, a patch none); a released tag is never moved';
export const recoverPair = (pack, rerun = 're-run the failed jobs') => `recover: delete ${pack} and ${pack}.sigstore.json from the release and ${rerun}, or delete the release and cut the next version ${TAIL}`;
export const RECOVER_TAG = `recover: re-running this run can't help, since it keeps its old commit; delete the release and cut the next version ${TAIL}`;
// a gh call that failed or timed out found nothing wrong, so nothing is to be deleted (ruling m-20261128-154146743)
export const RECOVER_RERUN = 'recover: gh failed, so nothing is known to be wrong yet; re-run the failed jobs';

// npm pack's file name for a package name at a version
export const packName = (name, version) => `${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
// npm's integrity for a tarball's bytes
export const integrityOf = (buf) => `sha512-${crypto.createHash('sha512').update(buf).digest('base64')}`;

// how a spawned call ended, when it didn't exit 0
const failure = (r) => (r.error?.code === 'ENOENT' ? 'not on PATH' : r.status === null ? 'it did not finish' : `exit ${r.status}`);
const lastLine = (s) => (s ?? '').trim().split('\n').filter((l) => l && !/A complete log of this run can be found in/.test(l)).pop() ?? '';

// gh, by argv only; judged by its exit status, never by what it prints on stderr
export function gh(a, timeout = GH_TIMEOUT) {
  const r = spawnSync('gh', a, { encoding: 'utf8', timeout, maxBuffer: 1 << 26 });
  return { code: r.status, out: r.stdout ?? '', err: r.error ? r.error.message : (r.stderr ?? ''), how: failure(r) };
}

const regular = (f) => { try { return fs.lstatSync(f).isFile(); } catch { return false; } };

// is this pack and bundle a good pair for the tag's commit? { ok: true } or { ok: false, why }
export function goodPair(packPath, bundlePath, { tag, repo, commit }) {
  const pack = path.basename(packPath);
  const bundle = path.basename(bundlePath);
  if (!regular(packPath)) return { ok: false, why: `${pack} isn't a regular file` };
  if (!regular(bundlePath)) return { ok: false, why: `${bundle} isn't a regular file` };
  if (fs.statSync(packPath).size > PACK_MAX) return { ok: false, why: `${pack} is over 64 MiB` };
  if (fs.statSync(bundlePath).size > BUNDLE_MAX) return { ok: false, why: `${bundle} is over 1 MiB` };
  let b;
  try { b = JSON.parse(cliRead(fs.readFileSync, fs, bundlePath, 'utf8')); } catch { b = undefined; }
  if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.mediaType !== 'string' || !b.mediaType.startsWith('application/vnd.dev.sigstore.bundle')) {
    return { ok: false, why: `${bundle} isn't one bundle (one JSON object whose mediaType is a Sigstore bundle's)` };
  }
  const r = gh(['attestation', 'verify', packPath, '--bundle', bundlePath, '--repo', repo, '--signer-workflow', `${repo}/.github/workflows/release.yml`, '--source-ref', `refs/tags/${tag}`, '--source-digest', commit], VERIFY_TIMEOUT);
  // a verify that timed out or didn't start found nothing wrong; one that exited non-zero rejected the pair,
  // unless its own line is a network or API error (gh exits 1 for both), which its reader is told to check
  if (r.code === null) return { ok: false, rerun: true, why: `gh attestation verify failed (${r.how}): ${lastLine(r.err) || lastLine(r.out)}` };
  if (r.code !== 0) return { ok: false, why: `gh attestation verify failed (${r.how}): ${lastLine(r.err) || lastLine(r.out)} (if that line is a network or API error, re-run the failed jobs first)` };
  return { ok: true };
}

// the commit the tag names now, an annotated tag read through to its commit
export function tagCommit({ tag, repo }) {
  const read = (p) => {
    const r = gh(['api', p]);
    if (r.code !== 0) refuse(`can't read ${p} (${r.how}): ${lastLine(r.err)}`, RECOVER_RERUN);
    try { return JSON.parse(r.out).object; } catch { return refuse(`${p} isn't JSON`, RECOVER_TAG); }
  };
  let o = read(`repos/${repo}/git/ref/tags/${tag}`);
  if (o?.type === 'tag' && SHA.test(o.sha ?? '')) o = read(`repos/${repo}/git/tags/${o.sha}`);
  if (o?.type !== 'commit' || !SHA.test(o.sha ?? '')) refuse(`${tag} doesn't name a commit`, RECOVER_TAG);
  return o.sha;
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--npm' && !o.npm) { o.npm = true; continue; }
    if (!['--tag', '--repo', '--commit', '--dir', '--min-npm'].includes(k) || argv[i + 1] === undefined || o[k.slice(2)] !== undefined) return null;
    o[k.slice(2)] = argv[++i];
  }
  if (!o.tag || !o.repo || !o.commit) return null;
  if (o.npm ? o.dir !== undefined || !VERSION.test(o['min-npm'] ?? '') : !o.dir || o['min-npm'] !== undefined) return null;
  const m = REPO.exec(o.repo);
  if (!TAG.test(o.tag) || !m || /^\.+$/.test(m[1]) || /^\.+$/.test(m[2]) || !SHA.test(o.commit)) return null;
  return o;
}

function names(root, tag) {
  let name;
  try { name = JSON.parse(cliRead(fs.readFileSync, fs, path.join(root, 'package.json'), 'utf8')).name; } catch (e) { refuse(`can't read package.json (${e.message})`); }
  if (typeof name !== 'string' || name.length > 214 || !NAME.test(name)) refuse(`package.json's name ${JSON.stringify(name)} isn't an npm package name`);
  const pack = packName(name, tag.slice(1));
  return { name, pack, bundle: `${pack}.sigstore.json` };
}

export function upload(o, root = process.cwd(), print = (l) => console.log(l)) {
  const { tag, repo, commit, dir } = o;
  const { pack, bundle } = names(root, tag);
  const id = { tag, repo, commit };
  const recover = recoverPair(pack);
  let held;
  try { held = fs.readdirSync(dir).sort(); } catch (e) { refuse(`can't read --dir ${dir} (${e.message})`); }
  if (held.length !== 2 || held[0] !== pack || held[1] !== bundle || !regular(path.join(dir, pack)) || !regular(path.join(dir, bundle))) {
    refuse(`--dir ${dir} holds ${JSON.stringify(held)}, not exactly the regular files ${pack} and ${bundle}`);
  }
  const mine = { pack: path.join(dir, pack), bundle: path.join(dir, bundle) };
  // 1. this run's pair
  const own = goodPair(mine.pack, mine.bundle, id);
  if (!own.ok) refuse(`this run's pair doesn't verify: ${own.why}`, own.rerun ? RECOVER_RERUN : undefined);
  // 1b. the tag's commit check
  const now = tagCommit(id);
  if (now !== commit) refuse(`${tag} now names ${now}, not this run's ${commit}`, RECOVER_TAG);
  const scratch = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'release-assets-'));
  try {
    const list = () => {
      const r = gh(['release', 'view', tag, '--repo', repo, '--json', 'assets']);
      if (r.code !== 0) refuse(`can't read the release ${tag} in ${repo} (${r.how}): ${lastLine(r.err)}`, RECOVER_RERUN);
      let a;
      try { a = JSON.parse(r.out).assets; } catch { a = undefined; }
      if (!Array.isArray(a) || a.some((x) => typeof x?.name !== 'string')) refuse(`the release ${tag}'s asset list isn't JSON`, recover);
      return new Set(a.map((x) => x.name).filter((n) => n === pack || n === bundle));
    };
    // each download into a folder of its own, so gh never meets a file already there
    const download = (n) => {
      const d = fs.mkdtempSync(path.join(scratch, 'dl-'));
      const r = gh(['release', 'download', tag, '--repo', repo, '--pattern', n, '--dir', d]);
      if (r.code !== 0) refuse(`can't download ${n} from the release ${tag} (${r.how}): ${lastLine(r.err)}`, RECOVER_RERUN);
      const f = path.join(d, n);
      if (!regular(f) || fs.readdirSync(d).length !== 1) refuse(`downloading ${n} from the release ${tag} gave ${JSON.stringify(fs.readdirSync(d))}`, recover);
      return f;
    };
    const send = (f) => {
      const r = gh(['release', 'upload', tag, f, '--repo', repo]);
      if (r.code !== 0) refuse(`can't upload ${path.basename(f)} to the release ${tag} (${r.how}): ${lastLine(r.err)}`, RECOVER_RERUN);
      print(`uploaded: ${path.basename(f)}`);
    };
    const same = (a, b) => fs.statSync(a).size === fs.statSync(b).size && cliRead(fs.readFileSync, fs, a).equals(cliRead(fs.readFileSync, fs, b));
    // 2. and 3.
    const there = list();
    if (there.size === 2) {
      const r = goodPair(download(pack), download(bundle), id);
      if (!r.ok) refuse(`the release's pair doesn't verify for ${commit}: ${r.why}`, r.rerun ? RECOVER_RERUN : recover);
      print(`kept: the release's pair verifies for ${commit}`);
      print(`ok: ${tag} holds ${pack} and ${bundle}, verified for ${commit}`);
      return;
    }
    if (there.size === 0) {
      send(mine.bundle);
      send(mine.pack);
    } else {
      const [one] = there;
      const other = one === pack ? bundle : pack;
      const theirs = download(one);
      const ours = one === pack ? mine.pack : mine.bundle;
      if (fs.statSync(theirs).size > (one === pack ? PACK_MAX : BUNDLE_MAX)) refuse(`the release's ${one} is over ${one === pack ? '64' : '1'} MiB`, recover);
      if (!same(theirs, ours)) refuse(`the release holds ${one} but not ${other}, and its ${one} isn't this run's byte for byte`, recover);
      send(one === pack ? mine.bundle : mine.pack);
    }
    // 4. the end state
    const after = list();
    for (const n of [pack, bundle]) if (!after.has(n)) refuse(`after the upload the release lacks ${n}`, recover);
    const end = goodPair(download(pack), download(bundle), id);
    if (!end.ok) refuse(`after the upload the release's pair doesn't verify for ${commit}: ${end.why}`, end.rerun ? RECOVER_RERUN : recover);
    print(`ok: ${tag} holds ${pack} and ${bundle}, verified for ${commit}`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

const newer = (have, need) => {
  const h = have.split('.').map(Number);
  const n = need.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (h[i] !== n[i]) return h[i] > n[i];
  return true;
};

export function npmPublish(o, root = process.cwd(), print = (l) => console.log(l)) {
  const { tag, repo, commit } = o;
  const { name, pack, bundle } = names(root, tag);
  const version = tag.slice(1);
  const id = { tag, repo, commit };
  // the assets job passed, so a re-run of failed jobs wouldn't upload the pair again (task-3 T3-6)
  const recover = recoverPair(pack, 're-run all jobs');
  const scratch = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'release-assets-'));
  try {
    // npm with no user or global config and no npm_config_* variable (package-check.mjs's rule)
    const user = path.join(scratch, 'npmrc-user');
    const global = path.join(scratch, 'npmrc-global');
    fs.writeFileSync(user, '');
    fs.writeFileSync(global, '');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_config_/i.test(k)));
    env.npm_config_userconfig = user;
    env.npm_config_globalconfig = global;
    const npm = (a) => {
      // from the scratch folder, so no .npmrc in the checkout applies (task-3 T3-5)
      const r = spawnSync('npm', a, { cwd: scratch, env, encoding: 'utf8', timeout: GH_TIMEOUT, maxBuffer: 1 << 26 });
      return { code: r.status, out: r.stdout ?? '', err: r.error ? r.error.message : (r.stderr ?? ''), how: failure(r) };
    };
    // 1. npm's version
    const v = npm(['--version']);
    const have = v.out.trim();
    if (v.code !== 0 || !VERSION.test(have)) refuse(`can't read npm's version (${v.how}): ${lastLine(v.err) || have}`);
    if (!newer(have, o['min-npm'])) refuse(`npm ${have} is older than ${o['min-npm']}`);
    // 2. the tag's commit check, then the release's pair
    const now = tagCommit(id);
    if (now !== commit) refuse(`${tag} now names ${now}, not this run's ${commit}`, RECOVER_TAG);
    const r = gh(['release', 'view', tag, '--repo', repo, '--json', 'assets']);
    if (r.code !== 0) refuse(`can't read the release ${tag} in ${repo} (${r.how}): ${lastLine(r.err)}`, RECOVER_RERUN);
    let a;
    try { a = JSON.parse(r.out).assets; } catch { a = undefined; }
    if (!Array.isArray(a) || a.some((x) => typeof x?.name !== 'string')) refuse(`the release ${tag}'s asset list isn't JSON`, recover);
    for (const n of [pack, bundle]) if (!a.some((x) => x.name === n)) refuse(`the release lacks ${n}`, recover);
    const got = {};
    for (const n of [pack, bundle]) {
      const d = fs.mkdtempSync(path.join(scratch, 'dl-'));
      const g = gh(['release', 'download', tag, '--repo', repo, '--pattern', n, '--dir', d]);
      if (g.code !== 0) refuse(`can't download ${n} from the release ${tag} (${g.how}): ${lastLine(g.err)}`, RECOVER_RERUN);
      got[n] = path.join(d, n);
      if (!regular(got[n]) || fs.readdirSync(d).length !== 1) refuse(`downloading ${n} from the release ${tag} gave ${JSON.stringify(fs.readdirSync(d))}`, recover);
    }
    const ok = goodPair(got[pack], got[bundle], id);
    if (!ok.ok) refuse(`the release's pair doesn't verify for ${commit}: ${ok.why}`, ok.rerun ? RECOVER_RERUN : recover);
    // 3. what npm has
    const integrity = integrityOf(cliRead(fs.readFileSync, fs, got[pack]));
    const view = npm(['view', `${name}@${version}`, 'dist.integrity', '--json', REGISTRY]);
    let answer;
    const text = view.out.trim();
    try { answer = text === '' ? undefined : JSON.parse(text); } catch { refuse(`can't read npm: npm view printed ${JSON.stringify(text.slice(0, 200))}; re-run the job`); }
    let published;
    if (view.code === 0 && answer === undefined) published = false;
    else if (view.code !== 0 && answer?.error?.code === 'E404') published = false;
    else if (view.code === 0 && typeof answer === 'string') published = answer;
    else refuse(`can't read npm (npm view ${view.how}: ${text.slice(0, 200) || lastLine(view.err)}); re-run the job`);
    if (published === integrity) {
      print(`ok: npm already has ${name}@${version} at the pack's integrity`);
      return;
    }
    if (published !== false) refuse(`npm has ${name}@${version} at another integrity (${published}, not the pack's ${integrity}); npm never takes a version twice, so the fix is the next release`);
    const p = npm(['publish', got[pack], '--access', 'public', '--provenance', '--ignore-scripts', REGISTRY]);
    if (p.code !== 0) refuse(`npm publish failed (${p.how}): ${lastLine(p.err) || lastLine(p.out)}`);
    print(`ok: published ${name}@${version} to npm`);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function main(argv) {
  const o = args(argv);
  if (!o) {
    process.stderr.write('usage: node test/release/release-assets.mjs --tag vX.Y.Z --repo <owner>/<repo> --commit <40-hex> --dir <dir>\n       node test/release/release-assets.mjs --npm --tag vX.Y.Z --repo <owner>/<repo> --commit <40-hex> --min-npm x.y.z\n');
    return 2;
  }
  try {
    if (o.npm) npmPublish(o);
    else upload(o);
    return 0;
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    process.stderr.write(`release-assets: refusing: ${e.message}\n${e.recover ? `${e.recover}\n` : ''}`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
