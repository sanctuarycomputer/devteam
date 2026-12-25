// kit-721: the hub's text box is kit-711's one box (design question-threads.md, The text box; owner D5, E1). The
// thread card's box (#tl-c-text), on a thread about to start and on an operator thread, is one bordered box
// (.cbox) holding the textarea, the file pills and a bottom row (.cbar) with the paperclip and the hint "⌘↵ to
// send" ("Ctrl+↵ to send" off macOS); Send sits outside it, to its right, bottom-aligned. Cmd+Enter (macOS) or
// Ctrl+Enter (elsewhere) sends; Enter and Shift+Enter are new lines. Files come by the paperclip, a drop or a
// paste, upload through kit-724's POST /upload (the laptop hub's own, or the box's gateway) and go with the
// operator thread's new and say. The box is one line (34 px) empty and grows to 160 px, then scrolls.
// Real headless Chrome over a real laptop hub (devteam.mjs hub, in no project, on a HOME of its own), and over a
// real gateway (createGateway, in this process) serving the hub's page with a stand-in hub behind it.
// Run: /usr/local/bin/node --test --test-concurrency=2 test/hub-text-box.test.mjs (Node 22: on 18 the Chrome
// tests skip)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { freePort, PORTS, until } from './lib/kit.mjs';
import { canDrive, cleanup, openChrome } from './lib/chrome.mjs';
import { KIT } from './lib/operator-threads-fixture.mjs';
import { FRAMES } from './lib/dashboard-page.mjs';
import { DEFAULTS, SIZES, measure } from './lib/measure.mjs';
import { cliRead } from './lib/cli-source.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HUB_PAGE = path.join(repo, 'docs', 'devteam', 'dashboard', 'hub.html');
// imported after lib/kit.mjs has set DEVTEAM_HUB_PORT, which the gateway reads at load
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);

const J = JSON.stringify;
// in the page: a refused operator-thread post, close or start is an op-thread:<id> flash (the composer's field checks stay in #e-tl); true once one's text holds these words
const opMsg = (words, key = 'op-thread:') => `flashState().list().some((x) => x.key.startsWith(${J(key)}) && x.text.includes(${J(words)}))`;
const SKIP = canDrive ? false : 'needs Chrome and a Node with WebSocket';
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const LINUX_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
// CDP's modifier bits
const ALT = 1, CTRL = 2, META = 4, SHIFT = 8;
const CTRL_HINT = 'Ctrl+↵ to send', MAC_HINT = '⌘↵ to send';
const LIMIT = 1024 * 1024; // the laptop hub's file limit here (DEVTEAM_UPLOAD_MAX): "over the 1 MB limit for a file"
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// What the page did: each POST to /operator/* (its action and body) and /upload, and each file chooser a box
// opened (recorded only when its own click, dispatched first, was not stopped). Drop and paste helpers.
const INIT = `(() => {
  window.__posts = [];
  window.__reports = [];
  window.__ups = [];
  window.__choosers = 0;
  window.__thrown = [];
  addEventListener('error', (e) => window.__thrown.push(String(e.error?.stack || e.message)));
  const f0 = window.fetch;
  // window.__hold names an /operator/ action (or 'upload') whose next request waits for window.__release()
  // (window.__release(true) refuses it instead, as window.__fail would have);
  // window.__fail names one whose next request is refused 400 with "refused for the test"
  window.__hold = ''; window.__fail = ''; window.__release = () => {};
  const refused = () => new Response(JSON.stringify({ error: 'refused for the test' }), { status: 400, headers: { 'content-type': 'application/json' } });
  window.fetch = (u, o) => {
    const s = String(u);
    const action = o?.method === 'POST' && /(^|\\/)operator\\//.test(s) ? s.split('operator/').pop() : o?.method === 'POST' && /(^|\\/)upload\\?/.test(s) ? 'upload' : null;
    // the page's failure reports (operator/action-failure, for the box's operator) are no send of the owner's: not counted
    if (action && action !== 'upload' && action !== 'action-failure') window.__posts.push({ action, body: JSON.parse(o.body) });
    if (action === 'action-failure') window.__reports.push(JSON.parse(o.body));
    if (action === 'upload') window.__ups.push(s);
    // window.__gate: every request answered as a box's gateway does with no hub behind it, or no sign-in
    if (action && window.__gate) return Promise.resolve(new Response('Nothing answers here.', { status: window.__gate }));
    if (action && window.__fail === action) { window.__fail = ''; return Promise.resolve(refused()); }
    if (action && window.__hold === action) { window.__hold = ''; return new Promise((r) => { window.__release = (refuse) => r(refuse ? refused() : f0(u, o)); }); }
    return f0(u, o);
  };
  const c0 = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { if (this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))) window.__choosers++; return; } return c0.call(this); };
  const png = () => Uint8Array.from(atob(${J(PNG)}), (c) => c.charCodeAt(0));
  window.__dt = (files) => { const dt = new DataTransfer(); for (const f of files) dt.items.add(f.png ? new File([png()], f.name, { type: 'image/png' }) : new File([f.text], f.name, { type: 'text/plain' })); return dt; };
  window.__drop = (el, files) => { const dt = window.__dt(files); for (const k of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: dt })); };
  window.__paste = (el, files, text) => { const dt = window.__dt(files); if (text !== undefined) dt.setData('text/plain', text); const e = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); el.dispatchEvent(e); return e.defaultPrevented; };
})();`;

// The hub alone (devteam.mjs hub), in no project, on a HOME of its own, its file limit LIMIT.
async function laptopHub(t, later) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-text-box-')));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const home = path.join(base, 'home');
  fs.mkdirSync(home);
  const port = await freePort();
  // DEVTEAM_BOX=off: a laptop's hub even on a box (its own POST /upload, its store under ~/.devteam)
  const env = { ...process.env, HOME: home, DEVTEAM_HUB_PORT: String(port), DEVTEAM_BOX: 'off', DEVTEAM_MEMORY_RECORD: 'off', DEVTEAM_OPERATOR_COMMAND: '', DEVTEAM_UPLOAD_MAX: String(LIMIT) };
  for (const k of Object.keys(env)) if (k.startsWith('DEVTEAM_') && !['DEVTEAM_HUB_PORT', 'DEVTEAM_BOX', 'DEVTEAM_MEMORY_RECORD', 'DEVTEAM_OPERATOR_COMMAND', 'DEVTEAM_UPLOAD_MAX'].includes(k)) delete env[k];
  const p = spawn(process.execPath, [KIT, 'hub'], { cwd: base, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let said = '';
  p.stdout.on('data', (b) => { said += b; });
  p.stderr.on('data', (b) => { said += b; });
  later(() => (p.exitCode === null && p.signalCode === null ? new Promise((r) => { p.once('exit', r); try { process.kill(-p.pid, 'SIGKILL'); } catch { r(); } }) : undefined));
  await until(() => p.exitCode !== null || /hub on http/.test(said), 'the hub');
  assert.equal(p.exitCode, null, said);
  const files = path.join(base, 'files');
  fs.mkdirSync(files);
  const file = (name, body) => { const f = path.join(files, name); fs.writeFileSync(f, body); return f; };
  const storeFile = path.join(home, '.devteam', `operator-${port}`, 'threads.jsonl');
  const store = () => (fs.existsSync(storeFile) ? cliRead(fs.readFileSync, fs, storeFile, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const failures = () => { const f = path.join(home, '.devteam', `hub-${port}-action-failures.jsonl`); return fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []; };
  const turns = () => store().flatMap((l) => (l.type === 'thread' ? (l.turns ?? []) : l.type === 'turn' ? [l] : []));
  return { port, url: `http://127.0.0.1:${port}/`, file, store, failures, turns, root: path.join(home, '.devteam', 'uploads', `hub-${port}`) };
}

async function page(chrome, later, url, ua, { cookie = null } = {}) {
  const p = await chrome.newPage();
  later(() => p.close());
  for (const d of ['Page', 'Runtime', 'Network']) await p.send(`${d}.enable`);
  await p.send('Page.setInterceptFileChooserDialog', { enabled: true });
  await p.send('Emulation.setUserAgentOverride', { userAgent: ua, platform: ua === MAC_UA ? 'MacIntel' : 'Linux x86_64' });
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  if (cookie) await p.send('Network.setCookie', { name: 'devteam_session', value: cookie, url, httpOnly: true });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
  await p.send('Page.navigate', { url });
  const soon = (expr, what, ms = 15000) => until(() => p.ev(expr).catch(() => false), what, ms);
  await soon(`document.readyState === 'complete' && typeof TL === 'object' && TL.avail === true && !document.getElementById('tl').hidden`, 'the hub and its Threads dock');
  // the Enter key as a keyboard sends it (a new line where nothing takes it), with modifiers
  const enter = async (mods = 0) => {
    const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: mods };
    await p.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, text: '\r', unmodifiedText: '\r' });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  };
  const setFiles = async (sel, paths) => {
    const { root } = await p.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    assert.ok(nodeId, `no ${sel}`);
    await p.send('DOM.setFileInputFiles', { nodeId, files: paths });
  };
  // a card for a new thread, from the dock's New
  const fresh = async () => {
    await p.ev(`(() => { if (document.getElementById('tl-panel').hidden) document.getElementById('tl-pill').click(); document.getElementById('tl-new').click(); })()`);
    await soon(`!document.getElementById('tl-card').hidden && document.getElementById('tl-card').dataset.key === 'new:none' && document.activeElement?.id === 'tl-c-text'`, 'a card for a new thread');
    await p.ev(FRAMES);
  };
  const value = () => p.ev(`document.getElementById('tl-c-text').value`);
  const setValue = (v) => p.ev(`(() => { const f = document.getElementById('tl-c-text'); f.value = ${J(v)}; f.dispatchEvent(new Event('input', { bubbles: true })); f.focus(); })()`);
  const posts = () => p.ev('window.__posts');
  return { p, soon, enter, setFiles, fresh, value, setValue, posts };
}

// The box's shape, as drawn: the field inside one .cbox, its pills, its bottom row, and Send beside it.
const SHAPE = `(() => {
  const f = document.getElementById('tl-c-text');
  if (!f) return { missing: '#tl-c-text' };
  const b = f.closest('.cbox');
  if (!b) return { field: true, box: false };
  const r = b.getBoundingClientRect(), row = b.parentElement;
  const btn = row?.classList.contains('cb-row') ? row.querySelector(':scope > [data-tl-send]') : null;
  const br = btn?.getBoundingClientRect();
  return {
    field: true, box: true,
    bordered: getComputedStyle(b).borderTopStyle !== 'none' && getComputedStyle(f).borderTopStyle === 'none',
    pills: !!b.querySelector(':scope > .pills'),
    clip: !!b.querySelector(':scope > .cbar [data-cb-clip]'),
    hint: b.querySelector(':scope > .cbar .cb-hint')?.textContent ?? null,
    button: btn ? (br.left >= r.right - 0.5 && Math.abs(br.bottom - r.bottom) <= 2 ? 'right, bottom-aligned' : 'misplaced ' + JSON.stringify({ box: [r.right, r.bottom], btn: [br.left, br.bottom] })) : 'not beside the box',
  };
})()`;
const BOX = (hint) => ({ field: true, box: true, bordered: true, pills: true, clip: true, hint, button: 'right, bottom-aligned' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('hub text box: the thread box, new and on an operator thread, is one box with the paperclip, pills and hint, Send to its right; Cmd/Ctrl+Enter sends, Enter and Shift+Enter are new lines', { skip: SKIP, timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const H = await laptopHub(t, later);
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, H.url, LINUX_UA);

  await t.test('hub text box: a new thread\'s box, off macOS', async () => {
    await P.fresh();
    assert.deepEqual(await P.p.ev(SHAPE), BOX(CTRL_HINT));
  });
  await t.test('hub text box: Enter and Shift+Enter are new lines, and send nothing', async () => {
    await P.fresh();
    await P.setValue('one');
    await P.enter(0);
    await P.enter(SHIFT);
    await sleep(400);
    assert.deepEqual(await P.posts(), [], 'Enter and Shift+Enter post nothing');
    assert.equal(await P.value(), 'one\n\n', 'each a new line');
  });
  await t.test('hub text box: Ctrl+Enter that ends an input method\'s composition sends nothing', async () => {
    await P.fresh();
    await P.setValue('kana');
    await P.p.ev(`document.getElementById('tl-c-text').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }))`);
    await sleep(400);
    assert.deepEqual(await P.posts(), [], 'a composing Enter sends nothing');
  });
  await t.test('hub text box: off macOS, Ctrl+Enter sends; Cmd, Alt and Ctrl+Shift with Enter do not', async () => {
    await P.fresh();
    await P.setValue('one');
    for (const m of [META, ALT, CTRL | SHIFT]) await P.enter(m);
    await sleep(400);
    assert.deepEqual(await P.posts(), [], 'only Ctrl+Enter sends');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === 1`, 'the send');
    assert.deepEqual((await P.posts()).map((x) => [x.action, x.body.text]), [['thread-new', 'one']]);
    await until(() => H.turns().some((u) => u.text === 'one'), 'the thread kept');
    await P.soon(`String(TL.open).startsWith('ot-') && TL.pend.length === 0`, 'the card is the operator thread');
  });
  await t.test('hub text box: the operator thread\'s box is the same box', async () => {
    await P.p.ev(FRAMES);
    assert.deepEqual(await P.p.ev(SHAPE), BOX(CTRL_HINT));
  });
  await t.test('hub text box: in the operator thread, Enter is a new line and Ctrl+Enter says', async () => {
    await P.setValue('two');
    await P.enter(0);
    await sleep(400);
    assert.equal((await P.posts()).length, 1, 'Enter says nothing in the thread');
    assert.equal(await P.value(), 'two\n');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === 2`, 'the say');
    assert.deepEqual((await P.posts())[1].action, 'thread-say');
    assert.equal((await P.posts())[1].body.text, 'two');
    assert.match((await P.posts())[1].body.client, /^c-[0-9a-f]{32}$/, 'its Send id reaches the hub');
  });
  const M = await page(chrome, later, H.url, MAC_UA);
  await t.test('hub text box: on macOS the hint is ⌘↵', async () => {
    await M.fresh();
    assert.deepEqual(await M.p.ev(SHAPE), BOX(MAC_HINT));
  });
  await t.test('hub text box: on macOS Cmd+Enter sends; Ctrl+Enter does not', async () => {
    await M.fresh();
    await M.setValue('three');
    await M.enter(CTRL);
    await sleep(400);
    assert.deepEqual(await M.posts(), [], 'Ctrl+Enter on a Mac sends nothing');
    await M.enter(META);
    await M.soon(`window.__posts.length === 1`, 'the send');
    assert.equal((await M.posts())[0].body.text, 'three');
  });
});

test('hub box files: the paperclip, a drop and a pasted image become pills, upload through POST /upload and go with new and say; × removes one; over the limit, no pill and the limit named', { skip: SKIP, timeout: 400000 }, async (t) => {
  const later = cleanup(t);
  const H = await laptopHub(t, later);
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, H.url, LINUX_UA);
  const BOXSEL = '#tl-card .cbox';
  const pills = () => P.p.ev(`[...document.querySelectorAll('${BOXSEL} .att-pill')].map((x) => [x.querySelector('.pill-name')?.textContent, x.dataset.pillState])`);

  await t.test('hub box files: two by the paperclip, one dropped, one image pasted: four pills, each uploaded', async () => {
    await P.fresh();
    await P.p.ev(`document.querySelector('${BOXSEL} [data-cb-clip]').click()`);
    assert.equal(await P.p.ev('window.__choosers'), 1, 'the paperclip opens the box\'s chooser');
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('a.txt', 'alpha'), H.file('b.txt', 'bravo')]);
    await P.p.ev(`window.__drop(document.querySelector('${BOXSEL}'), [{ name: 'c.txt', text: 'charlie' }])`);
    assert.equal(await P.p.ev(`window.__paste(document.getElementById('tl-c-text'), [{ name: 'image.png', png: true }])`), true, 'a pasted file is the box\'s');
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 4`, 'four uploaded pills');
    assert.deepEqual((await pills()).map(([n]) => n), ['a.txt', 'b.txt', 'c.txt', 'image.png']);
    assert.equal((await P.p.ev('window.__ups')).length, 4, 'each through POST /upload');
    // pasted words stay the browser's: no pill, not held
    assert.equal(await P.p.ev(`window.__paste(document.getElementById('tl-c-text'), [], 'words')`), false, 'pasted words are the browser\'s');
    assert.equal((await pills()).length, 4);
  });
  await t.test('hub box files: × removes one; Ctrl+Enter posts the rest with thread-new, kept on the turn', async () => {
    await P.p.ev(`[...document.querySelectorAll('${BOXSEL} .att-pill')].find((x) => x.querySelector('.pill-name').textContent === 'b.txt').querySelector('[data-pill-remove]').click()`);
    assert.deepEqual((await pills()).map(([n]) => n), ['a.txt', 'c.txt', 'image.png']);
    await P.setValue('with files');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === 1`, 'the send');
    const [sent] = await P.posts();
    assert.equal(sent.action, 'thread-new');
    assert.deepEqual(sent.body.files?.map((f) => f.name), ['a.txt', 'c.txt', 'image.png'], 'the files posted with the words');
    await until(() => H.turns().some((u) => u.text === 'with files'), 'the thread kept');
    const turn = H.turns().find((u) => u.text === 'with files');
    assert.deepEqual(turn.files.map((f) => f.name), ['a.txt', 'c.txt', 'image.png']);
    for (const f of turn.files) assert.ok(f.path.startsWith(`${fs.realpathSync(H.root)}/`), `${f.path} is in the hub's folder`);
    assert.equal(await P.p.ev(`document.querySelectorAll('${BOXSEL} .att-pill').length`), 0, 'the pills went with the words');
  });
  await t.test('hub box files: in the operator thread, a file goes with say; a file alone is sent as "1 file dropped"', async () => {
    await P.soon(`String(TL.open).startsWith('ot-') && TL.pend.length === 0`, 'the card is the operator thread');
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('d.txt', 'delta')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'its pill');
    await P.setValue('');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === 2`, 'the say');
    const say = (await P.posts())[1];
    assert.deepEqual([say.action, say.body.text, say.body.files?.map((f) => f.name)], ['thread-say', '1 file dropped', ['d.txt']]);
    await until(() => H.turns().some((u) => u.text === '1 file dropped' && u.files?.length === 1), 'kept on the turn');
  });
  await t.test('hub box files: a file over the limit gets no pill, and the box names the limit', async () => {
    // five times the limit: the hub answers 413 from the declared size and closes; the page still reads the answer
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('big.bin', Buffer.alloc(5 * LIMIT))]);
    await P.soon(`/over the 1 MB limit for a file/.test(document.getElementById('e-tl').textContent)`, 'the limit named');
    assert.match(await P.p.ev(`document.getElementById('e-tl').textContent`), /big\.bin/);
    assert.equal(await P.p.ev(`document.querySelectorAll('${BOXSEL} .att-pill').length`), 0, 'no pill');
  });
  const pillCount = (state = 'ok') => P.p.ev(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="${state}"]').length`);
  // each × redraws the pills, so the first one is found again each time
  const clearPills = () => P.p.ev(`(() => { for (let b, i = 0; (b = document.querySelector('${BOXSEL} [data-pill-remove]')) && i < 20; i++) b.click(); return document.querySelectorAll('${BOXSEL} .att-pill').length; })()`);
  await t.test('hub box files: a real drag of a file onto the box is a pill; dropped elsewhere on the hub it is refused with the hint', async () => {
    await P.fresh();
    const drag = async (sel, file) => {
      const at = await P.p.at(sel);
      const data = { items: [], files: [file], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await P.p.send('Input.dispatchDragEvent', { type, x: at.x, y: at.y, data });
    };
    await drag(`${BOXSEL} textarea`, H.file('real.txt', 'dragged'));
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'the dragged file\'s pill');
    assert.equal(await P.p.ev(`document.querySelector('${BOXSEL} .pill-name').textContent`), 'real.txt');
    await drag('#tabs', H.file('stray.txt', 'stray'));
    await P.soon(`!document.getElementById('drop-hint').hidden`, 'the hub\'s hint, off the box');
    assert.equal(await pillCount(), 1, 'nothing added off the box');
    await clearPills();
  });
  await t.test('hub box files: a file added while the first words are on their way goes with the thread', async () => {
    await P.fresh();
    await P.setValue('first words');
    await P.p.ev(`window.__hold = 'thread-new'`);
    await P.enter(CTRL);
    await P.soon(`String(document.getElementById('tl-card').dataset.key).startsWith('pending-')`, 'the thread on its way');
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('late.txt', 'late')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'its pill');
    await P.p.ev('window.__release()');
    await P.soon(`String(document.getElementById('tl-card').dataset.key).startsWith('ot-') && TL.pend.length === 0`, 'the thread named');
    assert.equal(await pillCount(), 1, 'the pill stayed with the thread');
    const n = (await P.posts()).length;
    await P.setValue('and the file');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === ${n + 1}`, 'the say');
    const say = (await P.posts())[n];
    assert.deepEqual([say.action, say.body.files?.map((f) => f.name)], ['thread-say', ['late.txt']]);
  });
  await t.test('hub box files: a refused first send gives back the words and the pills', async () => {
    await P.fresh();
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('kept.txt', 'kept')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'its pill');
    await P.setValue('try this');
    await P.p.ev(`window.__fail = 'thread-new'`);
    await P.enter(CTRL);
    await P.soon(`${opMsg('refused for the test')}`, 'the refusal');
    assert.equal(await P.value(), 'try this', 'the words back');
    // reported for the box's operator by its status alone: nothing the hub or the owner said
    await P.soon(`window.__reports.some((x) => x.action === 'thread-new')`, 'its report');
    const rep = await P.p.ev(`window.__reports.filter((x) => x.action === 'thread-new').at(-1)`);
    assert.deepEqual({ ...rep, at: 0, client: 0, id: 0 }, { action: 'thread-new', status: 400, files: 1, at: 0, client: 0, id: 0 });
    assert.match(`${rep.client} ${rep.id}`, /^c-[0-9a-f]{32} pending-\d+$/);
    // the send carried that id to the hub too, so the hub's own line and the report pair on it
    assert.equal((await P.posts()).filter((x) => x.action === 'thread-new').at(-1).body.client, rep.client);
    assert.doesNotMatch(JSON.stringify(await P.p.ev('window.__reports')), /try this|kept\.txt|refused for the test/);
    assert.deepEqual((await pills()).map(([n]) => n), ['kept.txt'], 'the pill back');
    await clearPills();
    await P.setValue('');
  });
  await t.test('hub box files: a send and its report the gateway both refuses wait in the tab and go with the next good read', async () => {
    const waits = `(JSON.parse(sessionStorage.getItem('devteam:hub-action-failures') || '{}').items ?? []).length`;
    const came = (status, action) => H.failures().filter((l) => l.source === 'page' && l.status === status && l.action === action);
    for (const status of [502, 403]) {
      await P.fresh();
      await P.setValue(`private words ${status}`);
      await P.p.ev(`window.__gate = ${status}; true`);
      await P.enter(CTRL);
      await P.soon(`${waits} === 1`, 'its report waiting');
      assert.deepEqual(came(status, 'thread-new'), [], 'the hub heard of nothing');
      // no press: the page's regular read brings it
      await P.p.ev('window.__gate = 0; true');
      await until(() => came(status, 'thread-new').length === 1, 'the report', 30000);
      await P.soon(`${waits} === 0`, 'and none waiting');
      await P.setValue('');
    }
    // signed out: the hub loads again at once, and the report goes after it
    for (const [action, go] of [['thread-new', () => P.enter(CTRL)], ['upload', () => P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('Secret name.txt', 'x')])]]) {
      await P.fresh();
      await P.setValue('private words signed out');
      await P.p.ev('window.__stays = true; window.__gate = 401; true');
      await go();
      await P.soon(`window.__stays === undefined && document.readyState === 'complete' && typeof TL === 'object' && TL.avail === true`, 'the page loaded again');
      await until(() => came(401, action).length === 1, `the ${action} report`, 30000);
    }
    assert.doesNotMatch(JSON.stringify(H.failures()), /private words|Nothing answers|Secret name/);
  });
  await t.test('hub box files: nothing is sent while a file is uploading', async () => {
    await P.fresh();
    await P.p.ev(`window.__hold = 'upload'`);
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('slow.txt', 'slow')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="up"]').length === 1`, 'uploading');
    const n = (await P.posts()).length;
    await P.setValue('wait');
    await P.enter(CTRL);
    await sleep(400);
    assert.equal(await P.p.ev(`document.getElementById('e-tl').textContent`), 'Wait for the files to finish uploading.');
    assert.equal((await P.posts()).length, n, 'nothing posted');
    await P.p.ev('window.__release()');
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'uploaded');
    await clearPills();
    await P.setValue('');
  });
  await t.test('hub box files: an eleventh file is refused, with no upload', async () => {
    await P.fresh();
    const ups = (await P.p.ev('window.__ups')).length;
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, Array.from({ length: 11 }, (_, i) => H.file(`n${i}.txt`, `n${i}`)));
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 10`, 'ten pills');
    assert.match(await P.p.ev(`document.getElementById('e-tl').textContent`), /^n10\.txt wasn't attached: at most 10 files go with one message$/);
    assert.equal((await P.p.ev('window.__ups')).length - ups, 10, 'ten uploads');
    await clearPills();
  });
  await t.test('hub box files: on a closed thread, files reopen it and are said into it; a refused say gives them back', async () => {
    const id = await P.p.ev(`TL.threads.find((x) => x.status === 'open' && !x.pending)?.id`);
    assert.ok(id, 'an open thread');
    const close = async () => {
      await P.p.ev(`tlOpen(${J(id)})`);
      await P.soon(`TL.open === ${J(id)} && !!document.querySelector('[data-tl-end]')`, 'the thread open');
      await P.p.ev(`document.querySelector('[data-tl-end]').click()`);
      await P.soon(`TL.threads.find((x) => x.id === ${J(id)})?.status === 'closed' && TL.pend.length === 0`, 'closed');
      await P.p.ev(`tlOpen(${J(id)})`);
      await P.soon(`TL.open === ${J(id)} && document.getElementById('tl-card').dataset.key === ${J(id)}`, 'the closed thread\'s card');
    };
    await close();
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('back.txt', 'back')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'its pill');
    let n = (await P.posts()).length;
    await P.setValue('back again');
    await P.enter(CTRL);
    await P.soon(`window.__posts.length === ${n + 2}`, 'reopen, then say');
    const [re, say] = (await P.posts()).slice(n);
    assert.deepEqual([re.action, re.body], ['thread-reopen', { id }], 'the reopen carries no files');
    assert.deepEqual([say.action, say.body.text, say.body.files?.map((f) => f.name)], ['thread-say', 'back again', ['back.txt']]);
    assert.match(say.body.client, /^c-[0-9a-f]{32}$/, 'its Send id, said after a reopen');
    await until(() => H.turns().some((u) => u.text === 'back again' && u.files?.length === 1), 'kept on the turn');
    await P.soon(`TL.pend.length === 0`, 'settled');
    await close();
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file('again.txt', 'again')]);
    await P.soon(`document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"]').length === 1`, 'its pill');
    n = (await P.posts()).length;
    await P.p.ev(`window.__fail = 'thread-say'`);
    await P.setValue('once more');
    await P.enter(CTRL);
    await P.soon(`${opMsg('refused for the test', `op-thread:${id}`)}`, 'the say refused');
    assert.deepEqual((await P.posts()).slice(n).map((x) => x.action), ['thread-reopen', 'thread-say']);
    assert.equal(await P.value(), 'once more', 'the words back');
    assert.deepEqual((await pills()).map(([x]) => x), ['again.txt'], 'the pill back');
    await clearPills();
    await P.setValue('');
  });
  await t.test('hub box files: at View, the paperclip, a drop and a paste give the toast and upload nothing', async () => {
    await P.fresh();
    // View, as /box.json's level makes it (kit-250's viewOnly: the class, the badge and the capturing listener)
    await P.p.ev(`(() => { window.__box = box; box = { ...(box || {}), level: 'view' }; viewOnly(); })()`);
    try {
      const ups = (await P.p.ev('window.__ups')).length, choosers = await P.p.ev('window.__choosers');
      assert.equal(await P.p.ev(`getComputedStyle(document.querySelector('${BOXSEL} [data-cb-clip]')).opacity`), '0.45', 'the paperclip greyed');
      const toast = `(document.querySelector('.oa-toast')?.textContent ?? '')`;
      const said = async (what, act) => {
        await P.p.ev(`(() => { const t = document.querySelector('.oa-toast'); if (t) t.textContent = ''; viewToastAt = 0; })()`);
        await P.p.ev(act);
        await P.soon(`${toast} === 'View only: you can look, but not change anything'`, `${what}: the toast`);
      };
      await said('the paperclip', `document.querySelector('${BOXSEL} [data-cb-clip]').click()`);
      await said('a drop', `window.__drop(document.querySelector('${BOXSEL}'), [{ name: 'v.txt', text: 'v' }])`);
      await said('a paste', `window.__paste(document.getElementById('tl-c-text'), [{ name: 'v.png', png: true }])`);
      await sleep(400);
      assert.equal(await P.p.ev('window.__choosers'), choosers, 'no chooser opened');
      assert.equal((await P.p.ev('window.__ups')).length, ups, 'nothing uploaded');
      assert.equal(await pillCount('up') + await pillCount(), 0, 'no pill');
    } finally { await P.p.ev(`(() => { box = window.__box; viewOnly(); })()`); }
  });
});

// kit-1108: a pill belongs to the card it was added to. While a new thread's first words are on their way its
// card is pending-N; opening another thread then moves nothing, the pending card's pills go to the id the send
// resolves to (or back to the draft if it is refused), and a refused send's own files go back to the card they
// were sent from, whichever card is showing when the refusal lands.
test('hub box pills: a pill stays with the card it was added to while a first send is on its way, and a refused send gives its files back to their own card', { skip: SKIP, timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const H = await laptopHub(t, later);
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, H.url, LINUX_UA);
  const BOXSEL = '#tl-card .cbox';
  const pills = () => P.p.ev(`[...document.querySelectorAll('${BOXSEL} .att-pill')].map((x) => x.querySelector('.pill-name')?.textContent)`);
  // each case starts with no pill anywhere
  const reset = () => P.p.ev(`(() => { ATTACH.clear(); for (const b of document.querySelectorAll('${BOXSEL} > .pills')) b.innerHTML = ''; if (document.getElementById('e-tl')) document.getElementById('e-tl').textContent = ''; unflash('op-thread:*'); })()`);
  const attach = async (name) => {
    await P.setFiles(`${BOXSEL} input[data-cb-file]`, [H.file(name, name)]);
    await P.soon(`[...document.querySelectorAll('${BOXSEL} .att-pill[data-pill-state="ok"] .pill-name')].some((x) => x.textContent === ${J(name)})`, `${name}'s pill`);
  };
  const open = async (id) => {
    await P.p.ev(`tlOpen(${J(id)})`);
    await P.soon(`TL.open === ${J(id)} && document.getElementById('tl-card').dataset.key === ${J(id)}`, `${id}'s card`);
  };
  const idOf = (title) => P.p.ev(`TL.threads.find((x) => x.title === ${J(title)} && !x.pending && !String(x.id).startsWith('pending-'))?.id ?? null`);
  // a thread started from a new card and settled under its own id
  const start = async (words) => {
    await P.fresh();
    await P.setValue(words);
    await P.enter(CTRL);
    await P.soon(`TL.pend.length === 0 && TL.threads.some((x) => x.title === ${J(words)} && String(x.id).startsWith('ot-'))`, `the thread "${words}"`);
    return idOf(words);
  };
  // first words from the new card shown now, held on their way: the card is pending-N
  const sendHeld = async (words) => {
    await P.setValue(words);
    await P.p.ev(`window.__hold = 'thread-new'`);
    await P.enter(CTRL);
    await P.soon(`String(document.getElementById('tl-card').dataset.key).startsWith('pending-')`, 'the thread on its way');
  };
  const refusal = `${opMsg('refused for the test')}`;
  const other = await start('another thread');
  const mine = await start('my thread');
  assert.ok(other && mine, 'two threads to open');

  await t.test('hub box pills: opening another thread while the first words are on their way moves no pill to it', async () => {
    await reset();
    await P.fresh();
    await sendHeld('one');
    await attach('late1.txt');
    await open(other);
    const seen = await pills();
    await P.p.ev('window.__release()');
    await P.soon(`TL.pend.length === 0 && TL.threads.some((x) => x.title === 'one' && String(x.id).startsWith('ot-'))`, 'the thread named');
    assert.deepEqual(seen, [], 'no pill moved to the thread opened meanwhile');
    assert.deepEqual(await P.p.ev(`(ATTACH.get(${J(other)}) || []).map((p) => p.name)`), [], 'nor after the send resolved');
  });
  await t.test('hub box pills: the pending card\'s pill goes to the thread its first words started', async () => {
    await reset();
    await P.fresh();
    await sendHeld('two');
    await attach('late2.txt');
    await open(other);
    await P.p.ev('window.__release()');
    await P.soon(`TL.pend.length === 0 && TL.threads.some((x) => x.title === 'two' && String(x.id).startsWith('ot-'))`, 'the thread named');
    await open(await idOf('two'));
    assert.deepEqual(await pills(), ['late2.txt'], 'the pill on the thread its words started');
  });
  await t.test('hub box pills: a refused first send leaves the pending card\'s pill on its draft, not on a thread opened meanwhile', async () => {
    await reset();
    await P.fresh();
    await sendHeld('three');
    await attach('late3.txt');
    await open(other);
    await P.p.ev('window.__release(true)');
    await P.soon(`TL.pend.length === 0 && ${refusal}`, 'the refusal');
    await P.fresh();
    assert.deepEqual(await pills(), ['late3.txt'], 'the pill back on the draft');
  });
  await t.test('hub box pills: a refused first send gives its files back to the draft, not to the card showing', async () => {
    await reset();
    await P.fresh();
    await attach('first.txt');
    await sendHeld('four');
    await open(other);
    await P.p.ev('window.__release(true)');
    await P.soon(`TL.pend.length === 0 && ${refusal}`, 'the refusal');
    await P.fresh();
    assert.deepEqual(await pills(), ['first.txt'], 'the sent file back on the draft');
  });
  await t.test('hub box pills: a refused say gives its files back to its own thread, not to the card showing', async () => {
    await reset();
    await open(mine);
    await attach('said.txt');
    await P.setValue('say this');
    await P.p.ev(`window.__hold = 'thread-say'`);
    await P.enter(CTRL);
    await P.soon(`TL.pend.some((x) => !x.confirmed) && document.querySelectorAll('${BOXSEL} .att-pill').length === 0`, 'the say on its way');
    await open(other);
    await P.p.ev('window.__release(true)');
    await P.soon(`TL.pend.length === 0 && ${refusal}`, 'the refusal');
    await open(mine);
    assert.deepEqual(await pills(), ['said.txt'], 'the file back on its own thread');
  });
  // a second send from the pending card waits for the first (tlQueue), so it is refused or sent after it
  const queueSecond = async (name, words) => {
    await attach(name);
    await P.setValue(words);
    await P.enter(CTRL);
    await P.soon(`TL.pend.filter((x) => !x.confirmed).length === 2 && document.querySelectorAll('${BOXSEL} .att-pill').length === 0`, 'the second send queued');
  };
  await t.test('hub box pills: a second send queued on the pending card, refused with the first, gives its files back to the draft', async () => {
    await reset();
    await P.fresh();
    await sendHeld('five');
    await queueSecond('queued.txt', 'and more');
    await open(other);
    await P.p.ev('window.__release(true)');
    await P.soon(`TL.pend.length === 0 && ${opMsg("wasn't started")}`, 'both refused');
    // the second's report names the first Send as its cause, by id
    const [one, two] = await P.p.ev('window.__reports.slice(-2)');
    assert.deepEqual([one.action, one.status, one.message], ['thread-new', 400, undefined]);
    assert.deepEqual([two.action, two.status, two.message, two.cause], ['thread-say', undefined, 'not sent: the thread it was for was never started', one.client]);
    await P.fresh();
    assert.deepEqual(await pills(), ['queued.txt'], 'the queued file back on the draft');
  });
  await t.test('hub box pills: a second send queued on the pending card, refused after the first is sent, gives its files back to the thread started', async () => {
    await reset();
    await P.fresh();
    await sendHeld('six');
    await queueSecond('after.txt', 'then this');
    await open(other);
    await P.p.ev(`window.__fail = 'thread-say'`);
    await P.p.ev('window.__release()');
    await P.soon(`TL.pend.length === 0 && ${refusal} && TL.threads.some((x) => x.title === 'six' && String(x.id).startsWith('ot-'))`, 'the first sent, the second refused');
    await open(await idOf('six'));
    assert.deepEqual(await pills(), ['after.txt'], 'the queued file on the thread started');
  });
  await t.test('hub box pills: opening a pending card from a draft moves no pill to it', async () => {
    await reset();
    await P.fresh();
    await sendHeld('seven');
    const pend = await P.p.ev(`document.getElementById('tl-card').dataset.key`);
    await P.fresh();
    await attach('draft.txt');
    await open(pend);
    const seen = await pills();
    await P.p.ev('window.__release()');
    await P.soon(`TL.pend.length === 0 && TL.threads.some((x) => x.title === 'seven' && String(x.id).startsWith('ot-'))`, 'the thread named');
    assert.deepEqual(seen, [], 'no pill moved to the pending card');
  });
});

test('hub box files: on a box, the page uploads through the gateway\'s POST /upload and the files go with the post', { skip: SKIP, timeout: 240000 }, async (t) => {
  const later = cleanup(t);
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-hub-text-box-gw-')));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  // the hub behind the gateway: a stand-in on DEVTEAM_HUB_PORT that lists nothing and records the owner's posts
  const seen = [];
  const hub = http.createServer((q, s) => {
    let b = '';
    q.on('data', (c) => { b += c; });
    q.on('end', () => {
      if (q.method === 'POST' && q.url.startsWith('/operator/')) { seen.push({ action: q.url.slice(10), body: JSON.parse(b) }); s.writeHead(200, { 'content-type': 'application/json' }); return void s.end(J({ out: 'ot-20261130-000000000-abcdef\nrecorded; no operator is running here' })); }
      s.writeHead(200, { 'content-type': 'application/json' });
      s.end(J(q.url.startsWith('/operator/') ? { threads: [], operator: { state: 'missing', can_start: false, box: true } } : { hub: 1, instances: [] }));
    });
  });
  await new Promise((r, j) => { hub.once('error', j); hub.listen(Number(process.env.DEVTEAM_HUB_PORT), '127.0.0.1', r); });
  later(() => new Promise((r) => { hub.closeAllConnections?.(); hub.close(r); }));
  const dir = path.join(base, 'gw');
  fs.mkdirSync(dir);
  const now = Date.now();
  const token = crypto.randomBytes(32);
  const sha = (b) => crypto.createHash('sha256').update(b).digest();
  fs.writeFileSync(path.join(dir, 'state.json'), J({
    passkeys: [{ id: 'k-owner', userId: 'u', jwk: {}, alg: -7, signCount: 0, name: 'passkey 1', rp: 'box.localhost', createdAt: new Date(now).toISOString() }], claimHash: null,
    sessions: [{ hash: sha(token).toString('base64url'), method: 'k-owner', at: now, expires: now + 3600e3 }],
  }));
  const uploads = path.join(base, 'uploads');
  fs.mkdirSync(uploads, { mode: 0o750 });
  const ttydPage = path.join(base, 'ttyd.html');
  fs.writeFileSync(ttydPage, 'ttyd');
  const port = await freePort();
  const g = G.createGateway({ publicUrl: `http://box.localhost:${port}`, dir, ttydPort: await freePort(), ttydPage, uploadsDir: uploads, hubPage: HUB_PAGE, uploadMax: LIMIT, log: () => {} });
  await new Promise((r, j) => { g.server.once('error', j); g.server.listen(port, '127.0.0.1', r); });
  later(() => new Promise((r) => { g.server.closeAllConnections?.(); g.server.close(r); }));
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, `http://box.localhost:${port}/`, LINUX_UA, { cookie: token.toString('base64url') });
  const f = path.join(base, 'shot.txt');
  fs.writeFileSync(f, 'from the box');
  await P.fresh();
  await P.setFiles('#tl-card .cbox input[data-cb-file]', [f]);
  await P.soon(`document.querySelectorAll('#tl-card .cbox .att-pill[data-pill-state="ok"]').length === 1`, 'its pill, uploaded');
  const stored = fs.readdirSync(uploads).flatMap((d) => fs.readdirSync(path.join(uploads, d)).map((n) => path.join(uploads, d, n)));
  assert.equal(stored.length, 1, 'stored by the gateway, under its uploads root');
  assert.equal(cliRead(fs.readFileSync, fs, stored[0], 'utf8'), 'from the box');
  await P.setValue('from a box');
  await P.enter(CTRL);
  await until(() => seen.length === 1, 'the post, through the gateway');
  assert.equal(seen[0].action, 'thread-new');
  assert.deepEqual(seen[0].body.files?.map((x) => [x.name, x.path, x.bytes]), [['shot.txt', stored[0], 12]], 'the stored file posted with the words');
  // over the gateway's limit (uploadMax, five times over): no pill, the limit named
  // the stand-in lists no thread, so the sent card goes away: a new one for the next file
  await P.fresh();
  const big = path.join(base, 'big.bin');
  fs.writeFileSync(big, Buffer.alloc(5 * LIMIT));
  await P.setFiles('#tl-card .cbox input[data-cb-file]', [big]);
  await P.soon(`/over the 1 MB limit for a file/.test(document.getElementById('e-tl').textContent)`, 'the gateway\'s limit named');
  assert.equal(await P.p.ev(`document.querySelectorAll('#tl-card .cbox .att-pill').length`), 0, 'no pill');
});

test('hub text box grows: one line when empty, to 160 px, then it scrolls; and the measure check passes', { skip: SKIP, timeout: 280000 }, async (t) => {
  const later = cleanup(t);
  const H = await laptopHub(t, later);
  const chrome = await openChrome();
  later(() => chrome.close());
  const P = await page(chrome, later, H.url, LINUX_UA);
  const size = () => P.p.ev(`(() => { const f = document.getElementById('tl-c-text'); return { h: f.getBoundingClientRect().height, scrolls: f.scrollHeight > f.clientHeight + 1, overflow: getComputedStyle(f).overflowY }; })()`);

  await t.test('hub text box grows: 34 px empty, 160 px at most, then scrolling', async () => {
    await P.fresh();
    const empty = await size();
    assert.ok(Math.abs(empty.h - 34) <= 2, `empty: ${empty.h} px, not 34`);
    const heights = [];
    for (let i = 0; i < 14; i++) { await P.p.key('x'); await P.enter(0); heights.push((await size()).h); }
    assert.ok(heights[1] > empty.h + 10, `it grows with its lines: ${heights.join(', ')}`);
    const full = await size();
    assert.ok(Math.abs(full.h - 160) <= 8, `at most 160 px: ${full.h}`);
    assert.equal(full.scrolls, true, 'the rest scrolls inside');
    assert.equal(full.overflow, 'auto');
    for (let i = 0; i < 4; i++) { await P.p.key('y'); await P.enter(0); }
    assert.ok(Math.abs((await size()).h - full.h) <= 0.5, 'it stops growing');
    await P.setValue('');
    assert.ok(Math.abs((await size()).h - 34) <= 2, 'emptied, one line again');
  });

  await t.test('hub text box: the measure check passes at 1440, 720 and 390 px, empty and grown with two pills, light and dark', async () => {
    // measure.mjs skips what a scrolling or clipping container holds, and .no-shell regions: each such ancestor
    // of the box is fixed at its own width and overflows visible for the measure, then put back
    const expose = `(() => {
      const b = document.getElementById('tl-c-text')?.closest('.cbox');
      if (!b) return false;
      window.__exposed = [];
      for (let x = b.parentElement; x && x !== document.body; x = x.parentElement) {
        if (!/auto|scroll|hidden|clip/.test(getComputedStyle(x).overflowX)) continue;
        window.__exposed.push([x, x.style.width, x.style.overflow]);
        x.style.width = getComputedStyle(x).width; x.style.overflow = 'visible';
      }
      return true;
    })()`;
    const unexpose = `(() => { for (const [x, w, o] of window.__exposed ?? []) { x.style.width = w; x.style.overflow = o; } window.__exposed = []; })()`;
    const IGNORE = DEFAULTS.ignore.replace(', .no-shell', '');
    const BOXRE = /\b(cb-row|cbox|cbar|cb-hint|cb-clip|dropbox|pills|att-pill|pill-[a-z]+)\b/;
    const two = `(() => { const key = document.getElementById('tl-c-text').closest('.cbox').dataset.drop; ATTACH.set(key, [{ id: 'm1', name: 'a-long-name-for-a-screenshot-of-the-page.png', sendName: 'a-long-name-for-a-screenshot-of-the-page.png', size: 48213, type: 'image/png', state: 'ok', why: '', path: '/x/a.png', bytes: 48213 }, { id: 'm2', name: 'notes.txt', sendName: 'notes.txt', size: 120, type: 'text/plain', state: 'ok', why: '', path: '/x/b.txt', bytes: 120 }]); drawPills(key); })()`;
    const grow = `(() => { const f = document.getElementById('tl-c-text'); f.value = Array.from({ length: 14 }, (_, i) => 'line ' + i).join('\\n'); f.dispatchEvent(new Event('input', { bubbles: true })); })()`;
    const clear = `(() => { const f = document.getElementById('tl-c-text'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); const key = f.closest('.cbox')?.dataset.drop; if (key !== undefined) { ATTACH.delete(key); drawPills(key); } })()`;
    const bad = [];
    for (const dark of [false, true]) {
      await P.p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
      for (const [width, height] of SIZES) {
        await P.p.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
        await P.p.ev(`window.dispatchEvent(new Event('resize'))`);
        await P.fresh();
        for (const state of ['empty', 'grown with two pills']) {
          if (state !== 'empty') { await P.p.ev(two); await P.p.ev(grow); }
          await P.p.ev(FRAMES);
          assert.equal(await P.p.ev(expose), true, 'a compound box to measure');
          for (const f of (await measure(P.p, { ignore: IGNORE })).filter((x) => BOXRE.test(x))) bad.push(`${dark ? 'dark' : 'light'} ${width}x${height} ${state}: ${f}`);
          // the box and Send, every part of them, inside the card at every size
          const out = await P.p.ev(`(() => { const row = document.getElementById('tl-c-text').closest('.cb-row'), c = document.getElementById('tl-card').getBoundingClientRect(); return [row, ...row.querySelectorAll('*')].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.left < c.left - 0.5 || r.right > c.right + 0.5); }).map((x) => x.tagName.toLowerCase() + (x.className && typeof x.className === 'string' ? '.' + x.className.split(' ').join('.') : '')); })()`);
          for (const x of out) bad.push(`${dark ? 'dark' : 'light'} ${width}x${height} ${state}: ${x} sticks out of the card`);
          await P.p.ev(unexpose);
        }
        await P.p.ev(clear);
      }
    }
    assert.deepEqual(bad, []);
  });
});
