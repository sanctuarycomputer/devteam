// The dashboard's page state as flashes (kit-733, flash@1, test/contracts/flash.md): a sensor down (A1),
// governance files that didn't load, unpriced models and a Library row's error (A2). The red .down-banner on
// Overview is gone from index.html, and none of the three A2 pages keeps a red .err line for them.
// One scratch dashboard in headless Chrome. The sensor is the project's own: an http sensor in settings.md
// whose state file says down, then up. The broken Library row is a real artifact whose artifact.json doesn't
// parse, then does, each committed on main (the Library lists what main holds). The governance read is failed by a hook in the page (FX below), and the unpriced model is
// added to /api/data's metrics by the same hook: a scratch project has no spend to price.
// Ports: +23/+24 (pinned)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { soonIn } from './lib/dashboard-page.mjs';
import { cliRead } from './lib/cli-source.mjs';

// Ported (kit-1771, the tests overlay): the tree has no index.html, so A1 and A2 read the app's files that hold what it held:
// Overview's markup, the shell's CSS, and the views that write these lines (apps/dashboard/src/views/).
const src = (...files) => files.map((f) => cliRead(fs.readFileSync, fs, fileURLToPath(new URL(`../apps/dashboard/src/views/${f}`, import.meta.url)), 'utf8')).join('\n');

// /api/governance answers 503 while window.__fx.gov is 'fail'; /api/data's metrics.cost.unpriced_models is
// window.__fx.unpriced while it is set, and its main rows of the slugs in window.__fx.archive carry an archived
// record (kit-934's shape). All start from sessionStorage's 'fx' (set before a fresh load), so a page
// fails from its first read. The page's own 10 s poll is never started, so every read after the first is one a
// step starts (READ, or a press).
const FX = `(() => {
  const si = window.setInterval;
  window.setInterval = function (f, ms, ...a) { return f && f.name === 'load' && ms === 10000 ? 0 : si.call(this, f, ms, ...a); };
  const S = window.__fx = Object.assign({ gov: null, govReads: 0, unpriced: null, archive: null }, JSON.parse(sessionStorage.getItem('fx') || '{}'));
  sessionStorage.removeItem('fx');
  const f0 = window.fetch;
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    if (url.startsWith('/api/governance')) {
      S.govReads++;
      if (S.gov === 'fail') return new Response(JSON.stringify({ error: 'the disk is gone' }), { status: 503, statusText: 'Service Unavailable', headers: { 'content-type': 'application/json' } });
    }
    const r = await f0(u, o);
    if (!url.startsWith('/api/data') || (!S.unpriced && !S.archive) || !r.ok) return r;
    const d = await r.json();
    if (S.unpriced) d.metrics = { ...(d.metrics || {}), cost: { ...(d.metrics?.cost || {}), unpriced_models: S.unpriced } };
    if (S.archive) for (const a of d.library?.artifacts ?? []) if (a.at === 'main' && S.archive.includes(a.slug)) a.archived = { at: '2026-12-01T00:00:00Z', by: 't', goal: null };
    return new Response(JSON.stringify(d), { status: r.status, statusText: r.statusText, headers: r.headers });
  };
})();`;
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, text: e.text, detail: e.detail, action: e.action?.label ?? null }))";
const one = (key) => `(${SHOWN}).find((e) => e.key === ${JSON.stringify(key)}) ?? null`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${JSON.stringify(key)}) && !document.querySelector('#flashes [data-key="${key}"]')`;
const bar = (key) => `#flashes [data-key="${key}"]`;
const READ = 'load({ force: true }).then(() => true)';

test('flash state A1: index.html drops the down banner: its element, its rules and its writer', () => {
  const s = src('overview/index.tsx', 'shell/misc.css', 'autonomy/sensors.ts');
  // the lines that still name it, not the whole file, in the failure
  assert.deepEqual(s.split('\n').filter((l) => l.includes('down-banner')).map((l) => l.trim().slice(0, 80)), [], '.down-banner is gone from index.html: element, rules and renderMonitoring\'s writes');
});

test('flash state A2: index.html draws no red line for governance, unpriced models or a Library row\'s error', () => {
  const s = src('autonomy/governance.ts', 'autonomy/efficiency.ts', 'library/render.ts');
  // all three at once, so one still there never hides another
  const left = [
    [/class="err">The governance files didn't load/, 'renderGovernance\'s .err line'],
    [/class="err">Unpriced:/, 'effWhere\'s .err Unpriced line'],
    [/x\.error \? `<div class="err">/, 'a Library card\'s .err line for its row\'s error'],
  ].filter(([re]) => re.test(s)).map(([, what]) => what);
  assert.deepEqual(left, [], 'no red line left for them');
});

test('flash state: a sensor down, governance, unpriced models and Library row errors are flashes', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, async (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-state-'));
  const later = cleanup(t);
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 23), DEVTEAM_PORT_BASE: String(PORTS + 24), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
  // every read a fresh build: a finished one is otherwise served for 20 s, and a sensor's state file or a commit
  // moves nothing that would make it stale
  env.DEVTEAM_DATA_REUSE_MS = '0';
  for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
  const root = bareProject(base, 'flash-state');
  // the project's sensor, web, an http one; its state file says down, with its last error
  const sf = path.join(root, 'docs/devteam/project/settings.md');
  const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const m = /```json devteam\s*\n([\s\S]*?)\n```/.exec(text);
  const j = JSON.parse(m[1]);
  j.sensors = { web: { kind: 'http', url: 'https://app.example.test/up' } };
  fs.writeFileSync(sf, text.replace(m[1], JSON.stringify(j, null, 2)));
  const sensorState = (st) => {
    const dir = path.join(root, 'docs/devteam/run/sensors/web');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st));
  };
  const since = new Date(Date.now() - 3600000).toISOString();
  sensorState({ state: 'down', since, fails: 3, last: { error: 'no answer on port 443' } });
  // the artifact the Library check breaks (its artifact.json doesn't parse) and then fixes, each committed on main
  const art = path.join(root, 'docs/devteam/project/artifacts/bad-page');
  fs.mkdirSync(art, { recursive: true });
  fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><title>t</title><p>hi</p>');
  const manifest = (text) => fs.writeFileSync(path.join(art, 'artifact.json'), text);
  const GOOD = JSON.stringify({ v: 1, title: 'Bad page', summary: 'fixed', by: 'supervisor', for: [] });
  manifest(GOOD);
  const commit = (msg) => {
    for (const a of [['add', '-A', 'docs/devteam/project/artifacts'], ['-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', msg]]) {
      const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' });
      assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
    }
  };
  commit('an artifact');

  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const chrome = await openChrome();
  later(() => chrome.close());
  const p = await chrome.newPage();
  later(() => p.close());
  await p.send('Page.enable');
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FX });
  // a wait that needs a data build (a sensor up, a commit) gets 60 s, as other build-bound dashboard tests: a busy or
  // low-priority run can take past 20 s (test-proof's nice run on a box at load 36 did). Four such waits failing on
  // main fit the test's 280 s, under CI's 300 s watchdog for a file
  const soon = soonIn(p, 60000, () => dash.out());
  // a wait on state the server reads (a sensor's state file, a commit) reads again on each try: neither moves the
  // dashboard's dataEpoch, so a read can be answered by a build that started before the change (devteam.mjs's
  // usable()), and with the page's poll blocked nothing else would read again
  const soonRead = (expr, what) => soon(`(async () => { const v = (${expr}); if (v) return v; await load({ force: true }); return (${expr}); })()`, what);
  const url = `http://127.0.0.1:${port}/`;
  const press = async (sel) => {
    await soon(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); })()`, `${sel} ready to press`);
    await p.click(sel);
  };
  // a bar's action: with two or more messages the zone shows one summary bar, opened first to reach the bar
  const pressRun = async (key) => {
    if (await p.ev(`!document.querySelector(${JSON.stringify(`${bar(key)} [data-fl="run"]`)}) && !!document.querySelector('#flashes [data-fl="list"]')`)) await press('#flashes [data-fl="list"]');
    await press(`${bar(key)} [data-fl="run"]`);
  };
  // each check starts from a fresh page with only its own condition: the sensor up, the artifact good, the hook's
  // state from fx, so one check failing halfway never leaves a flash, a peek or a summary bar for the next
  const fresh = async (hash, fx = {}) => {
    if (await p.ev("location.protocol === 'http:'")) await p.ev(`sessionStorage.setItem('fx', ${JSON.stringify(JSON.stringify(fx))}); true`);
    await p.send('Page.navigate', { url: 'about:blank' });
    await soon("location.href === 'about:blank'", 'a blank page');
    await p.send('Page.navigate', { url: `${url}${hash}` });
    await soon(`!!window.__fx && !!DATA && !document.querySelector('main.waiting') && window.__fx.gov === ${JSON.stringify(fx.gov ?? null)}`, `the dashboard drawn at ${hash}`);
  };
  await p.send('Page.navigate', { url: `${url}#overview` });
  await soon("!!window.__fx && !!DATA && !document.querySelector('main.waiting')", 'the dashboard drawn');

  await t.test('flash state A1: a sensor down shows a warning flash "<sensor> is down since …" with Open, which opens its peek; it clears when the sensor is up', async () => {
    sensorState({ state: 'down', since, fails: 3, last: { error: 'no answer on port 443' } });
    await fresh('#overview');
    const e = await soonRead(one('sensor:web'), 'the sensor:web flash');
    assert.equal(e.tone, 'warning');
    assert.equal(e.text, `web is down since ${await p.ev(`when(${JSON.stringify(since)})`)}`);
    assert.equal(e.detail, 'no answer on port 443', 'its last error, as the detail');
    assert.equal(e.action, 'Open');
    assert.equal(await p.ev("document.getElementById('down-banner')"), null, 'no down banner on Overview');
    // a read with the sensor still down flashes nothing again: the store keeps the same entry
    await p.ev("window.__kept = flashState().list().find((x) => x.key === 'sensor:web'); true");
    assert.equal(await p.ev(READ), true);
    assert.equal(await p.ev("flashState().list().find((x) => x.key === 'sensor:web') === window.__kept"), true, 'the same outage is not flashed again');
    await pressRun('sensor:web');
    await soon("document.body.classList.contains('peek-open') && DRAWER.kind === 'sensor' && DRAWER.id === 'web'", "the sensor's peek");
    await p.ev("location.hash = '#overview'; true");
    await soon("!document.body.classList.contains('peek-open')", 'the peek closed');
    sensorState({ state: 'up', fails: 0 });
    assert.equal(await p.ev(READ), true);
    await soonRead(gone('sensor:web'), 'the flash cleared once the sensor is up');
  });

  await t.test('flash state A2: governance files failing to load show an error flash with Retry, cleared by a good load; no .err line on the page', async () => {
    sensorState({ state: 'up', fails: 0 });
    await fresh('#governance', { gov: 'fail' });
    const e = await soon(one('governance'), 'the governance flash');
    assert.equal(e.tone, 'error');
    assert.equal(e.text, "The governance files didn't load:");
    assert.equal(e.detail, 'the disk is gone');
    assert.equal(e.action, 'Retry');
    assert.equal(await p.ev("document.querySelectorAll('#governance .err').length"), 0, 'no red line on the governance page');
    // a read with the condition unchanged flashes nothing again: the store keeps the same entry
    await p.ev("window.__kept = flashState().list().find((x) => x.key === 'governance'); true");
    assert.equal(await p.ev(READ), true);
    assert.equal(await p.ev("flashState().list().find((x) => x.key === 'governance') === window.__kept"), true, 'the same error is not flashed again');
    await p.ev('window.__fx.gov = null; true');
    const reads = await p.ev('window.__fx.govReads');
    await pressRun('governance');
    await soon(`window.__fx.govReads > ${reads}`, 'Retry reads again');
    await soon(gone('governance'), 'the flash cleared by the good load');
    await soon("document.querySelectorAll('#governance tr[data-row]').length > 0", 'the files listed');
  });

  await t.test('flash state A2: an unpriced model shows a warning flash "Unpriced: …", cleared once priced; no .err line on Efficiency', async () => {
    sensorState({ state: 'up', fails: 0 });
    await fresh('#efficiency', { unpriced: { 'gpt-x': 3 } });
    const e = await soon(one('unpriced'), 'the unpriced flash');
    assert.equal(e.tone, 'warning');
    assert.equal(e.text, 'Unpriced: gpt-x');
    assert.equal(e.detail, 'Spend undercounts until each has a price (model_prices in settings).');
    assert.equal(await p.ev("document.querySelectorAll('#efficiency .err').length"), 0, 'no red line on Efficiency');
    assert.doesNotMatch(await p.ev("document.querySelector('#efficiency .eff-src')?.textContent ?? ''"), /Unpriced/, 'the source line no longer says it');
    // a read with the condition unchanged flashes nothing again: the store keeps the same entry
    await p.ev("window.__kept = flashState().list().find((x) => x.key === 'unpriced'); true");
    assert.equal(await p.ev(READ), true);
    assert.equal(await p.ev("flashState().list().find((x) => x.key === 'unpriced') === window.__kept"), true, 'the same models are not flashed again');
    await p.ev('window.__fx.unpriced = null; true');
    assert.equal(await p.ev(READ), true);
    await soon(gone('unpriced'), 'the flash cleared once every model is priced');
  });

  await t.test('flash state A2: a Library row\'s error shows an error flash with Open, cleared when the row is fine; no .err line on its card', async () => {
    sensorState({ state: 'up', fails: 0 });
    manifest('{ "v": 1, "title": ');
    commit('the artifact broken');
    await fresh('#library');
    const e = await soonRead(one('library:bad-page'), 'the library:bad-page flash');
    assert.equal(e.tone, 'error');
    assert.equal(e.text, 'bad-page is broken:');
    assert.ok(e.detail, 'the row\'s error, as the detail');
    assert.equal(e.detail, await p.ev("DATA.library.artifacts.find((a) => a.slug === 'bad-page').error"), 'the row\'s own error');
    assert.equal(e.action, 'Open');
    await soon("!!document.querySelector('#lib-grid .lib-card[data-lib-id=\"artifact:bad-page\"]')", 'its card');
    assert.equal(await p.ev("document.querySelectorAll('#lib-grid .lib-card[data-lib-id=\"artifact:bad-page\"] .err').length"), 0, 'no red line on its card');
    // a read with the condition unchanged flashes nothing again: the store keeps the same entry
    await p.ev("window.__kept = flashState().list().find((x) => x.key === 'library:bad-page'); true");
    assert.equal(await p.ev(READ), true);
    assert.equal(await p.ev("flashState().list().find((x) => x.key === 'library:bad-page') === window.__kept"), true, 'the same broken row is not flashed again');
    await pressRun('library:bad-page');
    await soon("document.body.classList.contains('peek-open') && DRAWER.kind === 'lib' && DRAWER.id === 'artifact:bad-page'", 'its Library peek');
    await p.ev("location.hash = '#library'; true");
    await soon("!document.body.classList.contains('peek-open')", 'the peek closed');
    manifest(GOOD);
    commit('the artifact fixed');
    assert.equal(await p.ev(READ), true);
    await soonRead(gone('library:bad-page'), 'the flash cleared once the row is fine');
    // broken again, then archived: an archived row has left the Library (kit-934), so still broken it flashes nothing
    manifest('{ "v": 1, "title": ');
    commit('the artifact broken again');
    assert.equal(await p.ev(READ), true);
    await soonRead(one('library:bad-page'), 'the flash back once the row is broken again');
    await p.ev("window.__fx.archive = ['bad-page']; true");
    assert.equal(await p.ev(READ), true);
    await soon(gone('library:bad-page'), 'an archived broken row flashes nothing');
  });
});
