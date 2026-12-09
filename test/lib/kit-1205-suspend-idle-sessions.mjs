import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { json, write } from './kit.mjs';
import { sleepMs, UNDER } from './recovery-fixture.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/suspend-idle-sessions.test.mjs and its split files share, moved verbatim from test/suspend-idle-sessions.test.mjs
// (kit-1205).

export const RULE = '─'.repeat(60);

export const FOOT = '  ⏵⏵ bypass permissions on (shift+tab to cycle)';

// an agent idle at an empty input box, as Claude Code draws it
export const IDLE = ['● Sent the review request; waiting for the word.', '', RULE, '❯ ', RULE, FOOT];

export const BUSY = ['✶ Sprouting… (1m 29s · thinking)', '', RULE, '❯ ', RULE, `${FOOT} · esc to interrupt`];

// what a resumed session runs here: it draws an idle input box, says where it started and keeps its keys
export const AUX = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-suspend-'));
process.on('exit', () => fs.rmSync(AUX, { recursive: true, force: true }));

export const WAKE = path.join(AUX, 'wake.cjs');
write(WAKE, `const fs=require('fs');const path=require('path');const n=path.basename(process.cwd());console.log(${JSON.stringify(IDLE)}.join('\\n'));fs.appendFileSync(${JSON.stringify(path.join(AUX, 'woken.log'))},n+'\\n');process.stdin.setRawMode(true);process.stdin.on('data',(d)=>fs.appendFileSync(path.join(${JSON.stringify(AUX)},n+'.keys'),d));setInterval(()=>{},1000);`);

export const keysOf = (name) => { try { return cliRead(fs.readFileSync, fs, path.join(AUX, `${name}.keys`), 'utf8'); } catch { return ''; } };

export const acts = (F) => json(F.run(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'worker-slots');

export const suspended = (F) => acts(F).filter((a) => String(a.what).startsWith('suspended '));

export const setting = (F, v) => {
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"project":', `"suspend_idle_minutes": ${JSON.stringify(v)},\n  "project":`));
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm suspend'], { cwd: F.root });
};

// the tick with the idle time a test waits out, on a machine with room
export const IDLE_MS = 2000;

export const tick = (F, ms = IDLE_MS) => F.tick({ ...UNDER(F), DEVTEAM_SUSPEND_IDLE_MS: String(ms) });

// a worker that waits for the word, idle at its prompt
export const waiting = (F, id, shown = IDLE, opts) => { F.worker(id); F.logLine(id, { type: 'phase', from: 'starting', to: 'awaiting-word' }); return F.agent(id, shown, null, opts); };

// past the idle time: tmux keeps a window's last output to the second
export const idleOut = () => sleepMs(IDLE_MS + 1500);

// the held lines for a session's window, as files
export const heldFor = (F, name) => { const d = path.join(F.root, 'docs/devteam/run/held', encodeURIComponent(`${F.session}:${name}`)); try { return fs.readdirSync(d).filter((n) => n.endsWith('.json')).map((n) => path.join(d, n)); } catch { return []; } };

// a held line made older: its file's name begins with the time it was held
export const ageHeld = (F, name, ms) => { for (const f of heldFor(F, name)) fs.renameSync(f, path.join(path.dirname(f), `${String(Number(path.basename(f).slice(0, 15)) - ms).padStart(15, '0')}${path.basename(f).slice(15)}`)); };
