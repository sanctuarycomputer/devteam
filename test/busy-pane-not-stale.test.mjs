// A worker whose pane shows it at work (the agent CLI's "esc to interrupt") is never stale, as a
// planner already is (stale-planner reads paneBusy): backgroundWork() counts a working pane (PANE_WORKING) as work, so
// status, stale-worker and the goal moves read it as at work, and a goal behind it waits, not stalls.
// background_work_max_hours still caps it: past the cap a busy pane is stale, so a hung turn shows.
// A pane waiting on a prompt, a limit or another account is no work, whatever its footer says, and so
// is a dialog's bare "Esc to cancel" (PANE_BUSY reads it; PANE_WORKING does not).
// The real functions are loaded alone: a stand-in pane tail (the lines paneWaitingIn would have
// captured) and a stand-in tmux that always fails; no real tmux, no real agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(here, '..', 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const cut = (head) => { const i = SRC.indexOf(`\n${head}`); assert.ok(i > 0, head); const j = SRC.indexOf('\n}\n', i); return SRC.slice(i, j + 2); };
const line = (head) => { const i = SRC.indexOf(`\n${head}`); assert.ok(i > 0, head); return SRC.slice(i, SRC.indexOf('\n', i + 1)); };

const STALE_AFTER = 30; // stale_after_minutes' default
const S = { background_work_max_hours: 3 };
const BUSY = ['⏺ Running the touched tests', '✻ Cooking… (17m 2s · ↓ 4.1k tokens · esc to interrupt)', '❯'];
const IDLE = ['⏺ Done.', '❯', '? for shortcuts'];

function load() {
  const tmuxCalls = [];
  const ctx = vm.createContext({
    SETTINGS_DEFAULTS: { background_work_max_hours: 3 },
    loadSettings: () => S,
    paneTails: new Map(),
    paneWaits: new Map(),
    // a stand-in tmux that always fails: every call is logged and answers nothing
    sh: (cmd, args) => { tmuxCalls.push([cmd, ...args]); return null; },
  });
  vm.runInContext(`
    ${line('const PANE_BUSY')}
    ${line('const PANE_SHELL')}
    ${line('const PANE_WORKING')}
    ${line('const paneBusy')}
    ${line('const backgroundWorkProblem')}
    ${line('const copiedMove')}
    // what paneWaitingIn reads when tmux fails: no pane, so nothing more; a tail already read is kept
    function paneWaitingIn(window) { if (paneWaits.has(window)) return paneWaits.get(window); sh('tmux', ['capture-pane', '-p', '-t', window]); paneWaits.set(window, null); if (!paneTails.has(window)) paneTails.set(window, []); return null; }
    // what paneWorkCpu answers on Linux when tmux fails: the pane can't be resolved, so no process of its own
    function paneWorkCpu(window) { sh('tmux', ['display-message', '-p', '-t', window, '#{pane_pid}']); return false; }
    const bgWorkSeen = new Map();
    ${cut('function backgroundWorkHours(')}
    ${cut('function pastBackgroundCap(')}
    ${cut('function backgroundWork(')}
    ${cut('function rootStuck(')}
    ${cut('function waitMove(')}
    ;globalThis.K = { backgroundWork, rootStuck, waitMove, paneTails, paneWaits, bgWorkSeen };
  `, ctx);
  return { ...ctx.K, tmuxCalls };
}

// a worker's own move as the goal moves make it (T8: holder worker, words PHASE_WORDS[phase])
const WORDS = { build: 'Building', verify: 'Verifying', 'final-review': 'In final review' };
const workerMove = (id, phase) => ({ subject: `ticket:${id}`, move: phase, words: WORDS[phase], holder: 'worker', ref: null, title: id, since: '2026-12-13T02:00:00.000Z', command: null, covered_by: [], quiet: null, via: null, flag: null, rung: 0 });
// the goal moves' rule for a silent worker (stale.add: silent past stale_after_minutes and no backgroundWork),
// then its goal's line behind it (rootStuck, waitMove); the rule is copied here, so the first test pins its source
function goalBehind(K, id, phase, minutesSilent) {
  const stale = minutesSilent > STALE_AFTER && !K.backgroundWork(id, minutesSilent, S);
  const m = workerMove(id, phase);
  const ch = { ahead: new Set([id]), depth: 1, roots: new Map([[id, { id, m, stuck: K.rootStuck(m, stale) }]]) };
  return K.waitMove('goal:g1', 'Goal one', ch, { since: '2026-12-13T02:00:00.000Z' });
}

const read = (tail, wait = null) => { const K = load(); K.paneTails.set('kit-9-w', tail); K.paneWaits.set('kit-9-w', wait); return K; };

test('the goal moves still put a silent worker in stale only when backgroundWork finds nothing (the rule goalBehind copies)', () => {
  assert.ok(SRC.includes("w.minutes_silent > (s.stale_after_minutes ?? SETTINGS_DEFAULTS.stale_after_minutes) && !(sessionSuspended(id) && heldPending(suspendedHeldKey(id))) && !backgroundWork(id, w.minutes_silent, s)) stale.add(id);"));
  assert.ok(SRC.includes('ch.roots.set(d, { id: d, m, stuck: rootStuck(m, stale.has(d)) });'));
});

test('a worker silent 45 min whose pane is at work (esc to interrupt) is at work: no stale-worker finding, no STALE', () => {
  assert.ok(read(BUSY).backgroundWork('kit-9-w', 45, S));
});

for (const phase of ['build', 'verify', 'final-review']) {
  test(`a goal behind a worker in ${phase}, silent 45 min, its pane at work, waits: "Waiting behind", not "Stalled behind"`, () => {
    const g = goalBehind(read(BUSY), 'kit-9-w', phase, 45);
    assert.equal(g.words, `Waiting behind kit-9-w (${WORDS[phase].toLowerCase()}): 1 ticket ahead`);
    assert.equal(g.flag, 'waiting');
  });
}

test('the same worker with an idle pane is stale, and its goal stalls behind it (as before)', () => {
  const K = read(IDLE);
  assert.equal(K.backgroundWork('kit-9-w', 45, S), null);
  const g = goalBehind(K, 'kit-9-w', 'verify', 45);
  assert.equal(g.flag, 'stalled');
  assert.match(g.words, /^Stalled behind kit-9-w \(verifying\)/);
});

test('past background_work_max_hours a busy pane is stale as before: a hung turn still surfaces', () => {
  const K = read(BUSY);
  assert.equal(K.backgroundWork('kit-9-w', 3 * 60 + 1, S), null, 'past the cap');
  assert.ok(read(BUSY).backgroundWork('kit-9-w', 3 * 60, S), 'at the cap, still work');
  assert.equal(read(BUSY).backgroundWork('kit-9-w', 45, { background_work_max_hours: 0 }), null, '0 is off');
  assert.match(goalBehind(read(BUSY), 'kit-9-w', 'build', 3 * 60 + 1).words, /^Stalled behind kit-9-w \(building\)/);
});

test('a pane waiting on a prompt, a limit or another account is no work, whatever its footer says', () => {
  for (const wait of [{ kind: 'prompt', line: 'Do you want to proceed?' }, { kind: 'limit', line: 'resets at 4pm' }, { kind: 'account', line: 'Switch account?' }]) {
    assert.equal(read([...BUSY, 'Esc to cancel'], wait).backgroundWork('kit-9-w', 45, S), null, wait.kind);
  }
});

// dialogs whose footer PANE_BUSY reads as busy but paneWaitingIn reads no wait from: the agent is stopped
// at them, so a worker there is stale as before (test/pane-question.parse.test.mjs:84 and :109, and an
// ask-the-user menu)
const DIALOGS = {
  'a menu with hints': ['Pick', '❯ 1. a', '2. b', 'Esc to cancel', 'one', 'two'],
  'a dialog with no numbers': ['Artifact', "Claude wants to read someone else's artifact", '❯ Yes', 'No', 'Esc to cancel'],
  'an ask-the-user menu': ['Which approach?', '❯ 1. Keep it', '2. Change it', '3. Type something.', 'Enter to select · ↑/↓ to navigate · Esc to cancel'],
};
for (const [what, tail] of Object.entries(DIALOGS)) {
  test(`a worker stopped at ${what} ("Esc to cancel", no wait read) is no work: stale, its goal stalled`, () => {
    assert.equal(read(tail).backgroundWork('kit-9-w', 45, S), null);
    assert.match(goalBehind(read(tail), 'kit-9-w', 'build', 45).words, /^Stalled behind kit-9-w \(building\)/);
  });
}
