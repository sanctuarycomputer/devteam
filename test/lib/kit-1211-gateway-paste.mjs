// The shared setup of the gateway-paste test files: the page, the gateway, Chrome and the paste helpers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORTS } from './kit.mjs';
import { canDrive, openChrome } from './chrome.mjs';
import { cliRead } from './cli-source.mjs';

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
delete process.env.DEVTEAM_CLAIM_TOKEN;
export const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const XTERM = 'https://cdn.jsdelivr.net/npm/@xterm/xterm@5.4.0/lib/xterm.js';
const XTERM_SHA256 = '32900c1a490da904f7042f1257c54c259d05c21d220624854c87829fb018e106';
const GATEWAY = PORTS + 40;
export const ORIGIN = `http://term.box.localhost:${GATEWAY}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-paste-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const sha = (b) => crypto.createHash('sha256').update(b).digest();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function xterm() {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(XTERM, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${XTERM}: ${r.status}`);
      const js = Buffer.from(await r.arrayBuffer());
      assert.equal(sha(js).toString('hex'), XTERM_SHA256, 'the pinned xterm.js');
      return js.toString('utf8');
    } catch (e) { if (i === 2) throw e; await sleep(1000 * (i + 1)); }
  }
}
// Put in before any of the page's scripts: a socket that records what is sent and opens or drops when told.
const FAKE_SOCKET = `window.sent = [];
window.WebSocket = class extends EventTarget {
  constructor() { super(); this.readyState = 0; window.sock = this; setTimeout(() => window.sockOpen(), 0); }
  send(d) { window.sent.push(d); }
  close() {}
};
window.sockOpen = () => { window.sock.readyState = 1; window.sock.dispatchEvent(new Event('open')); };
window.sockDrop = () => { window.sock.readyState = 3; };`;
const page = (lib) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>.xterm-helper-textarea{position:absolute;left:-9999em;top:0;opacity:0}</style></head><body><div id="t" style="width:640px;height:300px"></div>
<script class="stand-in">${lib}</script><script class="stand-in">
const sock = new WebSocket('ws://x');
const t = new Terminal();
t.open(document.getElementById('t'));
window.data = []; window.pasted = [];
t.onData((d) => { window.data.push(d); if (sock.readyState === 1) sock.send(d); });
const paste = t.paste.bind(t);
t.paste = (d) => { window.pasted.push(d); paste(d); };
window.term = t;
t.focus();
</script></body></html>`;

export let gateway, chrome, cookie, uploads;
before(async () => {
  if (!canDrive) return;
  const lib = await xterm();
  const dir = path.join(tmp, 'gw');
  fs.mkdirSync(dir);
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const token = crypto.randomBytes(32);
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({
    passkeys: [{ id: 'k-owner', userId: 'u', jwk: {}, alg: -7, signCount: 0, name: 'passkey 1', rp: 'box.localhost', createdAt: iso }], claimHash: null,
    sessions: [{ hash: sha(token).toString('base64url'), method: 'k-owner', at: now, expires: now + 3600e3 }],
  }));
  cookie = token.toString('base64url');
  uploads = path.join(tmp, 'uploads');
  fs.mkdirSync(uploads, { mode: 0o750 });
  const ttydPage = path.join(tmp, 'ttyd.html');
  fs.writeFileSync(ttydPage, page(lib));
  gateway = G.createGateway({ publicUrl: `http://box.localhost:${GATEWAY}`, dir, ttydPort: PORTS + 41, ttydPage, uploadsDir: uploads, log: () => {} });
  await new Promise((ok, no) => { gateway.server.once('error', no); gateway.server.listen(GATEWAY, '127.0.0.1', ok); });
  chrome = await openChrome();
}, { timeout: 150000 });
after(async () => {
  await chrome?.close();
  gateway?.server.closeAllConnections?.();
  if (gateway) await new Promise((r) => gateway.server.close(r));
});

export const WINDOWS = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'Win32' };
export const LINUX = { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'Linux x86_64' };
export const MAC = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', platform: 'MacIntel' };
export async function open(t, who = LINUX) {
  const p = await chrome.newPage();
  t.after(() => p.close());
  for (const d of ['Page', 'Network', 'Runtime']) await p.send(`${d}.enable`);
  await p.send('Emulation.setUserAgentOverride', who);
  await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await p.send('Network.setCookie', { name: 'devteam_session', value: cookie, url: `${ORIGIN}/`, httpOnly: true });
  await p.send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_SOCKET });
  await p.send('Page.navigate', { url: `${ORIGIN}/` });
  const wait = async (expr, what, ms = 10000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await p.ev(expr).catch(() => false)) return; assert.fail(`timed out: ${what}; ${JSON.stringify(await state().catch((e) => e.message))}`); };
  const state = () => p.ev(`({ pasted: window.pasted, data: window.data, sent: window.sent, note: document.getElementById('devteam-drop-note')?.textContent ?? '', shown: document.getElementById('devteam-drop-note')?.style.display ?? '', busy: !!window.devteamDropBusy && window.devteamDropBusy() })`);
  // ready, as the page counts it: the socket has been open for its settle time
  await wait(`!!window.term && !!window.devteamTermSocket && window.devteamTermSocket.at > 0 && Date.now() - window.devteamTermSocket.at > 1600`, 'the terminal');
  // the uploads the page makes, as it makes them
  await p.ev(`(() => { window.posts = []; const o = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u) { window.posts.push(m + ' ' + u); return o.apply(this, arguments); }; })()`);
  const paste = (spec) => p.ev(`(async () => {
    const bytes = { png: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', bmp: '${BMP}' };
    const s = ${JSON.stringify(spec)};
    const d = new DataTransfer();
    for (const [name, type, what] of s.files ?? []) d.items.add(new File([bytes[what] ? Uint8Array.from(atob(bytes[what]), (c) => c.charCodeAt(0)) : what], name, { type }));
    if (s.text !== undefined) d.setData('text/plain', s.text);
    if (s.html !== undefined) d.setData('text/html', s.html);
    const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true, composed: true });
    document.querySelector('.xterm-helper-textarea').dispatchEvent(e);
    return e.defaultPrevented;
  })()`);
  const key = async (k, code, vk, modifiers, commands) => {
    await p.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(commands ? { commands } : {}) });
    await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
  };
  return { ...p, wait, state, paste, key };
}
export const SHOT = ['image.png', 'image/png', 'png'];
// a copied image whose name has no extension, so only its name (or a path ending in it) can name it
export const LOGO = ['logo', 'image/png', 'png'];
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// two pixels, red then blue, so a redraw that loses or crops them shows
const BMP = (() => {
  const b = Buffer.alloc(62);
  b.write('BM');
  b.writeUInt32LE(62, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14); b.writeInt32LE(2, 18); b.writeInt32LE(1, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(8, 34);
  b.set([0, 0, 255, 255, 0, 0], 54);
  return b.toString('base64');
})();
export const URL1 = 'https://example.com/cat';
export const IMG = `<img src="${URL1}" alt="a cat">`;
export const PATH = /^\/\S+\/\d{4}-\d{2}-\d{2}-[0-9a-f]{24}\/(\S+)$/;
export const STAMPED = /^pasted-\d{8}-\d{6}\.png$/;
export const READ = "That image can't be read here. Save it and drop the file.";
export const ONLY = 'Only images paste here. Drop other files instead.';
// one image paste, all the way to the pane: what was typed is its stored path and nothing else
export async function image(p, spec, name, { note, bytes } = {}) {
  assert.equal(await p.paste(spec), true, 'the browser\'s own paste is prevented');
  await p.wait('window.pasted.length > 0', 'the path pasted');
  const s = await p.state();
  assert.equal(s.pasted.length, 1, JSON.stringify(s));
  const at = PATH.exec(s.pasted[0]);
  assert.ok(at, `a stored path, with no space or Enter: ${JSON.stringify(s.pasted)}`);
  assert.match(at[1], name);
  assert.deepEqual(s.data, [s.pasted[0]], 'xterm.js gave the path alone');
  assert.deepEqual(s.sent, [s.pasted[0]], 'and the socket was sent the path alone');
  assert.ok(fs.statSync(s.pasted[0]).size > 0 && s.pasted[0].startsWith(uploads), 'the file is stored');
  if (bytes) assert.deepEqual(cliRead(fs.readFileSync, fs, s.pasted[0]), bytes, 'the bytes pasted are the bytes stored');
  assert.deepEqual(await p.ev('window.posts'), [`POST /upload?name=${encodeURIComponent(at[1])}`], 'one upload, by the drop\'s route');
  assert.ok(s.note.includes(note ?? 'Pasted to the focused pane.'), s.note);
  return s.pasted[0];
}
// a paste left to the terminal: its text, and no upload
export async function text(p, spec) {
  await p.paste(spec);
  await sleep(700);
  const s = await p.state();
  assert.equal(s.data.join(''), spec.text.replace(/\r?\n/g, '\r'), 'the text is typed');
  assert.deepEqual(await p.ev('window.posts'), [], 'and nothing is uploaded');
  assert.deepEqual(s.pasted, [], 'and no path is pasted');
  assert.equal(s.note, '', 'and no note');
}
export const on = (name, fn) => test(name, { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 120000 }, fn);
export const each = (rule, list) => { for (const [what, fn] of list) on(`paste ${rule}: ${what}`, async (t) => fn(await open(t))); };
