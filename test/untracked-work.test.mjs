// The tick checks everything against the records (kit-178; designs/recurring-checks-and-chores-under-
// upkeep.md, "The tick checks everything against the records"): observe-metrics alone lists what can
// hold work in home's repo (branches local and on origin after one fetch --prune of every head,
// .worktrees/ worktrees, open PRs, threads, questions), keeps what no record covers in
// run/cache/untracked.json with first_seen, and metrics raises untracked-work once per item past
// untracked_after_hours (default 24) with the command that makes the record or ends the item. An open
// chore branch with no record is one such item, high, and C3/C4 name it in covered_by so it never
// raises move-stalled too. Nothing is deleted or closed. One fixture with a bare origin and few ticks:
// a tick costs seconds on the box, and the file stays well inside CI's 300 s.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { threadsFixture, gitShim, json, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const PROJECT = 'docs/devteam/project';
const H = 3600000;
const DAY = 24 * H;
const iso = (t) => new Date(t).toISOString();

let T;
let old;
let g;
let spy;
let tickCalls = '';
const ids = {};
const snaps = {};
const run = (args, extra = {}) => T.run(old, args, { ...SUP, ...extra });
const ok = (args, extra = {}) => { const r = run(args, extra); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
const cacheFile = () => path.join(old, 'docs/devteam/run/cache/untracked.json');
const cache = () => JSON.parse(cliRead(fs.readFileSync, fs, cacheFile(), 'utf8'));
// none before the first tick wrote the file (each check then fails on its own assertion)
const items = () => (fs.existsSync(cacheFile()) ? cache().items : []);
const item = (subject) => items().find((x) => x.subject === subject) ?? null;
const tick = (extra = {}) => { const r = run(['observe-metrics'], extra); assert.equal(r.status, 0, `observe-metrics: ${r.err || r.out}`); return r; };
const metrics = (extra = {}) => json(ok(['metrics', '--json'], extra));
const untracked = (m = metrics()) => m.findings.filter((f) => f.kind === 'untracked-work');
const on = (subject, fs_) => fs_.filter((f) => f.subject === subject);
// every item's first_seen set back by ago (or one item's, by subject)
const age = (ago, subject = null) => { if (!fs.existsSync(cacheFile())) return; const c = cache(); for (const x of c.items) if (!subject || x.subject === subject) x.first_seen = iso(Date.now() - ago); fs.writeFileSync(cacheFile(), `${JSON.stringify(c, null, 2)}\n`); };
// a setting on main's settings.md (metrics reads it there), or the key taken out with undefined
function setting(key, value) {
  const sf = path.join(old, PROJECT, 'settings.md');
  const text = cliRead(fs.readFileSync, fs, sf, 'utf8').replace(new RegExp(`, ${JSON.stringify(key)}: [^,}\\n]*`), '');
  fs.writeFileSync(sf, value === undefined ? text : text.replace(/"forge": "(git|github)"/, (m) => `${m}, ${JSON.stringify(key)}: ${JSON.stringify(value)}`));
  g(['commit', '-qam', `settings: ${key}`], old);
  g(['push', '-q', 'origin', 'main'], old);
}
// a branch with one commit, committed agoMs back, pushed or not; the main checkout stays on main
function branch(name, { agoMs = H, push = true, file = `${name.replace(/\//g, '-')}.txt`, text = `${name}\n` } = {}) {
  const dir = path.join(T.base, `mk-${name.replace(/\//g, '-')}`);
  g(['worktree', 'add', '-q', '-b', name, dir, 'main'], old);
  write(path.join(dir, file), text);
  g(['add', '-A'], dir);
  const at = iso(Date.now() - agoMs);
  execFileSync('git', ['commit', '-qm', `${name}: work`], { cwd: dir, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
  if (push) g(['push', '-q', 'origin', name], dir);
  g(['worktree', 'remove', '--force', dir], old);
}
const prText = (head, title) => write(path.join(old, 'docs/devteam/run/pr', `${head}.md`), `# ${title}\n\nbody\n`);
// what this code must never change: origin's refs, the local branches, the worktrees, the PR texts
function snapshot() {
  const prDir = path.join(old, 'docs/devteam/run/pr');
  const prs = [];
  const walk = (at) => { for (const e of fs.existsSync(at) ? fs.readdirSync(at, { withFileTypes: true }) : []) { const p = path.join(at, e.name); if (e.isDirectory()) walk(p); else prs.push(`${path.relative(prDir, p)}\n${cliRead(fs.readFileSync, fs, p, 'utf8')}`); } };
  walk(prDir);
  return { origin: g(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads'], T.org), heads: g(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads'], old), worktrees: g(['worktree', 'list', '--porcelain'], old), prs: prs.sort() };
}

before(() => {
  T = threadsFixture('untracked-work');
  ({ old, g } = T);
  // a home is a clone, which has refs/remotes/origin/HEAD; the fixture's init does not, so set it
  g(['remote', 'set-head', 'origin', 'main'], old);
  // a live ticket and a superseded one, under a feature of the fixture's goal
  ok(['goal', 'set', T.goal, '--milestones', JSON.stringify([{ title: 'all of it', target: 80, preconditions: [1, 2], tickets: 2 }])]);
  T.ok(old, ['goal', 'decide', T.goal, 'approve', '--force']);
  ok(['feature', 'add', 'uwf', '--json', JSON.stringify({ title: 'Feature uw', goals: [T.goal], preconditions: [`${T.goal}#1`, `${T.goal}#2`], stories: [{ id: 'UW-S1', text: 'it works', release: 'v1.0.0' }] })]);
  const ticket = (id) => ok(['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'uwf', component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`${id}/**`], done_when: ['its check passes in CI'] })]);
  ticket('ch-01-live');
  ticket('ch-02-gone');
  ok(['ticket', 'set', 'ch-02-gone', '--json', JSON.stringify({ superseded_by: 'ch-01-live' })]);
  // threads: one answered "On it" two days ago with nothing behind it, its twin naming the live ticket
  // each a few ms apart: hand stamps an id from its time, and two lines with one id are one thread
  let made = 0;
  const thread = (title, refs, lastAgo = 2 * DAY) => {
    const k = 10 * ++made;
    const t = T.hand('owner', { type: 'thread', title }, 3 * DAY + k);
    T.hand('owner', { type: 'turn', thread: t, text: `please look at ${title}` }, 3 * DAY - 1000 + k);
    T.hand('supervisor', { type: 'turn', thread: t, text: 'On it.', ...(refs ? { refs } : {}) }, lastAgo + k);
    return t;
  };
  ids.stale = thread('Stale note');
  ids.twin = thread('Twin note', ['ticket:ch-01-live']);
  ids.choreRef = thread('Chore note', ['chore:rec']); // an open, recorded chore named in a turn's refs
  ids.prRef = thread('PR note', ['pr:dev']); // an open PR (forge git: by its head) named in a turn's refs
  ids.fresh = thread('Fresh note', null, H); // open three days, its last turn an hour old: not idle
  // a reply owed (the owner wrote after the supervisor): thread-waiting's, not an item
  ids.owed = thread('Owed note');
  T.hand('owner', { type: 'turn', thread: ids.owed, text: 'any news?' }, 2 * DAY - 1000 + 3);
  // decisions, the supervisor's record of what answers a thread: one whose refs name it, after the owner's
  // last word in it, tracks it. hand stamps no id for a decision, so it is given, as the kit stamps it;
  // each is at its own time, hours from the rest, since two ms apart could stamp one id
  const decision = (refs, ago, what = 'the merged ch-01-live fixes it') => { const d = new Date(Date.now() - ago).toISOString(); return T.hand('supervisor', { type: 'decision', id: `d-${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, class: 'scope', what, refs, reversible: true }, ago); };
  ids.decided = thread('Decided note');
  decision([ids.decided, 'ch-01-live'], 1.9 * DAY);
  ids.decidedPrefix = thread('Decided by thread:<id>');
  decision([`thread:${ids.decidedPrefix}`], 1.85 * DAY);
  ids.decidedReply = thread('Decided, then the supervisor wrote');
  decision([ids.decidedReply], 1.8 * DAY);
  T.hand('supervisor', { type: 'turn', thread: ids.decidedReply, text: 'It is fixed.' }, 1.2 * DAY);
  // named in words alone, in the what and the rationale
  ids.decidedWords = thread('Mentioned in a decision');
  T.hand('supervisor', { type: 'decision', id: decision(['ch-01-live'], 1.75 * DAY, `start ch-01-live first; ${ids.decidedWords} can wait`), op: 'set', rationale: `${ids.decidedWords} is smaller` }, 1.74 * DAY);
  ids.decidedOther = thread('Another thread decided');
  decision([ids.decided, `${ids.decidedOther}-old`], 1.7 * DAY);
  ids.decidedCorrected = thread('Decided, then corrected');
  T.hand('owner', { type: 'decision', op: 'set', id: decision([ids.decidedCorrected], 1.65 * DAY), corrected: { reason: 'that was not the fix' } }, 1.5 * DAY);
  // the owner's word after the decision: a turn (answered since), an answer, a reopen
  ids.decidedBefore = thread('Decided, then the owner wrote');
  decision([ids.decidedBefore], 2.9 * DAY);
  T.hand('owner', { type: 'turn', thread: ids.decidedBefore, text: 'it is still broken' }, 2.5 * DAY);
  ids.decidedAnswer = thread('Decided, then the owner answered');
  const asked = T.hand('supervisor', { type: 'question', kind: 'clarification', thread: ids.decidedAnswer, question: 'Is it fixed for you?', recommendation: 'yes' }, 1.95 * DAY);
  decision([ids.decidedAnswer], 1.6 * DAY);
  T.hand('owner', { type: 'question', op: 'set', id: asked, answer: 'no' }, 1.3 * DAY);
  ids.decidedReopen = thread('Decided, then reopened');
  decision([ids.decidedReopen], 1.55 * DAY);
  T.hand('owner', { type: 'thread', op: 'set', id: ids.decidedReopen, status: 'resolved', outcome: null }, 1.45 * DAY);
  T.hand('owner', { type: 'thread', op: 'set', id: ids.decidedReopen, status: 'open' }, 1.4 * DAY);
  // an artifact note: its own lifecycle (hand-over, mark, check), never an item
  ids.note = T.hand('owner', { type: 'thread', title: 'Mock note', subject: { kind: 'artifact', slug: 'mock-x', at: 'v1' } }, 3 * DAY + 7);
  T.hand('supervisor', { type: 'turn', thread: ids.note, text: 'On it.' }, 2 * DAY + 7);
  // branches
  branch('dev'); // no record: an item
  branch('ticket/ch-01-live'); // a ticket in the log
  branch(`session/${ids.twin}`, { push: false }); // a thread session's branch
  // a planner's branch, its plan file on it (readers take a plan file from main alone, so it is the
  // planner's lines that say what the branch is for until it lands)
  branch('plan/uw-plan', { push: false, file: `${PROJECT}/log/plan-uw-plan.jsonl`, text: `${JSON.stringify({ v: 1, type: 'feature', op: 'new', id: 'uw-plan', title: 'Feature uw-plan', goals: [T.goal], stories: [{ id: 'UP-S1', text: 'it works', release: 'v1.0.0' }], at: new Date().toISOString(), by: 'plan-uw-plan' })}\n` });
  branch('gone'); // on origin only, then deleted there
  g(['branch', '-D', 'gone'], old);
  branch('chore-unrec', { agoMs: 2 * DAY }); // an open chore with no record and no PR: C4, stalled
  branch('chore-unpr'); // an open chore with no record and a PR
  prText('chore-unpr', 'chore-unpr: work');
  branch('chore-fleet-handoff'); // record-keeping: the kit's own record, as chore-log
  branch('chore-rec'); // a recorded chore
  ok(['chore', 'adopt', 'rec', '--what', 'a recorded chore']);
  branch('chore-dropped'); // dropped, its PR still open
  prText('chore-dropped', 'chore-dropped: work');
  ok(['chore', 'drop', 'dropped', '--reason', 'not wanted any more']);
  // the kit's own chores (final-1): a release sync (dots in its slug) merged into main, with its
  // worktree; a dotted chore not merged, no record; a recurring run (its started line is its record)
  // and its twin with none; the responder's draft
  branch('chore-devteam-sync-v1.2.0');
  g(['merge', '-q', '--no-edit', 'chore-devteam-sync-v1.2.0'], old);
  g(['push', '-q', 'origin', 'main'], old);
  g(['worktree', 'add', '-q', path.join(old, '.worktrees/chore-devteam-sync-v1.2.0'), 'chore-devteam-sync-v1.2.0'], old);
  branch('chore-tool-v2.0');
  branch('chore-recurring-deps-20261201');
  T.hand('supervisor', { type: 'observation', source: 'recurring', kind: 'recurring-run', subject: 'recurring:deps', detector: 'recurring', severity: 0, valence: 0, detail: 'deps: started for 2026-12-01T00:00Z (chore deps)', source_key: 'recurring:deps:2026-12-01T00:00Z:started:chore-recurring-deps-20261201', run: { status: 'started', slot: '2026-12-01T00:00Z', ref: 'chore-recurring-deps-20261201' } }, 2000);
  branch('chore-recurring-lint-20261201');
  // a line naming a branch that the kit's own reader would not count (final-2): not its record
  branch('chore-recurring-forged-20261201');
  T.hand('owner', { type: 'observation', source: 'recurring', kind: 'recurring-run', subject: 'recurring:forged', detector: 'other', severity: 0, valence: 0, detail: 'forged: started', source_key: 'recurring:forged:2026-12-01T00:00Z:started:chore-recurring-forged-20261201', run: { status: 'started', slot: '2026-12-01T00:00Z', ref: 'chore-recurring-forged-20261201' } }, 2100);
  branch('chore-artifact-mock-y');
  // PRs: one from dev (no record), one from the live ticket's branch
  prText('dev', 'dev work');
  prText('ticket/ch-01-live', 'ch-01-live: work');
  // worktrees: a scratch one, the live ticket's, the responder's; a linked repo's clone is not home's
  g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/scratch'), 'main'], old);
  g(['worktree', 'add', '-q', path.join(old, '.worktrees/ch-01-live'), 'ticket/ch-01-live'], old);
  g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/responder'), 'main'], old);
  g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/review-ch-01-live-0123abcd'), 'main'], old);
  g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/records-ch-01-live'), 'main'], old);
  g(['clone', '-q', T.org, path.join(old, '.worktrees/linked-x')], old);
  // a planner's worktree on its branch, its plan not landed (final-1), and one naming no feature
  g(['worktree', 'add', '-q', path.join(old, '.worktrees/plan-uw-plan'), 'plan/uw-plan'], old);
  g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/plan-nothing'), 'main'], old);
  // questions: one blocking a superseded ticket (ended), one a live one, one an incident, one nothing
  const O = T.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the questions came from']).split('\n')[0].trim();
  const ask = (q, extra) => T.sup(['ask', '--question', q, '--recommendation', 'yes', '--class', 'merge-chore', '--reasons', 'missing-info', '--stake', '2', '--urgency', '2', '--from', O, ...extra]).split('\n')[0].trim();
  ids.qEnded = ask('Go on with the superseded work?', ['--blocks', 'ch-02-gone']);
  ids.qLive = ask('Go on with the live work?', ['--blocks', 'ch-01-live']);
  // an incident's id (an unknown kind to the rule): written as the kit would, as ask refuses a name it can't find
  ids.qIncident = T.hand('supervisor', { type: 'question', kind: 'clarification', question: 'Is the incident over?', recommendation: 'yes', blocks: ['p-20261201-000000000-supervisor'] }, 1000);
  ids.qNothing = ask('Anything else?', []);
  // a detail question on the superseded ticket waits on nothing and closes itself: never "withdraw" (#961 round 25)
  ids.qDetail = T.sup(['ask', '--detail', '--ticket', 'ch-02-gone', '--question', 'Should the button read "Save"?', '--recommendation', 'Save', '--stake', '1', '--urgency', '1']).split('\n')[0].trim();
  snaps.before = snapshot();
  spy = gitShim(T);
  tick(spy.env);
  tickCalls = spy.calls();
  spy.reset();
  snaps.after = snapshot();
});
after(() => T?.done());

test('the tick writes run/cache/untracked.json with first_seen per item, after one fetch --prune of every head', () => {
  assert.ok(fs.existsSync(cacheFile()), 'observe-metrics writes run/cache/untracked.json');
  const c = cache();
  assert.equal(c.untracked, 1);
  for (const x of c.items) assert.ok(!Number.isNaN(Date.parse(x.first_seen)), `${x.subject} has a first_seen`);
  const calls = tickCalls.split('\n');
  assert.equal(calls.filter((l) => /^fetch --quiet --prune origin \+refs\/heads\/\*:refs\/remotes\/origin\/\*$/.test(l)).length, 1, `one fetch --prune of every head: ${calls.filter((l) => l.startsWith('fetch')).join(' | ')}`);
  assert.equal(calls.filter((l) => /^fetch .*refs\/heads\/chore-\*/.test(l)).length, 0, 'no chore-only fetch beside it');
  assert.equal(item('branch:HEAD'), null, 'origin/HEAD is no branch');
});

test('one fixture per kind is an item; its accounted-for twin is not', () => {
  const subjects = items().map((x) => x.subject);
  for (const s of ['branch:dev', 'worktree:scratch', 'pr:dev', `thread:${ids.stale}`, `question:${ids.qEnded}`]) assert.ok(subjects.includes(s), `${s} is an item: ${JSON.stringify(subjects)}`);
  for (const s of ['branch:ticket/ch-01-live', `branch:session/${ids.twin}`, 'branch:plan/uw-plan', 'branch:main', 'branch:chore-rec', 'branch:chore-dropped', 'branch:chore-fleet-handoff', 'worktree:ch-01-live', 'worktree:responder', 'worktree:review-ch-01-live-0123abcd', 'worktree:records-ch-01-live', 'worktree:linked-x', `thread:${ids.choreRef}`, `thread:${ids.prRef}`, `thread:${ids.owed}`, `thread:${ids.note}`, `thread:${ids.fresh}`, 'pr:ticket/ch-01-live', 'pr:chore-unpr', `thread:${ids.twin}`, `question:${ids.qLive}`, `question:${ids.qIncident}`, `question:${ids.qNothing}`, `question:${ids.qDetail}`]) assert.ok(!subjects.includes(s), `${s} is accounted for`);
  assert.ok(subjects.includes('branch:chore-unrec') && item('branch:chore-unrec').chore === true, 'an open chore with no record is an item, marked chore');
  assert.ok(subjects.includes('pr:chore-dropped'), 'a dropped chore\'s open PR is an item');
  assert.ok(subjects.includes('branch:gone'), 'a branch on origin only is an item');
  // final-1: the chore slug grammar (dots), a planner's worktree as its branch, the kit's own starts
  for (const s of ['branch:chore-devteam-sync-v1.2.0', 'worktree:chore-devteam-sync-v1.2.0', 'worktree:plan-uw-plan', 'branch:chore-recurring-deps-20261201', 'branch:chore-artifact-mock-y']) assert.ok(!subjects.includes(s), `${s} is accounted for`);
  for (const s of ['worktree:plan-nothing', 'branch:chore-recurring-lint-20261201', 'branch:chore-recurring-forged-20261201']) assert.ok(subjects.includes(s), `${s} is an item: ${JSON.stringify(subjects)}`);
  assert.ok(subjects.includes('branch:chore-tool-v2.0') && item('branch:chore-tool-v2.0').chore === true, 'a dotted chore not merged, with no record, is an open chore item');
});

const tracked = (id) => assert.equal(item(`thread:${id}`), null, `thread:${id} is tracked by its decision`);
const isItem = (id) => assert.ok(item(`thread:${id}`), `thread:${id} is an item: ${JSON.stringify(items().map((x) => x.subject))}`);

test('a decision whose refs name a thread, after the owner\'s last word in it, tracks the thread', () => tracked(ids.decided));
test('a decision names a thread by thread:<id> too', () => tracked(ids.decidedPrefix));
test('a supervisor\'s reply after the decision doesn\'t undo it', () => tracked(ids.decidedReply));
test('a decision that only mentions a thread in its words tracks nothing', () => isItem(ids.decidedWords));
test('a decision whose refs name another thread (another id, or this id with more after it) tracks nothing', () => isItem(ids.decidedOther));
test('a corrected decision tracks nothing', () => isItem(ids.decidedCorrected));
test('an owner turn after the decision makes the thread an item again, and its command names the decision', () => {
  isItem(ids.decidedBefore);
  const x = item(`thread:${ids.decidedBefore}`);
  assert.match(x.why, /no chore, question, ticket or feature names it, nor the refs of a decision since the owner's last word/);
  assert.match(x.command, new RegExp(`decide --class <c> --refs ${ids.decidedBefore}`));
});
test('the owner\'s answer to a question asked in the thread, after the decision, makes it an item again', () => isItem(ids.decidedAnswer));
test('a reopen after the decision makes the thread an item again', () => isItem(ids.decidedReopen));

test('nothing is deleted, closed or removed by the tick', () => {
  assert.deepEqual(snaps.after, snaps.before);
});

test('an unrecorded chore\'s item runs on its move\'s clock: at the first tick its two-day-old tip raises untracked-work, never move-stalled first', () => {
  const m = metrics();
  assert.equal(on('branch:chore-unrec', untracked(m)).length, 1, `raised at the first tick: ${JSON.stringify(untracked(m).map((x) => x.subject))}`);
  assert.deepEqual(m.findings.filter((f) => f.kind === 'move-stalled' && String(f.subject).startsWith('chore:unrec ')), [], 'no move-stalled before it');
  assert.deepEqual(on('branch:dev', untracked(m)), [], 'any other item waits untracked_after_hours from first_seen');
});

test('metrics and /api/data read only the file: no fetch, worktree list, head listing or gh call', () => {
  age(2 * DAY);
  const gh = path.join(T.base, 'spygh');
  write(path.join(gh, 'gh'), `#!/bin/sh\necho "$*" >> "${gh}/calls.log"\nexit 1\n`);
  fs.chmodSync(path.join(gh, 'gh'), 0o755);
  const env = { PATH: `${spy.env.PATH.split(path.delimiter)[0]}${path.delimiter}${gh}${path.delimiter}${process.env.PATH}` };
  const ghCalls = () => (fs.existsSync(path.join(gh, 'calls.log')) ? cliRead(fs.readFileSync, fs, path.join(gh, 'calls.log'), 'utf8') : '');
  for (const args of [['dashboard-data'], ['metrics', '--json']]) {
    spy.reset();
    const r = run(args, env);
    assert.equal(r.status, 0, r.err);
    const bad = spy.calls().split('\n').filter((l) => /^fetch |^worktree list|^for-each-ref .*refs\/heads( |$)/.test(l));
    assert.deepEqual(bad, [], `${args[0]} runs no git call for untracked work`);
    assert.equal(ghCalls(), '', `${args[0]} runs no forge call`);
  }
  assert.ok(on('branch:dev', untracked()).length === 1, 'metrics raises from the file alone');
});

test('past untracked_after_hours each item raises one untracked-work with its command; before it, nothing', () => {
  age(2 * DAY);
  const all = untracked();
  const one = (s) => { const f = on(s, all); assert.equal(f.length, 1, `${s} raises one untracked-work: ${JSON.stringify(all.map((x) => x.subject))}`); return f[0]; };
  assert.match(one('branch:dev').suggestion, /ack untracked-work branch:dev/);
  assert.equal(one('branch:dev').severity, 'medium');
  assert.match(one('worktree:scratch').suggestion, /remove it by hand/);
  assert.match(one('pr:dev').suggestion, /ticket or a chore/);
  assert.match(one(`thread:${ids.stale}`).suggestion, /thread ready/);
  assert.match(one(`question:${ids.qEnded}`).suggestion, new RegExp(`withdraw ${ids.qEnded}`));
  assert.match(one('pr:chore-dropped').suggestion, /close it, citing the drop/);
  const unrec = one('branch:chore-unrec');
  assert.match(unrec.suggestion, /chore adopt unrec/);
  assert.equal(unrec.severity, 'high', 'an open chore\'s missing record stands in for its move-stalled');
  assert.deepEqual(on('pr:chore-unpr', all), [], 'a live chore branch\'s PR raises nothing of its own');
  assert.equal(on('branch:chore-unpr', all).length, 1, 'its branch raises the one finding');
  age(H, 'branch:dev');
  assert.deepEqual(on('branch:dev', untracked()), [], 'an hour after first seen: not yet');
  setting('untracked_after_hours', 0.5);
  assert.equal(on('branch:dev', untracked()).length, 1, 'untracked_after_hours 0.5: an hour is past it');
  setting('untracked_after_hours', undefined);
});

test('a question with owner-question-waiting raised raises nothing more', () => {
  age(2 * DAY);
  setting('question_default_after_hours', 0.0001);
  const m = metrics();
  assert.ok(m.findings.some((f) => f.kind === 'owner-question-waiting' && f.subject === ids.qEnded), 'owner-question-waiting is raised on it');
  assert.deepEqual(on(`question:${ids.qEnded}`, untracked(m)), [], 'and untracked-work is not');
  setting('question_default_after_hours', undefined);
});

test('an unrecorded chore\'s C4 names its untracked-work in covered_by and raises no move-stalled; once adopted, it does', () => {
  age(2 * DAY);
  const moves = json(ok(['moves', '--json'])).moves;
  const m = moves.find((x) => x.subject === 'chore:unrec');
  assert.ok(m, 'chore:unrec has a move');
  assert.equal(m.flag, 'stalled', 'its C4 is stalled (two days)');
  assert.ok(m.covered_by.some((c) => c.kind === 'untracked-work' && c.subject === 'branch:chore-unrec'), `C4 lists the cover: ${JSON.stringify(m.covered_by)}`);
  const c3 = moves.find((x) => x.subject === 'chore:unpr');
  assert.ok(c3 && c3.move === 'merge-chore' && c3.covered_by.some((c) => c.kind === 'untracked-work' && c.subject === 'branch:chore-unpr'), `C3 lists the cover too: ${JSON.stringify(c3)}`);
  const rc = moves.find((x) => x.subject === 'chore:recurring-deps-20261201');
  assert.ok(rc && !rc.covered_by.some((c) => c.kind === 'untracked-work'), `a recurring run's move lists no untracked-work: ${JSON.stringify(rc)}`);
  const stalled = (all) => all.findings.filter((f) => f.kind === 'move-stalled' && String(f.subject).startsWith('chore:unrec '));
  assert.deepEqual(stalled(metrics()), [], 'no move-stalled beside untracked-work');
  // held with Upkeep (C0): no move lists the cover, so the item is an ordinary one, medium
  T.owner(['fleet', 'park', '--move', '--reason', 'a test move', '--owner']);
  try {
    const held = on('branch:chore-unrec', untracked());
    assert.equal(held.length, 1, 'held with Upkeep: still raised');
    assert.equal(held[0].severity, 'medium', 'held with Upkeep (C0): no move lists the cover, so medium');
  } finally { T.owner(['fleet', 'unpark', '--owner']); }
  ok(['chore', 'adopt', 'unrec', '--what', 'an adopted chore']);
  tick();
  const after = metrics();
  assert.deepEqual(on('branch:chore-unrec', untracked(after)), [], 'adopted: no untracked-work');
  assert.equal(stalled(after).length, 1, 'adopted: the stalled C4 raises move-stalled');
});

test('a branch deleted on origin drops off at the next tick; first_seen is kept for the rest', () => {
  age(2 * DAY);
  const kept = item('branch:dev').first_seen;
  execFileSync('git', ['update-ref', '-d', 'refs/heads/gone'], { cwd: T.org });
  tick();
  assert.equal(item('branch:gone'), null, 'gone is off origin, so off the file');
  assert.equal(item('branch:dev').first_seen, kept, 'dev keeps its first_seen');
});

test('forge github: a fork PR is left out; the same PR from home\'s own repo is an item', () => {
  g(['fetch', '-q', 'origin'], old);
  g(['merge', '-q', '--ff-only', 'origin/main'], old);
  const sf = path.join(old, PROJECT, 'settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "github"'));
  g(['commit', '-qam', 'forge github'], old);
  g(['push', '-q', 'origin', 'main'], old);
  const bin = path.join(T.base, 'fakegh');
  const pr = (number, head, fork) => ({ number, url: `https://example.test/pr/${number}`, headRefName: head, createdAt: iso(Date.now() - H), isCrossRepository: fork });
  write(path.join(bin, 'open.json'), JSON.stringify([pr(7, 'fork-x', true), pr(8, 'own-x', false)]));
  write(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> "${bin}/calls.log"\ncase "$*" in\n  "pr list --state open "*) cat "${bin}/open.json" ;;\n  "pr list --state closed "*) echo '[]' ;;\n  *) exit 1 ;;\nesac\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  tick({ PATH: `${bin}${path.delimiter}${process.env.PATH}` });
  const listed = cliRead(fs.readFileSync, fs, path.join(bin, 'calls.log'), 'utf8').split('\n').filter((l) => l.startsWith('pr list --state open '));
  assert.equal(listed.length, 1, `the tick lists the open PRs once, the list next-moves reads: ${listed.join(' | ')}`);
  assert.equal(item('pr:7'), null, 'a fork PR is the outside-PR review\'s');
  assert.ok(item('pr:8'), 'a PR from an unknown branch of home\'s own repo is an item');
  // a PR list that fails is no answer: last tick's pr: items stay, first_seen and all
  const seen8 = item('pr:8').first_seen;
  write(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> "${bin}/calls.log"\nexit 1\n`);
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  tick({ PATH: `${bin}${path.delimiter}${process.env.PATH}` });
  assert.equal(item('pr:8')?.first_seen, seen8, 'a PR list that fails keeps last tick\'s pr: items');
  assert.equal(cache().prs_unread, true, 'and says the open PRs went unread');
});

test('untracked_after_hours that is not a number above 0 counts as 24', () => {
  age(2 * DAY);
  age(H, 'branch:dev');
  for (const v of ['soon', 0]) {
    setting('untracked_after_hours', v);
    assert.deepEqual(on('branch:dev', untracked()), [], `untracked_after_hours ${JSON.stringify(v)}: an hour is not yet 24`);
  }
  setting('untracked_after_hours', undefined);
});

test('an ack of untracked-work by the supervisor lasts for good: it is the record that the thing stays', () => {
  age(2 * DAY);
  assert.equal(on('branch:dev', untracked()).length, 1, 'branch:dev is raised');
  ok(['ack', 'untracked-work', 'branch:dev', '--reason', 'a long-lived dev branch, kept on purpose']);
  setting('finding_ack_hours', 0.00001); // 36 ms: the window lapses before metrics runs
  const m = metrics();
  assert.deepEqual(on('branch:dev', untracked(m)), [], 'past finding_ack_hours it is not back among the findings');
  assert.ok(m.acknowledged.some((f) => f.kind === 'untracked-work' && f.subject === 'branch:dev'), 'it stays acknowledged');
  setting('finding_ack_hours', undefined);
});
