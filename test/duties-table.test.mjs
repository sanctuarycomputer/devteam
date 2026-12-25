// Upkeep's built-in duties carry their state (research report on idle-gated work, fix 2): each row of
// `duties --json` and dashboard-data's upkeep.recurring.builtin says ok, due or overdue and by how many
// whole days; only a merged research spike (<component>-<NN>-research-…) is a research run; a feature
// finished since the last retro brings the retro forward; while Upkeep runs, hello's duties lists the
// overdue ones for box-status and its pulse's attention has one short "Overdue: …" line for the hub's
// card, never its alert (the "!" and a push to the owner). The operator reads `duties` too. Run with TMUX unset: no fixture here starts a tmux server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { monoFixture, line, testDir } from './lib/kit.mjs';

const DAY = 86400000;
const T_OUT = 120000;
const FREEZE = `--import=${pathToFileURL(path.join(testDir, 'lib', 'freeze-clock.mjs'))}`;
const iso = (ms) => new Date(ms).toISOString();
const stamp = (at) => `${at.slice(0, 10).replace(/-/g, '')}-${at.slice(11, 23).replace(/[:.]/g, '')}`;

// at: the instant every command of the fixture's kit reads as now (the real clock unless given)
function setup(name, { at = null } = {}) {
  // pinned, its HOME is its own too: the kit dates its cache files (~/.cache/devteam) by its clock
  const F = monoFixture(`duties-${name}`, { home: at !== null });
  const { old } = F;
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const env = (role) => { const e = { ...F.env(role ? { DEVTEAM_ROLE: role } : {}) }; delete e.DEVTEAM_TICKET; if (!role) delete e.DEVTEAM_ROLE; return at === null ? e : { ...e, NODE_OPTIONS: FREEZE, DEVTEAM_TEST_FREEZE_AT: iso(at) }; };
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
  // a ticket (a chores spike unless said), and its landing on main: a commit whose subject starts with
  // its id, dated at ms
  const merged = (id, ms, { feature = 'chores', kind = 'spike' } = {}) => {
    hand({ type: 'ticket', id, title: id, feature, component: 'ops', kind, size: 'S', risk: 'normal', serves: [], notes: `a ${kind}`, depends_on: [], touches: [`docs/devteam/project/tickets/${id}/**`], done_when: ['its write-up is on main'] }, ms - DAY);
    const e = { ...process.env, GIT_COMMITTER_DATE: iso(ms), GIT_AUTHOR_DATE: iso(ms) };
    execFileSync('git', ['commit', '-q', '--allow-empty', '-m', `${id}: merged`], { cwd: old, env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    F.g(['push', '-q', 'origin', 'main'], old);
    F.g(['fetch', '-q', 'origin'], old);
  };
  const spikeMerged = (id, ms) => merged(id, ms);
  const duties = (role) => Object.fromEntries(JSON.parse(ok(['duties', '--json'], role)).duties.map((d) => [d.name, d]));
  // the project's own alert: the box's (~/.box/alert, on a real box) folded at its end comes off
  const hello = () => {
    const h = JSON.parse(ok(['hello', '--json', '--no-kit']));
    const a = h.alert ?? null, x = h.box_alert;
    return { ...h, alert: !a || !x ? a : a === x ? null : a.endsWith(` · ${x}`) ? a.slice(0, -(x.length + 3)) : a };
  };
  return { ...F, dt, ok, hand, started, retroAt, merged, spikeMerged, duties, hello };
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
    // a feature finished since that retro: the retro is due from then, well before its week is up
    F.merged('ops-05-export-csv', Date.now() - 12 * 3600000, { feature: 'export', kind: 'fix' });
    const early = F.duties().retro;
    assert.deepEqual([early.state, early.overdue_days], ['due', 0], `a finished feature brings the retro forward: ${JSON.stringify(early)}`);
    assert.ok(Date.parse(early.next_due) < Date.parse(early.next_at), 'due before last run plus the interval');
    assert.match(F.ok(['retro', '--due']), /feature export finished/);
    // a duty with no due rule in code has no state
    assert.deepEqual([F.duties()['kit-sync'].state, F.duties().sensors.state], [null, null]);
  } finally { F.done(); }
});

test("a feature finished after the day's retro closed waits for the next date's retro: no duty:retro move before 00:00Z", () => {
  // the kit's clock is pinned at 16:00Z tomorrow, after every real time the fixture writes, so no run
  // crosses a 00:00Z however late it starts. Never wait for the date to turn instead: that blocked this
  // file for up to 3 minutes near 00:00Z, past its 120 s watchdog
  const H = 3600000;
  const now = Date.now() - (Date.now() % DAY) + DAY + 16 * H;
  const F = setup('retro-twice', { at: now });
  try {
    const midnight = now - (now % DAY);
    const today = iso(midnight).slice(0, 10);
    const yesterday = iso(midnight - DAY).slice(0, 10);
    const tomorrow = iso(midnight + DAY);
    // the steps today sit 2 hours apart, 02:00Z to 14:00Z
    const step = 2 * H;
    const closed = (date, ms) => F.hand({ type: 'observation', source: 'supervisor', kind: 'retro', subject: 'project', detail: 'retro', source_ref: `project/retros/${date}.md`, refs: [] }, ms);
    const moves = () => JSON.parse(F.ok(['moves', '--json'])).moves.filter((m) => m.subject === 'duty:retro');
    // yesterday's retro closed at 01:00 and a feature finished at 02:00: it went into today's retro,
    // due from 00:00Z today, not owed since yesterday 02:00
    closed(yesterday, midnight - DAY + H);
    F.merged('ops-05-export-csv', midnight - DAY + 2 * H, { feature: 'export', kind: 'fix' });
    const [d] = moves();
    assert.equal(d?.since, iso(midnight), `due since 00:00Z: ${JSON.stringify(moves())}`);
    // today's retro closed (its file is retros/<today>.md, one per UTC date), and a feature finished since
    closed(today, midnight + step);
    F.merged('ops-06-import-csv', midnight + 2 * step, { feature: 'import', kind: 'fix' });
    const r = F.duties().retro;
    assert.deepEqual([r.state, r.next_due], ['ok', tomorrow.replace(/\.\d{3}Z$/, 'Z')], `due at 00:00Z, not now: ${JSON.stringify(r)}`);
    const due = F.dt(['retro', '--due']);
    assert.equal(due.status, 1, due.text);
    assert.match(due.out, new RegExp(`due at ${tomorrow.slice(0, 10)} 00:00Z, in the next date's retro`));
    assert.deepEqual(moves(), [], 'no move owed before the date turns');
    // a retro whose file is yesterday's, closed today (past midnight): today's date is free, so a feature
    // finished since is due when it finished
    closed(yesterday, midnight + 3 * step);
    const fin = midnight + 4 * step;
    F.merged('ops-07-sync-csv', fin, { feature: 'sync', kind: 'fix' });
    assert.match(F.ok(['retro', '--due']), /feature sync finished/);
    const [m] = moves();
    assert.equal(m?.move, 'hold-retro', JSON.stringify(moves()));
    assert.equal(Date.parse(m.since), Math.floor(fin / 1000) * 1000, 'due since the feature finished (its commit, to the second)');
    // a file named for no real date counts as the close day's, and nothing throws
    closed('2000-13-45', midnight + 5 * step);
    const odd = F.dt(['retro', '--due']);
    assert.match(odd.out, /^not due/, odd.text);
    assert.equal(JSON.parse(F.ok(['dashboard-data'])).ooda.retro.last_date, today, 'the last retro\'s date is its close day');
    assert.deepEqual(moves(), []);
    // a file named for a later day than its close waits no later than the close day's next midnight
    closed(iso(midnight + 9 * DAY).slice(0, 10), midnight + 6 * step);
    F.merged('ops-08-merge-csv', midnight + 7 * step, { feature: 'merge', kind: 'fix' });
    assert.match(F.dt(['retro', '--due']).out, new RegExp(`due at ${tomorrow.slice(0, 10)} 00:00Z`));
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
    // "research" further in, not as its slug's start, is no research spike either
    F.spikeMerged('ops-04-old-05-research-notes', Date.now() - 2 * DAY);
    assert.deepEqual([F.duties().research.last_at, F.duties().research.state], [null, 'overdue'], 'research only as the slug after <component>-<NN>-');
    F.spikeMerged('ops-03-research-review-tools', Date.now() - 2 * DAY);
    const done = F.duties().research;
    assert.ok(done.last_at, JSON.stringify(done));
    assert.deepEqual([done.state, done.overdue_days], ['ok', 0]);
  } finally { F.done(); }
});

test("hello lists overdue duties in duties and the hub card's attention, never in its alert; the operator reads duties", () => {
  const F = setup('hello');
  const line = (h) => (h.pulse?.attention ?? []).filter((t) => /^Overdue:/.test(t));
  try {
    assert.equal(F.hello().alert ?? null, null, 'nothing overdue: no alert');
    assert.deepEqual(F.hello().duties, []);
    assert.deepEqual(line(F.hello()), []);
    F.started(Date.now() - 19 * DAY);
    F.retroAt(Date.now() - 14 * DAY);
    const h = F.hello();
    // the alert is the hub's "!" and a push to the owner's devices, and a day count would push daily
    assert.equal(h.alert ?? null, null, 'an overdue duty is not in the alert');
    assert.deepEqual(h.duties, [{ name: 'retro', overdue_days: 7 }, { name: 'research', overdue_days: 12 }]);
    assert.deepEqual(line(h), ['Overdue: retro 7 days, research 12 days'], 'one line on the hub card');
    // the operator may read the table, and reading writes nothing
    const status = F.g(['status', '--porcelain'], F.old);
    assert.equal(F.duties('operator').retro.overdue_days, 7);
    assert.match(F.ok(['duties'], 'operator'), /^retro .*overdue 7 days$/m);
    assert.equal(F.g(['status', '--porcelain'], F.old), status);
    // a pause never holds Upkeep (the owner's 2026-11-30 ruling): the overdue line stays
    F.ok(['fleet', 'park', '--reason', 'a quiet week', '--owner'], null);
    assert.deepEqual(F.hello().duties, [{ name: 'retro', overdue_days: 7 }, { name: 'research', overdue_days: 12 }], 'a paused fleet still says what is overdue');
    // Upkeep held by a move: its duties wait on purpose, and the hub says nothing
    F.ok(['fleet', 'park', '--move', '--reason', 'moving', '--owner'], null);
    const held = F.hello();
    assert.deepEqual([held.alert ?? null, held.duties, line(held)], [null, [], []]);
    assert.equal(F.duties().retro.state, 'overdue', 'the table still says how late it is');
  } finally { F.done(); }
});
