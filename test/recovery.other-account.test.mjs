// A worker or planner stopped at Claude Code's "This session belongs to another account" dialog
// (kit-1486): seen as its own finding, never typed into, and brought back fresh on its worktree by
// accounts-tick without anyone answering the dialog; a relaunch, a limit restart, a login-changed
// continue or a wake starts fresh when the conversation began under another account. Stand-in
// agents and cswap throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasTmux, json, until, write } from './lib/kit.mjs';
import { findings, fixture, MENU, OFF, ROOM, supervisorPane, UNDER } from './lib/recovery-fixture.mjs';
import { ageHeld, heldFor, idleOut, setting, waiting } from './lib/kit-1205-suspend-idle-sessions.mjs';
import { cliRead } from './lib/cli-source.mjs';

const RULE = '─'.repeat(60);
const BOX = ['', RULE, '> ', RULE, '  ⏵⏵ bypass permissions on'];
// The dialog as Claude Code draws it: a heading, who started the session and who is logged in, its choices, no input box.
const DIALOG = [RULE, ' This session belongs to another account', '', ' Started as    a@x', ' Logged in as  b@x', '', ' ❯ 1. Continue this session as b@x', '   2. Change login', '   3. Exit Claude Code', '', ' Enter to confirm · Esc to cancel'];
// The same dialog in a box, with "Using" for the login, no numbers, and a footer that reads like a busy pane's.
const BOXED = ['╭' + '─'.repeat(58) + '╮', '│ This session belongs to another account                  │', '│                                                          │', '│ Started as  a@x                                          │', '│ Using       b@x                                          │', '│                                                          │', '│ ❯ Continue this session as b@x                           │', '│   Change login                                           │', '│   Exit Claude Code                                       │', '╰' + '─'.repeat(58) + '╯', ' Enter to select · Esc to cancel'];
// The notice a line typed into such a session gets: nothing was sent, and the input box is back.
const NOTICE = ['> carry on', '  ⎿  This session belongs to another account, so nothing was sent. Send a message to choose which account to use.', ...BOX];
// An agent's own output with the words, idle at its input box after it: no dialog.
const PROSE = ['⏺ The ticket says a pane showing This session belongs to another account (Started as / Logged in as) is seen.', ...BOX];
// the dialog's lines as an agent's indented reply, with its choices, then the input box
const QUOTED = ['⏺ The dialog reads:', '', '  This session belongs to another account', '  Started as    a@x', '  Using         b@x', '  ❯ 1. Continue this session as b@x', '    2. Change login', ...BOX];
// the notice's words as a tool's output, then the agent's reply under it
const TOOL = ['⏺ Bash(echo the notice)', '  ⎿  This session belongs to another account, so nothing was sent.', '', '⏺ Printed it.', ...BOX];
// the notice's words quoted in an agent's reply, as its last line, above the input box
const NQUOTED = ['> what did it say?', '', '⏺ The pane said:', '  This session belongs to another account, so nothing was sent.', ...BOX];
// the same under the reply's own ⎿, as its last line
const NTOOL = ['⏺ Bash(cat notice.txt)', '  ⎿  This session belongs to another account, so nothing was sent.', ...BOX];
// Claude Code after cswap switched the login under a session waiting on its limit
const LOGIN = ['  ⎿  Automatic continue stopped · your login changed or ended · send a prompt to continue', ...BOX];

const cswap = (F, extra = {}) => ({ DEVTEAM_CSWAP: F.cswap, ...extra });
const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();
// a worker whose last line is two hours old: past stale_after_minutes
const quietWorker = (F, id) => { F.worker(id, { started: false }); F.logLine(id, { type: 'phase', from: null, to: 'build' }, hoursAgo(2)); };
const calls = (F, name) => { const f = path.join(F.root, '.worktrees', name, '.claude-calls'); return fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8').trim().split('\n').filter(Boolean) : []; };
const record = (F, name) => path.join(F.root, 'docs/devteam/run/session-account', `${name}.json`);
const began = (F, name, account) => write(record(F, name), JSON.stringify({ account, at: hoursAgo(1) }));
const on = (email) => ({ ...ROOM, accounts: [{ ...ROOM.accounts[0], email }] });
const acts = (F) => json(F.run(['log', '--type', 'act', '--json']).stdout).map((a) => a.what);
const drawn = (panes, re = /another account|login changed|limit/) => until(() => panes.every((p) => re.test(p.shows())), 'the panes drawn');

test('A1: the dialog, boxed or not, and the notice raise other-account, not stale-worker or blocked-prompt; the words in an agent\'s own reply or a tool\'s output do not', { skip: !hasTmux }, async () => {
  const F = fixture('oa-seen');
  try {
    const ids = ['demo-70-dlg', 'demo-71-box', 'demo-72-note', 'demo-73-prose', 'demo-74-quoted', 'demo-75-tool', 'demo-68-nquoted', 'demo-69-ntool'];
    for (const id of ids) quietWorker(F, id);
    F.planner('p76');
    const panes = [DIALOG, BOXED, NOTICE, PROSE, QUOTED, TOOL, NQUOTED, NTOOL].map((shown, i) => F.agent(ids[i], shown));
    panes.push(F.agent('plan-p76', DIALOG));
    await drawn(panes);
    const f = findings(F);
    const of = (kind, subject) => f.some((x) => x.kind === kind && x.subject === subject);
    for (const id of ['demo-70-dlg', 'demo-71-box', 'demo-72-note', 'plan-p76']) {
      assert.ok(of('other-account', id), `A1: other-account for ${id}: ${JSON.stringify(f.filter((x) => x.subject === id))}`);
      assert.ok(!of('stale-worker', id) && !of('blocked-prompt', id), `A1: not stale-worker or blocked-prompt for ${id}`);
    }
    assert.match(f.find((x) => x.kind === 'other-account' && x.subject === 'demo-70-dlg').detail, /belongs to another account/);
    for (const id of ['demo-73-prose', 'demo-74-quoted', 'demo-75-tool', 'demo-68-nquoted', 'demo-69-ntool']) assert.ok(!of('other-account', id) && of('stale-worker', id), `A1: ${id}'s words are no dialog; that quiet worker is stale as before`);
  } finally { F.done(); }
});

test('A2: a line sent to a session at the notice or the dialog is not typed, nor flushed later; the dialog is never a menu card; an idle pane quoting the words is typed into as before', { skip: !hasTmux }, async () => {
  const F = fixture('oa-type');
  try {
    for (const id of ['demo-77-note', 'demo-78-dlg', 'demo-79-prose']) F.worker(id);
    const note = F.agent('demo-77-note', NOTICE);
    const dlg = F.agent('demo-78-dlg', BOXED);
    const prose = F.agent('demo-79-prose', QUOTED);
    await drawn([note, dlg, prose]);
    for (const id of ['demo-77-note', 'demo-78-dlg', 'demo-79-prose']) F.run(['send', id, 'the ruling']);
    await until(() => prose.keys().includes('the ruling'), 'the quoting pane typed into, as any idle pane is');
    assert.equal(note.keys(), '', 'A2: nothing typed into the notice pane');
    assert.equal(dlg.keys(), '', 'A2: nothing typed into the dialog');
    findings(F); // the supervisor's look at each pane, which flushes a held line into a pane that is ready
    assert.equal(note.keys() + dlg.keys(), '', 'A2: nothing flushed into either later');
    const sup = supervisorPane(F, DIALOG);
    await drawn([sup]);
    const q = json(F.run(['pane', 'question', '--json'], { DEVTEAM_SUPERVISOR: `=${F.session}:sup-pane` }).stdout);
    assert.equal(q.ask?.kind, 'dialog', `A2: a dialog answered at the terminal, never a menu card: ${JSON.stringify(q.ask?.kind)}`);
  } finally { F.done(); }
});

test('A3: accounts-tick starts a session at the dialog fresh on its worktree, one a tick, no key to the dialog; never without cswap, a split window, and once', { skip: !hasTmux }, async () => {
  const F = fixture('oa-fresh');
  try {
    F.worker('demo-80-dlg');
    F.planner('p81');
    F.worker('demo-82-split');
    const w = F.agent('demo-80-dlg', DIALOG);
    const p = F.agent('plan-p81', NOTICE);
    const s = F.agent('demo-82-split', DIALOG);
    execFileSync('tmux', ['split-window', '-d', '-t', `=${F.session}:demo-82-split`, 'sleep 600']);
    await drawn([w, p, s]);
    F.tick(OFF);
    assert.equal(F.tick(OFF), '', 'A3: no cswap: nothing restarted');
    // a line held for the dialog's pane, old enough to be typed into any pane not asking
    F.run(['send', 'demo-80-dlg', 'the held word']);
    assert.equal(heldFor(F, 'demo-80-dlg').length, 1, 'held for the dialog');
    ageHeld(F, 'demo-80-dlg', 5 * 60000);
    F.tick(cswap(F));
    let said = '';
    for (let i = 0; i < 2; i++) {
      const one = F.tick(cswap(F));
      said += one;
      // the tick that started it fresh types nothing into the window whose agent is coming up
      if (/started demo-80-dlg fresh/.test(one)) assert.ok(heldFor(F, 'demo-80-dlg').length === 1 && !w.shows().includes('the held word') && !execFileSync('tmux', ['capture-pane', '-p', '-t', `=${F.session}:demo-80-dlg`], { encoding: 'utf8' }).includes('the held word'), 'A3: no held line typed into the window just started fresh');
    }
    assert.match(said, /started demo-80-dlg fresh/, 'A3: said');
    assert.match(said, /started plan-p81 fresh/, 'A3: the planner too, on the next tick');
    await until(() => calls(F, 'demo-80-dlg').length === 1 && calls(F, 'plan-p81').length === 1, 'both agents started');
    assert.match(calls(F, 'demo-80-dlg')[0], /^worker\|--settings \S+ --dangerously-skip-permissions /, 'A3: agent_command, a fresh start');
    assert.doesNotMatch(calls(F, 'demo-80-dlg')[0], /--continue|--resume/, 'A3: not resumed');
    assert.match(calls(F, 'plan-p81')[0], /^planner\|/);
    assert.deepEqual(F.relaunched(), [], 'A3: resume_command never ran');
    assert.equal(w.keys() + p.keys() + s.keys(), '', 'A3: no key reached any old pane');
    assert.deepEqual(calls(F, 'demo-82-split'), [], 'A3: a split window is left alone');
    assert.ok(acts(F).some((x) => /^made worker demo-80-dlg in \S+, started fresh: /.test(x)), `A3: made, fresh: ${acts(F).join(' / ')}`);
    assert.ok(acts(F).some((x) => /^made planner plan-p81 in \S+, started fresh: /.test(x)), 'A3: the planner made fresh');
    const obs = json(F.run(['log', '--type', 'observation', '--json']).stdout);
    assert.ok(obs.some((o) => o.kind === 'other-account-restarted' && o.subject === 'demo-80-dlg'), 'A3: observed');
    assert.match(cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/run/prompts/demo-80-dlg.txt'), 'utf8'), /belongs to another account/, 'A3: the fresh prompt says why');
    assert.equal(json(cliRead(fs.readFileSync, fs, record(F, 'demo-80-dlg'), 'utf8')).account, 'a@x', 'A3: the account it started under');
    assert.equal(F.tick(cswap(F)), '', 'A3: once: its new agent shows no dialog');
  } finally { F.done(); }
});

test('A4: after a restart, a session whose conversation began under another account is relaunched fresh; one on this account, or with no record, is resumed', { skip: !hasTmux }, async () => {
  const F = fixture('oa-gone');
  try {
    for (const id of ['demo-90-other', 'demo-91-same', 'demo-92-none']) F.worker(id);
    began(F, 'demo-90-other', 'a@x');
    began(F, 'demo-91-same', 'b@x');
    write(F.list, JSON.stringify(on('b@x')));
    const said = F.tick({ ...UNDER(F), ...cswap(F) });
    for (const id of ['demo-90-other', 'demo-91-same', 'demo-92-none']) assert.match(said, new RegExp(`relaunched ${id}`));
    await until(() => calls(F, 'demo-90-other').length + F.relaunched().length === 3, 'all three started');
    assert.equal(calls(F, 'demo-90-other').length, 1, 'A4: demo-90-other started fresh, with agent_command');
    assert.doesNotMatch(calls(F, 'demo-90-other')[0], /--continue|--resume/, 'A4: not resumed');
    assert.deepEqual(F.relaunched().sort(), ['demo-91-same', 'demo-92-none'], 'A4: the others resumed, as today');
    assert.ok(acts(F).some((x) => /^made worker demo-90-other in \S+, started fresh: /.test(x)), 'A4: made, fresh');
    assert.ok(acts(F).some((x) => /^resumed worker demo-91-same in /.test(x)), 'A4: resumed');
    assert.equal(json(cliRead(fs.readFileSync, fs, record(F, 'demo-90-other'), 'utf8')).account, 'b@x', 'A4: its new conversation is b@x\'s');
  } finally { F.done(); }
});

test('A4b: a fresh relaunch that starts the tmux server leaves neither the account nor its why in that server\'s environment', { skip: !hasTmux }, async () => {
  const F = fixture('oa-boot');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dt-tmux-oa-'));
  // the test's own server, never the one TMUX names (the box's, when run from a pane)
  const ownEnv = { ...process.env, TMUX_TMPDIR: dir };
  delete ownEnv.TMUX;
  delete ownEnv.TMUX_PANE;
  const own = { encoding: 'utf8', env: ownEnv };
  try {
    F.worker('demo-97-boot');
    began(F, 'demo-97-boot', 'a@x');
    write(F.list, JSON.stringify(on('b@x')));
    assert.match(F.tick({ ...UNDER(F), ...cswap(F), TMUX_TMPDIR: dir }), /relaunched demo-97-boot: its window was gone; started fresh/);
    assert.ok(acts(F).some((x) => /^made worker demo-97-boot in \S+, started fresh: /.test(x)), 'A4b: made, fresh');
    assert.equal(spawnSync('tmux', ['has-session', '-t', `=${F.session}`], own).status, 0, 'the server the relaunch started is up');
    for (const v of ['DEVTEAM_ACCOUNT_NOW', 'DEVTEAM_FRESH_WHY']) {
      const shown = spawnSync('tmux', ['show-environment', '-g', v], own);
      if (shown.status === 0) assert.doesNotMatch(shown.stdout, new RegExp(`^${v}=`, 'm'), `A4b: the server's environment has no ${v}`);
      else assert.match(shown.stderr, /unknown variable/, `the server answered, without ${v}: ${shown.stderr}`);
    }
  } finally {
    spawnSync('tmux', ['kill-server'], own);
    fs.rmSync(dir, { recursive: true, force: true });
    F.done();
  }
});

test('A5: a limit stop or a login-changed stop on a conversation begun under another account starts fresh at once, nothing typed; on the same account, as today', { skip: !hasTmux }, async () => {
  const F = fixture('oa-limit');
  try {
    for (const id of ['demo-93-limit', 'demo-94-login', 'demo-95-same']) F.worker(id);
    began(F, 'demo-93-limit', 'a@x');
    began(F, 'demo-94-login', 'a@x');
    began(F, 'demo-95-same', 'b@x');
    const limit = F.agent('demo-93-limit', [MENU[0], '> ']);
    const login = F.agent('demo-94-login', LOGIN);
    const same = F.agent('demo-95-same', [MENU[0], '> ']);
    await drawn([limit, login, same]);
    write(F.list, JSON.stringify(on('b@x')));
    F.tick(cswap(F));
    let said = '';
    for (let i = 0; i < 3; i++) said += F.tick(cswap(F));
    // each back one way or the other: fresh (its own .claude-calls), resumed (resume_command), or typed into
    await until(() => F.relaunched().includes('demo-95-same'), 'the same-account one back');
    await until(() => calls(F, 'demo-93-limit').length || F.relaunched().includes('demo-93-limit'), 'the limit stop back');
    assert.equal(calls(F, 'demo-93-limit').length, 1, 'A5: the limit stop started fresh');
    await until(() => calls(F, 'demo-94-login').length || login.keys() !== '', 'the login-changed stop back');
    assert.equal(calls(F, 'demo-94-login').length, 1, 'A5: the login-changed stop started fresh');
    assert.equal(limit.keys() + login.keys(), '', 'A5: nothing typed into either');
    assert.deepEqual(F.relaunched(), ['demo-95-same'], 'A5: the same account resumed, as today');
    assert.match(said, /started demo-93-limit fresh/);
  } finally { F.done(); }
});

test('A6: a suspended session woken for a held line starts fresh when its conversation began under another account', { skip: !hasTmux }, async () => {
  const F = fixture('oa-wake');
  try {
    setting(F, 60);
    waiting(F, 'demo-96-wake');
    began(F, 'demo-96-wake', 'a@x');
    write(F.list, JSON.stringify(on('b@x')));
    const tick = () => F.tick({ ...UNDER(F), ...cswap(F), DEVTEAM_SUSPEND_IDLE_MS: '2000' });
    idleOut();
    tick();
    assert.ok(!F.windows().includes('demo-96-wake'), 'suspended');
    F.run(['send', 'demo-96-wake', 'the word: go ahead', '--kind', 'ruling']);
    tick();
    await until(() => calls(F, 'demo-96-wake').length + F.relaunched().length === 1, 'woken');
    assert.equal(calls(F, 'demo-96-wake').length, 1, 'A6: woken fresh, with agent_command');
    assert.ok(acts(F).some((x) => /^made worker demo-96-wake in \S+, started fresh: /.test(x)), 'A6: made, fresh');
  } finally { F.done(); }
});
