// The supervisor's tuning applies as main has it (kit-1707). kit-1304 binds what lands on main to a
// signal-tuning decision; this makes the kit read production_sensors and salience from main too, so an
// uncommitted edit to them in the checkout's settings.md changes nothing the kit reads (a sensor's
// trust, the bars signals uses, the salience findings) until it lands. The owner's settings and the two
// askable ones stay pinned as before; validate still checks the checkout's own file, and says the edit
// isn't in force until it lands.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scratch, server, checkOf, fixture } from './lib/sensor-trust-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

scratch('dt-salience-from-main-');

const SETTINGS = 'docs/devteam/project/settings.md';
// the checkout's settings.md with these keys over the block main has, written and not committed
const edit = (F, keys) => {
  const f = path.join(F.root, SETTINGS);
  const txt = cliRead(fs.readFileSync, fs, f, 'utf8');
  const m = txt.match(/```json devteam\s*\n([\s\S]*?)\n```/);
  fs.writeFileSync(f, txt.replace(m[1], () => JSON.stringify({ ...JSON.parse(m[1]), ...keys }, null, 2)));
};
const TUNING_WARNING = /^devteam: warning: production_sensors, salience here differs from main; it applies as on main until a signal-tuning decision lands it through the settings chore$/m;
const count = (s, re) => (s.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`)) ?? []).length;
const findings = async (F) => { const r = await F.dt(['metrics', '--json']); assert.equal(r.status, 0, `metrics: ${r.stderr}`); return JSON.parse(r.stdout).findings; };

describe('salience-settings-from-main', { concurrency: 3 }, () => {
  test('kit-1707 A1: an uncommitted production_sensors mark changes no sensor\'s trust or finding until it lands', async () => {
    const S = await server('mark');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 }, api: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } } };
    // main marks api with its own check; web is unmarked
    const F = fixture('mark', { ...s, production_sensors: { api: { check: checkOf(s, 'api') } } });
    assert.deepEqual([(await F.status()).web.trust, (await F.status()).api.trust], ['unmarked', 'production'], 'the control: main\'s marks');
    // the checkout marks web with its true check, and gives api's mark a check that isn't its own
    edit(F, { production_sensors: { web: { check: checkOf(s, 'web') }, api: { check: 'sha256:0' } } });
    const st = await F.status();
    assert.equal(st.web.trust, 'unmarked', 'web: a mark only the checkout has marks nothing');
    assert.equal(st.api.trust, 'production', 'api: main\'s mark holds, whatever the checkout says');
    assert.ok(!(await findings(F)).some((f) => f.kind === 'production-mark-stale'), 'no production-mark-stale finding from a mark main doesn\'t have');
    S.set('fail');
    await F.poll('web');
    assert.equal(F.kinds('web', 'down')[0]?.trust, 'unmarked', 'web\'s down line says unmarked');
    // landed, it applies
    F.set({ ...s, production_sensors: { web: { check: checkOf(s, 'web') }, api: { check: 'sha256:0' } } });
    const landed = await F.status();
    assert.deepEqual([landed.web.trust, landed.api.trust], ['production', 'stale'], 'once main has it, it applies');
    assert.ok((await findings(F)).some((f) => f.kind === 'production-mark-stale'), 'and the stale mark is a finding');
  });

  test('kit-1707 A2: an uncommitted salience edit moves no bar until it lands, and the warning names both keys once', async () => {
    // main sets a salience that leaves the bars at the kit's defaults
    const F = fixture('bars', { salience: { half_life_days: 10 } });
    const bars = async () => { const r = await F.dt(['signals', '--json']); assert.equal(r.status, 0, `signals: ${r.stderr}`); return { ...JSON.parse(r.stdout), err: r.stderr }; };
    assert.deepEqual([(await bars()).orient, (await bars()).act], [0.3, 0.45], 'the control: the kit\'s default bars');
    edit(F, { salience: { orient: 0.2, act: 0.4 }, production_sensors: { web: { check: 'sha256:0' } } });
    const b = await bars();
    assert.deepEqual([b.orient, b.act], [0.3, 0.45], 'the checkout\'s bars are not read');
    assert.equal(count(b.err, TUNING_WARNING), 1, `named once, both keys: ${b.err}`);
    const got = await F.dt(['settings', '--get', 'salience']);
    assert.equal(got.status, 0, got.stderr);
    assert.deepEqual(JSON.parse(got.stdout), { half_life_days: 10 }, 'settings --get prints main\'s value');
    F.set({ salience: { orient: 0.2, act: 0.4 } });
    const landed = await bars();
    assert.deepEqual([landed.orient, landed.act], [0.2, 0.4], 'once main has it, it applies');
    assert.doesNotMatch(landed.err, TUNING_WARNING, 'nothing differs: no warning');
  });

  test('kit-1707 A3: the owner\'s settings and the askable caps stay pinned, each named once; another supervisor key still reads from the checkout', async () => {
    const F = fixture('owner', {});
    edit(F, { gates: { tidy: { cmd: 'true' } }, max_active_tickets: 3, telemetry_kinds: ['ack'] });
    const caps = await F.dt(['settings', '--get', 'max_active_tickets']);
    assert.equal(caps.stdout.trim(), '', 'max_active_tickets: main\'s (unset)');
    assert.equal(count(caps.stderr, /owner settings apply as they are on/), 1, caps.stderr);
    assert.equal(count(caps.stderr, /max_active_tickets here differs from main; it applies as on main, so change it with settings set in the settings chore/), 1, caps.stderr);
    const gates = await F.dt(['settings', '--get', 'gates']);
    assert.doesNotMatch(gates.stdout, /tidy/, 'gates: main\'s');
    const tk = await F.dt(['settings', '--get', 'telemetry_kinds']);
    assert.match(tk.stdout, /ack/, 'telemetry_kinds is not pinned: the checkout\'s');
    assert.doesNotMatch(caps.stderr, /signal-tuning/, 'no tuning warning when neither tuned key differs');
  });

  test('kit-1707 A4: validate checks the checkout\'s production_sensors and salience, and says an edit isn\'t in force until it lands', async () => {
    const F = fixture('validate', {});
    edit(F, { salience: { act: 0.9 } });
    const bad = await F.dt(['validate']);
    assert.equal(bad.status, 1, `an out-of-range act only the checkout has fails validate: ${bad.stdout}${bad.stderr}`);
    assert.match(bad.stdout + bad.stderr, /settings salience\.act/, 'named');
    edit(F, { salience: { act: 0.4 }, production_sensors: {} });
    const ok = await F.dt(['validate']);
    assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
    assert.match(ok.stdout + ok.stderr, /settings\.md here changes salience: checked as written here, but not in force until it lands on main \(a signal-tuning decision, merged in the settings chore\)/);
  });

  test('kit-1707 A5: an unlanded sensors entry or probe file can\'t make a marked sensor production (spec-1 F1)', async () => {
    const S = await server('revive');
    const old = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 2, down_after: 1 } } };
    const now = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } } };
    // main: the mark pins the old entry, the entry is the new one, so stale
    const F = fixture('revive', { ...now, production_sensors: { web: { check: checkOf(old, 'web') } } });
    assert.equal((await F.status()).web.trust, 'stale', 'the control: main says stale');
    // the checkout puts the old entry back, uncommitted: still stale, and still a finding
    edit(F, old);
    assert.equal((await F.status()).web.trust, 'stale', 'an unlanded entry doesn\'t revive main\'s stale mark');
    assert.ok((await findings(F)).some((f) => f.kind === 'production-mark-stale'), 'the stale finding stays');
    // a sensor only the checkout has is still polled (sensors aren't pinned), and unmarked
    edit(F, { sensors: { ...old.sensors, fresh: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } } });
    S.set('fail');
    await F.poll('fresh');
    assert.ok(F.samples('fresh').length > 0, 'an unlanded sensor is polled');
    assert.equal(F.kinds('fresh', 'down')[0]?.trust, 'unmarked', 'and its line says unmarked');
    S.set('ok');
    edit(F, old);
    // a probe whose file only the checkout has, marked on main with that file's hash: not production
    const probe = 'docs/devteam/project/sensors/pr.mjs';
    const text = 'console.log(JSON.stringify({ cursor: "c" }));\n';
    const P = { sensors: { pr: { kind: 'probe', probe: 'sensors/pr.mjs' } } };
    const G = fixture('probe-here', { ...P, production_sensors: { pr: { check: checkOf(P, 'pr', text) } } });
    fs.mkdirSync(path.dirname(path.join(G.root, probe)), { recursive: true });
    fs.writeFileSync(path.join(G.root, probe), text);
    assert.equal((await G.status()).pr.trust, 'stale', 'a probe file not on main doesn\'t make its mark production');
    // landed, both apply
    F.set({ ...old, production_sensors: { web: { check: checkOf(old, 'web') } } });
    G.set({ ...P, production_sensors: { pr: { check: checkOf(P, 'pr', text) } } }, { [probe]: text });
    assert.deepEqual([(await F.status()).web.trust, (await G.status()).pr.trust], ['production', 'production'], 'once main has them, the marks hold');
  });

  // final-1 F1 (ruling m-20261217-044201343): main's settings unreadable is never "not adopted yet"
  const UNREADABLE = /^devteam: warning: main's settings can't be read here \((.*)\): no production mark holds and salience is at the kit's defaults until they can be$/m;
  const bars = async (F, more) => { const r = await F.dt(['signals', '--json'], more); assert.equal(r.status, 0, `signals: ${r.stderr}`); return { ...JSON.parse(r.stdout), err: r.stderr }; };

  test('kit-1707 A6: an uncommitted main_branch edit doesn\'t move main\'s ref, so the tuning and the owner\'s settings stay pinned', async () => {
    const S = await server('branch');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } } };
    // the fixture's origin has no origin/HEAD (init, remote add, push), as many repos don't
    const F = fixture('branch', s);
    edit(F, { main_branch: 'no-such-branch', production_sensors: { web: { check: checkOf(s, 'web') } }, salience: { orient: 0.2 }, gates: { tidy: { cmd: 'true' } } });
    assert.equal((await F.status()).web.trust, 'unmarked', 'a mark only the checkout has marks nothing, main_branch edited or not');
    const b = await bars(F);
    assert.equal(b.orient, 0.3, 'the checkout\'s bar is not read');
    assert.match(b.err, TUNING_WARNING, 'the tuning warning, not the unreadable one');
    const gates = await F.dt(['settings', '--get', 'gates']);
    assert.doesNotMatch(gates.stdout, /tidy/, 'the owner pin holds too: gates as main has them');
    assert.equal((await F.dt(['settings', '--get', 'main_branch'])).stdout.trim(), 'main', 'and main_branch itself is main\'s');
  });

  test('kit-1707 A7: main\'s settings.md doesn\'t parse: no mark holds, salience at the defaults, a warning says why', async () => {
    const S = await server('broken');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, production_sensors: { web: { check: 'sha256:0' } } };
    const F = fixture('broken', s);
    const f = path.join(F.root, SETTINGS);
    const good = cliRead(fs.readFileSync, fs, f, 'utf8');
    // main gets a settings.md whose block isn't JSON, landed as the fixture lands settings
    const git = (args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: F.root, stdio: ['ignore', 'pipe', 'pipe'] });
    fs.writeFileSync(f, good.replace(/```json devteam\s*\n[\s\S]*?\n```/, '```json devteam\n{ not json\n```'));
    git(['commit', '-qam', 'broken']);
    git(['push', '-q', 'origin', 'HEAD:main']);
    git(['fetch', '-q', 'origin']);
    // the checkout's own file is valid, and marks web with its true check, uncommitted
    fs.writeFileSync(f, good);
    edit(F, { production_sensors: { web: { check: checkOf(s, 'web') } }, salience: { orient: 0.2 } });
    const st = await F.dt(['sensor', 'status', '--json']);
    assert.equal(st.status, 0, st.stderr);
    assert.equal(JSON.parse(st.stdout).find((x) => x.name === 'web').trust, 'stale', 'the checkout\'s mark doesn\'t hold');
    assert.equal(st.stderr.match(UNREADABLE)?.[1], 'settings.md on origin/main has no valid json devteam block', `the warning says why: ${st.stderr}`);
    const b = await bars(F);
    assert.deepEqual([b.orient, b.act], [0.3, 0.45], 'salience at the kit\'s defaults, not the checkout\'s');
    const v = await F.dt(['validate']);
    // validate's own warning line (`warning: …`), not loadSettings' (`devteam: warning: …`)
    assert.match(v.stdout + v.stderr, /^warning: main's settings can't be read here \(settings\.md on origin\/main has no valid json devteam block\)/m, `validate says so: ${v.stdout}`);
  });

  test('kit-1707 A8: no git on PATH in a checkout: no mark holds, salience at the defaults, a warning says why', async () => {
    const S = await server('nogit');
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, production_sensors: { web: { check: 'sha256:0' } } };
    const F = fixture('nogit', s);
    edit(F, { production_sensors: { web: { check: checkOf(s, 'web') } }, salience: { orient: 0.2 } });
    // a PATH with no git on it (node itself is run by its absolute path)
    const bin = path.join(F.root, '..', 'empty-bin');
    fs.mkdirSync(bin);
    const nogit = { PATH: bin };
    const st = await F.dt(['sensor', 'status', '--json'], nogit);
    assert.equal(st.status, 0, st.stderr);
    assert.equal(JSON.parse(st.stdout).find((x) => x.name === 'web').trust, 'stale', 'the checkout\'s mark doesn\'t hold');
    assert.equal(st.stderr.match(UNREADABLE)?.[1], 'git does not run here', `the warning says why: ${st.stderr}`);
    const b = await bars(F, nogit);
    assert.deepEqual([b.orient, b.act], [0.3, 0.45], 'salience at the kit\'s defaults, not the checkout\'s');
  });

  // the checkout's uncommitted true mark on web and orient 0.2, over main's mark that doesn't hold
  const unlandedMark = async (name) => {
    const S = await server(name);
    const s = { sensors: { web: { kind: 'http', url: S.url, timeout_s: 1, down_after: 1 } }, production_sensors: { web: { check: 'sha256:0' } } };
    const F = fixture(name, s);
    edit(F, { production_sensors: { web: { check: checkOf(s, 'web') } }, salience: { orient: 0.2 } });
    const git = (args) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...args], { cwd: F.root, stdio: ['ignore', 'pipe', 'pipe'] });
    // no mark holds, salience at the defaults, and the warning names why
    const unread = async (why, more, what) => {
      const st = await F.dt(['sensor', 'status', '--json'], more);
      assert.equal(st.status, 0, `${what}: ${st.stderr}`);
      assert.equal(JSON.parse(st.stdout).find((x) => x.name === 'web').trust, 'stale', `${what}: the checkout's mark doesn't hold`);
      assert.equal(st.stderr.match(UNREADABLE)?.[1], why, `${what}: the warning says why: ${st.stderr}`);
      const b = await bars(F, more);
      assert.deepEqual([b.orient, b.act], [0.3, 0.45], `${what}: salience at the kit's defaults`);
    };
    return { F, git, unread };
  };

  test('kit-1707 A9: no main ref resolves while a commit holds settings.md: unreadable, on a branch and in an orphan checkout (final-2b F2, F3)', async () => {
    const { git, unread } = await unlandedMark('noref');
    // main lives on as trunk at origin; neither origin/main nor main resolves here, and origin/HEAD is unset
    git(['push', '-q', 'origin', 'main:trunk']);
    git(['fetch', '-q', 'origin']);
    git(['checkout', '-q', '-b', 'side']);
    git(['branch', '-q', '-D', 'main']);
    git(['update-ref', '-d', 'refs/remotes/origin/main']);
    // and no origin/HEAD (a newer git's fetch makes one)
    try { git(['symbolic-ref', '--delete', 'refs/remotes/origin/HEAD']); } catch {}
    await unread('no main ref (origin/main, main) resolves here', {}, 'on a branch whose HEAD holds settings.md');
    // an orphan checkout: HEAD is unborn and holds nothing, but origin/trunk does
    git(['checkout', '-q', '--orphan', 'orphan']);
    await unread('no main ref (origin/main, main) resolves here', {}, 'an orphan checkout');
  });

  test('kit-1707 A10: git runs but refuses the checkout as another owner\'s: unreadable, never outside the repo (final-2 F1)', async () => {
    const { F, unread } = await unlandedMark('refused');
    // no system gitconfig (a CI runner's can trust every folder): git itself must refuse the checkout
    const refused = { GIT_TEST_ASSUME_DIFFERENT_OWNER: '1', GIT_CONFIG_NOSYSTEM: '1' };
    assert.throws(() => execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: F.root, env: { ...process.env, HOME: path.join(F.root, '..', 'home'), ...refused }, stdio: 'pipe' }), /dubious ownership/, 'the control: git refuses this checkout');
    await unread('git can\'t read this checkout', refused, 'dubious ownership');
  });

  test('kit-1707 A11: a GIT_DIR naming nothing: unreadable, never outside the repo (final-2b F1)', async () => {
    const { F, unread } = await unlandedMark('gitdir');
    await unread('git can\'t read this checkout', { GIT_DIR: path.join(F.root, '..', 'no-such-git-dir') }, 'a missing GIT_DIR');
  });
});
