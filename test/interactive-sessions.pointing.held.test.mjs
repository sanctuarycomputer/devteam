// IT-2, a busy session: a turn for it is held once, under the owner's floor and the pane's typing lock, and the
// owner's next turn releases the floor. In a file of its own (kit-2023): its step's 60 s waits (for
// the session's watcher, the say within the settle, a turn typed) fail by name inside the file's watchdog.
// Run with TMUX unset: the fixture has its own tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { J, until, heldOf, onFleet, pointingFixture, openThread } from './lib/pointing-fixture.mjs';

test('IT-2: turns held for a busy session', onFleet, async (t) => {
  const P = pointingFixture(t, 'it2-held');
  const { F, ok, typed, tmux, windowOf } = P;
  const T = openThread(P);
  // quiet past the session's silence (10 s), so it reads idle: only the owner's floor can hold the first turn below
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 11000);

  await t.test('a busy session: the turn is held once under the owner\'s floor; while someone\'s words are in its input box nothing is typed, not on the owner\'s next turn nor at 2 minutes, nor within the floor\'s settle; then each turn arrives alone', async () => {
    const w = windowOf(T);
    assert.ok(w, 'the session is live');
    const pane = tmux(['display', '-p', '-t', `=${w}`, '#{pane_id}']).stdout.trim();
    assert.match(pane, /^%\d+$/);
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const shown = () => tmux(['capture-pane', '-p', '-t', pane]).stdout;
    // the owner's key just now in the thread's Terminal: its floor, open, which holds the turn though the
    // prompt is still empty (stamped a little ahead, which holds up to 3 s more: the say's own time)
    tmux(['set-option', '-p', '-t', pane, '@devteam-owner-floor', `${Date.now() + 2500} open`]);
    const said = ok(['thread', 'say', T, '--', 'held under the floor']);
    assert.match(said, /held for this thread's agent/);
    // then someone's words at its prompt, not sent
    tmux(['send-keys', '-t', pane, '-l', 'half a line']);
    tmux(['set-option', '-p', '-t', pane, '@devteam-owner-floor', `${Date.now()} open`]);
    const { files, backdate } = heldOf(F, w);
    // the session's watcher has looked since, n turns held: it stamps its beat before each look, so with one live
    // watcher four new stamps hold a whole look. A say starts another only when the beat is over 5 s old or gone; with two
    // live, one that finds the other's claim stamps and looks at nothing, so four stamps may hold no whole look.
    // False when a turn was typed first, or after 60 s. each: run as it waits
    const beat = path.join(F.old, 'docs/devteam/run/session-watch', `session-${T}.beat`);
    const looked = (n, each = () => {}) => {
      const beats = new Set();
      const stamp = () => { try { beats.add(fs.statSync(beat).mtimeMs); } catch {} return beats.size; };
      stamp();
      until(() => { each(); return stamp() >= 5 || files().length !== n; }, 60000);
      return beats.size >= 5;
    };
    assert.equal(files().length, 1, `held once: ${files().join(', ')}`);
    wait(12000);
    assert.doesNotMatch(typed(), /held under the floor/, 'not typed while the floor holds');
    // the owner's next turn: both held still, the words in the box left where they are
    const next = ok(['thread', 'say', T, '--', 'the next turn']);
    assert.match(next, /someone's words are in its terminal's input box \(or it shows no box the kit can read\), not sent/, next);
    // and held past the 2 minutes (their files' names backdated): still nothing typed
    backdate();
    const since = looked(2);
    const both = files();
    assert.equal(both.length, 2, `both held: ${both.join(', ')}; typed: ${typed()}`);
    assert.ok(since, 'the watcher looked since, within 60 s');
    assert.doesNotMatch(typed(), /held under the floor|the next turn|half a line/, `nothing sent: ${typed()}`);
    assert.match(shown(), /half a line/, 'their words still in the box');
    // their words cleared, and a key just now (a fresh floor): within its settle, still nothing, at 2 minutes held
    // stamped before the C-u and again after it, as the gateway posts a key: stamped only after, the box reads empty
    // under a stale floor for a moment, and the session's watcher types the turns held past 2 minutes
    // each key reads the floor it finds and stamps it anew, in one tmux command: one found lifted is never hidden
    const found = [];
    const press = () => found.push(tmux(['display', '-p', '-t', pane, '#{@devteam-owner-floor}', ';', 'set-option', '-p', '-t', pane, '@devteam-owner-floor', `${Date.now() + 1500} open`]).stdout.trim());
    press();
    tmux(['send-keys', '-t', pane, 'C-u']);
    press();
    // and the owner's next turn within it lifts nothing either: a key pressed again and again while it is said and
    // until the watcher has looked, so the floor stays fresh however slow the machine
    const say = spawn(process.execPath, [path.join(F.old, 'docs/devteam/scripts/devteam.mjs'), 'thread', 'say', T, '--', 'within the settle'], { cwd: F.old, env: F.env({}), stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '', code = null;
    say.stderr.on('data', (d) => { err += d; });
    say.on('close', (c, sig) => { code = c ?? sig; });
    for (const end = Date.now() + 60000; code === null && Date.now() < end;) { press(); await new Promise((r) => setTimeout(r, 200)); }
    if (code === null) say.kill('SIGKILL');
    assert.equal(code, 0, `the turn said within the settle, within 60 s: ${err}`);
    const quiet = looked(3, press);
    press();
    assert.doesNotMatch(typed(), /held under the floor|the next turn|within the settle/, `nothing typed within the settle: ${typed()}`);
    assert.ok(found.every(Boolean), `the floor lifted by nothing within the settle: ${J(found)}`);
    assert.ok(quiet, 'the watcher looked within the settle, within 60 s');
    // then each turn, alone, in order
    assert.ok(until(() => /within the settle/.test(typed()), 60000), `typed: ${typed()}`);
    const lines = typed().split(/\r\n|\r|\n/).filter((l) => l.trim());
    assert.ok(lines.every((l) => !/half a line/.test(l)), `their words never sent: ${J(lines)}`);
    const mine = lines.filter((l) => /held under the floor|the next turn|within the settle/.test(l));
    assert.equal(mine.length, 3, J(lines));
    assert.ok(mine.every((l) => l.startsWith(`[devteam thread ${T} turn u-`)), `each turn alone: ${J(mine)}`);
    assert.match(mine[0], /held under the floor/);
    assert.equal(tmux(['display', '-p', '-t', pane, '#{@devteam-owner-floor}']).stdout.trim(), '', 'the floor released');
    // words in its box with no floor at all (typed in a terminal the kit doesn't watch): a turn is held, not
    // typed after them, until they are cleared; then it arrives alone
    // (the session quiet past the silence after them, so it reads idle: only the words in its box hold the turn)
    tmux(['send-keys', '-t', pane, '-l', 'other words']);
    wait(11000);
    assert.match(ok(['thread', 'say', T, '--', 'after their words']), /someone's words are in its terminal's input box/);
    wait(3000);
    assert.doesNotMatch(typed(), /after their words|other words/, `nothing sent: ${typed()}`);
    tmux(['send-keys', '-t', pane, 'C-u']);
    assert.ok(until(() => /after their words/.test(typed()), 60000), `typed: ${typed()}`);
    assert.ok(typed().split(/\r\n|\r|\n/).filter((l) => /after their words/.test(l)).every((l) => l.startsWith(`[devteam thread ${T} turn u-`) && !/other words/.test(l)), typed());
  });
});
