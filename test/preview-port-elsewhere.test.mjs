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
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture } from './lib/kit.mjs';

const kitFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const kitSrc = fs.readFileSync(kitFile, 'utf8');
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
].join('\n');

// A hub that lists what it is told, on a port the system gives.
async function standInHub(instances) {
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ hub: 1, instances })); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, close: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } };
}
const here = fs.realpathSync(os.tmpdir());
// The cut functions, with this checkout at `here`, its own records `recs`, every port free unless
// `busy` holds it, and a box serving previews unless `laptop`. What they write to stderr is in `said`.
function kit(hubPort, { recs = [], busy = [], laptop = false } = {}) {
  const said = [];
  const ctx = vm.createContext({
    fs, http, crypto, setTimeout, clearTimeout, mainRoot: here, HUB_PORT: hubPort,
    process: { stderr: { write: (s) => said.push(s) } },
    readPreviews: () => recs, previewPortOk: () => true, portFree: async (p) => !busy.includes(p),
    previewServed: () => !laptop, browserTestEnv: () => undefined, removePreview: () => {},
    die: (m) => { throw new Error(m); },
  });
  return { said, ...vm.runInContext(`${SRC}\n;({ previewElsewhere, previewPickPort, previewPortNotElsewhere, browserRetryPort })`, ctx) };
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
