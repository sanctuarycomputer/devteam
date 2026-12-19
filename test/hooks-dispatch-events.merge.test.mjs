// Events at the dispatcher (kit-1621, lifecycle-events@1): merge <ticket> fires before-merge before
// anything runs, with the ticket's changed paths, component and kind, and may be refused by it
// (kit-1618's block seam); after-merge fires once its merge act is written, with the merge sha and the
// act's id. Other merges (--dry-run, --plan, --chore, --session) fire nothing, a merge that fails its
// gates fires no after-merge, and a second merge of a merged ticket, which logs nothing, fires none.
// A console ticket ready to merge, in a three-repo fixture (forge git), as detail-round11's ready() makes it.
// Each test is named by its check in the spec. No tmux, no Chrome, no dashboard.
// Run: env -u TMUX node --test --test-concurrency=2 test/hooks-dispatch-events.merge.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { multiFixture, json, review, write } from './lib/kit.mjs';
import { ready, SUP } from './lib/detail-round11.mjs';

function setup(name) {
  const F = multiFixture(name, { home: true });
  let n = 0;
  let trace = null;
  const fresh = () => { trace = path.join(F.base, `trace-${++n}.jsonl`); };
  fresh();
  const merge = (args, extra = {}, role = SUP) => F.runIn(F.old, ['merge', ...args], role, { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: trace, ...extra });
  const events = () => (fs.existsSync(trace) ? fs.readFileSync(trace, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((x) => x.event);
  const acts = (id) => json(F.okIn(F.old, ['log', '--type', 'act', '--json'], SUP)).filter((a) => a.class === 'merge-word' && (a.refs ?? [])[0] === id);
  const trunk = () => F.g(['rev-parse', 'origin/trunk'], F.console);
  return { F, fresh, merge, events, acts, trunk };
}

test('M1: merge <ticket> fires before-merge before anything runs, with its changed paths, component and kind, and after-merge with the merge sha and act id once its merge act is written', () => {
  const { F, fresh, merge, events, acts } = setup('hde-merge');
  try {
    const id = 'console-01-merged';
    ready(F, id);
    const head = F.g(['rev-parse', `origin/ticket/${id}`], F.console);
    fresh();
    const r = merge([id]);
    assert.equal(r.status, 0, r.err);
    const [act] = acts(id);
    assert.ok(act, 'its merge act');
    assert.deepEqual(events(), [
      { event: 'before-merge', ctx: { writer: 'supervisor', role: 'supervisor', ticket: id, changed_paths: [`docs/devteam/project/tickets/${id}/plan.md`, `docs/devteam/project/tickets/${id}/reviews/final-1.md`, `docs/devteam/project/tickets/${id}/spec.md`, `docs/devteam/project/tickets/${id}/verification.md`, `src/${id}.js`], component: 'console', kind: 'chore' } },
      { event: 'after-merge', ctx: { writer: 'supervisor', role: 'supervisor', ticket: id, sha: head, act: act.id } },
    ]);
    // merged already: a second run logs nothing, so after-merge isn't fired again (the act written before it isn't its own)
    fresh();
    const again = merge([id]);
    assert.equal(again.status, 0, again.err);
    assert.match(again.out, /is already on trunk: nothing to merge, nothing logged/);
    assert.deepEqual(events().map((e) => e.event), ['before-merge'], 'no after-merge for a merge that wrote no act');
    assert.equal(acts(id).length, 1);
    // the branch as the forge has it, not a stale local ref: a commit pushed from another clone is in the paths
    const moved = 'console-06-moved';
    ready(F, moved);
    const other = path.join(F.base, 'other-clone');
    F.g(['clone', '-q', '-b', `ticket/${moved}`, F.g(['remote', 'get-url', 'origin'], F.console), other], F.base);
    fs.writeFileSync(path.join(other, 'src/late.js'), 'late\n');
    F.g(['add', '-A'], other);
    F.g(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'late'], other);
    F.g(['push', '-q', 'origin', `ticket/${moved}`], other);
    assert.notEqual(F.g(['rev-parse', `origin/ticket/${moved}`], F.console), F.g(['rev-parse', 'HEAD'], other), 'the local ref is stale');
    fresh();
    merge([moved]);
    const [bm] = events().filter((e) => e.event === 'before-merge');
    assert.ok(bm?.ctx.changed_paths.includes('src/late.js'), `the pushed commit's path: ${JSON.stringify(bm?.ctx.changed_paths)}`);
  } finally { F.done(); }
});

test('M2: with DEVTEAM_TEST_HOOK_BLOCK=before-merge:<msg>, merge refuses with <msg>, nothing merges and no act is written; the owner\'s own merge is never refused, and no flag, unknown role or supervisor\'s pane makes the supervisor\'s merge the owner\'s', () => {
  const { F, fresh, merge, events, acts, trunk } = setup('hde-block');
  try {
    const id = 'console-02-blocked';
    ready(F, id);
    const before = trunk();
    const logDir = path.join(F.old, 'docs/devteam/run/log');
    const sizes = () => fs.readdirSync(logDir).sort().map((f) => `${f}:${fs.statSync(path.join(logDir, f)).size}`).join();
    const was = sizes();
    fresh();
    const r = merge([id], { DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first' });
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.err, /merge console-02-blocked refused by a hook: update the api docs first/);
    assert.deepEqual(events().map((e) => e.event), ['before-merge']);
    assert.equal(trunk(), before, 'nothing merged');
    assert.equal(acts(id).length, 0, 'no act');
    assert.equal(sizes(), was, 'no line written at all');
    // none of these makes the supervisor's merge the owner's: merge reads no --owner, --from-chat or --from-turn
    // (final-1b F1), and a role the kit doesn't know, or no role in the supervisor's own pane, is the supervisor's
    // (F2): each is refused, its before-merge the supervisor's
    // the supervisor's pane as ownerWriter tells it: the one DEVTEAM_SUPERVISOR names, or the one the run folder marks
    // (a fake TMUX socket under the fixture: no tmux server is reached)
    const tmux = `${path.join(F.base, 'no-tmux-here')},1,0`;
    const runDir = path.join(F.old, 'docs/devteam/run');
    for (const f of ['supervisor-pane', 'supervisor-pane-role']) write(path.join(runDir, f), '%8');
    for (const [how, args, role, extra] of [['--owner', [id, '--owner'], SUP, {}], ['--from-chat', [id, '--from-chat'], SUP, {}], ['--from-turn', [id, '--from-turn', 'turn-1'], SUP, {}], ['an unknown role', [id], { DEVTEAM_ROLE: 'reviewer' }, {}],
      ['no role, in the pane DEVTEAM_SUPERVISOR names', [id], {}, { TMUX: tmux, TMUX_PANE: '%9', DEVTEAM_SUPERVISOR: '%9' }], ['no role, in the pane the run folder marks', [id], {}, { TMUX: tmux, TMUX_PANE: '%8' }]]) {
      fresh();
      const s = merge(args, { DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first', ...extra }, role);
      assert.notEqual(s.status, 0, `${how}: refused`);
      assert.match(s.err, /merge console-02-blocked refused by a hook: update the api docs first/, `${how}: ${s.err}`);
      assert.deepEqual(events().map((e) => [e.event, e.ctx.writer, e.ctx.role]), [['before-merge', 'supervisor', 'supervisor']], `${how}: the supervisor's merge`);
      assert.equal(trunk(), before, `${how}: nothing merged`);
      assert.equal(sizes(), was, `${how}: no line written`);
    }
    // a flag merge reads as nothing (bare, or an empty value) leaves it a ticket merge, as cmdMerge reads its
    // flags: the supervisor's, refused (final-2b F1)
    for (const args of [[id, '--chore'], [id, '--plan'], [id, '--session'], [id, '--dry-run='], [id, '--plan=']]) {
      fresh();
      const s = merge(args, { DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first' });
      const how = args.slice(1).join(' ');
      assert.notEqual(s.status, 0, `${how}: refused`);
      assert.match(s.err, /merge console-02-blocked refused by a hook: update the api docs first/, `${how}: ${s.err}`);
      assert.deepEqual(events().map((e) => [e.event, e.ctx.writer]), [['before-merge', 'supervisor']], `${how}: the supervisor's merge`);
      assert.equal(trunk(), before, `${how}: nothing merged`);
    }
    // no role, but a session as ownerWriter tells one: a thread's variable set, a worker's or planner's blanked,
    // or a folder under .worktrees (a detached worktree of home's, outside home's own checkout so that stays
    // clean): the supervisor's, refused (final-2 I1, 2b F2)
    const scratch = path.join(F.base, 'elsewhere', '.worktrees', 'rev-scratch');
    F.g(['worktree', 'add', '-q', '--detach', scratch], F.old);
    for (const [how, cwd, extra] of [['DEVTEAM_THREAD set', F.old, { DEVTEAM_THREAD: 't-20261201-000000000-owner' }], ['a blank DEVTEAM_TICKET', F.old, { DEVTEAM_TICKET: '' }],
      ['a blank DEVTEAM_FEATURE', F.old, { DEVTEAM_FEATURE: '' }], ['a folder under .worktrees', scratch, {}]]) {
      fresh();
      const s = F.runIn(cwd, ['merge', id], {}, { DEVTEAM_TEST: '1', DEVTEAM_TEST_HOOK_TRACE: path.join(F.base, `trace-${how.replace(/\W+/g, '-')}.jsonl`), DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first', ...extra });
      const seen = fs.readFileSync(path.join(F.base, `trace-${how.replace(/\W+/g, '-')}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.event);
      assert.notEqual(s.status, 0, `${how}: refused`);
      assert.match(s.err, /merge console-02-blocked refused by a hook: update the api docs first/, `${how}: ${s.err}`);
      assert.deepEqual(seen.map((e) => [e.event, e.ctx.writer, e.ctx.role]), [['before-merge', 'supervisor', 'supervisor']], `${how}: the supervisor's merge`);
      assert.equal(trunk(), before, `${how}: nothing merged`);
    }
    // the seam blocking another event lets the merge through
    fresh();
    assert.equal(merge([id], { DEVTEAM_TEST_HOOK_BLOCK: 'before-stop:not this one' }).status, 0);
    // the owner's own merge (their terminal: no DEVTEAM_ROLE) is never blocked: the event is the owner's, the block only said
    const own = 'console-05-owner';
    ready(F, own);
    fresh();
    const o = merge([own], { DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first' }, {});
    assert.equal(o.status, 0, o.err);
    assert.match(o.err, /a hook asked to refuse merge console-05-owner \(update the api docs first\); the owner's merge goes on/);
    assert.deepEqual(events().map((e) => [e.event, e.ctx.writer, e.ctx.role]), [['before-merge', 'owner', 'owner'], ['after-merge', 'owner', 'owner']], 'the owner\'s merge, the owner\'s events');
    assert.equal(acts(own).length, 1, 'merged');
    // a pane only counts with both TMUX and TMUX_PANE set, as ownerWriter reads it (task-1-4 F1): with no pane, an
    // unset DEVTEAM_SUPERVISOR is no match; with no TMUX, the marked pane is not this one
    // and DEVTEAM_ROLE set but empty is no role, as ownerWriter reads it (final-2 M3)
    for (const [mine, extra] of [['console-07-nopane', { TMUX: tmux }], ['console-08-notmux', { TMUX_PANE: '%8' }], ['console-09-blankrole', { DEVTEAM_ROLE: '' }]]) {
      ready(F, mine);
      fresh();
      const m = merge([mine], { DEVTEAM_TEST_HOOK_BLOCK: 'before-merge:update the api docs first', ...extra }, {});
      assert.equal(m.status, 0, `${mine}: ${m.err}`);
      assert.deepEqual(events().map((e) => [e.event, e.ctx.writer]), [['before-merge', 'owner'], ['after-merge', 'owner']], `${mine}: the owner's merge`);
    }
  } finally { F.done(); }
});

test('M3: merge --dry-run, --plan, --chore and --session fire nothing; a merge that fails its gates fires no after-merge', () => {
  const { F, fresh, merge, events, acts } = setup('hde-others');
  try {
    const id = 'console-03-other';
    ready(F, id);
    // with the ticket's id too: a plan's or a chore's name picks that merge, and a session's is refused (task-1-6 F1)
    for (const args of [['--plan', 'hde'], ['--chore', 'hde-tidy'], ['--session', 't-20261201-000000000-owner'], ['--chore', 'hde-tidy', '--dry-run'], [id, '--dry-run'],
      [id, '--plan', 'hde'], [id, '--chore', 'hde-tidy'], [id, '--session', 't-20261201-000000000-owner']]) {
      fresh();
      merge(args);
      assert.deepEqual(events(), [], `merge ${args.join(' ')} fires nothing`);
    }
    // a gate that fails: the console's test gate needs src/main.js, which this branch deletes
    const bad = 'console-04-gate';
    ready(F, bad);
    const w = path.join(F.old, '.worktrees', bad);
    // the old review goes with the change, and a new one names the new head, so only the gate stands in the way
    F.g(['rm', '-q', 'src/main.js', `docs/devteam/project/tickets/${bad}/reviews/final-1.md`], w);
    F.g(['commit', '-qm', 'no main'], w);
    fs.mkdirSync(path.join(w, `docs/devteam/project/tickets/${bad}/reviews`), { recursive: true });
    fs.writeFileSync(path.join(w, `docs/devteam/project/tickets/${bad}/reviews/final-1.md`), review('reviewer-b', F.g(['rev-parse', 'HEAD'], w)));
    F.g(['add', '-A'], w);
    F.g(['commit', '-qm', 'review'], w);
    F.g(['push', '-q', 'origin', `ticket/${bad}`], w);
    fresh();
    const r = merge([bad]);
    assert.notEqual(r.status, 0, 'its gate fails');
    assert.match(`${r.out}\n${r.err}`, /gate test failed at /, `refused for its gate, nothing else: ${r.out}\n${r.err}`);
    assert.deepEqual(events().map((e) => e.event), ['before-merge'], 'no after-merge');
    assert.equal(acts(bad).length, 0);
  } finally { F.done(); }
});
