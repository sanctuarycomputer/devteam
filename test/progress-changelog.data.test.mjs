// Progress's Changelog tab: its data. The page's progress-changelog block (clAgo, clRows, clGroups) run alone in
// vm: Unreleased and each release's rows, chores only with Show maintenance, a project with no release; then
// dashboard-data on a real git project: each merged ticket's PR (a merge's "Merge pull request #N" or a squash's
// "(#N)"), its release, the merges with no ticket and their kinds, before and after the first tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, multiFixture, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const INDEX = cliRead(fs.readFileSync, fs, path.join(here, '..', 'docs', 'devteam', 'dashboard', 'index.html'), 'utf8');
const block = (src, name) => {
  const a = src.indexOf(`/* ${name} start */`), b = src.indexOf(`/* ${name} end */`);
  assert.ok(a >= 0 && b > a, `the ${name} block is in the page`);
  assert.equal(src.indexOf(`/* ${name} start */`, a + 1), -1, `one ${name} block`);
  return src.slice(a, b + `/* ${name} end */`.length);
};
const loadBlock = () => {
  const ctx = vm.createContext({});
  vm.runInContext(`${block(INDEX, 'progress-changelog')}\nthis.clAgo = clAgo; this.clRows = clRows; this.clGroups = clGroups; this.clMaintNote = clMaintNote; this.CL_FRESH = CL_FRESH;`, ctx);
  return ctx;
};
// The fixtures' git clock: every git call these tests make gets its own minute (from 2026-01-01), so no two of their
// commits or annotated tags share a second, however fast the machine. Tags dated the same second are ordered by name,
// not by which came first. A lightweight tag has its commit's date, so two on one commit still tie, as the tests mean.
function gitClock(t) {
  const had = { GIT_AUTHOR_DATE: process.env.GIT_AUTHOR_DATE, GIT_COMMITTER_DATE: process.env.GIT_COMMITTER_DATE };
  t.after(() => { for (const [k, v] of Object.entries(had)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  let n = 0;
  const tick = () => { process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = new Date(Date.UTC(2026, 0, 1) + n++ * 60000).toISOString().replace('.000', ''); };
  tick();
  return { tick, timed: (F) => ({ ...F, g: (...a) => { tick(); return F.g(...a); }, land: () => { tick(); F.land(); } }) };
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test('clAgo: how long ago, in words', () => {
  const { clAgo } = loadBlock();
  const now = Date.parse('2026-12-07T12:00:00Z');
  const ago = (s) => clAgo(now - s * 1000, now);
  assert.equal(ago(0), 'just now');
  assert.equal(ago(4), 'just now');
  assert.equal(ago(5), '5 seconds ago');
  assert.equal(ago(59), '59 seconds ago');
  assert.equal(ago(60), '1 minute ago');
  assert.equal(ago(180), '3 minutes ago');
  assert.equal(ago(3600), '1 hour ago');
  assert.equal(ago(5 * 3600), '5 hours ago');
  assert.equal(ago(24 * 3600), 'yesterday');
  assert.equal(ago(3 * 86400), '3 days ago');
  assert.equal(clAgo(now + 60000, now), 'just now', 'a time a little ahead of the clock is now');
});

test('clRows and clGroups: unreleased on top, a release each, chores only with Show maintenance', () => {
  const { clRows, clGroups } = loadBlock();
  const t = (id, mergedMin, rel, pr, repo = 'home') => ({ id, title: `The ${id}`, merged_at: mergedMin === null ? null : new Date(Date.parse('2026-12-07T12:00:00Z') - mergedMin * 60000).toISOString(), released_in: rel, pr, repo });
  const p = {
    tickets: [t('a-01-x', 3, null, 21), t('a-02-y', 600, 'v0.2.0', 20), t('a-03-z', 3000, 'v0.1.0', 12), t('a-04-w', null, null, null), t('a-05-v', 9000, 'v0.0.1', 5), t('kit-06-u', 30, null, null, 'kit'), { ...t('a-07-else', 5, null, 21), done_elsewhere: { commit: 'a' } }],
    changelog: {
      releases: [{ repo: 'home', tag: 'v0.1.0', at: '2026-12-05T00:00:00Z' }, { repo: 'home', tag: 'v0.2.0', at: '2026-12-07T00:00:00Z' }],
      chores: [
        { id: 'chore-devteam-sync-v0.2.0', kind: 'kit update', pr: 22, repo: 'home', merged_at: '2026-12-07T11:58:00Z', released_in: null },
        { id: 'chore-secret-20261201', kind: 'secret posting', pr: 13, repo: 'home', merged_at: '2026-12-06T00:00:00Z', released_in: 'v0.2.0' },
      ],
      pr_base: { home: 'https://github.com/o/r' },
    },
  };
  // chores off: tickets only, newest first; an unmerged ticket has no row, nor one closed done elsewhere
  const off = clRows(p);
  assert.deepEqual(plain(off.map((r) => [r.kind, r.id, r.pr, r.rel])), [['ticket', 'a-01-x', 21, null], ['ticket', 'kit-06-u', null, null], ['ticket', 'a-02-y', 20, 'v0.2.0'], ['ticket', 'a-03-z', 12, 'v0.1.0'], ['ticket', 'a-05-v', 5, 'v0.0.1']]);
  assert.equal(off.find((r) => r.id === 'kit-06-u').repo, 'kit', 'a row keeps its repo (its PR link is that repo\'s)');
  // chores on: each with its kind, in time order among the tickets
  const on = clRows(p, { maint: true });
  assert.deepEqual(plain(on.map((r) => r.id)), ['chore-devteam-sync-v0.2.0', 'a-01-x', 'kit-06-u', 'a-02-y', 'chore-secret-20261201', 'a-03-z', 'a-05-v']);
  assert.deepEqual(plain(on.filter((r) => r.kind === 'chore').map((r) => [r.id, r.ckind, r.pr])), [['chore-devteam-sync-v0.2.0', 'kit update', 22], ['chore-secret-20261201', 'secret posting', 13]]);
  // a goal's tickets: only those
  assert.deepEqual(plain(clRows(p, { tickets: [p.tickets[0]] }).map((r) => r.id)), ['a-01-x']);

  // Unreleased, then the releases newest first; a release the data doesn't list (older) after them
  const G = clGroups(on, p.changelog.releases);
  assert.deepEqual(plain(G.unreleased.map((r) => r.id)), ['chore-devteam-sync-v0.2.0', 'a-01-x', 'kit-06-u']);
  assert.deepEqual(plain(G.releases.map((g) => [g.tag, g.at === null ? null : new Date(g.at).toISOString(), g.rows.map((r) => r.id)])), [
    ['v0.2.0', '2026-12-07T00:00:00.000Z', ['a-02-y', 'chore-secret-20261201']],
    ['v0.1.0', '2026-12-05T00:00:00.000Z', ['a-03-z']],
    ['v0.0.1', null, ['a-05-v']],
  ]);
  // whether a release's maintenance is in the data: a last release's is; an older one the data sends marked maint:
  // false, or one it doesn't list, is not (its card says so, not "0 maintenance")
  assert.deepEqual(plain(G.releases.map((g) => [g.tag, g.listed])), [['v0.2.0', true], ['v0.1.0', true], ['v0.0.1', false]]);
  const marked = clGroups(on, [...p.changelog.releases, { repo: 'home', tag: 'v0.0.1', at: '2026-11-01T00:00:00Z', maint: false }]);
  assert.deepEqual(plain(marked.releases.map((g) => [g.tag, g.at === null ? null : new Date(g.at).toISOString(), g.listed])), [['v0.2.0', '2026-12-07T00:00:00.000Z', true], ['v0.1.0', '2026-12-05T00:00:00.000Z', true], ['v0.0.1', '2026-11-01T00:00:00.000Z', false]]);
  // chores off: v0.2.0 still has its ticket; a release whose only rows are chores is left out
  const offG = clGroups(clRows({ ...p, tickets: p.tickets.filter((x) => x.id !== 'a-02-y') }), p.changelog.releases);
  assert.deepEqual(plain(offG.releases.map((g) => g.tag)), ['v0.1.0', 'v0.0.1']);
});

test('clGroups: a project with no release shows every merge under Unreleased', () => {
  const { clRows, clGroups } = loadBlock();
  const p = { tickets: [{ id: 'b-01', title: 'B', merged_at: '2026-12-01T00:00:00Z', released_in: null, pr: 3, repo: 'home' }, { id: 'b-02', title: 'B2', merged_at: '2026-12-02T00:00:00Z', released_in: null, pr: null, repo: 'home' }], changelog: { releases: [], chores: [], pr_base: { home: null } } };
  const G = clGroups(clRows(p), p.changelog.releases);
  assert.deepEqual(plain(G.unreleased.map((r) => r.id)), ['b-02', 'b-01']);
  assert.deepEqual(plain(G.releases), []);
  // data from before the changelog (no changelog, no pr): still the merged tickets, no PR
  const old = { tickets: [{ id: 'c-01', title: 'C', merged_at: '2026-12-01T00:00:00Z', released_in: 'v1' }] };
  assert.deepEqual(plain(clGroups(clRows(old, { maint: true }), undefined).releases.map((g) => [g.tag, g.rows[0].pr])), [['v1', null]]);
});

test('clMaintNote: what Show maintenance cannot show', () => {
  const { clMaintNote } = loadBlock();
  const p = (by) => ({ changelog: { chores_by: by } });
  assert.equal(clMaintNote(p({ home: 'rebase' })), '', 'Show maintenance off: no note');
  assert.equal(clMaintNote(p({ home: 'merge', kit: 'squash' }), { maint: true }), '', 'merge commits and squashes are both listed');
  assert.equal(clMaintNote(p({ home: 'rebase' }), { maint: true }), "Maintenance merges can't be listed: this project rebase-merges, so its commits name no PR.");
  assert.equal(clMaintNote(p({ home: 'merge', kit: 'none' }), { maint: true }), "Maintenance merges can't be listed for kit: it lands work without pull requests.");
  assert.equal(clMaintNote(p({ home: 'rebase' }), { maint: true, goal: true }), 'Maintenance is hidden while a goal is picked: a merge with no ticket belongs to no goal.', 'under a goal, the goal note');
  assert.equal(clMaintNote({}, { maint: true }), '', 'data from before chores_by');
  // a repo with no release tag and maintenance merges: they stay in Unreleased for good, and the note says so
  const un = (untagged, chores) => ({ changelog: { chores_by: { home: 'merge', kit: 'merge' }, untagged, chores } });
  assert.equal(clMaintNote(un(['home'], [{ repo: 'home' }]), { maint: true }), 'This project has no release tags on its main branch, so its maintenance merges stay in Unreleased.');
  assert.equal(clMaintNote(un(['kit'], [{ repo: 'kit' }, { repo: 'home' }]), { maint: true }), 'kit has no release tags on its main branch, so its maintenance merges stay in Unreleased.');
  assert.equal(clMaintNote(un(['home'], [{ repo: 'kit' }]), { maint: true }), '', 'no maintenance merge there: nothing to say');
  assert.equal(clMaintNote(un(['home'], [{ repo: 'home' }])), '', 'Show maintenance off: no note');
});

test('dashboard-data: each merged ticket\'s PR and release, and the merges with no ticket, before and after the first tag', { timeout: 300000 }, (t) => {
  const F = gitClock(t).timed(fleetFixture('changelog-data'));
  t.after(() => F.done());
  const { old, ok, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  const OWNER = { DEVTEAM_ROLE: '' };
  ok(old, ['feature', 'add', 'cl-work', '--json', JSON.stringify({ title: 'CL', goals: [], stories: [{ id: 'CL-S1', text: 'it works' }] })], SUP);
  const tk = (id) => ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'cl-work', component: 'cl', kind: 'build', size: 'S', risk: 'normal', serves: ['CL-S1'], depends_on: [], touches: ['src/**'], done_when: ['the cl test passes in CI'] })], SUP);
  // web-app-12-login: a ticket id with a hyphenated prefix, as the schema allows (its squashes, in the squash phase)
  for (const id of ['cl-01-a', 'cl-02-b', 'cl-03-c', 'cl-04-d', 'cl-05-e', 'cl-06-f', 'web-app-12-login']) tk(id);
  F.land();
  // a branch merged as GitHub merges a PR (its own commit, then a merge commit naming the PR)
  const merge = (branch, pr, file) => {
    g(['checkout', '-q', '-b', branch], old);
    write(path.join(old, file), `${branch}\n`);
    g(['add', '-A'], old);
    g(['commit', '-qm', `${branch}: work`], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '-m', `Merge pull request #${pr} from o/${branch}`, branch], old);
  };
  merge('ticket/cl-01-a', 11, 'src/a.js');
  merge('chore-devteam-sync-v0.2.0', 12, 'docs/sync.txt');
  // a ticket merged into another branch, which lands by its own PR: the ticket's line has that PR, and the PR is no
  // chore (one merge shown once)
  g(['checkout', '-q', '-b', 'ticket/cl-04-d'], old);
  write(path.join(old, 'src/d.js'), 'd\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'cl-04-d: work'], old);
  g(['checkout', '-q', '-b', 'integration'], old);
  write(path.join(old, 'src/i.js'), 'i\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'integration: work'], old);
  g(['checkout', '-q', 'main'], old);
  g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #30 from o/integration', 'integration'], old);
  g(['push', '-q', 'origin', 'main'], old);
  // another history's tag fetched into this checkout (the kit's own release tags, as on the box's project
  // checkouts): a v* tag on an unrelated root commit, which holds none of main's commits
  g(['checkout', '-q', '--orphan', 'kit-history'], old);
  g(['rm', '-rq', '--cached', '.'], old);
  g(['commit', '-q', '--allow-empty', '-m', 'the kit\'s own history'], old);
  g(['tag', 'v9.9.9'], old);
  g(['checkout', '-q', '-f', 'main'], old);
  g(['push', '-q', 'origin', 'v9.9.9'], old);
  const data = () => json(ok(old, ['dashboard-data'], OWNER)).progress;

  // no tag yet: everything is unreleased, and there is no release
  let p = data();
  const row = (id) => p.tickets.find((x) => x.id === id);
  assert.deepEqual([row('cl-01-a').pr, row('cl-01-a').released_in, !!row('cl-01-a').merged_at], [11, null, true], 'the merged ticket: its PR from the merge commit, no release');
  assert.deepEqual([row('cl-03-c').pr, row('cl-03-c').merged_at], [null, null], 'an unmerged ticket has no PR');
  assert.deepEqual(p.changelog.releases, []);
  assert.deepEqual([row('cl-04-d').pr, !!row('cl-04-d').merged_at], [30, true], 'a ticket landed by another branch\'s PR: that PR');
  assert.deepEqual(p.changelog.chores.map((c) => [c.id, c.kind, c.pr, c.repo, c.released_in]), [['chore-devteam-sync-v0.2.0', 'kit update', 12, 'home', null]], 'the kit update, unreleased; neither a ticket\'s own merge nor the PR that landed one is a chore');
  assert.ok(!Number.isNaN(Date.parse(p.changelog.chores[0].merged_at)), 'a chore says when it merged');
  assert.deepEqual(p.changelog.pr_base, { home: null }, 'a remote that is no GitHub repo: PR numbers with no link');
  assert.deepEqual(p.changelog.chores_by, { home: 'merge' }, 'a git forge whose merges still name PRs: listed by its merge commits');
  assert.deepEqual(p.changelog.untagged, ['home'], "no release tag of its own yet (another history's v9.9.9 is none): its merges stay unreleased, and the page says why");

  // the first release, then a squash-merged ticket and three more chores after it
  g(['tag', 'v1.0.0'], old);
  write(path.join(old, 'src/b.js'), 'b\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'cl-02-b: the second ticket (#13)'], old);
  merge('chore-secret-20261201120000', 14, 'docs/secret.txt');
  merge('plan/cl-work', 15, 'docs/plan.txt');
  merge('chore-log', 16, 'docs/log.txt');
  g(['push', '-q', 'origin', 'main', 'v1.0.0'], old);
  // a plain-git project on a host other than GitHub: its PRs and tags have no GitHub page, so no link
  g(['config', `url.${F.org}.insteadOf`, 'https://git.example.com/o/cl-project.git'], old);
  g(['remote', 'set-url', 'origin', 'https://git.example.com/o/cl-project.git'], old);
  assert.deepEqual(data().changelog.pr_base, { home: null }, "forge: 'git' on another host: no GitHub-shaped link");
  // a GitHub remote by name, still read from the fixture's own bare repo
  g(['config', '--unset', `url.${F.org}.insteadOf`], old);
  g(['config', `url.${F.org}.insteadOf`, 'https://github.com/o/cl-project.git'], old);
  g(['remote', 'set-url', 'origin', 'https://github.com/o/cl-project.git'], old);
  p = data();
  assert.deepEqual([row('cl-01-a').pr, row('cl-01-a').released_in], [11, 'v1.0.0'], 'the first ticket is in the release');
  assert.deepEqual([row('cl-02-b').pr, row('cl-02-b').released_in, !!row('cl-02-b').merged_at], [13, null, true], 'a squash merge: its PR from "(#13)", not yet released');
  assert.deepEqual(p.changelog.releases.map((r) => [r.repo, r.tag]), [['home', 'v1.0.0']]);
  assert.ok(!Number.isNaN(Date.parse(p.changelog.releases[0].at)), 'a release says when it was tagged');
  assert.deepEqual(p.changelog.chores.map((c) => [c.id, c.kind, c.pr, c.released_in]), [
    ['chore-log', 'chore', 16, null],
    ['plan/cl-work', 'plan', 15, null],
    ['chore-secret-20261201120000', 'secret posting', 14, null],
    ['chore-devteam-sync-v0.2.0', 'kit update', 12, 'v1.0.0'],
  ], 'newest first, each with its kind and release');
  assert.deepEqual(p.changelog.pr_base, { home: 'https://github.com/o/cl-project' }, "home's PRs on GitHub, from its remote");
  assert.deepEqual(p.changelog.untagged, [], 'a release tag: no longer untagged');

  // two tags on one commit are one release, the first by name as a ticket's (git tag --sort=creatordate); a merge
  // and a ticket before a tag off main's line (on a branch merged later) are in it; a release candidate is none
  g(['tag', 'v1.1'], old);
  g(['tag', 'v1.1.0'], old);
  merge('chore-a', 17, 'docs/ca.txt');
  merge('ticket/cl-03-c', 18, 'src/c.js');
  g(['checkout', '-q', '-b', 'release-prep-v1.2'], old);
  write(path.join(old, 'docs/prep.txt'), 'prep\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'prep v1.2'], old);
  g(['tag', 'v1.2.0'], old);
  g(['checkout', '-q', 'main'], old);
  merge('chore-b', 19, 'docs/cb.txt');
  g(['merge', '-q', '--no-ff', '-m', 'Merge pull request #20 from o/release-prep-v1.2', 'release-prep-v1.2'], old);
  g(['tag', 'v1.3.0-rc1'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  // where v1.2.0 joins main is asked of git once (rev-list); a build whose ask fails keeps no answer, so v1.2.0 is
  // no release of it then, and the next build asks again (a failure kept as "0 not held" would put every merge in it)
  const shim = path.join(F.base, 'git-shim');
  fs.mkdirSync(shim, { recursive: true });
  const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  fs.writeFileSync(path.join(shim, 'git'), `#!/bin/sh\ncase " $* " in *" rev-list --first-parent --count "*" ^"*) exit 1 ;; esac\nexec ${realGit} "$@"\n`, { mode: 0o755 });
  p = json(ok(old, ['dashboard-data'], { ...OWNER, PATH: `${shim}:${process.env.PATH}` })).progress;
  assert.deepEqual(p.changelog.releases.map((r) => r.tag), ['v1.1', 'v1.0.0'], 'its join unknown this build: v1.2.0 is no release yet');
  assert.equal(p.changelog.chores.find((c) => c.id === 'chore-b').released_in, null, 'and holds no merge');
  // where each tag off the line joins it is asked only of those that hold a commit of main (one git tag --contains
  // for them all): v1.2.0 is asked, the other history's v9.9.9 is not
  const asked = path.join(F.base, 'rev-lists');
  fs.writeFileSync(path.join(shim, 'git-log'), `#!/bin/sh\ncase " $* " in *" rev-list --first-parent --count "*) echo "$*" >> ${asked} ;; esac\nexec ${realGit} "$@"\n`, { mode: 0o755 });
  const logShim = path.join(F.base, 'git-shim-log');
  fs.mkdirSync(logShim, { recursive: true });
  fs.renameSync(path.join(shim, 'git-log'), path.join(logShim, 'git'));
  p = json(ok(old, ['dashboard-data'], { ...OWNER, PATH: `${logShim}:${process.env.PATH}` })).progress;
  const joinsAsked = cliRead(fs.readFileSync, fs, asked, 'utf8').split('\n').filter(Boolean);
  // the one git tag --contains failing: no prefilter, so every tag off the line is asked where it joins (tagJoin),
  // and the changelog is the same; a failed prefilter is never read as "no tag joins"
  const failContains = path.join(F.base, 'git-shim-contains');
  fs.mkdirSync(failContains, { recursive: true });
  fs.writeFileSync(path.join(failContains, 'git'), `#!/bin/sh\ncase " $* " in *" tag --list "*" --contains "*) exit 1 ;; esac\nexec ${realGit} "$@"\n`, { mode: 0o755 });
  const noPrefilter = json(ok(old, ['dashboard-data'], { ...OWNER, PATH: `${failContains}:${process.env.PATH}` })).progress;
  assert.deepEqual(noPrefilter.changelog.releases.map((r) => r.tag), ['v1.2.0', 'v1.1', 'v1.0.0'], 'the prefilter failing: v1.2.0 still a release');
  assert.deepEqual(noPrefilter.changelog, p.changelog, 'the prefilter failing: the same changelog');
  const v999 = g(['rev-parse', 'v9.9.9^{commit}'], old), v120 = g(['rev-parse', 'v1.2.0^{commit}'], old);
  assert.ok(joinsAsked.some((l) => l.endsWith(`^${v120}`)), 'the off-line v1.2.0: where it joins asked');
  assert.deepEqual(joinsAsked.filter((l) => l.endsWith(`^${v999}`)), [], "another history's tag: never asked where it joins");
  assert.deepEqual(p.changelog.releases.map((r) => r.tag), ['v1.2.0', 'v1.1', 'v1.0.0'], "newest first; v1.1.0 (on v1.1's commit), v1.3.0-rc1 and v9.9.9 are no release");
  const rel = (id) => p.changelog.chores.find((c) => c.id === id)?.released_in;
  assert.deepEqual([row('cl-02-b').released_in, rel('chore-log'), rel('plan/cl-work')], ['v1.1', 'v1.1', 'v1.1'], 'the ticket and the merges under two tags: one release, the same for both');
  assert.deepEqual([row('cl-03-c').released_in, rel('chore-a')], ['v1.2.0', 'v1.2.0'], 'before the off-line tag joins main: in it, for the ticket and the merge alike');
  assert.deepEqual([rel('chore-b'), rel('release-prep-v1.2')], [null, null], 'after where it joins: unreleased (the candidate is no release)');
  assert.equal(p.changelog.chores.find((c) => c.id === 'release-prep-v1.2').kind, 'release prep');

  // every unreleased merge is sent, however many (no cap that drops some unsaid)
  for (let i = 1; i <= 205; i++) g(['commit', '-q', '--allow-empty', '-m', `Merge pull request #${1000 + i} from o/operator/bulk-${i}`], old);
  g(['push', '-q', 'origin', 'main'], old);
  p = data();
  const un = p.changelog.chores.filter((c) => !c.released_in);
  assert.equal(un.length, 207, 'the 205 new merges and the two before them, all unreleased');
  assert.deepEqual([un[0].id, un[0].kind, un[0].pr, un.at(-1).id], ['operator/bulk-205', 'operator change', 1205, 'chore-b']);

  // a tag on a hotfix branch that never merges back: a release of the main commits it holds, for a ticket
  // (git tag --contains) and a merge alike, and in the release list; main's later merges are not in it
  merge('ticket/cl-06-f', 21, 'src/f.js');
  g(['checkout', '-q', '-b', 'hotfix-1.2.1'], old);
  write(path.join(old, 'docs/hotfix.txt'), 'hotfix\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'hotfix 1.2.1'], old);
  g(['tag', 'v1.2.1'], old);
  g(['checkout', '-q', 'main'], old);
  merge('chore-after-hotfix', 22, 'docs/ah.txt');
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.equal(p.changelog.releases[0].tag, 'v1.2.1', 'the off-line tag is in the release list');
  assert.deepEqual([row('cl-06-f').released_in, rel('chore-b'), rel('operator/bulk-205'), rel('chore-after-hotfix')], ['v1.2.1', 'v1.2.1', 'v1.2.1', null], 'the ticket and the merges it holds: in it; one merged after it branched: not');

  // a merge project on GitHub squashes too: a maintenance PR merged by squash lands as one "<title> (#N)", listed with
  // a kind from its title (a conventional commit's type, a kit sync's title); a ticket's squash is still not
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "github"'));
  g(['add', '-A'], old);
  g(['commit', '-qm', 'forge: github'], old);
  const mergeSquashes = [['Adopt devteam v0.120.0', 'kit update', 40], ['fix(smoke): the smoke check waits for the port', 'fix', 41], ['docs: the readme', 'docs', 42], ['chore: tidy the scripts', 'chore', 43], ['ci: cache node', 'ci', 44], ['build: vite 6', 'build', 45], ['deps: bump left-pad to 1.2.0', 'dependency update', 46], ['refactor: the footer', 'other', 47]];
  for (const [title, , pr] of mergeSquashes) g(['commit', '-q', '--allow-empty', '-m', `${title} (#${pr})`], old);
  g(['commit', '-q', '--allow-empty', '-m', 'cl-06-f: its follow-up, squashed (#48)'], old);
  g(['push', '-q', 'origin', 'main'], old);
  p = data();
  assert.equal(p.changelog.chores_by.home, 'merge');
  assert.deepEqual(p.changelog.chores.filter((c) => c.squash).map((c) => [c.id, c.kind, c.pr]), mergeSquashes.map((x) => x).reverse(), "a merge project's squashes with no ticket, newest first, each with its kind; cl-06-f's own (#48) is not one");
  assert.ok(p.changelog.chores.filter((c) => c.squash).every((c) => c.released_in === null && !Number.isNaN(Date.parse(c.merged_at))), 'unreleased, each with when it merged');

  // a squash project: a squash that lands no ticket is a chore, titled; a ticket's own squash is not
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "github"', '"forge": "github", "merge_method": "squash"'));
  g(['add', '-A'], old);
  g(['commit', '-qm', 'chore(deps): bump left-pad from 1.0.0 to 1.1.0 (#50)'], old);
  write(path.join(old, 'docs/fix.txt'), 'fix\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'Fix the footer (#51)'], old);
  write(path.join(old, 'docs/kt.txt'), 'kt\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'kit-77-other: a ticket of another project (#52)'], old);
  // a ticket id with a hyphenated prefix, as the schema allows: a ticket's squash, no chore
  write(path.join(old, 'docs/wa.txt'), 'wa\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'web-app-12-login: a ticket of a hyphenated project (#53)'], old);
  // and its follow-up, a second squash titled with its id: one PR is the ticket's, the other still the ticket's work
  write(path.join(old, 'docs/wa.txt'), 'wa2\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'web-app-12-login: its follow-up (#54)'], old);
  // the kit's own chores, squashed: their slugs have a ticket id's shape, but no ticket has that id; each is a chore,
  // its kind from its slug, or a kit sync's from its title
  // (and the titles a project's own hands give them: "Sync kit vX -> vY", "secrets: add …", "retro …")
  for (const [subject, file] of [['chore-secret-20261201-064734464: post secrets for q-20261201-064734464-supervisor (#55)', 'docs/sec.txt'], ['chore-retro-2026-11-22: the retro of 2026-11-22 (#56)', 'docs/retro.txt'], ['Kit sync: devteam v0.115.0 (#57)', 'docs/ks.txt'], ['plan-cl-work: plan the cl work (#58)', 'docs/pl.txt'], ['Sync kit v0.115.0 -> v0.116.0 (#59)', 'docs/sk.txt'], ['secrets: add the stripe key (#61)', 'docs/sk2.txt'], ['retro 2026-12-02 (#62)', 'docs/rt.txt'], ['chore-devteam-sync-v0.98.0: Adopt devteam v0.98.0 (#63)', 'docs/ds.txt']]) {
    write(path.join(old, file), `${subject}\n`);
    g(['add', '-A'], old);
    g(['commit', '-qm', subject], old);
  }
  // a ticket landed by a merge titled as a squash ("… (#60)"): its PR is the ticket's, so it is no chore
  g(['checkout', '-q', '-b', 'ticket/cl-05-e'], old);
  write(path.join(old, 'src/e.js'), 'e\n');
  g(['add', '-A'], old);
  g(['commit', '-qm', 'cl-05-e: work'], old);
  g(['checkout', '-q', 'main'], old);
  g(['merge', '-q', '--no-ff', '-m', 'Land the login work (#60)', 'ticket/cl-05-e'], old);
  g(['push', '-q', 'origin', 'main'], old);
  p = data();
  assert.equal(p.changelog.chores_by.home, 'squash');
  assert.equal(row('cl-05-e').pr, 60, "the ticket's PR, from its landing's title");
  assert.ok([53, 54].includes(row('web-app-12-login').pr), "the hyphenated ticket's PR, from one of its squashes");
  assert.deepEqual(p.changelog.chores.filter((c) => c.squash).map((c) => [c.id, c.kind, c.pr, c.released_in]), [
    ['chore-devteam-sync-v0.98.0: Adopt devteam v0.98.0', 'kit update', 63, null],
    ['retro 2026-12-02', 'retro', 62, null],
    ['secrets: add the stripe key', 'secret posting', 61, null],
    ['Sync kit v0.115.0 -> v0.116.0', 'kit update', 59, null],
    ['plan-cl-work: plan the cl work', 'plan', 58, null],
    ['Kit sync: devteam v0.115.0', 'kit update', 57, null],
    ['chore-retro-2026-11-22: the retro of 2026-11-22', 'retro', 56, null],
    ['chore-secret-20261201-064734464: post secrets for q-20261201-064734464-supervisor', 'secret posting', 55, null],
    ['kit-77-other: a ticket of another project', 'other', 52, null],
    ['Fix the footer', 'other', 51, null],
    ['chore(deps): bump left-pad from 1.0.0 to 1.1.0', 'dependency update', 50, null],
    ...mergeSquashes.map(([title, kind, pr]) => [title, kind, pr, null]).reverse(),
  ], "the squashes with no ticket of this project, newest first (one titled with another project's ticket id is one); cl-02-b's (#13), cl-05-e's (#60) and web-app-12-login's two (#53, #54) are not");
  assert.equal(p.changelog.chores.filter((c) => !c.squash).length, 213, 'the merge commits are still listed');

  // more than 20 releases: the newest 20 are sent, and so are only the merges in them (and every unreleased one)
  for (let i = 1; i <= 20; i++) {
    merge(`chore-r-${i}`, 700 + i, `docs/r${i}.txt`);
    g(['tag', `v2.${String(i).padStart(2, '0')}`], old);
  }
  merge('chore-last', 799, 'docs/last.txt');
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  const tags = p.changelog.releases.filter((r) => r.maint !== false).map((r) => r.tag);
  assert.equal(tags.length, 20, 'twenty releases');
  // an older release a ticket is in: sent too, with when it was tagged, marked as having its maintenance left out; no
  // other older release is (v1.2.1 holds no ticket now: cl-06-f's follow-up squash landed it in v2.01)
  const older = p.changelog.releases.filter((r) => r.maint === false);
  assert.deepEqual(older.map((r) => r.tag), ['v1.2.0', 'v1.1', 'v1.0.0'], 'the older releases the tickets are in, newest first');
  assert.equal(row('cl-06-f').released_in, 'v2.01');
  assert.ok(older.every((r) => !Number.isNaN(Date.parse(r.at))), 'each with when it was tagged');
  assert.deepEqual(p.changelog.releases.slice(20).map((r) => r.tag), older.map((r) => r.tag), 'after the twenty');
  assert.deepEqual([tags[0], tags.at(-1)], ['v2.20', 'v2.01']);
  const kept = new Set(tags);
  assert.deepEqual(p.changelog.chores.filter((c) => c.released_in && !kept.has(c.released_in)).map((c) => c.id), [], 'no merge of a release older than the twenty');
  assert.deepEqual([rel('chore-log'), rel('operator/bulk-1'), rel('chore-r-1'), rel('Fix the footer'), rel('chore-last')], [undefined, undefined, 'v2.01', 'v2.01', null], "an old release's merges are not sent; the kept ones' and the unreleased are");
  assert.equal(row('cl-01-a').released_in, 'v1.0.0', "a ticket keeps its release, however old");

  // a component with its own release tags (release.tag): the repo's releases are that pattern's, not v*
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"components": {}', '"components": { "cl": { "release": { "tag": "cl/v*" } } }'));
  g(['add', '-A'], old);
  g(['commit', '-qm', 'cl releases as cl/v*'], old);
  merge('chore-cl', 800, 'docs/cl.txt');
  g(['tag', 'cl/v3.0.0'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.deepEqual(p.changelog.releases.map((r) => r.tag), ['cl/v3.0.0'], "the component's pattern: its one tag; the v* tags are another pattern's");
  assert.deepEqual([rel('chore-cl'), rel('chore-last')], ['cl/v3.0.0', 'cl/v3.0.0']);

  // a tag off the line, then main fast-forwards onto its branch: where it joins moves up, so what was kept for the
  // old main is asked again, and the squash main took from its branch is in it
  merge('chore-pre-ff', 801, 'docs/preff.txt');
  g(['checkout', '-q', '-b', 'ff-branch'], old);
  g(['commit', '-q', '--allow-empty', '-m', 'chore: work main takes later (#802)'], old);
  g(['commit', '-q', '--allow-empty', '-m', 'the release tip'], old);
  g(['tag', 'cl/v3.1.0'], old);
  g(['checkout', '-q', 'main'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.deepEqual([p.changelog.releases[0].tag, rel('chore-pre-ff'), rel('chore: work main takes later')], ['cl/v3.1.0', 'cl/v3.1.0', undefined], 'the off-line tag joins at main\'s head');
  g(['merge', '-q', '--ff-only', 'ff-branch~1'], old);
  g(['push', '-q', 'origin', 'main'], old);
  p = data();
  assert.deepEqual([rel('chore-pre-ff'), rel('chore: work main takes later')], ['cl/v3.1.0', 'cl/v3.1.0'], 'main fast-forwarded onto the tag\'s branch: the commit it took is in the tag');

  // two components in one repo, each with its own pattern: the repo's releases are both patterns' tags
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"cl": { "release": { "tag": "cl/v*" } }', '"cl": { "release": { "tag": "cl/v*" } }, "web": { "release": { "tag": "web/v*" } }'));
  g(['add', '-A'], old);
  g(['commit', '-qm', 'web releases as web/v*'], old);
  ok(old, ['ticket', 'add', 'web-01-a', '--json', JSON.stringify({ title: 'Ticket web-01-a', feature: 'cl-work', component: 'web', kind: 'build', size: 'S', risk: 'normal', serves: ['CL-S1'], depends_on: [], touches: ['web/**'], done_when: ['the web test passes in CI'] })], SUP);
  F.land();
  merge('chore-web', 803, 'docs/web.txt');
  g(['tag', 'web/v4.0.0'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.deepEqual(p.changelog.releases.map((r) => r.tag), ['web/v4.0.0', 'cl/v3.1.0', 'cl/v3.0.0'], "both components' patterns: web/v* and cl/v*");
  assert.equal(rel('chore-web'), 'web/v4.0.0');

  // both components tagged at one commit: web's release is sent though cl's is the commit's first, since a ticket
  // names it; each merge is still listed once, in the first
  merge('ticket/web-01-a', 804, 'web/a.js');
  merge('chore-pair', 805, 'docs/pair.txt');
  g(['tag', 'cl/v5.0.0'], old);
  g(['tag', 'web/v5.0.0'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.equal(row('web-01-a').released_in, 'web/v5.0.0');
  assert.deepEqual(p.changelog.releases.map((r) => [r.tag, r.maint]), [['web/v5.0.0', undefined], ['cl/v5.0.0', undefined], ['web/v4.0.0', undefined], ['cl/v3.1.0', undefined], ['cl/v3.0.0', undefined]], "both components' tags on one commit, each once");
  assert.ok(!Number.isNaN(Date.parse(p.changelog.releases[0].at)), "web's says when it was tagged");
  assert.deepEqual(p.changelog.chores.filter((c) => c.pr === 805 || c.pr === 804).map((c) => [c.id, c.released_in]), [['chore-pair', 'cl/v5.0.0']], "the maintenance merge once, in the commit's first tag; the ticket's merge is none");

  // an older commit tagged later than a newer one (a backfilled tag): its merge stays in the tag made first
  merge('chore-older', 806, 'docs/older.txt');
  merge('chore-newer', 807, 'docs/newer.txt');
  g(['tag', 'web/v5.2.0'], old);
  g(['tag', '-a', '-m', 'backfilled', 'web/v5.1.0', 'HEAD~1'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.equal(p.changelog.releases[0].tag, 'web/v5.1.0', 'the backfilled tag, made last');
  assert.deepEqual([rel('chore-newer'), rel('chore-older')], ['web/v5.2.0', 'web/v5.2.0'], 'both in the tag made first, though a later one is on the older commit');

  // a branch with a tag's own name, the tag off main's line: the release keeps the tag's plain name (not "tags/…")
  merge('chore-same-name', 808, 'docs/same.txt');
  g(['checkout', '-q', '-b', 'cl/v6.0.0'], old);
  g(['commit', '-q', '--allow-empty', '-m', 'the 6.0.0 tip'], old);
  g(['tag', 'cl/v6.0.0'], old);
  g(['checkout', '-q', 'main'], old);
  g(['push', '-q', 'origin', 'main', '--tags'], old);
  p = data();
  assert.deepEqual(p.changelog.releases.map((r) => r.tag).filter((x) => /6\.0\.0/.test(x)), ['cl/v6.0.0']);
  assert.equal(rel('chore-same-name'), 'cl/v6.0.0');
});

// Which tags are releases: only a release candidate (-rc) is none. A project may ship by beta or test tags alone
// (mothership's console and companion), so those are releases, for a ticket and for the changelog alike.
test('dashboard-data: an -rc tag is no release, a -beta.N or -test.N one is, for a ticket and a maintenance merge alike', { timeout: 300000 }, (t) => {
  const F = gitClock(t).timed(fleetFixture('changelog-rc'));
  t.after(() => F.done());
  const { old, ok, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  ok(old, ['feature', 'add', 'cl-work', '--json', JSON.stringify({ title: 'CL', goals: [], stories: [{ id: 'CL-S1', text: 'it works' }] })], SUP);
  for (const id of ['cl-01-a', 'cl-02-b']) ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'cl-work', component: 'cl', kind: 'build', size: 'S', risk: 'normal', serves: ['CL-S1'], depends_on: [], touches: ['src/**'], done_when: ['the cl test passes in CI'] })], SUP);
  F.land();
  const merge = (branch, pr, file) => {
    g(['checkout', '-q', '-b', branch], old);
    write(path.join(old, file), `${branch}\n`);
    g(['add', '-A'], old);
    g(['commit', '-qm', `${branch}: work`], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '-m', `Merge pull request #${pr} from o/${branch}`, branch], old);
  };
  // after tagging main's head: the ticket's stage and release, the maintenance merge's release, and the release list
  const tagged = (tag, id, chore) => {
    g(['tag', tag], old);
    g(['push', '-q', 'origin', 'main', '--tags'], old);
    const p = json(ok(old, ['dashboard-data'], { DEVTEAM_ROLE: '' })).progress;
    const x = p.tickets.find((r) => r.id === id);
    return [x.stage, x.released_in, p.changelog.chores.find((c) => c.id === chore).released_in, p.changelog.releases.map((r) => r.tag)];
  };
  merge('ticket/cl-01-a', 11, 'src/a.js');
  merge('chore-a', 12, 'docs/a.txt');
  assert.deepEqual(tagged('v1.0.0-rc.1', 'cl-01-a', 'chore-a'), ['merged', null, null, []], 'only a candidate holds them: unreleased');
  assert.deepEqual(tagged('v1.0.0-beta.1', 'cl-01-a', 'chore-a'), ['released', 'v1.0.0-beta.1', 'v1.0.0-beta.1', ['v1.0.0-beta.1']], 'a beta is a release');
  merge('ticket/cl-02-b', 13, 'src/b.js');
  merge('chore-b', 14, 'docs/b.txt');
  assert.deepEqual(tagged('v1.1.0-rc1', 'cl-02-b', 'chore-b'), ['merged', null, null, ['v1.0.0-beta.1']], 'a candidate after a release: still unreleased');
  assert.deepEqual(tagged('v1.1.0-test.1', 'cl-02-b', 'chore-b'), ['released', 'v1.1.0-test.1', 'v1.1.0-test.1', ['v1.1.0-test.1', 'v1.0.0-beta.1']], 'a test build is a release');
});

// A repo link's changelog: a ticket merged in console has its PR from console's own log (home's never holds that
// merge), and a maintenance merge there says when it was committed, to the second, as git has it (not its author
// date, nor its seconds read as ms).
test("dashboard-data: a repo link's ticket PR from its own log, and a chore's merge time as git committed it", { timeout: 300000 }, (t) => {
  const clock = gitClock(t);
  const F = clock.timed(multiFixture('changelog-link'));
  const { old, g, okIn, ticket } = F;
  try {
    ticket('console-01-a');
    const co = F.console;
    const mergeAt = (branch, pr, file, when) => {
      g(['checkout', '-q', '-b', branch], co);
      write(path.join(co, file), `${branch}\n`);
      g(['add', '-A'], co);
      g(['commit', '-qm', `${branch}: work`], co);
      g(['checkout', '-q', 'trunk'], co);
      clock.tick();
      execFileSync('git', ['merge', '-q', '--no-ff', '-m', `Merge pull request #${pr} from o/${branch}`, branch], { cwd: co, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: '2025-06-01T00:00:00Z', ...(when ? { GIT_COMMITTER_DATE: when } : {}) } });
    };
    mergeAt('ticket/console-01-a', 77, 'src/a.js');
    mergeAt('chore-console-tidy', 78, 'docs/tidy.txt', '2026-01-02T03:04:05Z');
    g(['push', '-q', 'origin', 'trunk'], co);
    const p = json(okIn(old, ['dashboard-data'], { DEVTEAM_ROLE: '' })).progress;
    const t = p.tickets.find((x) => x.id === 'console-01-a');
    assert.deepEqual([t.repo, t.pr, !!t.merged_at], ['console', 77, true], "the console ticket's PR, read from console's log");
    assert.deepEqual(p.changelog.chores.filter((c) => c.repo === 'console').map((c) => [c.id, c.kind, c.pr, c.merged_at, c.released_in]), [
      ['chore-console-tidy', 'chore', 78, '2026-01-02T03:04:05.000Z', null],
    ], "console's maintenance merge, dated when it was committed");
  } finally { F.done(); }
});
