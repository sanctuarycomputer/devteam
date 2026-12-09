import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import { hasTmux, until, write } from './lib/kit.mjs';
import { fixture as recoveryFixture, STUB_SHELL, UNDER } from './lib/recovery-fixture.mjs';
import { sleep } from './lib/kit-1205-load-settings-moved-ref.mjs';
import { cliRead } from './lib/cli-source.mjs';

// An offline boot doesn't leave a fleet down for good (a-20261122-164700129-supervisor): a relaunch
// or a supervisor start refused while origin is unreadable says why and starts nothing, and the next
// accounts-tick that is due, or the next recover, starts it once origin answers.
test('origin unreadable at a relaunch or a recover: refused with the reason, and the next pass once origin answers starts it with the owner\'s command', { skip: hasTmux ? false : 'no tmux' }, async (t) => {
  const F = recoveryFixture('origin-back');
  const g = (args) => spawnSync('git', args, { cwd: F.root, encoding: 'utf8' }).stdout.trim();
  const url = g(['remote', 'get-url', 'origin']);
  const down = () => g(['remote', 'set-url', 'origin', path.join(F.base, 'no-such-remote.git')]);
  const up = () => g(['remote', 'set-url', 'origin', url]);
  try {
    await t.test('accounts-tick: refused while origin is down, relaunched by the next due tick once it answers', async () => {
      F.worker('demo-01-a');
      down();
      let said;
      try { said = F.tick(UNDER(F)); } finally { up(); }
      assert.match(said, /could not relaunch demo-01-a: [\s\S]*could not read main from origin/);
      sleep(1000);
      assert.deepEqual(F.relaunched(), [], 'nothing started');
      assert.ok(!F.windows().includes('demo-01-a'), 'no window');
      // the attempt it spent, 11 minutes ago: the next one is due
      write(F.restartsFile, JSON.stringify({ 'demo-01-a': [Date.now() - 11 * 60000] }));
      assert.match(F.tick(UNDER(F)), /relaunched demo-01-a/);
      await until(() => F.relaunched().length === 1, 'relaunched with the owner\'s resume_command');
    });
    await t.test('accounts-tick, origin hung: the relaunch refuses with "did not answer in time" inside the tick, never killed by it', async () => {
      F.worker('demo-02-b');
      const pidFile = path.join(F.base, 'transport.pid');
      const hang = path.join(F.base, 'hang-ssh.sh');
      fs.writeFileSync(hang, `#!/bin/sh\nsleep 300 &\necho $! > '${pidFile}'\nwait\n`, { mode: 0o755 });
      g(['remote', 'set-url', 'origin', 'ssh://probe.invalid/x.git']);
      g(['config', 'core.sshCommand', hang]);
      let said;
      try { said = F.tick({ ...UNDER(F), DEVTEAM_LAUNCH_ORIGIN_MS: '2500' }); } finally { g(['config', '--unset', 'core.sshCommand']); up(); }
      assert.match(said, /could not relaunch demo-02-b: [\s\S]*could not read main from origin \(it did not answer in time\)/);
      const pid = Number(cliRead(fs.readFileSync, fs, pidFile, 'utf8'));
      const alive = () => { const st = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim(); return !!st && !st.startsWith('Z'); };
      for (let i = 0; i < 50 && alive(); i++) sleep(100);
      const left = alive();
      if (left) process.kill(pid, 'SIGKILL');
      assert.ok(!left, 'the transport process is gone');
      assert.deepEqual(F.relaunched().filter((n) => n === 'demo-02-b'), [], 'nothing started');
    });
    await t.test('accounts-tick, origin hung, the tick\'s own deadline near: the relaunch refuses before it, not after the 30 s', () => {
      F.worker('demo-03-c');
      const hang = path.join(F.base, 'hang-ssh-2.sh');
      fs.writeFileSync(hang, '#!/bin/sh\nexec sleep 300\n', { mode: 0o755 });
      g(['remote', 'set-url', 'origin', 'ssh://probe.invalid/x.git']);
      g(['config', 'core.sshCommand', hang]);
      // no DEVTEAM_LAUNCH_ORIGIN_MS: only the deadline the tick hands its child bounds the wait
      const t0 = Date.now();
      let said;
      try { said = F.tick({ ...UNDER(F), DEVTEAM_SETUP_DEADLINE: String(Date.now() + 12000) }); } finally { g(['config', '--unset', 'core.sshCommand']); up(); }
      const took = Date.now() - t0;
      assert.match(said, /could not relaunch demo-03-c: [\s\S]*could not read main from origin \(it did not answer in time\)/);
      assert.ok(took < 25000, `refused inside the deadline the tick gave (${took} ms), not after the launch's own 30 s`);
      assert.deepEqual(F.relaunched().filter((n) => n === 'demo-03-c'), [], 'nothing started');
    });
    // the supervisor's start, as box-recover's child recover runs it, on a tmux server of its own
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-kit764-'));
    const server = { TMUX_TMPDIR: dir, SHELL: STUB_SHELL, DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off' };
    // the box's session is up before box-recover runs (it holds the operator); here, a window that idles
    const tmuxP = (args) => spawnSync('tmux', args, { env: { ...process.env, TMUX_TMPDIR: dir, SHELL: STUB_SHELL }, encoding: 'utf8' });
    const recover = () => {
      if (tmuxP(['has-session', '-t', '=kit764']).status !== 0) { tmuxP(['new-session', '-d', '-s', 'kit764', '-n', 'hold', 'sleep 3600']); tmuxP(['set-option', '-g', 'default-shell', STUB_SHELL]); }
      return F.run(['recover', '--force', '--session', 'kit764', '--window', 'sup'], server);
    };
    try {
      await t.test('recover, origin unreadable: says why and starts nothing; the next recover once origin answers starts it', async () => {
        down();
        let r;
        try { r = recover(); } finally { up(); }
        assert.notEqual(r.status, 0, 'refused');
        assert.match(r.stderr, /could not read main from origin/);
        sleep(1000);
        assert.deepEqual(F.claudeCalls(), [], 'no supervisor started');
        const t0 = Date.now();
        const again = recover();
        assert.ok(Date.now() - t0 < 30000, `the next recover ran at once (${Date.now() - t0} ms), not after a lock the refusal left`);
        assert.equal(again.status, 0, `${again.stderr}|${again.stdout}`);
        await until(() => F.claudeCalls().length === 1, 'the supervisor started');
      });
      await t.test('recover, origin unreadable, the supervisor already up: "already running", as before', () => {
        down();
        let r;
        try { r = recover(); } finally { up(); }
        assert.equal(r.status, 0, `${r.stderr}|${r.stdout}`);
        assert.match(r.stdout, /^already running/);
      });
      await t.test('recover, origin unreadable, the supervisor stopped on purpose: "left stopped", as before', () => {
        spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } });
        const upFile = path.join(F.root, 'docs/devteam/run/supervisor-up.json');
        write(upFile, JSON.stringify({ up: false, at: new Date().toISOString() }));
        down();
        let r;
        try { r = F.run(['recover', '--session', 'kit764', '--window', 'sup'], server); } finally { up(); }
        assert.equal(r.status, 0, `${r.stderr}|${r.stdout}`);
        assert.match(r.stdout, /^left stopped \(stopped before the restart/);
        assert.deepEqual(F.claudeCalls().length, 1, 'nothing more started');
      });
      await t.test('recover --was-up (box-recover\'s child), origin unreadable, a record that would leave it stopped: refused before the lock, none left behind', () => {
        const upFile = path.join(F.root, 'docs/devteam/run/supervisor-up.json');
        write(upFile, JSON.stringify({ up: false, at: new Date().toISOString() }));
        down();
        let r;
        try { r = F.run(['recover', '--was-up', '--session', 'kit764', '--window', 'sup'], server); } finally { up(); }
        assert.notEqual(r.status, 0, 'refused');
        assert.match(r.stderr, /could not read main from origin/);
        assert.ok(!fs.existsSync(path.join(F.root, 'docs/devteam/run/recover.lock')), 'no recover lock left behind');
        assert.deepEqual(F.claudeCalls().length, 1, 'nothing more started');
      });
      await t.test('recover, origin/main moved: the owner\'s command starts the supervisor', async () => {
        spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } });
        fs.rmSync(path.join(F.root, '.claude-calls'), { force: true });
        fs.rmSync(path.join(F.root, 'docs/devteam/run/supervisor-up.json'), { force: true });
        const sf = path.join(F.root, 'docs/devteam/project/settings.md');
        const text = cliRead(fs.readFileSync, fs, sf, 'utf8');
        fs.writeFileSync(sf, text.replace('"project":', '"agent_command": "claude --planted",\n  "project":'));
        g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'planted']);
        const planted = g(['rev-parse', 'HEAD']);
        g(['reset', '-q', '--hard', 'HEAD~1']);
        const good = g(['rev-parse', '--verify', 'origin/main^{commit}']);
        assert.match(good, /^[0-9a-f]{40}$/, 'origin/main is there to put back');
        g(['update-ref', 'refs/remotes/origin/main', planted]);
        let r;
        try { r = recover(); } finally { g(['update-ref', 'refs/remotes/origin/main', good]); }
        assert.equal(r.status, 0, `${r.stderr}|${r.stdout}`);
        await until(() => F.claudeCalls().length === 1, 'the supervisor started');
        assert.doesNotMatch(F.claudeCalls()[0], /--planted/);
        assert.match(F.claudeCalls()[0], /^supervisor\|--settings \S+\/run\/agent\/supervisor-claude\.json --dangerously-skip-permissions /, 'with its Stop hook');
      });
    } finally {
      spawnSync('tmux', ['kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir } });
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } finally { F.done(); }
});
