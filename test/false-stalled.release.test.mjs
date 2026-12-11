// The goal-met question waits for the release that carries the goal's last merged ticket (stalled
// means stuck or broken, the owner's rule of 12-03): where that ticket's repo is one the supervisor
// releases (home, or a link with maintain.releases) with release "tag" and a release tag on main,
// the goal's move is the release. Below rung 3 of release-production: the notes and the question
// (the supervisor's, aging from the merge), then the owner's while it is open, then the supervisor's
// tag, GitHub release and act on the yes; on rung 3, the release and its report at once. Every command
// a move offers is run as written. Once a release tag holds the merge, the question is owed, aging from
// that release. A repo released on merge, or a link whose releases are not kept, is asked as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { multiFixture, write } from './lib/kit.mjs';
import { DAY, H, ghStub, iso, json, mergeAt, metrics, onSubjects, runOffered, statusNext } from './lib/false-stalled.mjs';

test('the release before the goal-met question: the supervisor\'s step, then the owner\'s question, then the release, every command run as offered', async (t) => {
  const P = project('fs-release');
  const gh = ghStub(P);
  // the repo ships by tag: a release on main before the goals' work
  P.F.g(['tag', '-a', 'v0.1.0', '-m', 'v0.1.0'], P.F.old);
  P.F.g(['push', '-q', 'origin', 'v0.1.0'], P.F.old);
  const G = P.ready('Shipped work');
  P.feature('shipped', G);
  P.ticket('ch-11-ship', 'shipped');
  const merged = mergeAt(P, 'ch-11-ship', iso(Date.now() - 9 * DAY));
  // read by a check that is at its target: goal-at-target is raised for it
  const G2 = P.ready('Fresh work', { source: 'repo', check: 'echo 0' });
  P.feature('fresh', G2);
  P.ticket('ch-12-fresh', 'fresh');
  const fresh = mergeAt(P, 'ch-12-fresh', iso(Date.now() - 2 * H));

  await t.test('merged, in no release yet: the supervisor\'s step (notes, then the question), aging from the merge', () => {
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.since, m.via, m.flag, m.rung, m.ref], ['waits-for-release', 'supervisor', merged, null, 'stalled', 2, { kind: 'ticket', id: 'ch-11-ship' }]);
    assert.match(m.words, /^Release the work that carries ch-11-ship: draft the notes and ask you release-production for v0\.1\.1 \(quality\.md §5\)/);
    assert.match(m.command, / --ticket ch-11-ship /);
    assert.doesNotMatch(m.command, /--approves/);
    assert.deepEqual([goalMove(P, G2).move, goalMove(P, G2).since, goalMove(P, G2).flag], ['waits-for-release', fresh, 'owed']);
    const x = metrics(P);
    assert.deepEqual(onSubjects(x.findings, [`goal:${G}`]).map((f) => [f.kind, f.subject]), [['move-stalled', `goal:${G} waits-for-release:ch-11-ship`]]);
    const at = x.findings.filter((f) => f.kind === 'goal-at-target' && f.subject === G2);
    assert.equal(at.length, 1, JSON.stringify(x.findings.filter((f) => f.kind === 'goal-at-target')));
    assert.match(at[0].detail, /waits for the release that carries ch-12-fresh$/);
    assert.doesNotMatch(at[0].suggestion, /ask --class goal-met/, 'not "ask now"');
  });

  await t.test('ask --class goal-met warns while no release carries the work', () => {
    const r = P.F.run(P.F.old, ['ask', '--class', 'goal-met', '--goal', G2, '--recommendation', 'yes'], { DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /no release carries ch-12-fresh yet/);
  });

  let q;
  await t.test('its commands run as offered: the notes are written and the question asked; while it is open the move is the owner\'s, waiting', () => {
    const notesFile = /> (\S+);/.exec(goalMove(P, G).command)[1];
    const outs = runOffered(P, goalMove(P, G).command);
    assert.match(fs.readFileSync(notesFile, 'utf8'), /## Stories completed/);
    q = outs.at(-1).split('\n').pop().trim();
    assert.match(q, /^q-/);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.flag, m.rung, m.ref], ['answer-release', 'owner', 'waiting', 0, { kind: 'q', id: q }]);
    assert.deepEqual(onSubjects(metrics(P).findings, [`goal:${G}`]), [], 'the owner\'s to answer: no stall');
  });

  await t.test('on the owner\'s yes it is the supervisor\'s again, from the answer: its tag, release and act run as offered', () => {
    P.owner(['answer', q, 'Yes']);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.ref, m.flag], ['waits-for-release', 'supervisor', { kind: 'q', id: q }, null]);
    assert.match(m.words, /^Release v0\.1\.1, which you approved/);
    assert.match(m.command, / --approved /);
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.match(P.F.g(['ls-remote', '--tags', 'origin'], P.F.old), /refs\/tags\/v0\.1\.1/);
    assert.match(gh.calls(), /^release create v0\.1\.1 --verify-tag --notes-file /m);
  });

  await t.test('released: the goal-met question is owed from the release, not from the merge', () => {
    const made = Date.parse(P.F.g(['for-each-ref', '--format=%(creatordate:iso-strict)', 'refs/tags/v0.1.1'], P.F.old));
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.words, m.since, m.flag], ['ask-goal-met', 'Ask you whether it is met', new Date(made).toISOString(), null]);
    assert.ok(m.since > merged);
  });

  await t.test('on rung 3 of release-production the step is the release and its report, its commands run as offered', () => {
    const c = path.join(P.F.old, 'docs/devteam/governance/constitution.md');
    fs.writeFileSync(c, fs.readFileSync(c, 'utf8').replace('"release-production": { "ceiling": 3, "start": 1', '"release-production": { "ceiling": 3, "start": 3'));
    const G3 = P.ready('Later work');
    P.feature('later', G3);
    P.ticket('ch-13-later', 'later');
    mergeAt(P, 'ch-13-later', iso(Date.now() - H));
    const m = goalMove(P, G3);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.words, /^Release v0\.1\.2, which carries ch-13-later: draft the notes, tag it, publish it and report the act/);
    assert.doesNotMatch(m.command, /\bask /);
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.equal(goalMove(P, G3).move, 'ask-goal-met');
  });
});

test('a repo whose release is not "tag" asks the goal-met question once the work merged, tags or not (as before)', () => {
  const P = project('fs-merge', { release: 'merge' });
  P.F.g(['tag', 'v0.1.0'], P.F.old);
  const G = P.ready('Deployed on merge');
  P.feature('deployed', G);
  P.ticket('ch-31-dep', 'deployed');
  const merged = mergeAt(P, 'ch-31-dep', iso(Date.now() - 2 * H));
  const m = goalMove(P, G);
  assert.deepEqual([m.move, m.since], ['ask-goal-met', merged]);
});

// A goal whose work lands in a repo link: the release waits only where the supervisor keeps that
// link's releases (maintain.releases); then every step names the link.
test('a repo link: the release step only with maintain.releases, and then every step names the link', () => {
  const F = multiFixture('fs-link');
  const { old, g, okIn } = F;
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  try {
    const sup = (args) => okIn(old, args, SUP);
    const links = json(okIn(old, ['settings'])).links;
    const setLink = (maintain) => F.lines({ ...F.STD, console: { link: 'console' }, companion: { link: 'companion' } }, { links: { ...links, console: { ...links.console, release: 'tag', ...(maintain ? { maintain: { releases: true } } : {}) } } });
    setLink(false);
    const origin = sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']).split('\n').pop().trim().split(/\s/)[0];
    const G = sup(['goal', 'add', '--title', 'Console work', '--outcome', 'it holds', '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', 'Does it hold?', '--non-goals', 'none', '--preconditions', 'first part', '--priority', '1', '--from', origin]).split('\n').pop().trim().split(/\s/)[0];
    sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1], tickets: 1 }])]);
    okIn(old, ['goal', 'decide', G, 'approve', '--force']);
    sup(['feature', 'add', 'console-work', '--json', JSON.stringify({ title: 'Console work', goals: [G], preconditions: [`${G}#1`], stories: [{ id: 'CW-S1', text: 'it works', release: 'v1.0.0' }] })]);
    F.ticket('console-01-a', { feature: 'console-work' });
    g(['tag', '-a', 'v1.0.0', '-m', 'v1.0.0', 'trunk'], F.console);
    g(['push', '-q', 'origin', 'v1.0.0'], F.console);
    write(path.join(F.console, 'src/main.js'), 'v2\n');
    g(['commit', '-qam', 'console-01-a: v2'], F.console);
    g(['push', '-q', 'origin', 'trunk'], F.console);
    const move = () => json(okIn(old, ['moves', '--json'])).moves.find((m) => m.subject === `goal:${G}`);
    assert.equal(move()?.move, 'ask-goal-met', `releases not kept: asked as before (${JSON.stringify(move())})`);
    setLink(true);
    const m = move();
    assert.equal(m?.move, 'waits-for-release', JSON.stringify(m));
    const steps = m.command.split('; then ');
    assert.match(steps[0], /^notes v1\.0\.0 [0-9a-f]{40} --repo console > /);
    assert.match(steps[1], /^ask --class release-production --ticket console-01-a /);
    // the yes: every release step names the link
    const P = { F: { ...F, old, env: F.env } };
    const out = runOffered(P, m.command);
    const q = out.at(-1).split('\n').pop().trim();
    okIn(old, ['answer', q, 'Yes']);
    const y = move();
    const ys = y.command.split('; then ');
    assert.match(ys[0], new RegExp(`^git -C ${F.console.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} tag -a v1\\.0\\.1 [0-9a-f]{40} -m v1\\.0\\.1 && git -C \\S+ push origin v1\\.0\\.1$`));
    assert.match(ys[1], /^cd \S+ && gh release create v1\.0\.1 /);
    assert.match(ys[2], /^act --class release-production --repo console --refs console-01-a --approved q-/);
    const gh = ghStub(P);
    runOffered(P, y.command, { PATH: gh.PATH });
    assert.match(g(['ls-remote', '--tags', 'origin'], F.console), /refs\/tags\/v1\.0\.1/);
    assert.equal(move().move, 'ask-goal-met');
  } finally { F.done(); }
});
