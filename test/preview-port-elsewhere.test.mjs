// A preview never picks a port another instance on the machine lists (the gateway serves no port two
// instances list, so a down server's port is still not free), and an explicit one another lists is
// refused. previewElsewhere, previewPickPort and previewPortNotElsewhere are cut out of devteam.mjs and
// run under node:vm against a stand-in hub's /instances.json: no tmux, no dashboard, no real hub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const kitFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
const kitSrc = fs.readFileSync(kitFile, 'utf8');
const cut = (from, to) => {
  const i = kitSrc.indexOf(from), j = kitSrc.indexOf(to, i);
  assert.ok(i >= 0 && j > i, `${from} … ${to} in devteam.mjs`);
  return kitSrc.slice(i, j);
};
const SRC = [
  cut('function previewElsewhere(', '// The name this (project, session, label) goes by here'),
  cut('async function previewPortNotElsewhere(', '// What other instances on this machine list'),
  cut('const PREVIEW_PICK = ', '// Launch, wait, and say how it went'),
].join('\n');

// A hub that lists what it is told, on a port the system gives.
async function standInHub(instances) {
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ hub: 1, instances })); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, close: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } };
}
const here = fs.realpathSync(os.tmpdir());
// The cut functions, with this checkout at `here`, its own records `recs`, and every port free unless `busy` holds it.
function kit(hubPort, { recs = [], busy = [] } = {}) {
  const ctx = vm.createContext({
    fs, http, setTimeout, clearTimeout, mainRoot: here, HUB_PORT: hubPort,
    readPreviews: () => recs, previewPortOk: () => true, portFree: async (p) => !busy.includes(p),
    die: (m) => { throw new Error(m); },
  });
  return vm.runInContext(`${SRC}\n;({ previewElsewhere, previewPickPort, previewPortNotElsewhere })`, ctx);
}
const inst = (root, previews) => ({ devteam: 1, root, port: 4999, previews });

test('previewPickPort passes over a port another instance lists, even with nothing answering on it', async (t) => {
  const hub = await standInHub([
    inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'a' }, { name: 'quiet-otter', port: 4401 }]),
    inst(here, [{ name: 'mine-only', port: 4402 }]), // this checkout's own listing is no clash
  ]);
  t.after(() => hub.close());
  const k = kit(hub.port);
  assert.equal(await k.previewPickPort('hearty-pepper'), 4402, 'the lowest port no other instance lists');
  assert.equal(await kit(hub.port, { recs: [{ name: 'other-here', port: 4402 }] }).previewPickPort('hearty-pepper'), 4403, "and this checkout's own other records still count");
  assert.equal(await kit(hub.port, { busy: [4402] }).previewPickPort('hearty-pepper'), 4403, 'and a port something answers on');
});

test("previewElsewhere: the hub's list is agent-written, so only integer ports in range count; no hub is no clash", async (t) => {
  const hub = await standInHub([
    inst('/elsewhere/a', [{ name: 'str-port', port: '4400' }, { name: 'low-port', port: 80 }, { name: 'high-port', port: 70000 }, { name: 'frac-port', port: 4400.5 }, { name: 'ok-port', port: 4405, project: 'x'.repeat(100) }]),
    { root: '/elsewhere/b', previews: 'nope' },
  ]);
  t.after(() => hub.close());
  const { names, ports } = await kit(hub.port).previewElsewhere();
  assert.deepEqual([...ports.keys()], [4405]);
  assert.equal(ports.get(4405).name, 'ok-port');
  assert.equal(ports.get(4405).project.length, 63, 'capped');
  assert.ok(names.has('str-port'), 'a name still counts for the name pick');
  assert.equal(await kit(hub.port).previewPickPort('x'), 4400, 'a port written as a string is no port');
  await hub.close();
  const gone = await kit(hub.port).previewElsewhere();
  assert.deepEqual([gone.names.size, gone.ports.size], [0, 0], 'no hub: nothing elsewhere');
});

test('an explicit port another instance lists is refused, naming its preview and how to free it', async (t) => {
  const hub = await standInHub([inst('/elsewhere/a', [{ name: 'crimson-coyote', port: 4400, project: 'alpha' }])]);
  t.after(() => hub.close());
  const k = kit(hub.port);
  await assert.rejects(k.previewPortNotElsewhere(4400), /port 4400 is alpha's preview crimson-coyote, and the box serves no port two projects list; pick another port, or run devteam\.mjs preview stop crimson-coyote in that project first/);
  await k.previewPortNotElsewhere(4401);
});
