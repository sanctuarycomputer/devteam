// Releases tagged on commits of the same second (an automated release makes two at once): dashboard-data lists them in
// version order and puts each ticket and maintenance merge in its own. What a tie never touched stays: tags made at
// different times go by when they were made, whatever their numbers, and two tags on one commit by name; another
// component's tag on a commit moves none of the first one's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, write } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('dashboard-data: releases tagged in one second, each in its place and holding its own merges', { timeout: 300000 }, async (t) => {
  // every git call the fixture makes has one date, until the test moves it
  const had = { GIT_AUTHOR_DATE: process.env.GIT_AUTHOR_DATE, GIT_COMMITTER_DATE: process.env.GIT_COMMITTER_DATE };
  t.after(() => { for (const [k, v] of Object.entries(had)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  const now = (min) => { process.env.GIT_AUTHOR_DATE = process.env.GIT_COMMITTER_DATE = new Date(Date.UTC(2026, 0, 1, 0, min)).toISOString().replace('.000', ''); };
  now(0);
  const F = fleetFixture('same-second');
  t.after(() => F.done());
  const { old, ok, g } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  ok(old, ['feature', 'add', 'ss-work', '--json', JSON.stringify({ title: 'SS', goals: [], stories: [{ id: 'SS-S1', text: 'it works' }] })], SUP);
  const ids = ['ss-01-a', 'ss-02-b', 'ss-03-c', 'ss-04-d', 'ss-05-e', 'ss-06-f', 'ss-07-g'];
  for (const id of ids) ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'ss-work', component: 'ss', kind: 'build', size: 'S', risk: 'normal', serves: ['SS-S1'], depends_on: [], touches: ['src/**'], done_when: ['the ss test passes in CI'] })], SUP);
  F.land();
  let pr = 10;
  const merge = (branch) => {
    g(['checkout', '-q', '-b', branch], old);
    write(path.join(old, 'src', `${branch.replace(/\W/g, '-')}.js`), `${branch}\n`);
    g(['add', '-A'], old);
    g(['commit', '-qm', `${branch}: work`], old);
    g(['checkout', '-q', 'main'], old);
    g(['merge', '-q', '--no-ff', '-m', `Merge pull request #${++pr} from o/${branch}`, branch], old);
  };
  // dashboard-data from an empty git-facts cache, every git call it makes logged
  const shim = path.join(F.base, 'git-shim'), calls = path.join(F.base, 'git-calls');
  const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
  write(path.join(shim, 'git'), `#!/bin/sh\necho "$*" >> '${calls}'\nexec '${realGit}' "$@"\n`);
  fs.chmodSync(path.join(shim, 'git'), 0o755);
  const data = () => {
    g(['push', '-q', 'origin', 'main', '--tags'], old);
    fs.rmSync(path.join(old, 'docs/devteam/run/cache/git-facts.json'), { force: true });
    fs.rmSync(calls, { force: true });
    const p = json(ok(old, ['dashboard-data'], { DEVTEAM_ROLE: '', PATH: `${shim}${path.delimiter}${process.env.PATH}` })).progress;
    return { tags: p.changelog.releases.map((r) => r.tag), at: p.changelog.releases.map((r) => r.at), rel: (id) => [...p.tickets, ...p.changelog.chores].find((x) => x.id === id).released_in, calls: cliRead(fs.readFileSync, fs, calls, 'utf8').split('\n').filter(Boolean) };
  };

  now(10);
  merge('ticket/ss-01-a'); merge('chore-a'); g(['tag', 'v1.9.0'], old);
  merge('ticket/ss-02-b'); merge('chore-b'); g(['tag', 'v1.10.0'], old);
  const two = data();
  await t.test('the higher version is the newer release', () => assert.deepEqual(two.tags, ['v1.10.0', 'v1.9.0']));
  await t.test('each ticket is in its own release', () => assert.deepEqual([two.rel('ss-01-a'), two.rel('ss-02-b')], ['v1.9.0', 'v1.10.0']));
  await t.test('each maintenance merge too', () => assert.deepEqual([two.rel('chore-a'), two.rel('chore-b')], ['v1.9.0', 'v1.10.0']));
  await t.test('both say the second they were tagged', () => assert.deepEqual(two.at, ['2026-01-01T00:10:00.000Z', '2026-01-01T00:10:00.000Z']));

  merge('ticket/ss-03-c'); g(['tag', 'v2.0.0-beta.1'], old);
  merge('ticket/ss-04-d'); g(['tag', 'v2.0.0'], old);
  const four = data();
  await t.test('a prerelease comes before its release', () => assert.deepEqual([four.tags, four.rel('ss-03-c'), four.rel('ss-04-d')], [['v2.0.0', 'v2.0.0-beta.1', 'v1.10.0', 'v1.9.0'], 'v2.0.0-beta.1', 'v2.0.0']));
  await t.test('no git call per release, and one tag --contains per merged ticket', () => {
    const asks = (d, re) => d.calls.filter((l) => re.test(l)).length;
    assert.deepEqual([asks(two, /\bfor-each-ref .*creatordate/), asks(four, /\bfor-each-ref .*creatordate/)], [1, 1], 'the releases listed in one call');
    assert.deepEqual([asks(two, /\btag --contains /), asks(four, /\btag --contains /)], [2, 4], 'one per merged ticket');
    assert.deepEqual([asks(two, /^(merge-base|rev-list) /), asks(four, /^(merge-base|rev-list) /)], [asks(two, /^(merge-base|rev-list) /), asks(two, /^(merge-base|rev-list) /)], 'no ancestry asked for the two more releases');
  });

  now(20);
  merge('ticket/ss-05-e'); g(['tag', 'v3.9.0'], old); g(['tag', '-a', '-m', 'annotated', 'v3.10.0'], old);
  const pair = data();
  await t.test('two tags on one commit, one of them annotated: still the first by name', () => assert.deepEqual([pair.tags[0], pair.tags.includes('v3.9.0'), pair.rel('ss-05-e')], ['v3.10.0', false, 'v3.10.0']));

  now(30);
  merge('ticket/ss-06-f');
  const older = g(['rev-parse', 'HEAD'], old);
  now(31);
  merge('ticket/ss-07-g'); g(['tag', 'v5.0.0'], old);
  now(40);
  g(['tag', '-a', '-m', 'backfilled', 'v4.0.0', older], old);
  const back = data();
  await t.test('a lower version made later on an older commit: still the newer release, its merges in the tag made first', () => assert.deepEqual([back.tags.slice(0, 2), back.rel('ss-06-f'), back.rel('ss-07-g')], [['v4.0.0', 'v5.0.0'], 'v5.0.0', 'v5.0.0']));

  const sf = path.join(old, 'docs/devteam/project/settings.md'), was = cliRead(fs.readFileSync, fs, sf, 'utf8');
  assert.ok(was.includes('"components": {}'), 'the fixture has no components yet');
  fs.writeFileSync(sf, was.replace('"components": {}', '"components": { "k9s": { "release": { "tag": "k9s/v*" } }, "k10s": { "release": { "tag": "k10s/v*" } } }'));
  for (const [id, component] of [['kt-01-a', 'k10s'], ['kt-02-b', 'k10s'], ['kn-01-a', 'k9s']]) ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: `Ticket ${id}`, feature: 'ss-work', component, kind: 'build', size: 'S', risk: 'normal', serves: ['SS-S1'], depends_on: [], touches: ['src/**'], done_when: ['the ss test passes in CI'] })], SUP);
  g(['add', '-A'], old);
  g(['commit', '-qm', 'two components, each with its tags'], old);
  F.land();
  now(50);
  // names that agree up to a digit, and that name and version order put differently: k10s is first by name
  merge('ticket/kt-01-a'); g(['tag', 'k10s/v1.1.0'], old);
  merge('ticket/kt-02-b'); merge('ticket/kn-01-a'); merge('chore-k'); g(['tag', 'k10s/v1.2.0'], old); g(['tag', 'k9s/v1.0.0'], old);
  const comps = data();
  await t.test("another component's tag on a commit: each component's releases still in order, the components by name", () => assert.deepEqual([comps.tags.slice(0, 3), comps.rel('kt-01-a'), comps.rel('kt-02-b'), comps.rel('kn-01-a'), comps.rel('chore-k')], [['k9s/v1.0.0', 'k10s/v1.2.0', 'k10s/v1.1.0'], 'k10s/v1.1.0', 'k10s/v1.2.0', 'k9s/v1.0.0', 'k10s/v1.2.0']));
});
