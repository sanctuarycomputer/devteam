// kit-1209 (d-20261212-220026044): stack.mjs's cli() as a child that runs beside others, so the annotations world
// builds its four notes at once, and the planner's two marks (one worktree, in turn) beside the supervisor's (the main
// checkout). The same roles, working directories and environment, DEVTEAM_CHROME_NO_SANDBOX=1 included, and cli.mjs's
// machineless reading of the box. Log writes stay ordered by the kit's own log lock. A child is killed after 120 s.
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PLAN } from '../fixtures/artifact-annotations-e2e/stack.mjs';

export function cliLater(F, who, args, extra = {}) {
  const at = {
    owner: [F.old, {}],
    supervisor: [F.old, { DEVTEAM_ROLE: 'supervisor' }],
    planner: [path.join(F.old, '.worktrees', PLAN), { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'pricing' }],
  }[who];
  assert.ok(at, `cliLater: no such role ${who}`);
  const [cwd, role] = at;
  const nowhere = path.join(F.base, 'dt-no-such-machine');
  const env = { DEVTEAM_CGROUP: nowhere, DEVTEAM_MEMINFO: nowhere, ...F.env({ ...role, DEVTEAM_CHROME_NO_SANDBOX: '1', ...extra }) };
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [path.join(cwd, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, killSignal: 'SIGKILL' });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('error', (e) => resolve({ status: null, out: '', err: String(e) }));
    c.on('close', (status, signal) => resolve({ status, out: out.trim(), err: `${err}${signal ? `\nkilled: ${signal}` : ''}`.trim() }));
  });
}
export async function okLater(F, who, args, extra) {
  const r = await cliLater(F, who, args, extra);
  assert.equal(r.status, 0, `${who}: ${args.join(' ')}: ${r.err || r.out}`);
  return r.out;
}
