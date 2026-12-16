// What a command's start costs in the tree (kit-1754): the entry answers the modules' imports of each other itself while
// they load, and hands them node:http late (test/split/overlay/load-time/files/…/cli.mjs, quickImports). The kit's tree
// is made once at this checkout's HEAD with the real overlay; DEVTEAM_TEST_TREE names one already made. S1-S3 the
// answers are Node's own, and nothing else is answered; S4-S6 the http stand-in; S7-S10 a start with no hook, with
// one that throws, with a module that can't load, and what a start prints. The time itself is the parity report's (parity.mjs, STARTUP_BOUND). CI runs it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_)/.test(k)));
const run = (args, o = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', env: env0, maxBuffer: 1 << 28, timeout: 240000, ...o });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-start-up-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const SCRIPTS = 'docs/devteam/scripts';
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
let TREE = process.env.DEVTEAM_TEST_TREE, made = { status: 0, stderr: '' };
if (!TREE) {
  TREE = path.join(tmp, 'tree');
  const sha = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', env: env0 }).stdout.trim();
  made = run([path.join(root, 'test', 'split', 'split.mjs'), '--at', sha, '--out', TREE]);
}
const skip = made.status === 0 ? false : 'the tree was not made (S0)';
const hooked = !!module.registerHooks && !!process.getBuiltinModule;
const noHook = skip || (hooked ? false : 'this Node has no module.registerHooks');

// a kit of its own, in no repo, holding the tree's docs/devteam; dispatch: what its lib/dispatch.mjs is instead
const kit = (name, dispatch) => {
  const dir = path.join(tmp, name);
  fs.cpSync(path.join(TREE, 'docs', 'devteam'), path.join(dir, 'docs', 'devteam'), { recursive: true });
  if (dispatch) fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', 'dispatch.mjs'), dispatch);
  return dir;
};
const start = (dir, { preload, command = 'whoami', env = {} } = {}) => {
  const args = [];
  if (preload) { const f = path.join(tmp, `preload-${Math.random().toString(36).slice(2)}.cjs`); fs.writeFileSync(f, preload); args.push('--require', f); }
  return run([...args, path.join(dir, SCRIPTS, 'cli.mjs'), command], { cwd: dir, env: { PATH: env0.PATH, HOME, DEVTEAM_HUB_PORT: '4399', ...env } });
};
// notes every resolve the entry's hook is asked (to $SEEN, a JSON line each): what it gave, whether it asked Node, and
// what Node itself gives
const WATCH = `const fs = require('node:fs'), module_ = require('node:module');
const real = module_.registerHooks;
module_.registerHooks = (h) => real({ ...h, resolve(s, c, next) {
  let asked = false;
  const gave = h.resolve(s, c, (...a) => { asked = true; return next(...a); });
  let node; try { node = next(s, c).url; } catch (e) { node = e.code; }
  fs.appendFileSync(process.env.SEEN, JSON.stringify({ s, from: c.parentURL, gave: gave.url, asked, node }) + '\\n');
  return gave;
} });`;
let n = 0;
const watched = (dir) => {
  const SEEN = path.join(tmp, `seen-${n++}`);
  const r = start(dir, { preload: WATCH, env: { SEEN } });
  assert.equal(r.status, 0, r.stderr);
  return !fs.existsSync(SEEN) ? [] : fs.readFileSync(SEEN, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
};
const relative = (x) => /^\.\.?\//.test(x.s);

test('S0: the tree is made', () => assert.equal(made.status, 0, made.stderr.slice(0, 2000)));

test('S1: every import between modules gets the URL Node gives it, and the entry answers them without asking Node', { skip: noHook }, () => {
  const dir = kit('plain # kit é');
  // one name in two folders, as two modules import it
  for (const [from, twin] of [['base.mjs', 'twin.mjs'], ['hub/memory.mjs', 'hub/twin.mjs']]) {
    fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', twin), '');
    fs.appendFileSync(path.join(dir, SCRIPTS, 'lib', from), "\nimport './twin.mjs';\n");
  }
  const seen = watched(dir).filter(relative);
  assert.ok(seen.length > 1000, `${seen.length} imports seen`);
  assert.deepEqual(seen.filter((x) => x.s === './twin.mjs').map((x) => x.node.split('/lib/')[1]).sort(), ['hub/twin.mjs', 'twin.mjs']);
  assert.deepEqual(seen.filter((x) => x.gave !== x.node), []);
  assert.deepEqual(seen.filter((x) => x.asked && x.from.includes('/lib/')), [], 'none of them asks Node');
});

test('S2: the URLs are Node\'s through a linked folder and for a linked module too', { skip: noHook }, () => {
  const dir = kit('linked');
  const lib = path.join(dir, SCRIPTS, 'lib');
  fs.symlinkSync(dir, path.join(tmp, 'link'));
  fs.renameSync(path.join(lib, 'trust.mjs'), path.join(lib, 'trust-real.mjs'));
  fs.symlinkSync('trust-real.mjs', path.join(lib, 'trust.mjs'));
  const seen = watched(path.join(tmp, 'link')).filter(relative);
  const trust = seen.filter((x) => x.s.endsWith('/trust.mjs'));
  assert.ok(seen.length > 1000, `${seen.length} imports seen`);
  assert.ok(trust.length > 1 && trust.every((x) => x.node.endsWith('/lib/trust-real.mjs')), 'Node takes the link to its file');
  assert.ok(seen.every((x) => x.node.includes('/linked/')), 'Node takes the folder to its real path');
  assert.deepEqual(seen.filter((x) => x.gave !== x.node), []);
});

test('S3: what is not a module\'s import of a module goes to Node, node:http from a module alone excepted', { skip: noHook }, () => {
  const dir = kit('others');
  fs.appendFileSync(path.join(dir, SCRIPTS, 'lib', 'base.mjs'), "\nawait import('pkg').catch(() => {});\nawait import('./gone.mjs').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; });\nawait import('./plain.js');\nawait import('./leaf.mjs?again');\n");
  fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', 'plain.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', 'leaf.mjs'), '');
  fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'package.json'), '{"name":"pkg","exports":"./i.mjs"}');
  fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'i.mjs'), "import 'node:http'; import './j.mjs';");
  fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'j.mjs'), '');
  const seen = watched(dir);
  const http = seen.filter((x) => x.s === 'node:http');
  assert.ok(http.some((x) => x.gave.startsWith('data:')), 'a module gets the stand-in');
  assert.deepEqual(http.filter((x) => x.gave.startsWith('data:') !== x.from.includes('/scripts/lib/')), [], 'and nothing else does');
  const others = seen.filter((x) => x.s !== 'node:http' && !(/^\.\.?\/.*\.mjs$/.test(x.s) && x.from.includes('/scripts/lib/')));
  assert.deepEqual(others.filter((x) => !x.asked || x.gave !== x.node), []);
  for (const s of ['node:fs', 'pkg', './j.mjs', './plain.js', './leaf.mjs?again']) assert.ok(others.some((x) => x.s === s), `${s} was seen`);
});

// a dispatch of the test's own, run by the entry once the modules have loaded
const HTTP_USE = `import http from 'node:http';
const real = process.getBuiltinModule?.('node:http') ?? (await import('node:http')).default;
export async function dispatch() {
  const agent = new http.Agent({ keepAlive: true });
  const server = http.createServer((q, r) => { r.statusCode = 201; r.end(q.method + (q instanceof http.IncomingMessage)); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const got = await new Promise((ok, no) => http.get({ port: server.address().port, host: '127.0.0.1', agent }, (r) => { let b = ''; r.on('data', (d) => { b += d; }).on('end', () => ok([r.statusCode, b, r instanceof http.IncomingMessage])); }).on('error', no));
  agent.destroy(); server.close();
  const was = http.globalAgent; http.globalAgent = agent; const set = real.globalAgent === agent; http.globalAgent = was;
  const late = await import('node:http');
  console.log(JSON.stringify({ got, isAgent: agent instanceof real.Agent && agent instanceof http.Agent, isServer: server instanceof real.Server, codes: http.STATUS_CODES[404], has: 'get' in http && !('nope' in http), set, late: late.default === real && late.get === real.get, standIn: http !== real }));
}
`;
const WORKS = { got: [201, 'GETtrue', true], isAgent: true, isServer: true, codes: 'Not Found', has: true, set: true, late: true };

test('S4: every module takes node:http\'s default alone, and none reads it while the tree loads', { skip: noHook }, () => {
  const lines = [];
  const lib = path.join(TREE, SCRIPTS, 'lib');
  for (const f of fs.readdirSync(lib, { recursive: true }).filter((x) => x.endsWith('.mjs'))) for (const l of fs.readFileSync(path.join(lib, f), 'utf8').split('\n')) if (/^(?:import|export)\b.*\bfrom\s*['"](?:node:)?http['"]|^import\s*['"](?:node:)?http['"]/.test(l)) lines.push(l);
  assert.ok(lines.length > 5, `${lines.length} imports of http`);
  assert.deepEqual([...new Set(lines)], ["import http from 'node:http';"]);
  const dir = kit('loads', 'export async function dispatch() { console.log(JSON.stringify(globalThis.reads)); }\n');
  const r = start(dir, { preload: "globalThis.reads = []; const real = process.getBuiltinModule; process.getBuiltinModule = (s) => { if (s === 'node:http') globalThis.reads.push(new Error().stack); return real(s); };" });
  assert.equal(r.stdout.trim(), '[]', r.stderr);
});

test('S5: a server, a client, an agent, instanceof and a set work through the stand-in, and a late import is Node\'s own', { skip: noHook }, () => {
  const r = start(kit('http', HTTP_USE));
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { ...WORKS, standIn: true });
});

test('S6: a start does not load undici, which node:http brings on the Nodes with the hook', { skip: noHook }, () => {
  const dir = kit('undici', 'export async function dispatch() { console.log(process.moduleLoadList.filter((x) => /undici|_http_client/.test(x)).join()); }\n');
  const r = start(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), '');
});

test('S7: with no hook the same kit starts, prints the same, and uses Node\'s own http', { skip }, () => {
  const none = "delete require('node:module').registerHooks;";
  const dir = kit('none');
  const [a, b] = [start(dir), start(dir, { preload: none })];
  assert.equal(b.status, 0, b.stderr);
  assert.equal(b.stdout, a.stdout);
  const r = start(kit('none-http', HTTP_USE), { preload: none });
  assert.deepEqual(JSON.parse(r.stdout || 'null'), { ...WORKS, standIn: false }, r.stderr);
});

test('S8: a hook that can\'t be set, or that throws, does not stop a start', { skip: noHook }, () => {
  const dir = kit('throws');
  const plain = start(dir);
  for (const preload of [
    "require('node:module').registerHooks = () => { throw new Error('no hooks today'); };",
    "const fs = require('node:fs'); fs.realpathSync.native = () => { throw new Error('no real path'); };",
    "const U = globalThis.URL; globalThis.URL = class extends U { constructor(...a) { if (String(a[0]).endsWith('/base.mjs')) throw new Error('no url'); super(...a); } };",
  ]) {
    const r = start(dir, { preload });
    assert.equal(r.status, 0, `${preload}\n${r.stderr}`);
    assert.equal(r.stdout, plain.stdout);
  }
});

test('S10: the hook is taken off when a module fails to load, and the error is Node\'s', { skip: noHook }, () => {
  const dir = kit('broken');
  fs.appendFileSync(path.join(dir, SCRIPTS, 'lib', 'base.mjs'), "\nimport './gone.mjs';\n");
  const r = start(dir, { preload: "const m = require('node:module'), real = m.registerHooks; let on = 0; m.registerHooks = (h) => { on++; const k = real(h); return { deregister() { on--; k.deregister(); } }; }; process.on('exit', () => console.log('hooks on: ' + on));" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ERR_MODULE_NOT_FOUND/);
  assert.equal(r.stdout.trim(), 'hooks on: 0');
});

test('S9: a start prints nothing on stderr', { skip }, () => {
  const r = start(kit('quiet'));
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '');
});
