// A dashboard, its hub and a preview's relay read every header of a request (kit-1398): how many
// there are never hides one from a guard, and Node's limit on their total size still holds.
// Each test's guard header comes last, so its answer shows the whole head was read.
// Ports: +0/+1..25 lib/kit.mjs's; +62..79 the laptop's relays (DEVTEAM_RELAY_PORTS)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { PORTS, dashboardOnFreePort, threadsFixture, until } from './lib/kit.mjs';
import { fakeApp } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MANY = Array(1500).fill('a:1');
// Node counts the bytes of names and values: MANY is 3,000 of them, so either part alone is under the limit
const TOO_BIG = [...MANY, `b: ${'v'.repeat(http.maxHeaderSize - 2000)}`];
// A GET by hand (fetch joins headers of one name into one): its status and body.
const get = (port, route, headers) => new Promise((resolve, reject) => {
  const c = net.connect(port, '127.0.0.1', () => c.write(`${[`GET ${route} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Connection: close', ...headers].join('\r\n')}\r\n\r\n`));
  let got = '';
  c.setTimeout(60000, () => c.destroy(new Error(`no answer from ${port}${route}`)));
  c.on('data', (d) => { got += d; });
  c.on('error', reject);
  c.on('close', () => resolve({ status: Number(/^HTTP\/1\.1 (\d+)/.exec(got)?.[1]), body: got.slice(got.indexOf('\r\n\r\n') + 4) }));
});

const at = {};
const undo = [];
before(async () => {
  const F = threadsFixture('all-headers');
  undo.push(() => F.done());
  const app = await fakeApp();
  undo.push(() => app.close());
  const name = /preview (\S+) /.exec(F.sup(['preview', String(app.port), '--label', 'headers']))[1];
  const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_RELAY_PORTS: `${PORTS + 62}-${PORTS + 79}` }));
  undo.push(() => dash.stop());
  const hub = Number(F.env({}).DEVTEAM_HUB_PORT);
  // this dashboard's own hub, by its log: another session's could hold the port, and answer there
  const logged = () => { try { return cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/dashboard.log'), 'utf8'); } catch { return ''; } };
  await until(() => logged().includes(`hub on http://127.0.0.1:${hub}\n`), `this dashboard's hub on ${hub}`);
  const view = JSON.parse((await (await fetch(`http://127.0.0.1:${port}/api/view?kind=preview&name=${name}`)).text()));
  Object.assign(at, { dashboard: port, hub, relay: Number(new URL(view.origin).port) });
});
after(async () => { for (const f of undo.reverse()) await f(); });

for (const [who, route, guarded, says] of [
  ['dashboard', '/api/hello', 'x-devteam-relay: 1', /not through a preview relay/],
  ['hub', '/instances.json', 'sec-fetch-site: cross-site', /the list is for the hub's own page/],
  ['relay', '/', 'service-worker: script', /no service workers on a preview/],
]) {
  test(`the ${who} reads every header of a request, up to Node's limit on their size`, async () => {
    const last = await get(at[who], route, [...MANY, guarded]);
    assert.equal(last.status, 403, `the ${who}'s guard reads a header after ${MANY.length} others`);
    assert.match(last.body, says);
    assert.equal((await get(at[who], route, MANY)).status, 200, `the ${who} answers that many headers without it`);
    assert.equal((await get(at[who], route, [...TOO_BIG, guarded])).status, 431, `the ${who} refuses headers over ${http.maxHeaderSize} bytes in all`);
  });
}
