import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './lib/kit.mjs';
import { keysBody, keysTo, pause, screenOf, termFixture, tokenOf } from './lib/terminal-server-fixture.mjs';
import { CLAUDE_RESUME, fixture as recoveryFixture, MENU, rateLimit, SID, SKIP, SUP, supervisorPane } from './lib/recovery-fixture.mjs';
import { HELD_FLOOR, SCREEN, floorOf, holdLock, opt, plain, runDirOf, sendAsync, setFloor, setReadable, sup, tm, unsetOpt } from './lib/kit-1205-terminal-floor.mjs';
import { cliRead } from './lib/cli-source.mjs';

process.env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';

test("terminal A7d: a floor that can't be recorded sends nothing, answers 503, and keeps the seq", async () => {
  const T = termFixture('floor-a7d-unrecorded');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const { port } = await T.dashboard();
  const tok = await tokenOf(T, port);
  write(path.join(T.F.base, 'tmux-fail.json'), JSON.stringify({ 'set-option': 'no such option' }));
  const r = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 1, { data: '61' }));
  assert.equal(r.status, 503, r.text);
  assert.equal(plain(await s.quiet()), '', 'nothing sent without the floor');
  fs.rmSync(path.join(T.F.base, 'tmux-fail.json'));
  const ok = await keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 1, { data: '61' }));
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.taken, true, 'the seq was kept');
  assert.equal(plain(await s.quiet()), 'a');
});

test('terminal A7: every send-keys and paste-buffer in the kit runs under a typing lock', () => {
  const src = cliRead(fs.readFileSync, fs, new URL('../docs/devteam/scripts/devteam.mjs', import.meta.url), 'utf8').split('\n');
  // each top-level declaration's lines, by its name
  const starts = [];
  src.forEach((l, i) => { const m = /^(?:async )?function\*? (\w+)|^(?:const|let) (\w+) = /.exec(l); if (m) starts.push({ name: m[1] ?? m[2], i }); });
  const bodyOf = (i) => { const k = starts.findLastIndex((d) => d.i <= i); const from = starts[k]; const to = starts[k + 1]?.i ?? src.length; return { name: from?.name, text: src.slice(from?.i ?? 0, to).join('\n') }; };
  // typeLine types into the operator's pane, never the supervisor's; the Shell's sends take no lock (terminal@1 §11)
  const EXEMPT = new Set(['typeLine']);
  const writes = src.map((l, i) => [l, i]).filter(([l]) => /['"](send-keys|paste-buffer)['"]/.test(l) && !/^\s*\/\//.test(l));
  assert.ok(writes.length >= 10, `found the kit's pane writes (${writes.length})`);
  for (const [l, i] of writes) {
    const { name, text } = bodyOf(i);
    if (EXEMPT.has(name)) continue;
    // a write's lock is its own, or (enterLanded, under machine tell's) one whose floor it reads
    assert.match(text, /typeLock(Async)?\b|ownerLineOpen\(/, `${name} types into a pane with no typing lock (line ${i + 1}: ${l.trim().slice(0, 80)})`);
  }
  // the supervisor's restart replaces its pane's process (respawn-pane, in replacePaneProcess) under the lock
  assert.match(bodyOf(starts.find((d) => d.name === 'restartSupervisor').i).text, /typeLock\b/, 'restartSupervisor replaces the pane with no typing lock');
});

test('terminal A7 (K3-1): a floor on a pane whose agent exited is cleared, before the settle', async () => {
  const T = termFixture('floor-k3-1-shell');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  assert.equal(tm(T, ['respawn-pane', '-k', '-t', s.pane, 'sh']).status, 0);
  await until(() => opt(T, s.pane, 'pane_current_command') === 'sh', 'a shell');
  setFloor(T, s.pane, 'open', 0);
  const r = T.run(['status']);
  assert.equal(r.status, 0, r.err);
  assert.equal(floorOf(T, s.pane), '', 'the floor cleared on a shell pane');
  assert.equal(opt(T, s.pane, '@devteam-prompt-readable'), '', 'and the readable mark');
  assert.doesNotMatch(r.out, /owner's line open/);
});

test('terminal A7 (K3-1): a floor on a dead pane kept by remain-on-exit is cleared, before the settle', async () => {
  const T = termFixture('floor-dead-pane');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  setReadable(T, s.pane);
  assert.equal(tm(T, ['set-option', '-w', '-t', s.pane, 'remain-on-exit', 'on']).status, 0);
  process.kill(Number(opt(T, s.pane, 'pane_pid')), 'SIGKILL');
  await until(() => opt(T, s.pane, 'pane_dead') === '1', 'a dead pane');
  setFloor(T, s.pane, 'open', 0);
  const r = T.run(['status']);
  assert.equal(r.status, 0, r.err);
  assert.equal(floorOf(T, s.pane), '', 'the floor cleared on a dead pane');
  assert.equal(opt(T, s.pane, '@devteam-prompt-readable'), '', 'and the readable mark');
  assert.doesNotMatch(r.out, /owner's line open/);
});

test("terminal A7 (F2): a pane the floor's read just found isn't gone when a second tmux call fails: the floor holds", async () => {
  const T = termFixture('floor-list-panes-fails');
  after(() => T.done());
  const s = sup(T, SCREEN.typing);
  await s.show(SCREEN.typing);
  setReadable(T, s.pane);
  setFloor(T, s.pane, 'open');
  // every list-panes fails, as a spawn failure or a timeout on a loaded box would
  write(path.join(T.F.base, 'tmux-fail.json'), JSON.stringify({ 'list-panes': 'list-panes failed' }));
  const r = await sendAsync(T, 'kit line', { PATH: T.dashEnv().PATH });
  fs.rmSync(path.join(T.F.base, 'tmux-fail.json'));
  assert.equal(r.status, 0, r.err);
  assert.equal(floorOf(T, s.pane).split(' ')[1], 'open', 'the floor is still set');
  assert.match(`${r.err}\n${r.out}`, HELD_FLOOR, 'the line held behind the owner\'s');
  assert.equal(plain(await s.quiet()), '', 'nothing typed into the owner\'s line');
});

test('terminal A7d: a key post waiting on the lock never delays a screen read', async () => {
  const T = termFixture('floor-a7d-async');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const { port } = await T.dashboard();
  const tok = await tokenOf(T, port);
  holdLock(T, s.pane, process.pid);
  const posted = keysTo(T, port, 'supervisor', keysBody(tok, s.pane, 1, { data: '61' }));
  await pause(200);
  for (let i = 0; i < 5; i++) {
    const t = Date.now();
    const r = await screenOf(T, port);
    assert.equal(r.status, 200, r.text);
    assert.ok(Date.now() - t < 500, `a screen read while a post waits on the lock took ${Date.now() - t} ms`);
    await pause(150);
  }
  assert.equal((await posted).status, 503);
});

test("terminal A7e: the screen's held counts the supervisor's held lines, with the oldest one's age", async () => {
  const T = termFixture('floor-a7e-held');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const { port } = await T.dashboard();
  let r = await screenOf(T, port);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.json.held.count, r.json.held.oldest_ms], [0, 0], 'none held');
  s.holdByHand('one', 5000);
  s.holdByHand('two', 2000);
  s.holdByHand('three', 1000);
  await pause(1200);
  r = await screenOf(T, port);
  assert.equal(r.json.held.count, 3, JSON.stringify(r.json.held));
  assert.ok(r.json.held.oldest_ms >= 5000 && r.json.held.oldest_ms < 15000, `oldest_ms ${r.json.held.oldest_ms}`);
});

test("terminal A7e: the screen's held.prompt reads whether the supervisor's prompt is readable", async () => {
  const T = termFixture('floor-a7e-prompt');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const { port } = await T.dashboard();
  setReadable(T, s.pane, false);
  await pause(1200);
  let r = await screenOf(T, port);
  assert.equal(r.json.held.prompt, 'unknown', 'a pane never read readable');
  setReadable(T, s.pane, true);
  await pause(1200);
  r = await screenOf(T, port);
  assert.equal(r.json.held.prompt, 'readable');
});

test("terminal A7e: status shows the supervisor's pane as owner's line open while the floor holds", async () => {
  const T = termFixture('floor-a7e-status');
  after(() => T.done());
  const s = sup(T, SCREEN.typing);
  setReadable(T, s.pane);
  const line = new RegExp(`^supervisor +${s.pane} +\\[owner's line open\\]$`, 'm');
  setFloor(T, s.pane, 'open');
  const r = T.run(['status']);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, line);
  assert.notEqual(floorOf(T, s.pane), '', 'status only looks: it releases nothing');
  unsetOpt(T, s.pane, '@devteam-owner-floor');
  assert.doesNotMatch(T.run(['status']).out, /owner's line open/);
  // a floor a writer would release (past the settle, on a readable ready prompt): status shows no
  // open line, and leaves the floor set
  await s.show(SCREEN.ready);
  setFloor(T, s.pane, 'open', 5000);
  const ready = T.run(['status']);
  assert.equal(ready.status, 0, ready.err);
  assert.doesNotMatch(ready.out, /owner's line open/);
  assert.notEqual(floorOf(T, s.pane), '', 'status releases no floor, even one a writer would release');
});

test('terminal A7 (K3-1): a prompt-readable mark goes when the pane is marked anew or its agent exits', async () => {
  const T = termFixture('floor-k3-1');
  after(() => T.done());
  const s = sup(T, SCREEN.ready);
  const { port } = await T.dashboard();
  // marking a supervisor pane (a command run as the supervisor in it) clears both marks on it
  const other = sup(T, SCREEN.ready, 'sup2');
  write(path.join(runDirOf(T), 'supervisor-pane'), `${s.pane}\n`);
  write(path.join(runDirOf(T), 'supervisor-pane-role'), `${s.pane}\n`);
  setReadable(T, other.pane);
  setFloor(T, other.pane, 'open');
  const sock = `${T.env.TMUX_TMPDIR}/tmux-${process.getuid()}/default,1,0`;
  const r = T.run(['knowledge', 'add', '--kind', 'fact', '--statement', 'marks its pane'], { DEVTEAM_ROLE: 'supervisor', TMUX: sock, TMUX_PANE: other.pane });
  assert.equal(r.status, 0, r.err);
  assert.equal(cliRead(fs.readFileSync, fs, path.join(runDirOf(T), 'supervisor-pane-role'), 'utf8').trim(), other.pane, 'the command marked its pane');
  assert.equal(opt(T, other.pane, '@devteam-prompt-readable'), '', 'prompt-readable cleared on the pane it marks');
  assert.equal(floorOf(T, other.pane), '', 'and the floor');
  // the marked pane at a shell: the screen route clears its prompt-readable
  write(path.join(runDirOf(T), 'supervisor-pane'), `${s.pane}\n`);
  write(path.join(runDirOf(T), 'supervisor-pane-role'), `${s.pane}\n`);
  setReadable(T, s.pane);
  assert.equal(tm(T, ['respawn-pane', '-k', '-t', s.pane, 'sh']).status, 0);
  await until(() => opt(T, s.pane, 'pane_current_command') === 'sh', 'a shell');
  await until(async () => (await screenOf(T, port)).json?.state === 'gone', 'gone');
  await until(() => opt(T, s.pane, '@devteam-prompt-readable') === '', 'cleared when the agent exited');
});

test("terminal A7: the supervisor's restart at a usage limit replaces nothing while the owner's line is open", async () => {
  const F = recoveryFixture('floor-restart', { resume: CLAUDE_RESUME });
  after(() => F.done());
  F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, rateLimit()]);
  const pane = supervisorPane(F, MENU, { args: SKIP });
  await until(() => pane.shows().includes('Esc to cancel'), 'the menu');
  const tmx = (args) => spawnSync('tmux', args, { env: F.env(), encoding: 'utf8' });
  const id = tmx(['display', '-p', '-t', `=${F.session}:sup-pane`, '#{pane_id}']).stdout.trim();
  const pid = () => tmx(['display', '-p', '-t', id, '#{pane_pid}']).stdout.trim();
  const was = pid();
  const tickNow = () => F.tick({ DEVTEAM_CSWAP: F.cswap });
  assert.equal(tickNow(), '', 'the first tick: this project has not seen the account settle');
  // the owner typing at the limit menu's prompt: an open floor
  assert.equal(tmx(['set-option', '-p', '-t', id, '@devteam-owner-floor', `${Date.now() - 5000} open`]).status, 0);
  assert.doesNotMatch(tickNow(), /restarted the supervisor/);
  assert.equal(pid(), was, 'the pane\'s process is the same: nothing respawned over the owner\'s line');
  assert.deepEqual(F.claudeCalls(), [], 'no restart');
  assert.ok(!fs.existsSync(F.restartsFile) || !/"supervisor"/.test(cliRead(fs.readFileSync, fs, F.restartsFile, 'utf8')), 'no attempt spent');
  // the line ended, but a writer holds the pane's lock: the restart waits for it (10 s) and replaces nothing
  tmx(['set-option', '-p', '-u', '-t', id, '@devteam-owner-floor']);
  const lock = path.join(F.root, 'docs/devteam/run', `type-lock-${id}`);
  write(lock, JSON.stringify({ pid: process.pid, at: Date.now() }));
  assert.doesNotMatch(tickNow(), /restarted the supervisor/);
  assert.equal(pid(), was, 'nothing respawned while another writer held the lock');
  fs.rmSync(lock);
  assert.match(tickNow(), /restarted the supervisor/);
});
