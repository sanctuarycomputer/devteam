// machine prune tidies the temp folders of ended sessions (session-bounds@1 §8): <temp>/dt/<8 hex>, one a
// worker or planner. Whole once its worktree is gone, and never one that is live, or that no session started
// here gives. What the prune finds in the shared temp folder it finds in these too.
// Run: env -u TMUX HOME="$(mktemp -d)" node --test --test-concurrency=1 test/session-bounds.tidy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hasTmux, write } from './lib/kit.mjs';
import { pruneFixture, linux, key, age, pause, of, sid, alive, waitGone } from './lib/prune-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';
import { sessionBounds } from '../docs/devteam/scripts/lib/hub/bounds.mjs';

const skip = !linux && 'machine prune acts only where it can read /proc';
const uid = process.getuid?.() ?? 0;

// short: a temp folder whose path leaves room for a tmux socket's
function setup(name, { short = false } = {}) {
  const F = pruneFixture(`tidy-${name}`);
  const tmp = short ? fs.mkdtempSync(path.join(os.tmpdir().length > 35 ? '/tmp' : os.tmpdir(), 'td-')) : F.tmp;
  const root = fs.realpathSync(F.old), dt = path.join(fs.realpathSync(tmp), 'dt');
  fs.mkdirSync(dt, { mode: 0o700 });
  const wtOf = (n) => path.join(root, '.worktrees', n);
  // the temp folder of session n (plan-<feature>: a planner), as its start left it: its prompt, and a file days old
  const session = (n, { days = 2, there = false, prompt = true } = {}) => {
    const plan = n.startsWith('plan-');
    const dir = path.join(dt, sessionBounds.id(plan ? 'planner' : 'worker', root, plan ? n.slice(5) : n));
    if (prompt) write(path.join(root, 'docs/devteam/run/prompts', `${n}.txt`), 'go');
    if (there) fs.mkdirSync(wtOf(n), { recursive: true });
    write(path.join(dir, 'a/b/c/d/kept.txt'), 'x'.repeat(2048));
    age(dir, days);
    return dir;
  };
  const lines = (r, p) => r.findings.filter((f) => f.where === p || f.items?.some((i) => i.where === p)).map((f) => [f.class, f.safe]);
  const restore = (...a) => { const r = F.run(['machine', 'prune', '--restore', ...a], {}, F.base); assert.equal(r.status, 0, r.err || r.out); return r.out; };
  const prune = (args = [], extra = {}) => F.prune(args, { TMPDIR: tmp, ...extra });
  const done = () => { F.done(); if (short) fs.rmSync(tmp, { recursive: true, force: true }); };
  return { ...F, tmp, root, dt, wtOf, session, lines, restore, prune, done };
}
const SAFE = [['scratch-stale', true]];

test('the temp folder of a session whose worktree is gone is set aside for 48 hours, and can be put back', { skip }, () => {
  const F = setup('gone');
  try {
    const worker = F.session('ch-1-t'), plan = F.session('plan-big');
    const inner = path.join(worker, `claude-${uid}`, key(F.wtOf('ch-1-t')), sid(1)); write(path.join(inner, 'f'), 'x'); age(worker, 2);
    const fresh = F.session('ch-2-t', { days: 0.5 });
    const git = F.session('ch-3-t'); write(path.join(git, 'clone/.git/HEAD'), 'ref: x\n'); age(git, 2);
    const r = F.prune();
    assert.deepEqual(F.lines(r, worker), SAFE, 'the worker\'s');
    assert.deepEqual(F.lines(r, plan), SAFE, 'the planner\'s');
    assert.deepEqual(F.lines(r, fresh), [], 'one written to in the last day');
    assert.deepEqual(F.lines(r, git), [['scratch-checkout', false]], 'one with a checkout in it is only reported');
    const a = F.prune(['--apply', '--only', 'scratch-stale']);
    for (const d of [worker, plan]) assert.ok(!fs.existsSync(d), 'set aside');
    for (const d of [fresh, git]) assert.ok(fs.existsSync(d), 'left');
    const held = JSON.parse(F.restore('--json'));
    assert.deepEqual(held.map((h) => h.from).sort(), [worker, plan].sort());
    for (const h of held) assert.equal(Date.parse(h.due) - Date.parse(h.at), 48 * 3600000, 'for 48 hours');
    F.prune(['--apply']);
    assert.equal(JSON.parse(F.restore('--json')).length, 2, 'a full run leaves them there until then');
    F.restore(worker);
    assert.equal(fs.statSync(path.join(worker, 'a/b/c/d/kept.txt')).size, 2048, 'put back whole');
    const then = F.prune();
    assert.deepEqual(F.lines(then, worker), [], 'and left alone from then on');
    assert.deepEqual(F.lines(then, inner), [], 'and so is the scratch in it');
    F.prune(['--apply'], { DEVTEAM_PRUNE_HOLD_S: '0' });
    assert.equal(JSON.parse(F.restore('--json')).length, 0, 'the other goes once its time is up');
    assert.ok(!fs.existsSync(plan) && fs.existsSync(worker));
  } finally { F.done(); }
});

test('five or more are one line, that names the folder they are in', { skip }, () => {
  const F = setup('many');
  try {
    const dirs = [1, 2, 3, 4, 5].map((n) => F.session(`ch-${n}-t`));
    const [f, ...more] = of(F.prune(), 'scratch-stale');
    assert.deepEqual([more.length, f.where, f.items.map((i) => i.where).sort()], [0, F.dt, dirs.sort()]);
    F.prune(['--apply', '--only', 'scratch-stale']);
    assert.deepEqual(fs.readdirSync(F.dt), []);
  } finally { F.done(); }
});

test('five or more in one session\'s scratch are one line that names that scratch', { skip }, () => {
  const F = setup('inner-many');
  try {
    const own = F.session('ch-1-t', { there: true }), roots = [F.tmp, own].map((t) => path.join(t, `claude-${uid}`));
    const at = roots.map((r) => [1, 2, 3, 4, 5].map((n) => { const p = path.join(r, key('/some/where'), sid(n)); write(path.join(p, 'f'), 'x'); return p; }));
    for (const r of [roots[0], own]) age(r, 4);
    const fs2 = of(F.prune(), 'scratch-stale');
    assert.deepEqual(fs2.map((f) => [f.where, f.items?.map((i) => i.where).sort()]).sort(), roots.map((r, i) => [r, at[i].sort()]).sort());
    // nor does a folder in a session's that can be listed but not entered, and that session's stays
    const odd = F.session('ch-2-t'), shut = path.join(odd, 'a');
    fs.chmodSync(shut, 0o600);
    const there = F.prune();
    fs.chmodSync(shut, 0o700);
    assert.deepEqual([...of(there, 'scratch-stale').map((f) => f.where)].sort(), [...roots].sort(), 'a folder can\'t be entered: the rest is found all the same');
    assert.deepEqual(F.lines(F.prune(), odd), SAFE, 'and its session\'s is found once it can be');
    fs.rmSync(odd, { recursive: true });
    // one that can't be read hides nothing else
    fs.chmodSync(roots[1], 0);
    const left = F.prune();
    fs.chmodSync(roots[1], 0o700);
    assert.deepEqual(of(left, 'scratch-stale').map((f) => f.where), [roots[0]], 'a session\'s scratch can\'t be read: the shared one is found all the same');
  } finally { F.done(); }
});

test('two sessions that give the same name: the folder stays until both worktrees are gone', { skip }, () => {
  const F = setup('same');
  try {
    const seen = new Map();
    let a, b;
    for (let i = 0; !b; i++) { const n = `ch-${i}-t`, h = sessionBounds.id('worker', F.root, n); if (seen.has(h)) [a, b] = [seen.get(h), n]; seen.set(h, n); }
    const at = F.session(a);
    assert.equal(F.session(b, { there: true }), at);
    assert.deepEqual(F.lines(F.prune(), at), [], 'one worktree is there');
    fs.rmdirSync(F.wtOf(b));
    assert.deepEqual(F.lines(F.prune(), at), SAFE, 'both are gone');
  } finally { F.done(); }
});

// Each case alone, beside one that does go, so a run that finds nothing at all can't pass.
const kept = (name, title, make) => test(title, { skip }, () => {
  const F = setup(name);
  try {
    const goes = F.session('ch-9-t'), stays = make(F);
    const r = F.prune();
    assert.deepEqual(F.lines(r, goes), SAFE, 'the one beside it is found');
    for (const [p, what] of stays) assert.deepEqual(F.lines(r, p), [], `${what}: not found`);
    F.prune(['--apply', '--only', 'scratch-stale']);
    assert.ok(!fs.existsSync(goes), 'the one beside it goes');
    for (const [p, what] of stays) assert.ok(fs.lstatSync(p, { throwIfNoEntry: false }), `${what}: left`);
  } finally { F.done(); }
});
kept('live', 'a live session\'s is never found, also when its worktree was removed under it', (F) => {
  const own = (dir) => ({ env: { ...process.env, TMPDIR: dir } });
  const a = F.session('ch-1-t', { there: true, days: 9 }), b = F.session('ch-2-t', { days: 9 });
  F.orphan(F.wtOf('ch-1-t'), F.claude, own(a));
  F.orphan(path.join(F.base, 'elsewhere'), F.claude, own(b));
  return [[a, 'live'], [b, 'live, its worktree gone']];
});
kept('window', 'one whose window is gone but whose worktree is there is never found, worker or planner', (F) =>
  [[F.session('ch-1-t', { there: true, days: 30 }), 'the worker\'s'], [F.session('plan-big', { there: true, days: 30 }), 'the planner\'s']]);
kept('process', 'one with a process in it is never found', (F) => {
  const a = F.session('ch-1-t');
  write(path.join(a, 'a/here'), 'x');
  // it goes there by itself: a shell that starts one there puts the path in its environment (PWD) as well
  const pid = F.start(F.dt, process.execPath, ['-e', "process.chdir(require('fs').readdirSync('.').find((n) => require('fs').existsSync(n + '/a/here'))); setInterval(() => {}, 1000)"]);
  for (let i = 0; i < 400 && fs.readlinkSync(`/proc/${pid}/cwd`) !== a; i++) pause(25);
  assert.equal(fs.readlinkSync(`/proc/${pid}/cwd`), a);
  age(a, 2);
  return [[a, 'a process works in it']];
});
kept('link', 'a link in place of the folder is never acted on, nor what it points at', (F) => {
  const at = F.session('ch-1-t'), to = path.join(F.base, 'elsewhere');
  fs.renameSync(at, to);
  fs.symlinkSync(to, at);
  age(at, 2);
  return [[at, 'the link'], [path.join(to, 'a/b/c/d/kept.txt'), 'what it points at']];
});
kept('name', 'a name that is not 8 hex is never acted on', (F) =>
  ['1234567', '123456789', 'ABCDEF12', '1234567g', 'notes'].map((n) => { const p = path.join(F.dt, n); write(path.join(p, 'f'), 'x'); age(p, 30); return [p, n]; }));
kept('unknown', 'a folder no known session gives is never acted on, nor Claude Code\'s scratch in it', (F) => {
  const p = F.session('ch-1-t', { prompt: false, days: 30 });
  const s = path.join(p, `claude-${uid}`, key(F.wtOf('ch-1-t')), sid(1));
  write(path.join(s, 'f'), 'x');
  age(p, 30);
  return [[p, 'the folder'], [s, 'the scratch in it']];
});

test('a link in place of dt is not followed', { skip }, () => {
  const F = setup('dtlink');
  try {
    const at = F.session('ch-1-t'), to = path.join(F.base, 'elsewhere');
    fs.renameSync(F.dt, to);
    fs.symlinkSync(to, F.dt);
    assert.deepEqual(of(F.prune(['--apply', '--only', 'scratch-stale']), 'scratch-stale'), []);
    assert.ok(fs.existsSync(path.join(to, path.basename(at))));
  } finally { F.done(); }
});

test('one whose session is started again before the act, or as it moves, stays', { skip }, () => {
  const F = setup('again');
  try {
    const at = F.session('ch-1-t');
    const again = (hook) => { const [f] = of(F.prune(['--apply', '--only', 'scratch-stale'], { [hook]: `mkdir -p '${F.wtOf('ch-1-t')}'` }), 'scratch-stale'); fs.rmdirSync(F.wtOf('ch-1-t')); return f.done; };
    assert.equal(again('DEVTEAM_PRUNE_BEFORE_ACT'), 'skipped: not where it was', 'before the act: not found by its own survey');
    assert.equal(again('DEVTEAM_PRUNE_BEFORE_ITEM'), 'skipped: in use', 'right before the move: never moved');
    assert.ok(fs.existsSync(at));
    assert.equal(again('DEVTEAM_PRUNE_AFTER_MOVE'), 'skipped: in use as it moved, so it was put back', 'as it moves: put back');
    assert.ok(fs.existsSync(path.join(at, 'a/b/c/d/kept.txt')));
  } finally { F.done(); }
});

test('a leaked test tmux server in a session\'s temp folder is found and stopped', { skip: (!linux || !hasTmux) && 'needs /proc and tmux' }, () => {
  const F = setup('tmux', { short: true });
  const servers = [];
  const tm = (dir, args) => execFileSync('tmux', ['-L', 'prune', '-f', '/dev/null', ...args], { encoding: 'utf8', env: { ...process.env, TMUX_TMPDIR: dir, TMUX: '' } }).trim();
  const server = (dir) => {
    fs.mkdirSync(dir, { recursive: true });
    servers.push(dir);
    tm(dir, ['new-session', '-d', '-c', dir, '-s', 'left', 'sleep 300']);
    const [pid, pane] = ['#{pid}', '#{pane_pid}'].map((w) => Number(tm(dir, ['display-message', '-p', w])));
    F.spawned.push(pid, pane);
    return { pid, sock: path.join(dir, `tmux-${uid}`, 'prune') };
  };
  try {
    const own = F.session('ch-1-t', { there: true });
    const inRun = server(path.join(own, 'dtr-AbCd01', 'dt-tmux-AbCd01')), alone = server(path.join(own, 'dt-tmux-one-AbCd02'));
    const today = server(path.join(path.dirname(F.dt), 'dtr-AbCd03', 'dt-tmux-AbCd03'));
    // beside them in the same folder: one whose test still runs, and one whose socket isn't where the kit's tests make it
    const running = server(path.join(own, 'dtr-LiVe01', 'dt-tmux-LiVe01'));
    F.orphan(path.join(own, 'dtr-LiVe01', 'fixture'));
    const other = server(path.join(own, 'dtr-AbCd04', 'x', 'dt-tmux-AbCd04'));
    const knobs = { DEVTEAM_PRUNE_TMUX_S: '0' };
    const got = () => of(F.prune(['--only', 'tmux-leak'], knobs), 'tmux-leak').map((f) => [f.pid, f.safe, f.where]).sort((a, b) => a[0] - b[0]);
    pause(300);
    assert.deepEqual(got(), [inRun, alone, today, other].map((s) => [s.pid, s !== other, s.sock]).sort((a, b) => a[0] - b[0]));
    for (const f of of(F.prune(['--apply', '--only', 'tmux-leak'], knobs), 'tmux-leak').filter((g) => g.safe)) assert.equal(f.done, 'stopped (tmux kill-server)');
    for (const s of [inRun, alone, today]) assert.ok(waitGone(s.pid));
    for (const s of [running, other]) assert.ok(alive(s.pid), 'left');
  } finally {
    for (const dir of servers) spawnSync('tmux', ['-L', 'prune', 'kill-server'], { env: { ...process.env, TMUX_TMPDIR: dir, TMUX: '' } });
    F.done();
  }
});

test('Claude Code\'s scratch in a session\'s temp folder is judged as in the shared one', { skip }, () => {
  const F = setup('scratch');
  try {
    // the same folder and session in both places
    const both = (dir, n) => [path.join(F.tmp, `claude-${uid}`), path.join(own, `claude-${uid}`)].map((r) => { const p = path.join(r, key(dir), sid(n)); write(path.join(p, 'scratchpad/f'), 'x'); return p; });
    const own = F.session('ch-1-t', { there: true });
    const wt = F.wtOf('ch-1-t'), old = both(wt, 1), late = both(wt, 2), short = both(path.join(wt, 'x'), 3);
    age(path.join(F.tmp, `claude-${uid}`), 4); age(own, 4);
    for (const p of late) age(p, 2);
    const r = F.prune();
    const places = ['the shared one', 'the session\'s own'];
    for (const ps of [old, short]) ps.forEach((p, i) => assert.deepEqual(F.lines(r, p), SAFE, `4 days old, in ${places[i]}`));
    late.forEach((p, i) => assert.ok(!F.lines(r, p).some(([, safe]) => safe), `2 days old, in ${places[i]}`));
    // while an agent works there, neither
    const agent = F.orphan(wt, F.claude);
    const busy = F.prune();
    for (const ps of [old, late]) ps.forEach((p, i) => assert.ok(!F.lines(busy, p).some(([, safe]) => safe), `an agent works there, in ${places[i]}`));
    process.kill(agent, 'SIGKILL');
    assert.ok(waitGone(agent));
    F.prune(['--apply', '--only', 'scratch-stale']);
    for (const p of [...old, ...short]) assert.ok(!fs.existsSync(p), p);
    for (const p of late) assert.ok(fs.existsSync(p), p);
  } finally { F.done(); }
});

test('a checkout in a session\'s temp folder keeps the folder, not the ended scratch beside it', { skip }, () => {
  const F = setup('beside');
  try {
    const own = F.session('ch-1-t'), wt = F.wtOf('ch-1-t');
    const at = [F.tmp, own].map((t) => [1, 2].map((n) => { const p = path.join(t, `claude-${uid}`, key(wt), sid(n)); write(path.join(p, n === 2 ? 'scratchpad/clone/.git/HEAD' : 'scratchpad/f'), 'ref: x\n'); return p; }));
    for (const t of [path.join(F.tmp, `claude-${uid}`), own]) age(t, 4);
    assert.deepEqual(F.lines(F.prune(), own), [['scratch-checkout', false]], 'the folder is only reported');
    F.prune(['--apply', '--only', 'scratch-stale']);
    at.forEach(([clean, clone], i) => { const where = ['the shared one', 'the session\'s own'][i]; assert.ok(!fs.existsSync(clean), `ended scratch goes from ${where}`); assert.ok(fs.existsSync(clone), `the checkout stays in ${where}`); });
  } finally { F.done(); }
});

test('Claude Code\'s short scratch folders in a session\'s temp folder are judged as in the shared one', { skip }, () => {
  const F = setup('short');
  try {
    // ids of this run alone: another run on the machine has other s/<n> names
    const run = crypto.randomBytes(4).toString('hex'), id = (n) => `${run}-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const num = (n) => String(BigInt(`0x${crypto.createHash('sha256').update(id(n)).digest('hex').slice(0, 16)}`) % 1000000000000n).padStart(12, '0');
    const own = F.session('ch-9-t', { there: true, days: 4 });
    // session n worked in a worktree that is gone; its branch merged, or not (then it can be resumed)
    const ended = (n, root, merged) => {
      const b = `ticket/ch-${n}-t`, wt = F.wtOf(`ch-${n}-t`);
      F.g(['worktree', 'add', '-q', '-b', b, wt, 'origin/main'], F.old);
      F.commit(wt, `ch/${n}.txt`, `${n}`);
      if (merged) { F.g(['merge', '-q', '--no-ff', '-m', `Merge ${b}`, b], F.old); F.g(['push', '-q', 'origin', 'main'], F.old); }
      F.g(['worktree', 'remove', '--force', wt], F.old);
      const said = path.join(F.home, '.claude', 'projects', key(wt), `${id(n)}.jsonl`);
      write(said, `${JSON.stringify({ type: 'user', timestamp: new Date(Date.now() - 30 * 86400000).toISOString(), cwd: wt, message: { role: 'user', content: 'go' } })}\n`);
      age(said, 4);
      const p = path.join(root, `claude-${uid}`, 's', num(n));
      write(path.join(p, 'scratchpad/f'), 'x');
      age(p, 4);
      return p;
    };
    const over = [ended(1, F.tmp, true), ...[2, 5, 6, 7, 8].map((n) => ended(n, own, true))], held = [ended(3, F.tmp, false), ended(4, own, false)];
    const r = F.prune(), places = ['the shared one', 'the session\'s own'];
    over.forEach((p, i) => assert.deepEqual(F.lines(r, p), SAFE, `merged, in ${places[Math.min(i, 1)]}`));
    held.forEach((p, i) => assert.ok(!F.lines(r, p).some(([, safe]) => safe), `can be resumed, in ${places[i]}`));
    assert.deepEqual(of(r, 'scratch-stale').map((f) => [f.where, f.items?.length]).sort(), [[over[0], undefined], [path.dirname(over[1]), 5]].sort(), 'five in one are a line that names their folder');
    F.prune(['--apply', '--only', 'scratch-stale']);
    for (const p of over) assert.ok(!fs.existsSync(p), p);
    for (const p of held) assert.ok(fs.existsSync(p), p);
  } finally { F.done(); }
});

test('a process left in Claude Code\'s scratch in a session\'s temp folder is found as in the shared one', { skip }, () => {
  const F = setup('orphan');
  try {
    const own = F.session('ch-1-t', { there: true }), roots = [path.join(F.tmp, `claude-${uid}`), path.join(own, `claude-${uid}`)];
    const gone = roots.map((r) => F.orphan(path.join(r, key('/some/where'), sid(1), 'scratchpad')));
    const live = path.join(F.base, 'agents', 'one');
    F.orphan(live, F.claude);
    const kept = roots.map((r) => F.orphan(path.join(r, key(live), sid(2), 'scratchpad')));
    const loose = F.orphan(path.join(roots[1], 's', '123456789012', 'scratchpad'));
    const more = F.orphan(path.join(roots[1], key(live), sid(2), 'scratchpad'));
    const r = F.prune();
    const pids = (cls) => of(r, cls).flatMap((f) => f.pids ?? [f.pid]).sort((a, b) => a - b);
    const sorted = (a) => [...a].sort((x, y) => x - y);
    assert.deepEqual(pids('process-orphan'), sorted(gone));
    assert.deepEqual(pids('process-scratch-live'), sorted([...kept, loose, more]));
    assert.ok(of(r, 'process-orphan').find((f) => f.pid === gone[1]).why.includes(path.join(own, `claude-${uid}`, key('/some/where'))), 'its line says where');
    const two = of(r, 'process-scratch-live').find((f) => f.pids);
    assert.deepEqual([sorted(two.pids), two.where], [sorted([kept[1], more]), path.join(own, `claude-${uid}`, key(live))], 'those of one scratch folder are one line');
  } finally { F.done(); }
});

test('prune-scratch takes the scratch of removed worktrees from these folders too', { skip }, () => {
  const F = setup('command');
  try {
    // the harness is Claude Code (the fixture's is "true"); nothing here starts it
    const sf = path.join(F.old, 'docs/devteam/project/settings.md');
    fs.writeFileSync(sf, cliRead(fs.readFileSync, fs, sf, 'utf8').replace('"agent_command": "true"', '"agent_command": "claude --x"'));
    F.g(['commit', '-qam', 'claude harness'], F.old);
    F.g(['push', '-q', 'origin', 'HEAD:main'], F.old);
    const own = F.session('ch-1-t'), at = (r, n) => { const p = path.join(r, `claude-${uid}`, key(F.wtOf(n))); write(path.join(p, sid(1), 'f'), 'x'); return p; };
    fs.mkdirSync(F.wtOf('ch-2-t'), { recursive: true });
    const unknown = F.session('ch-3-t', { prompt: false });
    // one in a folder no session started here gives stays too
    const dead = [at(F.tmp, 'ch-1-t'), at(own, 'ch-1-t')], stays = [at(F.tmp, 'ch-2-t'), at(own, 'ch-2-t'), at(unknown, 'ch-1-t')];
    const to = path.join(F.base, 'elsewhere'); write(path.join(to, `claude-${uid}`, key(F.wtOf('ch-1-t')), 'f'), 'x');
    // a link in place of the folder of a session that was started here
    const link = F.session('ch-4-t'); fs.renameSync(link, path.join(F.base, 'was')); fs.symlinkSync(to, link);
    const SUP = { DEVTEAM_ROLE: 'supervisor' };
    const dry = F.ok(F.old, ['prune-scratch', '--dry-run'], SUP);
    assert.ok(!dry.includes(link), 'a link is not looked through');
    assert.deepEqual(dry.split('\n').filter((l) => l.startsWith('would remove ')).map((l) => fs.realpathSync(l.slice(13))).sort(), dead.map((d) => fs.realpathSync(d)).sort());
    F.ok(F.old, ['prune-scratch'], SUP);
    for (const p of dead) assert.ok(!fs.existsSync(p), p);
    assert.ok(fs.existsSync(path.join(to, `claude-${uid}`, key(F.wtOf('ch-1-t')), 'f')), 'nothing goes through a link');
    for (const p of [...stays, path.join(own, 'a/b/c/d/kept.txt')]) assert.ok(fs.existsSync(p), p);
    // a link in place of Claude Code's scratch in the folder, then one in place of dt
    const k = key(F.wtOf('ch-1-t')), cl = path.join(own, `claude-${uid}`);
    fs.renameSync(cl, path.join(F.base, 'was-claude')); fs.symlinkSync(path.join(to, `claude-${uid}`), cl);
    F.ok(F.old, ['prune-scratch'], SUP);
    assert.ok(fs.existsSync(path.join(to, `claude-${uid}`, k, 'f')), 'nothing goes through a link at claude-<uid>');
    fs.unlinkSync(cl);
    const far = path.join(F.base, 'far'); fs.renameSync(F.dt, far); fs.symlinkSync(far, F.dt);
    const there = path.join(far, path.basename(own), `claude-${uid}`, k, 'f'); write(there, 'x');
    F.ok(F.old, ['prune-scratch'], SUP);
    assert.ok(fs.existsSync(there), 'nothing goes through a link at dt');
    // a scratch, or the whole of dt, that can't be read (another user's) stops nothing else
    fs.unlinkSync(F.dt); fs.renameSync(far, F.dt);
    for (const [d, what] of [[cl, 'a session\'s scratch'], [F.dt, 'dt']]) {
      const shared = at(F.tmp, 'ch-1-t');
      fs.chmodSync(d, 0);
      const r = F.run(['prune-scratch'], SUP, F.old);
      fs.chmodSync(d, 0o700);
      assert.deepEqual([r.status, fs.existsSync(shared)], [0, false], `${what} can't be read: the shared one is tidied all the same`);
      assert.ok(r.err.includes(`couldn't read ${d}`), `${what} can't be read: it says so`);
    }
  } finally { F.done(); }
});
