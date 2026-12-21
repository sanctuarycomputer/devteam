// ticket done-elsewhere, round 3 of PR #1084's finals (review C F1 and minors, review D minors):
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
import { fileURLToPath } from 'node:url';
import { lander, mergeAct } from './lib/done-elsewhere.mjs';
import { fleetFixture, json, line, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const HOUR = 3600000;
const here = path.dirname(fileURLToPath(import.meta.url));
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

function project(name) {
  const F = fleetFixture(name);
  const { old } = F;
  const env = SUP;
  F.land = lander(F);
  F.sup = (args) => F.ok(old, args, env);
  F.try = (args) => F.run(old, args, env);
  F.fails = (args) => { const r = F.run(old, args, env); assert.notEqual(r.status, 0, `${args.join(' ')} should fail: ${r.out}`); return `${r.err}\n${r.out}`; };
  F.ticket = (id, extra = {}) => F.sup(['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: [`ch/${id}/**`], done_when: ['the tidy check passes in CI'], notes: 'upkeep', ...extra })]);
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

test('done-elsewhere: a chore merge landed is evidence; the refusals, an unreadable commit, a root commit, a fix older than its incident, a freed dependent\'s age', () => {
  const F = project('de-refusals');
  const { old, g } = F;
  try {
    // a chore landed by the kit's own merge (forge git), its act logged: evidence, by its merge commit
    // and by the commit in it
    const w = path.join(old, '.worktrees', 'chore-notes');
    g(['worktree', 'add', '-q', '-b', 'chore-notes', w, 'origin/main'], old);
    write(path.join(w, 'docs/devteam/project/designs/notes.md'), 'n\n');
    g(['add', '-A'], w);
    g(['commit', '-qm', 'notes'], w);
    g(['push', '-q', 'origin', 'chore-notes'], w);
    const head = g(['rev-parse', 'HEAD'], w);
    g(['worktree', 'remove', '--force', w], old);
    write(path.join(old, 'docs/devteam/run/pr/chore-notes.md'), '# chore-notes: x\n\n## One-way doors\n\nNone.\n');
    F.sup(['merge', '--chore', 'notes']);
    g(['pull', '-q', '--ff-only', 'origin', 'main'], old);
    F.ticket('ch-01-notes');
    for (const c of [g(['rev-parse', 'HEAD'], old), head]) {
      assert.match(F.sup(['ticket', 'done-elsewhere', 'ch-01-notes', '--commit', c, '--reason', 'the chore did it']), /\nlanded by the merge of chore-notes \(a-\S+-supervisor\)\nevidence: /);
      F.sup(['ticket', 'set', 'ch-01-notes', '--json', '{"done_elsewhere": null}']);
    }
    // closed again: the row's close is the last one, not the first
    const again = Date.now();
    F.sup(['ticket', 'done-elsewhere', 'ch-01-notes', '--commit', head, '--reason', 'the chore did it']);
    assert.ok(Date.parse(json(F.sup(['status', '--json'])).tickets.find((x) => x.id === 'ch-01-notes').done_elsewhere.closed_at) >= again, 'closed_at is the last close');

    // a freed dependent's move dates from the close, not from its evidence (a day older)
    F.hand({ type: 'ticket', id: 'ch-20-root', title: 'root', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/ch-20-root/**'], done_when: ['x'], notes: 'upkeep' }, 48 * HOUR);
    F.hand({ type: 'ticket', id: 'ch-21-dep', title: 'dep', feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: ['ch-20-root'], touches: ['ch/ch-21-dep/**'], done_when: ['x'], notes: 'upkeep' }, 48 * HOUR);
    const aged = F.land('Root work landed a day ago (#50)', 'ch/ch-20-root/a.txt', new Date(Date.now() - 30 * HOUR).toISOString());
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
    const any = F.land('some work (#8)', 'ch/ch-06-old/a.txt');
    assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-06-old', '--commit', any, '--reason', 'x']), /ch-06-old is superseded by ch-06-new: nothing to close/);
    F.ticket('ch-07-merged');
    F.land('ch-07-merged: build it', 'ch/ch-07-merged/a.txt');
    assert.match(F.fails(['ticket', 'done-elsewhere', 'ch-07-merged', '--commit', any, '--reason', 'x']), /ch-07-merged is merged: nothing to close/);

    // a commit this repo can't read (a record from another clone, a commit gone with a rewrite) is not landed
    F.ticket('ch-08-unread');
    F.ticket('ch-09-on-unread', { depends_on: ['ch-08-unread'] });
    F.hand({ type: 'ticket', op: 'set', id: 'ch-08-unread', done_elsewhere: { commit: 'f'.repeat(40), pr: null, why: 'landed in a clone', landed_at: new Date().toISOString() } }, 0);
    assert.ok(F.readyIds().includes('ch-08-unread'), 'open work, since its commit can\'t be read');
    assert.ok(!F.readyIds().includes('ch-09-on-unread'), 'its dependent waits on it');
    assert.equal(json(F.sup(['status', '--json'])).tickets.find((r) => r.id === 'ch-08-unread').merge_sha, null);

    // the root commit: its files are read, so the touches warning runs; the evidence line names them
    // (a chore's branch with a history of its own)
    g(['checkout', '-q', '--orphan', 'chore-orphan'], old);
    g(['commit', '-qm', 'init'], old);
    const root = g(['rev-parse', 'HEAD'], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '--allow-unrelated-histories', '-m', `x\n\nMerged chore-orphan at ${root}`, 'chore-orphan'], old);
    g(['push', '-q', 'origin', 'main'], old);
    mergeAct(old, 'chore-orphan', root);
    F.ticket('ch-10-root');
    const rr = F.try(['ticket', 'done-elsewhere', 'ch-10-root', '--commit', root, '--reason', 'x']);
    assert.equal(rr.status, 0, rr.err);
    assert.match(rr.err, /ch-10-root: \w{12} changed none of its touches \(ch\/ch-10-root\/\*\*\)/, 'a root commit is warned of too');
    assert.match(rr.out, new RegExp(`\\nevidence: ${root.slice(0, 12)} "init" changed \\S.*, and \\d+ more; ch-10-root touches ch/ch-10-root/\\*\\*$`));
    // its records folder is no work path: a commit that changed its work is not warned of, nor listed as touched
    F.ticket('ch-11-recs', { touches: ['docs/devteam/project/tickets/ch-11-recs/findings.md', 'ch/ch-11-recs/**'] });
    const w11 = F.land('the work of ch-11 (#9)', 'misc/elsewhere.txt');
    const r11 = F.try(['ticket', 'done-elsewhere', 'ch-11-recs', '--pr', '9', '--reason', 'x']);
    assert.equal(r11.status, 0, r11.err);
    assert.match(r11.out, new RegExp(`\\nevidence: ${w11.slice(0, 12)} "the work of ch-11 \\(#9\\)" changed misc/elsewhere\\.txt; ch-11-recs touches ch/ch-11-recs/\\*\\*$`));
    F.ticket('ch-12-only-recs', { touches: ['docs/devteam/project/tickets/ch-12-only-recs/findings.md'] });
    const w12 = F.land('the work of ch-12 (#10)', 'misc/elsewhere12.txt');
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
    const stale = F.land('An old payment change (#41)', `ch/${fid}/old.txt`, new Date(Date.now() - 4 * HOUR).toISOString());
    assert.match(F.fails(['ticket', 'done-elsewhere', fid, '--pr', '41', '--reason', 'x']), new RegExp(`${stale.slice(0, 12)} \\(\\S+\\) is older than ${p}, the incident ${fid} fixes \\(opened \\S+\\): the incident happened with it on main, so it is not the fix`));
    F.hand({ type: 'ticket', op: 'set', id: fid, done_elsewhere: { commit: stale, pr: 41, why: 'written before the check', landed_at: new Date(Date.now() - 4 * HOUR).toISOString() } }, 0);
    assert.equal(stage(), 'fixing', 'a commit older than the incident is not its fix on main');
    F.hand({ type: 'ticket', op: 'set', id: fid, done_elsewhere: null }, 0);
    F.land('Fix the payment timeout (#42)', `ch/${fid}/fix.txt`);
    F.sup(['ticket', 'done-elsewhere', fid, '--pr', '42', '--reason', 'the hotfix PR fixed it']);
    assert.equal(stage(), 'merged', 'a fix after the incident is');

  } finally { F.done(); }
});

test('done-elsewhere: the Board files a done card by its close, and the port says the same', () => {
  const port = cliRead(fs.readFileSync, fs, path.join(here, '..', 'apps', 'dashboard', 'src', 'views', 'board', 'cards.ts'), 'utf8');
  // the tree has no index.html: the port's boardAt is the one run, its type taken off (kit-1771)
  const def = port.split('\n').find((l) => l.startsWith('export const boardAt = '))?.replace('export ', '').replace('(t: Loose)', '(t)');
  assert.ok(def, 'cards.ts defines boardAt');
  const ctx = vm.createContext({});
  vm.runInContext(`${def}\nthis.boardAt = boardAt;`, ctx);
  assert.equal(ctx.boardAt({ merged_at: '2026-12-04T00:00:00.000Z', done_elsewhere: { closed_at: '2026-12-08T00:00:00.000Z' } }), '2026-12-08T00:00:00.000Z', 'closed done elsewhere: by its close');
  assert.equal(ctx.boardAt({ merged_at: '2026-12-04T00:00:00.000Z' }), '2026-12-04T00:00:00.000Z', 'merged: by its merge');
  assert.ok(port.includes("export const boardAt = (t: Loose) => String(t.done_elsewhere?.closed_at || t.merged_at || '');"), 'the port defines it the same');
  const sort = 'cards.sort((a, b) => boardAt(b).localeCompare(boardAt(a))).slice(0, 5)';
  assert.ok(port.includes(sort.replace('(a, b)', '(a: Loose, b: Loose)')), 'Merged and Released sort by it');
});
