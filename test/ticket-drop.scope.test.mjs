// ticket drop (kit-1846) of scope the owner approved (a goal of its feature, or an owner's record it was
// made from): refused unless --refs holds the owner's yes to the drop: an owner-decision about the ticket
// in a class that cuts scope, recommending "Drop it", the owner's own answer agreeing (final-1 F1, final-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { line } from './lib/kit.mjs';
import { project } from './lib/kit-1202-next-moves-goal-rows.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const first = (s) => /[a-z]-\d{8}-\d{9}-[a-z0-9-]+/.exec(s)?.[0];

test('ticket drop: approved scope (a goal the owner approved, or made from an owner\'s record) needs the owner\'s answer about it', () => {
  const P = project('drop-scope');
  const { F, sup, owner } = P;
  const G = P.ready('Scope kept');
  P.feature('fsc', G);
  P.ticket('s-01-a', 'fsc');
  P.ticket('s-02-b', 'fsc');
  const note = first(sup(['observe', '--subject', 's-01-a', '--kind', 'note', '--detail', 'the supervisor thinks it is moot']));
  const ask = (args) => first(sup(['ask', ...args, '--stake', '1', '--urgency', '1']));
  // the owner's yes to a drop: chore-drop, about it (--blocks), recommending the drop
  const dropQ = (about, words) => ask(['--class', 'chore-drop', '--goal', G, '--blocks', about, '--question', words, '--recommendation', 'Drop it']);
  const q = dropQ('s-01-a', 'Drop the first piece? Nobody needs it now.');
  const r = (id, refs) => F.run(F.old, ['ticket', 'drop', id, '--reason', 'moot', '--refs', ...refs], SUP);
  const scope = (id, by) => new RegExp(`${id} serves ${by}, which the owner approved: .*--refs names the owner's answer`);
  const refused = (id, by, refs) => { const x = r(id, refs); assert.notEqual(x.status, 0, `${refs}: ${x.out}`); assert.match(x.err, scope(id, by)); };
  // C3a: a supervisor's own record, and an open question about it, settle nothing for approved scope
  for (const refs of [[note], [q]]) refused('s-01-a', G, refs);
  // C3d (final-1 F1): what the owner answered must be the drop, of this ticket, in a class that cuts scope:
  // - their answer to drop another ticket
  const other = dropQ('s-02-b', 'Drop the second piece? Nobody needs it now.');
  owner(['answer', other, 'Drop it']);
  // - "keep it", to a question recommending the drop
  const keep = dropQ('s-01-a', 'Drop the first piece, as nobody asks for it?');
  owner(['answer', keep, 'Keep it']);
  // - "keep it", recommended and answered as recommended
  const kept = ask(['--class', 'chore-drop', '--goal', G, '--blocks', 's-01-a', '--question', 'Keep the first piece?', '--recommendation', 'Keep it']);
  owner(['answer', kept, 'Keep it']);
  // - a clarification, even of that class, recommending the drop and answered so
  const clar = ask(['--kind', 'clarification', '--class', 'chore-drop', '--goal', G, '--blocks', 's-01-a', '--question', 'Is the first piece still wanted?', '--recommendation', 'Drop it', '--default', 'Drop it']);
  owner(['answer', clar, 'Drop it']);
  // - another class (what goes first), recommending the drop and answered so
  const prio = ask(['--class', 'priority-change', '--goal', G, '--blocks', 's-01-a', '--question', 'Should the first piece go first?', '--recommendation', 'Drop it', '--default', 'Drop it', '--from', note]);
  owner(['answer', prio, 'Drop it']);
  // - no class at all
  const none = ask(['--blocks', 's-01-a', '--question', 'Do we still want the first piece?', '--recommendation', 'Drop it']);
  owner(['answer', none, 'Drop it']);
  // - final-2 F1: a recommendation to keep it that has the word drop in it, answered so
  const dont = ask(['--class', 'chore-drop', '--goal', G, '--blocks', 's-01-a', '--question', 'Should the first piece stay?', '--recommendation', "Don't drop it"]);
  owner(['answer', dont, "Don't drop it"]);
  const keepNot = ask(['--class', 'release-scope', '--goal', G, '--blocks', 's-01-a', '--question', 'Ship the first piece in this release?', '--recommendation', 'Keep it, do not drop', '--default', 'Keep it, do not drop', '--from', note]);
  owner(['answer', keepNot, 'Keep it, do not drop']);
  // - final-2 F2: the owner's words, read as "Drop it" by the supervisor: the reading is not the owner's own yes
  const read = ask(['--class', 'chore-drop', '--goal', G, '--blocks', 's-01-a', '--question', 'Cut the first piece from the plan?', '--options', 'Drop it', 'Keep it', '--recommendation', 'Drop it']);
  owner(['answer', read, 'yes, cut the first piece now', '--in-words']);
  sup(['answer', read, '--read', 'Drop it', '--cite', 'cut the first piece', '--class', 'chore-drop']);
  for (const x of [other, keep, kept, clar, prio, none, dont, keepNot, read]) refused('s-01-a', G, [x]);
  // C3b: the owner's answer to drop it does
  owner(['answer', q, 'Drop it']);
  const ok = r('s-01-a', [note, q]);
  assert.equal(ok.status, 0, ok.err);
  assert.match(ok.out, /^dropped s-01-a: moot/);

  // C3c: a chore made from an owner's record is approved scope too; the record it was made from doesn't
  // settle its drop, nor does any record the owner wrote; the owner's answer to drop it (asked about it
  // with --ticket here, --blocks above) does
  const dir = path.join(F.old, 'docs/devteam/run/log');
  const d = new Date();
  const k = `k-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-owner`;
  fs.appendFileSync(path.join(dir, `owner-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', channel: 'cli', type: 'knowledge', kind: 'preference', statement: 'make a chore ch-20-from to keep the stub tidy', scope: 'all', status: 'accepted', evidence: [], id: k, at: d.toISOString(), by: 'owner' }));
  sup(['ticket', 'add', 'ch-20-from', '--json', JSON.stringify({ title: 'from the owner', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/ch-20-from/**'], done_when: ['its check passes in CI'], notes: 'upkeep', from: [k] })]);
  for (const refs of [[note], [k]]) refused('ch-20-from', k, refs);
  const q2 = ask(['--class', 'chore-drop', '--ticket', 'ch-20-from', '--question', 'Still tidy the stub?', '--recommendation', 'Drop it']);
  owner(['answer', q2, 'Drop it']);
  const ok2 = r('ch-20-from', [q2]);
  assert.equal(ok2.status, 0, ok2.err);
});
