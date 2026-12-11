// The note picture's Chrome carries every wall of the kit's one list (kit-913, W4): the shooter run for
// real by thread ready, its Chrome a stand-in that writes down its flags and exits. The list is read
// from the kit's source, so a wall added to it is checked here too. The daemon's Chrome is checked the
// same way by test/browser.test.mjs B2, and both builders without Chrome by test/browser-guard.test.mjs.
// Spec: tickets/kit-913-shared-webrtc-walls (home).
// Run: node --test test/artifact-note-shots.walls.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SRC, fake, shotKit } from './fixtures/artifact-shots/kit.mjs';

const line = (decl) => { const at = SRC.indexOf(`\n${decl}`); assert.ok(at >= 0, `${decl} is in the kit`); return SRC.slice(at + 1, SRC.indexOf('\n', at + 1)); };
const WALLS = new Function(`${line('const CHROME_WALL_FLAGS =')}\n${line('const CHROME_WALL_FEATURES =')}\nreturn { flags: CHROME_WALL_FLAGS, features: CHROME_WALL_FEATURES };`)();

// No later flag undoes a wall: Chrome keeps the last value of a switch, so each wall's switch is in the
// launch once, as the wall; no --enable-<x> follows a --disable-<x> wall, and no --enable-features names
// a wall feature.
function wallsOnce(argv, { flags, features }, what) {
  for (const f of flags) {
    const sw = f.split('=')[0];
    assert.deepEqual(argv.filter((x) => x === sw || x.startsWith(`${sw}=`)), [f], `${what}: ${sw} once, as the wall: ${argv.join(' ')}`);
    if (sw.startsWith('--disable-')) assert.ok(!argv.some((x) => x === `--enable-${sw.slice(10)}` || x.startsWith(`--enable-${sw.slice(10)}=`)), `${what}: nothing turns ${sw} back on: ${argv.join(' ')}`);
  }
  const on = argv.filter((x) => x.startsWith('--enable-features=')).flatMap((x) => x.slice(18).split(','));
  for (const f of features) assert.ok(!on.includes(f), `${what}: --enable-features turns ${f} back on: ${argv.join(' ')}`);
}

test('W4 every launch of the picture\'s Chrome carries every wall of the one list', async () => {
  assert.ok(WALLS.flags.length >= 3 && WALLS.features.length >= 2, `the list: ${JSON.stringify(WALLS)}`);
  const k = shotKit();
  const dies = fake('fake-chrome.sh');
  await k.readyOn(k.subject(), { CHROME_PATH: dies.file });
  assert.ok(dies.launches().length >= 1, 'the stand-in Chrome was launched');
  for (const a of dies.launches()) {
    for (const f of WALLS.flags) assert.ok(a.includes(f), `the picture's Chrome leaves out ${f}: ${a.join(' ')}`);
    const off = a.filter((x) => x.startsWith('--disable-features='));
    assert.equal(off.length, 1, `one --disable-features: ${a.join(' ')}`);
    const names = off[0].slice('--disable-features='.length).split(',');
    for (const f of WALLS.features) assert.ok(names.includes(f), `the picture's Chrome leaves out the feature ${f}: ${off[0]}`);
    wallsOnce(a, WALLS, 'the picture\'s Chrome');
  }
});
