import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { sessionOf, write } from './lib/kit.mjs';
import { planCapFixture } from './lib/plan-cap-fixture.mjs';

// quality.md §3, Passes: a plan landed under the supervisor's ruling at the pass cap, then the owner
// corrects that ruling. Main's validate only warns, metrics raises plan-ruling-corrected (high), and the
// supervisor holds one honest re-review move per state of the planner, each run as offered; after the
// correction only passes numbered above the highest there was then count, whatever history does to the
// records; a real re-land repairs it. Every moves --json here is held to next-move@1.
test('a corrected ruling: the re-review move, the floor, and the re-land', () => {
  const { F, PL, wt, commit, rec, reviews, refused, tick, decide, moves, FORGE, runMove, planned } = planCapFixture('capcorrected');
  try {
    // passes 1 to 3 at CHANGES, the fixes, then the plan lands under the ruling merge --plan --rule writes
    for (const n of [1, 2, 3]) reviews(n, planned, [['GC1', 'Important']], [['DC1', 'Important']]);
    commit('reviews 1-3');
    F.ok(wt, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC1, DC1 fixed"}'], PL);
    commit('revision 4');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], wt);
    F.sup(['merge', '--plan', 'cards', '--rule', ...FORGE]);
    const rule = JSON.parse(F.sup(['log', '--type', 'act', '--json'])).filter((x) => x.class === 'approve-feature-plan').pop().ruling;
    assert.match(rule ?? '', /^d-/, 'landed under the ruling --rule wrote');
    F.g(['fetch', '-q', 'origin'], F.old);
    F.g(['merge', '-q', '--ff-only', 'origin/main'], F.old);
    assert.equal(F.run(F.old, ['validate'], F.SUP).status, 0, 'main\'s validate reads the act\'s ruling');

    // the owner corrects the ruling after it landed: main's validate only warns, metrics raises
    // plan-ruling-corrected, and the supervisor holds the re-review, one honest move per planner state
    F.owner(['correct', rule, '--reason', 'that plan needed its fourth pass']);
    const vc = F.run(F.old, ['validate'], F.SUP);
    assert.equal(vc.status, 0, `a corrected landed ruling refuses nothing: ${vc.out}\n${vc.err}`);
    assert.match(vc.out, /warning: feature cards: the latest graph review is not APPROVE; d-\S+ was corrected/, vc.out);
    assert.match(F.sup(['metrics', '--json']), /"kind":\s*"plan-ruling-corrected"[^}]*"severity":\s*"high"|"severity":\s*"high"[^}]*"kind":\s*"plan-ruling-corrected"/, 'the high finding');
    assert.match(F.sup(['status']), /plan +plan-cards  landed under ruling d-\S+, which the owner corrected; next: .*Re-review plan-cards/, 'status names it and its move');
    const rr = () => moves().filter((m) => m.move === 're-review-plan');
    const rm = rr()[0];
    assert.match(rm.subject, /^record:a-\S+$/);
    assert.deepEqual(rm.ref, { kind: 'a', id: rm.subject.slice('record:'.length) });
    assert.deepEqual(moves().filter((m) => m.subject === `record:${rule}`), [], 'no repair-correction move beside the re-review');
    // the fixture is this move, its ids and times aside
    const fx = JSON.parse(fs.readFileSync(new URL('./fixtures/next-moves/ruling-corrected.json', import.meta.url), 'utf8')).moves[0];
    const plainMove = (m) => ({ ...m, subject: 'record:a', ref: { ...m.ref, id: 'a' }, since: 't', words: m.words.replace(/\(d-\S+\)$/, '(d)'), command: m.command.replace(/\bd-\S+,/, 'd,').replace(/ --re m-\S+$/, '') });
    assert.deepEqual(plainMove(rm), plainMove(fx));
    const tmux = (args) => spawnSync('tmux', args, { env: F.env({}), encoding: 'utf8' });
    const tses = sessionOf(F.old, 'capcorrected');
    const TELL = `send plan-cards "the owner corrected ruling ${rule}, which plan-cards landed under: re-review the plan (quality.md §3)" --kind ruling`;
    const planWin = (cmd) => { tmux(['kill-window', '-t', `${tses}:plan-cards`]); assert.equal(tmux(['new-window', '-d', '-t', tses, '-n', 'plan-cards', cmd]).status, 0); };
    // no window: a planner started, then told
    assert.equal(rm.command, `planner cards, then ${TELL}`, 'no window: started, then told');
    assert.equal(tmux(['new-session', '-d', '-s', tses, '-n', 'keep', 'sleep 600']).status, 0);
    try {
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL}`], 'exited: resumed, then told');
      planWin('sleep 600');
      const live = rr();
      assert.deepEqual(live.map((m) => [m.holder, m.command]), [['supervisor', TELL]], 'live from before: told');
      runMove(live[0], `the owner corrected ruling ${rule}, which plan-cards landed under: re-review the plan (quality.md §3)`);
      assert.deepEqual(rr().map((m) => [m.holder, m.command]), [['planner', null]], 'told: waiting on the planner');
      assert.match(rr()[0].words, /told \(m-\S+\), the planner re-reviews it/);
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL}`], 'exited after being told: resumed, then told');
    } finally { tmux(['kill-session', '-t', tses]); }

    // the re-review: after a correction only passes numbered above those there were then count
    F.g(['worktree', 'remove', '--force', wt], F.old);
    const w3 = path.join(F.base, 'replan-cards');
    F.g(['worktree', 'add', '-q', '-B', 'plan/cards', w3, 'origin/main'], F.old);
    const c3 = (msg) => { F.g(['add', '-A'], w3); F.g(['commit', '-qm', msg], w3); return F.g(['rev-parse', 'HEAD'], w3); };
    const gate3 = (r) => { F.g(['push', '-q', '-f', 'origin', 'plan/cards'], w3); const x = F.run(F.old, ['check-pr', '--head-ref', 'plan/cards', '--sha', F.g(['rev-parse', 'HEAD'], w3), '--title', 'plan-cards: cards', '--ruling', r], F.SUP); return { status: x.status, said: `${x.out}\n${x.err}` }; };
    const pass = (n, sha) => {
      write(path.join(w3, `docs/devteam/project/reviews/cards/graph-${n}.md`), rec(sha, 'CHANGES', [['GC9', 'Important']]));
      write(path.join(w3, `docs/devteam/project/reviews/self-serve-billing/design-${n}.md`), rec(sha, 'CHANGES', [['DC9', 'Important']]));
    };
    tick();
    F.ok(w3, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"re-planned after the correction"}'], PL);
    const re = c3('re-plan cards');
    // a commit on plan/cards since the correction is the re-review under way only while its planner runs
    assert.deepEqual(rr().map((m) => m.command), [`planner cards, then ${TELL}`], 'a commit, no planner: started, then told');
    assert.equal(tmux(['new-session', '-d', '-s', tses, '-n', 'keep', 'sleep 600']).status, 0);
    try {
      planWin('sleep 600');
      assert.deepEqual(rr(), [], 'a commit and a running planner: under way');
      assert.equal(moves().filter((m) => m.subject === 'planner:cards').length, 1, 'the re-review planner has its one move');
      planWin('sh');
      assert.deepEqual(rr().map((m) => m.command), [`planner cards --resume, then ${TELL}`], 'a commit, then the planner exited: resumed, then told');
    } finally { tmux(['kill-session', '-t', tses]); }
    const FLOOR3 = (n) => new RegExp(`the owner corrected a ruling on plan-cards when its passes went up to 3: a new ruling needs three passes numbered above that \\(pass 6 or later\\), and graph-${n}\\.md is pass ${n}`);
    pass(4, re);
    c3('pass 4');
    refused(gate3(decide(`cards: graph-4.md, design-4.md: GC9 and DC9 fixed at ${re.slice(0, 12)}`)), FLOOR3(4), 'a pass 4 after the correction');
    // no history that re-dates the records moves the floor: it is a number the correction recorded
    const kept = F.g(['rev-parse', 'HEAD'], w3);
    for (const [how, make] of [
      ['one new root commit', () => F.g(['reset', '-q', '--hard', F.g(['commit-tree', 'HEAD^{tree}', '-m', 'history re-dated'], w3)], w3)],
      ['a squash onto main', () => { tick(); F.g(['reset', '-q', '--soft', 'origin/main'], w3); c3('plan-cards (squashed)'); }],
    ]) {
      make();
      refused(gate3(decide(`cards: graph-4.md, design-4.md: GC9 and DC9 fixed at ${F.g(['rev-parse', 'HEAD'], w3).slice(0, 12)}`)), FLOOR3(4), `a pass 4 after ${how}`);
      F.g(['reset', '-q', '--hard', kept], w3);
    }
    pass(5, re);
    c3('pass 5');
    pass(6, re);
    c3('pass 6');
    F.ok(w3, ['ticket', 'set', 'card-01-capture', '--json', '{"notes":"GC9, DC9 fixed"}'], PL);
    const fix6 = c3('revision after pass 6').slice(0, 12);
    const r6 = decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`);
    const fresh = gate3(r6);
    assert.equal(fresh.status, 0, `three passes since the correction: ${fresh.said}`);
    // an Owner row at or below the correction's floor is history: it bars nothing (ownerRowsOf). A
    // record added on a second track, pass 2 (a rewrite of a record would void the ruling's commit)
    const at6 = F.g(['rev-parse', 'HEAD'], w3);
    write(path.join(w3, 'docs/devteam/project/reviews/cards/graph-2b.md'), rec(at6, 'APPROVE', [['GO2', 'Owner']]));
    c3('an Owner row in pass 2, below the floor');
    const below = gate3(r6);
    assert.equal(below.status, 0, `an Owner row below the floor: ${below.said}`);
    F.g(['reset', '-q', '--hard', at6], w3);
    // a correction logged before corrections recorded a floor: the highest pass present now
    const snap = F.snapLog();
    const rL = decide(`cards: an older ruling on graph-3.md, fixed at ${re.slice(0, 12)}`);
    F.hand('owner', { type: 'decision', op: 'set', id: rL, corrected: { reason: 'an older log' } }, 0);
    refused(gate3(decide(`cards: graph-6.md, design-6.md: GC9 and DC9 fixed at ${fix6}`)), /when its passes went up to 6: a new ruling needs three passes numbered above that \(pass 9 or later\), and graph-6\.md is pass 6/, 'a correction with no floor recorded');
    F.restoreLog(snap);
    refused(gate3(rule), /d-\S+ was corrected/, 'the corrected ruling stands in for nothing');
    // a real re-land (merge --plan, here on APPROVE) is the corrected ruling's repair: the finding and its moves clear
    tick();
    const top = F.g(['rev-parse', 'HEAD'], w3);
    write(path.join(w3, 'docs/devteam/project/reviews/cards/graph-7.md'), rec(top, 'APPROVE', []));
    write(path.join(w3, 'docs/devteam/project/reviews/self-serve-billing/design-7.md'), rec(top, 'APPROVE', []));
    c3('pass 7 approves');
    F.g(['push', '-q', '-f', 'origin', 'plan/cards'], w3);
    F.sup(['merge', '--plan', 'cards', ...FORGE]);
    // EE F4: the later plan act is the repair; nothing more is stored on the ruling
    assert.equal(JSON.parse(F.sup(['log', '--type', 'decision', '--json'])).find((x) => x.id === rule)?.repaired, undefined, 'no repair stored');
    assert.doesNotMatch(F.sup(['metrics', '--json']), /plan-ruling-corrected/, 'the finding clears');
    assert.deepEqual(moves().filter((m) => m.subject === `record:${rule}` || m.move === 're-review-plan'), [], 'no move left for it');
  } finally { F.done(); }
});
