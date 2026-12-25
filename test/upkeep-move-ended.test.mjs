// An ended move never holds Upkeep again (reviews 24 and 25), with the real 6-hour bound: time passes by
// moving every log line's at back. A goal set back to draft after met or abandoned reopens no ended
// move (r24 F1); an undo line carrying move is set aside, so the fold and the chain state agree (r24
// F2); a run line carrying move is set aside, so no chain stands that fleet resume can't end (r25 F1).
// Every refusal here names fleet resume, and following it lets a --move hold Upkeep afresh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, monoFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;

function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const B = first(ok(old, ['goal', 'add', '--title', 'Beta', '--owner']));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const files = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl'));
  const lines = () => files().flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  // time passes: every line's at moved back h hours
  const shift = (h) => { for (const f of files()) { const p = path.join(logDir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (!l.trim()) return l; const o = JSON.parse(l); if (o.at) o.at = new Date(Date.parse(o.at) - h * H).toISOString(); return JSON.stringify(o); }).join('\n')); } };
  const hand = (by, o) => fs.appendFileSync(path.join(logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ type: 'goal', op: 'set', at: new Date().toISOString(), by, ...(by === 'owner' ? { channel: 'cli' } : {}), ...o }));
  const show = (id) => json(ok(old, ['goal', 'show', id, '--json']));
  const upMode = () => show('upkeep').hold_view?.mode ?? 'run';
  const fleet = (args) => run(old, ['fleet', ...args], SUP);
  // the way out every refusal here names: fleet resume until nothing is in force, then a --move holds
  const wayOut = (m) => {
    let i = 0;
    for (; i < 5 && !/nothing to resume/.test(ok(old, ['fleet', 'resume'], SUP)); i++);
    assert.ok(i < 5, 'fleet resume reaches "nothing to resume"');
    const r = fleet([m, '--move']);
    assert.equal(r.status, 0, `after fleet resume, ${m} --move: ${r.err}`);
    assert.equal(upMode(), m, `after fleet resume, a ${m} --move holds Upkeep afresh`);
  };
  return { ...F, G, B, lines, shift, hand, show, upMode, fleet, wayOut };
}
const opOf = (out) => /\((f-\d{8}-\d{9})\)/.exec(out)[1];

// r24 F1: met (or abandoned) on the move, the rest run by the owner, so the move's period ends; then the
// goal set back to draft is on the move again, and the --move that would "extend" it refuses, past the
// bound and within it alike: an ended move never holds Upkeep again
test('a goal set back to draft reopens no ended move', () => {
  for (const [mode, status, hours] of [['park', 'met', 6.5], ['drain', 'abandoned', 6.5], ['park', 'abandoned', 1]]) {
    const F = setup(`ended-${mode}-${status}-${hours}`);
    try {
      const X = opOf(F.ok(F.old, ['fleet', mode, '--move'], SUP));
      assert.equal(F.upMode(), mode);
      F.shift(hours);
      F.ok(F.old, ['goal', 'status', F.G, status, '--force', '--owner']);
      F.ok(F.old, ['goal', 'hold', F.B, 'run', '--owner']);
      F.ok(F.old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
      F.ok(F.old, ['goal', 'status', F.G, 'draft', '--owner']);
      const h = F.show(F.G).hold;
      assert.equal(h.fleet === X && h.move, true, `Alpha is back on ${X}: ${JSON.stringify(h)}`);
      const n = F.lines().length;
      const r = F.fleet([mode, '--move']);
      assert.notEqual(r.status, 0, `${mode} ${status} ${hours}: ${r.out}`);
      assert.match(r.err, new RegExp(`the move ${X} has ended .*can't reopen it: run fleet resume first`), r.err);
      assert.equal(F.lines().length, n, 'nothing written');
      assert.equal(F.upMode(), 'run');
      // a hand line putting Upkeep back on X holds nothing either, and log-check says why. Within the
      // bound, Beta parked by hand holds itself, so every goal is on X or holds itself: still nothing
      if (hours < 6) F.ok(F.old, ['goal', 'hold', F.B, 'park', '--owner', '--reason', 'later']);
      F.hand('owner', { id: F.show('upkeep').id, hold: { mode, reason: 'by hand', fleet: X, host: 'h', move: true, prior: { mode: 'run' } } });
      assert.equal(F.upMode(), 'run', 'a line on an ended move reopens nothing');
      assert.match(F.ok(F.old, ['log-check']), new RegExp(`the move ${X} has ended`));
      assert.match(F.run(F.old, ['fleet', 'status', '--no-fetch'], SUP).out, /fleet resume/);
      F.wayOut(mode);
    } finally { F.done(); }
  }
});

// r24 F2: an undo line restoring a move flag is set aside, by the supervisor and by the owner, and
// log-check names it; so no goal reads as on a move the chain state says has ended, and the --move
// after it holds no Upkeep past the bound
test('an undo line carrying move is set aside, and log-check names it', () => {
  // (a) the supervisor: drain --move, a park pause over it, then hand undos of the pause restoring a move
  const A = setup('undo-move-sup');
  try {
    const X = opOf(A.ok(A.old, ['fleet', 'drain', '--move'], SUP));
    A.shift(3.1);
    const P = opOf(A.ok(A.old, ['fleet', 'park'], SUP));
    A.shift(3.5);
    for (const id of [A.G, A.B]) A.hand('supervisor', { id, hold: { mode: 'drain', fleet: X, move: true, undoes: P, host: 'h' } });
    A.hand('supervisor', { id: A.show('upkeep').id, hold: { mode: 'drain', fleet: X, undoes: P, host: 'h' } });
    for (const id of [A.G, A.B]) assert.equal(A.show(id).hold.fleet, P, `${id}: the undo restoring a move is set aside`);
    assert.match(A.ok(A.old, ['log-check']), new RegExp(`an undo puts back the hold ${P} replaced, never a move`));
    const r = A.fleet(['drain', '--move']);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, /fleet resume/, r.err);
    assert.equal(A.upMode(), 'run');
    A.wayOut('drain');
  } finally { A.done(); }
  // (b) the owner: undo lines carrying move on each goal past the bound, and the owner's run on Upkeep
  const B = setup('undo-move-owner');
  try {
    B.ok(B.old, ['fleet', 'drain', '--move'], SUP);
    B.shift(6.5);
    for (const id of [B.G, B.B]) B.hand('owner', { id, hold: { mode: 'drain', fleet: 'f-20261203-000000005', move: true, undoes: 'f-20261203-000000004', host: 'h' } });
    B.ok(B.old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    assert.match(B.ok(B.old, ['log-check']), /an undo puts back the hold f-20261203-000000004 replaced, never a move/);
    const n = B.lines().length;
    const r = B.fleet(['drain', '--move']);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, /past the kit's 6-hour bound .*run fleet resume first/, r.err);
    assert.equal(B.lines().length, n, 'nothing written');
    assert.equal(B.upMode(), 'run');
    B.wayOut('drain');
  } finally { B.done(); }
});

// r25 F1: the owner's run line carrying move (on Upkeep, or on a goal with no kit move at all) is set
// aside, and log-check names it: so past the bound no chain stands that fleet resume can't find, and a
// --move after resume (or with nothing in force) holds Upkeep
test('a run line carrying move holds no chain, and fleet resume clears what a refusal names', () => {
  const A = setup('run-move-upkeep');
  try {
    const X = opOf(A.ok(A.old, ['fleet', 'park', '--move'], SUP));
    A.ok(A.old, ['goal', 'hold', A.B, 'run', '--owner']);
    A.hand('owner', { id: A.show('upkeep').id, hold: { mode: 'run', fleet: X, host: 'h', move: true, prior: { mode: 'run' } } });
    assert.match(A.ok(A.old, ['log-check']), /a run line carrying move holds nothing/);
    A.shift(6.5);
    // the move X still stands on Alpha, past its bound: the refusal names resume, and resume clears it
    const r = A.fleet(['park', '--move']);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, /run fleet resume first/, r.err);
    A.wayOut('park');
  } finally { A.done(); }
  for (const m of ['park', 'drain']) {
    const B = setup(`run-move-goal-${m}`);
    try {
      B.hand('owner', { id: B.G, hold: { mode: 'run', fleet: 'f-20261203-000000002', host: 'h', move: true } });
      assert.match(B.ok(B.old, ['log-check']), /a run line carrying move holds nothing/);
      B.shift(6.5);
      const r = B.fleet([m, '--move']);
      assert.equal(r.status, 0, `no kit move, a ${m} --move: ${r.err}`);
      assert.equal(B.upMode(), m, 'it holds Upkeep');
    } finally { B.done(); }
  }
});

// Found by the review-25 probe: a pause made over a drain move, past that move's bound. A drain --move
// over it refuses (it can't cover the park), and its way out names no park --move: that would mark the
// pause a move in the stale chain and refuse too. fleet resume, which it names, clears it.
test('a refusal over a pause made over a stale move names no --move that would refuse', () => {
  const F = setup('pause-over-stale');
  try {
    F.ok(F.old, ['fleet', 'drain', '--move'], SUP);
    F.shift(3.1);
    F.ok(F.old, ['fleet', 'park'], SUP);
    F.shift(3.5);
    const r = F.fleet(['drain', '--move']);
    assert.notEqual(r.status, 0, r.out);
    assert.doesNotMatch(r.err, /run fleet park --move/, r.err);
    assert.match(r.err, /run fleet resume first/, r.err);
    const p = F.fleet(['park', '--move']);
    assert.notEqual(p.status, 0, 'park --move joins the stale chain and refuses too');
    F.wayOut('drain');
  } finally { F.done(); }
});
