// S7 of the overlay's package-release area (split from split-release.test.mjs, kit-1203): with the whole
// overlay at this checkout's HEAD, the conflict check is clean for this area, and each of its patches
// applies. The area-alone split that the drift skips read, and the whole-overlay split, run once at module
// level, and S7 asserts that report (d-20261204-093757750). Drift skips as in split-release.test.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { judgeTest } from './split/parity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const splitSrc = path.join(root, 'test', 'split');
const tool = path.join(splitSrc, 'split.mjs');
const AREA = 'package-release';
const AB = path.join(root, 'test', 'fixtures', 'alpha-build');
const KNOWN = ['html', 'js', 'css', 'txt', 'json', 'svg', 'png', 'ico', 'webp', 'woff2'];
const BIN = { devteam: 'docs/devteam/scripts/cli.mjs' };
// CI set: npm skips its update check (a registry fetch per call) off CI too (plan-1 F2)
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|npm_config_)/i.test(k))), CI: 'true' };
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 180_000, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-release-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };
const PATCHES = { 'package-json.patch': 'package.json', 'release-yml.patch': '.github/workflows/release.yml', 'box-deploy-yml.patch': '.github/workflows/box-deploy.yml' };
// package-check.mjs is a file under test/, so the parity run judges it as a differing test: the area
// writes it whole (files/), and the ledger entry accepts it (test/split/ledger/tests/README.md)
const CHECK = 'test/release/package-check.mjs';
const CHECK_COPY = path.join(splitSrc, 'overlay', AREA, 'files', CHECK);
const ENTRY = path.join(splitSrc, 'ledger', 'tests', 'release', 'package-check.mjs.json');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// a split dir: every manifest*.json and the named areas
function splitDir(name, areas) {
  const d = path.join(scratch(name), 'split');
  fs.mkdirSync(path.join(d, 'overlay'), { recursive: true });
  // everything the split source holds but its overlay (the manifests, and lib/ that an area's rules.mjs
  // imports, as gateway's does: final-1 F1), then only the named areas
  for (const e of fs.readdirSync(splitSrc).filter((f) => f !== 'overlay')) fs.cpSync(path.join(splitSrc, e), path.join(d, e), { recursive: true });
  for (const a of areas) if (fs.existsSync(path.join(splitSrc, 'overlay', a))) fs.cpSync(path.join(splitSrc, 'overlay', a), path.join(d, 'overlay', a), { recursive: true });
  return d;
}
// split this checkout at sha into out, with --json; { r, j, out, read, has }
function split(dir, sha, out) {
  const r = run(process.execPath, [tool, '--repo', root, '--split-dir', dir, '--at', sha, '--out', out, '--json'], { cwd: os.tmpdir() });
  let j = {};
  try { j = JSON.parse(r.stdout); } catch { /* the assertions name it */ }
  return { r, j, out, read: (f) => fs.readFileSync(path.join(out, f), 'utf8'), has: (f) => fs.existsSync(path.join(out, f)) };
}
const mine = (j, key) => (j.overlay?.[key] ?? []).filter((x) => x.area === AREA);
const items = (list) => list.map((x) => `${x.kind} ${x.name}`);

// ---- the kit's own HEAD, with this area alone ----
const sha = run('git', ['-C', root, 'rev-parse', 'HEAD']).stdout.trim();
const show = (f) => run('git', ['-C', root, 'show', `${sha}:${f}`]).stdout;
const head = split(splitDir('area', [AREA]), sha, path.join(tmp, 'head'));
// HEAD drifted from the manifest (split-tool's H tests' kinds): the split writes nothing, and every test
// skips naming it. Any other refusal or crash runs the tests, which fail on it.
const DRIFT = [/^split: manifest[\w-]*\.json: manifest: module .+ (?:is not in the source|starts at line \d+, not after .+|must start at line 1)$/,
  /^split: manifest[\w-]*\.json: module .+ is \d+ lines, over the cap of \d+$/, /^split: manifest[\w-]*\.json: the declaration at line \d+ .* binds names the split can't read whole/,
  /^split: nothing written$/];
const splitLines = head.r.stderr.trim().split('\n').filter(Boolean);
const SPLIT_SKIP = head.r.status === 1 && splitLines.length > 0 && splitLines.every((l) => DRIFT.some((re) => re.test(l))) ? `HEAD's split stopped on manifest drift: ${splitLines.slice(0, 3).join('; ')}` : false;
// A release file drifted at HEAD: its patch is stale with "no longer applies" and HEAD's file is not the
// blob the patch was made from (the patch's full index line). A patch that fails on the very file it was
// made from is broken, not drifted, and is judged.
function driftSkip(patch) {
  if (SPLIT_SKIP) return SPLIT_SKIP;
  const p = path.join(splitSrc, 'overlay', AREA, 'patches', patch);
  const madeFrom = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').match(/^index ([0-9a-f]{40})\.\./m)?.[1] : undefined;
  const now = run('git', ['-C', root, 'rev-parse', `${sha}:${PATCHES[patch]}`]).stdout.trim();
  const s = mine(head.j, 'stale').find((x) => x.kind === 'patch' && x.name === patch);
  return s && /^no longer applies/.test(s.why) && madeFrom && madeFrom !== now ? `${PATCHES[patch]} drifted at HEAD (${now.slice(0, 8)}, the patch was made from ${madeFrom.slice(0, 8)}); the parity run reports it: ${s.why}` : false;
}
// package-check.mjs drifted at HEAD: its text is not the one the ledger entry was written against
function checkSkip() {
  if (SPLIT_SKIP) return SPLIT_SKIP;
  let entry = null;
  try { entry = JSON.parse(fs.readFileSync(ENTRY, 'utf8')); } catch { return false; }
  const now = sha256(show(CHECK));
  return typeof entry?.source_sha256 === 'string' && entry.source_sha256 !== now ? `${CHECK} changed at HEAD (sha256 ${now.slice(0, 12)}, the area's copy and its ledger entry were written against ${entry.source_sha256.slice(0, 12)}); remake the copy and the entry; the parity run reports the void entry` : false;
}
// the area's whole copy of package-check.mjs written at HEAD
function checkWritten() {
  assert.equal(head.r.status, 0, head.r.stderr);
  assert.ok(items(mine(head.j, 'applied')).includes(`file ${CHECK}`), `the area writes ${CHECK}: ${items(mine(head.j, 'applied')).join('; ')}`);
  assert.equal(head.read(CHECK), fs.readFileSync(CHECK_COPY, 'utf8'), `the tree's ${CHECK} is the area's copy`);
}
// the patch applied at HEAD
function applied(patch) {
  assert.equal(head.r.status, 0, head.r.stderr);
  const s = mine(head.j, 'stale').find((x) => x.name === patch);
  assert.equal(s, undefined, `${patch} applies: ${s?.why}`);
  assert.ok(items(mine(head.j, 'applied')).includes(`patch ${patch}`), `${patch} is applied: ${items(mine(head.j, 'applied')).join('; ')}`);
}

// ---- the whole overlay at HEAD, once, here: S7 asserts its report (kit-1203, d-20261204-093757750) ----
const ALL = fs.readdirSync(path.join(splitSrc, 'overlay'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
// a split tree (kit-1775's test): HEAD is already split, so there is no overlay to apply or check
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })() ? "the split tool's own test: it judges the split's report, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split" : false;
const whole = SPLIT_SKIP || SPLIT_TREE ? null : split(splitDir('all', ALL), sha, path.join(tmp, 'all'));

test('S7 with the whole overlay at HEAD, the conflict check is clean for this area, and each of its patches applies', { skip: SPLIT_TREE || SPLIT_SKIP }, () => {
  const all = ALL;
  assert.ok(all.includes(AREA), 'S7 the area is in the overlay');
  const t = whole;
  assert.equal(t.r.status, 0, t.r.stderr);
  const conflicts = (t.j.overlay?.conflicts ?? []).filter((c) => c.areas.includes(AREA));
  assert.deepEqual(conflicts, [], 'S7 no conflict names this area');
  const drifted = Object.keys(PATCHES).filter((p) => driftSkip(p));
  for (const p of Object.keys(PATCHES)) {
    if (drifted.includes(p)) continue;
    assert.ok(items(mine(t.j, 'applied')).includes(`patch ${p}`), `S7 ${p} is applied with every area: ${JSON.stringify(mine(t.j, 'stale'))}`);
  }
  assert.ok(items(mine(t.j, 'applied')).includes(`file ${CHECK}`), `S7 ${CHECK} is written with every area: ${JSON.stringify(mine(t.j, 'stale'))}`);
  assert.deepEqual(mine(t.j, 'stale').filter((s) => !drifted.includes(s.name)), [], 'S7 nothing of the area is stale');
});
