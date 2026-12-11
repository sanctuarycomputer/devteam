// The goal-met question waits for the release that carries the goal's last merged ticket (stalled
// means stuck or broken, the owner's rule of 12-03): where that ticket's repo is one the supervisor
// releases (home, or a link with maintain.releases) with release "tag" and a release tag on main,
// the goal's move is the release, one command at a time, each run here as offered. The notes, then
// below rung 3 the question, which records the commit it would tag (ask --release); while it is open
// the move is the owner's, for every goal whose work that commit holds. On the yes, release tags that
// commit, never main's newer tip; on a no to the same range, the goal-met question without it; a
// default of yes (rung 2) releases as a yes does; on rung 3, the release at once. Once a release tag
// holds the merge, the question is owed, aging from that release. A repo released on merge, or a link
// whose releases are not kept, is asked as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { multiFixture, write } from './lib/kit.mjs';
import { DAY, H, LOG, ghStub, iso, json, mergeAt, metrics, onSubjects, refusedOffered, rewriteLine, runOffered } from './lib/false-stalled.mjs';

const SHA = '[0-9a-f]{40}';

test('the release before the goal-met question: notes, the question, the owner\'s, the release of what was asked, every command run as offered', async (t) => {
  const P = project('fs-release');
  const gh = ghStub(P);
  const tip = () => P.F.g(['rev-parse', 'HEAD'], P.F.old);
  const tagAt = (tag) => P.F.g(['rev-parse', `${tag}^{commit}`], P.F.old);
  const rung = (n) => { const c = path.join(P.F.old, 'docs/devteam/governance/constitution.md'); fs.writeFileSync(c, fs.readFileSync(c, 'utf8').replace(/("release-production": \{ "ceiling": 3, "start": )\d/, `$1${n}`)); };
  const goal = (title, f, id, at, extra) => { const G = P.ready(title, extra); P.feature(f, G); P.ticket(id, f); return [G, mergeAt(P, id, at)]; };
  // the repo ships by tag: a release on main before the goals' work
  P.F.g(['tag', '-a', 'v0.1.0', '-m', 'v0.1.0'], P.F.old);
  P.F.g(['push', '-q', 'origin', 'v0.1.0'], P.F.old);
  const [G, merged] = goal('Shipped work', 'shipped', 'ch-11-ship', iso(Date.now() - 9 * DAY));
  // a second goal in the same release, read by a check that is at its target: goal-at-target is raised for it
  const [G2, fresh] = goal('Fresh work', 'fresh', 'ch-12-fresh', iso(Date.now() - 2 * H), { source: 'repo', check: 'echo 0' });
  // and two more goals in it: three that wait on one release
  const [G6] = goal('Third work', 'third', 'ch-16-third', iso(Date.now() - 90 * 60000));
  const [G7] = goal('Fourth work', 'fourth', 'ch-17-fourth', iso(Date.now() - 80 * 60000));
  let asked, q;

  await t.test('merged, in no release yet: the supervisor\'s, aging from the merge; first the notes', () => {
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.since, m.via, m.flag, m.rung, m.ref], ['waits-for-release', 'supervisor', merged, null, 'stalled', 2, { kind: 'ticket', id: 'ch-11-ship' }]);
    assert.match(m.words, /^Draft the notes for v0\.1\.1, the work since v0\.1\.0 that carries ch-11-ship \(quality\.md §5\); then ask you to release it$/);
    asked = tip();
    assert.match(m.command, new RegExp(`^notes v0\\.1\\.0 ${asked} --out \\S+/release-v0\\.1\\.1-${asked.slice(0, 12)}\\.md$`));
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

  await t.test('the notes, then the question, which records the commit; while it is open, every goal it carries is the owner\'s, waiting', () => {
    const file = runOffered(P, goalMove(P, G).command);
    assert.match(fs.readFileSync(file, 'utf8'), /## Stories completed/);
    const m = goalMove(P, G);
    assert.match(m.words, /^Ask you to release v0\.1\.1, which carries ch-11-ship/);
    assert.match(m.command, new RegExp(`^ask --class release-production --ticket ch-11-ship --release v0\\.1\\.1@${asked} --question "Release v0\\.1\\.1 to production, the work merged since v0\\.1\\.0\\?" --context "The notes: \\S+" --recommendation Yes --stake 2 --urgency 1$`), 'no --approves, and on rung 1 no default');
    q = runOffered(P, m.command).split('\n').pop().trim();
    assert.match(q, /^q-/);
    assert.deepEqual(json(P.sup(['questions', '--id', q, '--json']))[0]?.release, { tag: 'v0.1.1', sha: asked });
    for (const g of [G, G6, G7]) {
      const w = goalMove(P, g);
      assert.deepEqual([w.move, w.holder, w.flag, w.rung, w.ref], ['answer-release', 'owner', 'waiting', 0, { kind: 'q', id: q }], `${g}: one question for the release, not one per goal`);
    }
    assert.deepEqual(onSubjects(metrics(P).findings, [`goal:${G}`, `goal:${G6}`, `goal:${G7}`]), [], 'the owner\'s to answer: no stall');
  });

  let G4;
  await t.test('main moves on before the yes: the release is of the commit asked about, and says main moved on; nothing else releases on that yes', () => {
    [G4] = goal('Later work', 'later', 'ch-14-later', iso(Date.now() - H));
    assert.notEqual(tip(), asked);
    P.owner(['answer', q, 'Yes']);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.ref, m.flag], ['waits-for-release', 'supervisor', { kind: 'q', id: q }, null]);
    assert.match(m.words, new RegExp(`^Release v0\\.1\\.1 at ${asked.slice(0, 12)}, which you approved: tag it, publish it and log the act \\(quality\\.md §5\\); main has moved on since`));
    assert.match(m.command, new RegExp(`^act --class release-production --release v0\\.1\\.1 --at ${asked} --notes-file \\S+ --refs ch-11-ship --approved ${q}$`));
    // the yes is for that commit and tag only
    assert.match(refusedOffered(P, m.command.replace(asked, tip()), { PATH: gh.PATH }), new RegExp(`${q} asked about v0\\.1\\.1 at ${asked.slice(0, 12)}`));
    assert.match(refusedOffered(P, `act --class release-production --approved ${q} --refs ch-11-ship -- "released v0.1.1"`), /there is no tag v0\.1\.1 yet/);
    assert.throws(() => tagAt('v0.1.1'), 'nothing tagged by a refusal');
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.equal(tagAt('v0.1.1'), asked, 'the tag is on the commit asked about, not on main\'s tip');
    assert.match(P.F.g(['ls-remote', '--tags', 'origin'], P.F.old), /refs\/tags\/v0\.1\.1/);
    assert.match(gh.calls(), /^release create v0\.1\.1 --verify-tag --notes-file /m);
    const acts = fs.readdirSync(LOG(P)).flatMap((f) => fs.readFileSync(path.join(LOG(P), f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'act' && o.class === 'release-production');
    assert.deepEqual(acts.map((a) => [a.approved_by, a.refs, a.what]), [[q, ['ch-11-ship'], `released v0.1.1 at ${asked.slice(0, 12)}, which carries ch-11-ship`]]);
  });

  await t.test('released: the goal-met question is owed from the release; the work after it waits for the next release', () => {
    const made = new Date(Date.parse(P.F.g(['for-each-ref', '--format=%(creatordate:iso-strict)', 'refs/tags/v0.1.1'], P.F.old))).toISOString();
    for (const g of [G, G6, G7]) {
      const m = goalMove(P, g);
      assert.deepEqual([m.move, m.words, m.since, m.flag], ['ask-goal-met', 'Ask you whether it is met', made, null], g);
    }
    assert.ok(made > merged);
    const m = goalMove(P, G4);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.command, new RegExp(`^notes v0\\.1\\.1 ${tip()} --out `));
  });

  await t.test('a no to a range: the goal-met question without that release, and the same range is never asked again', () => {
    runOffered(P, goalMove(P, G4).command);
    const ask = goalMove(P, G4).command;
    const q2 = runOffered(P, ask).split('\n').pop().trim();
    P.owner(['answer', q2, 'No']);
    const m = goalMove(P, G4);
    assert.deepEqual([m.move, m.holder, m.ref], ['ask-goal-met', 'supervisor', { kind: 'q', id: q2 }]);
    assert.match(m.words, /^You said no to releasing v0\.1\.2 that carries ch-14-later: ask you whether the goal is met without it, or wait for newer work on main/);
    assert.match(m.command, new RegExp(`^ask --class goal-met --goal ${G4}`));
    assert.match(refusedOffered(P, ask), new RegExp(q2), 'the same question');
    assert.match(refusedOffered(P, `${ask} --new-because "the notes changed"`), new RegExp(`the owner said no \\(${q2}\\)`), 'the same range, said to be new');
  });

  await t.test('on rung 2 the question carries a default of yes, and a default that applied releases as a yes does', () => {
    rung(2);
    const [G5] = goal('Defaulted work', 'defaulted', 'ch-15-def', iso(Date.now() - H));
    runOffered(P, goalMove(P, G5).command);
    const ask = goalMove(P, G5).command;
    assert.match(ask, / --default Yes$/);
    const q3 = runOffered(P, ask).split('\n').pop().trim();
    // a newer range than the one the owner said no to: it covers that goal's work too
    assert.deepEqual([goalMove(P, G4).move, goalMove(P, G4).ref], ['answer-release', { kind: 'q', id: q3 }]);
    rewriteLine(P, (o) => o.type === 'question' && o.id === q3, (o) => ({ ...o, deadline: iso(Date.now() - 60000) }));
    P.sup(['answer', q3, '--defaulted']);
    const m = goalMove(P, G5);
    assert.match(m.words, /^Release v0\.1\.2 at [0-9a-f]{12}, which you approved/);
    assert.match(m.command, new RegExp(`--approved ${q3}$`));
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.deepEqual([goalMove(P, G5).move, goalMove(P, G4).move], ['ask-goal-met', 'ask-goal-met']);
  });

  await t.test('on rung 3 the release is the supervisor\'s to make and report: the notes, then the release, no question', () => {
    rung(3);
    const [G3] = goal('Rung three work', 'rungthree', 'ch-13-later', iso(Date.now() - H));
    runOffered(P, goalMove(P, G3).command);
    const m = goalMove(P, G3);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.words, /^Release v0\.1\.3, which carries ch-13-later: tag it, publish it and report the act/);
    assert.match(m.command, new RegExp(`^act --class release-production --release v0\\.1\\.3 --at ${tip()} --notes-file \\S+ --refs ch-13-later$`));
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
    const P = { F: { ...F, old, env: F.env } };
    assert.equal(move()?.move, 'waits-for-release', JSON.stringify(move()));
    assert.match(move().command, new RegExp(`^notes v1\\.0\\.0 ${SHA} --repo console --out `));
    runOffered(P, move().command);
    assert.match(move().command, new RegExp(`^ask --class release-production --ticket console-01-a --release v1\\.0\\.1@${SHA} --repo console `));
    const q = runOffered(P, move().command).split('\n').pop().trim();
    okIn(old, ['answer', q, 'Yes']);
    assert.match(move().command, new RegExp(`^act --class release-production --release v1\\.0\\.1 --at ${SHA} --notes-file \\S+ --refs console-01-a --repo console --approved ${q}$`));
    const gh = ghStub(P);
    runOffered(P, move().command, { PATH: gh.PATH });
    assert.match(g(['ls-remote', '--tags', 'origin'], F.console), /refs\/tags\/v1\.0\.1/);
    assert.match(gh.calls(), /^release create v1\.0\.1 --verify-tag --notes-file /m);
    assert.equal(move().move, 'ask-goal-met');
  } finally { F.done(); }
});
