import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { until, write } from './kit.mjs';
import { pause } from './terminal-server-fixture.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/terminal-floor.test.mjs and its split files share, moved verbatim from test/terminal-floor.test.mjs
// (kit-1205).

export const STAND_IN = `const fs = require('fs'), path = require('path');
const dir = process.argv[2];
process.stdin.setRawMode(true);
let last = null;
const draw = () => { let t; try { t = fs.readFileSync(path.join(dir, 'screen'), 'utf8'); } catch { return; } if (t === last) return; last = t; process.stdout.write('\\x1b[2J\\x1b[H' + t.replace(/\\n/g, '\\r\\n')); };
process.stdin.on('data', (d) => {
  fs.appendFileSync(path.join(dir, 'bytes'), d);
  // on Enter, the screen it was told to show next, if any
  if (d.includes(13)) { try { fs.renameSync(path.join(dir, 'next'), path.join(dir, 'screen')); } catch {} }
});
setInterval(draw, 30);
draw();
fs.writeFileSync(path.join(dir, 'up'), '');
`;

export const RULE = `\x1b[38;5;244m${'─'.repeat(60)}\x1b[39m`;

export const PROMPT = '❯ ';

export const box = (inside) => `the agent's last output\n${RULE}\n${inside}\n${RULE}\n\x1b[38;5;211mstatus\x1b[39m\n`;

export const SCREEN = {
  ready: box(PROMPT),
  typing: box(`${PROMPT}half a line of the owner's`),
  busy: `✻ Working… (esc to interrupt)\n${box(PROMPT)}`,
  dialog: 'Do you want to proceed?\n❯ 1. Yes\n  2. No\n',
  limit: `You've hit your limit · resets 3pm\n${box(PROMPT)}`,
  unknown: 'a screen with no input box',
};

export const tm = (T, args) => spawnSync('tmux', args, { env: T.env, encoding: 'utf8' });

export const opt = (T, pane, name) => (tm(T, ['display', '-p', '-t', pane, `#{${name}}`]).stdout ?? '').trim();

export const floorOf = (T, pane) => opt(T, pane, '@devteam-owner-floor');

// a floor as the keys route writes it, ago ms old (past the 3 s settle by default)
export const setFloor = (T, pane, kind, ago = 5000) => assert.equal(tm(T, ['set-option', '-p', '-t', pane, '@devteam-owner-floor', `${Date.now() - ago} ${kind}`]).status, 0);

export const unsetOpt = (T, pane, name) => tm(T, ['set-option', '-p', '-u', '-t', pane, name]);

export const setReadable = (T, pane, on = true) => (on ? tm(T, ['set-option', '-p', '-t', pane, '@devteam-prompt-readable', String(Date.now())]) : unsetOpt(T, pane, '@devteam-prompt-readable'));

export const runDirOf = (T) => path.join(T.root, 'docs/devteam/run');

// The stand-in, in a window of the project's session, at its root, marked as the supervisor's pane.
export let shows = 0;

export function sup(T, screen = SCREEN.ready, window = 'sup') {
  const dir = fs.mkdtempSync(path.join(T.F.base, 'sup-'));
  write(path.join(dir, 'screen'), screen);
  write(path.join(dir, 'agent.cjs'), STAND_IN);
  const made = tm(T, ['new-window', '-d', '-P', '-F', '#{pane_id}', '-t', `=${T.session}:`, '-n', window, '-c', T.root, process.execPath, path.join(dir, 'agent.cjs'), dir]);
  assert.equal(made.status, 0, made.stderr);
  const pane = made.stdout.trim();
  for (let i = 0; i < 300 && !fs.existsSync(path.join(dir, 'up')); i++) spawnSync('sleep', ['0.1']);
  assert.ok(fs.existsSync(path.join(dir, 'up')), 'the stand-in started');
  write(path.join(runDirOf(T), 'supervisor-pane'), `${pane}\n`);
  write(path.join(runDirOf(T), 'supervisor-pane-role'), `${pane}\n`);
  const key = `${T.session}:${window}`;
  const bytes = () => { try { return cliRead(fs.readFileSync, fs, path.join(dir, 'bytes'), 'latin1'); } catch { return ''; } };
  // drawn, with a marker of its own at the top, so the test knows it is on the pane
  const show = async (text) => {
    const m = `shown-${++shows}`;
    write(path.join(dir, 'screen'), `${m}\n${text}`);
    await until(() => (tm(T, ['capture-pane', '-p', '-t', pane]).stdout ?? '').includes(m), `${m} on ${pane}`);
  };
  const onEnter = (text) => write(path.join(dir, 'next'), text);
  // nothing more arrives for ms
  const quiet = async (ms = 400) => { let b = bytes(); for (let since = Date.now(); Date.now() - since < ms; await pause(50)) if (bytes() !== b) { b = bytes(); since = Date.now(); } return b; };
  const heldDir = path.join(runDirOf(T), 'held', encodeURIComponent(key));
  const held = () => { try { return fs.readdirSync(heldDir).filter((n) => n.endsWith('.json')).sort(); } catch { return []; } };
  const clearHeld = () => fs.rmSync(heldDir, { recursive: true, force: true });
  // a held line as typeInto writes one, ago ms old
  let n = 0;
  const holdByHand = (line, ago = 0) => write(path.join(heldDir, `${String(Date.now() - ago).padStart(15, '0')}-${String(process.pid).padStart(8, '0')}-${String(++n).padStart(5, '0')}.json`), JSON.stringify({ line, target: pane, at: new Date(Date.now() - ago).toISOString() }));
  return { pane, dir, key, bytes, show, onEnter, quiet, held, heldDir, clearHeld, holdByHand };
}

export const send = (T, text) => T.run(['send', 'supervisor', text, '--owner']);

export const sendAsync = (T, text, extra = {}) => new Promise((resolve) => {
  const p = spawn(process.execPath, [path.join(T.root, 'docs/devteam/scripts/devteam.mjs'), 'send', 'supervisor', text, '--owner'], { cwd: T.root, env: { ...T.env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (status) => resolve({ status, out, err }));
});

export const lockFile = (T, pane) => path.join(runDirOf(T), `type-lock-${pane}`);

// a lock as a holder writes one: its pid, and the stamp as the file's mtime
export const holdLock = (T, pane, pid, ageMs = 0) => { const f = lockFile(T, pane); write(f, JSON.stringify({ pid, at: Date.now() - ageMs })); const t = new Date(Date.now() - ageMs); fs.utimesSync(f, t, t); return f; };

// what reached the pane, without the kit's [devteam … from …] heads on its messages
export const plain = (b) => b.replace(/\[devteam [^\]\n]*\] /g, '');

export const HELD_FLOOR = /recorded and held: [^\n]*the owner is typing a line/;
