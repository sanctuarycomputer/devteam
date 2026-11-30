// Upkeep is never paused (the owner's ruling, 2026-11-30; constitution §3): `goal hold upkeep` takes
// only run, and the dashboard offers no Drain or Park for it (one sent anyway is refused, saying why); a park or drain of Upkeep already in the
// log counts for nothing on read; a fleet park or drain that is a pause leaves Upkeep running (its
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
    assert.equal(ignored.length, 2, ignored.join('\n'));
    for (const l of ignored) assert.match(l, RULING);
  } finally { F.done(); }
});

test('a fleet park or drain as a pause leaves Upkeep running; a move holds it, and undoing the move runs it again', () => {
  const F = setup('fleet');
  const { old, owner, G } = F;
  try {
    // a pause: the goal parks, Upkeep runs, and the fleet still reads as parked
    assert.match(owner(['fleet', 'park', '--reason', 'a quiet week']), /Upkeep keeps running/);
    assert.equal(F.mode(G), 'park');
    assert.equal(F.mode('upkeep'), 'run');
    assert.deepEqual(F.ok(old, ['log-check']).split('\n').filter((l) => l.startsWith('ignored:')), [], 'the pause wrote no hold on Upkeep for the fold to ignore');
    const h = json(F.ok(old, ['hello', '--json']));
    assert.equal(h.fleet.mode, 'park', 'a paused fleet reads as parked');
    assert.deepEqual(h.fleet.goals, { run: 0, drain: 0, park: 1 }, 'Upkeep running is no part of whether the fleet is held');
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
    assert.equal(F.mode(G), 'drain');
    assert.equal(F.mode('upkeep'), 'run');
    owner(['fleet', 'undrain']);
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
