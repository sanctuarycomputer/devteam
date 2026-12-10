// kit-1211: dashboard-data-at-once's pure helpers (they read no file-level state), shared by its four files
import assert from 'node:assert/strict';

// each dashboard-data child records its start and end, and sleeps for what the sleep file says
export const PROBE = `import fs from 'node:fs';
if (process.argv.slice(2).includes('dashboard-data') && process.env.ZA_BUILDS) {
  let ms = 0;
  try { ms = Number(fs.readFileSync(process.env.ZA_SLEEP, 'utf8')) || 0; } catch {}
  fs.appendFileSync(process.env.ZA_BUILDS, 'start ' + process.pid + ' ' + Date.now() + '\\n');
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  process.on('exit', () => fs.appendFileSync(process.env.ZA_BUILDS, 'end ' + process.pid + ' ' + Date.now() + '\\n'));
  // a build that fails, while the fail file says so
  if (fs.existsSync(process.env.ZA_FAIL)) process.exit(3);
}
`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = 60000) {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(20);
  }
}

export async function data(url) {
  const t = Date.now();
  const r = await fetch(`${url}/api/data`);
  const body = await r.text();
  return { status: r.status, body, stale: r.headers.get('x-devteam-stale'), page: r.headers.get('x-devteam-page'), took: Date.now() - t, at: Date.now() };
}
export const generated = (r) => JSON.parse(r.body).generated_at;
// whether a read has build b's data or a later build's: generated_at is stamped in the build's child,
// after its start line, so only b or a build after it says a time at or past b's start
export const from = (r, b) => Date.parse(generated(r)) >= b.start;
// whether a build's process still runs: one its limit stops is SIGKILLed and never says it ended
export const alive = (pid) => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; } };
// the kept copy's header: `<kit print> <asOf, its build's start> <took>`, then the body
export const keptHead = (t) => { const [kit, asOf, took] = t.slice(0, t.indexOf('\n')).split(' '); return { kit, asOf: Number(asOf), took: Number(took) }; };
