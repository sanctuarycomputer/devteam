// box-pins changed: what a range of the kit changes in what the box image runs (a patch or a minor),
// its --json, and IMAGE_RUNS read against the kit's own source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, cg, changed, onBranch, REPO, SCRIPT } from './lib/machine-fixture.mjs';
import { append } from './lib/kit-1205-machine.box-pins.changed.mjs';
import { kitDecl, kitDecls, kitFns, kitInner } from './lib/kit-code.mjs';
import { editKit, kitCode, kitEntry, kitFileOf } from './lib/kit-line.mjs';
import { cliRead } from './lib/cli-source.mjs';

// IMAGE_RUNS and the kit's parts and glob readers, taken by name from this checkout's kit: the one script at the
// source; in the package its modules, where load-time values are set in init() (lib/state.mjs)
const KD = path.join(REPO, 'docs/devteam');
const packaged = kitEntry(KD) !== path.join(KD, 'scripts/devteam.mjs');

const partsLib = kitFns(KD, ['fileParts', 'partLeaves'], {}, ['PART_NAME', 'touchPath', 'touchPart', 'PART_MARK', 'PART_MARK_LINE', 'isMarkdown', 'hasDecls', 'partMark', 'PART_DECL', 'PART_COMMENT', 'headingSlug']);

const globsLib = kitFns(KD, ['pathMatches'], {}, ['escRe', 'hasWild', 'unbalanced', 'globCache', 'globToRegex', 'trimSlash', 'staticPrefix', 'matcherCache', 'globMatcher']);

// the list, and the source above it (its comment) in the script that declares it
function imageRunsFromSource() {
  const { file, text } = kitDecl(KD, 'IMAGE_RUNS');
  const src = cliRead(fs.readFileSync, fs, path.join(KD, file), 'utf8');
  const at = src.search(/^(?:export )?const IMAGE_RUNS = \{/m);
  return { list: new Function(`return ${text.replace(/^const IMAGE_RUNS = /, '')}`)(), above: src.slice(0, at).replace(/\n$/, '') };
}
// each script's parts, by its path as the image names it; in the package not the launcher's, which holds none (a read
// of the checkout's devteam.mjs there answers with the single file's text)
// the scripts whose parts box-pins reads: the one script at the source; every module and the entry in the package
const kitParts = () => kitCode(KD).filter((f) => (packaged ? f !== 'scripts/devteam.mjs' : f === 'scripts/devteam.mjs')).map((f) => partsLib.fileParts(cliRead(fs.readFileSync, fs, path.join(KD, f), 'utf8'), `docs/devteam/${f}`));
// the script that holds this text
const partsOf = (text) => { const f = kitFileOf(KD, text); return partsLib.fileParts(cliRead(fs.readFileSync, fs, f, 'utf8'), `docs/devteam/${path.relative(KD, f)}`); };
// the COMMANDS table and its groups
const commandTable = () => kitDecls(KD, [/^COMMANDS(?:_[A-Z]+)?$/]);

// an edit to the kit's code, by text, in the script that holds it (onBranch's repo given)
const kitAfter = (anchor, add) => (r) => { editKit(path.join(r, 'docs/devteam'), anchor, `${anchor}${add}`); };
// files by path, then the kit's code
const withKit = (files, kit) => (r) => { for (const [f, fn] of Object.entries(files)) { const p = path.join(r, f); fs.writeFileSync(p, fn(fs.existsSync(p) ? cliRead(fs.readFileSync, fs, p, 'utf8') : '')); } kit(r); };
// a load-time value: its own part in the single file; in the package set in init(), which box-pins counts as the
// rest, a minor still (kit-1746 A9). The same for an edit to the COMMANDS table (kit-1746's false minors)
const atLoad = (name) => (packaged ? '(rest)' : name);
// a page of the dashboard, which the image doesn't run: the single file's page; in the package the dashboard app's
// first file under src/ outside src/shared (IMAGE_RUNS has apps/dashboard/src/shared/**)
const tracked = (dir) => execFileSync('git', ['ls-files', dir], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean).sort();
const DASH_PAGE = packaged ? tracked('apps/dashboard/src').find((f) => !f.startsWith('apps/dashboard/src/shared/')) : 'docs/devteam/dashboard/index.html';
// the hub's page, which the image serves: the single file's hub.html; in the package a file of the hub app
const HUB_PAGE = packaged ? tracked('apps/hub/src')[0] : 'docs/devteam/dashboard/hub.html';
const probeLine = (f) => (f.endsWith('.html') ? '<!-- kit-671 probe -->\n' : '/* kit-671 probe */\n');

test('box-pins changed: dashboards, process docs, an unlisted declaration and a new command are a patch', () => {
  // a new command's handler is one the table's script has in scope on both layouts
  const command = kitAfter('  dashboard: cmdDashboard,', " 'kit-671-probe': cmdDashboard,");
  onBranch('patch', withKit({
    [DASH_PAGE]: append(probeLine(DASH_PAGE)),
    'docs/devteam/process/supervisor.md': append('\nkit-671 probe.\n'),
  }, (r) => { kitAfter('function cmdTimeline() {\n', '  // kit-671 probe\n')(r); if (!packaged) command(r); }));
  const r = changed(['--since', 'v9.1.0']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.equal(r.stdout, 'kind: patch\n');
  if (!packaged) return;
  // in the package the table is set in init(): the new command is the rest's, a minor (kit-1746's false minors)
  onBranch('patch-command', command);
  const c = changed(['--since', 'v9.1.0']);
  assert.equal(c.status, 3, c.stderr + c.stdout);
  assert.equal(c.stdout, `image: ${SCRIPT}#(rest)\nkind: minor (1 changes the image runs)\n`);
});

test('box-pins changed names each change to what the image runs, alone, and exits 3', () => {
  const cases = [
    ['gateway', { 'cloud/gateway.mjs': append('// kit-671 probe\n') }, ['cloud/gateway.mjs']],
    ['dockerfile', { 'cloud/Dockerfile': append('# kit-671 probe\n') }, ['cloud/Dockerfile']],
    ['hub-page', { [HUB_PAGE]: append(probeLine(HUB_PAGE)) }, [HUB_PAGE]],
    ['operator', { 'docs/devteam/process/operator.md': append('\nkit-671 probe.\n') }, ['docs/devteam/process/operator.md']],
    ['cmd-hub', kitAfter('function cmdHub() {\n', '  // kit-671 probe\n'), [`${SCRIPT}#cmdHub`]],
    // an import in the kit's entry, which every command runs: the single file's rest; the package's cli.mjs
    ['import', (r) => { const e = kitEntry(path.join(r, 'docs/devteam')); fs.writeFileSync(e, after("import fs from 'node:fs';\n", "import util from 'node:util';\n")(cliRead(fs.readFileSync, fs, e, 'utf8'))); }, [`${SCRIPT}#(rest)`]],
    ['home-at', kitAfter('homeAt = (() => {\n', '  // kit-671 probe\n'), [`${SCRIPT}#${atLoad('homeAt')}`]],
    ['proof', kitAfter('function dashboardProofProblem(proof, signed, now = Date.now()) {\n', '  // kit-671 probe\n'), [`${SCRIPT}#dashboardProofProblem`]],
    ['reads', kitAfter("'sensor series', 'peek'", ", 'kit-671-probe'"), [`${SCRIPT}#OPERATOR_READS`]],
    ['subcommanded', kitAfter("'sensor', 'settings', 'unread'", ", 'kit-671-probe'"), [`${SCRIPT}#OPERATOR_SUBCOMMANDED`]],
    ['rename', (r) => execFileSync('git', ['mv', 'cloud/gateway.mjs', 'cloud/gw.mjs'], { cwd: r }), ['cloud/gateway.mjs', 'cloud/gw.mjs']],
    ['in-region', kitAfter('/* box start */\n', 'const kit671Probe = 1;\n'), [`${SCRIPT}#box`]],
  ];
  for (const [name, edits, want] of cases) {
    onBranch(`minor-${name}`, edits);
    const r = changed(['--since', 'v9.1.0']);
    assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, `${want.map((w) => `image: ${w}\n`).join('')}kind: minor (${want.length} changes the image runs)\n`, name);
  }
  // parts only the --since side has (a declaration gone, from a listed region or a listed name), read backwards
  for (const [name, want] of [['in-region', `${SCRIPT}#box`], ['cmd-hub', `${SCRIPT}#cmdHub`]]) {
    cg(['checkout', '-q', `minor-${name}`]);
    const r = changed(['--since', `minor-${name}`, '--to', 'v9.1.0']);
    assert.equal(r.status, 3, `${name} backwards: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, `image: ${want}\nkind: minor (1 changes the image runs)\n`);
  }
  // a region's own rest is that region's, never the file's: an unlisted region's is a patch, a listed one's its name.
  // In the package a module's region's rest is the module's rest, a minor (kit-1746 A11)
  onBranch('region-rest', kitAfter('/* term-server start */\n', 'void 0;\n'));
  const rr = changed(['--since', 'v9.1.0']);
  assert.equal(rr.status, packaged ? 3 : 0, rr.stderr + rr.stdout);
  if (packaged) assert.equal(rr.stdout, `image: ${SCRIPT}#(rest)\nkind: minor (1 changes the image runs)\n`);
  onBranch('box-rest', kitAfter('/* box start */\n', 'void 0;\n'));
  const br = changed(['--since', 'v9.1.0']);
  assert.equal(br.status, 3, br.stderr);
  assert.equal(br.stdout, `image: ${SCRIPT}#box\nkind: minor (1 changes the image runs)\n`);
});

test('box-pins changed reads a change to each part the image relies on as a minor (kit-306) (part 1 of 2: the first 15 parts)', () => {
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
  cases.push(['dashboard-hub', (r) => { editKit(path.join(r, 'docs/devteam'), hubCheck, 'if (imageHub() === HUB_PORT && HUB_PORT > 0) {'); }, 'dashboardHub']);
  for (const [name, edit, part] of cases.slice(0, 15)) {
    onBranch(`kit306-${name}`, edit);
    const r = changed(['--since', 'v9.1.0']);
    assert.equal(r.status, 3, `${name}: ${r.stderr}${r.stdout}`);
    assert.equal(r.stdout, `image: ${SCRIPT}#${part}\nkind: minor (1 changes the image runs)\n`, name);
  }
});

test('every devteam.mjs command cloud/Dockerfile runs is a command of the kit (kit-306)', () => {
  const dockerfile = cliRead(fs.readFileSync, fs, path.join(REPO, 'cloud', 'Dockerfile'), 'utf8');
  const lines = dockerfile.split('\n').filter((l) => !/^\s*#/.test(l));
  const ran = new Set();
  // the kit's script, or in the package the image's link to its entry (/opt/devteam/cli.mjs), its command on the same line
  for (const m of lines.join('\n').matchAll(/(?:scripts\/devteam\.mjs|\/opt\/devteam\/cli\.mjs)[ \t]+([a-z][a-z-]*)/g)) ran.add(m[1]);
  assert.deepEqual([...ran].sort(), ['dashboard', 'hub', 'machine', 'operator-thread', 'package', 'recover', 'settings']);
  const table = commandTable();
  for (const c of ran) assert.ok(new RegExp(`(?:^|[\\s,{])(?:'${c}'|${c}):`).test(table), `COMMANDS has ${c}`);
});

test('IMAGE_RUNS lists every machineWide handler, the guards, and only parts and files that exist', () => {
  const { list } = imageRunsFromSource();
  assert.equal(list.script, SCRIPT);
  const listed = new Set(list.parts);
  const wide = kitInner(KD, 'machineWide').text.split('\n')[0];
  const commands = [...new Set([...[...wide.matchAll(/\[([^\]]*)\]\.includes\(command\)/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])), ...[...wide.matchAll(/command === '([^']+)'/g)].map((m) => m[1])])];
  assert.deepEqual(commands.sort(), ['box-pins', 'hub', 'machine', 'operator-thread', 'recover']);
  const table = commandTable();
  const handlers = commands.map((c) => { const m = new RegExp(`(?:^|[\\s,{])(?:'${c}'|${c.includes('-') ? `'${c}'` : c}): (\\w+)`).exec(table); assert.ok(m, `COMMANDS has ${c}`); return m[1]; });
  assert.deepEqual(handlers.sort(), ['cmdBoxPins', 'cmdHub', 'cmdMachine', 'cmdOperatorThread', 'cmdRecover']);
  for (const h of handlers) assert.ok(listed.has(h), `${h} is in IMAGE_RUNS`);
  // the DEVTEAM_RUN guard: in a listed part; in the package in init(), whose lines box-pins counts as the rest (kit-1746)
  const GUARD = 'if (process.env.DEVTEAM_RUN && command';
  const G = partsOf(GUARD);
  const guardLine = G.lines.findIndex((l) => l.startsWith(GUARD)) + 1;
  assert.ok(guardLine > 0, 'the DEVTEAM_RUN guard');
  const guardPart = G.owner[guardLine].slice(2).replace(/#\d+$/, "").split("/").pop();
  assert.ok(listed.has(guardPart) || (packaged && guardPart === 'init'), `the guard's part ${guardPart} is in IMAGE_RUNS`);
  assert.ok(listed.has('homeAt'));
  // region dispatch: to its script's last line, the operator's guard and the dispatch inside; in the single file from
  // the line after COMMANDS' closing };, in the package (COMMANDS set in init) right after its module's imports
  const P = partsOf('/* dispatch start */');
  const disp = (P.places.get('dispatch') ?? []).filter((p) => !packaged || P.lines[p.from - 1] === '/* dispatch start */');
  assert.equal(disp.length, 1, 'one dispatch region');
  if (packaged) assert.equal(P.lines[disp[0].from - 2], '/* imports end */');
  else {
    const cmdEnd = P.places.get('COMMANDS')[0].to;
    assert.equal(P.lines[cmdEnd - 1], '};');
    assert.equal(P.lines[cmdEnd], '/* dispatch start */');
  }
  for (const s of ["else if (process.env.DEVTEAM_ROLE === 'operator'", '  const r = COMMANDS[command]();']) {
    const line = P.lines.findIndex((l) => l.startsWith(s)) + 1;
    assert.ok(line > 0, s);
    // in the package the region holds a function of its name, which owns these lines (S10)
    if (packaged) assert.match(P.owner[line], /^(?:r:dispatch|d:dispatch\/.+)$/, s);
    else assert.equal(P.owner[line], 'r:dispatch', s);
  }
  assert.equal(disp[0].to, P.n, 'the end marker is the last line');
  assert.ok(listed.has('dispatch'), 'dispatch is in IMAGE_RUNS');
  const all = kitParts();
  for (const n of list.parts) assert.equal(all.filter((p) => p.places.has(n)).length, 1, `${n} is a part of one script of the kit`);
  assert.equal(new Set(list.parts).size, list.parts.length, 'no part twice');
  const tracked = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const g of list.files) assert.ok(tracked.some((f) => globsLib.pathMatches(g, f)), `${g} matches a tracked file`);
});

test('IMAGE_RUNS: the three kinds under the rule, with the parts the design names; usage names changed', () => {
  const { list, above } = imageRunsFromSource();
  // kit-987: in the tree the hub is the hub app, and the image serves it and the code it shares (apps@1 Serving)
  assert.deepEqual(list.files, ['cloud/**', 'apps/hub/**', 'apps/dashboard/src/shared/**', 'docs/devteam/process/operator.md']);
  const named = ['gatewaySigned', 'termSigned', 'dashboardProofProblem', 'paneSigned', 'ownerSettingSigned', 'paneProofProblem', 'ownerSettingProofProblem', 'OPERATOR_READS', 'OPERATOR_SUBCOMMANDED',
    'homeAt', 'realPathMade', 'startHub', 'HUB_ACTIONS', 'probeHello', 'recoverMachine', 'projectKit', 'box', 'box-memory', 'readPins', 'imageHub',
    'dispatch', 'factsSaveAtExit', 'usageCache', 'cmdPrompt', 'cmdSettings', 'tmuxSession', 'supervisorPaneFile', 'supervisorPaneMark', 'recordSupervisorPane', 'SUPERVISOR_UP_FILE', 'writeSupervisorUp',
    'noteSupervisorFromTick', 'noteSupervisorSelf', 'recoverOne', 'registerOnMachine', 'machineRepoDir', 'dashboardHub', 'HUB_PORT', 'PORT_BASE', 'PORT_RANGE', 'rememberSupervisorPane', 'markUpgradedPane', 'markedPane', 'parseArgs', 'command', 'IMAGE_RUNS', 'imageChanges', 'parts', 'globs'];
  for (const n of named) assert.ok(list.parts.includes(n), `${n} is listed`);
  // a dashboard is the project's own, its hub check the only crossing (dashboardHub); the table is no crossing, the dispatch after it is
  assert.ok(!list.parts.includes('cmdDashboard'));
  assert.ok(!list.parts.includes('COMMANDS'));
  const before = above.split('\n');
  let i = before.length - 1;
  const comment = [];
  while (i >= 0 && /^\/\//.test(before[i])) comment.unshift(before[i--]);
  const rule = comment.map((l) => l.replace(/^\/\/ ?/, '')).join(' ');
  assert.match(rule, /box image runs[\s\S]*relies on/);
  assert.match(rule, /new image command adds its parts here/);
  assert.match(rule, /bumps a crossing's version is a minor/);
  assert.match(kitDecl(KD, 'BOX_PINS_USAGE').text, /^const BOX_PINS_USAGE = '[^\n]*changed --since <ref> \[--to <ref>\] \[--smoke\] \[--json\]/);
});
