// --verify of the gateway's tree (split from split-gateway.test.mjs, kit-1203): G1e and G1f read one --verify
// of the tree with the gateway's split dir, and G7a and G7b one verify through verifyWith((m) => m), the
// copy-and-rewrite path that is the positive control for G7c and G7d (split-gateway.templates.test.mjs, .templates-d).
// The tree is built at this checkout's HEAD as split-gateway.test.mjs builds it (the same setup, copied).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tool = path.join(root, 'test', 'split', 'split.mjs');
const splitDir = path.join(root, 'test', 'split');
// NODE_TEST_CONTEXT too: a test run this one starts would otherwise report to this runner, not print
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|NODE_TEST_CONTEXT$)/.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 240e3, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-gateway-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const lines = (t) => t.split('\n').length - (t.endsWith('\n') ? 1 : 0);
// a split tree (kit-1775's test): HEAD is already split, so the split tool has nothing to split or verify there
const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })() ? "the split tool's own test: it judges the split's report, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split" : false;

// The split dir: the manifests and the tool as this checkout has them, with the overlay areas this file
// judges kept by name: the gateway's, and the tests' (kit-893), which takes over rewireGatewayReads.
// Another area (kit-898's deleted pages, say) can't change what this file judges; the parity run
// (kit-895) judges the areas together.
const KEEP = new Set(['gateway', 'tests']);
const gwSplit = path.join(tmp, 'split');
fs.cpSync(splitDir, gwSplit, { recursive: true });
for (const a of fs.existsSync(path.join(gwSplit, 'overlay')) ? fs.readdirSync(path.join(gwSplit, 'overlay')) : []) if (!KEEP.has(a)) fs.rmSync(path.join(gwSplit, 'overlay', a), { recursive: true, force: true });
const tree = path.join(tmp, 'tree');
const made = run(process.execPath, [tool, '--at', 'HEAD', '--repo', root, '--split-dir', gwSplit, '--out', tree, '--json'], { cwd: tmp });
let report = {};
try { report = JSON.parse(made.stdout); } catch { /* the first test names it */ }
const inTree = (f) => path.join(tree, f);
const read = (f) => (fs.existsSync(inTree(f)) ? fs.readFileSync(inTree(f), 'utf8') : null);
const source = fs.readFileSync(path.join(root, 'cloud', 'gateway.mjs'), 'utf8');
const gwItems = (report.overlay?.applied ?? []).filter((a) => a.area === 'gateway').map((a) => `${a.kind} ${a.name}`);
// a scratch HOME and ports away from the box's, every DEVTEAM_* variable unset
const home = fs.mkdtempSync(path.join(tmp, 'home-'));
const quiet = { ...env, HOME: home, DEVTEAM_HUB_PORT: '4999' };

let verified = null; // split --verify on the tree, once
const verifyTree = () => {
  if (!verified) {
    const v = run(process.execPath, [tool, '--verify', '--at', 'HEAD', '--repo', root, '--split-dir', gwSplit, '--tree', tree, '--json'], { cwd: tmp });
    let j = {};
    try { j = JSON.parse(v.stdout); } catch { /* the assertion names it */ }
    verified = { status: v.status, out: v.stdout + v.stderr, of: (s) => j.report?.find((x) => x.source === s) };
  }
  return verified;
};

test('G1e: split --verify finds no problem in the gateway\'s modules', { skip: SPLIT_TREE }, () => {
  const v = verifyTree();
  assert.deepEqual(v.of('cloud/gateway.mjs')?.problems, [], `the gateway verifies: ${v.out.slice(0, 2000)}`);
});

test('G1f: and none in the CLI\'s, so verify exits 0', { skip: SPLIT_TREE }, () => {
  const v = verifyTree();
  assert.deepEqual(v.of('docs/devteam/scripts/devteam.mjs')?.problems, [], `the CLI verifies: ${v.out.slice(0, 2000)}`);
  assert.equal(v.status, 0, v.out.slice(0, 2000));
});

// The manifest's templates: verify accepts fileParts' reads inside a named declaration only.
function verifyWith(edit) {
  const dir = fs.mkdtempSync(path.join(tmp, 'split-'));
  fs.cpSync(gwSplit, dir, { recursive: true });
  const f = path.join(dir, 'manifest-gateway.json');
  if (fs.existsSync(f)) fs.writeFileSync(f, JSON.stringify(edit(JSON.parse(fs.readFileSync(f, 'utf8'))), null, 2));
  const v = run(process.execPath, [tool, '--verify', '--at', 'HEAD', '--repo', root, '--split-dir', dir, '--tree', tree, '--json'], { cwd: tmp });
  let j = {};
  try { j = JSON.parse(v.stdout); } catch { /* each test's assertion names what is missing */ }
  return { status: v.status, gw: j.report?.find((x) => x.source === 'cloud/gateway.mjs'), cli: j.report?.find((x) => x.source === 'docs/devteam/scripts/devteam.mjs') };
}

// the unedited manifest's verify, once, for G7a and G7b (kit-1203)
let identity = null;
const same = () => (identity ??= verifyWith((m) => m));

test('G7a: verify lists each fileParts read inside CLIENT and PAGES as accepted, in both', { skip: SPLIT_TREE }, () => {
  const v = same();
  const acc = v.gw?.inTemplates ?? [];
  assert.ok(acc.some((x) => / in CLIENT$/.test(x)) && acc.some((x) => / in PAGES$/.test(x)), `reads accepted in both: ${acc.join(', ')}`);
  assert.ok(acc.every((x) => / in (?:CLIENT|PAGES)$/.test(x)), acc.join(', '));
  assert.equal(v.status, 0);
});

test('G7b: the CLI\'s verify result is as before: no problems, no template reads, the independent count equal', { skip: SPLIT_TREE }, () => {
  const v = same();
  assert.deepEqual([v.cli?.problems, v.cli?.inTemplates ?? [], v.cli?.parts?.equal, v.cli?.parts?.source === v.cli?.parts?.tree], [[], [], true, true]);
});
