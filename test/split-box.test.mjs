// The overlay's package-box area (kit-968, cutover-tree@1, kit-install@1): in the generated tree the box
// image runs the hub and the box's commands from the stamp's verified install (kit-963's /opt/devteam/alpha,
// rulings m-20261129-102344898 Q1, Q2), through one link made at build time, /opt/devteam/cli.mjs, which
// names the kit's own script when there is no such install. The tree's hub.html copy goes (the tree
// deletes the page) and DEVTEAM_HUB_APP names the install's hub app. box-image.yml's smoke test follows
// (Q3). Checks are numbered as in the ticket's spec (B1 to B5).
// One tree is generated with the whole overlay, as the parity run makes it, so this area's patches apply
// after kit-894's gateway/ patch to cloud/Dockerfile and apps-serve's to box-image.yml. When main's file
// drifted under a patch, so that it no longer applies, every check that reads that file skips, naming the
// drift (the parity run reports it); any other result is judged.
// In the split tree (package.json devteam.layout 2, kit-1776), which holds what the package ships, there is
// no split: the tree is HEAD's own files, extracted as the split hands a split commit back (split.mjs
// extract), and every check that judges the image's files reads them there. B1 (the split's report) and B2d
// (the patch's diff against main's file, which in the tree already holds it) judge the split tool alone and
// skip, retired by name (test/split/ledger/retired/split-box.test.mjs.json); B2c's and B4c's comparisons
// with HEAD's own file run at the source only.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const splitDir = path.join(root, 'test', 'split');
const tool = path.join(splitDir, 'split.mjs');
const AREA = 'package-box';
const PATCHES = { 'box-image-yml.patch': '.github/workflows/box-image.yml', 'dockerfile-package-box.patch': 'cloud/Dockerfile' };
// the earlier areas' patches each of this area's applies after (name order, kit-899)
const BEFORE = { 'cloud/Dockerfile': ['gateway', 'dockerfile-gateway-modules.patch'], '.github/workflows/box-image.yml': ['apps-serve', 'box-image-yml.patch'] };
const FIXTURES = path.join(root, 'test', 'fixtures', 'kit-install', 'kit-link');
const NAME = '@sanctuarycomputer/devteam';
const HUB_APP = `/opt/devteam/alpha/node_modules/${NAME}/docs/devteam/apps/hub`;
const KIT_CLI = '/opt/devteam/kit/scripts/devteam.mjs';
// the kit's own entry, the link's fallback where it is a file: the tree's docs/devteam/scripts/cli.mjs
// (the tree's devteam.mjs becomes the launcher, kit-966; spec-1 F1-2)
const KIT_ENTRY = '/opt/devteam/kit/scripts/cli.mjs';
// kit-963's step, as test/dockerfile-alpha.test.mjs reads it (kit-1059 reworks it: never this area's)
const ALPHA = 'node /opt/devteam/kit/scripts/devteam.mjs package install --version "$DEVTEAM_RELEASE" --into /opt/devteam/alpha --source github';
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_TEST_CONTEXT$|npm_config_)/i.test(k)));
const run = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 240e3, ...o });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'split-box-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// every child runs with a scratch HOME: never the real one (task-1 T1-5)
env.HOME = tmp;
let n = 0;
const scratch = (name) => { const d = path.join(tmp, `${++n}-${name}`); fs.mkdirSync(d, { recursive: true }); return d; };

const SPLIT_TREE = (() => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))?.devteam?.layout === 2; } catch { return false; } })();
const TOOL_ONLY = "the split tool's own check: it judges the split's report or the patch's diff, and a split tree (package.json devteam.layout 2), like the package, has nothing left to split";
const tree = path.join(tmp, 'tree');
// in the tree, HEAD's files as git has them: no split.mjs runs
function extractHead() {
  fs.mkdirSync(tree);
  const tar = spawnSync('git', ['-C', root, 'archive', '--format=tar', 'HEAD'], { env, maxBuffer: 1 << 30, timeout: 240e3 });
  if (tar.status !== 0) return { status: tar.status ?? 1, stdout: '{}', stderr: `git archive HEAD: ${String(tar.stderr)}`, error: tar.error };
  const x = spawnSync('tar', ['-x', '-f', '-', '-C', tree], { input: tar.stdout, env, timeout: 240e3 });
  return { status: x.status ?? 1, stdout: '{}', stderr: String(x.stderr ?? ''), error: x.error };
}
const made = SPLIT_TREE ? extractHead() : run(process.execPath, [tool, '--at', 'HEAD', '--repo', root, '--split-dir', splitDir, '--out', tree, '--json'], { cwd: tmp });
let report = {};
try { report = JSON.parse(made.stdout); } catch { /* B1 names it */ }
const applied = report.overlay?.applied ?? [];
const read = (f) => (fs.existsSync(path.join(tree, f)) ? fs.readFileSync(path.join(tree, f), 'utf8') : null);
const atHead = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// main's file with the earlier area's patch applied: what this area's patch was made against
function base(file) {
  const d = scratch('base');
  fs.mkdirSync(path.dirname(path.join(d, file)), { recursive: true });
  fs.writeFileSync(path.join(d, file), atHead(file));
  const [area, patch] = BEFORE[file];
  const r = run('git', ['apply', path.join(splitDir, 'overlay', area, 'patches', patch)], { cwd: d });
  return r.status === 0 ? fs.readFileSync(path.join(d, file), 'utf8') : null;
}
const blob = (text) => run('git', ['hash-object', '--stdin'], { input: text }).stdout.trim();
// a patch of this area that is stale because main's file drifted under it: the reason, else null
function drift(patch) {
  const file = PATCHES[patch];
  const stale = (report.stale ?? []).find((s) => s.area === AREA && s.name === `patches/${patch}`) ?? (report.stale ?? []).find((s) => s.area === AREA && String(s.name).endsWith(patch));
  if (!stale) return null;
  const want = /^index ([0-9a-f]{7,40})\.\./m.exec(fs.readFileSync(path.join(splitDir, 'overlay', AREA, 'patches', patch), 'utf8'))?.[1];
  if (!want) return null; // no base to compare: stale is a failure, never a skip (task-1 T1-3)
  const b = base(file);
  if (b === null) return `${file}: the earlier area's patch no longer applies to main's file`;
  return !blob(b).startsWith(want) ? `${file} drifted on main under patches/${patch} (base ${want?.slice(0, 12)}, now ${blob(b).slice(0, 12)}); remake the patch from main's file` : null;
}
const skipFor = (patch) => (SPLIT_TREE ? false : drift(patch) ?? false);

// the Dockerfile's instructions as docker reads them (test/dockerfile-alpha.test.mjs's reading): comment
// and blank lines dropped, continuation lines joined, a heredoc's body kept apart as `body`
function instructions(src) {
  const lines = src.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(#|$)/.test(l)) continue;
    const at = i;
    let text = l;
    while (/\\$/.test(text) && i + 1 < lines.length) {
      i++;
      if (/^\s*#/.test(lines[i])) continue;
      text = `${text.slice(0, -1)}${lines[i]}`;
    }
    const m = /^\s*([A-Za-z]+)\s+([\s\S]*)$/.exec(text);
    if (!m) continue;
    const ins = { line: at + 1, keyword: m[1].toUpperCase(), text: m[2], body: null };
    const h = /<<-?(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/.exec(text);
    if (h) {
      const from = i + 1;
      while (i + 1 < lines.length && lines[++i] !== h[2]);
      ins.body = lines.slice(from, i).join('\n');
    }
    out.push(ins);
  }
  return out;
}
const dockerfile = () => read('cloud/Dockerfile') ?? '';
const linkRun = (ins) => ins.find((x) => x.keyword === 'RUN' && x.body !== null && /\bln -sfn "\$entry" \/opt\/devteam\/cli\.mjs\b/.test(x.body));
// a helper's heredoc in the tree's Dockerfile
const heredoc = (src, dest) => {
  const at = src.indexOf(`COPY --chmod=755 <<'EOF' ${dest}\n`);
  if (at < 0) return null;
  const from = src.indexOf('\n', at) + 1;
  return src.slice(from, src.indexOf('\nEOF\n', from));
};

test('B1: the package-box area is applied whole, each patch after the earlier area\'s to its file, with no conflict and nothing of it stale', { skip: SPLIT_TREE && TOOL_ONLY }, (t) => {
  const killed = made.error ? `${made.error.code ?? made.error.message}${made.signal ? ` (${made.signal}: past the split's 240 s timeout, a loaded box?)` : ''}; ` : '';
  assert.equal(made.status, 0, `split: ${killed}${made.stderr.slice(0, 2000)}`);
  const mine = applied.filter((a) => a.area === AREA).map((a) => `${a.kind} ${a.name}`);
  const drifted = Object.keys(PATCHES).map(drift).filter(Boolean);
  if (drifted.length) return void t.skip(drifted.join('; '));
  assert.deepEqual(mine, Object.keys(PATCHES).sort().map((p) => `patch ${p}`), 'every patch of the area is applied');
  for (const [patch, file] of Object.entries(PATCHES)) {
    const [area, earlier] = BEFORE[file];
    const i = applied.findIndex((a) => a.area === area && a.name === earlier);
    const j = applied.findIndex((a) => a.area === AREA && a.name === patch);
    assert.ok(i >= 0 && j > i, `${AREA}/${patch} applies after ${area}/${earlier} to ${file} (at ${j}, ${i})`);
    assert.deepEqual(applied[j].sites, [file], `${patch} touches only ${file}`);
  }
  assert.deepEqual(report.overlay?.conflicts ?? [], [], 'the overlay has no conflict');
  assert.deepEqual((report.stale ?? []).filter((s) => s.area === AREA), [], 'nothing of the area is stale');
});

test('B2a: the tree\'s Dockerfile copies no hub.html and sets DEVTEAM_HUB_APP to the install\'s hub app', { skip: skipFor('dockerfile-package-box.patch') }, () => {
  const ins = instructions(dockerfile());
  assert.deepEqual(ins.filter((x) => /hub\.html/.test(x.text)).map((x) => `${x.line}: ${x.keyword} ${x.text}`), [], 'no instruction names hub.html (the tree has no docs/devteam/dashboard/hub.html)');
  assert.equal(fs.existsSync(path.join(tree, 'docs', 'devteam', 'dashboard', 'hub.html')), false, 'and the tree has no hub.html to copy');
  assert.deepEqual(ins.filter((x) => x.keyword === 'ENV' && /\bDEVTEAM_HUB_APP\b/.test(x.text)).map((x) => x.text), [`DEVTEAM_HUB_APP=${HUB_APP}`]);
});

test('B2b: every command the box runs after the build runs /opt/devteam/cli.mjs, and only kit-963\'s step runs the kit\'s script', { skip: skipFor('dockerfile-package-box.patch') }, () => {
  const src = dockerfile();
  const CLI = (cmd) => new RegExp(`/usr/local/bin/node /opt/devteam/cli\\.mjs ${cmd}\\b`);
  for (const [dest, cmd] of [['/usr/local/bin/box-recover', 'recover'], ['/usr/local/bin/box-status', 'machine status'], ['/usr/local/bin/box-tell', 'machine tell'], ['/usr/local/bin/box-alert', 'machine alert'], ['/usr/local/bin/box-thread', 'operator-thread']]) {
    const h = heredoc(src, dest);
    assert.ok(h !== null, `the tree's Dockerfile writes ${dest}`);
    assert.match(h, CLI(cmd), `${dest} runs /opt/devteam/cli.mjs ${cmd}`);
    assert.doesNotMatch(h, /\/opt\/devteam\/kit\//, `${dest} names nothing of the kit`);
  }
  const boot = heredoc(src, '/usr/local/bin/devteam-dev') ?? '';
  const hubLine = boot.split('\n').find((l) => l.startsWith('hub_window() {')) ?? '';
  assert.match(hubLine, CLI('hub'), 'hub_window runs /opt/devteam/cli.mjs hub');
  assert.match(boot, CLI('machine pane-state'), 'the minute loop asks the operator\'s pane state through the link');
  assert.match(boot, CLI('machine limit-state'), 'and its limit state');
  // outside comments, the kit's script is named only by kit-963's step and the link's own fallback
  const named = src.split('\n').filter((l) => !/^\s*#/.test(l) && l.includes(KIT_CLI));
  assert.deepEqual(named.map((l) => l.includes(ALPHA) ? 'alpha' : l === `  if [ -f ${KIT_ENTRY} ]; then entry=${KIT_ENTRY}; else entry=${KIT_CLI}; fi` ? 'fallback' : l), ['alpha', 'fallback']);
  assert.match(src, /^COPY docs\/devteam \/opt\/devteam\/kit$/m, '/opt/devteam/kit is copied as on main');
});

test('B2c: the link\'s RUN comes after kit-963\'s alpha step, which is unchanged and still the only package install', { skip: skipFor('dockerfile-package-box.patch') }, () => {
  const ins = instructions(dockerfile());
  const arg = ins.findIndex((x) => x.keyword === 'ARG' && /^DEVTEAM_RELEASE=/.test(x.text));
  const installs = ins.filter((x) => x.keyword === 'RUN' && /\bpackage install\b/.test(`${x.text}\n${x.body ?? ''}`));
  assert.equal(installs.length, 1, 'one RUN runs package install');
  assert.ok(installs[0].text.includes(ALPHA), 'kit-963\'s command line, as written');
  const alpha = ins.indexOf(installs[0]);
  const link = ins.indexOf(linkRun(ins));
  assert.equal(linkRun(ins)?.text, "<<'EOF'", 'the link\'s RUN is a quoted heredoc, so docker expands nothing in it (spec-1 F1-3)');
  assert.ok(arg >= 0 && alpha > arg && link > alpha, `ARG DEVTEAM_RELEASE (${arg}) < the alpha's RUN (${alpha}) < the link's RUN (${link})`);
  // the alpha step's comment and lines as on main (kit-1059 owns them: m-20261129-102410320); in the tree
  // the Dockerfile is HEAD's own, so this compare is the source's alone
  if (SPLIT_TREE) return;
  const block = (s) => { const L = s.split('\n'); const e = L.findIndex((l) => l.startsWith('RUN node /opt/devteam/kit/scripts/devteam.mjs package install')); let b = e; while (b > 0 && L[b - 1].startsWith('#')) b--; return L.slice(b, e + 3).join('\n'); };
  assert.equal(block(dockerfile()), block(atHead('cloud/Dockerfile')), 'the alpha\'s comment and RUN are main\'s');
});

test('B2d: and nothing else changes from the gateway\'s tree Dockerfile, but comments', { skip: (SPLIT_TREE && TOOL_ONLY) || skipFor('dockerfile-package-box.patch') }, () => {
  const b = base('cloud/Dockerfile');
  assert.ok(b !== null, 'the gateway\'s patch applies to main\'s Dockerfile');
  const code = (s) => s.split('\n').filter((l) => !/^\s*#/.test(l));
  const want = code(b).filter((l) => l !== 'COPY --chmod=644 docs/devteam/dashboard/hub.html /opt/devteam/hub.html').map((l) => l.split(`/usr/local/bin/node ${KIT_CLI} `).join('/usr/local/bin/node /opt/devteam/cli.mjs '));
  // the new block: the ENV and the link's RUN heredoc, after the alpha's step
  const got = code(dockerfile());
  const env0 = got.indexOf(`ENV DEVTEAM_HUB_APP=${HUB_APP}`);
  const end = got.indexOf('EOF', env0);
  assert.ok(env0 >= 0 && end > env0, 'the new block is there');
  assert.equal(got[end + 1], '', 'a blank line after it');
  assert.deepEqual([...got.slice(0, env0), ...got.slice(end + 2)], want);
});

// The link's RUN body, run under /bin/sh as docker runs a heredoc RUN, in a scratch box: /opt/devteam
// is <box>, /usr/local/bin/node this test's node, DEVTEAM_RELEASE the stamp as docker sets a build ARG.
function boxWith(name, { alpha = null, edit = null, kitCli = true } = {}) {
  const box = path.join(scratch(name), 'opt-devteam');
  fs.mkdirSync(path.join(box, 'kit', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(box, 'kit', 'scripts', 'devteam.mjs'), "console.log('the image\\'s kit');\n");
  if (kitCli) fs.writeFileSync(path.join(box, 'kit', 'scripts', 'cli.mjs'), "console.log('the image\\'s kit cli');\n");
  if (alpha) fs.cpSync(path.join(FIXTURES, alpha), path.join(box, 'alpha'), { recursive: true, verbatimSymlinks: true });
  if (edit) edit(path.join(box, 'alpha'));
  return box;
}
function link(box, stamp) {
  const body = linkRun(instructions(dockerfile()))?.body;
  assert.ok(body, 'the tree\'s Dockerfile has the link\'s RUN');
  const script = path.join(path.dirname(box), 'link.sh');
  fs.writeFileSync(script, body.split('/opt/devteam').join(box).split('/usr/local/bin/node').join(process.execPath));
  const r = run('/bin/sh', [script], { env: { ...env, DEVTEAM_RELEASE: stamp, HOME: path.dirname(box) }, cwd: path.dirname(box), timeout: 30e3 });
  const to = fs.lstatSync(path.join(box, 'cli.mjs'), { throwIfNoEntry: false })?.isSymbolicLink() ? fs.readlinkSync(path.join(box, 'cli.mjs')) : null;
  const ran = to ? run(process.execPath, [path.join(box, 'cli.mjs')], { timeout: 30e3 }).stdout.trim() : null;
  return { status: r.status, out: r.stdout.split(box).join('/opt/devteam'), err: r.stderr.split(box).join('/opt/devteam'), to: to && to.split(box).join('/opt/devteam'), ran };
}
const L2 = '1.0.0-bace410cc73c', L1 = '0.101.0-63959e27d616';
const CASES = [
  ['a verified layout-2 install of the stamp: its cli.mjs', { alpha: L2 }, 'v1.0.0', `/opt/devteam/alpha/node_modules/${NAME}/docs/devteam/scripts/cli.mjs`, 'devteam 1.0.0 cli (a test fixture)', null],
  ['a verified layout-1 install of the stamp: its devteam.mjs, the whole script', { alpha: L1 }, 'v0.101.0', `/opt/devteam/alpha/node_modules/${NAME}/docs/devteam/scripts/devteam.mjs`, null, null],
  ['no install (an unpublished stamp): the kit', {}, 'v0.110.0', KIT_ENTRY, "the image's kit cli", /no \/opt\/devteam\/alpha\/verified\.json/],
  ['no install, and a kit with no cli.mjs (main\'s layout): its devteam.mjs', { kitCli: false }, 'v0.110.0', KIT_CLI, "the image's kit", /no \/opt\/devteam\/alpha\/verified\.json/],
  ['an install of another version: the kit', { alpha: L1 }, 'v0.110.0', KIT_ENTRY, "the image's kit cli", /names "0\.101\.0", not the stamp/],
  ['provenance_ok false: the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), provenance_ok: false })); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /does not say both checks passed/],
  ['a verified.json that is not JSON: the kit', { alpha: L2, edit: (a) => fs.writeFileSync(path.join(a, 'verified.json'), '{"v": 1,') }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /verified\.json: /],
  ['another package\'s install: the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), name: 'devteam-other' })); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /names "devteam-other"/],
  ['a verified.json of another version of the record (v 2): the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), v: 2 })); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /does not say both checks passed/],
  ['integrity_ok false: the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), integrity_ok: false })); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /does not say both checks passed/],
  ['a layout this image doesn\'t know (3): the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'verified.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), layout: 3 })); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /layout is 3/],
  ['a layout-2 install with no cli.mjs: the kit', { alpha: L2, edit: (a) => fs.rmSync(path.join(a, 'node_modules', NAME, 'docs', 'devteam', 'scripts', 'cli.mjs')) }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /no .*cli\.mjs/],
  ['a cli.mjs that links out of the install: the kit', { alpha: L2, edit: (a) => { const f = path.join(a, 'node_modules', NAME, 'docs', 'devteam', 'scripts', 'cli.mjs'); fs.rmSync(f); fs.symlinkSync(path.join(a, '..', 'kit', 'scripts', 'devteam.mjs'), f); } }, 'v1.0.0', KIT_ENTRY, "the image's kit cli", /is not a file inside the install/],
];
for (const [what, setup, stamp, to, ran, why] of CASES) {
  test(`B3: the link's RUN, ${what}`, { skip: skipFor('dockerfile-package-box.patch') }, () => {
    const box = boxWith('link', setup);
    const r = link(box, stamp);
    assert.equal(r.status, 0, `the RUN never fails the build: ${r.err}`);
    assert.equal(r.to, to, `/opt/devteam/cli.mjs names ${to}`);
    assert.match(r.out, new RegExp(`^box: the hub and the box's commands run ${to.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`, 'm'), 'the build log names it');
    if (ran !== null) assert.equal(r.ran, ran, 'node runs the file the link names');
    if (why) assert.match(r.err, why, 'and says why the install is not run');
    else assert.equal(r.err, '', 'and says nothing else');
  });
}

// box-image.yml's IN_BOX checks, run in a scratch box: /opt/devteam and /proc/ under it, lsof a fake
function inBox(src) {
  const L = src.split('\n');
  const a = L.findIndex((l) => /^\s*IN_BOX='$/.test(l));
  const b = L.findIndex((l, i) => i > a && /^\s*'$/.test(l));
  if (a < 0 || b < 0) return null;
  const ind = /^\s*/.exec(L[a])[0].length;
  return L.slice(a + 1, b).map((l) => l.slice(ind)).join('\n');
}
function boxImageCheck(fn, { argv, linkTo = null, alpha = false, kitCli = true }) {
  const d = scratch('in-box');
  const box = path.join(d, 'opt-devteam');
  fs.mkdirSync(path.join(box, 'kit', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(box, 'kit', 'scripts', 'devteam.mjs'), '');
  if (kitCli) fs.writeFileSync(path.join(box, 'kit', 'scripts', 'cli.mjs'), '');
  if (alpha) fs.cpSync(path.join(FIXTURES, L2), path.join(box, 'alpha'), { recursive: true });
  if (linkTo) fs.symlinkSync(linkTo.split('/opt/devteam').join(box), path.join(box, 'cli.mjs'));
  fs.mkdirSync(path.join(d, 'proc', '4242'), { recursive: true });
  fs.writeFileSync(path.join(d, 'proc', '4242', 'cmdline'), `${argv.map((a) => a.split('/opt/devteam').join(box)).join('\0')}\0`);
  fs.mkdirSync(path.join(d, 'bin'));
  fs.writeFileSync(path.join(d, 'bin', 'lsof'), '#!/bin/sh\necho 4242\n', { mode: 0o755 });
  const body = inBox(read('.github/workflows/box-image.yml') ?? '');
  assert.ok(body, 'the tree\'s box-image.yml has IN_BOX');
  const r = run('bash', ['-c', `${body.split('/opt/devteam').join(box).split('/proc/').join(`${d}/proc/`)}\n${fn}`], { env: { ...env, PATH: `${path.join(d, 'bin')}:${env.PATH}` }, timeout: 30e3 });
  return { status: r.status, out: r.stdout.trim().split(box).join('/opt/devteam') };
}
const CLI_L2 = `/opt/devteam/alpha/node_modules/${NAME}/docs/devteam/scripts/cli.mjs`;
test('B4a: the smoke test\'s holder check takes the hub run as /opt/devteam/cli.mjs hub, and no longer the kit\'s path', { skip: skipFor('box-image-yml.patch') }, () => {
  assert.deepEqual(boxImageCheck('holder_in', { argv: ['/usr/local/bin/node', '/opt/devteam/cli.mjs', 'hub', '--release', 'v1.0.0'] }), { status: 0, out: '4242' });
  assert.equal(boxImageCheck('holder_in', { argv: ['/usr/local/bin/node', KIT_CLI, 'hub', '--release', 'v1.0.0'] }).status, 1, 'the kit\'s path is not the box\'s hub');
});
test('B4b: its from-the-install check passes only when cli.mjs names the install the image has, or the kit with none', { skip: skipFor('box-image-yml.patch') }, () => {
  const argv = ['/usr/local/bin/node', '/opt/devteam/cli.mjs', 'hub'];
  assert.deepEqual(boxImageCheck('from_install_in', { argv, linkTo: CLI_L2, alpha: true }), { status: 0, out: CLI_L2 }, 'an install: the link names it');
  assert.equal(boxImageCheck('from_install_in', { argv, linkTo: KIT_CLI, alpha: true }).status, 1, 'an install, but the link names the kit');
  assert.equal(boxImageCheck('from_install_in', { argv, linkTo: `/opt/devteam/alpha/node_modules/${NAME}/docs/devteam/scripts/gone.mjs`, alpha: true }).status, 1, 'an install, but the link names no file in it (task-3 T3-1)');
  assert.deepEqual(boxImageCheck('from_install_in', { argv, linkTo: KIT_ENTRY }), { status: 0, out: KIT_ENTRY }, 'no install: the kit\'s cli.mjs');
  assert.equal(boxImageCheck('from_install_in', { argv, linkTo: KIT_CLI }).status, 1, 'no install, a kit with cli.mjs, but the link names its devteam.mjs');
  assert.deepEqual(boxImageCheck('from_install_in', { argv, linkTo: KIT_CLI, kitCli: false }), { status: 0, out: KIT_CLI }, 'no install, a kit with no cli.mjs: its devteam.mjs');
  assert.equal(boxImageCheck('from_install_in', { argv, linkTo: CLI_L2 }).status, 1, 'no install, and the link names a missing file');
  assert.equal(boxImageCheck('from_install_in', { argv }).status, 1, 'no link');
});
test('B4c: the hub step runs both checks and the gateway\'s DEVTEAM_HUB_APP; nothing else changes from apps-serve\'s tree box-image.yml, but comments', { skip: skipFor('box-image-yml.patch') }, () => {
  const y = read('.github/workflows/box-image.yml') ?? '';
  const step = y.slice(y.indexOf('      - name: the image\'s hub answers'), y.indexOf('      - name: a dashboard on the image\'s kit'));
  assert.match(step, /^ {10}HUBPID=\$\(holder\) \|\|/m);
  assert.match(step, /^ {10}ENTRY=\$\(from_install\) \|\|/m);
  assert.match(step, /^ {10}GWENV=\$\(docker exec -u gw box cat "\/proc\/\$GWPID\/environ" \|/m, 'the gateway\'s environment is read as gw, its own user (spec-1 F1-1)');
  assert.ok(step.includes(`grep -qxF 'DEVTEAM_HUB_APP=${HUB_APP}' <<<"$GWENV"`), 'the gateway\'s environment holds the image\'s DEVTEAM_HUB_APP');
  // the diff from apps-serve's tree file is the split's: in the tree box-image.yml is HEAD's own
  if (SPLIT_TREE) return;
  const b = base('.github/workflows/box-image.yml');
  assert.ok(b !== null, 'apps-serve\'s patch applies to main\'s box-image.yml');
  const code = (s) => s.split('\n').filter((l) => !/^\s*#/.test(l));
  // each line with its count, so a removed copy of a repeated line shows (task-1 T1-2)
  const less = (xs, ys) => { const left = new Map(); for (const l of ys) left.set(l, (left.get(l) ?? 0) + 1); return xs.filter((l) => { const k = left.get(l) ?? 0; if (k) left.set(l, k - 1); return !k; }); };
  const added = less(code(y), code(b));
  const removed = less(code(b), code(y));
  assert.deepEqual(removed.map((l) => l.trim()), [
    '[ "${argv[1]:-}" = /opt/devteam/kit/scripts/devteam.mjs ] && [ "${argv[2]:-}" = hub ] || return 1',
    "- name: the image's hub answers, in window home:hub, from the image's kit",
    'HUBPID=$(holder) || { echo "4320\'s holder is not the image\'s hub"; exit 1; }',
  ], 'only the holder check, the step\'s name and its message change');
  assert.deepEqual(added.map((l) => l.trim()), [
    '[ "${argv[1]:-}" = /opt/devteam/cli.mjs ] && [ "${argv[2]:-}" = hub ] || return 1',
    'from_install_in() {',
    'local real',
    'real=$(readlink -f /opt/devteam/cli.mjs) || return 1',
    'if [ -f /opt/devteam/alpha/verified.json ]; then',
    'case $real in /opt/devteam/alpha/node_modules/*) ;; *) return 1 ;; esac',
    'elif [ -f /opt/devteam/kit/scripts/cli.mjs ]; then',
    '[ "$real" = /opt/devteam/kit/scripts/cli.mjs ] || return 1',
    'else',
    '[ "$real" = /opt/devteam/kit/scripts/devteam.mjs ] || return 1',
    'fi',
    '[ -f "$real" ] || return 1',
    'echo "$real"',
    'from_install() { dx bash -c "$IN_BOX"\'',
    "from_install_in' _; }",
    "- name: the image's hub answers, in window home:hub, from the stamp's install when the image has one",
    'HUBPID=$(holder) || { echo "4320\'s holder is not the box\'s hub (/opt/devteam/cli.mjs hub)"; exit 1; }',
    'ENTRY=$(from_install) || { echo "/opt/devteam/cli.mjs is not the stamp\'s install (or, with none, the image\'s kit)"; exit 1; }',
    'echo "the hub runs $ENTRY"',
    'GWPID=$(docker exec box pgrep -o -f \'gateway.mjs serve\') || { echo "no gateway process"; exit 1; }',
    'GWENV=$(docker exec -u gw box cat "/proc/$GWPID/environ" | tr \'\\0\' \'\\n\')',
    `grep -qxF 'DEVTEAM_HUB_APP=${HUB_APP}' <<<"$GWENV" || { echo "the gateway has no DEVTEAM_HUB_APP of the install's hub app"; exit 1; }`,
    '}', // from_install_in's closing brace: counted, it is new (the old set compare dropped it, as one is in the file already)
  ], 'and only these lines are new');
});

test('B5: the tree\'s gateway reads DEVTEAM_HUB_APP (kit-1021\'s override), which the image\'s gateway start keeps in its environment', { skip: skipFor('dockerfile-package-box.patch') }, () => {
  const pages = fs.readdirSync(path.join(tree, 'cloud', 'gateway')).map((f) => read(`cloud/gateway/${f}`)).join('\n');
  assert.match(pages, /env\.DEVTEAM_HUB_APP/, 'the tree\'s gateway picks its hub app from DEVTEAM_HUB_APP');
  const boot = heredoc(dockerfile(), '/usr/local/bin/devteam-box') ?? '';
  const start = boot.split('\n').find((l) => /\/opt\/devteam\/gateway\.mjs serve &$/.test(l)) ?? '';
  assert.match(start, /^setpriv .* env /, 'the gateway starts under env');
  assert.doesNotMatch(start, /\benv (?:-i|--ignore-environment)\b|-u DEVTEAM_HUB_APP/, 'which drops no DEVTEAM_HUB_APP');
});
