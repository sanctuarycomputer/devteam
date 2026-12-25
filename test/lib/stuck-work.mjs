// What the stuck-work tests share: a fixture project driven through the real CLI, with time moved by
// hand-dated log lines and runs whose Date.now is shifted forward (never by sleeping). Stuck work is
// listed on the dashboard (dashboard-data's stuck_work), never asked about.
import { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fleetFixture, json, line } from './kit.mjs';
import { cliRead } from './cli-source.mjs';

export { json, line };

export const SUP = { DEVTEAM_ROLE: 'supervisor' };
export const H = 3600000;
const first = (s) => s.split('\n')[0].trim();
const projects = [];
after(() => { for (const p of projects) p.F.done(); });

export function project(name, settings = null) {
  const F = fleetFixture(`swr-${name}`);
  const { old, ok } = F;
  if (settings) {
    const sf = path.join(old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"forge": "git"', `"forge": "git", ${Object.entries(settings).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}`));
    F.g(['add', '-A'], old); F.g(['commit', '-qm', 'settings'], old); F.g(['push', '-q', 'origin', 'main'], old);
  }
  const sup = (args) => ok(old, args, SUP);
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  let O = null;
  const origin = () => (O ??= first(sup(['observe', '--subject', 'project', '--kind', 'note', '--detail', 'where the test goals came from'])));
  const P = {
    F, sup,
    raw: (args, { hours = 0, role = SUP } = {}) => {
      const e = { ...F.env(role), ...(hours ? { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`const now = Date.now; Date.now = () => now() + ${hours * H};`)}` } : {}) };
      const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: e, encoding: 'utf8' });
      return { status: r.status, out: r.stdout, err: r.stderr };
    },
    ready: (title) => {
      const G = first(sup(['goal', 'add', '--title', title, '--outcome', `${title} holds`, '--measure', 'the owner says it holds', '--target', '1', '--unit', 'attested', '--direction', 'up', '--source', 'owner', '--question', `Does ${title} hold?`, '--non-goals', 'none', '--preconditions', 'first part', 'second part', '--priority', '1', '--from', origin()]));
      sup(['goal', 'set', G, '--milestones', JSON.stringify([{ title: 'all of it', target: 1, preconditions: [1, 2], tickets: 2 }])]);
      ok(old, ['goal', 'decide', G, 'approve', '--force']);
      return G;
    },
    feature: (slug, G) => sup(['feature', 'add', slug, '--json', JSON.stringify({ title: `Feature ${slug}`, goals: [G], preconditions: [`${G}#1`, `${G}#2`], stories: [{ id: `${slug.toUpperCase()}-S1`, text: 'it works', release: 'v1.0.0' }] })]),
    ticket: (id, feature, title, deps = []) => sup(['ticket', 'add', id, '--json', JSON.stringify({ title, feature, component: 'ch', kind: 'build', size: 'S', risk: 'normal', serves: [], depends_on: deps, touches: [`${id}/**`], done_when: ['its check passes in CI'] })]),
    // held, reviewed today: past the date (the day after it, UTC) their move is the supervisor's own
    holdToday: (id) => sup(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date().toISOString().slice(0, 10)]),
    move: (id, hours = 0) => { const m = json(P.raw(['moves', '--json'], { hours }).out).moves.find((x) => x.subject === `ticket:${id}`); assert.ok(m, id); return m; },
    // the finding subject of a ticket's move, as metrics prints it (move-stalled <subject>)
    moveKey: (id, hours = 0) => { const m = P.move(id, hours); return `${m.subject} ${m.move}:${m.ref?.id ?? ''}`; },
    // a stuck move's ack names its next step and a date: a day on
    ack: (id, hours, why) => P.raw(['ack', 'move-stalled', P.moveKey(id, hours), '--reason', why, '--next', 'ask the carrier', '--by', new Date(Date.now() + (hours + 24) * H).toISOString()], { hours }),
    holdOn: (id, hours, days) => { const r = P.raw(['ticket', 'hold', id, '--reason', 'waits for the carrier contract', '--for', 'external:the carrier contract', '--until', new Date(Date.now() + (hours + 24 * days) * H).toISOString().slice(0, 10)], { hours }); assert.equal(r.status, 0, r.err); },
    metrics: (hours = 0) => { const r = P.raw(['metrics', '--json'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out); },
    // the dashboard's Stuck work list, as dashboard-data serves it (no key: none)
    stuck: (hours = 0) => { const r = P.raw(['dashboard-data'], { hours }); assert.equal(r.status, 0, r.err); return json(r.out).stuck_work ?? []; },
    // every stuck-work question in the log: this kit asks none
    asked: () => json(ok(old, ['questions', '--all', '--json'])).filter((q) => q.class === 'stuck-work'),
    // a line in the supervisor's log as the kit would have written it, at a time of the test's choosing
    hand: (o, atMs) => {
      const d = new Date(atMs);
      const dir = path.join(old, 'docs/devteam/run/log');
      const id = `o-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${d.toISOString().slice(11, 23).replace(/[:.]/g, '')}-supervisor`;
      fs.appendFileSync(path.join(dir, `supervisor-${d.toISOString().slice(0, 7)}.jsonl`), line({ op: 'new', type: 'observation', ...o, id, at: d.toISOString(), by: 'supervisor' }));
      return id;
    },
  };
  projects.push(P);
  return P;
}
// hours from now to its hold date's end (the day after today, UTC), and more past it
export const pastToday = (more) => Math.ceil((Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`) + 24 * H - Date.now()) / H) + more;

// the checkout's kit, whose functions the tests take by name (kit-code.mjs)
export const KIT = fileURLToPath(new URL('../../docs/devteam', import.meta.url));
