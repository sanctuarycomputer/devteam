import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fleetFixture, dashboardOnFreePort, PORTS, write } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

// The helpers test/presence-changed.test.mjs and its split files share, moved verbatim from test/presence-changed.test.mjs
// (kit-1205).

export const PROBE = `import fs from 'node:fs';
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { performance } from 'node:perf_hooks';
const argv = process.argv.slice(2);
if (argv.includes('dashboard-data') && process.env.ZQ_BUILDS) {
  // the sleep read before start is written: a test that changes it once it sees start changes the next build's
  let ms = 0;
  try { ms = Number(fs.readFileSync(process.env.ZQ_SLEEP, 'utf8')) || 0; } catch {}
  fs.appendFileSync(process.env.ZQ_BUILDS, 'start ' + Math.round(performance.timeOrigin) + '\\n');
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  process.on('exit', () => fs.appendFileSync(process.env.ZQ_BUILDS, 'end ' + Date.now() + '\\n'));
} else if (argv.includes('dashboard') && process.env.ZQ_WATCH) {
  // a changed frame as the dashboard writes it to a connection: the time it was written, and the port the
  // connection comes from (one line per connection), so the gaps are the dashboard's, not when a client read it
  const CHANGED = Buffer.from('{"t":"changed"}');
  const write = net.Socket.prototype.write;
  net.Socket.prototype.write = function (chunk, ...rest) {
    if (Buffer.isBuffer(chunk) && chunk.includes(CHANGED)) fs.appendFileSync(process.env.ZQ_SENT, Date.now() + ' ' + this.remotePort + '\\n');
    return write.call(this, chunk, ...rest);
  };
  const real = fs.watch;
  fs.watch = function (p, ...rest) {
    if (process.env.ZQ_STUB === '1') {
      fs.appendFileSync(process.env.ZQ_WATCH, 'stub ' + p + '\\n');
      const w = new EventEmitter();
      w.close = () => {};
      w.ref = () => w;
      w.unref = () => w;
      return w;
    }
    const w = real.call(this, p, ...rest);
    fs.appendFileSync(process.env.ZQ_WATCH, 'watch ' + p + '\\n');
    return w;
  };
}
`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(fn, what, ms = 30000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`timed out after ${ms} ms: ${what}`);
    await sleep(10);
  }
}

export const fixtures = {};

export function dash(which) {
  fixtures[which] ??= (async () => {
    const F = fleetFixture(`presence-${which}`);
    const files = { probe: path.join(F.base, 'probe.mjs'), builds: path.join(F.base, 'builds.txt'), sleep: path.join(F.base, 'sleep.txt'), watch: path.join(F.base, 'watch.txt'), sent: path.join(F.base, 'sent.txt') };
    write(files.probe, PROBE);
    for (const f of [files.builds, files.sleep, files.watch, files.sent]) write(f, '');
    const off = which === 'w' ? 0 : 30;
    const env = F.env({
      DEVTEAM_HUB_PORT: String(PORTS + off), DEVTEAM_PORT_BASE: String(PORTS + off + 1),
      CLAUDE_CONFIG_DIR: path.join(F.base, 'claude'), CODEX_HOME: path.join(F.base, 'codex'),
      // every GET waits for its own build, never the last good data
      DEVTEAM_DATA_WAIT_MS: '600000',
      // a build served again for 3 s after it ends (the kit's 20 s, kit-595, set back for tests): these
      // checks are of kit-633's 3 s start gap and freshness, timed to it
      DEVTEAM_DATA_REUSE_MS: '3000',
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import ${pathToFileURL(files.probe).href}`].filter(Boolean).join(' '),
      ZQ_BUILDS: files.builds, ZQ_SLEEP: files.sleep, ZQ_WATCH: files.watch, ZQ_SENT: files.sent, ZQ_STUB: which === 's' ? '1' : '0',
    });
    for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_RUN', 'DEVTEAM_SUPERVISOR', 'DEVTEAM_HOME', 'DEVTEAM_PROJECT', 'TMUX', 'TMUX_PANE']) delete env[k];
    const { dash: d, port } = await dashboardOnFreePort(F.old, env);
    const runDir = path.join(F.old, 'docs/devteam/run');
    return { F, d, port, url: `http://127.0.0.1:${port}`, runDir, logDir: path.join(runDir, 'log'), files };
  })();
  return fixtures[which];
}

export let lastMs = 0;

export function append(X) {
  const ms = Math.max(Date.now(), lastMs + 1);
  lastMs = ms;
  const at = new Date(ms).toISOString();
  const stamp = `${at.slice(0, 10).replaceAll('-', '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;
  fs.mkdirSync(X.logDir, { recursive: true });
  fs.appendFileSync(path.join(X.logDir, `zq8-w-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `h-${stamp}-zq8-w`, type: 'phase', op: 'new', at, by: 'zq8-w', to: 'done' })}\n`);
  return Date.now();
}

export function sig(X) {
  let names = [];
  try { names = fs.readdirSync(X.logDir).filter((f) => f.endsWith('.jsonl')).sort(); } catch {}
  return names.map((f) => { try { return `${f}:${fs.statSync(path.join(X.logDir, f)).size}`; } catch { return `${f}:-`; } }).join('|');
}

export function builds(X) {
  const lines = cliRead(fs.readFileSync, fs, X.files.builds, 'utf8').split('\n').filter(Boolean);
  const starts = lines.filter((l) => l.startsWith('start ')).map((l) => Number(l.slice(6)));
  const ends = lines.filter((l) => l.startsWith('end ')).map((l) => Number(l.slice(4)));
  return starts.map((start, i) => ({ start, end: ends[i] ?? null }));
}

export const setSleep = (X, ms) => fs.writeFileSync(X.files.sleep, String(ms));

export const clients = new Set();

export async function closeEvery() {
  const all = [...clients];
  clients.clear();
  await Promise.all(all.map(async (c) => { c.close(1000); await Promise.race([c.closed, sleep(5000)]); c.destroy(); }));
}

// A GET of /api/data: its status, body, the headers the page reads, and when its answer had arrived.
export async function data(X) {
  const r = await fetch(`${X.url}/api/data`);
  const body = await r.text();
  return { status: r.status, body, page: r.headers.get('x-devteam-page'), stale: r.headers.get('x-devteam-stale'), at: Date.now() };
}

export const good = (r, what) => { assert.equal(r.status, 200, `${what}: 200`); assert.equal(r.stale, null, `${what}: its own build, not the last good data`); assert.ok(r.page, `${what}: says its page version`); };

// waits until the last build ended at least `ms` ago (so it is no longer young)
export async function aged(X, ms = 3500) {
  if (!builds(X).length) return;
  await until(() => builds(X).at(-1).end !== null, 'the last build to end', 60000);
  const end = builds(X).at(-1).end;
  await sleep(Math.max(0, end + ms - Date.now()));
}
