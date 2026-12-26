// Each test process owns a block of 100 ports between 20000 and 32699 (below 32768, where Linux
// starts handing out ephemeral ports; macOS starts at 49152). A block is claimed with a lock file in
// the shared temp dir (DEVTEAM_TEST_SHARED_TMP, else the temp dir), so the suite's files running
// side by side, and another checkout's suite, never share one. The lock goes when the process
// exits; one left by a process that died is cleared once it is an hour old.
//
// Inside a block, a test names a hub port and an instance base. Only a dashboard that picks its own
// port, or a hub asked for its list (/instances.json), scans base..base+24, so such a base must be
// +75 or lower to stay in the block. A test that pins its dashboard with --port, and never asks the
// hub's list, scans nothing: only its hub port is bound, and that must be in the block.
// Each file claims its own block, and tests in one file run one at a time, so their offsets may
// overlap, but a port one test binds is one no test before it in that file can still be holding.
// Offsets live in a "// Ports:" line at the top of each dashboard.*.test.mjs file; two more are kept here by glob,
// true for any split of those files:
// - +10/11 next-step's dashboard (next-step*.test.mjs; pinned)
// - +70/71..95 accounts (accounts*.test.mjs)
// The gateway tests' hub and instance block are +50 to +75 of the block (lib/kit-1211-gateway.mjs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cliRead } from './cli-source.mjs';

// test/run.mjs runs each file with a TMPDIR of its own and names the real temp dir in
// DEVTEAM_TEST_SHARED_TMP: the locks must be where every file sees them.
export const LOCK_DIR = path.join(process.env.DEVTEAM_TEST_SHARED_TMP || os.tmpdir(), 'devteam-kit-ports');
const dir = LOCK_DIR;
const BLOCKS = 127;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function claim() {
  fs.mkdirSync(dir, { recursive: true });
  for (let k = 0; k < BLOCKS; k++) {
    const block = (process.pid + k) % BLOCKS;
    const f = path.join(dir, `${block}.lock`);
    try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return { block, f }; } catch {}
    try {
      const owner = Number(cliRead(fs.readFileSync, fs, f, 'utf8'));
      if (!alive(owner) && Date.now() - fs.statSync(f).mtimeMs > 3600000) fs.rmSync(f);
    } catch {}
  }
  throw new Error(`no free block of ports: ${dir} holds a lock for every one`);
}
const { block, f } = claim();
process.on('exit', () => { try { if (cliRead(fs.readFileSync, fs, f, 'utf8') === String(process.pid)) fs.rmSync(f); } catch {} });
export const PORTS = 20000 + block * 100;
