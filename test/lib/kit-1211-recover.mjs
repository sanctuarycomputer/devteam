// kit-1211: the helpers two or more of the recovery.recover files share.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { json, until } from './kit.mjs';
import { OFF, SID, SKIP, STUB_SHELL, SUP, supervisorPane } from './recovery-fixture.mjs';
import { cliRead } from './cli-source.mjs';

export const asOwner = { DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off', DEVTEAM_MACHINE_EPOCH: 'boot2' };
export const recover = (F, args = [], env = {}) => F.run(['recover', ...args], { ...asOwner, ...env });
export const upFile = (F) => path.join(F.root, 'docs/devteam/run/supervisor-up.json');
export const upRecord = (F) => json(cliRead(fs.readFileSync, fs, upFile(F), 'utf8'));
// the supervisor up and seen by a tick on the first boot; its pane left open for the caller
export const seenUp = async (F, { skip = false } = {}) => {
  const pane = supervisorPane(F, ['SUP-UP'], { prefix: 'DEVTEAM_ROLE=supervisor ', shell: true, args: skip ? SKIP : '' });
  await until(() => pane.shows().includes('SUP-UP'), 'the stand-in supervisor');
  F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
  return pane;
};
export const privateServer = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-recover-')); return { dir, env: { TMUX_TMPDIR: dir, SHELL: STUB_SHELL }, done: () => { spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } }); fs.rmSync(dir, { recursive: true, force: true }); } }; };
export const sessionTranscript = (F) => F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
