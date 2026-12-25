// recover: a supervisor brought back after a dead machine, and the command when it can't be.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, findings, fixture, OFF, rateLimit, SID, SKIP, sleepMs, SUP, tmuxShim } from './lib/recovery-fixture.mjs';
import { recover, upFile, upRecord, seenUp, privateServer, sessionTranscript } from './lib/kit-1211-recover.mjs';
import { cliRead } from './lib/cli-source.mjs';

test('a supervisor that can\'t be restarted: the finding and fleet status give the exact command', () => {
  const F = fixture('supcmd', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, rateLimit()]);
    F.tick(OFF);
    const f = findings(F).find((x) => x.kind === 'supervisor-at-limit');
    assert.ok(f);
    // the line writes the policy, then starts the agent with it; a read writes nothing (kit-1668)
    const hook = path.join(F.root, 'docs/devteam/run/agent/supervisor-claude.json');
    const policy = path.join(fs.realpathSync(F.root), 'docs/devteam/run/agent/supervisor-claude.json');
    assert.ok(f.suggestion.includes(`supervisor-policy && DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume ${SID}`), f.suggestion);
    assert.ok(!fs.existsSync(hook), 'the finding wrote no file');
    assert.doesNotMatch(f.suggestion, /dangerously-skip-permissions/, 'no running process to take it from: left out');
    assert.ok(f.suggestion.includes('DEVTEAM_ROLE=supervisor'), f.suggestion);
    // a dead machine, not at a limit: fleet status still says how to bring the supervisor back
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
    const shown = F.run(['fleet', 'status', '--no-fetch'], { DEVTEAM_ROLE: '' });
    assert.ok(shown.stdout.includes(`claude --settings '${policy}' --resume ${SID}`), shown.stdout + shown.stderr);
    assert.ok(json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout).recovery.endsWith(`claude --settings '${policy}' --resume ${SID}`));
    assert.ok(!fs.existsSync(hook), 'nor did fleet status');
    // once a start has written it, the line is the same, and the read leaves the file as it was
    write(hook, '{}\n');
    assert.ok(F.run(['fleet', 'status', '--no-fetch'], { DEVTEAM_ROLE: '' }).stdout.includes(`claude --settings '${policy}' --resume ${SID}`));
    assert.ok(json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout).recovery.endsWith(`supervisor-claude.json' --resume ${SID}`));
    assert.equal(cliRead(fs.readFileSync, fs, hook, 'utf8'), '{}\n', 'and leaves it as it was');
    assert.equal(F.run(['supervisor-session'], { DEVTEAM_ROLE: '' }).stdout, `${SID}\n`, 'stdout stays the bare id: the box\'s boot reads it');
  } finally { F.done(); }
});

// The Stop hook's file is written before recover claims the start: a write that fails leaves no claim
// behind, so the next recover doesn't answer "brought back moments ago" for a start that never was.
test('recover: a failed write of the Stop hook claims no start', () => {
  const F = fixture('rechook', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
    write(path.join(F.root, 'docs/devteam/run/agent'), 'a file where its folder goes\n');
    const r = F.run(['recover', '--force'], { DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off', DEVTEAM_MACHINE_EPOCH: 'boot2' });
    assert.notEqual(r.status, 0, 'the write failed');
    const up = path.join(F.root, 'docs/devteam/run/supervisor-up.json');
    assert.ok(!fs.existsSync(up) || !json(cliRead(fs.readFileSync, fs, up, 'utf8')).starting, `no start claimed: ${fs.existsSync(up) ? cliRead(fs.readFileSync, fs, up, 'utf8') : ''}`);
    assert.deepEqual(F.claudeCalls(), [], 'nothing started');
  } finally { F.done(); }
});

test('recover: a dead machine with no tmux server brings the supervisor back on its exact conversation, with the permissions it had, once', { skip: !hasTmux }, async () => {
  const F = fixture('recdead', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(F);
    await seenUp(F, { skip: true });
    assert.deepEqual([upRecord(F).kind, upRecord(F).up, upRecord(F).skip], ['tmux', true, true], 'what the tick saw of the running process');
    F.killSession();
    const dry = recover(F, ['--dry-run'], server.env);
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, new RegExp(`^would resume session ${SID}`));
    assert.notEqual(spawnSync('tmux', ['has-session'], { env: { ...process.env, TMUX_TMPDIR: server.dir } }).status, 0, 'a dry run starts no server');
    const did = recover(F, [], server.env);
    assert.equal(did.status, 0, did.stderr);
    assert.match(did.stdout, new RegExp(`^resumed session ${SID}`));
    const noted = ['supervisor-pane', 'supervisor-pane-role'].map((n) => cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/run', n), 'utf8'));
    assert.match(noted[0], /^%\d+$/);
    assert.equal(noted[1], noted[0], 'recorded for the supervisor, marked as made for it');
    await until(() => F.claudeCalls().length === 1, 'the stand-in claude ran');
    // with its Stop hook (supervisor.md §6, Every ask is an Inbox question): the policy recover wrote
    assert.match(F.claudeCalls()[0], /^supervisor\|--settings \S+\/run\/agent\/supervisor-claude\.json /, F.claudeCalls()[0]);
    assert.match(cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/run/agent/supervisor-claude.json'), 'utf8'), /devteam\.mjs' stop-ok --supervisor"/, 'its hook says whose window it is');
    assert.match(cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/run/agent/supervisor-claude.json'), 'utf8'), /"matcher": "Bash"[\s\S]*devteam\.mjs' bash-ok 42; .*; exit 2",\s+"timeout": 30,\s+"onFailure": "block"/, 'and the inline-rm guard, which a subagent of its runs under too');
    assert.ok(F.claudeCalls()[0].replace(/--settings \S+ /, '').startsWith(`supervisor|--resume ${SID} --dangerously-skip-permissions This machine restarted`), F.claudeCalls()[0]);
    assert.match(F.claudeCalls()[0], /Nothing about this restart came from the owner/, 'it carries no owner authority');
    assert.match(F.claudeCalls()[0], /keep the loop, as before the restart: run the tick \(§3\) now, and tick again each time devteam\.mjs wait returns; then start wait again, until the owner stops you\. A summary to the owner doesn't end it\.$/, 'and it ends by keeping the loop, never at a summary');
    const again = recover(F, [], server.env);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stdout, /already running/);
    sleepMs(300);
    assert.equal(F.claudeCalls().length, 1, 'safe to run twice: no second one');
    assert.equal(upRecord(F).machine, 'boot2', 'the record is this boot\'s now');
    const logged = json(F.run(['log', '--tail', '5', '--json'], { DEVTEAM_ROLE: '' }).stdout);
    assert.ok(!logged.some((o) => /recover/i.test(JSON.stringify(o))), 'it logs nothing as anyone');
  } finally { server.done(); F.done(); }
});

test("the tick after an upgrade: a bare pane record whose agent runs as the supervisor is marked and kept up; one whose agent doesn't is no pane", { skip: !hasTmux }, async () => {
  const F = fixture('recupgrade', { resume: CLAUDE_RESUME });
  const run = path.join(F.root, 'docs/devteam/run');
  try {
    sessionTranscript(F);
    await seenUp(F);
    assert.equal(upRecord(F).up, true);
    // an older kit's record: the bare file only, and the supervisor hasn't run a command since the upgrade
    const bare = cliRead(fs.readFileSync, fs, path.join(run, 'supervisor-pane'), 'utf8').trim();
    write(path.join(run, 'supervisor-pane'), `${bare}\n`);
    fs.rmSync(path.join(run, 'supervisor-pane-role'));
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(cliRead(fs.readFileSync, fs, path.join(run, 'supervisor-pane-role'), 'utf8'), bare, "marked by the tick: the pane's agent is the supervisor's");
    assert.equal(cliRead(fs.readFileSync, fs, path.join(run, 'supervisor-pane'), 'utf8'), `${bare}\n`, 'the bare record as the older kit wrote it: only the mark is written');
    assert.equal(upRecord(F).up, true, 'still up, so a restart in this window brings it back');
    // an agent running as the supervisor but started in another directory, recorded bare: not this repo's
    F.agent('elsewhere', ['ELSEWHERE'], path.join(F.base, 'elsewhere'), { prefix: 'DEVTEAM_ROLE=supervisor ', shell: true });
    write(path.join(run, 'supervisor-pane'), `=${F.session}:elsewhere`);
    fs.rmSync(path.join(run, 'supervisor-pane-role'));
    await until(() => /ELSEWHERE/.test(spawnSync('tmux', ['capture-pane', '-p', '-t', `=${F.session}:elsewhere`], { encoding: 'utf8' }).stdout), 'the agent in another directory');
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(fs.existsSync(path.join(run, 'supervisor-pane-role')), false, 'not marked: its pane started outside the repo');
    // an agent not running as the supervisor (the owner's own, say), recorded bare by an older kit
    F.agent('own-pane', ['OWN'], F.root, { prefix: '', shell: true });
    write(path.join(run, 'supervisor-pane'), `=${F.session}:own-pane`);
    await until(() => /OWN/.test(spawnSync('tmux', ['capture-pane', '-p', '-t', `=${F.session}:own-pane`], { encoding: 'utf8' }).stdout), 'the agent at the root');
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(fs.existsSync(path.join(run, 'supervisor-pane-role')), false, 'not marked');
  } finally { F.done(); }
});

test('recover: the start is claimed before a window opens, and taken back if nothing started', { skip: !hasTmux }, async () => {
  const F = fixture('recclaim', { resume: CLAUDE_RESUME });
  const server = privateServer();
  try {
    sessionTranscript(F);
    await seenUp(F);
    F.killSession();
    const before = upRecord(F);
    const seen = path.join(F.base, 'seen-at-open.json');
    const refuses = tmuxShim(F, `if [ "$1" = new-session ]; then cp ${JSON.stringify(upFile(F))} ${JSON.stringify(seen)}; exit 1; fi`);
    const failed = recover(F, [], { ...server.env, ...refuses });
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stdout, /^NOT started \(tmux would not open its window\)/);
    assert.ok(json(cliRead(fs.readFileSync, fs, seen, 'utf8')).starting, 'claimed before the window was asked for');
    assert.deepEqual(upRecord(F), before, 'taken back: exactly the record it found');
    assert.match(recover(F, [], server.env).stdout, /^resumed session/, 'the next try doesn\'t wait it out');
  } finally { server.done(); F.done(); }
});

test('recover: a tick during a start does not read it as stopped, and one after the window does', { skip: !hasTmux }, async () => {
  const F = fixture('recticking', { resume: CLAUDE_RESUME });
  try {
    sessionTranscript(F);
    await seenUp(F);
    F.killSession();
    F.ensureSession();
    const server = spawnSync('tmux', ['list-sessions', '-F', '#{pid}'], { encoding: 'utf8' }).stdout.trim().split('\n')[0];
    const rec = { ...upRecord(F), server, machine: 'boot1', up: true };
    write(upFile(F), JSON.stringify({ ...rec, starting: Date.now() }));
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(upRecord(F).up, true, 'the agent has not exec\'d yet');
    write(upFile(F), JSON.stringify({ ...rec, starting: Date.now() - 3600000 }));
    F.tick({ ...OFF, DEVTEAM_MACHINE_EPOCH: 'boot1' });
    assert.equal(upRecord(F).up, false, 'long past the start: it stopped');
  } finally { F.done(); }
});

test('the supervisor\'s own command in a tmux pane counts only under an agent, never from a shell', { skip: !hasTmux }, async () => {
  const F = fixture('recself');
  try {
    F.ensureSession();
    const dt = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    // In a script, not typed: the stub shell's PATH has no tmux, the kit has to ask tmux about its own
    // pane, and a real PATH typed at a shell runs past what a terminal takes in one line.
    const script = (name, body) => { const f = path.join(F.base, name); write(f, `#!/bin/sh\nexport PATH=${JSON.stringify(process.env.PATH)} DEVTEAM_ROLE=supervisor DEVTEAM_SUPERVISOR_UP= DEVTEAM_MACHINE_EPOCH=boot1\n${body}\n`); fs.chmodSync(f, 0o755); return f; };
    const checked = path.join(F.root, 'docs/devteam/run/supervisor-up.checked');
    const typed = (win, line) => { execFileSync('tmux', ['new-window', '-d', '-t', `=${F.session}:`, '-n', win, '-c', F.root]); execFileSync('tmux', ['send-keys', '-t', `=${F.session}:${win}`, '-l', line]); execFileSync('tmux', ['send-keys', '-t', `=${F.session}:${win}`, 'Enter']); };
    const done = path.join(F.base, 'shell-done');
    typed('from-shell', script('at-shell', `${process.execPath} ${dt} knowledge add --kind fact --statement s >/dev/null 2>&1; touch ${done}`));
    await until(() => fs.existsSync(done), 'the command ran at the shell');
    assert.ok(fs.existsSync(checked), 'it did look');
    assert.ok(!fs.existsSync(upFile(F)), 'and a shell is no supervisor: nothing recorded');
    fs.rmSync(checked);
    const agentDir = fs.mkdtempSync(path.join(F.base, 'agent-'));
    write(path.join(agentDir, 'claude'), `require('child_process').spawnSync(process.execPath, [${JSON.stringify(dt)}, 'knowledge', 'add', '--kind', 'fact', '--statement', 't'], { stdio: 'ignore' }); setInterval(() => {}, 1000);\n`);
    typed('from-agent', script('agent', `exec ${process.execPath} ${path.join(agentDir, 'claude')} ${SKIP.trim()}`));
    await until(() => fs.existsSync(upFile(F)), 'its own command noted it');
    assert.deepEqual([upRecord(F).up, upRecord(F).kind, upRecord(F).skip], [true, 'tmux', true]);
  } finally { F.done(); }
});

test('on Linux a boot is named by the kernel\'s boot id and init\'s start, so neither a reboot nor a redeploy is missed', { skip: !hasTmux || process.platform !== 'linux' }, async () => {
  const F = fixture('recboot', { resume: CLAUDE_RESUME });
  try {
    await seenUp(F, { skip: false });
    assert.match(upRecord(F).machine ?? '', /^boot1$/, 'the stand-in wins');
    F.tick(OFF);
    assert.match(upRecord(F).machine, /^[0-9a-f-]{36}:\d+$/);
  } finally { F.done(); }
});

test('recover: a pane list that fails is no sign the supervisor is down: nothing starts beside it', { skip: !hasTmux }, async () => {
  const F = fixture('recunknown', { resume: CLAUDE_RESUME });
  try {
    sessionTranscript(F);
    await seenUp(F);
    assert.match(recover(F, ['--dry-run']).stdout, /already running/, 'read, it is running');
    const failing = tmuxShim(F, 'if [ "$1" = list-panes ]; then echo "server busy" >&2; exit 1; fi');
    for (const args of [['--dry-run'], []]) {
      const r = recover(F, args, failing);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /tmux did not answer, so whether it is running is unknown; not starting a second one/, args.join(' '));
    }
    sleepMs(300);
    assert.equal(F.claudeCalls().length, 0, 'no second supervisor');
  } finally { F.done(); }
});
