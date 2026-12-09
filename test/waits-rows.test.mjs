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
      const s = fs.readFileSync(f, 'utf8');
      if (s.includes('"id":"fc-06-dated"')) fs.writeFileSync(f, s.replace(/("id":"fc-06-dated"[^\n]*"held_until":")[^"]+"/, `$1${yesterday}"`));
    }
    const m = P.raw('ticket:fc-06-dated');
    assert.equal(m.move, 'review-hold', `T2u: ${JSON.stringify(m)}`);
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, `${today}T00:00:00.000Z`);
  });
  await t.test('an open question cause past the hold\'s date: still the owner\'s answer (T3 before T2u)', () => {
    addTicket(P, 'fc-11-asked', 'failed');
    const Q = P.ask(['--question', 'Which carrier for fc-11?', '--recommendation', 'the first']);
    const today = dayFromNow(0);
    hold(P, 'fc-11-asked', Q, ['--whole', 'every part needs the carrier', '--until', today]);
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
    const dir = path.join(P.F.old, 'docs/devteam/run/log');
    for (const f of fs.readdirSync(dir).map((x) => path.join(dir, x))) {
      const s = fs.readFileSync(f, 'utf8');
      if (s.includes('"id":"fc-11-asked"')) fs.writeFileSync(f, s.replace(/("id":"fc-11-asked"[^\n]*"held_until":")[^"]+"/, `$1${yesterday}"`));
    }
    const m = P.raw('ticket:fc-11-asked');
    assert.equal(m.move, 'answer-question', `T3 before T2u: ${JSON.stringify(m)}`);
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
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
