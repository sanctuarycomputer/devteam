// The Library shows pushes from other machines (kit-750): while the Library or a viewer is open, the
// dashboard fetches origin (main into refs/remotes/origin/<main>, every branch into the kit's own
// refs/devteam-remote/*, --refmap= so nothing else is written) once an interval, one fetch at a time,
// bounded (its process group killed at the timeout), backing off after a failure and saying so; an
// artifact pushed to origin's main shows and an open viewer of it reloads; an origin branch that changes
// project/artifacts/<slug>/ against main (not merged, not squash-merged) shows as a draft from another
// machine, served from that ref's tree after the artifact checks; a local worktree's draft still wins.
// A real dashboard on a fleet fixture whose origin is a bare repo; "the other machine" is a second clone
// that pushes. A git shim on the dashboard's PATH logs every fetch (time, cwd, env, argv, exit) and can
// make one hang with a child of its own. Intervals are shortened by DEVTEAM_ARTIFACT_FETCH_MS /
// _BACKOFF_MS / _TIMEOUT_MS; one case reads the defaults. Budgets are derived from a timed build.
// The Chrome case is in artifact-remote.chrome.test.mjs and the helpers in lib/artifact-remote-fixture.mjs (kit-859).
// Ports: none of its own (lib/kit.mjs's freePort)
// kit-1206: split from test/artifact-remote.test.mjs (the back-off, D1-D3 D8-D10)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { sleep, INT, art, getJson, remoteStatus, library, row, bytes, within, demand, snapshot, dirsNamed, setup } from './lib/artifact-remote-fixture.mjs';


test('artifact remote main: the defaults are a fetch at once, then a 30 s cadence, and a 5 min back-off (part 2 of 2: the back-off)', { timeout: 180000 }, async (t) => {
  const { F, start } = await setup(t, 'remote-defaults');
  // origin unreachable: the next fetch fails, and the one after waits 5 min
  F.g(['remote', 'set-url', 'origin', path.join(F.base, 'nowhere.git')], F.old);
  const { B } = await start({ DEVTEAM_ARTIFACT_FETCH_MS: undefined });
  const stop = demand(B);
  t.after(stop);
  const bad = await within(45000, async () => { const s = await remoteStatus(B); return s.ok === false && s; }, 'M6: a failed fetch');
  assert.equal(bad.stale, true);
  assert.ok(Math.abs(Date.parse(bad.next_at) - Date.parse(bad.fetched_at) - 300000) < 1500, `M6: back-off 5 min (${bad.next_at} vs ${bad.fetched_at})`);
});

test('artifact remote drafts: an origin branch that changes an artifact shows as a draft from another machine, served from its ref (part 1 of 3: D1-D3 D8-D10)', { timeout: 400000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-drafts');
  // D3: landed-one on main, a branch from that main with its own artifact, then main changes landed-one
  other.push('main', 'landed-one', art('landed v1'));
  other.push('ticket/old-base', 'own-mock', art('own'));
  other.push('main', 'landed-one', art('landed v2'));
  // D8: one branch squash-merged and kept, one merge-committed and kept; main changes both artifacts after
  other.push('ticket/sq-01', 'sq-mock', art('sq v1'));
  other.land('ticket/sq-01', 'squash');
  other.push('ticket/mc-01', 'mc-mock', art('mc v1'));
  other.land('ticket/mc-01', 'merge');
  other.push('main', 'sq-mock', art('sq v2 on main'));
  other.push('main', 'mc-mock', art('mc v2 on main'));
  // D9: two branches change one slug, the second a second later
  other.push('ticket/two-a', 'two-mock', art('two a'));
  await sleep(1100);
  other.push('ticket/two-b', 'two-mock', art('two b'));
  // D10: an orphan branch
  other.orphan('orphan/x', 'orphan-mock', art('orphan'));
  F.g(['pull', '-q', 'origin', 'main'], F.old);
  // the checkout's own remote-tracking refs for every branch, as a supervisor's fetch leaves them
  F.g(['fetch', '-q', 'origin'], F.old);
  // final-1 F5: a branch this machine has too is its own pushed work, never from another machine
  other.push('ticket/mine', 'mine-mock', art('mine'));
  F.g(['fetch', '-q', 'origin'], F.old);
  F.g(['branch', '-q', 'ticket/mine', 'origin/ticket/mine'], F.old);
  const { B, L, LW } = await start();
  const stop = demand(B);
  t.after(stop);
  const before = snapshot(F);
  // D1
  const tree = other.push('ticket/far-01', 'far-mock', art('far v1', { 'style.css': 'p { color: red }' }));
  const r1 = await within(L, async () => row(await library(B), 'far-mock', 'origin:ticket/far-01'), 'D1: the branch draft listed');
  assert.equal(r1.branch, 'ticket/far-01', 'D1: labelled with its branch');
  assert.equal(r1.remote, true, 'D1: from another machine');
  assert.equal(r1.error, null, 'D1: no error');
  assert.equal(r1.title, 'far v1');
  assert.equal(r1.updated_at, other.tipTime('ticket/far-01'), "D1: updated_at is the tip's committer date");
  assert.equal((await library(B)).find((a) => a.slug === 'mine-mock'), undefined, "F5: this machine's own branch is no draft from another machine");
  const page = await bytes(B, '/artifact/origin/ticket%2Ffar-01/far-mock/');
  assert.equal(page.status, 200, 'D1: served');
  assert.equal(page.text, F.g(['cat-file', 'blob', `${tree}:index.html`], other.dir), 'D1: the branch blob, byte for byte');
  assert.equal((await bytes(B, '/artifact/origin/ticket%2Ffar-01/far-mock/style.css')).text, 'p { color: red }', 'D1: its other files');
  // the viewer's reads of it (task-3 F5): its version, and its fingerprint by the async lookup
  const tip = F.g(['rev-parse', 'origin/ticket/far-01'], other.dir);
  const vers = await getJson(B, '/api/artifact-versions?slug=far-mock');
  assert.equal(vers.status, 200, 'D1: its versions');
  assert.deepEqual(vers.body.versions.find((v) => v.at === 'origin:ticket/far-01'), { kind: 'draft', at: 'origin:ticket/far-01', worktree: 'origin:ticket/far-01', branch: 'ticket/far-01', commit: tip, time: new Date(F.g(['log', '-1', '--format=%cI', tip, '--', 'docs/devteam/project/artifacts/far-mock'], F.old)).toISOString(), fp: r1.fp, url: '/artifact/origin/ticket%2Ffar-01/far-mock/' }, 'D1: the remote version');
  const fpAt = (at) => getJson(B, `/api/artifact-fp?${new URLSearchParams({ slug: 'far-mock', at })}`);
  assert.deepEqual(await fpAt('origin:ticket/far-01'), { status: 200, body: { fp: r1.fp, at: 'origin:ticket/far-01' } }, "D1: its fp, the listing's");
  assert.equal((await fpAt('origin:ticket/none')).status, 404, 'D1: no such branch is gone, not a failure');
  // D2: never a checkout, and no configured remote-tracking ref moved
  assert.deepEqual(snapshot(F), before, 'D2: no worktree, branch, index, file or remote-tracking ref of the checkout changed');
  assert.deepEqual(dirsNamed(F.old, 'far-mock'), [], 'D2: no far-mock folder on disk');
  const arts = await library(B);
  // D3
  assert.equal(arts.filter((a) => a.slug === 'landed-one' && a.at !== 'main').length, 0, 'D3: landed-one has no remote draft');
  assert.ok(row(arts, 'own-mock', 'origin:ticket/old-base'), "D3: the old branch's own artifact is listed");
  // D8
  assert.equal(arts.filter((a) => a.slug === 'sq-mock' && a.at !== 'main').length, 0, 'D8: a squash-merged branch kept on origin is no draft');
  assert.equal(arts.filter((a) => a.slug === 'mc-mock' && a.at !== 'main').length, 0, 'D8: a merge-committed branch kept on origin is no draft');
  // D9
  const a9 = row(arts, 'two-mock', 'origin:ticket/two-a'), b9 = row(arts, 'two-mock', 'origin:ticket/two-b');
  assert.ok(a9 && b9, 'D9: both branches listed');
  assert.equal(a9.updated_at, other.tipTime('ticket/two-a'));
  assert.equal(b9.updated_at, other.tipTime('ticket/two-b'));
  assert.ok(Date.parse(b9.updated_at) > Date.parse(a9.updated_at), 'D9: two-b is the newer');
  // D10
  assert.equal(row(arts, 'orphan-mock', 'origin:orphan/x')?.error, null, 'D10: an orphan branch lists its artifact');
  assert.ok(spy.fetches().length >= 1);
});

test('artifact remote safe: with no origin remote nothing is fetched, and the route says so', { timeout: 120000 }, async (t) => {
  const { F, spy, start } = await setup(t, 'remote-none');
  F.g(['remote', 'remove', 'origin'], F.old);
  const { B } = await start();
  const stop = demand(B);
  t.after(stop);
  const s = await within(5000, async () => { const r = await getJson(B, '/api/artifact-remote'); return r.status === 200 && r.body; }, 'S7: an answer');
  assert.equal(s.remote, false, 'S7: no remote');
  await sleep(INT * 3);
  assert.deepEqual(spy.fetches(), [], 'S7: never fetched');
});
