// The kit's own picture of an artifact note's spot (kit-147): what thread ready takes and records, who
// may withdraw a mark, the page's frame, the /api/shot/ route, and which copy of the artifact is pictured.
// Each test is named by its check in the ticket's spec. Real Chrome, over the kit's DevTools pipe: this
// file never skips, and fails its first test when the machine has none.
// Run: node --test test/artifact-note-shots.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { chromePath } from './lib/chrome.mjs';
import { testDir, until } from './lib/kit.mjs';
import { LENS, MARKERS, SRC, TMP, body, count, fake, region, said, seenFile, shotKit } from './fixtures/artifact-shots/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';


test('C1c every test runs, and the file fails with no Chrome', () => {
  assert.ok(chromePath, 'no Chrome: install Chrome or Chromium, or set CHROME_PATH');
  const own = ['artifact-note-shots.test.mjs', 'artifact-note-shots-page.test.mjs', 'fixtures/artifact-shots/kit.mjs', 'artifact-note-shots.frame.test.mjs', 'artifact-note-shots.draft.test.mjs', 'artifact-note-shots.unready.test.mjs', 'artifact-note-shots-page.clip.test.mjs', 'artifact-note-shots-page.spot.test.mjs'].flatMap((f) => cliRead(fs.readFileSync, fs, path.join(testDir, f), 'utf8').split('\n'));
  const said = own.filter((l) => /skip|todo/i.test(l) && !/^\/\//.test(l)); // no-skip-check
  assert.deepEqual(said.filter((l) => !l.endsWith('// no-skip-check')), []); // no-skip-check
  assert.equal(own.filter((l) => l.endsWith('// no-skip-check')).length, 3); // no-skip-check
  const list = spawnSync(process.execPath, [path.join(testDir, 'run.mjs'), '--list'], { cwd: path.join(testDir, '..'), encoding: 'utf8' }).stdout;
  for (const f of ['artifact-note-shots', 'artifact-note-shots-page', 'artifact-note-shots.frame', 'artifact-note-shots.draft', 'artifact-note-shots.unready', 'artifact-note-shots-page.clip', 'artifact-note-shots-page.spot']) assert.match(list, new RegExp(`${f}\\.test\\.mjs\\s+chrome\\b`));
});

test('C2b no websocket in the kit', () => {
  assert.equal(count(SRC, 'new WebSocket('), 0);
});

test('C14a one finder, the lens\'s own', () => {
  for (const m of MARKERS) assert.equal(count(LENS, m), 1, `marker missing: ${m}`);
  const at = MARKERS.map((m) => LENS.indexOf(m));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the markers in order');
  for (const d of ['const find = (a) =>', 'const hiddenEl =', 'const textOf =']) assert.equal(count(LENS, d), 1, d);
  for (const d of ['const find = (a) =>', 'const hiddenEl =']) assert.equal(count(SRC, d), 1, `${d} once in the kit`);
  const finder = LENS.slice(at[2], at[3]);
  for (const d of ['const find = (a) =>', 'const hiddenEl =', 'const textOf =', 'const rectOf =']) assert.ok(finder.includes(d), `${d} in the finder's slice`);
  for (const d of ['const CAPS =', 'const cap =', 'const oneLine =', 'const num =', 'const unCap =']) assert.ok(LENS.slice(at[0], at[1]).includes(d), `${d} in the helpers' slice`);
  assert.ok(region(), 'the note-shots region');
  // in the tree the CLI's source is its modules' (kit-893), where load-time (kit-891) declares shotScript `let shotScript;` and
  // assigns it in init(): its definition is `shotScript = …` there in place of `const shotScript = …` (kit-1007)
  const shotScript = body('shotScript') || (/^let shotScript;$/m.test(SRC) ? /\nshotScript = [\s\S]*?\n\}/.exec(SRC)?.[0] ?? '' : '');
  assert.ok(/ARTIFACT_LENS\b/.test(body('shotSlice')) && shotScript.includes('shotSlice('), 'the shooter\'s script is cut from the lens');
  for (const d of ['find', 'hiddenEl', 'textOf']) assert.ok(!new RegExp(`(?:const|let|var|function) ${d}\\b`).test(region()), `the shooter has no ${d} of its own`);
});

test('C2a a pipe, no port, and a profile of its own that goes', async () => {
  const k = shotKit();
  const dies = fake('fake-chrome.sh');
  await k.readyOn(k.subject(), { CHROME_PATH: dies.file });
  assert.ok(dies.launches().length >= 1, 'the fake Chrome was launched');
  for (const a of dies.launches()) {
    for (const f of ['--headless=new', '--remote-debugging-pipe', '--disable-quic', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']) assert.ok(a.includes(f), f);
    assert.ok(!a.some((x) => x.startsWith('--remote-debugging-port')), 'no port');
    assert.ok(a.find((x) => x.startsWith('--user-data-dir=')).slice(16).startsWith(`${TMP}${path.sep}`), 'a profile under the temp folder');
  }
  const profiles = [];
  await Promise.all([0, 1].map(async () => {
    const wrap = fake('wrap-chrome.sh');
    const hook = seenFile();
    await k.readyOn(k.subject(), { CHROME_PATH: wrap.file, REAL_CHROME: chromePath, DEVTEAM_TEST_SHOT_SEEN: hook });
    const mine = k.seen(hook).filter((l) => l.startsWith('launch ')).map((l) => / profile=(.*)$/.exec(l)[1]);
    assert.ok(mine.length >= 1 && wrap.launches().length === mine.length, 'a launch line each launch');
    for (const p of mine) assert.ok(!fs.existsSync(p), `${p} is gone`);
    profiles.push(...mine);
  }));
  assert.equal(new Set(profiles).size, profiles.length, 'no shared profile');
  assert.deepEqual(fs.readdirSync(TMP).filter((f) => /^dc|^devteam-shot-/.test(f)), [], 'no profile or temp folder is left');
});

test('C2c one list of Chrome\'s names', async () => {
  const k = shotKit();
  const named = fake('fake-chrome.sh', 'google-chrome');
  await k.readyOn(k.subject(), { CHROME_PATH: undefined, PATH: `${named.dir}${path.delimiter}${process.env.PATH}` });
  assert.ok(named.launches().length >= 1, 'the google-chrome first on PATH was launched');
  assert.equal(count(SRC, 'const BROWSER_CHROME_NAMES ='), 1);
  assert.equal(count(SRC, "'google-chrome-stable'"), 1);
  assert.ok(region().includes('browserChrome('), 'the shooter finds Chrome as the browser does');
});

test('C8a no sandbox only when the operator says so, and only second', async () => {
  const k = shotKit();
  const dies = fake('fake-chrome.sh');
  const r = await k.readyOn(k.subject(), { CHROME_PATH: dies.file });
  assert.equal(r.status, 1);
  assert.equal(r.line, undefined);
  assert.deepEqual(dies.launches().map((a) => a.includes('--no-sandbox')), [false, true]);
  assert.match(r.out, /Chrome's sandbox didn't start here; took the picture without it \(DEVTEAM_CHROME_NO_SANDBOX=1\)/);
  for (const v of [undefined, '0']) {
    const again = fake('fake-chrome.sh');
    const r2 = await k.readyOn(k.subject(), { CHROME_PATH: again.file, DEVTEAM_CHROME_NO_SANDBOX: v });
    assert.equal(r2.status, 1);
    assert.deepEqual(again.launches().map((a) => a.includes('--no-sandbox')), [false], String(v));
    assert.match(r2.out, /Chrome didn't start \(its sandbox may not be available here\); set DEVTEAM_CHROME_NO_SANDBOX=1 to allow one try without it/);
  }
});

test('C8a a Chrome that dies once its page exists is not tried again', async () => {
  const k = shotKit();
  const wrap = fake('fake-pipe.sh');
  const r = await k.readyOn(k.subject(), { CHROME_PATH: wrap.file, FAKE_NODE: process.execPath });
  assert.equal(r.status, 1);
  assert.deepEqual(wrap.launches().map((a) => a.includes('--no-sandbox')), [false]);
});

test('C8b a crash after the page opened is never tried again', async () => {
  const k = shotKit();
  const wrap = fake('wrap-chrome.sh');
  const hook = seenFile();
  const r = await k.readyOn(k.subject(), { CHROME_PATH: wrap.file, REAL_CHROME: chromePath, DEVTEAM_TEST_SHOT_SEEN: hook, DEVTEAM_TEST_SHOT_CRASH: '1' });
  assert.equal(r.status, 1, r.out);
  assert.equal(r.line, undefined);
  assert.match(r.out, /the page crashed; no mark written/);
  const said = k.seen(hook);
  const page = said.indexOf('page');
  assert.ok(page > 0, 'the page opened');
  assert.deepEqual(said.slice(page).filter((l) => l.startsWith('launch ')), []);
});

test('C8c no Chrome: refused, nothing written', async () => {
  const k = shotKit();
  const id = await k.note(k.subject());
  const was = [k.logBytes(), k.tree()];
  const r = await k.ready(id, { CHROME_PATH: path.join(TMP, 'no-such-chrome') });
  assert.equal(r.status, 1);
  assert.match(r.out, /thread ready on an artifact note needs Chrome to take its picture: install Chrome or Chromium, or set CHROME_PATH/);
  assert.deepEqual([k.logBytes(), k.tree()], was);
});

test('C9 other threads: as before, no Chrome', async () => {
  const k = shotKit();
  for (const s of [null, { kind: 'item', ref: `goal:${k.F.goal}` }, { kind: 'preview', name: 'cool-tiger', route: '/', point: { x: 1, y: 1 } }, { kind: 'page', view: 'overview', at: { x: 0.5, y: 0.5 } }]) {
    const r = await k.readyOn(s, { CHROME_PATH: path.join(TMP, 'no-such-chrome') });
    assert.equal(r.status, 0, `${s?.kind ?? 'no subject'}: ${r.out}`);
    assert.ok(r.line && !('shot' in r.line), `${s?.kind ?? 'no subject'}: a ready line, no shot`);
  }
});

test('C8a C8c a page that loops, a Chrome that says nothing, nothing to picture: refused, nothing written', async () => {
  const k = shotKit();
  const hook = seenFile();
  const id = await k.note(k.subject({ path: 'loop.html' }));
  const nowhere = await k.note(k.subject({ slug: 'nowhere' }));
  const silent = await k.note(k.subject());
  const hang = fake('hang-chrome.sh');
  const was = [k.logBytes(), k.tree()];
  const started = Date.now();
  // the Chrome that says nothing, and its child, are killed after 8 s (beside the 20 s one)
  const silenced = k.ready(silent, { CHROME_PATH: hang.file, DEVTEAM_CHROME_NO_SANDBOX: undefined }).then((r) => ({ ...r, took: Date.now() - started }));
  const r = await k.ready(id, { DEVTEAM_TEST_SHOT_SEEN: hook });
  const h = await silenced;
  assert.equal(h.status, 1);
  assert.match(h.out, /Chrome didn't start/);
  assert.ok(h.took >= 8000 && h.took < 16000, `${h.took} ms`);
  await until(() => !spawnSync('ps', ['-eo', 'args'], { encoding: 'utf8' }).stdout.split('\n').includes('sleep 97531'), 'its child to be gone');
  assert.equal(r.status, 1);
  assert.match(r.out, /the picture took longer than 20 s \(a page that never settles, or a script that loops\); no mark written/);
  assert.ok(Date.now() - started < 32000, 'it ended soon after 20 s');
  const ps = spawnSync('ps', ['-eo', 'args'], { encoding: 'utf8' }).stdout;
  const profiles = k.seen(hook).filter((l) => l.startsWith('launch ')).map((l) => / profile=(.*)$/.exec(l)[1]);
  assert.ok(profiles.length);
  for (const p of profiles) assert.ok(!ps.includes(p) && !fs.existsSync(p), `nothing of ${p} is left`);
  const r2 = await k.ready(nowhere);
  assert.equal(r2.status, 1);
  assert.match(r2.out, /nothing to picture: nowhere isn't on main or in a draft/);
  assert.deepEqual([k.logBytes(), k.tree()], was);
});
