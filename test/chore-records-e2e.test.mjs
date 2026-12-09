// kit-180: the chore records end to end (designs/recurring-checks-and-chores-under-upkeep.md, "Checks
// (this part's acceptance, kit-180)"). Each story runs in a home of its own with a bare origin and
// forge "git", every step a real kit command (test/fixtures/chore-records-e2e/lib.mjs says what is
// not: dated commits and PR texts, and the log's clock):
//   RECUR-S8  a chore started from a thread lands: C4, the owner resolves the thread and is told, C2,
//             chore pr, merge --chore, and the move ends;
//   RECUR-S9  an idle chore is asked about, defaults to Drop it, its PR closes before the drop, and the
//             drop's authority holds; the settings chore, whose landing the owner already asked for, is
//             never asked about;
//   RECUR-S10 one untracked item of each kind raises untracked-work with its command until its record
//             is made; a chore outgrows a chore by size alone, and by a product file alone.
// The steps of a story run in order, each a subtest. Run with TMUX unset: nothing here starts tmux.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, write } from './lib/kit.mjs';
import { D, PROJ, home, sleep } from './fixtures/chore-records-e2e/lib.mjs';

// a window short enough to wait out: about a second (question_default_after_hours, untracked_after_hours)
const SHORT_HOURS = 0.0003;
const SHORT_MS = SHORT_HOURS * 3600000;
const STILL_OPEN = (title) => `${title} is still open; the supervisor will land it or close it`;

test('RECUR-S8: a chore started from a thread is landed or closed once the thread resolves', async (t) => {
  const C = home('cre-s8');
  const TITLE = 'Fix the README typo';
  const T = C.thread('The README has a typo');

  await t.test('S8-1: chore start --for the thread and one commit: C4, under Upkeep, naming the thread', () => {
    C.ok(['chore', 'start', 's1', '--what', TITLE, '--for', T]);
    C.commit('s1', { [`${PROJ}/notes/readme.md`]: 'the typo, fixed\n' });
    C.tick();
    const m = C.one('s1');
    assert.equal(m.move, 'open-pr', 'C4: Open its PR');
    assert.equal(m.holder, 'supervisor');
    assert.equal(m.chore.goal, 'upkeep', 'chore.goal');
    assert.equal(C.g(['rev-parse', '--is-bare-repository'], C.F.org), 'true', 'the home\'s origin is a bare repo');
    assert.deepEqual(m.chore.for, [T], 'its record names the thread');
  });

  await t.test('S8-2: the owner resolves the thread and is told, in the title\'s words, that the chore is still open', () => {
    const out = C.owner(['thread', 'resolve', T, '--outcome', 'the typo is fixed']).split('\n');
    assert.ok(out.includes(STILL_OPEN(TITLE)), `the resolve says so: ${JSON.stringify(out)}`);
    assert.ok(!out.some((l) => /chore-s1|\bs1\b/.test(l)), 'by its title, never its slug');
  });

  await t.test('S8-3: C2, Land it or close it, held by the supervisor', () => {
    const m = C.one('s1');
    assert.deepEqual([m.move, m.words, m.holder], ['land-or-close', 'Land it or close it', 'supervisor'], 'C2');
    assert.deepEqual(m.ref, { kind: 't', id: T }, 'C2 cites the thread');
    assert.equal(m.command, `chore pr s1 --title "${TITLE}", or chore drop s1 --reason "…"`);
  });

  await t.test('S8-4: chore pr, then merge --chore s1, ends the move', () => {
    C.ok(['chore', 'pr', 's1', '--title', TITLE]);
    C.tick();
    assert.equal(C.one('s1').command, 'merge --chore s1, or chore drop s1 --reason "…"', 'with its PR open: merge it');
    assert.match(C.ok(['merge', '--chore', 's1']), /^merged chore-s1 at /);
    C.tick();
    assert.deepEqual(C.chore('s1'), [], 'no move is left on chore:s1');
    C.g(['fetch', '-q', 'origin'], C.old);
    assert.equal(C.g(['show', `origin/main:${PROJ}/notes/readme.md`], C.old), 'the typo, fixed', 'its work is on main');
  });
});

test('RECUR-S9: an idle chore is asked about, defaults to Drop it, and is dropped only once its PR is closed', async (t) => {
  const C = home('cre-s9', { question_default_after_hours: SHORT_HOURS, untracked_after_hours: SHORT_HOURS });
  const TITLE = 'Tidy the old notes';
  const PR = C.prFile('chore-s2');
  // every untracked-work subject and every chore:settings move seen, at every step
  const seen = { untracked: new Set(), settings: [] };
  const look = () => {
    for (const f of C.findings('untracked-work')) seen.untracked.add(f.subject);
    const ms = C.moves();
    seen.settings.push(...C.chore('settings', ms).map((m) => m.move));
    return ms;
  };
  let Q;

  await t.test('S9-1: a chore with a four-day-old commit and an open PR reaches C2b; the settings chore, its landing asked for by the owner, does not', () => {
    C.ok(['chore', 'start', 's2', '--what', TITLE]);
    C.commit('s2', { [`${PROJ}/notes/old.md`]: 'old notes\n' }, 4);
    C.ok(['chore', 'pr', 's2', '--title', TITLE]);
    C.prAge('chore-s2', 4);
    C.ok(['chore', 'start', 'settings']);
    C.commit('settings', { [`${PROJ}/notes/settings.md`]: 'a settings note\n' }, 4);
    C.owner(['owner-setting', 'max_active_tickets', '7'], { DEVTEAM_CHANNEL: 'dashboard' });
    C.tick();
    sleep(SHORT_MS + 200);
    const ms = look();
    const m = C.one('s2', ms);
    assert.deepEqual([m.move, m.words, m.holder, m.command], ['ask-idle', 'Ask the owner: land, keep or drop', 'supervisor', 'chore ask s2'], 'C2b');
    assert.equal(C.findings('owner-setting-unlanded').length, 1, 'owner-setting-unlanded is raised');
    assert.notEqual(C.one('settings', ms).move, 'ask-idle', 'the settings chore, idle as long, is not C2b');
  });

  await t.test('S9-2: chore ask writes the chore-idle question; C1 holds the move; the settings chore is refused', () => {
    Q = C.ok(['chore', 'ask', 's2']);
    const q = C.q(Q);
    assert.equal(q.class, 'chore-idle', 'its class');
    assert.deepEqual(q.blocks, ['chore-s2'], 'it blocks the chore');
    assert.match(q.question, new RegExp(`^${TITLE} has had no progress for 4 days\\. Land it, keep it, or drop it\\?$`));
    assert.deepEqual([q.recommendation, q.default], ['Land it', 'Drop it'], 'an open PR: recommend landing; the default is always Drop it');
    const m = C.one('s2', look());
    assert.deepEqual([m.move, m.holder, m.ref], ['answer-question', 'owner', { kind: 'q', id: Q }], 'C1');
    C.no(['chore', 'ask', 'settings'], /owner-setting-unlanded/);
  });

  await t.test('S9-3: past the deadline, answer --defaulted applies Drop it; C1b names closing the PR, then the drop', () => {
    // the deadline is about a second away (question_default_after_hours); never wait longer than 5 s
    sleep(Math.min(5000, Date.parse(C.q(Q).deadline) - Date.now() + 200));
    assert.equal(C.ok(['answer', Q, '--defaulted']), `defaulted ${Q}: Drop it`);
    const m = C.one('s2', look());
    assert.deepEqual([m.move, m.words, m.holder], ['apply-drop', 'Apply your answer: drop it', 'supervisor'], 'C1b');
    assert.equal(m.command, `rm docs/devteam/run/pr/chore-s2.md, then chore drop s2 --approved ${Q}`, 'C1b closes the PR, then drops');
  });

  await t.test('S9-4: chore drop --approved is refused while the PR is open', () => {
    C.no(['chore', 'drop', 's2', '--approved', Q], /open PR, run\/pr\/chore-s2\.md: close it first/);
    C.tick();
    assert.equal(C.one('s2', look()).move, 'apply-drop', 'still C1b at the next tick');
  });

  await t.test('S9-5: once the PR is closed the drop writes a chore-drop decision whose authority holds, and the move ends', () => {
    fs.rmSync(PR);
    C.tick();
    assert.equal(C.one('s2', look()).command, `chore drop s2 --approved ${Q}`, 'the PR closed: only the drop is left');
    const D1 = C.ok(['chore', 'drop', 's2', '--approved', Q]).split('\n')[0];
    const d = json(C.ok(['log', '--type', 'decision', '--json'])).find((x) => x.id === D1);
    assert.deepEqual([d.class, d.authority, d.approved_by, d.refs], ['chore-drop', 'default', Q, ['chore-s2']]);
    // act --decision runs decisionAuthorityGap on it (decisionFor), and refuses any gap
    C.ok(['act', '--decision', D1, '--refs', 'chore-s2', '--', 'checked the drop\'s authority']);
    C.tick();
    assert.deepEqual(C.chore('s2', look()), [], 'the move ended');
    assert.match(C.g(['ls-remote', 'origin', 'refs/heads/chore-s2'], C.old), /\trefs\/heads\/chore-s2$/, 'the branch is still on origin');
  });

  await t.test('S9-6: no untracked-work was raised on the PR at any point; the settings chore was never asked about', () => {
    assert.ok(!seen.untracked.has('pr:chore-s2'), `untracked-work subjects seen: ${JSON.stringify([...seen.untracked])}`);
    assert.ok(seen.settings.length >= 5 && !seen.settings.includes('ask-idle'), `chore:settings moves seen: ${JSON.stringify(seen.settings)}`);
    assert.deepEqual(json(C.ok(['log', '--type', 'question', '--json'])).filter((q) => (q.blocks ?? []).includes('chore-settings')), [], 'no question names chore-settings');
  });
});

test('RECUR-S10: one untracked item of each kind until its record is made; a chore that outgrows a chore', async (t) => {
  // finding_ack_hours too: an ack that lapses with its window is gone within the story, so an ack that
  // still clears its item is the lasting record
  const C = home('cre-s10', { untracked_after_hours: SHORT_HOURS, finding_ack_hours: 0.00001 });
  const { P, g, old } = C;
  const ids = {};
  const untracked = () => new Map(C.findings('untracked-work').map((f) => [f.subject, f]));
  const tickPast = () => { C.tick(); sleep(SHORT_MS + 200); C.tick(); };

  await t.test('S10-1: a thread answered "On it" two days ago, with nothing behind it', () => {
    ids.T = C.thread('Look at the footer');
    C.ok(['thread', 'reply', ids.T, 'On it.']);
    C.back(2 * D);
    const th = json(C.owner(['thread', 'show', ids.T, '--json']));
    assert.equal(th.turns.at(-1).text, 'On it.');
    assert.ok(Math.abs(Date.now() - Date.parse(th.activity_at) - 2 * D) < D / 24, `answered two days ago: ${th.activity_at}`);
  });

  await t.test('S10-2: a branch, a worktree, a PR and a question with no record raise five untracked-work, each with its command', () => {
    const G = P.ready('The footer is right', { source: 'none' });
    P.feature('foot', G);
    P.ticket('foot-01-done', 'foot');
    const O = C.ok(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the question came from']).split('\n')[0].trim();
    ids.Q = C.ok(['ask', '--question', 'Go on with the footer?', '--recommendation', 'yes', '--class', 'merge-chore', '--reasons', 'missing-info', '--stake', '2', '--urgency', '2', '--from', O, '--blocks', 'foot-01-done']).split('\n')[0].trim();
    P.merge('foot-01-done');
    g(['checkout', '-q', '-b', 'dev'], old);
    write(path.join(old, 'dev.txt'), 'dev work\n');
    g(['add', 'dev.txt'], old);
    g(['commit', '-qm', 'dev work'], old);
    g(['push', '-q', 'origin', 'dev'], old);
    g(['checkout', '-q', 'main'], old);
    write(C.prFile('dev'), '# dev work\n\nbody\n');
    g(['worktree', 'add', '-q', '--detach', path.join(old, '.worktrees/scratch'), 'main'], old);
    tickPast();
    const u = untracked();
    assert.deepEqual([...u.keys()].sort(), ['branch:dev', 'pr:dev', `question:${ids.Q}`, `thread:${ids.T}`, 'worktree:scratch'].sort(), 'five, one of each kind');
    assert.match(u.get('branch:dev').suggestion, /ack untracked-work branch:dev --reason/);
    assert.match(u.get('pr:dev').suggestion, /ack untracked-work pr:dev --reason/);
    assert.match(u.get('worktree:scratch').suggestion, /remove it by hand .*ack untracked-work worktree:scratch --reason/);
    assert.match(u.get(`thread:${ids.T}`).suggestion, new RegExp(`chore start <slug> --for ${ids.T}`));
    assert.match(u.get(`question:${ids.Q}`).suggestion, new RegExp(`^withdraw ${ids.Q} --reason`));
  });

  await t.test('S10-3: making each record clears it, and only it', () => {
    const steps = [
      ['branch:dev', () => C.ok(['ack', 'untracked-work', 'branch:dev', '--reason', 'a long-lived dev branch, kept'])],
      ['pr:dev', () => C.ok(['ack', 'untracked-work', 'pr:dev', '--reason', 'the dev branch\'s standing PR'])],
      ['worktree:scratch', () => C.ok(['ack', 'untracked-work', 'worktree:scratch', '--reason', 'a scratch checkout, kept'])],
      [`thread:${ids.T}`, () => { C.ok(['chore', 'start', 'footer', '--what', 'Look at the footer', '--for', ids.T]); C.commit('footer', { [`${PROJ}/notes/footer.md`]: 'the footer\n' }); }],
      [`question:${ids.Q}`, () => C.ok(['withdraw', ids.Q, '--reason', 'its ticket merged'])],
    ];
    let left = [...untracked().keys()];
    for (const [subject, make] of steps) {
      make();
      C.tick();
      sleep(SHORT_MS + 200);
      left = left.filter((s) => s !== subject);
      assert.deepEqual([...untracked().keys()].sort(), [...left].sort(), `the record for ${subject} clears it, and only it`);
    }
  });

  await t.test('S10-4: chore-outgrown, by size alone and by a product file alone', () => {
    C.ok(['chore', 'start', 'big', '--what', 'A long design note']);
    C.commit('big', { [`${PROJ}/designs/big.md`]: Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join('\n') + '\n' });
    C.ok(['chore', 'start', 'prod', '--what', 'A small product fix']);
    C.commit('prod', { 'src/app.js': Array.from({ length: 10 }, (_, i) => `// ${i + 1}`).join('\n') + '\n' });
    C.tick();
    const out = new Map(C.findings('chore-outgrown').map((f) => [f.subject, f]));
    assert.ok(out.has('chore:big'), `chore:big outgrew by size: ${JSON.stringify([...out.keys()])}`);
    assert.ok(out.has('chore:prod'), `chore:prod outgrew by a product file: ${JSON.stringify([...out.keys()])}`);
    assert.equal(out.size, 2, 'and nothing else');
    const big = out.get('chore:big').detail;
    assert.match(big, /^chore-big has 500 changed lines under docs\/devteam\/project\/ .*over chore_max_lines 400$/, 'by size');
    assert.doesNotMatch(big, /outside/, 'and not by the product rule');
    const prod = out.get('chore:prod').detail;
    assert.match(prod, /^chore-prod changes 1 file outside docs\/devteam\/project\/ \(src\/app\.js\)/, 'by the product rule');
    assert.doesNotMatch(prod, /changed lines under/, 'and not by size');
  });
});
