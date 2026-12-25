/* imports start */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DAY } from './base.mjs';
import { ENTRY } from './state.mjs';
import { SETTINGS_DEFAULTS } from './settings-defaults.mjs';
import { appendLog } from './log-sync.mjs';
import { commonDir } from './state.mjs';
import { cwdIsHome } from './state.mjs';
import { devteamDir } from './state.mjs';
import { die } from './base.mjs';
import { flagStr } from './state.mjs';
import { flags } from './state.mjs';
import { fold } from './log.mjs';
import { git } from './base.mjs';
import { integrity } from './log.mjs';
import { json } from './base.mjs';
import { kitDir } from './state.mjs';
import { logKey } from './log-sync.mjs';
import { logObjects } from './log-sync.mjs';
import { logWriter } from './log.mjs';
import { mainRef } from './log.mjs';
import { mainRoot } from './state.mjs';
import { out } from './base.mjs';
import { packageSourceAt } from './settings.mjs';
import { positional } from './state.mjs';
import { projectInRepo } from './state.mjs';
import { recurringRegistry } from './state.mjs';
import { redactUrl } from './links.mjs';
import { releaseParts } from './pr-checks.mjs';
import { repo } from './repos.mjs';
import { settingsAt } from './settings.mjs';
import { sha256 } from './lens.mjs';
import { spawnSync } from 'node:child_process';
import { unreachable } from './box-pins.mjs';
import { warn } from './base.mjs';
import { withLock } from './log.mjs';
import { writerClass } from './log.mjs';
/* imports end */
// kit-install@1 (feature kit-package-dist): an instance pins the kit's npm package in two files, installs
// it verified beside the copy it runs, and from layout 2 runs it. The rules every package, merge, chore,
// dashboard and launcher step keeps:
// - Settings. package_name (default @sanctuarycomputer/devteam) and alpha (default true) are owner
//   settings. Every check reads package_name and upstream_repo from main's committed settings
//   (settingsAt(main)), never from a PR's head or loadSettings().
// - The pin pair. docs/devteam/package.json and docs/devteam/package-lock.json are packagePinPair's output
//   for the registry's manifest of the version, byte for byte. layout is the manifest's devteam.layout (1
//   or 2), read, never guessed: a manifest without one is refused, and so is one that disagrees with the
//   tag's launcher marker (below). For a PR that changes either file the expected version is
//   upstream_base at its head without the v; a pin naming another version is refused, and so is a PR
//   that deletes the pair (the fix: restore main's pair, or package pin <tag>).
// - npm. The calls are exactly npm view <name>@<version> [<field>] [--json], npm ci [--dry-run] and npm
//   audit signatures, each with --registry=<the registry>, --ignore-scripts, --prefix=<the folder it runs
//   in> and --workspaces=false, each once, and no other argument in any form (no second or scoped registry,
//   no --reg or --registry <url>, no ignore-scripts negation, no other prefix or workspace flag, no
//   --userconfig or --globalconfig). With the last two npm never walks up to a package.json, its workspaces,
//   its lock or an .npmrc above that folder (a workspace root above .kit would otherwise install its own
//   lock, bytes the pin never named), so a workspace root or an .npmrc above changes nothing and is not
//   refused (C4 runs real npm to show it). Each runs with npm_config_userconfig and npm_config_globalconfig naming
//   two different empty files (regular files; npm refuses one file for both), with no other variable whose
//   name starts with npm_config_ in any letter case in its environment: those two names are lower-case,
//   and NPM_CONFIG_USERCONFIG or any other spelling is another variable to drop (npm reads the prefix in
//   any letter case: npm_config_*, NPM_CONFIG_* and a mixed spelling such as Npm_Config_* alike, a scoped
//   npm_config_@scope:registry included), and in a folder the step made that holds no .npmrc: ci and
//   audit in .kit/<version>-<hash>/, view in its own folder made outside the checkout (mkdtemp under
//   os.tmpdir()) holding only a package.json the step writes ({}). An npm
//   older than 9.5 can't verify attestations: a finding before layout 2, a refusal from it. A registry
//   that can't be reached is not a refusal: a fetch or npm call that gets no answer in time, a network
//   error, or any status but 200 and 404 (a 5xx, a 429), and an npm call that fails with a network code
//   (ECONN*, ETIMEDOUT, EAI_AGAIN) or E5xx/E429, are unreachable, never a refusal. Unreachable is a finding
//   before layout 2; from it the step stops, changes nothing (current, verified.json and the pair stay as
//   they were, and nothing records the version as refused), and the next run tries again. An npm E404 for
//   the version is unpublished: a finding before layout 2, a refusal from it. EINTEGRITY is a refusal.
// - The registry is https://registry.npmjs.org/. DEVTEAM_NPM_REGISTRY, for tests, replaces it only when it
//   is exactly http://127.0.0.1:<port>/ (port 1 to 65535, no leading zero, the final slash, nothing after
//   it). Unset or empty, it is the public registry; any other value (localhost, [::1], https, a path) stops
//   the command with exit 1 naming the
//   variable, and is never used or passed over for the public one. Set, it is the --registry of every npm
//   call and the base of the kit's own fetches, and package status names it. It adds no reach: whoever
//   sets the kit's environment can already run code in it (NODE_OPTIONS, PATH). The kit's own fetches
//   never follow a redirect (redirect: 'manual'): a 3xx is unreachable, so no answer comes from another
//   host.
// - Provenance. The bundle at <registry>-/npm/v1/attestations/<name>@<version> is fetched once (15 s, at
//   most 1 MiB). Its guards, in order, each a refusal naming the first that fails: the fetch answers 200 or
//   404 (else unreachable, as above); not a 404 (no attestation); JSON with an attestations list;
//   exactly one entry whose predicateType is https://slsa.dev/provenance/v1; its bundle.dsseEnvelope.payload
//   is base64 of a JSON in-toto statement; subject is exactly one entry, whose digest.sha512 (128 hex) is
//   the integrity's sha512; predicate.buildDefinition.externalParameters.workflow has repository
//   https://github.com/<upstream_repo>, path .github/workflows/release.yml and ref refs/tags/v<version>;
//   predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit is the tag's commit in upstream_repo,
//   on its default branch. npm audit signatures must then pass on the installed tree and report the
//   package's attestation verified (its "has a verified attestation" line; passing on registry signatures
//   alone is a refusal from layout 2, a finding before): it checks the signature, the kit the claims. The
//   bundle the kit reads and the one npm verifies are fetched separately: a registry serving different
//   bytes to each is a named limit.
// - The install tree. docs/devteam/.kit/<version>-<first 12 hex of the integrity's sha512>/ holds the pair,
//   node_modules/<name>/ (and whatever else npm writes there) and verified.json. Folders are made under
//   withLock(.kit/.lock); current and the previous folder are kept, and a folder a live process holds open
//   is never removed.
// - current. docs/devteam/.kit/current is a relative symlink whose target is one folder's name, or, where
//   the file system holds no symlink, a file of at most 64 bytes holding that name and one newline; every
//   reader takes both, and switches it by an atomic rename. A name is <X.Y.Z>-<12 hex> and must be a
//   real folder (not a symlink) directly beside current. Anything else (an absolute or ../ target, a / in
//   the name, a missing folder, a folder that is a symlink, an empty file, a second line, a bigger file)
//   is no current: never followed, read as nothing installed.
// - Never committed. docs/devteam/.kit must be a real folder (lstat); a symlink or anything else there is
//   read as nothing installed. Its ignore line is .kit, with no slash, so a symlink of that name is ignored
//   too, and merge refuses a PR that adds or changes docs/devteam/.kit itself or any path under it, where
//   each of a path's first three components is compared as git compares .git on any file system:
//   case-insensitively, after Unicode NFC normalisation, with the code points HFS+ ignores removed (U+200C
//   to U+200F, U+202A to U+202E, U+206A to U+206F, U+FEFF), with a trailing run of dots and spaces dropped,
//   and a component that is the name's NTFS 8.3 short name (DEVTEA~<digit>, KIT~<digit>) matching too; a
//   component is cut at its first ':' (an NTFS stream: .kit::$INDEX_ALLOCATION, .kit:x) and a '\' is read
//   as a separator (.kit\x), as git's is_ntfs_dotgit does; so
//   .KIT/, Docs/DevTeam/.kit/, .kit./ and KIT~1/ are .kit. An install is only ever made on the machine, by
//   the step. The ignore line does not fold case on a case-sensitive file system; merge's refusal is what
//   stops .KIT.
// - verified.json: { v: 1, name, version, layout, integrity, integrity_ok, provenance_ok, provenance:
//   { repo (owner/name), workflow, ref, commit }, at (UTC, toISOString) }, in that order, at most 4 KiB.
//   The install step writes it last, by an atomic rename, only once both checks pass, so it never writes
//   an _ok that is false. A reader takes a folder as verified only when its record parses, holds every
//   field with its type, both _ok are true, and name, version, layout and integrity agree with the folder's
//   name and its pair; anything else (no record, a false _ok, a field missing or of another type, a
//   mismatch, too big) is unverified, and nothing runs or serves it.
// - The hub tree. The install step, run for a verified layout-2 version newer than the hub's current, also
//   installs it into ~/.devteam/hub/<version>-<hash>/ by the same step and checks, under
//   withLock(~/.devteam/hub/.lock), with its own verified.json, then switches ~/.devteam/hub/current the
//   same way. ~/.devteam/hub must be a real folder (lstat), and its current is read as .kit's is. The hub
//   keeps current and the previous folder. A layout-1 install never touches it.
// - The launcher. Its second line is exactly // devteam-launcher: kit-package@1. Merge's launcher-tag rule
//   looks for it in a tag's docs/devteam/scripts/devteam.mjs (that tag is layout 2), and the launcher
//   refuses to run a target that carries it.
// - The command. devteam.mjs package pin <tag> | package install [--version v] [--into <dir>] (no project
//   needed) | package status [--json].
// The fakes: test/fixtures/kit-install/ (the trees, the pair, the registry's packages) and
// test/lib/fake-registry.mjs (a loopback registry and an npm that keeps these rules or says which it saw
// broken). packagePinPair is loaded alone by its test: it names nothing outside its body, and no line of
// it is a bare closing brace but its last.
// kit-install@2 (kit-1050, design kit-package-dist revision 4): a second source, GitHub's release files,
// until npm is set up. Every kit-install@1 rule stays; this adds:
// - The setting. package_source is github or npm, an owner setting (governance-edit) read from main's
//   committed settings as package_name is. Set, it is the source. Any other value is withheld, and what
//   reads it checks it where it is used. Unset (kit-1975), the source is worked out for each version from
//   what the two publish, never from a log: github, until npm has name@version with the integrity of its
//   GitHub release (npmHasRelease says ready), then npm. No npm, no answer or another integrity leaves it
//   github. package pin and package install --into work it out so. Merge holds a changed pin in
//   the npm form to its GitHub release: other bytes refuse it, and a release that is missing or can't be
//   reached leaves it unverified (a skip at layout 1, a refusal at layout 2). One in the GitHub form it
//   takes always, checked in full by its own form: npm may have got the version since it was pinned. package install follows main's pin, whatever is set.
// - The pair's GitHub form. packagePinPair takes resolved as the registry's tarball URL or as exactly
//   https://github.com/<upstream_repo>/releases/download/v<version>/<pack>. <pack> is npm pack's file name:
//   the name without its @, its / as -, then -<version>.tgz. Each part of the repository matches
//   [A-Za-z0-9_.-]+ and is not only dots, and the string is compared whole. Only resolved differs between
//   the forms; which repository is right is each caller's check against main's upstream_repo.
// - githubAsset(url, kind) fetches one release asset (kind pack or bundle) in a child with an empty
//   environment, through node's https with no agent. The url must be https://github.com/..., exactly its own
//   href. It follows at most 5 redirects, each https, with no user or port, to github.com or a host ending
//   in .githubusercontent.com. Each request has 15 s from its creation to its headers, and the whole call
//   120 s (the child is killed at 130 s). The cap is 64 MiB for a pack and 1 MiB for a bundle: a larger
//   length or body is refused, and a body cut short is never ok. It sends exactly user-agent devteam,
//   accept application/octet-stream and accept-encoding identity, and no Authorization header or token,
//   ever. It returns { ok, unreachable, unpublished, refused, why, bytes, url, redirects }: a 404 is
//   unpublished; no answer in time, a network error, a 5xx or 429 is unreachable; any other answer is
//   refused, by name. url is the last URL asked without its user, query or fragment (a signed query is a
//   short-lived key), and no why names them either. GitHub's hosts are trusted for availability only: what the bytes are is checked by
//   their pinned integrity and their signed bundle.
// - Tests. DEVTEAM_GITHUB_DOWNLOAD, set and not empty, must be exactly http://127.0.0.1:<port>/ (as
//   DEVTEAM_NPM_REGISTRY is), or githubAsset throws EDEVTEAMGITHUB before any request. Set, every rule
//   above still holds over the https URLs; only the transport changes: https://github.com/<p> goes to
//   <base><p> and https://<host>/<p> under githubusercontent.com to <base>-/githubusercontent/<host>/<p>.
//   DEVTEAM_SIGSTORE_TEST_CA, a test trust root, is taken only beside a loopback DEVTEAM_NPM_REGISTRY or
//   DEVTEAM_GITHUB_DOWNLOAD.
// - packManifest(bytes) reads a pack's package/package.json in a child, as npm would install it. It takes
//   only what npm pack writes (one whole gzip member, ustar headers in node-tar's own encoding, files,
//   directories and pax path records) and refuses anything else, so an archive npm's reader could decode
//   another way is refused, never misread. A pax-named entry is held to every rule under both of its names.
//   It returns { ok, manifest: { name, version, layout, dependencies }, files, bins } or { ok: false,
//   refused, why }: files is every file as { path, size, sha256 } and bins each key npm links in
//   node_modules/.bin/ with its file. The name, version, layout and dependencies are each caller's check.
// - The second check after install. Whoever installs a pack (kit-1054) then reads the installed tree
//   without following links, and it must be exactly files and bins with that manifest; any difference
//   refuses the install and removes it. So what lands is what packManifest read, whatever npm's reader did.
// The fake GitHub is in test/lib/fake-registry.mjs, on the fake registry's port: each release's pack and
// bundle (an attest-build-provenance bundle signed by the fake's test CA, with an inclusion proof and a
// checkpoint) and the failures GITHUB_FAILURES names.
export function packagePinPair(pin) {
  const no = (why) => { throw new Error(`packagePinPair: ${why}`); };
  const KEYS = ['name', 'version', 'integrity', 'resolved', 'layout'];
  if (!pin || typeof pin !== 'object' || Array.isArray(pin)) no('takes { name, version, integrity, resolved, layout }');
  if (Object.keys(pin).some((k) => !KEYS.includes(k))) no('takes only name, version, integrity, resolved and layout');
  const { name, version, integrity, resolved, layout } = pin;
  if (typeof name !== 'string' || name.length > 214 || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)) no('name is not an npm package name');
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(version)) no('version is not X.Y.Z');
  if (typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) no('integrity is not one sha512');
  // kit-install@2: the registry's tarball, or the GitHub release asset of any <owner>/<repo> (each caller
  // checks it is main's upstream_repo), its file npm pack's name; either compared as a whole string
  const pack = `${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
  const gh = typeof resolved === 'string' ? /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/releases\/download\//.exec(resolved) : null;
  const ghOk = gh !== null && !/^\.+$/.test(gh[1]) && !/^\.+$/.test(gh[2]) && resolved === `https://github.com/${gh[1]}/${gh[2]}/releases/download/v${version}/${pack}`;
  if (resolved !== `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz` && !ghOk) no("resolved is not the public registry's tarball of name@version, nor a GitHub release asset of it");
  if (layout !== 1 && layout !== 2) no('layout is not 1 or 2');
  const dependencies = { [name]: version };
  const text = (o) => `${JSON.stringify(o, null, 2)}\n`;
  return {
    'package.json': text({ name: 'devteam-instance', private: true, dependencies, devteam: { layout } }),
    'package-lock.json': text({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${name}`]: { version, resolved, integrity } } }),
  };
}
// githubAsset (kit-install@2): one GitHub release asset, fetched in a child so its callers stay
// synchronous. url is https://github.com/…; kind is 'pack' (at most 64 MiB) or 'bundle' (at most 1 MiB).
// It returns { ok, unreachable, unpublished, refused, why, bytes, url, redirects } (the contract above
// packagePinPair) and throws only for a DEVTEAM_GITHUB_DOWNLOAD that isn't a test's loopback origin (code
// EDEVTEAMGITHUB). The child's code is a string whose every line is indented.
export function githubAsset(url, kind) {
  const set = process.env.DEVTEAM_GITHUB_DOWNLOAD ?? '';
  const port = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/$/.exec(set)?.[1];
  if (set !== '' && !(Number(port) <= 65535)) {
    const e = new Error(`DEVTEAM_GITHUB_DOWNLOAD is ${JSON.stringify(set.slice(0, 200))}: it may only be http://127.0.0.1:<port>/ (a test's fake GitHub), or unset for github.com`);
    e.code = 'EDEVTEAMGITHUB';
    throw e;
  }
  const base = { ok: false, unreachable: false, unpublished: false, refused: null, why: null, bytes: null, url: null, redirects: 0 };
  // url and why name a URL without its userinfo, query or fragment (a signed query is a short-lived key)
  const bare = (v) => { try { const x = new URL(v); x.username = ''; x.password = ''; x.search = ''; x.hash = ''; return x.href; } catch { return null; } };
  const cut = (v) => JSON.stringify(String(v ?? '').replace(/[?#][^]*$/, '').replace(/^([a-z][a-z0-9+.-]*:[/][/])[^/@]*@/i, '$1')).slice(0, 200);
  const max = kind === 'pack' ? 64 * 1024 * 1024 : kind === 'bundle' ? 1024 * 1024 : 0;
  if (typeof kind !== 'string' || !max) return { ...base, refused: 'input', why: `kind ${cut(kind)} is not pack or bundle` };
  let u = null;
  if (typeof url === 'string' && url.length <= 2048) { try { u = new URL(url); } catch {} }
  if (!u || u.href !== url || u.protocol !== 'https:' || u.hostname !== 'github.com' || u.username || u.password || u.port !== '') return { ...base, refused: 'url', why: `${cut(url)} is not an https URL on github.com` };
  let dir;
  try { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-github-')); } catch (e) { return { ...base, unreachable: true, url: bare(url), why: `can't make a folder under ${os.tmpdir()} to fetch into (${e.code ?? e.message})` }; }
  const out = path.join(dir, 'asset');
  const code = `
    const https = require('node:https'), http = require('node:http'), fs = require('node:fs');
    const [start, test, max, out] = ${JSON.stringify([url, set, max, out])};
    let over = false;
    const done = (r) => { if (over) return; over = true; process.stdout.write(JSON.stringify(r)); process.exit(0); };
    setTimeout(() => done({ down: 'no whole answer in 120 s' }), 120000);
    const ours = (u) => u.protocol === 'https:' && !u.username && !u.password && u.port === '' && (u.hostname === 'github.com' || /^([a-z0-9-]+\\.)+githubusercontent\\.com$/.test(u.hostname));
    const where = (u) => (test === '' ? u : new URL(u.hostname === 'github.com' ? test + u.pathname.slice(1) + u.search : test + '-/githubusercontent/' + u.hostname + u.pathname + u.search));
    let hops = 0;
    const ask = (u) => {
      const t = where(u);
      const req = (t.protocol === 'https:' ? https : http).request(t, { method: 'GET', agent: false, headers: { 'user-agent': 'devteam', accept: 'application/octet-stream', 'accept-encoding': 'identity' } });
      const head = setTimeout(() => { req.destroy(); done({ down: 'no answer in 15 s', url: u.href, hops }); }, 15000);
      req.on('error', (e) => done({ down: String(e?.code ?? e?.message ?? 'error'), url: u.href, hops }));
      req.on('response', (res) => {
        clearTimeout(head);
        const s = res.statusCode;
        if ([301, 302, 303, 307, 308].includes(s)) {
          res.resume();
          const loc = res.headers.location;
          let next = null;
          try { if (typeof loc === 'string' && loc.length <= 2048) next = new URL(loc, u); } catch {}
          if (!next || !ours(next)) return done({ refused: 'redirect', why: 'a ' + s + ' from ' + u.host + ' to ' + JSON.stringify(String(loc ?? '').replace(/[?#][^]*$/, '').replace(/^([a-z][a-z0-9+.-]*:[/][/])[^/@]*@/i, '$1')).slice(0, 200) + ', not an https URL on github.com or *.githubusercontent.com', url: u.href, hops });
          if (++hops > 5) return done({ refused: 'redirects', why: 'more than 5 redirects', url: u.href, hops: 5 });
          return ask(next);
        }
        if (s !== 200) { res.resume(); return done({ status: s, url: u.href, hops }); }
        const len = res.headers['content-length'];
        if (len !== undefined && Number(len) > max) { req.destroy(); return done({ refused: 'too-big', why: 'it declares ' + len + ' bytes, over ' + max, url: u.href, hops }); }
        const fd = fs.openSync(out, 'w');
        let n = 0;
        res.on('data', (c) => { n += c.length; if (n > max) { req.destroy(); return done({ refused: 'too-big', why: 'it runs past ' + max + ' bytes', url: u.href, hops }); } fs.writeSync(fd, c); });
        res.on('aborted', () => done({ down: 'the answer was cut off', url: u.href, hops }));
        res.on('error', (e) => done({ down: String(e?.code ?? 'error'), url: u.href, hops }));
        // a body shorter than its declared length is cut, whatever events node gave for it
        res.on('end', () => { fs.closeSync(fd); if (len !== undefined && n !== Number(len)) return done({ down: 'the answer was cut off', url: u.href, hops }); done({ ok: true, url: u.href, hops, n }); });
      });
      req.end();
    };
    ask(new URL(start));`;
  try {
    const f = spawnSync(process.execPath, ['-e', code], { env: {}, encoding: 'utf8', timeout: 130000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1024 * 1024 });
    let got = null;
    try { got = JSON.parse(f.stdout); } catch {}
    const at = { url: bare(got?.url ?? url), redirects: got?.hops ?? 0 };
    if (!got) return { ...base, ...at, unreachable: true, why: `the fetch of ${cut(url)} gave no answer (${f.error?.code ?? f.signal ?? `exit ${f.status}`})` };
    if (got.down) return { ...base, ...at, unreachable: true, why: `${cut(at.url)} can't be reached: ${got.down}` };
    if (got.refused) return { ...base, ...at, refused: got.refused, why: `${cut(at.url)}: ${got.why}` };
    if (got.status === 404) return { ...base, ...at, unpublished: true, why: `${cut(at.url)} is not there (404)` };
    if (got.status === 429 || got.status >= 500) return { ...base, ...at, unreachable: true, why: `${cut(at.url)} answered ${got.status}` };
    if (got.status !== undefined) return { ...base, ...at, refused: 'status', why: `${cut(at.url)} answered ${got.status}` };
    const bytes = fs.readFileSync(out);
    if (bytes.length !== got.n || bytes.length > max) return { ...base, ...at, unreachable: true, why: `the fetch of ${cut(at.url)} wrote ${bytes.length} bytes of ${got.n}` };
    return { ...base, ...at, ok: true, bytes };
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a folder left in the temp folder changes no answer */ } }
}
// packManifest (kit-install@2): the pack's own package/package.json, read as npm installs it (the
// contract above packagePinPair), in a child so the kit needs no zlib import. It returns { ok: true,
// manifest: { name, version, layout, dependencies }, files: [{ path, size, sha256 }] (sorted, package/
// dropped), bins: { <key>: <path> } (as npm links them) } or { ok: false, refused, why }, and throws
// nothing. The file list is what a second check after install holds the installed tree to.
// The child's code is a string whose every line is indented.
export function packManifest(bytes) {
  const no = (refused, why) => ({ ok: false, refused, why });
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) return no('input', 'the pack is not bytes');
  if (bytes.length > 64 * 1024 * 1024) return no('too-big', `the pack is ${bytes.length} bytes, over 64 MiB`);
  const code = `
    const zlib = require('node:zlib'), fs = require('node:fs'), crypto = require('node:crypto');
    const MIB = 1024 * 1024;
    // the answer is written whole before the exit: a queued pipe write would be dropped by it
    const say = (o) => { const b = Buffer.from(JSON.stringify(o)); for (let i = 0; i < b.length;) { try { i += fs.writeSync(1, b, i); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } process.exit(0); };
    const no = (refused, why) => say({ ok: false, refused, why });
    (() => {
    let tar;
    const input = fs.readFileSync(0);
    let engine;
    try { ({ buffer: tar, engine } = zlib.gunzipSync(input, { maxOutputLength: 256 * MIB, info: true })); } catch (e) { return e?.code === 'ERR_BUFFER_TOO_LARGE' ? no('too-big', 'the pack unzips to over 256 MiB') : no('gzip', 'the pack is not gzip'); }
    // one gzip member, every byte of it read: a streaming reader (npm's) and this one then unzip the same bytes
    if (engine.bytesWritten !== input.length) return no('gzip', 'the pack has bytes after its gzip data');
    if (input.length < 18 || input.readUInt32LE(input.length - 4) !== tar.length) return no('gzip', 'the pack is not one gzip member');
    // only what npm pack writes, field for field as node-tar's encoder does: ustar headers of type 0, 5 or
    // pax x, every string field UTF-8 then NULs to its end, every number field octal as node-tar pads it,
    // no link target, pax records of path, mtime and size only, names under package/ with no empty, . or
    // .. component and no \ or :, the names directly under package/ ASCII. Read so, node-tar (strip 1,
    // pacote's filter) decodes every entry as this walk does; anything else is refused
    const strField = (b) => { const i = b.indexOf(0); const s = i < 0 ? b : b.subarray(0, i); if (i >= 0 && !b.subarray(i).every((x) => x === 0)) return null; const t = s.toString('utf8'); return Buffer.from(t, 'utf8').equals(s) && !/[\\u0000-\\u001f\\u007f]/.test(t) ? t : null; };
    const numField = (b, empty) => { const t = b.toString('latin1'); if (empty && b.every((x) => x === 0)) return 0; const n = b.length; return new RegExp('^(?:[0-7]{' + (n - 1) + '}\\u0000|[0-7]{' + (n - 2) + '} \\u0000)$').test(t) ? parseInt(t.slice(0, n - 1).trim(), 8) : NaN; };
    const cksField = (b) => { const t = b.toString('latin1'); return /^(?:[0-7]{6} \\u0000|[0-7]{6}\\u0000 |[0-7]{7}\\u0000)$/.test(t) ? parseInt(t.slice(0, 7).trim(), 8) : NaN; };
    const paxRecords = (b) => {
      const t = b.toString('utf8');
      if (!Buffer.from(t, 'utf8').equals(b)) return null;
      const kv = {};
      for (let i = 0; i < b.length;) {
        const m = /^([1-9][0-9]*) ([a-z]+)=/.exec(b.subarray(i, i + 64).toString('latin1'));
        if (!m) return null;
        const len = Number(m[1]);
        if (i + len > b.length || b[i + len - 1] !== 10) return null;
        const v = b.subarray(i + m[0].length, i + len - 1).toString('utf8');
        if (m[2] === 'linkpath') return 'link';
        if (v.includes('\\n') || v.includes('\\u0000') || kv[m[2]] !== undefined) return null;
        if (m[2] === 'path' ? v === '' : m[2] === 'size' ? !/^(0|[1-9][0-9]*)$/.test(v) : m[2] === 'mtime' ? !/^[0-9]+(\\.[0-9]+)?$/.test(v) : true) return null;
        kv[m[2]] = v;
        i += len;
      }
      return kv;
    };
    let ex = null, zero = 0;
    const entries = [];
    const okName = (n, dir) => { const p = dir && n.endsWith('/') ? n.slice(0, -1) : n; const parts = p.split('/'); return parts[0] === 'package' && (dir || parts.length > 1) && parts.every((c) => c !== '' && c !== '.' && c !== '..' && !['node_modules', '.gitignore', '.npmignore'].includes(c.toLowerCase())) && !/[\\\\:]/.test(n) && (parts.length < 2 || /^[\\x20-\\x7e]+$/.test(parts[1])); };
    for (let o = 0; o < tar.length;) {
      if (o + 512 > tar.length) return no('tar', zero === 2 ? 'the archive is not whole blocks' : 'the archive ends before its two zero blocks');
      const h = tar.subarray(o, o + 512);
      if (zero === 2) { if (tar.subarray(o).every((x) => x === 0)) break; return no('tar', 'there is more after the archive\\'s end'); }
      if (h.every((x) => x === 0)) { if (ex) return no('tar', 'a pax header with no entry after it'); zero++; o += 512; continue; }
      if (zero) return no('tar', 'a lone zero block inside the archive');
      let sum = 8 * 32;
      for (let i = 0; i < 512; i++) if (i < 148 || i >= 156) sum += h[i];
      if (cksField(h.subarray(148, 156)) !== sum) return no('tar', 'a header\\'s checksum is not as npm pack writes it, or does not hold');
      if (h.subarray(257, 265).toString('latin1') !== 'ustar\\u000000') return no('tar', 'a header is not ustar');
      const type = String.fromCharCode(h[156]);
      if (!['0', '5', 'x'].includes(type)) return no('entry-type', 'an entry of type ' + JSON.stringify(type) + ', which npm pack does not write');
      if (!h.subarray(157, 257).every((x) => x === 0)) return no('link', 'an entry carries a link target');
      const f = { name: strField(h.subarray(0, 100)), uname: strField(h.subarray(265, 297)), gname: strField(h.subarray(297, 329)), prefix: strField(h.subarray(345, 500)) };
      const n = { mode: numField(h.subarray(100, 108)), uid: numField(h.subarray(108, 116), true), gid: numField(h.subarray(116, 124), true), size: numField(h.subarray(124, 136)), mtime: numField(h.subarray(136, 148)), devmaj: numField(h.subarray(329, 337), true), devmin: numField(h.subarray(337, 345), true) };
      if (Object.values(f).includes(null) || Object.values(n).some(Number.isNaN) || !h.subarray(500, 512).every((x) => x === 0) || (f.name === '' && type === 'x')) return no('tar', 'a header field is not as npm pack writes it');
      let size = n.size;
      if (type === 'x') {
        if (ex) return no('tar', 'two pax headers in a row');
        if (size > MIB) return no('too-big', 'a pax record is over 1 MiB');
        if (o + 512 + size > tar.length) return no('tar', 'the archive ends inside an entry');
        const kv = paxRecords(tar.subarray(o + 512, o + 512 + size));
        if (kv === 'link') return no('link', 'a pax record carries a link target');
        if (!kv) return no('tar', 'a pax record is not one npm pack writes (path, mtime, size)');
        ex = kv;
        o += 512 + Math.ceil(size / 512) * 512;
        continue;
      }
      // a pax record can fail to apply in another decoder, which then keeps the ustar name: so both
      // names are held to every rule
      const ustar = f.prefix ? f.prefix + '/' + f.name : f.name;
      let name = ustar;
      if (ex && ex.size !== undefined && Number(ex.size) !== size) return no('tar', 'a pax size differs from its header\\'s');
      if (ex && ex.path !== undefined) name = ex.path;
      ex = null;
      if (type === '5' ? size !== 0 : name.endsWith('/')) return no('tar', JSON.stringify(name).slice(0, 200) + ' is a directory with a size, or a file named as a directory');
      if (!okName(name, type === '5') || !okName(ustar, type === '5')) return no('name', JSON.stringify(okName(name, type === '5') ? ustar : name).slice(0, 200) + ' is not a plain path under package/');
      if (o + 512 + size > tar.length) return no('tar', 'the archive ends inside an entry');
      entries.push({ name, ustar, type, size, at: o + 512 });
      o += 512 + Math.ceil(size / 512) * 512;
    }
    if (zero < 2) return no('tar', 'the archive ends before its two zero blocks');
    const seen = new Set();
    const key = (n) => (n.endsWith('/') ? n.slice(0, -1) : n).normalize('NFC').toLowerCase();
    const folders = new Set();
    const names = (e) => (e.ustar !== e.name ? [e.name, e.ustar] : [e.name]);
    for (const e of entries) for (const n of names(e)) { const p = key(n).split('/'); for (let i = 1; i < p.length; i++) folders.add(p.slice(0, i).join('/')); if (e.type === '5') folders.add(p.join('/')); }
    for (const e of entries) { if (e.type === '0' && names(e).some((n) => folders.has(key(n)))) return no('duplicate', JSON.stringify(e.name).slice(0, 200) + ' is a file and also a folder of the pack'); }
    for (const e of entries) { if (e.type !== '0') continue; for (const k of new Set(names(e).map(key))) { if (seen.has(k)) return no(k === 'package/package.json' ? 'two-manifests' : 'duplicate', JSON.stringify(e.name).slice(0, 200) + ' is in the pack twice (or twice but for case)'); seen.add(k); } }
    const isManifest = (n) => n.replace(/\\/$/, '').replace(/[A-Z]/g, (c) => c.toLowerCase()) === 'package/package.json';
    const found = entries.filter((e) => isManifest(e.name) || isManifest(e.ustar));
    if (found.length === 0) return no('no-manifest', 'the pack holds no package/package.json');
    if (found.length > 1) return no('two-manifests', 'the pack holds ' + found.length + ' entries npm would install as package.json');
    const m = found[0];
    if (m.name !== 'package/package.json' || m.ustar !== m.name || m.type === '5') return no('manifest-path', 'the one manifest is ' + JSON.stringify(m.name).slice(0, 200) + ' of type ' + m.type + ', not the file package/package.json');
    if (m.size > MIB) return no('too-big', 'package/package.json is over 1 MiB');
    let pkg = null;
    try { pkg = JSON.parse(tar.subarray(m.at, m.at + m.size).toString('utf8')); } catch {}
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return no('json', 'package/package.json is not a JSON object');
    // a bin npm links (node_modules/.bin/<key>) and rewrites only when its first line ends in CRLF: each
    // target a file of the pack whose first line doesn't, each key a plain name; directories.bin is refused
    if (pkg.directories && typeof pkg.directories === 'object' && Object.prototype.hasOwnProperty.call(pkg.directories, 'bin')) return no('bin', 'package/package.json names directories.bin');
    const binsOut = {}, binKeys = new Set();
    if (Object.prototype.hasOwnProperty.call(pkg, 'bin')) {
      const bins = typeof pkg.bin === 'string' && typeof pkg.name === 'string' ? { [pkg.name.replace(/^@[^/]+\\//, '')]: pkg.bin } : pkg.bin;
      if (!bins || typeof bins !== 'object' || Array.isArray(bins)) return no('bin', 'package/package.json\\'s bin is not a path or an object of paths');
      for (const [k, v] of Object.entries(bins)) {
        if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(k) || typeof v !== 'string') return no('bin', 'a bin ' + JSON.stringify(k).slice(0, 80) + ' is not a plain name and a path');
        const target = entries.find((e) => e.type === '0' && e.name === 'package/' + v.replace(/^\\.\\//, ''));
        if (!target) return no('bin', 'the bin ' + k + ' is not a file of the pack');
        if (binKeys.has(k.toLowerCase())) return no('bin', 'two bins are named ' + k + ' but for case');
        binKeys.add(k.toLowerCase()); binsOut[k] = target.name.slice('package/'.length);
        const head = tar.subarray(target.at, target.at + Math.min(target.size, 4096));
        const nl = head.indexOf(10);
        if (head[0] === 35 && head[1] === 33 && nl > 0 && head[nl - 1] === 13) return no('bin', 'the bin ' + k + '\\'s first line ends in CRLF, which npm rewrites on install');
      }
    }
    const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies'];
    const dependencies = Object.fromEntries(KINDS.filter((k) => Object.prototype.hasOwnProperty.call(pkg, k)).map((k) => [k, pkg[k]]));
    const files = entries.filter((e) => e.type === '0').map((e) => ({ path: e.name.slice('package/'.length), size: e.size, sha256: crypto.createHash('sha256').update(tar.subarray(e.at, e.at + e.size)).digest('hex') })).sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
    say({ ok: true, manifest: { name: pkg.name ?? null, version: pkg.version ?? null, layout: pkg.devteam?.layout ?? null, dependencies }, files, bins: binsOut });
    })();`;
  const f = spawnSync(process.execPath, ['-e', code], { input: bytes, env: {}, encoding: 'utf8', timeout: 60000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024 });
  let got = null;
  try { got = JSON.parse(f.stdout); } catch {}
  if (!got || typeof got.ok !== 'boolean') return no('reader', `the pack reader gave no answer (${f.error?.code ?? f.signal ?? `exit ${f.status}`})`);
  return got.ok ? { ok: true, manifest: got.manifest, files: got.files, bins: got.bins } : no(got.refused, got.why);
}
// npmRun (kit-install@1): the one function every kit npm call goes through. It runs `npm <args>` in cwd
// (absolute) with --registry=<the registry>, --ignore-scripts, --prefix=<cwd> and --workspaces=false
// after args, each once; with every variable whose name starts with npm_config_, in any letter case,
// dropped from npm's environment, and npm_config_userconfig and npm_config_globalconfig naming two
// different empty files in a folder of its own (made under os.tmpdir(), removed after). The registry is
// https://registry.npmjs.org/, or DEVTEAM_NPM_REGISTRY when that is exactly http://127.0.0.1:<port>/;
// any other non-empty value throws (code EDEVTEAMREGISTRY) before npm runs. Returns { status, stdout,
// stderr, error (the spawn's code: ENOENT for no npm on PATH, ETIMEDOUT past timeout ms), registry }.
export function npmRun(args, { cwd, timeout = 120000 } = {}) {
  const set = process.env.DEVTEAM_NPM_REGISTRY ?? '';
  const port = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/$/.exec(set)?.[1];
  if (set !== '' && !(Number(port) <= 65535)) {
    const e = new Error(`DEVTEAM_NPM_REGISTRY is ${JSON.stringify(set.slice(0, 200))}: it may only be http://127.0.0.1:<port>/ (a test's registry), or unset for the public one`);
    e.code = 'EDEVTEAMREGISTRY';
    throw e;
  }
  const registry = set === '' ? 'https://registry.npmjs.org/' : set;
  if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) throw new Error('npmRun: cwd must be an absolute path');
  const conf = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npmrc-'));
  try {
    const user = path.join(conf, 'user');
    const global = path.join(conf, 'global');
    fs.writeFileSync(user, '');
    fs.writeFileSync(global, '');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^npm_config_/i.test(k)));
    env.npm_config_userconfig = user;
    env.npm_config_globalconfig = global;
    const r = spawnSync('npm', [...args, `--registry=${registry}`, '--ignore-scripts', `--prefix=${cwd}`, '--workspaces=false'], { cwd, env, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024 });
    return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error?.code ?? null, registry };
  } finally { fs.rmSync(conf, { recursive: true, force: true }); }
}
// npmHasRelease (kit-1057, kit-1975): what npm says of name@version beside its GitHub release, whose
// pack's sha512 is integrity: { is: 'ready' } npm has it with that integrity, { is: 'differs', theirs }
// with another one (a tampering signal), { is: null } anything else (no npm, no answer in 30 s, a 404, a
// manifest of another version, no sha512 integrity). One npm view; it throws nothing and logs nothing.
export function npmHasRelease({ name, version, integrity }) {
  let view = null;
  try {
    view = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npm-view-'));
    fs.writeFileSync(path.join(view, 'package.json'), '{}\n');
    const r = npmRun(['view', `${name}@${version}`, '--json'], { cwd: view, timeout: 30000 });
    const nm = r.status === 0 && !r.error ? JSON.parse(r.stdout) : null;
    const theirs = nm?.name === name && nm?.version === version ? nm.dist?.integrity : null;
    if (typeof theirs !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(theirs)) return { is: null };
    return theirs === integrity ? { is: 'ready' } : { is: 'differs', theirs };
  } catch { return { is: null }; } finally { if (view) { try { fs.rmSync(view, { recursive: true, force: true }); } catch {} } }
}
// package pin <tag> (kit-install@1, decision 2 of kit-package-dist): writes docs/devteam/package.json and
// package-lock.json into kitDir, packagePinPair's output for the registry's manifest of
// <package_name from main's settings>@<tag without its v>, layout from the manifest's devteam.layout.
// It returns { exit, line } and throws nothing; only the kit's own log write can still die (a refused
// line, the log's lock past its wait), which is why chore start runs it as a command of its own. Best effort before layout 2: no npm on PATH, an npm older than 9.5, a registry that can't be reached and a version not published (never-published when npm has no version of the package at all) leave both files
// as they were, exit 0, and log a package-pin-skipped observation naming the cause, which
// packagePinFindings turns into a finding; a pin written logs package-pinned, which clears it. A tag that
// isn't vX.Y.Z, a bad DEVTEAM_NPM_REGISTRY, a temp folder it can't make, an unreadable main, a
// manifest packagePinPair won't take and any other npm failure exit 1 and write nothing (an npm failure
// is logged as a skip too, so it shows); a failed write exits 1 with its temp files removed, and a stop
// between the two renames leaves the new lock beside the old package.json, which merge refuses.
// With { sync: <the worktree> } it is chore start's call for a kit sync: while SYNC_PINS is false it
// does nothing and returns null (kit-955 shipped the call dormant until merge's checks took the pair;
// kit-957 set it true with pinCheck and the pair's exemptions in the sync checks). On, it runs
// `package pin <tag>` as a command of its own in that worktree, so nothing the pin does (a die in its
// log write included) ends the start, and returns { exit, line } from what that command printed.
// kit-install@2 (kit-1053): main's package_source picks the source, github or npm (any other value exits
// 1 before anything is asked). Unset (kit-1975), the GitHub release is fetched and checked as with github,
// then npm is asked before the pin is written: npm having it with the same integrity, the npm form is
// written; else the GitHub form is, and an integrity that differs is logged. With github set, npm is run only after the pin is written (kit-1057's check,
// below). The pack is githubAsset's fetch of
// https://github.com/<main's upstream_repo, exactly <owner>/<repo>, else exit 1>/releases/download/
// v<version>/<pack>, its manifest packManifest's, and the pair packagePinPair's GitHub form with the
// fetched bytes' sha512. A pack packManifest refuses, or whose name or version isn't the pin's, whose
// devteam.layout isn't 1 or 2, or that has a dependency of any kind (pinCheck's rule: a kind set to a
// truthy value that isn't an empty object or list), is refused: exit 1, nothing written or logged.
// Then the release must also hold <pack>.sigstore.json, the pack's provenance bundle (fetched, not
// verified: merge and install verify it), or it is half uploaded. For either asset a 404 is skipped as
// unpublished and no answer (a network error, a 5xx, a 429, no answer in time) as unreachable, as npm's
// are; a fetch githubAsset refuses (another status, a redirect off GitHub, a body over its cap) exits 1,
// logged as a skip named refused so it shows; a bad DEVTEAM_GITHUB_DOWNLOAD exits 1 before any request.
export function packagePin(kitDir, tag, { sync = null } = {}) {
  const SYNC_PINS = true;
  if (sync !== null) {
    if (!SYNC_PINS) return null;
    const p = spawnSync(process.execPath, [ENTRY, 'package', 'pin', String(tag)], { cwd: sync, encoding: 'utf8', timeout: 300000, stdio: ['ignore', 'pipe', 'pipe'] });
    const said = `${p.stdout ?? ''}${p.stderr ?? ''}`.trim();
    return { exit: p.status ?? 1, line: said || `package pin ${tag}: ended without a word (${p.error?.code ?? p.signal ?? `exit ${p.status}`})` };
  }
  const m = /^v((?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8}))$/.exec(typeof tag === 'string' ? tag : '');
  if (!m) return { exit: 1, line: `package pin: ${JSON.stringify(String(tag ?? '').slice(0, 80))} is not a release tag vX.Y.Z; nothing pinned` };
  const version = m[1];
  const files = 'docs/devteam/package.json and package-lock.json';
  const main = mainRef();
  const s = main ? settingsAt(main) : null;
  const name = s?.package_name;
  if (typeof name !== 'string' || !name) return { exit: 1, line: `package pin ${tag}: can't read package_name from main's settings${main ? ` (${main})` : ' (no main branch)'}; ${files} left as they were` };
  const setting = packageSourceAt(main);
  if (!setting) return { exit: 1, line: `package pin ${tag}: can't read package_source from main's settings (${main}); ${files} left as they were` };
  const { set: sourceSet, value: source } = setting;
  if (source !== 'github' && source !== 'npm') return { exit: 1, line: `package pin ${tag}: main's package_source is ${JSON.stringify(source ?? null).slice(0, 80)}, not github or npm; ${files} left as they were` };
  const repo = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(typeof s.upstream_repo === 'string' ? s.upstream_repo : '');
  if (source === 'github' && (!repo || /^\.+$/.test(repo[1]) || /^\.+$/.test(repo[2]))) return { exit: 1, line: `package pin ${tag}: main's upstream_repo is ${JSON.stringify(s.upstream_repo ?? null).slice(0, 80)}, not <owner>/<repo>, so there is no release to pin from; ${files} left as they were` };
  const by = logWriter();
  const note = (kind, detail, cause) => {
    try {
      const good = kind === 'package-pinned' || kind === 'package-source-npm-ready';
      // a package never published is a record, not a fault: severity 1, neutral
      const quiet = cause === 'never-published';
      appendLog({ type: 'observation', source: { ticket: 'worker', planner: 'planner', responder: 'responder' }[writerClass(by)] ?? 'supervisor', subject: `package:${tag}`, kind, detail, severity: good || quiet ? 1 : kind === 'package-source-differs' ? 3 : 2, valence: good ? 1 : quiet ? 0 : -1, source_key: `package-pin:${tag}:${cause}` }, by);
    } catch {}
  };
  const skip = (cause, why, exit = 0) => {
    note('package-pin-skipped', `package pin ${tag} skipped (${cause}): ${why}`, cause);
    return { exit, line: `package pin ${tag}: skipped (${cause}): ${why}; ${files} left as they were` };
  };
  // npmRun throws for a bad DEVTEAM_NPM_REGISTRY and for a temp folder it can't make (a full or
  // unwritable os.tmpdir()): each is exit 1 with its line
  const thrown = (e) => ({ exit: 1, line: `package pin ${tag}: ${e.syscall ? `can't make a folder under ${os.tmpdir()} (${e.code ?? e.message})` : e.message}; ${files} left as they were` });
  let view = null;
  try {
    view = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npm-view-'));
    fs.writeFileSync(path.join(view, 'package.json'), '{}\n');
  } catch (e) {
    if (view) fs.rmSync(view, { recursive: true, force: true });
    return thrown(e);
  }
  try {
    // both written beside their place, then each renamed over it: the lock first, so a stop between the
    // two leaves a lock that names the new version beside the old package.json, which merge refuses
    const write = (pair, layout, integrity, from) => {
      const tmps = [];
      try {
        for (const f of ['package-lock.json', 'package.json']) {
          const t = path.join(kitDir, `.${f}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
          tmps.push([t, path.join(kitDir, f)]);
          fs.writeFileSync(t, pair[f], { flag: 'wx' });
        }
        for (const [t, f] of tmps) fs.renameSync(t, f);
      } catch (e) {
        for (const [t] of tmps) fs.rmSync(t, { force: true });
        return { exit: 1, line: `package pin ${tag}: can't write ${files} (${e.code ?? e.message})` };
      }
      note('package-pinned', `package pin ${tag}: pinned ${name}@${version}, layout ${layout}${from}`, 'pinned');
      return { exit: 0, line: `package pin ${tag}: pinned ${name}@${version} (layout ${layout}, ${integrity.slice(0, 19)}…)${from} in ${files}` };
    };
    if (source === 'github') {
      const url = `https://github.com/${repo[0]}/releases/download/v${version}/${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
      // githubAsset throws only for a DEVTEAM_GITHUB_DOWNLOAD that isn't a test's loopback origin
      const fetched = (u, kind) => {
        let a;
        try { a = githubAsset(u, kind); } catch (e) { return thrown(e); }
        if (a.unpublished) return skip('unpublished', a.why);
        if (a.unreachable) return skip('unreachable', a.why);
        if (!a.ok) return skip('refused', a.why, 1);
        return { bytes: a.bytes };
      };
      const got = fetched(url, 'pack');
      if (!got.bytes) return got;
      const refuse = (why) => ({ exit: 1, line: `package pin ${tag}: refused: the release asset ${url} ${why}; ${files} left as they were` });
      const pm = packManifest(got.bytes);
      if (!pm.ok) return refuse(`isn't a pack npm would install (${pm.refused}: ${pm.why})`);
      const man = pm.manifest;
      if (man.name !== name || man.version !== version) return refuse(`names ${String(man.name).slice(0, 80)}@${String(man.version).slice(0, 40)}`);
      if (man.layout !== 1 && man.layout !== 2) return refuse('has no devteam.layout of 1 or 2');
      // pinCheck's rule, over every kind packManifest reads: a kind set to a truthy value that isn't an empty object or list
      const deps = Object.keys(man.dependencies).filter((k) => man.dependencies[k] && (typeof man.dependencies[k] !== 'object' || Object.keys(man.dependencies[k]).length));
      if (deps.length) return refuse(`has dependencies (${deps.join(', ')}), and the kit's has none`);
      const integrity = `sha512-${crypto.createHash('sha512').update(got.bytes).digest('base64')}`;
      let pair;
      try { pair = packagePinPair({ name, version, integrity, resolved: url, layout: man.layout }); } catch (e) { return refuse(`isn't a pin (${e.message})`); }
      // a release with its pack and not its bundle is half uploaded: unpublished until both are there
      const bundle = fetched(`${url}.sigstore.json`, 'bundle');
      if (!bundle.bytes) return bundle;
      // kit-1975: package_source unset, npm having this very release makes the pin npm's; the owner has
      // nothing to switch, so no package-source-npm-ready is logged
      const before = sourceSet ? null : npmHasRelease({ name, version, integrity });
      if (before?.is === 'ready') return write(packagePinPair({ name, version, integrity, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`, layout: man.layout }), man.layout, integrity, '');
      const done = write(pair, man.layout, integrity, ` from ${url}`);
      // kit-1057: with github set, once the pin is written, best effort, npm is asked for the same version:
      // the same integrity logs package-source-npm-ready. Another one logs package-source-differs, set or
      // not. Nothing here changes the exit, the line or the files; only its log write can still die (the
      // log's lock past its wait, or a refused line), as package-pinned's can, the pair written
      if (done.exit === 0) {
        const has = before ?? npmHasRelease({ name, version, integrity });
        if (has.is === 'ready') note('package-source-npm-ready', `npm has ${name}@${version} with its GitHub release's integrity (${integrity.slice(0, 19)}…), so main's package_source can go back to npm`, 'npm-ready');
        else if (has.is === 'differs') note('package-source-differs', `npm's ${name}@${version} is ${has.theirs.slice(0, 19)}…, but its GitHub release (${url}) is ${integrity.slice(0, 19)}…: the two sources differ (a tampering signal)`, 'npm-differs');
      }
      return done;
    }
    const npm = (args, timeout = 120000) => npmRun(args, { cwd: view, timeout });
    let v;
    // --version reads no registry: 30 s is long for it
    try { v = npm(['--version'], 30000); } catch (e) { return thrown(e); }
    if (v.error === 'ENOENT') return skip('no-npm', 'no npm on PATH');
    const nv = /^(\d+)\.(\d+)\.(\d+)/.exec(v.stdout.trim());
    if (v.status !== 0 || !nv) return skip('npm-failed', `npm --version failed (${v.error ?? `exit ${v.status}`}: ${(v.stderr.trim() || v.stdout.trim()).split('\n')[0].slice(0, 200)})`, 1);
    if (Number(nv[1]) < 9 || (Number(nv[1]) === 9 && Number(nv[2]) < 5)) return skip('old-npm', `npm ${nv[0]} is older than 9.5, which can't verify attestations`);
    let r;
    try { r = npm(['view', `${name}@${version}`, '--json']); } catch (e) { return thrown(e); }
    if (r.status !== 0 || r.error) {
      let code = /^npm (?:error|ERR!) code (\S+)/m.exec(r.stderr)?.[1] ?? null;
      if (!code) { try { code = JSON.parse(r.stdout)?.error?.code ?? null; } catch {} }
      if (r.error === 'ETIMEDOUT') code = 'ETIMEDOUT';
      if (typeof code === 'string' && /^(ECONN[A-Z]*|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|E5[0-9][0-9]|E429)$/.test(code)) return skip('unreachable', `the registry ${r.registry} can't be reached (${code})`);
      if (code === 'E404') {
        // the package itself asked (30 s): its own E404 is a package never published, which no supervisor
        // can fix, so it is a skip of its own (never-published) that packagePinFindings raises nothing for;
        // any other answer (a version list, no answer, another failure) is the version's unpublished
        let any = null;
        try { any = npm(['view', name, 'versions', '--json'], 30000); } catch {}
        let anyCode = null;
        if (any && (any.status !== 0 || any.error)) {
          anyCode = /^npm (?:error|ERR!) code (\S+)/m.exec(any.stderr)?.[1] ?? null;
          if (!anyCode) { try { anyCode = JSON.parse(any.stdout)?.error?.code ?? null; } catch {} }
        }
        if (anyCode === 'E404') return skip('never-published', `no version of ${name} has ever been published on ${r.registry} (E404), so there is nothing to pin from it yet`);
        return skip('unpublished', `${name}@${version} is not published on ${r.registry} (E404)`);
      }
      return skip('npm-failed', `npm view ${name}@${version} failed (${code ?? r.error ?? `exit ${r.status}`})`, 1);
    }
    let man = null;
    try { man = JSON.parse(r.stdout); } catch {}
    const refuse = (why) => ({ exit: 1, line: `package pin ${tag}: refused: the registry's manifest of ${name}@${version} ${why}; ${files} left as they were` });
    if (!man || typeof man !== 'object' || Array.isArray(man)) return refuse('is not one JSON object');
    if (man.name !== name || man.version !== version) return refuse(`names ${String(man.name).slice(0, 80)}@${String(man.version).slice(0, 40)}`);
    const layout = man.devteam?.layout;
    if (layout !== 1 && layout !== 2) return refuse('has no devteam.layout of 1 or 2');
    let pair;
    try { pair = packagePinPair({ name, version, integrity: man.dist?.integrity, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`, layout }); } catch (e) { return refuse(`isn't a pin (${e.message})`); }
    return write(pair, layout, man.dist.integrity, '');
  } finally { fs.rmSync(view, { recursive: true, force: true }); }
}
// Each tag whose latest package pin in the last 14 days was skipped is a medium finding naming the
// cause, until a pin of that tag is written (package-pinned) or the supervisor acks it; a skip whose
// cause is never-published (no version of the package on the registry at all) is none, and neither is
// an npm unpublished one (E404) older than the newest never-published.
// kit-1057: the switch-back checks (package pin's npm view, logged as package-source-npm-ready or
// package-source-differs). A check stands until package pin writes its tag again (a re-pin, whose own
// check, if any, is the newer one); merge's install of that tag doesn't count.
//  - npm-ready is a low finding (ask the owner to set package_source back to npm) while main's settings
//    set package_source to github (unset, it switches by itself: kit-1975, and settings here has it null), when it is the latest check in the 14 days and about the tag of the latest
//    package-pinned (a pin or a merge's install).
//  - differs is a medium finding (a tampering signal) for each tag whose latest check it is, whatever
//    package_source says and however old it is: only a later pin of that tag quiets it (ruling
//    m-20261129-222112453), or an ack.
// It reads only the log and main's settings, with local git reads (no npm, no network):
// settingsAt(mainRef()), and packageSourceAt(mainRef()) for whether they set package_source. Package pin
// and merge take package_source from packageSourceAt too, one read for whether it is set and its value:
// unset means GitHub's release, or npm's once npm has the same one (kit-1975). When that read fails, they
// refuse a new pin (kit-1976); here it counts as unset.
export function packagePinFindings(add, now = Date.now(), settings = (() => { const m = mainRef(); const s = m && settingsAt(m, { orNull: true }); return s ? { ...s, package_source: packageSourceAt(m)?.set ? s.package_source : null } : { ...SETTINGS_DEFAULTS, package_source: null }; })()) {
  const latest = new Map();
  let pinned = null, check = null;
  const written = new Map(), checks = new Map();
  const isCheck = (o) => o.kind === 'package-source-npm-ready' || o.kind === 'package-source-differs';
  for (const o of logObjects('observation')) {
    if (!/^package:v\d/.test(String(o.subject))) continue;
    // all of the log: package pin's own writes (source_key package-pin:<tag>:pinned), not merge's
    // install lines, and each tag's latest check
    if (o.kind === 'package-pinned' && String(o.source_key ?? '').startsWith('package-pin:') && !(written.get(o.subject)?.created_at > o.created_at)) written.set(o.subject, o);
    if (isCheck(o) && !(checks.get(o.subject)?.created_at > o.created_at)) checks.set(o.subject, o);
    if (!(now - Date.parse(o.created_at) <= 14 * DAY)) continue;
    if (o.kind === 'package-pinned' && (!pinned || o.created_at >= pinned.created_at)) pinned = o;
    if (isCheck(o) && (!check || o.created_at >= check.created_at)) check = o;
    if (!['package-pin-skipped', 'package-pinned'].includes(o.kind)) continue;
    const was = latest.get(o.subject);
    if (!was || o.created_at >= was.created_at) latest.set(o.subject, o);
  }
  const standing = (o) => !(written.get(o.subject)?.created_at > o.created_at);
  if (settings.package_source === 'github' && check?.kind === 'package-source-npm-ready' && pinned?.subject === check.subject && standing(check)) {
    const tag = check.subject.slice('package:'.length);
    add('low', 'package-source-npm-ready', tag, String(check.detail ?? '').slice(0, 300), `npm has ${settings.package_name}@${tag.slice(1)}; ask the owner to set package_source back to npm (a governance-edit question removing its line from settings.md); the next sync then pins from npm`);
  }
  for (const [subject, o] of checks) {
    if (o.kind !== 'package-source-differs' || !standing(o)) continue;
    const tag = subject.slice('package:'.length);
    add('medium', 'package-source-differs', tag, String(o.detail ?? '').slice(0, 300), `don't switch back yet: npm's ${settings.package_name}@${tag.slice(1)} and its GitHub release differ, a tampering signal; compare the two packs and tell the owner`);
  }
  // a package never published on the registry (package pin's never-published skip) raises nothing: no
  // supervisor can fix it, and the next pin once a version exists logs another cause, or pins. Nor does
  // an npm unpublished skip (E404) from before the newest never-published one: no version then either
  // (the old kit's word for it)
  const never = (o) => String(o.source_key ?? '').endsWith(':never-published');
  const lastNever = [...latest.values()].filter((o) => o.kind === 'package-pin-skipped' && never(o)).map((o) => o.created_at).sort().at(-1) ?? null;
  for (const [subject, o] of latest) {
    if (o.kind !== 'package-pin-skipped') continue;
    if (never(o) || (lastNever && String(o.source_key ?? '').endsWith(':unpublished') && String(o.detail ?? '').includes('(E404)') && o.created_at <= lastNever)) continue;
    const tag = subject.slice('package:'.length);
    add('medium', 'package-pin-skipped', tag, String(o.detail ?? '').slice(0, 300), `the sync's pin was left as it was: fix the cause, then devteam.mjs package pin ${tag} in .worktrees/chore-devteam-sync-${tag} and chore pr it; before layout 2 the sync may merge without it`);
  }
}
// packageProvenance (kit-install@1's Provenance; kit-974): the release <name>@<version> whose tarball is
// <integrity> was built by upstream's own release.yml at its tag. It returns
//   { ok: true, provenance: { repo, workflow, ref, commit }, read }
//   { ok: false, unreachable: true, why }                  the registry or upstream gave no answer
//   { ok: false, refused: <guard>, why, read }             the first guard that fails, by name
// and throws only what npmRun throws for a bad DEVTEAM_NPM_REGISTRY (code EDEVTEAMREGISTRY). read is
// what the signed statement says ({ digest, repo, workflow, ref, commit }, repo as owner/name when it is
// a github.com URL), or null before it is parsed. Unreachable is never a pass: its caller decides what
// it means (a finding before layout 2, a stop from it). The guards, in order:
//  1 the trust root: Sigstore's public-good one, pinned below (Fulcio's intermediate and root, Rekor's
//    key: trusted_root.json as npm 10.9.9's @sigstore/tuf seeds ship it). DEVTEAM_SIGSTORE_TEST_CA, for
//    tests, names a file holding another ({ v: 1, fulcio: [intermediate, root], rekor: { keyId, spki } },
//    base64 DER, at most 64 KiB) and replaces it only beside a loopback DEVTEAM_NPM_REGISTRY (npmRun's
//    rule); set without one, or unreadable, every call is refused (test-ca), never checked against the
//    public root instead.
//  2 input: name, version X.Y.Z and one sha512 integrity.
//  3 upstream: upstream_repo from main's committed settings (settingsAt(mainRef())), owner/name.
//  4 the bundle <registry>-/npm/v1/attestations/<name with / as %2f>@<version>, fetched once, in a child
//    (so the call stays synchronous for merge): 15 s, no redirect followed. No answer, a 3xx, a 5xx or
//    any status but 200 and 404 is unreachable; 404 is no-attestation; a body over 1 MiB is too-big.
//  5 bundle: JSON with an attestations list; exactly one entry whose predicateType is SLSA v1 (slsa).
//  6 statement: its bundle.dsseEnvelope has payloadType application/vnd.in-toto+json and a payload
//    that is base64 of a JSON in-toto statement of that predicateType. read is taken here.
//  7 certificate: the leaf (verificationMaterial.certificate, or x509CertificateChain's first) is no CA
//    and is issued by the trust root's intermediate, itself a CA issued by the root.
//  8 signature: exactly one, and it verifies over the envelope's DSSE PAE with the leaf's key: a
//    statement changed after signing (a forged predicate) fails here.
//  9 tlog: exactly one entry from the trust root's log; its signed entry timestamp verifies with the
//    log's key; its body is a dsse entry naming this payload's SHA-256, this signature and this leaf;
//    certificate-time: its time is within the leaf's validity and the chain's. The Merkle inclusion
//    proof and an RFC 3161 time are not read (npm audit signatures checks the bundle in full; a bundle
//    that carries only an RFC 3161 time, as Rekor v2's will, is refused here until the kit reads one).
// 10 digest: exactly one subject, whose digest.sha512 is the integrity's, in hex.
// 11 repo: externalParameters.workflow.repository is https://github.com/<upstream_repo>.
// 12 workflow: its path is .github/workflows/release.yml.  13 ref: its ref is refs/tags/v<version>.
// 14 identity: the leaf's SAN is exactly the URI https://github.com/<upstream_repo>/.github/workflows/
//    release.yml@refs/tags/v<version>, so the key that signed is that workflow's at that tag.
//    It trusts that no other workflow runs under release.yml's identity: release.yml has no
//    workflow_call (a caller of a reusable workflow signs as the called file). Adding one needs this
//    check to read Fulcio's Source Repository and Build Signer extensions first.
// 15 commit: resolvedDependencies[0].digest.gitCommit is 40 hex and is the tag's commit at
//    https://github.com/<upstream_repo>.git (git ls-remote: no answer is unreachable, no such tag is
//    tag); default-branch: that commit is an ancestor of upstream's HEAD, fetched (commits only) into a
//    bare repository of its own under os.tmpdir(), removed after, so home's refs never change.
// The GitHub form (kit-install@2; kit-1052): given resolved, the pin's GitHub release URL
// (https://github.com/<upstream_repo>/releases/download/v<version>/<pack>, packagePinPair's form), and
// optionally pack, the pack's bytes its caller already fetched, the same guards run with these changes
// (resolved absent or the registry's tarball URL is the npm form above, unchanged; pack is GitHub's only):
//  1 the test trust root is taken only beside a loopback DEVTEAM_GITHUB_DOWNLOAD (githubAsset's rule: a
//    bad value throws EDEVTEAMGITHUB); set without one, every GitHub-form call is refused (test-ca).
//  2 input: resolved is packagePinPair's GitHub form for name@version; pack, when given, is 1 byte to
//    64 MiB.  3 upstream: resolved's <owner>/<repo> is main's upstream_repo exactly.
//  4 through githubAsset, never GitHub's attestations API: the pack (unless given), then
//    <resolved>.sigstore.json. A 404 is unpublished ({ unpublished: true, refused: no-asset or
//    no-bundle }), no answer unreachable, too-big as above, and any other refusal download.
//  5 bundle: the asset is one JSON bundle with a dsseEnvelope; slsa: its statement is SLSA v1.
//  9b inclusion: the tlog entry's inclusionProof hashes (RFC 6962) from its canonicalizedBody at
//    inclusionProof.logIndex (Rekor v1's shard-local index, not logIndex) to rootHash at treeSize, and
//    its checkpoint is a signed note whose origin names the trust root's log (rekor.name), whose size
//    and root are the proof's, and whose signature line is that exact name, with that log's key hint
//    and a signature by its key: sigstore-js's check, with the origin and the exact name added. The
//    checkpoint is signed by the same key as the signed entry timestamp, and no consistency proof or
//    witness is read, so this adds little over guard 9.
// 10 digest: the pack's sha512 is the integrity, and exactly one subject's digest.sha256 is its sha256.
export function packageProvenance({ name, version, integrity, resolved, pack } = {}) {
  const SLSA = 'https://slsa.dev/provenance/v1';
  const WORKFLOW = '.github/workflows/release.yml';
  const SIGSTORE = {
    fulcio: [
      'MIICGjCCAaGgAwIBAgIUALnViVfnU0brJasmRkHrn/UnfaQwCgYIKoZIzj0EAwMwKjEVMBMGA1UEChMMc2lnc3RvcmUuZGV2MREwDwYDVQQDEwhzaWdzdG9yZTAeFw0yMjA0MTMyMDA2MTVaFw0zMTEwMDUxMzU2NThaMDcxFTATBgNVBAoTDHNpZ3N0b3JlLmRldjEeMBwGA1UEAxMVc2lnc3RvcmUtaW50ZXJtZWRpYXRlMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAE8RVS/ysH+NOvuDZyPIZtilgUF9NlarYpAd9HP1vBBH1U5CV77LSS7s0ZiH4nE7Hv7ptS6LvvR/STk798LVgMzLlJ4HeIfF3tHSaexLcYpSASr1kS0N/RgBJz/9jWCiXno3sweTAOBgNVHQ8BAf8EBAMCAQYwEwYDVR0lBAwwCgYIKwYBBQUHAwMwEgYDVR0TAQH/BAgwBgEB/wIBADAdBgNVHQ4EFgQU39Ppz1YkEZb5qNjpKFWixi4YZD8wHwYDVR0jBBgwFoAUWMAeX5FFpWapesyQoZMi0CrFxfowCgYIKoZIzj0EAwMDZwAwZAIwPCsQK4DYiZYDPIaDi5HFKnfxXx6ASSVmERfsynYBiX2X6SJRnZU84/9DZdnFvvxmAjBOt6QpBlc4J/0DxvkTCqpclvziL6BCCPnjdlIB3Pu3BxsPmygUY7Ii2zbdCdliiow=',
      'MIIB9zCCAXygAwIBAgIUALZNAPFdxHPwjeDloDwyYChAO/4wCgYIKoZIzj0EAwMwKjEVMBMGA1UEChMMc2lnc3RvcmUuZGV2MREwDwYDVQQDEwhzaWdzdG9yZTAeFw0yMTEwMDcxMzU2NTlaFw0zMTEwMDUxMzU2NThaMCoxFTATBgNVBAoTDHNpZ3N0b3JlLmRldjERMA8GA1UEAxMIc2lnc3RvcmUwdjAQBgcqhkjOPQIBBgUrgQQAIgNiAAT7XeFT4rb3PQGwS4IajtLk3/OlnpgangaBclYpsYBr5i+4ynB07ceb3LP0OIOZdxexX69c5iVuyJRQ+Hz05yi+UF3uBWAlHpiS5sh0+H2GHE7SXrk1EC5m1Tr19L9gg92jYzBhMA4GA1UdDwEB/wQEAwIBBjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBRYwB5fkUWlZql6zJChkyLQKsXF+jAfBgNVHSMEGDAWgBRYwB5fkUWlZql6zJChkyLQKsXF+jAKBggqhkjOPQQDAwNpADBmAjEAj1nHeXZp+13NWBNa+EDsDP8G1WWg1tCMWP/WHPqpaVo0jhsweNFZgSs0eE7wYI4qAjEA2WB9ot98sIkoF3vZYdd3/VtWB5b9TNMea7Ix/stJ5TfcLLeABLE4BNJOsQ4vnBHJ',
    ],
    rekor: { keyId: 'c0d23d6ad406973f9559f3ba2d1ca01f84147d8ffc5b8445c224f98b9591801d', spki: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE2G2Y+2tabdTV5BcGiBIx0a9fAFwrkBbmLSGtks4L3qX6yYY0zufBnhC8Ur/iy55GhWP/9A/bY2LhC30M9+RYtw==', name: 'rekor.sigstore.dev' },
  };
  let read = null;
  const refuse = (guard, why) => ({ ok: false, unreachable: false, unpublished: false, refused: guard, why, read });
  const down = (why) => ({ ok: false, unreachable: true, unpublished: false, refused: null, why, read });
  const gone = (guard, why) => ({ ok: false, unreachable: false, unpublished: true, refused: guard, why, read });
  const cut = (v) => JSON.stringify(String(v ?? '')).slice(0, 120);
  // the form: GitHub's when resolved is a github.com URL, else npm's
  const gh = typeof resolved === 'string' && resolved.startsWith('https://github.com/');
  // 1. the registry (npmRun's rule) and the trust root
  const set = process.env.DEVTEAM_NPM_REGISTRY ?? '';
  const port = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/$/.exec(set)?.[1];
  if (set !== '' && !(Number(port) <= 65535)) {
    const e = new Error(`DEVTEAM_NPM_REGISTRY is ${JSON.stringify(set.slice(0, 200))}: it may only be http://127.0.0.1:<port>/ (a test's registry), or unset for the public one`);
    e.code = 'EDEVTEAMREGISTRY';
    throw e;
  }
  const registry = set === '' ? 'https://registry.npmjs.org/' : set;
  // GitHub's (githubAsset's rule, checked here so a bad value throws before the trust root is read)
  const ghSet = process.env.DEVTEAM_GITHUB_DOWNLOAD ?? '';
  const ghPort = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{0,4})\/$/.exec(ghSet)?.[1];
  if (gh && ghSet !== '' && !(Number(ghPort) <= 65535)) {
    const e = new Error(`DEVTEAM_GITHUB_DOWNLOAD is ${JSON.stringify(ghSet.slice(0, 200))}: it may only be http://127.0.0.1:<port>/ (a test's fake GitHub), or unset for github.com`);
    e.code = 'EDEVTEAMGITHUB';
    throw e;
  }
  let trust = SIGSTORE;
  const testCa = process.env.DEVTEAM_SIGSTORE_TEST_CA ?? '';
  if (testCa !== '') {
    if (gh && ghSet === '') return refuse('test-ca', 'DEVTEAM_SIGSTORE_TEST_CA is set without a test GitHub (a loopback DEVTEAM_GITHUB_DOWNLOAD): a test trust root is never used against github.com, and the public one is never used in its place');
    if (!gh && set === '') return refuse('test-ca', 'DEVTEAM_SIGSTORE_TEST_CA is set without a test registry (a loopback DEVTEAM_NPM_REGISTRY): a test trust root is never used against the public registry, and the public one is never used in its place');
    try {
      if (!fs.statSync(testCa).isFile() || fs.statSync(testCa).size > 65536) throw new Error('not a file of at most 64 KiB');
      const t = JSON.parse(fs.readFileSync(testCa, 'utf8'));
      if (t?.v !== 1 || !Array.isArray(t.fulcio) || t.fulcio.length !== 2 || !t.fulcio.every((c) => typeof c === 'string') || typeof t.rekor?.keyId !== 'string' || typeof t.rekor?.spki !== 'string') throw new Error('not { v: 1, fulcio: [intermediate, root], rekor: { keyId, spki } }');
      trust = t;
    } catch (e) { return refuse('test-ca', `DEVTEAM_SIGSTORE_TEST_CA (${cut(testCa)}) can't be read as a trust root: ${e.message}`); }
  }
  // 2. input
  if (typeof name !== 'string' || name.length > 214 || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(name)) return refuse('input', `${cut(name)} is not an npm package name`);
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(version)) return refuse('input', `${cut(version)} is not a version X.Y.Z`);
  if (typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) return refuse('input', `${cut(integrity)} is not one sha512 integrity`);
  const want = Buffer.from(integrity.slice(7), 'base64').toString('hex');
  if (!gh && resolved !== undefined && resolved !== `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${version}.tgz`) return refuse('input', `resolved ${cut(resolved)} is neither the registry's tarball of ${name}@${version} nor a GitHub release asset`);
  if (!gh && pack !== undefined) return refuse('input', "pack is taken only with a GitHub-form resolved: the npm form's bytes are npm's to fetch");
  if (gh) {
    try { packagePinPair({ name, version, integrity, resolved, layout: 1 }); } catch { return refuse('input', `resolved ${cut(resolved)} is not the GitHub release asset of ${name}@${version} (https://github.com/<owner>/<repo>/releases/download/v${version}/<pack>)`); }
    if (pack !== undefined && (!Buffer.isBuffer(pack) || pack.length === 0 || pack.length > 64 * 1024 * 1024)) return refuse('input', 'pack is not 1 byte to 64 MiB of bytes');
  }
  // 3. upstream, from main's committed settings
  const main = mainRef();
  const up = main ? settingsAt(main)?.upstream_repo : commonDir ? null : SETTINGS_DEFAULTS.upstream_repo;
  if (typeof up !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(up)) return refuse('upstream', `upstream_repo in main's settings${main ? ` (${main})` : ' (no main branch)'} is ${cut(up ?? null)}, not owner/name on github.com`);
  if (gh && !resolved.startsWith(`https://github.com/${up}/releases/download/`)) return refuse('upstream', `resolved ${cut(resolved)} is not a release asset of ${up} (upstream_repo in main's settings)`);
  const ref = `refs/tags/v${version}`;
  // 4. the bundle, fetched once (GitHub's: the pack unless given, then its .sigstore.json, through githubAsset)
  let body = null;
  if (gh) {
    const said = (a, none, what) => (a.unpublished ? gone(none, `${what} is not on the release: ${a.why}`) : a.unreachable ? down(`${what} can't be fetched from GitHub: ${a.why}`) : a.refused === 'too-big' ? refuse('too-big', `${what}: ${a.why}`) : refuse('download', `${what} was refused (${a.refused}): ${a.why}`));
    if (pack === undefined) {
      const a = githubAsset(resolved, 'pack');
      if (!a.ok) return said(a, 'no-asset', 'the pack');
      pack = a.bytes;
    }
    const bu = githubAsset(`${resolved}.sigstore.json`, 'bundle');
    if (!bu.ok) return said(bu, 'no-bundle', "the pack's bundle");
    body = bu.bytes;
  }
  let b = null;
  if (gh) {
    // 5. one bundle, SLSA v1 (checked once its statement is read)
    try { b = JSON.parse(body.toString('utf8')); } catch {}
    if (!b || typeof b !== 'object' || Array.isArray(b) || !b.dsseEnvelope || typeof b.dsseEnvelope !== 'object') return refuse('bundle', `the pack's bundle is not one JSON Sigstore bundle with a DSSE envelope`);
  } else {
    const url = `${registry}-/npm/v1/attestations/${name.replace('/', '%2f')}@${version}`;
    // the child's code: every line indented, so no line of this function but its first and last is at column 0
    const code = `
      const url = ${JSON.stringify(url)};
      let r;
      try {
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
        if (res.status !== 200) r = { status: res.status };
        else {
          const parts = []; let n = 0;
          for await (const c of res.body) { n += c.length; if (n > 1048576) break; parts.push(Buffer.from(c)); }
          r = n > 1048576 ? { status: 200, big: true } : { status: 200, body: Buffer.concat(parts).toString('base64') };
        }
      } catch (e) { r = { down: String(e?.cause?.code ?? e?.name ?? 'error') }; }
      process.stdout.write(JSON.stringify(r));`;
    const f = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 4 * 1024 * 1024 });
    let got = null;
    try { got = JSON.parse(f.stdout); } catch {}
    if (!got || got.down || typeof got.status !== 'number') return down(`the registry ${registry} can't be reached (${got?.down ?? f.error?.code ?? f.signal ?? `exit ${f.status}`})`);
    if (got.status === 404) return refuse('no-attestation', `${name}@${version} has no attestations on ${registry} (404): it was not published with provenance`);
    if (got.status !== 200) return down(`the registry ${registry} answered ${got.status} for ${name}@${version}'s attestations`);
    if (got.big) return refuse('too-big', `${name}@${version}'s attestations are over 1 MiB`);
    // 5. one SLSA provenance
    let bundle = null;
    try { bundle = JSON.parse(Buffer.from(got.body, 'base64').toString('utf8')); } catch {}
    if (!Array.isArray(bundle?.attestations)) return refuse('bundle', `${name}@${version}'s attestations are not JSON with an attestations list`);
    const slsa = bundle.attestations.filter((a) => a?.predicateType === SLSA);
    if (slsa.length !== 1) return refuse('slsa', `${name}@${version}'s attestations hold ${slsa.length} SLSA provenance entries, not exactly one`);
    b = slsa[0].bundle;
  }
  // 6. the statement
  const env = b?.dsseEnvelope;
  const b64 = (s) => typeof s === 'string' && s.length > 0 && s.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(s);
  if (env?.payloadType !== 'application/vnd.in-toto+json' || !b64(env.payload)) return refuse('statement', 'the provenance has no base64 in-toto payload');
  const payload = Buffer.from(env.payload, 'base64');
  let st = null;
  try { st = JSON.parse(payload.toString('utf8')); } catch {}
  if (gh && st && typeof st === 'object' && st.predicateType !== SLSA) return refuse('slsa', `the pack's bundle holds a statement of type ${cut(st.predicateType)}, not SLSA provenance v1`);
  if (!st || typeof st !== 'object' || st.predicateType !== SLSA) return refuse('statement', 'the provenance payload is not a JSON SLSA in-toto statement');
  const w = st.predicate?.buildDefinition?.externalParameters?.workflow;
  const repoUrl = typeof w?.repository === 'string' ? w.repository : null;
  read = {
    digest: (gh ? st.subject?.[0]?.digest?.sha256 : st.subject?.[0]?.digest?.sha512) ?? null,
    repo: repoUrl && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(repoUrl) ? repoUrl.slice('https://github.com/'.length) : repoUrl,
    workflow: w?.path ?? null,
    ref: w?.ref ?? null,
    commit: st.predicate?.buildDefinition?.resolvedDependencies?.[0]?.digest?.gitCommit ?? null,
  };
  // 7. the certificate chain
  const vm = b.verificationMaterial ?? {};
  const x509 = (s) => new crypto.X509Certificate(Buffer.from(s, 'base64'));
  let leaf, int, root;
  try {
    leaf = x509(vm.certificate?.rawBytes ?? vm.x509CertificateChain?.certificates?.[0]?.rawBytes);
    [int, root] = trust.fulcio.map(x509);
  } catch { return refuse('certificate', "the provenance's signing certificate (or the trust root's) does not parse"); }
  const issued = (c, by) => c.checkIssued(by) && c.verify(by.publicKey);
  if (leaf.ca || !int.ca || !root.ca || !issued(leaf, int) || !issued(int, root) || !issued(root, root)) return refuse('certificate', `the provenance's signing certificate is not issued by ${trust === SIGSTORE ? "Sigstore's Fulcio" : 'the test trust root'}`);
  // 8. the signature, over the DSSE PAE
  const sigs = env.signatures;
  if (!Array.isArray(sigs) || sigs.length !== 1 || !b64(sigs[0]?.sig)) return refuse('signature', 'the provenance does not carry exactly one signature');
  const hash = { 'prime256v1': 'sha256', 'secp384r1': 'sha384' }[leaf.publicKey.asymmetricKeyDetails?.namedCurve] ?? 'sha256';
  const pae = Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(env.payloadType)} ${env.payloadType} ${payload.length} `), payload]);
  let good = false;
  try { good = crypto.verify(hash, pae, leaf.publicKey, Buffer.from(sigs[0].sig, 'base64')); } catch {}
  if (!good) return refuse('signature', "the provenance's signature does not verify: its statement is not what was signed");
  // 9. the log's signed entry, and the leaf valid at its time
  const keyHex = (e) => { try { return Buffer.from(e?.logId?.keyId ?? '', 'base64').toString('hex'); } catch { return ''; } };
  const ents = Array.isArray(vm.tlogEntries) ? vm.tlogEntries.filter((e) => keyHex(e) === trust.rekor.keyId) : [];
  if (ents.length !== 1) return refuse('tlog', `the provenance carries ${ents.length} entries from ${trust === SIGSTORE ? "Rekor's log" : "the test trust root's log"}, not exactly one`);
  const t = ents[0];
  let entry = null, setOk = false;
  try {
    if (!/^\d{1,12}$/.test(String(t.integratedTime)) || !/^\d{1,15}$/.test(String(t.logIndex)) || !b64(t.canonicalizedBody)) throw new Error('shape');
    const set = JSON.stringify({ body: t.canonicalizedBody, integratedTime: Number(t.integratedTime), logID: trust.rekor.keyId, logIndex: Number(t.logIndex) });
    const logKey = crypto.createPublicKey({ key: Buffer.from(trust.rekor.spki, 'base64'), format: 'der', type: 'spki' });
    setOk = crypto.verify('sha256', Buffer.from(set), logKey, Buffer.from(t.inclusionPromise?.signedEntryTimestamp ?? '', 'base64'));
    entry = JSON.parse(Buffer.from(t.canonicalizedBody, 'base64').toString('utf8'));
  } catch {}
  if (!setOk) return refuse('tlog', "the log's signed entry timestamp does not verify");
  let verifier = null;
  try { verifier = new crypto.X509Certificate(Buffer.from(entry.spec.signatures[0].verifier, 'base64')); } catch {}
  if (entry?.kind !== 'dsse' || entry.spec?.payloadHash?.algorithm !== 'sha256' || entry.spec.payloadHash.value !== crypto.createHash('sha256').update(payload).digest('hex')
    || entry.spec.signatures?.length !== 1 || entry.spec.signatures[0]?.signature !== sigs[0].sig || !verifier?.raw.equals(leaf.raw)) return refuse('tlog', "the log's entry is not for this statement, signature and certificate");
  const at = Number(t.integratedTime) * 1000;
  const during = (c) => Date.parse(c.validFrom) <= at && at <= Date.parse(c.validTo);
  if (![leaf, int, root].every(during)) return refuse('certificate-time', `the signing certificate was not valid at the log's time, ${new Date(at).toISOString()} (valid ${leaf.validFrom} to ${leaf.validTo})`);
  // 9b. GitHub's: the entry's inclusion proof (RFC 6962) and its signed checkpoint, as sigstore-js checks them
  if (gh) {
    const no = (why) => refuse('inclusion', why);
    const logName = trust.rekor.name;
    const p = t.inclusionProof;
    const dec = (v) => (typeof v === 'string' && /^(?:0|[1-9][0-9]{0,18})$/.test(v) ? BigInt(v) : null);
    const h32 = (s) => (b64(s) && Buffer.from(s, 'base64').length === 32 ? Buffer.from(s, 'base64') : null);
    if (typeof logName !== 'string' || logName === '' || /\s/.test(logName)) return no('the trust root names no log (rekor.name) for its checkpoints');
    if (!p || typeof p !== 'object') return no("the log's entry has no inclusion proof (the kit reads Rekor v1's entries only)");
    const idx = dec(p.logIndex), size = dec(p.treeSize), top = h32(p.rootHash);
    const hashes = Array.isArray(p.hashes) && p.hashes.length <= 64 ? p.hashes.map(h32) : null;
    if (idx === null || size === null || !top || !hashes || hashes.includes(null) || typeof p.checkpoint?.envelope !== 'string' || p.checkpoint.envelope.length > 65536) return no('the inclusion proof is not { logIndex, treeSize, rootHash, hashes, checkpoint } of decimal sizes and 32-byte hashes');
    if (idx >= size) return no(`the inclusion proof's index ${idx} is outside its tree of ${size}`);
    const H = (...x) => crypto.createHash('sha256').update(Buffer.concat(x)).digest();
    const diverge = idx ^ (size - 1n);
    const inner = diverge === 0n ? 0 : diverge.toString(2).length;
    const border = (idx >> BigInt(inner)).toString(2).split('1').length - 1;
    if (hashes.length !== inner + border) return no(`the inclusion proof has ${hashes.length} hashes, not the ${inner + border} its index and tree size need`);
    let acc = H(Buffer.from([0]), Buffer.from(t.canonicalizedBody, 'base64'));
    hashes.forEach((h, i) => { acc = i < inner && !((idx >> BigInt(i)) & 1n) ? H(Buffer.from([1]), acc, h) : H(Buffer.from([1]), h, acc); });
    if (!acc.equals(top)) return no("the inclusion proof does not lead from the log's entry to its root hash");
    const note = p.checkpoint.envelope.includes('\n\n') ? p.checkpoint.envelope.slice(0, p.checkpoint.envelope.indexOf('\n\n') + 1) : '';
    const lines = note.split('\n').slice(0, -1);
    if (lines.length < 3 || lines.includes('')) return no('the checkpoint is not a signed note');
    if (!lines[0].startsWith(`${logName} - `)) return no(`the checkpoint names the log ${cut(lines[0])}, not ${logName}`);
    if (lines[1] !== String(size)) return no(`the checkpoint's tree size ${cut(lines[1])} is not the proof's, ${size}`);
    if (!h32(lines[2])?.equals(top)) return no("the checkpoint's root hash is not the proof's");
    const hint = Buffer.from(trust.rekor.keyId, 'hex').subarray(0, 4);
    const logKey = crypto.createPublicKey({ key: Buffer.from(trust.rekor.spki, 'base64'), format: 'der', type: 'spki' });
    const sigsOk = [...p.checkpoint.envelope.slice(note.length + 1).matchAll(/^— (\S+) (\S+)$/gm)].some((m) => {
      const raw = b64(m[2]) ? Buffer.from(m[2], 'base64') : Buffer.alloc(0);
      try { return m[1] === logName && raw.length > 4 && raw.subarray(0, 4).equals(hint) && crypto.verify('sha256', Buffer.from(note), logKey, raw.subarray(4)); } catch { return false; }
    });
    if (!sigsOk) return no(`the checkpoint is not signed by ${trust === SIGSTORE ? "Rekor's" : "the test trust root's log's"} key`);
  }
  // 10-14. what the statement and the certificate claim
  if (gh) {
    if (`sha512-${crypto.createHash('sha512').update(pack).digest('base64')}` !== integrity) return refuse('digest', `the pack's sha512 is not the pin's integrity ${integrity.slice(0, 19)}…`);
    const sha256 = crypto.createHash('sha256').update(pack).digest('hex');
    if (!Array.isArray(st.subject) || st.subject.length !== 1 || read.digest !== sha256) return refuse('digest', `the statement's subject is not exactly one sha256 equal to the pack's, ${sha256.slice(0, 12)}…`);
  } else if (!Array.isArray(st.subject) || st.subject.length !== 1 || typeof read.digest !== 'string' || !/^[0-9a-f]{128}$/.test(read.digest) || read.digest !== want) return refuse('digest', `the statement's subject is not exactly one digest equal to the integrity ${integrity.slice(0, 19)}…`);
  if (repoUrl !== `https://github.com/${up}`) return refuse('repo', `the statement names the repository ${cut(repoUrl)}, not https://github.com/${up} (upstream_repo in main's settings)`);
  if (read.workflow !== WORKFLOW) return refuse('workflow', `the statement names the workflow ${cut(read.workflow)}, not ${WORKFLOW}`);
  if (read.ref !== ref) return refuse('ref', `the statement names the ref ${cut(read.ref)}, not ${ref}`);
  const san = `URI:https://github.com/${up}/${WORKFLOW}@${ref}`;
  if (leaf.subjectAltName !== san) return refuse('identity', `the signing certificate names ${cut(leaf.subjectAltName)}, not ${san.slice(4)}`);
  // 15. the commit: the tag's at upstream, on its default branch
  const commit = read.commit;
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) return refuse('commit', `the statement's commit ${cut(commit)} is not 40 hex`);
  const src = `https://github.com/${up}.git`;
  const genv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE)$/.test(k)));
  genv.GIT_TERMINAL_PROMPT = '0';
  const gitx = (args, cwd) => spawnSync('git', args, { cwd, env: genv, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
  let bare;
  try { bare = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-provenance-')); } catch (e) { return down(`can't make a folder under ${os.tmpdir()} to ask upstream (${e.code ?? e.message})`); }
  try {
    // the bare repository first, so no git call here reads a repository around the temp folder (its config)
    if (gitx(['init', '--quiet', '--bare'], bare).status !== 0) return down(`can't make a repository under ${os.tmpdir()} to ask upstream`);
    const ls = gitx(['ls-remote', src, ref, `${ref}^{}`], bare);
    if (ls.status !== 0) return down(`upstream ${src} can't be reached (${(ls.stderr || ls.error?.code || `exit ${ls.status}`).trim().split('\n')[0].slice(0, 200)})`);
    const refs = Object.fromEntries(ls.stdout.split('\n').filter(Boolean).map((l) => l.split('\t').reverse()));
    const tagged = refs[`${ref}^{}`] ?? refs[ref];
    if (!tagged) return refuse('tag', `upstream ${src} has no tag v${version}`);
    if (tagged !== commit) return refuse('commit', `the statement's commit ${commit.slice(0, 12)} is not the tag v${version}'s at upstream (${tagged.slice(0, 12)})`);
    const fetched = gitx(['fetch', '--quiet', '--no-tags', '--filter=tree:0', src, `+${ref}:refs/t`, '+HEAD:refs/d'], bare);
    if (fetched.status !== 0) return down(`upstream ${src} can't be fetched (${(fetched.stderr || fetched.error?.code || `exit ${fetched.status}`).trim().split('\n').pop().slice(0, 200)})`);
    if (gitx(['rev-parse', '--verify', '--quiet', 'refs/t^{commit}'], bare).stdout.trim() !== commit) return refuse('commit', `the tag v${version} fetched from upstream is not ${commit.slice(0, 12)}`);
    const anc = gitx(['merge-base', '--is-ancestor', commit, 'refs/d'], bare);
    if (anc.status === 1) return refuse('default-branch', `the tag v${version}'s commit ${commit.slice(0, 12)} is not on upstream's default branch`);
    if (anc.status !== 0) return down(`can't tell whether ${commit.slice(0, 12)} is on upstream's default branch (${(anc.stderr || `exit ${anc.status}`).trim().split('\n')[0].slice(0, 200)})`);
  } finally { try { fs.rmSync(bare, { recursive: true, force: true }); } catch { /* a folder left in the temp folder changes no answer */ } }
  return { ok: true, unreachable: false, unpublished: false, refused: null, why: null, read, provenance: { repo: up, workflow: WORKFLOW, ref, commit } };
}
// package install (kit-install@2's one verified install step; kit-956, kit-1054). With no options it
// installs main's pin (docs/devteam/package.json and package-lock.json at main, which must be
// packagePinPair's bytes for package_name from main's settings, in either form; a GitHub-form pin must
// name main's upstream_repo, checked before anything is fetched) into docs/devteam/.kit/<version>-<12 hex>/
// of home's main checkout; with { version, into, source } it installs <package_name>@<version> into the
// folder <into> itself, its pin made from the registry's manifest (source npm) or from the pack of
// upstream_repo's GitHub release v<version> (source github); no source given is main's package_source, or
// worked out as for an unset one (kit-install@2). No project is needed (the box's case: no repo at all
// takes package_name and upstream_repo from SETTINGS_DEFAULTS). A source given or set never falls back to
// the other. It returns { exit, line } and throws nothing but withLock's die past its wait.
// A GitHub-form pin's step: the pack is fetched once per run (githubAsset), its sha512 must be the pin's
// integrity (integrity), packageProvenance checks those bytes (unreachable, unpublished,
// provenance:<its guard>), packManifest reads it and must agree with the pin (manifest); then in a
// scratch folder of its own beside the staged one (<stage>.npm) the pack is written with a pair naming it
// as file:<pack>, and npm ci --offline installs it (EINTEGRITY: integrity; else npm-failed), the
// committed pair never reaching npm; node_modules/ is renamed into the staged folder, and what npm
// installed must be exactly the pack's files, folders and bins (installed, naming the difference); no
// npm audit signatures. The npm-form step, the same for .kit, the hub tree and --into:
//   npm --version is 9.5 or newer (no npm: no-npm; older: old-npm), once per run;
//   in a folder of its own beside the destination (.new-<name>-<pid>-<rand>) the pair is written, then
//   npm ci (EINTEGRITY, or a node_modules/<name> that isn't name@version: integrity), then npm audit
//   signatures, which must pass and report a verified attestation (audit), then packageProvenance
//   (provenance:<its guard>), each through npmRun; then verified.json, written last by a rename, and the
//   folder renamed into place. A registry that gives no answer (a network code, E5xx, E429, the
//   provenance's unreachable) is unreachable; E404 is unpublished. Any failure removes the new folder and
//   changes nothing else: no verified.json, current as it was, exit 1 naming the cause.
// The .kit tree and the hub tree are each changed only under withLock(<tree>/.lock), waited for up to
// 20 minutes (a crashed holder's lock is taken once 30 minutes old): the pin's folder, current and
// verified for this very pin (name, version, integrity, layout), is left as it is; verified for it but
// not current, it is switched to; anything else under its name is moved aside, removed, and installed
// again. current is switched by renaming a new symlink (where the file system takes none, a one-line
// file) over it, then packagePrune keeps the new current and the one before. After a verified layout-2
// install in .kit, the same step installs it into ~/.devteam/hub/ and switches the hub's current,
// unless the hub's current is verified and names another package or a version not older; an
// unverified current holds nothing. A layout-1 install never touches the hub. A hub refusal after .kit
// switched is exit 2. --into's folder must be missing or empty (or a verified install of that same
// pin, left as it is), is locked by withLock(<into>), has a stopped run's leftovers beside it removed
// (.new-<basename>-<pid>-<8 hex> and its .npm, never another destination's), and has no current, no
// pruning and no hub step.
export function packageInstall({ version = null, into = null, source = null } = {}) {
  const VER = /^(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})$/;
  if (source !== null && source !== 'github' && source !== 'npm') return { exit: 1, line: `package install: --source ${JSON.stringify(String(source).slice(0, 40))} is not github or npm; nothing installed` };
  // an install's longest run is npm ci 120 s, audit 120 s, the bundle 30 s and five git calls of 120 s:
  // 870 s, so a lock is stale only past 30 minutes, and a second install waits up to 20
  const LOCK = { staleMs: 30 * 60000, waitMs: 20 * 60000 };
  const NET = /^(ECONN[A-Z]*|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|E5[0-9][0-9]|E429)$/;
  const rand = () => `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const hex12 = (integrity) => Buffer.from(integrity.slice(7), 'base64').toString('hex').slice(0, 12);
  const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]; return false; };
  const first = (r) => (r.stderr.trim() || r.stdout.trim()).split('\n')[0].slice(0, 200);
  const npmCode = (r) => (r.error === 'ETIMEDOUT' ? 'ETIMEDOUT' : /^npm (?:error|ERR!) code (\S+)/m.exec(r.stderr)?.[1] ?? null);
  const refused = (what, cause, why, left) => ({ exit: 1, line: `package install ${what}: refused (${cause}): ${why}; ${left}` });
  const isGh = (p) => typeof p.resolved === 'string' && p.resolved.startsWith('https://github.com/');
  const sha512 = (b) => `sha512-${crypto.createHash('sha512').update(b).digest('base64')}`;
  // each GitHub pack fetched at most once a run (.kit's step and the hub's share it): resolved -> bytes
  const packs = new Map();
  // a pack's asset through githubAsset: { bytes } or { cause, why }
  const fetchPack = (url) => {
    if (packs.has(url)) return { bytes: packs.get(url) };
    let a;
    try { a = githubAsset(url, 'pack'); } catch (e) { return { cause: 'github', why: e.message }; }
    if (a.unpublished) return { cause: 'unpublished', why: a.why };
    if (a.unreachable) return { cause: 'unreachable', why: a.why };
    if (!a.ok) return { cause: 'download', why: `${a.refused}: ${a.why}` };
    packs.set(url, a.bytes);
    return { bytes: a.bytes };
  };
  // the pack's own manifest must be the pin's: name, version, layout, no dependency of any kind
  const packOf = (bytes, p) => {
    const pm = packManifest(bytes);
    if (!pm.ok) return { why: `the pack isn't one npm would install (${pm.refused}: ${pm.why})` };
    const m = pm.manifest;
    if (m.name !== p.name || m.version !== p.version) return { why: `the pack names ${String(m.name).slice(0, 80)}@${String(m.version).slice(0, 40)}` };
    if (m.layout !== p.layout) return { why: `the pack's devteam.layout is ${JSON.stringify(m.layout ?? null).slice(0, 20)}, not the pin's ${p.layout}` };
    const deps = Object.keys(m.dependencies).filter((k) => m.dependencies[k] && (typeof m.dependencies[k] !== 'object' || Object.keys(m.dependencies[k]).length));
    if (deps.length) return { why: `the pack has dependencies (${deps.join(', ')}), and the kit's has none` };
    return { pm };
  };
  // the second check (kit-install@2): node_modules/ as npm left it, read without following links, must hold
  // exactly the pack's files (path, size, sha256) under node_modules/<name>/, its bins (if npm linked any)
  // in .bin/, npm's own .package-lock.json, and nothing else. Returns null, or the difference
  const treeDiff = (nm, name, pm) => {
    const one = (l, what) => `${l.slice(0, 3).map((x) => JSON.stringify(x).slice(0, 120)).join(', ')}${l.length > 3 ? `, and ${l.length - 3} more` : ''} ${what}`;
    const ns = fs.lstatSync(nm, { throwIfNoEntry: false });
    if (!ns?.isDirectory() || ns.isSymbolicLink()) return 'node_modules is not a folder';
    const scope = name.includes('/') ? name.split('/')[0] : null;
    const top = fs.readdirSync(nm).filter((n) => n !== '.package-lock.json' && n !== '.bin' && n !== (scope ?? name.split('/').pop()));
    if (top.length) return one(top, 'in node_modules/, which the pack is not');
    for (const n of ['.package-lock.json', '.bin']) {
      const st = fs.lstatSync(path.join(nm, n), { throwIfNoEntry: false });
      if (st && !(n === '.bin' ? st.isDirectory() : st.isFile())) return `node_modules/${n} is not a ${n === '.bin' ? 'folder' : 'file'}`;
    }
    if (scope) {
      const st = fs.lstatSync(path.join(nm, scope));
      if (!st.isDirectory() || st.isSymbolicLink()) return `node_modules/${scope} is not a folder`;
      const other = fs.readdirSync(path.join(nm, scope)).filter((n) => n !== name.split('/')[1]);
      if (other.length) return one(other.map((n) => `${scope}/${n}`), 'in node_modules/, which the pack is not');
    }
    const root = path.join(nm, ...name.split('/'));
    const rs = fs.lstatSync(root, { throwIfNoEntry: false });
    if (!rs?.isDirectory() || rs.isSymbolicLink()) return `node_modules/${name} is not a folder`;
    const got = new Map();
    const odd = [];
    const unnamed = [];
    const walk = (d, rel) => {
      for (const raw of fs.readdirSync(d, { encoding: 'buffer' })) {
        const n = raw.toString('utf8');
        if (!Buffer.from(n, 'utf8').equals(raw)) { unnamed.push(rel ? `${rel}/${n}` : n); continue; }
        const p = path.join(d, n), r = rel ? `${rel}/${n}` : n;
        const st = fs.lstatSync(p);
        if (st.isDirectory()) walk(p, r);
        else if (st.isFile()) { const b = fs.readFileSync(p); got.set(r, { size: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') }); } else odd.push(r);
      }
    };
    const dirs = [];
    const walkDirs = (d, rel) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n), r = rel ? `${rel}/${n}` : n; if (fs.lstatSync(p).isDirectory()) { dirs.push(r); walkDirs(p, r); } } };
    walk(root, '');
    if (unnamed.length) return one(unnamed, 'installed under a name that is not UTF-8');
    walkDirs(root, '');
    if (odd.length) return one(odd, 'installed as neither a file nor a folder');
    // a folder npm made that holds no file of the pack (names compared exactly, byte for byte)
    const empty = dirs.filter((d) => !pm.files.some((f) => f.path.startsWith(`${d}/`))).sort();
    if (empty.length) return one(empty, 'installed as a folder that holds no file of the pack');
    const want = new Map(pm.files.map((f) => [f.path, f]));
    const added = [...got.keys()].filter((k) => !want.has(k)).sort();
    const missing = [...want.keys()].filter((k) => !got.has(k)).sort();
    const changed = [...want.keys()].filter((k) => got.has(k) && (got.get(k).size !== want.get(k).size || got.get(k).sha256 !== want.get(k).sha256)).sort();
    if (changed.includes('package.json')) return 'its package.json differs from the pack\'s';
    if (added.length) return one(added, 'installed, which the pack does not hold');
    if (missing.length) return one(missing, 'in the pack, not installed');
    if (changed.length) return one(changed, 'installed with other bytes than the pack\'s');
    const bin = path.join(nm, '.bin');
    if (fs.existsSync(bin)) {
      const links = fs.readdirSync(bin).sort();
      const keys = Object.keys(pm.bins).sort();
      if (JSON.stringify(links) !== JSON.stringify(keys)) return `node_modules/.bin holds ${JSON.stringify(links).slice(0, 200)}, not the pack's bins ${JSON.stringify(keys).slice(0, 200)}`;
      for (const k of keys) {
        const l = path.join(bin, k);
        if (!fs.lstatSync(l).isSymbolicLink() || path.resolve(bin, fs.readlinkSync(l)) !== path.join(root, pm.bins[k])) return `node_modules/.bin/${k.slice(0, 120)} is not a link to the pack's ${String(pm.bins[k]).slice(0, 200)}`;
      }
    }
    return null;
  };
  // the folder made beside dest, checked, then renamed to dest: { ok, record } or { ok: false, cause, why }
  const step = (dest, p) => {
    const stage = path.join(path.dirname(dest), `.new-${path.basename(dest)}-${rand()}`);
    // the GitHub form's scratch folder, beside the staged one (same file system: node_modules/ moves by a rename)
    const src = `${stage}.npm`;
    const fail = (cause, why) => { for (const d of [stage, src]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} } return { ok: false, cause, why }; };
    try {
      fs.mkdirSync(stage);
      const pair = packagePinPair(p);
      for (const f of ['package.json', 'package-lock.json']) fs.writeFileSync(path.join(stage, f), pair[f], { flag: 'wx' });
    } catch (e) { return fail('write', `can't make ${stage} (${e.code ?? e.message})`); }
    if (isGh(p)) {
      // GitHub's form: the kit fetches the pack, holds it to the pin's integrity and its provenance, then npm
      // ci installs that very file through a scratch file: pair of its own (never the committed one, so npm
      // never resolves the version off the registry); no npm audit signatures (it reads only the registry)
      const got = fetchPack(p.resolved);
      if (!got.bytes) return fail(got.cause, got.why);
      const have = sha512(got.bytes);
      if (have !== p.integrity) return fail('integrity', `the pack ${p.resolved} is ${have.slice(0, 19)}…, not the pin's integrity ${p.integrity.slice(0, 19)}…`);
      let pv;
      try { pv = packageProvenance({ name: p.name, version: p.version, integrity: p.integrity, resolved: p.resolved, pack: got.bytes }); } catch (e) { return fail('github', e.message); }
      if (pv.unreachable) return fail('unreachable', pv.why);
      if (pv.unpublished) return fail('unpublished', pv.why);
      if (!pv.ok) return fail(`provenance:${pv.refused}`, pv.why);
      const own = packOf(got.bytes, p);
      if (!own.pm) return fail('manifest', own.why);
      const file = path.basename(p.resolved);
      const dependencies = { [p.name]: `file:${file}` };
      try {
        fs.mkdirSync(src);
        fs.writeFileSync(path.join(src, file), got.bytes, { flag: 'wx' });
        fs.writeFileSync(path.join(src, 'package.json'), `${JSON.stringify({ name: 'devteam-instance', private: true, dependencies }, null, 2)}\n`, { flag: 'wx' });
        fs.writeFileSync(path.join(src, 'package-lock.json'), `${JSON.stringify({ name: 'devteam-instance', lockfileVersion: 3, requires: true, packages: { '': { name: 'devteam-instance', dependencies }, [`node_modules/${p.name}`]: { version: p.version, resolved: `file:${file}`, integrity: p.integrity } } }, null, 2)}\n`, { flag: 'wx' });
      } catch (e) { return fail('write', `can't make ${src} (${e.code ?? e.message})`); }
      let ci;
      try { ci = npmRun(['ci', '--offline'], { cwd: src }); } catch (e) { return fail('registry', e.message); }
      if (ci.status !== 0 || ci.error) {
        const c = npmCode(ci);
        if (c === 'EINTEGRITY') return fail('integrity', `npm ci found ${file} is not the lockfile's integrity ${p.integrity.slice(0, 19)}… (${first(ci)})`);
        return fail('npm-failed', `npm ci of ${file} failed (${c ?? ci.error ?? `exit ${ci.status}`}: ${first(ci)})`);
      }
      try { fs.renameSync(path.join(src, 'node_modules'), path.join(stage, 'node_modules')); } catch (e) { return fail('write', `can't move node_modules into ${stage} (${e.code ?? e.message})`); }
      try { fs.rmSync(src, { recursive: true, force: true }); } catch {}
      let diff;
      try { diff = treeDiff(path.join(stage, 'node_modules'), p.name, own.pm); } catch (e) { diff = `it can't be read (${e.code ?? e.message})`; }
      if (diff) return fail('installed', `what npm installed is not the pack: ${diff}`);
      return place(stage, dest, p, pv, fail);
    }
    const npm = (args) => { try { return npmRun(args, { cwd: stage }); } catch (e) { return { thrown: e }; } };
    const ci = npm(['ci']);
    if (ci.thrown) return fail('registry', ci.thrown.message);
    if (ci.status !== 0 || ci.error) {
      const c = npmCode(ci);
      if (c === 'EINTEGRITY') return fail('integrity', `the tarball npm fetched is not the lockfile's integrity ${p.integrity.slice(0, 19)}… (${first(ci)})`);
      if (c && NET.test(c)) return fail('unreachable', `the registry ${ci.registry} can't be reached (${c})`);
      if (c === 'E404') return fail('unpublished', `${p.name}@${p.version} is not published on ${ci.registry} (E404)`);
      return fail('npm-failed', `npm ci failed (${c ?? ci.error ?? `exit ${ci.status}`}: ${first(ci)})`);
    }
    let got = null;
    try { got = JSON.parse(fs.readFileSync(path.join(stage, 'node_modules', ...p.name.split('/'), 'package.json'), 'utf8')); } catch {}
    if (got?.name !== p.name || got?.version !== p.version) return fail('integrity', `npm ci did not install ${p.name}@${p.version}`);
    const au = npm(['audit', 'signatures']);
    if (au.thrown) return fail('registry', au.thrown.message);
    if (au.status !== 0 || au.error || !/\b(?:has a verified attestation|have verified attestations)\b/.test(au.stdout.replace(/\x1b\[[0-9;]*m/g, ''))) {
      const c = npmCode(au);
      if (c && NET.test(c)) return fail('unreachable', `the registry ${au.registry} can't be reached (${c})`);
      return fail('audit', `npm audit signatures did not verify ${p.name}@${p.version}'s attestation (${au.status === 0 ? 'registry signatures only' : `${c ?? au.error ?? `exit ${au.status}`}: ${first(au)}`})`);
    }
    let pv;
    try { pv = packageProvenance({ name: p.name, version: p.version, integrity: p.integrity }); } catch (e) { return fail('registry', e.message); }
    if (pv.unreachable) return fail('unreachable', pv.why);
    if (!pv.ok) return fail(`provenance:${pv.refused}`, pv.why);
    return place(stage, dest, p, pv, fail);
  };
  // verified.json, written last by a rename, then the staged folder renamed to dest
  const place = (stage, dest, p, pv, fail) => {
    const record = { v: 1, name: p.name, version: p.version, layout: p.layout, integrity: p.integrity, integrity_ok: true, provenance_ok: true, provenance: pv.provenance, at: new Date().toISOString() };
    try {
      const t = path.join(stage, `.verified.json.${rand()}.tmp`);
      fs.writeFileSync(t, `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
      fs.renameSync(t, path.join(stage, 'verified.json'));
      fs.renameSync(stage, dest);
    } catch (e) { return fail('write', `can't put ${dest} in place (${e.code ?? e.message})`); }
    return { ok: true, record };
  };
  // a real folder (lstat), made when missing: true, or why not
  const realDir = (d) => {
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) { return `can't make ${d} (${e.code ?? e.message})`; }
    const st = fs.lstatSync(d, { throwIfNoEntry: false });
    return st?.isDirectory() && !st.isSymbolicLink() ? true : `${d} is not a real folder (a symlink or a file)`;
  };
  // one tree (.kit or the hub): { ok, folder, was, changed } or { ok: false, cause, why }
  const inTree = (tree, p, { onlyNewer = false } = {}) => {
    const made = realDir(tree);
    if (made !== true) return { ok: false, cause: 'tree', why: made };
    return withLock(`${tree}${path.sep}`, () => {
      const now = packageStatus({ tree });
      const folder = `${p.version}-${hex12(p.integrity)}`;
      const was = now.current;
      // the hub: a verified current of another package, or of this one and not older, holds it; an
      // unverified current holds nothing
      const cur = was && now.installs.find((i) => i.folder === was);
      if (onlyNewer && cur?.verified && (cur.record.name !== p.name || !older(cur.record.version, p.version))) return { ok: true, folder: was, was, changed: false, kept: true };
      // a folder already there is this pin only when its record is verified and names this pin in full
      const have = now.installs.find((i) => i.folder === folder);
      const fits = !!have?.verified && have.record.name === p.name && have.record.version === p.version && have.record.integrity === p.integrity && have.record.layout === p.layout;
      if (was === folder && fits) return { ok: true, folder, was, changed: false };
      if (!fits) {
        // anything else under the name is moved out of it first, so a stop or a failed removal never
        // leaves a part of it under the name; packagePrune removes what is left
        const aside = path.join(tree, `.gone-${folder}-${rand()}`);
        try { fs.renameSync(path.join(tree, folder), aside); } catch (e) { if (e.code !== 'ENOENT') return { ok: false, cause: 'write', why: `can't move ${path.join(tree, folder)} aside (${e.code ?? e.message})` }; }
        try { fs.rmSync(aside, { recursive: true, force: true }); } catch {}
        const r = step(path.join(tree, folder), p);
        // current named the folder moved aside (it didn't fit): say so, never "as it was"
        if (!r.ok) return was === folder ? { ...r, why: `${r.why}; current named ${folder}, which did not fit the pin and was moved aside, so there is no current now` } : r;
      }
      const link = path.join(tree, `.current-${rand()}`);
      try {
        try { fs.symlinkSync(folder, link); } catch { fs.writeFileSync(link, `${folder}\n`, { flag: 'wx' }); }
        fs.renameSync(link, path.join(tree, 'current'));
      } catch (e) {
        try { fs.rmSync(link, { force: true }); } catch {}
        return { ok: false, cause: 'write', why: `can't switch ${path.join(tree, 'current')} (${e.code ?? e.message})` };
      }
      packagePrune(tree, [folder, was].filter(Boolean));
      return { ok: true, folder, was, changed: true };
    }, LOCK);
  };
  // npm, once: on PATH and 9.5 or newer
  const npmCheck = () => {
    let v;
    let d = null;
    try {
      d = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npm-version-'));
      v = npmRun(['--version'], { cwd: d, timeout: 30000 });
    } catch (e) { return { cause: 'registry', why: e.syscall ? `can't make a folder under ${os.tmpdir()} (${e.code ?? e.message})` : e.message }; } finally { if (d) fs.rmSync(d, { recursive: true, force: true }); }
    if (v.error === 'ENOENT') return { cause: 'no-npm', why: 'no npm on PATH' };
    const nv = /^(\d+)\.(\d+)\.(\d+)/.exec(v.stdout.trim());
    if (v.status !== 0 || !nv) return { cause: 'npm-failed', why: `npm --version failed (${v.error ?? `exit ${v.status}`}: ${first(v)})` };
    if (Number(nv[1]) < 9 || (Number(nv[1]) === 9 && Number(nv[2]) < 5)) return { cause: 'old-npm', why: `npm ${nv[0]} is older than 9.5, which can't verify attestations` };
    return null;
  };
  const main = commonDir ? mainRef() : null;
  if (into === null && !main) return { exit: 1, line: 'package install: no main branch to read the pin from; nothing installed' };
  const name = commonDir ? (main ? settingsAt(main)?.package_name : null) : SETTINGS_DEFAULTS.package_name;
  if (typeof name !== 'string' || !name) return { exit: 1, line: `package install: can't read package_name from main's settings${main ? ` (${main})` : ' (no main branch)'}; nothing installed` };
  if (into !== null) {
    // --into: the registry's manifest of name@version is the pin
    const v = String(version ?? '').replace(/^v/, '');
    if (!VER.test(v)) return { exit: 1, line: `package install: --version ${JSON.stringify(String(version).slice(0, 40))} is not X.Y.Z; nothing installed` };
    const dest = path.resolve(String(into));
    const what = `${name}@${v} into ${dest}`;
    const left = `${dest} left as it was`;
    // no --source (kit-1975): main's package_source when it is set, else github until npm has this release
    const setting = source === null && main ? packageSourceAt(main) : null;
    if (source === null && main && !setting) return { exit: 1, line: `package install: can't read package_source from main's settings (${main}); nothing installed` };
    if (setting?.set && setting.value !== 'github' && setting.value !== 'npm') return { exit: 1, line: `package install: main's package_source is ${JSON.stringify(setting.value ?? null).slice(0, 80)}, not github or npm; nothing installed` };
    const from = source ?? (setting?.set ? setting.value : 'github');
    const bad = npmCheck();
    if (bad) return refused(what, bad.cause, bad.why, left);
    let p;
    if (from === 'github') {
      // the release asset of upstream_repo (main's, or the kit's own with no project), read as package pin
      // reads it: the pack's own manifest is the pin, its sha512 the integrity. Never npm's registry
      const up = main ? settingsAt(main)?.upstream_repo : commonDir ? null : SETTINGS_DEFAULTS.upstream_repo;
      const rp = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(typeof up === 'string' ? up : '');
      if (!rp || /^\.+$/.test(rp[1]) || /^\.+$/.test(rp[2])) return refused(what, 'upstream', `upstream_repo is ${JSON.stringify(up ?? null).slice(0, 80)}, not <owner>/<repo>, so there is no release to install from`, left);
      const url = `https://github.com/${up}/releases/download/v${v}/${name.replace(/^@/, '').replace('/', '-')}-${v}.tgz`;
      const got = fetchPack(url);
      if (!got.bytes) return refused(what, got.cause, got.why, left);
      const pm = packManifest(got.bytes);
      if (!pm.ok) return refused(what, 'manifest', `the release asset ${url} isn't a pack npm would install (${pm.refused}: ${pm.why})`, left);
      p = { name, version: v, integrity: sha512(got.bytes), resolved: url, layout: pm.manifest.layout };
      const own = packOf(got.bytes, p);
      if (!own.pm) return refused(what, 'manifest', `the release asset ${url}: ${own.why}`, left);
      try { packagePinPair(p); } catch (e) { return refused(what, 'manifest', `the release asset ${url} isn't a pin (${e.message})`, left); }
      if (source === null && !setting?.set && npmHasRelease(p).is === 'ready') p = { ...p, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${v}.tgz` };
    }
    let view = null;
    let man = null;
    if (!p) try {
      view = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npm-view-'));
      fs.writeFileSync(path.join(view, 'package.json'), '{}\n');
      const r = npmRun(['view', `${name}@${v}`, '--json'], { cwd: view });
      if (r.status !== 0 || r.error) {
        let c = npmCode(r);
        if (!c) { try { c = JSON.parse(r.stdout)?.error?.code ?? null; } catch {} }
        if (c && NET.test(c)) return refused(what, 'unreachable', `the registry ${r.registry} can't be reached (${c})`, left);
        if (c === 'E404') return refused(what, 'unpublished', `${name}@${v} is not published on ${r.registry} (E404)`, left);
        return refused(what, 'npm-failed', `npm view failed (${c ?? r.error ?? `exit ${r.status}`})`, left);
      }
      // npm view of a version an existing package doesn't list answers nothing, exit 0: unpublished
      if (!r.stdout.trim()) return refused(what, 'unpublished', `${name}@${v} is not listed on ${r.registry} (npm view answered nothing)`, left);
      try { man = JSON.parse(r.stdout); } catch {}
    } catch (e) { return refused(what, 'registry', e.message, left); } finally { if (view) fs.rmSync(view, { recursive: true, force: true }); }
    if (!p) try {
      if (man?.name !== name || man?.version !== v) throw new Error(`the manifest names ${String(man?.name).slice(0, 80)}@${String(man?.version).slice(0, 40)}`);
      p = { name, version: v, integrity: man.dist?.integrity, resolved: `https://registry.npmjs.org/${name}/-/${name.slice(name.indexOf('/') + 1)}-${v}.tgz`, layout: man.devteam?.layout };
      packagePinPair(p);
    } catch (e) { return refused(what, 'manifest', `the registry's manifest isn't a pin (${e.message})`, left); }
    const parent = realDir(path.dirname(dest));
    if (parent !== true) return refused(what, 'into', parent, left);
    return withLock(dest, () => {
      const st = fs.lstatSync(dest, { throwIfNoEntry: false });
      if (st) {
        const same = packageStatus({ folder: dest });
        if (same.verified && same.record.integrity === p.integrity && same.record.version === v && same.record.name === name) return { exit: 0, line: `package install: ${what}: installed and verified already` };
        if (!st.isDirectory() || st.isSymbolicLink() || fs.readdirSync(dest).length) return refused(what, 'into', `${dest} is not an empty folder`, left);
      }
      // what a stopped run left beside it; the step's rename then replaces an empty folder in one move
      try { for (const n of fs.readdirSync(path.dirname(dest))) if (n.startsWith(`.new-${path.basename(dest)}-`) && /^[0-9]+-[0-9a-f]{8}(?:\.npm)?$/.test(n.slice(`.new-${path.basename(dest)}-`.length))) fs.rmSync(path.join(path.dirname(dest), n), { recursive: true, force: true }); } catch {}
      const r = step(dest, p);
      if (!r.ok) return refused(what, r.cause, r.why, left);
      return { exit: 0, line: `package install: installed ${what} (layout ${p.layout}), verified` };
    }, LOCK);
  }
  // main's pin, in .kit
  const show = (f) => { const r = spawnSync('git', ['show', `${main}:docs/devteam/${f}`], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); return r.status === 0 ? r.stdout : null; };
  const pj = show('package.json'), lk = show('package-lock.json');
  if (pj === null || lk === null) return { exit: 1, line: `package install: ${main} has no pin (docs/devteam/package.json and package-lock.json); nothing installed` };
  let p;
  try {
    const a = JSON.parse(pj), b = JSON.parse(lk);
    const e = b.packages?.[`node_modules/${name}`];
    p = { name, version: a.dependencies?.[name], integrity: e?.integrity, resolved: e?.resolved, layout: a.devteam?.layout };
    const pair = packagePinPair(p);
    if (pair['package.json'] !== pj || pair['package-lock.json'] !== lk) throw new Error("its bytes are not packagePinPair's");
  } catch (e) { return { exit: 1, line: `package install: refused (pin): ${main}'s pin of ${name} isn't a pin (${e.message}); nothing installed` }; }
  // a GitHub-form pin names main's upstream_repo, or nothing is fetched (its tag is held to the version by packagePinPair)
  if (isGh(p)) {
    const up = settingsAt(main)?.upstream_repo;
    if (typeof up !== 'string' || !p.resolved.startsWith(`https://github.com/${up}/releases/download/`)) return { exit: 1, line: `package install: refused (pin): ${main}'s pin of ${name} is a release asset of ${JSON.stringify(p.resolved.split('/').slice(3, 5).join('/')).slice(0, 120)}, not of upstream_repo ${JSON.stringify(up ?? null).slice(0, 120)} in main's settings; nothing installed` };
  }
  const kit = path.join(mainRoot, 'docs', 'devteam', '.kit');
  const what = `${name}@${p.version}`;
  const bad = npmCheck();
  if (bad) return refused(what, bad.cause, bad.why, 'current left as it was');
  const r = inTree(kit, p);
  if (!r.ok) return refused(what, r.cause, r.why, 'current left as it was');
  let line = r.changed ? `package install: installed ${what} (layout ${p.layout}) in docs/devteam/.kit/${r.folder}, verified; current was ${r.was ?? 'nothing'}` : `package install: ${what} is installed, verified and current already`;
  if (p.layout !== 2) return { exit: 0, line };
  const hub = path.join(os.homedir(), '.devteam', 'hub');
  const h = inTree(hub, p, { onlyNewer: true });
  // exit 2: .kit switched, the hub refused (a caller tells the two apart without reading the line)
  if (!h.ok) return { exit: 2, line: `${line}; hub: refused (${h.cause}): ${h.why}; ${hub}/current left as it was` };
  line += h.kept ? `; hub: its current ${h.folder} is not older, left as it is` : h.changed ? `; hub: installed ${h.folder} in ${hub}, current was ${h.was ?? 'nothing'}` : `; hub: ${h.folder} is current already`;
  return { exit: 0, line };
}
// package status (kit-install@2): what is pinned and installed, read only. packageStatus() is the
// command's report, { registry, pin, pin_source, kit: { path, current, installs }, hub: { path, current,
// installs } } (pin: main's { name, version, layout, integrity }, or null; pin_source { source: 'github',
// repo } or { source: 'npm' }, or null); packageStatus({ tree }) one tree's
// { current, installs: [{ folder, verified, record, source }] } (every real folder named <X.Y.Z>-<12 hex>,
// by name); packageStatus({ folder }) one folder's { verified, record, source }. A folder's pair may be in
// either form: it is the GitHub form when its lock's resolved is the release URL of the record's
// provenance repo, else the npm form, and either form fits a pin of the other for the same name,
// version, layout and integrity. current is read as kit-install@1
// says: a relative symlink, or a file of at most 64 bytes holding one name and a newline, naming a real
// folder <X.Y.Z>-<12 hex> beside it; anything else, or a tree that isn't a real folder, is no current.
// A folder is verified only when its verified.json (at most 4 KiB) parses, holds every field with its
// type, both _ok are true, and its name, version, layout and integrity agree with the folder's name
// (when it is <X.Y.Z>-<12 hex>) and with its pair, packagePinPair's bytes; record is what it parsed to.
export function packageStatus({ tree = null, folder = null } = {}) {
  const NAME = /^((?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8}))-([0-9a-f]{12})$/;
  const realDir = (d) => { const st = fs.lstatSync(d, { throwIfNoEntry: false }); return !!st?.isDirectory() && !st.isSymbolicLink(); };
  const one = (dir) => {
    let record = null;
    try {
      const f = path.join(dir, 'verified.json');
      const st = fs.lstatSync(f);
      if (st.isFile() && st.size <= 4096) record = JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {}
    const r = record;
    const pv = r?.provenance;
    const typed = !!r && typeof r === 'object' && r.v === 1 && typeof r.name === 'string' && typeof r.version === 'string' && (r.layout === 1 || r.layout === 2) && typeof r.integrity === 'string'
      && r.integrity_ok === true && r.provenance_ok === true && !!pv && typeof pv === 'object' && ['repo', 'workflow', 'ref', 'commit'].every((k) => typeof pv[k] === 'string') && typeof r.at === 'string';
    let verified = false;
    let source = null;
    if (typed) {
      const m = NAME.exec(path.basename(dir));
      const named = !m || (m[1] === r.version && /^sha512-/.test(r.integrity) && Buffer.from(r.integrity.slice(7), 'base64').toString('hex').slice(0, 12) === m[2]);
      try {
        // the folder's own pair, in either form (kit-install@2): the registry's tarball, or the release asset
        // of the repository its provenance was checked against
        const lock = fs.readFileSync(path.join(dir, 'package-lock.json'), 'utf8');
        const resolved = lock.length <= 4096 ? JSON.parse(lock)?.packages?.[`node_modules/${r.name}`]?.resolved : null;
        const npmUrl = `https://registry.npmjs.org/${r.name}/-/${r.name.slice(r.name.indexOf('/') + 1)}-${r.version}.tgz`;
        const gh = typeof resolved === 'string' && resolved.startsWith(`https://github.com/${pv.repo}/releases/download/`);
        const pair = packagePinPair({ name: r.name, version: r.version, integrity: r.integrity, resolved: gh ? resolved : npmUrl, layout: r.layout });
        verified = named && ['package.json', 'package-lock.json'].every((f) => fs.readFileSync(path.join(dir, f), 'utf8') === pair[f]);
        if (verified) source = gh ? { source: 'github', repo: pv.repo } : { source: 'npm' };
      } catch {}
    }
    return { verified, record, source };
  };
  if (folder !== null) return one(folder);
  const readTree = (t) => {
    if (!realDir(t)) return { current: null, installs: [] };
    let current = null;
    const c = path.join(t, 'current');
    try {
      const st = fs.lstatSync(c);
      let n = null;
      if (st.isSymbolicLink()) n = fs.readlinkSync(c);
      else if (st.isFile() && st.size <= 64) { const s = fs.readFileSync(c, 'utf8'); if (/^[^\n]+\n$/.test(s)) n = s.slice(0, -1); }
      if (n !== null && NAME.test(n) && realDir(path.join(t, n))) current = n;
    } catch {}
    let names = [];
    try { names = fs.readdirSync(t).filter((n) => NAME.test(n) && realDir(path.join(t, n))).sort(); } catch {}
    return { current, installs: names.map((n) => ({ folder: n, ...one(path.join(t, n)) })) };
  };
  if (tree !== null) return readTree(tree);
  const set = process.env.DEVTEAM_NPM_REGISTRY ?? '';
  const main = mainRef();
  let pin = null;
  let pinSource = null;
  if (main) {
    const name = settingsAt(main)?.package_name;
    const show = (f) => { const r = spawnSync('git', ['show', `${main}:docs/devteam/${f}`], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); return r.status === 0 ? r.stdout : null; };
    try {
      const a = JSON.parse(show('package.json')), b = JSON.parse(show('package-lock.json'));
      const e = b.packages?.[`node_modules/${name}`];
      if (typeof a.dependencies?.[name] === 'string') {
        pin = { name, version: a.dependencies[name], layout: a.devteam?.layout ?? null, integrity: e?.integrity ?? null };
        // the pin's source, read from its resolved: npm's registry, a GitHub release asset (its repository), or neither
        const gh = typeof e?.resolved === 'string' ? /^https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/releases\/download\//.exec(e.resolved) : null;
        pinSource = gh ? { source: 'github', repo: gh[1] } : typeof e?.resolved === 'string' && e.resolved.startsWith('https://registry.npmjs.org/') ? { source: 'npm' } : null;
      }
    } catch {}
  }
  const kit = path.join(mainRoot, 'docs', 'devteam', '.kit');
  const hub = path.join(os.homedir(), '.devteam', 'hub');
  return { registry: set === '' ? 'https://registry.npmjs.org/' : set, pin, pin_source: pinSource, kit: { path: kit, ...readTree(kit) }, hub: { path: hub, ...readTree(hub) } };
}
// packagePrune(tree, keep): in an install tree (.kit or the hub), held by its lock, removes every real
// folder named <X.Y.Z>-<12 hex> not in keep (moved out of its name first, then removed), and what a
// stopped step or prune left (.new-*, .current-*, .gone-*), except a folder a live process holds: one
// whose cwd, an open file or a word of its command line (resolved against its cwd, as written and
// through any symlink as it leads now) is in it, read from /proc. A process started through current
// that has since moved is not seen: a launcher starts from the folder's own name. Where /proc can't be
// read (no Linux), every such folder is held and kept. Returns the names it removed.
export function packagePrune(tree, keep) {
  const NAME = /^(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})\.(?:0|[1-9][0-9]{0,8})-[0-9a-f]{12}$/;
  let names;
  try { names = fs.readdirSync(tree); } catch { return []; }
  const gone = names.filter((n) => !keep.includes(n) && (NAME.test(n) || /^\.(?:new|current|gone)-/.test(n)));
  if (!gone.length) return [];
  const real = (() => { try { return fs.realpathSync(tree); } catch { return tree; } })();
  // every path a live process holds, or null when /proc can't tell
  let held = null;
  try {
    held = [];
    for (const pid of fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
      const at = (p) => { try { return fs.readlinkSync(`/proc/${pid}/${p}`); } catch { return null; } };
      const cwd = at('cwd');
      if (cwd) held.push(cwd);
      try { for (const fd of fs.readdirSync(`/proc/${pid}/fd`)) { const l = at(`fd/${fd}`); if (l?.startsWith('/')) held.push(l); } } catch {}
      // a word as written, and where it leads now (a path through current names its folder only so)
      try { for (const w of fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0')) if (w.includes('/')) { const q = path.resolve(cwd ?? '/', w); held.push(q); try { held.push(fs.realpathSync(q)); } catch {} } } catch {}
    }
  } catch { held = null; }
  const removed = [];
  for (const n of gone) {
    const p = path.join(tree, n);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st) continue;
    if (st.isDirectory() && !st.isSymbolicLink()) {
      const inside = (h) => [p, path.join(real, n)].some((d) => h === d || h.startsWith(`${d}/`));
      if (held === null || held.some(inside)) continue;
    } else if (NAME.test(n)) continue;
    // an install is moved out of its name first, so a stop or a failed removal never leaves a part of it
    // that still reads as that version; a .gone-* left is removed by the next prune
    let q = p;
    if (NAME.test(n)) { q = path.join(tree, `.gone-${n}-${process.pid}-${crypto.randomBytes(4).toString('hex')}`); try { fs.renameSync(p, q); } catch { continue; } }
    removed.push(n);
    try { fs.rmSync(q, { recursive: true, force: true }); } catch {}
  }
  return removed;
}
// pinCheck (kit-sync@2's checks, kit-install@1; kit-957): what merge checks of a home PR from main's
// merge-base `base` to its head `sha`, on every PR and whatever the approval (no flag skips it). It
// returns { fails, skips, pin, strict, launcher, tag, verified, install } and throws nothing.
// - docs/devteam/.kit is never committed: a PR that adds or changes it, or any path under it, is
//   refused, each of a path's first three components compared as git compares .git (any case, NFC, the
//   code points HFS+ ignores removed, a trailing run of dots and spaces dropped, cut at ':', '\' a
//   separator, DEVTEA~<n> and KIT~<n> the 8.3 short names). Deleting one is not refused.
// - The launcher-tag rule. A tag is read from main's upstream_repo (a bounded fetch into a ref removed
//   after) for its docs/devteam/scripts/devteam.mjs's second line: for a devteam-sync-* chore its tag
//   (the upstream_base it sets, else its slug's), and for any PR that changes the pin, v<the pinned
//   version>. A sync whose tag, or whose own copy, carries the launcher's marker must hold a pin of that
//   tag that verifies in full (strict), changed or already main's, or it is refused; any pin whose tag
//   carries it is strict too. A tag that can't be read is a warning: for a sync, the PR's own copy
//   decides; for a pinned release, the registry's manifest does (its layout, and the pair it makes).
// - The pin (a PR that changes either pin file, or a launcher sync): both files must be at its head (a
//   deleted pair is refused, with both fixes), be packagePinPair's bytes for main's package_name, and
//   name upstream_base at its head without its v. Then the registry, as kit-install@1 says: npm 9.5 or
//   newer, npm view's manifest (name, version, devteam.layout 1 or 2 agreeing with the tag's marker when
//   it was read, no dependencies of any kind, dist.integrity the pin's, the pair packagePinPair makes of
//   it byte for byte), and packageProvenance. A registry that answers and differs (an npm view error
//   that isn't a network or socket code or E404 included: a TLS or certificate error too) refuses,
//   whatever the layout. No npm, an old npm or one
//   that can't say its version, an unreachable registry or an unpublished version is a skip for a
//   layout-1 pin (the merge goes on; merge logs it as a finding) and a refusal for a strict one.
// kit-install@2 (kit-1055): the pin's form is its resolved's, the registry's or GitHub's. A PR that
// changes the pin must pin in main's package_source's form (github or npm; any other value refuses),
// whatever its own settings say; unset there (kit-1975), either form does, and an npm-form pin must also
// have its GitHub release's integrity (the release's pack is fetched, after npm's own checks): a differing
// one refuses, no release or no answer is a skip or a refusal as below; an unchanged pin (a launcher sync with main's pair) is checked by its own
// form. A GitHub-form pin must name main's upstream_repo, checked before any request; the URL's tag is the
// pin's version (packagePinPair compares it whole). After npm's version checks (as above, for both forms)
// its release's pack is fetched once with githubAsset and stands where npm view's manifest stands: its
// sha512 is the pin's; packManifest reads its package/package.json, whose name and version are the pin's,
// with no dependency of any kind it reads, and devteam.layout 1 or 2 agreeing with the tag's marker; the
// pair that makes is the PR's byte for byte; and packageProvenance holds in its GitHub form, given those
// bytes. npm view is never asked. A 404 (pack or bundle) is unpublished and no answer unreachable, a skip
// or a refusal as above; any other answer that differs refuses, a refused fetch and a bad
// DEVTEAM_GITHUB_DOWNLOAD included.
// install: 'before' for a strict pin (merge installs it into its own folder in .kit before landing),
// 'after' for any other pin that isn't refused; null when no pin is checked.
export function pinCheck({ base, sha, chore = null } = {}) {
  const MARK = '// devteam-launcher: kit-package@1';
  const FILES = ['docs/devteam/package.json', 'docs/devteam/package-lock.json'];
  // kit-install@1's network codes, and the socket faults that also mean no answer came (plan-2 P2-3); a TLS
  // or certificate error is not here: an answer from a registry that isn't the one named is refused
  const NET = /^(ECONN[A-Z]*|ETIMEDOUT|ESOCKETTIMEDOUT|ERR_SOCKET_TIMEOUT|EAI_AGAIN|EAI_FAIL|ENOTFOUND|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EHOSTDOWN|EPIPE|EPROTO|E5[0-9][0-9]|E429)$/;
  const r = { fails: [], skips: [], pin: null, strict: false, launcher: false, tag: null, verified: false, install: null };
  try {
    const main = mainRef();
    if (!main) return r;
    if (!base) { r.fails.push(`can't find where ${sha.slice(0, 12)} meets ${main}, so its pin and docs/devteam/.kit can't be checked`); return r; }
    const some = (l) => `${l.slice(0, 6).map((p) => (/[\u0000-\u001f\u007f]/.test(p) ? JSON.stringify(p) : p)).join(', ')}${l.length > 6 ? ', …' : ''}`;
    // the exact bytes at a commit (git() drops a final newline), or null
    const show = (ref, f) => { const x = spawnSync('git', ['show', `${ref}:${f}`], { cwd: mainRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 }); return x.status === 0 ? x.stdout : null; };
    const marked = (text) => text !== null && text.split('\n')[1] === MARK;
    const diff = (filter) => git(['diff', '-z', '--name-only', '--no-renames', ...filter, base, sha]);
    const all = diff([]), kept = diff(['--diff-filter=d']);
    if (all === null || kept === null) { r.fails.push(`can't read what ${sha.slice(0, 12)} changes against ${main}, so its pin and docs/devteam/.kit can't be checked`); return r; }
    const changed = all.split('\0').filter(Boolean);
    const fold = (c) => c.split(':')[0].normalize('NFC').replace(/[\u200c-\u200f\u202a-\u202e\u206a-\u206f\ufeff]/g, '').replace(/[. ]+$/, '').toLowerCase();
    const named = (c, name, short) => { const x = fold(c); return x === name || (!!short && new RegExp(`^${short}~[0-9]$`).test(x)); };
    const kit = kept.split('\0').filter(Boolean).filter((f) => { const p = f.split(/[\\/]/); return p.length >= 3 && named(p[0], 'docs') && named(p[1], 'devteam', 'devtea') && named(p[2], '.kit', 'kit'); });
    if (kit.length) r.fails.push(`adds or changes ${some(kit)}: docs/devteam/.kit holds this machine's installs and is never committed (kit-install@1); take it out of the branch (git rm -r --cached) and ask again`);
    const ms = settingsAt(main);
    const up = typeof ms?.upstream_repo === 'string' ? ms.upstream_repo : null;
    const src = /^[\w.-]+\/[\w.-]+$/.test(up ?? '') ? `https://github.com/${up}.git` : up;
    // whether a tag's devteam.mjs carries the marker: true, false, or null (not read)
    const tagMarks = new Map();
    const tagMarked = (tag) => {
      if (!tagMarks.has(tag)) {
        let m = null;
        const ref = `refs/devteam-pin/${tag}`;
        if (src) {
          try {
            if (recurringRegistry.git(['fetch', '--quiet', '--no-tags', src, `+refs/tags/${tag}:${ref}`], { cwd: mainRoot, env: { GIT_TERMINAL_PROMPT: '0' } }).ok) {
              const text = show(ref, 'docs/devteam/scripts/devteam.mjs');
              if (text !== null) m = marked(text);
            }
          } finally { git(['update-ref', '-d', ref], mainRoot); }
        }
        if (m === null) warn(`pin: can't read ${tag} from ${redactUrl(up ?? 'upstream_repo')}, so whether it carries the launcher is ${r.tag === tag ? "read from the PR's own copy" : "left to the registry's manifest (its layout and the pair it makes)"}`);
        tagMarks.set(tag, m);
      }
      return tagMarks.get(tag);
    };
    if (typeof chore === 'string' && chore.startsWith('devteam-sync-')) {
      const headMarked = marked(show(sha, 'docs/devteam/scripts/devteam.mjs'));
      const setBase = settingsAt(sha)?.upstream_base;
      const raw = typeof setBase === 'string' && setBase && setBase !== settingsAt(base)?.upstream_base ? setBase : chore.slice('devteam-sync-'.length);
      r.tag = [raw, raw.replace(/^(v\d+)-(\d+)-(\d+)$/, '$1.$2.$3')].find((t) => releaseParts(t)) ?? null;
      if (!r.tag) warn(`pin: ${chore} names no release tag, so whether it carries the launcher is read from the PR's own copy`);
      r.launcher = (r.tag ? tagMarked(r.tag) === true : false) || headMarked;
    }
    const pinChanged = changed.some((f) => FILES.includes(f));
    const want = r.tag ?? '<tag>';
    const mustPin = `${want} carries the launcher (layout 2), so its sync must pin it: run devteam.mjs package pin ${want} in the sync's worktree, commit ${FILES.join(' and ')}, and ask again`;
    if (!pinChanged && !r.launcher) return r;
    const expected = settingsAt(sha)?.upstream_base;
    const fixes = `restore main's pair (git checkout ${main} -- ${FILES.join(' ')}, which needs no registry) or run devteam.mjs package pin ${typeof expected === 'string' && releaseParts(expected) ? expected : '<tag>'}, and ask again`;
    const pj = show(sha, FILES[0]), lk = show(sha, FILES[1]);
    if (pj === null || lk === null) { r.fails.push(pinChanged ? `deletes the pin pair (${FILES.filter((f, i) => [pj, lk][i] === null).join(', ')} missing at its head): ${fixes}` : mustPin); return r; }
    const name = ms?.package_name;
    if (typeof name !== 'string' || !name) { r.fails.push(`can't read package_name from main's settings (${main}), so its pin can't be checked`); return r; }
    let pin;
    try {
      const a = JSON.parse(pj), b = JSON.parse(lk);
      const e = b?.packages?.[`node_modules/${name}`];
      pin = { name, version: a?.dependencies?.[name], integrity: e?.integrity, resolved: e?.resolved, layout: a?.devteam?.layout };
      const pair = packagePinPair(pin);
      if (pair['package.json'] !== pj || pair['package-lock.json'] !== lk) throw new Error("its bytes are not packagePinPair's");
    } catch (e) { r.fails.push(pinChanged ? `its pin isn't a pin of ${name}, main's package_name (${e.message}): ${fixes}` : mustPin); return r; }
    // a launcher sync whose pair is main's already: checked only when it pins the tag
    if (r.launcher && r.tag && `v${pin.version}` !== r.tag) { r.fails.push(pinChanged ? `${r.tag} carries the launcher (layout 2), so its sync must pin it, not ${pin.version}: run devteam.mjs package pin ${r.tag} in the sync's worktree, and ask again` : mustPin); return r; }
    r.pin = pin;
    if (`v${pin.version}` !== expected) { r.fails.push(!pinChanged ? mustPin : `pins ${name}@${pin.version}, but upstream_base at its head is ${JSON.stringify(expected ?? null)}: the pin names the release its kit came from; ${fixes}`); return r; }
    // kit-install@2 (kit-1055): the pin's form is its resolved's (packagePinPair took one of the two). A
    // changed pin must be in main's package_source's form; an unchanged one (a launcher sync with main's
    // pair) is checked by its own. A GitHub-form pin names main's upstream_repo, or nothing is fetched.
    const gh = pin.resolved.startsWith('https://github.com/');
    const setting = packageSourceAt(main);
    if (pinChanged && !setting) { r.fails.push(`can't read package_source from main's settings (${main}), so its pin can't be checked`); return r; }
    const { set: sourceSet, value: source } = setting ?? {};
    if (pinChanged && sourceSet) {
      if (source !== 'github' && source !== 'npm') { r.fails.push(`main's package_source is ${JSON.stringify(source ?? null).slice(0, 80)}, not github or npm, so the changed pin ${name}@${pin.version} can't be checked: the owner sets it (governance-edit), then ask again`); return r; }
      if ((source === 'github') !== gh) { r.fails.push(`pins ${name}@${pin.version} from ${gh ? 'GitHub' : 'npm'}, but main's package_source is "${source}": a changed pin comes from main's package_source (kit-install@2); ${fixes}`); return r; }
    }
    const ghRepo = gh ? pin.resolved.split('/').slice(3, 5).join('/') : null;
    if (gh && ghRepo !== up) { r.fails.push(`its pin names the release of ${ghRepo}, not main's upstream_repo ${up ?? JSON.stringify(ms?.upstream_repo ?? null).slice(0, 80)}: ${fixes}`); return r; }
    // the pinned release's own tag: its marker makes the pin strict, whatever the PR is
    const pinTag = `v${pin.version}`;
    const pinMark = pinTag === r.tag ? tagMarks.get(pinTag) ?? null : tagMarked(pinTag);
    r.strict = pin.layout === 2 || r.launcher || pinMark === true;
    const what = `${name}@${pin.version}`;
    const skip = (cause, why) => {
      if (r.strict) r.fails.push(`can't verify the layout-2 pin ${what} (${cause}): ${why}; from layout 2 a pin merges only verified, so fix the cause and ask again`);
      else { r.skips.push({ cause, why }); r.install = 'after'; }
      return r;
    };
    const differs = (why) => { r.fails.push(`the pin ${what} differs from ${gh ? `its GitHub release (${pin.resolved})` : 'the registry'}: ${why}; it is never merged (a tampering signal): ${fixes}`); return r; };
    let view = null;
    try {
      let v, m;
      try {
        view = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-npm-view-'));
        fs.writeFileSync(path.join(view, 'package.json'), '{}\n');
        v = npmRun(['--version'], { cwd: view, timeout: 30000 });
      } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.syscall ? `can't make a folder under ${os.tmpdir()} (${e.code ?? e.message})` : e.message}`); return r; }
      if (v.error === 'ENOENT') return skip('no-npm', 'no npm on PATH');
      const nv = /^(\d+)\.(\d+)\.(\d+)/.exec(v.stdout.trim());
      if (v.status !== 0 || !nv) return skip('npm-failed', `npm --version failed (${v.error ?? `exit ${v.status}`})`);
      if (Number(nv[1]) < 9 || (Number(nv[1]) === 9 && Number(nv[2]) < 5)) return skip('old-npm', `npm ${nv[0]} is older than 9.5, which can't verify attestations`);
      // the GitHub form (kit-install@2): the release's pack, fetched once, stands where npm view's manifest
      // stands; its own package.json is read as npm installs it, and the same bytes go to the provenance
      if (gh) {
        let a;
        try { a = githubAsset(pin.resolved, 'pack'); } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.message}`); return r; }
        if (a.unpublished) return skip('unpublished', a.why);
        if (a.unreachable) return skip('unreachable', a.why);
        if (!a.ok) return differs(`the fetch was refused (${a.refused}): ${a.why}`);
        const packSha = `sha512-${crypto.createHash('sha512').update(a.bytes).digest('base64')}`;
        if (packSha !== pin.integrity) return differs(`its sha512 is ${packSha.slice(0, 30)}…, not the pin's ${pin.integrity.slice(0, 30)}…`);
        const pm = packManifest(a.bytes);
        if (!pm.ok) return differs(`it isn't a pack npm would install (${pm.refused}: ${pm.why})`);
        const man = pm.manifest;
        if (man.name !== name || man.version !== pin.version) return differs(`its package.json names ${String(man.name).slice(0, 80)}@${String(man.version).slice(0, 40)}`);
        // every kind packManifest reads (package pin's rule for the GitHub form)
        const deps = Object.keys(man.dependencies).filter((k) => man.dependencies[k] && (typeof man.dependencies[k] !== 'object' || Object.keys(man.dependencies[k]).length));
        if (deps.length) return differs(`the package has dependencies (${deps.join(', ')}), and the kit's has none`);
        const layout = man.layout;
        if (layout !== 1 && layout !== 2) return differs('its package.json has no devteam.layout of 1 or 2');
        const tagMark = r.launcher ? true : pinMark;
        if (tagMark !== null && (layout === 2) !== tagMark) return differs(`its package.json says layout ${layout}, but ${pinTag} ${tagMark ? 'carries' : 'lacks'} the launcher's marker`);
        let pair;
        try { pair = packagePinPair({ name, version: pin.version, integrity: packSha, resolved: pin.resolved, layout }); } catch (e) { return differs(`its package.json isn't a pin (${e.message})`); }
        if (pair['package.json'] !== pj || pair['package-lock.json'] !== lk) return differs(`the pair isn't the one its package.json makes (layout ${layout} there, ${pin.layout} in the pin)`);
        let pv;
        try { pv = packageProvenance({ name, version: pin.version, integrity: pin.integrity, resolved: pin.resolved, pack: a.bytes }); } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.message}`); return r; }
        if (pv.unpublished) return skip('unpublished', pv.why);
        if (pv.unreachable) return skip('unreachable', pv.why);
        if (!pv.ok) return differs(`its provenance is refused (${pv.refused}): ${pv.why}`);
        r.verified = true;
        r.install = r.strict ? 'before' : 'after';
        return r;
      }
      try { m = npmRun(['view', what, '--json'], { cwd: view }); } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.message}`); return r; }
      if (m.status !== 0 || m.error) {
        let code = /^npm (?:error|ERR!) code (\S+)/m.exec(m.stderr)?.[1] ?? null;
        if (!code) { try { code = JSON.parse(m.stdout)?.error?.code ?? null; } catch {} }
        if (m.error === 'ETIMEDOUT') code = 'ETIMEDOUT';
        if (typeof code === 'string' && NET.test(code)) return skip('unreachable', `the registry ${m.registry} can't be reached (${code})`);
        if (code === 'E404') return skip('unpublished', `${what} is not published on ${m.registry} (E404)`);
        return differs(`npm view ${what} failed (${code ?? m.error ?? `exit ${m.status}`}), an answer that is neither the manifest nor a network failure`);
      }
      // npm view of a version an existing package doesn't list answers nothing, exit 0: unpublished (task-1 T1-5)
      if (!m.stdout.trim()) return skip('unpublished', `${what} is not listed on ${m.registry} (npm view answered nothing)`);
      let man = null;
      try { man = JSON.parse(m.stdout); } catch {}
      if (!man || typeof man !== 'object' || Array.isArray(man)) return differs('its manifest is not one JSON object');
      if (man.name !== name || man.version !== pin.version) return differs(`its manifest names ${String(man.name).slice(0, 80)}@${String(man.version).slice(0, 40)}`);
      const deps = ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies'].filter((k) => man[k] && (typeof man[k] !== 'object' || Object.keys(man[k]).length));
      if (deps.length) return differs(`the package has dependencies (${deps.join(', ')}), and the kit's has none`);
      const layout = man.devteam?.layout;
      if (layout !== 1 && layout !== 2) return differs('its manifest has no devteam.layout of 1 or 2');
      const tagMark = r.launcher ? true : pinMark;
      if (tagMark !== null && (layout === 2) !== tagMark) return differs(`its manifest says layout ${layout}, but ${pinTag} ${tagMark ? 'carries' : 'lacks'} the launcher's marker`);
      if (man.dist?.integrity !== pin.integrity) return differs(`its integrity is ${String(man.dist?.integrity).slice(0, 30)}…, not the pin's ${pin.integrity.slice(0, 30)}…`);
      let pair;
      try { pair = packagePinPair({ name, version: pin.version, integrity: man.dist.integrity, resolved: pin.resolved, layout }); } catch (e) { return differs(`its manifest isn't a pin (${e.message})`); }
      if (pair['package.json'] !== pj || pair['package-lock.json'] !== lk) return differs(`the pair isn't the one its manifest makes (layout ${layout} there, ${pin.layout} in the pin)`);
    } finally { if (view) fs.rmSync(view, { recursive: true, force: true }); }
    let pv;
    try { pv = packageProvenance({ name, version: pin.version, integrity: pin.integrity }); } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.message}`); return r; }
    if (pv.unreachable) return skip('unreachable', pv.why);
    if (!pv.ok) return differs(`its provenance is refused (${pv.refused}): ${pv.why}`);
    // package_source unset (kit-1975): npm is the source only for a release GitHub has with this integrity
    if (pinChanged && !sourceSet) {
      const rp = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(up ?? '');
      if (!rp || /^\.+$/.test(rp[1]) || /^\.+$/.test(rp[2])) { r.fails.push(`can't check the pin ${what}: main's upstream_repo is ${JSON.stringify(ms?.upstream_repo ?? null).slice(0, 80)}, not <owner>/<repo>, so there is no GitHub release to hold npm's to: the owner sets upstream_repo, or package_source to npm (governance-edit), then ask again`); return r; }
      const url = `https://github.com/${up}/releases/download/${pinTag}/${name.replace(/^@/, '').replace('/', '-')}-${pin.version}.tgz`;
      let a;
      try { a = githubAsset(url, 'pack'); } catch (e) { r.fails.push(`can't check the pin ${what}: ${e.message}`); return r; }
      if (a.unpublished) return skip('unpublished', `main sets no package_source, so an npm pin is held to its GitHub release: ${a.why}`);
      if (a.unreachable) return skip('unreachable', `main sets no package_source, so an npm pin is held to its GitHub release: ${a.why}`);
      if (!a.ok) return differs(`the fetch of its GitHub release was refused (${a.refused}): ${a.why}`);
      const packSha = `sha512-${crypto.createHash('sha512').update(a.bytes).digest('base64')}`;
      if (packSha !== pin.integrity) return differs(`its GitHub release (${url}) is ${packSha.slice(0, 30)}…, not npm's ${pin.integrity.slice(0, 30)}…, so npm is not the source`);
    }
    r.verified = true;
    r.install = r.strict ? 'before' : 'after';
    return r;
  } catch (e) {
    // a setting or a call shaped as nothing above expects: a refusal line, never a throw out of merge
    Object.assign(r, { verified: false, install: null });
    r.fails.push(`can't check the pin and docs/devteam/.kit: ${String(e?.message ?? e).split('\n')[0].slice(0, 300)}`);
    return r;
  }
}
// package pin|install|status (kit-install@1).
export function cmdPackage() {
  const sub = positional[0];
  if (sub === 'pin') {
    if (positional.length !== 2) die('usage: package pin <tag>');
    // the pair goes into the kit folder of the home checkout it runs in (a sync worktree's own), never
    // into another repo the command happens to run from
    if (!cwdIsHome || !projectInRepo) die('package pin runs in one of home\'s checkouts (its main checkout or a worktree of it): cd there');
    const r = packagePin(devteamDir, positional[1]);
    if (r.exit) { process.stderr.write(`devteam: ${r.line}\n`); process.exit(r.exit); }
    return out(r.line);
  }
  if (sub === 'install') {
    if (positional.length !== 1) die('usage: package install [--version v --into <dir> [--source github|npm]]');
    const version = flagStr('version') ?? null, into = flagStr('into') ?? null;
    if ((version === null) !== (into === null) || flags.version === true || flags.into === true) die('package install: --version v and --into <dir> go together (the box\'s case); with neither it installs main\'s pin');
    // --source picks --into's source (kit-install@2): github or npm only, never a fallback between them;
    // without it, main's package_source, or its default (kit-1975). Main's pin names its own source, so it
    // takes none
    if (flags.source !== undefined && into === null) die('package install: --source goes with --version v --into <dir>; main\'s pin names its own source');
    const source = flags.source === undefined ? null : flags.source;
    if (source !== null && source !== 'github' && source !== 'npm') die(`package install: --source ${JSON.stringify(String(source).slice(0, 40))} is not github or npm`);
    if (into === null && (!commonDir || !projectInRepo)) die('package install installs main\'s pin in a project: run it in one of home\'s checkouts, or give --version v --into <dir>');
    const r = packageInstall({ version, into, source });
    if (r.exit) { process.stderr.write(`devteam: ${r.line}\n`); process.exit(r.exit); }
    return out(r.line);
  }
  if (sub === 'status') {
    if (positional.length !== 1) die('usage: package status [--json]');
    if (!commonDir || !projectInRepo) die('package status runs in a project: run it in one of home\'s checkouts');
    const st = packageStatus();
    if (flags.json) return json(st);
    const from = (x) => (x?.source === 'github' ? `GitHub's release of ${x.repo}` : x?.source === 'npm' ? 'npm' : 'an unknown source');
    const tree = (label, t) => [`${label} (${t.path}): current ${t.current ?? 'none'}`, ...t.installs.map((i) => `  ${i.folder}: ${i.verified ? `verified ${i.record.at}, from ${from(i.source)}` : 'unverified'}`)];
    return out([`registry: ${st.registry}`, `pin: ${st.pin ? `${st.pin.name}@${st.pin.version} (layout ${st.pin.layout}, ${String(st.pin.integrity).slice(0, 19)}…), from ${from(st.pin_source)}` : 'none on main'}`, ...tree('.kit', st.kit), ...tree('hub', st.hub)].join('\n'));
  }
  die('usage: package pin <tag> | package install [--version v] [--into <dir>] | package status [--json]');
}

