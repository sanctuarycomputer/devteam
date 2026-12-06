// The watchdog (kit-295): a supervisor that stopped ticking is nudged by the dashboard's minute tick,
// three times at most, and then the hub, hello, machine status and the metrics say so; the tick's
// metrics say when the dashboard itself stopped. Stand-in panes on this file's own tmux server,
// reached by its socket (-S) with TMUX unset: never the operator's server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasTmux, json, startDashboard, until, write } from './lib/kit.mjs';
import { CLAUDE_RESUME, fixture, OFF, SID, SKIP, SUP, supervisorPane } from './lib/recovery-fixture.mjs';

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
const readRun = (F, n) => { try { return json(fs.readFileSync(path.join(run(F), n), 'utf8')); } catch { return null; } };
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
    await t.test('during a move (an old fleet drain)', async () => {
      clean(F);
      waited(F, 40);
      F.logLine('supervisor', { type: 'act', class: 'drain', what: 'drained the fleet on host: moving', refs: [], reversible: true });
      const k0 = pane.keys();
      tickOff(F);
      await none(pane, 'during a move', k0);
    });
    await t.test('the same idle pane, the move off: the nudge', async () => {
      F.logLine('supervisor', { type: 'act', class: 'undrain', what: 'undrained the fleet', refs: [], reversible: true });
      clean(F);
      waited(F, 40);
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
    F.logLine('supervisor', { type: 'act', class: 'drain', what: 'drained the fleet on host: moving', refs: [], reversible: true });
    const moving = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(moving.status, 1);
    assert.match(moving.stdout, /^NOT restarted: the fleet is moving/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    F.logLine('supervisor', { type: 'act', class: 'undrain', what: 'undrained the fleet', refs: [], reversible: true });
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
    assert.match(fs.readFileSync(F.restartsFile, 'utf8'), /"supervisor"/, "the limit restart's caps");
    const logged = json(F.run(['log', '--type', 'observation', '--json']).stdout);
    assert.ok(logged.some((o) => o.kind === 'idle-restarted' && o.subject === 'supervisor'));
  } finally { F.done(); }
});

test("next-moves A22: recover's message ends with starting wait again, and supervisor.md §11 describes the watchdog", () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'docs/devteam/scripts/devteam.mjs'), 'utf8');
  const msg = /^const RECOVER_MESSAGE = '(.*)';$/m.exec(src)?.[1];
  assert.ok(msg, 'RECOVER_MESSAGE');
  assert.ok(msg.endsWith("then start wait again, until the owner stops you. A summary to the owner doesn\\'t end it."), msg.slice(-160));
  const doc = fs.readFileSync(path.join(process.cwd(), 'docs/devteam/process/supervisor.md'), 'utf8');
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
    const doc = fs.readFileSync(path.join(F.root, 'docs/devteam/process/supervisor.md'), 'utf8');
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
    const named = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), f), 'utf8').split('\n').filter((l) => name.test(l));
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
      else if (e.isFile()) assert.doesNotMatch(fs.readFileSync(p, 'utf8'), new RegExp(`next-moves ${'A'}2[23]:`), `${path.relative(fix, p)} names no check`);
    }
  };
  walk(fix);
});

test("next-moves: this file's tmux is its own server, by its socket with TMUX unset, and it never kills a server", () => {
  assert.equal(process.env.TMUX, undefined, 'TMUX is unset for the file');
  assert.match(SOCK, /\/dt-tmux-[^/]+\/tmux-\d+\/default$/, "the socket is this file's own private server");
  const src = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const def = src.split('\n').find((l) => l.startsWith('const own = '));
  assert.match(def ?? '', /^const own = \(args\) => spawnSync\('env', \['-u', 'TMUX', 'tmux', '-S', SOCK, \.\.\.args\]/, `its own tmux calls go by -S, TMUX unset: ${def}`);
  assert.doesNotMatch(src, new RegExp(`kill-${'server'}`), 'never a kill of a server');
});
