// The wait rows (kit-572; design every-wait-names-its-cause-and-every-put, A6 to A11): a hold with
// causes (held_for) shows what it waits on, and once a cause is done, has failed or the hold's date
// has gone by, it is the supervisor's move to release it or re-plan; a supervisor's drain with causes
// does the same with nothing of its goal running; a wait loop written by hand is one move to break it.
// On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addTicket, moveErrors, phase, project, readyGoal, sleep } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const DAY = 86400000;
const dayFromNow = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

// A supervisor line written by hand, as an older kit or a person would have left it (the writers
// refuse a hold that waits on itself). Returns its time.
function handLine(P, body) {
  sleep(3);
  const at = new Date().toISOString();
  const line = { v: 1, op: 'set', ...body, at, by: 'supervisor' };
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify(line)}\n`);
  return at;
}
// A merge --chore act and a chore-drop decision, as merge --chore and chore drop write them.
function choreLine(P, type, cls, what, refs) {
  sleep(3);
  const at = new Date().toISOString();
  const d = at.replace(/[-:TZ.]/g, '');
  const line = { v: 1, op: 'new', type, id: `${type[0]}-${d.slice(0, 8)}-${d.slice(8, 17)}-supervisor`, class: cls, what, refs, ...(type === 'decision' ? { rationale: 'not needed' } : { reversible: false }), at, by: 'supervisor' };
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify(line)}\n`);
  return at;
}
// A chore branch with work of its own, so it has a chore move.
function choreBranch(P, slug) {
  const { g, old, base } = P.F;
  const dir = path.join(base, `chore-wt-${slug}`);
  g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
  fs.writeFileSync(path.join(dir, `${slug}.md`), `${slug}\n`);
  g(['add', '-A'], dir);
  g(['commit', '-qm', `chore ${slug}: its work`], dir);
  g(['worktree', 'remove', '--force', dir], old);
  // the chore facts are observe-metrics' (run/cache/chores.json)
  P.sup(['observe-metrics']);
}
const hold = (P, id, cause, extra = []) => P.sup(['ticket', 'hold', id, '--reason', `waits on ${cause}`, '--for', cause, ...extra]);
const findings = (P) => json(P.F.ok(P.F.old, ['metrics', '--json'])).findings;

test('waits A6: an open question is the owner\'s; an open ticket, chore or goal is its move via it; external: before its date is a valid wait that raises nothing', async (t) => {
  const P = project('wr-open');
  readyGoal(P, 'Open causes', 'opencauses');
  await t.test('a hold on an open question: the owner\'s answer (T3), with the hold\'s wait', () => {
    addTicket(P, 'oc-01-asked', 'opencauses');
    const Q = P.ask(['--question', 'Which carrier for oc-01?', '--recommendation', 'the first']);
    hold(P, 'oc-01-asked', Q, ['--whole', 'every part needs the carrier']);
    const m = P.raw('ticket:oc-01-asked');
    assert.equal(m.move, 'answer-question', `T3 through held_for: ${JSON.stringify(m)}`);
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.deepEqual(m.wait?.causes.map((c) => [c.ref, c.state]), [[Q, 'open']]);
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a hold on an unmerged ticket: that ticket\'s move, via it (T2w)', () => {
    addTicket(P, 'oc-02-first', 'opencauses');
    addTicket(P, 'oc-03-after', 'opencauses');
    hold(P, 'oc-03-after', 'oc-02-first');
    const src = P.raw('ticket:oc-02-first');
    const m = P.raw('ticket:oc-03-after');
    assert.equal(m.via, 'ticket:oc-02-first', `T2w: ${JSON.stringify(m)}`);
    assert.deepEqual([m.move, m.words, m.holder, m.since], [src.move, src.words, src.holder, src.since]);
    assert.deepEqual([m.flag, m.rung], ['waiting', 0], `what it waits on is moving: the hold reads waiting (the owner's 12-03 rule), whatever that move's own flag (${src.flag})`);
    assert.deepEqual(m.wait?.causes.map((c) => [c.ref, c.state]), [['oc-02-first', 'open']], 'the held ticket\'s own wait');
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a hold on a stuck ticket: its move, via it, stalled at rung 2 (rootStuck, as a place in line)', () => {
    addTicket(P, 'oc-08-gone', 'opencauses');
    addTicket(P, 'oc-09-new', 'opencauses');
    addTicket(P, 'oc-10-stuck', 'opencauses', { depends_on: ['oc-08-gone'] });
    addTicket(P, 'oc-11-after', 'opencauses');
    P.sup(['ticket', 'set', 'oc-08-gone', '--json', JSON.stringify({ superseded_by: 'oc-09-new' })]);
    hold(P, 'oc-11-after', 'oc-10-stuck');
    const src = P.raw('ticket:oc-10-stuck');
    assert.equal(src.move, 'fix-dependency', `the cause is stuck at once (T9b): ${JSON.stringify(src)}`);
    const m = P.raw('ticket:oc-11-after');
    assert.deepEqual([m.via, m.move, m.flag, m.rung], ['ticket:oc-10-stuck', 'fix-dependency', 'stalled', 2], JSON.stringify(m));
  });
  await t.test('a hold on an open chore: the chore\'s move, via it (T2w)', () => {
    addTicket(P, 'oc-04-chore', 'opencauses');
    choreBranch(P, 'tidy');
    hold(P, 'oc-04-chore', 'chore:tidy');
    const src = P.raw('chore:tidy');
    const m = P.raw('ticket:oc-04-chore');
    assert.equal(m.via, 'chore:tidy', `T2w: ${JSON.stringify(m)}`);
    assert.deepEqual([m.move, m.holder], [src.move, src.holder]);
    assert.ok(!('chore' in m), 'a ticket move carries no chore');
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a hold on a running goal: the goal\'s move, via it (T2w)', () => {
    const G = readyGoal(P, 'Other goal', 'othergoal');
    addTicket(P, 'og-01-work', 'othergoal');
    addTicket(P, 'oc-05-goal', 'opencauses');
    hold(P, 'oc-05-goal', `goal:${G}`);
    const src = P.raw(`goal:${G}`);
    const m = P.raw('ticket:oc-05-goal');
    assert.equal(m.via, `goal:${G}`, `T2w: ${JSON.stringify(m)}`);
    assert.deepEqual([m.move, m.holder], [src.move, src.holder]);
    assert.deepEqual([m.flag, m.rung], ['waiting', 0], `a running goal: the hold reads waiting (${src.flag})`);
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a hold on a drained goal: the goal\'s quiet move, via it (T2w copies a quiet move as it is)', () => {
    const G = P.defined('Drained goal');
    P.owner(['goal', 'hold', G, 'drain', '--owner', '--reason', 'a pause']);
    addTicket(P, 'oc-07-drained', 'opencauses');
    hold(P, 'oc-07-drained', `goal:${G}`);
    const m = P.raw('ticket:oc-07-drained');
    assert.equal(m.via, `goal:${G}`, `T2w: ${JSON.stringify(m)}`);
    assert.deepEqual([m.move, m.quiet, m.holder, m.flag], ['draining', 'drain', 'owner', null]);
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a hold on external: before its date: held, waiting, raising nothing (T2q)', () => {
    addTicket(P, 'oc-06-vendor', 'opencauses');
    hold(P, 'oc-06-vendor', 'external:the vendor', ['--until', dayFromNow(7)]);
    const m = P.raw('ticket:oc-06-vendor');
    assert.equal(m.move, 'held', `T2q: ${JSON.stringify(m)}`);
    assert.equal(m.via, null);
    assert.deepEqual([m.flag, m.quiet], ['waiting', null], `a valid wait, waiting and never stalled (ruling d-20261209-063649420): ${JSON.stringify(m)}`);
    assert.ok(!findings(P).some((f) => String(f.subject).startsWith('ticket:oc-06-vendor ')), 'no move finding');
  });
});

test('waits A7: an answered question or a merged ticket makes the move Release it, the supervisor\'s, since then, before the hold\'s date too; it raises move-owed and wait returns', async (t) => {
  const P = project('wr-resolved');
  readyGoal(P, 'Resolved causes', 'resolved');
  await t.test('a question answered before the hold\'s date: Release it (T2r)', () => {
    addTicket(P, 'rc-01-asked', 'resolved');
    const Q = P.ask(['--question', 'Which carrier for rc-01?', '--recommendation', 'the first']);
    hold(P, 'rc-01-asked', Q, ['--whole', 'every part needs the carrier', '--until', dayFromNow(7)]);
    P.owner(['answer', Q, 'the first']);
    const m = P.raw('ticket:rc-01-asked');
    assert.equal(m.move, 'release');
    assert.match(m.words, /^Release it: /, `T2r's words: ${m.words}`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, P.question(Q).answered_at, 'since the answer');
    assert.equal(m.command, 'ticket release rc-01-asked');
    assert.deepEqual(m.wait?.causes.map((c) => c.state), ['resolved']);
  });
  await t.test('a ticket merged before the hold\'s date: Release it (T2r), owed: move-owed is raised and wait returns', () => {
    addTicket(P, 'rc-02-first', 'resolved');
    addTicket(P, 'rc-03-after', 'resolved');
    hold(P, 'rc-03-after', 'rc-02-first', ['--until', dayFromNow(7)]);
    const at = P.merge('rc-02-first');
    const m = P.raw('ticket:rc-03-after');
    assert.equal(m.move, 'release');
    assert.match(m.words, /^Release it: /);
    assert.equal(m.since, at, 'since the merge');
    assert.equal(m.flag, 'owed');
    const sub = 'ticket:rc-03-after release:';
    assert.ok(findings(P).some((f) => f.kind === 'move-owed' && f.subject === sub && f.severity === 'high'), 'move-owed on the release');
    const w = P.F.ok(P.F.old, ['wait', '--minutes', '1'], { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TEST_WAIT_CYCLE_MS: '300' });
    assert.match(w, /^high findings are open/m, w);
    assert.ok(w.includes(`move-owed ${sub}`), `wait names it: ${w}`);
  });
});

test('waits A8: a superseded ticket, a dropped chore or a withdrawn question fails the wait (T2f), before an open question; a date gone by with a cause open is T2u; one cause open keeps it waiting', async (t) => {
  const P = project('wr-failed');
  readyGoal(P, 'Failed causes', 'failed');
  await t.test('a superseded ticket cause: T2f, also while an open question names the held ticket', () => {
    addTicket(P, 'fc-01-old', 'failed');
    addTicket(P, 'fc-02-new', 'failed');
    addTicket(P, 'fc-03-held', 'failed');
    hold(P, 'fc-03-held', 'fc-01-old');
    P.ask(['--question', 'Is fc-03 still wanted?', '--recommendation', 'yes', '--ticket', 'fc-03-held']);
    P.sup(['ticket', 'set', 'fc-01-old', '--json', JSON.stringify({ superseded_by: 'fc-02-new' })]);
    const m = P.raw('ticket:fc-03-held');
    assert.equal(m.move, 'wait-failed', `T2f before T3: ${JSON.stringify(m)}`);
    assert.equal(m.holder, 'supervisor');
    assert.match(m.words, /^Its wait failed \(.*fc-01-old.*superseded\): re-plan or release it$/);
    assert.equal(m.flag, 'owed');
    assert.deepEqual(m.wait?.causes.map((c) => c.state), ['failed']);
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('a dropped chore cause: T2f', () => {
    addTicket(P, 'fc-04-chore', 'failed');
    choreBranch(P, 'sweep');
    hold(P, 'fc-04-chore', 'chore:sweep');
    const at = choreLine(P, 'decision', 'chore-drop', 'dropped chore-sweep at main', ['chore-sweep']);
    const m = P.raw('ticket:fc-04-chore');
    assert.equal(m.move, 'wait-failed');
    assert.equal(m.since, at, 'since the drop');
  });
  await t.test('a withdrawn question cause: T2f', () => {
    addTicket(P, 'fc-05-asked', 'failed');
    const Q = P.ask(['--question', 'Which carrier for fc-05?', '--recommendation', 'the first']);
    hold(P, 'fc-05-asked', Q, ['--whole', 'every part needs the carrier']);
    P.sup(['withdraw', Q, '--reason', 'decided without it']);
    assert.equal(P.raw('ticket:fc-05-asked').move, 'wait-failed');
  });
  await t.test('an external cause past the hold\'s date: T2u', () => {
    addTicket(P, 'fc-06-dated', 'failed');
    const today = dayFromNow(0);
    hold(P, 'fc-06-dated', 'external:the vendor', ['--until', today]);
    // the hold line as an older one left it: its date yesterday (hold refuses a past date)
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).map((x) => path.join(dir, x))) {
      const s = cliRead(fs.readFileSync, fs, f, 'utf8');
      if (s.includes('"id":"fc-06-dated"')) fs.writeFileSync(f, s.replace(/("id":"fc-06-dated"[^\n]*"held_until":")[^"]+"/, `$1${yesterday}"`));
    }
    const m = P.raw('ticket:fc-06-dated');
    assert.equal(m.move, 'review-hold', `T2u: ${JSON.stringify(m)}`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, `${today}T00:00:00.000Z`);
    assert.equal(m.words, `Its hold date passed on ${yesterday}: release it or hold it again`);
    assert.deepEqual([m.flag, m.command], ['owed', 'ticket release fc-06-dated'], 'owed at once');
  });
  await t.test('an open question cause past the hold\'s date: still the owner\'s answer (T3 before T2u)', () => {
    addTicket(P, 'fc-11-asked', 'failed');
    const Q = P.ask(['--question', 'Which carrier for fc-11?', '--recommendation', 'the first']);
    const today = dayFromNow(0);
    hold(P, 'fc-11-asked', Q, ['--whole', 'every part needs the carrier', '--until', today]);
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).map((x) => path.join(dir, x))) {
      const s = cliRead(fs.readFileSync, fs, f, 'utf8');
      if (s.includes('"id":"fc-11-asked"')) fs.writeFileSync(f, s.replace(/("id":"fc-11-asked"[^\n]*"held_until":")[^"]+"/, `$1${yesterday}"`));
    }
    const m = P.raw('ticket:fc-11-asked');
    assert.equal(m.move, 'answer-question', `T3 before T2u: ${JSON.stringify(m)}`);
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
  });
  await t.test('one cause resolved and one open: it waits (T2w, T2q), not T2r', () => {
    addTicket(P, 'fc-07-done', 'failed');
    addTicket(P, 'fc-08-open', 'failed');
    addTicket(P, 'fc-09-two', 'failed');
    addTicket(P, 'fc-10-ext', 'failed');
    P.sup(['ticket', 'hold', 'fc-09-two', '--reason', 'needs both', '--for', 'fc-07-done', 'fc-08-open']);
    P.sup(['ticket', 'hold', 'fc-10-ext', '--reason', 'needs both', '--for', 'fc-07-done', 'external:the vendor', '--until', dayFromNow(7)]);
    P.merge('fc-07-done');
    const two = P.raw('ticket:fc-09-two');
    assert.equal(two.via, 'ticket:fc-08-open', `T2w on the open one: ${JSON.stringify(two)}`);
    assert.deepEqual(two.wait?.causes.map((c) => c.state), ['resolved', 'open']);
    const ext = P.raw('ticket:fc-10-ext');
    assert.equal(ext.move, 'held', `T2q: ${JSON.stringify(ext)}`);
  });
});

test('waits A9: a ticket held with no held_for keeps T2b exactly', () => {
  const P = project('wr-old');
  readyGoal(P, 'Old holds', 'oldholds');
  addTicket(P, 'oh-01-old', 'oldholds');
  const at = handLine(P, { type: 'ticket', id: 'oh-01-old', held: 'waits on the old way' });
  const m = P.raw('ticket:oh-01-old');
  assert.deepEqual(
    { move: m.move, words: m.words, holder: m.holder, since: m.since, command: m.command, flag: m.flag, quiet: m.quiet, via: m.via, wait: 'wait' in m },
    { move: 'held', words: 'Held: waits on the old way. Release it, or ask', holder: 'supervisor', since: at, command: 'ticket release oh-01-old --reason "…"', flag: 'waiting', quiet: null, via: null, wait: false },
  );
});

test('waits A10: a supervisor\'s drain whose cause merged is Release the drain (G3r), covered by goal-drained; failed is G3f; running work shows its move; the owner\'s drain stays G3', async (t) => {
  const P = project('wr-drains');
  readyGoal(P, 'Drain causes', 'draincauses');
  await t.test('the cause merges with nothing of the goal running: G3r', () => {
    addTicket(P, 'dc-01-cause', 'draincauses');
    const G = P.defined('Drained for a ticket');
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'after dc-01', '--for', 'dc-01-cause']);
    assert.equal(P.raw(`goal:${G}`).move, 'draining', 'open: G3, quiet');
    P.merge('dc-01-cause');
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'release');
    assert.match(m.words, /^Release the drain: .*dc-01-cause.* is done$/, m.words);
    assert.equal(m.holder, 'supervisor');
    assert.match(m.command, new RegExp(`^goal hold ${G} run\\b`));
    assert.deepEqual(m.covered_by, [{ kind: 'goal-drained', subject: G }]);
    assert.deepEqual([m.flag, m.rung], ['owed', 1], 'G3r is owed at once');
    assert.deepEqual(moveErrors(m), []);
    const fs1 = findings(P);
    assert.ok(fs1.some((f) => f.kind === 'goal-drained' && f.subject === G), 'goal-drained is raised');
    assert.ok(!fs1.some((f) => f.kind === 'move-owed' && String(f.subject).startsWith(`goal:${G} `)), 'covered: no move-owed beside it');
  });
  await t.test('a superseded cause: G3f', () => {
    addTicket(P, 'dc-02-old', 'draincauses');
    addTicket(P, 'dc-03-new', 'draincauses');
    const G = P.defined('Drained for a ticket that goes');
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'after dc-02', '--for', 'dc-02-old']);
    P.sup(['ticket', 'set', 'dc-02-old', '--json', JSON.stringify({ superseded_by: 'dc-03-new' })]);
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'drain-wait-failed');
    assert.match(m.words, /^The drain's wait failed \(.*dc-02-old.*superseded\): run it again, or re-plan$/);
    assert.deepEqual(m.covered_by, [{ kind: 'goal-drained', subject: G }]);
    assert.deepEqual([m.flag, m.rung], ['owed', 1], 'G3f is owed at once');
  });
  await t.test('a cause open past the drain\'s date: G3u, today\'s words, since the day after, covered', () => {
    addTicket(P, 'dc-05-late', 'draincauses');
    const G = P.defined('Drained past its date');
    const today = dayFromNow(0);
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'after dc-05', '--for', 'dc-05-late', '--until', today]);
    // the drain line as an older one left it: its date yesterday (hold refuses a past date)
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    let n = 0;
    for (const f of fs.readdirSync(dir).map((x) => path.join(dir, x))) {
      const s = cliRead(fs.readFileSync, fs, f, 'utf8');
      const t2 = s.replace(new RegExp(`("id":"${G}"[^\\n]*"hold_until":")[^"]+"`), (_, a) => { n += 1; return `${a}${yesterday}"`; });
      if (t2 !== s) fs.writeFileSync(f, t2);
    }
    assert.equal(n, 1, 'the drain line was found');
    const m = P.raw(`goal:${G}`);
    assert.equal(m.move, 'review-hold', `G3u: ${JSON.stringify(m)}`);
    assert.equal(m.words, `Its hold date passed on ${yesterday}: release it or hold it again`);
    assert.equal(m.since, `${today}T00:00:00.000Z`);
    assert.deepEqual([m.holder, m.flag], ['supervisor', 'owed']);
    assert.deepEqual(m.covered_by, [{ kind: 'goal-drained', subject: G }]);
  });
  await t.test('a ticket of the goal still building: the goal shows its move, not G3r', () => {
    addTicket(P, 'dc-04-cause', 'draincauses');
    const G = readyGoal(P, 'Drained while building', 'drainbuild');
    addTicket(P, 'db-01-build', 'drainbuild');
    phase(P, 'db-01-build', 'build');
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'after dc-04', '--for', 'dc-04-cause']);
    P.merge('dc-04-cause');
    const m = P.raw(`goal:${G}`);
    assert.equal(m.via, 'ticket:db-01-build', `G16: ${JSON.stringify(m)}`);
    assert.equal(m.move, 'build');
  });
  await t.test('the owner\'s drain whose cause merged stays G3, quiet', () => {
    addTicket(P, 'dc-05-cause', 'draincauses');
    const G = P.defined('Drained by the owner');
    P.owner(['goal', 'hold', G, 'drain', '--owner', '--reason', 'after dc-05', '--for', 'dc-05-cause']);
    P.merge('dc-05-cause');
    const m = P.raw(`goal:${G}`);
    assert.deepEqual([m.move, m.quiet, m.holder], ['draining', 'drain', 'owner']);
  });
});

test('waits A11: a hand-written wait loop is T2l on its latest hold, whichever is read first, the rest via it, and moves, status and /api/data return', async (t) => {
  const P = project('wr-loops');
  const G = readyGoal(P, 'Loops', 'loops');
  await t.test('a ticket held for its own goal: T2l', () => {
    addTicket(P, 'lp-01-own', 'loops');
    handLine(P, { type: 'ticket', id: 'lp-01-own', held: 'waits on its own goal', held_for: [`goal:${G}`], held_until: null });
    const m = P.raw('ticket:lp-01-own');
    assert.equal(m.move, 'break-wait-loop', JSON.stringify(m));
    assert.match(m.words, new RegExp(`^Break the wait loop: .*lp-01-own.*${G}`));
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.via, null);
    assert.deepEqual(moveErrors(m), []);
  });
  await t.test('two tickets waiting on each other: T2l on the later hold, in either order, the other via it', () => {
    // pair a: the first ticket's hold is the later one; pair b: the second's
    for (const [x, y, later] of [['lq-01-a', 'lq-02-a', 'lq-01-a'], ['lq-03-b', 'lq-04-b', 'lq-04-b']]) {
      addTicket(P, x, 'loops');
      addTicket(P, y, 'loops');
      const [first, second] = later === x ? [y, x] : [x, y];
      handLine(P, { type: 'ticket', id: first, held: 'waits on the other', held_for: [second], held_until: null });
      handLine(P, { type: 'ticket', id: second, held: 'waits on the other', held_for: [first], held_until: null });
      const ms = json(P.F.ok(P.F.old, ['moves', '--json'])).moves;
      const chosen = ms.find((m) => m.subject === `ticket:${later}`);
      const other = ms.find((m) => m.subject === `ticket:${later === x ? y : x}`);
      assert.equal(chosen.move, 'break-wait-loop', `${later} holds the later line: ${JSON.stringify(chosen)}`);
      assert.equal(chosen.via, null);
      assert.equal(other.via, `ticket:${later}`, `the other shows its move via it: ${JSON.stringify(other)}`);
      assert.equal(other.move, 'break-wait-loop');
    }
  });
  await t.test('a ticket held for one that depends on it, in either log order: T2l on the held one, the other via it', () => {
    // pair c: the held ticket is added first; pair d: the dependent is added first and given its dependency after
    for (const [held, dep, depFirst] of [['lr-01-c', 'lr-02-c', false], ['lr-04-d', 'lr-03-d', true]]) {
      if (depFirst) { addTicket(P, dep, 'loops'); addTicket(P, held, 'loops'); P.sup(['ticket', 'set', dep, '--json', JSON.stringify({ depends_on: [held] })]); }
      else { addTicket(P, held, 'loops'); addTicket(P, dep, 'loops', { depends_on: [held] }); }
      handLine(P, { type: 'ticket', id: held, held: 'waits on its dependent', held_for: [dep], held_until: null });
      const ms = json(P.F.ok(P.F.old, ['moves', '--json'])).moves;
      const h = ms.find((m) => m.subject === `ticket:${held}`);
      const d = ms.find((m) => m.subject === `ticket:${dep}`);
      assert.equal(h.move, 'break-wait-loop', `${held}: ${JSON.stringify(h)}`);
      assert.equal(h.via, null);
      assert.deepEqual([d.move, d.via], ['break-wait-loop', `ticket:${held}`], `${dep}: ${JSON.stringify(d)}`);
    }
  });
  await t.test('moves --json, status and dashboard-data (/api/data) return', () => {
    const run = (args) => { const r = P.F.run(P.F.old, args); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err}`); return r.out; };
    run(['moves', '--json']);
    run(['status']);
    const d = json(run(['dashboard-data']));
    assert.ok(d.next_moves.some((m) => m.subject === 'ticket:lp-01-own' && m.move === 'break-wait-loop'), '/api/data carries T2l');
  });
});

test('waits A12: two wait loops that share tickets give T2l to the same ticket and loop whichever order the log added them, chosen over every ticket they share', () => {
  const P = project('wr-overlap');
  readyGoal(P, 'Overlap', 'overlap');
  // the moves of the tickets named, with their ids (and a goal's) read back as their letters: T2l, its
  // words, and each ticket's via
  const read = (id, names = id) => {
    const ms = json(P.F.ok(P.F.old, ['moves', '--json'])).moves;
    const role = (s) => Object.entries(names).reduce((w, [k, v]) => w.replaceAll(v, k.toUpperCase()), String(s));
    const rows = Object.fromEntries(Object.entries(id).map(([k, v]) => { const m = ms.find((x) => x.subject === `ticket:${v}`); return [k, { move: m.move, via: role(m.via), words: role(m.words) }]; }));
    const t2l = Object.keys(rows).filter((k) => rows[k].via === 'null' && rows[k].move === 'break-wait-loop');
    return { t2l, words: rows[t2l[0]]?.words, via: Object.fromEntries(Object.keys(id).map((k) => [k, rows[k].via])), ...(rows.d ? { d: rows.d.words } : {}) };
  };
  // A held for B; B depends on C and A; C held for A. Two loops, A → B → A and C → A → B → C, share
  // A and B. D, outside them, is held for B and shows the loop's move via B. Built in the log order
  // given, D last (B's dependencies set once all three are there); tied: C's hold line carries A's own
  // time.
  const build = (n, order, tied = false) => {
    const id = { a: `lw-01-a${n}`, b: `lw-02-b${n}`, c: `lw-03-c${n}`, d: `lw-04-d${n}` };
    for (const k of [...order, 'd']) addTicket(P, id[k], 'overlap');
    handLine(P, { type: 'ticket', id: id.d, held: 'waits on b', held_for: [id.b], held_until: null });
    P.sup(['ticket', 'set', id.b, '--json', JSON.stringify({ depends_on: [id.c, id.a] })]);
    const at = handLine(P, { type: 'ticket', id: id.a, held: 'waits on b', held_for: [id.b], held_until: null });
    const cHold = { type: 'ticket', id: id.c, held: 'waits on a', held_for: [id.a], held_until: null };
    if (tied) fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', ...cHold, at, by: 'supervisor' })}\n`);
    else handLine(P, cHold);
    return { order: order.join(''), ...read(id) };
  };
  // C's hold line is the latest of all three, though A's id is the smaller: T2l is C's, on the loop
  // through it, and A and B show its move via it, in every order (B last, B first); D its words via B
  const seen = [build('x', ['a', 'c', 'b']), build('y', ['c', 'a', 'b']), build('v', ['b', 'a', 'c'])];
  for (const s of seen.slice(1)) assert.deepEqual({ ...s, order: null }, { ...seen[0], order: null }, `the same T2l, loop and via rows in either log order: ${JSON.stringify(seen)}`);
  assert.deepEqual(seen[0].t2l, ['c'], `T2l over every ticket the loops share, by the latest hold line: ${JSON.stringify(seen)}`);
  assert.equal(seen[0].words, 'Break the wait loop: C → A → B → C', JSON.stringify(seen));
  assert.deepEqual(seen[0].via, { a: 'ticket:C', b: 'ticket:C', c: 'null', d: 'ticket:B' }, JSON.stringify(seen));
  assert.equal(seen[0].d, 'Break the wait loop: C → A → B → C', `outside the loop, D copies its move: ${JSON.stringify(seen)}`);
  // the two hold lines at one time: the smaller id, A, on its own loop, in either order
  const tied = [build('z', ['a', 'c', 'b'], true), build('w', ['c', 'a', 'b'], true)];
  assert.deepEqual({ ...tied[1], order: null }, { ...tied[0], order: null }, `tied holds: the same in either log order: ${JSON.stringify(tied)}`);
  assert.deepEqual(tied[0], { order: 'acb', t2l: ['a'], words: 'Break the wait loop: A → B → A', via: { a: 'null', b: 'ticket:A', c: 'ticket:A', d: 'ticket:B' }, d: 'Break the wait loop: A → B → A' }, `tied holds go to the smaller id: ${JSON.stringify(tied)}`);
  // a loop through a goal whose own row stops before its tickets (its other feature has none): X held
  // for goal G, Y on G's feature held for X. Found in either order, T2l on X, the later hold.
  const viaGoal = (n, xFirst) => {
    const G = readyGoal(P, `Loop goal ${n}`, `lg${n}`);
    P.feature(`bare${n}`, G);
    const id = { x: `lv-01-x${n}`, y: `lv-02-y${n}` };
    for (const k of xFirst ? ['x', 'y'] : ['y', 'x']) addTicket(P, id[k], k === 'x' ? 'overlap' : `lg${n}`);
    handLine(P, { type: 'ticket', id: id.y, held: 'waits on x', held_for: [id.x], held_until: null });
    handLine(P, { type: 'ticket', id: id.x, held: 'waits on a goal', held_for: [`goal:${G}`], held_until: null });
    return read(id, { ...id, g: G });
  };
  const goal = [viaGoal('s', true), viaGoal('t', false)];
  assert.deepEqual(goal[1], goal[0], `a loop through a goal: the same in either log order: ${JSON.stringify(goal)}`);
  assert.deepEqual(goal[0], { t2l: ['x'], words: 'Break the wait loop: X → goal:G → Y → X', via: { x: 'null', y: 'ticket:X' } }, `a loop through a goal: T2l on the later hold: ${JSON.stringify(goal)}`);
  // a ticket on no hold line is never T2l: the same loops, B (never held) added after both hold lines,
  // so its own line is the latest time in the set; T2l stays on C, A and B via it
  const late = { a: 'lx-01-a', b: 'lx-02-b', c: 'lx-03-c' };
  addTicket(P, late.a, 'overlap');
  addTicket(P, late.c, 'overlap');
  handLine(P, { type: 'ticket', id: late.a, held: 'waits on b', held_for: [late.b], held_until: null });
  handLine(P, { type: 'ticket', id: late.c, held: 'waits on a', held_for: [late.a], held_until: null });
  sleep(3);
  addTicket(P, late.b, 'overlap', { depends_on: [late.c, late.a] });
  const unheld = read(late);
  assert.deepEqual(unheld, { t2l: ['c'], words: 'Break the wait loop: C → A → B → C', via: { a: 'ticket:C', b: 'ticket:C', c: 'null' } }, `a ticket on no hold line is never T2l: ${JSON.stringify(unheld)}`);
});

test('waits: each check name this ticket adds is one real test', () => {
  const self = cliRead(fs.readFileSync, fs, new URL(import.meta.url), 'utf8');
  const tag = ['waits', ' A'].join('');
  const found = [...self.matchAll(new RegExp(`${tag}(\\d+):`, 'g'))];
  assert.deepEqual(found.map((m) => Number(m[1])).sort((a, b) => a - b), [6, 7, 8, 9, 10, 11, 12], 'the checks this ticket adds, once each');
  for (const m of found) {
    const start = self.lastIndexOf('\n', m.index) + 1;
    assert.equal(self.slice(start, m.index), "test('", `${m[0]} is a top-level test's own name`);
    const close = self.indexOf("', ", m.index);
    assert.match(self.slice(close, close + 20), /^', (async )?\((t)?\) => \{/, `${m[0]} has no options: neither skipped nor todo`);
  }
  const no = ['.sk', 'ip(', '|.to', 'do(', '|sk', 'ip:', '|to', 'do:'].join('').split('|');
  for (const x of no) assert.ok(!self.includes(x), `the file has no ${x}`);
  const here = path.dirname(new URL(import.meta.url).pathname);
  const DT = path.join(here, '..', 'docs/devteam/scripts/devteam.mjs');
  const fixtures = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fixtures(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
  for (const f of [...fixtures(path.join(here, 'fixtures', 'waits-rows')), DT]) assert.ok(!new RegExp(`${tag}\\d+:`).test(cliRead(fs.readFileSync, fs, f, 'utf8')), `no check name in ${path.relative(here, f)}`);
});
