// Auto-start never starts a ticket that waits its turn behind a ready one ahead of it (graph-order), as
// it never starts one overlapping a running ticket: the auto-start region of devteam.mjs cut out and run
// under node:vm with nothing in scope, as auto-start.rules does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'docs', 'devteam', 'scripts', 'devteam.mjs'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `${a} … ${b} marks a block in devteam.mjs`); return src.slice(i, j); };
const R = vm.runInContext(`${cut('/* auto-start start */', '/* auto-start end */')}\n;({ autoStartDecide, autoStartRefusal })`, vm.createContext({}));

const G = 1024 ** 3;
const MIN = 60000;
const T0 = Date.parse('2026-12-08T12:00:00Z');
const row = (id, extra = {}) => ({ id, component: 'api', kind: 'feature', mode: 'build', ...extra });
const base = (ready) => {
  const tickets = Object.fromEntries(ready.map((r) => [r.id, { first: T0 - 10 * MIN, last: T0 - MIN, waited: true }]));
  return { now: T0, mode: 'always', ready, active: ['x-09'], perComponent: { api: 1 }, caps: { max_active_tickets: null, max_active_per_component: null }, memory: { inUse: 24 * G, max: 48 * G, ceiling: 0.8 }, load: { avg5: 6, max: 18 }, fleet: null, launched: ['x-09'], supervisorAt: T0 - 60 * MIN, startsAt: [], state: { at: T0 - MIN, blocked: false, tickets } };
};

test('a ticket waiting its turn is not started; the one ahead of it, or a free one, is', () => {
  const behind = row('a-01', { waits_turn: { behind: 'a-03', parts: ['src/x.js'] } });
  assert.equal(R.autoStartDecide(base([behind, row('a-02')])).start?.id, 'a-02');
  const alone = R.autoStartDecide(base([behind]));
  assert.equal(alone.start, null);
  // not on auto-start's list at all: it isn't waiting for room, so no tick wakes the supervisor for it
  assert.equal(alone.idle, 'nothing ready');
  assert.equal(alone.state.tickets['a-01'], undefined);
  assert.equal(alone.state.blocked, false);
  assert.match(R.autoStartRefusal('a-01', base([behind])), /^a-01 waits its turn for src\/x\.js behind a-03$/);
  assert.equal(R.autoStartRefusal('a-02', base([behind, row('a-02')])), null);
});
