// machine prune, the classes from the box survey of 2026-12-12 (what the live box showed running away:
// transcripts, review clones in run/, test databases, idle worktrees and their node_modules, session
// scratch outside any session, temp litter and leaks, gh's and npx's caches, unused toolchains, runaway
// logs, leaked test tmux servers, orphan listeners and spring servers, tail -f left behind, zombies,
// long test runs, watchman's roots and inotify watches, the kit's own polling, panes, the machine's
// pressure). Each class is found by its rule; --apply acts only on the SAFE ones, and a grouped finding's
// items each alone. Every process here is one this file spawned, signalled only by its exact pid (the
// kit signals only pids named in DEVTEAM_PRUNE_SIGNAL_PIDS under DEVTEAM_TEST); tmux only as tmux -L prune.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fleetFixture, json, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const linux = process.platform === 'linux' && fs.existsSync('/proc/self/stat') && typeof process.getuid === 'function';
const hasTmux = spawnSync('tmux', ['-V'], { encoding: 'utf8' }).status === 0;
const key = (dir) => dir.replace(/[^a-zA-Z0-9]/g, '-');
const DAY = 86400000;
// p and everything under it, last touched days ago
const age = (p, days) => { const t = new Date(Date.now() - days * DAY); const walk = (q) => { const st = fs.lstatSync(q); if (st.isDirectory()) for (const n of fs.readdirSync(q)) walk(path.join(q, n)); fs.utimesSync(q, t, t); }; walk(p); };
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const alive = (pid) => { try { process.kill(pid, 0); } catch { return false; } try { return !/^Z/.test((/^State:\s+(\S)/m.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8')) ?? [])[1] ?? ''); } catch { return false; } };
const waitGone = (pid) => { for (let i = 0; i < 100 && alive(pid); i++) pause(50); return !alive(pid); };
const childOf = (ppid) => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).find((p) => { try { const t = fs.readFileSync(`/proc/${p}/stat`, 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[1]) === ppid; } catch { return false; } });
const of = (r, cls) => r.findings.filter((f) => f.class === cls);
const where = (r, cls) => of(r, cls).map((f) => f.where).sort();

function setup(name) {
  const F = fleetFixture(`prune-survey-${name}`, { home: true });
  const { old, base, home } = F;
  const port = String(47200 + Math.floor(Math.random() * 600));
  const tmp = path.join(base, 'tmp');
  const bin = path.join(base, 'bin');
  fs.mkdirSync(tmp, { recursive: true });
  fs.mkdirSync(bin, { recursive: true });
  // a tmux folder of its own that no server listens in: tmux answers "no server", never the box's
  fs.mkdirSync(path.join(base, 'dt-tmux-none'), { recursive: true, mode: 0o700 });
  const spawned = [];
  const env = (extra = {}) => ({ ...F.env({}), HOME: home, TMPDIR: tmp, TMUX_TMPDIR: path.join(base, 'dt-tmux-none'), PATH: `${bin}:${process.env.PATH}`, DEVTEAM_HUB_PORT: port, DEVTEAM_TEST: '1', DEVTEAM_PRUNE_MIN_AGE_S: '0', DEVTEAM_PRUNE_GRACE_MS: '400', DEVTEAM_PRUNE_SAMPLE_MS: '0', DEVTEAM_PRUNE_SIGNAL_PIDS: spawned.join(','), DEVTEAM_PRUNE_SCAN_PIDS: spawned.join(','), DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: undefined, DEVTEAM_PREVIEWS: undefined, ...extra });
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const run = (args, extra = {}, cwd = base) => { const e = env(extra); for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]; // an --apply run is a plain node process (no warm runner): it signals processes and waits on them
    const r = runNode(DT, args, { cwd, env: e, cold: args.includes('--apply') }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() || (r.status !== 0 ? `(no output; ${JSON.stringify(fs.readdirSync(path.join(home, '.devteam')).filter((n) => n.startsWith('prune')).map((n) => [n, n.endsWith('.log') ? fs.readFileSync(path.join(home, '.devteam', n), 'utf8').slice(-1500) : '']))})` : '') }; };
  const prune = (args = [], extra = {}) => { const r = run(['machine', 'prune', '--json', ...args], extra); assert.equal(r.status, 0, `machine prune ${args.join(' ')}: ${r.err || r.out}`); return json(r.out); };
  const ok = (cwd, args, role = {}) => { const r = run(args, role, cwd); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  write(path.join(home, '.devteam', `repos-${port}`, 'a.json'), JSON.stringify({ root: fs.realpathSync(old), at: new Date().toISOString() }));
  // a process of ours, its shell gone at once (re-parented), working in cwd: its pid
  const detached = (cwd, cmd, ...args) => {
    fs.mkdirSync(cwd, { recursive: true });
    const pid = Number(execFileSync('sh', ['-c', 'cd "$1" && shift && "$@" >/dev/null 2>&1 </dev/null & echo $!', 'sh', cwd, cmd, ...args], { encoding: 'utf8' }).trim());
    spawned.push(pid);
    return pid;
  };
  const script = (file, body) => { write(file, `#!/bin/sh\n${body}\n`); fs.chmodSync(file, 0o755); return file; };
  const done = () => { for (const p of spawned) { try { process.kill(p, 'SIGKILL'); } catch {} } F.done(); };
  return { ...F, port, tmp, bin, env, run, prune, ok, detached, script, spawned, done };
}

test('the survey\'s files: scratch, temp, caches, toolchains, transcripts, logs, run/ copies, git and worktrees, each by its rule; --apply removes only the SAFE ones', () => {
  const F = setup('files');
  const { old, base, home, tmp, g } = F;
  try {
    const uid = process.getuid?.() ?? 0;
    const scratchRoot = path.join(tmp, `claude-${uid}`);
    // e: session scratch below the folder level: s/<n>, loose entries, a live folder's old session; one with a checkout
    const sOld = path.join(scratchRoot, 's', '177832931749'); write(path.join(sOld, 'scratchpad', 'f.txt'), 'x'.repeat(1000)); age(sOld, 4);
    const sFresh = path.join(scratchRoot, 's', '177832931750'); write(path.join(sFresh, 'f.txt'), 'x');
    const loose = path.join(scratchRoot, 'docs335'); write(path.join(loose, 'bridge', 'big.bin'), 'x'.repeat(5000)); age(loose, 4);
    const looseFile = path.join(scratchRoot, 'cache-break-state-1.json'); write(looseFile, '{}'); age(looseFile, 4);
    const busyKey = path.join(scratchRoot, key('/somewhere/live'));
    write(path.join(busyKey, 'now', 'f.txt'), 'x');
    const oldSession = path.join(busyKey, 'old-session'); write(path.join(oldSession, 'f.txt'), 'x'); age(oldSession, 4);
    const mut = path.join(sFresh, 'mut2'); write(path.join(mut, 'copy', 'f.txt'), 'x'); age(mut, 4);
    // stacksbot's and the operator's own are reported, never acted on
    const botScratch = path.join(scratchRoot, 'stacksbot-eval'); write(path.join(botScratch, 'f'), 'x'); age(botScratch, 4);
    const opTmp = path.join(home, 'operator', 'wt', 'review-1292-tmp'); write(path.join(opTmp, 'f'), 'x'); age(opTmp, 8);
    const tsx = path.join(tmp, 'tsx-1000'); for (let i = 0; i < 120; i++) write(path.join(tsx, `${i}.cjs`), 'x');
    const withGit = path.join(scratchRoot, 'eval-356'); write(path.join(withGit, 'wt', '.git'), 'gitdir: /nowhere\n'); age(withGit, 4);
    // e: temp: a one-run yarn and mktemp, a browser profile, a group of six week-old entries, a kept cache, a dupe, a leak
    const yarn = path.join(tmp, 'yarn--1765-abc'); write(path.join(yarn, 'f'), 'x'); age(yarn, 2);
    const mk = path.join(tmp, 'tmp.AbCdEf'); write(mk, 'x'); age(mk, 2);
    const profile = path.join(tmp, 'puppeteer_dev_chrome_profile-x1'); write(path.join(profile, 'Default', 'p'), 'x'); age(profile, 2);
    const scoped = path.join(home, '.cache', 'chromium-headless', 'scoped_dir123_1'); write(path.join(scoped, 'p'), 'x'); age(scoped, 2);
    const audits = [1, 2, 3, 4, 5, 6].map((i) => { const p = path.join(tmp, `build-audit-${i}x${i}`); write(path.join(p, 'out.json'), '{}'); age(p, 8); return p; });
    const kept = path.join(tmp, 'node-compile-cache'); write(path.join(kept, 'v22', 'c'), 'x'.repeat(3000)); age(kept, 8);
    for (const d of ['dc7-dl-a1', 'dc7-dl-b2']) write(path.join(tmp, d, 'USB-Club.zip'), 'z'.repeat(4000));
    for (let i = 0; i < 5; i++) write(path.join(tmp, `qbcheck-${i}a${i}`, 'f'), 'x');
    // e: home caches: gh run logs, npx, an agent's tool folder, a backup, toolchains, test-hub litter
    const ghOld = path.join(home, '.cache', 'gh', 'run-log-1-2.zip'); write(ghOld, 'x'.repeat(700)); age(ghOld, 4);
    const ghNew = path.join(home, '.cache', 'gh', 'run-log-3-4.zip'); write(ghNew, 'x');
    const npx = path.join(home, '.npm', '_npx', 'a1b2c3'); write(path.join(npx, 'node_modules', 'x', 'i.js'), 'x'); age(npx, 15);
    const tools = path.join(home, '.cache', 'inference-253'); write(path.join(tools, 'bin'), 'x'); age(tools, 8);
    const backup = path.join(home, 'backups', 'assets-315-fold-delete'); write(path.join(backup, 'dump.sql'), 'x'.repeat(2000)); age(backup, 9);
    const mise = path.join(home, '.local', 'share', 'mise', 'installs', 'node');
    for (const v of ['12.19.0', '20.19.5']) write(path.join(mise, v, 'bin', 'node'), 'x');
    write(path.join(old, '.tool-versions'), 'nodejs 20.19.5\n');
    const pw = path.join(home, '.cache', 'ms-playwright');
    for (const b of ['chromium-1140', 'chromium-1254']) write(path.join(pw, b, 'chrome'), 'x');
    write(path.join(old, 'node_modules', 'playwright-core', 'browsers.json'), JSON.stringify({ browsers: [{ name: 'chromium', revision: '1254' }] }));
    const muslBox = fs.readdirSync('/lib').some((n) => n.startsWith('ld-musl'));
    const foreign = path.join(old, 'node_modules', '@next', `swc-linux-x64-${muslBox ? 'gnu' : 'musl'}`); write(path.join(foreign, 'next-swc.node'), 'x'.repeat(100));
    const litter = path.join(home, '.devteam', 'repos-23456'); write(path.join(litter, 'b.json'), '{}'); age(litter, 2);
    const litter2 = path.join(home, '.devteam', 'status-last-23457'); write(litter2, '{}'); age(litter2, 2);
    // d, e: transcripts: an orphan folder, one whose folder exists, a big one; Claude Code's own leftovers
    const projects = path.join(home, '.claude', 'projects');
    const orphanT = path.join(projects, key('/gone/folder/x')); write(path.join(orphanT, 'a.jsonl'), '{}\n'); age(orphanT, 8);
    const ownedT = path.join(projects, key(fs.realpathSync(old))); write(path.join(ownedT, 'b.jsonl'), '{}\n'); age(ownedT, 8);
    const bigT = path.join(projects, key('/somewhere/big'), 'c.jsonl'); write(bigT, `${'{}\n'.repeat(1000)}`);
    const deadPid = Number(execFileSync('sh', ['-c', 'true & echo $!'], { encoding: 'utf8' }).trim());
    pause(100);
    write(path.join(home, '.claude', 'sessions', `${deadPid}.json`), '{}');
    const tmpJson = path.join(home, '.claude.json.tmp.123.456'); write(tmpJson, '{}'); age(tmpJson, 0.2);
    // f: logs: big, and growing since the last prune
    const memsnap = path.join(home, '.box', 'memsnap.log'); write(memsnap, 'x'.repeat(3000));
    const testLog = path.join(old, 'log', 'test.log'); write(testLog, 'y'.repeat(300));
    write(path.join(home, '.devteam', `prune-${F.port}.json`), JSON.stringify({ v: 1, at: new Date(Date.now() - 2 * 3600000).toISOString(), logs: { [testLog]: { size: 0, at: new Date(Date.now() - 2 * 3600000).toISOString() } }, disk_free: 40e9, needs: [] }));
    // e: run/ copies: one untouched 4 days, one with a live ticket's number, one kept, one with a dead pid file
    const run = path.join(old, 'docs', 'devteam', 'run');
    const clone = path.join(run, 'scratchkit-1000'); write(path.join(clone, 'k', 'package.json'), '{}');
    write(path.join(clone, 'build.pid'), `${deadPid}\n`); age(clone, 4);
    const liveClone = path.join(run, 'scratchkit-77'); write(path.join(liveClone, 'f'), 'x'); age(liveClone, 4);
    fs.mkdirSync(path.join(old, '.worktrees', 'ch-77-t'), { recursive: true });
    const keptClone = path.join(run, 'rv5'); write(path.join(keptClone, '.keep'), ''); age(keptClone, 4);
    // f: git: a stale lock, loose objects, a core dump; b: a worktree outside .worktrees/, an idle live ticket's with node_modules
    const lock = path.join(old, '.git', 'index.lock'); write(lock, ''); age(lock, 0.2);
    const core = path.join(old, 'core.4242'); write(core, 'x'.repeat(100));
    const elsewhere = path.join(tmp, 'elsewhere-wt');
    const id = 'ch-30-t';
    F.ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the prune check passes in CI'] })], SUP);
    fs.rmSync(lock);
    g(['worktree', 'add', '-q', '--detach', elsewhere, 'origin/main'], old);
    const idleWt = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, idleWt, 'origin/main'], old);
    write(path.join(idleWt, 'node_modules', 'left-pad', 'index.js'), 'x'.repeat(500));
    write(lock, ''); age(lock, 0.2);

    const knobs = { DEVTEAM_PRUNE_DUPE_MIN: '1000', DEVTEAM_PRUNE_LEAK_MIN: '5', DEVTEAM_PRUNE_CACHE_MIN: '1000', DEVTEAM_PRUNE_BACKUP_MIN: '1000', DEVTEAM_PRUNE_TRANSCRIPT_MIN: '1000', DEVTEAM_PRUNE_LOG_MIN: '1000', DEVTEAM_PRUNE_LOG_GROW_MIN: '100', DEVTEAM_PRUNE_GIT_LOOSE_MIN: '1', DEVTEAM_PRUNE_WT_IDLE_S: '0', DEVTEAM_PRUNE_INODES_MIN: '120',
      DEVTEAM_PRUNE_FACTS: JSON.stringify({ cpu_some60: 87, mem_some60: 0, throttled_share: 0.99, free_bytes: 20e9, total_bytes: 492e9, inodes_used_share: 0.85 }) };
    const r = F.prune([], knobs);
    // scratch: s/ and loose entries and the old session SAFE, the checkout reported, the fresh ones left
    assert.deepEqual(where(r, 'scratch-session'), [looseFile, loose, oldSession, sOld, mut, botScratch].sort());
    assert.deepEqual(of(r, 'scratch-session').filter((f) => !f.safe).map((f) => f.where), [botScratch], 'stacksbot\'s: reported only');
    assert.match(of(r, 'scratch-session').find((f) => f.where === botScratch).why, /never acted on/);
    assert.deepEqual(where(r, 'operator-scratch'), [opTmp]);
    assert.deepEqual(where(r, 'temp-inodes'), [path.join(fs.realpathSync(tmp), 'tsx-1000')]);
    assert.deepEqual(where(r, 'scratch-checkout'), [withGit]);
    // temp
    assert.deepEqual(where(r, 'temp-ephemeral'), [mk, yarn].sort());
    assert.deepEqual(where(r, 'browser-profile-stale'), [scoped, profile].sort());
    const grouped = of(r, 'temp-stale').find((f) => f.items);
    assert.ok(grouped, 'six build-audit-* entries are one line');
    assert.equal(grouped.where, path.join(fs.realpathSync(tmp), 'build-audit-*'));
    assert.deepEqual(grouped.items.map((i) => i.where).sort(), audits.map((p) => path.join(fs.realpathSync(tmp), path.basename(p))).sort());
    assert.match(grouped.what, /^6 temp entries build-audit-\*$/);
    assert.ok(!r.findings.some((f) => f.class === 'temp-stale' && f.where.includes('node-compile-cache')), 'a cache the box keeps is no stale temp');
    assert.deepEqual(where(r, 'temp-cache'), ['node-compile-cache', 'tsx-1000'].map((n) => path.join(fs.realpathSync(tmp), n)));
    assert.equal(of(r, 'temp-dupe').length, 1);
    assert.match(of(r, 'temp-dupe')[0].what, /^2 copies of USB-Club\.zip$/);
    assert.equal(of(r, 'temp-leak').length, 1);
    assert.match(of(r, 'temp-leak')[0].what, /^5 temp entries qbcheck-\*$/);
    // home caches
    assert.deepEqual(where(r, 'cache-gh-logs'), [ghOld]);
    assert.deepEqual(where(r, 'cache-npx'), [npx]);
    assert.deepEqual(where(r, 'cache-agent-tools'), [tools]);
    assert.deepEqual(where(r, 'backup-old'), [backup]);
    assert.deepEqual(where(r, 'toolchain-unused'), [path.join(pw, 'chromium-1140'), path.join(mise, '12.19.0')].sort());
    assert.deepEqual(where(r, 'devteam-litter'), [litter, litter2].sort());
    // transcripts and Claude Code's leftovers
    assert.deepEqual(where(r, 'transcript-orphan'), [orphanT]);
    assert.deepEqual(where(r, 'transcript-big'), [bigT]);
    assert.deepEqual(of(r, 'claude-litter').map((f) => f.what).sort(), ['1 session pid files', '1 ~/.claude.json.tmp.* files']);
    // logs: the big one and the growing one
    assert.deepEqual(where(r, 'log-runaway'), [memsnap, testLog].sort());
    assert.match(of(r, 'log-runaway').find((f) => f.where === testLog).why, /growing/);
    // run/: only the untouched copy with no live number and no .keep; its dead pid file
    assert.deepEqual(where(r, 'run-scratch'), [clone]);
    assert.equal(of(r, 'run-scratch')[0].safe, false, 'under a root: reported, never removed');
    assert.equal(of(r, 'pidfile-stale').length, 1);
    assert.deepEqual(of(r, 'pidfile-stale')[0].files, [path.join(clone, 'build.pid')]);
    // git and worktrees
    assert.deepEqual(where(r, 'git-lock-stale'), [fs.realpathSync(lock)]);
    assert.equal(of(r, 'git-bloat').length, 1);
    assert.deepEqual(where(r, 'core-dump'), [core]);
    assert.equal(of(r, 'binary-foreign').length, 1);
    assert.deepEqual(of(r, 'binary-foreign')[0].files, [foreign]);
    assert.deepEqual(where(r, 'worktree-elsewhere'), [fs.realpathSync(elsewhere)]);
    assert.ok(where(r, 'worktree-idle').includes(idleWt), JSON.stringify(where(r, 'worktree-idle')));
    assert.deepEqual(of(r, 'build-idle').find((f) => f.where === idleWt)?.files, ['node_modules']);
    // the machine
    assert.match(of(r, 'box-pressure')[0].why, /waited for CPU 87%.*99% of periods/);
    assert.match(of(r, 'disk-pressure')[0].why, /20 GB free; 85% of inodes used; free space fell 20 GB/);
    // every REPORT class here is report only, every SAFE one says what it would do
    for (const f of r.findings) if (f.where !== botScratch) assert.equal(f.safe, ['scratch-session', 'temp-ephemeral', 'browser-profile-stale', 'temp-stale', 'cache-gh-logs', 'cache-npx', 'devteam-litter', 'scratch-stale', 'log-rotated', 'worktree-finished'].includes(f.class), `${f.class}: SAFE or REPORT`);

    // --apply: the SAFE ones go (a group's items each), nothing a REPORT names
    const a = F.prune(['--apply'], knobs);
    for (const f of a.findings) assert.equal(f.done === undefined, !f.safe, `${f.class}: ${f.done}`);
    assert.match(a.findings.find((f) => f.items && f.class === 'temp-stale').done, /^removed 6 of 6$/);
    for (const p of [sOld, loose, looseFile, oldSession, mut, yarn, mk, profile, scoped, ...audits, ghOld, npx, litter, litter2]) assert.ok(!fs.existsSync(p), `${p} removed`);
    for (const p of [sFresh, path.join(sFresh, 'f.txt'), botScratch, opTmp, tsx, withGit, kept, ghNew, tools, backup, path.join(mise, '12.19.0'), orphanT, bigT, memsnap, clone, liveClone, keptClone, lock, core, elsewhere, path.join(idleWt, 'node_modules'), tmpJson, path.join(home, '.claude', 'sessions', `${deadPid}.json`)]) assert.ok(fs.existsSync(p), `${p} kept`);
    const log = fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.log`), 'utf8');
    assert.match(log, /removed 6 of 6 temp-stale 6 temp entries build-audit-\*/);
    // the state keeps the sizes growth is measured against
    const st = JSON.parse(fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.json`), 'utf8'));
    assert.equal(st.disk_free, 20e9);
    fs.rmSync(lock);
  } finally { F.done(); }
});

test('the survey\'s processes: spring, tail -f, zombies, long tests, listeners, a stray postgres and its databases, watchman, inotify, the kit\'s polling, a sensor with no heartbeat', { skip: !linux && 'the process classes read /proc' }, () => {
  const F = setup('procs');
  const { old, base, tmp, bin } = F;
  try {
    const sleep = execFileSync('sh', ['-c', 'command -v sleep'], { encoding: 'utf8' }).trim();
    // spring in a checkout that is gone, and one idle in one that is not
    const goneDir = path.join(base, 'gone-checkout', 'server');
    const springGone = F.detached(goneDir, 'bash', '-c', `exec -a "spring server | cocoon | started 14 hours ago" ${sleep} 300`);
    const springIdle = F.detached(path.join(base, 'kept-checkout'), 'bash', '-c', `exec -a "spring app    | cocoon | started 23 hours ago | test mode" ${sleep} 300`);
    // tail -f with its output to /dev/null, and one writing a file someone may read
    const followed = path.join(base, 'mut-out.txt');
    fs.writeFileSync(followed, 'x\n');
    const tailOrphan = F.detached(base, 'tail', '-n', '+3', '-f', followed);
    const tailFile = Number(execFileSync('sh', ['-c', 'tail -f "$1" > "$2" 2>/dev/null </dev/null & echo $!', 'sh', followed, path.join(base, 'copy.txt')], { encoding: 'utf8' }).trim());
    F.spawned.push(tailFile);
    // a zombie: its parent exec'd into sleep and never waits
    const zParent = F.detached(base, 'sh', '-c', `(true) & exec ${sleep} 300`);
    let zombie;
    for (let i = 0; i < 100 && !zombie; i++) { zombie = childOf(zParent); if (!zombie) pause(20); }
    assert.ok(zombie, 'the zombie is there');
    F.spawned.push(zombie);
    // a long test run
    const testRun = F.detached(path.join(base, 'tests'), 'bash', '-c', `exec -a "node --test test/slow.test.mjs" ${sleep} 300`);
    // a listener whose folder is gone, one on localhost re-parented
    const listen = (host) => `require('net').createServer().listen(0, '${host}'); setInterval(() => {}, 1000)`;
    const portDir = path.join(base, 'nf6-repro', 'serve1');
    const portGone = F.detached(portDir, process.execPath, '-e', listen('127.0.0.1'));
    const portLocal = F.detached(path.join(base, 'serve2'), process.execPath, '-e', listen('0.0.0.0'));
    // a postgres whose data folder is in temp (a script named postgres), and psql answering for it
    const pgBin = path.join(base, 'pgbin');
    F.script(path.join(pgBin, 'postgres'), `${sleep} 300`);
    const pg = F.detached(base, path.join(pgBin, 'postgres'), '-D', path.join(tmp, 'assets-373-pg.x', 'data'), '-p', '5999');
    F.script(path.join(bin, 'psql'), `case "$*" in
  *"idle in transaction"*) printf '4242\\tstacks_test_stacks_419_chat\\t1200\\trails\\n' ;;
  *) printf 'stacks_test_stacks_419_chat\\t30000000\\t0\\t200000\\nstacks_test_stacks_418_x\\t20000000\\t0\\t200000\\nstacks_test_stacks_77_x\\t1\\t0\\t200000\\nmothership_test_app01\\t1\\t0\\t200000\\nstacks_test_stacks_420_y\\t1\\t1\\t200000\\nstacks_test_stacks_421_z\\t1\\t0\\t60\\nstacks_dev\\t1\\t0\\t200000\\n' ;;
esac`);
    fs.mkdirSync(path.join(old, '.worktrees', 'stacks-77-x'), { recursive: true });
    // watchman: two daemons (scripts named watchman), its state file naming its roots, and a client on
    // PATH that logs every call (only watch-del --no-spawn may come: the command would start a daemon)
    const wmd = path.join(base, 'wmd');
    F.script(path.join(wmd, 'watchman'), `${sleep} 300`);
    const wm1 = F.detached(base, path.join(wmd, 'watchman'));
    const wm2 = F.detached(base, path.join(wmd, 'watchman'));
    const wmLog = path.join(base, 'watchman.log');
    const goneRoot = path.join(base, 'tzprobe-gone');
    const tmpRoot = path.join(tmp, 's-177', 'scratchpad', 'tzprobe');
    fs.mkdirSync(tmpRoot, { recursive: true });
    write(path.join(tmp, `${os.userInfo().username}-state`, 'state'), JSON.stringify({ version: '2024.01.01.00', watched: [fs.realpathSync(old), goneRoot, path.join(base, 'watched'), tmpRoot].map((p) => ({ path: p, triggers: [] })) }));
    F.script(path.join(bin, 'watchman'), `echo "$@" >> "${wmLog}"; echo '{}'`);
    // inotify: a node watching four files
    const watched = path.join(base, 'watched');
    for (const n of ['a', 'b', 'c', 'd']) write(path.join(watched, n), 'x');
    const watcher = F.detached(watched, process.execPath, '-e', "for (const n of 'abcd') require('fs').watch(n); setInterval(() => {}, 1000)");
    // the kit's polling: four devteam.mjs wait in one project; a sensor stream with no heartbeat
    const fakeKit = path.join(base, 'fake-kit', 'devteam.mjs');
    write(fakeKit, 'setInterval(() => {}, 1000);\n');
    const waits = [1, 2, 3, 4].map(() => F.detached(old, process.execPath, fakeKit, 'wait'));
    const sensor = F.detached(old, process.execPath, fakeKit, 'sensor', 'stream', 'g3d-stacks-logs');
    pause(800);
    fs.rmSync(path.join(base, 'gone-checkout'), { recursive: true });
    fs.rmSync(path.join(base, 'nf6-repro'), { recursive: true });

    const knobs = { DEVTEAM_PRUNE_SPRING_S: '0', DEVTEAM_PRUNE_FOLLOW_S: '0', DEVTEAM_PRUNE_TEST_S: '0', DEVTEAM_PRUNE_PORT_S: '0', DEVTEAM_PRUNE_INOTIFY_MIN: '3' };
    const r = F.prune([], knobs);
    const pids = (cls) => of(r, cls).map((f) => f.pid).sort();
    assert.deepEqual(pids('spring-orphan'), [springGone]);
    assert.deepEqual(pids('spring-idle'), [springIdle]);
    assert.deepEqual(pids('follower-orphan'), [tailOrphan]);
    assert.ok(!r.findings.some((f) => f.pid === tailFile && f.safe), 'a tail -f writing a file is not stopped');
    assert.deepEqual(pids('zombie-old'), [zombie]);
    assert.match(of(r, 'zombie-old')[0].why, new RegExp(`pid ${zParent}`));
    assert.deepEqual(pids('test-long'), [testRun]);
    assert.deepEqual(pids('port-orphan'), [portGone]);
    assert.deepEqual(pids('port-stray'), [portLocal]);
    assert.deepEqual(pids('db-cluster-stray'), [pg]);
    const dbs = of(r, 'db-test-orphan');
    assert.deepEqual(dbs.map((f) => f.where).sort(), ['localhost:5999/stacks_test_stacks_418_x', 'localhost:5999/stacks_test_stacks_419_chat'], 'not a live ticket\'s, not a shared one, not a connected one, not a young one, not a non-test one');
    assert.ok(dbs.every((f) => !f.safe), 'databases are never touched');
    assert.deepEqual(of(r, 'db-idle-transaction').map((f) => f.what), ['postgres backend 4242 on stacks_test_stacks_419_chat']);
    assert.deepEqual(where(r, 'watchman-root'), [goneRoot, tmpRoot].sort(), 'a gone root and a temp one are SAFE');
    assert.deepEqual(where(r, 'watchman-repo'), [fs.realpathSync(old)], 'a whole repo is reported; a plain folder is neither');
    assert.ok(!fs.existsSync(wmLog), 'the report never runs the watchman command');
    assert.equal(of(r, 'daemon-duplicate').length, 1);
    assert.deepEqual(pids('inotify-pressure'), [watcher]);
    assert.match(of(r, 'inotify-pressure')[0].why, /holds 4 inotify watches/);
    assert.deepEqual(of(r, 'kit-poll').map((f) => f.what), ['4 devteam.mjs wait']);
    assert.deepEqual(pids('sensor-stale'), [sensor]);
    assert.ok(!r.findings.some((f) => [wm1, wm2, ...waits].includes(f.pid) && f.safe), 'nothing SAFE about a daemon or the kit\'s own');

    // --apply: the SAFE processes stop, watchman drops the two roots; every REPORT one still runs
    const a = F.prune(['--apply'], knobs);
    for (const f of a.findings) assert.equal(f.done === undefined, !f.safe, `${f.class}: ${f.done}`);
    for (const p of [springGone, tailOrphan, portGone]) assert.ok(waitGone(p), `pid ${p} stopped: ${JSON.stringify(a.findings.filter((f) => f.pid === p).map((f) => [f.class, f.done, f.why]))}`);
    for (const p of [springIdle, tailFile, zParent, testRun, portLocal, pg, wm1, wm2, watcher, sensor, ...waits]) assert.ok(alive(p), `pid ${p} still running`);
    assert.deepEqual(fs.readFileSync(wmLog, 'utf8').trim().split('\n').sort(), [goneRoot, tmpRoot].map((p) => `--no-spawn --no-pretty watch-del ${p}`).sort());
  } finally { F.done(); }
});

test('a test\'s leaked tmux server is killed; panes: an agent in an unknown window, an idle agent, its huge context, scrollback', { skip: (!linux || !hasTmux) && 'needs /proc and tmux' }, () => {
  const F = setup('tmux');
  const { base, home, tmp } = F;
  const servers = [];
  try {
    // a leaked test server: its socket under a dtr-* run folder in temp (tmux -L prune there)
    const dtr = path.join(tmp, 'dtr-ZzgVfT', 'dt-tmux-ZzgVfT');
    fs.mkdirSync(dtr, { recursive: true });
    const tm = (dir, args) => execFileSync('tmux', ['-L', 'prune', '-f', '/dev/null', ...args], { encoding: 'utf8', env: { ...process.env, TMUX_TMPDIR: dir, TMUX: '' } }).trim();
    tm(dtr, ['new-session', '-d', '-s', 'devteam-sleep-races-8b5199', 'sleep 300']);
    servers.push(dtr);
    const leak = Number(tm(dtr, ['display-message', '-p', '#{pid}']));
    const leakPane = Number(tm(dtr, ['display-message', '-p', '#{pane_pid}']));
    F.spawned.push(leak, leakPane);
    // the panes' own server (the fixture's default), with a claude in a window no launcher names
    const panesDir = path.join(base, 'dt-tmux-panes');
    fs.mkdirSync(panesDir, { recursive: true });
    const agentDir = path.join(base, 'agents', 'odd');
    fs.mkdirSync(agentDir, { recursive: true });
    tm(panesDir, ['new-session', '-d', '-s', 'home', '-n', 'my-experiment', '-c', agentDir, `bash -c 'exec -a claude ${process.execPath} -e "setInterval(() => {}, 1000)" -- --resume abc12345'`]);
    servers.push(panesDir);
    const agent = Number(tm(panesDir, ['display-message', '-p', '#{pane_pid}']));
    F.spawned.push(agent, Number(tm(panesDir, ['display-message', '-p', '#{pid}'])));
    // its transcript: untouched 7 hours, its last turn 300k tokens of context
    const tf = path.join(home, '.claude', 'projects', key(agentDir), 'abc12345.jsonl');
    write(tf, `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'go' } })}\n${JSON.stringify({ type: 'assistant', message: { id: 'm1', usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 300000 } } })}\n`);
    const t7 = new Date(Date.now() - 7 * 3600000);
    fs.utimesSync(tf, t7, t7);
    pause(500);

    const knobs = { DEVTEAM_PRUNE_TMUX_S: '0', DEVTEAM_PRUNE_TMUX_L: 'prune', TMUX_TMPDIR: panesDir, DEVTEAM_PRUNE_IDLE_S: '3600', DEVTEAM_PRUNE_HISTORY_MIN: '0' };
    const r = F.prune([], knobs);
    assert.deepEqual(of(r, 'tmux-leak').map((f) => f.pid), [leak]);
    assert.equal(of(r, 'tmux-leak')[0].where, path.join(fs.realpathSync(dtr), `tmux-${process.getuid()}`, 'prune'));
    assert.deepEqual(of(r, 'pane-unknown').map((f) => f.pid), [agent]);
    assert.deepEqual(of(r, 'agent-idle').map((f) => f.pid), [agent]);
    assert.ok(!r.findings.some((f) => f.pid === agent && f.safe), 'an agent in a pane is never stopped');
    assert.match(of(r, 'transcript-big').find((f) => f.where === tf)?.why ?? '', /last turn carried 300k tokens/);
    assert.equal(of(r, 'pane-history').length, 1, 'the panes server\'s one pane, at the knob');

    const a = F.prune(['--apply'], knobs);
    assert.equal(a.findings.find((f) => f.class === 'tmux-leak').done, 'stopped (tmux kill-server)');
    assert.ok(waitGone(leak), 'the leaked server is gone');
    assert.ok(alive(agent), 'the panes server\'s agent still runs');
  } finally {
    for (const dir of servers) spawnSync('tmux', ['-L', 'prune', 'kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir, TMUX: '' } });
    F.done();
  }
});
