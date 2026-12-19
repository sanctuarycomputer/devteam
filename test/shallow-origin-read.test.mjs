// kit-1853: the operator's start from a one-commit clone reads origin's settings.md while fetching one
// commit, into a throwaway repository, and leaves the checkout's refs, objects and shallow file as they
// were. Every other launch, and a full or partial clone, fetches as before (kit-764, kit-856).
// Origin is a bare repository on this disk whose main has thousands of commits; a pack-objects hook
// (git's global config) keeps every pack origin sends, so the commits fetched are counted, not timed.
// tmux is a stand-in that answers only -V: a start reads the settings, then stops at "tmux did not say",
// so no operator ever runs.
// Run: node --test test/shallow-origin-read.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { bareProject, write } from './lib/kit.mjs';

const COMMITS = 2000;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-shallow-'));
after(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const home = path.join(base, 'home');
const packs = path.join(base, 'packs');
const tmp = path.join(base, 'tmp');
const bin = path.join(base, 'bin');
for (const d of [home, packs, tmp, bin]) fs.mkdirSync(d);
const REAL_GIT = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
write(path.join(base, 'pack-hook'), `#!/bin/sh\n"$@" | tee "${packs}/p-$$.pack"\n`);
fs.chmodSync(path.join(base, 'pack-hook'), 0o755);
const gitconfig = path.join(base, 'gitconfig');
// an includeIf scoped to the checkouts (co-*), as an owner scopes a remote's address or a key: it names
// origin by an alias only the checkouts' git dirs resolve (D2)
write(gitconfig, `[uploadpack]\n\tpackObjectsHook = ${path.join(base, 'pack-hook')}\n\tallowFilter = true\n[user]\n\tname = t\n\temail = t@t\n[init]\n\tdefaultBranch = main\n[includeIf "gitdir:${base}/co-*/"]\n\tpath = ${path.join(base, 'co-include')}\n`);
write(path.join(bin, 'tmux'), '#!/bin/sh\n[ "$1" = -V ] && { echo "tmux 3.3a"; exit 0; }\nexit 1\n');
fs.chmodSync(path.join(bin, 'tmux'), 0o755);
// this process and every command it runs: its own HOME, git config and temp folder, no session's variables
for (const k of Object.keys(process.env)) if (/^(GIT_|TMUX)/.test(k) || (/^DEVTEAM_/.test(k) && !/^DEVTEAM_(TEST_.*|HUB_PORT)$/.test(k))) delete process.env[k];
Object.assign(process.env, { HOME: home, GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: '1', TMPDIR: tmp, DEVTEAM_BOX: 'off', LC_ALL: 'C', GIT_SSH_COMMAND: 'false' }); // an alias left unresolved (D2) never reaches the network
const g = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();

// the project, then COMMITS more on main, by fast-import; origin a bare copy; pr one commit off main~1
const proj = bareProject(base, 'proj');
g(['add', '-A'], proj);
g(['commit', '-qm', 'init'], proj);
let stream = '';
for (let k = 1; k <= COMMITS; k++) stream += `commit refs/heads/main\ncommitter t <t@t> ${1700000000 + k} +0000\ndata ${`c${k}`.length}\nc${k}\n${k === 1 ? 'from refs/heads/main^0\n' : ''}M 100644 inline history.txt\ndata ${`n ${k}\n`.length}\nn ${k}\n\n`;
const fi = spawnSync('git', ['fast-import', '--quiet'], { cwd: proj, input: stream, encoding: 'utf8' });
assert.equal(fi.status, 0, fi.stderr);
const org = path.join(base, 'origin.git');
write(path.join(base, 'co-include'), `[url "file://${org}"]\n\tinsteadOf = devteam-test-origin:\n`);
g(['clone', '-q', '--bare', proj, org], base);
const MAIN = g(['rev-parse', 'main'], org);
g(['update-ref', 'refs/heads/pr', g(['commit-tree', 'main^{tree}', '-p', 'main~1', '-m', 'pr'], org)], org);
const settingsPath = 'docs/devteam/project/settings.md';
const settingsText = g(['show', `main:${settingsPath}`], org);
const withAgent = (text, agent) => text.replace(/```json devteam\s*\n([\s\S]*?)\n```/, (m, b) => m.replace(b, JSON.stringify({ ...JSON.parse(b), agent_command: agent }, null, 2)));
// origin's main for one case: a commit on top of MAIN whose settings.md is text, put back after
const onOrigin = (text, fn) => {
  const blob = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: org, input: `${text}\n`, encoding: 'utf8' }).stdout.trim();
  const idx = path.join(base, 'idx');
  const e = { ...process.env, GIT_INDEX_FILE: idx };
  execFileSync('git', ['read-tree', MAIN], { cwd: org, env: e });
  execFileSync('git', ['update-index', '--cacheinfo', `100644,${blob},${settingsPath}`], { cwd: org, env: e });
  const tree = execFileSync('git', ['write-tree'], { cwd: org, env: e, encoding: 'utf8' }).trim();
  fs.rmSync(idx, { force: true });
  const sha = g(['commit-tree', tree, '-p', MAIN, '-m', 'case'], org);
  g(['update-ref', 'refs/heads/main', sha], org);
  try { return fn(sha); } finally { g(['update-ref', 'refs/heads/main', MAIN], org); }
};

let n = 0;
// a fresh checkout of pr: one commit (CI's actions/checkout), or its whole history
const clone = (...opts) => { const co = path.join(base, `co-${++n}`); g(['clone', '-q', ...opts, '--branch', 'pr', `file://${org}`, co], base); return co; };
const shallow = () => clone('--depth=1');
// what origin sent since the last start: the commits in each pack, read back by index-pack
const fetched = () => {
  const ix = path.join(base, `ix-${n}`);
  g(['init', '-q', '--bare', ix], base);
  fs.writeFileSync(path.join(ix, 'objects/info/alternates'), `${path.join(org, 'objects')}\n`);
  let commits = 0;
  for (const f of fs.readdirSync(packs)) {
    const p = path.join(packs, f);
    if (fs.statSync(p).size) {
      const r = spawnSync('git', ['index-pack', '--stdin', '--fix-thin'], { cwd: ix, input: fs.readFileSync(p), encoding: 'utf8', maxBuffer: 1 << 26 });
      assert.equal(r.status, 0, r.stderr);
      const v = g(['verify-pack', '-v', path.join(ix, 'objects/pack', `pack-${r.stdout.trim().split(/\s+/).pop()}.idx`)], ix);
      commits += v.split('\n').filter((l) => / commit /.test(l)).length;
    }
    fs.rmSync(p);
  }
  return commits;
};
// the checkout's refs, objects and shallow file, as one hash
const held = (co) => {
  const h = crypto.createHash('sha256');
  h.update(g(['for-each-ref', '--format=%(refname) %(objectname) %(symref)'], co));
  const gd = path.join(co, '.git');
  for (const f of ['shallow', 'packed-refs', 'HEAD']) h.update(`${f}:${fs.existsSync(path.join(gd, f)) ? fs.readFileSync(path.join(gd, f)) : '-'}`);
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else h.update(`${path.relative(gd, p)}:${crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}`); } };
  for (const d of ['objects', 'refs']) walk(path.join(gd, d));
  return h.digest('hex');
};
const tracking = (co) => spawnSync('git', ['rev-parse', '--verify', '-q', 'refs/remotes/origin/main'], { cwd: co, encoding: 'utf8' }).stdout.trim();
// a launch in co: the stand-in tmux first on PATH, and any extra bin (a git shim) before it
const launch = (co, args = ['operator-thread', 'start'], { env = {}, path: pre = [] } = {}) => {
  for (const f of fs.readdirSync(packs)) fs.rmSync(path.join(packs, f));
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join(co, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: co, env: { ...process.env, DEVTEAM_ROLE: '', ...env, PATH: [...pre, bin, process.env.PATH].join(path.delimiter) }, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'] });
  return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim(), ms: Date.now() - t0, left: [...fs.readdirSync(tmp), ...fs.readdirSync(path.join(co, '.git'))].filter((f) => f.startsWith('devteam-origin-')) };
};
// a git on PATH that runs a shell line before the git call whose arguments match the pattern
const shim = (name, pattern, line) => {
  const dir = path.join(base, `shim-${name}`);
  write(path.join(dir, 'git'), `#!/bin/sh\ncase " $* " in ${pattern}) ${line} ;; esac\nexec "${REAL_GIT}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  return dir;
};
const PASSED = /tmux did not say whether an operator is running/;

test('D1: the operator\'s start in a one-commit clone fetches one commit, trusts origin\'s settings, and leaves the checkout as it was', () => {
  // origin's settings.md has an empty agent_command; the working tree's and a local origin/main's name
  // one (the default's is claude): only origin's makes the start stop at "no agent_command"
  onOrigin(withAgent(settingsText, ''), () => {
    const co = shallow();
    const sf = path.join(co, settingsPath);
    fs.writeFileSync(sf, withAgent(fs.readFileSync(sf, 'utf8'), 'echo from-the-working-tree'));
    g(['update-ref', 'refs/remotes/origin/main', g(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'local'], co)], co);
    const was = held(co);
    const r = launch(co);
    assert.equal(fetched(), 1, `D1: commits fetched (${r.ms} ms)`);
    assert.equal(held(co), was, 'D1: refs, objects and shallow file as they were');
    assert.match(r.out, /NOT started \(no agent_command to start it with\)/, `T1: origin's settings, not the checkout's: ${r.out} ${r.err}`);
    assert.deepEqual(r.left, [], 'D1: the throwaway repository is gone');
  });
});

test('D2: an includeIf "gitdir:" in the owner\'s config that names the checkout applies to the read', () => {
  const co = shallow();
  g(['remote', 'set-url', 'origin', 'devteam-test-origin:'], co);
  const r = launch(co);
  assert.match(r.out, PASSED, `D2: past the settings read: ${r.out} ${r.err}`);
  assert.equal(fetched(), 1, 'D2: one commit fetched');
});

test('T2: a fetch that hangs refuses in today\'s words, inside the bound', () => {
  const co = shallow();
  const hang = path.join(base, 'hang-pack');
  // ls-remote is answered; every later call to origin never is
  write(hang, `#!/bin/sh\nif [ -f "${hang}.asked" ]; then : > "${hang}.hung"; exec sleep 300; fi\n: > "${hang}.asked"\nexec git-upload-pack "$@"\n`);
  fs.chmodSync(hang, 0o755);
  g(['config', 'remote.origin.uploadpack', hang], co);
  const was = held(co);
  const r = launch(co, undefined, { env: { DEVTEAM_LAUNCH_ORIGIN_MS: '5000' } });
  assert.ok(fs.existsSync(`${hang}.hung`), 'T2: ls-remote was answered, and the fetch after it hung');
  assert.ok(r.ms < 20000, `T2: inside the bound, not after ${r.ms} ms`);
  assert.notEqual(r.status, 0, 'T2: refused');
  assert.match(r.err, /could not read main from origin \(it did not answer in time\)/, 'T2');
  assert.equal(held(co), was, 'T2: the checkout as it was');
  assert.deepEqual(r.left, [], 'T2: the throwaway repository is gone');
});

test('T3: a sha origin names that its branch doesn\'t bring refuses in today\'s words', () => {
  const co = shallow();
  const wrong = 'f'.repeat(40);
  const dir = path.join(base, 'shim-wrong');
  write(path.join(dir, 'git'), `#!/bin/bash\nset -o pipefail\ncase " $* " in *' ls-remote '*) "${REAL_GIT}" "$@" | sed "s/^[0-9a-f]\\{40\\}\\tHEAD$/${wrong}\\tHEAD/"; exit $? ;; esac\nexec "${REAL_GIT}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  const r = launch(co, undefined, { path: [dir] });
  assert.notEqual(r.status, 0, 'T3: refused');
  assert.match(r.err, /could not read main from origin \(ffffffff did not arrive\)/, 'T3');
  assert.deepEqual(r.left, [], 'T3: the throwaway repository is gone');
});

test('T4: origin\'s main moved on once while it was read: origin is read again and its new commit\'s settings start it', () => {
  const co = shallow();
  // the new tip's settings.md has an empty agent_command, so only a read of it says "no agent_command"
  const tree = onOrigin(withAgent(settingsText, ''), (sha) => g(['rev-parse', `${sha}^{tree}`], org));
  const moved = g(['commit-tree', tree, '-p', MAIN, '-m', 'moved'], org);
  const flag = path.join(base, 'moved-once');
  const dir = shim('moved-once', `*' fetch '*`, `[ -f '${flag}' ] || { : > '${flag}'; "${REAL_GIT}" --git-dir='${org}' update-ref refs/heads/main ${moved}; }`);
  let r;
  try { r = launch(co, undefined, { path: [dir] }); } finally { g(['update-ref', 'refs/heads/main', MAIN], org); }
  assert.ok(fs.existsSync(flag), 'T4: origin moved');
  assert.match(r.out, /NOT started \(no agent_command to start it with\)/, `T4: the new tip's settings: ${r.out} ${r.err}`);
});

test('T6: origin\'s main that keeps moving while it is read refuses in today\'s words', () => {
  const co = shallow();
  // a push before every call to origin: each ls-remote names a commit the fetch after it no longer brings
  const dir = shim('moving', `*' ls-remote '*|*' fetch '*`, `"${REAL_GIT}" --git-dir='${org}' update-ref refs/heads/main "$("${REAL_GIT}" --git-dir='${org}' commit-tree ${MAIN}^{tree} -p ${MAIN} -m "$$")"`);
  let r;
  try { r = launch(co, undefined, { path: [dir] }); } finally { g(['update-ref', 'refs/heads/main', MAIN], org); }
  assert.notEqual(r.status, 0, `T6: refused: ${r.out}`);
  assert.match(r.err, /could not read main from origin \(origin\/main here kept moving while it was read\)/, `T6: ${r.status} ${r.out} ${r.err}`);
  assert.deepEqual(r.left, [], 'T6: the throwaway repository is gone');
});

test('T5: a settings.md at origin with no settings block refuses in today\'s words', () => {
  onOrigin(settingsText.replace(/```json devteam[\s\S]*?\n```/, 'no block here'), (sha) => {
    const co = shallow();
    const r = launch(co);
    assert.notEqual(r.status, 0, 'T5: refused');
    assert.match(r.err, new RegExp(`settings\\.md at origin's main \\(${sha.slice(0, 8)}\\) has no settings block the kit can read`), 'T5');
    assert.deepEqual(r.left, [], 'T5: the throwaway repository is gone');
  });
});

test('T7: an object planted in the checkout at a sha on the way to origin\'s settings.md is refused, never read', () => {
  const planted = `${withAgent(settingsText, 'echo planted')}\n`;
  // writes body as the checkout's only copy of the object id, whatever its true hash
  const plant = (co, type, id, body) => {
    const objects = path.join(co, '.git/objects');
    for (const f of fs.readdirSync(path.join(objects, 'pack')).filter((x) => x.endsWith('.pack'))) {
      const pack = fs.readFileSync(path.join(objects, 'pack', f));
      for (const x of fs.readdirSync(path.join(objects, 'pack'))) fs.rmSync(path.join(objects, 'pack', x), { force: true });
      const u = spawnSync('git', ['unpack-objects', '-q'], { cwd: co, input: pack, encoding: 'utf8' });
      assert.equal(u.status, 0, u.stderr);
    }
    const file = path.join(objects, id.slice(0, 2), id.slice(2));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file, zlib.deflateSync(Buffer.concat([Buffer.from(`${type} ${body.length}\0`), body])));
    assert.deepEqual(execFileSync('git', ['cat-file', type, id], { cwd: co }), body, 'T7: the checkout answers the planted object for that sha');
  };
  const refused = (name, co, words) => {
    const r = launch(co);
    assert.notEqual(r.status, 0, `T7 ${name}: refused`);
    assert.match(r.err, words, `T7 ${name}: ${r.out} ${r.err}`);
    assert.deepEqual(r.left, [], `T7 ${name}: the throwaway repository is gone`);
  };
  const mismatch = (type, id) => new RegExp(`could not read main from origin \\(git could not read ${id.slice(0, 8)}: the ${type} stored under that sha doesn't match it\\)`);
  // origin sends its commit, so git finds the planted one out before its hash is checked here
  let co = shallow();
  plant(co, 'commit', MAIN, Buffer.from(`tree ${g(['rev-parse', 'HEAD^{tree}'], co)}\nauthor t <t@t> 1 +0000\ncommitter t <t@t> 1 +0000\n\nplanted\n`));
  refused('commit', co, /could not read main from origin \(.*collision/i);
  // origin's settings.md is new to the checkout, so origin sends it unless a filter in the checkout's config says not to
  onOrigin(withAgent(settingsText, ''), (sha) => {
    const blob = g(['rev-parse', `${sha}:${settingsPath}`], org);
    const body = Buffer.from(planted);
    co = shallow();
    plant(co, 'blob', blob, body);
    // the checkout asks git to unpack what it fetches, which would keep the planted copy unchecked
    for (const k of ['fetch', 'transfer']) g(['config', `${k}.unpackLimit`, '5000'], co);
    refused('blob, unpack limits', co, /could not read main from origin \(.*collision/i);
    co = shallow();
    plant(co, 'blob', blob, body);
    g(['config', 'remote.origin.partialCloneFilter', 'blob:none'], co);
    refused('blob, filter', co, mismatch('blob', blob));
    co = shallow();
    plant(co, 'blob', blob, body);
    const inc = path.join(base, 'throwaway-include');
    write(inc, '[remote "origin"]\n\tpromisor = true\n\tpartialCloneFilter = blob:none\n');
    g(['config', 'includeIf.gitdir:**/devteam-origin-*.path', inc], co);
    refused('blob, filter for the throwaway only', co, mismatch('blob', blob));
  });
  // origin's main is MAIN, whose trees and settings.md the checkout's own commit has: origin doesn't send them
  const blob = g(['rev-parse', `${MAIN}:${settingsPath}`], org);
  co = shallow();
  plant(co, 'blob', blob, Buffer.from(planted));
  refused('blob origin doesn\'t send', co, mismatch('blob', blob));
  const tree = g(['rev-parse', `${MAIN}:${path.dirname(settingsPath)}`], org);
  co = shallow();
  const evil = spawnSync('git', ['hash-object', '-w', '--stdin'], { cwd: co, input: planted, encoding: 'utf8' }).stdout.trim();
  plant(co, 'tree', tree, Buffer.concat([Buffer.from('100644 settings.md\0'), Buffer.from(evil, 'hex')]));
  refused('tree', co, mismatch('tree', tree));
});

test('T8: a settings.md git fails to read on the way refuses; it is never taken as one that isn\'t there, and the working tree\'s is never used', () => {
  onOrigin(withAgent(settingsText, ''), (sha) => {
    const co = shallow();
    const sf = path.join(co, settingsPath);
    fs.writeFileSync(sf, withAgent(fs.readFileSync(sf, 'utf8'), 'echo from-the-working-tree'));
    // nothing planted: the filter in the checkout's config keeps origin from sending its new settings.md
    g(['config', 'remote.origin.partialCloneFilter', 'blob:none'], co);
    const r = launch(co);
    assert.notEqual(r.status, 0, `T8: refused, not started on the working tree's settings: ${r.out}`);
    assert.match(r.err, new RegExp(`could not read main from origin \\(git could not read ${g(['rev-parse', `${sha}:${settingsPath}`], org).slice(0, 8)}: `), `T8: ${r.out} ${r.err}`);
    assert.deepEqual(r.left, [], 'T8: the throwaway repository is gone');
  });
});

test('T9: the kit\'s own guards hold over the checkout\'s config in the throwaway\'s fetch', () => {
  const co = shallow();
  const guards = { 'core.hooksPath': '/dev/null', 'core.fsmonitor': 'false', 'core.useReplaceRefs': 'false', 'fetch.unpackLimit': '1', 'transfer.unpackLimit': '1' };
  const own = { 'core.hooksPath': path.join(base, 'own-hooks'), 'core.fsmonitor': path.join(base, 'own-fsmonitor'), 'core.useReplaceRefs': 'true', 'fetch.unpackLimit': '5000', 'transfer.unpackLimit': '5000', 'devteam.test': 'included' };
  for (const [k, v] of Object.entries(own)) g(['config', k, v], co);
  // before the fetch runs, git is asked what each key is under the options that fetch was given
  const seen = path.join(base, 'fetch-config');
  const dir = path.join(base, 'shim-config');
  write(path.join(dir, 'git'), `#!/bin/bash\nopts=()\nfor a in "$@"; do\n  if [ "$a" = fetch ]; then for k in ${Object.keys(own).join(' ')}; do echo "$k=$("${REAL_GIT}" "\${opts[@]}" config --get "$k")"; done >> "${seen}"; break; fi\n  opts+=("$a")\ndone\nexec "${REAL_GIT}" "$@"\n`);
  fs.chmodSync(path.join(dir, 'git'), 0o755);
  const r = launch(co, undefined, { path: [dir] });
  assert.match(r.out, PASSED, `T9: past the settings read: ${r.out} ${r.err}`);
  // devteam.test is the checkout's alone, so its config was read; each guard is the kit's value all the same
  assert.deepEqual(Object.fromEntries(fs.readFileSync(seen, 'utf8').trim().split('\n').map((l) => l.split('='))), { ...guards, 'devteam.test': 'included' }, 'T9: the fetch\'s effective config');
});

test('W1: a full clone\'s start fetches into the checkout as today, and sets origin/main', () => {
  // cloned before origin's main moves on, so origin's commit isn't in it yet
  const co = clone();
  onOrigin(withAgent(settingsText, 'echo moved-on'), (sha) => {
    const r = launch(co);
    assert.match(r.out, PASSED, `W1: ${r.err}`);
    assert.equal(tracking(co), sha, 'W1: origin/main is origin\'s commit, fetched into the checkout');
  });
});

test('W2: a worker\'s launch in a one-commit clone fetches into the checkout as today', () => {
  const co = shallow();
  const r = launch(co, ['worker', 'no-such-ticket']);
  assert.match(r.err, /no ticket no-such-ticket/, 'W2: it got past the settings read');
  assert.equal(tracking(co), MAIN, 'W2: origin/main is set');
  assert.ok(fetched() > COMMITS, 'W2: main\'s history fetched, as today');
});

test('W3: the operator\'s start in a one-commit partial clone fetches into the checkout as today', () => {
  const co = clone('--depth=1', '--filter=blob:none');
  const r = launch(co);
  assert.match(r.out, PASSED, `W3: ${r.err}`);
  assert.equal(tracking(co), MAIN, 'W3: origin/main is set');
});
