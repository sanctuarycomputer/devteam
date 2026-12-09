// kit-1202: what goal-order's test files share; each importer is its own process and gets its own copy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

// Goals with priorities 1..n, the last two approved (ready); the rest are drafts.
function goals(F, titles) {
  const { old, ok } = F;
  const O = ok(old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'], SUP).split('\n')[0].trim();
  const ids = titles.map((t, i) => ok(old, ['goal', 'add', '--title', t, '--outcome', `${t} holds`, '--measure', 'gaps', '--target', '0', '--unit', 'gaps', '--direction', 'down', '--source', 'repo', '--check', 'echo 3', '--non-goals', 'none', '--preconditions', 'a', '--priority', String(i + 1), '--from', O], SUP).split('\n')[0].trim());
  for (const id of ids.slice(-2)) ok(old, ['goal', 'decide', id, 'approve', '--force']);
  return ids;
}
const prio = (F, id) => json(F.ok(F.old, ['goal', 'show', id, '--json'])).priority;
const prios = (F, ids) => ids.map((id) => prio(F, id));
// every line of the log, from its live files
const lines = (F) => {
  const dir = path.join(F.old, 'docs/devteam/run/log');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).sort((a, b) => a.at.localeCompare(b.at));
};
const supLog = (F) => path.join(F.old, 'docs/devteam/run/log', `supervisor-${new Date().toISOString().slice(0, 7)}.jsonl`);
const firstId = (s) => s.split('\n')[0].trim();

// kit-1202: the setup both parts of goal-order's goal-change question test share: the original's lines.
function questionSetup(F) {
  const { old, ok, run } = F;
  const [A, B, C, D] = goals(F, ['Alpha', 'Bravo', 'Charlie', 'Delta']);
  const M = goals(F, ['Met one'])[0];
  ok(old, ['goal', 'status', M, 'met', '--force']);
  const ask = (order, more = []) => run(old, ['ask', '--class', 'goal-change', '--question', 'Put the goals in this order?', '--context', 'You said Delta first.', '--order', JSON.stringify(order), '--recommendation', 'Yes, this order', '--stake', '2', '--urgency', '1', '--from', A, ...more], SUP);
  // a question asked again after the owner's answer says what changed (the kit refuses a repeat otherwise)
  let n = 0;
  const asked = (order) => { const r = ask(order, n++ ? ['--new-because', `the owner asked for another order (${n})`] : []); assert.equal(r.status, 0, r.err); assert.doesNotMatch(r.err, /names no --goal|names a kit id/, 'no warning for the order the kit wrote'); return firstId(r.out); };
  return { A, B, C, D, M, ask, asked };
}

export { firstId, goals, lines, prio, prios, questionSetup, SUP, supLog };
