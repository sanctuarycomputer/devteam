import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { hasTmux, json } from './lib/kit.mjs';
import { fixture, sleepMs } from './lib/recovery-fixture.mjs';
import { IDLE, WAKE, acts, ageHeld, heldFor, idleOut, setting, suspended, tick, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';

test('a park lifted before the wake: its held park ruling is let go and the session stays down', { skip: !hasTmux }, () => {
  const F = fixture('suspend-unpark');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    assert.equal(F.run(['fleet', 'park', '--reason', 'a pause']).status, 0);
    assert.equal(heldFor(F, 'demo-01-a').length, 1, 'the park ruling is held for it');
    const un = F.run(['fleet', 'unpark']);
    assert.equal(un.status, 0, un.stderr);
    const said = tick(F);
    assert.doesNotMatch(said, /resumed demo-01-a/, 'not woken to park for nothing');
    assert.deepEqual(F.relaunched(), []);
    assert.equal(heldFor(F, 'demo-01-a').length, 0, 'the stale ruling let go');
    const dropped = json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'held-dropped');
    assert.match(JSON.stringify(dropped), /the park it carried was lifted before the session woke/);
  } finally { F.done(); }
});

test('a held ticket\'s suspended session stays down with its line held, and wakes once released', { skip: !hasTmux }, () => {
  const F = fixture('suspend-held-ticket', { resume: `${process.execPath} ${WAKE}` });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    F.logLine('supervisor', { type: 'ticket', op: 'set', id: 'demo-01-a', held: 'waiting on the vendor', held_for: [], held_until: null });
    F.run(['send', 'demo-01-a', 'a note', '--kind', 'info']);
    const said = tick(F);
    assert.doesNotMatch(said, /resumed demo-01-a/, 'held: not woken');
    assert.equal(heldFor(F, 'demo-01-a').length, 1, 'its line still held');
    F.logLine('supervisor', { type: 'ticket', op: 'set', id: 'demo-01-a', held: null, held_for: null, held_until: null });
    assert.match(tick(F), /resumed demo-01-a: it was suspended and a line is held for it/);
  } finally { F.done(); }
});

test('a ticket merged while its worker is suspended: the merge line is held and wakes it to log done; a superseded one is ended', { skip: !hasTmux }, () => {
  const F = fixture('suspend-merged', { resume: `${process.execPath} ${WAKE}` });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    waiting(F, 'demo-02-b');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 2, 'both suspended');
    // demo-01-a lands on main (mergeShaFor reads its subject); demo-02-b is superseded by it
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'demo-01-a: landed'], { cwd: F.root });
    F.logLine('supervisor', { type: 'ticket', op: 'set', id: 'demo-02-b', superseded_by: 'demo-01-a' });
    const sent = F.run(['send', 'demo-01-a', 'merged: log phase done and exit', '--kind', 'ruling']);
    assert.match(sent.stderr, /recorded and held: demo-01-a's session is suspended/, 'merged is resumable: held, not "not delivered"');
    const said = tick(F);
    assert.match(said, /resumed demo-01-a: it was suspended and a line is held for it/);
    assert.ok(!acts(F).some((a) => /^ended worker demo-01-a/.test(a.what)), 'the merged one is not ended');
    assert.match(said, /ended demo-02-b: it was suspended and its ticket is superseded by demo-01-a/);
  } finally { F.done(); }
});

test('never suspended: a session ended whose window stayed open, a held ticket, an old-style drain, the last window of the tmux session', { skip: !hasTmux }, () => {
  const F = fixture('suspend-held-kinds');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-ended');
    F.logLine('supervisor', { type: 'act', class: 'worker-slots', what: 'ended worker demo-01-ended', refs: ['demo-01-ended'], reversible: true });
    F.worker('demo-02-held', { extra: { held: 'waiting on the vendor' } });
    F.logLine('demo-02-held', { type: 'phase', from: 'starting', to: 'awaiting-word' });
    F.agent('demo-02-held', IDLE);
    waiting(F, 'demo-03-drained');
    F.logLine('supervisor', { type: 'act', class: 'drain', what: 'drained the fleet on host: moving', refs: [], reversible: true });
    idleOut();
    tick(F);
    assert.deepEqual(suspended(F).map((a) => a.what), [], 'nothing suspended');
    for (const w of ['demo-01-ended', 'demo-02-held', 'demo-03-drained']) assert.ok(F.windows().includes(w), `${w} keeps its window`);
    // the drain lifted: the drained one goes, the ended and the held ones still never
    F.logLine('supervisor', { type: 'act', class: 'undrain', what: 'undrained the fleet', refs: [], reversible: true });
    tick(F);
    assert.deepEqual(suspended(F).map((a) => a.refs[0]), ['demo-03-drained'], 'only the one no longer drained');
    assert.ok(F.windows().includes('demo-01-ended') && F.windows().includes('demo-02-held'));
    // a waiting worker whose window is the tmux session's last: its suspend would end the session
    waiting(F, 'demo-04-last');
    for (const w of F.windows().filter((x) => x !== 'demo-04-last')) execFileSync('tmux', ['kill-window', '-t', `=${F.session}:${w}`]);
    idleOut();
    tick(F);
    assert.ok(!suspended(F).some((a) => a.refs[0] === 'demo-04-last'), 'the last window is not suspended');
    assert.deepEqual(F.windows(), ['demo-04-last'], 'the tmux session lives on');
  } finally { F.done(); }
});

test('a line held for a session whose wake left no agent running is kept past ten minutes, not dropped', { skip: !hasTmux }, () => {
  const F = fixture('suspend-wake-dead', { resume: 'true' });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    assert.match(tick(F), /resumed demo-01-a/);
    sleepMs(1500);
    ageHeld(F, 'demo-01-a', 15 * 60000);
    tick(F, 3600000);
    assert.equal(heldFor(F, 'demo-01-a').length, 1, 'its agent is not up: the line waits for it');
    const dropped = json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'held-dropped');
    assert.deepEqual(dropped, []);
  } finally { F.done(); }
});
