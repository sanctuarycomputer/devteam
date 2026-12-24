// What a command's start costs in the tree (kit-1754): the entry answers the modules' imports of each other itself while
// they load, hands them node:http late, and keeps their compiled code (test/split/overlay/load-time/files/…/cli.mjs).
// The kit's tree is made once at this checkout's HEAD with the real overlay; in the tree itself this checkout is it, and
// DEVTEAM_TEST_TREE names one already made. S1-S3 the answers are Node's own, and nothing else is answered; S4-S6 the
// http stand-in; S7-S10 a start with no hook, with one that throws, with a module that can't load, and what a start
// prints; K1-K11 the cache of compiled code: where it is, when it is refused, what is in it and what clears it. The time
// itself is the parity report's (parity.mjs, STARTUP_BOUND). CI runs it.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env0 = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|DEVTEAM_|TMUX|NODE_)/.test(k)));
const run = (args, o = {}) => spawnSync(process.execPath, args, { encoding: 'utf8', env: env0, maxBuffer: 1 << 28, timeout: 240000, ...o });
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'split-start-up-')));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const SCRIPTS = 'docs/devteam/scripts';
const HOME = path.join(tmp, 'home');
fs.mkdirSync(HOME);
fs.chmodSync(HOME, 0o755);
let TREE = process.env.DEVTEAM_TEST_TREE, made = { status: 0, stderr: '' };
if (!TREE && fs.existsSync(path.join(root, SCRIPTS, 'cli.mjs'))) TREE = root;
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
  // the module path (kit-1960): split-start-up.old-node.test.mjs covers the joined one
  return run([...args, path.join(dir, SCRIPTS, 'cli.mjs'), command], { cwd: dir, env: { PATH: env0.PATH, HOME, DEVTEAM_HUB_PORT: '4399', DEVTEAM_ONE_FILE: 'off', ...env } });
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
  fs.appendFileSync(path.join(dir, SCRIPTS, 'lib', 'base.mjs'), "\nawait import('pkg').catch(() => {});\nawait import('./gone.mjs').catch((e) => { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; });\nawait import('./plain.js');\nawait import('./leaf.mjs?again');\nawait import('./dir.mjs').catch((e) => { if (e.code !== 'ERR_UNSUPPORTED_DIR_IMPORT') throw e; });\n");
  fs.mkdirSync(path.join(dir, SCRIPTS, 'lib', 'dir.mjs')); // a folder by a module's name: Node's own error
  fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', 'plain.js'), 'module.exports = 1;\n');
  fs.writeFileSync(path.join(dir, SCRIPTS, 'lib', 'leaf.mjs'), '');
  const pkg = path.join(dir, 'node_modules', 'pkg', 'scripts', 'lib'), own = pathToFileURL(path.join(dir, SCRIPTS, 'lib')).href + '/'; // a package's files under a folder of the same name are not the kit's
  fs.mkdirSync(pkg, { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'package.json'), '{"name":"pkg","exports":"./scripts/lib/i.mjs"}');
  fs.writeFileSync(path.join(pkg, 'i.mjs'), "import 'node:http'; import './j.mjs';");
  fs.writeFileSync(path.join(pkg, 'j.mjs'), '');
  const seen = watched(dir);
  const http = seen.filter((x) => x.s === 'node:http');
  assert.ok(http.some((x) => x.gave.startsWith('data:')), 'a module gets the stand-in');
  assert.deepEqual(http.filter((x) => x.gave.startsWith('data:') !== x.from.startsWith(own)), [], 'and nothing else does');
  const others = seen.filter((x) => x.s !== 'node:http' && !(/^\.\.?\/.*\.mjs$/.test(x.s) && x.from.startsWith(own)));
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

// ---- the cache of compiled code (cli.mjs, keepCompiled) ----
const cached = skip || (module.enableCompileCache && process.getuid ? false : 'this Node has no compile cache');
let h = 0;
const newHome = () => { const d = path.join(tmp, `home-${h++}`); fs.mkdirSync(d); fs.chmodSync(d, 0o755); return d; };
const FOLDER = ['.cache', 'devteam', 'compile'];
const under = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).sort() : []);
const keyOf = (dir) => createHash('sha256').update(fs.realpathSync(path.join(dir, SCRIPTS))).digest('hex').slice(0, 16); // a kit's own folder in it
const mode = (p) => fs.statSync(p).mode & 0o777;
// a start that also tells (to $ON) the cache folder Node used, or none
const ON = "process.on('exit', () => require('node:fs').writeFileSync(process.env.ON, String(require('node:module').getCompileCacheDir?.() ?? 'none')));";
const cacheStart = (dir, home, { env = {}, preload = '' } = {}) => {
  const f = path.join(tmp, `on-${n++}`);
  const r = start(dir, { preload: ON + preload, env: { HOME: home, ON: f, ...env } });
  return { ...r, on: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 'not told' };
};
// a preload that says a folder is another user's
const other = (where) => `const fs = require('node:fs'); for (const f of ['statSync', 'lstatSync']) { const real = fs[f]; fs[f] = (p, ...a) => { const st = real(p, ...a); if (String(p) === ${JSON.stringify(where)}) st.uid += 1; return st; }; }`;
let one; // one kit for the tests that don't change it
const same = () => (one ??= kit('cached'));

test('K1: the first start makes the folder, every part 0700, and the next one runs what it kept', { skip: cached }, () => {
  const home = newHome(), dir = path.join(home, ...FOLDER);
  const a = cacheStart(same(), home), parts = [...FOLDER, keyOf(same())];
  assert.equal(a.status, 0, a.stderr);
  assert.ok(a.on.startsWith(path.join(home, ...parts) + path.sep), a.on);
  for (let i = 1; i <= parts.length; i++) assert.equal(mode(path.join(home, ...parts.slice(0, i))), 0o700, parts.slice(0, i).join('/'));
  assert.ok(under(dir).length > 50, `${under(dir).length} entries`);
  const b = cacheStart(same(), home, { env: { NODE_DEBUG_NATIVE: 'COMPILE_CACHE' } });
  assert.equal(b.status, 0);
  assert.ok((`${b.stdout}${b.stderr}`.match(/was accepted/g) ?? []).length > 50, 'Node took the entries');
});

test('K2: a folder that is not this user\'s alone is not used: no cache, and the start is as it was', { skip: cached }, () => {
  const plain = cacheStart(same(), newHome(), { env: { NODE_DISABLE_COMPILE_CACHE: '1' } });
  assert.equal(plain.status, 0, plain.stderr);
  const away = () => { const d = path.join(tmp, `away-${h++}`); fs.mkdirSync(d, { mode: 0o700 }); return d; };
  const folders = (home, k = 4) => { let d = home; for (const x of [...FOLDER, keyOf(same())].slice(0, k)) { d = path.join(d, x); fs.mkdirSync(d, { mode: 0o700 }); } return d; };
  const xdgIn = (home, open) => { const d = path.join(home, 'a', 'b', 'c'); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); fs.chmodSync(path.join(home, ...open), 0o777); return { env: { XDG_CACHE_HOME: d } }; };
  const cases = {
    'compile is a link': (home) => { const to = away(); fs.symlinkSync(to, path.join(folders(home, 2), 'compile')); return { to }; },
    'devteam is a link': (home) => { const to = away(); fs.mkdirSync(path.join(to, 'compile'), { mode: 0o700 }); fs.symlinkSync(to, path.join(folders(home, 1), 'devteam')); return { to }; },
    'the kit\'s folder is a link': (home) => { const to = away(); fs.symlinkSync(to, path.join(folders(home, 3), keyOf(same()))); return { to }; },
    'a link inside it': (home) => { const to = away(); fs.symlinkSync(to, path.join(folders(home), 'v0')); return { to }; },
    'a file inside it': (home) => { fs.writeFileSync(path.join(folders(home), 'v0'), ''); },
    '~/.cache leads out of HOME': (home) => { const to = away(); fs.symlinkSync(to, path.join(home, '.cache')); return { to }; },
    'the kit\'s folder is 0750': (home) => fs.chmodSync(folders(home), 0o750),
    'compile is 0750': (home) => { folders(home); fs.chmodSync(path.join(home, ...FOLDER), 0o750); },
    'compile is 0701': (home) => { folders(home); fs.chmodSync(path.join(home, ...FOLDER), 0o701); },
    'devteam is 0755': (home) => { folders(home); fs.chmodSync(path.join(home, '.cache', 'devteam'), 0o755); },
    '~/.cache is open to a group': (home) => { folders(home); fs.chmodSync(path.join(home, '.cache'), 0o770); },
    '~/.cache is open to others alone': (home) => { folders(home); fs.chmodSync(path.join(home, '.cache'), 0o702); },
    'XDG_CACHE_HOME is open to all': (home) => xdgIn(home, ['a', 'b', 'c']),
    'the folder above XDG_CACHE_HOME is open to all': (home) => xdgIn(home, ['a', 'b']),
    'one further above it is open to all': (home) => xdgIn(home, ['a']),
    'HOME is open to all': (home) => { folders(home); fs.chmodSync(home, 0o777); },
    'the kit\'s folder is another user\'s': (home) => ({ preload: other(folders(home)) }),
    'compile is another user\'s': (home) => { folders(home); return { preload: other(path.join(home, ...FOLDER)) }; },
    'devteam is another user\'s': (home) => { folders(home); return { preload: other(path.join(home, '.cache', 'devteam')) }; },
    '~/.cache is another user\'s': (home) => { folders(home); return { preload: other(path.join(home, '.cache')) }; },
    'HOME is another user\'s': (home) => { folders(home); return { preload: other(home) }; },
    'HOME is another user\'s, and empty': (home) => ({ preload: other(home), empty: true }),
    'a file in its place': (home) => fs.writeFileSync(path.join(folders(home, 2), 'compile'), ''),
    ...(process.getuid() ? { 'it can\'t be made': (home) => fs.chmodSync(folders(home, 2), 0o500) } : {}), // root makes it all the same
    'HOME is not set': (home) => { folders(home); return { preload: `delete process.env.HOME; require('node:os').homedir = () => ${JSON.stringify(home)}; require('node:module').syncBuiltinESMExports();` }; },
    'HOME is relative': (home) => { folders(home); return { env: { HOME: path.relative(same(), home) } }; },
    'HOME is missing': (home) => { fs.rmdirSync(home); },
    'this system has no users': (home) => { folders(home); return { preload: 'process.getuid = undefined;' }; },
  };
  for (const [name, set] of Object.entries(cases)) {
    const home = newHome();
    const { to, preload, env, empty } = set(home) ?? {};
    const r = cacheStart(same(), home, { preload, env });
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    assert.equal(r.on, 'none', `${name}: the cache is on`);
    assert.equal(r.stdout, plain.stdout, name);
    assert.equal(r.stderr, '', name);
    if (empty) assert.deepEqual(fs.readdirSync(home), [], `${name}: nothing is made there`);
    if (to) assert.deepEqual(under(to), [], `${name}: nothing is written there`);
  }
});

test('K3: XDG_CACHE_HOME is used inside HOME only, so a scratch HOME keeps its own', { skip: cached }, () => {
  const home = newHome(), inside = path.join(home, 'my-cache'), outside = path.join(tmp, 'xdg-outside');
  fs.mkdirSync(inside, { mode: 0o700 }); fs.mkdirSync(outside, { mode: 0o700 });
  assert.ok(cacheStart(same(), home, { env: { XDG_CACHE_HOME: inside } }).on.startsWith(path.join(inside, 'devteam', 'compile')));
  assert.ok(!fs.existsSync(path.join(home, '.cache')));
  fs.symlinkSync(outside, path.join(home, 'linked-cache'));
  for (const x of [outside, path.join(home, 'linked-cache'), path.join(home, 'not-there'), 'my-cache', '']) {
    const r = cacheStart(same(), home, { env: { XDG_CACHE_HOME: x } });
    assert.ok(r.on.startsWith(path.join(home, ...FOLDER)), `${x}: ${r.on}`);
  }
  assert.deepEqual(fs.readdirSync(outside), [], 'nothing is written outside HOME');
  // HOME itself, and a folder beside it whose name starts with HOME's: neither is inside HOME, so ~/.cache (kit-1897)
  const beside = path.join(`${home}x`, 'c');
  fs.mkdirSync(beside, { recursive: true, mode: 0o700 });
  const where = (x) => { const { on } = cacheStart(same(), home, { env: { XDG_CACHE_HOME: x } }); return on.startsWith(path.join(home, ...FOLDER)) ? '~/.cache' : on; };
  assert.deepEqual({ home: where(home), beside: where(beside) }, { home: '~/.cache', beside: '~/.cache' });
  assert.ok(!fs.existsSync(path.join(home, 'devteam')), 'nothing is made in HOME itself');
  assert.deepEqual(fs.readdirSync(beside), [], 'nothing is made beside HOME');
  // a link outside HOME that leads into it: Node gets the real path, so a later change of the link changes nothing
  fs.symlinkSync(inside, path.join(tmp, 'leads-in'));
  const r = cacheStart(same(), home, { env: { XDG_CACHE_HOME: path.join(tmp, 'leads-in') } });
  assert.ok(r.on.startsWith(path.join(fs.realpathSync(inside), 'devteam', 'compile')), `by the real path: ${r.on}`);
  const link = path.join(tmp, 'home-link'), real = newHome(); // a HOME that is a link is the folder it leads to
  fs.symlinkSync(real, link);
  assert.ok(cacheStart(same(), link).on.startsWith(path.join(real, ...FOLDER)), 'a HOME that is a link keeps a cache');
});

test('K4: a cache the caller chose or turned off is left so, and no folder is made', { skip: cached }, () => {
  const home = newHome(), theirs = path.join(tmp, 'theirs');
  assert.ok(cacheStart(same(), home, { env: { NODE_COMPILE_CACHE: theirs } }).on.startsWith(theirs));
  assert.equal(cacheStart(same(), home, { env: { NODE_DISABLE_COMPILE_CACHE: '1' } }).on, 'none');
  const on = path.join(tmp, 'already-on');
  assert.ok(cacheStart(same(), home, { preload: `require('node:module').enableCompileCache(${JSON.stringify(on)});` }).on.startsWith(on), 'one that is on already');
  assert.deepEqual(fs.readdirSync(home), []);
});

test('K5: an entry from another version of the kit is not run, nor one that is damaged', { skip: cached }, () => {
  const home = newHome(), say = (w) => `export async function dispatch() { console.log('${w}'); }\n`;
  const dir = kit('versions', say('one'));
  const file = path.join(dir, SCRIPTS, 'lib', 'dispatch.mjs');
  assert.equal(cacheStart(dir, home).stdout, 'one\n');
  const entries = under(path.join(home, ...FOLDER)), was = new Map(entries.map((f) => [f, fs.readFileSync(f)]));
  fs.writeFileSync(file, say('two')); // the same path and length
  const r = cacheStart(dir, home, { env: { NODE_DEBUG_NATIVE: 'COMPILE_CACHE' } });
  assert.match(`${r.stdout}${r.stderr}`, /mismatch/, 'Node met the old entry');
  assert.match(r.stdout, /^two$/m);
  for (const [f, b] of was) fs.writeFileSync(f, b); // the first version's entries over the second's
  assert.equal(cacheStart(dir, home).stdout, 'two\n');
  for (const cut of [(b) => b.subarray(0, b.length >> 1), (b) => Buffer.concat([b.subarray(0, b.length >> 1), Buffer.alloc(b.length - (b.length >> 1), 0x41)]), () => Buffer.alloc(0)]) {
    for (const f of entries) fs.writeFileSync(f, cut(fs.readFileSync(f)));
    const x = cacheStart(dir, home);
    assert.equal(x.status, 0, x.stderr);
    assert.equal(x.stdout, 'two\n');
  }
});

test('K6: four first starts at once all work, and so does the next', { skip: cached }, async () => {
  const home = newHome();
  const all = await Promise.all([1, 2, 3, 4].map(() => new Promise((ok) => { const c = spawn(process.execPath, [path.join(same(), SCRIPTS, 'cli.mjs'), 'whoami'], { cwd: same(), env: { PATH: env0.PATH, HOME: home, DEVTEAM_HUB_PORT: '4399' }, stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 }); let e = ''; c.stderr.on('data', (d) => { e += d; }); c.on('close', (code) => ok(`${code}${e}`)); })));
  assert.deepEqual(all, ['0', '0', '0', '0']);
  const r = cacheStart(same(), home);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.on.startsWith(path.join(home, ...FOLDER)));
});

test('K7: a Node without the compile cache starts the same, and makes no folder', { skip }, () => {
  const home = newHome();
  const r = cacheStart(same(), home, { preload: "delete require('node:module').enableCompileCache;" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.deepEqual(fs.readdirSync(home), []);
});

// the daily prune's part, called alone by a kit's own dispatch (a duty run would act on the machine), with no cache on
const TRIM = (file) => `import { compileCacheTrim } from './${file}';\nexport async function dispatch() { console.log(JSON.stringify(compileCacheTrim(Number(process.env.MAX)))); }\n`;
const LIBDIR = path.join(TREE, SCRIPTS, 'lib');
const holder = () => {
  const f = fs.readdirSync(LIBDIR, { recursive: true }).find((x) => x.endsWith('.mjs') && /^export function compileCacheTrim\(/m.test(fs.readFileSync(path.join(LIBDIR, x), 'utf8')));
  assert.ok(f, 'a module holds compileCacheTrim');
  return f;
};
let trimmer;
const trim = (home, MAX, env = {}, preload = undefined) => {
  trimmer ??= kit('trimmer', TRIM(holder()));
  const r = start(trimmer, { preload, env: { HOME: home, MAX: String(MAX), NODE_DISABLE_COMPILE_CACHE: '1', ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const DAY = 86400;
const age = (p, s) => fs.utimesSync(p, Date.now() / 1000 - s, Date.now() / 1000 - s);
// a kit's folder in a cache: one Node's folder of two entries of 500 bytes, last used so many seconds ago
const kitIn = (dir, key, used) => {
  const v = path.join(dir, key, 'v24.1.0-x64-0badcafe-1000');
  fs.mkdirSync(v, { recursive: true, mode: 0o700 });
  for (const f of ['0000000a', '0000000b.Ab12Cd']) fs.writeFileSync(path.join(v, f), 'x'.repeat(500));
  age(path.join(dir, key), used);
  return v;
};
const key = (c) => c.repeat(16);

test('K8: past the cap the kits used longest ago go, whole, and never the one that trims', { skip }, () => {
  const home = newHome(), dir = path.join(home, ...FOLDER);
  trim(home, 0); // makes the trimmer's kit
  const own = kitIn(dir, keyOf(trimmer), 90 * DAY), a = kitIn(dir, key('a'), 3 * DAY), b = kitIn(dir, key('b'), 2 * DAY), c = kitIn(dir, key('c'), DAY / 2);
  age(path.join(c, '0000000a'), 400 * DAY); // written long ago, used today
  assert.deepEqual(trim(home, 4000), { freed: 0, failed: [] }, 'under the cap nothing goes');
  assert.deepEqual(trim(home, 2000), { freed: 2000, failed: [] });
  assert.deepEqual([own, a, b, c].map((v) => under(v).length), [2, 0, 0, 2]);
  assert.deepEqual(trim(home, 0), { freed: 1000, failed: [] });
  assert.equal(under(own).length, 2, 'its own stay, even over the cap');
  age(path.join(dir, key('a')), 2 * DAY);
  trim(home, 0);
  assert.deepEqual(fs.readdirSync(dir).sort(), [key('a'), key('b'), key('c'), keyOf(trimmer)].sort(), 'an emptied kit\'s folder stays, for a start that just checked it');
});

test('K9: the trim takes only what the cache makes, in the folder it checked, and says what it could not do', { skip }, () => {
  const home = newHome(), dir = path.join(home, ...FOLDER), out = path.join(tmp, 'kept-outside');
  const v = kitIn(dir, key('a'), 3 * DAY), far = kitIn(path.join(out, 'devteam', 'compile'), key('a'), 3 * DAY);
  const put = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 }); fs.writeFileSync(p, 'x'.repeat(500)); return p; };
  const kept = [path.join(v, 'notes.txt'), path.join(v, '0000000a.txt'), path.join(dir, key('a'), '0000000c'), path.join(dir, key('a'), 'src', '0000000c'), path.join(dir, '0000000c'), path.join(dir, 'mine', 'v24.1.0', '0000000c'), path.join(home, '.cache', 'devteam', '0000000c'), path.join(home, '.cache', 'other', '0000000c')].map(put);
  fs.symlinkSync(path.join(far, '0000000a'), path.join(v, '0000000d')); // links: to a file, a Node's folder, a kit's folder
  fs.symlinkSync(far, path.join(dir, key('a'), 'v24.2.0'));
  fs.symlinkSync(path.join(out, 'devteam', 'compile', key('a')), path.join(dir, key('b')));
  age(path.join(dir, key('a')), 3 * DAY);
  const loose = kitIn(dir, key('c'), 3 * DAY);
  fs.chmodSync(path.join(dir, key('c')), 0o755);
  for (const [p, m] of [[dir, 0o755], [path.dirname(dir), 0o750]]) {
    fs.chmodSync(p, m);
    assert.deepEqual(trim(home, 0), { freed: 0, failed: [] }, 'a folder that is not 0700 is not read');
    fs.chmodSync(p, 0o700);
  }
  assert.deepEqual(trim(home, 0), { freed: 1000, failed: [] });
  for (const p of kept) assert.ok(fs.existsSync(p), p);
  assert.equal(under(far).length, 2, 'nothing behind a link');
  assert.equal(under(loose).length, 2, 'nor in a kit\'s folder that is not 0700');
  // the entry's rules for what is above, and whose it is
  const full = newHome(), fdir = path.join(full, ...FOLDER), f = kitIn(fdir, key('a'), 3 * DAY), none = { freed: 0, failed: [] };
  for (const [p, m] of [[full, 0o777], [path.join(full, '.cache'), 0o770], [path.join(full, '.cache'), 0o702]]) {
    fs.chmodSync(p, m);
    assert.deepEqual(trim(full, 0), none, `${path.relative(home, p)} is ${m.toString(8)}`);
    fs.chmodSync(p, 0o755);
  }
  for (const p of [full, path.join(full, '.cache'), path.join(full, '.cache', 'devteam'), fdir, path.join(fdir, key('a'))]) assert.deepEqual(trim(full, 0, {}, other(p)), none, `${p} is another user's`);
  const xdg = path.join(full, 'open', 'cache');
  kitIn(path.join(xdg, 'devteam', 'compile'), key('b'), 3 * DAY);
  fs.chmodSync(path.join(full, 'open'), 0o777);
  fs.chmodSync(path.join(full, '.cache'), 0o777);
  assert.deepEqual(trim(full, 0, { XDG_CACHE_HOME: xdg }), none, 'a folder between HOME and XDG_CACHE_HOME is open');
  assert.equal(under(f).length, 2);
  // XDG_CACHE_HOME at HOME itself, and beside it with a name that starts with HOME's: neither is inside, so nothing goes (kit-1897)
  const edge = newHome(), beside = path.join(`${edge}x`, 'c');
  const atHome = kitIn(path.join(edge, 'devteam', 'compile'), key('a'), 3 * DAY), atSide = kitIn(path.join(beside, 'devteam', 'compile'), key('a'), 3 * DAY);
  assert.deepEqual({ home: trim(edge, 0, { XDG_CACHE_HOME: edge }), beside: trim(edge, 0, { XDG_CACHE_HOME: beside }) }, { home: none, beside: none });
  assert.deepEqual([atHome, atSide].map((p) => under(p).length), [2, 2]);
  // a relative HOME: the entry keeps no cache then, so the trim takes nothing, even from an absolute XDG_CACHE_HOME inside it (kit-1897)
  const rel = newHome(), relCache = path.join(rel, 'c'), relKit = kitIn(path.join(relCache, 'devteam', 'compile'), key('a'), 3 * DAY);
  assert.deepEqual(trim(path.relative(trimmer, rel), 0, { XDG_CACHE_HOME: relCache }), none, 'a relative HOME');
  assert.equal(under(relKit).length, 2);
  const toHome = path.join(tmp, 'trim-home-link'), led = newHome(), ledTo = kitIn(path.join(led, ...FOLDER), key('a'), 3 * DAY);
  fs.symlinkSync(led, toHome);
  assert.deepEqual(trim(toHome, 0), { freed: 1000, failed: [] }, 'a HOME that is a link');
  assert.deepEqual(under(ledTo), []);
  // a link at devteam, then at compile, to this user's 0700 folders outside HOME: nothing behind it goes
  for (const at of ['devteam', 'compile']) {
    const lh = newHome(), away = path.join(tmp, `linked-${at}`), cache = path.join(lh, '.cache');
    const v2 = kitIn(at === 'devteam' ? path.join(away, 'compile') : away, key('a'), 3 * DAY);
    fs.mkdirSync(at === 'devteam' ? cache : path.join(cache, 'devteam'), { recursive: true, mode: 0o700 });
    fs.symlinkSync(away, path.join(cache, ...(at === 'devteam' ? ['devteam'] : ['devteam', 'compile'])));
    assert.deepEqual(trim(lh, 0), { freed: 0, failed: [] }, `a link at ${at}`);
    assert.equal(under(v2).length, 2, `nothing behind the link at ${at}`);
  }
  // a ~/.cache that leads out of HOME, and an XDG_CACHE_HOME outside it
  const linked = newHome();
  fs.symlinkSync(out, path.join(linked, '.cache'));
  assert.deepEqual(trim(linked, 0, { XDG_CACHE_HOME: out }), { freed: 0, failed: [] });
  assert.equal(under(far).length, 2);
  if (!process.getuid?.()) return; // root may do anything
  const stuck = newHome(), s = kitIn(path.join(stuck, ...FOLDER), key('a'), 3 * DAY);
  fs.chmodSync(s, 0o500);
  const r = trim(stuck, 0);
  fs.chmodSync(s, 0o700);
  assert.equal(r.freed, 0);
  assert.equal(r.failed.length, 2);
  assert.match(r.failed[0], /EACCES/);
});

test('K10: the daily prune alone trims, and says a failure without failing', { skip }, () => {
  const all = fs.readdirSync(LIBDIR, { recursive: true }).filter((x) => x.endsWith('.mjs')).map((x) => fs.readFileSync(path.join(LIBDIR, x), 'utf8')).join('\n');
  const fns = [...all.matchAll(/^export (?:async )?function (\w+)\([\s\S]*?^}/gm)];
  assert.deepEqual(fns.filter((m) => m[1] !== 'compileCacheTrim' && m[0].includes('compileCacheTrim(')).map((m) => m[1]), ['pruneDutyRun']);
  assert.ok(!/compileCacheTrim\(/.test(fs.readFileSync(path.join(TREE, SCRIPTS, 'cli.mjs'), 'utf8')), 'not in the entry');
  // pruneDutyRun's own text, everything it calls a stand-in
  const duty = fns.find((m) => m[1] === 'pruneDutyRun')[0].replace('export ', '');
  const ran = (cc) => {
    const said = [], did = [];
    const stubs = { withLock: (f, fn) => fn(), pruneDutyGoing: () => null, pruneRun: () => ({ totals: {} }), compileCacheTrim: () => cc, out: (s) => said.push(s), pruneLogAct: (s) => said.push(s), pruneWriteState: () => did.push('state'), plural: (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`, pruneShort: String, readJson: () => ({ pid: process.pid }), fs: { rmSync: () => did.push('lock') } };
    const env = new Proxy(stubs, { has: (_, k) => typeof k === 'string' && !(k in globalThis), get: (t, k) => (k === Symbol.unscopables ? undefined : t[k] ?? (() => '')) });
    new Function('env', `with (env) { ${duty}\npruneDutyRun(); }`)(env);
    assert.deepEqual(did, ['state', 'lock'], 'the run ends as it did');
    return said;
  };
  assert.ok(ran({ freed: 0, failed: [] }).every((s) => !s.includes('compiled code')), 'nothing to say');
  assert.deepEqual(ran({ freed: 3 << 20, failed: [] }).map((s) => /compiled code: .*/.exec(s)?.[0]), Array(2).fill('compiled code: 3 MiB dropped'));
  assert.deepEqual(ran({ freed: 3 << 20, failed: ['EACCES: no', 'x'] }).map((s) => /compiled code: .*/.exec(s)?.[0]), Array(2).fill('compiled code: 3 MiB dropped, 2 failures, first: EACCES: no'));
});

test('K11: a start notes the day in its kit\'s folder, at most once a day, and the trim finds what a start made', { skip: cached }, () => {
  for (const xdg of [false, true]) {
    const home = newHome(), env = xdg ? { XDG_CACHE_HOME: path.join(home, 'c') } : {};
    if (xdg) fs.mkdirSync(env.XDG_CACHE_HOME, { mode: 0o700 });
    const { on } = cacheStart(same(), home, { env }), mine = path.dirname(on);
    const used = () => Math.round((Date.now() - fs.statSync(mine).mtimeMs) / 1000 / 3600);
    for (const [was, now] of [[23, 23], [25, 0], [-48, 0]]) {
      age(mine, was * 3600);
      cacheStart(same(), home, { env });
      assert.equal(Math.abs(used() - now) < 1, true, `last used ${was} hours ago, a start leaves it at ${used()}`);
    }
    assert.ok(under(on).length > 50);
    const r = trim(home, 0, env);
    assert.ok(r.freed > 1e6 && !r.failed.length, JSON.stringify(r));
    assert.deepEqual(under(mine), []);
    const again = cacheStart(same(), home, { env });
    assert.equal(again.status, 0, again.stderr);
    assert.ok(under(again.on).length > 50, 'compiled and kept again');
  }
});
