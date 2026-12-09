// The kit-sync duty's due rule (kit-1372): due upstream_check_hours after the first kit release newer
// than upstream_base was published, overdue a day after that, from the releases kept in
// run/cache/kit-releases.json. The untimed path (duties, dashboard-data) asks GitHub for them at most
// once per upstream_check_hours, and only with forge github; hello (timed, every 30 s) and the
// operator only read the file. A failed, hung or garbled ask stamps asked_at and leaves the state
// unknown (null), never a false overdue. gh is a stand-in (fixtures/duty-kit-sync-due/gh.mjs) first
// on PATH. Each check is its own test, so a broken rule fails at its own assertion. Run with TMUX
// unset: no fixture here starts a tmux server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { monoFixture } from './lib/kit.mjs';
import { cliRead } from './lib/cli-source.mjs';

const H = 3600000;
const T_OUT = 120000;
const FAKE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'duty-kit-sync-due', 'gh.mjs');
const REPO = 'sanctuarycomputer/devteam';
// whole seconds, as the kit keeps times
const iso = (ms) => new Date(Math.floor(ms / 1000) * 1000).toISOString().replace('.000Z', 'Z');

function setup(name, { forge = 'git', base = 'v1.0.0', hours = 24, github = false } = {}) {
  const F = monoFixture(`kit-sync-due-${name}`);
  const { old } = F;
  // an origin on github.com, as a project on GitHub has: git rewrites it to the fixture's bare repo
  // (url.<bare>.insteadOf), while the kit reads the URL as configured
  const onGithub = () => {
    const bare = F.g(['config', '--get', 'remote.origin.url'], old);
    const url = `https://github.com/fixture/${name}.git`;
    F.g(['config', `url.${bare}.insteadOf`, url], old);
    F.g(['remote', 'set-url', 'origin', url], old);
  };
  if (github) onGithub();
  // settings as main has them (forge is the owner's, read from main): edited, committed and pushed
  const set = (fn) => { F.edit(fn); F.g(['commit', '-qam', 'settings'], old); F.g(['push', '-q', 'origin', 'main'], old); F.g(['fetch', '-q', 'origin'], old); };
  set((j) => { j.forge = forge; j.upstream_base = base; j.upstream_check_hours = hours; });
  const bin = path.join(F.base, 'fake-bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`, { mode: 0o755 });
  const ghLog = path.join(F.base, 'gh-calls.jsonl');
  const releasesFile = path.join(F.base, 'releases.json');
  const cache = path.join(old, 'docs/devteam/run/cache/kit-releases.json');
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  let mode = 'ok';
  const env = (role) => {
    const e = { ...F.env(role ? { DEVTEAM_ROLE: role } : {}), PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_GH_LOG: ghLog, FAKE_GH_RELEASES: releasesFile, FAKE_GH_MODE: mode, DEVTEAM_TEST: '1', DEVTEAM_GH_TIMEOUT_MS: '1500' };
    delete e.DEVTEAM_TICKET;
    if (!role) delete e.DEVTEAM_ROLE;
    return e;
  };
  const ok = (args, role = 'supervisor') => {
    const r = spawnSync(process.execPath, [DT, ...args], { cwd: old, env: env(role), encoding: 'utf8', timeout: T_OUT });
    assert.equal(r.status, 0, `${args.join(' ')}: ${r.stdout}\n${r.stderr}`);
    return r.stdout.trim();
  };
  const sync = (role) => JSON.parse(ok(['duties', '--json'], role)).duties.find((d) => d.name === 'kit-sync');
  const hello = () => JSON.parse(ok(['hello', '--json', '--no-kit']));
  const writeCache = (c) => { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify({ v: 1, repo: REPO, ...c })); };
  const readCache = () => JSON.parse(cliRead(fs.readFileSync, fs, cache, 'utf8'));
  const dropCache = () => fs.rmSync(cache, { force: true });
  const gh = (list) => fs.writeFileSync(releasesFile, JSON.stringify(list));
  // the releases asks gh has had
  const asks = () => (fs.existsSync(ghLog) ? cliRead(fs.readFileSync, fs, ghLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((a) => a[0] === 'api' && /\/releases\?/.test(a[1] ?? ''));
  return { ...F, onGithub, set, ok, sync, hello, writeCache, readCache, dropCache, gh, asks, cache, setMode: (m) => { mode = m; } };
}
const state = (d) => [d.state, d.overdue_days];
const NOW = Date.now();
const OLD = { tag: 'v1.0.0', published_at: iso(NOW - 40 * 24 * H) };
const rel = (tag, hoursAgo) => ({ tag, published_at: iso(NOW - hoursAgo * H) });

// ---- read from the cache, forge git (GitHub is never asked) ----
let C;
// an origin on github.com, so forge git alone is what keeps it from asking
before(() => { C = setup('cache', { github: true }); });
after(() => { C?.done(); });
// each test sets what it reads: upstream_base v1.0.0 and a 24 h check unless it says otherwise
let cur = 'v1.0.0 24';
const at = ({ base = 'v1.0.0', hours = 24 } = {}) => {
  if (cur === `${base} ${hours}`) return;
  C.set((j) => { j.upstream_base = base; j.upstream_check_hours = hours; });
  cur = `${base} ${hours}`;
};

test('cache: no release newer than upstream_base is not due', () => {
  at();
  C.writeCache({ asked_at: iso(NOW), releases: [OLD] });
  const d = C.sync();
  assert.deepEqual([d.state, d.next_due], [null, null], `no newer release: ${JSON.stringify(d)}`);
});

test('cache: a newer release 23 h old is not due yet; next_due is upstream_check_hours after it was published', () => {
  at();
  C.writeCache({ asked_at: iso(NOW), releases: [OLD, rel('v1.1.0', 23)] });
  const d = C.sync();
  assert.deepEqual(state(d), ['ok', 0], `23 h: ${JSON.stringify(d)}`);
  assert.equal(Date.parse(d.next_due), Date.parse(rel('v1.1.0', 23).published_at) + 24 * H, 'due upstream_check_hours after it was published');
});

test('cache: a newer release 25 h old is due', () => {
  at();
  C.writeCache({ asked_at: iso(NOW), releases: [OLD, rel('v1.1.0', 25)] });
  assert.deepEqual(state(C.sync()), ['due', 0], '25 h: due');
});

test('cache: the first newer release counts, not the newest (v1.1.0 49 h old, v1.1.1 2 h old: overdue by a day)', () => {
  at();
  C.writeCache({ asked_at: iso(NOW), releases: [rel('v1.1.1', 2), OLD, rel('v1.1.0', 49)] });
  assert.deepEqual(state(C.sync()), ['overdue', 1], '49 h: overdue by a day');
});

test("hello's duties and the hub card's line name kit-sync overdue, never the alert", () => {
  at();
  C.writeCache({ asked_at: iso(NOW), releases: [OLD, rel('v1.1.0', 49)] });
  const h = C.hello();
  assert.deepEqual(h.duties, [{ name: 'kit-sync', overdue_days: 1 }], "hello's duties name it");
  assert.ok((h.pulse?.attention ?? []).includes('Overdue: kit-sync 1 day'), `the hub card's line: ${JSON.stringify(h.pulse?.attention)}`);
  assert.equal(h.alert ?? null, null, 'never the alert');
});

test('cache: synced to the newest release, nothing is due', () => {
  at({ base: 'v1.1.1' });
  C.writeCache({ asked_at: iso(NOW), releases: [rel('v1.1.1', 2), OLD, rel('v1.1.0', 49)] });
  assert.equal(C.sync().state, null, 'synced: not due');
});

test('cache: upstream_check_hours, not a literal 24 (48 h: 25 h old is not due yet)', () => {
  at({ hours: 48 });
  C.writeCache({ asked_at: iso(NOW), releases: [OLD, rel('v1.1.0', 25)] });
  assert.deepEqual(state(C.sync()), ['ok', 0], 'upstream_check_hours, not a literal 24');
});

test("cache: another repo's releases say nothing about this one's", () => {
  at();
  C.writeCache({ repo: 'someone/else', asked_at: iso(NOW), releases: [OLD, rel('v1.1.0', 99)] });
  assert.equal(C.sync().state, null, "another repo's cache: unknown");
});

test('forge git: GitHub is never asked, even with nothing kept', () => {
  at();
  C.dropCache();
  assert.equal(C.sync().state, null);
  assert.deepEqual(C.asks(), [], 'forge git never asks');
});

// ---- asking GitHub, forge github ----
test('asks at most once per upstream_check_hours, on the untimed path only, skipping drafts and prereleases; the operator only reads', () => {
  const F = setup('ask', { forge: 'github', github: true });
  try {
    F.gh([
      { tag_name: 'v1.2.0', draft: false, prerelease: false, published_at: iso(NOW - 2 * H) },
      { tag_name: 'v1.1.0', draft: false, prerelease: false, published_at: iso(NOW - 25 * H) },
      { tag_name: 'v1.0.3-rc.1', draft: false, prerelease: false, published_at: iso(NOW - 99 * H) },
      { tag_name: 'v1.0.2', draft: true, prerelease: false, published_at: iso(NOW - 98 * H) },
      { tag_name: 'v1.0.1', draft: false, prerelease: true, published_at: iso(NOW - 97 * H) },
      { tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: OLD.published_at },
    ]);
    // hello first: it never asks, and with nothing kept there is nothing to say
    assert.deepEqual(F.hello().duties, []);
    assert.equal(F.asks().length, 0, 'hello never asks');
    // duties asks once and is due from v1.1.0: the draft v1.0.2 and prerelease v1.0.1, both older, don't count
    assert.deepEqual(state(F.sync()), ['due', 0], 'drafts and prereleases are not releases');
    assert.deepEqual(F.asks(), [['api', `repos/${REPO}/releases?per_page=30`]]);
    const kept = F.readCache();
    assert.equal(kept.repo, REPO);
    assert.ok(Math.abs(Date.parse(kept.asked_at) - Date.now()) < 5 * 60000, `asked_at is now: ${kept.asked_at}`);
    assert.deepEqual(kept.releases.map((r) => r.tag).sort(), ['v1.0.0', 'v1.1.0', 'v1.2.0'], 'only vX.Y.Z releases are kept');
    // again within upstream_check_hours: no second ask; dashboard-data reads the same row
    assert.deepEqual(state(F.sync()), ['due', 0]);
    const b = JSON.parse(F.ok(['dashboard-data'])).upkeep.recurring.builtin.find((x) => x.name === 'kit-sync');
    assert.deepEqual(state(b), ['due', 0], 'the Built in table has it');
    assert.equal(F.asks().length, 1, 'one ask per upstream_check_hours');
    // the operator reads, never asks, never writes
    F.writeCache({ ...kept, asked_at: iso(NOW - 25 * H) });
    const before_ = cliRead(fs.readFileSync, fs, F.cache, 'utf8');
    assert.deepEqual(state(F.sync('operator')), ['due', 0]);
    assert.equal(F.asks().length, 1, 'the operator never asks');
    assert.equal(cliRead(fs.readFileSync, fs, F.cache, 'utf8'), before_, 'nor writes the cache');
    // older than upstream_check_hours: the next duties asks again
    F.sync();
    assert.equal(F.asks().length, 2, 'asked again once the check is due');
    // asked_at ahead of now is not fresh: asked again
    F.writeCache({ ...kept, asked_at: iso(Date.now() + 2 * H) });
    F.sync();
    assert.equal(F.asks().length, 3, 'a future asked_at is stale');
    // a cache of another shape (v 2) is no cache: asked again
    fs.writeFileSync(F.cache, JSON.stringify({ ...kept, v: 2, asked_at: iso(Date.now()) }));
    F.sync();
    assert.equal(F.asks().length, 4, 'a v 2 cache is no cache');
  } finally { F.done(); }
});

test('a failed, hung or garbled ask stamps asked_at, is not retried, and leaves the state unknown, never a false overdue', () => {
  const F = setup('fail', { forge: 'github', github: true });
  try {
    const stale = { asked_at: iso(NOW - 30 * H), releases: [OLD, rel('v1.1.0', 72)] };
    let n = 0;
    for (const mode of ['fail', 'hang', 'garbage']) {
      F.setMode(mode);
      F.writeCache(stale);
      const t0 = Date.now();
      const d = F.sync();
      n += 1;
      // a hung gh is killed at DEVTEAM_GH_TIMEOUT_MS (1.5 s here), well before its 30 s are up
      if (mode === 'hang') assert.ok(Date.now() - t0 < 20000, `hang: killed, not waited out (${Date.now() - t0} ms)`);
      assert.equal(F.asks().length, n, `${mode}: asked once`);
      assert.deepEqual([d.state, d.next_due], [null, null], `${mode}: unknown, not overdue: ${JSON.stringify(d)}`);
      const c = F.readCache();
      assert.ok(Date.parse(c.asked_at) >= Date.parse(iso(t0)), `${mode}: asked_at stamped (${c.asked_at})`);
      assert.equal(c.releases, null, `${mode}: no releases known`);
      assert.deepEqual(F.hello().duties, [], `${mode}: hello lists nothing overdue`);
      assert.match(d.note, /The last check for releases failed \(/, `${mode}: the note says the check failed`);
      // the next duties, within upstream_check_hours, doesn't ask again
      assert.equal(F.sync().state, null);
      assert.equal(F.asks().length, n, `${mode}: not retried`);
    }
  } finally { F.done(); }
});

test('no ask without each precondition: an origin on github.com, a vX.Y.Z upstream_base, an owner/name upstream_repo, a positive upstream_check_hours', () => {
  // forge github (the default an init leaves), origin a local bare repo: a test fixture's case
  const F = setup('guards', { forge: 'github' });
  try {
    F.gh([{ tag_name: 'v1.1.0', draft: false, prerelease: false, published_at: iso(NOW - 25 * H) }, { tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: OLD.published_at }]);
    F.sync();
    assert.equal(F.asks().length, 0, 'an origin not on github.com: no ask');
    F.onGithub();
    F.set((j) => { j.upstream_base = null; });
    F.sync();
    assert.equal(F.asks().length, 0, 'upstream_base not vX.Y.Z: no ask');
    F.set((j) => { j.upstream_base = 'v1.0.0'; j.upstream_repo = 'not a repo'; });
    F.sync();
    assert.equal(F.asks().length, 0, 'upstream_repo not owner/name: no ask');
    F.set((j) => { j.upstream_repo = REPO; j.upstream_check_hours = 0; });
    const d = F.sync();
    assert.equal(F.asks().length, 0, 'upstream_check_hours not positive: no ask');
    assert.equal(d.state, null, 'and no rule');
    // all four hold: asked
    F.set((j) => { j.upstream_check_hours = 24; });
    assert.deepEqual(state(F.sync()), ['due', 0]);
    assert.equal(F.asks().length, 1, 'asked once every precondition holds');
  } finally { F.done(); }
});
