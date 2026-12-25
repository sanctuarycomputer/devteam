// A goal whose next move is borrowed from its ticket's (copiedMove, via the ticket) shows that move's
// since, flag, rung and words wherever it is shown: moves --json, goal show and status (kit-1855; PR
// #1230's section 1). One fixture fleet drives the real CLI. status prints a move's words, its age (from
// since) and its flag, never its rung. The moves are read before the shape check, so a field a copy lost
// fails on the comparison that names it, and the last case holds every move to next-move@1's checker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { moveErrors, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { json } from './lib/kit.mjs';

const H = 3600000;
const WORDS = 'Give the word, or merge';
// a time some hours ago and ten minutes more, so an age in whole hours holds while the test runs
const ago = (hours) => new Date(Date.now() - hours * H - 10 * 60000).toISOString();
const shown = ({ since, flag, rung, words }) => ({ since, flag, rung, words });
let seq = 0;
// a worker's phase line, written at a time of the test's choosing
const phase = (P, id, at, from, to) => {
  const d = at.replace(/\D/g, '');
  const line = { v: 1, id: `h-${d.slice(0, 8)}-${d.slice(8, 14)}${String(++seq).padStart(3, '0')}-${id}`, type: 'phase', op: 'new', at, by: id, from, to };
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `${id}.jsonl`), `${JSON.stringify(line)}\n`);
};

test('a goal\'s move borrowed from its ticket keeps that move\'s since, flag, rung and words', async (t) => {
  const P = project('goal-copy');
  const add = (id, slug, title) => {
    const G = P.ready(title);
    P.feature(slug, G);
    P.ticket(id, slug);
    return { G, id, title };
  };
  const old = add('ch-01-old', 'old', 'Asked a day ago');
  const late = add('ch-02-late', 'late', 'Asked two hours ago');
  const again = add('ch-03-again', 'again', 'Asked again');
  const began = { old: ago(30), late: ago(2), again: ago(40) };
  phase(P, old.id, began.old, null, 'awaiting-word');
  phase(P, late.id, began.late, null, 'awaiting-word');
  // asked again: its awaiting-word run began 40 h ago, and its worker logged the same phase 3 h ago
  phase(P, again.id, began.again, null, 'awaiting-word');
  phase(P, again.id, ago(3), 'awaiting-word', 'awaiting-word');

  const moves = json(P.sup(['moves', '--json'])).moves;
  const status = P.sup(['status']).split('\n');
  const of = (subject) => moves.find((m) => m.subject === subject) ?? assert.fail(`${subject} has a move`);
  // the line under the goal in status: its next move
  const next = (title) => { const i = status.findIndex((l) => /^goal\s/.test(l) && l.endsWith(title)); assert.ok(i >= 0, `status lists ${title}`); return status[i + 1].trim(); };
  const same = async (name, x, want, line) => {
    await t.test(`${name}: moves --json`, () => {
      assert.deepEqual(shown(of(`ticket:${x.id}`)), want, 'the ticket\'s own move');
      assert.equal(of(`goal:${x.G}`).via, `ticket:${x.id}`, 'the goal\'s move is a copy of it');
      assert.deepEqual(shown(of(`goal:${x.G}`)), want, 'the goal\'s copy');
    });
    await t.test(`${name}: goal show`, () => {
      const m = P.goal(x.G).next_move;
      assert.equal(m.via, `ticket:${x.id}`);
      assert.deepEqual(shown(m), want);
    });
    await t.test(`${name}: status`, () => assert.equal(next(x.title), line));
  };

  await same('stalled', old, { since: began.old, flag: 'stalled', rung: 2, words: WORDS }, `next: supervisor  ${WORDS}  30 h  stalled`);
  await same('owed', late, { since: began.late, flag: 'owed', rung: 1, words: WORDS }, `next: supervisor  ${WORDS}  2 h  owed`);

  // Two clocks, both right. The ticket's move, and so the goal's copy, counts from the start of the
  // awaiting-word run (phaseRunStart): 40 h. The waiting-on-supervisor finding on the same ticket counts
  // from its latest phase line, here the awaiting-word logged again: 3 h. Any line that repeats the phase
  // moves that clock. A goal that says 40 h beside a finding that says 3 h has not lost its ticket's since.
  await same('asked again', again, { since: began.again, flag: 'stalled', rung: 2, words: WORDS }, `next: supervisor  ${WORDS}  40 h  stalled`);
  await t.test('asked again: waiting-on-supervisor counts from the later line', () => {
    const f = json(P.sup(['metrics', '--json'])).findings.filter((x) => x.kind === 'waiting-on-supervisor' && x.subject === again.id);
    assert.equal(f.length, 1, 'the finding is raised once');
    assert.match(f[0].detail, /for 3\.\dh$/);
  });

  await t.test('every move fits next-move@1', () => {
    for (const m of moves) assert.deepEqual(moveErrors(m), [], `${m.subject}: ${JSON.stringify(m)}`);
  });
});
