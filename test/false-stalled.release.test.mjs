// The goal-met question waits for the release that carries the goal's last merged ticket (stalled
// means stuck or broken, the owner's rule of 12-03): where that ticket's repo is one the supervisor
// releases (home, or a link with maintain.releases) with release "tag" and a release tag on main,
// the goal's move is the release, one command at a time, each run here as offered. The notes, then
// below rung 3 the question, which records the commit it would tag (ask --release); while it is open
// the move is the owner's for every goal whose work that commit holds, and work merged after it waits
// for the release after it. The owner's ruling is read from the answer: a yes (or a default of yes on
// rung 2) releases that commit, as the tag the owner named; a no is the goal-met question without it,
// a valid wait that a chore never reopens and a goal's newer work does; anything else is asked again.
// Only a yes releases. On rung 3, the release at once. Once a release tag holds the merge, the question
// is owed, aging from that release. A repo released on merge, or a link whose releases are not kept,
// is asked as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { goalMove, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { multiFixture, write } from './lib/kit.mjs';
import { DAY, H, LOG, ghStub, iso, json, mergeAt, metrics, onSubjects, refusedOffered, rewriteLine, runOffered } from './lib/false-stalled.mjs';

const SHA = '[0-9a-f]{40}';

test('the release before the goal-met question: notes, the question, the owner\'s ruling read from the answer, the release of what was approved, every command run as offered', async (t) => {
  const P = project('fs-release');
  const gh = ghStub(P);
  const tip = () => P.F.g(['rev-parse', 'HEAD'], P.F.old);
  const tagAt = (tag) => P.F.g(['rev-parse', `${tag}^{commit}`], P.F.old);
  const noTag = (tag) => assert.throws(() => tagAt(tag), `no tag ${tag}`);
  const rung = (n) => { const c = path.join(P.F.old, 'docs/devteam/governance/constitution.md'); fs.writeFileSync(c, fs.readFileSync(c, 'utf8').replace(/("release-production": \{ "ceiling": 3, "start": )\d/, `$1${n}`)); };
  const goal = (title, f, id, at, extra) => { const G = P.ready(title, extra); P.feature(f, G); P.ticket(id, f); return [G, mergeAt(P, id, at)]; };
  const atTarget = (G) => metrics(P).findings.filter((f) => f.kind === 'goal-at-target' && f.subject === G);
  const qid = (out) => out.split('\n').pop().trim();
  const acts = () => fs.readdirSync(LOG(P)).flatMap((f) => fs.readFileSync(path.join(LOG(P), f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((o) => o.type === 'act' && o.class === 'release-production');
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
    assert.match(at[0].suggestion, /^release it first/);
    assert.doesNotMatch(at[0].suggestion, /ask --class goal-met/, 'not "ask now"');
  });

  await t.test('ask --class goal-met warns while no release carries the work', () => {
    const r = P.F.run(P.F.old, ['ask', '--class', 'goal-met', '--goal', G2, '--recommendation', 'yes'], { DEVTEAM_ROLE: 'supervisor' });
    assert.equal(r.status, 0, r.err);
    assert.match(r.err, /no release carries ch-12-fresh yet, so the owner can't see .*: release it first/);
  });

  await t.test('the notes, then the question, which records the commit and carries the notes; while it is open, every goal it carries is the owner\'s, waiting', () => {
    const file = runOffered(P, goalMove(P, G).command);
    assert.match(fs.readFileSync(file, 'utf8'), /## Stories completed/);
    const m = goalMove(P, G);
    assert.match(m.words, /^Ask you to release v0\.1\.1, which carries ch-11-ship/);
    assert.match(m.command, new RegExp(`^ask --class release-production --ticket ch-11-ship --release v0\\.1\\.1@${asked} --question "Release v0\\.1\\.1 to production, the work merged since v0\\.1\\.0\\?" --context "The notes: [^"/]+" --recommendation Yes --stake 2 --urgency 1$`), 'no --approves, the notes not a path on this machine, and on rung 1 no default');
    q = qid(runOffered(P, m.command));
    assert.match(q, /^q-/);
    const v = json(P.sup(['questions', '--id', q, '--json']))[0];
    assert.deepEqual(v?.release, { tag: 'v0.1.1', sha: asked });
    assert.doesNotMatch(v.context, /\.md\b/, 'the notes, not where they are');
    for (const g of [G, G6, G7]) {
      const w = goalMove(P, g);
      assert.deepEqual([w.move, w.holder, w.flag, w.rung, w.ref], ['answer-release', 'owner', 'waiting', 0, { kind: 'q', id: q }], `${g}: one question for the release, not one per goal`);
    }
    assert.deepEqual(onSubjects(metrics(P).findings, [`goal:${G}`, `goal:${G6}`, `goal:${G7}`]), [], 'the owner\'s to answer: no stall');
    // a release question's yes is carried out by act --release, never used up by a decision
    assert.match(refusedOffered(P, `decide --class release-production --approved ${q} --refs ch-11-ship -- "ship it"`), new RegExp(`${q} is a release question: its yes is carried out by act --class release-production --release`));
    // and nothing releases on an open question
    assert.match(refusedOffered(P, `act --class release-production --release v0.1.1 --at ${asked} --notes-file ${file} --refs ch-11-ship --approved ${q}`, { PATH: gh.PATH }), new RegExp(`${q} is not a yes to this release \\(still open\\)`));
    noTag('v0.1.1');
  });

  let G4, notes4, q2, at4;
  await t.test('work merged while the question is open waits for the release after it, on that question; a second question for the tag is refused', () => {
    [G4] = goal('Later work', 'later', 'ch-14-later', iso(Date.now() - H), { source: 'repo', check: 'echo 0' });
    at4 = tip();
    assert.notEqual(at4, asked);
    const m = goalMove(P, G4);
    assert.deepEqual([m.move, m.holder, m.flag, m.rung, m.ref, m.command], ['waits-for-release', 'owner', 'waiting', 0, { kind: 'q', id: q }, null]);
    assert.match(m.words, /^Waits for v0\.1\.1 to ship first \(your answer\): ch-14-later merged after it, so it ships in the release after that$/);
    assert.deepEqual(onSubjects(metrics(P).findings, [`goal:${G4}`]), []);
    const at = atTarget(G4);
    assert.equal(at.length, 1);
    assert.match(at[0].suggestion, new RegExp(`^the owner holds the release question \\(${q}\\); ask goal-met once it ships$`), 'not "release it first" while the owner holds it');
    assert.match(refusedOffered(P, `ask --class release-production --ticket ch-14-later --release v0.1.1@${at4} --question "Release v0.1.1 to production?" --recommendation Yes --stake 2 --urgency 1`), new RegExp(`${q} already asks about releasing v0\\.1\\.1 \\(at ${asked.slice(0, 12)}\\), still open`));
  });

  await t.test('main moved on before the yes: the release is of the commit asked about, and says main moved on; nothing else releases on that yes', () => {
    P.owner(['answer', q, 'Yes']);
    const m = goalMove(P, G);
    assert.deepEqual([m.move, m.holder, m.ref, m.flag], ['waits-for-release', 'supervisor', { kind: 'q', id: q }, null]);
    assert.match(m.words, new RegExp(`^Release v0\\.1\\.1 at ${asked.slice(0, 12)}, which you approved: tag it, publish it and log the act \\(quality\\.md §5\\); main has moved on since`));
    assert.match(m.command, new RegExp(`^act --class release-production --release v0\\.1\\.1 --at ${asked} --notes-file \\S+ --refs ch-11-ship --approved ${q}$`));
    // the later work waits on that release, the supervisor's to make now
    assert.deepEqual([goalMove(P, G4).holder, goalMove(P, G4).flag], ['supervisor', 'waiting']);
    assert.match(goalMove(P, G4).words, /^Waits for v0\.1\.1 to ship first \(its release\)/);
    // the yes is for that commit and tag only
    assert.match(refusedOffered(P, m.command.replace(asked, tip()), { PATH: gh.PATH }), new RegExp(`${q} asked about v0\\.1\\.1 at ${asked.slice(0, 12)}`));
    assert.match(refusedOffered(P, m.command.replace('--release v0.1.1', '--release v0.1.9'), { PATH: gh.PATH }), new RegExp(`${q} asked about v0\\.1\\.1`));
    assert.match(refusedOffered(P, `act --class release-production --approved ${q} --refs ch-11-ship -- "released v0.1.1"`), /there is no tag v0\.1\.1 yet/);
    noTag('v0.1.1');
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.equal(tagAt('v0.1.1'), asked, 'the tag is on the commit asked about, not on main\'s tip');
    assert.match(P.F.g(['ls-remote', '--tags', 'origin'], P.F.old), /refs\/tags\/v0\.1\.1/);
    assert.match(gh.calls(), /^release create v0\.1\.1 --verify-tag --notes-file /m);
    assert.deepEqual(acts().map((a) => [a.approved_by, a.refs, a.what]), [[q, ['ch-11-ship'], `released v0.1.1 at ${asked.slice(0, 12)}, which carries ch-11-ship`]]);
  });

  await t.test('released: the goal-met question is owed from the release; the work after it is the next release', () => {
    const made = new Date(Date.parse(P.F.g(['for-each-ref', '--format=%(creatordate:iso-strict)', 'refs/tags/v0.1.1'], P.F.old))).toISOString();
    for (const g of [G, G6, G7]) {
      const m = goalMove(P, g);
      assert.deepEqual([m.move, m.words, m.since, m.flag], ['ask-goal-met', 'Ask you whether it is met', made, null], g);
    }
    assert.ok(made > merged);
    const m = goalMove(P, G4);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.command, new RegExp(`^notes v0\\.1\\.1 ${at4} --out `));
  });

  await t.test('a no: only a yes releases; the goal-met question without it is a valid wait, which a chore commit doesn\'t reopen', () => {
    notes4 = runOffered(P, goalMove(P, G4).command);
    const ask = goalMove(P, G4).command;
    q2 = qid(runOffered(P, ask));
    P.owner(['answer', q2, 'No, not this week']);
    const release = `act --class release-production --release v0.1.2 --at ${at4} --notes-file ${notes4} --refs ch-14-later --approved ${q2}`;
    assert.match(refusedOffered(P, release, { PATH: gh.PATH }), new RegExp(`${q2} is not a yes to this release \\(answered "No, not this week"\\)`));
    assert.match(refusedOffered(P, `act --class release-production --approved ${q2} --refs ch-14-later -- "released v0.1.2"`), new RegExp(`${q2} is not a yes to that release`));
    noTag('v0.1.2');
    assert.equal(gh.calls().match(/release create/g).length, 1, 'no second release');
    const m = goalMove(P, G4);
    assert.deepEqual([m.move, m.holder, m.ref, m.flag, m.rung], ['ask-goal-met', 'supervisor', { kind: 'q', id: q2 }, 'waiting', 0]);
    assert.match(m.words, new RegExp(`^You said no to releasing v0\\.1\\.2 \\(${q2}\\): it waits for newer work on main and a question about that release, or ask you whether the goal is met without it$`));
    assert.match(m.command, new RegExp(`^ask --class goal-met --goal ${G4}`));
    // the same range is never asked again
    assert.match(refusedOffered(P, ask), new RegExp(q2));
    assert.match(refusedOffered(P, `${ask} --new-because "the notes changed"`), new RegExp(`the owner said no \\(${q2}\\)`));
    // days later, after a chore's commit on main: still the same valid wait, not stalled, and not asked again
    rewriteLine(P, (o) => o.id === q2 && o.answer !== undefined, (o) => ({ ...o, at: iso(Date.now() - 5 * DAY) }));
    P.F.g(['commit', '-q', '--allow-empty', '-m', 'devteam: the log'], P.F.old);
    P.F.g(['push', '-q', 'origin', 'main'], P.F.old);
    const c = goalMove(P, G4);
    assert.deepEqual([c.move, c.ref, c.flag, c.rung], ['ask-goal-met', { kind: 'q', id: q2 }, 'waiting', 0]);
    assert.deepEqual(onSubjects(metrics(P).findings, [`goal:${G4}`]), []);
    // and goal-at-target says to ask the owner, not to release first
    const at = atTarget(G4);
    assert.match(at[0].suggestion, /^ask the owner in the Inbox/);
  });

  let G5, q3;
  await t.test('a no, then a goal\'s newer work: asked again, saying why, run as written; the yes names another tag, and that is the tag', () => {
    [G5] = goal('Newer work', 'newer', 'ch-15-new', iso(Date.now() - H));
    runOffered(P, goalMove(P, G5).command);
    const ask = goalMove(P, G5).command;
    assert.match(goalMove(P, G5).words, new RegExp(`^Ask you again about releasing v0\\.1\\.2: newer work since ${q2}: ch-15-new$`));
    assert.match(ask, new RegExp(` --new-because "newer work since ${q2}: ch-15-new"$`));
    q3 = qid(runOffered(P, ask));
    assert.deepEqual([goalMove(P, G4).move, goalMove(P, G4).ref], ['answer-release', { kind: 'q', id: q3 }], 'the newer range covers the declined work too');
    P.owner(['answer', q3, 'Yes, but call it v0.2.0']);
    const sha = json(P.sup(['questions', '--id', q3, '--json']))[0].release.sha;
    const m = goalMove(P, G5);
    assert.match(m.command, new RegExp(`^notes v0\\.1\\.1 ${sha} --out \\S+/release-v0\\.2\\.0-`));
    const file = runOffered(P, m.command);
    const r = goalMove(P, G5);
    assert.match(r.words, new RegExp(`^Release v0\\.2\\.0 at ${sha.slice(0, 12)}, which you approved`));
    assert.equal(r.command, `act --class release-production --release v0.2.0 --at ${sha} --notes-file ${file} --refs ch-15-new --approved ${q3}`);
    assert.match(refusedOffered(P, r.command.replace('v0.2.0', 'v0.1.2'), { PATH: gh.PATH }), new RegExp(`the owner's yes releases that as v0\\.2\\.0, not v0\\.1\\.2`));
    runOffered(P, r.command, { PATH: gh.PATH });
    assert.equal(tagAt('v0.2.0'), sha);
    noTag('v0.1.2');
    assert.deepEqual([goalMove(P, G5).move, goalMove(P, G4).move], ['ask-goal-met', 'ask-goal-met']);
  });

  let G9, q5, A;
  await t.test('an answer neither yes nor no: asked again, citing it; it never releases', () => {
    [G9] = goal('Unclear work', 'unclear', 'ch-19-unclear', iso(Date.now() - H));
    const notes = runOffered(P, goalMove(P, G9).command);
    const q4 = qid(runOffered(P, goalMove(P, G9).command));
    P.owner(['answer', q4, 'maybe after the launch']);
    A = json(P.sup(['questions', '--id', q4, '--json']))[0].release.sha;
    assert.match(refusedOffered(P, `act --class release-production --release v0.2.1 --at ${A} --notes-file ${notes} --refs ch-19-unclear --approved ${q4}`, { PATH: gh.PATH }), new RegExp(`${q4} is not a yes`));
    const m = goalMove(P, G9);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.words, new RegExp(`^Ask you again about releasing v0\\.2\\.1: the owner answered ${q4} \\(maybe after the launch\\), neither a plain yes nor a no$`));
    assert.match(m.command, new RegExp(` --new-because "the owner answered ${q4} \\(maybe after the launch\\), neither a plain yes nor a no"$`));
    q5 = qid(runOffered(P, m.command));
    assert.deepEqual([goalMove(P, G9).move, goalMove(P, G9).ref], ['answer-release', { kind: 'q', id: q5 }]);
    noTag('v0.2.1');
  });

  let G10;
  await t.test('two goals across two questions: a yes at A and a later no at B; A\'s release is still offered for the work A holds', () => {
    P.owner(['answer', q5, 'Yes']);
    [G10] = goal('Past A work', 'pasta', 'ch-20-pasta', iso(Date.now() - 30 * 60000));
    const B = tip();
    const w = goalMove(P, G10);
    assert.deepEqual([w.move, w.holder, w.flag, w.ref, w.command], ['waits-for-release', 'supervisor', 'waiting', { kind: 'q', id: q5 }, null]);
    assert.match(w.words, /^Waits for v0\.2\.1 to ship first \(its release\)/);
    // asked by hand about the range past A, and declined
    const qB = qid(P.sup(['ask', '--class', 'release-production', '--ticket', 'ch-20-pasta', '--release', `v0.2.2@${B}`, '--question', 'Release v0.2.2, the work past v0.2.1?', '--recommendation', 'Yes', '--stake', '2', '--urgency', '1']));
    P.owner(['answer', qB, 'No']);
    const m = goalMove(P, G9);
    assert.equal(m.command?.replace(/--notes-file \S+/, '--notes-file F'), `act --class release-production --release v0.2.1 --at ${A} --notes-file F --refs ch-19-unclear --approved ${q5}`, 'the yes at A stands');
    assert.deepEqual([goalMove(P, G10).move, goalMove(P, G10).ref, goalMove(P, G10).flag], ['ask-goal-met', { kind: 'q', id: qB }, 'waiting']);
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.equal(tagAt('v0.2.1'), A);
    assert.deepEqual([goalMove(P, G9).move, goalMove(P, G10).move, goalMove(P, G10).ref], ['ask-goal-met', 'ask-goal-met', { kind: 'q', id: qB }]);
  });

  await t.test('a question asked without --release names no commit: never released on, the open one withdrawn, an answered one asked again with the commit', () => {
    const [GL] = goal('Legacy work', 'legacy', 'ch-21-legacy', iso(Date.now() - 20 * 60000));
    const [GM] = goal('Legacy answered', 'legacyb', 'ch-22-legacyb', iso(Date.now() - 10 * 60000));
    const L1 = qid(P.sup(['ask', '--class', 'release-production', '--ticket', 'ch-21-legacy', '--question', 'Ship the legacy work?', '--recommendation', 'Yes']));
    const L2 = qid(P.sup(['ask', '--class', 'release-production', '--ticket', 'ch-22-legacyb', '--question', 'Ship the other legacy work?', '--recommendation', 'Yes']));
    P.owner(['answer', L2, 'Yes']);
    const notes = runOffered(P, `notes v0.2.1 ${tip()} --out ${path.join(path.dirname(LOG(P)), 'legacy-notes.md')}`);
    assert.match(refusedOffered(P, `act --class release-production --release v0.2.2 --at ${tip()} --notes-file ${notes} --refs ch-22-legacyb --approved ${L2}`, { PATH: gh.PATH }), new RegExp(`${L2} is no release question asked with --release, so it names no commit`));
    noTag('v0.2.2');
    const w = goalMove(P, GL);
    assert.deepEqual([w.move, w.holder, w.ref], ['waits-for-release', 'supervisor', { kind: 'q', id: L1 }]);
    assert.match(w.words, new RegExp(`^${L1} asks you about the release without the commit it would tag`));
    assert.equal(w.command, `withdraw ${L1} --reason "asked again with the commit it would release"`);
    runOffered(P, w.command);
    assert.match(goalMove(P, GL).command, /^notes v0\.2\.1 /);
    runOffered(P, goalMove(P, GM).command);
    const m = goalMove(P, GM);
    assert.match(m.words, new RegExp(`^Ask you again about releasing v0\\.2\\.2: ${L2} named no commit to release$`));
    assert.match(m.command, new RegExp(`^ask --class release-production --ticket ch-22-legacyb --release v0\\.2\\.2@${SHA} .* --new-because "${L2} named no commit to release"$`));
    const q7 = qid(runOffered(P, m.command));
    for (const g of [GL, GM, G10]) assert.deepEqual([goalMove(P, g).move, goalMove(P, g).ref], ['answer-release', { kind: 'q', id: q7 }], g);
    P.owner(['answer', q7, 'yes']);
    runOffered(P, goalMove(P, GM).command, { PATH: gh.PATH });
    for (const g of [GL, GM, G10]) assert.equal(goalMove(P, g).move, 'ask-goal-met', g);
  });

  await t.test('on rung 2 the question carries a default of yes, and a default that applied releases as a yes does, only on rung 2 or more', () => {
    rung(2);
    const [G8] = goal('Defaulted work', 'defaulted', 'ch-18-def', iso(Date.now() - H));
    runOffered(P, goalMove(P, G8).command);
    const ask = goalMove(P, G8).command;
    assert.match(ask, / --default Yes$/);
    const q8 = qid(runOffered(P, ask));
    rewriteLine(P, (o) => o.type === 'question' && o.id === q8, (o) => ({ ...o, deadline: iso(Date.now() - 60000) }));
    P.sup(['answer', q8, '--defaulted']);
    // read on rung 1, a default is no yes
    rung(1);
    assert.doesNotMatch(goalMove(P, G8).command, /^act /);
    rung(2);
    const m = goalMove(P, G8);
    assert.match(m.words, /^Release v0\.2\.3 at [0-9a-f]{12}, which you approved/);
    assert.match(m.command, new RegExp(`--approved ${q8}$`));
    runOffered(P, m.command, { PATH: gh.PATH });
    assert.equal(goalMove(P, G8).move, 'ask-goal-met');
  });

  await t.test('on rung 3 the release is the supervisor\'s to make and report: the notes, then the release, no question; a tag only on main, and never moved', () => {
    rung(3);
    const [G3] = goal('Rung three work', 'rungthree', 'ch-13-later', iso(Date.now() - H));
    runOffered(P, goalMove(P, G3).command);
    const m = goalMove(P, G3);
    assert.deepEqual([m.move, m.holder], ['waits-for-release', 'supervisor']);
    assert.match(m.words, /^Release v0\.2\.4, which carries ch-13-later: tag it, publish it and report the act/);
    assert.match(m.command, new RegExp(`^act --class release-production --release v0\\.2\\.4 --at ${tip()} --notes-file \\S+ --refs ch-13-later$`));
    const side = P.F.g(['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'a commit on no branch'], P.F.old);
    assert.match(refusedOffered(P, m.command.replace(tip(), side), { PATH: gh.PATH }), new RegExp(`${side.slice(0, 12)} is not on main: a release is a tag on main`));
    assert.match(refusedOffered(P, m.command.replace('v0.2.4', 'v0.1.0'), { PATH: gh.PATH }), new RegExp(`v0\\.1\\.0 is already a tag, on [0-9a-f]{12}, not ${tip().slice(0, 12)}`));
    noTag('v0.2.4');
    assert.doesNotMatch(gh.calls(), /v0\.2\.4|create v0\.1\.0/);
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
