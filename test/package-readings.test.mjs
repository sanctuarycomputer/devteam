// The kit knows itself when it runs from the package (kit-1750). In the package devteam.mjs is a
// launcher, the program is cli.mjs and its code is in scripts/lib/, so the machine's memory and health
// readings, the cleaner's list of kit processes and its kit-poll count name a process running the
// kit's cli.mjs (a checkout's or an install's docs/devteam/scripts/cli.mjs, or the box image's
// /opt/devteam/cli.mjs) as the kit's, as they name devteam.mjs, and another program's cli.mjs as
// before. The parts run alone, cut from the source (in the split tree, the CLI's source as the tree's
// modules hold it). The kept thread parse (run/cache/thread-lines.json) is keyed by all the kit's code,
// so a change to the file holding the thread parse is never served the old parse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit, threadsFixture } from './lib/kit.mjs';
import { regionOf } from './fixtures/box-health/contract/check.mjs';
import { cliRead } from './lib/cli-source.mjs';

const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts', 'devteam.mjs'), 'utf8');
// a top-level declaration's text: a function to its closing brace at the margin, a const to its line's
// end (a const among others on one line: that line)
function decl(name) {
  const m = new RegExp(`^(?:function ${name}\\(|const (?:[^=\\n]+=[^\\n]*, )?${name} = )`, 'm').exec(src);
  assert.ok(m, `${name} is declared at the top level`);
  const rest = src.slice(m.index);
  return rest.startsWith('function') ? rest.slice(0, rest.indexOf('\n}\n') + 2) : rest.slice(0, rest.indexOf('\n') + 1);
}
// each part as a function, cut when first called, so a part missing fails only the tests that call it
const load = (code, names = {}) => new Function(...Object.keys(names), `'use strict';\n${code}`)(...Object.values(names));
const lazy = (make) => { let f; return (...a) => (f ??= make())(...a); };
const memory = () => regionOf('box-memory', src);
const memoryClassify = lazy(() => load(`${memory()}\nreturn memoryClassify;`));
const procClassify = lazy(() => load(`${['box-memory', 'box-health-contract', 'box-health-sampler', 'box-health-processes'].map((n) => regionOf(n, src)).join('\n')}\nreturn procClassify;`,
  { fs, path, Buffer, process: { env: {}, pid: 4242, memoryUsage: { rss: () => 0 } } }));
const pruneOwn = lazy(() => load(`${memory()}\n${decl('pruneOwn')}\nreturn pruneOwn;`));
const pruneKitPollFindings = lazy(() => load(`${memory()}\n${decl('pruneKitPollFindings')}\nreturn pruneKitPollFindings;`,
  { pruneFinding: (rule, o) => ({ class: rule.id, ...o }), pruneRule: (id) => ({ id }), pruneGb: (n) => `${n} B` }));
// pruneProcs with what it reads: this machine's /proc, through the real fs and process
const pruneProcs = lazy(() => load(`${['box-memory', 'box-health-contract', 'box-health-sampler', 'box-health-processes'].map((n) => regionOf(n, src)).join('\n')}
${['readText', 'pruneProcRead', 'PRUNE_CMDLINE_MAX', 'pruneOwn', 'pruneProcs'].map(decl).join('\n')}\nreturn pruneProcs;`, { fs, path, Buffer, process }));

// the kit's program as each layout runs it, the launcher as before, and other programs called cli.mjs
const KIT = {
  checkout: '/p/docs/devteam/scripts/cli.mjs',
  install: '/p/docs/devteam/.kit/1.2.3-0123456789ab/node_modules/@sanctuarycomputer/devteam/docs/devteam/scripts/cli.mjs',
  image: '/opt/devteam/cli.mjs',
  'image copy': '/opt/devteam/kit/scripts/cli.mjs',
  relative: 'docs/devteam/scripts/cli.mjs',
  launcher: '/p/docs/devteam/scripts/devteam.mjs',
};
const OTHER = ['/home/u/app/cli.mjs', '/home/u/app/node_modules/some-tool/cli.mjs', 'cli.mjs', '/opt/other/cli.mjs', '/opt/devteam/kit/cli.mjs', '/opt/devteam/other/cli.mjs', '/p/docs/devteam/scripts/cli.mjs.bak', '/p/docs/devteam/scripts/xcli.mjs'];
const COMMANDS = new Set(['dashboard', 'hub', 'gate', 'status']);

test('the memory reading names a process running the kit\'s cli.mjs as the kit\'s, with its subcommand (hub/memory.mjs)', () => {
  for (const [where, script] of Object.entries(KIT)) {
    assert.deepEqual(memoryClassify(['node', script, 'dashboard'], COMMANDS), { kind: 'devteam', subcommand: 'dashboard' }, `${where}: ${script}`);
    assert.deepEqual(memoryClassify(['/usr/local/bin/node', '--max-old-space-size=512', script, 'hub'], COMMANDS), { kind: 'devteam', subcommand: 'hub' }, `${where} with a node option`);
    assert.deepEqual(memoryClassify(['node', script, 'not-a-command'], COMMANDS), { kind: 'devteam' }, `${where}, no known subcommand`);
  }
});

test('the health reading counts a kit cli.mjs as the kit\'s own, and its gate as test work (hub/health.mjs)', () => {
  for (const [where, script] of Object.entries(KIT)) {
    assert.equal(procClassify(['node', script, 'dashboard']).own, true, `${where} is the kit's own: ${script}`);
    assert.equal(procClassify(['node', script, 'dashboard']).kind, null, `${where} is not plain node`);
    assert.equal(procClassify(['node', script, 'gate', 'test', '--', 'npm', 'test']).test, true, `${where} gate is test work`);
    assert.equal(procClassify(['node', script, 'status']).test, false, `${where} status is not test work`);
  }
});

test('the cleaner\'s list of kit processes holds a kit cli.mjs, as it holds devteam.mjs and gateway.mjs (machine-prune)', () => {
  for (const [where, script] of Object.entries(KIT)) assert.equal(pruneOwn(['node', script, 'sensor', 'stream', 's1']), true, `${where}: ${script}`);
  assert.equal(pruneOwn(['/usr/local/bin/node', '/opt/devteam/gateway.mjs']), true, 'the gateway as before');
  assert.equal(pruneOwn(['node', 'a.mjs']), false, 'any other node program as before');
});

test('the cleaner reads a running kit cli.mjs as the kit\'s own, and another program\'s cli.mjs as before (machine-prune, pruneProcs)', { skip: process.platform === 'linux' && fs.existsSync('/proc/self/stat') ? false : 'pruneProcs reads /proc' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-readings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const idle = 'setInterval(() => {}, 1000);\n';
  const files = { kit: path.join(dir, 'p/docs/devteam/scripts/cli.mjs'), other: path.join(dir, 'app/cli.mjs') };
  for (const f of Object.values(files)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, idle); }
  const kids = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, spawn(process.execPath, [f, 'status'], { stdio: 'ignore' })]));
  t.after(() => { for (const c of Object.values(kids)) c.kill('SIGKILL'); });
  await Promise.all(Object.values(kids).map((c) => new Promise((res, rej) => { c.once('spawn', res); c.once('error', rej); })));
  // a started child execs node: wait until each one's command line names its file, at most 10 s
  const named = () => Object.entries(kids).every(([k, c]) => { try { return cliRead(fs.readFileSync, fs, `/proc/${c.pid}/cmdline`, 'utf8').includes(files[k]); } catch { return false; } });
  for (let i = 0; i < 200 && !named(); i++) await new Promise((res) => setTimeout(res, 50));
  const procs = pruneProcs(0);
  assert.ok(procs, 'pruneProcs reads /proc here');
  assert.equal(procs.get(kids.kit.pid)?.kind, 'own', `a running ${files.kit} status is the kit's own`);
  assert.equal(procs.get(kids.other.pid)?.kind, null, `a running ${files.other} status is no kind, as before`);
});

test('kit-poll counts the kit\'s cli.mjs commands with the launcher\'s (machine-prune)', () => {
  const at = (n, script, sub, from = 0) => Array.from({ length: n }, (_, k) => [from + k, { pid: from + k, kind: 'own', args: ['node', script, sub], cwd: '/p', rss: 1000 }]);
  const x = (procs) => ({ procs: new Map(procs), mine: new Set(), placeOf: () => ({ root: '/p', project: 'p' }), supervisorOf: () => 'sup' });
  for (const [where, script] of Object.entries(KIT)) {
    const f = pruneKitPollFindings(x(at(7, script, 'status')));
    assert.equal(f.length, 1, `seven ${where} status commands at once are polling`);
    assert.equal(f[0].rss, 7000, `${where}: their memory together`);
  }
  // three launchers and four of the cli.mjs commands the kit starts: one count of seven
  const mixed = pruneKitPollFindings(x([...at(3, KIT.launcher, 'status'), ...at(4, KIT.checkout, 'status', 10)]));
  assert.deepEqual(mixed.map((g) => g.what), ['7 devteam.mjs status'], 'launchers and cli.mjs together');
  assert.equal(pruneKitPollFindings(x(at(6, KIT.checkout, 'status'))).length, 0, 'six is work, not polling');
});

test('another program whose file is called cli.mjs is not taken for the kit', () => {
  for (const script of OTHER) {
    assert.deepEqual(memoryClassify(['node', script, 'dashboard'], COMMANDS), { kind: 'node' }, `memory: ${script}`);
    const c = procClassify(['node', script, 'gate']);
    assert.deepEqual({ own: c.own, kind: c.kind, test: c.test }, { own: false, kind: 'node', test: false }, `health: ${script}`);
    assert.equal(pruneOwn(['node', script, 'status']), false, `cleaner: ${script}`);
    const procs = new Map(Array.from({ length: 7 }, (_, k) => [k, { pid: k, kind: 'own', args: ['node', script, 'status'], cwd: '/p', rss: 1 }]));
    assert.equal(pruneKitPollFindings({ procs, mine: new Set(), placeOf: () => null, supervisorOf: () => null }).length, 0, `kit-poll: ${script}`);
  }
});

test('no rule starts stopping anything: the rules the kit\'s processes reach only report, and every stopping rule is as before', () => {
  // the rules of PRUNE_RULES as the source declares them, { id: safe }
  const from = src.indexOf('const PRUNE_RULES = [');
  const table = src.slice(from, src.indexOf('\n];\n', from));
  const rules = Object.fromEntries([...table.matchAll(/\{ id: '([\w-]+)', group: '\w', safe: (true|false)\b/g)].map((m) => [m[1], m[2] === 'true']));
  assert.equal(Object.keys(rules).length, (table.match(/\{ id: '/g) ?? []).length, 'every rule is read with its safe');
  assert.equal(rules['kit-poll'], false, 'kit-poll only reports');
  assert.equal(rules['sensor-stale'], false, 'sensor-stale, the one finding an own process gets, only reports');
  const stopping = Object.keys(rules).filter((id) => rules[id]).sort();
  assert.deepEqual(stopping, STOPPING, 'the rules that may stop or remove something are the ones main had');
  // a kit process is left out of every stray rule; one that was the kit's before still is
  for (const w of [['node', KIT.launcher, 'hub'], ['node', '/k/devteam.mjs', 'dashboard'], ['node', '/opt/devteam/gateway.mjs']]) {
    assert.equal(pruneOwn(w), true, w.join(' '));
    assert.equal(procClassify(w).own, true, w.join(' '));
  }
});
// the rules main had that may stop or remove something (safe: true), before kit-1750
const STOPPING = ['browser-profile-stale', 'cache-gh-logs', 'cache-npx', 'cache-tool-old', 'devteam-litter', 'kit-test-leak', 'log-rotated', 'scratch-stale', 'temp-ephemeral', 'tmux-leak', 'watchman-root'];

test('a change to the kit file that holds the thread parse is never served the old parse (log-sync)', (t) => {
  const F = threadsFixture('readings');
  t.after(() => F.done());
  const store = path.join(F.old, 'docs/devteam/run/cache/thread-lines.json');
  const id = F.owner(['thread', 'new', '--', 'The words as written']).split('\n')[0].trim();
  const words = () => JSON.parse(F.owner(['thread', 'show', id, '--json'])).turns.map((u) => u.text);
  assert.deepEqual(words(), ['The words as written']);
  const kept = JSON.parse(cliRead(fs.readFileSync, fs, store, 'utf8'));
  // the kept parse, changed as an older kit's parse could differ: while the kit is the same it is served
  const turn = Object.values(kept.files).flatMap((e) => e.lines).find((l) => l.text === 'The words as written');
  assert.ok(turn, 'the turn is in the kept parse');
  turn.text = 'An old parse';
  fs.writeFileSync(store, JSON.stringify(kept));
  assert.deepEqual(words(), ['An old parse'], 'the kept parse is what show reads while the kit is the same');
  // a kit update to the file holding the thread parse: devteam.mjs at the source, a lib/ module in the package
  const scripts = path.join(F.old, 'docs/devteam/scripts');
  const files = fs.readdirSync(scripts, { recursive: true }).filter((f) => f.endsWith('.mjs')).map((f) => path.join(scripts, f));
  const parser = files.filter((f) => /^(?:export )?function threadParsed\(/m.test(cliRead(fs.readFileSync, fs, f, 'utf8')));
  assert.equal(parser.length, 1, `one kit file holds the thread parse: ${parser.join(', ')}`);
  fs.appendFileSync(parser[0], '\n// a kit update\n');
  assert.deepEqual(words(), ['The words as written'], `after a change to ${path.relative(scripts, parser[0])}, the thread is read again`);
  assert.notEqual(JSON.parse(cliRead(fs.readFileSync, fs, store, 'utf8')).kit, kept.kit, 'the kept parse is keyed anew');
});
