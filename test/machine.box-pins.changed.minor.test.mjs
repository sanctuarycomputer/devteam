import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, cg, changed, changedKit, onBranch, REPO, SCRIPT } from './lib/machine-fixture.mjs';
import { append } from './lib/kit-1205-machine.box-pins.changed.mjs';
import { editKit, editKitAll, kitEntry } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

// an edit to the kit's code, by text, in the script that holds it: the one script at the source, a module in the
// package (onBranch's repo given)
const KD = (r) => path.join(r, 'docs/devteam');
const kitAfter = (anchor, add) => (r) => { editKit(KD(r), anchor, `${anchor}${add}`); };
// a line added to the kit's entry, which every command runs (devteam.mjs at the source, cli.mjs in the package)
const entryAfter = (anchor, add) => (r) => { const e = kitEntry(KD(r)); fs.writeFileSync(e, after(anchor, add)(cliRead(fs.readFileSync, fs, e, 'utf8'))); };
// a load-time value: its own part in the single file; in the package set in init(), which box-pins counts as the
// rest, a minor still (kit-1746 A9)
const packaged = kitEntry(path.join(REPO, 'docs/devteam')) !== path.join(REPO, 'docs/devteam/scripts/devteam.mjs');
const atLoad = (name) => (packaged ? '(rest)' : name);

// keys in order, and each value's type; a change's part is a string or null
const shapeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? ['array'] : typeof v === 'object' ? Object.entries(v).map(([k, x]) => [k, shapeOf(x)]) : typeof v);

const render = (j) => `${j.changes.map((c) => `image: ${c.file}${c.part === null ? '' : `#${c.part}`}\n`).join('')}${j.kind === 'patch' ? 'kind: patch' : `kind: minor (${j.changes.length} changes the image runs)`}\n`;

const sortedChanges = (cs) => [...cs].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.part === b.part ? 0 : a.part === null ? -1 : b.part === null ? 1 : a.part < b.part ? -1 : 1));

test('box-pins changed reads a change to each part the image relies on as a minor (kit-306) (part 2 of 2: the other parts, and a part narrowed out)', () => {
  const cases = [
    ['guard', "this is for the repo's supervisor or its owner`);", ' // kit-306 probe', 'dispatch'],
    ['facts', 'function factsSaveAtExit() {\n', '  // kit-306 probe\n', 'factsSaveAtExit'],
    ['usage', "save: () => { if (process.env.DEVTEAM_ROLE === 'operator') return;", ' /* kit-306 probe */', 'usageCache'],
    ['prompt', "const hc = process.env.DEVTEAM_ROLE === 'operator' ? {} : hostCheck({ start: true });", ' // kit-306 probe', 'cmdPrompt'],
    ['settings', "if (key === 'tmux_session') return out(tmuxSession());", ' // kit-306 probe', 'cmdSettings'],
    ['tmux-session', 'function tmuxSession({ save = false } = {}) {\n', '  // kit-306 probe\n', 'tmuxSession'],
    ['pane-file', "const supervisorPaneFile = (run) => path.join(run, 'supervisor-pane');", ' // kit-306 probe', 'supervisorPaneFile'],
    ['pane-mark', "const supervisorPaneMark = (run) => path.join(run, 'supervisor-pane-role');", ' // kit-306 probe', 'supervisorPaneMark'],
    ['pane-record', 'function recordSupervisorPane(run, pane) {\n', '  // kit-306 probe\n', 'recordSupervisorPane'],
    ['up-file', "SUPERVISOR_UP_FILE = runPath('supervisor-up.json');", ' // kit-306 probe', atLoad('SUPERVISOR_UP_FILE')],
    ['up-write', 'const writeSupervisorUp = (r) => { writeJson(SUPERVISOR_UP_FILE, { at: nowIso(), ...r }); registerOnMachine(); };', ' // kit-306 probe', 'writeSupervisorUp'],
    ['up-tick', 'function noteSupervisorFromTick() {\n', '  // kit-306 probe\n', 'noteSupervisorFromTick'],
    ['up-self', 'function noteSupervisorSelf() {\n', '  // kit-306 probe\n', 'noteSupervisorSelf'],
    ['recover-one', 'function recoverOne() {\n', '  // kit-306 probe\n', 'recoverOne'],
    ['list', 'const IMAGE_RUNS = {\n', '  // kit-306 probe\n', 'IMAGE_RUNS'],
    ['classifier', 'async function imageChanges(since, to, { smoke = false } = {}) {\n', '  // kit-306 probe\n', 'imageChanges'],
    ['parts-reader', 'function fileParts(text, file) {\n', '  // kit-306 probe\n', 'parts'],
    ['globs', 'const pathMatches = (entry, file) => globMatcher(entry)(file);', ' // kit-306 probe', 'globs'],
    ['register', 'function registerOnMachine() {\n', '  // kit-306 probe\n', 'registerOnMachine'],
    ['repo-dir', "const machineRepoDir = () => path.join(os.homedir(), '.devteam', `repos-${HUB_PORT}`);", ' // kit-306 probe', 'machineRepoDir'],
    // final-1b F1, F2, F4: the hub's port and the dashboards' block, every supervisor-pane writer and
    // its mark's reader, and what the operator guard reads (the command and its arguments)
    ['hub-port', 'const HUB_PORT = Number(process.env.DEVTEAM_HUB_PORT ?? 4320);', ' // kit-306 probe', 'HUB_PORT'],
    ['port-base', 'const PORT_BASE = Number(process.env.DEVTEAM_PORT_BASE ?? 4321);', ' // kit-306 probe', 'PORT_BASE'],
    ['port-range', 'const PORT_RANGE = Array.from({ length: 25 }, (_, i) => PORT_BASE + i);', ' // kit-306 probe', 'PORT_RANGE'],
    ['pane-remember', 'function rememberSupervisorPane() {\n', '  // kit-306 probe\n', 'rememberSupervisorPane'],
    ['pane-upgraded', 'function markUpgradedPane() {\n', '  // kit-306 probe\n', 'markUpgradedPane'],
    ['pane-marked', 'function markedPane(run) {\n', '  // kit-306 probe\n', 'markedPane'],
    ['args', 'function parseArgs(args) {\n', '  // kit-306 probe\n', 'parseArgs'],
    ['command', 'command = argv.shift();', ' // kit-306 probe', atLoad('command')],
  ].map(([name, anchor, add, part]) => [name, kitAfter(anchor, add), part]);
  // the check itself, not a comment: the image relies on it to leave the machine's hub to the image
  const hubCheck = 'if (imageHub() === HUB_PORT) {';
  cases.push(['dashboard-hub', (r) => { editKit(KD(r), hubCheck, 'if (imageHub() === HUB_PORT && HUB_PORT > 0) {'); }, 'dashboardHub']);
  for (const [name, edit, part] of cases.slice(15)) {
    onBranch(`kit306-${name}`, edit);
    const r = changed(['--since', 'v9.1.0']);
    assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, `image: ${SCRIPT}#${part}\nkind: minor (1 changes the image runs)\n`, name);
  }
  // a part narrowed out of the list in the same change as a change to it: the list's own change is the minor (kit-672 F4)
  const narrowed = "'cmdHub', 'cmdMachine'";
  onBranch('kit306-narrowed', (r) => { editKitAll(KD(r), [[narrowed, "'cmdMachine'"], ['function cmdHub() {\n', 'function cmdHub() {\n  // kit-306 probe\n']]); });
  const n = changed(['--since', 'v9.1.0']);
  assert.equal(n.status, 3, `narrowed: ${n.stderr}${n.stdout}`);
  assert.equal(n.stdout, `image: ${SCRIPT}#IMAGE_RUNS\nkind: minor (1 changes the image runs)\n`, 'narrowed');
});

test('box-pins changed reads the range --to names, not HEAD', () => {
  const a = onBranch('to-a', { 'cloud/gateway.mjs': append('// kit-671 probe\n') });
  const b = onBranch('to-b', (r) => execFileSync('git', ['checkout', 'v9.1.0', '--', 'cloud/gateway.mjs'], { cwd: r }), 'to-a');
  const ra = changed(['--since', 'v9.1.0', '--to', a]);
  assert.equal(ra.status, 3, ra.stderr);
  assert.equal(ra.stdout, 'image: cloud/gateway.mjs\nkind: minor (1 changes the image runs)\n');
  for (const args of [['--to', b], []]) {
    const r = changed(['--since', 'v9.1.0', ...args]);
    assert.equal(r.status, 0, `${args}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, 'kind: patch\n');
  }
});

test('box-pins changed exits 2, saying why on stderr and nothing on stdout, when it can\'t tell', () => {
  onBranch('cant-tell', { 'docs/devteam/dashboard/index.html': append('<!-- x -->\n') });
  for (const json of [[], ['--json']]) {
    const r = changed(['--since', 'v9.9.0', ...json]);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stdout, '');
    assert.match(r.stderr.split('\n')[0], /^devteam: .*--since/);
  }
  for (const args of [[], ['--since'], ['--since', 'v9.1.0', '--frob'], ['--since', 'v9.1.0', '--to'], ['--since', 'v9.1.0', 'extra'], ['--since', 'v9.1.0', 'v9.1.0']]) {
    const r = changed(args);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
    assert.equal(r.stdout, '', args.join(' '));
    assert.match(r.stderr, /^devteam: /, args.join(' '));
  }
});

test('box-pins changed --json has the shape of image-changes@1\'s fixtures, and the text renders it', () => {
  const fixture = (f) => JSON.parse(cliRead(fs.readFileSync, fs, path.join(REPO, 'test/fixtures/image-changes', f), 'utf8'));
  const since = (changedKit(), cg(['rev-parse', 'v9.1.0^{commit}']).trim());
  const cases = [
    ['json-patch', { 'docs/devteam/dashboard/index.html': append('<!-- x -->\n') }, 'patch.json', 0],
    ['json-minor', (r) => {
      fs.appendFileSync(path.join(r, 'cloud/gateway.mjs'), '// x\n');
      entryAfter("import fs from 'node:fs';\n", "import util from 'node:util';\n")(r);
      editKitAll(KD(r), [['const HUB_ACTIONS = {\n', 'const HUB_ACTIONS = {\n  // x\n'], ['function cmdHub() {\n', 'function cmdHub() {\n  // x\n']]);
    }, 'minor.json', 3],
  ];
  for (const [name, edits, fx, code] of cases) {
    const head = onBranch(name, edits);
    const j = changed(['--since', 'v9.1.0', '--json']);
    assert.equal(j.status, code, j.stderr);
    const got = JSON.parse(j.stdout);
    const want = fixture(fx);
    assert.deepEqual(shapeOf(got), shapeOf(want), name);
    for (const c of got.changes) {
      assert.deepEqual(Object.keys(c), ['file', 'part']);
      assert.equal(typeof c.file, 'string');
      assert.ok(c.part === null || typeof c.part === 'string');
    }
    assert.equal(got.v, 1);
    assert.equal(got.since, since);
    assert.equal(got.to, head);
    assert.equal(got.kind, code === 0 ? 'patch' : 'minor');
    assert.equal(got.changes.length === 0, got.kind === 'patch');
    assert.deepEqual(got.changes, sortedChanges(got.changes));
    const t = changed(['--since', 'v9.1.0']);
    assert.equal(t.status, code);
    assert.equal(t.stdout, render(got), name);
  }
  assert.deepEqual(JSON.parse(changed(['--since', 'v9.1.0', '--json']).stdout).changes, [
    { file: 'cloud/gateway.mjs', part: null }, { file: SCRIPT, part: '(rest)' }, { file: SCRIPT, part: 'HUB_ACTIONS' }, { file: SCRIPT, part: 'cmdHub' },
  ]);
  // outside the kit's own checkout it can't tell
  cg(['remote', 'set-url', 'origin', 'git@github.com:acme/not-the-kit.git']);
  try {
    const o = changed(['--since', 'v9.1.0']);
    assert.notEqual(o.status, 0); assert.notEqual(o.status, 3); assert.equal(o.stdout, '');
  } finally { cg(['remote', 'set-url', 'origin', 'git@github.com:sanctuarycomputer/devteam.git']); }
});
