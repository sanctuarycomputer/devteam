// A failure inside an overlay is a flash in the zone of the surface it is about (kit-739, flash@1's overlay rule,
// test/contracts/flash.md): a peek's record, attributes or history (A1), a thread whose ticket didn't load and a
// Threads tab whose render throws (A2), the shell's threadsTabs.render onError (A3, node:vm), the viewer's notes and
// its versions list (A4), and a file or a diagram inside a peek (A5). None of them leaves a red line.
// One scratch dashboard in headless Chrome for A1, A2, A4 and A5. The failures are made by a hook in the page (FX):
// /api/peek, /api/file, /api/view and /api/artifact-versions answer an error for what the test names; /api/data
// carries libraryFixture()'s tickets, so a thread on one of them has a ticket to read. The artifact the viewer
// checks open is a real one, committed on main.
// Ports: +82/+83 (pinned)
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORTS, bareProject, dashboardOnFreePort, libraryFixture } from './lib/kit.mjs';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

// kit-1616: the pages are the apps in the tree. A0 reads the dashboard app's sources (the type casts and ! taken out, so
// main's patterns match them), and A3 runs the shell's module, built, which both apps import (@shared/shell/shell)
const APP_SRC = fileURLToPath(new URL('../apps/dashboard/src', import.meta.url));
const HUB_SRC = fileURLToPath(new URL('../apps/hub/src', import.meta.url));
const SHELL_LIB = new URL('../apps/dashboard/lib-dist/shared/shell/shell.js', import.meta.url);
const tsFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsFiles(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));
const appText = (dir) => tsFiles(dir).map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/\((\$\('[\w-]+'\)) as Loose\)!?/g, '$1').replace(/(\$\('[\w-]+'\))!/g, '$1');
const SHELL_MD = fileURLToPath(new URL('./contracts/shell.md', import.meta.url));
const src = () => appText(APP_SRC);

// window.__k739: peek ['<kind>:<id>'] and file ['<path>'] fail; view fails an artifact's describe (from
// localStorage 'k739.view' at load, so a viewer tab fails from its first read); prev answers a preview's /api/view
// by name (null: 404); vers fails the versions list. reads counts each path read. /api/data gets __k739.data's keys.
const FX = `(() => {
  const S = window.__k739 = { peek: [], answer: {}, file: [], view: localStorage.getItem('k739.view') === 'fail', prev: {}, vers: false, reads: {}, data: null };
  const f0 = window.fetch;
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (u, o) => {
    const url = String(u && u.url ? u.url : u);
    const q = new URL(url, location.href), sp = q.searchParams, at = q.pathname;
    S.reads[at] = (S.reads[at] || 0) + 1;
    if (at === '/api/peek' && S.peek.includes(sp.get('kind') + ':' + sp.get('id'))) return json(503, { error: 'the log is busy' });
    if (at === '/api/peek' && Object.hasOwn(S.answer, sp.get('kind') + ':' + sp.get('id'))) return json(200, S.answer[sp.get('kind') + ':' + sp.get('id')]);
    if (at === '/api/file' && S.file.includes(sp.get('path'))) return new Response('the disk is gone', { status: 503 });
    if (at === '/api/view' && sp.get('kind') === 'artifact' && S.view) return json(500, { error: 'the artifact could not be read' });
    if (at === '/api/view' && sp.get('kind') === 'preview' && Object.hasOwn(S.prev, sp.get('name'))) return S.prev[sp.get('name')] ? json(200, S.prev[sp.get('name')]) : json(404, { error: 'no such preview' });
    if (at === '/api/artifact-versions' && S.vers) return json(500, { error: 'the versions could not be read' });
    const r = await f0(u, o);
    if (at !== '/api/data' || !S.data || !r.ok) return r;
    const d = await r.json();
    Object.assign(d, S.data);
    return json(r.status, d);
  };
})();`;
const SHOWN = "flashState().list().map((e) => ({ key: e.key, tone: e.tone, at: e.at || 'page', text: e.text, detail: e.detail || '', action: e.action?.label ?? null, seq: e.seq }))";
const one = (key) => `((${SHOWN}).find((e) => e.key === ${JSON.stringify(key)}) ?? null)`;
const sel = (zone, key) => `${zone} .flash[data-key=${JSON.stringify(key)}]`;
const inZone = (zone, key) => `(() => { const b = document.querySelector(${JSON.stringify(sel(zone, key))}); return !!b && b.getBoundingClientRect().height > 0; })()`;
const gone = (key) => `!(${SHOWN}).some((e) => e.key === ${JSON.stringify(key)}) && !document.querySelector(${JSON.stringify(`.flash[data-key=${JSON.stringify(key)}]`)})`;
const press = (zone, key) => `(document.querySelector(${JSON.stringify(`${sel(zone, key)} button[data-fl="run"]`)}).click(), true)`;
// a bar marked, the page redrawn twice: still the same node (a flash raised again with nothing changed draws nothing)
const MARKED = (q) => `(async () => { const b = document.querySelector(${JSON.stringify(q)}); if (!b) return 'no bar'; b.__k739 = 1; redraw(); redraw(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return document.querySelector(${JSON.stringify(q)})?.__k739 === 1; })()`;
// only a Retry may read while held, and a kept peek failure stays fresh. (kit-1616: index.html's refreshDrawer is
// replaced; the app's data view has its own import of it, so the poll itself is held, by a load that never ends: load()
// starts none while one is out. A poll already out draws the peek when it lands, so it is waited for, and so is any read
// it starts: hold first, and only then let the read work again, or that poll could do Retry's job)
const HOLD = "(async () => { const tick = () => new Promise((r) => setTimeout(r, 20)); while (loading) await loading.catch(() => {}); loading = new Promise(() => {}); do await tick(); while (FILE_FLIGHT.size || PEEK_FLIGHT.size); [...PEEK_FAIL.values()].forEach((f) => { f.at = Date.now() + 3600e3; }); return true; })()";
const UNHOLD = '(loading = null, true)';
// no read of a peek or a file out: the page starts no second one, so a good one begun before a failure is set up would
// land after it, and the failure never show (kit-1660). Looked at in the same evaluation that sets the failure up
const IDLE = '!FILE_FLIGHT.size && !PEEK_FLIGHT.size';
// failing again, closed, then opened again once it reads: the message, moved to the page zone, goes (final-1 F1)
const REOPEN_FINE = async (p, soon, { arm, disarm, hash, key, shown, what }) => {
  await soon(`${IDLE} && (${arm}, PEEKS.clear(), PEEK_FAIL.clear(), FILES.clear(), redraw(), true)`, `${what}: no read out, then made to fail`);
  await soon(`flashState().list().some((e) => e.key === ${JSON.stringify(key)})`, `${what}: failing again`);
  await p.ev("(location.hash = '#overview', true)");
  await soon(`!document.body.classList.contains('peek-open') && flashState().list().some((e) => e.key === ${JSON.stringify(key)} && e.at === 'page')`, `${what}: closed, its message in the page zone`);
  await p.ev(`(${disarm}, PEEKS.clear(), PEEK_FAIL.clear(), FILES.clear(), true)`);
  await p.ev(`(location.hash = ${JSON.stringify(hash)}, true)`);
  await soon(`document.body.classList.contains('peek-open') && (${shown}) && !flashState().list().some((e) => e.key === ${JSON.stringify(key)})`, `${what}: opened again and read fine, its message gone`);
};
const NO_RED = (root) => `document.querySelectorAll(${JSON.stringify(`${root} .err`)}).length`;
const ART = 'flash-art';

test('flash overlay A0: index.html draws none of these failures as a red line or a viewer note', () => {
  const s = src();
  // (a control: the casts are out, and each surface's own line is in what is read)
  for (const k of ["$('av-note').textContent", 'Could not load it just now.', 'Could not load the thread:', 'Versions could not be read', 'This file is gone', "This diagram didn't render:"]) assert.ok(s.includes(k), `A0 reads ${k}`);
  // every one at once, so one still there never hides another
  const left = [
    [/<p class="err">Could not load it just now \(/, "a peek's 'Could not load it just now (…); trying again.' (notFound, openJob)"],
    [/peek\?\.transient \? 'could not load it just now'/, "attrs' Record row 'could not load it just now'"],
    [/empty\('Could not load it just now\.'\)/, "historySection's 'Could not load it just now.'"],
    [/<p class="err">Could not load the thread:/, "openThread's red line"],
    [/<p class="err">\$\{esc\(txt\.error\)\}<\/p>/, "openFile's red line"],
    [/<p class="err">This diagram didn't render:/, "renderMermaid's red line"],
    [/av-pop-msg">Versions could not be read/, "the versions list's line"],
    [/\$\('av-note'\)\.textContent = 'Reload to view this preview'/, "the lens refusal's viewer note"],
    [/\$\('av-note'\)\.textContent = 'This file is gone/, "showUpload's viewer note"],
    [/got\.status === 404 \? 'This artifact is not here' : 'This artifact could not be read'\), fp/, "viewerArtifact's viewer notes"],
  ].filter(([re]) => re.test(s)).map(([, what]) => what);
  assert.deepEqual(left, [], 'no red line or viewer note left for them');
});

test('flash overlay A3: threadsTabs.render(id, el, { onError }) calls onError with the message and writes nothing; without onError it writes the red line as before; shell.md states the option', async () => {
  const { threadsTabs: tt } = await import(`${SHELL_LIB.href}?kit-1616`);
  tt.register({ id: 'bad', label: 'Bad', render: () => { throw new Error('it broke'); } });
  tt.register({ id: 'good', label: 'Good', render: (el) => { el.innerHTML = '<p>fine</p>'; } });
  const said = [];
  const el = { innerHTML: 'before' };
  assert.equal(tt.render('bad', el, { onError: (m) => said.push(m) }), false, 'a throw is not drawn');
  assert.deepEqual(said, ['Bad could not draw: it broke'], 'onError gets the message, once');
  assert.equal(el.innerHTML, 'before', 'with onError the shell writes nothing');
  assert.equal(tt.render('good', el, { onError: (m) => said.push(m) }), true);
  assert.deepEqual([el.innerHTML, said.length], ['<p>fine</p>', 1], 'a render that works calls no onError');
  const el2 = { innerHTML: '' };
  assert.equal(tt.render('bad', el2), false);
  assert.equal(el2.innerHTML, '<p class="err">Bad could not draw: it broke</p>', 'without onError: the red line, as before');
  const md = cliRead(fs.readFileSync, fs, SHELL_MD, 'utf8');
  assert.match(md, /threadsTabs\.render\(id, el(, \{ onError \})?\)[^\n]*onError/, 'shell.md states onError on render');
  // the hub's half: it imports this same module, and draws no tab with it, so nothing it shows changes
  const hub = appText(HUB_SRC);
  assert.match(hub, /from '@shared\/shell\/shell'/, 'the hub imports the shell');
  assert.equal(hub.includes('threadsTabs'), false, 'the hub draws no Threads tab');
});

describe('flash overlay: a scratch dashboard', { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 280000 }, () => {
  let p, port, base, dash, chrome, soon, size;
  const SETTLE = 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))';
  before(async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-flash-overlays-'));
    const env = { ...process.env, HOME: base, DEVTEAM_HUB_PORT: String(PORTS + 82), DEVTEAM_PORT_BASE: String(PORTS + 83), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
    for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_PORT_BASE'].includes(k)) delete env[k];
    for (const k of ['TMUX', 'TMUX_PANE']) delete env[k];
    const root = bareProject(base, 'flash-overlays');
    // a real artifact on main, for the viewer and its versions list
    const art = path.join(root, 'docs/devteam/project/artifacts', ART);
    fs.mkdirSync(art, { recursive: true });
    fs.writeFileSync(path.join(art, 'index.html'), '<!doctype html><title>t</title><p>hi</p>');
    fs.writeFileSync(path.join(art, 'artifact.json'), JSON.stringify({ v: 1, title: 'Flash art', summary: 's', by: 'supervisor', for: [] }));
    // a file on main, for the file peek (A5)
    fs.writeFileSync(path.join(root, 'docs', 'flash-file.md'), '# A file\n\nIt reads fine.\n');
    for (const a of [['add', '-A', 'docs/devteam/project/artifacts', 'docs/flash-file.md'], ['-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'an artifact']]) {
      const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' });
      assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
    }
    ({ dash, port } = await dashboardOnFreePort(root, env));
    chrome = await openChrome();
    p = await chrome.newPage();
    await p.send('Page.enable');
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FX });
    size = (w, h) => p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    // a wait that times out says what the page showed: the flashes and the open peek's first words
    const DIAG = `JSON.stringify({ flashes: (${SHOWN}).map((e) => [e.key, e.text, e.detail]), hash: location.hash, peek: (document.getElementById('drawer-body')?.textContent || '').replace(/\\s+/g, ' ').slice(0, 160) })`;
    soon = (expr, what, ms = 20000) => { const t0 = Date.now(); return (async () => { for (;;) { if (await p.ev(expr).catch(() => false)) return; if (Date.now() - t0 > ms) throw new Error(`timed out: ${what} (${await p.ev(DIAG).catch((e) => e.message)})`); await new Promise((r) => setTimeout(r, 100)); } })(); };
    await size(1440, 900);
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}/#overview` });
    await soon("document.readyState === 'complete' && typeof flash === 'function' && typeof DATA !== 'undefined' && !!DATA", 'the dashboard is up', 60000);
    const { patch } = libraryFixture();
    // the fixture ticket's peek, which the scratch project's log doesn't hold: the thread's one message
    const msg = { type: 'message', op: 'new', id: 'm-20261201-000000000-pay-06-coupons', by: 'pay-06-coupons', to: 'supervisor', kind: 'info', text: 'the coupons ticket says hi', at: '2026-12-01T00:00:00.000Z' };
    await p.ev(`(window.__k739.answer['ticket:pay-06-coupons'] = ${JSON.stringify({ ticket: { id: 'pay-06-coupons' }, history: [msg], files: [], deps: {} })}, window.__k739.data = { tickets: ${JSON.stringify(patch.tickets)} }, load({ force: true }).then(() => true))`);
    await soon("DATA.tickets.some((t) => t.id === 'pay-06-coupons')", 'the fixture tickets');
  });
  after(async () => {
    for (const stop of [() => p?.close(), () => chrome?.close(), () => dash?.stop()]) { try { await stop(); } catch {} }
    if (base) fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  // a clean start for each check: no flash, no peek, no viewer, Threads closed, nothing failing
  const fresh = async () => {
    // the main tab in front (A4's viewer tab took it, and a tab behind runs no animation frame)
    await p.send('Page.bringToFront');
    // nothing failing, and no peek kept from an earlier check (a peek read is kept: PEEKS)
    await p.ev("(window.__k739.peek = [], window.__k739.file = [], window.__k739.vers = false, window.__k739.view = false, PEEKS.clear(), PEEK_FAIL.clear(), FILES.clear(), true)");
    await p.ev("(() => { if (document.body.classList.contains('threads-open')) document.getElementById('th-close').click(); location.hash = '#overview'; return true; })()");
    await soon("!document.body.classList.contains('peek-open') && $('drawer').hidden && $('artifact-view').hidden && !document.body.classList.contains('threads-open')", 'back on Overview, nothing open');
    await p.ev("(unflash('*'), true)");
  };
  const peekUp = async (hash, what) => {
    await p.ev(`(location.hash = ${JSON.stringify(hash)}, true)`);
    await soon("document.body.classList.contains('peek-open') && !$('drawer').hidden && !!document.querySelector('#drawer-body #drawer-title, #drawer-bar-title .dtitle')", `${what}: the peek is up`);
  };

  test('flash overlay A1: a peek whose record, attributes or history fail to load shows an error flash in the peek\'s zone with Retry, which fetches it again; the peek shows its empty state and no red line', async () => {
    for (const [kind, id] of [['ticket', 'kit-1-nope'], ['recurring', 'nope-job']]) {
      await fresh();
      const key = `peek-load:${kind}/${id}`;
      await p.ev(`(window.__k739.peek = [${JSON.stringify(`${kind}:${id}`)}], true)`);
      await peekUp(`#${kind}/${id}`, kind);
      await soon(`${one(key)} !== null`, `${kind}: the ${key} flash`);
      assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(key)})`), { key, tone: 'error', at: 'peek', text: 'Could not load it just now.', detail: 'the log is busy', action: 'Retry' }, `${kind}: the flash`);
      await soon(inZone('#peek-flashes', key), `${kind}: shown in the peek's zone`);
      const body = await p.ev("({ err: document.querySelectorAll('#drawer-body .err').length, could: /could not load/i.test(document.getElementById('drawer-body').textContent) })");
      assert.deepEqual(body, { err: 0, could: false }, `${kind}: no red line, nothing in the peek says it couldn't load`);
      if (kind === 'ticket') {
        // its empty states: the Record row and the History card say None
        assert.deepEqual(await p.ev("[...document.querySelectorAll('#drawer-body .psect')].filter((s) => /History/.test(s.querySelector('.card-head')?.textContent || '')).map((s) => s.querySelector('.empty')?.textContent.trim())"), ['None'], 'History: None');
      }
      // a redraw with the same failure is not flashed again
      const seq = await p.ev(`${one(key)}.seq`);
      await p.ev('(redraw(), redraw(), true)');
      await p.ev(SETTLE);
      assert.equal(await p.ev(`${one(key)}.seq`), seq, `${kind}: the same failure is not flashed again`);
      assert.equal(await p.ev(MARKED(sel('#peek-flashes', key))), true, `${kind}: a redraw leaves its bar as it was`);
      // closed, its message moves to the page zone; opened again, still failing, it is under the peek's head again
      await p.ev("(location.hash = '#overview', true)");
      await soon(`!document.body.classList.contains('peek-open') && ${inZone('#flashes', key)}`, `${kind}: closed, in the page zone`);
      await peekUp(`#${kind}/${id}`, `${kind} again`);
      await soon(`${inZone('#peek-flashes', key)} && !${inZone('#flashes', key)}`, `${kind}: opened again, under the peek's head again`);
      // Retry reads it again; with the read now answered, the flash goes. Only Retry may read it: the drawer's own
      // refresh is held and the kept failure made fresh, so neither a poll nor its 10 s expiry reads it first
      await p.ev(HOLD);
      const reads = await p.ev("window.__k739.reads['/api/peek'] || 0");
      await p.ev("(window.__k739.peek = [], true)");
      try {
        await p.ev(press('#peek-flashes', key));
        await soon(`(window.__k739.reads['/api/peek'] || 0) > ${reads}`, `${kind}: Retry reads the peek again`);
        await soon(gone(key), `${kind}: the flash cleared once it loads`);
      } finally { await p.ev(UNHOLD); }
      await REOPEN_FINE(p, soon, { arm: `window.__k739.peek = [${JSON.stringify(`${kind}:${id}`)}]`, disarm: 'window.__k739.peek = []', hash: `#${kind}/${id}`, key, shown: "!!document.querySelector('#drawer-body #drawer-title, #drawer-bar-title .dtitle')", what: kind });
    }
  });

  test('flash overlay A2: a thread that fails to load, and a Threads tab whose render throws, show an error flash with Retry under the head of the surface they are in; the pane is empty, with no red line', async () => {
    const mid = 'm-20261201-000000000-pay-06-coupons', tkey = `thread-load:${mid}`;
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const where = `${w}x${h}`;
      await size(w, h);
      // the thread: its ticket's peek fails; the thread is drawn in the peek, so its flash is under the peek's head
      await fresh();
      await p.ev("(window.__k739.peek = ['ticket:pay-06-coupons'], true)");
      await peekUp(`#thread/${mid}`, `${where} thread`);
      await soon(`${one(tkey)} !== null`, `${where}: the ${tkey} flash`);
      assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(tkey)})`), { key: tkey, tone: 'error', at: 'peek', text: 'Could not load the thread:', detail: 'the log is busy', action: 'Retry' }, `${where}: the thread's flash`);
      await soon(inZone('#peek-flashes', tkey), `${where}: the thread's flash under the peek's head`);
      assert.deepEqual(await p.ev(`[${NO_RED('#drawer-body')}, /could not load the thread/i.test($('drawer-body').textContent)]`), [0, false], `${where}: no red line in the peek`);
      await p.ev(HOLD);
      await p.ev("(window.__k739.peek = [], true)");
      try {
        await p.ev(press('#peek-flashes', tkey));
        await soon(`${gone(tkey)} && /the coupons ticket says hi/.test($('drawer-body').textContent)`, `${where}: Retry read the thread, its flash gone, the thread shown`);
      } finally { await p.ev(UNHOLD); }
      await REOPEN_FINE(p, soon, { arm: "window.__k739.peek = ['ticket:pay-06-coupons']", disarm: 'window.__k739.peek = []', hash: `#thread/${mid}`, key: tkey, shown: "/the coupons ticket says hi/.test($('drawer-body').textContent)", what: `${where} thread` });
      // a Threads tab whose render throws: under the Threads head while the sidebar covers the page, else the page zone
      await fresh();
      await p.ev("(document.getElementById('inbox-btn').click(), true)");
      await soon("document.body.classList.contains('threads-open') && !!document.getElementById('th-pane')", `${where}: Threads open`);
      await p.ev("(window.__k739.pane = inboxPaneHtml, window.inboxPaneHtml = () => { throw new Error('it broke'); }, TH.pane = null, thDraw({ view: true }), true)");
      const key = 'tab-draw:inbox', zone = w <= 900 ? '#th-flashes' : '#flashes';
      await soon(`${one(key)} !== null`, `${where}: the ${key} flash`);
      assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(key)})`), { key, tone: 'error', at: 'threads', text: 'Inbox could not draw: it broke', detail: '', action: 'Retry' }, `${where}: the tab's flash`);
      await soon(inZone(zone, key), `${where}: shown in ${zone}`);
      assert.deepEqual(await p.ev(`[document.getElementById('th-pane').innerHTML, ${NO_RED('#threads')}]`), ['', 0], `${where}: the pane is empty, with no red line`);
      // the render put back and Retry pressed in one turn, and read in it: no poll or redraw can draw the pane between
      const after = await p.ev(`(() => { window.inboxPaneHtml = window.__k739.pane; document.querySelector(${JSON.stringify(`${sel(zone, key)} button[data-fl="run"]`)}).click(); return [${gone(key)}, document.getElementById('th-pane').innerHTML !== '']; })()`);
      assert.deepEqual(after, [true, true], `${where}: Retry drew the pane, its flash gone`);
    }
    await size(1440, 900);
  });

  test('flash overlay A4: the viewer\'s notes and "Versions could not be read" show as flashes above the open viewer, with Reload or Retry where the note says so; #av-note shows nothing for them', async () => {
    const NOTE = "($('av-note').hidden ? null : $('av-note').textContent)";
    const VIEWING = "!$('artifact-view').hidden";
    // the stand-in lens's origin is outside the page's frame-src, so the app refuses its frame, as index.html does: in the
    // tree that would fail the case (lib/chrome.mjs), so that one origin is spared
    p.spare((v) => v.directive === 'frame-src' && v.blocked === 'http://127.0.0.1:9');
    // a preview: not offered, no viewer on this gateway, opened after the page loaded (Reload)
    for (const [name, info, text, action] of [
      // a preview's name is two words (openPreview drops any other)
      ['gone-away', null, 'This preview is not offered here now', null],
      ['gate-way', { label: 'gate-way', lens: null }, "This box's gateway doesn't show previews in a viewer yet; open its link instead", null],
      ['reload-now', { label: 'reload-now', lens: 'http://127.0.0.1:9/lens', opened: true, origin: 'http://127.0.0.1:9' }, 'Reload to view this preview', 'Reload'],
    ]) {
      await fresh();
      await p.ev(`(window.__k739.prev[${JSON.stringify(name)}] = ${JSON.stringify(info)}, location.hash = ${JSON.stringify(`#preview/${name}`)}, true)`);
      await soon(`${VIEWING} && $('av-title').textContent === ${JSON.stringify(name)}`, `the ${name} preview's viewer`);
      const key = `viewer:${name}`;
      await soon(`${one(key)} !== null`, `the ${key} flash`);
      assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(key)})`), { key, tone: 'warning', at: 'viewer', text, detail: '', action }, `${name}: the flash`);
      // the viewer's own flash, not the lens refusal's (the same key and words): raised again, read in the same turn
      assert.equal(await p.ev(`(() => { unflash(${JSON.stringify(key)}); showPreview(${JSON.stringify(name)}, ${JSON.stringify(info)}); return ${one(key)}?.action ?? null; })()`), action, `${name}: the viewer's own flash has ${action ?? 'no action'}`);
      await soon(inZone('#flashes', key), `${name}: in the page zone, above the viewer`);
      assert.equal(await p.ev(NOTE), null, `${name}: #av-note says nothing`);
      const tops = "[Math.round($('artifact-view').getBoundingClientRect().top), Math.round($('flashes').getBoundingClientRect().bottom)]";
      await soon(`(([v, z]) => v >= z)(${tops})`, `${name}: the viewer starts below the flash ${JSON.stringify(await p.ev(tops))}`);
    }
    // a phone: the viewer, inset 8px there, starts under the page zone while it holds a message about it
    await fresh();
    await size(390, 844);
    try {
      await p.ev(`(window.__k739.prev['gone-away'] = null, location.hash = '#preview/gone-away', true)`);
      await soon(`${VIEWING} && ${one('viewer:gone-away')} !== null && ${inZone('#flashes', 'viewer:gone-away')}`, '390x844: the viewer and its flash');
      await p.ev(SETTLE);
      const top = `(() => { const b = document.querySelector(${JSON.stringify(sel('#flashes', 'viewer:gone-away'))}).getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return [!!e?.closest('#flashes'), Math.round($('artifact-view').getBoundingClientRect().top) >= Math.round(b.bottom)]; })()`;
      assert.deepEqual(await p.ev(top), [true, true], '390x844: the flash is on top, the viewer below it');
    } finally { await size(1440, 900); }
    // a dropped file gone
    await fresh();
    await p.ev("(showUpload('/k739-gone.png', 'gone.png'), true)");
    await soon(`${one('viewer:gone.png')} !== null`, 'the viewer:gone.png flash');
    assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one('viewer:gone.png')})`), { key: 'viewer:gone.png', tone: 'warning', at: 'viewer', text: 'This file is gone: dropped files are kept 7 days', detail: '', action: null });
    assert.equal(await p.ev(NOTE), null, 'a file gone: #av-note says nothing');
    await p.ev('(closeArtifact(), true)');
    // the versions list that can't be read
    await fresh();
    await p.ev(`(location.hash = ${JSON.stringify(`#artifact/${ART}`)}, true)`);
    await soon(`${VIEWING} && AV?.slug === ${JSON.stringify(ART)}`, 'the artifact viewer');
    await p.ev('(window.__k739.vers = true, true)');
    await p.ev("(document.getElementById('av-ver').click(), true)");
    const vkey = `versions:${ART}`;
    await soon(`${one(vkey)} !== null`, `the ${vkey} flash`);
    assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(vkey)})`), { key: vkey, tone: 'error', at: 'viewer', text: 'Versions could not be read', detail: '', action: 'Retry' });
    assert.deepEqual(await p.ev("[$('av-vers').hidden, /could not be read/.test($('av-vers').textContent)]"), [true, false], 'the list closed, saying nothing');
    await p.ev('(window.__k739.vers = false, true)');
    await p.ev(press('#flashes', vkey));
    await soon(`${gone(vkey)} && !$('av-vers').hidden && $('av-vers').querySelectorAll('button[data-at]').length > 0`, 'Retry opened the list, the flash gone');
    // failing again, then the viewer closed: its Retry, in the page zone, has no list to read for and lets the message go
    await p.ev("(document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true)");
    await soon("$('av-vers').hidden", 'the list closed');
    await p.ev('(window.__k739.vers = true, AV.vers = null, true)');
    await p.ev("(document.getElementById('av-ver').click(), true)");
    await soon(`${one(vkey)} !== null`, `the ${vkey} flash again`);
    await p.ev('(closeArtifact(), true)');
    await soon(`$('artifact-view').hidden && ${inZone('#flashes', vkey)}`, 'the viewer closed, its flash in the page zone');
    await p.ev(press('#flashes', vkey));
    await soon(gone(vkey), 'Retry with no viewer: the message goes');
    // the viewer tab (/view/): nothing there, then a describe that fails (Retry), in the tab's own zone
    await fresh();
    const v = await chrome.newPage();
    try {
      await v.send('Page.enable');
      await v.send('Page.addScriptToEvaluateOnNewDocument', { source: FX });
      await v.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      const vsoon = (expr, what) => { const t0 = Date.now(); return (async () => { for (;;) { if (await v.ev(expr).catch(() => false)) return; if (Date.now() - t0 > 30000) throw new Error(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); } })(); };
      for (const [slug, fail, key, tone, text, action] of [
        ['no-such-art', false, 'viewer:no-such-art', 'warning', 'This artifact is not here', null],
        [ART, true, `viewer:${ART}`, 'error', 'This artifact could not be read', 'Retry'],
      ]) {
        await v.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
        await vsoon("document.readyState === 'complete'", 'a page to set the flag on');
        await v.ev(`(localStorage.setItem('k739.view', ${JSON.stringify(fail ? 'fail' : '')}), true)`);
        await v.send('Page.navigate', { url: `http://127.0.0.1:${port}/view/artifact/${slug}` });
        await vsoon(`document.documentElement.classList.contains('viewer') && typeof flashState === 'function' && ${one(key)} !== null`, `the tab's ${key} flash`);
        assert.deepEqual(await v.ev(`(({ seq, ...e }) => e)(${one(key)})`), { key, tone, at: 'viewer', text, detail: '', action }, `${slug}: the flash`);
        await vsoon(inZone('#av-flashes', key), `${slug}: in the viewer tab's zone`);
        assert.equal(await v.ev(NOTE), null, `${slug}: #av-note says nothing`);
        assert.equal(await v.ev("Math.round($('artifact-view').getBoundingClientRect().top) === Math.round($('av-flashes').getBoundingClientRect().bottom)"), true, `${slug}: the stage starts right under the zone`);
        if (action) {
          await v.ev("(localStorage.removeItem('k739.view'), window.__k739.view = false, true)");
          await v.ev(press('#av-flashes', key));
          await vsoon(`${gone(key)} && $('av-title').textContent === 'Flash art'`, `${slug}: Retry read it, the flash gone`);
        }
      }
    } finally { try { await v.close(); } catch {} }
  });

  test('flash overlay A5: a file that fails and a diagram that doesn\'t render inside a peek show an error flash in the peek\'s zone', async () => {
    const file = 'docs/flash-file.md';
    await fresh();
    await p.ev(`(window.__k739.file = [${JSON.stringify(file)}], true)`);
    await peekUp(`#file?path=${file}`, 'the file');
    const key = `file-load:/api/file?${new URLSearchParams({ path: file })}`;
    await soon(`${one(key)} !== null`, 'the file-load flash');
    assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(key)})`), { key, tone: 'error', at: 'peek', text: 'Could not read the file:', detail: 'the disk is gone', action: 'Retry' });
    await soon(inZone('#peek-flashes', key), 'the file\'s flash under the peek\'s head');
    assert.equal(await p.ev(NO_RED('#drawer-body')), 0, 'no red line in the peek');
    await p.ev(SETTLE);
    const seq = await p.ev(`${one(key)}.seq`);
    await p.ev('(redraw(), redraw(), true)');
    assert.equal(await p.ev(`${one(key)}.seq`), seq, 'the same failure is not flashed again');
    assert.equal(await p.ev(MARKED(sel('#peek-flashes', key))), true, 'a redraw leaves its bar as it was');
    // closed: the message in the page zone; Retry there reads the file (only Retry: the drawer's refresh held) and clears it
    await p.ev("(location.hash = '#overview', true)");
    await soon(`!document.body.classList.contains('peek-open') && ${inZone('#flashes', key)}`, 'closed, the file\'s flash in the page zone');
    await p.ev(HOLD);
    await p.ev('(window.__k739.file = [], true)');
    try {
      const reads = await p.ev("window.__k739.reads['/api/file'] || 0");
      await p.ev(press('#flashes', key));
      await soon(`(window.__k739.reads['/api/file'] || 0) > ${reads} && ${gone(key)}`, 'Retry read the file, the flash gone');
    } finally { await p.ev(UNHOLD); }
    await peekUp(`#file?path=${file}`, 'the file again');
    await soon("!!document.querySelector('#drawer-body .viewer')", 'the file shown');
    // failing again with the peek open, then fixed: the data refresh reads it (no Retry), and the file drawn clears its flash
    const url = JSON.stringify(key.slice('file-load:'.length));
    await soon(`${IDLE} && (window.__k739.file = [${JSON.stringify(file)}], FILES.delete(${url}), redraw(), true)`, 'no read out, then the file made to fail');
    await soon(`${one(key)} !== null && ${inZone('#peek-flashes', key)}`, 'the file failing again');
    await p.ev('(window.__k739.file = [], refreshDrawer(), true)');
    await soon(`${gone(key)} && !!document.querySelector('#drawer-body .viewer')`, 'read by the refresh, the file drawn clears its flash');
    await REOPEN_FINE(p, soon, { arm: `window.__k739.file = [${JSON.stringify(file)}]`, disarm: 'window.__k739.file = []', hash: `#file?path=${file}`, key, shown: "!!document.querySelector('#drawer-body .viewer')", what: 'the file' });
    // a diagram that doesn't render (Mermaid stood in for: its render throws), in the open peek; the poll
    // held and no read out, so no draw of the peek takes the stand-in diagram away while it is read
    await p.ev(HOLD);
    const dkey = `diagram:file/${file}`;
    try {
      await p.ev("(MERMAID = Promise.resolve({ initialize() {}, render: async () => { throw new Error('Parse error on line 2:\\nflowchart LR'); } }), true)");
      await p.ev("(() => { const d = document.createElement('div'); d.className = 'md'; d.id = 'k739-md'; d.innerHTML = '<pre><code class=\"language-mermaid\">flowchart LR\\n a --> </code></pre>'; $('drawer-body').append(d); renderMermaid(d); return true; })()");
      await soon(`${one(dkey)} !== null`, 'the diagram flash');
      assert.deepEqual(await p.ev(`(({ seq, ...e }) => e)(${one(dkey)})`), { key: dkey, tone: 'error', at: 'peek', text: "This diagram didn't render:", detail: 'Parse error on line 2:', action: null });
      await soon(inZone('#peek-flashes', dkey), 'the diagram\'s flash under the peek\'s head');
      assert.deepEqual(await p.ev("[document.querySelectorAll('#k739-md .err').length, !!document.querySelector('#k739-md pre > code.language-mermaid')]"), [0, true], 'no red line; the source stays as code');
    } finally { await p.ev(UNHOLD); }
    // closed, then opened again where its diagram renders: the message, moved to the page zone, goes (final-1 F1)
    await p.ev("(location.hash = '#overview', true)");
    await soon(`!document.body.classList.contains('peek-open') && ${inZone('#flashes', dkey)}`, 'the diagram: closed, its message in the page zone');
    await p.ev("(MERMAID = Promise.resolve({ initialize() {}, render: async () => ({ svg: '<svg></svg>' }) }), true)");
    try {
      await peekUp(`#file?path=${file}`, 'the file again');
      await p.ev("(() => { const d = window.__k739md = document.createElement('div'); d.className = 'md'; d.innerHTML = '<pre><code class=\"language-mermaid\">flowchart LR\\n a --> b</code></pre>'; $('drawer-body').append(d); renderMermaid(d); return true; })()");
      await soon(`${gone(dkey)} && !!window.__k739md.querySelector('figure.diagram')`, 'the diagram: opened again and drawn, its message gone');
    } finally { await p.ev('(MERMAID = null, true)'); }
    // a file main lacks is no such file, not a failed read: its line stays, and nothing flashes
    const nf = 'docs/no-such-file.md';
    await peekUp(`#file?path=${nf}`, 'the missing file');
    await soon("/^not found: docs\\/no-such-file\\.md/.test([...document.querySelectorAll('#drawer-body .err')].map((e) => e.textContent).join('|'))", 'the missing file\'s line');
    await p.ev(SETTLE);
    assert.equal(await p.ev(`(${SHOWN}).some((e) => e.key.startsWith('file-load:'))`), false, 'a missing file flashes nothing');
  });
});
