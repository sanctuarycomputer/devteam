// The watchdog (kit-295): a supervisor that stopped ticking is nudged by the dashboard's minute tick,
// three times at most, and then the hub, hello, machine status and the metrics say so; the tick's
// metrics say when the dashboard itself stopped. Stand-in panes on this file's own tmux server,
// reached by its socket (-S) with TMUX unset: never the operator's server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasTmux, json, startDashboard, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, fixture, OFF, SID, SKIP, SUP, supervisorPane } from './lib/recovery-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

// this file's own tmux server, by its socket path; every tmux the kit runs here reaches the same one
// through the fixture's TMUX_TMPDIR, and TMUX is unset for all of it
const SOCK = path.join(process.env.TMUX_TMPDIR, `tmux-${os.userInfo().uid}`, 'default');
const own = (args) => spawnSync('env', ['-u', 'TMUX', 'tmux', '-S', SOCK, ...args], { encoding: 'utf8' });
const LINE = /^From the kit: you haven't run wait for \d+ min and goal:g-1 merge-it is owed\. Run your tick \(supervisor\.md §3\), then keep the loop\.\r$/;
// an agent idle at its prompt: an empty input box between its two rules
const IDLE = ['⏺ Done.', '─'.repeat(60), '❯ ', '─'.repeat(60), '  ⏵⏵ bypass permissions on (shift+tab to cycle)'];
const run = (F) => path.join(F.root, 'docs/devteam/run');
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
// a check (run/wait-since, as a wait's return writes it) min minutes ago, and a goal's move owed
const waited = (F, min) => write(path.join(run(F), 'wait-since'), `${Date.now() - min * 60000}\n`);
const MOVE = { subject: 'goal:g-1', move: 'merge-it', words: 'merge it', holder: 'supervisor', ref: null, title: 'g-1', since: ago(120), command: null, covered_by: [], quiet: null, via: null, flag: null, rung: 0 };
const owe = (F) => write(path.join(run(F), 'cache/next-moves.json'), JSON.stringify({ next_move: 1, at: new Date().toISOString(), moves: [MOVE] }));
const readRun = (F, n) => { try { return json(cliRead(fs.readFileSync, fs, path.join(run(F), n), 'utf8')); } catch { return null; } };
const quiet = (F) => readRun(F, 'accounts.json')?.supervisor_quiet ?? null;
// the watchdog's spacing, as a test moves time: the last look and the last line a tick_minutes back
const later = (F, min = 16) => {
  const a = readRun(F, 'accounts.json');
  if (a?.supervisor_quiet) write(path.join(run(F), 'accounts.json'), JSON.stringify({ ...a, supervisor_quiet: { ...a.supervisor_quiet, at: ago(min) } }));
  if (readRun(F, 'watchdog.json')) write(path.join(run(F), 'watchdog.json'), JSON.stringify({ last_at: ago(min) }));
};
// a fresh start: no look, no line
const clean = (F) => { for (const n of ['accounts.json', 'watchdog.json']) fs.rmSync(path.join(run(F), n), { force: true }); };
// typed lines: each ends in the Enter that sent it
const typed = (pane) => pane.keys().split('\n').filter(Boolean).join('').split(/(?<=\r)/).filter(Boolean);
// metrics writes the moves cache from the log (no goal here): a test that owes a move writes it again after
const metricsOf = (F) => json(F.run(['metrics', '--json']).stdout);
const helloOf = (F) => json(F.run(['hello', '--json', '--no-kit'], { DEVTEAM_ROLE: '' }).stdout);
const tickOff = (F) => F.tick(OFF);
// up to ms for f to hold, then its last reading, true or not: the check's own assertion follows
const within = async (ms, f) => { const end = Date.now() + ms; let v; while (!(v = f()) && Date.now() < end) await new Promise((r) => setTimeout(r, 100)); return v; };
async function idlePane(F, shown = IDLE) {
  const pane = supervisorPane(F, shown);
  await until(() => pane.shows().includes(shown[shown.length - 1].trim().slice(0, 12)), 'the pane');
  // read through the file's own socket, TMUX unset
  assert.match(own(['capture-pane', '-p', '-t', `=${F.session}:sup-pane`]).stdout, new RegExp(shown[0].slice(0, 6).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  return pane;
}

test('next-moves A22: a supervisor with no check for twice tick_minutes and a move owed gets one line in its idle pane, at most once per tick_minutes; after the third look supervisor-quiet, in plain words to the owner and with recover --nudge to the operator; a check clears it', { skip: !hasTmux, timeout: 240000 }, async () => {
  const F = fixture('wd-nudge');
  try {
    const pane = await idlePane(F);
    owe(F);
    waited(F, 29);
    tickOff(F);
    assert.equal(pane.keys(), '', 'under twice tick_minutes: nothing');
    waited(F, 31);
    tickOff(F);
    await until(() => typed(pane).length === 1, 'the first nudge');
    assert.match(typed(pane)[0], LINE);
    assert.ok(readRun(F, 'watchdog.json')?.last_at, 'its time in run/watchdog.json');
    assert.equal(quiet(F)?.looks, 1);
    tickOff(F);
    assert.equal(typed(pane).length, 1, 'not again inside tick_minutes');
    later(F);
    tickOff(F);
    await until(() => typed(pane).length === 2, 'the second nudge');
    assert.equal(metricsOf(F).findings.find((x) => x.kind === 'supervisor-quiet'), undefined, 'two looks: not yet');
    owe(F);
    later(F);
    tickOff(F);
    await until(() => typed(pane).length === 3, 'the third nudge');
    assert.equal(quiet(F)?.looks, 3, `supervisor-quiet in accounts.json: ${JSON.stringify(quiet(F))}`);
    // the finding: high, with the operator's command
    const f = metricsOf(F).findings.find((x) => x.kind === 'supervisor-quiet');
    assert.equal(f?.severity, 'high');
    assert.match(f.suggestion, /recover --nudge/);
    // hello: the hub's state and its plain words, with no command anywhere in it
    const h = helloOf(F);
    assert.equal(h.pulse.state, 'stalled');
    assert.match(h.pulse.attention[0] ?? '', /^The supervisor hasn't moved for \d+ (min|h)\.$/, JSON.stringify(h.pulse.attention));
    assert.equal(h.pulse.attention.length, 1, `only the watchdog's line: ${JSON.stringify(h.pulse.attention)}`);
    // every word but the root, which is the fixture's temp path
    const text = JSON.stringify({ ...h, root: null });
    for (const cmd of [/recover/, /devteam\.mjs/, /--[a-z]/, /\btmux\b/]) assert.doesNotMatch(text, cmd, 'no command in hello --json');
    // machine status: the operator's surface carries the command
    const m = F.run(['machine', 'status'], { DEVTEAM_ROLE: '' });
    assert.match(m.stdout, /machine: supervisor quiet in .*recover --nudge/, m.stdout + m.stderr);
    // a check clears it at once, and the next minute's tick ends the looks
    waited(F, 0);
    assert.equal(metricsOf(F).findings.find((x) => x.kind === 'supervisor-quiet'), undefined, 'the finding is gone');
    assert.ok(!helloOf(F).pulse.attention.some((x) => /^The supervisor hasn't moved/.test(x)), 'hello no longer says it');
    tickOff(F);
    assert.equal(quiet(F), null, 'the looks end');
  } finally { F.done(); }
});

test('next-moves A22: nothing is typed into a pane at work, in a dialog, at a usage limit, on a half-typed line, during a move, under another tick\'s lock, or into a pane outside the main checkout; a supervisor adopted in place gets the line', { skip: !hasTmux, timeout: 240000 }, async (t) => {
  const F = fixture('wd-never');
  // no key reached the pane and no line counted (a moment for one in flight to land)
  // (k0: the keys the pane had before this subtest, when one pane serves several)
  const none = async (pane, what, k0 = '') => { await new Promise((r) => setTimeout(r, 500)); assert.equal(quiet(F)?.nudged ?? 0, 0, `${what}: nothing counted`); assert.equal(pane.keys().slice(k0.length), '', what); };
  try {
    owe(F);
    const cases = [
      ['at work (a wait in the foreground)', ['⏺ Bash(node docs/devteam/scripts/devteam.mjs wait)', '✻ Running… (esc to interrupt)', '─'.repeat(60), '❯ ', '─'.repeat(60)]],
      ['a dialog', ['Do you want to proceed?', '❯ 1. Yes', '  2. No', 'Esc to cancel']],
      ['a usage limit', ["⎿ You've hit your weekly limit · resets Nov 12 at 12am", '─'.repeat(60), '❯ ', '─'.repeat(60)]],
      ['a half-typed line', ['⏺ Done.', '─'.repeat(60), '❯ fix the te', '─'.repeat(60)]],
    ];
    for (const [what, shown] of cases) {
      await t.test(what, async () => {
        own(['kill-window', '-t', `=${F.session}:sup-pane`]);
        clean(F);
        const pane = await idlePane(F, shown);
        waited(F, 40);
        tickOff(F);
        await none(pane, what);
        if (what === 'a dialog') {
          // a look that typed nothing still counts, once a tick_minutes: a second tick inside it adds none
          assert.equal(quiet(F)?.looks, 1, 'a dialog: the look counts');
          tickOff(F);
          assert.equal(quiet(F)?.looks, 1, 'a dialog: not again inside tick_minutes');
        }
      });
    }
    // the pane recorded as the supervisor's, idle, but a worker's agent in its worktree
    await t.test("a worker's pane recorded as the supervisor's", async () => {
      own(['kill-window', '-t', `=${F.session}:sup-pane`]);
      clean(F);
      const pane = supervisorPane(F, IDLE, { cwd: path.join(F.root, '.worktrees', 'kit-1-demo') });
      await until(() => pane.shows().includes('bypass permissions'), 'the pane');
      waited(F, 40);
      tickOff(F);
      await none(pane, "a worker's pane recorded as the supervisor's");
    });
    // a session adopted in place (README step 9): the role only on its commands, not its agent's
    // environment; main typed into its pane, and so does this
    await t.test('a supervisor adopted in place (no role on its agent): the line', async () => {
      own(['kill-window', '-t', `=${F.session}:sup-pane`]);
      clean(F);
      const pane = supervisorPane(F, IDLE, { prefix: 'env DEVTEAM_ROLE= ' });
      await until(() => pane.shows().includes('bypass permissions'), 'the pane');
      waited(F, 40);
      tickOff(F);
      await until(() => typed(pane).length === 1, 'an adopted supervisor: the line');
    });
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const pane = await idlePane(F);
    await t.test('under another tick\'s lock (a second dashboard)', async () => {
      clean(F);
      waited(F, 40);
      const lock = path.join(run(F), 'watchdog.json.lock');
      fs.mkdirSync(lock);
      const k0 = pane.keys();
      try { tickOff(F); await none(pane, 'under another lock', k0); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
    });
    await t.test('during a move (a fleet drain --move: the old drain act is retired and holds nothing)', async () => {
      clean(F);
      waited(F, 40);
      const mv = F.run(['fleet', 'drain', '--move', '--owner', '--reason', 'moving'], { DEVTEAM_ROLE: '' });
      assert.equal(mv.status, 0, mv.stderr);
      // as the owner (the supervisor's fleet command is a check of its own); the moves cache as before it
      waited(F, 40);
      owe(F);
      const k0 = pane.keys();
      tickOff(F);
      await none(pane, 'during a move', k0);
    });
    await t.test('the same idle pane, the move off: the nudge', async () => {
      const un = F.run(['fleet', 'undrain', '--owner'], { DEVTEAM_ROLE: '' });
      assert.equal(un.status, 0, un.stderr);
      clean(F);
      waited(F, 40);
      owe(F);
      // and a last line an hour ahead (the clock moved back) is no reason to wait
      write(path.join(run(F), 'watchdog.json'), JSON.stringify({ last_at: new Date(Date.now() + 3600000).toISOString() }));
      const n0 = typed(pane).length;
      tickOff(F);
      await until(() => typed(pane).length === n0 + 1, 'once the move is off, the nudge');
    });
  } finally { F.done(); }
});

test('next-moves A22: recover --nudge types the line once into a running, idle supervisor, whatever its looks, and refuses a busy pane', { skip: !hasTmux, timeout: 180000 }, async () => {
  const F = fixture('wd-recover');
  try {
    const pane = await idlePane(F);
    owe(F);
    waited(F, 90);
    // a line a minute ago: the minute tick would wait; the operator's doesn't
    write(path.join(run(F), 'watchdog.json'), JSON.stringify({ last_at: ago(1) }));
    const r = F.run(['recover', '--nudge'], OFF);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^nudged the supervisor/);
    await until(() => typed(pane).length === 1, 'the line');
    assert.match(typed(pane)[0], /^From the kit: you haven't run wait for 90 min\. Run your tick \(supervisor\.md §3\), then keep the loop\.\r$/);
    assert.ok(Date.now() - Date.parse(readRun(F, 'watchdog.json').last_at) < 60000, 'its time is the last line\'s');
    tickOff(F);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(typed(pane).length, 1, 'its time is the last line\'s: the next minute types nothing');
    // plain recover says only that it is running; --nudge refuses --dry-run, and types nothing
    assert.match(F.run(['recover', '--dry-run'], OFF).stdout, /already running/);
    const dry = F.run(['recover', '--nudge', '--dry-run'], OFF);
    assert.equal(dry.status, 1);
    assert.match(dry.stdout, /^NOT nudged: recover --nudge has no --dry-run/);
    assert.equal(typed(pane).length, 1, '--dry-run types nothing');
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const busy = await idlePane(F, ['✻ Working… (esc to interrupt)', '─'.repeat(60), '❯ ', '─'.repeat(60)]);
    const no = F.run(['recover', '--nudge'], OFF);
    assert.equal(no.status, 1);
    assert.match(no.stdout, /^NOT nudged: /);
    assert.equal(busy.keys(), '');
  } finally { F.done(); }
});

test('next-moves A22: recover --nudge --restart relaunches the idle supervisor on its own conversation, as accounts-tick does after a limit stop', { skip: !hasTmux, timeout: 180000 }, async () => {
  const F = fixture('wd-restart', { resume: CLAUDE_RESUME });
  try {
    F.writeTranscript(SID, [{ type: 'user', message: { content: SUP } }, { type: 'assistant', timestamp: ago(50), message: { content: [{ type: 'text', text: 'Done.' }] } }]);
    const first = supervisorPane(F, IDLE, { args: SKIP });
    await until(() => first.shows().includes('bypass permissions'), 'the pane');
    waited(F, 5);
    const recent = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(recent.status, 1);
    assert.match(recent.stdout, /^NOT restarted: it ran wait or a tick 5 min ago/);
    waited(F, 90);
    const mv = F.run(['fleet', 'drain', '--move', '--owner', '--reason', 'moving'], { DEVTEAM_ROLE: '' });
    assert.equal(mv.status, 0, mv.stderr);
    // as the owner: the supervisor's fleet command is a check of its own
    waited(F, 90);
    const moving = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(moving.status, 1);
    assert.match(moving.stdout, /^NOT restarted: the fleet is moving/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    const un = F.run(['fleet', 'undrain', '--owner'], { DEVTEAM_ROLE: '' });
    assert.equal(un.status, 0, un.stderr);
    waited(F, 90);
    // a relaunch replaces the process: one not running as the supervisor is refused
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const other = supervisorPane(F, IDLE, { args: SKIP, prefix: 'env DEVTEAM_ROLE=worker ' });
    await until(() => other.shows().includes('bypass permissions'), 'the other pane');
    const role = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(role.status, 1);
    assert.match(role.stdout, /^NOT restarted: the process in .* is not running as the supervisor/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    // a turn running: never replaced
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const busy = supervisorPane(F, ['✻ Working… (esc to interrupt)', '─'.repeat(60), '❯ ', '─'.repeat(60)], { args: SKIP });
    await until(() => busy.shows().includes('esc to interrupt'), 'the busy pane');
    const working = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(working.status, 1);
    assert.match(working.stdout, /^NOT restarted: its pane is at work/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    assert.equal(busy.keys(), '', 'no key reaches a busy pane');
    // live work in the background, the turn over: a shell its screen shows, or a process of the
    // agent's own (a watch, a reviewer, a stdio MCP server): never replaced (final-1 F1)
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const shelled = supervisorPane(F, [...IDLE.slice(0, -1), '  ⏵⏵ bypass permissions on (shift+tab to cycle) · 1 shell'], { args: SKIP });
    await until(() => shelled.shows().includes('1 shell'), 'the pane with a shell');
    const shell = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(shell.status, 1);
    assert.match(shell.stdout, /^NOT restarted: its pane shows a background shell running; recover --nudge reminds it instead/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    // the stand-in starts a child of its own, then becomes the agent (one pid: the child stays its own)
    const parent = supervisorPane(F, IDLE, { args: SKIP, prefix: 'env DEVTEAM_ROLE=supervisor sh -c \'sleep 170 & exec "$0" "$@"\' ' });
    await until(() => parent.shows().includes('bypass permissions'), 'the pane with a child');
    const panePid = own(['display-message', '-p', '-t', `=${F.session}:sup-pane`, '#{pane_pid}']).stdout.trim();
    try {
      await until(() => spawnSync('pgrep', ['-P', panePid, '-x', 'sleep']).status === 0, 'its child');
      const kid = F.run(['recover', '--nudge', '--restart'], OFF);
      assert.equal(kid.status, 1);
      assert.match(kid.stdout, /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead/);
      assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
      assert.equal(parent.keys(), '', 'no key reaches it');
    } finally { spawnSync('pkill', ['-P', panePid, '-x', 'sleep']); }
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const pane = supervisorPane(F, IDLE, { args: SKIP });
    await until(() => pane.shows().includes('bypass permissions'), 'the pane again');
    const r = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^restarted the supervisor on its own conversation/);
    await until(() => F.claudeCalls().length === 1, 'the stand-in claude ran');
    assert.match(F.claudeCalls()[0], new RegExp(`^supervisor\\|.*--resume ${SID} --dangerously-skip-permissions `), F.claudeCalls()[0]);
    assert.ok(F.claudeCalls()[0].endsWith(' From the kit, not the owner (record nothing from this as an owner answer): you were restarted on this same conversation because nothing had ticked for a while (recover --nudge --restart). Run the tick (supervisor.md §3) now, then start wait again.'), F.claudeCalls()[0]);
    assert.equal(pane.keys(), '', 'no key reaches the old process');
    assert.match(cliRead(fs.readFileSync, fs, F.restartsFile, 'utf8'), /"supervisor"/, "the limit restart's caps");
    const logged = json(F.run(['log', '--type', 'observation', '--json']).stdout);
    assert.ok(logged.some((o) => o.kind === 'idle-restarted' && o.subject === 'supervisor'));
  } finally { F.done(); }
});

test("next-moves A22: recover's message ends with starting wait again, and supervisor.md §11 describes the watchdog", () => {
  const src = cliRead(fs.readFileSync, fs, path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const msg = /^const RECOVER_MESSAGE = '(.*)';$/m.exec(src)?.[1];
  assert.ok(msg, 'RECOVER_MESSAGE');
  assert.ok(msg.endsWith("then start wait again, until the owner stops you. A summary to the owner doesn\\'t end it."), msg.slice(-160));
  const doc = cliRead(fs.readFileSync, fs, path.join(process.cwd(), 'docs/devteam/process/supervisor.md'), 'utf8');
  const s11 = doc.slice(doc.indexOf('\n## 11. '), doc.indexOf('\n## 12. '));
  const watchdog = s11.split('\n').find((l) => l.startsWith('- The watchdog'));
  assert.ok(watchdog, '§11 has a watchdog bullet');
  for (const w of ['tick_minutes', 'three', 'run/watchdog.json', 'supervisor-quiet', '"Stalled"', 'recover --nudge', '--restart', 'run/dashboard-tick.json', 'dashboard-down']) assert.ok(watchdog.includes(w), `the bullet names ${w}`);
  assert.doesNotMatch(watchdog, /Supervisor idle|in the main checkout, running as the supervisor/, 'the bullet says what the code does');
});

test('next-moves A23: a dashboard stamp over five minutes old raises dashboard-down (high) with supervisor.md\'s respawn command; a fresh one, or none, raises nothing', { timeout: 120000 }, () => {
  const F = fixture('wd-dash');
  try {
    const down = () => metricsOf(F).findings.filter((x) => x.kind === 'dashboard-down');
    assert.deepEqual(down(), [], 'no stamp: a project that never ran a dashboard');
    write(path.join(run(F), 'dashboard-tick.json'), JSON.stringify({ at: ago(4) }));
    assert.deepEqual(down(), [], 'four minutes: nothing');
    write(path.join(run(F), 'dashboard-tick.json'), JSON.stringify({ at: ago(6) }));
    const [f] = down();
    assert.equal(f?.severity, 'high');
    const doc = cliRead(fs.readFileSync, fs, path.join(F.root, 'docs/devteam/process/supervisor.md'), 'utf8');
    const cmd = /`(tmux respawn-window -k -t "=<session>:dashboard" [^`]+)`/.exec(doc)?.[1];
    assert.ok(cmd && !cmd.includes('…'), `supervisor.md spells the command out: ${cmd}`);
    assert.ok(f.suggestion.includes(cmd.replaceAll('<session>', F.session)), f.suggestion);
    // observe-metrics records it, as it does every finding
    assert.equal(F.run(['observe-metrics'], { DEVTEAM_PROBE_BUDGET_MS: '1000' }).status, 0);
    assert.ok(json(F.run(['log', '--type', 'observation', '--json']).stdout).some((o) => o.kind === 'dashboard-down'));
    write(path.join(run(F), 'dashboard-tick.json'), JSON.stringify({ at: ago(0) }));
    assert.deepEqual(down(), [], 'fresh: nothing');
  } finally { F.done(); }
});

test('next-moves A23: a running dashboard stamps run/dashboard-tick.json each minute', { skip: !hasTmux, timeout: 120000 }, async () => {
  const F = fixture('wd-dashtick');
  const d = startDashboard(F.root, { ...F.env(OFF), DEVTEAM_ROLE: '', DEVTEAM_ACCOUNTS_MS: '300' });
  try {
    const one = await within(60000, () => readRun(F, 'dashboard-tick.json'));
    assert.ok(one, 'the dashboard wrote run/dashboard-tick.json');
    const later2 = await within(30000, () => readRun(F, 'dashboard-tick.json')?.at > one.at);
    assert.ok(later2, 'and again a minute (here 300 ms) later');
  } finally { await d.stop(); F.done(); }
});

test('next-moves: each check this ticket names is a real test of its own, never skipped or todo, and no fixture or comment names one', () => {
  const name = new RegExp(`next-moves ${'A'}\\d+:`);
  const files = ['supervisor-watchdog.test.mjs', 'hub-supervisor-idle.test.mjs'];
  const seen = new Set();
  for (const f of files) {
    const named = cliRead(fs.readFileSync, fs, path.join(path.dirname(fileURLToPath(import.meta.url)), f), 'utf8').split('\n').filter((l) => name.test(l));
    for (const l of named) {
      assert.match(l, new RegExp(`^test\\((['"])next-moves ${'A'}2[23]: .+\\1, ((CHROME|\\{ (skip: !hasTmux, )?timeout: \\d+ \\}), )?(async )?\\(t?\\) => \\{$`), `a check is named only as a test's own name, never skipped or todo: ${l}`);
      seen.add(l.match(new RegExp(`next-moves ${'A'}(\\d+):`))[1]);
    }
  }
  assert.deepEqual([...seen].sort(), ['22', '23']);
  const fix = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
  // walked by hand, never into a link: fixtures hold links out of the tree (box-memory's cwd -> /tmp)
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) assert.doesNotMatch(cliRead(fs.readFileSync, fs, p, 'utf8'), new RegExp(`next-moves ${'A'}2[23]:`), `${path.relative(fix, p)} names no check`);
    }
  };
  walk(fix);
});

test("next-moves: this file's tmux is its own server, by its socket with TMUX unset, and it never kills a server", () => {
  assert.equal(process.env.TMUX, undefined, 'TMUX is unset for the file');
  assert.match(SOCK, /\/dt-tmux-[^/]+\/tmux-\d+\/default$/, "the socket is this file's own private server");
  const src = cliRead(fs.readFileSync, fs, fileURLToPath(import.meta.url), 'utf8');
  const def = src.split('\n').find((l) => l.startsWith('const own = '));
  assert.match(def ?? '', /^const own = \(args\) => spawnSync\('env', \['-u', 'TMUX', 'tmux', '-S', SOCK, \.\.\.args\]/, `its own tmux calls go by -S, TMUX unset: ${def}`);
  assert.doesNotMatch(src, new RegExp(`kill-${'server'}`), 'never a kill of a server');
});

// ---- kit-1261: the watchdog's follow-ups. A fake tmux first on PATH, never a tmux server ----
// It answers from a state file (one pane, whose pid is a real stand-in agent this file started in
// its own process group), logs every call, and records send-keys: nothing reaches a real pane.
const FAKE_TMUX = String.raw`
const fs = require('fs');
const st = JSON.parse(fs.readFileSync(process.env.FAKE_TMUX_STATE, 'utf8'));
const argv = process.argv.slice(2).filter((a) => a !== '-u');
fs.appendFileSync(st.log, JSON.stringify(argv) + '\n');
const [cmd, ...rest] = argv;
const opt = (f) => { const i = rest.indexOf(f); return i === -1 ? null : rest[i + 1]; };
const has = (f) => rest.includes(f);
const find = (t) => {
  if (!t) return st.panes[0];
  t = t.replace(/^=/, '');
  if (t.startsWith('%')) return st.panes.find((p) => p.id === t);
  const i = t.lastIndexOf(':');
  const [s, w] = i === -1 ? [t, null] : [t.slice(0, i), t.slice(i + 1)];
  return st.panes.find((p) => p.session === s && (!w || p.window === w || String(p.index) === w));
};
const vars = (p) => ({ pane_id: p.id, pane_pid: p.pid, pane_current_path: p.cwd, pane_start_path: p.cwd, pane_current_command: p.cmd, window_name: p.window, window_index: p.index, session_name: p.session, pane_active: 1, window_active: 1, pane_dead: p.dead ?? 0, '@devteam-shell': p.tag ?? '', pane_width: 120, pane_height: 30 });
const fmt = (f, p) => { const v = vars(p); return f.replace(/#\{([^}]+)\}/g, (_, k) => String(v[k] ?? '')).replace(/#S/g, p.session).replace(/#W/g, p.window).replace(/#I/g, p.index).replace(/#D/g, p.id); };
const done = (s, code = 0) => { if (s !== null) process.stdout.write(s + '\n'); process.exit(code); };
if (cmd === '-V') done('tmux 3.4');
if (cmd === 'display-message') { const p = find(opt('-t')); if (!p) done(null, 1); done(fmt(rest[rest.length - 1], p)); }
if (cmd === 'capture-pane') { const p = find(opt('-t')); if (!p) done(null, 1); done(p.screen.join('\n')); }
if (cmd === 'list-panes') { const q = find(opt('-t')); const ps = has('-a') ? st.panes : st.panes.filter((p) => q && p.session === q.session && (has('-s') || p.window === q.window)); if (!has('-a') && !ps.length) done(null, 1); done(ps.map((p) => fmt(opt('-F') ?? '#{pane_id}', p)).join('\n')); }
if (cmd === 'list-clients') done('');
if (cmd === 'has-session') done(null, find(opt('-t')) ? 0 : 1);
if (cmd === 'send-keys') { fs.appendFileSync(st.keys, JSON.stringify(rest) + '\n'); done(null); }
if (cmd === 'show-options' || cmd === 'show-option') done(null, 1);
done(null);
`;
const RULE = '─'.repeat(60);
const BUSY = ['✻ Working… (esc to interrupt)', RULE, '❯ ', RULE];
const AT_SHELL = ['$ '];
// Codex's prompt with its placeholder (read as a half-typed line), and an empty one (read as an
// input box a line would go into): neither is typed into
const CODEX = ['• Ran ls', '', '› Ask Codex to do anything', '', '  ⏎ send   ⌃J newline   ⌃T transcript   ⌃C quit'];
const EMPTY_PROMPT = ['• Done', '', '› ', '', '  enter send'];
// The stand-in agent, running as the supervisor, in a process group of its own, with the children a
// case asks for: 'mcp', a node server on stdio pipes, as Claude Code starts an MCP server (Node's
// pipes are socket pairs); 'work', a shell running a command, as its Bash tool does; 'agent', an
// agent of its own on stdio pipes (a reviewer); 'closed', a server whose stdin is closed (its
// descriptors can't be read; python3 leaves it closed, where Node, Perl and Rust programs, such as
// Ubuntu 26.04's uutils sleep, reopen it on /dev/null); 'shell-on-sockets', a shell on stdio pipes
// (a hook, or a server behind a wrapper); 'stdin-only', a process whose stdin alone is a socket. Each
// ends by itself within ten minutes.
function standIn(F, { kids = [], name = 'claude.cjs' } = {}) {
  const prog = path.join(F.base, name);
  const mcp = path.join(F.base, 'mcp-server.cjs');
  const reviewer = path.join(F.base, 'reviewer', 'claude.cjs');
  write(mcp, "process.stdin.on('data', () => {}); setTimeout(() => {}, 600000);\n");
  write(reviewer, "process.stdin.on('data', () => {}); setTimeout(() => {}, 600000);\n");
  write(prog, `const { spawn } = require('child_process');\nfor (const k of ${JSON.stringify(kids)}) {\n  if (k === 'mcp') spawn(process.execPath, [${JSON.stringify(mcp)}], { stdio: ['pipe', 'pipe', 'ignore'] });\n  if (k === 'work') spawn('/bin/bash', ['-c', 'sleep 300; true'], { stdio: ['ignore', 'ignore', 'ignore'] });\n  if (k === 'agent') spawn(process.execPath, [${JSON.stringify(reviewer)}], { stdio: ['pipe', 'pipe', 'ignore'] });\n  if (k === 'closed') spawn('/bin/sh', ['-c', "exec python3 -c 'import time; time.sleep(300)' <&-"], { stdio: ['pipe', 'pipe', 'ignore'] });\n  if (k === 'shell-on-sockets') spawn('/bin/bash', ['-c', 'sleep 300; true'], { stdio: ['pipe', 'pipe', 'ignore'] });\n  if (k === 'stdin-only') spawn('/bin/sleep', ['300'], { stdio: ['pipe', 'ignore', 'ignore'] });\n}\nsetTimeout(() => {}, 600000);\n`);
  const p = spawn(process.execPath, [prog], { cwd: F.root, env: { ...process.env, DEVTEAM_ROLE: 'supervisor' }, stdio: 'ignore', detached: true });
  // only its own group, which this file made
  return { pid: p.pid, stop: () => { try { process.kill(-p.pid, 'SIGKILL'); } catch {} } };
}
const childrenOf = (pid) => (spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout ?? '').split('\n').filter(Boolean);
function fakeTmux(F, { pid, screen, cmd = 'node', cwd = F.root, window = 'sup', dead = 0, tag = '' }) {
  const dir = path.join(F.base, 'fake-tmux');
  fs.mkdirSync(dir, { recursive: true });
  write(path.join(dir, 'fake.cjs'), FAKE_TMUX);
  write(path.join(dir, 'tmux'), `#!/bin/sh\nexec ${process.execPath} ${path.join(dir, 'fake.cjs')} "$@"\n`);
  fs.chmodSync(path.join(dir, 'tmux'), 0o755);
  const state = path.join(dir, 'state.json');
  const log = path.join(dir, 'calls.log');
  const keys = path.join(dir, 'keys.log');
  // a case's own logs: the fixture is shared by its cases
  for (const x of [log, keys]) fs.rmSync(x, { force: true });
  write(state, JSON.stringify({ log, keys, panes: [{ id: '%71', session: F.session, window, index: 1, pid, cwd, cmd, screen, dead, tag }] }));
  for (const n of ['supervisor-pane', 'supervisor-pane-role']) write(path.join(run(F), n), '%71');
  const read = (f) => (fs.existsSync(f) ? cliRead(fs.readFileSync, fs, f, 'utf8') : '');
  return { env: { ...OFF, PATH: `${dir}${path.delimiter}${process.env.PATH}`, FAKE_TMUX_STATE: state }, calls: () => read(log), keys: () => read(keys) };
}
// three looks a tick_minutes apart, as the minute tick takes them
// A check min minutes ago with two looks already counted from it, a tick_minutes back: the next
// tick's look is the third (A22 shows the looks counting one by one)
const twoLooksAgo = (F, min, pane) => {
  const t = Date.now() - min * 60000;
  write(path.join(run(F), 'wait-since'), `${t}\n`);
  write(path.join(run(F), 'accounts.json'), JSON.stringify({ at: new Date().toISOString(), cswap: false, supervisor_quiet: { since: new Date(t).toISOString(), min, owed: 'goal:g-1 merge-it', looks: 2, nudged: 0, at: ago(16), ...(pane ? { pane } : {}) } }));
};
const lookOnce = (F, env) => { const r = F.run(['accounts-tick'], env); assert.equal(r.status, 0, r.stderr); };
const NO_COMMAND = [/recover/, /devteam\.mjs/, /--[a-z]/, /\btmux\b/];

test('kit-1261 W1: a supervisor pane stuck busy four tick_minutes after its check, quit to a shell, or running Codex or OpenCode counts its look untyped, and the finding, hello\'s alert and machine status say which, with what works there', { timeout: 300000 }, async (t) => {
  const cases = [
    { what: 'a turn still running past four tick_minutes', screen: BUSY, min: 61, pane: 'busy', detail: /^no wait or tick for 61 min while goal:g-1 merge-it is owed, and its pane shows a turn still running \(3 looks; the watchdog types nothing into a running turn\)$/, suggestion: /^look at its pane: a turn running with no wait for 61 min may be stuck; interrupt it there \(Esc\), then recover --nudge types the line$/, alert: /is owed, and its pane shows a turn still running: look at its terminal$/, machine: /no wait or tick for 61 min with a move owed, and its pane shows a turn still running; look at its pane \(Esc there if it is stuck\), then from there: node docs\/devteam\/scripts\/devteam\.mjs recover --nudge$/ },
    { what: 'an agent quit to a shell', screen: AT_SHELL, cmd: 'bash', min: 31, pane: 'shell', detail: /^no wait or tick for 31 min while goal:g-1 merge-it is owed: its agent has quit, and its pane is at a shell prompt \(3 looks; the watchdog types nothing into a shell\)$/, suggestion: /^recover --force starts it again: with its pane at a shell, plain recover reads it as stopped and leaves it so$/, alert: /is owed, and its agent has quit to a shell: look at its terminal$/, machine: /and its agent has quit to a shell; from there: node docs\/devteam\/scripts\/devteam\.mjs recover --force$/ },
    { what: 'Codex', screen: CODEX, name: 'codex.js', min: 31, pane: 'codex', detail: /^no wait or tick for 31 min while goal:g-1 merge-it is owed: it runs Codex, whose input the watchdog can't read or type into, so no line was typed \(3 looks\)$/, suggestion: /^look at its terminal: recover --nudge and --restart work only for Claude Code$/, alert: /is owed, and it runs Codex, which the watchdog can't type into: look at its terminal$/, machine: /and it runs Codex, which the watchdog can't type into; look at its terminal$/ },
    { what: 'Codex on a turn still running past four tick_minutes', screen: BUSY, name: 'codex.js', min: 61, pane: 'codex', detail: /^no wait or tick for 61 min while goal:g-1 merge-it is owed: it runs Codex, whose input the watchdog can't read or type into, so no line was typed \(3 looks\)$/, suggestion: /^look at its terminal: recover --nudge and --restart work only for Claude Code$/, alert: /is owed, and it runs Codex, which the watchdog can't type into: look at its terminal$/, machine: /and it runs Codex, which the watchdog can't type into; look at its terminal$/ },
    { what: 'OpenCode', screen: EMPTY_PROMPT, name: 'opencode', min: 31, pane: 'opencode', detail: /: it runs OpenCode, whose input the watchdog can't read or type into, so no line was typed \(3 looks\)$/, suggestion: /^look at its terminal: recover --nudge and --restart work only for Claude Code$/, alert: /and it runs OpenCode, which the watchdog can't type into: look at its terminal$/, machine: /and it runs OpenCode, which the watchdog can't type into; look at its terminal$/ },
  ];
  // one fixture: each case starts clean, with its own stand-in agent and pane
  const F = fixture('wd-k1');
  try {
    for (const c of cases) {
      await t.test(c.what, async () => {
        const a = standIn(F, { name: c.name ?? 'claude.cjs' });
        try {
          clean(F);
          const tm = fakeTmux(F, { pid: a.pid, screen: c.screen, cmd: c.cmd ?? 'node' });
          owe(F);
          twoLooksAgo(F, c.min);
          lookOnce(F, tm.env);
          const q = quiet(F);
          assert.equal(q?.looks, 3, `the look counts: ${JSON.stringify(q)}`);
          assert.equal(q.pane, c.pane, 'what the look found');
          assert.equal(q.nudged, 0, 'nothing typed');
          assert.equal(tm.keys(), '', 'no key sent');
          assert.match(tm.calls(), /"capture-pane"|"display-message"/, 'the kit asked the fake tmux');
          const f = json(F.run(['metrics', '--json'], tm.env).stdout).findings.find((x) => x.kind === 'supervisor-quiet');
          assert.equal(f?.severity, 'high');
          assert.match(f.detail, c.detail);
          assert.match(f.suggestion, c.suggestion);
          const h = json(F.run(['hello', '--json', '--no-kit'], { ...tm.env, DEVTEAM_ROLE: '' }).stdout);
          assert.match(h.alert ?? '', c.alert);
          for (const re of NO_COMMAND) assert.doesNotMatch(JSON.stringify({ ...h, root: null }), re, 'no command in hello --json');
          const m = F.run(['machine', 'status'], { ...tm.env, DEVTEAM_ROLE: '' }).stdout.split('\n').find((l) => l.startsWith('machine: supervisor quiet in '));
          assert.match(m ?? '', c.machine);
        } finally { a.stop(); }
      });
    }
    await t.test('an idle Claude Code pane: the line, and today\'s words, whole', async () => {
      const a = standIn(F);
      try {
        clean(F);
        const tm = fakeTmux(F, { pid: a.pid, screen: IDLE });
        owe(F);
        twoLooksAgo(F, 31);
        lookOnce(F, tm.env);
        const q = quiet(F);
        assert.equal(q?.looks, 3);
        assert.equal(q.pane, undefined, 'no pane word');
        assert.equal(q.nudged, 1, 'the line typed');
        assert.match(tm.keys(), /From the kit: you haven't run wait for 31 min and goal:g-1 merge-it is owed\./);
        const f = json(F.run(['metrics', '--json'], tm.env).stdout).findings.find((x) => x.kind === 'supervisor-quiet');
        assert.equal(f?.detail, 'no wait or tick for 31 min while goal:g-1 merge-it is owed, after 3 looks (1 line typed into its pane, unanswered)');
        assert.equal(f.suggestion, 'recover --nudge types the line once more; recover --nudge --restart relaunches the supervisor on its own conversation, as after a usage limit');
        const h = json(F.run(['hello', '--json', '--no-kit'], { ...tm.env, DEVTEAM_ROLE: '' }).stdout);
        assert.equal(h.alert, 'supervisor-quiet: the supervisor of wd-k1 has not run wait for 31 min while goal:g-1 merge-it is owed (1 nudge typed): look at its terminal');
        const m = F.run(['machine', 'status'], { ...tm.env, DEVTEAM_ROLE: '' }).stdout.split('\n').find((l) => l.startsWith('machine: supervisor quiet in '));
        assert.equal(m, `machine: supervisor quiet in ${F.root}: no wait or tick for 31 min with a move owed, and its nudges went unanswered; from there: node docs/devteam/scripts/devteam.mjs recover --nudge (or recover --nudge --restart)`);
      } finally { a.stop(); }
    });
    await t.test('a shell with a process under it (an agent stopped with Ctrl-Z): not said to have quit', async () => {
      const a = standIn(F, { kids: ['work'] });
      try {
        clean(F);
        await until(() => childrenOf(a.pid).length === 1, 'its child');
        const tm = fakeTmux(F, { pid: a.pid, screen: AT_SHELL, cmd: 'bash' });
        owe(F);
        twoLooksAgo(F, 31);
        lookOnce(F, tm.env);
        assert.equal(quiet(F)?.looks, 3);
        assert.equal(quiet(F).pane, undefined, 'no pane word: recover --force would start a second supervisor');
      } finally { a.stop(); }
    });
    for (const [what, opts] of [['a dead pane', { dead: 1 }], ['a pane tagged @devteam-shell', { tag: '1' }], ["the operator's window", { window: 'operator' }]]) {
      await t.test(`a shell in ${what}: not said to have quit`, async () => {
        const a = standIn(F);
        try {
          clean(F);
          const tm = fakeTmux(F, { pid: a.pid, screen: AT_SHELL, cmd: 'bash', ...opts });
          owe(F);
          twoLooksAgo(F, 31);
          lookOnce(F, tm.env);
          assert.equal(quiet(F)?.looks, 3);
          assert.equal(quiet(F).pane, undefined, 'no pane word');
        } finally { a.stop(); }
      });
    }
    await t.test('a turn running under four tick_minutes after the check: no look', async () => {
      const a = standIn(F);
      try {
        clean(F);
        const tm = fakeTmux(F, { pid: a.pid, screen: BUSY });
        owe(F);
        // an earlier look found a shell; this one can't count, and the shell word goes with it
        twoLooksAgo(F, 59, 'shell');
        lookOnce(F, tm.env);
        assert.equal(quiet(F)?.looks, 2, 'not out of its loop yet: no look counts');
        assert.equal(quiet(F).pane, undefined, 'an earlier look\'s word dropped');
        assert.equal(tm.keys(), '');
      } finally { a.stop(); }
    });
    await t.test("a shell in a worker's pane recorded as the supervisor's: not said to be the supervisor quitting", async () => {
      const a = standIn(F);
      try {
        clean(F);
        const wt = path.join(F.root, '.worktrees', 'kit-1-demo');
        fs.mkdirSync(wt, { recursive: true });
        const tm = fakeTmux(F, { pid: a.pid, screen: AT_SHELL, cmd: 'bash', cwd: wt });
        owe(F);
        twoLooksAgo(F, 31);
        lookOnce(F, tm.env);
        assert.equal(quiet(F)?.looks, 3);
        assert.equal(quiet(F).pane, undefined, 'no pane word');
        const f = json(F.run(['metrics', '--json'], tm.env).stdout).findings.find((x) => x.kind === 'supervisor-quiet');
        assert.match(f?.detail ?? '', /after 3 looks \(0 lines typed into its pane, unanswered\)$/, 'the words as they were');
      } finally { a.stop(); }
    });
  } finally { F.done(); }
});

test("kit-1261 W2: recover --nudge --restart tells the agent's stdio MCP servers from its work: one with only MCP servers passes, one with a shell of its own still refuses, and no real process is signalled", { timeout: 300000, skip: process.platform !== 'linux' ? 'reads /proc: the stdio-server rule is Linux only' : false }, async (t) => {
  // no transcript: a restart that gets past agentOwnWork stops at the conversation, never relaunching
  const F = fixture('wd-k2', { resume: CLAUDE_RESUME });
  try {
    for (const c of [
      { what: 'only an MCP server', kids: ['mcp'], out: /^NOT restarted: no conversation of its own to resume \(Claude Code only\)$/ },
      { what: 'an MCP server and a shell at work', kids: ['mcp', 'work'], out: /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead$/ },
      { what: 'an agent of its own on stdio pipes (a reviewer)', kids: ['agent'], out: /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead$/ },
      { what: 'a server whose stdin is closed (its descriptors unreadable)', kids: ['closed'], out: /^NOT restarted: could not count the processes its agent runs in %71; recover --nudge reminds it instead$/ },
      { what: 'a shell on stdio pipes (a hook)', kids: ['shell-on-sockets'], out: /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead$/ },
      { what: 'a process whose stdin alone is a socket', kids: ['stdin-only'], out: /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead$/ },
      { what: 'a shell at work', kids: ['work'], out: /^NOT restarted: its agent still runs 1 process of its own \(a background shell, a watch, a reviewer or a server\); recover --nudge reminds it instead$/ },
    ]) {
      await t.test(c.what, async () => {
        const a = standIn(F, { kids: c.kids });
        try {
          const comm = (k) => { try { return cliRead(fs.readFileSync, fs, `/proc/${k}/comm`, 'utf8').trim(); } catch { return 'sh'; } };
          await until(() => childrenOf(a.pid).length === c.kids.length && childrenOf(a.pid).every((k) => comm(k) !== 'sh'), 'its children, exec\'d');
          const kids = childrenOf(a.pid);
          if (c.kids.includes('mcp')) {
            const io = kids.map((k) => { try { return [0, 1].map((fd) => fs.readlinkSync(`/proc/${k}/fd/${fd}`)); } catch { return null; } });
            assert.ok(io.some((x) => x?.every((l) => /^socket:/.test(l))), `the MCP stand-in's stdin and stdout are sockets: ${JSON.stringify(io)}`);
          }
          if (c.kids.includes('closed')) {
            // its stdin closed and its stdout a socket before recover runs: a program that reopens a closed
            // stdin (Node, Perl, uutils' sleep) or one still starting (python3 opens files on fd 0 for a
            // moment) would test something else
            const fdOf = (k, n) => { try { return fs.readlinkSync(`/proc/${k}/fd/${n}`); } catch (e) { return e.code; } };
            const closed = () => kids.some((k) => fdOf(k, 0) === 'ENOENT' && /^socket:/.test(fdOf(k, 1)));
            try { await until(closed, 'the closed stand-in\'s stdin closed'); } catch {}
            assert.ok(closed(), `the closed stand-in's stdin is closed and its stdout a socket: ${JSON.stringify(kids.map((k) => [fdOf(k, 0), fdOf(k, 1)]))}`);
          }
          const tm = fakeTmux(F, { pid: a.pid, screen: IDLE });
          waited(F, 40);
          const r = F.run(['recover', '--nudge', '--restart'], tm.env);
          assert.equal(r.status, 1);
          assert.match(r.stdout.trim(), c.out, r.stdout + r.stderr);
          assert.equal(tm.keys(), '', 'no key sent');
          assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
          assert.deepEqual(childrenOf(a.pid).sort(), kids.sort(), 'every child still runs');
        } finally { a.stop(); }
      });
    }
  } finally { F.done(); }
});

test('kit-1261 W3: a restart where the agent\'s child count is unreadable (null) is refused', { timeout: 120000 }, () => {
  const F = fixture('wd-k3', { resume: CLAUDE_RESUME });
  const a = standIn(F);
  try {
    const tm = fakeTmux(F, { pid: a.pid, screen: IDLE });
    // pgrep that fails (status 3, neither "some" nor "none"): the count can't be said for sure
    const dir = path.join(F.base, 'pgrep-fails');
    fs.mkdirSync(dir, { recursive: true });
    write(path.join(dir, 'pgrep'), '#!/bin/sh\nexit 3\n');
    fs.chmodSync(path.join(dir, 'pgrep'), 0o755);
    waited(F, 40);
    const r = F.run(['recover', '--nudge', '--restart'], { ...tm.env, PATH: `${dir}${path.delimiter}${tm.env.PATH}` });
    assert.equal(r.status, 1);
    assert.match(r.stdout.trim(), /^NOT restarted: could not count the processes its agent runs in %71; recover --nudge reminds it instead$/, r.stdout + r.stderr);
    assert.equal(tm.keys(), '');
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
  } finally { a.stop(); F.done(); }
});

test("kit-1261 W4: supervisor.md §11 says a stdio MCP server doesn't refuse --restart and names what the watchdog reports; this ticket's tests reach only the fake tmux", () => {
  const doc = cliRead(fs.readFileSync, fs, path.join(process.cwd(), 'docs/devteam/process/supervisor.md'), 'utf8');
  const s11 = doc.slice(doc.indexOf('\n## 11. '), doc.indexOf('\n## 12. '));
  const bullet = s11.split('\n').find((l) => l.startsWith('- The watchdog')) ?? '';
  assert.doesNotMatch(bullet, /a stdio MCP server refuses it/, 'no longer true');
  for (const w of ["a stdio MCP server it started doesn't on Linux", 'elsewhere every process counts', 'four `tick_minutes`', 'quit to a shell', 'Codex or OpenCode', '`recover --force`', 'your terminal for the others']) assert.ok(bullet.includes(w), `the bullet says ${w}`);
  const src = cliRead(fs.readFileSync, fs, fileURLToPath(import.meta.url), 'utf8');
  const mine = src.slice(src.indexOf('// ---- kit-1261:'));
  for (const real of ['own', 'supervisorPane', 'idlePane', 'startDashboard'].map((n) => `${n}(`)) assert.ok(!mine.includes(real), `no real tmux in kit-1261's tests: ${real}`);
});
