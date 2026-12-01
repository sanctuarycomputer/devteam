// Upkeep is never paused (the owner's ruling, 2026-11-30; constitution §3): `goal hold upkeep` takes
// only run, and the dashboard offers no Drain or Park for it (one sent anyway is refused, saying why); a park or drain of Upkeep already in the
// log is ignored on read (an old fleet pause on it reads as a pause, and an old undo never strands it); a fleet park or drain that is a pause leaves Upkeep running (its
// duties keep their schedule) while the fleet still reads as parked; only a move (--move) holds it, and
// fleet status won't say "ready to move" while it runs. Undoing the move puts it back to running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PORTS, bareProject, dashboardOnFreePort, json, line, monoFixture } from './lib/kit.mjs';
import { cleanup } from './lib/chrome.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const RULING = /Upkeep is never paused: the owner ruled on 2026-11-30/;

function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  const owner = (args) => ok(old, [...args, '--owner']);
  const upkeep = () => json(ok(old, ['goal', 'show', 'upkeep', '--json']));
  const mode = (id) => (id === 'upkeep' ? upkeep().hold_view.mode : json(ok(old, ['goal', 'show', id, '--json'])).hold_view?.mode ?? json(ok(old, ['goal', 'show', id, '--json'])).hold?.mode ?? 'run');
  const status = () => run(old, ['fleet', 'status', '--no-fetch'], SUP);
  return { ...F, G, lines, owner, upkeep, mode, status, logDir };
}

test('goal hold upkeep: drain and park are refused citing the owner\'s ruling; run is taken', () => {
  const F = setup('refuse');
  const { old, run, ok } = F;
  try {
    const before = F.lines().length;
    for (const [args, role] of [[['goal', 'hold', 'upkeep', 'park', '--owner', '--reason', 'a quiet week'], {}], [['goal', 'hold', 'upkeep', 'drain', '--owner'], {}], [['goal', 'hold', 'upkeep', 'drain', '--reason', 'quiet'], SUP]]) {
      const r = run(old, args, role);
      assert.notEqual(r.status, 0, `${args.join(' ')} is refused`);
      assert.match(r.err, RULING, `${args.join(' ')}: ${r.err}`);
    }
    assert.equal(F.lines().length, before, 'nothing written');
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    assert.equal(F.mode('upkeep'), 'run');
  } finally { F.done(); }
});

test('an Upkeep park or drain already in the log is ignored on read', () => {
  const F = setup('old-lines');
  const { old, ok } = F;
  try {
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']); // makes Upkeep's line
    const U = F.upkeep().id;
    const at = (ms) => new Date(Date.now() + ms).toISOString();
    const ownerFile = fs.readdirSync(F.logDir).find((f) => /^owner/.test(f));
    // the owner's own park of Upkeep, and a supervisor's fleet pause on it, as the kit wrote them before
    fs.appendFileSync(path.join(F.logDir, ownerFile), line({ id: U, type: 'goal', op: 'set', at: at(100), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'an old park' } }));
    const supFile = `supervisor-${at(0).slice(0, 7)}.jsonl`;
    fs.appendFileSync(path.join(F.logDir, supFile), line({ id: U, type: 'goal', op: 'set', at: at(200), by: 'supervisor', hold: { mode: 'drain', reason: 'paused', fleet: 'f-20261101-000000000', host: 'h', prior: { mode: 'run' } } }));
    const u = F.upkeep();
    assert.equal(u.hold_view.mode, 'run', 'an old park keeps nothing paused');
    assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run', 'its duties keep their schedule');
    const ignored = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:') && l.includes(U));
    // the owner's park is ignored; the old fleet pause reads as a pause marked on Upkeep, which runs
    assert.equal(ignored.length, 1, ignored.join('\n'));
    assert.match(ignored[0], RULING);
    assert.equal(u.hold.pause, 'drain', 'the old fleet drain still reads as a pause the op can undo');
  } finally { F.done(); }
});

test('a fleet park or drain as a pause leaves Upkeep running; a move holds it, and undoing the move runs it again', () => {
  const F = setup('fleet');
  const { old, owner, G } = F;
  try {
    // a pause: the goal parks, Upkeep runs, and the fleet still reads as parked
    assert.match(owner(['fleet', 'park', '--reason', 'a quiet week']), /Upkeep keeps running \(its chores, fix tickets, duties.*nothing new starts for the owner's goals until fleet unpark/);
    assert.equal(F.mode(G), 'park');
    // and the paused supervisor is told so: Upkeep's work goes on
    let pr = F.ok(old, ['prompt', 'supervisor']);
    assert.match(pr, /a pause on this machine, not a move.*Start no planner and no ticket for the owner's goals; Upkeep's work goes on/);
    assert.doesNotMatch(pr, /Start no ticket and no planner/);
    assert.equal(F.mode('upkeep'), 'run');
    assert.deepEqual(F.ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')), [], 'the pause wrote no hold on Upkeep for the fold to ignore');
    const U = F.upkeep().id;
    const written = F.lines().map((l) => JSON.parse(l)).filter((l) => l.id === U && l.hold).pop();
    assert.equal(written.hold.mode, 'run', 'the pause line itself keeps Upkeep running');
    assert.equal(written.hold.pause, 'park', 'and marks the pause on it');
    const h = json(F.ok(old, ['hello', '--json']));
    assert.equal(h.fleet.mode, 'park', 'a paused fleet reads as parked');
    assert.deepEqual(h.fleet.goals, { run: 0, drain: 0, park: 2 }, 'Upkeep counts as the pause marked on it, though it runs');
    assert.equal(json(F.ok(old, ['duties', '--json'])).upkeep, 'run');
    const ra = F.run(old, ['retro', '--auto'], SUP);
    assert.doesNotMatch(`${ra.out}\n${ra.err}`, /no draft: (the fleet is held|Upkeep is)/, 'a pause leaves the retro draft to its schedule');
    let st = F.status();
    assert.match(st.out, /Upkeep runs through a pause: to move, fleet park --move/);
    assert.match(st.out, /ready to move: no/);
    // the pause made a move: Upkeep joins the op in force
    assert.match(owner(['fleet', 'park', '--move']), /Upkeep included/);
    assert.equal(F.mode('upkeep'), 'park');
    assert.equal(F.upkeep().hold.move, true);
    st = F.status();
    assert.doesNotMatch(st.out, /Upkeep runs through a pause/);
    assert.match(owner(['fleet', 'unpark']), /Upkeep → run/);
    assert.equal(F.mode('upkeep'), 'run');
    assert.equal(F.mode(G), 'run');
    // a drain as a pause: the same
    assert.match(owner(['fleet', 'drain']), /Upkeep keeps running/);
    pr = F.ok(old, ['prompt', 'supervisor']);
    assert.match(pr, /nothing new starts for them\. Carry on with what is running\. Upkeep's work goes on through a pause/);
    assert.equal(F.mode(G), 'drain');
    assert.equal(F.mode('upkeep'), 'run');
    // a park move over the drain pause, then undone: the drain pause is back, Upkeep running under it
    assert.match(owner(['fleet', 'park', '--move']), /Upkeep included/);
    assert.equal(F.mode('upkeep'), 'park');
    owner(['fleet', 'unpark']);
    assert.equal(F.mode('upkeep'), 'run');
    assert.equal(F.mode(G), 'drain');
    assert.equal(F.upkeep().hold.pause, 'drain', 'the undo put back the pause marked on Upkeep');
    assert.equal(json(F.ok(old, ['hello', '--json'])).fleet.mode, 'drain', 'the fleet still reads as draining');
    owner(['fleet', 'undrain']);
    assert.equal(F.mode(G), 'run');
    assert.equal(F.upkeep().hold.pause, undefined);
    // a move from the start holds Upkeep with the rest
    assert.match(owner(['fleet', 'drain', '--move']), /Upkeep included/);
    assert.equal(F.mode('upkeep'), 'drain');
    owner(['fleet', 'undrain']);
    assert.equal(F.mode('upkeep'), 'run');
  } finally { F.done(); }
});

test('the dashboard offers no Drain or Park for Upkeep, and refuses one with the owner\'s ruling', { timeout: 300000 }, async (t) => {
  const later = cleanup(t);
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-upkeep-dash-'));
  later(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const env = { ...process.env, DEVTEAM_HUB_PORT: String(PORTS + 140), DEVTEAM_PORT_BASE: String(PORTS + 141), CLAUDE_CONFIG_DIR: path.join(base, 'claude'), CODEX_HOME: path.join(base, 'codex') };
  for (const k of Object.keys(env)) if (/^DEVTEAM_(ROLE|TICKET|FEATURE|RUN|SUPERVISOR|HOME)$/.test(k) || k === 'TMUX' || k === 'TMUX_PANE') delete env[k];
  const root = bareProject(base, 'upkeep-dash');
  const { dash, port } = await dashboardOnFreePort(root, env);
  later(() => dash.stop());
  const post = (body) => fetch(`http://127.0.0.1:${port}/api/goal-hold`, { method: 'POST', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  for (const m of ['drain', 'park']) {
    // a page drawn before the change still sends one: goal hold refuses it, and the page shows why
    const r = await post({ id: 'upkeep', mode: m, reason: 'a quiet week' });
    const text = await r.text();
    assert.equal(r.status, 400, `${m}: ${text}`);
    assert.match(JSON.parse(text).error, RULING);
  }
  const r = await post({ id: 'upkeep', mode: 'run' });
  assert.equal(r.status, 200, await r.text());
  const show = spawnSync(process.execPath, [path.join(root, 'docs/devteam/scripts/devteam.mjs'), 'goal', 'show', 'upkeep', '--json'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(JSON.parse(show.stdout).hold_view.mode, 'run');
  // and its peek draws no hold control: index.html and the apps port alike
  for (const f of ['docs/devteam/dashboard/index.html', 'apps/dashboard/src/views/peek-kinds/goal-peek.ts']) {
    const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', f), 'utf8');
    const body = src.slice(src.indexOf('function openUpkeep('), src.indexOf('\n}\n', src.indexOf('function openUpkeep(')));
    assert.ok(body.length > 100, `${f}: openUpkeep found`);
    assert.doesNotMatch(body, /holdControl\(/, `${f}: no Run, Drain or Park on Upkeep's peek`);
    assert.match(body, /Never paused/);
  }
});

test('goals each parked by hand, with no fleet op, leave the fleet running', () => {
  const F = setup('by-hand');
  const { old, owner, G } = F;
  try {
    owner(['goal', 'hold', G, 'park', '--reason', 'later']);
    assert.equal(F.mode(G), 'park');
    const h = json(F.ok(old, ['hello', '--json']));
    assert.equal(h.fleet.mode, 'run', `no fleet op is in force: ${JSON.stringify(h.fleet)}`);
    assert.deepEqual(h.fleet.goals, { run: 1, drain: 0, park: 1 });
    assert.notEqual(F.run(old, ['fleet', 'unpark', '--owner']).status, 0, 'there is no fleet park to undo');
  } finally { F.done(); }
});

test('a goal-less fleet: a pause still reads as paused and its undo runs it again', () => {
  const F = monoFixture('upkeep-goalless');
  const { old, ok, run } = F;
  try {
    assert.match(ok(old, ['fleet', 'park', '--owner']), /Upkeep keeps running/);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.mode, 'park', 'the pause is in force');
    assert.equal(json(ok(old, ['goal', 'show', 'upkeep', '--json'])).hold_view.mode, 'run');
    const st = run(old, ['fleet', 'status', '--no-fetch'], SUP);
    assert.match(st.out, /Upkeep runs through a pause: to move, fleet park --move/);
    assert.doesNotMatch(st.out, /neither parked nor drained/);
    ok(old, ['fleet', 'unpark', '--owner']);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.mode, 'run', 'the undo ended the pause');
  } finally { F.done(); }
});

test("an old kit's undo lines never strand Upkeep behind a finished move", () => {
  const F = setup('old-undo');
  const { old, ok, G } = F;
  try {
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    const U = F.upkeep().id;
    const at = (ms) => new Date(Date.now() + ms).toISOString();
    const file = path.join(F.logDir, `supervisor-${at(0).slice(0, 7)}.jsonl`);
    const put = (ms, hold, ids = [U, G]) => { for (const id of ids) fs.appendFileSync(file, line({ id, type: 'goal', op: 'set', at: at(ms), by: 'supervisor', hold })); };
    const D = 'f-20261101-000000000', M = 'f-20261102-000000000';
    // as the kit wrote them before, on every goal: a drain pause held Upkeep, then a park move over it
    put(100, { mode: 'drain', reason: 'quiet', fleet: D, host: 'h', prior: { mode: 'run' } });
    put(200, { mode: 'park', reason: 'moving', fleet: M, host: 'h', move: true, prior: { mode: 'drain', reason: 'quiet', fleet: D } });
    assert.equal(F.mode('upkeep'), 'park', 'the move holds Upkeep');
    // the supervisor's undo still puts back only what the op recorded (holdRefusal's check, kept)
    put(250, { mode: 'run', undoes: M, host: 'h' }, [U]);
    assert.equal(F.mode('upkeep'), 'park', 'an undo that drops the drain it recorded is ignored');
    // the old unpark put the drain back as a hold on Upkeep: it reads as running, the drain marked
    put(300, { mode: 'drain', reason: 'quiet', fleet: D, undoes: M, host: 'h' });
    let u = F.upkeep();
    assert.equal(u.hold_view.mode, 'run', 'the move is over: Upkeep runs');
    assert.equal(u.hold.pause, 'drain');
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving ?? false, false);
    // and the old undrain ends the pause
    put(400, { mode: 'run', undoes: D, host: 'h' });
    u = F.upkeep();
    assert.equal(u.hold_view.mode, 'run');
    assert.equal(u.hold.pause, undefined);
    const ignored = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:') && l.includes(U));
    assert.equal(ignored.length, 1, ignored.join('\n'));
    assert.match(ignored[0], /puts back drain/, 'only the forged undo is ignored: every old line read');
  } finally { F.done(); }
});

test('a move holds Upkeep only with the rest of the fleet, and only while the fleet is being moved: a stale one releases it and is a finding', () => {
  const F = setup('move-alone');
  const { old, ok, G } = F;
  try {
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    const U = F.upkeep().id;
    const at = (ms) => new Date(Date.now() + ms).toISOString();
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    const put = (id, ms, hold) => fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: at(ms), by: 'owner', channel: 'cli', hold }));
    const M = 'f-20261103-000000000';
    const stale = () => json(F.run(old, ['metrics', '--json'], SUP).out).findings.filter((f) => f.kind === 'upkeep-move-stale');
    // a move line on Upkeep alone, while the goal still runs: a pause by another name, so it counts for nothing
    put(U, 100, { mode: 'park', reason: 'moving', fleet: M, move: true, prior: { mode: 'run' } });
    assert.equal(F.mode('upkeep'), 'run', 'Upkeep is not held on its own');
    const ignored = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:') && l.includes(U));
    assert.equal(ignored.length, 1, ignored.join('\n'));
    assert.match(ignored[0], /a move holds Upkeep only with the rest of the fleet, and 1 goal\(s\) are not on it \(\S+: running, or held by another op\)/);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving ?? false, false);
    // with the goal held by the same move, it holds Upkeep: fresh, no finding
    put(G, 200, { mode: 'park', reason: 'moving', fleet: M, move: true, prior: { mode: 'run' } });
    assert.equal(F.mode('upkeep'), 'park');
    assert.deepEqual(stale(), []);
    // the same move left standing past its hours (here any time at all): the fleet never moved, so it no
    // longer holds Upkeep (it is held only while a move is in progress), and the move is a finding
    const STALE = { ...SUP, DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '-1' };
    assert.equal(json(F.run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out).hold_view.mode, 'run', 'a stale move no longer holds Upkeep');
    assert.equal(json(F.run(old, ['duties', '--json'], STALE).out).upkeep, 'run');
    assert.match(F.run(old, ['log-check'], STALE).out, /a move holds Upkeep only while the fleet is being moved, and f-20261103-000000000 has stood -?\d+ hours \(upkeep-move-stale\)/);
    const [f] = json(F.run(old, ['metrics', '--json'], STALE).out).findings.filter((x) => x.kind === 'upkeep-move-stale');
    assert.ok(f, 'upkeep-move-stale');
    assert.equal(f.severity, 'high');
    assert.match(f.detail, /the fleet move f-20261103-000000000 has stood -?\d+ hours and the fleet hasn't moved: past the kit's bound it no longer holds Upkeep, which runs again, while the move itself stands/);
    assert.match(f.suggestion, new RegExp(`fleet unpark \\(it undoes ${M}, the move\\)`), 'it names the undo that ends the move');
    // and once the move is undone, none
    ok(old, ['fleet', 'unpark', '--owner']);
    assert.equal(F.mode('upkeep'), 'run');
    assert.deepEqual(json(F.run(old, ['metrics', '--json'], STALE).out).findings.filter((x) => x.kind === 'upkeep-move-stale'), []);
  } finally { F.done(); }
});

// A goal run again (S-A) or made (S-B) during a move ends the move for Upkeep as the log is read, so the
// unpark that follows and a later pause meet the state fleet ops see: the old move never comes back.
for (const [name, mid] of [['S-A: a goal run again mid-move', (F) => F.owner(['goal', 'hold', F.G, 'run'])], ['S-B: a goal added mid-move', (F) => F.owner(['goal', 'add', '--title', 'Beta'])]]) {
  test(`${name}, then unpark and a supervisor's pause: Upkeep runs through the pause`, () => {
    const F = setup(name.slice(0, 3).toLowerCase());
    const { old, ok, run } = F;
    try {
      F.owner(['fleet', 'park', '--move']);
      assert.equal(F.mode('upkeep'), 'park');
      mid(F);
      assert.equal(F.mode('upkeep'), 'run', 'a goal runs, so the move no longer holds Upkeep');
      run(old, ['fleet', 'unpark', '--owner']);
      assert.match(ok(old, ['fleet', 'park', '--reason', 'quiet'], SUP), /Upkeep keeps running/);
      const u = F.upkeep();
      assert.equal(u.hold_view.mode, 'run', `the old move doesn't come back: ${JSON.stringify(u.hold)}`);
      assert.equal(u.hold.pause, 'park', 'the pause is marked on it');
      assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run');
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.mode, 'park');
      const ignored = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
      assert.equal(ignored.length, 1, ignored.join('\n'));
      assert.match(ignored[0], /a move holds Upkeep only with the rest of the fleet, and \d goal\(s\) are not on it/);
    } finally { F.done(); }
  });
}

// Past the bound a move no longer holds Upkeep, but the move itself stands: the fleet still reads as
// moving (its claim, fleet status, the prefaces), so a slow, real move still works (F2), and another
// --move over it restarts nothing (F1): only an undo and a new move do.
test('a stale move releases Upkeep and stays a move; a second --move over it holds Upkeep again for nothing', () => {
  const F = setup('stale-move');
  const { old, ok, run, G } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const r = (args, env = {}) => run(old, args, { ...STALE, ...env });
    const upMode = () => json(r(['goal', 'show', 'upkeep', '--json']).out).hold_view.mode;
    assert.equal(r(['fleet', 'park', '--move', '--owner']).status, 0);
    assert.equal(upMode(), 'park', 'a fresh move holds Upkeep');
    wait(4000);
    // F2: Upkeep runs again, the move stands
    assert.equal(upMode(), 'run', 'past the bound the move no longer holds Upkeep');
    assert.equal(json(r(['duties', '--json']).out).upkeep, 'run');
    const h = json(r(['hello', '--json']).out).fleet;
    assert.equal(h.mode, 'park', `still a parked fleet: ${JSON.stringify(h)}`);
    assert.equal(h.moving, true, 'still moving');
    const st = r(['fleet', 'status', '--no-fetch'], SUP).out;
    assert.doesNotMatch(st, /neither parked nor drained|Upkeep runs through a pause/, 'fleet status still reads the move');
    assert.match(r(['prompt', 'supervisor']).out, /This is the machine it was parked on/, 'the preface still says a move is under way');
    const ra = r(['retro', '--auto'], SUP);
    assert.doesNotMatch(`${ra.out}\n${ra.err}`, /no draft: the fleet is moving/, 'Upkeep running, its retro is drafted as due');
    assert.equal(F.mode(G), 'park');
    // F1: another --move writes nothing and holds Upkeep for nothing; the finding stays
    const before = F.lines().length;
    assert.match(r(['fleet', 'park', '--move', '--owner']).out, /already held as a move; nothing to do/);
    assert.equal(F.lines().length, before, 'no new op written');
    assert.equal(upMode(), 'run');
    // and a move line on Upkeep alone over the stale move (an older kit, or by hand) is as stale as the move
    const U = F.upkeep().id;
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'again', fleet: 'f-20261201-000000001', move: true, prior: { mode: 'run' } } }));
    assert.equal(upMode(), 'run', 'its age is the move\'s oldest standing hold');
    assert.equal(json(r(['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-stale').length, 1, 'still upkeep-move-stale');
  } finally { F.done(); }
});

test('the bound is the kit\'s 6 hours, and the test setting can only lower it', () => {
  const F = setup('stale-bound');
  const { old, run, G } = F;
  try {
    // a move made 7 hours ago, as the log has it: Upkeep's line and the goal's
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const U = 'g-20261101-000000000-owner';
    const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
    fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'new', at: ago(8), by: 'owner', channel: 'cli', kind: 'upkeep', title: 'Upkeep' }));
    for (const id of [U, G]) fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: ago(7), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: 'f-20261101-000000002', move: true, prior: { mode: 'run' } } }));
    for (const env of [{}, { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '99999' }]) {
      const up = json(run(old, ['goal', 'show', 'upkeep', '--json'], env).out);
      assert.equal(up.hold_view.mode, 'run', `7 hours past the move, it no longer holds Upkeep (${JSON.stringify(env)})`);
      assert.equal(json(run(old, ['hello', '--json'], env).out).fleet.moving, true, 'the move stands');
      assert.equal(json(run(old, ['metrics', '--json'], { ...SUP, ...env }).out).findings.filter((x) => x.kind === 'upkeep-move-stale').length, 1);
    }
  } finally { F.done(); }
});

// A-F1: the rest of the fleet must be held by the same move, not merely held: a move line on Upkeep
// alone over goals the owner parked by hand, or under a drain pause, holds nothing
test('a move line on Upkeep alone over goals held another way counts for nothing', () => {
  for (const how of ['by hand', 'a pause', 'another op']) {
    const F = setup(`alone-${how.replace(' ', '-')}`);
    const { old, ok, G } = F;
    try {
      ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']); // makes Upkeep's line
      if (how === 'by hand') F.owner(['goal', 'hold', G, 'park', '--reason', 'later']);
      else F.owner(['fleet', 'drain']);
      const U = F.upkeep().id;
      const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
      const moveLine = (id, ms) => fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: new Date(Date.now() + ms).toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: 'f-20261201-000000003', move: true, prior: { mode: 'run' } } }));
      if (how === 'another op') {
        // one goal on the move, the other held by an older park op: still not the whole fleet's move
        const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
        fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: new Date(Date.now() + 50).toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'quiet', fleet: 'f-20261201-000000002', prior: { mode: 'run' } } }));
        moveLine(B, 60);
      }
      moveLine(U, 100);
      assert.equal(F.mode('upkeep'), 'run', `${how}: Upkeep is not held`);
      if (how === 'a pause') assert.equal(F.upkeep().hold.pause, 'drain', 'it reads as the pause marked on it, as before the line');
      assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run');
      if (how !== 'another op') assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false, `${how}: no move`);
      assert.match(ok(old, ['log-check']), /a move holds Upkeep only with the rest of the fleet, and 1 goal\(s\) are not on it/);
    } finally { F.done(); }
  }
});
