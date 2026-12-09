// Your computers and apps (kit-75): the hub's Settings ("the People page") lists the grants a
// gateway's /auth/grant/list answers (hub-grant@1 §14), each with Revoke (§9's JSON form), drawn as
// the hub-login artifact's People scene. Headless Chrome against the hub served with a fake gateway's
// /box.json, /auth/method/list, /auth/people/list, /auth/grant/list and /auth/grant/revoke, its grants
// from test/fixtures/hub-grant/grant-list.json. They skip without Chrome and a Node with WebSocket.
// Run: node --test test/hub-grants.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { canDrive } from './lib/chrome.mjs';
import { fixtureHub, hubPage } from './lib/hub-overview-chrome-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
const CHROME = { skip: canDrive ? false : 'needs Chrome and a Node with WebSocket', timeout: 180000 };

const FIXTURE = JSON.parse(cliRead(fs.readFileSync, fs, new URL('./fixtures/hub-grant/grant-list.json', import.meta.url), 'utf8')).grants;
// the fixture's grants, and one more of Sam's that is still live, so the owner has another's to revoke
const SAM_LIVE = { ...FIXTURE.find((g) => g.person.id === 'p-sam'), id: 'g-sam2', label: "Sam's desktop", ended: null, created_at: 1764201600000, last_used: null };
const ALL = [...FIXTURE, SAM_LIVE];
const METHODS = [{ id: 'm-a', type: 'passkey', label: 'MacBook', added_at: '2026-11-10T09:00:00.000Z', last_used: null }];
const person = (id, name, role, you) => ({ id, name, role, level: 'full', you, methods: 1, added_at: '2026-11-10T09:00:00.000Z', last_seen: null, rev: 1, link: null, actions: [] });
const PEOPLE = { viewer: { id: 'p-owner', role: 'owner', invite: false }, people: [person('p-owner', 'Alex Rivera', 'owner', true), person('p-sam', 'Sam Lee', 'member', false)] };
// an admin's People: the same people, Sam the admin and the viewer
const PEOPLE_ADMIN = { viewer: { id: 'p-sam', role: 'admin', invite: true }, people: [person('p-owner', 'Alex Rivera', 'owner', false), person('p-sam', 'Sam Lee', 'admin', true)] };

// A box's hub for a role and level. The fake gateway's grant list answers as §14 says: everyone's for
// the owner, the person's own for anyone else; a revoke ends the grant ("revoked") and answers 200, or
// 404 for a grant the person may not see. grants: false is a gateway without the route (404).
async function boxHub(t, { role = 'owner', level = 'full', me = role === 'owner' ? 'p-owner' : 'p-sam', grants = ALL } = {}) {
  const held = grants ? grants.map((g) => structuredClone(g)) : null;
  const visible = () => held.filter((g) => role === 'owner' || g.person.id === me);
  let F;
  F = await fixtureHub(t, { kit: 'v0.57.0', image: true, box: () => ({ box: 2, terminal: `http://terminal.localhost:${F.port}/`, project: `http://{project}.localhost:${F.port}/`, image: { release: 'v0.57.0', tools: {} }, role, level, ...(role === 'member' ? {} : { people: `http://hub.localhost:${F.port}/auth/people/list` }) }),
    auth: (_, p, body) => {
      if (p === '/auth/method/list') return [200, { methods: METHODS, notices: [], fresh_ms: 0 }];
      if (p === '/auth/people/list' && role !== 'member') return [200, role === 'admin' ? PEOPLE_ADMIN : PEOPLE];
      if (p === '/auth/grant/list' && held) return [200, { grants: visible() }];
      if (p === '/auth/grant/revoke' && held) {
        const g = visible().find((x) => x.id === body?.id);
        if (!g) return [404, { error: 'No such sign-in.' }];
        g.ended = { at: Date.now(), reason: 'revoked' };
        return [200, {}];
      }
      return [404, { error: 'no' }];
    } });
  F.setList([]);
  const p = await hubPage(t, `http://hub.localhost:${F.port}/#settings`);
  // the made dates read the same anywhere: the zone, then a fresh load under it
  await p.send('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  await p.send('Page.navigate', { url: `http://hub.localhost:${F.port}/#settings` });
  await p.until('Settings', `!document.getElementById('settings-view')?.hidden && [...document.querySelectorAll('#hub-settings .sec > .lbl')].some((x) => x.textContent === 'Your sign-in')`);
  return { F, p };
}

// in the page: Settings' section labels; the grants section's rows, by group, as the eye reads them
const labels = `[...document.querySelectorAll('#hub-settings .sec > .lbl')].map((x) => x.textContent)`;
const SEC = `[...document.querySelectorAll('#hub-settings .sec')].find((s) => s.querySelector('.lbl')?.textContent === 'Your computers and apps')`;
const rows = `(() => { const s = ${SEC}; if (!s) return null; const out = []; let grp = null;
  for (const n of s.querySelectorAll('.oa-grp, .grant, .grants-none')) {
    if (n.classList.contains('oa-grp')) { grp = n.textContent; continue; }
    if (n.classList.contains('grants-none')) { out.push({ grp, none: n.textContent }); continue; }
    const badges = [...n.querySelectorAll('.nm .badge')].map((b) => b.textContent);
    out.push({ grp, id: n.dataset.grant, name: n.querySelector('.nm').firstChild.textContent, badges, can: n.querySelector('.can').textContent, when: n.querySelector('.when').textContent, revoke: [...n.querySelectorAll('button')].some((b) => b.textContent === 'Revoke'), ended: n.classList.contains('ended'), opacity: Number(getComputedStyle(n).opacity) });
  }
  return out; })()`;
const visibleText = `(${SEC})?.innerText ?? ''`;
const rowBtn = (id) => `${SEC}.querySelector('.grant[data-grant=${JSON.stringify(id)}] button')`;
const confirmText = `(document.getElementById('oa-grant-confirm')?.querySelector('p')?.textContent ?? null)`;
const confirmBtn = (words) => `[...document.querySelectorAll('#oa-grant-confirm button')].find((b) => b.textContent === ${JSON.stringify(words)})`;
const toast = `(document.querySelector('.oa-toast.on')?.textContent ?? null)`;

test('kit-75 C1: the owner sees Your computers and apps under Your sign-in, theirs under Yours, the rest under Other people\'s', CHROME, async (t) => {
  const { p } = await boxHub(t);
  await p.until('the grants section', `!!(${SEC})`);
  const L = await p.ev(labels);
  assert.equal(L[L.indexOf('Your sign-in') + 1], 'Your computers and apps', `under Your sign-in: ${L}`);
  assert.ok(L.includes('People'), 'People is there for the owner');
  const R = await p.ev(rows);
  // the fixture's own grants: devteam on the MacBook, the metadata app (its label is its name), and
  // the owner's revoked one is gone; Sam's ended one and Sam's live one under Other people's
  assert.deepEqual(R.map((r) => [r.grp, r.id]), [['Yours', 'g-3kq9'], ['Yours', 'g-7Hx2'], ["Other people's", 'g-a1B2'], ["Other people's", 'g-sam2']]);
  const [mac, app, samEnded, samLive] = R;
  assert.equal(mac.name, "devteam on Alex's MacBook", 'client on computer');
  assert.equal(mac.can, 'Can read this hub as you, post to threads as you, connect MCP clients as you', 'what it can do, in plain words');
  assert.match(mac.when, /^made 26 Nov · last used \S/, 'made and last used');
  assert.equal(mac.revoke, true, 'a Revoke button');
  assert.equal(app.name, 'Example App', 'an app whose label is its name is named once');
  assert.equal(app.can, 'Can connect MCP clients as you');
  assert.equal(app.when, 'made 25 Nov · last used never');
  assert.deepEqual([samLive.name, samLive.badges, samLive.can, samLive.revoke], ["devteam on Sam's desktop", ['Sam Lee'], 'Can read this hub as them, connect MCP clients as them', true], 'another person\'s, named, revocable');
  assert.doesNotMatch(await p.ev(visibleText), /token|scope/i, 'no token or scope in what shows');
});

test('kit-75 C2: an ended grant is greyed with its reason and has no Revoke', CHROME, async (t) => {
  const { p } = await boxHub(t);
  await p.until('the grants section', `!!(${SEC})`);
  const r = (await p.ev(rows)).find((x) => x.id === 'g-a1B2');
  assert.deepEqual([r.ended, r.badges, r.can, r.revoke], [true, ['Sam Lee', 'Ended: refresh reused'], 'It was used from two places, so it stopped. Sign in again on that computer.', false]);
  assert.ok(r.opacity < 1, `greyed (opacity ${r.opacity})`);
});

test('kit-75 C3: Revoke opens a confirm naming the client and computer; Cancel keeps the row and sends nothing', CHROME, async (t) => {
  const { F, p } = await boxHub(t);
  await p.until('the grants section', `!!(${SEC})`);
  await p.ev(`${rowBtn('g-3kq9')}.click()`);
  await p.until('the confirm', `${confirmText} !== null`);
  assert.match(await p.ev(confirmText), /^Revoke devteam on Alex's MacBook\? /, 'names the client and computer');
  await p.ev(`${confirmBtn('Cancel')}.click()`);
  await p.until('the confirm gone', `${confirmText} === null`);
  assert.ok((await p.ev(rows)).some((r) => r.id === 'g-3kq9'), 'the row stays');
  assert.deepEqual(F.posts.filter((x) => x.path === '/auth/grant/revoke'), [], 'nothing posted');
});

test('kit-75 C4: Revoke posts /auth/grant/revoke, the row goes, the toast says so; the owner revokes another\'s too', CHROME, async (t) => {
  const { F, p } = await boxHub(t);
  await p.until('the grants section', `!!(${SEC})`);
  await p.ev(`${rowBtn('g-3kq9')}.click()`);
  await p.until('the confirm', `${confirmText} !== null`);
  await p.ev(`${confirmBtn('Revoke')}.click()`);
  await p.until('the row gone', `!(${rows}).some((r) => r.id === 'g-3kq9')`);
  assert.deepEqual(F.posts.filter((x) => x.path === '/auth/grant/revoke').map((x) => x.body), [{ id: 'g-3kq9' }]);
  assert.equal(await p.ev(toast), 'Revoked. That computer is signed out.');
  // read again (the list now holds it ended, revoked): still gone
  assert.equal(await p.ev('oaLoad().then(() => true)'), true);
  assert.ok(!(await p.ev(rows)).some((r) => r.id === 'g-3kq9'), 'gone after the list is read again');
  await p.ev(`${rowBtn('g-sam2')}.click()`);
  await p.until('the confirm', `${confirmText} !== null`);
  assert.match(await p.ev(confirmText), /^Revoke devteam on Sam's desktop\? Sam Lee's devteam is signed out now/);
  await p.ev(`${confirmBtn('Revoke')}.click()`);
  await p.until('Sam\'s row gone', `!(${rows}).some((r) => r.id === 'g-sam2')`);
  assert.deepEqual(F.posts.filter((x) => x.path === '/auth/grant/revoke').map((x) => x.body), [{ id: 'g-3kq9' }, { id: 'g-sam2' }]);
});

for (const [role, level] of [['member', 'full'], ['member', 'view'], ['admin', 'full']]) {
  test(`kit-75 C5: ${role === 'admin' ? 'an admin' : `a member at ${level}`} sees their own under Your computers and apps, and no one else's`, CHROME, async (t) => {
    const { F, p } = await boxHub(t, { role, level });
    await p.until('the grants section', `!!(${SEC})`);
    const L = await p.ev(labels);
    assert.equal(L[L.indexOf('Your sign-in') + 1], 'Your computers and apps', `under Your sign-in: ${L}`);
    assert.equal(L.includes('People'), role === 'admin', role === 'admin' ? 'People, for an admin' : 'no People section');
    const R = await p.ev(rows);
    assert.deepEqual(R.map((r) => [r.grp, r.id, r.badges]), [[null, 'g-a1B2', ['Ended: refresh reused']], [null, 'g-sam2', []]], 'their own, no groups, no one named');
    assert.doesNotMatch(await p.ev(visibleText), /Other people|Alex/, 'no one else\'s');
    // and they revoke their own
    await p.ev(`${rowBtn('g-sam2')}.click()`);
    await p.until('the confirm', `${confirmText} !== null`);
    await p.ev(`${confirmBtn('Revoke')}.click()`);
    await p.until('the row gone', `!(${rows}).some((r) => r.id === 'g-sam2')`);
    assert.deepEqual(F.posts.filter((x) => x.path === '/auth/grant/revoke').map((x) => x.body), [{ id: 'g-sam2' }]);
  });
}

test('kit-75 C6: a gateway without /auth/grant/list shows no Your computers and apps', CHROME, async (t) => {
  const { p } = await boxHub(t, { grants: false });
  await p.until('People', `${labels}.includes('People')`);
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(!(await p.ev(labels)).includes('Your computers and apps'));
});
