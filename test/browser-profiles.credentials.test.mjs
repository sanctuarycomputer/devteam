// devteam.mjs browser (kit-316 F3): the restart-heavy checks split from test/browser.test.mjs so each
// browser test file stays well inside CI's 300 s per-file watchdog: the credential chain on project p
// (C1 to D5, which stop and start the browser). The CLI runs async, never through a blocking call: the
// fixture site lives in this process and must keep answering Chrome.
// This file: the p chain and J2, split from test/browser-profiles.test.mjs (kit-1207), its setup in
// test/lib/kit-1207-browser-profiles.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive } from './lib/chrome.mjs';
import { p, site, seen, secrets, project, cli, ok, lines, valid, signIn, signedIn, notSignedIn, started, statusJson, stopped, profilesFile, noSecretPrinted } from './lib/kit-1207-browser-profiles.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
profilesFile();

test('C1 credential values are masked', opts, async () => {
  await started(p);
  const from = seen.length;
  await signIn(p, { c1: true });
  for (const [what, v] of [['password', site.password], ['code', site.code]]) assert.ok(!seen.slice(from).some((x) => x.includes(v)), `no output holds the ${what}`);
});

test('D2 cookies survive stop and start; A5 a fresh tab', opts, async () => {
  // signed in by C1, without remember me: a session cookie
  for (const remember of [false, true]) {
    if (remember) await signIn(p, { remember });
    await stopped(p);
    await started(p);
    const st = await statusJson(p);
    assert.equal(st.tabs, 1);
    assert.equal(st.url, 'about:blank');
    if (!remember) {
      const back = await cli(p, ['back']);
      assert.equal(back.status, 1);
      assert.match(back.err, /nothing to go back to/);
    }
    assert.ok(await signedIn(p), `signed in after stop and start (remember ${remember})`);
    assert.equal(JSON.parse(cliRead(fs.readFileSync, fs, path.join(p.profile, 'Default', 'Preferences'), 'utf8')).session.restore_on_startup, 1);
  }
});

// D3's sign-in half: project p is signed in (C1, D2)
test('D3 another project, another profile', opts, async () => {
  const b = project('brw-b', p.home);
  await started(b);
  const o = await cli(b, ['open', `${site.origin}/account`]);
  assert.equal(o.status, 0, o.err || o.out);
  const s = await ok(b, ['snapshot']);
  assert.ok(lines(s.out).includes('heading "Not signed in" (level 1)'), s.out);
  assert.notEqual(b.key, p.key);
  assert.equal((await statusJson(b)).instance, b.key);
  assert.ok(fs.existsSync(path.join(b.profile, 'root.json')));
  await stopped(b);
});

test('F5 nothing kept in Login Data or Web Data', opts, async (t) => {
  // signed in by D2; a stop lets Chrome write its databases
  await stopped(p);
  const d = path.join(p.profile, 'Default');
  const three = [site.username, site.password, site.code];
  let sqlite = null;
  try { sqlite = await import('node:sqlite'); } catch {}
  for (const name of ['Login Data', 'Web Data']) {
    const f = path.join(d, name);
    if (!fs.existsSync(f)) { t.diagnostic(`Default/${name} doesn't exist: it counts as holding nothing`); continue; }
    let db = null;
    try { db = sqlite && new sqlite.DatabaseSync(f, { readOnly: true }); } catch { db = null; }
    if (db) {
      try {
        if (name === 'Login Data') assert.equal(db.prepare('SELECT count(*) AS n FROM logins').get().n, 0, 'Login Data keeps no login');
        else assert.equal(db.prepare('SELECT value FROM autofill').all().filter((r) => three.includes(String(r.value))).length, 0, 'Web Data keeps none of the three in autofill');
      } finally { db.close(); }
      continue;
    }
    t.diagnostic(`Default/${name}: read as bytes (no node:sqlite, or it wouldn't open)`);
    for (const g of [f, `${f}-journal`, `${f}-wal`].filter((x) => fs.existsSync(x))) {
      const b = cliRead(fs.readFileSync, fs, g);
      three.forEach((v, i) => assert.equal(b.includes(Buffer.from(v)), false, `${path.basename(g)} holds value ${i} of three`));
    }
  }
  await started(p);
});

test('J1 forget signs out', opts, async () => {
  assert.ok(await signedIn(p), 'signed in (remember me) before forget');
  const r = await ok(p, ['forget']);
  assert.match(r.out, /forgot profile .*: every site in it is signed out/);
  assert.equal(fs.existsSync(p.profile), false, 'the profile folder is gone');
  await started(p);
  assert.ok(await notSignedIn(p), 'not signed in after forget');
});

test('D5 profiles lists both and marks a gone root (a real start)', opts, async () => {
  const d = project('brw-d', p.home);
  await started(d);
  await stopped(d);
  fs.rmSync(d.old, { recursive: true, force: true });
  const r = await ok(p, ['profiles']);
  const list = JSON.parse(r.out);
  valid('profiles', list);
  const by = Object.fromEntries(list.profiles.map((x) => [x.key, x]));
  assert.ok(by[p.key] && by[d.key], Object.keys(by).join(' '));
  assert.deepEqual(by[p.key], { key: p.key, root: fs.realpathSync(p.old), root_gone: false, current: true });
  assert.equal(by[d.key].root_gone, true);
  assert.equal(by[d.key].current, false);
  assert.deepEqual(list.profiles.filter((x) => x.root_gone).map((x) => x.key), [d.key]);
});

// Last in the file: everything every verb printed.
test('J2 nothing secret printed (profiles)', opts, async () => {
  assert.ok(site.sessions().length >= 2, 'sessions were issued');
  assert.ok(secrets.size >= 2, 'control secrets were read');
  noSecretPrinted();
});
