// The terminal (terminal@1.1, IT-2): a thread's own session's pane, session:<t>. Found by its window,
// session-<t>, in this project's tmux session; a session asleep has none (gone, no keys). Its keys go
// under the pane's typing lock and record the owner's floor, as the supervisor's do; a pane that isn't
// the window's (or is the marked one) is 423, and a thread id that isn't one is no route.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { isGone, keysBody, keysTo, markPane, refusedWith, screenOf, screenUntil, termFixture, tmuxOut, tokenOf, W } from './lib/terminal-server-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

const T_ID = 't-20261210-120000000-owner';
const WHICH = `session:${T_ID}`;
const ASLEEP = "this thread's agent isn't running: it is asleep, starting or closed";
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// a stand-in agent in the thread's own window, as startThreadSession makes it (100x40, window-size manual)
function sessionWindow(T, name = `session-${T_ID}`) {
  const dir = fs.mkdtempSync(path.join(T.F.base, 'sess-'));
  const agent = path.join(dir, 'agent.mjs');
  write(agent, `import fs from 'node:fs';\nif (process.stdin.isTTY) process.stdin.setRawMode(true);\nprocess.stdout.write('session stand-in\\r\\n');\nprocess.stdin.on('data', (d) => fs.appendFileSync(${JSON.stringify(path.join(dir, 'bytes'))}, d));\nfs.writeFileSync(${JSON.stringify(path.join(dir, 'ready'))}, '');\n`);
  const made = spawnSync('tmux', ['new-window', '-d', '-P', '-F', '#{pane_id}', '-t', `=${T.session}:`, '-n', name, '-c', T.root, process.execPath, agent], { env: T.env, encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const pane = made.stdout.trim();
  spawnSync('tmux', ['set-option', '-w', '-t', pane, 'window-size', 'manual', ';', 'resize-window', '-t', pane, '-x', '100', '-y', '40'], { env: T.env });
  for (let i = 0; i < 300 && !fs.existsSync(path.join(dir, 'ready')); i++) sleepSync(100);
  const bytes = () => { try { return cliRead(fs.readFileSync, fs, path.join(dir, 'bytes'), 'utf8'); } catch { return ''; } };
  return { pane, bytes };
}

test('terminal@1.1 session:<t>: gone while asleep (409 on keys), live at 100x40 with its window, keys under the lock and the floor', async () => {
  const T = termFixture('term-session');
  after(() => T.done());
  const { port } = await T.dashboard();
  const tok = await tokenOf(T, port);
  // asleep: no window, so gone, and keys are refused with the session's words
  const asleep = await screenOf(T, port, WHICH);
  assert.equal(asleep.status, 200, asleep.text);
  isGone(asleep.json, WHICH);
  refusedWith(await keysTo(T, port, WHICH, keysBody(tok, '%0', 1, undefined, WHICH)), 409, ASLEEP, 'asleep');
  // a path that names no thread is no route
  for (const bad of ['session:t-1', 'session:x', 'session:', `session:${T_ID}/x`]) {
    const r = await screenOf(T, port, bad);
    assert.equal(r.status, 404, `${bad}: ${r.text}`);
  }
  // its window up: live, at the session's own size
  const s = sessionWindow(T);
  const live = await screenUntil(T, port, (j) => j.state === 'live', 'live', WHICH);
  assert.equal(live.json.which, WHICH);
  assert.equal(live.json.pane, s.pane);
  assert.deepEqual([live.json.cols, live.json.rows], [100, 40]);
  assert.ok(live.json.lines.some((l) => l.includes('session stand-in')), live.text);
  // another pane's id, or the supervisor's marked pane: 423, nothing typed
  refusedWith(await keysTo(T, port, WHICH, keysBody(tok, '%9999', 1, undefined, WHICH)), 423, W.moved, 'another pane');
  const sup = T.standIn({ lines: ['the supervisor'] });
  markPane(T, sup.pane);
  refusedWith(await keysTo(T, port, WHICH, keysBody(tok, sup.pane, 1, undefined, WHICH)), 423, W.moved, 'the marked pane');
  assert.equal(s.bytes(), '');
  // its own pane: typed, under the lock, and the owner's floor recorded on it (open: no Enter yet)
  const ok = await keysTo(T, port, WHICH, keysBody(tok, s.pane, 1, { data: Buffer.from('hi').toString('hex') }, WHICH));
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.taken, true);
  for (let i = 0; i < 50 && s.bytes() !== 'hi'; i++) sleepSync(100);
  assert.equal(s.bytes(), 'hi');
  assert.match(tmuxOut(T, ['display', '-p', '-t', s.pane, '#{@devteam-owner-floor}']).trim(), /^\d{13} open$/);
  // the supervisor's pane got nothing of it
  assert.equal(String(await sup.received()), '');
  // its pane marked the supervisor's: never the session's then, no screen and no keys
  markPane(T, s.pane);
  await screenUntil(T, port, (j) => j.state === 'gone', 'gone once marked the supervisor\'s', WHICH);
  assert.equal((await keysTo(T, port, WHICH, keysBody(tok, s.pane, 2, { data: '78' }, WHICH))).status >= 400, true, 'no keys to the marked pane');
  assert.equal(s.bytes(), 'hi');
  markPane(T, sup.pane);
  await screenUntil(T, port, (j) => j.state === 'live', 'its own again', WHICH);
  // the window gone (the session put to sleep): gone again, and keys 409
  spawnSync('tmux', ['kill-pane', '-t', s.pane], { env: T.env });
  await screenUntil(T, port, (j) => j.state === 'gone', 'gone when asleep', WHICH);
  refusedWith(await keysTo(T, port, WHICH, keysBody(tok, s.pane, 3, undefined, WHICH)), 409, ASLEEP, 'put to sleep');
  sup.kill();
});
