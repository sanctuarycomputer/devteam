// Helpers for the false-stalled tests (test/false-stalled*.test.mjs): fixture fleets from the
// next-moves goal-row lib, log lines written at a time of the test's choosing, and the commands a move
// offers, run as written.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { json } from './kit.mjs';

export const H = 3600000;
export const DAY = 24 * H;
export const iso = (ms) => new Date(ms).toISOString();
export const LOG = (P) => path.join(P.F.old, 'docs/devteam/run/log');
export const append = (P, file, o) => fs.appendFileSync(path.join(LOG(P), file), `${JSON.stringify({ v: 1, ...o })}\n`);
export const supFile = (P) => fs.readdirSync(LOG(P)).find((f) => f.startsWith('supervisor'));
let seq = 0;
const idAt = (at, who) => { const d = at.replace(/\D/g, ''); return `${who === 'supervisor' ? 'o' : 'h'}-${d.slice(0, 8)}-${d.slice(8, 14)}${String(++seq % 1000).padStart(3, '0')}-${who}`; };
// a worker's phase line, written at a time of the test's choosing
export const phase = (P, id, at, from, to) => append(P, `${id}.jsonl`, { id: idAt(at, id), type: 'phase', op: 'new', at, by: id, from, to });
// a finding-ack as cmdAck writes one (source ack; next and until when dated), at a time and by a writer
// of the test's choosing: one already past its until, or a worker's, can't be written through the CLI
export const ackLine = (P, kind, subject, { at = iso(Date.now()), until, reason = 'looked at it', by = 'supervisor', source = 'ack' }) => {
  const o = { id: idAt(at, by === 'supervisor' ? 'supervisor' : by), type: 'observation', op: 'new', at, by, source, kind: 'finding-ack', subject: `${kind} ${subject}`, detail: reason, source_ref: `metrics:${kind}:${subject}`, ...(until ? { next: 'look again', until } : {}), refs: [] };
  if (by !== 'supervisor') o.id = `o-${o.id.slice(2)}`;
  append(P, by === 'supervisor' ? supFile(P) : `${by}.jsonl`, o);
};
// a ticket's merge on main, committed at a time of the test's choosing
export const mergeAt = (P, id, at) => {
  const env = { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at };
  execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: landed`], { cwd: P.F.old, env });
  P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
  return new Date(P.F.g(['log', '-1', '--format=%cI'], P.F.old)).toISOString();
};
export const metrics = (P) => json(P.sup(['metrics', '--json']));
// the move findings on these subjects (a fixture fleet raises others of its own, a retro's)
export const onSubjects = (xs, on) => xs.filter((x) => /^move-|^no-next-move$/.test(x.kind) && on.some((s) => x.subject.startsWith(`${s} `)));
export const moveFindings = (P, ...on) => onSubjects(metrics(P).findings, on);
// the move findings set aside, with their acks (metrics' acknowledged)
export const setAside = (P, subject) => metrics(P).acknowledged.filter((x) => /^move-/.test(x.kind) && x.subject === subject).map((x) => [x.kind, x.ack.until, x.ack.reason]);
export const statusNext = (P, G) => { const L = P.sup(['status']).split('\n'); const i = L.findIndex((l) => l.includes(G)); assert.ok(i >= 0, `status names ${G}`); return L[i + 1]; };
export const cacheFile = (P) => path.join(P.F.old, 'docs/devteam/run/cache/next-moves.json');
export const hello = (P) => json(P.F.ok(P.F.old, ['hello', '--json', '--no-kit'], { DEVTEAM_ROLE: '' })).pulse;

// The log line the kit wrote whose JSON matches pick, rewritten by edit (in place, in its file): an
// ack's until moved into the past, a ticket made days ago
export const rewriteLine = (P, pick, edit) => {
  for (const f of fs.readdirSync(LOG(P))) {
    const file = path.join(LOG(P), f);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const i = lines.findIndex((l) => { try { return l && pick(JSON.parse(l)); } catch { return false; } });
    if (i < 0) continue;
    lines[i] = JSON.stringify(edit(JSON.parse(lines[i])));
    fs.writeFileSync(file, lines.join('\n'));
    return;
  }
  assert.fail('no log line matched');
};
// The cache's moves, edited in place
export const editCache = (P, fn) => { const c = JSON.parse(fs.readFileSync(cacheFile(P), 'utf8')); for (const m of c.moves) fn(m); fs.writeFileSync(cacheFile(P), JSON.stringify(c)); };
// A gh on PATH that only logs its arguments: a fixture's origin is a local bare repo, not GitHub
export const ghStub = (P) => {
  const dir = path.join(P.F.old, '..', 'gh-stub');
  fs.mkdirSync(dir, { recursive: true });
  const log = path.join(dir, 'calls.log');
  fs.writeFileSync(path.join(dir, 'gh'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\n`);
  fs.chmodSync(path.join(dir, 'gh'), 0o755);
  return { PATH: `${dir}${path.delimiter}${process.env.PATH}`, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') };
};
// A command a move offers, run as written from home's main checkout by the fleet's devteam.mjs as the
// supervisor: one command, nothing joined to it (no "; then ", no shell)
export const runOffered = (P, command, extra = {}) => {
  assert.ok(command, 'the move offers a command');
  assert.doesNotMatch(command, /; then |&&|\|\||[<>|]/, 'one command, runnable as it is');
  const DT = path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs');
  const env = { ...P.F.env({ DEVTEAM_ROLE: 'supervisor' }), ...extra };
  const r = spawnSync('bash', ['-c', `"${process.execPath}" "${DT}" ${command}`], { cwd: P.F.old, env, encoding: 'utf8' });
  assert.equal(r.status, 0, `${command}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
};
// The same, expected to be refused: its message
export const refusedOffered = (P, command, extra = {}) => {
  const DT = path.join(P.F.old, 'docs/devteam/scripts/devteam.mjs');
  const r = spawnSync('bash', ['-c', `"${process.execPath}" "${DT}" ${command}`], { cwd: P.F.old, env: { ...P.F.env({ DEVTEAM_ROLE: 'supervisor' }), ...extra }, encoding: 'utf8' });
  assert.notEqual(r.status, 0, `${command} is refused`);
  return r.stderr;
};
export { json, execFileSync };
