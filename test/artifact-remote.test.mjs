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
// kit-1206: split from test/artifact-remote.test.mjs (M1, M6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { kit, write } from './lib/kit.mjs';
import { ARTS, sleep, INT, art, remoteStatus, within, demand, setup } from './lib/artifact-remote-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';


// S6 at its source: BRANCH_AT and ARTIFACT_AT read out of the script, as the server and the CLI hold them
test('artifact remote safe: BRANCH_AT takes branch names git and a URL can carry safely, and ARTIFACT_AT takes origin:<branch>', () => {
  const src = cliRead(fs.readFileSync, fs, path.join(kit, 'scripts/devteam.mjs'), 'utf8');
  const decl = (name) => { const m = new RegExp(`^const ${name} = .*;$`, 'm').exec(src); assert.ok(m, `${name} is declared on one line`); return m[0]; };
  const ctx = vm.createContext({});
  vm.runInContext(`${decl('BRANCH_AT')}\n${decl('ARTIFACT_AT')}\nglobalThis.R = { BRANCH_AT, ARTIFACT_AT };`, ctx);
  const { BRANCH_AT, ARTIFACT_AT } = ctx.R;
  assert.ok(ARTIFACT_AT.source.includes(`|origin:${BRANCH_AT.source.slice(1, -1)})`), 'S6: ARTIFACT_AT\'s origin: form is BRANCH_AT written out');
  for (const b of ['ticket/far-01', 'a.b/c-d_e', 'main', 'plan/x', 'v1.2.3', `a${'b'.repeat(199)}`]) {
    assert.ok(BRANCH_AT.test(b), `S6: takes ${b}`);
    assert.ok(ARTIFACT_AT.test(`origin:${b}`), `S6: at origin:${b}`);
  }
  for (const b of ['../x', 'a/../b', 'a//b', 'a.lock', 'a/b.lock', '@{u}', 'a@{1}', 'a/.b', '.a', 'a/', 'a.', '', '/x', `a${'b'.repeat(200)}`, 'a b', 'ça', 'a\nb', 'a..b', 'x/a..b', 'a~1', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b']) {
    assert.equal(BRANCH_AT.test(b), false, `S6: refuses ${JSON.stringify(b)}`);
    assert.equal(ARTIFACT_AT.test(`origin:${b}`), false, `S6: at origin:${JSON.stringify(b)}`);
  }
  // what it took before stays as it was
  for (const at of ['main', `tree:${'a'.repeat(40)}`, 'kit-750-x', 'demo-01-draft']) assert.ok(ARTIFACT_AT.test(at), `ARTIFACT_AT still takes ${at}`);
  for (const at of ['tree:abc', '-x', 'a/b', 'origin:']) assert.equal(ARTIFACT_AT.test(at), false, `ARTIFACT_AT still refuses ${at}`);
});

test('artifact remote main: fetched once an interval while asked for, none while nothing is open; a push to main shows (part 1 of 3: M1)', { timeout: 300000 }, async (t) => {
  const { F, spy, other, start } = await setup(t, 'remote-main');
  const { B, L, W } = await start();
  // M1: nothing open, nothing fetched; the GETs only read (org-access A13): the status, a viewer's
  // check of main and a draft's fp start no fetch
  const t1 = Date.now();
  while (Date.now() - t1 < INT * 3 + W) {
    for (const r of ['/api/artifact-remote', '/api/view?kind=artifact&slug=none&at=main', '/api/artifact-fp?slug=none&at=origin:ticket/none']) await (await fetch(`${B}${r}`, { headers: { 'sec-fetch-site': 'same-origin' } })).text();
    await sleep(500);
  }
  assert.deepEqual(spy.fetches(), [], 'M1: no fetch while no Library or viewer is open, GETs asked or not');
});

test('artifact remote main: the defaults are a fetch at once, then a 30 s cadence, and a 5 min back-off (part 1 of 2: M6)', { timeout: 180000 }, async (t) => {
  const { F, start } = await setup(t, 'remote-defaults');
  const { B } = await start({ DEVTEAM_ARTIFACT_FETCH_MS: undefined });
  const stop = demand(B);
  t.after(stop);
  const ok = await within(25000, async () => { const s = await remoteStatus(B); return s?.fetched_at && s; }, 'M6: a first fetch at once');
  assert.equal(ok.ok, true);
  assert.equal(ok.stale, false);
  assert.ok(Math.abs(Date.parse(ok.next_at) - Date.parse(ok.fetched_at) - 30000) < 1500, `M6: the next fetch 30 s after the last (${ok.next_at} vs ${ok.fetched_at})`);
});

// kit-752: a question links an artifact as it did before kit-750. A branch fetched from origin into
// refs/devteam-remote/* is a draft the Library shows, never a question's: `ask --links` with no "at"
// picks main's copy, then this machine's worktrees', never the remote draft and never failing because
// of it; "at": "origin:<branch>" is refused in plain words before any line is written (ruling
// a-20261122-082323258-supervisor). No dashboard: the fetch is the dashboard's own refspec, by hand.
test('artifact remote cli: ask --links with no at never picks a draft fetched from origin, and an origin: at is refused', { timeout: 120000 }, async (t) => {
  const { F, other } = await setup(t, 'remote-cli');
  const SUP = { DEVTEAM_ROLE: 'supervisor' };
  other.push('main', 'on-main', art('on main v1'));
  F.g(['pull', '-q', 'origin', 'main'], F.old);
  // a draft in this machine's worktree, never landed
  const wt = path.join(F.old, '.worktrees', 'bill-01-card');
  F.g(['worktree', 'add', '-q', '-b', 'ticket/bill-01-card', wt], F.old);
  for (const [rel, text] of Object.entries(art('wt only'))) write(path.join(wt, ARTS, 'wt-only', rel), text);
  // another machine's branches: one changes on-main, one changes wt-only, one adds far-only
  other.push('ticket/far-01', 'on-main', art('on main, far draft'));
  other.push('ticket/far-02', 'wt-only', art('wt only, far draft'));
  other.push('ticket/far-03', 'far-only', art('far only'));
  F.g(['fetch', '-q', '--no-tags', '--refmap=', 'origin', '+refs/heads/*:refs/devteam-remote/*'], F.old);
  const rows = JSON.parse(F.ok(F.old, ['artifacts', '--json'], SUP));
  const fp = (slug, at) => rows.find((a) => a.slug === slug && a.at === at)?.fp;
  assert.ok(fp('on-main', 'origin:ticket/far-01'), 'setup: the fetched branch is a draft the kit lists (kit-750)');
  assert.ok(fp('far-only', 'origin:ticket/far-03'), 'setup: the fetched new artifact is listed too');
  const ask = (link) => F.run(F.old, ['ask', '--kind', 'owner-decision', '--question', 'Is [[m]] right?', '--options', 'Yes', 'No', '--recommendation', 'Yes', '--stake', '1', '--urgency', '1', '--links', JSON.stringify([{ name: 'm', title: 'Mock', ...link }])], SUP);
  const linkOf = (r, what) => { assert.equal(r.status, 0, `${what}: ask exits 0 (${r.err})`); return JSON.parse(F.ok(F.old, ['log', '--id', r.out.trim().split('\n')[0], '--json'], SUP))[0].links[0]; };
  const questions = () => JSON.parse(F.ok(F.old, ['log', '--json'], SUP)).filter((x) => x.type === 'question').length;
  // C1: on main and changed on a fetched branch, no at: main, as before kit-750
  const c1 = linkOf(ask({ artifact: 'on-main' }), 'C1');
  assert.deepEqual([c1.at, c1.sha256], ['main', fp('on-main', 'main')], 'C1: no at picks main, never the remote draft');
  // C2: only in a worktree here and changed on a fetched branch, no at: the worktree, as before
  const c2 = linkOf(ask({ artifact: 'wt-only' }), 'C2');
  assert.deepEqual([c2.at, c2.sha256], ['bill-01-card', fp('wt-only', 'bill-01-card')], 'C2: no at picks the worktree draft');
  // C3: at names a remote draft: refused in plain words, before any line is written
  const n = questions();
  const c3 = ask({ artifact: 'on-main', at: 'origin:ticket/far-01' });
  assert.match(c3.err, /artifact "on-main" in origin:ticket\/far-01 is a draft from another machine, which a question can't link: check its branch out in a worktree here, or merge it to main, first/, 'C3: an origin: at is refused in plain words');
  assert.equal(c3.status, 1, 'C3: and ask fails');
  assert.equal(questions(), n, 'C3: no question line written');
  // C3b: the guard is on the at, not on a row: a remote row a worktree draft hides, and a branch never fetched
  const c3b = ask({ artifact: 'wt-only', at: 'origin:ticket/far-02' });
  assert.match(c3b.err, /artifact "wt-only" in origin:ticket\/far-02 is a draft from another machine, which a question can't link/, 'C3b: an origin: at hidden by a worktree draft is refused the same way');
  const c3c = ask({ artifact: 'on-main', at: 'origin:ticket/never' });
  assert.match(c3c.err, /artifact "on-main" in origin:ticket\/never is a draft from another machine, which a question can't link/, 'C3c: an origin: at never fetched is refused the same way');
  assert.equal(questions(), n, 'C3b, C3c: no question line written');
  // C4: only on a fetched branch, no at: never picked, refused the same way
  const c4 = ask({ artifact: 'far-only' });
  assert.match(c4.err, /artifact "far-only" in origin:ticket\/far-03 is a draft from another machine, which a question can't link/, 'C4: a remote-only draft is never picked');
  assert.equal(c4.status, 1, 'C4: and ask fails');
  // C4b: only on a fetched branch, at naming a place here: the same refusal, never an empty "it is in"
  const c4b = ask({ artifact: 'far-only', at: 'main' });
  assert.match(c4b.err, /artifact "far-only" in origin:ticket\/far-03 is a draft from another machine, which a question can't link/, 'C4b: a remote-only draft named at main is refused the same way');
  assert.equal(questions(), n, 'C4, C4b: no question line written');
});
