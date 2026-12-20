// The --move guard from a move (review 18 F2): a move, a goal run mid-move (Upkeep let go, the move's
// mark kept on it), the fleet paused again, then goals run mid-op, goals holding themselves, park and
// drain, the supervisor and the owner: a --move that exits 0 is always a real move holding Upkeep; one
// that can't be refuses and writes nothing. Split from upkeep-move-matrix.test.mjs for CI's file limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, line, monoFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };

function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  const owner = (args) => ok(old, [...args, '--owner']);
  const upkeep = () => json(ok(old, ['goal', 'show', 'upkeep', '--json']));
  const mode = (id) => (id === 'upkeep' ? upkeep().hold_view.mode : json(ok(old, ['goal', 'show', id, '--json'])).hold_view?.mode ?? json(ok(old, ['goal', 'show', id, '--json'])).hold?.mode ?? 'run');
  const status = () => run(old, ['fleet', 'status', '--no-fetch'], SUP);
  return { ...F, G, lines, owner, upkeep, mode, status, logDir };
}

test('from a move let go mid-move and a pause again, every --move that succeeds holds Upkeep; one that cannot refuses and writes nothing', () => {
  const F = setup('move-matrix-moves');
  const { old, run, ok, G } = F;
  try {
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    const C = F.owner(['goal', 'add', '--title', 'Gamma']).split('\n')[0].trim();
    // the log as it stands now, put back before each case
    const base = new Map(fs.readdirSync(F.logDir).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(F.logDir, f))]));
    const reset = () => { for (const f of fs.readdirSync(F.logDir)) if (!base.has(f)) fs.rmSync(path.join(F.logDir, f)); for (const [f, b] of base) fs.writeFileSync(path.join(F.logDir, f), b); };
    let refused = 0, moved = 0, aged = 0, undone = 0, staleHeld = 0;
    // time passing (review 20/21): the whole log moved back past the 6-hour bound, between the ops in
    // force and the --move, in a third of the cases
    const advance = (h) => { for (const f of fs.readdirSync(F.logDir).filter((x) => x.endsWith('.jsonl'))) { const p = path.join(F.logDir, f); fs.writeFileSync(p, cliRead(fs.readFileSync, fs, p, 'utf8').split('\n').map((l) => { if (!l.trim()) return l; const o = JSON.parse(l); if (o.at) o.at = new Date(Date.parse(o.at) - h * 3600000).toISOString(); return JSON.stringify(o); }).join('\n')); } };
    const priors = ['park --move/run/park', 'drain --move/run/drain', 'park --move/run/drain', 'drain --move/run/park'];
    let n = 0;
    for (const prior of priors) {
      for (const ran of [false, true]) {
        for (const self of ['none', 'drain', 'park']) {
          for (const mode of ['park', 'drain']) {
            reset();
            // the supervisor's or the owner's, mixed over the cases
            const owner = (n++ >> 1) % 2 === 1;
            const old6 = n % 3 === 2;
            const tag = `${prior} / ran ${ran} / self ${self}${old6 ? ' / 6.5h later' : ''} / undo ${['none', 'goal', 'upkeep'][Math.floor(n / 3) % 3]} / ${mode} --move by ${owner ? 'owner' : 'supervisor'}`;
            let firstOp = null;
            if (prior.includes('/')) {
              const [a, , c] = prior.split('/');
              firstOp = /\((f-\d{8}-\d{9})\)/.exec(ok(old, ['fleet', ...a.split(' ')], SUP))?.[1];
              F.owner(['goal', 'hold', B, 'run']);
              const again = run(old, ['fleet', c], SUP);
              assert.equal(again.status, 0, `${tag}: ${again.err}`);
            } else if (prior !== 'none') firstOp = /\((f-\d{8}-\d{9})\)/.exec(ok(old, ['fleet', ...prior.split(' ')], SUP))?.[1];
            if (old6) { advance(6.5); aged++; }
            // reviews 22/23: in two thirds of the cases, a hand undo line on one goal (Alpha or Beta) or on
            // Upkeep alone, by this case's writer, taking it off the op it stands on: that ends no chain
            // while the op stands anywhere else (Beta or Upkeep, at least, here)
            const undo = ['none', 'goal', 'upkeep'][Math.floor(n / 3) % 3];
            if (undo !== 'none') {
              const id = undo === 'upkeep' ? F.upkeep().id : [G, B][n % 2];
              const h = (undo === 'upkeep' ? F.upkeep() : json(ok(old, ['goal', 'show', id, '--json']))).hold ?? {};
              const by = owner ? 'owner' : 'supervisor';
              if (id && h.fleet) { fs.appendFileSync(path.join(F.logDir, `${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), line({ id, type: 'goal', op: 'set', at: new Date().toISOString(), by, ...(owner ? { channel: 'cli' } : {}), hold: { mode: 'run', undoes: h.fleet, host: 'h' } })); undone++; }
            }
            if (ran) F.owner(['goal', 'hold', G, 'run']);
            if (self !== 'none') F.owner(['goal', 'hold', C, self, '--reason', 'by hand']);
            const X = prior.includes('--move') ? firstOp : null;
            const stillOn = !!X && [G, B, C, 'upkeep'].some((id) => { const h = json(ok(old, ['goal', 'show', id, '--json'])).hold ?? {}; return (h.fleet === X && h.move && !h.undoes) || h.prior?.fleet === X; });
            const before = F.lines().length;
            const ignored = () => ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
            const ignoredBefore = ignored();
            const r = owner ? run(old, ['fleet', mode, '--move', '--owner']) : run(old, ['fleet', mode, '--move'], SUP);
            // a move 6.5 hours old that some hold still names as a move (a goal or Upkeep on it, or a pause
            // made over it): its chain is past the bound, so no --move holds
            if (old6 && X && stillOn) staleHeld++;
            if (old6 && X && stillOn) assert.notEqual(r.status, 0, `${tag}: the chain is past the bound\n${r.out}`);
            if (r.status !== 0) {
              refused++;
              assert.equal(F.lines().length, before, `${tag}: a refusal writes nothing: ${r.err}`);
              assert.match(r.err, /fleet resume first|fleet un(park|drain) first/, `${tag}: names the way out`);
              continue;
            }
            moved++;
            assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true, `${tag}: moving\n${r.out}`);
            assert.notEqual(F.mode('upkeep'), 'run', `${tag}: the move holds Upkeep\n${r.out}\n${JSON.stringify(F.upkeep().hold)}`);
            if (self !== 'none') assert.equal(json(ok(old, ['goal', 'show', C, '--json'])).hold.fleet ?? null, null, `${tag}: the self-held goal is left as it is`);
            assert.deepEqual(ignored().filter((l) => !ignoredBefore.includes(l)), [], `${tag}: the fold takes every line the move wrote`);
          }
        }
      }
    }
    assert.ok(undone > 0 && aged > 0 && staleHeld > 0, `${undone} undone, ${aged} aged, ${staleHeld} past the bound with the move still held`);
    console.log(`matrix: ${n} cases, ${moved} moved, ${refused} refused, ${aged} aged, ${undone} hand undo lines, ${staleHeld} refused past the bound`);
    assert.ok(moved > 0, `${moved} moved, ${refused} refused`);
  } finally { F.done(); }
});
