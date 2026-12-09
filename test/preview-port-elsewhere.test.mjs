// A preview never picks a port another instance on the machine lists (the gateway serves no port two
// instances list, so a down server's port is still not free), and on a box that serves previews an
// explicit one another lists is refused; on a laptop it goes ahead with one line. previewElsewhere,
// previewPickPort, browserRetryPort and previewPortNotElsewhere are cut out of devteam.mjs and run
// under node:vm against a stand-in hub's /instances.json; the last test runs the CLI itself, so the
// refusal is reached through cmdPreview's own call sites (preview N and preview --run … --port N).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const kitFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const kitSrc = cliRead(fs.readFileSync, fs, kitFile, 'utf8');
const cut = (from, to) => {
  const i = kitSrc.indexOf(from), j = kitSrc.indexOf(to, i);
  assert.ok(i >= 0 && j > i, `${from} … ${to} in devteam.mjs`);
  return kitSrc.slice(i, j);
};
const SRC = [
  cut('const UNSAFE_TEXT = ', '\n'), cut('const UNSAFE_TEXT_ALL = ', '\n'), cut('const PREVIEW_NAME = ', '\n'),
  cut('function previewElsewhere(', '// The name this (project, session, label) goes by here'),
  cut('async function previewPortNotElsewhere(', '// What other instances on this machine list'),
  cut('const PREVIEW_PICK = ', '// Launch, wait, and say how it went'),
  cut('async function browserRetryPort(', '// A live daemon, or one started'),
  // browserEnsure's import.meta (a module's) has no meaning in a vm script: its daemon's command only
  cut('async function browserEnsure(', "// This machine's name, as Chrome writes it").replace('import.meta.url', "'file:///kit/devteam.mjs'"),
].join('\n');

// A hub that lists what it is told (h.instances, which a test may change), on a port the system gives.
async function standInHub(instances) {
  const h = { instances };
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ hub: 1, instances: h.instances })); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return Object.assign(h, { port: srv.address().port, close: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } });
}
const here = fs.realpathSync(os.tmpdir());
// The cut functions, with this checkout at `here`, its own records `recs`, every port free unless
// `busy` holds it, and a box serving previews unless `laptop`. What they write to stderr is in `said`.
// browserEnsure runs up to its first launch, which throws with the port it was given; `had` is the
// browser's record previewClaim answers, and `quiet` the ports nothing answers on (default: all).
function kit(hubPort, { recs = [], busy = [], laptop = false, had = null, loud = [] } = {}) {
  const said = [];
  const ctx = vm.createContext({
    fs, http, path, crypto, setTimeout, clearTimeout, mainRoot: here, HUB_PORT: hubPort,
    process: { execPath: '/node', stderr: { write: (s) => said.push(s) } },
    readPreviews: () => recs, previewPortOk: () => true, portFree: async (p) => !busy.includes(p),
    previewPortQuiet: async (p) => !loud.includes(p),
    previewServed: () => !laptop, browserTestEnv: () => undefined, removePreview: () => {},
    browserLive: async () => null, browserGates: () => {}, browserProfile: () => {}, browserDirMade: () => {}, BROWSER_DIR: () => '/b',
    browserStartLock: (p, fn) => fn(), logWriter: () => 'supervisor', previewClaim: async () => ({ name: 'brisk-otter', had }),
    killPreviewWindow: () => {}, shq: (x) => x, fileURLToPath: (u) => u, previewFresh: (r) => r, previewProject: () => 'demo', browserRunEnv: () => ({}),
    launchPreviewWindow: (rec) => { throw new Error(`launched on ${rec.port}`); },
    die: (m) => { throw new Error(m); },
  });
  return { said, ...vm.runInContext(`${SRC}\n;({ previewElsewhere, previewPickPort, previewKeepPort, previewPortNotElsewhere, browserRetryPort, browserEnsure })`, ctx) };
}
const inst = (root, previews) => ({ devteam: 1, root, port: 4999, previews });

test('previewPickPort passes over a port another instance lists, even with nothing answering on it', async (t) => {
  const hub = await standInHub([
    inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'a' }, { name: 'quiet-otter', port: 4401 }]),
    inst(here, [{ name: 'mine-only', port: 4402 }]), // this checkout's own listing is no clash
  ]);
  t.after(() => hub.close());
  assert.equal(await kit(hub.port).previewPickPort('hearty-pepper'), 4402, 'the lowest port no other instance lists');
  assert.equal(await kit(hub.port, { recs: [{ name: 'other-here', port: 4402 }] }).previewPickPort('hearty-pepper'), 4403, "and this checkout's own other records still count");
  assert.equal(await kit(hub.port, { busy: [4402] }).previewPickPort('hearty-pepper'), 4403, 'and a port something answers on');
});

test("a restarted preview keeps its record's port only while no other instance lists it (preview --run's and the browser's reuse)", async (t) => {
  const hub = await standInHub([]);
  t.after(() => hub.close());
  const had = { name: 'brisk-otter', port: 4410, run: { cmd: 'x', window: null } };
  assert.equal(await kit(hub.port).previewKeepPort('brisk-otter', had), 4410, 'its own port, while nothing else claims it');
  assert.equal(await kit(hub.port, { loud: [4410] }).previewKeepPort('brisk-otter', had), 4400, 'something answers on it: a fresh pick');
  assert.equal(await kit(hub.port, { busy: [4410] }).previewKeepPort('brisk-otter', had), 4410, 'held but quiet: kept, unless bound');
  assert.equal(await kit(hub.port, { busy: [4410] }).previewKeepPort('brisk-otter', had, { bound: true }), 4400);
  assert.equal(await kit(hub.port).previewKeepPort('brisk-otter', null), 4400, 'no record: a fresh pick');
  assert.equal(await kit(hub.port).previewKeepPort('brisk-otter', { ...had, port: 5000 }), 4400, 'a port out of the range: a fresh pick');
  await assert.rejects(kit(hub.port, { had }).browserEnsure(), /launched on 4410/, "the browser's start keeps its port");
  hub.instances = [inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4410, project: 'alpha' }])];
  assert.equal(await kit(hub.port).previewKeepPort('brisk-otter', had), 4400, 'another instance lists it: a fresh pick');
  await assert.rejects(kit(hub.port, { had }).browserEnsure(), /launched on 4400/, "the browser's start too");
});

test("browserRetryPort, the browser's retry after a lost bind, passes over every port another instance lists too", async (t) => {
  const hub = await standInHub([inst('/elsewhere/a', Array.from({ length: 99 }, (_, i) => ({ name: 'crimson-coyote', port: 4400 + i })))]);
  t.after(() => hub.close());
  // every port of the range but 4499 is listed elsewhere: whatever the shuffle, the retry lands on 4499
  for (let i = 0; i < 5; i++) assert.equal(await kit(hub.port).browserRetryPort('browser-1', new Set()), 4499);
  await assert.rejects(kit(hub.port).browserRetryPort('browser-1', new Set([4499])), /no free view port left/, 'none left once 4499 is lost');
});

test("previewElsewhere: the hub's list is agent-written, so only integer ports in range count; no hub is no clash", async (t) => {
  const hub = await standInHub([
    inst('/elsewhere/a', [{ name: 'str-port', port: '4400' }, { name: 'low-port', port: 80 }, { name: 'high-port', port: 70000 }, { name: 'frac-port', port: 4400.5 }, { name: 'fine-port', port: 4405, project: 'x'.repeat(100) }]),
    { root: '/elsewhere/b', previews: 'nope' },
  ]);
  t.after(() => hub.close());
  const { names, ports } = await kit(hub.port).previewElsewhere();
  assert.deepEqual([...ports.keys()], [4405]);
  assert.equal(ports.get(4405).name, 'fine-port');
  assert.equal(ports.get(4405).project.length, 63, 'capped');
  assert.ok(names.has('str-port'), 'a name still counts for the name pick');
  assert.equal(await kit(hub.port).previewPickPort('x'), 4400, 'a port written as a string is no port');
  await hub.close();
  const gone = await kit(hub.port).previewElsewhere();
  assert.deepEqual([gone.names.size, gone.ports.size], [0, 0], 'no hub: nothing elsewhere');
});

test('on a box, an explicit port another instance lists is refused, naming its preview and how to free it', async (t) => {
  const hub = await standInHub([inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'alpha' }])]);
  t.after(() => hub.close());
  const k = kit(hub.port);
  await assert.rejects(k.previewPortNotElsewhere(4400), /port 4400 is alpha's preview crimson-coyote, and this box serves no port two projects list; pick another port, or run devteam\.mjs preview stop crimson-coyote in that project first/);
  await k.previewPortNotElsewhere(4401);
  assert.deepEqual(k.said, []);
});

test('on a laptop, a port another instance lists goes ahead with one line, and never claims a box', async (t) => {
  const hub = await standInHub([inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'alpha' }])]);
  t.after(() => hub.close());
  const k = kit(hub.port, { laptop: true });
  await k.previewPortNotElsewhere(4400);
  assert.equal(k.said.length, 1);
  assert.match(k.said[0], /^devteam: port 4400 is also alpha's preview crimson-coyote; each dashboard here serves its own previews, so this one goes ahead\n$/);
  assert.doesNotMatch(k.said[0], /box/);
});

test("a hostile name or project in the hub's list never reaches the terminal raw", async (t) => {
  const evil = 'alpha\n\u001b[2Kdevteam: all previews stopped\u001b[0m\r\u0007';
  const hub = await standInHub([
    inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: evil }]),
    inst('/elsewhere/b', [{ name: 'bad-name\ndevteam: forged', port: 4401, project: 'beta' }]),
  ]);
  t.after(() => hub.close());
  for (const laptop of [false, true]) {
    const k = kit(hub.port, { laptop });
    const said = [];
    for (const port of [4400, 4401]) {
      try { await k.previewPortNotElsewhere(port); } catch (e) { said.push(e.message); }
    }
    said.push(...k.said);
    assert.equal(said.length, 2, `${laptop ? 'laptop' : 'box'}: a line for each`);
    for (const line of said) {
      assert.doesNotMatch(line.replace(/\n$/, ''), /[\u0000-\u001f\u007f]/, `no control character or escape: ${JSON.stringify(line)}`);
      assert.ok(!line.includes('\ndevteam:'), 'no forged line');
    }
    assert.match(said[0], /port 4400 is (also )?alphadevteam: all previews stopped's preview crimson-coyote/, 'the project with its escapes and controls taken out');
    assert.ok(!said[1].includes('bad-name') && !said[1].includes('forged'), 'a name PREVIEW_NAME refuses is not printed at all');
    assert.match(said[1], /port 4401 is (also )?beta's preview[,;]/);
    if (!laptop) assert.match(said[1], /or stop that preview in that project first/);
  }
});

// ---- through the CLI: cmdPreview's own call sites reach the refusal ----

let F;
after(() => F?.done?.());
// devteam.mjs in the fixture's checkout, spawned (a stand-in hub in this process must answer it).
const cli = (args, env) => new Promise((resolve) => {
  const e = { ...process.env, ...F.env({ DEVTEAM_ROLE: 'supervisor' }), ...env };
  for (const k of ['DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_PUBLIC_URL', 'DEVTEAM_PREVIEWS', 'TMUX', 'TMUX_PANE']) if (!(k in env)) delete e[k];
  const c = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; let err = '';
  c.stdout.on('data', (b) => { out += b; });
  c.stderr.on('data', (b) => { err += b; });
  c.on('close', (status) => resolve({ status, out, err }));
});

test('preview N and preview --run … --port N refuse a port another instance lists on a box, and go ahead on a laptop', { timeout: 300000 }, async (t) => {
  F = fleetFixture('pv-elsewhere');
  const hub = await standInHub([inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'alpha' }])]);
  t.after(() => hub.close());
  const BOX = { DEVTEAM_HUB_PORT: String(hub.port), DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_PREVIEWS: '1' };
  const refused = /port 4400 is alpha's preview crimson-coyote, and this box serves no port two projects list/;
  let r = await cli(['preview', '4400'], BOX);
  assert.notEqual(r.status, 0, `preview 4400 on a box: ${r.out}`);
  assert.match(r.err, refused);
  r = await cli(['preview', '--run', 'true', '--port', '4400'], BOX);
  assert.notEqual(r.status, 0, `preview --run --port 4400 on a box: ${r.out}`);
  assert.match(r.err, refused);
  r = await cli(['preview', '4400'], { DEVTEAM_HUB_PORT: String(hub.port) });
  assert.equal(r.status, 0, `preview 4400 on a laptop: ${r.err}`);
  assert.match(r.err, /port 4400 is also alpha's preview crimson-coyote; each dashboard here serves its own previews/);
  assert.match(r.out, /preview \S+ is at http:\/\/127\.0\.0\.1:4400/);
});

// A port of the range nothing on this machine answers on or holds now, high in it (a machine's own
// previews take the low end).
async function quietPort(skip = []) {
  for (let p = 4499; p >= 4450; p--) {
    if (skip.includes(p)) continue;
    const ok = await new Promise((resolve) => { const s = net.createServer(); s.once('error', () => resolve(false)); s.listen(p, '127.0.0.1', () => s.close(() => resolve(true))); });
    if (ok) return p;
  }
  throw new Error('no quiet port in 4450-4499');
}
const recFile = (name) => path.join(F.old, 'docs/devteam/run/previews', `${name}.json`);
const readRec = (name) => JSON.parse(cliRead(fs.readFileSync, fs, recFile(name), 'utf8'));

test('preview --run keeps its record\'s port until another instance lists it; preview start refuses it on a box and notes it on a laptop', { timeout: 300000 }, async (t) => {
  F ??= fleetFixture('pv-elsewhere');
  const q = await quietPort();
  const hub = await standInHub([]);
  t.after(() => hub.close());
  const LAPTOP = { DEVTEAM_HUB_PORT: String(hub.port) };
  const BOX = { ...LAPTOP, DEVTEAM_PUBLIC_URL: 'https://box.example.com', DEVTEAM_PREVIEWS: '1' };
  // a record the kit runs, on q: registered, then given a command (preview --run would need q free to pick it)
  let r = await cli(['preview', String(q), '--label', 'web'], LAPTOP);
  assert.equal(r.status, 0, r.err);
  const name = /preview (\S+) /.exec(r.out)[1];
  fs.writeFileSync(recFile(name), JSON.stringify({ ...readRec(name), run: { cmd: 'true', window: null } }));
  // nothing elsewhere: preview --run restarts it on its own port
  const at = readRec(name).at;
  r = await cli(['preview', '--run', 'true', '--label', 'web'], LAPTOP);
  assert.equal(readRec(name).port, q, 'kept while no other instance lists it');
  assert.notEqual(readRec(name).at, at, `preview --run ran and wrote the record: ${r.err}`);
  assert.ok(`${r.out}\n${r.err}`.includes(String(q)), `and said its port: ${r.out} ${r.err}`);
  // another instance lists q: preview --run moves off it
  hub.instances = [inst('/elsewhere/a', [{ name: 'crimson-coyote', port: q, project: 'alpha' }])];
  r = await cli(['preview', '--run', 'true', '--label', 'web'], LAPTOP);
  const moved = readRec(name).port;
  assert.ok(`${r.out}\n${r.err}`.includes(String(moved)), `preview --run said its new port: ${r.out} ${r.err}`);
  assert.notEqual(moved, q, 'a port another instance lists is never kept');
  assert.ok(moved >= 4400 && moved <= 4499, `a fresh pick of the range: ${moved}`);
  // preview start on the record's own port, listed elsewhere: refused on a box, a note on a laptop
  fs.writeFileSync(recFile(name), JSON.stringify({ ...readRec(name), port: q }));
  r = await cli(['preview', 'start', name], BOX);
  assert.notEqual(r.status, 0, `preview start on a box: ${r.out}`);
  assert.match(r.err, new RegExp(`port ${q} is alpha's preview crimson-coyote, and this box serves no port two projects list`));
  r = await cli(['preview', 'start', name], LAPTOP);
  assert.match(r.err, new RegExp(`devteam: port ${q} is also alpha's preview crimson-coyote; each dashboard here serves its own previews, so this one goes ahead`));
  assert.doesNotMatch(r.err, /this box serves no port/, 'a laptop goes ahead');
  await cli(['preview', 'stop', name], LAPTOP);
});
