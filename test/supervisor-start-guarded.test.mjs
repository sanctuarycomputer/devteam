// Every way a supervisor starts gives it the kit's guards (its Bash guard and its Stop hook, through
// --settings <run/agent/supervisor-claude.json>), or refuses with the command that does (kit-1668).
// One test per start path that wasn't guarded: the text an owner or an operator follows, and the
// lines and refusals the kit prints. recover itself and the restarts after a limit or an idle stop
// were guarded already, and recovery.recover's tests pin them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bareProject, hasTmux, json, kit, until } from './lib/kit.mjs';
import { CLAUDE_RESUME, findings, fixture, OFF, rateLimit, SID, SUP } from './lib/recovery-fixture.mjs';

const REPO = path.resolve(kit, '..', '..');
const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
// The text from the first line matching `from` up to the first later line matching `to` (or the end).
function section(text, from, to) {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => from.test(l));
  assert.ok(i >= 0, `no line matching ${from}`);
  const j = lines.findIndex((l, k) => k > i && to.test(l));
  return lines.slice(i, j < 0 ? undefined : j).join('\n');
}
const GUARDED = 'docs/devteam/scripts/devteam.mjs recover --force --here --fresh';
// an agent started by hand at the repo's root, with a prompt or without: no --settings, so no guards
const BARE_START = /(^|[\s`'"(;])claude(\s+"|\s*`|\s*#|\s*$)|DEVTEAM_ROLE=supervisor (claude|\$\{?agent)/m;

test('README step 9: the supervisor starts only by recover, and a setup session hands over instead of becoming it', () => {
  const step = section(read('README.md'), /^9\. Start the supervisor/, /^(\d+\.|#)/);
  assert.ok(step.includes(GUARDED), 'step 9 starts it with recover --force --here --fresh');
  assert.match(step, /dangerously-skip-permissions[\s\S]*without it to keep the prompts/, 'it says the start runs without permission prompts, and how to keep them');
  assert.doesNotMatch(step, /becomes the supervisor/, 'a setup session does not become the supervisor');
  assert.doesNotMatch(step, BARE_START, 'no agent started by hand');
});

test('README, after a move: the new machine starts the supervisor by recover', () => {
  const move = section(read('README.md'), /^\*\*On the new machine\*\*/, /^That is step 9's start/);
  assert.ok(move.includes(GUARDED), 'the new machine starts it with recover --force --here --fresh');
  assert.doesNotMatch(move, /resume the fleet/, 'not an agent told to resume the fleet');
  assert.doesNotMatch(move, BARE_START, 'no agent started by hand');
});

test('supervisor.md §1: the session that adopted devteam, and one the kit didn\'t start, have the owner start the guarded one, and supervise nothing', () => {
  const md = read('docs/devteam/process/supervisor.md');
  const first = section(md, /^1\. You are the owner's foreground agent session/, /^2\. /);
  assert.doesNotMatch(first, /you are already the supervisor/, 'the adopting session is not the supervisor');
  assert.match(first, /Before anything else, run `node docs\/devteam\/scripts\/devteam\.mjs supervisor-policy --check`[^.]*\. If it says `NOT guarded`[^]*you don't supervise[^]*do nothing else/, 'the check decides, and NOT guarded supervises nothing');
  // final-3 F2: the owner is told the start the check printed, the resume as well as the fresh start (ruling m-20261218-040154449)
  assert.match(first, /tell the owner what it printed, as it printed it \(exit this session and run the start it names: [^)]*`node docs\/devteam\/scripts\/devteam\.mjs recover --force --here --fresh` starts the supervisor fresh[^)]*`recover --force --here`[^)]*resumes this conversation with the guards[^)]*`box-recover --force --fresh --only <repo>`[^)]*`box-recover --force --only <repo>`\)/, 'both starts the check can print, the resume too');
  const item = section(md, /^2\. If /, /^3\. /);
  assert.match(item, /^2\. If the check passed but you were started without the kit's prompt/, 'only a guarded session takes the prompt and carries on');
});

test('supervisor.md §12: on the new machine the owner starts the supervisor by recover', () => {
  const step = section(read('docs/devteam/process/supervisor.md'), /^\*\*On the new machine\*\* \(the owner, then you\)/, /^2\. /);
  assert.ok(step.includes(GUARDED), 'step 1 names recover --force --here --fresh');
});

test('operator.md, Adding a repo: the setup session hands over to box-recover, and never supervises', () => {
  const add = section(read('docs/devteam/process/operator.md'), /^## Adding a repo/, /^## /);
  assert.doesNotMatch(add, /becomes the supervisor/, 'the setup session does not become the supervisor');
  const after = add.slice(add.indexOf('set up a fleet in this repo'));
  assert.match(after, /\/exit[\s\S]*box-recover --force --fresh --only <repo>/, 'once it is done: /exit, then box-recover starts the guarded supervisor, fresh');
});

test('the box notes: adding a repo ends with box-recover starting its supervisor', () => {
  const line = read('cloud/Dockerfile').split('\n').find((l) => l.startsWith('Add a repo:'));
  assert.ok(line, 'the notes have an Add a repo line');
  assert.match(line, /set up a fleet in this repo"[\s\S]*\/exit[\s\S]*box-recover --force --fresh --only <repo>/, 'the setup session hands over to box-recover');
});

// The first half of a by-hand line, run as the owner's terminal would: it writes the policy.
function firstHalf(F, line) {
  const i = line.indexOf(' && ');
  assert.ok(i > 0, `the line writes the policy before it starts the agent: ${line}`);
  const r = spawnSync('sh', ['-c', line.slice(0, i)], { cwd: F.root, encoding: 'utf8', env: F.env({ DEVTEAM_ROLE: '' }) });
  assert.equal(r.status, 0, r.stderr);
}
function assertGuardedPolicy(file) {
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bash = p.hooks?.PreToolUse?.find((h) => h.matcher === 'Bash')?.hooks?.[0];
  assert.match(bash?.command ?? '', /devteam\.mjs' bash-ok 42;/, 'the Bash guard');
  assert.equal(bash.onFailure, 'block');
  assert.equal(bash.timeout, 30);
  assert.match(p.hooks?.Stop?.[0]?.hooks?.[0]?.command ?? '', /devteam\.mjs' stop-ok --supervisor$/, 'the Stop hook');
}

test('fleet status: the by-hand line always names the policy, and writes it first', () => {
  const F = fixture('byhand', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: new Date().toISOString(), message: { content: [{ type: 'text', text: 'working' }] } }]);
    const policy = path.join(fs.realpathSync(F.root), 'docs/devteam/run/agent/supervisor-claude.json');
    const line = json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout).recovery;
    assert.ok(!fs.existsSync(policy), 'a read writes nothing');
    assert.ok(line.endsWith(`DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume ${SID}`), `the line starts it with the policy: ${line}`);
    firstHalf(F, line);
    assertGuardedPolicy(policy);
  } finally { F.done(); }
});

test('the at-limit finding with no conversation id: a guarded line, never a bare claude --resume', () => {
  const F = fixture('noid', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript('not.an-id', [{ type: 'user', message: { content: SUP } }, rateLimit()]);
    F.tick(OFF);
    const f = findings(F).find((x) => x.kind === 'supervisor-at-limit');
    assert.ok(f, 'the finding');
    assert.doesNotMatch(f.suggestion, /claude --resume, choosing/, 'not a bare claude --resume');
    const line = f.suggestion.match(/\/exit, then (.*)\): /)?.[1] ?? '';
    const policy = path.join(fs.realpathSync(F.root), 'docs/devteam/run/agent/supervisor-claude.json');
    assert.ok(line.endsWith(`DEVTEAM_ROLE=supervisor claude --settings '${policy}' --resume`), `Claude Code's picker, with the policy: ${f.suggestion}`);
    firstHalf(F, line);
    assertGuardedPolicy(policy);
  } finally { F.done(); }
});

test('the move checklist starts the supervisor by recover', () => {
  const F = fixture('checklist');
  try {
    const st = json(F.run(['fleet', 'status', '--no-fetch', '--json'], { DEVTEAM_ROLE: '' }).stdout);
    const start = st.checklist.find((c) => /^start the supervisor/.test(c));
    assert.ok(start, `a step starts the supervisor: ${st.checklist.join(' | ')}`);
    assert.ok(start.includes('node docs/devteam/scripts/devteam.mjs recover --force --here --fresh'), start);
    assert.doesNotMatch(start, /open \S+ there|resume the fleet|DEVTEAM_ROLE=supervisor \S+ "/, 'no agent opened by hand');
  } finally { F.done(); }
});

// recover --machine (box-recover) asks a repo's own kit to start its supervisor: one whose kit
// predates the guards would start it without them, so it starts nothing and says what to do.
test('recover --machine: a repo whose kit has no guards is not started, and says what does', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'devteam-starts-guarded-')));
  const home = path.join(base, 'home');
  const code = path.join(base, 'code');
  fs.mkdirSync(home);
  fs.mkdirSync(code);
  try {
    // the kit's own scripts, wherever its layout puts the text: devteam.mjs (one file), or its modules
    const scripts = (r) => { const d = path.join(r, 'docs/devteam/scripts'); return fs.readdirSync(d, { recursive: true }).filter((n) => n.endsWith('.mjs')).map((n) => path.join(d, n)); };
    const cut = (r, from, to, { must = true } = {}) => { let hits = 0; for (const f of scripts(r)) { const t = fs.readFileSync(f, 'utf8'); if (!t.includes(from)) continue; hits++; fs.writeFileSync(f, t.split(from).join(to)); } if (must) assert.ok(hits > 0, from); };
    // an edit in the one script that writes the supervisor's policy (lib/responder.mjs, or devteam.mjs in
    // one file), as an older kit differed: every other script, kitStartsGuarded's own included, is left
    // as it is, so a string it holds whole would show (final-5 F1)
    const cutPolicy = (r, from, to) => { const w = scripts(r).filter((f) => fs.readFileSync(f, 'utf8').includes('DEVTEAM_SUPERVISOR_POLICY: policy')); assert.equal(w.length, 1, `one script writes the policy: ${w}`); const t = fs.readFileSync(w[0], 'utf8'); assert.ok(t.includes(from), from); fs.writeFileSync(w[0], t.split(from).join(to)); };
    // a kit's help from before supervisor-policy (it is this test's kit, which lists it once built)
    const older = (r) => cut(r, '\n  supervisor-policy ', '\n  supervisor-polcy ', { must: false });
    // a kit with recover from before the policy held the Bash guard (v0.99 to v0.101)
    const noBash = bareProject(code, 'no-bash');
    older(noBash);
    cutPolicy(noBash, 'hooks: { PreToolUse: bashOkHook(), Stop:', 'hooks: { Stop:');
    // a module kit (v0.127.0 on), its policy in lib/responder.mjs without the Bash hook: nothing else in
    // it holds the hook, kitStartsGuarded's own module included (final-5 F1)
    const BASH_HOOK = 'hooks: { PreToolUse: bashOkHook(), Stop:';
    assert.ok(fs.readFileSync(path.join(noBash, 'docs/devteam/scripts/lib/responder.mjs'), 'utf8').includes('hooks: { Stop:'), 'no-bash is a module kit whose policy has no Bash hook');
    assert.deepEqual(scripts(noBash).filter((s) => fs.readFileSync(s, 'utf8').includes(BASH_HOOK)), [], 'no script of no-bash holds the Bash hook');
    // a module kit whose policy has the Bash hook but no Stop hook: no script holds the Stop hook's command
    const noStop = bareProject(code, 'no-stop');
    older(noStop);
    cutPolicy(noStop, 'stop-ok --supervisor', 'stop-ok --supervisr');
    assert.deepEqual(scripts(noStop).filter((s) => fs.readFileSync(s, 'utf8').includes('stop-ok --supervisor')), [], 'no script of no-stop holds the Stop hook');
    // the same kit with a link in lib/ to a file that holds both strings: a link is never read (final-5 F4)
    const linked = bareProject(code, 'linked');
    older(linked);
    cutPolicy(linked, BASH_HOOK, 'hooks: { Stop:');
    const decoy = path.join(base, 'decoy.mjs');
    fs.writeFileSync(decoy, `// ${BASH_HOOK} stop-ok --supervisor\n`);
    fs.symlinkSync(decoy, path.join(linked, 'docs/devteam/scripts/lib/zz-decoy.mjs'));
    // a kit from before recover (and so before either guard)
    const old = bareProject(code, 'old');
    older(old);
    cut(old, 'hooks: { PreToolUse: bashOkHook(), Stop:', 'hooks: { Stop:');
    cut(old, '\n  recover [', '\n  recovr [');
    bareProject(code, 'guarded');
    // v0.102.0 up to this change: guarded, said by its code alone
    older(bareProject(code, 'by-code'));
    // from this change on: said by its help, however its code is laid out
    cut(bareProject(code, 'by-help'), 'hooks: { PreToolUse: bashOkHook(), Stop:', 'hooks: { PreToolUse: bashOkHook(), Stop :');
    const env = { ...process.env, HOME: home, DEVTEAM_ROLE: 'operator', DEVTEAM_MACHINE_EPOCH: 'boot2' };
    assert.match(env.TMUX_TMPDIR ?? '', /dt-tmux-/, 'the test\'s own tmux, never the machine\'s');
    for (const k of Object.keys(env)) if (/^(DEVTEAM_(HOME|RUN|PROJECT|TICKET|FEATURE)|TMUX_PANE|CLAUDE_CONFIG_DIR)$/.test(k)) delete env[k];
    const machine = (args) => spawnSync(process.execPath, [path.join(kit, 'scripts/devteam.mjs'), 'recover', '--machine', '--in', code, ...args], { cwd: base, encoding: 'utf8', env });
    for (const name of ['no-bash', 'old', 'linked', 'no-stop']) {
      for (const args of [['--dry-run', '--force'], ['--force']]) {
        const r = machine([...args, '--only', name]);
        assert.equal(r.status, 1, `${name} ${args.join(' ')}: ${r.stdout}${r.stderr}`);
        assert.equal(r.stdout, `${name}: NOT started (its kit would start a supervisor without the kit's guards, its Bash guard and its Stop hook, as every kit before v0.102.0 does: update that repo's kit to the latest release (README, Upgrading a project), then recover --machine --force --only ${name}, box-recover --force --only ${name} on a box)\n`, `${name} ${args.join(' ')}`);
      }
    }
    // the box's boot list: one not up before the restart is left stopped, and says why it can't be forced yet
    const list = path.join(base, 'was-up');
    fs.writeFileSync(list, '');
    const boot = machine(['--was-up', list, '--only', 'no-bash']);
    assert.equal(boot.stdout, 'no-bash: left stopped (not running before the restart; its kit has no guards: update it before --force)\n', boot.stdout + boot.stderr);
    assert.equal(boot.status, 0, boot.stderr);
    assert.ok(!fs.existsSync(path.join(noBash, 'docs/devteam/run/supervisor-prompt.txt')) && !fs.existsSync(path.join(old, 'docs/devteam/run/supervisor-prompt.txt')), 'nothing was started');
    // a guarded kit is asked, as before, and --fresh reaches its own recover: a supervisor conversation is there
    const conv = path.join(home, '.claude', 'projects', fs.realpathSync(path.join(code, 'guarded')).replace(/[^a-zA-Z0-9]/g, '-'), `${SID}.jsonl`);
    fs.mkdirSync(path.dirname(conv), { recursive: true });
    fs.writeFileSync(conv, `${JSON.stringify({ type: 'user', message: { content: SUP } })}\n`);
    fs.appendFileSync(path.join(code, 'guarded', 'docs/devteam/project/settings.md'), '');
    assert.match(machine(['--dry-run', '--force', '--only', 'guarded']).stdout, new RegExp(`^guarded: would resume session ${SID}`), 'without --fresh, its conversation');
    assert.match(machine(['--dry-run', '--force', '--fresh', '--only', 'guarded']).stdout, /^guarded: would start fresh/, '--fresh passed through');
    for (const name of ['guarded', 'by-code', 'by-help']) {
      const r = machine(['--dry-run', '--force', '--only', name]);
      assert.match(r.stdout, new RegExp(`^${name}: would `), `${name}: ${r.stdout}${r.stderr}`);
    }
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// supervisor-policy --check: what the agent running it was started with, from its own arguments.
// A stand-in agent (a script named claude.mjs, or codex.mjs) runs the check as its child.
test('supervisor-policy --check: guarded only under an agent started with the supervisor policy', () => {
  const F = fixture('che ck', { resume: CLAUDE_RESUME });
  try {
    const dt = path.join(F.root, 'docs/devteam/scripts/devteam.mjs');
    const policy = JSON.parse(JSON.stringify(F.run(['supervisor-policy'], { DEVTEAM_ROLE: '' }).stdout.trim()));
    assert.ok(policy && fs.existsSync(policy), `supervisor-policy writes the policy and prints its path: "${policy}"`);
    const bin = path.join(F.base, 'agents');
    fs.mkdirSync(bin, { recursive: true });
    const agent = (name) => {
      const f = path.join(bin, name);
      fs.writeFileSync(f, `const r = require('child_process').spawnSync(process.execPath, [${JSON.stringify(dt)}, 'supervisor-policy', '--check'], { cwd: ${JSON.stringify(F.root)}, encoding: 'utf8' }); process.stdout.write(JSON.stringify({ status: r.status, out: r.stdout + r.stderr }));`);
      return f;
    };
    const run = (file, args) => JSON.parse(spawnSync(process.execPath, [file, ...args], { cwd: F.root, encoding: 'utf8', env: F.env({ DEVTEAM_ROLE: 'supervisor' }) }).stdout);
    const claude = agent('claude.cjs');
    const ok = run(claude, ['--settings', policy, '--resume', SID]);
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /^guarded: started with /);
    const fix = /NOT guarded: [^\n]*so it doesn't supervise: exit this session and run, in a terminal at '[^']+': node docs\/devteam\/scripts\/devteam\.mjs recover --force --here --fresh \(it starts the supervisor fresh, with its prompt\)\n$/;
    assert.equal(JSON.parse(fs.readFileSync(policy, 'utf8')).env?.DEVTEAM_SUPERVISOR_POLICY, policy, 'the policy sets the marker its sessions are checked by');
    for (const [why, args] of [['no --settings', ['--resume', SID]], ['another policy', ['--settings', path.join(F.base, 'other.json')]], ['--settings with nothing after', ['--settings']]]) {
      const r = run(claude, args);
      assert.equal(r.status, 1, `${why}: ${r.out}`);
      assert.match(r.out, fix, why);
    }
    // a path with a space, which ps splits into words off Linux: the whole line still names the policy
    assert.ok(policy.includes(' '), policy);
    const words = run(claude, ['--settings', ...policy.split(' '), '--resume', SID]);
    assert.equal(words.status, 0, `the policy, split at its space: ${words.out}`);
    assert.equal(run(claude, ['--settings', ...`${policy}x`.split(' ')]).status, 1, 'a longer path, split, is not the policy');
    // through a symlink to the policy's folder: the same file
    const link = path.join(F.base, 'agent-link');
    fs.symlinkSync(path.dirname(policy), link);
    const linked = run(claude, ['--settings', path.join(link, path.basename(policy))]);
    assert.equal(linked.status, 0, `through a symlink: ${linked.out}`);
    // the marker in its environment counts for nothing while its agent is seen: the arguments decide
    const inherited = JSON.parse(spawnSync(process.execPath, [claude, '--resume', SID], { cwd: F.root, encoding: 'utf8', env: F.env({ DEVTEAM_ROLE: 'supervisor', DEVTEAM_SUPERVISOR_POLICY: policy }) }).stdout);
    assert.equal(inherited.status, 1, `a seen agent with the marker but no --settings: ${inherited.out}`);
    // a setup session's conversation (it ran supervisor commands, so recover takes it for the
    // supervisor's): still --fresh, and the resume named as the other choice; on a box, box-recover
    F.writeTranscript(SID, [{ type: 'user', message: { content: 'Use github.com/sanctuarycomputer/devteam to set up a fleet in this repo' } }, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'DEVTEAM_ROLE=supervisor node docs/devteam/scripts/devteam.mjs status' } }] } }]);
    const resume = run(claude, ['--resume', SID]);
    assert.match(resume.out, new RegExp(`recover --force --here --fresh \\(it starts the supervisor fresh, with its prompt; without --fresh it resumes conversation ${SID}, guarded\\)\\n$`), resume.out);
    const box = JSON.parse(spawnSync(process.execPath, [claude], { cwd: F.root, encoding: 'utf8', env: F.env({ DEVTEAM_ROLE: 'supervisor', DEVTEAM_PUBLIC_URL: 'https://box.example' }) }).stdout);
    assert.equal(box.status, 1, box.out);
    assert.ok(box.out.includes(`so it doesn't supervise: exit this session and run: box-recover --force --fresh --only ${path.basename(F.root)} (`), `on a box, its own start: ${box.out}`);
    // the policy holding the Stop hook alone (as v0.99 to v0.101 wrote): not the guards
    const full = fs.readFileSync(policy, 'utf8');
    fs.writeFileSync(policy, full.replace(/' bash-ok 42;/g, "' bash-ok-gone 42;"));
    const stopOnly = run(claude, ['--settings', policy]);
    assert.equal(stopOnly.status, 1, `the Stop hook alone: ${stopOnly.out}`);
    assert.match(stopOnly.out, /a policy without both hooks/);
    fs.writeFileSync(policy, full);
    // no agent the walk can see (an orphan, whose parents end at pid 1, as in Claude Code's sandbox): the
    // policy's own environment decides
    const orphan = (extra) => {
      const outFile = path.join(F.base, `orphan-${Math.random().toString(36).slice(2)}.txt`);
      spawnSync('sh', ['-c', '( "$0" "$1" supervisor-policy --check > "$2" 2>&1; echo "exit $?" >> "$2" ) & exit 0', process.execPath, dt, outFile], { cwd: F.root, stdio: 'ignore', env: F.env({ DEVTEAM_ROLE: 'supervisor', DEVTEAM_SUPERVISOR_POLICY: '', ...extra }) });
      const end = Date.now() + 60000;
      let o = '';
      while (Date.now() < end && !/\nexit \d+\n$/.test(o = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '')) spawnSync('sleep', ['0.2']);
      const m = /\nexit (\d+)\n$/.exec(o);
      assert.ok(m, `the orphan's check finished: ${o}`);
      return { status: Number(m[1]), out: o };
    };
    const marked = orphan({ DEVTEAM_SUPERVISOR_POLICY: policy });
    assert.equal(marked.status, 0, `unseen agent, the policy's marker: ${marked.out}`);
    assert.match(marked.out, /^guarded: its environment names /);
    const unmarked = orphan({});
    assert.equal(unmarked.status, 1, `unseen agent, no marker: ${unmarked.out}`);
    assert.match(unmarked.out, /^NOT guarded: no agent session can be seen running this command/);
    const otherMark = orphan({ DEVTEAM_SUPERVISOR_POLICY: path.join(F.base, 'other.json') });
    assert.equal(otherMark.status, 1, `unseen agent, another file's marker: ${otherMark.out}`);
    // unseen with no marker, it names the start that keeps the conversation, guarded: it may be a
    // supervisor an older kit started, whose policy set no marker (final-2 I1)
    const resumeFix = /so it doesn't supervise: exit this session and run, in a terminal at '[^']+': node docs\/devteam\/scripts\/devteam\.mjs recover --force --here \(it resumes the supervisor's conversation with the guards[^)]*; with --fresh it starts it fresh instead\)\n/;
    assert.match(unmarked.out, resumeFix);
    // a policy an older kit wrote at its start and no start since has rewritten (final-1 I1): v0.102 to
    // v0.121 wrote the Bash guard as node '<kit>' bash-ok, and no kit before this one wrote a marker.
    // Seen with it, guarded. Unseen with no marker, not guarded whatever the file says (final-2 I1): a
    // hand start in that repo looks the same from here; the message resumes it guarded.
    const oldShape = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `node '${dt}' bash-ok`, timeout: 10 }] }], Stop: [{ hooks: [{ type: 'command', command: `node '${dt}' stop-ok --supervisor` }] }] } };
    fs.writeFileSync(policy, `${JSON.stringify(oldShape, null, 2)}\n`);
    const old = run(claude, ['--settings', policy, '--resume', SID]);
    assert.equal(old.status, 0, `a v0.121 policy, its agent seen: ${old.out}`);
    assert.match(old.out, /^guarded: started with /);
    const oldUnseen = orphan({});
    assert.equal(oldUnseen.status, 1, `a policy from before the marker, its agent unseen: ${oldUnseen.out}`);
    assert.match(oldUnseen.out, /^NOT guarded: no agent session can be seen running this command, [^\n]*\(a supervisor an older kit started has none to show\)/);
    assert.match(oldUnseen.out, resumeFix);
    fs.writeFileSync(policy, full);
    // the policy file emptied since the start: not the guards
    fs.writeFileSync(policy, '{}\n');
    assert.equal(run(claude, ['--settings', policy]).status, 1, 'a policy without the hooks');
    // another harness: the kit has no guards to give it
    const codex = run(agent('codex.cjs'), []);
    assert.equal(codex.status, 0, codex.out);
    assert.match(codex.out, /isn't Claude Code/);
  } finally { F.done(); }
});

test('recover --fresh starts a new conversation with the prompt, never the one it finds', () => {
  const F = fixture('fresh', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }]);
    const plain = F.run(['recover', '--dry-run', '--force']);
    assert.match(plain.stdout, new RegExp(`^would resume session ${SID}`), plain.stdout + plain.stderr);
    const fresh = F.run(['recover', '--dry-run', '--force', '--fresh']);
    assert.match(fresh.stdout, /^would start fresh/, fresh.stdout + fresh.stderr);
  } finally { F.done(); }
});

test('the policy\'s marker never reaches a tmux server the kit starts, nor its windows', { skip: !hasTmux }, async () => {
  const F = fixture('marker-server');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-marker-'));
  const sock = path.join(dir, `tmux-${process.getuid()}`, 'default');
  try {
    F.worker('demo-70-e');
    assert.match(F.tick({ ...OFF, TMUX_TMPDIR: dir, DEVTEAM_SUPERVISOR_POLICY: '/elsewhere/supervisor-claude.json' }), /relaunched demo-70-e/);
    await until(() => F.relaunched().length === 1, 'relaunched');
    const global = spawnSync('tmux', ['-S', sock, 'show-environment', '-g'], { encoding: 'utf8' }).stdout;
    assert.match(global, /^PATH=/m, 'it is the server\'s environment');
    assert.doesNotMatch(global, /^DEVTEAM_SUPERVISOR_POLICY=/m, 'no window it opens inherits the marker');
  } finally {
    spawnSync('tmux', ['-S', sock, 'kill-server']); // this test's own server only, by its socket
    fs.rmSync(dir, { recursive: true, force: true });
    F.done();
  }
});
