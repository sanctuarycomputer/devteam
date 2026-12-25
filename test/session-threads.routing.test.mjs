// kit-109: a thread about a live session's work goes straight to that session, which replies in it.
// This part of its session-bound threads test (kit-1208's split of test/session-threads.test.mjs) holds
// done-when 1 and 2: routing to the live session, and falling through (S1*, S2* but S2f, which is
// the overdue part's: it reads S6b's finding).
// The world every part builds is test/lib/kit-1208-session-threads.mjs's world(F). Run with TMUX unset
// (the fixture's own tmux server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { write } from './lib/kit.mjs';
import { W, X, M, A, CH, FEAT, P, WORKER, NO_TMUX, item, fixture, world } from './lib/kit-1208-session-threads.mjs';
import { cliRead } from './lib/cli-source.mjs';

test("kit-109 session-bound threads: routing to the live session; falling through", { skip: NO_TMUX, timeout: 600000 }, async (t) => {
  const F = fixture('session-threads-routing');
  t.after(() => F.done());
  const { wp, pp, ap, rp, tw } = world(F);

  // ---- done-when 1: routing to the live session
  await t.test('S1a: ticket:<id> with its worker live: routed_to session, routed_session W', () => {
    const o = F.lineOf(tw.U);
    assert.deepEqual([o.routed_to, o.routed_session], ['session', W]);
  });
  await t.test("S1b: typed into W's pane only, as [devteam thread <t> from owner on ticket <id>]", () => {
    assert.match(wp.typed(), new RegExp(`\\[devteam thread ${tw.T} from owner on ticket ${W}\\]`));
    assert.ok(!F.supPane.typed().includes(tw.T) && !rp.typed().includes(tw.T), "not into the supervisor's or the responder's pane");
  });
  const tp = F.newThread(item(`planner:${FEAT}`));
  await t.test('S1c: planner:<feature> with its planner live: routed to plan-<feature>, typed into its pane', () => {
    const o = F.lineOf(tp.U);
    assert.deepEqual([o.routed_to, o.routed_session, /from owner on planner/.test(pp.typed())], ['session', P, true]);
  });
  F.preview('brave-otter', W);
  const tv = F.newThread(JSON.stringify({ kind: 'preview', name: 'brave-otter' }));
  await t.test("S1d: a preview whose record's session is W: routed to W", () => {
    const o = F.lineOf(tv.U);
    assert.deepEqual([o.routed_to, o.routed_session, wp.typed().includes(`[devteam thread ${tv.T} from owner on preview brave-otter]`), F.supPane.typed().includes(tv.T)], ['session', W, true, false]);
  });
  await t.test("S1h: W's pane asking a question: routed to W, held, printed as held, and never thread-undelivered", () => {
    const out = F.owner(['thread', 'new', '--title', 'held', '--subject', item(`ticket:${A}`), '--', 'while it asks'], F.OWN);
    const T = out.split('\n')[0];
    const U = JSON.parse(F.owner(['thread', 'show', T, '--json'])).turns[0].id;
    const und = path.join(F.old, 'docs/devteam/run/undelivered-turns.json');
    const recorded = fs.existsSync(und) && Object.hasOwn(JSON.parse(cliRead(fs.readFileSync, fs, und, 'utf8')), U);
    const got = [F.lineOf(U).routed_session, /recorded and held: the agent on web-05-asks's terminal is asking a question/.test(out), ap.typed().includes(T), recorded, F.findings('thread-undelivered').length];
    F.kill(A);
    assert.deepEqual(got, [A, true, false, false, 0], out);
  });
  await t.test('S1e: thread say routes the same way', () => {
    assert.equal(F.lineOf(F.say(tw.T, 'and another thing')).routed_session, W);
  });
  await t.test('S1f: thread reopen with words routes the same way', () => {
    F.owner(['thread', 'resolve', tv.T], F.OWN);
    F.owner(['thread', 'reopen', tv.T, '--', 'one more look'], F.OWN);
    const u = JSON.parse(F.owner(['thread', 'show', tv.T, '--json'])).turns.at(-1).id;
    assert.equal(F.lineOf(u).routed_session, W);
  });
  await t.test("S1g: an artifact drawn in W's worktree is not routed to W (ruling a-20261123-042800922)", () => {
    write(path.join(F.old, '.worktrees', W, 'docs/devteam/project/artifacts/mock-a/index.html'), '<p>x</p>');
    const ta = F.newThread(JSON.stringify({ kind: 'artifact', slug: 'mock-a', at: W }));
    const o = F.lineOf(ta.U);
    assert.ok(o.routed_to === undefined && !wp.typed().includes(ta.T), `routed to nobody, not to W (kit-144): ${o.routed_to}`);
  });

  // ---- done-when 2: falling through
  const fall = (label, setup, undo) => t.test(label, () => {
    setup();
    try {
      const U = F.say(tw.T, `while ${label}`);
      const o = F.lineOf(U);
      assert.ok(o.routed_to === 'responder' && o.routed_session === undefined && !wp.typed().includes(`while ${label}`), `fell through to the responder, typed nowhere near W: ${o.routed_to}/${o.routed_session}`);
    } finally { undo(); }
  });
  await fall('S2a: parked', () => F.phase(W, 'parked'), () => F.phase(W, 'build'));
  await fall('S2b: done', () => F.phase(W, 'done'), () => F.phase(W, 'build'));
  await fall('S2d: no window', () => F.kill(W), () => Object.assign(wp, F.pane(W)));
  await fall('S2e: its pane runs only a shell', () => { F.kill(W); F.pane(W, { shell: true }); }, () => { F.kill(W); Object.assign(wp, F.pane(W)); });
  await fall('S2g: session_threads false', () => F.setting('session_threads', false), () => F.setting('session_threads', true));
  await t.test('S2c: merged: a merged worker with its window still up falls through', () => {
    F.g(['checkout', '-q', '-b', `ticket/${M}`], F.old);
    write(path.join(F.old, 'src/m.txt'), 'm\n');
    F.g(['add', 'src/m.txt'], F.old);
    F.g(['commit', '-qm', `${M}: work`], F.old);
    F.g(['checkout', '-q', 'main'], F.old);
    F.g(['merge', '-q', '--no-ff', '-m', `Merge pull request #9 from o/ticket/${M}`, `ticket/${M}`], F.old);
    F.g(['push', '-q', 'origin', 'main'], F.old);
    // its merge act, as a real merge has, naming the ticket and the head it merged: no high finding
    // wakes wait (S5b, S5f), nor once merged-without-merge's 2 minutes pass (kit-808)
    F.sup(['act', '--class', 'merge-word', '--refs', M, '--', `merged the fixture at ${F.g(['rev-parse', `ticket/${M}`], F.old)}`]);
    const tm = F.newThread(item(`ticket:${M}`));
    const o = F.lineOf(tm.U);
    assert.ok(o.routed_to === 'responder' && o.routed_session === undefined, `fell through to the responder: ${o.routed_to}/${o.routed_session}`);
  });
  await t.test('S2h: a preview the supervisor offered is never bound', () => {
    F.preview('quiet-heron', 'supervisor');
    // a window named supervisor in the fleet's session, so only the binding can keep it from routing there
    F.pane('supervisor');
    let o;
    try { o = F.lineOf(F.newThread(JSON.stringify({ kind: 'preview', name: 'quiet-heron' })).U); } finally { F.kill('supervisor'); }
    assert.ok(o.routed_session === undefined && o.routed_to === 'responder', `routed to the responder: ${o.routed_to}/${o.routed_session}`);
  });
  await t.test("S2j: a thread holding the supervisor's open thread ask question goes to the supervisor first", () => {
    const { T } = F.newThread(item(`ticket:${X}`));
    F.sup(['thread', 'ask', T, '--question', 'Ship it?', '--options', 'Yes', 'No']);
    assert.equal(F.lineOf(F.say(T, 'Yes')).routed_to, 'supervisor');
    F.owner(['thread', 'resolve', T], F.OWN);
  });
  await t.test("S1i: a long owner turn is cut at 300 bytes in W's pane, as the supervisor's is", () => {
    F.say(tw.T, `long ${'L'.repeat(400)}`);
    const typed = wp.typed();
    assert.ok(typed.includes(`long ${'L'.repeat(295)}…`) && !typed.includes('L'.repeat(296)) && typed.includes(`thread show ${tw.T}`), typed.slice(-500));
  });
  await t.test("S1j: an owner turn with a dropped file, routed to W: its path is pasted into W's pane, not the supervisor's", () => {
    // a dropped-files root of the fixture's own (the box's form, DEVTEAM_UPLOADS_DIR), never the machine's
    const root = path.join(F.base, 'uploads');
    const file = path.join(root, `2026-11-24-${'a'.repeat(24)}`, 'shot.png');
    write(file, 'png');
    const env = { ...F.OWN, DEVTEAM_GATEWAY: '1', DEVTEAM_UPLOADS_DIR: root };
    const U = F.owner(['thread', 'say', tw.T, '--files', JSON.stringify([{ name: 'shot.png', path: file, bytes: 3 }]), '--', 'see this'], env).split('\n')[0];
    assert.equal(F.lineOf(U).routed_session, W);
    assert.ok(wp.typed().includes(fs.realpathSync(file)) && !F.supPane.typed().includes(fs.realpathSync(file)), `in W's pane only: ${wp.typed().slice(-300)}`);
  });
  await t.test('S2k: a malformed session_threads ("no", 0) keeps routing on', () => {
    for (const v of ['no', 0]) {
      F.setting('session_threads', v);
      try { assert.equal(F.lineOf(F.say(tw.T, `still yours? ${v}`)).routed_session, W, String(v)); } finally { F.setting('session_threads', true); }
    }
  });
  await t.test("S2i: a chore-* artifact is never bound, even when a ticket of that name is live: its reply there is refused", () => {
    write(path.join(F.old, '.worktrees', CH, 'docs/devteam/project/artifacts/mock-c/index.html'), '<p>x</p>');
    const tc = F.newThread(JSON.stringify({ kind: 'artifact', slug: 'mock-c', at: CH }));
    const r = F.run(F.old, ['thread', 'reply', tc.T, 'mine?'], WORKER(CH));
    assert.match(`${r.err}${r.out}`, /this thread isn't about your work; send supervisor instead/);
  });
});
