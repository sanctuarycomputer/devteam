// The owner's line comes first (terminal@1 §11, kit-618): every kit writer to the supervisor's pane
// takes one lock (run/type-lock-<pane>) and, while the owner has an unsent line there (the pane
// option @devteam-owner-floor), types nothing and presses no Enter; paneAnswer takes the lock and
// ignores the floor. Real tmux on the test lib's own server; a stand-in supervisor that draws the
// screen the test writes and keeps every byte it is sent.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './lib/kit.mjs';
import { termFixture } from './lib/terminal-server-fixture.mjs';
import { HELD_FLOOR, PROMPT, SCREEN, box, floorOf, opt, plain, runDirOf, send, setFloor, setReadable, sup, unsetOpt } from './lib/kit-1205-terminal-floor.mjs';

// tmux reads UTF-8 from the locale's name: the prompt's ❯ and its non-breaking space must survive
process.env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';

const tick = (T) => { const r = T.run(['accounts-tick'], { DEVTEAM_ROLE: 'supervisor', DEVTEAM_CSWAP: 'off' }); assert.equal(r.status, 0, r.err); return r; };
test('terminal A7: typeInto holds a line while the floor is open, and with no floor types at once', async () => {
  const T = termFixture('floor-a7-hold');
  after(() => T.done());
  const s = sup(T, SCREEN.typing);
  setReadable(T, s.pane);
  setFloor(T, s.pane, 'open');
  const r = send(T, 'first kit line');
  assert.equal(r.status, 0, r.err);
  assert.equal(plain(await s.quiet()), '', 'nothing typed into the owner\'s line');
  assert.match(`${r.err}\n${r.out}`, HELD_FLOOR);
  assert.equal(s.held().length, 1, 'held in run/held/');
  // with no floor (C9's control): typed at once, held lines first
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  await s.show(SCREEN.ready);
  const r2 = send(T, 'second kit line');
  assert.equal(r2.status, 0, r2.err);
  await until(() => s.bytes().includes('second kit line'), 'the second line');
  assert.equal(plain(await s.quiet()), 'first kit line\rsecond kit line\r');
});

test('terminal A7: held lines go in once the floor is released, in order, once', async () => {
  const T = termFixture('floor-a7-release');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  s.holdByHand('held one', 2000);
  s.holdByHand('held two', 1000);
  setFloor(T, s.pane, 'open');
  // an open floor on an empty prompt, past the settle: released (the owner cleared their line)
  const r = send(T, 'third');
  assert.equal(r.status, 0, r.err);
  await until(() => s.bytes().includes('third'), 'the third line');
  assert.equal(plain(await s.quiet()), 'held one\rheld two\rthird\r', 'each once, oldest first');
  assert.deepEqual(s.held(), []);
  assert.equal(floorOf(T, s.pane), '', 'a released floor is unset, so the kit\'s own half-typed line never holds its next write');
});

test('terminal A7: flushHeld keeps its lines past HELD_NO_INPUT_MS while the floor holds', async () => {
  const T = termFixture('floor-a7-flush');
  after(() => T.done());
  const s = sup(T, SCREEN.unknown);
  setReadable(T, s.pane);
  s.holdByHand('held three minutes', 3 * 60 * 1000);
  setFloor(T, s.pane, 'open');
  const r = send(T, 'kit line');
  assert.equal(r.status, 0, r.err);
  assert.equal(plain(await s.quiet()), '', 'the two-minute rule types nothing under the floor');
  assert.equal(s.held().length, 2);
  // the control: no floor, the same screen, and the two-minute rule types them
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  assert.equal(send(T, 'kit line two').status, 0);
  await until(() => s.bytes().includes('kit line two'), 'the lines, by the two-minute rule');
});

test('terminal A7: flushAllHeld (accounts-tick) types nothing while the floor holds', async () => {
  const T = termFixture('floor-a7-flushall');
  after(() => T.done());
  const s = sup(T, SCREEN.unknown);
  setReadable(T, s.pane);
  s.holdByHand('held for the tick', 3 * 60 * 1000);
  setFloor(T, s.pane, 'open');
  tick(T);
  assert.equal(plain(await s.quiet()), '', 'accounts-tick typed nothing under the floor');
  assert.equal(s.held().length, 1);
  await s.show(SCREEN.ready);
  tick(T);
  await until(() => s.bytes().includes('held for the tick'), 'typed once the floor is released');
  assert.deepEqual(s.held(), []);
});

test('terminal A7: the lost-Enter rescue presses no Enter while the floor holds', async () => {
  const T = termFixture('floor-a7-lost-enter');
  after(() => T.done());
  const text = 'a kit line still sitting in the input box';
  const s = sup(T, box(`${PROMPT}${text}`));
  setReadable(T, s.pane);
  const sent = path.join(runDirOf(T), 'sent', `${encodeURIComponent(s.key)}.json`);
  write(sent, JSON.stringify({ text, at: new Date(Date.now() - 40000).toISOString() }));
  setFloor(T, s.pane, 'open');
  tick(T);
  assert.equal(plain(await s.quiet()), '', 'no Enter pressed on the owner\'s floor');
  assert.ok(fs.existsSync(sent), 'the record stays for a later look');
  // the control: no floor, and the rescue presses Enter
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  tick(T);
  await until(() => s.bytes().includes('\r'), 'the rescue\'s Enter');
});

test("terminal A7: machine tell exits 3 'not told: the owner's line is open' while the floor holds", async () => {
  const T = termFixture('floor-a7-tell');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  const tell = (extra = {}) => spawnSync(process.execPath, [path.join(T.root, 'docs/devteam/scripts/devteam.mjs'), 'machine', 'tell', '--in', path.dirname(T.root), '--', path.basename(T.root), 'disk is low'], { cwd: T.F.base, env: { ...T.env, DEVTEAM_TELL_SETTLE_SECONDS: '0.3', ...extra }, encoding: 'utf8' });
  setFloor(T, s.pane, 'open', 0);
  const r = tell();
  assert.equal(plain(await s.quiet()), '', 'nothing typed');
  assert.equal(r.status, 3, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /not told: the owner's line is open/);
  // the control: no floor, told
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  const ok = tell();
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
  assert.match(ok.stdout, /told \(pane/);
});

test('terminal A7: enterLanded presses no Enter once a floor appears', async () => {
  const T = termFixture('floor-a7-enter-landed');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  // the message stays in the input after its Enter, so tell would press again
  s.onEnter(box(`${PROMPT}From the operator (information`));
  const done = new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(T.root, 'docs/devteam/scripts/devteam.mjs'), 'machine', 'tell', '--in', path.dirname(T.root), '--', path.basename(T.root), 'disk is low'], { cwd: T.F.base, env: { ...T.env, DEVTEAM_TELL_SETTLE_SECONDS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (status) => resolve({ status, out }));
  });
  await until(() => s.bytes().includes('\r'), 'tell\'s own Enter');
  // a floor set by a writer that takes no lock (an older kit), inside tell's settle
  setFloor(T, s.pane, 'open', 0);
  const r = await done;
  assert.equal(s.bytes().split('\r').length - 1, 1, 'no second Enter under the floor');
  assert.equal(r.status, 3, r.out);
  assert.match(r.out, /not delivered: the owner began a line/);
});

test('terminal A7: release follows the floor rules (readable or not, done or open, each reading)', async () => {
  const T = termFixture('floor-a7-rules');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  // [what, readable, floor, screen, typed]
  const cases = [
    ['a done floor, the line went in', true, 'done', SCREEN.ready, true],
    ['a done floor, the agent took the line', true, 'done', SCREEN.busy, true],
    ['an Enter that left words in the prompt', true, 'done', SCREEN.typing, false],
    ['an open floor, the prompt emptied', true, 'open', SCREEN.ready, true],
    ['an open floor, the agent took the line', true, 'open', SCREEN.busy, true],
    ['an open floor, words in the prompt', true, 'open', SCREEN.typing, false],
    ['a done floor on a prompt never read, past 3 s', false, 'done', SCREEN.unknown, true],
    ['an open floor on a prompt never read', false, 'open', SCREEN.unknown, false],
    ['a passing unknown on a readable pane', true, 'done', SCREEN.unknown, false],
    ['words in a prompt never read before: it is readable now', false, 'open', SCREEN.typing, false],
  ];
  let i = 0;
  for (const [what, readable, kind, screen, typed] of cases) {
    s.clearHeld();
    unsetOpt(T, s.pane, '@devteam-owner-floor');
    setReadable(T, s.pane, readable);
    await s.show(screen);
    const before = s.bytes();
    setFloor(T, s.pane, kind);
    const line = `case ${++i}`;
    const r = send(T, line);
    assert.equal(r.status, 0, `${what}: ${r.err}`);
    const got = plain((await s.quiet()).slice(before.length));
    assert.equal(got, typed ? `${line}\r` : '', `${what}: ${typed ? 'typed' : 'held'}`);
    assert.equal(floorOf(T, s.pane) === '', typed, `${what}: the floor ${typed ? 'released' : 'kept'}`);
  }
  assert.notEqual(opt(T, s.pane, '@devteam-prompt-readable'), '', 'the typing reading made the pane readable');
});
