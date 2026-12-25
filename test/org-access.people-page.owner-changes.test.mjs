// People on the hub's Settings in Chrome (kit-249), the owner's People: parts 3 and 4 of "the owner's People
// work as the mock does" (C25, its second half), split from test/org-access.people-page.test.mjs (kit-1207), whose
// header tells the whole; parts 1 and 2 are in org-access.people-page.owner. Each part starts its own box and the
// owner's hub; part 4 seeds the People part 3 leaves. The code the three files share is
// test/lib/kit-1207-people-page.mjs.
// Run: node --test test/org-access.people-page.owner-changes.test.mjs (needs Node 22 and Chrome)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { within, listening, freePort, connectionsOf, closing, sha, u, sleep, STALE, TTYD, peopleFile, row, mint, seedInvite, ownerOf, rowOf, STALE_AT, box, hubAs, toast, sent, clickText, textOf, personSel, menuOf, pick } from './lib/kit-1207-people-page.mjs';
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
const typeIn = (sel, v) => `(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;
const invitesOf = (gw, id) => (gw.state().invites ?? []).filter((x) => x.person === id);

test('org-access A3: in Chrome, the owner\'s People work as the mock does (part 3 of 4: Rename, a new link, Revoke, Remove and Invite)', CHROME, async (t) => {
  // part 1's setup again (kit-1207): a box, the owner's hub and its People
  const B = await box('a3-people');
  t.after(() => B.gw.close());
  const p = await hubAs(t, B, B.owner);
  if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
  await p.until('People', `document.querySelectorAll('#hub-settings .person').length === 4`);

  // Ana's menu; Rename
  assert.deepEqual(await menuOf(p, B.ana.id), ['Rename', 'Make view only', 'Make admin', 'Make owner', 'Send a new link', 'Remove'], 'with kit-253\'s Make admin and Make owner, and kit-250\'s Make view only');
  await pick(p, 'Rename');
  await p.until('the rename box', `Boolean(document.querySelector('#oa-rename input'))`);
  assert.equal(await p.ev(textOf('#oa-rename p')), 'Their name, as everyone here sees it:');
  for (const [v, words] of [['', 'A name is needed.'], ['Sam Rivera', 'Someone here already has that name.']]) {
    await p.ev(typeIn('#oa-rename input', v));
    await p.ev(clickText('#oa-rename button', 'Save'));
    await p.until(`"${words}"`, `${JSON.stringify(words)} === ${textOf('#oa-rename .oa-err')}`);
    assert.deepEqual([rowOf(B.gw, B.ana.id).name, rowOf(B.gw, B.ana.id).rev], ['Ana Costa', 1], `nothing changed for ${JSON.stringify(v)}`);
  }
  await p.ev(typeIn('#oa-rename input', '<i>Ana</i>'));
  await p.ev(clickText('#oa-rename button', 'Save'));
  await p.until('the rename toast', `${toast} === 'Renamed to <i>Ana</i>'`);
  await p.until('the row renamed, as text', `${textOf(`${personSel(B.ana.id)} .nm`)}?.startsWith('<i>Ana</i>')`);
  assert.equal(await p.ev(`document.querySelectorAll('#hub-settings .person i').length`), 0, 'a name is only ever text');
  await menuOf(p, B.ana.id);
  await pick(p, 'Rename');
  await p.until('the rename box', `Boolean(document.querySelector('#oa-rename input'))`);
  await p.ev(typeIn('#oa-rename input', 'Ana C'));
  await p.ev(clickText('#oa-rename button', 'Save'));
  await p.until('the rename toast', `${toast} === 'Renamed to Ana C'`);
  assert.deepEqual([rowOf(B.gw, B.ana.id).name, rowOf(B.gw, B.ana.id).rev], ['Ana C', 3], 'renamed, rev moved on');
  await p.until('the row renamed', `${textOf(`${personSel(B.ana.id)} .nm`)}?.startsWith('Ana C')`);

  // Send a new link: the confirm, the link card, kept across a repaint
  const old = seedInvite(B.gw, B.ana.id, { expires: Date.now() - 1000 });
  await menuOf(p, B.ana.id);
  await pick(p, 'Send a new link');
  assert.equal(await p.ev(textOf('#oa-confirm p')), 'Make a new link for Ana? Opening it adds a sign-in method (a passkey) to their account; their others keep working. Use it when they lost theirs. They are told one was added.');
  await p.ev(clickText('#oa-confirm button', 'Make the link'));
  await p.until('the link card', `Boolean(document.querySelector('#oa-link code'))`);
  assert.equal(await p.ev(textOf('#oa-link h3')), 'Send this link to Ana yourself');
  assert.equal(await p.ev(textOf('#oa-link p')), 'It works once, for 24 hours. Opening it adds a passkey to Ana\'s account.');
  assert.equal(await p.ev(textOf('#oa-link .oa-warn')), 'Send it privately, in a message to them, not in a thread on this box: whoever opens it first can use it. It is shown only now.');
  assert.equal(await p.ev(`document.querySelector('#oa-people .oa-plist').hidden`), true, 'the rows hide under the card');
  const url = await p.ev(textOf('#oa-link code'));
  assert.ok(url.startsWith(`${B.gw.publicUrl}/auth/claim#`), url);
  const ana = invitesOf(B.gw, B.ana.id);
  assert.equal(ana.length, 1, 'one invite for Ana');
  assert.notEqual(ana[0].hash, u(sha(old)), 'the old one gone, a new one made');
  await p.ev(`(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).includes('people/list') ? (window.fetch = f, Promise.resolve(new Response('', { status: 502 }))) : f(u, o)); return oaLoad().then(() => { paintSettings(); return true; }); })()`);
  assert.equal(await p.ev(textOf('#oa-link code')), url, 'a failed fetch of the list keeps the card, through a repaint');
  assert.equal(await p.ev(`Boolean(document.querySelector('#oa-people')?.isConnected)`), true, 'and People');
  await p.ev(clickText('#oa-link button', 'Copy'));
  await p.until('Copied', `${JSON.stringify('Copied')} === [...document.querySelectorAll('#oa-link button')].map((b) => b.textContent).find((x) => x.startsWith('Cop'))`);
  await sleep(11000);
  assert.equal(await p.ev(textOf('#oa-link code')), url, 'the card and its link outlive the repaint');
  await p.ev(clickText('#oa-link button', 'Done'));
  await p.until('the rows again', `!document.querySelector('#oa-link') && !document.querySelector('#oa-people .oa-plist').hidden`);
  assert.deepEqual(await p.ev(`[OA.link, document.body.innerHTML.includes(${JSON.stringify(url)})]`), [null, false], 'Done drops the link');
  await p.until('Ana\'s new link shows', `${textOf(`${personSel(B.ana.id)} .pmeta`)}?.endsWith(' · a new link not used yet')`);

  // task-5 F3: Revoke a new link: her methods stay, the link goes
  assert.deepEqual(await menuOf(p, B.ana.id), ['Revoke the link', 'Rename', 'Make view only', 'Remove']);
  await pick(p, 'Revoke the link');
  assert.equal(await p.ev(textOf('#oa-confirm p')), 'Revoke Ana\'s new link? It stops working now; their sign-in methods keep working.');
  await p.ev(clickText('#oa-confirm button', 'Revoke'));
  await p.until('the new-link revoke toast', `${toast} === "Ana's new link no longer works"`);
  assert.deepEqual([rowOf(B.gw, B.ana.id)?.methods.length, invitesOf(B.gw, B.ana.id)], [1, []], 'her row and method stay; her link goes');
  await p.until('Ana\'s line without the link', `${textOf(`${personSel(B.ana.id)} .pmeta`)} === '1 sign-in method · never signed in'`);

  // Revoke Lee's invite
  assert.deepEqual(await menuOf(p, B.lee.id), ['Revoke the link']);
  await pick(p, 'Revoke the link');
  assert.equal(await p.ev(textOf('#oa-confirm p')), 'Revoke Lee\'s invite link? It stops working now.');
  await p.ev(clickText('#oa-confirm button', 'Revoke'));
  await p.until('the revoke toast', `${toast} === "Lee's invite link no longer works"`);
  assert.deepEqual([rowOf(B.gw, B.lee.id), invitesOf(B.gw, B.lee.id)], [null, []], 'Lee\'s row and invite gone');
  await p.until('three rows', `document.querySelectorAll('#hub-settings .person').length === 3`);

  // Remove Ana
  assert.deepEqual(await menuOf(p, B.ana.id), ['Rename', 'Make view only', 'Make admin', 'Make owner', 'Send a new link', 'Remove'], 'with kit-253\'s Make admin and Make owner, and kit-250\'s Make view only');
  await pick(p, 'Remove');
  assert.equal(await p.ev(textOf('#oa-confirm p')), 'Remove Ana? They are signed out everywhere now, and their sign-in methods stop working. What they did with the terminal stays, such as a program left running or a login copied; if that matters, change the box\'s logins.');
  await p.ev(`(() => { const b = [...document.querySelectorAll('#oa-confirm button')].find((x) => x.textContent === 'Remove'); b.click(); b.click(); return true; })()`);
  await p.until('the remove toast', `${toast} === 'Ana was removed and signed out'`);
  await sleep(800);
  assert.equal(await p.ev(toast), 'Ana was removed and signed out', 'a double click sends one request (no stale toast after)');
  assert.equal(await p.ev(sent('auth/people/remove')), 1, 'one remove sent');
  const s = B.gw.state();
  assert.deepEqual([rowOf(B.gw, B.ana.id), (s.peopleSessions ?? []).filter((x) => x.person === B.ana.id), invitesOf(B.gw, B.ana.id)], [null, [], []], 'Ana\'s row, sessions and invites gone');
  await p.until('two rows', `document.querySelectorAll('#hub-settings .person').length === 2`);

  // Invite someone: the Full card and the View only card (kit-250)
  await p.ev(clickText('#oa-people button', 'Invite someone'));
  await p.until('the invite card', `Boolean(document.querySelector('#oa-invite input'))`);
  assert.equal(await p.ev(textOf('#oa-invite h3')), 'Invite someone');
  assert.equal(await p.ev(textOf('#oa-invite p')), 'They get a link that works once, for 24 hours. You send it to them yourself.');
  assert.equal(await p.ev(`document.querySelector('#oa-invite input').placeholder`), 'Their name');
  assert.deepEqual(await p.ev(`[...document.querySelectorAll('#oa-invite .lvl-opt b')].map((b) => b.textContent)`), ['Full', 'View only'], 'Full and View only');
  assert.equal(await p.ev(`[...document.querySelectorAll('#oa-people button')].some((b) => b.textContent === 'Invite someone')`), false, 'no second card while one is open');
  const count = B.gw.state().people.length;
  await p.ev(clickText('#oa-invite button', 'Make the invite link'));
  await p.until('the blank-name words', `${textOf('#oa-invite .oa-err')} === 'Give them a name, so you can tell people apart here.'`);
  assert.equal(B.gw.state().people.length, count, 'nothing made');
  await p.ev(typeIn('#oa-invite input', 'sam rivera'));
  await p.ev(clickText('#oa-invite button', 'Make the invite link'));
  await p.until('the taken-name words', `${textOf('#oa-invite .oa-err')} === 'Someone here already has that name.'`);
  assert.equal(B.gw.state().people.length, count, 'nothing made');
  await p.ev(typeIn('#oa-invite input', 'Kim Lee'));
  await p.ev(clickText('#oa-invite button', 'Make the invite link'));
  await p.until('Kim\'s link card', `${textOf('#oa-link h3')} === 'Send this link to Kim yourself'`);
  assert.equal(await p.ev(textOf('#oa-link p')), 'It works once, for 24 hours. Whoever opens it first makes a passkey and joins as full.');
  const kim = B.gw.state().people.find((x) => x.name === 'Kim Lee');
  assert.ok(kim, 'Kim\'s row');
  assert.equal(invitesOf(B.gw, kim.id).length, 1, 'and her invite');
  await p.ev(clickText('#oa-link button', 'Done'));
  await p.until('three rows again', `document.querySelectorAll('#hub-settings .person').length === 3`);
});

test('org-access A3: in Chrome, the owner\'s People work as the mock does (part 4 of 4: a rename box through a redraw, and the stale owner)', CHROME, async (t) => {
  const B = await box('a3-people');
  t.after(() => B.gw.close());
  // part 3's end, seeded (kit-1207): Lee's invite revoked and Ana removed, with her sessions and links, and Kim Lee
  // invited; the owner and Sam as a fresh box has them
  const w = B.gw.state();
  const kim = row('Kim Lee');
  B.gw.write({ ...w, people: [...w.people.filter((x) => x.id !== B.ana.id && x.id !== B.lee.id), kim], peopleSessions: (w.peopleSessions ?? []).filter((x) => x.person !== B.ana.id), invites: [] });
  seedInvite(B.gw, kim.id);
  const p = await hubAs(t, B, B.owner);
  if (!p) return t.skip('headless Chrome can\'t load box.localhost here');
  await p.until('three rows again', `document.querySelectorAll('#hub-settings .person').length === 3`);

  // a rename box with typed text outlives the repaint; then Sam goes in another tab
  await menuOf(p, B.sam.id);
  await pick(p, 'Rename');
  await p.until('Sam\'s rename box', `Boolean(document.querySelector('#oa-rename input'))`);
  await p.ev(typeIn('#oa-rename input', 'Sam typed'));
  await sleep(11000);
  assert.equal(await p.ev(`document.querySelector('#oa-rename input')?.value ?? null`), 'Sam typed', 'still open, with what was typed');
  await p.ev('oaDrawPeople(); paintSettings(); true');
  assert.equal(await p.ev(`document.querySelector('#oa-rename input')?.value ?? null`), 'Sam typed', 'and across a redraw of the section itself');
  const t2 = B.gw.state();
  B.gw.write({ ...t2, people: t2.people.filter((x) => x.id !== B.sam.id) });
  await p.ev(clickText('#oa-rename button', 'Save'));
  await p.until('the stale toast', `${toast} === ${JSON.stringify(STALE)}`);
  await p.until('Sam\'s row gone', `!document.querySelector(${JSON.stringify(personSel(B.sam.id))})`);

  // signed in ten minutes ago: Confirm it's you, nothing sent
  const q = await hubAs(t, B, mint(B.gw, ownerOf(B.gw), { at: STALE_AT() }));
  const o = ownerOf(B.gw);
  await q.until('the stale owner\'s People', `document.querySelectorAll('#hub-settings .person').length === 2`);
  assert.deepEqual(await menuOf(q, o.id), ['Rename']);
  await pick(q, 'Rename');
  await q.until('the rename box', `Boolean(document.querySelector('#oa-rename input'))`);
  assert.equal(await q.ev(textOf('#oa-rename p')), 'Your name, as others here see it:');
  await q.ev(typeIn('#oa-rename input', 'Robin'));
  // on a phone, from lower down the page: the note comes into view, with its toast
  await q.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 500, deviceScaleFactor: 1, mobile: true });
  await q.ev(`(() => { const v = document.getElementById('settings-view'); v.scrollTop = v.scrollHeight; return true; })()`);
  await q.until('Settings scrolled down', `document.getElementById('settings-view').scrollTop > 200`);
  await q.ev(clickText('#oa-rename button', 'Save'));
  await q.until('Confirm it\'s you', `Boolean(document.querySelector('#oa-fresh'))`);
  await q.until('the note in view', `(() => { const b = document.querySelector('#oa-fresh').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()`);
  await q.until('its toast', `${toast} === "Confirm it's you first"`);
  assert.deepEqual(ownerOf(B.gw), o, 'the owner\'s row unchanged');
});
