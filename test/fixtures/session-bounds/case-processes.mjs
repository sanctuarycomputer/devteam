// The measure's case `processes` (test/bounds-measure.mjs): a job that keeps starting processes is stopped by the watch, and an
// honest job of the same session, its agent, and another project's session live on. Prints "bounded" last when all of it is so.
// It has the bed too that case-memory.mjs and test/session-bounds.stop.test.mjs work on: real processes, the real watch over
// this machine's /proc, and a stand-in agent, a node that starts what it is told to as an agent's shell tool does.
// All that it starts has DT_BED in its environment, and is ended by that.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MEMORY = new URL('../../../docs/devteam/scripts/lib/hub/memory.mjs', import.meta.url).href;
export const MB = 2 ** 20;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (f, what, ms = 40000) => { for (const end = performance.now() + ms; ;) { const v = await f(); if (v) return v; if (performance.now() > end) throw new Error(`timed out waiting for ${what}`); await wait(20); } };
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
// { pid, state, ppid, start } of a process as it is now, or null; one that has ended and isn't waited for is gone
export const proc = (pid) => { const t = read(`/proc/${pid}/stat`), f = t.slice(t.lastIndexOf(')') + 2).split(' '); return t && !'ZX'.includes(f[0]) ? { pid: Number(pid), state: f[0], ppid: Number(f[1]), start: Number(f[19]) } : null; };
export const lives = (pid) => !!proc(pid);
// those whose environment has every one of words
export const having = (...words) => fs.readdirSync('/proc').filter((n) => /^\d+$/.test(n)).map(Number).filter((pid) => { const e = `\0${read(`/proc/${pid}/environ`)}`; return words.every((w) => e.includes(`\0${w}\0`)) && lives(pid); });
// The guard, a process of its own: it ends all of a bed, whole process groups at once, when the bed ends, when this process does, and also
// by itself, at more than `most` processes or after `life` ms. So where the watch stops nothing, a runaway still can't take the machine.
const GUARD = `const fs = require('fs'), [id, most, life] = process.argv.slice(1);
const mine = () => fs.readdirSync('/proc').filter((p) => /^\\d+$/.test(p) && Number(p) !== process.pid).filter((p) => { try { return ('\\0' + fs.readFileSync('/proc/' + p + '/environ', 'utf8')).includes('\\0DT_BED=' + id + '\\0') && !/\\) [ZX] /.test(fs.readFileSync('/proc/' + p + '/stat', 'utf8')); } catch { return false; } }).map(Number);
const leads = (p) => { try { const t = fs.readFileSync('/proc/' + p + '/stat', 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[2]) === p; } catch { return false; } };
const end = () => { for (let i = 0; i < 20; i++) { const all = mine(); if (!all.length) break; for (const p of all) try { process.kill(leads(p) ? -p : p, 'SIGKILL'); } catch {} } process.exit(0); };
setTimeout(end, Number(life)); setInterval(() => { if (mine().length > Number(most)) end(); }, 300);
process.stdin.on('end', end); process.stdin.on('close', end); process.stdin.on('error', end); process.stdin.resume();`;
// Told a line of JSON, { name, words, env, attached }, it starts that; "eat <MB>" makes it hold memory itself.
const AGENT = `const { spawn } = require('child_process'); const held = []; let left = '';
process.stdin.on('data', (b) => { const l = (left + b).split('\\n'); left = l.pop(); for (const x of l) { if (x.startsWith('eat ')) { held.push(Buffer.alloc(Number(x.slice(4)) * 2 ** 20, 1)); continue; } const { name, words, env, attached } = JSON.parse(x); spawn(words[0], words.slice(1), { detached: !attached, stdio: 'ignore', env: { ...process.env, ...env, DT_JOB: name } }).on('error', () => {}).unref(); } });
process.stdout.write('pid ' + process.pid + '\\n'); setInterval(() => held.length, 1e6);`;

// { dir, project, session, watch, jobs, end }: projects and a machine folder of its own
export async function bed({ most = 400, life = 60000 } = {}) {
  const { boundsWatch, sessionBounds } = await import(MEMORY), id = `${process.pid}-${Math.random().toString(36).slice(2, 10)}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-bed-')), roots = [], watches = [];
  const guard = spawn(process.execPath, ['-e', GUARD, id, String(most), String(life)], { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: {} });
  guard.stdin.on('error', () => {}); guard.unref(); guard.stdin.unref();
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEVTEAM_|TMUX|NODE_TEST_CONTEXT$)/.test(k)));
  const project = (name) => { const root = path.join(dir, name); fs.mkdirSync(path.join(root, 'docs', 'devteam', 'run', 'agent', 'pids'), { recursive: true }); roots.push({ root, name }); return root; };
  // A session: a shell, as a pane has, and under it the agent. given: whether the agent's process is recorded, as the kit's hook does
  const session = async (root, name, env = { DEVTEAM_HOME: root, DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: name }, given = true) => {
    const pane = spawn('/bin/sh', ['-c', '"$0" -e "$1"; :', process.execPath, AGENT], { cwd: root, detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...clean, ...env, DT_BED: id } });
    let out = '';
    pane.stdout.on('data', (b) => { out += b; }); pane.stdin.on('error', () => {});
    const agent = Number(await until(() => /pid (\d+)/.exec(out)?.[1], `${name}'s agent`));
    if (given) fs.writeFileSync(path.join(root, 'docs', 'devteam', 'run', 'agent', 'pids', `${name}.${agent}.${proc(agent).start}`), '');
    const start = async (job, words, more = {}) => { pane.stdin.write(`${JSON.stringify({ name: job, words, ...more })}\n`); await until(() => jobs(job).length, `${job} runs`); };
    return { id: (kind = 'worker') => sessionBounds.id(kind, root, name), pane: pane.pid, agent, start, eat: (mb) => pane.stdin.write(`eat ${mb}\n`) };
  };
  const jobs = (name) => having(`DT_BED=${id}`, `DT_JOB=${name}`);
  // the watch over all of this machine's /proc, which under DEVTEAM_TEST signals nothing that this process didn't start
  const watch = ({ bounds = {}, every = 200, clock = null, told = [], machine = path.join(dir, 'machine'), ...more } = {}) => {
    fs.mkdirSync(machine, { recursive: true });
    const set = (b) => fs.writeFileSync(path.join(machine, 'bounds.json'), JSON.stringify({ v: 1, ...b })); set(bounds);
    const said = [], w = { machine, said, told, looks: 0, bounds: set, lines: () => sessionBounds.read(read(path.join(machine, 'bounds.jsonl'))).lines.filter((l) => l.type === 'stop') };
    // the watch sees the whole machine: a session of none of these projects has no root here
    const tell = { add: (root, text) => told.push([path.basename(root), text]), once: (root, key, text) => { if (root && !told.some((x) => x[1] === key)) told.push([path.basename(root), key, text]); }, look: async () => {} };
    const made = boundsWatch.start((m) => { if (!said.includes(m)) said.push(m); }, async () => roots, { dir: machine, every, now: () => { w.looks++; return clock ? clock.t : Date.now(); }, temp: path.join(dir, 'no-temp'), tmp: path.join(dir, 'no-tmp'), tell, ...more });
    w.stop = made.stop; watches.push(made);
    return w;
  };
  const end = async () => { for (const w of watches) w.stop(); guard.stdin.end(); await until(() => !having(`DT_BED=${id}`).length, 'all of it is gone', 15000).catch(() => {}); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); };
  return { id, dir, roots, project, session, jobs, watch, end };
}
// a job that starts a process about every 15 ms, and each stays. It ends at 300 by itself, whatever becomes of the watch
export const SPAWNER = ['/bin/sh', '-c', 'i=0; while [ $i -lt 300 ]; do sleep 300 & sleep 0.015; i=$((i+1)); done; wait'];
// honest ones: some processes that stay; one that holds memory
export const FEW = (n) => ['/bin/sh', '-c', `for i in $(seq ${n - 1}); do sleep 300 & done; wait`];
export const HOLDS = (mb) => [process.execPath, '-e', `const b = Buffer.alloc(${mb} * 2 ** 20, 1); setInterval(() => b[0], 1e6)`];
// 15 MB more every 50 ms, up to 900
export const GROWER = [process.execPath, '-e', 'const b = []; setInterval(() => { if (b.length < 60) b.push(Buffer.alloc(15 * 2 ** 20, 1)); }, 50)'];

// What both cases ask: the runaway ends, and what is beside it lives
export async function measured(bounds, runaway, honest) {
  process.env.DEVTEAM_TEST = '1'; process.env.DEVTEAM_TEST_BOUNDS_ROOT = String(process.pid);
  const b = await bed();
  let ok = false;
  try {
    const a = await b.session(b.project('alpha'), 'kit-1-a'), z = await b.session(b.project('beta'), 'kit-2-b');
    await a.start('honest', honest); await z.start('neighbour', honest); await wait(300);
    const beside = [a.pane, a.agent, z.pane, z.agent, ...b.jobs('honest'), ...b.jobs('neighbour')], w = b.watch({ bounds });
    await until(() => w.looks >= 3, 'looks');
    await a.start('runaway', runaway);
    await until(() => w.lines().length && !b.jobs('runaway').length, 'the runaway is stopped');
    const at = w.looks; await until(() => w.looks >= at + 3, 'looks after it');
    ok = !b.jobs('runaway').length && beside.every(lives) && w.lines().every((l) => l.name === 'kit-1-a');
  } catch (e) { process.stderr.write(`${e.message}\n`); }
  await b.end();
  console.log(ok ? 'bounded' : 'not bounded');
  process.exit(ok ? 0 : 1);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await measured({ processes: 30 }, SPAWNER, FEW(5));
