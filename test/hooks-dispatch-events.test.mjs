// Events at the dispatcher (kit-1621, lifecycle-events@1): what a command fires once it has run, seen
// through kit-1618's trace seam (DEVTEAM_TEST_HOOK_TRACE: fireEvent's { event, ctx } lines and the
// queue stubs' { stub } lines). A worker's review request covering its spec or plan, its phase verify,
// goal add, goal impact, the owner's goal approval and observe each fire their event with the ids of
// what the command wrote, read past the offset noted before it ran. When the events fire (the drain,
// a command that dies or fails, other writers, exceptions) is in hooks-dispatch-events.after.test.mjs,
// the merge events in hooks-dispatch-events.merge.test.mjs, the launches (tmux) in
// hooks-dispatch-events.session.test.mjs.
// Each test is named by its check in the spec. No tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/hooks-dispatch-events.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { threadsFixture, write, json } from './lib/kit.mjs';

const WHY = 'a test fixture: no worker draft to check here';
const W = (id) => ({ DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id });
const SUP = { DEVTEAM_ROLE: 'supervisor' };

// a fixture, its trace file and the commands run with the seam on
function setup(name) {
  const F = threadsFixture(name);
  let n = 0;
  let trace = null;
  // a new, empty trace: what the next commands fire
  const fresh = () => { trace = path.join(F.base, `trace-${++n}.jsonl`); return trace; };
  fresh();
  const T = (extra = {}) => ({ DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: trace, ...extra });
  const run = (cwd, args, role = {}, extra = {}) => F.run(cwd, args, { ...role, ...T(extra) });
  const ok = (cwd, args, role = {}, extra = {}) => { const r = run(cwd, args, role, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  const traced = () => (fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const events = () => traced().filter((x) => x.event);
  const drains = () => traced().filter((x) => x.stub === 'drain').length;
  return { F, fresh, run, ok, traced, events, drains, T };
}

// a ticket of the fixture's feature, its records committed on ticket/<id> as a worker's branch has them
function ticketOf(F, id) {
  F.sup(['feature', 'add', 'hde', '--json', JSON.stringify({ title: 'Hde', goals: [F.goal], stories: [{ id: 'HD-S1', text: 'fired', release: 'v1.0.0' }] })]);
  F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'hde', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['HD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
  const commit = (files) => {
    const branches = F.g(['branch', '--list', `ticket/${id}`], F.old);
    F.g(branches ? ['checkout', '-q', `ticket/${id}`] : ['checkout', '-q', '-b', `ticket/${id}`, 'main'], F.old);
    for (const [f, t] of Object.entries(files)) write(path.join(F.old, f), t);
    F.g(['add', '-A'], F.old);
    F.g(['commit', '-qm', `${id} work`], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
  };
  return commit;
}

test('C1: a worker\'s review request covering its spec fires spec-ready with the ticket, the stage and the message id; one covering its plan fires plan-ready; a review page request fires neither', () => {
  const { F, fresh, ok, events } = setup('hde-stages');
  try {
    const id = 'web-01-stages';
    const commit = ticketOf(F, id);
    const rec = `docs/devteam/project/tickets/${id}`;
    commit({ [`${rec}/spec.md`]: '# spec\n' });
    const ask = (...extra) => ok(F.old, ['send', 'supervisor', `${id} ready for review`, '--kind', 'review-request', ...extra], W(id)).split('\n').pop().trim();
    // the spec only: spec-ready, its message's id
    fresh();
    const m1 = ask('--no-selfcheck', WHY);
    assert.deepEqual(events(), [{ event: 'spec-ready', ctx: { writer: id, role: 'worker', ticket: id, stage: 'spec', message: m1 } }]);
    // the spec approved, then the plan: plan-ready only
    F.sup(['act', '--class', 'approve-spec', '--refs', id, '--no-selfcheck', WHY, '--', 'ok']);
    commit({ [`${rec}/plan.md`]: '# plan\n\n## TL;DR\n\n- x (Task 1)\n' });
    fresh();
    const m2 = ask('--no-selfcheck', WHY);
    assert.deepEqual(events(), [{ event: 'plan-ready', ctx: { writer: id, role: 'worker', ticket: id, stage: 'plan', message: m2 } }]);
    // the owner's review page ("review ready: …") asks for no spec or plan review: neither fires
    fresh();
    ok(F.old, ['send', 'supervisor', `review ready: ${rec}/questions/rows/page.html at ticket/${id}; which rows go`, '--kind', 'review-request'], W(id));
    assert.deepEqual(events(), [], 'a review page request fires nothing');
    // a message of another kind fires nothing
    fresh();
    ok(F.old, ['send', 'supervisor', 'fyi', '--kind', 'info'], W(id));
    assert.deepEqual(events(), []);
  } finally { F.done(); }
});

test('C2: a worker\'s phase verify fires build-done with the ticket and the paths its branch changed against main; other phase moves fire nothing', () => {
  const { F, fresh, ok, events } = setup('hde-build');
  try {
    const id = 'web-02-build';
    const commit = ticketOf(F, id);
    commit({ 'src/a.js': 'a\n', [`docs/devteam/project/tickets/${id}/spec.md`]: '# spec\n' });
    const wt = path.join(F.old, '.worktrees', id);
    F.g(['worktree', 'add', '-q', wt, `ticket/${id}`], F.old);
    for (const to of ['build', 'final-review']) {
      fresh();
      ok(wt, ['phase', to], W(id));
      assert.deepEqual(events(), [], `phase ${to} fires nothing`);
    }
    fresh();
    ok(wt, ['phase', 'verify'], W(id));
    assert.deepEqual(events(), [{ event: 'build-done', ctx: { writer: id, role: 'worker', ticket: id, changed_paths: [`docs/devteam/project/tickets/${id}/spec.md`, 'src/a.js'] } }]);
  } finally { F.done(); }
});

test('C3: goal add fires goal-proposed with the new goal\'s id; goal impact fires goal-judged; the owner\'s approval (goal decide <id> approve, with --owner or as the dashboard runs it) fires goal-approved with writer owner', () => {
  const { F, fresh, ok, events } = setup('hde-goals');
  try {
    const { goal } = F.approval();
    fresh();
    const origin = F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'a goal\'s origin']).split('\n')[0].trim();
    fresh();
    const g = ok(F.old, ['goal', 'add', '--title', 'Ship it', '--from', origin], SUP).split('\n').pop().trim();
    assert.deepEqual(events(), [{ event: 'goal-proposed', ctx: { writer: 'supervisor', role: 'supervisor', goal: g } }]);
    // the owner's own goal add (--owner, in their terminal): the owner's line, read as theirs
    fresh();
    const go = ok(F.old, ['goal', 'add', '--title', 'Owner goal', '--owner']).split('\n').pop().trim();
    assert.deepEqual(events(), [{ event: 'goal-proposed', ctx: { writer: 'owner', role: 'owner', goal: go } }], 'goal add --owner');
    // a claim link in the title is redacted as it is written: the line is still the command's own (final-2b F3)
    fresh();
    const gl = ok(F.old, ['goal', 'add', '--title', 'see https://box.example/auth/claim#abcdef0123456789', '--owner']).split('\n').pop().trim();
    assert.deepEqual(events(), [{ event: 'goal-proposed', ctx: { writer: 'owner', role: 'owner', goal: gl } }], 'a title with a claim link');
    fresh();
    const judged = ok(F.old, ['goal', 'impact', goal, '3', '--rationale', 'moves the number the strategy watches'], SUP).split('\n').pop().trim();
    assert.deepEqual(events(), [{ event: 'goal-judged', ctx: { writer: 'supervisor', role: 'supervisor', goal, decision: judged } }]);
    fresh();
    ok(F.old, ['goal', 'decide', goal, 'approve', '--owner']);
    assert.deepEqual(events(), [{ event: 'goal-approved', ctx: { writer: 'owner', role: 'owner', goal } }]);
    // a verdict that isn't approve fires nothing
    fresh();
    ok(F.old, ['goal', 'decide', g, 'refine', '--notes', 'say more', '--owner']);
    assert.deepEqual(events(), [], 'refine fires nothing');
    // the dashboard's form (goal decide <id> approve, no --owner): a verdict is always the owner's line, read as theirs
    const g2 = F.sup(['goal', 'add', '--title', 'Second goal', '--outcome', 'admins pay alone', '--measure', 'self-serve share', '--target', '80', '--unit', '%', '--direction', 'up', '--source', 'prod', '--check', 'echo 5', '--horizon', '2027-03-31', '--non-goals', 'enterprise invoicing', '--preconditions', 'cards work', '--priority', '7', '--from', origin]).split('\n').pop().trim();
    F.sup(['goal', 'reading', g2, '--run']);
    fresh();
    ok(F.old, ['goal', 'decide', g2, 'approve', '--force']);
    assert.deepEqual(events(), [{ event: 'goal-approved', ctx: { writer: 'owner', role: 'owner', goal: g2 } }], 'goal decide approve with no --owner');
  } finally { F.done(); }
});

test('C4: observe fires observation-recorded with the new observation\'s id, kind and source; observe-import, metrics and a goal reading fire nothing', () => {
  const { F, fresh, run, ok, events, drains } = setup('hde-observe');
  try {
    fresh();
    const o = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'seen'], SUP).split('\n')[0].trim();
    assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'supervisor', role: 'supervisor', observation: o, kind: 'note', source: 'supervisor' } }]);
    // the owner's, with its source
    fresh();
    const oo = ok(F.old, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'mine', '--owner']).split('\n')[0].trim();
    assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'owner', role: 'owner', observation: oo, kind: 'idea', source: 'owner' } }]);
    // with no role and no --owner, in home's main checkout, the line is the supervisor's and so is its event: only a
    // merge is the owner's by where it runs (task-1-6 F2); no role, so no drain
    fresh();
    const on = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'no role']).split('\n')[0].trim();
    assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'supervisor', role: 'supervisor', observation: on, kind: 'note', source: 'supervisor' } }], 'no role: the supervisor\'s line');
    assert.equal(drains(), 0, 'no role: no drain');
    // observe reads no --from-chat or --from-turn: the supervisor's observation with either is the supervisor's, its
    // event fired and the drain started (final-1b F1)
    for (const flag of [['--from-chat'], ['--from-turn', 'turn-1']]) {
      fresh();
      const os = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', `heard ${flag[0]}`, ...flag], SUP).split('\n')[0].trim();
      assert.match(os, /-supervisor$/, `${flag[0]}: written as the supervisor`);
      assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'supervisor', role: 'supervisor', observation: os, kind: 'note', source: 'supervisor' } }], `${flag[0]}: its event`);
      assert.equal(drains(), 1, `${flag[0]}: the drain`);
    }
    // a claim link in the detail is redacted as it is written: the line is still the command's own (final-1b F4)
    fresh();
    const oc = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'see https://box.example/auth/claim#abcdef0123456789 for it'], SUP).split('\n')[0].trim();
    assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'supervisor', role: 'supervisor', observation: oc, kind: 'note', source: 'supervisor' } }], 'a detail with a claim link');
    // and in the subject (final-2b F3)
    fresh();
    const osl = ok(F.old, ['observe', '--subject', 'https://box.example/auth/claim#abcdef0123456789', '--kind', 'note', '--detail', 'x'], SUP).split('\n')[0].trim();
    assert.deepEqual(events(), [{ event: 'observation-recorded', ctx: { writer: 'supervisor', role: 'supervisor', observation: osl, kind: 'note', source: 'supervisor' } }], 'a subject with a claim link');
    // a goal reading, metrics (as the supervisor, which may write findings) and observe-import, a command this kit hasn't
    fresh();
    ok(F.old, ['goal', 'reading', F.goal, '--run'], SUP);
    ok(F.old, ['observe', '--subject', F.goal, '--kind', 'reading', '--detail', 'a reading by hand', '--value', '7', '--unit', '%'], SUP);
    ok(F.old, ['metrics', '--json'], SUP);
    const imp = run(F.old, ['observe-import', 'rows.jsonl'], SUP);
    assert.notEqual(imp.status, 0);
    assert.match(imp.err, /unknown command "observe-import"/);
    assert.deepEqual(events(), [], 'goal reading, a reading by observe, metrics and observe-import fire nothing');
  } finally { F.done(); }
});
