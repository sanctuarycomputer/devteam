// The helpers test/canvas-saving.test.mjs and test/canvas-saving.pauses.test.mjs share (kit-657): a real dashboard,
// a real chore worktree and a bare remote per project, the pages that join it, and waits for a condition with a
// deadline. One shared project and dashboard per test file (board), stopped when the file is done.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { dashboardOnFreePort, fleetFixture, PORTS } from './kit.mjs';
import { openCanvas } from './canvas-fake.mjs';
import { cliRead } from './cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const ART = 'docs/devteam/project/artifacts';
export const WAIT = 60000;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what, ms = WAIT) {
  for (const end = Date.now() + ms; ;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) assert.fail(`${what}: not within ${ms} ms`);
    await sleep(20);
  }
}
export const client = () => crypto.randomBytes(8).toString('hex');
export const person = (id, name, level) => ({ 'x-devteam-person': `${id};name=${encodeURIComponent(name)}`, ...(level ? { 'x-devteam-level': level } : {}) });

let hubs = 60;
export function project(name, env = {}) {
  const F = fleetFixture(name);
  const hub = PORTS + hubs++;
  const wt = (slug) => path.join(F.old, '.worktrees', `chore-canvas-${slug}`);
  const dir = (slug) => path.join(wt(slug), ART, slug);
  const run = (slug) => path.join(F.old, 'docs/devteam/run/canvas', slug);
  // the kit's command, without stopping this process's sockets meanwhile
  const cli = (args, extra = {}) => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: F.old, env: F.env({ ...SUP, ...extra }), stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '', out = '';
    p.stdout.on('data', (d) => { out += d; text += d; });
    p.stderr.on('data', (d) => { text += d; });
    p.on('close', (status) => resolve({ status, out, text }));
  });
  const ok = async (args) => { const r = await cli(args); assert.equal(r.status, 0, `${args.join(' ')}\n${r.text}`); return r; };
  const made = new Map();
  const make = (slug) => { if (!made.has(slug)) made.set(slug, ok(['canvas', 'new', slug, '--title', slug, '--summary', 'A canvas'])); return made.get(slug); };
  // a save's child is done with the worktree: its index holds the commit's files, no lock is left, and the page it
  // makes again is on disk as committed. The child writes the page after the index (kit-1449: a checkout in
  // between found index.html changed and refused); compared by content, as no git here refreshes the index
  const page = (slug) => path.join(ART, slug, 'index.html');
  const settled = (slug) => until(() => !fs.existsSync(path.join(F.old, '.git/worktrees', `chore-canvas-${slug}`, 'index.lock')) && F.g(['diff-index', '--cached', '--name-only', 'HEAD'], wt(slug)) === '' && F.g(['hash-object', '--no-filters', page(slug)], wt(slug)) === F.g(['rev-parse', `HEAD:${page(slug)}`], wt(slug)), `${slug}: the index and the page follow the commit`);
  // pings an hour apart: the pages here never answer one, and three unanswered close a page 1001 (final-1 F2)
  const start = async (extra = {}) => { const { dash, port } = await dashboardOnFreePort(F.old, F.env({ DEVTEAM_HUB_PORT: String(hub), DEVTEAM_PRESENCE_PING_MS: '3600000', ...env, ...extra })); return { dash, port, url: `http://127.0.0.1:${port}` }; };
  const text = (slug) => { try { return cliRead(fs.readFileSync, fs, path.join(dir(slug), 'canvas.json'), 'utf8'); } catch { return ''; } };
  const tip = (slug) => F.g(['rev-parse', `refs/heads/chore-canvas-${slug}`], F.old);
  const orgTip = (slug) => F.g(['rev-parse', `refs/heads/chore-canvas-${slug}`], F.org);
  const body = (sha, cwd = F.old) => F.g(['log', '-1', '--format=%B', sha], cwd);
  const token = () => { try { return cliRead(fs.readFileSync, fs, path.join(F.old, 'docs/devteam/run/canvas-token'), 'utf8').trim(); } catch { return ''; } };
  return { F, hub, g: F.g, wt, dir, run, cli, ok, make, settled, start, text, tip, orgTip, body, token };
}
// one project and dashboard for the checks that can share it: a commit 1.5 s after the last edit
let shared = null;
export const board = (name = 'canvas-saving') => (shared ??= (async () => { const P = project(name, { DEVTEAM_CANVAS_COMMIT_MS: '1500' }); try { return { ...P, ...await P.start() }; } catch (e) { P.F.done(); throw e; } })());
after(async () => { const B = await shared?.catch(() => null); if (B) { await B.dash.stop(); B.F.done(); } });

const clients = new Set();
export async function join(url, slug, headers = {}) {
  const c = await openCanvas(url, { slug, headers });
  clients.add(c);
  assert.equal(c.status, 101, `${slug}: upgraded`);
  assert.ok(c.you, `${slug}: welcomed`);
  return c;
}
export const closeAll = async () => { const all = [...clients]; clients.clear(); for (const c of all) c.destroy(); await Promise.all(all.map((c) => c.closed)); };
// a page's edit: its first page renamed; resolves with the ops that acks it
export async function draw(c, page, value) {
  const as = client();
  c.send({ t: 'edit', client: as, seq: 1, ops: [{ op: 'set', id: page, prop: 'name', value }] });
  const m = await c.next((x) => (x.ack ?? x).client === as, WAIT).catch(() => assert.fail(`${value}: the page got no answer`));
  assert.equal(m.t, 'ops', `${value}: applied`);
  return m;
}
export const heard = (c, t, more = () => true) => c.next((m) => m.t === t && more(m), WAIT).catch(() => assert.fail(`no ${t} in ${WAIT} ms`));
export const check = (name, fn) => test(`canvas saving: ${name}`, { timeout: 240000 }, async () => { try { await fn(); } finally { await closeAll(); } });
