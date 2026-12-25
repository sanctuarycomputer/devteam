// The merge line: approved tickets waiting their turn to merge read as waiting to merge, not as stuck.
// A ticket is in its repo's line when its finals approve its head (check-ticket's own test), its phase
// is awaiting-word or final-review, and nothing else holds it: no other open ask, owner question, hold
// or ruling since. No merge-request is needed. A line where no ticket lands for 3 h is stalled, said
// once; a ticket alone in line is owed after the usual 60 min; past 24 h since its finals first
// approved it, it reads as it did before. Real branches and review records, dated back by hand.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fleetFixture, gitShim, json, review, write } from './lib/kit.mjs';
import { homeRecords, readyInHome, recordsFixture } from './lib/multirepo-home-fixture.mjs';
import { kitFns } from './lib/kit-code.mjs';
import { cliRead } from './lib/cli-source.mjs';

const MIN = 60000, H = 60 * MIN;
const F = fleetFixture('merge-line');
after(() => F.done());
const { old, ok, g } = F;
const SUP = { DEVTEAM_ROLE: 'supervisor' };
const sup = (a) => ok(old, a, SUP);
const first = (s) => s.split('\n')[0].trim();
const gd = (args, cwd, ago) => { const d = new Date(Date.now() - ago).toISOString(); return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } }).trim(); };
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:.Z]/g, '').replace('T', '-');

const origin = first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the goal came from']));
const G = first(sup(['goal', 'add', '--title', 'The line', '--outcome', 'it holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin]));
sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
ok(old, ['goal', 'decide', G, 'approve', '--force']);
sup(['feature', 'add', 'line', '--json', JSON.stringify({ title: 'Feature line', goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: 'LINE-S1', text: 'it works', release: 'v1.0.0' }] })]);
const RUN = path.join(old, 'docs/devteam/run');
const LOG = path.join(RUN, 'log');
const base = Object.fromEntries(fs.readdirSync(LOG).map((f) => [f, cliRead(fs.readFileSync, fs, path.join(LOG, f), 'utf8')]));
const sv = Object.keys(base).find((f) => f.startsWith('supervisor'));
const MAIN0 = g(['rev-parse', 'origin/main'], old);
const W = path.join(F.base, 'w');
g(['worktree', 'add', '-q', '--detach', W, MAIN0], old);
let seq = 0;
const add = (f, o, ago) => fs.appendFileSync(path.join(LOG, f), `${JSON.stringify({ v: 1, op: 'new', at: new Date(Date.now() - ago).toISOString(), ...o })}\n`);
const phase = (id, to, ago) => add(`${id}.jsonl`, { id: `h-${stamp(Date.now() - ago + seq++)}-${id}`, type: 'phase', by: id, from: null, to }, ago);
const message = (by, o, ago) => { const id = `m-${stamp(Date.now() - ago + seq++)}-${by}`; add(by === 'supervisor' ? sv : `${by}.jsonl`, { id, type: 'message', by, to: 'supervisor', text: 'a line', re: null, sha: null, ticket: null, ...o }, ago); return id; };
const ask = (id, ago, kind = 'merge-request') => message(id, { kind }, ago);
const tell = (id, kind, ago, re = null) => message('supervisor', { kind, to: id, ticket: id, re }, ago);

// commits on ticket/<id>, each its own kind; the branch is at origin too unless a step says where
const on = (id) => { g(['checkout', '-q', '--detach', `refs/heads/ticket/${id}`], W); };
const put = (id, where = ['heads', 'remotes/origin']) => { for (const r of where) g(['update-ref', `refs/${r}/ticket/${id}`, g(['rev-parse', 'HEAD'], W)], old); };
const commit = (files, ago, msg = 'work') => { for (const [f, t] of Object.entries(files)) write(path.join(W, f), t); g(['add', '-A'], W); gd(['commit', '-qm', msg], W, ago); };
const work = (id, files, ago, where) => { on(id); commit(files, ago); put(id, where); };
// a final review of the branch as it stands: final-<name>.md
function final(id, name, ago, { verdict = 'APPROVE', reviewer = `r-${name}`, finding = '', extra = '' } = {}) {
  on(id);
  commit({ [`docs/devteam/project/tickets/${id}/reviews/final-${name}.md`]: `# Final\n\n- Reviewer: ${reviewer}\n${extra}\n| ID | Severity | Finding | Disposition |\n|---|---|---|---|\n${finding}\nVerdict: ${verdict} ${g(['rev-parse', 'HEAD'], W)}\n` }, ago, `${id}: final ${name}`);
  put(id);
}
// main as of a test: MAIN0, then these commits, each a ticket's landing or plain files
function main(steps) {
  g(['checkout', '-q', '--detach', 'refs/remotes/origin/main'], W);
  for (const s of steps) { for (const [f, t] of Object.entries(s.files ?? {})) write(path.join(W, f), t); g(['add', '-A'], W); gd(['commit', '-q', '--allow-empty', '-m', s.lands ? `${s.lands}: landed` : 'a chore'], W, s.ago); }
  g(['update-ref', 'refs/remotes/origin/main', g(['rev-parse', 'HEAD'], W)], old);
}
const ticket = (id, o = {}, ago = 5 * 24 * H) => add(sv, { id, type: 'ticket', by: 'supervisor', title: `Ticket ${id}`, feature: 'line', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'], ...o }, ago);
const SPEC = '# Spec\n\n## Done when\n\n- it works\n\n## Rulings\n\n';
// a clean world: a landing landed ago back (none when null), then each ticket approved `ago` back
function world(ts, landed = H) {
  for (const f of fs.readdirSync(LOG)) fs.rmSync(path.join(LOG, f));
  for (const [f, t] of Object.entries(base)) fs.writeFileSync(path.join(LOG, f), t);
  fs.rmSync(path.join(RUN, 'cache'), { recursive: true, force: true });
  for (const f of ['wait-owed', 'wait-high', 'wait-since']) fs.rmSync(path.join(RUN, f), { force: true });
  for (const r of g(['for-each-ref', '--format=%(refname)', 'refs/heads/ticket/', 'refs/remotes/origin/ticket/'], old).split('\n').filter(Boolean)) g(['update-ref', '-d', r], old);
  g(['update-ref', 'refs/remotes/origin/main', MAIN0], old);
  if (landed !== null) ticket('ch-90-done');
  if (landed !== null) main([{ lands: 'ch-90-done', ago: landed }]);
  for (const t of ts) {
    ticket(t.id, t.ticket);
    g(['checkout', '-q', '--detach', MAIN0], W);
    commit({ [`${t.id}/a.txt`]: 'one\n', ...(t.spec ? { [`docs/devteam/project/tickets/${t.id}/spec.md`]: SPEC } : {}) }, t.ago + 10 * MIN);
    put(t.id);
    if (t.final !== false) final(t.id, '1', t.ago);
    phase(t.id, t.phase ?? 'awaiting-word', t.phaseAgo ?? t.ago);
  }
}
const movesNow = () => new Map(json(ok(old, ['moves', '--json'], SUP)).moves.map((m) => [m.subject, m]));
const move = (id, ms = movesNow()) => ms.get(`ticket:${id}`);
const metrics = () => json(ok(old, ['metrics', '--json'], SUP));
const KINDS = ['move-owed', 'move-stalled', 'no-next-move', 'waiting-on-supervisor', 'stale-worker', 'unanswered-message'];
const said = (m = metrics()) => m.findings.filter((x) => KINDS.includes(x.kind)).map((x) => `${x.kind} ${x.subject}`).sort();
const statusOf = (id) => ok(old, ['status'], SUP).split('\n').find((l) => l.includes(` ${id} `)) ?? '';
const SEVEN = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x, i) => ({ id: `ch-0${i + 1}-${x}`, ago: (10 - i) * H }));
const inLine = (id, ms) => ['merge-line', 'merge-it'].includes(move(id, ms)?.move);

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

test('out of line, reading as today: each thing that takes a ticket out', () => {
  const two = SEVEN.slice(0, 2);
  const X = 'ch-01-a';
  const cases = {
    'CHANGES in one track': () => final(X, '1b', 2 * H, { verdict: 'CHANGES' }),
    'a blocking finding with no disposition': () => final(X, '2', 2 * H, { finding: '| F1 | Important | x | |\n' }),
    'code pushed since, local only': () => work(X, { [`${X}/a.txt`]: 'two\n' }, H, ['heads']),
    'code pushed since, origin only': () => work(X, { [`${X}/a.txt`]: 'two\n' }, H, ['remotes/origin']),
    'a ruling since the approval': () => tell(X, 'ruling', 2 * H),
    'a ruling since the merge request': () => { const m = ask(X, 3 * H); tell(X, 'ruling', 2 * H, m); },
    'another open ask': () => { ask(X, 3 * H); ask(X, 2 * H, 'design-change'); },
    'phase verify': () => phase(X, 'verify', MIN),
  };
  for (const [why, fn] of Object.entries(cases)) {
    world(two);
    assert.ok(inLine(X), `${why}: in line before it`);
    fn();
    const ms = movesNow();
    assert.ok(!inLine(X, ms), why);
    assert.equal(move('ch-02-b', ms).move, 'merge-it', `${why}: the other is alone in line`);
  }
  world([{ ...two[0], ticket: { risk: 'high' } }, two[1]]);
  assert.equal(move(X).move, 'give-word', 'one final on a high-risk ticket');
  final(X, '1b', 2 * H);
  assert.equal(move(X).move, 'merge-line', 'two different reviewers');
  world(two);
  sup(['ask', '--question', 'Which colour?', '--recommendation', 'Blue', '--blocks', X]);
  let ms = movesNow();
  assert.deepEqual([move(X, ms).move, move('ch-02-b', ms).move], ['answer-question', 'merge-it'], 'an owner question');
  world(two);
  add(sv, { id: X, type: 'ticket', op: 'set', by: 'supervisor', held: 'waits on the vendor' }, H);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move('ch-02-b', ms).move], ['held', 'merge-it'], 'a hold');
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

test('approved with a Minor to fix, fixed, and the supervisor answered "queued": in line however silent, and what depends on it waits; a fix not made or not answered, or a stopped line, is stalled', () => {
  const X = 'ch-01-a', D = 'ch-50-next';
  // final 4 h back, "fix it now" 3 h back, the fix 2 h 50 back; its report, and the supervisor's answer
  const setup = ({ landed = H, fix = 170 * MIN, answer = 'info', by = 'supervisor', others = [{ id: 'ch-02-b', ago: 5 * H }], late = null, broken = false, rule = true, rebase = false, high = false, reapprove = false, badProof = false, fixAuthor = null, editAfter = null, ruleAgain = false, specEdit = null, minor = null } = {}) => {
    world([{ id: X, ago: 4 * H, phase: 'final-review', spec: !!specEdit, ...(high ? { ticket: { risk: 'high' } } : {}) }, ...others], landed);
    if (high) final(X, '1b', 235 * MIN);
    // track b approved again by track a's reviewer: one reviewer where two are needed
    if (reapprove) final(X, '2b', 215 * MIN, { reviewer: 'r-1' });
    if (badProof) final(X, '2', 215 * MIN, { extra: '- Test proof: nonsense\n' });
    // a second pass approving with a Minor to fix now (no disposition yet)
    const rec2 = `docs/devteam/project/tickets/${X}/reviews/final-2.md`;
    if (minor) final(X, '2', 215 * MIN, { finding: '| F1 | Minor | x | |\n' });
    const disposed = minor ? g(['show', `refs/heads/ticket/${X}:${rec2}`], old).replace('| F1 | Minor | x | |', '| F1 | Minor | x | fixed |') + '\n' : null;
    ticket(D, { depends_on: [X] });
    // an Important finding left with no disposition, at the head the finals approved
    if (broken) final(X, '2', 210 * MIN, { finding: '| F1 | Important | x | |\n' });
    if (rule) tell(X, 'ruling', 3 * H);
    // a fix made before the ruling and amended after it: authored before, committed after
    if (fixAuthor) { on(X); write(path.join(W, `${X}/a.txt`), 'two\n'); g(['add', '-A'], W); execFileSync('git', ['commit', '-qm', 'fix'], { cwd: W, env: { ...process.env, GIT_AUTHOR_DATE: new Date(Date.now() - fixAuthor).toISOString(), GIT_COMMITTER_DATE: new Date(Date.now() - fix).toISOString() } }); put(X); }
    else if (minor === 'with') work(X, { [`${X}/a.txt`]: 'two\n', [rec2]: disposed }, fix);
    else if (fix) work(X, { [`${X}/a.txt`]: 'two\n' }, fix);
    // the Minor disposed after the fix (dispose writes its Disposition cell), or a test proof committed after it
    if (minor === 'after') work(X, { [rec2]: disposed }, 169 * MIN);
    if (minor === 'verification') work(X, { [`docs/devteam/project/tickets/${X}/verification.md`]: '| Done-when | Command | Result |\n|---|---|---|\n| it works | t | pass |\n' }, 169 * MIN);
    if (minor === 'proof') work(X, { [`docs/devteam/project/tickets/${X}/reviews/proofs/20261209T080000000Z-0123456789ab.json`]: '{}\n' }, 169 * MIN);
    // final-1.md edited after the fix: a row with no disposition, or a malformed proof line
    const rec1 = `docs/devteam/project/tickets/${X}/reviews/final-1.md`;
    if (editAfter) { on(X); const text = cliRead(fs.readFileSync, fs, path.join(W, rec1), 'utf8'); commit({ [rec1]: editAfter === 'finding' ? text.replace('|---|---|---|---|\n', '|---|---|---|---|\n| F1 | Important | x | |\n') : text.replace(/(- Reviewer: .*\n)/, '$1- Test proof: nonsense\n') }, 168 * MIN); put(X); }
    if (ruleAgain) tell(X, 'ruling', 167 * MIN);
    // the ruling copied under the spec's Rulings (worker.md §7), before or after the answer; or the spec changed elsewhere
    const spec = `docs/devteam/project/tickets/${X}/spec.md`;
    if (specEdit) { on(X); commit({ [spec]: specEdit === 'other' ? SPEC.replace('- it works', '- it works, and more') : `${SPEC}- fix the Minor now\n` }, specEdit === 'late' ? 100 * MIN : 168 * MIN); put(X); }
    // rebased: its review record carried over, the head it names no longer on the branch
    const rec = `docs/devteam/project/tickets/${X}/reviews/final-1.md`;
    if (rebase) { const text = g(['show', `refs/heads/ticket/${X}:${rec}`], old); g(['checkout', '-q', '--detach', MAIN0], W); commit({ [`${X}/a.txt`]: 'rebased\n', [rec]: `${text}\n` }, 168 * MIN); put(X); }
    const m = message(X, { kind: 'info' }, 165 * MIN);
    if (answer) message(by, { kind: answer, to: X, ticket: X, re: m }, 160 * MIN);
    if (late) work(X, { [`${X}/a.txt`]: 'three\n' }, late);
    const ms = movesNow();
    return { x: move(X, ms), d: move(D, ms) };
  };
  let { x, d } = setup();
  const behind = 'Waiting to merge: 2 of 2 approved in merge-line; its fixes since its finals approved it need a confirm first';
  assert.deepEqual([x.flag, x.words], ['waiting', behind]);
  assert.deepEqual([d.flag, d.rung, d.words], ['waiting', 0, `Waiting behind ${X} (w${behind.slice(1)}): 1 ticket ahead`]);
  assert.deepEqual(said(), []);
  assert.match(statusOf(X), /WAITING TO CONFIRM AND MERGE: 2 of 2/);
  assert.equal(x.command ?? null, null, 'behind others: nothing to run yet');
  // the ruling copied into the spec's Rulings, before the answer or after it: still in line
  // the Minor disposed after the fix or with it, or a test proof or verification.md after it: still in line
  for (const minor of ['after', 'with', 'proof', 'verification']) {
    const s = setup({ minor });
    assert.deepEqual([s.x.flag, s.x.words, s.d.flag], ['waiting', behind, 'waiting'], minor);
  }
  for (const specEdit of ['ruling', 'late']) {
    const s = setup({ specEdit });
    assert.deepEqual([s.x.flag, s.x.words, s.d.flag], ['waiting', behind, 'waiting'], specEdit);
  }
  assert.equal(move(D).flag, 'waiting', 'the same from the kept answer');
  // main merged into its branch after the answer (an update-branch): still in line
  main([{ files: { 'other.txt': 'main moved\n' }, ago: 20 * MIN }]);
  on(X);
  gd(['merge', '-q', '--no-ff', '-m', 'merge main', 'refs/remotes/origin/main'], W, 10 * MIN);
  put(X);
  assert.equal(move(X).words, behind, 'a merge of main is not a new fix');

  // its turn, first in a line of two: confirm and merge, owed after 60 min as one alone is
  ({ x, d } = setup({ landed: 30 * MIN, others: [{ id: 'ch-02-b', ago: 2 * H }] }));
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-it', null, 'waiting']);
  assert.match(x.words, /^Confirm its fixes since its final reviews approved it: have its worker cold-confirm them in a new final pass, then merge it/);
  assert.match(x.command, new RegExp(`^send ${X} "Cold-confirm your fixes.*" --kind ruling$`));
  assert.match(statusOf(X), /WAITING ON SUPERVISOR TO CONFIRM AND MERGE\]/);
  assert.equal(move('ch-02-b').words, 'Waiting to merge: 2 of 2 approved in merge-line');
  assert.deepEqual(said(), []);
  ({ x, d } = setup({ landed: 2 * H, others: [{ id: 'ch-02-b', ago: 2 * H }] }));
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-it', 'owed', 'waiting']);
  assert.deepEqual(said(), [`move-owed ticket:${X} merge-it:`]);

  ({ x, d } = setup({ others: [] }));
  assert.deepEqual([x.move, d.flag], ['merge-it', 'waiting']);
  assert.match(x.words, /^Confirm its fixes since its final reviews approved it: have its worker/);
  // two reviewers on a high-risk ticket, then the fix: in line as well
  ({ x, d } = setup({ others: [], high: true }));
  assert.deepEqual([x.move, d.flag], ['merge-it', 'waiting'], 'high risk, two reviewers');
  assert.match(x.words, /cold-confirm them in a new final pass on both tracks, then merge it$/);
  assert.match(x.command, /in a new final pass on both tracks, then send a merge-request" --kind ruling$/);

  // the line stopped: it has waited behind ch-02-b, approved 5 h back, with no landing for 4 h
  ({ x, d } = setup({ landed: 4 * H }));
  assert.deepEqual([x.flag, d.flag, d.rung], ['stalled', 'stalled', 2]);
  assert.ok(x.words.endsWith('; its fixes since its finals approved it need a confirm first'), x.words);
  assert.match(d.words, new RegExp(`^Stalled behind ${X} \\(2 approved tickets wait to merge in merge-line and none has landed for 4 h`));
  assert.deepEqual(said(), ['move-stalled ticket:ch-02-b merge-line:']);

  for (const [why, o] of Object.entries({ 'the fix not made': { fix: false }, 'fixed before the ruling': { fix: 200 * MIN }, 'its report not answered': { answer: null }, 'answered with another ruling': { answer: 'ruling' }, 'a commit since the answer': { late: 100 * MIN }, 'answered by another session': { by: 'ch-02-b' }, 'broken, nothing moved, no ruling': { broken: true, fix: false, rule: false }, 'broken, and fixed': { broken: true }, 'rebased, its verdict not on the branch': { rebase: true }, 'amended after the ruling': { fix: 170 * MIN, fixAuthor: 200 * MIN }, 'one reviewer on high risk, nothing moved': { high: true, reapprove: true, fix: false, rule: false }, 'one reviewer on high risk, fixed': { high: true, reapprove: true }, 'a malformed test proof line, fixed': { badProof: true }, 'an undisposed Important added to final-1 after the fix': { editAfter: 'finding' }, 'a malformed proof line added to final-1 after the fix': { editAfter: 'proof' }, 'amended after the answer': { fix: 150 * MIN, fixAuthor: 170 * MIN }, 'a ruling after the fix, before the answer': { ruleAgain: true }, 'the spec changed outside its Rulings': { specEdit: 'other' } })) {
    ({ x, d } = setup(o));
    assert.deepEqual([x.move, d.flag, d.rung], ['final-review', 'stalled', 2], why);
    assert.equal(d.words, `Stalled behind ${X} (in final review): 1 ticket ahead`, why);
    assert.ok(said().includes(`stale-worker ${X}`), why);
    assert.match(statusOf(X), /STALE\]/, why);
  }
  // the line stopped with the fixed ticket first: stalled, saying its confirm, not its turn
  world([{ id: X, ago: 8 * H, phase: 'final-review' }, { id: 'ch-02-b', ago: 5 * H }], 5 * H);
  ticket(D, { depends_on: [X] });
  tell(X, 'ruling', 7 * H);
  work(X, { [`${X}/a.txt`]: 'two\n' }, 410 * MIN);
  tell(X, 'info', 400 * MIN, message(X, { kind: 'info' }, 405 * MIN));
  ({ x, d } = (() => { const ms = movesNow(); return { x: move(X, ms), d: move(D, ms) }; })());
  assert.deepEqual([x.move, x.flag, d.flag], ['merge-line', 'stalled', 'stalled']);
  assert.match(x.words, /none has landed for 5 h; its fixes since its finals approved it need a confirm first$/);
  assert.match(x.command, /^send ch-01-a "Cold-confirm your fixes since your finals in a new final pass, then send a merge-request" --kind ruling$/);
  assert.match(statusOf(X), /WAITING TO CONFIRM AND MERGE: 1 of 2, last landing 5 h ago, STALLED\]/);
  // its confirm asked for in the stopped line: its worker's, a valid wait; the other ticket, mergeable, speaks for the line
  tell(X, 'ruling', 10 * MIN);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 2\]/);
  const ms = movesNow();
  assert.deepEqual([move(X, ms).holder, move(X, ms).flag, move(X, ms).command ?? null], ['worker', 'waiting', null]);
  assert.doesNotMatch(move(X, ms).words, /need a confirm first/);
  assert.deepEqual([move('ch-02-b', ms).command, move('ch-02-b', ms).flag], ['merge ch-02-b', 'stalled']);
  const stalls = said().filter((x) => x.startsWith('move-stalled'));
  assert.equal(stalls.length, 1, stalls.join());
  assert.match(stalls[0], /ch-02-b/);

  // past 24 h from its first approval it is out, however fast the line moves
  world([{ id: X, ago: 25 * H, phase: 'final-review' }], 10 * MIN);
  ticket(D, { depends_on: [X] });
  work(X, { [`${X}/a.txt`]: 'two\n' }, 3 * H);
  tell(X, 'info', 2 * H, message(X, { kind: 'info' }, 150 * MIN));
  assert.equal(move(D).flag, 'stalled', 'past 24 h');
});

test('the confirm: its ruling keeps it in line, confirming, for stale_after_minutes; a new final approving it makes it an approved ticket; silent past that, it is stuck', () => {
  const X = 'ch-01-a', D = 'ch-50-next';
  const asked = (ago, phase = 'final-review') => {
    world([{ id: X, ago: 4 * H, phase }], H);
    ticket(D, { depends_on: [X] });
    tell(X, 'ruling', 3 * H);
    work(X, { [`${X}/a.txt`]: 'two\n' }, 170 * MIN);
    tell(X, 'info', 160 * MIN, message(X, { kind: 'info' }, 165 * MIN));
    assert.match(move(X).words, /^Confirm its fixes since its final reviews approved it/);
    tell(X, 'ruling', ago);
  };
  asked(20 * MIN);
  let ms = movesNow();
  assert.deepEqual([move(X, ms).holder, move(X, ms).flag, move(D, ms).flag, move(D, ms).rung], ['worker', 'waiting', 'waiting', 0]);
  assert.match(move(X, ms).words, /^Confirming its fixes since its final reviews approved it: its worker runs a new final pass \(1 of 1 in merge-line\)/);
  assert.deepEqual(said(), []);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 1\]/);
  // the confirm approves the fixed head: an approved ticket, its place the confirm
  final(X, '2', 10 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(X, ms).words, move(D, ms).flag], ['merge-it', 'Merge it: its final reviews approve it', 'waiting']);
  assert.deepEqual(said(), []);
  // no new final, and the worker silent past stale_after_minutes since the confirm's ruling: stuck
  asked(40 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(D, ms).flag], ['final-review', 'stalled']);
  assert.ok(said().includes(`stale-worker ${X}`));
  // it answered after the confirm's ruling, then hung: once both are past stale_after_minutes, stuck
  asked(50 * MIN);
  message(X, { kind: 'info' }, 35 * MIN);
  ms = movesNow();
  assert.deepEqual([move(X, ms).move, move(D, ms).flag], ['final-review', 'stalled'], 'logged since the ruling, then silent');
  assert.ok(said().includes(`stale-worker ${X}`));
  assert.match(statusOf(X), /STALE\]/);
  // logged within stale_after_minutes: still confirming
  asked(50 * MIN);
  message(X, { kind: 'info' }, 10 * MIN);
  assert.deepEqual([move(X).holder, move(X).flag, move(D).flag], ['worker', 'waiting', 'waiting']);
  assert.deepEqual(said(), []);
  // fixed, its merge-request unanswered: the move's command is the info answer, and following it puts it in line
  world([{ id: X, ago: 4 * H, phase: 'awaiting-word' }], H);
  ticket(D, { depends_on: [X] });
  tell(X, 'ruling', 3 * H);
  // not fixed yet, a question of its open: the answer is a ruling; answered so
  const early = message(X, { kind: 'question' }, 175 * MIN);
  assert.equal(move(X).command, `send ${X} "…" --kind ruling --re ${early}`);
  tell(X, 'ruling', 172 * MIN, early);
  work(X, { [`${X}/a.txt`]: 'two\n' }, 170 * MIN);
  // fixed, nothing of its open: no message to answer with info
  assert.equal(move(X).command, `send ${X} "…" --kind ruling`);
  const asks = message(X, { kind: 'merge-request' }, 165 * MIN);
  assert.deepEqual([move(X).move, move(X).command], ['give-word', `send ${X} "…" --kind info --re ${asks}`]);
  tell(X, 'info', 160 * MIN, asks);
  assert.match(move(X).words, /^Confirm its fixes since its final reviews approved it/);
  // awaiting the word: a merge-request after the confirm's ruling with no new final, then silent: its request is owed again
  asked(50 * MIN, 'awaiting-word');
  const mr = message(X, { kind: 'merge-request' }, 45 * MIN);
  assert.doesNotMatch(statusOf(X), /CONFIRMING/);
  assert.notEqual(move(X).holder, 'worker');
  assert.ok(said().includes(`unanswered-message ${mr}`), said().join());
  // the same within stale_after_minutes of the request: confirming, nothing raised
  asked(50 * MIN, 'awaiting-word');
  message(X, { kind: 'merge-request' }, 20 * MIN);
  assert.match(statusOf(X), /CONFIRMING ITS FIXES: 1 of 1\]/);
  assert.deepEqual(said(), []);
  // awaiting the word with no request, silent past it since the ruling: out of line, waiting on the supervisor
  asked(50 * MIN, 'awaiting-word');
  assert.doesNotMatch(statusOf(X), /CONFIRMING/);
  assert.ok(said().includes(`waiting-on-supervisor ${X}`), said().join());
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

test('records in home: a code fix since its finals, answered with info, is in line; a final with no Records line keeps it out', () => {
  for (const withRecords of [true, false]) {
    const L = recordsFixture(`merge-line-fix-${withRecords}`);
    try {
      const id = 'console-01-a';
      const t = readyInHome(L, id);
      if (!withRecords) homeRecords(L, id, { 'reviews/final-1.md': review('reviewer-b', t.code) });
      L.okIn(L.old, ['phase', 'awaiting-word'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
      write(path.join(t.w, 'src/main.js'), 'fixed\n');
      L.g(['commit', '-qam', 'fix'], t.w);
      L.g(['push', '-q', 'origin', `ticket/${id}`], t.w);
      const log = path.join(L.old, 'docs/devteam/run/log');
      const sup = fs.readdirSync(log).find((f) => f.startsWith('supervisor'));
      const put1 = (file, o) => fs.appendFileSync(path.join(log, file), `${JSON.stringify({ v: 1, op: 'new', type: 'message', at: new Date().toISOString(), text: 'a line', sha: null, ...o })}\n`);
      const mid = `m-${stamp(Date.now())}-${id}`;
      put1(`${id}.jsonl`, { id: mid, by: id, to: 'supervisor', kind: 'info', re: null, ticket: null });
      put1(sup, { id: `m-${stamp(Date.now() + 1)}-supervisor`, by: 'supervisor', to: id, kind: 'info', re: mid, ticket: id });
      const mv = json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
      if (withRecords) assert.match(mv.words, /^Confirm its fixes since its final reviews approved it/, JSON.stringify(mv));
      // the ruling copied into the home records: its records verdict no longer holds (check-ticket's
      // verdictHolds: only newly added review records), for merge too, so out of line, as check-ticket says
      if (withRecords) {
        homeRecords(L, id, { 'spec.md': '# spec\n\n## Rulings\n\n- fix the Minor now\n' });
        const again = json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
        assert.equal(again.move, 'give-word', JSON.stringify(again));
      }
      else assert.equal(mv.move, 'give-word', 'no Records line');
    } finally { L.done(); }
  }
});

test('a linked repo has its own line and clock; records in home count there, and void it when they change', () => {
  const L = recordsFixture('merge-line-link');
  try {
    const id = 'console-01-a';
    const t = readyInHome(L, id);
    L.okIn(L.old, ['phase', 'awaiting-word'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
    const mv = () => json(L.okIn(L.old, ['moves', '--json'], SUP)).moves.find((m) => m.subject === `ticket:${id}`);
    assert.equal(mv().move, 'merge-it', JSON.stringify(mv()));
    write(path.join(t.rw, 'docs/devteam/project/tickets', id, 'plan.md'), '# another plan\n');
    L.g(['commit', '-qam', 'plan changed'], t.rw);
    assert.equal(mv().move, 'give-word', 'its records changed since the review');
  } finally { L.done(); }
});

// A merge hold (merge hold <repo>): the supervisor holds a repo's merges on purpose, such as a freeze
// of main for a scheduled run. Its line reads HELD with the reason and end, not STALLED, raises
// nothing, and merge waits; released or ended, a stuck line reads STALLED again. Only the supervisor holds.
test('a merge hold reads HELD, not STALLED, and raises nothing; merge waits; released or ended it is STALLED again; only the supervisor holds', () => {
  const three = SEVEN.slice(0, 3);
  world(three, 15 * H);
  assert.match(statusOf('ch-02-b'), /WAITING TO MERGE: 2 of 3, last landing 15 h ago, STALLED\]/);
  assert.match(sup(['merge', 'hold', 'merge-line', '--reason', 'main frozen for the nightly run', '--until', '6h']), /^held merges in home until .*Z: main frozen for the nightly run$/);
  const line = statusOf('ch-02-b');
  assert.match(line, /WAITING TO MERGE: 2 of 3, last landing 15 h ago, HELD: main frozen for the nightly run \(until \d{4}-\d\d-\d\dT\d\d:\d\dZ\)\]/);
  assert.doesNotMatch(line, /STALLED/);
  assert.match(ok(old, ['status'], SUP), /^merge hold\s+home\s+\[HELD: main frozen for the nightly run/m);
  const ms = movesNow();
  assert.deepEqual(three.map((t) => [move(t.id, ms).move, move(t.id, ms).flag]), three.map(() => ['merge-held', 'waiting']));
  assert.match(move('ch-01-a', ms).words, /^Held from merging in merge-line: main frozen for the nightly run, until /);
  assert.equal(ms.get(`goal:${G}`).flag, 'waiting');
  const m = metrics();
  assert.deepEqual(said(m), [], 'no move-stalled while held');
  assert.deepEqual(m.merge_holds.map((h) => [h.repo, h.reason, h.ended]), [['home', 'main frozen for the nightly run', false]]);
  const r = F.run(old, ['merge', 'ch-01-a'], SUP);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /home's merges are held until .*: main frozen for the nightly run\. Merge once it ends, or lift it first: merge release home/);
  // only the supervisor holds or releases
  for (const role of [{ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'ch-01-a' }, { DEVTEAM_ROLE: 'operator' }]) {
    for (const args of [['merge', 'hold', 'home', '--reason', 'mine'], ['merge', 'release', 'home']]) {
      const x = F.run(old, args, role);
      assert.notEqual(x.status, 0, `${role.DEVTEAM_ROLE}: ${args.join(' ')}`);
      assert.match(x.err, role.DEVTEAM_ROLE === 'worker' ? /the supervisor does this/ : /the operator only reads/);
    }
  }
  // refusals: no reason, past the 48 h cap, an end gone by, no such repo
  assert.match(F.run(old, ['merge', 'hold', 'home'], SUP).err, /merge hold needs --reason/);
  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '49h'], SUP).err, /a merge hold lasts at most 48 h/);
  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '2020-01-01T00:00Z'], SUP).err, /has gone by/);
  assert.match(F.run(old, ['merge', 'hold', 'nowhere', '--reason', 'x'], SUP).err, /nowhere is not home or a repo link/);
  // released: the stuck line reads STALLED again
  assert.match(sup(['merge', 'release', 'home', '--reason', 'the run is done']), /^released the merge hold on home$/);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  assert.deepEqual(said(), ['move-stalled ticket:ch-01-a merge-line:']);
  assert.match(F.run(old, ['merge', 'release', 'home'], SUP).err, /home's merges are not held/);

  // ended: a hold whose end has gone by, never released, hides nothing
  world(three, 15 * H);
  add(sv, { id: `a-${stamp(Date.now() - 50 * H)}-supervisor`, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held merges', refs: [], reversible: true, merge_hold: { reason: 'forgotten freeze', until: new Date(Date.now() - 2 * H).toISOString() } }, 50 * H);
  assert.match(statusOf('ch-02-b'), /, STALLED \(its merge hold ended at .*Z \(forgotten freeze\): merge release home\)\]/);
  assert.match(ok(old, ['status'], SUP), /^merge hold\s+home\s+\[its merge hold ended at/m);
  const m2 = metrics();
  assert.deepEqual(said(m2), ['move-stalled ticket:ch-01-a merge-line:']);
  assert.match(m2.findings.find((x) => x.kind === 'move-stalled').detail, /its merge hold ended at .*forgotten freeze/);
  assert.equal(m2.merge_holds[0].ended, true);
});

// PR #1537 review: a hold keeps tickets aged past next_move_stall_hours in line; the 48 h cap holds on
// read; an --until with no zone is refused; renewals back to back are one run, raised past 48 h.
test('a merge hold keeps old approvals in line, caps itself on read, wants a zone, and counts renewals as one run', () => {
  const old3 = SEVEN.slice(0, 3).map((t, i) => ({ ...t, ago: (30 + i) * H }));
  world(old3, 40 * H);
  assert.equal(move('ch-01-a').move, 'give-word', 'aged out of line with no hold');
  sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '40h']);
  const ms = movesNow();
  assert.deepEqual(old3.map((t) => [move(t.id, ms).move, move(t.id, ms).flag]), old3.map(() => ['merge-held', 'waiting']));
  assert.deepEqual(said(), [], 'no move-stalled, no waiting-on-supervisor');
  assert.match(statusOf('ch-02-b'), /HELD: frozen \(until /);
  assert.doesNotMatch(statusOf('ch-02-b'), /WAITING ON SUPERVISOR|STALLED/);

  assert.match(F.run(old, ['merge', 'hold', 'home', '--reason', 'x', '--until', '2099-01-01T09:00'], SUP).err, /names no zone/);

  // a line whose until is past the cap still ends 48 h after its act (once ended, aged tickets leave the line)
  world(SEVEN.slice(0, 3), 15 * H);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'too long', until: new Date(Date.now() + 10 * H).toISOString() } }, 50 * H);
  assert.match(statusOf('ch-02-b'), /STALLED \(its merge hold ended at .*too long/);
  assert.equal(metrics().merge_holds[0].ended, true);
  const lc = F.run(old, ['log-check'], SUP);
  assert.match(`${lc.out}\n${lc.err}`, /merge_hold\.until is at most 48 h after the act/);

  // renewed back to back: one run since the first, raised past 48 h
  world(old3, 40 * H);
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 3 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'renewed', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  assert.match(statusOf('ch-02-b'), /HELD: renewed \(until .*Z; held since .*Z, 2 d in all\)/);
  const m = metrics();
  assert.equal(m.merge_holds[0].held_since.slice(0, 13), new Date(Date.now() - 50 * H).toISOString().slice(0, 13));
  const f = m.findings.find((x) => x.kind === 'merge-hold-long');
  assert.ok(f, 'merge-hold-long raised');
  assert.equal(f.subject, 'home');
  // a gap between holds starts a new run
  world(old3, 40 * H);
  add(sv, { id: actAt(50 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 10 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'later', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  assert.doesNotMatch(statusOf('ch-02-b'), /held since/);
  assert.ok(!metrics().findings.some((x) => x.kind === 'merge-hold-long'));
});

// PR #1537 review 2: a release or an end and a new hold soon after carry the run on (no landing
// between); a real gap or a ticket landing starts a new one. --dry-run writes nothing.
test('a merge hold run survives release-then-hold and end-then-hold, resets on a gap or a landing; --dry-run writes nothing', () => {
  const three = SEVEN.slice(0, 3);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  const iso = (ms) => new Date(Date.now() + ms).toISOString();
  const hold = (ago, until, reason) => add(sv, { id: actAt(ago), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason, until: iso(until) } }, ago);
  const release = (ago) => add(sv, { id: actAt(ago), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'released', refs: [], reversible: true, merge_hold: null }, ago);
  const cases = {
    'released, then held an hour later': [() => { hold(50 * H, -2 * H, 'first'); release(5 * H); hold(4 * H, 6 * H, 'again'); }, true],
    'ended, then held minutes later': [() => { hold(50 * H, -3 * H, 'first'); hold(3 * H - 10 * MIN, 6 * H, 'again'); }, true],
    'a gap past 3 h': [() => { hold(50 * H, -10 * H, 'first'); hold(4 * H, 6 * H, 'later'); }, false],
    'a ticket landed between': [() => { hold(50 * H, -3 * H, 'first'); add(sv, { id: actAt(150 * MIN), type: 'act', by: 'supervisor', class: 'merge-word', what: `merged ticket/ch-90-done at ${'a'.repeat(40)}`, refs: ['ch-90-done'], reversible: false }, 150 * MIN); hold(2 * H, 6 * H, 'later'); }, false],
  };
  for (const [why, [fn, carried]] of Object.entries(cases)) {
    world(three, 15 * H);
    fn();
    const m = metrics();
    assert.equal(m.merge_holds[0].ended, false, why);
    assert.equal(m.merge_holds[0].held_since.slice(0, 13) === new Date(Date.now() - 50 * H).toISOString().slice(0, 13), carried, `${why}: held_since ${m.merge_holds[0].held_since}`);
    assert.equal(m.findings.some((x) => x.kind === 'merge-hold-long'), carried, `${why}: merge-hold-long`);
    if (carried) assert.match(statusOf('ch-02-b'), /held since .*Z, 2 d in all/, why);
  }

  // --dry-run: says what it would do, writes nothing
  world(three, 15 * H);
  assert.match(sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '6h', '--dry-run']), /^dry run: would hold merges in home until .*Z: frozen; nothing written$/);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  assert.equal(metrics().merge_holds, undefined);
  sup(['merge', 'hold', 'home', '--reason', 'frozen', '--until', '6h']);
  assert.match(sup(['merge', 'release', 'home', '--dry-run']), /^dry run: would release the merge hold on home \(frozen\); nothing written$/);
  assert.match(statusOf('ch-02-b'), /HELD: frozen/);
});

// PR #1537 review 3: a cached merge-held move stalls at its hold's end, not 48 h on; a corrected old
// hold still counts towards the run.
test('a cached merge-held move stalls at its until; a corrected hold still counts towards the run', () => {
  const { moveFlag } = kitFns(path.join(old, 'docs/devteam'), ['moveFlag'], { Date }, ['MERGE_LINE_STOPPED_MS', 'MERGE_HOLD_CAP_MS']);
  const three = SEVEN.slice(0, 3);
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  metrics();
  const cached = json(cliRead(fs.readFileSync, fs, path.join(RUN, 'cache/next-moves.json'), 'utf8')).moves;
  assert.ok(Math.abs(Date.parse(move('ch-01-a').until) - (Date.now() + H)) < 10 * MIN, 'the ticket move carries its until');
  for (const subject of [`goal:${G}`]) {
    const m = cached.find((x) => x.subject === subject);
    assert.equal(m.move, 'merge-held', subject);
    assert.ok(Math.abs(Date.parse(m.until) - (Date.now() + H)) < 10 * MIN, `${subject}: until ${m.until}`);
    assert.equal(moveFlag(m).flag, 'waiting', subject);
    assert.equal(moveFlag({ ...m, until: new Date(Date.now() - MIN).toISOString() }).flag, 'stalled', `${subject}: past its until`);
  }
  assert.ok(!cached.some((x) => x.move !== 'merge-held' && 'until' in x), 'until is on merge-held moves only');

  // an old hold corrected at a retro still held the repo: the run is not reset
  world(three, 15 * H);
  const actAt = (ago) => `a-${stamp(Date.now() - ago)}-supervisor`;
  const first = actAt(50 * H);
  add(sv, { id: first, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'first', until: new Date(Date.now() - 3 * H).toISOString() } }, 50 * H);
  add(sv, { id: actAt(4 * H), type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'renewed', until: new Date(Date.now() + 6 * H).toISOString() } }, 4 * H);
  ok(old, ['correct', first, '--retro', '--reason', 'held too long'], SUP);
  const m = metrics();
  assert.equal(m.merge_holds[0].held_since.slice(0, 13), new Date(Date.now() - 50 * H).toISOString().slice(0, 13));
  assert.ok(m.findings.some((x) => x.kind === 'merge-hold-long'), 'merge-hold-long still raised');
});

// PR #1537 review 4: the hold in force is the newest uncorrected act; a copy as another move drops
// until, and a wait behind a held root stalls when that root's hold ends, cached or not.
test('a corrected release or renewal leaves the hold before it; dependents and goals behind a held ticket stall when the hold ends', () => {
  const three = SEVEN.slice(0, 3);
  const lastAct = () => cliRead(fs.readFileSync, fs, path.join(LOG, sv), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.type === 'act' && l.class === 'merge-hold').at(-1).id;
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'first', '--until', '6h']);
  sup(['merge', 'release', 'home']);
  assert.match(statusOf('ch-02-b'), /, STALLED\]/);
  ok(old, ['correct', lastAct(), '--retro', '--reason', 'released by mistake'], SUP);
  assert.match(statusOf('ch-02-b'), /HELD: first/, 'a corrected release brings the hold back');
  world(three, 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'first', '--until', '6h']);
  sup(['merge', 'hold', 'home', '--reason', 'renewed', '--until', '8h']);
  ok(old, ['correct', lastAct(), '--retro', '--reason', 'renewed by mistake'], SUP);
  assert.match(statusOf('ch-02-b'), /HELD: first/, 'a corrected renewal keeps the earlier hold');

  // a dependent and the goal behind a held ticket
  const { moveFlag } = kitFns(path.join(old, 'docs/devteam'), ['moveFlag'], { Date }, ['MERGE_LINE_STOPPED_MS', 'MERGE_HOLD_CAP_MS']);
  const dep = { id: 'ch-09-dep', ago: 2 * H, final: false, phase: 'blocked', ticket: { depends_on: ['ch-01-a'] } };
  world([...three, dep], 15 * H);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  const d = move('ch-09-dep');
  assert.equal(d.move, 'waits-for-ticket', JSON.stringify(d));
  assert.equal(d.flag, 'waiting');
  assert.ok(!('until' in d), 'a copy as another move has no until');
  const root = d.chain.roots.find((r) => r.id === 'ch-01-a');
  assert.equal(root.move, 'merge-held');
  assert.ok(Date.parse(root.until) > Date.now(), 'its held root carries its until');
  assert.equal(moveFlag(d).flag, 'waiting');
  const past = (m) => ({ ...m, chain: { ...m.chain, roots: m.chain.roots.map((r) => (r.until ? { ...r, until: new Date(Date.now() - MIN).toISOString() } : r)) } });
  assert.equal(moveFlag(past(d)).flag, 'stalled', 'read back past the root\'s hold, the wait is stalled');
  metrics();
  for (const g of json(cliRead(fs.readFileSync, fs, path.join(RUN, 'cache/next-moves.json'), 'utf8')).moves) {
    if (g.move !== 'merge-held') assert.ok(!('until' in g), `${g.subject} ${g.move}: no until`);
    else assert.equal(moveFlag({ ...g, until: new Date(Date.now() - MIN).toISOString() }).flag, 'stalled');
    if (g.chain) assert.equal(moveFlag(past(g)).flag, 'stalled', `${g.subject}: stalled past the root's hold`);
  }
  // the hold ended, never released: the dependent is stalled behind the stuck line
  world([...three, dep], 15 * H);
  add(sv, { id: `a-${stamp(Date.now() - 10 * H)}-supervisor`, type: 'act', by: 'supervisor', class: 'merge-hold', what: 'held', refs: [], reversible: true, merge_hold: { reason: 'gone', until: new Date(Date.now() - H).toISOString() } }, 10 * H);
  const ms = movesNow();
  assert.equal(move('ch-09-dep', ms).flag, 'stalled', JSON.stringify(move('ch-09-dep', ms)));
  assert.equal(ms.get(`goal:${G}`).flag, 'stalled');
});

// G10's waits-for-goal copies only a draft goal's move (planAfterBlockers), and a draft goal's move is
// never a ticket's (G5 to G11): so no waits-for-goal ever copies a merge hold. A goal planned after a
// held, ready goal is not held up by it at all; the line stays the held goal's.
test('a goal planned after a held goal never copies the hold (waits-for-goal follows only drafts)', () => {
  world(SEVEN.slice(0, 3), 15 * H);
  const G2 = first(sup(['goal', 'add', '--title', 'After the line', '--outcome', 'it follows', '--measure', 'the owner says it follows', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it follow?', '--non-goals', 'none', '--preconditions', 'one', '--priority', '2', '--from', origin]));
  sup(['goal', 'set', G2, '--plan-after', G, '--reason', 'it builds on the line']);
  sup(['merge', 'hold', 'home', '--reason', 'an hour', '--until', '1h']);
  const ms = movesNow();
  assert.equal(ms.get(`goal:${G}`).move, 'merge-held');
  const w = ms.get(`goal:${G2}`);
  assert.notEqual(w.move, 'waits-for-goal', JSON.stringify(w));
  assert.ok(!('until' in w) && !w.chain, 'nothing of the hold reaches it');
  assert.ok(![...ms.values()].some((m) => m.move === 'waits-for-goal' && m.until), 'no waits-for-goal carries a hold');
});
