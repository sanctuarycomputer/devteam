// The self-check before review (worker.md §4): a worker's review-request, while its spec or plan is
// committed and not yet approved, is refused unless a passing `selfcheck` read that exact draft (by
// its blob), or --no-selfcheck says why, which the message records, the supervisor sees and metrics
// counts; and `selfcheck` runs under a time limit, so a hung read fails it, saying so, instead of
// leaving the worker silent. One assertion per behaviour, each with its mutant named in the PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { threadsFixture, write, json } from './lib/kit.mjs';

const SPEC = `# Spec

## Today (sources)

| claim | source |
|---|---|
| send logs a message | scripts/devteam.mjs:100 |

## Acceptance

| check | done-when | fails when | red seen |
|---|---|---|---|
| C1 | it works | the call is removed | node test/x.mjs → AssertionError: expected 1 |

## Refusals and edges

- interrupted halfway: n/a, because it writes one line
`;
const PLAN = `# Plan

## TL;DR

- Add the check to send (Task 1)

## Tasks

### Task 1: the check

**Files:** src/a.mjs
Model: fast
`;
const SPEC_TICK = ['spec', '--tick', '1: ran C1 against main; its red line is in the table'];
const WHY = 'the owner wrote this spec in the goal design';

function setup(name) {
  const F = threadsFixture(name);
  F.sup(['feature', 'add', 'scbr', '--json', JSON.stringify({ title: 'Sc', goals: [F.goal], stories: [{ id: 'SB-S1', text: 'checked', release: 'v1.0.0' }] })]);
  const add = (id) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'scbr', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['SB-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  // commit files onto ticket/<id> in the main checkout, as a worker's branch has them
  const commit = (id, files) => {
    const branches = F.g(['branch', '--list', `ticket/${id}`], F.old);
    F.g(branches ? ['checkout', '-q', `ticket/${id}`] : ['checkout', '-q', '-b', `ticket/${id}`, 'main'], F.old);
    for (const [f, t] of Object.entries(files)) write(path.join(F.old, `docs/devteam/project/tickets/${id}/${f}`), t);
    F.g(['add', '-A', `docs/devteam/project/tickets/${id}`], F.old);
    F.g(['commit', '-qm', `${id} records`, '--allow-empty'], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
  };
  const W = (id, extra = {}) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id, ...extra });
  const ask = (id, ...extra) => F.run(F.old, ['send', 'supervisor', `${id} ready for review`, '--kind', 'review-request', ...extra], W(id));
  const msgs = (id) => json(F.sup(['log', '--type', 'message', '--json'])).filter((m) => m.created_by === id);
  return { F, add, commit, W, ask, msgs };
}

test('B1: a review request waits for a passing self-check of the draft committed now, or says why not', () => {
  const { F, add, commit, W, ask, msgs } = setup('scbr-gate');
  try {
    const pane = F.standIn();
    for (const n of ['supervisor-pane', 'supervisor-pane-role']) fs.writeFileSync(path.join(F.old, 'docs/devteam/run', n), pane.target);
    add('sb-01-gate');
    commit('sb-01-gate', { 'spec.md': SPEC });
    // no check: refused, naming the command, and nothing logged (M1)
    const none = ask('sb-01-gate');
    assert.notEqual(none.status, 0, 'an unchecked spec is not sent to review');
    assert.match(none.err, /review-request refused: sb-01-gate's spec has no passing self-check: the worker runs `devteam\.mjs selfcheck spec`.*--no-selfcheck "<why, 20 characters or more>"/);
    assert.equal(msgs('sb-01-gate').length, 0, 'a refused request logs nothing');
    // the escape hatch needs a reason (M3)
    assert.match(ask('sb-01-gate', '--no-selfcheck', 'later').err, /--no-selfcheck "<why>": say in 20 characters or more why the spec goes to review with no self-check/);
    assert.match(ask('sb-01-gate', '--no-selfcheck').err, /20 characters or more/, 'a bare flag is no reason');
    // with one, it goes, and the message records the skip (M4) where the supervisor reads it (M5)
    const skip = ask('sb-01-gate', '--no-selfcheck', WHY);
    assert.equal(skip.status, 0, skip.err);
    assert.deepEqual(msgs('sb-01-gate').pop().selfcheck, { stages: ['spec'], skipped: WHY, unchecked: ['spec'] });
    assert.match(F.sup(['messages']), new RegExp(`sb-01-gate ready for review \\[--no-selfcheck, spec not self-checked: ${WHY}\\]`), '`messages` shows the skip');
    const deadline = Date.now() + 10000;
    while (!pane.typed().includes('--no-selfcheck') && Date.now() < deadline) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    assert.match(pane.typed(), new RegExp(`\\[devteam review-request m-\\S+ from sb-01-gate\\] sb-01-gate ready for review \\[--no-selfcheck, spec not self-checked: ${WHY}\\]`), "the supervisor's pane shows it");
    // a passing check of this draft: it goes, recorded as checked
    assert.equal(F.run(F.old, ['selfcheck', ...SPEC_TICK, '--json'], W('sb-01-gate')).status, 0);
    assert.equal(ask('sb-01-gate').status, 0);
    assert.deepEqual(msgs('sb-01-gate').pop().selfcheck, { stages: ['spec'] });
    // an edit after the check is another draft (M2) ...
    commit('sb-01-gate', { 'spec.md': SPEC.replace('it works', 'it works twice') });
    assert.match(ask('sb-01-gate').err, /review-request refused: sb-01-gate's spec is not the draft its last passing self-check read \(it changed since\)/);
    // ... and the draft is its content: the checked text committed again is the checked draft
    commit('sb-01-gate', { 'spec.md': SPEC });
    assert.equal(ask('sb-01-gate').status, 0, 'the same content, in a later commit, goes');
    // a skip when nothing is unchecked records nothing skipped, and says so
    const needless = ask('sb-01-gate', '--no-selfcheck', WHY);
    assert.equal(needless.status, 0, needless.err);
    assert.match(needless.err, /--no-selfcheck left out: the spec committed now passed its self-check/);
    assert.deepEqual(msgs('sb-01-gate').pop().selfcheck, { stages: ['spec'] });
    // the flag goes with a worker's review-request only (M9)
    assert.match(F.run(F.old, ['send', 'supervisor', 'fyi', '--kind', 'info', '--no-selfcheck', WHY], W('sb-01-gate')).err, /--no-selfcheck goes with a worker's --kind review-request only/);
    // a plan committed beside the approved spec: the request covers the plan alone
    F.sup(['act', '--class', 'approve-spec', '--refs', 'sb-01-gate', '--', 'spec ok']);
    commit('sb-01-gate', { 'plan.md': PLAN });
    assert.match(ask('sb-01-gate').err, /review-request refused: sb-01-gate's plan has no passing self-check/);
    assert.equal(ask('sb-01-gate', '--no-selfcheck', 'the plan copies the approved spec').status, 0);
    assert.deepEqual(msgs('sb-01-gate').pop().selfcheck, { stages: ['plan'], skipped: 'the plan copies the approved spec', unchecked: ['plan'] });
    // every line passes log-check, the new message field included
    assert.equal(F.run(F.old, ['log-check']).status, 0, F.run(F.old, ['log-check']).err);
    // metrics counts requests checked and skipped, per stage, and names each skip (M6)
    const m = json(F.sup(['metrics', '--json']));
    assert.deepEqual(m.approvals.review_requests.by_stage, { spec: { checked: 3, skipped: 1, last_7d: { checked: 3, skipped: 1 } }, plan: { checked: 0, skipped: 1, last_7d: { checked: 0, skipped: 1 } } });
    assert.deepEqual(m.approvals.review_requests.skipped_last_7d.map((x) => [x.ticket, x.stages, x.why]), [['sb-01-gate', ['spec'], WHY], ['sb-01-gate', ['plan'], 'the plan copies the approved spec']]);
    assert.match(F.sup(['metrics']), /review requests \(self-checked \/ --no-selfcheck\): spec 3\/1 \(last 7 days 3\/1\), plan 0\/1 \(last 7 days 0\/1\)/);
  } finally { F.done(); }
});

test('B2: what no review of a draft waits on still goes, and log-check holds the field to a worker\'s review-request', () => {
  const { F, add, commit, ask, msgs } = setup('scbr-free');
  try {
    // no draft committed yet: nothing to check (a question, the contract word)
    add('sb-02-free');
    assert.equal(ask('sb-02-free').status, 0);
    assert.equal(msgs('sb-02-free').pop().selfcheck, undefined, 'a request with no draft awaiting approval records nothing');
    // a spec approved already (the supervisor, --no-selfcheck): a later request is not held to it (M11)
    commit('sb-02-free', { 'spec.md': 'the owner\'s spec\n' });
    F.sup(['act', '--class', 'approve-spec', '--refs', 'sb-02-free', '--no-selfcheck', WHY, '--', 'spec ok']);
    assert.equal(ask('sb-02-free').status, 0, 'an approved spec is not asked again');
    // a copy of the worker's request under a fresh id, changed by edit: the field is a worker's, on a
    // review-request, with skipped and unchecked together, unchecked among the stages it covered (M10)
    const dir = path.join(F.old, 'docs/devteam/run/log');
    let file = null; let o = null;
    for (const f of fs.readdirSync(dir)) for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) if (/"kind":"review-request"/.test(l) && /"by":"sb-02-free"/.test(l)) { file = path.join(dir, f); o = JSON.parse(l); }
    assert.ok(o, "the worker's request is in the log");
    let n = 0;
    const tried = (edit) => {
      const before = fs.readFileSync(file, 'utf8');
      n++;
      const id = o.id.replace(/^(\w-\d{8}-\d{6})(\d{3})/, (_, h, ms) => `${h}${String((Number(ms) + 500 + n) % 1000).padStart(3, '0')}`);
      try { fs.appendFileSync(file, `${JSON.stringify(edit({ ...o, id }))}\n`); const r = F.run(F.old, ['log-check']); return { status: r.status, said: `${r.out}\n${r.err}` }; } finally { fs.writeFileSync(file, before); }
    };
    assert.equal(tried((x) => ({ ...x, selfcheck: { stages: ['spec'] } })).status, 0, 'a checked request passes');
    assert.equal(tried((x) => ({ ...x, selfcheck: { stages: ['spec', 'plan'], skipped: WHY, unchecked: ['plan'] } })).status, 0, 'a skip naming a stage it covered passes');
    assert.match(tried((x) => ({ ...x, kind: 'info', selfcheck: { stages: ['spec'] } })).said, /selfcheck is on a worker's review-request/);
    assert.match(tried((x) => ({ ...x, selfcheck: { stages: ['spec'], skipped: WHY } })).said, /skipped and unchecked together/);
    assert.match(tried((x) => ({ ...x, selfcheck: { stages: ['spec'], skipped: WHY, unchecked: ['plan'] } })).said, /unchecked names stages it covered/);
    assert.match(tried((x) => ({ ...x, selfcheck: { stages: ['spec'], skipped: 'short', unchecked: ['spec'] } })).said, /selfcheck\.skipped/, 'a short reason fails the schema');
  } finally { F.done(); }
});

test('B3: a self-check that hangs is stopped at its time limit, whole, and fails saying so', { timeout: 120000 }, () => {
  const { F, add, commit, W } = setup('scbr-timeout');
  try {
    add('sb-03-hang');
    commit('sb-03-hang', { 'spec.md': SPEC });
    // a git that never answers the read of the draft, as a hung one did; every other call is git's own
    const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    const bin = fs.mkdtempSync(path.join(F.base, 'bin-'));
    const pidFile = path.join(bin, 'hung.pid');
    write(path.join(bin, 'git'), `#!/bin/sh\ncase " $* " in *" show "*ticket/sb-03-hang*spec.md*) echo $$ > "${pidFile}"; exec sleep 300;; esac\nexec "${real}" "$@"\n`);
    fs.chmodSync(path.join(bin, 'git'), 0o755);
    const env = W('sb-03-hang', { PATH: `${bin}:${process.env.PATH}`, DEVTEAM_SELFCHECK_TIMEOUT_MS: '3000' });
    const t0 = Date.now();
    const r = F.run(F.old, ['selfcheck', ...SPEC_TICK], env);
    const took = Date.now() - t0;
    assert.ok(fs.existsSync(pidFile), 'the stand-in git was reached and hung');
    // stopped at the limit (M7), failing with why
    assert.notEqual(r.status, 0);
    assert.ok(took < 60000, `stopped near its limit, not left hanging (${took} ms)`);
    assert.match(r.err, /selfcheck spec timed out after 3 s and was stopped: .* nothing was recorded; run it again, and if it hangs again, say so to the supervisor .* selfcheck_timeout_minutes/);
    // the hung git under it is stopped too (M8): no process left, or only a zombie waiting to be reaped
    const pid = fs.readFileSync(pidFile, 'utf8').trim();
    const alive = () => { try { return !/^\S+ \(.*\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
    const until = Date.now() + 10000;
    while (alive() && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    assert.equal(alive(), false, 'the hung read is stopped with it');
    assert.equal(json(F.sup(['log', '--type', 'phase', '--by', 'sb-03-hang', '--json'])).filter((p) => p.selfcheck).length, 0, 'nothing recorded');
    // without the hang, the same command under the limit passes as before
    const ok = F.run(F.old, ['selfcheck', ...SPEC_TICK], W('sb-03-hang', { DEVTEAM_SELFCHECK_TIMEOUT_MS: '60000' }));
    assert.equal(ok.status, 0, ok.err);
    assert.match(ok.out, /self-check of sb-03-hang's spec at \S+: PASS/);
  } finally { F.done(); }
});

test('B4: worker.md §4 and supervisor.md say the request waits for the check, and the time limit', () => {
  const doc = (rel) => fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs/devteam', rel), 'utf8');
  const md = doc('process/worker.md');
  assert.match(md, /`send supervisor … --kind review-request` refuses while a spec or plan committed and not yet approved has no passing self-check of that draft as committed now/);
  assert.match(md, /`--no-selfcheck "<why>"`/);
  assert.match(md, /`selfcheck_timeout_minutes`/);
  const sup = doc('process/supervisor.md');
  assert.match(sup, /a worker's request with no passing self-check of a spec or plan draft it covers is refused unless it says why with `--no-selfcheck "<why>"`/);
});
