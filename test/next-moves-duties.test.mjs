// The duty rows of the next-move table (D1, designs/every-wait-names-its-cause-and-every-put.md, kit-579's
// D1 landed alone): a due retro is the supervisor's move duty:retro from retroDue()'s due_since, owed
// past next_move_owed_minutes, move-stalled (high) past next_move_stall_hours, quiet while a fleet
// move holds Upkeep (a pause never does), and gone once `retro close` records it. A merged or drafted retro not yet closed still owes
// the close. Fixture projects drive the real CLI; the retro lines are written by hand at a time the
// test picks, so each step's newest retro sets the due date.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const DAY = 24 * HOUR;
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;
const F = fleetFixture('nm-duties');
after(() => F.done());
const { old } = F;
const sup = (args) => F.ok(old, args, SUP);
const owner = (args) => F.ok(old, args);
let n = 0;
// a closed retro, as `retro close` writes it, ago ms before now
const retroAt = (ago, date = new Date(Date.now() - ago).toISOString().slice(0, 10)) => {
  const d = new Date(Date.now() - ago + (n++ % 1000));
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', source: 'supervisor', subject: 'project', kind: 'retro', detail: 'a retro', source_ref: `project/retros/${date}.md`, refs: [], id: `o-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
};
// a merge-chore act landing ref, as merge --chore writes it, ago ms before now
const mergedAt = (ref, ago) => {
  const d = new Date(Date.now() - ago + (n++ % 1000));
  const dir = path.join(old, 'docs/devteam/run/log');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'act', class: 'merge-chore', what: `merged ${ref} at ${'0'.repeat(40)}`, refs: [ref], reversible: false, id: `a-${stamp(d)}-supervisor`, at: d.toISOString(), by: 'supervisor' }));
};
const duties = () => JSON.parse(sup(['moves', '--json'])).moves.filter((m) => m.subject.startsWith('duty:'));
const findings = () => JSON.parse(sup(['metrics', '--json'])).findings.filter((f) => /^duty:retro /.test(String(f.subject)));

test('D1: a retro last closed 8 days ago is one duty:retro move, the supervisor\'s, stalled and high', () => {
  retroAt(8 * DAY);
  const ms = duties();
  assert.equal(ms.length, 1, JSON.stringify(ms));
  const [m] = ms;
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.move, 'hold-retro');
  assert.equal(m.holder, 'supervisor');
  assert.match(m.words, /^Hold the retro: 7 days since the last retro/);
  assert.equal(m.command, 'retro');
  assert.equal(Math.round((Date.now() - Date.parse(m.since)) / HOUR), 24, 'since is due_since: 7 days after the last retro');
  assert.equal(m.flag, 'stalled');
  const f = findings();
  assert.equal(f.length, 1, JSON.stringify(f));
  assert.equal(f[0].kind, 'move-stalled');
  assert.equal(f[0].severity, 'high');
});

test('D1: a fleet pause never quiets it (Upkeep is never paused); quiet while a move holds Upkeep: shown, no flag, no finding; pressed again once it runs', () => {
  // the owner's 2026-11-30 ruling: a park or drain that is a pause leaves Upkeep, and its duties, running
  assert.match(owner(['fleet', 'park', '--owner', '--reason', 'a quiet week']), /0 goal\(s\) set to park; Upkeep keeps running/, 'no goal here but Upkeep');
  let [m] = duties();
  assert.equal(m.quiet, null, 'a paused fleet still owes its retro');
  assert.equal(m.flag, 'stalled');
  owner(['fleet', 'unpark', '--owner']);
  owner(['fleet', 'drain', '--move', '--owner']);
  [m] = duties();
  assert.equal(m.quiet, 'drain');
  assert.equal(m.flag, null);
  assert.equal(findings().length, 0, 'no finding while drained');
  owner(['fleet', 'park', '--move', '--owner', '--reason', 'a test']);
  [m] = duties();
  assert.equal(m.quiet, 'hold');
  assert.equal(findings().length, 0, 'no finding while parked');
  owner(['fleet', 'unpark', '--owner']);
  [m] = duties();
  assert.equal(m.quiet, null);
  assert.equal(m.flag, 'stalled', 'undoing the move runs Upkeep, whatever it was before it');
});

test('D1: due 2 hours ago it is owed (move-owed, high); due 30 minutes ago it is fresh, with no finding', () => {
  retroAt(7 * DAY + 2 * HOUR);
  let [m] = duties();
  assert.equal(m.flag, 'owed');
  assert.deepEqual(findings().map((f) => [f.kind, f.severity]), [['move-owed', 'high']]);
  retroAt(7 * DAY + 30 * 60000);
  [m] = duties();
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.flag, null);
  assert.equal(findings().length, 0);
});

test('D1: a retro chore merged since the last retro, begun before the retro fell due, owes the close, not a second draft', () => {
  // the last retro is 7 days 30 minutes old (the test above); a draft dated 3 days ago merged since
  const date = new Date(Date.now() - 3 * DAY).toISOString().slice(0, 10);
  mergedAt(`chore-retro-${date}`, 3 * DAY - HOUR);
  const [m] = duties();
  assert.equal(m.subject, 'duty:retro');
  assert.equal(m.move, 'close-retro');
  assert.match(m.words, new RegExp(`^Finish the retro of ${date} and close it: `));
  assert.match(m.command, new RegExp(`^retro close ${date} `));
});

test('D1: a drafted retro not closed owes the close; retro close ends the move', () => {
  const r = sup(['retro']);
  const date = /retros\/(\d{4}-\d{2}-\d{2})\.md/.exec(r)?.[1];
  assert.ok(date, r);
  let [m] = duties();
  assert.equal(m.move, 'close-retro');
  assert.match(m.command, new RegExp(`^retro close ${date} `));
  sup(['retro', 'close', date, '--summary', 'went fine']);
  assert.deepEqual(duties(), [], 'no duty once the retro is closed');
});
