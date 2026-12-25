// People on the hub's Settings in Chrome (kit-249), the owner's People: parts 1 and 2 of "the owner's People
// work as the mock does" (C25, its second half), split from test/org-access.people-page.test.mjs (kit-1207), whose
// header tells the whole; parts 3 and 4 are in org-access.people-page.owner-changes. Each part starts its own
// box and the owner's hub. The code the three files share is test/lib/kit-1207-people-page.mjs.
// Run: node --test test/org-access.people-page.owner.test.mjs (needs Node 22 and Chrome)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { within, listening, freePort, connectionsOf, closing, sleep, TTYD, peopleFile, box, hubAs, toast, sent, clickText, textOf, personSel, menuOf, pick } from './lib/kit-1207-people-page.mjs';
import { canDrive } from './lib/chrome.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const HUB_APP = path.join(repo, 'docs', 'devteam', 'apps', 'hub');
delete process.env.DEVTEAM_CLAIM_TOKEN;
const G = await import(pathToFileURL(path.join(repo, 'cloud', 'gateway.mjs')).href);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-people-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));

// the box's neighbours (test/lib/kit-1207-people-page.mjs) listen before any test; box() uses this file's gateway
await peopleFile(gateway);

// --- a gateway on a free port, and a browser's requests to it -------------------------------------
let made = 0;
async function gateway(name) {
  const tag = `${name}-${++made}`;
  const port = await freePort();
  const publicUrl = `http://box.localhost:${port}`;
  const host = `box.localhost:${port}`;
  const ttydPage = path.join(tmp, `${tag}-ttyd.html`);
  fs.writeFileSync(ttydPage, 'the gateway\'s copy of ttyd');
  const uploadsDir = path.join(tmp, `${tag}-uploads`);
  fs.mkdirSync(uploadsDir, { recursive: true, mode: 0o750 });
  const logs = [];
  const dir = path.join(tmp, tag);
  const g = G.createGateway({ publicUrl, dir, ttydPort: TTYD, ttydPage, uploadsDir, hubApp: HUB_APP, log: (m) => logs.push(m) });
  const conns = connectionsOf(g.server);
  await listening(`${tag}'s gateway`, g.server, port);
  const token = /claim#([\w-]+)/.exec(logs.join('\n'))?.[1];
  const file = path.join(dir, 'state.json');
  const state = () => JSON.parse(cliRead(fs.readFileSync, fs, file, 'utf8'));
  const write = (s) => { const t = `${file}.test.tmp`; fs.writeFileSync(t, JSON.stringify(s, null, 2), { mode: 0o600 }); fs.renameSync(t, file); };
  // on: 'term', an instance's or a preview's name, else the box's own
  const origin = (on) => (on ? `http://${on}.${host}` : publicUrl);
  const req = (method, route, { body, cookie = '', headers = {}, on, hold } = {}) => { let r; return within(`${tag}: ${method} ${on ? `${on}.` : ''}${route}`, new Promise((resolve, reject) => {
    const self = origin(on);
    const h = { host: new URL(self).host, ...(method !== 'GET' ? { origin: self, 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers };
    r = http.request({ host: '127.0.0.1', port, method, path: route, headers: h }, (res) => {
      let b = '';
      res.on('error', reject); // an answer cut off before its end
      res.on('data', (c) => { b += c; });
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} resolve({ status: res.statusCode, headers: res.headers, cookies: res.headers['set-cookie'] ?? [], body: b, json: j }); });
    });
    r.on('error', reject);
    const end = () => r.end(body === undefined ? undefined : JSON.stringify(body));
    if (hold) { r.flushHeaders(); hold.then(end); } else end();
  }), () => r.destroy(), { from: hold }); };
  // A WebSocket handshake on a name; resolves with the socket once it answers 101 (or the status)
  const ws = (on, route, cookie) => new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET ${route} HTTP/1.1\r\nhost: ${on}.${host}\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==\r\nsec-websocket-version: 13\r\norigin: ${origin(on)}\r\ncookie: ${cookie}\r\n\r\n`));
    let b = '';
    opened.add(s);
    const t = setTimeout(() => { s.destroy(); resolve({ status: 0, socket: null }); }, 5000);
    s.on('error', () => {});
    s.on('close', () => { clearTimeout(t); resolve({ status: 0, socket: null }); });
    s.on('data', function head(c) { b += c; if (!b.includes('\r\n\r\n')) return; clearTimeout(t); s.off('data', head); resolve(b.startsWith('HTTP/1.1 101') ? { status: 101, socket: s } : { status: Number(b.split(' ')[1]), socket: null }); });
  });
  // every socket a test opened goes with the gateway, whatever the test asserted before it got there
  const opened = new Set();
  return { g, port, publicUrl, host, logs, token, dir, file, state, write, req, ws, close: () => { for (const s of opened) s.destroy(); return closing(`${tag}'s gateway`, g.server, conns); } };
}

// --- the hub's Settings, in Chrome, on a real gateway ---------------------------------------------
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };

// C25, its second half: the owner's People, each step against the gateway's state
test('org-access A3: in Chrome, the owner\'s People work as the mock does (part 1 of 4: its rows, and the menu through a redraw)', CHROME, async (t) => {
  const B = await box('a3-people');
  t.after(() => B.gw.close());
  const p = await hubAs(t, B, B.owner);
  if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
  await p.until('People', `document.querySelectorAll('#hub-settings .person').length === 4`);
  assert.equal(await p.ev(textOf('#oa-people .oa-intro')), 'Everyone here sees everything on this box. Full people can also change anything but People. Admins move members between Full and View only, and rename or remove people; only you invite, make admins or hand the box over. For someone who must not see the rest, set up a box of their own.');
  assert.equal(await p.ev(textOf(`${personSel(B.lee.id)} .pmeta`)), 'Full · invite link not used yet · expires in 24 hours', 'Lee, invited');
  assert.equal(await p.ev(textOf(`${personSel(B.ana.id)} .pmeta`)), '1 sign-in method · never signed in', 'Ana, joined');
  assert.equal(await p.ev(textOf(`${personSel(B.ownerRow.id)} .pmeta`)), '1 sign-in method · signed in now', 'the owner\'s own row: signed in, though the claim set no last_seen');
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#hub-settings .person .badge')].map((b) => b.textContent)`), ['Owner', 'Admin', 'Full', 'invited']);
  assert.equal(await p.ev(textOf(`${personSel(B.ownerRow.id)} .nm`)), 'Owner (you) Owner', 'the owner\'s own row');

  // the menu: Escape gives the keyboard back to its ⋯, a click outside closes it, and while it is
  // open the 10 s fetch waits; once it closes, the list catches up
  await menuOf(p, B.lee.id);
  await p.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
  await p.until('Escape closes it', `!document.querySelector('.oa-menu') && document.activeElement?.dataset.k === ${JSON.stringify(`settings:menu:${B.lee.id}`)}`);
  await menuOf(p, B.lee.id);
  await p.ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); true`);
  await p.until('a click outside closes it', `!document.querySelector('.oa-menu')`);
  await menuOf(p, B.lee.id);
  const w = B.gw.state();
  B.gw.write({ ...w, people: w.people.map((x) => (x.id === B.lee.id ? { ...x, name: 'Lee Park B', rev: x.rev + 1 } : x)) });
  await sleep(11000);
  assert.equal(await p.ev(`Boolean(document.querySelector('.oa-menu'))`), true, 'the menu stays open through the repaint');
  assert.ok((await p.ev(textOf(`${personSel(B.lee.id)} .nm`))).startsWith('Lee Park '), 'and the list waits');
  assert.ok(!(await p.ev(textOf(`${personSel(B.lee.id)} .nm`))).startsWith('Lee Park B'), 'the list waited while the menu was open');
  await p.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
  await p.until('the list catches up at the next draw', `${textOf(`${personSel(B.lee.id)} .nm`)}?.startsWith('Lee Park B')`, 12000);
});

test('org-access A3: in Chrome, the owner\'s People work as the mock does (part 2 of 4: other ways the menu closes, and a not-allowed answer)', CHROME, async (t) => {
  // part 1's setup again (kit-1207): a box, the owner's hub and its People
  const B = await box('a3-people');
  t.after(() => B.gw.close());
  const p = await hubAs(t, B, B.owner);
  if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
  await p.until('People', `document.querySelectorAll('#hub-settings .person').length === 4`);
  // an action this hub doesn't know (a newer gateway's) is left out, never a blank item
  await p.ev(`OA.list.people.find((x) => x.id === ${JSON.stringify(B.ownerRow.id)}).actions.push('promote'); oaDrawPeople(); true`);
  assert.deepEqual(await menuOf(p, B.ownerRow.id), ['Rename'], 'no blank item');
  // Settings scrolling under it closes it (it is fixed on the body)
  await p.ev(`(() => { const v = document.getElementById('settings-view'); v.scrollTop = 0; return true; })()`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 500, deviceScaleFactor: 1, mobile: false });
  await p.ev(`document.getElementById('settings-view').scrollTop = 120; true`);
  await p.until('Settings scrolled', `document.getElementById('settings-view').scrollTop > 0`);
  await p.until('scrolling closes the menu', `!document.querySelector('.oa-menu')`);
  await p.ev(`document.getElementById('settings-view').scrollTop = 0; true`);
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  await menuOf(p, B.ownerRow.id);
  // focus going nowhere (a mouse press on an item in Safari or Firefox) leaves it open
  await p.ev(`document.activeElement.blur(); true`);
  await sleep(200);
  assert.equal(await p.ev(`Boolean(document.querySelector('.oa-menu'))`), true, 'a blur to nothing keeps the menu');
  // Tab out of it closes it
  await p.ev(`document.querySelector('.oa-menu button').focus(); true`);
  await p.key('Tab');
  await p.until('Tab closes it', `!document.querySelector('.oa-menu')`);
  assert.equal(await p.ev(`document.activeElement?.dataset.k ?? null`), `settings:menu:${B.sam.id}`, 'Tab went on from its ⋯ to the next one, not off the page');
  // its ⋯ again closes it (a real click: pointerdown, focus, then click). p.click centres its target
  // first; centred already, so that scroll moves nothing (Settings scrolling would close the menu).
  await p.ev(`document.querySelector(${JSON.stringify(`${personSel(B.ownerRow.id)} .menu-btn`)}).scrollIntoView({ block: 'center' }); true`);
  await sleep(200);
  await menuOf(p, B.ownerRow.id);
  const top = await p.ev(`document.getElementById('settings-view').scrollTop`);
  await p.click(`${personSel(B.ownerRow.id)} .menu-btn`);
  assert.equal(await p.ev(`document.getElementById('settings-view').scrollTop`), top, 'the click scrolled nothing');
  await sleep(300);
  assert.equal(await p.ev(`Boolean(document.querySelector('.oa-menu'))`), false, 'the ⋯ toggles it closed');
  // a row offered only actions this hub doesn't know gets no ⋯
  await p.ev(`OA.list.people.find((x) => x.id === ${JSON.stringify(B.lee.id)}).actions = ['promote']; oaDrawPeople(); true`);
  assert.equal(await p.ev(`Boolean(document.querySelector(${JSON.stringify(`${personSel(B.lee.id)} .menu-btn`)}))`), false, 'no ⋯ for unknown actions only');
  await p.ev(`oaLoad().then(() => true)`);
  await p.until('Lee\'s ⋯ back', `Boolean(document.querySelector(${JSON.stringify(`${personSel(B.lee.id)} .menu-btn`)}))`);
  // a not-allowed answer: its sentence, the box closed, the list asked again
  await menuOf(p, B.ownerRow.id);
  await pick(p, 'Rename');
  await p.until('the rename box', `Boolean(document.querySelector('#oa-rename input'))`);
  const lists = await p.ev(sent('auth/people/list'));
  await p.ev(`(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).includes('people/rename') ? (window.fetch = f, Promise.resolve(new Response(JSON.stringify({ code: 'not-allowed', error: 'Only the box\\'s owner can do this, for now.' }), { status: 403 }))) : f(u, o)); return true; })()`);
  await p.ev(clickText('#oa-rename button', 'Save'));
  await p.until('the not-allowed toast', `${toast} === "Only the box's owner can do this, for now."`);
  await p.until('the box closed and the list asked again', `!document.querySelector('#oa-rename') && ${sent('auth/people/list')} > ${lists}`);
});
