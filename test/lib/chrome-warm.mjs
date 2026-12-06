// A Chrome warm-up for a test file that starts among a CI shard's first files (kit-226, after kit-347's in
// test/browser.test.mjs): on a freshly booted runner, the first Chrome starts, made while the shard's first
// files all start Chrome at once, take 13 to 25 s more than later ones (Chrome read off a cold disk). Run in
// before(), that time is the hook's, not the file's first test's.
// warmChrome launches Chrome over a DevTools pipe (a throwaway profile and HOME, about:blank) again and
// again until one answers Browser.getVersion within WARM_FAST_MS, for at most budgetMs in all. It never
// throws (a Chrome that can't start is the tests' to report) and leaves nothing running or on disk. It
// returns each launch's ms, a '!' after one that didn't answer.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromePath } from './chrome.mjs';

const WARM_FAST_MS = 5000;
export async function warmChrome({ budgetMs = 30000 } = {}) {
  const tries = [];
  if (!chromePath) return tries;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-chrome-warm-'));
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  try {
    for (const end = Date.now() + budgetMs; Date.now() < end;) {
      const profile = fs.mkdtempSync(path.join(dir, 'profile-'));
      const t0 = Date.now();
      let c;
      // spawn throws some errors (ENOTDIR, say) rather than emitting them: a launch that didn't start
      try { c = spawn(chromePath, ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--no-sandbox', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update', '--disable-background-networking', '--disable-sync', '--proxy-server=127.0.0.1:9', 'about:blank'], { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: { ...process.env, HOME: home } }); } catch { tries.push(`${Date.now() - t0}!`); break; }
      let gone = false;
      const how = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve('late'), Math.max(0, end - Date.now()));
        const done = (v) => { clearTimeout(timer); resolve(v); };
        c.once('error', () => { gone = true; done('gone'); });
        c.once('exit', () => { gone = true; done('gone'); });
        if (!c.pid) return;
        for (const p of [c.stdio[3], c.stdio[4]]) p.on('error', () => {});
        c.stdio[4].on('data', (d) => { if (d.includes(0)) done('answered'); });
        c.stdio[3].write(`${JSON.stringify({ id: 1, method: 'Browser.getVersion' })}\0`);
      });
      const ms = Date.now() - t0;
      tries.push(how === 'answered' ? ms : `${ms}!`);
      if (c.pid) { try { process.kill(-c.pid, 'SIGKILL'); } catch {} }
      // its exit, for at most 5 s: a process in disk wait dies only once its read returns
      if (c.pid && !gone) await new Promise((r) => { if (c.exitCode !== null || c.signalCode !== null) return r(); const t = setTimeout(r, 5000); c.once('exit', () => { clearTimeout(t); r(); }); });
      for (const p of [c.stdio?.[3], c.stdio?.[4]]) p?.destroy(); // no stdio when spawn failed (EMFILE)
      if (how === 'gone' || (how === 'answered' && ms < WARM_FAST_MS)) break;
    }
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
  }
  return tries;
}
