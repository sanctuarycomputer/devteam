// What the upkeep-moves test files share: a fleet with one goal, and what its tests read of it.
//
// Fleet moves and goals that hold themselves (reviews 12 to 15): a move never takes or changes a goal
// held by its own hold, the undo removes exactly what it wrote, a --move that can't be one move of the
// fleet refuses, every --move that succeeds holds Upkeep, and a move's bound and held hours come only
// from lines the log accepted. Split from upkeep-never-paused.test.mjs to keep each file in CI's limit.
import { beforeEach } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { json, monoFixture } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export const SUP = { DEVTEAM_ROLE: 'supervisor' };

export function setup(name) {
  const F = monoFixture(`upkeep-${name}`);
  const { old, run, ok } = F;
  const first = (s) => s.split('\n')[0].trim();
  const Q = first(ok(old, ['ask', '--question', 'Ship it?', '--choices', '[{"label":"Yes"},{"label":"No"}]'], SUP));
  const G = first(ok(old, ['goal', 'add', '--title', 'Alpha', '--priority', '1', '--from', Q], SUP));
  const logDir = path.join(old, 'docs/devteam/run/log');
  const lines = () => fs.readdirSync(logDir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => cliRead(fs.readFileSync, fs, path.join(logDir, f), 'utf8').split('\n').filter(Boolean));
  const owner = (args) => ok(old, [...args, '--owner']);
  const upkeep = () => json(ok(old, ['goal', 'show', 'upkeep', '--json']));
  const mode = (id) => (id === 'upkeep' ? upkeep().hold_view.mode : json(ok(old, ['goal', 'show', id, '--json'])).hold_view?.mode ?? json(ok(old, ['goal', 'show', id, '--json'])).hold?.mode ?? 'run');
  const status = () => run(old, ['fleet', 'status', '--no-fetch'], SUP);
  return { ...F, G, lines, owner, upkeep, mode, status, logDir };
}

// Every test here blocks (spawnSync), so node --test would print no result until the file ends, and run.mjs's
// timeout could name no test. One turn of the event loop before each lets the results so far out.
beforeEach(() => new Promise((r) => { setImmediate(r); }));
