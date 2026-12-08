// ticket done-elsewhere, round 3 of PR #1084's finals (review C F1 and minors, review D minors):
// - the ticket's own branch reaching main without merge (a fast-forward or push of ticket/<id>, a
//   squash of its own PR) is refused, pointing at merge, on a merge project and on a squash one; a
//   branch made at main that never got a commit of its own is not;
// - the refusals the PR lists (superseded, merged), and a commit this repo can't read counting as not
//   landed;
// - a root commit's files are read for the touches warning, and the close prints the evidence's
//   subject and files beside the ticket's touches;
// - a fix ticket's evidence older than its incident is refused, and a record of one is not its fix;
// - a freed dependent's move dates from the close, not from the evidence commit.
// Each assertion here is one a mutant of its check turned red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, line } from './lib/kit.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const here = path.dirname(fileURLToPath(import.meta.url));
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

function project(name, { squash = false } = {}) {
  const F = fleetFixture(name);
  const { old } = F;
  let env = SUP;
  if (squash) {
    // a GitHub project that squashes; gh answers pr view's head from gh-heads.json ({ "<n>": "<branch>" })
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', '"forge": "github", "merge_method": "squash"'));
    const bin = path.join(F.base, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    const heads = path.join(F.base, 'gh-heads.json');
    fs.writeFileSync(heads, '{}\n');
    fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}\nconst a = process.argv.slice(2);\nif (a[0] !== 'pr' || a[1] !== 'view') process.exit(1);\nconst h = JSON.parse(require('fs').readFileSync(${JSON.stringify(heads)}, 'utf8'))[a[2]];\nif (!h) process.exit(1);\nprocess.stdout.write(h + '\\n');\n`, { mode: 0o755 });
    env = { ...SUP, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    F.heads = (o) => fs.writeFileSync(heads, JSON.stringify(o));
  }
  F.sup = (args) => F.ok(old, args, env);
  F.try = (args) => F.run(old, args, env);
  F.fails = (args) => { const r = F.run(old, args, env); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  F.ticket = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], notes: 'upkeep', ...extra })]);
  // a commit of file on the branch checked out, committed at iso (now when not given)
  F.commit = (subject, file, iso) => {
    fs.mkdirSync(path.dirname(path.join(old, file)), { recursive: true });
    fs.writeFileSync(path.join(old, file), `${subject}\n`);
    F.g(['add', '-A'], old);
    execFileSync('git', ['commit', '-qm', subject], { cwd: old, env: { ...process.env, ...(iso ? { GIT_COMMITTER_DATE: iso, GIT_AUTHOR_DATE: iso } : {}) } });
    return F.g(['rev-parse', 'HEAD'], old);
  };
  F.push = () => F.g(['push', '-q', 'origin', 'main'], old);
  F.readyIds = () => json(F.sup(['ready', '--json'])).ready.map((r) => r.id);
  F.logDir = path.join(old, 'docs/devteam/run/log');
  // a line as the kit would have written it, agoMs ago, by `by`
  F.hand = (o, agoMs, by = 'supervisor') => {
    const d = new Date(Date.now() - agoMs);
    const id = o.id ?? `${{ problem: 'p', decision: 'd', knowledge: 'k', phase: 'h' }[o.type]}-${stamp(d)}-${by}`;
    fs.mkdirSync(F.logDir, { recursive: true });
    fs.appendFileSync(path.join(F.logDir, by === 'supervisor' || by === 'owner' ? `${by}-${d.toISOString().slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
    return id;
  };
  return F;
}

// The ticket's own branch on main without merge: refused on either project, pointing at merge
function ownBranchCases(F) {
  const { old, g } = F;
  // a fast-forward of ticket/<id> onto main (a push of the branch): its tip, and any later commit
  F.ticket('ch-01-ff');
  g(['checkout', '-qb', 'ticket/ch-01-ff'], old);
  F.commit('build the ff ticket', 'ch/ch-01-ff/a.txt');
  const tip = F.commit('finish the ff ticket', 'ch/ch-01-ff/b.txt');
  g(['checkout', '-q', 'main'], old);
  g(['merge', '-q', '--ff-only', 'ticket/ch-01-ff'], old);
  const later = F.commit('later work on its paths', 'ch/ch-01-ff/c.txt');
  F.push();
  assert.equal(json(F.sup(['status', '--json'])).tickets.find((r) => r.id === 'ch-01-ff').merge_sha, null, 'merge never saw it land');
  for (const c of [tip, later]) assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-01-ff', '--commit', c, '--reason', 'x']), new RegExp(`ticket/ch-01-ff \\(${tip.slice(0, 12)}\\) is in ${c.slice(0, 12)}: that is ch-01-ff's own work reaching home's \\S+ without merge, so none of merge's gates or reviews ran on it, and a close would hide that; land it with merge ch-01-ff`));
  // the same with only origin's branch (a moved fleet, the local branch gone)
  F.ticket('ch-02-pushed');
  g(['checkout', '-qb', 'ticket/ch-02-pushed'], old);
  const tip2 = F.commit('build the pushed ticket', 'ch/ch-02-pushed/a.txt');
  g(['push', '-q', 'origin', 'ticket/ch-02-pushed'], old);
  g(['checkout', '-q', 'main'], old);
  g(['merge', '-q', '--ff-only', 'ticket/ch-02-pushed'], old);
  F.push();
  g(['fetch', '-q', 'origin'], old);
  g(['branch', '-q', '-D', 'ticket/ch-02-pushed'], old);
  assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-02-pushed', '--commit', tip2, '--reason', 'x']), new RegExp(`origin/ticket/ch-02-pushed \\(${tip2.slice(0, 12)}\\) is in ${tip2.slice(0, 12)}`));
  // the forge's squash of its own PR: the evidence's patch is the branch's whole diff, by --pr and by --commit
  F.ticket('ch-03-squash');
  g(['checkout', '-qb', 'ticket/ch-03-squash'], old);
  F.commit('squash part one', 'ch/ch-03-squash/a.txt');
  F.commit('squash part two', 'ch/ch-03-squash/b.txt');
  g(['checkout', '-q', 'main'], old);
  F.commit('unrelated work in between', 'misc/between.txt');
  g(['merge', '-q', '--squash', 'ticket/ch-03-squash'], old);
  g(['commit', '-qm', 'Build the squash ticket (#5)'], old);
  const sq = g(['rev-parse', 'HEAD'], old);
  F.push();
  assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-03-squash', '--pr', '5', '--reason', 'x']), new RegExp(`${sq.slice(0, 12)} is ticket/ch-03-squash's whole diff, squashed: that is ch-03-squash's own work .* land it with merge ch-03-squash`));
  assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-03-squash', '--commit', sq, '--reason', 'x']), /is ticket\/ch-03-squash's whole diff, squashed/);
  assert.equal(json(F.sup(['ticket', 'show', 'ch-03-squash'])).done_elsewhere, undefined, 'nothing was written');
  // a branch made at main that never got a commit of its own (its worker found nothing to build) is no
  // landing of its own: closed by the other work
  F.ticket('ch-04-empty');
  // main moves after the ticket's line, so the branch's tip is no older than it: only its reflog says
  // the branch never moved
  F.commit('main moves on', 'misc/moves.txt');
  F.push();
  g(['branch', 'ticket/ch-04-empty'], old);
  const other = F.commit('Other work built it (#6)', 'ch/ch-04-empty/a.txt');
  F.push();
  const r = F.try(['ticket', 'done-elsewhere', 'ch-04-empty', '--commit', other, '--reason', 'the other PR built it']);
  assert.equal(r.status, 0, r.err);
  // nor one that moved, but whose tip is older than its worker's first line (made at main before it ran)
  F.ticket('ch-05-ran');
  const old5 = F.commit('old main work', 'misc/old.txt', new Date(Date.now() - 3 * HOUR).toISOString());
  F.push();
  g(['branch', 'ticket/ch-05-ran', 'HEAD~1'], old);
  g(['branch', '-f', 'ticket/ch-05-ran', old5], old);
  F.hand({ type: 'phase', from: 'build', to: 'parked', note: 'nothing to build' }, HOUR, 'ch-05-ran');
  const built5 = F.commit('Other work built ch-05 (#7)', 'ch/ch-05-ran/a.txt');
  F.push();
  const r5 = F.try(['ticket', 'done-elsewhere', 'ch-05-ran', '--commit', built5, '--reason', 'the other PR built it']);
  assert.equal(r5.status, 0, r5.err);
}

test('done-elsewhere: on a merge project, its own branch landed without merge is refused; the refusals, an unreadable commit, a root commit, a fix older than its incident, a freed dependent\'s age', () => {
  const F = project('de-own-merge');
  const { old, g } = F;
  try {
    ownBranchCases(F);

    // a freed dependent's move dates from the close, not from its evidence (a day older); before any
    // merge here, which would date every move's slot from itself
    F.hand({ type: 'ticket', id: 'ch-20-root', title: 'root', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/ch-20-root/**'], done_when: ['x'], notes: 'upkeep' }, 48 * HOUR);
    F.hand({ type: 'ticket', id: 'ch-21-dep', title: 'dep', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: ['ch-20-root'], touches: ['ch/ch-21-dep/**'], done_when: ['x'], notes: 'upkeep' }, 48 * HOUR);
    const aged = F.commit('Root work landed a day ago (#50)', 'ch/ch-20-root/a.txt', new Date(Date.now() - 30 * HOUR).toISOString());
    F.push();
    const before = Date.now() - 1000;
    F.sup(['ticket', 'done-elsewhere', 'ch-20-root', '--commit', aged, '--reason', 'landed a day ago']);
    const m = json(F.sup(['moves', '--json'])).moves.find((x) => x.subject === 'ticket:ch-21-dep');
    assert.ok(Date.parse(m.since) >= before, `its move starts at the close, not at its evidence: ${JSON.stringify(m)}`);
    // the Board files it by the close too
    const row = json(F.sup(['status', '--json'])).tickets.find((x) => x.id === 'ch-20-root');
    assert.ok(Date.parse(row.done_elsewhere.closed_at) >= before, JSON.stringify(row.done_elsewhere));
    assert.equal(row.done_elsewhere.landed_at, new Date(g(['show', '-s', '--format=%cI', aged], old)).toISOString());

    // superseded, and merged: nothing to close
    F.ticket('ch-06-old');
    F.ticket('ch-06-new');
    F.sup(['ticket', 'set', 'ch-06-old', '--json', '{"superseded_by": "ch-06-new"}']);
    const any = F.commit('some work (#8)', 'ch/ch-06-old/a.txt');
    F.push();
    assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-06-old', '--commit', any, '--reason', 'x']), /ch-06-old is superseded by ch-06-new: nothing to close/);
    F.ticket('ch-07-merged');
    F.commit('ch-07-merged: build it', 'ch/ch-07-merged/a.txt');
    F.push();
    assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-07-merged', '--commit', any, '--reason', 'x']), /ch-07-merged is merged: nothing to close/);

    // a commit this repo can't read (a record from another clone, a commit gone with a rewrite) is not landed
    F.ticket('ch-08-unread');
    F.ticket('ch-09-on-unread', { depends_on: ['ch-08-unread'] });
    F.hand({ type: 'ticket', op: 'set', id: 'ch-08-unread', done_elsewhere: { commit: 'f'.repeat(40), pr: null, why: 'landed in a clone', landed_at: new Date().toISOString() } }, 0);
    assert.ok(F.readyIds().includes('ch-08-unread'), 'open work, since its commit can\'t be read');
    assert.ok(!F.readyIds().includes('ch-09-on-unread'), 'its dependent waits on it');
    assert.equal(json(F.sup(['status', '--json'])).tickets.find((r) => r.id === 'ch-08-unread').merge_sha, null);

    // the root commit: its files are read, so the touches warning runs; the evidence line names them
    const root = g(['rev-list', '--max-parents=0', 'HEAD'], old);
    F.ticket('ch-10-root');
    const rr = F.try(['ticket', 'done-elsewhere', 'ch-10-root', '--commit', root, '--reason', 'x']);
    assert.equal(rr.status, 0, rr.err);
    assert.match(rr.err, /ch-10-root: \w{12} changed none of its touches \(ch\/ch-10-root\/\*\*\)/, 'a root commit is warned of too');
    assert.match(rr.out, new RegExp(`\\nevidence: ${root.slice(0, 12)} "init" changed \\S.*, and \\d+ more; ch-10-root touches ch/ch-10-root/\\*\\*$`));
    // its records folder is no work path: a commit that changed its work is not warned of, nor listed as touched
    F.ticket('ch-11-recs', { touches: ['docs/devteam/project/tickets/ch-11-recs/findings.md', 'ch/ch-11-recs/**'] });
    const w11 = F.commit('the work of ch-11 (#9)', 'misc/elsewhere.txt');
    F.push();
    const r11 = F.try(['ticket', 'done-elsewhere', 'ch-11-recs', '--pr', '9', '--reason', 'x']);
    assert.equal(r11.status, 0, r11.err);
    assert.match(r11.out, new RegExp(`\\nevidence: ${w11.slice(0, 12)} "the work of ch-11 \\(#9\\)" changed misc/elsewhere\\.txt; ch-11-recs touches ch/ch-11-recs/\\*\\*$`));
    F.ticket('ch-12-only-recs', { touches: ['docs/devteam/project/tickets/ch-12-only-recs/findings.md'] });
    const w12 = F.commit('the work of ch-12 (#10)', 'misc/elsewhere12.txt');
    F.push();
    const r12 = F.try(['ticket', 'done-elsewhere', 'ch-12-only-recs', '--pr', '10', '--reason', 'x']);
    assert.equal(r12.status, 0, r12.err);
    assert.doesNotMatch(r12.err, /changed none of its touches/, 'only records in its touches: nothing to compare');
    assert.match(r12.out, new RegExp(`\\nevidence: ${w12.slice(0, 12)} ".*" changed misc/elsewhere12\\.txt; ch-12-only-recs touches nothing outside its records$`));

    // a fix ticket: evidence older than its incident is refused; a record of one is not its fix
    const fid = 'ch-30-fix';
    const p = F.hand({ type: 'problem', title: 'payment errors', severity: 3, realized: true, status: 'open', threatens: [], refs: [], fingerprints: ['web:log:L1'], sensor: 'web' }, 3 * HOUR);
    const rule = F.hand({ type: 'knowledge', kind: 'preference', statement: 'fix payment errors without asking', scope: 'class:incident-fix', status: 'accepted', evidence: [] }, 2.5 * HOUR, 'owner');
    F.hand({ type: 'decision', class: 'incident-fix', scope: 'sev:high', what: 'fix the payment timeout', authority: 'standing-rule', approved_by: rule, refs: [p, fid] }, 2 * HOUR);
    F.hand({ type: 'ticket', id: fid, title: 'payment timeout', feature: 'chores', component: 'ch', kind: 'fix', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${fid}/**`], done_when: ['no timeouts'] }, 2 * HOUR - 1000);
    const stage = () => json(F.sup(['peek', 'problem', p, '--json'])).incident.stage;
    assert.equal(stage(), 'fixing');
    const stale = F.commit('An old payment change (#41)', `ch/${fid}/old.txt`, new Date(Date.now() - 4 * HOUR).toISOString());
    F.push();
    assert.match(F.fails(['ticket', 'done-elsewhere', fid, '--pr', '41', '--reason', 'x']), new RegExp(`${stale.slice(0, 12)} \\(\\S+\\) is older than ${p}, the incident ${fid} fixes \\(opened \\S+\\): the incident happened with it on main, so it is not the fix`));
    F.hand({ type: 'ticket', op: 'set', id: fid, done_elsewhere: { commit: stale, pr: 41, why: 'written before the check', landed_at: new Date(Date.now() - 4 * HOUR).toISOString() } }, 0);
    assert.equal(stage(), 'fixing', 'a commit older than the incident is not its fix on main');
    F.hand({ type: 'ticket', op: 'set', id: fid, done_elsewhere: null }, 0);
    F.commit('Fix the payment timeout (#42)', `ch/${fid}/fix.txt`);
    F.push();
    F.sup(['ticket', 'done-elsewhere', fid, '--pr', '42', '--reason', 'the hotfix PR fixed it']);
    assert.equal(stage(), 'merged', 'a fix after the incident is');

  } finally { F.done(); }
});

test('done-elsewhere: on a squash project, its own branch landed without merge is refused, and so is its own PR by its head', () => {
  const F = project('de-own-squash', { squash: true });
  const { old, g } = F;
  try {
    ownBranchCases(F);
    // the forge squashed its own PR with a change of its own on top (a conflict resolved, a suggestion
    // applied): no patch match, but the PR's head is ticket/<id>
    F.ticket('ch-13-head');
    g(['checkout', '-qb', 'ticket/ch-13-head'], old);
    F.commit('head work', 'ch/ch-13-head/a.txt');
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--squash', 'ticket/ch-13-head'], old);
    fs.writeFileSync(path.join(old, 'ch/ch-13-head/extra.txt'), 'a suggestion applied\n');
    g(['add', '-A'], old);
    g(['commit', '-qm', 'Ship the head ticket (#11)'], old);
    F.commit('Other work built ch-14 (#12)', 'ch/ch-14-other/a.txt');
    F.push();
    F.heads({ 11: 'ticket/ch-13-head', 12: 'feat/other' });
    assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-13-head', '--pr', '11', '--reason', 'x']), /PR #11's head is ticket\/ch-13-head: that is ch-13-head's own work .* land it with merge ch-13-head/);
    // another head's PR is evidence
    F.ticket('ch-14-other');
    const r = F.try(['ticket', 'done-elsewhere', 'ch-14-other', '--pr', '12', '--reason', 'the other PR built it']);
    assert.equal(r.status, 0, r.err);
  } finally { F.done(); }
});

test('done-elsewhere: the Board files a done card by its close, and the port says the same', () => {
  const INDEX = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'dashboard', 'index.html'), 'utf8');
  const port = fs.readFileSync(path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'board', 'cards.ts'), 'utf8');
  const def = INDEX.split('\n').find((l) => l.startsWith('const boardAt = '));
  assert.ok(def, 'index.html defines boardAt');
  const ctx = vm.createContext({});
  vm.runInContext(`${def}\nthis.boardAt = boardAt;`, ctx);
  assert.equal(ctx.boardAt({ merged_at: '2026-12-04T00:00:00.000Z', done_elsewhere: { closed_at: '2026-12-08T00:00:00.000Z' } }), '2026-12-08T00:00:00.000Z', 'closed done elsewhere: by its close');
  assert.equal(ctx.boardAt({ merged_at: '2026-12-04T00:00:00.000Z' }), '2026-12-04T00:00:00.000Z', 'merged: by its merge');
  assert.ok(port.includes("export const boardAt = (t: Loose) => String(t.done_elsewhere?.closed_at || t.merged_at || '');"), 'the port defines it the same');
  const sort = 'cards.sort((a, b) => boardAt(b).localeCompare(boardAt(a))).slice(0, 5)';
  assert.ok(INDEX.includes(sort) && port.includes(sort.replace('(a, b)', '(a: Loose, b: Loose)')), 'Merged and Released sort by it');
});
