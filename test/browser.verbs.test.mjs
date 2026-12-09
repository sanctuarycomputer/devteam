// devteam.mjs browser (kit-64): the supervisor's own Chrome, one private profile per project. Each
// check is the spec's (docs/devteam/project/tickets/kit-64-browser-command/spec.md, home), named by
// its id. The CLI runs async, never through a blocking call: the fixture site and the test's own
// server live in this process and must keep answering Chrome.
// This file: click, type, press, scroll, back, tabs, tab, screenshot (T5) and J2, split from
// test/browser.test.mjs (kit-1207), its setup in test/lib/kit-1207-browser.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canDrive, openChrome } from './lib/chrome.mjs';
import { until } from './lib/kit.mjs';
import { tmp, seen, site, own, cli, a, alive, tmuxOf, devWindows, secrets, readState, statusJson, valid, ok, snap, refOf, browserFile, noSecretPrinted } from './lib/kit-1207-browser.mjs';
import { cliRead } from './lib/cli-source.mjs';

// CI's Node 22 and 24 jobs have Chrome: there the file must run, never skip.
const mustRun = !!process.env.CI && Number(process.versions.node.split('.')[0]) >= 22;
const skip = canDrive ? false : 'needs Chrome and Node 22+';
const opts = { skip, timeout: 120000 };
if (mustRun && !canDrive) test('Chrome is needed on CI\'s Node 22+', () => assert.fail('Chrome is needed on CI\'s Node 22+: this file must run there, not skip'));
browserFile();

// ----- click, type, press, scroll, back, tabs, tab, screenshot (T5) -----

test('A2 click', opts, async () => {
  await ok(a, ['open', `${site.origin}/record`]);
  const n = site.events().filter((x) => x.kind === 'click').length;
  const ref = refOf(await snap(a), 'button', 'Press me');
  const r = await ok(a, ['click', ref]);
  assert.equal(r.out, `clicked ${ref}`);
  await until(() => site.events().filter((x) => x.kind === 'click').length > n, 'the click reaches the page');
  // a ref the page doesn't have
  const none = await cli(a, ['click', 'e999']);
  assert.equal(none.status, 1);
  assert.match(none.err, /no e999 on this page; take a snapshot/);
});

test('A3 type and press', opts, async () => {
  await ok(a, ['open', `${site.origin}/record`]);
  const ref = refOf(await snap(a), 'textbox', '');
  const r = await ok(a, ['type', ref, 'hello-zq']);
  assert.equal(r.out, `typed into ${ref}`);
  assert.ok(!(r.out + r.err).includes('hello-zq'), 'type echoes no value');
  await until(() => site.events().some((x) => x.kind === 'input' && x.value === 'hello-zq'), 'the typed value reaches the page');
  // Enter in the login form submits it
  await ok(a, ['open', `${site.origin}/login`]);
  const s = await snap(a);
  await ok(a, ['type', refOf(s, 'textbox', 'Username'), site.username]);
  await ok(a, ['type', refOf(s, 'textbox', 'Password'), site.password]);
  const posted = site.posts().paths['/login'] ?? 0;
  const p = await ok(a, ['press', 'Enter']);
  assert.match(p.out, /^pressed Enter/);
  assert.equal(site.posts().paths['/login'], posted + 1);
  // a key not on the list is refused, naming the list, and the key isn't echoed
  const bad = await cli(a, ['press', 'F13zq']);
  assert.equal(bad.status, 1);
  assert.match(bad.err, /Enter, Tab, Escape/);
  assert.ok(!bad.err.includes('F13zq'));
});

test('S1 type --stdin', opts, async () => {
  // T1, RF-b, RF-c: each on a fresh /area, a textarea that keeps line breaks, so the value it
  // reports is exactly the text typed: a newline not stripped, or a \r, shows there
  const typedRef = async (url, role, name, input) => {
    await ok(a, ['open', url]);
    const ref = refOf(await snap(a), role, name);
    const r = await cli(a, ['type', ref, '--stdin'], {}, a.old, { input });
    assert.equal(r.status, 0, `type --stdin exited ${r.status}`);
    assert.equal(r.out, `typed into ${ref}`);
  };
  const typed = async (input, want) => {
    const n = own.rec.typed.length;
    await typedRef(`http://127.0.0.1:${own.port}/area`, 'textbox', 'Area', input);
    await until(() => own.rec.typed.length > n, 'the typed value reaches the page');
    const got = own.rec.typed.at(-1);
    assert.ok(Buffer.from(got, 'utf8').equals(Buffer.from(want, 'utf8')), `the page holds ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  };
  await typed('zq-s3cret\n', 'zq-s3cret');
  assert.ok(!seen.some((x) => x.includes('zq-s3cret')), 'nothing printed holds the text');
  await typed('pässwörd✓', 'pässwörd✓');
  await typed('zq-crlf\r\n', 'zq-crlf');
  // exactly one trailing newline is dropped
  await typed('zq-two\n\n', 'zq-two\n');
  // T4-2: ö and ✓ each split across two reads still arrive whole (decoded once, at the end)
  const split = Buffer.concat([Buffer.from('zq-pö✓', 'utf8'), Buffer.from('\n')]);
  await typed([split.subarray(0, 5), split.subarray(5, 7), split.subarray(7)], 'zq-pö✓');
  // T2b: the limit is the text's after the strip (on /record: a 64 KiB value won't fit the textarea's report URL)
  await typedRef(`${site.origin}/record`, 'textbox', '', `${'x'.repeat(65536)}\r\n`);
});

test('A4 scroll', opts, async () => {
  await ok(a, ['open', `http://127.0.0.1:${own.port}/tall`]);
  own.rec.scrolled.length = 0;
  await ok(a, ['scroll', 'down']);
  const t0 = Date.now();
  await until(() => own.rec.scrolled.some((y) => y > 0), 'a scroll position above 0');
  assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  const bad = await cli(a, ['scroll', 'sideways']);
  assert.equal(bad.status, 1);
});

test('A5 back', opts, async () => {
  await ok(a, ['open', `${site.origin}/`]);
  await ok(a, ['open', `${site.origin}/account`]);
  await ok(a, ['back']);
  assert.equal((await statusJson(a)).url, `${site.origin}/`);
  // a fresh tab's half is in D2, after a start
});

test('A6 tabs and tab; T4-3 a title-less page prints no raw URL', opts, async () => {
  await ok(a, ['open', `http://127.0.0.1:${own.port}/tabs`]);
  await ok(a, ['click', refOf(await snap(a), 'link', 'Second')]);
  let t = JSON.parse((await ok(a, ['tabs'])).out);
  valid('tabs', t);
  assert.equal(t.tabs.length, 2);
  assert.deepEqual(t.tabs.map((x) => x.active), [false, true]);
  assert.match(t.tabs[1].url, /\/second$/);
  assert.equal(t.tabs[1].title, 'Own');
  await ok(a, ['tab', '1']);
  t = JSON.parse((await ok(a, ['tabs'])).out);
  assert.deepEqual(t.tabs.map((x) => x.active), [true, false]);
  const three = await cli(a, ['tab', '3']);
  assert.equal(three.status, 1);
  // T4-3: Chrome titles a page without one by its URL; tabs prints the masked URL instead
  const o = await ok(a, ['open', `http://127.0.0.1:${own.port}/untitled?k=zqrawvalue`]);
  const raw = await ok(a, ['tabs']);
  for (const x of [o.out, raw.out]) assert.ok(!x.includes('zqrawvalue'), 'no raw query value printed');
  t = JSON.parse(raw.out);
  valid('tabs', t);
  assert.equal(t.tabs[0].title, `http://127.0.0.1:${own.port}/untitled?k=•••`);
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
async function shot(P, args = [], cwd) {
  const r = await cli(P, ['screenshot', ...args], {}, cwd);
  assert.equal(r.status, 0, `screenshot exited ${r.status}: ${r.err}`);
  return r.out;
}

test('A7 screenshot', opts, async () => {
  const shots = path.join(a.old, 'docs', 'devteam', 'run', 'browser', 'shots');
  const f = await shot(a);
  assert.equal(path.dirname(f), shots);
  assert.match(path.basename(f), /\.png$/);
  assert.deepEqual(cliRead(fs.readFileSync, fs, f).subarray(0, 8), PNG);
  assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  // --out, resolved by the client from its own cwd
  const where = fs.mkdtempSync(path.join(tmp, 'out-'));
  const g = await shot(a, ['--out', 'x.png'], where);
  assert.equal(g, path.join(where, 'x.png'));
  assert.deepEqual(cliRead(fs.readFileSync, fs, g).subarray(0, 8), PNG);
  assert.equal(fs.statSync(g).mode & 0o777, 0o600);
  // a shot older than a day goes before the next capture
  const old = path.join(shots, 'old.png');
  fs.writeFileSync(old, 'x');
  const then = new Date(Date.now() - 2 * 86400000);
  fs.utimesSync(old, then, then);
  await shot(a);
  assert.equal(fs.existsSync(old), false);
  assert.ok(fs.existsSync(f), 'a fresh shot stays');
});

test('C3 no glyphs in the screenshot', opts, async () => {
  await ok(a, ['open', `http://127.0.0.1:${own.port}/fields`]);
  const s = await snap(a);
  await ok(a, ['type', refOf(s, 'textbox', 'Secret'), site.password]);
  await ok(a, ['type', refOf(s, 'textbox', 'Plain'), 'zqzqzq']);
  const f = await shot(a);
  const ch = await openChrome();
  try {
    const pg = await ch.newPage();
    // distinct colours in x 24 to 316 of each box (4 px in from its edges)
    const [pw, plain] = await pg.ev(`new Promise((res, rej) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const n = (y0, y1) => { const d = x.getImageData(24, y0, 292, y1 - y0).data; const s = new Set(); for (let k = 0; k < d.length; k += 4) s.add(d[k] + ',' + d[k + 1] + ',' + d[k + 2] + ',' + d[k + 3]); return s.size; }; res([n(24, 56), n(104, 136)]); }; i.onerror = () => rej(new Error('not a PNG')); i.src = 'data:image/png;base64,${cliRead(fs.readFileSync, fs, f).toString('base64')}'; })`);
    assert.equal(pw, 1, 'the password box is one colour');
    assert.ok(plain > 1, 'the control: the text box has glyphs');
  } finally { await ch.close(); }
});

test('RF-a Chrome killed under a running daemon: the daemon stops cleanly; the next verb starts afresh', opts, async (t) => {
  const s = readState(a);
  const win = devWindows(a).find((x) => x.name === `dev~${s.preview}`);
  let pane = null;
  const capture = () => { if (!win) return; const r = tmuxOf(a, ['capture-pane', '-p', '-J', '-t', win.id]); if (r.status === 0) pane = r.stdout; };
  process.kill(s.chrome_pid, 'SIGKILL');
  const t0 = Date.now();
  await until(() => { capture(); return !alive(s.daemon_pid) && !fs.existsSync(a.state); }, 'the daemon gone and state.json removed');
  assert.ok(Date.now() - t0 < 15000, `took ${Date.now() - t0} ms`);
  capture();
  if (pane === null) t.diagnostic(`the dev~${s.preview} window was gone before its pane could be read: the pane half is skipped`);
  else {
    assert.ok(!pane.includes('Uncaught'), "no Uncaught in the daemon's pane");
    assert.ok(!pane.includes('    at '), "no stack line in the daemon's pane");
  }
  await ok(a, ['open', `${site.origin}/`]);
  assert.notEqual(readState(a).daemon_pid, s.daemon_pid, 'a fresh daemon');
});

test('RF-e a screenshot of megabytes comes through the pipe whole', opts, async () => {
  await ok(a, ['open', `http://127.0.0.1:${own.port}/noise`]);
  await snap(a);
  const f = path.join(tmp, 'noise.png');
  const r = await cli(a, ['screenshot', '--out', f]);
  assert.equal(r.status, 0, `screenshot exited ${r.status}: ${r.err}`);
  const b = cliRead(fs.readFileSync, fs, f);
  assert.deepEqual(b.subarray(0, 8), PNG);
  assert.ok(b.length > 1000000, `${b.length} bytes`);
});

// Last in the file: everything every verb printed.
test('J2 nothing secret printed', opts, async () => {
  assert.ok(secrets.size >= 2, 'control secrets were read');
  noSecretPrinted();
});
