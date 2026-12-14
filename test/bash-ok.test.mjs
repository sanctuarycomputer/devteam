// bash-ok (devteam.mjs bash-ok, first thing in the file), the PreToolUse hook on Bash in every session the kit starts: an
// inline rm of a path built from a variable, a glob, a brace or $(…) is refused with worker.md's
// "Scripts go in files" as the reason, before Claude Code stops on its "Dangerous rm operation"
// prompt in a window nobody watches. rm in quotes, comments, heredoc bodies or redirections is no
// command; anything else goes through. A call it couldn't check never does (it fails closed, below). It
// needs no repo.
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
const hook = (input) => {
  const r = spawnSync(process.execPath, [KIT, 'bash-ok'], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });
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

test('another tool, and a command with an open quote, go through', () => {
  assert.equal(hook({ tool_name: 'Read', tool_input: { file_path: '/tmp/x' } }), null);
  assert.equal(inlineRiskyRm('echo "unterminated'), null);
  assert.equal(inlineRiskyRm("echo 'x"), null);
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

// ---- it fails closed ----
// The whole hook as a session runs it: the entry the kit writes into every policy, its command under sh.
// Lifted from the source, so a test can point it at another kit and node.
const SRC = fs.readFileSync(KIT, 'utf8');
const lifted = (re) => { const m = SRC.match(re); assert.ok(m, `${re} is in the source`); return m[0].replace(/^export /, ''); };
const SHQ = lifted(/^(?:export )?const shq = .*$/m);
const HOOK = lifted(/^(?:export )?const bashOkHook = [\s\S]*?;\n(?=[^\s}])/m);
const KIT_ROOT = path.resolve(path.dirname(KIT), '..', '..', '..');
const entry = ({ mainRoot = KIT_ROOT, node = process.execPath } = {}) => new Function('path', 'mainRoot', 'process', `${SHQ}\n${HOOK}\nreturn bashOkHook();`)(path, mainRoot, { execPath: node });
const sh = (o, input, env = {}) => spawnSync('/bin/sh', ['-c', entry(o)[0].hooks[0].command], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
// refused unchecked: exit 2, which blocks the call on every Claude Code, with what failed and what to do
const NEXT = /devteam: the Bash guard failed, so this command was not run\. Run it again once\. If it fails again, stop using Bash and end the turn with this message\. .*docs\/devteam\/scripts\/devteam\.mjs in the main checkout is broken, .* If git status shows that file changed: git checkout HEAD -- docs\/devteam\/scripts\/devteam\.mjs\. If not, put back the version before its last change:\ncd .* && git restore --source=.* -- docs\/devteam\/scripts\/devteam\.mjs$/m;
const refused = (r, why, what) => {
  assert.equal(r.status, 2, `${what}: blocked (exit ${r.status}, ${r.stdout}${r.stderr})`);
  assert.match(r.stderr, why, `${what}: says what failed`);
  assert.match(r.stderr, NEXT, `${what}: says what to do`);
};
// a module loaded before the guard, to break or starve it from outside: the guard has no switch for a test
const preload = (name, code) => { const f = path.join(cwd, `${name}.cjs`); fs.writeFileSync(f, code); return { NODE_OPTIONS: `--require ${f}` }; };
// a kit whose script can't even be parsed, as a bad change on main leaves it
const brokenKit = (name, text = 'const x = ;\n') => { const root = path.join(cwd, name); fs.mkdirSync(path.join(root, 'docs/devteam/scripts'), { recursive: true }); fs.writeFileSync(path.join(root, 'docs/devteam/scripts/devteam.mjs'), text); return root; };

test('the entry: blocks when the hook fails or times out, after 30 seconds', () => {
  const [e] = entry();
  assert.equal(e.matcher, 'Bash');
  assert.equal(e.hooks.length, 1);
  assert.equal(e.hooks[0].onFailure, 'block');
  assert.equal(e.hooks[0].timeout, 30);
});

test('a call it cannot read is refused: not JSON, nothing, cut short, no command', () => {
  for (const [input, why] of [
    ['not json', /it was given is not JSON/],
    ['', /it was given is not JSON/],
    ['{"tool_name":"Bash","tool_input":{"command":"ls"', /it was given is not JSON/],
    ['null', /has no command/],
    ['[]', /has no command/],
    [{ tool_name: 'Bash' }, /has no command/],
    [{ tool_name: 'Bash', tool_input: {} }, /has no command/],
    [{ tool_name: 'Bash', tool_input: { command: ['rm', '-rf', '$X'] } }, /has no command/],
  ]) refused(sh({}, input), why, JSON.stringify(input));
});

test('a call it reads is judged as before, through the whole hook', () => {
  for (const c of ['ls', '', 'echo "unterminated']) {
    const r = sh({}, bash(c));
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', ''], c);
  }
  const r = sh({}, bash('rm -rf "$X"'));
  assert.equal(r.status, 0);
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

// the wait, cut to 1 ms: the 5 seconds are the guard's own
const SHORT = 'const s = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => s(f, ms === 5000 ? 1 : ms, ...a);';
const cutOff = async (command) => {
  const { spawn } = await import('node:child_process');
  const p = spawn('sh', ['-c', command], { cwd, env: { ...process.env, ...preload('short', SHORT) } });
  let stderr = '';
  p.stderr.on('data', (d) => { stderr += d; });
  p.stdin.on('error', () => {});
  p.stdin.write('{"tool_name":"Bash","tool_input":{"comm');
  const status = await new Promise((r) => p.on('close', r));
  p.stdin.destroy();
  return { status, stdout: '', stderr };
};
test('a call still arriving when the wait ends is refused', async () => {
  refused(await cutOff(entry()[0].hooks[0].command), /had not all arrived after 5 seconds/, 'cut off');
});

test('a starved guard whose wait is over before its first read still reads the call that is there', () => {
  // the timer is due before the event loop has turned once: the process sleeps 200 ms after setting it
  const env = preload('starved', `${SHORT}\nconst t = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => { const r = t(f, ms, ...a); if (ms === 5000) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); return r; };`);
  const r = sh({}, bash('ls'), env);
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.match(sh({}, bash('rm $X'), env).stdout, /"permissionDecision":"deny"/);
});

// findIndex is what the check looks for sh -c with
const CRASH = "Array.prototype.findIndex = () => { throw new Error('a crash from the test'); };";
test('a crash inside the check is refused, saying what it was', () => {
  refused(sh({}, bash('sh -c ls'), preload('crash', CRASH)), /it crashed \(a crash from the test\)/, 'crash');
});

test('a guard that cannot start is refused: a script that does not parse, none, no node', () => {
  refused(sh({ mainRoot: brokenKit('broken') }, bash('ls')), /SyntaxError/, 'a script that does not parse');
  refused(sh({ mainRoot: path.join(cwd, 'gone') }, bash('ls')), /Cannot find module/, 'no script');
  refused(sh({ node: path.join(cwd, 'no-node') }, bash('ls'), { PATH: path.join(cwd, 'no-path') }), /not found/, 'no node');
});

test('a script that ends well without checking is refused: empty, cut short, a stub', () => {
  // as a full disk or a half-done pull leaves it: node runs each and exits 0
  for (const [name, text] of [['empty', ''], ['cut in a comment', '#!/usr/bin/env node\n// devteam: the one scr'], ['cut after its imports', "import fs from 'node:fs';\nimport path from 'node:path';\n"], ['a stub', 'process.exit(0);\n']]) {
    const r = sh({ mainRoot: brokenKit(name, text) }, bash('rm -rf $X'));
    assert.equal(r.status, 2, `${name}: blocked (exit ${r.status})`);
    assert.match(r.stderr, NEXT, `${name}: says what to do`);
  }
});

// the hook of a session an older kit started: no sign, no shell to turn another exit into 2, no onFailure. Any
// exit but the script's own 2 lets the call go on there
const OLDER = `node '${KIT}' bash-ok`;
const older = (input, env = {}) => spawnSync('/bin/sh', ['-c', OLDER], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
test('a session started by an older kit: a checked command is still exit 0, one that could not be checked is exit 2', async () => {
  const ok = older(bash('ls'));
  assert.deepEqual([ok.status, ok.stdout, ok.stderr], [0, '', '']);
  const deny = older(bash('rm -rf $X'));
  assert.equal(deny.status, 0, 'the deny is read at exit 0');
  assert.match(deny.stdout, /"permissionDecision":"deny"/);
  for (const [what, r, why] of [
    ['not JSON', older('not json'), /it was given is not JSON/],
    ['no command', older({ tool_name: 'Bash', tool_input: {} }), /has no command/],
    ['cut off', await cutOff(OLDER), /had not all arrived after 5 seconds/],
    ['a crash', older(bash('sh -c ls'), preload('crash-older', CRASH)), /it crashed \(a crash from the test\)/],
  ]) {
    assert.equal(r.status, 2, `${what}: blocked (exit ${r.status}, ${r.stderr})`);
    assert.match(r.stderr, why, `${what}: says what failed`);
  }
});

test('the way out: the command the refusal prints puts the last working script back, and the next command goes through', () => {
  // a main checkout where a merged branch broke the script in two commits, in a folder with an apostrophe in its name
  const root = path.join(cwd, "the fleet's main");
  const script = path.join(root, 'docs/devteam/scripts/devteam.mjs');
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  fs.mkdirSync(path.dirname(script), { recursive: true });
  git('init', '-q');
  const commit = (text, what) => { fs.writeFileSync(script, text); git('add', '-A'); git('commit', '-qm', what); };
  commit("process.exit(process.argv[2] === 'bash-ok' ? Number(process.argv[3]) : 1);\n", 'works');
  git('checkout', '-qb', 'ticket');
  commit('const x = ;\n', 'breaks it');
  commit('const x = ; // still\n', 'and again');
  git('checkout', '-q', '-');
  git('merge', '-q', '--no-ff', '-m', 'the merge', 'ticket');
  fs.writeFileSync(path.join(root, 'other'), 'x');
  git('add', '-A');
  git('commit', '-qm', 'another file since');
  const r = sh({ mainRoot: root }, bash('ls'));
  refused(r, /SyntaxError/, 'broken');
  const fix = r.stderr.trimEnd().split('\n').at(-1);
  const ran = spawnSync('/bin/sh', ['-c', fix], { cwd, encoding: 'utf8' });
  assert.equal(ran.status, 0, `${fix}: ${ran.stderr}`);
  const after = sh({ mainRoot: root }, bash('ls'));
  assert.deepEqual([after.status, after.stdout, after.stderr], [0, '', ''], 'the same hook, the next command');
});

test('supervisor.md gives the command the refusal prints, for a timed-out refusal that cannot print it', () => {
  const printed = sh({ mainRoot: brokenKit('for-the-rule') }, bash('ls')).stderr.trimEnd().split('\n').at(-1).replace(/^cd .*? && /, '');
  const rule = fs.readFileSync(path.join(KIT_ROOT, 'docs/devteam/process/supervisor.md'), 'utf8').split('\n').find((l) => l.startsWith('- **When the Bash guard fails.**'));
  assert.ok(rule?.includes(`\`${printed}\``), `the rule has: ${printed}`);
});

test("the node that runs the kit checks, whatever the session's folder pins; the PATH's where that one is gone", () => {
  const bin = path.join(cwd, 'pinned');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\necho "No version is set for node" >&2\nexit 126\n', { mode: 0o755 });
  const PATH = `${bin}:${process.env.PATH}`;
  const r = sh({}, bash('ls'), { PATH });
  assert.deepEqual([r.status, r.stderr], [0, '']);
  const gone = sh({ node: path.join(cwd, 'no-node') }, bash('rm $X'), { PATH: `${path.dirname(process.execPath)}:${process.env.PATH}` });
  assert.match(gone.stdout, /"permissionDecision":"deny"/, gone.stderr);
});

test("a path with an apostrophe or a space doesn't break the hook", () => {
  const root = path.join(cwd, "it's a repo");
  fs.symlinkSync(KIT_ROOT, root);
  const r = sh({ mainRoot: root }, bash('rm $X'));
  assert.match(r.stdout, /"permissionDecision":"deny"/, r.stderr);
});
