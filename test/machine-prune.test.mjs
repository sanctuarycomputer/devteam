// machine prune (the owner's ask of 2026-12-12): every resource a machine holds that nothing needs any
// more, one line a finding, SAFE or REPORT. The report reads and writes nothing; --apply acts on the
// SAFE classes only (a finished worktree through its kit's worker --remove, a process left by an ended
// session by SIGTERM then SIGKILL, stale scratch and temp files, rotated logs) and logs each act; it
// never stops an agent whose parent is alive. Upkeep's prune duty is a built-in duty, and each
// project's tick prints the findings that need its supervisor. Linux only for the process classes
// (/proc): elsewhere those tests are skipped. Every process here is one this file spawned, signalled
// only by its exact pid: the kit signals only pids named in DEVTEAM_PRUNE_SIGNAL_PIDS under DEVTEAM_TEST.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fleetFixture, json, write } from './lib/kit.mjs';
import { runNode } from './lib/cli.mjs';

const SUP = { DEVTEAM_ROLE: 'supervisor' };
const linux = process.platform === 'linux' && fs.existsSync('/proc/self/stat') && typeof process.getuid === 'function';
const key = (dir) => dir.replace(/[^a-zA-Z0-9]/g, '-');
const DAY = 86400000;
const age = (p, days) => { const t = new Date(Date.now() - days * DAY); fs.utimesSync(p, t, t); };
const alive = (pid) => { try { process.kill(pid, 0); } catch { return false; } return !/^Z/.test((/^State:\s+(\S)/m.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8')) ?? [])[1] ?? ''); };
const waitGone = (pid) => { for (let i = 0; i < 100 && alive(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); return !alive(pid); };
const childOf = (ppid) => fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).map(Number).find((p) => { try { const t = fs.readFileSync(`/proc/${p}/stat`, 'utf8'); return Number(t.slice(t.lastIndexOf(')') + 2).split(' ')[1]) === ppid; } catch { return false; } });

function setup(name) {
  const F = fleetFixture(`prune-${name}`, { home: true });
  const { old, g, base, home } = F;
  const port = String(47200 + Math.floor(Math.random() * 600));
  const tmp = path.join(base, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const spawned = [];
  const env = (extra = {}) => ({ ...F.env({}), HOME: home, TMPDIR: tmp, DEVTEAM_HUB_PORT: port, DEVTEAM_TEST: '1', DEVTEAM_PRUNE_MIN_AGE_S: '0', DEVTEAM_PRUNE_GRACE_MS: '400', DEVTEAM_PRUNE_SAMPLE_MS: '0', DEVTEAM_PRUNE_SIGNAL_PIDS: spawned.join(','), DEVTEAM_PRUNE_SCAN_PIDS: spawned.join(','), DEVTEAM_BOX: 'off', DEVTEAM_PUBLIC_URL: undefined, DEVTEAM_PREVIEWS: undefined, ...extra });
  const DT = path.join(old, 'docs/devteam/scripts/devteam.mjs');
  const run = (args, extra = {}, cwd = old) => { const e = env(extra); for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k]; const r = runNode(DT, args, { cwd, env: e }); return { status: r.status, out: r.stdout.trim(), err: r.stderr.trim() }; };
  const prune = (args = [], extra = {}) => { const r = run(['machine', 'prune', '--json', ...args], extra, base); assert.equal(r.status, 0, `machine prune ${args.join(' ')}: ${r.err || r.out}`); return json(r.out); };
  const ok = (cwd, args, role = {}) => { const r = run(args, role, cwd); assert.equal(r.status, 0, `${args.join(' ')}: ${r.err || r.out}`); return r.out; };
  // the project is recorded on this machine, as its dashboard records it
  write(path.join(home, '.devteam', `repos-${port}`, 'a.json'), JSON.stringify({ root: fs.realpathSync(old), at: new Date().toISOString() }));
  const commit = (wt, file, msg) => { write(path.join(wt, file), `${msg}\n`); g(['add', '-A'], wt); g(['commit', '-qm', msg], wt); };
  const ticket = (n, { merge = true, done = true } = {}) => {
    const id = `ch-${n}-t`;
    ok(old, ['ticket', 'add', id, '--json', JSON.stringify({ title: id, feature: 'chores', component: 'ch', kind: 'chore', size: 'S', risk: 'normal', serves: [], depends_on: [], touches: ['ch/**'], done_when: ['the prune check passes in CI'] })], SUP);
    const wt = path.join(old, '.worktrees', id);
    g(['worktree', 'add', '-q', '-b', `ticket/${id}`, wt, 'origin/main'], old);
    const W = { DEVTEAM_ROLE: 'worker', DEVTEAM_TICKET: id };
    ok(wt, ['phase', 'build'], W);
    commit(wt, `ch/${id}.txt`, `${id}: work`);
    g(['push', '-q', 'origin', `ticket/${id}`], wt);
    if (merge) { g(['merge', '-q', '--no-ff', '-m', `Merge ticket/${id}`, `ticket/${id}`], old); g(['push', '-q', 'origin', 'main'], old); }
    if (done) ok(wt, ['phase', 'done'], W);
    return { id, wt };
  };
  const scratch = (dir) => path.join(tmp, `claude-${process.getuid()}`, key(dir));
  // a process of ours, re-parented to pid 1 (its shell exits at once), working in cwd: its pid
  const orphan = (cwd, bin = 'sleep') => {
    fs.mkdirSync(cwd, { recursive: true });
    const pid = Number(execFileSync('sh', ['-c', `cd "$1" && "$2" 300 >/dev/null 2>&1 </dev/null & echo $!`, 'sh', cwd, bin], { encoding: 'utf8' }).trim());
    spawned.push(pid);
    return pid;
  };
  // a process of ours whose parent (a shell, itself detached) stays alive: [shell pid, its child's pid]
  const parented = (cwd, bin) => {
    fs.mkdirSync(cwd, { recursive: true });
    const sh = Number(execFileSync('sh', ['-c', `cd "$1" && sh -c '"$0" 300; true' "$2" >/dev/null 2>&1 </dev/null & echo $!`, 'sh', cwd, bin], { encoding: 'utf8' }).trim());
    spawned.push(sh);
    let kid;
    for (let i = 0; i < 100 && !kid; i++) { kid = childOf(sh); if (!kid) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); }
    assert.ok(kid, 'the shell started its child');
    spawned.push(kid);
    return [sh, kid];
  };
  // a fake claude: sleep under the name claude (its comm and argv0 say claude)
  const bin = path.join(base, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const claude = path.join(bin, 'claude');
  fs.symlinkSync(execFileSync('sh', ['-c', 'command -v sleep'], { encoding: 'utf8' }).trim(), claude);
  const done = () => { for (const p of spawned) { try { process.kill(p, 'SIGKILL'); } catch {} } F.done(); };
  return { ...F, port, tmp, env, run, prune, ok, ticket, scratch, orphan, parented, claude, spawned, commit, done };
}
// a transcript as Claude Code writes one: [{ user: words } | { usage, id }] lines
function transcript(file, lines) {
  write(file, lines.map((l) => JSON.stringify(l.user !== undefined
    ? { type: 'user', timestamp: l.at ?? new Date().toISOString(), message: { role: 'user', content: l.user } }
    : l.tool ? { type: 'user', timestamp: new Date().toISOString(), message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } }
      : { type: 'assistant', timestamp: new Date().toISOString(), message: { id: l.id, usage: l.usage } })).join('\n') + '\n');
}
const of = (r, cls) => r.findings.filter((f) => f.class === cls);

test('each class is found by its rule, the report changes nothing, and --apply acts only on the SAFE ones', { skip: !linux && 'the process classes read /proc' }, () => {
  const F = setup('classes');
  const { old, base, home, tmp, g } = F;
  try {
    // a: merged and clean; b: merged with a commit on no remote; live: not merged
    const clean = F.ticket(10);
    const held = F.ticket(11);
    F.commit(held.wt, 'later.txt', 'a commit on no remote');
    const live = F.ticket(12, { merge: false, done: false });
    // gone: merged, its worktree removed, a server its session started still running from its scratch
    const gone = F.ticket(13);
    g(['worktree', 'remove', gone.wt], old);
    const leftover = F.orphan(path.join(F.scratch(gone.wt), 'sess-1', 'scratchpad'));
    // an orphaned claude (its session gone) and one whose parent is alive, past the token budget, with a
    // server under its own live scratch
    const orphanAgent = F.orphan(path.join(base, 'agents', 'lost'), F.claude);
    const busyDir = path.join(base, 'agents', 'busy');
    const [, liveAgent] = F.parented(busyDir, F.claude);
    const liveServer = F.orphan(path.join(F.scratch(busyDir), 'sess-2', 'scratchpad'));
    transcript(path.join(home, '.claude', 'projects', key(busyDir), 'a1b2c3d4-live.jsonl'), [{ user: 'go' }, { id: 'm1', usage: { input_tokens: 1000000, output_tokens: 1500000, cache_read_input_tokens: 500000 } }, { tool: true }, { id: 'm1', usage: { input_tokens: 1000000, output_tokens: 1500000 } }]);
    // a transcript growing with no agent and no project: tokens since the parent's last word, each message once
    transcript(path.join(home, '.claude', 'projects', key('/nowhere/agent-sdk-run'), 'f00dbabe-sdk.jsonl'), [
      { id: 'a', usage: { input_tokens: 10, output_tokens: 20 } }, { user: [{ type: 'text', text: 'next step' }], at: '2026-12-12T10:00:00.000Z' },
      { id: 'b', usage: { input_tokens: 100, output_tokens: 200, cache_creation_input_tokens: 300, cache_read_input_tokens: 4000 } }, { id: 'b', usage: { input_tokens: 100, output_tokens: 200, cache_creation_input_tokens: 300, cache_read_input_tokens: 4000 } }, { tool: true },
      { id: 'c', usage: { input_tokens: 1, output_tokens: 2 } }]);
    // e: scratch of a worktree that never came back, scratch untouched for 4 days, fresh scratch; temp
    // untouched for 8 days and fresh; a rotated log two days old
    const goneScratch = F.scratch(path.join(old, '.worktrees', 'ch-99-t'));
    write(path.join(goneScratch, 's', 'scratchpad', 'clone', 'big.bin'), 'x'.repeat(4096));
    const oldScratch = F.scratch('/somewhere/else/old');
    write(path.join(oldScratch, 's', 'x.txt'), 'x');
    for (const p of [path.join(oldScratch, 's', 'x.txt'), path.join(oldScratch, 's'), oldScratch]) age(p, 4);
    const freshScratch = F.scratch('/somewhere/else/fresh');
    write(path.join(freshScratch, 's', 'x.txt'), 'x');
    const oldTemp = path.join(tmp, 'dt-old-fixture');
    write(path.join(oldTemp, 'f.txt'), 'x'.repeat(2048));
    for (const p of [path.join(oldTemp, 'f.txt'), oldTemp]) age(p, 8);
    const freshTemp = path.join(tmp, 'dt-fresh');
    write(path.join(freshTemp, 'f.txt'), 'x');
    const checkoutTemp = path.join(tmp, 'a-checkout');
    write(path.join(checkoutTemp, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    for (const p of [path.join(checkoutTemp, '.git', 'HEAD'), path.join(checkoutTemp, '.git'), checkoutTemp]) age(p, 30);
    const rotated = path.join(old, 'docs/devteam/run/dashboard.log.1');
    write(rotated, 'old log\n');
    age(rotated, 2);
    const liveLog = path.join(old, 'docs/devteam/run/dashboard.log');
    write(liveLog, 'live log\n');
    age(liveLog, 2);

    const before = new Map([clean.wt, held.wt, live.wt, goneScratch, oldScratch, freshScratch, oldTemp, freshTemp, checkoutTemp, rotated, liveLog].map((p) => [p, fs.existsSync(p)]));
    const r = F.prune();
    // the JSON's shape
    assert.equal(r.v, 1);
    assert.equal(r.apply, false);
    assert.ok(Number.isFinite(Date.parse(r.at)));
    for (const k of ['findings', 'safe', 'report', 'reclaimable_bytes', 'reclaimable_processes', 'removed', 'stopped', 'failed']) assert.ok(Number.isSafeInteger(r.totals[k]), `totals.${k}`);
    assert.ok(r.classes.length >= 18 && r.classes.every((c) => typeof c.id === 'string' && 'abcdef'.includes(c.group) && typeof c.safe === 'boolean' && c.rule.length > 20 && (c.safe ? typeof c.does === 'string' : c.does === null)), 'the rules table');
    for (const f of r.findings) {
      for (const k of ['class', 'group', 'safe', 'what', 'where', 'action', 'why']) assert.ok(f[k] !== undefined, `${f.class}: ${k}`);
      assert.equal(f.done, undefined, 'nothing done in a report');
    }
    const where = (cls) => of(r, cls).map((f) => f.where);
    const pids = (cls) => of(r, cls).map((f) => f.pid);
    // a, b
    assert.deepEqual(where('worktree-finished'), [clean.wt]);
    assert.equal(of(r, 'worktree-finished')[0].safe, true);
    assert.deepEqual(where('worktree-held'), [held.wt]);
    assert.match(of(r, 'worktree-held')[0].why, /1 commit\(s\) not on origin/);
    assert.equal(of(r, 'worktree-held')[0].supervisor, `${path.basename(old)}'s supervisor`);
    assert.ok(!r.findings.some((f) => f.where === live.wt), 'a live worktree is no finding');
    // c, d
    assert.deepEqual(pids('process-orphan'), [leftover]);
    assert.match(of(r, 'process-orphan')[0].why, /scratch .* whose agent is gone/);
    assert.deepEqual(pids('agent-orphan'), [orphanAgent]);
    assert.deepEqual(pids('agent-unattended'), [liveAgent]);
    const un = of(r, 'agent-unattended')[0];
    assert.equal(un.safe, false);
    assert.deepEqual([un.tokens.new_since_contact, un.tokens.since_contact], [2500000, 3000000], 'its tokens since the parent last spoke, each message once');
    assert.match(un.why, /2\.50M new tokens/);
    assert.deepEqual(pids('process-scratch-live'), [liveServer]);
    const sdk = of(r, 'transcript-unowned');
    assert.equal(sdk.length, 1);
    assert.deepEqual([sdk[0].tokens.new_since_contact, sdk[0].tokens.since_contact, sdk[0].tokens.new, sdk[0].tokens.last_contact_at], [603, 4603, 633, '2026-12-12T10:00:00.000Z']);
    // e
    assert.deepEqual(where('scratch-stale').sort(), [goneScratch, oldScratch].sort());
    assert.deepEqual(where('temp-stale'), [oldTemp]);
    assert.deepEqual(where('log-rotated'), [rotated]);
    assert.ok(r.totals.reclaimable_bytes > 4096 && r.totals.reclaimable_processes === 2, JSON.stringify(r.totals));
    // the report wrote nothing and touched nothing
    for (const [p, was] of before) assert.equal(fs.existsSync(p), was, `${p} as it was`);
    for (const p of F.spawned) assert.ok(alive(p), `pid ${p} still running`);
    assert.ok(!fs.existsSync(path.join(home, '.devteam', `prune-${F.port}.json`)) && !fs.existsSync(path.join(home, '.devteam', `prune-${F.port}.log`)), 'no state, no log');
    // the text report: one line a finding, then the totals
    const text = F.run(['machine', 'prune'], {}, base);
    assert.equal(text.status, 0, text.err);
    assert.match(text.out, /^SAFE   worktree-finished +worktree ch-10-t at .* -> would remove it with its kit/m);
    assert.match(text.out, /^REPORT agent-unattended .* -> report to the operator$/m);
    assert.match(text.out.split('\n').pop(), /^prune: \d+ findings; reclaimable .* and 2 processes \(SAFE\); \d+ to report; nothing was changed/);
    // --only
    assert.deepEqual([...new Set(F.prune(['--only', 'log-rotated,temp-stale']).findings.map((f) => f.class))].sort(), ['log-rotated', 'temp-stale']);
    const bad = F.run(['machine', 'prune', '--only', 'everything'], {}, base);
    assert.equal(bad.status, 2);
    assert.match(bad.err, /no class everything/);

    // --apply: only the SAFE ones, each logged
    const a = F.prune(['--apply']);
    assert.equal(a.apply, true);
    for (const f of a.findings) assert.equal(f.done === undefined, !f.safe, `${f.class}: ${f.done}`);
    assert.ok(!fs.existsSync(clean.wt), 'the finished worktree is removed');
    assert.ok(!g(['worktree', 'list', '--porcelain'], old).includes(`/.worktrees/${clean.id}\n`), 'git forgets it');
    assert.equal(g(['rev-parse', '--verify', '-q', `refs/heads/ticket/${clean.id}`], old).length, 40, 'its branch stays');
    for (const p of [held.wt, live.wt, freshScratch, freshTemp, checkoutTemp, liveLog, old, path.join(old, 'docs/devteam/scripts/devteam.mjs')]) assert.ok(fs.existsSync(p), `${p} kept`);
    for (const p of [goneScratch, oldScratch, oldTemp, rotated]) assert.ok(!fs.existsSync(p), `${p} removed`);
    assert.ok(waitGone(leftover), 'the leftover server is stopped');
    assert.ok(waitGone(orphanAgent), 'the orphaned agent is stopped');
    assert.ok(alive(liveAgent), 'an agent whose parent is alive is never stopped');
    assert.ok(alive(liveServer), 'a server under a live agent\'s scratch is only reported');
    assert.ok(fs.existsSync(path.join(home, '.claude', 'projects', key(busyDir), 'a1b2c3d4-live.jsonl')), 'transcripts are never touched');
    const log = fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.log`), 'utf8').trim().split('\n');
    assert.equal(log.length, a.totals.safe, 'one line an act');
    assert.ok(log.some((l) => /removed \(worker ch-10-t --remove\) worktree-finished worktree ch-10-t at .*: ticket ch-10-t is merged/.test(l)), log.join('\n'));
    assert.ok(log.some((l) => new RegExp(`stopped \\(SIGTERM\\) agent-orphan claude \\(pid ${orphanAgent}\\)`).test(l)), log.join('\n'));
    const st = json(fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.json`), 'utf8'));
    assert.equal(st.reclaimable_processes, 2);
    assert.ok(st.needs.some((n) => n.root === fs.realpathSync(old) && /worktree-held/.test(n.line)), 'the held worktree waits for its supervisor');

    // a second --apply: the gone worktree's scratch, free now its server is stopped, and nothing else
    const again = F.prune(['--apply']);
    assert.deepEqual(again.findings.filter((f) => f.safe).map((f) => [f.class, f.where, f.done]), [['scratch-stale', F.scratch(gone.wt), 'removed']]);
    assert.ok(alive(liveAgent) && alive(liveServer));
  } finally { F.done(); }
});

test('a process under a live session is never stopped, and a test run signals only the pids it names', { skip: !linux && 'the process classes read /proc' }, () => {
  const F = setup('signals');
  try {
    const gone = F.ticket(20);
    F.g(['worktree', 'remove', gone.wt], F.old);
    const leftover = F.orphan(path.join(F.scratch(gone.wt), 's', 'scratchpad'));
    // not named: found and SAFE, but not signalled
    const r = F.prune(['--apply', '--only', 'process-orphan'], { DEVTEAM_PRUNE_SIGNAL_PIDS: '' });
    assert.deepEqual(of(r, 'process-orphan').map((f) => [f.pid, f.done]), [[leftover, 'not stopped: a test run signals only the pids it names']]);
    assert.ok(alive(leftover));
    // a process of a session whose agent is live under that scratch: only reported
    const [, agent] = F.parented(path.join(F.base, 'w'), F.claude);
    const kept = F.orphan(path.join(F.scratch(path.join(F.base, 'w')), 's', 'scratchpad'));
    const b = F.prune(['--apply', '--only', 'process-orphan,process-scratch-live,agent-orphan']);
    assert.ok(waitGone(leftover), 'the orphan goes once named');
    assert.ok(alive(kept) && alive(agent), 'the live session and its server stay');
    assert.deepEqual(of(b, 'process-scratch-live').map((f) => [f.pid, f.done]), [[kept, undefined]]);
  } finally { F.done(); }
});

test('roles: the operator reads the report; --apply never from a worker or planner session', () => {
  const F = setup('roles');
  try {
    const op = F.run(['machine', 'prune', '--only', 'log-rotated'], { DEVTEAM_ROLE: 'operator' }, F.base);
    assert.equal(op.status, 0, op.err);
    assert.match(op.out, /^prune: /m);
    for (const role of ['worker', 'planner']) {
      const r = F.run(['machine', 'prune', '--apply'], { DEVTEAM_ROLE: role, DEVTEAM_TICKET: 'ch-1-t' }, F.base);
      assert.notEqual(r.status, 0);
      assert.match(r.err, new RegExp(`not from a ${role} session`));
    }
    assert.match(F.run(['help'], {}, F.old).out, /machine prune \[--apply\] \[--json\] \[--only <class>\]/);
  } finally { F.done(); }
});

test("Upkeep's prune duty: a built-in duty, daily per machine, and each project's tick prints what needs its supervisor", () => {
  const F = setup('duty');
  const { old, home } = F;
  try {
    const row = () => json(F.ok(old, ['duties', '--json'], SUP)).duties.find((d) => d.name === 'prune');
    const never = row();
    assert.deepEqual([never.every, never.last_at, never.setting], ['1d', null, null], JSON.stringify(never));
    assert.match(never.note, /machine prune/);
    // a held worktree: the duty's run reports it, and the tick prints it once
    const held = F.ticket(30);
    F.commit(held.wt, 'later.txt', 'a commit on no remote');
    const tick = (extra) => F.ok(old, ['observe-metrics'], { ...SUP, ...extra });
    const quiet = tick({});
    assert.ok(!/^prune/m.test(quiet), `no duty off the machine's hub port unless asked: ${quiet}`);
    const first = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    assert.match(first, /^prune \(daily, report only\): removed 0, stopped 0;/m, 'off a box it only reports');
    assert.match(first, /^prune: 1 thing on this machine needs you/m);
    assert.match(first, /worktree-held +worktree ch-30-t/);
    const st = json(fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.json`), 'utf8'));
    assert.ok(fs.existsSync(held.wt), 'report only: nothing removed');
    const second = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    assert.ok(!/^prune/m.test(second), `once a day, and its lines once: ${second}`);
    assert.equal(json(fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.json`), 'utf8')).at, st.at);
    const ran = row();
    assert.equal(Math.floor(Date.parse(ran.last_at) / 1000), Math.floor(Date.parse(st.at) / 1000));
    assert.equal(ran.state, 'ok');
    assert.match(ran.note, /Last run: removed 0, stopped 0, \d+ to report \(report only\)/);
    // the operator reads duties too
    assert.ok(json(F.ok(old, ['duties', '--json'], { DEVTEAM_ROLE: 'operator' })).duties.some((d) => d.name === 'prune'));
    // between the daily runs, the tick checks the process classes alone, at most every 10 minutes
    if (linux) {
      const gone = F.ticket(31);
      F.g(['worktree', 'remove', gone.wt], old);
      const leftover = F.orphan(path.join(F.scratch(gone.wt), 's', 'scratchpad'));
      // the ticks above already ran the process check (with nothing to find); a 0 s spacing lets this one run now
      const t1 = tick({ DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_APPLY: '1', DEVTEAM_PRUNE_TICK_S: '0' });
      assert.match(t1, new RegExp(`^prune \\(tick\\): stopped \\(SIGTERM\\) process-orphan sleep \\(pid ${leftover}\\)`, 'm'), t1);
      assert.ok(waitGone(leftover), 'the tick stopped the orphan');
      assert.ok(fs.existsSync(path.join(home, '.devteam', `prune-tick-${F.port}.json`)));
      assert.match(fs.readFileSync(path.join(home, '.devteam', `prune-${F.port}.log`), 'utf8'), /tick: stopped \(SIGTERM\) process-orphan/);
      const again = F.orphan(path.join(F.scratch(gone.wt), 's', 'scratchpad'));
      const t2 = tick({ DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_APPLY: '1' });
      assert.ok(!/^prune/m.test(t2), `not again within 10 minutes: ${t2}`);
      assert.ok(alive(again));
      const t3 = tick({ DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_APPLY: '1', DEVTEAM_PRUNE_TICK_S: '0' });
      assert.match(t3, new RegExp(`^prune \\(tick\\): stopped \\(SIGTERM\\) process-orphan sleep \\(pid ${again}\\)`, 'm'), t3);
      assert.ok(waitGone(again));
    }
  } finally { F.done(); }
});
