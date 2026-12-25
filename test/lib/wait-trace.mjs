// A supervisor's wait driven for real, read by its trace (DEVTEAM_TEST_WAIT_TRACE: one JSON line per
// snapshot): the fixture, the wait and the trace helpers box-memory-wait and wait-peek share.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, line, until } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export const TICKET = 'mw-01-pane';
export const QUIET = [['metrics', '--json']];
// the wait's messages child: it folds, and prints what the wait reads from the log (kit-600)
export const MESSAGES = ['messages', '--open', '--to', 'supervisor', '--json', '--with-wait-state'];
export const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// A project with one active ticket (a worker in build, written now) and no high finding open.
export function fixture(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'memwait', '--json', JSON.stringify({ title: 'Memory wait', goals: [F.goal], stories: [{ id: 'MW-S1', text: 'wait stays light', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', TICKET, '--json', JSON.stringify({ title: TICKET, feature: 'memwait', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['MW-S1'], depends_on: [], touches: [`src/${TICKET}/**`], done_when: ['its test passes in CI'] })]);
  phaseLine(F, 'starting', 'build');
  const highs = () => JSON.parse(F.sup(['metrics', '--json'])).findings.filter((f) => f.severity === 'high');
  for (const f of highs()) F.sup(['ack', f.kind, f.subject, '--reason', 'test']);
  assert.deepEqual(highs().map((f) => `${f.kind} ${f.subject}`), [], 'no high finding open at the start');
  return { F, name, ticket: TICKET, DT: path.join(F.old, 'docs/devteam/scripts/devteam.mjs') };
}
// a worker's phase line as the kit writes it, now
export function phaseLine(F, from, to, extra = {}) {
  const d = new Date();
  fs.mkdirSync(F.logDir, { recursive: true });
  fs.appendFileSync(path.join(F.logDir, `${TICKET}.jsonl`), line({ id: `h-${stamp(d)}-${TICKET}`, type: 'phase', op: 'new', at: d.toISOString(), by: TICKET, from, to, ...extra }));
}

// a real wait (never F.run/F.ok, which go through a pre-started process that ignores NODE_OPTIONS)
export function startWait(X, envExtra = {}, minutes = 10) {
  const trace = path.join(fs.mkdtempSync(path.join(X.F.base, 'trace-')), 'trace.jsonl');
  const env = { ...X.F.env({ DEVTEAM_ROLE: 'supervisor' }), DEVTEAM_TEST_WAIT_TRACE: trace, DEVTEAM_TEST_WAIT_CYCLE_MS: '200', ...envExtra };
  delete env.DEVTEAM_TICKET;
  const child = spawn(process.execPath, [X.DT, 'wait', '--minutes', String(minutes)], { cwd: X.F.old, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (b) => { out += b; });
  child.stderr.on('data', (b) => { err += b; });
  const done = new Promise((r) => child.on('close', (code) => r({ code, out, err })));
  const lines = () => { try { return cliRead(fs.readFileSync, fs, trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
  const kill = () => { try { child.kill('SIGKILL'); } catch {} };
  return { child, lines, done, kill, out: () => out, err: () => err };
}
// the trace once it holds a line matching pred (the wait still running, or its last line written)
export async function untilLine(w, pred, what) {
  await until(() => w.lines().some(pred) || w.child.exitCode !== null, what);
  const hit = w.lines().find(pred);
  assert.ok(hit, `${what}: wait ended first (${w.out()}${w.err()})`);
  return hit;
}
