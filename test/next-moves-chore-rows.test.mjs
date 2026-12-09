// The chore rows (kit-293; designs/every-goal-always-has-a-next-move.md, "The chore rows (C)"): every
// open chore-<slug> branch gets one next move, C0, C1, C3 or C4, first match wins, from the chore facts
// observe-metrics alone reads into run/cache/chores.json; a ready goal with no open ticket takes the
// move of an open chore started --for it (G16); and the move findings press C3 (owed) and C4 (stalled
// after a day, never owed). A fixture project with real branches, local and on its bare origin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gitShim, json, line, write } from './lib/kit.mjs';
import { moveErrors, project } from './lib/kit-1202-next-moves-goal-rows.mjs';
import { loadMoveFindings } from './lib/kit-1202-next-moves-findings.mjs';
import { cliRead } from './lib/cli-source.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const H = 3600000;
const iso = (ms) => new Date(ms).toISOString();
const month = () => new Date().toISOString().slice(0, 7);
const stamp = (d) => `${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}`;

// The steps the tests take on one fixture project.
function chores(name) {
  const P = project(name);
  const { F } = P;
  const { old, g } = F;
  const gitAt = (args, cwd, at) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}) } }).trim();
  const C = {
    P, F, old, g,
    // chore-<slug> with n commits past main, made agoH hours ago, and no worktree; pushed when asked
    branch: (slug, { n = 1, agoH = 2, push = false, msg = (i) => `${slug} ${i}` } = {}) => {
      const dir = path.join(F.base, `mk-${slug}`);
      g(['worktree', 'add', '-q', '-b', `chore-${slug}`, dir, 'main'], old);
      const at = iso(Date.now() - agoH * H);
      for (let i = 0; i < n; i++) { fs.writeFileSync(path.join(dir, `${slug}-${i}.md`), `${slug} ${i}\n`); gitAt(['add', '-A'], dir); gitAt(['commit', '-qm', msg(i)], dir, at); }
      if (push) g(['push', '-q', 'origin', `chore-${slug}`], dir);
      g(['worktree', 'remove', '--force', dir], old);
      return g(['rev-parse', `chore-${slug}`], old);
    },
    // one more commit on the local chore-<slug>, made now
    commitOn: (slug, name) => {
      const dir = path.join(F.base, `more-${name}`);
      g(['worktree', 'add', '-q', dir, `chore-${slug}`], old);
      fs.writeFileSync(path.join(dir, `${name}.md`), `${name}\n`);
      g(['add', '-A'], dir);
      g(['commit', '-qm', name], dir);
      const tip = g(['rev-parse', 'HEAD'], dir);
      g(['worktree', 'remove', '--force', dir], old);
      return tip;
    },
    // a squash of chore-<slug> onto origin's main, as a forge's squash merge makes it
    squash: (slug) => {
      const dir = path.join(F.base, `sq-${slug}`);
      g(['worktree', 'add', '-q', '--detach', dir, 'origin/main'], old);
      g(['merge', '-q', '--squash', `chore-${slug}`], dir);
      g(['commit', '-qm', `chore-${slug}: squashed`], dir);
      g(['push', '-q', 'origin', 'HEAD:main'], dir);
      g(['worktree', 'remove', '--force', dir], old);
      g(['fetch', '-q', 'origin'], old);
      g(['merge', '-q', '--ff-only', 'origin/main'], old);
    },
    tipAt: (ref) => iso(Date.parse(g(['log', '-1', '--format=%cI', ref], old))),
    run: (args, extra = {}) => F.run(old, args, { ...SUP, ...extra }),
    tick: (extra = {}) => { const r = C.run(['observe-metrics'], extra); assert.equal(r.status, 0, `observe-metrics: ${r.err || r.out}`); return r; },
    moves: (extra = {}) => { const r = C.run(['moves', '--json'], extra); assert.equal(r.status, 0, r.err); return json(r.out).moves; },
    of: (slug, ms = C.moves()) => ms.filter((m) => m.subject === `chore:${slug}`),
    // the one move of chore:<slug>, held to next-move@1
    one: (slug, ms) => { const xs = C.of(slug, ms); assert.equal(xs.length, 1, `chore:${slug} has exactly one move: ${JSON.stringify(xs)}`); assert.deepEqual(moveErrors(xs[0]), [], JSON.stringify(xs[0])); return xs[0]; },
    none: (slug, why) => assert.deepEqual(C.of(slug), [], `chore:${slug} has no move: ${why}`),
    findings: (subjectStart) => { const r = C.run(['metrics', '--json']); assert.equal(r.status, 0, r.err); return json(r.out).findings.filter((f) => String(f.subject).startsWith(subjectStart)).map((f) => ({ kind: f.kind, subject: f.subject })); },
    // a line as the kit would have written it, agoMs ago, in its writer's file
    hand: (o, agoMs = 1000, by = 'supervisor') => {
      const d = new Date(Date.now() - agoMs);
      const id = o.id ?? `${o.type === 'decision' ? 'd' : o.type === 'message' ? 'm' : o.type === 'question' ? 'q' : 'a'}-${stamp(d)}-${by}`;
      fs.mkdirSync(path.join(old, 'docs/devteam/run/log'), { recursive: true });
      // the supervisor and the owner write a file a month; a session, one file of its own
      fs.appendFileSync(path.join(old, 'docs/devteam/run/log', ['supervisor', 'owner'].includes(by) ? `${by}-${month()}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, id, at: d.toISOString(), by }));
      return id;
    },
    origin: () => P.sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test asks came from']).split('\n')[0].trim(),
    cache: () => path.join(old, 'docs/devteam/run/cache/chores.json'),
    // forge github, with a gh on PATH that lists the PRs in its files (and fails while FAIL exists)
    github: () => {
      g(['fetch', '-q', 'origin'], old);
      g(['merge', '-q', '--ff-only', 'origin/main'], old);
      const sf = path.join(old, 'docs/devteam/project/settings.md');
      fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', '"forge": "github"'));
      g(['commit', '-qam', 'forge github'], old);
      g(['push', '-q', 'origin', 'main'], old);
      const bin = path.join(F.base, 'fakegh');
      const gh = { log: path.join(bin, 'calls.log'), open: path.join(bin, 'open.json'), closed: path.join(bin, 'closed.json'), fail: path.join(bin, 'FAIL') };
      write(gh.open, '[]');
      write(gh.closed, '[]');
      write(path.join(bin, 'gh'), `#!/bin/sh\necho "$*" >> "${gh.log}"\n[ -f "${gh.fail}" ] && exit 1\ncase "$*" in\n  "pr list --state open "*) cat "${gh.open}" ;;\n  "pr list --state closed "*) cat "${gh.closed}" ;;\n  *) exit 1 ;;\nesac\n`);
      fs.chmodSync(path.join(bin, 'gh'), 0o755);
      return { ...gh, env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` }, calls: () => (fs.existsSync(gh.log) ? cliRead(fs.readFileSync, fs, gh.log, 'utf8') : '') };
    },
  };
  return C;
}

test('next-moves A17: chore rows: open its PR, merge it, the owner\'s answer, held with Upkeep; merged, empty and log branches have none; the facts come from the tick', async (t) => {
  const C = chores('chore-rows');
  const { P, old, g } = C;

  await t.test('a branch with a commit main lacks and no PR: the supervisor opens its PR (C4), since its tip\'s commit, never owed', () => {
    C.branch('a1', { agoH: 2 });
    C.tick();
    const m = C.one('a1');
    assert.equal(m.move, 'open-pr');
    assert.equal(m.words, 'Open its PR');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, C.tipAt('chore-a1'));
    assert.equal(m.command, 'chore pr a1 --title "a1 0"');
    assert.equal(m.title, 'a1 0', 'no record: the tip\'s subject');
    assert.equal(m.flag, null, 'two hours old and never owed');
    assert.equal(m.quiet, null);
    assert.deepEqual(m.chore, { branch: 'chore-a1', ahead: 1, pr: null, for: [], goal: 'upkeep' });
  });

  await t.test('its command opens the PR: then the supervisor merges it (C3), one move for a branch local and on origin', () => {
    const r = C.run(['chore', 'pr', 'a1', '--title', 'a1 0']);
    assert.equal(r.status, 0, r.err || r.out);
    assert.ok(g(['ls-remote', 'origin', 'refs/heads/chore-a1'], old), 'chore-a1 is on origin now, and still local');
    C.tick();
    const m = C.one('a1');
    assert.equal(m.move, 'merge-chore');
    assert.equal(m.words, 'Merge it');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.command, 'merge --chore a1');
    assert.deepEqual(m.ref, { kind: 'chore', id: 'chore-a1' }, 'forge git: no PR number, the branch');
    assert.ok(m.since >= C.tipAt('chore-a1'), 'since the later of the PR text and the tip');
  });

  await t.test('a branch with no record: its title is the tip\'s subject less "chore-<slug>: "', () => {
    C.branch('a3', { msg: () => 'chore-a3: fix the typo' });
    C.tick();
    const m = C.one('a3');
    assert.equal(m.title, 'fix the typo');
    assert.equal(m.command, 'chore pr a3 --title "fix the typo"');
    C.branch('a4', { msg: () => 'chore-a4: say "$HOME" and `pwd` \\ once' });
    C.hand({ type: 'act', class: 'chore-start', what: 'tidy the docs; fresh from main; old tip 1234567', refs: ['chore-a5'] }, 3 * H);
    C.branch('a5');
    C.tick();
    const q = C.one('a4');
    assert.equal(q.title, 'say "$HOME" and `pwd` \\ once');
    assert.equal(q.command, 'chore pr a4 --title "say \\"\\$HOME\\" and \\`pwd\\` \\\\ once"', 'the title quoted for the shell');
    assert.equal(C.one('a5').title, 'tidy the docs', 'a --fresh start\'s suffix is not the title');
  });

  await t.test('an open question approving chore-<slug>: the owner\'s (C1)', () => {
    C.branch('c1');
    const O = C.origin();
    const Q = P.sup(['ask', '--question', 'Land chore-c1 now?', '--recommendation', 'yes', '--class', 'merge-chore', '--approves', 'chore-c1', '--reasons', 'owner-only', '--stake', '3', '--urgency', '2', '--from', O]).split('\n')[0].trim();
    C.tick();
    const m = C.one('c1');
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    assert.equal(m.since, P.question(Q).asked_at);
  });

  await t.test('an unanswered self-change question approving exactly [chore-<slug>] holds the chore at the owner (C1), so no C3 or C4 move (or idle question) is due', () => {
    const P2 = 'docs/devteam/project/self.md';
    const dir = path.join(C.F.base, 'mk-self');
    g(['worktree', 'add', '-q', '-b', 'chore-self', dir, 'main'], old);
    write(path.join(dir, P2), '# The Self\n\nA draft.\n');
    g(['add', '-A'], dir);
    g(['commit', '-qm', 'chore-self: draft the Self'], dir);
    g(['push', '-q', 'origin', 'chore-self'], dir);
    g(['worktree', 'remove', '--force', dir], old);
    const O = C.origin();
    const Q = P.sup(['ask', '--question', 'Approve this draft of the Self?', '--recommendation', 'yes', '--stake', '3', '--urgency', '2', '--class', 'self-change', '--reasons', 'owner-only', '--links', JSON.stringify([{ title: 'The Self', path: P2, ref: 'chore-self' }]), '--approves', 'chore-self', '--from', O]).split('\n')[0].trim();
    assert.deepEqual(P.question(Q).approves, ['chore-self']);
    C.tick();
    const m = C.one('self');
    assert.equal(m.move, 'answer-question', 'C1, not open-pr or merge-chore');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
  });

  await t.test('a review question pinned to the branch: the owner\'s (C1)', () => {
    C.branch('r1');
    const Q = C.hand({ type: 'question', kind: 'review', review: { page: 'docs/devteam/project/tickets/x/questions/r/page.html', ref: 'chore-r1' }, text: 'Review the mapping' }, 60000);
    C.tick();
    const m = C.one('r1');
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
  });

  await t.test('Upkeep held by a fleet move: quiet (C0), but a chore-secret-<n> keeps its move; Upkeep can\'t be drained by hand, and a drain move quiets no chore', () => {
    C.branch('u1');
    C.branch('secret-20261201-120000000');
    C.tick();
    // Upkeep is never paused (constitution §3): only a fleet move holds it, with every other goal
    assert.match(P.owner(['fleet', 'park', '--move', '--reason', 'a test move', '--owner']), /Upkeep included/);
    try {
      const ms = C.moves();
      const u = C.one('u1', ms);
      assert.equal(u.move, 'held-with-upkeep');
      assert.equal(u.words, 'Held with Upkeep');
      assert.equal(u.quiet, 'hold');
      assert.equal(u.flag, null);
      assert.equal(u.holder, 'owner', 'the owner made the move');
      const sec = C.one('secret-20261201-120000000', ms);
      assert.equal(sec.move, 'open-pr', 'record-keeping: merge --chore lands it even now');
      assert.equal(sec.quiet, null);
    } finally { P.owner(['fleet', 'unpark', '--owner']); }
    assert.equal(C.one('u1').move, 'open-pr', 'the move undone: Upkeep runs again');
    const r = C.F.run(old, ['goal', 'hold', 'upkeep', 'drain', '--owner'], {});
    assert.notEqual(r.status, 0, 'goal hold upkeep drain is refused');
    assert.match(r.err, /Upkeep is never paused/);
    assert.match(P.owner(['fleet', 'drain', '--move', '--owner']), /Upkeep included/);
    try {
      const d = C.one('u1');
      assert.equal(d.move, 'open-pr', 'a drain quiets no chore');
      assert.equal(d.quiet, null);
    } finally { P.owner(['fleet', 'undrain', '--owner']); }
  });

  await t.test('no move for a chore squash-merged into main, a three-commit squash its merge-chore act names, chore-log, or a branch with nothing past main', () => {
    C.branch('n1');
    C.squash('n1');
    const tip = C.branch('n2', { n: 3 });
    C.squash('n2');
    C.branch('log');
    g(['branch', 'chore-n4', 'origin/main'], old);
    C.tick();
    C.none('n4', 'nothing past main');
    C.none('n1', 'one commit squashed: git cherry lists no +');
    assert.equal(C.one('n2').chore.ahead, 3, 'git cherry alone still lists the three squashed commits');
    C.hand({ type: 'act', class: 'merge-chore', what: `merged chore-n2 at ${tip}`, refs: ['chore-n2'], reversible: true });
    C.tick();
    C.none('n2', 'its merge-chore act names its tip');
    C.none('log', 'the tick\'s own log sync lands it');
  });

  await t.test('a ready goal with no open ticket and a chore started --for it takes the oldest such chore\'s move, via it (G16)', () => {
    const G = P.ready('Chore goal', { source: 'none' });
    P.feature('choregoal', G);
    P.ticket('ch-93-one', 'choregoal');
    P.merge('ch-93-one');
    assert.equal(P.move(`goal:${G}`).move, 'no-next-move', 'before the chore: no row');
    C.branch('g1', { agoH: 3 });
    C.branch('g2', { agoH: 1 });
    P.sup(['chore', 'adopt', 'g1', '--what', 'Tidy the README', '--for', `goal:${G}`]);
    P.sup(['chore', 'adopt', 'g2', '--what', 'A newer chore', '--for', `goal:${G}`]);
    C.tick();
    const ms = C.moves();
    const c = C.one('g1', ms);
    assert.equal(c.title, 'Tidy the README', 'the start act\'s --what');
    assert.deepEqual(c.chore, { branch: 'chore-g1', ahead: 1, pr: null, for: [`goal:${G}`], goal: G });
    const m = ms.find((x) => x.subject === `goal:${G}`);
    assert.deepEqual(moveErrors(m), [], 'a goal move carries no chore');
    assert.equal(m.via, 'chore:g1', 'the oldest chore for it');
    assert.equal(m.move, 'open-pr');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.since, c.since);
    assert.equal(m.title, 'Chore goal');
  });

  await t.test('the chore facts come from run/cache/chores.json, which observe-metrics alone writes: metrics and /api/data run no git or forge call for chores', () => {
    const spy = gitShim(C.F);
    const gh = path.join(C.F.base, 'spygh');
    write(path.join(gh, 'gh'), `#!/bin/sh\necho "$*" >> "${gh}/calls.log"\nexit 1\n`);
    fs.chmodSync(path.join(gh, 'gh'), 0o755);
    const env = { PATH: `${spy.env.PATH.split(path.delimiter)[0]}${path.delimiter}${gh}${path.delimiter}${process.env.PATH}` };
    const ghCalls = () => (fs.existsSync(path.join(gh, 'calls.log')) ? cliRead(fs.readFileSync, fs, path.join(gh, 'calls.log'), 'utf8') : '');
    const facts = JSON.parse(cliRead(fs.readFileSync, fs, C.cache(), 'utf8'));
    assert.ok(facts.open.some((x) => x.slug === 'a1'), 'the tick wrote chore-a1\'s facts');
    const choreGit = (calls) => calls.split('\n').filter((l) => /^cherry |refs\/heads\/chore-|refs\/remotes\/origin\/chore-/.test(l) && !/chore-log\b/.test(l));
    for (const args of [['dashboard-data'], ['metrics', '--json']]) {
      spy.reset();
      const r = C.run(args, env);
      assert.equal(r.status, 0, r.err);
      assert.deepEqual(choreGit(spy.calls()), [], `${args[0]} runs no git call for chores`);
      assert.equal(ghCalls(), '', `${args[0]} runs no forge call`);
    }
    assert.ok(json(C.run(['dashboard-data']).out).next_moves.some((m) => m.subject === 'chore:a1'), '/api/data\'s next_moves carries the chore move');
    spy.reset();
    C.tick(env);
    const calls = spy.calls().split('\n');
    assert.equal(calls.filter((l) => /^fetch .*--prune origin \+refs\/heads\/\*:refs\/remotes\/origin\/\*$/.test(l)).length, 1, 'one fetch --prune of every head on origin (kit-178), chore refs among them');
    assert.equal(calls.filter((l) => /^for-each-ref .*refs\/heads\/chore-\*/.test(l)).length, 1, 'one for-each-ref');
    const branches = [...new Set(g(['for-each-ref', '--format=%(refname:lstrip=-1)', 'refs/heads/chore-*', 'refs/remotes/origin/chore-*'], old).split('\n').filter((b) => b && b !== 'chore-log'))];
    const notInMain = branches.filter((b) => { try { g(['merge-base', '--is-ancestor', b, 'origin/main'], old); return false; } catch { return true; } });
    assert.equal(calls.filter((l) => /^cherry /.test(l)).length, notInMain.length, `one git cherry per branch not in main (${notInMain.join(', ')})`);
    fs.rmSync(C.cache());
    assert.deepEqual(C.moves().filter((m) => m.subject.startsWith('chore:')), [], 'with no chores.json, no chore move: nothing reads git for them');
    C.tick();
  });

  await t.test('first match wins: a chore with an open PR and an open question is the owner\'s (C1 over C3); Upkeep held by a fleet move holds it all the same (C0 over C1)', () => {
    C.branch('w1');
    write(path.join(old, 'docs/devteam/run/pr/chore-w1.md'), '# w1\n\nA chore.\n');
    C.tick();
    assert.equal(C.one('w1').move, 'merge-chore', 'its PR alone: C3');
    const O = C.origin();
    const Q = P.sup(['ask', '--question', 'Land chore-w1 now?', '--recommendation', 'yes', '--class', 'merge-chore', '--approves', 'chore-w1', '--reasons', 'owner-only', '--stake', '3', '--urgency', '2', '--from', O]).split('\n')[0].trim();
    C.tick();
    const m = C.one('w1');
    assert.equal(m.move, 'answer-question', 'C1 before C3: no "Merge it" while the owner has not answered');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
    P.owner(['fleet', 'park', '--move', '--reason', 'a test move', '--owner']);
    try {
      assert.equal(C.one('w1').move, 'held-with-upkeep', 'C0 before C1');
    } finally { P.owner(['fleet', 'unpark', '--owner']); }
  });

  await t.test('Upkeep can\'t be let go: goal decide refuses it, and its chores keep their moves', () => {
    C.branch('l1');
    C.tick();
    P.owner(['goal', 'hold', 'upkeep', 'run', '--owner']);
    const up = json(P.owner(['goal', 'show', 'upkeep', '--json'])).id;
    const r = C.F.run(old, ['goal', 'decide', up, 'let-go', '--owner'], {});
    assert.notEqual(r.status, 0, 'let-go is refused for Upkeep');
    assert.match(r.err, /Upkeep can't be let go: Upkeep is never paused/);
    const m = C.one('l1');
    assert.equal(m.move, 'open-pr', 'Upkeep still running');
    assert.equal(m.quiet, null);
  });

  await t.test('the open secrets question a chore-secret-<n> posts for: the owner\'s (C1)', () => {
    const O = C.origin();
    const Q = P.sup(['ask', '--kind', 'owner-action', '--question', 'Post the deploy token', '--secrets', JSON.stringify([{ name: 'KEY', sink: 'file:secrets/key.txt' }]), '--stake', '2', '--urgency', '2', '--from', O]).split('\n')[0].trim();
    const slug = `secret-${Q.split('-').slice(1, 3).join('-')}`;
    C.branch(slug);
    C.tick();
    const m = C.one(slug);
    assert.equal(m.move, 'answer-question');
    assert.equal(m.holder, 'owner');
    assert.deepEqual(m.ref, { kind: 'q', id: Q });
  });

  await t.test('the PR list missing or more than two ticks old: "Open or merge its PR", stalled after a day like C4, never quiet; one gh pr list of each state a tick', () => {
    const gh = C.github();
    C.branch('p0', { agoH: 2 });
    C.branch('p9', { agoH: 25 });
    C.branch('p1', { agoH: 4 });
    C.branch('p2', { agoH: 4 });
    write(gh.fail, '');
    fs.rmSync(C.cache());
    C.tick(gh.env);
    let ms = C.moves(gh.env);
    const p0 = C.one('p0', ms);
    assert.equal(p0.move, 'open-or-merge-pr', 'no PR list at all');
    assert.equal(p0.words, 'Open or merge its PR');
    assert.equal(p0.flag, null, 'never owed');
    const p9 = C.one('p9', ms);
    assert.equal(p9.flag, 'stalled', 'a day old: stalled like C4');
    assert.equal(p9.quiet, null, 'never quiet');
    fs.rmSync(gh.fail);
    const createdAt = iso(Date.now() - 3 * H);
    write(gh.open, JSON.stringify([
      { number: 7, url: 'https://example.test/pull/7', headRefName: 'chore-p1', createdAt, isCrossRepository: false },
      { number: 8, url: 'https://example.test/pull/8', headRefName: 'chore-p2', createdAt, isCrossRepository: true },
    ]));
    fs.writeFileSync(gh.log, '');
    C.tick(gh.env);
    const calls = gh.calls().split('\n');
    assert.equal(calls.filter((l) => /^pr list --state open --limit 1000 /.test(l)).length, 1, 'one open list, limit 1000');
    assert.equal(calls.filter((l) => /^pr list --state closed --limit 200 /.test(l)).length, 1, 'one closed list, limit 200');
    ms = C.moves(gh.env);
    assert.equal(C.one('p0', ms).move, 'open-pr', 'a fresh list');
    const p1 = C.one('p1', ms);
    assert.equal(p1.move, 'merge-chore');
    assert.deepEqual(p1.ref, { kind: 'pr', id: 7, url: 'https://example.test/pull/7' });
    assert.deepEqual(p1.chore.pr, { number: 7, url: 'https://example.test/pull/7' });
    assert.equal(p1.since, createdAt, 'the later of the PR\'s opening and the tip\'s commit');
    assert.equal(C.one('p2', ms).move, 'open-pr', 'a fork\'s PR of that name is not the chore\'s');
    const facts = JSON.parse(cliRead(fs.readFileSync, fs, C.cache(), 'utf8'));
    facts.prs.at = iso(Date.now() - 31 * 60000);
    fs.writeFileSync(C.cache(), JSON.stringify(facts));
    const old1 = C.one('p1');
    assert.equal(old1.move, 'open-or-merge-pr', 'a list more than two ticks (30 min) old is unknown, even with its PR in it');
    assert.equal(old1.quiet, null);
    assert.equal(old1.flag, null, 'four hours old and never owed');
  });
});

test('next-moves A18: chore findings and drops: C4 stalls after a day and is never owed, C3 is owed after an hour; a drop ends a chore until a later commit; a closed PR restarts C4; a cover holds the finding', async (t) => {
  const C = chores('chore-findings');
  const { old, g } = C;

  await t.test('C4 under a day raises nothing, never move-owed; over a day, one move-stalled on chore:<slug>', () => {
    C.branch('s1', { agoH: 2 });
    C.branch('s2', { agoH: 25 });
    C.tick();
    assert.deepEqual(C.findings('chore:s2 '), [], 'over a day: stalled, and its untracked-work on branch:chore-s2 (high: no chore-start names it) stands in for move-stalled (kit-178)');
    assert.equal(C.one('s1').flag, null);
    assert.deepEqual(C.findings('chore:s1 '), [], 'two hours: nothing');
  });

  await t.test('C3 over an hour raises move-owed', () => {
    C.branch('o1', { agoH: 3 });
    const f = path.join(old, 'docs/devteam/run/pr/chore-o1.md');
    write(f, '# o1\n\nA chore.\n');
    const t2 = new Date(Date.now() - 2 * H);
    fs.utimesSync(f, t2, t2);
    C.tick();
    assert.equal(C.one('o1').move, 'merge-chore');
    assert.deepEqual(C.findings('chore:o1 '), [{ kind: 'move-owed', subject: 'chore:o1 merge-chore:chore-o1' }]);
  });

  await t.test('a chore-drop decision naming the branch in refs ends its move; a commit after it brings the move back', () => {
    C.branch('d1');
    C.run(['chore', 'drop', 'd1', '--reason', 'not wanted']);
    C.tick();
    C.none('d1', 'dropped by refs');
    C.commitOn('d1', 'd1-again');
    C.tick();
    const m = C.one('d1');
    assert.equal(m.move, 'open-pr');
    assert.equal(m.since, C.tipAt('chore-d1'), 'since the commit after the drop');
  });

  await t.test('a drop naming the branch only in what (the older form) ends it too', () => {
    C.branch('d2', { agoH: 3 });
    C.hand({ type: 'decision', class: 'chore-drop', what: 'Dropping chore-d2.', refs: [], reversible: true });
    C.tick();
    C.none('d2', 'dropped by the token in what');
  });

  await t.test('a drop naming another branch, or a longer one starting with this name, ends nothing', () => {
    C.branch('d3', { agoH: 3 });
    C.hand({ type: 'decision', class: 'chore-drop', what: 'Dropping chore-d3x and chore-d3-more.', refs: ['chore-d3x'], reversible: true });
    C.tick();
    assert.equal(C.one('d3').move, 'open-pr');
  });

  await t.test('a drop naming a sha holds while the tip is that commit or an ancestor of it', () => {
    const tip = C.branch('d4', { n: 2, agoH: 3 });
    C.hand({ type: 'decision', class: 'chore-drop', what: `chore-d4 at ${tip.slice(0, 10)} is abandoned`, refs: [], reversible: true }, 3 * H + 60000);
    C.tick();
    C.none('d4', 'the tip is the named commit (the drop is older than it: the sha decides)');
    g(['branch', '-f', 'chore-d4', 'chore-d4~1'], old);
    C.tick();
    C.none('d4', 'the tip is an ancestor of the named commit');
    C.commitOn('d4', 'd4-new');
    C.tick();
    assert.equal(C.one('d4').move, 'open-pr', 'a commit the named one lacks');
  });

  await t.test('C4\'s since restarts when its PR is closed unmerged; a merged PR restarts nothing', () => {
    const gh = C.github();
    C.branch('k1', { agoH: 5 });
    const closedAt = iso(Date.now() - H);
    write(gh.closed, JSON.stringify([
      { number: 3, headRefName: 'chore-k1', closedAt, mergedAt: null, isCrossRepository: false },
      { number: 4, headRefName: 'chore-k1', closedAt: iso(Date.now() - 0.5 * H), mergedAt: iso(Date.now() - 0.5 * H), isCrossRepository: false },
    ]));
    C.tick(gh.env);
    const m = C.one('k1', C.moves(gh.env));
    assert.equal(m.move, 'open-pr');
    assert.equal(m.since, closedAt);
  });

  await t.test('a covered chore raises no move-stalled: its covering finding raised high on its subject holds it', () => {
    C.branch('cv1', { agoH: 25 });
    const M = C.hand({ type: 'message', to: 'supervisor', kind: 'blocked', text: 'chore-cv1 needs its PR opened.' }, 2 * H, 'kit-9-helper');
    C.tick();
    const m = C.one('cv1');
    assert.equal(m.flag, 'stalled');
    assert.deepEqual(m.covered_by, [{ kind: 'unanswered-message', subject: M }, { kind: 'untracked-work', subject: 'branch:chore-cv1' }]);
    const moveFindings = loadMoveFindings();
    assert.deepEqual(moveFindings([m], [{ severity: 'high', kind: 'unanswered-message', subject: M }]), [], 'covered');
    assert.deepEqual(moveFindings([m], []).map((x) => x.kind), ['move-stalled'], 'without its cover');
  });

  await t.test('covered_by names the other findings that name a chore\'s landing: chore-settings and chore-recurring on any subject, an answered review pinned to the branch', () => {
    C.branch('settings', { agoH: 3 });
    C.branch('recurring', { agoH: 3 });
    C.branch('rv1', { agoH: 3 });
    const Q = C.hand({ type: 'question', kind: 'review', review: { page: 'docs/devteam/project/tickets/x/questions/rv/page.html', ref: 'chore-rv1' }, text: 'Review the rows' }, 2 * H);
    C.hand({ type: 'question', op: 'set', id: Q, answer: 'Done' }, H, 'owner');
    C.tick();
    const ms = C.moves();
    assert.deepEqual(C.one('settings', ms).covered_by, [{ kind: 'owner-setting-unlanded', subject: '*' }, { kind: 'untracked-work', subject: 'branch:chore-settings' }]);
    assert.deepEqual(C.one('recurring', ms).covered_by, [{ kind: 'recurring-landing-stalled', subject: '*' }, { kind: 'untracked-work', subject: 'branch:chore-recurring' }]);
    const rv = C.one('rv1', ms);
    assert.equal(rv.move, 'open-pr', 'answered: no longer the owner\'s');
    assert.deepEqual(rv.covered_by, [{ kind: 'review-unlanded', subject: Q }, { kind: 'untracked-work', subject: 'branch:chore-rv1' }]);
  });
});
