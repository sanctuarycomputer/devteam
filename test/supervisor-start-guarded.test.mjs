// Every way the kit starts a supervisor, or tells someone to, starts it with the kit's guards (bash-ok
// on Bash, stop-ok --supervisor on Stop) or refuses to start it. The paths the n-5 inquiry found with
// none: the setup session that became the supervisor (operator.md's Adding a repo, the box's notes,
// README step 9), the hand start after a move (README, supervisor.md, the move checklist), the by-hand
// line with no policy file yet (fleet status, the at-limit finding, with and without an id), and a repo
// whose own kit predates the guards (recover --machine; the kits older than recover are in
// machine.box.test.mjs, which needs their tags). Harmless commands only: stand-in claude, no real rm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { json } from './lib/kit.mjs';
import { CLAUDE_RESUME, findings, fixture, OFF, rateLimit, SID, SUP } from './lib/recovery-fixture.mjs';

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
const section = (text, from, to) => { const a = text.indexOf(from); assert.ok(a >= 0, `has ${from}`); const b = to ? text.indexOf(to, a + from.length) : -1; return text.slice(a, b < 0 ? undefined : b); };
const RECOVER_HERE = 'node docs/devteam/scripts/devteam.mjs recover --force --here';
// a supervisor started by typing the agent CLI: what has no guards
const HAND_START = [/DEVTEAM_ROLE=supervisor \S*claude\b/, /(?<!never )becomes the supervisor/, /(?<!never )becomes its supervisor/, /^claude\s+#/m, /resume the fleet"\s*$/m];
const noHandStart = (text, where) => { for (const re of HAND_START) assert.doesNotMatch(text, re, `${where}: no supervisor started by hand (${re})`); };

// The policy a guarded start passes: both guards, the Bash one failing closed.
const assertGuards = (file) => {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bash = p.hooks?.PreToolUse?.find((h) => h.matcher === 'Bash')?.hooks?.[0];
  assert.match(bash?.command ?? '', /devteam\.mjs' bash-ok$/, `bash-ok in ${file}`);
  assert.deepEqual([bash.onFailure, bash.timeout], ['block', 30], 'failing closed');
  assert.match(p.hooks?.Stop?.[0]?.hooks?.[0]?.command ?? '', /devteam\.mjs' stop-ok --supervisor$/, `stop-ok in ${file}`);
};

test('C3: README step 9 starts the supervisor only with the kit\'s guarded start; the setup session never becomes it', () => {
  const step9 = section(read('README.md'), '9. Start the supervisor', '\n10. ');
  assert.ok(step9.includes(RECOVER_HERE), step9);
  assert.match(step9, /If an agent session did this setup, it does not become the supervisor/);
  assert.match(step9, /recover --force` itself and then stops/, 'a box: the setup session starts it guarded, then stops');
  noHandStart(step9, 'README step 9');
});

test('C4: after a move, the README and supervisor.md start it with recover, never the agent CLI opened by hand', () => {
  const move = section(read('README.md'), '**On the new machine**', '\n## ');
  assert.ok(move.includes(RECOVER_HERE), move);
  noHandStart(move, 'README, On the new machine');
  const sup = read('docs/devteam/process/supervisor.md');
  assert.match(section(sup, '**On the new machine**', '\n2. '), /`recover --force --here`, the kit's guarded start/);
  // a supervisor that finds itself started by hand stops and has the owner start it guarded
  assert.match(section(sup, '2. If you were started without the kit\'s prompt', '\n3. '), /started without the kit's guards too.*don't supervise from that session.*recover --force --here/s);
  noHandStart(sup, 'supervisor.md');
});

test('C1: operator.md\'s Adding a repo: the setup session starts the supervisor with recover and its window is closed', () => {
  const add = section(read('docs/devteam/process/operator.md'), '## Adding a repo', '\n## ');
  assert.match(add, /never becomes the supervisor itself/);
  assert.match(add, /then start its supervisor as step 9 says for a box/, 'what the setup session is told');
  assert.match(add, /close that setup window: it has none of the kit's guards/);
  assert.match(add, /box-recover --force --only <repo>/);
  noHandStart(add, 'operator.md Adding a repo');
});

test('C2: the box\'s notes: Add a repo never leaves the setup session supervising', () => {
  const line = read('cloud/Dockerfile').split('\n').find((l) => l.startsWith('Add a repo:'));
  assert.ok(line);
  assert.match(line, /then start its supervisor as step 9 says for a box"; that setup session never supervises \(it has no kit guards\): box-recover --force --only <repo>/);
  noHandStart(line, 'the box notes');
});

test('B3: the move checklist starts the new machine\'s supervisor with recover', () => {
  const F = fixture('guard-move', { resume: CLAUDE_RESUME });
  try {
    const st = F.run(['fleet', 'status', '--json', '--no-fetch'], { DEVTEAM_ROLE: '' });
    assert.equal(st.status, 0, st.stderr);
    const start = json(st.stdout).checklist.find((c) => /^start the supervisor/.test(c));
    assert.ok(start?.includes(RECOVER_HERE), start);
    assert.match(start, /never by opening claude there yourself, which starts it with no bash-ok and no stop-ok/);
    noHandStart(start, 'the move checklist');
  } finally { F.done(); }
});

test('B1, B2: the by-hand line always carries the guards, writing the policy first while no start has; a read still writes nothing', () => {
  const F = fixture('guard-line', { resume: CLAUDE_RESUME });
  const policy = path.join(fs.realpathSync(F.root), 'docs/devteam/run/agent/supervisor-claude.json');
  const kit = path.join(fs.realpathSync(F.root), 'docs/devteam/scripts/devteam.mjs');
  try {
    // B1: fleet status's recovery line
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
    const line = json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout).recovery;
    assert.equal(line, `node '${kit}' supervisor-policy && DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume ${SID}`);
    assert.ok(!fs.existsSync(policy), 'the read wrote nothing');
    // the line's first half, as the owner would run it: the policy, with both guards; && starts nothing if it fails
    const made = spawnSync('sh', ['-c', line.split(' && ')[0]], { cwd: F.root, env: F.env({ DEVTEAM_ROLE: '' }), encoding: 'utf8' });
    assert.equal(made.status, 0, made.stderr);
    assert.equal(made.stdout.trim(), policy, 'it prints the file it wrote');
    assertGuards(policy);
    assert.equal(json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout).recovery, `DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume ${SID}`, 'once written, the line names it alone');
    assert.match(F.run(['supervisor-policy'], { DEVTEAM_ROLE: 'worker' }).stderr, /not from here: this session is a worker/);
    fs.rmSync(policy);
    // B2: at a limit with no id it could resume (one that isn't an id's characters): the same guarded line, choosing the conversation
    F.writeTranscript('not.an-id', [{ type: 'user', message: { content: SUP } }, rateLimit()]);
    F.tick(OFF);
    const f = findings(F).find((x) => x.kind === 'supervisor-at-limit');
    assert.ok(f, JSON.stringify(findings(F).map((x) => x.kind)));
    assert.ok(f.suggestion.includes(`/exit, then node '${kit}' supervisor-policy && DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume, choosing its conversation`), f.suggestion);
    assert.ok(!fs.existsSync(policy), 'the finding wrote nothing');
  } finally { F.done(); }
});

// A8: a repo whose own kit has recover but predates the guards: recover --machine asks it for a dry run
// first and starts nothing where it would have started one. Its kit here: this one with the guards cut out.
test('A8: recover --machine refuses to start a supervisor from a repo kit with no guards, and says why', () => {
  const F = fixture('guard-old', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
    const name = path.basename(F.root);
    // this checkout's kit runs recover --machine; the repo's own kit answers for the repo
    const run = (args = []) => spawnSync(process.execPath, [path.join(REPO, 'docs/devteam/scripts/devteam.mjs'), 'recover', '--machine', '--force', '--only', name, ...args], { cwd: F.root, encoding: 'utf8', env: F.env({ DEVTEAM_ROLE: '', DEVTEAM_CSWAP: 'off', DEVTEAM_MACHINE_EPOCH: 'boot2' }) });
    // recorded on this machine, as a dashboard's tick does
    F.tick(OFF);
    assert.match(run(['--dry-run']).stdout, new RegExp(`^${name}: would resume session ${SID}`, 'm'), 'a kit with its guards would start it');
    const kit = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    fs.writeFileSync(kit, fs.readFileSync(kit, 'utf8').replaceAll("process.argv[2] === 'bash-ok'", "process.argv[2] === 'no-guard-here'").replaceAll("'supervisor-claude.json'", "'no-policy.json'"));
    const dry = run(['--dry-run']);
    assert.match(dry.stdout, new RegExp(`^${name}: NOT started \\(its kit would start a supervisor without the kit's guards, bash-ok and stop-ok: update that repo's kit, then recover --machine --force --only ${name}\\)`, 'm'), dry.stdout + dry.stderr);
    const real = run();
    assert.match(real.stdout, /NOT started \(its kit would start a supervisor without the kit's guards/, real.stdout + real.stderr);
    assert.equal(real.status, 1);
    assert.deepEqual(F.claudeCalls(), [], 'nothing started');
  } finally { F.done(); }
});
