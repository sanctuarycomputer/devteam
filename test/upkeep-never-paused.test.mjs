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
      // the move stood while the goal ran, so the unpark undid it on Upkeep too: no line is ignored
      const ignored = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
      assert.equal(ignored.length, 0, ignored.join('\n'));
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
    assert.match(st, /Upkeep runs again: the move f-\S+ is past the kit's 6-hour bound/, 'not ready to move while Upkeep runs');
    assert.match(st, /ready to move: no/);
    assert.match(r(['prompt', 'supervisor']).out, /This is the machine it was parked on/, 'the preface still says a move is under way');
    const ra = r(['retro', '--auto'], SUP);
    assert.doesNotMatch(`${ra.out}\n${ra.err}`, /no draft: the fleet is moving/, 'Upkeep running, its retro is drafted as due');
    assert.equal(F.mode(G), 'park');
    // F1: another --move writes nothing and holds Upkeep for nothing; the finding stays
    const before = F.lines().length;
    assert.match(r(['fleet', 'park', '--move', '--owner']).out, /already held as a move; nothing to do/);
    assert.equal(F.lines().length, before, 'no new op written');
    assert.equal(upMode(), 'run');
    // a goal added past the bound joins the move, and Upkeep, past the bound, is not put back on it
    const late = F.owner(['goal', 'add', '--title', 'Late']).split('\n')[0].trim();
    assert.match(r(['fleet', 'park', '--move', '--owner']).out, /^extended the move \(\S+\): 1 goal\(s\) set to park; nothing new starts/m);
    assert.equal(F.mode(late), 'park');
    assert.equal(upMode(), 'run', 'the re-move restarts nothing');
    // and a move line on Upkeep alone over the stale move (an older kit, or by hand) is as stale as the move
    const U = F.upkeep().id;
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'again', fleet: 'f-20261201-000000001', move: true, prior: { mode: 'run' } } }));
    assert.equal(upMode(), 'run', 'its age is the move\'s oldest standing hold');
    const h2 = json(r(['hello', '--json']).out).fleet;
    assert.deepEqual([h2.mode, h2.moving], ['park', true], `the stale move still stands under it: ${JSON.stringify(h2)}`);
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
test('a move line on Upkeep alone over goals held by another op counts for nothing; over goals that hold themselves it is a real move', () => {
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
      if (how === 'by hand') {
        // the goal holds itself, so it is not running: the move holds Upkeep alone (the self-held rule)
        assert.equal(F.mode('upkeep'), 'park', `${how}: the move holds Upkeep`);
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
        assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0);
        continue;
      }
      assert.equal(F.mode('upkeep'), 'run', `${how}: Upkeep is not held`);
      if (how === 'a pause') assert.equal(F.upkeep().hold.pause, 'drain', 'it reads as the pause marked on it, as before the line');
      assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run');
      if (how === 'a pause') assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false, `${how}: no move`);
      assert.match(ok(old, ['log-check']), /a move holds Upkeep only with the rest of the fleet, and 1 goal\(s\) are not on it/);
    } finally { F.done(); }
  }
});

// A goal added mid-move: fleet status says to extend the move, and fleet park --move puts the new goal
// and Upkeep on the move's own op, so the move finishes as one (review 6 F1); its bound still runs from
// the first move.
test('a goal added mid-move: the re-move extends the same op, and the move finishes as one', () => {
  const F = setup('extend');
  const { old, ok, run, G } = F;
  try {
    const said = F.owner(['fleet', 'park', '--move']);
    const M = /\((f-\d{8}-\d{9})\)/.exec(said)[1];
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    assert.equal(F.mode('upkeep'), 'run', 'a goal runs: the move no longer holds Upkeep');
    assert.match(run(old, ['fleet', 'status', '--no-fetch'], SUP).out, new RegExp(`run fleet park --move \\(it extends ${M} to the goals not on it\\)`));
    assert.match(F.owner(['fleet', 'park', '--move']), new RegExp(`^extended the move \\(${M}\\): 2 goal\\(s\\) set to park, Upkeep included`, 'm'));
    for (const id of [B, 'upkeep']) assert.equal(json(ok(old, ['goal', 'show', id, '--json'])).hold?.fleet, M, `${id} joins ${M}`);
    assert.equal(F.mode('upkeep'), 'park', 'the whole fleet is on one move: it holds Upkeep');
    const h = json(ok(old, ['hello', '--json'])).fleet;
    assert.deepEqual([h.mode, h.moving], ['park', true]);
    assert.doesNotMatch(run(old, ['fleet', 'status', '--no-fetch'], SUP).out, /neither parked nor drained|Upkeep runs through a pause/);
    // one unpark ends it all
    F.owner(['fleet', 'unpark']);
    for (const id of [G, B, 'upkeep']) assert.equal(F.mode(id), 'run', `${id} runs`);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
  } finally { F.done(); }
});

test('the bound runs from the first move, not from a re-move that extends it', () => {
  const F = setup('extend-bound');
  const { old, run } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const upMode = () => json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out).hold_view.mode;
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    assert.equal(run(old, ['fleet', 'park', '--move', '--owner'], STALE).status, 0);
    // the owner runs one goal mid-move, which releases Upkeep, then parks it by hand: the re-move's
    // line on Upkeep is taken, and that line's own date must not restart the bound
    F.owner(['goal', 'hold', B, 'run']);
    assert.equal(upMode(), 'run');
    // and parks it again by hand (a hold of its own, which a move leaves as it is)
    F.owner(['goal', 'hold', B, 'park', '--reason', 'later']);
    wait(4000);
    assert.match(run(old, ['fleet', 'park', '--move', '--owner'], STALE).out, /^extended the move/m);
    assert.equal(upMode(), 'run', 'the move is past its bound, from its first hold: the re-move holds Upkeep for nothing');
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, true, 'the move stands');
  } finally { F.done(); }
});

// A move line from the future (a wrong clock, a hand edit) holds nothing, and says so (review 6 F3).
test('a move dated in the future holds nothing and is a finding', () => {
  const F = setup('future');
  const { old, ok, run, G } = F;
  try {
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    const U = F.upkeep().id;
    const later = new Date(Date.now() + 2 * 3600000).toISOString();
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    for (const id of [U, G]) fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: later, by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: 'f-20261201-000000005', move: true, prior: { mode: 'run' } } }));
    assert.equal(F.mode('upkeep'), 'run', 'a move dated two hours ahead holds nothing');
    assert.match(ok(old, ['log-check']), /the move f-20261201-000000005 starts \S+, ahead of this machine's clock: a wrong clock or a hand edit, so it holds nothing \(upkeep-move-future\)/);
    const f = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-future');
    assert.equal(f.length, 1, JSON.stringify(f));
    assert.equal(f[0].severity, 'high');
  } finally { F.done(); }
});

// The old fleet drain act is retired (reviews 6 and 8): no path writes one, the reviewer's
// answer --read route included, and one an old kit wrote reads as a move with a move's 6-hour bound,
// then counts for nothing.
test('the drain class is retired on every path that writes it', () => {
  const F = setup('drain-retired');
  const { old, run } = F;
  try {
    const RETIRED = /class drain is the old fleet drain act, retired so nothing holds Upkeep outside a bounded move/;
    const before = F.lines().length;
    for (const [args, pre] of [
      [['act', '--class', 'drain', '--what', 'draining for a move'], 'act --class drain: '],
      [['ask', '--class', 'drain', '--question', 'Drain the fleet for the night?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--no-default', 'waits'], 'ask --class drain: '],
      [['decide', '--class', 'drain', '--what', 'drain the fleet'], 'decide --class drain: '],
    ]) {
      const r = run(old, args, SUP);
      assert.notEqual(r.status, 0, args.join(' '));
      assert.match(r.err, new RegExp(pre.replace(/[-]/g, '\\-') + RETIRED.source), `${args[0]}: ${r.err}`);
    }
    assert.equal(F.lines().length, before, 'nothing written');
    // answer --read on a question an old kit asked in class drain, the owner having answered in words
    const Q = F.ok(old, ['ask', '--question', 'Pause for the night?', '--choices', '[{"label":"Yes"},{"label":"No"}]', '--no-default', 'waits'], SUP).split('\n')[0].trim();
    const file = fs.readdirSync(F.logDir).map((f) => path.join(F.logDir, f)).find((f) => fs.readFileSync(f, 'utf8').includes(`"id":"${Q}"`));
    const qLine = JSON.parse(fs.readFileSync(file, 'utf8').split('\n').find((l) => l.includes(`"id":"${Q}"`) && l.includes('"op":"new"')));
    const D = Q.replace(/^q-(\d{8})-\d{9}/, 'q-$1-000000001');
    fs.appendFileSync(file, line({ ...qLine, id: D, class: 'drain', question: 'Drain the fleet for the night?' }));
    F.owner(['answer', D, 'yes, drain it for the night', '--in-words']);
    const n = F.lines().length;
    const r = run(old, ['answer', D, '--read', 'Yes', '--cite', 'yes, drain it for the night', '--class', 'drain'], SUP);
    assert.notEqual(r.status, 0, r.out);
    assert.match(r.err, RETIRED);
    assert.equal(F.lines().length, n, 'no act and no reading written');
    assert.equal(json(F.ok(old, ['hello', '--json'])).fleet.moving ?? false, false);
  } finally { F.done(); }
});

test('a drain act in the log counts for nothing, however it is dated', () => {
  for (const hours of [0, 7, -1, 24 * 30]) {
    const F = setup(`old-drain-${hours}`);
    const { old, run } = F;
    try {
      const at = new Date(Date.now() - hours * 3600000).toISOString();
      // as an old kit wrote it, or a supervisor by hand today: the two can't be told apart
      fs.appendFileSync(path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`), line({ id: `a-${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}-supervisor`, op: 'new', at, by: 'supervisor', type: 'act', class: 'drain', what: 'drained the fleet on host: moving', refs: [], reversible: true }));
      const h = json(F.ok(old, ['hello', '--json'])).fleet;
      assert.equal(h.moving ?? false, false, `${hours}h: ${JSON.stringify(h)}`);
      assert.equal(json(F.ok(old, ['duties', '--json'])).upkeep, 'run');
      assert.doesNotMatch(F.ok(old, ['prompt', 'supervisor']), /drained by an old drain/);
      const f = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-stale');
      assert.equal(f.length, 1, `${hours}h: ${JSON.stringify(f)}`);
      assert.equal(f[0].severity, 'medium');
      assert.match(f[0].detail, /a fleet drain act \(a-\S+, \S+\) is in the log: the class is retired, so it holds nothing/);
      // undrain clears it, changing nothing else (the supervisor's, as on main)
      assert.match(F.ok(old, ['undrain'], SUP), /^cleared a-\S+: a retired drain act, which held nothing/);
      assert.deepEqual(json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-stale'), []);
    } finally { F.done(); }
  }
});

// B-F1 (review 9): a move made over a move of the other kind (drain, then park) is bounded from the
// first move of the chain, on a fleet with goals.
test('a drain move then a park move: the bound runs from the drain move', () => {
  for (const how of ['drain at 0h, park at 5h, read at 6.5h', 'drain 7h ago, park now']) {
    const F = setup(`chain-${how.length}`);
    const { old, run, G } = F;
    try {
      const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
      const U = 'g-20261101-000000000-owner';
      const D = 'f-20261101-000000011', P = 'f-20261101-000000012';
      const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
      fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'new', at: ago(9), by: 'owner', channel: 'cli', kind: 'upkeep', title: 'Upkeep' }));
      const start = how.startsWith('drain at 0h') ? 6.5 : 7;
      for (const id of [U, G]) fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: ago(start), by: 'owner', channel: 'cli', hold: { mode: 'drain', reason: 'moving', fleet: D, move: true, prior: { mode: 'run' } } }));
      if (how.startsWith('drain at 0h')) {
        for (const id of [U, G]) fs.appendFileSync(ownerFile, line({ id, type: 'goal', op: 'set', at: ago(1.5), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: P, move: true, prior: { mode: 'drain', fleet: D } } }));
      } else {
        assert.equal(F.mode('upkeep'), 'run', 'the drain move is past its bound');
        const r = run(old, ['fleet', 'park', '--move', '--owner']);
        assert.equal(r.status, 0, r.err);
        assert.equal(F.mode(G), 'park');
      }
      assert.equal(F.mode('upkeep'), 'run', `${how}: Upkeep runs`);
      const h = json(F.ok(old, ['hello', '--json'])).fleet;
      assert.deepEqual([h.mode, h.moving], ['park', true], `${how}: the move stands`);
      const f = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-stale');
      assert.equal(f.length, 1, `${how}: still stale ${JSON.stringify(f)}`);
      assert.equal(f[0].severity, 'high');
    } finally { F.done(); }
  }
});

// A chain of moves (a drain move tightened to a park move) is bounded from its first move, and once
// the park move is undone, the drain under it can be marked a move again (review 8, minors).
test('a chain of moves is bounded from its first move, and a pause put back by an undo can be marked a move', () => {
  const F = setup('chain');
  const { old, run, G } = F;
  try {
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    const up = () => json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out);
    // a goal the owner parked by hand rides through every step untouched (review 13: the self-held rule)
    const H = F.owner(['goal', 'add', '--title', 'Held']).split('\n')[0].trim();
    F.owner(['goal', 'hold', H, 'park', '--reason', 'later']);
    const own = () => { const h = json(F.ok(old, ['goal', 'show', H, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
    const said = run(old, ['fleet', 'drain', '--move', '--owner'], STALE).out;
    assert.deepEqual(own(), ['park', 'later', null, null], 'the drain move leaves the owner\'s park');
    const D = /\((f-\d{8}-\d{9})\)/.exec(said)[1];
    wait(4000);
    const p = run(old, ['fleet', 'park', '--move', '--owner'], STALE);
    assert.equal(p.status, 0, p.err);
    const P = /\((f-\d{8}-\d{9})\)/.exec(p.out)[1];
    assert.notEqual(P, D, 'a park move over a drain move is an op of its own');
    assert.equal(up().hold_view.mode, 'run', 'its bound runs from the drain move it tightened');
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, true, 'the move stands');
    assert.deepEqual(own(), ['park', 'later', null, null], 'and so does the park move');
    // undo the park move: the goal is back on the drain op as a pause, no move in force, and the
    // supervisor's drain --move marks it again, Upkeep included (no undo mark copied, so the fold takes
    // the marking), a new move that holds Upkeep afresh: its bound restarts after the undo
    run(old, ['fleet', 'unpark', '--owner'], STALE);
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, false, 'after the undo nothing is moving');
    assert.equal(up().hold_view.mode, 'run');
    assert.deepEqual(own(), ['park', 'later', null, null], 'the undo leaves the owner\'s park');
    assert.match(run(old, ['fleet', 'drain', '--move'], { ...SUP, ...STALE }).out, /marked the held fleet a move/);
    const u = up();
    assert.equal(u.hold.fleet, D, JSON.stringify(u.hold));
    assert.equal(u.hold.move, true, `Upkeep is on the move again: ${JSON.stringify(u.hold)}`);
    assert.equal(u.hold_view.mode, 'drain', 'the new move holds Upkeep afresh, not from the undone chain');
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, true);
    assert.deepEqual(own(), ['park', 'later', null, null]);
    assert.equal(json(F.ok(old, ['goal', 'show', G, '--json'])).hold.move, true);
    assert.doesNotMatch(F.ok(old, ['log-check']), /ignored: .*doesn't undo it/);
  } finally { F.done(); }
});

// A move from the future on a fleet with no goal of its own: the finding's advice names no undo that
// would find nothing (review 8, minor).
test("a future move on a goal-less fleet: the finding's advice fits", () => {
  const F = setup('future-empty');
  const { old, ok, run, G } = F;
  try {
    F.owner(['goal', 'decide', G, 'let-go']);
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    const U = F.upkeep().id;
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'set', at: new Date(Date.now() + 2 * 3600000).toISOString(), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: 'f-20261202-000000007', move: true, prior: { mode: 'run' } } }));
    assert.equal(F.mode('upkeep'), 'run');
    const [f] = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-future');
    assert.ok(f, 'upkeep-move-future');
    assert.match(f.suggestion, /no goal is on that move here, so there is nothing to undo/);
    assert.doesNotMatch(f.suggestion, /fleet unpark\|undrain \(it undoes/);
    assert.notEqual(run(old, ['fleet', 'unpark', '--owner']).status, 0, 'and indeed unpark finds nothing');
  } finally { F.done(); }
});

// Moves one after another each hold Upkeep afresh: three in a day is a finding (review 6, minor).
test('three fleet moves in a day are a finding', () => {
  const F = setup('cycled');
  const { old, run } = F;
  try {
    const cycled = () => json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled');
    F.owner(['fleet', 'park', '--move']); F.owner(['fleet', 'unpark']);
    F.owner(['fleet', 'drain', '--move']); F.owner(['fleet', 'undrain']);
    assert.deepEqual(cycled(), [], 'two moves: no finding');
    F.owner(['fleet', 'park', '--move']);
    const [f] = cycled();
    assert.ok(f, 'upkeep-moves-cycled');
    assert.match(f.detail, /^3 fleet moves in the last day/);
  } finally { F.done(); }
});

// Upkeep's hold is derived from the fleet's own move (review 7): a line on Upkeep alone carrying the
// move's own op id, dated now or far ahead, changes nothing, and the bound still runs from the move's
// first line (B-F1).
test("a hand line on Upkeep with the move's own op holds nothing and restarts no clock", () => {
  for (const when of ['now', '2099']) {
    const F = setup(`own-op-${when}`);
    const { old, run, G } = F;
    try {
      const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
      const U = 'g-20261101-000000000-owner';
      const M = 'f-20261101-000000009';
      const supFile = path.join(F.logDir, `supervisor-${ago(0).slice(0, 7)}.jsonl`);
      const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
      fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'new', at: ago(9), by: 'owner', channel: 'cli', kind: 'upkeep', title: 'Upkeep' }));
      // a drain move made 7 hours ago, on both
      for (const id of [U, G]) fs.appendFileSync(supFile, line({ id, type: 'goal', op: 'set', at: ago(7), by: 'supervisor', hold: { mode: 'drain', reason: 'moving', fleet: M, move: true, host: 'h', prior: { mode: 'run' } } }));
      assert.equal(F.mode('upkeep'), 'run', 'past the bound');
      // the forged line: park over the drain, on the move's own op, on Upkeep alone
      const at = when === 'now' ? new Date().toISOString() : '2099-01-01T00:00:00.000Z';
      fs.appendFileSync(supFile, line({ id: U, type: 'goal', op: 'set', at, by: 'supervisor', hold: { mode: 'park', reason: 'again', fleet: M, move: true, host: 'h', prior: { mode: 'drain', fleet: M } } }));
      assert.equal(F.mode('upkeep'), 'run', `${when}: the line holds nothing`);
      assert.equal(json(F.ok(old, ['duties', '--json'])).upkeep, 'run');
      assert.match(F.ok(old, ['log-check']), new RegExp(`the move ${M} already holds Upkeep: its hold follows the fleet's move, not a line on it`));
      const h = json(F.ok(old, ['hello', '--json'])).fleet;
      assert.deepEqual([h.mode, h.moving], ['drain', true], 'the move stands');
      assert.equal(json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-move-stale').length, 1, 'still stale');
    } finally { F.done(); }
  }
});

// B-F3: a --move over a pause the owner ran Upkeep through makes that pause the move, Upkeep with it,
// rather than an op on Upkeep alone; one of another mode says the way out and writes nothing.
test('a --move over a pause makes the pause the move, Upkeep included', () => {
  const F = setup('over-pause');
  const { old, ok, run, G } = F;
  try {
    F.owner(['fleet', 'park']);
    F.owner(['goal', 'hold', 'upkeep', 'run']);
    const before = F.lines().length;
    const d = run(old, ['fleet', 'drain', '--move', '--owner']);
    assert.notEqual(d.status, 0);
    assert.match(d.err, /a drain --move over it can't cover the goals that op parks .*run fleet park --move \(it makes f-\S+ the move\), or fleet resume first, then fleet drain --move/);
    assert.equal(F.lines().length, before, 'nothing written');
    const said = F.owner(['fleet', 'park', '--move']);
    assert.match(said, /^made the pause a move \(f-\S+\): 2 goal\(s\) set to park, Upkeep included/m);
    assert.equal(F.mode('upkeep'), 'park', 'the move holds Upkeep');
    assert.equal(F.mode(G), 'park');
    assert.equal(json(ok(old, ['goal', 'show', G, '--json'])).hold.reason, 'moving the fleet to another machine', 'the move\'s reason, not the pause\'s');
    assert.deepEqual(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0);
    F.owner(['fleet', 'unpark']);
    assert.equal(F.mode('upkeep'), 'run');
    assert.equal(F.mode(G), 'run');
  } finally { F.done(); }
});

// B-F2 (review 9): a pause made a move after a goal ran (or was added) mid-pause: Upkeep, under its
// pause marker, is marked too, and the output says so only when it is.
test('a pause made a move after a goal ran mid-pause holds Upkeep too', () => {
  const F = setup('over-pause-run');
  const { old, ok, G } = F;
  try {
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    F.owner(['fleet', 'park']);
    F.owner(['goal', 'hold', G, 'run']);
    assert.equal(F.upkeep().hold.pause, 'park', 'Upkeep runs under the pause marked on it');
    assert.match(F.owner(['fleet', 'park', '--move']), /^made the pause a move \(f-\S+\): 3 goal\(s\) set to park, Upkeep included/m);
    assert.equal(F.mode('upkeep'), 'park', `the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
    for (const id of [G, B]) assert.equal(F.mode(id), 'park');
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0);
    // the owner drains one by hand mid-move (a hold of its own, which leaves the move holding Upkeep):
    // the re-move never changes a goal that holds itself, so it has nothing to write
    F.owner(['goal', 'hold', B, 'drain']);
    assert.equal(F.mode('upkeep'), 'park');
    const o = F.owner(['fleet', 'park', '--move']);
    assert.match(o, new RegExp(`every goal is already held as a move; nothing to do; left as they were, holding themselves: 1 goal\\(s\\) drained by hand \\(${B}\\), which keep draining`), o);
    assert.equal(F.mode(B), 'drain');
    F.owner(['fleet', 'unpark']);
    assert.deepEqual([F.mode('upkeep'), F.mode(G), F.mode(B)], ['run', 'run', 'drain'], 'the undo puts back what the move wrote; B keeps its own drain');
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
  } finally { F.done(); }
});

// B-F4: a fleet with no live goal of its own: past the bound Upkeep runs, and the move still stands.
test("a goal-less fleet's move past the bound stays a move", () => {
  const F = setup('empty-move');
  const { old, run, G } = F;
  try {
    F.owner(['goal', 'decide', G, 'let-go']);
    const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' };
    const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    assert.equal(run(old, ['fleet', 'park', '--move', '--owner'], STALE).status, 0);
    assert.equal(json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out).hold_view.mode, 'park');
    wait(4000);
    assert.equal(json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out).hold_view.mode, 'run', 'Upkeep runs');
    const h = json(run(old, ['hello', '--json'], STALE).out).fleet;
    assert.deepEqual([h.mode, h.moving], ['park', true], JSON.stringify(h));
    assert.doesNotMatch(run(old, ['fleet', 'status', '--no-fetch'], { ...SUP, ...STALE }).out, /neither parked nor drained/);
    assert.equal(json(run(old, ['metrics', '--json'], { ...SUP, ...STALE }).out).findings.filter((x) => x.kind === 'upkeep-move-stale').length, 1);
    const u = run(old, ['fleet', 'unpark', '--owner'], STALE);
    assert.equal(u.status, 0, u.err);
    assert.equal(json(run(old, ['hello', '--json'], STALE).out).fleet.moving, false);
  } finally { F.done(); }
});

// B-F5: Upkeep can't be let go, and an old let-go line on it is read as nothing.
test('goal decide let-go is refused for Upkeep, and an old one is ignored on read', () => {
  const F = setup('let-go');
  const { old, ok, run } = F;
  try {
    ok(old, ['goal', 'hold', 'upkeep', 'run', '--owner']);
    const U = F.upkeep().id;
    const r = run(old, ['goal', 'decide', U, 'let-go', '--owner']);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /Upkeep can't be let go: Upkeep is never paused/);
    const ownerFile = path.join(F.logDir, fs.readdirSync(F.logDir).find((f) => /^owner/.test(f)));
    fs.appendFileSync(ownerFile, line({ id: U, type: 'goal', op: 'set', at: new Date().toISOString(), by: 'owner', channel: 'cli', status: 'abandoned', decision: { verdict: 'let-go' } }));
    assert.equal(json(ok(old, ['duties', '--json'])).upkeep, 'run', 'its duties keep their schedule');
  } finally { F.done(); }
});

// Review 11 B-F1: a --move over a pause only Upkeep carries, its goals parked by the owner by hand, is a
// real move: the goals are taken onto the op as they are, and the undo puts the owner's parks back. By
// the pause route (each goal parked by hand, then fleet park) and by the owner parking each goal by hand
// during a pause.
test('a --move over a pause that only Upkeep carries, its goals parked by hand, is a real move', () => {
  for (const route of ['parked by hand, then a pause', 'a pause, then parked by hand']) {
    const F = setup(route.startsWith('parked') ? 'own-pause-a' : 'own-pause-b');
    const { old, ok, G } = F;
    try {
      if (route.startsWith('parked')) { F.owner(['goal', 'hold', G, 'park', '--reason', 'later']); F.owner(['fleet', 'park']); }
      else { F.owner(['fleet', 'park']); F.owner(['goal', 'hold', G, 'run']); F.owner(['goal', 'hold', G, 'park', '--reason', 'later']); }
      assert.equal(F.upkeep().hold.pause, 'park', `${route}: the pause is marked on Upkeep`);
      const said = ok(old, ['fleet', 'park', '--move'], SUP);
      assert.match(said, /marked the held fleet a move: 1 goal\(s\), Upkeep included/, said);
      assert.equal(F.mode('upkeep'), 'park', `${route}: the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
      // the move never takes a goal that holds itself: G keeps the owner's park, untouched
      const own = () => { const h = json(ok(old, ['goal', 'show', G, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
      assert.deepEqual(own(), ['park', 'later', null, null]);
      assert.equal(F.upkeep().hold.reason, 'moving the fleet to another machine');
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
      assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0, ok(old, ['log-check']));
      assert.match(ok(old, ['fleet', 'park', '--move'], SUP), /already held as a move; nothing to do/, 'a repeat writes nothing');
      // the undo removes what the move wrote: Upkeep runs, G keeps its own park
      F.owner(['fleet', 'unpark']);
      assert.deepEqual(own(), ['park', 'later', null, null]);
      assert.equal(F.mode('upkeep'), 'run');
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
    } finally { F.done(); }
  }
});

// Review 10 F2: on a fleet with no goal of its own, a goal added or restored mid-move doesn't wipe the
// move: Upkeep runs, the move stands, and extending the move puts both back on it.
test("a goal added or restored mid-move on a goal-less fleet: the move stands", () => {
  for (const how of ['added', 'restored']) {
    const F = setup(`empty-${how}`);
    const { old, ok, G } = F;
    try {
      F.owner(['goal', 'decide', G, 'let-go']);
      const M = /\((f-\d{8}-\d{9})\)/.exec(F.owner(['fleet', 'park', '--move']))[1];
      assert.equal(F.mode('upkeep'), 'park');
      const B = how === 'added' ? F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim() : (F.owner(['goal', 'decide', G, 'restore']), G);
      if (how === 'restored') {
        // a restore brings the goal back parked by its own hold: it holds itself, so the move still
        // holds Upkeep, and a re-move has nothing to write (the self-held rule)
        assert.equal(F.mode('upkeep'), 'park', `${how}: the move still holds Upkeep`);
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
        assert.match(F.owner(['fleet', 'park', '--move']), /every goal is already held as a move; nothing to do/);
        assert.equal(json(ok(old, ['goal', 'show', B, '--json'])).hold.fleet ?? null, null, 'the restored goal keeps its own park');
        continue;
      }
      assert.equal(F.mode('upkeep'), 'run', `${how}: Upkeep runs`);
      const h = json(ok(old, ['hello', '--json'])).fleet;
      assert.equal(h.moving, true, `${how}: the move stands ${JSON.stringify(h)}`);
      assert.match(F.run(old, ['fleet', 'status', '--no-fetch'], SUP).out, new RegExp(`run fleet park --move \\(it extends ${M} to the goals not on it\\)`));
      assert.match(F.owner(['fleet', 'park', '--move']), new RegExp(`^extended the move \\(${M}\\): 2 goal\\(s\\) set to park, Upkeep included`, 'm'));
      assert.equal(F.mode('upkeep'), 'park');
      assert.equal(json(ok(old, ['goal', 'show', B, '--json'])).hold.fleet, M);
    } finally { F.done(); }
  }
});

// Review 11 N8: moves that could hold Upkeep more than 12 of the last 24 hours are high.
test('moves holding Upkeep more than 12 hours in a day are a high finding', () => {
  const F = setup('cycled-hours');
  const { old, run, G } = F;
  try {
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
    for (const [i, from, to] of [[1, 23, 17], [2, 16, 10], [3, 9, 3]]) {
      const op = `f-20261101-00000002${i}`;
      fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(from), by: 'owner', channel: 'cli', hold: { mode: 'park', reason: 'moving', fleet: op, move: true, prior: { mode: 'run' } } }));
      fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(to), by: 'owner', channel: 'cli', hold: { mode: 'run', undoes: op } }));
    }
    const [f] = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled');
    assert.ok(f, 'upkeep-moves-cycled');
    assert.equal(f.severity, 'high');
    assert.match(f.detail, /^3 fleet moves in the last day \(.*\), which could hold Upkeep 1[78]\.\d hours of it/);
  } finally { F.done(); }
});

// Review 13 / review 12: a move never takes or changes a goal that holds itself (the owner's park, a
// drain set by hand). It takes the goals under the fleet op, and Upkeep; the undo removes exactly what
// it wrote, so after it nothing is moving and the self-held goals are as the owner left them.
test('a drain move over a goal the owner parked: the park is untouched through the move and its undrain', () => {
  for (const who of ['owner', 'supervisor']) {
    const F = setup(`self-held-${who}`);
    const { old, ok, G } = F;
    try {
      const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
      F.owner(['goal', 'hold', G, 'park', '--reason', 'later']);
      const own = () => { const h = json(ok(old, ['goal', 'show', G, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
      const said = who === 'owner' ? F.owner(['fleet', 'drain', '--move']) : ok(old, ['fleet', 'drain', '--move'], SUP);
      assert.match(said, /^draining the fleet \(f-\S+\): 2 goal\(s\) set to drain, Upkeep included/m, said);
      assert.deepEqual(own(), ['park', 'later', null, null], `${who}: the owner's park is not taken`);
      assert.deepEqual([F.mode(B), F.mode('upkeep')], ['drain', 'drain']);
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
      assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0, ok(old, ['log-check']));
      if (who === 'owner') {
        // a goal run mid-move lets Upkeep go while the move stands (it held the whole fleet: B on it, G
        // holding itself), and extending the move holds Upkeep again; G is still untouched
        F.owner(['goal', 'hold', B, 'run']);
        assert.equal(F.mode('upkeep'), 'run');
        assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true, 'the move stands');
        assert.match(F.owner(['fleet', 'drain', '--move']), /^extended the move \(f-\S+\): 2 goal\(s\) set to drain, Upkeep included/m);
        assert.equal(F.mode('upkeep'), 'drain');
        assert.deepEqual(own(), ['park', 'later', null, null]);
      }
      if (who === 'owner') F.owner(['fleet', 'undrain']); else ok(old, ['fleet', 'undrain'], SUP);
      assert.deepEqual(own(), ['park', 'later', null, null], `${who}: the undrain leaves it too`);
      assert.deepEqual([F.mode(B), F.mode('upkeep')], ['run', 'run']);
      assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false, `${who}: after the undo nothing is moving`);
      // and a new move holds Upkeep afresh
      F.owner(['fleet', 'park', '--move']);
      assert.equal(F.mode('upkeep'), 'park');
      assert.deepEqual(own(), ['park', 'later', null, null]);
    } finally { F.done(); }
  }
});

// Review 13 B-F2 / review 12 F1: the supervisor's drain --move over goals each drained by hand holds
// Upkeep alone, a real move the fold honours (not reported and then ignored), and the undo leaves the
// hand drains.
test("the supervisor's drain --move over goals drained by hand holds just Upkeep, and the undo leaves the drains", () => {
  const F = setup('self-held-drain');
  const { old, ok, G } = F;
  try {
    F.owner(['goal', 'hold', G, 'drain', '--reason', 'wind down']);
    const own = () => { const h = json(ok(old, ['goal', 'show', G, '--json'])).hold; return [h.mode, h.reason, h.fleet ?? null, h.move ?? null]; };
    const said = ok(old, ['fleet', 'drain', '--move'], SUP);
    assert.match(said, /^draining the fleet \(f-\S+\): 1 goal\(s\) set to drain, Upkeep included/m, said);
    assert.equal(F.mode('upkeep'), 'drain', `the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    assert.equal(ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')).length, 0, ok(old, ['log-check']));
    ok(old, ['fleet', 'undrain'], SUP);
    assert.equal(F.mode('upkeep'), 'run');
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
    // a park move leaves the hand drain too, and says so (review 14 N1)
    const p = ok(old, ['fleet', 'park', '--move'], SUP);
    assert.match(p, new RegExp(`^parked the fleet \\(f-\\S+\\): 1 goal\\(s\\) set to park, Upkeep included \\(a move holds it\\); left as they were, holding themselves: 1 goal\\(s\\) drained by hand \\(${G}\\)`, 'm'), p);
    assert.deepEqual(own(), ['drain', 'wind down', null, null]);
  } finally { F.done(); }
});

// Review 12 F1, the during-move variant: a single-goal drain move; the owner runs the goal (the fold
// lets Upkeep go and keeps the move marked on it), then drains it by hand. The goal now holds itself,
// so extending the move holds Upkeep again, as it says.
test('a goal run and then drained by hand mid-move: extending the move holds Upkeep, as it says', () => {
  const F = setup('self-held-during');
  const { old, ok, G } = F;
  try {
    F.owner(['fleet', 'drain', '--move']);
    F.owner(['goal', 'hold', G, 'run']);
    assert.equal(F.mode('upkeep'), 'run', 'a goal running mid-move lets Upkeep go');
    F.owner(['goal', 'hold', G, 'drain']);
    const o = F.owner(['fleet', 'drain', '--move']);
    assert.match(o, /^extended the move \(f-\S+\): 1 goal\(s\) set to drain, Upkeep included/m, o);
    assert.equal(F.mode('upkeep'), 'drain', `the move holds Upkeep: ${JSON.stringify(F.upkeep().hold)}`);
    assert.equal(F.mode(G), 'drain');
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true);
    // the only line set aside is the first move's on Upkeep, let go when G ran; the extension holds
    const ign = ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
    assert.equal(ign.length, 1, ign.join('\n'));
    assert.match(ign[0], /1 goal\(s\) are not on it/);
    F.owner(['fleet', 'undrain']);
    assert.deepEqual([F.mode('upkeep'), F.mode(G)], ['run', 'drain']);
    assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, false);
  } finally { F.done(); }
});

// Review 14 F1: the move starts come only from lines the fold accepted. Two hand lines it sets aside, an
// undo naming some op and then a move line on the move's own op, on Upkeep, on a goal, or on an id
// that names nothing, restart no stale move's bound: Upkeep keeps running and the finding stands.
test('two ignored hand lines restart no stale move\'s bound, on Upkeep, a goal or an unknown id', () => {
  for (const target of ['upkeep', 'goal', 'unknown']) {
    const F = setup(`ignored-restart-${target}`);
    const { old, run, G } = F;
    try {
      const STALE = { DEVTEAM_UPKEEP_MOVE_STALE_HOURS: '0.001' }; // 3.6 seconds
      const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
      const D = /\((f-\d{8}-\d{9})\)/.exec(run(old, ['fleet', 'drain', '--move'], { ...SUP, ...STALE }).out)[1];
      wait(4000);
      const up = () => json(run(old, ['goal', 'show', 'upkeep', '--json'], STALE).out);
      assert.equal(up().hold_view.mode, 'run', 'past the bound');
      const id = target === 'upkeep' ? up().id : target === 'goal' ? G : 'g-20261101-999999999-supervisor';
      const at = new Date().toISOString();
      const supFile = path.join(F.logDir, `supervisor-${at.slice(0, 7)}.jsonl`);
      const set = (ms, hold) => fs.appendFileSync(supFile, line({ id, type: 'goal', op: 'set', at: new Date(Date.now() + ms).toISOString(), by: 'supervisor', hold }));
      set(0, { mode: 'drain', reason: 'x', fleet: D, undoes: 'f-20991231-000000001', host: 'h' });
      set(5, { mode: 'drain', reason: 'moving', fleet: D, move: true, host: 'h', prior: { mode: 'run' } });
      assert.equal(up().hold_view.mode, 'run', `${target}: the lines restart nothing`);
      assert.equal(json(run(old, ['duties', '--json'], STALE).out).upkeep, 'run');
      const f = json(run(old, ['metrics', '--json'], { ...SUP, ...STALE }).out).findings.filter((x) => x.kind === 'upkeep-move-stale');
      assert.equal(f.length, 1, `${target}: still stale ${JSON.stringify(f)}`);
      assert.match(run(old, ['log-check'], STALE).out, /ignored: /, `${target}: the fold set the lines aside`);
    } finally { F.done(); }
  }
});

// Review 15 N1: held hours count by move period, not by op: one op made a move again after each undo
// (drain --move, park --move over it, unpark, drain --move, twice) counts each period in full.
test('one op made a move again after each undo counts every period of held hours', () => {
  const F = setup('cycled-reused');
  const { old, run, G } = F;
  try {
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const ownerFile = path.join(F.logDir, `owner-${ago(0).slice(0, 7)}.jsonl`);
    const D = 'f-20261101-000000031';
    const set = (h, hold) => fs.appendFileSync(ownerFile, line({ id: G, type: 'goal', op: 'set', at: ago(h), by: 'owner', channel: 'cli', hold }));
    for (const [i, from, park, undo] of [[1, 17.5, 11.75, 11.7], [2, 11.6, 5.85, 5.8]]) {
      const M = `f-20261101-00000004${i}`;
      set(from, { mode: 'drain', reason: 'moving', fleet: D, move: true, prior: { mode: 'run' } });
      set(park, { mode: 'park', reason: 'moving', fleet: M, move: true, prior: { mode: 'drain', fleet: D } });
      set(undo, { mode: 'drain', fleet: D, undoes: M });
    }
    set(5.7, { mode: 'drain', reason: 'moving', fleet: D, move: true, prior: { mode: 'run' } });
    const [f] = json(run(old, ['metrics', '--json'], SUP).out).findings.filter((x) => x.kind === 'upkeep-moves-cycled');
    assert.ok(f, 'upkeep-moves-cycled');
    assert.equal(f.severity, 'high', JSON.stringify(f));
    assert.match(f.detail, /which could hold Upkeep 17\.\d hours of it/);
  } finally { F.done(); }
});

// Review 15 F2: a drain --move over a park op (a pause, or a move) can't be one move of the fleet, so it
// is refused, writing nothing, and names the way out. And the guard: across the mix of ops in force,
// goals run mid-op and goals holding themselves, a --move that exits 0 always leaves a real move,
// moving and holding Upkeep; one that refuses writes nothing.
test('every --move that succeeds is a real move holding Upkeep; one that cannot be refuses and writes nothing', () => {
  const F = setup('move-matrix');
  const { old, run, ok, G } = F;
  try {
    const B = F.owner(['goal', 'add', '--title', 'Beta']).split('\n')[0].trim();
    const C = F.owner(['goal', 'add', '--title', 'Gamma']).split('\n')[0].trim();
    // the log as it stands now, put back before each case
    const base = new Map(fs.readdirSync(F.logDir).map((f) => [f, fs.readFileSync(path.join(F.logDir, f))]));
    const reset = () => { for (const f of fs.readdirSync(F.logDir)) if (!base.has(f)) fs.rmSync(path.join(F.logDir, f)); for (const [f, b] of base) fs.writeFileSync(path.join(F.logDir, f), b); };
    let refused = 0, moved = 0;
    for (const prior of ['none', 'park', 'drain', 'park --move', 'drain --move']) {
      for (const ran of [false, true]) {
        for (const self of ['none', 'drain', 'park']) {
          for (const mode of ['park', 'drain']) {
            reset();
            const tag = `${prior} / ran ${ran} / self ${self} / ${mode} --move`;
            if (prior !== 'none') ok(old, ['fleet', ...prior.split(' ')], SUP);
            if (ran) F.owner(['goal', 'hold', G, 'run']);
            if (self !== 'none') F.owner(['goal', 'hold', C, self, '--reason', 'by hand']);
            const before = F.lines().length;
            const ignored = () => ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:'));
            const ignoredBefore = ignored();
            const r = run(old, ['fleet', mode, '--move'], SUP);
            if (r.status !== 0) {
              refused++;
              assert.equal(F.lines().length, before, `${tag}: a refusal writes nothing: ${r.err}`);
              assert.match(r.err, /fleet resume first|fleet un(park|drain) first/, `${tag}: names the way out`);
              continue;
            }
            moved++;
            assert.equal(json(ok(old, ['hello', '--json'])).fleet.moving, true, `${tag}: moving\n${r.out}`);
            assert.notEqual(F.mode('upkeep'), 'run', `${tag}: the move holds Upkeep\n${r.out}\n${JSON.stringify(F.upkeep().hold)}`);
            if (self !== 'none') assert.equal(json(ok(old, ['goal', 'show', C, '--json'])).hold.fleet ?? null, null, `${tag}: the self-held goal is left as it is`);
            assert.deepEqual(ignored().filter((l) => !ignoredBefore.includes(l)), [], `${tag}: the fold takes every line the move wrote`);
          }
        }
      }
    }
    assert.ok(moved > 0 && refused > 0, `${moved} moved, ${refused} refused`);
    // the reviewed case, named: a park pause, the owner runs a goal, then drain --move
    reset();
    ok(old, ['fleet', 'park'], SUP);
    F.owner(['goal', 'hold', G, 'run']);
    const r = run(old, ['fleet', 'drain', '--move'], SUP);
    assert.notEqual(r.status, 0);
    assert.match(r.err, /a drain --move over it can't cover the goals that op parks .*run fleet park --move \(it makes f-\S+ the move\), or fleet resume first, then fleet drain --move/);
    // two ops in force: a park pause holds Beta, a newer drain pause holds Alpha (run mid-park, then
    // drained): a park --move would tighten Alpha alone and leave Beta on the older op, so it refuses
    reset();
    ok(old, ['fleet', 'park'], SUP);
    F.owner(['goal', 'hold', G, 'run']);
    ok(old, ['fleet', 'drain'], SUP);
    const before = F.lines().length;
    const t = run(old, ['fleet', 'park', '--move'], SUP);
    assert.notEqual(t.status, 0, t.out);
    assert.match(t.err, new RegExp(`a park --move would leave \\d goal\\(s\\) held by f-\\S+ off the move \\(.*${B}.*\\), and a move holds Upkeep only with the rest of the fleet: .*or fleet resume first, then fleet park --move`));
    assert.equal(F.lines().length, before, 'nothing written');
  } finally { F.done(); }
});
