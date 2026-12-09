// kit-1202: what retro-auto-draft's test files share; each importer is its own process and gets its own copy.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { line, monoFixture, until } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const T_OUT = 120000;
const DAY = 864e5;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

function setup(name) {
  const F = monoFixture(`rad-${name}`);
  const { old, g } = F;
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (role = SUP) => { const e = { ...F.env(role) }; delete e.DEVTEAM_TICKET; delete e.DEVTEAM_SUPERVISOR; if (!role.DEVTEAM_ROLE) delete e.DEVTEAM_ROLE; return e; };
  const dt = (args, role = SUP) => { const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(role), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }; };
  const logDir = path.join(old, 'docs/devteam/run/log');
  // the last retro, closed by the supervisor agoMs ago: 8 days makes one due by the 7-day rule
  const lastRetro = (agoMs) => {
    const d = new Date(Date.now() - agoMs);
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', id: `o-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a week' }));
  };
  const date = new Date().toISOString().slice(0, 10);
  const branch = `chore-retro-${date}`;
  const wt = path.join(old, '.worktrees', branch);
  const originRefs = () => g(['ls-remote', '--heads', F.org], old).split('\n').filter(Boolean).map((l) => l.split('\t')[1]).sort();
  const originTip = (ref) => g(['rev-parse', ref], F.org);
  const acts = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'chore-start');
  // main as it stands, here and on origin, and the main checkout's own tree
  const mainState = () => ({ local: g(['rev-parse', 'main'], old), origin: originTip('main'), head: g(['rev-parse', 'HEAD'], old), branch: g(['rev-parse', '--abbrev-ref', 'HEAD'], old), retros: fs.existsSync(path.join(old, 'docs/devteam/project/retros', `${date}.md`)) });
  const draftLog = () => { try { return cliRead(fs.readFileSync, fs, path.join(old, 'docs/devteam/run/retro-draft/draft.log'), 'utf8'); } catch { return ''; } };
  // Upkeep's hold, set as the owner: only a fleet move holds it (it is never paused, the owner's
  // 2026-11-30 ruling), so park and drain are a move of that kind, and run ends the move
  const hold = (mode) => {
    const steps = mode === 'run' ? [['fleet', 'resume']] : [['fleet', 'resume'], ['fleet', mode, '--move', '--reason', 'a test']];
    for (const s of steps) { const r = dt([...s, '--owner'], {}); assert.equal(r.status, 0, `${s.join(' ')}: ${r.err}`); }
  };
  // one wait: it returns at once on the fixture's open findings, as a busy fleet's does, having
  // started the draft in the background first
  const waitOnce = (minutes = '1') => { const r = dt(['wait', '--minutes', minutes]); assert.ok([0, 1].includes(r.status), `wait: ${r.err}`); return r; };
  // a retro --auto held just before it writes, until release(): a slow draft, as a real fleet's is
  const heldDraft = () => {
    const gate = path.join(old, 'docs/devteam/run', `pause-${Math.random().toString(36).slice(2)}`);
    const child = spawn(process.execPath, [DT, 'retro', '--auto'], { cwd: old, env: { ...env(), DEVTEAM_TEST_RETRO_DRAFT_PAUSE: gate }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stdout.on('data', (b) => { said += b; });
    child.stderr.on('data', (b) => { said += b; });
    const done = new Promise((res) => child.on('close', () => res(said.trim())));
    return { pid: child.pid, ready: () => until(() => fs.existsSync(`${gate}.ready`), 'the draft held'), release: () => { fs.writeFileSync(gate, ''); return done; } };
  };
  const lockDir = path.join(old, 'docs/devteam/run/retro-draft/draft.lock');
  const appendLine = (o) => { const at = o.at; fs.appendFileSync(path.join(logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line(o)); };
  return { ...F, DT, dt, heldDraft, lockDir, appendLine, lastRetro, date, branch, wt, originRefs, originTip, acts, mainState, draftLog, hold, waitOnce };
}

export { DAY, setup, stamp };
