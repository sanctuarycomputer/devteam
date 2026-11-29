// Upkeep's built-in duties carry their state (research report on idle-gated work, fix 2): each row of
// `duties --json` and dashboard-data's upkeep.recurring.builtin says ok, due or overdue and by how many
// whole days; only a merged research spike (slug research-…) is a research run; hello's alert has one
// short "Overdue: …" line while Upkeep runs, and hello's duties lists them for box-status. The operator
// reads `duties` too. Run with TMUX unset: no fixture here starts a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { monoFixture, line } from './lib/kit.mjs';

const DAY = 86400000;
const T_OUT = 120000;
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

function setup(name) {
  const F = monoFixture(`duties-${name}`);
  const { old } = F;
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (role) => { const e = { ...F.env(role ? { DEVTEAM_ROLE: role } : {}) }; delete e.DEVTEAM_TICKET; if (!role) delete e.DEVTEAM_ROLE; return e; };
  const dt = (args, role = 'supervisor') => { const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(role), encoding: 'utf8', timeout: T_OUT }); return { status: r.status, out: (r.stdout ?? '').trim(), text: `${r.stdout ?? ''}\n${r.stderr ?? ''}` }; };
  const ok = (args, role) => { const r = dt(args, role); assert.equal(r.status, 0, `${args.join(' ')}: ${r.text}`); return r.out; };
  const logDir = path.join(old, 'docs/devteam/run/log');
  let n = 0;
  // a line as `by` would have written it at ms, in its writer's file
  const hand = (o, ms, by = 'supervisor') => {
    const t = iso(ms + (n++ % 1000));
    const id = o.id ?? `${{ observation: 'o', phase: 'h' }[o.type]}-${stamp(t)}-${by}`;
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, by === 'supervisor' ? `supervisor-${t.slice(0, 7)}.jsonl` : `${by}.jsonl`), line({ op: 'new', ...o, id, at: t, by }));
    return id;
  };
  // work started at ms: a worker's first phase line
  const started = (ms) => hand({ type: 'phase', from: null, to: 'starting', note: 'started' }, ms, 'ops-01-start');
  const retroAt = (ms) => hand({ type: 'observation', source: 'supervisor', kind: 'retro', subject: 'project', detail: 'retro' }, ms);
  // a chores spike, and its landing on main: a commit whose subject starts with its id, dated at ms
  const spikeMerged = (id, ms) => {
    hand({ type: 'ticket', id, title: id, feature: 'chores', component: 'ops', kind: 'spike', size: 'S', risk: 'normal', serves: [], notes: 'a spike', depends_on: [], touches: [`docs/devteam/project/tickets/${id}/**`], done_when: ['its write-up is on main'] }, ms - DAY);
    const e = { ...process.env, GIT_COMMITTER_DATE: iso(ms), GIT_AUTHOR_DATE: iso(ms) };
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: merged`], { cwd: old, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    F.g(['push', '-q', 'origin', 'main'], old);
    F.g(['fetch', '-q', 'origin'], old);
  };
  const duties = (role) => Object.fromEntries(JSON.parse(ok(['duties', '--json'], role)).duties.map((d) => [d.name, d]));
  // the project's own alert: the box's (~/.box/alert, on a real box) folded at its end comes off
  const hello = () => {
    const h = JSON.parse(ok(['hello', '--json', '--no-kit']));
    const a = h.alert ?? null, x = h.box_alert;
    return { ...h, alert: !a || !x ? a : a === x ? null : a.endsWith(` · ${x}`) ? a.slice(0, -(x.length + 3)) : a };
  };
  return { ...F, dt, ok, hand, started, retroAt, spikeMerged, duties, hello };
}

test('a retro 9 days old, every 7 days: its row reads overdue by 2 days, on duties and the dashboard', () => {
  const F = setup('retro');
  try {
    const last = Date.now() - 9 * DAY;
    F.retroAt(last);
    const r = F.duties().retro;
    assert.deepEqual([r.every, r.state, r.overdue_days], ['7d', 'overdue', 2], JSON.stringify(r));
    assert.equal(Date.parse(r.next_due) - Date.parse(r.last_at), 7 * DAY, 'due a week after the last');
    const b = JSON.parse(F.ok(['dashboard-data'])).upkeep.recurring.builtin.find((x) => x.name === 'retro');
    assert.deepEqual([b.state, b.overdue_days, b.next_due], ['overdue', 2, r.next_due], 'the Built in table has the same row');
    // one closed since: on time again
    F.retroAt(Date.now() - DAY);
    assert.deepEqual([F.duties().retro.state, F.duties().retro.overdue_days], ['ok', 0]);
    // a duty with no due rule in code has no state
    assert.deepEqual([F.duties()['kit-sync'].state, F.duties().sensors.state], [null, null]);
  } finally { F.done(); }
});

test("a feature's spike doesn't reset research; a merged research spike does", () => {
  const F = setup('research');
  try {
    // work started 20 days ago, so research has been due since day 7
    F.started(Date.now() - 20 * DAY);
    const before = F.duties().research;
    assert.deepEqual([before.last_at, before.state, before.overdue_days], [null, 'overdue', 13], JSON.stringify(before));
    F.spikeMerged('ops-02-queue-depth-spike', Date.now() - 2 * DAY);
    const after = F.duties().research;
    assert.deepEqual([after.last_at, after.state, after.overdue_days], [null, 'overdue', 13], `a feature's spike is no research: ${JSON.stringify(after)}`);
    F.spikeMerged('ops-03-research-review-tools', Date.now() - 2 * DAY);
    const done = F.duties().research;
    assert.ok(done.last_at, JSON.stringify(done));
    assert.deepEqual([done.state, done.overdue_days], ['ok', 0]);
  } finally { F.done(); }
});

test('hello shows one Overdue line while Upkeep runs, and lists the duties for box-status; the operator reads duties', () => {
  const F = setup('hello');
  try {
    assert.equal(F.hello().alert ?? null, null, 'nothing overdue: no alert');
    assert.deepEqual(F.hello().duties, []);
    F.started(Date.now() - 19 * DAY);
    F.retroAt(Date.now() - 14 * DAY);
    const h = F.hello();
    assert.equal(h.alert, 'Overdue: retro 7 days, research 12 days');
    assert.deepEqual(h.duties, [{ name: 'retro', overdue_days: 7 }, { name: 'research', overdue_days: 12 }]);
    // the operator may read the table, and reading writes nothing
    const status = F.g(['status', '--porcelain'], F.old);
    assert.equal(F.duties('operator').retro.overdue_days, 7);
    assert.match(F.ok(['duties'], 'operator'), /^retro .*overdue 7 days$/m);
    assert.equal(F.g(['status', '--porcelain'], F.old), status);
    // Upkeep held: its duties wait on purpose, and the hub says nothing
    F.ok(['goal', 'hold', 'upkeep', 'park', '--reason', 'a quiet week', '--owner'], null);
    assert.equal(F.hello().alert ?? null, null);
    assert.equal(F.duties().retro.state, 'overdue', 'the table still says how late it is');
  } finally { F.done(); }
});
