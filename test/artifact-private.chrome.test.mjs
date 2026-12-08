// The gateway's confirm page with a private artifact on it (cloud/gateway.mjs, PAGES.publish), in
// headless Chrome at 1440 and 390 wide: the private one is greyed out, says "private: never
// published", has nothing to tick, and fits the width beside an ordinary one. A stand-in instance
// answers the kit's way: a manifest for hello, the 403 private refusal for plan.
// Run: node --test test/artifact-private.chrome.test.mjs (Node 22 or later, and Chrome)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
delete process.env.DEVTEAM_CLAIM_TOKEN;
// nothing here writes under the real ~/.devteam: a scratch HOME for this process and what it starts
const scratchHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-private-home-'));
process.env.HOME = scratchHome;
after(() => fs.rmSync(scratchHome, { recursive: true, force: true }));
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const STAND = PORTS + 1;
const GW = PORTS + 40;
const ORIGIN = `http://box.localhost:${GW}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-private-chrome-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const HELLO = { 'index.html': '<!doctype html><p>hello', 'artifact.json': '{"v":1,"title":"Hello","summary":"s","by":"supervisor"}' };

let gw, chrome, cookie, stand, hub;
before(async () => {
  if (!canDrive) return;
  stand = http.createServer((req, res) => {
    const reply = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body); };
    if (req.url === '/public-manifest/plan') return reply(403, JSON.stringify({ error: 'plan is private: never published', private: true, root: '/srv/alpha' }));
    if (req.url === '/public-manifest/hello') {
      const files = Object.fromEntries(Object.entries(HELLO).map(([rel, t]) => [rel, { sha256: hex(t), size: Buffer.byteLength(t), mode: '100644' }]));
      const tree = G.gitTreeId(Object.fromEntries(Object.entries(HELLO).map(([rel, t]) => [rel, { oid: G.gitBlobId(Buffer.from(t)), mode: '100644' }])));
      return reply(200, JSON.stringify({ public: 1, project: 'alpha', slug: 'hello', title: 'Hello', summary: 's', root: '/srv/alpha', tree, files }));
    }
    reply(404, '{"error":"not found"}');
  }).listen(STAND, '127.0.0.1');
  hub = http.createServer((req, res) => { req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ hub: 1, instances: [{ devteam: 1, port: STAND, name: 'alpha', root: '/srv/alpha' }] })); }).listen(PORTS, '127.0.0.1');
  const dir = path.join(tmp, 'gw');
  fs.mkdirSync(dir);
  const now = Date.now();
  const token = crypto.randomBytes(32);
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
    passkeys: [{ id: 'k-owner', userId: 'u', jwk: {}, alg: -7, signCount: 0, name: 'passkey 1', rp: 'box.localhost', createdAt: new Date(now).toISOString() }], claimHash: null,
    sessions: [{ hash: crypto.createHash('sha256').update(token).digest('base64url'), method: 'k-owner', at: now, expires: now + 3600e3 }],
  }));
  cookie = token.toString('base64url');
  const uploads = path.join(tmp, 'uploads');
  fs.mkdirSync(uploads, { mode: 0o750 });
  const ttydPage = path.join(tmp, 'ttyd.html');
  fs.writeFileSync(ttydPage, 'ttyd');
  gw = G.createGateway({ publicUrl: ORIGIN, dir, ttydPort: PORTS + 41, ttydPage, uploadsDir: uploads, log: () => {} });
  await new Promise((ok, no) => { gw.server.once('error', no); gw.server.listen(GW, '127.0.0.1', ok); });
  chrome = await openChrome();
}, { timeout: 150000 });
after(async () => {
  await chrome?.close();
  gw?.server.closeAllConnections?.();
  if (gw) await new Promise((r) => gw.server.close(r));
  if (stand) await new Promise((r) => stand.close(r));
  hub?.closeAllConnections?.();
  if (hub) await new Promise((r) => hub.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`the confirm page at ${width}: the private artifact greyed out, nothing to tick, within the width`, { skip: !canDrive, timeout: 120000 }, async (t) => {
    const p = await chrome.newPage();
    t.after(() => p.close());
    for (const d of ['Page', 'Network', 'Runtime']) await p.send(`${d}.enable`);
    await p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await p.send('Network.setCookie', { name: 'devteam_session', value: cookie, url: `${ORIGIN}/` });
    await p.send('Page.navigate', { url: `${ORIGIN}/public/publish?port=${STAND}&slug=hello&slug=plan` });
    for (let i = 0; i < 200 && !(await p.ev("document.readyState === 'complete' && !!document.querySelector('main')").catch(() => false)); i++) await sleep(50);
    const got = await p.ev(`(() => {
      const row = document.querySelector('li.pub.private');
      const hello = [...document.querySelectorAll('li.pub')].find((li) => li !== row);
      const r = row && row.getBoundingClientRect();
      return {
        row: !!row, text: row && row.textContent, disabled: row && row.getAttribute('aria-disabled'), opacity: row && getComputedStyle(row).opacity,
        inputs: row && row.querySelectorAll('input, button').length, inside: !!r && r.left >= 0 && r.right <= innerWidth && r.height > 0,
        hello: !!hello && !!hello.querySelector('input[data-slug="hello"]'), go: typeof document.getElementById('go')?.onclick === 'function',
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    })()`);
    assert.deepEqual(got, { row: true, text: 'planprivate: never published', disabled: 'true', opacity: '0.55', inputs: 0, inside: true, hello: true, go: true, overflow: 0 });
  });
}
