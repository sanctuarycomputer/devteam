// bash-ok (devteam.mjs bash-ok, first thing in the file), the PreToolUse hook on Bash in every session the kit starts: an
// inline rm of a path built from a variable, a glob, a brace or $(…) is refused with worker.md's
// "Scripts go in files" as the reason, before Claude Code stops on its "Dangerous rm operation"
// prompt in a window nobody watches. rm in quotes, comments, heredoc bodies or redirections is no
// command. In the supervisor's session a cd that would leave it in a worktree is refused too; anything else
// goes through. A call it couldn't check never does (it fails closed, below). It
// needs no repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cliRead } from './lib/cli-source.mjs';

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

// ---- the supervisor's session stays in the main checkout ----
// a project's main checkout with the kit's script in it, as the hook runs it: the folder the script is in says which
const REPO = path.join(fs.realpathSync(cwd), 'the-repo');
const REPO_KIT = path.join(REPO, 'docs/devteam/scripts/devteam.mjs');
const linkScripts = (root) => { fs.mkdirSync(path.join(root, 'docs/devteam'), { recursive: true }); fs.symlinkSync(path.dirname(KIT), path.join(root, 'docs/devteam/scripts')); };
linkScripts(REPO);
const WT = path.join(REPO, '.worktrees', 'abc-12-x');
fs.mkdirSync(path.join(WT, 'docs'), { recursive: true });
fs.symlinkSync(WT, path.join(REPO, 'link'));
const roleEnv = (env) => { const e = { ...process.env, HOME: REPO, ...env }; for (const k of ['DEVTEAM_ROLE', 'DEVTEAM_TICKET', 'DEVTEAM_FEATURE', 'DEVTEAM_THREAD']) if (!(k in env)) delete e[k]; return e; };
const run = (command, { env = { DEVTEAM_ROLE: 'supervisor' }, from = REPO, node = [], ...more } = {}) => spawnSync(process.execPath, [...node, REPO_KIT, 'bash-ok', '42'], { cwd, input: JSON.stringify({ tool_name: 'Bash', cwd: from, tool_input: { command }, ...more }), encoding: 'utf8', env: roleEnv(env) });
const strayCd = (command, o) => {
  const r = run(command, o);
  assert.deepEqual([r.status, r.stderr], [42, ''], command);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
};

test("the supervisor's session: a cd that would leave it in a worktree is refused, with the forms that work", () => {
  // the shape that stopped a fleet
  const out = strayCd(`cd ${WT}; cut -c1-900 docs/notes.md`);
  assert.equal(out?.permissionDecision, 'deny');
  assert.equal(out.hookEventName, 'PreToolUse');
  for (const form of [`git -C ${WT} …`, 'absolute paths', `(cd ${WT} && …)`, `go back first: \`cd ${REPO}\``]) assert.ok(out.permissionDecisionReason.includes(form), form);
  for (const c of [
    `cd ${WT}`,
    `cd ${WT}/docs && ls`,
    'cd .worktrees/abc-12-x && git log',
    'cd .worktrees && cd abc-12-x',
    'cd .worktrees/not-made-yet',
    'cd link',
    'cd ~/.worktrees/abc-12-x',
    `cd -P -- "${WT}" 2>&1`,
    `pushd ${WT} >/dev/null`,
    `command cd ${WT}`,
    // variables set earlier in the line
    `W=${WT}; cd "$W" && git status`,
    `R=${REPO}\nexport W="$R/.worktrees/abc-12-x"\ncd "\${W:?}"`,
    'cd "$PWD/.worktrees/abc-12-x"',
    // in the shell itself, whatever is round it
    `git fetch && cd ${WT} && git log | head`,
    `sleep 1 & cd ${WT}`,
    `true |\n  cat\ncd ${WT}`,
    `if [ -d x ]; then cd ${WT}; fi`,
    `{ cd ${WT}; ls; }`,
    `(ls); cd ${WT}`,
    `case x in a|x) cd ${WT};; esac`,
    `function f { cd ${WT}; }; f`,
    `time -p cd ${WT}`,
    `cd "\${W:-${WT}}"`,
    // the end can't be made out, but it is below .worktrees/
    `cd ${REPO}/.worktrees/$T`,
    'cd ".worktrees/${T}/docs"',
    `for t in a b; do cd ${REPO}/.worktrees/$t; git log -1; done`,
    'R=$(git rev-parse --show-toplevel); cd $R/.worktrees/x',
    'cd "$(git rev-parse --show-toplevel)/.worktrees/x"',
    'W=".worktrees/$T"; cd "$W"',
    `cd ${REPO}/.worktrees/abc*`,
    'cd "$R" && cd .worktrees/x',
    // there and back: refused all the same
    `cd ${WT} && ls; cd ${REPO}`,
  ]) assert.ok(strayCd(c), c);
  assert.ok(strayCd('cd docs', { from: WT }), 'deeper into the worktree it is in');
  assert.ok(strayCd('cd .worktrees/abc-12-x', { from: null }), 'no folder in the call');
});

test("the supervisor's session: every other cd goes through", () => {
  for (const c of [
    `(cd ${WT} && git log)`,
    `(\n  W=${WT}\n  cd "$W"\n  ls\n)`,
    `git -C ${WT} status`,
    `x=$(cd ${WT} && git rev-parse HEAD)`,
    `diff <(cd ${WT} && ls) <(ls)`,
    `cd ${WT} | cat`,
    `ls | cd ${WT}`,
    `ls |\n  while read f; do cd ${WT}; done`,
    `for d in a; do cd ${WT}; done | cat`,
    `{ cd ${WT}; ls; } | cat`,
    `cd ${WT} && npm test &`,
    `sh -c "cd ${WT} && ls"`,
    `bash -c 'cd ${WT}; ls'`,
    `echo "cd ${WT}"`,
    `cat <<'EOF'\ncd ${WT}\nEOF`,
    `command -v cd ${WT}`,
    `cd ${REPO}`,
    'cd docs && ls',
    'cd',
    'cd -',
    'cd .worktrees && ls',
    `cd ${WT}/../.. && ls`,
    'cd /tmp && ls',
    // a folder it can't make out
    'cd "$W"',
    `W=${WT}; W=$(mktemp -d); cd "$W"`,
    `d=${WT}; for d in docs test; do cd "$d"; done`,
    'cd "$(git rev-parse --show-toplevel)"',
    'cd "$X" && cd docs',
    'cd "unterminated',
    'cd "$R/.worktrees"',
    'cd "$(ls -d .worktrees/abc*)"',
    'cd ".worktrees/$T/../.."',
    `W=/tmp; cd "\${W:-${WT}}"`,
    `(cd ${REPO}/.worktrees/$T && ls)`,
  ]) assert.equal(strayCd(c), null, c);
  for (const c of [`cd ${REPO}`, 'cd ../..', `cd ${REPO}/docs && ls`, 'cd "$R"', 'git status']) assert.equal(strayCd(c, { from: WT }), null, `from the worktree: ${c}`);
  assert.equal(strayCd('cd abc-12-x', { from: null }), null, 'no folder in the call');
});

test("a cd into a worktree goes through in every other session, and in the supervisor's subagent", () => {
  const c = `cd ${WT} && ls`;
  for (const env of [{}, { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: 'abc-12-x' }, { DEVTEAM_ROLE: 'planner', DEVTEAM_FEATURE: 'f' }, { DEVTEAM_ROLE: 'responder' }, { DEVTEAM_ROLE: 'session', DEVTEAM_THREAD: 't-1' }, { DEVTEAM_ROLE: 'operator' }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_TICKET: 'abc-12-x' }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_FEATURE: 'f' }, { DEVTEAM_ROLE: 'supervisor', DEVTEAM_THREAD: 't-1' }]) assert.equal(strayCd(c, { env }), null, JSON.stringify(env));
  assert.equal(strayCd(c, { agent_id: 'a1' }), null, 'a subagent');
});

test('a command Claude Code runs in the background goes through: its folder is not kept', () => {
  assert.equal(strayCd(`cd ${WT} && npm test`, { tool_input: { command: `cd ${WT} && npm test`, run_in_background: true } }), null);
  assert.ok(strayCd(`cd ${WT}`, { tool_input: { command: `cd ${WT}`, run_in_background: false } }));
});

test('a command made to grow or repeat is checked quickly', () => {
  const timed = (c) => { const t = process.hrtime.bigint(); assert.equal(strayCd(c), null, c.slice(0, 40)); return Number(process.hrtime.bigint() - t) / 1e6; };
  const base = Math.min(...[1, 2, 3].map(() => timed('ls')));
  for (const c of [
    `a=xx;${'a=$a$a;'.repeat(27)}cd $a`,
    'cd a;'.repeat(20000),
    `cd "${'${a?'.repeat(20000)}`,
    // the same under the length looked at
    'cd a;'.repeat(3900),
    `cd "${'${a?'.repeat(4900)}`,
    `cd "${'$('.repeat(9900)}`,
    `${'(a;'.repeat(6600)}`,
    `a=${'x'.repeat(4000)};${'cd $a;'.repeat(2600)}`,
  ]) {
    // over a plain command's time; a slow one gets two more goes, on a busy machine
    let extra = Infinity;
    for (let n = 0; n < 3 && extra >= 1500; n++) extra = Math.min(extra, timed(c) - base);
    assert.ok(extra < 1500, `${c.slice(0, 40)}…: ${Math.round(extra)} ms more`);
  }
});

// a main checkout at root, its hook reached through as: what it says to a command
const elsewhere = (root, command, as = root) => spawnSync(process.execPath, [path.join(as, 'docs/devteam/scripts/devteam.mjs'), 'bash-ok'], { cwd, input: JSON.stringify({ tool_name: 'Bash', cwd: root, tool_input: { command } }), encoding: 'utf8', env: roleEnv({ DEVTEAM_ROLE: 'supervisor' }) }).stdout;

test('a main checkout that is itself under a .worktrees folder: the way back to it is open, by its link too', () => {
  const root = path.join(fs.realpathSync(cwd), '.worktrees', 'main');
  linkScripts(root);
  const link = path.join(fs.realpathSync(cwd), 'main-link');
  fs.symlinkSync(root, link);
  for (const as of [root, link]) {
    for (const c of [`cd ${root}`, `cd ${link}`, `cd ${root}/docs`, 'cd docs', `cd ${root}/$D`]) assert.equal(elsewhere(root, c, as), '', `${as}: ${c}`);
    for (const c of ['cd .worktrees/x', `cd ${link}/.worktrees/x`]) assert.match(elsewhere(root, c, as), /"deny"/, `${as}: ${c}`);
  }
});

test('a .worktrees that is a link: a worktree is refused by either path', () => {
  const root = path.join(fs.realpathSync(cwd), 'linked');
  const store = path.join(fs.realpathSync(cwd), 'big-disk');
  linkScripts(root);
  fs.mkdirSync(path.join(store, 'x'), { recursive: true });
  fs.symlinkSync(store, path.join(root, '.worktrees'));
  for (const c of ['cd .worktrees/x', `cd ${store}/x`, `cd ${store}/$T`]) assert.match(elsewhere(root, c), /"deny"/, c);
  for (const c of [`cd ${root}`, 'cd .worktrees', `cd ${store}`]) assert.equal(elsewhere(root, c), '', c);
});

test('a crash in the cd check lets the call go on, and the rm check still holds', () => {
  const f = path.join(cwd, 'no-resolve.cjs');
  fs.writeFileSync(f, "const p = require('node:path'); const r = p.resolve; p.resolve = (...a) => { if (a.includes('..')) { process.stderr.write('crashed'); throw new Error('a crash from the test'); } return r(...a); };\n");
  const r = run(`cd ${WT}`, { node: ['--require', f] });
  assert.deepEqual([r.status, r.stdout, r.stderr], [42, '', 'crashed']);
  const rm = run(`cd ${WT}; rm -rf $X`, { node: ['--require', f] });
  assert.equal(rm.status, 42);
  assert.match(rm.stdout, /removes a path built from a variable/);
});

// ---- it fails closed ----
// The whole hook as a session runs it: the entry the kit writes into every policy, its command under sh.
// Lifted from the source, so a test can point it at another kit and node.
const SRC = cliRead(fs.readFileSync, fs, KIT, 'utf8');
const lifted = (re) => { const m = SRC.match(re); assert.ok(m, `${re} is in the source`); return m[0].replace(/^export /, ''); };
const SHQ = lifted(/^(?:export )?const shq = .*$/m);
const HOOK = lifted(/^(?:export )?const bashOkHook = [\s\S]*?;\n(?=[^\s}])/m);
const KIT_ROOT = path.resolve(path.dirname(KIT), '..', '..', '..');
const entry = ({ mainRoot = KIT_ROOT, node = process.execPath } = {}) => new Function('path', 'mainRoot', 'process', `${SHQ}\n${HOOK}\nreturn bashOkHook();`)(path, mainRoot, { execPath: node });
const sh = (o, input, env = {}) => spawnSync('/bin/sh', ['-c', entry(o)[0].hooks[0].command], { cwd, input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
// refused unchecked: exit 2, which blocks the call on every Claude Code, with what failed and what to do
const NEXT = new RegExp(['devteam: the Bash guard failed, so this command was not run\\. Run it again once\\. If it fails again, stop using Bash and end the turn with this message\\.',
  '.* docs/devteam/scripts/devteam\\.mjs in the main checkout, or a file beside it in that folder, is broken, or older than this guard,',
  '.* Rolled back on purpose: restart the sessions\\. A merge in progress: git merge --abort\\.',
  ' git status shows a file there changed: git checkout HEAD -- docs/devteam/scripts \\(it drops edits not committed\\)\\. Not on its main branch: switch back to it\\.',
  ' None of these: paste the last line of this message \\(not the copy of it above\\), .*shallow clone, git fetch --unshallow first\\)\\. If that version fails too, "When the Bash guard fails" in docs/devteam/process/supervisor\\.md goes further back:',
  "\\ncd .* && git restore --source=.* -- docs/devteam/scripts ':\\^docs/devteam/scripts/canvas\\.mjs'$"].join(''), 'm');
const refused = (r, why, what) => {
  assert.equal(r.status, 2, `${what}: blocked (exit ${r.status}, ${r.stdout}${r.stderr})`);
  assert.match(r.stderr, why, `${what}: says what failed`);
  assert.match(r.stderr, NEXT, `${what}: says what to do`);
};
// a module loaded before the guard, to break or starve it from outside: the guard has no switch for a test. preload
// is the environment that loads it, which the hook keeps from the guard; nodeWith is a node that loads it, for the hook
const preload = (name, code) => { const f = path.join(cwd, `${name}.cjs`); fs.writeFileSync(f, code); return { NODE_OPTIONS: `--require ${f}` }; };
const nodeWith = (name, code) => { preload(name, code); const f = path.join(cwd, `${name}-node`); fs.writeFileSync(f, `#!/bin/sh\nexec '${process.execPath}' --require '${path.join(cwd, `${name}.cjs`)}' "$@"\n`, { mode: 0o755 }); return f; };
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
  refused(await cutOff(entry({ node: nodeWith('short', SHORT) })[0].hooks[0].command), /had not all arrived after 5 seconds/, 'cut off');
});

test('a starved guard whose wait is over before its first read still reads the call that is there', () => {
  // the timer is due before the event loop has turned once: the process sleeps 200 ms after setting it
  const node = nodeWith('starved', `${SHORT}\nconst t = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => { const r = t(f, ms, ...a); if (ms === 5000) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); return r; };`);
  const r = sh({ node }, bash('ls'));
  assert.deepEqual([r.status, r.stderr], [0, '']);
  assert.match(sh({ node }, bash('rm $X')).stdout, /"permissionDecision":"deny"/);
});

// findIndex is what the check looks for sh -c with
const CRASH = "Array.prototype.findIndex = () => { throw new Error('a crash from the test'); };";
test('a crash inside the check is refused, saying what it was', () => {
  refused(sh({ node: nodeWith('crash', CRASH) }, bash('sh -c ls')), /it crashed \(a crash from the test\)/, 'crash');
});

test("a deny through the hook's own shell line: exit 0 and one JSON object on stdout, whatever the session's NODE_OPTIONS print or break", () => {
  // anything before the JSON makes stdout plain text to Claude Code, which then lets the call go on
  for (const [what, env] of [['plain', {}], ['a preload that prints', preload('chatty', "console.log('a line from a preload'); process.on('exit', () => console.log('and one at the end'));")], ['an option node refuses', { NODE_OPTIONS: '--no-such-option' }]]) {
    const deny = sh({}, bash('rm -rf $X'), env);
    assert.deepEqual([deny.status, deny.stderr, deny.stdout.split('\n').length], [0, '', 2], `${what}: ${deny.stdout}`);
    const said = JSON.parse(deny.stdout);
    assert.deepEqual(Object.keys(said), ['hookSpecificOutput'], what);
    assert.deepEqual([said.hookSpecificOutput.hookEventName, said.hookSpecificOutput.permissionDecision], ['PreToolUse', 'deny'], what);
    assert.match(said.hookSpecificOutput.permissionDecisionReason, /rm -rf \$X/, what);
    const ls = sh({}, bash('ls'), env);
    assert.deepEqual([ls.status, ls.stdout, ls.stderr], [0, '', ''], `${what}: a good command`);
  }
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

const gitIn = (dir) => (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`); return r.stdout; };
const WORKS = "process.exit(process.argv[2] === 'bash-ok' ? Number(process.argv[3]) : 1);\n"; // a guard that has checked
test('the way out: the command the refusal prints puts the last working script back, and the next command goes through', () => {
  // a main checkout where a merged branch broke the script in two commits, in a folder with an apostrophe in its name
  const root = path.join(cwd, "the fleet's main");
  const script = path.join(root, 'docs/devteam/scripts/devteam.mjs');
  const git = gitIn(root);
  fs.mkdirSync(path.dirname(script), { recursive: true });
  git('init', '-q');
  const commit = (text, what) => { fs.writeFileSync(script, text); git('add', '-A'); git('commit', '-qm', what); };
  commit(WORKS, 'works');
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

// supervisor.md's bullet "When the Bash guard fails", with the list under it
const RULE = cliRead(fs.readFileSync, fs, path.join(KIT_ROOT, 'docs/devteam/process/supervisor.md'), 'utf8').match(/^- \*\*When the Bash guard fails\.\*\*[\s\S]*?\n(?=- )/m)?.[0] ?? '';
const ruleSays = (re) => { const m = RULE.match(re); assert.ok(m, `the rule has ${re}`); return m[1]; };
const FILE = 'docs/devteam/scripts/devteam.mjs';
// a main checkout that tracks an origin, on a commit that broke the script
const brokenMain = (name) => {
  const origin = path.join(cwd, `${name}-origin.git`);
  const root = path.join(cwd, name);
  fs.mkdirSync(path.join(root, path.dirname(FILE)), { recursive: true });
  const git = gitIn(root);
  const commit = (text, what) => { fs.writeFileSync(path.join(root, FILE), text); git('add', '-A'); git('commit', '-qm', what); };
  gitIn(cwd)('init', '-q', '--bare', origin);
  git('init', '-q');
  git('remote', 'add', 'origin', origin);
  fs.writeFileSync(path.join(root, 'shared'), 'as it was');
  commit(WORKS, 'works');
  commit('const x = ;\n', 'breaks it');
  git('push', '-q', '-u', 'origin', 'HEAD');
  return { root, origin, git, commit, hook: () => sh({ mainRoot: root }, bash('ls')) };
};

test('supervisor.md gives the command the refusal prints, for a timed-out refusal that cannot print it', () => {
  const printed = sh({ mainRoot: brokenKit('for-the-rule') }, bash('ls')).stderr.trimEnd().split('\n').at(-1).replace(/^cd .*? && /, '');
  assert.ok(RULE.includes(`\`${printed}\``), `the rule has: ${printed}`);
});

test("supervisor.md's last step, once a fix is on main: it lands the fix, and a pull that fails never brings the broken script back", () => {
  const land = ruleSays(/`(git fetch && git checkout [^`]*)`/);
  const cases = {
    'a clean pull': () => {},
    'a clean pull, rebasing by default': ({ git }) => git('config', 'pull.rebase', 'true'),
    'a clean pull, never fast-forwarding by default': ({ git }) => git('config', 'merge.ff', 'false'),
    'the remote out of reach': ({ git }) => git('remote', 'set-url', 'origin', path.join(cwd, 'no-such-remote.git')),
    'a local change to a file the pull changes': ({ root }) => fs.writeFileSync(path.join(root, 'shared'), 'mine'),
    'an untracked file in the way': ({ root }) => fs.writeFileSync(path.join(root, 'new'), 'mine'),
    'a local commit': ({ root, git }) => { fs.writeFileSync(path.join(root, 'local'), 'x'); git('add', 'local'); git('commit', '-qm', 'local'); },
  };
  for (const [what, upset] of Object.entries(cases)) {
    const M = brokenMain(`land ${what}`);
    const fix = M.hook().stderr.trimEnd().split('\n').at(-1);
    assert.equal(spawnSync('/bin/sh', ['-c', fix], { cwd }).status, 0);
    assert.equal(M.hook().status, 0, `${what}: the printed command mends it`);
    const other = path.join(cwd, `other ${what}`);
    gitIn(cwd)('clone', '-q', M.origin, other);
    fs.writeFileSync(path.join(other, FILE), `${WORKS}// fixed\n`);
    fs.writeFileSync(path.join(other, 'new'), 'theirs');
    fs.writeFileSync(path.join(other, 'shared'), 'theirs');
    for (const a of [['add', '-A'], ['commit', '-qm', 'the fix'], ['push', '-q']]) gitIn(other)(...a);
    upset(M);
    const ran = spawnSync('/bin/sh', ['-c', land], { cwd: M.root, encoding: 'utf8' });
    assert.equal(M.hook().status, 0, `${what}: the guard still works after it (${ran.stderr})`);
    if (what === 'a local commit') {
      assert.notEqual(ran.status, 0, `${what}: says it failed`);
      M.git('config', 'user.name', 't'); M.git('config', 'user.email', 't@t'); // the rule's command names nobody
      const merge = () => spawnSync('/bin/sh', ['-c', ruleSays(/local commit[^`]*`([^`]*)`/)], { cwd: M.root, encoding: 'utf8', env: { ...process.env, GIT_EDITOR: 'true' } });
      // something else in the way the first time: cleared, the same command lands it
      fs.writeFileSync(path.join(M.root, 'new'), 'mine');
      assert.deepEqual([merge().status === 0, M.hook().status], [false, 0]);
      fs.unlinkSync(path.join(M.root, 'new'));
      const merged = merge();
      assert.deepEqual([merged.status, M.hook().status], [0, 0], merged.stderr);
    } else if (!what.startsWith('a clean pull')) { assert.notEqual(ran.status, 0, `${what}: says it failed`); continue; } else assert.equal(ran.status, 0, `${what}: ${ran.stderr}`);
    assert.match(cliRead(fs.readFileSync, fs, path.join(M.root, FILE), 'utf8'), /fixed/);
    assert.equal(M.git('status', '--porcelain'), '', 'nothing left over');
  }
});

test("a merge stopped on a conflict in the script: refused, and the abort the refusal and supervisor.md name puts it right, the merge not half-recorded", () => {
  const M = brokenMain('conflict');
  M.commit(`${WORKS}// ours\n`, 'ours');
  M.git('checkout', '-qb', 'theirs', 'HEAD~1');
  M.commit(`${WORKS}// theirs\n`, 'theirs');
  M.git('checkout', '-q', '-');
  assert.notEqual(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'merge', '-q', 'theirs'], { cwd: M.root }).status, 0, 'it conflicts');
  refused(M.hook(), /SyntaxError/, 'conflict markers');
  const abort = ruleSays(/merge is in progress.*?: `([^`]*)`/);
  assert.equal(spawnSync('/bin/sh', ['-c', abort], { cwd: M.root }).status, 0, abort);
  assert.equal(M.hook().status, 0, 'the next command goes through');
  assert.equal(M.git('status', '--porcelain'), '');
  assert.notEqual(spawnSync('git', ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: M.root }).status, 0, 'no merge left open for the next commit to record with our side alone');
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
