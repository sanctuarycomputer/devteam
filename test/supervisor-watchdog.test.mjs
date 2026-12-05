// The watchdog (kit-295): a supervisor that stopped ticking is nudged by the dashboard's minute tick,
// three times at most, and then the hub, hello, machine status and the metrics say so; the tick's
// metrics say when the dashboard itself stopped. Stand-in panes on this file's own tmux server,
// reached by its socket (-S) with TMUX unset: never the operator's server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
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
const LINE = /^\[devteam tick due\] nothing has ticked for \d+ min: run the tick \(supervisor\.md §3\), then wait\r$/;
// an agent idle at its prompt: an empty input box between its two rules
const IDLE = ['⏺ Done.', '─'.repeat(60), '❯ ', '─'.repeat(60), '  ⏵⏵ bypass permissions on (shift+tab to cycle)'];
const run = (F) => path.join(F.root, 'docs/devteam/run');
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const stamp = (F, min, waitUntil = null) => write(path.join(run(F), 'tick.json'), JSON.stringify({ at: ago(min), wait_until: waitUntil }));
const readRun = (F, n) => { try { return json(fs.readFileSync(path.join(run(F), n), 'utf8')); } catch { return null; } };
const nudges = (F) => readRun(F, 'watchdog.json')?.nudges ?? [];
// the watchdog's spacing, as a test moves time: every nudge and the last one's time a tick_minutes back
const later = (F, min = 16) => { const w = readRun(F, 'watchdog.json'); write(path.join(run(F), 'watchdog.json'), JSON.stringify({ ...w, nudges: w.nudges.map(() => ago(min)), last_at: ago(min) })); };
// typed lines: each ends in the Enter that sent it
const typed = (pane) => pane.keys().split('\n').filter(Boolean).join('').split(/(?<=\r)/).filter(Boolean);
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

test('next-moves A22: observe-metrics and wait stamp run/tick.json, wait with when it returns at the latest', { timeout: 120000 }, async () => {
  const F = fixture('wd-stamp');
  try {
    const before = Date.now();
    const r = F.run(['observe-metrics'], { DEVTEAM_PROBE_BUDGET_MS: '1000' });
    assert.equal(r.status, 0, r.stderr);
    const t = readRun(F, 'tick.json');
    assert.ok(t, 'observe-metrics wrote run/tick.json');
    assert.ok(Date.parse(t.at) >= before - 1000, `observe-metrics stamped it: ${JSON.stringify(t)}`);
    assert.equal(t.wait_until, null);
    // a wait in flight: its stamp names when it returns at the latest
    const child = execFile(process.execPath, [path.join(F.root, 'docs/devteam/scripts/devteam.mjs'), 'wait', '--minutes', '2'], { cwd: F.root, env: F.env(), encoding: 'utf8' }, () => {});
    try {
      await until(() => { const w = readRun(F, 'tick.json'); return w && Date.parse(w.at) > Date.parse(t.at); }, 'the wait stamped');
      const w = readRun(F, 'tick.json');
      assert.ok(w.wait_until, `the wait in flight names when it returns: ${JSON.stringify(w)}`);
      const left = Date.parse(w.wait_until) - Date.parse(w.at);
      assert.ok(left > 110000 && left <= 120000, `two minutes ahead: ${JSON.stringify(w)}`);
    } finally { child.kill('SIGKILL'); }
  } finally { F.done(); }
});

test('next-moves A22: a stale stamp and an idle pane get one line, at most once per tick_minutes and three times; then supervisor-idle, in plain words to the owner and with recover --nudge to the operator; a fresh stamp clears it', { skip: !hasTmux, timeout: 240000 }, async () => {
  const F = fixture('wd-nudge');
  try {
    const pane = await idlePane(F);
    stamp(F, 29);
    tickOff(F);
    assert.equal(pane.keys(), '', 'under twice tick_minutes: nothing');
    stamp(F, 31);
    tickOff(F);
    await until(() => typed(pane).length === 1, 'the first nudge');
    assert.match(typed(pane)[0], LINE);
    assert.equal(nudges(F).length, 1, 'counted in run/watchdog.json');
    assert.equal(F.state().supervisor_idle, null);
    tickOff(F);
    assert.equal(typed(pane).length, 1, 'not again inside tick_minutes');
    later(F);
    tickOff(F);
    await until(() => typed(pane).length === 2, 'the second nudge');
    assert.equal(F.state().supervisor_idle, null, 'two: not yet');
    later(F);
    tickOff(F);
    await until(() => typed(pane).length === 3, 'the third nudge');
    assert.equal(nudges(F).length, 3);
    const idle = F.state().supervisor_idle;
    assert.ok(idle && idle.nudges.length === 3, `supervisor-idle in accounts.json: ${JSON.stringify(idle)}`);
    later(F);
    tickOff(F);
    assert.equal(typed(pane).length, 3, 'never a fourth');
    // the finding: high, with the operator's command
    const f = metricsOf(F).findings.find((x) => x.kind === 'supervisor-idle');
    assert.equal(f?.severity, 'high');
    assert.match(f.suggestion, /recover --nudge/);
    // hello: the hub's state and its plain words, with no command anywhere in it
    const h = helloOf(F);
    assert.equal(h.pulse.state, 'supervisor-idle');
    assert.ok(h.pulse.attention.some((x) => /^Hasn't moved for \d+ (min|h)\. The operator has been told\.$/.test(x)), JSON.stringify(h.pulse.attention));
    // every word but the root, which is the fixture's temp path
    const text = JSON.stringify({ ...h, root: null });
    for (const cmd of [/recover/, /devteam\.mjs/, /--[a-z]/, /\btmux\b/]) assert.doesNotMatch(text, cmd, 'no command in hello --json');
    // machine status: the operator's surface carries the command
    const m = F.run(['machine', 'status'], { DEVTEAM_ROLE: '' });
    assert.match(m.stdout, /machine: supervisor idle in .*recover --nudge/, m.stdout + m.stderr);
    // a fresh stamp clears it at once, and the next minute's tick resets the count
    stamp(F, 0);
    assert.equal(metricsOf(F).findings.find((x) => x.kind === 'supervisor-idle'), undefined, 'the finding is gone');
    assert.notEqual(helloOf(F).pulse.state, 'supervisor-idle');
    tickOff(F);
    assert.equal(F.state().supervisor_idle, null);
    assert.equal(readRun(F, 'watchdog.json'), null, 'the count reset');
  } finally { F.done(); }
});

test('next-moves A22: nothing is typed into a pane at work, in a dialog, at a usage limit, on a half-typed line, while a wait is in flight, during a move, under another tick\'s lock, or into a pane that is not the supervisor\'s', { skip: !hasTmux, timeout: 240000 }, async (t) => {
  const F = fixture('wd-never');
  // nothing counted, and no key reached the pane (a moment for one in flight to land)
  // (k0: the keys the pane had before this subtest, when one pane serves several)
  const none = async (pane, what, k0 = '') => { await new Promise((r) => setTimeout(r, 500)); assert.deepEqual(nudges(F), [], `${what}: nothing counted`); assert.equal(pane.keys().slice(k0.length), '', what); };
  try {
    const cases = [
      ['at work (a wait in the foreground)', ['⏺ Bash(node docs/devteam/scripts/devteam.mjs wait)', '✻ Running… (esc to interrupt)', '─'.repeat(60), '❯ ', '─'.repeat(60)]],
      ['a dialog', ['Do you want to proceed?', '❯ 1. Yes', '  2. No', 'Esc to cancel']],
      ['a usage limit', ["⎿ You've hit your weekly limit · resets Nov 12 at 12am", '─'.repeat(60), '❯ ', '─'.repeat(60)]],
      ['a half-typed line', ['⏺ Done.', '─'.repeat(60), '❯ fix the te', '─'.repeat(60)]],
    ];
    for (const [what, shown] of cases) {
      await t.test(what, async () => {
        own(['kill-window', '-t', `=${F.session}:sup-pane`]);
        fs.rmSync(path.join(run(F), 'watchdog.json'), { force: true });
        const pane = await idlePane(F, shown);
        stamp(F, 40);
        tickOff(F);
        await none(pane, what);
      });
    }
    // the pane recorded as the supervisor's, idle, but not the supervisor's: a worker's agent in its
    // worktree, and an agent in the main checkout not running as the supervisor
    const others = [
      ["a worker's pane recorded as the supervisor's", { cwd: path.join(F.root, '.worktrees', 'kit-1-demo') }],
      ['a pane not running as the supervisor', { prefix: 'env DEVTEAM_ROLE=worker ' }],
    ];
    for (const [what, opts] of others) {
      await t.test(what, async () => {
        own(['kill-window', '-t', `=${F.session}:sup-pane`]);
        fs.rmSync(path.join(run(F), 'watchdog.json'), { force: true });
        const pane = supervisorPane(F, IDLE, opts);
        await until(() => pane.shows().includes('bypass permissions'), 'the pane');
        stamp(F, 40);
        tickOff(F);
        await none(pane, what);
      });
    }
    own(['kill-window', '-t', `=${F.session}:sup-pane`]);
    const pane = await idlePane(F);
    const clean = () => fs.rmSync(path.join(run(F), 'watchdog.json'), { force: true });
    await t.test('under another tick\'s lock (a second dashboard)', async () => {
      clean();
      stamp(F, 40);
      const lock = path.join(run(F), 'watchdog.json.lock');
      fs.mkdirSync(lock);
      const k0 = pane.keys();
      try { tickOff(F); await none(pane, 'under another lock', k0); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
    });
    await t.test('a wait in flight (in the background)', async () => {
      clean();
      stamp(F, 40, new Date(Date.now() + 5 * 60000).toISOString());
      const k0 = pane.keys();
      tickOff(F);
      await none(pane, 'a wait in flight', k0);
    });
    await t.test('during a move (an old fleet drain)', async () => {
      clean();
      stamp(F, 40);
      F.logLine('supervisor', { type: 'act', class: 'drain', what: 'drained the fleet on host: moving', refs: [], reversible: true });
      const k0 = pane.keys();
      tickOff(F);
      await none(pane, 'during a move', k0);
    });
    await t.test('the same idle pane, the move off: the nudge', async () => {
      F.logLine('supervisor', { type: 'act', class: 'undrain', what: 'undrained the fleet', refs: [], reversible: true });
      clean();
      stamp(F, 40);
      const n0 = typed(pane).length;
      tickOff(F);
      await until(() => typed(pane).length === n0 + 1, 'once the move is off, the nudge');
    });
  } finally { F.done(); }
});

test('next-moves A22: recover --nudge types the line once into a running, idle supervisor, whatever the count, and refuses a busy pane', { skip: !hasTmux, timeout: 180000 }, async () => {
  const F = fixture('wd-recover');
  try {
    const pane = await idlePane(F);
    stamp(F, 90);
    write(path.join(run(F), 'watchdog.json'), JSON.stringify({ stamp: readRun(F, 'tick.json').at, nudges: [ago(60), ago(45), ago(30)], last_at: ago(30) }));
    const r = F.run(['recover', '--nudge'], OFF);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^nudged the supervisor/);
    await until(() => typed(pane).length === 1, 'the line');
    assert.match(typed(pane)[0], LINE);
    assert.equal(nudges(F).length, 3, 'the count stays');
    const w = readRun(F, 'watchdog.json');
    w.nudges = [];
    write(path.join(run(F), 'watchdog.json'), JSON.stringify(w));
    tickOff(F);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(typed(pane).length, 1, 'its time is the last nudge\'s: the next minute types nothing');
    // plain recover says only that it is running
    assert.match(F.run(['recover', '--dry-run'], OFF).stdout, /already running/);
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
    const pane = supervisorPane(F, IDLE, { args: SKIP });
    await until(() => pane.shows().includes('bypass permissions'), 'the pane');
    stamp(F, 90, new Date(Date.now() + 5 * 60000).toISOString());
    const waiting = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(waiting.status, 1);
    assert.match(waiting.stdout, /^NOT restarted: a wait is in flight/);
    stamp(F, 90);
    assert.equal(F.run(['fleet', 'park', '--reason', 'throttling spend']).status, 0);
    const parked = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(parked.status, 1);
    assert.match(parked.stdout, /^NOT restarted: the fleet is parked/);
    assert.equal(F.claudeCalls().length, 0, 'nothing relaunched');
    assert.equal(F.run(['fleet', 'unpark']).status, 0);
    const r = F.run(['recover', '--nudge', '--restart'], OFF);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^restarted the supervisor on its own conversation/);
    await until(() => F.claudeCalls().length === 1, 'the stand-in claude ran');
    assert.equal(F.claudeCalls()[0], `supervisor|--resume ${SID} --dangerously-skip-permissions From the kit, not the owner (record nothing from this as an owner answer): you were restarted on this same conversation because nothing had ticked for a while (recover --nudge --restart). Run the tick (supervisor.md §3) now, then start wait again.`);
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
  for (const w of ['run/tick.json', 'tick_minutes', 'three', 'run/watchdog.json', 'supervisor-idle', 'recover --nudge', '--restart', 'run/dashboard-tick.json', 'dashboard-down']) assert.ok(watchdog.includes(w), `the bullet names ${w}`);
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
