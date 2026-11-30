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
import { findings, fixture, memory, sleepMs, UNDER } from './lib/recovery-fixture.mjs';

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

// a planner's own request to the supervisor, unanswered: a planner's messages go to its monthly file
// in run/log (logFileFor), not its plan file, which only its branch holds
const plannerAsks = (F, feature) => {
  const by = `plan-${feature}`;
  fs.mkdirSync(path.join(F.root, 'docs/devteam/run/log'), { recursive: true });
  fs.appendFileSync(path.join(F.root, `docs/devteam/run/log/${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `m-20261101-000000001-${by}`, op: 'new', at: new Date().toISOString(), by, type: 'message', to: 'supervisor', kind: 'review-request', text: 'the plan is ready for review', re: null, sha: null, ticket: null })}\n`);
};
const settingRaw = (F, k, v) => {
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"project":', `"${k}": ${JSON.stringify(v)},\n  "project":`));
  execFileSync('sh', ['-c', 'git add -A && git -c user.email=t@t -c user.name=t commit -qm setting'], { cwd: F.root });
};

test('a suspended planner that waits on the supervisor is not planner-gone, keeps its slot, and is not woken past max_active_planners', { skip: !hasTmux }, () => {
  const F = fixture('suspend-planner');
  try {
    setting(F, 60);
    settingRaw(F, 'max_active_planners', 1);
    F.planner('pl1');
    plannerAsks(F, 'pl1');
    F.agent('plan-pl1', IDLE);
    idleOut();
    tick(F);
    const lines = suspended(F);
    assert.equal(lines.length, 1, `one suspended line: ${JSON.stringify(lines)}; its row: ${JSON.stringify(json(F.run(['dashboard-data']).stdout).planners)}`);
    assert.match(lines[0].what, /^suspended planner plan-pl1: idle at its prompt for \d+ min, waiting on the supervisor's reply to \S+; a line sent to it resumes it$/);
    assert.deepEqual(lines[0].refs, ['plan/pl1']);
    assert.ok(!F.windows().includes('plan-pl1'), 'its window closed');
    assert.ok(!findings(F).some((f) => ['planner-gone', 'stale-planner', 'agent-exited'].includes(f.kind) && f.subject === 'plan-pl1'), 'no finding calls it gone');
    // it keeps its planner slot: a goal that needs planning is not offered to a new planner while
    // the one slot is the suspended planner's
    const origin = F.run(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goal came from']).stdout.split('\n')[0].trim();
    const goal = F.run(['goal', 'add', '--title', 'Tidy', '--outcome', 'tidy', '--measure', 'untidy files', '--target', '0', '--unit', 'files', '--direction', 'down', '--source', 'prod', '--check', 'echo 3', '--non-goals', 'none', '--preconditions', 'a', '--from', origin]);
    assert.equal(goal.status, 0, goal.stderr);
    // fully defined: a priority, a baseline reading and a milestone, so it waits for a planner
    const G = goal.stdout.trim();
    assert.equal(F.run(['goal', 'reading', G, '--run']).status, 0);
    assert.equal(F.run(['goal', 'set', G, '--priority', '1', '--milestones', JSON.stringify([{ title: 'Tidy', target: 0, preconditions: [1], tickets: 2 }])]).status, 0);
    const kinds = json(F.run(['metrics', '--json'], UNDER(F)).stdout).findings.map((f) => f.kind);
    assert.ok(!kinds.includes('idle-planning'), `the slot is taken: ${JSON.stringify(kinds)}`);
    // another planner started meanwhile fills the one slot: a line for the suspended one waits
    F.planner('pl2');
    F.agent('plan-pl2', BUSY);
    F.run(['send', 'plan-pl1', 'reviewed: carry on', '--kind', 'ruling']);
    const said = tick(F);
    assert.doesNotMatch(said, /resumed plan-pl1/, `past max_active_planners: not woken (${said})`);
    assert.match(said, /1 suspended session with a line held waits to be resumed/);
    assert.ok(!F.windows().includes('plan-pl1'));
  } finally { F.done(); }
});

// the held lines for a session's window, as files
const heldFor = (F, name) => { const d = path.join(F.root, 'docs/devteam/run/held', encodeURIComponent(`${F.session}:${name}`)); try { return fs.readdirSync(d).filter((n) => n.endsWith('.json')).map((n) => path.join(d, n)); } catch { return []; } };
// a held line made older: its file's name begins with the time it was held
const ageHeld = (F, name, ms) => { for (const f of heldFor(F, name)) fs.renameSync(f, path.join(path.dirname(f), `${String(Number(path.basename(f).slice(0, 15)) - ms).padStart(15, '0')}${path.basename(f).slice(15)}`)); };

test('a fleet park wakes a suspended worker with --force to obey its park ruling; fleet status lists it NOT PARKED, suspended, until then', { skip: !hasTmux }, async () => {
  const F = fixture('suspend-park', { resume: `${process.execPath} ${WAKE}` });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    const parked = F.run(['fleet', 'park', '--reason', 'a move']);
    assert.equal(parked.status, 0, parked.stderr);
    assert.match(parked.stdout, /told demo-01-a to commit, push, write a handoff and park/);
    assert.match(parked.stderr, /recorded and held: demo-01-a's session is suspended/);
    assert.match(F.run(['fleet', 'status', '--no-fetch']).stdout, /demo-01-a\s+NOT PARKED \(awaiting-word, suspended\)/);
    const said = tick(F);
    assert.match(said, /resumed demo-01-a: it was suspended and a line is held for it, the park ruling its hold sent it \(--force\)/);
    assert.ok(acts(F).some((a) => /^resumed worker demo-01-a in .* while its goal is parked, with --force/.test(a.what)), 'the resume says it went past the hold');
    assert.deepEqual(F.state().restart_gave_up, []);
    assert.deepEqual(F.state().wake_refused, {});
    await until(() => { tick(F, 3600000); return keysOf('demo-01-a').includes('Park: the fleet is parked'); }, 'the park ruling is typed into it');
    assert.ok(!findings(F).some((f) => f.kind === 'suspended-not-woken'), 'nothing left waiting');
  } finally { F.done(); }
});

test('under a park with no ruling sent it stays down; a held line kept past a day; a wait past 30 minutes or a refused resume is suspended-not-woken', { skip: !hasTmux }, async () => {
  const F = fixture('suspend-noruling');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    // the owner's park: the supervisor is nudged to send the rulings, and none is sent yet
    const parked = F.run(['fleet', 'park', '--owner', '--reason', 'a pause'], { DEVTEAM_ROLE: '' });
    assert.equal(parked.status, 0, parked.stderr);
    F.run(['send', 'demo-01-a', 'a note', '--kind', 'info']);
    assert.equal(heldFor(F, 'demo-01-a').length, 1, 'held for it');
    ageHeld(F, 'demo-01-a', 25 * 3600000);
    const said = tick(F);
    assert.doesNotMatch(said, /resumed demo-01-a/, 'a hold with no ruling: not woken');
    assert.deepEqual(F.relaunched(), []);
    assert.equal(heldFor(F, 'demo-01-a').length, 1, 'a day old and still held: it is what would wake it');
    const f = findings(F).find((x) => x.kind === 'suspended-not-woken' && x.subject === 'demo-01-a');
    assert.ok(f, `a finding: ${JSON.stringify(findings(F).map((x) => x.kind))}`);
    assert.match(f.detail ?? f.text ?? JSON.stringify(f), /no park ruling was sent to it/);
  } finally { F.done(); }
});

test('a resume that is refused is a finding at once, and kept until one goes through', { skip: !hasTmux }, () => {
  const F = fixture('suspend-refused-wake');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    // its worktree turned into a file: every resume of it fails
    const wt = path.join(F.root, '.worktrees', 'demo-01-a');
    fs.rmSync(wt, { recursive: true, force: true });
    fs.writeFileSync(wt, 'not a worktree\n');
    const said = tick(F);
    assert.match(said, /could not resume demo-01-a, suspended with a line held for it: /);
    const why = F.state().wake_refused['demo-01-a'];
    assert.ok(why, `the refusal is kept: ${JSON.stringify(F.state())}`);
    tick(F); // not due again for 10 minutes: the refusal stays
    assert.equal(F.state().wake_refused['demo-01-a'], why);
    const f = findings(F).find((x) => x.kind === 'suspended-not-woken' && x.subject === 'demo-01-a');
    assert.ok(f, 'a finding at once');
    assert.equal(f.severity, 'high');
    assert.match(JSON.stringify(f), /its resume was refused/);
  } finally { F.done(); }
});

test('at the memory ceiling a line held for a suspended session waits, and is typed once there is room', { skip: !hasTmux }, async () => {
  const F = fixture('suspend-full', { resume: `${process.execPath} ${WAKE}` });
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    const said = F.tick({ ...memory(F, 0.5), DEVTEAM_SUSPEND_IDLE_MS: String(IDLE_MS) });
    assert.doesNotMatch(said, /resumed demo-01-a/, 'at the ceiling: not woken');
    assert.match(said, /1 suspended session with a line held waits to be resumed/);
    assert.ok(!F.windows().includes('demo-01-a'));
    assert.equal(F.state().wake_waiting, 1);
    ageHeld(F, 'demo-01-a', 40 * 60000);
    const f = json(F.run(['metrics', '--json'], memory(F, 0.5)).stdout).findings.find((x) => x.kind === 'suspended-not-woken');
    assert.ok(f, 'waited 40 minutes: a finding');
    assert.match(JSON.stringify(f), /memory/);
    assert.match(tick(F), /resumed demo-01-a: it was suspended and a line is held for it/);
    await until(() => { tick(F, 3600000); return keysOf('demo-01-a').includes('the word: go ahead'); }, 'the held line is typed once it is back');
  } finally { F.done(); }
});

test('a line the kit typed into the pane a moment ago keeps its window, though the pane still reads idle', { skip: !hasTmux }, () => {
  const F = fixture('suspend-typed');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    // what typeNow records right after its keys, before the agent echoes anything
    const sent = path.join(F.root, 'docs/devteam/run/sent');
    fs.mkdirSync(sent, { recursive: true });
    fs.writeFileSync(path.join(sent, `${encodeURIComponent(`${F.session}:demo-01-a`)}.json`), JSON.stringify({ text: '[devteam ruling m-1 from supervisor] go', at: new Date().toISOString() }));
    tick(F);
    assert.equal(suspended(F).length, 0, 'just typed into: not suspended');
    assert.ok(F.windows().includes('demo-01-a'));
  } finally { F.done(); }
});

// a worker that has waited on the supervisor's word for three hours, its window open
const longWaiting = (F, id) => {
  const at = new Date(Date.now() - 3 * 3600000).toISOString();
  F.worker(id, { started: false, at });
  F.logLine(id, { type: 'phase', from: null, to: 'starting' }, at);
  F.logLine(id, { type: 'phase', from: 'starting', to: 'awaiting-word' }, at);
  return F.agent(id, IDLE);
};

test('a suspended session waiting on the supervisor still counts as running: no fleet-idle once it is suspended', { skip: !hasTmux }, () => {
  const F = fixture('suspend-fleet-idle');
  try {
    setting(F, 60);
    longWaiting(F, 'demo-01-a');
    idleOut();
    const kinds = () => json(F.run(['metrics', '--json'], UNDER(F)).stdout).findings.map((f) => f.kind);
    assert.ok(!kinds().includes('fleet-idle'), 'its window open: a wait on the supervisor, not an idle fleet');
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    assert.ok(!kinds().includes('fleet-idle'), `suspended, still waiting on the supervisor: ${JSON.stringify(kinds())}`);
  } finally { F.done(); }
});

test('stale-worker on a suspended session: said while no line is held to wake it, quiet once one is', { skip: !hasTmux }, () => {
  const F = fixture('suspend-stale');
  try {
    setting(F, 60);
    longWaiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    // the word came some other way and it is back in build, silent an hour, with nothing sent to it
    F.logLine('demo-01-a', { type: 'phase', from: 'awaiting-word', to: 'build' }, new Date(Date.now() - 3600000).toISOString());
    const stale = () => findings(F).find((f) => f.kind === 'stale-worker' && f.subject === 'demo-01-a');
    assert.match(JSON.stringify(stale() ?? null), /it is suspended with no line held to wake it/);
    // its move: a line resumes it, not a resume by hand
    const move = F.run(['moves']).stdout.split('\n').find((l) => l.includes('demo-01-a') || l.includes('Send it its next step'));
    assert.match(F.run(['moves']).stdout, /Send it its next step \(suspended: the line you send resumes it\)/, move);
    assert.doesNotMatch(F.run(['moves']).stdout, /Resume the worker/);
    F.run(['send', 'demo-01-a', 'carry on']);
    assert.equal(stale(), undefined, 'a line held for it wakes it: not stale');
  } finally { F.done(); }
});

test('a suspend is not one of the supervisor\'s own calls: the autonomy score does not count it', { skip: !hasTmux }, () => {
  const F = fixture('suspend-calls');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    const alone = () => { const d = json(F.run(['dashboard-data']).stdout); return d.autonomy.decisions.this_week.alone; };
    const before = alone();
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    assert.equal(alone(), before, 'decided alone: unchanged by the tick\'s suspend');
  } finally { F.done(); }
});

test('a suspended session whose worktree is gone is ended, its held line let go and said in the log; a later line is not promised a resume', { skip: !hasTmux }, () => {
  const F = fixture('suspend-no-worktree');
  try {
    setting(F, 60);
    waiting(F, 'demo-01-a');
    idleOut();
    tick(F);
    assert.equal(suspended(F).length, 1, 'suspended');
    F.run(['send', 'demo-01-a', 'the word: go ahead', '--kind', 'ruling']);
    assert.equal(heldFor(F, 'demo-01-a').length, 1);
    fs.rmSync(path.join(F.root, '.worktrees', 'demo-01-a'), { recursive: true, force: true });
    const said = tick(F);
    assert.match(said, /ended demo-01-a: it was suspended and its worktree is gone/);
    assert.ok(acts(F).some((a) => /^ended worker demo-01-a: suspended, and its worktree is gone/.test(a.what)), 'one ended act');
    assert.equal(heldFor(F, 'demo-01-a').length, 0, 'its held line let go');
    const dropped = json(F.run(['log', '--type', 'observation', '--json']).stdout).filter((o) => o.kind === 'held-dropped');
    assert.match(JSON.stringify(dropped), /the word: go ahead/);
    assert.deepEqual(F.relaunched(), []);
    assert.doesNotMatch(F.run(['status']).stdout, /suspended:/);
    assert.ok(!findings(F).some((f) => f.kind === 'suspended-not-woken'));
    const again = F.run(['send', 'demo-01-a', 'are you there']);
    assert.doesNotMatch(again.stderr, /session is suspended/);
    assert.match(again.stderr, /not delivered/);
  } finally { F.done(); }
});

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
