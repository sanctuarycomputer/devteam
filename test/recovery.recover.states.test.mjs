// recover: the states a supervisor is found in (parked, stopped, live, stale) and what resumes it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, fixture, HOME, OFF, SID, SKIP, sleepMs } from './lib/recovery-fixture.mjs';
import { asOwner, recover, upFile, upRecord, seenUp, privateServer, sessionTranscript } from './lib/kit-1211-recover.mjs';

test('recover: a parked or drained fleet\'s supervisor comes back, pause or move', { skip: !hasTmux }, async () => {
  const F = fixture('recheld', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(F);
    await seenUp(F);
    F.killSession();
    // a supervisor is down only when someone exits it: a pause, a move or a drain brings it back
    for (const hold of [['park', '--reason', 'throttling spend'], ['park', '--move', '--reason', 'moving'], ['drain', '--move', '--reason', 'moving']]) {
      assert.equal(F.run(['fleet', ...hold]).status, 0);
      assert.match(recover(F, ['--dry-run'], server.env).stdout, new RegExp(`^would resume session ${SID}`), `fleet ${hold.join(' ')}: its supervisor comes back`);
      assert.equal(F.run(['fleet', hold[0] === 'park' ? 'unpark' : 'undrain']).status, 0);
    }
    assert.deepEqual(F.claudeCalls(), []);
    assert.match(recover(F, ['--force', '--dry-run'], server.env).stdout, new RegExp(`^would resume session ${SID}`), '--force: its supervisor decides');
  } finally { server.done(); F.done(); }
});

test('recover: one the owner stopped stays stopped, whether a tick saw it or not; --force starts it', { skip: !hasTmux }, async () => {
  const F = fixture('recstopped', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(F);
    await seenUp(F);
    // closed while the machine stayed up, and no tick since
    F.killSession();
    assert.match(recover(F, [], { DEVTEAM_MACHINE_EPOCH: 'boot1' }).stdout, /left stopped/, 'the same boot, the same tmux server: closed, not died');
    // closed in tmux and a tick saw it: it says stopped, and a later restart doesn't undo that
    F.ensureSession();
    write(upFile(F), JSON.stringify({ ...upRecord(F), up: true, machine: 'boot1', server: spawnSync('tmux', ['list-sessions', '-F', '#{pid}'], { encoding: 'utf8' }).stdout.trim().split('\n')[0] }));
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(upRecord(F).up, false, 'the tick noticed');
    assert.match(recover(F, [], server.env).stdout, /left stopped \(stopped before the restart/);
    assert.deepEqual(F.claudeCalls(), []);
    assert.match(recover(F, ['--force', '--dry-run'], server.env).stdout, /^would resume/);
  } finally { server.done(); F.done(); }
});

test('recover: a live supervisor gets no second one, in tmux or in a terminal, even with --force', { skip: !hasTmux }, async () => {
  const F = fixture('reclive', { resume: CLAUDE_RESUME });
  const fgDir = fs.mkdtempSync(path.join(F.base, 'fg-'));
  let fg;
  try {
    sessionTranscript(F);
    await seenUp(F);
    assert.match(recover(F, ['--force']).stdout, /already running/);
    F.killSession();
    // A supervisor in a plain terminal is known by its own commands: the kit found the agent above it.
    write(path.join(fgDir, 'claude'), `require('child_process').spawnSync(process.execPath, [${JSON.stringify(path.join(F.root, 'docs/devteam/scripts/devteam.mjs'))}, 'knowledge', 'add', '--kind', 'fact', '--statement', 's'], { stdio: 'ignore' }); setInterval(() => {}, 1000);\n`);
    fs.rmSync(upFile(F), { force: true });
    fs.rmSync(path.join(F.root, 'docs/devteam/run/supervisor-up.checked'), { force: true });
    fg = spawn(process.execPath, [path.join(fgDir, 'claude'), SKIP.trim()], { cwd: F.root, env: { ...F.env(), DEVTEAM_SUPERVISOR_UP: '', TMUX: '', TMUX_PANE: '', DEVTEAM_MACHINE_EPOCH: 'boot1' }, stdio: 'ignore' });
    await until(() => fs.existsSync(upFile(F)) && upRecord(F).kind === 'foreground', 'its own command noted it');
    assert.equal(upRecord(F).pid, fg.pid);
    assert.equal(upRecord(F).skip, true, 'its flag, read from the process');
    assert.match(recover(F, ['--force']).stdout, /already running/, 'alive: no second one');
    assert.deepEqual(F.claudeCalls(), []);
    fg.kill('SIGKILL');
    await until(() => fg.exitCode !== null || fg.signalCode !== null, 'it stopped');
    await until(() => recover(F, ['--dry-run']).stdout.startsWith('would resume'), 'dead, on a new boot, it is due');
  } finally { fg?.kill('SIGKILL'); F.done(); }
});

test('recover --here: a supervisor from a plain terminal comes back in this one', { skip: !hasTmux }, () => {
  const F = fixture('rechere', { resume: CLAUDE_RESUME });
  const bin = fs.mkdtempSync(path.join(F.base, 'bin-'));
  const calls = path.join(F.base, 'here-calls');
  try {
    sessionTranscript(F);
    write(upFile(F), JSON.stringify({ at: new Date().toISOString(), up: true, kind: 'foreground', pid: null, start: null, machine: 'boot1', skip: false }));
    write(path.join(bin, 'claude'), `#!/bin/sh\nprintf '%s\\n' "$*" >> ${JSON.stringify(calls)}\n`);
    fs.chmodSync(path.join(bin, 'claude'), 0o755);
    const did = spawnSync(process.execPath, [path.join(F.root, 'docs/devteam/scripts/devteam.mjs'), 'recover', '--here'], { cwd: F.root, encoding: 'utf8', env: { ...F.env(asOwner), SHELL: '/bin/sh', PATH: `${bin}${path.delimiter}${process.env.PATH}` } });
    assert.equal(did.status, 0, did.stderr);
    assert.match(did.stdout, /in this terminal/);
    assert.match(fs.readFileSync(calls, 'utf8'), new RegExp(`^--settings \\S+supervisor-claude\\.json --resume ${SID} This machine restarted`), 'no permissions flag: it had none');
  } finally { F.done(); }
});

test('recover: the log is no evidence of being up, and the flag is dropped only for someone at a laptop with evidence', { skip: !hasTmux }, async () => {
  const F = fixture('recgrant', { resume: CLAUDE_RESUME });
  try {
    sessionTranscript(F);
    assert.match(recover(F).stdout, /left stopped \(not running before/, 'nothing recorded: stays stopped');
    F.logLine('supervisor', { type: 'act', class: 'supervisor-up', what: `the supervisor was up with ${SKIP.trim()}`, refs: [], reversible: true });
    F.logLine('supervisor', { type: 'observation', source: 'pane', kind: 'supervisor-up', subject: 'supervisor', detail: 'up', detector: 'pane', source_key: 'x' });
    assert.match(recover(F).stdout, /left stopped \(not running before/, 'the log is no evidence of being up');
    assert.equal(recover(F, ['--force', '--dry-run']).stdout, `would resume session ${SID}\n`, '--force: the owner\'s command as configured');
    // evidence that it ran without the flag: dropped at a laptop, and never for the box or --force
    write(upFile(F), JSON.stringify({ at: new Date().toISOString(), up: true, kind: 'tmux', pane: '%1', server: null, machine: 'boot1', skip: false }));
    assert.match(recover(F, ['--dry-run']).stdout, new RegExp(`^would resume session ${SID} \\(without ${SKIP.trim()}: it ran without it\\)`));
    for (const args of [['--force'], ['--was-up'], ['--session', 'home', '--was-up']]) assert.equal(recover(F, [...args, '--dry-run']).stdout, `would resume session ${SID}\n`, args.join(' '));
    assert.notEqual(F.run(['recover'], { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'x-1' }).status, 0, 'a worker can\'t');
  } finally { F.done(); }
});

test('recover: a stale record stays stopped, a record from the future does too, and nothing wedges', { skip: !hasTmux }, () => {
  const F = fixture('recstale', { resume: CLAUDE_RESUME });
  try {
    sessionTranscript(F);
    const rec = { up: true, kind: 'tmux', pane: '%1', server: null, machine: 'boot1', skip: true };
    write(upFile(F), JSON.stringify({ ...rec, at: new Date(Date.now() - 4 * 86400000).toISOString() }));
    assert.match(recover(F).stdout, /left stopped \(last seen up 4 days ago/);
    write(upFile(F), JSON.stringify({ ...rec, at: new Date(Date.now() + 3600000).toISOString() }));
    assert.match(recover(F).stdout, /left stopped \(its record .* future/);
    // a recover that crashed mid-start: "starting" goes stale, and one dated in the future is ignored
    write(upFile(F), JSON.stringify({ ...rec, at: new Date().toISOString(), starting: Date.now() - 3600000 }));
    assert.match(recover(F, ['--dry-run']).stdout, /^would resume/);
    write(upFile(F), JSON.stringify({ ...rec, at: new Date().toISOString(), starting: Date.now() + 3600000 }));
    assert.match(recover(F, ['--dry-run']).stdout, /^would resume/);
    const lock = path.join(F.root, 'docs/devteam/run/recover.lock');
    fs.mkdirSync(lock, { recursive: true });
    const old = new Date(Date.now() - 3600000);
    fs.utimesSync(lock, old, old);
    assert.match(recover(F).stdout, /^resumed/, 'a lock left by a crash goes, and the restore goes ahead');
    assert.ok(!fs.existsSync(lock));
  } finally { spawnSync('tmux', ['kill-session', '-t', `=${F.session}`]); F.done(); }
});

test('recover: only the Claude Code harness resumes exactly, and the other says so', { skip: !hasTmux }, async () => {
  const F = fixture('reccodex', { resume: 'codex resume' });
  try {
    sessionTranscript(F);
    await seenUp(F);
    F.killSession();
    assert.match(recover(F, ['--dry-run']).stdout, /^would start fresh .*only Claude Code can resume a conversation exactly/);
  } finally { F.done(); }
});

test('recover --machine: every repo recorded on the machine, with each repo\'s own answer, a sibling skipped', { skip: !hasTmux }, async () => {
  const A = fixture('recmach-a', { resume: CLAUDE_RESUME });
  const B = fixture('recmach-b', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(A);
    await seenUp(A, { skip: true });
    A.killSession();
    B.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(B.run(['fleet', 'park', '--move', '--reason', 'x']).status, 0);
    const reg = path.join(HOME, '.devteam', `repos-${process.env.DEVTEAM_HUB_PORT}`);
    fs.writeFileSync(path.join(reg, 'junk.json'), '{ not json');
    write(path.join(reg, 'gone.json'), JSON.stringify({ root: path.join(A.base, 'not-a-repo') }));
    const said = A.run(['recover', '--machine', '--dry-run'], { ...asOwner, ...server.env }).stdout;
    assert.match(said, new RegExp(`^recmach-a: would resume session ${SID}`, 'm'));
    assert.match(said, /^recmach-b: (would resume|would start fresh|left stopped \(not running before)/m, 'a parked fleet is no reason to leave it stopped');
    assert.match(said, /^not-a-repo: skipped/m);
    // a repo with the kit but no settings isn't adopted: refused on its own too, nothing started
    const kitOnly = path.join(A.base, 'kit-only');
    fs.mkdirSync(path.join(kitOnly, 'docs/devteam/scripts'), { recursive: true });
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: kitOnly });
    fs.copyFileSync(path.join(A.root, 'docs/devteam/scripts/devteam.mjs'), path.join(kitOnly, 'docs/devteam/scripts/devteam.mjs'));
    const skipped = spawnSync(process.execPath, [path.join(kitOnly, 'docs/devteam/scripts/devteam.mjs'), 'recover'], { cwd: kitOnly, encoding: 'utf8', env: A.env(asOwner) });
    assert.notEqual(skipped.status, 0);
    assert.match(skipped.stderr, /no docs\/devteam\/project\/settings\.md here/);
    // two that aren't linked are both started; a home's sibling only with --force is skipped
    const sf = path.join(B.root, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, fs.readFileSync(sf, 'utf8').replace('"project":', `"links": { "recmach-a": { "kind": "repo", "remote": ${JSON.stringify(A.root)}, "title": "a" } },\n  "project":`));
    const forced = A.run(['recover', '--machine', '--force', '--dry-run'], { ...asOwner, ...server.env }).stdout;
    assert.match(forced, /^recmach-a: skipped \(a sibling of recmach-b\)/m);
    assert.match(forced, /^recmach-b: would start fresh/m);
  } finally { server.done(); A.done(); B.done(); }
});

test('recover: two at once on one repo start one supervisor', { skip: !hasTmux }, async () => {
  const F = fixture('reccurrent', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(F);
    await seenUp(F);
    F.killSession();
    const dt = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    const once = () => new Promise((resolve) => execFile(process.execPath, [dt, 'recover'], { cwd: F.root, env: F.env({ ...asOwner, ...server.env }), encoding: 'utf8' }, (err, stdout, stderr) => resolve({ status: err?.code ?? 0, stdout, stderr })));
    // fetch first, so with origin/main already current neither recover sets the ref and the start claim
    // alone is under test; two recovers meeting a moved origin's ref lock is kit-910's test below
    execFileSync('git', ['fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main'], { cwd: F.root });
    const both = await Promise.all([once(), once()]);
    assert.deepEqual(both.map((r) => r.status), [0, 0], both.map((r) => `${r.stdout}${r.stderr}`.trim()).join(' | '));
    assert.equal(both.filter((r) => /^resumed session/.test(r.stdout)).length, 1, both.map((r) => r.stdout).join());
    assert.equal(both.filter((r) => /^already running/.test(r.stdout)).length, 1, both.map((r) => r.stdout).join());
    await until(() => F.claudeCalls().length === 1, 'the stand-in claude ran');
    sleepMs(300);
    assert.equal(F.claudeCalls().length, 1, 'one supervisor');
    const windows = spawnSync('tmux', ['list-windows', '-a', '-F', '#W'], { env: { ...process.env, TMUX_TMPDIR: server.dir }, encoding: 'utf8' }).stdout.trim().split('\n');
    assert.deepEqual(windows, ['supervisor']);
  } finally { server.done(); F.done(); }
});
