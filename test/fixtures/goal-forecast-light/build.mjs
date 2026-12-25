// A home with a big log for the goal forecast (kit-1364): 660 tickets over four features and chores,
// 1,040 approval acts and 6,000 filler acts, phase lines for every merged ticket and a fleet of 14 in
// flight, 320 squash merges on main, one goal with three milestones. Every time in it is fixed, and
// clock.mjs fixes the kit's Date.now, so the forecast it prints is the same on every run and every machine.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cliRead } from '../../lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const NOW = '2026-06-20T00:00:00.000Z';
export const GOAL = 'g-20260601-000000000-supervisor';
const T0 = Date.parse('2026-06-01T00:00:00.000Z');
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString();
const stamp = (ms) => iso(ms).replace(/[-:T.Z]/g, '').replace(/^(\d{8})(\d{9})$/, '$1-$2');
const FEATURES = ['fa', 'fb', 'fc', 'fd', 'chores'];
export const tid = (i) => `glf-${String(i).padStart(3, '0')}-t${i}`;
// the in-flight ticket whose phase lines are written out of time order (kit-1374)
export const OUT_OF_ORDER = 441;

// env: the environment every kit call in the fixture runs with (no DEVTEAM_* of the caller's, no
// tmux of the box's: a tmux on PATH that only notes it was asked); hubPort: a port nothing listens on
// (the caller's OS-chosen one), never the machine's hub.
export function buildForecastFixture({ base, kit, hubPort, tickets: N = 660 }) {
  const root = path.join(base, 'home');
  const marks = path.join(base, 'marks');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(root, { recursive: true });
  fs.mkdirSync(marks, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  // asked for a pane (deriveStatus's paneWaiting, stoppedLaunch): noted, and no tmux here
  fs.writeFileSync(path.join(bin, 'tmux'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${path.join(marks, 'tmux')}"\nexit 1\n`, { mode: 0o755 });
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: path.join(base, 'user'), CLAUDE_CONFIG_DIR: path.join(base, 'user', 'claude'), CODEX_HOME: path.join(base, 'user', 'codex'), LANG: 'C', TZ: 'UTC', DEVTEAM_HUB_PORT: String(hubPort ?? 0), DEVTEAM_MEMORY_RECORD: 'off',
    NODE_OPTIONS: `--import ${pathToFileURL(path.join(here, 'clock.mjs')).href}`, GLF_NOW: NOW };
  const g = (args, extra = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...extra });
  g(['init', '-q', '-b', 'main']);
  g(['config', 'user.email', 't@t']);
  g(['config', 'user.name', 't']);
  fs.cpSync(kit, path.join(root, 'docs', 'devteam'), { recursive: true, filter: (p) => !/[\\/](project|run)([\\/]|$)/.test(p.slice(kit.length)) });
  const kitCall = (args) => spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env, encoding: 'utf8', input: '', timeout: 120000, killSignal: 'SIGKILL' });
  const init = kitCall(['init', '--name', 'glf']);
  if (init.status !== 0) throw new Error(`init: ${init.stderr || init.stdout}`);
  // spend comes from a command (measuredSpend) that notes it ran and charges one review to a ticket
  const usage = path.join(base, 'usage.sh');
  const charge = JSON.stringify({ cwd: `ticket:${tid(445)}:build`, at: '2026-06-10T00:00:00.000Z', model: 'm', input_tokens: 1000, output_tokens: 200, usd: 0.5 });
  fs.writeFileSync(usage, `#!/bin/sh\ntouch '${path.join(marks, 'spend')}'\nprintf '%s\\n' '${charge}'\n`, { mode: 0o755 });
  // settings: no forge, no sessions, no agents' own logs
  const sf = path.join(root, 'docs/devteam/project/settings.md');
  const txt = cliRead(fs.readFileSync, fs, sf, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  const j = JSON.parse(m[1]);
  Object.assign(j, { forge: 'git', agent_command: 'true', resume_command: 'true', owner_sessions: false, usage_sources: [], usage_command: `sh '${usage}'` });
  fs.writeFileSync(sf, txt.replace(m[1], () => JSON.stringify(j, null, 2)));
  g(['add', '-A']);
  g(['commit', '-qm', 'init'], { env: { ...process.env, GIT_AUTHOR_DATE: iso(T0 - DAY), GIT_COMMITTER_DATE: iso(T0 - DAY) } });

  // the log
  const L = [];
  const by = new Map();
  const line = (writer, o) => { (by.get(writer) ?? by.set(writer, []).get(writer)).push(JSON.stringify({ v: 1, ...o, by: writer })); };
  line('supervisor', { id: GOAL, type: 'goal', op: 'new', at: iso(T0), status: 'draft', title: 'The forecast is light', outcome: 'goal show answers in seconds', measure: { description: 'seconds', target: 0, unit: 'gaps', direction: 'down', source: 'prod', check: 'echo 6' }, non_goals: ['none'], preconditions: ['first', 'second', 'third'], priority: 1, horizon: '2026-08-01' });
  line('supervisor', { id: GOAL, type: 'goal', op: 'set', at: iso(T0 + 1000), milestones: [
    { title: 'first', target: 4, preconditions: [1], tickets: 3, by: '2026-06-25' },
    { title: 'second', target: 2, preconditions: [2], tickets: 5, by: '2026-07-10' },
    { title: 'third', target: 0, preconditions: [3], tickets: 8 },
  ] });
  // its baseline: a goal-approval ask needs one
  line('supervisor', { id: `o-${stamp(T0 + 1500)}-supervisor`, type: 'observation', op: 'new', at: iso(T0 + 1500), source: 'prod', subject: GOAL, kind: 'reading', detail: 'reading 6 gaps from echo 6: 6', measure: { value: 6, unit: 'gaps' }, refs: [GOAL] });
  const pre = { fa: [`${GOAL}#1`], fb: [`${GOAL}#1`], fc: [`${GOAL}#2`] };
  FEATURES.filter((f) => f !== 'chores').forEach((f, k) => line('supervisor', { id: f, type: 'feature', op: 'new', at: iso(T0 + 2000 + k), title: `Feature ${f}`, goals: pre[f] ? [GOAL] : [], ...(pre[f] ? { preconditions: pre[f] } : {}), stories: [{ id: `${f.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] }));
  const commits = [];
  for (let i = 1; i <= N; i++) {
    const id = tid(i);
    const at = T0 + HOUR + i * 20 * MIN;
    const feature = FEATURES[i % FEATURES.length];
    line('supervisor', { id, type: 'ticket', op: 'new', at: iso(at), title: `ticket ${i}`, component: 'glf', kind: 'build', size: i % 3 === 0 ? 'M' : 'S', risk: 'normal', serves: feature === 'chores' ? [] : [`${feature.toUpperCase()}-S1`], feature, depends_on: i > 5 && i % 4 === 0 ? [tid(i - 3), ...(i % 8 === 0 ? [tid(i - 5)] : [])] : [], touches: [`src/t${i}.js`], done_when: ['its suite passes in CI'], notes: 'fixture' });
    line('supervisor', { id: `a-${stamp(at + 7)}-supervisor`, type: 'act', op: 'new', at: iso(at + 7), class: 'add-ticket', what: `added ${id}`, refs: [id], reversible: true });
    if (i % 101 === 0) line('supervisor', { id, type: 'ticket', op: 'set', at: iso(at + 9), superseded_by: tid(i - 1) });
    const merged = i <= 400 && i % 5 !== 1 ? at + 2 * DAY + (i % 7) * HOUR : null;
    if (i <= 520) {
      line('supervisor', { id: `a-${stamp(at + 2 * HOUR + 1)}-supervisor`, type: 'act', op: 'new', at: iso(at + 2 * HOUR + 1), class: 'approve-spec', what: 'spec ok', refs: [id], reversible: true, ...(i % 2 ? { selfcheck: { ok: true } } : {}) });
      line('supervisor', { id: `a-${stamp(at + 3 * HOUR + 2)}-supervisor`, type: 'act', op: 'new', at: iso(at + 3 * HOUR + 2), class: 'approve-plan', what: 'plan ok', refs: [id, ...(i % 2 ? [] : [tid(i + 1)])], reversible: true, ...(i % 2 ? { selfcheck: { ok: true } } : {}) });
    }
    // phase lines: every merged ticket, and a fleet of 14 in flight (441-450 building, 451-454 in spec, 455
    // stopped at starting); the other unmerged tickets have not started
    // (kit-1374) ticket OUT_OF_ORDER's build line is written before its spec line, an hour and a half
    // earlier: its phase is still the later line's (build), as a reader that sorts by at finds it
    if (merged || (i >= 441 && i <= 455)) {
      line(id, { id: `h-${stamp(at + HOUR)}-${id}`, type: 'phase', op: 'new', at: iso(at + HOUR), from: null, to: 'starting', note: 'started' });
      const spec = i !== 455 ? { id: `h-${stamp(at + 2.5 * HOUR)}-${id}`, type: 'phase', op: 'new', at: iso(at + 2.5 * HOUR), from: 'starting', to: 'spec' } : null;
      const build = i !== 455 && i <= 450 ? { id: `h-${stamp(at + 4 * HOUR)}-${id}`, type: 'phase', op: 'new', at: iso(at + 4 * HOUR), from: 'spec', to: 'build', usd: 1.5 } : null;
      for (const p of i === OUT_OF_ORDER ? [build, spec] : [spec, build]) if (p) line(id, p);
      if (merged) line(id, { id: `h-${stamp(merged + 10 * MIN)}-${id}`, type: 'phase', op: 'new', at: iso(merged + 10 * MIN), from: 'build', to: 'done' });
    }
    if (merged) commits.push({ id, at: merged });
  }
  // filler: the log's other acts, which a per-ticket scan of every act walks again for each ticket
  for (let k = 0; k < 6000; k++) { const at = T0 + 30 * 1000 + k * 113; line('supervisor', { id: `a-${stamp(at)}-supervisor`, type: 'act', op: 'new', at: iso(at), class: 'note', what: `tick ${k}`, refs: [], reversible: true }); }
  const logDir = path.join(root, 'docs/devteam/run/log');
  fs.mkdirSync(logDir, { recursive: true });
  for (const [w, ls] of by) fs.writeFileSync(path.join(logDir, w === 'supervisor' ? 'supervisor-2026-06.jsonl' : `${w}.jsonl`), `${ls.join('\n')}\n`);

  // the merges: squash commits on main, "<id>: title", at their merge times (one fast-import)
  commits.sort((a, b) => a.at - b.at);
  const parent = g(['rev-parse', 'HEAD']).trim();
  let fi = '';
  commits.forEach((c, k) => {
    const msg = `${c.id}: ticket\n`;
    const secs = Math.floor(c.at / 1000);
    fi += `commit refs/heads/main\nmark :${k + 1}\nauthor t <t@t> ${secs} +0000\ncommitter t <t@t> ${secs} +0000\ndata ${Buffer.byteLength(msg)}\n${msg}${k === 0 ? `from ${parent}\n` : ''}\n`;
  });
  g(['fast-import', '--quiet', '--force'], { input: fi });
  g(['reset', '-q', '--hard', 'main']);
  const questions = () => fs.readdirSync(logDir).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n')).filter((l) => l.includes('"type":"question"')).map((l) => JSON.parse(l));
  return { root, marks, env, questions, kit: (args, extra = {}) => spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), ...args], { cwd: root, env: { ...env, ...extra }, encoding: 'utf8', input: '', timeout: 120000, killSignal: 'SIGKILL' }) };
}
