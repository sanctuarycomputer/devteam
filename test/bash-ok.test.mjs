// bash-ok (devteam.mjs bash-ok, first thing in the file), the PreToolUse hook on Bash in every session the kit starts: an
// inline rm of a path built from a variable, a glob, a brace or $(…) is refused with worker.md's
// "Scripts go in files" as the reason, before Claude Code stops on its "Dangerous rm operation"
// prompt in a window nobody watches. rm in quotes, comments, heredoc bodies or redirections is no
// command; anything else goes through. It fails closed: input it can't read, input cut off, and a
// crash of its own are a deny that says so, never a pass. It needs no repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'devteam', 'scripts', 'devteam.mjs');
// from a folder with no repo: the hook runs wherever the session is
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'bash-ok-'));
test.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
const hook = (input, env = {}) => {
  const r = spawnSync(process.execPath, [KIT, 'bash-ok'], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
};
// refused: the hook's deny, or null when the command goes through
const inlineRiskyRm = (command) => hook({ tool_name: 'Bash', tool_input: { command } })?.hookSpecificOutput?.permissionDecisionReason ?? null;

test('the hook: a deny with the rule word for word, from a folder with no repo', () => {
  const out = hook({ tool_name: 'Bash', tool_input: { command: 'B=/x; for d in a b; do S="$B/$d"; rm -rf -- "${S:?}"; done' } });
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny');
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /as a script file you write with your file tool and then run/);
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'rm -rf /tmp/literal' } }), null);
});

test('refused: an rm of a variable, glob, brace or $(…), wherever it sits and whatever wraps it', () => {
  for (const c of [
    // the command that stopped a supervisor's window
    'B=/data/run/scratchkit-947/final-2; for d in kit home code; do S="$B/$d"; rm -rf -- "${S:?}"; done; ls "$B"',
    'B=/x; for d in a b; do S="$B/$d"; [ -e "$S" ] && rm -rf -- "${S:?}"; done',
    'rm -f *.log',
    'rm -rf "$(mktemp -d)"',
    'rm -rf /tmp/run-{a,b}',
    'if [ -d x ]; then rm -r `cat list`; fi',
    '/bin/rm -f ./*.tmp',
    // wrappers
    'timeout 30 rm -rf "$X"',
    'timeout -k 5 30s rm -rf "$X"',
    'env FOO=1 rm -rf $X',
    'nohup rm -rf $X',
    'sudo -n rm -rf $X',
    'sudo -u root rm -rf $X',
    'nice -n 5 rm -rf $X',
    'FOO=1 command rm $X',
    // separators
    '(rm -rf $X)',
    'sleep 1 & rm -rf $X',
    'true || rm $X',
    'ls\nrm -rf $X',
    'ls \\\n  && rm -rf $X',
    // read again as commands
    'sh -c "rm -rf $X"',
    "bash -lc 'rm -rf $X'",
    'eval rm -rf \\$X',
    // a path after -- that starts with a dash
    'rm -- -$X',
    'rm 2>/dev/null -f $X',
    // rmdir prompts too
    'rmdir "$D"',
    // more wrappers
    'setsid rm -rf $X',
    'taskset -c 0,1 rm -rf $X',
    'taskset 0x3 rm -rf $X',
    'flock -w 5 /tmp/l rm -rf $X',
    'prlimit --nofile=10 rm -rf $X',
    'doas -u root rm -rf $X',
    // inside a substitution
    'echo "$(rm -rf $X)"',
    'echo `rm -rf $X`',
    // a heredoc with an apostrophe in a substitution, and an rm after it
    "git commit -m \"$(cat <<'EOF'\nit's done\nEOF\n)\"; rm -rf $X",
    // a literal brace expands to paths too (rm -f a1 a2): refused, a script file is as easy
    'rm -f a{1,2}',
  ]) assert.ok(inlineRiskyRm(c), c);
});

test('through: rm as text, a literal path, another command, a script file', () => {
  for (const c of [
    'rm -rf /tmp/literal',
    "rm -f 'a$b'",
    "rm 'a b$c'",
    'git rm --cached x',
    'echo rm $x',
    'echo "done; rm $X"',
    "printf '%s\\n' 'x; rm *'",
    'grep -E "x|rm *.log" notes.md',
    "grep -rn 'rm -rf \"$S\"' docs",
    '# then rm *\nls',
    'ls # rm -rf $X',
    "git commit -m \"$(cat <<'EOF'\nClean up\n\nrm * was the old way\nEOF\n)\"",
    "cat > x.sh <<'EOF'\nrm -rf \"${S:?}\"\nEOF\nbash x.sh",
    'cat <<-EOF > y\n\trm -rf $X\n\tEOF\nls',
    'bash /tmp/clean.sh',
    'ls -la "$HOME" > "$OUT" 2>&1',
    'npm run rm-dist -- --all',
    'find . -name "*.tmp" -delete',
    'gh pr create --body "rm -rf $X is refused now"',
    'timeout 30 node test/run.mjs x',
  ]) assert.equal(inlineRiskyRm(c), null, c);
});

// fails closed: what it can't check it refuses, saying so, so the session runs it again or asks
const unchecked = (out, why) => {
  assert.equal(out?.hookSpecificOutput?.permissionDecision, 'deny', `refused, never let through: ${JSON.stringify(out)}`);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  const reason = out.hookSpecificOutput.permissionDecisionReason;
  assert.match(reason, /^devteam: refused unchecked: the kit's Bash guard \(bash-ok\) could not check this command/);
  assert.match(reason, why);
  assert.match(reason, /Run it again once; if it is refused this way again, bash-ok itself is failing: stop running Bash and tell your supervisor/, 'what to do next');
};

test('input it cannot read is refused, with the reason: never let through unchecked', () => {
  unchecked(hook('not json'), /its input was not JSON/);
  unchecked(hook(''), /its input was not JSON/);
  unchecked(hook('{"tool_name":"Bash","tool_input":{"command":"ls"'), /its input was not JSON/, 'cut off, then closed');
  unchecked(hook('null'), /its input held no tool call/);
  unchecked(hook('7'), /its input held no tool call/);
  unchecked(hook({ tool_name: 'Bash' }), /its input held no Bash command/);
  unchecked(hook({ tool_name: 'Bash', tool_input: { command: ['rm', '-rf', '$X'] } }), /its input held no Bash command/);
  unchecked(hook({ tool_input: {} }), /its input held no Bash command/);
});

test('another tool, and a command it reads, are judged as before: odd shell still goes through', () => {
  assert.equal(hook({ tool_name: 'Read', tool_input: { file_path: '/tmp/x' } }), null);
  assert.equal(hook({ tool_input: { command: 'ls' } }), null, 'no tool name: read as Bash, as the matcher sends only Bash');
  assert.equal(inlineRiskyRm(''), null);
  assert.equal(inlineRiskyRm('echo "unterminated'), null);
  assert.equal(inlineRiskyRm("echo 'x"), null);
});

test('a crash of its own is a refusal that says it crashed, never a pass', () => {
  const crash = { DEVTEAM_TEST: '1', DEVTEAM_BASH_OK_FAULT: 'crash' };
  for (const command of ['ls', 'rm -rf "$X"']) unchecked(hook({ tool_name: 'Bash', tool_input: { command } }, crash), /it crashed: a crash the test asked for/);
  // the knob is a test's only
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'ls' } }, { DEVTEAM_TEST: '', DEVTEAM_BASH_OK_FAULT: 'crash' }), null);
});

// its own timeout: input that never finishes arriving is refused once the wait is up, well inside the
// hook's timeout (bashOkHook's 30 s, onFailure "block", is Claude Code's side: test/responder-session)
const stalled = async (written, env) => {
  const { spawn } = await import('node:child_process');
  const p = spawn(process.execPath, [KIT, 'bash-ok'], { cwd, env: { ...process.env, DEVTEAM_TEST: '1', DEVTEAM_BASH_OK_INPUT_MS: '300', ...env } });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stdin.write(written);
  const t0 = Date.now();
  const code = await new Promise((r) => p.on('close', r));
  p.stdin.destroy();
  return { code, out: out.trim() ? JSON.parse(out) : null, ms: Date.now() - t0 };
};
test('input that stops arriving is refused when its wait is up, saying so; whole JSON still counts', async () => {
  const cut = await stalled('{"tool_name":"Bash","tool_input":{"comm');
  assert.equal(cut.code, 0);
  unchecked(cut.out, /its input did not arrive in full within 0\.3 s/);
  const whole = await stalled(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }));
  assert.equal(whole.out, null, 'a whole command, its stdin left open: read and judged');
  const risky = await stalled(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf "$X"' } }));
  assert.match(risky.out.hookSpecificOutput.permissionDecisionReason, /removes a path built from a variable/);
});

test('the input read to its end, when a slow writer sends it in parts', async () => {
  const { spawn } = await import('node:child_process');
  const p = spawn(process.execPath, [KIT, 'bash-ok'], { cwd });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const body = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf "$X"' } });
  p.stdin.write(body.slice(0, 20));
  await new Promise((r) => setTimeout(r, 300));
  p.stdin.end(body.slice(20));
  const code = await new Promise((r) => p.on('close', r));
  assert.equal(code, 0);
  assert.match(out, /"permissionDecision":"deny"/);
});
