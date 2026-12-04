// A line dated ahead of the clock never ages a move, and no fleet command dates its own lines after one
// (reviews 26 and 27, F1), with the real 6-hour bound: time passes by moving every log line's at back.
// The fold reads a move's age against the clock, so a line dated 2099 or 7 hours ahead, on Upkeep or a
// goal, taken or set aside, lets no move go; log-check names it. A fleet command whose file ends in such
// a line refuses, writing nothing, and names the other writer's command, which works.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, monoFixture } from './lib/kit.mjs';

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
  const lines = () => files().flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  const shift = (h) => { for (const f of files()) { const p = path.join(logDir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').map((l) => { if (!l.trim()) return l; const o = JSON.parse(l); if (o.at) o.at = new Date(Date.parse(o.at) - h * H).toISOString(); return JSON.stringify(o); }).join('\n')); } };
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
    // B's: the same on Alpha (set aside: a fleet park doesn't change a goal on park)
    ['alpha-same-move-+7h', '+7h', (F, X) => ({ id: F.G, hold: { mode: 'park', fleet: X, move: true, host: 'h', prior: { mode: 'run' } } })],
    // A's: a run line carrying move on Beta (set aside by its shape)
    ['beta-run-move-2099', '2099', (F) => ({ id: F.B, hold: { mode: 'run', fleet: 'f-20261203-000000001', move: true } })],
    // a line the fold takes: a new title on Alpha
    ['alpha-title-+7h', '+7h', (F) => ({ id: F.G, title: 'Alpha, renamed' })],
  ];
  for (const [name, when, body] of cases) {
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

// F1 (A): a line dated ahead at the end of the supervisor's own file. Every fleet command the supervisor
// runs would date its lines after it, so each refuses, writing nothing, and names the owner's command,
// which writes to the owner's file and works: a --move that exits 0 holds Upkeep
test("a fleet command never dates its own lines after a line dated ahead in its file", () => {
  const F = setup('future-tail');
  try {
    const X = opOf(F.ok(F.old, ['fleet', 'park', '--move'], SUP));
    const at = ahead['+7h']();
    F.hand('supervisor', at, { id: F.B, hold: { mode: 'run', fleet: X, move: true } });
    assert.equal(F.upMode(), 'park', 'the line lets no move go');
    const n = F.lines().length;
    for (const [args, named] of [[['resume'], 'fleet resume --owner'], [['unpark'], 'fleet unpark --owner'], [['park', '--move'], 'fleet park --move --owner'], [['drain'], 'fleet drain --owner']]) {
      const r = F.fleet(args);
      assert.notEqual(r.status, 0, `${args.join(' ')}: ${r.out}`);
      assert.match(r.err, new RegExp(`supervisor-\\d{4}-\\d{2}\\.jsonl:\\d+ \\(${F.B}\\) is dated ${at.replace(/[.]/g, '\\.')}, ahead of this machine's clock`), r.err);
      assert.match(r.err, /Nothing was written/);
      assert.ok(r.err.includes(`the owner runs ${named}`), r.err);
      assert.equal(F.lines().length, n, `${args.join(' ')}: nothing written`);
    }
    assert.equal(F.upMode(), 'park');
    // the named way out: the owner's resume, then the owner's --move, which holds Upkeep
    F.resumeAll(true);
    assert.equal(F.upMode(), 'run');
    const r = F.fleet(['drain', '--move', '--owner'], {});
    assert.equal(r.status, 0, r.err);
    assert.match(r.out, /Upkeep included \(a move holds it\)/);
    assert.equal(F.upMode(), 'drain', 'the owner\'s --move holds Upkeep');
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
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(dir, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').split('\n').filter((l) => !l.includes('"2099-')).join('\n')); }
    F.resumeAll();
    const m = F.fleet(['park', '--move']);
    assert.equal(m.status, 0, m.err);
    assert.equal(F.upMode(), 'park', 'the --move holds Upkeep');
  } finally { F.done(); }
});
