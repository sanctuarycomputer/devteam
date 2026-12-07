// Progress's Changelog tab: its data. The page's progress-changelog block (clAgo, clRows, clGroups) run alone in
// vm: Unreleased and each release's rows, chores only with Show maintenance, a project with no release; then
// dashboard-data on a real git project: each merged ticket's PR (a merge's "Merge pull request #N" or a squash's
// "(#N)"), its release, the merges with no ticket and their kinds, before and after the first tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, write } from './lib/kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const INDEX = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'dashboard', 'index.html'), 'utf8');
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
    tickets: [t('a-01-x', 3, null, 21), t('a-02-y', 600, 'v0.2.0', 20), t('a-03-z', 3000, 'v0.1.0', 12), t('a-04-w', null, null, null), t('a-05-v', 9000, 'v0.0.1', 5), t('kit-06-u', 30, null, null, 'kit')],
    changelog: {
      releases: [{ repo: 'home', tag: 'v0.1.0', at: '2026-12-05T00:00:00Z' }, { repo: 'home', tag: 'v0.2.0', at: '2026-12-07T00:00:00Z' }],
      chores: [
        { id: 'chore-devteam-sync-v0.2.0', kind: 'kit update', pr: 22, repo: 'home', merged_at: '2026-12-07T11:58:00Z', released_in: null },
        { id: 'chore-secret-20261201', kind: 'secret posting', pr: 13, repo: 'home', merged_at: '2026-12-06T00:00:00Z', released_in: 'v0.2.0' },
      ],
      pr_base: { home: 'https://github.com/o/r' },
    },
  };
  // chores off: tickets only, newest first; an unmerged ticket has no row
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
  assert.equal(clMaintNote(un(['home'], [{ repo: 'home' }]), { maint: true }), 'This project has no release tags, so its maintenance merges stay in Unreleased.');
  assert.equal(clMaintNote(un(['kit'], [{ repo: 'kit' }, { repo: 'home' }]), { maint: true }), 'kit has no release tags, so its maintenance merges stay in Unreleased.');
  assert.equal(clMaintNote(un(['home'], [{ repo: 'kit' }]), { maint: true }), '', 'no maintenance merge there: nothing to say');
  assert.equal(clMaintNote(un(['home'], [{ repo: 'home' }])), '', 'Show maintenance off: no note');
});

test('dashboard-data: each merged ticket\'s PR and release, and the merges with no ticket, before and after the first tag', { timeout: 300000 }, (t) => {
  const F = fleetFixture('changelog-data');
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
  assert.deepEqual(p.changelog.untagged, ['home'], 'no release tag yet: its merges stay unreleased, and the page says why');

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
  p = data();
  assert.deepEqual(p.changelog.releases.map((r) => r.tag), ['v1.2.0', 'v1.1', 'v1.0.0'], "newest first; v1.1.0 (on v1.1's commit) and v1.3.0-rc1 are no release");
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

  // a squash project: a squash that lands no ticket is a chore, titled; a ticket's own squash is not
  const sf = path.join(old, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"forge": "git"', '"forge": "github", "merge_method": "squash"'));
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
  for (const [subject, file] of [['chore-secret-20261201-064734464: post secrets for q-20261201-064734464-supervisor (#55)', 'docs/sec.txt'], ['chore-retro-2026-11-22: the retro of 2026-11-22 (#56)', 'docs/retro.txt'], ['Kit sync: devteam v0.115.0 (#57)', 'docs/ks.txt'], ['plan-cl-work: plan the cl work (#58)', 'docs/pl.txt']]) {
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
    ['plan-cl-work: plan the cl work', 'plan', 58, null],
    ['Kit sync: devteam v0.115.0', 'kit update', 57, null],
    ['chore-retro-2026-11-22: the retro of 2026-11-22', 'chore', 56, null],
    ['chore-secret-20261201-064734464: post secrets for q-20261201-064734464-supervisor', 'secret posting', 55, null],
    ['kit-77-other: a ticket of another project', 'other', 52, null],
    ['Fix the footer', 'other', 51, null],
    ['chore(deps): bump left-pad from 1.0.0 to 1.1.0', 'dependency update', 50, null],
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
  const tags = p.changelog.releases.map((r) => r.tag);
  assert.equal(tags.length, 20, 'twenty releases');
  assert.deepEqual([tags[0], tags.at(-1)], ['v2.20', 'v2.01']);
  const kept = new Set(tags);
  assert.deepEqual(p.changelog.chores.filter((c) => c.released_in && !kept.has(c.released_in)).map((c) => c.id), [], 'no merge of a release older than the twenty');
  assert.deepEqual([rel('chore-log'), rel('operator/bulk-1'), rel('chore-r-1'), rel('Fix the footer'), rel('chore-last')], [undefined, undefined, 'v2.01', 'v2.01', null], "an old release's merges are not sent; the kept ones' and the unreleased are");
  assert.equal(row('cl-01-a').released_in, 'v1.0.0', "a ticket keeps its release, however old");
});
