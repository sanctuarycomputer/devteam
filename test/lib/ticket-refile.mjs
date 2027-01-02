// The project ticket-refile.test.mjs and ticket-refile.refusals.test.mjs run ticket refile on (kit-2064).
// One project a file; each case writes its own log by hand, dated back, and runs the command on it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fleetFixture, json, line } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export const F = fleetFixture('refile');
export const LOG = path.join(F.old, 'docs/devteam/run/log'), PLANS = path.join(F.old, 'docs/devteam/project/log');
export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const MIN = 60000, T0 = Date.now() - 600 * MIN;
export const iso = (min) => new Date(T0 + min * MIN).toISOString();
export const idAt = (p, min, by) => `${p}-${iso(min).slice(0, 10).replace(/-/g, '')}-${iso(min).slice(11, 23).replace(/[:.]/g, '')}-${by}`;
export const fileOf = (by) => (by.startsWith('plan-') ? path.join(PLANS, `${by}.jsonl`) : path.join(LOG, /^(supervisor|owner)$/.test(by) ? `${by}-${iso(0).slice(0, 7)}.jsonl` : `${by}.jsonl`));
let made = [];
// every file with lines in it: the writers' of this machine, and the planners', which the command makes too
const files = () => [[LOG, /\.jsonl$/], [PLANS, /^plan-.*\.jsonl$/]].flatMap(([d, is]) => (fs.existsSync(d) ? fs.readdirSync(d) : []).filter((f) => is.test(f)).map((f) => path.join(d, f)));
// a case's log: lines by writer, each [minute, writer, fields], in the order of their minutes
export function log(lines) {
  for (const f of files()) fs.rmSync(f, { force: true });
  fs.rmSync(LOG, { recursive: true, force: true });
  made = [];
  for (const [min, by, o] of [...lines].sort((a, b) => a[0] - b[0])) {
    const f = fileOf(by);
    if (!made.includes(f)) { made.push(f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); }
    fs.appendFileSync(f, line({ op: 'new', ...(by === 'owner' ? { channel: 'cli' } : {}), ...o, at: iso(min), by }));
  }
}
export const read = (f) => cliRead(fs.readFileSync, fs, f, 'utf8');
export const all = () => files().flatMap((f) => read(f).split('\n').filter(Boolean).map((l) => JSON.parse(l)));
// the acts of a re-file, in order (the owner's question has the same class)
export const acts = () => all().filter((l) => l.type === 'act' && l.class === 'refile-ticket');
export const run = (args, role = SUP) => F.run(F.old, args, role);
export const ok = (args, role = SUP) => { const r = run(args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r; };
// refused: exit not 0, its own words, and not one line written
export const refused = (args, words, role = SUP) => { const n = all().length, r = run(args, role); assert.notEqual(r.status, 0, `${args.join(' ')} went ahead, not refused with ${words}: ${r.out}`); assert.match(r.err, words); assert.equal(all().length, n, 'nothing was written'); };
export const show = (id) => json(ok(['ticket', 'show', id]).out);

export const G = Object.fromEntries(['run', 'slow', 'park', 'drain', 'met', 'gone', 'born'].map((k, i) => [k, idAt('g', i, 'owner')]));
export const goal = (k, i, title, priority, more = {}) => [i, 'owner', { type: 'goal', id: G[k], title, status: 'ready', priority, outcome: 'it holds', preconditions: ['first part'], ...more }];
export const feature = (id, title, goals, stories) => [10, 'supervisor', { type: 'feature', id, title, goals, stories: stories.map((s) => ({ id: s, text: 'it works', release: 'v1.0.0' })) }];
export const ticket = (id, f, serves, more = {}, min = 20, by = 'supervisor') => [min, by, { type: 'ticket', id, title: `Work ${id.slice(3, 5)}`, feature: f, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves, depends_on: [], touches: [`${id}/**`], done_when: ['its check passes'], ...more }];
export const set = (min, by, o) => [min, by, { op: 'set', ...o }];
export const held = (min, k, mode, by = 'owner') => set(min, by, { type: 'goal', id: G[k], hold: { mode, reason: 'later' } });
export const BASE = [
  goal('run', 0, 'Fast checkout', 1), goal('slow', 1, 'Tidy billing', 3), goal('park', 2, 'Paused work', 2), goal('drain', 3, 'Winding down', 4), goal('met', 4, 'Done already', 5), goal('gone', 5, 'Let go', 6),
  held(100, 'park', 'park'), held(100, 'drain', 'drain'), set(30, 'owner', { type: 'goal', id: G.met, status: 'met' }), set(30, 'owner', { type: 'goal', id: G.gone, status: 'abandoned' }),
  feature('finv', 'Invoices', [G.slow], ['FA-S1', 'FA-S2']), feature('fpay', 'One page checkout', [G.run], ['FB-S1', 'FB-S2']), feature('fheld', 'Loyalty points', [G.park], ['FH-S1']), feature('fdrain', 'Old exports', [G.drain], ['FD-S1']), feature('fover', 'Finished things', [G.met, G.gone], ['FO-S1']), feature('fboth', 'Two goals', [G.park, G.run], ['FM-S1']),
  ticket('ch-01-move', 'finv', ['FA-S1'], { depends_on: ['ch-02-mate'], held: 'waits on the vendor', held_for: ['ch-02-mate'] }), ticket('ch-02-mate', 'finv', ['FA-S1']), ticket('ch-03-only', 'finv', ['FA-S2']),
  ticket('ch-04-paused', 'fheld', ['FH-S1']), ticket('ch-05-paused', 'fheld', ['FH-S1']), ticket('ch-06-drained', 'fdrain', ['FD-S1']), ticket('ch-07-drained', 'fdrain', ['FD-S1']),
  ticket('ch-30-pays', 'fpay', ['FB-S1']), ticket('ch-08-chore', 'chores', [], { kind: 'chore', notes: 'upkeep' }), ticket('ch-09-fix', 'chores', [], { kind: 'fix', notes: 'an incident' }), ticket('ch-10-spike', 'finv', [], { kind: 'spike', notes: 'to learn' }),
];
export const refile = (id, f, serves, ...more) => ['ticket', 'refile', id, '--feature', f, ...(serves ? ['--serves', ...[].concat(serves)] : []), '--why', 'it is about the checkout page', ...more];
export const Q = (n) => idAt('q', n, 'supervisor');
// a question to re-file a ticket, and the owner's answer
export const asked = (n, o = {}, answer = 'Yes') => [
  [n, 'supervisor', { type: 'question', id: Q(n), kind: 'owner-decision', class: 'refile-ticket', scope: 'feature:fpay', ticket: 'ch-04-paused', question: 'May the points ticket move to One page checkout, which would start it?', recommendation: 'Yes', ...o }],
  ...(answer ? [set(n + 1, 'owner', { type: 'question', id: Q(n), answer })] : []),
];
