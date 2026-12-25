// suspend_idle_minutes: with it set, accounts-tick suspends a worker or planner that has sat idle at
// an empty prompt that long while the log names what it waits on: one worker-slots act, "suspended
// <role> <name>: …", then its own window closes; its worktree stays, and it is neither ended nor
// gone. Off by default. Never one at work, with words half typed, with a background shell or a
// process of its own, that waits on nothing the log names, that is done, or that the kit did not
// launch. A line sent to a suspended session is held for it, the next tick resumes it and the one
// after types the line; a restart of the machine brings back no suspended session on its own.
// Stand-in agents and a throwaway tmux server throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, until, write } from './lib/kit.mjs';
import { findings, fixture, sleepMs, UNDER } from './lib/recovery-fixture.mjs';
import { AUX, BUSY, FOOT, IDLE, RULE, WAKE, acts, idleOut, keysOf, setting, suspended, tick, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';
import { cliRead } from './lib/cli-source.mjs';

const DRAFT = ['● Waiting.', '', RULE, '❯ half a thought', RULE, FOOT];
const SHELL = ['● Waiting on the test run.', '', RULE, '❯ ', RULE, `${FOOT} · 1 shell`];

test('off by default: an idle, waiting session keeps its window; a value validate refuses suspends nothing either', { skip: !hasTmux }, () => {
  const F = fixture('suspend-off');
  try {
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.ok(F.windows().includes('demo-01-a'), 'no setting: its window stays');
    assert.equal(suspended(F).length, 0);
    setting(F, 5);
    assert.match(`${F.run(['validate']).stdout}\n${F.run(['validate']).stderr}`, /settings\.suspend_idle_minutes is 5: .*a whole number from 60 to 1440, or null for never/);
    tick(F);
    assert.ok(F.windows().includes('demo-01-a'), 'a refused value: its window stays');
    assert.equal(suspended(F).length, 0);
  } finally { F.done(); }
});

test('an idle, waiting worker is suspended: one act naming the ticket, then its own window closes; its worktree stays and it is not ended', { skip: !hasTmux }, () => {
  const F = fixture('suspend-worker');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    waiting(F, 'demo-02-b', BUSY);
    assert.doesNotMatch(`${F.run(['validate']).stdout}\n${F.run(['validate']).stderr}`, /suspend_idle_minutes/, 'a valid value passes');
    // not idle for long enough yet: the setting's own minutes, with no stand-in
    F.tick(UNDER(F));
    assert.ok(F.windows().includes('demo-01-a'), 'idle for seconds, not 60 minutes: it stays');
    idleOut();
    const said = tick(F);
    assert.match(said, /suspended demo-01-a: idle at its prompt past suspend_idle_minutes/);
    const lines = suspended(F);
    assert.equal(lines.length, 1, `one suspended line: ${JSON.stringify(lines)}`);
    assert.match(lines[0].what, /^suspended worker demo-01-a: idle at its prompt for \d+ min, waiting on the supervisor's word; a line sent to it resumes it$/);
    assert.deepEqual(lines[0].refs, ['demo-01-a']);
    assert.ok(!F.windows().includes('demo-01-a'), 'its window closed');
    assert.ok(F.windows().includes('demo-02-b'), 'one at work stays');
    assert.ok(fs.existsSync(path.join(F.root, '.worktrees', 'demo-01-a')), 'its worktree stays');
    assert.ok(!acts(F).some((a) => String(a.what).startsWith('ended ')), 'suspended is not ended');
    assert.match(F.run(['status']).stdout, /demo-01-a.*\[suspended: a line sent to it resumes it\]/);
    // its next move asks for the word only: the line sent resumes it, so no resume by hand
    const move = F.run(['moves']).stdout.split('\n').find((l) => l.includes('Give the word'));
    assert.match(move ?? '', /it is suspended, and the line you send resumes it/);
    assert.doesNotMatch(move ?? '', /resume it first/);
    assert.ok(!findings(F).some((f) => ['agent-exited', 'stale-worker'].includes(f.kind) && f.subject === 'demo-01-a'), 'no finding calls it exited or stale');
    tick(F);
    assert.equal(suspended(F).length, 1, 'no second line for a session already suspended');
  } finally { F.done(); }
});

test('never suspended: words half typed, a background shell, a process of its own, a wait the log does not name, done, no restart left for its wake, a window the kit did not launch', { skip: !hasTmux }, () => {
  const F = fixture('suspend-refused');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-draft', DRAFT);
    waiting(F, 'demo-02-shell', SHELL);
    // sleep is started by the pane's shell before it becomes the agent, so it is the agent's child
    waiting(F, 'demo-03-child', IDLE, { prefix: 'sleep 300 & exec ' });
    F.worker('demo-04-build');
    F.logLine('demo-04-build', { type: 'phase', from: 'starting', to: 'build' });
    F.agent('demo-04-build', IDLE);
    F.worker('demo-05-done');
    F.logLine('demo-05-done', { type: 'phase', from: 'build', to: 'done' });
    F.agent('demo-05-done', IDLE);
    waiting(F, 'demo-06-spent');
    write(F.restartsFile, JSON.stringify({ 'demo-06-spent': [Date.now() - 3600000, Date.now() - 1800000] }));
    // a window named like a session but started outside its worktree, and the responder's
    F.worker('demo-07-other');
    F.logLine('demo-07-other', { type: 'phase', from: 'starting', to: 'awaiting-word' });
    F.agent('demo-07-other', IDLE, F.root);
    F.agent('responder', IDLE, F.root);
    idleOut();
    tick(F);
    assert.deepEqual(suspended(F).map((a) => a.what), [], 'nothing suspended');
    for (const w of ['demo-01-draft', 'demo-02-shell', 'demo-03-child', 'demo-04-build', 'demo-05-done', 'demo-06-spent', 'demo-07-other', 'responder']) assert.ok(F.windows().includes(w), `${w} keeps its window`);
  } finally { F.done(); }
});

test('a line sent to a suspended session is held for it, the next tick resumes it on its conversation, and the one after types the line', { skip: !hasTmux }, async () => {
  const F = fixture('suspend-wake', { resume: `${process.execPath} ${WAKE}` });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.ok(!F.windows().includes('demo-01-a'), 'suspended');
    const sent = F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    assert.equal(sent.status, 0, sent.stderr);
    assert.match(sent.stderr, /recorded and held: demo-01-a's session is suspended .*The next accounts-tick resumes it/);
    assert.doesNotMatch(sent.stderr, /not delivered/);
    const said = tick(F);
    assert.match(said, /resumed demo-01-a: it was suspended and a line is held for it/);
    await until(() => fs.existsSync(path.join(AUX, 'woken.log')), 'its agent started again');
    assert.equal(cliRead(fs.readFileSync, fs, path.join(AUX, 'woken.log'), 'utf8'), 'demo-01-a\n', 'in its own worktree');
    assert.ok(F.windows().includes('demo-01-a'), 'its window is back');
    assert.ok(acts(F).some((a) => /^resumed worker demo-01-a in /.test(a.what)), 'the resume is its record');
    assert.doesNotMatch(F.run(['status']).stdout, /suspended:/, 'no longer suspended');
    // the tick that woke it types nothing into an agent still coming up; the next one does
    await until(() => { tick(F, 3600000); return keysOf('demo-01-a').includes('the word: go ahead'); }, 'the held line is typed into the resumed session');
    assert.match(keysOf('demo-01-a'), /\[devteam ruling m-\S+ from supervisor\] the word: go ahead/);
    assert.equal(suspended(F).length, 1, 'awake and just spoken to: not suspended again');
  } finally { F.done(); }
});

test('a restart of the machine brings back no suspended session; one with a line held for it comes back', { skip: !hasTmux }, async () => {
  const F = fixture('suspend-reboot');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    waiting(F, 'demo-02-b');
    idleOut();
    tick(F);
    assert.deepEqual(suspended(F).map((a) => a.refs[0]).sort(), ['demo-01-a', 'demo-02-b']);
    F.killSession();
    tick(F);
    sleepMs(1000);
    assert.deepEqual(F.relaunched(), [], 'neither is relaunched for the restart');
    assert.deepEqual(F.state().restart_gave_up, []);
    F.run(['send', 'demo-02-b', 'carry on']);
    tick(F);
    await until(() => F.relaunched().length === 1, 'the one spoken to is resumed');
    assert.deepEqual(F.relaunched(), ['demo-02-b']);
  } finally { F.done(); }
});
