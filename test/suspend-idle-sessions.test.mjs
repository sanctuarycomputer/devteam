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
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { findings, fixture, sleepMs, UNDER } from './lib/recovery-fixture.mjs';

const RULE = '─'.repeat(60);
const FOOT = '  ⏵⏵ bypass permissions on (shift+tab to cycle)';
// an agent idle at an empty input box, as Claude Code draws it
const IDLE = ['● Sent the review request; waiting for the word.', '', RULE, '❯ ', RULE, FOOT];
const BUSY = ['✶ Sprouting… (1m 29s · thinking)', '', RULE, '❯ ', RULE, `${FOOT} · esc to interrupt`];
const DRAFT = ['● Waiting.', '', RULE, '❯ half a thought', RULE, FOOT];
const SHELL = ['● Waiting on the test run.', '', RULE, '❯ ', RULE, `${FOOT} · 1 shell`];

// what a resumed session runs here: it draws an idle input box, says where it started and keeps its keys
const AUX = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-suspend-'));
process.on('exit', () => fs.rmSync(AUX, { recursive: true, force: true }));
const WAKE = path.join(AUX, 'wake.cjs');
write(WAKE, `const fs=require('fs');const path=require('path');const n=path.basename(process.cwd());console.log(${JSON.stringify(IDLE)}.join('\\n'));fs.appendFileSync(${JSON.stringify(path.join(AUX, 'woken.log'))},n+'\\n');process.stdin.setRawMode(true);process.stdin.on('data',(d)=>fs.appendFileSync(path.join(${JSON.stringify(AUX)},n+'.keys'),d));setInterval(()=>{},1000);`);
const keysOf = (name) => { try { return fs.readFileSync(path.join(AUX, `${name}.keys`), 'utf8'); } catch { return ''; } };

const acts = (F) => json(F.run(['log', '--type', 'act', '--json']).stdout).filter((a) => a.class === 'worker-slots');
const suspended = (F) => acts(F).filter((a) => String(a.what).startsWith('suspended '));
const setting = (F, v) => {
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"project":', `"suspend_idle_minutes": ${JSON.stringify(v)},\n  "project":`));
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm suspend'], { cwd: F.root });
};
// the tick with the idle time a test waits out, on a machine with room
const IDLE_MS = 2000;
const tick = (F, ms = IDLE_MS) => F.tick({ ...UNDER(F), DEVTEAM_SUSPEND_IDLE_MS: String(ms) });
// a worker that waits for the word, idle at its prompt
const waiting = (F, id, shown = IDLE, opts) => { F.worker(id); F.logLine(id, { type: 'phase', from: 'starting', to: 'awaiting-word' }); return F.agent(id, shown, null, opts); };
// past the idle time: tmux keeps a window's last output to the second
const idleOut = () => sleepMs(IDLE_MS + 1500);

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
    assert.equal(fs.readFileSync(path.join(AUX, 'woken.log'), 'utf8'), 'demo-01-a\n', 'in its own worktree');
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

test('a suspended planner that waits on the supervisor is not planner-gone', { skip: !hasTmux }, () => {
  const F = fixture('suspend-planner');
  try {
    setting(F, 60);
    F.planner('pl1');
    // its own request to the supervisor, unanswered (a message's id is m-…, which the fixture's logLine doesn't write)
    fs.appendFileSync(path.join(F.root, 'docs/devteam/run/log/plan-pl1.jsonl'), `${JSON.stringify({ v: 1, id: 'm-20261101-000000001-plan-pl1', op: 'new', at: new Date().toISOString(), by: 'plan-pl1', type: 'message', to: 'supervisor', kind: 'review-request', text: 'the plan is ready for review', re: null, sha: null, ticket: null })}\n`);
    F.agent('plan-pl1', IDLE);
    idleOut();
    tick(F);
    const lines = suspended(F);
    assert.equal(lines.length, 1, `one suspended line: ${JSON.stringify(lines)}; its row: ${JSON.stringify(json(F.run(['dashboard-data']).stdout).planners)}`);
    assert.match(lines[0].what, /^suspended planner plan-pl1: idle at its prompt for \d+ min, waiting on the supervisor's reply to \S+; a line sent to it resumes it$/);
    assert.deepEqual(lines[0].refs, ['plan/pl1']);
    assert.ok(!F.windows().includes('plan-pl1'), 'its window closed');
    assert.ok(!findings(F).some((f) => ['planner-gone', 'stale-planner', 'agent-exited'].includes(f.kind) && f.subject === 'plan-pl1'), 'no finding calls it gone');
  } finally { F.done(); }
});
