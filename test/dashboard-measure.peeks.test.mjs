import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as lib from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { PEEKS_MEASURED, measureAt } from './lib/measure.mjs';

test('the dashboard measure: one peek of each kind at three sizes (part 1 of 3: the first third of the peeks)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-measure-peeks-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(lib.PORTS + 2), DEVTEAM_PORT_BASE: String(lib.PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const t0 = Date.now();
  const { root, ids } = lib.peekFixture(base, 'measure-peeks');
  t.diagnostic(`peekFixture took ${Date.now() - t0} ms`);
  const { dash, port } = await lib.dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const peeks = PEEKS_MEASURED(ids);
  // every peek kind the page draws is measured
  assert.ok(peeks.every((pk) => !/undefined/.test(pk.hash)), `a fixture id is missing: ${peeks.map((pk) => pk.hash).join(' ')}`);
  // every peek's failures, gathered, so one run names them all
  const failed = {};
  for (const pk of peeks.slice(0, peeks.length / 3)) {
    // each from a fresh document (about:blank first), so its first size is a cold load over its home
    // page and the ready test can't be met by the previous peek still open; the other two sizes are
    // the same hash in the same document. A fresh visit per peek also keeps each well under Chrome's
    // navigation throttle (200 in 10 s).
    await p.send('Page.navigate', { url: 'about:blank' });
    for (let i = 0; i < 200 && (await p.ev('location.href').catch(() => '')) !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 50));
    const res = await measureAt(p, url(pk.hash), { ready: pk.ready, ...pk.opts });
    for (const [at, fails] of Object.entries(res)) if (fails.length) failed[`${pk.hash} at ${at}`] = fails;
  }
  assert.deepEqual(failed, {});
});

test('the dashboard measure: one peek of each kind at three sizes (part 2 of 3: the second third of the peeks)', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 600000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-dash-measure-peeks-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(lib.PORTS + 2), DEVTEAM_PORT_BASE: String(lib.PORTS + 3), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'TMUX', 'TMUX_PANE']) delete env[k];
  const t0 = Date.now();
  const { root, ids } = lib.peekFixture(base, 'measure-peeks');
  t.diagnostic(`peekFixture took ${Date.now() - t0} ms`);
  const { dash, port } = await lib.dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  const url = (hash) => `http://127.0.0.1:${port}/${hash}`;
  const peeks = PEEKS_MEASURED(ids);
  // every peek kind the page draws is measured
  assert.ok(peeks.every((pk) => !/undefined/.test(pk.hash)), `a fixture id is missing: ${peeks.map((pk) => pk.hash).join(' ')}`);
  // every peek's failures, gathered, so one run names them all
  const failed = {};
  for (const pk of peeks.slice(peeks.length / 3, 2 * peeks.length / 3)) {
    // each from a fresh document (about:blank first), so its first size is a cold load over its home
    // page and the ready test can't be met by the previous peek still open; the other two sizes are
    // the same hash in the same document. A fresh visit per peek also keeps each well under Chrome's
    // navigation throttle (200 in 10 s).
    await p.send('Page.navigate', { url: 'about:blank' });
    for (let i = 0; i < 200 && (await p.ev('location.href').catch(() => '')) !== 'about:blank'; i++) await new Promise((r) => setTimeout(r, 50));
    const res = await measureAt(p, url(pk.hash), { ready: pk.ready, ...pk.opts });
    for (const [at, fails] of Object.entries(res)) if (fails.length) failed[`${pk.hash} at ${at}`] = fails;
  }
  assert.deepEqual(failed, {});
});
