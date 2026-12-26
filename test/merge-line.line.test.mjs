// The merge line: who waits in it, its place, its stall, and what it costs to ask.
// Its fleet and helpers are in ./lib/merge-line-fixture.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { gitShim, json, write } from './lib/kit.mjs';
import { kitFns } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { MIN, F, old, ok, g, SUP, sup, gd, G, RUN, sv, W, add, phase, ask, tell, on, put, commit, final, main, world, movesNow, move, metrics, said, statusOf, SEVEN, inLine, H } from './lib/merge-line-fixture.mjs';

test('seven approved, no merge request, a landing an hour ago: all wait to merge, no finding, the goal waits; with 3 h and no landing, one finding and the goal is stalled', () => {
  world(SEVEN);
  let ms = movesNow();
  assert.deepEqual(SEVEN.map((t) => [move(t.id, ms).move, move(t.id, ms).flag, move(t.id, ms).via]), SEVEN.map(() => ['merge-line', 'waiting', null]));
  assert.equal(move('ch-03-c', ms).words, 'Waiting to merge: 3 of 7 approved in merge-line');
  assert.equal(ms.get(`goal:${G}`).flag, 'waiting');
  assert.deepEqual(said(), []);
  assert.match(statusOf('ch-03-c'), /\[awaiting-word, 480m WAITING TO MERGE: 3 of 7, last landing 60 min ago\]/);

  world(SEVEN, 3 * H + 5 * MIN);
  ms = movesNow();
  assert.deepEqual(SEVEN.map((t) => [move(t.id, ms).flag, move(t.id, ms).via]), SEVEN.map((t, i) => ['stalled', i ? 'ticket:ch-01-a' : null]));
  assert.equal(ms.get(`goal:${G}`).flag, 'stalled');
  const m = metrics();
  assert.deepEqual(said(m), ['move-stalled ticket:ch-01-a merge-line:']);
  const f = m.findings.find((x) => x.kind === 'move-stalled');
  assert.equal(f.severity, 'high');
  assert.match(f.detail, /7 approved tickets wait to merge in merge-line and none has landed for 3 h/);
  ok(old, ['ack', 'move-stalled', 'ticket:ch-01-a merge-line:', '--reason', 'main is red', '--next', 'fix main', '--by', new Date(Date.now() + 5 * H).toISOString()], SUP);
  assert.deepEqual(said(), [], 'set aside, and no per-ticket finding comes back');
});

test('a ticket whose PR was just updated (main merged in cleanly, its delta final still pending) stays in line', () => {
  world(SEVEN.slice(0, 2));
  main([{ files: { 'other.txt': 'main moved\n' }, ago: 20 * MIN }]);
  on('ch-01-a');
  gd(['merge', '-q', '--no-ff', '-m', 'merge main', 'refs/remotes/origin/main'], W, 10 * MIN);
  // as gh pr update-branch leaves it: origin's tip moved, the worker's branch not yet
  put('ch-01-a', ['remotes/origin']);
  assert.equal(move('ch-01-a').words, 'Waiting to merge: 1 of 2 approved in merge-line');
  put('ch-01-a');
  phase('ch-01-a', 'final-review', 5 * MIN);
  const ms = movesNow();
  assert.deepEqual([move('ch-01-a', ms).flag, move('ch-01-a', ms).words], ['waiting', 'Waiting to merge: 1 of 2 approved in merge-line']);
  assert.deepEqual(said(), []);
});

test('a conflict fix drops it out of line until its delta final approves; its place stays its first approval\'s', () => {
  world(SEVEN.slice(0, 3));
  main([{ files: { 'ch-01-a/a.txt': 'main\n' }, ago: 20 * MIN }]);
  on('ch-01-a');
  assert.throws(() => gd(['merge', '-q', '--no-ff', '-m', 'merge main', 'refs/remotes/origin/main'], W, 10 * MIN));
  commit({ 'ch-01-a/a.txt': 'both\n' }, 10 * MIN, 'merge main');
  put('ch-01-a');
  let ms = movesNow();
  assert.equal(move('ch-01-a', ms).move, 'give-word');
  assert.equal(move('ch-02-b', ms).words, 'Waiting to merge: 1 of 2 approved in merge-line');
  final('ch-01-a', '2', 5 * MIN);
  assert.equal(move('ch-01-a').words, 'Waiting to merge: 1 of 3 approved in merge-line');
});

test('a detail question on a ticket in line leaves it in line (PR #961 round 24, AS1): it holds nothing up', () => {
  const two = SEVEN.slice(0, 2);
  const X = 'ch-01-a';
  world(two);
  sup(['ask', '--stake', '1', '--urgency', '1', '--detail', '--ticket', X, '--question', 'Should the button read "Save" or "Store"?', '--recommendation', 'Save', '--options', 'Save', 'Store']);
  const ms = movesNow();
  assert.deepEqual(two.map((t) => [move(t.id, ms).move, move(t.id, ms).flag]), [['merge-line', 'waiting'], ['merge-line', 'waiting']], 'both still wait to merge');
  assert.equal(move(X, ms).words, 'Waiting to merge: 1 of 2 approved in merge-line');
  assert.deepEqual(said(), [], 'no give-word owed, no waiting-on-supervisor');
  assert.match(statusOf(X), /WAITING TO MERGE: 1 of 2/);
  assert.doesNotMatch(statusOf(X), /WAITING ON SUPERVISOR/);
  // the control: an ordinary question on its ticket still takes it out
  world(two);
  sup(['ask', '--question', 'Which colour?', '--recommendation', 'Blue', '--ticket', X]);
  assert.ok(!inLine(X), 'an ordinary question about it holds it');
});

test('a reply of info ("queued") keeps it in line; after a ruling, a new approval or a new request puts it back', () => {
  const X = 'ch-01-a';
  world(SEVEN.slice(0, 2));
  const m = ask(X, 4 * H);
  tell(X, 'info', 3 * H, m);
  assert.equal(move(X).move, 'merge-line');
  tell(X, 'ruling', 2 * H);
  assert.equal(move(X).move, 'give-word');
  ask(X, H);
  assert.equal(move(X).move, 'merge-line', 'a new request');
  tell(X, 'ruling', 50 * MIN);
  assert.equal(move(X).move, 'give-word');
  final(X, '2', 40 * MIN);
  assert.equal(move(X).move, 'merge-line', 'a delta final, no request');
});

test('alone in line: owed 60 min after the last landing or its approval, whichever is later', () => {
  world([SEVEN[0]], 50 * MIN);
  assert.deepEqual([move('ch-01-a').move, move('ch-01-a').flag], ['merge-it', null]);
  assert.deepEqual(said(), []);
  assert.match(statusOf('ch-01-a'), /WAITING ON SUPERVISOR TO MERGE\]/);
  world([SEVEN[0]], 65 * MIN);
  assert.deepEqual(said(), ['move-owed ticket:ch-01-a merge-it:']);
  world([{ id: 'ch-01-a', ago: 50 * MIN, phaseAgo: 5 * H }], 20 * H);
  assert.deepEqual(said(), [], 'approved 50 min ago');
  world([{ id: 'ch-01-a', ago: 65 * MIN }], null);
  final('ch-01-a', '2', 5 * MIN);
  ask('ch-01-a', 2 * MIN);
  assert.deepEqual(said(), ['move-owed ticket:ch-01-a merge-it:'], 'a delta final and a new request restart nothing');
  world([{ id: 'ch-01-a', ago: 3 * H }], 5 * H);
  final('ch-01-a', '2', 2 * H, { verdict: 'CHANGES' });
  final('ch-01-a', '3', 30 * MIN);
  assert.deepEqual(said(), [], 'a CHANGES since: counted from the approval after it');
});

test('24 h after its finals first approved it, it leaves even a moving line and reads as today: no delta final, CHANGES, ruling or request restarts that', () => {
  const X = 'ch-01-a';
  world([{ id: X, ago: 25 * H }, SEVEN[1], SEVEN[2]], 10 * MIN);
  const today = () => { const ms = movesNow(); assert.deepEqual([move(X, ms).move, move(X, ms).flag, move('ch-02-b', ms).words], ['give-word', 'stalled', 'Waiting to merge: 1 of 2 approved in merge-line']); };
  today();
  assert.deepEqual(said(), [`move-stalled ticket:${X} give-word:`, `waiting-on-supervisor ${X}`]);
  assert.match(statusOf(X), /WAITING ON SUPERVISOR\]/);
  final(X, '2', 3 * H);
  today();
  final(X, '3', 2 * H, { verdict: 'CHANGES' });
  final(X, '4', H);
  today();
  tell(X, 'ruling', 30 * MIN);
  ask(X, 20 * MIN);
  assert.equal(move(X).move, 'give-word');
  // the other way: reviews that began over 24 h ago but first approved it, as a whole, 2 h ago
  world([{ id: X, ago: 30 * H, final: false }, SEVEN[1]], 10 * MIN);
  final(X, '1', 29 * H);
  final(X, '1b', 28 * H, { verdict: 'CHANGES' });
  add(sv, { id: X, type: 'ticket', op: 'set', by: 'supervisor', risk: 'high' }, 27 * H);
  final(X, '2b', 2 * H);
  assert.equal(move(X).move, 'merge-line');
  // one track approving while another says CHANGES is no approval: its 24 h start at the whole's
  world([{ id: X, ago: 30 * H, final: false }, SEVEN[1]], 10 * MIN);
  final(X, '1', 29 * H, { verdict: 'CHANGES' });
  final(X, '1b', 28 * H);
  final(X, '2', 2 * H);
  assert.equal(move(X).move, 'merge-line');
});

test('a review record with a future author date counts at its true time: the line still stops at 3 h and the ticket still leaves at 24 h', () => {
  // as an agent's GIT_AUTHOR_DATE, clock skew or a hand edit leaves it: authored two days ahead, committed `ago` back
  const skewed = (id, name, ago) => {
    on(id);
    write(path.join(W, `docs/devteam/project/tickets/${id}/reviews/final-${name}.md`), `# Final\n\n- Reviewer: r-${name}\n\n| ID | Severity | Finding | Disposition |\n|---|---|---|---|\n\nVerdict: APPROVE ${g(['rev-parse', 'HEAD'], W)}\n`);
    g(['add', '-A'], W);
    execFileSync('git', ['commit', '-qm', `${id}: final ${name}`], { cwd: W, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: new Date(Date.now() + 48 * H).toISOString(), GIT_COMMITTER_DATE: new Date(Date.now() - ago).toISOString() } });
    put(id);
  };
  world([{ ...SEVEN[0], final: false }, { ...SEVEN[1], final: false }], 5 * H);
  skewed('ch-01-a', '1', 4 * H);
  skewed('ch-02-b', '1', 4 * H);
  const ms = movesNow();
  assert.deepEqual([move('ch-01-a', ms).flag, move('ch-02-b', ms).via], ['stalled', 'ticket:ch-01-a']);
  assert.deepEqual(said(), ['move-stalled ticket:ch-01-a merge-line:']);
  const X = 'ch-01-a';
  world([{ id: X, ago: 25 * H, final: false }, { ...SEVEN[1], final: false }], 10 * MIN);
  skewed(X, '1', 25 * H);
  skewed('ch-02-b', '1', 2 * H);
  assert.deepEqual([move(X).move, move('ch-02-b').move], ['give-word', 'merge-it']);
});

test('silent in final-review with its window gone: in line, no stale-worker; wait doesn\'t say its request again', () => {
  world([{ ...SEVEN[0], phase: 'final-review' }, SEVEN[1]]);
  assert.deepEqual(said(), [], 'silent for hours with no request: no stale-worker');
  const m = ask('ch-01-a', 2 * H);
  const b = ask('ch-08-x', 2 * H, 'blocked');
  const got = metrics();
  assert.deepEqual(said(got), [`unanswered-message ${b}`]);
  assert.deepEqual(got.messages.in_merge_line, [m]);
  assert.match(statusOf('ch-01-a'), /\[final-review, 120m WAITING TO MERGE: 1 of 2/);
  const r = spawnSync(process.execPath, [path.join(old, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '0.05'], { cwd: old, env: { ...F.env(SUP), DEVTEAM_TEST_WAIT_CYCLE_MS: '1000' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`still owed: ${b}`));
  assert.ok(!r.stdout.includes(`still owed: ${m}`), r.stdout);
});

test('a cached merge line stalls 3 h after its clock, so the watchdog still wakes a supervisor that stopped', () => {
  const { moveFlag } = kitFns(path.join(old, 'docs/devteam'), ['moveFlag'], { Date }, ['MERGE_LINE_STOPPED_MS']);
  world(SEVEN, 2 * H);
  metrics();
  const m = json(cliRead(fs.readFileSync, fs, path.join(RUN, 'cache/next-moves.json'), 'utf8')).moves.find((x) => x.subject === `goal:${G}`);
  assert.deepEqual([m.move, moveFlag(m).flag], ['merge-line', 'waiting']);
  assert.equal(moveFlag({ ...m, since: new Date(Date.parse(m.since) - 65 * MIN).toISOString() }).flag, 'stalled');
});

test('once its answers are kept, a line of seven costs metrics and status no git call', () => {
  world(SEVEN);
  const spy = gitShim(F);
  const count = (cmd) => { spy.reset(); ok(old, [cmd], { ...SUP, ...spy.env }); return spy.calls().split('\n').filter(Boolean).sort(); };
  for (const cmd of ['metrics', 'status']) { ok(old, [cmd], SUP); }
  const warm = { metrics: count('metrics'), status: count('status') };
  assert.ok(warm.metrics.length > 0, 'the spy sees git');
  assert.ok(inLine('ch-07-g'));
  for (const t of SEVEN) phase(t.id, 'verify', MIN);
  for (const cmd of ['metrics', 'status']) assert.deepEqual(warm[cmd], count(cmd), `${cmd}: the same calls as with no line`);
});
