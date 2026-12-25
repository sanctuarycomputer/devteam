// The PR and run causes (kit-573; design every-wait-names-its-cause-and-every-put, A12): a hold on a
// pr: or run: cause is read from the forge once a tick, by observe-metrics alone, into
// run/cache/waits.json, so a merged PR releases it (T2r), a PR closed unmerged or a failed run fails it
// (T2f), and an open one past the hold's date is looked at again (T2u); metrics and /api/data read only
// that file. On next-moves-ticket-rows' git fixture (its own HOME, no DEVTEAM_* from the caller), with
// a fake gh on PATH that answers from test/fixtures/waits-pr-run/ and logs every call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { addTicket, project, readyGoal } from './lib/kit-1202-next-moves-ticket-rows.mjs';
import { json } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const FX = path.join(here, 'fixtures', 'waits-pr-run');
const DAY = 86400000;
const dayFromNow = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const SUP = { DEVTEAM_ROLE: 'supervisor' };
// a repo link the causes name, on GitHub by its remote (owner/name), with no checkout here
const LINKED = { linked: { kind: 'repo', remote: 'o/linked' } };

// The fake forge: gh on PATH, its answers copied from the fixture folder so a test can add its own.
function forge(P) {
  const bin = path.join(P.F.base, 'fake-forge');
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(path.join(FX, 'gh.sh'), path.join(bin, 'gh'));
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  fs.cpSync(path.join(FX, 'answers'), path.join(bin, 'answers'), { recursive: true });
  const log = path.join(bin, 'calls.log');
  const env = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  return {
    env,
    calls: () => (fs.existsSync(log) ? cliRead(fs.readFileSync, fs, log, 'utf8').split('\n').filter(Boolean) : []),
    clear: () => fs.rmSync(log, { force: true }),
    // gh can't reach the forge while on
    failing: (on) => (on ? fs.writeFileSync(path.join(bin, 'FAIL'), '') : fs.rmSync(path.join(bin, 'FAIL'), { force: true })),
    // gh pr list fails while on (the chore facts' list)
    listFailing: (on) => (on ? fs.writeFileSync(path.join(bin, 'FAIL_LIST'), '') : fs.rmSync(path.join(bin, 'FAIL_LIST'), { force: true })),
    // a test's own answer for a pr or run (pr-<n> or run-<id>), or back to the fixture's
    answer: (name, j) => (j ? fs.writeFileSync(path.join(bin, 'answers', `${name}.json`), JSON.stringify(j)) : fs.copyFileSync(path.join(FX, 'answers', `${name}.json`), path.join(bin, 'answers', `${name}.json`))),
    // the forge calls for causes: gh pr view and gh run view
    views: function () { return this.calls().filter((c) => /^(pr|run) view /.test(c)); },
    tick: () => P.F.ok(P.F.old, ['observe-metrics'], env),
  };
}
const cache = (P) => path.join(P.F.old, 'docs/devteam/run/cache/waits.json');
const hold = (P, id, causes, until = dayFromNow(7)) => P.sup(['ticket', 'hold', id, '--reason', `waits on ${causes.join(', ')}`, '--for', ...causes, '--until', until]);
// a planner's hold: the kit releases only the supervisor's (kit-1691), so a planner's done hold still reads T2r
const planHold = (P, id, causes, until = dayFromNow(7)) => P.F.ok(P.F.old, ['ticket', 'hold', id, '--reason', `waits on ${causes.join(', ')}`, '--for', ...causes, '--until', until], { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'prrun' });
// the clear-wait acts the kit wrote when it released a hold (kit-1691)
const clearWaits = (P) => { const d = path.join(P.F.old, 'docs/devteam/run/log'); return fs.readdirSync(d).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(d, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'act' && l.class === 'clear-wait'); };
// a supervisor line written by hand (a hold whose date has already gone by, which ticket hold refuses)
function handLine(P, body) {
  const at = new Date().toISOString();
  fs.appendFileSync(path.join(P.F.old, 'docs/devteam/run/log', `supervisor-${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, op: 'set', ...body, at, by: 'supervisor' })}\n`);
}

test('waits A12: a merged pr: cause releases the hold (T2r) before its date, a PR closed unmerged or a failed run: fails it (T2f), an open one past the date is T2u, a stale or missing file reads open, and only observe-metrics asks the forge, at most 20 times a tick', async (t) => {
  const P = project('wpr-forge', { forge: 'github', links: LINKED });
  readyGoal(P, 'PR and run causes', 'prrun');
  const F = forge(P);
  await t.test('a merged PR, before the hold\'s date: Release it (T2r) on a planner\'s hold; the supervisor\'s own the kit releases at that tick', () => {
    addTicket(P, 'pr-01-merged', 'prrun');
    planHold(P, 'pr-01-merged', ['pr:home#11']);
    addTicket(P, 'pr-14-sup', 'prrun');
    hold(P, 'pr-14-sup', ['pr:home#11']);
    F.tick();
    assert.equal(json(P.sup(['ticket', 'show', 'pr-14-sup'])).held, null, 'the supervisor\'s hold on the merged PR: released by the tick');
    assert.deepEqual(clearWaits(P).map((a) => a.refs), [['pr-14-sup']], 'one clear-wait act, for it alone');
    assert.ok(fs.existsSync(cache(P)), 'observe-metrics wrote run/cache/waits.json');
    const m = P.raw('ticket:pr-01-merged');
    assert.equal(m.move, 'release', `T2r: ${JSON.stringify(m)}`);
    const heldAt = json(P.sup(['ticket', 'show', 'pr-01-merged'])).updates.at(-1).at;
    assert.equal(m.since, heldAt, 'since the hold: the merge came before it (the later of the two)');
    assert.match(m.words, /PR home#11 merged/, `its words: ${m.words}`);
    assert.deepEqual(m.wait?.causes.map((c) => c.state), ['resolved']);
    const w = json(cliRead(fs.readFileSync, fs, cache(P), 'utf8'));
    assert.equal(w.causes['pr:home#11']?.state, 'resolved', `waits.json: ${JSON.stringify(w)}`);
  });
  await t.test('a hold placed again while the tick reads the forge is the new hold: the kit releases neither, and writes no act', () => {
    // the supervisor's first: the first ticket due is the one a stale copy of the log would read
    addTicket(P, 'pr-15-held-again', 'prrun');
    hold(P, 'pr-15-held-again', ['pr:home#11']);
    addTicket(P, 'pr-16-owner-again', 'prrun');
    hold(P, 'pr-16-owner-again', ['pr:home#11']);
    // the first forge call runs the hook once: the supervisor holds pr-15 again on an open PR, the
    // owner holds pr-16 again on the same cause, both written after the tick read the log
    const bin = path.join(P.F.base, 'fake-forge');
    fs.renameSync(path.join(bin, 'gh'), path.join(bin, 'gh.orig'));
    fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nhere=$(dirname "$0")\nif [ -f "$here/hook.mjs" ]; then "${process.execPath}" "$here/hook.mjs" || exit 1; rm -f "$here/hook.mjs"; fi\nexec "$here/gh.orig" "$@"\n`);
    fs.chmodSync(path.join(bin, 'gh'), 0o755);
    const logDir = path.join(P.F.old, 'docs/devteam/run/log');
    fs.writeFileSync(path.join(bin, 'hook.mjs'), `import fs from 'node:fs';
const line = (by, body) => { const at = new Date().toISOString(); fs.appendFileSync(${JSON.stringify(logDir)} + '/' + by + '-' + at.slice(0, 7) + '.jsonl', JSON.stringify({ v: 1, op: 'set', ...body, at, by }) + '\\n'); };
line('owner', { type: 'ticket', id: 'pr-16-owner-again', held: 'the owner holds it again', held_for: ['pr:home#11'] });
line('supervisor', { type: 'ticket', id: 'pr-15-held-again', held: 'waits on pr:home#13', held_for: ['pr:home#13'] });
`);
    try {
      F.tick();
    } finally {
      fs.renameSync(path.join(bin, 'gh.orig'), path.join(bin, 'gh'));
    }
    assert.ok(!fs.existsSync(path.join(bin, 'hook.mjs')), 'the hook ran during the tick');
    const a = json(P.sup(['ticket', 'show', 'pr-16-owner-again']));
    assert.equal(a.held, 'the owner holds it again', "pr-16: the owner's new hold stands");
    const b = json(P.sup(['ticket', 'show', 'pr-15-held-again']));
    assert.deepEqual([b.held, b.held_for], ['waits on pr:home#13', ['pr:home#13']], "pr-15: the supervisor's new hold, on an open PR, stands");
    assert.deepEqual(clearWaits(P).map((x) => x.refs), [['pr-14-sup']], 'no clear-wait act for either: the one act is still pr-14-sup\'s');
    // the re-read skipped both: no release line was written for either (the owner's would be set aside, so only this sees it)
    const logDir2 = path.join(P.F.old, 'docs/devteam/run/log');
    const released = fs.readdirSync(logDir2).filter((x) => x.startsWith('supervisor-')).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(logDir2, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((l) => l.type === 'ticket' && ['pr-15-held-again', 'pr-16-owner-again'].includes(l.id) && l.held === null);
    assert.deepEqual(released.map((l) => l.id), [], 'no release line for either: the re-read skipped both');
  });
  await t.test('a hold placed between the re-read and the release line stands: the supervisor\'s is never overwritten, the owner\'s sets the release aside; no act for either, a warning for each', () => {
    addTicket(P, 'pr-17-late-sup', 'prrun');
    hold(P, 'pr-17-late-sup', ['pr:home#11']);
    addTicket(P, 'pr-18-late-owner', 'prrun');
    hold(P, 'pr-18-late-owner', ['pr:home#11']);
    // the hook runs once a ticket, after its re-read and before its release line
    const logDir = path.join(P.F.old, 'docs/devteam/run/log');
    const hook = path.join(P.F.base, 'before-release.mjs');
    fs.writeFileSync(hook, `import fs from 'node:fs';
const id = process.argv[2];
const line = (by, body) => { const at = new Date().toISOString(); fs.appendFileSync(${JSON.stringify(logDir)} + '/' + by + '-' + at.slice(0, 7) + '.jsonl', JSON.stringify({ v: 1, op: 'set', ...body, at, by }) + '\\n'); };
if (id === 'pr-17-late-sup') line('supervisor', { type: 'ticket', id, held: 'waits on pr:home#13', held_for: ['pr:home#13'] });
if (id === 'pr-18-late-owner') line('owner', { type: 'ticket', id, held: 'the owner holds it again', held_for: ['pr:home#11'] });
`);
    const r = P.F.run(P.F.old, ['observe-metrics'], { ...F.env, DEVTEAM_TEST: '1', DEVTEAM_TEST_BEFORE_RELEASE: hook });
    assert.equal(r.status, 0, r.err || r.out);
    const a = json(P.sup(['ticket', 'show', 'pr-17-late-sup']));
    assert.deepEqual([a.held, a.held_for], ['waits on pr:home#13', ['pr:home#13']], "pr-17: the supervisor's hold placed in the window stands");
    const b = json(P.sup(['ticket', 'show', 'pr-18-late-owner']));
    assert.equal(b.held, 'the owner holds it again', "pr-18: the owner's hold placed in the window stands");
    const sup = fs.readdirSync(logDir).filter((x) => x.startsWith('supervisor-')).flatMap((x) => cliRead(fs.readFileSync, fs, path.join(logDir, x), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
    assert.deepEqual(sup.filter((l) => l.type === 'ticket' && l.id === 'pr-17-late-sup' && l.held === null).map((l) => l.id), [], 'pr-17: no release line was written (appendLog\'s unless, under the lock)');
    assert.deepEqual(clearWaits(P).map((x) => x.refs), [['pr-14-sup']], 'no clear-wait act for either');
    assert.match(r.err, /pr-17-late-sup's resolved hold was not released: the supervisor wrote to it while it was read, so it stands/, `the supervisor's case is warned of: ${r.err}`);
    assert.match(r.err, /pr-18-late-owner's release was set aside \(held again by a higher writer\), so no clear-wait act was written/, `the owner's case is warned of: ${r.err}`);
  });
  await t.test('a PR closed unmerged, and a failed run: the wait failed (T2f)', () => {
    addTicket(P, 'pr-02-closed', 'prrun');
    addTicket(P, 'pr-03-run-failed', 'prrun');
    hold(P, 'pr-02-closed', ['pr:home#12']);
    hold(P, 'pr-03-run-failed', ['run:home:22']);
    F.tick();
    const c = P.raw('ticket:pr-02-closed');
    assert.equal(c.move, 'wait-failed', `closed unmerged: ${JSON.stringify(c)}`);
    assert.equal(c.since, '2026-12-02T11:00:00.000Z');
    const r = P.raw('ticket:pr-03-run-failed');
    assert.equal(r.move, 'wait-failed', `failed run: ${JSON.stringify(r)}`);
    assert.equal(r.since, '2026-12-04T13:00:00.000Z');
  });
  await t.test('a run that succeeded releases; one still running waits; an open PR past the hold\'s date is T2u', () => {
    addTicket(P, 'pr-04-run-ok', 'prrun');
    addTicket(P, 'pr-05-run-going', 'prrun');
    addTicket(P, 'pr-06-open-late', 'prrun');
    planHold(P, 'pr-04-run-ok', ['run:home:21']);
    hold(P, 'pr-05-run-going', ['run:home:23']);
    handLine(P, { type: 'ticket', id: 'pr-06-open-late', held: 'waits on its PR', held_for: ['pr:home#13'], held_until: dayFromNow(-2) });
    F.tick();
    assert.equal(P.raw('ticket:pr-04-run-ok').move, 'release');
    assert.equal(P.raw('ticket:pr-05-run-going').move, 'held', 'a run in progress is a valid wait (T2q)');
    const late = P.raw('ticket:pr-06-open-late');
    assert.equal(late.move, 'review-hold', `T2u: ${JSON.stringify(late)}`);
    assert.deepEqual(late.wait?.causes.map((c) => c.state), ['open'], 'the forge says open');
  });
  await t.test('a tick when gh can\'t answer keeps each cause\'s last answer: T2r and T2f stand', () => {
    F.failing(true);
    F.clear();
    F.tick();
    F.failing(false);
    assert.ok(F.views().length > 0, 'the tick asked, and gh failed');
    assert.equal(P.raw('ticket:pr-04-run-ok').move, 'release', 'the run that succeeded is still done');
    assert.equal(P.raw('ticket:pr-03-run-failed').move, 'wait-failed', 'the failed run is still failed');
  });
  await t.test('a closed PR and a finished run are asked again each tick: a re-run run goes back to waiting', () => {
    F.clear();
    F.tick();
    const v = F.views();
    for (const c of ['pr view 12', 'run view 21', 'run view 22']) assert.ok(v.some((x) => x.startsWith(`${c} `)), `${c} is asked again: ${v.join(' | ')}`);
    F.answer('run-22', { status: 'in_progress', conclusion: null, updatedAt: null });
    F.tick();
    assert.equal(P.raw('ticket:pr-03-run-failed').move, 'held', 'the failed run, re-run: waiting again');
    F.answer('run-22');
    F.tick();
    assert.equal(P.raw('ticket:pr-03-run-failed').move, 'wait-failed', 'failed again');
  });
  await t.test('a supervisor\'s drain on a PR is asked too: merged, Release the drain (G3r)', () => {
    const G = P.defined('Drained for a PR');
    P.sup(['goal', 'hold', G, 'drain', '--reason', 'after PR 14', '--for', 'pr:home#14', '--until', dayFromNow(7)]);
    F.clear();
    F.tick();
    assert.ok(F.views().some((c) => /^pr view 14 /.test(c)), `the drain's cause is asked: ${F.views().join(' | ')}`);
    assert.equal(P.raw(`goal:${G}`).move, 'release', 'G3r');
  });
  await t.test('a repo link\'s PR and run are asked of that repo; a home PR the chore facts list open is asked of nobody', () => {
    addTicket(P, 'pr-07-linked', 'prrun');
    addTicket(P, 'pr-08-chore-pr', 'prrun');
    hold(P, 'pr-07-linked', ['pr:linked#41', 'run:linked:51']);
    hold(P, 'pr-08-chore-pr', ['pr:home#31']);
    P.sup(['ticket', 'release', 'pr-02-closed', '--reason', 'its PR was closed']);
    addTicket(P, 'pr-11-landed', 'prrun');
    addTicket(P, 'pr-12-gone', 'prrun');
    addTicket(P, 'pr-13-new', 'prrun');
    hold(P, 'pr-11-landed', ['pr:home#15']);
    hold(P, 'pr-12-gone', ['pr:home#16']);
    P.merge('pr-11-landed');
    P.sup(['ticket', 'set', 'pr-12-gone', '--json', JSON.stringify({ superseded_by: 'pr-13-new' })]);
    F.clear();
    F.tick();
    const v = F.views();
    assert.ok(v.some((c) => /^pr view 41 .*--repo o\/linked/.test(c)), `the link's PR, of its repo: ${v.join(' | ')}`);
    assert.ok(v.some((c) => /^run view 51 .*--repo o\/linked/.test(c)), `the link's run, of its repo: ${v.join(' | ')}`);
    assert.ok(!v.some((c) => /^pr view 31\b/.test(c)), `pr:home#31 is in run/cache/chores.json: no call (${v.join(' | ')})`);
    assert.ok(!v.some((c) => /^pr view 12\b/.test(c)), `pr:home#12's hold was released: not live, no call (${v.join(' | ')})`);
    assert.ok(!v.some((c) => /^pr view 15\b/.test(c)), `pr:home#15's ticket merged: its hold isn't in force, no call (${v.join(' | ')})`);
    assert.ok(!v.some((c) => /^pr view 16\b/.test(c)), `pr:home#16's ticket was superseded: no call (${v.join(' | ')})`);
    assert.equal(P.raw('ticket:pr-07-linked').move, 'held', 'merged PR, unanswered run: still waiting');
    assert.deepEqual(P.raw('ticket:pr-07-linked').wait.causes.map((c) => c.state), ['resolved', 'open']);
  });
  await t.test('the chore facts\' open PRs are trusted only while that list is under two ticks old', () => {
    const cf = path.join(P.F.old, 'docs/devteam/run/cache/chores.json');
    const facts = json(cliRead(fs.readFileSync, fs, cf, 'utf8'));
    assert.ok(facts.prs.open.some((p) => p.number === 31), 'chore PR 31 is in the list');
    facts.prs.at = new Date(Date.now() - 31 * 60000).toISOString();
    fs.writeFileSync(cf, JSON.stringify(facts));
    F.listFailing(true);
    F.clear();
    F.tick();
    F.listFailing(false);
    const v = F.calls();
    assert.ok(v.some((c) => c.startsWith('pr list ')) && json(cliRead(fs.readFileSync, fs, cf, 'utf8')).prs.at === facts.prs.at, 'the list failed: the 31-minute-old list is kept');
    assert.ok(v.some((c) => /^pr view 31 /.test(c)), `a list 31 minutes old: pr:home#31 is asked (${v.join(' | ')})`);
  });
  await t.test('metrics and /api/data read the file and never ask the forge', () => {
    F.clear();
    P.F.ok(P.F.old, ['metrics', '--json'], F.env);
    P.F.ok(P.F.old, ['dashboard-data'], F.env);
    P.F.ok(P.F.old, ['moves', '--json'], F.env);
    assert.deepEqual(F.calls(), [], 'no gh call at all');
    assert.equal(P.raw('ticket:pr-01-merged').move, 'release', 'still read from the file');
  });
  await t.test('a file two ticks old, or none, reads open: the hold waits', () => {
    const w = json(cliRead(fs.readFileSync, fs, cache(P), 'utf8'));
    fs.writeFileSync(cache(P), JSON.stringify({ ...w, at: new Date(Date.now() - 20 * 60000).toISOString() }));
    assert.equal(P.raw('ticket:pr-01-merged').move, 'release', 'a file 20 minutes old (over one tick, under two) is still read');
    fs.writeFileSync(cache(P), JSON.stringify({ ...w, at: new Date(Date.now() - 31 * 60000).toISOString() }));
    assert.equal(P.raw('ticket:pr-01-merged').move, 'held', 'a file over two ticks (2 x 15 min) old: open');
    fs.rmSync(cache(P));
    assert.equal(P.raw('ticket:pr-01-merged').move, 'held', 'no file: open');
    assert.equal(P.raw('ticket:pr-03-run-failed').move, 'held', 'no file: open, not failed');
  });
  await t.test('one call per distinct cause, at most 20 a tick; the ones left over are read first next tick', () => {
    addTicket(P, 'pr-09-many', 'prrun');
    addTicket(P, 'pr-10-same', 'prrun');
    const many = Array.from({ length: 25 }, (_, i) => `pr:home#${101 + i}`);
    hold(P, 'pr-09-many', many);
    hold(P, 'pr-10-same', ['pr:home#101']);
    F.clear();
    F.tick();
    const first = F.views();
    assert.equal(first.length, 20, `20 forge calls, no more: ${first.length}`);
    assert.equal(new Set(first).size, first.length, 'each cause asked once, pr:home#101 too though two holds name it');
    F.clear();
    F.tick();
    const second = F.views();
    const asked = new Set(first);
    const left = many.map((c) => c.split('#')[1]).filter((n) => !first.some((x) => x.startsWith(`pr view ${n} `)));
    assert.ok(left.length > 0, 'some causes were left over');
    for (const n of left) assert.ok(second.some((x) => x.startsWith(`pr view ${n} `)), `pr:home#${n}, left over, is read next tick: ${second.join(' | ')}`);
    const lastNew = second.map((x) => !asked.has(x)).lastIndexOf(true);
    const firstOld = second.findIndex((x) => asked.has(x));
    assert.ok(firstOld === -1 || lastNew < firstOld, `the ones left over come first: ${second.join(' | ')}`);
    // over the cap: 25 causes never asked go first, so the two runs asked just now wait their turn
    const w = json(cliRead(fs.readFileSync, fs, cache(P), 'utf8'));
    const now = new Date().toISOString();
    for (const c of many) w.causes[c] = { state: 'open', how: null, since: null, read_at: null };
    for (const r of ['run:home:21', 'run:home:22']) assert.ok(['resolved', 'failed'].includes(w.causes[r]?.state), `${r} has its end: ${JSON.stringify(w.causes[r])}`);
    for (const r of ['run:home:21', 'run:home:22']) w.causes[r] = { ...w.causes[r], read_at: now };
    fs.writeFileSync(cache(P), JSON.stringify(w));
    F.clear();
    F.tick();
    assert.ok(!F.views().some((c) => /^run view 2[12] /.test(c)), `both runs are past the cap this tick: ${F.views().join(' | ')}`);
    assert.equal(P.raw('ticket:pr-04-run-ok').move, 'release', 'past the cap, the run that succeeded is still done');
    assert.equal(P.raw('ticket:pr-03-run-failed').move, 'wait-failed', 'past the cap, the failed run is still failed');
  });
});

test('waits: with forge git a pr: and a run: make no gh call and read open', () => {
  const P = project('wpr-git', { links: LINKED });
  readyGoal(P, 'No forge', 'noforge');
  const F = forge(P);
  addTicket(P, 'pg-01-git', 'noforge');
  hold(P, 'pg-01-git', ['pr:home#11', 'run:home:21']);
  F.tick();
  assert.deepEqual(F.views(), [], 'no gh pr view or run view');
  const m = P.raw('ticket:pg-01-git');
  assert.equal(m.move, 'held');
  assert.deepEqual(m.wait.causes.map((c) => c.state), ['open', 'open']);
});

test('waits: each check name this ticket adds is one real test', () => {
  const self = cliRead(fs.readFileSync, fs, new URL(import.meta.url), 'utf8');
  const tag = ['waits', ' A'].join('');
  const found = [...self.matchAll(new RegExp(`${tag}(\\d+):`, 'g'))];
  assert.deepEqual(found.map((m) => Number(m[1])), [12], 'the check this ticket adds, once');
  for (const m of found) {
    const start = self.lastIndexOf('\n', m.index) + 1;
    assert.equal(self.slice(start, m.index), "test('", `${m[0]} is a top-level test's own name`);
    const close = self.indexOf("', ", m.index);
    assert.match(self.slice(close, close + 20), /^', (async )?\((t)?\) => \{/, `${m[0]} has no options: neither skipped nor todo`);
  }
  const no = ['.sk', 'ip(', '|.to', 'do(', '|sk', 'ip:', '|to', 'do:'].join('').split('|');
  for (const x of no) assert.ok(!self.includes(x), `the file has no ${x}`);
  const DT = path.join(here, '..', 'docs/devteam/scripts/devteam.mjs');
  const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)])) : []);
  for (const f of [...files(FX), DT]) assert.ok(!new RegExp(`${tag}\\d+:`).test(cliRead(fs.readFileSync, fs, f, 'utf8')), `no check name in ${path.relative(here, f)}`);
});
