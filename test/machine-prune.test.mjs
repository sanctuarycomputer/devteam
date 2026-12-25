// machine prune (the owner's ask of 2026-12-12): every resource a machine holds that nothing needs any
// more, one line a finding, SAFE or REPORT. The report reads and writes nothing; --apply acts on the
// SAFE classes only (a process the kit's own tests leaked by SIGTERM then SIGKILL; a dead session's scratch
// and tools' leftovers set aside for 48 hours) and logs each act; it never stops an agent. Upkeep's prune duty is a built-in duty, and each
// project's tick prints the findings that need its supervisor. Linux only for the process classes
// (/proc): elsewhere those tests are skipped. Every process here is one this file spawned, signalled
// only by its exact pid: the kit signals only pids named in DEVTEAM_PRUNE_SIGNAL_PIDS under DEVTEAM_TEST.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { json, write } from './lib/kit.mjs';
import { pruneFixture as setup, transcript, SUP, linux, key, age, alive, waitGone, pause, of, sid, yarn } from './lib/prune-fixture.mjs';
import { cliRead } from './lib/cli-source.mjs';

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
    const leaked = F.leak(path.join(tmp, 'dtr-Gone01'));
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
    write(path.join(goneScratch, sid(1), 'scratchpad', 'clone', 'big.bin'), 'x'.repeat(4096));
    age(goneScratch, 2);
    const oldScratch = F.scratch('/somewhere/else/old');
    write(path.join(oldScratch, sid(2), 'x.txt'), 'x');
    age(oldScratch, 4);
    const freshScratch = F.scratch('/somewhere/else/fresh');
    write(path.join(freshScratch, sid(3), 'x.txt'), 'x');
    const oldTemp = path.join(tmp, 'dt-old-fixture');
    write(path.join(oldTemp, 'f.txt'), 'x'.repeat(2048));
    age(oldTemp, 8);
    const freshTemp = path.join(tmp, 'dt-fresh');
    write(path.join(freshTemp, 'f.txt'), 'x');
    const checkoutTemp = path.join(tmp, 'a-checkout');
    write(path.join(checkoutTemp, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    age(checkoutTemp, 30);
    const oneRun = path.join(tmp, yarn(1));
    write(path.join(oneRun, 'f.txt'), 'x'.repeat(2048));
    age(oneRun, 2);
    const hubLog = path.join(home, '.devteam', 'hub-4999.log.1');
    write(hubLog, 'old log\n');
    age(hubLog, 2);
    const rotated = path.join(old, 'docs/devteam/run/dashboard.log.1');
    write(rotated, 'old log\n');
    age(rotated, 2);
    // review evidence ending in digits is no log
    const evidence = ['evidence-v0.110.0', 'verdict.2', 'triage-a.part.01'].map((n) => { const p = path.join(old, 'docs/devteam/run', n); write(p, 'x'); age(p, 2); return p; });
    const liveLog = path.join(old, 'docs/devteam/run/dashboard.log');
    write(liveLog, 'live log\n');
    age(liveLog, 2);

    const before = new Map([clean.wt, held.wt, live.wt, goneScratch, oldScratch, freshScratch, oldTemp, freshTemp, checkoutTemp, rotated, liveLog, oneRun, hubLog].map((p) => [p, fs.existsSync(p)]));
    const r = F.prune();
    // the JSON's shape
    assert.equal(r.v, 1);
    assert.equal(r.apply, false);
    assert.ok(Number.isFinite(Date.parse(r.at)));
    for (const k of ['findings', 'safe', 'report', 'reclaimable_bytes', 'reclaimable_processes', 'removed', 'set_aside', 'set_aside_bytes', 'quarantined', 'quarantined_bytes', 'freed_bytes', 'stopped', 'failed']) assert.ok(Number.isSafeInteger(r.totals[k]), `totals.${k}`);
    assert.ok(r.classes.length >= 18 && r.classes.every((c) => typeof c.id === 'string' && 'abcdef'.includes(c.group) && typeof c.safe === 'boolean' && c.rule.length > 20 && (c.safe ? typeof c.does === 'string' : c.does === null)), 'the rules table');
    for (const f of r.findings) {
      for (const k of ['class', 'group', 'safe', 'what', 'where', 'action', 'why']) assert.ok(f[k] !== undefined, `${f.class}: ${k}`);
      assert.equal(f.done, undefined, 'nothing done in a report');
    }
    const where = (cls) => of(r, cls).map((f) => f.where);
    const pids = (cls) => of(r, cls).map((f) => f.pid);
    // a, b
    assert.deepEqual(where('worktree-finished'), [clean.wt]);
    assert.equal(of(r, 'worktree-finished')[0].safe, false, 'its own supervisor\'s to remove: reported');
    assert.deepEqual(where('worktree-held'), [held.wt]);
    assert.match(of(r, 'worktree-held')[0].why, /1 commit\(s\) not on origin/);
    assert.equal(of(r, 'worktree-held')[0].supervisor, `${path.basename(old)}'s supervisor`);
    assert.ok(!r.findings.some((f) => f.where === live.wt), 'a live worktree is no finding');
    // c, d
    assert.deepEqual(pids('kit-test-leak'), [leaked]);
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
    assert.deepEqual(where('scratch-stale').sort(), [path.join(goneScratch, sid(1)), path.join(oldScratch, sid(2))].sort());
    assert.deepEqual(where('temp-ephemeral'), [oneRun]);
    assert.deepEqual(where('temp-stale'), [oldTemp]);
    assert.deepEqual(of(r, 'log-rotated').map((f) => [f.where, f.safe]).sort(), [[rotated, false], [hubLog, true]].sort(), 'a repo\'s log is only reported');
    assert.ok(!r.findings.some((f) => evidence.includes(f.where)), 'files ending in digits are no rotated logs');
    assert.equal(of(F.prune(['--quick']), 'transcript-unowned').length, 1, '--quick reads transcripts too');
    assert.deepEqual([...new Set(r.findings.filter((f) => f.safe).map((f) => f.class))].sort(), ['kit-test-leak', 'log-rotated', 'scratch-stale', 'temp-ephemeral']);
    assert.ok(r.totals.reclaimable_bytes > 4096 && r.totals.reclaimable_processes === 1, JSON.stringify(r.totals));
    // the report wrote nothing and touched nothing
    for (const [p, was] of before) assert.equal(fs.existsSync(p), was, `${p} as it was`);
    for (const p of F.spawned) assert.ok(alive(p), `pid ${p} still running`);
    assert.ok(!fs.existsSync(path.join(home, '.devteam', `prune-${F.port}.json`)) && !fs.existsSync(path.join(home, '.devteam', `prune-${F.port}.log`)) && !fs.existsSync(path.join(home, '.devteam', `prune-sizes-${F.port}.json`)), 'no state, no log, no sizes');
    // the text report: one line a finding, then the totals
    const text = F.run(['machine', 'prune'], {}, base);
    assert.equal(text.status, 0, text.err);
    assert.match(text.out, /^REPORT worktree-finished +worktree ch-10-t at .* -> report to old's supervisor$/m);
    assert.match(text.out, /^SAFE   kit-test-leak .* -> would stop/m);
    const order = text.out.split('\n').map((l) => l.slice(0, 6)).filter((w) => w === 'SAFE  ' || w === 'REPORT');
    assert.deepEqual(order, [...order].sort().reverse(), 'the SAFE ones first');
    assert.match(text.out, /^REPORT agent-unattended .* -> report to the operator$/m);
    assert.match(text.out.split('\n').pop(), /^prune: \d+ findings; reclaimable .* and 1 process \(SAFE\); \d+ to report; nothing was changed/);
    // --only
    assert.deepEqual([...new Set(F.prune(['--only', 'log-rotated,temp-stale']).findings.map((f) => f.class))].sort(), ['log-rotated', 'temp-stale']);
    const bad = F.run(['machine', 'prune', '--only', 'everything'], {}, base);
    assert.equal(bad.status, 2);
    assert.match(bad.err, /no class everything/);

    // --apply: only the SAFE ones, each logged
    const a = F.prune(['--apply']);
    assert.equal(a.apply, true);
    for (const f of a.findings) assert.equal(f.done === undefined, !f.safe, `${f.class}: ${f.done}`);
    assert.ok(g(['worktree', 'list', '--porcelain'], old).includes(`/.worktrees/${clean.id}\n`), 'a finished worktree is never removed here');
    for (const p of [oldTemp, rotated, clean.wt, held.wt, live.wt, freshScratch, freshTemp, checkoutTemp, liveLog, old, path.join(old, 'docs/devteam/scripts/devteam.mjs')]) assert.ok(fs.existsSync(p), `${p} kept`);
    for (const p of [path.join(goneScratch, sid(1)), path.join(oldScratch, sid(2)), oneRun, hubLog]) assert.ok(!fs.existsSync(p), `${p} set aside`);
    assert.ok(waitGone(leaked), 'the leaked test process is stopped');
    assert.ok(alive(leftover) && alive(orphanAgent), 'a server of a gone session and an orphaned agent are only reported');
    assert.ok(alive(liveAgent), 'an agent whose parent is alive is never stopped');
    assert.ok(alive(liveServer), 'a server under a live agent\'s scratch is only reported');
    assert.ok(fs.existsSync(path.join(home, '.claude', 'projects', key(busyDir), 'a1b2c3d4-live.jsonl')), 'transcripts are never touched');
    const log = cliRead(fs.readFileSync, fs, path.join(home, '.devteam', `prune-${F.port}.log`), 'utf8').trim().split('\n');
    assert.equal(log.length, 2 * a.totals.safe, 'one line before each act, one after');
    assert.ok(log.some((l) => new RegExp(`stopped \\(SIGTERM\\) kit-test-leak \\S+ \\(pid ${leaked}\\)`).test(l)), log.join('\n'));
    const st = json(cliRead(fs.readFileSync, fs, path.join(home, '.devteam', `prune-${F.port}.json`), 'utf8'));
    assert.equal(st.reclaimable_processes, 0, 'what --apply stopped is no longer reclaimable');
    assert.equal(st.reclaimable_bytes, 0, 'nor what it set aside');
    assert.deepEqual([a.totals.set_aside, a.totals.quarantined, a.totals.freed_bytes, a.totals.removed], [4, 4, 0, 0], 'set aside frees nothing yet');
    assert.ok(a.totals.set_aside_bytes > 4096 && st.quarantined_bytes === a.totals.quarantined_bytes);
    assert.ok(st.needs.some((n) => n.root === fs.realpathSync(old) && /worktree-held/.test(n.line)), 'the held worktree waits for its supervisor');

    assert.deepEqual(F.prune(['--apply']).findings.filter((f) => f.safe), [], 'nothing left to do a second time');
    assert.ok(alive(liveAgent) && alive(liveServer));
  } finally { F.done(); }
});

test('a process under a live session is never stopped, and a test run signals only the pids it names', { skip: !linux && 'the process classes read /proc' }, () => {
  const F = setup('signals');
  try {
    const leaked = F.leak(path.join(F.tmp, 'dtr-Gone02'));
    // not named: found and SAFE, but not signalled
    const r = F.prune(['--apply', '--only', 'kit-test-leak'], { DEVTEAM_PRUNE_SIGNAL_PIDS: '' });
    assert.deepEqual(of(r, 'kit-test-leak').map((f) => [f.pid, f.done]), [[leaked, 'not stopped: a test run signals only the pids it names']]);
    assert.ok(alive(leaked));
    // a process of a session whose agent is live under that scratch: only reported
    const [, agent] = F.parented(path.join(F.base, 'w'), F.claude);
    const kept = F.orphan(path.join(F.scratch(path.join(F.base, 'w')), sid(1), 'scratchpad'));
    const b = F.prune(['--apply', '--quick']);
    assert.ok(waitGone(leaked), 'it goes once named');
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
    // each class alone, before any project has a worktree: no rule needs another to have run first
    for (const c of F.prune(['--only', 'log-rotated']).classes) assert.deepEqual(F.prune(['--only', c.id]).findings.filter((f) => f.class === 'unknown'), [], c.id);
    // a kit whose status doesn't answer in time: its worktrees are not read, not unrecorded
    fs.mkdirSync(path.join(F.old, '.worktrees', 'ch-5-t'), { recursive: true });
    const slow = F.prune(['--only', 'worktree-unread,worktree-unrecorded'], { DEVTEAM_PRUNE_STATUS_MS: '1' });
    assert.deepEqual(slow.findings.map((f) => [f.class, f.what]), [['worktree-unread', '1 worktrees']]);
    assert.match(slow.findings[0].why, /^not read: /);
    assert.match(F.run(['help'], {}, F.old).out, /machine prune \[--quick\] \[--apply\] \[--json\] \[--only <class>.*machine prune --restore \[<id>\|<path>\|<run>\]/);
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
    const stateAt = () => { try { return json(cliRead(fs.readFileSync, fs, F.stateFile, 'utf8')); } catch { return null; } };
    // due: the tick starts it in the background and goes on; a second tick starts no other
    const first = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    const pid = Number(/^prune \(daily\): running in the background \(pid (\d+), nice, idle IO\)/m.exec(first)?.[1]);
    assert.ok(pid > 1, first);
    const lockOf = () => { try { return json(cliRead(fs.readFileSync, fs, path.join(home, '.devteam', `prune-run-${F.port}.json`), 'utf8')); } catch { return null; } };
    const during = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    assert.ok(!/running in the background/.test(during), `one at a time: ${during}`);
    for (let i = 0; i < 1200 && (!stateAt() || lockOf()); i++) pause(50);
    const st = stateAt();
    assert.ok(st, `the run wrote its state at its end: ${cliRead(fs.readFileSync, fs, F.logFile, 'utf8').slice(-800)}`);
    assert.match(cliRead(fs.readFileSync, fs, F.logFile, 'utf8'), /^prune \(daily, report only\): set aside 0, removed 0, stopped 0;/m, 'off a box it only reports');
    assert.ok(fs.existsSync(held.wt), 'report only: nothing removed');
    const told = /^prune: 1 thing on this machine needs you/m.test(during) ? during : tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    assert.match(told, /^prune: 1 thing on this machine needs you/m);
    assert.match(told, /worktree-held +worktree ch-30-t/);
    const second = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
    assert.ok(!/^prune/m.test(second), `once a day, and its lines once: ${second}`);
    assert.equal(stateAt().at, st.at);
    const ran = row();
    assert.equal(Math.floor(Date.parse(ran.last_at) / 1000), Math.floor(Date.parse(st.at) / 1000));
    assert.equal(ran.state, 'ok');
    assert.match(ran.note, /Last run: set aside 0, removed 0, stopped 0, \d+ to report \(report only\)/);
    // the operator reads duties too
    assert.ok(json(F.ok(old, ['duties', '--json'], { DEVTEAM_ROLE: 'operator' })).duties.some((d) => d.name === 'prune'));
    // between the daily runs, the tick checks the process classes alone, at most every 10 minutes
    if (linux) {
      F.setting(old, 'prune_off_box', true);
      const leftover = F.leak(path.join(F.tmp, 'dtr-Gone31'));
      // the ticks above already ran the process check (with nothing to find); a 0 s spacing lets this one run now
      const t1 = tick({ DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_S: '0' });
      assert.match(t1, new RegExp(`^prune \\(tick\\): stopped \\(SIGTERM\\) kit-test-leak \\S+ \\(pid ${leftover}\\)`, 'm'), t1);
      assert.ok(waitGone(leftover), 'the tick stopped the orphan');
      assert.ok(fs.existsSync(path.join(home, '.devteam', `prune-tick-${F.port}.json`)));
      assert.match(cliRead(fs.readFileSync, fs, path.join(home, '.devteam', `prune-${F.port}.log`), 'utf8'), /stopped \(SIGTERM\) kit-test-leak/);
      const again = F.leak(path.join(F.tmp, 'dtr-Gone32'));
      const t2 = tick({ DEVTEAM_PRUNE_DUTY: 'on' });
      assert.ok(!/^prune/m.test(t2), `not again within 10 minutes: ${t2}`);
      assert.ok(alive(again));
      const t3 = tick({ DEVTEAM_PRUNE_DUTY: 'on', DEVTEAM_PRUNE_TICK_S: '0' });
      assert.match(t3, new RegExp(`^prune \\(tick\\): stopped \\(SIGTERM\\) kit-test-leak \\S+ \\(pid ${again}\\)`, 'm'), t3);
      assert.ok(waitGone(again));
    }
  } finally { F.done(); }
});
