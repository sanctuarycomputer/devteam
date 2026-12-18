// Events at the dispatcher (kit-1621, lifecycle-events@1): when a command's events fire, seen through
// kit-1618's trace seam (DEVTEAM_TEST_HOOK_TRACE: fireEvent's { event, ctx } lines and the queue stubs'
// { stub } lines). The queue's drain starts after a supervisor's command only; after-events fire inside
// the dispatcher's promise chain once the command's promise resolves, and never for a command that dies,
// rejects or sets a failing exit code; a line another process writes as the same writer, before the
// command started or while it runs, is never the command's; an exception inside the event code is
// caught, said and recorded, and the command keeps its own result. The events themselves are in
// hooks-dispatch-events.test.mjs. Each test is named by its check in the spec. No tmux, no Chrome, no
// dashboard. Run: env -u TMUX node --test --test-concurrency=2 test/hooks-dispatch-events.after.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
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

test('C5: hookDrainStart is called after a supervisor command and not after a worker\'s or the owner\'s', () => {
  const { F, fresh, ok, drains } = setup('hde-drain');
  try {
    fresh();
    ok(F.old, ['messages'], SUP);
    assert.equal(drains(), 1, 'after the supervisor\'s messages');
    // a flag the command doesn't read makes it no one else's: still the supervisor's (final-1b F1)
    fresh();
    ok(F.old, ['messages', '--from-chat'], SUP);
    assert.equal(drains(), 1, 'after the supervisor\'s messages --from-chat');
    fresh();
    ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'x'], SUP);
    assert.equal(drains(), 1, 'after the supervisor\'s observe, once');
    fresh();
    F.sup(['feature', 'add', 'hdd', '--json', JSON.stringify({ title: 'Hdd', goals: [F.goal], stories: [{ id: 'HDD-S1', text: 'x', release: 'v1.0.0' }] })]);
    F.sup(['ticket', 'add', 'web-05-d', '--json', JSON.stringify({ title: 'd', feature: 'hdd', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['HDD-S1'], depends_on: [], touches: ['src/**'], done_when: ['its test passes in CI'] })]);
    fresh();
    ok(F.old, ['observe', '--subject', 'web-05-d', '--kind', 'note', '--detail', 'x'], W('web-05-d'));
    ok(F.old, ['messages'], W('web-05-d'));
    assert.equal(drains(), 0, 'never after a worker\'s');
    ok(F.old, ['observe', '--subject', 'project', '--kind', 'idea', '--detail', 'x', '--owner']);
    ok(F.old, ['messages']);
    assert.equal(drains(), 0, 'never after the owner\'s');
  } finally { F.done(); }
});

test('C6: a command that dies, sets a failing exit code or rejects fires no after-event; after-events fire inside the promise chain once the command\'s promise resolves', () => {
  const { F, fresh, run, traced, events, drains } = setup('hde-after');
  try {
    // the order first: the command's promise resolves, then its event, then the drain
    fresh();
    const later = run(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'later'], SUP, { DEVTEAM_TEST_HOOK_DEFER: '200' });
    assert.equal(later.status, 0, later.err);
    assert.deepEqual(traced().map((x) => x.stub ?? x.event), ['resolved', 'observation-recorded', 'drain'], 'the event after the promise resolves');
    // dies after its line is written (the seam's die as the promise settles): no event, no drain
    fresh();
    const died = run(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'dies'], SUP, { DEVTEAM_TEST_HOOK_DEFER: '50:die' });
    assert.notEqual(died.status, 0);
    assert.ok(json(F.sup(['log', '--type', 'observation', '--json'])).some((o) => o.id === died.out.split('\n')[0].trim()), 'its observation is written');
    assert.deepEqual(events(), [], 'a command that dies fires nothing');
    assert.equal(drains(), 0, 'and starts no drain');
    // dies before writing anything: nothing either
    fresh();
    assert.notEqual(run(F.old, ['observe', '--subject', 'project', '--detail', 'no kind'], SUP).status, 0);
    assert.deepEqual(events(), []);
    // a rejected promise dies: nothing fires
    fresh();
    const rejected = run(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'rejects'], SUP, { DEVTEAM_TEST_HOOK_DEFER: '50:reject' });
    assert.notEqual(rejected.status, 0);
    assert.deepEqual(events(), [], 'a rejected promise fires nothing');
    // a failing exit code set as its promise resolves: the observation is written, nothing fires
    fresh();
    const failing = run(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'exit 3'], SUP, { DEVTEAM_TEST_HOOK_DEFER: '50:exit=3' });
    assert.equal(failing.status, 3, failing.err);
    assert.ok(json(F.sup(['log', '--type', 'observation', '--json'])).some((o) => o.id === failing.out.split('\n')[0].trim()), 'the observation is written');
    assert.deepEqual(events(), [], 'a failing exit code fires nothing');
    assert.equal(drains(), 0);
  } finally { F.done(); }
});

test('C7: a line written by another process as the same writer, before the command started or while it runs, is never taken as the command\'s', async () => {
  const { F, fresh, ok, events, traced, T } = setup('hde-offsets');
  try {
    // another process's observation, the same as the command's in every field, stamped ahead by its clock, already
    // in the file when observe starts: only the offset tells them apart
    const other = F.hand('supervisor', { type: 'observation', source: 'supervisor', subject: 'project', kind: 'note', detail: 'mine' }, -60000);
    fresh();
    const mine = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'mine'], SUP).split('\n')[0].trim();
    assert.notEqual(other, mine);
    assert.deepEqual(events().map((e) => e.ctx.observation), [mine], 'only the command\'s own observation');
    // the durable copy ahead of the live file (a new machine): appendLog catches the live file up with an
    // older line past the offset, which is not the command's either
    const file = fs.readdirSync(F.logDir).find((f) => /^supervisor-\d{4}-\d{2}\.jsonl$/.test(f));
    const landed = `${JSON.stringify({ v: 1, id: 'o-20261101-120000000-supervisor', type: 'observation', op: 'new', at: '2026-11-01T12:00:00.000Z', by: 'supervisor', source: 'supervisor', subject: 'project', kind: 'note', detail: 'mine again, landed on another machine' })}\n`;
    write(path.join(F.old, 'docs/devteam/project/log', file), `${fs.readFileSync(path.join(F.logDir, file), 'utf8')}${landed}`);
    fresh();
    const mine2 = ok(F.old, ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'mine again'], SUP).split('\n')[0].trim();
    assert.ok(fs.readFileSync(path.join(F.logDir, file), 'utf8').includes('landed on another machine'), 'the live file was caught up');
    assert.deepEqual(events().map((e) => e.ctx.observation), [mine2], 'not the line the catch-up brought');
    // another process's review request covering the spec, then the worker's review page request: nothing
    const id = 'web-07-offsets';
    ticketOf(F, id);
    F.hand(id, { type: 'message', to: 'supervisor', kind: 'review-request', text: `${id} ready`, ticket: id, selfcheck: { stages: ['spec'] } }, 1000, `${id}.jsonl`);
    fresh();
    ok(F.old, ['send', 'supervisor', `review ready: docs/devteam/project/tickets/${id}/questions/r/page.html at ticket/${id}; rows`, '--kind', 'review-request'], W(id));
    assert.deepEqual(events(), [], 'the earlier request is not the command\'s');
    // while observe runs (held by the pause seam once its before-events are done), another process writes as the
    // supervisor too: lines like the command's own, each but for one field
    fresh();
    const go = path.join(F.base, 'go');
    const child = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'observe', '--subject', 'project', '--kind', 'note', '--detail', 'mine, held'], { cwd: F.old, env: { ...F.env(SUP), ...T({ DEVTEAM_TEST_HOOK_PAUSE: go }) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const exited = new Promise((resolve) => child.on('close', resolve));
    for (let i = 0; i < 1200 && !traced().some((x) => x.stub === 'paused'); i++) await sleep(50);
    assert.ok(traced().some((x) => x.stub === 'paused'), `observe paused: ${err}`);
    // each line is the command's own in every field the match reads but one, so each clause is shown on its own
    const held = { type: 'observation', source: 'supervisor', subject: 'project', kind: 'note', detail: 'mine, held' };
    F.hand('supervisor', { ...held, source: 'hook' }, 0); // a hook's record by its source
    F.hand('supervisor', { ...held, detector: 'hook:observation-recorded' }, 0); // a hook's record by its detector
    F.hand('supervisor', { ...held, subject: 'web' }, 0); // another subject
    F.hand('supervisor', { ...held, kind: 'follow-up' }, 0); // another kind
    F.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'the same kind and subject, alongside']); // another detail
    write(go, 'go\n');
    assert.equal(await exited, 0, err);
    assert.deepEqual(events().map((e) => e.ctx.observation), [out.split('\n')[0].trim()], 'only the command\'s own line, not those another process wrote alongside');
  } finally { F.done(); }
});

test('C8: an exception thrown inside hookCommandEvents is caught and the command\'s own result and exit code are unchanged; its hook-error is one line a day per command', () => {
  const { F, fresh, run, events, drains } = setup('hde-throw');
  try {
    const args = ['observe', '--subject', 'project', '--kind', 'note', '--detail', 'thrown'];
    const errs = (ref) => json(F.sup(['log', '--type', 'observation', '--json'])).filter((o) => o.kind === 'hook-error' && o.source_ref === ref);
    // each throw is said; the record is one line per hook, kind, ref and writer a UTC day (hook-run@1's
    // hookDuplicate, final-1b F3): the first throw's, however often the same command throws again that day
    for (const phase of ['before', 'after', 'before']) {
      fresh();
      const r = run(F.old, args, SUP, { DEVTEAM_TEST_HOOK_THROW: phase });
      assert.equal(r.status, 0, `${phase}: ${r.err}`);
      assert.match(r.out, /^o-\d{8}-\d{9}-supervisor$/, `${phase}: the command printed its observation's id`);
      assert.ok(json(F.sup(['log', '--type', 'observation', '--json'])).some((o) => o.id === r.out), `${phase}: the observation is written`);
      assert.match(r.err, new RegExp(`hook events ${phase} observe skipped: a test throw`), `${phase}: said as a warning`);
      assert.deepEqual(events(), [], `${phase}: nothing fires`);
      assert.equal(drains(), 0, `${phase}: no drain`);
      const rec = errs('observe');
      assert.equal(rec.length, 1, `${phase}: recorded once as a hook-error`);
      assert.match(String(rec[0].detail), /^hook events before observe skipped: a test throw/, `${phase}: the first throw's record`);
      assert.equal(rec[0].detector, 'hook:observation-recorded', `${phase}: against the event observe fires`);
    }
    // the after phase's record, for a command with no event of its own (the supervisor's drain): once, too
    for (let i = 0; i < 2; i++) {
      fresh();
      const r = run(F.old, ['messages'], SUP, { DEVTEAM_TEST_HOOK_THROW: 'after' });
      assert.equal(r.status, 0, r.err);
      assert.match(r.err, /hook events after messages skipped: a test throw/);
      assert.equal(drains(), 0);
      const rec = errs('messages');
      assert.equal(rec.length, 1, `throw ${i + 1}: one hook-error for messages`);
      assert.match(String(rec[0].detail), /^hook events after messages skipped: a test throw/);
    }
    // a failing command's own exit and words are kept under the throw
    fresh();
    const died = run(F.old, ['observe', '--subject', 'project', '--detail', 'no kind'], SUP, { DEVTEAM_TEST_HOOK_THROW: 'before' });
    const plain = run(F.old, ['observe', '--subject', 'project', '--detail', 'no kind'], SUP);
    assert.equal(died.status, plain.status);
    assert.equal(died.out, plain.out);
  } finally { F.done(); }
});
