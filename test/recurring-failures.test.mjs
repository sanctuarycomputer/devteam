// A failing recurring check becomes work (kit-168; design recurring-checks-and-chores-under-upkeep, C2,
// Findings, C5, Upkeep's heartbeat, P5). After each runner pass, `recurring run --due` runs the failure
// pass: one recurring-failed when a check's stretch of fails reaches fail_after, one recurring-recovered
// on the first pass after it. metrics raises recurring-failing (until a fix ticket from `recurring
// ticket` exists), recurring-stale and recurring-invalid. Orient never groups run or recovered lines.
// dashboard-data's upkeep.recurring, `peek recurring <name>` and upkeep_days carry the checks. Only the
// supervisor's detector recurring lines count anywhere. The last two tests drive the job peek in Chrome
// (kit-166 final-1 F1, F2). Each fixture is a monoFixture whose main holds project/recurring.json.
// Run with TMUX unset: no fixture here starts a tmux server. Every child has a timeout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { DASH, FX, J } from './lib/kit-1202-recurring-failures.mjs';
import { bareProject, dashboardOnFreePort, PORTS } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const PEEK_FX = JSON.parse(cliRead(fs.readFileSync, fs, path.join(FX, 'peek.json'), 'utf8'));

const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket' };

const clone = (x) => JSON.parse(J(x));

// ===== A9: the docs =====

// ===== A10: the job peek (kit-166 final-1 F1, F2), in Chrome =====

const initScript = (rec, peeks) => `(() => {
  const si = window.setInterval;
  window.setInterval = (f, ms, ...a) => si(f, ms === 10000 ? 300 : ms, ...a);
  window.__rec = ${J(rec)};
  window.__peeks = ${J(peeks)};
  window.__errors = [];
  window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error || e)));
  window.addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason && e.reason.message || e.reason)));
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const real = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const method = String(o?.method || 'GET').toUpperCase();
    if (method === 'GET' && url.startsWith('/api/peek?')) {
      const q = new URLSearchParams(url.slice(10));
      if (q.get('kind') === 'recurring') { window.__calls = (window.__calls || 0) + 1; const p = window.__peeks[q.get('id')]; return p ? json(p) : json({ error: 'no job ' + q.get('id') + ' on main' }, 404); }
    }
    const r = await real(u, o);
    if (method !== 'GET' || !r.ok || !url.startsWith('/api/data')) return r;
    const d = await r.json();
    d.upkeep = { ...(d.upkeep || {}), recurring: window.__rec };
    return json(d);
  };
})();`;

async function openOn(t, peeks, edit = (d) => d) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-rf-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const root = bareProject(base, 'rf');
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 71), DEVTEAM_PORT_BASE: String(PORTS + 72), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Runtime.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript(edit(clone(DASH)), peeks) });
  const soon = async (expr, what, ms = 20000) => {
    const end = Date.now() + ms;
    for (;;) {
      let v, err = null;
      try { v = await p.ev(expr); } catch (e) { err = e; }
      if (v) return v;
      if (Date.now() > end) assert.fail(`timed out: ${what}${err ? `; last: ${err.message}` : ''}`);
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const go = async (hash) => {
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/${hash}` });
    await soon("!document.querySelector('main.waiting') && typeof DATA !== 'undefined' && !!DATA", 'the page with its data');
  };
  return { p, soon, go };
}

const sectHeads = "[...document.querySelectorAll('#drawer-body > .card.psect')].map((c) => (c.querySelector(':scope > .card-head')?.textContent ?? '').trim())";
test('A10: a job that is not found shows No such job. and no History card (kit-166 final-1 F1)', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go } = await openOn(t, {});
  await go('#recurring/nope');
  await soon("DRAWER.kind === 'recurring' && DRAWER.id === 'nope' && document.getElementById('drawer-body').textContent.includes('No such job.')", 'the not-found job');
  const heads = await p.ev(sectHeads);
  assert.ok(!heads.some((h) => h.startsWith('History')), `no History card: ${heads}`);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('A10b: a job peek whose details answered 404 while its row is in the data fills in once they arrive, without a reload (kit-166 final-1 F2)', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go } = await openOn(t, {});
  await go('#recurring/ci-main');
  await soon("DRAWER.kind === 'recurring' && DRAWER.id === 'ci-main' && [...PEEKS.values()].some((v) => v && v.missing)", 'the 404 stored');
  await p.ev(`window.__peeks['ci-main'] = ${J(PEEK_FX['ci-main'])}; void 0`);
  await soon(`(document.getElementById('drawer-body').textContent || '').includes(${J(PEEK_FX['ci-main'].runs[0].excerpt)}) && (document.getElementById('drawer-body').textContent || '').includes(${J(PEEK_FX['ci-main'].entry.run)})`, 'Recent runs and Runs filled in', 15000);
  assert.deepEqual(await p.ev('window.__errors'), []);
});

test('A10c: a job peek that keeps answering 404 is asked again at most once every 10 s', { ...CHROME, timeout: 300000 }, async (t) => {
  const { p, soon, go } = await openOn(t, {});
  await go('#recurring/ci-main');
  await soon("DRAWER.kind === 'recurring' && DRAWER.id === 'ci-main' && (window.__calls || 0) >= 1", 'the first request');
  await new Promise((r) => setTimeout(r, 12000));
  const n = await p.ev('window.__calls');
  assert.ok(n <= 3, `${n} requests in 12 s`);
});

test('A10d: a job whose registered is null opens its peek with no error, and no Registered by link', { ...CHROME, timeout: 300000 }, async (t) => {
  const peek = { ...clone(PEEK_FX['ci-main']), name: 'smoke-prod' };
  peek.entry = { ...peek.entry, registered: null };
  const { p, soon, go } = await openOn(t, { 'smoke-prod': peek }, (d) => { d.entries.find((e) => e.name === 'smoke-prod').registered = null; return d; });
  await go('#recurring/smoke-prod');
  await soon("DRAWER.kind === 'recurring' && DRAWER.id === 'smoke-prod' && (document.getElementById('drawer-body').textContent || '').includes('Every')", 'the job peek drawn');
  assert.deepEqual(await p.ev('window.__errors'), []);
  assert.equal(await p.ev("document.querySelectorAll('#drawer-body a[href*=\"q-\"]').length"), 0, 'no question link');
});
