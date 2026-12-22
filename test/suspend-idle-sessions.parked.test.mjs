import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, until } from './lib/kit.mjs';
import { findings, fixture, memory, UNDER } from './lib/recovery-fixture.mjs';
import { BUSY, IDLE, IDLE_MS, WAKE, acts, ageHeld, heldFor, idleOut, keysOf, setting, suspended, tick, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';
import { cliRead } from './lib/cli-source.mjs';

// a planner's own request to the supervisor, unanswered: a planner's messages go to its monthly file
// in run/log (logFileFor), not its plan file, which only its branch holds
const plannerAsks = (F, feature) => {
  const by = `plan-${feature}`;
  fs.mkdirSync(path.join(F.root, 'docs/devteam/run/log'), { recursive: true });
  fs.appendFileSync(path.join(F.root, `docs/devteam/run/log/${by}-${new Date().toISOString().slice(0, 7)}.jsonl`), `${JSON.stringify({ v: 1, id: `m-20261101-000000001-${by}`, op: 'new', at: new Date().toISOString(), by, type: 'message', to: 'supervisor', kind: 'review-request', text: 'the plan is ready for review', re: null, sha: null, ticket: null })}\n`);
};
const settingRaw = (F, k, v) => {
  const sf = path.join(F.root, 'docs/devteam/project/settings.md');
  fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"project":', `"${k}": ${JSON.stringify(v)},\n  "project":`));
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
