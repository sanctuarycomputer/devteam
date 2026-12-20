// Helpers for test/recurring-proposals.test.mjs (kit-165): raw log lines at a chosen time, the
// owner's and the supervisor's threads, and asks of recurring-edit changes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json } from '../../lib/kit.mjs';
import { SUP, QID, check, passes } from '../recurring-registry/shared.mjs';
import { cliRead } from '../../lib/cli-source.mjs';

export const DAY = 86400000;
export const HOUR = 3600000;
export const HEADER = 'This answer approves exactly these job changes, and no other:';
export const LOG = 'docs/devteam/run/log';
export const OWNER = {};
export const TID = /t-\d{8}-\d{9}-[a-z0-9-]+/;
export const UID = /u-\d{8}-\d{9}-[a-z0-9-]+/;
export const ANY_ID = /\b[a-z]-\d{8}-\d{9}\b/;
export const A_FLAG = /(^|\s)--[a-z]/;
// a job whose words and command hold no flag and no id, so its plain text can be checked for none
export const DISK = check({ title: 'The disk has room', what: 'the box disk stays under 90 percent', every: '6h', run: 'make check-disk' });
export const DISK2 = check({ title: 'The disk has room', what: 'the box disk stays under 90 percent', every: '12h', run: 'make check-disk' });

export const iso = (ms) => new Date(ms).toISOString();
let tick = 0;
// One log line as the kit writes it, at a chosen time; returns its id.
export function raw(T, by, body, atMs) {
  const at = iso(Math.floor(atMs) + (tick++ % 900));
  const d = at.replace(/[-:TZ.]/g, '');
  const pre = { observation: 'o', thread: 't', turn: 'u', act: 'a', question: 'q' }[body.type];
  const id = `${pre}-${d.slice(0, 8)}-${d.slice(8, 17)}-${by}`;
  const file = ['supervisor', 'owner'].includes(by) ? `${by}-${at.slice(0, 7)}.jsonl` : `${by}.jsonl`;
  const f = path.join(T.old, LOG, file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, `${JSON.stringify({ v: 1, id, op: 'new', at, by, ...(by === 'owner' ? { channel: 'cli' } : {}), ...body })}\n`);
  return id;
}
// Move the at of every line pick(line) takes back to atMs (each file keeps its order).
export function backdate(T, pick, atMs) {
  const dir = path.join(T.old, LOG);
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const p = path.join(dir, f);
    const lines = cliRead(fs.readFileSync, fs, p, 'utf8').split('\n');
    const out = lines.map((l) => { if (!l.trim()) return l; const o = JSON.parse(l); if (!pick(o)) return l; n++; return JSON.stringify({ ...o, at: iso(atMs) }); });
    fs.writeFileSync(p, out.join('\n'));
  }
  assert.ok(n > 0, 'backdate moved a line');
}
export const obs = (kind, subject, extra = {}) => ({ type: 'observation', kind, subject, source: 'metrics', detail: `${kind} on ${subject}`, severity: 2, valence: -1, ...extra });
export const question = (T, qid) => json(T.ok(['log', '--type', 'question', '--json'])).find((q) => q.id === qid);
export const observations = (T) => json(T.ok(['log', '--type', 'observation', '--json']));
export const qidOf = (r) => (QID.exec(r.out) ?? [null])[0];
// the plain words of a recurring-edit question: its question and its context before the kit's approval lines
export const plainOf = (q) => `${q.question}\n${String(q.context).split(HEADER)[0]}`;
// orient's Recurring candidates section: from its header to the next line that doesn't start with two spaces
export function candidates(T) {
  const text = T.ok(['orient']);
  const i = text.search(/^recurring candidates/m);
  if (i < 0) return '';
  const rest = text.slice(i).split('\n');
  const end = rest.findIndex((l, j) => j > 0 && l.trim() && !l.startsWith('  '));
  return rest.slice(0, end < 0 ? rest.length : end).join('\n');
}
export const propose = (T, name, args, role = SUP) => T.run(['recurring', 'propose', name, ...args], role);
export const ownerThread = (T, words = 'I want the disk check after all') => {
  const r = T.run(['thread', 'new', words], OWNER);
  passes(r);
  const t = TID.exec(r.out)[0];
  const u = UID.exec(T.run(['thread', 'say', t, 'Yes, the disk one, please ask me again'], OWNER).out)[0];
  return { t, u };
};
export const askChange = (T, change, extra = []) => T.run(['ask', '--class', 'recurring-edit', '--question', 'Should I change these jobs?', '--recommendation', 'Yes', '--change', JSON.stringify(change), ...extra]);
export const threadAsk = (T, t, change, extra = []) => T.run(['thread', 'ask', t, '--class', 'recurring-edit', '--question', 'Should I add this job again?', '--recommendation', 'Yes', '--change', JSON.stringify(change), ...extra]);
// a change asked and declined by the owner's own No; returns its qid
export function declined(T, change) {
  const r = askChange(T, change);
  passes(r);
  const q = qidOf(r);
  T.answer(q, 'No');
  return q;
}

// a thread the supervisor starts (kit-108's thread new), about a question; returns its id
export const supervisorThread = (T, qid, words = 'About this job') => {
  const r = T.run(['thread', 'new', '--subject', JSON.stringify({ kind: 'item', ref: `question:${qid}` }), '--title', words, '--', words], SUP);
  passes(r);
  return TID.exec(r.out)[0];
};
