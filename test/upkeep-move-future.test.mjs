// A line dated ahead of the clock never ages a move, and no --move dates its lines after one (reviews 26
// and 27, F1), with the real 6-hour bound: time passes by moving every log line's at. The fold reads a
// move's age against the clock, so a line dated 2099 or 7 hours ahead, on Upkeep or a goal, taken or set
// aside, lets no move go; log-check names it. A fleet line on Upkeep dated ahead holds nothing (reviews 28
// and 29); a goal's hold is kept whatever its date, and a pause, an undo and resume are never refused for a
// clock (a log read on a machine whose clock is behind keeps the owner's park).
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
  const shift = (h) => { for (const f of files()) { const p = path.join(logDir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (!l.trim()) return l; const o = JSON.parse(l); if (o.at) o.at = new Date(Date.parse(o.at) - h * H).toISOString(); return JSON.stringify(o); }).join('\n')); } };
  // a hand line at a given time, at the end of its writer's file for this month
  const hand = (by, at, o) => fs.appendFileSync(path.join(logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ type: 'goal', op: 'set', at, by, ...(by === 'owner' ? { channel: 'cli' } : {}), ...o }));
  const show = (id) => json(ok(old, ['goal', 'show', id, '--json']));
  const upMode = () => show('upkeep').hold_view?.mode ?? 'run';
  const fleet = (args, env = SUP) => run(old, ['fleet', ...args], env);
  const resumeAll = (owner = false) => { let i = 0; for (; i < 5 && !/nothing to resume/.test(fleet(owner ? ['resume', '--owner'] : ['resume'], owner ? {} : SUP).out); i++); assert.ok(i < 5, 'fleet resume reaches "nothing to resume"'); };
  return { ...F, G, B, lines, shift, hand, show, upMode, fleet, resumeAll };
}
const opOf = (out) => /\((f-\d{8}-\d{9})\)/.exec(out)[1];
const ahead = { '2099': () => '2099-01-01T00:00:00.000Z', '+7h': () => new Date(Date.now() + 7 * H).toISOString() };

// F1 (both finals): the owner's line dated ahead, on Upkeep or a goal, of any shape, ages no move: Upkeep
// stays held, log-check names the line, a --move after resume holds Upkeep, and the bound still ends it
test('a line dated ahead of the clock ages no move', () => {
  const cases = [
    // B's: the move's own line again, on Upkeep (set aside: the move already holds it)
    ['upkeep-same-move-2099', '2099', (F, X) => ({ id: F.show('upkeep').id, hold: { mode: 'park', fleet: X, move: true, host: 'h', prior: { mode: 'run' } } })],
    // B's (r27): the same on Alpha +7h, set aside while Alpha is on the move (test 5 has what it does after)
    // r29 F2: the owner's pause-shaped line of the move's own op on Upkeep, a mark of another op, a plain run, an undo
    // (a pause's mark, kept once no move holds Upkeep: after resume it puts the op back on Upkeep, and the
    // undo says so, naming the line, which comes out by hand as it says)
    ['upkeep-same-op-pause-2099', '2099', (F, X) => ({ id: F.show('upkeep').id, hold: { mode: 'park', fleet: X } }), true],
    ['upkeep-other-mark-2099', '2099', (F) => ({ id: F.show('upkeep').id, hold: { mode: 'run', fleet: 'f-20261203-000000009', pause: 'park' } }), true],
    ['upkeep-run-2099', '2099', (F) => ({ id: F.show('upkeep').id, hold: { mode: 'run' } })],
    // an undo of the op holding Upkeep, on Upkeep alone, while the goals are on the move (a32 F1: set
    // aside; the kit's undo, which undoes the goals first, is taken whatever its date: test 6), and an
    // undo of another op
    ['upkeep-undo-+7h', '+7h', (F, X) => ({ id: F.show('upkeep').id, hold: { mode: 'run', undoes: X, host: 'h' } })],
    ['upkeep-undo-other-+7h', '+7h', (F) => ({ id: F.show('upkeep').id, hold: { mode: 'run', undoes: 'f-20261203-000000009', host: 'h' } })],
    // A's: a run line carrying move on Beta (set aside by its shape)
    ['beta-run-move-2099', '2099', (F) => ({ id: F.B, hold: { mode: 'run', fleet: 'f-20261203-000000001', move: true } })],
    // a line the fold takes: a new title on Alpha
    ['alpha-title-+7h', '+7h', (F) => ({ id: F.G, title: 'Alpha, renamed' })],
  ];
  for (const [name, when, body, back] of cases) {
    const F = setup(`future-${name}`);
    try {
      const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
      assert.equal(F.upMode(), 'park');
      const at = ahead[when]();
      F.hand('owner', at, body(F, X));
      assert.equal(F.upMode(), 'park', `${name}: a line dated ahead lets no move go`);
      const lc = F.ok(F.old, ['log-check']);
      assert.match(lc, new RegExp(`is dated ${at.replace(/[.]/g, '\\.')}, ahead of this machine's clock`), lc);
      assert.doesNotMatch(lc, /has stood \d+ hours/, lc);
      // the way out of a move is resume, and a --move after it (lines dated now) holds Upkeep
      let saw = '';
      for (let i = 0; i < 3 && !saw; i++) {
        const r0 = F.fleet(['resume']);
        assert.equal(r0.status, 0, r0.err);
        if (/warn: .* back on \S+ by a line dated ahead of this machine's clock/.test(r0.out)) saw = r0.out;
        else if (/nothing to resume/.test(r0.out)) break;
      }
      assert.equal(!!saw, !!back, `${name}: the undo says a line dated ahead puts the op back: ${saw}`);
      if (back) { const dir = path.join(F.old, 'docs/devteam/run/log'); for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(dir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').filter((l) => !l.includes(`"at":"${at}"`)).join('\n')); } }
      F.resumeAll();
      assert.equal(F.upMode(), 'run');
      const r = F.fleet(['drain', '--move']);
      assert.equal(r.status, 0, `${name}: ${r.err}`);
      assert.match(r.out, /Upkeep included \(a move holds it\)/);
      assert.equal(F.upMode(), 'drain', `${name}: a --move that exits 0 holds Upkeep`);
      // and the bound still ends it, read against the clock
      F.shift(6.5);
      assert.equal(F.upMode(), 'run', `${name}: past the bound Upkeep runs`);
    } finally { F.done(); }
  }
});

// F1 (A, r26): a line dated ahead at the end of the supervisor's own file. A --move would date its lines
// after it, so it refuses, writing nothing, naming the line, when the clock passes it, and the owner's
// --move, which works. A pause, an undo and resume write whatever the date (r28/r29 F1)
test('a --move never dates its lines after a line dated ahead in its file; a pause and resume still write', () => {
  const F = setup('future-tail');
  try {
    const at = ahead['+7h']();
    F.hand('supervisor', at, { id: F.B, title: 'Beta, renamed' });
    const n = F.lines().length;
    for (const m of ['park', 'drain']) {
      const r = F.fleet([m, '--move']);
      assert.notEqual(r.status, 0, `${m} --move: ${r.out}`);
      assert.match(r.err, new RegExp(`supervisor-\\d{4}-\\d{2}\\.jsonl:\\d+ \\(${F.B}\\) is dated ${at.replace(/[.]/g, '\\.')}, ahead of this machine's clock`), r.err);
      assert.match(r.err, /Nothing was written\. .*wait 4\d\d minute\(s\), until this machine's clock is within 10 minutes of it/, r.err);
      assert.ok(r.err.includes(`the owner runs fleet ${m} --move --owner`), r.err);
      assert.equal(F.lines().length, n, `${m} --move: nothing written`);
    }
    // a pause and its undo write (their lines dated after the line, so they are taken)
    const p = F.fleet(['park']);
    assert.equal(p.status, 0, p.err);
    assert.equal(F.show(F.G).hold_view?.mode, 'park', 'the pause parks Alpha');
    const u = F.fleet(['unpark']);
    assert.equal(u.status, 0, u.err);
    assert.equal(F.show(F.G).hold_view?.mode ?? 'run', 'run', 'unpark puts Alpha back');
    F.resumeAll();
    // the named way out: the owner's --move, which holds Upkeep
    const r = F.fleet(['drain', '--move', '--owner'], {});
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /Upkeep included \(a move holds it\)/);
    assert.equal(F.upMode(), 'drain', 'the owner\'s --move holds Upkeep');
    F.resumeAll(true);
    assert.equal(F.upMode(), 'run');
  } finally { F.done(); }
});

// F1 (both finals): a line the fold takes, dated ahead, sorts after anything written now: the owner's run
// of Beta dated 2099 would run Beta again after any move's line on it, so the move would hold nothing. A
// --move folds the log with its own lines first and refuses, writing nothing, naming the line; taken out
// by hand, as the refusal says, the --move holds Upkeep
test('a --move that a line dated ahead would undo refuses, and says how', () => {
  const F = setup('future-taken');
  try {
    F.hand('owner', ahead['2099'](), { id: F.B, hold: { mode: 'run' } });
    const n = F.lines().length;
    const r = F.fleet(['park', '--move']);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, /a park --move here would not hold Upkeep: .*1 goal line\(s\) dated ahead of this machine's clock sort after anything written now \(owner-\d{4}-\d{2}\.jsonl:\d+ /, r.err);
    assert.match(r.err, /Nothing was written\. Check this machine's clock \(date -u\); a line written ahead by hand comes out of the live log by hand, then run fleet resume first/);
    assert.equal(F.lines().length, n, 'nothing written');
    assert.equal(F.upMode(), 'run');
    // the way out: the line out by hand, then fleet resume (nothing in force) and the --move
    const dir = path.join(F.old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(dir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').filter((l) => !l.includes('"2099-')).join('\n')); }
    F.resumeAll();
    const m = F.fleet(['park', '--move']);
    assert.equal(m.status, 0, m.err);
    assert.equal(F.upMode(), 'park', 'the --move holds Upkeep');
  } finally { F.done(); }
});

// r28/r29 F1: a log read on a machine whose clock is 15 minutes behind the writer's (every line dated
// ahead): the owner's pause still holds its goals, a move still holds its goals (Upkeep's own move line,
// dated ahead, holds nothing: it runs), and fleet unpark, by the owner and by the supervisor, works
test('a log dated ahead keeps every goal held, and unpark works', () => {
  for (const [who, args] of [['owner pause', ['park', '--owner']], ['supervisor move', ['park', '--move']]]) {
    const F = setup(`future-skew-${who.replace(' ', '-')}`);
    try {
      const r = F.fleet(args, who.startsWith('owner') ? {} : SUP);
      assert.equal(r.status, 0, r.err);
      F.shift(-0.25);
      for (const id of [F.G, F.B]) assert.equal(F.show(id).hold_view?.mode, 'park', `${who}: ${id} stays parked with its lines dated ahead`);
      // (the pause's mark on Upkeep, dated ahead, is kept: the fleet reads parked; a move line on Upkeep
      // dated ahead holds nothing, as at 86102289: Upkeep runs)
      if (who.startsWith('owner')) assert.equal(json(F.ok(F.old, ['hello', '--json'])).fleet.mode, 'park', `${who}: the fleet reads parked`);
      assert.equal(F.upMode(), 'run', `${who}: Upkeep runs`);
      const u = who.startsWith('owner') ? F.fleet(['unpark', '--owner'], {}) : F.fleet(['unpark']);
      assert.equal(u.status, 0, `${who}: unpark: ${u.err}`);
      for (const id of [F.G, F.B]) assert.equal(F.show(id).hold_view?.mode ?? 'run', 'run', `${who}: ${id} runs after unpark`);
    } finally { F.done(); }
  }
});

// A goal's fleet line dated ahead is kept (r28/r29 F1), so after an undo it puts the goal back on the op:
// the undo is written and says so, naming the line; taken out by hand, as it says, resume clears the fleet
test('an undo that a goal line dated ahead puts back says so, and names what clears it', () => {
  const F = setup('future-undo-back');
  try {
    const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
    const at = ahead['+7h']();
    F.hand('owner', at, { id: F.G, hold: { mode: 'park', fleet: X, move: true, host: 'h', prior: { mode: 'run' } } });
    const r = F.fleet(['resume']);
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, new RegExp(`warn: 1 goal\\(s\\) are back on ${X} by a line dated ahead of this machine's clock, which sorts after this undo \\(${F.G} at ${at.replace(/[.]/g, '\\.')}\\)`), r.out);
    assert.match(r.out, /a line written ahead by hand comes out of the live log by hand/);
    assert.equal(F.show(F.G).hold.fleet, X, 'Alpha is back on the op');
    const dir = path.join(F.old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(dir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').filter((l) => !l.includes(`"at":"${at}"`)).join('\n')); }
    F.resumeAll();
    assert.equal(F.show(F.G).hold_view?.mode ?? 'run', 'run');
    const m = F.fleet(['drain', '--move']);
    assert.equal(m.status, 0, m.err);
    assert.equal(F.upMode(), 'drain');
  } finally { F.done(); }
});

// r30/b31 F1: the kit's own undo, dated after a line dated ahead that ends its writer's file, is taken: an
// undo of the op holding Upkeep only ends the move, whatever its date. The move holding Upkeep alone (both
// goals parked by the owner by hand), by either writer, and the move holding the goals too; resume ends
test("the kit's undo ends a move whatever the date of its file's last line, and resume ends", () => {
  for (const [name, mover, undoer, alone] of [['alone-sup', 'sup', 'sup', true], ['alone-owner', 'sup', 'owner', true], ['goals-sup', 'sup', 'sup', false]]) {
    const F = setup(`future-undo-${name}`);
    try {
      const asOwner = (w) => w === 'owner';
      if (alone) for (const id of [F.G, F.B]) F.ok(F.old, ['goal', 'hold', id, 'park', '--owner', '--reason', 'later']);
      const X = opOf(F.fleet(['park', '--move', ...(asOwner(mover) ? ['--owner'] : [])], asOwner(mover) ? {} : SUP).out);
      assert.equal(F.upMode(), 'park');
      // a line dated 7 hours ahead ends the undoing writer's file
      F.hand(asOwner(undoer) ? 'owner' : 'supervisor', ahead['+7h'](), { id: F.G, title: 'Alpha, renamed' });
      const u = F.fleet(['unpark', ...(asOwner(undoer) ? ['--owner'] : [])], asOwner(undoer) ? {} : SUP);
      assert.equal(u.status, 0, `${name}: ${u.err}`);
      assert.doesNotMatch(u.out, /warn:/, `${name}: ${u.out}`);
      const h = F.show('upkeep').hold ?? {};
      assert.equal(F.upMode(), 'run', `${name}: Upkeep runs after the undo`);
      assert.notEqual(h.fleet, X, `${name}: and is off ${X}: ${JSON.stringify(h)}`);
      assert.equal(json(F.ok(F.old, ['hello', '--json'])).fleet.moving, false, `${name}: nothing is moving`);
      assert.match(F.fleet(['resume', ...(asOwner(undoer) ? ['--owner'] : [])], asOwner(undoer) ? {} : SUP).out, /nothing to resume/, `${name}: resume ends`);
      if (alone) for (const id of [F.G, F.B]) assert.equal(F.show(id).hold_view?.mode, 'park', `${name}: the owner's own parks stay`);
    } finally { F.done(); }
  }
});

// b31 minor: a move read as upkeep-move-future (this machine's clock behind the writer's), undone inside
// that window, never comes back as a move's mark on Upkeep once the clock passes its lines
test('a move undone while its lines are dated ahead stays undone once the clock passes them', () => {
  const F = setup('future-undo-window');
  try {
    const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
    F.shift(-0.25);
    assert.equal(F.upMode(), 'run', 'Upkeep\'s move line dated ahead holds nothing');
    const u = F.fleet(['unpark']);
    assert.equal(u.status, 0, u.err);
    F.shift(0.5);
    const h = F.show('upkeep').hold ?? {};
    assert.notEqual(h.fleet, X, `Upkeep carries no mark of ${X}: ${JSON.stringify(h)}`);
    assert.equal(json(F.ok(F.old, ['hello', '--json'])).fleet.moving, false, 'nothing is moving');
    assert.match(F.fleet(['resume']).out, /nothing to resume/);
  } finally { F.done(); }
});

// b33 F1 (Z1, Z2), a34/b35 F1: the owner's move undone by the supervisor's undo dated after the clock (its
// file ended in a line 7 hours or 9 minutes ahead, inside the 10-minute skew too): lines written now sort
// before that undo, so the owner's next --move refuses, writing nothing, naming the lines and when the clock
// passes them, never a resume that finds nothing; run again after exactly the wait it names, the --move holds
// Upkeep for a full 6 hours from its own start, within the old move's bound (Z1) and past it (Z2). b35 F2:
// the same for a move ended by the owner's run of each goal, which carries no undo
test('a --move after a move ended by lines dated ahead refuses until the clock passes them, then starts afresh', () => {
  for (const [name, h, mins, how] of [['z1-7h', 3, 420, 'unpark'], ['z2-7h', 6.5, 420, 'unpark'], ['z1-9m', 3, 9, 'unpark'], ['z2-9m', 6.5, 9, 'unpark'], ['z2-run', 6.5, 420, 'run']]) {
    const F = setup(`future-z-${name}`);
    try {
      const sup = how === 'run';
      const X = opOf(sup ? F.fleet(['park', '--move']).out : F.fleet(['park', '--move', '--owner'], {}).out);
      assert.equal(F.upMode(), 'park');
      F.shift(h);
      F.hand(sup ? 'owner' : 'supervisor', new Date(Date.now() + mins * 60000).toISOString(), { id: F.G, title: 'Alpha, renamed' });
      if (sup) for (const id of [F.G, F.B, 'upkeep']) F.ok(F.old, ['goal', 'hold', id, 'run', '--owner']);
      else { const u = F.fleet(['unpark']); assert.equal(u.status, 0, `${name}: ${u.err}`); }
      assert.equal(F.upMode(), 'run', `${name}: Upkeep runs after the undo`);
      const n = F.lines().length;
      const mv = (m) => (sup ? F.fleet([m, '--move']) : F.fleet([m, '--move', '--owner'], {}));
      let wait = 0;
      for (const m of ['park', 'drain']) {
        const r = mv(m);
        assert.notEqual(r.status, 0, `${name}: ${m} --move: ${r.out}`);
        assert.match(r.err, new RegExp(`the move ${X} was ended by \\d+ line\\(s\\) dated after this machine's clock \\(${sup ? 'owner' : 'supervisor'}-\\d{4}-\\d{2}\\.jsonl:\\d+ at `), `${name}: ${r.err}`);
        const w = /Nothing was written\. .*wait (\d+) minute\(s\), until this machine's clock has passed \S+, then run fleet \w+ --move( --owner)? again/.exec(r.err);
        assert.ok(w, `${name}: ${r.err}`);
        wait = Number(w[1]);
        assert.doesNotMatch(r.err, /run fleet resume first/, `${name}: ${r.err}`);
        assert.equal(F.lines().length, n, `${name}: nothing written`);
      }
      // the wait it names, to the minute: the --move starts afresh, bounded from its own start
      F.shift(wait / 60);
      const r = mv('park');
      assert.equal(r.status, 0, `${name}: ${r.err}`);
      assert.notEqual(opOf(r.out), X);
      assert.equal(F.upMode(), 'park', `${name}: the --move holds Upkeep`);
      F.shift(5.5);
      assert.equal(F.upMode(), 'park', `${name}: 5.5 hours on, it still holds Upkeep (its bound runs from its own start)`);
      F.shift(1);
      assert.equal(F.upMode(), 'run', `${name}: past its own bound Upkeep runs`);
    } finally { F.done(); }
  }
});

// b33 note 3 (M3): the kit's undo on Upkeep, dated ahead, while goals are still on the move (the owner put
// both on it as a drain by hand, so unpark undoes only Upkeep) is set aside, and unpark says so, with the
// way out; resume then ends it
test('an undo the log sets aside says so, and resume ends the move', () => {
  const F = setup('future-undo-aside');
  try {
    const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
    for (const id of [F.G, F.B]) F.hand('owner', new Date().toISOString(), { id, hold: { mode: 'drain', fleet: X, move: true, host: 'h', prior: { mode: 'run' } } });
    assert.equal(F.upMode(), 'park');
    F.hand('supervisor', ahead['+7h'](), { id: F.G, title: 'Alpha, renamed' });
    const u = F.fleet(['unpark']);
    assert.equal(u.status, 0, u.err);
    assert.match(u.out, new RegExp(`warn: the undo written for Upkeep was set aside, so it is still on ${X}: .*can't take Upkeep off the move ${X} holding it while a goal is still on that move.*Run fleet resume until it says nothing to resume`), u.out);
    assert.equal(F.upMode(), 'park', 'Upkeep stays held with the goals on the move');
    F.resumeAll();
    assert.equal(F.upMode(), 'run');
    for (const id of [F.G, F.B]) assert.equal(F.show(id).hold_view?.mode ?? 'run', 'run');
  } finally { F.done(); }
});

// b33 note 1 and a32 note 1: a park move made over a drain pause, read as upkeep-move-future (its lines 15
// minutes ahead), undone by the same writer: Upkeep's undo puts back the drain pause's marker, so once the
// clock passes, the fleet is only drained, not moving. Undone by the other writer, whose undo sorts before
// the move line, unpark says so rather than claim Upkeep is undone
test('an undo of a move line dated ahead puts back its marker, and says when it sorts before it', () => {
  const F = setup('future-undo-marker');
  try {
    const D = opOf(F.ok(F.old, ['fleet', 'drain'], SUP));
    const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
    assert.notEqual(D, X);
    F.shift(-0.25);
    const u = F.fleet(['unpark']);
    assert.equal(u.status, 0, u.err);
    assert.match(u.out, new RegExp(`Upkeep → run \\(its move line dated ahead, undone for when the clock passes it, back under ${D}'s drain\\)`), u.out);
    F.shift(0.5);
    const h = F.show('upkeep').hold ?? {};
    assert.equal(h.fleet, D, `Upkeep carries the drain pause's marker: ${JSON.stringify(h)}`);
    assert.ok(!h.move, `and no move: ${JSON.stringify(h)}`);
    const fl = json(F.ok(F.old, ['hello', '--json'])).fleet;
    assert.equal(fl.moving, false, 'nothing is moving');
    assert.equal(fl.mode, 'drain', 'the fleet is drained');
    F.resumeAll();
    assert.equal(F.upMode(), 'run');
  } finally { F.done(); }
  const G = setup('future-undo-cross');
  try {
    const X = opOf(G.fleet(['park', '--move', '--owner'], {}).out);
    G.shift(-0.25);
    const u = G.fleet(['unpark']);
    assert.equal(u.status, 0, u.err);
    assert.doesNotMatch(u.out, /Upkeep → run \(its move line dated ahead/, u.out);
    assert.match(u.out, new RegExp(`warn: Upkeep's move line for ${X} \\(owner-\\d{4}-\\d{2}\\.jsonl:\\d+, [^)]+\\) is dated ahead of this machine's clock and sorts after this undo`), u.out);
  } finally { G.done(); }
});

// b35 note 1: the supervisor's pause written after the owner's undo dated ahead (the owner's file ended in a
// line 7 hours ahead) sorts before that undo, so the log sets it aside: the pause still writes, and says so
test('a pause the log sets aside says so', () => {
  const F = setup('future-pause-aside');
  try {
    F.fleet(['park', '--move', '--owner'], {});
    F.hand('owner', ahead['+7h'](), { id: F.G, title: 'Alpha, renamed' });
    const u = F.fleet(['unpark', '--owner'], {});
    assert.equal(u.status, 0, u.err);
    const p = F.fleet(['park']);
    assert.equal(p.status, 0, p.err);
    assert.match(p.out, /warn: the line written for \S+ \([^)]+\) was set aside, so it changed nothing: .*run this again once the clock has passed it/, p.out);
  } finally { F.done(); }
});
